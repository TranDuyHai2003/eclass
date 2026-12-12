import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import Code from "../app/code";
import Confirm from "../app/confirm";
import Register from "../app/register";
import Login from "../app/login";
import Index from "../app/index";
import { ApiError } from "@/api/client";
import { child, parent, renderApp, router, serverTime, setParams } from "./helpers";

jest.mock("@/api/endpoints", () => ({ api: { preview: jest.fn(), register: jest.fn(), login: jest.fn(), me: jest.fn(), addChild: jest.fn(), config: jest.fn() } }));
const { api } = jest.requireMock("@/api/endpoints") as { api: Record<string, jest.Mock> };

beforeEach(() => {
  jest.clearAllMocks();
  setParams({});
});

describe("Điểm vào", () => {
  it("chưa đăng nhập → Đăng nhập chung; mật khẩu tạm → Đặt mật khẩu mới; chưa có con → Nhập mã; đủ → Trang chính", async () => {
    await renderApp(<Index />, { token: null, parent: null, children: [] });
    expect(screen.getByTestId("redirect")).toHaveTextContent("/login");
    await renderApp(<Index />, { parent: { ...parent, mustChangePassword: true } });
    expect(screen.getAllByTestId("redirect").at(-1)).toHaveTextContent("/new-password");
    await renderApp(<Index />, { children: [] });
    expect(screen.getAllByTestId("redirect").at(-1)).toHaveTextContent("/code?mode=add&first=1");
    await renderApp(<Index />);
    expect(screen.getAllByTestId("redirect").at(-1)).toHaveTextContent("/(tabs)");
  });
});

describe("Bước 1: Nhập mã", () => {
  it("tự viết hoa + thêm gạch; thiếu ký tự thì báo số đã gõ; đủ thì xem trước rồi sang Bước 2", async () => {
    api.preview.mockResolvedValue({ serverTime, childFirstName: "An", childName: "Nguyễn Văn An", className: "12A1", studentType: "OFFLINE" });
    await renderApp(<Code />, { token: null, parent: null, children: [] });
    expect(screen.getByText("Bước 1 / 3")).toBeTruthy();
    const input = screen.getByTestId("code-input");
    await fireEvent.changeText(input, "k7mx4p");
    expect(input.props.value).toBe("K7MX-4P");
    await fireEvent.press(screen.getByTestId("code-next"));
    expect(screen.getByText("Mã cần đủ 8 ký tự (bạn đã gõ 6).")).toBeTruthy();
    await fireEvent.changeText(input, "k7mx4p2q");
    await fireEvent.press(screen.getByTestId("code-next"));
    await waitFor(() => expect(api.preview).toHaveBeenCalledWith("K7MX4P2Q"));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(expect.objectContaining({ pathname: "/confirm", params: expect.objectContaining({ code: "K7MX4P2Q", childFirstName: "An", mode: "onboard" }) })));
  });
  it("mã sai → lời server, không sang bước sau", async () => {
    api.preview.mockRejectedValue(new ApiError("LINK_CODE_INVALID", "Mã không đúng hoặc đã hết hạn. Hãy xem lại phiếu hoặc hỏi thầy.", 400));
    await renderApp(<Code />, { token: null, parent: null, children: [] });
    await fireEvent.changeText(screen.getByTestId("code-input"), "AAAABBBB");
    await fireEvent.press(screen.getByTestId("code-next"));
    await screen.findByText("Mã không đúng hoặc đã hết hạn. Hãy xem lại phiếu hoặc hỏi thầy.");
    expect(router.push).not.toHaveBeenCalled();
  });
  it("thêm con khi đã có tài khoản: không ghi 'Bước'", async () => {
    setParams({ mode: "add" });
    await renderApp(<Code />);
    expect(screen.queryByText("Bước 1 / 3")).toBeNull();
    expect(screen.getByText("Nhập mã của con")).toBeTruthy();
  });
});

