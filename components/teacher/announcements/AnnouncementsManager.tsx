"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Eye, Loader2, Megaphone, Pencil, Pin, Send, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { createAnnouncementAction, deleteAnnouncementAction, updateAnnouncementAction } from "@/actions/parent-app";
import type { AnnouncementRow } from "@/lib/parent-app/announcements";
import { formatVnDateTime } from "@/shared/vn-date";

interface Props {
  classes: { id: string; name: string }[];
  rows: AnnouncementRow[];
  titleMax: number;
  bodyMax: number;
}
interface EditState {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
}

const inputCls = "h-11 w-full rounded-xl border-2 border-slate-200 bg-white px-3 text-base font-extrabold text-slate-800 focus:border-blue-400 focus:outline-none";
const textareaCls = "w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-base font-semibold text-slate-800 focus:border-blue-400 focus:outline-none";
const primaryBtn = "h-11 rounded-xl bg-[#2563EB] px-4 text-sm font-extrabold text-white shadow-lg shadow-blue-200 hover:bg-blue-700 disabled:opacity-40 inline-flex items-center gap-2";
const secondaryBtn = "h-11 rounded-xl border-2 border-slate-200 px-4 text-sm font-extrabold text-slate-700 hover:border-blue-300 hover:text-blue-700 disabled:opacity-40 inline-flex items-center gap-2";

/**
 * Thông báo phụ huynh: form soạn ở trên (tiêu đề, nội dung, phạm vi, ghim) → xác nhận → gửi; danh sách dưới (ghim trước)
 * với chip phạm vi, đã xem x/y, sửa tại chỗ, xoá.
 */
