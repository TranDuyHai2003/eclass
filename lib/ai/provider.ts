/**
 * Lớp gọi AI của Trợ lý AI (docs/ai-reviews/ai-tim-bai/PLAN.md mục 12.1).
 * Mọi chỗ khác chỉ gọi qua `getAi()`; bản hiện thực mặc định là Gemini (lib/ai/gemini.ts).
 * Test thay bằng `setAiProvider()` — không test nào gọi mạng.
 */

export interface AiProvider {
  /** Tên model/nhà cung cấp, ghi vào DB để biết embedding tính bằng gì */
  readonly embedModel: string;
  /** Vector nghĩa cho từng chuỗi (cùng thứ tự). `kind` = "document" khi lập kho, "query" khi tìm. */
  embed(texts: string[], kind: "document" | "query"): Promise<number[][]>;
}

export const EMBED_DIM = 768;

let override: AiProvider | null | undefined;

/** Bản Gemini nếu có GEMINI_API_KEY; null = AI chưa bật (tính năng tự ẩn) */
export function getAi(): AiProvider | null {
  if (override !== undefined) return override;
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
