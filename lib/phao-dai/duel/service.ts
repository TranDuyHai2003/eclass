/**
 * "Đấu Pha Lê" phía máy chủ (hợp đồng: api.ts; test: tests/phao-dai-duel-service.test.ts).
 * Nguồn sự thật: vàng, Pha Lê nhỏ, kết quả đều tính từ `DuelMatch.state`; máy người chơi chỉ gửi lựa chọn.
 * Mọi việc có ghi đều khoá dòng theo một thứ tự: nhà (mã nhỏ trước) rồi mới tới trận, nên bấm hai lần hay hai người công nhau
 * cùng lúc không cộng trùng và không khoá chéo.
 */
import { randomInt } from "crypto";
import { Prisma, type DuelHome, type DuelMatch } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { vietnamDayStart } from "@/lib/points/engine";
import { generateQuestion, publicQuestion } from "../questions";
import { PhaoDaiError, checkAnswer, nextQuestion, rateLimit } from "../service";
import { readToken } from "../token";
import type { ActiveMatch, AnswerRes, FoeCard, HomeRes, LobbyRes, LogItem, OpenRes, QuestionRes, RoundRes, StartRes } from "./api";
import { applyHome, botHome, BOTS, HOME_RULES, homePower, lootOf, newHome, prizeOf, storageCap, type BotLevel, type HomeAction } from "./home";
import { answer, checkOrders, createMatch, matchEnd, playRound } from "./match";
import { RULES, TROOP_KINDS } from "./rules";
import type { Command, Home, HomeTower, MatchState, Orders, RoundResult, SpellKind } from "./types";

/** Người gọi: `demo` lấy từ phiên đăng nhập (cờ demo trong phiên có hiệu lực dù DB đổi) */
export interface Caller {
  userId: string;
  demo?: boolean;
}

/** Mạng chậm: trả lời trễ chừng này vẫn tính */
const GRACE_MS = 8_000;
const HOUR = 3_600_000;
/** Cửa sổ công lại, số nhà bạn hiện ra, số trận máy có thưởng mỗi ngày, số dòng nhật ký */
const REVENGE_HOURS = 24;
const MAX_FOES = 8;
const BOT_PRIZES = 5;
const LOG_SIZE = 20;
const HIDDEN = "Lâu đài giấu tên";
const BOT_LEVELS = Object.keys(BOTS) as BotLevel[];

interface Pending {
  token: string;
  at: number;
  /** null = chưa trả lời */
  correct: boolean | null;
}
/** Hiệp vừa ra quân. Chưa có `res` = đội hình đã khoá, máy người chơi đang diễn; lúc chốt mới đánh và tính */
interface LastRound {
  orders: Orders;
  res?: RoundRes;
}

/** Phần client dùng ở đây: prisma thường hoặc client trong giao dịch */
type Tx = Pick<typeof prisma, "user" | "duelHome" | "duelMatch" | "$queryRaw">;

const json = (v: unknown) => v as Prisma.InputJsonValue;
const ago = (now: Date, hours: number) => new Date(now.getTime() - hours * HOUR);
const matchLimit = (now: Date) => ago(now, HOME_RULES.matchMinutes / 60);
const overdue = (m: Pick<DuelMatch, "startedAt">, now: Date) => m.startedAt <= matchLimit(now);

const homeOf = (h: Pick<DuelHome, "castle" | "army" | "towers" | "defense">): Home => ({
  castle: h.castle,
  army: h.army,
  towers: h.towers as unknown as HomeTower[],
  defense: h.defense as Home["defense"],
});

const NAME = { select: { showName: true, user: { select: { name: true } } } } as const;
type Named = { showName: boolean; user: { name: string | null } } | null;
/** Tên đọc lúc xem chứ không chép vào trận: em tắt hiện tên thì nhật ký cũ của bạn cũng giấu theo */
const foeName = (bot: string | null, h: Named) => (bot ? BOTS[bot as BotLevel].name : h?.showName ? h.user.name || "Bạn cùng lớp" : HIDDEN);

