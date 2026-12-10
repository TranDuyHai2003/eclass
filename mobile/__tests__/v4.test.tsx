/** Đợt 4 (note app v3.0): cổng thông báo, báo lý do sau buổi vắng, lớp về muộn, thẻ 3 dòng, học phí QR + "Tôi vừa chuyển khoản", ẩn học phí */
import { fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import Home from "../app/(tabs)/index";
import Account from "../app/(tabs)/account";
import Absence from "../app/absence";
import Pickup from "../app/pickup/[id]";
import Fees, { claimLocked } from "../app/fees";
import { NotificationGate } from "../src/components/NotificationGate";
import { notificationGate } from "@/lib/notification-gate";
import { hrefOf } from "@/lib/push";
import { summaryLines } from "@/lib/summary-lines";
import { pronouns } from "@/shared/pronouns";
import { child, renderApp, router, serverTime, setParams, summary } from "./helpers";
import type { PickupItem } from "@/shared/parent-api";

jest.mock("@/api/endpoints", () => ({
  api: {
    me: jest.fn(),
    summary: jest.fn(),
    fees: jest.fn(),
    claimFee: jest.fn(),
    explainAbsence: jest.fn(),
    pickup: jest.fn(),
    replyPickup: jest.fn(),
    config: jest.fn(),
    unregisterDevice: jest.fn(),
    attendance: jest.fn(),
    grades: jest.fn(),
    homework: jest.fn(),
    leaves: jest.fn(),
  },
}));
const { api } = jest.requireMock("@/api/endpoints") as { api: Record<string, jest.Mock> };

const pickup: PickupItem = { id: "pk1", className: "12A1", day: "2026-12-09", minutes: 15, endTime: "21:15", originalEndTime: "21:00", note: null, at: "2026-12-09T13:00:00.000Z", myReply: null, childFirstName: "An" };

beforeEach(() => {
  jest.clearAllMocks();
  setParams({});
});

describe("Hàm thuần Đợt 4", () => {
  it("cổng thông báo: Android chặn tới khi cấp quyền; iOS được 'Để sau'; thiết bị không push → không chặn", () => {
    expect(notificationGate({ state: "undetermined", platform: "android", canPush: true, skipped: false })).toBe("ask");
    expect(notificationGate({ state: "denied", platform: "android", canPush: true, skipped: true })).toBe("settings");
    expect(notificationGate({ state: "denied", platform: "ios", canPush: true, skipped: true })).toBe("none");
    expect(notificationGate({ state: "undetermined", platform: "ios", canPush: true, skipped: false })).toBe("ask");
    expect(notificationGate({ state: "granted", platform: "android", canPush: true, skipped: false })).toBe("none");
    expect(notificationGate({ state: "unavailable", platform: "android", canPush: true, skipped: false })).toBe("none");
    expect(notificationGate({ state: "undetermined", platform: "android", canPush: false, skipped: false })).toBe("none");
    expect(notificationGate({ state: null, platform: "android", canPush: true, skipped: false })).toBe("none");
  });
  it("hrefOf: absence / pickup / digest", () => {
    expect(hrefOf({ screen: "absence", day: "2026-12-09" })).toBe("/absence?day=2026-12-09");
    expect(hrefOf({ screen: "absence" })).toBe("/attendance");
    expect(hrefOf({ screen: "pickup", id: "pk1" })).toBe("/pickup/pk1");
    expect(hrefOf({ screen: "digest" })).toBe("/notifications");
  });
  it("xưng hô theo quan hệ", () => {
    expect(pronouns("Mẹ")).toEqual({ you: "chị", me: "em", senior: false });
    expect(pronouns("Bố").you).toBe("anh");
    expect(pronouns("Bà")).toEqual({ you: "bà", me: "cháu", senior: true });
    expect(pronouns(null).you).toBe("cô chú");
  });
  it("thẻ 3 dòng: đi học · bài tập · học phí (ẩn khi không được xem)", () => {
    const l = summaryLines(summary({ fee: { id: "f1", month: "2026-12", amount: 1500000, paidAmount: 500000, dueDay: "2026-12-15", note: null, paidAt: null, status: "due_soon" } }));
    expect(l.map((x) => x.key)).toEqual(["attendance", "work", "fee"]);
    expect(l[0].value).toBe("3/4 buổi tháng này · 1 nghỉ không phép");
    expect(l[0].tone).toBe("red");
    expect(l[1].value).toBe("3 bài chưa làm · 1 quá hạn");
    expect(l[2].value).toBe("Còn 1.000.000 đ · hạn 15/12/2026");
    expect(l[2].tone).toBe("amber");
    const ok = summaryLines(summary({ attendance: { ...summary().attendance!, counts: { present: 4, late: 0, excused: 0, unexcused: 0 } }, grades: { ...summary().grades, notDoneCount: 0 }, homework: { notSubmittedCount: 0, overdueCount: 0, pendingCount: 0, latest: [] } }));
    expect(ok.map((x) => x.tone)).toEqual(["green", "green", "green"]);
    expect(ok[1].value).toBe("Đã làm hết");
    expect(summaryLines(summary({ child: { ...child, canViewBilling: false } })).map((x) => x.key)).toEqual(["attendance", "work"]);
    expect(summaryLines(summary({ attendance: null })).find((x) => x.key === "attendance")!.value).toBe("Học online, không điểm danh");
  });
  it("claimLocked: khoá 24 giờ sau khi báo", () => {
    const now = Date.parse("2026-12-09T10:00:00.000Z");
    expect(claimLocked({ claimedAt: null }, now)).toBe(false);
    expect(claimLocked({ claimedAt: "2026-12-09T09:00:00.000Z" }, now)).toBe(true);
    expect(claimLocked({ claimedAt: "2026-12-08T09:00:00.000Z" }, now)).toBe(false);
  });
});

describe("Màn cổng thông báo", () => {
  it("chưa hỏi → nút Bật thông báo; iOS (mặc định trong jest-expo) có dòng Để sau", async () => {
    const onAsk = jest.fn();
    const onSkip = jest.fn();
    await renderApp(<NotificationGate mode="ask" childName="An" busy={false} onAsk={onAsk} onRecheck={jest.fn()} onSkip={onSkip} />);
    expect(screen.getByText("Bật thông báo để không lỡ việc của An")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("gate-ask"));
    expect(onAsk).toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId("gate-skip"));
    expect(onSkip).toHaveBeenCalled();
  });
  it("bị tắt → Mở Cài đặt + 'Tôi đã bật, kiểm tra lại'", async () => {
    const onRecheck = jest.fn();
    await renderApp(<NotificationGate mode="settings" childName="An" busy={false} onAsk={jest.fn()} onRecheck={onRecheck} onSkip={jest.fn()} />);
    expect(screen.getByTestId("gate-settings")).toBeTruthy();
    expect(screen.queryByTestId("gate-ask")).toBeNull();
    await fireEvent.press(screen.getByTestId("gate-recheck"));
    expect(onRecheck).toHaveBeenCalled();
  });
});

