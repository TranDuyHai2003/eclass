/** Giao diện 2.0 (PLAN-ui2): lưới ô mục ở Trang chính, thanh chọn mục ở Đi học / Bài và điểm, tham số ?tab= ?day= ?leaves=, nạp sẵn dữ liệu */
import { fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import Home, { openHref } from "../app/(tabs)/index";
import Attendance from "../app/(tabs)/attendance";
import Work from "../app/(tabs)/work";
import { homeTiles } from "@/lib/summary-lines";
import { greeting } from "@/components/ChildHeader";
import { child, child2, renderApp, router, serverTime, setParams, summary } from "./helpers";

jest.mock("@/api/endpoints", () => ({
  api: { me: jest.fn(), summary: jest.fn(), attendance: jest.fn(), grades: jest.fn(), homework: jest.fn(), leaves: jest.fn(), attendanceHistory: jest.fn(), config: jest.fn() },
}));
const { api } = jest.requireMock("@/api/endpoints") as { api: Record<string, jest.Mock> };

const attendance = {
  serverTime,
  month: "2026-12",
  today: "2026-12-09",
  days: [{ day: "2026-12-02", slot: 1, status: "PRESENT", note: null, markedAt: "2026-12-02T12:00:00.000Z" }],
  counts: { present: 1, late: 0, excused: 0, unexcused: 0 },
  rate: 100,
  schedule: {
    items: [
      { weekday: 1, startTime: "19:00", endTime: "21:00", mode: "OFFLINE" },
      { weekday: 3, startTime: "19:00", endTime: "21:00", mode: "OFFLINE" },
    ],
    next: { date: "2026-12-09", weekday: 3, startTime: "19:00", endTime: "21:00", mode: "OFFLINE", ongoing: false },
    notice: null,
    overrides: [{ day: "2026-12-16", kind: "EXTRA", startTime: "18:00", endTime: "20:00", mode: "OFFLINE", note: null }],
  },
  leaves: [],
};
const grades = { serverTime, courses: [], average: 7.5, gradedCount: 2, pendingCount: 0, notDoneCount: 0, items: [] };
const homework = { serverTime, notSubmittedCount: 0, pendingCount: 0, items: [] };

beforeEach(() => {
  jest.clearAllMocks();
  setParams({});
  api.attendance.mockResolvedValue(attendance);
  api.grades.mockResolvedValue(grades);
  api.homework.mockResolvedValue(homework);
  api.leaves.mockResolvedValue({ serverTime, items: [], allowedDays: ["2026-12-14"], reasons: ["Con ốm"] });
  api.attendanceHistory.mockResolvedValue({ serverTime, months: [] });
});

describe("Hàm thuần", () => {
  it("homeTiles: 6 ô, mỗi ô một dòng tóm tắt; ẩn Học phí khi không được xem; thông báo chưa xem có chấm và mở thẳng", () => {
    const t = homeTiles(summary({ announcement: { id: "a1", title: "Nghỉ Tết", body: "x", pinned: false, className: null, at: serverTime, read: false } }));
    expect(t.map((x) => x.key)).toEqual(["schedule", "attendance", "grades", "work", "fee", "announcements"]);
    expect(t[0].sub).toBe("Buổi tới: Thứ 6, 11/12 · 19:00");
    expect(t[2].sub).toBe("Trung bình 8,1 · 5 bài · 1 chờ chấm");
    expect(t[2].tone).toBe("green");
    expect(t[4].sub).toBe("Không có khoản nào đang chờ");
    expect(t[5]).toMatchObject({ sub: "Nghỉ Tết", alert: true, href: "/announcements?open=a1" });
    const hidden = homeTiles(summary({ child: { ...child, canViewBilling: false }, grades: { average: null, gradedCount: 0, pendingCount: 2, notDoneCount: 0, latest: [] } }));
    expect(hidden.map((x) => x.key)).not.toContain("fee");
    expect(hidden[2].sub).toBe("2 bài chờ chấm");
    const ongoing = homeTiles(summary({ schedule: { ...summary().schedule, next: { date: "2026-12-09", weekday: 3, startTime: "19:00", endTime: "21:00", mode: "OFFLINE", ongoing: true } } }));
    expect(ongoing[0].sub).toBe("Đang học · 19:00");
    expect(homeTiles(summary({ schedule: { items: [], next: null, notice: null, overrides: [] } }))[0].sub).toBe("Thầy chưa xếp lịch");
  });
  it("greeting theo xưng hô; openHref thêm &t= cho đường dẫn có ?tab=", () => {
    expect(greeting("Nguyễn Thị Hoa", "Mẹ")).toBe("Chào chị Hoa");
    expect(greeting("Trần Văn Ba", "Ông")).toBe("Chào ông Ba");
    expect(greeting(undefined, null as never)).toBe("Chào cô chú");
    expect(openHref("/work?tab=grades")).toMatch(/^\/work\?tab=grades&t=\d+$/);
    expect(openHref("/fees")).toBe("/fees");
  });
});

describe("Trang chính 2.0", () => {
  it("lưới 6 ô, bấm ô Lịch học mở đúng mục; tải xong nạp sẵn Đi học / Bài và điểm / Xin nghỉ", async () => {
    api.summary.mockResolvedValue(summary());
    await renderApp(<Home />);
    const grid = await screen.findByTestId("home-tiles");
    expect(within(grid).getAllByRole("button").length).toBe(6);
    await fireEvent.press(screen.getByTestId("home-tile-schedule"));
    expect(router.push).toHaveBeenCalledWith(expect.stringMatching(/^\/attendance\?tab=schedule&t=\d+$/));
    await fireEvent.press(screen.getByTestId("home-tile-grades"));
    expect(router.push).toHaveBeenCalledWith(expect.stringMatching(/^\/work\?tab=grades&t=\d+$/));
    await waitFor(() => expect(api.attendance).toHaveBeenCalledWith("c1", null, expect.anything()));
    expect(api.grades).toHaveBeenCalledWith("c1", expect.anything());
    expect(api.homework).toHaveBeenCalledWith("c1", expect.anything());
    expect(api.leaves).toHaveBeenCalledWith("c1", expect.anything());
    expect(api.summary).toHaveBeenCalledTimes(1);
  });
  it("mất mạng → không nạp sẵn; thông báo đã xem → không có thẻ Thông báo mới", async () => {
    api.summary.mockResolvedValue(summary({ announcement: { id: "a1", title: "Cũ", body: "x", pinned: true, className: null, at: serverTime, read: true } }));
    await renderApp(<Home />, { online: false });
    await screen.findByTestId("home-tiles");
    expect(screen.queryByTestId("home-announcement")).toBeNull();
    expect(screen.getByTestId("home-tile-announcements")).toHaveTextContent(/Cũ/);
    expect(api.attendance).not.toHaveBeenCalled();
  });
});

describe("Đi học: ba mục", () => {
  it("?tab=schedule → mục Lịch học (dải tuần tô Thứ 2, Thứ 4; buổi tới; học bù), không có lịch tháng; chuyển sang Điểm danh có lịch tháng", async () => {
    setParams({ tab: "schedule" });
    await renderApp(<Attendance />);
    expect(await screen.findByTestId("schedule-card")).toBeTruthy();
    expect(screen.getByTestId("next-session")).toHaveTextContent("Hôm nay lúc 19:00");
    expect(within(screen.getByTestId("week-1")).getByText("19:00")).toBeTruthy();
    expect(within(screen.getByTestId("week-2")).getByText("–")).toBeTruthy();
    expect(screen.getByTestId("override-2026-12-16")).toHaveTextContent("Học bù Thứ 4, 16/12 · 18:00 đến 20:00");
    expect(screen.queryByTestId("calendar")).toBeNull();
    await fireEvent.press(screen.getByTestId("seg-attendance"));
    expect(screen.getByTestId("calendar")).toBeTruthy();
    expect(screen.getByTestId("attended")).toHaveTextContent("Đi học 1 / 1 buổi");
    expect(screen.getByText("Đi học đầy đủ, rất tốt.")).toBeTruthy();
  });
  it("?leaves=1 → mục Xin nghỉ; ?day= → mục Điểm danh + bảng ngày", async () => {
    setParams({ leaves: "1", t: "1" });
    const r = await renderApp(<Attendance />);
    expect(await screen.findByTestId("leave-card")).toBeTruthy();
    expect(screen.getByText("Không có đơn nào đang chờ hay sắp tới.")).toBeTruthy();
    r.unmount();
  });
  it("?day= mở bảng ngày ở mục Điểm danh dù đang ở mục khác", async () => {
    setParams({ tab: "schedule", day: "2026-12-02", t: "2" });
    await renderApp(<Attendance />);
    expect(await screen.findByTestId("day-detail")).toBeTruthy();
    expect(screen.getByTestId("calendar")).toBeTruthy();
  });
  it("con học online → chỉ hai mục, không có Xin nghỉ", async () => {
    await renderApp(<Attendance />, { children: [child2] });
    await screen.findByText("Bình học online nên không có điểm danh tại lớp.");
    expect(screen.getByTestId("seg-schedule")).toBeTruthy();
    expect(screen.queryByTestId("seg-leave")).toBeNull();
  });
});

describe("Bài và điểm: hai mục", () => {
  it("mặc định Điểm số; ?tab=homework → mục Bài tập với 3 bộ lọc; số bài chưa làm hiện trên thanh chọn", async () => {
    api.grades.mockResolvedValue({ ...grades, notDoneCount: 1, items: [{ testId: "t2", lessonId: null, title: "Đề 10", courseTitle: "Toán 12", kind: "HOMEWORK", dueAt: null, state: "not_done", bestScore: null, latestScore: null, attempts: 0, firstSubmittedAt: null, latestSubmittedAt: null, onTime: null, pendingNew: false, submissions: [] }] });
    await renderApp(<Work />);
    expect(await screen.findByTestId("grades-summary")).toBeTruthy();
    expect(screen.queryByTestId("filter-todo")).toBeNull();
    expect(screen.getByTestId("seg-homework")).toHaveTextContent(/Bài tập1/);
    await fireEvent.press(screen.getByTestId("seg-homework"));
    expect(await screen.findByTestId("filter-todo")).toBeTruthy();
    expect(screen.getByTestId("work-t:t2")).toBeTruthy();
  });
  it("?tab=homework mở thẳng mục Bài tập", async () => {
    setParams({ tab: "homework", t: "9" });
    await renderApp(<Work />);
    expect(await screen.findByTestId("filter-todo")).toBeTruthy();
    expect(screen.queryByTestId("grades-summary")).toBeNull();
  });
});