/** Kho đầy thì phần dư bỏ; kho đang vượt sức chứa thì giữ nguyên chứ không cắt */
const stored = (stone: number, castle: number, gain: number) => Math.max(stone, Math.min(storageCap(castle), stone + gain));

/** Người chưa trả lời đủ 10 câu thì coi như trung bình */
const skillOf = (h: Pick<DuelHome, "answered" | "correct">) => (h.answered < 10 ? 0.6 : Math.max(0.35, Math.min(0.85, h.correct / h.answered)));

async function loadUser(db: Tx, c: Caller) {
  const u = await db.user.findUnique({ where: { id: c.userId }, select: { role: true, isApproved: true, isDemo: true, classId: true } });
  if (!u) throw new PhaoDaiError(401, "Tài khoản không còn. Em đăng nhập lại nhé.");
  const demo = !!c.demo || u.isDemo;
  return { demo, classId: !demo && u.role === "STUDENT" && u.isApproved ? u.classId : null };
}

const demoError = () => new PhaoDaiError(403, "Tài khoản demo chỉ xem được. Em đăng nhập tài khoản của mình để đấu nhé.");
function guard(c: Caller, now: Date) {
  if (c.demo) throw demoError();
  rateLimit(`duel:${c.userId}`, now.getTime(), 120);
}

async function ensureHome(userId: string, now: Date): Promise<DuelHome> {
  const have = await prisma.duelHome.findUnique({ where: { userId } });
  if (have) return have;
  const h = newHome();
  await prisma.duelHome.createMany({ data: [{ userId, castle: h.castle, army: h.army, towers: json(h.towers), defense: h.defense, stone: HOME_RULES.start, seenAt: now }], skipDuplicates: true });
  return prisma.duelHome.findUniqueOrThrow({ where: { userId } });
}

/** NO KEY: vẫn cho trận mới trỏ khoá ngoại tới nhà đang khoá, hai bạn bấm công nhau cùng lúc không chờ chéo */
const lockHomes = (tx: Tx, ids: string[]) => tx.$queryRaw`SELECT 1 FROM "DuelHome" WHERE "id" IN (${Prisma.join(ids)}) ORDER BY "id" FOR NO KEY UPDATE`;

const transaction = <T>(fn: (tx: Tx) => Promise<T>) => prisma.$transaction(fn, { maxWait: 5_000, timeout: 10_000 }) as Promise<T>;

// ───────────── Sảnh ─────────────

const classmates = (classId: string, myHome: string): Prisma.DuelHomeWhereInput => ({
  id: { not: myHome },
  user: { classId, role: "STUDENT", isApproved: true, isDemo: false },
});

const wait = (until: Date, now: Date) => {
  const min = Math.max(1, Math.ceil((until.getTime() - now.getTime()) / 60_000));
  return min > 60 ? `${Math.ceil(min / 60)} giờ` : `${min} phút`;
};

