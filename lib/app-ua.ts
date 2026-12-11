/**
 * App "Thật dễ học Toán" mở web trong WebView (chế độ học sinh, docs/ai-reviews/parent-app/PLAN-hoc-sinh.md) và thêm
 * `ThatDeHocToanApp/<phiên bản>` vào User-Agent. Trong app: không hiện giá khoá học / lời mời mua (quy định thanh toán của
 * App Store, Google Play), không mở lối tạo tài khoản (Apple: tạo được thì phải xoá được trong app), khách vào thẳng /login.
 * Dùng được ở middleware (edge), trang server và component client.
 */
export const APP_UA_MARK = "ThatDeHocToanApp";

export function isAppUA(ua: string | null | undefined): boolean {
  return !!ua && ua.includes(`${APP_UA_MARK}/`);
}
