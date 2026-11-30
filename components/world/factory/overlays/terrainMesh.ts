/**
 * Địa hình bậc của Eo Bậc Đá (và vách / ổ của Bến Bình Lưu) — dựng LƯỚI GỘP THEO CHUNK (16×16 ô), một BufferGeometry / chunk,
 * màu đỉnh (toon, không texture) → một lệnh vẽ / chunk, dựng lại đúng chunk có ô đổi.
 *
 * Hai chế độ:
 *  • `elevate: true` (sau khi FactoryScene nâng công trình theo cao độ — xem PLAN.md "Giai đoạn 1 — màn 4–12 + giao diện"): mặt trên
 *    ở (h − base) · step, vách đứng giữa hai ô khác bậc + vách mép đảo, cạnh dốc thành mặt nghiêng; ô cản (đá / vách) nhô cao.
 *  • `elevate: false` (mặc định trước tích hợp — cảnh hiện vẽ đất phẳng ở y = 0): chỉ vẽ phần KHÁC bậc nền: ô thấp hơn = phủ màu tối
 *    + gờ sơn ở mép đổi bậc, ô cao hơn / ô cản = khối nhô thật (không có công trình trên đó nên không che gì), cạnh dốc = dải sáng
 *    có mũi tên, ổ chỉ nhận tay = khung vàng, đá cấm khoan = vạch chéo. Người chơi vẫn đọc được bậc trước khi cảnh nâng công trình.
 * Toạ độ như cảnh: ô (x, y) chiếm [x − W/2, x + 1 − W/2] × [y − H/2, …].
 */
import * as THREE from "three";
import { TER } from "@/lib/world/factory/defs";

export interface TerrainSrc {
  W: number;
  H: number;
  land: Uint8Array;
  height?: Uint8Array;
  tflags?: Uint8Array;
  ramp?: Uint8Array;
}
export interface TerrainOpts {
  chunk?: number;
  /** chiều cao hiển thị một bậc (m) */
  step?: number;
  /** bậc nền (mặc định: bậc phổ biến nhất của ô xây được) */
  base?: number;
  elevate?: boolean;
  /** bảng màu đảo */
  palette?: Partial<typeof PALETTE>;
  /** (elevate) lùi vách đứng của ô ĐẤT vào trong ô (m) — kè mẫu Blender (dressPlan) phủ đúng mép, vách lưới làm nền phía sau */
  wallInset?: number;
  /** lượt 5: ô đá là VÁCH ĐÁ tự nhiên (Vịnh Thuỷ Lộ) — đỉnh basalt lục giác, không vạch "cấm xây" / dải LED (mã SPEC.CLIFF) */
  cliff?: boolean;
}
/** mã bề mặt (thuộc tính aSpec — factoryLook.floorMaterial tô theo mã) */
export const SPEC = { FLOOR: 0, ROCK: 1, PAINT: 2, RAMP: 3, CLIFF: 4 } as const;
export const PALETTE = {
  /** mặt đất theo bậc (thấp → cao) */
  tops: ["#9fb38a", "#a9b6a2", "#b8bfb4", "#c9ccc4"],
  low: "#86a079",
  wall: "#414957",
  ledge: "#e9b85d",
  rock: "#84929e",
  rockTop: "#abb5b6",
  slot: "#e9b85d",
  noBore: "#7b5e57",
  ramp: "#f4e3b5",
};

/**
 * bậc nền = bậc THẤP NHẤT của ô xây được (Giai đoạn 1 — cảnh quan): mọi mặt đất ≥ 0, không chìm dưới mặt biển (−0,32). Trước đây là
 * bậc phổ biến nhất → bãi thấp (màn 8) / bờ thấp (màn 9) nằm ở −0,65, bị mặt biển phủ kín.
 */
export function terrainBase(src: TerrainSrc): number {
  const h = src.height;
  if (!h) return 0;
  let m = 255;
  for (let c = 0; c < src.W * src.H; c++) if (src.land[c]) m = Math.min(m, h[c]);
  return m === 255 ? 0 : m;
}

