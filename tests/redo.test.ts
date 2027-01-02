/**
 * Làm lại câu sai sau ba ngày (docs/ai-reviews/lam-lai-cau-sai/PLAN.md).
 */
import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@/lib/prisma";
import { regradeAllAttempts } from "@/lib/test-regrade";
import { canRedo, carelessLost, gradeRedo, isComplete, nextDue, questionLabel } from "@/lib/redo/logic";
import { ALL_REASONS, GROUPS, cleanNote, countReasons, groupByError, reasonOf, reasonsIn, topDetail } from "@/lib/redo/reasons";
import { areaOf } from "@/lib/redo/topics";
import { SAVED, getErrorBook, notesForAttempt, questionSheet } from "@/lib/redo/book";
import { coverInfo, practise, askAgain, writeNote, putAway, saveCover, saveQuestion, savedForAttempt } from "@/lib/redo/saved";
import { buyCover } from "@/lib/redo/shop";
import { answerRedo, countRedoDue, getRedoDeck, noteRedo, healRedo, keepRedo, redoCounts, sendRedoReminders, syncRedoForAttempt } from "@/lib/redo/service";
import { redoClassOpen } from "@/lib/redo/config";
import { LATEST, getRedoReport, turnout } from "@/lib/redo/report";
import { getTraps, saveTraps } from "@/lib/lesson-api";
import { dropHintsOfOldPaper, getTestHints, saveTestHints } from "@/lib/redo/hints";
import { guessOf, parseHint, sameAnswer } from "@/lib/redo/traps";
import { pickReminder, reminderFor } from "@/lib/redo/reminder";
import { createFixture, disconnect } from "./helpers/fixtures";

process.env.REDO_CLASSES = "*"; // như mặc định; lớp trong bài kiểm thử có tên riêng
const fx = createFixture();
const vn = (s: string) => new Date(`${s}+07:00`);
const SUBMIT = vn("2026-12-28T21:30:00"); // Thứ 2
const DUE = vn("2026-12-31T00:00:00"); // Thứ 5
const EVENING = vn("2026-12-31T19:00:00");

after(async () => {
  await fx.cleanup();
  await disconnect();
});

/** Đề 5 câu: 1 trắc nghiệm, 2 trả lời ngắn, 3 bốn ý đúng sai, 4 tự luận, 5 không tính điểm */
async function setup(opts: { showAnswers?: boolean; right?: number[]; role?: "STUDENT" | "TEACHER"; isDemo?: boolean; classId?: string; /** Cùng một đề với em kia */ on?: { t: { id: string } } } = {}) {
  const user = await fx.user({ role: opts.role, isDemo: opts.isDemo, classId: opts.classId });
  const t = opts.on?.t ?? (await fx.test());
  if (!opts.on) await prisma.test.update({
    where: { id: t.id },
    data: {
      showAnswers: opts.showAnswers ?? true,
      sections: {
        create: {
          name: "Phần I",
          questions: {
            create: [
              { position: 0, type: "MULTIPLE_CHOICE", correctAnswer: "B" },
              { position: 1, type: "SHORT_ANSWER", correctAnswer: "0,5" },
              { position: 2, type: "MULTIPLE_CHOICE_GROUP", subQuestions: { create: ["T", "F", "T", "F"].map((correctAnswer, position) => ({ correctAnswer, position, type: "TRUE_FALSE" as const })) } },
              { position: 3, type: "ESSAY" },
              { position: 4, type: "MULTIPLE_CHOICE", correctAnswer: "A", points: 0 },
            ],
          },
        },
      },
    },
  });
  const questions = await prisma.question.findMany({ where: { section: { testId: t.id } }, orderBy: { position: "asc" }, include: { subQuestions: { orderBy: { position: "asc" } } } });
  const attempt = await fx.attempt(t.id, user.id, 4, SUBMIT);
  const right = new Set(opts.right ?? []);
  for (const [i, q] of questions.entries()) {
    await prisma.studentAnswer.create({ data: { attemptId: attempt.id, questionId: q.id, answerProvided: right.has(i) ? "B" : "C", isCorrect: q.type === "ESSAY" ? null : right.has(i) } });
  }
  return { user, t, questions, attempt };
}
const itemOf = (userId: string, questionId: string) => prisma.redoItem.findUniqueOrThrow({ where: { userId_questionId: { userId, questionId } }, include: { logs: true } });
/** Em nộp bài rồi lưu hết câu sai vào sổ ngay tối đó */
async function take(s: { user: { id: string }; attempt: { id: string } }) {
  const added = await syncRedoForAttempt(s.attempt.id);
  for (const i of await prisma.redoItem.findMany({ where: { attemptId: s.attempt.id }, select: { id: true } })) assert.ok((await keepRedo(s.user.id, i.id, SUBMIT)).success);
  return added;
}

describe("phần tính toán", () => {
  test("hẹn 0:00 giờ Việt Nam ngày thứ ba, kể cả nộp sát nửa đêm", () => {
    assert.equal(nextDue(SUBMIT).toISOString(), DUE.toISOString());
    assert.equal(nextDue(vn("2026-12-28T23:59:59")).toISOString(), DUE.toISOString());
    assert.equal(nextDue(vn("2026-12-29T00:00:00")).toISOString(), vn("2027-01-01T00:00:00").toISOString());
  });
  test("tự luận, câu không tính điểm, câu chưa có đáp án thì không làm lại", () => {
    const q = { points: 1, correctAnswer: "A", subQuestions: [] };
    assert.equal(canRedo({ ...q, type: "MULTIPLE_CHOICE" }), true);
    assert.equal(canRedo({ ...q, type: "ESSAY" }), false);
    assert.equal(canRedo({ ...q, type: "MULTIPLE_CHOICE", points: 0 }), false);
    assert.equal(canRedo({ ...q, type: "SHORT_ANSWER", correctAnswer: " " }), false);
    assert.equal(canRedo({ ...q, type: "MULTIPLE_CHOICE_GROUP" }), false);
  });
  test("câu nhiều ý phải trả lời đủ và đúng hết", () => {
    const q = { type: "MULTIPLE_CHOICE_GROUP", points: 1, correctAnswer: null, subQuestions: [{ id: "a", type: "TRUE_FALSE", correctAnswer: "T" }, { id: "b", type: "TRUE_FALSE", correctAnswer: "F" }] };
    assert.equal(isComplete(q, { subs: { a: "T" } }), false);
    assert.equal(gradeRedo(q, { subs: { a: "T", b: "T" } }), false);
    assert.equal(gradeRedo(q, { subs: { a: "T", b: "F" } }), true);
  });
  test("tên câu: đề nhiều phần thì kèm số thứ tự trong cả đề", () => {
    assert.equal(questionLabel("Phần 2", 5, 18, 3), "Phần 2, câu 5 (câu 18 của đề)");
    assert.equal(questionLabel("Phần 1", 5, 5, 3), "Phần 1, câu 5");
    assert.equal(questionLabel("Phần 1", 5, 5, 1), "Câu 5");
  });
  test("điểm mất vì nhầm lẫn: quy về thang 10 như điểm bài, câu được một phần thì chỉ tính phần thiếu", () => {
    const q = (careless: boolean, awarded = 0, points = 1) => ({ careless, awarded, points });
    assert.equal(carelessLost([q(true), q(false), q(false, 1), q(false, 1)]), 2.5);
    assert.equal(carelessLost([q(true, 0.5), q(false, 1), q(false, 1), q(false, 1)]), 1.25);
    assert.equal(carelessLost([]), 0);
  });

  test("trả lời ngắn chấp nhận cách ghi như lúc nộp bài", () => {
    const q = { type: "SHORT_ANSWER", points: 1, correctAnswer: "0,5", subQuestions: [] };
    for (const v of ["0.5", "0,50", "1/2"]) assert.equal(gradeRedo(q, { value: v }), true, v);
    assert.equal(gradeRedo(q, { value: "0,6" }), false);
  });
});

