/**
 * Logic thuần cho giao diện "không cuộn" kiểu game (components/world/ui/Paged.tsx): chia trang lưới ô theo kích thước khung,
 * đếm trang của chữ dàn cột (CSS columns), kẹp trang, tìm trang chứa mục đang chọn. Có test: tests/world/uiFit.test.ts.
 */

export interface GridFit {
  cols: number;
  rows: number;
  /** số ô mỗi trang */
  per: number;
  /** cỡ một ô (px) */
  cellW: number;
  cellH: number;
}

/**
 * Lưới vừa khung w×h: số cột theo bề rộng tối thiểu `min`, ô cao theo `rowH` (px cố định) hoặc theo tỉ lệ `aspect` (rộng / cao).
 * Luôn ≥ 1 cột × 1 hàng (khung quá nhỏ vẫn hiện được một ô). `maxCols` giới hạn cột trên màn rộng (ô không bè ra).
 */
export function gridFit(w: number, h: number, o: { min: number; gap?: number; rowH?: number; aspect?: number; maxCols?: number; rows?: number }): GridFit {
  const gap = o.gap ?? 8;
  const W = Math.max(0, w);
  const H = Math.max(0, h);
  let cols = Math.max(1, Math.floor((W + gap) / (o.min + gap)));
  if (o.maxCols) cols = Math.min(cols, Math.max(1, o.maxCols));
  const cellW = Math.max(1, (W - gap * (cols - 1)) / cols);
  // số hàng cố định (thẻ cao trọn khung, vd. bàn đọc) → ô giãn đầy chiều cao
  if (o.rows && o.rows > 0) {
    const rows = Math.floor(o.rows);
    return { cols, rows, per: cols * rows, cellW, cellH: Math.max(1, (H - gap * (rows - 1)) / rows) };
  }
  const cellH = o.rowH ?? cellW / (o.aspect && o.aspect > 0 ? o.aspect : 1);
  const rows = Math.max(1, Math.floor((H + gap) / (cellH + gap)));
  return { cols, rows, per: cols * rows, cellW, cellH };
}

/** số trang cho n mục, mỗi trang `per` mục (≥ 1 trang) */
export function pageCountOf(n: number, per: number): number {
  return Math.max(1, Math.ceil(Math.max(0, n) / Math.max(1, per)));
}

export function clampPage(p: number, pages: number): number {
  if (!Number.isFinite(p)) return 0;
  return Math.min(Math.max(0, Math.floor(p)), Math.max(0, pages - 1));
}

/** các mục của trang p */
export function pageSlice<T>(items: readonly T[], page: number, per: number): T[] {
  const n = Math.max(1, per);
  const p = clampPage(page, pageCountOf(items.length, n));
  return items.slice(p * n, p * n + n);
}

/** trang chứa mục thứ i (−1 → trang 0) */
export function pageOfIndex(i: number, per: number): number {
  return i < 0 ? 0 : Math.floor(i / Math.max(1, per));
}

/**
 * Số trang của chữ dàn cột: khối rộng `w` dàn thành các cột rộng `w` cách nhau `gap` → tổng bề rộng cuộn `scrollW`.
 * (scrollW + gap) / (w + gap) làm tròn — chịu sai số làm tròn px của trình duyệt.
 */
export function columnPages(scrollW: number, w: number, gap: number): number {
  if (w <= 0) return 1;
  return Math.max(1, Math.round((scrollW + gap) / (w + gap)));
}

/**
 * Bước kế tiếp khi bấm ‹ / › trong sách nhiều chương: hết trang trong chương thì sang chương bên cạnh (vòng tròn),
 * trang đích = đầu chương khi đi tới, cuối chương ("last") khi lùi.
 */
export function bookStep(page: number, pages: number, chapter: number, chapters: number, dir: 1 | -1): { page: number | "last"; chapter: number } {
  const p = page + dir;
  if (p >= 0 && p < pages) return { page: p, chapter };
  const c = (chapter + dir + chapters) % Math.max(1, chapters);
  return { page: dir > 0 ? 0 : "last", chapter: c };
}

/** cửa sổ chấm trang: tối đa `max` chấm quanh trang hiện tại (sách dài vẫn gọn) */
export function dotWindow(page: number, pages: number, max = 7): number[] {
  const n = Math.max(1, pages);
  if (n <= max) return Array.from({ length: n }, (_, i) => i);
  const half = Math.floor(max / 2);
  const start = Math.min(Math.max(0, page - half), n - max);
  return Array.from({ length: max }, (_, i) => start + i);
}
