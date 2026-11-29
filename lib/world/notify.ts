/**
 * Hàng đợi thông báo ngắn của Thế giới Toán (logic thuần, không React) — dùng cho qolToast (components/world/ui/Qol.tsx).
 *  • gộp trùng: cùng khoá (mặc định = chữ) đang hiện → thay chữ, cộng bộ đếm ×N, gia hạn — không chồng 3 dòng giống nhau;
 *  • tối đa NOTE_MAX dòng cùng lúc; thừa thì XẾP HÀNG (ưu tiên cao lên trước), không bỏ mất;
 *  • "giữ" (đang bay lỗ sâu / màn chờ che): không đưa thêm dòng ra — đợi thế giới hiện rồi mới báo;
 *  • thời gian hiện theo độ dài chữ (đọc kịp), kẹp trong [NOTE_MIN_MS, NOTE_MAX_MS];
 *  • mọi kiểu báo dùng chung (bảng boss, nhặt đồ có ảnh + màu độ hiếm, dải "sinh vật hoang dã"): `icon`, `accent`,
 *    `add` (số lượng — nhặt cùng món liên tiếp cộng dồn "×5" thay vì đếm số lần báo).
 */

export type NoteKind = "info" | "ok" | "warn";
export interface NoteIn {
  text: string;
  kind?: NoteKind;
  /** khoá gộp (vd. "labels" cho bật / tắt chữ trên đầu); mặc định = chữ */
  key?: string;
  /** thời gian hiện (ms); mặc định theo độ dài chữ */
  ms?: number;
  /** ưu tiên: cao hơn lên trước trong hàng đợi, được đẩy dòng thấp hơn khi đầy */
  prio?: number;
  /** ảnh nhỏ bên trái (vd. món vừa nhặt) */
  icon?: string;
  /** màu nhấn (viền trái — vd. màu độ hiếm) */
  accent?: string;
  /** số lượng: gộp cùng khoá thì cộng dồn (hiện "×tổng") */
  add?: number;
}
export interface Note {
  id: number;
  text: string;
  kind: NoteKind;
  key: string;
  count: number;
  prio: number;
  ms: number;
  icon?: string;
  accent?: string;
  /** tổng số lượng (0 = không dùng — hiện ×count khi trùng) */
  amount: number;
  /** hết hạn lúc (0 = đang xếp hàng) */
  until: number;
}
export interface NoteState {
  shown: Note[];
  queue: Note[];
  seq: number;
}

export const NOTE_MAX = 3;
export const NOTE_QUEUE_MAX = 6;
export const NOTE_MIN_MS = 1800;
export const NOTE_MAX_MS = 5000;

export const emptyNotes = (): NoteState => ({ shown: [], queue: [], seq: 0 });

/** thời gian hiện theo độ dài: ~ 1,8 s cho câu ngắn, + 45 ms mỗi ký tự sau 24 ký tự */
export function noteMs(text: string): number {
  const n = [...text].length;
  return Math.round(Math.min(NOTE_MAX_MS, Math.max(NOTE_MIN_MS, NOTE_MIN_MS + (n - 24) * 45)));
}

const byPrio = (a: Note, b: Note) => b.prio - a.prio || a.id - b.id;

/** thêm một thông báo; `held` = đang chuyển cảnh (chỉ xếp hàng) */
export function pushNote(s: NoteState, n: NoteIn, now: number, held = false): NoteState {
  const text = n.text.trim();
  if (!text) return s;
  const key = n.key ?? text;
  const kind = n.kind ?? "info";
  const prio = n.prio ?? (kind === "warn" ? 1 : 0);
  const ms = n.ms ?? noteMs(text);
  const add = Math.max(0, Math.floor(n.add ?? 0));
  const look = { icon: n.icon, accent: n.accent };
  const merge = (old: Note): Note => ({ ...old, ...look, text, kind, prio: Math.max(old.prio, prio), ms, count: old.text === text ? old.count + 1 : 1, amount: add ? old.amount + add : 0 });
  // gộp với dòng đang hiện
  const si = s.shown.findIndex((x) => x.key === key);
  if (si >= 0) {
    const old = s.shown[si];
    const shown = s.shown.slice();
    shown[si] = { ...merge(old), until: now + ms };
    return { ...s, shown };
  }
  // gộp với dòng đang xếp hàng
  const qi = s.queue.findIndex((x) => x.key === key);
  if (qi >= 0) {
    const old = s.queue[qi];
    const queue = s.queue.slice();
    queue[qi] = merge(old);
    return { ...s, queue: queue.sort(byPrio) };
  }
  const note: Note = { id: s.seq + 1, text, kind, key, count: 1, prio, ms, ...look, amount: add, until: 0 };
  let shown = s.shown;
  if (!held && shown.length >= NOTE_MAX) {
    // đầy: dòng ưu tiên cao đẩy dòng cũ nhất có ưu tiên thấp hơn
    const lowest = shown.reduce((m, x) => (x.prio < m.prio || (x.prio === m.prio && x.id < m.id) ? x : m), shown[0]);
    if (lowest.prio < prio) shown = shown.filter((x) => x !== lowest);
  }
  if (!held && shown.length < NOTE_MAX) return { ...s, shown: [...shown, { ...note, until: now + ms }], seq: note.id };
  let queue = [...s.queue, note].sort(byPrio);
  // hàng đợi đầy: bỏ dòng ưu tiên thấp nhất, cũ nhất
  while (queue.length > NOTE_QUEUE_MAX) {
    const drop = queue.reduce((m, x) => (x.prio < m.prio || (x.prio === m.prio && x.id < m.id) ? x : m), queue[0]);
    queue = queue.filter((x) => x !== drop);
  }
  return { ...s, shown, queue, seq: note.id };
}

