/** Đọc, ghi bảng bẫy và mức của câu (lib/redo/traps.ts). Chỉ gọi cho câu em được xem đáp án (`visible` ở book.ts). */
import { prisma } from "@/lib/prisma";
import { asLevel, answerKey, guessOf, parseHint, type Guess, type Level } from "./traps";

export const hintQuestion = { type: true, correctAnswer: true, subQuestions: { orderBy: { position: "asc" }, select: { id: true, correctAnswer: true } } } as const;

/** Câu phải làm lại: mọi câu trừ câu nâng cao. Câu nâng cao em muốn thì làm, không đếm, không nhắc (thầy dặn 29/12/2026) */
export const required = { question: { OR: [{ hint: null }, { hint: { level: { not: "NC" } } }] } };
export const optional = { question: { hint: { level: "NC" } } };

export interface Clue { level: Level; guess: Guess | null }
export const NO_CLUE: Clue = { level: "", guess: null };

/** Mức của câu và lỗi đoán theo đáp án em chọn lúc nộp bài. Khoá: `${id lượt} ${id câu}` */
export async function cluesFor(rows: { attemptId: string; questionId: string }[]): Promise<(r: { attemptId: string; questionId: string }) => Clue> {
  const key = (r: { attemptId: string; questionId: string }) => `${r.attemptId} ${r.questionId}`;
  const hints = rows.length ? await prisma.questionHint.findMany({ where: { questionId: { in: [...new Set(rows.map((r) => r.questionId))] } }, select: { questionId: true, level: true, answer: true, traps: true, question: { select: hintQuestion } } }) : [];
  if (!hints.length) return () => NO_CLUE;
  const answers = await prisma.studentAnswer.findMany({
    where: { attemptId: { in: [...new Set(rows.map((r) => r.attemptId))] }, questionId: { in: hints.map((h) => h.questionId) }, isCorrect: { not: true } },
    select: { attemptId: true, questionId: true, answerProvided: true, subAnswers: { select: { subQuestionId: true, answerProvided: true } } },
  });
  const byQuestion = new Map(hints.map((h) => [h.questionId, h]));
  const guess = new Map<string, Guess | null>(answers.map((a) => {
    const h = byQuestion.get(a.questionId)!;
    return [key(a), guessOf(h.question, h, { value: a.answerProvided, subs: Object.fromEntries(a.subAnswers.map((s) => [s.subQuestionId, s.answerProvided])) })];
  }));
  return (r) => {
    const h = byQuestion.get(r.questionId);
    return h ? { level: asLevel(h.level), guess: guess.get(key(r)) ?? null } : NO_CLUE;
  };
}

const questionsOf = async (testId: string) =>
  (await prisma.testSection.findMany({ where: { testId }, orderBy: { position: "asc" }, select: { questions: { orderBy: { position: "asc" }, select: { id: true, ...hintQuestion, hint: { select: { level: true, answer: true, traps: true } } } } } })).flatMap((s) => s.questions);

/** Bảng bẫy đang lưu, câu đánh số liền cả đề */
export async function getTestHints(testId: string) {
  return (await questionsOf(testId)).map((q, i) => ({ number: i + 1, type: q.type, answer: answerKey(q), level: q.hint?.level ?? "", traps: q.hint?.traps ?? {}, ...(q.hint && q.hint.answer !== answerKey(q) ? { stale: true } : {}) }));
}

/** Ghi bảng bẫy: sai một câu là không ghi câu nào. Câu không gửi thì giữ nguyên */
export async function saveTestHints(testId: string, rows: unknown): Promise<{ errors: string[] } | { count: number; traps: number }> {
  if (!Array.isArray(rows) || rows.length === 0) return { errors: ['"questions" phải là danh sách ít nhất một câu.'] };
  const qs = await questionsOf(testId);
  const errors: string[] = [];
  const data = new Map<string, Exclude<ReturnType<typeof parseHint>, { error: string }>>();
  for (const r of rows as ({ number?: unknown; answer?: unknown; level?: unknown; traps?: unknown } | null)[]) {
    const n = Number(r?.number);
    const q = Number.isInteger(n) ? qs[n - 1] : undefined;
    if (!q || data.has(q.id)) { errors.push(`Câu ${String(r?.number)}: ${q ? "gửi hai lần" : `đề chỉ có ${qs.length} câu`}.`); continue; }
    const p = parseHint(q, r!);
    if ("error" in p) errors.push(`Câu ${n}: ${p.error}.`);
    else data.set(q.id, p);
  }
  if (errors.length) return { errors };
  await prisma.$transaction([...data].map(([questionId, d]) => {
    const v = { level: d.level, answer: d.answer, traps: { ...d.traps } as Record<string, { reason: string; why: string }> };
    return prisma.questionHint.upsert({ where: { questionId }, create: { questionId, ...v }, update: v });
  }));
  return { count: data.size, traps: [...data.values()].reduce((s, d) => s + Object.keys(d.traps).length, 0) };
}
