/**
 * Chat an toàn + ping — QUY TẮC DÙNG CHUNG client / server (thuần, KHÔNG import gì). realtime/chat.mjs được SINH từ file này
 * (scripts/gen-realtime.mjs) → server và test dùng cùng một mã (đối chiếu: tests/world/chatRules.test.ts).
 * Thiết kế: docs/ai-reviews/coop-chat/PLAN.md § Giai đoạn 1. Người chơi là học sinh (vị thành niên) → server là nơi quyết định.
 *
 *  • cleanChat: bỏ ký tự điều khiển / định dạng ẩn, chặn chồng dấu (zalgo), gộp khoảng trắng, chữ kéo dài > 4 lần.
 *  • stripPii: ẩn URL / tên miền (kể cả "chấm com", "(dot)"), email, số điện thoại (≥ 9 chữ số), @tài khoản.
 *  • compileWords + maskWords: che từ cấm bằng "•" — bộ máy xử lý chữ hoa / thường, có dấu / không dấu, số và ký hiệu thay chữ
 *    (0→o, 1→i, 3→e, @→a, $→s…), chữ Kirin giống Latin, tách chữ ("x y z", "x.y.z"), kéo dài chữ. DANH SÁCH TỪ là DỮ LIỆU,
 *    không nằm trong mã nguồn: server đọc từ tệp (realtime/server.mjs, CHAT_WORDS_FILE / data/chat-words.json) — xem WordList.
 *  • chatTake / pingTake: giới hạn tần suất; validSay / validPing / inLocal: kiểm thông điệp + định tuyến kênh Gần.
 */

export const CHAT = {
  /** độ dài tối đa (ký tự, sau khi lọc) */
  MAX_LEN: 120,
  /** mỗi người: 1 tin / 2 s (mọi kênh, cả chat nhanh) */
  GAP_MS: 2000,
  /** kênh Thế giới: 1 tin / 8 s */
  WORLD_GAP_MS: 8000,
  /** cùng nội dung (đã chuẩn hoá) trong 15 s → bỏ */
  DUP_MS: 15000,
  /** bán kính kênh Gần (m) */
  LOCAL_R: 20,
  /** lịch sử giữ trong RAM mỗi kênh */
  HISTORY: 30,
  /** ping: 1 / 1,5 s */
  PING_GAP_MS: 1500,
  /** ping cách người gửi tối đa (m) */
  PING_RANGE: 150,
} as const;

export const CHANNELS = ["w", "l", "p"] as const;
export type Channel = (typeof CHANNELS)[number];
export const isChannel = (v: unknown): v is Channel => typeof v === "string" && (CHANNELS as readonly string[]).includes(v);

/** loại ping (bánh xe ping) */
export const PING_KINDS = ["here", "danger", "help", "go", "answer"] as const;
export type PingKind = (typeof PING_KINDS)[number];
export const isPingKind = (v: unknown): v is PingKind => typeof v === "string" && (PING_KINDS as readonly string[]).includes(v);

/** câu chat nhanh (chữ song ngữ ở client: lib/world/chat.ts) — 12 câu + 6 biểu tượng cảm xúc */
export const QUICK_IDS = ["hi", "thanks", "follow", "wait", "help", "here", "yes", "no", "ready", "answer", "nice", "sorry", "e_like", "e_lol", "e_wow", "e_love", "e_think", "e_sad"] as const;
export type QuickId = (typeof QUICK_IDS)[number];
export const isQuick = (v: unknown): v is QuickId => typeof v === "string" && (QUICK_IDS as readonly string[]).includes(v);

export const MASK = "•";
const PII_MASK = "•••";

// ───────────── Làm sạch ─────────────