/** hết hạn dòng cũ, đưa dòng đang chờ ra (khi không "giữ"). Trả lại đúng `s` nếu không có gì đổi. */
export function tickNotes(s: NoteState, now: number, held = false): NoteState {
  let shown = s.shown.filter((x) => x.until > now);
  let queue = s.queue;
  if (!held && queue.length && shown.length < NOTE_MAX) {
    const take = queue.slice(0, NOTE_MAX - shown.length).map((x) => ({ ...x, until: now + x.ms }));
    queue = queue.slice(take.length);
    shown = [...shown, ...take];
  }
  if (shown.length === s.shown.length && queue === s.queue) return s;
  return { ...s, shown, queue };
}

/** số hiện sau chữ: tổng số lượng (nhặt đồ) hoặc số lần trùng; null = không hiện */
export function noteBadge(n: Pick<Note, "amount" | "count">): string | null {
  if (n.amount > 0) return `×${n.amount}`;
  return n.count > 1 ? `×${n.count}` : null;
}

/** ẩn sớm một dòng (chạm để tắt) */
export function dismissNote(s: NoteState, id: number): NoteState {
  return s.shown.some((x) => x.id === id) ? { ...s, shown: s.shown.filter((x) => x.id !== id) } : s;
}

// ───────────── Lời nhắc tương tác ổn định ─────────────

/**
 * Lời nhắc "F …" không nhấp nháy khi đi ngang qua mép vùng tương tác: mục tiêu vừa mất thì giữ thêm `holdMs`
 * rồi mới ẩn (quay lại trong lúc giữ = không tắt / bật lại). Đổi sang mục tiêu khác thì đổi ngay.
 */
export interface PromptHold<T> {
  shown: T | null;
  lostAt: number;
}
export const PROMPT_HOLD_MS = 160;
export function stepPrompt<T>(s: PromptHold<T>, target: T | null, now: number, holdMs = PROMPT_HOLD_MS): PromptHold<T> {
  if (target) return s.shown === target && !s.lostAt ? s : { shown: target, lostAt: 0 };
  if (!s.shown) return s;
  if (!s.lostAt) return { shown: s.shown, lostAt: now };
  return now - s.lostAt >= holdMs ? { shown: null, lostAt: 0 } : s;
}

// ───────────── Huy hiệu kết nối ─────────────

export type ConnStatus = "off" | "connecting" | "online";
export type ConnPill = null | { mode: "online" } | { mode: "connecting" } | { mode: "retry"; secs: number };
/**
 * Huy hiệu trạng thái máy chủ realtime cạnh tên khu:
 *  online → số người; lần đầu đang nối → "…"; đã từng online rồi rớt → "Đang kết nối lại… N s" (tự thử lại, chạm = thử ngay);
 *  chưa từng nối được + đang nghỉ → ẩn (máy chủ không có / tắt: chơi một mình bình thường, không làm phiền).
 */
export function connPill(status: ConnStatus, everOnline: boolean, retryAt: number, now: number): ConnPill {
  if (status === "online") return { mode: "online" };
  if (everOnline) return { mode: "retry", secs: status === "connecting" ? 0 : Math.max(0, Math.ceil((retryAt - now) / 1000)) };
  return status === "connecting" ? { mode: "connecting" } : null;
}

/**
 * Đếm ngược "N s" khớp giờ thử lại thật: số giây hiện = ceil(còn lại) đổi đúng lúc qua mốc giây của retryAt. Hẹn nhịp
 * kế tiếp ngay sau mốc đó (không dùng setInterval 1 s bắt đầu lệch pha — từng hiện chậm 1–2 s so với lần thử thật).
 * null = đã tới giờ (không cần hẹn).
 */
export function retryTickMs(retryAt: number, now: number): number | null {
  const left = retryAt - now;
  if (!(left > 0)) return null;
  const frac = left % 1000;
  return (frac === 0 ? 1000 : frac) + 15;
}
