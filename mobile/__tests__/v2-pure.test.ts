/** Đợt 2–3, logic thuần: lịch có nghỉ / học bù / đơn xin nghỉ, biểu đồ, đường dẫn từ thông báo đẩy, nhãn ngày trong chat */
import { buildCells, explainDay, leaveText } from "@/lib/calendar";
import { attendanceBars, attendanceSummaryText, scorePoints, scoreSummaryText } from "@/components/Charts";
import { hrefOf } from "@/lib/push";
import { withDayLabels } from "../app/(tabs)/messages";
import type { GradeItem, LeaveItem } from "@/shared/parent-api";

const base = {
  month: "2026-12",
  today: "2026-12-09",
  days: [{ day: "2026-12-02", slot: 1, status: "PRESENT" as const, note: null, markedAt: "2026-12-02T12:00:00.000Z" }],
  schedule: {
    items: [
      { weekday: 1, startTime: "19:00", endTime: "21:00", mode: "OFFLINE" as const },
      { weekday: 3, startTime: "19:00", endTime: "21:00", mode: "OFFLINE" as const },
    ],
    next: null,
    notice: null,
    overrides: [
      { day: "2026-12-14", kind: "CANCELLED" as const, startTime: null, endTime: null, mode: null, note: "Thầy bận" },
      { day: "2026-12-12", kind: "EXTRA" as const, startTime: "14:00", endTime: "16:00", mode: "OFFLINE" as const, note: null },
    ],
  },
};
const leave = (over: Partial<LeaveItem>): LeaveItem => ({ id: "l1", day: "2026-12-16", reason: "Con ốm", note: null, status: "PENDING", teacherNote: null, createdAt: "2026-12-09T01:00:00.000Z", decidedAt: null, ...over });

describe("lịch tháng với ngoại lệ", () => {
  it("ngày nghỉ: không buổi, gạch; ngày học bù: có buổi extra, chưa tới; đơn xin nghỉ gắn vào ô; đơn đã rút bị bỏ", () => {
    const cells = buildCells({ ...base, leaves: [leave({}), leave({ id: "l2", day: "2026-12-21", status: "CANCELLED" })] });
    const c14 = cells.find((c) => c.day === "2026-12-14")!;
    expect(c14.kind).toBe("cancelled");
    expect(c14.sessions).toEqual([]);
    expect(explainDay(c14)).toBe("Thầy báo lớp nghỉ hôm này: Thầy bận");
    const c12 = cells.find((c) => c.day === "2026-12-12")!;
    expect(c12.kind).toBe("future");
    expect(c12.sessions).toEqual([{ startTime: "14:00", endTime: "16:00", mode: "OFFLINE", extra: true }]);
    expect(explainDay(c12)).toBe("Buổi học bù, chưa tới.");
    expect(cells.find((c) => c.day === "2026-12-16")!.leave?.status).toBe("PENDING");
    expect(cells.find((c) => c.day === "2026-12-21")!.leave).toBeNull();
    // Ngày đã điểm danh vẫn là marked dù có ngoại lệ
    expect(cells.find((c) => c.day === "2026-12-02")!.kind).toBe("marked");
  });
  it("cache cũ không có overrides vẫn chạy", () => {
    const { overrides: _o, ...sched } = base.schedule;
    const cells = buildCells({ ...base, schedule: sched as typeof base.schedule });
    expect(cells.find((c) => c.day === "2026-12-14")!.kind).toBe("future");
  });
  it("leaveText theo trạng thái", () => {
    expect(leaveText(leave({}))).toBe("Bạn đã xin nghỉ (Con ốm) · đang chờ thầy duyệt");
    expect(leaveText(leave({ status: "APPROVED", teacherNote: "Nhớ làm bài" }))).toBe("Thầy đã đồng ý cho nghỉ (Con ốm) · Thầy nhắn: Nhớ làm bài");
    expect(leaveText(leave({ status: "REJECTED" }))).toBe("Thầy chưa đồng ý đơn nghỉ (Con ốm)");
  });
});

