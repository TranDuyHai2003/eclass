"use client";
/**
 * Cấu hình nhân vật chibi của học sinh đang chơi (UserAvatar đã làm sạch ở server — app/world/page.tsx → WorldPage) cho thẻ mặt
 * trên nhân vật 3D. Trang thử /world/preview không có người dùng → dùng nhân vật mẫu mặc định. Module nhỏ, không kéo theo Chibi.
 */
import { defaultAvatar, type AvatarConfig } from "@/lib/game/avatar";

let CFG: AvatarConfig | null = null;
export function setFaceConfig(c: AvatarConfig | null | undefined) {
  CFG = c ?? null;
}
export function faceConfig(): AvatarConfig | null {
  if (CFG) return CFG;
  if (typeof window !== "undefined" && window.location.pathname.startsWith("/world/preview")) {
    // DEV: /world/preview#chibi → nhân vật vẽ SVG (không trùng mẫu tranh) để thử nhánh vẽ SVG
    return window.location.hash.includes("chibi") ? { ...defaultAvatar("preview"), hair: "hair-twin", hairColor: "hc-pink", eyes: "eye-blue", outfit: "outfit-tee", frame: "frame-sakura" } : { ...defaultAvatar("preview"), frame: "frame-gold" };
  }
  return null;
}
