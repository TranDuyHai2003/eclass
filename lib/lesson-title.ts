/**
 * Tách số bài khỏi tên: "BÀI 2.2 - HÀM SỐ BẬC HAI" → số 2.2 (hiện ở ô vuông) + "HÀM SỐ BẬC HAI".
 * "BUỔI 9 - …" và "BÀI 1(NC): …" có số nhưng giữ nguyên tên, vì bỏ chữ đầu thì hiểu sai.
 */
export function splitLessonTitle(title: string): { no: string | null; name: string } {
  const t = title.normalize("NFC").trim();
  const m = /^(bài|buổi)\s*(\d{1,2}(?:\.\d{1,2})?)(?![\d.])\s*([:\-–]\s*)?(.*)$/i.exec(t);
  if (!m) return { no: null, name: t };
  return { no: m[2], name: m[1].toLowerCase() === "bài" && m[3] && m[4] ? m[4] : t };
}
