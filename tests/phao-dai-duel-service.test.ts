/**
 * Máy chủ "Đấu Pha Lê" (lib/phao-dai/duel/service.ts) trên DB local: một trận đủ, kho hai bên, khiên, câu hỏi, gửi lặp, đua nhau.
 * Kết quả trận phụ thuộc seed nên chỗ cần số sao cụ thể thì đặt thẳng máu Pha Lê trong DB trước hiệp cuối.
 */
import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@/lib/prisma";
import { PhaoDaiError } from "@/lib/phao-dai/service";
import { generateQuestion } from "@/lib/phao-dai/questions";
import { readToken } from "@/lib/phao-dai/token";
import { HOME_RULES, prizeOf, lootOf, newHome, storageCap } from "@/lib/phao-dai/duel/home";
import { advise, autoOrders, playRound } from "@/lib/phao-dai/duel/match";
import { RULES } from "@/lib/phao-dai/duel/rules";
import type { MatchState, Orders } from "@/lib/phao-dai/duel/types";
import { duelAnswer, duelQuestion, duelRound, getLobby, quitMatch, startMatch, updateHome } from "@/lib/phao-dai/duel/service";
import { createFixture, disconnect } from "./helpers/fixtures";

const fx = createFixture();
after(async () => {
  await fx.cleanup(); // xoá tài khoản → xoá nhà, trận theo
  await disconnect();
});

// Giờ cố định, mọi hàm nhận `now`: test không phụ thuộc lúc chạy
const NOW = new Date("2026-12-16T20:00:00+07:00");
const later = (ms: number, from = NOW) => new Date(from.getTime() + ms);
const MIN = 60_000;
const HOUR = 60 * MIN;
const fails = (status: number, re?: RegExp) => (e: unknown) => e instanceof PhaoDaiError && e.status === status && (!re || re.test(e.message));
const NONE: Orders = { squads: {}, gear: 0, spell: null };

/** Một học sinh đã có nhà */
async function player(classId: string | null, opts: Parameters<typeof fx.user>[0] = {}) {
  const u = await fx.user({ classId, ...opts });
  const c = { userId: u.id };
  await getLobby(c, later(-HOUR)); // vào từ trước, để trận bị công lúc NOW là "chưa xem"
  const home = await prisma.duelHome.findUniqueOrThrow({ where: { userId: u.id } });
  return { c, name: u.name!, home: home.id };
}
type Player = Awaited<ReturnType<typeof player>>;
const row = (id: string) => prisma.duelHome.findUniqueOrThrow({ where: { id } });
const rightOf = (userId: string, token: string, at: Date) => {
  const t = readToken(token, userId, at.getTime());
  assert.ok(t.ok);
  return generateQuestion(t.topic, t.seed).correct;
};

/** Đưa trận tới hiệp cuối với kết cục định trước: không bên nào ra quân thì máu Pha Lê giữ như đã đặt (quân đối thủ bị bỏ bằng cách cho 0 vàng) */
async function rig(id: string, stars: 0 | 1 | 2 | 3, correct = 0) {
  const m = await prisma.duelMatch.findUniqueOrThrow({ where: { id } });
  const s = m.state as unknown as MatchState;
  const [a, b] = s.sides;
  s.round = RULES.rounds;
  s.totalCorrect = correct;
  b.gold = 0;
  b.core = stars >= 2 ? 0.01 : stars === 1 ? b.coreMax * 0.3 : b.coreMax;
  a.core = stars === 3 ? a.coreMax : a.coreMax * 0.4;
  if (stars >= 2) a.gold = 400;
  await prisma.duelMatch.update({ where: { id }, data: { state: JSON.parse(JSON.stringify(s)), round: RULES.rounds } });
  return { round: RULES.rounds, orders: (stars >= 2 ? { squads: { wolf: 6 }, gear: 0, spell: null } : NONE) as Orders };
}
/** `by` công `foe` và kết thúc với số sao cho trước */
async function raid(by: { c: { userId: string } }, foe: string, stars: 0 | 1 | 2 | 3, now = NOW, correct = 0) {
  const m = await startMatch(by.c, foe, now);
  const end = (await duelRound(by.c, { match: m.id, ...(await rig(m.id, stars, correct)) }, now)).end;
  assert.ok(end);
  assert.equal(end.stars, stars, "dựng đúng số sao");
  return { id: m.id, end };
}
const foeCard = async (c: { userId: string }, id: string, now = NOW) => (await getLobby(c, now)).foes.find((f) => f.id === id);

