/**
 * Trang "Mục lục video" cho thầy duyệt / sửa đoạn video của Trợ lý AI (docs/ai-reviews/ai-tim-bai/PLAN.md mục 6.5).
 * Phần logic thuần (chạy cả máy chủ lẫn trình duyệt) — test ở tests/video-index.test.ts.
 */

export type VideoSourceName = "LECTURE" | "HOMEWORK";

/** Một đoạn đang sửa trên trang (chuỗi thô người dùng gõ, chưa kiểm) */
export type DraftSegment = {
  key: string;
  start: string;
  end: string;
  title: string;
  exampleLatex: string;
  summary: string;
  tags: string;
  difficulty: string;
  /** Số câu BTVN online nối với đoạn này, vd "3" hoặc "3, 4" */
  questions: string;
};

export type SavedSegment = {
  id: string;
  startSec: number;
  endSec: number;
  title: string;
  exampleLatex: string | null;
  summary: string | null;
  tags: string[];
  difficulty: string | null;
};

export const fmtTime = (sec: number) => {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const x = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")}` : `${m}:${String(x).padStart(2, "0")}`;
};

/** "1:02:03" / "62:03" / "62.03" / "3723" → giây; sai định dạng → null */
export function parseTime(raw: string): number | null {
  const t = raw.trim().replace(/[.,]/g, ":");
  if (!t) return null;
  if (/^\d+$/.test(t)) return Number(t);
  const m = /^(?:(\d+):)?(\d{1,3}):(\d{1,2})$/.exec(t);
  if (!m) return null;
  const [h, mm, ss] = [Number(m[1] ?? 0), Number(m[2]), Number(m[3])];
  if (ss >= 60 || (m[1] !== undefined && mm >= 60)) return null;
  return h * 3600 + mm * 60 + ss;
}

/** "3, 4 ; 5" → [3, 4, 5]; số ngoài 1..max hay chữ lạ → lỗi */
export function parseQuestionList(raw: string, max: number): { ok: true; list: number[] } | { ok: false; error: string } {
  const parts = raw.split(/[\s,;]+/).filter(Boolean);
  const list: number[] = [];
  for (const p of parts) {
    if (!/^\d+$/.test(p)) return { ok: false, error: `"${p}" không phải số câu` };
    const n = Number(p);
    if (n < 1 || n > max) return { ok: false, error: max ? `câu ${n} không có (đề có ${max} câu)` : "bài này chưa có đề BTVN online" };
    if (!list.includes(n)) list.push(n);
  }
  return { ok: true, list };
}

export const toDraft = (s: SavedSegment, questions: number[], key = s.id): DraftSegment => ({
  key,
  start: fmtTime(s.startSec),
  end: fmtTime(s.endSec),
  title: s.title,
  exampleLatex: s.exampleLatex ?? "",
  summary: s.summary ?? "",
  tags: s.tags.join(", "),
  difficulty: s.difficulty ?? "",
  questions: questions.join(", "),
});

export type SaveBody = {
  segments: { startSec: number; endSec: number; title: string; exampleLatex: string | null; summary: string | null; tags: string[]; difficulty: string | null }[];
  links: { question: number; segmentIndex: number }[];
};

/**
 * Kiểm + dựng thân yêu cầu lưu: sắp đoạn theo giây bắt đầu (vị trí trong mảng sau khi sắp = segmentIndex của map),
 * báo lỗi theo số thứ tự đoạn NHƯ THẦY ĐANG THẤY (trước khi sắp) để dễ tìm.
 */
export function buildSaveBody(drafts: DraftSegment[], opts: { duration?: number | null; questionCount: number }): { ok: true; body: SaveBody } | { ok: false; error: string } {
  const rows: (SaveBody["segments"][number] & { qs: number[] })[] = [];
  for (const [i, d] of drafts.entries()) {
    const no = `Đoạn ${i + 1}`;
    const startSec = parseTime(d.start);
    const endSec = parseTime(d.end);
    if (startSec === null) return { ok: false, error: `${no}: giờ bắt đầu "${d.start}" không đúng (vd 12:05 hoặc 1:02:03).` };
    if (endSec === null) return { ok: false, error: `${no}: giờ kết thúc "${d.end}" không đúng (vd 12:05 hoặc 1:02:03).` };
    if (endSec <= startSec) return { ok: false, error: `${no}: giờ kết thúc phải sau giờ bắt đầu.` };
    if (opts.duration && endSec > opts.duration + 5) return { ok: false, error: `${no}: ${fmtTime(endSec)} vượt độ dài video (${fmtTime(opts.duration)}).` };
    const title = d.title.trim();
    if (!title) return { ok: false, error: `${no}: thiếu tên đoạn.` };
    if (title.length > 200) return { ok: false, error: `${no}: tên đoạn dài tối đa 200 ký tự.` };
    if (d.exampleLatex.trim().length > 4000) return { ok: false, error: `${no}: đề ví dụ dài tối đa 4000 ký tự.` };
    if (d.summary.trim().length > 2000) return { ok: false, error: `${no}: tóm tắt dài tối đa 2000 ký tự.` };
    const tags = d.tags.split(/[,;\n]+/).map((t) => t.trim()).filter(Boolean);
    if (tags.length > 20) return { ok: false, error: `${no}: tối đa 20 từ khoá.` };
    if (tags.some((t) => t.length > 50)) return { ok: false, error: `${no}: mỗi từ khoá tối đa 50 ký tự.` };
    const qs = parseQuestionList(d.questions, opts.questionCount);
    if (!qs.ok) return { ok: false, error: `${no}: ${qs.error}.` };
    rows.push({ startSec, endSec, title, exampleLatex: d.exampleLatex.trim() || null, summary: d.summary.trim() || null, tags, difficulty: d.difficulty.trim().slice(0, 20) || null, qs: qs.list });
  }
  const order = rows.map((r, i) => ({ r, i })).sort((a, b) => a.r.startSec - b.r.startSec || a.i - b.i);
  for (let k = 1; k < order.length; k++) {
    const prev = order[k - 1];
    const cur = order[k];
    if (cur.r.startSec < prev.r.endSec) return { ok: false, error: `Đoạn ${prev.i + 1} và đoạn ${cur.i + 1} chồng nhau (${fmtTime(cur.r.startSec)} < ${fmtTime(prev.r.endSec)}).` };
  }
  const segments = order.map(({ r }) => ({ startSec: r.startSec, endSec: r.endSec, title: r.title, exampleLatex: r.exampleLatex, summary: r.summary, tags: r.tags, difficulty: r.difficulty }));
  const links = order.flatMap(({ r }, segmentIndex) => r.qs.map((question) => ({ question, segmentIndex })));
  return { ok: true, body: { segments, links } };
}
