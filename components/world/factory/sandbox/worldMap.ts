"use client";
/**
 * Ảnh bản đồ khảo sát của thế giới sandbox: lấy mẫu bộ sinh THUẦN (cùng seed → cùng ảnh, như Worker) ở lưới thưa N × N (mỗi điểm ảnh
 * = size / N ô) — chỉ tính một lần mỗi seed (≈ 0,2 s, chia nhiều lát để không giật khung). Sương (vùng chưa khảo sát) phủ lúc vẽ.
 */
import { WorldGen, type WorldCfg } from "@/lib/world/factory/world/gen";

export const MAP_N = 256;

const SEA = [36, 87, 122];
const SHALLOW = [58, 120, 150];
const LV = [
  [226, 210, 150],
  [128, 186, 104],
  [92, 150, 82],
  [150, 146, 104],
];
const ROCK = [104, 104, 100];

const cache = new Map<string, Uint8ClampedArray>();
const jobs = new Map<string, Promise<Uint8ClampedArray>>();

export function mapKey(c: WorldCfg) {
  return `${c.seed}:${c.size}`;
}
export function cachedMap(c: WorldCfg) {
  return cache.get(mapKey(c)) ?? null;
}

/** ảnh RGBA N × N (tính dần theo hàng, nhường luồng giữa các lát) */
export function worldMap(c: WorldCfg): Promise<Uint8ClampedArray> {
  const key = mapKey(c);
  const got = cache.get(key);
  if (got) return Promise.resolve(got);
  const j = jobs.get(key);
  if (j) return j;
  const p = new Promise<Uint8ClampedArray>((res) => {
    const g = new WorldGen(c);
    g.start();
    const N = MAP_N;
    const st = c.size / N;
    const info = new Int32Array(N * N);
    let row = 0;
    const paint = () => {
      const img = new Uint8ClampedArray(N * N * 4);
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          const f = info[y * N + x];
          const lv = (f & 7) - 1;
          let col: number[];
          if (lv < 0) {
            const near = (x > 0 && info[y * N + x - 1] & 7) || (x < N - 1 && info[y * N + x + 1] & 7) || (y > 0 && info[(y - 1) * N + x] & 7) || (y < N - 1 && info[(y + 1) * N + x] & 7);
            col = near ? SHALLOW : SEA;
          } else col = f & 8 ? ROCK : LV[lv];
          // dải cấm khoan: sẫm hơn
          const dim = lv >= 0 && f & 16 ? 0.78 : 1;
          const k = (y * N + x) * 4;
          img[k] = col[0] * dim;
          img[k + 1] = col[1] * dim;
          img[k + 2] = col[2] * dim;
          img[k + 3] = 255;
        }
      return img;
    };
    const step = () => {
      const end = Math.min(N, row + 32);
      for (; row < end; row++) for (let i = 0; i < N; i++) info[row * N + i] = g.baseInfo(Math.floor(i * st + st / 2), Math.floor(row * st + st / 2));
      if (row < N) setTimeout(step, 0);
      else {
        const img = paint();
        cache.set(key, img);
        jobs.delete(key);
        res(img);
      }
    };
    step();
  });
  jobs.set(key, p);
  return p;
}
