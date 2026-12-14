"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, LogOut, MessageSquareText, ShieldAlert, Smartphone, UserPlus, Users, Wallet, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { addParentByPhoneAction, logoutParentDevicesAction, setCanViewBillingAction, unblockDeviceAction, unlinkParentAction } from "@/actions/parent";
import { MAX_PARENTS_PER_CHILD, RELATIONS } from "@/lib/parent/shared";
import { formatDMY, vnDay } from "@/shared/vn-date";
import { RemarkDialog } from "./RemarkDialog";

interface ParentRow {
  parentId: string;
  name: string;
  relation: string;
  phoneMasked: string;
  createdAt: string;
  /** Đợt 4: được xem học phí trong app */
  canViewBilling: boolean;
  /** Số máy đang đăng nhập app */
  activeDevices?: number;
  /** ISO */
  lastUsedAt?: string | null;
  /** Máy đang đăng nhập: tên + lần dùng gần nhất (ISO) */
  devices?: { name: string | null; lastUsedAt: string }[];
}
/** Máy vừa đăng nhập tài khoản học sinh vừa mở / thử mở app phụ huynh (PLAN-dang-nhap-sdt mục 7.4) */
interface SharedDeviceRow {
  deviceHash: string;
  deviceName: string | null;
  parents: string[];
  lastSeenAt: string;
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
  sharedDevices?: SharedDeviceRow[];
}

/** "hôm nay" / "hôm qua" / "dd/mm/yyyy" theo giờ VN */
function dayLabel(iso: string): string {
  const d = vnDay(new Date(iso));
  if (d === vnDay()) return "hôm nay";
  if (d === vnDay(Date.now() - 86_400_000)) return "hôm qua";
  return formatDMY(d);
}

/**
 * Trang Phụ huynh (PLAN mục 8.4, PLAN-dang-nhap-sdt 13/12/2026): chọn lớp → mỗi học sinh có phụ huynh đã liên kết (tên, quan hệ,
 * SĐT che giữa, số máy đang dùng app). [Thêm phụ huynh] nhập SĐT → phụ huynh mở app gõ số là vào. [Đăng xuất các máy], [Gỡ].
 */
