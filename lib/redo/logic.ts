/** Phần tính toán thuần của "làm lại câu sai" (không DB). */
import { addDays, startOfVnDay, vnDay } from "@/shared/vn-date";
import { checkAnswerMatch, checkSubQuestionCorrect, shortAnswerOptions } from "@/lib/answer-match";
import { REDO_DAYS, REDO_TYPES } from "./config";

/** 0:00 giờ Việt Nam của ngày thứ ba kể từ hôm nay: nộp tối thứ Hai thì cả ngày thứ Năm đều làm lại được */
export const nextDue = (now: Date): Date => startOfVnDay(addDays(vnDay(now), REDO_DAYS));

export interface GradableQuestion {
  type: string;
  points: number;
  correctAnswer: string | null;
  subQuestions: { id: string; type: string; correctAnswer: string }[];
}

/** Câu máy chấm được, có tính điểm và đã có đáp án */
export function canRedo(q: GradableQuestion): boolean {
  if (!(REDO_TYPES as readonly string[]).includes(q.type) || q.points <= 0) return false;
  return q.type === "MULTIPLE_CHOICE_GROUP" ? q.subQuestions.length > 0 : !!q.correctAnswer?.trim();
}

export interface RedoAnswer {
  value?: string;
  /** Câu nhiều ý: id ý → trả lời */
  subs?: Record<string, string>;
}

const text = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 200) : "");

/** Đã trả lời đủ chưa (câu nhiều ý phải trả lời hết các ý) */
export function isComplete(q: Pick<GradableQuestion, "type"> & { subQuestions: { id: string }[] }, a: RedoAnswer): boolean {
  if (q.type === "MULTIPLE_CHOICE_GROUP") return q.subQuestions.length > 0 && q.subQuestions.every((s) => !!text(a.subs?.[s.id]));
  return !!text(a.value);
}

/** Chấm đúng luật lúc nộp bài; câu nhiều ý phải đúng hết các ý mới được gạch */
export function gradeRedo(q: GradableQuestion, a: RedoAnswer): boolean {
  if (!isComplete(q, a)) return false;
  if (q.type === "MULTIPLE_CHOICE_GROUP") return q.subQuestions.every((s) => checkSubQuestionCorrect(text(a.subs?.[s.id]), s.correctAnswer, s.type));
  return checkAnswerMatch(text(a.value), q.correctAnswer, q.type);
}

/**
 * Tên câu cho người đọc. Phiếu có khi đánh số lại theo phần, có khi đánh liền cả đề → ghi cả hai cách khi chúng khác nhau.
 * `n` = thứ tự trong phần, `order` = thứ tự trong cả đề (đều từ 1)
 */
export const questionLabel = (sectionName: string, n: number, order: number, sectionCount: number): string =>
  sectionCount <= 1 ? `Câu ${n}` : n === order ? `${sectionName}, câu ${n}` : `${sectionName}, câu ${n} (câu ${order} của đề)`;

/** Số điểm (thang 10, tính như lúc nộp bài) mất ở những câu em ghi là nhầm lẫn */
export function carelessLost(qs: { points: number; awarded: number; careless: boolean }[]): number {
  const max = qs.reduce((s, q) => s + q.points, 0);
  return max > 0 ? (qs.reduce((s, q) => (q.careless ? s + Math.max(0, q.points - q.awarded) : s), 0) / max) * 10 : 0;
}

/** Đáp án đúng viết cho em đọc: "D", "0,5", "a) Đúng, b) Sai" */
export function rightText(q: Pick<GradableQuestion, "type" | "correctAnswer" | "subQuestions">): string {
  const word = (v: string) => (/^(t|true|đ|đúng)$/i.test(v.trim()) ? "Đúng" : /^(f|false|s|sai)$/i.test(v.trim()) ? "Sai" : v.trim());
  if (q.type === "MULTIPLE_CHOICE_GROUP") return q.subQuestions.map((s, i) => `${String.fromCharCode(97 + i)}) ${word(s.correctAnswer)}`).join(", ");
  const right = q.correctAnswer?.trim() ?? "";
  return q.type === "TRUE_FALSE" ? word(right) : q.type === "SHORT_ANSWER" ? shortAnswerOptions(right)[0] ?? right : right;
}

/** Dạng chữ để lưu nhật ký */
export function answerText(q: { type: string; subQuestions: { id: string }[] }, a: RedoAnswer): string {
  return q.type === "MULTIPLE_CHOICE_GROUP" ? q.subQuestions.map((s) => text(a.subs?.[s.id])).join(",") : text(a.value);
}
