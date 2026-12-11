/**
 * Thử AI chấm nháp BTVN nộp ảnh trên các bài thầy ĐÃ chấm tay, rồi so kết quả (PLAN ai-tim-bai mục 11).
 * KHÔNG đụng DB: đọc file xuất sẵn (JSON), tải ảnh / PDF từ CDN, gọi Gemini, ghi kết quả ra thư mục --out.
 * Không gửi tên học sinh, không gửi nhận xét của thầy cho AI.
 *
 *   node --env-file=.env --no-experimental-strip-types -r ./tests/setup/register.cjs tests/tools/eval-grade.ts bai.json --out <thư mục> [--limit 20]
 *   (thêm GEMINI_MODEL=… nếu cần; khoá mới không dùng được gemini-2.5-flash)
 *
 * bai.json: [{ "id", "teacher": "DAT" | "CHUA_DAT", "feedback"?: nhận xét thầy (chỉ để so), "lesson"?: tên bài,
 *              "images": [url | đường dẫn file], "dePdf"?: url | file, "loiGiaiPdf"?: url | file }]
 * Chạy lại cùng --out thì bỏ qua bài đã chấm (results.jsonl), chỉ chấm tiếp phần còn lại.
 */
import fs from "fs";
import path from "path";
import sharp from "sharp";
import { GoogleGenAI, Type, type Schema } from "@google/genai";
import { retryOnce } from "@/lib/ai/gemini";

type Item = { id: string; teacher: "DAT" | "CHUA_DAT"; feedback?: string | null; lesson?: string | null; images: string[]; dePdf?: string | null; loiGiaiPdf?: string | null };
type Verdict = "DAT" | "CHUA_DAT" | "CAN_THAY_XEM";
type Grade = {
  verdict: Verdict;
  confidence: number;
  wrongSubmission: boolean;
  incomplete: boolean;
  perQuestion: { label: string; status: string; note: string }[];
  reasons: string[];
  feedbackDraft: string;
};
type Result = { id: string; teacher: Item["teacher"]; feedback?: string | null; ai?: Grade; error?: string; tokens?: number; ms: number; images: number; skippedImages: number; hasDe: boolean; hasLoiGiai: boolean };

const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const MAX_IMAGES = 30;
const MAX_PDF_BYTES = 8 * 1024 * 1024;
const MAX_REQUEST_BYTES = 18 * 1024 * 1024; // dữ liệu gửi kèm trực tiếp tối đa ~20 MB / lượt

export const GRADE_PROMPT = `Bạn là trợ lý chấm bài tập về nhà (BTVN) môn Toán THPT cho thầy giáo. Bạn chỉ CHẤM NHÁP, thầy sẽ chốt.
Bạn nhận: đề bài (PDF, nếu có), lời giải của thầy (PDF, nếu có), và các ảnh chụp vở học sinh nộp (theo thứ tự).
Chuẩn chấm của thầy (theo các bài thầy đã chấm):
- "DAT": nộp ĐÚNG bài của đề này, làm ĐỦ (hoặc gần đủ) các câu, có trình bày lời giải (không chỉ ghi đáp số), hướng làm đúng. Trình bày còn thiếu lý do / chưa chặt vẫn có thể DAT kèm nhận xét.
- "CHUA_DAT": nộp nhầm bài (nội dung không thuộc đề này), chụp thiếu nhiều câu / thiếu trang, chỉ ghi đáp số không trình bày, hoặc sai bản chất phần lớn bài.
- "CAN_THAY_XEM": ảnh mờ / không đọc được, không có đề để đối chiếu, hoặc bạn không chắc.
Yêu cầu:
1. Đối chiếu từng câu với đề và lời giải: "perQuestion" mỗi câu một dòng { label: "Câu 1"…, status: "dung" | "sai" | "thieu" | "khong_ro", note: ngắn }.
2. "wrongSubmission" = true nếu bài nộp không phải đề này; "incomplete" = true nếu thiếu câu / thiếu trang.
3. "reasons": 1–3 lý do chính cho mức đề xuất. "confidence": 0–1.
4. "feedbackDraft": nhận xét nháp 1–3 câu gửi học sinh, giọng thầy giáo thân thiện, xưng "em", nêu cụ thể câu nào cần trình bày rõ hơn / sai ở đâu. Không chép lại lời giải.
Chỉ dùng tiếng Việt, công thức trong $…$. Trả về đúng JSON theo schema.`;

const GRADE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    verdict: { type: Type.STRING, enum: ["DAT", "CHUA_DAT", "CAN_THAY_XEM"] },
    confidence: { type: Type.NUMBER },
    wrongSubmission: { type: Type.BOOLEAN },
    incomplete: { type: Type.BOOLEAN },
    perQuestion: {
      type: Type.ARRAY,
      items: { type: Type.OBJECT, properties: { label: { type: Type.STRING }, status: { type: Type.STRING }, note: { type: Type.STRING } }, required: ["label", "status", "note"] },
    },
    reasons: { type: Type.ARRAY, items: { type: Type.STRING } },
    feedbackDraft: { type: Type.STRING },
  },
  required: ["verdict", "confidence", "wrongSubmission", "incomplete", "perQuestion", "reasons", "feedbackDraft"],
};

