/**
 * Ép https khi site chạy https. Heroku nhận cả http://teacherduc.me lẫn https://teacherduc.me; AUTH_URL là https nên Auth.js
 * đặt cookie phiên với cờ Secure (`__Secure-authjs.session-token`). Trang mở bằng http thì trình duyệt BỎ cookie đó → đăng
 * nhập báo "thành công" nhưng trang chủ vẫn là bản khách (lỗi học sinh gặp trên iPhone Safari 18/12/2026). Middleware
 * chuyển hướng 308 sang https để không còn trang http nào.
 * Điều kiện đúng bằng điều kiện Auth.js phát cookie Secure: AUTH_URL (hoặc NEXTAUTH_URL) bắt đầu bằng https. Chạy local
 * (.env AUTH_URL=http://localhost:3000) không chuyển hướng dù Next tự thêm `x-forwarded-proto: http` vào mọi request.
 */
export function httpsRedirectTarget(
  url: URL,
  headers: { get(name: string): string | null },
  authUrl: string | undefined = process.env.AUTH_URL ?? process.env.NEXTAUTH_URL,
): string | null {
  if (!authUrl) return null;
  try {
    if (new URL(authUrl).protocol !== "https:") return null;
  } catch {
    return null;
  }
  // Qua nhiều proxy header có thể là "http, https" → giá trị đầu là giao thức phía trình duyệt
  const proto = headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  if (proto !== "http") return null;
  // Host thật của request (nextUrl.host có thể là localhost khi server đứng sau proxy)
  const host = (headers.get("x-forwarded-host") ?? headers.get("host"))?.split(",")[0]?.trim() || url.host;
  return `https://${host}${url.pathname}${url.search}`;
}