describe("sảnh và nhà", () => {
  test("lần đầu vào có nhà mới, ba nhà máy ổn định trong ngày; chưa có bạn nào thì chỉ có máy", async () => {
    const p = await player(null);
    const [a, b] = [await getLobby(p.c, NOW), await getLobby(p.c, later(HOUR))];
    assert.deepEqual(a.home, newHome());
    assert.equal(a.stone, HOME_RULES.start);
    assert.deepEqual(a.foes.map((f) => f.id), ["bot:easy", "bot:normal", "bot:hard"]);
    assert.deepEqual(a.foes, b.foes);
    assert.ok(a.foes.every((f) => f.prize === prizeOf(f.bot, 3) && f.blocked === null));
    assert.equal(a.match, null);
  });

  test("hai lần mở sảnh cùng lúc không lỗi và chỉ tạo một nhà", async () => {
    const u = await fx.user();
    await Promise.all(Array.from({ length: 6 }, () => getLobby({ userId: u.id }, NOW)));
    assert.equal(await prisma.duelHome.count({ where: { userId: u.id } }), 1);
  });

  test("nâng cấp trừ đúng kho; thiếu tiền, việc lạ bị từ chối; bấm dồn không tiêu quá kho", async () => {
    const p = await player(null);
    await prisma.duelHome.update({ where: { id: p.home }, data: { stone: 160 } });
    const runs = await Promise.allSettled([1, 2, 3].map(() => updateHome(p.c, { type: "castle" }, NOW)));
    assert.equal(runs.filter((r) => r.status === "fulfilled").length, 1);
    const h = await row(p.home);
    assert.deepEqual([h.castle, h.stone], [2, 160 - HOME_RULES.castleCost[0]]);
    await assert.rejects(updateHome(p.c, { type: "castle" }, NOW), fails(400, /Tinh Thạch/));
    for (const bad of [null, {}, { type: "hack" }, { type: "showName" }, { type: "defense", defense: ["guard"] }, { type: "build", slot: 9, kind: "cannon" }])
      await assert.rejects(updateHome(p.c, bad, NOW), fails(400));
    assert.deepEqual((await updateHome(p.c, { type: "defense", defense: ["bat", "bat", "golem"] }, NOW)).home.defense, ["bat", "bat", "golem"]);
  });

  test("demo: xem được sảnh, không ghi DB, không đánh được", async () => {
    const u = await fx.user({ isDemo: true });
    const c = { userId: u.id, demo: true };
    const l = await getLobby(c, NOW);
    assert.equal(l.foes.length, 3);
    assert.equal(await prisma.duelHome.count({ where: { userId: u.id } }), 0);
    await assert.rejects(startMatch(c, "bot:easy", NOW), fails(403, /demo/));
    await assert.rejects(startMatch({ userId: u.id }, "bot:easy", NOW), fails(403), "cờ demo trong DB cũng chặn");
    assert.equal(await prisma.duelHome.count({ where: { userId: u.id } }), 0);
  });
});

