import { EMBED_DIM, type AiProvider, type Candidate, type Problem } from "./provider";
import { foldText } from "@/lib/text-fold";

/**
 * AI giả lập (AI_FAKE=1, test): không gọi mạng, kết quả tất định.
 * - embed: túi từ băm vào 768 chiều → chuỗi chung nhiều từ thì cosine gần nhau.
 * - readProblem: lấy nguyên chữ gửi lên (ảnh → "[ảnh]"), từ khoá = các từ ≥ 3 ký tự.
 * - answer: chọn tối đa 2 đoạn có nhiều từ chung nhất (≥ 1 từ), gợi ý nêu rõ là giả lập.
 */

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export const words = (s: string) => foldText(s).split(/[^a-z0-9]+/).filter((w) => w.length >= 3);

export function bagOfWordsVector(text: string): number[] {
  const v = new Array<number>(EMBED_DIM).fill(0);
  for (const w of words(text)) v[hash(w) % EMBED_DIM] += 1;
  const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
  return v.map((x) => x / n);
}

export function createFakeProvider(): AiProvider {
  return {
    name: "fake",
    embedModel: "fake-bow/768",
    async embed(texts) {
      return texts.map(bagOfWordsVector);
    },
    async readProblem(input) {
      const latex = (input.text ?? "").trim() || (input.image ? "[ảnh đề bài – AI giả lập không đọc ảnh]" : "");
      return { latex, topic: "Giả lập", keywords: [...new Set(words(latex))].slice(0, 8), tokens: 0 };
    },
    async answer(problem: Problem, candidates: Candidate[]) {
      const q = new Set(words(`${problem.latex} ${problem.keywords.join(" ")}`));
      const scored = candidates
        .map((c) => ({ c, n: [...new Set(words(`${c.title} ${c.exampleLatex ?? ""} ${c.summary ?? ""} ${c.tags.join(" ")}`))].filter((w) => q.has(w)).length }))
        .filter((x) => x.n > 0)
        .sort((a, b) => b.n - a.n)
        .slice(0, 2);
      const picks = scored.map((x) => ({ segmentId: x.c.id, why: `Giả lập: trùng ${x.n} từ khoá với "${x.c.title}".` }));
      const guide = (picks.length ? "" : "Chưa thấy video thầy giảng đúng dạng này.\n") + "Gợi ý (AI giả lập): xác định dạng bài, viết công thức cần dùng, vd $y' = 3x^2 - 6x$.\nBước đầu: đọc kỹ dữ kiện rồi chọn phương pháp.";
      return { picks, guide, tokens: 0 };
    },
  };
}
