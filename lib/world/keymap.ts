/**
 * Đổi phím (thuần — chạy được trong test): bảng hành động đổi được phím, kiểm trùng (đổi chỗ / cướp phím phụ),
 * đặt lại, bảng ánh xạ phím thật → phím mặc định cho lớp chuyển phím (components/world/input/keyRemap.ts), nhãn phím.
 *
 * Cách hoạt động: mọi bộ xử lý phím trong game vẫn so với phím MẶC ĐỊNH (F, E, Space…). Lớp chuyển phím bắt phím thật
 * ở pha capture rồi phát lại một KeyboardEvent mang phím mặc định của hành động → không phải sửa hàng chục bộ xử lý.
 * Phím mặc định đã bị chuyển đi (không còn hành động nào dùng) thì bị nuốt.
 *
 * Mã phím là KeyboardEvent.code (theo vị trí phím: AZERTY bấm chỗ chữ W vẫn ra "KeyW" → đổi phím mới là cách đúng).
 * Lưu: Prefs.keys (chỉ các phím khác mặc định) — lib/world/prefs.ts.
 */
import type { L } from "./i18n";

export type RebindGroup = "move" | "combat" | "world" | "ui";
export interface Rebind {
  id: string;
  /** phím mặc định (KeyboardEvent.code) */
  def: string;
  group: RebindGroup;
  /** nhãn ngắn cho bảng đổi phím */
  label: L;
}

/** Các hành động đổi được phím — id trùng KEYBINDS (lib/world/prefs.ts), riêng 4 hướng đi tách ra fwd/left/back/right */
export const REBINDS: readonly Rebind[] = [
  { id: "fwd", def: "KeyW", group: "move", label: { en: "Forward", vi: "Đi tới" } },
  { id: "left", def: "KeyA", group: "move", label: { en: "Left", vi: "Sang trái" } },
  { id: "back", def: "KeyS", group: "move", label: { en: "Back", vi: "Lùi" } },
  { id: "right", def: "KeyD", group: "move", label: { en: "Right", vi: "Sang phải" } },
  { id: "jump", def: "Space", group: "move", label: { en: "Jump / glide", vi: "Nhảy / lượn" } },
  { id: "dodge", def: "ShiftLeft", group: "move", label: { en: "Dodge / run", vi: "Né / chạy" } },
  { id: "grapple", def: "KeyV", group: "move", label: { en: "Web line", vi: "Tơ nhện" } },
  { id: "skill", def: "KeyE", group: "combat", label: { en: "Skill", vi: "Kỹ năng" } },
  { id: "burst", def: "KeyQ", group: "combat", label: { en: "Burst", vi: "Tuyệt kỹ" } },
  { id: "weapon", def: "KeyR", group: "combat", label: { en: "Switch weapon", vi: "Đổi vũ khí" } },
  { id: "tune", def: "KeyX", group: "combat", label: { en: "Tune weapon", vi: "Chỉnh vũ khí" } },
  { id: "moves", def: "KeyH", group: "combat", label: { en: "Moveset", vi: "Thẻ thế võ" } },
  { id: "sigil", def: "KeyT", group: "combat", label: { en: "Draw a sigil", vi: "Vẽ phù chú" } },
  { id: "interact", def: "KeyF", group: "world", label: { en: "Interact", vi: "Tương tác" } },
  { id: "scope", def: "KeyZ", group: "world", label: { en: "Binoculars", vi: "Ống nhòm" } },
  { id: "emotes", def: "KeyG", group: "world", label: { en: "Emotes", vi: "Động tác" } },
  { id: "bag", def: "KeyB", group: "world", label: { en: "Bag", vi: "Túi đồ" } },
  { id: "archive", def: "KeyJ", group: "world", label: { en: "Archive", vi: "Thư khố" } },
  { id: "craft", def: "KeyC", group: "world", label: { en: "Crafting", vi: "Chế tạo" } },
  { id: "map", def: "KeyM", group: "world", label: { en: "Plaza map", vi: "Bản đồ" } },
  { id: "labels", def: "KeyL", group: "ui", label: { en: "Overhead text", vi: "Chữ trên đầu" } },
  { id: "photo", def: "KeyP", group: "ui", label: { en: "Photo mode", vi: "Chụp ảnh" } },
  { id: "shot", def: "KeyK", group: "ui", label: { en: "Screenshot", vi: "Lưu PNG" } },
  { id: "chat", def: "Enter", group: "ui", label: { en: "Chat", vi: "Trò chuyện" } },
  { id: "ping", def: "KeyY", group: "ui", label: { en: "Ping", vi: "Ping" } },
  { id: "quick", def: "KeyU", group: "ui", label: { en: "Quick chat", vi: "Chat nhanh" } },
  { id: "party", def: "KeyO", group: "ui", label: { en: "Party", vi: "Tổ đội" } },
  { id: "friends", def: "KeyN", group: "ui", label: { en: "Friends", vi: "Bạn bè" } },
];
const BY_ID = new Map(REBINDS.map((r) => [r.id, r]));
export const isRebindable = (id: string) => BY_ID.has(id);

