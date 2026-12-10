import { countdownLabel, todayCard } from "@/lib/today";
import type { Summary } from "@/shared/parent-api";

const child: Summary["child"] = { id: "c1", name: "Nguyễn Văn An", firstName: "An", className: "12A1", studentType: "OFFLINE", avatarUrl: null, relation: "Mẹ" };
const base = (over: Partial<Pick<Summary, "schedule" | "attendance" | "child">> = {}): Pick<Summary, "child" | "today" | "schedule" | "attendance"> => ({
  child,
  today: "2026-12-09",
  schedule: { items: [{ weekday: 3, startTime: "19:00", endTime: "21:00", mode: "OFFLINE" }], next: null, notice: null, overrides: [] },
  attendance: { month: "2026-12", counts: { present: 2, late: 1, excused: 0, unexcused: 0 }, rate: 100, markedCount: 3, today: null, last: null },
  ...over,
});

describe("câu Hôm nay", () => {
  it("đã điểm danh hôm nay → câu theo trạng thái + giờ + ghi chú", () => {
    const s = base({ attendance: { ...base().attendance!, today: { day: "2026-12-09", slot: 1, status: "LATE", note: "Đến muộn 10 phút", markedAt: "2026-12-09T10:32:00.000Z" } } });
    const c = todayCard(s);
    expect(c.tone).toBe("amber");
    expect(c.heading).toBe("Hôm nay · Thứ 4, 09/12");
    expect(c.title).toBe("An đi học muộn");
    expect(c.sub).toBe("Thầy điểm danh lúc 17:32 · Thầy ghi: Đến muộn 10 phút");
    expect(c.status).toBe("LATE");
  });
  it("nghỉ không phép → đỏ", () => {
    const s = base({ attendance: { ...base().attendance!, today: { day: "2026-12-09", slot: 1, status: "ABSENT_UNEXCUSED", note: null, markedAt: "2026-12-09T10:32:00.000Z" } } });
    expect(todayCard(s)).toMatchObject({ tone: "red", title: "An nghỉ học không phép", sub: "Thầy điểm danh lúc 17:32" });
  });
  it("có buổi hôm nay chưa kết thúc → xanh, nói giờ", () => {
    const s = base({ schedule: { ...base().schedule, next: { date: "2026-12-09", weekday: 3, startTime: "19:00", endTime: "21:00", mode: "OFFLINE", ongoing: false } } });
    expect(todayCard(s)).toMatchObject({ tone: "blue", title: "Hôm nay An có buổi học", sub: "Học tại lớp. Thầy điểm danh xong, app sẽ báo ở đây.", time: { start: "19:00", end: "21:00" } });
    // đếm ngược theo giờ máy chủ (giờ VN)
    expect(todayCard({ ...s, serverTime: "2026-12-09T10:30:00.000Z" }).badge).toBe("Còn 1 giờ 30 phút");
    expect(todayCard({ ...s, serverTime: "2026-12-09T11:45:00.000Z" }).badge).toBe("Còn 15 phút");
    expect(countdownLabel("17:00", "19:00")).toBe("Còn 2 giờ");
    expect(countdownLabel("19:10", "19:00")).toBeNull();
    const on = base({ schedule: { ...base().schedule, next: { date: "2026-12-09", weekday: 3, startTime: "19:00", endTime: "21:00", mode: "OFFLINE", ongoing: true } } });
    expect(todayCard(on)).toMatchObject({ title: "An đang trong giờ học", badge: "Đang học", time: { start: "19:00", end: "21:00" } });
  });
  it("không có buổi → buổi tới (ngày mai / thứ)", () => {
    const s = base({ schedule: { ...base().schedule, next: { date: "2026-12-11", weekday: 5, startTime: "19:00", endTime: "21:00", mode: "OFFLINE", ongoing: false } } });
    expect(todayCard(s)).toMatchObject({ tone: "muted", title: "Hôm nay An không có buổi học", sub: "Buổi tới: Thứ 6, 11/12 lúc 19:00" });
  });
  it("chưa có lịch", () => {
    const s = base({ schedule: { items: [], next: null, notice: null, overrides: [] } });
    expect(todayCard(s).title).toBe("Chưa có lịch học của An");
  });
  it("ghi chú lịch của thầy đi kèm", () => {
    const s = base({ schedule: { items: [], next: null, notice: "Nghỉ Tết 25/01–02/02", overrides: [] } });
    expect(todayCard(s).notice).toBe("Nghỉ Tết 25/01–02/02");
  });
  it("con học online: buổi online không điểm danh", () => {
    const s = base({ child: { ...child, studentType: "ONLINE" }, attendance: null, schedule: { ...base().schedule, next: { date: "2026-12-09", weekday: 3, startTime: "19:00", endTime: "21:00", mode: "ONLINE", ongoing: false } } });
    expect(todayCard(s).sub).toBe("Buổi học online, không điểm danh tại lớp.");
  });
});
