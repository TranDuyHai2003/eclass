/**
 * Thư khố — an toàn ánh sáng: cấu hình chập chờn đang dùng (Cài đặt › Trợ năng) + phụ đề nhỏ kèm biểu tượng (tín hiệu KHÔNG nhìn-chớp): "[⚡ đèn rè]", "[pin yếu]", "Người kiểm sổ chỉ đường"…
 * Dùng khi cấu hình ánh sáng an toàn (lib/world/archiveFlicker.ts) thay chớp bằng mờ chậm, và cho người tắt âm thanh.
 * DOM thường gắn vào body (trong cây R3F không dùng react-dom được), aria-live để trình đọc màn hình đọc; mỗi khoá có thời gian
 * chờ riêng để không dồn phụ đề. Ẩn trong chế độ chụp ảnh.
 */
import { flickerProfile, type FlickerProfile } from "@/lib/world/archiveFlicker";
import { FX_PREFS, fxReducedMotion } from "../../fx/fxClock";
import { photoOn } from "../../ui/prefs";

/** cấu hình chập chờn hiện tại (đọc được mỗi khung: FX_PREFS đồng bộ từ store, giảm chuyển động đọc lại ≤ 1 lần / giây) */
export function archiveProfile(): FlickerProfile {
  return flickerProfile({ flicker: FX_PREFS.flicker, flash: FX_PREFS.flash, reduceMotion: fxReducedMotion() });
}
/** độ "Chớp màn hình" 0…1 (biên độ chớp ở cấu hình full) */
export const flashPref = () => FX_PREFS.flash;

let box: HTMLDivElement | null = null;
const last = new Map<string, number>();

function ensureBox(): HTMLDivElement | null {
  if (typeof document === "undefined") return null;
  if (box && box.isConnected) return box;
  box = document.createElement("div");
  box.setAttribute("aria-live", "polite");
  box.className = "ar-cues";
  Object.assign(box.style, {
    position: "fixed",
    left: "50%",
    bottom: "calc(env(safe-area-inset-bottom, 0px) + 22%)",
    transform: "translateX(-50%)",
    zIndex: "45",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "6px",
    pointerEvents: "none",
    maxWidth: "calc(100vw - 32px)",
  });
  document.body.append(box);
  return box;
}

/** hiện một dòng phụ đề `showMs` (bỏ qua nếu cùng khoá vừa hiện trong `coolMs`) */
export function archiveCue(key: string, icon: string, text: string, coolMs = 8000, showMs = 3200) {
  if (photoOn()) return;
  const now = performance.now();
  if (now - (last.get(key) ?? -1e9) < coolMs) return;
  last.set(key, now);
  const b = ensureBox();
  if (!b) return;
  while (b.childElementCount >= 2) b.firstElementChild?.remove();
  const el = document.createElement("div");
  Object.assign(el.style, {
    font: "500 14px/1.35 system-ui, sans-serif",
    color: "#e9e2d0",
    background: "rgba(10,10,12,0.62)",
    border: "1px solid rgba(233,226,208,0.18)",
    borderRadius: "6px",
    padding: "4px 10px",
    opacity: "0",
    transition: "opacity 500ms ease",
    textAlign: "center",
  });
  const ic = document.createElement("span");
  ic.textContent = icon;
  ic.setAttribute("aria-hidden", "true");
  ic.style.marginRight = "6px";
  el.append(ic, document.createTextNode(text));
  b.append(el);
  requestAnimationFrame(() => (el.style.opacity = "1"));
  setTimeout(() => (el.style.opacity = "0"), showMs - 500);
  setTimeout(() => el.remove(), showMs + 100);
}

/** gỡ hộp phụ đề khi rời cảnh */
export function clearArchiveCues() {
  box?.remove();
  box = null;
  last.clear();
}
