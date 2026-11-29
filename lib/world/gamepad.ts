/**
 * Tay cầm (thuần — chạy được trong test): bố cục nút chuẩn (Gamepad API "standard"), vùng chết + đường cong cần,
 * bảng nút → hành động, ký hiệu nút (Ⓐ Ⓑ…), chọn gợi ý phím theo thiết bị vừa dùng, lặp D-pad trong menu, rung.
 * Vòng đọc tay cầm mỗi khung + phát hành động: components/world/input/gamepad.ts.
 */
import type { L } from "./i18n";

/** chỉ số nút trong bố cục "standard" (Xbox: A B X Y; PlayStation: ✕ ○ □ △) */
export const BTN = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9, L3: 10, R3: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 } as const;
export type Btn = keyof typeof BTN;
export const BTN_NAMES = Object.keys(BTN) as Btn[];

/** ký hiệu chữ của nút (huy hiệu nhỏ trên lời nhắc) */
export const GLYPH: Record<Btn, string> = { A: "Ⓐ", B: "Ⓑ", X: "Ⓧ", Y: "Ⓨ", LB: "LB", RB: "RB", LT: "LT", RT: "RT", BACK: "⧉", START: "☰", L3: "L3", R3: "R3", UP: "D↑", DOWN: "D↓", LEFT: "D←", RIGHT: "D→" };

export type Device = "kb" | "pad" | "touch";

export interface PadBind {
  btn: Btn;
  /** id hành động (trùng KEYBINDS / REBINDS) — dùng cho gợi ý phím */
  id: string;
  /** chỉ ở Vùng Kỳ quan (thanh nhanh, đặt / đào khối) */
  expanse?: boolean;
  /** không ở Vùng Kỳ quan */
  noExpanse?: boolean;
  label: L;
}

/**
 * Bố cục mặc định (khi đang chơi). Trong menu / bảng: D-pad (hoặc cần trái) di chuyển tiêu điểm, Ⓐ chọn, Ⓑ đóng,
 * LB / RB (và D← D→) đổi thẻ Cài đặt / lật trang.
 */
export const PAD_BINDS: readonly PadBind[] = [
  { btn: "A", id: "jump", label: { en: "Jump · again in the air: glide", vi: "Nhảy · lần nữa trên không: lượn" } },
  { btn: "B", id: "dodge", label: { en: "Dodge (hold: run) · close panel", vi: "Né (giữ: chạy) · đóng bảng" } },
  { btn: "X", id: "interact", label: { en: "Interact / talk", vi: "Tương tác / trò chuyện" } },
  { btn: "Y", id: "ping", label: { en: "Ping (hold + RS: pick)", vi: "Ping (giữ + RS: chọn)" } },
  { btn: "LT", id: "grapple", label: { en: "Web line (hold: swing) · bow: aim", vi: "Tơ nhện (giữ: đu) · cung: ngắm" } },
  { btn: "RT", id: "attack", noExpanse: true, label: { en: "Attack (hold: charged)", vi: "Đánh (giữ: tụ lực)" } },
  { btn: "RT", id: "mine", expanse: true, label: { en: "Mine / hit (hold)", vi: "Đào / đánh (giữ)" } },
  { btn: "LB", id: "weaponPrev", noExpanse: true, label: { en: "Previous weapon", vi: "Vũ khí trước" } },
  { btn: "RB", id: "weapon", noExpanse: true, label: { en: "Next weapon", vi: "Vũ khí sau" } },
  { btn: "LB", id: "hotbarPrev", expanse: true, label: { en: "Hotbar ←", vi: "Thanh nhanh ←" } },
  { btn: "RB", id: "hotbarNext", expanse: true, label: { en: "Hotbar →", vi: "Thanh nhanh →" } },
  { btn: "UP", id: "skill", label: { en: "Skill", vi: "Kỹ năng" } },
  { btn: "RIGHT", id: "burst", label: { en: "Burst", vi: "Tuyệt kỹ" } },
  { btn: "DOWN", id: "emotes", noExpanse: true, label: { en: "Emotes", vi: "Động tác" } },
  { btn: "LEFT", id: "bag", noExpanse: true, label: { en: "Bag", vi: "Túi đồ" } },
  { btn: "DOWN", id: "place", expanse: true, label: { en: "Place block", vi: "Đặt khối" } },
  { btn: "LEFT", id: "craft", expanse: true, label: { en: "Crafting", vi: "Chế tạo" } },
  { btn: "L3", id: "scope", label: { en: "Binoculars · hold + RS ↕: zoom", vi: "Ống nhòm · giữ + RS ↕: gần / xa" } },
  { btn: "R3", id: "moves", label: { en: "Moveset card", vi: "Thẻ thế võ" } },
  { btn: "START", id: "menu", label: { en: "Menu & settings", vi: "Menu & cài đặt" } },
  { btn: "BACK", id: "help", label: { en: "Keys & controls · hold + RS: quick chat", vi: "Phím & điều khiển · giữ + RS: chat nhanh" } },
];

