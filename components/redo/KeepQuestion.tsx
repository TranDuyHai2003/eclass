"use client";

import { useState, useTransition } from "react";
import { Bookmark, BookmarkCheck, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { keepQuestion } from "@/actions/redo";
import type { SavedMark, SaveResult } from "@/lib/redo/saved";
import { NOTE_MAX } from "@/lib/redo/reasons";

const btn = "inline-flex min-h-11 items-center gap-2 rounded-xl border-2 border-slate-200 bg-white px-3 text-sm font-bold text-slate-700 hover:border-blue-300 disabled:opacity-50";

/** Lưu, sửa ghi chú hoặc bỏ lưu một câu; thầy xem thử thì không gửi gì lên máy chủ */
export function useKeep(attemptId: string, questionId: string, preview: boolean, onChange: (m: SavedMark | null) => void, onRemoving?: () => void) {
  const [busy, start] = useTransition();
  const send = (keep: boolean, note?: string, done?: () => void) => start(async () => {
    if (!keep) onRemoving?.();
    const r: SaveResult = preview ? { success: true, saved: keep ? { note: note?.trim() || null } : null } : await keepQuestion(attemptId, questionId, keep, note).catch(() => ({ success: false as const, error: "Mất mạng, em thử lại nhé." }));
    if (!r.success) return void toast.error(r.error);
    onChange(r.saved);
    done?.();
  });
  return { busy, send };
}

/** Ô ghi chú ngắn cho câu em tự lưu */
export function KeepNote({ note, draft, onDraft, busy, onSave, onRemove, onCancel }: { note: string | null; /** Chữ em gõ dở lần trước */ draft?: string; onDraft?: (text: string) => void; busy: boolean; onSave: (text: string) => void; onRemove: () => void; onCancel: () => void }) {
  const [text, setText] = useState(draft ?? note ?? "");
  return (
    <div className="space-y-2">
      <textarea rows={2} value={text} maxLength={NOTE_MAX} onChange={(e) => { setText(e.target.value); onDraft?.(e.target.value); }} disabled={busy} aria-label="Ghi chú cho lần sau" placeholder="Ví dụ: Cách này nhanh hơn, nhớ dùng." data-testid="keep-text"
        className="w-full rounded-xl border-2 border-blue-200 bg-amber-50 p-3 text-base text-slate-900 outline-none focus:border-blue-500" />
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => onSave(text)} data-testid="keep-save" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50">{busy && <Loader2 className="h-4 w-4 animate-spin" />} Lưu ghi chú</button>
        <button type="button" disabled={busy} onClick={onCancel} className={btn}>Đóng</button>
        <button type="button" disabled={busy} onClick={onRemove} data-testid="keep-remove" className={btn}>Bỏ khỏi sổ</button>
      </div>
    </div>
  );
}

/** Dưới câu làm đúng ở màn chữa bài: em thấy hay, hoặc đúng nhờ đoán, thì cho vào sổ bằng một chạm */
export function KeepBox({ attemptId, questionId, mark, preview, onChange }: { attemptId: string; questionId: string; mark: SavedMark | null; preview: boolean; onChange: (m: SavedMark | null) => void }) {
  const [writing, setWriting] = useState(false);
  const { busy, send } = useKeep(attemptId, questionId, preview, onChange);
  if (!mark) {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button type="button" disabled={busy} onClick={() => send(true)} data-testid="keep" className={btn}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Bookmark className="h-4 w-4 text-amber-600" />} Lưu vào sổ</button>
        <p className="text-sm font-semibold text-slate-500">Câu hay, hoặc em đúng nhờ đoán.</p>
      </div>
    );
  }
  return (
    <section className="rounded-xl border-2 border-amber-200 bg-amber-50/60 p-3 sm:p-4" data-testid="keep-box">
      <div className="flex items-start gap-3">
        <BookmarkCheck className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
        <p className="min-w-0 flex-1 text-sm font-bold text-slate-800 [overflow-wrap:anywhere]">Đã lưu vào sổ{mark.note && <span className="block font-semibold">{mark.note}</span>}</p>
        {!writing && <button type="button" onClick={() => setWriting(true)} data-testid="keep-write" className="-my-2 min-h-11 shrink-0 rounded-lg px-2 text-sm font-bold text-blue-700 hover:bg-blue-50">{mark.note ? "Sửa" : "Ghi chú"}</button>}
      </div>
      {writing && <div className="mt-3"><KeepNote note={mark.note} busy={busy} onSave={(t) => send(true, t, () => setWriting(false))} onRemove={() => send(false, undefined, () => setWriting(false))} onCancel={() => setWriting(false)} /></div>}
    </section>
  );
}
