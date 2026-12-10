import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import Attendance from "../app/(tabs)/attendance";
import Work from "../app/(tabs)/work";
import Account from "../app/(tabs)/account";
import { StyleSheet } from "react-native";
import { T } from "@/ui";
import { child, child2, parent, renderApp, router, serverTime, setParams } from "./helpers";

jest.mock("@/api/endpoints", () => ({ api: { attendance: jest.fn(), grades: jest.fn(), homework: jest.fn(), me: jest.fn(), removeChild: jest.fn(), logout: jest.fn(), config: jest.fn(), leaves: jest.fn(), attendanceHistory: jest.fn(), fees: jest.fn(), remarks: jest.fn() } }));
const { api } = jest.requireMock("@/api/endpoints") as { api: Record<string, jest.Mock> };

beforeEach(() => {
  jest.clearAllMocks();
  setParams({});
});

const attendance = {
  serverTime,
  month: "2026-12",
  today: "2026-12-09",
  days: [
    { day: "2026-12-02", slot: 1, status: "PRESENT", note: null, markedAt: "2026-12-02T12:00:00.000Z" },
    { day: "2026-12-07", slot: 1, status: "ABSENT_UNEXCUSED", note: "Không báo trước", markedAt: "2026-12-07T12:05:00.000Z" },
  ],
  counts: { present: 1, late: 0, excused: 0, unexcused: 1 },
  rate: 50,
  schedule: {
    items: [
      { weekday: 1, startTime: "19:00", endTime: "21:00", mode: "OFFLINE" },
      { weekday: 3, startTime: "19:00", endTime: "21:00", mode: "OFFLINE" },
    ],
    next: { date: "2026-12-09", weekday: 3, startTime: "19:00", endTime: "21:00", mode: "OFFLINE", ongoing: false },
    notice: "Nghỉ Tết 25/01–02/02",
    overrides: [],
  },
  leaves: [],
};

describe("Đi học", () => {
  it("lịch tuần đủ thứ, Đi học 1 / 2 buổi, từng buổi, lịch tháng; bấm ngày mở chi tiết; không sang tháng tương lai", async () => {
    api.attendance.mockResolvedValue(attendance);
    await renderApp(<Attendance />);
    await screen.findByTestId("attended");
    // Mục Lịch học riêng
    await fireEvent.press(screen.getByTestId("seg-schedule"));
    expect(screen.getByText(/Thứ 2, Thứ 4/)).toBeTruthy();
    expect(screen.getByTestId("next-session")).toHaveTextContent("Hôm nay lúc 19:00");
    expect(screen.getByText("Thầy nhắn: Nghỉ Tết 25/01–02/02")).toBeTruthy();
    expect(screen.queryByTestId("calendar")).toBeNull();
    await fireEvent.press(screen.getByTestId("seg-attendance"));
    expect(screen.getByTestId("attended")).toHaveTextContent("Đi học 1 / 2 buổi");
    expect(screen.getByText("Thầy ghi: Không báo trước")).toBeTruthy();
    expect(screen.getByTestId("month-title")).toHaveTextContent("Tháng 12/2026");
    expect(screen.getByTestId("next-month")).toBeDisabled();
    // Ngày có lịch chưa điểm danh (hôm nay, Thứ 4)
    await fireEvent.press(screen.getByTestId("cal-2026-12-09"));
    expect(await screen.findByText("Có buổi học nhưng thầy chưa điểm danh. Đây không phải là nghỉ học.")).toBeTruthy();
    await fireEvent.press(screen.getByText("Đóng"));
    await fireEvent.press(screen.getByTestId("cal-2026-12-14"));
    expect(await screen.findByText("Buổi này chưa tới.")).toBeTruthy();
    await fireEvent.press(screen.getByText("Đóng"));
    await fireEvent.press(screen.getByTestId("cal-2026-12-07"));
    expect(await screen.findByText("Thầy điểm danh lúc 19:05")).toBeTruthy();
    expect(screen.getAllByText("Nghỉ không phép").length).toBeGreaterThan(0);
  });
  it("sang tháng trước gọi API đúng tháng; tháng trống có câu giải thích", async () => {
    api.attendance.mockResolvedValueOnce(attendance).mockResolvedValueOnce({ ...attendance, month: "2026-11", days: [], counts: { present: 0, late: 0, excused: 0, unexcused: 0 }, rate: null });
    await renderApp(<Attendance />);
    await screen.findByTestId("attended");
    // Lần đầu chưa chọn tháng → null (endpoint bỏ ?month=, server lấy tháng hiện tại); hồi quy: từng gửi "" → 400
    expect(api.attendance).toHaveBeenCalledWith("c1", null, expect.anything());
    await fireEvent.press(screen.getByTestId("prev-month"));
    await waitFor(() => expect(api.attendance).toHaveBeenLastCalledWith("c1", "2026-11", expect.anything()));
    await screen.findByTestId("attendance-empty");
    expect(screen.getByText("Tháng này chưa có buổi nào được điểm danh.")).toBeTruthy();
    expect(screen.getByTestId("next-month")).not.toBeDisabled();
  });
  it("mở từ Cần chú ý với ?day= → bảng chi tiết ngày đó", async () => {
    setParams({ day: "2026-12-07" });
    api.attendance.mockResolvedValue(attendance);
    await renderApp(<Attendance />);
    await screen.findByTestId("day-detail");
    expect(screen.getAllByText("Thứ 2, 07/12").length).toBeGreaterThan(0);
  });
  it("con học online → câu giải thích, không có lịch tháng", async () => {
    api.attendance.mockResolvedValue({ ...attendance, days: [] });
    await renderApp(<Attendance />, { children: [child2] });
    await screen.findByText("Bình học online nên không có điểm danh tại lớp.");
    expect(screen.queryByTestId("calendar")).toBeNull();
    expect(screen.queryByTestId("seg-leave")).toBeNull(); // học online không xin nghỉ
  });
});

