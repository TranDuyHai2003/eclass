/**
 * Đăng nhập tài khoản web từ màn Đăng nhập chung của app (PLAN-dang-nhap-chung mục 1):
 * - handoff: vé dùng MỘT lần, hạn 2 phút — WebView POST lên /api/m/v1/auth/web-handoff để nhận cookie phiên web.
 * - studentKey: khoá của máy để đăng ký / gỡ nhận thông báo đẩy; gắn với băm mật khẩu → đổi mật khẩu là hết hiệu lực.
 * Ký HMAC-SHA256 bằng AUTH_SECRET (cùng bí mật với phiên NextAuth).
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { encode } from "next-auth/jwt";

export const HANDOFF_TTL_MS = 2 * 60_000;
/** Như phiên web: 30 ngày, gia hạn mỗi lần mở trang */
export const WEB_SESSION_MAX_AGE = 30 * 24 * 60 * 60;

function secret(): string {
  const s = process.env.AUTH_SECRET;
  if (!s) throw new Error("AUTH_SECRET chưa đặt");
  return s;
}
const b64 = (b: Buffer | string) => Buffer.from(b).toString("base64url");
const mac = (purpose: string, body: string) => createHmac("sha256", secret()).update(`${purpose}:${body}`).digest("base64url");

function sign(purpose: string, payload: Record<string, unknown>): string {
  const body = b64(JSON.stringify(payload));
  return `${body}.${mac(purpose, body)}`;
}
function verify<T>(purpose: string, token: string | null | undefined): T | null {
  if (!token || typeof token !== "string" || token.length > 600) return null;
  const [body, sig, extra] = token.split(".");
  if (!body || !sig || extra !== undefined) return null;
  const want = Buffer.from(mac(purpose, body));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    return JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T;
  } catch {
    return null;
  }
}

/** Vé đã dùng (một tiến trình web; vé chỉ sống 2 phút nên không cần lưu DB) */
const used = new Map<string, number>();
function markUsed(nonce: string, exp: number, now: number): boolean {
  for (const [n, e] of used) if (e < now) used.delete(n);
  if (used.has(nonce)) return false;
  used.set(nonce, exp);
  return true;
}

export function createHandoff(userId: string, now: Date = new Date()): string {
  return sign("handoff", { u: userId, e: now.getTime() + HANDOFF_TTL_MS, n: randomBytes(12).toString("base64url") });
}

/** Trả userId nếu vé hợp lệ, còn hạn và chưa dùng; dùng xong là hết */
export function consumeHandoff(token: string | null | undefined, now: Date = new Date()): string | null {
  const p = verify<{ u?: string; e?: number; n?: string }>("handoff", token);
  if (!p || typeof p.u !== "string" || typeof p.e !== "number" || typeof p.n !== "string") return null;
  if (p.e < now.getTime()) return null;
  if (!markUsed(p.n, p.e, now.getTime())) return null;
  return p.u;
}

/** Dấu của băm mật khẩu (không lộ băm, đổi mật khẩu là đổi dấu) */
const pwMark = (passwordHash: string | null) => createHash("sha256").update(`pw:${passwordHash ?? ""}`).digest("base64url").slice(0, 16);

export function createStudentKey(user: { id: string; password: string | null }, now: Date = new Date()): string {
  return sign("skey", { u: user.id, p: pwMark(user.password), i: now.getTime() });
}

/** Đọc khoá máy: trả userId + dấu mật khẩu để so với DB (hàm gọi tự tra người dùng) */
export function readStudentKey(key: string | null | undefined): { userId: string; mark: string } | null {
  const p = verify<{ u?: string; p?: string }>("skey", key);
  if (!p || typeof p.u !== "string" || typeof p.p !== "string") return null;
  return { userId: p.u, mark: p.p };
}
export const studentKeyMatches = (mark: string, passwordHash: string | null) => mark === pwMark(passwordHash);

/** Tên cookie phiên của Auth.js: https → tiền tố __Secure- (đồng thời là "salt" khi mã hoá) */
export function sessionCookieName(secure: boolean) {
  return secure ? "__Secure-authjs.session-token" : "authjs.session-token";
}

/** Phiên NextAuth y như khi đăng nhập trên web (các trường do callback jwt của auth.config.ts đặt) */
export async function mintWebSession(
  user: { id: string; name: string | null; email: string | null; image: string | null; role: string; studentType: string | null; level: string | null; isApproved: boolean; isDemo: boolean },
  secure: boolean,
): Promise<{ name: string; value: string; maxAge: number }> {
  const name = sessionCookieName(secure);
  const value = await encode({
    salt: name,
    secret: secret(),
    maxAge: WEB_SESSION_MAX_AGE,
    token: { name: user.name, email: user.email, picture: user.image, sub: user.id, id: user.id, role: user.role, studentType: user.studentType, level: user.level, isApproved: user.isApproved, isDemo: user.isDemo },
  });
  return { name, value, maxAge: WEB_SESSION_MAX_AGE };
}

export function resetHandoffsForTests() {
  used.clear();
}
