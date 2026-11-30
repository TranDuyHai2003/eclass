/**
 * Ảnh thẻ mặt tự tải (docs/ai-reviews/cdn-assets/PLAN.md) — phần THUẦN dùng chung client / server / test:
 * giới hạn, nhận dạng ảnh bằng magic bytes, ghép URL CDN từ mã mờ, chuỗi ký HMAC (cùng định dạng với realtime/upload.mjs).
 */
import { FACE_PHOTO_RE, validFacePhoto } from "./coopNet";

export { FACE_PHOTO_RE, validFacePhoto };

/** cạnh ảnh client cắt vuông + thu nhỏ trước khi gửi */
export const FACE_PHOTO_PX = 256;
/** trần dung lượng một ảnh (sau khi client thu 256² — webp thường ~10–30 KB, png ≤ ~200 KB) */
export const FACE_PHOTO_MAX_BYTES = 512 * 1024;
/** số lần tải mỗi người / 24 giờ (web kiểm bằng DB; máy chủ 99 kiểm thêm trong bộ nhớ) */
export const FACE_PHOTO_PER_DAY = 6;
/** số báo cáo mỗi người / 24 giờ */
export const FACE_REPORT_PER_DAY = 20;
/** hạn của chữ ký web → máy chủ 99 */
export const FACE_SIG_TTL_MS = 2 * 60 * 1000;

export type FacePhotoExt = "webp" | "png" | "jpg";
export type FacePhotoState = "PENDING" | "APPROVED" | "REJECTED";

/** loại ảnh theo magic bytes (không tin Content-Type / đuôi tên): WebP, PNG, JPEG; khác (GIF động, SVG, HTML…) → null */
export function sniffImage(b: Uint8Array): FacePhotoExt | null {
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "webp";
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return "png";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  return null;
}

/**
 * Gốc URL ảnh tự tải trên CDN 99 = origin của WORLD_HEAVY_ASSET_BASE + "/u/faces" (nginx: location /u/faces/, thư mục
 * <install-dir>/assets/u/faces — tách khỏi assets/world để lần tải asset game không đụng ảnh người dùng). Không có gốc → null.
 */
export function facePhotoBase(heavyBase: string | null | undefined): string | null {
  if (!heavyBase) return null;
  try {
    const u = new URL(heavyBase);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return `${u.origin}/u/faces`;
  } catch {
    return null;
  }
}

/** URL ảnh từ mã mờ; mã không đúng mẫu → null (không bao giờ ghép chuỗi tuỳ ý vào URL) */
export function facePhotoUrl(base: string | null, id: unknown): string | null {
  const v = validFacePhoto(id);
  return base && v ? `${base}/${v}` : null;
}

export type FaceSigOp = "face-put" | "face-del" | "face-revoke";
/** chuỗi được ký HMAC-SHA256(WORLD_RT_SECRET) — CÙNG định dạng với realtime/upload.mjs (test đối chiếu) */
export function faceSigString(op: FaceSigOp, subject: string, exp: number, nonce: string, sha = ""): string {
  return [op, subject, String(exp), nonce, sha].join("\n");
}

/** đổi WORLD_RT_URL (ws:// | wss:// | http(s)://) → gốc HTTP của máy chủ realtime */
export function realtimeHttpBase(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    const proto = u.protocol === "wss:" ? "https:" : u.protocol === "ws:" ? "http:" : u.protocol;
    if (proto !== "https:" && proto !== "http:") return null;
    return `${proto}//${u.host}`;
  } catch {
    return null;
  }
}
