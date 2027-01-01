import NextAuth from "next-auth";
import authConfig from "./auth.config";
import { NextResponse } from "next/server";
import { isAppUA } from "@/lib/app-ua";
import { httpsRedirectTarget } from "@/lib/https-redirect";
import { STUDENT_VIEW_COOKIE, STUDENT_VIEW_MESSAGE } from "@/lib/student-view";

const { auth } = NextAuth(authConfig);

export default auth((req) => {
  const { nextUrl } = req;
  // 0. Site https (AUTH_URL) mà mở bằng http → sang https (cookie phiên có cờ Secure, trang http không giữ được — lib/https-redirect.ts)
  const httpsUrl = httpsRedirectTarget(nextUrl, req.headers);
  if (httpsUrl) return NextResponse.redirect(httpsUrl, 308);
  const isLoggedIn = !!req.auth;
  const userRole = req.auth?.user?.role;

  const isApiAuthRoute = nextUrl.pathname.startsWith("/api/auth");
  const isPublicRoute = [
    "/",
    "/login",
    "/register",
    "/courses", // Có thể xem danh sách khóa học mà không cần đăng nhập
  ].includes(nextUrl.pathname);

  const isProtectedRoute = [
    "/profile",
    "/watch",
    "/teacher",
    "/admin",
  ].some((route) => nextUrl.pathname.startsWith(route));

  // 1. Cho phép các API Auth
  if (isApiAuthRoute) return NextResponse.next();

  // 1b. Tài khoản demo chỉ xem: chặn mọi request ghi dữ liệu vào API
  const isReadMethod = ["GET", "HEAD", "OPTIONS"].includes(req.method);
  // /api/m/: API của app tự xác thực bằng token riêng (cookie web có thể đi kèm trên iOS) → không áp ở đây
  if (req.auth?.user?.isDemo && nextUrl.pathname.startsWith("/api") && !nextUrl.pathname.startsWith("/api/m/") && !isReadMethod) {
    return NextResponse.json(
      { success: false, error: "Demo Mode — tài khoản chỉ xem, không thể thay đổi dữ liệu." },
      { status: 403 },
    );
  }

  // Thầy đang xem như học sinh: cũng chỉ xem (trừ chính nút đổi em / thoát)
  if (isLoggedIn && userRole !== "STUDENT" && req.cookies.has(STUDENT_VIEW_COOKIE) && nextUrl.pathname.startsWith("/api") && !nextUrl.pathname.startsWith("/api/m/") && nextUrl.pathname !== "/api/xem-nhu-hoc-sinh" && !isReadMethod) {
    return NextResponse.json({ success: false, error: STUDENT_VIEW_MESSAGE }, { status: 403 });
  }

  // 1c. Mở trong app (chế độ học sinh, PLAN-hoc-sinh.md) mà chưa đăng nhập → vào thẳng trang đăng nhập, không qua trang giới thiệu cho khách
  if (!isLoggedIn && nextUrl.pathname === "/" && isAppUA(req.headers.get("user-agent"))) {
    return NextResponse.redirect(new URL("/login", nextUrl));
  }

  // 2. Chặn truy cập trang login/register nếu đã đăng nhập
  if (isLoggedIn && (nextUrl.pathname === "/login" || nextUrl.pathname === "/register")) {
    return NextResponse.redirect(new URL("/", nextUrl));
  }

  // 3. Bảo vệ các route cần đăng nhập
  if (!isLoggedIn && isProtectedRoute) {
    return NextResponse.redirect(new URL("/login", nextUrl));
  }

  // 3b. Tài khoản demo không được xem trang ghi danh / tài chính
  if (req.auth?.user?.isDemo && nextUrl.pathname.startsWith("/admin/finance")) {
    return NextResponse.redirect(new URL("/admin/users", nextUrl));
  }

  // 4. Kiểm tra quyền Admin/Teacher cho các route đặc biệt
  if (isLoggedIn) {
    if (nextUrl.pathname.startsWith("/admin") && userRole !== "ADMIN") {
      return NextResponse.redirect(new URL("/", nextUrl));
    }
    if (nextUrl.pathname.startsWith("/teacher") && userRole !== "TEACHER" && userRole !== "ADMIN") {
      return NextResponse.redirect(new URL("/", nextUrl));
    }
  }

  return NextResponse.next();
});

export const config = {
  matcher: ["/((?!.+\\.[\\w]+$|_next).*)", "/", "/(api|trpc)(.*)"],
};
