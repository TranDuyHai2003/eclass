// FILE CHÉP TỰ ĐỘNG từ ../shared (web) — sửa ở web rồi chạy `npm run sync-shared`, không sửa tại đây.
/**
 * Xưng hô theo quan hệ của phụ huynh với con (Đợt 4, "Luật 5" note app): app và thông báo nói chuyện như người thật —
 * mẹ: "chị" – "em", bố: "anh" – "em", bà: "bà" – "cháu", ông: "ông" – "cháu", còn lại: "cô chú" – "cháu".
 * Thuần, dùng chung web (server) + app.
 */
export interface Pronouns {
  /** Gọi phụ huynh: chị / anh / bà / ông / cô chú */
  you: string;
  /** Thầy (hệ thống) tự xưng: em / cháu */
  me: string;
  /** Có phải ông bà (mặc định cỡ chữ Rất lớn, câu ngắn hơn) */
  senior: boolean;
}

export function pronouns(relation: string | null | undefined): Pronouns {
  switch ((relation ?? "").trim()) {
    case "Mẹ":
      return { you: "chị", me: "em", senior: false };
    case "Bố":
      return { you: "anh", me: "em", senior: false };
    case "Bà":
      return { you: "bà", me: "cháu", senior: true };
    case "Ông":
      return { you: "ông", me: "cháu", senior: true };
    default:
      return { you: "cô chú", me: "cháu", senior: false };
  }
}

/** "chị" → "Chị" (đầu câu) */
export const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
