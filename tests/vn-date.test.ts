/** Ngày lịch giờ Việt Nam dạng chuỗi (shared/vn-date.ts) — nền của điểm danh và lịch học */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { addDays, addMonths, daysOfMonth, diffDays, formatWeekdayDM, isValidDay, isValidMonth, minutesOf, startOfVnDay, vnDay, vnMinuteOfDay, weekdayOf } from "@/shared/vn-date";

describe("vnDay", () => {
  test("23:30 và 00:30 giờ VN ra đúng ngày (server UTC)", () => {
    assert.equal(vnDay(new Date("2026-12-09T16:30:00Z")), "2026-12-09"); // 23:30 VN
    assert.equal(vnDay(new Date("2026-12-09T17:30:00Z")), "2026-12-10"); // 00:30 VN hôm sau
    assert.equal(vnDay(new Date("2026-12-31T17:00:00Z")), "2027-01-01"); // giao thừa
    assert.equal(vnMinuteOfDay(new Date("2026-12-09T16:30:00Z")), 23 * 60 + 30);
    assert.equal(startOfVnDay("2026-12-10").toISOString(), "2026-12-09T17:00:00.000Z");
  });
  test("thứ, cộng ngày, tháng", () => {
    assert.equal(weekdayOf("2026-12-09"), 3); // Thứ 4
    assert.equal(weekdayOf("2026-12-13"), 7); // Chủ nhật
    assert.equal(weekdayOf("2026-12-14"), 1); // Thứ 2
    assert.equal(formatWeekdayDM("2026-12-09"), "Thứ 4, 09/12");
    assert.equal(addDays("2026-12-31", 1), "2027-01-01");
    assert.equal(addDays("2026-03-01", -1), "2026-02-28");
    assert.equal(diffDays("2026-12-09", "2026-12-12"), 3);
    assert.equal(daysOfMonth("2026-02").length, 28);
    assert.equal(daysOfMonth("2028-02").length, 29);
    assert.equal(addMonths("2026-12", 1), "2027-01");
    assert.equal(addMonths("2026-01", -1), "2025-12");
  });
  test("kiểm tra chuỗi", () => {
    assert.ok(isValidDay("2026-12-09"));
    assert.ok(!isValidDay("2026-02-30"));
    assert.ok(!isValidDay("2026-13-01"));
    assert.ok(!isValidDay("09/12/2026"));
    assert.ok(!isValidDay(undefined));
    assert.ok(isValidMonth("2026-12"));
    assert.ok(!isValidMonth("2026-00"));
    assert.equal(minutesOf("19:00"), 1140);
    assert.equal(minutesOf("24:00"), null);
    assert.equal(minutesOf("7:00"), null);
  });
});
