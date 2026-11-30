/**
 * Khung mô phỏng của sandbox: lõi (sim.ts) dùng lưới ĐẶC W × H, nên sandbox chạy một "vùng xây" chữ nhật (bội chunk 32) đặt trong
 * thế giới 2 048² — địa hình trong khung dựng từ seed, ngoài khung chỉ là hàm của seed (không cấp phát, không lưu).
 * Mở rộng vùng xây = DỜI KHUNG (dịch + đổi kích thước) bằng ảnh chụp lõi: mọi chỉ số ô (món trên băng, đầu kia của cặp vượt, con trỏ
 * gộp) được đổi sang khung mới; thứ tự hàng-cột giữ nguyên khi dịch → thứ tự xử lý đoạn / cột điện không đổi (mô phỏng tịnh tiến bất
 * biến — test kiểm bằng tổng bến). Địa hình KHÔNG lưu trong ảnh chụp: tải lại = sinh lại từ seed.
 */
import { KIND, isPairKind } from "../defs";
import { ENT_FIELDS_V2, FactorySim, type Snapshot } from "../sim";
import type { WorldGen } from "./gen";

export interface Frame {
  x0: number;
  y0: number;
  W: number;
  H: number;
}

/** lịch "cạn": không có pha nào → nguồn mang p2 = DRY_SCHED không bao giờ phát (mỏ cạn) */
export const DRY_SCHED = 1;
export const SANDBOX_SCHEDS = [{ period: 1, phases: [] as number[] }];

/** điền địa hình của khung vào ảnh chụp (mảng thường — đúng như FactorySim.snapshot) */
export function terrainInto(snap: Snapshot, gen: WorldGen, f: Frame) {
  const N = f.W * f.H;
  const land = new Uint8Array(N);
  const height = new Uint8Array(N);
  const tflags = new Uint8Array(N);
  const ramp = new Uint8Array(N);
  gen.fill(f.x0, f.y0, f.W, f.H, { land, height, tflags, ramp });
  snap.land = Array.from(land);
  snap.height = Array.from(height);
  snap.tflags = Array.from(tflags);
  snap.ramp = Array.from(ramp);
}

/** ảnh chụp bỏ địa hình (lưu: địa hình sinh lại từ seed) */
export function stripTerrain(snap: Snapshot): Snapshot {
  return { ...snap, land: [], height: [], tflags: [], ramp: [] };
}

/**
 * Đổi ảnh chụp từ khung `a` sang khung `b` (b phải chứa mọi công trình của a). Không đụng địa hình (gọi terrainInto sau).
 * Trả null nếu có công trình rơi ra ngoài khung mới.
 */
export function reframeSnapshot(s: Snapshot, a: Frame, b: Frame): Snapshot | null {
  const dx = a.x0 - b.x0;
  const dy = a.y0 - b.y0;
  const cell = (c: number) => {
    const x = (c % a.W) + dx;
    const y = Math.floor(c / a.W) + dy;
    return x < 0 || y < 0 || x >= b.W || y >= b.H ? -1 : y * b.W + x;
  };
  const F = ENT_FIELDS_V2;
  const ents = s.ents.slice();
  for (let i = 0; i < ents.length; i += F) {
    const kind = ents[i + 1];
    const x = ents[i + 3] + dx;
    const y = ents[i + 4] + dy;
    if (x < 0 || y < 0 || x >= b.W || y >= b.H) return null;
    ents[i + 3] = x;
    ents[i + 4] = y;
    // cặp hầm / cầu: p1 = ô đầu kia
    if (isPairKind(kind)) {
      const c = cell(ents[i + 6]);
      if (c < 0) return null;
      ents[i + 6] = c;
    }
  }
  const items = s.items.slice();
  for (let i = 0; i < items.length; i += 4) {
    // ô neo có thể mã hoá âm (−c − 1, ô trong dải ngầm của cặp vượt) — giữ nguyên cách mã hoá
    const raw = items[i];
    const c = cell(raw < 0 ? -raw - 1 : raw);
    if (c < 0) return null;
    items[i] = raw < 0 ? -c - 1 : c;
  }
  const rr: [number, number][] = [];
  for (const [c, v] of s.rr) {
    const n = cell(c);
    if (n >= 0) rr.push([n, v]);
  }
  return { ...s, W: b.W, H: b.H, ents, items, rr, land: [], height: [], tflags: [], ramp: [] };
}

/** dựng mô phỏng từ ảnh chụp đã bỏ địa hình + khung */
export function simFromFrame(snap: Snapshot, gen: WorldGen, f: Frame): FactorySim {
  const s = { ...snap, W: f.W, H: f.H };
  terrainInto(s, gen, f);
  return FactorySim.fromSnapshot(s);
}

/** mô phỏng TRỐNG của khung: địa hình từ seed, lịch "cạn", lưới điện bật (bộ luật 2) */
export function emptyFrameSim(gen: WorldGen, f: Frame): FactorySim {
  const sim = new FactorySim(f.W, f.H, { ruleset: 2, gridPower: true });
  gen.fill(f.x0, f.y0, f.W, f.H, sim);
  sim.computeEdges();
  sim.topoDirty = sim.topoFull = true;
  sim.powDirty = true;
  sim.setSchedules(SANDBOX_SCHEDS);
  return sim;
}

/** số chunk 32 × 32 có công trình (đã "chạm") — báo cáo / lưu */
export function touchedChunks(sim: FactorySim, f: Frame): number[] {
  const set = new Set<number>();
  for (let e = 0; e < sim.maxId; e++) {
    if (!sim.kind[e] || sim.kind[e] === KIND.EMPTY) continue;
    const x = f.x0 + sim.ex[e];
    const y = f.y0 + sim.ey[e];
    set.add(Math.floor(y / 32) * 65536 + Math.floor(x / 32));
  }
  return [...set].sort((u, v) => u - v);
}