// (dựng bằng RegExp: trình chuyển mã TypeScript làm hỏng lớp ký tự \p{…} trong regex viết liền khi sinh realtime/chat.mjs)
const RE_SPACE = new RegExp("[\\t\\n\\r\\f\\v\\u2028\\u2029]", "g");
const RE_CTRL = new RegExp("[\\p{Cc}\\p{Cf}\\p{Co}\\p{Cs}]", "gu");
/** bỏ ký tự điều khiển / định dạng ẩn (zero-width, đảo chiều RTL…), ≤ 2 dấu chồng mỗi chữ, gộp khoảng trắng, chữ lặp > 4 lần */
export function cleanChat(raw: unknown): string {
  if (typeof raw !== "string") return "";
  let s = Array.from(raw.slice(0, 2000)).slice(0, 600).join("").normalize("NFC");
  s = s.replace(RE_SPACE, " ").replace(RE_CTRL, "");
  s = s.replace(/(\p{M}{2})\p{M}+/gu, "$1");
  s = s.replace(/([\s\S])\1{4,}/gu, "$1$1$1$1");
  return s.replace(/\s+/g, " ").trim();
}

/** cắt theo ký tự (không cắt đôi cặp surrogate) */
export function capLen(s: string, n: number = CHAT.MAX_LEN): string {
  const a = Array.from(s);
  return a.length > n ? a.slice(0, n).join("").trimEnd() : s;
}

// ───────────── Thông tin cá nhân / liên kết ─────────────

const TLD = "com|net|org|vn|io|gg|me|tv|xyz|info|co|ly|app|link|site|online|club|top|edu|gov|biz|ru|cn|tk|ml|ga|cf|gq|to|cc|us|uk|de|fr|jp|kr|in|ai|dev|page|store|shop|live|fun|games?";
const RE_EMAIL = /[\p{L}\p{N}._%+-]+\s*(?:@|\(\s*at\s*\)|\[\s*at\s*\])\s*[\p{L}\p{N}-]+(?:\s*(?:\.|\(\s*dot\s*\)|\[\s*dot\s*\])\s*[\p{L}\p{N}-]+)+/giu;
const RE_URL = /\b(?:https?:\/\/|www\s*\.)\S+/giu;
const RE_DOMAIN = new RegExp(`[\\p{L}\\p{N}-]+(?:\\.[\\p{L}\\p{N}-]+)*(?:\\.|\\s*\\(\\s*(?:\\.|dot)\\s*\\)\\s*|\\s*\\[\\s*(?:\\.|dot)\\s*\\]\\s*|\\s+(?:dot|chấm|cham)\\s+)(?:${TLD})\\b(?:[/?#]\\S*)?`, "giu");
/** ≥ 9 chữ số (cho phép dấu cách / chấm / gạch / ngoặc xen giữa) — số điện thoại VN 10 số, +84 9 số */
const RE_PHONE = /\+?\d(?:[\s.\-()]{0,2}\d){8,}/g;
const RE_HANDLE = /(^|[\s(,;:])@[\p{L}\p{N}._]{2,}/gu;

/** ẩn liên kết / email / số điện thoại / @tài khoản → "•••"; trả số chỗ đã ẩn */
export function stripPii(s: string): { text: string; n: number } {
  let n = 0;
  const hit = () => (n++, PII_MASK);
  let t = s.replace(RE_EMAIL, hit).replace(RE_URL, hit).replace(RE_DOMAIN, hit).replace(RE_PHONE, hit);
  t = t.replace(RE_HANDLE, (_m, pre: string) => (n++, `${pre}${PII_MASK}`));
  return { text: t, n };
}

// ───────────── Từ cấm (bộ máy; danh sách là dữ liệu) ─────────────

/**
 * Danh sách từ cấm (tệp JSON, KHÔNG đưa vào git — giáo viên / quản trị cung cấp):
 *  sub — khớp CHUỖI CON trong một từ (từ tiếng Anh dài, ít trùng);   tok — khớp CẢ TỪ (từ ngắn dễ trùng);
 *  plain — cả từ, chỉ áp cho từ người gõ KHÔNG dấu (viết tắt / không dấu tiếng Việt — tránh bắt nhầm chữ có dấu khác nghĩa);
 *  acc — cả từ, dạng CÓ dấu;   join — chuỗi con không dấu, viết liền;   phrase — cụm 2–3 từ (không dấu hoặc có dấu).
 *  unit — từ trong plain / tok mà đứng sau một con số thì là ĐƠN VỊ đo (vd. viết tắt trùng đơn vị độ dài) → không che.
 */
export interface WordList {
  sub?: string[];
  tok?: string[];
  plain?: string[];
  acc?: string[];
  join?: string[];
  phrase?: string[];
  unit?: string[];
}
export interface Words {
  sub: string[];
  tok: Set<string>;
  plain: Set<string>;
  acc: Set<string>;
  join: string[];
  phrase: Set<string>;
  unit: Set<string>;
  size: number;
}

/** số / ký hiệu thay chữ + chữ Kirin trông như Latin */
const LEET: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b", "@": "a", $: "s", "!": "i", "|": "l", "€": "e", "£": "l", "¡": "i", "а": "a", "е": "e", "о": "o", "р": "p", "с": "c", "у": "y", "х": "x", "і": "i", "ѕ": "s", "к": "k", "м": "m", "т": "t", "н": "h", "в": "b" };
const WORD = /[\p{L}\p{M}\p{N}]/u;
const plainOf = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").normalize("NFC");
/** gộp mọi chữ lặp thành 1 */
const once = (s: string) => s.replace(/([\s\S])\1+/gu, "$1");
/** gộp chữ lặp ≥ 3 thành 2 */
const twice = (s: string) => s.replace(/([\s\S])\1{2,}/gu, "$1$1");
const norm = (w: string) => w.normalize("NFC").toLowerCase().trim();

export function compileWords(w: WordList | null | undefined): Words {
  const arr = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim().length > 0).map(norm).slice(0, 5000) : []);
  const src = w && typeof w === "object" ? w : {};
  const out: Words = {
    sub: arr(src.sub).map(plainOf),
    tok: new Set(arr(src.tok).map(plainOf)),
    plain: new Set(arr(src.plain).map(plainOf)),
    acc: new Set(arr(src.acc)),
    join: arr(src.join).map(plainOf),
    phrase: new Set(arr(src.phrase).map((p) => p.replace(/\s+/g, " "))),
    unit: new Set(arr(src.unit).map(plainOf)),
    size: 0,
  };
  out.size = out.sub.length + out.tok.size + out.plain.size + out.acc.size + out.join.length + out.phrase.size;
  return out;
}
export const NO_WORDS: Words = compileWords(null);