export function ParentsManager(p: { classes: { id: string; name: string }[]; classId: string | null; students: StudentRow[]; contactPhone: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [adding, setAdding] = useState<StudentRow | null>(null);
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
  const doUnlink = (s: StudentRow, pr: ParentRow) =>
    run(`unlink-${pr.parentId}-${s.id}`, async () => {
      if (!confirm(`Gỡ ${pr.name} (${pr.relation}) khỏi ${s.name}?\nPhụ huynh sẽ không xem được ${s.name} nữa cho tới khi thầy thêm lại số.`)) return;
      const r = await unlinkParentAction(pr.parentId, s.id);
      if (!r.success) return void toast.error(r.error);
      toast.success("Đã gỡ.");
      router.refresh();
    });
  const logoutAll = (pr: ParentRow) =>
    run(`logout-${pr.parentId}`, async () => {
      if (!confirm(`Đăng xuất ${pr.name} khỏi mọi máy?\nPhụ huynh mở app gõ lại số điện thoại là vào lại được.`)) return;
      const r = await logoutParentDevicesAction(pr.parentId);
      if (!r.success) return void toast.error(r.error);
      toast.success("Đã đăng xuất các máy.");
      router.refresh();
    });
  const unblock = (s: StudentRow, d: SharedDeviceRow) =>
    run(`unblock-${d.deviceHash}`, async () => {
      if (!confirm(`Bỏ chặn ${d.deviceName || "máy này"}?\nChỉ bỏ chặn khi đây là máy của bố mẹ. Nếu ${s.name} đăng nhập tài khoản học sinh trên máy này lần nữa, máy sẽ bị chặn lại.`)) return;
      const r = await unblockDeviceAction(d.deviceHash);
      if (!r.success) return void toast.error(r.error);
      toast.success("Đã bỏ chặn. Phụ huynh gõ lại số điện thoại là vào được.");
      router.refresh();
    });

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="bg-white p-6 sm:p-8 rounded-[2.5rem] border border-blue-100 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="flex flex-col gap-2">
          <div className="w-12 h-12 bg-[#2563EB] rounded-2xl flex items-center justify-center text-white shadow-lg shadow-blue-200 mb-1">
            <Users className="w-6 h-6" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-800 uppercase tracking-tight">Phụ huynh</h1>
          <p className="text-slate-500 font-bold uppercase tracking-widest text-xs">Thêm số điện thoại phụ huynh, phụ huynh mở app gõ số là vào</p>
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
            <p className="text-xs font-semibold text-slate-500">Phụ huynh đăng nhập app chỉ bằng số điện thoại. Mỗi con tối đa {MAX_PARENTS_PER_CHILD} phụ huynh.</p>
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
                      {!s.linkable && " · chưa duyệt, chưa thêm phụ huynh được"}
                    </div>
                  </div>
                  <div className="col-start-2 md:col-start-3 min-w-0 space-y-1">
                    {s.parents.length === 0 ? (
                      <span className="text-sm font-semibold text-slate-400">Chưa có phụ huynh</span>
                    ) : (
                      s.parents.map((pr) => (
                        <div key={pr.parentId} className="rounded-xl bg-slate-50/70 px-3 py-2 space-y-1" data-parent={pr.parentId}>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                            <span className="font-bold text-slate-800">{pr.name}</span>
                            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-700">{pr.relation}</span>
                            <span className="text-slate-500 font-semibold tabular-nums">{pr.phoneMasked}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                            <span className={cn("inline-flex items-center gap-1 text-[12px] font-bold min-w-0", pr.activeDevices ? "text-emerald-700" : "text-slate-400")} data-testid="parent-devices">
                              <Smartphone className="w-3.5 h-3.5 shrink-0" />
                              {pr.activeDevices ? (
                                <span className="min-w-0">
                                  Đang dùng app trên {pr.activeDevices} máy
                                  <span className="font-semibold text-slate-500" data-testid="parent-device-names">
                                    {" · "}
                                    {(pr.devices ?? []).map((d) => `${d.name || "máy không rõ tên"} (${dayLabel(d.lastUsedAt)})`).join(", ")}
                                  </span>
                                </span>
                              ) : (
                                "Chưa đăng nhập app"
                              )}
                            </span>
                            {!!pr.activeDevices && (
                              <button onClick={() => logoutAll(pr)} disabled={busy !== null} className="text-[12px] font-bold text-slate-600 hover:text-blue-700 inline-flex items-center gap-1 disabled:opacity-40" data-testid="logout-devices">
                                {busy === `logout-${pr.parentId}` ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LogOut className="w-3.5 h-3.5" />} Đăng xuất các máy
                              </button>
                            )}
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
                            <button onClick={() => doUnlink(s, pr)} disabled={busy !== null} className="text-[12px] font-bold text-rose-600 hover:underline inline-flex items-center gap-1 disabled:opacity-40" data-testid="unlink-parent">
                              {busy === `unlink-${pr.parentId}-${s.id}` ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <X className="w-3.5 h-3.5" />} Gỡ
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                    {(s.sharedDevices ?? []).map((d) => (
                      <div key={d.deviceHash} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] font-semibold text-amber-900" data-testid="shared-device">
                        <span className="inline-flex items-start gap-1.5 min-w-0">
                          <ShieldAlert className="w-4 h-4 shrink-0 mt-px" />
                          <span className="min-w-0">
                            <b>{d.deviceName || "Một máy"}</b> đã đăng nhập tài khoản học sinh này ({dayLabel(d.lastSeenAt)}) và từng dùng số phụ huynh {d.parents.join(", ")}. Máy này đang bị chặn phần phụ huynh.
                          </span>
                        </span>
                        <button onClick={() => unblock(s, d)} disabled={busy !== null} className="font-extrabold text-amber-800 underline underline-offset-2 hover:text-amber-950 disabled:opacity-40 inline-flex items-center gap-1" data-testid="unblock-device">
                          {busy === `unblock-${d.deviceHash}` && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Bỏ chặn máy
                        </button>
                      </div>
                    ))}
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
                      onClick={() => setAdding(s)}
                      disabled={!s.linkable || busy !== null || s.parents.length >= MAX_PARENTS_PER_CHILD}
                      className="h-10 rounded-xl border-2 border-slate-200 px-3 text-sm font-extrabold text-slate-700 hover:border-blue-300 hover:text-blue-700 disabled:opacity-40 inline-flex items-center gap-2"
                      data-testid="add-parent"
                    >
                      <UserPlus className="w-4 h-4" /> Thêm phụ huynh
                    </button>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      {remarkFor && <RemarkDialog student={remarkFor} onClose={() => setRemarkFor(null)} onSaved={() => router.refresh()} />}

      {adding && (
        <AddParentDialog
          student={adding}
          onClose={() => setAdding(null)}
          onDone={(msg) => {
            setAdding(null);
            toast.success(msg);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

/** Hộp thêm phụ huynh: SĐT + quan hệ + tên (không bắt buộc) */
function AddParentDialog({ student, onClose, onDone }: { student: StudentRow; onClose: () => void; onDone: (msg: string) => void }) {
  const [phone, setPhone] = useState("");
  const [relation, setRelation] = useState<string>("Mẹ");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const r = await addParentByPhoneAction(student.id, { phone, relation, name });
      if (!r.success) return void setError(r.error);
      onDone(r.created ? `Đã thêm ${r.name}. Phụ huynh mở app, gõ số điện thoại này là vào.` : `Số này đã có tài khoản (${r.name}), đã gắn thêm ${student.name}.`);
    } finally {
      setSaving(false);
    }
  };
  const input = "h-11 w-full rounded-xl border-2 border-slate-200 bg-white px-3 text-base font-bold text-slate-800 focus:border-blue-400 focus:outline-none";
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Thêm phụ huynh">
      <form
        className="bg-white rounded-3xl p-6 w-full max-w-md shadow-2xl space-y-4"
        data-testid="add-parent-dialog"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="text-lg font-black text-slate-800">Thêm phụ huynh cho {student.name}</div>
        <label className="block space-y-1">
          <span className="text-sm font-bold text-slate-600">Số điện thoại</span>
          <input value={phone} onChange={(e) => { setPhone(e.target.value); setError(null); }} inputMode="tel" autoFocus placeholder="0912 345 678" className={input} data-testid="add-parent-phone" />
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-bold text-slate-600">Là gì của con</span>
          <select value={relation} onChange={(e) => setRelation(e.target.value)} className={input} data-testid="add-parent-relation">
            {RELATIONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-bold text-slate-600">Tên phụ huynh (không bắt buộc)</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Để trống thì app gọi là Mẹ / Bố + tên con" className={input} data-testid="add-parent-name" />
        </label>
        {error && (
          <p className="text-sm font-bold text-rose-600" role="alert" data-testid="add-parent-error">
            {error}
          </p>
        )}
        <p className="text-xs font-semibold text-slate-500">Số đã có tài khoản (phụ huynh của bạn khác) thì chỉ gắn thêm con này. Mỗi khi phụ huynh vào app trên máy mới, thầy nhận chuông báo.</p>
        <div className="flex gap-2 justify-end">
          <button type="button" onClick={onClose} className="h-11 rounded-xl border-2 border-slate-200 px-4 text-sm font-extrabold text-slate-700">
            Huỷ
          </button>
          <button type="submit" disabled={saving || !phone.trim()} className="h-11 rounded-xl bg-[#2563EB] px-4 text-sm font-extrabold text-white inline-flex items-center gap-2 disabled:opacity-40">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />} Thêm
          </button>
        </div>
      </form>
    </div>
  );
}
