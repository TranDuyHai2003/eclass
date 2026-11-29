"use client";
/**
 * Lớp chuyển phím + theo dõi thiết bị vừa dùng (cài MỘT lần khi module được nạp — trước mọi bộ nghe phím khác của game).
 *
 *  • Đổi phím: bắt phím thật ở pha capture của window; phím đã đổi → chặn sự kiện gốc rồi phát lại KeyboardEvent mang
 *    phím MẶC ĐỊNH của hành động (bộ xử lý cũ so e.key / e.code với F, E, Space… vẫn chạy đúng); phím mặc định đã
 *    chuyển đi mà không ai nhận → nuốt. Bảng chuyển: lib/world/keymap.ts remapTable.
 *    Không đụng: ô gõ chữ, Enter / Space trên nút đang được chọn, Thư khố
 *    ngầm (vault: phím riêng của từng phòng) — xem setRemapActive.
 *  • Bắt phím mới cho Cài đặt › Điều khiển › Phím (startKeyCapture): phím kế tiếp bị nuốt, Esc = huỷ.
 *  • Thiết bị: phím / chuột → "kb", chạm / bút → "touch" (tay cầm: input/gamepad.ts) → gợi ý phím đổi theo.
 *  • Đang chuyển cảnh (lỗ sâu / màn chờ — ui/transit.ts): chặn mọi phím (trừ Esc, ô gõ chữ) trước khi tới game / bảng —
 *    trước đây chỉ vài bộ xử lý tự kiểm tra nên B / J / L / Enter… vẫn mở Túi, Thư khố, chat giữa đường hầm.
 *    Không preventDefault → phím trình duyệt (F5, F11, Ctrl+…) vẫn chạy; keyup vẫn đi để nhả phím đang giữ.
 *  • Ctrl / ⌘ / Alt + phím (keydown): phím tắt trình duyệt, không phải hành động game (Ctrl+F từng bấm "tương tác",
 *    Ctrl+J mở Thư khố) → chặn trước mọi bộ xử lý của game (không preventDefault: trình duyệt vẫn tìm / mở tải xuống).
 *    Trừ phím đi / nhảy / mũi tên (Ctrl gán cho "né" vẫn giữ + đi được) — lib/world/keymap.ts modBlocks.
 *  • Lớp chặn trước (addKeyLayer): lời thoại đang mở nhận phím THẬT (Enter / Space / phím Tương tác hiện tại) trước khi
 *    đổi phím → Space đã gán cho hành động khác vẫn sang câu, và không mở hành động đó phía sau lời thoại.
 */
import { codeToKey, liveBinds, liveRemap, modBlocks, normCode } from "@/lib/world/keymap";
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
let world = false;
/** đang ở trang thế giới (chặn Ctrl/⌘/Alt + phím, lớp chặn trước) — kể cả vault */
export function setWorldKeys(on: boolean) {
  world = on;
}

/** lớp nhận phím thật trước khi đổi phím; trả true = đã dùng (chặn, không tới game / bảng). Lớp thêm sau chạy trước. */
type KeyLayer = (e: KeyboardEvent, code: string) => boolean;
const layers: KeyLayer[] = [];
export function addKeyLayer(fn: KeyLayer): () => void {
  layers.push(fn);
  return () => {
    const i = layers.indexOf(fn);
    if (i >= 0) layers.splice(i, 1);
  };
}
/** lớp nhận phím tắt CÓ Ctrl / ⌘ / Alt (vd. Ctrl+Z hoàn tác ở Bến Bình Lưu) — chạy trước khi bị chặn như phím tắt trình duyệt */
const modLayers: KeyLayer[] = [];
export function addModKeyLayer(fn: KeyLayer): () => void {
  modLayers.push(fn);
  return () => {
    const i = modLayers.indexOf(fn);
    if (i >= 0) modLayers.splice(i, 1);
  };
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
  if (!world) return;
  const code = normCode(e.code);
  const mod = e.ctrlKey || e.metaKey || e.altKey;
  if (e.type === "keydown") {
    if (mod && modBlocks(liveBinds(), code)) {
      for (let i = modLayers.length - 1; i >= 0; i--)
        if (modLayers[i](e, code)) {
          e.preventDefault();
          break;
        }
      e.stopImmediatePropagation();
      return;
    }
    for (let i = layers.length - 1; i >= 0; i--) {
      if (!layers[i](e, code)) continue;
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
  }
  if (!active) return;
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
