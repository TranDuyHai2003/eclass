"use client";

import Image from "next/image";
import type { AvatarConfig } from "@/lib/game/avatar";
import { getSafeAvatarUrl } from "@/lib/game-rank";
import { AvatarRing } from "@/components/shop/ah/parts";
import { cn } from "@/lib/utils";

/**
 * Ảnh đại diện trên Bảng xếp hạng Hunter (28/11/2026: thầy thấy trang xấu — ô vuông chữ cái): nhân vật + khung đang đeo
 * (như Tiệm quà / Bảng Vàng). Chưa có dữ liệu nhân vật → ảnh cũ (ảnh tải lên / chữ cái).
 */
export function HunterAvatar({ user, size, className }: { user: { name: string | null; image: string | null; avatar?: AvatarConfig }; size: number; className?: string }) {
  if (user.avatar) return <AvatarRing config={user.avatar} size={size} inset={Math.round(size * (user.avatar.frame ? 0.21 : 0.04))} title={user.name ?? undefined} className={className} />;
  return (
    <span className={cn("relative block shrink-0 overflow-hidden rounded-full border-2 border-white bg-slate-50 shadow-sm", className)} style={{ width: size, height: size }}>
      <Image src={getSafeAvatarUrl(user.name || "H", user.image)} alt={user.name || "Thợ săn"} width={size} height={size} className="h-full w-full object-cover" />
    </span>
  );
}
