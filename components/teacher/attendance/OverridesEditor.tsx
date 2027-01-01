"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarOff, CalendarPlus, Loader2, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { createOverrideAction, deleteOverrideAction } from "@/actions/parent-app";
import type { OverrideRow } from "@/lib/parent-app/overrides";
import { OVERRIDE_NOTE_MAX } from "@/lib/parent-app/shared";
import { addDays, formatWeekdayDM } from "@/shared/vn-date";

/**
 * Nghỉ một ngày / học bù (đợt 2): áp dụng cho lớp đang chọn hoặc mọi lớp. Trong 14 ngày tới → phụ huynh được báo đẩy;
 * app luôn thấy trên lịch tháng và "buổi tới".
 */
export function OverridesEditor(p: { classId: string; className: string; classes: { id: string; name: string }[]; overrides: OverrideRow[]; today: string }) {
  const router = useRouter();
  const [kind, setKind] = useState<"CANCELLED" | "EXTRA">("CANCELLED");
  const [day, setDay] = useState(addDays(p.today, 1));
  const [scope, setScope] = useState<"one" | "all">("one");
  const [startTime, setStartTime] = useState("19:00");
  const [endTime, setEndTime] = useState("21:00");
  const [mode, setMode] = useState<"OFFLINE" | "ONLINE">("OFFLINE");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const submit = async () => {
    if (busy) return;
    const target = scope === "all" ? `tất cả ${p.classes.length} lớp` : `lớp ${p.className}`;
    const what = kind === "CANCELLED" ? `Báo nghỉ ${formatWeekdayDM(day)}` : `Thêm buổi học bù ${formatWeekdayDM(day)} ${startTime}–${endTime}`;
    if (!confirm(`${what} cho ${target}?${day <= addDays(p.today, 14) ? "\nPhụ huynh sẽ nhận thông báo." : ""}`)) return;
    setBusy("create");
    try {
      const r = await createOverrideAction({ classIds: scope === "all" ? [] : [p.classId], day, kind, startTime, endTime, mode, note: note || null });
      if (!r.success) return void toast.error(r.error);
      toast.success(r.message);
      setNote("");
      router.refresh();
    } finally {
      setBusy(null);
    }
  };
  const remove = async (o: OverrideRow) => {
    if (busy) return;
    if (!confirm(`Xoá ${o.kind === "CANCELLED" ? "ngày nghỉ" : "buổi học bù"} ${formatWeekdayDM(o.day)} của lớp ${o.className}?\nPhụ huynh không được báo lại — hãy nhắn nếu cần.`)) return;
    setBusy(o.id);
    try {
      const r = await deleteOverrideAction(o.id);
      if (!r.success) return void toast.error(r.error);
      toast.success(r.message);
      router.refresh();
    } finally {
      setBusy(null);
    }
  };

  const input = "h-11 rounded-xl border-2 border-slate-200 bg-white px-3 text-base font-bold text-slate-800 focus:border-blue-400 focus:outline-none";
  const upcoming = p.overrides.filter((o) => o.day >= p.today);
  const past = p.overrides.filter((o) => o.day < p.today);
  const Row = (o: OverrideRow) => (
    <li key={o.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-slate-50 px-4 py-3" data-override={o.id} data-kind={o.kind}>
      <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", o.kind === "CANCELLED" ? "bg-rose-100 text-rose-700" : "bg-emerald-100 text-emerald-700")}>{o.kind === "CANCELLED" ? "Nghỉ" : "Học bù"}</span>
      <span className="font-extrabold text-slate-800">{formatWeekdayDM(o.day)}</span>
      {o.kind === "EXTRA" && (
        <span className="text-sm font-semibold text-slate-600">
          {o.startTime}–{o.endTime} · {o.mode === "ONLINE" ? "online" : "tại lớp"}
        </span>
      )}
      <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700">{o.className}</span>
      {o.note && <span className="text-sm font-semibold text-slate-500">{o.note}</span>}
      <button onClick={() => remove(o)} disabled={busy !== null} className="ml-auto h-9 w-9 rounded-xl text-rose-600 hover:bg-rose-50 flex items-center justify-center disabled:opacity-40" aria-label={`Xoá ngoại lệ ${o.day}`}>
        {busy === o.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
      </button>
    </li>
  );

  return (
    <div className="bg-white p-5 sm:p-7 rounded-3xl border border-blue-100 shadow-sm space-y-5" data-testid="overrides-editor">
      <div>
        <h2 className="text-lg font-extrabold text-slate-800">Nghỉ một ngày · Học bù</h2>
        <p className="text-sm font-semibold text-slate-500">Lịch tuần giữ nguyên; chỉ ngày này thay đổi. Phụ huynh thấy trên lịch trong app và được báo nếu trong 14 ngày tới.</p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[auto_auto_1fr] items-end" data-testid="override-form">
        <div className="flex rounded-2xl bg-slate-100 p-1 w-fit" role="radiogroup" aria-label="Loại">
          {(
            [
              { id: "CANCELLED", label: "Nghỉ", icon: CalendarOff },
              { id: "EXTRA", label: "Học bù", icon: CalendarPlus },
            ] as const
          ).map((k) => (
            <button key={k.id} role="radio" aria-checked={kind === k.id} onClick={() => setKind(k.id)} className={cn("flex items-center gap-2 rounded-xl px-4 h-10 text-sm font-semibold", kind === k.id ? "bg-white text-blue-700 shadow-sm" : "text-slate-500")}>
              <k.icon className="w-4 h-4" /> {k.label}
            </button>
          ))}
        </div>
        <label className="flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-500">
          Ngày
          <input type="date" value={day} min={p.today} onChange={(e) => e.target.value && setDay(e.target.value)} className={cn(input, "w-full min-w-0")} aria-label="Ngày ngoại lệ" />
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-xs font-semibold text-slate-500">
          Áp dụng cho
          <select value={scope} onChange={(e) => setScope(e.target.value as "one" | "all")} className={cn(input, "w-full min-w-0")} aria-label="Phạm vi">
            <option value="one">Lớp {p.className}</option>
            <option value="all">Tất cả lớp ({p.classes.length})</option>
          </select>
        </label>
        {kind === "EXTRA" && (
          <>
            <label className="flex items-center gap-2 text-sm font-semibold text-slate-500">
              từ <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className={input} aria-label="Giờ bắt đầu học bù" />
            </label>
            <label className="flex items-center gap-2 text-sm font-semibold text-slate-500">
              đến <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} className={input} aria-label="Giờ kết thúc học bù" />
            </label>
            <select value={mode} onChange={(e) => setMode(e.target.value as "OFFLINE" | "ONLINE")} className={input} aria-label="Hình thức học bù">
              <option value="OFFLINE">Tại lớp</option>
              <option value="ONLINE">Online</option>
            </select>
          </>
        )}
        <input value={note} maxLength={OVERRIDE_NOTE_MAX} onChange={(e) => setNote(e.target.value)} placeholder="Lý do / ghi chú cho phụ huynh (tuỳ chọn)" className={cn(input, "lg:col-span-2 placeholder:font-normal")} aria-label="Ghi chú" />
        <button onClick={submit} disabled={busy !== null} className="h-11 rounded-xl bg-[#324FD6] px-5 text-sm font-semibold text-white shadow-lg shadow-blue-200 hover:bg-blue-700 disabled:opacity-40 inline-flex items-center justify-center gap-2" data-testid="override-submit">
          {busy === "create" ? <Loader2 className="w-4 h-4 animate-spin" /> : kind === "CANCELLED" ? <CalendarOff className="w-4 h-4" /> : <CalendarPlus className="w-4 h-4" />}
          {kind === "CANCELLED" ? "Báo nghỉ" : "Thêm buổi bù"}
        </button>
      </div>

      {upcoming.length === 0 ? (
        <p className="text-slate-500 font-semibold">Chưa có ngày nghỉ / học bù sắp tới cho lớp {p.className}.</p>
      ) : (
        <ul className="space-y-2" data-testid="override-rows">
          {upcoming.map(Row)}
        </ul>
      )}
      {past.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-semibold text-slate-600">Đã qua (7 ngày gần đây)</summary>
          <ul className="space-y-2 mt-2 opacity-70">{past.map(Row)}</ul>
        </details>
      )}
    </div>
  );
}
