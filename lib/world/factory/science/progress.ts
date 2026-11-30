/**
 * A3 · Tiến trình khoa học + CÔNG CỤ GIẢM TẢI NHẬN THỨC CÓ GIÁ (yêu cầu người dùng: "công cụ giảm cognitive load (nghiên cứu, lưu trữ,
 * nhắc nhở) nhưng cần đánh đổi"). Hàm THUẦN trên một trạng thái JSON (lưu cục bộ; test được; máy chủ dùng lại được).
 *
 * Tài nguyên:
 *  • Điểm nghiên cứu (RP) — từ bằng chứng nhiệm vụ (dự đoán + đo + chuyển giao). Lặp lại cùng cấu hình KHÔNG tạo thêm (§3).
 *  • Hồ sơ A–E — vật phẩm mở kỷ (từ nhiệm vụ + sao hợp đồng màn 4–12).
 *  • Đầu đo — số kênh ghim được cùng lúc (1 cho mượn + theo nút).
 * Đánh đổi:
 *  • NGHIÊN CỨU một nút: tốn RP ngay + phải chạy xưởng đủ `secs` giây + giao đủ `items` kiện tới bến (một hàng đợi duy nhất).
 *  • SỔ GHI: tự chép số đo + dự đoán + điều kiện; trang 1–3 miễn phí, mỗi trang thêm 1 RP (nút I1c "Vết sự kiện": 12 trang free).
 *  • NHẮC NHỞ: canh một kênh (vd. kho sắp đầy) — đặt mất 1 RP, giữ tốn 1 RP mỗi 10 phút xưởng chạy; tối đa 2 (I2b Timer: 4).
 *  • GHIM ĐỒ THỊ: chiếm một đầu đo (đầu đo có hạn).
 *  • XEM TRƯỚC MÔ HÌNH: mở L3 trước khi dự đoán → nhiệm vụ chỉ thưởng nửa RP và không thưởng Hồ sơ (mất phần "dự đoán mù").
 */
import { TECH_BY_ID, available, type Dossier } from "./tree";

export interface Note {
  id: number;
  at: number;
  quest?: string;
  title: string;
  lines: string[];
}
export interface Reminder {
  id: number;
  /** khoá kênh: "x,y:model:key" hoặc nhiệm vụ */
  watch: string;
  label: string;
  /** điều kiện: giá trị thực ≥ ngưỡng (op ">=") hoặc ≤ */
  op: ">=" | "<=";
  thr: number;
  /** tick xưởng lúc đặt / lần thu phí kế */
  dueTick: number;
  fired: boolean;
}
export interface Research {
  id: string;
  /** tick xưởng đã chạy cho nút này / kiện đã giao cho nút này */
  ticks: number;
  items: number;
}
export interface SciState {
  v: 1;
  rp: number;
  dossiers: Partial<Record<Dossier, number>>;
  done: string[];
  /** nhiệm vụ: id → { main: bằng chứng lượt đầu, transfer: lượt chuyển giao, peek: đã xem trước mô hình } */
  quests: Record<string, { main?: boolean; transfer?: boolean; peek?: boolean; predicted?: string; best?: number }>;
  /** lớp đã mở theo mô hình (0..3) — L2 tốn Hồ sơ A nếu chưa có nút */
  layers: Record<string, number>;
  research: Research | null;
  notes: Note[];
  /** số trang sổ đã mua thêm */
  pagesBought: number;
  reminders: Reminder[];
  /** kênh đang ghim (mỗi kênh chiếm một đầu đo) */
  pins: string[];
  /** giáo viên / chế độ thử: mọi nút mở, mọi giá = 0 */
  teacher?: boolean;
  nextId: number;
}

export const TPS_SCI = 20;
export const FREE_PAGES = 3;
export const FREE_PAGES_TRACE = 12;
export const REMIND_UPKEEP_TICKS = 10 * 60 * TPS_SCI;

export function newSciState(): SciState {
  return { v: 1, rp: 0, dossiers: {}, done: [], quests: {}, layers: {}, research: null, notes: [], pagesBought: 0, reminders: [], pins: [], nextId: 1 };
}

const has = (s: SciState, id: string) => !!s.teacher || s.done.includes(id);
export const doneSet = (s: SciState) => new Set(s.done);

// ───────────── giới hạn theo nút ─────────────

export const pageCap = (s: SciState) => (has(s, "I1c") ? FREE_PAGES_TRACE : FREE_PAGES) + s.pagesBought;
export const reminderCap = (s: SciState) => (has(s, "I2b") ? 4 : 2);
/** đầu đo: 1 cho mượn + Thước băng (M1b) + Nhiệt kế (P1c) + Sai số cảm biến (M2c) */
export const probeCap = (s: SciState) => 1 + (has(s, "M1b") ? 1 : 0) + (has(s, "P1c") ? 1 : 0) + (has(s, "M2c") ? 1 : 0);

export type Fail = { ok: false; why: "rp" | "cap" | "dossier" | "busy" | "locked" | "none" };
export type Ok = { ok: true; s: SciState };

