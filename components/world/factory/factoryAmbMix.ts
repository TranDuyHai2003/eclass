/**
 * Trộn âm nền nhà máy + luật sự kiện âm (lượt "Sống động") — THUẦN (không WebAudio, test được). factoryAudio.ts / FactorySound.tsx
 * đọc kết quả để đặt gain từng lớp.
 *
 * Lớp nền: biển (ầm thấp + sóng vỗ theo nhịp thở), gió (có cơn), tiếng máy (ù trầm + nhịp đập theo MẬT ĐỘ máy đang chạy, bão hoà
 * — 30 máy không to gấp 30 lần), lạch cạch băng (theo số ô băng đang có hàng chạy), chim biển (ban ngày, thưa), chuông phao (thưa).
 * Mọi lớp có trần (AMB_CAP) + lọc thông thấp → không chói; đêm gió dịu, không chim; cinematic hạ nền; tạm dừng → máy / băng lặng.
 */
export interface AmbIn {
  /** số máy / nguồn đang chạy (trạng thái WORK) */
  working: number;
  /** số ô băng thuộc đoạn đang có hàng chạy */
  beltsMoving: number;
  /** mô phỏng đang chạy (tốc độ > 0, có khung mới) */
  running: boolean;
  /** tốc độ mô phỏng (1, 2, 4…) */
  speed: number;
  /** đêm 0…1 */
  night: number;
  /** khoảng cách máy quay (m) */
  dist: number;
  /** cinematic đạt màn đang chạy */
  cine: boolean;
}
export interface AmbOut {
  sea: number;
  surf: number;
  wind: number;
  hum: number;
  /** tần số cắt lọc thông thấp tiếng máy (Hz) — đông máy thì "dày" hơn */
  humLp: number;
  /** nhịp đập tiếng máy (Hz) theo tốc độ mô phỏng (≤ 8) */
  humRate: number;
  belt: number;
  /** nhịp lạch cạch băng (Hz) */
  beltRate: number;
  /** khoảng giữa hai tiếng chim (s), 0 = không */
  gullEvery: number;
  /** khoảng giữa hai tiếng chuông phao (s) */
  buoyEvery: number;
}
/** trần gain của một lớp (trước âm lượng "Tiếng nền" và bus Hiệu ứng) */
export const AMB_CAP = 0.12;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const sstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export function ambMix(i: AmbIn): AmbOut {
  const far = sstep(8, 40, i.dist);
  const n = clamp01(i.night);
  const run = i.running ? 1 : 0;
  const sp = Math.max(0, Math.min(i.speed, 4));
  // mật độ máy bão hoà: 1 − e^(−k/6) (6 máy ≈ 63 %, 18 máy ≈ 95 %)
  const dens = 1 - Math.exp(-Math.max(0, i.working) / 6);
  const beltK = 1 - Math.exp(-Math.max(0, i.beltsMoving) / 25);
  const cine = i.cine ? 0.5 : 1;
  const cap = (x: number) => Math.min(AMB_CAP, Math.max(0, x));
  return {
    sea: cap((0.055 + 0.035 * far) * cine),
    surf: cap((0.02 + 0.02 * far) * cine),
    wind: cap((0.03 - 0.012 * n) * (0.7 + 0.3 * far) * cine),
    // gần thì nghe máy rõ hơn, xa thì biển lấn
    hum: cap(0.05 * dens * run * (1 - 0.45 * far) * cine),
    humLp: 170 + 430 * dens,
    humRate: Math.min(8, 1.6 + 1.4 * Math.max(1, sp)),
    belt: cap(0.03 * beltK * run * (1 - 0.5 * far) * cine),
    beltRate: Math.min(12, 5 * Math.max(1, sp)),
    gullEvery: n > 0.5 ? 0 : 16 + 10 * n,
    buoyEvery: 22,
  };
}

/** đường cong âm lượng thanh trượt (0…1 → gain): bình phương như bus Nhạc / Hiệu ứng của lõi */
export const volGain = (v: number) => clamp01(v) * clamp01(v);

/**
 * Kẹt: chỉ kêu khi số công trình bị chặn TĂNG (chuyển sang kẹt), không kêu liên tục khi vẫn kẹt; tối thiểu `gapMs` giữa hai lần.
 * Trả {play, last} — last = mốc thời gian mới.
 */
export function jamRule(prevBlocked: number, blocked: number, now: number, last: number, gapMs = 3000): { play: boolean; last: number } {
  const play = blocked > prevBlocked && now - last >= gapMs;
  return { play, last: play ? now : last };
}

/** thay đổi bố cục → sự kiện âm (đặt / gỡ / xoay), kèm loại chủ đạo; nạp màn / dán lớn (> 40) → im */
export type LayoutSnd = { place: number; remove: number; rotate: number; belts: number; kind: number };
export function layoutDiff(prev: Map<number, { kind: number; dir: number }>, now: Map<number, { kind: number; dir: number }>): LayoutSnd | null {
  let place = 0;
  let remove = 0;
  let rotate = 0;
  let belts = 0;
  let kind = -1;
  for (const [k, e] of now) {
    const p = prev.get(k);
    if (!p || p.kind !== e.kind) {
      place++;
      if (e.kind === 1) belts++;
      else kind = e.kind;
    } else if (p.dir !== e.dir) rotate++;
  }
  for (const k of prev.keys()) if (!now.has(k)) remove++;
  if (place + remove + rotate === 0 || place > 40 || remove > 40) return null;
  return { place, remove, rotate, belts, kind: kind >= 0 ? kind : place ? 1 : -1 };
}

/** nhật ký sự kiện âm (ring 200) — móc dev `__factorySfx.log()` (kiểm thử khi không nghe được thật) */
export type SndEntry = { t: number; k: string; g: number; note?: string };
export class SndLog {
  items: SndEntry[] = [];
  constructor(private cap = 200) {}
  push(e: SndEntry) {
    this.items.push(e);
    if (this.items.length > this.cap) this.items.splice(0, this.items.length - this.cap);
  }
  count(k: string) {
    return this.items.filter((e) => e.k === k).length;
  }
}
