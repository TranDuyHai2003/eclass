/**
 * Chấm đáp án trắc nghiệm / đúng-sai / trả lời ngắn (dùng chung khi nộp bài và khi chấm lại cả đề).
 *
 * Trả lời ngắn có nhiều đáp án đúng (29/11/2026, thầy báo "520/519,62" bị chấm sai khi học sinh ghi 519,62):
 *  - thầy ngăn các đáp án bằng "/" (hoặc "|", ";") → khớp MỘT trong số đó là đúng;
 *  - nhưng "1/2" vẫn là phân số: "/" chỉ là dấu ngăn khi có từ 3 phần trở lên, có dấu cách quanh "/",
 *    hoặc một phần là số thập phân (vd 520/519,62) — đề trả lời ngắn THPT ghi số thập phân, không ghi phân số.
 */

const stripUrl = (s: string) => {
  if (!(s.startsWith("http://") || s.startsWith("https://"))) return s;
  try {
    return decodeURIComponent(new URL(s).pathname.split("/").pop() || s);
  } catch {
    return decodeURIComponent(s.split("/").pop() || s);
  }
};

const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();

/** "0,50" → "0.5"; "1/2" → "0.5"; "-3" → "-3"; chữ để nguyên */
export function parseMathValue(raw: string): string {
  const val = raw.trim().replace(/\s+/g, "").replace(/,/g, ".");
  const frac = /^(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)$/.exec(val);
  if (frac) {
    const num = parseFloat(frac[1]);
    const den = parseFloat(frac[2]);
    if (den !== 0) return parseFloat((num / den).toFixed(6)).toString();
  }
  // (trước 29/11 biểu thức chính quy viết nhầm "\\d" nên "0.50" và "0.5" không được coi là bằng nhau)
  if (/^[-+]?\d*\.?\d+$/.test(val)) return parseFloat(val).toString();
  return val;
}

const isDecimal = (s: string) => /^\s*[-+]?\d*[.,]\d+\s*$/.test(s);

/** Tách các đáp án đúng của câu trả lời ngắn */
export function shortAnswerOptions(expected: string): string[] {
  const out: string[] = [];
  for (const part of expected.split(/[|;]/)) {
    const p = part.trim();
    if (!p) continue;
    const slash = p.split("/");
    const alternatives = slash.length >= 3 || /\s\/|\/\s/.test(p) || (slash.length === 2 && slash.some(isDecimal));
    if (alternatives) out.push(...slash.map((s) => s.trim()).filter(Boolean));
    else out.push(p);
  }
  return out;
}

/** So chữ trả lời ngắn: bỏ dấu cách, "π" = "pi" ("4 pi", "4π", "4PI" như nhau) */
const normShort = (s: string) => norm(s).replace(/\s+/g, "").replace(/π/g, "pi");

export function shortAnswerCorrect(provided: string | null | undefined, expected: string | null | undefined): boolean {
  if (!provided || !expected) return false;
  const given = normShort(stripUrl(provided));
  if (!given) return false;
  const givenVal = parseMathValue(given);
  return shortAnswerOptions(expected).some((opt) => {
    const o = normShort(opt);
    return o === given || parseMathValue(o) === givenVal;
  });
}

/** Câu trắc nghiệm (nhiều lựa chọn) / đúng-sai / trả lời ngắn */
export function checkAnswerMatch(provided: string | null | undefined, expected: string | null | undefined, type: string): boolean {
  if (!expected || !provided) return false;
  if (type === "SHORT_ANSWER") return shortAnswerCorrect(provided, expected);
  const providedNorm = norm(type !== "ESSAY" ? stripUrl(provided) : provided);
  const expectedOptions = expected.split("|").map((s) => norm(s));
  if (type === "MULTIPLE_CHOICE" || type === "TRUE_FALSE") {
    const providedParts = providedNorm.split(",").map((s) => s.trim()).filter(Boolean);
    const providedSorted = [...providedParts].sort().join(",");
    return expectedOptions.some((opt) => {
      const optParts = opt.split(",").map((s) => s.trim()).filter(Boolean);
      if (providedSorted === [...optParts].sort().join(",")) return true;
      // Câu có nhiều đáp án đúng (vd "A,D"): chọn 1 hay nhiều đáp án đều đúng
      return providedParts.length > 0 && providedParts.every((p) => optParts.includes(p));
    });
  }
  return expectedOptions.includes(providedNorm);
}

/** Ý con trong câu nhóm (đúng-sai a/b/c/d, trả lời ngắn…) */
export function checkSubQuestionCorrect(studentAns: string | undefined | null, correctAns: string, type: string): boolean {
  if (!studentAns) return false;
  studentAns = stripUrl(studentAns);
  if (type === "SHORT_ANSWER") return shortAnswerCorrect(studentAns, correctAns);
  if (type === "TRUE_FALSE") {
    const tf = (val: string) => {
      const lower = val.trim().toLowerCase();
      if (["t", "true", "1", "đúng", "d"].includes(lower)) return "t";
      if (["f", "false", "0", "sai", "s"].includes(lower)) return "f";
      return lower;
    };
    return tf(studentAns) === tf(correctAns);
  }
  return studentAns.trim().toLowerCase() === correctAns.trim().toLowerCase();
}