const fail = (why: Fail["why"]): Fail => ({ ok: false, why });
const clone = (s: SciState): SciState => JSON.parse(JSON.stringify(s));

// ───────────── nghiên cứu (thời gian + vật tư) ─────────────

/** `doss` = Hồ sơ tính cả tiến trình xưởng (dossiersWithProgress) — mặc định chỉ phần tự kiếm */
export function startResearch(s0: SciState, id: string, doss: Partial<Record<Dossier, number>> = s0.dossiers): Ok | Fail {
  if (s0.research) return fail("busy");
  const n = TECH_BY_ID.get(id);
  if (!n) return fail("none");
  if (!s0.teacher && !available(id, doneSet(s0), doss)) return fail("locked");
  const cost = s0.teacher ? 0 : n.cost.rp;
  if (s0.rp < cost) return fail("rp");
  const s = clone(s0);
  s.rp -= cost;
  s.research = { id, ticks: 0, items: 0 };
  return { ok: true, s };
}
/** huỷ: hoàn một nửa RP (đánh đổi: đổi ý có giá) */
export function cancelResearch(s0: SciState): SciState {
  if (!s0.research) return s0;
  const s = clone(s0);
  const n = TECH_BY_ID.get(s.research!.id);
  if (n && !s.teacher) s.rp += Math.floor(n.cost.rp / 2);
  s.research = null;
  return s;
}
/** tiến độ (0..1): phần chậm hơn giữa thời gian chạy xưởng và kiện giao */
export function researchProgress(s: SciState): number {
  if (!s.research) return 0;
  const n = TECH_BY_ID.get(s.research.id);
  if (!n) return 0;
  const t = s.research.ticks / (n.cost.secs * TPS_SCI);
  const i = n.cost.items ? s.research.items / n.cost.items : 1;
  return Math.min(1, t, i);
}

/**
 * Xưởng chạy thêm `dTicks` tick và giao thêm `dItems` kiện: tiến nghiên cứu, thu phí giữ nhắc nhở. Trả trạng thái mới + nút vừa xong.
 * Gọi từ giao diện theo tick của lõi (tạm dừng xưởng = không tiến).
 */
export function advance(s0: SciState, tickNow: number, dTicks: number, dItems: number): { s: SciState; finished: string | null; dropped: number[] } {
  if (dTicks <= 0 && dItems <= 0 && !s0.reminders.some((r) => tickNow >= r.dueTick)) return { s: s0, finished: null, dropped: [] };
  const s = clone(s0);
  let finished: string | null = null;
  if (s.research) {
    s.research.ticks += Math.max(0, dTicks);
    s.research.items += Math.max(0, dItems);
    if (researchProgress(s) >= 1) {
      finished = s.research.id;
      if (!s.done.includes(finished)) s.done.push(finished);
      s.research = null;
    }
  }
  // phí giữ nhắc nhở: hết RP → nhắc nhở bị gỡ
  const dropped: number[] = [];
  if (!s.teacher)
    for (const r of s.reminders)
      while (tickNow >= r.dueTick) {
        if (s.rp >= 1) {
          s.rp -= 1;
          r.dueTick += REMIND_UPKEEP_TICKS;
        } else {
          dropped.push(r.id);
          break;
        }
      }
  s.reminders = s.reminders.filter((r) => !dropped.includes(r.id));
  return { s, finished, dropped };
}

// ───────────── lớp mở ─────────────

/**
 * Lớp tối đa xem được của một mô hình: L0 luôn; L1 cần một đầu đo (luôn có ít nhất 1 cho mượn); L2 cần nút của máy HOẶC đã mở bằng
 * 1 Hồ sơ A (khảo sát bản mẫu); L3 cần nút của máy (nghiên cứu / nhiệm vụ) hoặc đã "xem trước" (có giá).
 */
export function layerCap(s: SciState, modelId: string, node: string): number {
  if (s.teacher || s.done.includes(node)) return 3;
  return Math.max(1, s.layers[modelId] ?? 1);
}
/** mở L2 bằng 1 Hồ sơ A (khi chưa có nút) */
export function buyCutaway(s0: SciState, modelId: string): Ok | Fail {
  if ((s0.layers[modelId] ?? 1) >= 2) return { ok: true, s: s0 };
  if ((s0.dossiers.A ?? 0) < 1) return fail("dossier");
  const s = clone(s0);
  s.dossiers.A = (s.dossiers.A ?? 0) - 1;
  s.layers[modelId] = 2;
  return { ok: true, s };
}
/** xem trước mô hình (L3) cho một nhiệm vụ trước khi dự đoán: miễn phí ngay, nhưng nhiệm vụ mất phần thưởng "dự đoán mù" */
export function peekModel(s0: SciState, modelId: string, questId: string): SciState {
  const s = clone(s0);
  s.layers[modelId] = 3;
  s.quests[questId] = { ...(s.quests[questId] ?? {}), peek: true };
  return s;
}

// ───────────── sổ ghi ─────────────

