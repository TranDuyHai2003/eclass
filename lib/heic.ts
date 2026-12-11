/**
 * Ảnh HEIC/HEIF (iPhone, một số máy Android): Chrome trên máy tính không hiển thị được, canvas cũng không đọc được
 * → trước 11/12/2026 compressImage bỏ qua nén và tải nguyên tệp .heic lên (130 ảnh / 16 bài trên prod, thầy không xem được).
 * Đổi sang JPEG ngay trên trình duyệt bằng heic-to (libheif WebAssembly ~3 MB) — chỉ tải thư viện khi gặp ảnh HEIC.
 */

/** Tệp người dùng chọn có phải HEIC không — dựa cả MIME lẫn đuôi tên (Android hay để type rỗng) */
export function isHeicFile(f: { name?: string; type?: string }): boolean {
  return /^image\/hei[cf](-sequence)?$/i.test(f.type || "") || /\.(heic|heif)$/i.test(f.name || "");
}

/** Đường dẫn ảnh đã nộp có phải HEIC không (bỏ ?query / #hash) */
export function isHeicUrl(url: unknown): boolean {
  return typeof url === "string" && /\.(heic|heif)$/i.test(url.split(/[?#]/)[0]);
}

/** Đổi tên tệp sang đuôi .jpg: "IMG_1.HEIC" → "IMG_1.jpg" */
export function jpgName(name: string): string {
  const base = name.replace(/\.(heic|heif)$/i, "");
  return `${base || "anh"}.jpg`;
}

/** HEIC → JPEG (Blob). Ném lỗi nếu tệp hỏng / không phải HEIC. */
export async function heicToJpeg(blob: Blob, quality = 0.85): Promise<Blob> {
  const { heicTo } = await import("heic-to");
  return heicTo({ blob, type: "image/jpeg", quality });
}

/** Tệp HEIC → tệp JPEG cùng tên (đuôi .jpg). Không phải HEIC hoặc đổi lỗi → trả tệp gốc. */
export async function convertHeicFile(file: File): Promise<File> {
  if (!isHeicFile(file)) return file;
  try {
    const jpeg = await heicToJpeg(file);
    return new File([jpeg], jpgName(file.name), { type: "image/jpeg", lastModified: Date.now() });
  } catch (error) {
    console.warn(`[heic] Không đổi được ${file.name} sang JPEG:`, error);
    return file;
  }
}

/**
 * Hiện ảnh HEIC đã nộp (bài cũ, trước khi web tự đổi sang JPEG) trong tab `w` đã mở sẵn: tải về, đổi sang JPEG ngay
 * trên trình duyệt, không sửa gì trên kho ảnh / DB. Tab phải được mở ngay trong sự kiện bấm (kẻo bị chặn popup).
 * Đổi lỗi → chuyển tab sang tệp gốc (trình duyệt tải về như trước) rồi ném lỗi.
 */
export async function showHeicIn(w: Window | null, url: string): Promise<void> {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const jpeg = await heicToJpeg(await res.blob(), 0.9);
    const objectUrl = URL.createObjectURL(jpeg);
    if (w && !w.closed) w.location.href = objectUrl;
    else window.open(objectUrl, "_blank");
    setTimeout(() => URL.revokeObjectURL(objectUrl), 5 * 60_000);
  } catch (error) {
    if (w && !w.closed) w.location.href = url;
    throw error;
  }
}