describe("Bước 2: Đây có phải con của bạn?", () => {
  it("hiện tên, lớp; chưa chọn quan hệ thì báo; chọn rồi sang Bước 3 với mã + quan hệ", async () => {
    setParams({ code: "K7MX4P2Q", mode: "onboard", childFirstName: "An", childName: "Nguyễn Văn An", className: "12A1", studentType: "OFFLINE" });
    await renderApp(<Confirm />, { token: null, parent: null, children: [] });
    expect(screen.getByTestId("child-name")).toHaveTextContent("Nguyễn Văn An");
    expect(screen.getByText("Lớp 12A1 · học tại lớp")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("confirm-yes"));
    expect(screen.getByText("Hãy chọn bạn là gì của An.")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("relation-Mẹ"));
    await fireEvent.press(screen.getByTestId("confirm-yes"));
    expect(router.push).toHaveBeenCalledWith({ pathname: "/register", params: { code: "K7MX4P2Q", relation: "Mẹ", childFirstName: "An" } });
  });
  it("'Không phải con tôi' quay lại nhập mã", async () => {
    setParams({ code: "K7MX4P2Q", mode: "onboard", childFirstName: "An", childName: "Nguyễn Văn An", className: "", studentType: "ONLINE" });
    await renderApp(<Confirm />, { token: null, parent: null, children: [] });
    await fireEvent.press(screen.getByTestId("confirm-no"));
    expect(router.back).toHaveBeenCalled();
  });
  it("thêm con (mode=add): gọi POST /links rồi về Trang chính", async () => {
    setParams({ code: "K7MX4P2Q", mode: "add", childFirstName: "Bình", childName: "Nguyễn Thị Bình", className: "10A", studentType: "OFFLINE" });
    api.addChild.mockResolvedValue({ serverTime, child: { ...child, id: "c2", name: "Nguyễn Thị Bình", firstName: "Bình" } });
    await renderApp(<Confirm />);
    await fireEvent.press(screen.getByTestId("relation-Bố"));
    await fireEvent.press(screen.getByTestId("confirm-yes"));
    await waitFor(() => expect(api.addChild).toHaveBeenCalledWith({ code: "K7MX4P2Q", relation: "Bố" }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/(tabs)"));
  });
});

describe("Bước 3: Tạo tài khoản", () => {
  beforeEach(() => setParams({ code: "K7MX4P2Q", relation: "Mẹ", childFirstName: "An" }));
  it("lỗi ngay dưới từng ô, nói phải làm gì", async () => {
    await renderApp(<Register />, { token: null, parent: null, children: [] });
    await fireEvent.changeText(screen.getByTestId("phone"), "091234567");
    await fireEvent.changeText(screen.getByTestId("password"), "abc");
    await fireEvent.press(screen.getByTestId("register-submit"));
    expect(screen.getByText("Hãy nhập họ tên của bạn.")).toBeTruthy();
    expect(screen.getByText("Số điện thoại cần đủ 10 số (bạn đã gõ 9 số).")).toBeTruthy();
    expect(screen.getByText("Mật khẩu cần ít nhất 8 ký tự (bạn đã gõ 3).")).toBeTruthy();
    expect(api.register).not.toHaveBeenCalled();
  });
  it("đủ thông tin → đăng ký kèm mã + quan hệ, rồi vào Hướng dẫn (lần đầu)", async () => {
    api.register.mockResolvedValue({ serverTime, token: "tdp_new", parent, child, mustChangePassword: false });
    await renderApp(<Register />, { token: null, parent: null, children: [], guideSeen: false });
    await fireEvent.changeText(screen.getByTestId("name"), "Nguyễn Thị Hoa");
    await fireEvent.changeText(screen.getByTestId("phone"), "+84 912 345 678");
    await fireEvent.changeText(screen.getByTestId("password"), "matkhau123");
    await fireEvent.press(screen.getByTestId("register-submit"));
    await waitFor(() => expect(api.register).toHaveBeenCalledWith(expect.objectContaining({ name: "Nguyễn Thị Hoa", phone: "0912345678", password: "matkhau123", linkCode: "K7MX4P2Q", relation: "Mẹ" })));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/(tabs)"));
    expect(router.push).toHaveBeenCalledWith("/guide"); // hướng dẫn đè lên trang Lịch học
  });
  it("số đã có tài khoản → nút Đăng nhập bằng số này mang theo mã", async () => {
    api.register.mockRejectedValue(new ApiError("PHONE_TAKEN", "Số này đã có tài khoản.", 409));
    await renderApp(<Register />, { token: null, parent: null, children: [] });
    await fireEvent.changeText(screen.getByTestId("name"), "Hoa");
    await fireEvent.changeText(screen.getByTestId("phone"), "0912345678");
    await fireEvent.changeText(screen.getByTestId("password"), "matkhau123");
    await fireEvent.press(screen.getByTestId("register-submit"));
    await fireEvent.press(await screen.findByTestId("login-with-phone"));
    expect(router.push).toHaveBeenCalledWith({ pathname: "/login", params: { phone: "0912345678", pendingCode: "K7MX4P2Q", pendingRelation: "Mẹ" } });
  });
});

describe("Đăng nhập", () => {
  it("sai mật khẩu → lời server 'Còn 3 lần thử'", async () => {
    api.login.mockRejectedValue(new ApiError("AUTH_INVALID", "Số điện thoại hoặc mật khẩu chưa đúng. Còn 3 lần thử.", 401));
    await renderApp(<Login />, { token: null, parent: null, children: [] });
    await fireEvent.changeText(screen.getByTestId("login-id"), "0912345678");
    await fireEvent.changeText(screen.getByTestId("password"), "sai");
    await fireEvent.press(screen.getByTestId("login-submit"));
    await screen.findByText("Số điện thoại hoặc mật khẩu chưa đúng. Còn 3 lần thử.");
    expect(screen.getByTestId("call-teacher")).toHaveTextContent("Quên mật khẩu? Gọi thầy 024 8999 8668");
  });
  it("đăng nhập đúng kèm mã chờ → thêm con rồi về gốc", async () => {
    setParams({ phone: "0912345678", pendingCode: "K7MX4P2Q", pendingRelation: "Mẹ" });
    api.login.mockResolvedValue({ serverTime, token: "tdp_x", parent, mustChangePassword: false });
    api.me.mockResolvedValue({ serverTime, parent, children: [] });
    api.addChild.mockResolvedValue({ serverTime, child });
    await renderApp(<Login />, { token: null, parent: null, children: [] });
    expect(screen.getByTestId("login-id").props.value).toBe("0912345678");
    await fireEvent.changeText(screen.getByTestId("password"), "matkhau123");
    await fireEvent.press(screen.getByTestId("login-submit"));
    await waitFor(() => expect(api.addChild).toHaveBeenCalledWith({ code: "K7MX4P2Q", relation: "Mẹ" }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/"));
  });
});