/** Trạng thái từng nhà bạn với mình: có công được không, có quyền công lại không. Dùng cho cả sảnh lẫn lúc bắt đầu trận. */
async function foeStatus(db: Tx, me: string, foes: Pick<DuelHome, "id" | "shieldUntil">[], now: Date) {
  const ids = foes.map((f) => f.id);
  const day = ago(now, REVENGE_HOURS);
  const [raided, mine, theirs] = await Promise.all([
    db.duelMatch.groupBy({ by: ["defenderId"], where: { defenderId: { in: ids }, status: "DONE", endedAt: { gte: vietnamDayStart(now) }, stars: { gte: 1 } }, _count: true }),
    // Trận đã đánh ít nhất một hiệp mới tính, kể cả bỏ dở: thoát ra vào lại không thành cách thử tới khi thắng
    db.duelMatch.groupBy({ by: ["defenderId"], where: { attackerId: me, defenderId: { in: ids }, round: { gt: 1 }, startedAt: { gte: day } }, _max: { startedAt: true } }),
    db.duelMatch.groupBy({ by: ["attackerId"], where: { attackerId: { in: ids }, defenderId: me, status: "DONE", endedAt: { gte: day } }, _max: { endedAt: true } }),
  ]);
  return new Map(
    foes.map((f) => {
      const last = mine.find((x) => x.defenderId === f.id)?._max.startedAt ?? null;
      const hit = theirs.find((x) => x.attackerId === f.id)?._max.endedAt ?? null;
      const owed = !!hit && (!last || last < hit);
      const again = last && new Date(last.getTime() + HOME_RULES.againHours * HOUR);
      let blocked: string | null = null;
      if (again && again > now) blocked = `Em vừa công nhà này. Chờ ${wait(again, now)} nữa.`;
      else if ((raided.find((x) => x.defenderId === f.id)?._count ?? 0) >= HOME_RULES.raidsPerDay) blocked = `Hôm nay nhà này bị công đủ ${HOME_RULES.raidsPerDay} lần rồi.`;
      else if (f.shieldUntil && f.shieldUntil > now && !owed) blocked = `Đang có khiên, còn ${wait(f.shieldUntil, now)}.`;
      return [f.id, { blocked, revenge: owed && blocked === null }] as const;
    }),
  );
}

/** Nhà máy đổi theo ngày và theo người, trong ngày thì giữ nguyên */
function botOf(level: BotLevel, userId: string, like: Home, now: Date) {
  let seed = 2166136261;
  for (const ch of `${userId}|${vietnamDayStart(now).getTime()}|${level}`) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619);
  return botHome(level, like, seed >>> 0);
}

const botMatchesToday = (db: Tx, me: string, now: Date) =>
  db.duelMatch.count({ where: { attackerId: me, bot: { not: null }, status: "DONE", endedAt: { gte: vietnamDayStart(now) } } });

/** Hiệp đang diễn dở (đã ra quân, chưa chốt); null = đang chuẩn bị */
const locked = (m: Pick<DuelMatch, "last">) => {
  const last = m.last as unknown as LastRound | null;
  return last && !last.res ? last : null;
};

function activeView(m: DuelMatch & { defender: Named }): ActiveMatch {
  return { id: m.id, foe: foeName(m.bot, m.defender), bot: m.bot as BotLevel | null, state: m.state as unknown as MatchState, open: locked(m)?.orders ?? null };
}

