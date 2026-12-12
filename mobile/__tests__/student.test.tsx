/**
 * Màn Đăng nhập chung + chế độ học sinh (PLAN-dang-nhap-chung): phân lối theo ô đầu, web-login → WebView nhận phiên bằng vé,
 * web về /login → gỡ máy và về màn Đăng nhập, bấm thông báo của học sinh → mở đúng trang, lọc liên kết, mất mạng, Back Android.
 */
import { BackHandler, Linking, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import Index from "../app/index";
import Welcome from "../app/welcome";
import Login from "../app/login";
import Student from "../app/student";
import { APP_UA, HANDOFF_URL, isInternalUrl, isWebAuthPage, parseUrl } from "@/lib/student-web";
import { identifierError, loginKind } from "@/lib/validate";
import { studentUrlOf } from "@/lib/push";
import { startStudentSession } from "@/lib/student-session";
import { getSecret, STUDENT_KEY } from "@/lib/storage";
import { renderApp, router, setParams, parent, child, serverTime } from "./helpers";
import { last, goBack, reload } from "./mocks/webview";

jest.mock("@/api/endpoints", () => ({ api: { login: jest.fn(), me: jest.fn(), config: jest.fn(), addChild: jest.fn(), webLogin: jest.fn(), studentRegisterDevice: jest.fn(), studentRemoveDevice: jest.fn() } }));
const { api } = jest.requireMock("@/api/endpoints") as { api: Record<string, jest.Mock> };
jest.mock("@/lib/push", () => ({ ...jest.requireActual("@/lib/push"), obtainPushToken: jest.fn(async () => "ExponentPushToken[may-hs]") }));

const savedPrefs = async () => JSON.parse((await AsyncStorage.getItem("tdp.prefs")) ?? "{}");
const guest = { token: null, parent: null, children: [] };

beforeEach(async () => {
  jest.clearAllMocks();
  setParams({});
  await AsyncStorage.clear();
  api.studentRegisterDevice.mockResolvedValue({ serverTime, ok: true });
  api.studentRemoveDevice.mockResolvedValue({ serverTime, ok: true });
});

describe("Hàm thuần", () => {
  it("liên kết cùng tên miền web (có / không www) mở trong app; tên miền khác, tel:, zalo mở ngoài", () => {
    const base = "https://teacherduc.me";
    expect(isInternalUrl("https://teacherduc.me/watch/l1?t=30", base)).toBe(true);
    expect(isInternalUrl("https://www.teacherduc.me/", base)).toBe(true);
    expect(isInternalUrl("https://TEACHERDUC.ME", base)).toBe(true);
    expect(isInternalUrl("about:blank", base)).toBe(true);
    expect(isInternalUrl("https://teacherduc.me.evil.com/", base)).toBe(false);
    expect(isInternalUrl("https://evil.com/?u=https://teacherduc.me", base)).toBe(false);
    expect(isInternalUrl("https://user@evil.com/", base)).toBe(false);
    expect(isInternalUrl("https://zalo.me/0912345678", base)).toBe(false);
    expect(isInternalUrl("tel:0912345678", base)).toBe(false);
    expect(isInternalUrl("intent://scan/#Intent;scheme=zxing;end", base)).toBe(false);
  });
  it("trang đăng nhập / đăng ký của web; User-Agent có đuôi của app", () => {
    expect(isWebAuthPage("https://teacherduc.me/login")).toBe(true);
    expect(isWebAuthPage("https://teacherduc.me/login/?callbackUrl=%2F")).toBe(true);
    expect(isWebAuthPage("https://teacherduc.me/register")).toBe(true);
    expect(isWebAuthPage("https://teacherduc.me/")).toBe(false);
    expect(isWebAuthPage("https://teacherduc.me/login-help")).toBe(false);
    expect(parseUrl("https://teacherduc.me")).toEqual({ scheme: "https", host: "teacherduc.me", path: "/" });
    expect(APP_UA).toMatch(/^ThatDeHocToanApp\/\d/);
  });
  it("ô đăng nhập: @ → email, còn lại → số điện thoại; lỗi nói rõ cần nhập gì", () => {
    expect(loginKind("an@gmail.com")).toBe("email");
    expect(loginKind("0912 345 678")).toBe("phone");
    expect(identifierError("")).toBe("Hãy nhập số điện thoại hoặc email.");
    expect(identifierError("an@gmail")).toMatch(/Email chưa đúng dạng/);
    expect(identifierError("an@gmail.com")).toBeNull();
    expect(identifierError("abc")).toBe("Hãy nhập số điện thoại hoặc email đã đăng ký.");
    expect(identifierError("091234")).toMatch(/đủ 10 số/);
    expect(identifierError("+84 912 345 678")).toBeNull();
  });
  it("thông báo của học sinh: chỉ nhận đường dẫn trong web", () => {
    expect(studentUrlOf({ url: "/watch/l1/results/a1" })).toBe("/watch/l1/results/a1");
    expect(studentUrlOf({ url: "//evil.com/x" })).toBeNull();
    expect(studentUrlOf({ url: "https://evil.com" })).toBeNull();
    expect(studentUrlOf({ screen: "test", id: "t1" })).toBeNull();
  });
});

describe("Điểm vào", () => {
  it("chưa có phiên: máy ở chế độ học sinh → vào thẳng web; còn lại → màn Đăng nhập chung (Chào mừng cũ cũng về đây)", async () => {
    await renderApp(<Index />, { ...guest, studentMode: true });
    expect(screen.getByTestId("redirect")).toHaveTextContent("/student");
    await renderApp(<Index />, guest);
    expect(screen.getAllByTestId("redirect").at(-1)).toHaveTextContent("/login");
    await renderApp(<Welcome />, guest);
    expect(screen.getAllByTestId("redirect").at(-1)).toHaveTextContent("/login");
  });
  it("phụ huynh đã đăng nhập thì luôn vào phần phụ huynh dù máy từng ở chế độ học sinh", async () => {
    await renderApp(<Index />, { studentMode: true });
    expect(screen.getByTestId("redirect")).toHaveTextContent("/(tabs)");
  });
});

describe("Màn Đăng nhập chung", () => {
  it("một ô 'Số điện thoại hoặc email', không chia phụ huynh / học sinh; có lối tạo tài khoản bằng mã", async () => {
    await renderApp(<Login />, guest);
    expect(screen.getByText("Số điện thoại hoặc email")).toBeTruthy();
    expect(screen.queryByText(/Bạn là học sinh/)).toBeNull();
    expect(screen.queryByText(/phụ huynh/i)).toBeNull();
    await fireEvent.press(screen.getByTestId("login-create"));
    expect(router.push).toHaveBeenCalledWith("/code");
  });
  it("ô trống / sai dạng → báo ngay, không gọi máy chủ", async () => {
    await renderApp(<Login />, guest);
    await fireEvent.press(screen.getByTestId("login-submit"));
    expect(screen.getByText("Hãy nhập số điện thoại hoặc email.")).toBeTruthy();
    expect(screen.getByText("Hãy nhập mật khẩu.")).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId("login-id"), "an@gmail");
    await fireEvent.changeText(screen.getByTestId("password"), "x");
    await fireEvent.press(screen.getByTestId("login-submit"));
    expect(screen.getByText(/Email chưa đúng dạng/)).toBeTruthy();
    expect(api.webLogin).not.toHaveBeenCalled();
    expect(api.login).not.toHaveBeenCalled();
  });
  it("email → đăng nhập tài khoản web, lưu khoá máy, bật chế độ học sinh, mở web", async () => {
    api.webLogin.mockResolvedValue({ serverTime, handoff: "ve-1", studentKey: "khoa-1", account: { name: "An", role: "STUDENT" } });
    await renderApp(<Login />, guest);
    await fireEvent.changeText(screen.getByTestId("login-id"), "  an@gmail.com ");
    await fireEvent.changeText(screen.getByTestId("password"), "matkhau123");
    await fireEvent.press(screen.getByTestId("login-submit"));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/student"));
    expect(api.webLogin).toHaveBeenCalledWith({ email: "an@gmail.com", password: "matkhau123" });
    expect(api.login).not.toHaveBeenCalled();
    expect(await getSecret(STUDENT_KEY)).toBe("khoa-1");
    await waitFor(async () => expect((await savedPrefs()).studentMode).toBe(true));
  });
  it("email sai mật khẩu → lời của máy chủ", async () => {
    const { ApiError } = jest.requireActual("@/api/client");
    api.webLogin.mockRejectedValue(new ApiError("AUTH_INVALID", "Email hoặc mật khẩu chưa đúng. Còn 4 lần thử.", 401));
    await renderApp(<Login />, guest);
    await fireEvent.changeText(screen.getByTestId("login-id"), "an@gmail.com");
    await fireEvent.changeText(screen.getByTestId("password"), "sai");
    await fireEvent.press(screen.getByTestId("login-submit"));
    await screen.findByText("Email hoặc mật khẩu chưa đúng. Còn 4 lần thử.");
    expect(router.replace).not.toHaveBeenCalled();
  });
  it("số điện thoại → phụ huynh; máy đang ở chế độ học sinh thì tắt", async () => {
    api.login.mockResolvedValue({ serverTime, token: "tdp_x", parent, mustChangePassword: false });
    api.me.mockResolvedValue({ serverTime, parent, children: [child] });
    await renderApp(<Login />, { ...guest, studentMode: true });
    await fireEvent.changeText(screen.getByTestId("login-id"), "0912 345 678");
    await fireEvent.changeText(screen.getByTestId("password"), "matkhau123");
    await fireEvent.press(screen.getByTestId("login-submit"));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/"));
    expect(api.login).toHaveBeenCalledWith(expect.objectContaining({ phone: "0912345678", password: "matkhau123" }));
    expect(api.webLogin).not.toHaveBeenCalled();
    await waitFor(async () => expect((await savedPrefs()).studentMode).toBe(false));
  });
  it("về từ web với lời nhắn → hiện trên màn", async () => {
    setParams({ notice: "Bạn đã đăng xuất khỏi tài khoản học." });
    await renderApp(<Login />, guest);
    expect(screen.getByTestId("login-notice")).toHaveTextContent("Bạn đã đăng xuất khỏi tài khoản học.");
  });
});

