/**
 * Chỗ đặt vật trang trí (chỉ phần vẽ, thuần toán): cố định theo seed, tránh đường, bệ, lâu đài, cổng quái, sông, ao.
 * Dùng chung cho mô hình 3D (Scenery.tsx) và bóng vẽ sẵn trên mặt đất (textures.ts) nên hai bên luôn khớp nhau.
 */
import { distanceToRoad, pathTable, pointAt, type MapDef, type Vec2 } from "@/lib/phao-dai/map";
import { createRng } from "@/lib/world/rng";
import { pose } from "./camera";
import { insideIsland } from "./island-shape";
import { blocksView, SECTORS, toView } from "./terrain";

export type DecorKind =
  | "puff" | "puffPink" | "puffGold" | "pine" | "bush" | "mill" | "hay" | "barrel" | "crate"
  // mô hình riêng (scripts/phao-dai-canh.py); "boulder" và "shard" mỗi bản đồ một sắc
  | "boulder" | "shard" | "cottage" | "oak" | "well" | "farm"
  | "shroom" | "ruin" | "statue" | "lantern" | "gnarl"
  | "volcano" | "basalt" | "vent" | "bones" | "ember";

export interface Placed {
  x: number;
  z: number;
  rot: number;
  s: number;
  /** 0…1, để đổi màu nhẹ từng cây */
  tone: number;
}

interface Rule {
  kind: DecorKind;
  s: [number, number];
  /** Bán kính chiếm chỗ khi s = 1 */
  r: number;
  count: number;
  /** Mọc thành khóm quanh cây trước đó */
  clump?: boolean;
  /** Chỉ đặt nửa xa camera (vật cao không che đường) */
  back?: boolean;
  /** Lấp bãi trống phía trước đường: vật thấp, nửa gần camera */
  front?: boolean;
}

