import type { Metadata } from "next";
import Link from "next/link";
import { Smartphone } from "lucide-react";
import { readParentAppConfig } from "@/lib/parent/app-config";
import { formatLinkCode, isLinkCodeShape, normalizeLinkCode } from "@/lib/parent/shared";

export const metadata: Metadata = { title: "Cài app Teacher Đức – Phụ huynh", robots: { index: false, follow: false } };

const IOS_URL = process.env.NEXT_PUBLIC_PARENT_APP_IOS_URL || "";
const ANDROID_URL = process.env.NEXT_PUBLIC_PARENT_APP_ANDROID_URL || "";

/**
 * Trang trong mã QR trên phiếu (PLAN L4): quét bằng camera thường khi chưa cài app → chỉ hướng dẫn tải app và nhắc lại mã.
 * KHÔNG hiện thông tin học sinh.
 */
/** Next đã giải mã params; "%" lẻ (vd /p/%25) làm decodeURIComponent ném → coi là mã sai thay vì trang 500 */
function safeDecode(s: string) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export default async function ParentCodePage({ params }: { params: Promise<{ code: string }> }) {
  const { code: raw } = await params;
  const code = normalizeLinkCode(safeDecode(raw));
  const valid = isLinkCodeShape(code);
  const config = await readParentAppConfig();
  const step = "flex gap-3 items-start";
  const num = "w-8 h-8 shrink-0 rounded-full bg-[#1D4ED8] text-white font-black flex items-center justify-center";
  return (
    <main className="min-h-screen bg-[#EBF3FF] px-4 py-8 flex items-start justify-center">
      <div className="w-full max-w-md bg-white rounded-[2rem] border border-blue-100 shadow-sm p-6 space-y-6 text-[17px] leading-relaxed">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-[#1D4ED8] text-white flex items-center justify-center">
            <Smartphone className="w-6 h-6" />
          </div>
          <div>
            <div className="text-xs font-black uppercase tracking-widest text-blue-700">Teacher Đức – Phụ huynh</div>
            <h1 className="text-2xl font-black text-slate-900 leading-tight">Cài app để theo dõi việc học của con</h1>
          </div>
        </div>

        {valid && (
          <div className="rounded-2xl bg-amber-50 border-2 border-amber-200 p-4">
            <div className="text-sm font-bold text-amber-800">Mã của con trên phiếu</div>
            <div className="font-mono text-3xl font-black tracking-[0.15em] text-slate-900" data-testid="code">{formatLinkCode(code)}</div>
            <div className="text-sm text-slate-600">Sau khi cài app, bấm <b>Bắt đầu</b> rồi quét lại mã QR hoặc gõ mã này.</div>
          </div>
        )}

        <ol className="space-y-4">
          <li className={step}>
            <span className={num}>1</span>
            <div>
              <div className="font-extrabold text-slate-900">Tải app</div>
              <div className="flex flex-wrap gap-2 mt-2">
                {IOS_URL ? (
                  <a href={IOS_URL} className="h-12 px-4 rounded-xl bg-slate-900 text-white font-extrabold inline-flex items-center">App Store (iPhone)</a>
                ) : (
                  <span className="h-12 px-4 rounded-xl bg-slate-100 text-slate-500 font-bold inline-flex items-center">App Store: sắp có</span>
                )}
                {ANDROID_URL ? (
                  <a href={ANDROID_URL} className="h-12 px-4 rounded-xl bg-emerald-600 text-white font-extrabold inline-flex items-center">Google Play (Android)</a>
                ) : (
                  <span className="h-12 px-4 rounded-xl bg-slate-100 text-slate-500 font-bold inline-flex items-center">Google Play: sắp có</span>
                )}
              </div>
            </div>
          </li>
          <li className={step}>
            <span className={num}>2</span>
            <div className="font-extrabold text-slate-900">
              Mở app, bấm <span className="text-blue-700">Bắt đầu</span>
            </div>
          </li>
          <li className={step}>
            <span className={num}>3</span>
            <div className="font-extrabold text-slate-900">Quét mã QR trên phiếu (hoặc gõ mã), xác nhận đúng tên con, rồi tạo tài khoản</div>
          </li>
        </ol>

        <a href={`tel:${config.contactPhone.replace(/\D/g, "")}`} className="h-14 w-full rounded-2xl bg-emerald-600 text-white font-extrabold text-lg flex items-center justify-center gap-2">
          📞 Không làm được? Gọi thầy <span className="whitespace-nowrap">{config.contactPhone}</span>
        </a>
        <p className="text-sm text-slate-500">
          Trang này không hiện thông tin học sinh. <Link href="/privacy" className="underline">Quyền riêng tư</Link>
        </p>
      </div>
    </main>
  );
}