export async function getLobby(c: Caller, now = new Date()): Promise<LobbyRes> {
  rateLimit(`duel:${c.userId}`, now.getTime(), 120);
  const user = await loadUser(prisma, c);
  const bots = (home: Home, paid: boolean) =>
    BOT_LEVELS.map((level): FoeCard => {
      const h = botOf(level, c.userId, home, now);
      return { id: `bot:${level}`, bot: level, name: BOTS[level].name, castle: h.castle, power: homePower(h), prize: paid ? prizeOf(level, 3) : 0, blocked: null, revenge: false };
    });
  // Demo chỉ xem: nhà mẫu, không ghi gì vào DB
  if (user.demo) return { home: newHome(), stone: HOME_RULES.start, shieldUntil: null, showName: true, foes: bots(newHome(), true), log: [], unseen: 0, match: null };

  const row = await ensureHome(c.userId, now);
  const home = homeOf(row);
  const power = homePower(home);
  const [active, logs, unseen, botDone, friends] = await Promise.all([
    prisma.duelMatch.findFirst({ where: { attackerId: row.id, status: "ACTIVE", startedAt: { gt: matchLimit(now) } }, include: { defender: NAME } }),
    prisma.duelMatch.findMany({
      where: { OR: [{ attackerId: row.id }, { defenderId: row.id }], status: "DONE" },
      orderBy: { endedAt: "desc" },
      take: LOG_SIZE,
      select: { id: true, attackerId: true, bot: true, stars: true, gain: true, loot: true, hold: true, endedAt: true, attacker: NAME, defender: NAME },
    }),
    prisma.duelMatch.count({ where: { defenderId: row.id, status: "DONE", endedAt: { gt: row.seenAt } } }),
    botMatchesToday(prisma, row.id, now),
    user.classId ? prisma.duelHome.findMany({ where: classmates(user.classId, row.id), include: { user: { select: { name: true } } }, take: 200 }) : [],
  ]);
  const status = friends.length ? await foeStatus(prisma, row.id, friends, now) : new Map<string, { blocked: string | null; revenge: boolean }>();
  const foes = friends
    .map((f): FoeCard => {
      const h = homeOf(f);
      return { id: f.id, bot: null, name: foeName(null, f), castle: f.castle, power: homePower(h), prize: lootOf(f.stone, f.castle, 3) + prizeOf(null, 3), ...status.get(f.id)! };
    })
    // Công lại trước, rồi nhà đang công được (kẻo 8 chỗ toàn nhà có khiên), rồi gần sức mình
    .sort((a, b) => +b.revenge - +a.revenge || +!!a.blocked - +!!b.blocked || Math.abs(a.power - power) - Math.abs(b.power - power) || (a.id < b.id ? -1 : 1))
    .slice(0, MAX_FOES);
  const log = logs.map((m): LogItem => {
    const attack = m.attackerId === row.id;
    return { id: m.id, attack, foe: attack ? foeName(m.bot, m.defender) : foeName(null, m.attacker), stars: m.stars, stone: attack ? m.gain : m.hold - m.loot, at: m.endedAt!.toISOString() };
  });
  return {
    home,
    stone: row.stone,
    shieldUntil: row.shieldUntil && row.shieldUntil > now ? row.shieldUntil.toISOString() : null,
    showName: row.showName,
    foes: [...foes, ...bots(home, botDone < BOT_PRIZES)],
    log,
    unseen,
    match: active && activeView(active),
  };
}

// ───────────── Nhà ─────────────

const HOME_ACTIONS: HomeAction["type"][] = ["castle", "army", "build", "upgrade", "remove", "defense"];

export async function updateHome(c: Caller, body: unknown, now = new Date()): Promise<HomeRes> {
  guard(c, now);
  const a = (body ?? {}) as { type?: unknown; on?: unknown };
  if ((await loadUser(prisma, c)).demo) throw demoError();
  const { id } = await ensureHome(c.userId, now);
  const view = (h: DuelHome): HomeRes => ({ home: homeOf(h), stone: h.stone, showName: h.showName });
  if (a.type === "seen") return view(await prisma.duelHome.update({ where: { id }, data: { seenAt: now } }));
  if (a.type === "showName") {
    if (typeof a.on !== "boolean") throw new PhaoDaiError(400, "Yêu cầu không hợp lệ.");
    return view(await prisma.duelHome.update({ where: { id }, data: { showName: a.on } }));
  }
  if (!HOME_ACTIONS.includes(a.type as HomeAction["type"])) throw new PhaoDaiError(400, "Yêu cầu không hợp lệ.");
  return transaction(async (tx) => {
    await lockHomes(tx, [id]);
    const row = await tx.duelHome.findUniqueOrThrow({ where: { id } });
    const r = applyHome(homeOf(row), row.stone, a as HomeAction);
    if (!r.ok) throw new PhaoDaiError(400, r.error);
    return view(await tx.duelHome.update({ where: { id }, data: { castle: r.home.castle, army: r.home.army, towers: json(r.home.towers), defense: r.home.defense, stone: r.stone } }));
  });
}

// ───────────── Trận ─────────────

