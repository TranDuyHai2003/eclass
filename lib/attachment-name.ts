import { isHeicUrl } from "./heic";

/**
 * Tên hiển thị của một tệp BTVN đã nộp. Bài nộp qua web luôn có `name` (cleanHomeworkAttachments),
 * nhưng dữ liệu tạo thẳng vào DB (seed demo, script) có thể chỉ có `url` → trước đây `file.name.match` làm sập cả trang Duyệt bài.
 */
export function attachmentName(file: unknown): string {
  const f = (file ?? {}) as { name?: unknown; url?: unknown };
  if (typeof f.name === "string" && f.name.trim()) return f.name;
  const url = typeof f.url === "string" ? f.url : "";
  const last = url.split(/[?#]/)[0].split("/").pop() || "";
  try {
    return decodeURIComponent(last) || "Tệp đính kèm";
  } catch {
    return last || "Tệp đính kèm";
  }
}

export const isImageName = (name: string) => /\.(jpe?g|png|gif|webp|heic|heif)$/i.test(name);

/**
 * Bấm link tệp đã nộp: ảnh HEIC thì tự đổi sang JPG để xem (Chrome không hiển thị HEIC), tệp khác để trình duyệt mở như thường.
 * Thư viện đổi HEIC chỉ tải khi bấm đúng ảnh HEIC.
 */
export function openAttachment(e: { preventDefault(): void }, url: unknown) {
  if (typeof url !== "string" || !isHeicUrl(url)) return;
  e.preventDefault();
  // Mở tab ngay trong lúc bấm (mở sau await sẽ bị chặn popup), hiện chữ chờ trong lúc tải thư viện + đổi ảnh
  const w = window.open("", "_blank");
  if (w) {
    w.document.title = "Đang mở ảnh…";
    w.document.body.style.cssText = "font:16px system-ui,sans-serif;padding:24px;color:#334155";
    w.document.body.textContent = "Đang chuyển ảnh HEIC sang JPG để xem…";
  }
  import("./heic")
    .then(({ showHeicIn }) => showHeicIn(w, url))
    .catch((err) => {
      console.warn("[heic] Không mở được ảnh:", err);
      import("sonner").then(({ toast }) => toast.error("Không chuyển được ảnh HEIC — trình duyệt sẽ tải tệp gốc về."));
    });
}
