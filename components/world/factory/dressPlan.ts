/**
 * Cảnh quan nhà máy (Giai đoạn 1 — cảnh quan; docs/ai-reviews/factory-map/PLAN.md). Phần THUẦN (không React):
 *  • `planDress(src)` — từ dữ liệu địa hình của lõi (chỉ ĐỌC) + công trình dựng sẵn (khoá) suy ra: kè bậc (mẫu terraceWall* tự
 *    ghép theo bậc kề), cột basalt trên ô đá, gờ / lan can dốc, vệt nước rỉ + rêu ở chân kè giáp nước, bản đồ sơn sàn (vạch biên
 *    sân, vạch vàng mép bậc, ô nền gợi ý, biển mã tuyến cạnh nguồn / bến), đạo cụ NGOÀI vùng xây theo đảo + màn.
 *    Mọi thứ trong lưới chỉ nằm trên ô KHÔNG xây được (đá, nước) hoặc là sơn phẳng; đạo cụ chỉ ở bãi cát / mặt nước quanh lưới.
 *  • hình / vật liệu rẻ: cột basalt (instancing), gờ dốc (một hình gộp), vệt nước (một lệnh vẽ), vật liệu đạo cụ GLB (lá / cờ lay gió).
 * Không đổi ô / luật của lõi. Toạ độ như cảnh: ô (x, y) chiếm [x − W/2, x + 1 − W/2] × [y − H/2, …].
 */
import * as THREE from "three";
import { KIND, TER } from "@/lib/world/factory/defs";
import { GRADIENT } from "../fx/shaders";
import { hybridToon, lookU, shoreY, WATERLINE, type IslandId } from "./factoryLook";
import { modelMaterial, type PartTable } from "./factoryModels";

/** chiều cao hiển thị một bậc (m) — khớp factoryLook.TERRAIN.step / terrainMesh */
export const STEP = 0.65;
/** ô đá nhô trên bậc của nó (khớp terrainMesh) */
export const ROCK_LIFT = 0.45;
/** mặt bãi cát ở mép lưới */
const SAND_Y = -0.05;
/** đáy kè giáp nước (khớp vách terrainMesh) */
const WATER_FOOT = -0.7;
const SEA_Y = -0.32;

export interface DressEnt {
  x: number;
  y: number;
  kind: number;
  dir: number;
  p1?: number;
}
export interface DressSrc {
  W: number;
  H: number;
  land: Uint8Array;
  /** bộ luật 2 có địa hình (null / undefined = phẳng, ô không đất = nước) */
  height?: Uint8Array | null;
  tflags?: Uint8Array | null;
  ramp?: Uint8Array | null;
  /** công trình dựng sẵn (khoá) — ô nền gợi ý tránh chúng, biển mã đặt cạnh nguồn / bến */
  ents: DressEnt[];
  island: IslandId;
  level: string;
  /**
   * lượt 5: khối chắn là VÁCH ĐÁ tự nhiên (Vịnh Thuỷ Lộ, màn 22–24 — eo giữa hai mỏm đá): cột basalt cao kiểu mỏm đá biển thay "bệ đất có
   * kiện" của Bến Bình Lưu; không đạo cụ trên khối. Sàn / bờ vẫn theo `island`.
   */
  cliff?: boolean;
}

