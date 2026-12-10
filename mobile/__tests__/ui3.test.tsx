/** Giao diện 3.0 (PLAN-ui2 mục 6): 5 trang ngang hàng, không còn Trang chính. Lịch học lấy từ /summary + nạp sẵn, Điểm danh ?day=, Xin nghỉ và Thêm là trang riêng. */
import { fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import Home from "../app/(tabs)/index";
import Attendance from "../app/(tabs)/attendance";
import Work, { gradeStats } from "../app/(tabs)/work";
import More from "../app/(tabs)/account";
import Leave from "../app/leave";
import { TABS } from "../app/(tabs)/_layout";
import { greeting } from "@/components/ChildHeader";
import { refHref } from "@/lib/links";
import { child, child2, parent, renderApp, router, serverTime, setParams, summary } from "./helpers";
import type { GradeItem } from "@/shared/parent-api";

jest.mock("@/api/endpoints", () => ({
  api: { me: jest.fn(), summary: jest.fn(), attendance: jest.fn(), grades: jest.fn(), homework: jest.fn(), leaves: jest.fn(), attendanceHistory: jest.fn(), config: jest.fn() },
}));
const { api } = jest.requireMock("@/api/endpoints") as { api: Record<string, jest.Mock> };

const schedule = {
  items: [
    { weekday: 1, startTime: "19:00", endTime: "21:00", mode: "OFFLINE" },
    { weekday: 3, startTime: "19:00", endTime: "21:00", mode: "OFFLINE" },
  ],
  next: { date: "2026-12-09", weekday: 3, startTime: "19:00", endTime: "21:00", mode: "OFFLINE", ongoing: false },
  notice: "Tuần sau kiểm tra chương 2",
  overrides: [
    { day: "2026-12-16", kind: "EXTRA", startTime: "18:00", endTime: "20:00", mode: "OFFLINE", note: null },
    { day: "2026-12-21", kind: "CANCELLED", startTime: null, endTime: null, mode: null, note: "Thầy đi họp" },
  ],
} as never;
const attendance = {
  serverTime,
  month: "2026-12",
  today: "2026-12-09",
  days: [{ day: "2026-12-02", slot: 1, status: "PRESENT", note: null, markedAt: "2026-12-02T12:00:00.000Z" }],
  counts: { present: 1, late: 0, excused: 0, unexcused: 0 },
  rate: 100,
  schedule,
  leaves: [],
};
const grades = { serverTime, courses: [], average: 7.5, gradedCount: 2, pendingCount: 0, notDoneCount: 0, items: [] };
const homework = { serverTime, notSubmittedCount: 0, pendingCount: 0, items: [] };
const me = (unread = { notifications: 0, messages: 0 }, children = [child]) => ({ serverTime, parent, children, unread });

beforeEach(() => {
  jest.clearAllMocks();
  setParams({});
  api.me.mockResolvedValue(me());
  api.attendance.mockResolvedValue(attendance);
  api.grades.mockResolvedValue(grades);
  api.homework.mockResolvedValue(homework);
  api.leaves.mockResolvedValue({ serverTime, items: [], allowedDays: ["2026-12-14"], reasons: ["Con ốm"] });
  api.attendanceHistory.mockResolvedValue({ serverTime, months: [] });
});

describe("Hàm thuần", () => {
  it("5 trang đúng thứ tự, mỗi trang một màu riêng; không còn Trang chính / Thầy nhắn ở thanh dưới", () => {
    expect(TABS.map((t) => t.title)).toEqual(["Lịch học", "Điểm danh", "Điểm số", "Bài tập", "Thêm"]);
    expect(TABS.map((t) => t.name)).toEqual(["index", "attendance", "work", "tasks", "account"]);
    expect(new Set(TABS.map((t) => t.page)).size).toBe(5);
  });
  it("gradeStats: cao nhất, thấp nhất (lấy điểm cao nhất của mỗi bài), số bài chờ chấm; chưa có điểm → không vẽ", () => {
    const g = (bestScore: number | null, state: GradeItem["state"]) => ({ bestScore, state }) as GradeItem;
    const s = gradeStats([g(8.5, "graded"), g(6, "graded"), g(null, "pending"), g(null, "not_done")], 1);
    expect(s.map((x) => `${x.label} ${x.value}`)).toEqual(["Cao nhất 8,5", "Thấp nhất 6", "Chờ chấm 1"]);
    expect(gradeStats([g(null, "pending")], 1)).toEqual([]);
  });
  it("refHref: bài trên web, bài tập, học phí, đơn xin nghỉ (trang riêng), buổi điểm danh (?day=)", () => {
    expect(refHref({ kind: "test", id: "t 1" })).toBe("/test/t%201");
    expect(refHref({ kind: "homework", id: "l1" })).toBe("/homework/l1");
    expect(refHref({ kind: "fee", id: "f1" })).toBe("/fees");
    expect(refHref({ kind: "leave", id: "x" })).toBe("/leave");
    expect(refHref({ kind: "attendance", id: "2026-12-07" })).toMatch(/^\/attendance\?day=2026-12-07&t=\d+$/);
  });
  it("greeting theo xưng hô", () => {
    expect(greeting("Nguyễn Thị Hoa", "Mẹ")).toBe("Chào chị Hoa");
    expect(greeting("Trần Văn Ba", "Ông")).toBe("Chào ông Ba");
    expect(greeting(undefined, null as never)).toBe("Chào cô chú");
  });
});

describe("Lịch học (trang mở đầu)", () => {
  it("lịch tuần, buổi tới, lớp nghỉ · học bù, lời thầy lấy thẳng từ /summary (một lần gọi); tải xong nạp sẵn các trang khác", async () => {
    api.summary.mockResolvedValue(summary({ schedule }));
    await renderApp(<Home />);
    expect(await screen.findByTestId("schedule-card")).toBeTruthy();
    expect(within(screen.getByTestId("week-1")).getByText("19:00")).toBeTruthy();
    expect(screen.getByTestId("week-1")).toBeSelected();
    expect(within(screen.getByTestId("week-2")).getByText("–")).toBeTruthy();
    expect(screen.getByTestId("week-2")).not.toBeSelected();
    expect(screen.getByTestId("next-session")).toHaveTextContent(/^Buổi tới: Hôm nay.* lúc 19:00$/);
    expect(screen.getByText("Thứ 2, Thứ 4")).toBeTruthy();
    expect(screen.getByTestId("override-2026-12-16")).toHaveTextContent("Học bù");
    expect(screen.getByText("Thứ 4, 16/12 · 18:00 đến 20:00")).toBeTruthy();
    expect(screen.getByTestId("override-2026-12-21")).toHaveTextContent("Lớp nghỉ");
    expect(screen.getByText("Thầy đi họp")).toBeTruthy();
    expect(screen.getAllByText("Thầy nhắn: Tuần sau kiểm tra chương 2").length).toBe(1); // chỉ ở thẻ Hôm nay, không lặp lại trong thẻ lịch
    await waitFor(() => expect(api.attendance).toHaveBeenCalledWith("c1", null, expect.anything()));
    expect(api.grades).toHaveBeenCalledWith("c1", expect.anything());
    expect(api.homework).toHaveBeenCalledWith("c1", expect.anything());
    expect(api.leaves).toHaveBeenCalledWith("c1", expect.anything());
    expect(api.summary).toHaveBeenCalledTimes(1);
  });
  it("đang trong giờ học → dòng Đang học; mất mạng → không nạp sẵn", async () => {
    api.summary.mockResolvedValue(summary({ attendance: { ...summary().attendance!, today: null }, schedule: { ...(schedule as object), next: { date: "2026-12-09", weekday: 3, startTime: "17:00", endTime: "19:00", mode: "OFFLINE", ongoing: true } } as never }));
    await renderApp(<Home />, { online: false });
    expect(await screen.findByTestId("next-session")).toHaveTextContent("Đang học: hôm nay, 17:00 đến 19:00");
    expect(screen.getByTestId("today-badge")).toHaveTextContent("Đang học");
    expect(screen.getByText("An đang trong giờ học")).toBeTruthy();
    expect(api.attendance).not.toHaveBeenCalled();
    expect(api.grades).not.toHaveBeenCalled();
  });
  it("có tin thầy chưa đọc → số đỏ trên nút Nhắn thầy và trên chuông", async () => {
    api.me.mockResolvedValue(me({ notifications: 2, messages: 3 }));
    api.summary.mockResolvedValue(summary());
    await renderApp(<Home />);
    expect(await screen.findByTestId("quick-message-badge")).toHaveTextContent("3");
    expect(screen.getByTestId("bell-badge")).toHaveTextContent("2");
  });
});

describe("Điểm danh", () => {
  it("?day= mở bảng ngày ngay trên lịch tháng", async () => {
    setParams({ day: "2026-12-02", t: "2" });
    await renderApp(<Attendance />);
    expect(await screen.findByTestId("day-detail")).toBeTruthy();
    expect(screen.getByTestId("calendar")).toBeTruthy();
    expect(screen.getByTestId("attended")).toHaveTextContent("Đi học 1 / 1 buổi");
    expect(screen.getByText("Đi học đầy đủ, rất tốt.")).toBeTruthy();
  });
  it("con học online → thẻ giải thích, không gọi API điểm danh tháng", async () => {
    await renderApp(<Attendance />, { children: [child2] });
    expect(await screen.findByTestId("attendance-online")).toHaveTextContent(/Bình học online nên không có điểm danh tại lớp\. Bài làm và điểm của con vẫn xem ở trang Điểm số và Bài tập\./);
    expect(screen.queryByTestId("calendar")).toBeNull();
  });
});

describe("Điểm số: nhận xét của thầy", () => {
  it("có nhận xét trong /summary (đã có sẵn trong cache) → thẻ nhận xét trên cùng, bấm mở các tháng trước", async () => {
    api.summary.mockResolvedValue(summary({ remark: { id: "r1", period: "2026-11", content: "An tiến bộ rõ, cần luyện thêm hình học.", createdAt: serverTime, updatedAt: serverTime } }));
    await renderApp(<Work />);
    const card = await screen.findByTestId("grades-remark");
    expect(within(card).getByText("Thầy nhận xét tháng 11/2026")).toBeTruthy();
    expect(within(card).getByText("An tiến bộ rõ, cần luyện thêm hình học.")).toBeTruthy();
    await fireEvent.press(card);
    expect(router.push).toHaveBeenCalledWith("/remarks");
  });
});

describe("Xin nghỉ (trang con)", () => {
  it("tên trang + nút Quay lại; chưa có đơn → câu trống; nút Viết đơn mở tấm chọn ngày", async () => {
    await renderApp(<Leave />);
    expect(await screen.findByTestId("leave-card")).toBeTruthy();
    expect(screen.getByTestId("page-title")).toHaveTextContent("Xin nghỉ cho con");
    expect(screen.getByText("Gửi đơn xin nghỉ cho An")).toBeTruthy();
    expect(screen.getByText("Không có đơn nào đang chờ hay sắp tới.")).toBeTruthy();
    expect(screen.queryByTestId("child-switch")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("page-back"));
    expect(router.back).toHaveBeenCalled();
  });
  it("con học online → câu giải thích, không gọi API đơn nghỉ", async () => {
    await renderApp(<Leave />, { children: [child2] });
    expect(screen.getByTestId("leave-online")).toHaveTextContent(/Bình học online nên không cần xin nghỉ/);
    expect(screen.queryByTestId("leave-card")).toBeNull();
    expect(api.leaves).not.toHaveBeenCalled();
  });
});

describe("Thêm", () => {
  it("thẻ hồ sơ có lời chào, mỗi dòng một câu tình trạng; việc mới có số đỏ và mở đúng chỗ", async () => {
    api.me.mockResolvedValue(me({ notifications: 4, messages: 2 }));
    api.summary.mockResolvedValue(
      summary({
        announcement: { id: "a1", title: "Nghỉ Tết", body: "x", pinned: false, className: null, at: serverTime, read: false },
        remark: { id: "r1", period: "2026-11", content: "Tốt", createdAt: serverTime, updatedAt: serverTime },
        fee: { id: "f1", month: "2026-12", amount: 1500000, paidAmount: 0, dueDay: "2026-12-05", note: null, paidAt: null, status: "overdue" },
      }),
    );
    api.leaves.mockResolvedValue({ serverTime, items: [{ id: "l0", day: "2026-12-23", reason: "Việc gia đình", note: null, status: "PENDING", teacherNote: null, createdAt: serverTime, decidedAt: null }], allowedDays: [], reasons: [] });
    await renderApp(<More />);
    expect(screen.getByTestId("page-title")).toHaveTextContent("Thêm");
    expect(screen.getByTestId("greeting")).toHaveTextContent("Chào chị Hoa");
    expect(screen.getByTestId("parent-name")).toHaveTextContent("Nguyễn Thị Hoa");
    expect(await screen.findByTestId("pill-messages")).toHaveTextContent("2");
    expect(screen.getByTestId("sub-messages")).toHaveTextContent("2 tin mới của thầy");
    expect(await screen.findByTestId("pill-leave")).toHaveTextContent("1");
    expect(screen.getByTestId("sub-leave")).toHaveTextContent("1 đơn đang chờ thầy duyệt");
    expect(await screen.findByTestId("pill-announcements")).toHaveTextContent("Mới");
    expect(screen.getByTestId("sub-announcements")).toHaveTextContent("Mới: Nghỉ Tết");
    expect(screen.getByTestId("sub-remarks")).toHaveTextContent("Mới nhất: tháng 11/2026");
    expect(screen.getByTestId("sub-fees")).toHaveTextContent(/Còn 1\.500\.000 đ · hạn 05\/12\/2026/);
    expect(screen.getByTestId("pill-notifications")).toHaveTextContent("4");
    expect(screen.queryByTestId("pill-activity")).toBeNull();
    const rows = ["messages", "leave", "announcements", "remarks", "fees", "notifications", "activity"];
    expect(screen.getAllByTestId(/^open-(?!settings)/).map((r) => r.props.testID)).toEqual(rows.map((k) => `open-${k}`));
    await fireEvent.press(screen.getByTestId("open-messages"));
    expect(router.push).toHaveBeenCalledWith("/messages");
    await fireEvent.press(screen.getByTestId("open-leave"));
    expect(router.push).toHaveBeenCalledWith("/leave");
    await fireEvent.press(screen.getByTestId("open-announcements"));
    expect(router.push).toHaveBeenCalledWith("/announcements?open=a1");
    await fireEvent.press(screen.getByTestId("open-settings"));
    expect(router.push).toHaveBeenCalledWith("/settings");
  });
  it("không có gì mới → câu mô tả thường, không số đỏ; con học online không có dòng Xin nghỉ", async () => {
    api.me.mockResolvedValue(me(undefined, [child2]));
    api.summary.mockResolvedValue(summary({ child: child2 }));
    await renderApp(<More />, { children: [child2] });
    await waitFor(() => expect(screen.getByTestId("sub-fees")).toHaveTextContent("Không có khoản nào đang chờ"));
    expect(screen.getByTestId("sub-messages")).toHaveTextContent("Nhắn cho thầy việc của con");
    expect(screen.getByTestId("sub-announcements")).toHaveTextContent("Thông báo thầy gửi cả lớp");
    expect(screen.queryByTestId("open-leave")).toBeNull();
    expect(screen.queryByTestId(/^pill-/)).toBeNull();
    expect(api.leaves).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId("open-announcements"));
    expect(router.push).toHaveBeenCalledWith("/announcements");
  });
});
