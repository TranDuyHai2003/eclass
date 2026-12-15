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
        <p className="text-sm text-slate-500 mt-1">Áp dụng cho web teacherduc.me và app Thật dễ học Toán (Android, iOS). Cập nhật 15/12/2026.</p>

        <h2 className={h}>App dành cho ai?</h2>
        <ul className="list-disc pl-6 space-y-1">
          <li><b>Phụ huynh</b> đăng nhập bằng số điện thoại để theo dõi việc học của con.</li>
          <li><b>Học sinh</b> đăng nhập bằng tài khoản web teacherduc.me; app mở trang web học ngay trong app.</li>
        </ul>

        <h2 className={h}>Phụ huynh: app lưu gì?</h2>
        <ul className="list-disc pl-6 space-y-1">
          <li>Họ tên, số điện thoại (thầy nhập khi thêm phụ huynh, dùng để đăng nhập); quan hệ với con (bố, mẹ, ông, bà…).</li>
          <li>Liên kết giữa phụ huynh và con, do thầy tạo.</li>
          <li>Tin nhắn với thầy, đơn xin nghỉ, lý do vắng, trả lời khi lớp về muộn.</li>
          <li>Mã nhận thông báo của điện thoại (để gửi thông báo điểm danh, điểm, bài tập), tên thiết bị và phiên bản app của phiên đăng nhập.</li>
          <li>Mã nhận diện điện thoại (lưu dạng đã mã hoá, không đọc ngược được): máy từng đăng nhập tài khoản học sinh thì không mở được phần phụ huynh; thầy được báo khi có máy mới đăng nhập tài khoản phụ huynh, kèm tên máy để thầy nhận ra và bỏ chặn khi đó là máy của bố mẹ.</li>
        </ul>

        <h2 className={h}>Học sinh: web lưu gì?</h2>
        <ul className="list-disc pl-6 space-y-1">
          <li>Họ tên, email, mật khẩu (đã mã hoá), lớp, ảnh đại diện nếu tự đặt.</li>
          <li>Bài làm, điểm, ảnh hoặc file PDF bài tập tự nộp, lượt xem bài giảng, điểm danh, xu và quà trong trang web.</li>
          <li>Bình luận dưới bài giảng; ảnh khuôn mặt nếu học sinh tự đặt cho nhân vật trong game. Tin nhắn và thư gửi bạn trong game.</li>
          <li>Máy ảnh chỉ dùng khi học sinh chọn chụp ảnh bài làm để nộp; app không tự chụp hay lưu ảnh.</li>
          <li>Câu hỏi gửi Trợ lý AI tìm bài giảng (chữ hoặc ảnh đề) được gửi tới dịch vụ AI của Google (Gemini) để tìm đoạn video phù hợp; không kèm tên hay email.</li>
        </ul>

        <h2 className={h}>Phụ huynh thấy gì?</h2>
        <ul className="list-disc pl-6 space-y-1">
          <li>Lịch học, điểm danh, ghi chú của thầy, điểm bài kiểm tra, tình trạng bài tập, nhận xét, học phí <b>của con mình</b>.</li>
          <li>Không thấy nội dung đề, đáp án, điểm hay tên của học sinh khác, xu / quà trong game, email của con.</li>
        </ul>

        <h2 className={h}>Ai xem được, gửi cho ai?</h2>
        <ul className="list-disc pl-6 space-y-1">
          <li>Bình luận dưới bài giảng hiện cho thầy và các bạn cùng học bài đó. Học sinh báo cáo được bình luận xấu và chặn được người viết; thầy xem báo cáo rồi giữ lại hoặc xoá. Người bị báo không biết ai báo.</li>
          <li>Các thông tin khác: chỉ thầy, chính học sinh và phụ huynh có số điện thoại thầy đã gắn với con. Thầy gỡ phụ huynh hoặc đăng xuất máy của phụ huynh lúc nào cũng được.</li>
          <li>Dữ liệu nằm trên máy chủ của web teacherduc.me, truyền qua kết nối mã hoá (HTTPS). Không bán hay chia sẻ cho bên thứ ba để quảng cáo. App không có quảng cáo.</li>
          <li>Thông báo đẩy đi qua dịch vụ của Expo, Google (Android) và Apple (iOS); nội dung chỉ là câu báo ngắn như &quot;An đã có mặt ở lớp&quot;.</li>
        </ul>

        <h2 id="xoa-tai-khoan" className={h}>Xoá tài khoản và dữ liệu</h2>
        <ul className="list-disc pl-6 space-y-1">
          <li><b>Phụ huynh</b> tự xoá ngay trong app: Thêm → Tài khoản và cài đặt → Xoá tài khoản. Tài khoản, liên kết với con, tin nhắn, đơn xin nghỉ và phiên đăng nhập bị xoá hẳn; dữ liệu học tập của con không bị ảnh hưởng.</li>
          <li><b>Không mở được app</b> (đã gỡ app, mất máy): gọi hoặc nhắn Zalo cho thầy theo số ở dưới, nói số điện thoại đã đăng ký; thầy xoá trong vòng 7 ngày.</li>
          <li><b>Học sinh</b> muốn xoá tài khoản web và dữ liệu học tập: nhắn hoặc gọi thầy theo số ở dưới; thầy xoá trong vòng 7 ngày.</li>
          <li><b>Chỉ muốn xoá một phần</b> (một bài đã nộp, một bình luận, ảnh đại diện, tin nhắn…) mà vẫn giữ tài khoản: nhắn hoặc gọi thầy theo số ở dưới, nói rõ phần cần xoá; thầy xoá trong vòng 7 ngày.</li>
        </ul>

        <h2 className={h}>Liên hệ</h2>
        <p>Thầy Đức · {config.contactPhone}{config.contactZalo ? ` · Zalo: ${config.contactZalo}` : ""}</p>
      </article>
    </main>
  );
}