/** phím đổi chỗ: id → code (chỉ những phím KHÁC mặc định) */
export type Binds = Readonly<Record<string, string>>;

/** bên phải / bàn số gộp về một phím (Shift phải = Shift trái…) */
export function normCode(code: string): string {
  if (code === "ShiftRight") return "ShiftLeft";
  if (code === "ControlRight") return "ControlLeft";
  if (code === "AltRight") return "AltLeft";
  if (code === "NumpadEnter") return "Enter";
  return code;
}

/** Phím giữ riêng: Esc (đóng / nhả chuột), F1 và ? (bảng phím), mũi tên (đi + lật trang), Tab, 1–9 (thanh nhanh), phím trình duyệt */
export function isReserved(code: string): boolean {
  return /^(Escape|F1|F5|F11|F12|Slash|Tab|Arrow(Up|Down|Left|Right)|Digit[1-9]|Meta(Left|Right)|OS(Left|Right)|ContextMenu|PageUp|PageDown|Home|End|Insert|Delete|PrintScreen)$/.test(code);
}

/** Gán được cho một hành động: chữ, 0, dấu câu, bàn số, Space/Enter/Shift/Ctrl/Alt, Backspace, CapsLock, F2–F10 (trừ F5) */
export function isBindable(code: string): boolean {
  const c = normCode(code);
  if (isReserved(c)) return false;
  return /^(Key[A-Z]|Digit0|Numpad[0-9]|Numpad(Add|Subtract|Multiply|Divide|Decimal)|Space|Enter|ShiftLeft|ControlLeft|AltLeft|Backquote|Minus|Equal|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Comma|Period|IntlBackslash|Backspace|CapsLock|F[2-46-9]|F10)$/.test(c);
}

/** phím hiện tại của một hành động */
export function codeOf(binds: Binds, id: string): string {
  return binds[id] ?? BY_ID.get(id)?.def ?? "";
}

/** chỉ giữ phím khác mặc định của hành động có thật */
function compact(m: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const r of REBINDS) if (m[r.id] && m[r.id] !== r.def) out[r.id] = m[r.id];
  return out;
}

/** Hành động đang trùng phím (sau đổi phím) — [code, id1, id2]; dữ liệu hợp lệ luôn rỗng */
export function bindConflicts(binds: Binds): [string, string, string][] {
  const out: [string, string, string][] = [];
  const seen = new Map<string, string>();
  for (const r of REBINDS) {
    const c = codeOf(binds, r.id);
    const o = seen.get(c);
    if (o) out.push([c, o, r.id]);
    else seen.set(c, r.id);
  }
  return out;
}

/** Đọc dữ liệu đã lưu: id lạ / phím giữ riêng / sai kiểu bị bỏ; còn trùng thì bỏ dần phím đổi gây trùng (về mặc định) tới khi hết */
export function sanitizeBinds(raw: unknown): Record<string, string> {
  const v = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  let m: Record<string, string> = {};
  for (const r of REBINDS) {
    const c = v[r.id];
    if (typeof c === "string" && isBindable(c)) m[r.id] = normCode(c);
  }
  m = compact(m);
  for (let guard = 0; guard < REBINDS.length + 1; guard++) {
    const c = bindConflicts(m);
    if (!c.length) break;
    // ưu tiên bỏ phím ĐỔI (giữ phím mặc định) — một trong hai chắc chắn là phím đổi
    const [, a, b] = c[0];
    if (m[b] !== undefined) delete m[b];
    else delete m[a];
  }
  return m;
}

export interface BindResult {
  binds: Record<string, string>;
  /** hành động bị đổi chỗ (nhận phím cũ của hành động vừa đổi) */
  swapped?: string;
  error?: "reserved" | "unknown";
}

/** Gán phím `code` cho `id`. Phím đang thuộc hành động khác → hai bên đổi chỗ (không bao giờ để trùng). */
export function bindKey(binds: Binds, id: string, code: string): BindResult {
  if (!BY_ID.has(id)) return { binds: { ...binds }, error: "unknown" };
  const c = normCode(code);
  if (!isBindable(c)) return { binds: { ...binds }, error: "reserved" };
  const old = codeOf(binds, id);
  if (c === old) return { binds: { ...binds } };
  const owner = REBINDS.find((r) => r.id !== id && codeOf(binds, r.id) === c)?.id;
  const m: Record<string, string> = { ...binds, [id]: c };
  if (owner) m[owner] = old;
  return { binds: compact(m), swapped: owner };
}

/** Về phím mặc định; hành động khác đang giữ phím mặc định đó → nhận phím hiện tại của `id` (đổi chỗ) */
export function resetKey(binds: Binds, id: string): BindResult {
  const r = BY_ID.get(id);
  if (!r) return { binds: { ...binds }, error: "unknown" };
  return bindKey(binds, id, r.def);
}

