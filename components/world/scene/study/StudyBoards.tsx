"use client";
/**
 * Bảng chữ trong phòng (CanvasTexture — vẽ lại CHỈ khi nội dung đổi), ít và gọn:
 *  - giá vẽ trước cửa sổ vòm: bảng đồng hồ chung (trên) + một danh ngôn (dưới) — người ngồi học nhìn thấy;
 *  - bục đọc cạnh lối vào: cuốn sách mở hiện một danh ngôn khác;
 *  - biển nhỏ trên vòm cửa ra.
 * Danh ngôn đổi theo giờ thực (mọi người cùng thấy một câu), chữ tự co cỡ cho vừa khung (tìm nhị phân), xuống dòng theo từ.
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useWorld } from "../../store";
import { QUOTES, quoteIndex } from "@/lib/world/studyQuotes";
import { DOOR, EASEL, LECTERN } from "@/lib/world/studyRoom";
import { fmtClock, roomPhase, soloView } from "@/lib/world/studyTimer";
import { presence, useStudy } from "./studyState";

const SERIF = "'Noto Serif', 'Times New Roman', Georgia, serif";
/** Họ phông Be Vietnam Pro do next/font sinh (tên băm) — đọc từ biến CSS trên gốc game */
function sansFamily(): string {
  if (typeof document === "undefined") return "sans-serif";
  const el = document.querySelector(".w-root") ?? document.body;
  const v = getComputedStyle(el).getPropertyValue("--font-bvp").trim();
  return v ? `${v}, sans-serif` : "'Be Vietnam Pro', sans-serif";
}

interface Run {
  text: string;
  /** hệ số cỡ chữ so với thân */
  scale?: number;
  color?: string;
  font?: "serif" | "sans";
  weight?: number;
  italic?: boolean;
  /** khoảng cách thêm sau dòng (theo cỡ thân) */
  gap?: number;
  align?: "center" | "left";
  /** bắt buộc nằm trên một dòng (tiêu đề) — co chữ thay vì xuống dòng */
  oneLine?: boolean;
}

/** Bẻ dòng theo từ cho vừa bề rộng */
function wrap(g: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  if (!text) return [""];
  const words = text.split(" ");
  const out: string[] = [];
  let line = "";
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (g.measureText(t).width <= maxW || !line) line = t;
    else {
      out.push(line);
      line = w;
    }
  }
  if (line) out.push(line);
  return out;
}

function fontOf(r: Run, size: number, sans: string) {
  return `${r.italic ? "italic " : ""}${r.weight ?? 500} ${Math.round(size * (r.scale ?? 1))}px ${r.font === "sans" ? sans : SERIF}`;
}

/** Bố cục: trả về chiều cao cần cho cỡ thân `size` */
function layout(g: CanvasRenderingContext2D, runs: Run[], size: number, w: number, sans: string) {
  const lines: { text: string; run: Run; y: number; size: number }[] = [];
  let y = 0;
  for (const r of runs) {
    const s = size * (r.scale ?? 1);
    g.font = fontOf(r, size, sans);
    if (!r.text) {
      y += s * 0.7;
      continue;
    }
    const ls = wrap(g, r.text, w);
    if (r.oneLine && ls.length > 1) return { lines, h: Infinity };
    for (const l of ls) {
      lines.push({ text: l, run: r, y: y + s, size: s });
      y += s * 1.32;
    }
    y += size * (r.gap ?? 0);
  }
  return { lines, h: y };
}

/** Vẽ khối chữ tự co cỡ vừa hộp (x, y, w, h), căn giữa theo chiều dọc */
function drawRuns(g: CanvasRenderingContext2D, runs: Run[], x: number, y: number, w: number, h: number, maxSize: number) {
  const sans = sansFamily();
  let lo = 8;
  let hi = maxSize;
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2;
    if (layout(g, runs, mid, w, sans).h <= h) lo = mid;
    else hi = mid;
  }
  const L = layout(g, runs, lo, w, sans);
  const top = y + (h - L.h) / 2;
  g.textBaseline = "alphabetic";
  for (const l of L.lines) {
    g.font = fontOf(l.run, lo, sans);
    g.fillStyle = l.run.color ?? "#f3e6c8";
    const al = l.run.align ?? "center";
    g.textAlign = al;
    g.fillText(l.text, al === "center" ? x + w / 2 : x, top + l.y);
  }
}

