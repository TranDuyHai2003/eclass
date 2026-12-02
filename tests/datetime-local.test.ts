/**
 * 01/12/2026: mỗi lần thầy mở đề rồi Lưu, hạn chung tụt 7 tiếng (toISOString hiện giờ UTC, lưu lại hiểu là giờ VN).
 */
process.env.TZ = "Asia/Ho_Chi_Minh";
import { test } from "node:test";
import assert from "node:assert/strict";
import { fromLocalInput, toLocalInput } from "@/lib/datetime-local";

test("hạn 23:59 giờ VN hiện đúng 23:59 và mở / lưu 5 lần vẫn giữ nguyên (không tụt 7 tiếng mỗi lần)", () => {
  const due = new Date("2026-11-29T23:59:00+07:00");
  assert.equal(toLocalInput(due), "2026-11-29T23:59");
  let saved = due;
  for (let i = 0; i < 5; i++) saved = fromLocalInput(toLocalInput(saved))!; // trình soạn đề: hiện → bấm Lưu
  assert.equal(saved.getTime(), due.getTime());
  // cách cũ: 4 lần lưu → 28/11 19:59 (đúng hạn thấy trên đề bài 1.2)
  let old = due;
  for (let i = 0; i < 4; i++) old = new Date(old.toISOString().slice(0, 16));
  assert.equal(toLocalInput(old), "2026-11-28T19:59");
});

test("rỗng / sai → chuỗi rỗng", () => {
  assert.equal(toLocalInput(null), "");
  assert.equal(toLocalInput("abc"), "");
});

test("nhãn hạn nộp theo ngày lịch VN: 20:00 thứ Hai, hạn 19:00 thứ Ba là 'ngày mai', không phải 'hôm nay'", async () => {
  const { dueLabel } = await import("@/lib/due-label");
  const now = new Date("2026-11-30T20:00:00+07:00").getTime();
  assert.equal(dueLabel("2026-12-01T19:00:00+07:00", now).text, "ngày mai 19:00");
  assert.equal(dueLabel("2026-11-30T23:59:00+07:00", now).text, "hôm nay 23:59");
  assert.equal(dueLabel("2026-12-03T08:00:00+07:00", now).text, "còn 3 ngày");
  assert.equal(dueLabel("2026-11-30T19:00:00+07:00", now).overdue, true);
});

test("02/12: máy đặt múi giờ khác (vd UTC / Mỹ) vẫn hiện và lưu đúng giờ Việt Nam", () => {
  const prev = process.env.TZ;
  for (const tz of ["UTC", "America/New_York", "Asia/Tokyo"]) {
    process.env.TZ = tz;
    const due = new Date("2026-12-01T23:59:00+07:00");
    assert.equal(toLocalInput(due), "2026-12-01T23:59", tz);
    assert.equal(fromLocalInput("2026-12-01T23:59")!.getTime(), due.getTime(), tz);
  }
  process.env.TZ = prev;
  assert.equal(fromLocalInput(""), null);
});
