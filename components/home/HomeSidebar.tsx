"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  ChevronRight,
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
  Facebook,
  MessageCircle,
  Youtube,
  FileText,
  ClipboardCheck,
  ScanFace,
  Flag,
  Trophy,
  Gift,
  Gamepad2,
  Castle,
  Sprout,
  CalendarCheck,
  UsersRound,
  Megaphone,
  Wallet,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useSession } from "next-auth/react";
import { usePointsEnabled } from "@/components/points/PointsFlag";
import { canUseShop } from "@/lib/points/shop-access";
import { WORLD_GAME_VISIBLE } from "@/lib/world-visibility";

const DiscordIcon = (props: React.SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 -28.5 256 256" fill="currentColor" {...props}>
    <path
      d="M216.856339,16.5966031 C200.285002,8.84328665 182.566144,3.2084988 164.041564,0 C161.766523,4.11318106 159.108624,9.64549908 157.276099,14.0464379 C137.583995,11.0849896 118.072967,11.0849896 98.7430163,14.0464379 C96.9108417,9.64549908 94.1925838,4.11318106 91.8971895,0 C73.3526068,3.2084988 55.6133949,8.86399117 39.0420583,16.6376612 C5.61752293,67.146514 -3.4433191,116.400813 1.08711069,164.955721 C23.2560196,181.510915 44.7403634,191.567697 65.8621325,198.148576 C71.0772151,190.971126 75.7283628,183.341335 79.7352139,175.300261 C72.104019,172.400575 64.7949724,168.822202 57.8887866,164.667963 C59.7209612,163.310589 61.5131304,161.891452 63.2445898,160.431257 C105.36741,180.133187 151.134928,180.133187 192.754523,160.431257 C194.506336,161.891452 196.298154,163.310589 198.110326,164.667963 C191.183787,168.842556 183.854737,172.420929 176.223542,175.320965 C180.230393,183.341335 184.861538,190.991831 190.096624,198.16893 C211.238746,191.588051 232.743023,181.531619 254.911949,164.955721 C260.227747,108.668201 245.831087,59.8662432 216.856339,16.5966031 Z M85.4738752,135.09489 C72.8290281,135.09489 62.4592217,123.290155 62.4592217,108.914901 C62.4592217,94.5396472 72.607595,82.7145587 85.4738752,82.7145587 C98.3405064,82.7145587 108.709962,94.5189427 108.488529,108.914901 C108.508531,123.290155 98.3405064,135.09489 85.4738752,135.09489 Z M170.525237,135.09489 C157.88039,135.09489 147.510584,123.290155 147.510584,108.914901 C147.510584,94.5396472 157.658606,82.7145587 170.525237,82.7145587 C183.391518,82.7145587 193.761324,94.5189427 193.539891,108.914901 C193.539891,123.290155 183.391518,135.09489 170.525237,135.09489 Z"
      fillRule="nonzero"
    />
  </svg>
);

interface HomeSidebarProps {
  user?: any;
  onClick?: () => void;
}

