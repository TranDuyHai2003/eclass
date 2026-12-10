"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { KeyRound, Loader2, MessageSquareText, Printer, QrCode, Users, Wallet, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { createClassLinkCodesAction, createLinkCodeAction, resetParentPasswordAction, setCanViewBillingAction, unlinkParentAction, type SlipData } from "@/actions/parent";
import { LINK_CODE_TTL_DAYS, MAX_PARENTS_PER_CHILD } from "@/lib/parent/shared";
import { formatDMY, vnDay } from "@/shared/vn-date";
import { openPrintWindow } from "./PrintSlips";
import { RemarkDialog } from "./RemarkDialog";

interface ParentRow {
  parentId: string;
  name: string;
  relation: string;
  phoneMasked: string;
  createdAt: string;
  /** Đợt 4: được xem học phí trong app */
  canViewBilling: boolean;
}
interface StudentRow {
  id: string;
  name: string;
  studentType: "ONLINE" | "OFFLINE";
  linkable: boolean;
  parents: ParentRow[];
  activeCodeUntil: string | null;
  /** Đã có nhận xét tháng này (đợt 2) */
  remarkedThisMonth: boolean;
}

/**
 * Trang Phụ huynh (PLAN mục 8.4): chọn lớp → mỗi học sinh có phụ huynh đã liên kết (tên, quan hệ, SĐT che giữa),
 * [Tạo mã] (hiện phiếu + in), [Gỡ], [Đặt lại mật khẩu] (mật khẩu tạm hiện một lần). [In phiếu cả lớp] tạo mã mới cho cả lớp.
 */