const RULES: Record<string, Rule[]> = {
  valley: [
    { kind: "mill", s: [1.15, 1.15], r: 1.25, count: 1, back: true },
    { kind: "oak", s: [1.05, 1.05], r: 1.15, count: 1, back: true },
    { kind: "cottage", s: [1, 1.1], r: 1.0, count: 4 },
    { kind: "farm", s: [0.95, 1], r: 1.1, count: 2 },
    { kind: "well", s: [1, 1], r: 0.6, count: 1 },
    { kind: "puff", s: [1.0, 1.45], r: 0.62, count: 18, clump: true },
    { kind: "puffPink", s: [1.0, 1.35], r: 0.62, count: 7, clump: true },
    { kind: "pine", s: [1.0, 1.4], r: 0.5, count: 18, clump: true },
    { kind: "puffGold", s: [0.9, 1.2], r: 0.6, count: 4 },
    { kind: "hay", s: [0.9, 1.1], r: 0.35, count: 4 },
    { kind: "bush", s: [0.8, 1.3], r: 0.36, count: 24 },
    { kind: "boulder", s: [0.6, 0.95], r: 0.55, count: 6 },
    { kind: "shard", s: [0.8, 1.2], r: 0.4, count: 6 },
    { kind: "barrel", s: [0.95, 1.1], r: 0.2, count: 3 },
    { kind: "crate", s: [0.95, 1.1], r: 0.2, count: 3 },
    { kind: "bush", s: [0.5, 0.8], r: 0.36, count: 7, front: true },
    { kind: "boulder", s: [0.3, 0.5], r: 0.55, count: 5, front: true },
  ],
  mist: [
    { kind: "statue", s: [1.15, 1.15], r: 1.0, count: 1, back: true },
    { kind: "statue", s: [0.9, 0.9], r: 1.0, count: 1 },
    { kind: "ruin", s: [1, 1.1], r: 1.15, count: 2 },
    { kind: "shroom", s: [0.9, 1.35], r: 0.85, count: 6 },
    { kind: "gnarl", s: [1, 1.3], r: 0.75, count: 5 },
    { kind: "lantern", s: [0.85, 1], r: 0.35, count: 5 },
    { kind: "pine", s: [1.1, 1.7], r: 0.5, count: 26, clump: true },
    { kind: "shroom", s: [0.4, 0.6], r: 0.85, count: 9 },
    { kind: "bush", s: [0.8, 1.2], r: 0.36, count: 16 },
    { kind: "boulder", s: [0.6, 1.1], r: 0.55, count: 9 },
    { kind: "shard", s: [0.9, 1.4], r: 0.4, count: 8 },
    { kind: "shroom", s: [0.38, 0.62], r: 0.85, count: 5, clump: true, front: true },
    { kind: "bush", s: [0.6, 1], r: 0.36, count: 9, front: true },
    { kind: "boulder", s: [0.35, 0.6], r: 0.55, count: 5, front: true },
    { kind: "shard", s: [0.5, 0.75], r: 0.4, count: 4, front: true },
  ],
  duel: [
    { kind: "mill", s: [1.1, 1.1], r: 1.25, count: 1, back: true },
    { kind: "oak", s: [1, 1.05], r: 1.15, count: 2, back: true },
    { kind: "cottage", s: [0.95, 1.05], r: 1.0, count: 3 },
    { kind: "farm", s: [0.95, 1], r: 1.1, count: 2 },
    { kind: "puffGold", s: [1.0, 1.4], r: 0.6, count: 13, clump: true },
    { kind: "puff", s: [1.0, 1.4], r: 0.62, count: 12, clump: true },
    { kind: "puffPink", s: [1.0, 1.35], r: 0.62, count: 8, clump: true },
    { kind: "pine", s: [1.0, 1.3], r: 0.5, count: 8, clump: true },
    { kind: "hay", s: [0.9, 1.1], r: 0.35, count: 5 },
    { kind: "bush", s: [0.8, 1.3], r: 0.36, count: 24 },
    { kind: "boulder", s: [0.6, 0.95], r: 0.55, count: 7 },
    { kind: "shard", s: [0.8, 1.2], r: 0.4, count: 7 },
    { kind: "barrel", s: [0.95, 1.1], r: 0.2, count: 3 },
    { kind: "crate", s: [0.95, 1.1], r: 0.2, count: 3 },
  ],
  lava: [
    { kind: "volcano", s: [0.95, 0.95], r: 1.9, count: 1, back: true },
    { kind: "bones", s: [1, 1], r: 1.15, count: 1 },
    { kind: "basalt", s: [1.1, 1.6], r: 0.6, count: 8, clump: true },
    { kind: "vent", s: [0.9, 1.3], r: 0.6, count: 6 },
    { kind: "ember", s: [1, 1.4], r: 0.5, count: 12 },
    { kind: "bones", s: [0.6, 0.6], r: 1.15, count: 1 },
    { kind: "boulder", s: [0.7, 1.3], r: 0.55, count: 13 },
    { kind: "shard", s: [0.9, 1.4], r: 0.4, count: 11 },
    { kind: "vent", s: [0.6, 0.8], r: 0.6, count: 4, front: true },
    { kind: "basalt", s: [0.5, 0.75], r: 0.6, count: 7, clump: true, front: true },
    { kind: "shard", s: [0.45, 0.75], r: 0.4, count: 7, front: true },
    { kind: "boulder", s: [0.35, 0.6], r: 0.55, count: 6, front: true },
  ],
};

/** Vật quay mặt về phía máy quay (có mặt trước) */
export const FACING = new Set<DecorKind>(["cottage", "mill", "oak", "well", "statue", "ruin", "lantern", "volcano"]);

/** Ao + suối chảy ra mép trước của đảo (thành thác). Chỉ là hình vẽ, không ảnh hưởng luật chơi */
export interface Pond {
  x: number;
  z: number;
  rx: number;
  rz: number;
  /** Suối chảy thẳng tới mép đảo ở z = +depth/2 tại x này */
  outX: number;
  width: number;
}
export const PONDS: Partial<Record<string, Pond>> = {
  valley: { x: 3.2, z: 5.5, rx: 1.75, rz: 1.05, outX: 3.5, width: 0.72 },
};

