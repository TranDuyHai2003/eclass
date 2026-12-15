/**
 * Mặt đất trải tới chân trời (thuần toán, test được): vùng chơi phẳng tuyệt đối, ra ngoài thì gợn sóng, phía xa máy quay
 * dâng thành đồi. Phía gần máy quay luôn thấp để không có gì chắn tầm nhìn.
 */
import { distanceToRoad, type MapDef } from "@/lib/phao-dai/map";
import { createRng } from "@/lib/world/rng";
import type { DecorKind, Placed } from "./decor";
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

/** Bìa rừng: đất dừng ở chừng này phía sau tâm (nhìn từ máy quay), bên kia là thung lũng rồi tới tranh chân trời */
export const rimOf = (az: number) => (az > 1 ? 23 : 14.5);

/** Đổi sang toạ độ theo hướng nhìn: `far` = xa máy quay, `side` = ngang màn hình */
export const toView = (az: number, x: number, z: number) => ({ far: -(x * Math.sin(az) + z * Math.cos(az)), side: x * Math.cos(az) - z * Math.sin(az) });

export function landHeight(map: MapDef, az: number, x: number, z: number) {
  const out = roundedRectSdf(x, z, map.width / 2 + 2, map.depth / 2 + 1.4, 3);
  if (out <= 0) return 0;
  const { far, side } = toView(az, x, z);
  let h = smooth(0, 5, out) * roll(x * 2.2, z * 2.2) * 0.5 + smooth(3, 12, out) * smooth(2, 14, far) * 1.5 * roll(x, z);
  const rv = map.theme.river;
  if (rv) h *= smooth(rv.width * 0.6, rv.width * 0.6 + 5, Math.abs(x - rv.x));
  const rim = far - rimOf(az) - 1.6 * Math.sin(side * 0.21 + 1) - 0.8 * Math.sin(side * 0.53);
  return h - smooth(0, 9, rim) * 16;
}

/**
 * Vật cao `h` đứng ở (x, z) có che đường, bệ hay Pha Lê không: máy quay nhìn chéo xuống nên vật che phần đất ngay sau nó.
 */
export function blocksView(map: MapDef, az: number, el: number, x: number, z: number, h: number) {
  const reach = h / Math.tan(el);
  for (let k = 0.6; k <= reach; k += 0.5) {
    const p = { x: x - Math.sin(az) * k, z: z - Math.cos(az) * k };
    if (distanceToRoad(map, p) < 0.9) return true;
    if ([...map.pads, map.core].some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 1.1)) return true;
  }
  return false;
}

export interface Far extends Placed {
  y: number;
  kind: DecorKind;
}

/** Cây rừng phía xa (ngoài vùng chơi): mọc theo mảng, dày ở hai bên và phía sau */
export function farTrees(map: MapDef, az: number, kinds: DecorKind[], count: number): Far[] {
  const r = createRng(88 + map.id.length * 31);
  const out: Far[] = [];
  const s = Math.sin(az);
  const c = Math.cos(az);
  for (let guard = 0; out.length < count && guard < count * 30; guard++) {
    const far = -5 + r.next() * (rimOf(az) + 5);
    const side = (r.next() - 0.5) * (44 + far * 1.6);
    const x = -s * far + c * side;
    const z = -c * far - s * side;
    // phía trước và sát hai bên vùng chơi để trống
    if (far < 2 && Math.abs(side) < map.width / 2 + 3 - far * 0.4) continue;
    const gap = roundedRectSdf(x, z, map.width / 2, map.depth / 2, 2.4);
    if (gap < 1.2) continue;
    const rv = map.theme.river;
    if (rv && Math.abs(x - rv.x) < rv.width + 1.2) continue;
    // mảng rừng xen đồng trống
    const wood = Math.sin(x * 0.23 + 0.7) + Math.cos(z * 0.27 + x * 0.1);
    if (wood < -0.15 + r.next() * 0.5) continue;
    out.push({ x, z, y: landHeight(map, az, x, z) - 0.05, kind: kinds[Math.floor(r.next() * kinds.length)], rot: r.next() * 6.28, s: 1.05 + r.next() * 0.75, tone: r.next() });
  }
  return out;
}
