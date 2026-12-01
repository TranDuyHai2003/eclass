"use client";
/**
 * "Look" của Quần đảo Mạch Nguồn (Giai đoạn 1 — hình ảnh; docs/ai-reviews/factory-map/RESEARCH_RENDER_CODEX.md §3–4, PLAN.md).
 * Một chỗ cho mọi thứ quyết định khung hình ngoài hình khối: bảng màu + hướng nắng theo đảo, vật liệu toon lai PBR (dải specular +
 * viền sáng theo vai trò vật liệu), sàn xưởng thiết kế (tấm sàn, mép kè, lưới chỉ khi xây), bóng tiếp xúc / bóng giả theo hướng nắng
 * đọc từ MỘT texture chiếm chỗ (W+2)×(H+2), biển có bọt bờ, trời, cỏ ven bờ, và lớp "tiêu điểm" (chọn công trình → cổng + tuyến hàng
 * nổi lên, phần còn lại lùi xuống).
 *
 * Texture chiếm chỗ `occ` (RGBA8, một texel / ô + viền 1 ô = nước):
 *  R = chiếm chỗ (công trình 1, băng 0,55) → bóng tiếp xúc trên sàn (lọc song tuyến = mềm sẵn);
 *  G = tiêu điểm (1 đang chọn · 0,7 tuyến / cổng liên quan · 0 còn lại);
 *  B = chiều cao / 2,5 m → bóng giả theo hướng nắng khi không có shadow map (điện thoại);
 *  A = đất (1) / nước (0) → mép kè, bọt bờ.
 * Đổi đảo = đổi uniform (không biên dịch lại shader). Mọi vật liệu dùng chung một bộ uniform `lookU`.
 */
import * as THREE from "three";
import { DX, DY, KIND } from "@/lib/world/factory/defs";
import { GRADIENT } from "../fx/shaders";
import type { MirrorEnt } from "./factoryState";

// ───────────── bảng màu theo đảo ─────────────

export type IslandId = "binhLuu" | "eoBacDa";
export interface IslandLook {
  /** hướng TỚI mặt trời (thế giới; +x Đông, −z Bắc — máy quay mặc định nhìn về Bắc) */
  sun: [number, number, number];
  sunCol: string;
  key: number;
  hemiSky: string;
  hemiGround: string;
  hemi: number;
  amb: number;
  ground: string;
  /** mép kè quanh sàn xưởng */
  curb: string;
  /** vách đất / đá dưới mép sàn */
  side: string;
  sand: string;
  wet: string;
  grassA: string;
  grassB: string;
  shallow: string;
  deep: string;
  foam: string;
  skyZen: string;
  skyHor: string;
  /** sương (fx/sceneLook): ngược nắng / phía nắng */
  fogAway: string;
  fogSun: string;
  /** chỉnh màu (fx/SceneAtmos) */
  grade: { shadow: [number, number, number]; high: [number, number, number]; lift: [number, number, number]; vibrance: number; contrast: number };
  /** tỉ lệ cạnh tối của bóng (nhân màu sàn trong bóng) */
  shadowTint: string;
  /** hạt đá trên tấm sàn (0 = sàn xưởng mịn, 1 = basalt) */
  stone: number;
  /** nhân màu lá alpha-cut của đạo cụ (Bậc Đá: rêu) */
  leafTint: string;
  /** khối chắn (ô đá) — đỉnh / vách (Bình Lưu: kè gốm kem; Bậc Đá: basalt) */
  rockTop: string;
  rockSide: string;
  /** A1b — sàn xưởng kiểu AIC: tấm composite sáng (deck), viền thép mô-đun 4×4 (trim), vùng sơn chức năng (zone), dải LED mép sân */
  deck: string;
  trim: string;
  zone: string;
  led: string;
  /** A1c — sân đỗ bê tông quanh sân xưởng (thay bãi cát) + kè khối đá xuống nước + vạch sơn an toàn mép sân đỗ */
  apron: string;
  revet: string;
  paintY: string;
}

/**
 * Bến Bình Lưu: đất xưởng sage, gốm kem, nước ngọc nông → sâu; nắng sáng từ phía Tây (trái màn hình) hơi về phía máy quay → bóng đổ
 * sang phải, mặt trước máy vẫn nhận nắng. Eo Bậc Đá: basalt xám xanh, nước sâu, nắng xiên chiều từ phía Đông (phải) ấm, trời xám lam.
 * (Màu theo RESEARCH_PHASE1_CODEX §3 + RESEARCH_RENDER_CODEX §4.1 — thiết kế gốc của dự án.)
 */
export const ISLANDS: Record<IslandId, IslandLook> = {
  binhLuu: {
    sun: [-0.62, 0.7, 0.34],
    sunCol: "#fff3e0",
    key: 2.2,
    hemiSky: "#d9eef6",
    hemiGround: "#8a917a",
    hemi: 1.0,
    amb: 0.08,
    ground: "#aab59a",
    curb: "#e2d8c0",
    side: "#9a8a72",
    sand: "#dfc898",
    wet: "#b49d74",
    grassA: "#6f8f4c",
    grassB: "#a9bd6a",
    shallow: "#62c0b8",
    deep: "#1e7a90",
    foam: "#f6f2e6",
    skyZen: "#5ea8d6",
    skyHor: "#eef2ea",
    fogAway: "#cadfe8",
    fogSun: "#ffe6c4",
    grade: { shadow: [0.95, 0.98, 1.05], high: [1.03, 1.0, 0.96], lift: [0.002, 0.004, 0.007], vibrance: 0.12, contrast: 0.08 },
    shadowTint: "#7f86a8",
    stone: 0.25,
    leafTint: "#ffffff",
    rockTop: "#ddd3bd",
    rockSide: "#a99c84",
    deck: "#c4c8bb",
    trim: "#596470",
    zone: "#9fc4b6",
    led: "#9af5d6",
    apron: "#b9b8ae",
    revet: "#7d8790",
    paintY: "#e6b94f",
  },
  eoBacDa: {
    sun: [0.7, 0.52, 0.3],
    sunCol: "#ffdcb4",
    key: 2.25,
    hemiSky: "#cbd8e8",
    hemiGround: "#555d68",
    hemi: 0.95,
    amb: 0.08,
    ground: "#8c99a3",
    curb: "#b6bfbf",
    side: "#414957",
    sand: "#a3a6a0",
    wet: "#6f7774",
    grassA: "#5d6b48",
    grassB: "#7f8d5c",
    shallow: "#4a8e9a",
    deep: "#21506a",
    foam: "#e7eef0",
    skyZen: "#6b93c0",
    skyHor: "#efdcc4",
    fogAway: "#a8b6c6",
    fogSun: "#ffcfa0",
    grade: { shadow: [0.93, 0.97, 1.08], high: [1.05, 1.0, 0.94], lift: [0.002, 0.004, 0.01], vibrance: 0.08, contrast: 0.08 },
    shadowTint: "#6d7598",
    stone: 1,
    leafTint: "#c9d2a4",
    rockTop: "#abb5b6",
    rockSide: "#84929e",
    deck: "#b3bdc6",
    trim: "#4f5966",
    zone: "#93b5c0",
    led: "#9fe8f5",
    apron: "#a7adb2",
    revet: "#5f6b78",
    paintY: "#dfae4c",
  },
};
/**
 * A1b: ánh sáng / nước / trời sáng trong hơn (kiểu anime "Endfield": nắng trắng ấm, trời lam trong, nước ngọc bão hoà, ambient đều
 * thấp hơn để mặt khuất có khối) + viền sáng máy rõ hơn. Giá trị A1 cũ giữ ở đây CHỈ cho móc dev so sánh (`a1b: false`).
 */
const A1_PREV: Record<IslandId, Partial<IslandLook>> = {
  binhLuu: {
    sunCol: "#fff0d8", key: 2.05, hemiSky: "#d6ecf0", hemiGround: "#7d8a63", hemi: 0.95, amb: 0.1, shallow: "#77b4ac", deep: "#2f7c88",
    skyZen: "#79b4cc", skyHor: "#f2e7d3", fogAway: "#c3d8de", fogSun: "#ffe2bd",
    grade: { shadow: [0.95, 0.98, 1.05], high: [1.035, 1.0, 0.955], lift: [0.002, 0.004, 0.007], vibrance: 0.1, contrast: 0.06 },
  },
  eoBacDa: { sunCol: "#ffd9ae", key: 2.15, hemiSky: "#c7d3e2", hemiGround: "#4c535d", hemi: 0.9, amb: 0.1, shallow: "#4f7f8a", deep: "#2b4b5a", skyZen: "#7d93ad", skyHor: "#ead7c0" },
};
const A1B_NOW: Record<IslandId, Partial<IslandLook>> = {
  binhLuu: Object.fromEntries(Object.keys(A1_PREV.binhLuu).map((k) => [k, ISLANDS.binhLuu[k as keyof IslandLook]])),
  eoBacDa: Object.fromEntries(Object.keys(A1_PREV.eoBacDa).map((k) => [k, ISLANDS.eoBacDa[k as keyof IslandLook]])),
};
/** viền sáng máy (uRimK) của A1b */
export const A1B_RIM = 1.45;
/** bật / tắt bảng sáng A1b (móc dev so sánh); gọi applyIslandLook sau đó */
export function setA1bLook(on: boolean) {
  for (const id of ["binhLuu", "eoBacDa"] as IslandId[]) Object.assign(ISLANDS[id], on ? A1B_NOW[id] : A1_PREV[id]);
  lookU.uRimK.value = on ? A1B_RIM : 1;
}

/** đảo của màn (levels2: "binhluu" / "bacda") → id look */
/** đảo → bộ nhìn: Cao nguyên Gốm + Bãi Dấu Tích (đá, bậc) mượn Eo Bậc Đá; Đầm Vọng Triều (đầm nước) mượn Bến Bình Lưu — bộ nhìn riêng chờ đợt mỹ thuật */
/** lượt 5: Vịnh Thuỷ Lộ (màn 22–24) — khối chắn là vách đá tự nhiên (cột basalt + màu đá Bậc Đá), không phải bệ kè gốm */
export const cliffRocks = (spec: object | undefined): boolean => !!spec && "island" in spec && spec.island === "thuylo";
export const islandOf = (spec: object | undefined): IslandId => (spec && "island" in spec && (spec.island === "bacda" || spec.island === "caonguyen" || spec.island === "dautich") ? "eoBacDa" : "binhLuu");

// ───────────── uniform dùng chung ─────────────

const col = (c: string) => new THREE.Color(c);
const v3 = (a: readonly number[]) => new THREE.Vector3(a[0], a[1], a[2]);

