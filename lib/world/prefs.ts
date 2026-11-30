/**
 * Tuỳ chọn người chơi ngoài đồ hoạ (thuần — chạy được trong test): hiển thị, điều khiển, trợ năng + BẢNG PHÍM duy nhất
 * (bảng phím tắt `?` sinh từ đây; test kiểm không trùng phím). Store: components/world/ui/prefs.ts (localStorage "world.prefs").
 */
import type { L } from "./i18n";
import { DEADZONE, hintFor, type Device } from "./gamepad";
import { codeLabel, codeOf, isRebindable, liveBinds, sanitizeBinds } from "./keymap";

export interface Prefs {
  /** ẩn mọi chữ trên đầu vật (tên NPC / người chơi, biển trạm, nhãn công thức) */
  hideLabels: boolean;
  /** hiện gợi ý (phím trên nút, gợi ý bay / ống nhòm, mục tiêu nhiệm vụ chi tiết, toast điều khiển) */
  guide: boolean;
  /** đã xem thẻ hướng dẫn đầu game */
  tutDone: boolean;
  /** độ nhạy chuột / vuốt (nhân) 0,3…3 */
  sens: number;
  invertY: boolean;
  /** góc nhìn cơ bản (độ) */
  fov: number;
  /** cường độ rung máy quay 0…1 */
  shake: number;
  /** cường độ chớp / khung chấn toàn màn hình 0…1 */
  flash: number;
  /** ánh sáng chập chờn nhanh (đèn hỏng, pin yếu) — MẶC ĐỊNH TẮT: chỉ mờ dần chậm + tiếng rè / phụ đề (lib/world/archiveFlicker.ts) */
  flicker: boolean;
  /** cỡ giao diện 0,8…1,3 */
  uiScale: number;
  /** khu vực lần chơi trước (gợi ý "Tiếp tục") */
  lastScene: string;
  /** thẻ mặt chibi trên nhân vật: tắt / che mặt (mặt nạ giấy) / trước ngực / trên đầu */
  face: FaceSpot;
  /** giữ thẻ mặt trong chế độ chụp ảnh */
  facePhoto: boolean;
  /** hiện thẻ mặt của người chơi khác (mẫu chibi vẽ sẵn; ảnh tự tải chỉ khi đã duyệt và bật faceOthersImg) */
  faceOthers: boolean;
  /** nội dung thẻ mặt của mình: nhân vật chibi / ảnh tự tải (docs/ai-reviews/cdn-assets/PLAN.md) */
  faceSrc: FaceSrc;
  /** hiện ảnh tự tải (đã duyệt) của người khác; tắt → luôn thấy mẫu chibi của họ */
  faceOthersImg: boolean;
  /** cho bạn cùng tổ dùng tơ nhện kéo em về phía bạn ấy (chỉ bạn cùng tổ; người lạ không bao giờ kéo được) */
  yankMe: boolean;
  /** bảng đo tơ nhện (L, chu kỳ, vận tốc đáy + thử thách) */
  ropeHud: boolean;
  /** chat (coop-chat): nhận / hiện chat (tắt = ẩn ô chat, bong bóng, không nhận tin) */
  chat: boolean;
  /** bong bóng chat trên đầu */
  bubbles: boolean;
  /** cỡ chữ chat: 0 nhỏ · 1 vừa · 2 lớn */
  chatSize: number;
  /** rung điện thoại (navigator.vibrate) khi trúng đòn / bị đánh / ping — cũng bật / tắt rung tay cầm */
  vibrate: boolean;
  /** phím đã đổi: id hành động → KeyboardEvent.code (chỉ phím khác mặc định) — lib/world/keymap.ts */
  keys: Record<string, string>;
  /** vùng chết cần tay cầm 0,05…0,4 */
  padDead: number;
}

export type FaceSpot = "off" | "mask" | "chest" | "above";
export type FaceSrc = "chibi" | "photo";
export const FACE_SPOTS: readonly FaceSpot[] = ["off", "mask", "chest", "above"];

export const DEFAULT_PREFS: Prefs = { hideLabels: false, guide: true, tutDone: false, sens: 1, invertY: false, fov: 45, shake: 1, flash: 1, flicker: false, uiScale: 1, lastScene: "", face: "off", facePhoto: false, faceOthers: true, faceSrc: "chibi", faceOthersImg: true, yankMe: true, ropeHud: false, chat: true, bubbles: true, chatSize: 1, vibrate: true, keys: {}, padDead: DEADZONE.def };