async function load(src: string): Promise<{ buf: Buffer; type: string }> {
  if (!/^https?:\/\//.test(src)) return { buf: fs.readFileSync(src), type: src.endsWith(".pdf") ? "application/pdf" : "image/*" };
  const res = await fetch(src, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`Tải ${src.slice(-60)}: HTTP ${res.status}`);
  return { buf: Buffer.from(await res.arrayBuffer()), type: (res.headers.get("content-type") || "").split(";")[0] };
}

/** Ảnh vở: xoay theo EXIF, cạnh dài ≤ 1600 px, JPEG — đủ đọc chữ viết tay, nhẹ để gửi nhiều ảnh một lượt */
async function shrink(buf: Buffer) {
  return sharp(buf).rotate().resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 78 }).toBuffer();
}

/** Chạy cả loạt: Google hay báo quá tải → ngoài retryOnce (1,5 s) còn chờ 20 s rồi thử thêm, tối đa 3 vòng */
async function patient<T>(fn: () => Promise<T>): Promise<T> {
  for (let round = 1; ; round++) {
    try {
      return await retryOnce(fn);
    } catch (e) {
      const status = (e as { status?: unknown } | null)?.status;
      if (round >= 3 || (status !== 503 && status !== 500)) throw e;
      await new Promise((r) => setTimeout(r, 20_000));
    }
  }
}

async function gradeOne(ai: GoogleGenAI, it: Item): Promise<Result> {
  const t0 = Date.now();
  const parts: ({ text: string } | { inlineData: { data: string; mimeType: string } })[] = [];
  let bytes = 0;
  const addPdf = async (label: string, src?: string | null) => {
    if (!src) return false;
    try {
      const { buf } = await load(src);
      if (buf.length > MAX_PDF_BYTES) return false;
      parts.push({ text: label }, { inlineData: { data: buf.toString("base64"), mimeType: "application/pdf" } });
      bytes += buf.length;
      return true;
    } catch {
      return false;
    }
  };
  const hasDe = await addPdf("ĐỀ BÀI (PDF):", it.dePdf);
  const hasLoiGiai = await addPdf("LỜI GIẢI CỦA THẦY (PDF):", it.loiGiaiPdf);
  const imgs = it.images.slice(0, MAX_IMAGES);
  parts.push({ text: `BÀI LÀM CỦA HỌC SINH (${imgs.length} ảnh, theo thứ tự)${it.lesson ? ` — bài học: ${it.lesson}` : ""}:` });
  let used = 0;
  for (const src of imgs) {
    try {
      const jpg = await shrink((await load(src)).buf);
      if (bytes + jpg.length > MAX_REQUEST_BYTES) break;
      parts.push({ inlineData: { data: jpg.toString("base64"), mimeType: "image/jpeg" } });
      bytes += jpg.length;
      used++;
    } catch {
      /* ảnh hỏng / không tải được → bỏ, ghi vào skippedImages */
    }
  }
  const base = { id: it.id, teacher: it.teacher, feedback: it.feedback, images: used, skippedImages: it.images.length - used, hasDe, hasLoiGiai };
  if (!used) return { ...base, error: "Không tải được ảnh nào", ms: Date.now() - t0 };
  try {
    const res = await patient(() =>
      ai.models.generateContent({
        model: MODEL,
        contents: [{ role: "user", parts }],
        config: { systemInstruction: GRADE_PROMPT, responseMimeType: "application/json", responseSchema: GRADE_SCHEMA, maxOutputTokens: 4000 + 2048, temperature: 0.2, thinkingConfig: { thinkingBudget: 2048 } },
      }),
    );
    const g = JSON.parse(res.text || "{}") as Grade;
    return { ...base, ai: g, tokens: res.usageMetadata?.totalTokenCount ?? 0, ms: Date.now() - t0 };
  } catch (e) {
    return { ...base, error: String((e as Error).message).replace(/\s+/g, " ").slice(0, 200), ms: Date.now() - t0 };
  }
}

