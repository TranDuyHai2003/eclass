/**
 * Mặt đất trải tới chân trời (thuần toán, test được): vùng chơi phẳng tuyệt đối, ra ngoài thì gợn sóng, phía xa máy quay
 * dâng thành đồi. Phía gần máy quay luôn thấp để không có gì chắn tầm nhìn.
 */
import { distanceToRoad, type MapDef } from "@/lib/phao-dai/map";
import { createRng } from "@/lib/world/rng";
import { meander, PONDS, type DecorKind, type Placed } from "./decor";
import { roundedRectSdf } from "./island-shape";

/** Ảnh mặt đất vẽ tay phủ chừng này đơn vị (16:9), tâm ở gốc toạ độ */
export const GROUND = { width: 34, depth: 19.125 };
/** Đất trải xa tâm tối đa */
export const LAND_R = 84;

const smooth = (a: number, b: number, v: number) => {
  const k = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/** Gợn đồi mượt trong khoảng 0…1 */
const roll = (x: number, z: number) => 0.5 + 0.25 * (Math.sin(x * 0.17 + 1.3) * Math.cos(z * 0.21 - 0.4) + Math.sin(x * 0.07 - z * 0.11 + 2.1));

/** Số múi hướng nhìn: mỗi vật nhớ sẵn nó có che đường khi nhìn từ từng múi không (turn.ts đọc lại ở card hình) */
export const SECTORS = 16;

/**
 * Bìa rừng: đất dừng ở chừng này phía sau tâm (nhìn từ máy quay), bên kia là thung lũng rồi tới tranh chân trời. Nhìn ngang bản
 * đồ thì gần, nhìn dọc thì xa hơn; màn hình dọc (`tall`) máy quay lùi xa nên hướng nào bìa cũng phải xa.
 */
export const rimOf = (az: number, tall = false) => (tall ? 23.2 : 14.2 + 9 * Math.sin(az) ** 2);

/** Thung lũng sau bìa rừng sâu chừng này: đủ để máy quay nhìn từ rất cao cũng không thấy đáy */
export const DROP = 60;

/** Đổi sang toạ độ theo hướng nhìn: `far` = xa máy quay, `side` = ngang màn hình */
export const toView = (az: number, x: number, z: number) => ({ far: -(x * Math.sin(az) + z * Math.cos(az)), side: x * Math.cos(az) - z * Math.sin(az) });

/** Hai bên sông, suối đất phẳng để nước không chui xuống đồi */
const awayFromRiver = (map: MapDef, x: number, z: number) => {
  const rv = map.theme.river;
  if (rv) return smooth(rv.width * 0.6, rv.width * 0.6 + 5, Math.abs(x - meander(z) - rv.x));
  const p = PONDS[map.id];
  return p && z > 0 ? smooth(p.width * 0.8, p.width + 3.5, Math.abs(x - meander(z) - p.outX)) : 1;
};
const outside = (map: MapDef, x: number, z: number) => roundedRectSdf(x, z, map.width / 2 + 2, map.depth / 2 + 1.4, 3);

/** Phần đất không đổi theo góc nhìn: vùng chơi phẳng, ra ngoài gợn nhẹ */
export const landBase = (map: MapDef, x: number, z: number) => smooth(0, 5, outside(map, x, z)) * roll(x * 2.2, z * 2.2) * 0.5 * awayFromRiver(map, x, z);
/** Đồi: chỉ dâng lên khi nằm ở phía xa máy quay */
export const landHill = (map: MapDef, x: number, z: number) => smooth(3, 12, outside(map, x, z)) * 1.5 * roll(x, z) * awayFromRiver(map, x, z);

/** Độ cao mặt đất khi nhìn từ góc `az` (bản JS của LAND_GLSL trong turn.ts) */
export function landHeight(map: MapDef, az: number, x: number, z: number, tall = false) {
  const { far, side } = toView(az, x, z);
  const rim = far - rimOf(az, tall) - 1.6 * Math.sin(side * 0.21 + 1) - 0.8 * Math.sin(side * 0.53);
  return landBase(map, x, z) + landHill(map, x, z) * smooth(2, 14, far) - smooth(0, 9, rim) * DROP;
}

/**
 * Vật cao `h` đứng ở (x, z) có che đường, bệ hay Pha Lê không: máy quay nhìn chéo xuống nên vật che phần đất ngay sau nó.
 */
export function blocksView(map: MapDef, az: number, el: number, x: number, z: number, h: number) {
  const reach = h / Math.tan(el);
  for (let k = 0.6; k <= reach; k += 0.5) {
    const p = { x: x - Math.sin(az) * k, z: z - Math.cos(az) * k };
    if (distanceToRoad(map, p) < 0.9) return true;
    if ([...map.pads, map.core, ...(map.core2 ? [map.core2] : [])].some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 1.1)) return true;
  }
  return false;
}

