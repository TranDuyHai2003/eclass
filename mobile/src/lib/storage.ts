/** Lưu trên máy: token vào Keychain/Keystore (SecureStore), phần còn lại AsyncStorage. Đăng xuất xoá sạch (PLAN mục 9). */
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

/** Trên web (chỉ để xem thử giao diện) không có Keychain → dùng AsyncStorage */
const secure = Platform.OS !== "web";

const TOKEN_KEY = "tdp.token";
export const KEYS = {
  parent: "tdp.parent",
  children: "tdp.children",
  selectedChild: "tdp.selectedChild",
  prefs: "tdp.prefs",
  config: "tdp.config",
  lastOnline: "tdp.lastOnline",
  queryCache: "tdp.queryCache",
} as const;

export async function getToken(): Promise<string | null> {
  try {
    return secure ? await SecureStore.getItemAsync(TOKEN_KEY) : await AsyncStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}
export async function setToken(token: string | null) {
  if (!secure) {
    if (token) await AsyncStorage.setItem(TOKEN_KEY, token);
    else await AsyncStorage.removeItem(TOKEN_KEY);
    return;
  }
  if (token) await SecureStore.setItemAsync(TOKEN_KEY, token);
  else await SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => {});
}

export async function readJson<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
export async function writeJson(key: string, value: unknown) {
  if (value == null) await AsyncStorage.removeItem(key);
  else await AsyncStorage.setItem(key, JSON.stringify(value));
}

/** Xoá mọi dữ liệu học sinh trên máy, giữ lại tuỳ chọn (cỡ chữ) */
export async function wipeUserData() {
  await setToken(null);
  await AsyncStorage.multiRemove([KEYS.parent, KEYS.children, KEYS.selectedChild, KEYS.lastOnline, KEYS.queryCache]);
}
