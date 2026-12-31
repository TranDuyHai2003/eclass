import { createHmac, randomUUID, timingSafeEqual } from "crypto";
import { focusXuFor } from "./config";
import { awardOnce, isEligibleStudent, lockWallet, vietnamDayStart, type Tx } from "./engine";

/**
 * Xu tự học ở Vườn Tập Trung (public/games/vuon-tap-trung). PLAN: docs/ai-reviews/vuon-tap-trung/PLAN.md
 *
 * Trang tĩnh tự đếm giờ nên không tin số phút trang gửi lên: lúc gieo hạt, máy chủ phát vé có ký ghi giờ bắt đầu;
 * lúc cất cây, số phút được ghi là số NHỎ hơn giữa phút trang báo và phút thật trôi qua ở máy chủ (bảng FocusGardenRun).
 * Mở nhiều tab cùng lúc cũng không được thêm: thời gian chỉ tính từ sau lần ghi gần nhất.
 * Xu tính theo TỔNG phút trong ngày (POINTS.focusGarden.tiers), mỗi lần chỉ cộng phần còn thiếu so với mức đã đạt.
 */
const TOKEN_TTL_MS = 12 * 60 * 60_000;
/** Bù trễ mạng lúc gửi yêu cầu bắt đầu */
const SLACK_MIN = 1;

const sign = (body: string) => {
  const s = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (!s) throw new Error("Thiếu AUTH_SECRET");
  return createHmac("sha256", `vuon-tap-trung:${s}`).update(body).digest("base64url");
};

export function issueFocusToken(userId: string, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ u: userId, s: now, n: randomUUID() })).toString("base64url");
  return `${body}.${sign(body)}`;
}

export function readFocusToken(token: unknown, userId: string, now = Date.now()): { startedAt: number; nonce: string } | null {
  if (typeof token !== "string" || token.length > 600) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const want = Buffer.from(sign(body));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (p.u !== userId || typeof p.s !== "number" || typeof p.n !== "string") return null;
    if (p.s > now || now - p.s > TOKEN_TTL_MS) return null;
    return { startedAt: p.s, nonce: p.n };
  } catch {
    return null;
  }
}

const GRANTED = (userId: string) => ({ userId, source: "FOCUS_GARDEN" as const, amount: { gt: 0 } });

/** Xu đã nhận ở vườn hôm nay (giờ VN) */
export async function focusXuToday(tx: Tx, userId: string, now = new Date()): Promise<number> {
  const agg = await tx.pointLedger.aggregate({ where: { ...GRANTED(userId), createdAt: { gte: vietnamDayStart(now) } }, _sum: { amount: true } });
  return agg._sum.amount ?? 0;
}

/** Tổng phút đã học ở vườn hôm nay (giờ VN), gồm cả phiên chưa đủ mức xu */
export async function focusMinutesToday(tx: Tx, userId: string, now = new Date()): Promise<number> {
  const agg = await tx.focusGardenRun.aggregate({ where: { userId, createdAt: { gte: vietnamDayStart(now) } }, _sum: { minutes: true } });
  return agg._sum.minutes ?? 0;
}

export type FocusClaim = { ok: true; earned: number; today: number; minutes: number } | { ok: false; error: string };

/** Ghi giờ và nhận xu cho một cây vừa trồng xong. Gọi lại cùng vé (mất mạng) trả đúng số đã nhận, không cộng thêm. */
export async function claimFocusInTx(tx: Tx, p: { userId: string; token: unknown; minutes: unknown; now?: Date }): Promise<FocusClaim> {
  const now = p.now ?? new Date();
  const t = readFocusToken(p.token, p.userId, now.getTime());
  if (!t) return { ok: false, error: "Phiên học không hợp lệ hoặc đã quá hạn." };
  if (!(await isEligibleStudent(tx, p.userId))) return { ok: false, error: "Tài khoản này không tính xu." };
  await lockWallet(tx, p.userId);

  const today = await focusXuToday(tx, p.userId, now);
  const before = await focusMinutesToday(tx, p.userId, now);
  const prev = await tx.focusGardenRun.findUnique({ where: { nonce: t.nonce }, select: { earned: true } });
  if (prev) return { ok: true, earned: prev.earned, today, minutes: before };

  // Phần bù trễ mạng nằm trong max(...) nên gửi nhiều vé liên tiếp cũng không cộng dồn được phần bù
  const last = await tx.focusGardenRun.findFirst({ where: { userId: p.userId }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
  const from = Math.max(t.startedAt - SLACK_MIN * 60_000, last?.createdAt.getTime() ?? 0);
  const real = Math.max(0, (now.getTime() - from) / 60_000);
  const told = Number(p.minutes);
  const minutes = Number.isFinite(told) ? Math.max(0, Math.min(told, real)) : 0;
  const total = before + minutes;
  const earned = await awardOnce(tx, {
    userId: p.userId,
    amount: focusXuFor(total) - today,
    source: "FOCUS_GARDEN",
    key: `FOCUS:${t.nonce}`,
    reason: `Tự học tổng ${Math.floor(total + 1e-6)} phút trong ngày ở Vườn Tập Trung`,
  });
  await tx.focusGardenRun.create({ data: { nonce: t.nonce, userId: p.userId, minutes, earned, createdAt: now } });
  return { ok: true, earned, today: today + earned, minutes: total };
}