describe("từ lúc nộp tới lúc gạch câu", () => {
  test("chỉ ghi câu sai máy chấm được, ba ngày sau mới hiện, không lộ đáp án", async () => {
    const s = await setup({ right: [1] });
    assert.equal(await take(s), 2);
    assert.equal(await syncRedoForAttempt(s.attempt.id), 0, "gọi lại không tạo trùng");
    assert.equal(await countRedoDue(s.user.id, new Date(DUE.getTime() - 1000)), 0);
    assert.equal(await countRedoDue(s.user.id, DUE), 2);
    const deck = await getRedoDeck(s.user.id, DUE);
    assert.deepEqual(deck.tests[0].questions.map((q) => q.label), ["Câu 1", "Câu 3"]);
    assert.equal(deck.tests[0].questions[1].subs.length, 4);
    assert.ok(!JSON.stringify(deck).includes("correctAnswer"));
  });

  test("đúng thì gạch, sai thì hẹn thêm ba ngày; điểm, xu và bài cũ không đổi", async () => {
    const s = await setup({ right: [1] });
    await take(s);
    const [q1, , q3] = s.questions;
    const before = await prisma.studentAttempt.findUnique({ where: { id: s.attempt.id }, include: { answers: { orderBy: { id: "asc" } } } });

    const early = await answerRedo(s.user.id, (await itemOf(s.user.id, q1.id)).id, { value: "B" }, SUBMIT);
    assert.equal(early.success, false, "chưa tới ngày thì chưa cho làm");

    const ok = await answerRedo(s.user.id, (await itemOf(s.user.id, q1.id)).id, { value: "B" }, EVENING);
    assert.deepEqual(ok, { success: true, correct: true, nextDueAt: null, guess: null });
    const subs = Object.fromEntries(q3.subQuestions.map((x) => [x.id, "T"]));
    const bad = await answerRedo(s.user.id, (await itemOf(s.user.id, q3.id)).id, { subs }, EVENING);
    assert.ok(bad.success && !bad.correct);
    assert.equal(bad.success && bad.nextDueAt?.toISOString(), vn("2027-01-03T00:00:00").toISOString());
    assert.equal((await itemOf(s.user.id, q3.id)).logs[0].answer, "T,T,T,T");
    assert.equal(await countRedoDue(s.user.id, EVENING), 0);
    assert.equal(await countRedoDue(s.user.id, vn("2027-01-03T08:00:00")), 1);

    const right = Object.fromEntries(q3.subQuestions.map((x) => [x.id, x.correctAnswer]));
    const fixed = await answerRedo(s.user.id, (await itemOf(s.user.id, q3.id)).id, { subs: right }, vn("2027-01-03T08:00:00"));
    assert.ok(fixed.success && fixed.correct);
    assert.equal((await itemOf(s.user.id, q3.id)).tries, 2);

    const now = await prisma.studentAttempt.findUnique({ where: { id: s.attempt.id }, include: { answers: { orderBy: { id: "asc" } } } });
    assert.deepEqual(now, before);
    assert.equal(await prisma.pointLedger.count({ where: { userId: s.user.id } }), 0);
  });

  test("trả lời thiếu thì chưa tính lượt; 'Chưa làm được' tính là sai", async () => {
    const s = await setup({ right: [1, 2] });
    await take(s);
    const id = (await itemOf(s.user.id, s.questions[0].id)).id;
    assert.equal((await answerRedo(s.user.id, id, { value: " " }, DUE)).success, false);
    assert.equal((await itemOf(s.user.id, s.questions[0].id)).tries, 0);
    const skip = await answerRedo(s.user.id, id, null, DUE);
    assert.ok(skip.success && !skip.correct);
    assert.equal((await itemOf(s.user.id, s.questions[0].id)).logs[0].answer, null);
  });

  test("bấm hai lần cùng lúc chỉ tính một; bạn khác không làm hộ được", async () => {
    const s = await setup({ right: [1, 2] });
    const other = await fx.user();
    await take(s);
    const id = (await itemOf(s.user.id, s.questions[0].id)).id;
    assert.equal((await answerRedo(other.id, id, { value: "B" }, DUE)).success, false);
    const r = await Promise.all([answerRedo(s.user.id, id, { value: "A" }, DUE), answerRedo(s.user.id, id, { value: "B" }, DUE)]);
    assert.equal(r.filter((x) => x.success).length, 1);
    assert.equal((await itemOf(s.user.id, s.questions[0].id)).logs.length, 1);
  });

  test("đề đang giấu đáp án, tài khoản demo, thầy làm thử: không có câu làm lại", async () => {
    const hidden = await setup({ showAnswers: false });
    await syncRedoForAttempt(hidden.attempt.id);
    assert.equal(await countRedoDue(hidden.user.id, DUE), 0);
    const id = (await itemOf(hidden.user.id, hidden.questions[0].id)).id;
    assert.equal((await answerRedo(hidden.user.id, id, { value: "B" }, DUE)).success, false);
    await prisma.test.update({ where: { id: hidden.t.id }, data: { showAnswers: true } });
    await take(hidden);
    assert.equal(await countRedoDue(hidden.user.id, DUE), 3, "thầy mở đáp án thì em lưu được");
    for (const o of [{ isDemo: true }, { role: "TEACHER" as const }]) assert.equal(await syncRedoForAttempt((await setup(o)).attempt.id), 0);
  });

  test("thầy sửa đáp án rồi chấm lại: em hoá ra đúng thì câu tự mất", async () => {
    const s = await setup({ right: [1, 2] });
    await take(s);
    assert.equal(await countRedoDue(s.user.id, DUE), 1);
    await prisma.question.update({ where: { id: s.questions[0].id }, data: { correctAnswer: "C" } });
    await regradeAllAttempts(s.t.id);
    assert.equal(await prisma.redoItem.count({ where: { userId: s.user.id, questionId: s.questions[0].id } }), 0);
  });

  test("chấm lại: câu thành sai thì thêm vào, câu bỏ tính điểm thì mất; bài nộp trước khi có tính năng không bị thêm", async () => {
    const s = await setup({ right: [0, 1, 2] });
    await syncRedoForAttempt(s.attempt.id); // đúng hết: chưa có câu nào, nhưng bài đã được đánh dấu
    const mine = async () => (await prisma.redoItem.findMany({ where: { userId: s.user.id, questionId: s.questions[0].id } })).map((i) => i.dueAt.getTime());
    await prisma.question.update({ where: { id: s.questions[0].id }, data: { correctAnswer: "D" } });
    await regradeAllAttempts(s.t.id);
    assert.deepEqual(await mine(), [DUE.getTime()]);
    await prisma.question.update({ where: { id: s.questions[0].id }, data: { points: 0 } });
    await regradeAllAttempts(s.t.id);
    assert.deepEqual(await mine(), []);
    await prisma.redoItem.deleteMany({ where: { userId: s.user.id } });
    await prisma.studentAttempt.update({ where: { id: s.attempt.id }, data: { completedAt: new Date("2020-01-01"), redoAt: null } }); // như bài nộp từ trước lúc bật
    await prisma.question.update({ where: { id: s.questions[0].id }, data: { points: 1 } });
    await regradeAllAttempts(s.t.id);
    assert.equal(await prisma.redoItem.count({ where: { userId: s.user.id } }), 0);
  });

  test("thầy mở lại bài: đang làm dở thì không xem, không làm lại được; nộp lại thì theo bài mới", async () => {
    const s = await setup();
    await take(s);
    const id = async (i: number) => (await itemOf(s.user.id, s.questions[i].id)).id;
    await answerRedo(s.user.id, await id(0), { value: "A" }, EVENING);
    await answerRedo(s.user.id, await id(1), { value: "0,5" }, EVENING);
    await prisma.studentAttempt.update({ where: { id: s.attempt.id }, data: { completedAt: null } });
    assert.equal((await getRedoDeck(s.user.id, vn("2027-01-05T19:00:00"))).tests.length, 0);
    assert.equal((await getErrorBook(s.user.id)).items.length, 0);
    assert.deepEqual(await notesForAttempt(s.user.id, s.attempt.id), {});
    assert.equal((await answerRedo(s.user.id, await id(2), null, EVENING)).success, false);
    assert.equal((await noteRedo(s.user.id, await id(2), { reason: "TINH.MOVE" }, EVENING)).success, false);
    // Nộp lại: câu 1 nay đúng, câu 2 (đã từng làm lại đúng) nay vẫn sai
    const again = vn("2027-01-02T20:00:00");
    await prisma.studentAnswer.updateMany({ where: { attemptId: s.attempt.id, questionId: s.questions[0].id }, data: { isCorrect: true } });
    await prisma.studentAttempt.update({ where: { id: s.attempt.id }, data: { completedAt: again } });
    for (let i = 0; i < 2; i++) await syncRedoForAttempt(s.attempt.id);
    const list = await prisma.redoItem.findMany({ where: { userId: s.user.id }, orderBy: { question: { position: "asc" } } });
    assert.deepEqual(list.map((i) => [i.questionId, i.doneAt, i.tries, i.dueAt.getTime()]), [1, 2].map((q) => [s.questions[q].id, null, 0, nextDue(again).getTime()]));
  });

  test("lúc nộp mà ghi câu sai bị lỗi thì buổi tối dò bù, đủ câu, đúng ngày hẹn", async () => {
    const s = await setup({ right: [1] });
    await healRedo(vn("2026-12-28T22:00:00"));
    await healRedo(vn("2026-12-28T23:00:00"));
    assert.deepEqual((await prisma.redoItem.findMany({ where: { userId: s.user.id } })).map((i) => i.dueAt.getTime()), [DUE.getTime(), DUE.getTime()]);
    // Nộp lại mà lần ghi sau bị lỗi: vẫn dò ra
    await prisma.studentAttempt.update({ where: { id: s.attempt.id }, data: { completedAt: vn("2026-12-29T20:00:00") } });
    await healRedo(vn("2026-12-29T22:00:00"));
    assert.equal((await itemOf(s.user.id, s.questions[0].id)).dueAt.getTime(), vn("2027-01-01T00:00:00").getTime());
  });

  test("ghi lỗi lúc nộp lại: em ghi lý do thì sổ theo lần nộp mới trước, dò bù không xoá, không giữ kết quả lượt cũ", async () => {
    const s = await setup({ right: [2] });
    await take(s);
    const id = async (i: number) => (await itemOf(s.user.id, s.questions[i].id)).id;
    assert.ok((await answerRedo(s.user.id, await id(0), { value: "B" }, EVENING)).success); // làm lại đúng
    await noteRedo(s.user.id, await id(1), { reason: "TINH.MOVE" }, EVENING); // nhầm lẫn, đã gạch
    const again = vn("2027-01-02T20:00:00"), night = vn("2027-01-02T22:00:00");
    await prisma.studentAttempt.update({ where: { id: s.attempt.id }, data: { completedAt: again } }); // nộp lại vẫn sai, lần ghi bị lỗi
    assert.ok((await noteRedo(s.user.id, await id(0), { reason: "CT.FORGET", note: "quên công thức" }, vn("2027-01-02T20:30:00"))).success);
    await healRedo(night);
    const [a, b] = [await itemOf(s.user.id, s.questions[0].id), await itemOf(s.user.id, s.questions[1].id)];
    assert.deepEqual([a.reason, a.note, a.doneAt, a.tries, a.dueAt.getTime()], ["CT.FORGET", "quên công thức", null, 0, nextDue(again).getTime()]);
    assert.deepEqual([b.reason, b.doneAt, b.selfClosed, b.dueAt.getTime()], [null, null, false, nextDue(again).getTime()], "lý do của lượt cũ không mang sang");
  });

  test("em ghi lý do đúng lúc dò bù đang chạy: không mất", async () => {
    for (let n = 0; n < 8; n++) {
      const s = await setup({ right: [1, 2] });
      await syncRedoForAttempt(s.attempt.id);
      await prisma.studentAttempt.update({ where: { id: s.attempt.id }, data: { completedAt: vn("2026-12-29T20:00:00") } });
      const id = (await itemOf(s.user.id, s.questions[0].id)).id;
      const [r] = await Promise.all([noteRedo(s.user.id, id, { reason: "CT.FORGET" }, vn("2026-12-29T20:30:00")), syncRedoForAttempt(s.attempt.id), syncRedoForAttempt(s.attempt.id)]);
      assert.ok(r.success);
      assert.equal((await itemOf(s.user.id, s.questions[0].id)).reason, "CT.FORGET");
    }
  });

  test("chấm lại mà ghi sổ bị lỗi: buổi tối dò bù vẫn ghi được, dù bài nộp đã lâu; bài đang mở lại không tính vào tổng", async () => {
    const c = await fx.cls();
    const s = await setup({ right: [0, 1, 2, 4], classId: c.id });
    const o = await setup({ on: s, classId: c.id });
    for (const x of [s, o]) await syncRedoForAttempt(x.attempt.id);
    // Đúng như lúc chấm lại: điểm đã đổi, dấu đã đặt, phần ghi sổ hỏng giữa chừng
    await prisma.studentAnswer.updateMany({ where: { attemptId: s.attempt.id, questionId: s.questions[0].id }, data: { isCorrect: false, answerProvided: "D" } });
    await prisma.studentAttempt.update({ where: { id: s.attempt.id }, data: { redoAt: new Date(0) } });
    await healRedo(vn("2027-01-10T20:00:00"));
    assert.equal(await prisma.redoItem.count({ where: { userId: s.user.id } }), 1);
    const took = async () => (await getRedoReport(c.id, EVENING)).questions.find((x) => x.questionId === s.questions[0].id)!;
    assert.deepEqual([(await took()).wrong, (await took()).took], [2, 2]);
    await prisma.studentAttempt.update({ where: { id: s.attempt.id }, data: { completedAt: null } });
    assert.deepEqual([(await took()).wrong, (await took()).took], [1, 1]);
  });

  test("REDO_CLASSES: chỉ lớp được mở mới ghi câu sai, em không có lớp cũng không", async () => {
    const a = await fx.cls();
    const b = await fx.cls();
    process.env.REDO_CLASSES = ` lớp khác , ${a.name.toUpperCase()} `;
    try {
      const n = [];
      for (const classId of [a.id, b.id, undefined]) n.push(await syncRedoForAttempt((await setup({ classId })).attempt.id));
      assert.deepEqual(n, [3, 0, 0]);
      // Không đặt, hoặc đặt trống: mở cho mọi lớp (thầy chốt 30/12/2026); đặt tên lớp thì chỉ lớp đó
      for (const v of [undefined, "", " "]) {
        if (v === undefined) delete process.env.REDO_CLASSES; else process.env.REDO_CLASSES = v;
        assert.deepEqual(["12B", " 12b ", "12B Online", "12A", "11A", null].map(redoClassOpen), Array(6).fill(true));
      }
      process.env.REDO_CLASSES = "12B";
      assert.deepEqual(["12B", " 12b ", "12B Online", "12A", "11A", null].map(redoClassOpen), [true, true, false, false, false, false]);
    } finally {
      process.env.REDO_CLASSES = "*";
    }
  });

  test("tắt bằng REDO_ENABLED=off", async () => {
    const s = await setup();
    process.env.REDO_ENABLED = "off";
    try {
      assert.equal(await syncRedoForAttempt(s.attempt.id), 0);
      assert.equal(await countRedoDue(s.user.id, DUE), 0);
    } finally {
      delete process.env.REDO_ENABLED;
    }
  });
});

