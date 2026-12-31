/**
 * Kiểm thử Bắt Ngỗng (bảng xếp hạng & 488 xu vượt ải) hoàn toàn trong bộ nhớ — KHÔNG cần DB thật, KHÔNG đọc .env.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { AUTO_CAPPED_SOURCES, EARNING_SOURCES, POINTS, SOURCE_LABEL, earningRules } from "@/lib/points/config";
import {
  BAT_NGONG_MAX_HEARTS_LOST,
  BAT_NGONG_MIN_TIME_MS,
  BAT_NGONG_TIME_SLACK_MS,
  BAT_NGONG_TOKEN_TTL_MS,
  buildBatNgongBoard,
  compareBatNgongRows,
  evaluateGradeEligibility,
  finishBatNgongInTx,
  getBatNgongLeaderboard,
  issueBatNgongToken,
  parseGrade,
  parseHard,
  parseHardQuery,
  parseStage,
  readBatNgongToken,
  validateFinishMetrics,
} from "@/lib/points/bat-ngong";

process.env.AUTH_SECRET ||= "unit-test-secret-bat-ngong";

interface MemUser {
  id: string;
  name: string | null;
  email: string;
  role: "STUDENT" | "TEACHER" | "ADMIN";
  isApproved: boolean;
  isDemo: boolean;
  studentType: "OFFLINE" | "ONLINE";
  xuEnabled: boolean;
  grade: number | null;
}

interface MemBest {
  id: string;
  userId: string;
  grade: number;
  stage: number;
  hard: boolean;
  heartsLost: number;
  timeMs: number;
  achievedAt: Date;
}

interface MemRun {
  nonce: string;
  userId: string;
  stage: number;
  hard: boolean;
  grade: number;
  heartsLost: number;
  timeMs: number;
  ranked: boolean;
  reason: string | null;
  rank: number | null;
  best: boolean;
  earned: number;
}

interface MemLedger {
  userId: string;
  key: string;
  amount: number;
  source: string;
  countsAsEarning: boolean;
}

function createMemoryEnv() {
  const users = new Map<string, MemUser>();
  const bests: MemBest[] = [];
  const runs = new Map<string, MemRun>();
  const ledger: MemLedger[] = [];
  const wallets = new Map<string, { balance: number; lifetimeEarned: number }>();
  let seq = 0;

  const addUser = (u: Partial<MemUser> & { id: string }) => {
    const full: MemUser = {
      name: `HS ${u.id}`,
      email: `${u.id}@example.com`,
      role: "STUDENT",
      isApproved: true,
      isDemo: false,
      studentType: "OFFLINE",
      xuEnabled: false,
      grade: 12,
      ...u,
    };
    users.set(full.id, full);
    wallets.set(full.id, { balance: 0, lifetimeEarned: 0 });
    return full;
  };

  const matchCmp = (val: number | string | Date, cond: any) => {
    const v = val instanceof Date ? val.getTime() : val;
    if (cond && typeof cond === "object" && "lt" in cond) {
      const c = cond.lt instanceof Date ? cond.lt.getTime() : cond.lt;
      return v < c;
    }
    const c = cond instanceof Date ? cond.getTime() : cond;
    return v === c;
  };

  const matchesWhere = (row: MemBest, where: any): boolean => {
    if (where.grade !== undefined && row.grade !== where.grade) return false;
    if (where.stage !== undefined && row.stage !== where.stage) return false;
    if (where.hard !== undefined && row.hard !== where.hard) return false;
    if (where.user) {
      const u = users.get(row.userId);
      if (!u) return false;
      if (where.user.role && u.role !== where.user.role) return false;
      if (where.user.isApproved !== undefined && u.isApproved !== where.user.isApproved) return false;
      if (where.user.isDemo !== undefined && u.isDemo !== where.user.isDemo) return false;
      if (where.user.studyClass?.grade !== undefined && u.grade !== where.user.studyClass.grade) return false;
    }
    if (where.OR) {
      return where.OR.some((branch: any) =>
        Object.entries(branch).every(([k, cond]) => matchCmp((row as any)[k], cond)),
      );
    }
    return true;
  };

  const db = {
    user: {
      findUnique: async ({ where }: any) => {
        const u = users.get(where.id);
        if (!u) return null;
        return {
          name: u.name,
          role: u.role,
          isApproved: u.isApproved,
          isDemo: u.isDemo,
          studentType: u.studentType,
          xuEnabled: u.xuEnabled,
          studyClass: u.grade === null ? null : { grade: u.grade },
        };
      },
    },
    batNgongBest: {
      findUnique: async ({ where }: any) => {
        const k = where.userId_stage_hard;
        const found = bests.find((r) => r.userId === k.userId && r.stage === k.stage && r.hard === k.hard);
        if (!found) return null;
        return { ...found, user: { name: users.get(found.userId)?.name ?? null } };
      },
      findMany: async ({ where, take }: any) => {
        const filtered = bests.filter((r) => matchesWhere(r, where)).sort(compareBatNgongRows);
        return filtered.slice(0, take ?? filtered.length).map((r) => ({
          ...r,
          user: { name: users.get(r.userId)?.name ?? null },
        }));
      },
      create: async ({ data }: any) => {
        const row: MemBest = { id: `b${String(++seq).padStart(4, "0")}`, ...data };
        bests.push(row);
        return { ...row };
      },
      update: async ({ where, data }: any) => {
        const row = bests.find((r) => r.id === where.id)!;
        Object.assign(row, data);
        return { ...row };
      },
      count: async ({ where }: any) => bests.filter((r) => matchesWhere(r, where)).length,
    },
    pointLedger: {
      aggregate: async ({ where }: any) => ({
        _sum: { amount: ledger.filter((l) => l.userId === where.userId && where.key.in.includes(l.key)).reduce((s, l) => s + l.amount, 0) },
      }),
    },
    batNgongRun: {
      findUnique: async ({ where }: any) => runs.get(where.nonce) ?? null,
      create: async ({ data }: any) => {
        runs.set(data.nonce, { ...data });
        return { ...data };
      },
    },
  };

  const deps = {
    lockWallet: async () => ({} as any),
    isEligibleStudent: async (_tx: any, userId: string) => {
      const u = users.get(userId);
      return !!u && u.role === "STUDENT" && u.isApproved && !u.isDemo && (u.studentType === "OFFLINE" || u.xuEnabled);
    },
    awardOnce: async (_tx: any, e: any) => {
      const net = ledger.filter((l) => l.userId === e.userId && l.key === e.key).reduce((s, l) => s + l.amount, 0);
      if (net > 0 || e.amount <= 0) return 0;
      // Verify Bắt Ngỗng does not use daily auto cap
      assert.equal(e.capped, false);
      assert.equal(e.countsAsEarning, false);
      ledger.push({ userId: e.userId, key: e.key, amount: e.amount, source: e.source, countsAsEarning: !!e.countsAsEarning });
      const w = wallets.get(e.userId)!;
      w.balance += e.amount;
      if (e.countsAsEarning) w.lifetimeEarned += e.amount;
      return e.amount;
    },
    pointsEnabled: () => true,
  };

  const finish = (p: { userId: string; token: unknown; stage?: unknown; heartsLost: unknown; timeMs: unknown; now: number }) =>
    finishBatNgongInTx(db as any, { ...p, now: new Date(p.now) }, deps);

  return { users, bests, runs, ledger, wallets, addUser, db, finish, deps };
}

const T0 = Date.UTC(2026, 11, 29, 10, 0, 0);

describe("Cấu hình Xu Bắt Ngỗng", () => {
  test("mức thưởng 488 xu trong POINTS, có nhãn, không vào Bảng Vàng, không vướng trần tự động ngày", () => {
    assert.equal(POINTS.batNgong.perStage, 488);
    assert.equal(POINTS.batNgong.perStageHard, 588);
    assert.equal(SOURCE_LABEL.BAT_NGONG, "Bắt Ngỗng");
    assert.equal((EARNING_SOURCES as readonly string[]).includes("BAT_NGONG"), false);
    assert.equal((AUTO_CAPPED_SOURCES as readonly string[]).includes("BAT_NGONG"), false);
    const rule = earningRules().find((r) => r.label.includes("Bắt Ngỗng"));
    assert.ok(rule && rule.points === "+488 / 588");
  });

  test("bộ phân tích tham số parseStage / parseGrade / parseHard / parseHardQuery", () => {
    assert.equal(parseStage(1), 1);
    assert.equal(parseStage("2"), 2);
    assert.equal(parseStage(3), null);
    assert.equal(parseStage(""), null);
    assert.equal(parseGrade(10), 10);
    assert.equal(parseGrade("12"), 12);
    assert.equal(parseGrade(9), null);
    assert.equal(parseHard(true), true);
    assert.equal(parseHard(false), false);
    assert.equal(parseHard("true"), null);
    assert.equal(parseHardQuery(null), false);
    assert.equal(parseHardQuery("0"), false);
    assert.equal(parseHardQuery("1"), true);
    assert.equal(parseHardQuery("abc"), null);
  });
});

describe("Vé chơi có ký & kiểm tra số liệu", () => {
  test("phát vé có ký grade + hard + stage, đọc lại chính xác; từ chối vé giả / người khác / quá hạn / tương lai", () => {
    const tok = issueBatNgongToken({ userId: "u1", stage: 2, grade: 11, hard: true, now: T0 });
    const parsed = readBatNgongToken(tok, "u1", T0 + 60_000);
    assert.ok(parsed);
    assert.equal(parsed.stage, 2);
    assert.equal(parsed.grade, 11);
    assert.equal(parsed.hard, true);
    assert.equal(parsed.startedAt, T0);

    assert.equal(readBatNgongToken(tok.slice(0, -2) + "xx", "u1", T0 + 60_000), null);
    assert.equal(readBatNgongToken("a.b.c", "u1", T0 + 60_000), null);
    assert.equal(readBatNgongToken(null, "u1", T0 + 60_000), null);
    assert.equal(readBatNgongToken(tok, "u2", T0 + 60_000), null);
    assert.equal(readBatNgongToken(tok, "u1", T0 - 1), null);
    assert.equal(readBatNgongToken(tok, "u1", T0 + BAT_NGONG_TOKEN_TTL_MS + 1), null);
  });

  test("từ chối thời gian ngắn vô lý, dài hơn thời gian thật, số tim ngoài khoảng", () => {
    const ok = validateFinishMetrics({ heartsLost: 0, timeMs: 60_000, startedAt: T0, now: T0 + 60_000 });
    assert.equal(ok.ok, true);
    assert.equal(validateFinishMetrics({ heartsLost: 0, timeMs: 60_000 + BAT_NGONG_TIME_SLACK_MS, startedAt: T0, now: T0 + 60_000 }).ok, true);

    assert.equal(validateFinishMetrics({ heartsLost: 0, timeMs: BAT_NGONG_MIN_TIME_MS - 1, startedAt: T0, now: T0 + 120_000 }).ok, false);
    assert.equal(validateFinishMetrics({ heartsLost: 0, timeMs: 60_000 + BAT_NGONG_TIME_SLACK_MS + 1, startedAt: T0, now: T0 + 60_000 }).ok, false);
    assert.equal(validateFinishMetrics({ heartsLost: -1, timeMs: 60_000, startedAt: T0, now: T0 + 120_000 }).ok, false);
    assert.equal(validateFinishMetrics({ heartsLost: BAT_NGONG_MAX_HEARTS_LOST + 1, timeMs: 60_000, startedAt: T0, now: T0 + 120_000 }).ok, false);
    assert.equal(validateFinishMetrics({ heartsLost: 1.5, timeMs: 60_000, startedAt: T0, now: T0 + 120_000 }).ok, false);
    assert.equal(validateFinishMetrics({ heartsLost: "1", timeMs: 60_000, startedAt: T0, now: T0 + 120_000 }).ok, false);
  });

  test("điều kiện khối lớp & tài khoản", () => {
    assert.deepEqual(
      evaluateGradeEligibility({ account: { role: "STUDENT", isApproved: true, isDemo: false, studyClass: { grade: 12 } }, chosenGrade: 11 }),
      { ranked: false, reason: "grade" },
    );
    assert.deepEqual(
      evaluateGradeEligibility({ account: { role: "STUDENT", isApproved: true, isDemo: false, studyClass: { grade: 10 } }, chosenGrade: 12 }),
      { ranked: true, grade: 10 },
    );
    assert.deepEqual(
      evaluateGradeEligibility({ account: { role: "STUDENT", isApproved: true, isDemo: false, studyClass: { grade: null } }, chosenGrade: 10 }),
      { ranked: false, reason: "no_grade" },
    );
    assert.deepEqual(
      evaluateGradeEligibility({ account: { role: "STUDENT", isApproved: true, isDemo: true, studyClass: { grade: 12 } }, chosenGrade: 12 }),
      { ranked: false, reason: "account" },
    );
  });
});

describe("Luồng xếp hạng & thưởng 488 xu (mô phỏng DB trong bộ nhớ)", () => {
  test("thứ tự xếp hạng: ít tim mất → nhanh hơn → lập trước; giữ kỷ lục riêng từng chế độ", async () => {
    const env = createMemoryEnv();
    env.addUser({ id: "an", name: "An", grade: 12 });
    env.addUser({ id: "binh", name: "Bình", grade: 12 });
    env.addUser({ id: "chi", name: "Chi", grade: 12 });
    env.addUser({ id: "dung", name: "Dũng", grade: 12 });

    // An: 1 tim, 90s, lập trước (T0 + 90s)
    const rAn = await env.finish({
      userId: "an", token: issueBatNgongToken({ userId: "an", stage: 1, grade: 12, hard: false, now: T0 }),
      stage: 1, heartsLost: 1, timeMs: 90_000, now: T0 + 90_000,
    });
    assert.deepEqual(rAn, { ok: true, ranked: true, rank: 1, best: true, earned: 488 });

    // Bình: bằng hệt An (1 tim, 90s) nhưng lập SAU → hạng 2 (hai người bằng nhau!)
    const rBinh = await env.finish({
      userId: "binh", token: issueBatNgongToken({ userId: "binh", stage: 1, grade: 12, hard: false, now: T0 + 1000 }),
      stage: 1, heartsLost: 1, timeMs: 90_000, now: T0 + 91_000,
    });
    assert.deepEqual(rBinh, { ok: true, ranked: true, rank: 2, best: true, earned: 488 });

    // Chi: 1 tim, 70s (nhanh hơn An) → hạng 1
    const rChi = await env.finish({
      userId: "chi", token: issueBatNgongToken({ userId: "chi", stage: 1, grade: 12, hard: false, now: T0 + 2000 }),
      stage: 1, heartsLost: 1, timeMs: 70_000, now: T0 + 72_000,
    });
    assert.deepEqual(rChi, { ok: true, ranked: true, rank: 1, best: true, earned: 488 });

    // Dũng: 0 tim, 150s (ít tim mất hơn dù chậm hơn) → hạng 1
    const rDung = await env.finish({
      userId: "dung", token: issueBatNgongToken({ userId: "dung", stage: 1, grade: 12, hard: false, now: T0 + 3000 }),
      stage: 1, heartsLost: 0, timeMs: 150_000, now: T0 + 153_000,
    });
    assert.deepEqual(rDung, { ok: true, ranked: true, rank: 1, best: true, earned: 488 });

    const board = await getBatNgongLeaderboard(env.db, { userId: "an", stage: 1, hard: false });
    assert.equal(board.grade, 12);
    assert.deepEqual(board.top.map((e) => [e.rank, e.name, e.heartsLost, e.timeMs, e.me]), [
      [1, "Dũng", 0, 150_000, false],
      [2, "Chi", 1, 70_000, false],
      [3, "An", 1, 90_000, true],
      [4, "Bình", 1, 90_000, false],
    ]);
    assert.equal(board.me?.rank, 3);
    // Tuyệt đối không lộ email hay userId
    for (const row of board.top) {
      assert.equal("email" in row, false);
      assert.equal("userId" in row, false);
    }

    // Chế độ hard tách riêng: An chơi hard ải 1 được xếp hạng riêng và chỉ cộng bù 100 xu cho đủ 588
    const rAnHard = await env.finish({
      userId: "an", token: issueBatNgongToken({ userId: "an", stage: 1, grade: 12, hard: true, now: T0 + 200_000 }),
      stage: 1, heartsLost: 2, timeMs: 100_000, now: T0 + 300_000,
    });
    assert.deepEqual(rAnHard, { ok: true, ranked: true, rank: 1, best: true, earned: 100 });
    assert.equal((await getBatNgongLeaderboard(env.db, { userId: "an", stage: 1, hard: true })).top.length, 1);

    // An chơi ải 2 chế độ hard → nhận thẳng 588 xu (tổng 1176 xu, lifetimeEarned vẫn 0!)
    const rAnS2 = await env.finish({
      userId: "an", token: issueBatNgongToken({ userId: "an", stage: 2, grade: 12, hard: true, now: T0 + 400_000 }),
      stage: 2, heartsLost: 0, timeMs: 80_000, now: T0 + 480_000,
    });
    assert.deepEqual(rAnS2, { ok: true, ranked: true, rank: 1, best: true, earned: 588 });
    assert.equal(env.wallets.get("an")!.balance, 1176);
    assert.equal(env.wallets.get("an")!.lifetimeEarned, 0);
  });

  test("gửi lại cùng vé hai lần (kể cả cố sửa số tốt hơn): trả đúng kết quả lần đầu, không cộng thêm xu", async () => {
    const env = createMemoryEnv();
    env.addUser({ id: "an", name: "An", grade: 11 });
    const tok = issueBatNgongToken({ userId: "an", stage: 1, grade: 11, hard: false, now: T0 });
    const r1 = await env.finish({ userId: "an", token: tok, stage: 1, heartsLost: 2, timeMs: 100_000, now: T0 + 100_000 });
    const r2 = await env.finish({ userId: "an", token: tok, stage: 1, heartsLost: 0, timeMs: 70_000, now: T0 + 105_000 });
    assert.deepEqual(r1, { ok: true, ranked: true, rank: 1, best: true, earned: 488 });
    assert.deepEqual(r2, r1);
    assert.equal(env.bests[0].heartsLost, 2);
    assert.equal(env.bests[0].timeMs, 100_000);
    assert.equal(env.wallets.get("an")!.balance, 488);
  });

  test("vé giả / lệch ải / thời gian vô lý bị từ chối (ok: false)", async () => {
    const env = createMemoryEnv();
    env.addUser({ id: "an", name: "An", grade: 12 });
    const tok = issueBatNgongToken({ userId: "an", stage: 1, grade: 12, hard: false, now: T0 });

    assert.equal((await env.finish({ userId: "an", token: "fake.sig", stage: 1, heartsLost: 0, timeMs: 60_000, now: T0 + 60_000 })).ok, false);
    assert.equal((await env.finish({ userId: "an", token: tok, stage: 2, heartsLost: 0, timeMs: 60_000, now: T0 + 60_000 })).ok, false);
    assert.equal((await env.finish({ userId: "an", token: tok, stage: 1, heartsLost: 0, timeMs: 90_000, now: T0 + 60_000 })).ok, false);
    assert.equal((await env.finish({ userId: "an", token: tok, stage: 1, heartsLost: 0, timeMs: 5_000, now: T0 + 60_000 })).ok, false);
    assert.equal((await env.finish({ userId: "an", token: tok, stage: 1, heartsLost: 99, timeMs: 60_000, now: T0 + 60_000 })).ok, false);
    assert.equal(env.wallets.get("an")!.balance, 0);
    assert.equal(env.bests.length, 0);
  });

  test("chọn khối thấp hơn → không xếp hạng, không nhận xu; chọn khối cao hơn → xếp vào khối tài khoản", async () => {
    const env = createMemoryEnv();
    env.addUser({ id: "hs12", name: "Lớp 12", grade: 12 });
    env.addUser({ id: "hs10", name: "Lớp 10", grade: 10 });

    const low = await env.finish({
      userId: "hs12", token: issueBatNgongToken({ userId: "hs12", stage: 1, grade: 10, hard: false, now: T0 }),
      stage: 1, heartsLost: 0, timeMs: 60_000, now: T0 + 60_000,
    });
    assert.deepEqual(low, { ok: true, ranked: false, reason: "grade", rank: null, best: false, earned: 0 });
    assert.equal(env.wallets.get("hs12")!.balance, 0);

    const high = await env.finish({
      userId: "hs10", token: issueBatNgongToken({ userId: "hs10", stage: 1, grade: 12, hard: false, now: T0 }),
      stage: 1, heartsLost: 1, timeMs: 65_000, now: T0 + 65_000,
    });
    assert.deepEqual(high, { ok: true, ranked: true, rank: 1, best: true, earned: 488 });
    assert.equal(env.bests[0].grade, 10, "phải lưu theo khối của tài khoản");
    assert.equal((await getBatNgongLeaderboard(env.db, { userId: "hs10", stage: 1, hard: false })).grade, 10);
    assert.equal((await getBatNgongLeaderboard(env.db, { userId: "hs12", stage: 1, hard: false })).top.length, 0);
  });

  test("demo, admin, giáo viên không lên bảng và không nhận xu; online chưa bật xu vẫn lên bảng với earned=0", async () => {
    const env = createMemoryEnv();
    env.addUser({ id: "demo", isDemo: true, grade: 12 });
    env.addUser({ id: "adm", role: "ADMIN", grade: 12 });
    env.addUser({ id: "gv", role: "TEACHER", grade: 12 });
    env.addUser({ id: "onl", name: "Online", studentType: "ONLINE", xuEnabled: false, grade: 12 });

    for (const id of ["demo", "adm", "gv"]) {
      const r = await env.finish({
        userId: id, token: issueBatNgongToken({ userId: id, stage: 1, grade: 12, hard: false, now: T0 }),
        stage: 1, heartsLost: 0, timeMs: 61_000, now: T0 + 61_000,
      });
      assert.deepEqual(r, { ok: true, ranked: false, reason: "account", rank: null, best: false, earned: 0 });
      assert.equal(env.wallets.get(id)!.balance, 0);
    }

    const rOnl = await env.finish({
      userId: "onl", token: issueBatNgongToken({ userId: "onl", stage: 1, grade: 12, hard: false, now: T0 }),
      stage: 1, heartsLost: 1, timeMs: 60_000, now: T0 + 60_000,
    });
    assert.deepEqual(rOnl, { ok: true, ranked: true, rank: 1, best: true, earned: 0 });
    const board = await getBatNgongLeaderboard(env.db, { userId: "gv", stage: 1, hard: false, fallbackGrade: 12 });
    assert.equal(board.top.length, 1);
    assert.equal(board.top[0].name, "Online");
  });

  test("tính đúng rank của me khi đứng ngoài top 30", async () => {
    const env = createMemoryEnv();
    for (let i = 1; i <= 32; i++) {
      const id = `u${i}`;
      env.addUser({ id, name: `Bạn ${i}`, grade: 12 });
      await env.finish({
        userId: id, token: issueBatNgongToken({ userId: id, stage: 1, grade: 12, hard: false, now: T0 + i }),
        stage: 1, heartsLost: i <= 30 ? 0 : 1, timeMs: 60_000 + i * 1000, now: T0 + 120_000,
      });
    }
    const board = await getBatNgongLeaderboard(env.db, { userId: "u32", stage: 1, hard: false });
    assert.equal(board.top.length, 30);
    assert.equal(board.me?.rank, 32);
    assert.equal(board.me?.me, true);
    assert.equal(board.me?.name, "Bạn 32");
    assert.equal(buildBatNgongBoard([], "u32").me, null);
  });

  test("thầy đổi mức xu qua POINTS.batNgong.perStage thì thưởng đổi theo", async () => {
    const env = createMemoryEnv();
    env.addUser({ id: "an", grade: 12 });
    const prev = POINTS.batNgong.perStage;
    (POINTS.batNgong as { perStage: number }).perStage = 300;
    try {
      const r = await env.finish({
        userId: "an", token: issueBatNgongToken({ userId: "an", stage: 1, grade: 12, hard: false, now: T0 }),
        stage: 1, heartsLost: 0, timeMs: 60_000, now: T0 + 60_000,
      });
      assert.equal(r.ok && r.earned, 300);
    } finally {
      (POINTS.batNgong as { perStage: number }).perStage = prev;
    }
  });
});
