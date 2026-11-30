"use client";
/**
 * Tay cầm (Gamepad API, bố cục "standard"): đọc mỗi khung (requestAnimationFrame — chỉ chạy khi có tay cầm cắm),
 * phát hành động bằng chính đường của bàn phím (KeyboardEvent mang phím MẶC ĐỊNH của hành động → mọi bộ xử lý cũ
 * chạy đúng, không phụ thuộc phím đã đổi) hoặc gọi thẳng (đánh, đổi vũ khí, thanh nhanh).
 *
 *  • Đang chơi: cần trái đi (đẩy hết = chạy), cần phải xoay máy (độ nhạy + đảo trục Y dùng chung với chuột), bảng nút:
 *    lib/world/gamepad.ts PAD_BINDS.
 *  • Có bảng / menu mở: D-pad hoặc cần trái chuyển tiêu điểm (điều hướng không gian), Ⓐ chọn, Ⓑ đóng (Esc),
 *    LB / RB đổi thẻ Cài đặt (bảng khác: ← → lật trang), D← D→ trên thanh trượt = chỉnh giá trị.
 *  • START = Menu & cài đặt, BACK bấm = bảng phím / giữ = chat nhanh (cần phải chọn), Ⓨ giữ = ping (cần phải chọn),
 *    L3 bấm = ống nhòm / giữ + cần phải dọc = gần / xa, LT cầm cung = ngắm. Rung: input/rumble.ts khi bật "Rung".
 * Logic thuần (vùng chết, đường cong, cạnh nút, điều hướng): lib/world/gamepad.ts.
 */
import { create } from "zustand";
import { BTN, PAD_HOLD_MS, buttonEdges, navDirOf, navSteps, padAction, spatialPick, stickToLook, stickToMove, stickZoom, triggerHeld, type Btn, type NavDir } from "@/lib/world/gamepad";
import { REBINDS } from "@/lib/world/keymap";
import { HOTBAR } from "@/lib/world/inventory";
import { lastDevice, setLastDevice } from "@/lib/world/prefs";
import { useWorld } from "../store";
import { PREFS, setPhoto, setPrefs, usePrefs, type SettingsTab } from "../ui/prefs";
import { ENV, attackDown, attackUp, curWeapon, cycleWeapon, endAim, startAim } from "../combat/combat";
import { WHEEL } from "../chat/wheelState";
import { useScope, zoomBy } from "../scope";
import { cancelKeyCapture, isCapturing, synthKey } from "./keyRemap";
import { transitBusy } from "../ui/transit";
import { padLook } from "./look";
import { pickPad } from "./rumble";

/** tay cầm đang cắm (Cài đặt › Điều khiển › Tay cầm hiện tên) */
export const usePad = create<{ connected: boolean; name: string }>(() => ({ connected: false, name: "" }));

const DEF = new Map(REBINDS.map((r) => [r.id, r.def]));
/** thứ tự thẻ Cài đặt (LB / RB) — trùng TABS trong ui/Settings.tsx */
const TAB_ORDER: SettingsTab[] = ["menu", "display", "graphics", "effects", "audio", "controls", "social", "access"];

// ───────────── Menu / bảng ─────────────
const FOCUSABLE = 'button:not([disabled]):not([tabindex="-1"]), a[href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [role="button"], [role="tab"], [role="switch"], [role="radio"], [tabindex]:not([tabindex="-1"])';
const visible = (el: Element) => el.getClientRects().length > 0 && !el.closest('[aria-hidden="true"]');

/** bảng đang mở trên cùng (null = không có bảng nhận tiêu điểm). Thẻ không chặn (data-nonmodal: thẻ hướng dẫn) không tính —
 *  trước đây thẻ hướng dẫn (role="dialog") làm cần trái thành "chọn nút" → không đi được tới khi bấm Bỏ qua bằng chuột.
 *  Thẻ `data-padnav` (thẻ kết quả / dự đoán / công trình của nhà máy) chỉ thành bảng khi tiêu điểm ĐANG ở trong nó (khu tự đưa
 *  tiêu điểm vào — vd. D↓ ở nhà máy); Ⓑ trả tiêu điểm về cảnh. */