describe("Bài và điểm", () => {
  const grades = {
    serverTime,
    courses: [{ id: "k", title: "Toán 12" }],
    average: 8.1,
    gradedCount: 1,
    pendingCount: 1,
    notDoneCount: 1,
    items: [
      { testId: "t1", lessonId: null, title: "Đề 12 – Hàm số", courseTitle: "Toán 12", kind: "HOMEWORK", dueAt: null, state: "graded", bestScore: 8.5, latestScore: 8.5, attempts: 1, firstSubmittedAt: "2026-12-04T10:00:00.000Z", latestSubmittedAt: "2026-12-04T10:00:00.000Z", onTime: null, pendingNew: false, submissions: [] },
      { testId: "t2", lessonId: null, title: "Đề 10 – Cực trị", courseTitle: "Toán 12", kind: "HOMEWORK", dueAt: "2026-12-05T14:00:00.000Z", state: "overdue", bestScore: null, latestScore: null, attempts: 0, firstSubmittedAt: null, latestSubmittedAt: null, onTime: null, pendingNew: false, submissions: [] },
      { testId: "t3", lessonId: null, title: "Đề 13", courseTitle: "Toán 12", kind: "EXAM", dueAt: null, state: "pending", bestScore: null, latestScore: null, attempts: 1, firstSubmittedAt: "2026-12-08T10:00:00.000Z", latestSubmittedAt: "2026-12-08T10:00:00.000Z", onTime: null, pendingNew: false, submissions: [] },
    ],
  };
  const homework = {
    serverTime,
    notSubmittedCount: 1,
    pendingCount: 0,
    items: [
      { lessonId: "l1", title: "Bài 12 – Hàm số", courseTitle: "Toán 12", dueAt: null, state: "passed", feedback: "Tốt", submittedAt: "2026-12-06T10:00:00.000Z", attachmentCount: 3, onTime: null, review: "FULL" },
      { lessonId: "l2", title: "Bài 14", courseTitle: "Toán 12", dueAt: "2026-12-12T14:00:00.000Z", state: "not_submitted", feedback: null, submittedAt: null, attachmentCount: 0, onTime: null, review: null },
    ],
  };
  it("mục Điểm số: điểm trung bình + bài đã chấm theo khoá; mục Bài tập: ba nút có đếm, danh sách gộp đúng thứ tự, lọc Chưa làm", async () => {
    api.grades.mockResolvedValue(grades);
    api.homework.mockResolvedValue(homework);
    await renderApp(<Work />);
    await screen.findByTestId("average");
    expect(screen.getByTestId("average")).toHaveTextContent("8,1");
    // Điểm số chỉ có bài đã chấm, gom theo khoá
    expect(screen.getAllByTestId(/^work-/).map((r) => r.props.testID)).toEqual(["work-h:l1", "work-t:t1"]);
    expect(screen.getByTestId("course-Toán 12")).toBeTruthy();
    expect(screen.queryByTestId("filter-todo")).toBeNull();
    await fireEvent.press(screen.getByTestId("seg-homework"));
    expect(screen.getByTestId("filter-todo")).toHaveTextContent("Chưa làm2bài");
    expect(screen.getByTestId("filter-pending")).toHaveTextContent("Chờ chấm1bài");
    expect(screen.getByTestId("filter-done")).toHaveTextContent("Đã chấm2bài");
    const rows = screen.getAllByTestId(/^work-/).map((r) => r.props.testID);
    expect(rows).toEqual(["work-t:t2", "work-h:l2", "work-t:t3", "work-h:l1", "work-t:t1"]);
    expect(screen.getByText("Đã quá hạn từ 05/12")).toBeTruthy();
    expect(screen.getByText("Hạn nộp: còn 3 ngày (đến 12/12)")).toBeTruthy();
    expect(screen.getByText("Đạt")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("filter-todo"));
    expect(screen.getAllByTestId(/^work-/).length).toBe(2);
    await fireEvent.press(screen.getByTestId("work-t:t2"));
    expect(router.push).toHaveBeenCalledWith("/test/t2");
    await fireEvent.press(screen.getByTestId("filter-todo"));
    expect(screen.getAllByTestId(/^work-/).length).toBe(5);
  });
  it("không có bài → câu trống cụ thể", async () => {
    api.grades.mockResolvedValue({ ...grades, average: null, gradedCount: 0, pendingCount: 0, notDoneCount: 0, items: [] });
    api.homework.mockResolvedValue({ ...homework, notSubmittedCount: 0, items: [] });
    await renderApp(<Work />);
    await screen.findByText("Chưa có bài nào được chấm. Bài có điểm sẽ xếp ở đây theo từng khoá học.");
    expect(screen.getByTestId("average")).toHaveTextContent("—");
    await fireEvent.press(screen.getByTestId("seg-homework"));
    expect(screen.getByText("Con chưa có bài nào. Khi thầy giao bài, bài sẽ hiện ở đây.")).toBeTruthy();
  });
});