interface Tok {
  /** chữ đã đổi (thường, số → chữ), giữ dấu */
  s: string;
  /** bỏ dấu */
  p: string;
  /** chỉ số ký tự gốc */
  idx: number[];
  /** người gõ có dùng dấu */
  acc: boolean;
  /** toàn chữ số (gốc) */
  num: boolean;
}

/** từ w (đã bỏ dấu / gộp chữ lặp) khớp dạng đã chuẩn hoá của token: từ không có chữ đôi → so dạng gộp hết; có chữ đôi → so dạng gộp ≥ 3 */
const eq = (p: string, w: string) => (once(w) === w ? once(p) === w : twice(p) === w);
const has = (p: string, w: string) => (once(w) === w ? once(p).includes(w) : twice(p).includes(w));

function tokenize(cs: string[]): Tok[] {
  const out: Tok[] = [];
  let cur: Tok | null = null;
  for (let i = 0; i < cs.length; i++) {
    const raw = cs[i];
    const low = raw.toLowerCase();
    const m = LEET[low] ?? low;
    // "!", "|", "@", "$" chỉ là chữ khi nằm giữa từ (không phải dấu câu cuối câu)
    const sym = !WORD.test(low) && m !== low;
    const isW = WORD.test(m) && (!sym || (!!cur && i + 1 < cs.length && WORD.test(LEET[cs[i + 1].toLowerCase()] ?? cs[i + 1])));
    if (!isW) {
      cur = null;
      continue;
    }
    if (!cur) {
      cur = { s: "", p: "", idx: [], acc: false, num: true };
      out.push(cur);
    }
    cur.s += m;
    const pm = plainOf(m);
    cur.p += pm;
    if (pm !== m) cur.acc = true;
    if (!/\p{N}/u.test(raw)) cur.num = false;
    cur.idx.push(i);
  }
  return out;
}