function menuRoot(): HTMLElement | null {
  const p = usePrefs.getState();
  if (p.settings) return document.querySelector<HTMLElement>(".w-set");
  if (p.help) return document.querySelector<HTMLElement>(".w-help__card");
  const dl = [...document.querySelectorAll<HTMLElement>('[role="dialog"]:not([data-nonmodal]), [aria-modal="true"]')].filter(visible);
  if (dl.length) return dl[dl.length - 1];
  return padNavRoot();
}
function padNavRoot(): HTMLElement | null {
  const a = document.activeElement as HTMLElement | null;
  const r = a && a !== document.body ? a.closest<HTMLElement>("[data-padnav]") : null;
  return r && visible(r) ? r : null;
}
function inMenu(): boolean {
  const p = usePrefs.getState();
  return !!(p.settings || p.help || useWorld.getState().overlay || menuRoot());
}
function focusables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(visible);
}
function focusEl(el: HTMLElement) {
  el.focus({ preventScroll: false, focusVisible: true } as FocusOptions);
  el.scrollIntoView?.({ block: "nearest", inline: "nearest" });
}
/** phần tử mặc định khi chưa chọn gì: nút "Tiếp", thẻ đang bật, rồi phần tử đầu */
function focusDefault(root: HTMLElement) {
  const el = root.querySelector<HTMLElement>(".w-tut__next, [aria-selected='true'], .is-on") ?? focusables(root)[0];
  if (el && visible(el)) focusEl(el);
}
function focused(root: HTMLElement | null): HTMLElement | null {
  const a = document.activeElement as HTMLElement | null;
  return root && a && a !== document.body && root.contains(a) ? a : null;
}
const box = (el: Element) => {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};

function switchTab(dir: 1 | -1): boolean {
  const cur = usePrefs.getState().settings;
  if (!cur) return false;
  const i = TAB_ORDER.indexOf(cur);
  setPrefs({ settings: TAB_ORDER[(i + dir + TAB_ORDER.length) % TAB_ORDER.length] });
  return true;
}
function stepRange(el: HTMLInputElement, dir: 1 | -1) {
  const step = Number(el.step) || 1;
  const v = Math.min(Number(el.max), Math.max(Number(el.min), Number(el.value) + dir * step));
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(el, String(v));
  el.dispatchEvent(new Event("input", { bubbles: true }));
}
function tapKey(code: string) {
  synthKey("keydown", code);
  synthKey("keyup", code);
}

function navigate(dir: NavDir) {
  const root = menuRoot();
  if (!root) return;
  const cur = focused(root);
  if (!cur) return focusDefault(root);
  if (cur instanceof HTMLInputElement && cur.type === "range" && (dir === "left" || dir === "right")) return stepRange(cur, dir === "left" ? -1 : 1);
  const list = focusables(root).filter((e) => e !== cur);
  const i = spatialPick(box(cur), list.map(box), dir);
  if (i >= 0) return focusEl(list[i]);
  // lên / xuống không có ô trong nón hướng (vd. nút VÀO ở góc dưới phải bản đồ chọn màn khi đang đứng ở chặng bên trái):
  // lấy ô gần nhất phía dưới / trên theo chiều dọc (lệch ngang tính nhẹ) — trước: D↓ kẹt ở hàng chặng cuối
  if (dir === "up" || dir === "down") {
    const c = box(cur);
    const cx = c.x + c.w / 2;
    const cy = c.y + c.h / 2;
    let best: HTMLElement | null = null;
    let bd = Infinity;
    for (const el of list) {
      const b = box(el);
      const dy = dir === "down" ? b.y + b.h / 2 - cy : cy - (b.y + b.h / 2);
      if (dy <= 8) continue;
      const d = dy + Math.abs(b.x + b.w / 2 - cx) * 0.25;
      if (d < bd) {
        bd = d;
        best = el;
      }
    }
    if (best) return focusEl(best);
  }
  // hết ô theo hướng ngang: Cài đặt → đổi thẻ; bảng khác → lật trang (← →)
  if (dir === "left" || dir === "right") {
    if (!switchTab(dir === "left" ? -1 : 1)) tapKey(dir === "left" ? "ArrowLeft" : "ArrowRight");
  }
}

