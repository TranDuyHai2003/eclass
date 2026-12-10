import { attendedText, buildCells, explainDay, leadingBlanks, weekRows } from "@/lib/calendar";
import { groupSchedule } from "@/lib/schedule";

const data = {
  month: "2026-12",
  today: "2026-12-09",
  days: [
    { day: "2026-12-02", slot: 1, status: "PRESENT" as const, note: null, markedAt: "2026-12-02T12:00:00.000Z" },
    { day: "2026-12-07", slot: 1, status: "ABSENT_UNEXCUSED" as const, note: "Không báo", markedAt: "2026-12-07T12:00:00.000Z" },
  ],
  schedule: {
    items: [
      { weekday: 1, startTime: "19:00", endTime: "21:00", mode: "OFFLINE" as const },
      { weekday: 3, startTime: "19:00", endTime: "21:00", mode: "OFFLINE" as const },
      { weekday: 6, startTime: "09:00", endTime: "11:00", mode: "ONLINE" as const },
    ],
    next: null,
    notice: null,
    overrides: [],
  },
};

describe("lịch tháng", () => {
  it("phân loại ô: đã điểm danh / không có buổi / chưa tới / có buổi chưa điểm danh", () => {
    const cells = buildCells(data);
    const by = Object.fromEntries(cells.map((c) => [c.day, c]));
    expect(by["2026-12-02"]).toMatchObject({ kind: "marked", status: "PRESENT" });
    expect(by["2026-12-07"]).toMatchObject({ kind: "marked", status: "ABSENT_UNEXCUSED" });
    expect(by["2026-12-01"].kind).toBe("no_session"); // Thứ 3
    expect(by["2026-12-05"].kind).toBe("no_session"); // Thứ 7 chỉ có buổi online → không điểm danh
    expect(by["2026-12-09"].kind).toBe("unmarked"); // Thứ 4 hôm nay, chưa điểm danh
    expect(by["2026-12-14"].kind).toBe("future"); // Thứ 2 tuần sau
    expect(explainDay(by["2026-12-09"])).toBe("Có buổi học nhưng thầy chưa điểm danh. Đây không phải là nghỉ học.");
    expect(explainDay(by["2026-12-14"])).toBe("Buổi này chưa tới.");
    expect(explainDay(by["2026-12-01"])).toBe("Hôm đó lớp không có buổi học tại lớp.");
  });
  it("weekRows: mỗi hàng đúng 7 ô (T2→CN), ô trống = null, hàng cuối cũng đủ 7 — tháng 12/2026: 5 hàng, ô đầu trống, 31 ở cột T5", () => {
    const cells = buildCells({ month: "2026-12", days: [], schedule: { items: [], next: null, notice: null, overrides: [] }, today: "2026-12-09" });
    const rows = weekRows(cells, "2026-12");
    expect(rows).toHaveLength(5);
    expect(rows.every((r) => r.length === 7)).toBe(true);
    expect(rows[0][0]).toBeNull();
    expect(rows[0][1]?.day).toBe("2026-12-01");
    expect(rows[4][3]?.day).toBe("2026-12-31");
    expect(rows[4].slice(4)).toEqual([null, null, null]);
  });
  it("tháng 12/2026 bắt đầu Thứ 3 → 1 ô trống", () => {
    expect(leadingBlanks("2026-12")).toBe(1);
    expect(leadingBlanks("2026-11")).toBe(6); // 01/11/2026 là Chủ nhật
  });
  it("Đi học 3 / 4 buổi", () => {
    expect(attendedText({ present: 2, late: 1, excused: 0, unexcused: 1 })).toEqual({ attended: 3, total: 4 });
  });
  it("gom lịch cùng giờ", () => {
    const g = groupSchedule(data.schedule.items);
    expect(g).toEqual([
      { weekdays: [1, 3], startTime: "19:00", endTime: "21:00", mode: "OFFLINE" },
      { weekdays: [6], startTime: "09:00", endTime: "11:00", mode: "ONLINE" },
    ]);
  });
});