export const lookU = {
  uTime: { value: 0 },
  /** 0 = đứng yên (giảm chuyển động) */
  uMotion: { value: 1 },
  uSunW: { value: v3(ISLANDS.binhLuu.sun).normalize() },
  uSunCol: { value: col(ISLANDS.binhLuu.sunCol) },
  uGround: { value: col(ISLANDS.binhLuu.ground) },
  uCurb: { value: col(ISLANDS.binhLuu.curb) },
  uSide: { value: col(ISLANDS.binhLuu.side) },
  uSand: { value: col(ISLANDS.binhLuu.sand) },
  uWet: { value: col(ISLANDS.binhLuu.wet) },
  uShallow: { value: col(ISLANDS.binhLuu.shallow) },
  uDeep: { value: col(ISLANDS.binhLuu.deep) },
  uFoam: { value: col(ISLANDS.binhLuu.foam) },
  uSkyZen: { value: col(ISLANDS.binhLuu.skyZen) },
  uSkyHor: { value: col(ISLANDS.binhLuu.skyHor) },
  uShTint: { value: col(ISLANDS.binhLuu.shadowTint) },
  uGrassA: { value: col(ISLANDS.binhLuu.grassA) },
  uGrassB: { value: col(ISLANDS.binhLuu.grassB) },
  uStone: { value: ISLANDS.binhLuu.stone },
  /** texture chiếm chỗ + nửa cỡ lưới (W/2, H/2) + cỡ texture (W+2, H+2) */
  uOcc: { value: null as THREE.DataTexture | null },
  uOccHalf: { value: new THREE.Vector2(6, 3.5) },
  uOccSize: { value: new THREE.Vector2(14, 9) },
  /** lưới ô (0 = ẩn — chỉ hiện khi đang cầm công cụ xây) */
  uGrid: { value: 0 },
  /** bóng giả theo hướng nắng (1 khi KHÔNG có shadow map) · bóng tiếp xúc */
  uFakeSh: { value: 1 },
  /** ma trận bóng của đèn nắng (thế giới → [0,1]³ của shadow map, khớp map đang dùng kể cả khi cache) + có shadow map thật */
  uShMat: { value: new THREE.Matrix4() },
  uShOn: { value: 0 },
  uAoK: { value: 1 },
  /** tiêu điểm đang bật (có công trình chọn / trỏ) */
  uFocusOn: { value: 0 },
  uSelCol: { value: col("#ffd27a") },
  /** cường độ dải specular / viền sáng (0 = toon thuần) */
  uSpecK: { value: 0.8 },
  uRimK: { value: 1.45 },
  // ── cảnh quan (dressPlan): bản đồ sơn sàn (W+2)×(H+2), độ đậm sơn (lớp Quan sát → nhạt), atlas decal cho biển mã
  uDress: { value: null as THREE.DataTexture | null },
  uDressOn: { value: 0 },
  uDecalK: { value: 1 },
  uAtlas: { value: null as THREE.Texture | null },
  uAtlasOn: { value: 0 },
  uLeafTint: { value: col(ISLANDS.binhLuu.leafTint) },
  /** 1 = bản đồ có địa hình (bộ luật 2): ô mép lưới là nước = cửa eo / vịnh → bãi cát mở ra biển (bản đồ phẳng: giữ vành cát kín) */
  uMouth: { value: 0 },
  /** móc dev so sánh trước / sau: 1 = sàn kiểu cũ (tấm 2×2 cho cả hai đảo, không vũng nước) */
  uLegacy: { value: 0 },
  // ── A1b: sàn kiểu AIC (0 = sàn A1 — móc dev so sánh `__factoryDress.setState({ a1b: false })`)
  uDeck: { value: 1 },
  uDeckCol: { value: col(ISLANDS.binhLuu.deck) },
  uTrim: { value: col(ISLANDS.binhLuu.trim) },
  uZone: { value: col(ISLANDS.binhLuu.zone) },
  uLed: { value: col(ISLANDS.binhLuu.led) },
  // ── A1c: sân đỗ bê tông + kè khối đá thay bãi cát (0 = bãi cát A1b — móc dev `__factoryDress.setState({ a1c: false })`)
  uA1c: { value: 1 },
  uApron: { value: col(ISLANDS.binhLuu.apron) },
  uRevet: { value: col(ISLANDS.binhLuu.revet) },
  uPaintY: { value: col(ISLANDS.binhLuu.paintY) },
  // ── lượt "Sống động": ngày – đêm (factoryDay.ts / FactoryDayNight.tsx). uNight 0…1: sao, cửa sổ, vệt đèn sàn, phản chiếu đèn bờ.
  uNight: { value: 0 },
  /** vệt sáng dưới cột đèn pha (≤ POOL_MAX): xz tâm, bán kính, cường độ (w ≤ 0 = hết danh sách) — chỉ hiện khi uNight > 0 */
  uPools: { value: Array.from({ length: 12 }, () => new THREE.Vector4(0, 0, 1, 0)) },
  uPoolCol: { value: new THREE.Color(1.0, 0.72, 0.42) },
};
export const POOL_MAX = 12;
/** đặt vệt đèn sàn (cột đèn pha): tâm lùi vào sân để vệt rơi trên sàn, không trên mép nước */
export function setPools(list: { x: number; z: number; r: number; k: number }[]) {
  const a = lookU.uPools.value;
  for (let i = 0; i < POOL_MAX; i++) {
    const p = list[i];
    if (p) a[i].set(p.x, p.z, p.r, p.k);
    else a[i].set(0, 0, 1, 0);
  }
}
/** GLSL: ánh đèn ca đêm hắt xuống mặt (nhân albedo ở nơi gọi) — vòng lặp dừng ở mục w ≤ 0 */
const POOL = /* glsl */ `
uniform vec4 uPools[${12}]; uniform vec3 uPoolCol; uniform float uNight;
vec3 flPool(vec3 p) {
  if (uNight < 0.01) return vec3(0.0);
  float a = 0.0;
  for (int i = 0; i < ${12}; i++) {
    vec4 q = uPools[i];
    if (q.w <= 0.0) break;
    vec2 d = (p.xz - q.xy) / q.z;
    float r = max(0.0, 1.0 - dot(d, d));
    a += q.w * r * r;
  }
  return uPoolCol * min(a, 1.6) * uNight;
}`;

/** đặt bảng màu đảo vào uniform (đèn / sương do FactoryScene + SceneAtmos tự đọc ISLANDS) */
export function applyIslandLook(id: IslandId) {
  const L = ISLANDS[id];
  lookU.uSunW.value.set(...L.sun).normalize();
  const set = (k: keyof typeof lookU, c: string) => (lookU[k].value as THREE.Color).set(c);
  set("uSunCol", L.sunCol);
  set("uGround", L.ground);
  set("uCurb", L.curb);
  set("uSide", L.side);
  set("uSand", L.sand);
  set("uWet", L.wet);
  set("uShallow", L.shallow);
  set("uDeep", L.deep);
  set("uFoam", L.foam);
  set("uSkyZen", L.skyZen);
  set("uSkyHor", L.skyHor);
  set("uShTint", L.shadowTint);
  set("uGrassA", L.grassA);
  set("uGrassB", L.grassB);
  set("uLeafTint", L.leafTint);
  set("uDeckCol", L.deck);
  set("uTrim", L.trim);
  set("uZone", L.zone);
  set("uLed", L.led);
  set("uApron", L.apron);
  set("uRevet", L.revet);
  set("uPaintY", L.paintY);
  lookU.uStone.value = L.stone;
}

// ───────────── texture chiếm chỗ + tiêu điểm ─────────────

/** chiều cao hiển thị (m) theo loại — cho bóng giả; khớp tương đối với mẫu Blender (crateSrc 1,05 … windStation 2,2) */
export function entHeight(e: MirrorEnt): number {
  switch (e.kind) {
    case KIND.BELT:
      return 0.18;
    case KIND.SPLIT:
      return 0.55;
    case KIND.SINK:
      return 1.5;
    case KIND.SOURCE:
      return 1.1;
    case KIND.MACHINE:
      return 1.2;
    case KIND.CHEST:
      return 0.8;
    case KIND.INSERTER:
      return 0.85;
    case KIND.POLE:
      return 1.8;
    case KIND.GEN:
      return 2.1;
    case KIND.TUNNEL:
      return 0.6;
    case KIND.BRIDGE:
      return 0.75;
  }
  return 0.6;
}

export class OccMap {
  tex: THREE.DataTexture | null = null;
  private data = new Uint8Array(0);
  private W = 0;
  private H = 0;
  /** ô đang được tô tiêu điểm (để xoá nhanh) */
  private focused: number[] = [];

  /** dựng lại toàn bộ (đổi bố cục / đất) */
  build(W: number, H: number, land: Uint8Array, grid: Map<number, MirrorEnt>, tflags?: Uint8Array, waterBit = 1) {
    const TW = W + 2;
    const TH = H + 2;
    if (!this.tex || W !== this.W || H !== this.H) {
      this.tex?.dispose();
      this.data = new Uint8Array(TW * TH * 4);
      const t = new THREE.DataTexture(this.data, TW, TH, THREE.RGBAFormat);
      t.magFilter = THREE.LinearFilter;
      t.minFilter = THREE.LinearFilter;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.generateMipmaps = false;
      this.tex = t;
      this.W = W;
      this.H = H;
      this.focused = [];
    }
    const d = this.data;
    d.fill(0);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const o = ((y + 1) * TW + x + 1) * 4;
        const c = y * W + x;
        // ô đá / vách (không đất, không nước — bộ luật 2): là "bờ" chứ không phải nước; đổ bóng + bóng tiếp xúc như khối cao
        const rock = !land[c] && !!tflags && !(tflags[c] & waterBit);
        d[o + 3] = land[c] || rock ? 255 : 0;
        if (rock) {
          d[o] = 255;
          d[o + 2] = Math.min(255, Math.round(((0.45 + Math.max(0, cellElev(x, y))) / 2.5) * 255));
        }
      }
    for (const e of grid.values()) {
      if (e.x < 0 || e.y < 0 || e.x >= W || e.y >= H) continue;
      const o = ((e.y + 1) * TW + e.x + 1) * 4;
      d[o] = e.kind === KIND.BELT ? 140 : 255;
      d[o + 2] = Math.min(255, Math.round((entHeight(e) / 2.5) * 255));
    }
    // giữ tiêu điểm hiện có
    for (const c of this.focused) d[c * 4 + 1] = this.focusVal.get(c) ?? 0;
    this.tex.needsUpdate = true;
    lookU.uOcc.value = this.tex;
    lookU.uOccHalf.value.set(W / 2, H / 2);
    lookU.uOccSize.value.set(TW, TH);
  }
  private focusVal = new Map<number, number>();
  /** đặt tiêu điểm: ô → giá trị (255 đang chọn, 180 tuyến); rỗng = tắt */
  setFocus(cells: Map<number, number>) {
    if (!this.tex) return;
    const d = this.data;
    const TW = this.W + 2;
    for (const c of this.focused) d[c * 4 + 1] = 0;
    this.focused = [];
    this.focusVal.clear();
    for (const [cell, v] of cells) {
      const x = cell % this.W;
      const y = (cell / this.W) | 0;
      const t = (y + 1) * TW + x + 1;
      d[t * 4 + 1] = v;
      this.focused.push(t);
      this.focusVal.set(t, v);
    }
    this.tex.needsUpdate = true;
    lookU.uFocusOn.value = cells.size ? 1 : 0;
  }
  dispose() {
    this.tex?.dispose();
    this.tex = null;
    if (lookU.uOcc.value) lookU.uOcc.value = null;
  }
}

/** các hướng ra của thực thể (cùng luật với FactoryScene.feeds / lõi): bộ chia 3 ngả, bến không ra */
export function outsOf(e: MirrorEnt): number[] {
  if (e.kind === KIND.SPLIT) return [(e.dir + 3) & 3, e.dir, (e.dir + 1) & 3];
  if (e.kind === KIND.SINK || e.kind === KIND.POLE || e.kind === KIND.GEN) return [];
  return [e.dir];
}
const feedsInto = (n: MirrorEnt, x: number, y: number) => outsOf(n).some((d) => n.x + DX[d] === x && n.y + DY[d] === y);

/**
 * Tuyến hàng của một công trình / ô băng: đi XUÔI theo băng từ mọi đầu ra tới công trình kế tiếp (gồm nó), và NGƯỢC từ mọi đầu vào
 * tới công trình phía trước (gồm nó). Hầm / cầu: nhảy sang miệng kia. Thuần — test được.
 * Trả: ô → 255 (đang chọn) / 180 (tuyến) ; tối đa `cap` ô.
 */
