"use client";
/**
 * Thư khố — phần "là một nơi chốn chứ không phải bản demo":
 *  • ArchivePages: 5 trang "Hồi âm" (ghi chép toán rách) nằm trên sàn hành lang; nhặt (F) → đọc trang; đủ 5 → mở Ghi chép
 *    thực địa "archivegraph" (đồ thị liên thông + bất biến + ngưỡng thấm). Lưu localStorage.
 *  • ArchiveGuide: "Người thủ thư" — người kiểm sổ của Phòng Đối soát (cơ quan hư cấu), một hồn hiền dẫn đường. Chỉ hiện ra NGAY
 *    SAU khi một hồ sơ được đối soát (nhặt một trang Hồi âm), đứng yên cạnh chỗ đó, tay cầm thẻ sổ giấy, tay kia chỉ về nơi lưu
 *    trang kế tiếp (đủ trang: chỉ về ô cửa trăng), rồi tan dần. Không đuổi, không lại gần, không chớp đèn, không doạ giật.
 *    (Bỏ quy tắc cũ "chỉ di chuyển khi không bị nhìn" — trùng Weeping Angels / SCP-173; RESEARCH_EXPANSION.md §1.)
 *  • Tiếng động xa ngẫu nhiên (tủ thép đóng, bước chân trên trần, ống nước).
 * Logic thuần + test: lib/world/archiveLayout.ts (PAGES, pageNear, nextPage, guideTarget, guideSpot, guideAlpha).
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { create } from "zustand";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { useWorld } from "../../store";
import { t as tt } from "@/lib/world/i18n";
import { sfx } from "@/lib/world/sfx";
import { registerAction } from "../../actions";
import { unlockNote } from "../../story/quest";
import { archiveFloor, CELL, GUIDE, guideAlpha, guideSpot, guideTarget, hash3, PAGES, pageNear, pagePos, type EpochFn } from "@/lib/world/archiveLayout";
import { loadPages, PAGE_TEXT, pageCount, savePages } from "@/lib/world/archivePages";
import { archiveCue } from "./archiveSafety";
import { ledgerCardTexture } from "./archiveSigns";

/**
 * trạng thái trang: mặt nạ đã nhặt + trang đang mở đọc (−1 = không) + tầng đang đứng (trang chỉ ở tầng đầu)
 * + hồ sơ vừa được đối soát (vị trí, số thứ tự sự kiện) → Người thủ thư hiện ra ở đó sau khi gấp trang lại
 */
export const useArchivePages = create<{ got: number; open: number; floor: number; rec: { x: number; z: number; n: number } | null }>(() => ({
  got: typeof window === "undefined" ? 0 : loadPages(),
  open: -1,
  floor: 0,
  rec: null,
}));
/** báo một hồ sơ vừa được đối soát ở (x, z) — nhặt trang; sau này: giải cửa / ghép thẻ */
export function recordReconciled(x: number, z: number) {
  const r = useArchivePages.getState().rec;
  useArchivePages.setState({ rec: { x, z, n: (r?.n ?? 0) + 1 } });
}