export const LIMITS = {
  sens: [0.3, 3],
  fov: [35, 75],
  shake: [0, 1],
  flash: [0, 1],
  uiScale: [0.8, 1.3],
  padDead: [DEADZONE.min, DEADZONE.max],
} as const;

const num = (v: unknown, [lo, hi]: readonly [number, number], d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);

/** Đọc dữ liệu đã lưu: giá trị sai kiểu / ngoài khoảng → kẹp hoặc lấy mặc định; khoá lạ bị bỏ */
export function sanitizePrefs(raw: unknown): Prefs {
  const v = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const d = DEFAULT_PREFS;
  return {
    hideLabels: bool(v.hideLabels, d.hideLabels),
    guide: bool(v.guide, d.guide),
    tutDone: bool(v.tutDone, d.tutDone),
    sens: num(v.sens, LIMITS.sens, d.sens),
    invertY: bool(v.invertY, d.invertY),
    fov: Math.round(num(v.fov, LIMITS.fov, d.fov)),
    shake: num(v.shake, LIMITS.shake, d.shake),
    flash: num(v.flash, LIMITS.flash, d.flash),
    flicker: bool(v.flicker, d.flicker),
    uiScale: num(v.uiScale, LIMITS.uiScale, d.uiScale),
    lastScene: typeof v.lastScene === "string" && /^[a-z]{2,12}$/.test(v.lastScene) ? v.lastScene : d.lastScene,
    face: FACE_SPOTS.includes(v.face as FaceSpot) ? (v.face as FaceSpot) : d.face,
    facePhoto: bool(v.facePhoto, d.facePhoto),
    faceOthers: bool(v.faceOthers, d.faceOthers),
    faceSrc: v.faceSrc === "photo" ? "photo" : "chibi",
    faceOthersImg: bool(v.faceOthersImg, d.faceOthersImg),
    yankMe: bool(v.yankMe, d.yankMe),
    ropeHud: bool(v.ropeHud, d.ropeHud),
    chat: bool(v.chat, d.chat),
    bubbles: bool(v.bubbles, d.bubbles),
    chatSize: v.chatSize === 0 || v.chatSize === 1 || v.chatSize === 2 ? v.chatSize : d.chatSize,
    vibrate: bool(v.vibrate, d.vibrate),
    keys: sanitizeBinds(v.keys),
    padDead: num(v.padDead, LIMITS.padDead, d.padDead),
  };
}

/** Xoay máy quay từ độ dời chuột / ngón: [dYaw, dPitch] theo độ nhạy + đảo trục Y */
export function lookDelta(dx: number, dy: number, k: number, p: Pick<Prefs, "sens" | "invertY">): [number, number] {
  const kk = k * p.sens;
  return [dx * kk, (p.invertY ? -dy : dy) * kk];
}

// ───────────── Bảng phím ─────────────
export type BindGroup = "move" | "combat" | "world" | "ui";
export interface KeyBind {
  id: string;
  /** phím hiển thị (một phím có thể có nhiều cách bấm) */
  keys: string[];
  group: BindGroup;
  label: L;
  /** chỉ ở cảnh / tình huống riêng (cùng phím được dùng lại ở chỗ khác không đụng nhau) */
  scope?: "global" | "vault" | "expanse" | "valley" | "hub";
}