/** Sông, suối uốn lượn khi ra ngoài tấm đất vẽ tay (trong vùng chơi thẳng đúng như tranh): lệch ngang bao nhiêu ở `z` */
export function meander(z: number) {
  const t = Math.abs(z) - 8.6;
  if (t <= 0) return 0;
  const k = Math.min(1, t / 9);
  return k * k * (3 - 2 * k) * 2.7 * Math.sin(t * 0.25 + (z > 0 ? 0.2 : 2.6));
}

/** Khoảng cách tới ao / suối (âm = trong nước) */
export function pondDistance(map: Pick<MapDef, "id" | "depth">, x: number, z: number) {
  const p = PONDS[map.id];
  if (!p) return Infinity;
  const k = Math.hypot((x - p.x) / p.rx, (z - p.z) / p.rz);
  const lake = (k - 1) * Math.min(p.rx, p.rz);
  const stream = z > p.z ? Math.abs(x - meander(z) - (p.x + (p.outX - p.x) * Math.min(1, (z - p.z) / 2.4))) - p.width / 2 : Infinity;
  return Math.min(lake, stream);
}

/** Góc máy quay quanh trục đứng: màn ngang nhìn từ phía +z, màn dọc xoay bản đồ để đường chạy dọc màn hình */
export const viewAzimuth = (width: number, height: number) => (height > width * 1.05 ? Math.PI / 2 + 0.22 : LANDSCAPE_AZ);
export const LANDSCAPE_AZ = 0.2;

/** Hướng cổng quái: theo đường đi nhưng xoay về phía máy quay tối đa 1,1 rad (nhìn ngang cạnh thì cổng chỉ là một tấm mỏng) */
export function gateYaw(path: Vec2[], az: number) {
  const a = path[0];
  const b = path[2];
  const dir = Math.atan2(b.x - a.x, b.z - a.z);
  const turn = Math.atan2(Math.sin(az - dir), Math.cos(az - dir));
  return dir + Math.max(-1.1, Math.min(1.1, turn));
}

/** Nửa cạnh lâu đài */
const CASTLE_HALF = 1.5;

/**
 * Chỗ đặt lâu đài cạnh bệ Pha Lê: gọn trong đảo, không đè bệ tháp / đường; ưu tiên phía xa camera (−z) để cả màn ngang
 * lẫn màn dọc đều thấy Pha Lê.
 */
export function castleSpot(map: MapDef, c = map.core) {
  if (map.castles) return map.castles[c === map.core2 ? 1 : 0];
  const road = map.paths[0];
  const last = [road[0], road[road.length - 1]].reduce((a, b) => (Math.hypot(a.x - c.x, a.z - c.z) < Math.hypot(b.x - c.x, b.z - c.z) ? a : b));
  const dir = Math.atan2(last.x - c.x, last.z - c.z);
  // bản đồ chật (Cầu Dung Nham) không có chỗ rộng rãi: nới dần khoảng cách thay vì để lâu đài đè lên Pha Lê
  for (const slack of [0, 0.2, 0.4, 0.6, 0.8]) {
    let best: { x: number; z: number; score: number } | null = null;
    for (let k = 0; k < 48; k++) {
      const a = (k / 48) * Math.PI * 2;
      for (const r of [2.1, 2.4, 2.7]) {
        const x = c.x + Math.sin(a) * r;
        const z = c.z + Math.cos(a) * r;
        if (Math.abs(x) > map.width / 2 - CASTLE_HALF - 0.2 + slack * 0.6 || Math.abs(z) > map.depth / 2 - CASTLE_HALF - 0.2) continue;
        if (map.pads.some((q) => Math.hypot(q.x - x, q.z - z) < CASTLE_HALF + 0.9 - slack)) continue;
        if (distanceToRoad(map, { x, z }) < CASTLE_HALF + 0.75 - slack * 0.5) continue;
        const score = -Math.cos(a - dir) * 0.9 - (z - c.z) * 0.6 - r * 0.4;
        if (!best || score > best.score) best = { x, z, score };
      }
    }
    if (best) return { x: best.x, z: best.z };
  }
  return { x: c.x, z: c.z };
}