describe("câu sai không tự vào sổ, em lưu mới tính (thầy chốt 01/01/2027)", () => {
  const LATE = vn("2027-01-04T20:00:00"); // một tuần sau em mới mở bài ra lưu
  test("nộp bài xong chưa lưu: sổ trống, không đếm, không hẹn, không nhắc; màn chữa bài và bảng câu sai của thầy vẫn đủ", async () => {
    const c = await fx.cls();
    const s = await setup({ classId: c.id });
    assert.equal(await syncRedoForAttempt(s.attempt.id), 3);
    const { id } = await itemOf(s.user.id, s.questions[0].id);
    assert.equal((await getErrorBook(s.user.id)).items.length, 0);
    assert.deepEqual(await redoCounts(s.user.id, EVENING), { due: 0, fixed: 0, total: 0 });
    const deck = await getRedoDeck(s.user.id, EVENING);
    assert.deepEqual([deck.tests.length, deck.waiting, deck.extraDue, deck.nextDueAt], [0, 0, 0, null]);
    await sendRedoReminders(EVENING);
    assert.equal(await prisma.notification.count({ where: { userId: s.user.id } }), 0);
    for (const r of [await answerRedo(s.user.id, id, { value: "B" }, EVENING), await practise(s.user.id, id, { value: "B" }, false, EVENING), await putAway(s.user.id, id, true)]) assert.equal(r.success, false);
    assert.deepEqual(Object.values(await notesForAttempt(s.user.id, s.attempt.id)).map((n) => n.kept), [false, false, false]);
    const r = await getRedoReport(c.id, EVENING);
    assert.deepEqual(r.questions.map((q) => [q.wrong, q.untried]), [[1, 0], [1, 0], [1, 0]]);
    assert.deepEqual([r.students[0].due, r.students[0].waiting, r.unnoted, r.week.had], [0, 0, 0, 0]);
  });
  test("bấm lưu câu nào thì chỉ câu đó vào sổ, ba ngày sau lúc lưu mới tới hẹn; bấm lại không đổi, bạn khác không lưu hộ được", async () => {
    const c = await fx.cls();
    const s = await setup({ classId: c.id });
    await syncRedoForAttempt(s.attempt.id);
    const { id } = await itemOf(s.user.id, s.questions[0].id);
    assert.equal((await keepRedo((await fx.user()).id, id, LATE)).success, false);
    assert.deepEqual(await keepRedo(s.user.id, id, LATE), { success: true, closed: false, nextDueAt: nextDue(LATE) });
    assert.deepEqual(await keepRedo(s.user.id, id, new Date(+LATE + 86400_000)), { success: true, closed: false, nextDueAt: nextDue(LATE) });
    const book = await getErrorBook(s.user.id);
    assert.deepEqual(book.items.map((i) => [i.itemId, i.state, i.reason]), [[id, "open", null]]);
    assert.deepEqual(await redoCounts(s.user.id, LATE), { due: 0, fixed: 0, total: 1 });
    assert.equal(await countRedoDue(s.user.id, nextDue(LATE)), 1);
    assert.equal((await notesForAttempt(s.user.id, s.attempt.id))[s.questions[0].id].kept, true);
    const r = await getRedoReport(c.id, LATE);
    assert.deepEqual([r.students[0].waiting, r.unnoted, r.week.had], [1, 1, 0], "chưa tới hẹn tính từ lúc lưu thì chưa tính là có câu tới ngày");
    assert.equal((await getRedoReport(c.id, new Date(+nextDue(LATE) + 3600_000))).week.had, 1);
  });
  test("ghi lý do cũng là lưu; sửa lý do về sau không dời ngày hẹn", async () => {
    const s = await setup();
    await syncRedoForAttempt(s.attempt.id);
    const { id } = await itemOf(s.user.id, s.questions[0].id);
    const first = await noteRedo(s.user.id, id, { reason: "CT.FORGET" }, LATE);
    assert.ok(first.success && first.nextDueAt?.getTime() === nextDue(LATE).getTime());
    await noteRedo(s.user.id, id, { reason: "CACH.START" }, new Date(+LATE + 86400_000));
    assert.equal(+(await itemOf(s.user.id, s.questions[0].id)).dueAt, +nextDue(LATE));
    assert.deepEqual((await getErrorBook(s.user.id)).items.map((i) => i.itemId), [id]);
  });
  test("câu tự vào từ trước: không hiện kể cả đã cất, dữ liệu còn nguyên; em lưu thì mở ra như câu mới", async () => {
    const s = await setup();
    await syncRedoForAttempt(s.attempt.id);
    const { id } = await itemOf(s.user.id, s.questions[0].id);
    await prisma.redoItem.update({ where: { id }, data: { doneAt: EVENING, selfClosed: true, putAwayAt: EVENING, remindedAt: EVENING } });
    assert.equal((await getErrorBook(s.user.id)).items.length, 0);
    assert.equal(await prisma.redoItem.count({ where: { userId: s.user.id } }), 3);
    assert.deepEqual(await keepRedo(s.user.id, id, LATE), { success: true, closed: false, nextDueAt: nextDue(LATE) });
    const row = await itemOf(s.user.id, s.questions[0].id);
    assert.deepEqual([row.doneAt, row.selfClosed, row.putAwayAt, row.remindedAt], [null, false, null, null]);
  });
  test("nộp lại mà vẫn sai: câu đã lưu còn trong sổ, câu đã cất và câu chưa lưu không tự vào", async () => {
    const s = await setup();
    await syncRedoForAttempt(s.attempt.id);
    const id = async (i: number) => (await itemOf(s.user.id, s.questions[i].id)).id;
    for (const i of [0, 1]) assert.ok((await keepRedo(s.user.id, await id(i), SUBMIT)).success);
    assert.ok((await putAway(s.user.id, await id(1), true, EVENING)).success);
    await prisma.studentAttempt.update({ where: { id: s.attempt.id }, data: { completedAt: LATE } });
    for (let n = 0; n < 2; n++) await syncRedoForAttempt(s.attempt.id);
    assert.deepEqual((await getErrorBook(s.user.id)).items.map((i) => [i.itemId, i.state]), [[await id(0), "open"]]);
  });
});

