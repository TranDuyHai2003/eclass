"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { Panel } from "./Panel";
import type { Book } from "./Volume";

/** Chọn chương cho lượt tổng ôn */
export function ChooseChapters({ books, onClose, onStart }: { books: Book[]; onClose: () => void; onStart: (picked: Book[]) => void }) {
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const picked = books.filter((b) => !off.has(b.id));
  return <Panel title="Tổng ôn" kicker="Trộn các chương, câu hay nhầm ra trước" small onClose={onClose}
    foot={<button type="button" className="go rong" disabled={!picked.length} onClick={() => onStart(picked)} data-testid="round-start">Bắt đầu ôn</button>}>
    <div className="trangc chon">{books.map((b) => <button key={b.id} type="button" aria-pressed={!off.has(b.id)} onClick={() => setOff((s) => { const n = new Set(s); if (!n.delete(b.id)) n.add(b.id); return n; })}><i aria-hidden><Check size={17} strokeWidth={4} /></i>{b.name}<small>{b.rows.length} câu</small></button>)}</div>
  </Panel>;
}
