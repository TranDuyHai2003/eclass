/**
 * Bản đồ hai nhà: một con đường uốn bốn khúc, đối xứng qua tâm (điểm (x, z) của nhà xanh ứng với (−x, −z) của nhà đỏ).
 * Bộ mô phỏng chỉ dùng cộng trừ nhân chia và căn bậc hai, nên máy nào chạy cũng ra đúng một kết quả.
 */
import { roadCurve, type MapDef, type Vec2 } from "../map";
import type { Side } from "./types";

const HALF: [number, number][] = [[-9.2, 1.4], [-8.2, 2.7], [-7.2, 3.9], [-6, 4.35], [-4.9, 3.9], [-4.4, 2.8], [-4.4, 0], [-4.4, -2.8], [-3.9, -3.9], [-2.8, -4.35], [-1.75, -3.9], [-1.2, -2.8]];
const flip = (p: Vec2): Vec2 => ({ x: -p.x || 0, z: -p.z || 0 });

/** Nửa đường của nhà xanh, nửa kia lật qua tâm: hai bên đúng bằng nhau */
const half = roadCurve([...HALF, [0, 0], ...HALF.map(([x, z]): [number, number] => [-x, -z]).reverse()]).filter((p) => p.x < -1e-6);
export const ROAD: Vec2[] = [...half, { x: 0, z: 0 }, ...half.map(flip).reverse()];

const HOME_PADS: Vec2[] = [
  { x: -6.6, z: 1 },
  { x: -2.4, z: 1.2 },
  { x: -6.6, z: -2 },
  { x: -2.7, z: 4.2 },
];
/** Bốn ô tháp nhà xanh rồi bốn ô nhà đỏ */
export const PADS: Vec2[] = [...HOME_PADS, ...HOME_PADS.map(flip)];
export const SLOTS = HOME_PADS.length;
export const padOf = (side: Side, slot: number) => side * SLOTS + slot;
export const CORES: [Vec2, Vec2] = [{ x: -10.6, z: 1 }, { x: 10.6, z: -1 }];

export const DUEL_MAP: MapDef = {
  id: "duel",
  name: "Đấu Trường Hai Nhà",
  width: 26,
  depth: 16,
  paths: [ROAD],
  roster: { runner: "wolf", tank: "golem", flyer: "bat", boss: "boar" },
  pads: PADS,
  core: CORES[0],
  core2: CORES[1],
  // luôn ở phía xa máy quay, lùi hẳn ra sau để viên Pha Lê không che mặt tiền
  castles: [{ x: -11.2, z: -2.6 }, { x: 11.2, z: -4.7 }],
  hpMul: 1,
  blurb: "Hai lâu đài ở hai đầu con đường.",
  theme: {
    grass: "#9bd84e", grassDark: "#62b544", path: "#f3d79a", pathEdge: "#d3a75f", cliff: "#a8744a",
    skyTop: "#2f9df0", skyBottom: "#c9f0ff", mountains: "#8fb4d6", mist: 0, trees: 46,
  },
};

const cum = [0];
for (let i = 1; i < ROAD.length; i++) {
  const dx = ROAD[i].x - ROAD[i - 1].x;
  const dz = ROAD[i].z - ROAD[i - 1].z;
  cum.push(cum[i - 1] + Math.sqrt(dx * dx + dz * dz));
}
export const ROAD_LENGTH = cum[cum.length - 1];

/** Điểm giữa đường cách nhà xanh `d`, kèm hướng đường (vectơ đơn vị) */
export function roadAt(d: number) {
  const dd = d < 0 ? 0 : d > ROAD_LENGTH ? ROAD_LENGTH : d;
  let i = 1;
  for (let hi = cum.length - 1; i < hi; ) {
    const mid = (i + hi) >> 1;
    if (cum[mid] < dd) i = mid + 1;
    else hi = mid;
  }
  const a = ROAD[i - 1];
  const b = ROAD[i];
  const len = cum[i] - cum[i - 1] || 1;
  const k = (dd - cum[i - 1]) / len;
  return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, dx: (b.x - a.x) / len, dz: (b.z - a.z) / len };
}
