"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { ArrowLeft, Bookmark, BookmarkCheck, Check, Loader2, NotebookPen } from "lucide-react";
import { toast } from "sonner";
import { keepRedoItem, saveRedoNote as saveNote } from "@/actions/redo";
import { BOOK_PATH } from "@/lib/redo/config";
import { nextDue } from "@/lib/redo/logic";
import { isPreview } from "@/lib/redo/preview";
import { QUICK_COLORS } from "@/lib/redo/notebook";
import { QUICK_REASONS, GROUPS, UNSURE, reasonOf, reasonsIn, type Group, type GroupCode, type Reason } from "@/lib/redo/reasons";
import { topicsFor, type Area } from "@/lib/redo/topics";
import { askedKey, isOptional, pickedText, type Guess, type Level } from "@/lib/redo/traps";
import { cn } from "@/lib/utils";
import { LevelChip } from "./LevelChip";
import { NoteField } from "./NoteField";
import { ICON } from "./ReasonMap";
import { dayLabel, isAhead, shortDay } from "./day-label";

export interface SavedNote { reason: string; note: string | null; closed: boolean; nextDueAt: Date | null; before?: { count: number; lastAt: Date } | null }

/** Thầy đang xem như học sinh thì trả lời y như máy chủ nhưng không lưu */
const saveRedoNote: typeof saveNote = async (itemId, reason, note, asked) => {
  if (!isPreview(itemId)) return saveNote(itemId, reason, note, asked);
  const closed = !!reasonOf(reason)?.group.careless;
  return { success: true, closed, nextDueAt: closed ? null : nextDue(new Date()), before: null };
};

const keepItem: typeof keepRedoItem = async (itemId) => (isPreview(itemId) ? { success: true, closed: false, nextDueAt: nextDue(new Date()) } : keepRedoItem(itemId));