describe("ghi lý do sai và sổ lỗi", () => {
  const idOf = async (s: Awaited<ReturnType<typeof setup>>, i: number) => (await itemOf(s.user.id, s.questions[i].id)).id;

  test("Làm lại đúng thì thôi nhắc trước bài mới, vẫn xem được ghi chú trong sổ", async () => {
    const s = await setup();
    await syncRedoForAttempt(s.attempt.id);
    const id = await idOf(s, 0);
    const note = "Đọc lại yêu cầu.";
    await noteRedo(s.user.id, id, { reason: "SO.BASIC", note }, SUBMIT);
    const result = await answerRedo(s.user.id, id, { value: "B" }, EVENING);
    assert.ok(result.success && result.correct);
    await noteRedo(s.user.id, id, { reason: "SO.SLIP", note }, EVENING);
    const saved = (await getErrorBook(s.user.id)).items.find((i) => i.itemId === id)!;
    assert.equal(saved.state, "done");
    assert.equal(saved.note, note);
    assert.deepEqual(saved.notedAt, EVENING);
    assert.equal(await reminderFor(s.user.id, s.t.id, EVENING), null);
  });

  test("Sổ theo chương lưu lời nhắn, đổi nhóm và hẹn lại, không ghi hộ bạn khác", async () => {
    const s = await setup();
    const stranger = await fx.user();
    await syncRedoForAttempt(s.attempt.id);
    const id = await idOf(s, 0);
    const note = "Nhìn kỹ dấu của tọa độ tâm.";
    const write = (code: string) => noteRedo(s.user.id, id, { reason: code, note }, SUBMIT);
    assert.equal((await noteRedo(stranger.id, id, { reason: "SO.NEW", note }, SUBMIT)).success, false);
    const slip = await write("SO.SLIP");
    assert.ok(slip.success && slip.closed);
    for (const code of ["SO.BASIC", "SO.HIGH", "SO.NEW"]) {
      const next = await write(code);
      assert.ok(next.success && !next.closed);
      const saved = (await getErrorBook(s.user.id)).items.find((i) => i.itemId === id)!;
      assert.equal(saved.reason, code);
      assert.equal(saved.note, note);
      assert.equal(saved.state, "open");
      assert.ok(saved.chapterId && saved.chapterTitle);
      assert.equal(saved.testId, s.t.id);
    }
  });

  test("đếm theo nhóm rồi tới lỗi cụ thể: nhiều nhất lên đầu, bỏ câu chưa ghi và mã lạ; ghi chú được cắt gọn", () => {
    const rows = countReasons(["CT.FORGET", "TINH.MOVE", "OX12.CROSS", "TINH.MOVE", null, "XYZ", "TINH.OTHER"]);
    assert.deepEqual(rows.map((r) => [r.key, r.count, r.careless]), [["TINH", 4, true], ["CT", 1, false]]);
    assert.deepEqual(rows[0].details.map((d) => [d.key, d.count]), [["TINH.MOVE", 2], ["OX12.CROSS", 1], ["TINH.OTHER", 1]]);
    assert.equal(topDetail(rows)?.key, "TINH.MOVE");
    assert.equal(topDetail(countReasons(["GIO.OTHER"])), null);
    assert.equal(reasonOf("XYZ"), null);
    assert.equal(cleanNote("  quên   đổi dấu "), "quên đổi dấu");
    assert.equal(cleanNote("  "), null);
    assert.equal(cleanNote("a".repeat(500))?.length, 200);
  });

  test("danh mục lỗi: mã không trùng, có cách tránh, chữ đủ ngắn; nhóm nào cũng có ô tự ghi", () => {
    assert.equal(new Set(ALL_REASONS.map((r) => r.code)).size, ALL_REASONS.length);
    for (const r of ALL_REASONS) {
      assert.ok(r.label.length <= 62, `${r.code} dài quá`);
      assert.ok(r.needNote || (r.fix.length > 0 && r.fix.length <= 90 && r.fix.endsWith(".")), `${r.code}: cách tránh`);
    }
    for (const g of GROUPS) assert.equal(reasonsIn(g.code, null).common.at(-1)?.needNote, true);
    // Lỗi riêng của phần khác không lẫn vào
    assert.ok(reasonsIn("CT", "OX12").own.every((r) => r.topic === "OX12"));
    assert.deepEqual(reasonsIn("CT", null).own, []);
  });

  test("biết câu thuộc phần nào từ tên bài, tên chương thật trên web; đề nhiều chương thì để em tự chọn", () => {
    const c12 = "GIAI ĐOẠN 2: KIẾN THỨC NỀN TẢNG 12 (NÂNG CAO)", c11 = "LỚP 11 - XPS 2K10", c10 = "LỚP 10 - XPS 2K11";
    const cases: [string, string, string, string | null][] = [
      [c12, "CHƯƠNG 5: OXYZ", "BÀI 3.2 - VỊ TRÍ TƯƠNG ĐỐI CỦA MẶT CẦU (NÂNG CAO - 27/12)", "OX12"],
      [c12, "CHƯƠNG 1: HÀM SỐ", "BÀI 5: ĐƯỜNG TIỆM CẬN CỦA ĐỒ THỊ HÀM SỐ", "HS12"],
      [c12, "CHƯƠNG 2: TỌA ĐỘ VECTO", "BÀI 2 - HỆ TRỤC TỌA ĐỘ OXYZ", "VT12"],
      [c12, "CHƯƠNG 4: NGUYÊN HÀM TÍCH PHÂN", "MINI TEST", "NH12"],
      [c12, "CHƯƠNG 3: CÁC SỐ ĐẶC CHƯNG ĐO MỨC ĐỘ PHÂN TÁN CỦA MSL GHÉP NHÓM", "TỔNG ÔN CHƯƠNG HÀM SỐ (1)", "HS12"],
      [c12, "LUYỆN ĐỀ", "ĐỀ KSCL SỞ BẮC NINH LẦN 1", null],
      [c11, "CHƯƠNG 1 (ĐẠI): LƯỢNG GIÁC", "BÀI 7 - HÀM SỐ LƯỢNG GIÁC (BUỔI 1)", "LG11"],
      [c11, "Chương 5 (ĐẠI): GIỚI HẠN", "BÀI 1 - GIỚI HẠN DÃY SỐ", "GH11"],
      [c11, "CHƯƠNG 7 (HÌNH): QUAN HỆ VUÔNG GÓC TRONG KHÔNG GIAN", "BÀI 1.1 - ĐƯỜNG THẲNG VUÔNG GÓC VỚI MẶT PHẲNG", "VG11"],
      [c10, "Chương 1 (HÌNH): HỆ THỨC LƯỢNG TRONG TAM GIÁC", "BÀI 1 (BUỔI 1) - GÓC LƯỢNG GIÁC TỪ 0 ĐẾN 180", "HT10"],
      [c10, "Chương 2 (HÌNH) - VECTƠ", "BÀI 3 - TỔNG HIỆU HAI VEC-TƠ", "VT10"],
      [c10, "CHƯƠNG 6 (ĐẠI): HÀM SỐ, ĐỒ THỊ VÀ ỨNG DỤNG", "BÀI 2 - HÀM SỐ BẬC HAI: ĐỒ THỊ, BẢNG BIẾN THIÊN & XÉT DẤU", "HS10"],
    ];
    for (const [course, chapter, lesson, topic] of cases) assert.deepEqual(areaOf({ course, chapter, lesson }), { topic, grade: Number(course.match(/1[012](?!\d)/)![0]) }, lesson);
    assert.deepEqual(areaOf({}), { topic: null, grade: null });
  });

  test("nhầm lẫn thì gạch ngay không cần đợi ba ngày; chưa vững thì vẫn phải làm lại", async () => {
    const s = await setup();
    await take(s);
    assert.deepEqual(await redoCounts(s.user.id, SUBMIT), { due: 0, fixed: 0, total: 3 });
    assert.deepEqual(await noteRedo(s.user.id, await idOf(s, 0), { reason: "TINH.MOVE", note: " quên đổi dấu " }, SUBMIT), { success: true, closed: true, nextDueAt: null, before: null });
    const weak = await noteRedo(s.user.id, await idOf(s, 1), { reason: "CT.FORGET" }, SUBMIT);
    assert.ok(weak.success && !weak.closed && weak.nextDueAt?.getTime() === DUE.getTime());
    assert.deepEqual(await redoCounts(s.user.id, DUE), { due: 2, fixed: 0, total: 3 });
    const it = await itemOf(s.user.id, s.questions[0].id);
    assert.deepEqual([it.note, it.selfClosed, it.tries], ["quên đổi dấu", true, 0]);
    assert.equal(await prisma.pointLedger.count({ where: { userId: s.user.id } }), 0);
  });

  test("đổi sang chưa vững thì câu mở lại; làm lại mà vẫn sai thì ghi nhầm lẫn không gạch được", async () => {
    const s = await setup({ right: [2] });
    await take(s);
    await noteRedo(s.user.id, await idOf(s, 0), { reason: "TINH.ARITH" }, SUBMIT);
    const back = await noteRedo(s.user.id, await idOf(s, 0), { reason: "CACH.START" }, SUBMIT);
    assert.ok(back.success && !back.closed);
    assert.equal(await countRedoDue(s.user.id, DUE), 2);
    await answerRedo(s.user.id, await idOf(s, 0), { value: "A" }, EVENING);
    const no = await noteRedo(s.user.id, await idOf(s, 0), { reason: "TINH.ARITH" }, EVENING);
    assert.ok(no.success && !no.closed);
    assert.equal((await itemOf(s.user.id, s.questions[0].id)).reason, "TINH.ARITH");
    // Đã làm lại đúng thì đổi lý do không mở câu ra nữa
    await answerRedo(s.user.id, await idOf(s, 1), { value: "0,5" }, EVENING);
    const done = await noteRedo(s.user.id, await idOf(s, 1), { reason: "CT.FORGET" }, EVENING);
    assert.ok(done.success && done.closed);
    // Chỉ câu làm lại đúng mới tính là gỡ được, và sổ ghi đủ hai ngày
    assert.equal((await redoCounts(s.user.id, EVENING)).fixed, 1);
    const fixed = (await getErrorBook(s.user.id)).items.find((i) => i.state === "done")!;
    assert.deepEqual([fixed.wrongAt.getTime(), fixed.doneAt?.getTime()], [s.attempt.completedAt!.getTime(), EVENING.getTime()]);
  });

  test("lỗi lặp lại ở bài sau thì báo đã gặp mấy lần, câu trong cùng một bài thì không tính", async () => {
    const s = await setup();
    await syncRedoForAttempt(s.attempt.id);
    await noteRedo(s.user.id, await idOf(s, 0), { reason: "TINH.MOVE" }, SUBMIT);
    const same = await noteRedo(s.user.id, await idOf(s, 1), { reason: "TINH.MOVE" }, SUBMIT);
    assert.ok(same.success && same.before === null);
    const o = await setup();
    const later = await prisma.studentAttempt.update({ where: { id: o.attempt.id }, data: { userId: s.user.id, completedAt: EVENING } });
    await syncRedoForAttempt(later.id);
    const r = await noteRedo(s.user.id, await idOf({ ...o, user: s.user }, 0), { reason: "TINH.MOVE" }, EVENING);
    assert.ok(r.success);
    assert.deepEqual(r.before, { count: 2, lastAt: s.attempt.completedAt });
    const rows = groupByError((await getErrorBook(s.user.id)).items);
    assert.deepEqual(rows.map((x) => [x.code, x.items.length, x.lastAt.getTime()]), [["TINH.MOVE", 3, EVENING.getTime()]]);
  });

  test("'Em chưa biết vì sao': vẫn phải làm lại, đếm riêng, không tính là lỗi hay gặp", async () => {
    const s = await setup();
    await syncRedoForAttempt(s.attempt.id);
    for (const i of [0, 1]) {
      const r = await noteRedo(s.user.id, await idOf(s, i), { reason: "CHUA.UNSURE" }, SUBMIT);
      assert.ok(r.success && !r.closed);
    }
    const book = await getErrorBook(s.user.id);
    const rows = countReasons(book.items.map((i) => i.reason));
    assert.deepEqual(rows.map((r) => [r.key, r.count]), [["CHUA", 2]]);
    assert.equal(topDetail(rows), null);
    assert.equal(await reminderFor(s.user.id, s.t.id, EVENING), null);
  });

  test("lời nhắc trước bài mới: lỗi lặp nhiều nhất, không lấy lỗi của chương khác, không lấy của bạn khác", async () => {
    const at = (d: number) => new Date(SUBMIT.getTime() + d * 86400_000);
    const pick = (rows: [string | null, number][], topic: string | null) => pickReminder(rows.map(([reason, d]) => ({ reason, at: at(d) })), topic)?.label ?? null;
    assert.equal(pick([["TINH.MOVE", 0], ["TINH.MOVE", 1], ["OX12.DISTABS", 5]], "OX12"), reasonOf("TINH.MOVE")!.label);
    assert.equal(pick([["TINH.MOVE", 5], ["OX12.DISTABS", 0]], "OX12"), reasonOf("OX12.DISTABS")!.label);
    assert.equal(pick([["OX12.DISTABS", 0], ["OX12.DISTABS", 1], ["DE.ASK", 0]], "XS12"), reasonOf("DE.ASK")!.label);
    assert.equal(pick([["OX12.DISTABS", 0]], null), null);
    assert.equal(pick([["CT.FORGET", 0], ["TINH.OTHER", 1], [null, 2], ["XX.YY", 3]], "OX12"), null);
    assert.equal(pick([], "OX12"), null);
    const a = await setup();
    const b = await setup();
    await syncRedoForAttempt(a.attempt.id);
    await noteRedo(a.user.id, await idOf(a, 0), { reason: "TINH.MOVE" }, SUBMIT);
    assert.equal((await reminderFor(a.user.id, b.t.id, EVENING))?.count, 1);
    assert.equal(await reminderFor(b.user.id, b.t.id, EVENING), null);
    assert.equal(await reminderFor(a.user.id, b.t.id, at(90)), null, "lỗi cũ quá hai tháng thì thôi nhắc");
  });

  test("hai máy ghi hai lý do cùng lúc: trạng thái luôn khớp lý do", async () => {
    const s = await setup();
    await syncRedoForAttempt(s.attempt.id);
    const id = await idOf(s, 0);
    for (let i = 0; i < 6; i++) {
      await Promise.all(["CT.FORGET", "TINH.MOVE", "CACH.START"].map((reason) => noteRedo(s.user.id, id, { reason }, SUBMIT)));
      const it = await itemOf(s.user.id, s.questions[0].id);
      assert.equal(!!it.doneAt, reasonOf(it.reason)!.group.careless, it.reason!);
    }
  });

  test("mã lạ, 'Lỗi khác' mà để trống, câu của bạn khác, đề giấu đáp án: không lưu", async () => {
    const s = await setup();
    const other = await fx.user();
    await syncRedoForAttempt(s.attempt.id);
    const id = await idOf(s, 0);
    assert.equal((await noteRedo(s.user.id, id, { reason: "XYZ" }, SUBMIT)).success, false);
    assert.equal((await noteRedo(s.user.id, id, { reason: "CACH.OTHER", note: " " }, SUBMIT)).success, false);
    assert.equal((await noteRedo(other.id, id, { reason: "TINH.MOVE" }, SUBMIT)).success, false);
    await prisma.test.update({ where: { id: s.t.id }, data: { showAnswers: false } });
    assert.equal((await noteRedo(s.user.id, id, { reason: "TINH.MOVE" }, SUBMIT)).success, false);
    assert.equal((await getErrorBook(s.user.id)).items.length, 0);
    assert.deepEqual(await notesForAttempt(s.user.id, s.attempt.id), {});
    const it = await itemOf(s.user.id, s.questions[0].id);
    assert.deepEqual([it.reason, it.doneAt], [null, null]);
  });

  test("sổ của em nào chỉ có câu của em đó; bảng thầy đếm riêng câu tự ghi nhầm", async () => {
    const c = await fx.cls();
    const a = await setup({ classId: c.id });
    const b = await setup({ classId: c.id, right: [1, 2] });
    for (const x of [a, b]) await take(x);
    await noteRedo(a.user.id, await idOf(a, 0), { reason: "TINH.MOVE" }, SUBMIT);
    await noteRedo(a.user.id, await idOf(a, 1), { reason: "TINH.MOVE", note: "phá ngoặc" }, SUBMIT);
    await noteRedo(b.user.id, await idOf(b, 0), { reason: "CT.FORGET" }, SUBMIT);
    const book = await getErrorBook(a.user.id);
    assert.equal(book.items.length, 3);
    assert.deepEqual(countReasons(book.items.map((i) => i.reason)).map((r) => [r.key, r.count]), [["TINH", 2]]);
    assert.equal(book.items.filter((i) => !i.reason).length, 1);
    assert.deepEqual(book.items.map((i) => i.state).sort(), ["noted", "noted", "open"]);
    const mine = await prisma.redoItem.findMany({ where: { userId: a.user.id }, select: { id: true } });
    assert.deepEqual(book.items.map((i) => i.itemId).sort(), mine.map((i) => i.id).sort());
    assert.equal(Object.keys(await notesForAttempt(b.user.id, a.attempt.id)).length, 0);
    const r = await getRedoReport(c.id, EVENING);
    const row = r.students.find((x) => x.id === a.user.id)!;
    assert.deepEqual([row.selfClosed, row.done, row.due, row.topReason?.key], [2, 0, 1, "TINH.MOVE"]);
    assert.deepEqual(r.errors.map((x) => [x.code, x.count, x.people.map((p) => p.id)]), [["TINH.MOVE", 2, [a.user.id]], ["CT.FORGET", 1, [b.user.id]]]);
    assert.deepEqual([r.noted, r.unnoted], [3, 1]);
  });

  test("thầy sửa đáp án, em hoá ra đúng: câu đã tự gạch cũng mất khỏi sổ", async () => {
    const s = await setup({ right: [1, 2] });
    await syncRedoForAttempt(s.attempt.id);
    await noteRedo(s.user.id, await idOf(s, 0), { reason: "GHI.LETTER" }, SUBMIT);
    await prisma.question.update({ where: { id: s.questions[0].id }, data: { correctAnswer: "C" } });
    await regradeAllAttempts(s.t.id);
    assert.equal(await prisma.redoItem.count({ where: { userId: s.user.id, questionId: s.questions[0].id } }), 0);
  });
});