function tokHit(t: { s: string; p: string; acc: boolean }, W: Words, prevNum: boolean): boolean {
  const accS = once(t.s);
  for (const w of W.acc) if (eq(t.s, w) || accS === once(w)) return true;
  for (const w of W.sub) if (has(t.p, w)) return true;
  for (const w of W.tok) if (eq(t.p, w) && !(prevNum && W.unit.has(w))) return true;
  if (!t.acc) {
    for (const w of W.plain) if (eq(t.p, w) && !(prevNum && W.unit.has(w))) return true;
    for (const w of W.join) if (has(t.p, w)) return true;
  }
  return false;
}

/** che từ cấm bằng "•" (giữ dấu cách / dấu câu); trả số từ đã che */
export function maskWords(text: string, W: Words): { text: string; n: number } {
  if (!W.size) return { text, n: 0 };
  const cs = Array.from(text);
  const toks = tokenize(cs);
  const hit = new Array<boolean>(toks.length).fill(false);
  for (let i = 0; i < toks.length; i++) if (tokHit(toks[i], W, i > 0 && toks[i - 1].num)) hit[i] = true;
  // lách bằng tách chữ: chuỗi ≥ 2 từ toàn 1–2 ký tự liền nhau ("x y z", "x.y.z") → ghép lại rồi kiểm
  for (let i = 0; i < toks.length; ) {
    let j = i;
    while (j < toks.length && Array.from(toks[j].s).length <= 2) j++;
    if (j - i >= 2) {
      const runHit = (a: number, b: number): boolean => {
        if (a === b) return hit[a];
        const run = toks.slice(a, b + 1);
        return tokHit({ s: run.map((t) => t.s).join(""), p: run.map((t) => t.p).join(""), acc: run.some((t) => t.acc) }, W, a > 0 && toks[a - 1].num);
      };
      // chỉ che cửa sổ NHỎ NHẤT khớp (không kéo theo từ ngắn vô tội đứng cạnh)
      for (let a = i; a < j; a++)
        for (let b = a + 1; b < Math.min(j, a + 10); b++)
          if (runHit(a, b) && !runHit(a + 1, b) && !runHit(a, b - 1)) for (let k = a; k <= b; k++) hit[k] = true;
      i = j;
    } else i = Math.max(i + 1, j);
  }
  // cụm 2–3 từ: so dạng có dấu, và dạng không dấu khi cả cụm gõ không dấu
  if (W.phrase.size)
    for (let i = 0; i < toks.length; i++)
      for (let n = 2; n <= 3 && i + n <= toks.length; n++) {
        const run = toks.slice(i, i + n);
        const acc = run.map((t) => once(t.s)).join(" ");
        const pl = run.map((t) => once(t.p)).join(" ");
        let ok = false;
        for (const ph of W.phrase) {
          const o = ph.split(" ").map(once).join(" ");
          if (acc === o || (!run.some((t) => t.acc) && pl === plainOf(o))) ok = true;
        }
        if (ok) for (let k = i; k < i + n; k++) hit[k] = true;
      }
  let n = 0;
  for (let i = 0; i < toks.length; i++)
    if (hit[i]) {
      n++;
      for (const k of toks[i].idx) cs[k] = MASK;
    }
  return { text: cs.join(""), n };
}

/** toàn bộ bộ lọc: làm sạch → ẩn liên kết / số điện thoại → che từ cấm → cắt max ký tự (chat: 120; nhắn riêng: 300) */
export function filterChat(raw: unknown, W: Words = NO_WORDS, max: number = CHAT.MAX_LEN): { text: string; masked: number; pii: number } {
  const c = cleanChat(raw);
  const p = stripPii(c);
  const m = maskWords(p.text, W);
  return { text: capLen(m.text.replace(/\s+/g, " ").trim(), max), masked: m.n, pii: p.n };
}

