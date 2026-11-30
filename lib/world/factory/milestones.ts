/**
 * Sản lượng tổng + cột mốc (Lượt Vui — docs/ai-reviews/factory-map/PLAN.md "Lượt Vui — cảm giác chơi + VFX").
 * Thuần, không DOM: đếm món đã GIAO TỚI BẾN trong lúc chơi (mọi màn + thế giới mở), cột mốc tăng dần theo cấp số để luôn có
 * "mốc kế tiếp" trong tầm với — không cờ bạc, không ngẫu nhiên, không tiền thật; chỉ là sổ thành tích của xưởng.
 * Không đụng luật chấm / fixture vàng: không đọc / ghi gì của lõi mô phỏng.
 */

export interface Milestone {
  /** số món cần giao */
  at: number;
  /** tên mốc (danh hiệu của xưởng) */
  vi: string;
  en: string;
  /** bậc ăn mừng: 0 nhỏ (vòng sáng), 1 vừa (pháo sáng), 2 lớn (pháo sáng + nhạc) */
  tier: 0 | 1 | 2;
}

export const MILESTONES: readonly Milestone[] = [
  { at: 1, vi: "Xưởng mở hàng", en: "First delivery", tier: 1 },
  { at: 10, vi: "Xưởng lên đèn", en: "Workshop warming up", tier: 0 },
  { at: 50, vi: "Dây chuyền vào guồng", en: "Line in rhythm", tier: 0 },
  { at: 100, vi: "Trăm kiện về bến", en: "A hundred delivered", tier: 1 },
  { at: 250, vi: "Bến thức cùng xưởng", en: "Restless docks", tier: 0 },
  { at: 500, vi: "Xưởng nổi danh", en: "Known workshop", tier: 1 },
  { at: 1000, vi: "Nghìn kiện xuôi dòng", en: "A thousand, smooth", tier: 2 },
  { at: 2500, vi: "Mạch Nguồn dậy sóng", en: "Flowing source", tier: 1 },
  { at: 5000, vi: "Trụ cột Bến Bình Lưu", en: "Great port", tier: 2 },
  { at: 10000, vi: "Vạn kiện nối đuôi", en: "Ten thousand", tier: 2 },
  { at: 25000, vi: "Nhịp cầu liên đảo", en: "Islands in one beat", tier: 2 },
  { at: 50000, vi: "Đại xưởng quần đảo", en: "Workshop of the archipelago", tier: 2 },
  { at: 100000, vi: "Kỳ tích Mạch Nguồn", en: "Legend of the Source", tier: 2 },
];

/** các mốc vượt qua khi tổng đi từ `prev` lên `next` (theo thứ tự tăng) */
export function crossed(prev: number, next: number): Milestone[] {
  if (!(next > prev)) return [];
  return MILESTONES.filter((m) => m.at > prev && m.at <= next);
}

/** mốc kế tiếp (null = đã qua mọi mốc) */
export function nextMilestone(total: number): Milestone | null {
  return MILESTONES.find((m) => m.at > total) ?? null;
}

/** tiến độ tới mốc kế tiếp trong khoảng [mốc trước, mốc sau] ∈ [0, 1] */
export function milestoneProgress(total: number): number {
  const nx = nextMilestone(total);
  if (!nx) return 1;
  const i = MILESTONES.indexOf(nx);
  const lo = i > 0 ? MILESTONES[i - 1].at : 0;
  return Math.max(0, Math.min(1, (total - lo) / (nx.at - lo)));
}

/**
 * Cộng món giao từ bộ đếm của từng bến (bộ đếm lõi `crafts` của bến, có thể về 0 khi chạy lại / nạp màn).
 * `last` giữ số đã thấy theo id bến. Giảm (chạy lại) → coi như mốc mới, không trừ. Nhảy quá lớn trong một khung (tua nhanh ×40 khi
 * chấm) KHÔNG tính — chỉ đếm hàng giao trong lúc chơi ở tốc độ thường (`fast` = true thì chỉ cập nhật mốc đã thấy).
 */
export function sinkDeltas(last: Map<number, number>, ids: ArrayLike<number>, counts: ArrayLike<number>, fast: boolean): number {
  let add = 0;
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const c = counts[i];
    const p = last.get(id);
    last.set(id, c);
    if (p === undefined || fast || c <= p) continue;
    add += c - p;
  }
  return add;
}

/** công cụ mới lần đầu gặp (giữ thứ tự của màn) */
export function newTools(seen: ReadonlySet<string>, tools: readonly string[]): string[] {
  return tools.filter((t) => !seen.has(t));
}
