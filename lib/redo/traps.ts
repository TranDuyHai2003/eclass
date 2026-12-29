/**
 * Đáp án bẫy và mức của câu (thầy yêu cầu 29/12/2026): em chọn đáp án sai nào thì đoán được em nhầm ở đâu.
 * Thuần, không DB. Chỉ là phỏng đoán, em vẫn là người xác nhận.
 */
import { checkAnswerMatch } from "@/lib/answer-match";
import { reasonOf } from "./reasons";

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
export interface Guess extends Trap { /** Đáp án sai của em, viết để đọc: "A", "ý c", "1,46" */ picked: string }

export interface HintQuestion { type: string; correctAnswer: string | null; subQuestions: { id: string; correctAnswer: string }[] }
export interface GivenAnswer { value: string | null; /** id ý → trả lời */ subs?: Record<string, string | null> }

/** Đáp án đúng viết gọn, để biết phần bẫy có còn khớp với câu không */
export const answerKey = (q: HintQuestion): string => (q.type === "MULTIPLE_CHOICE_GROUP" ? q.subQuestions.map((s) => s.correctAnswer).join("") : (q.correctAnswer ?? "")).trim().toUpperCase();

const letter = (i: number) => String.fromCharCode(97 + i);
const asTrap = (v: unknown): Trap | null => {
  const t = v as Partial<Trap> | null;
  return t && typeof t.reason === "string" && reasonOf(t.reason) ? { reason: t.reason, why: typeof t.why === "string" ? t.why : "" } : null;
};

/**
 * Em sai câu này thì khớp với bẫy nào. Câu nhiều ý: ý sai đầu tiên có gắn bẫy.
 * Bỏ trống, đáp án lạ, hoặc thầy đã sửa đáp án sau khi gắn → không đoán.
 */
export function guessOf(q: HintQuestion, hint: { answer: string; traps: unknown } | null | undefined, given: GivenAnswer): Guess | null {
  if (!hint || hint.answer !== answerKey(q) || !hint.traps || typeof hint.traps !== "object") return null;
  const traps = hint.traps as Record<string, unknown>;
  if (q.type === "MULTIPLE_CHOICE_GROUP") {
    for (const [i, s] of q.subQuestions.entries()) {
      const v = given.subs?.[s.id]?.trim().toUpperCase();
      const t = v && v !== s.correctAnswer.trim().toUpperCase() ? asTrap(traps[letter(i)]) : null;
      if (t) return { ...t, picked: `ý ${letter(i)}` };
    }
    return null;
  }
  const value = given.value?.trim();
  if (!value || checkAnswerMatch(value, q.correctAnswer, q.type)) return null;
  const hit = Object.keys(traps).find((k) => checkAnswerMatch(value, k, q.type));
  const t = hit === undefined ? null : asTrap(traps[hit]);
  return t && { ...t, picked: hit! };
}

export const WHY_MAX = 160;
export const pickedText = (type: string, g: Pick<Guess, "picked">): string => (type === "MULTIPLE_CHOICE_GROUP" ? `Em sai ${g.picked}` : type === "SHORT_ANSWER" ? `Em ghi ${g.picked}` : `Em chọn ${g.picked === "T" ? "Đúng" : g.picked === "F" ? "Sai" : g.picked}`);

/** Kiểm một câu trong bảng bẫy gửi lên. Trả về lỗi để người soạn sửa, hoặc dữ liệu sạch */
export function parseHint(q: HintQuestion, raw: { answer?: unknown; level?: unknown; traps?: unknown }): { error: string } | { level: Level; answer: string; traps: TrapMap } {
  const answer = answerKey(q);
  // Bắt ghi lại đáp án đúng: lệch một câu là biết ngay, không gắn nhầm bẫy của câu bên cạnh
  if (typeof raw.answer !== "string" || raw.answer.trim().toUpperCase() !== answer) return { error: `đáp án đúng trên web là "${answer}", bảng gửi lên ghi "${String(raw.answer ?? "")}"` };
  if (raw.level !== undefined && raw.level !== "" && !asLevel(raw.level)) return { error: `mức phải là một trong ${LEVELS.join(", ")}` };
  const traps: TrapMap = {};
  const list = raw.traps ?? {};
  if (typeof list !== "object" || Array.isArray(list)) return { error: "traps phải là một bảng: đáp án sai → lỗi" };
  for (const [k0, v] of Object.entries(list as Record<string, unknown>)) {
    const k = k0.trim();
    const t = v as { reason?: unknown; why?: unknown } | null;
    if (!t || typeof t.reason !== "string" || !reasonOf(t.reason) || reasonOf(t.reason)!.needNote || t.reason === "CHUA.UNSURE") return { error: `${k}: mã lỗi "${String(t?.reason ?? "")}" không có trong danh mục` };
    if (typeof t.why !== "string" || !t.why.trim() || t.why.trim().length > WHY_MAX) return { error: `${k}: cần câu giải thích, tối đa ${WHY_MAX} chữ` };
    if (q.type === "MULTIPLE_CHOICE_GROUP" ? !q.subQuestions.some((_, i) => letter(i) === k) : q.type === "SHORT_ANSWER" ? !k : !(q.type === "TRUE_FALSE" ? ["T", "F"] : ["A", "B", "C", "D"]).includes(k)) return { error: `"${k}" không phải là một đáp án của câu này` };
    if (q.type !== "MULTIPLE_CHOICE_GROUP" && checkAnswerMatch(k, q.correctAnswer, q.type)) return { error: `"${k}" là đáp án đúng, không phải bẫy` };
    traps[k] = { reason: t.reason, why: t.why.trim() };
  }
  return { level: asLevel(raw.level), answer, traps };
}