/** gợi ý không gắn với một nút (cần, menu) */
const EXTRA_HINT: Record<string, string> = { move: "LS", arrows: "LS", look: "RS", zoom: "RS", esc: GLYPH.B, fwd: "LS", left: "LS", back: "LS", right: "LS" };

/** Ký hiệu tay cầm cho hành động `id` (null = hành động không có nút tay cầm → dùng phím bàn phím) */
export function padHint(id: string, expanse = false): string | null {
  const b = PAD_BINDS.find((p) => p.id === id && !(expanse ? p.noExpanse : p.expanse)) ?? PAD_BINDS.find((p) => p.id === id);
  if (b) return GLYPH[b.btn];
  return EXTRA_HINT[id] ?? null;
}

/** Nút tay cầm đang gắn với hành động nào (theo khu) */
export function padAction(btn: Btn, expanse: boolean): string | null {
  return PAD_BINDS.find((p) => p.btn === btn && !(expanse ? p.noExpanse : p.expanse))?.id ?? null;
}

/** Chọn chữ gợi ý theo thiết bị vừa dùng: tay cầm → ký hiệu nút (nếu có), còn lại → phím bàn phím */
export function hintFor(id: string, device: Device, kb: string, expanse = false): string {
  if (device === "pad") return padHint(id, expanse) ?? kb;
  return kb;
}

// ───────────── Cần ─────────────
export const DEADZONE = { def: 0.15, min: 0.05, max: 0.4 } as const;

/** vùng chết tròn + co giãn lại 0…1 (không "nhảy" ở mép vùng chết); độ lớn kẹp ≤ 1 */
export function radialDeadzone(x: number, y: number, dz: number): [number, number] {
  const m = Math.hypot(x, y);
  if (!Number.isFinite(m) || m <= dz || m === 0) return [0, 0];
  const s = Math.min(1, (m - dz) / Math.max(1e-6, 1 - dz));
  return [(x / m) * s, (y / m) * s];
}

/** đường cong giữ dấu: nhỏ thì tinh (ngắm), đẩy hết thì nhanh — |v|^exp */
export function lookCurve(v: number, exp = 2): number {
  return Math.sign(v) * Math.pow(Math.min(1, Math.abs(v)), exp);
}

/** đẩy cần ≥ ngưỡng này (sau vùng chết) = chạy */
export const RUN_AT = 0.9;

/** cần trái → input của nhân vật (y Gamepad API dương = kéo xuống → đổi dấu: y dương = đi tới) */
export function stickToMove(x: number, y: number, dz: number): { x: number; y: number; run: boolean } {
  const [ax, ay] = radialDeadzone(x, y, dz);
  const m = Math.hypot(ax, ay);
  return { x: ax, y: ay === 0 ? 0 : -ay, run: m >= RUN_AT };
}

/** tốc độ quay máy (px chuột tương đương / giây) khi đẩy hết cần phải — nhân với hệ số chuột 0,0028 ≈ 2,6 rad/s */
export const LOOK_SPEED = 930;

/** cần phải → độ dời "chuột" trong khung dt (giây); độ nhạy + đảo trục Y áp dụng sau (lookDelta, giống chuột) */
export function stickToLook(x: number, y: number, dz: number, dt: number): [number, number] {
  const [ax, ay] = radialDeadzone(x, y, dz);
  const d = Math.min(0.1, Math.max(0, dt));
  return [lookCurve(ax) * LOOK_SPEED * d, lookCurve(ay) * LOOK_SPEED * d * 0.8];
}

/** giữ nút lâu hơn ngần này = "giữ" (L3 + cần phải: phóng; ⧉: chat nhanh) — nhả sớm hơn = bấm (ống nhòm / bảng phím) */
export const PAD_HOLD_MS = 260;
/** tốc độ phóng máy quay bằng cần phải khi giữ L3 (lần / giây, theo hàm mũ — đều tay ở mọi khoảng cách) */
export const ZOOM_RATE = 1.6;

