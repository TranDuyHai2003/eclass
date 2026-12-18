import { convertHeicFile } from "./heic";
import { createLimiter } from "./limit";

/**
 * Nén ảnh trước khi tải lên (BTVN, Hỏi AI): cạnh dài tối đa 1600px, ~500KB.
 *
 * 18/12/2026: học sinh báo Chrome điện thoại "Ôi, hỏng!" khi chọn ảnh nộp bài chữa. Thư viện browser-image-compression
 * giữ cùng lúc ảnh giải mã nguyên cỡ + một canvas nguyên cỡ (ảnh 12MP ≈ 100MB, 50MP ≈ 400MB) và trang nén 3 ảnh song song
 * → hết RAM, Chrome giết tab. Nay: mỗi lúc chỉ nén 1 ảnh (hàng đợi chung), trên Chrome/Android thu nhỏ bằng
 * createImageBitmap (không có canvas nguyên cỡ, ảnh gốc giải mã xong đóng ngay); ảnh đã nhỏ thì gửi nguyên.
 * Safari / iPhone vẫn dùng thư viện cũ (createImageBitmap trên iOS từng cho ảnh trắng — xem chú thích trong thư viện).
 */
export const MAX_SIDE = 1600;
export const MAX_BYTES = 500 * 1024;
const QUALITIES = [0.8, 0.7, 0.6];
const KEEP_AS_IS = /^image\/(jpeg|png|webp)$/;

/** Kích thước sau khi thu nhỏ để cạnh dài ≤ maxSide (không phóng to ảnh nhỏ) */
export function targetSize(width: number, height: number, maxSide = MAX_SIDE): { width: number; height: number } {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Tên tệp sau khi đổi sang JPEG: "bai.png" → "bai.jpg", "IMG_1.JPEG" giữ nguyên, không đuôi → thêm ".jpg" */
export function toJpgName(name: string): string {
  if (/\.jpe?g$/i.test(name)) return name;
  const base = name.replace(/\.[^./\\]+$/, "");
  return `${base || "anh"}.jpg`;
}

/** Ảnh đã đủ nhỏ, định dạng xem được ở mọi nơi → gửi nguyên, khỏi giải mã */
export function canKeepOriginal(file: { size: number; type: string }): boolean {
  return file.size <= MAX_BYTES && KEEP_AS_IS.test(file.type);
}

/** Chạy lần lượt từng việc (việc trước lỗi vẫn chạy việc sau) — để không bao giờ giải mã nhiều ảnh lớn cùng lúc */
export const runOneAtATime = createLimiter(1);

export const THUMB_SIDE = 160;

/** Kết quả nén: tệp để tải lên + ảnh xem trước 160px (null nếu không tạo được / không phải ảnh) */
export type Compressed = { file: File; thumb: Blob | null };

/** Safari / mọi trình duyệt trên iPhone, iPad (kể cả WebView của app) */
function isAppleWebKit(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  if (/iP(hone|ad|od)/.test(ua)) return true;
  if (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) return true; // iPad báo là Mac
  return /Safari\//.test(ua) && !/(Chrome|Chromium|CriOS|Edg|OPR|Firefox|FxiOS|Android)\//.test(ua);
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("canvas.toBlob trả về rỗng"))), "image/jpeg", quality),
  );
}

function freeCanvas(c: HTMLCanvasElement) {
  c.width = 0; // giải phóng bộ nhớ canvas ngay, không chờ dọn rác
  c.height = 0;
}

/** Ảnh xem trước 160px vẽ lại từ canvas đã thu nhỏ (rẻ: không giải mã lại ảnh gốc) */
async function thumbFrom(canvas: HTMLCanvasElement): Promise<Blob | null> {
  const t = document.createElement("canvas");
  try {
    const { width, height } = targetSize(canvas.width, canvas.height, THUMB_SIDE);
    t.width = width;
    t.height = height;
    const ctx = t.getContext("2d");
    if (!ctx) return null;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(canvas, 0, 0, width, height);
    return await canvasToBlob(t, 0.7);
  } catch {
    return null;
  } finally {
    freeCanvas(t);
  }
}