export function routeCells(W: number, H: number, grid: Map<number, MirrorEnt>, sel: MirrorEnt, cap = 600): Map<number, number> {
  const out = new Map<number, number>();
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? undefined : grid.get(y * W + x));
  out.set(sel.y * W + sel.x, 255);
  const isPass = (e: MirrorEnt) => e.kind === KIND.BELT || e.kind === KIND.TUNNEL || e.kind === KIND.BRIDGE;
  // xuôi
  const down: MirrorEnt[] = [sel];
  const seenD = new Set<number>([sel.y * W + sel.x]);
  while (down.length && out.size < cap) {
    const e = down.pop()!;
    const next: MirrorEnt[] = [];
    if ((e.kind === KIND.TUNNEL || e.kind === KIND.BRIDGE) && e.p0 === 0 && e.p1 > 0) {
      const o = grid.get(e.p1);
      if (o) next.push(o);
    }
    for (const d of outsOf(e)) {
      const n = at(e.x + DX[d], e.y + DY[d]);
      if (n && !(n.kind === KIND.BELT && n.dir === ((d + 2) & 3))) next.push(n);
    }
    for (const n of next) {
      const c = n.y * W + n.x;
      if (seenD.has(c)) continue;
      seenD.add(c);
      if (!out.has(c)) out.set(c, 180);
      // dừng ở công trình / bộ chia kế tiếp (gồm nó): tuyến = đoạn hàng vào / ra trực tiếp của công trình đang chọn
      if (isPass(n)) down.push(n);
    }
  }
  // ngược
  const up: MirrorEnt[] = [sel];
  const seenU = new Set<number>([sel.y * W + sel.x]);
  while (up.length && out.size < cap) {
    const e = up.pop()!;
    for (let d = 0; d < 4; d++) {
      const n = at(e.x - DX[d], e.y - DY[d]);
      if (!n) continue;
      let ok = feedsInto(n, e.x, e.y);
      // miệng ra hầm / cầu: phía trước là miệng vào
      if (!ok && (e.kind === KIND.TUNNEL || e.kind === KIND.BRIDGE) && e.p0 === 1) ok = false;
      if (!ok) continue;
      const c = n.y * W + n.x;
      if (seenU.has(c)) continue;
      seenU.add(c);
      if (!out.has(c)) out.set(c, 180);
      if (isPass(n)) up.push(n);
    }
    if ((e.kind === KIND.TUNNEL || e.kind === KIND.BRIDGE) && e.p0 === 1 && e.p1 > 0) {
      const o = grid.get(e.p1);
      if (o && !seenU.has(e.p1)) {
        seenU.add(e.p1);
        out.set(e.p1, 180);
        up.push(o);
      }
    }
  }
  return out;
}

// ───────────── toon lai PBR (vá MeshToonMaterial) ─────────────

/**
 * Tham số vật liệu theo vai trò đỉnh của mẫu Blender (ROLE_NAMES: fixed, housing, panel, wood, stone, status):
 * [độ nhám, độ bóng]. Sơn lì rộng, gốm bóng hơn, gỗ / đá gần như không bóng; đèn không nhận.
 */
const ROLE_PBR = /* glsl */ `
vec2 flRolePbr(float r) {
  if (r < 0.5) return vec2(0.42, 0.55);
  if (r < 1.5) return vec2(0.55, 0.5);
  if (r < 2.5) return vec2(0.34, 0.7);
  if (r < 3.5) return vec2(0.88, 0.12);
  if (r < 4.5) return vec2(0.92, 0.06);
  return vec2(1.0, 0.0);
}`;

const TOON_PARS = /* glsl */ `
varying vec3 vViewPosition;
uniform float uSpecK;
uniform float uRimK;
struct ToonMaterial { vec3 diffuseColor; float rough; float spec; };
void RE_Direct_Toon( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {
  vec3 irradiance = getGradientIrradiance( geometryNormal, directLight.direction ) * directLight.color;
  reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
  // dải specular (bề rộng theo độ nhám, mép khử răng cưa theo fwidth) + viền sáng phía nắng — tắt theo bóng (directLight.color đã nhân bóng)
  vec3 N = geometryNormal;
  vec3 L = directLight.direction;
  vec3 V = geometryViewDir;
  float nl = dot( N, L );
  vec3 Hh = normalize( L + V );
  float nh = clamp( dot( N, Hh ), 0.0, 1.0 );
  float cut = mix( 0.985, 0.82, material.rough );
  float sw = max( fwidth( nh ), mix( 0.004, 0.03, material.rough ) );
  float band = smoothstep( cut - sw, cut + sw, nh ) * smoothstep( 0.0, 0.25, nl );
  float fr = 1.0 - clamp( dot( N, V ), 0.0, 1.0 );
  float rim = smoothstep( 0.6, 0.86, fr ) * smoothstep( -0.1, 0.45, nl );
  vec3 tint = mix( vec3( 1.0 ), material.diffuseColor * 1.6, 0.3 );
  reflectedLight.directSpecular += directLight.color * material.spec * ( band * 0.55 * uSpecK * tint + rim * 0.22 * uRimK * ( 0.35 + 0.65 * material.diffuseColor ) );
}
void RE_IndirectDiffuse_Toon( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {
  reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct RE_Direct_Toon
#define RE_IndirectDiffuse RE_IndirectDiffuse_Toon
`;

export type HybridOpts = {
  /** biểu thức GLSL (fragment) cho vec2(độ nhám, độ bóng) — có thể dùng flRolePbr(vRole) */
  pbr: string;
  /** đọc tiêu điểm theo gốc bản sao: "inst" (instanceMatrix), "off" (thuộc tính aOff), "none" */
  focus: "inst" | "off" | "none";
  /** có thuộc tính vai trò aRole (mẫu Blender) */
  role?: boolean;
};

/**
 * Vá shader toon đã có (gọi BÊN TRONG onBeforeCompile, sau các vá khác của vật liệu đó): thay lights_toon_pars bằng bản có dải
 * specular + viền, cộng directSpecular vào màu ra, đọc tiêu điểm từ texture chiếm chỗ (lùi phần ngoài tuyến khi có chọn).
 */
export function hybridToon(sh: THREE.WebGLProgramParametersWithUniforms, o: HybridOpts) {
  shadowFade(sh);
  Object.assign(sh.uniforms, {
    uSpecK: lookU.uSpecK,
    uRimK: lookU.uRimK,
    uOcc: lookU.uOcc,
    uOccHalf: lookU.uOccHalf,
    uOccSize: lookU.uOccSize,
    uFocusOn: lookU.uFocusOn,
    uSelCol: lookU.uSelCol,
  });
  const focus = o.focus !== "none";
  let vs = sh.vertexShader.replace(
    "#include <common>",
    `#include <common>
${focus ? "uniform sampler2D uOcc; uniform vec2 uOccHalf; uniform vec2 uOccSize; uniform float uFocusOn; varying float vFocus;" : ""}
${o.role ? "attribute float aRole; varying float vRole;" : ""}`,
  );
  if (focus)
    vs = vs.replace(
      "#include <project_vertex>",
      `#include <project_vertex>
vFocus = 1.0;
if (uFocusOn > 0.5) {
  ${o.focus === "inst" ? "#ifdef USE_INSTANCING\n  vec3 flO = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;\n  #else\n  vec3 flO = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;\n  #endif" : "vec3 flO = (modelMatrix * vec4(aOff, 1.0)).xyz;"}
  ivec2 flC = clamp(ivec2(floor(flO.xz + uOccHalf)) + 1, ivec2(0), ivec2(uOccSize) - 1);
  vFocus = texelFetch(uOcc, flC, 0).g;
}`,
    );
  if (o.role) vs = vs.replace("#include <begin_vertex>", "#include <begin_vertex>\nvRole = aRole;");
  sh.vertexShader = vs;
  sh.fragmentShader = sh.fragmentShader
    .replace(
      "#include <common>",
      `#include <common>
${ROLE_PBR}
${focus ? "uniform float uFocusOn; uniform vec3 uSelCol; varying float vFocus;" : ""}
${o.role ? "varying float vRole;" : ""}`,
    )
    .replace("#include <lights_toon_pars_fragment>", TOON_PARS)
    .replace(
      "#include <lights_toon_fragment>",
      `ToonMaterial material;
material.diffuseColor = diffuseColor.rgb;
{ vec2 flP = ${o.pbr}; material.rough = flP.x; material.spec = flP.y; }`,
    )
    .replace(
      "vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;",
      `vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + totalEmissiveRadiance;
${
  focus
    ? `if (uFocusOn > 0.5) {
  // tiêu điểm: ngoài tuyến lùi (tối + nhạt màu), công trình đang chọn có viền sáng màu chọn
  float flIn = smoothstep(0.3, 0.6, vFocus);
  float flL = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
  outgoingLight = mix(mix(vec3(flL), outgoingLight, 0.5) * 0.64, outgoingLight, flIn);
  float flSel = smoothstep(0.85, 0.95, vFocus);
  float flFr = 1.0 - clamp(dot(normalize(vViewPosition) * -1.0, normal), 0.0, 1.0);
  outgoingLight += uSelCol * smoothstep(0.74, 0.92, flFr) * flSel * 0.12;
}`
    : ""
}`,
    );
}

// ───────────── sàn xưởng ─────────────

const NOISE = /* glsl */ `
float flH(vec2 p){ p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float flN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(flH(i), flH(i + vec2(1.0, 0.0)), f.x), mix(flH(i + vec2(0.0, 1.0)), flH(i + vec2(1.0, 1.0)), f.x), f.y); }
// lưới lục giác (đỉnh cột basalt): x = khoảng cách tới cạnh (0 ở cạnh, 0,5 ở tâm), y = mã ngẫu nhiên của ô
vec2 flHex(vec2 p) {
  const vec2 s = vec2(1.0, 1.7320508);
  vec4 hc = floor(vec4(p, p - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
  vec4 h = vec4(p - hc.xy * s, p - (hc.zw + 0.5) * s);
  vec4 r = dot(h.xy, h.xy) < dot(h.zw, h.zw) ? vec4(h.xy, hc.xy) : vec4(h.zw, hc.zw + 0.5);
  vec2 a = abs(r.xy);
  return vec2(0.5 - max(dot(a, s * 0.5), a.x), flH(r.zw * 7.13 + 1.7));
}
// đá lát không đều (Voronoi): x = F2 − F1 (≈ khoảng cách tới mạch), y = mã ngẫu nhiên của viên
vec2 flVor(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float d1 = 8.0, d2 = 8.0, id = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 o = vec2(flH(i + g), flH(i + g + 17.3)) * 0.8 + 0.1;
    vec2 r = g + o - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = flH(i + g + 5.1); } else if (d < d2) d2 = d;
  }
  return vec2(sqrt(d2) - sqrt(d1), id);
}`;

/** đọc texture chiếm chỗ theo toạ độ thế giới xz (song tuyến) */
const OCC_AT = /* glsl */ `
vec4 flOcc(vec2 w) { return texture2D(uOcc, (w + uOccHalf + 1.0) / uOccSize); }`;

/**
 * Bóng giả theo hướng nắng (khi không có shadow map) + bóng tiếp xúc, đọc từ texture chiếm chỗ: tia từ điểm sàn về phía mặt trời,
 * 4 mẫu; cột cao h che điểm cách nó ≤ h·cot(độ cao nắng). Trả hệ số tối 0…1.
 */