describe("biểu đồ", () => {
  const m = (month: string, present: number, unexcused: number) => ({ month, counts: { present, late: 0, excused: 0, unexcused }, rate: null, markedCount: present + unexcused });
  it("cột đi học: nhãn T7…T12, phần trăm, câu tóm tắt nêu tháng thấp nhất", () => {
    const bars = attendanceBars([m("2026-07", 0, 0), m("2026-10", 4, 0), m("2026-11", 3, 2), m("2026-12", 2, 0)]);
    expect(bars.map((b) => b.label)).toEqual(["T7", "T10", "T11", "T12"]);
    expect(bars[0].pct).toBeNull();
    expect(bars[2].pct).toBe(60);
    expect(attendanceSummaryText(bars, "An")).toBe("3 tháng qua An đi 9/11 buổi (82%). Tháng 11 thấp nhất: 3/5.");
    expect(attendanceSummaryText(attendanceBars([m("2026-12", 0, 0)]), "An")).toBe("Chưa có buổi nào được điểm danh trong 6 tháng qua.");
  });
  it("đường điểm: chỉ bài đã chấm, theo thời gian nộp, câu nói xu hướng 3 bài gần nhất", () => {
    const g = (testId: string, state: GradeItem["state"], bestScore: number | null, at: string | null): GradeItem => ({
      testId, lessonId: null, title: testId, courseTitle: "Toán", kind: "HOMEWORK", dueAt: null, state, bestScore, latestScore: bestScore, attempts: 1, firstSubmittedAt: at, latestSubmittedAt: at, onTime: null, pendingNew: false, submissions: [],
    });
    const pts = scorePoints([g("a", "graded", 6, "2026-12-01T10:00:00Z"), g("b", "pending", null, "2026-12-02T10:00:00Z"), g("c", "graded", 7.5, "2026-12-03T10:00:00Z"), g("d", "graded", 9, "2026-12-05T10:00:00Z"), g("e", "not_done", null, null)]);
    expect(pts.map((p) => p.score)).toEqual([6, 7.5, 9]);
    expect(scoreSummaryText(pts)).toBe("3 bài gần đây: trung bình 7,5, cao nhất 9. 3 bài gần nhất đang lên.");
    expect(scoreSummaryText([])).toBe("Chưa có bài nào được chấm.");
  });
});

describe("mở màn từ thông báo đẩy", () => {
  it("hrefOf theo data.screen", () => {
    expect(hrefOf({ screen: "test", id: "t1" })).toBe("/test/t1");
    expect(hrefOf({ screen: "homework", id: "l1" })).toBe("/homework/l1");
    expect(hrefOf({ screen: "attendance", day: "2026-12-09" })).toMatch(/^\/attendance\?day=2026-12-09&t=\d+$/);
    expect(hrefOf({ screen: "messages" })).toBe("/messages");
    expect(hrefOf({ screen: "announcement", id: "a1" })).toBe("/announcements?open=a1");
    expect(hrefOf({ screen: "fees" })).toBe("/fees");
    expect(hrefOf({ screen: "remarks" })).toBe("/remarks");
    expect(hrefOf(null)).toBe("/notifications");
  });
});

describe("nhãn ngày trong khung chat (danh sách đảo)", () => {
  it("nhãn đứng sau nhóm tin của ngày đó", () => {
    const rows = withDayLabels(
      [
        { id: "3", from: "TEACHER", text: "c", at: "2026-12-09T03:00:00.000Z", read: true },
        { id: "2", from: "PARENT", text: "b", at: "2026-12-09T01:00:00.000Z", read: true },
        { id: "1", from: "PARENT", text: "a", at: "2026-12-08T01:00:00.000Z", read: true },
      ],
      "2026-12-09",
    );
    expect(rows.map((r) => r.key)).toEqual(["3", "2", "d-2026-12-09", "1", "d-2026-12-08"]);
    expect(rows[2]).toMatchObject({ kind: "label", text: "Hôm nay" });
    expect(rows[4]).toMatchObject({ kind: "label", text: "Hôm qua" });
  });
});
