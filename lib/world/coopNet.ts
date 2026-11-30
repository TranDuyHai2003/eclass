/**
 * Tơ nhện + thẻ mặt + kéo bạn qua mạng (docs/ai-reviews/face-grapple/PLAN.md § A1/B "Mạng", coop-chat § 2) — LUẬT DÙNG CHUNG
 * client / server (thuần, KHÔNG import gì). realtime/coopnet.mjs được SINH từ file này (scripts/gen-realtime.mjs) → server và
 * test dùng cùng một mã (đối chiếu: tests/world/coopNet.test.ts + realtime/selftest.mjs).
 *
 *  • Tin "gr" (dây của người khác): {a:[x,y,z]} = bắn / móc vào điểm, {m:id} = móc vào bạn cùng tổ (kéo bạn), {} = thả.
 *    Server kiểm số hữu hạn, trong giới hạn bản đồ, cách người bắn ≤ GR_MAX, ≤ 4 tin / giây; chỉ chuyển cho cùng phòng.
 *  • Thẻ mặt: MÃ SỐ NHỎ (chỗ gắn × mẫu nhân vật vẽ sẵn × khung) — không bao giờ gửi ảnh / URL / chữ tự do. Server chỉ nhận số
 *    nguyên trong [0, FACE_CODES). Khung mới chỉ được THÊM VÀO CUỐI FACE_FRAMES (mã cũ giữ nghĩa).
 *  • Kéo bạn ("yank"): chỉ bạn cùng tổ, cùng phòng, cùng khu, ≤ YANK_R m, người bị kéo cho phép, không đang gục; mỗi người kéo
 *    ≤ 1 lần / 4 s, mỗi người bị kéo nghỉ ≥ 3 s. Người bị kéo tự áp chuyển động êm (yankPlan / yankAt), huỷ được bằng đi / nhảy.
 */

export const COOP = {
  /** tin "gr": 4 / giây, dồn 8 (một cú đu: bắn + thả ≈ 2 tin / 0,6 s; nhắc lại mỗi GR_KEEP_MS khi dây còn móc) */
  GR_RATE: 4,
  GR_BURST: 8,
  /** điểm bám cách người bắn tối đa (m): tầm dây 45 m + độ trễ vị trí / đang bị kéo về phía điểm bám */
  GR_MAX: 60,
  /** người gửi nhắc lại dây đang móc mỗi 2 s; người xem bỏ dây không được nhắc quá 3,5 s (tin "thả" bị mất) */
  GR_KEEP_MS: 2000,
  GR_STALE_MS: 3500,
  /** đổi thẻ mặt: 1 / giây, dồn 3 */
  FACE_RATE: 1,
  FACE_BURST: 3,
  /** kéo bạn: tầm ngắm (client) / tầm server chấp nhận (vị trí trễ ~100 ms) */
  YANK_R: 30,
  YANK_R_SERVER: 34,
  /** mỗi người kéo ≤ 1 lần / 4 s; mỗi người bị kéo nghỉ ≥ 3 s giữa hai lần */
  YANK_CD_MS: 4000,
  YANK_TARGET_CD_MS: 3000,
  /** tin "yank" (kể cả bị từ chối): 2 / giây, dồn 3 */
  YANK_RATE: 2,
  YANK_BURST: 3,
  /** chuyển động bị kéo: dừng cách người kéo 2,2 m, tốc độ trung bình 9 m/s, 0,45…2,4 s, nảy ≤ 1,4 m (giảm chuyển động: 40%) */
  YANK_STOP: 2.2,
  YANK_SPEED: 9,
  YANK_MIN_S: 0.45,
  YANK_MAX_S: 2.4,
  YANK_HOP: 1.4,
  /** huỷ bằng phím đi / nhảy sau 0,2 s đầu (tránh huỷ vì phím đang giữ sẵn) */
  YANK_GRACE_S: 0.2,
  YANK_CANCEL_INPUT: 0.35,
} as const;

/** id kết nối (server: randomUUID().slice(0, 8)) */
const COOP_ID_RE = /^[A-Za-z0-9_-]{1,16}$/;
const MAP_XZ = 1e5;
const MAP_Y = 500;

/** token bucket (server: ngân sách mỗi kết nối) — true = được, đã trừ 1 */
export function coopTake(b: { tokens: number; at: number }, now: number, rate: number, burst: number): boolean {
  b.tokens = Math.min(burst, b.tokens + ((now - b.at) / 1000) * rate);
  b.at = now;
  if (b.tokens < 1) return false;
  b.tokens -= 1;
  return true;
}

// ───────────── Dây ("gr") ─────────────
export type GrMsg = { a: [number, number, number] } | { m: string } | { off: true };

const r2 = (v: number) => Math.round(v * 100) / 100;

