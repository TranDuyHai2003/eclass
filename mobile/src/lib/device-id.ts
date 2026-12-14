/**
 * Mã máy gửi lên máy chủ (header X-Device-Id, PLAN-dang-nhap-sdt): máy từng đăng nhập tài khoản học sinh thì không mở được phần
 * phụ huynh. Android: Android ID (giữ nguyên khi gỡ app cài lại). iOS: identifierForVendor (đổi khi gỡ mọi app của nhà phát triển)
 * → lưu thêm vào Keychain (SecureStore) để giữ qua lần cài lại. Không lấy được thì sinh chuỗi ngẫu nhiên và lưu lại.
 * Máy chủ chỉ giữ bản băm.
 */
import { Platform } from "react-native";
import * as Application from "expo-application";
import { getSecret, setSecret } from "./storage";

const KEY = "tdp.deviceId";
let cached: Promise<string> | null = null;

const random = () => `r-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;

async function native(): Promise<string | null> {
  try {
    if (Platform.OS === "android") return Application.getAndroidId() || null;
    if (Platform.OS === "ios") return await Application.getIosIdForVendorAsync();
  } catch {
    /* máy không cho đọc → chuỗi ngẫu nhiên */
  }
  return null;
}

/** Bộ nhớ máy lỗi vẫn trả mã máy (không có mã thì máy chủ bắt cập nhật app, PLAN-dang-nhap-sdt mục 7.1) */
async function load(): Promise<string> {
  try {
    const saved = await getSecret(KEY);
    if (saved) return saved;
  } catch {
    /* đọc lỗi → lấy mã máy gốc */
  }
  const id = await native();
  const value = id ? `${Platform.OS}-${id}` : random();
  try {
    await setSecret(KEY, value);
  } catch {
    /* không lưu được: Android ID / iOS ID vẫn giữ nguyên lần sau; chuỗi ngẫu nhiên thì đổi theo lần mở app */
  }
  return value;
}

/** Mã máy (đọc một lần, giữ trong bộ nhớ). Luôn có giá trị. */
export function deviceId(): Promise<string> {
  if (!cached) cached = load();
  return cached;
}

/** Test: quên mã đã đọc */
export function resetDeviceIdForTests() {
  cached = null;
}
