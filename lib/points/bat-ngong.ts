import { createHmac, randomUUID, timingSafeEqual } from "crypto";
import type { PointSource } from "@prisma/client";
import { POINTS, isPointsEnabled } from "./config";
import { awardOnce, isEligibleStudent, lockWallet, type Tx } from "./engine";

/**
 * Bảng xếp hạng & thưởng xu vượt ải (Vừa sức 488, Thử thách 588) game Bắt Ngỗng (public/games/bat-ngong).
 *
 * Hạn chế cần biết: game chạy ở máy học sinh nên không chặn được hết gian lận,
 * máy chủ chỉ chặn vé sai/hết hạn/dùng lại và số liệu vô lý (thời gian dài hơn
 * thời gian thật, ngắn vô lý, số tim ngoài khoảng).
 *
 * Luật xếp hạng:
 * - Bảng riêng cho từng (khối 10|11|12, ải 1|2, chế độ hard 0|1).
 * - Chỉ học sinh thật đã duyệt (role=STUDENT, isApproved, !isDemo) mới lên bảng.
 * - Chọn khối thấp hơn khối tài khoản vẫn chơi được nhưng ranked:false, reason:"grade", earned:0.
 * - Ít tim mất hơn đứng trên → bằng nhau thì timeMs nhỏ hơn đứng trên → vẫn bằng thì lập trước đứng trên.
 * - Xu mỗi ải một lần: Vừa sức 488 (perStage), Thử thách 588 (perStageHard). Thắng Thử thách sau khi đã nhận Vừa sức thì
 *   cộng bù cho đủ 588; đã nhận Thử thách thì Vừa sức không cộng thêm. Không tính Bảng Vàng,
 *   không vướng giới hạn xu tự động mỗi ngày.
 */

export const BAT_NGONG_STAGES = [1, 2] as const;
export const BAT_NGONG_GRADES = [10, 11, 12] as const;
export type BatNgongStage = (typeof BAT_NGONG_STAGES)[number];
export type BatNgongGrade = (typeof BAT_NGONG_GRADES)[number];

/** Hạn tối đa một vé chơi (4 giờ) */
export const BAT_NGONG_TOKEN_TTL_MS = 4 * 60 * 60_000;
/** Thời gian đánh tối thiểu hợp lý để vượt 1 ải (60 giây; bot nhanh nhất mất 140 giây) */
export const BAT_NGONG_MIN_TIME_MS = 60_000;
/** Bù trễ mạng / lệch đồng hồ nhẹ khi so timeMs với thời gian thật */
export const BAT_NGONG_TIME_SLACK_MS = 3_000;
/** Giới hạn trên số tim mất trong 1 ải (5 tim gốc + các lần hồi tim) */
export const BAT_NGONG_MAX_HEARTS_LOST = 30;
export const BAT_NGONG_TOP_LIMIT = 30;

export interface BatNgongTokenPayload {
  userId: string;
  stage: BatNgongStage;
  grade: BatNgongGrade;
  hard: boolean;
  startedAt: number;
  nonce: string;
}

export interface BatNgongEntry {
  rank: number;
  name: string;
  heartsLost: number;
  timeMs: number;
  me: boolean;
}

export interface BatNgongBoardResponse {
  login: boolean;
  grade: BatNgongGrade | null;
  top: BatNgongEntry[];
  me: BatNgongEntry | null;
}

export type BatNgongFinishResult =
  | {
      ok: true;
      ranked: boolean;
      reason?: string;
      rank: number | null;
      best: boolean;
      earned: number;
    }
  | { ok: false; error: string };

export interface BatNgongScoreRow {
  id: string;
  userId: string;
  name: string | null;
  heartsLost: number;
  timeMs: number;
  achievedAt: Date;
}

export interface AccountInfo {
  role: string;
  isApproved: boolean;
  isDemo: boolean;
  studyClass?: { grade: number | null } | null;
}

export function parseStage(v: unknown): BatNgongStage | null {
  const n = typeof v === "string" ? (v.trim() === "" ? NaN : Number(v)) : typeof v === "number" ? v : NaN;
  return n === 1 || n === 2 ? n : null;
}