/** khoá so trùng (chống gửi lặp): thường, bỏ dấu, chỉ chữ / số */
export function dupKey(s: string): string {
  return plainOf(s.toLowerCase()).replace(/[^\p{L}\p{N}]/gu, "").slice(0, 120);
}

// ───────────── Giới hạn tần suất ─────────────

export interface ChatBudget {
  at: number;
  wAt: number;
  last: string;
  lastAt: number;
}
export const newChatBudget = (): ChatBudget => ({ at: -1e15, wAt: -1e15, last: "", lastAt: -1e15 });

/**
 * Xin gửi một tin ở kênh ch lúc now (key = dupKey, "" = chat nhanh / không so trùng). Được → ghi nhận và trả ok;
 * không → lý do + số ms phải chờ (không ghi nhận).
 */
export function chatTake(b: ChatBudget, ch: Channel, now: number, key = ""): { ok: true } | { ok: false; why: "rate" | "world" | "dup"; wait: number } {
  const g = b.at + CHAT.GAP_MS - now;
  if (g > 0) return { ok: false, why: "rate", wait: g };
  if (ch === "w") {
    const w = b.wAt + CHAT.WORLD_GAP_MS - now;
    if (w > 0) return { ok: false, why: "world", wait: w };
  }
  if (key && key === b.last && now - b.lastAt < CHAT.DUP_MS) return { ok: false, why: "dup", wait: b.lastAt + CHAT.DUP_MS - now };
  b.at = now;
  if (ch === "w") b.wAt = now;
  if (key) {
    b.last = key;
    b.lastAt = now;
  }
  return { ok: true };
}

/** ping: 1 / 1,5 s (b.at = lần ping trước) */
export function pingTake(b: { at: number }, now: number): boolean {
  if (now - b.at < CHAT.PING_GAP_MS) return false;
  b.at = now;
  return true;
}

// ───────────── Kiểm thông điệp ─────────────

/** "say" từ client: {ch, q} (chat nhanh) hoặc {ch, text}; sai → null */
export function validSay(m: unknown): { ch: Channel; q: QuickId } | { ch: Channel; text: string } | null {
  if (!m || typeof m !== "object") return null;
  const o = m as Record<string, unknown>;
  if (!isChannel(o.ch)) return null;
  if (o.q !== undefined) return isQuick(o.q) ? { ch: o.ch, q: o.q } : null;
  if (typeof o.text !== "string" || !o.text.trim() || o.text.length > 2000) return null;
  return { ch: o.ch, text: o.text };
}

/** "ping" từ client: loại hợp lệ + toạ độ hữu hạn trong giới hạn thế giới; làm tròn 0,01 m */
export function validPing(m: unknown): { k: PingKind; x: number; y: number; z: number } | null {
  if (!m || typeof m !== "object") return null;
  const o = m as Record<string, unknown>;
  if (!isPingKind(o.k)) return null;
  const [x, y, z] = [o.x, o.y, o.z].map(Number);
  if (![x, y, z].every(Number.isFinite) || Math.abs(x) > 1e5 || Math.abs(z) > 1e5 || Math.abs(y) > 500) return null;
  const r = (v: number) => Math.round(v * 100) / 100;
  return { k: o.k, x: r(x), y: r(y), z: r(z) };
}

/** kênh Gần: cả hai đã có vị trí, cùng khu, cách nhau ≤ r (3D) */
export function inLocal(a: readonly number[] | null | undefined, za: string | null | undefined, b: readonly number[] | null | undefined, zb: string | null | undefined, r: number = CHAT.LOCAL_R): boolean {
  if (!a || !b) return false;
  if ((za || "hub") !== (zb || "hub")) return false;
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) <= r;
}

/** vòng đệm lịch sử: thêm vào cuối, giữ tối đa cap phần tử */
export function pushRing<T>(arr: T[], item: T, cap: number = CHAT.HISTORY): T[] {
  arr.push(item);
  if (arr.length > cap) arr.splice(0, arr.length - cap);
  return arr;
}