export interface WallPiece {
  /** ô cao (chủ kè) */
  cx: number;
  cy: number;
  /** 0 thẳng · 1 góc lồi (mặt d và d + 1) */
  kind: 0 | 1;
  d: number;
  y0: number;
  y1: number;
  water: boolean;
}
export interface Column {
  x: number;
  z: number;
  y0: number;
  h: number;
  r: number;
  tone: number;
  /** cụm cột trên bãi đá quanh đảo (ngoài lưới) */
  shore?: boolean;
}
export interface RampEdge {
  /** ô cao, hướng xuống ô thấp */
  cx: number;
  cy: number;
  d: number;
  yHi: number;
  yLo: number;
  /** có gờ bên trái / phải (nhìn theo hướng xuống dốc) — bỏ khi cạnh dốc kề cũng là dốc */
  left: boolean;
  right: boolean;
}
export interface PropPlace {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  s: number;
}
export interface Pad {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export interface DressPlan {
  W: number;
  H: number;
  base: number;
  walls: WallPiece[];
  columns: Column[];
  ramps: RampEdge[];
  pads: Pad[];
  /** bản đồ sơn sàn (W+2)×(H+2) RGBA8 — xem `paintBits` */
  paint: Uint8Array;
  props: PropPlace[];
  /** đạo cụ đặt trên khối chắn (Bến Bình Lưu) — nằm trên ô đá, không trên ô xây được */
  blockProps: PropPlace[];
  /** lan can mép bậc (mẫu `railing`, A1) — sát mép ô CAO, không chặn ô / luật */
  rails: PropPlace[];
  /** A1b: gờ thép mép sân (cạnh ô đất kề nước / ngoài lưới) — chỉ hình */
  kerbs: Kerb[];
  /** A1b: mốc ven bờ (hải đăng, tháp nước / giàn ăng-ten, phao tiêu) — mẫu Blender thay khối thủ tục */
  landmarks: PropPlace[];
  /** A1c: khối chắn sóng bốn chân rải dọc chân kè khối đá (mép nước) — chỉ hình */
  armor: PropPlace[];
  /** A1c: kiến trúc lớn hậu cảnh trên trụ bê tông ngoài nước (nhà xưởng, cẩu giàn, si-lô, tháp làm mát, tháp điều phối) */
  skyline: PropPlace[];
  /** lượt 5: khối chắn là vách đá (cột basalt màu Bậc Đá) */
  cliff: boolean;
}
export interface Kerb {
  cx: number;
  cy: number;
  d: number;
  y: number;
}

const DX = [1, 0, -1, 0];
const DY = [0, 1, 0, -1];

/** bậc nền = bậc THẤP NHẤT của ô đất (mọi mặt đất ≥ 0, không chìm dưới mặt biển −0,32) */
export function dressBase(src: Pick<DressSrc, "W" | "H" | "land" | "height">): number {
  const h = src.height;
  if (!h) return 0;
  let m = 255;
  for (let c = 0; c < src.W * src.H; c++) if (src.land[c]) m = Math.min(m, h[c]);
  return m === 255 ? 0 : m;
}

/** hàm hỗ trợ ô (thuần) */
export function cellKit(src: DressSrc) {
  const { W, H, land } = src;
  const terrain = !!src.height && !!src.tflags;
  const fl = src.tflags;
  const base = dressBase(src);
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H;
  const isWater = (c: number) => !land[c] && (!terrain || !!(fl![c] & TER.WATER));
  const isRock = (c: number) => terrain && !land[c] && !(fl![c] & TER.WATER);
  /** mặt trên hiển thị (m) — nước: null */
  const top = (c: number): number | null => {
    if (isWater(c)) return null;
    const h = src.height ? (src.height[c] - base) * STEP : 0;
    return h + (isRock(c) ? ROCK_LIFT : 0);
  };
  const rampAt = (c: number, d: number, n: number) => !!src.ramp && (((src.ramp[c] >> d) & 1) === 1 || ((src.ramp[n] >> ((d + 2) & 3)) & 1) === 1);
  return { W, H, base, terrain, inside, isWater, isRock, top, rampAt };
}

// ───────────── hạt giống ─────────────
export function hash2(x: number, y: number, k = 0) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(k | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function seedOf(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}

// ───────────── kè bậc ─────────────

/**
 * Kè ở mọi cạnh tụt bậc của ô ĐẤT (không phải đá): cạnh kề ô thấp hơn, kề nước, hoặc kề bãi cát ngoài lưới khi mặt ô cao hơn bãi.
 * Bỏ cạnh dốc. Hai cạnh kề nhau cùng tụt → một mẫu góc lồi. Kè nằm TRONG ô cao (khối kè = thân bậc), mặt kè ở mép ô.
 */
export function planWalls(src: DressSrc): WallPiece[] {
  const k = cellKit(src);
  if (!k.terrain) return [];
  const out: WallPiece[] = [];
  for (let y = 0; y < k.H; y++)
    for (let x = 0; x < k.W; x++) {
      const c = y * k.W + x;
      if (!src.land[c]) continue;
      const yt = k.top(c)!;
      const drops: { d: number; lo: number; water: boolean }[] = [];
      for (let d = 0; d < 4; d++) {
        const nx = x + DX[d];
        const ny = y + DY[d];
        if (!k.inside(nx, ny)) {
          if (yt - SAND_Y > 0.3) drops.push({ d, lo: WATER_FOOT, water: false });
          continue;
        }
        const n = ny * k.W + nx;
        if (k.rampAt(c, d, n)) continue;
        if (k.isWater(n)) {
          drops.push({ d, lo: WATER_FOOT, water: true });
          continue;
        }
        if (k.isRock(n)) continue;
        const tn = k.top(n)!;
        if (yt - tn > 0.1) drops.push({ d, lo: tn, water: false });
      }
      const has = (d: number) => drops.find((q) => q.d === d);
      const used = new Set<number>();
      for (let d = 0; d < 4; d++) {
        const a = has(d);
        const b = has((d + 1) & 3);
        if (a && b && !used.has(d) && !used.has((d + 1) & 3)) {
          out.push({ cx: x, cy: y, kind: 1, d, y0: Math.min(a.lo, b.lo), y1: yt, water: a.water || b.water });
          used.add(d);
          used.add((d + 1) & 3);
        }
      }
      for (const q of drops) if (!used.has(q.d)) out.push({ cx: x, cy: y, kind: 0, d: q.d, y0: q.lo, y1: yt, water: q.water });
    }
  return out;
}

// ───────────── cột basalt (Eo Bậc Đá) ─────────────

/** khoảng cách lưới lục giác của cột (m) — cột bán kính s / √3 khít nhau */
export const COL_STEP = 0.42;
/**
 * Cột basalt trên ô đá: lưới lục giác theo toạ độ thế giới (liền mạch qua các ô), chỉ giữ cột NẰM TRỌN trong ô đá (không chìa sang ô
 * xây được); cao thấp theo nhiễu + thấp dần về mép khối → mặt đá bậc thang tự nhiên.
 */
export function planColumns(src: DressSrc): Column[] {
  const k = cellKit(src);
  if (!k.terrain || (src.island !== "eoBacDa" && !src.cliff)) return [];
  const s = COL_STEP;
  const r = (s / Math.sqrt(3)) * 0.97;
  const rowH = (s * Math.sqrt(3)) / 2;
  const out: Column[] = [];
  const rockAt = (gx: number, gy: number) => {
    const x = Math.floor(gx);
    const y = Math.floor(gy);
    return k.inside(x, y) && k.isRock(y * k.W + x);
  };
  // khoảng cách (ô) tới ô không phải đá gần nhất — mép khối thấp hơn
  const edgeDist = (gx: number, gy: number) => {
    let m = 3;
    for (let dy = -3; dy <= 3; dy++)
      for (let dx = -3; dx <= 3; dx++) {
        const x = Math.floor(gx) + dx;
        const y = Math.floor(gy) + dy;
        if (k.inside(x, y) && k.isRock(y * k.W + x)) continue;
        const qx = Math.max(x, Math.min(gx, x + 1));
        const qy = Math.max(y, Math.min(gy, y + 1));
        m = Math.min(m, Math.hypot(gx - qx, gy - qy));
      }
    return m;
  };
  for (let j = 0; j * rowH <= k.H + 1; j++)
    for (let i = -1; i * s <= k.W + 1; i++) {
      const gx = i * s + (j & 1 ? s / 2 : 0);
      const gy = j * rowH;
      let ok = rockAt(gx, gy);
      for (let a = 0; a < 6 && ok; a++) ok = rockAt(gx + Math.cos(Math.PI / 6 + (a * Math.PI) / 3) * r * 1.02, gy + Math.sin(Math.PI / 6 + (a * Math.PI) / 3) * r * 1.02);
      if (!ok) continue;
      const c = Math.floor(gy) * k.W + Math.floor(gx);
      const t0 = k.top(c)!;
      const e = Math.min(1, edgeDist(gx, gy) / 1.4);
      const n = hash2(i, j, 3) * 0.55 + hash2(i >> 1, j >> 1, 9) * 0.45;
      // vách đá (lượt 5): cao hơn hẳn, lởm chởm — lõi khối nhô 0,6–1,3 ô, mép giáp luồng thấp (không che eo / sà lan phía sau)
      const lift = src.cliff ? 0.1 + (0.22 + 1.0 * Math.pow(n, 1.3)) * (0.2 + 0.8 * e * e) : 0.03 + (0.05 + 0.8 * Math.pow(n, 1.6)) * (0.3 + 0.7 * e);
      out.push({ x: gx - k.W / 2, z: gy - k.H / 2, y0: t0 - 0.32, h: 0.32 + lift, r, tone: 0.66 + 0.3 * hash2(i, j, 5) + 0.12 * n });
    }
  return out;
}

// ───────────── dốc ─────────────

export function planRamps(src: DressSrc): RampEdge[] {
  const k = cellKit(src);
  if (!k.terrain || !src.ramp) return [];
  const out: RampEdge[] = [];
  const isRampEdge = (x: number, y: number, d: number) => {
    const nx = x + DX[d];
    const ny = y + DY[d];
    if (!k.inside(x, y) || !k.inside(nx, ny)) return false;
    const c = y * k.W + x;
    const n = ny * k.W + nx;
    if (!k.rampAt(c, d, n)) return false;
    const a = k.top(c);
    const b = k.top(n);
    return a !== null && b !== null && a - b > 0.1;
  };
  for (let y = 0; y < k.H; y++)
    for (let x = 0; x < k.W; x++)
      for (let d = 0; d < 4; d++) {
        if (!isRampEdge(x, y, d)) continue;
        const c = y * k.W + x;
        const n = (y + DY[d]) * k.W + x + DX[d];
        // bên trái / phải khi nhìn xuôi dốc (hướng d): trái = d − 1, phải = d + 1
        const l = (d + 3) & 3;
        const rr = (d + 1) & 3;
        out.push({ cx: x, cy: y, d, yHi: k.top(c)!, yLo: k.top(n)!, left: !isRampEdge(x + DX[l], y + DY[l], d), right: !isRampEdge(x + DX[rr], y + DY[rr], d) });
      }
  return out;
}

// ───────────── sơn sàn ─────────────

/**
 * Bit của bản đồ sơn (một texel / ô, viền 1 ô):
 *  R: bit 0–3 = vạch biên sân ở cạnh E, S, W, N (ô kề không xây được: nước / đá / ngoài lưới); bit 4–7 = vạch vàng mép bậc (ô kề thấp hơn).
 *     Ô đá: bit 0–3 = cạnh kề ô không phải đá (dải gạch chéo "cấm xây" trên khối chắn Bến Bình Lưu).
 *  G: bit 0–3 = góc ô nền gợi ý (NW, NE, SE, SW), bit 4 = trong ô nền, bit 5 = lối đi (vành sân: vạch lối trong + mũi tên).
 *  B: biển mã: bit 4 = có, bit 0–3 = ô trong decal_atlas, bit 5–6 = quay (× 90° theo chiều kim đồng hồ trên màn).
 *     bit 7 = chữ stencil mã khoang (bit 0–3 = ký tự `GLYPH`: 0–9 số, 10–15 chữ A–F; bit 6 = ký tự thứ hai) — một ký tự / ô.
 *  A: bit 0–3 = góc lõm của vạch biên (NE, SE, SW, NW); bit 4 = mũi tên lối đi, bit 5–6 = hướng (E, S, W, N — chiều kim đồng hồ quanh sân).
 */
export const PAINT = { E: 1, S: 2, Wd: 4, N: 8 } as const;
const ATLAS = { inlet: 1, n1: 13 } as const;
/** mã ký tự stencil 7 đoạn (shader factoryLook.GLYPHS): số 0–9, chữ A–F = 10–15 */
export const GLYPH = (ch: string) => ("0123456789ABCDEF".indexOf(ch) + 16) % 16;
/**
 * mã khoang (ô nền gợi ý): "A" + số thứ tự đọc (Bắc → Nam theo dải hàng ±2 ô, rồi Tây → Đông). Chỉ chữ A: chữ 7 đoạn khác (b, d)
 * dễ nhầm với số 6 / 0 khi nhìn xiên.
 */
export function bayCodes(pads: Pad[]): string[] {
  const idx = pads.map((_, i) => i).sort((a, b) => (Math.abs(pads[a].y0 - pads[b].y0) > 2 ? pads[a].y0 - pads[b].y0 : pads[a].x0 - pads[b].x0));
  const out: string[] = new Array(pads.length);
  idx.forEach((i, n) => (out[i] = "A" + String(Math.min(9, n + 1))));
  return out;
}
/** khoảng cách giữa hai mũi tên lối đi (ô) */
export const LANE_STEP = 5;

export function planPaint(src: DressSrc, pads: Pad[]): Uint8Array {
  const k = cellKit(src);
  const TW = k.W + 2;
  const out = new Uint8Array(TW * (k.H + 2) * 4);
  const occ = new Set(src.ents.map((e) => e.y * k.W + e.x));
  const build = (x: number, y: number) => k.inside(x, y) && !!src.land[y * k.W + x];
  const at = (x: number, y: number) => ((y + 1) * TW + x + 1) * 4;
  for (let y = 0; y < k.H; y++)
    for (let x = 0; x < k.W; x++) {
      const c = y * k.W + x;
      const o = at(x, y);
      if (k.isRock(c)) {
        let r = 0;
        for (let d = 0; d < 4; d++) {
          const nx = x + DX[d];
          const ny = y + DY[d];
          if (!(k.inside(nx, ny) && k.isRock(ny * k.W + nx))) r |= 1 << d;
        }
        out[o] = r;
        continue;
      }
      if (!src.land[c]) continue;
      const t = k.top(c)!;
      let r = 0;
      for (let d = 0; d < 4; d++) {
        const nx = x + DX[d];
        const ny = y + DY[d];
        if (!build(nx, ny)) r |= 1 << d;
        else if (k.terrain) {
          const n = ny * k.W + nx;
          if (t - k.top(n)! > 0.1 && !k.rampAt(c, d, n)) r |= 16 << d;
        }
      }
      // góc lõm: hai cạnh kề trong sân nhưng ô chéo ngoài sân
      let a = 0;
      const diag: [number, number][] = [
        [1, -1],
        [1, 1],
        [-1, 1],
        [-1, -1],
      ];
      diag.forEach(([dx, dy], i) => {
        if (build(x + dx, y) && build(x, y + dy) && !build(x + dx, y + dy)) a |= 1 << i;
      });
      out[o] = r;
      out[o + 3] = a;
      // lối đi: vành sân (ô sát biên) — chỉ dải sơn mảnh
      if (r & 15) out[o + 1] |= 32;
    }
  // lối đi vành sân: mũi tên theo chiều kim đồng hồ (nhìn từ trên) trên đoạn biên thẳng đủ dài, cách đều LANE_STEP ô; bỏ dải hẹp
  // (hai cạnh đối diện cùng là biên) và ô có công trình dựng sẵn. Chỉ bản đồ đủ lớn (màn đầu giữ sàn gọn).
  if (k.W * k.H >= 120)
    for (let y = 0; y < k.H; y++)
      for (let x = 0; x < k.W; x++) {
        const o = at(x, y);
        const r = out[o] & 15;
        if (!src.land[y * k.W + x] || k.isRock(y * k.W + x) || occ.has(y * k.W + x)) continue;
        if ((r & 5) === 5 || (r & 10) === 10) continue;
        // đúng một cạnh biên (góc: bỏ)
        if (r !== 1 && r !== 2 && r !== 4 && r !== 8) continue;
        const d = Math.log2(r);
        const along = d === 1 || d === 3 ? x : y;
        if (along % LANE_STEP !== 2) continue;
        // đoạn thẳng: hai ô kề dọc biên cũng là vành cùng cạnh
        const ax = d === 1 || d === 3 ? 1 : 0;
        const ay = 1 - ax;
        const same = (xx: number, yy: number) => k.inside(xx, yy) && (out[at(xx, yy)] & 15) === r;
        if (!same(x - ax, y - ay) || !same(x + ax, y + ay)) continue;
        out[o + 3] |= 16 | (((d + 1) & 3) << 5);
      }
  const codes = bayCodes(pads);
  pads.forEach((p, i) => {
    for (let y = p.y0; y <= p.y1; y++) for (let x = p.x0; x <= p.x1; x++) out[at(x, y) + 1] |= 16;
    // mã khoang: hai ký tự stencil ở hàng đầu, lùi một ô khỏi góc (góc có vạch chữ L)
    if (p.x1 - p.x0 >= 3) [...codes[i]].forEach((ch, j) => (out[at(p.x0 + 1 + j, p.y0) + 2] = 128 | (j << 6) | GLYPH(ch)));
    out[at(p.x0, p.y0) + 1] |= 1;
    out[at(p.x1, p.y0) + 1] |= 2;
    out[at(p.x1, p.y1) + 1] |= 4;
    out[at(p.x0, p.y1) + 1] |= 8;
  });
  // biển mã: nguồn → số 1…3 (theo hàng), bến → chữ V trỏ vào bến; ô sau lưng (ngược hướng ra), không thì hai bên
  const plate = (e: DressEnt, cell: number, toward: boolean) => {
    for (const dd of [2, 1, 3]) {
      const d = (e.dir + dd) & 3;
      const x = e.x + DX[d];
      const y = e.y + DY[d];
      if (!build(x, y) || occ.has(y * k.W + x) || out[at(x, y) + 2] & 128) continue;
      if (k.terrain && Math.abs(k.top(y * k.W + x)! - k.top(e.y * k.W + e.x)!) > 0.1) continue;
      const rot = toward ? (d + 2) & 3 : 0;
      out[at(x, y) + 2] = 16 | cell | (rot << 5);
      occ.add(y * k.W + x);
      return;
    }
  };
  const srcs = src.ents.filter((e) => e.kind === KIND.SOURCE).sort((a, b) => a.y - b.y || a.x - b.x);
  srcs.forEach((e, i) => plate(e, ATLAS.n1 + Math.min(2, i), false));
  for (const e of src.ents) if (e.kind === KIND.SINK) plate(e, ATLAS.inlet, true);
  return out;
}

/**
 * Ô nền gợi ý: tối đa 3 (sân ≥ 300 ô: 4) hình chữ nhật trống lớn nhất (đất xây được, cùng bậc, không có công trình dựng sẵn, cách công trình ≥ 1 ô),
 * thu vào 1 ô — chỉ là vạch góc mờ trên sàn, gợi chỗ cho các kiến trúc khác nhau.
 */
export function planPads(src: DressSrc): Pad[] {
  const k = cellKit(src);
  const { W, H } = k;
  if (W * H < 120 || W * H > 20000) return [];
  const free = new Uint8Array(W * H);
  for (let c = 0; c < W * H; c++) free[c] = src.land[c] && !(src.tflags && src.tflags[c] & (TER.SLOT | TER.NOBORE)) ? 1 : 0;
  for (const e of src.ents)
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) if (k.inside(e.x + dx, e.y + dy)) free[(e.y + dy) * W + e.x + dx] = 0;
  const pads: Pad[] = [];
  for (let it = 0, max = W * H >= 300 ? 4 : 3; it < max; it++) {
    // hình chữ nhật lớn nhất (biểu đồ cột theo hàng), cùng bậc
    const hgt = new Int32Array(W);
    let best: Pad | null = null;
    let bestA = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const c = y * W + x;
        const same = y > 0 && hgt[x] > 0 && k.top(c) === k.top(c - W);
        hgt[x] = free[c] ? (same ? hgt[x] + 1 : 1) : 0;
      }
      for (let x0 = 0; x0 < W; x0++) {
        let mh = 1e9;
        for (let x1 = x0; x1 < W && hgt[x1] > 0; x1++) {
          if (x1 > x0 && k.top(y * W + x1) !== k.top(y * W + x0)) break;
          mh = Math.min(mh, hgt[x1]);
          const w = x1 - x0 + 1;
          const a = w * Math.min(mh, 8);
          if (a > bestA && w >= 5 && mh >= 4) {
            bestA = a;
            best = { x0, y0: y - Math.min(mh, 8) + 1, x1, y1: y };
          }
        }
      }
    }
    if (!best || bestA < 24) break;
    const p = { x0: best.x0 + 1, y0: best.y0 + 1, x1: Math.min(best.x1 - 1, best.x0 + 8), y1: best.y1 - 1 };
    pads.push(p);
    for (let y = best.y0 - 1; y <= best.y1 + 1; y++) for (let x = best.x0 - 1; x <= best.x1 + 1; x++) if (k.inside(x, y)) free[y * W + x] = 0;
  }
  return pads;
}

