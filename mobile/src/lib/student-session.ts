/**
 * Phiên của chế độ học sinh (PLAN-dang-nhap-chung): đăng nhập ở màn Đăng nhập chung bằng email → vé chuyển phiên cho WebView
 * (chỉ trong bộ nhớ, hạn 2 phút, dùng một lần) + khoá máy (Keychain/Keystore) để đăng ký nhận thông báo đẩy.
 * Phiên web thật nằm ở cookie của WebView; về trang /login của web nghĩa là phiên đã hết → endStudentSession.
 */
import { Platform } from "react-native";
import { api } from "@/api/endpoints";
import { APP_VERSION } from "@/api/client";
import { KEYS, STUDENT_KEY, getSecret, readJson, setSecret, writeJson } from "@/lib/storage";
import { obtainPushToken } from "@/lib/push";

let pendingHandoff: string | null = null;

/** Gọi sau web-login thành công */
export async function startStudentSession(r: { handoff: string; studentKey: string }) {
  pendingHandoff = r.handoff;
  await setSecret(STUDENT_KEY, r.studentKey);
}

/** WebView lấy vé đúng một lần (lần mở sau dùng cookie đã có) */
export function takeHandoff(): string | null {
  const t = pendingHandoff;
  pendingHandoff = null;
  return t;
}

/** Đăng ký máy nhận thông báo của học sinh (xin quyền nếu chưa có; từ chối / không hỗ trợ thì thôi) */
export async function registerStudentPush(): Promise<string | null> {
  if (Platform.OS === "web") return null;
  const key = await getSecret(STUDENT_KEY);
  if (!key) return null;
  const token = await obtainPushToken();
  if (!token) return null;
  try {
    await api.studentRegisterDevice({ studentKey: key, expoToken: token, platform: Platform.OS === "ios" ? "ios" : "android", appVersion: APP_VERSION });
    await writeJson(KEYS.studentPushToken, token);
    return token;
  } catch {
    return null;
  }
}

/** Đăng xuất / hết phiên web: gỡ máy khỏi danh sách nhận thông báo, xoá khoá máy */
export async function endStudentSession() {
  pendingHandoff = null;
  const token = await readJson<string>(KEYS.studentPushToken);
  if (token) await api.studentRemoveDevice(token).catch(() => {});
  await writeJson(KEYS.studentPushToken, null).catch(() => {});
  await setSecret(STUDENT_KEY, null);
}