export const KEYBINDS: KeyBind[] = [
  { id: "move", keys: ["W", "A", "S", "D"], group: "move", label: { en: "Move", vi: "Di chuyển" } },
  { id: "arrows", keys: ["↑", "←", "↓", "→"], group: "move", label: { en: "Move (arrows)", vi: "Di chuyển (mũi tên)" } },
  { id: "jump", keys: ["Space"], group: "move", label: { en: "Jump · press again in the air to glide", vi: "Nhảy · bấm lần nữa trên không để lượn" } },
  { id: "dodge", keys: ["Shift"], group: "move", label: { en: "Tap: dodge · hold: run", vi: "Nhấn: né · giữ: chạy" } },
  { id: "look", keys: ["Mouse"], group: "move", label: { en: "Look around (click the scene to lock the cursor)", vi: "Nhìn quanh (bấm vào cảnh để khoá chuột)" } },
  { id: "zoom", keys: ["Wheel"], group: "move", label: { en: "Camera distance", vi: "Khoảng cách máy quay" } },
  { id: "grapple", keys: ["V"], group: "move", label: { en: "Web line · tap: zip to the anchor · hold: swing", vi: "Tơ nhện · chạm: kéo tới điểm bám · giữ: đu" } },
  { id: "attack", keys: ["LMB"], group: "combat", label: { en: "Attack combo · hold = charged", vi: "Chuỗi đòn · giữ = tụ lực" } },
  { id: "alt", keys: ["RMB"], group: "combat", label: { en: "Dodge / aim (bow)", vi: "Né / ngắm (cung)" } },
  { id: "skill", keys: ["E"], group: "combat", label: { en: "Skill", vi: "Kỹ năng" } },
  { id: "burst", keys: ["Q"], group: "combat", label: { en: "Burst", vi: "Tuyệt kỹ" } },
  { id: "weapon", keys: ["R"], group: "combat", label: { en: "Switch weapon", vi: "Đổi vũ khí" } },
  { id: "tune", keys: ["X"], group: "combat", label: { en: "Tune weapon parameter", vi: "Chỉnh tham số vũ khí" } },
  { id: "moves", keys: ["H"], group: "combat", label: { en: "Moveset card", vi: "Thẻ thế võ" } },
  { id: "sigil", keys: ["T"], group: "combat", label: { en: "Draw a sigil", vi: "Vẽ phù chú" } },
  { id: "interact", keys: ["F"], group: "world", label: { en: "Interact / talk", vi: "Tương tác / trò chuyện" } },
  { id: "scope", keys: ["Z"], group: "world", label: { en: "Binoculars", vi: "Ống nhòm" } },
  { id: "emotes", keys: ["G"], group: "world", label: { en: "Emotes", vi: "Động tác" } },
  { id: "bag", keys: ["B", "I"], group: "world", label: { en: "Bag", vi: "Túi đồ" } },
  { id: "archive", keys: ["J"], group: "world", label: { en: "Archive of Theorems", vi: "Thư khố Định lý" } },
  { id: "map", keys: ["M"], group: "world", scope: "hub", label: { en: "Plaza map · guide me to a gate", vi: "Bản đồ Quảng trường · dẫn đường tới cổng" } },
  { id: "labels", keys: ["L"], group: "ui", label: { en: "Hide / show overhead text", vi: "Ẩn / hiện chữ trên đầu" } },
  { id: "photo", keys: ["P"], group: "ui", label: { en: "Photo mode (hide all UI)", vi: "Chế độ chụp ảnh (ẩn giao diện)" } },
  { id: "shot", keys: ["K"], group: "ui", label: { en: "Screenshot (PNG)", vi: "Chụp màn hình (PNG)" } },
  { id: "chat", keys: ["Enter"], group: "ui", label: { en: "Chat (type · Esc closes)", vi: "Trò chuyện (gõ chữ · Esc đóng)" } },
  { id: "ping", keys: ["Y", "MMB"], group: "ui", label: { en: "Ping · tap: here · hold: wheel", vi: "Ping · chạm: ở đây · giữ: bánh xe" } },
  { id: "quick", keys: ["U"], group: "ui", label: { en: "Quick chat wheel (hold)", vi: "Bánh xe chat nhanh (giữ)" } },
  { id: "party", keys: ["O"], group: "ui", label: { en: "Party · look at a player: invite card · otherwise: players nearby", vi: "Tổ đội · nhìn vào người chơi: thẻ mời · không: người quanh đây" } },
  { id: "friends", keys: ["N"], group: "ui", label: { en: "Friends · who's online · messages", vi: "Bạn bè · ai đang online · nhắn riêng" } },
  { id: "help", keys: ["?", "F1"], group: "ui", label: { en: "Keys & gestures", vi: "Phím tắt & cử chỉ" } },
  { id: "esc", keys: ["Esc"], group: "ui", label: { en: "Close panel / free the cursor", vi: "Đóng bảng / nhả chuột" } },
  { id: "craft", keys: ["C"], group: "world", scope: "expanse", label: { en: "Crafting (Wonder Expanse)", vi: "Chế tạo (Vùng Kỳ quan)" } },
];

