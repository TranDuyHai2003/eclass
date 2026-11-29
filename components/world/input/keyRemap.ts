"use client";
/**
 * Lớp chuyển phím + theo dõi thiết bị vừa dùng (cài MỘT lần khi module được nạp — trước mọi bộ nghe phím khác của game).
 *
 *  • Đổi phím: bắt phím thật ở pha capture của window; phím đã đổi → chặn sự kiện gốc rồi phát lại KeyboardEvent mang
 *    phím MẶC ĐỊNH của hành động (bộ xử lý cũ so e.key / e.code với F, E, Space… vẫn chạy đúng); phím mặc định đã
 *    chuyển đi mà không ai nhận → nuốt. Bảng chuyển: lib/world/keymap.ts remapTable.
 *    Không đụng: ô gõ chữ, Enter / Space trên nút đang được chọn, tổ hợp Ctrl / Alt / ⌘ (phím tắt trình duyệt), Thư khố
 *    ngầm (vault: phím riêng của từng phòng) — xem setRemapActive.
 *  • Bắt phím mới cho Cài đặt › Điều khiển › Phím (startKeyCapture): phím kế tiếp bị nuốt, Esc = huỷ.
 *  • Thiết bị: phím / chuột → "kb", chạm / bút → "touch" (tay cầm: input/gamepad.ts) → gợi ý phím đổi theo.
 *  • Đang chuyển cảnh (lỗ sâu / màn chờ — ui/transit.ts): chặn mọi phím (trừ Esc, ô gõ chữ) trước khi tới game / bảng —
 *    trước đây chỉ vài bộ xử lý tự kiểm tra nên B / J / L / Enter… vẫn mở Túi, Thư khố, chat giữa đường hầm.
 *    Không preventDefault → phím trình duyệt (F5, F11, Ctrl+…) vẫn chạy; keyup vẫn đi để nhả phím đang giữ.
 */
import { codeToKey, liveRemap, normCode } from "@/lib/world/keymap";
import { lastDevice, setLastDevice } from "@/lib/world/prefs";
import { transitBusy } from "../ui/transit";

const SYN = new WeakSet<Event>();
/** sự kiện do lớp này / tay cầm phát ra (không chuyển lại, không tính là bàn phím) */
export const isSynthetic = (e: Event) => SYN.has(e);

let active = false;
/** bật khi đang ở thế giới (WorldClient) và không ở vault */
export function setRemapActive(on: boolean) {
  active = on;
}

let capture: ((code: string | null) => void) | null = null;
/** phím kế tiếp → cb(code); Esc → cb(null) */
export function startKeyCapture(cb: (code: string | null) => void) {
  capture = cb;
}
export function cancelKeyCapture() {
  const cb = capture;
  capture = null;
  cb?.(null);
}
export function stopKeyCapture() {
  capture = null;
}
export const isCapturing = () => !!capture;

/** Phát một KeyboardEvent mang phím `code` (mặc định của hành động) lên `target` (mặc định: phần tử đang chọn / body) */
export function synthKey(type: "keydown" | "keyup", code: string, from?: KeyboardEvent, target?: EventTarget | null): KeyboardEvent {
  const isShift = code === "ShiftLeft" || code === "ShiftRight";
  const ev = new KeyboardEvent(type, {
    code,
    key: codeToKey(code, !!from?.shiftKey),
    bubbles: true,
    cancelable: true,
    repeat: from?.repeat ?? false,
    shiftKey: isShift ? type === "keydown" : !!from?.shiftKey,
    ctrlKey: !!from?.ctrlKey,
    altKey: !!from?.altKey,
    metaKey: !!from?.metaKey,
  });
  SYN.add(ev);
  const t = target ?? (typeof document !== "undefined" ? document.activeElement ?? document.body : null) ?? window;
  t.dispatchEvent(ev);
  return ev;
}

const isTextTarget = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable === true);
};
const isButtonish = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && typeof el.closest === "function" && !!el.closest("button, a[href], [role=button], [role=tab], [role=switch], [role=radio], summary");
};
const MODS = new Set(["ShiftLeft", "ControlLeft", "AltLeft"]);

function onKey(e: KeyboardEvent) {
  if (SYN.has(e) || !e.isTrusted) return;
  if (e.type === "keydown") setLastDevice("kb");
  if (capture) {
    // Cài đặt đang chờ phím mới: nuốt cả phím đó (không để game / bảng nhận)
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.type !== "keydown" || e.repeat) return;
    const cb = capture;
    capture = null;
    cb(e.code === "Escape" ? null : e.code);
    return;
  }
  if (isTextTarget(e.target)) return;
  if (e.type === "keydown" && e.code !== "Escape" && transitBusy()) {
    e.stopImmediatePropagation();
    return;
  }
  if (!active) return;
  const code = normCode(e.code);
  if ((e.ctrlKey || e.metaKey || e.altKey) && !MODS.has(code)) return;
  if ((code === "Enter" || code === "Space") && isButtonish(e.target)) return;
  const table = liveRemap();
  if (!table.has(code)) return;
  const to = table.get(code);
  e.stopImmediatePropagation();
  if (!to) return;
  const s = synthKey(e.type as "keydown" | "keyup", to, e, e.target);
  if (s.defaultPrevented) e.preventDefault();
}

function onPointer(e: PointerEvent) {
  if (!e.isTrusted) return;
  setLastDevice(e.pointerType === "touch" || e.pointerType === "pen" ? "touch" : "kb");
}
function onMouseMove(e: MouseEvent) {
  if (lastDevice() !== "kb" && e.isTrusted && Math.abs(e.movementX) + Math.abs(e.movementY) > 6) setLastDevice("kb");
}

let installed = false;
function install() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("keyup", onKey, true);
  window.addEventListener("pointerdown", onPointer, { capture: true, passive: true });
  window.addEventListener("mousemove", onMouseMove, { capture: true, passive: true });
}
install();
