/**
 * Chỗ đặt vật trang trí (chỉ phần vẽ, thuần toán): cố định theo seed, tránh đường, bệ, lâu đài, cổng quái, sông, ao.
 * Dùng chung cho mô hình 3D (Scenery.tsx) và bóng vẽ sẵn trên mặt đất (textures.ts) nên hai bên luôn khớp nhau.
 */
import { distanceToPath, type MapDef } from "@/lib/phao-dai/map";
import { createRng } from "@/lib/world/rng";
import { insideIsland } from "./island-shape";

export type DecorKind = "puff" | "puffPink" | "puffGold" | "pine" | "bush" | "dead" | "house" | "mill" | "hay" | "rockA" | "rockB" | "rockC" | "stones" | "crystal" | "barrel" | "crate";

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
}

const RULES: Record<string, Rule[]> = {
  valley: [
    { kind: "mill", s: [1.15, 1.15], r: 1.25, count: 1, back: true },
    { kind: "house", s: [1, 1.15], r: 1.0, count: 4 },
    { kind: "puff", s: [1.0, 1.45], r: 0.62, count: 20, clump: true },
    { kind: "puffPink", s: [1.0, 1.35], r: 0.62, count: 7, clump: true },
    { kind: "pine", s: [1.0, 1.4], r: 0.5, count: 20, clump: true },
    { kind: "puffGold", s: [0.9, 1.2], r: 0.6, count: 4 },
    { kind: "hay", s: [0.9, 1.1], r: 0.35, count: 4 },
    { kind: "bush", s: [0.8, 1.3], r: 0.36, count: 26 },
    { kind: "rockC", s: [1.8, 2.6], r: 0.3, count: 7 },
    { kind: "crystal", s: [1.0, 1.5], r: 0.35, count: 7 },
    { kind: "barrel", s: [1.8, 2], r: 0.2, count: 3 },
    { kind: "crate", s: [1.8, 2], r: 0.2, count: 3 },
  ],
  mist: [
    { kind: "house", s: [1, 1.1], r: 1.0, count: 2 },
    { kind: "pine", s: [1.1, 1.7], r: 0.5, count: 40, clump: true },
    { kind: "puff", s: [0.9, 1.3], r: 0.62, count: 8, clump: true },
    { kind: "bush", s: [0.8, 1.2], r: 0.36, count: 18 },
    { kind: "rockC", s: [2, 3], r: 0.3, count: 10 },
    { kind: "rockA", s: [1.8, 2.6], r: 0.3, count: 6 },
    { kind: "crystal", s: [1.1, 1.7], r: 0.35, count: 12 },
  ],
  lava: [
    { kind: "dead", s: [1.2, 1.8], r: 0.4, count: 16 },
    { kind: "puffGold", s: [0.9, 1.3], r: 0.6, count: 10, clump: true },
    { kind: "rockC", s: [2.2, 3.4], r: 0.3, count: 16 },
    { kind: "rockB", s: [2, 2.8], r: 0.3, count: 10 },
    { kind: "stones", s: [1.6, 2], r: 0.35, count: 5 },
    { kind: "crystal", s: [1.2, 1.9], r: 0.35, count: 12 },
  ],
};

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

/** Khoảng cách tới ao / suối (âm = trong nước) */
export function pondDistance(map: Pick<MapDef, "id" | "depth">, x: number, z: number) {
  const p = PONDS[map.id];
  if (!p) return Infinity;
  const k = Math.hypot((x - p.x) / p.rx, (z - p.z) / p.rz);
  const lake = (k - 1) * Math.min(p.rx, p.rz);
  const stream = z > p.z ? Math.abs(x - (p.x + (p.outX - p.x) * Math.min(1, (z - p.z) / 2.4))) - p.width / 2 : Infinity;
  return Math.min(lake, stream);
}

/** Nửa cạnh lâu đài */
const CASTLE_HALF = 1.5;

/**
 * Chỗ đặt lâu đài cạnh bệ Pha Lê: gọn trong đảo, không đè bệ tháp / đường; ưu tiên phía xa camera (−z) để cả màn ngang
 * lẫn màn dọc đều thấy Pha Lê.
 */