export function ParentsManager(p: { classes: { id: string; name: string }[]; classId: string | null; students: StudentRow[]; contactPhone: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [slip, setSlip] = useState<SlipData | null>(null);
  const [temp, setTemp] = useState<{ name: string; tempPassword: string } | null>(null);
  const [remarkFor, setRemarkFor] = useState<{ id: string; name: string } | null>(null);
  const cls = p.classes.find((c) => c.id === p.classId) ?? null;
  const linked = p.students.filter((s) => s.parents.length > 0).length;

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
    } finally {
      setBusy(null);
    }
  };
  const toggleBilling = (s: StudentRow, pr: ParentRow) =>
    run(`billing-${pr.parentId}-${s.id}`, async () => {
      const r = await setCanViewBillingAction(pr.parentId, s.id, !pr.canViewBilling);
      if (!r.success) return void toast.error(r.error);
      toast.success(pr.canViewBilling ? `${pr.name} sẽ không thấy học phí của ${s.name} nữa.` : `${pr.name} xem được học phí của ${s.name}.`);
      router.refresh();
    });
  const createOne = (s: StudentRow) =>
    run(`code-${s.id}`, async () => {
      const r = await createLinkCodeAction(s.id);
      if (!r.success) return void toast.error(r.error);
      setSlip(r.slip);
      router.refresh();
    });
  const [blockedSlips, setBlockedSlips] = useState<SlipData[] | null>(null);
  const printAll = () =>
    run("print-all", async () => {
      if (!cls) return;
      if (!confirm(`Tạo mã mới cho ${p.students.filter((s) => s.linkable).length} học sinh lớp ${cls.name} và in phiếu?\nMã cũ chưa dùng của các bạn sẽ hết hiệu lực.`)) return;
      const r = await createClassLinkCodesAction(cls.id);
      if (!r.success) return void toast.error(r.error);
      if (r.slips.length === 0) return void toast.error("Lớp chưa có học sinh đã duyệt.");
      if (openPrintWindow(r.slips, p.contactPhone)) setBlockedSlips(null);
      else {
        setBlockedSlips(r.slips); // mã mới đã thay mã cũ — không được để mất
        toast.error("Trình duyệt chặn cửa sổ in — hãy cho phép mở cửa sổ mới rồi bấm \"In lại phiếu vừa tạo\".");
      }
      router.refresh();
    });
  const doUnlink = (s: StudentRow, pr: ParentRow) =>
    run(`unlink-${pr.parentId}-${s.id}`, async () => {
      if (!confirm(`Gỡ ${pr.name} (${pr.relation}) khỏi ${s.name}?\nPhụ huynh sẽ không xem được ${s.name} nữa cho tới khi nhập mã mới.`)) return;
      const r = await unlinkParentAction(pr.parentId, s.id);
      if (!r.success) return void toast.error(r.error);
      toast.success("Đã gỡ.");
      router.refresh();
    });
  const reset = (pr: ParentRow) =>
    run(`reset-${pr.parentId}`, async () => {
      if (!confirm(`Đặt lại mật khẩu cho ${pr.name}?\nMọi máy đang đăng nhập của phụ huynh này sẽ bị đăng xuất.`)) return;
      const r = await resetParentPasswordAction(pr.parentId);
      if (!r.success) return void toast.error(r.error);
      setTemp({ name: r.name, tempPassword: r.tempPassword });
    });

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="bg-white p-6 sm:p-8 rounded-[2.5rem] border border-blue-100 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="flex flex-col gap-2">
          <div className="w-12 h-12 bg-[#2563EB] rounded-2xl flex items-center justify-center text-white shadow-lg shadow-blue-200 mb-1">
            <Users className="w-6 h-6" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-800 uppercase tracking-tight">Phụ huynh</h1>
          <p className="text-slate-500 font-bold uppercase tracking-widest text-xs">Phát phiếu mã để phụ huynh cài app theo dõi con</p>
        </div>
        <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
          <label className="flex items-center gap-2 text-sm font-bold text-slate-600 min-w-0">
            Lớp
            <select
              value={p.classId ?? ""}
              onChange={(e) => start(() => router.push(`/teacher/parents?class=${e.target.value}`))}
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
          <button
            onClick={printAll}
            disabled={!cls || busy !== null || p.students.length === 0}
            className="h-11 rounded-xl bg-[#2563EB] px-4 text-sm font-extrabold text-white shadow-lg shadow-blue-200 hover:bg-blue-700 disabled:opacity-40 inline-flex items-center gap-2"
          >
            {busy === "print-all" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />} In phiếu cả lớp
          </button>
        </div>
      </div>

      {!cls ? (
        <div className="bg-white p-8 rounded-[2.5rem] border border-blue-100 text-slate-500 font-semibold">Chưa có lớp nào.</div>
      ) : (
        <div className={cn("bg-white p-5 sm:p-7 rounded-[2.5rem] border border-blue-100 shadow-sm space-y-4", pending && "opacity-60")}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-black text-slate-800">
              {cls.name} · {p.students.length} học sinh · {linked} bạn đã có phụ huynh
            </h2>
            <p className="text-xs font-semibold text-slate-500">Mã dùng một lần, hết hạn sau {LINK_CODE_TTL_DAYS} ngày. Mỗi con tối đa {MAX_PARENTS_PER_CHILD} phụ huynh.</p>
          </div>
          {p.students.length === 0 ? (
            <p className="text-slate-500 font-semibold py-6 text-center">Lớp chưa có học sinh.</p>
          ) : (
            <ol className="divide-y divide-slate-100" data-testid="parents-rows">
              {p.students.map((s, i) => (
                <li key={s.id} className="py-3 grid grid-cols-[2rem_minmax(0,1fr)] md:grid-cols-[2rem_minmax(12rem,1fr)_minmax(0,2fr)_auto] gap-x-3 gap-y-2 items-start" data-student={s.id}>
                  <span className="text-sm font-bold text-slate-400 text-right pt-1">{i + 1}</span>
                  <div className="min-w-0">
                    <div className="font-extrabold text-slate-800 truncate">{s.name}</div>
                    <div className="text-[11px] font-bold text-slate-500">
                      {s.studentType === "OFFLINE" ? "Học tại lớp" : "Học online"}
                      {!s.linkable && " · chưa duyệt — không tạo được mã"}
                      {s.activeCodeUntil && ` · có mã còn hạn tới ${formatDMY(vnDay(new Date(s.activeCodeUntil)))}`}
                    </div>
                  </div>
                  <div className="col-start-2 md:col-start-3 min-w-0 space-y-1">
                    {s.parents.length === 0 ? (
                      <span className="text-sm font-semibold text-slate-400">Chưa có phụ huynh</span>
                    ) : (
                      s.parents.map((pr) => (
                        <div key={pr.parentId} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm" data-parent={pr.parentId}>
                          <span className="font-bold text-slate-800">{pr.name}</span>
                          <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-700">{pr.relation}</span>
                          <span className="text-slate-500 font-semibold">{pr.phoneMasked}</span>
                          <button onClick={() => reset(pr)} disabled={busy !== null} className="text-[12px] font-bold text-slate-600 hover:text-blue-700 inline-flex items-center gap-1 disabled:opacity-40">
                            <KeyRound className="w-3.5 h-3.5" /> Đặt lại mật khẩu
                          </button>
                          <button
                            onClick={() => toggleBilling(s, pr)}
                            disabled={busy !== null}
                            title={pr.canViewBilling ? "Đang xem được học phí — bấm để ẩn (vd ông bà chỉ xem việc học)" : "Đang ẩn học phí — bấm để cho xem"}
                            className={cn("text-[12px] font-bold inline-flex items-center gap-1 disabled:opacity-40", pr.canViewBilling ? "text-emerald-700 hover:underline" : "text-slate-400 hover:text-slate-700 line-through")}
                            data-testid="billing-toggle"
                            data-on={pr.canViewBilling ? "1" : "0"}
                          >
                            {busy === `billing-${pr.parentId}-${s.id}` ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wallet className="w-3.5 h-3.5" />} Học phí
                          </button>
                          <button onClick={() => doUnlink(s, pr)} disabled={busy !== null} className="text-[12px] font-bold text-rose-600 hover:underline inline-flex items-center gap-1 disabled:opacity-40">
                            <X className="w-3.5 h-3.5" /> Gỡ
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="col-start-2 md:col-start-4 md:justify-self-end flex flex-wrap gap-2">
                    <button
                      onClick={() => setRemarkFor({ id: s.id, name: s.name })}
                      disabled={busy !== null || s.parents.length === 0}
                      title={s.parents.length === 0 ? "Chưa có phụ huynh để nhận" : s.remarkedThisMonth ? "Đã nhận xét tháng này — bấm để xem / sửa" : "Viết nhận xét gửi phụ huynh"}
                      className={cn("h-10 rounded-xl border-2 px-3 text-sm font-extrabold disabled:opacity-40 inline-flex items-center gap-2", s.remarkedThisMonth ? "border-emerald-200 text-emerald-700 hover:bg-emerald-50" : "border-slate-200 text-slate-700 hover:border-blue-300 hover:text-blue-700")}
                      data-testid="remark-open"
                    >
                      <MessageSquareText className="w-4 h-4" /> {s.remarkedThisMonth ? "Đã nhận xét" : "Nhận xét"}
                    </button>
                    <button
                      onClick={() => createOne(s)}
                      disabled={!s.linkable || busy !== null || s.parents.length >= MAX_PARENTS_PER_CHILD}
                      className="h-10 rounded-xl border-2 border-slate-200 px-3 text-sm font-extrabold text-slate-700 hover:border-blue-300 hover:text-blue-700 disabled:opacity-40 inline-flex items-center gap-2"
                    >
                      {busy === `code-${s.id}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <QrCode className="w-4 h-4" />} Tạo mã
                    </button>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      {slip && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Phiếu mã cho phụ huynh">
          <div className="bg-white rounded-3xl p-6 w-full max-w-md shadow-2xl space-y-4" onClick={(e) => e.stopPropagation()} data-testid="slip-dialog">
            <div className="text-xs font-black tracking-[0.15em] text-blue-700 uppercase">Phiếu theo dõi việc học</div>
            <div className="text-lg font-black text-slate-800">
              {slip.studentName}
              {slip.className ? ` · Lớp ${slip.className}` : ""}
            </div>
            <div className="flex gap-4 items-start">
              <div className="w-28 h-28 shrink-0 [&>svg]:w-full [&>svg]:h-full" dangerouslySetInnerHTML={{ __html: slip.qrSvg }} />
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-500">Mã của con</div>
                <div className="inline-block rounded-lg bg-amber-200 px-2 py-1 font-mono text-2xl font-black tracking-[0.15em] text-slate-900" data-testid="slip-code">
                  {slip.code}
                </div>
                <div className="text-xs font-semibold text-slate-500 mt-1">Dùng trước {formatDMY(vnDay(new Date(slip.expiresAt)))} · dùng một lần</div>
              </div>
            </div>
            <p className="text-sm font-semibold text-slate-600">Mã chỉ hiện lần này. Đưa phiếu hoặc đọc mã cho phụ huynh; phụ huynh mở app → Bắt đầu → quét QR hoặc gõ mã.</p>
            <div className="flex gap-2 justify-end">
              <button onClick={() => setSlip(null)} className="h-11 rounded-xl border-2 border-slate-200 px-4 text-sm font-extrabold text-slate-700">
                Đóng
              </button>
              <button onClick={() => openPrintWindow([slip], p.contactPhone) || toast.error("Trình duyệt chặn cửa sổ in.")} className="h-11 rounded-xl bg-[#2563EB] px-4 text-sm font-extrabold text-white inline-flex items-center gap-2">
                <Printer className="w-4 h-4" /> In phiếu
              </button>
            </div>
          </div>
        </div>
      )}

      {remarkFor && <RemarkDialog student={remarkFor} onClose={() => setRemarkFor(null)} onSaved={() => router.refresh()} />}

      {temp && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Mật khẩu tạm">
          <div className="bg-white rounded-3xl p-6 w-full max-w-md shadow-2xl space-y-3" onClick={(e) => e.stopPropagation()} data-testid="temp-dialog">
            <div className="text-lg font-black text-slate-800">Mật khẩu tạm cho {temp.name}</div>
            <div className="inline-block rounded-lg bg-amber-200 px-3 py-1 font-mono text-2xl font-black tracking-[0.15em]" data-testid="temp-password">
              {temp.tempPassword}
            </div>
            <p className="text-sm font-semibold text-slate-600">Chỉ hiện lần này. Đọc cho phụ huynh; đăng nhập xong app sẽ bắt đặt mật khẩu mới. Các máy đang đăng nhập đã bị đăng xuất.</p>
            <div className="flex justify-end">
              <button onClick={() => setTemp(null)} className="h-11 rounded-xl bg-[#2563EB] px-4 text-sm font-extrabold text-white">
                Đã ghi lại
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
