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
let cached: Promise<string | null> | null = null;

const random = () => `r-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;

async function load(): Promise<string | null> {
  try {
    const saved = await getSecret(KEY);
    if (saved) return saved;
    let id: string | null = null;
    if (Platform.OS === "android") id = Application.getAndroidId();
    else if (Platform.OS === "ios") id = await Application.getIosIdForVendorAsync();
    const value = id ? `${Platform.OS}-${id}` : random();
    await setSecret(KEY, value);
    return value;
  } catch {
    return null;
  }
}

/** Mã máy (đọc một lần, giữ trong bộ nhớ). Lỗi → null: máy chủ coi như app cũ, không chặn. */
export function deviceId(): Promise<string | null> {
  if (!cached) cached = load();
  return cached;
}

/** Test: quên mã đã đọc */
export function resetDeviceIdForTests() {
  cached = null;
}
