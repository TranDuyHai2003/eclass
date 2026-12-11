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

export const isImageName = (name: string) => /\.(jpe?g|png|gif|webp)$/i.test(name);
