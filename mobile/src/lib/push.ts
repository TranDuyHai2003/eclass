/**
 * Push qua Expo (PLAN-dot2-3 mục 3.1): xin quyền, lấy ExponentPushToken, gửi lên /devices; bấm vào thông báo
 * → mở đúng màn theo data.screen. Thiếu projectId (chạy Expo Go / web) hay máy ảo → bỏ qua, không lỗi.
 */
import { Platform } from "react-native";
import Constants from "expo-constants";
import { api } from "@/api/endpoints";
import { APP_VERSION } from "@/api/client";

export type PushData = { screen?: string; id?: string; day?: string; url?: string };

/** Thông báo của học sinh (PLAN-dang-nhap-chung): data.url = trang web cần mở trong chế độ học sinh; chỉ nhận đường dẫn trong web */
export function studentUrlOf(data: PushData | null | undefined): string | null {
  const u = data?.url;
  return typeof u === "string" && u.startsWith("/") && !u.startsWith("//") ? u : null;
}

/** Đường dẫn trong app ứng với data của thông báo (thuần, có test) */
export function hrefOf(data: PushData | null | undefined): string {
  switch (data?.screen) {
    case "attendance":
      return data.day ? `/attendance?day=${encodeURIComponent(data.day)}&t=${Date.now()}` : "/attendance";
    case "test":
      return data.id ? `/test/${encodeURIComponent(data.id)}` : "/work";
    case "homework":
      return data.id ? `/homework/${encodeURIComponent(data.id)}` : "/tasks";
    case "messages":
      return "/messages";
    case "announcement":
      return data.id ? `/announcements?open=${encodeURIComponent(data.id)}` : "/announcements";
    case "remarks":
      return "/remarks";
    case "fees":
      return "/fees";
    // Đợt 4
    case "absence":
      return data.day ? `/absence?day=${encodeURIComponent(data.day)}` : "/attendance";
    case "pickup":
      return data.id ? `/pickup/${encodeURIComponent(data.id)}` : "/";
    case "digest":
      return "/notifications";
    default:
      return "/notifications";
  }
}

let lastToken: string | null = null;
export const getRegisteredToken = () => lastToken;

/** Trạng thái quyền thông báo (Đợt 4 "Luật 1"): unavailable = web / Expo Go / máy ảo → không chặn */
export type PermState = "granted" | "undetermined" | "denied" | "unavailable";

async function pushAvailable(): Promise<Notif | null> {
  const N = await loadNotifications();
  if (!N) return null;
  try {
    const Device = await import("expo-device");
    if (!Device.isDevice) return null;
    const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ?? (Constants as unknown as { easConfig?: { projectId?: string } }).easConfig?.projectId;
    return projectId ? N : null;
  } catch {
    return null;
  }
}

export async function getPushPermission(): Promise<PermState> {
  const N = await pushAvailable();
  if (!N) return "unavailable";
  try {
    const p = await N.getPermissionsAsync();
    if (p.status === "granted") return "granted";
    return p.status === "undetermined" || p.canAskAgain ? "undetermined" : "denied";
  } catch {
    return "unavailable";
  }
}

/** Hỏi quyền (hệ điều hành hiện hộp); trả trạng thái sau khi hỏi */
export async function requestPushPermission(): Promise<PermState> {
  const N = await pushAvailable();
  if (!N) return "unavailable";
  try {
    const p = await N.requestPermissionsAsync();
    if (p.status === "granted") return "granted";
    return p.canAskAgain ? "undetermined" : "denied";
  } catch {
    return "unavailable";
  }
}

type Notif = typeof import("expo-notifications");
async function loadNotifications(): Promise<Notif | null> {
  if (Platform.OS === "web") return null;
  try {
    return await import("expo-notifications");
  } catch {
    return null;
  }
}

/** Gọi sau khi đăng nhập và mỗi lần app mở có phiên. Trả token hoặc null. */
export async function registerForPush(): Promise<string | null> {
  const token = await obtainPushToken();
  if (!token) return null;
  try {
    await api.registerDevice({ expoToken: token, platform: Platform.OS === "ios" ? "ios" : "android", appVersion: APP_VERSION });
    lastToken = token;
    return token;
  } catch {
    return null;
  }
}

/** Xin quyền (nếu chưa có) và lấy ExponentPushToken của máy; không có quyền / không hỗ trợ → null. Dùng cho cả phụ huynh và học sinh. */
export async function obtainPushToken(): Promise<string | null> {
  const N = await loadNotifications();
  if (!N) return null;
  try {
    const Device = await import("expo-device");
    if (!Device.isDevice) return null;
    const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ?? (Constants as unknown as { easConfig?: { projectId?: string } }).easConfig?.projectId;
    if (!projectId) return null; // chưa gắn dự án EAS → chưa có push (sẽ có khi tạo tài khoản Expo)
    if (Platform.OS === "android") {
      await N.setNotificationChannelAsync("default", { name: "Thông báo của thầy", importance: N.AndroidImportance.HIGH, sound: "default", vibrationPattern: [0, 250, 250, 250] });
    }
    let { status } = await N.getPermissionsAsync();
    if (status !== "granted") status = (await N.requestPermissionsAsync()).status;
    if (status !== "granted") return null;
    return (await N.getExpoPushTokenAsync({ projectId })).data;
  } catch {
    return null;
  }
}

/** Gọi trước khi đăng xuất: bỏ máy này khỏi danh sách nhận push */
export async function unregisterPush() {
  if (!lastToken) return;
  const t = lastToken;
  lastToken = null;
  await api.unregisterDevice(t).catch(() => {});
}

/** Thông báo đến khi app đang mở: vẫn hiện dải trên cùng; bấm vào → mở màn */
/** Bấm thông báo: phụ huynh → màn trong app (href); học sinh → trang web trong chế độ học sinh */
export type OpenTarget = { href: string } | { student: string };

export async function setupNotificationHandlers(onOpen: (target: OpenTarget) => void): Promise<() => void> {
  const N = await loadNotifications();
  if (!N) return () => {};
  N.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: true }) });
  const open = (data: PushData) => {
    const url = studentUrlOf(data);
    onOpen(url ? { student: url } : { href: hrefOf(data) });
  };
  const sub = N.addNotificationResponseReceivedListener((r) => open(r.notification.request.content.data as PushData));
  // App mở từ trạng thái tắt do bấm thông báo
  N.getLastNotificationResponseAsync()
    .then((r) => {
      if (r) open(r.notification.request.content.data as PushData);
    })
    .catch(() => {});
  return () => sub.remove();
}
