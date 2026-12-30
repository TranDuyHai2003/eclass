import type { BookItem } from "./book";
import { QUICK_REASONS, UNSURE, reasonOf } from "./reasons";

export const QUICK_COLORS: Record<string, string> = {
  "SO.SLIP": "#ba5609", "SO.BASIC": "#175ac7", "SO.HIGH": "#7949b5", "SO.NEW": "#087764",
};

export function category(code: string | null) {
  if (QUICK_REASONS.some((r) => r.code === code)) return code!;
  if (reasonOf(code)?.group.careless) return "SO.SLIP";
  return "other";
}

/** Mỗi câu thuộc đúng một nhóm trong chương. Câu em tự lưu và câu chưa ghi lý do đứng riêng */
export const kindOf = (i: Pick<BookItem, "saved" | "reason">) => (i.saved ? "saved" : !i.reason || i.reason === UNSURE ? "none" : category(i.reason));

export function chapterIndex(items: readonly BookItem[]) {
  const chapters = new Map<string, BookItem[]>();
  for (const item of items) {
    const rows = chapters.get(item.chapterId) ?? [];
    rows.push(item);
    chapters.set(item.chapterId, rows);
  }
  return [...chapters].map(([id, rows]) => {
    rows.sort((a, b) => +new Date(b.wrongAt) - +new Date(a.wrongAt));
    const counts = new Map<string, number>();
    for (const i of rows) {
      const key = kindOf(i);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return { id, rows, counts, title: rows[0].chapterTitle, course: rows[0].courseTitle,
      done: rows.filter((i) => i.state === "done").length };
  }).sort((a, b) => +new Date(b.rows[0].wrongAt) - +new Date(a.rows[0].wrongAt));
}

/** Fold Vietnamese diacritics for local lookup. Never index suggested answers or drafts. */
export const foldSearch = (s: string) => s.toLowerCase().normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/\s+/g, " ").trim();

export function searchBook(rows: BookItem[], query: string) {
  const term = foldSearch(query);
  if (!term) return rows;
  const numbered = /^cau \d+$/.test(term);
  return rows.filter((i) => {
    if (numbered) return foldSearch(i.label).split(/[^a-z0-9]+/).some((word, index, all) =>
      word === "cau" && all[index + 1] === term.slice(4));
    return [i.courseTitle, i.chapterTitle, i.testTitle, i.label, i.note, reasonOf(i.reason)?.label]
      .some((field) => field && foldSearch(field).includes(term));
  });
}