// ───────────── Tấm bảng chung ─────────────

function useCanvasTex(w: number, h: number) {
  return useMemo(() => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return { c, g: c.getContext("2d")!, tex };
  }, [w, h]);
}

/** Đợi phông thật nạp xong rồi vẽ lại (canvas không tự vẽ lại khi phông về) */
function useFontsReady(draw: () => void, key: unknown) {
  const ref = useRef(draw);
  useEffect(() => {
    ref.current = draw;
  });
  useEffect(() => {
    ref.current();
    let alive = true;
    const fam = sansFamily().split(",")[0];
    Promise.all([document.fonts?.load(`700 40px ${fam}`, "Học hỏi ữ"), document.fonts?.load(`500 40px ${SERIF}`, "Học hỏi ữ")])
      .catch(() => {})
      .then(() => document.fonts?.ready)
      .then(() => alive && ref.current());
    return () => {
      alive = false;
    };
    // vẽ lại khi tấm canvas được tạo lại (vd. nạp nóng khi phát triển)
  }, [key]);
}

function Board({ tex, w, h, position, rotY = 0, rotX = 0, frame = true, emissive = 0.55 }: { tex: THREE.Texture; w: number; h: number; position: [number, number, number]; rotY?: number; rotX?: number; frame?: boolean; emissive?: number }) {
  // chữ tự sáng nhẹ (đọc được ở góc tối) nhưng vẫn nhận ánh đèn chiếu nhân vật
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: new THREE.Color(1, 1, 1), emissiveIntensity: emissive, roughness: 0.9 }), [tex, emissive]);
  const frameMat = useMemo(() => new THREE.MeshToonMaterial({ color: "#3a2416" }), []);
  useEffect(
    () => () => {
      mat.dispose();
      frameMat.dispose();
    },
    [mat, frameMat],
  );
  return (
    <group position={position} rotation={[rotX, rotY, 0, "YXZ"]}>
      {frame && (
        <mesh position={[0, 0, -0.035]} material={frameMat}>
          <boxGeometry args={[w + 0.16, h + 0.16, 0.06]} />
        </mesh>
      )}
      <mesh material={mat}>
        <planeGeometry args={[w, h]} />
      </mesh>
    </group>
  );
}

/** nền bảng phấn (giá vẽ): xanh rêu sẫm, vết phấn lau mờ */
function chalkboard(g: CanvasRenderingContext2D, W: number, H: number) {
  g.fillStyle = "#26352d";
  g.fillRect(0, 0, W, H);
  let seed = 3;
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.strokeStyle = "rgba(230,240,225,0.05)";
  for (let i = 0; i < 18; i++) {
    g.lineWidth = 20 + r() * 40;
    g.beginPath();
    const y = r() * H;
    g.moveTo(-20, y);
    g.bezierCurveTo(W * 0.3, y + (r() - 0.5) * 60, W * 0.7, y + (r() - 0.5) * 60, W + 20, y + (r() - 0.5) * 40);
    g.stroke();
  }
}

// ───────────── Danh ngôn đổi theo giờ: giá vẽ (bảng phấn) + bục đọc (sách mở) ─────────────

const QUOTE_SPOTS = 2;
/** khung giá vẽ: phần đồng hồ ở trên, danh ngôn ở dưới (khung gỗ nằm trong GLB) */
const CLOCK_H = 0.42;
const EASEL_FACE = EASEL.z + 0.006;