// ───────────── đạo cụ ngoài vùng xây ─────────────

/** bán kính chiếm chỗ (m) của đạo cụ trên mặt đất — để giữ chúng ngoài lưới */
export const PROP_R: Record<string, number> = {
  harbourCrane: 1.3,
  bollard: 0.18,
  crateStack: 0.62,
  netRack: 0.85,
  harbourLamp: 0.2,
  fishBoat: 1.0,
  cableReel: 0.42,
  surveyTripod: 0.3,
  windFlag: 0.15,
  insulatorStack: 0.48,
  hut: 0.9,
  treeA: 0.7,
  pineB: 0.7,
  shrub: 0.4,
  rockSet: 0.85,
  railing: 0,
  // A1b — khung cảnh công nghiệp (mẫu Blender kiểu AIC)
  lightMast: 0.3,
  cableTray: 0.5,
  powerCabinet: 0.42,
  pipeRun: 0.55,
  antennaMast: 0.75,
  containerStack: 0.8,
  lighthouse: 0.8,
  waterTower: 0.8,
  navBuoy: 0.4,
  // A1c — biến thể + khối chắn sóng + kiến trúc hậu cảnh (bán kính mặt bằng, kể cả trụ bê tông)
  containerStackB: 0.8,
  powerCabinetB: 0.55,
  tetrapod: 0.3,
  warehouseHall: 5.6,
  gantryCraneXL: 3.7,
  siloCluster: 3.3,
  coolingTower: 3.8,
  centralTower: 2.6,
};
/** A1c — id đạo cụ mới (móc so sánh `a1c: false` ẩn chúng) */
export const A1C_PROPS = new Set(["containerStackB", "powerCabinetB", "tetrapod", "warehouseHall", "gantryCraneXL", "siloCluster", "coolingTower", "centralTower"]);

type Side = 0 | 1 | 2 | 3; // N, E, S, W

/**
 * Đạo cụ quanh đảo (bãi cát giữa mép lưới và đường nước; cẩu / thuyền ngoài nước). Khối cao (cẩu, cây, lán) ở bờ Bắc — phía xa máy
 * quay — để không che sân; bờ Nam (gần máy quay) chỉ vật thấp. Tất định theo màn. Tránh cửa nước (ô mép lưới là nước).
 */