describe("đối thủ", () => {
  test("chỉ thấy và chỉ công được học sinh cùng lớp đã duyệt; mã nhà không phải mã tài khoản; nhiều nhất 8 nhà, gần sức trước", async () => {
    const [A, B] = [await fx.cls(), await fx.cls()];
    const me = await player(A.id);
    const other = await player(B.id);
    const teacher = await player(A.id, { role: "TEACHER" });
    const waiting = await player(A.id, { isApproved: false });
    const demo = await player(A.id); // có nhà rồi mới thành demo
    await prisma.user.update({ where: { id: demo.c.userId }, data: { isDemo: true } });
    const mates: Player[] = [];
    for (let i = 0; i < 9; i++) mates.push(await player(A.id));
    await prisma.duelHome.update({ where: { id: mates[0].home }, data: { castle: 5, army: 5 } });
    const foes = (await getLobby(me.c, NOW)).foes.filter((f) => !f.bot);
    assert.equal(foes.length, 8);
    const ids = new Set(mates.map((m) => m.home));
    assert.ok(foes.every((f) => ids.has(f.id)));
    assert.ok(!foes.some((f) => f.id === mates[0].home), "nhà quá mạnh bị đẩy ra ngoài");
    assert.ok(!JSON.stringify(foes).includes(mates[1].c.userId));
    for (const x of [other, teacher, waiting, demo, me]) await assert.rejects(startMatch(me.c, x.home, NOW), fails(404));
    await assert.rejects(startMatch(me.c, "bot:constructor", NOW), fails(404));
    // Giáo viên, người chưa duyệt: chỉ có máy
    for (const x of [teacher, waiting]) {
      assert.ok((await getLobby(x.c, NOW)).foes.every((f) => f.bot));
      await assert.rejects(startMatch(x.c, me.home, NOW), fails(404));
    }
  });

  test("tắt hiện tên: giấu ở danh sách, ở trận, ở nhật ký cũ", async () => {
    const A = await fx.cls();
    const [me, foe] = [await player(A.id), await player(A.id)];
    await raid(me, foe.home, 1);
    await raid(foe, me.home, 1);
    const before = await getLobby(me.c, NOW);
    assert.equal(before.foes[0].name, foe.name);
    assert.ok(before.log.every((l) => l.foe === foe.name));
    await updateHome(foe.c, { type: "showName", on: false }, NOW);
    const after = await getLobby(me.c, NOW);
    assert.equal(after.foes[0].name, "Lâu đài giấu tên");
    assert.equal(after.log.length, 2);
    assert.ok(!JSON.stringify(after).includes(foe.name));
    assert.ok(!JSON.stringify(await startMatch(me.c, foe.home, later(13 * HOUR))).includes(foe.name));
  });
});

describe("câu hỏi", () => {
  test("không lộ đáp án, không đổi được câu, mỗi câu chấm một lần, tối đa 2 câu mỗi hiệp", async () => {
    const p = await player(null);
    const m = await startMatch(p.c, "bot:easy", NOW);
    const q1 = await duelQuestion(p.c, { match: m.id, topics: [] }, NOW);
    assert.deepEqual(Object.keys(q1).sort(), ["left", "options", "stem", "token", "topic", "topicName"]);
    const again = await Promise.all([1, 2, 3].map(() => duelQuestion(p.c, { match: m.id, topics: ["khac"] }, later(20_000))));
    for (const q of again) assert.deepEqual(q, { ...q1, left: 40 });
    const right = rightOf(p.c.userId, q1.token, NOW);
    await assert.rejects(duelAnswer(p.c, { match: m.id, token: q1.token, choice: 7 }, NOW), fails(400));
    // Bấm dồn cùng một câu: chỉ cộng một lần
    const rs = await Promise.all(Array.from({ length: 5 }, () => duelAnswer(p.c, { match: m.id, token: q1.token, choice: right }, NOW)));
    for (const r of rs) assert.deepEqual([r.correct, r.correctIndex, r.state.asked, r.state.sides[0].crystals], [true, right, 1, 1]);
    // Biết đáp án rồi gửi lại cũng không đổi được kết quả
    const q2 = await duelQuestion(p.c, { match: m.id, topics: [] }, NOW);
    assert.notEqual(q2.token, q1.token);
    await assert.rejects(duelAnswer(p.c, { match: m.id, token: q1.token, choice: right }, NOW), fails(409));
    const r2 = rightOf(p.c.userId, q2.token, NOW);
    assert.equal((await duelAnswer(p.c, { match: m.id, token: q2.token, choice: (r2 + 1) % 4 }, NOW)).correct, false);
    const replay = await duelAnswer(p.c, { match: m.id, token: q2.token, choice: r2 }, NOW);
    assert.deepEqual([replay.correct, replay.state.asked, replay.state.sides[0].crystals], [false, 2, 1]);
    await assert.rejects(duelQuestion(p.c, { match: m.id, topics: [] }, NOW), fails(409, /hết câu hỏi/));
    const h = await row(p.home);
    assert.deepEqual([h.answered, h.correct], [2, 1]);
  });

  test("quá giờ tính là sai; câu xem rồi bỏ cũng tính; người khác không trả lời hộ được", async () => {
    const p = await player(null);
    const x = await player(null);
    const m = await startMatch(p.c, "bot:easy", NOW);
    const q1 = await duelQuestion(p.c, { match: m.id, topics: [] }, NOW);
    await assert.rejects(duelAnswer(x.c, { match: m.id, token: q1.token, choice: 0 }, NOW), fails(404));
    const r = await duelAnswer(p.c, { match: m.id, token: q1.token, choice: rightOf(p.c.userId, q1.token, NOW) }, later(RULES.answerTime * 1000 + 20_000));
    assert.deepEqual([r.correct, r.state.asked], [false, 1]);
    await duelQuestion(p.c, { match: m.id, topics: [] }, NOW);
    // Để quá giờ rồi xin câu mới: câu cũ thành sai, hiệp này hết lượt, và điều đó đã được lưu
    await assert.rejects(duelQuestion(p.c, { match: m.id, topics: [] }, later(15 * MIN)), fails(409));
    assert.equal((await getLobby(p.c, later(15 * MIN))).match?.state.asked, 2);
    // Hiệp sau: xem câu mà ra quân luôn
    await duelRound(p.c, { match: m.id, round: 1, orders: NONE }, NOW);
    const q3 = await duelQuestion(p.c, { match: m.id, topics: [] }, NOW);
    const s = (await duelRound(p.c, { match: m.id, round: 2, orders: NONE }, NOW)).state;
    assert.deepEqual([s.totalAsked, s.totalCorrect], [3, 0]);
    await assert.rejects(duelAnswer(p.c, { match: m.id, token: q3.token, choice: 0 }, NOW), fails(409));
  });
});