const SHADE = /* glsl */ `
float flShade(vec3 p) {
  vec2 w = p.xz;
  vec4 o0 = flOcc(w);
  float ao = smoothstep(0.08, 0.75, o0.r) * uAoK;
  float sh = 0.0;
  // trọng số bóng giả: toàn cục theo khoảng cách máy quay (uFakeSh) + THEO ĐIỂM ẢNH ở mép vùng shadow map (cùng hàm mờ với bóng thật
  // — SHADOW_FADE) → mép vùng bóng thật chuyển mềm sang bóng giả, không còn đường ranh
  float fw = uFakeSh;
  if (uShOn > 0.5) {
    vec4 sc = uShMat * vec4(p, 1.0);
    vec2 e = abs(sc.xy * 2.0 - 1.0);
    fw = max(fw, smoothstep(0.7, 0.96, max(e.x, e.y)));
  }
  if (fw > 0.01) {
    vec2 s = normalize(uSunW.xz + 1e-5);
    float cotE = length(uSunW.xz) / max(uSunW.y, 0.15);
    for (int i = 1; i <= 4; i++) {
      float k = float(i) * 0.42;
      float h = flOcc(w + s * k).b * 2.5;
      sh = max(sh, smoothstep(k - 0.25, k + 0.2, h * cotE) * 0.85 * fw);
    }
  }
  return max(ao * 0.55, sh);
}`;

/**
 * Bóng thật mờ THEO ĐIỂM ẢNH khi tới mép vùng shadow map (thay cho chỉ mờ theo khoảng cách máy quay): vá chunk ánh sáng của vật liệu
 * nhà máy — hệ số bóng của đèn hướng i nội suy về 1 khi toạ độ bóng của điểm ảnh ra gần biên [0,1]² (70 % → 96 % nửa cạnh).
 * Cùng ngưỡng với trọng số bóng giả trên sàn (SHADE). Không thêm uniform (dùng vDirectionalShadowCoord có sẵn).
 */
export function shadowFade(sh: THREE.WebGLProgramParametersWithUniforms) {
  if (!sh.fragmentShader.includes("#include <lights_fragment_begin>")) return;
  const chunk = THREE.ShaderChunk.lights_fragment_begin.replace(
    /getShadow\( directionalShadowMap\[ i \],([^;]*?)vDirectionalShadowCoord\[ i \] \)/,
    (m) => `flShFade( ${m}, vDirectionalShadowCoord[ i ] )`,
  );
  sh.fragmentShader = sh.fragmentShader
    .replace(
      "#include <shadowmap_pars_fragment>",
      `#include <shadowmap_pars_fragment>
float flShFade(float s, vec4 sc) {
  vec2 e = abs(sc.xy / sc.w * 2.0 - 1.0);
  return mix(s, 1.0, smoothstep(0.7, 0.96, max(e.x, e.y)));
}`,
    )
    .replace("#include <lights_fragment_begin>", chunk);
}

/**
 * Vật liệu sàn xưởng (đất gộp): tấm sàn 2×2 ô có mạch mảnh, loang màu thấp tần, mép kè gốm sáng theo mặt nạ đất, lưới ô chỉ khi xây,
 * bóng tiếp xúc + bóng giả (điện thoại) + tiêu điểm (sàn ngoài tuyến hơi tối). Vách mép đất dùng màu vách đảo.
 */