describe("Báo lý do sau buổi vắng", () => {
  it("3 nút to; bấm 'ốm' → gọi API với lý do, hiện thầy đã ghi nghỉ có phép; xưng hô theo quan hệ", async () => {
    setParams({ day: "2026-12-09" });
    api.explainAbsence.mockResolvedValue({ ok: true, serverTime, leave: { id: "l1" } });
    await renderApp(<Absence />);
    expect(screen.getByText(/Chị ơi, hôm nay thầy chưa thấy An ở lớp/)).toBeTruthy();
    expect(screen.getByTestId("absence-Con ốm")).toBeTruthy();
    expect(screen.getByTestId("absence-Việc gia đình")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("absence-Con ốm"));
    await waitFor(() => expect(api.explainAbsence).toHaveBeenCalledWith("c1", { day: "2026-12-09", reason: "Con ốm" }));
    expect(await screen.findByTestId("absence-done")).toBeTruthy();
    expect(screen.getByText(/Thầy đã ghi An nghỉ có phép/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId("absence-home"));
    expect(router.replace).toHaveBeenCalledWith("/");
  });
  it("'Nhắn với thầy' → khung chat; lỗi API hiện câu báo", async () => {
    setParams({ day: "2026-12-09" });
    api.explainAbsence.mockRejectedValue(new Error("mạng"));
    await renderApp(<Absence />, { children: [{ ...child, relation: "Bà" }] });
    expect(screen.getByText(/Bà ơi, hôm nay thầy chưa thấy An/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId("absence-message"));
    expect(router.push).toHaveBeenCalledWith("/messages");
    await fireEvent.press(screen.getByTestId("absence-Việc gia đình"));
    expect(await screen.findByTestId("absence-error")).toBeTruthy();
    expect(screen.queryByTestId("absence-done")).toBeNull();
  });
  it("không có ?day → hướng dẫn mở lịch", async () => {
    await renderApp(<Absence />);
    expect(screen.getByText("Xem lịch đi học")).toBeTruthy();
    expect(screen.queryByTestId("absence-Con ốm")).toBeNull();
  });
});

describe("Lớp về muộn", () => {
  it("màn /pickup/[id]: giờ ra cổng mới, 2 nút một chạm; bấm → gọi API, hiện đã trả lời", async () => {
    setParams({ id: "pk1" });
    api.pickup.mockResolvedValue({ serverTime, pickup });
    api.replyPickup.mockResolvedValue({ serverTime, pickup: { ...pickup, myReply: "WAITING" } });
    await renderApp(<Pickup />);
    expect(await screen.findByTestId("pickup-end")).toHaveTextContent(/Tan lúc 21:15/);
    expect(screen.getByText(/LỚP 12A1 VỀ MUỘN 15 PHÚT/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId("pickup-waiting"));
    await waitFor(() => expect(api.replyPickup).toHaveBeenCalledWith("pk1", "WAITING"));
    expect(await screen.findByTestId("pickup-replied")).toHaveTextContent(/Xe đang đợi sẵn ở cổng/);
  });
  it("Trang chính: có thông báo về muộn hôm nay → thẻ hiện trên cùng với 2 nút", async () => {
    api.summary.mockResolvedValue(summary({ pickup }));
    await renderApp(<Home />);
    expect(await screen.findByTestId("pickup-card")).toBeTruthy();
    expect(screen.getByTestId("pickup-ok")).toBeTruthy();
    expect(screen.getByTestId("pickup-waiting")).toBeTruthy();
  });
  it("Trang chính: thông báo về muộn của ngày khác → không hiện", async () => {
    api.summary.mockResolvedValue(summary({ pickup: { ...pickup, day: "2026-12-08" } }));
    await renderApp(<Home />);
    expect(await screen.findByTestId("home-tiles")).toBeTruthy();
    expect(screen.queryByTestId("pickup-card")).toBeNull();
  });
});

describe("Trang chính Đợt 4", () => {
  it("ô mục bấm mở đúng mục; hôm nay nghỉ không phép → nút báo lý do", async () => {
    const s = summary({ attendance: { ...summary().attendance!, today: { day: "2026-12-09", slot: 1, status: "ABSENT_UNEXCUSED", note: null, markedAt: "2026-12-09T12:05:00.000Z" } } });
    api.summary.mockResolvedValue(s);
    await renderApp(<Home />);
    const lines = await screen.findByTestId("home-tiles");
    expect(within(lines).getByText("3/4 buổi tháng này · 1 nghỉ không phép")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("home-tile-work"));
    expect(router.push).toHaveBeenCalledWith(expect.stringMatching(/^\/work\?tab=homework&t=\d+$/));
    await fireEvent.press(screen.getByTestId("home-explain"));
    expect(router.push).toHaveBeenCalledWith("/absence?day=2026-12-09");
  });
  it("không được xem học phí → không có dòng/thẻ học phí ở Trang chính", async () => {
    const hidden = { ...child, canViewBilling: false };
    api.summary.mockResolvedValue(summary({ child: hidden, fee: { id: "f1", month: "2026-12", amount: 1500000, paidAmount: 0, dueDay: "2026-12-15", note: null, paidAt: null, status: "due_soon" } }));
    await renderApp(<Home />, { children: [hidden] });
    await screen.findByTestId("home-tiles");
    expect(screen.queryByTestId("home-tile-fee")).toBeNull();
    expect(screen.queryByTestId("home-fee")).toBeNull();
  });
  it("không được xem học phí → Tài khoản không có dòng Học phí", async () => {
    const hidden = { ...child, canViewBilling: false };
    await renderApp(<Account />, { children: [hidden] });
    expect(screen.queryByTestId("open-fees")).toBeNull();
    expect(screen.getByTestId("open-announcements-account")).toBeTruthy();
  });
});

describe("Học phí Đợt 4", () => {
  const fee = { id: "f1", month: "2026-12", amount: 1500000, paidAmount: 0, dueDay: "2026-12-15", note: null, paidAt: null, status: "due_soon" as const, claimedAt: null, transferContent: "TDHT1226 AN C1XY", qrUrl: "https://img.vietqr.io/image/VCB-0123-compact2.png?amount=1500000", attended: 6, sessions: 8 };
  it("có tài khoản: hiện nội dung chuyển khoản, mã QR, số buổi; 'Tôi vừa chuyển khoản' → khoá và báo đã gửi", async () => {
    api.fees.mockResolvedValue({ serverTime, items: [fee], unpaidTotal: 1500000, bank: { bankCode: "VCB", account: "0123456789", holder: "TRAN DUY HAI" } });
    api.claimFee.mockResolvedValue({ serverTime, fee: { ...fee, claimedAt: "2026-12-09T10:31:00.000Z" } });
    await renderApp(<Fees />);
    expect(await screen.findByTestId("fees-bank")).toHaveTextContent(/TRAN DUY HAI/);
    expect(screen.getByTestId("fee-2026-12-content")).toHaveTextContent(/TDHT1226 AN C1XY/);
    expect(screen.getByTestId("fee-2026-12-qr")).toBeTruthy();
    expect(screen.getByTestId("fee-2026-12-sessions")).toHaveTextContent(/Đã học 6\/8 buổi/);
    await fireEvent.press(screen.getByTestId("fee-2026-12-claim"));
    await waitFor(() => expect(api.claimFee).toHaveBeenCalledWith("c1", "f1"));
    expect(await screen.findByTestId("fee-2026-12-claimed")).toHaveTextContent(/Đã báo thầy/);
    expect(screen.queryByTestId("fee-2026-12-claim")).toBeNull();
  });
  it("đã báo trong 24 giờ → không có nút; không có tài khoản → không QR", async () => {
    api.fees.mockResolvedValue({ serverTime, items: [{ ...fee, claimedAt: "2026-12-09T08:00:00.000Z", transferContent: null, qrUrl: null }], unpaidTotal: 1500000, bank: null });
    await renderApp(<Fees />);
    expect(await screen.findByTestId("fee-2026-12-claimed")).toBeTruthy();
    expect(screen.queryByTestId("fee-2026-12-claim")).toBeNull();
    expect(screen.queryByTestId("fees-bank")).toBeNull();
    expect(screen.queryByTestId("fee-2026-12-qr")).toBeNull();
  });
  it("bị ẩn học phí → câu giải thích, không có số tiền", async () => {
    api.fees.mockResolvedValue({ serverTime, items: [], unpaidTotal: 0, hidden: true, bank: null });
    await renderApp(<Fees />);
    expect(await screen.findByTestId("fees-hidden")).toBeTruthy();
    expect(screen.queryByTestId("fees-unpaid")).toBeNull();
  });
});
