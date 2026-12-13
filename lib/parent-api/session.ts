/**
 * Phiên đăng nhập app phụ huynh (PLAN L7): token `tdp_…` chỉ lưu SHA-256. Từ 13/12/2026 (PLAN-dang-nhap-sdt) hạn 10 năm = giữ
 * đăng nhập tới khi đăng xuất; vẫn tự gia hạn khi có dùng.
 */
import { createHash, randomBytes } from "crypto";
import { prisma } from "@/lib/prisma";
import { ParentError } from "@/lib/parent/errors";
import { TOKEN_PREFIX } from "@/shared/parent-api";

export const SESSION_DAYS = 3650;
const RENEW_BELOW_DAYS = 3000;
const TOUCH_EVERY_MS = 60 * 60_000;

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export function generateToken(): { token: string; prefix: string; tokenHash: string } {
  const token = `${TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
  return { token, prefix: token.slice(0, 12), tokenHash: hashToken(token) };
}

export async function createSession(parentId: string, meta: { deviceName?: string | null; appVersion?: string | null; deviceHash?: string | null }, now: Date = new Date()): Promise<string> {
  const t = generateToken();
  // Dọn phiên đã hết hạn / đã thu hồi quá 30 ngày của chính phụ huynh này (không có cron riêng)
  const old = new Date(now.getTime() - 30 * 86_400_000);
  await prisma.parentSession.deleteMany({ where: { parentId, OR: [{ expiresAt: { lt: old } }, { revokedAt: { lt: old } }] } });
  await prisma.parentSession.create({
    data: {
      parentId,
      tokenHash: t.tokenHash,
      prefix: t.prefix,
      deviceName: meta.deviceName?.slice(0, 80) || null,
      appVersion: meta.appVersion?.slice(0, 20) || null,
      deviceHash: meta.deviceHash || null,
      expiresAt: new Date(now.getTime() + SESSION_DAYS * 86_400_000),
    },
  });
  return t.token;
}

export interface SessionCtx {
  parentId: string;
  sessionId: string;
  mustChangePassword: boolean;
}

/** Header Authorization → phiên hợp lệ. Thiếu / sai / thu hồi / hết hạn / phụ huynh đã xoá → SESSION_EXPIRED. */
export async function authenticate(authorization: string | null | undefined, appVersion?: string | null, now: Date = new Date()): Promise<SessionCtx> {
  const m = /^Bearer\s+(\S+)$/i.exec(authorization ?? "");
  if (!m || !m[1].startsWith(TOKEN_PREFIX)) throw new ParentError("SESSION_EXPIRED", "Vì lý do an toàn, bạn cần đăng nhập lại.");
  const s = await prisma.parentSession.findUnique({
    where: { tokenHash: hashToken(m[1]) },
    select: { id: true, parentId: true, expiresAt: true, revokedAt: true, lastUsedAt: true, parent: { select: { mustChangePassword: true } } },
  });
  if (!s || s.revokedAt || s.expiresAt <= now) throw new ParentError("SESSION_EXPIRED", "Vì lý do an toàn, bạn cần đăng nhập lại.");
  const renew = s.expiresAt.getTime() - now.getTime() < RENEW_BELOW_DAYS * 86_400_000;
  if (renew || now.getTime() - s.lastUsedAt.getTime() > TOUCH_EVERY_MS) {
    await prisma.parentSession
      .update({ where: { id: s.id }, data: { lastUsedAt: now, ...(renew ? { expiresAt: new Date(now.getTime() + SESSION_DAYS * 86_400_000) } : {}), ...(appVersion ? { appVersion: appVersion.slice(0, 20) } : {}) } })
      .catch(() => {});
  }
  return { parentId: s.parentId, sessionId: s.id, mustChangePassword: s.parent.mustChangePassword };
}

export async function revokeSession(sessionId: string, now: Date = new Date()) {
  await prisma.parentSession.updateMany({ where: { id: sessionId, revokedAt: null }, data: { revokedAt: now } });
}