export function floorMaterial() {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: GRADIENT });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, lookU);
    shadowFade(sh);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aSpec; varying float vSpec; varying vec3 vLW; varying float vUp; varying vec2 vNxz;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLW = (modelMatrix * vec4(position, 1.0)).xyz;\nvUp = normal.y;\nvNxz = normal.xz;\nvSpec = aSpec;");
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying float vSpec; varying vec2 vNxz;
uniform sampler2D uOcc; uniform vec2 uOccHalf; uniform vec2 uOccSize; uniform float uGrid; uniform float uFakeSh; uniform float uAoK; uniform mat4 uShMat; uniform float uShOn;
uniform vec3 uSunW; uniform vec3 uGround; uniform vec3 uCurb; uniform vec3 uSide; uniform vec3 uShTint; uniform float uFocusOn; uniform float uStone;
uniform sampler2D uDress; uniform float uDressOn; uniform float uDecalK; uniform sampler2D uAtlas; uniform float uAtlasOn;
uniform vec3 uSkyHor; uniform vec3 uSkyZen; uniform float uLegacy;
uniform float uDeck; uniform vec3 uDeckCol; uniform vec3 uTrim; uniform vec3 uZone; uniform vec3 uLed;
varying vec3 vLW; varying float vUp;
${NOISE}
${OCC_AT}
${SHADE}
${PAINT}
${DECK}
${POOL}`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
float flDark = 0.0;
float flLed = 0.0;
if (vUp > 0.5) {
  vec2 cc = vLW.xz + uOccHalf;
  float px = fwidth(cc.x);
  float detail = 1.0 - smoothstep(0.08, 0.35, px);
  vec2 slab = floor(cc * 0.5);
  vec3 g;
  bool deck = uDeck > 0.5 && uLegacy < 0.5;
  if (deck) {
    g = flDeck(cc, px, detail);
  } else if (uStone > 0.5 && uLegacy < 0.5) {
    // Eo Bậc Đá: đá lát basalt không đều (Voronoi ~0,9 ô), mạch tối mảnh, mỗi viên một sắc
    vec2 vo = flVor(cc * 1.1);
    g = uGround * (0.94 + 0.1 * vo.y);
    float seam = 1.0 - smoothstep(0.035, 0.035 + px * 2.5, vo.x);
    g *= 1.0 - seam * 0.1 * (0.4 + 0.6 * detail);
    g *= 1.0 + (0.07 * (flN(cc * 2.3 + vo.y * 9.0) - 0.5) + 0.05 * (flH(floor(cc * 7.0)) - 0.5)) * detail;
  } else {
    // Bến Bình Lưu: tấm sàn 2×2 ô, mạch mảnh; vài tấm lát gạch gốm kem nhỏ; vũng nước đọng (tối, lạnh, viền sáng mảnh)
    g = uGround * (0.965 + 0.07 * flH(slab + 17.0));
    float n = flN(vLW.xz * 0.11) * 0.7 + flN(vLW.xz * 0.45 + 5.0) * 0.3;
    g *= 0.965 + 0.06 * n;
    vec2 sd = abs(fract(cc * 0.5 + 0.5) - 0.5) * 2.0;
    float seam = 1.0 - smoothstep(0.015, 0.015 + px * 1.5, min(sd.x, sd.y));
    g *= 1.0 - seam * 0.07 * detail;
    g *= 1.0 - 0.025 * (flN(cc * 6.0) - 0.5) * detail;
    // vũng nước đọng: nhỏ, thưa, ánh trời lạnh (không tối như bóng), mép ướt sẫm mảnh
    float pn = flN(cc * 0.5 + vec2(13.7, 4.1)) * 0.7 + flN(cc * 2.1 + 3.0) * 0.3;
    float pm = smoothstep(0.745, 0.775, pn) * (1.0 - uLegacy) * (1.0 - uStone);
    float wet = smoothstep(0.7, 0.745, pn) * (1.0 - pm) * (1.0 - uLegacy) * (1.0 - uStone);
    g *= 1.0 + uLegacy * uStone * (0.1 * (flN(cc * 2.3 + flH(slab) * 9.0) - 0.5) + 0.06 * (flH(floor(cc * 7.0)) - 0.5) * detail);
    g *= 1.0 - wet * 0.07;
    g = mix(g, mix(uSkyHor, uSkyZen, 0.55) * 0.8, pm * 0.18 * uDecalK);
  }
  // lưới ô: CHỈ khi đang xây (sàn AIC: mạch tấm đã là lưới — khi xây chỉ đậm mạch thêm + ánh xanh mảnh)
  vec2 f = abs(fract(cc) - 0.5);
  float line = 1.0 - smoothstep(0.47, 0.485 - px * 0.2, max(f.x, f.y));
  if (deck) g = mix(g, mix(g * 0.7, uLed * 0.55, 0.35), line * uGrid * (0.35 + 0.65 * detail));
  else g = mix(g, g * 0.78, line * uGrid * (0.35 + 0.65 * detail));
  // mép kè: dải gốm sáng sát nước (mặt nạ đất song tuyến)
  vec4 o = flOcc(vLW.xz);
  if (deck) {
    // sàn AIC: mũ gờ thép tối sát mép (gờ nổi dựng ở dressPlan.kerbGeo) + dải LED liền (không nhấp nháy) + vạch kem trong
    float a = o.a;
    float cap = smoothstep(0.66, 0.6, a) * step(0.4, a);
    float led = (1.0 - smoothstep(0.012, 0.012 + max(fwidth(a), 0.004), abs(a - 0.685))) * step(0.4, a);
    float inner = (1.0 - smoothstep(0.008, 0.008 + max(fwidth(a), 0.003), abs(a - 0.735))) * step(0.4, a);
    g = mix(g, uTrim * 0.9, cap);
    g = mix(g, uCurb * 0.95, inner * 0.8);
    g = mix(g, uLed, led);
    flLed = led * uDecalK;
  } else {
    float curb = smoothstep(0.8, 0.74, o.a) * step(0.4, o.a);
    g = mix(g, uCurb, curb);
  }
  g *= 1.0 - smoothstep(0.62, 0.5, o.a) * 0.25;
  // bậc cao sáng hơn chút (đọc cao độ từ trên)
  g *= 1.0 + 0.07 * clamp(vLW.y, -1.0, 2.5);
  if (vSpec > 3.5) {
    // lượt 5 — vách đá Vịnh Thuỷ Lộ: đỉnh basalt lục giác như Bậc Đá (cột thật dựng ở dressPlan), không dải LED / vạch "cấm xây" của sân
    vec2 hx = flHex(vLW.xz * 2.2);
    float gap = 1.0 - smoothstep(0.02, 0.02 + px * 2.2 + 0.015, hx.x);
    float stn = flN(vLW.xz * 3.1) * 0.5 + 0.5;
    g = diffuseColor.rgb * (0.8 + 0.2 * hx.y + 0.08 * stn) * (1.0 - 0.36 * gap * detail);
    flLed = 0.0;
  } else if (vSpec > 2.5) {
    // dốc: bê tông kem, gờ chống trượt ngang dốc, vạch chéo vàng / tối ở hai mép bên; dải ở mép bậc cao = vạch chéo
    vec3 rc = diffuseColor.rgb;
    float slope = length(vNxz);
    float st = step(0.5, fract((cc.x + cc.y) * 2.6));
    vec3 hz = mix(vec3(0.22, 0.24, 0.27), vec3(0.91, 0.72, 0.36), st);
    if (slope > 0.2) {
      vec2 dn = normalize(vNxz);
      float grip = smoothstep(0.42, 0.5, abs(fract(dot(vLW.xz, dn) * 7.0) - 0.5));
      vec2 lp = vec2(-dn.y, dn.x);
      float la = fract(dot(cc, lp));
      float edge = 1.0 - smoothstep(0.1, 0.1 + px, min(la, 1.0 - la));
      rc *= 1.0 - grip * 0.1 * detail;
      rc = mix(rc, hz, edge * 0.9);
    } else rc = hz;
    g = rc * (1.0 + 0.07 * clamp(vLW.y, -1.0, 2.5));
  } else if (vSpec > 1.5) {
    // sơn phẳng (ổ chỉ nhận tay, đá cấm khoan): giữ màu đỉnh
    g = diffuseColor.rgb;
  } else if (vSpec > 0.5) {
    if (uStone > 0.5) {
      // khối đá Bậc Đá: đỉnh cột basalt lục giác (cột thật dựng thêm ở dressPlan / FactoryDress), khe tối mảnh
      vec2 hx = flHex(vLW.xz * 2.2);
      float gap = 1.0 - smoothstep(0.02, 0.02 + px * 2.2 + 0.015, hx.x);
      float stn = flN(vLW.xz * 3.1) * 0.5 + 0.5;
      g = diffuseColor.rgb * (0.84 + 0.2 * hx.y + 0.08 * stn) * (1.0 - 0.32 * gap * detail);
    } else {
      // khối chắn Bình Lưu: kè gốm kem lát gạch vuông nửa ô + dải vạch chéo "cấm xây" dọc mép kề sân
      vec2 td = abs(fract(cc * 2.0 + 0.5) - 0.5) * 2.0;
      float ts = 1.0 - smoothstep(0.05, 0.05 + px * 4.0, min(td.x, td.y));
      g = diffuseColor.rgb * (0.96 + 0.06 * flH(floor(cc * 2.0))) * (1.0 - ts * 0.12 * detail);
      g = mix(g, flHatch(cc), flEdgeBand(cc, px, 0.17) * uDressOn * 0.85);
    }
  } else {
    g = flPaint(g, cc, px, detail);
  }
  diffuseColor.rgb = g;
  flDark = flShade(vLW);
  if (uFocusOn > 0.5) diffuseColor.rgb *= mix(0.84, 1.0, smoothstep(0.1, 0.5, o.g));
} else {
  // vách: đất phẳng dùng màu vách đảo; bậc địa hình dùng màu đỉnh (basalt / đá) + vân tầng ngang mảnh
  vec3 sc = vSpec > 0.5 ? diffuseColor.rgb : uSide;
  float strata = 0.94 + 0.06 * sin(vLW.y * 24.0 + flN(vLW.xz * 2.0) * 3.0);
  diffuseColor.rgb = sc * (0.82 + 0.18 * smoothstep(-0.7, 0.6, vLW.y)) * strata;
}`,
      )
      .replace(
        "#include <aomap_fragment>",
        `#include <aomap_fragment>
// bóng giả / tiếp xúc: tối cả ánh trực tiếp lẫn gián tiếp, ngả màu bóng của đảo (không xám bùn)
reflectedLight.directDiffuse *= 1.0 - flDark;
reflectedLight.indirectDiffuse *= mix(vec3(1.0), uShTint * 1.15, flDark * 0.6);`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
// A1b: dải LED mép sân (cường độ cố định — không nhấp nháy); đêm sáng hơn (ca đêm)
totalEmissiveRadiance += uLed * flLed * 0.9 * (1.0 + 1.2 * uNight);
// đêm: vệt đèn pha hắt xuống sàn (không đèn thật — phát xạ theo albedo, bloom có sẵn lo phần loá)
totalEmissiveRadiance += diffuseColor.rgb * flPool(vLW);`,
      );
  };
  m.customProgramCacheKey = () => "factory-floor-v10";
  return m;
}

/**
 * Sơn sàn từ bản đồ sơn (dressPlan.planPaint — một texel / ô, đọc texelFetch, hình vẽ giải tích trong ô → nét sắc ở mọi mức phóng):
 * vạch biên sân (kem, lùi 0,12 ô, khép góc lồi / lõm), vạch vàng đứt mép bậc, góc ô nền gợi ý, biển mã (atlas decal) cạnh nguồn / bến.
 * Độ đậm × uDecalK (lớp Quan sát → nhạt); luôn tương phản thấp hơn băng / món.
 */
const PAINT = /* glsl */ `
ivec4 flDm(vec2 cc) {
  ivec2 ts = textureSize(uDress, 0);
  ivec2 tc = clamp(ivec2(floor(cc)) + 1, ivec2(0), ts - 1);
  return ivec4(texelFetch(uDress, tc, 0) * 255.0 + 0.5);
}
float flLine(float d, float at, float w, float aw) { return 1.0 - smoothstep(w, w + aw, abs(d - at)); }
// dải dọc các cạnh được đánh dấu (bit 0–3 của R) — khối chắn
float flEdgeBand(vec2 cc, float px, float w) {
  int R = flDm(cc).r;
  vec2 f = fract(cc);
  float m = 9.0;
  if ((R & 1) != 0) m = min(m, 1.0 - f.x);
  if ((R & 2) != 0) m = min(m, 1.0 - f.y);
  if ((R & 4) != 0) m = min(m, f.x);
  if ((R & 8) != 0) m = min(m, f.y);
  return 1.0 - smoothstep(w, w + max(px, 0.004), m);
}
// chữ stencil 7 đoạn (a b c d e f g = bit 0–6): số 0–9, chữ A–F — mã khoang (dressPlan.GLYPH)
const int FL_GLYPH[16] = int[16](63, 6, 91, 79, 102, 109, 125, 7, 127, 111, 119, 124, 57, 94, 121, 113);
float flBoxD(vec2 p, vec2 c, vec2 hs) { vec2 q = abs(p - c) - hs; return max(q.x, q.y); }
float flGlyph(vec2 f, int code, bool second, float aw) {
  int m = FL_GLYPH[code & 15];
  float x0 = second ? 0.1 : 0.42, x1 = x0 + 0.46, y0 = 0.16, y1 = 0.84, ym = 0.5, t = 0.05, gp = 0.03;
  float d = 9.0;
  if ((m & 1) != 0) d = min(d, flBoxD(f, vec2(0.5 * (x0 + x1), y0), vec2(0.5 * (x1 - x0) - gp, t)));
  if ((m & 2) != 0) d = min(d, flBoxD(f, vec2(x1, 0.5 * (y0 + ym)), vec2(t, 0.5 * (ym - y0) - gp)));
  if ((m & 4) != 0) d = min(d, flBoxD(f, vec2(x1, 0.5 * (ym + y1)), vec2(t, 0.5 * (y1 - ym) - gp)));
  if ((m & 8) != 0) d = min(d, flBoxD(f, vec2(0.5 * (x0 + x1), y1), vec2(0.5 * (x1 - x0) - gp, t)));
  if ((m & 16) != 0) d = min(d, flBoxD(f, vec2(x0, 0.5 * (ym + y1)), vec2(t, 0.5 * (y1 - ym) - gp)));
  if ((m & 32) != 0) d = min(d, flBoxD(f, vec2(x0, 0.5 * (y0 + ym)), vec2(t, 0.5 * (ym - y0) - gp)));
  if ((m & 64) != 0) d = min(d, flBoxD(f, vec2(0.5 * (x0 + x1), ym), vec2(0.5 * (x1 - x0) - gp, t)));
  return 1.0 - smoothstep(0.0, aw, d);
}
float flSegD(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
// mũi tên đôi ">>" của lối đi, hướng d (E, S, W, N)
float flChevron(vec2 f, int d, float aw) {
  vec2 q = f - 0.5;
  q = d == 0 ? q : d == 1 ? vec2(q.y, -q.x) : d == 2 ? -q : vec2(-q.y, q.x);
  float m = 9.0;
  for (int i = 0; i < 2; i++) {
    vec2 o = vec2(float(i) * 0.17 - 0.05, 0.0);
    m = min(m, min(flSegD(q, o + vec2(-0.1, -0.15), o + vec2(0.06, 0.0)), flSegD(q, o + vec2(-0.1, 0.15), o + vec2(0.06, 0.0))));
  }
  return 1.0 - smoothstep(0.032, 0.032 + aw, m);
}
vec3 flHatch(vec2 cc) {
  float st = smoothstep(0.48, 0.52, fract((cc.x + cc.y) * 3.0));
  return mix(vec3(0.24, 0.25, 0.27), vec3(0.88, 0.7, 0.36), st);
}
vec3 flPaint(vec3 g, vec2 cc, float px, float detail) {
  if (uDressOn < 0.5) return g;
  ivec4 dm = flDm(cc);
  vec2 f = fract(cc);
  float aw = max(px * 1.2, 0.004);
  const float IN = 0.12;
  const float LW = 0.024;
  float wl = 0.0;
  float yl = 0.0;
  int R = dm.r;
  for (int d = 0; d < 4; d++) {
    float dd = d == 0 ? 1.0 - f.x : d == 1 ? 1.0 - f.y : d == 2 ? f.x : f.y;
    float al = (d == 0 || d == 2) ? f.y : f.x;
    int sb = (d == 0 || d == 2) ? 8 : 4;
    int eb = (d == 0 || d == 2) ? 2 : 1;
    if ((R & (1 << d)) != 0) {
      float ok = ((R & sb) != 0 ? step(IN - LW, al) : 1.0) * ((R & eb) != 0 ? step(al, 1.0 - IN + LW) : 1.0);
      wl = max(wl, flLine(dd, IN, LW, aw) * ok);
    }
    if ((R & (16 << d)) != 0) {
      float ph = fract(al * 2.0 + 0.2);
      float dash = smoothstep(0.4, 0.46, ph) * (1.0 - smoothstep(0.9, 0.96, ph));
      yl = max(yl, flLine(dd, 0.24, 0.03, aw) * dash);
    }
  }
  int A = dm.a;
  for (int k = 0; k < 4; k++) {
    if ((A & (1 << k)) == 0) continue;
    vec2 C = k == 0 ? vec2(1.0, 0.0) : k == 1 ? vec2(1.0, 1.0) : k == 2 ? vec2(0.0, 1.0) : vec2(0.0, 0.0);
    vec2 u = abs(f - C);
    wl = max(wl, max(flLine(u.x, IN, LW, aw) * step(u.y, IN + LW), flLine(u.y, IN, LW, aw) * step(u.x, IN + LW)));
  }
  // ô nền gợi ý: vạch góc chữ L + tấm sáng nhẹ
  int G = dm.g;
  float br = 0.0;
  for (int k = 0; k < 4; k++) {
    if ((G & (1 << k)) == 0) continue;
    vec2 C = k == 0 ? vec2(0.0, 0.0) : k == 1 ? vec2(1.0, 0.0) : k == 2 ? vec2(1.0, 1.0) : vec2(0.0, 1.0);
    vec2 u = abs(f - C);
    br = max(br, max(flLine(u.x, 0.18, 0.026, aw) * step(0.15, u.y) * step(u.y, 0.62), flLine(u.y, 0.18, 0.026, aw) * step(0.15, u.x) * step(u.x, 0.62)));
  }
  float K = uDecalK * (0.55 + 0.45 * detail);
  // ô đang có công trình / băng: sơn phụ (lối đi, khoang, mã) lùi hẳn — không lấn món / băng
  float occF = 1.0 - 0.85 * step(0.3, texelFetch(uOcc, clamp(ivec2(floor(cc)) + 1, ivec2(0), ivec2(uOccSize) - 1), 0).r);
  // lối đi vành sân: vạch lối trong (đứt, mảnh) song song vạch biên ở 0,86 ô + mũi tên đôi theo chiều kim đồng hồ
  float ln = 0.0;
  if ((G & 32) != 0 && (R & 5) != 5 && (R & 10) != 10) {
    for (int d = 0; d < 4; d++) {
      if ((R & (1 << d)) == 0) continue;
      float dd = d == 0 ? 1.0 - f.x : d == 1 ? 1.0 - f.y : d == 2 ? f.x : f.y;
      float al = (d == 0 || d == 2) ? f.y : f.x;
      int sb = (d == 0 || d == 2) ? 8 : 4;
      int eb = (d == 0 || d == 2) ? 2 : 1;
      float ok = ((R & sb) != 0 ? step(0.86 - LW, al) : 1.0) * ((R & eb) != 0 ? step(al, 0.14 + LW) : 1.0);
      float ph = fract(al * 2.0 + 0.1);
      ln = max(ln, flLine(dd, 0.86, 0.016, aw) * ok * step(0.42, ph));
    }
  }
  float chev = (A & 16) != 0 ? flChevron(f, (A >> 5) & 3, aw) : 0.0;
  if (uDeck > 0.5 && uLegacy < 0.5) {
    // A1b sàn AIC: khoang (ô nền gợi ý) sơn epoxy màu vùng; làn vành sân sơn tối (vạch kem nổi trên nền tối)
    if ((G & 16) != 0) g = mix(g, uZone * (0.92 + 0.08 * dot(g, vec3(0.333)) / max(dot(uDeckCol, vec3(0.333)), 0.01)), 0.3 * uDecalK);
    if ((G & 32) != 0) {
      float lf = 0.0;
      for (int d = 0; d < 4; d++) {
        if ((R & (1 << d)) == 0) continue;
        float dd = d == 0 ? 1.0 - f.x : d == 1 ? 1.0 - f.y : d == 2 ? f.x : f.y;
        lf = max(lf, smoothstep(IN + LW, IN + LW + aw, dd) * (1.0 - smoothstep(0.86 - aw, 0.86, dd)));
      }
      g = mix(g, uTrim * 1.15, lf * 0.55 * uDecalK);
    }
  } else if ((G & 16) != 0) g *= 1.0 + 0.03 * uDecalK * occF;
  g = mix(g, uCurb * 0.96, wl * K * 0.78);
  g = mix(g, vec3(0.9, 0.71, 0.36), yl * K * 0.7);
  g = mix(g, uCurb * 0.98, br * K * 0.55 * occF);
  g = mix(g, uCurb * 0.97, ln * K * 0.5 * occF);
  g = mix(g, uCurb * 0.97, chev * K * 0.55 * occF);
  int Bv = dm.b;
  // mã khoang: chữ stencil kem
  if ((Bv & 128) != 0) g = mix(g, uCurb * 0.98, flGlyph(f, Bv & 15, (Bv & 64) != 0, aw) * K * 0.62 * occF);
  // biển mã
  else if ((Bv & 16) != 0) {
    vec2 q = f - 0.5;
    float plate = 1.0 - smoothstep(0.34, 0.34 + aw, max(abs(q.x), abs(q.y)));
    g = mix(g, g * 0.6 + vec3(0.02, 0.025, 0.035), plate * K * 0.75 * occF);
    vec2 gq = q / 0.6;
    int rot = (Bv >> 5) & 3;
    for (int i = 0; i < 3; i++) if (i < rot) gq = vec2(gq.y, -gq.x);
    gq += 0.5;
    if (uAtlasOn > 0.5 && gq.x > 0.0 && gq.y > 0.0 && gq.x < 1.0 && gq.y < 1.0) {
      float cell = float(Bv & 15);
      vec4 ic = texture2D(uAtlas, (vec2(mod(cell, 4.0), floor(cell / 4.0)) + gq) * 0.25);
      g = mix(g, ic.rgb * 0.92, ic.a * plate * K * 0.8 * occF);
    }
  }
  return g;
}`;

/**
 * A1b — sàn xưởng kiểu AIC (thay "đá lát xám" / "tấm sage"): MỖI Ô LÀ MỘT TẤM composite sáng có mạch ghép + vát mép sáng / tối theo
 * hướng nắng (lưới xây luôn đọc được mà tương phản thấp), bu lông góc, viền thép mô-đun 4×4, tấm chống trượt / nắp kỹ thuật thưa,
 * lưới thoát nước theo nhịp mô-đun. Mọi hoạ tiết giải tích trong ô + mờ theo footprint điểm ảnh (`detail`) → không lấp lánh khi xa;
 * 0 texture, 0 lệnh vẽ thêm.
 */
const DECK = /* glsl */ `
vec3 flDeck(vec2 cc, float px, float detail) {
  vec2 ci = floor(cc);
  vec2 f = cc - ci;
  float aw = max(px, 0.002);
  float h0 = flH(ci + 3.7);
  float h1 = flH(ci * 1.31 + vec2(11.2, 4.9));
  vec2 mi = floor(cc * 0.25);
  // nền: tấm composite sáng, mỗi mô-đun / tấm lệch sắc rất nhẹ; loang bẩn thấp tần rất mờ; vân sợi mịn (mờ theo footprint)
  vec3 g = uDeckCol * (0.98 + 0.04 * flH(mi + 5.0)) * (0.99 + 0.018 * h0);
  float n = flN(cc * 0.21) * 0.6 + flN(cc * 0.83 + 3.0) * 0.4;
  g *= 0.965 + 0.06 * n;
  g *= 1.0 - 0.025 * (flN(vec2(cc.x * 3.0, cc.y * 24.0) + h0 * 40.0) - 0.5) * detail;
  vec2 sun2 = normalize(uSunW.xz + 1e-5);
  vec2 q = f - 0.5;
  vec2 mm = mod(ci, 4.0);
  bool grate = mm.x == 1.0 && mm.y == 2.0 && flH(mi + 9.1) < 0.3;
  bool tread = !grate && h1 < 0.06;
  bool hatch = !grate && !tread && h1 > 0.95;
  if (tread) {
    // thép chống trượt: gân hạt gạo xen hướng, lạnh + sẫm hơn, gân sáng phía nắng
    vec3 tc = mix(uTrim, uDeckCol, 0.82);
    vec2 r = vec2(cc.x + cc.y, cc.x - cc.y) * 7.0;
    vec2 rf = fract(r) - 0.5;
    vec2 qq = mod(floor(r.x) + floor(r.y), 2.0) < 0.5 ? rf : rf.yx;
    float bump = 1.0 - smoothstep(0.17, 0.17 + aw * 10.0, length(vec2(qq.x * 0.42, qq.y * 1.5)));
    g = tc * (1.0 + bump * (0.08 + 0.06 * dot(vec2(0.7071), sun2)) * detail);
  }
  if (grate) {
    // lưới thoát nước: khung thép sáng + lòng tối có nan
    float b = max(abs(q.x), abs(q.y));
    float frame = 1.0 - smoothstep(0.25, 0.25 + aw, b);
    float hole = 1.0 - smoothstep(0.21, 0.21 + aw, b);
    float slat = smoothstep(0.3, 0.3 + aw * 12.0, abs(fract(f.x * 10.0) - 0.5));
    g = mix(g, mix(uTrim, vec3(0.92), 0.35), frame);
    g = mix(g, mix(uTrim * 0.75, mix(uTrim, uDeckCol, 0.5), slat * detail), hole);
  }
  if (hatch) {
    // nắp kỹ thuật: rãnh vuông lồng trong + khe tay nắm
    float b = max(abs(q.x), abs(q.y));
    float gr = 1.0 - smoothstep(0.012, 0.012 + aw, abs(b - 0.32));
    float hd = (1.0 - smoothstep(0.014, 0.014 + aw, abs(q.y))) * step(0.17, abs(q.x)) * step(abs(q.x), 0.25);
    g *= (1.0 - (gr * 0.32 + hd * 0.4) * (0.5 + 0.5 * detail)) * (1.0 + 0.035 * step(b, 0.32));
  }
  // mạch ghép tấm + vát mép (sáng phía nắng, tối phía khuất)
  vec2 e = min(f, 1.0 - f);
  float ed = min(e.x, e.y);
  const float SW = 0.016;
  float groove = 1.0 - smoothstep(SW, SW + aw, ed);
  vec2 on = e.x < e.y ? vec2(f.x < 0.5 ? -1.0 : 1.0, 0.0) : vec2(0.0, f.y < 0.5 ? -1.0 : 1.0);
  float bev = (1.0 - smoothstep(SW + 0.03, SW + 0.03 + aw, ed)) * (1.0 - groove);
  g *= 1.0 + bev * 0.13 * dot(on, sun2) * detail;
  g = mix(g, g * 0.74, groove * (0.3 + 0.7 * detail));
  // bu lông 4 góc tấm (chỉ gần)
  if (!grate) {
    vec2 bq = abs(q) - 0.41;
    float bolt = (1.0 - smoothstep(0.018, 0.018 + aw, length(bq))) * detail;
    float spec = (1.0 - smoothstep(0.006, 0.006 + aw, length(bq + sign(q) * sun2 * 0.007))) * detail;
    g *= 1.0 - bolt * 0.2;
    g = mix(g, vec3(0.95), spec * 0.5);
  }
  // viền thép mô-đun 4×4 (khe giữa sắc ở gần)
  vec2 mf = fract(cc * 0.25);
  vec2 me = min(mf, 1.0 - mf) * 4.0;
  float md = min(me.x, me.y);
  float trim = 1.0 - smoothstep(0.026, 0.026 + aw, md);
  g = mix(g, uTrim * (1.0 + 0.15 * detail), trim * (0.22 + 0.28 * detail));
  g = mix(g, uTrim * 0.5, (1.0 - smoothstep(0.005, 0.005 + aw, md)) * detail * 0.6);
  return g;
}`;

/** mép nước của bãi cát: khoảng cách (m) từ mép lưới tới đường nước (bãi dốc cắt mặt biển y = −0,32 ở đây) */
export const WATERLINE = 1.55;
/** A1c — bề rộng sân đỗ bê tông (m, từ mép lưới) và mũ kè (đá đỉnh kè) trước khi kè khối đá dốc xuống nước */
export const APRON = 1.0;
export const COPING = 0.12;
/**
 * Vành quanh lưới: cao độ theo khoảng cách s (m) tính từ mép lưới. A1c: sân đỗ bê tông gần phẳng (dốc thoát nước 2 cm) → mũ kè
 * phẳng → kè khối đá dốc ~30° cắt mặt biển (y = −0,32) đúng ở WATERLINE → chân kè dưới nước.
 */
export function shoreY(s: number) {
  if (s < APRON) return -0.05 - 0.02 * (s / APRON);
  if (s < APRON + COPING) return -0.07;
  const k = (0.32 - 0.07) / (WATERLINE - APRON - COPING);
  if (s < 2.2) return -0.07 - k * (s - APRON - COPING);
  const y22 = -0.07 - k * (2.2 - APRON - COPING);
  return y22 - 0.25 * Math.min(1, (s - 2.2) / 1.4);
}
export const SHORE_OUT = 3.6;
/**
 * Bãi cát vành khuyên quanh lưới W×H (MỘT lưới, góc bo theo đường đồng mức khoảng cách tới hình chữ nhật — khớp đúng bọt bờ của
 * biển tính cùng hàm khoảng cách). Thay cho các hộp cát bậc thang cũ.
 */
export function shoreRingGeo(W: number, H: number) {
  const hw = W / 2;
  const hh = H / 2;
  const S = [0, 0.5, APRON, APRON + COPING, 1.32, WATERLINE, 1.75, 2.2, 2.9, SHORE_OUT];
  const ARC = 7;
  // vòng quanh hình chữ nhật: 4 góc, mỗi góc một cung (bán kính = khoảng cách)
  const ring = (r: number) => {
    const pts: [number, number][] = [];
    const corners: [number, number, number][] = [
      [hw, hh, 0],
      [-hw, hh, Math.PI / 2],
      [-hw, -hh, Math.PI],
      [hw, -hh, (3 * Math.PI) / 2],
    ];
    for (const [cx, cz, a0] of corners)
      for (let k = 0; k <= ARC; k++) {
        const a = a0 + (k / ARC) * (Math.PI / 2);
        pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
      }
    return pts;
  };
  const rings = S.map((r) => ring(r));
  const n = rings[0].length;
  const pos: number[] = [];
  for (let i = 0; i < S.length; i++) for (const [x, z] of rings[i]) pos.push(x, shoreY(S[i]), z);
  const idx: number[] = [];
  for (let i = 0; i + 1 < S.length; i++)
    for (let k = 0; k < n; k++) {
      const a = i * n + k;
      const b = i * n + ((k + 1) % n);
      const c = (i + 1) * n + k;
      const d = (i + 1) * n + ((k + 1) % n);
      idx.push(a, b, c, b, d, c);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // mặt trên phải quay lên
  if (g.attributes.normal.getY(n + 1) < 0) {
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    g.setIndex(idx);
    g.computeVertexNormals();
  }
  g.computeBoundingSphere();
  return g;
}

/** bãi cát: hạt cát, sỏi thưa, gờ kè sát lưới, dải cát ướt sát mép nước */
export function shoreMaterial() {
  const m = new THREE.MeshToonMaterial({ gradientMap: GRADIENT });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, lookU);
    shadowFade(sh);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vLW;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLW = (modelMatrix * vec4(position, 1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform vec2 uOccHalf; uniform vec3 uSand; uniform vec3 uWet; uniform vec3 uCurb; uniform sampler2D uOcc; uniform vec2 uOccSize; uniform float uMouth;
uniform float uA1c; uniform vec3 uApron; uniform vec3 uRevet; uniform vec3 uPaintY;
varying vec3 vLW;
${NOISE}
${OCC_AT}
${POOL}`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
totalEmissiveRadiance += diffuseColor.rgb * flPool(vLW);`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
{
  vec2 q = abs(vLW.xz) - uOccHalf;
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
  // cửa eo / vịnh: ô mép lưới là nước → bãi cát mở ra biển (không chắn ngang kênh)
  // (kẹp vào tâm ô mép: chỉ nội suy DỌC mép giữa các ô mép, không lẫn viền nước của texture ở góc)
  if (uMouth > 0.5 && flOcc(clamp(vLW.xz, -uOccHalf + 0.5, uOccHalf - 0.5)).a < 0.5) discard;
  float px = fwidth(vLW.x);
  float detail = 1.0 - smoothstep(0.08, 0.35, px);
  vec3 s = uSand * (0.94 + 0.08 * flN(vLW.xz * 1.3) + 0.05 * (flH(floor(vLW.xz * 9.0)) - 0.5) * detail);
  s *= 1.0 - 0.16 * smoothstep(0.72, 0.8, flN(vLW.xz * 4.7 + 3.0)) * detail;
  // gờ kè gốm sát lưới, cát ướt sát đường nước
  s = mix(s, uCurb * 0.92, 1.0 - smoothstep(0.08, 0.14 + px, d));
  s = mix(s, uWet, smoothstep(${(WATERLINE - 0.55).toFixed(2)}, ${(WATERLINE - 0.05).toFixed(2)}, d) * 0.85);
  if (uA1c > 0.5) {
    // A1c — sân đỗ bê tông (tấm 2 × 0,5 m, mạch cắt, vết ố) + vạch vàng an toàn mép sân đỗ → mũ kè sáng → kè khối đá xếp so le
    // (đá thay màu theo khối, mạch tối, mép trên bắt nắng) → ướt + rêu sát đường nước. Toạ độ dọc cạnh: cạnh Đông / Tây theo z,
    // Bắc / Nam theo x (góc bo: lấy cạnh trội).
    float along = q.x > q.y ? vLW.z : vLW.x;
    float aw = px * 1.2;
    vec3 c;
    if (d < ${APRON.toFixed(2)}) {
      vec2 sl = vec2(along / 2.0, d / 0.5);
      float tone = flH(floor(sl) + 7.0);
      c = uApron * (0.94 + 0.08 * tone) * (0.95 + 0.07 * flN(vLW.xz * 1.6));
      c *= 1.0 - 0.09 * smoothstep(0.62, 0.86, flN(vLW.xz * 0.8 + 5.0)) * detail;
      float dj = min((0.5 - abs(fract(sl.x) - 0.5)) * 2.0, (0.5 - abs(fract(sl.y) - 0.5)) * 0.5);
      c *= 1.0 - 0.3 * (1.0 - smoothstep(0.007, 0.007 + aw, dj)) * detail;
      // vạch vàng an toàn liền + chấm tối (bu lông neo) dọc mép trước mũ kè
      float yl = 1.0 - smoothstep(0.028, 0.028 + aw, abs(d - ${(APRON - 0.13).toFixed(2)}));
      c = mix(c, uPaintY, yl * 0.88 * (0.88 + 0.12 * flN(vLW.xz * 6.0)));
      // vệt bánh xe nâng mờ song song mép
      c *= 1.0 - 0.05 * (1.0 - smoothstep(0.03, 0.06 + aw, abs(d - 0.42))) * smoothstep(0.35, 0.6, flN(vec2(along * 0.6, 3.0)));
    } else if (d < ${(APRON + COPING).toFixed(2)}) {
      c = uApron * 1.12;
      c *= 1.0 - 0.32 * smoothstep(${(APRON + COPING - 0.035).toFixed(3)}, ${(APRON + COPING).toFixed(3)}, d);
    } else {
      float v = (d - ${(APRON + COPING).toFixed(2)}) / 0.3;
      float row = floor(v);
      float u = along / 0.6 + 0.5 * mod(row, 2.0);
      vec2 id = vec2(floor(u), row);
      float hb = flH(id + 3.0);
      vec2 f = vec2(fract(u), fract(v));
      float e = min(min(f.x, 1.0 - f.x) * 0.6, min(f.y, 1.0 - f.y) * 0.3);
      c = uRevet * (0.78 + 0.36 * hb) * (0.93 + 0.12 * flN(vLW.xz * 2.7 + id));
      c *= mix(0.42, 1.0, smoothstep(0.0, 0.03 + aw, e));
      // mép trên khối (phía mũ kè) bắt nắng
      c *= 1.0 + 0.16 * (1.0 - smoothstep(0.0, 0.05 + aw, f.y * 0.3)) * smoothstep(0.0, 0.03 + aw, e);
    }
    float wet = smoothstep(${(WATERLINE - 0.4).toFixed(2)}, ${(WATERLINE - 0.04).toFixed(2)}, d);
    c = mix(c, c * 0.55 + vec3(0.02, 0.035, 0.03), wet * 0.9);
    c = mix(c, c * vec3(0.78, 0.95, 0.8), wet * smoothstep(0.45, 0.7, flN(vLW.xz * 2.2)) * 0.6);
    s = c;
  }
  diffuseColor.rgb = s;
}`,
      );
  };
  m.customProgramCacheKey = () => "factory-shore-v8";
  return m;
}

