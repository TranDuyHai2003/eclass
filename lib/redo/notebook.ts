import type { BookChapter, BookItem } from "./book";
import { chapterName } from "./chapter-name";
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
const isSolved = (i: BookItem) => i.state === "done" || !!(i.saved && i.doneAt);
const rank = (i: BookItem) => (i.state === "open" && isOptional(i.level) ? 2 : isSolved(i) ? 4 : RANK[i.state]);
export const byNeed = (a: BookItem, b: BookItem) => rank(a) - rank(b) || +new Date(b.wrongAt) - +new Date(a.wrongAt);

/** Mỗi câu thuộc đúng một nhóm trong chương. Câu em tự lưu và câu chưa ghi lý do đứng riêng */
export const kindOf = (i: Pick<BookItem, "saved" | "reason"> & { level?: Level }) => (i.saved ? "saved" : !i.reason || i.reason === UNSURE ? "none" : category(i.reason, i.level));

/** Loại câu trong sổ: "Quên cách làm" gộp hai mức điểm */
export type ShelfKey = "none" | "SO.SLIP" | "forget" | "SO.NEW" | "other" | "saved";
export const shelfOf = (i: Parameters<typeof kindOf>[0]): ShelfKey => {
  const k = kindOf(i);
  return k === "SO.BASIC" || k === "SO.HIGH" ? "forget" : (k as ShelfKey);
};

/** Các chương bày trên kệ theo sách Kết nối tri thức. Lớp 10, 11 chỉ bày học kì 2 (thầy chốt 01/01/2027) */
const SHELF_CHAPTERS: Record<string, readonly number[]> = { "10": [6, 7, 8, 9], "11": [6, 7, 8, 9], "12": [1, 2, 3, 4, 5, 6] };
/**
 * Mục lục một khoá để kệ đủ quyển ngay từ đầu. Chương chưa dạy (chưa có trên web, hoặc chưa có bài) chỉ ghi số, chưa ghi tên.
 * Chương học kì 1 của lớp 10, 11 chỉ còn trên kệ khi em có câu trong đó (`mine`), để không mất câu nào của em.
 */
export function fullShelf(group: string | null, course: string, rows: readonly { id: string; title: string; lessons: number }[], mine: ReadonlySet<string>): BookChapter[] {
  const want = SHELF_CHAPTERS[group ?? ""];
  const no = (title: string) => { const n = chapterName(title).no; return n ? Number(n) : null; };
  const list = rows.filter((c) => { const n = no(c.title); return mine.has(c.id) || (n !== null && (!want || n === 0 || n >= want[0]) && !(n === 0 && want?.[0] !== 1)); })
    .map((c): BookChapter => ({ id: c.id, title: c.title.trim(), course, soon: !c.lessons && !mine.has(c.id) }));
  for (const n of want ?? []) {
    if (list.some((c) => no(c.title) === n)) continue;
    const next = list.findIndex((c) => (no(c.title) ?? -1) > n);
    const last = list.findLastIndex((c) => no(c.title) !== null);
    list.splice(next >= 0 ? next : last + 1, 0, { id: `soon:${course}:${n}`, title: `Chương ${n}`, course, soon: true });
  }
  return list;
}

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
    return { id, rows, counts, title: rows[0].chapterTitle, course: rows[0].courseTitle, soon: false,
      done: rows.filter(isSolved).length };
  }).concat(outline.filter((c) => !chapters.has(c.id)).map((c) => ({ id: c.id, rows: [], counts: new Map(), title: c.title, course: c.course, soon: !!c.soon, done: 0 })))
    .sort((a, b) => place(a.id) - place(b.id) || +new Date(b.rows[0]?.wrongAt ?? 0) - +new Date(a.rows[0]?.wrongAt ?? 0));
}

/** questionLabel ghi số toàn đề trong ngoặc nếu khác số trong phần */
export function questionNumber(i: BookItem) {
  const no = /\(câu (\d+) của đề\)$|câu (\d+)$/i.exec(i.label);
  return no ? `Câu ${no[1] || no[2]}` : i.label;
}
