/** Banner chuỗi ở Tiệm quà và câu nhắc ở trang chủ: nói đúng trạng thái, đúng hạn theo giờ VN */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { streakBanner } from "@/lib/game/streak-banner";
import type { SessionStreak } from "@/lib/points/streak";
import { dueText, streakMessage } from "@/lib/streak-text";

const vn = (s: string) => new Date(`${s}:00+07:00`);
/** Chữ dùng dấu cách không ngắt giữa giờ và ngày */
const plain = (t: string) => t.replaceAll("\u00a0", " ");
const now = vn("2027-01-05T23:30"); // thứ Ba, ở UTC vẫn là 05/01
const base: SessionStreak = { count: 3, best: 3, done: 1, total: 2, due: vn("2027-01-07T18:00"), lit: false, frozen: false, revived: false, lost: 0 };

test("hạn theo ngày giờ Việt Nam", () => {
  assert.equal(plain(dueText(base.due!, now)), "18:00 T5 07/01");
  assert.equal(plain(dueText(base.due!, vn("2027-01-06T00:10"))), "18:00 ngày mai");
  assert.equal(plain(dueText(vn("2027-01-05T23:59"), now)), "23:59 hôm nay");
});

describe("streakMessage", () => {
  const say = (s: Partial<SessionStreak>) => plain(streakMessage({ ...base, ...s }, now));
  test("mỗi trạng thái một câu", () => {
    assert.equal(say({}), "Nộp 1 bài nữa trước 18:00 T5 07/01 để lên 4 buổi.");
    assert.equal(say({ count: 0, done: 0 }), "Nộp 2 bài trước 18:00 T5 07/01 để thắp lửa.");
    assert.equal(say({ count: 0, done: 0, lost: 3 }), "Nộp 2 bài trước 18:00 T5 07/01 để thắp lại lửa.");
    assert.equal(say({ done: 2, lit: true }), "Buổi này đã nộp đủ. Thêm 1 buổi nữa lửa sang màu hồng.");
    assert.equal(say({ done: 2, lit: true, count: 12 }), "Buổi này đã nộp đủ.");
    assert.equal(say({ done: 0, total: 0, due: null }), "Chưa có bài mới, chuỗi vẫn giữ.");
    assert.equal(say({ frozen: true }), "Nộp bù 1 bài nữa trước 18:00 T5 07/01 để giữ chuỗi 3 buổi.");
    assert.equal(say({ frozen: true, done: 0, due: null }), "Nộp bù 2 bài để giữ chuỗi 3 buổi.");
    assert.equal(say({ count: 0, lost: 2, done: 0, total: 0, due: null }), "Nộp đủ bài của buổi tới để thắp lại lửa.");
  });
});

describe("streakBanner", () => {
  test("chưa đủ: báo số bài còn thiếu, tiến độ, chuỗi sẽ lên mấy buổi, hạn", () => {
    const c = streakBanner(base, now);
    assert.equal(c.done, false);
    assert.match(c.text, /thêm 1 bài.*1\/2.*4 buổi/);
    assert.equal(plain(c.badge), "Hạn 18:00 T5 07/01");
  });
  test("đủ bài thì hoàn thành; không có bài thì không đòi nộp thêm 0 bài; đóng băng thì nói nộp bù", () => {
    assert.equal(streakBanner({ ...base, done: 2, lit: true }, now).done, true);
    assert.doesNotMatch(streakBanner({ ...base, done: 0, total: 0, due: null }, now).text, /thêm|0 bài/);
    assert.match(streakBanner({ ...base, frozen: true }, now).text, /Nộp bù 1 bài.*3 buổi/);
  });
});