function menuPress(b: Btn) {
  if (b === "A") {
    const root = menuRoot();
    const cur = focused(root);
    if (cur) cur.click();
    else if (root) focusDefault(root);
    else tapKey("Space"); // lời thoại (Story) và bảng không nhận tiêu điểm: Space = tiếp
    return;
  }
  if (b === "B") {
    const pn = padNavRoot();
    tapKey("Escape");
    // thẻ không chặn: Esc có thể chỉ đổi công cụ (thẻ vẫn mở) → luôn trả tiêu điểm về cảnh để tay cầm điều khiển tiếp
    if (pn && document.activeElement instanceof HTMLElement && pn.contains(document.activeElement)) document.activeElement.blur();
    return;
  }
  if (b === "X") return tapKey(DEF.get("interact")!);
  if (b === "LB" || b === "RB") {
    if (!switchTab(b === "LB" ? -1 : 1)) tapKey(b === "LB" ? "ArrowLeft" : "ArrowRight");
  }
}

// ───────────── Đang chơi ─────────────
/** nút đang giữ → hàm nhả (nhả đúng thứ đã bấm, kể cả khi bảng vừa mở giữa chừng) */
/** hàm nhả nhận `cancel` = nhả vì chuyển cảnh / rút tay cầm (không tính là "bấm": không mở ống nhòm / bảng phím) */
const held = new Map<Btn, (cancel?: boolean) => void>();

function holdKey(b: Btn, code: string) {
  synthKey("keydown", code);
  held.set(b, () => synthKey("keyup", code));
}
const block = (d: string) => window.dispatchEvent(new CustomEvent("world-block", { detail: d }));

/**
 * Móc nút riêng theo cảnh (cảnh tự đăng ký / gỡ): trả true = đã xử lý, bỏ qua gán mặc định. Làng Bến Mây: RT = làm việc ở ô,
 * LB / RB = đổi công cụ, D← = giỏ (components/world/scene/farm/farmPad.ts).
 */
export const PAD_SCENE: Partial<Record<string, (b: Btn) => boolean>> = {};

function playPress(b: Btn) {
  const scene = useWorld.getState().scene;
  if (PAD_SCENE[scene]?.(b)) return;
  const expanse = scene === "expanse";
  const id = padAction(b, expanse);
  if (!id) return;
  // vault: phòng có phím riêng — chỉ đi, nhảy, né, tương tác
  if (scene === "vault" && !["jump", "dodge", "interact"].includes(id)) return;
  if (useWorld.getState().overlay === null && usePrefs.getState().photo && b === "B") return setPhoto(false);
  switch (id) {
    case "grapple":
      // cầm cung ở khu chiến đấu: LT giữ = ngắm (như chuột phải), thả = bắn (giữ ≥ 1 s: tụ lực); RT lúc ngắm = bắn nhanh
      if (ENV.armed && curWeapon().id === "bow") {
        startAim();
        held.set(b, (cancel) => endAim(!cancel));
        return;
      }
      return holdKey(b, DEF.get("grapple")!);
    case "scope":
      // L3: bấm = ống nhòm (khi nhả, nếu không phóng); giữ + cần phải dọc = gần / xa (frame)
      S.l3 = { at: performance.now(), zoomed: false };
      held.set(b, (cancel) => {
        const z = S.l3;
        S.l3 = null;
        if (z && !z.zoomed && !cancel) tapKey(DEF.get("scope")!);
      });
      return;
    case "attack":
      attackDown();
      held.set(b, attackUp);
      return;
    case "mine":
      block("mine-start");
      held.set(b, () => block("mine-stop"));
      return;
    case "place":
      return block("place");
    case "weapon":
      return cycleWeapon(1);
    case "weaponPrev":
      return cycleWeapon(-1);
    case "hotbarNext":
    case "hotbarPrev":
      return useWorld.setState((s) => ({ hotbar: (s.hotbar + (id === "hotbarNext" ? 1 : HOTBAR - 1)) % HOTBAR }));
    default: {
      const code = DEF.get(id);
      if (code) holdKey(b, code);
    }
  }
}

