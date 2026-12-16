"use client";
import { useEffect, useMemo, useRef } from "react";
import { bossSkill } from "@/lib/phao-dai/config";
import type { MapTheme } from "@/lib/phao-dai/map";
import { createRng } from "@/lib/world/rng";
import type { Controller } from "./controller";

type Ink = "soft" | "warm" | "hot" | "gold" | "red" | "steel" | "ice" | "cast-red" | "cast-green";
/** Màu chữ [trên, dưới]: càng đau càng ngả cam đỏ */
const INK: Record<Ink, [string, string]> = {
  soft: ["#ffffff", "#e8ecff"],
  warm: ["#fff3a6", "#ffc93c"],
  hot: ["#ffd84a", "#ff5a1f"],
  gold: ["#ffe88a", "#ffb627"],
  red: ["#ff8a98", "#ff3d58"],
  steel: ["#f2f7ff", "#a9bbdc"],
  ice: ["#ffffff", "#63d4ff"],
  "cast-red": ["#ffb39a", "#ff2f2f"],
  "cast-green": ["#dcffd8", "#2fd877"],
};
const GLYPH = 48;
interface Glyph {
  c: HTMLCanvasElement;
  w: number;
}
const glyphs = new Map<string, Glyph>();
/** Một chữ cái vẽ sẵn (viền + màu chuyển): mỗi khung hình chỉ dán ảnh, không tô chữ lại */
function glyph(ch: string, ink: Ink): Glyph {
  const key = ink + ch;
  let hit = glyphs.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  const g = c.getContext("2d")!;
  const font = `900 ${GLYPH}px ui-sans-serif, system-ui, sans-serif`;
  g.font = font;
  const w = g.measureText(ch).width;
  c.width = Math.ceil(w + 20);
  c.height = GLYPH * 1.7;
  g.font = font;
  g.lineJoin = "round";
  g.lineWidth = 11;
  g.strokeStyle = "#1b1530";
  g.strokeText(ch, 10, GLYPH * 1.2);
  const grd = g.createLinearGradient(0, GLYPH * 0.45, 0, GLYPH * 1.2);
  grd.addColorStop(0.1, INK[ink][0]);
  grd.addColorStop(0.9, INK[ink][1]);
  g.fillStyle = grd;
  g.fillText(ch, 10, GLYPH * 1.2);
  glyphs.set(key, (hit = { c, w }));
  return hit;
}
/** Viết `text` cao `size` px, giữa tại (x, y) */
function write(g: CanvasRenderingContext2D, text: string, ink: Ink, x: number, y: number, size: number) {
  const k = size / GLYPH;
  let w = 0;
  for (const ch of text) w += glyph(ch, ink).w * k;
  let at = x - w / 2;
  for (const ch of text) {
    const { c, w: cw } = glyph(ch, ink);
    g.drawImage(c, at - 10 * k, y - GLYPH * 0.85 * k, c.width * k, c.height * k);
    at += cw * k;
  }
}

/** Một con số đang bay. Các đòn dồn dập gần nhau cộng vào cùng một số cho khỏi rối */
interface Num {
  kind: "dmg" | "gold" | "leak" | "block" | "break";
  x: number;
  z: number;
  y: number;
  v: number;
  born: number;
  /** Lần cộng thêm gần nhất (số nảy lên) */
  at: number;
  drift: number;
}
const MAX_NUMS = 40;
/** Cộng dồn: gần hơn bấy nhiêu ô, và số cũ chưa quá bấy nhiêu giây */
const MERGE: Record<Num["kind"], [number, number]> = { dmg: [0.75, 0.5], gold: [1.1, 0.35], leak: [9, 0.4], block: [0.8, 0.9], break: [0, 0] };
const LIFE: Record<Num["kind"], number> = { dmg: 0.7, gold: 0.95, leak: 1.1, block: 0.6, break: 1.5 };
const CAST_INK = { charge: "cast-red", heal: "cast-green", hurl: "hot" } as const;

/**
 * Chữ bay (sát thương, vàng nhận được, tên chiêu của trùm) vẽ trên một canvas 2D phủ lên cảnh 3D: rẻ hơn nhiều so với chữ 3D,
 * vị trí lấy từ hàm chiếu của camera (Controller.project). Đồ hoạ thấp: bỏ bớt các số nhỏ.
 */
