"use client";
/** Chọn tay cầm đang cắm + rung tay cầm (tách riêng để fx/feelFx.ts gọi mà không kéo cả input/gamepad.ts → combat vào vòng import) */
import { rumbleOf } from "@/lib/world/gamepad";
import { lastDevice } from "@/lib/world/prefs";

/** tay cầm dùng: ưu tiên bố cục "standard" */
export function pickPad(): Gamepad | null {
  if (typeof navigator === "undefined" || typeof navigator.getGamepads !== "function") return null;
  let any: Gamepad | null = null;
  for (const g of navigator.getGamepads()) {
    if (!g || !g.connected) continue;
    if (g.mapping === "standard") return g;
    any ??= g;
  }
  return any;
}

type Actuator = { playEffect?: (type: string, params: object) => Promise<unknown> };

/** rung tay cầm (dual-rumble) theo mẫu navigator.vibrate — chỉ khi vừa dùng tay cầm; công tắc "Rung" kiểm ở buzz() */
export function padRumble(pattern: number | readonly number[]) {
  if (lastDevice() !== "pad") return;
  const act = (pickPad() as (Gamepad & { vibrationActuator?: Actuator }) | null)?.vibrationActuator;
  if (!act?.playEffect) return;
  const r = rumbleOf(pattern);
  if (!r.duration) return;
  act.playEffect("dual-rumble", { duration: r.duration, strongMagnitude: r.strong, weakMagnitude: r.weak }).catch(() => {});
}