describe("nhắc và bảng của thầy", () => {
  test("mỗi đợt nhắc một lần, gộp số câu, bấm vào mở trang làm lại", async () => {
    const s = await setup({ right: [1] });
    await take(s);
    const mine = () => prisma.notification.findMany({ where: { userId: s.user.id } });
    await sendRedoReminders(SUBMIT);
    assert.equal((await mine()).length, 0);
    await sendRedoReminders(EVENING);
    await sendRedoReminders(new Date(EVENING.getTime() + 3600_000));
    await sendRedoReminders(vn("2027-01-01T19:00:00"));
    const list = await mine();
    assert.equal(list.length, 1);
    assert.equal(list[0].title, "Thử lại 1 câu cũ");
    assert.equal(list[0].link, "/lam-lai/so-loi");
    // Làm sai → ba ngày sau nhắc lại
    await answerRedo(s.user.id, (await itemOf(s.user.id, s.questions[0].id)).id, null, vn("2027-01-01T20:00:00"));
    await sendRedoReminders(vn("2027-01-04T19:00:00"));
    assert.equal((await mine()).length, 2);
  });

  test("bảng theo lớp đếm đúng em và câu", async () => {
    const c = await fx.cls();
    const s = await setup({ right: [1], classId: c.id });
    await take(s);
    await answerRedo(s.user.id, (await itemOf(s.user.id, s.questions[0].id)).id, { value: "D" }, EVENING);
    const r = await getRedoReport(c.id, EVENING);
    assert.equal(r.students.length, 1);
    const { due, waiting, stillWrong, done } = r.students[0];
    assert.deepEqual({ due, waiting, stillWrong, done }, { due: 1, waiting: 1, stillWrong: 1, done: 0 });
    assert.equal(r.questions[0].label, "Câu 1");
    assert.deepEqual([r.questions[0].stillWrong, r.questions[1].untried], [1, 1]);
    // Lọc theo bài: chọn bài khác thì trống, danh sách bài vẫn còn để chọn lại
    const none = await getRedoReport(c.id, EVENING, "khong-co");
    assert.deepEqual([none.students.length, none.tests.map((t) => t.id)], [0, [s.t.id]]);
    assert.deepEqual((await getRedoReport(c.id, EVENING, s.t.id)).students.length, 1);
    assert.deepEqual([r.week, r.before], [{ had: 1, tried: 1, right: 0 }, { had: 0, tried: 0, right: 0 }]);
  });

  test("số em làm lại trong tuần: chỉ tính em có câu tới ngày, câu gạch nhờ ghi nhầm lẫn thì không", () => {
    const d = (n: number) => new Date(DUE.getTime() + n * 86400_000 + 3600_000);
    const item = (userId: string, doneAt: Date | null, logs: [number, boolean][] = []) => ({ userId, createdAt: SUBMIT, doneAt, logs: logs.map(([n, correct]) => ({ createdAt: d(n), correct })) });
    const items = [item("a", d(1), [[1, true]]), item("a", null), item("b", null, [[2, false]]), item("c", null), item("e", new Date(SUBMIT.getTime() + 1000))];
    assert.deepEqual(turnout(items, d(-1), d(6)), { had: 3, tried: 2, right: 1 });
    assert.deepEqual(turnout(items, d(6), d(13)), { had: 3, tried: 0, right: 0 });
    assert.deepEqual(turnout(items, d(-9), d(-2)), { had: 0, tried: 0, right: 0 });
  });
});