export async function startMatch(c: Caller, foe: unknown, now = new Date()): Promise<StartRes> {
  guard(c, now);
  if (typeof foe !== "string" || !foe || foe.length > 60) throw new PhaoDaiError(400, "Yêu cầu không hợp lệ.");
  const level = foe.startsWith("bot:") ? BOT_LEVELS.find((l) => foe === `bot:${l}`) : undefined;
  if (foe.startsWith("bot:") && !level) throw new PhaoDaiError(404, "Không tìm thấy nhà này.");
  const user = await loadUser(prisma, c);
  if (user.demo) throw demoError();
  const { id: me } = await ensureHome(c.userId, now);
  return transaction(async (tx) => {
    await lockHomes(tx, [me]);
    await tx.duelMatch.updateMany({ where: { attackerId: me, status: "ACTIVE", startedAt: { lte: matchLimit(now) } }, data: { status: "EXPIRED", endedAt: now } });
    const active = await tx.duelMatch.findFirst({ where: { attackerId: me, status: "ACTIVE" }, include: { defender: NAME } });
    if (active) {
      // Bấm hai lần cùng một nhà: trả lại đúng trận vừa mở
      if (level ? active.bot === level : active.defenderId === foe) return activeView(active);
      throw new PhaoDaiError(409, "Em đang đánh dở một trận. Đánh xong hoặc bỏ trận đó trước nhé.");
    }
    const mine = homeOf(await tx.duelHome.findUniqueOrThrow({ where: { id: me } }));
    const seed = randomInt(1, 2 ** 31 - 1);
    if (level) {
      const state = createMatch(mine, botOf(level, c.userId, mine, now), seed, BOTS[level].skill);
      return activeView({ ...(await tx.duelMatch.create({ data: { attackerId: me, bot: level, state: json(state), startedAt: now } })), defender: null });
    }
    const target = user.classId ? await tx.duelHome.findFirst({ where: { AND: [classmates(user.classId, me), { id: foe }] } }) : null;
    if (!target) throw new PhaoDaiError(404, "Không tìm thấy nhà này.");
    const { blocked } = (await foeStatus(tx, me, [target], now)).get(target.id)!;
    if (blocked) throw new PhaoDaiError(409, blocked);
    // Đi công bạn thì mất khiên, kể cả khi công lại
    await tx.duelHome.update({ where: { id: me }, data: { shieldUntil: null } });
    const state = createMatch(mine, homeOf(target), seed, skillOf(target));
    return activeView(await tx.duelMatch.create({ data: { attackerId: me, defenderId: target.id, state: json(state), startedAt: now }, include: { defender: NAME } }));
  });
}

/** Khoá nhà mình (và nhà chủ nếu cần) rồi khoá trận, trả dữ liệu mới nhất */
async function withMatch<T>(c: Caller, id: unknown, both: boolean, now: Date, fn: (tx: Tx, m: DuelMatch, me: DuelHome) => Promise<T>): Promise<T> {
  guard(c, now);
  const missing = new PhaoDaiError(404, "Không tìm thấy trận này.");
  if (typeof id !== "string" || id.length > 60) throw missing;
  const found = await prisma.duelMatch.findFirst({ where: { id, attacker: { userId: c.userId } }, select: { attackerId: true, defenderId: true } });
  if (!found) throw missing;
  return transaction(async (tx) => {
    await lockHomes(tx, both && found.defenderId ? [found.attackerId, found.defenderId] : [found.attackerId]);
    await tx.$queryRaw`SELECT 1 FROM "DuelMatch" WHERE "id" = ${id} FOR NO KEY UPDATE`;
    const m = await tx.duelMatch.findUnique({ where: { id } });
    const me = await tx.duelHome.findUnique({ where: { id: found.attackerId } });
    if (!m || !me) throw missing;
    return fn(tx, m, me);
  });
}

function assertActive(m: DuelMatch, now: Date) {
  if (m.status === "DONE") throw new PhaoDaiError(409, "Trận này đã xong.");
  if (m.status === "QUIT") throw new PhaoDaiError(409, "Em đã bỏ trận này.");
  if (m.status === "EXPIRED" || overdue(m, now)) throw new PhaoDaiError(410, "Trận để quá lâu nên đã huỷ. Không ai mất gì.");
}

