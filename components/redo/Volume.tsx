import type { BookItem } from "@/lib/redo/book";
import { SKIN_LOOK, type Volume } from "@/lib/redo/shelf";

/** Một cuốn trên kệ: một chương và các câu còn trong sổ */
export interface Book extends Volume { id: string; rows: BookItem[]; skin: string; /** Chưa dạy tới: chỉ ghi số chương, chưa mở được */ soon?: boolean }

/** Tên dạng của câu, chưa có thì tên bài */
export const titleOf = (i: BookItem) => i.topic || i.testTitle.replace(/\s*\(\d+ câu\)\s*$/i, "");

/** Tranh bìa: bìa gốc của chương, hoặc bìa em mua có lớp trời phía sau tên sách cho dễ đọc */
export function lookOf(skin: string, book: Pick<Volume, "art" | "color">): React.CSSProperties {
  const s = SKIN_LOOK[skin];
  return { "--m": s?.color ?? book.color, "--t": s?.ink ?? "#fff", "--a": s ? `linear-gradient(${s.sky} 36%, ${s.sky}00 54%), url(/so-loi/${skin}.svg)` : `url(/so-loi/ke/${book.art}.svg)` } as React.CSSProperties;
}

/** Cuốn quay bìa ra ngoài */
export function Face({ book }: { book: Book }) {
  return <span className="khoi" style={lookOf(book.skin, book)}>
    <span className="canh" /><span className="giayt" /><span className="bia" />
    <span className="nh"><small>{book.no}</small><strong>{book.name}</strong><small>{book.rows.length} câu</small></span>
  </span>;
}

/** Cuốn dựng dọc: bấm thì cuốn đó lên đầu. Cuốn nhiều câu thì dày hơn */
export function Spine({ book, i, onClick }: { book: Book; i: number; onClick: () => void }) {
  if (book.soon) return <span className="gay" data-soon role="img" aria-label={`${book.no || book.name}, chưa học tới`} style={{ "--m": "#cdb48f", "--n": 0, "--cao": [0, -16, 8, -6, 12][i % 5] } as React.CSSProperties}><span>{book.no || book.name}</span></span>;
  return <button type="button" className="gay" data-spine={book.id} data-empty={!book.rows.length || undefined} aria-label={`${book.name}, ${book.rows.length} câu, đưa lên đầu`} onClick={onClick}
    style={{ ...lookOf(book.skin, book), "--n": Math.min(book.rows.length, 32), "--cao": [0, -16, 8, -6, 12][i % 5] } as React.CSSProperties}><span>{book.name}</span><b>{book.rows.length}</b></button>;
}
