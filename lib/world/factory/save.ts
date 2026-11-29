/**
 * Bản lưu cục bộ của một màn / xưởng tự do (RESEARCH_ARCH_CODEX.md §7 "Định dạng lưu", "Migration").
 *
 *  Lưu BỐ CỤC người chơi (lệnh đặt / cặp — như `layoutCommands`), không lưu món đang chạy: nạp lại = dựng màn hiện hành rồi áp bố cục
 *  (lệnh không còn hợp lệ vì màn đổi thì bỏ và báo số lượng) — bền với thay đổi nội dung màn, đúng tinh thần "tách schemaVersion khỏi
 *  rulesetVersion". Tệp xuất: `MNSV1.<base64url(chính tắc(payload) ‖ CRC32)>` (văn bản, gọn, có phiên bản + kiểm tổng).
 *  `migrateSave` = móc nâng cấp theo phiên bản (v0 = JSON thô `{ level, layout }` của bản thử nghiệm → v1).
 */
import { b64url, canonDecode, canonEncode, crc32, unb64url } from "./canon";
import type { Command } from "./sim";

export const SAVE_PREFIX = "MNSV1.";
export const SAVE_VERSION = 1;
const MAX_CMDS = 20_000;
const MAX_CHARS = 2 * 1024 * 1024;

export interface FactorySave {
  v: 1;
  /** id màn ("sandbox" = xưởng tự do) */
  level: string;
  /** chế độ màn 4–12 (main / variant / deep) */
  mode: string;
  ruleset: 1 | 2;
  /** lúc lưu (ms epoch) */
  at: number;
  /** tick mô phỏng lúc lưu (tham khảo) */
  tick: number;
  layout: Command[];
}

/** khoá ô lưu (IndexedDB) cho màn + chế độ */
export const saveSlot = (level: string, mode = "main") => `${level}:${mode}`;

const isInt = (v: unknown, lo = -1e6, hi = 1e6): v is number => typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;

/** chỉ giữ lệnh bố cục hợp lệ về HÌNH THỨC (place / pair, số nguyên trong miền) — lõi kiểm luật khi áp */
export function cleanLayout(a: unknown): Command[] {
  if (!Array.isArray(a)) return [];
  const out: Command[] = [];
  for (const c of a.slice(0, MAX_CMDS)) {
    if (!c || typeof c !== "object") continue;
    const o = c as Record<string, unknown>;
    if (!isInt(o.x, 0, 4095) || !isInt(o.y, 0, 4095) || !isInt(o.kind, 1, 63) || !isInt(o.dir, 0, 3)) continue;
    if (o.k === "pair") {
      if (!isInt(o.len, 1, 16)) continue;
      out.push({ k: "pair", x: o.x, y: o.y, kind: o.kind as never, dir: o.dir as 0, len: o.len });
    } else if (o.k === "place") {
      const p: Command = { k: "place", x: o.x, y: o.y, kind: o.kind as never, dir: o.dir as 0 };
      if (o.p0 !== undefined && o.p0 !== 0) {
        if (!isInt(o.p0)) continue;
        p.p0 = o.p0;
      }
      if (o.p1 !== undefined && o.p1 !== 0) {
        if (!isInt(o.p1)) continue;
        p.p1 = o.p1;
      }
      out.push(p);
    }
  }
  return out;
}

/** nâng cấp bản lưu cũ lên phiên bản hiện hành (null = không nhận ra) */
export function migrateSave(raw: unknown): FactorySave | null {
  if (!raw || typeof raw !== "object") return null;
  let o = raw as Record<string, unknown>;
  // v0: JSON thô { level, layout } (bản thử nghiệm, chưa có phiên bản / chế độ)
  if (o.v === undefined && typeof o.level === "string" && Array.isArray(o.layout)) o = { v: 1, level: o.level, mode: "main", ruleset: o.ruleset === 2 ? 2 : 1, at: 0, tick: 0, layout: o.layout };
  if (o.v !== 1) return null;
  if (typeof o.level !== "string" || !/^[a-z0-9_-]{1,32}$/i.test(o.level)) return null;
  return {
    v: 1,
    level: o.level,
    mode: typeof o.mode === "string" && /^(main|variant|deep)$/.test(o.mode) ? o.mode : "main",
    ruleset: o.ruleset === 2 ? 2 : 1,
    at: isInt(o.at, 0, 1e15) ? o.at : 0,
    tick: isInt(o.tick, 0, 2 ** 31) ? o.tick : 0,
    layout: cleanLayout(o.layout),
  };
}

/** bản lưu → byte (chính tắc + CRC32) */
export function saveBytes(s: FactorySave): Uint8Array {
  const body = canonEncode({ ...s, v: SAVE_VERSION });
  const out = new Uint8Array(body.length + 4);
  out.set(body);
  const c = crc32(body);
  out[body.length] = c & 0xff;
  out[body.length + 1] = (c >>> 8) & 0xff;
  out[body.length + 2] = (c >>> 16) & 0xff;
  out[body.length + 3] = (c >>> 24) & 0xff;
  return out;
}
/** byte → bản lưu (kiểm CRC, giải mã có giới hạn, nâng cấp) */
export function saveFromBytes(b: Uint8Array): FactorySave | null {
  if (b.length < 5) return null;
  const body = b.subarray(0, b.length - 4);
  const want = (b[b.length - 4] | (b[b.length - 3] << 8) | (b[b.length - 2] << 16) | (b[b.length - 1] << 24)) >>> 0;
  if (crc32(body) !== want) return null;
  try {
    return migrateSave(canonDecode(body, { maxItems: MAX_CMDS * 12 }));
  } catch {
    return null;
  }
}
/** tệp xuất (văn bản) */
export function exportSave(s: FactorySave): string {
  return SAVE_PREFIX + b64url(saveBytes(s));
}
/** nhập tệp: chuỗi MNSV1.… hoặc JSON thô cũ (v0) */
export function importSave(text: string): FactorySave | null {
  if (typeof text !== "string" || text.length > MAX_CHARS) return null;
  const t = text.trim();
  if (t.startsWith(SAVE_PREFIX)) {
    const b = unb64url(t.slice(SAVE_PREFIX.length));
    return b ? saveFromBytes(b) : null;
  }
  if (t.startsWith("{")) {
    try {
      return migrateSave(JSON.parse(t));
    } catch {
      return null;
    }
  }
  return null;
}