export function planProps(src: DressSrc): PropPlace[] {
  const { W, H } = src;
  const k = cellKit(src);
  const rnd = rng(seedOf(src.level + ":" + src.island));
  const out: PropPlace[] = [];
  const hw = W / 2;
  const hh = H / 2;
  const sideLen = (sd: Side) => (sd === 0 || sd === 2 ? W : H);
  // ô mép lưới tại vị trí u của cạnh là nước (cửa eo / vịnh) → tránh ±1,5 ô
  const mouth = (sd: Side, u: number) => {
    for (let du = -1.5; du <= 1.5; du += 0.5) {
      const q = Math.floor(u + du);
      if (q < 0 || q >= sideLen(sd)) continue;
      const c = sd === 0 ? q : sd === 2 ? (H - 1) * W + q : sd === 3 ? q * W : q * W + W - 1;
      if (k.terrain && k.isWater(c)) return true;
    }
    return false;
  };
  const put = (id: string, sd: Side, u: number, s: number, yawOff = 0, sc = 1, water = false) => {
    if (u < 0.5 || u > sideLen(sd) - 0.5) return;
    if (mouth(sd, u)) return;
    const R = (PROP_R[id] ?? 0.5) * sc;
    if (!water && s - R < 0.04) s = R + 0.04;
    let x = 0;
    let z = 0;
    let ox = 0;
    let oz = 0;
    if (sd === 0) [x, z, ox, oz] = [-hw + u, -hh - s, 0, -1];
    else if (sd === 2) [x, z, ox, oz] = [-hw + u, hh + s, 0, 1];
    else if (sd === 3) [x, z, ox, oz] = [-hw - s, -hh + u, -1, 0];
    else [x, z, ox, oz] = [hw + s, -hh + u, 1, 0];
    // chồng lấn đạo cụ đã đặt
    for (const p of out) if (Math.hypot(p.x - x, p.z - z) < (PROP_R[p.id] ?? 0.5) * p.s + R * 0.85) return;
    const yaw = Math.atan2(-oz, ox) + yawOff;
    out.push({ id, x, y: water ? (id === "fishBoat" ? SEA_Y - 0.1 : id === "rockSet" ? SEA_Y - 0.28 : SEA_Y + 0.27) : shoreY(s) - 0.02, z, yaw, s: sc });
  };
  const jit = (a: number) => (rnd() - 0.5) * a;
  /** độ lệch yaw để +X của mẫu chạy DỌC cạnh (mặc định +X hướng ra biển) */
  const along = (_sd: Side) => Math.PI / 2;
  const lvl = src.level;
  /**
   * A1b — khung cảnh công nghiệp dọc chu vi (mẫu Blender kiểu AIC). Khối CAO (container, giàn ăng-ten) chỉ ở bờ Bắc (xa máy quay);
   * cột đèn pha ở bờ Đông / Tây sát góc Bắc; vật THẤP (máng cáp, giá ống, tủ điện) dọc Đông / Tây. Bờ Nam (gần máy quay) không có.
   * Thưa theo cỡ bản đồ; mọi thứ qua `put` (tránh cửa eo, chồng lấn, giữ ngoài lưới).
   */
  const industry = (isl: IslandId) => {
    if (isl === "binhLuu") {
      if (W >= 12) put("containerStack", 0, W * 0.64, 0.86, along(0), 0.95);
      if (W >= 24) put("containerStack", 0, W * 0.8, 0.86, along(0) + Math.PI, 0.85);
      // A1c: biến thể B (thêm, không thay — bãi container không lặp một mẫu)
      if (W >= 16) put("containerStackB", 0, W * 0.4, 0.86, along(0) + Math.PI, 0.9);
    } else if (W >= 16) put("containerStackB", 0, W * 0.7, 0.86, along(0), 0.85);
    for (const sd of [1, 3] as Side[]) {
      const n = sideLen(sd);
      put("lightMast", sd, n * 0.1, 0.42, along(sd));
      if (n >= 10) put("lightMast", sd, n * 0.45, 0.42, along(sd));
      put("powerCabinet", sd, n * 0.2, 0.5, along(sd));
      // A1c: trạm biến áp nhỏ (biến thể B của tủ điện) giữa cạnh, chỉ bản đồ vừa / lớn
      if (n >= 12) put("powerCabinetB", sd, n * 0.62, 0.6, along(sd));
      // máng cáp / giá ống: đoạn 2 ô nối liền (sát lưới, thấp)
      const run = isl === "binhLuu" ? (sd === 1 ? "cableTray" : "pipeRun") : sd === 1 ? "pipeRun" : "cableTray";
      const len = Math.min(3, Math.floor(n / 8));
      for (let i = 0; i < len; i++) put(run, sd, n * 0.36 + 1 + i * 2, run === "cableTray" ? 0.52 : 0.6, along(sd));
    }
  };
  if (src.island === "binhLuu") {
    // Bắc: cẩu cổng ngoài nước (cần dọc bờ, không vươn vào sân), cây + bụi
    if (W >= 16) put("harbourCrane", 0, W * 0.3, 2.85, -Math.PI / 2, 1, true);
    // A1b: bãi container + cột đèn pha + tủ điện / máng cáp / giá ống (khung cảnh cảng công nghiệp) — đặt TRƯỚC cây để giữ chỗ
    industry(src.island);
    for (const f of [0.08, 0.52, 0.68, 0.9]) {
      put("treeA", 0, W * f + jit(0.6), 0.85, rnd() * 6.28, 0.95 + rnd() * 0.35);
      put("shrub", 0, W * f + 1.1 + jit(0.4), 1.15, rnd() * 6.28, 0.8 + rnd() * 0.4);
      put("shrub", 0, W * f - 1.0 + jit(0.4), 1.2, rnd() * 6.28, 0.6 + rnd() * 0.3);
    }
    for (const sd of [1, 3] as Side[]) for (const f of [0.08, 0.45, 0.94]) put("shrub", sd, sideLen(sd) * f + jit(0.6), 0.5, rnd() * 6.28, 0.6 + rnd() * 0.35);
    // Tây: giàn phơi lưới + đèn bến
    // giàn lưới vuông góc bờ (nhìn nghiêng từ máy quay — không thành "tấm bảng")
    put("netRack", 3, H * 0.32, 0.95, 0.15);
    if (H >= 12) put("netRack", 3, H * 0.68, 0.95, -0.12);
    put("harbourLamp", 3, H * 0.12, 1.2, 0);
    put("harbourLamp", 3, H * 0.9, 1.2, 0);
    // Đông: chồng kiện, cọc bích, thuyền đậu ngoài nước
    put("crateStack", 1, H * 0.22, 0.75, along(1) + jit(0.4));
    put("crateStack", 1, H * 0.78, 0.75, along(1) + jit(0.4), 0.85);
    put("fishBoat", 1, H * 0.52, 3.15, along(1) + 0.12, 1, true);
    put("harbourLamp", 1, H * 0.5, 1.25, 0);
    // cọc bích dọc mép nước (Đông / Nam / Tây), thưa dần ở bản đồ lớn
    for (const sd of [1, 2, 3] as Side[]) {
      const n = sideLen(sd);
      const step = sd === 2 ? Math.max(5, n / 5) : Math.max(3.5, n / 9);
      for (let u = sd === 2 ? 3 : 1.6; u < n - 1; u += step) put("bollard", sd, u + jit(0.3), 1.32, rnd() * 6.28);
    }
    // Nam (gần máy quay): chồng kiện thấp ở hai góc
    put("crateStack", 2, 1.2, 0.72, jit(0.5), 0.75);
    put("crateStack", 2, W - 1.2, 0.72, jit(0.5), 0.75);
    if (lvl === "night") for (const f of [0.3, 0.7]) put("harbourLamp", 2, W * f, 1.2, 0);
    if (lvl === "sort" || lvl === "priority") put("crateStack", 0, W * 0.72, 0.78, jit(0.5), 0.9);
  } else {
    // Eo Bậc Đá — Bắc: lán trực, cờ đo gió, cây gió, bụi rêu
    put("hut", 0, W * 0.2, 0.98, -Math.PI);
    industry(src.island);
    for (const f of [0.42, 0.62, 0.86]) put("windFlag", 0, W * f + jit(0.5), 1.2, 0);
    // thông dáng gió (A1: mẫu riêng của đảo đá — ngả theo gió Tây → Đông)
    for (const f of [0.05, 0.33, 0.55, 0.74, 0.95]) put("pineB", 0, W * f + jit(0.5), 0.85, jit(0.5), 0.8 + rnd() * 0.3);
    for (const sd of [0, 1, 3] as Side[]) {
      const n = sideLen(sd);
      for (let u = 1.2; u < n - 0.8; u += Math.max(2.6, n / 9)) put("shrub", sd, u + jit(1), 0.6 + rnd() * 0.7, rnd() * 6.28, 0.6 + rnd() * 0.5);
    }
    for (let u = 2; u < W - 1; u += Math.max(5, W / 5)) put("shrub", 2, u + jit(1), 1.0, rnd() * 6.28, 0.55 + rnd() * 0.3);
    // Đông / Tây: ru-lô cáp, kiện sứ, chân máy trắc địa
    put("cableReel", 1, H * 0.3, 0.8, rnd() * 6.28);
    put("insulatorStack", 1, H * 0.6, 0.75, along(1) + jit(0.3));
    put("surveyTripod", 3, H * 0.3, 0.9, rnd() * 6.28);
    put("cableReel", 3, H * 0.7, 0.8, rnd() * 6.28, 0.9);
    put("windFlag", 1, H * 0.85, 1.2, 0);
    // Nam (gần máy quay): vật thấp
    put("surveyTripod", 2, W * 0.28, 0.95, rnd() * 6.28);
    put("insulatorStack", 2, W * 0.78, 0.75, jit(0.4), 0.85);
    if (lvl === "wires") {
      put("insulatorStack", 3, H * 0.5, 0.75, along(3), 0.9);
      put("cableReel", 2, W * 0.55, 0.8, rnd() * 6.28, 0.9);
    }
    if (lvl === "brownout") for (const f of [0.2, 0.5]) put("windFlag", 3, H * f, 1.2, 0);
    if (lvl === "shoulder") put("surveyTripod", 0, W * 0.53, 0.95, rnd() * 6.28);
    if (lvl === "membrane") put("insulatorStack", 0, W * 0.32, 0.8, jit(0.4), 0.9);
  }
  // A1: cụm đá chắn sóng (mẫu Blender `rockSet`) chìm nửa trong nước ở mép Tây / Đông — thay đá đa diện thủ tục; đặt SAU cùng
  // (nhường chỗ thuyền / giàn lưới)
  for (const sd of [1, 3] as Side[]) for (let u = sd === 3 ? 0.6 : 1.6; u < H; u += 3) put("rockSet", sd, u + jit(0.4), 2.35, rnd() * 6.28, 0.75 + rnd() * 0.3, true);
  return out;
}