/** Mọi Pha Lê trên bản đồ, kèm lâu đài của nó */
export const homesOf = (map: MapDef) => [map.core, ...(map.core2 ? [map.core2] : [])].map((core) => ({ core, castle: castleSpot(map, core) }));
/** Cổng quái: đầu mỗi ngả đường (chế độ đối kháng không có cổng) */
export const gatesOf = (map: MapDef) => (map.core2 ? [] : map.paths.map((p) => p[0]));

const cache = new Map<string, Map<DecorKind, Placed[]>>();

export function decorPlacements(map: MapDef): Map<DecorKind, Placed[]> {
  const hit = cache.get(map.id);
  if (hit) return hit;
  const r = createRng(20261215 + map.id.length * 7);
  const W = map.width;
  const D = map.depth;
  const river = map.theme.river;
  const taken: { x: number; z: number; r: number }[] = [];
  const out = new Map<DecorKind, Placed[]>();
  const homes = homesOf(map);
  const gates = gatesOf(map);
  const free = (x: number, z: number, rad: number) => {
    if (!insideIsland(map, x, z, rad + 0.3)) return false;
    if (distanceToRoad(map, { x, z }) < 1.2 + rad) return false;
    if (map.pads.some((q) => Math.hypot(q.x - x, q.z - z) < 1.15 + rad)) return false;
    // vật cao đứng ngay trước bệ (phía camera) sẽ che tháp
    if (rad > 0.45 && map.pads.some((q) => Math.abs(q.x - x) < 0.8 + rad && z > q.z && z - q.z < 2.1 + rad)) return false;
    if (homes.some(({ core, castle }) => Math.hypot(core.x - x, core.z - z) < 1.5 + rad || Math.hypot(castle.x - x, castle.z - z) < 2.1 + rad)) return false;
    if (gates.some((a) => Math.hypot(a.x + 0.4 - x, a.z - z) < 1.9 + rad)) return false;
    if (river && Math.abs(x - river.x) < river.width / 2 + 0.5 + rad) return false;
    if (pondDistance(map, x, z) < rad + 0.15) return false;
    return !taken.some((t) => Math.hypot(t.x - x, t.z - z) < (t.r + rad) * 0.86);
  };
  for (const rule of RULES[map.id] ?? RULES.valley) {
    // cùng loại có thể có hai dòng luật (con lớn, con nhỏ)
    const list = out.get(rule.kind) ?? [];
    for (let n = 0, guard = 0; n < rule.count && guard < 4000; guard++) {
      const s = rule.s[0] + r.next() * (rule.s[1] - rule.s[0]);
      const rad = rule.r * s;
      const near = rule.clump && list.length && r.next() < 0.68 ? list[Math.floor(r.next() * list.length)] : null;
      const a = r.next() * Math.PI * 2;
      const x = near ? near.x + Math.cos(a) * rad * 1.9 : (r.next() - 0.5) * W;
      const z = near ? near.z + Math.sin(a) * rad * 1.9 : (r.next() - 0.5) * D;
      if (rule.back && z > -2) continue;
      if (rule.front && z < 2.5) continue;
      if (!free(x, z, rad)) continue;
      taken.push({ x, z, r: rad });
      list.push({ x, z, s, rot: FACING.has(rule.kind) ? 0.35 + (r.next() - 0.5) * 0.9 : r.next() * Math.PI * 2, tone: r.next() });
      n++;
    }
    out.set(rule.kind, list);
  }
  cache.set(map.id, out);
  return out;
}

/** Chiều cao (khi s = 1) của vật đủ cao để che đường */
const TALL: Partial<Record<DecorKind, number>> = { puff: 1.5, puffPink: 1.5, puffGold: 1.5, pine: 1.7, oak: 2.6, mill: 2.8, cottage: 1.6, farm: 0.9, well: 1.2, statue: 2.2, ruin: 1.6, shroom: 1.5, gnarl: 1.8, lantern: 1.3, volcano: 3, basalt: 1.2, ember: 1.5, bones: 1.2, vent: 0.8, boulder: 0.8, shard: 0.9 };

