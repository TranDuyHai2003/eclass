"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Loader2, Split, Trash2, Undo2, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";
import { deleteFeeAction, markFeePaidAction, recordFeePaymentAction, setFeesAction } from "@/actions/parent-app";
import type { ClassFeeRow, FeeStatus } from "@/lib/parent-app/fees";
import { formatDMY, formatMonth, formatVnDateTime } from "@/shared/vn-date";

interface Props {
  classes: { id: string; name: string }[];
  classId: string | null;
  month: string;
  rows: ClassFeeRow[];
  noteMax: number;
}

/** Bản client của fmtVnd trong lib/parent-app/fees.ts (lib đó kéo prisma nên không import được vào client) */
const fmtVnd = (n: number) => `${n.toLocaleString("vi-VN")} ₫`;

const STATUS: Record<FeeStatus, { label: string; cls: string }> = {
  paid: { label: "Đã đóng", cls: "bg-emerald-100 text-emerald-800" },
  due_soon: { label: "Sắp hạn", cls: "bg-amber-100 text-amber-800" },
  overdue: { label: "Quá hạn", cls: "bg-rose-100 text-rose-700" },
  unpaid: { label: "Chưa đóng", cls: "bg-slate-100 text-slate-600" },
};

const inputCls = "h-11 w-full rounded-xl border-2 border-slate-200 bg-white px-3 text-base font-extrabold text-slate-800 focus:border-blue-400 focus:outline-none";
const primaryBtn = "h-11 rounded-xl bg-[#2563EB] px-4 text-sm font-extrabold text-white shadow-lg shadow-blue-200 hover:bg-blue-700 disabled:opacity-40 inline-flex items-center gap-2";
const smallBtn = "h-9 rounded-xl border-2 px-3 text-[12px] font-extrabold disabled:opacity-40 inline-flex items-center gap-1";

/**
 * Học phí: lớp + tháng ở URL (?class=&month=), dòng tóm tắt, form ghi hàng loạt cho các bạn đã chọn, bảng từng học sinh
 * với chip trạng thái và nút Đã đóng / Nhận một phần / Bỏ đánh dấu / Xoá. Phụ huynh chỉ xem trong app, không thanh toán trong app.
 */
