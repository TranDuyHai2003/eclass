/**
 * Đáp án bẫy và mức của câu (thầy yêu cầu 29/12/2026): em chọn đáp án sai nào thì đoán được em nhầm ở đâu.
 * Thuần, không DB. Chỉ là phỏng đoán, em vẫn là người xác nhận.
 */
import { checkAnswerMatch, shortAnswerOptions } from "@/lib/answer-match";
import { reasonOf, UNSURE } from "./reasons";

/** Nhãn mức như trong phiếu của thầy */
export const LEVELS = ["CB", "TB", "TB+", "NC"] as const;
export type Level = (typeof LEVELS)[number] | "";
export const LEVEL_NAME: Record<Level, string> = { CB: "Cơ bản", TB: "Trung bình", "TB+": "Khá", NC: "Nâng cao", "": "" };
export const asLevel = (v: unknown): Level => ((LEVELS as readonly unknown[]).includes(v) ? (v as Level) : "");

/** Câu dễ, trung bình mà sai thì sửa trước; câu nâng cao thì tuỳ em, không đòi, không nhắc */
export const isUrgent = (l: Level) => l === "CB" || l === "TB";
export const isOptional = (l: Level) => l === "NC";
/** Số nhỏ làm trước; câu chưa gắn mức xếp cùng câu khá */
export const levelRank = (l: Level) => (l === "CB" ? 0 : l === "TB" ? 1 : l === "NC" ? 3 : 2);

export interface Trap { reason: string; why: string }
export type TrapMap = Record<string, Trap>;
export interface Guess extends Trap { /** Đáp án sai của em: "A", "1,46" */ picked: string }

export interface HintQuestion { type: string; correctAnswer: string | null; subQuestions: { id: string; correctAnswer: string }[] }

/** Đáp án đúng viết gọn, để biết phần bẫy có còn khớp với câu không */
export const answerKey = (q: HintQuestion): string => (q.type === "MULTIPLE_CHOICE_GROUP" ? q.subQuestions.map((s) => s.correctAnswer).join("") : (q.correctAnswer ?? "")).trim().toUpperCase();

/** Đáp án lúc gắn bẫy có còn là đáp án của câu không. Trả lời ngắn so theo giá trị: đổi "0,5" thành "0.5" thì vẫn là câu cũ */
export function sameAnswer(q: HintQuestion, saved: string): boolean {
  const now = answerKey(q);
  if (saved === now) return true;
  if (q.type !== "SHORT_ANSWER" || !saved || !now) return false;
  const a = shortAnswerOptions(saved), b = shortAnswerOptions(now);
  return a.every((x) => checkAnswerMatch(x, now, q.type)) && b.every((x) => checkAnswerMatch(x, saved, q.type));
}

/** Câu đúng sai chỉ có hai lựa chọn, em bấm bừa cũng trúng một nửa: không đoán lý do */
export const canGuess = (type: string) => type === "MULTIPLE_CHOICE" || type === "SHORT_ANSWER";
const asTrap = (v: unknown): Trap | null => {
  const t = v as Partial<Trap> | null;
  return t && typeof t.reason === "string" && reasonOf(t.reason) ? { reason: t.reason, why: typeof t.why === "string" ? t.why : "" } : null;
};

/**
 * Em sai câu này thì khớp với bẫy nào. Câu đúng sai, bỏ trống, đáp án lạ, hoặc thầy đã sửa đáp án sau khi gắn → không đoán.
 */
export function guessOf(q: HintQuestion, hint: { answer: string; traps: unknown } | null | undefined, given: string | null | undefined): Guess | null {
  if (!hint || !canGuess(q.type) || !sameAnswer(q, hint.answer) || !hint.traps || typeof hint.traps !== "object") return null;
  const traps = hint.traps as Record<string, unknown>;
  const value = given?.trim();
  if (!value || checkAnswerMatch(value, q.correctAnswer, q.type)) return null;
  const hit = Object.keys(traps).find((k) => checkAnswerMatch(value, k, q.type));
  const t = hit === undefined ? null : asTrap(traps[hit]);
  return t && { ...t, picked: hit! };
}

export const WHY_MAX = 160;
export const pickedText = (type: string, picked: string): string => (type === "SHORT_ANSWER" ? `Em ghi ${picked}` : `Em chọn ${type !== "TRUE_FALSE" ? picked : picked.toUpperCase() === "T" ? "Đúng" : "Sai"}`);

