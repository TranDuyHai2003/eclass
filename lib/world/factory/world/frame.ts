/**
 * Khung mô phỏng của sandbox: lõi (sim.ts) dùng lưới ĐẶC W × H, nên sandbox chạy một "vùng xây" chữ nhật (bội chunk 32) đặt trong
 * thế giới 2 048² — địa hình trong khung dựng từ seed, ngoài khung chỉ là hàm của seed (không cấp phát, không lưu).
 * Mở rộng vùng xây = DỜI KHUNG (dịch + đổi kích thước) bằng ảnh chụp lõi: mọi chỉ số ô (món trên băng, đầu kia của cặp vượt, con trỏ
 * gộp) được đổi sang khung mới; thứ tự hàng-cột giữ nguyên khi dịch → thứ tự xử lý đoạn / cột điện không đổi (mô phỏng tịnh tiến bất
 * biến — test kiểm bằng tổng bến). Địa hình KHÔNG lưu trong ảnh chụp: tải lại = sinh lại từ seed.
 */
import { KIND, isPairKind } from "../defs";
import { ENT_FIELDS_V2, FactorySim, type Snapshot } from "../sim";
import type { TerrainSource } from "../paged";
import type { WorldGen } from "./gen";

export interface Frame {
  x0: number;
  y0: number;
  W: number;
  H: number;
}

/**
 * Khung lớn hơn ngưỡng này dùng lõi LƯỚI THEO TRANG (paged.ts — B2): bộ nhớ lõi theo vùng đã xây, khung tới cả thế giới (4 096²);
 * khung nhỏ giữ lưới đặc (≤ 8 MB lõi, như A2). Hai lưới cho cùng luật / cùng băm phần công trình (tests/world/factoryPaged.test.ts).
 */
export const DENSE_FRAME_MAX = 384;
export const framePaged = (f: Frame) => f.W > DENSE_FRAME_MAX || f.H > DENSE_FRAME_MAX;

/**
 * Nguồn địa hình của khung cho lõi theo trang (hàm thuần của seed + toạ độ). Lấy khối có lề 1 ô (cắt theo khung) rồi chép phần trong:
 * `gen.fill` gỡ bit dốc ở mép KHỐI — có lề thì chỉ mép KHUNG bị gỡ, đúng như lưới đặc của cả khung.
 */
export function frameTerrain(gen: WorldGen, f: Frame): TerrainSource {
  return (x0, y0, w, h, out) => {
    const bx0 = Math.max(0, x0 - 1);
    const by0 = Math.max(0, y0 - 1);
    const bw = Math.min(f.W, x0 + w + 1) - bx0;
    const bh = Math.min(f.H, y0 + h + 1) - by0;
    const n = bw * bh;
    const t = { land: new Uint8Array(n), height: new Uint8Array(n), tflags: new Uint8Array(n), ramp: new Uint8Array(n) };
    gen.fill(f.x0 + bx0, f.y0 + by0, bw, bh, t);
    for (let j = 0; j < h; j++) {
      const s = (y0 + j - by0) * bw + (x0 - bx0);
      const d = j * w;
      out.land.set(t.land.subarray(s, s + w), d);
      out.height.set(t.height.subarray(s, s + w), d);
      out.tflags.set(t.tflags.subarray(s, s + w), d);
      out.ramp.set(t.ramp.subarray(s, s + w), d);
    }
  };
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
  // lõi theo trang: sổ sửa địa hình theo ô logic → đổi sang khung mới (ô rơi ra ngoài bỏ)
  let paged = s.paged;
  if (paged) {
    const terr: number[] = [];
    for (let i = 0; i + 1 < paged.terr.length; i += 2) {
      const n = cell(paged.terr[i]);
      if (n >= 0) terr.push(n, paged.terr[i + 1]);
    }
    paged = { bits: paged.bits, terr };
  }
  return { ...s, W: b.W, H: b.H, ents, items, rr, land: [], height: [], tflags: [], ramp: [], ...(paged ? { paged } : {}) };
}

/** dựng mô phỏng từ ảnh chụp đã bỏ địa hình + khung */
export function simFromFrame(snap: Snapshot, gen: WorldGen, f: Frame): FactorySim {
  const s = { ...snap, W: f.W, H: f.H };
  // khung lớn: lõi theo trang, địa hình từ nguồn (ảnh chụp không mang mảng W × H)
  if (framePaged(f)) return FactorySim.fromSnapshot({ ...s, land: [], height: [], tflags: [], ramp: [] }, { paged: { bits: s.paged?.bits, terrain: frameTerrain(gen, f) } });
  delete s.paged;
  terrainInto(s, gen, f);
  return FactorySim.fromSnapshot(s);
}

/** mô phỏng TRỐNG của khung: địa hình từ seed, lịch "cạn", lưới điện bật (bộ luật 2) */
export function emptyFrameSim(gen: WorldGen, f: Frame): FactorySim {
  if (framePaged(f)) {
    const p = new FactorySim(f.W, f.H, { ruleset: 2, gridPower: true, paged: { terrain: frameTerrain(gen, f) } });
    p.topoDirty = p.topoFull = true;
    p.powDirty = true;
    p.setSchedules(SANDBOX_SCHEDS);
    return p;
  }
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