describe("Màn web học sinh", () => {
  it("vừa đăng nhập: WebView POST vé (không để vé trong địa chỉ) rồi đăng ký nhận thông báo bằng khoá máy; lần mở sau dùng cookie", async () => {
    await startStudentSession({ handoff: "ve+/=1", studentKey: "khoa-1" });
    await renderApp(<Student />, { ...guest, studentMode: true });
    expect(last.props.source).toEqual({ uri: HANDOFF_URL, method: "POST", body: "t=ve%2B%2F%3D1", headers: { "Content-Type": "application/x-www-form-urlencoded" } });
    await waitFor(() => expect(api.studentRegisterDevice).toHaveBeenCalledWith(expect.objectContaining({ studentKey: "khoa-1", expoToken: "ExponentPushToken[may-hs]" })));
    await renderApp(<Student />, { ...guest, studentMode: true });
    expect(last.props.source).toEqual({ uri: "https://teacherduc.me/" });
  });
  it("mở trang chủ web với User-Agent của app; liên kết ngoài mở bằng máy, khung nhúng vẫn tải", async () => {
    const open = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
    await renderApp(<Student />, { ...guest, studentMode: true });
    expect(screen.getByTestId("student")).toBeTruthy();
    expect(last.props.source).toEqual({ uri: "https://teacherduc.me/" });
    expect(last.props.applicationNameForUserAgent).toBe(APP_UA);
    expect(last.props.onShouldStartLoadWithRequest({ url: "https://teacherduc.me/watch/l1", isTopFrame: true })).toBe(true);
    expect(last.props.onShouldStartLoadWithRequest({ url: "https://www.youtube.com/embed/x", isTopFrame: false })).toBe(true);
    expect(last.props.onShouldStartLoadWithRequest({ url: "https://zalo.me/0912345678", isTopFrame: true })).toBe(false);
    expect(open).toHaveBeenCalledWith("https://zalo.me/0912345678");
    open.mockRestore();
  });
  it("đăng xuất trên web (về /login sau khi đã vào học) → gỡ máy, xoá khoá, tắt chế độ học sinh, về màn Đăng nhập kèm lời nhắn", async () => {
    await startStudentSession({ handoff: "ve-2", studentKey: "khoa-2" });
    await renderApp(<Student />, { ...guest, studentMode: true });
    await waitFor(() => expect(api.studentRegisterDevice).toHaveBeenCalled());
    await act(() => last.props.onNavigationStateChange({ url: HANDOFF_URL, canGoBack: false }));
    await act(() => last.props.onNavigationStateChange({ url: "https://teacherduc.me/", canGoBack: false }));
    await act(() => last.props.onLoadEnd());
    expect(screen.queryByTestId("web-progress")).toBeNull();
    await act(() => last.props.onNavigationStateChange({ url: "https://teacherduc.me/login", canGoBack: true }));
    expect(router.replace).toHaveBeenCalledWith({ pathname: "/login", params: { notice: "Bạn đã đăng xuất khỏi tài khoản học." } });
    await waitFor(() => expect(api.studentRemoveDevice).toHaveBeenCalledWith("ExponentPushToken[may-hs]"));
    await waitFor(async () => expect((await savedPrefs()).studentMode).toBe(false));
    expect(await getSecret(STUDENT_KEY)).toBeNull();
    await act(() => last.props.onNavigationStateChange({ url: "https://teacherduc.me/register", canGoBack: true }));
    expect(router.replace).toHaveBeenCalledTimes(1); // chỉ về một lần
  });
  it("vé hỏng / cookie hết hạn (vào thẳng /login) → 'Phiên đăng nhập đã hết'", async () => {
    await renderApp(<Student />, { ...guest, studentMode: true });
    await act(() => last.props.onNavigationStateChange({ url: "https://teacherduc.me/login", canGoBack: false }));
    expect(router.replace).toHaveBeenCalledWith({ pathname: "/login", params: { notice: "Phiên đăng nhập đã hết. Hãy đăng nhập lại." } });
  });
  it("bấm thông báo → mở đúng trang (?open=); đường dẫn ngoài web bị bỏ qua", async () => {
    setParams({ open: "/watch/l1/results/a1" });
    await renderApp(<Student />, { ...guest, studentMode: true });
    expect(last.props.source).toEqual({ uri: "https://teacherduc.me/watch/l1/results/a1" });
    setParams({ open: "//evil.com" });
    await renderApp(<Student />, { ...guest, studentMode: true });
    expect(last.props.source).toEqual({ uri: "https://teacherduc.me/" });
  });
  it("không tải được trang → màn mất mạng của app; Thử lại tải lại web (vé đã dùng thì mở trang chủ)", async () => {
    await renderApp(<Student />, { ...guest, studentMode: true });
    await act(() => last.props.onError({ nativeEvent: { description: "offline" } }));
    expect(screen.getByTestId("error-state")).toBeTruthy();
    await fireEvent.press(screen.getByText("Thử lại"));
    expect(reload).toHaveBeenCalled();
    expect(screen.queryByTestId("error-state")).toBeNull();
    await startStudentSession({ handoff: "ve-3", studentKey: "k" });
    await renderApp(<Student />, { ...guest, studentMode: true });
    await act(() => last.props.onError({ nativeEvent: { description: "offline" } }));
    reload.mockClear();
    await fireEvent.press(screen.getAllByText("Thử lại").at(-1)!);
    expect(last.props.source).toEqual({ uri: "https://teacherduc.me/" });
    expect(reload).not.toHaveBeenCalled();
  });
  it("Android: nút Back lùi trang web khi còn trang trước, hết trang thì để hệ thống xử lý", async () => {
    const os = Platform.OS;
    Object.defineProperty(Platform, "OS", { value: "android", configurable: true });
    const handlers: (() => boolean)[] = [];
    const spy = jest.spyOn(BackHandler, "addEventListener").mockImplementation((_e, h) => {
      handlers.push(h as () => boolean);
      return {
        remove: () => {
          handlers.splice(handlers.indexOf(h as () => boolean), 1);
        },
      };
    });
    try {
      await renderApp(<Student />, { ...guest, studentMode: true });
      expect(handlers.at(-1)!()).toBe(false);
      await act(() => last.props.onNavigationStateChange({ url: "https://teacherduc.me/watch/l1", canGoBack: true }));
      expect(handlers.at(-1)!()).toBe(true);
      expect(goBack).toHaveBeenCalled();
    } finally {
      spy.mockRestore();
      Object.defineProperty(Platform, "OS", { value: os, configurable: true });
    }
  });
});