/** bậc phổ biến nhất (cách tính cũ — chỉ dùng cho móc dev so sánh trước / sau của cảnh quan) */
export function terrainBaseCommon(src: TerrainSrc): number {
  const h = src.height;
  if (!h) return 0;
  const cnt = new Map<number, number>();
  for (let c = 0; c < src.W * src.H; c++) if (src.land[c]) cnt.set(h[c], (cnt.get(h[c]) ?? 0) + 1);
  let best = 0;
  let bn = -1;
  for (const [k, n] of cnt) if (n > bn || (n === bn && k < best)) [best, bn] = [k, n];
  return best;
}

/** có cần vẽ địa hình không (bản đồ phẳng không cờ → bỏ qua, không tốn lệnh vẽ) */
export function terrainNeeded(src: TerrainSrc): boolean {
  const { height, tflags, ramp } = src;
  const N = src.W * src.H;
  const base = terrainBase(src);
  for (let c = 0; c < N; c++) {
    if (height && height[c] !== base && (src.land[c] || !(tflags && tflags[c] & TER.WATER))) return true;
    if (tflags && tflags[c] & (TER.SLOT | TER.NOBORE)) return true;
    if (ramp && ramp[c]) return true;
    if (!src.land[c] && !(tflags && tflags[c] & TER.WATER) && !!tflags) return true;
  }
  return false;
}