export function parseGrade(v: unknown): BatNgongGrade | null {
  const n = typeof v === "string" ? (v.trim() === "" ? NaN : Number(v)) : typeof v === "number" ? v : NaN;
  return n === 10 || n === 11 || n === 12 ? n : null;
}

export function parseHard(v: unknown): boolean | null {
  return typeof v === "boolean" ? v : null;
}

export function parseHardQuery(v: string | null): boolean | null {
  if (v === null || v === "" || v === "0" || v === "false") return false;
  if (v === "1" || v === "true") return true;
  return null;
}

const sign = (body: string) => {
  const s = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (!s) throw new Error("Thiếu AUTH_SECRET");
  return createHmac("sha256", `bat-ngong:${s}`).update(body).digest("base64url");
};

export function issueBatNgongToken(input: {
  userId: string;
  stage: BatNgongStage;
  grade: BatNgongGrade;
  hard: boolean;
  now?: number;
}): string {
  const now = input.now ?? Date.now();
  const body = Buffer.from(
    JSON.stringify({
      u: input.userId,
      st: input.stage,
      g: input.grade,
      h: input.hard ? 1 : 0,
      s: now,
      n: randomUUID(),
    }),
  ).toString("base64url");
  return `${body}.${sign(body)}`;
}

export function readBatNgongToken(token: unknown, userId: string, now = Date.now()): BatNgongTokenPayload | null {
  if (typeof token !== "string" || token.length > 600) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;
  const want = Buffer.from(sign(body));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    const stage = parseStage(p.st);
    const grade = parseGrade(p.g);
    const hard = p.h === 1 ? true : p.h === 0 ? false : null;
    if (p.u !== userId || !stage || !grade || hard === null) return null;
    if (typeof p.s !== "number" || !Number.isFinite(p.s) || typeof p.n !== "string" || !p.n) return null;
    if (p.s > now || now - p.s > BAT_NGONG_TOKEN_TTL_MS) return null;
    return { userId: p.u, stage, grade, hard, startedAt: p.s, nonce: p.n };
  } catch {
    return null;
  }
}

export function validateFinishMetrics(input: {
  heartsLost: unknown;
  timeMs: unknown;
  startedAt: number;
  now: number;
}): { ok: true; heartsLost: number; timeMs: number } | { ok: false; error: string } {
  const heartsLost = typeof input.heartsLost === "number" ? input.heartsLost : NaN;
  const timeMs = typeof input.timeMs === "number" ? input.timeMs : NaN;
  if (!Number.isInteger(heartsLost) || heartsLost < 0 || heartsLost > BAT_NGONG_MAX_HEARTS_LOST) {
    return { ok: false, error: "Số tim bị mất không hợp lệ." };
  }
  if (!Number.isInteger(timeMs) || timeMs < BAT_NGONG_MIN_TIME_MS) {
    return { ok: false, error: "Thời gian hoàn thành quá ngắn hoặc không hợp lệ." };
  }
  const realElapsed = Math.max(0, input.now - input.startedAt);
  const maxAllowed = Math.min(realElapsed + BAT_NGONG_TIME_SLACK_MS, BAT_NGONG_TOKEN_TTL_MS);
  if (timeMs > maxAllowed) {
    return { ok: false, error: "Thời gian báo vượt quá thời gian thật." };
  }
  return { ok: true, heartsLost, timeMs };
}

export function isEligibleLeaderboardUser(account: AccountInfo | null | undefined): boolean {
  return !!account && account.role === "STUDENT" && account.isApproved && !account.isDemo;
}

export function evaluateGradeEligibility(input: {
  account: AccountInfo | null | undefined;
  chosenGrade: BatNgongGrade;
}): { ranked: true; grade: BatNgongGrade } | { ranked: false; reason: "account" | "no_grade" | "grade" } {
  if (!isEligibleLeaderboardUser(input.account)) return { ranked: false, reason: "account" };
  const accountGrade = parseGrade(input.account?.studyClass?.grade);
  if (!accountGrade) return { ranked: false, reason: "no_grade" };
  if (input.chosenGrade < accountGrade) return { ranked: false, reason: "grade" };
  // Luôn dùng khối từ lớp của tài khoản, không tin khối trang gửi lên
  return { ranked: true, grade: accountGrade };
}