/** Che đường thì co lại còn bấy nhiêu (cây thành bụi); không có tên = ẩn hẳn (nhà, tượng) */
const SHRUNK: Partial<Record<DecorKind, number>> = { puff: 0.34, puffPink: 0.34, puffGold: 0.34, pine: 0.3, shroom: 0.3, gnarl: 0.28, ember: 0.34, basalt: 0.35, shard: 0.4, boulder: 0.5, vent: 0.5, bones: 0.35, lantern: 0.4 };

export interface Seen extends Placed {
  /** Bit thứ i = 1: nhìn từ múi thứ i (tính từ hướng gốc) vật này không che gì */
  bits: number;
  /** Cỡ còn lại khi phải co */
  min: number;
}

const seen = new Map<string, Map<DecorKind, Seen[]>>();
/** Trang trí kèm những hướng nhìn mà nó không che đường / bệ, tính sẵn quanh hướng gốc `base` */
export function decorSeen(map: MapDef, base: number): Map<DecorKind, Seen[]> {
  const key = `${map.id}:${base.toFixed(3)}`;
  let hit = seen.get(key);
  if (!hit) {
    const { el } = pose(base > 1);
    hit = new Map([...decorPlacements(map)].map(([k, list]) => [k, list.map((p) => {
      const h = (TALL[k] ?? 0) * p.s;
      let bits = 0;
      for (let i = 0; i < SECTORS; i++) {
        const az = base + (i / SECTORS) * Math.PI * 2;
        if (h < 0.7 || (!blocksView(map, az, el, p.x, p.z, h) && !(h > 1 && toView(az, p.x, p.z).far < -6.2))) bits |= 1 << i;
      }
      return { ...p, bits, min: SHRUNK[k] ?? 0 };
    })]));
    seen.set(key, hit);
  }
  return hit;
}

/** Lâu đài: ẩn khi đứng giữa máy quay và đường / bệ */
export function castleSeen(map: MapDef, base: number, c = castleSpot(map)) {
  const { el } = pose(base > 1);
  let bits = 0;
  for (let i = 0; i < SECTORS; i++) {
    const az = base + (i / SECTORS) * Math.PI * 2;
    // thân rộng: xét cả hai cánh
    const wide = [-1, 0, 1].some((k) => blocksView(map, az, el, c.x + Math.cos(az) * k * 0.9, c.z - Math.sin(az) * k * 0.9, 2.6));
    if (i === 0 || !wide) bits |= 1 << i;
  }
  return { ...c, bits, min: 0 };
}

/** Vật hiện to bằng mấy phần ở múi `at` (bản JS của ITEM_GLSL, cho vật vẽ riêng như cánh cối xay) */
export function seenSize(p: Pick<Seen, "bits" | "min">, at: number) {
  const i = Math.floor(at);
  const bit = (n: number) => (p.bits >> (n % SECTORS)) & 1;
  const k = Math.min(1, Math.max(0, (at - i - 0.1) / 0.8));
  return p.min + (1 - p.min) * (bit(i) + (bit(i + 1) - bit(i)) * k * k * (3 - 2 * k));
}

/** Trang trí đứng nguyên cỡ khi nhìn từ hướng gốc */
export const shownDecor = (map: MapDef, base: number): Map<DecorKind, Placed[]> => new Map([...decorSeen(map, base)].map(([k, list]) => [k, list.filter((p) => p.bits & 1)]));

/** Bán kính bóng trên mặt đất (bóng vẽ sẵn) khi s = 1; 0 = không có bóng */
export const SHADOW_R: Record<DecorKind, number> = {
  puff: 0.62,
  puffPink: 0.62,
  puffGold: 0.58,
  pine: 0.5,
  bush: 0.36,
  mill: 0.85,
  hay: 0.34,
  barrel: 0.12,
  crate: 0.14,
  boulder: 0.5,
  shard: 0.34,
  cottage: 0.85,
  oak: 1.0,
  well: 0.5,
  farm: 0.85,
  shroom: 0.7,
  ruin: 1.0,
  statue: 0.9,
  lantern: 0.28,
  gnarl: 0.55,
  volcano: 2.0,
  basalt: 0.55,
  vent: 0.5,
  bones: 0.8,
  ember: 0.34,
};

