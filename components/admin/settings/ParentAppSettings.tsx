"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Save, Smartphone } from "lucide-react";
import { saveParentAppConfigAction } from "@/actions/parent";
import { normalizeParentAppConfig, type ParentAppConfig } from "@/lib/parent/app-config-shared";

/** Cài đặt app phụ huynh (PLAN L11): liên hệ, ghi chú lịch, bảo trì, phiên bản. Chỉ admin. */
export function ParentAppSettings({ initial }: { initial: ParentAppConfig }) {
  const router = useRouter();
  const [f, setF] = useState({ ...initial, contactZalo: initial.contactZalo ?? "", scheduleNotice: initial.scheduleNotice ?? "", maintenanceMessage: initial.maintenanceMessage ?? "", bankCode: initial.bankCode ?? "", bankAccount: initial.bankAccount ?? "", accountHolder: initial.accountHolder ?? "" });
  const [saving, setSaving] = useState(false);
  const check = normalizeParentAppConfig(f);
  const dirty = JSON.stringify(check.ok ? check.data : null) !== JSON.stringify(initial);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));

  const save = async () => {
    if (!check.ok || saving) return;
    setSaving(true);
    try {
      const r = await saveParentAppConfigAction(f);
      if (!r.success) return void toast.error(r.error);
      toast.success(r.message);
      router.refresh();
    } finally {
      setSaving(false);
    }
  };
  const input = "h-11 w-full rounded-xl border-2 border-slate-200 bg-white px-3 text-base font-semibold text-slate-800 focus:border-blue-400 focus:outline-none";
  const label = "text-xs font-black uppercase tracking-widest text-slate-500";
  return (
    <section className="bg-white p-6 sm:p-8 rounded-[2.5rem] border border-blue-100 shadow-sm space-y-6" data-testid="parent-app-settings">
      <div className="space-y-1">
        <h2 className="text-xl font-black text-slate-800 flex items-center gap-2">
          <Smartphone className="w-5 h-5 text-[#2563EB]" /> Cài đặt app phụ huynh
        </h2>
        <p className="text-sm font-medium text-slate-500">App đọc các giá trị này mỗi lần mở. Đổi ở đây là app thấy ngay, không cần cập nhật app.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="space-y-1.5">
          <label className={label} htmlFor="pa-phone">Số điện thoại liên hệ thầy</label>
          <input id="pa-phone" value={f.contactPhone} onChange={(e) => set("contactPhone", e.target.value)} className={input} placeholder="024 8999 8668" />
          <p className="text-xs text-slate-500">Hiện ở nút &quot;Gọi thầy&quot; trong app.</p>
        </div>
        <div className="space-y-1.5">
          <label className={label} htmlFor="pa-zalo">Zalo (số hoặc link, để trống nếu không dùng)</label>
          <input id="pa-zalo" value={f.contactZalo} onChange={(e) => set("contactZalo", e.target.value)} className={input} placeholder="0912 345 678 hoặc https://zalo.me/…" />
        </div>
        <div className="space-y-1.5 md:col-span-2">
          <label className={label} htmlFor="pa-notice">Ghi chú lịch học (hiện trên dòng &quot;Buổi tới&quot;)</label>
          <input id="pa-notice" value={f.scheduleNotice} onChange={(e) => set("scheduleNotice", e.target.value)} className={input} placeholder="Ví dụ: Nghỉ Tết 25/01–02/02" maxLength={300} />
        </div>
        <div className="space-y-1.5">
          <label className={label} htmlFor="pa-min">Phiên bản tối thiểu (thấp hơn phải cập nhật)</label>
          <input id="pa-min" value={f.minVersion} onChange={(e) => set("minVersion", e.target.value)} className={input} placeholder="1.0.0" />
        </div>
        <div className="space-y-1.5">
          <label className={label} htmlFor="pa-latest">Phiên bản mới nhất (thấp hơn chỉ nhắc nhẹ)</label>
          <input id="pa-latest" value={f.latestVersion} onChange={(e) => set("latestVersion", e.target.value)} className={input} placeholder="1.0.0" />
        </div>
        <div className="md:col-span-2 rounded-2xl border-2 border-amber-200 bg-amber-50 p-4 space-y-3">
          <label className="flex items-center gap-3 font-extrabold text-amber-900 cursor-pointer">
            <input type="checkbox" checked={f.maintenance} onChange={(e) => set("maintenance", e.target.checked)} className="w-5 h-5 accent-amber-600" />
            Bật chế độ bảo trì (app chặn dùng, vẫn xem được dữ liệu đã lưu)
          </label>
          <input value={f.maintenanceMessage} onChange={(e) => set("maintenanceMessage", e.target.value)} className={input} placeholder="Lời nhắn cho phụ huynh, ví dụ: App đang được nâng cấp, quay lại sau 30 phút" maxLength={300} />
        </div>
        <div className="md:col-span-2 rounded-2xl border-2 border-emerald-200 bg-emerald-50/60 p-4 space-y-3" data-testid="bank-settings">
          <p className="font-extrabold text-emerald-900">Tài khoản nhận học phí (Đợt 4)</p>
          <p className="text-xs text-slate-600">Điền đủ ba ô thì app hiện mã VietQR + nội dung chuyển khoản chuẩn cho từng khoản phí (ảnh QR lấy từ img.vietqr.io, không cần tài khoản dịch vụ). Để trống cả ba thì app chỉ ghi &quot;đóng trực tiếp cho thầy&quot;.</p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className={label} htmlFor="pa-bank">Ngân hàng (mã ngắn)</label>
              <input id="pa-bank" value={f.bankCode} onChange={(e) => set("bankCode", e.target.value)} className={input} placeholder="MB" maxLength={20} />
            </div>
            <div className="space-y-1">
              <label className={label} htmlFor="pa-account">Số tài khoản</label>
              <input id="pa-account" value={f.bankAccount} onChange={(e) => set("bankAccount", e.target.value)} className={input} placeholder="0123456789" inputMode="numeric" maxLength={30} />
            </div>
            <div className="space-y-1">
              <label className={label} htmlFor="pa-holder">Tên chủ tài khoản</label>
              <input id="pa-holder" value={f.accountHolder} onChange={(e) => set("accountHolder", e.target.value)} className={input} placeholder="TRAN DUY HAI" maxLength={80} />
            </div>
          </div>
        </div>
        <label className="md:col-span-2 flex items-center gap-3 text-sm font-bold text-slate-700 cursor-pointer">
          <input type="checkbox" checked={f.attendanceOnline} onChange={(e) => set("attendanceOnline", e.target.checked)} className="w-5 h-5 accent-blue-600" />
          Điểm danh cả buổi online (dự phòng, đợt này chưa dùng)
        </label>
      </div>

      {!check.ok && <p className="text-sm font-bold text-rose-600">{check.error}</p>}
      <div className="flex justify-end">
        <button onClick={save} disabled={saving || !check.ok || !dirty} className="h-12 rounded-2xl bg-[#2563EB] px-6 text-base font-extrabold text-white shadow-lg shadow-blue-200 hover:bg-blue-700 disabled:opacity-40 disabled:shadow-none inline-flex items-center gap-2">
          {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
          {saving ? "Đang lưu…" : "Lưu cài đặt"}
        </button>
      </div>
    </section>
  );
}