describe("trận với máy", () => {
  test("đánh đủ một trận: trạng thái nối tiếp, thưởng vào kho đúng số, xong rồi không đánh thêm được", async () => {
    const p = await player(null);
    const m = await startMatch(p.c, "bot:easy", NOW);
    assert.equal(m.foe, "Trại Rừng Xanh");
    assert.equal((await startMatch(p.c, "bot:easy", NOW)).id, m.id, "bấm hai lần ra cùng một trận");
    await assert.rejects(startMatch(p.c, "bot:hard", NOW), fails(409, /đánh dở/));
    let s = m.state;
    let end = null;
    let right = 0;
    for (let round = 1; !end; round++) {
      assert.ok(round <= RULES.rounds);
      for (let i = 0; i < RULES.questions; i++) {
        const q = await duelQuestion(p.c, { match: m.id, topics: [] }, NOW);
        const r = await duelAnswer(p.c, { match: m.id, token: q.token, choice: rightOf(p.c.userId, q.token, NOW) }, NOW);
        assert.ok(r.correct);
        s = r.state;
        right++;
      }
      assert.deepEqual((await getLobby(p.c, NOW)).match?.state, s, "tải lại trang thấy đúng trạng thái");
      const r = await duelRound(p.c, { match: m.id, round, orders: autoOrders(s.sides[0], advise(s), round) }, NOW);
      ({ state: s, end } = r);
    }
    assert.equal(end.fromAnswers, right * HOME_RULES.perCorrect);
    assert.equal(end.prize, prizeOf("easy", end.stars));
    assert.equal(end.loot, 0);
    assert.equal(end.stone, HOME_RULES.start + end.fromAnswers + end.prize);
    assert.equal((await row(p.home)).stone, end.stone);
    const l = await getLobby(p.c, NOW);
    assert.equal(l.match, null);
    assert.deepEqual(l.log, [{ id: m.id, attack: true, foe: "Trại Rừng Xanh", stars: end.stars, stone: end.stone - HOME_RULES.start, at: NOW.toISOString() }]);
    await assert.rejects(duelRound(p.c, { match: m.id, round: s.round, orders: NONE }, NOW), fails(409));
    await assert.rejects(duelQuestion(p.c, { match: m.id, topics: [] }, NOW), fails(409));
  });

  test("lệnh sai bị từ chối và không làm mất gì", async () => {
    const p = await player(null);
    const m = await startMatch(p.c, "bot:normal", NOW);
    const bad: unknown[] = [
      { squads: { golem: 2 }, gear: 0, spell: null },
      { squads: { wolf: -1 }, gear: 0, spell: null },
      { squads: { wolf: "1" }, gear: 0, spell: null },
      { squads: {}, gear: 1, spell: null },
      { squads: {}, gear: -1, spell: null },
      { squads: {}, gear: 0, spell: "meteor" },
      { squads: {}, gear: 0, spell: "constructor" },
    ];
    for (const orders of bad) await assert.rejects(duelRound(p.c, { match: m.id, round: 1, orders }, NOW), fails(400), JSON.stringify(orders));
    for (const round of [0, 2, "1", undefined]) await assert.rejects(duelRound(p.c, { match: m.id, round, orders: NONE }, NOW), fails(409));
    assert.deepEqual((await getLobby(p.c, NOW)).match?.state, m.state);
  });

  test("gửi lại hiệp cũ: cùng lệnh trả kết quả cũ, khác lệnh báo lỗi; gửi dồn chỉ đánh một hiệp, chỉ thưởng một lần", async () => {
    const p = await player(null);
    const m = await startMatch(p.c, "bot:normal", NOW);
    const go = { match: m.id, round: 1, orders: { squads: { guard: 2 }, gear: 0, spell: null } };
    const rs = await Promise.all(Array.from({ length: 5 }, () => duelRound(p.c, go, NOW)));
    for (const r of rs) assert.deepEqual(r, rs[0]);
    assert.equal((await getLobby(p.c, NOW)).match?.state.round, 2);
    await assert.rejects(duelRound(p.c, { ...go, orders: NONE }, NOW), fails(409, /đã đánh/));
    const last = { match: m.id, ...(await rig(m.id, 3, 4)) };
    const ends = await Promise.all(Array.from({ length: 5 }, () => duelRound(p.c, last, NOW)));
    const want = HOME_RULES.start + HOME_RULES.prize[3] + 4 * HOME_RULES.perCorrect;
    for (const r of ends) assert.equal(r.end?.stone, want);
    assert.equal((await row(p.home)).stone, want);
  });

  test("ra quân hai bước: khoá đội hình, diễn xong gửi lệnh đã bấm; máy chủ đánh lại đúng từng lệnh; không trả lời hay đổi quân giữa trận được", async () => {
    const p = await player(null);
    const m = await startMatch(p.c, "bot:normal", NOW);
    const q = await duelQuestion(p.c, { match: m.id, topics: [] }, NOW);
    const { state } = await duelAnswer(p.c, { match: m.id, token: q.token, choice: rightOf(p.c.userId, q.token, NOW) }, NOW);
    const orders = autoOrders(state.sides[0], advise(state), 5);
    const body = { match: m.id, round: 1, orders };
    const open = await duelRound(p.c, { ...body, open: true }, NOW);
    assert.ok(open.open && open.state.correct === 1 && open.state.round === 1, "câu đúng còn nguyên để tính lượt Hiệu Lệnh");
    assert.deepEqual(await duelRound(p.c, { ...body, open: true }, NOW), open, "gửi lặp không khoá hai lần");
    await assert.rejects(duelQuestion(p.c, { match: m.id, topics: [] }, NOW), fails(409, /xuất quân/));
    await assert.rejects(duelRound(p.c, { ...body, orders: { squads: { guard: 1 }, gear: 0, spell: null } }, NOW), fails(409));
    assert.deepEqual((await getLobby(p.c, NOW)).match?.open, orders, "tải lại trang: biết hiệp đang diễn dở");
    const cmds = [{ at: 330, kind: "guard" }, { at: 470, kind: "charge" }, { at: 700, kind: "charge" }] as const;
    const junk = [{ at: 1.5, kind: "charge" }, { at: 3, kind: "nuke" }, null, { kind: "guard" }];
    const r = await duelRound(p.c, { ...body, cmds: [...cmds, ...junk], auto: false }, NOW);
    const here = playRound(open.state, { ...orders, cmds: [...cmds], auto: false });
    r.coreAfter.forEach((c, i) => assert.ok(Math.abs(c - here.coreAfter[i]) < 0.002));
    assert.deepEqual(r.kills, here.kills);
    assert.deepEqual(await duelRound(p.c, { ...body, cmds: [], auto: true }, NOW), r, "gửi lại với lệnh khác vẫn là kết quả đã chốt");
    await assert.rejects(duelRound(p.c, { ...body, open: true }, NOW), fails(409));
    assert.equal((await getLobby(p.c, NOW)).match?.open, null);
    assert.equal(r.state.round, 2);
  });
  test("trận lưu từ bản cũ (đang ở hiệp 6, không có lệnh giữa trận) vẫn đánh nốt được", async () => {
    const p = await player(null);
    const m = await startMatch(p.c, "bot:easy", NOW);
    await prisma.duelMatch.update({ where: { id: m.id }, data: { state: JSON.parse(JSON.stringify({ ...m.state, round: 6 })), round: 6, last: { orders: NONE, res: { old: true } } } });
    assert.equal((await getLobby(p.c, NOW)).match?.open, null);
    assert.ok((await duelRound(p.c, { match: m.id, round: 6, orders: NONE }, NOW)).end);
  });
  test("thưởng hệ thống chỉ 5 trận máy đầu mỗi ngày (giờ Việt Nam), sau đó vẫn có phần trả lời đúng", async () => {
    const p = await player(null);
    for (let i = 0; i < 5; i++) assert.equal((await raid(p, "bot:easy", 1)).end.prize, prizeOf("easy", 1));
    assert.ok((await getLobby(p.c, NOW)).foes.every((f) => f.prize === 0));
    const sixth = (await raid(p, "bot:hard", 3, NOW, 2)).end;
    assert.deepEqual([sixth.prize, sixth.fromAnswers], [0, 2 * HOME_RULES.perCorrect]);
    const tomorrow = new Date("2026-12-17T00:01:00+07:00");
    assert.equal((await getLobby(p.c, tomorrow)).foes[0].prize, prizeOf("easy", 3));
    assert.equal((await raid(p, "bot:easy", 2, tomorrow)).end.prize, prizeOf("easy", 2));
  });

  test("kho đầy thì phần dư bỏ, kho đang vượt thì không bị cắt", async () => {
    const p = await player(null);
    const cap = storageCap(1);
    await prisma.duelHome.update({ where: { id: p.home }, data: { stone: cap - 10 } });
    assert.equal((await raid(p, "bot:easy", 3)).end.stone, cap);
    assert.equal((await getLobby(p.c, NOW)).log[0].stone, 10);
    await prisma.duelHome.update({ where: { id: p.home }, data: { stone: cap + 70 } });
    assert.equal((await raid(p, "bot:easy", 3)).end.stone, cap + 70);
  });

  test("bỏ trận và để quá hạn: không ai mất gì, mở trận khác được", async () => {
    const p = await player(null);
    const m = await startMatch(p.c, "bot:easy", NOW);
    await quitMatch(p.c, m.id, NOW);
    await quitMatch(p.c, m.id, NOW);
    await assert.rejects(duelRound(p.c, { match: m.id, round: 1, orders: NONE }, NOW), fails(409));
    const m2 = await startMatch(p.c, "bot:easy", NOW);
    const late = later((HOME_RULES.matchMinutes + 1) * MIN);
    assert.equal((await getLobby(p.c, later((HOME_RULES.matchMinutes - 1) * MIN))).match?.id, m2.id);
    assert.equal((await getLobby(p.c, late)).match, null);
    await assert.rejects(duelRound(p.c, { match: m2.id, round: 1, orders: NONE }, late), fails(410));
    await assert.rejects(duelQuestion(p.c, { match: m2.id, topics: [] }, late), fails(410));
    const m3 = await startMatch(p.c, "bot:hard", late);
    assert.notEqual(m3.id, m2.id);
    assert.equal((await prisma.duelMatch.findUniqueOrThrow({ where: { id: m2.id } })).status, "EXPIRED");
    assert.equal((await row(p.home)).stone, HOME_RULES.start);
  });
});

