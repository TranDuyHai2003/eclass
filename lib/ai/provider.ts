/**
 * Lớp gọi AI của Trợ lý AI (docs/ai-reviews/ai-tim-bai/PLAN.md mục 12.1).
 * Mọi chỗ khác chỉ gọi qua `getAi()`; bản hiện thực mặc định là Gemini (lib/ai/gemini.ts); AI_FAKE=1 dùng bản giả lập
 * (lib/ai/fake.ts) để chạy dev / e2e không tốn tiền. Test thay bằng `setAiProvider()` — không test nào gọi mạng.
 */

export const EMBED_DIM = 768;

export type ProblemInput = {
  /** Chữ học sinh gõ (có thể kèm ảnh) */
  text?: string;
  /** Ảnh chụp đề bài, base64 (không có tiền tố data:) */
  image?: { data: string; mimeType: string };
};

/** Đề bài đã đọc thành chữ */
export type Problem = {
  /** Đề bài, công thức trong $…$ */
  latex: string;
  /** Chủ đề, vd "Hàm số – Tính đơn điệu" */
  topic: string;
  keywords: string[];
};

/** Đoạn video ứng viên đưa cho AI chọn */
export type Candidate = {
  id: string;
  lessonTitle: string;
  title: string;
  exampleLatex: string | null;
  summary: string | null;
  tags: string[];
};

export type AiAnswer = {
  /** 0–2 đoạn khớp đúng bản chất dạng toán nhất */
  picks: { segmentId: string; why: string }[];
  /** Gợi ý hướng giải 2–4 dòng, công thức trong $…$, xuống dòng bằng \n */
  guide: string;
};

export type Usage = { tokens: number };

export interface AiProvider {
  /** Tên để ghi log */
  readonly name: string;
  /** Tên model/nhà cung cấp, ghi vào DB để biết embedding tính bằng gì */
  readonly embedModel: string;
  /** Vector nghĩa cho từng chuỗi (cùng thứ tự). `kind` = "document" khi lập kho, "query" khi tìm. */
  embed(texts: string[], kind: "document" | "query"): Promise<number[][]>;
  /** Đọc đề bài (chữ / ảnh) thành chữ chuẩn + chủ đề + từ khoá */
  readProblem(input: ProblemInput): Promise<Problem & Usage>;
  /** Chọn đoạn khớp + viết gợi ý. Không khớp → picks rỗng, guide vẫn gợi hướng. */
  answer(problem: Problem, candidates: Candidate[]): Promise<AiAnswer & Usage>;
}

let override: AiProvider | null | undefined;

/** Bản Gemini nếu có GEMINI_API_KEY (AI_FAKE=1 → bản giả lập); null = AI chưa bật (tính năng tự ẩn) */
export function getAi(): AiProvider | null {
  if (override !== undefined) return override;
  if (process.env.AI_FAKE === "1") {
    const { createFakeProvider } = require("./fake") as typeof import("./fake");
    override = createFakeProvider();
    return override;
  }
  if (!process.env.GEMINI_API_KEY) return null;
  // Nạp muộn để client/test không kéo SDK khi không cần
  const { createGeminiProvider } = require("./gemini") as typeof import("./gemini");
  override = createGeminiProvider();
  return override;
}

/** Test: thay / tắt AI. Gọi `setAiProvider(undefined)` để trở lại mặc định. */
export function setAiProvider(p: AiProvider | null | undefined) {
  override = p;
}