/** Thu nhỏ bằng createImageBitmap: đỉnh bộ nhớ ≈ ảnh gốc giải mã + ảnh 1600px, ảnh gốc đóng ngay sau khi thu nhỏ */
async function shrinkWithBitmap(file: File, wantThumb: boolean): Promise<Compressed> {
  let source: ImageBitmap | null = await createImageBitmap(file, { imageOrientation: "from-image" });
  let small: ImageBitmap | null = null;
  const canvas = document.createElement("canvas");
  try {
    const { width, height } = targetSize(source.width, source.height);
    const resized = width !== source.width || height !== source.height;
    if (resized) {
      try {
        small = await createImageBitmap(source, { resizeWidth: width, resizeHeight: height, resizeQuality: "high" });
        source.close();
        source = null;
      } catch {
        small = null; // trình duyệt không hỗ trợ resize → vẽ thẳng ảnh gốc xuống canvas nhỏ
      }
    }
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Không tạo được canvas 2d");
    ctx.fillStyle = "#fff"; // PNG trong suốt → nền trắng thay vì đen khi sang JPEG
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage((small ?? source)!, 0, 0, width, height);
    small?.close();
    small = null;
    source?.close();
    source = null;

    const thumb = wantThumb ? await thumbFrom(canvas) : null;
    // Ảnh đã nhỏ sẵn → gửi nguyên (chỉ giải mã để làm ảnh xem trước)
    if (canKeepOriginal(file)) return { file, thumb };
    let blob = await canvasToBlob(canvas, QUALITIES[0]);
    for (const q of QUALITIES.slice(1)) {
      if (blob.size <= MAX_BYTES) break;
      blob = await canvasToBlob(canvas, q);
    }
    // Không phải thu nhỏ mà nén xong lại nặng hơn ảnh gốc → giữ ảnh gốc
    if (!resized && blob.size >= file.size && KEEP_AS_IS.test(file.type)) return { file, thumb };
    return { file: new File([blob], toJpgName(file.name), { type: "image/jpeg", lastModified: Date.now() }), thumb };
  } finally {
    small?.close();
    source?.close();
    freeCanvas(canvas);
  }
}

async function shrinkWithLibrary(file: File): Promise<File> {
  const { default: imageCompression } = await import("browser-image-compression");
  const compressedBlob = await imageCompression(file, {
    maxSizeMB: MAX_BYTES / 1024 / 1024,
    maxWidthOrHeight: MAX_SIDE,
    useWebWorker: true,
    initialQuality: 0.8,
  });
  return new File([compressedBlob], file.name, { type: compressedBlob.type || file.type, lastModified: Date.now() });
}

async function compressOne(input: File, wantThumb: boolean): Promise<Compressed> {
  // HEIC: canvas không đọc được → đổi sang JPEG trước (đổi lỗi thì giữ tệp gốc như trước)
  const file = await convertHeicFile(input);
  if (!file.type || !file.type.startsWith("image/")) return { file, thumb: null };
  if (file.type === "image/svg+xml" || file.type === "image/gif") return { file, thumb: null };
  if (canKeepOriginal(file) && !wantThumb) return { file, thumb: null };

  if (!isAppleWebKit() && typeof createImageBitmap === "function") {
    try {
      return await shrinkWithBitmap(file, wantThumb);
    } catch (error) {
      console.warn(`[compressImage] createImageBitmap lỗi với ${file.name}, thử cách cũ:`, error);
    }
  }
  if (canKeepOriginal(file)) return { file, thumb: null };
  try {
    return { file: await shrinkWithLibrary(file), thumb: null };
  } catch (error) {
    console.warn(`[compressImage] Bỏ qua nén ${file.name} (${file.type}, ${(file.size / 1024).toFixed(1)}KB):`, error);
    return { file, thumb: null };
  }
}

/** Nén một ảnh; gọi nhiều lần cùng lúc thì vẫn nén lần lượt từng ảnh */
export const compressImage = async (input: File): Promise<File> =>
  (await runOneAtATime(() => compressOne(input, false))).file;

/** Như compressImage, kèm ảnh xem trước 160px khi wantThumb (tạo từ ảnh đã thu nhỏ, gần như không tốn thêm) */
export const compressImageWithThumb = (input: File, wantThumb = true): Promise<Compressed> =>
  runOneAtATime(() => compressOne(input, wantThumb));