describe("đáp án bẫy và mức của câu", () => {
  const mc = { type: "MULTIPLE_CHOICE", correctAnswer: "B", subQuestions: [] };
  const short = { type: "SHORT_ANSWER", correctAnswer: "0,5", subQuestions: [] };
  const tf = { type: "MULTIPLE_CHOICE_GROUP", correctAnswer: null, subQuestions: ["T", "F", "T", "F"].map((correctAnswer, i) => ({ id: `s${i}`, correctAnswer })) };
  const move = { reason: "TINH.MOVE", why: "chuyển vế quên đổi dấu" }, dir = { reason: "OX12.DIR", why: "đọc thẳng mẫu số" };

  test("đoán đúng bẫy theo đáp án em chọn; bỏ trống, đáp án lạ, câu đúng, đáp án đã sửa thì không đoán", () => {
    const h = { answer: "B", traps: { A: move, C: dir } };
    assert.deepEqual(guessOf(mc, h, "C"), { ...dir, picked: "C" });
    for (const value of ["D", "B", "", null]) assert.equal(guessOf(mc, h, value), null);
    assert.equal(guessOf({ ...mc, correctAnswer: "A" }, h, "C"), null);
    assert.equal(guessOf(mc, null, "A"), null);
    // Trả lời ngắn: 1,50 và 1.5 là một
    assert.equal(guessOf(short, { answer: "0,5", traps: { "1,5": move } }, "1.50")?.picked, "1,5");
    // Đúng sai: bấm bừa cũng trúng một nửa nên không đoán, kể cả khi bảng cũ có gắn
    assert.equal(guessOf(tf, { answer: "TFTF", traps: { T: move } }, "T"), null);
  });

  test("bảng bẫy lệch câu, bẫy trùng đáp án đúng, mã lạ, mức lạ: báo lỗi rõ", () => {
    assert.match((parseHint(mc, { answer: "C" }) as { error: string }).error, /đáp án đúng trên web là "B"/);
    assert.match((parseHint(mc, { answer: "B", traps: { B: move } }) as { error: string }).error, /là đáp án đúng/);
    assert.match((parseHint(short, { answer: "0,5", traps: { "1/2": move } }) as { error: string }).error, /là đáp án đúng/);
    assert.match((parseHint(mc, { answer: "B", traps: { E: move } }) as { error: string }).error, /không phải là một đáp án/);
    assert.match((parseHint(mc, { answer: "B", traps: { A: { reason: "X.Y", why: "a" } } }) as { error: string }).error, /không có trong danh mục/);
    assert.match((parseHint(mc, { answer: "B", level: "KHO" }) as { error: string }).error, /mức phải là/);
    assert.match((parseHint(tf, { answer: "TFTF", traps: { a: move } }) as { error: string }).error, /đúng sai/);
    assert.ok("level" in parseHint(tf, { answer: "TFTF", level: "CB" }));
    // Hai cách viết của một đáp án, hoặc dấu ngăn thừa
    assert.match((parseHint(short, { answer: "0,5", traps: { "1,5": move, "3/2": dir } }) as { error: string }).error, /là một đáp án/);
    assert.match((parseHint(short, { answer: "0,5", traps: { "1,5|": move } }) as { error: string }).error, /không phải là một đáp án/);
    for (const k of ["  ", "3|1,5", "3/", "/3"]) assert.match((parseHint(short, { answer: "0,5", traps: { [k]: move } }) as { error: string }).error, /không phải là một đáp án/);
    // Viết lại đáp án cùng giá trị thì vẫn là câu cũ, bẫy còn nguyên
    for (const [now, same] of [["0.5", true], ["1/2", true], ["0,5|1/2", true], ["0,6", false], ["0,5|0,6", false], ["", false]] as const) assert.equal(sameAnswer({ ...short, correctAnswer: now }, "0,5"), same, now);
    assert.equal(guessOf({ ...short, correctAnswer: "0.5" }, { answer: "0,5", traps: { "1,5": move } }, "1.5")?.reason, move.reason);
    // Phân số có số thập phân bị hiểu thành hai đáp số: không nhận
    assert.match((parseHint(short, { answer: "0,5", traps: { "-1,5/2": move } }) as { error: string }).error, /không phải là một đáp án/);
  });

  test("lưu bảng bẫy: sai một câu là không lưu câu nào; lưu xong thì sổ, màn chữa bài, bảng thầy đều biết", async () => {
    const c = await fx.cls();
    const s = await setup({ classId: c.id }); // em chọn C ở mọi câu
    await take(s);
    const ok = { number: 1, answer: "B", level: "CB", traps: { C: move } };
    const bad = await saveTestHints(s.t.id, [ok, { number: 2, answer: "9" }, { number: 77, answer: "A" }]);
    assert.ok("errors" in bad && bad.errors.length === 2);
    assert.equal((await getTestHints(s.t.id))[0].level, "");
    assert.deepEqual(await saveTestHints(s.t.id, [ok, { number: 2, answer: "0,5", level: "NC" }]), { count: 2, traps: 1 });

    const book = await getErrorBook(s.user.id);
    assert.deepEqual(book.items.map((i) => [i.level, i.guess?.reason ?? null]), [["CB", "TINH.MOVE"], ["", null], ["NC", null]]);
    assert.equal((await notesForAttempt(s.user.id, s.attempt.id))[s.questions[0].id].guess?.why, move.why);
    const r = await getRedoReport(c.id, EVENING);
    const q1 = r.questions.find((q) => q.label === "Câu 1")!;
    assert.deepEqual([q1.wrong, q1.took, q1.picks], [1, 1, [{ text: "chọn C", why: move.why, count: 1, yes: 0 }]]);
    // Câu không có bẫy vẫn đếm được các em trả lời gì
    assert.ok(r.questions.every((q) => q.picks.length > 0));
    // Web gợi ý mà em chưa trả lời thì không vào thống kê; một em sai thì chưa vào "Nên chữa trước"
    assert.deepEqual([r.errors.length, r.noted, r.unnoted, r.first.length, r.hit, r.students[0].topReason], [0, 0, 2, 0, { asked: 1, all: 0, yes: 0 }, null]);
    assert.equal(r.students[0].due, 2, "câu nâng cao không tính là còn nợ");
    // Web chỉ đoán, chưa tự ghi hay gạch thay em
    assert.deepEqual(await itemOf(s.user.id, s.questions[0].id).then((i) => [i.reason, i.doneAt]), [null, null]);
  });

  test("ba em bác một bẫy thì thôi gợi ý; em nhận đúng thì tính, em không nhớ thì không tính", async () => {
    const c = await fx.cls();
    const first = await setup({ classId: c.id });
    await saveTestHints(first.t.id, [{ number: 1, answer: "B", level: "CB", traps: { C: move } }]);
    const q = first.questions[0].id;
    const all = [first];
    for (let i = 0; i < 4; i++) all.push(await setup({ classId: c.id, on: first }));
    for (const s of all) await syncRedoForAttempt(s.attempt.id);
    const seen = "C TINH.MOVE";
    const say = async (n: number, reason: string, asked?: string) => noteRedo(all[n].user.id, (await itemOf(all[n].user.id, q)).id, { reason, ...(asked ? { asked } : {}) }, EVENING);
    const guess = async (n: number) => (await notesForAttempt(all[n].user.id, all[n].attempt.id))[q].guess?.reason ?? null;
    assert.ok((await say(0, "TINH.MOVE", seen)).success);
    // Màn cũ còn mở sau khi em nộp lại đáp án khác: không ghi
    assert.ok(!(await say(1, "TINH.MOVE", "A TINH.MOVE")).success);
    // Thầy vừa đổi mã lỗi của bẫy: câu hỏi em đang thấy không còn đúng
    assert.ok(!(await say(1, "TINH.PAREN", "C TINH.PAREN")).success);
    await say(1, "CT.FORGET", seen); await say(2, "DE.ASK", seen); await say(3, "CHUA.UNSURE", seen);
    assert.equal(await guess(4), "TINH.MOVE", "mới hai em bác thì vẫn gợi ý");
    let r = await getRedoReport(c.id, EVENING);
    assert.deepEqual([r.hit, r.first[0].wrong, r.first[0].took, r.first[0].picks], [{ asked: 5, all: 4, yes: 1 }, 5, 5, [{ text: "chọn C", why: move.why, count: 5, yes: 1 }]]);
    await say(3, "GIO.GUESS", seen);
    assert.equal(await guess(4), null);
    // Em tự ghi trùng lỗi mà chưa từng thấy gợi ý: không tính là nhận, gợi ý không tự hiện lại
    await say(4, "TINH.MOVE");
    assert.equal((await prisma.redoItem.findMany({ where: { questionId: q, asked: { not: null } } })).length, 4);
    assert.equal(await guess(4), null);
    r = await getRedoReport(c.id, EVENING);
    assert.deepEqual([r.hit, r.first[0].picks.map((p) => [p.text, p.count, p.why])], [{ asked: 5, all: 4, yes: 1 }, [["chọn C", 5, null]]], "bẫy đã ẩn vẫn nằm trong mẫu số, tỷ lệ trả lời không tự đẹp lên");
    // Em từng bác, nay tự sửa ghi chú thành đúng lỗi đó: bẫy đã ẩn không tự hiện lại
    await say(1, "TINH.MOVE");
    assert.deepEqual([await guess(4), (await getTestHints(first.t.id))[0].replies], [null, { C: { yes: 1, no: 3, hidden: true } }]);
    assert.deepEqual((await getTestHints(first.t.id))[0].replies, { C: { yes: 1, no: 3, hidden: true } });
    // Em từng nhận, nay sửa sang lỗi khác: không còn tính là nhận
    await say(0, "CT.FORGET");
    assert.deepEqual((await getRedoReport(c.id, EVENING)).hit, { asked: 5, all: 4, yes: 0 });
    // Bài mới nhất là mặc định của bảng thầy
    assert.equal((await getRedoReport(c.id, EVENING, LATEST)).testId, first.t.id);
    // Sửa mã lỗi của bẫy: đếm lại từ đầu, không bị ẩn oan vì các em đã bác gợi ý cũ
    await saveTestHints(first.t.id, [{ number: 1, answer: "B", level: "CB", traps: { C: dir } }]);
    assert.deepEqual((await getRedoReport(c.id, EVENING)).first[0].picks.map((p) => [p.why, p.yes]), [[dir.why, 0]], "em nhận bẫy cũ không tính cho bẫy mới");
    assert.equal((await getRedoReport(c.id, EVENING)).hit.yes, 0);
    const late = await setup({ classId: c.id, on: first });
    await syncRedoForAttempt(late.attempt.id);
    assert.equal((await notesForAttempt(late.user.id, late.attempt.id))[q].guess?.reason, dir.reason);
  });

  test("lưu lại ma trận: đề khác thì bỏ mức và bẫy cũ, sửa một đáp án thì giữ", async () => {
    const s = await setup();
    const levels = async () => (await getTestHints(s.t.id)).map((h) => h.level);
    await saveTestHints(s.t.id, [{ number: 1, answer: "B", level: "CB", traps: { A: move } }, { number: 2, answer: "0,5", level: "NC" }, { number: 3, answer: "TFTF", level: "TB" }, { number: 5, answer: "A", level: "TB" }]);
    await prisma.$transaction((tx) => dropHintsOfOldPaper(tx, s.t.id));
    await prisma.question.update({ where: { id: s.questions[0].id }, data: { correctAnswer: "C" } });
    await prisma.$transaction((tx) => dropHintsOfOldPaper(tx, s.t.id));
    assert.deepEqual(await levels(), ["CB", "NC", "TB", "", "TB"]);
    // Đề chỉ gắn ba câu mà hai câu khác đáp án: là đề khác
    const three = await setup();
    await saveTestHints(three.t.id, [{ number: 1, answer: "B", level: "CB" }, { number: 2, answer: "0,5", level: "CB" }, { number: 5, answer: "A", level: "TB", traps: { C: move } }]);
    await prisma.question.updateMany({ where: { id: { in: [three.questions[0].id, three.questions[1].id] } }, data: { correctAnswer: "D" } });
    await prisma.$transaction((tx) => dropHintsOfOldPaper(tx, three.t.id));
    assert.ok((await getTestHints(three.t.id)).every((h) => !h.level && !Object.keys(h.traps as object).length));
    // Đổi cách viết đáp án, và sửa thêm một câu: hai trên bốn, vẫn là đề cũ
    await prisma.question.update({ where: { id: s.questions[1].id }, data: { correctAnswer: "0.5" } });
    await prisma.question.update({ where: { id: s.questions[4].id }, data: { correctAnswer: "D" } });
    await prisma.$transaction((tx) => dropHintsOfOldPaper(tx, s.t.id));
    assert.deepEqual(await levels(), ["CB", "NC", "TB", "", "TB"]);
    await prisma.question.update({ where: { id: s.questions[1].id }, data: { correctAnswer: "7" } });
    await prisma.$transaction((tx) => dropHintsOfOldPaper(tx, s.t.id));
    assert.deepEqual(await levels(), ["", "", "", "", ""]);
  });

  test("số em đã nộp tính cả em đúng hết nộp trước em sai đầu tiên", async () => {
    const c = await fx.cls();
    const good = await setup({ classId: c.id, right: [0, 1, 2, 4] });
    await prisma.studentAttempt.update({ where: { id: good.attempt.id }, data: { completedAt: new Date(SUBMIT.getTime() - 5 * 86400_000) } });
    const bad = await setup({ classId: c.id, on: good });
    await syncRedoForAttempt(good.attempt.id); await syncRedoForAttempt(bad.attempt.id);
    const r = await getRedoReport(c.id, EVENING);
    assert.ok(r.questions.length > 0 && r.questions.every((x) => x.wrong === 1 && x.took === 2), JSON.stringify(r.questions.map((x) => [x.label, x.wrong, x.took])));
    // Lớp chưa bật tính năng cũng làm đề này: xem "Tất cả" không được cộng các em đó vào tổng
    const old = process.env.REDO_CLASSES;
    process.env.REDO_CLASSES = (await prisma.studyClass.findUniqueOrThrow({ where: { id: c.id } })).name;
    try {
      await syncRedoForAttempt((await setup({ classId: (await fx.cls()).id, on: good })).attempt.id);
      const all = await getRedoReport(null, EVENING, good.t.id);
      assert.deepEqual([...new Set(all.questions.map((x) => x.took))], [2]);
    } finally { if (old === undefined) delete process.env.REDO_CLASSES; else process.env.REDO_CLASSES = old; }
  });

  test("đề đã có em sai từ trước lúc bật thì không cộng em đúng hết của lúc đó", async () => {
    const c = await fx.cls();
    const good = await setup({ classId: c.id, right: [0, 1, 2, 4] });
    const old = await setup({ classId: c.id, on: good });
    for (const s of [good, old]) await prisma.studentAttempt.update({ where: { id: s.attempt.id }, data: { completedAt: new Date(SUBMIT.getTime() - 5 * 86400_000) } });
    const now = await setup({ classId: c.id, on: good });
    await syncRedoForAttempt(now.attempt.id);
    // Em chỉ sai câu không tính điểm: vẫn là một em đã nộp, không làm mất ai khỏi tổng
    assert.deepEqual([...new Set((await getRedoReport(c.id, EVENING)).questions.map((x) => x.took))], [1]);
    const free = await setup({ classId: c.id, on: good, right: [0, 1, 2] });
    await syncRedoForAttempt(free.attempt.id);
    assert.deepEqual([...new Set((await getRedoReport(c.id, EVENING)).questions.map((x) => x.took))], [2]);
  });

  test("chấm lại hai lần: em từng hoá ra đúng, lần sau sai câu khác thì vẫn được ghi", async () => {
    const c = await fx.cls();
    const a = await setup({ classId: c.id, right: [1, 2, 4] }); // chỉ sai câu 1
    await syncRedoForAttempt(a.attempt.id);
    await prisma.question.update({ where: { id: a.questions[0].id }, data: { correctAnswer: "C" } });
    await prisma.question.update({ where: { id: a.questions[1].id }, data: { correctAnswer: "B" } });
    await prisma.studentAnswer.updateMany({ where: { attemptId: a.attempt.id, questionId: a.questions[2].id }, data: { isCorrect: true } });
    await regradeAllAttempts(a.t.id);
    const has = async (i: number) => prisma.redoItem.count({ where: { userId: a.user.id, questionId: a.questions[i].id } });
    assert.deepEqual([await has(0), await has(1)], [0, 0]);
    await prisma.redoItem.deleteMany({ where: { userId: a.user.id } });
    await prisma.question.update({ where: { id: a.questions[1].id }, data: { correctAnswer: "7" } });
    await regradeAllAttempts(a.t.id);
    assert.equal(await has(1), 1);
  });

  test("thầy sửa đáp án rồi chấm lại: em hoá ra đúng thì không còn bị đếm là sai, kể cả câu đã làm lại", async () => {
    const c = await fx.cls();
    const a = await setup({ classId: c.id }); // chọn C
    const b = await setup({ classId: c.id, on: a });
    const q = a.questions[0].id;
    await prisma.studentAnswer.updateMany({ where: { attemptId: b.attempt.id, questionId: q }, data: { answerProvided: "D" } });
    await take(a); await take(b);
    assert.ok((await answerRedo(a.user.id, (await itemOf(a.user.id, q)).id, { value: "B" }, EVENING)).success);
    await prisma.question.update({ where: { id: q }, data: { correctAnswer: "C" } });
    await regradeAllAttempts(a.t.id);
    const row = (await getRedoReport(c.id, EVENING)).questions.find((x) => x.questionId === q)!;
    assert.deepEqual([row.wrong, row.done, row.picks.map((p) => p.text)], [1, 0, ["chọn D"]]);
    assert.equal(await prisma.redoItem.count({ where: { userId: a.user.id, questionId: q } }), 0);
    // Em kia nộp lại bài và nay đúng: câu đã làm lại giữ làm lịch sử của em, bảng câu sai không đếm nữa
    assert.ok((await answerRedo(b.user.id, (await itemOf(b.user.id, q)).id, { value: "C" }, EVENING)).success);
    await prisma.studentAnswer.updateMany({ where: { attemptId: b.attempt.id, questionId: q }, data: { answerProvided: "C", isCorrect: true } });
    await prisma.studentAttempt.update({ where: { id: b.attempt.id }, data: { completedAt: new Date(EVENING.getTime() + 60_000) } });
    await syncRedoForAttempt(b.attempt.id);
    const r = await getRedoReport(c.id, EVENING);
    assert.deepEqual([r.questions.some((x) => x.questionId === q), r.students.find((s) => s.id === b.user.id)?.done], [false, 1]);
  });

  test("API gắn bẫy: trả danh mục mã để soạn, gửi sai thì 400 và không đụng đáp án", async () => {
    const s = await setup();
    const ctx = { userId: s.user.id, courseIds: [] as string[] } as unknown as Parameters<typeof getTraps>[0];
    await assert.rejects(saveTraps(ctx, s.t.id, { questions: [{ number: 1, answer: "D" }] }), /Chưa lưu câu nào. Câu 1/);
    assert.deepEqual(await saveTraps(ctx, s.t.id, { questions: [{ number: 1, answer: "B", level: "TB", traps: { A: move } }] }), { success: true, count: 1, traps: 1 });
    const g = await getTraps(ctx, s.t.id);
    assert.deepEqual([g.questions[0].level, g.questions[0].answer, g.questions[2].answer], ["TB", "B", "TFTF"]);
    assert.ok(g.reasons.some((r) => r.code === "OX12.DIR") && !g.reasons.some((r) => r.code.endsWith(".OTHER") || r.code.startsWith("CHUA")));
    assert.equal((await prisma.question.findUniqueOrThrow({ where: { id: s.questions[0].id } })).correctAnswer, "B");
  });

  test("câu nâng cao: không đếm, không nhắc, không chen vào lượt làm lại; em muốn thì mở riêng", async () => {
    const s = await setup();
    await take(s);
    await saveTestHints(s.t.id, [{ number: 1, answer: "B", level: "NC", traps: { A: move } }, { number: 2, answer: "0,5", level: "TB" }, { number: 3, answer: "TFTF", level: "NC" }]);
    assert.equal(await countRedoDue(s.user.id, EVENING), 1);
    assert.equal((await redoCounts(s.user.id, EVENING)).due, 1);
    const deck = await getRedoDeck(s.user.id, EVENING);
    assert.deepEqual([deck.tests[0].questions.map((q) => q.level), deck.extraDue], [["TB"], 2]);
    const extra = await getRedoDeck(s.user.id, EVENING, true);
    assert.equal(extra.tests[0].questions.length, 2);
    assert.ok(!JSON.stringify([deck, extra]).includes("TINH.MOVE"), "lượt làm lại không được mang bẫy về máy em");
    // Làm sai câu nâng cao thì nói nhầm ở đâu
    const w = await answerRedo(s.user.id, (await itemOf(s.user.id, s.questions[0].id)).id, { value: "A" }, EVENING);
    assert.ok(w.success && !w.correct && w.guess?.reason === "TINH.MOVE");
    // Chỉ còn câu nâng cao thì không nhắc
    await answerRedo(s.user.id, (await itemOf(s.user.id, s.questions[1].id)).id, { value: "0,5" }, EVENING);
    await sendRedoReminders(EVENING);
    assert.equal(await prisma.notification.count({ where: { userId: s.user.id } }), 0);
  });
});

