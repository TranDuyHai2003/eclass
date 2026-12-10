import { GoogleGenAI } from "@google/genai";
import { EMBED_DIM, type AiProvider } from "./provider";

/**
 * Gemini (thầy chốt 10/12/2026: Gemini 2.5 Flash + gemini-embedding-001).
 * Model đọc từ biến môi trường để đổi không cần sửa code.
 */
export const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
export const GEMINI_EMBED_MODEL = process.env.GEMINI_EMBED_MODEL || "gemini-embedding-001";

const EMBED_BATCH = 100;

export function createGeminiProvider(apiKey = process.env.GEMINI_API_KEY!): AiProvider {
  const ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: 30_000 } });
  return {
    embedModel: `${GEMINI_EMBED_MODEL}/${EMBED_DIM}`,
    async embed(texts, kind) {
      const out: number[][] = [];
      for (let i = 0; i < texts.length; i += EMBED_BATCH) {
        const chunk = texts.slice(i, i + EMBED_BATCH);
        const res = await ai.models.embedContent({
          model: GEMINI_EMBED_MODEL,
          contents: chunk,
          config: { outputDimensionality: EMBED_DIM, taskType: kind === "query" ? "RETRIEVAL_QUERY" : "RETRIEVAL_DOCUMENT" },
        });
        const vecs = res.embeddings ?? [];
        if (vecs.length !== chunk.length) throw new Error(`Gemini trả ${vecs.length} embedding cho ${chunk.length} đoạn.`);
        for (const e of vecs) {
          const v = e.values ?? [];
          if (v.length !== EMBED_DIM) throw new Error(`Embedding ${v.length} chiều, cần ${EMBED_DIM}.`);
          out.push(normalize(v));
        }
      }
      return out;
    },
  };
}

/** Chuẩn hoá độ dài 1 — gemini-embedding cắt bớt chiều thì không còn chuẩn, cosine cần vector đơn vị */
export function normalize(v: number[]) {
  const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
  return v.map((x) => x / n);
}
