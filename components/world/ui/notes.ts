/**
 * Kho thông báo ngắn dùng chung (hàng đợi thuần: lib/world/notify.ts; vẽ: ui/Qol.tsx Toasts).
 * Tách riêng, nhẹ (không React) → bảng boss, nhặt đồ, mạng… báo vào cùng một hàng (cùng kiểu, cùng chỗ, không chồng).
 */
import { create } from "zustand";
import { emptyNotes, pushNote, type NoteIn, type NoteState } from "@/lib/world/notify";
import { transitBusy } from "./transit";

export const useNotes = create<NoteState>(emptyNotes);

/** báo một dòng ngắn; `key` gộp các thông báo cùng loại (vd. bật / tắt một tuỳ chọn), `kind` đổi màu viền */
export function qolToast(text: string, opts: Omit<NoteIn, "text"> = {}) {
  useNotes.setState((s) => pushNote(s, { ...opts, text }, performance.now(), transitBusy()));
}