/**
 * Bảng chuyển phím: phím thật (code đã chuẩn hoá) → phím mặc định cần phát lại, hoặc null = nuốt
 * (phím mặc định của hành động đã chuyển đi mà không hành động nào nhận). Phím không có trong bảng → để nguyên.
 */
export function remapTable(binds: Binds): Map<string, string | null> {
  const t = new Map<string, string | null>();
  for (const r of REBINDS) {
    const c = codeOf(binds, r.id);
    if (c !== r.def) t.set(c, r.def);
  }
  for (const r of REBINDS) if (codeOf(binds, r.id) !== r.def && !t.has(r.def)) t.set(r.def, null);
  return t;
}

/** `key` của KeyboardEvent tương ứng với code (cho sự kiện phát lại) */
export function codeToKey(code: string, shift = false): string {
  const m = /^Key([A-Z])$/.exec(code);
  if (m) return shift ? m[1] : m[1].toLowerCase();
  const d = /^(?:Digit|Numpad)([0-9])$/.exec(code);
  if (d) return d[1];
  const named: Record<string, string> = { Space: " ", Enter: "Enter", ShiftLeft: "Shift", ShiftRight: "Shift", ControlLeft: "Control", AltLeft: "Alt", Escape: "Escape", Backspace: "Backspace", Tab: "Tab", CapsLock: "CapsLock", ArrowLeft: "ArrowLeft", ArrowRight: "ArrowRight", ArrowUp: "ArrowUp", ArrowDown: "ArrowDown", PageUp: "PageUp", PageDown: "PageDown" };
  return named[code] ?? code;
}

const LABEL: Record<string, string> = {
  Space: "Space",
  Enter: "Enter",
  ShiftLeft: "Shift",
  ControlLeft: "Ctrl",
  AltLeft: "Alt",
  Backquote: "`",
  Minus: "-",
  Equal: "=",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  IntlBackslash: "\\",
  Semicolon: ";",
  Quote: "'",
  Comma: ",",
  Period: ".",
  Backspace: "⌫",
  CapsLock: "Caps",
  NumpadAdd: "Num +",
  NumpadSubtract: "Num −",
  NumpadMultiply: "Num ×",
  NumpadDivide: "Num ÷",
  NumpadDecimal: "Num .",
};
/** nhãn hiện trên phím: "KeyF" → "F", "ShiftLeft" → "Shift", "Numpad4" → "Num 4" */
export function codeLabel(code: string): string {
  const c = normCode(code);
  const m = /^Key([A-Z])$/.exec(c);
  if (m) return m[1];
  const d = /^Digit([0-9])$/.exec(c);
  if (d) return d[1];
  const n = /^Numpad([0-9])$/.exec(c);
  if (n) return `Num ${n[1]}`;
  return LABEL[c] ?? c;
}

/** phím của hành động `id` theo `binds` (nhãn) — dùng cho bảng đổi phím */
export function bindLabel(binds: Binds, id: string): string {
  const c = codeOf(binds, id);
  return c ? codeLabel(c) : "";
}

// ───────────── Trạng thái sống (một bản cho cả trang) ─────────────
let live: Binds = {};
let liveTable = remapTable(live);
/** store tuỳ chọn gọi khi phím đổi (components/world/ui/prefs.ts) */
export function setLiveBinds(b: Binds) {
  live = b;
  liveTable = remapTable(b);
}
export const liveBinds = (): Binds => live;
export const liveRemap = () => liveTable;

// ───────────── Phím bổ trợ + lời thoại ─────────────

const MOD_KEYS = /^(Shift|Control|Alt|Meta|OS)(Left|Right)$/;
const MOVE_IDS = ["fwd", "left", "back", "right", "jump"] as const;

/**
 * Ctrl / ⌘ / Alt đang giữ khi bấm `code` (keydown): đó là phím tắt trình duyệt (Ctrl+F tìm, Ctrl+J tải xuống…), KHÔNG phải
 * hành động game → chặn trước mọi bộ xử lý của game. Chỉ cho qua: chính phím bổ trợ, Esc, mũi tên, và phím đi / nhảy
 * hiện tại (gán Ctrl / Alt cho "né" thì vẫn giữ Ctrl + W để đi được).
 */
export function modBlocks(binds: Binds, code: string): boolean {
  const c = normCode(code);
  if (MOD_KEYS.test(c) || c === "Escape" || /^Arrow(Up|Down|Left|Right)$/.test(c)) return false;
  return !MOVE_IDS.some((id) => codeOf(binds, id) === c);
}

/**
 * Phím "câu kế" khi lời thoại đang mở: Enter, Space và phím Tương tác HIỆN TẠI (theo phím thật, trước lớp đổi phím).
 * Sự kiện phát lại (tay cầm Ⓐ / Ⓧ, lớp đổi phím) mang phím MẶC ĐỊNH → so với F / Space / Enter.
 */
export function advancesDialogue(binds: Binds, code: string, synthetic: boolean): boolean {
  const c = normCode(code);
  if (c === "Enter" || c === "Space") return true;
  return c === (synthetic ? "KeyF" : codeOf(binds, "interact"));
}
