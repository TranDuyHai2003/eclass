/** Điểm vào + màn Đăng nhập phụ huynh chỉ bằng số điện thoại + màn "Chưa có con nào" (PLAN-dang-nhap-sdt) */
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import Login from "../app/login";
import Index from "../app/index";
import NoChild from "../app/no-child";
import DeleteAccount from "../app/delete-account";
import { ApiError } from "@/api/client";
import { child, parent, renderApp, router, serverTime, setParams } from "./helpers";

jest.mock("@/api/endpoints", () => ({ api: { login: jest.fn(), webLogin: jest.fn(), me: jest.fn(), config: jest.fn(), logout: jest.fn(), deleteMe: jest.fn() } }));
const { api } = jest.requireMock("@/api/endpoints") as { api: Record<string, jest.Mock> };

beforeEach(() => {
  jest.clearAllMocks();
  setParams({});
});

describe("Điểm vào", () => {
  it("chưa đăng nhập → Đăng nhập chung; chưa có con → Chưa có con nào; đủ → Lịch học", async () => {
    await renderApp(<Index />, { token: null, parent: null, children: [] });
    expect(screen.getByTestId("redirect")).toHaveTextContent("/login");
    await renderApp(<Index />, { children: [] });
    expect(screen.getAllByTestId("redirect").at(-1)).toHaveTextContent("/no-child");
    await renderApp(<Index />);
    expect(screen.getAllByTestId("redirect").at(-1)).toHaveTextContent("/(tabs)");
  });
});

describe("Đăng nhập phụ huynh chỉ bằng số điện thoại", () => {
  it("gõ số điện thoại: không có ô mật khẩu; gửi số + tên máy, không gửi mật khẩu; lần đầu → về gốc rồi mở Hướng dẫn", async () => {
    api.login.mockResolvedValue({ serverTime, token: "tdp_x", parent, mustChangePassword: false });
    api.me.mockResolvedValue({ serverTime, parent, children: [child], unread: { notifications: 0, messages: 0 } });
    await renderApp(<Login />, { token: null, parent: null, children: [], guideSeen: false });
    await fireEvent.changeText(screen.getByTestId("login-id"), "0912 345 678");
    expect(screen.queryByTestId("password")).toBeNull();
    expect(screen.getByTestId("login-help")).toHaveTextContent(/Nhập số điện thoại đã đăng ký với thầy/);
    await fireEvent.press(screen.getByTestId("login-submit"));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/"));
    expect(api.login).toHaveBeenCalledWith({ phone: "0912345678", deviceName: expect.any(String) });
    expect(api.login.mock.calls[0][0]).not.toHaveProperty("password");
    expect(router.push).toHaveBeenCalledWith("/guide");
  });

  it("số chưa có / máy học sinh → lời máy chủ trong dải đỏ + nút Gọi thầy to ngay dưới; gõ lại thì lỗi tắt", async () => {
    api.login.mockRejectedValueOnce(new ApiError("AUTH_INVALID", "Số này chưa có trong danh sách phụ huynh của thầy. Kiểm tra lại số, hoặc gọi thầy để thêm số.", 401));
    await renderApp(<Login />, { token: null, parent: null, children: [] });
    await fireEvent.changeText(screen.getByTestId("login-id"), "0912345678");
    await fireEvent.press(screen.getByTestId("login-submit"));
    await screen.findByText(/chưa có trong danh sách phụ huynh/);
    api.login.mockRejectedValueOnce(new ApiError("DEVICE_BLOCKED", "Máy này đã dùng để học bằng tài khoản học sinh nên không mở được phần phụ huynh. Hãy đăng nhập trên điện thoại của bố mẹ.", 403));
    await fireEvent.press(screen.getByTestId("login-submit"));
    await screen.findByText(/tài khoản học sinh nên không mở được phần phụ huynh/);
    expect(screen.getAllByTestId("call-teacher")).toHaveLength(1);
    expect(screen.getByTestId("call-teacher")).toHaveTextContent("Gọi thầy 024 8999 8668");
    expect(screen.getByTestId("call-teacher")).not.toHaveTextContent(/Chưa vào được/);
    expect(router.replace).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByTestId("login-id"), "091234567");
    expect(screen.queryByTestId("login-error")).toBeNull();
    expect(screen.getByTestId("call-teacher")).toHaveTextContent("Chưa vào được? Gọi thầy 024 8999 8668");
  });

  it("lỗi mạng khi gõ số → chữ đỏ thường, vẫn một nút gọi thầy nhỏ", async () => {
    api.login.mockRejectedValueOnce(new Error("network"));
    await renderApp(<Login />, { token: null, parent: null, children: [] });
    await fireEvent.changeText(screen.getByTestId("login-id"), "0912345678");
    await fireEvent.press(screen.getByTestId("login-submit"));
    await screen.findByText("Chưa đăng nhập được. Hãy thử lại.");
    expect(screen.getByTestId("call-teacher")).toHaveTextContent(/^Chưa vào được\? Gọi thầy/);
  });

  it("gõ email: hiện ô mật khẩu, thiếu mật khẩu thì báo, không gọi đăng nhập phụ huynh", async () => {
    await renderApp(<Login />, { token: null, parent: null, children: [] });
    await fireEvent.changeText(screen.getByTestId("login-id"), "an@gmail.com");
    expect(screen.getByTestId("password")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("login-submit"));
    expect(screen.getByText("Hãy nhập mật khẩu.")).toBeTruthy();
    expect(api.login).not.toHaveBeenCalled();
    expect(api.webLogin).not.toHaveBeenCalled();
  });

  it("số sai dạng → báo ngay, không gọi máy chủ", async () => {
    await renderApp(<Login />, { token: null, parent: null, children: [] });
    await fireEvent.changeText(screen.getByTestId("login-id"), "091234");
    await fireEvent.press(screen.getByTestId("login-submit"));
    expect(screen.getByText(/cần đủ 10 số/)).toBeTruthy();
    expect(api.login).not.toHaveBeenCalled();
  });

  it("tài khoản chưa có con → về gốc, không mở Hướng dẫn", async () => {
    api.login.mockResolvedValue({ serverTime, token: "tdp_x", parent, mustChangePassword: false });
    api.me.mockResolvedValue({ serverTime, parent, children: [], unread: { notifications: 0, messages: 0 } });
    await renderApp(<Login />, { token: null, parent: null, children: [], guideSeen: false });
    await fireEvent.changeText(screen.getByTestId("login-id"), "0912345678");
    await fireEvent.press(screen.getByTestId("login-submit"));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/"));
    expect(router.push).not.toHaveBeenCalledWith("/guide");
  });
});

