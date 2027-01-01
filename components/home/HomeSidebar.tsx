"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  User,
  Home as HomeIcon,
  Users,
  BarChart3,
  Settings,
  CreditCard,
  PlaySquare,
  Sparkles,
  ClipboardList,
  TrendingUp,
  School,
  LogIn,
  MessageSquare,
  FileText,
  ClipboardCheck,
  Flag,
  Gamepad2,
  Trophy,
  Gift,
  Sprout,
  CalendarCheck,
  UsersRound,
  NotebookPen,
  Megaphone,
  Wallet,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useSession } from "next-auth/react";
import { usePointsEnabled } from "@/components/points/PointsFlag";
import { canUseShop } from "@/lib/points/shop-access";

interface HomeSidebarProps {
  user?: any;
  onClick?: () => void;
}

export function HomeSidebar({ user: propUser, onClick }: HomeSidebarProps) {
  const pathname = usePathname();
  // Danh sách dài hơn màn hình: kéo sẵn tới mục đang mở
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current, on = el?.querySelector<HTMLElement>('[aria-current="page"]');
    if (el && on) el.scrollTop = on.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - el.clientHeight / 2;
  }, [pathname]);
  const { data: session } = useSession();
  const currentUser = propUser || session?.user;
  const role = currentUser?.role;

  const isAdmin = role === "ADMIN";
  const isTeacher = role === "TEACHER" || isAdmin;
  const pointsEnabled = usePointsEnabled();

  // Render navigation links based on authentication state
  const generalLinks = [
    ...(currentUser
      ? [{ icon: HomeIcon, label: "Trang chủ", color: "#324FD6", href: "/", exact: true }]
      : [{ icon: LogIn, label: "Đăng nhập", href: "/login" }]),
    { icon: BookOpen, label: "Khóa học", color: "#0F86B8", href: "/courses" },
    ...(role === "STUDENT" ? [{ icon: NotebookPen, label: "Sổ lỗi của em", color: "#C9472F", href: "/lam-lai/so-loi" }] : []),
    // 23/12 thầy: phòng tự học Pomodoro, trang tĩnh nên mở tab mới (trang chưa có nút quay lại web)
    ...(currentUser ? [{ icon: Sprout, label: "Vườn tập trung", color: "#24875A", href: "/games/vuon-tap-trung/index.html", target: "_blank" }] : []),
    // 29/12 thầy: game Bắt Ngỗng, trang tĩnh nên mở tab mới; xu trong game là xu riêng, không nối xu thật
    ...(currentUser ? [{ icon: Gamepad2, label: "Game Bắt Ngỗng", color: "#C46A0A", href: "/games/bat-ngong/index.html", target: "_blank" }] : []),
    // Bảng Hunter chỉ dành cho thầy (thầy chốt 01/01/2027)
    ...(isTeacher ? [{ icon: Trophy, label: "Bảng xếp hạng Hunter", color: "#9A6B00", href: "/ranking" }] : []),
    // Bảng Vàng chỉ nằm trong Tiệm quà (thầy yêu cầu 28/11) — không còn mục riêng ở thanh bên
    ...(pointsEnabled && ((role === "STUDENT" && canUseShop(currentUser)) || isTeacher) ? [{ icon: Gift, label: "Tiệm quà", color: "#8A46D8", href: "/rewards" }] : []),
  ];

  const teacherLinks = [
    { href: "/teacher/courses", label: "Quản lý khóa học", icon: BookOpen },
    {
      href: "/teacher/tests",
      label: "Quản lý bài kiểm tra",
      icon: ClipboardList,
    },
    { href: "/teacher/homework", label: "Duyệt bài tự luận", icon: FileText },
    { href: "/teacher/homework/check", label: "Duyệt chữa bài (xu)", icon: ClipboardCheck },
    { href: "/teacher/redo", label: "Sổ lỗi học sinh", icon: NotebookPen },
    { href: "/teacher/attendance", label: "Điểm danh và lịch học", icon: CalendarCheck },
    { href: "/teacher/parents", label: "Phụ huynh", icon: UsersRound },
    { href: "/teacher/announcements", label: "Thông báo phụ huynh", icon: Megaphone },
    { href: "/teacher/fees", label: "Học phí", icon: Wallet },
    { href: "/teacher/messages", label: "Tin nhắn phụ huynh", icon: MessageSquare },
    { href: "/teacher/comment-reports", label: "Bình luận bị báo cáo", icon: Flag },
    ...(pointsEnabled ? [{ href: "/rewards?manage=1", label: "Quà và xu", icon: Gift }] : []),
    { href: "/teacher/videos", label: "Thư viện video", icon: PlaySquare },
    { href: "/teacher/ai-stats", label: "Trợ lý AI", icon: Sparkles },
  ];

  const adminLinks = [
    { href: "/admin/analytics", label: "Thống kê hệ thống", icon: BarChart3 },
    {
      href: "/admin/global-analytics",
      label: "Thống kê điểm số",
      icon: TrendingUp,
    },
    { href: "/admin/users", label: "Quản lý người dùng", icon: Users },
    { href: "/admin/classes", label: "Quản lý lớp học", icon: School },
    { href: "/admin/finance", label: "Quản lý ghi danh", icon: CreditCard },
    { href: "/admin/settings", label: "Cấu hình hệ thống", icon: Settings },
  ];

  // Mục sáng = đường dẫn khớp DÀI NHẤT (28/11: ở /teacher/homework/check thì "Duyệt bài tự luận" /teacher/homework không sáng theo)
  const pathOf = (href: string) => href.split("?")[0];
  const matches = (href: string) => {
    const h = pathOf(href);
    return h !== "/" && !!pathname && (pathname === h || pathname.startsWith(h.endsWith("/") ? h : `${h}/`));
  };
  const allHrefs = [...generalLinks, ...teacherLinks, ...adminLinks].map((l) => l.href).filter((h) => h.startsWith("/"));
  const renderLinks = (links: any[]) => {
    return links.map((item) => {
      const isActive = item.exact
        ? pathname === item.href
        : matches(item.href) && !allHrefs.some((o) => matches(o) && pathOf(o).length > pathOf(item.href).length);

      return (
        <Link
          key={item.label}
          href={item.href}
          target={item.target}
          // Không tải trước: mỗi lần tải trước bắt server dựng thật cả trang động (Tiệm quà, BXH, game…) — 28/11 đo được 2–4 lần / link / trang
          prefetch={false}
          aria-current={isActive ? "page" : undefined}
          rel={item.target === "_blank" ? "noopener noreferrer" : undefined}
          onClick={onClick}
          className={cn(
            "group flex min-h-12 items-center gap-3 rounded-xl border-2 border-b-4 px-2 py-1.5 transition-colors",
            isActive
              ? "border-[#2338A9] bg-[#324FD6] text-white"
              : "border-transparent text-[#2B3560] hover:border-[#DCD5F6] hover:bg-[#F6F3FF]",
          )}
        >
          {/* Mỗi mục một màu để học sinh nhận ra nhanh; mục quản lý của thầy dùng chung màu xanh */}
          <span
            className={cn("flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-lg", isActive && "bg-white/20")}
            style={isActive ? undefined : { color: item.color ?? "#324FD6", backgroundColor: `${item.color ?? "#324FD6"}1A` }}
          >
            <item.icon className="h-[18px] w-[18px]" />
          </span>
          <span className="text-sm font-bold leading-tight tracking-tight">{item.label}</span>
        </Link>
      );
    });
  };

  return (
    <div ref={box} className="w-full h-full flex flex-col justify-between overflow-y-auto pr-1 space-y-6 [&::-webkit-scrollbar]:hidden [scrollbar-width:none]">
      <div className="space-y-6">
        <nav className="flex flex-col gap-1">{renderLinks(generalLinks)}</nav>
        
        {isTeacher && (
          <div className="pt-4 border-t border-slate-200/60">
            <h4 className="px-3 py-2 text-sm font-bold text-[#4C587E]">
              Giảng viên
            </h4>
            <nav className="flex flex-col gap-1">{renderLinks(teacherLinks)}</nav>
          </div>
        )}

        {isAdmin && (
          <div className="pt-4 border-t border-slate-200/60">
            <h4 className="px-3 py-2 text-sm font-bold text-[#4C587E]">
              Hệ thống
            </h4>
            <nav className="flex flex-col gap-1">{renderLinks(adminLinks)}</nav>
          </div>
        )}
      </div>
    </div>
  );
}