/** đạo cụ trên khối chắn của Bến Bình Lưu (kiện, cọc bích, đèn): chỉ ô đá có ô Bắc cũng là đá / ngoài lưới (không che sân phía sau) */
export function planBlockProps(src: DressSrc): PropPlace[] {
  const k = cellKit(src);
  if (!k.terrain || src.island !== "binhLuu" || src.cliff) return [];
  const out: PropPlace[] = [];
  const rock = (x: number, y: number) => k.inside(x, y) && k.isRock(y * k.W + x);
  for (let y = 0; y < k.H; y++)
    for (let x = 0; x < k.W; x++) {
      if (!rock(x, y)) continue;
      const wide = rock(x - 1, y) || rock(x + 1, y);
      const deep = rock(x, y - 1) || rock(x, y + 1);
      if (!(wide && deep)) continue; // vách mảnh 1 ô (màn 4): giữ trơn — đọc như tường
      if (y > 0 && !rock(x, y - 1)) continue;
      const h = hash2(x, y, 11);
      const t = k.top(y * k.W + x)!;
      const px = x + 0.5 - k.W / 2;
      const pz = y + 0.5 - k.H / 2;
      if (h < 0.3) out.push({ id: "crateStack", x: px, y: t, z: pz, yaw: Math.floor(hash2(x, y, 2) * 4) * (Math.PI / 2) + 0.1, s: 0.62 });
      else if (h < 0.42) out.push({ id: "bollard", x: px, y: t, z: pz, yaw: h * 20, s: 1 });
    }
  return out;
}

/**
 * Cụm cột basalt trên bờ đá quanh đảo Eo Bậc Đá (ngoài lưới, chân chìm ở mép nước): 4–7 cột thấp cao khác nhau / cụm, thưa theo
 * chu vi; khung cảnh nhận diện đảo mà không chạm ô xây được (mép cụm cách lưới ≥ 0,1 m). Tránh cửa eo.
 */
export function planShoreColumns(src: DressSrc): Column[] {
  if (src.island !== "eoBacDa") return [];
  const k = cellKit(src);
  const rnd = rng(seedOf(src.level + ":cols"));
  const out: Column[] = [];
  const r = (COL_STEP / Math.sqrt(3)) * 0.97;
  const hw = src.W / 2;
  const hh = src.H / 2;
  const sides: [number, number, number, number, number][] = [
    // [x0, z0, dx, dz (dọc cạnh), độ dài] — pháp tuyến ra ngoài tính từ cạnh
    [-hw, -hh, 1, 0, src.W],
    [hw, -hh, 0, 1, src.H],
    [-hw, hh, 1, 0, src.W],
    [-hw, -hh, 0, 1, src.H],
  ];
  const outN = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];
  sides.forEach(([x0, z0, dx, dz, len], sd) => {
    const n = sd === 2 ? Math.max(1, Math.round(len / 9)) : Math.max(2, Math.round(len / 5));
    for (let i = 0; i < n; i++) {
      const u = ((i + 0.5 + (rnd() - 0.5) * 0.5) / n) * len;
      // cửa eo: ô mép là nước → bỏ
      const gx = sd === 1 ? src.W - 1 : sd === 3 ? 0 : Math.min(src.W - 1, Math.floor(u));
      const gy = sd === 0 ? 0 : sd === 2 ? src.H - 1 : Math.min(src.H - 1, Math.floor(u));
      let mouth = false;
      for (let q = -2; q <= 2; q++) {
        const xx = sd % 2 === 0 ? gx + q : gx;
        const yy = sd % 2 === 1 ? gy + q : gy;
        if (k.inside(xx, yy) && k.terrain && k.isWater(yy * src.W + xx)) mouth = true;
      }
      if (mouth) continue;
      const s0 = 1.15 + rnd() * 0.35;
      const cx = x0 + dx * u + outN[sd][0] * s0;
      const cz = z0 + dz * u + outN[sd][1] * s0;
      const m = 4 + Math.floor(rnd() * 4);
      for (let j = 0; j < m; j++) {
        const a = (j / m) * Math.PI * 2 + rnd();
        const d = j === 0 ? 0 : COL_STEP * (0.95 + rnd() * 0.25);
        const x = cx + Math.cos(a) * d;
        const z = cz + Math.sin(a) * d;
        // ngoài lưới (cả bán kính)
        const ddx = Math.max(Math.abs(x) - hw, 0);
        const ddz = Math.max(Math.abs(z) - hh, 0);
        if (Math.hypot(ddx, ddz) < r + 0.1) continue;
        const sdist = Math.hypot(ddx, ddz);
        const base = shoreY(Math.min(sdist, 3)) - 0.25;
        const h = 0.3 + (j === 0 ? 0.55 : 0.12 + rnd() * 0.4) * (sd === 2 ? 0.6 : 1);
        out.push({ x, z, y0: base, h, r: r * (0.85 + rnd() * 0.2), tone: 0.62 + rnd() * 0.3, shore: true });
      }
    }
  });
  return out;
}

/**
 * Lan can mép bậc (A1; đặc tả lan can cầu / kè "model lượt 2": cột hộp, tay vịn ống vàng): trên mọi cạnh tụt bậc của ô ĐẤT
 * cao ≥ 1 bậc so với ô đất kề (không phải dốc), và cạnh giáp nước của ô ở bậc ≥ 1 (bậc nền giáp nước = bờ kè thấp, không cần).
 * Mẫu nằm trong ô cao, cột cách mép 0,07 ô; chỉ hình — không chiếm ô.
 */
export function planRails(src: DressSrc, walls: WallPiece[]): PropPlace[] {
  const out: PropPlace[] = [];
  const k = cellKit(src);
  if (!k.terrain) return out;
  const cx = (x: number) => x + 0.5 - src.W / 2;
  const cz = (y: number) => y + 0.5 - src.H / 2;
  for (const w of walls) {
    const ds = w.kind === 1 ? [w.d, (w.d + 1) & 3] : [w.d];
    for (const d of ds) {
      const nx = w.cx + DX[d];
      const ny = w.cy + DY[d];
      if (!k.inside(nx, ny)) continue;
      const n = ny * k.W + nx;
      const lo = k.isWater(n) ? null : k.top(n);
      if (lo === null ? w.y1 < STEP - 0.05 : w.y1 - lo < STEP - 0.05) continue;
      out.push({ id: "railing", x: cx(w.cx), y: w.y1, z: cz(w.cy), yaw: (-d * Math.PI) / 2, s: 1 });
    }
  }
  return out;
}

/**
 * A1b — gờ thép mép sân: mọi cạnh của ô ĐẤT kề nước / ngoài lưới (mép sân xây được), cao theo mặt ô. Chỉ hình (sát mép, trong ô,
 * dày 0,06 ô) — đi cùng dải LED + mũ gờ tô trong shader sàn.
 */
export function planKerbs(src: DressSrc): Kerb[] {
  const k = cellKit(src);
  const out: Kerb[] = [];
  const piers = new Set(planPiers(src).map((p) => p.y * k.W + p.x));
  for (let y = 0; y < k.H; y++)
    for (let x = 0; x < k.W; x++) {
      const c = y * k.W + x;
      if (!src.land[c] || piers.has(c)) continue;
      const t = k.top(c);
      if (t === null) continue;
      for (let d = 0; d < 4; d++) {
        const nx = x + DX[d];
        const ny = y + DY[d];
        if (k.inside(nx, ny) && !k.isWater(ny * k.W + nx)) continue;
        out.push({ cx: x, cy: y, d, y: t });
      }
    }
  return out;
}

/** ô cầu tàu: ô ĐẤT chìa ra nước, nước ở HAI phía đối nhau (Bắc + Nam → cầu chạy Đông–Tây, `ew`; Đông + Tây → Bắc–Nam) */
export interface Pier {
  x: number;
  y: number;
  ew: boolean;
  /** mặt trên của ô (m) */
  top: number;
  /** cạnh giáp nước theo hướng d (bit d) — chân cọc + dầm mép ở các cạnh này */
  wet: number;
}
/**
 * Chơi thử mù đợt 3 · F16 (màn 13): cầu tàu một ô bề ngang vẽ như sân (gờ thép hai bên + dải LED cong theo mép nước) → nhìn ra một
 * thanh mảnh lệch nửa ô, chạm vào lại trúng ô nước bên cạnh. Ô cầu tàu được phủ SÀN GỖ kín đúng một ô lưới (pierGeo) + cọc ở mép
 * nước, không gờ thép sân.
 */
