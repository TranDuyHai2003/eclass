"use client";
/**
 * Store tuỳ chọn người chơi (lưu localStorage "world.prefs", try/catch) + trạng thái tạm của phiên: chế độ chụp ảnh, bảng phím,
 * bước hướng dẫn. Logic thuần (mặc định, kẹp giá trị, bảng phím): lib/world/prefs.ts.
 *
 * Cho UI của cảnh khác (nhãn khu, bảng phù thuỷ…): `useLabelsHidden()` (hook React) / `labelsHidden()` (đọc mỗi khung) —
 * true khi người chơi ẩn chữ trên đầu (phím L) hoặc đang ở chế độ chụp ảnh; `usePhoto()` / `photoOn()` khi cần ẩn cả HUD.
 */
import { create } from "zustand";
import { DEFAULT_PREFS, sanitizePrefs, type Prefs } from "@/lib/world/prefs";
import { setLiveBinds } from "@/lib/world/keymap";
import { FX_PREFS } from "../fx/fxClock";

const KEY = "world.prefs";

interface PrefsStore extends Prefs {
  /** chế độ chụp ảnh (không lưu) */
  photo: boolean;
  /** chụp ảnh: FOV riêng, DOF lấy nét vào nhân vật, dừng hiệu ứng */
  photoFov: number;
  photoDof: boolean;
  photoFreeze: boolean;
  /** bảng phím tắt & cử chỉ */
  help: boolean;
  /** bước thẻ hướng dẫn đang hiện (-1 = ẩn) */
  tut: number;
  /** mở bảng cài đặt ở thẻ nào (null = đóng) */
  settings: null | SettingsTab;
}
export type SettingsTab = "menu" | "display" | "graphics" | "effects" | "audio" | "controls" | "social" | "access";

function load(): Prefs {
  if (typeof window === "undefined") return DEFAULT_PREFS;
  try {
    return sanitizePrefs(JSON.parse(localStorage.getItem(KEY) || "null"));
  } catch {
    return DEFAULT_PREFS;
  }
}

export const usePrefs = create<PrefsStore>(() => ({ ...load(), photo: false, photoFov: 45, photoDof: true, photoFreeze: false, help: false, tut: -1, settings: null }));

/** bản đọc nhanh mỗi khung (không qua getState trong vòng lặp nóng) */
export const PREFS = { sens: 1, invertY: false, fov: 45, photo: false, photoFov: 45, hidden: false, chat: true, bubbles: true, vibrate: true, padDead: DEFAULT_PREFS.padDead };
let liveKeys: Prefs["keys"] | null = null;
function sync(s: PrefsStore) {
  PREFS.sens = s.sens;
  PREFS.invertY = s.invertY;
  PREFS.fov = s.fov;
  PREFS.photo = s.photo;
  PREFS.photoFov = s.photoFov;
  PREFS.hidden = s.hideLabels || s.photo;
  PREFS.chat = s.chat;
  PREFS.bubbles = s.bubbles;
  PREFS.vibrate = s.vibrate;
  PREFS.padDead = s.padDead;
  // phím đã đổi → lớp chuyển phím + gợi ý phím (lib/world/keymap.ts)
  if (s.keys !== liveKeys) {
    liveKeys = s.keys;
    setLiveBinds(s.keys);
  }
  FX_PREFS.shake = s.shake;
  FX_PREFS.flash = s.flash;
  FX_PREFS.flicker = s.flicker;
}
sync(usePrefs.getState());
usePrefs.subscribe(sync);

const PERSIST: (keyof Prefs)[] = Object.keys(DEFAULT_PREFS) as (keyof Prefs)[];
export function setPrefs(patch: Partial<PrefsStore>) {
  usePrefs.setState(patch);
  if (!Object.keys(patch).some((k) => (PERSIST as string[]).includes(k))) return;
  const s = usePrefs.getState();
  const out: Record<string, unknown> = {};
  for (const k of PERSIST) out[k] = s[k];
  try {
    localStorage.setItem(KEY, JSON.stringify(out));
  } catch {}
}

export function toggleLabels() {
  setPrefs({ hideLabels: !usePrefs.getState().hideLabels });
}
export function setPhoto(on: boolean) {
  const s = usePrefs.getState();
  if (s.photo === on) return;
  // vào chế độ ảnh: FOV ảnh bắt đầu từ FOV đang dùng; ra: bỏ dừng hiệu ứng
  setPrefs(on ? { photo: true, photoFov: s.fov, help: false, settings: null } : { photo: false, photoFreeze: false });
}
export const togglePhoto = () => setPhoto(!usePrefs.getState().photo);

/** ẩn chữ trên đầu (phím L) hoặc đang chụp ảnh — hook React */
export function useLabelsHidden(): boolean {
  return usePrefs((s) => s.hideLabels || s.photo);
}
/** như useLabelsHidden nhưng đọc trong useFrame / ngoài React */
export const labelsHidden = () => PREFS.hidden;
export function usePhoto(): boolean {
  return usePrefs((s) => s.photo);
}
export const photoOn = () => PREFS.photo;

/** "Xem lại hướng dẫn" */
export function replayTutorial() {
  setPrefs({ tutDone: false, guide: true, tut: 0, settings: null, help: false });
}