export function addNote(s0: SciState, n: Omit<Note, "id">): Ok | Fail {
  const s = clone(s0);
  if (s.notes.length >= pageCap(s)) {
    if (s.teacher) s.pagesBought++;
    else if (s.rp >= 1) {
      s.rp -= 1;
      s.pagesBought++;
    } else return fail("rp");
  }
  s.notes.push({ ...n, id: s.nextId++ });
  return { ok: true, s };
}
export function dropNote(s0: SciState, id: number): SciState {
  const s = clone(s0);
  s.notes = s.notes.filter((x) => x.id !== id);
  return s;
}

// ───────────── nhắc nhở ─────────────

export function addReminder(s0: SciState, r: Omit<Reminder, "id" | "dueTick" | "fired">, tickNow: number): Ok | Fail {
  if (s0.reminders.length >= reminderCap(s0)) return fail("cap");
  if (!s0.teacher && s0.rp < 1) return fail("rp");
  const s = clone(s0);
  if (!s.teacher) s.rp -= 1;
  s.reminders.push({ ...r, id: s.nextId++, dueTick: tickNow + REMIND_UPKEEP_TICKS, fired: false });
  return { ok: true, s };
}
export function dropReminder(s0: SciState, id: number): SciState {
  const s = clone(s0);
  s.reminders = s.reminders.filter((x) => x.id !== id);
  return s;
}
/** kiểm nhắc nhở với giá trị hiện tại: trả id vừa kích (mỗi lần vượt ngưỡng kích một lần; về lại thì nạp lại) */
export function checkReminders(s0: SciState, read: (watch: string) => number | null): { s: SciState; fired: Reminder[] } {
  let s = s0;
  const fired: Reminder[] = [];
  s0.reminders.forEach((r, i) => {
    const v = read(r.watch);
    if (v === null) return;
    const hit = r.op === ">=" ? v >= r.thr : v <= r.thr;
    if (hit !== r.fired) {
      if (s === s0) s = clone(s0);
      s.reminders[i].fired = hit;
      if (hit) fired.push(s.reminders[i]);
    }
  });
  return { s, fired };
}

// ───────────── ghim đồ thị (đầu đo) ─────────────

export function pin(s0: SciState, key: string): Ok | Fail {
  if (s0.pins.includes(key)) return { ok: true, s: s0 };
  if (s0.pins.length >= probeCap(s0)) return fail("cap");
  const s = clone(s0);
  s.pins.push(key);
  return { ok: true, s };
}
export function unpin(s0: SciState, key: string): SciState {
  const s = clone(s0);
  s.pins = s.pins.filter((k) => k !== key);
  return s;
}

// ───────────── thưởng nhiệm vụ ─────────────

export interface QuestReward {
  rp: number;
  dossiers: Partial<Record<Dossier, number>>;
  nodes: string[];
}
/**
 * Ghi nhận bằng chứng nhiệm vụ. `pass` = phép đo xác nhận máy chạy đúng mô hình (luôn cần); `predictedRight` = dự đoán khớp số đo.
 * Lượt đầu: thưởng đầy đủ (nửa nếu đã xem trước mô hình, không Hồ sơ). Lặp lại cùng lượt: không thêm gì. Lượt chuyển giao: thưởng riêng.
 */
export function recordQuest(
  s0: SciState,
  questId: string,
  pass: "main" | "transfer",
  predictedRight: boolean,
  reward: QuestReward,
  predicted?: string,
): { s: SciState; gained: { rp: number; dossiers: Partial<Record<Dossier, number>>; nodes: string[] } } {
  const s = clone(s0);
  const q = (s.quests[questId] = { ...(s.quests[questId] ?? {}) });
  const gained = { rp: 0, dossiers: {} as Partial<Record<Dossier, number>>, nodes: [] as string[] };
  if (q[pass]) return { s, gained };
  q[pass] = true;
  if (pass === "main" && predicted) q.predicted = predicted;
  const peek = !!q.peek;
  // bằng chứng: đo được (1 phần) + dự đoán đúng (1 phần) — dự đoán sai mà vẫn đo đủ vẫn được nửa
  const base = pass === "main" ? reward.rp : Math.ceil(reward.rp / 2);
  let rp = predictedRight ? base : Math.ceil(base / 2);
  if (peek) rp = Math.ceil(rp / 2);
  s.rp += rp;
  gained.rp = rp;
  if (!peek)
    for (const [k, n] of Object.entries(pass === "main" ? reward.dossiers : {}) as [Dossier, number][]) {
      s.dossiers[k] = (s.dossiers[k] ?? 0) + n;
      gained.dossiers[k] = n;
    }
  if (pass === "main")
    for (const id of reward.nodes)
      if (!s.done.includes(id)) {
        s.done.push(id);
        gained.nodes.push(id);
      }
  return { s, gained };
}

/** Hồ sơ A từ sao hợp đồng màn 4–12 (tiến trình xưởng): mỗi sao 1 A, mỗi biến thể sâu 2 B — cộng vào phần tự kiếm */
export function dossiersWithProgress(s: SciState, stars: number, deeps: number): Partial<Record<Dossier, number>> {
  return { ...s.dossiers, A: (s.dossiers.A ?? 0) + stars, B: (s.dossiers.B ?? 0) + 2 * deeps };
}
