/**
 * Vé câu hỏi (PLAN mục 3): máy chủ không lưu câu đã phát; vé mang (chủ đề, seed, người, hạn) và chữ ký HMAC.
 * Chấm = kiểm vé rồi sinh lại câu từ (chủ đề, seed). Không có thưởng thật ở GĐ 1 nên chưa chặn nộp lại cùng vé;
 * GĐ 3 (thưởng xu) sẽ ghi lượt trả lời vào DB.
 */
import { createHmac, timingSafeEqual } from "crypto";

export const TOKEN_TTL_MS = 10 * 60_000;

function secret() {
  const s = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (!s) throw new Error("Thiếu AUTH_SECRET");
  return `phao-dai:${s}`;
}

const sign = (body: string) => createHmac("sha256", secret()).update(body).digest("base64url");

export function issueToken(topic: string, seed: number, userId: string, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ t: topic, s: seed, u: userId, e: now + TOKEN_TTL_MS })).toString("base64url");
  return `${body}.${sign(body)}`;
}

export type TokenCheck = { ok: true; topic: string; seed: number } | { ok: false; error: string };

export function readToken(token: unknown, userId: string, now = Date.now()): TokenCheck {
  if (typeof token !== "string" || token.length > 600) return { ok: false, error: "Vé không hợp lệ." };
  const [body, sig] = token.split(".");
  if (!body || !sig) return { ok: false, error: "Vé không hợp lệ." };
  const want = Buffer.from(sign(body));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return { ok: false, error: "Vé không hợp lệ." };
  let p: { t?: unknown; s?: unknown; u?: unknown; e?: unknown };
  try {
    p = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return { ok: false, error: "Vé không hợp lệ." };
  }
  if (p.u !== userId) return { ok: false, error: "Vé không phải của bạn." };
  if (typeof p.e !== "number" || p.e < now) return { ok: false, error: "Câu hỏi đã hết hạn — lấy câu mới nhé." };
  if (typeof p.t !== "string" || typeof p.s !== "number") return { ok: false, error: "Vé không hợp lệ." };
  return { ok: true, topic: p.t, seed: p.s };
}
