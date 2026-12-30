import type { BookChapter, BookItem } from "./book";
import { QUICK_REASONS, UNSURE, reasonOf } from "./reasons";
import { isOptional, type Level } from "./traps";

export const QUICK_COLORS: Record<string, string> = {
  "SO.SLIP": "#ba5609", "SO.BASIC": "#175ac7", "SO.HIGH": "#7949b5", "SO.NEW": "#087764",
};

/**
 * Lỗi cụ thể em đã nhận cũng xếp vào một trong bốn lý do của thầy, để em chỉ phải nhìn bốn ô.
 * Mức điểm lấy từ mức của câu hỏi, không suy từ điểm của em. Chỉ lỗi hết giờ và lỗi lạ mới nằm ngoài.
 */
export function category(code: string | null, level: Level = "") {
  if (QUICK_REASONS.some((r) => r.code === code)) return code!;
  const group = reasonOf(code)?.group;
  if (!group || code === UNSURE || group.code === "GIO") return "other";
  if (group.careless) return "SO.SLIP";
  if (code === "CACH.START") return "SO.NEW";
  return isOptional(level) ? "SO.HIGH" : "SO.BASIC";
}

/** Câu còn phải làm lại lên đầu, câu xong xuống cuối; cùng loại thì câu mới sai lên trước */
const RANK = { open: 0, saved: 1, noted: 3, done: 4 } as const;
export const isSolved = (i: BookItem) => i.state === "done" || !!(i.saved && i.doneAt);
const rank = (i: BookItem) => (i.state === "open" && isOptional(i.level) ? 2 : isSolved(i) ? 4 : RANK[i.state]);
export const byNeed = (a: BookItem, b: BookItem) => rank(a) - rank(b) || +new Date(b.wrongAt) - +new Date(a.wrongAt);

/** Mỗi câu thuộc đúng một nhóm trong chương. Câu em tự lưu và câu chưa ghi lý do đứng riêng */
export const kindOf = (i: Pick<BookItem, "saved" | "reason"> & { level?: Level }) => (i.saved ? "saved" : !i.reason || i.reason === UNSURE ? "none" : category(i.reason, i.level));

/** Các ngăn trong một chương, đúng thứ tự thầy chốt 30/12/2026. "Quên cách làm" gộp hai mức điểm, mở ra mới tách */
export const SHELVES = [
  { key: "none", label: "Chưa ghi lý do", color: "#5a6b86" },
  { key: "SO.SLIP", label: "Nhầm lẫn", color: QUICK_COLORS["SO.SLIP"] },
  { key: "forget", label: "Quên cách làm", color: QUICK_COLORS["SO.BASIC"] },
  { key: "SO.NEW", label: "Chưa biết làm", color: QUICK_COLORS["SO.NEW"] },
  { key: "other", label: "Lỗi khác", color: "#6b5b4a" },
  { key: "saved", label: "Câu hay cần tự làm lại", color: "#a86a00" },
] as const;
export type ShelfKey = (typeof SHELVES)[number]["key"];
export const shelfOf = (i: Parameters<typeof kindOf>[0]): ShelfKey => {
  const k = kindOf(i);
  return k === "SO.BASIC" || k === "SO.HIGH" ? "forget" : (k as ShelfKey);
};
export const shelfCounts = (items: readonly BookItem[]) => SHELVES.map((s) => ({ ...s, n: items.filter((i) => shelfOf(i) === s.key).length }));

/** Chương có câu, kèm các chương còn trống của khoá (`outline`) để mục lục đủ 1, 2, 3, 4… */
export function chapterIndex(items: readonly BookItem[], outline: readonly BookChapter[] = []) {
  const chapters = new Map<string, BookItem[]>();
  const order = new Map(outline.map((c, n) => [c.id, n]));
  const place = (id: string) => order.get(id) ?? outline.length;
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
      done: rows.filter(isSolved).length };
  }).concat(outline.filter((c) => !chapters.has(c.id)).map((c) => ({ id: c.id, rows: [], counts: new Map(), title: c.title, course: c.course, done: 0 })))
    .sort((a, b) => place(a.id) - place(b.id) || +new Date(b.rows[0]?.wrongAt ?? 0) - +new Date(a.rows[0]?.wrongAt ?? 0));
}

/** Fold Vietnamese diacritics for local lookup. Never index suggested answers or drafts. */
export const foldSearch = (s: string) => s.toLowerCase().normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/\s+/g, " ").trim();

const formats: Record<string, string> = {
  MULTIPLE_CHOICE: "Trắc nghiệm", SHORT_ANSWER: "Trả lời ngắn", TRUE_FALSE: "Đúng, sai",
  MULTIPLE_CHOICE_GROUP: "Nhiều ý", ESSAY: "Tự luận",
};

function paperNumber(i: BookItem) {
  // questionLabel ghi số toàn đề trong ngoặc nếu khác số trong phần.
  const no = /\(câu (\d+) của đề\)$|câu (\d+)$/i.exec(i.label);
  return no?.[1] || no?.[2];
}

export function questionNumber(i: BookItem) {
  const no = paperNumber(i);
  return no ? "Câu " + no : i.label;
}

/** Gom trước khi phân trang, giữ thứ tự các đề, xếp theo số toàn đề trong từng nhóm. */
export function groupPapers(rows: BookItem[]) {
  const papers = new Map<string, BookItem[]>();
  for (const i of rows) {
    const group = papers.get(i.testId);
    if (group) group.push(i);
    else papers.set(i.testId, [i]);
  }
  return [...papers.values()].map((items) => ({
    items: items.sort((a, b) => Number(paperNumber(a) ?? Infinity) - Number(paperNumber(b) ?? Infinity)),
    topic: items.length > 1 && items.every((i) => i.topic === items[0].topic) ? items[0].topic : undefined,
  }));
}

export function questionTitle(i: BookItem) {
  return [questionNumber(i), i.topic || formats[i.type]].filter(Boolean).join(" · ");
}

export function searchBook(rows: BookItem[], query: string) {
  const term = foldSearch(query);
  if (!term) return rows;
  const numbered = /^cau \d+$/.test(term);
  return rows.filter((i) => {
    if (numbered) return foldSearch(i.label).split(/[^a-z0-9]+/).some((word, index, all) =>
      word === "cau" && all[index + 1] === term.slice(4));
    return [i.courseTitle, i.chapterTitle, i.testTitle, i.label, questionTitle(i), i.note, reasonOf(i.reason)?.label]
      .some((field) => field && foldSearch(field).includes(term));
  });
}
