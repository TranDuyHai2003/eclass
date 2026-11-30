/**
 * Làng Bến Mây · F2 — luật cộng đồng dùng CHUNG cho client và máy chủ realtime (thuần, KHÔNG import gì — sinh sang
 * realtime/farmnet.mjs bằng scripts/gen-realtime.mjs; test: tests/world/farmNet.test.ts).
 *
 *  • Ghé Vườn: ảnh chụp vườn gọn (≤ 160 ô) chủ vườn gửi lên; khách xem, TƯỚI HỘ được ô có cây sống đang khô (không phá được:
 *    không cuốc / gieo / thu / nhổ), mỗi khách ≤ HELP_DAY lần / vườn / ngày thật, mỗi ô 1 lần / khách / ngày.
 *  • Hộp Thư Lá: lá thư = câu mẫu (id) + dòng chữ tự do ngắn (lọc bằng bộ lọc chat ở máy chủ) + quà nhỏ (≤ GIFT_MAX món cùng loại).
 *  • Đổi 1–1: phiên đổi hai người, mỗi bên bày ≤ TRADE_SLOTS loại; sửa đồ thì cả hai mất "khoá"; cả hai khoá → xem lại →
 *    cả hai "đồng ý" mới xong. Chỉ đồ trong game; không xu, không tiền thật, không may rủi.
 * Mọi hàm kiểm trả null / { ok: false } với dữ liệu lạ — KHÔNG ném lỗi (máy chủ không sập vì gói hỏng).
 */

export const FN = {
  /** ô tối đa trong ảnh chụp vườn */
  TILES: 160,
  /** byte JSON tối đa của một gói vườn */
  GARDEN_BYTES: 9000,
  /** lượt tưới hộ / khách / vườn / ngày */
  HELP_DAY: 12,
  /** thư tối đa trong một hộp (cũ nhất bị đẩy ra) */
  MAILBOX: 30,
  /** thư gửi / người / ngày */
  MAIL_DAY: 12,
  /** chữ tự do trong thư */
  MAIL_TEXT: 120,
  GIFT_MAX: 5,
  TRADE_SLOTS: 4,
  TRADE_N: 20,
  /** khoảng cách tối đa (m) để mời đổi đồ */
  TRADE_R: 8,
  /** phiên đổi bỏ trống quá lâu (ms) thì huỷ */
  TRADE_IDLE: 180000,
  /** số câu mẫu của thư (khớp LEAF_PHRASES ở client) */
  PHRASES: 12,
  NAME: 24,
} as const;

const CROPS = ["radish", "cabbage", "tomato"];
/** khoá món hợp lệ trong giỏ: "radish:0…2" | "seed:radish" | "compost" */
export function validItem(k: unknown): k is string {
  if (typeof k !== "string" || k.length > 16) return false;
  if (k === "compost") return true;
  const [a, b] = k.split(":");
  if (a === "seed") return CROPS.includes(b);
  return CROPS.includes(a) && (b === "0" || b === "1" || b === "2");
}
const int = (v: unknown, a: number, b: number): number | null => (typeof v === "number" && Number.isInteger(v) && v >= a && v <= b ? v : null);

// ───────── vườn ─────────
/** một ô trên dây: [x*2, z*2, ẩm 0…100, cây 0 (không) | 1 củ cải | 2 bắp cải | 3 cà chua, giai đoạn lớn 0…5 (0 = trống), sao 0…2,
 *  cờ: 1 đã bón · 2 đang héo · 4 đã chết] */
export type WireTile = [number, number, number, number, number, number, number];
export type Garden = { day: number; min: number; season: number; t: WireTile[] };
export const WILT = 2;
export const DEAD = 4;

