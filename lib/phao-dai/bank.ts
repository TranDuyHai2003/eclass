/**
 * Ngân hàng câu hỏi trắc nghiệm viết sẵn (GĐ 2, PLAN mục "GĐ 2: chi tiết"). Chỉ nằm ở máy chủ: máy học sinh nhận đề +
 * phương án đã xáo, đáp án chấm lại từ vé như câu sinh bằng code (lib/phao-dai/questions.ts).
 *
 * Thêm ngân hàng: chạy `node scripts/phao-dai-import-bank.mjs <file của thầy> <tên>` → lib/phao-dai/bank/<tên>.json,
 * rồi thêm một dòng import vào FILES bên dưới. File `mau.json` là câu mẫu viết tay (bỏ khi đã có ngân hàng thật).
 */
import mau from "./bank/mau.json";

export interface BankQuestion {
  id: string;
  grade: 10 | 11 | 12;
  /** Mã chủ đề trong ngân hàng (không dấu, gạch nối) */
  topic: string;
  topicName: string;
  stem: string;
  options: string[];
  /** Chỉ số phương án đúng trong `options` (0..3) */
  answer: number;
  explain: string;
}

export interface BankFile {
  source: string;
  name: string;
  questions: BankQuestion[];
}

const FILES: BankFile[] = [mau as BankFile];

/** Lỗi định dạng của một câu (rỗng = hợp lệ). KaTeX kiểm riêng ở test. */
export function bankQuestionErrors(q: Partial<BankQuestion>): string[] {
  const e: string[] = [];
  if (!q.id || typeof q.id !== "string") e.push("thiếu id");
  if (![10, 11, 12].includes(q.grade as number)) e.push("lớp phải là 10, 11 hoặc 12");
  if (!q.topic || !/^[a-z0-9-]+$/.test(q.topic)) e.push("mã chủ đề phải viết thường, không dấu, gạch nối");
  if (!q.topicName?.trim()) e.push("thiếu tên chủ đề");
  if (!q.stem?.trim()) e.push("thiếu đề");
  if (!Array.isArray(q.options) || q.options.length !== 4) e.push("cần đúng 4 phương án");
  else {
    if (q.options.some((o) => typeof o !== "string" || !o.trim())) e.push("có phương án rỗng");
    if (new Set(q.options.map((o) => String(o).replace(/\s+/g, ""))).size !== 4) e.push("có phương án trùng nhau");
  }
  if (!Number.isInteger(q.answer) || (q.answer as number) < 0 || (q.answer as number) > 3) e.push("đáp án phải là 0..3");
  if (typeof q.explain !== "string") e.push("thiếu lời giải");
  return e;
}

/** Câu hợp lệ của mọi file, theo mã chủ đề `bank-<source>-<topic>` (câu lỗi bị bỏ, có log) */
export function loadBank(files: BankFile[] = FILES) {
  const topics = new Map<string, { id: string; grade: 10 | 11 | 12; name: string; questions: BankQuestion[] }>();
  const seen = new Set<string>();
  for (const f of files) {
    for (const q of f.questions) {
      const errs = bankQuestionErrors(q);
      if (seen.has(q.id)) errs.push("trùng id");
      if (errs.length) {
        console.error(`[phao-dai bank] bỏ câu ${q.id ?? "?"} (${f.source}): ${errs.join(", ")}`);
        continue;
      }
      seen.add(q.id);
      const id = `bank-${f.source}-${q.topic}`;
      const t = topics.get(id) ?? { id, grade: q.grade, name: q.topicName, questions: [] };
      t.questions.push(q);
      topics.set(id, t);
    }
  }
  return [...topics.values()];
}
