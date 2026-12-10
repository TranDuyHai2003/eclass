import { onlineManager } from "@tanstack/react-query";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import Home from "../app/(tabs)/index";
import { ApiError } from "@/api/client";
import { RemovedChildDialog } from "@/components/GateScreens";
import { qk } from "@/api/queries";
import { child, renderApp, router, summary } from "./helpers";

jest.mock("@/api/endpoints", () => ({ api: { summary: jest.fn(), config: jest.fn(), attendance: jest.fn(), grades: jest.fn(), homework: jest.fn(), leaves: jest.fn() } }));
const { api } = jest.requireMock("@/api/endpoints") as { api: { summary: jest.Mock } };

beforeEach(() => {
  jest.clearAllMocks();
});

describe("Lịch học (trang mở đầu, thay Trang chính)", () => {
  it("đã điểm danh hôm nay → tên trang, thẻ Hôm nay, ba nút tắt mở đúng chỗ, lịch tuần + buổi tới", async () => {
    api.summary.mockResolvedValue(summary());
    await renderApp(<Home />);
    expect(screen.getAllByTestId("skeleton").length).toBeGreaterThan(0);
    await screen.findByText("An đã có mặt ở lớp");
    expect(screen.getByTestId("page-title")).toHaveTextContent("Lịch học");
    expect(screen.getByTestId("page-head-sched")).toBeTruthy();
    expect(screen.getByText("Hôm nay · Thứ 4, 09/12")).toBeTruthy();
    expect(screen.getByText("Thầy điểm danh lúc 17:32")).toBeTruthy();
    expect(screen.queryByTestId("today-time")).toBeNull(); // đã điểm danh thì không vẽ giờ học nữa
    expect(screen.getByTestId("child-switch")).toHaveTextContent(/An · Lớp 12A1/);
    // không còn lưới ô mục / Cần chú ý của Trang chính
    expect(screen.queryByTestId("home-tiles")).toBeNull();
    expect(screen.queryByTestId("attention-list")).toBeNull();
    expect(screen.getByTestId("week-3")).toBeTruthy();
    expect(screen.getByTestId("next-session")).toHaveTextContent(/Buổi tới: .*11\/12 lúc 19:00/);
    await fireEvent.press(screen.getByTestId("quick-leave"));
    expect(router.push).toHaveBeenCalledWith("/leave");
    await fireEvent.press(screen.getByTestId("quick-message"));
    expect(router.push).toHaveBeenCalledWith("/messages");
    expect(screen.getByTestId("quick-call")).toHaveTextContent("Gọi thầy");
    await fireEvent.press(screen.getByTestId("bell"));
    expect(router.push).toHaveBeenCalledWith("/notifications");
  });

  it("hôm nay có buổi chưa điểm danh → giờ học chữ lớn + đếm ngược theo giờ máy chủ", async () => {
    api.summary.mockResolvedValue(
      summary({
        attendance: { ...summary().attendance!, today: null },
        schedule: { ...summary().schedule, next: { date: "2026-12-09", weekday: 3, startTime: "19:00", endTime: "21:00", mode: "OFFLINE", ongoing: false } },
      }),
    );
    await renderApp(<Home />);
    await screen.findByText("Hôm nay An có buổi học");
    expect(screen.getByTestId("today-time")).toHaveTextContent(/19:00.*21:00/);
    expect(screen.getByTestId("today-badge")).toHaveTextContent("Còn 1 giờ 30 phút"); // máy chủ 17:30 → 19:00
    expect(screen.getByText("Học tại lớp. Thầy điểm danh xong, app sẽ báo ở đây.")).toBeTruthy();
  });

  it("con online → không có nút Xin nghỉ; con mới → câu trống cụ thể", async () => {
    api.summary.mockResolvedValue(
      summary({
        child: { ...child, studentType: "ONLINE" },
        attendance: null,
        attention: [],
        grades: { average: null, gradedCount: 0, pendingCount: 0, notDoneCount: 0, latest: [] },
        homework: { notSubmittedCount: 0, overdueCount: 0, pendingCount: 0, latest: [] },
        schedule: { items: [], next: null, notice: null, overrides: [] },
      }),
    );
    await renderApp(<Home />);
    await screen.findByText("Chưa có lịch học của An");
    expect(screen.queryByTestId("quick-leave")).toBeNull();
    expect(screen.getByTestId("quick-message")).toBeTruthy();
    expect(screen.getByText("Chưa có lịch học. Khi thầy xếp lịch, app sẽ hiện ở đây.")).toBeTruthy();
    expect(screen.getByText(/Không có thay đổi lịch nào sắp tới/)).toBeTruthy();
  });

  it("mở lần đầu khi mất mạng với QueryClient THẬT: báo 'chưa có mạng' chứ không tạm dừng thử lại rồi hiện khung xương mãi", async () => {
    onlineManager.setOnline(false);
    try {
      api.summary.mockRejectedValue(new ApiError("NETWORK", "x"));
      await renderApp(<Home />, { online: false, realQueryClient: true });
      await screen.findByText("Điện thoại chưa có mạng", {}, { timeout: 3000 });
      expect(api.summary).toHaveBeenCalledTimes(1);
    } finally {
      onlineManager.setOnline(true);
    }
  });

  it("lỗi mạng chưa có dữ liệu → màn 'Điện thoại chưa có mạng' + Thử lại gọi lại API", async () => {
    api.summary.mockRejectedValueOnce(new ApiError("NETWORK", "x")).mockResolvedValueOnce(summary());
    await renderApp(<Home />, { online: false });
    await screen.findByText("Điện thoại chưa có mạng");
    expect(screen.getByText("Hãy bật Wi-Fi hoặc 4G rồi bấm Thử lại.")).toBeTruthy();
    await fireEvent.press(screen.getByText("Thử lại"));
    await screen.findByText("An đã có mặt ở lớp");
    expect(api.summary).toHaveBeenCalledTimes(2);
  });

  it("mất mạng khi đã có dữ liệu lần trước → dải vàng 'Không có mạng · đang hiện thông tin lúc …', dữ liệu cũ vẫn hiện", async () => {
    api.summary.mockRejectedValue(new ApiError("NETWORK", "x"));
    await renderApp(<Home />, { online: false, seed: (qc) => qc.setQueryData(qk.summary("c1"), summary()) });
    expect(await screen.findByTestId("offline-banner")).toHaveTextContent(/Không có mạng · đang hiện thông tin lúc \d\d:\d\d/);
    expect(screen.getByText("An đã có mặt ở lớp")).toBeTruthy();
    expect(screen.queryByTestId("error-state")).toBeNull();
  });

  it("làm mới lỗi khi đã có dữ liệu → dải đỏ 'Chưa lấy được thông tin mới.' + Thử lại", async () => {
    api.summary.mockRejectedValue(new ApiError("SERVER", "x", 500));
    await renderApp(<Home />, { seed: (qc) => qc.setQueryData(qk.summary("c1"), summary()) });
    expect(await screen.findByTestId("stale-banner")).toHaveTextContent(/Chưa lấy được thông tin mới./);
    expect(screen.getByText("An đã có mặt ở lớp")).toBeTruthy();
  });

  it("thầy gỡ con (CHILD_NOT_FOUND) → hộp báo tên con", async () => {
    api.summary.mockRejectedValue(new ApiError("CHILD_NOT_FOUND", "Không thấy", 404));
    await renderApp(
      <>
        <Home />
        <RemovedChildDialog />
      </>,
    );
    await waitFor(() => expect(screen.getByText("Thầy đã gỡ An khỏi tài khoản của bạn")).toBeTruthy());
  });
});