// ───────────── biển + trời ─────────────

export function oceanMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...lookU },
    vertexShader: "varying vec2 vP; varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xz; vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: /* glsl */ `
uniform float uTime; uniform float uMotion; uniform float uMouth; uniform vec2 uOccHalf; uniform sampler2D uOcc; uniform vec2 uOccSize; uniform vec3 uShallow; uniform vec3 uDeep; uniform vec3 uFoam;
uniform vec3 uSkyHor; uniform vec3 uSkyZen; uniform vec3 uSunW; uniform vec3 uSunCol; uniform float uNight; uniform vec3 uPoolCol;
varying vec2 vP; varying vec3 vW;
${NOISE}
${OCC_AT}
void main(){
  float t = uTime * uMotion;
  // khoảng cách tới đường nước: ngoài lưới = khoảng cách tới hình chữ nhật lưới − WATERLINE (khớp bãi cát); ô nước TRONG lưới
  // (vịnh, góc khuyết) dùng mặt nạ đất song tuyến
  vec2 qq = abs(vP) - uOccHalf;
  float dr = length(max(qq, 0.0)) + min(max(qq.x, qq.y), 0.0);
  float d = dr > 0.0 ? dr - ${WATERLINE.toFixed(2)} : (0.5 - flOcc(vP).a) * 3.0 + 0.12;
  // cửa eo / vịnh (ô mép lưới là nước — bãi cát mở ở đó): nối liền nước trong lưới ra biển, bọt dọc hai bờ cửa
  if (dr > 0.0 && uMouth > 0.5) {
    float am = flOcc(clamp(vP, -uOccHalf + 0.5, uOccHalf - 0.5)).a;
    if (am < 0.5) d = max((0.5 - am) * 3.0 + 0.12, d);
  }
  float px = fwidth(d);
  // nông → sâu theo khoảng cách bờ (dải nông 0–6 m), biến thiên thấp tần để mặt nước không phẳng lì
  float sh = 1.0 - smoothstep(0.0, 6.5, d);
  vec3 c = mix(uDeep, uShallow, sh * sh);
  c *= 0.94 + 0.1 * flN(vP * 0.05 + 3.0);
  // gợn dài: hai lớp nhiễu trôi chậm → pháp tuyến giả, Fresnel ánh trời (chân trời ấm) + vệt nắng mềm
  vec2 q = vP * 0.35;
  float n1 = flN(q + vec2(t * 0.07, t * 0.04));
  float n2 = flN(q * 2.3 - vec2(t * 0.05, -t * 0.08));
  // gợn giảm theo cỡ điểm ảnh: ở xa / điện thoại pháp tuyến nhiễu + Fresnel tạo mảng sáng loang lổ → làm phẳng dần
  float calmK = 1.0 - smoothstep(0.03, 0.14, px);
  vec3 N = normalize(vec3(((n1 - 0.5) * 0.35 + (n2 - 0.5) * 0.18) * calmK, 1.0, (n2 - 0.5) * 0.35 * calmK));
  vec3 V = normalize(cameraPosition - vW);
  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.0);
  c = mix(c, mix(uSkyHor, uSkyZen, 0.35), 0.45 * fres);
  vec3 R = reflect(-V, N);
  float glint = smoothstep(0.985, 0.998, dot(R, normalize(uSunW)));
  // chi tiết mảnh tắt dần khi một điểm ảnh phủ quá rộng (tránh lấm tấm khi nhìn xa / điện thoại)
  float fade = 1.0 - smoothstep(0.06, 0.22, px);
  c += uSunCol * glint * (0.35 + 0.45 * uNight) * fade;
  // đêm: ánh đèn bờ in xuống nước sát kè — vệt ấm đứt đoạn theo gợn (trôi chậm, không nhấp nháy)
  if (uNight > 0.01) {
    float band = (1.0 - smoothstep(0.1, 1.5, d)) * step(-0.05, d);
    float br2 = smoothstep(0.62, 0.85, flN(vec2(vP.x * 2.6 + vP.y * 0.4, vP.y * 2.6 - vP.x * 0.4) * 1.8 + vec2(t * 0.25, -t * 0.18)));
    c += uPoolCol * band * band * (0.03 + 0.12 * br2) * uNight * fade;
  }
  // gợn mảnh thưa (không lặp đều), mờ theo khoảng cách
  float rip = smoothstep(0.62, 0.7, flN(vP * 1.1 + vec2(t * 0.12, -t * 0.09))) * (1.0 - smoothstep(0.62, 0.7, flN(vP * 1.1 + vec2(t * 0.12, -t * 0.09) + 0.07)));
  c += uFoam * rip * 0.04 * fade * (0.4 + 0.6 * sh);
  // bọt bờ: viền sát chân kè + một vệt sóng tới-lui, đứt đoạn theo nhiễu
  float aa = max(px, 0.02);
  float edge = 1.0 - smoothstep(0.05, 0.35 + aa, d);
  float wave = 0.55 + 0.25 * sin(t * 0.9 + flN(vP * 0.4) * 6.0);
  float crest = 1.0 - smoothstep(0.05, 0.12 + aa, abs(d - wave));
  float br = smoothstep(0.35, 0.6, flN(vP * 2.2 + t * 0.05));
  float foam = max(edge * 0.9, crest * br * 0.55) * step(-0.05, d);
  c = mix(c, uFoam, foam);
  gl_FragColor = vec4(c, 1.0);
}`,
  });
}

export function skyMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { uSunW: lookU.uSunW, uSkyZen: lookU.uSkyZen, uSkyHor: lookU.uSkyHor, uSunCol: lookU.uSunCol, uTime: lookU.uTime, uMotion: lookU.uMotion, uNight: lookU.uNight },
    vertexShader: "varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: /* glsl */ `