/** Em chọn vì sao sai theo hai bước: bấm nhóm lớn, rồi bấm lỗi cụ thể (lỗi của đúng phần đang học xếp trước) */
export function ReasonPicker({ itemId, reason: initial, note: initialNote, area, asked, onSaved, onCancel, onDraft }: {
  itemId: string; reason: string | null; note: string | null; /** Em vừa bấm "sai chỗ khác" ở gợi ý này */ asked?: string;
  area: Area; onSaved: (s: SavedNote) => void; onCancel?: () => void; onDraft?: (text: string) => void;
}) {
  // Lần trước chưa biết vì sao thì nay chọn lại từ đầu
  const first = initial === UNSURE ? null : reasonOf(initial);
  const [group, setGroup] = useState<Group | null>(first?.code.startsWith("SO.") ? null : first?.group ?? null);
  const [details, setDetails] = useState(!!first && !first.code.startsWith("SO."));
  const [picked, setPicked] = useState<Reason | null>(first);
  const [topic, setTopic] = useState(first?.topic ?? area.topic);
  const [note, setNote] = useState(initialNote ?? "");
  const changeNote = (text: string) => {
    setNote(text);
    onDraft?.(text);
  };
  const [busy, start] = useTransition();
  const box = useRef<HTMLDivElement>(null);
  const opened = useRef(false);
  const step = picked ? "note" : group ? "detail" : "group";
  // Đổi bước thì danh sách dài ngắn khác nhau, đưa đầu ô chọn về lại trong màn hình
  useEffect(() => {
    if (opened.current && box.current && box.current.getBoundingClientRect().top < 0) box.current.scrollIntoView({ block: "start" });
    opened.current = true;
  }, [step]);

  const ready = !!picked && (!picked.needNote || !!note.trim());
  const send = (code: string, text: string) =>
    start(async () => {
      const r = await saveRedoNote(itemId, code, text, asked).catch(() => ({ success: false as const, error: "Mất mạng, em thử lại nhé." }));
      if (!r.success) return void toast.error(r.error);
      onSaved({ reason: code, note: text.trim() || null, closed: r.closed, nextDueAt: r.nextDueAt, before: r.before });
    });
  const save = () => { if (picked && ready && !busy) send(picked.code, note); };
  const cancel = onCancel && <button type="button" onClick={onCancel} disabled={busy} className="h-11 rounded-xl px-3 text-sm font-bold text-slate-500 hover:bg-slate-100">Để sau</button>;

  return (
    <div ref={box} className="scroll-mt-20 space-y-3" data-testid="reason-picker" data-step={step}>
      {step === "group" && (
        <>
          <NoteField value={note} onChange={changeNote} disabled={busy} placeholder="Hoặc gõ: em nhầm dấu lúc chuyển vế" testId="quick-note" />
          <p className="text-sm font-bold text-slate-700" aria-live="polite">{busy ? "Đang lưu…" : "Chạm một lý do là lưu vào sổ"}</p>
          <div className="grid grid-cols-2 gap-2" data-testid="four-reasons">
            {QUICK_REASONS.map((r) => <button type="button" key={r.code} data-quick={r.code} disabled={busy}
              onClick={() => send(r.code, note)} className="flex min-h-12 items-center gap-2 rounded-xl border border-blue-200 bg-white px-3 py-2 text-left text-sm font-bold text-blue-950 hover:border-blue-500 hover:bg-blue-50">
              <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: QUICK_COLORS[r.code] }} aria-hidden />{r.label}
            </button>)}
          </div>
          <button type="button" className="min-h-11 text-sm font-bold text-blue-700" disabled={busy} aria-expanded={details} data-testid="reason-more" onClick={() => setDetails(!details)}>{details ? "Ẩn chi tiết" : "Chọn lỗi chi tiết hơn"}</button>
          {details && [true, false].map((careless) => (
            <fieldset className="min-w-0" key={String(careless)}>
              <legend className="mb-1.5 text-sm font-bold text-slate-600">{careless ? "Do nhầm lẫn" : "Do chưa vững, hết giờ"}</legend>
              <div className="grid grid-cols-3 gap-2">
                {GROUPS.filter((g) => g.careless === careless).map((g) => {
                  const Icon = ICON[g.code];
                  return (
                    <button key={g.code} type="button" onClick={() => setGroup(g)} data-group={g.code}
                      className={cn("flex min-h-24 touch-manipulation flex-col items-center justify-center gap-0.5 rounded-2xl border-2 bg-white px-1.5 py-2 text-center transition-colors", careless ? "border-amber-200 hover:border-amber-400" : "border-blue-200 hover:border-blue-500")}>
                      <Icon className={cn("h-6 w-6", careless ? "text-amber-600" : "text-blue-600")} aria-hidden />
                      <span className="text-sm font-extrabold text-slate-900 sm:text-base">{g.label}</span>
                      <span className="text-sm font-semibold leading-tight text-slate-500">{g.hint}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ))}
          <div className="flex items-center gap-2">
            {!onDraft && cancel}
            <button type="button" onClick={() => send(UNSURE, note)} disabled={busy} data-testid="reason-unsure" className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border-2 border-slate-200 bg-white px-3 text-sm font-bold text-slate-700 hover:border-slate-400 disabled:opacity-40">{busy && <Loader2 className="h-4 w-4 animate-spin" />} Chưa rõ lý do</button>
          </div>
        </>
      )}

      {step === "detail" && group && (
        <>
          <button type="button" onClick={() => setGroup(null)} data-testid="reason-back" className="inline-flex h-11 items-center gap-1.5 rounded-xl px-2 text-base font-extrabold text-slate-900 hover:bg-slate-100"><ArrowLeft className="h-5 w-5 text-slate-500" aria-label="Chọn nhóm khác" /> {group.label}</button>
          <DetailList group={group.code} area={area} topic={topic} onTopic={setTopic} onPick={setPicked} />
          {cancel}
        </>
      )}

      {step === "note" && picked && (
        <>
          <div className="flex items-start gap-3 rounded-2xl border-2 border-blue-600 bg-blue-50 px-3 py-2.5" data-testid="reason-picked">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-slate-500">{picked.group.label}</p>
              <p className="text-base font-extrabold text-slate-900">{picked.label}</p>
              {picked.fix && <p className="mt-0.5 text-sm font-semibold text-slate-600">Lần sau: {picked.fix}</p>}
            </div>
            <button type="button" onClick={() => setPicked(null)} disabled={busy} className="min-h-11 shrink-0 rounded-lg px-2 text-sm font-bold text-blue-700 hover:bg-blue-100" data-testid="reason-change">Đổi</button>
          </div>
          <NoteField value={note} onChange={changeNote} disabled={busy} placeholder={picked.needNote ? "Em ghi rõ lỗi của mình" : "Ghi thêm nếu em muốn"} testId="reason-note" />
          <div className="flex items-center gap-2">
            {cancel}
            <button type="button" onClick={save} disabled={!ready || busy} data-testid="reason-save" className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-base font-extrabold text-white hover:bg-blue-700 disabled:opacity-40 sm:flex-none sm:px-8">
              {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Check className="h-5 w-5" />} Lưu vào sổ
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/** Lỗi cụ thể trong nhóm. Đề nhiều chương thì web không biết câu thuộc phần nào, em tự chọn phần */
function DetailList({ group, area, topic, onTopic, onPick }: { group: GroupCode; area: Area; topic: string | null; onTopic: (t: string | null) => void; onPick: (r: Reason) => void }) {
  const { own, common } = reasonsIn(group, topic);
  const topics = topicsFor(area.grade).filter((t) => t.errors.some((e) => e[1] === group));
  const list = (rows: Reason[]) => (
    <div className="grid grid-cols-2 gap-2">
      {rows.map((r) => <button key={r.code} type="button" onClick={() => onPick(r)} data-reason={r.code} className="min-h-12 touch-manipulation rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-left text-sm font-bold text-slate-800 transition-colors hover:border-blue-400">{r.label}</button>)}
    </div>
  );
  return (
    <>
      {topics.length > 0 && (
        <div className="space-y-2">
          <select value={topic ?? ""} onChange={(e) => onTopic(e.target.value || null)} aria-label="Câu này thuộc phần nào" data-testid="reason-topic"
            className={cn("h-11 w-full rounded-xl border-2 bg-white px-3 text-base font-bold outline-none focus:border-blue-500 sm:w-auto sm:max-w-full", topic ? "border-slate-200 text-slate-900" : "border-blue-300 text-blue-700")}>
            <option value="">Câu này thuộc phần nào?</option>
            {topics.map((t) => <option key={t.code} value={t.code}>{area.grade ? "" : `Lớp ${t.grade}: `}{t.name}</option>)}
          </select>
          {own.length > 0 && list(own)}
        </div>
      )}
      {own.length > 0 && <p className="pt-1 text-sm font-bold text-slate-600">Bài nào cũng hay gặp</p>}
      {list(common)}
    </>
  );
}

/** Đáp án em chọn trùng một đáp án bẫy: hỏi em có phải nhầm chỗ đó không. Web chỉ hỏi, em trả lời; ba nút ngang nhau để không ép em bấm "đúng" */
export function GuessBox({ itemId, guess, type, onSaved, onOther }: { itemId: string; guess: Guess; type: string; onSaved: (s: SavedNote) => void; onOther: () => void }) {
  const [busy, start] = useTransition();
  const save = (reason: string) => start(async () => {
    const res = await saveRedoNote(itemId, reason, "", askedKey(guess)).catch(() => ({ success: false as const, error: "Mất mạng, em thử lại nhé." }));
    if (!res.success) return void toast.error(res.error);
    onSaved({ reason, note: null, closed: res.closed, nextDueAt: res.nextDueAt, before: res.before });
  });
  return (
    <div data-testid="guess-box">
      {reasonOf(guess.reason)?.fix && <p className="mb-3 rounded-xl bg-white p-3 text-sm font-bold text-blue-900" data-testid="review-tip">{reasonOf(guess.reason)?.fix}</p>}
      <p className="text-base font-semibold text-slate-900"><b className="font-extrabold">{pickedText(type, guess.picked)}.</b> Có phải em {guess.why}?</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={() => save(guess.reason)} disabled={busy} data-testid="guess-yes" className={small}>Đúng chỗ này</button>
        <button type="button" onClick={onOther} disabled={busy} data-testid="guess-other" className={small}>Em sai chỗ khác</button>
        <button type="button" onClick={() => save(UNSURE)} disabled={busy} data-testid="guess-unsure" className={small}>Em không nhớ</button>
      </div>
    </div>
  );
}

/** Mời ghi ở màn chữa bài: các câu dễ, trung bình trước, rồi tới câu khác cho đủ hai */
export interface ReviewInvite {
  /** Câu này có được mời ghi không; câu khác chỉ có một nút nhỏ */
  invited: boolean;
  /** Câu được mời tiếp theo mà em chưa ghi */
  next: { label: string; go: () => void } | null;
  /** Số điểm mất ở các câu em ghi là nhầm lẫn trong bài này */
  carelessLost: number;
}
const points = (n: number) => n.toLocaleString("vi-VN", { maximumFractionDigits: 2 });

/** Ô dưới câu sai ở màn chữa bài. Câu sai không tự vào sổ: em bấm "Lưu vào sổ" hoặc ghi lý do thì mới vào (`kept`) */
export function ReasonBox({ itemId, kept, reason, note, closed, area, level, guess, type, onChange, invite }: { itemId: string; kept: boolean; reason: string | null; note: string | null; closed: boolean; area: Area; level: Level; guess: Guess | null; type: string; onChange?: (s: Partial<SavedNote> & { kept: true }) => void; invite: ReviewInvite }) {
  const [saved, setSaved] = useState<SavedNote | null>(reason ? { reason, note, closed, nextDueAt: null } : null);
  const [inBook, setInBook] = useState(kept);
  const [due, setDue] = useState<Date | null>(null);
  const [busy, start] = useTransition();
  const [edit, setEdit] = useState(false);
  const [refused, setRefused] = useState(false);
  // Câu được mời mà không có gợi ý bẫy: bốn lý do nằm sẵn, chạm một lần là xong
  const picking = edit || (!saved && !guess && invite.invited);
  const done = (s: SavedNote) => { setSaved(s); setInBook(true); setEdit(false); onChange?.({ ...s, kept: true }); };
  const keep = () => start(async () => {
    const r = await keepItem(itemId).catch(() => ({ success: false as const, error: "Mất mạng, em thử lại nhé." }));
    if (!r.success) return void toast.error(r.error);
    setInBook(true);
    setDue(r.nextDueAt);
    onChange?.({ kept: true });
  });
  // Câu không được mời ghi: chỉ một nút lưu nhỏ, lưu xong mới mời ghi lý do
  const quiet = !invite.invited && (!guess || isOptional(level));
  if (!saved && !inBook && !picking && quiet) return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <button type="button" onClick={keep} disabled={busy} data-testid="redo-keep" className={cn(small, "whitespace-nowrap disabled:opacity-50")}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Bookmark className="h-4 w-4 text-amber-600" />} Lưu vào sổ</button>
      <p className="text-sm font-semibold text-slate-500">Câu này chưa có trong sổ.</p>
    </div>
  );
  return (
    <section className="rounded-xl border-2 border-amber-200 bg-amber-50/60 p-3 sm:p-4" data-testid="reason-box">
      <h2 className="mb-2 flex items-center gap-2 text-base font-extrabold text-slate-900"><NotebookPen className="h-5 w-5 text-amber-600" /> {saved && !picking ? "Đã ghi vào sổ lỗi" : inBook ? "Đã lưu vào sổ" : "Ghi vào sổ để lần sau không sai nữa"} {!saved && level && <LevelChip level={level} />}</h2>
      {!saved && !inBook && (
        <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
          <button type="button" onClick={keep} disabled={busy} data-testid="redo-keep" className="inline-flex min-h-11 whitespace-nowrap items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-extrabold text-white hover:bg-blue-700 disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Bookmark className="h-4 w-4" />} Lưu vào sổ</button>
          <p className="min-w-0 flex-1 basis-48 text-sm font-semibold text-slate-600">Câu này chưa có trong sổ. Em bấm lưu, hoặc trả lời bên dưới, thì câu mới vào sổ.</p>
        </div>
      )}
      {!saved && inBook && (
        <p className="mb-3 flex items-start gap-2 text-sm font-semibold text-slate-700" data-testid="redo-kept"><BookmarkCheck className="h-5 w-5 shrink-0 text-amber-600" aria-hidden />{due && isAhead(due) && !isOptional(level) ? `${dayLabel(due)} em làm lại câu này nhé. ` : ""}Em ghi thêm lý do thì lần sau dễ nhớ hơn.</p>
      )}
      {picking ? (
        <ReasonPicker itemId={itemId} reason={saved?.reason ?? null} note={saved?.note ?? null} area={area} asked={!saved && refused && guess ? askedKey(guess) : undefined} onSaved={done} onCancel={edit ? () => setEdit(false) : undefined} />
      ) : saved ? (
        <>
          <div className="flex items-start gap-3">
            <p className="min-w-0 flex-1 text-sm font-semibold text-slate-700 [overflow-wrap:anywhere]">
              <b className="font-extrabold">{reasonOf(saved.reason)?.label}</b>{saved.note && `: ${saved.note}`}
              {reasonOf(saved.reason)?.fix && <span className="block">{saved.reason === UNSURE ? "" : "Lần sau: "}{reasonOf(saved.reason)?.fix}</span>}
              {!saved.closed && <span className="block text-slate-500">{isOptional(level) ? "Câu nâng cao, em không bắt buộc làm lại." : saved.nextDueAt && isAhead(saved.nextDueAt) ? `${dayLabel(saved.nextDueAt)} em làm lại câu này nhé.` : "Câu này em vẫn cần làm lại một lần."}</span>}
            </p>
            <button type="button" onClick={() => setEdit(true)} className="min-h-11 shrink-0 rounded-lg px-2 py-1 text-sm font-bold text-blue-700 hover:bg-blue-50">Sửa</button>
          </div>
          {saved.before && <p className="mt-1 text-sm font-semibold text-slate-700" data-testid="reason-before">Lỗi này em từng bị {saved.before.count} lần, gần nhất hôm {shortDay(saved.before.lastAt)}.</p>}
          {!invite.next && invite.carelessLost >= 0.01 && <p className="mt-2 border-t border-amber-200 pt-2 text-sm font-bold text-slate-800" data-testid="careless-lost">Theo lỗi em ghi, bài này em mất {points(invite.carelessLost)} điểm vì nhầm lẫn.</p>}
          <div className="mt-3 flex flex-wrap gap-2">
          {invite.next && <button type="button" onClick={invite.next.go} data-testid="reason-next" className={small}>Ghi lý do {invite.next.label}</button>}
          <Link href={isPreview(itemId) ? "/teacher/redo" : BOOK_PATH} prefetch={false} data-testid="open-book" className={small}>{isPreview(itemId) ? "Xem sổ lỗi học sinh" : "Mở sổ của em"}</Link>
          </div>
        </>
      ) : quiet || !guess ? (
        <button type="button" onClick={() => setEdit(true)} data-testid="reason-open" className={small}><NotebookPen className="h-4 w-4 text-amber-600" /> Ghi lý do</button>
      ) : (
        <GuessBox itemId={itemId} guess={guess} type={type} onSaved={done} onOther={() => { setRefused(true); setEdit(true); }} />
      )}
    </section>
  );
}
const small = "inline-flex h-11 items-center gap-2 rounded-xl border-2 border-slate-200 bg-white px-3 text-sm font-bold text-slate-700 hover:border-blue-300";