describe("Chưa có con nào", () => {
  it("báo số chưa gắn con; Tải lại vẫn chưa có → lời nhắc; thầy gắn xong → về gốc; Đăng xuất → Đăng nhập", async () => {
    api.me.mockResolvedValueOnce({ serverTime, parent, children: [], unread: { notifications: 0, messages: 0 } });
    await renderApp(<NoChild />, { children: [] });
    expect(screen.getByTestId("no-child-screen")).toHaveTextContent(/Số 0912345678 chưa được thầy gắn với học sinh nào/);
    await fireEvent.press(screen.getByTestId("no-child-reload"));
    await screen.findByText("Thầy chưa gắn con nào vào số này. Hãy gọi thầy.");
    api.me.mockResolvedValueOnce({ serverTime, parent, children: [child], unread: { notifications: 0, messages: 0 } });
    await fireEvent.press(screen.getByTestId("no-child-reload"));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/"));
  });

  it("Đăng xuất → gọi máy chủ rồi về Đăng nhập", async () => {
    api.logout.mockResolvedValue({ serverTime, ok: true });
    await renderApp(<NoChild />, { children: [] });
    await fireEvent.press(screen.getByTestId("no-child-logout"));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/login"));
  });
});

describe("Xoá tài khoản", () => {
  it("không hỏi mật khẩu; chưa đánh dấu 'Tôi hiểu' thì báo; đánh dấu rồi → xoá, về Đăng nhập", async () => {
    api.deleteMe.mockResolvedValue({ serverTime, ok: true });
    await renderApp(<DeleteAccount />);
    expect(screen.queryByTestId("password")).toBeNull();
    await fireEvent.press(screen.getByTestId("delete-confirm"));
    expect(screen.getByText("Hãy đánh dấu ô 'Tôi hiểu' trước khi xoá.")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("agree"));
    await fireEvent.press(screen.getByTestId("delete-confirm"));
    await waitFor(() => expect(api.deleteMe).toHaveBeenCalledWith());
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/login"));
  });
});