/**
 * Giữ L3 + cần phải dọc → hệ số nhân khoảng cách máy quay trong khung dt (giây): đẩy xuống (y dương) = lùi xa (> 1),
 * đẩy lên = lại gần (< 1), trong vùng chết = 1. Chỉ trục dọc (trục ngang không đổi gì).
 */
export function stickZoom(y: number, dz: number, dt: number): number {
  const a = Math.abs(y);
  if (!Number.isFinite(y) || a <= dz) return 1;
  const v = Math.sign(y) * Math.min(1, (a - dz) / Math.max(1e-6, 1 - dz));
  return Math.exp(v * ZOOM_RATE * Math.min(0.1, Math.max(0, dt)));
}

/** cò (0…1) có trễ: bấm khi vượt `on`, nhả khi dưới `off` — tránh rung bật tắt quanh ngưỡng */
export function triggerHeld(prev: boolean, value: number, on = 0.55, off = 0.35): boolean {
  return prev ? value > off : value >= on;
}

/** nút nào vừa bấm / vừa nhả giữa hai mặt nạ bit */
export function buttonEdges(prev: number, cur: number): { down: Btn[]; up: Btn[] } {
  const down: Btn[] = [];
  const up: Btn[] = [];
  for (const b of BTN_NAMES) {
    const bit = 1 << BTN[b];
    if (cur & bit && !(prev & bit)) down.push(b);
    if (prev & bit && !(cur & bit)) up.push(b);
  }
  return { down, up };
}

/** số lần "bước" một nút điều hướng giữ `held` ms phải phát (1 khi bấm, rồi lặp sau `delay`, mỗi `every`) */
export function navSteps(held: number, delay = 380, every = 110): number {
  if (held < 0) return 0;
  if (held < delay) return 1;
  return 2 + Math.floor((held - delay) / every);
}

/** bước tiêu điểm vòng quanh danh sách n mục (i = −1: chưa chọn → mục đầu / cuối) */
export function stepIndex(n: number, i: number, dir: 1 | -1): number {
  if (n <= 0) return -1;
  if (i < 0 || i >= n) return dir > 0 ? 0 : n - 1;
  return (i + dir + n) % n;
}

/** mẫu rung của navigator.vibrate → rung tay cầm (dual-rumble): tổng thời gian rung + cường độ */
export function rumbleOf(pattern: number | readonly number[]): { duration: number; strong: number; weak: number } {
  const arr = typeof pattern === "number" ? [pattern] : [...pattern];
  let on = 0;
  for (let i = 0; i < arr.length; i += 2) on += Math.max(0, arr[i] || 0);
  const duration = Math.min(400, Math.round(on));
  const k = Math.min(1, duration / 120);
  return { duration, strong: Math.round(k * 0.7 * 100) / 100, weak: Math.round((0.3 + k * 0.5) * 100) / 100 };
}

// ───────────── Điều hướng menu bằng D-pad ─────────────
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export type NavDir = "up" | "down" | "left" | "right";

/**
 * Chọn ô kế tiếp theo hướng (điều hướng không gian, như TV / máy chơi game): chỉ xét ô nằm hẳn về phía đó,
 * điểm = khoảng cách theo hướng + 2 × độ lệch ngang → ưu tiên ô thẳng hàng. −1 = không còn ô nào phía đó.
 */
export function spatialPick(from: Box, cands: readonly Box[], dir: NavDir): number {
  const cx = from.x + from.w / 2;
  const cy = from.y + from.h / 2;
  let best = -1;
  let bestS = Infinity;
  cands.forEach((c, i) => {
    const dx = c.x + c.w / 2 - cx;
    const dy = c.y + c.h / 2 - cy;
    const main = dir === "right" ? dx : dir === "left" ? -dx : dir === "down" ? dy : -dy;
    const cross = dir === "left" || dir === "right" ? Math.abs(dy) : Math.abs(dx);
    if (main <= 1) return;
    const s = main + cross * 2;
    if (s < bestS) {
      bestS = s;
      best = i;
    }
  });
  return best;
}

/** hướng điều hướng từ D-pad (ưu tiên) hoặc cần trái đẩy quá `at` (trục lớn hơn thắng) */
export function navDirOf(up: boolean, down: boolean, left: boolean, right: boolean, lx: number, ly: number, at = 0.6): NavDir | null {
  if (up !== down) return up ? "up" : "down";
  if (left !== right) return left ? "left" : "right";
  if (Math.max(Math.abs(lx), Math.abs(ly)) < at) return null;
  return Math.abs(ly) >= Math.abs(lx) ? (ly < 0 ? "up" : "down") : lx < 0 ? "left" : "right";
}
