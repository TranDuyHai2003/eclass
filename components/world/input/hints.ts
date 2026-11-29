"use client";
/**
 * Gợi ý phím có đăng ký thay đổi: đổi phím (Cài đặt) hoặc đổi thiết bị (bàn phím ↔ tay cầm ↔ cảm ứng) → vẽ lại.
 * `useKeyOf()` trả hàm keyOf (lib/world/prefs.ts) và làm component vẽ lại khi gợi ý đổi.
 */
import { useSyncExternalStore } from "react";
import { keyOf, lastDevice, onDeviceChange } from "@/lib/world/prefs";
import type { Device } from "@/lib/world/gamepad";
import { usePrefs } from "../ui/prefs";

const serverDevice = (): Device => "kb";
/** thiết bị vừa dùng (React) */
export function useDevice(): Device {
  return useSyncExternalStore(onDeviceChange, lastDevice, serverDevice);
}

/** keyOf sống: component vẽ lại khi phím đổi hoặc đổi thiết bị */
export function useKeyOf(): (id: string) => string {
  useDevice();
  usePrefs((s) => s.keys);
  return keyOf;
}