/** Gợi ý em đang trả lời. Đổi mã lỗi của bẫy là thành gợi ý khác */
export const askedKey = (g: { picked: string; reason: string }) => `${g.picked} ${g.reason}`;
export type Verdict = "yes" | "no" | "unsure";
/** Câu trả lời của em, lưu ở `RedoItem.asked`: "yes C TINH.MOVE". Chốt ngay lúc em bấm, để sau này em sửa ghi chú không làm đổi */
export const replyTo = (asked: string, reason: string) => `${reason === UNSURE ? "unsure" : asked.endsWith(` ${reason}`) ? "yes" : "no"} ${asked}`;
/** null = em tự ghi, không qua gợi ý */
export function readReply(saved: string | null): { verdict: Verdict; asked: string } | null {
  const m = /^(yes|no|unsure) (.+)$/.exec(saved ?? "");
  return m && { verdict: m[1] as Verdict, asked: m[2] };
}
/** Em đã nhận "đúng chỗ này" rồi sửa ghi chú sang lỗi khác thì là em rút lại. Chiều ngược lại không tính, kẻo bẫy đã ẩn tự hiện ra */
export function replyAfterEdit(saved: string | null, reason: string): string | null {
  const r = readReply(saved);
  return r?.verdict === "yes" ? replyTo(r.asked, reason) : saved;
}

/** Các em trả lời gợi ý của một bẫy: đúng chỗ này, hay sai chỗ khác. "Em không nhớ" thì không tính */
export interface Tally { yes: number; no: number }
/** Từ ba em bác và số bác không ít hơn số nhận → thôi không gợi ý bẫy này nữa */
export const isRetired = (t: Tally | undefined) => !!t && t.no >= 3 && t.no >= t.yes;

/** Kiểm một câu trong bảng bẫy gửi lên. Trả về lỗi để người soạn sửa, hoặc dữ liệu sạch */
export function parseHint(q: HintQuestion, raw: { answer?: unknown; level?: unknown; traps?: unknown }): { error: string } | { level: Level; answer: string; traps: TrapMap } {
  const answer = answerKey(q);
  // Bắt ghi lại đáp án đúng: lệch một câu là biết ngay, không gắn nhầm bẫy của câu bên cạnh
  if (typeof raw.answer !== "string" || raw.answer.trim().toUpperCase() !== answer) return { error: `đáp án đúng trên web là "${answer}", bảng gửi lên ghi "${String(raw.answer ?? "")}"` };
  if (raw.level !== undefined && raw.level !== "" && !asLevel(raw.level)) return { error: `mức phải là một trong ${LEVELS.join(", ")}` };
  const traps: TrapMap = {};
  const list = raw.traps ?? {};
  if (typeof list !== "object" || Array.isArray(list)) return { error: "traps phải là một bảng: đáp án sai → lỗi" };
  if (Object.keys(list).length && !canGuess(q.type)) return { error: "câu đúng sai chỉ có hai lựa chọn, không gắn đáp án bẫy" };
  for (const [k0, v] of Object.entries(list as Record<string, unknown>)) {
    const k = k0.trim();
    const t = v as { reason?: unknown; why?: unknown } | null;
    if (!t || typeof t.reason !== "string" || !reasonOf(t.reason) || reasonOf(t.reason)!.needNote || t.reason === "CHUA.UNSURE") return { error: `${k}: mã lỗi "${String(t?.reason ?? "")}" không có trong danh mục` };
    if (typeof t.why !== "string" || !t.why.trim() || t.why.trim().length > WHY_MAX) return { error: `${k}: cần câu giải thích, tối đa ${WHY_MAX} chữ` };
    if (q.type === "SHORT_ANSWER" ? shortAnswerOptions(k).length !== 1 || shortAnswerOptions(k)[0] !== k || /^\/|\/$/.test(k) : !["A", "B", "C", "D"].includes(k)) return { error: `"${k}" không phải là một đáp án của câu này` };
    if (checkAnswerMatch(k, q.correctAnswer, q.type)) return { error: `"${k}" là đáp án đúng, không phải bẫy` };
    const twin = Object.keys(traps).find((x) => checkAnswerMatch(k, x, q.type));
    if (twin) return { error: `"${k}" và "${twin}" là một đáp án, chỉ gắn một lần` };
    traps[k] = { reason: t.reason, why: t.why.trim() };
  }
  return { level: asLevel(raw.level), answer, traps };
}