export function validGarden(o: unknown): Garden | null {
  if (!o || typeof o !== "object") return null;
  const g = o as Record<string, unknown>;
  const day = int(g.day, 0, 1e6);
  const min = int(g.min, 0, 26 * 60);
  const season = int(g.season, 0, 3);
  if (day === null || min === null || season === null || !Array.isArray(g.t) || g.t.length > FN.TILES) return null;
  const t: WireTile[] = [];
  const seen = new Set<string>();
  for (const r of g.t as unknown[]) {
    if (!Array.isArray(r) || r.length !== 7) return null;
    const x = int(r[0], -120, 120);
    const z = int(r[1], -120, 120);
    const wet = int(r[2], 0, 100);
    const crop = int(r[3], 0, 3);
    const st = int(r[4], 0, 5);
    const q = int(r[5], 0, 2);
    const fert = int(r[6], 0, 7);
    if (x === null || z === null || wet === null || crop === null || st === null || q === null || fert === null) return null;
    if ((crop === 0) !== (st === 0)) return null;
    const k = `${x},${z}`;
    if (seen.has(k)) return null;
    seen.add(k);
    t.push([x, z, wet, crop, st, q, fert]);
  }
  return { day, min, season, t };
}

/** ô tưới hộ được: có cây còn sống (không chết), đất đang khô (ẩm ≤ 20 %) */
export function helpable(g: Garden, x2: number, z2: number): number {
  const i = g.t.findIndex((r) => r[0] === x2 && r[1] === z2);
  if (i < 0) return -1;
  const r = g.t[i];
  return r[3] > 0 && !(r[6] & DEAD) && r[2] <= 20 ? i : -1;
}
/**
 * Khách tưới hộ ô (x2, z2): kiểm luật + hạn mức (`log`: khoá "khách|ngày" → danh sách ô đã tưới hôm nay). Thành công: sửa ảnh chụp
 * (ẩm 100, cây héo hồi lại như khi chủ tưới — chủ áp đúng luật farmSim khi nhận) và ghi sổ.
 */
export function applyHelp(g: Garden, x2: number, z2: number, log: string[]): { ok: boolean; why?: "tile" | "limit" | "again" } {
  if (log.length >= FN.HELP_DAY) return { ok: false, why: "limit" };
  const k = `${x2},${z2}`;
  if (log.includes(k)) return { ok: false, why: "again" };
  const i = helpable(g, x2, z2);
  if (i < 0) return { ok: false, why: "tile" };
  g.t[i][2] = 100;
  if (g.t[i][6] & WILT) {
    g.t[i][6] &= ~WILT;
    g.t[i][5] = Math.max(0, g.t[i][5] - 1);
  }
  log.push(k);
  return { ok: true };
}
/** số ô chín / số ô có cây (thẻ trong danh sách Ghé Vườn) */
export function gardenStats(g: Garden): { crops: number; ripe: number; thirsty: number } {
  let crops = 0;
  let ripe = 0;
  let thirsty = 0;
  for (const r of g.t) {
    if (!r[3] || r[6] & DEAD) continue;
    crops++;
    if (r[4] === 5 && !(r[6] & WILT)) ripe++;
    if (r[2] <= 20) thirsty++;
  }
  return { crops, ripe, thirsty };
}

// ───────── thư ─────────
export type Letter = { p: number; x: string; g: { k: string; n: number } | null };
/** thư từ client (chữ CHƯA lọc — máy chủ lọc bằng bộ lọc chat rồi mới lưu) */
export function validLetter(o: unknown): Letter | null {
  if (!o || typeof o !== "object") return null;
  const m = o as Record<string, unknown>;
  const p = int(m.p, 0, FN.PHRASES - 1);
  if (p === null) return null;
  const x = typeof m.x === "string" ? m.x.normalize("NFC").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, FN.MAIL_TEXT) : "";
  let g: Letter["g"] = null;
  if (m.g != null) {
    const gg = m.g as Record<string, unknown>;
    const n = int(gg?.n, 1, FN.GIFT_MAX);
    if (!validItem(gg?.k) || n === null) return null;
    g = { k: gg.k as string, n };
  }
  return { p, x, g };
}