export function HomeSidebar({ user: propUser, onClick }: HomeSidebarProps) {
  const pathname = usePathname();
  const { data: session } = useSession();
  const currentUser = propUser || session?.user;
  const role = currentUser?.role;

  const isAdmin = role === "ADMIN";
  const isTeacher = role === "TEACHER" || isAdmin;
  const pointsEnabled = usePointsEnabled();

  // Render navigation links based on authentication state
  const generalLinks = [
    ...(currentUser
      ? [{ icon: HomeIcon, label: "Trang chủ", href: "/", exact: true }]
      : [{ icon: LogIn, label: "Đăng nhập", href: "/login" }]),
    { icon: BookOpen, label: "Khóa Học", href: "/courses" },
    ...(currentUser && WORLD_GAME_VISIBLE ? [{ icon: Gamepad2, label: "Game Thế giới Toán", href: "/world" }] : []),
    // 16/12 thầy: hiện game Pháo Đài Pha Lê ở thanh bên, ghi rõ là bản demo
    ...(currentUser ? [{ icon: Castle, label: "Game pháo đài demo", href: "/games/phao-dai" }] : []),
    // 23/12 thầy: phòng tự học Pomodoro, trang tĩnh nên mở tab mới (trang chưa có nút quay lại web)
    ...(currentUser ? [{ icon: Sprout, label: "Vườn Tập Trung (demo)", href: "/games/vuon-tap-trung/index.html", target: "_blank" }] : []),
    { icon: Trophy, label: "Bảng xếp hạng Hunter", href: "/ranking" },
    // Bảng Vàng chỉ nằm trong Tiệm quà (thầy yêu cầu 28/11) — không còn mục riêng ở thanh bên
    ...(pointsEnabled && ((role === "STUDENT" && canUseShop(currentUser)) || isTeacher) ? [{ icon: Gift, label: "Tiệm quà", href: "/rewards" }] : []),
    {
      icon: DiscordIcon,
      label: "Discord",
      href: "https://discord.gg/eclass",
      target: "_blank",
    },
  ];

  const teacherLinks = [
    { href: "/teacher/courses", label: "Quản lý Khóa học", icon: BookOpen },
    {
      href: "/teacher/tests",
      label: "Quản lý Bài kiểm tra",
      icon: ClipboardList,
    },
    { href: "/teacher/homework", label: "Duyệt Bài tự luận", icon: FileText },
    { href: "/teacher/homework/check", label: "Duyệt chữa bài (xu)", icon: ClipboardCheck },
    { href: "/teacher/attendance", label: "Điểm danh & Lịch học", icon: CalendarCheck },
    { href: "/teacher/parents", label: "Phụ huynh", icon: UsersRound },
    { href: "/teacher/announcements", label: "Thông báo phụ huynh", icon: Megaphone },
    { href: "/teacher/fees", label: "Học phí", icon: Wallet },
    { href: "/teacher/messages", label: "Tin nhắn phụ huynh", icon: MessageSquare },
    { href: "/teacher/comment-reports", label: "Bình luận bị báo cáo", icon: Flag },
    { href: "/teacher/face-photos", label: "Duyệt ảnh thẻ mặt", icon: ScanFace },
    ...(pointsEnabled ? [{ href: "/rewards?manage=1", label: "Quà & Xu", icon: Gift }] : []),
    { href: "/teacher/videos", label: "Thư viện Video", icon: PlaySquare },
    { href: "/teacher/ai-stats", label: "Trợ lý AI", icon: Sparkles },
  ];

  const adminLinks = [
    { href: "/admin/analytics", label: "Thống kê hệ thống", icon: BarChart3 },
    {
      href: "/admin/global-analytics",
      label: "Thống kê điểm số",
      icon: TrendingUp,
    },
    { href: "/admin/users", label: "Quản lý Người dùng", icon: Users },
    { href: "/admin/classes", label: "Quản lý Lớp học", icon: School },
    { href: "/admin/finance", label: "Quản lý Ghi danh", icon: CreditCard },
    { href: "/admin/settings", label: "Cấu hình hệ thống", icon: Settings },
  ];

  const socialLinks = [
    {
      icon: Facebook,
      label: "Facebook",
      href: "https://facebook.com",
      color: "text-blue-600 hover:text-blue-700",
    },
    {
      icon: MessageCircle,
      label: "Messenger",
      href: "https://messenger.com",
      color: "text-pink-500 hover:text-pink-600",
    },
    {
      icon: Youtube,
      label: "Youtube",
      href: "https://youtube.com",
      color: "text-blue-600 hover:text-blue-700",
    },
  ];

  // Mục sáng = đường dẫn khớp DÀI NHẤT (28/11: ở /teacher/homework/check thì "Duyệt Bài tự luận" /teacher/homework không sáng theo)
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
      const isDiscord = item.label === "Discord";

      return (
        <Link
          key={item.label}
          href={item.href}
          target={item.target}
          // Không tải trước: mỗi lần tải trước bắt server dựng thật cả trang động (Tiệm quà, BXH, game…) — 28/11 đo được 2–4 lần / link / trang
          prefetch={false}
          aria-current={isActive ? "page" : undefined}
          rel={item.target === "_blank" ? "noopener noreferrer" : undefined}
          onClick={(e) => {
            if (isDiscord) {
              e.preventDefault();
              window.dispatchEvent(new CustomEvent('open-discord-modal'));
            }
            if (onClick) onClick();
          }}
          className={cn(
            "flex items-center justify-between p-2.5 transition-all rounded-2xl group border-2",
            isActive
              ? "bg-[#EDE7FD] border-[#DCD0FB] text-[#4319A8]"
              : "border-transparent hover:bg-[#F1EDFC] text-[#3B3650] hover:text-[#4319A8]",
          )}
        >
          <div className="flex items-center gap-3">
            <div
              className={cn(
                "p-1.5 rounded-xl transition-colors border",
                isActive
                  ? "bg-[#5B2BD6] border-[#5B2BD6] text-white shadow-sm"
                  : "bg-white border-slate-200/80 text-slate-400 group-hover:text-[#5B2BD6] group-hover:border-[#DCD0FB]",
              )}
            >
              <item.icon className="w-4 h-4" />
            </div>
            <span className="text-sm font-extrabold tracking-tight">
              {item.label}
            </span>
          </div>
          <ChevronRight
            className={cn(
              "w-3.5 h-3.5 transition-all opacity-0 group-hover:opacity-100",
              isActive
                ? "text-[#5B2BD6] opacity-100"
                : "text-slate-300 group-hover:text-[#5B2BD6] group-hover:translate-x-0.5",
            )}
          />
        </Link>
      );
    });
  };

  return (
    <div className="w-full h-full flex flex-col justify-between overflow-y-auto pr-1 space-y-6 [&::-webkit-scrollbar]:hidden [scrollbar-width:none]">
      <div className="space-y-6">
        <nav className="flex flex-col gap-1">{renderLinks(generalLinks)}</nav>
        
        {/* 1.Social Links Section */}
        <div className="pt-4 border-t border-slate-200/60">
          <h4 className="px-3 py-1 text-xs font-black uppercase tracking-[0.15em] text-slate-400">
            Liên kết
          </h4>
          <nav className="flex flex-col gap-1 mt-1">
            {socialLinks.map((item) => (
              <a
                key={item.label}
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  if (onClick) onClick();
                }}
                className="flex items-center gap-3 p-2.5 rounded-xl hover:bg-slate-100/80 transition-all text-slate-600 hover:text-blue-600 group"
              >
                <div
                  className={cn(
                    "p-1.5 rounded-lg bg-white border border-slate-200/60 group-hover:border-blue-100 transition-colors",
                    item.color,
                  )}
                >
                  <item.icon className="w-4 h-4" />
                </div>
                <span className="text-sm font-bold">{item.label}</span>
              </a>
            ))}
          </nav>
        </div>

        {isTeacher && (
          <div className="pt-4 border-t border-slate-200/60">
            <h4 className="px-3 py-2 text-[10px] font-black uppercase tracking-[0.15em] text-slate-400">
              Giảng viên
            </h4>
            <nav className="flex flex-col gap-1">{renderLinks(teacherLinks)}</nav>
          </div>
        )}

        {isAdmin && (
          <div className="pt-4 border-t border-slate-200/60">
            <h4 className="px-3 py-2 text-[10px] font-black uppercase tracking-[0.15em] text-slate-400">
              Hệ thống
            </h4>
            <nav className="flex flex-col gap-1">{renderLinks(adminLinks)}</nav>
          </div>
        )}
      </div>
    </div>
  );
}