uniform vec3 uSunW; uniform vec3 uSkyZen; uniform vec3 uSkyHor; uniform vec3 uSunCol; uniform float uTime; uniform float uMotion; uniform float uNight;
varying vec3 vD;
${NOISE}
void main(){
  vec3 d = normalize(vD);
  float h = clamp(d.y, -0.2, 1.0);
  vec3 c = mix(uSkyHor, uSkyZen, smoothstep(0.0, 0.6, h));
  // dải sáng sát chân trời + tán xạ quanh mặt trời (cùng hướng nắng với đèn, nước và sương)
  vec3 s = normalize(uSunW);
  float mu = max(dot(d, s), 0.0);
  c += uSunCol * (pow(mu, 48.0) * 1.1 + pow(mu, 5.0) * 0.16);
  c = mix(c, uSkyHor * 1.04, (1.0 - smoothstep(0.0, 0.1, abs(h))) * 0.4);
  // mây tầng thấp: hai lớp nhiễu theo hướng nhìn, mỏng dần lên cao, trôi rất chậm
  vec2 uv = d.xz / max(d.y + 0.12, 0.05);
  float cl = flN(uv * 1.6 + vec2(uTime * uMotion * 0.004, 0.0)) * 0.65 + flN(uv * 4.1 - 2.0) * 0.35;
  float band = smoothstep(0.02, 0.1, h) * (1.0 - smoothstep(0.16, 0.42, h));
  c = mix(c, mix(uSkyHor, vec3(1.0), 0.6 * (1.0 - 0.75 * uNight)), smoothstep(0.52, 0.78, cl) * band * 0.7);
  if (uNight > 0.01) {
    // đêm: trăng (đĩa sắc + quầng) cùng hướng "nắng" (đèn trăng) + sao: lưới chiếu nổi theo hướng nhìn, ~1,5 % ô có sao,
    // lấp lánh RẤT chậm (≤ 0,15 Hz, biên độ 30 %, không chớp); giảm chuyển động → đứng; mây che sao
    c += uSunCol * smoothstep(0.99955, 0.99975, mu) * 1.4 * uNight;
    vec2 sp = d.xz / (d.y + 1.0) * 70.0;
    vec2 cid = floor(sp);
    float hs = flH(cid + 11.0);
    if (hs > 0.985) {
      vec2 o = vec2(flH(cid + 3.1), flH(cid + 7.7)) * 0.6 + 0.2;
      float r = length(fract(sp) - o);
      float tw = 0.85 + 0.15 * sin(uTime * uMotion * (0.3 + 0.6 * flH(cid)) + hs * 40.0);
      float star = (1.0 - smoothstep(0.03, 0.11, r)) * (0.5 + 0.5 * flH(cid + 5.0)) * tw;
      c += vec3(0.85, 0.9, 1.0) * star * smoothstep(0.04, 0.25, h) * (1.0 - smoothstep(0.45, 0.7, cl) * band) * uNight * 1.6;
    }
  }
  gl_FragColor = vec4(c, 1.0);
}`,
  });
}

// ───────────── cỏ ven bờ ─────────────

/**
 * Bụi cỏ ven bờ (ngoài vùng xây): một hình gộp nhiều bụi (3–5 lá tam giác / bụi), màu gốc tối → ngọn sáng, uốn gió ở ngọn
 * (pha theo vị trí; giảm chuyển động → đứng). Rải thành khóm trên bãi cát (giữa gờ kè và mép nước) theo hạt giống cố định.
 */
export function grassGeo(W: number, H: number, seed = 7, water?: (x: number, y: number) => boolean) {
  let s = seed >>> 0;
  const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  const pos: number[] = [];
  const nor: number[] = [];
  const tip: number[] = [];
  const hw = W / 2;
  const hh = H / 2;
  const tuft = (x: number, z: number, y: number, sc: number) => {
    const n = 3 + Math.floor(rnd() * 3);
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2;
      const lean = 0.2 + rnd() * 0.3;
      const h = (0.2 + rnd() * 0.24) * sc;
      const w = 0.05 * sc;
      const ox = Math.cos(a);
      const oz = Math.sin(a);
      const bx = x + ox * 0.05;
      const bz = z + oz * 0.05;
      const px = -oz * w;
      const pz = ox * w;
      pos.push(bx - px, y, bz - pz, bx + px, y, bz + pz, bx + ox * lean * h, y + h, bz + oz * lean * h);
      for (let k = 0; k < 3; k++) nor.push(ox * 0.3, 0.95, oz * 0.3);
      tip.push(0, 0, 1);
    }
  };
  // khóm theo chu vi: thưa, gom cụm (không rải đều)
  const per = 2 * (W + H);
  const clumps = Math.round(per / 2.6);
  for (let c = 0; c < clumps; c++) {
    let u = rnd() * per;
    let x: number;
    let z: number;
    let nx: number;
    let nz: number;
    if (u < W) [x, z, nx, nz] = [-hw + u, -hh, 0, -1];
    else if ((u -= W) < H) [x, z, nx, nz] = [hw, -hh + u, 1, 0];
    else if ((u -= H) < W) [x, z, nx, nz] = [hw - u, hh, 0, 1];
    else [x, z, nx, nz] = [-hw, hh - (u - W), -1, 0];
    const k = 2 + Math.floor(rnd() * 4);
    // A1c: sân đỗ bê tông → cỏ chỉ mọc ở khe giữa mũ kè và kè khối đá (dải hẹp), thưa hơn
    const d0 = APRON + COPING + 0.06 + rnd() * 0.08;
    for (let j = 0; j < k; j++) {
      const d = d0 + (rnd() - 0.5) * 0.12;
      const t = (rnd() - 0.5) * 1.1;
      if (rnd() < 0.35 || d < APRON + COPING || d > WATERLINE - 0.2) continue;
      const gx = Math.floor(Math.max(0, Math.min(W - 1, x - nz * t + hw)));
      const gy = Math.floor(Math.max(0, Math.min(H - 1, z + nx * t + hh)));
      if (water?.(gx, gy)) continue;
      tuft(x + nx * d - nz * t, z + nz * d + nx * t, shoreY(d) - 0.01, 0.75 + rnd() * 0.7);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("aTip", new THREE.Float32BufferAttribute(tip, 1));
  g.computeBoundingSphere();
  return g;
}

export function grassMaterial() {
  const m = new THREE.MeshToonMaterial({ gradientMap: GRADIENT, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, lookU);
    shadowFade(sh);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aTip; varying float vTip; uniform float uTime; uniform float uMotion;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vTip = aTip;
{
  vec3 w0 = (modelMatrix * vec4(position, 1.0)).xyz;
  float ph = w0.x * 0.7 + w0.z * 0.45;
  transformed.x += aTip * 0.05 * sin(uTime * 1.7 + ph) * uMotion;
  transformed.z += aTip * 0.03 * sin(uTime * 1.3 + ph * 1.3) * uMotion;
}`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uGrassA; uniform vec3 uGrassB; varying float vTip;")
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = mix(uGrassA * 0.8, uGrassB, vTip);");
  };
  m.customProgramCacheKey = () => "factory-grass-v2";
  return m;
}