function press(b: Btn) {
  if (b === "START") {
    const s = usePrefs.getState();
    if (isCapturing()) cancelKeyCapture();
    return setPrefs({ settings: s.settings ? null : "menu", help: false });
  }
  if (b === "BACK") {
    // bấm = bảng phím (khi nhả); giữ ≥ PAD_HOLD_MS khi đang chơi = bánh xe chat nhanh (frame), thả = gửi ô đang chọn
    S.back = { at: performance.now(), open: false };
    held.set(b, (cancel) => {
      const k = S.back;
      S.back = null;
      if (k?.open) WHEEL.pad?.end("quick");
      else if (!cancel) setPrefs({ help: !usePrefs.getState().help, settings: null });
    });
    return;
  }
  if (isCapturing()) {
    // tay cầm không gán được phím bàn phím: Ⓑ huỷ
    if (b === "B") cancelKeyCapture();
    return;
  }
  if (inMenu()) {
    if (b === "UP" || b === "DOWN" || b === "LEFT" || b === "RIGHT") return; // điều hướng: navTick (có lặp khi giữ)
    return menuPress(b);
  }
  playPress(b);
}
function release(b: Btn, cancel = false) {
  const f = held.get(b);
  held.delete(b);
  f?.(cancel);
}
function releaseAll() {
  for (const b of [...held.keys()]) release(b, true);
}

// ───────────── Vòng đọc ─────────────
const S = {
  raf: 0,
  last: 0,
  mask: 0,
  lt: false,
  rt: false,
  moving: false,
  nav: null as null | { dir: NavDir; at: number; done: number },
  /** L3 đang giữ (phóng máy quay bằng cần phải) */
  l3: null as null | { at: number; zoomed: boolean },
  /** ⧉ đang giữ (mở bánh xe chat nhanh khi giữ đủ lâu) */
  back: null as null | { at: number; open: boolean },
};
const bit = (b: Btn) => 1 << BTN[b];