export function ArchivePages() {
  const lang = useWorld((s) => s.lang);
  const got = useArchivePages((s) => s.got);
  const open = useArchivePages((s) => s.open);
  const floor = useArchivePages((s) => s.floor);
  // giấy: tấm mỏng màu ngà, hơi tự phát sáng để đèn pin "bắt" được từ xa
  const { geo, mat } = useMemo(() => {
    const g = new THREE.BoxGeometry(0.21, 0.003, 0.297);
    const m = new THREE.MeshStandardMaterial({ color: "#d9d0bb", roughness: 0.85, emissive: new THREE.Color("#fff1cf"), emissiveIntensity: 0.06 });
    return { geo: g, mat: m };
  }, []);
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  // nhặt trang gần nhất (F)
  useEffect(
    () =>
      registerAction("archive-page", () => {
        const p = useWorld.getState().player;
        const st = useArchivePages.getState();
        const k = pageNear(p.x, p.z, st.got);
        if (k < 0) return;
        const g = st.got | (1 << k);
        savePages(g);
        useArchivePages.setState({ got: g, open: k });
        const pp = pagePos(k);
        recordReconciled(pp.x, pp.z);
        sfx.pickup(pageCount(g) === PAGES.length);
        if (pageCount(g) === PAGES.length) unlockNote("archivegraph");
      }),
    [],
  );
  // thẻ trang (DOM thường gắn vào body — trong cây R3F không dùng được react-dom; drei Html ẩn khi gốc nằm sau máy quay)
  useEffect(() => {
    if (open < 0) return;
    const n = pageCount(useArchivePages.getState().got);
    const back = document.createElement("div");
    back.setAttribute("role", "dialog");
    Object.assign(back.style, { position: "fixed", inset: "0", zIndex: "60", display: "grid", placeItems: "center", background: "rgba(4,4,6,0.55)", cursor: "pointer" });
    const card = document.createElement("div");
    Object.assign(card.style, {
      width: "min(520px, calc(100vw - 32px))",
      padding: "28px 30px 22px",
      background: "linear-gradient(180deg, #e9e0c9, #d8ccb0)",
      color: "#2b2418",
      borderRadius: "3px",
      boxShadow: "0 18px 60px rgba(0,0,0,0.6), inset 0 0 40px rgba(120,90,40,0.25)",
      fontFamily: "'Noto Serif', 'Times New Roman', Times, serif", // Georgia thiếu dấu tiếng Việt
      transform: `rotate(${open % 2 ? -1.2 : 0.9}deg)`,
    });
    const head = document.createElement("div");
    Object.assign(head.style, { fontSize: "12px", letterSpacing: "0.18em", textTransform: "uppercase", opacity: "0.7", marginBottom: "12px" });
    head.textContent = tt(lang, "archivePageTitle", { n: open + 1 });
    const body = document.createElement("div");
    Object.assign(body.style, { fontSize: "17px", lineHeight: "1.6", fontStyle: "italic" });
    body.textContent = PAGE_TEXT[open][lang];
    const foot = document.createElement("div");
    Object.assign(foot.style, { marginTop: "18px", fontSize: "12px", opacity: "0.65", display: "flex", justifyContent: "space-between", gap: "12px" });
    const a = document.createElement("span");
    a.textContent = n === PAGES.length ? tt(lang, "archivePagesDone") : `${n}/${PAGES.length}`;
    const b = document.createElement("span");
    b.textContent = tt(lang, "archivePageClose");
    foot.append(a, b);
    card.append(head, body, foot);
    back.append(card);
    back.addEventListener("click", () => useArchivePages.setState({ open: -1 }));
    document.body.append(back);
    return () => back.remove();
  }, [open, lang]);
  // đóng trang: F / Esc / nhấp
  useEffect(() => {
    if (open < 0) return;
    const close = (e: KeyboardEvent) => {
      if (e.key === "f" || e.key === "F" || e.key === "Escape") {
        e.stopPropagation();
        useArchivePages.setState({ open: -1 });
      }
    };
    const id = setTimeout(() => window.addEventListener("keydown", close, true), 250);
    return () => {
      clearTimeout(id);
      window.removeEventListener("keydown", close, true);
    };
  }, [open]);
  return (
    <group name="perf:ar_pages">
      {PAGES.map((pg, k) =>
        got & (1 << k) || floor > 0 ? null : (
          <mesh key={k} geometry={geo} material={mat} position={[pagePos(k).x, 0.006, pagePos(k).z]} rotation={[0, pg.rot, 0]} receiveShadow />
        ),
      )}
    </group>
  );
}

/**
 * Người thủ thư — người kiểm sổ: dáng người bình thường (~1,8 m), áo khoác dài, mũ lưỡi trai kiểu nhân viên lưu trữ, thẻ tên giấy
 * trên ngực; tay trái co trước ngực giữ thẻ sổ (lưới riêng), tay phải là lưới riêng xoay quanh vai để chỉ đường.
 */