/** kiểm tin {t:"gr", a?, m?} từ client — rác → null; không có a / m (hoặc a = null) = thả dây */
export function validGr(m: unknown): GrMsg | null {
  if (!m || typeof m !== "object") return null;
  const o = m as Record<string, unknown>;
  if (o.a != null && o.m != null) return null;
  if (o.m != null) return typeof o.m === "string" && COOP_ID_RE.test(o.m) ? { m: o.m } : null;
  if (o.a == null) return { off: true };
  const a = o.a;
  if (!Array.isArray(a) || a.length !== 3 || !a.every((v) => typeof v === "number" && Number.isFinite(v))) return null;
  const [x, y, z] = a as number[];
  if (Math.abs(x) > MAP_XZ || Math.abs(z) > MAP_XZ || Math.abs(y) > MAP_Y) return null;
  return { a: [r2(x), r2(y), r2(z)] };
}

/** điểm bám trong tầm của người bắn (vị trí server biết; chưa có vị trí → không nhận) */
export function grNear(st: ArrayLike<number> | null | undefined, a: readonly [number, number, number], max: number = COOP.GR_MAX): boolean {
  if (!st) return false;
  return Math.hypot(st[0] - a[0], st[1] - a[1], st[2] - a[2]) <= max;
}

/** tin "gr" server chuyển tiếp (người xem) — rác → null */
export function parseGrRelay(m: unknown): { id: string; g: GrMsg } | null {
  if (!m || typeof m !== "object") return null;
  const id = (m as Record<string, unknown>).id;
  if (typeof id !== "string" || !COOP_ID_RE.test(id)) return null;
  const g = validGr(m);
  return g ? { id, g } : null;
}

// ───────────── Thẻ mặt ─────────────
/** chỗ gắn (thứ tự = mã): che mặt, trước ngực, trên đầu ("off" = không gửi mã) */
export const FACE_SPOT_IDS = ["mask", "chest", "above"] as const;
/** số mẫu nhân vật vẽ sẵn (= PRESETS.length của lib/game/presets.ts — test kiểm) */
export const FACE_LOOKS = 8;
/** khung (itemId) — CHỈ THÊM VÀO CUỐI; 0 = không khung, i + 1 = FACE_FRAMES[i] */
export const FACE_FRAMES = [
  "frame-blue",
  "frame-leaf",
  "frame-rainbow",
  "frame-gold",
  "frame-catear",
  "frame-laurel",
  "frame-sakura",
  "frame-ice",
  "frame-royal",
  "frame-neon",
  "frame-fire",
  "frame-moon",
  "frame-butterfly",
  "frame-rose",
  "frame-diamond",
  "frame-master",
  "frame-challenger",
  "frame-galaxy",
  "frame-fairy",
  "frame-phoenix",
] as const;
const FRAME_N = FACE_FRAMES.length + 1;
/** số mã hợp lệ: [0, FACE_CODES) */
export const FACE_CODES = FACE_SPOT_IDS.length * FACE_LOOKS * FRAME_N;

export interface FaceWire {
  /** chỉ số FACE_SPOT_IDS */
  spot: number;
  /** chỉ số mẫu nhân vật */
  look: number;
  /** 0 = không khung; i + 1 = FACE_FRAMES[i] */
  frame: number;
}

/** mã thẻ mặt; tham số sai → −1 */
export function faceCode(spot: number, look: number, frame: number): number {
  if (![spot, look, frame].every(Number.isInteger)) return -1;
  if (spot < 0 || spot >= FACE_SPOT_IDS.length || look < 0 || look >= FACE_LOOKS || frame < 0 || frame >= FRAME_N) return -1;
  return (spot * FACE_LOOKS + look) * FRAME_N + frame;
}
/** mã → chỗ gắn / mẫu / khung; rác → null */
export function faceDecode(code: unknown): FaceWire | null {
  if (typeof code !== "number" || !Number.isInteger(code) || code < 0 || code >= FACE_CODES) return null;
  const frame = code % FRAME_N;
  const rest = (code - frame) / FRAME_N;
  return { spot: Math.floor(rest / FACE_LOOKS), look: rest % FACE_LOOKS, frame };
}
/** kiểm mã thẻ mặt từ client: số hợp lệ → số; null / thiếu → null (không hiện thẻ); rác → undefined (bỏ tin) */
export function validFace(v: unknown): number | null | undefined {
  if (v === null || v === undefined) return null;
  return faceDecode(v) ? (v as number) : undefined;
}
/**
 * Ảnh thẻ mặt tự tải ĐÃ DUYỆT (docs/ai-reviews/cdn-assets/PLAN.md): qua mạng chỉ có MÃ MỜ = tên file ngẫu nhiên trên CDN 99
 * (22 ký tự base64url + đuôi ảnh). Server realtime chỉ lấy mã từ vé đã ký của web app (claim "fp" — web chỉ ký khi ảnh mới nhất
 * của người đó đã duyệt), KHÔNG nhận mã từ client; client ghép URL = gốc CDN + "/u/faces/" + mã hợp lệ (không bao giờ URL tuỳ ý).
 */