export function castleSpot(map: MapDef) {
  const c = map.core;
  const last = map.path[map.path.length - 1];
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
        if (distanceToPath(map.path, { x, z }) < CASTLE_HALF + 0.75 - slack * 0.5) continue;
        const score = -Math.cos(a - dir) * 0.9 - (z - c.z) * 0.6 - r * 0.4;
        if (!best || score > best.score) best = { x, z, score };
      }
    }
    if (best) return { x: best.x, z: best.z };
  }
  return { x: c.x, z: c.z };
}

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
  const castle = castleSpot(map);
  const free = (x: number, z: number, rad: number) => {
    if (!insideIsland(map, x, z, rad + 0.3)) return false;
    if (distanceToPath(map.path, { x, z }) < 1.2 + rad) return false;
    if (map.pads.some((q) => Math.hypot(q.x - x, q.z - z) < 1.15 + rad)) return false;
    // vật cao đứng ngay trước bệ (phía camera) sẽ che tháp
    if (rad > 0.45 && map.pads.some((q) => Math.abs(q.x - x) < 0.8 + rad && z > q.z && z - q.z < 2.1 + rad)) return false;
    if (Math.hypot(map.core.x - x, map.core.z - z) < 1.5 + rad || Math.hypot(castle.x - x, castle.z - z) < 2.1 + rad) return false;
    if (Math.hypot(map.path[0].x + 0.4 - x, map.path[0].z - z) < 1.9 + rad) return false;
    if (river && Math.abs(x - river.x) < river.width / 2 + 0.5 + rad) return false;
    if (pondDistance(map, x, z) < rad + 0.15) return false;
    return !taken.some((t) => Math.hypot(t.x - x, t.z - z) < (t.r + rad) * 0.86);
  };
  for (const rule of RULES[map.id] ?? RULES.valley) {
    const list: Placed[] = [];
    for (let n = 0, guard = 0; n < rule.count && guard < 4000; guard++) {
      const s = rule.s[0] + r.next() * (rule.s[1] - rule.s[0]);
      const rad = rule.r * s;
      const near = rule.clump && list.length && r.next() < 0.68 ? list[Math.floor(r.next() * list.length)] : null;
      const a = r.next() * Math.PI * 2;
      const x = near ? near.x + Math.cos(a) * rad * 1.9 : (r.next() - 0.5) * W;
      const z = near ? near.z + Math.sin(a) * rad * 1.9 : (r.next() - 0.5) * D;
      if (rule.back && z > -2) continue;
      if (!free(x, z, rad)) continue;
      taken.push({ x, z, r: rad });
      const facing = rule.kind === "house" || rule.kind === "mill";
      list.push({ x, z, s, rot: facing ? 0.35 + (r.next() - 0.5) * 0.9 : r.next() * Math.PI * 2, tone: r.next() });
      n++;
    }
    out.set(rule.kind, list);
  }
  cache.set(map.id, out);
  return out;
}

/** Bán kính bóng trên mặt đất (bóng vẽ sẵn) khi s = 1; 0 = không có bóng */
export const SHADOW_R: Record<DecorKind, number> = {
  puff: 0.62,
  puffPink: 0.62,
  puffGold: 0.58,
  pine: 0.5,
  bush: 0.36,
  dead: 0.22,
  house: 0.85,
  mill: 0.85,
  hay: 0.34,
  rockA: 0.16,
  rockB: 0.16,
  rockC: 0.18,
  stones: 0.25,
  crystal: 0.26,
  barrel: 0.12,
  crate: 0.14,
};

/** Viên đá bờ đường: chạy theo hai mép đường, vòng theo góc ngoài, bỏ chỗ giao nhau / cầu / cổng */
export function curbStones(map: MapDef): Placed[] {
  const OFF = 0.98;
  const STEP = 0.46;
  const r = createRng(555 + map.id.length);
  const out: Placed[] = [];
  const river = map.theme.river;
  const put = (x: number, z: number, rot: number) => {
    if (distanceToPath(map.path, { x, z }) < OFF - 0.04) return;
    if (river && Math.abs(x - river.x) < river.width / 2 + 0.55) return;
    if (x < map.path[0].x + 0.9 && Math.abs(z - map.path[0].z) < 1.6) return;
    if (Math.hypot(x - map.core.x, z - map.core.z) < 1.25) return;
    if (out.some((o) => Math.hypot(o.x - x, o.z - z) < STEP * 0.72)) return;
    out.push({ x, z, rot: rot + (r.next() - 0.5) * 0.3, s: 0.85 + r.next() * 0.35, tone: r.next() });
  };
  for (let i = 1; i < map.path.length; i++) {
    const a = map.path[i - 1];
    const b = map.path[i];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const dx = (b.x - a.x) / len;
    const dz = (b.z - a.z) / len;
    const rot = Math.atan2(dx, dz);
    for (let t = 0; t <= len; t += STEP) for (const side of [-1, 1]) put(a.x + dx * t - dz * OFF * side, a.z + dz * t + dx * OFF * side, rot);
    if (i < map.path.length - 1)
      for (let k = 0; k < 14; k++) {
        const q = (k / 14) * Math.PI * 2;
        put(b.x + Math.sin(q) * OFF, b.z + Math.cos(q) * OFF, q + Math.PI / 2);
      }
  }
  return out;
}
