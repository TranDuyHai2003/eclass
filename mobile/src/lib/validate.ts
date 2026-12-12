/** Kiểm tra ở app trước khi gửi, lỗi nói rõ phải làm gì (PLAN mục 8.1). Cùng quy tắc với lib/parent/shared.ts của web. */
export const MIN_PASSWORD_LENGTH = 8;
export const LINK_CODE_LENGTH = 8;

export function normalizePhone(raw: string): string {
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("84") && d.length === 11) d = "0" + d.slice(2);
  return d;
}

export function phoneError(raw: string): string | null {
  const d = normalizePhone(raw);
  if (!d) return "Hãy nhập số điện thoại của bạn.";
  if (d.length !== 10) return `Số điện thoại cần đủ 10 số (bạn đã gõ ${d.length} số).`;
  if (!d.startsWith("0")) return "Số điện thoại cần bắt đầu bằng số 0.";
  return null;
}

/** Màn Đăng nhập chung (PLAN-dang-nhap-chung): có @ → tài khoản web (học sinh, thầy); còn lại → số điện thoại phụ huynh */
export type LoginKind = "email" | "phone";
export const loginKind = (raw: string): LoginKind => (raw.includes("@") ? "email" : "phone");
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Lỗi của ô "Số điện thoại hoặc email" (null = gửi được) */
export function identifierError(raw: string): string | null {
  const v = raw.trim();
  if (!v) return "Hãy nhập số điện thoại hoặc email.";
  if (loginKind(v) === "email") return EMAIL_RE.test(v) ? null : "Email chưa đúng dạng, ví dụ: ten@gmail.com";
  if (!/\d/.test(v)) return "Hãy nhập số điện thoại hoặc email đã đăng ký.";
  return phoneError(v);
}

export function passwordError(pw: string): string | null {
  if (!pw) return "Hãy đặt mật khẩu.";
  if (pw.length < MIN_PASSWORD_LENGTH) return `Mật khẩu cần ít nhất ${MIN_PASSWORD_LENGTH} ký tự (bạn đã gõ ${pw.length}).`;
  if (pw.length > 72) return "Mật khẩu quá dài (tối đa 72 ký tự).";
  return null;
}

export function nameError(name: string): string | null {
  const n = name.trim();
  if (!n) return "Hãy nhập họ tên của bạn.";
  if (n.length < 2) return "Họ tên quá ngắn.";
  if (n.length > 100) return "Họ tên quá dài (tối đa 100 ký tự).";
  return null;
}

/** Bỏ gạch, khoảng trắng; viết hoa; đổi O→0? KHÔNG — bộ ký tự mã đã bỏ 0/O/1/I/L nên gõ nhầm sẽ báo sai mã. */
export function normalizeLinkCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, LINK_CODE_LENGTH);
}

/** "K7MX4P2Q" → "K7MX-4P2Q" (hiện khi gõ) */
export function formatLinkCode(raw: string): string {
  const c = normalizeLinkCode(raw);
  return c.length > 4 ? `${c.slice(0, 4)}-${c.slice(4)}` : c;
}

export function linkCodeError(raw: string): string | null {
  const c = normalizeLinkCode(raw);
  if (!c) return "Hãy gõ mã 8 ký tự in trên phiếu.";
  if (c.length < LINK_CODE_LENGTH) return `Mã cần đủ ${LINK_CODE_LENGTH} ký tự (bạn đã gõ ${c.length}).`;
  return null;
}

/** Lấy mã từ nội dung QR: QR trên phiếu chứa https://teacherduc.me/p/XXXXXXXX hoặc mã trần */
export function codeFromQr(data: string): string | null {
  const m = data.trim().match(/\/p\/([A-Za-z0-9-]{8,9})\/?$/) || data.trim().match(/^([A-Za-z0-9]{4}-?[A-Za-z0-9]{4})$/);
  if (!m) return null;
  const c = normalizeLinkCode(m[1]);
  return c.length === LINK_CODE_LENGTH ? c : null;
}