describe("Tài khoản", () => {
  it("tên + SĐT che giữa, con đang theo dõi, bỏ theo dõi hỏi lại với nút 'Không, giữ lại', cỡ chữ đổi là thấy ngay", async () => {
    api.me.mockResolvedValue({ serverTime, parent, children: [child, child2] });
    api.removeChild.mockResolvedValue({ serverTime, ok: true });
    await renderApp(
      <>
        <Account />
        <T testID="probe">x</T>
      </>,
      { children: [child, child2] },
    );
    expect(screen.getByText("Số điện thoại: 091***678")).toBeTruthy();
    expect(screen.getByText("Lớp 12A1 · bạn là Mẹ")).toBeTruthy();
    const before = screen.getByTestId("probe").props.style;
    await fireEvent.press(screen.getByTestId("font-xlarge"));
    const after = screen.getByTestId("probe").props.style;
    const fs = (s: unknown) => (StyleSheet.flatten(s as never) as { fontSize: number }).fontSize;
    expect(fs(after)).toBeCloseTo(fs(before) * 1.25);
    await fireEvent.press(screen.getByTestId("unlink-c2"));
    expect(screen.getByText("Bỏ theo dõi Bình?")).toBeTruthy();
    expect(screen.getByText("Không, giữ lại")).toBeTruthy();
    await fireEvent.press(screen.getAllByText("Bỏ theo dõi").at(-1)!);
    await waitFor(() => expect(api.removeChild).toHaveBeenCalledWith("c2"));
    await waitFor(() => expect(screen.queryByTestId("child-c2")).toBeNull());
  });
  it("đăng xuất hỏi lại rồi gọi server và về Chào mừng", async () => {
    api.me.mockResolvedValue({ serverTime, parent, children: [child] });
    api.logout.mockResolvedValue({ serverTime, ok: true });
    await renderApp(<Account />);
    await fireEvent.press(screen.getByTestId("logout"));
    expect(screen.getByText("Đăng xuất khỏi app?")).toBeTruthy();
    await fireEvent.press(screen.getAllByText("Đăng xuất").at(-1)!);
    await waitFor(() => expect(api.logout).toHaveBeenCalled());
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/welcome"));
  });
});