function report(results: Result[]) {
  const done = results.filter((r) => r.ai);
  const cell = (t: string, a: Verdict) => done.filter((r) => r.teacher === t && r.ai!.verdict === a).length;
  const n = (t: string) => done.filter((r) => r.teacher === t).length;
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "—");
  const decided = done.filter((r) => r.ai!.verdict !== "CAN_THAY_XEM");
  const agree = decided.filter((r) => r.ai!.verdict === r.teacher).length;
  const tokens = done.reduce((s, r) => s + (r.tokens || 0), 0);
  const L: string[] = [];
  L.push(`# AI chấm nháp BTVN — so với thầy chấm tay`, ``, `Model: \`${MODEL}\` · ${done.length} bài chấm được · ${results.length - done.length} lỗi · ${tokens.toLocaleString("vi")} token (TB ${done.length ? Math.round(tokens / done.length).toLocaleString("vi") : 0}/bài)`, ``);
  L.push(`| Thầy \\ AI | Đạt | Chưa đạt | Cần thầy xem | Tổng |`, `|---|---|---|---|---|`);
  for (const [t, name] of [["DAT", "Đạt"], ["CHUA_DAT", "Chưa đạt"]] as const) L.push(`| **${name}** | ${cell(t, "DAT")} | ${cell(t, "CHUA_DAT")} | ${cell(t, "CAN_THAY_XEM")} | ${n(t)} |`);
  L.push(``);
  L.push(`- Khớp thầy (trong các bài AI dám kết luận): **${pct(agree, decided.length)}** (${agree}/${decided.length})`);
  L.push(`- Bài thầy cho Chưa đạt mà AI bắt được (Chưa đạt hoặc Cần thầy xem): **${pct(cell("CHUA_DAT", "CHUA_DAT") + cell("CHUA_DAT", "CAN_THAY_XEM"), n("CHUA_DAT"))}**; AI lỡ cho Đạt: ${cell("CHUA_DAT", "DAT")}`);
  L.push(`- Bài thầy cho Đạt mà AI đánh Chưa đạt (oan): **${pct(cell("DAT", "CHUA_DAT"), n("DAT"))}** (${cell("DAT", "CHUA_DAT")}); đẩy sang Cần thầy xem: ${cell("DAT", "CAN_THAY_XEM")}`);
  L.push(`- AI rất chắc (≥ 0,85) và cho Đạt: ${done.filter((r) => r.ai!.verdict === "DAT" && r.ai!.confidence >= 0.85).length} bài, trong đó thầy cho Chưa đạt: ${done.filter((r) => r.ai!.verdict === "DAT" && r.ai!.confidence >= 0.85 && r.teacher === "CHUA_DAT").length}`);
  L.push(``, `## Từng bài lệch thầy / cần xem`, ``);
  for (const r of done.filter((r) => r.ai!.verdict !== r.teacher)) {
    L.push(`### ${r.id} — thầy: ${r.teacher}, AI: ${r.ai!.verdict} (${r.ai!.confidence})`);
    L.push(`- Ảnh: ${r.images}${r.skippedImages ? ` (bỏ ${r.skippedImages})` : ""} · đề: ${r.hasDe ? "có" : "không"} · lời giải: ${r.hasLoiGiai ? "có" : "không"}`);
    L.push(`- Thầy nhận xét: ${r.feedback || "(không)"}`, `- AI lý do: ${r.ai!.reasons.join("; ")}`, `- AI nhận xét nháp: ${r.ai!.feedbackDraft}`, ``);
  }
  L.push(`## Bài thầy có nhận xét — so nhận xét`, ``);
  for (const r of done.filter((r) => r.feedback && r.ai!.verdict === r.teacher)) L.push(`- **${r.id}** (${r.teacher}) · Thầy: ${r.feedback} · AI: ${r.ai!.feedbackDraft}`);
  for (const r of results.filter((r) => r.error)) L.push(`- LỖI ${r.id}: ${r.error}`);
  return L.join("\n");
}

async function main() {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith("--"));
  const opt = (k: string) => (args.includes(k) ? args[args.indexOf(k) + 1] : undefined);
  const out = opt("--out");
  if (!file || !out) throw new Error("Cách chạy: eval-grade.ts bai.json --out <thư mục> [--limit N]");
  if (!process.env.GEMINI_API_KEY) throw new Error("Chưa có GEMINI_API_KEY (chạy với --env-file=.env).");
  const base = path.dirname(path.resolve(file));
  const abs = (s?: string | null) => (s && !/^https?:\/\//.test(s) ? path.resolve(base, s) : s);
  const items = (JSON.parse(fs.readFileSync(file, "utf8")) as Item[]).map((it) => ({ ...it, images: it.images.map((s) => abs(s)!), dePdf: abs(it.dePdf), loiGiaiPdf: abs(it.loiGiaiPdf) }));
  fs.mkdirSync(out, { recursive: true });
  const jsonl = path.join(out, "results.jsonl");
  const results: Result[] = fs.existsSync(jsonl) ? fs.readFileSync(jsonl, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
  const doneIds = new Set(results.filter((r) => r.ai).map((r) => r.id));
  const todo = items.filter((it) => !doneIds.has(it.id)).slice(0, Number(opt("--limit") || Infinity));
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY, httpOptions: { timeout: 180_000 } });
  for (const [i, it] of todo.entries()) {
    const r = await gradeOne(ai, it);
    const keep = results.filter((x) => x.id !== r.id);
    keep.push(r);
    results.splice(0, results.length, ...keep);
    fs.writeFileSync(jsonl, results.map((x) => JSON.stringify(x)).join("\n") + "\n");
    console.log(`${i + 1}/${todo.length} ${it.id} thầy=${it.teacher} AI=${r.ai?.verdict ?? "LỖI"} ${r.ai ? `(${r.ai.confidence})` : r.error} ${r.images} ảnh ${r.tokens ?? 0} token ${r.ms} ms`);
  }
  fs.writeFileSync(path.join(out, "report.md"), report(results));
  console.log(`\nBáo cáo: ${path.join(out, "report.md")}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
