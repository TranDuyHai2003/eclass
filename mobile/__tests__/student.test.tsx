/** Chế độ học sinh (PLAN-hoc-sinh.md): điểm vào, lối vào từ Chào mừng / Đăng nhập, màn web (lọc liên kết, lối về phụ huynh, mất mạng, nút Back Android) */
import { BackHandler, Linking, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import Index from "../app/index";
import Welcome from "../app/welcome";
import Login from "../app/login";
import Student from "../app/student";
import { APP_UA, isInternalUrl, isWebAuthPage, parseUrl } from "@/lib/student-web";
import { renderApp, router } from "./helpers";
import { last, goBack, reload } from "./mocks/webview";

jest.mock("@/api/endpoints", () => ({ api: { login: jest.fn(), me: jest.fn(), config: jest.fn() } }));
const { api } = jest.requireMock("@/api/endpoints") as { api: Record<string, jest.Mock> };

const savedPrefs = async () => JSON.parse((await AsyncStorage.getItem("tdp.prefs")) ?? "{}");

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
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
});

describe("Điểm vào", () => {
  it("chưa có phiên phụ huynh + máy ở chế độ học sinh → vào thẳng web", async () => {
    await renderApp(<Index />, { token: null, parent: null, children: [], studentMode: true });
    expect(screen.getByTestId("redirect")).toHaveTextContent("/student");
  });
  it("phụ huynh đã đăng nhập thì luôn vào phần phụ huynh dù máy từng ở chế độ học sinh", async () => {
    await renderApp(<Index />, { studentMode: true });
    expect(screen.getByTestId("redirect")).toHaveTextContent("/(tabs)");
  });
});

describe("Lối vào chế độ học sinh", () => {
  it("Chào mừng: thẻ Bạn là học sinh → nhớ chế độ học sinh, mở web", async () => {
    await renderApp(<Welcome />, { token: null, parent: null, children: [] });
    expect(screen.getByTestId("student-card")).toHaveTextContent(/Bạn là học sinh\?/);
    await fireEvent.press(screen.getByTestId("student-start"));
    expect(router.replace).toHaveBeenCalledWith("/student");
    await waitFor(async () => expect((await savedPrefs()).studentMode).toBe(true));
  });
  it("Đăng nhập phụ huynh: gõ email → nhắc lối học sinh, không gọi API; bấm dòng học sinh → mở web", async () => {
    await renderApp(<Login />, { token: null, parent: null, children: [] });
    await fireEvent.changeText(screen.getByTestId("phone"), "an@gmail.com");
    await fireEvent.changeText(screen.getByTestId("password"), "x");
    await fireEvent.press(screen.getByTestId("login-submit"));
    expect(screen.getByText(/Đây là ô số điện thoại của phụ huynh\. Học sinh bấm "Bạn là học sinh\?"/)).toBeTruthy();
    expect(api.login).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId("login-student"));
    expect(router.replace).toHaveBeenCalledWith("/student");
    await waitFor(async () => expect((await savedPrefs()).studentMode).toBe(true));
  });
});

describe("Màn web học sinh", () => {
  it("mở trang chủ web với User-Agent của app; liên kết ngoài mở bằng máy, khung nhúng vẫn tải", async () => {
    const open = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
    await renderApp(<Student />, { token: null, parent: null, children: [], studentMode: true });
    expect(screen.getByTestId("student")).toBeTruthy();
    expect(last.props.source).toEqual({ uri: "https://teacherduc.me/" });
    expect(last.props.applicationNameForUserAgent).toBe(APP_UA);
    expect(last.props.onShouldStartLoadWithRequest({ url: "https://teacherduc.me/watch/l1", isTopFrame: true })).toBe(true);
    expect(last.props.onShouldStartLoadWithRequest({ url: "https://www.youtube.com/embed/x", isTopFrame: false })).toBe(true);
    expect(last.props.onShouldStartLoadWithRequest({ url: "https://zalo.me/0912345678", isTopFrame: true })).toBe(false);
    expect(open).toHaveBeenCalledWith("https://zalo.me/0912345678");
    open.mockRestore();
  });
  it("thanh tải hiện tới khi trang xong; lối về phụ huynh chỉ ở trang đăng nhập của web, bấm → bỏ chế độ học sinh", async () => {
    await renderApp(<Student />, { token: null, parent: null, children: [], studentMode: true });
    expect(screen.getByTestId("web-progress")).toBeTruthy();
    await act(() => last.props.onNavigationStateChange({ url: "https://teacherduc.me/", canGoBack: false }));
    await act(() => last.props.onLoadEnd());
    expect(screen.queryByTestId("web-progress")).toBeNull();
    expect(screen.queryByTestId("to-parent")).toBeNull();
    await act(() => last.props.onNavigationStateChange({ url: "https://teacherduc.me/login", canGoBack: true }));
    await fireEvent.press(screen.getByTestId("to-parent"));
    expect(router.replace).toHaveBeenCalledWith("/welcome");
    await waitFor(async () => expect((await savedPrefs()).studentMode).toBe(false));
  });
  it("không tải được trang → màn mất mạng của app, Thử lại tải lại web", async () => {
    await renderApp(<Student />, { token: null, parent: null, children: [], studentMode: true });
    await act(() => last.props.onError({ nativeEvent: { description: "offline" } }));
    expect(screen.getByTestId("error-state")).toBeTruthy();
    expect(screen.getByTestId("to-parent")).toBeTruthy(); // kẹt mạng vẫn có lối sang phần phụ huynh
    await fireEvent.press(screen.getByText("Thử lại"));
    expect(reload).toHaveBeenCalled();
    expect(screen.queryByTestId("error-state")).toBeNull();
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
      await renderApp(<Student />, { token: null, parent: null, children: [], studentMode: true });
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
