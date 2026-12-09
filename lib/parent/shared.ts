/** Phần thuần của app phụ huynh — dùng được ở client web và (sau này) app, không import Prisma / crypto */
import { ALPHABET, normalizeCode } from "@/lib/game/giftcode-shared";

export const SITE_URL = "https://teacherduc.me";
export const LINK_CODE_LENGTH = 8;
export const LINK_CODE_TTL_DAYS = 7;
export const MAX_PARENTS_PER_CHILD = 4;
export const MAX_CHILDREN_PER_PARENT = 6;
export const MIN_PASSWORD_LENGTH = 8;
export const LINK_CODE_ALPHABET = ALPHABET;
export const RELATIONS = ["Bố", "Mẹ", "Ông", "Bà", "Người giám hộ", "Khác"] as const;
export type Relation = (typeof RELATIONS)[number];
export const isRelation = (r: unknown): r is Relation => typeof r === "string" && (RELATIONS as readonly string[]).includes(r);

/** Mã người dùng gõ → "K7MX4P2Q" (chữ hoa, bỏ gạch / khoảng trắng) */
export const normalizeLinkCode = (input: string) => normalizeCode(input);
/** "K7MX4P2Q" → "K7MX-4P2Q" để đọc trên phiếu */
export const formatLinkCode = (code: string) => (code.length === LINK_CODE_LENGTH ? `${code.slice(0, 4)}-${code.slice(4)}` : code);
export const isLinkCodeShape = (code: string) => code.length === LINK_CODE_LENGTH && [...code].every((c) => ALPHABET.includes(c));
/** Đường dẫn in trong mã QR trên phiếu: quét bằng app → app đọc mã; quét bằng camera thường → trang chỉ cách tải app */
export const linkCodeUrl = (code: string) => `${SITE_URL}/p/${normalizeLinkCode(code)}`;

/**
 * Số điện thoại Việt Nam → "0912345678": bỏ khoảng trắng / chấm / gạch / ngoặc, "+84…" và "84…" → "0…"; phải đủ 10 số đầu 0.
 * Sai → null.
 */
export function normalizePhone(input: string): string | null {
  let s = (input || "").replace(/[\s.\-()]/g, "");
  if (s.startsWith("+84")) s = `0${s.slice(3)}`;
  else if (s.startsWith("84") && s.length === 11) s = `0${s.slice(2)}`;
  return /^0\d{9}$/.test(s) ? s : null;
}
/** "0912345678" → "091***678" (hiện cho thầy và con) */
export const maskPhone = (phone: string) => (phone.length >= 7 ? `${phone.slice(0, 3)}***${phone.slice(-3)}` : "***");

/** Lỗi nhập số điện thoại nói rõ phải làm gì (PLAN mục 8.1) */
export function phoneError(input: string): string | null {
  const digits = (input || "").replace(/\D/g, "");
  if (!digits) return "Hãy nhập số điện thoại.";
  if (normalizePhone(input)) return null;
  const n = digits.startsWith("84") && digits.length === 11 ? 10 : digits.length;
  return `Số điện thoại cần đủ 10 số và bắt đầu bằng 0 (bạn đã gõ ${n} số).`;
}
export function passwordError(pw: string): string | null {
  if (!pw) return "Hãy đặt mật khẩu.";
  if (pw.length < MIN_PASSWORD_LENGTH) return `Mật khẩu cần ít nhất ${MIN_PASSWORD_LENGTH} ký tự (đang có ${pw.length}).`;
  if (pw.length > 72) return "Mật khẩu quá dài (tối đa 72 ký tự).";
  return null;
}