/** Cử chỉ cảm ứng (điện thoại) */
export const TOUCH_GESTURES: { icon: "joystick" | "swipe" | "pinch" | "tap" | "buttons"; label: L }[] = [
  { icon: "joystick", label: { en: "Left thumb stick: move (push to the edge to run)", vi: "Cần trái: di chuyển (đẩy sát mép để chạy)" } },
  { icon: "swipe", label: { en: "Swipe the right side: look around", vi: "Vuốt nửa phải: nhìn quanh" } },
  { icon: "pinch", label: { en: "Pinch with two fingers: camera distance", vi: "Chụm hai ngón: khoảng cách máy quay" } },
  { icon: "tap", label: { en: "Tap the hand bubble: interact / talk", vi: "Chạm bong bóng bàn tay: tương tác / trò chuyện" } },
  { icon: "buttons", label: { en: "Right-hand buttons: attack, skill, burst, jump, dodge, web line", vi: "Cụm nút bên phải: đánh, kỹ năng, tuyệt kỹ, nhảy, né, tơ nhện" } },
];

/** Chuẩn hoá phím để so trùng (không phân biệt hoa thường) */
const norm = (k: string) => k.trim().toLowerCase();

/** Các cặp trùng phím trong cùng phạm vi (global trùng với mọi phạm vi) — [phím, id1, id2] */
export function findKeyConflicts(binds: readonly KeyBind[]): [string, string, string][] {
  const out: [string, string, string][] = [];
  for (let i = 0; i < binds.length; i++)
    for (let j = i + 1; j < binds.length; j++) {
      const a = binds[i];
      const b = binds[j];
      const sa = a.scope ?? "global";
      const sb = b.scope ?? "global";
      if (sa !== "global" && sb !== "global" && sa !== sb) continue;
      for (const k of a.keys) if (b.keys.some((x) => norm(x) === norm(k))) out.push([k, a.id, b.id]);
    }
  return out;
}

// ───────────── Gợi ý phím sống (đổi phím + thiết bị vừa dùng) ─────────────
let device: Device = "kb";
let expanseCtx = false;
const devSubs = new Set<(d: Device) => void>();
/** thiết bị vừa dùng (components/world/input/* ghi): bàn phím + chuột / tay cầm / cảm ứng */
export const lastDevice = (): Device => device;
export function setLastDevice(d: Device) {
  if (d === device) return;
  device = d;
  for (const f of devSubs) f(d);
}
export function onDeviceChange(f: (d: Device) => void): () => void {
  devSubs.add(f);
  return () => devSubs.delete(f);
}
/** đang ở Vùng Kỳ quan (nút tay cầm LB/RB, D-pad đổi nghĩa) */
export function setHintScene(expanse: boolean) {
  expanseCtx = expanse;
}

/** phím BÀN PHÍM hiện tại của một hành động (theo phím đã đổi) — "F", "Space", "Shift"… */
export function kbKeyOf(id: string): string {
  if (isRebindable(id)) return codeLabel(codeOf(liveBinds(), id));
  if (id === "move") return ["fwd", "left", "back", "right"].map(kbKeyOf).join("");
  return KEYBINDS.find((b) => b.id === id)?.keys[0] ?? "";
}

/** gợi ý phím của một hành động (hiện trên nút: "(L)") — theo phím đã đổi; vừa dùng tay cầm → ký hiệu nút (Ⓧ…) */
export function keyOf(id: string): string {
  return hintFor(id, device, kbKeyOf(id), expanseCtx);
}

/** Các phím hiện trong bảng phím `?` cho một mục — phím đã đổi + phím phụ (I, MMB…) chưa bị hành động khác lấy */
export function liveKeys(b: KeyBind): string[] {
  if (b.id === "move") return ["fwd", "left", "back", "right"].map(kbKeyOf);
  if (!isRebindable(b.id)) return b.keys;
  const taken = new Set(Object.values(liveBinds()).map((c) => codeLabel(c).toLowerCase()));
  return [kbKeyOf(b.id), ...b.keys.slice(1).filter((k) => !taken.has(k.toLowerCase()))];
}

/** thay "{key:interact}" trong chuỗi bằng gợi ý phím sống — i18n t() gọi cho mọi chuỗi giao diện */
export function fillKeys(s: string): string {
  return s.includes("{key:") ? s.replace(/\{key:([a-zA-Z]+)\}/g, (_, id: string) => keyOf(id)) : s;
}