describe("câu em tự lưu và bìa sổ", () => {
  const BOOK = "loose:khac";
  test("lưu câu làm đúng, nhắn mình, mở đề, rồi bỏ khỏi sổ", async () => {
    const s = await setup({ right: [0] });
    await take(s);
    const q = { attemptId: s.attempt.id, questionId: s.questions[0].id };
    assert.deepEqual(await savedForAttempt(s.user.id, s.attempt.id), {});
    assert.deepEqual(await saveQuestion(s.user.id, { ...q, keep: true }), { success: true, saved: { note: null } });
    assert.deepEqual(await saveQuestion(s.user.id, { ...q, keep: true, note: "  cách này nhanh  " }), { success: true, saved: { note: "cách này nhanh" } });
    // Lưu lại mà không gửi lời nhắn thì giữ lời nhắn cũ
    assert.deepEqual(await saveQuestion(s.user.id, { ...q, keep: true }), { success: true, saved: { note: "cách này nhanh" } });
    const book = await getErrorBook(s.user.id);
    assert.equal(book.saved.length, 1);
    assert.equal(book.saved[0].state, "saved");
    assert.ok(book.saved[0].itemId.startsWith(SAVED) && !book.items.some((i) => i.itemId === book.saved[0].itemId));
    assert.equal((await redoCounts(s.user.id)).total, book.items.length + 1);
    assert.equal((await questionSheet(s.user.id, book.saved[0].itemId))?.questionId, q.questionId);
    assert.deepEqual(await saveQuestion(s.user.id, { ...q, keep: false }), { success: true, saved: null });
    assert.equal((await getErrorBook(s.user.id)).saved.length, 0);
  });
  test("nộp lại mà câu đã lưu thành câu sai thì sổ chỉ hiện một lần", async () => {
    const s = await setup({ right: [0] });
    await saveQuestion(s.user.id, { attemptId: s.attempt.id, questionId: s.questions[0].id, keep: true, note: "đặt ẩn phụ" });
    await prisma.studentAnswer.updateMany({ where: { attemptId: s.attempt.id, questionId: s.questions[0].id }, data: { isCorrect: false } });
    await syncRedoForAttempt(s.attempt.id);
    const book = await getErrorBook(s.user.id);
    assert.equal(book.saved.length, 0);
    assert.deepEqual(book.items.map((i) => i.itemId), [(await itemOf(s.user.id, s.questions[0].id)).id], "câu em đã lưu vẫn ở sổ, hai câu sai kia thì chưa");
    assert.equal((await redoCounts(s.user.id)).total, 1);
    // Ghi chú đi theo câu, ở cả sổ lẫn màn chữa bài; em sửa hoặc xoá thì bản cũ không hiện lại
    const it = await itemOf(s.user.id, s.questions[0].id);
    assert.equal(book.items.find((i) => i.itemId === it.id)?.note, "đặt ẩn phụ");
    assert.equal((await notesForAttempt(s.user.id, s.attempt.id))[s.questions[0].id].note, "đặt ẩn phụ");
    await noteRedo(s.user.id, it.id, { reason: "SO.BASIC" });
    assert.equal((await getErrorBook(s.user.id)).items.find((i) => i.itemId === it.id)?.note, null);
  });
  test("không lưu, không mở được câu của em khác, đề ẩn đáp án, câu không thuộc đề", async () => {
    const a = await setup({ right: [0] }), b = await setup({ right: [0] });
    await take(a);
    const mine = (await getErrorBook(a.user.id)).items[0].itemId;
    assert.ok(await questionSheet(a.user.id, mine));
    assert.equal(await questionSheet(b.user.id, mine), null);
    assert.equal((await saveQuestion(b.user.id, { attemptId: a.attempt.id, questionId: a.questions[0].id, keep: true })).success, false);
    assert.equal((await saveQuestion(a.user.id, { attemptId: a.attempt.id, questionId: b.questions[0].id, keep: true })).success, false);
    assert.equal(await savedForAttempt(b.user.id, a.attempt.id), null);
    await prisma.test.update({ where: { id: a.t.id }, data: { showAnswers: false } });
    assert.equal(await questionSheet(a.user.id, mine), null);
    assert.equal((await saveQuestion(a.user.id, { attemptId: a.attempt.id, questionId: a.questions[0].id, keep: true })).success, false);
  });
  test("lớp chưa mở và tài khoản demo thì không có nút lưu", async () => {
    const s = await setup({ right: [0] }), demo = await setup({ right: [0], isDemo: true });
    assert.equal(await savedForAttempt(demo.user.id, demo.attempt.id), null);
    process.env.REDO_CLASSES = "lớp khác";
    try {
      assert.equal(await savedForAttempt(s.user.id, s.attempt.id), null);
      assert.equal((await saveQuestion(s.user.id, { attemptId: s.attempt.id, questionId: s.questions[0].id, keep: true })).success, false);
      assert.equal((await saveCover(s.user.id, "loose:khac", "")).success, false);
      assert.deepEqual(await redoCounts(s.user.id), { due: 0, fixed: 0, total: 0 });
    } finally { process.env.REDO_CLASSES = "*"; }
  });
  test("bìa: mỗi cuốn một bìa, bìa chưa mua và cuốn lạ thì không nhận", async () => {
    const s = await setup(), { id } = s.user;
    const { chapterId } = await fx.homeworkLesson();
    assert.deepEqual((await coverInfo(id)).covers, {});
    assert.equal((await saveCover(id, chapterId, "dem-sao")).success, false);
    await prisma.userItem.create({ data: { userId: id, itemId: "so-bia-dem-sao", source: "SHOP" } });
    assert.deepEqual(await saveCover(id, chapterId, "dem-sao"), { success: true, covers: { [chapterId]: "dem-sao" } });
    assert.deepEqual(await saveCover(id, "loose:khac", "dem-sao"), { success: true, covers: { [chapterId]: "dem-sao", "loose:khac": "dem-sao" } });
    for (const [c, k] of [["khong-co", "dem-sao"], ["", "dem-sao"], [chapterId, "javascript:"], [chapterId, "green"]]) assert.equal((await saveCover(id, c, k)).success, false);
    // Về bìa gốc của chương
    assert.deepEqual(await saveCover(id, chapterId, ""), { success: true, covers: { "loose:khac": "dem-sao" } });
    assert.deepEqual((await coverInfo(id)).covers, { "loose:khac": "dem-sao" });
  });
  test("mua bìa: trừ đúng 100 xu một lần, bấm nhiều lần cùng lúc không trừ thêm, xu tích luỹ giữ nguyên", async () => {
    const s = await setup();
    const { id } = s.user;
    assert.deepEqual(await buyCover(id, BOOK, "dem-sao"), { success: false, error: "Em còn thiếu 100 xu." });
    await prisma.pointWallet.upsert({ where: { userId: id }, create: { userId: id, balance: 230, lifetimeEarned: 500 }, update: { balance: 230, lifetimeEarned: 500 } });
    assert.equal((await saveCover(id, BOOK, "dem-sao")).success, false, "chưa mua mà đã dùng được");
    const many = await Promise.all(Array.from({ length: 5 }, () => buyCover(id, BOOK, "dem-sao")));
    assert.ok(many.every((r) => r.success), JSON.stringify(many));
    const w = await prisma.pointWallet.findUniqueOrThrow({ where: { userId: id } });
    assert.equal(w.balance, 130);
    assert.equal(w.lifetimeEarned, 500);
    const log = await prisma.pointLedger.findMany({ where: { userId: id } });
    assert.deepEqual(log.map((l) => [l.amount, l.source, l.currency]), [[-100, "ITEM", "XU"]]);
    const c = await coverInfo(id);
    assert.deepEqual(c.covers, { [BOOK]: "dem-sao" });
    assert.deepEqual(c.owned, ["dem-sao"]);
    assert.equal(c.xu, 130);
    // Đổi sang bìa khác rồi đổi lại: không mất xu
    assert.equal((await saveCover(id, BOOK, "")).success, true);
    assert.equal((await saveCover(id, BOOK, "dem-sao")).success, true);
    // Hai máy mua hai bìa khác nhau cùng lúc, chỉ đủ xu cho một
    const two = await Promise.all([buyCover(id, BOOK, "anh-dao"), buyCover(id, BOOK, "song-bien")]);
    assert.equal(two.filter((r) => r.success).length, 1);
    assert.equal((await prisma.pointWallet.findUniqueOrThrow({ where: { userId: id } })).balance, 30);
  });
  test("mua bìa: bìa miễn phí, mã lạ, tài khoản demo, em online chưa bật xu, lớp chưa mở đều không mua được", async () => {
    const s = await setup(), demo = await setup({ isDemo: true });
    const online = await fx.user({ studentType: "ONLINE" });
    for (const u of [s.user, demo.user, online]) await prisma.pointWallet.upsert({ where: { userId: u.id }, create: { userId: u.id, balance: 900 }, update: { balance: 900 } });
    for (const id of ["blue", "khong-co", "", null, { id: "dem-sao" }]) assert.equal((await buyCover(s.user.id, BOOK, id)).success, false);
    assert.equal((await buyCover(demo.user.id, BOOK, "dem-sao")).success, false);
    assert.equal((await buyCover(online.id, BOOK, "dem-sao")).success, false);
    assert.equal((await coverInfo(online.id)).xu, null);
    process.env.REDO_CLASSES = "lớp khác";
    try { assert.equal((await buyCover(s.user.id, BOOK, "dem-sao")).success, false); } finally { process.env.REDO_CLASSES = "*"; }
    assert.equal(await prisma.pointLedger.count({ where: { userId: { in: [s.user.id, demo.user.id, online.id] } } }), 0);
  });
  test("câu hay: tự làm đúng thì ghi ngày, sai thì không ghi gì, bạn khác không làm hộ được", async () => {
    const s = await setup({ right: [0] }), other = await setup();
    await saveQuestion(s.user.id, { attemptId: s.attempt.id, questionId: s.questions[0].id, keep: true, note: "hay" });
    const row = await prisma.savedQuestion.findFirstOrThrow({ where: { userId: s.user.id } });
    const read = () => prisma.savedQuestion.findUniqueOrThrow({ where: { id: row.id } });
    assert.equal((await practise(s.user.id, SAVED + row.id, {})).success, false);
    assert.deepEqual(await practise(s.user.id, SAVED + row.id, { value: "A" }), { success: true, correct: false, right: "B" });
    assert.equal((await read()).doneAt, null);
    assert.equal((await practise(other.user.id, SAVED + row.id, { value: "B" })).success, false);
    assert.deepEqual(await practise(s.user.id, SAVED + row.id, { value: "B" }, false, EVENING), { success: true, correct: true, right: "B" });
    assert.equal(+(await read()).doneAt!, +EVENING);
    const kept = (await getErrorBook(s.user.id)).saved[0];
    assert.equal(+kept.doneAt!, +EVENING);
    assert.equal(kept.note, "hay");
    assert.ok(!("correctAnswer" in kept));
    // Câu hay không phải câu sai: không đếm vào số câu đã làm lại
    assert.equal((await redoCounts(s.user.id)).fixed, 0);
    await prisma.test.update({ where: { id: s.t.id }, data: { showAnswers: false } });
    assert.equal((await practise(s.user.id, SAVED + row.id, { value: "B" })).success, false);
  });
  test("ôn trong sổ: câu tới hẹn thì ghi như làm lại, chưa tới hẹn chỉ chấm, thầy xem thử không ghi", async () => {
    const s = await setup();
    await take(s);
    const read = () => itemOf(s.user.id, s.questions[0].id), { id } = await read();
    const early = new Date(+DUE - 1);
    assert.deepEqual(await practise(s.user.id, id, { value: "B" }, false, early), { success: true, correct: true, right: "B" });
    assert.deepEqual(await practise(null, id, { value: "B" }, false, EVENING), { success: true, correct: true, right: "B" });
    assert.deepEqual([(await read()).doneAt, (await read()).logs.length], [null, 0]);
    assert.equal((await practise(s.user.id, id, { value: "A" }, false, EVENING)).success, true);
    assert.deepEqual([(await read()).doneAt, (await read()).tries, (await read()).logs.length], [null, 1, 1]);
    assert.equal((await practise(s.user.id, id, { value: "B" }, false, nextDue(EVENING))).success, true);
    assert.ok((await read()).doneAt);
    // Ôn lại câu đã xong: đúng thì thôi, sai thì câu mở lại và ba ngày sau hẹn tiếp
    const again = nextDue(EVENING);
    assert.equal((await practise(s.user.id, id, { value: "B" }, false, again)).success, true);
    assert.equal((await read()).logs.length, 2);
    assert.deepEqual(await practise(s.user.id, id, { value: "A" }, false, again), { success: true, correct: false, right: "B" });
    assert.deepEqual([(await read()).doneAt, (await read()).logs.length, +(await read()).dueAt], [null, 3, +nextDue(again)]);
    assert.equal((await practise((await setup()).user.id, id, { value: "B" }, false, EVENING)).success, false);
  });
  test("em chắc rồi: cất thì thôi nhắc, lấy lại thì về đúng trạng thái cũ, em khác không cất hộ được", async () => {
    const s = await setup({ right: [1] });
    await take(s);
    const a = await itemOf(s.user.id, s.questions[0].id), b = await itemOf(s.user.id, s.questions[2].id);
    const row = async (id: string) => { const i = await prisma.redoItem.findUniqueOrThrow({ where: { id } }); return [!!i.putAwayAt, !!i.doneAt, i.selfClosed]; };
    assert.equal(await countRedoDue(s.user.id, EVENING), 2);
    assert.equal((await putAway((await setup()).user.id, a.id, true)).success, false);
    assert.deepEqual(await putAway(s.user.id, a.id, true, EVENING), { success: true });
    assert.deepEqual(await row(a.id), [true, true, true]);
    assert.equal(await countRedoDue(s.user.id, EVENING), 1);
    assert.ok((await getErrorBook(s.user.id)).items.find((i) => i.itemId === a.id)!.putAwayAt);
    assert.deepEqual(await putAway(s.user.id, a.id, false), { success: true });
    assert.deepEqual(await row(a.id), [false, false, false]);
    assert.equal(await countRedoDue(s.user.id, EVENING), 2);
    // Đã làm lại đúng rồi mới cất: lấy lại thì vẫn là đã làm đúng
    await practise(s.user.id, a.id, { value: "B" }, false, EVENING);
    await putAway(s.user.id, a.id, true); await putAway(s.user.id, a.id, false);
    assert.deepEqual(await row(a.id), [false, true, false]);
    // Câu vốn đã gạch nhờ ghi nhầm lẫn: lấy lại vẫn là gạch
    assert.ok((await noteRedo(s.user.id, b.id, { reason: "SO.SLIP" }, EVENING)).success);
    const slip = await row(b.id);
    await putAway(s.user.id, b.id, true); await putAway(s.user.id, b.id, false);
    assert.deepEqual(await row(b.id), slip);
    await saveQuestion(s.user.id, { attemptId: s.attempt.id, questionId: s.questions[1].id, keep: true });
    const kept = (await getErrorBook(s.user.id)).saved[0].itemId;
    assert.deepEqual(await putAway(s.user.id, kept, true), { success: true });
    assert.ok((await getErrorBook(s.user.id)).saved[0].putAwayAt);
  });
  test("câu tương tự: làm đúng thì tính cho câu gốc; nằm trong bài em chưa nộp thì không đưa ra", async () => {
    const s = await setup(), other = await setup();
    await take(s);
    await saveTestHints(s.t.id, [{ number: 1, answer: "B", level: "CB" }]);
    await prisma.questionHint.update({ where: { questionId: s.questions[0].id }, data: { twinId: other.questions[1].id } });
    const it = await itemOf(s.user.id, s.questions[0].id);
    const mine = async () => (await getErrorBook(s.user.id)).items.find((i) => i.itemId === it.id)!;
    assert.deepEqual((await mine()).twin, { type: "SHORT_ANSWER", subs: [] });
    assert.ok(!JSON.stringify(await mine()).includes("0,5"), "không gửi đáp án về máy em");
    const sheet = await questionSheet(s.user.id, it.id, true);
    assert.deepEqual([sheet?.questionId, sheet?.testId], [other.questions[1].id, other.t.id]);
    assert.deepEqual(await practise(s.user.id, it.id, { value: "0.5" }, true, EVENING), { success: true, correct: true, right: "0,5" });
    const done = await itemOf(s.user.id, s.questions[0].id);
    assert.equal(+done.doneAt!, +EVENING);
    assert.deepEqual(done.logs.map((l) => [l.answer?.startsWith("Câu tương tự: "), l.correct]), [[true, true]]);
    // Em đang làm dở chính đề đó: đưa ra là lộ đáp án
    const doing = await fx.attempt(other.t.id, s.user.id, 0, SUBMIT);
    await prisma.studentAttempt.update({ where: { id: doing.id }, data: { completedAt: null } });
    assert.equal((await mine()).twin, null);
    assert.equal(await questionSheet(s.user.id, it.id, true), null);
    assert.equal((await practise(s.user.id, it.id, { value: "0,5" }, true, EVENING)).success, false);
  });
  test("chưa chắc: ba ngày sau quay lại, lượt sau là câu tương tự rồi tới câu gốc; không tính là vẫn sai", async () => {
    const c = await fx.cls(), s = await setup({ right: [1], classId: c.id });
    await take(s);
    const read = () => itemOf(s.user.id, s.questions[0].id), { id } = await read();
    await practise(s.user.id, id, { value: "B" }, false, EVENING);
    assert.equal((await askAgain((await setup()).user.id, id, false, EVENING)).success, false);
    assert.ok((await read()).doneAt, "em khác không mở lại được");
    assert.deepEqual(await askAgain(s.user.id, id, false, EVENING), { success: true });
    assert.deepEqual([(await read()).doneAt, (await read()).unsure, +(await read()).dueAt], [null, true, +nextDue(EVENING)]);
    const r = await getRedoReport(c.id, EVENING), q = r.questions.find((x) => x.questionId === s.questions[0].id)!;
    assert.deepEqual([r.students[0].stillWrong, q.stillWrong, q.done], [0, 0, 1]);
    assert.equal((await getErrorBook(s.user.id)).items.find((i) => i.itemId === id)!.unsure, true);
    await askAgain(s.user.id, id, true, EVENING);
    assert.equal((await read()).unsure, false);
    await practise(s.user.id, id, { value: "A" }, false, nextDue(EVENING));
    assert.equal((await getRedoReport(c.id, nextDue(EVENING))).students[0].stillWrong, 1);
  });
  test("chưa làm được: câu tới hẹn ghi một lần sai, câu hay thì hẹn lại; đáp án vẫn đưa ra", async () => {
    const s = await setup({ right: [1] });
    await take(s);
    const { id } = await itemOf(s.user.id, s.questions[0].id);
    assert.deepEqual(await practise(s.user.id, id, null, false, EVENING), { success: true, correct: false, right: "B" });
    const row = await itemOf(s.user.id, s.questions[0].id);
    assert.deepEqual([row.tries, row.logs[0].answer, +row.dueAt], [1, null, +nextDue(EVENING)]);
    await saveQuestion(s.user.id, { attemptId: s.attempt.id, questionId: s.questions[1].id, keep: true });
    const kept = (await getErrorBook(s.user.id)).saved[0].itemId;
    await practise(s.user.id, kept, null, false, EVENING);
    assert.equal(+(await getErrorBook(s.user.id)).saved[0].dueAt, +nextDue(EVENING));
  });
  test("ghi điều cần nhớ: chỉ đổi lời ghi, em khác không ghi hộ; lời đó hiện lại trước bài cùng chương", async () => {
    const s = await setup();
    await take(s);
    const read = () => itemOf(s.user.id, s.questions[0].id), before = await read();
    assert.equal((await writeNote((await setup()).user.id, before.id, "x")).success, false);
    assert.deepEqual(await writeNote(s.user.id, before.id, "  Xét dấu a trước "), { success: true });
    const after = await read();
    assert.deepEqual([after.note, after.reason, +after.dueAt, after.tries], ["Xét dấu a trước", before.reason, +before.dueAt, 0]);
    await prisma.test.update({ where: { id: s.t.id }, data: { lessonId: (await fx.homeworkLesson()).id } });
    assert.equal((await reminderFor(s.user.id, s.t.id, EVENING))?.note, "Xét dấu a trước");
    assert.deepEqual(await writeNote(s.user.id, before.id, ""), { success: true });
    assert.equal((await read()).note, null);
  });
  test("mục lục: đủ chương đánh số của khoá em học, bỏ chương ẩn và chương phụ chưa có câu", async () => {
    const s = await setup();
    const lesson = await fx.homeworkLesson();
    const { chapterId } = await prisma.lesson.findUniqueOrThrow({ where: { id: lesson.id }, select: { chapterId: true } });
    const { courseId } = await prisma.chapter.update({ where: { id: chapterId }, data: { title: "CHƯƠNG 2: HAI", position: 2 } });
    await prisma.chapter.createMany({ data: [{ title: "CHƯƠNG 3: BA", position: 3, courseId }, { title: "CHƯƠNG 1: MỘT", position: 1, courseId }, { title: "Luyện đề", position: 4, courseId }, { title: "CHƯƠNG 4: ẨN", position: 5, courseId, isHidden: true }] });
    await prisma.test.update({ where: { id: s.t.id }, data: { lessonId: lesson.id } });
    await take(s);
    assert.deepEqual((await getErrorBook(s.user.id)).chapters.map((c) => c.title), ["CHƯƠNG 1: MỘT", "CHƯƠNG 2: HAI", "CHƯƠNG 3: BA"]);
  });
});
