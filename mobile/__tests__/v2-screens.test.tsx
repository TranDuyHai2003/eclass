/** Đợt 2–3, màn hình: Thầy nhắn (gửi, đã đọc), Thông báo (đọc hết, mở đúng màn, đổi con), Xin nghỉ trong Đi học, thẻ mới ở Trang chính, Học phí */
import { fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import Messages from "../app/(tabs)/messages";
import Notifications from "../app/notifications";
import Attendance from "../app/(tabs)/attendance";
import Home from "../app/(tabs)/index";
import Fees from "../app/fees";
import { child, child2, renderApp, router, serverTime, setParams, summary } from "./helpers";

jest.mock("@/api/endpoints", () => ({
  api: {
    me: jest.fn(),
    messages: jest.fn(),
    sendMessage: jest.fn(),
    readMessages: jest.fn(),
    notifications: jest.fn(),
    readNotifications: jest.fn(),
    attendance: jest.fn(),
    grades: jest.fn(),
    homework: jest.fn(),
    leaves: jest.fn(),
    createLeave: jest.fn(),
    cancelLeave: jest.fn(),
    attendanceHistory: jest.fn(),
    summary: jest.fn(),
    fees: jest.fn(),
    config: jest.fn(),
  },
}));
const { api } = jest.requireMock("@/api/endpoints") as { api: Record<string, jest.Mock> };

beforeEach(() => {
  jest.clearAllMocks();
  setParams({});
  api.me.mockResolvedValue({ serverTime, parent: { id: "p1", name: "Mẹ", phone: "0912345678", mustChangePassword: false }, children: [child], unread: { notifications: 2, messages: 1 } });
  api.readMessages.mockResolvedValue({ ok: true, serverTime, unread: { notifications: 2, messages: 0 } });
  api.readNotifications.mockResolvedValue({ ok: true, serverTime, unread: { notifications: 0, messages: 1 } });
});

describe("Thầy nhắn", () => {
  it("hiện tin hai phía, mở màn → đánh dấu đã đọc; gửi tin → hiện ngay bên phải; trống → hướng dẫn", async () => {
    api.messages.mockResolvedValue({
      serverTime,
      items: [
        { id: "m2", from: "TEACHER", text: "Được em nhé", at: "2026-12-09T09:00:00.000Z", read: false },
        { id: "m1", from: "PARENT", text: "Thầy ơi mai con nghỉ", at: "2026-12-09T08:00:00.000Z", read: true },
      ],
      nextBefore: null,
    });
    api.sendMessage.mockResolvedValue({ serverTime, message: { id: "m3", from: "PARENT", text: "Cảm ơn thầy", at: "2026-12-09T10:00:00.000Z", read: false } });
    await renderApp(<Messages />);
    expect(await screen.findByText("Được em nhé")).toBeTruthy();
    expect(screen.getByText("Thầy ơi mai con nghỉ")).toBeTruthy();
    await waitFor(() => expect(api.readMessages).toHaveBeenCalled());
    await fireEvent.press(screen.getByTestId("open-announcements"));
    expect(router.push).toHaveBeenCalledWith("/announcements");
    await fireEvent.changeText(screen.getByTestId("message-input"), "Cảm ơn thầy");
    await fireEvent.press(screen.getByTestId("message-send"));
    await waitFor(() => expect(api.sendMessage).toHaveBeenCalledWith("Cảm ơn thầy"));
    expect(await screen.findByText("Cảm ơn thầy")).toBeTruthy();
    expect(screen.getAllByTestId("msg-PARENT").length).toBe(2);
  });
  it("chưa có tin → câu hướng dẫn + nút gọi", async () => {
    api.messages.mockResolvedValue({ serverTime, items: [], nextBefore: null });
    await renderApp(<Messages />);
    expect(await screen.findByTestId("messages-empty")).toBeTruthy();
  });
});

describe("Thông báo", () => {
  it("nhóm theo ngày, chưa đọc có chấm, mở màn → đọc hết; bấm → mở đúng màn và đổi con", async () => {
    api.notifications.mockResolvedValue({
      serverTime,
      items: [
        { id: "n1", studentId: "c2", type: "graded", title: "Bình được 9 điểm: Đề 5", body: "Bấm để xem", data: { screen: "test", id: "t5" }, at: "2026-12-09T09:00:00.000Z", read: false },
        { id: "n2", studentId: null, type: "announcement", title: "Thầy thông báo: Nghỉ Tết", body: "Từ 25/01", data: { screen: "announcement", id: "a1" }, at: "2026-12-08T09:00:00.000Z", read: true },
      ],
      nextBefore: null,
    });
    const r = await renderApp(<Notifications />, { children: [child, child2] });
    expect(await screen.findByText("Bình được 9 điểm: Đề 5")).toBeTruthy();
    expect(screen.getByText("Hôm nay")).toBeTruthy();
    expect(screen.getByText("Hôm qua")).toBeTruthy();
    await waitFor(() => expect(api.readNotifications).toHaveBeenCalledWith("all"));
    await fireEvent.press(screen.getByTestId("notif-n1"));
    expect(router.push).toHaveBeenCalledWith("/test/t5");
    await fireEvent.press(screen.getByTestId("notif-n2"));
    expect(router.push).toHaveBeenCalledWith("/announcements?open=a1");
    r.unmount();
  });
});

const attendance = {
  serverTime,
  month: "2026-12",
  today: "2026-12-09",
  days: [],
  counts: { present: 0, late: 0, excused: 0, unexcused: 0 },
  rate: null,
  schedule: {
    items: [{ weekday: 3, startTime: "19:00", endTime: "21:00", mode: "OFFLINE" }],
    next: null,
    notice: null,
    overrides: [{ day: "2026-12-16", kind: "CANCELLED", startTime: null, endTime: null, mode: null, note: "Thầy đi họp" }],
  },
  leaves: [],
};

describe("Đi học: xin nghỉ, lịch nghỉ, biểu đồ", () => {
  it("lịch nêu ngày nghỉ; mở tấm xin nghỉ, chọn ngày + lý do, gửi → thông báo đã gửi; rút đơn chờ duyệt", async () => {
    api.attendance.mockResolvedValue(attendance);
    api.leaves.mockResolvedValue({ serverTime, items: [{ id: "l0", day: "2026-12-23", reason: "Việc gia đình", note: null, status: "PENDING", teacherNote: null, createdAt: serverTime, decidedAt: null }], allowedDays: ["2026-12-10", "2026-12-23"], reasons: ["Con ốm", "Việc gia đình", "Lý do khác"] });
    api.attendanceHistory.mockResolvedValue({ serverTime, months: [{ month: "2026-11", counts: { present: 3, late: 1, excused: 0, unexcused: 1 }, rate: 80, markedCount: 5 }, { month: "2026-12", counts: { present: 0, late: 0, excused: 0, unexcused: 0 }, rate: null, markedCount: 0 }] });
    api.createLeave.mockResolvedValue({ serverTime, leave: { id: "l1", day: "2026-12-10", reason: "Con ốm", note: "Sốt", status: "PENDING", teacherNote: null, createdAt: serverTime, decidedAt: null } });
    api.cancelLeave.mockResolvedValue({ ok: true, serverTime });
    await renderApp(<Attendance />);
    expect(within(await screen.findByTestId("history-card")).getByText(/1 tháng qua An đi 4\/5 buổi \(80%\)/)).toBeTruthy();
    // Ô ngày nghỉ bấm → giải thích
    await fireEvent.press(screen.getByTestId("cal-2026-12-16"));
    expect(await screen.findByText("Thầy báo lớp nghỉ hôm này: Thầy đi họp")).toBeTruthy();
    await fireEvent.press(screen.getByText("Đóng"));
    // Mục Lịch học: lớp nghỉ sắp tới
    await fireEvent.press(screen.getByTestId("seg-schedule"));
    expect(await screen.findByTestId("override-2026-12-16")).toHaveTextContent("Lớp nghỉ Thứ 4, 16/12 (Thầy đi họp)");
    // Mục Xin nghỉ: đơn chờ duyệt có số trên thanh chọn
    expect(screen.getByTestId("seg-leave")).toHaveTextContent(/Xin nghỉ1/);
    await fireEvent.press(screen.getByTestId("seg-leave"));
    expect(within(await screen.findByTestId("leave-l0")).getByText(/đang chờ thầy duyệt/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId("leave-open"));
    await fireEvent.press(await screen.findByTestId("leave-submit"));
    expect(await screen.findByText("Hãy chọn ngày nghỉ.")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("leave-day-2026-12-10"));
    await fireEvent.press(screen.getByTestId("leave-reason-Con ốm"));
    await fireEvent.changeText(screen.getByTestId("leave-note"), "Sốt");
    await fireEvent.press(screen.getByTestId("leave-submit"));
    await waitFor(() => expect(api.createLeave).toHaveBeenCalledWith("c1", { day: "2026-12-10", reason: "Con ốm", note: "Sốt" }));
    expect(await screen.findByTestId("leave-sent")).toHaveTextContent(/Đã gửi đơn xin nghỉ Thứ 5, 10\/12/);
    // Rút đơn
    await fireEvent.press(screen.getByTestId("leave-cancel-l0"));
    await fireEvent.press(await screen.findByTestId("dialog-confirm"));
    await waitFor(() => expect(api.cancelLeave).toHaveBeenCalledWith("c1", "l0"));
  });
});

describe("Trang chính: thẻ mới", () => {
  it("thông báo chưa xem, nhận xét, học phí quá hạn trong Cần chú ý; chuông có số", async () => {
    api.summary.mockResolvedValue(
      summary({
        announcement: { id: "a1", title: "Nghỉ Tết", body: "Từ 25/01 tới 02/02", pinned: true, className: null, at: serverTime, read: false },
        remark: { id: "r1", period: "2026-11", content: "An tiến bộ rõ, cần luyện thêm hình học.", createdAt: serverTime, updatedAt: serverTime },
        fee: { id: "f1", month: "2026-12", amount: 1500000, paidAmount: 0, dueDay: "2026-12-05", note: null, paidAt: null, status: "overdue" },
        attention: [{ level: "red", type: "fee_overdue", title: "Học phí tháng 12/2026 đã quá hạn", detail: "1.500.000 ₫ · hạn 05/12/2026", ref: { kind: "fee", id: "f1" } }],
        unread: { notifications: 2, messages: 1 },
      }),
    );
    await renderApp(<Home />);
    expect(within(await screen.findByTestId("home-announcement")).getByText("Nghỉ Tết")).toBeTruthy();
    expect(within(screen.getByTestId("home-remark")).getByText("Thầy nhận xét tháng 11/2026")).toBeTruthy();
    expect(screen.getByTestId("home-tile-fee")).toHaveTextContent(/Còn 1\.500\.000 đ · hạn 05\/12\/2026/);
    expect(screen.getByTestId("home-tile-announcements")).toHaveTextContent(/Nghỉ Tết/);
    expect(await screen.findByTestId("bell-badge")).toHaveTextContent("2");
    await fireEvent.press(screen.getByText("Học phí tháng 12/2026 đã quá hạn"));
    expect(router.push).toHaveBeenCalledWith("/fees");
    await fireEvent.press(screen.getByTestId("bell"));
    expect(router.push).toHaveBeenCalledWith("/notifications");
  });
});

describe("Học phí", () => {
  it("tổng còn phải đóng, từng tháng với trạng thái", async () => {
    api.fees.mockResolvedValue({
      serverTime,
      unpaidTotal: 1500000,
      items: [
        { id: "f2", month: "2026-12", amount: 1500000, paidAmount: 0, dueDay: "2026-12-12", note: "Chuyển khoản cũng được", paidAt: null, status: "due_soon" },
        { id: "f1", month: "2026-11", amount: 1500000, paidAmount: 1500000, dueDay: "2026-11-10", note: null, paidAt: "2026-11-08T03:00:00.000Z", status: "paid" },
      ],
    });
    await renderApp(<Fees />);
    expect(await screen.findByTestId("fees-unpaid")).toHaveTextContent("1.500.000 đ");
    expect(within(screen.getByTestId("fee-2026-12")).getByText("Sắp tới hạn")).toBeTruthy();
    expect(within(screen.getByTestId("fee-2026-12")).getByText("Thầy ghi: Chuyển khoản cũng được")).toBeTruthy();
    expect(within(screen.getByTestId("fee-2026-11")).getByText("Thầy ghi nhận ngày 08/11/2026")).toBeTruthy();
  });
});