function useQuoteCycle(i: number, draw: (qi: number) => void, tex: THREE.Texture) {
  const shown = useRef(-1);
  const lang = useWorld((s) => s.lang);
  const drawRef = useRef(draw);
  useEffect(() => {
    drawRef.current = draw;
  });
  useFontsReady(() => {
    shown.current = quoteIndex(i, QUOTE_SPOTS, Date.now());
    drawRef.current(shown.current);
  }, tex);
  useEffect(() => {
    if (shown.current >= 0) drawRef.current(shown.current);
  }, [lang]);
  useEffect(() => {
    const id = window.setInterval(() => {
      // chế độ tập trung: giữ nguyên câu (không có gì đổi ở rìa tầm nhìn)
      if (useStudy.getState().focus) return;
      const qi = quoteIndex(i, QUOTE_SPOTS, Date.now());
      if (qi !== shown.current) {
        shown.current = qi;
        drawRef.current(qi);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [i]);
  useEffect(() => () => tex.dispose(), [tex]);
  return lang;
}

function EaselQuote() {
  const w = EASEL.w;
  const h = EASEL.h - CLOCK_H - 0.04;
  const { c, g, tex } = useCanvasTex(1024, Math.round((1024 * h) / w));
  const lang = useWorld((s) => s.lang);
  useQuoteCycle(
    0,
    (qi) => {
      const q = QUOTES[qi];
      chalkboard(g, c.width, c.height);
      const vi = lang === "vi";
      const pad = 54;
      const runs: Run[] = [
        { text: `“${vi ? q.vi : q.en}”`, color: "#f3efe2", weight: 500, gap: 0.3 },
        { text: `— ${q.who[vi ? "vi" : "en"]}`, scale: 0.72, weight: 700, font: "sans", color: "#f1cf86" },
        { text: q.src, scale: 0.48, color: "#a9b8ad", font: "sans", weight: 500 },
      ];
      drawRuns(g, runs, pad, pad * 0.7, c.width - pad * 2, c.height - pad * 1.4, 58);
      tex.needsUpdate = true;
    },
    tex,
  );
  return <Board tex={tex} w={w} h={h} position={[EASEL.x, EASEL.y - EASEL.h / 2 + h / 2, EASEL_FACE]} frame={false} emissive={0.35} />;
}

/** cuốn sách mở trên bục đọc: trang trái câu theo ngôn ngữ đang chọn, trang phải bản còn lại + tác giả + nguồn */
function LecternBook() {
  const w = 0.58;
  const h = 0.4;
  const { c, g, tex } = useCanvasTex(1024, Math.round((1024 * h) / w));
  const lang = useWorld((s) => s.lang);
  useQuoteCycle(
    1,
    (qi) => {
      const q = QUOTES[qi];
      const W = c.width;
      const H = c.height;
      g.fillStyle = "#eadcbc";
      g.fillRect(0, 0, W, H);
      // gáy sách giữa: bóng tối nhẹ
      const sp = g.createLinearGradient(W / 2 - 60, 0, W / 2 + 60, 0);
      sp.addColorStop(0, "rgba(90,60,30,0)");
      sp.addColorStop(0.5, "rgba(90,60,30,0.35)");
      sp.addColorStop(1, "rgba(90,60,30,0)");
      g.fillStyle = sp;
      g.fillRect(W / 2 - 60, 0, 120, H);
      const vi = lang === "vi";
      const pad = 48;
      drawRuns(g, [{ text: vi ? q.vi : q.en, color: "#2a1c14", weight: 600 }], pad, pad, W / 2 - pad * 1.6, H - pad * 2.6, 52);
      drawRuns(
        g,
        [
          { text: vi ? q.en : q.vi, color: "#4a3a2c", italic: true, weight: 500, gap: 0.4 },
          { text: `— ${q.who[vi ? "vi" : "en"]}`, scale: 0.8, weight: 700, font: "sans", color: "#7a3a2a" },
          { text: q.src, scale: 0.6, color: "#6d5c48", font: "sans", weight: 500 },
        ],
        W / 2 + pad * 0.6,
        pad,
        W / 2 - pad * 1.6,
        H - pad * 2,
        40,
      );
      tex.needsUpdate = true;
    },
    tex,
  );
  // khớp mặt nghiêng của bục (GLB: hộp quay yaw rồi nghiêng 0,35 rad về phía trước); đặt sát mặt trên
  const tilt = 0.35;
  const lift = 0.036;
  const fx = Math.sin(LECTERN.yaw) * Math.sin(tilt) * lift;
  const fz = Math.cos(LECTERN.yaw) * Math.sin(tilt) * lift;
  return <Board tex={tex} w={w} h={h} position={[LECTERN.x + fx, 1.08 + Math.cos(tilt) * lift, LECTERN.z + fz]} rotY={LECTERN.yaw} rotX={tilt - Math.PI / 2} frame={false} emissive={0.3} />;
}

// ───────────── Bảng đồng hồ chung (phần trên giá vẽ) ─────────────

function ClockBoard() {
  const w = EASEL.w;
  const h = CLOCK_H;
  const { c, g, tex } = useCanvasTex(1024, Math.round((1024 * h) / w));
  const last = useRef("");
  const lang = useWorld((s) => s.lang);
  const draw = () => {
    const st = useStudy.getState();
    const now = Date.now();
    const v = st.mode === "solo" ? soloView(st.solo, now) : roomPhase(now);
    const { studying } = presence();
    const vi = lang === "vi";
    const label = v.phase === "focus" ? (vi ? "ĐANG TẬP TRUNG" : "FOCUS") : vi ? "GIẢI LAO" : "BREAK";
    const who = st.mode === "solo" ? (vi ? "đồng hồ riêng" : "your timer") : vi ? "nhịp chung của phòng" : "room rhythm";
    const key = `${label}|${fmtClock(v.remain)}|${studying}|${who}`;
    if (key === last.current) return;
    last.current = key;
    const H = c.height;
    chalkboard(g, c.width, H);
    const focus = v.phase === "focus";
    // thanh tiến độ pha (nét phấn)
    const k = 1 - v.remain / Math.max(1, v.dur);
    g.fillStyle = focus ? "rgba(241,207,134,.35)" : "rgba(168,195,160,.4)";
    g.fillRect(30, H - 22, (c.width - 60) * k, 8);
    const sans = sansFamily();
    g.textBaseline = "middle";
    g.textAlign = "left";
    g.fillStyle = focus ? "#f1cf86" : "#b9d8b0";
    g.font = `800 40px ${sans}`;
    g.fillText(label, 40, H * 0.36);
    g.font = `500 26px ${sans}`;
    g.fillStyle = "#d8dccd";
    g.fillText(`${who} · ${vi ? `${studying} người đang học` : `${studying} studying`}`, 40, H * 0.68);
    g.textAlign = "right";
    g.font = `700 104px ${sans}`;
    g.fillStyle = "#f3efe2";
    g.fillText(fmtClock(v.remain), c.width - 40, H * 0.5);
    tex.needsUpdate = true;
  };
  const drawRef = useRef(draw);
  useEffect(() => {
    drawRef.current = draw;
  });
  useFontsReady(() => {
    last.current = "";
    drawRef.current();
  }, tex);
  const acc = useRef(0);
  useFrame((_, dt) => {
    acc.current += dt;
    if (acc.current < 0.25) return;
    acc.current = 0;
    drawRef.current();
  });
  useEffect(() => {
    last.current = "";
  }, [lang, tex]);
  useEffect(() => () => tex.dispose(), [tex]);
  return <Board tex={tex} w={w} h={h} position={[EASEL.x, EASEL.y + EASEL.h / 2 - h / 2, EASEL_FACE]} frame={false} emissive={0.5} />;
}

/** Biển nhỏ trên vòm cửa ra (mép trước khung vòm nhô 0,31 m vào phòng) */
function ExitSign() {
  const { g, tex } = useCanvasTex(512, 128);
  const lang = useWorld((s) => s.lang);
  const draw = () => {
    g.fillStyle = "#1a2a22";
    g.fillRect(0, 0, 512, 128);
    g.fillStyle = "#a8d8b0";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = `800 52px ${sansFamily()}`;
    g.fillText(useWorld.getState().lang === "vi" ? "← Quảng trường" : "← Plaza", 256, 66);
    tex.needsUpdate = true;
  };
  const drawRef = useRef(draw);
  useEffect(() => {
    drawRef.current = draw;
  });
  useFontsReady(() => drawRef.current(), tex);
  useEffect(() => drawRef.current(), [lang]);
  useEffect(() => () => tex.dispose(), [tex]);
  return <Board tex={tex} w={0.9} h={0.225} position={[0, 3.2, DOOR.z - 0.34]} rotY={Math.PI} emissive={1} frame={false} />;
}

export function StudyBoards() {
  return (
    <group>
      <ClockBoard />
      <EaselQuote />
      <LecternBook />
      <ExitSign />
    </group>
  );
}