// ───────── đổi 1–1 ─────────
export type Side = { id: string; items: Record<string, number>; lock: boolean; ok: boolean };
export type Trade = { id: string; a: Side; b: Side; stage: "edit" | "review" | "done" | "cancel"; at: number; rev: number };
export function newTrade(id: string, a: string, b: string, now: number): Trade {
  return { id, a: { id: a, items: {}, lock: false, ok: false }, b: { id: b, items: {}, lock: false, ok: false }, stage: "edit", at: now, rev: 0 };
}
const sideOf = (t: Trade, who: string): Side | null => (t.a.id === who ? t.a : t.b.id === who ? t.b : null);
/** đồ bày (thay toàn bộ): ≤ TRADE_SLOTS loại, mỗi loại 1…TRADE_N; sai → null */
export function validOffer(o: unknown): Record<string, number> | null {
  if (!o || typeof o !== "object" || Array.isArray(o)) return null;
  const out: Record<string, number> = {};
  const ent = Object.entries(o as Record<string, unknown>);
  if (ent.length > FN.TRADE_SLOTS) return null;
  for (const [k, v] of ent) {
    const n = int(v, 1, FN.TRADE_N);
    if (!validItem(k) || n === null) return null;
    out[k] = n;
  }
  return out;
}
export type TradeOp = { op: "set"; items: unknown } | { op: "lock" } | { op: "unlock" } | { op: "ok" } | { op: "cancel" };
/**
 * Một thao tác của `who`. Đổi đồ → mọi khoá / đồng ý về 0 (chống tráo đồ phút chót). Hai bên khoá → "review".
 * Ở "review", hai bên "ok" → "done". Huỷ lúc nào cũng được.
 */
export function tradeAct(t: Trade, who: string, m: TradeOp, now: number): { ok: boolean; why?: string } {
  const s = sideOf(t, who);
  if (!s) return { ok: false, why: "who" };
  if (t.stage === "done" || t.stage === "cancel") return { ok: false, why: "closed" };
  t.at = now;
  switch (m.op) {
    case "cancel":
      t.stage = "cancel";
      t.rev++;
      return { ok: true };
    case "set": {
      if (t.stage !== "edit") return { ok: false, why: "stage" };
      const items = validOffer(m.items);
      if (!items) return { ok: false, why: "bad" };
      s.items = items;
      t.a.lock = t.b.lock = t.a.ok = t.b.ok = false;
      t.rev++;
      return { ok: true };
    }
    case "lock":
      if (t.stage !== "edit") return { ok: false, why: "stage" };
      if (!Object.keys(t.a.items).length && !Object.keys(t.b.items).length) return { ok: false, why: "empty" };
      s.lock = true;
      if (t.a.lock && t.b.lock) t.stage = "review";
      t.rev++;
      return { ok: true };
    case "unlock":
      t.stage = "edit";
      t.a.lock = t.b.lock = t.a.ok = t.b.ok = false;
      t.rev++;
      return { ok: true };
    case "ok":
      if (t.stage !== "review") return { ok: false, why: "stage" };
      s.ok = true;
      if (t.a.ok && t.b.ok) t.stage = "done";
      t.rev++;
      return { ok: true };
    default:
      return { ok: false, why: "op" };
  }
}
/** gói gửi client: `me` thấy bên mình là "me" */
export function tradeView(t: Trade, me: string) {
  const mine = t.a.id === me ? t.a : t.b;
  const other = t.a.id === me ? t.b : t.a;
  return { id: t.id, stage: t.stage, rev: t.rev, me: { items: mine.items, lock: mine.lock, ok: mine.ok }, them: { id: other.id, items: other.items, lock: other.lock, ok: other.ok } };
}

// ───────── giới hạn tần suất (xô token) ─────────
export type Bucket = { tokens: number; at: number };
export function take(b: Bucket, now: number, perSec: number, burst: number): boolean {
  b.tokens = Math.min(burst, b.tokens + ((now - b.at) / 1000) * perSec);
  b.at = now;
  if (b.tokens < 1) return false;
  b.tokens -= 1;
  return true;
}
/** tên hiển thị gọn (cùng quy tắc tên người chơi: chữ, số, dấu cách . _ ' -) */
export function cleanFarmName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const s = raw.normalize("NFC").replace(/\s+/g, " ").replace(/[^\p{L}\p{M}\p{N} ._'-]/gu, "").replace(/ +/g, " ").trim();
  return Array.from(s).slice(0, FN.NAME).join("").trim();
}