export function FloatText({ ctrl, high }: { ctrl: Controller; high: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const g = cv.getContext("2d");
    if (!g) return;
    let raf = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, high ? 1.5 : 1);
    let r = cv.getBoundingClientRect();
    const fit = () => {
      r = cv.getBoundingClientRect();
      cv.width = Math.round(r.width * dpr);
      cv.height = Math.round(r.height * dpr);
    };
    const watch = new ResizeObserver(fit);
    watch.observe(cv);
    /** Khung trước có chữ: mới cần xoá */
    let dirty = false;
    let seen = ctrl.fxSeq;
    const nums: Num[] = [];
    const add = (kind: Num["kind"], x: number, z: number, y: number, v: number) => {
      const now = ctrl.clock;
      const [near, soon] = MERGE[kind];
      for (const n of nums) {
        if (n.kind !== kind || now - n.born > soon || Math.hypot(n.x - x, n.z - z) > near) continue;
        n.v += v;
        n.at = now;
        return;
      }
      if (nums.length >= MAX_NUMS) nums.shift();
      nums.push({ kind, x, z, y, v, born: now, at: now, drift: ((nums.length * 37) % 11) - 5 });
    };
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const now = ctrl.clock;
      for (const f of ctrl.fx) {
        if (f.seq <= seen) continue;
        const e = f.ev;
        if (e.type === "hit" && !e.poison) add("dmg", e.x, e.z, 1.25, e.dmg);
        else if (e.type === "kill") add("gold", e.x, e.z, 1.7, e.gold);
        else if (e.type === "leak") add("leak", ctrl.game.map.core.x, ctrl.game.map.core.z, 3.4, e.lives);
        else if (e.type === "block") add("block", e.x, e.z, 1.9, 1);
        else if (e.type === "bossBreak") add("break", e.x, e.z, 3.4, 0);
      }
      seen = ctrl.fxSeq;
      if (dirty) {
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.clearRect(0, 0, r.width, r.height);
        dirty = false;
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      // máy ngang thấp, điện thoại dọc: chữ nhỏ lại cho khỏi che trận
      const fitted = Math.min(1.1, Math.max(0.66, Math.min(Math.max(0.8, r.height / 720), r.width / 560)));
      let keep = 0;
      for (const n of nums) {
        const k = (now - n.at) / LIFE[n.kind];
        if (k >= 1) continue;
        nums[keep++] = n;
        if (n.kind === "dmg" && !high && n.v < 12) continue;
        const p = ctrl.project(n.x, n.y, n.z);
        if (!p) continue;
        const hot = n.v >= 55;
        const [text, ink, size]: [string, Ink, number] =
          n.kind === "dmg" ? [String(n.v), hot ? "hot" : n.v >= 22 ? "warm" : "soft", (13 + Math.min(19, 5.4 * Math.log(1 + n.v / 11))) * (hot ? 1.12 : 1)]
          : n.kind === "gold" ? [`+${n.v}`, "gold", n.v >= 100 ? 34 : n.v >= 25 ? 26 : 18]
          : n.kind === "leak" ? [`-${n.v}`, "red", 34]
          : n.kind === "block" ? ["CHẶN", "steel", 17]
          : ["HỎNG CHIÊU!", "ice", 36];
        // nảy: vừa hiện / vừa cộng thêm thì phồng to rồi co về
        const pop = Math.max(0, 1 - (now - n.at) / 0.14);
        const rise = Math.min(1, (now - n.born) / 0.9);
        g.globalAlpha = k < 0.65 ? 1 : 1 - (k - 0.65) / 0.35;
        write(g, text, ink, p.x - r.left + n.drift * 1.6 * rise, p.y - r.top - (1 - (1 - rise) ** 2) * 38, size * fitted * (1 + pop * (hot || n.kind === "break" ? 0.75 : 0.35)));
        dirty = true;
      }
      nums.length = keep;
      // trùm đang gồng: dấu chấm than treo trên đầu tới lúc ra chiêu (tên chiêu đã có ở dải báo phía trên)
      for (const e of ctrl.game.enemies) {
        if (e.castUntil <= ctrl.game.t) continue;
        const skill = bossSkill(e.kind);
        const p = skill && ctrl.project(e.x, 4, e.z);
        if (!skill || !p) continue;
        g.globalAlpha = 1;
        write(g, "!", CAST_INK[skill.cast], p.x - r.left, p.y - r.top, (46 + 6 * Math.sin(now * 18)) * fitted);
        dirty = true;
      }
      g.globalAlpha = 1;
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      watch.disconnect();
    };
  }, [ctrl, high]);
  return <canvas ref={ref} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden />;
}

