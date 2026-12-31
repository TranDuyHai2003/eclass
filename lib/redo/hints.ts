/** Đọc, ghi bảng bẫy và mức của câu (lib/redo/traps.ts). Chỉ gọi cho câu em được xem đáp án (`visible` ở book.ts). */
import { prisma } from "@/lib/prisma";
import type { Tx } from "@/lib/points/engine";
import { canRedo } from "./logic";
import { asLevel, answerKey, askedKey, guessOf, isRetired, parseHint, readReply, sameAnswer, type Guess, type HintQuestion, type Level, type Tally } from "./traps";

/** Đủ để chấm một câu */
export const twinSelect = { id: true, type: true, points: true, correctAnswer: true, subQuestions: { orderBy: { position: "asc" }, select: { id: true, type: true, correctAnswer: true } } } as const;
export const hintQuestion = { type: true, correctAnswer: true, subQuestions: { orderBy: { position: "asc" }, select: { id: true, correctAnswer: true } } } as const;

/** Câu phải làm lại: mọi câu trừ câu nâng cao. Câu nâng cao em muốn thì làm, không đếm, không nhắc (thầy dặn 29/12/2026) */
export const required = { question: { OR: [{ hint: null }, { hint: { level: { not: "NC" } } }] } };
export const optional = { question: { hint: { level: "NC" } } };

export interface Clue { level: Level; guess: Guess | null }
export const NO_CLUE: Clue = { level: "", guess: null };
interface Row { attemptId: string; questionId: string }
const keyOf = (r: Row) => `${r.attemptId} ${r.questionId}`;
const trapKey = (questionId: string, asked: string) => `${questionId} ${asked}`;

/** Bẫy và mức của các câu, kèm các em đã trả lời từng gợi ý thế nào. Chỉ đếm em thật sự bấm trả lời; bẫy sửa lại thì đếm từ đầu */
async function readTraps(questionIds: string[]) {
  const hints = questionIds.length ? await prisma.questionHint.findMany({ where: { questionId: { in: questionIds } }, select: { questionId: true, level: true, answer: true, traps: true, question: { select: hintQuestion } } }) : [];
  const byQuestion = new Map(hints.map((h) => [h.questionId, h]));
  const replies = hints.length ? await prisma.redoItem.groupBy({ by: ["questionId", "asked"], where: { questionId: { in: [...byQuestion.keys()] }, asked: { not: null }, user: { role: "STUDENT", isDemo: false } }, _count: { _all: true } }) : [];
  const tally = new Map<string, Tally>();
  for (const r of replies) {
    const v = readReply(r.asked);
    if (!v || v.verdict === "unsure") continue;
    const k = trapKey(r.questionId, v.asked), t = tally.get(k) ?? { yes: 0, no: 0 };
    t[v.verdict] += r._count._all;
    tally.set(k, t);
  }
  const live = (questionId: string, g: Guess | null) => (g && isRetired(tally.get(trapKey(questionId, askedKey(g)))) ? null : g);
  return { byQuestion, tally, live };
}

/** Mức của câu và lỗi gợi ý theo đáp án em chọn lúc nộp bài. Bẫy bị nhiều em bác thì không gợi ý nữa */
export const cluesFor = async (rows: Row[]): Promise<(r: Row) => Clue> => (await readClues(rows)).clue;

/** `trapped`: em có chọn trúng một đáp án bẫy không, kể cả bẫy web đã thôi hỏi. Chỉ dùng để đếm cho thầy, không gửi về máy em */
export async function readClues(rows: Row[]): Promise<{ clue: (r: Row) => Clue; trapped: (r: Row) => boolean }> {
  const { byQuestion, live } = await readTraps([...new Set(rows.map((r) => r.questionId))]);
  const answers = byQuestion.size ? await prisma.studentAnswer.findMany({
    where: { attemptId: { in: [...new Set(rows.map((r) => r.attemptId))] }, questionId: { in: [...byQuestion.keys()] }, isCorrect: { not: true } },
    select: { attemptId: true, questionId: true, answerProvided: true },
  }) : [];
  const given = new Map(answers.map((a) => [keyOf(a), a.answerProvided]));
  const match = (r: Row) => { const h = byQuestion.get(r.questionId); return h ? guessOf(h.question, h, given.get(keyOf(r))) : null; };
  return {
    clue: (r) => { const h = byQuestion.get(r.questionId); return h ? { level: asLevel(h.level), guess: live(r.questionId, match(r)) } : NO_CLUE; },
    trapped: (r) => !!match(r),
  };
}

/** Lỗi gợi ý cho một đáp án em vừa làm lại */
export async function guessNow(questionId: string, value: string | null): Promise<Guess | null> {
  const { byQuestion, live } = await readTraps([questionId]);
  const h = byQuestion.get(questionId);
  return h ? live(questionId, guessOf(h.question, h, value)) : null;
}