export function AnnouncementsManager(p: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [classId, setClassId] = useState("");
  const [pinned, setPinned] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [edit, setEdit] = useState<EditState | null>(null);

  const run = async (key: string, fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(key);
    try {
      await fn();
    } finally {
      setBusy(null);
    }
  };

  const scopeName = classId ? (p.classes.find((c) => c.id === classId)?.name ?? "lớp") : "tất cả lớp";
  const canSend = title.trim().length > 0 && body.trim().length > 0;

  const send = () =>
    run("send", async () => {
      if (!canSend) return void toast.error("Hãy nhập tiêu đề và nội dung.");
      if (!confirm(`Gửi tới phụ huynh của ${scopeName}? Mỗi phụ huynh nhận một thông báo đẩy.`)) return;
      const r = await createAnnouncementAction({ title: title.trim(), body: body.trim(), classId: classId || null, pinned });
      if (!r.success) return void toast.error(r.error);
      toast.success(r.message);
      setTitle("");
      setBody("");
      setPinned(false);
      router.refresh();
    });
  const saveEdit = () =>
    run("edit", async () => {
      if (!edit) return;
      const r = await updateAnnouncementAction(edit.id, { title: edit.title.trim(), body: edit.body.trim(), pinned: edit.pinned });
      if (!r.success) return void toast.error(r.error);
      toast.success(r.message);
      setEdit(null);
      router.refresh();
    });
  const remove = (a: AnnouncementRow) =>
    run(`del-${a.id}`, async () => {
      if (!confirm(`Xoá thông báo "${a.title}"?\nPhụ huynh sẽ không thấy thông báo này nữa.`)) return;
      const r = await deleteAnnouncementAction(a.id);
      if (!r.success) return void toast.error(r.error);
      toast.success(r.message);
      if (edit?.id === a.id) setEdit(null);
      router.refresh();
    });
  const toggleExpand = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="bg-white p-6 sm:p-8 rounded-[2.5rem] border border-blue-100 shadow-sm flex flex-col gap-2">
        <div className="w-12 h-12 bg-[#2563EB] rounded-2xl flex items-center justify-center text-white shadow-lg shadow-blue-200 mb-1">
          <Megaphone className="w-6 h-6" />
        </div>
        <h1 className="text-2xl sm:text-3xl font-black text-slate-800 uppercase tracking-tight">Thông báo phụ huynh</h1>
        <p className="text-slate-500 font-bold uppercase tracking-widest text-xs">Gửi tới app của phụ huynh, có ghim và đếm đã xem</p>
      </div>

      <form
        className="bg-white p-5 sm:p-7 rounded-[2.5rem] border border-blue-100 shadow-sm space-y-4"
        data-testid="announcement-form"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <h2 className="text-lg font-black text-slate-800">Soạn thông báo</h2>
        <label className="block space-y-1">
          <span className="text-sm font-bold text-slate-600">Tiêu đề</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={p.titleMax} placeholder="Vd: Nghỉ học ngày 20/11" className={inputCls} name="title" />
        </label>
        <label className="block space-y-1">
          <span className="flex items-center justify-between text-sm font-bold text-slate-600">
            Nội dung
            <span className="text-xs font-semibold text-slate-400">
              {body.length}/{p.bodyMax}
            </span>
          </span>
          <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={p.bodyMax} rows={5} placeholder="Nội dung phụ huynh sẽ đọc trong app" className={textareaCls} name="body" />
        </label>
        <div className="flex flex-col sm:flex-row sm:items-end gap-3">
          <label className="block space-y-1 sm:w-64">
            <span className="text-sm font-bold text-slate-600">Gửi tới</span>
            <select value={classId} onChange={(e) => setClassId(e.target.value)} className={inputCls} name="classId" aria-label="Gửi tới">
              <option value="">Tất cả lớp</option>
              {p.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm font-bold text-slate-600 h-11">
            <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} className="w-4 h-4 accent-blue-600" name="pinned" />
            Ghim lên đầu (chỉ một thông báo ghim mỗi phạm vi)
          </label>
          <button type="submit" disabled={busy !== null || !canSend} className={cn(primaryBtn, "sm:ml-auto")}>
            {busy === "send" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Gửi thông báo
          </button>
        </div>
      </form>

      <div className="bg-white p-5 sm:p-7 rounded-[2.5rem] border border-blue-100 shadow-sm space-y-4">
        <h2 className="text-lg font-black text-slate-800">Đã gửi · {p.rows.length}</h2>
        {p.rows.length === 0 ? (
          <p className="text-slate-500 font-semibold py-6 text-center">Chưa có thông báo nào. Soạn thông báo đầu tiên ở trên.</p>
        ) : (
          <ol className="divide-y divide-slate-100" data-testid="announcement-rows">
            {p.rows.map((a) => {
              const isEditing = edit?.id === a.id;
              const isOpen = expanded.has(a.id);
              return (
                <li key={a.id} className="py-4 space-y-2" data-announcement={a.id}>
                  {isEditing && edit ? (
                    <form
                      className="space-y-3"
                      data-testid="announcement-edit-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        saveEdit();
                      }}
                    >
                      <input value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} maxLength={p.titleMax} className={inputCls} aria-label="Tiêu đề" />
                      <textarea value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} maxLength={p.bodyMax} rows={5} className={textareaCls} aria-label="Nội dung" />
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="flex items-center gap-2 text-sm font-bold text-slate-600">
                          <input type="checkbox" checked={edit.pinned} onChange={(e) => setEdit({ ...edit, pinned: e.target.checked })} className="w-4 h-4 accent-blue-600" />
                          Ghim lên đầu
                        </label>
                        <div className="ml-auto flex gap-2">
                          <button type="button" onClick={() => setEdit(null)} disabled={busy !== null} className={secondaryBtn}>
                            Huỷ
                          </button>
                          <button type="submit" disabled={busy !== null || !edit.title.trim() || !edit.body.trim()} className={primaryBtn}>
                            {busy === "edit" ? <Loader2 className="w-4 h-4 animate-spin" /> : null} Lưu
                          </button>
                        </div>
                      </div>
                    </form>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center gap-2">
                        {a.pinned && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                            <Pin className="w-3 h-3" /> Ghim
                          </span>
                        )}
                        <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-700">{a.className ?? "Tất cả lớp"}</span>
                        <span className="text-xs font-semibold text-slate-400">{formatVnDateTime(a.createdAt)}</span>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500">
                          <Eye className="w-3.5 h-3.5" /> Đã xem {a.readCount}/{a.parentCount} phụ huynh
                        </span>
                      </div>
                      <div className="font-extrabold text-slate-800">{a.title}</div>
                      <button type="button" onClick={() => toggleExpand(a.id)} className={cn("block w-full text-left text-sm font-semibold text-slate-600 whitespace-pre-wrap", !isOpen && "line-clamp-3")} aria-expanded={isOpen}>
                        {a.body}
                      </button>
                      <div className="flex gap-2">
                        <button type="button" onClick={() => setEdit({ id: a.id, title: a.title, body: a.body, pinned: a.pinned })} disabled={busy !== null} className="h-10 rounded-xl border-2 border-slate-200 px-3 text-sm font-extrabold text-slate-700 hover:border-blue-300 hover:text-blue-700 disabled:opacity-40 inline-flex items-center gap-2">
                          <Pencil className="w-4 h-4" /> Sửa
                        </button>
                        <button type="button" onClick={() => remove(a)} disabled={busy !== null} className="h-10 rounded-xl border-2 border-rose-200 px-3 text-sm font-extrabold text-rose-600 hover:bg-rose-50 disabled:opacity-40 inline-flex items-center gap-2">
                          {busy === `del-${a.id}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />} Xoá
                        </button>
                      </div>
                    </>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
}