/** Ghi một câu vào trận và vào tỉ lệ đúng gần đây của chủ nhà. Đủ 40 câu thì chia đôi: câu mới nặng hơn câu cũ. */
async function record(tx: Tx, state: MatchState, me: DuelHome, correct: boolean) {
  answer(state, correct);
  const keep = me.answered >= 40 ? 2 : 1;
  await tx.duelHome.update({ where: { id: me.id }, data: { answered: Math.floor(me.answered / keep) + 1, correct: Math.floor(me.correct / keep) + (correct ? 1 : 0) } });
}

const tooLate = (q: Pending, now: Date) => now.getTime() > q.at + RULES.answerTime * 1000 + GRACE_MS;

/** `left`: số giây còn lại (tải lại trang giữa chừng thì đồng hồ không chạy lại từ đầu) */
export async function duelQuestion(c: Caller, body: { match?: unknown; topics?: unknown }, now = new Date()): Promise<QuestionRes & { left: number }> {
  const res = await withMatch(c, body.match, false, now, async (tx, m, me) => {
    assertActive(m, now);
    if (locked(m)) throw new PhaoDaiError(409, "Em đã xuất quân rồi. Đánh xong hiệp này hãy trả lời tiếp nhé.");
    const state = m.state as unknown as MatchState;
    const q = m.question as unknown as Pending | null;
    if (q && q.correct === null) {
      if (!tooLate(q, now)) {
        // Câu cũ chưa trả lời thì trả lại đúng câu đó: không lướt tìm câu dễ được
        const t = readToken(q.token, c.userId, q.at);
        if (!t.ok) throw new PhaoDaiError(400, t.error);
        return { token: q.token, ...publicQuestion(generateQuestion(t.topic, t.seed)), left: Math.max(0, Math.ceil(RULES.answerTime - (now.getTime() - q.at) / 1000)) };
      }
      await record(tx, state, me, false);
    }
    const full = state.asked >= RULES.questions;
    const next = full ? null : nextQuestion(c.userId, Array.isArray(body.topics) ? body.topics.slice(0, 50) : [], now.getTime());
    await tx.duelMatch.update({ where: { id: m.id }, data: { state: json(state), question: next ? json({ token: next.token, at: now.getTime(), correct: null } satisfies Pending) : Prisma.DbNull } });
    return next && { ...next, left: RULES.answerTime };
  });
  // Báo lỗi sau khi giao dịch đã lưu, để câu quá giờ vừa ghi không bị huỷ theo
  if (!res) throw new PhaoDaiError(409, "Hiệp này hết câu hỏi rồi. Ra quân thôi!");
  return res;
}

/** Gửi lại cùng một câu (mạng chập chờn, bấm hai lần) thì nhận lại kết quả đã chấm, không tính thêm */
export async function duelAnswer(c: Caller, body: { match?: unknown; token?: unknown; choice?: unknown }, now = new Date()): Promise<AnswerRes> {
  return withMatch(c, body.match, false, now, async (tx, m, me) => {
    assertActive(m, now);
    const state = m.state as unknown as MatchState;
    const q = m.question as unknown as Pending | null;
    // (ra quân thì câu đang hỏi bị xoá, nên không trả lời thêm để có thêm Hiệu Lệnh giữa trận được)
    if (!q || typeof body.token !== "string" || q.token !== body.token) throw new PhaoDaiError(409, "Câu hỏi này không còn hiệu lực.");
    // Vé kiểm theo lúc phát: hạn trả lời do trận này quyết định, không theo hạn chung 10 phút của vé
    const r = checkAnswer(c.userId, q.token, q.correct !== null || tooLate(q, now) ? -1 : body.choice, q.at);
    if (q.correct !== null) return { ...r, correct: q.correct, state };
    await record(tx, state, me, r.correct);
    await tx.duelMatch.update({ where: { id: m.id }, data: { state: json(state), question: json({ ...q, correct: r.correct }) } });
    return { ...r, state };
  });
}