/** Một dải mây bông (SVG): các múi tròn chồng nhau, đỉnh trắng, bụng màu `belly`; hai đầu nối liền để trôi vòng */
function cloudBand(seed: number, n: number, base: number, amp: number) {
  const r = createRng(seed);
  const puffs = Array.from({ length: n }, (_, i) => ({ x: ((i + 0.5 + (r.next() - 0.5) * 0.5) / n) * 1200, y: base - r.next() * amp, r: (1200 / n) * (0.8 + r.next() * 0.4) }));
  return [...puffs, ...puffs.map((p) => ({ ...p, x: p.x + 1200 }))];
}

/** Bầu trời theo bản đồ: dải màu đậm, mặt trời toả tia, mây bông và biển mây trôi chậm; nằm sau canvas trong suốt */
export function Sky({ theme, seed }: { theme: MapTheme; seed: number }) {
  const lava = !!theme.river;
  const bands = useMemo(() => [cloudBand(seed, 11, 150, 60), cloudBand(seed + 5, 9, 170, 70), cloudBand(seed + 9, 7, 200, 60)], [seed]);
  const belly = lava ? ["#8d3a6e", "#b94f6c", "#e27b63"] : theme.mist ? ["#95a3e0", "#aab8ea", "#c5d1f3"] : ["#63bdf3", "#8ad2f8", "#b4e6fc"];
  const top = lava ? ["#c9617f", "#ee8f74", "#ffc08a"] : theme.mist ? ["#c9d3f6", "#dde5fb", "#f2f5ff"] : ["#a6defb", "#d5f2ff", "#ffffff"];
  const sun = lava ? "255,196,120" : theme.mist ? "240,244,255" : "255,250,210";
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" style={{ background: `linear-gradient(180deg, ${theme.skyTop} 0%, ${theme.skyBottom} 78%)` }} aria-hidden>
      <style>{`@keyframes pd-drift{to{transform:translateX(-50%)}}@keyframes pd-rays{to{transform:rotate(360deg)}}@media (prefers-reduced-motion:reduce){.pd-sky *{animation:none!important}}`}</style>
      <div className="pd-sky absolute inset-0">
        {/* tia nắng */}
        <div className="absolute left-[14%] top-[6%] h-0 w-0">
          <div
            className="absolute -left-[90vmax] -top-[90vmax] h-[180vmax] w-[180vmax] rounded-full"
            style={{
              background: `repeating-conic-gradient(rgba(${sun},0.2) 0deg 7deg, rgba(${sun},0) 12deg 22deg)`,
              maskImage: "radial-gradient(circle, #000 0%, transparent 58%)",
              WebkitMaskImage: "radial-gradient(circle, #000 0%, transparent 58%)",
              animation: "pd-rays 160s linear infinite",
            }}
          />
          <div className="absolute -left-44 -top-44 h-88 w-88 rounded-full" style={{ background: `radial-gradient(circle, rgba(${sun},1) 0%, rgba(${sun},0.9) 16%, rgba(${sun},0.35) 30%, rgba(${sun},0) 68%)` }} />
        </div>
        {bands.map((puffs, i) => (
          <svg
            key={i}
            viewBox="0 0 2400 320"
            preserveAspectRatio="none"
            className="absolute left-0 w-[200%] min-w-[1800px]"
            style={{ bottom: `${[30, 13, -4][i]}%`, height: `${[26, 30, 34][i]}%`, animation: `pd-drift ${[260, 190, 130][i]}s linear infinite` }}
          >
            <defs>
              <linearGradient id={`pd-cl-${seed}-${i}`} x1="0" y1="40" x2="0" y2="320" gradientUnits="userSpaceOnUse">
                <stop offset="0" stopColor={top[i]} />
                <stop offset="0.75" stopColor={belly[i]} />
              </linearGradient>
            </defs>
            <g fill={`url(#pd-cl-${seed}-${i})`}>
              {puffs.map((p, k) => (
                <ellipse key={k} cx={p.x} cy={p.y + p.r * 0.5} rx={p.r} ry={p.r * 0.78} />
              ))}
              <rect x="0" y={Math.max(...puffs.map((p) => p.y + p.r * 0.5))} width="2400" height="400" />
            </g>
          </svg>
        ))}
      </div>
    </div>
  );
}