/**
 * Lưu lại ma trận mà quá nửa số đáp án (ít nhất hai) khác hẳn lúc gắn bẫy → đây là đề khác: bỏ hết mức và bẫy cũ, kẻo câu tình cờ trùng đáp án lại dính bẫy của đề trước.
 * Thầy chỉ thay file cho rõ hơn, viết lại "0,5" thành "0.5", hoặc sửa vài đáp án, thì giữ nguyên (bẫy của riêng câu bị sửa tự hết tác dụng).
 */
export async function dropHintsOfOldPaper(db: Tx, testId: string) {
  const where = { question: { section: { testId } } };
  const hints: { answer: string; question: HintQuestion }[] = await db.questionHint.findMany({ where, select: { answer: true, question: { select: hintQuestion } } });
  const off = hints.filter((h) => !sameAnswer(h.question, h.answer)).length;
  if (off >= 2 && off * 2 > hints.length) await db.questionHint.deleteMany({ where });
}

const questionsOf = async (testId: string) =>
  (await prisma.testSection.findMany({ where: { testId }, orderBy: { position: "asc" }, select: { questions: { orderBy: { position: "asc" }, select: { id: true, ...hintQuestion, hint: { select: { level: true, answer: true, traps: true, twinId: true } } } } } })).flatMap((s) => s.questions);

/** Bảng bẫy đang lưu, câu đánh số liền cả đề */
export async function getTestHints(testId: string) {
  const qs = await questionsOf(testId);
  const { tally } = await readTraps(qs.map((q) => q.id));
  const replies = (id: string, traps: unknown) => Object.fromEntries(Object.entries((traps ?? {}) as Record<string, { reason: string }>).flatMap(([picked, v]) => {
    const n = tally.get(trapKey(id, askedKey({ picked, reason: v.reason })));
    return n ? [[picked, { ...n, hidden: isRetired(n) }]] : [];
  }));
  return qs.map((q, i) => ({ number: i + 1, type: q.type, answer: answerKey(q), level: q.hint?.level ?? "", twin: q.hint?.twinId ?? null, traps: q.hint?.traps ?? {}, /** các em trả lời gợi ý */ replies: replies(q.id, q.hint?.traps), ...(q.hint && !sameAnswer(q, q.hint.answer) ? { stale: true } : {}) }));
}

/** Ghi bảng bẫy: sai một câu là không ghi câu nào. Câu không gửi thì giữ nguyên */
export async function saveTestHints(testId: string, rows: unknown): Promise<{ errors: string[] } | { count: number; traps: number }> {
  if (!Array.isArray(rows) || rows.length === 0) return { errors: ['"questions" phải là danh sách ít nhất một câu.'] };
  const qs = await questionsOf(testId);
  const errors: string[] = [];
  const data = new Map<string, Exclude<ReturnType<typeof parseHint>, { error: string }> & { twinId?: string | null }>();
  for (const r of rows as ({ number?: unknown; answer?: unknown; level?: unknown; traps?: unknown; twin?: unknown } | null)[]) {
    const n = Number(r?.number);
    const q = Number.isInteger(n) ? qs[n - 1] : undefined;
    if (!q || data.has(q.id)) { errors.push(`Câu ${String(r?.number)}: ${q ? "gửi hai lần" : `đề chỉ có ${qs.length} câu`}.`); continue; }
    const p = parseHint(q, r!);
    if ("error" in p) { errors.push(`Câu ${n}: ${p.error}.`); continue; }
    // `twin`: mã câu tương tự; null = gỡ; không gửi = giữ nguyên
    if (r!.twin === undefined) { data.set(q.id, p); continue; }
    const twin = typeof r!.twin === "string" ? await prisma.question.findUnique({ where: { id: r!.twin }, select: twinSelect }) : null;
    if (r!.twin !== null && (!twin || r!.twin === q.id || !canRedo(twin))) errors.push(`Câu ${n}: câu tương tự không có trên web, trùng chính câu này, hoặc máy không chấm được.`);
    else data.set(q.id, { ...p, twinId: twin?.id ?? null });
  }
  if (errors.length) return { errors };
  await prisma.$transaction([...data].map(([questionId, d]) => {
    const v = { level: d.level, answer: d.answer, traps: { ...d.traps } as Record<string, { reason: string; why: string }>, ...(d.twinId !== undefined ? { twinId: d.twinId } : {}) };
    return prisma.questionHint.upsert({ where: { questionId }, create: { questionId, ...v }, update: v });
  }));
  return { count: data.size, traps: [...data.values()].reduce((s, d) => s + Object.keys(d.traps).length, 0) };
}