class Buf {
  pos: number[] = [];
  col: number[] = [];
  nor: number[] = [];
  /** 1 = giữ màu đỉnh (dấu ổ / cấm khoan / dốc, đá, vách); 0 = mặt sàn thường (vật liệu sàn của cảnh tự tô tấm sàn) */
  spec: number[] = [];
  quad(a: number[], b: number[], c: number[], d: number[], col: THREE.Color, spec = 1) {
    // a b c d theo chiều kim đồng hồ nhìn từ phía pháp tuyến
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = d[0] - a[0];
    const vy = d[1] - a[1];
    const vz = d[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    for (const p of [a, b, c, a, c, d]) {
      this.pos.push(p[0], p[1], p[2]);
      this.nor.push(nx, ny, nz);
      this.col.push(col.r, col.g, col.b);
      this.spec.push(spec);
    }
  }
  geo(): THREE.BufferGeometry | null {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute("aSpec", new THREE.Float32BufferAttribute(this.spec, 1));
    g.computeBoundingSphere();
    return g;
  }
}

/** quad nằm ngang [x0,x1]×[z0,z1] ở cao y, pháp tuyến lên */
function top(b: Buf, x0: number, z0: number, x1: number, z1: number, y: number, c: THREE.Color, spec = 1) {
  b.quad([x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0], c, spec);
}

/**
 * Dựng lưới địa hình theo chunk. Trả mảng { key, geo } (geo = null → chunk rỗng). `only` = tập khoá chunk cần dựng lại
 * (sau khi đổi địa hình một vùng); bỏ trống = dựng hết.
 */
export function buildTerrainChunks(src: TerrainSrc, o: TerrainOpts = {}, only?: Set<number>): { key: number; cx: number; cy: number; geo: THREE.BufferGeometry | null }[] {
  const CH = o.chunk ?? 16;
  const step = o.step ?? 0.65;
  const base = o.base ?? terrainBase(src);
  const pal = { ...PALETTE, ...(o.palette ?? {}) };
  const { W, H, land } = src;
  const hgt = src.height ?? new Uint8Array(W * H);
  const fl = src.tflags ?? new Uint8Array(W * H);
  const rp = src.ramp ?? new Uint8Array(W * H);
  const ox = -W / 2;
  const oz = -H / 2;
  const col = (s: string) => new THREE.Color(s);
  const C = {
    tops: pal.tops.map(col),
    low: col(pal.low),
    wall: col(pal.wall),
    ledge: col(pal.ledge),
    rock: col(pal.rock),
    rockTop: col(pal.rockTop),
    slot: col(pal.slot),
    noBore: col(pal.noBore),
    ramp: col(pal.ramp),
  };
  const isWater = (c: number) => !land[c] && !!(fl[c] & TER.WATER);
  const isRock = (c: number) => !land[c] && !(fl[c] & TER.WATER);
  const out: { key: number; cx: number; cy: number; geo: THREE.BufferGeometry | null }[] = [];
  const ncx = Math.ceil(W / CH);
  const ncy = Math.ceil(H / CH);
  const DXs = [1, 0, -1, 0];
  const DYs = [0, 1, 0, -1];
  for (let cy = 0; cy < ncy; cy++)
    for (let cx = 0; cx < ncx; cx++) {
      const key = cy * ncx + cx;
      if (only && !only.has(key)) continue;
      const b = new Buf();
      for (let y = cy * CH; y < Math.min(H, (cy + 1) * CH); y++)
        for (let x = cx * CH; x < Math.min(W, (cx + 1) * CH); x++) {
          const c = y * W + x;
          if (isWater(c)) continue;
          const h = hgt[c];
          const x0 = ox + x;
          const z0 = oz + y;
          const rock = isRock(c);
          // cao độ hiển thị của mặt trên
          let yTop: number;
          if (o.elevate) yTop = (h - base) * step + (rock ? 0.45 : 0);
          else if (rock) yTop = Math.max(0, (h - base) * step) + 0.45;
          else if (h > base) yTop = (h - base) * step;
          else yTop = 0.012; // phủ màu trên mặt đất phẳng của cảnh
          const draw = o.elevate || rock || h !== base || fl[c] & (TER.SLOT | TER.NOBORE) || rp[c];
          if (!draw) continue;
          let tc = rock ? C.rockTop : h < base && !o.elevate ? C.low : C.tops[Math.min(C.tops.length - 1, Math.max(0, h))];
          if (fl[c] & TER.NOBORE) tc = tc.clone().lerp(C.noBore, 0.55);
          top(b, x0, z0, x0 + 1, z0 + 1, yTop, tc, rock ? (o.cliff ? SPEC.CLIFF : SPEC.ROCK) : fl[c] & TER.NOBORE || !o.elevate ? SPEC.PAINT : SPEC.FLOOR);
          // vạch chéo cấm khoan
          if (fl[c] & TER.NOBORE) {
            const yy = yTop + 0.004;
            b.quad([x0 + 0.05, yy, z0 + 0.95], [x0 + 0.25, yy, z0 + 0.95], [x0 + 0.95, yy, z0 + 0.25], [x0 + 0.95, yy, z0 + 0.05], C.noBore, SPEC.PAINT);
          }
          // ổ chỉ nhận tay: khung vàng
          if (fl[c] & TER.SLOT) {
            const t = 0.12;
            const yy = yTop + 0.01;
            top(b, x0, z0, x0 + 1, z0 + t, yy, C.slot, SPEC.PAINT);
            top(b, x0, z0 + 1 - t, x0 + 1, z0 + 1, yy, C.slot, SPEC.PAINT);
            top(b, x0, z0, x0 + t, z0 + 1, yy, C.slot, SPEC.PAINT);
            top(b, x0 + 1 - t, z0, x0 + 1, z0 + 1, yy, C.slot, SPEC.PAINT);
          }
          // cạnh: vách đứng / gờ sơn / dốc
          for (let d = 0; d < 4; d++) {
            const nx = x + DXs[d];
            const ny = y + DYs[d];
            const inside = nx >= 0 && ny >= 0 && nx < W && ny < H;
            const n = inside ? ny * W + nx : -1;
            // đỉnh ô kề (hiển thị)
            let yN = -0.7;
            if (n >= 0 && !isWater(n)) {
              const hn = hgt[n];
              const rn = isRock(n);
              if (o.elevate) yN = (hn - base) * step + (rn ? 0.45 : 0);
              else if (rn) yN = Math.max(0, (hn - base) * step) + 0.45;
              else if (hn > base) yN = (hn - base) * step;
              else yN = 0;
            } else if (!o.elevate) yN = 0;
            const ramp = (rp[c] >> d) & 1;
            // cạnh của ô theo hướng d: hai đỉnh (p, q) theo thứ tự để pháp tuyến hướng ra ngoài
            const ex = [
              [x0 + 1, z0, x0 + 1, z0 + 1],
              [x0 + 1, z0 + 1, x0, z0 + 1],
              [x0, z0 + 1, x0, z0],
              [x0, z0, x0 + 1, z0],
            ][d];
            const yBase = !o.elevate && h < base && !rock ? 0.012 : yTop;
            if (ramp && n >= 0) {
              // dải sáng + mũi tên ở mép dốc (cả hai chế độ)
              const yy = Math.max(yBase, 0.012) + 0.012;
              const w = 0.22;
              const [ax, az, bx, bz] = ex;
              const ix = -DXs[d] * w;
              const iz = -DYs[d] * w;
              b.quad([ax, yy, az], [bx, yy, bz], [bx + ix, yy, bz + iz], [ax + ix, yy, az + iz], C.ramp, SPEC.RAMP);
              // bậc thật: nêm dốc chìa sang ô thấp RAMP_RUN ô (khớp factoryLook.pointElev — món trượt theo nêm)
              if (o.elevate && yN < yTop - 1e-3) {
                const run = 0.6;
                const sx = DXs[d] * run;
                const sz = DYs[d] * run;
                const pa = [ax, yTop, az];
                const pb = [bx, yTop, bz];
                const pc = [bx + sx, yN, bz + sz];
                const pd = [ax + sx, yN, az + sz];
                b.quad(pa, pb, pc, pd, C.ramp.clone().multiplyScalar(0.82), SPEC.RAMP);
                // hai má tam giác (cả hai chiều quấn — vật liệu sàn một mặt)
                for (const [p0, p1] of [
                  [pa, pd],
                  [pb, pc],
                ]) {
                  const pl = [p0[0], yN, p0[2]];
                  b.quad(p0, pl, p1, p1, C.wall);
                  b.quad(p0, p1, pl, pl, C.wall);
                }
              }
              continue;
            }
            if (o.elevate || rock || h > base) {
              // ô đất (elevate): vách lùi vào trong wallInset — kè mẫu phủ mép; ô đá giữ vách ở mép
              const k = o.elevate && !rock ? (o.wallInset ?? 0) : 0;
              const ix = -DXs[d] * k;
              const iz = -DYs[d] * k;
              if (yN < yTop - 1e-3) b.quad([ex[0] + ix, yTop, ex[1] + iz], [ex[2] + ix, yTop, ex[3] + iz], [ex[2] + ix, yN, ex[3] + iz], [ex[0] + ix, yN, ex[1] + iz], rock ? C.rock : C.wall);
            } else if (h < base && n >= 0 && hgt[n] > h && !isWater(n)) {
              // ô thấp cạnh ô cao (chế độ phẳng): gờ sơn mỏng nằm trong ô thấp
              const w = 0.1;
              const [ax, az, bx, bz] = ex;
              const ix = -DXs[d] * w;
              const iz = -DYs[d] * w;
              b.quad([ax, 0.03, az], [bx, 0.03, bz], [bx + ix, 0.03, bz + iz], [ax + ix, 0.03, az + iz], C.ledge);
            }
          }
        }
      out.push({ key, cx, cy, geo: b.geo() });
    }
  return out;
}

/** toon 3 nấc dùng chung cho địa hình / công trình dự phòng */
let grad: THREE.DataTexture | null = null;
export function toonGradient() {
  if (grad) return grad;
  grad = new THREE.DataTexture(new Uint8Array([90, 90, 90, 255, 170, 170, 170, 255, 255, 255, 255, 255]), 3, 1, THREE.RGBAFormat);
  grad.minFilter = grad.magFilter = THREE.NearestFilter;
  grad.needsUpdate = true;
  return grad;
}
export function terrainMaterial() {
  return new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient(), side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
}
