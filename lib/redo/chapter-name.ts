/** Tên chương trên web hay viết hoa cả dòng, kèm số: tách số ra và viết thường lại cho dễ đọc */
export interface ChapterName { /** "5", hoặc trống khi chương không đánh số */ no: string; name: string; /** Đại số hay Hình học, khi hai phần đánh số riêng */ part: string }

const PART: Record<string, string> = { "đại": "Đại số", "hình": "Hình học" };
const calm = (s: string) => {
  if (s !== s.toUpperCase() || s === s.toLowerCase()) return s;
  const low = s.toLowerCase().replace(/\boxyz\b/g, "Oxyz").replace(/\boxy\b/g, "Oxy");
  return low.charAt(0).toUpperCase() + low.slice(1);
};

export function chapterName(title: string): ChapterName {
  const t = title.normalize("NFC").replace(/\bvecto\b/gi, (word) => word.slice(0, -1) + (word.endsWith("O") ? "Ơ" : "ơ")).replace(/\s+/g, " ").trim();
  const m = /^chương\s*(\d+)(?!\d)\s*(?:\((đại(?: số)?|hình(?: học)?)\))?\s*[:.–-]*\s*(.*)$/i.exec(t);
  if (!m) return { no: "", name: calm(t), part: "" };
  return { no: m[1], name: calm(m[3]) || `Chương ${m[1]}`, part: PART[m[2]?.toLowerCase().split(" ")[0] ?? ""] ?? "" };
}
