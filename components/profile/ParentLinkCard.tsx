"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, QrCode, Smartphone, X } from "lucide-react";
import { createMyLinkCodeAction, unlinkMyParentAction } from "@/actions/parent";
import { LINK_CODE_TTL_DAYS } from "@/lib/parent/shared";
import { formatDMY, vnDay } from "@/shared/vn-date";

interface ParentRow {
  parentId: string;
  name: string;
  relation: string;
  phoneMasked: string;
}

/**
 * Thẻ "Mã cho phụ huynh" ở Hồ sơ học sinh (PLAN mục 8.4): tạo mã (hiện mã + hạn, chỉ lần này), danh sách phụ huynh
 * đang theo dõi, nút Gỡ. Chưa duyệt / demo: chỉ xem.
 */
export default function ParentLinkCard(p: { parents: ParentRow[]; activeCodeUntil: string | null; canCreate: boolean; contactPhone: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [code, setCode] = useState<{ code: string; expiresAt: string } | null>(null);

  const create = async () => {
    setBusy("create");
    try {
      const r = await createMyLinkCodeAction();
      if (!r.success) return void toast.error(r.error);
      setCode({ code: r.code, expiresAt: r.expiresAt });
      router.refresh();
    } finally {
      setBusy(null);
    }
  };
  const remove = async (pr: ParentRow) => {
    if (!confirm(`Gỡ ${pr.name} (${pr.relation})? Phụ huynh sẽ không xem được việc học của bạn nữa cho tới khi nhập mã mới.`)) return;
    setBusy(pr.parentId);
    try {
      const r = await unlinkMyParentAction(pr.parentId);
      if (!r.success) return void toast.error(r.error);
      toast.success("Đã gỡ.");
      router.refresh();
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="bg-white rounded-[2rem] border border-blue-100 shadow-sm p-5 sm:p-7 space-y-5" data-testid="parent-link-card">
      <div className="space-y-1.5 border-b border-blue-50 pb-4">
        <h2 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
          <Smartphone className="w-5 h-5 text-[#2563EB]" />
          Mã cho phụ huynh
        </h2>
        <p className="text-sm font-medium text-slate-500">
          Bố mẹ cài app <b>Teacher Đức – Phụ huynh</b>, bấm Bắt đầu rồi gõ mã này để xem điểm danh, điểm và bài tập của bạn. Mã dùng một lần, hết hạn sau {LINK_CODE_TTL_DAYS} ngày.
        </p>
      </div>

      {code ? (
        <div className="rounded-2xl border-2 border-amber-200 bg-amber-50 p-4 space-y-1" data-testid="my-code">
          <div className="text-xs font-bold text-amber-800">Mã của bạn (chỉ hiện lần này — chụp lại hoặc đọc cho bố mẹ)</div>
          <div className="inline-block rounded-lg bg-amber-200 px-3 py-1 font-mono text-3xl font-black tracking-[0.15em] text-slate-900">{code.code}</div>
          <div className="text-xs font-semibold text-slate-600">Dùng trước {formatDMY(vnDay(new Date(code.expiresAt)))}</div>
        </div>
      ) : p.activeCodeUntil ? (
        <p className="text-sm font-semibold text-slate-600">Bạn đã tạo một mã còn hạn tới {formatDMY(vnDay(new Date(p.activeCodeUntil)))}. Quên mã thì tạo mã mới (mã cũ hết hiệu lực).</p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={create}
          disabled={!p.canCreate || busy !== null}
          className="h-11 rounded-2xl bg-[#2563EB] px-5 text-sm font-extrabold text-white shadow-lg shadow-blue-200 hover:bg-blue-700 disabled:opacity-40 disabled:shadow-none inline-flex items-center gap-2"
        >
          {busy === "create" ? <Loader2 className="w-4 h-4 animate-spin" /> : <QrCode className="w-4 h-4" />}
          {code || p.activeCodeUntil ? "Tạo mã mới" : "Tạo mã"}
        </button>
        {!p.canCreate && <span className="text-xs font-semibold text-slate-500">Tài khoản cần được thầy duyệt mới tạo được mã.</span>}
      </div>

      <div className="space-y-2">
        <div className="text-xs font-black uppercase tracking-widest text-slate-400">Phụ huynh đang theo dõi</div>
        {p.parents.length === 0 ? (
          <p className="text-sm font-semibold text-slate-500">Chưa có ai. Cần giúp? Gọi thầy {p.contactPhone}.</p>
        ) : (
          <ul className="space-y-2">
            {p.parents.map((pr) => (
              <li key={pr.parentId} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm rounded-xl bg-slate-50 px-3 py-2" data-parent={pr.parentId}>
                <span className="font-bold text-slate-800">{pr.name}</span>
                <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-700">{pr.relation}</span>
                <span className="text-slate-500 font-semibold">{pr.phoneMasked}</span>
                <button type="button" onClick={() => remove(pr)} disabled={busy !== null} className="ml-auto text-[12px] font-bold text-rose-600 hover:underline inline-flex items-center gap-1 disabled:opacity-40">
                  {busy === pr.parentId ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <X className="w-3.5 h-3.5" />} Gỡ
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