export const PIER_MAX = 3;
export function planPiers(src: DressSrc): Pier[] {
  const k = cellKit(src);
  const out: Pier[] = [];
  if (!k.terrain) return out;
  const wetAt = (x: number, y: number) => k.inside(x, y) && k.isWater(y * k.W + x);
  const land = (x: number, y: number) => k.inside(x, y) && !!src.land[y * k.W + x];
  const ewAt = (x: number, y: number) => land(x, y) && wetAt(x, y - 1) && wetAt(x, y + 1);
  const nsAt = (x: number, y: number) => land(x, y) && wetAt(x - 1, y) && wetAt(x + 1, y);
  /** độ dài dải ô hẹp liền nhau theo trục cầu (mũi đất dài — màn 22 — vẫn là đất, không thành cầu gỗ) */
  const run = (x: number, y: number, ew: boolean) => {
    const f = ew ? ewAt : nsAt;
    let n = 1;
    for (let i = 1; f(ew ? x + i : x, ew ? y : y + i); i++) n++;
    for (let i = 1; f(ew ? x - i : x, ew ? y : y - i); i++) n++;
    return n;
  };
  for (let y = 0; y < k.H; y++)
    for (let x = 0; x < k.W; x++) {
      const c = y * k.W + x;
      const ew = ewAt(x, y);
      if (!ew && !nsAt(x, y)) continue;
      if (run(x, y, ew) > PIER_MAX) continue;
      let wet = 0;
      [wetAt(x + 1, y), wetAt(x, y + 1), wetAt(x - 1, y), wetAt(x, y - 1)].forEach((v, d) => (wet |= v ? 1 << d : 0));
      out.push({ x, y, ew, top: k.top(c) ?? 0, wet });
    }
  return out;
}

/**
 * sàn gỗ cầu tàu (một hình gộp màu đỉnh): ván ngang hướng cầu, khít đúng ô lưới (0,5 mỗi phía từ tâm ô — không lệch), dầm mép sẫm ở cạnh
 * giáp nước, hai cọc tròn mỗi cạnh giáp nước cắm xuống nước
 */
export function pierGeo(piers: Pier[], W: number, H: number): THREE.BufferGeometry | null {
  if (!piers.length) return null;
  const parts: THREE.BufferGeometry[] = [];
  const woodA = new THREE.Color("#a77b4f");
  const woodB = new THREE.Color("#8f6640");
  const beam = new THREE.Color("#5b4330");
  const post = new THREE.Color("#4a3a2c");
  const add = (g: THREE.BufferGeometry, c: THREE.Color, x: number, y: number, z: number) => {
    const ng = g.index ? g.toNonIndexed() : g;
    ng.deleteAttribute("uv");
    ng.translate(x, y, z);
    const col = new Float32Array(ng.attributes.position.count * 3);
    for (let i = 0; i < col.length; i += 3) col.set([c.r, c.g, c.b], i);
    ng.setAttribute("color", new THREE.BufferAttribute(col, 3));
    parts.push(ng);
  };
  const N = 6;
  const T = 0.05;
  for (const p of piers) {
    const cx = p.x + 0.5 - W / 2;
    const cz = p.y + 0.5 - H / 2;
    const y = p.top + 0.012 + T / 2;
    // ván: chạy NGANG chiều dài cầu (cầu Đông–Tây → ván dọc trục z), khe 0,012
    for (let i = 0; i < N; i++) {
      const o = -0.5 + (i + 0.5) / N;
      const wv = 1 / N - 0.012;
      if (p.ew) add(new THREE.BoxGeometry(wv, T, 1), i % 2 ? woodB : woodA, cx + o, y, cz);
      else add(new THREE.BoxGeometry(1, T, wv), i % 2 ? woodB : woodA, cx, y, cz + o);
    }
    for (let d = 0; d < 4; d++) {
      if (!((p.wet >> d) & 1)) continue;
      const ux = [1, 0, -1, 0][d];
      const uz = [0, 1, 0, -1][d];
      // dầm mép (sẫm, thấp hơn mặt ván — viền rõ ô) + hai cọc
      const along = ux === 0;
      add(new THREE.BoxGeometry(along ? 1 : 0.07, 0.12, along ? 0.07 : 1), beam, cx + ux * 0.465, p.top - 0.03, cz + uz * 0.465);
      for (const v of [-0.36, 0.36]) {
        const px = cx + ux * 0.43 + (along ? v : 0);
        const pz = cz + uz * 0.43 + (along ? 0 : v);
        add(new THREE.CylinderGeometry(0.055, 0.065, 1.1, 8), post, px, p.top - 0.5, pz);
      }
    }
  }
  const out = mergeVC(parts);
  parts.forEach((g) => g.dispose());
  return out;
}
function mergeVC(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let n = 0;
  for (const g of parts) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  let o = 0;
  for (const g of parts) {
    pos.set(g.attributes.position.array as Float32Array, o * 3);
    nor.set(g.attributes.normal.array as Float32Array, o * 3);
    col.set(g.attributes.color.array as Float32Array, o * 3);
    o += g.attributes.position.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}

/**
 * A1b — mốc ven bờ (mẫu Blender thay khối thủ tục của FactoryScene.decoGeo): hải đăng góc Tây Bắc, tháp nước (Bình Lưu) / giàn
 * ăng-ten (Bậc Đá) góc Đông Bắc, hai phao tiêu ngoài nước. Toạ độ khớp chỗ cũ để bố cục không đổi.
 */
export function planLandmarks(src: DressSrc): PropPlace[] {
  const { W, H } = src;
  const ex = W / 2 + 1.3;
  const ez = H / 2 + 1.3;
  // góc chéo cách lưới ~1,84 m — đã quá đường nước (1,55): móng đứng trong nước nông, mặt móng nhô trên mặt biển
  const y = SEA_Y + 0.02;
  const out: PropPlace[] = [{ id: "lighthouse", x: -ex, y, z: -ez, yaw: Math.PI * 0.75, s: 0.95 }];
  out.push(src.island === "binhLuu" ? { id: "waterTower", x: ex, y, z: -ez, yaw: Math.PI * 0.25, s: 0.95 } : { id: "antennaMast", x: ex, y, z: -ez, yaw: -Math.PI / 4, s: 0.9 });
  out.push({ id: "navBuoy", x: W / 2 + 4.5, y: SEA_Y, z: -H / 4, yaw: 0.3, s: 1 }, { id: "navBuoy", x: -W / 2 - 4.2, y: SEA_Y, z: H / 4, yaw: 1.1, s: 0.9 });
  return out;
}

/**
 * A1c — khối chắn sóng bốn chân dọc chân kè khối đá (s ≈ 1,45–2,05 m tính từ mép lưới, quanh đường nước): hai hàng so le, gom cụm
 * (có khoảng trống), bờ Nam thưa hơn. Tránh cửa eo (ô mép là nước), góc bo, cụm đá A1 (`rockSet`). Thấp (≤ 0,35 m) → không che sân.
 */
export function planArmor(src: DressSrc, avoid: PropPlace[] = []): PropPlace[] {
  const { W, H } = src;
  const k = cellKit(src);
  const rnd = rng(seedOf(src.level + ":armor"));
  const out: PropPlace[] = [];
  const hw = W / 2;
  const hh = H / 2;
  const rocks = avoid.filter((p) => p.id === "rockSet");
  for (const sd of [0, 1, 2, 3] as Side[]) {
    const n = sd === 0 || sd === 2 ? W : H;
    const step = sd === 2 ? 1.1 : 0.72;
    for (let u = 0.9; u < n - 0.9; u += step * (0.85 + rnd() * 0.3)) {
      // cụm: nhiễu thấp tần theo u → khoảng trống tự nhiên
      if (hash2(Math.floor(u / 2.3), sd, 41) < (sd === 2 ? 0.45 : 0.22)) continue;
      const q = Math.floor(u);
      const c = sd === 0 ? q : sd === 2 ? (H - 1) * W + q : sd === 3 ? q * W : q * W + W - 1;
      if (k.terrain && (k.isWater(c) || k.isWater(sd === 0 || sd === 2 ? c + (q + 1 < n ? 1 : 0) : c + (q + 1 < n ? W : 0)))) continue;
      const row = rnd() < 0.55 ? 0 : 1;
      const s = (row ? 1.88 : 1.5) + (rnd() - 0.5) * 0.14;
      let x = 0;
      let z = 0;
      if (sd === 0) [x, z] = [-hw + u, -hh - s];
      else if (sd === 2) [x, z] = [-hw + u, hh + s];
      else if (sd === 3) [x, z] = [-hw - s, -hh + u];
      else [x, z] = [hw + s, -hh + u];
      if (rocks.some((r) => Math.hypot(r.x - x, r.z - z) < (PROP_R.rockSet ?? 0.85) * r.s + 0.3)) continue;
      const sc = 0.8 + rnd() * 0.35;
      out.push({ id: "tetrapod", x, y: shoreY(s) - 0.06 * sc, z, yaw: rnd() * Math.PI * 2, s: sc });
    }
  }
  return out;
}

/**
 * A1c — kiến trúc lớn hậu cảnh (chiều sâu kiểu khu công nghiệp AIC): trên trụ bê tông ngoài nước phía Bắc (phía xa máy quay — không
 * bao giờ che sân ở góc xây 56°), mép gần nhất cách lưới ≥ 6 m (sau cẩu bến / thuyền / mốc ven bờ; sương xa phủ dần). Bình Lưu: cảng (nhà xưởng, cẩu
 * giàn, si-lô, tháp làm mát, tháp điều phối); Eo Bậc Đá: nhà máy điện (hai tháp làm mát, si-lô, nhà xưởng, tháp điều phối) đặt
 * gương. Mỗi loại một lệnh vẽ instancing, không đổ bóng.
 */
export function planSkyline(src: DressSrc): PropPlace[] {
  const { W, H } = src;
  const hw = W / 2;
  const hh = H / 2;
  // mặt trụ bê tông (mẫu z = 0,05) nhô ~0,13 m trên mặt biển −0,32
  const y = -0.24;
  const m = src.island === "eoBacDa" ? -1 : 1;
  const N = (s: number) => -hh - s;
  const out: PropPlace[] = [
    // nhà xưởng: mặt chính (+Y mẫu = −z) quay về sân → yaw π
    { id: "warehouseHall", x: m * -Math.max(3.5, W * 0.2), y, z: N(11.5), yaw: Math.PI, s: 1 },
    { id: "siloCluster", x: m * (hw + 5.5), y, z: N(10), yaw: Math.PI + m * 0.4, s: 1 },
    { id: "coolingTower", x: m * -(hw + 7), y, z: N(14), yaw: 0.3, s: 1 },
    { id: "centralTower", x: m * Math.min(W * 0.12, 4), y, z: N(21), yaw: 0.2, s: 1.15 },
  ];
  if (src.island === "eoBacDa") out.push({ id: "coolingTower", x: -(hw + 1.5), y, z: N(19), yaw: 1.1, s: 0.85 });
  // cẩu giàn: cần (+X mẫu) vươn ra biển (−z) → yaw π/2; chỉ khi đủ rộng để không chồng nhà xưởng
  if (W >= 10) out.push({ id: "gantryCraneXL", x: m * Math.max(5.5, W * 0.24), y, z: N(9.5), yaw: Math.PI / 2, s: 1 });
  return out;
}

export function planDress(src: DressSrc): DressPlan {
  const pads = planPads(src);
  const walls = planWalls(src);
  const props = planProps(src);
  return {
    W: src.W,
    H: src.H,
    base: dressBase(src),
    walls,
    columns: planColumns(src).concat(planShoreColumns(src)),
    ramps: planRamps(src),
    pads,
    paint: planPaint(src, pads),
    props,
    blockProps: planBlockProps(src),
    rails: planRails(src, walls),
    kerbs: planKerbs(src),
    landmarks: planLandmarks(src),
    armor: planArmor(src, props),
    skyline: planSkyline(src),
    cliff: !!src.cliff,
  };
}

// ───────────── hình ─────────────

/**
 * A1b — gờ thép mép sân (một hình gộp màu đỉnh): mỗi cạnh một thanh dày 0,06 ô, nhô 0,045 trên mặt ô, mặt ngoài kéo xuống 0,1 (che
 * mép bãi cát); mặt trên thép tối, vát trong sáng (bắt nắng), mặt ngoài kem. Nối liền ở góc (thanh dài thêm nửa bề dày).
 */
export function kerbGeo(kerbs: Kerb[], W: number, H: number) {
  if (!kerbs.length) return null;
  const T = 0.06;
  const UP = 0.045;
  const DN = 0.1;
  const top = new THREE.Color("#4b545e");
  const lip = new THREE.Color("#8f9aa3");
  const face = new THREE.Color("#d5ccb8");
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const quad = (p: number[][], n: number[], c: THREE.Color) => {
    // thứ tự đỉnh theo pháp tuyến (mặt trước ngược chiều kim đồng hồ khi nhìn từ phía n)
    const a = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]];
    const b = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
    const cr = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const ord = cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    for (const i of ord) {
      pos.push(...p[i]);
      nor.push(...n);
      col.push(c.r, c.g, c.b);
    }
  };
  for (const k of kerbs) {
    // hệ ô: u = pháp tuyến ra ngoài (d), v = dọc cạnh
    const ux = DX[k.d];
    const uz = DY[k.d];
    const vx = -uz;
    const vz = ux;
    const cx = k.cx + 0.5 - W / 2;
    const cz = k.cy + 0.5 - H / 2;
    const P = (u: number, v: number, y: number) => [cx + ux * u + vx * v, k.y + y, cz + uz * u + vz * v];
    const o = 0.5;
    const i = 0.5 - T;
    const L = 0.5 + T * 0.5;
    // mặt trên (thép tối) + vát trong (dải sáng mảnh) + mặt trong + mặt ngoài
    quad([P(i + 0.012, -L, UP), P(o, -L, UP), P(o, L, UP), P(i + 0.012, L, UP)], [0, 1, 0], top);
    quad([P(i, -L, UP - 0.012), P(i + 0.012, -L, UP), P(i + 0.012, L, UP), P(i, L, UP - 0.012)], [-ux * 0.7, 0.7, -uz * 0.7], lip);
    quad([P(i, L, -0.002), P(i, L, UP - 0.012), P(i, -L, UP - 0.012), P(i, -L, -0.002)], [-ux, 0, -uz], top);
    quad([P(o, -L, -DN), P(o, -L, UP), P(o, L, UP), P(o, L, -DN)].reverse(), [ux, 0, uz], face);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}