/** Chỉ giữ các trường luật biết, theo thứ tự cố định (để so hai lần gửi và để phép lạ không lọt qua tra bảng) */
function cleanOrders(raw: unknown): Orders {
  const o = (raw ?? {}) as { squads?: unknown; gear?: unknown; spell?: unknown };
  const from = (o.squads ?? {}) as Record<string, unknown>;
  const squads: Orders["squads"] = {};
  for (const k of TROOP_KINDS) if (from[k]) squads[k] = from[k] as number;
  const spell = o.spell ?? null;
  if (spell !== null && spell !== "meteor" && spell !== "freeze") throw new PhaoDaiError(400, "Phép không hợp lệ.");
  return { squads, gear: (o.gear ?? 0) as number, spell: spell as SpellKind | null };
}

/** Làm tròn máu Pha Lê (lên, để còn tí máu không thành vỡ): cột JSON giữ ít chữ số hơn JS, không làm tròn thì bản gửi đi lệch bản đã lưu */
function trim(r: RoundResult): RoundResult {
  const up = (n: number) => Math.max(0, Math.ceil(n * 1000) / 1000);
  for (const s of r.state.sides) s.core = up(s.core);
  return { ...r, coreAfter: [up(r.coreAfter[0]), up(r.coreAfter[1])] };
}

const KINDS: Command["kind"][] = ["charge", "guard", "meteor", "freeze", "auto", "manual"];
/** Lệnh bấm giữa trận: bỏ những dòng không đúng dạng; luật tự bỏ qua lệnh hô lúc chưa được hô (fight.ts) */
function cleanCommands(body: { cmds?: unknown; auto?: unknown }): Pick<Orders, "cmds" | "auto"> {
  const list = (Array.isArray(body.cmds) ? body.cmds.slice(0, 40) : []) as Partial<Command>[];
  const cmds = list.filter((x) => x && Number.isInteger(x.at) && KINDS.includes(x.kind!)).map((x) => ({ at: x.at!, kind: x.kind! }));
  return { cmds, auto: body.auto !== false };
}

interface RoundBody {
  match?: unknown;
  round?: unknown;
  orders?: unknown;
  open?: unknown;
  cmds?: unknown;
  auto?: unknown;
}

/**
 * Ra quân, hai lần gọi: `open` khoá đội hình rồi máy người chơi diễn; diễn xong gọi lại kèm các lệnh đã bấm thì máy chủ đánh đúng hiệp đó và
 * tính kết quả. Gọi thẳng không `open` thì đánh luôn, phó tướng hô mọi lệnh (máy chạy bản cũ, máy không vẽ được cảnh).
 * Gửi lại đúng hiệp với đúng đội hình cũ thì nhận lại kết quả cũ (mất mạng giữa chừng); khác đội hình (mở hai thẻ) thì báo lỗi.
 */