export function FeesManager(p: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [amount, setAmount] = useState("");
  const [dueDay, setDueDay] = useState("");
  const [note, setNote] = useState("");
  /** Học sinh đang mở ô "Nhận một phần" */
  const [partialFor, setPartialFor] = useState<string | null>(null);

  const cls = p.classes.find((c) => c.id === p.classId) ?? null;
  const withFee = p.rows.filter((r) => r.fee);
  const paidCount = withFee.filter((r) => r.fee!.status === "paid").length;
  const remaining = withFee.reduce((s, r) => s + Math.max(0, r.fee!.amount - r.fee!.paidAmount), 0);
  const amountNum = Number(amount);
  const amountOk = amount.trim() !== "" && Number.isInteger(amountNum) && amountNum > 0;
  const allSelected = p.rows.length > 0 && p.rows.every((r) => selected.has(r.studentId));

  const navigate = (next: { class?: string; month?: string }) => {
    const q = new URLSearchParams();
    q.set("class", next.class ?? p.classId ?? "");
    q.set("month", next.month ?? p.month);
    start(() => router.push(`/teacher/fees?${q.toString()}`));
  };
  const run = async (key: string, fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(key);
    try {
      await fn();
    } finally {
      setBusy(null);
    }
  };
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(p.rows.map((r) => r.studentId)));

  const submit = () =>
    run("set", async () => {
      if (selected.size === 0) return void toast.error("Chưa chọn học sinh.");
      if (!amountOk) return void toast.error("Số tiền chưa đúng (nhập số nguyên đồng, vd 1500000).");
      if (!confirm(`Ghi ${fmtVnd(amountNum)} cho ${selected.size} học sinh, phụ huynh được báo?`)) return;
      const r = await setFeesAction({ studentIds: [...selected], month: p.month, amount: amountNum, dueDay: dueDay || null, note: note.trim() || null });
      if (!r.success) return void toast.error(r.error);
      toast.success(r.message);
      setSelected(new Set());
      router.refresh();
    });
  const markPaid = (row: ClassFeeRow, paid: boolean) =>
    run(`paid-${row.studentId}`, async () => {
      if (!row.fee) return;
      if (paid && !confirm(`Ghi nhận ${row.name} đã đóng ${fmtVnd(row.fee.amount)} ${formatMonth(p.month).toLowerCase()}? Phụ huynh được báo.`)) return;
      if (!paid && !confirm(`Bỏ ghi nhận ${fmtVnd(row.fee.paidAmount)} đã đóng của ${row.name}? Số đã đóng về 0.`)) return;
      const r = await markFeePaidAction(row.fee.id, paid);
      if (!r.success) return void toast.error(r.error);
      toast.success(r.message);
      router.refresh();
    });
  const payPartial = (row: ClassFeeRow, received: number) =>
    run(`paid-${row.studentId}`, async () => {
      if (!row.fee) return;
      const r = await recordFeePaymentAction(row.fee.id, received, row.fee.paidAmount);
      if (r.success) {
        toast.success(r.message);
        setPartialFor(null);
      } else toast.error(r.error);
      router.refresh(); // lỗi "vừa được cập nhật ở nơi khác" cũng cần tải lại số mới
    });
  const remove = (row: ClassFeeRow) =>
    run(`del-${row.studentId}`, async () => {
      if (!row.fee) return;
      if (!confirm(`Xoá khoản phí ${formatMonth(p.month).toLowerCase()} của ${row.name}?`)) return;
      const r = await deleteFeeAction(row.fee.id);
      if (!r.success) return void toast.error(r.error);
      toast.success(r.message);
      router.refresh();
    });

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="bg-white p-6 sm:p-8 rounded-[2.5rem] border border-blue-100 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="flex flex-col gap-2">
          <div className="w-12 h-12 bg-[#2563EB] rounded-2xl flex items-center justify-center text-white shadow-lg shadow-blue-200 mb-1">
            <Wallet className="w-6 h-6" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-800 uppercase tracking-tight">Học phí</h1>
          <p className="text-slate-500 font-bold uppercase tracking-widest text-xs">Ghi nhận và nhắc học phí theo tháng · phụ huynh xem trong app, không thanh toán trong app</p>
        </div>
        <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
          <label className="flex items-center gap-2 text-sm font-bold text-slate-600 min-w-0">
            Lớp
            <select
              value={p.classId ?? ""}
              onChange={(e) => navigate({ class: e.target.value })}
              className="h-11 min-w-0 max-w-full flex-1 rounded-xl border-2 border-slate-200 bg-white px-3 text-base font-extrabold text-slate-800 focus:border-blue-400 focus:outline-none"
              aria-label="Chọn lớp"
            >
              {p.classes.length === 0 && <option value="">Chưa có lớp</option>}
              {p.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm font-bold text-slate-600 min-w-0">
            Tháng
            <input
              type="month"
              value={p.month}
              onChange={(e) => e.target.value && navigate({ month: e.target.value })}
              className="h-11 rounded-xl border-2 border-slate-200 bg-white px-3 text-base font-extrabold text-slate-800 focus:border-blue-400 focus:outline-none"
              aria-label="Chọn tháng"
              data-testid="fees-month"
            />
          </label>
        </div>
      </div>

      {!cls ? (
        <div className="bg-white p-8 rounded-[2.5rem] border border-blue-100 text-slate-500 font-semibold">Chưa có lớp nào.</div>
      ) : (
        <>
          <form
            className={cn("bg-white p-5 sm:p-7 rounded-[2.5rem] border border-blue-100 shadow-sm space-y-4", pending && "opacity-60")}
            data-testid="fee-form"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-black text-slate-800">
                Đặt học phí {formatMonth(p.month).toLowerCase()} cho các bạn đã chọn
              </h2>
              <p className="text-xs font-semibold text-slate-500">Đã chọn {selected.size}/{p.rows.length} · bạn đã có phí tháng này thì chỉ đổi số tiền / hạn / ghi chú</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <label className="block space-y-1">
                <span className="text-sm font-bold text-slate-600">Số tiền (đồng)</span>
                <input type="number" inputMode="numeric" min={1} step={1} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="1500000" className={inputCls} name="amount" />
                <span className="block text-xs font-semibold text-slate-500 min-h-4" data-testid="fee-amount-preview">
                  {amountOk ? fmtVnd(amountNum) : " "}
                </span>
              </label>
              <label className="block space-y-1">
                <span className="text-sm font-bold text-slate-600">Hạn đóng (không bắt buộc)</span>
                <input type="date" value={dueDay} onChange={(e) => setDueDay(e.target.value)} className={inputCls} name="dueDay" />
              </label>
              <label className="block space-y-1">
                <span className="text-sm font-bold text-slate-600">Ghi chú</span>
                <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={p.noteMax} placeholder="Vd: đóng trực tiếp cho thầy" className={inputCls} name="note" />
              </label>
            </div>
            <div className="flex justify-end">
              <button type="submit" disabled={busy !== null || selected.size === 0 || !amountOk} className={primaryBtn}>
                {busy === "set" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wallet className="w-4 h-4" />} Ghi học phí
              </button>
            </div>
          </form>

          <div className={cn("bg-white p-5 sm:p-7 rounded-[2.5rem] border border-blue-100 shadow-sm space-y-4", pending && "opacity-60")}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-black text-slate-800">
                {cls.name} · {formatMonth(p.month)}
              </h2>
              <p className="text-sm font-bold text-slate-600" data-testid="fees-summary">
                {paidCount}/{withFee.length} đã đóng · còn thiếu {fmtVnd(remaining)}
              </p>
            </div>
            {p.rows.length === 0 ? (
              <p className="text-slate-500 font-semibold py-6 text-center">Lớp chưa có học sinh học tại lớp.</p>
            ) : (
              <>
                <label className="flex items-center gap-2 text-sm font-bold text-slate-600">
                  <input type="checkbox" checked={allSelected} onChange={toggleAll} className="w-4 h-4 accent-blue-600" data-testid="fees-select-all" />
                  Chọn tất cả
                </label>
                <ol className="divide-y divide-slate-100" data-testid="fees-rows">
                  {p.rows.map((row, i) => {
                    const f = row.fee;
                    return (
                      <li key={row.studentId} className="py-3 grid grid-cols-[1.25rem_2rem_minmax(0,1fr)] md:grid-cols-[1.25rem_2rem_minmax(10rem,1fr)_8rem_7rem_minmax(7rem,auto)_auto] gap-x-3 gap-y-2 items-center" data-student={row.studentId}>
                        <input type="checkbox" checked={selected.has(row.studentId)} onChange={() => toggle(row.studentId)} className="w-4 h-4 accent-blue-600" aria-label={`Chọn ${row.name}`} />
                        <span className="text-sm font-bold text-slate-400 text-right">{i + 1}</span>
                        <div className="min-w-0">
                          <div className="font-extrabold text-slate-800 truncate">{row.name}</div>
                          {f?.note && <div className="text-[11px] font-semibold text-slate-500 truncate">{f.note}</div>}
                          {f && f.status !== "paid" && f.paidAmount > 0 && (
                            <div className="text-[11px] font-bold text-blue-700" data-testid="fee-partial">
                              Đã nhận {fmtVnd(f.paidAmount)} · còn thiếu {fmtVnd(f.amount - f.paidAmount)}
                            </div>
                          )}
                        </div>
                        <div className="col-start-3 md:col-start-4 text-sm font-extrabold text-slate-800">{f ? fmtVnd(f.amount) : <span className="text-slate-400 font-semibold">Chưa đặt</span>}</div>
                        <div className="col-start-3 md:col-start-5 text-sm font-semibold text-slate-600">{f ? (f.dueDay ? `Hạn ${formatDMY(f.dueDay)}` : "Không hạn") : "—"}</div>
                        <div className="col-start-3 md:col-start-6">
                          {f ? (
                            <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold", STATUS[f.status].cls)} data-status={f.status}>
                              {STATUS[f.status].label}
                              {f.status === "paid" && f.paidAt && <span className="font-semibold opacity-80">· {formatVnDateTime(f.paidAt)}</span>}
                            </span>
                          ) : (
                            <span className="text-sm font-semibold text-slate-400">—</span>
                          )}
                        </div>
                        <div className="col-start-3 md:col-start-7 flex flex-wrap gap-2 md:justify-end">
                          {f && f.status !== "paid" && (
                            <button type="button" onClick={() => markPaid(row, true)} disabled={busy !== null} className={cn(smallBtn, "border-emerald-200 text-emerald-700 hover:bg-emerald-50")}>
                              {busy === `paid-${row.studentId}` ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />} Đã đóng
                            </button>
                          )}
                          {f && f.status !== "paid" && (
                            <button type="button" onClick={() => setPartialFor(partialFor === row.studentId ? null : row.studentId)} aria-expanded={partialFor === row.studentId} disabled={busy !== null} className={cn(smallBtn, "border-blue-200 text-blue-700 hover:bg-blue-50")}>
                              <Split className="w-3.5 h-3.5" /> Nhận một phần
                            </button>
                          )}
                          {f && f.paidAmount > 0 && (
                            <button type="button" onClick={() => markPaid(row, false)} disabled={busy !== null} className={cn(smallBtn, "border-slate-200 text-slate-600 hover:border-blue-300 hover:text-blue-700")}>
                              {busy === `paid-${row.studentId}` ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Undo2 className="w-3.5 h-3.5" />} Bỏ đánh dấu
                            </button>
                          )}
                          {f && (
                            <button type="button" onClick={() => remove(row)} disabled={busy !== null} className={cn(smallBtn, "border-rose-200 text-rose-600 hover:bg-rose-50")}>
                              {busy === `del-${row.studentId}` ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />} Xoá
                            </button>
                          )}
                        </div>
                        {f && f.status !== "paid" && partialFor === row.studentId && (
                          <div className="col-[3/-1]">
                            <PartialPaymentForm remaining={f.amount - f.paidAmount} busy={busy === `paid-${row.studentId}`} onCancel={() => setPartialFor(null)} onSubmit={(received) => payPartial(row, received)} />
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** Ô nhập số tiền thực nhận khi gia đình đóng thiếu */
function PartialPaymentForm({ remaining, busy, onSubmit, onCancel }: { remaining: number; busy: boolean; onSubmit: (received: number) => void; onCancel: () => void }) {
  const [value, setValue] = useState("");
  const n = Number(value);
  const ok = value.trim() !== "" && Number.isInteger(n) && n > 0 && n <= remaining;
  return (
    <form
      className="space-y-1.5"
      data-testid="fee-partial-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok && !busy) onSubmit(n);
      }}
    >
      <div className="flex flex-wrap gap-2">
        <input type="number" inputMode="numeric" min={1} max={remaining} step={1} value={value} onChange={(e) => setValue(e.target.value)} placeholder="Số tiền nhận được" aria-label="Số tiền nhận được (đồng)" className={cn(inputCls, "w-auto min-w-0 flex-1")} name="received" autoFocus />
        <button type="submit" disabled={!ok || busy} className={primaryBtn}>
          {busy && <Loader2 className="w-4 h-4 animate-spin" />} Ghi
        </button>
        <button type="button" onClick={onCancel} disabled={busy} className={cn(smallBtn, "h-11 border-slate-200 text-slate-600 hover:bg-slate-50")}>
          Huỷ
        </button>
      </div>
      <p className={cn("text-xs font-semibold", n > remaining ? "text-rose-600" : "text-slate-500")}>
        {n > remaining ? `Nhiều hơn số còn thiếu (${fmtVnd(remaining)}).` : ok ? `Ghi ${fmtVnd(n)} · còn thiếu ${fmtVnd(remaining - n)}` : `Còn thiếu ${fmtVnd(remaining)}`}
      </p>
    </form>
  );
}