/** Vật ngoài vùng chơi ở (x, z) hiện to bằng mấy phần khi nhìn từ `az`: đứng trước máy quay thì ẩn (bản JS của ITEM_GLSL) */
export function outerShow(map: MapDef, az: number, x: number, z: number) {
  const { far, side } = toView(az, x, z);
  const half = (Math.abs(Math.cos(az)) * map.width + Math.abs(Math.sin(az)) * map.depth) / 2 + 3 - far * 0.4;
  return Math.max(smooth(1, 3, far), smooth(-1.5, 1.5, Math.abs(side) - half)) * smooth(-9, -5, far);
}

export interface Far extends Placed {
  y: number;
  /** Đồi dưới chân dâng thêm chừng này khi ở phía xa */
  hill: number;
  kind: DecorKind;
}

/** Khoảng cách tới bờ sông / suối ở ngoài vùng chơi */
function wet(map: MapDef, x: number, z: number) {
  const rv = map.theme.river;
  if (rv) return Math.abs(x - meander(z) - rv.x) - rv.width / 2;
  const p = PONDS[map.id];
  return p && z > 0 ? Math.abs(x - meander(z) - p.outX) - p.width / 2 : Infinity;
}

/** Đất trồng rừng quanh vùng chơi (nửa rộng, nửa sâu) */
const WOODS = { x: 34, z: 27 };

const place = (map: MapDef, x: number, z: number) => ({ x, z, y: landBase(map, x, z) - 0.05, hill: landHill(map, x, z) });

/** Cảnh lớn ngoài vùng chơi (làng, phế tích, núi lửa con…): mỗi vật một chỗ rộng, rải đều quanh bản đồ */
export function landmarks(map: MapDef, rules: { kind: DecorKind; count: number; s: [number, number]; r: number }[]): Far[] {
  const r = createRng(4242 + map.id.length * 17);
  const out: (Far & { rad: number })[] = [];
  for (const rule of rules)
    for (let n = 0, guard = 0; n < rule.count && guard < 600; guard++) {
      const s = rule.s[0] + r.next() * (rule.s[1] - rule.s[0]);
      const rad = rule.r * s;
      const x = (r.next() * 2 - 1) * (map.width / 2 + 11);
      const z = (r.next() * 2 - 1) * (map.depth / 2 + 8);
      if (roundedRectSdf(x, z, map.width / 2, map.depth / 2, 2.4) < 1 + rad) continue;
      if (wet(map, x, z) < 0.8 + rad) continue;
      if (out.some((o) => Math.hypot(o.x - x, o.z - z) < o.rad + rad)) continue;
      // mặt trước quay vào giữa bản đồ
      out.push({ ...place(map, x, z), kind: rule.kind, rot: Math.atan2(-x, -z) + (r.next() - 0.5) * 0.9, s, tone: r.next(), rad });
      n++;
    }
  return out;
}

/** Cây rừng quanh vùng chơi, đủ mọi phía để xoay góc nào cũng có: mọc theo mảng, tránh `keep` (cảnh lớn) */
export function farTrees(map: MapDef, kinds: DecorKind[], count: number, keep: { x: number; z: number; rad?: number }[] = []): Far[] {
  const r = createRng(88 + map.id.length * 31);
  const out: Far[] = [];
  for (let guard = 0; out.length < count && guard < count * 30; guard++) {
    const x = (r.next() * 2 - 1) * WOODS.x;
    const z = (r.next() * 2 - 1) * WOODS.z;
    if (roundedRectSdf(x, z, map.width / 2, map.depth / 2, 2.4) < 1.2) continue;
    if (wet(map, x, z) < 1.4) continue;
    if (keep.some((k) => Math.hypot(k.x - x, k.z - z) < (k.rad ?? 1) + 0.5)) continue;
    // mảng rừng xen đồng trống
    const wood = Math.sin(x * 0.23 + 0.7) + Math.cos(z * 0.27 + x * 0.1);
    if (wood < -0.15 + r.next() * 0.5) continue;
    out.push({ ...place(map, x, z), kind: kinds[Math.floor(r.next() * kinds.length)], rot: r.next() * 6.28, s: 1.05 + r.next() * 0.75, tone: r.next() });
  }
  return out;
}
