import { GoogleGenAI, ThinkingLevel, Type, type Schema, type ThinkingConfig } from "@google/genai";
import { EMBED_DIM, type AiAnswer, type AiProvider, type Candidate, type Problem, type ProblemInput, type Usage } from "./provider";
import { ANSWER_PROMPT, READ_PROBLEM_PROMPT } from "./prompts";

/**
 * Gemini (thầy chốt 10/12/2026: Gemini 2.5 Flash + gemini-embedding-001).
 * Model đọc từ biến môi trường để đổi không cần sửa code.
 */
export const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
export const GEMINI_EMBED_MODEL = process.env.GEMINI_EMBED_MODEL || "gemini-embedding-001";

const EMBED_BATCH = 100;

/** Google báo quá tải (503) / lỗi tạm (500) → thử lại đúng một lần sau ~1,5 s; lỗi khác (400, 429 hết lượt, hết giờ) ném luôn */
export async function retryOnce<T>(fn: () => Promise<T>, delayMs = 1500): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    const status = (e as { status?: unknown } | null)?.status;
    if (status !== 503 && status !== 500) throw e;
    await new Promise((r) => setTimeout(r, delayMs));
    return fn();
  }
}

/**
 * Cấu hình suy nghĩ cho một lần gọi. `budget` = 0 nghĩa là "không cần suy nghĩ":
 * Gemini 2.x tắt bằng thinkingBudget 0; các model mới hơn (3.x) trả 400 với số 0 → dùng mức MINIMAL
 * (thử bằng khoá thật 11/12/2026: gemini-3.5-flash-lite / 3.5-flash / 3.1-flash-lite đều 0 token suy nghĩ).
 */
export function thinkingConfigFor(model: string, budget: number): ThinkingConfig {
  if (budget > 0 || /^gemini-2\./.test(model)) return { thinkingBudget: budget };
  return { thinkingLevel: ThinkingLevel.MINIMAL };
}

const PROBLEM_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    latex: { type: Type.STRING },
    topic: { type: Type.STRING },
    keywords: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: ["latex", "topic", "keywords"],
};

const ANSWER_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    picks: {
      type: Type.ARRAY,
      items: { type: Type.OBJECT, properties: { segmentId: { type: Type.STRING }, why: { type: Type.STRING } }, required: ["segmentId", "why"] },
    },
    guide: { type: Type.STRING },
  },
  required: ["picks", "guide"],
};

export function createGeminiProvider(apiKey = process.env.GEMINI_API_KEY!): AiProvider {
  const ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: 30_000 } });

  async function generateJson<T>(system: string, parts: ({ text: string } | { inlineData: { data: string; mimeType: string } })[], schema: Schema, thinkingBudget: number): Promise<T & Usage> {
    const res = await retryOnce(() =>
      ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: [{ role: "user", parts }],
        config: {
          systemInstruction: system,
          responseMimeType: "application/json",
          responseSchema: schema,
          // Gemini 2.5 tính cả token "suy nghĩ" vào maxOutputTokens → cộng thêm ngân sách suy nghĩ, kẻo JSON bị cắt giữa chừng
          maxOutputTokens: 1500 + thinkingBudget,
          temperature: 0.2,
          thinkingConfig: thinkingConfigFor(GEMINI_MODEL, thinkingBudget),
        },
      }),
    );
    const text = res.text;
    if (!text) throw new Error(`Gemini không trả nội dung (${res.promptFeedback?.blockReason ?? "không rõ lý do"}).`);
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error("Gemini trả JSON hỏng.");
    }
    return { ...(json as T), tokens: res.usageMetadata?.totalTokenCount ?? 0 };
  }

  return {
    name: GEMINI_MODEL,
    embedModel: `${GEMINI_EMBED_MODEL}/${EMBED_DIM}`,

    async embed(texts, kind) {
      const out: number[][] = [];
      for (let i = 0; i < texts.length; i += EMBED_BATCH) {
        const chunk = texts.slice(i, i + EMBED_BATCH);
        const res = await retryOnce(() =>
          ai.models.embedContent({
            model: GEMINI_EMBED_MODEL,
            contents: chunk,
            config: { outputDimensionality: EMBED_DIM, taskType: kind === "query" ? "RETRIEVAL_QUERY" : "RETRIEVAL_DOCUMENT" },
          }),
        );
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

    async readProblem(input: ProblemInput) {
      const parts: ({ text: string } | { inlineData: { data: string; mimeType: string } })[] = [];
      if (input.image) parts.push({ inlineData: { data: input.image.data, mimeType: input.image.mimeType } });
      parts.push({ text: input.text?.trim() ? `Học sinh ghi thêm: ${input.text.trim()}` : "Đọc đề bài trong ảnh." });
      const r = await generateJson<Problem>(READ_PROBLEM_PROMPT, parts, PROBLEM_SCHEMA, 0);
      return { latex: String(r.latex ?? "").trim(), topic: String(r.topic ?? "").trim(), keywords: Array.isArray(r.keywords) ? r.keywords.map(String).slice(0, 10) : [], tokens: r.tokens };
    },

    async answer(problem: Problem, candidates: Candidate[]) {
      const list = candidates.map((c) => ({ id: c.id, lesson: c.lessonTitle, title: c.title, example: c.exampleLatex ?? "", summary: c.summary ?? "", tags: c.tags }));
      const text = `BÀI HỌC SINH HỎI:\n${problem.latex}\nChủ đề: ${problem.topic || "(chưa rõ)"} · Từ khoá: ${problem.keywords.join(", ") || "(không)"}\n\nĐOẠN VIDEO THẦY ĐÃ GIẢNG (JSON):\n${JSON.stringify(list)}`;
      const r = await generateJson<AiAnswer>(ANSWER_PROMPT, [{ text }], ANSWER_SCHEMA, 1024);
      const ids = new Set(candidates.map((c) => c.id));
      const picks = (Array.isArray(r.picks) ? r.picks : []).filter((p) => p && ids.has(String(p.segmentId))).slice(0, 2).map((p) => ({ segmentId: String(p.segmentId), why: String(p.why ?? "").slice(0, 300) }));
      return { picks, guide: String(r.guide ?? "").trim().slice(0, 2000), tokens: r.tokens };
    },
  };
}

/** Chuẩn hoá độ dài 1 — gemini-embedding cắt bớt chiều thì không còn chuẩn, cosine cần vector đơn vị */
export function normalize(v: number[]) {
  const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
  return v.map((x) => x / n);
}