export async function duelRound(c: Caller, body: RoundBody & { open: true }, now?: Date): Promise<OpenRes>;
export async function duelRound(c: Caller, body: RoundBody, now?: Date): Promise<RoundRes>;
export async function duelRound(c: Caller, body: RoundBody, now = new Date()): Promise<RoundRes | OpenRes> {
  const orders = cleanOrders(body.orders);
  return withMatch(c, body.match, true, now, async (tx, m, me) => {
    const state = m.state as unknown as MatchState;
    const last = m.last as unknown as LastRound | null;
    const same = (o: Orders) => {
      if (JSON.stringify(cleanOrders(o)) !== JSON.stringify(orders)) throw new PhaoDaiError(409, "Hiệp này đã đánh rồi. Em tải lại trang để chơi tiếp nhé.");
    };
    if (last?.res && body.round === state.round - 1 && (m.status === "ACTIVE" || m.status === "DONE")) {
      if (body.open === true) throw new PhaoDaiError(409, "Hiệp này đã đánh rồi. Em tải lại trang để chơi tiếp nhé.");
      same(last.orders);
      return last.res;
    }
    assertActive(m, now);
    if (body.round !== state.round) throw new PhaoDaiError(409, "Sai hiệp. Em tải lại trang để chơi tiếp nhé.");
    const lock = locked(m);
    if (lock) same(lock.orders);
    else {
      const bad = checkOrders(state.sides[0], orders);
      if (bad) throw new PhaoDaiError(400, bad);
      // Câu đã xem mà bỏ qua vẫn là một câu sai
      const q = m.question as unknown as Pending | null;
      if (q && q.correct === null) await record(tx, state, me, false);
    }
    if (body.open === true) {
      if (!lock) await tx.duelMatch.update({ where: { id: m.id }, data: { state: json(state), question: Prisma.DbNull, last: json({ orders } satisfies LastRound) } });
      return { open: true, state };
    }

    const r = trim(playRound(state, { ...orders, ...cleanCommands(body) }));
    const data: Prisma.DuelMatchUpdateInput = { state: json(r.state), round: r.state.round, question: Prisma.DbNull };
    let end: RoundRes["end"] = null;
    if (r.state.winner !== null) {
      const { won, stars, damage } = matchEnd(r.state);
      const prize = m.bot && (await botMatchesToday(tx, me.id, now)) >= BOT_PRIZES ? 0 : prizeOf(m.bot as BotLevel | null, stars);
      const foe = m.defenderId ? await tx.duelHome.findUnique({ where: { id: m.defenderId } }) : null;
      let loot = 0;
      let hold = 0;
      if (foe) {
        // Nhiều bạn cùng công một nhà: ai xong sau khi nhà đã đủ số lần bị lấy trong ngày thì chỉ còn thưởng hệ thống
        const raids = await tx.duelMatch.count({ where: { defenderId: foe.id, status: "DONE", stars: { gte: 1 }, endedAt: { gte: vietnamDayStart(now) } } });
        if (raids < HOME_RULES.raidsPerDay) loot = lootOf(foe.stone, foe.castle, stars);
        if (stars === 0) hold = stored(foe.stone, foe.castle, HOME_RULES.holdPrize) - foe.stone;
        await tx.duelHome.update({
          where: { id: foe.id },
          data: { stone: foe.stone - loot + hold, ...(stars >= 2 ? { shieldUntil: new Date(now.getTime() + HOME_RULES.shieldHours * HOUR) } : {}) },
        });
      }
      const fromAnswers = r.state.totalCorrect * HOME_RULES.perCorrect;
      const stone = stored(me.stone, me.castle, fromAnswers + prize + loot);
      await tx.duelHome.update({ where: { id: me.id }, data: { stone } });
      Object.assign(data, { status: "DONE", endedAt: now, stars, loot, prize, gain: stone - me.stone, hold });
      end = { won, stars, damage, loot, prize, fromAnswers, stone };
    }
    const res: RoundRes = { ...r, end };
    await tx.duelMatch.update({ where: { id: m.id }, data: { ...data, last: json({ orders, res } satisfies LastRound) } });
    return res;
  });
}

/** Bỏ trận: không ai mất gì. Gọi lại nhiều lần cũng được. Đã ra quân thì hiệp đó tính là đã đánh (xem foeStatus). */
export async function quitMatch(c: Caller, match: unknown, now = new Date()): Promise<{ ok: true }> {
  return withMatch(c, match, false, now, async (tx, m) => {
    if (m.status === "ACTIVE") await tx.duelMatch.update({ where: { id: m.id }, data: { status: overdue(m, now) ? "EXPIRED" : "QUIT", endedAt: now, question: Prisma.DbNull, ...(locked(m) ? { round: m.round + 1 } : {}) } });
    return { ok: true as const };
  });
}
