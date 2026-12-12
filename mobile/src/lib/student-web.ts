/**
 * Chế độ học sinh (PLAN-hoc-sinh.md): app mở teacherduc.me trong WebView. Hàm thuần để lọc liên kết (trong / ngoài)
 * và biết đang ở trang đăng nhập của web. Không dùng URL() vì URL của React Native không có host/pathname đầy đủ.
 */
import Constants from "expo-constants";
import { BASE_URL } from "@/api/client";

/** Trang web mở trong app; bản web export để xem thử đặt EXPO_PUBLIC_WEB_URL trỏ thẳng vào web (API đi qua proxy) */
export const WEB_URL = (process.env.EXPO_PUBLIC_WEB_URL || BASE_URL).replace(/\/$/, "");
/** Web nhận ra app qua đuôi User-Agent này (lib/app-ua.ts bên web) */
export const APP_UA = `ThatDeHocToanApp/${Constants.expoConfig?.version ?? "1"}`;

const RE = /^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)([^?#]*)/i;

export function parseUrl(url: string): { scheme: string; host: string; path: string } | null {
  const m = RE.exec(url);
  if (!m) return null;
  return { scheme: m[1].toLowerCase(), host: m[2].toLowerCase().replace(/^[^@]*@/, ""), path: m[3] || "/" };
}

const bare = (h: string) => h.replace(/^www\./, "");

/** Mở trong app: cùng tên miền với web (có hay không www); about:blank / data: / blob: của chính trang. Còn lại mở bằng ứng dụng của máy. */
export function isInternalUrl(url: string, base = WEB_URL): boolean {
  if (/^(about:blank|data:|blob:)/i.test(url)) return true;
  const u = parseUrl(url);
  const b = parseUrl(base);
  if (!u || !b) return false;
  if (u.scheme !== "https" && u.scheme !== "http") return false;
  return bare(u.host) === bare(b.host);
}

/** WebView POST vé chuyển phiên vào đây để nhận cookie phiên web (PLAN-dang-nhap-chung) */
export const HANDOFF_URL = `${WEB_URL}/api/m/v1/auth/web-handoff`;

/** Đang ở trang đăng nhập / đăng ký của web = phiên web đã hết (đăng xuất / hết hạn) → app về màn Đăng nhập chung */
export function isWebAuthPage(url: string): boolean {
  const p = parseUrl(url)?.path.replace(/\/+$/, "") ?? "";
  return p === "/login" || p === "/register";
}