/** cột basalt lục giác: cao 1 (đáy y = 0), bán kính đỉnh 1, mép trên vát; màu đỉnh: mặt trên sáng, vách tối dần xuống chân */
export function columnGeo() {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const ring = (r: number, y: number) => Array.from({ length: 6 }, (_, i) => [Math.cos(Math.PI / 6 + (i * Math.PI) / 3) * r, y, Math.sin(Math.PI / 6 + (i * Math.PI) / 3) * r]);
  const R0 = ring(1, 0);
  const R1 = ring(1, 0.9);
  const R2 = ring(0.8, 1);
  const tri = (a: number[], b: number[], c: number[], k: number[]) => {
    const u = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const v = new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    const n = u.cross(v).normalize();
    for (const p of [a, b, c]) {
      pos.push(p[0], p[1], p[2]);
      nor.push(n.x, n.y, n.z);
    }
    col.push(...k, ...k, ...k);
  };
  const quad = (a: number[], b: number[], c: number[], d: number[], ka: number[], kb: number[]) => {
    tri(a, c, b, ka);
    tri(a, d, c, kb);
  };
  const side = [0.46, 0.5, 0.56];
  const sideT = [0.62, 0.66, 0.7];
  const chamf = [1.06, 1.06, 1.04];
  const topC = [0.98, 0.99, 0.97];
  for (let i = 0; i < 6; i++) {
    const j = (i + 1) % 6;
    quad(R0[i], R0[j], R1[j], R1[i], side, sideT);
    quad(R1[i], R1[j], R2[j], R2[i], chamf, chamf);
    tri([0, 1, 0], R2[j], R2[i], topC);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** vật liệu cột: toon lai (đá nhám), màu bản sao × màu đỉnh, vân tầng mảnh theo độ cao */
export function columnMaterial() {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: GRADIENT });
  m.onBeforeCompile = (sh) => {
    hybridToon(sh, { pbr: "vec2(0.9, 0.1)", focus: "inst" });
  };
  m.customProgramCacheKey = () => "factory-basalt-col";
  return m;
}

/**
 * Gờ + lan can của dốc (một hình gộp màu đỉnh): gờ bê tông kem chạy theo mặt nêm ở hai mép bên ngoài cùng của dải dốc, cột thép thấp
 * và tay vịn vàng. Nêm dốc chìa RAMP_RUN ô sang ô thấp (khớp terrainMesh); gờ mảnh 0,06 ô nằm sát mép ô.
 */
