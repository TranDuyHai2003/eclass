import { test } from "node:test";
import assert from "node:assert/strict";
import { bookStep, clampPage, columnPages, dotWindow, gridFit, pageCountOf, pageOfIndex, pageSlice } from "@/lib/world/uiFit";

// Giao diện "không cuộn" (components/world/ui/Paged.tsx): mọi bảng chia trang thay vì cuộn

test("uiFit: lưới vừa khung điện thoại ngang / dọc / laptop", () => {
  // điện thoại ngang: thân bảng ~820×300, ô ≥ 78 px, tỉ lệ 0,8
  const land = gridFit(820, 300, { min: 78, gap: 8, aspect: 0.8 });
  assert.ok(land.cols >= 8, "đủ cột");
  assert.ok(land.rows * land.cellH + (land.rows - 1) * 8 <= 300 + 0.5, "các hàng không vượt chiều cao (không cuộn)");
  assert.ok(land.cols * land.cellW + (land.cols - 1) * 8 <= 820 + 0.5, "các cột không vượt bề rộng");
  // màn dọc hẹp
  const port = gridFit(354, 300, { min: 78, gap: 8, aspect: 0.8 });
  assert.equal(port.cols, 4);
  assert.ok(port.rows >= 1 && port.per === port.cols * port.rows);
  // giới hạn cột (thẻ không bè ra trên laptop)
  assert.equal(gridFit(1400, 500, { min: 78, maxCols: 6 }).cols, 6);
});

test("uiFit: hàng cao cố định (danh sách) và khung quá nhỏ vẫn có 1 ô", () => {
  const list = gridFit(300, 290, { min: 200, rowH: 44, gap: 6 });
  assert.equal(list.cols, 1);
  assert.equal(list.rows, 5, "5 hàng × 44 + 4 × 6 = 244 ≤ 290; 6 hàng = 294 > 290");
  const tiny = gridFit(10, 10, { min: 100, rowH: 44 });
  assert.equal(tiny.cols, 1);
  assert.equal(tiny.rows, 1);
  assert.equal(tiny.per, 1);
  const zero = gridFit(0, 0, { min: 80, aspect: 1 });
  assert.equal(zero.per, 1, "chưa đo được khung → vẫn 1 ô, không chia cho 0");
});

test("uiFit: số hàng cố định → ô giãn đầy chiều cao", () => {
  const f = gridFit(700, 300, { min: 230, gap: 10, rows: 1 });
  assert.equal(f.rows, 1);
  assert.equal(f.cols, 2, "(700 + 10) / (230 + 10) = 2,96 → 2 cột");
  assert.equal(f.cellH, 300);
  const g = gridFit(700, 300, { min: 230, gap: 10, rows: 2 });
  assert.equal(g.cellH, 145);
});

test("uiFit: chia trang, kẹp trang, trang chứa mục chọn", () => {
  assert.equal(pageCountOf(0, 10), 1);
  assert.equal(pageCountOf(45, 5), 9);
  assert.equal(pageCountOf(46, 5), 10);
  assert.equal(pageCountOf(7, 0), 7, "per = 0 coi như 1");
  assert.equal(clampPage(-3, 4), 0);
  assert.equal(clampPage(9, 4), 3);
  assert.equal(clampPage(NaN, 4), 0);
  const items = Array.from({ length: 12 }, (_, i) => i);
  assert.deepEqual(pageSlice(items, 0, 5), [0, 1, 2, 3, 4]);
  assert.deepEqual(pageSlice(items, 2, 5), [10, 11]);
  assert.deepEqual(pageSlice(items, 99, 5), [10, 11], "trang vượt → trang cuối (khung co lại)");
  assert.equal(pageOfIndex(11, 5), 2);
  assert.equal(pageOfIndex(-1, 5), 0);
});

test("uiFit: đếm trang chữ dàn cột (CSS columns)", () => {
  assert.equal(columnPages(300, 300, 32), 1, "vừa một trang");
  assert.equal(columnPages(300 * 2 + 32, 300, 32), 2);
  assert.equal(columnPages(300 * 3 + 64 + 1, 300, 32), 3, "sai số làm tròn px");
  assert.equal(columnPages(0, 0, 32), 1, "chưa đo");
});

test("uiFit: lật sách — hết trang sang chương bên cạnh (vòng tròn), lùi mở trang cuối", () => {
  assert.deepEqual(bookStep(0, 3, 0, 9, 1), { page: 1, chapter: 0 });
  assert.deepEqual(bookStep(2, 3, 0, 9, 1), { page: 0, chapter: 1 });
  assert.deepEqual(bookStep(0, 3, 4, 9, -1), { page: "last", chapter: 3 });
  assert.deepEqual(bookStep(0, 1, 0, 9, -1), { page: "last", chapter: 8 }, "chương đầu lùi → chương cuối");
  assert.deepEqual(bookStep(0, 1, 8, 9, 1), { page: 0, chapter: 0 });
});

test("uiFit: cửa sổ chấm trang gọn quanh trang hiện tại", () => {
  assert.deepEqual(dotWindow(0, 3), [0, 1, 2]);
  assert.deepEqual(dotWindow(0, 20, 7), [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(dotWindow(10, 20, 7), [7, 8, 9, 10, 11, 12, 13]);
  assert.deepEqual(dotWindow(19, 20, 7), [13, 14, 15, 16, 17, 18, 19]);
});
