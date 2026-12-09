import type { Metadata } from "next";
import { readParentAppConfig } from "@/lib/parent/app-config";

export const metadata: Metadata = { title: "Chính sách quyền riêng tư – Teacher Đức" };

/** Chính sách quyền riêng tư cho web và app phụ huynh (PLAN mục 12) — câu ngắn, dễ hiểu */
export default async function PrivacyPage() {
  const config = await readParentAppConfig();
  const h = "text-xl font-black text-slate-900 mt-8 mb-2";
  return (
    <main className="min-h-screen bg-[#EBF3FF] px-4 py-8">
      <article className="mx-auto w-full max-w-2xl bg-white rounded-[2rem] border border-blue-100 shadow-sm p-6 sm:p-10 text-[17px] leading-relaxed text-slate-700">
        <h1 className="text-3xl font-black text-slate-900">Chính sách quyền riêng tư</h1>
        <p className="text-sm text-slate-500 mt-1">Áp dụng cho web teacherduc.me và app Teacher Đức – Phụ huynh. Cập nhật 09/12/2026.</p>

        <h2 className={h}>App phụ huynh lưu gì?</h2>
        <ul className="list-disc pl-6 space-y-1">
          <li>Họ tên, số điện thoại và mật khẩu (đã mã hoá) của phụ huynh để đăng nhập.</li>
          <li>Liên kết giữa phụ huynh và con, tạo bằng mã do thầy hoặc học sinh đưa.</li>
          <li>Tên thiết bị và phiên bản app của phiên đăng nhập, để phụ huynh và thầy quản lý phiên.</li>
        </ul>

        <h2 className={h}>App hiện gì?</h2>
        <ul className="list-disc pl-6 space-y-1">
          <li>Điểm danh, ghi chú của thầy, lịch học, điểm bài kiểm tra, tình trạng bài tập và nhận xét của thầy <b>của con mình</b>.</li>
          <li>Không hiện nội dung đề, đáp án, điểm hay tên của học sinh khác, xu / quà trong game, email của con.</li>
        </ul>

        <h2 className={h}>Ai xem được?</h2>
        <ul className="list-disc pl-6 space-y-1">
          <li>Chỉ phụ huynh đã liên kết bằng mã, thầy, và chính học sinh. Thầy hoặc học sinh gỡ liên kết lúc nào cũng được.</li>
          <li>Dữ liệu nằm trên máy chủ của web teacherduc.me, không bán hay chia sẻ cho bên thứ ba. App không có quảng cáo.</li>
          <li>App dùng dịch vụ báo lỗi kỹ thuật (Sentry) nhưng không gửi tên, số điện thoại hay điểm số.</li>
        </ul>

        <h2 className={h}>Xoá tài khoản</h2>
        <p>Phụ huynh xoá tài khoản ngay trong app (Tài khoản → Xoá tài khoản). Tài khoản, liên kết và phiên đăng nhập bị xoá hẳn; dữ liệu học tập của con không bị ảnh hưởng.</p>

        <h2 className={h}>Liên hệ</h2>
        <p>Thầy Đức · {config.contactPhone}{config.contactZalo ? ` · Zalo: ${config.contactZalo}` : ""}</p>
      </article>
    </main>
  );
}