function bodyGeometry() {
  const prof: THREE.Vector2[] = [
    [0.001, 0],
    [0.27, 0.0],
    [0.25, 0.08],
    [0.22, 0.5],
    [0.19, 0.95],
    [0.18, 1.2],
    [0.22, 1.36],
    [0.23, 1.45],
    [0.14, 1.53],
    [0.055, 1.56],
    [0.05, 1.64],
    [0.001, 1.65],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const coat = new THREE.LatheGeometry(prof, 16);
  const head = new THREE.SphereGeometry(0.11, 14, 10);
  head.scale(0.9, 1.1, 0.95);
  head.translate(0, 1.74, 0.01);
  // mũ lưỡi trai: chóp + lưỡi phía trước (+z)
  const cap = new THREE.CylinderGeometry(0.108, 0.112, 0.07, 14);
  cap.translate(0, 1.83, 0.0);
  const brim = new THREE.BoxGeometry(0.16, 0.012, 0.09);
  brim.translate(0, 1.8, 0.12);
  const parts: THREE.BufferGeometry[] = [coat.toNonIndexed(), head.toNonIndexed(), cap.toNonIndexed(), brim.toNonIndexed()];
  // tay trái (x +): bắp tay buông, cẳng tay co ra trước ngực
  const up = new THREE.CapsuleGeometry(0.045, 0.36, 4, 8);
  up.rotateZ(0.12);
  up.translate(0.24, 1.2, 0.02);
  const lo = new THREE.CapsuleGeometry(0.04, 0.3, 4, 8);
  lo.rotateX(Math.PI / 2 - 0.25);
  lo.translate(0.2, 1.02, 0.17);
  for (const g of [up, lo]) {
    parts.push(g.toNonIndexed());
    g.dispose();
  }
  const g = mergeGeometries(parts);
  [coat, head, cap, brim].forEach((x) => x.dispose());
  parts.forEach((x) => x.dispose());
  g.computeVertexNormals();
  return g;
}
/** tay chỉ đường: từ vai (gốc) dọc trục +z, ngón trỏ ở đầu */
function armGeometry() {
  const a = new THREE.CapsuleGeometry(0.043, 0.56, 4, 8);
  a.rotateX(Math.PI / 2);
  a.translate(0, 0, 0.33);
  const f = new THREE.CapsuleGeometry(0.014, 0.08, 3, 6);
  f.rotateX(Math.PI / 2);
  f.translate(0, 0, 0.7);
  const g = mergeGeometries([a.toNonIndexed(), f.toNonIndexed()]);
  a.dispose();
  f.dispose();
  g.computeVertexNormals();
  return g;
}
/** vai phải (cục bộ thân) */
const SHOULDER: [number, number, number] = [-0.23, 1.4, 0.02];
const pagesDone = (got: number) => pageCount(got) === PAGES.length;

export function ArchiveGuide({ epochOf }: { epochOf: EpochFn }) {
  const root = useRef<THREE.Group>(null);
  const arm = useRef<THREE.Group>(null);
  // vải sẫm xanh mực hơi tự phát sáng (đọc được trong bóng tối, không cần chớp đèn), trong mờ để "hiện dần / tan dần".
  // Gắn sẵn (ẩn) từ đầu → PrewarmShaders biên dịch luôn, không dịch đồng bộ lúc nó hiện ra.
  const res = useMemo(() => {
    const cardTex = ledgerCardTexture();
    return {
      body: bodyGeometry(),
      armG: armGeometry(),
      cardG: new THREE.PlaneGeometry(0.17, 0.235),
      tagG: new THREE.PlaneGeometry(0.07, 0.045),
      cloth: new THREE.MeshStandardMaterial({ name: "ar_guide", color: "#323a46", roughness: 0.7, emissive: new THREE.Color("#18222e"), emissiveIntensity: 1, transparent: true, opacity: 0 }),
      paper: new THREE.MeshStandardMaterial({ name: "ar_guide_card", color: "#ffffff", map: cardTex, emissive: new THREE.Color("#ffffff"), emissiveMap: cardTex, emissiveIntensity: 0.35, roughness: 0.9, side: THREE.DoubleSide, transparent: true, opacity: 0 }),
      cardTex,
    };
  }, []);
  useEffect(
    () => () => {
      res.body.dispose();
      res.armG.dispose();
      res.cardG.dispose();
      res.tagG.dispose();
      res.cloth.dispose();
      res.paper.dispose();
      res.cardTex?.dispose();
    },
    [res],
  );
  const st = useMemo(() => ({ seen: 0, pending: null as null | { x: number; z: number }, on: false, t0: 0, x: 0, z: 0, tx: 0, tz: 0, t: 0, nextSound: 12 }), []);
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    const w = window as unknown as Record<string, unknown>;
    w.__guide = st;
    // bản dev: giả lập một hồ sơ vừa được đối soát ngay chỗ đứng
    w.__guideAt = () => {
      const p = useWorld.getState().player;
      recordReconciled(p.x, p.z);
    };
  }, [st]);

  useFrame((_, dt) => {
    st.t += dt;
    const t = st.t;
    const g = root.current;
    // tiếng động xa (không hình)
    if (t > st.nextSound) {
      st.nextSound = t + 18 + Math.random() * 24;
      sfx.distant(Math.floor(Math.random() * 3), 0.25 + Math.random() * 0.3);
    }
    const pg = useArchivePages.getState();
    if (pg.rec && pg.rec.n !== st.seen) {
      st.seen = pg.rec.n;
      st.pending = { x: pg.rec.x, z: pg.rec.z };
    }
    // xuất hiện sau khi người chơi gấp trang lại (để còn nhìn thấy), chỉ ở tầng đầu (nơi có trang)
    if (st.pending && pg.open < 0) {
      const src = st.pending;
      st.pending = null;
      const tgt = guideTarget(pg.got);
      const spot = archiveFloor() === 0 ? guideSpot(src.x, src.z, tgt.x, tgt.z, epochOf) : null;
      archiveCue("guide", "\u{1F4C7}", tt(useWorld.getState().lang, pagesDone(pg.got) ? "archiveGuideDone" : "archiveGuide"), 0, 6500);
      if (spot && g) {
        // đứng lệch tất định trong ô (không giữa lối), quay mặt về người chơi lúc hiện — rồi đứng yên
        st.x = spot[0] * CELL + (hash3(spot[0], spot[1], 301) - 0.5) * 1.2;
        st.z = spot[1] * CELL + (hash3(spot[0], spot[1], 302) - 0.5) * 1.2;
        st.tx = tgt.x;
        st.tz = tgt.z;
        st.t0 = t;
        st.on = true;
        sfx.rustle(0.55);
        const p = useWorld.getState().player;
        g.position.set(st.x, 0, st.z);
        const yaw = Math.atan2(p.x - st.x, p.z - st.z);
        g.rotation.y = yaw;
        // tay phải: hướng tới đích (thế giới) → cục bộ thân; hơi chúc xuống
        arm.current?.rotation.set(0.12, Math.atan2(st.tx - st.x, st.tz - st.z) - yaw, 0, "YXZ");
      }
    }
    if (!g) return;
    if (!st.on) {
      g.visible = false;
      return;
    }
    // người chơi bước sát lại → tan dần sớm (nó không bao giờ tiến về phía người chơi)
    const p = useWorld.getState().player;
    let age = t - st.t0;
    if (Math.hypot(p.x - st.x, p.z - st.z) < 1.6 && age < GUIDE.in + GUIDE.hold) {
      st.t0 = t - (GUIDE.in + GUIDE.hold);
      age = GUIDE.in + GUIDE.hold;
    }
    const a = guideAlpha(age);
    if (a <= 0 && age > GUIDE.in) {
      st.on = false;
      g.visible = false;
      return;
    }
    g.visible = true;
    res.cloth.opacity = 0.88 * a;
    res.paper.opacity = a;
    // thở rất nhẹ (không nhảy hình)
    g.position.y = Math.sin(t * 1.3) * 0.006;
  });

  return (
    <group ref={root} name="perf:ar_guide" visible={false}>
      <mesh geometry={res.body} material={res.cloth} castShadow />
      {/* thẻ tên giấy trên ngực */}
      <mesh geometry={res.tagG} material={res.paper} position={[0.08, 1.32, 0.2]} rotation={[-0.12, 0, 0]} />
      {/* thẻ sổ giấy trên tay trái, nghiêng về phía người nhìn */}
      <mesh geometry={res.cardG} material={res.paper} position={[0.19, 1.1, 0.33]} rotation={[-0.55, 0.15, 0]} />
      <group ref={arm} position={SHOULDER}>
        <mesh geometry={res.armG} material={res.cloth} />
      </group>
    </group>
  );
}
