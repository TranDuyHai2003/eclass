"use client";
/**
 * Cảm giác chơi phía client (coop-chat § 5) — trạng thái dùng chung + hiệu ứng nhỏ, logic thuần ở lib/world/feel.ts:
 *  • JUMP: coyote time / nhớ lệnh nhảy (combat.ts jump() + scene/Hub.tsx Player đọc / ghi);
 *  • FEEL: mốc nhảy / tiếp đất (co giãn nhân vật), đẩy FOV khi lướt;
 *  • buzz(): rung điện thoại (navigator.vibrate) — tôn trọng công tắc Cài đặt › Trợ năng › Rung điện thoại + giảm chuyển động;
 *  • footDust(): bụi chân khi chạy / tiếp đất (pool khói Puffs dùng chung, 0 lệnh vẽ thêm).
 */
import { newJumpFeel } from "@/lib/world/feel";
import { PREFS } from "../ui/prefs";
import { fxReducedMotion } from "./fxClock";
import { PUFF, emitDustRing, emitPuff } from "./Puffs";
import { vfxRand } from "@/lib/world/vfxRng";
import { padRumble } from "../input/rumble";

export const JUMP = newJumpFeel();
/** jumpAt / landAt / landPow: co giãn nhân vật; dashAt: đẩy FOV */
export const FEEL = { jumpAt: -1e9, landAt: -1e9, landPow: 0, dashAt: -1e9 };

let lastBuzz = 0;
/** rung điện thoại (bỏ qua nếu tắt, máy không hỗ trợ, hoặc vừa rung < 60 ms trước) */
export function buzz(pattern: number | readonly number[]) {
  if (!PREFS.vibrate || typeof navigator === "undefined") return;
  const now = performance.now();
  if (now - lastBuzz < 60) return;
  lastBuzz = now;
  // đang chơi bằng tay cầm → rung tay cầm (cùng công tắc "Rung")
  padRumble(pattern);
  if (typeof navigator.vibrate !== "function") return;
  try {
    navigator.vibrate(typeof pattern === "number" ? pattern : [...pattern]);
  } catch {}
}

/** bụi chân: một cụm nhỏ sau gót khi chạy; vành bụi khi tiếp đất mạnh (power 0…1) */
export function footDust(x: number, y: number, z: number, yaw: number, power = 0.3, land = false) {
  if (fxReducedMotion() && !land) return;
  if (land) {
    emitDustRing(x, y, z, 0.25, 6, 1.2 + power * 1.4, 0.35 + power * 0.25, 0.55, PUFF.dust, PUFF.dust, 0);
    return;
  }
  const bx = -Math.sin(yaw) * 0.25;
  const bz = -Math.cos(yaw) * 0.25;
  emitPuff(x + bx + (vfxRand() - 0.5) * 0.2, y + 0.08, z + bz + (vfxRand() - 0.5) * 0.2, bx * 2, 0.35, bz * 2, 0.22 + power * 0.15, 0.45, PUFF.dust, PUFF.dust, 0, y, 0.3, 3);
}