function frame(now: number) {
  S.raf = requestAnimationFrame(frame);
  const gp = pickPad();
  if (!gp) {
    releaseAll();
    S.mask = 0;
    return;
  }
  const dt = S.last ? (now - S.last) / 1000 : 0;
  S.last = now;
  const btn = (i: number) => gp.buttons[i];
  let mask = 0;
  for (let i = 0; i < 16; i++) {
    const b = btn(i);
    if (!b) continue;
    let on = b.pressed || b.value > 0.5;
    if (i === BTN.LT) on = S.lt = triggerHeld(S.lt, b.value || (b.pressed ? 1 : 0));
    if (i === BTN.RT) on = S.rt = triggerHeld(S.rt, b.value || (b.pressed ? 1 : 0));
    if (on) mask |= 1 << i;
  }
  const { down, up } = buttonEdges(S.mask, mask);
  S.mask = mask;
  const dz = PREFS.padDead;
  const [lx = 0, ly = 0, rx = 0, ry = 0] = gp.axes;
  const lOn = Math.hypot(lx, ly) > dz;
  const rOn = Math.hypot(rx, ry) > dz;
  if (down.length || lOn || rOn) setLastDevice("pad");
  for (const b of up) release(b);
  // đang chuyển cảnh (lỗ sâu / màn chờ — .w-root.is-travel): khoá thao tác như bàn phím / cảm ứng; nút bấm lúc này bị bỏ
  if (transitBusy()) {
    releaseAll();
    if (S.moving) useWorld.setState({ input: { x: 0, y: 0, run: false } });
    S.moving = false;
    S.nav = null;
    return;
  }
  for (const b of down) press(b);

  const menu = inMenu() || isCapturing();
  // cần trái: đi (nhả cần → dừng một lần, không đè bàn phím / cần ảo cảm ứng)
  if (!menu && lOn) {
    // chỉ ghi khi đổi đáng kể (mỗi lần ghi = mọi selector của store chạy lại)
    const mv = stickToMove(lx, ly, dz);
    const cur = useWorld.getState().input;
    if (!S.moving || Math.abs(cur.x - mv.x) > 0.01 || Math.abs(cur.y - mv.y) > 0.01 || cur.run !== mv.run) useWorld.setState({ input: mv });
    S.moving = true;
  } else if (S.moving) {
    useWorld.setState({ input: { x: 0, y: 0, run: false } });
    S.moving = false;
  }
  // giữ ⧉ đủ lâu khi đang chơi → bánh xe chat nhanh
  if (S.back && !S.back.open && !menu && now - S.back.at >= PAD_HOLD_MS && WHEEL.pad) {
    S.back.open = true;
    WHEEL.pad.start("quick");
  }
  if (!menu && WHEEL.open) {
    // bánh xe ping / chat nhanh: cần phải chọn ô (độ dời tuyệt đối; thả cần → giữ ô đang chọn)
    if (rOn) WHEEL.pad?.aim(rx * 120, ry * 120);
  } else if (!menu && S.l3 && rOn) {
    // giữ L3 + cần phải dọc: gần / xa (ống nhòm đang bật: đổi độ phóng)
    const f = stickZoom(ry, dz, dt);
    if (f !== 1) {
      S.l3.zoomed = true;
      if (useScope.getState().on) zoomBy(1 / f);
      else useWorld.setState((st) => ({ camDist: Math.min(10, Math.max(1.6, st.camDist * f)) }));
    }
  } else if (!menu && rOn) {
    const [dx, dy] = stickToLook(rx, ry, dz, dt);
    padLook(dx, dy);
  }
  // menu: D-pad / cần trái chuyển tiêu điểm, giữ thì lặp
  const dir = menu && !isCapturing() ? navDirOf(!!(mask & bit("UP")), !!(mask & bit("DOWN")), !!(mask & bit("LEFT")), !!(mask & bit("RIGHT")), lx, ly) : null;
  if (!dir) S.nav = null;
  else {
    if (!S.nav || S.nav.dir !== dir) S.nav = { dir, at: now, done: 0 };
    const want = navSteps(now - S.nav.at);
    while (S.nav.done < want) {
      S.nav.done++;
      navigate(dir);
    }
  }
}

function sync() {
  const gp = pickPad();
  usePad.setState({ connected: !!gp, name: gp ? gp.id.replace(/\s*\(.*?\)\s*/g, " ").trim().slice(0, 48) : "" });
  if (gp && !S.raf) {
    S.last = 0;
    S.raf = requestAnimationFrame(frame);
  } else if (!gp && S.raf) {
    cancelAnimationFrame(S.raf);
    S.raf = 0;
    releaseAll();
    S.mask = 0;
    if (S.moving) useWorld.setState({ input: { x: 0, y: 0, run: false } });
    S.moving = false;
    if (lastDevice() === "pad") setLastDevice("kb");
  }
}

/** bật đọc tay cầm (WorldClient qua useInputBridge) — trả hàm dọn */
export function startGamepad(): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("gamepadconnected", sync);
  window.addEventListener("gamepaddisconnected", sync);
  sync();
  return () => {
    window.removeEventListener("gamepadconnected", sync);
    window.removeEventListener("gamepaddisconnected", sync);
    if (S.raf) cancelAnimationFrame(S.raf);
    S.raf = 0;
    releaseAll();
  };
}
