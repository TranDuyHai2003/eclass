/** Banner thử thách tuần (lib/game/weekly-challenge.ts) — thuần: số ngày còn lại theo giờ VN, nội dung theo ví */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { daysLeftInWeek, weeklyChallenge } from "@/lib/game/weekly-challenge";

// Mốc giờ VN (+07:00)
const vn = (s: string) => new Date(`${s}+07:00`);

describe("daysLeftInWeek", () => {
  test("Thứ Hai đầu tuần còn 7 ngày, Chủ Nhật tối còn 1 ngày, không bao giờ 0", () => {
    assert.equal(daysLeftInWeek(vn("2026-11-16T00:00:00")), 7); // Thứ Hai
    assert.equal(daysLeftInWeek(vn("2026-11-21T17:00:00")), 2); // Thứ Bảy chiều
    assert.equal(daysLeftInWeek(vn("2026-11-22T23:59:00")), 1); // Chủ Nhật khuya
  });

  test("tính theo giờ VN, không theo giờ máy chủ: 23:30 UTC Chủ Nhật = Thứ Hai VN → tuần mới", () => {
    assert.equal(daysLeftInWeek(new Date("2026-11-22T23:30:00Z")), 7);
  });
});

describe("weeklyChallenge", () => {
  const base = { weeks: 3, best: 3, done: 1, total: 2, lit: false, lost: 0 };
  test("chưa đủ: báo số bài còn thiếu, tiến độ, chuỗi sẽ lên mấy tuần", () => {
    const c = weeklyChallenge(base, vn("2026-11-21T10:00:00"));
    assert.equal(c.done, false);
    assert.match(c.text, /thêm 1 bài.*1\/2.*4 tuần/);
    assert.equal(c.badge, "Còn 2 ngày");
  });
  test("đủ bài thì hoàn thành; tuần không có bài thì không đòi nộp thêm 0 bài", () => {
    assert.equal(weeklyChallenge({ ...base, done: 2, lit: true }).done, true);
    assert.doesNotMatch(weeklyChallenge({ ...base, done: 0, total: 0 }).text, /thêm|0 bài/);
  });
});