// ───────────── cao độ địa hình (bậc Eo Bậc Đá — bộ luật 2) ─────────────

/**
 * Cao độ hiển thị của ô: (height − bậc nền) × 0,65 m (RESEARCH_PHASE1_CODEX §3 "Silhouette và địa hình"). Bậc nền = bậc THẤP NHẤT
 * của ô xây được (overlays/terrainMesh.terrainBase — mọi mặt đất ≥ 0, trên mặt biển). Bản đồ phẳng / bộ luật 1: mọi ô 0. Một nguồn cho cảnh, lô vẽ, bóng ma, chọn ô.
 */
export const TERRAIN = { on: false, W: 0, H: 0, base: 0, step: 0.65, h: null as Uint8Array | null, ramp: null as Uint8Array | null, max: 0 };
/** bề rộng nêm dốc (ô) phía ô thấp của một cạnh dốc — khớp hình nêm vẽ trong terrainMesh (elevate) */
export const RAMP_RUN = 0.6;

export function setTerrain(t: { W: number; H: number; height?: Uint8Array; ramp?: Uint8Array } | null, base = 0) {
  TERRAIN.on = !!t && !!t.height;
  TERRAIN.W = t?.W ?? 0;
  TERRAIN.H = t?.H ?? 0;
  TERRAIN.h = t?.height ?? null;
  TERRAIN.ramp = t?.ramp ?? null;
  TERRAIN.base = base;
  let mx = 0;
  if (TERRAIN.h) for (let i = 0; i < TERRAIN.h.length; i++) mx = Math.max(mx, (TERRAIN.h[i] - base) * TERRAIN.step);
  TERRAIN.max = mx;
}
/** cao độ mặt băng trên mặt bậc (factoryGeo: mặt cao su y = 0,1) — mặt phẳng chọn ô của nét kéo băng */
export const BELT_LIFT = 0.1;
/** cao độ (m) của ô (x, y) — ngoài lưới / bản đồ phẳng = 0 */
export function cellElev(x: number, y: number): number {
  const h = TERRAIN.h;
  if (!TERRAIN.on || !h || x < 0 || y < 0 || x >= TERRAIN.W || y >= TERRAIN.H) return 0;
  return (h[y * TERRAIN.W + x] - TERRAIN.base) * TERRAIN.step;
}
const RDX = [1, 0, -1, 0];
const RDY = [0, 1, 0, -1];
/**
 * Cao độ tại điểm liên tục (toạ độ lưới, đơn vị ô) — món trên băng qua cạnh dốc trượt theo nêm thay vì nhảy bậc. Thuần.
 */
export function pointElev(gx: number, gy: number): number {
  if (!TERRAIN.on) return 0;
  const x = Math.floor(gx);
  const y = Math.floor(gy);
  const e0 = cellElev(x, y);
  const rp = TERRAIN.ramp;
  if (!rp) return e0;
  const fx = gx - x;
  const fy = gy - y;
  // ô thấp kề một cạnh dốc: trong RAMP_RUN ô từ cạnh, nội suy lên cao độ ô cao
  let e = e0;
  for (let d = 0; d < 4; d++) {
    const nx = x + RDX[d];
    const ny = y + RDY[d];
    if (nx < 0 || ny < 0 || nx >= TERRAIN.W || ny >= TERRAIN.H) continue;
    const c = y * TERRAIN.W + x;
    const n = ny * TERRAIN.W + nx;
    if (!((rp[c] >> d) & 1) && !((rp[n] >> ((d + 2) & 3)) & 1)) continue;
    const en = cellElev(nx, ny);
    if (en <= e0) continue;
    const t = d === 0 ? 1 - fx : d === 2 ? fx : d === 1 ? 1 - fy : fy;
    if (t < RAMP_RUN) e = Math.max(e, en + (e0 - en) * (t / RAMP_RUN));
  }
  return e;
}

const _pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _hit = new THREE.Vector3();
/**
 * Ô dưới tia (chuột / tâm màn): thử từng mặt bậc từ cao xuống thấp — mặt đầu tiên mà ô dưới điểm chạm đúng cao độ đó là ô nhìn thấy
 * (bậc cao che ô thấp phía sau). Bản đồ phẳng = giao y = 0 như cũ. Trả điểm chạm (thế giới) + ô; null nếu tia không chạm.
 * `lift` (m): giao mặt cao hơn mặt bậc chừng đó — nét kéo băng dùng mặt băng (BELT_LIFT) thay mặt sàn (đợt C: nét kéo lệch ô).
 */
export function pickGround(ray: THREE.Ray, W: number, H: number, lift = 0): { p: THREE.Vector3; x: number; y: number } | null {
  const at = (y0: number) => {
    _pl.constant = -(y0 + lift);
    return ray.intersectPlane(_pl, _hit) ? { p: _hit.clone(), x: Math.floor(_hit.x + W / 2), y: Math.floor(_hit.z + H / 2) } : null;
  };
  if (!TERRAIN.on || !TERRAIN.h) return at(0);
  const lv = new Set<number>();
  for (let i = 0; i < TERRAIN.h.length; i++) lv.add(TERRAIN.h[i]);
  const levels = [...lv].sort((a, b) => b - a).map((h) => (h - TERRAIN.base) * TERRAIN.step);
  for (const y0 of levels) {
    const r = at(y0);
    if (r && Math.abs(cellElev(r.x, r.y) - y0) < 1e-3) return r;
  }
  return at(0);
}