/** Quầng sáng hắt xuống đất (vẽ sẵn vào mặt đất): [bán kính khi s = 1, màu, độ đậm] */
export const GLOW: Partial<Record<string, Partial<Record<DecorKind, [number, string, number]>>>> = {
  mist: { shroom: [1.5, "120,230,255", 0.42], lantern: [1.2, "130,255,235", 0.5], statue: [1.7, "90,240,225", 0.28], shard: [0.9, "190,140,255", 0.4] },
  lava: { volcano: [3.4, "255,96,24", 0.55], vent: [1.35, "255,110,30", 0.6], ember: [0.8, "255,90,20", 0.35], shard: [0.8, "255,90,60", 0.4], bones: [1.3, "255,110,40", 0.22] },
  valley: { shard: [0.8, "120,220,255", 0.4] },
  duel: { shard: [0.9, "255,205,110", 0.4] },
};

/** Viên đá bờ đường: chạy theo hai mép đường, vòng theo góc ngoài, bỏ chỗ giao nhau / cầu / cổng */
export function curbStones(map: MapDef): Placed[] {
  const OFF = 0.98;
  const STEP = 0.46;
  const r = createRng(555 + map.id.length);
  const out: Placed[] = [];
  const river = map.theme.river;
  const gates = gatesOf(map);
  const homes = homesOf(map);
  const put = (x: number, z: number, rot: number) => {
    if (distanceToRoad(map, { x, z }) < OFF - 0.04) return;
    if (river && Math.abs(x - river.x) < river.width / 2 + 0.55) return;
    if (gates.some((a) => x < a.x + 0.9 && Math.abs(z - a.z) < 1.6)) return;
    if (homes.some(({ core }) => Math.hypot(x - core.x, z - core.z) < 1.25)) return;
    if (out.some((o) => Math.hypot(o.x - x, o.z - z) < STEP * 0.72)) return;
    out.push({ x, z, rot: rot + (r.next() - 0.5) * 0.3, s: 0.85 + r.next() * 0.35, tone: r.next() });
  };
  for (const path of map.paths) {
    const road = pathTable(path);
    for (let d = 0; d <= road.length; d += STEP) {
      const p = pointAt(road, d);
      for (const side of [-1, 1]) put(p.x + Math.cos(p.angle) * OFF * side, p.z - Math.sin(p.angle) * OFF * side, p.angle);
    }
  }
  return out;
}

/** Đuốc hai bên mỗi cổng quái và hai bên lối vào Pha Lê */
export function torchSpots(map: MapDef) {
  const beside = (p: Vec2, q: Vec2, at: number, off: number) => {
    const l = Math.hypot(q.x - p.x, q.z - p.z) || 1;
    const dx = (q.x - p.x) / l;
    const dz = (q.z - p.z) / l;
    return [-1, 1].map((s) => ({ x: p.x + dx * at - dz * off * s, z: p.z + dz * at + dx * off * s }));
  };
  const end = map.paths[0][map.paths[0].length - 1];
  if (map.core2) return [...beside(end, map.core2, -0.2, 1.3), ...beside(map.paths[0][0], map.core, -0.2, 1.3)];
  return [...map.paths.flatMap((p) => beside(p[0], p[3], 1.1, 1.3)), ...beside(end, map.core, -0.2, 1.3)];
}

/** Chỗ các ngả đường cắt ngang sông: tâm cầu + góc xoay (trục x của cầu dọc theo đường) */
export function bridgeSpots(map: MapDef) {
  const rv = map.theme.river;
  if (!rv) return [];
  return map.paths.flatMap((path) =>
    path.slice(1).flatMap((b, i) => {
      const a = path[i];
      if (a.x >= rv.x || b.x < rv.x) return [];
      const k = (rv.x - a.x) / (b.x - a.x);
      return [{ x: rv.x, z: a.z + (b.z - a.z) * k, rot: -Math.atan2(b.z - a.z, b.x - a.x) }];
    }),
  );
}
