/** Trang đầu sổ nói gì với riêng em hôm nay. Chỉ dùng điều em đã ghi hoặc đã làm, không đoán */
import type { BookItem } from "./book";
import { isSolved } from "./notebook";
import { UNSURE, reasonOf } from "./reasons";
import { isOptional, levelRank } from "./traps";

export interface Today {
  /** Đúng một câu nên thử hôm nay */
  item: BookItem | null;
  why: string;
  /** Chưa có câu nào tới ngày thì hẹn ngày gần nhất */
  nextDueAt: Date | null;
}

const at = (d: Date | string) => new Date(d).getTime();

export function todayFor(items: readonly BookItem[], now: Date): Today {
  const open = items.filter((i) => i.state === "open" && !isOptional(i.level));
  const due = open.filter((i) => at(i.dueAt) <= +now).sort((a, b) => levelRank(a.level) - levelRank(b.level) || at(a.dueAt) - at(b.dueAt));
  const item = due[0] ?? null;
  const next = open.map((i) => at(i.dueAt)).filter((t) => t > +now).sort((a, b) => a - b)[0];
  return { item, why: item ? whyNow(item) : "", nextDueAt: next ? new Date(next) : null };
}

function whyNow(i: BookItem): string {
  if (i.note) return `Em từng nhắn mình: “${i.note}”`;
  const r = i.reason && i.reason !== UNSURE ? reasonOf(i.reason) : null;
  if (r?.fix) return `Em đã ghi: ${r.label}. ${r.fix}`;
  if (i.level === "CB") return "Câu cơ bản, làm lại được là chắc điểm.";
  if (i.level === "TB") return "Câu vừa sức, chỉ cần vài phút.";
  return "Che lời giải, thử tự làm từ đầu.";
}

/** Một câu ghi nhận việc em đã làm được trong bảy ngày qua; chưa có thì để trống, không chê */
export function weekNote(items: readonly BookItem[], now: Date, compact = false): string {
  const n = items.filter((i) => isSolved(i) && i.doneAt && at(i.doneAt) <= +now && +now - at(i.doneAt) < 7 * 86400_000).length;
  if (!n) return "";
  return compact ? `7 ngày qua đúng ${n} câu` : `Bảy ngày qua em làm lại đúng ${n} câu.`;
}
