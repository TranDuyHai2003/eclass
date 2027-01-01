/**
 * Thầy xem web như một học sinh. Cookie giữ mã của em; phiên của thầy được thay bằng thông tin của em đó (auth.ts) và
 * mang cờ isDemo nên chỉ xem. Ba lớp chặn ghi: demoGuard (server action), middleware (API), lib/prisma (lệnh ghi).
 * Cookie chỉ có tác dụng khi người đăng nhập thật là thầy hoặc quản trị.
 */
export const STUDENT_VIEW_COOKIE = "xem-nhu-hoc-sinh";
export const STUDENT_VIEW_PATH = "/teacher/xem-nhu-hoc-sinh";
export const STUDENT_VIEW_MESSAGE = "Thầy đang xem như học sinh nên thao tác này không được lưu.";
export const STUDENT_VIEW_HOURS = 2;