export const FACE_PHOTO_RE = /^[A-Za-z0-9_-]{22}\.(webp|png|jpg)$/;
/** mã ảnh thẻ mặt hợp lệ → chính nó; rác / thiếu → null */
export function validFacePhoto(v: unknown): string | null {
  return typeof v === "string" && FACE_PHOTO_RE.test(v) ? v : null;
}

// ───────────── Kéo bạn ("yank") ─────────────
export type YankWhy = "self" | "gone" | "party" | "room" | "off" | "down" | "far" | "cd" | "busy" | "rate";

export interface YankCase {
  self: boolean;
  /** người bị kéo còn kết nối, đã vào phòng */
  live: boolean;
  sameParty: boolean;
  sameRoom: boolean;
  sameZone: boolean;
  /** khoảng cách (m) giữa hai vị trí server biết; NaN = chưa có vị trí */
  dist: number;
  /** người bị kéo tắt "Cho bạn cùng tổ kéo em" */
  off: boolean;
  /** người bị kéo đang gục (chờ kéo dậy) */
  down: boolean;
  now: number;
  /** lần kéo thành công gần nhất của người kéo / lần bị kéo gần nhất của người bị kéo */
  lastAt: number;
  targetAt: number;
}

/** luật kéo bạn — null = được */
export function yankCheck(c: YankCase): YankWhy | null {
  if (c.self) return "self";
  if (!c.live) return "gone";
  if (!c.sameParty) return "party";
  if (!c.sameRoom || !c.sameZone) return "room";
  if (c.off) return "off";
  if (c.down) return "down";
  if (!(c.dist <= COOP.YANK_R_SERVER)) return "far";
  if (c.now - c.lastAt < COOP.YANK_CD_MS) return "cd";
  if (c.now - c.targetAt < COOP.YANK_TARGET_CD_MS) return "busy";
  return null;
}

/** kiểm tin {t:"yank", id} — rác → null */
export function validYank(m: unknown): { id: string } | null {
  if (!m || typeof m !== "object") return null;
  const id = (m as Record<string, unknown>).id;
  return typeof id === "string" && COOP_ID_RE.test(id) ? { id } : null;
}

export interface YankPlan {
  sx: number;
  sy: number;
  sz: number;
  tx: number;
  ty: number;
  tz: number;
  dur: number;
  hop: number;
}
export const newYank = (): YankPlan => ({ sx: 0, sy: 0, sz: 0, tx: 0, ty: 0, tz: 0, dur: 0, hop: 0 });

interface P3 {
  x: number;
  y: number;
  z: number;
}

/**
 * Lập đường bị kéo từ `from` (chân mình) tới cạnh `to` (chân người kéo): dừng cách YANK_STOP m theo phương ngang, cùng độ cao
 * chân người kéo. false = đã ở đủ gần / số rác (không kéo).
 */
export function yankPlan(from: P3, to: P3, reduced: boolean, out: YankPlan): boolean {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const dy = to.y - from.y;
  const h = Math.hypot(dx, dz);
  if (![dx, dy, dz, h].every(Number.isFinite)) return false;
  if (h <= COOP.YANK_STOP + 0.3 && Math.abs(dy) < 1.5) return false;
  const k = h > 1e-6 ? Math.max(0, h - COOP.YANK_STOP) / h : 0;
  out.sx = from.x;
  out.sy = from.y;
  out.sz = from.z;
  out.tx = from.x + dx * k;
  out.ty = to.y;
  out.tz = from.z + dz * k;
  const len = Math.hypot(out.tx - out.sx, out.ty - out.sy, out.tz - out.sz);
  out.dur = Math.min(COOP.YANK_MAX_S, Math.max(COOP.YANK_MIN_S, len / COOP.YANK_SPEED));
  out.hop = Math.min(COOP.YANK_HOP, 0.4 + len * 0.06) * (reduced ? 0.4 : 1);
  return true;
}

/** vị trí sau t giây (êm: smoothstep, nảy hình sin) ghi vào out; trả tiến độ 0…1 */
export function yankAt(p: YankPlan, t: number, out: P3): number {
  const u = p.dur > 0 ? Math.min(1, Math.max(0, t / p.dur)) : 1;
  const e = u * u * (3 - 2 * u);
  out.x = p.sx + (p.tx - p.sx) * e;
  out.y = p.sy + (p.ty - p.sy) * e + p.hop * Math.sin(Math.PI * e);
  out.z = p.sz + (p.tz - p.sz) * e;
  return u;
}

/** người bị kéo tự thoát: đi (cần điều khiển đủ mạnh) hoặc nhảy, sau khoảng ân hạn đầu */
export function yankCancel(elapsed: number, inputMag: number, jumped: boolean): boolean {
  if (!(elapsed >= COOP.YANK_GRACE_S)) return false;
  return jumped || inputMag > COOP.YANK_CANCEL_INPUT;
}
