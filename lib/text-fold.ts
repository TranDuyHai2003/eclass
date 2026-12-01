/**
 * So khớp chữ tiếng Việt không dấu (02/12/2026 thầy: tìm kiếm gõ không dấu vẫn ra): "phuong trinh" khớp "Phương trình",
 * "dao ham" khớp "ĐẠO HÀM". Mọi từ khoá đều phải có trong chuỗi (không cần đúng thứ tự).
 */
export const foldText = (s: string | null | undefined) =>
  (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/\s+/g, " ").trim();

export function matchesQuery(haystack: string | null | undefined, query: string): boolean {
  const words = foldText(query).split(" ").filter(Boolean);
  if (words.length === 0) return false;
  const h = foldText(haystack);
  return words.every((w) => h.includes(w));
}
