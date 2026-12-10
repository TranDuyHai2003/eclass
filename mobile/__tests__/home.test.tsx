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

describe("Trang chính", () => {
  it("đã điểm danh hôm nay → câu Hôm nay xanh, Cần chú ý đỏ lên đầu, bài đã chấm, đi học 3 / 4 buổi", async () => {
    api.summary.mockResolvedValue(summary());
    await renderApp(<Home />);
    expect(screen.getAllByTestId("skeleton").length).toBeGreaterThan(0);
    await screen.findByText("An đã có mặt ở lớp");
    expect(screen.getByText("Hôm nay · Thứ 4, 09/12")).toBeTruthy();
    expect(screen.getByTestId("greeting")).toHaveTextContent("Chào chị Hoa");
    expect(screen.getByText("Thầy điểm danh lúc 17:32")).toBeTruthy();
    const list = screen.getByTestId("attention-list");
    expect(list).toBeTruthy();
    expect(screen.getByText("Nghỉ không phép · Thứ 2, 07/12")).toBeTruthy();
    expect(screen.getByText("Chưa làm: Đề 10 – Cực trị")).toBeTruthy();
    expect(screen.getByText("Sắp hết hạn: Đề 14")).toBeTruthy();
    expect(screen.getByText("8,5")).toBeTruthy();
    expect(screen.getByTestId("home-tile-grades")).toHaveTextContent(/Trung bình 8,1 · 5 bài · 1 chờ chấm/);
    expect(screen.getByTestId("home-tile-attendance")).toHaveTextContent(/3\/4 buổi tháng này · 1 nghỉ không phép/);
    expect(screen.getByTestId("home-tile-schedule")).toHaveTextContent(/Buổi tới: Thứ 6, 11\/12 · 19:00/);
    expect(screen.getByTestId("home-tile-work")).toHaveTextContent(/3 bài chưa làm · 1 quá hạn/);
    expect(screen.getByText("Thầy điểm danh lúc 17:32")).toBeTruthy();
    expect(screen.getByTestId("call-teacher")).toHaveTextContent("Gọi thầy 024 8999 8668");
  });

  it("bấm dòng Cần chú ý mở đúng chi tiết", async () => {
    api.summary.mockResolvedValue(summary());
    await renderApp(<Home />);
    await fireEvent.press(await screen.findByText("Chưa làm: Đề 10 – Cực trị"));
    expect(router.push).toHaveBeenCalledWith("/test/t10");
    await fireEvent.press(screen.getByText("Nghỉ không phép · Thứ 2, 07/12"));
    expect(router.push).toHaveBeenCalledWith(expect.stringMatching(/^\/attendance\?day=2026-12-07&t=\d+$/)); // t: bấm lại cùng ngày vẫn mở
  });

  it("không có gì cần chú ý → ✓; con online → câu giải thích; con mới → câu trống cụ thể", async () => {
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
    await screen.findByTestId("attention-none");
    expect(screen.getByText("Không có gì cần chú ý")).toBeTruthy();
    expect(screen.getByTestId("home-tile-attendance")).toHaveTextContent(/Học online, không điểm danh/);
    expect(screen.getByText("Con chưa có bài nào. Khi thầy giao bài, bài sẽ hiện ở đây.")).toBeTruthy();
    expect(screen.getByText("Chưa có lịch học của An")).toBeTruthy();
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