describe("công nhà bạn", () => {
  test("lấy đúng phần kho hiện tại, chủ nhà trừ đúng, có khiên, có thông báo; giữ được nhà thì được thưởng", async () => {
    const A = await fx.cls();
    const [me, foe] = [await player(A.id), await player(A.id)];
    await prisma.duelHome.update({ where: { id: foe.home }, data: { castle: 2, stone: 700 } });
    assert.equal((await foeCard(me.c, foe.home))?.prize, lootOf(700, 2, 3) + HOME_RULES.prize[3]);
    const m = await startMatch(me.c, foe.home, NOW);
    // Chủ nhà tiêu bớt trong lúc bị công: phần lấy tính trên kho lúc kết thúc
    await prisma.duelHome.update({ where: { id: foe.home }, data: { stone: 500 } });
    const { end } = await duelRound(me.c, { match: m.id, ...(await rig(m.id, 3, 3)) }, NOW);
    const loot = lootOf(500, 2, 3);
    assert.ok(loot > 0 && end);
    assert.deepEqual([end.loot, end.stone], [loot, HOME_RULES.start + loot + HOME_RULES.prize[3] + 15]);
    assert.equal((await row(foe.home)).stone, 500 - loot);
    const l = await getLobby(foe.c, NOW);
    assert.equal(l.shieldUntil, later(HOME_RULES.shieldHours * HOUR).toISOString());
    assert.equal(l.unseen, 1);
    assert.deepEqual([l.log[0].attack, l.log[0].stone, l.log[0].foe], [false, -loot, me.name]);
    await updateHome(foe.c, { type: "seen" }, later(1000));
    assert.equal((await getLobby(foe.c, later(2000))).unseen, 0);
    // 0 sao: chủ nhà được thưởng
    const third = await player(A.id);
    const r = await raid(third, me.home, 0, later(MIN));
    assert.deepEqual([r.end.loot, r.end.prize], [0, 0]);
    assert.equal((await row(me.home)).stone, end.stone + HOME_RULES.holdPrize);
    assert.equal((await getLobby(me.c, later(MIN))).log[0].stone, HOME_RULES.holdPrize);
  });

  test("khiên chặn bạn khác; chủ nhà công lại được một lần dù có khiên; đi công thì mất khiên, đánh máy thì không", async () => {
    const A = await fx.cls();
    const [a, b, c] = [await player(A.id), await player(A.id), await player(A.id)];
    await raid(a, b.home, 2);
    assert.match((await foeCard(c.c, b.home))?.blocked ?? "", /khiên, còn 8 giờ/);
    await assert.rejects(startMatch(c.c, b.home, NOW), fails(409, /khiên/));
    await raid(c, a.home, 2); // a giờ cũng có khiên
    await raid(b, "bot:easy", 1);
    assert.ok((await row(b.home)).shieldUntil, "đánh máy không mất khiên");
    const t = later(MIN);
    const foes = (await getLobby(b.c, t)).foes;
    assert.deepEqual([foes[0].id, foes[0].revenge, foes[0].blocked], [a.home, true, null]);
    await raid(b, a.home, 2, t);
    assert.equal((await row(b.home)).shieldUntil, null);
    const card = await foeCard(b.c, a.home, later(2 * MIN));
    assert.deepEqual([card?.revenge, !!card?.blocked], [false, true], "quyền công lại chỉ dùng một lần");
    // a bị b công lại nên có quyền với b, nhưng a vừa công b: phải chờ đủ 12 giờ
    assert.match((await foeCard(a.c, b.home, later(2 * MIN)))?.blocked ?? "", /Chờ 12 giờ/);
  });

  test("công lại sau 24 giờ thì hết quyền; công lại cùng nhà phải cách 12 giờ, bỏ dở sau hiệp 1 cũng tính", async () => {
    const A = await fx.cls();
    const [a, b] = [await player(A.id), await player(A.id)];
    await raid(a, b.home, 1);
    assert.equal((await foeCard(b.c, a.home, later(23 * HOUR)))?.revenge, true);
    assert.equal((await foeCard(b.c, a.home, later(25 * HOUR)))?.revenge, false);
    await assert.rejects(startMatch(a.c, b.home, later(11 * HOUR)), fails(409, /Chờ 60 phút|Chờ 1 giờ/));
    const t = later(12 * HOUR + MIN);
    const m = await startMatch(a.c, b.home, t);
    await quitMatch(a.c, m.id, t);
    const m2 = await startMatch(a.c, b.home, t); // bỏ ngay từ đầu thì vào lại được
    await duelRound(a.c, { match: m2.id, round: 1, orders: NONE, open: true }, t); // đã ra quân, thấy sắp thua rồi bỏ: vẫn là một lần công
    await quitMatch(a.c, m2.id, t);
    await assert.rejects(startMatch(a.c, b.home, t), fails(409, /vừa công/));
  });

  test("ba bạn đã lấy được trong ngày thì nhà được nghỉ; bạn thứ tư đang đánh dở chỉ còn thưởng hệ thống", async () => {
    const A = await fx.cls();
    const b = await player(A.id);
    const raiders: Player[] = [];
    for (let i = 0; i < 5; i++) raiders.push(await player(A.id));
    await prisma.duelHome.update({ where: { id: b.home }, data: { stone: 600 } });
    const late = await startMatch(raiders[3].c, b.home, NOW);
    for (let i = 0; i < 3; i++) assert.ok((await raid(raiders[i], b.home, 1)).end.loot > 0);
    await assert.rejects(startMatch(raiders[4].c, b.home, NOW), fails(409, /đủ 3 lần/));
    const left = (await row(b.home)).stone;
    const { end } = await duelRound(raiders[3].c, { match: late.id, ...(await rig(late.id, 3)) }, NOW);
    assert.deepEqual([end?.loot, end?.prize], [0, HOME_RULES.prize[3]]);
    assert.equal((await row(b.home)).stone, left);
  });

  test("nhiều trận kết thúc cùng lúc, hai bạn công chéo nhau: không khoá chéo, tổng kho khớp", async () => {
    const A = await fx.cls();
    const ps: Player[] = [];
    for (let i = 0; i < 4; i++) ps.push(await player(A.id));
    await prisma.duelHome.updateMany({ where: { id: { in: ps.map((p) => p.home) } }, data: { castle: 3, stone: 1000 } });
    const pairs = [[0, 1], [1, 0], [2, 1], [3, 0]];
    const ms = await Promise.all(pairs.map(([x, y]) => startMatch(ps[x].c, ps[y].home, NOW)));
    const ready = await Promise.all(ms.map((m) => rig(m.id, 1)));
    const ends = await Promise.all(ms.map((m, i) => duelRound(ps[pairs[i][0]].c, { match: m.id, ...ready[i] }, NOW)));
    const sum = (await prisma.duelHome.aggregate({ where: { id: { in: ps.map((p) => p.home) } }, _sum: { stone: true } }))._sum.stone;
    assert.equal(sum, 4000 + 4 * HOME_RULES.prize[1]);
    assert.ok(ends.every((r) => r.end && r.end.loot > 0));
  });

  test("mở hai trận cùng lúc chỉ được một; tài khoản chủ nhà bị xoá thì trận vẫn xong", async () => {
    const A = await fx.cls();
    const [a, b, c] = [await player(A.id), await player(A.id), await player(A.id)];
    const rs = await Promise.allSettled([startMatch(a.c, b.home, NOW), startMatch(a.c, c.home, NOW)]);
    assert.equal(rs.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal(await prisma.duelMatch.count({ where: { attackerId: a.home, status: "ACTIVE" } }), 1);
    const m = await prisma.duelMatch.findFirstOrThrow({ where: { attackerId: a.home, status: "ACTIVE" } });
    await prisma.user.delete({ where: { id: m.defenderId === b.home ? b.c.userId : c.c.userId } });
    const { end } = await duelRound(a.c, { match: m.id, ...(await rig(m.id, 3)) }, NOW);
    assert.deepEqual([end?.loot, end?.prize], [0, HOME_RULES.prize[3]]);
    assert.equal((await getLobby(a.c, NOW)).log[0].foe, "Lâu đài giấu tên");
  });

  test("tỉ lệ đúng của chủ nhà quyết định Pha Lê nhỏ bên giữ nhà, có kẹp hai đầu", async () => {
    const A = await fx.cls();
    const [a, b] = [await player(A.id), await player(A.id)];
    const skill = async (answered: number, correct: number) => {
      await prisma.duelHome.update({ where: { id: b.home }, data: { answered, correct } });
      const m = await startMatch(a.c, b.home, NOW);
      await quitMatch(a.c, m.id, NOW);
      return m.state.foeSkill;
    };
    assert.deepEqual([await skill(9, 9), await skill(20, 15), await skill(30, 30), await skill(30, 0)], [0.6, 0.75, 0.85, 0.35]);
  });
});