export function isBetterBatNgongScore(
  next: { heartsLost: number; timeMs: number },
  prev: { heartsLost: number; timeMs: number },
): boolean {
  if (next.heartsLost !== prev.heartsLost) return next.heartsLost < prev.heartsLost;
  return next.timeMs < prev.timeMs;
}

export function compareBatNgongRows(
  a: Pick<BatNgongScoreRow, "heartsLost" | "timeMs" | "achievedAt" | "id">,
  b: Pick<BatNgongScoreRow, "heartsLost" | "timeMs" | "achievedAt" | "id">,
): number {
  if (a.heartsLost !== b.heartsLost) return a.heartsLost - b.heartsLost;
  if (a.timeMs !== b.timeMs) return a.timeMs - b.timeMs;
  const ta = a.achievedAt.getTime();
  const tb = b.achievedAt.getTime();
  if (ta !== tb) return ta - tb;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

const displayName = (name: string | null | undefined) => {
  const s = name?.trim();
  return s ? s : "Học sinh";
};

export function buildBatNgongBoard(
  rows: BatNgongScoreRow[],
  viewerUserId: string,
  limit = BAT_NGONG_TOP_LIMIT,
): { top: BatNgongEntry[]; me: BatNgongEntry | null } {
  const sorted = [...rows].sort(compareBatNgongRows);
  const top: BatNgongEntry[] = [];
  let me: BatNgongEntry | null = null;
  for (let i = 0; i < sorted.length; i++) {
    const r = sorted[i];
    const entry: BatNgongEntry = {
      rank: i + 1,
      name: displayName(r.name),
      heartsLost: r.heartsLost,
      timeMs: r.timeMs,
      me: r.userId === viewerUserId,
    };
    if (i < limit) top.push(entry);
    if (entry.me) me = entry;
  }
  return { top, me };
}

interface BestRow {
  id: string;
  userId: string;
  grade: number;
  stage: number;
  hard: boolean;
  heartsLost: number;
  timeMs: number;
  achievedAt: Date;
  user?: { name: string | null };
}

interface RunRow {
  nonce: string;
  ranked: boolean;
  reason: string | null;
  rank: number | null;
  best: boolean;
  earned: number;
}

interface BatNgongModelClient {
  user: {
    findUnique: (args: unknown) => Promise<(AccountInfo & { name?: string | null }) | null>;
  };
  batNgongBest: {
    findUnique: (args: unknown) => Promise<BestRow | null>;
    findMany: (args: unknown) => Promise<BestRow[]>;
    create: (args: unknown) => Promise<BestRow>;
    update: (args: unknown) => Promise<BestRow>;
    count: (args: unknown) => Promise<number>;
  };
  batNgongRun: {
    findUnique: (args: unknown) => Promise<RunRow | null>;
    create: (args: unknown) => Promise<RunRow>;
  };
}

const RANKED_USER_WHERE = (grade: BatNgongGrade) => ({
  role: "STUDENT" as const,
  isApproved: true,
  isDemo: false,
  studyClass: { grade },
});

function betterThanWhere(record: Pick<BestRow, "id" | "heartsLost" | "timeMs" | "achievedAt">) {
  return {
    OR: [
      { heartsLost: { lt: record.heartsLost } },
      { heartsLost: record.heartsLost, timeMs: { lt: record.timeMs } },
      { heartsLost: record.heartsLost, timeMs: record.timeMs, achievedAt: { lt: record.achievedAt } },
      { heartsLost: record.heartsLost, timeMs: record.timeMs, achievedAt: record.achievedAt, id: { lt: record.id } },
    ],
  };
}

export async function finishBatNgongInTx(
  tx: Tx,
  input: {
    userId: string;
    token: unknown;
    stage?: unknown;
    heartsLost: unknown;
    timeMs: unknown;
    now?: Date;
  },
  deps?: {
    lockWallet?: typeof lockWallet;
    isEligibleStudent?: typeof isEligibleStudent;
    awardOnce?: typeof awardOnce;
    pointsEnabled?: () => boolean;
  },
): Promise<BatNgongFinishResult> {
  const now = input.now ?? new Date();
  const token = readBatNgongToken(input.token, input.userId, now.getTime());
  if (!token) return { ok: false, error: "Vé chơi không hợp lệ hoặc đã hết hạn." };

  if (input.stage !== undefined && input.stage !== null) {
    const bodyStage = parseStage(input.stage);
    if (!bodyStage || bodyStage !== token.stage) {
      return { ok: false, error: "Thông tin ải không khớp với vé chơi." };
    }
  }

  const metrics = validateFinishMetrics({
    heartsLost: input.heartsLost,
    timeMs: input.timeMs,
    startedAt: token.startedAt,
    now: now.getTime(),
  });
  if (!metrics.ok) return metrics;

  const doLock = deps?.lockWallet ?? lockWallet;
  const doEligible = deps?.isEligibleStudent ?? isEligibleStudent;
  const doAward = deps?.awardOnce ?? awardOnce;
  const pointsOn = deps?.pointsEnabled ?? isPointsEnabled;
  const db = tx as unknown as BatNgongModelClient;

  await doLock(tx, input.userId);

  // Gửi lại cùng vé → trả đúng kết quả lần đầu, không cập nhật kỷ lục, không cộng thêm xu
  const prevRun = await db.batNgongRun.findUnique({ where: { nonce: token.nonce } });
  if (prevRun) {
    return {
      ok: true,
      ranked: prevRun.ranked,
      ...(prevRun.reason ? { reason: prevRun.reason } : {}),
      rank: prevRun.rank,
      best: prevRun.best,
      earned: prevRun.earned,
    };
  }

  const account = await db.user.findUnique({
    where: { id: input.userId },
    select: { role: true, isApproved: true, isDemo: true, studyClass: { select: { grade: true } } },
  });
  const elig = evaluateGradeEligibility({ account, chosenGrade: token.grade });
  if (!elig.ranked) {
    await db.batNgongRun.create({
      data: {
        nonce: token.nonce,
        userId: input.userId,
        stage: token.stage,
        hard: token.hard,
        grade: token.grade,
        heartsLost: metrics.heartsLost,
        timeMs: metrics.timeMs,
        ranked: false,
        reason: elig.reason,
        rank: null,
        best: false,
        earned: 0,
      },
    });
    return { ok: true, ranked: false, reason: elig.reason, rank: null, best: false, earned: 0 };
  }

  // Cập nhật kỷ lục tốt nhất cho (userId, stage, hard)
  const existing = await db.batNgongBest.findUnique({
    where: { userId_stage_hard: { userId: input.userId, stage: token.stage, hard: token.hard } },
  });

  let currentBest: BestRow;
  let isNewBest = false;
  if (!existing) {
    currentBest = await db.batNgongBest.create({
      data: {
        userId: input.userId,
        grade: elig.grade,
        stage: token.stage,
        hard: token.hard,
        heartsLost: metrics.heartsLost,
        timeMs: metrics.timeMs,
        achievedAt: now,
      },
    });
    isNewBest = true;
  } else if (isBetterBatNgongScore(metrics, existing)) {
    currentBest = await db.batNgongBest.update({
      where: { id: existing.id },
      data: {
        grade: elig.grade,
        heartsLost: metrics.heartsLost,
        timeMs: metrics.timeMs,
        achievedAt: now,
      },
    });
    isNewBest = true;
  } else if (existing.grade !== elig.grade) {
    currentBest = await db.batNgongBest.update({
      where: { id: existing.id },
      data: { grade: elig.grade },
    });
  } else {
    currentBest = existing;
  }

  const betterCount = await db.batNgongBest.count({
    where: {
      grade: elig.grade,
      stage: token.stage,
      hard: token.hard,
      user: RANKED_USER_WHERE(elig.grade),
      ...betterThanWhere(currentBest),
    },
  });
  const rank = betterCount + 1;

  // Mỗi ải một lần cho mỗi mức; trừ phần đã nhận ở mức kia nên một ải không bao giờ quá mức Thử thách
  let earned = 0;
  const key = `BAT_NGONG:STAGE:${token.stage}`;
  const reward = token.hard ? POINTS.batNgong.perStageHard : POINTS.batNgong.perStage;
  if (pointsOn() && reward > 0 && (await doEligible(tx, input.userId))) {
    const got = await tx.pointLedger.aggregate({
      where: { userId: input.userId, key: { in: [key, `${key}:HARD`] }, currency: "XU" },
      _sum: { amount: true },
    });
    earned = await doAward(tx, {
      userId: input.userId,
      amount: reward - (got._sum.amount ?? 0),
      source: "BAT_NGONG" as PointSource,
      key: token.hard ? `${key}:HARD` : key,
      capped: false,
      countsAsEarning: false,
      now,
      reason: `Vượt ải ${token.stage} game Bắt Ngỗng${token.hard ? " (Thử thách)" : ""}`,
    });
  }

  await db.batNgongRun.create({
    data: {
      nonce: token.nonce,
      userId: input.userId,
      stage: token.stage,
      hard: token.hard,
      grade: elig.grade,
      heartsLost: metrics.heartsLost,
      timeMs: metrics.timeMs,
      ranked: true,
      reason: null,
      rank,
      best: isNewBest,
      earned,
    },
  });

  return { ok: true, ranked: true, rank, best: isNewBest, earned };
}

export async function getBatNgongLeaderboard(
  dbRaw: unknown,
  input: {
    userId: string;
    stage: BatNgongStage;
    hard: boolean;
    fallbackGrade?: BatNgongGrade | null;
    limit?: number;
  },
): Promise<BatNgongBoardResponse> {
  const db = dbRaw as BatNgongModelClient;
  const limit = input.limit ?? BAT_NGONG_TOP_LIMIT;
  const user = await db.user.findUnique({
    where: { id: input.userId },
    select: { role: true, isApproved: true, isDemo: true, studyClass: { select: { grade: true } } },
  });

  const ownGrade = parseGrade(user?.studyClass?.grade);
  const canPickGrade = !!user && (user.role === "ADMIN" || user.role === "TEACHER");
  const grade = ownGrade ?? (canPickGrade ? (input.fallbackGrade ?? null) : null);
  if (!grade) return { login: true, grade: null, top: [], me: null };

  const rows = await db.batNgongBest.findMany({
    where: { grade, stage: input.stage, hard: input.hard, user: RANKED_USER_WHERE(grade) },
    orderBy: [{ heartsLost: "asc" }, { timeMs: "asc" }, { achievedAt: "asc" }, { id: "asc" }],
    take: limit,
    select: {
      id: true,
      userId: true,
      heartsLost: true,
      timeMs: true,
      achievedAt: true,
      user: { select: { name: true } },
    },
  });

  const board = buildBatNgongBoard(
    rows.map((r) => ({
      id: r.id,
      userId: r.userId,
      name: r.user?.name ?? null,
      heartsLost: r.heartsLost,
      timeMs: r.timeMs,
      achievedAt: r.achievedAt,
    })),
    input.userId,
    limit,
  );

  if (!board.me && isEligibleLeaderboardUser(user)) {
    const mine = await db.batNgongBest.findUnique({
      where: { userId_stage_hard: { userId: input.userId, stage: input.stage, hard: input.hard } },
      select: {
        id: true,
        userId: true,
        grade: true,
        heartsLost: true,
        timeMs: true,
        achievedAt: true,
        user: { select: { name: true } },
      },
    });
    if (mine && mine.grade === grade) {
      const betterCount = await db.batNgongBest.count({
        where: { grade, stage: input.stage, hard: input.hard, user: RANKED_USER_WHERE(grade), ...betterThanWhere(mine) },
      });
      board.me = {
        rank: betterCount + 1,
        name: displayName(mine.user?.name),
        heartsLost: mine.heartsLost,
        timeMs: mine.timeMs,
        me: true,
      };
    }
  }

  return { login: true, grade, top: board.top, me: board.me };
}