export function rampTrimGeo(ramps: RampEdge[], W: number, H: number, run = 0.6) {
  const parts: THREE.BufferGeometry[] = [];
  const colOf = (c: string) => new THREE.Color(c);
  const C = { curb: colOf("#d9d0bc"), post: colOf("#3a424b"), rail: colOf("#e9b85d") };
  const add = (g: THREE.BufferGeometry, c: THREE.Color, m: THREE.Matrix4) => {
    const ng = (g.index ? g.toNonIndexed() : g).applyMatrix4(m);
    ng.deleteAttribute("uv");
    const n = ng.attributes.position.count;
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
    ng.setAttribute("color", new THREE.BufferAttribute(a, 3));
    parts.push(ng);
  };
  const box = new THREE.BoxGeometry(1, 1, 1);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  for (const r of ramps) {
    // hệ trục: u = hướng xuống dốc (d), v = ngang (trái → phải)
    const ux = DX[r.d];
    const uz = DY[r.d];
    const vx = -uz;
    const vz = ux;
    const ex = r.cx + 0.5 - W / 2 + ux * 0.5;
    const ez = r.cy + 0.5 - H / 2 + uz * 0.5;
    const drop = r.yHi - r.yLo;
    const len = Math.hypot(run + 0.18, drop);
    const pitch = Math.atan2(drop, run);
    const yaw = Math.atan2(-uz, ux);
    for (const [on, sgn] of [
      [r.left, -1],
      [r.right, 1],
    ] as const) {
      if (!on) continue;
      const ox = ex + vx * sgn * 0.46;
      const oz = ez + vz * sgn * 0.46;
      // gờ nghiêng theo mặt dốc (bắt đầu lùi 0,18 trên bậc cao)
      e.set(0, yaw, -pitch, "YXZ");
      q.setFromEuler(e);
      m.compose(new THREE.Vector3(ox + ux * ((run - 0.18) / 2), (r.yHi + r.yLo) / 2 + 0.04, oz + uz * ((run - 0.18) / 2)), q, new THREE.Vector3(len, 0.09, 0.07));
      add(box, C.curb, m);
      // hai cột + tay vịn
      const tops: THREE.Vector3[] = [];
      for (const t of [-0.1, run - 0.06]) {
        const yb = t <= 0 ? r.yHi : r.yHi - drop * Math.min(1, t / run);
        const p = new THREE.Vector3(ox + ux * t, yb + 0.2, oz + uz * t);
        m.compose(p, new THREE.Quaternion(), new THREE.Vector3(0.045, 0.36, 0.045));
        add(box, C.post, m);
        tops.push(p.clone().setY(yb + 0.38));
      }
      const mid = tops[0].clone().add(tops[1]).multiplyScalar(0.5);
      const L = tops[0].distanceTo(tops[1]);
      e.set(0, yaw, -Math.atan2(tops[0].y - tops[1].y, run + 0.04), "YXZ");
      q.setFromEuler(e);
      m.compose(mid, q, new THREE.Vector3(L + 0.06, 0.035, 0.035));
      add(box, C.rail, m);
    }
  }
  box.dispose();
  if (!parts.length) return null;
  let n = 0;
  for (const p of parts) n += p.attributes.position.count;
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  let o = 0;
  for (const p of parts) {
    pos.set(p.attributes.position.array as Float32Array, o * 3);
    nor.set(p.attributes.normal.array as Float32Array, o * 3);
    col.set(p.attributes.color.array as Float32Array, o * 3);
    o += p.attributes.position.count;
    p.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}

/**
 * Vệt nước rỉ + rêu chân kè ở kè giáp nước (một lưới, một lệnh vẽ, trong suốt): dải rêu tối sát mặt nước dọc mọi kè giáp nước,
 * và vài dòng nước rỉ mảnh (chọn theo hạt giống) chảy từ mép kè xuống — vân trôi xuống chậm, giảm chuyển động → đứng yên.
 */
export function wetGeo(walls: WallPiece[], W: number, H: number) {
  const pos: number[] = [];
  const uv: number[] = [];
  const kind: number[] = [];
  const face = (cx: number, cy: number, d: number, a0: number, a1: number, y0: number, y1: number, k: number) => {
    // mặt kè của ô (cx, cy) theo hướng d, đoạn ngang a0…a1 (0…1 dọc mép), lùi ra trước 0,025
    const ux = DX[d];
    const uz = DY[d];
    const vx = -uz;
    const vz = ux;
    const mx = cx + 0.5 - W / 2 + ux * 0.53;
    const mz = cy + 0.5 - H / 2 + uz * 0.53;
    const p = (a: number, y: number) => [mx + vx * (a - 0.5), y, mz + vz * (a - 0.5)];
    const A = p(a0, y0);
    const B = p(a1, y0);
    const Cc = p(a1, y1);
    const D = p(a0, y1);
    for (const [q, t] of [
      [A, [0, 0]],
      [B, [1, 0]],
      [Cc, [1, 1]],
      [A, [0, 0]],
      [Cc, [1, 1]],
      [D, [0, 1]],
    ] as const) {
      pos.push(q[0], q[1], q[2]);
      uv.push(t[0], t[1]);
      kind.push(k + hash2(cx, cy, d) * 0.9);
    }
  };
  for (const w of walls) {
    if (!w.water) continue;
    const dirs = w.kind === 1 ? [w.d, (w.d + 1) & 3] : [w.d];
    for (const d of dirs) {
      face(w.cx, w.cy, d, 0, 1, SEA_Y - 0.02, SEA_Y + 0.22, 0);
      const h = hash2(w.cx, w.cy, d + 7);
      if (h < 0.28) {
        const a = 0.2 + 0.6 * hash2(w.cx, w.cy, d + 1);
        face(w.cx, w.cy, d, a - 0.06, a + 0.06, SEA_Y, w.y1 - 0.06, 1);
      }
    }
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("aKind", new THREE.Float32BufferAttribute(kind, 1));
  g.computeBoundingSphere();
  return g;
}

export function wetMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    uniforms: { uTime: lookU.uTime, uMotion: lookU.uMotion, uFoam: lookU.uFoam },
    vertexShader: /* glsl */ `
attribute float aKind; varying vec2 vUv; varying float vK; varying vec3 vW;
void main(){ vUv = uv; vK = aKind; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
uniform float uTime; uniform float uMotion; uniform vec3 uFoam;
varying vec2 vUv; varying float vK; varying vec3 vW;
float h1(float n){ return fract(sin(n) * 43758.5453); }
float n1(float x){ float i = floor(x); float f = fract(x); return mix(h1(i), h1(i + 1.0), f * f * (3.0 - 2.0 * f)); }
void main(){
  float seed = fract(vK) * 31.0;
  if (vK < 1.0) {
    // rêu: tối xanh rêu, mép trên lởm chởm theo nhiễu
    float edge = 0.55 + 0.35 * n1(vW.x * 5.3 + vW.z * 4.7 + seed);
    float a = (1.0 - smoothstep(edge - 0.12, edge, vUv.y)) * 0.75;
    gl_FragColor = vec4(vec3(0.17, 0.22, 0.13), a);
  } else {
    // nước rỉ: các sợi mảnh trôi xuống (≈ 0,25 m/s, không nhấp nháy), sáng ở chân (bọt nhỏ)
    float t = uTime * uMotion;
    float x = abs(vUv.x - 0.5) * 2.0;
    float core = 1.0 - smoothstep(0.25, 1.0, x);
    float s = n1(vUv.y * 9.0 + t * 1.6 + seed) * 0.6 + n1(vUv.y * 23.0 + t * 2.4 + seed * 2.0) * 0.4;
    float a = core * (0.25 + 0.45 * smoothstep(0.35, 0.8, s)) * smoothstep(0.0, 0.08, 1.0 - vUv.y);
    a += (1.0 - smoothstep(0.0, 0.12, vUv.y)) * 0.35 * core;
    gl_FragColor = vec4(mix(vec3(0.72, 0.86, 0.9), uFoam, 0.5), a * 0.8);
  }
}`,
  });
}

/**
 * Vật liệu đạo cụ GLB = vật liệu mẫu nhà máy (toon lai, đổi đảo theo vai trò, lá alpha-cut) + lay gió cho bộ phận `sway`
 * (lá cây / bụi: uốn theo độ cao trên pivot; cờ: sóng dọc chiều dài). Pha theo vị trí bản sao. Giảm chuyển động → đứng yên.
 * `sway[i]` = 0 không lay · 1 lá · 2 cờ (theo bộ phận i của bảng bộ phận).
 */
export function propMaterial(parts: PartTable, sway: number[]) {
  const m = modelMaterial(parts);
  const base = m.onBeforeCompile;
  const arr = new Float32Array(8);
  sway.forEach((v, i) => (arr[i] = v));
  const leafTint = lookU.uLeafTint;
  m.onBeforeCompile = (sh, r) => {
    base.call(m, sh, r);
    sh.uniforms.uSway = { value: arr };
    sh.uniforms.uTime = lookU.uTime;
    sh.uniforms.uMotion = lookU.uMotion;
    sh.uniforms.uLeafTint = leafTint;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uSway[8]; uniform float uTime; uniform float uMotion;")
      .replace(
        "#include <project_vertex>",
        `{
  float sw = uSway[int(aMeta.x + 0.5)];
  if (sw > 0.5 && uMotion > 0.5) {
    #ifdef USE_INSTANCING
    vec3 io = instanceMatrix[3].xyz;
    #else
    vec3 io = vec3(0.0);
    #endif
    float ph = io.x * 0.73 + io.z * 0.41;
    if (sw < 1.5) {
      float k = max(transformed.y - 0.15, 0.0);
      transformed.x += k * 0.05 * sin(uTime * 1.6 + ph) + k * 0.02 * sin(uTime * 3.7 + ph * 2.0);
      transformed.z += k * 0.035 * sin(uTime * 1.25 + ph * 1.3);
    } else {
      float u = clamp(transformed.x, 0.0, 0.7);
      transformed.z += u * 0.14 * sin(uTime * 3.2 - u * 7.0 + ph);
      transformed.y += u * 0.03 * sin(uTime * 2.1 + ph);
    }
  }
}
#include <project_vertex>`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uLeafTint;")
      .replace("diffuseColor.rgb = isLeaf ? d.rgb * vColor.rgb : d.rgb;", "diffuseColor.rgb = isLeaf ? d.rgb * vColor.rgb * uLeafTint : d.rgb;");
  };
  m.customProgramCacheKey = () => "factory-prop-v2";
  return m;
}

/** chỉ số tam giác của mẫu kè BỎ tấm rêu phủ mặt trên (vật liệu sàn của bậc đã tô mặt trên) — dùng chung thuộc tính đỉnh */
export function stripMossIndex(g: THREE.BufferGeometry): THREE.BufferAttribute | null {
  const idx = g.index;
  const P = g.getAttribute("position") as THREE.BufferAttribute;
  const C = g.getAttribute("color") as THREE.BufferAttribute;
  if (!idx || !P || !C) return idx;
  const keep: number[] = [];
  const isMoss = (i: number) => {
    const r = C.getX(i);
    const gg = C.getY(i);
    const b = C.getZ(i);
    return gg > r * 1.05 && gg > b * 1.4;
  };
  for (let t = 0; t < idx.count; t += 3) {
    const a = idx.getX(t);
    const b = idx.getX(t + 1);
    const c = idx.getX(t + 2);
    const top = P.getY(a) > 0.59 && P.getY(b) > 0.59 && P.getY(c) > 0.59;
    if (top && isMoss(a) && isMoss(b) && isMoss(c)) continue;
    keep.push(a, b, c);
  }
  return P.count > 65535 ? new THREE.Uint32BufferAttribute(keep, 1) : new THREE.Uint16BufferAttribute(keep, 1);
}

export { WATERLINE };
