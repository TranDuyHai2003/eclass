/**
 * Lập mục lục (phân đoạn) video bài giảng / chữa BTVN TỰ ĐỘNG bằng Gemini, cho Trợ lý AI định vị video
 * (docs/ai-reviews/ai-tim-bai/PLAN.md mục 8.2; cách làm tay: docs/api/huong-dan-ai-cat-doan-video.md).
 *
 * Cách C (thử 11–12/12/2026): phụ đề tự động (mốc giờ, lời thầy) + khung hình mỗi 45 s (nhãn câu / số trang PDF đang chiếu)
 * + PDF đề (chép đề). Kết quả là BẢN NHÁP: thầy duyệt bảng review.md rồi mới gửi lên web.
 *
 *   1) Lập mục lục (không ghi gì lên web):
 *      node --env-file=.env scripts/segment-video.mjs run <bai.json> <thư mục kết quả> [--only <lessonId>] [--source LECTURE|HOMEWORK]
 *      bai.json: [{ "id": "<lessonId>", "title": "BÀI 7.3 …", "videoUrl": "https://youtu.be/…", "homeworkVideoUrl": "…",
 *                   "pdfUrl": "<PDF đề / tài liệu>", "sections": [23, 12, 13] }]   // số câu từng phần của đề BTVN online (để nối câu)
 *      Kết quả mỗi bài: <thư mục>/<lessonId>/{LECTURE,HOMEWORK}.json (thân PUT …/segments), map.json (thân PUT …/test-video-map),
 *      review.md (bảng duyệt), work/ (phụ đề, khung hình, kết quả thô — có thể xoá).
 *   2) Gửi lên web SAU KHI thầy duyệt (thay toàn bộ đoạn của video đó):
 *      TDK_API_KEY=tdk_… node scripts/segment-video.mjs send <thư mục kết quả>/<lessonId> [--base https://teacherduc.me]
 *
 * Cần: GEMINI_API_KEY (+ GEMINI_SEGMENT_MODEL, mặc định gemini-3.5-flash-lite), yt-dlp bản mới (YTDLP=…, dùng node làm JS runtime),
 * ffmpeg (FFMPEG=…), pdftotext (tuỳ chọn: đối chiếu đề với PDF). Khung chat livestream bên phải bị cắt trước khi gửi ảnh cho AI
 * (CROP_RIGHT=0.115 phần bề ngang) — không gửi tên học sinh trong chat.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const require = createRequire(import.meta.url);
const run = promisify(execFile);
const YTDLP = process.env.YTDLP || "yt-dlp";
const FFMPEG = process.env.FFMPEG || "ffmpeg";
const MODEL = process.env.GEMINI_SEGMENT_MODEL || "gemini-3.5-flash-lite";
/** Model chính bận (503) / lỗi mạng liên tiếp → chuyển sang model này cho lần gọi đó */
const FALLBACK = process.env.GEMINI_SEGMENT_FALLBACK || "gemini-3.1-flash-lite";
const EVERY = Number(process.env.FRAME_EVERY || 45);
const CROP_RIGHT = Number(process.env.CROP_RIGHT ?? 0.115);
const usage = { calls: 0, in: 0, out: 0, ms: 0 };

/* ---------------- tiện ích ---------------- */
export const fmt = (s) => {
  s = Math.max(0, Math.round(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return (h ? `${h}:${String(m).padStart(2, "0")}` : `${m}`) + `:${String(x).padStart(2, "0")}`;
};
export const youtubeId = (url) => {
  const m = String(url || "").match(/(?:youtu\.be\/|[?&]v=|\/embed\/|\/live\/|\/shorts\/)([\w-]{11})/);
  return m ? m[1] : null;
};
const log = (...a) => console.log(...a);
const hashOf = (v) => require("node:crypto").createHash("sha1").update(JSON.stringify(v)).digest("hex").slice(0, 8);

/** json3 phụ đề YouTube → dòng "[giây]s lời thầy", gộp ~10 s (mốc giây: mốc phút:giây làm AI bịa mốc vượt độ dài video) */
export function json3ToTranscript(j) {
  const lines = [];
  let cur = null;
  for (const ev of j.events || []) {
    if (!ev.segs) continue;
    const t = ev.segs.map((s) => s.utf8).join("").replace(/\n/g, " ").trim();
    if (!t) continue;
    if (!cur || ev.tStartMs - cur.start > 10000) {
      if (cur) lines.push(cur);
      cur = { start: ev.tStartMs, text: t };
    } else cur.text += ` ${t}`;
  }
  if (cur) lines.push(cur);
  return lines.map((l) => `[${Math.floor(l.start / 1000)}s] ${l.text.replace(/\s+/g, " ")}`).join("\n");
}

/** LaTeX nằm ngoài $…$ (web hiện chữ thô) hoặc số $ lẻ */
export function latexProblems(s) {
  if (!s) return [];
  const out = [];
  if ((s.match(/(?<!\\)\$/g) || []).length % 2) out.push("số dấu $ lẻ");
  const outside = s.replace(/\$[^$]*\$/g, " ");
  const m = outside.match(/\\(?:d?frac|sqrt|int|circ|pi|le|ge|ne|cdot|times|widehat|overrightarrow|vec|alpha|beta|Delta|infty|lim|sum|left|right|mathbb|text)\b|\^\{?[\w\\]|_\{?\w/);
  if (m) out.push(`LaTeX ngoài $…$: "${outside.slice(Math.max(0, m.index - 12), m.index + 14).trim()}"`);
  return out;
}

/** Sửa tại chỗ: \n chữ thô → xuống dòng, gộp khoảng trắng */
/** Bản sao restoreLatexEscapes (lib/ai/gemini.ts): "\text" viết một gạch chéo trong JSON → tab + "ext" … → trả lại lệnh LaTeX */
export const restoreLatex = (s) => (s || "").replace(/\t(?=[a-zA-Z])/g, "\\t").replace(/\f(?=[a-zA-Z])/g, "\\f").replace(/\x08(?=[a-zA-Z])/g, "\\b")
  .replace(/\r(?=[a-zA-Z])/g, "\\r").replace(/\n(?=(?:eq|abla|ot|eg)(?![a-zA-Z]))/g, "\\n");
const tidy = (s) => restoreLatex(s).replace(/\\n(?![a-z])/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();

/** Chuẩn hoá danh sách đoạn: sắp theo thời gian, bỏ đoạn hỏng, cắt chồng lấn, kẹp trong độ dài video */
export const MIN_SEC = 75;
/**
 * keepShort(x) = true: giữ đoạn ngắn 30–75 s khi khung hình xác nhận đúng câu đó (bài 7.3 thầy giảng nhanh TDHT 1–3, mỗi câu
 * 35–55 s; bài 7.1 chữa nhanh các câu trắc nghiệm 37–70 s). Không xác nhận được thì bỏ: hay là câu thầy chỉ nhắc rồi bỏ qua.
 */
export function normalizeSegments(segs, dur, keepShort = () => false) {
  const notes = [];
  const s = segs
    .map((x) => ({ ...x, startSec: Math.max(0, Math.round(x.startSec)), endSec: Math.min(dur, Math.round(x.endSec)) }))
    .filter((x) => {
      // < 75 s: thường là thầy lướt qua / bỏ câu đó (khung hình 45 s một lần nên đoạn ngắn hay là nhiễu)
      const len = x.endSec - x.startSec;
      if (len >= 30 && len < MIN_SEC && keepShort(x)) return true;
      if (len < MIN_SEC) { notes.push(`đã bỏ "${x.title}" (${fmt(x.startSec)}–${fmt(x.endSec)}): ngắn hơn ${MIN_SEC} s — thường là thầy lướt qua; nếu đúng là một câu chữa thì thầy thêm lại`); return false; }
      return true;
    })
    .sort((a, b) => a.startSec - b.startSec);
  for (let i = 1; i < s.length; i++) if (s[i].startSec < s[i - 1].endSec) s[i - 1].endSec = s[i].startSec;
  return { segments: s, notes };
}

/* ---------------- Gemini ---------------- */
let ai, Type;
function gemini() {
  if (!ai) {
    const g = require("@google/genai");
    if (!process.env.GEMINI_API_KEY) throw new Error("Thiếu GEMINI_API_KEY");
    ai = new g.GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    Type = g.Type;
  }
  return ai;
}
const transient = (e) => [429, 500, 502, 503, 504].includes(e?.status) || e instanceof SyntaxError || (!e?.status && /fetch failed|ECONNRESET|ETIMEDOUT|socket|network/i.test(String(e?.message)));
let primaryBusyUntil = 0; // model chính vừa quá tải → 5 phút sau gọi thẳng model dự phòng (đỡ chờ 2 lần mỗi lô)
/**
 * critical = bước quyết định chất lượng (chia đoạn, chép đề): KHÔNG dùng model dự phòng (12/12: 3.1-flash-lite chia đoạn
 * bài 7.3 sai hẳn — đặt tên "VD4–VD13", gán BTVN vào khối trên lớp), chờ lâu hơn; hết lượt thì báo lỗi để chạy lại sau.
 */
async function gen(req, label, { critical = false } = {}) {
  const maxTry = critical ? 10 : 6;
  for (let i = 0; ; i++) {
    const t0 = Date.now();
    const useFallback = !critical && FALLBACK && FALLBACK !== "none" && (i >= 2 || Date.now() < primaryBusyUntil);
    const model = useFallback ? FALLBACK : MODEL;
    try {
      const r = await gemini().models.generateContent({ model, ...req });
      if (model !== MODEL) usage.fallback = (usage.fallback || 0) + 1;
      usage.lastModel = model;
      usage.calls++;
      usage.ms += Date.now() - t0;
      usage.in += r.usageMetadata?.promptTokenCount || 0;
      usage.out += (r.usageMetadata?.candidatesTokenCount || 0) + (r.usageMetadata?.thoughtsTokenCount || 0);
      if (!r.text) {
        const why = r.candidates?.[0]?.finishReason || r.promptFeedback?.blockReason || "?";
        // RECITATION = Gemini không chép nguyên văn đoạn trùng văn bản có sẵn trên mạng (đề Toán phổ biến) → thử lại vô ích
        if (["RECITATION", "SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST"].includes(why) || r.promptFeedback?.blockReason) throw Object.assign(new Error(`AI từ chối (${why})`), { refused: true });
        throw new SyntaxError(`trả rỗng (${why})`);
      }
      return JSON.parse(r.text);
    } catch (e) {
      if (model === MODEL && transient(e)) primaryBusyUntil = Date.now() + 5 * 60e3;
      if (i < maxTry && transient(e)) {
        const wait = critical ? Math.min(90, 15 * (i + 1)) : 10 * (i + 1);
        log(`    ${label} (${model}): ${e?.status || (e instanceof SyntaxError ? `JSON hỏng: ${String(e.message).slice(0, 60)}` : "lỗi mạng")}, thử lại sau ${wait} s${!critical && i + 1 >= 2 && FALLBACK !== "none" ? ` bằng ${FALLBACK}` : ""}`);
        await new Promise((r) => setTimeout(r, wait * 1000));
        continue;
      }
      throw e;
    }
  }
}
const S = () => (gemini(), {
  str: { type: Type.STRING },
  int: { type: Type.INTEGER },
  obj: (properties) => ({ type: Type.OBJECT, properties, required: Object.keys(properties) }),
  arr: (items) => ({ type: Type.ARRAY, items }),
  en: (e) => ({ type: Type.STRING, enum: e }),
});

/* ---------------- B1: tải phụ đề, PDF, khung hình ---------------- */
async function prepareVideo(work, vid) {
  fs.mkdirSync(work, { recursive: true });
  const url = `https://youtu.be/${vid}`;
  const base = ["--js-runtimes", "node", "--no-warnings"];
  const metaFile = path.join(work, `${vid}.meta.json`);
  if (!fs.existsSync(metaFile)) {
    const { stdout } = await run(YTDLP, [...base, "--skip-download", "--print", "%(duration)s", url], { timeout: 120000 });
    await run(YTDLP, [...base, "--skip-download", "--write-auto-subs", "--sub-langs", "vi", "--sub-format", "json3", "-o", path.join(work, "%(id)s.%(ext)s"), url], { timeout: 180000 });
    const { stdout: su } = await run(YTDLP, [...base, "-f", "bv*[height<=720][vcodec^=avc1]/bv*[height<=720]", "-g", url], { timeout: 120000 });
    fs.writeFileSync(metaFile, JSON.stringify({ duration: Number(stdout.trim()), stream: su.trim().split("\n")[0], at: Date.now() }));
  }
  const meta = JSON.parse(fs.readFileSync(metaFile, "utf8"));
  if (Date.now() - meta.at > 4 * 3600e3) { fs.rmSync(metaFile); return prepareVideo(work, vid); } // link stream hết hạn sau vài giờ
  const sub = path.join(work, `${vid}.vi.json3`);
  if (!fs.existsSync(sub)) throw new Error(`Video ${vid} không có phụ đề tự động tiếng Việt`);
  return { ...meta, transcript: json3ToTranscript(JSON.parse(fs.readFileSync(sub, "utf8"))) };
}

async function grabFrames(work, vid, meta) {
  const dir = path.join(work, `frames-${vid}`);
  fs.mkdirSync(dir, { recursive: true });
  const times = [];
  for (let t = 15; t < meta.duration; t += EVERY) times.push(t);
  const todo = times.filter((t) => !fs.existsSync(path.join(dir, `${t}.jpg`)));
  let k = 0;
  const crop = CROP_RIGHT > 0 ? ["-vf", `crop=iw*${(1 - CROP_RIGHT).toFixed(3)}:ih:0:0`] : [];
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (k < todo.length) {
      const t = todo[k++];
      for (let i = 0; i < 2; i++) {
        try {
          await run(FFMPEG, ["-loglevel", "error", "-y", "-ss", String(t), "-i", meta.stream, "-frames:v", "1", ...crop, "-q:v", "4", path.join(dir, `${t}.jpg`)], { timeout: 90000 });
          break;
        } catch (e) { if (i) log(`    khung ${t}s lỗi: ${String(e.message).slice(0, 80)}`); }
      }
    }
  }));
  return times.filter((t) => fs.existsSync(path.join(dir, `${t}.jpg`))).map((t) => ({ t, file: path.join(dir, `${t}.jpg`) }));
}

/* ---------------- B2: đọc nhãn câu trên khung hình ---------------- */
async function frameTimeline(work, vid, frames) {
  const out = path.join(work, `timeline-${vid}.json`);
  if (fs.existsSync(out)) return JSON.parse(fs.readFileSync(out, "utf8"));
  const sharp = require("sharp");
  const s = S();
  const schema = s.obj({ frames: s.arr(s.obj({ t: s.int, label: s.str, page: s.str, view: s.en(["đề", "lời giải/bảng", "lý thuyết", "khác"]) })) });
  const all = [];
  for (let i = 0; i < frames.length; i += 12) {
    const parts = [];
    for (const f of frames.slice(i, i + 12)) {
      const buf = await sharp(f.file).resize({ width: 960, withoutEnlargement: true }).jpeg({ quality: 70 }).toBuffer();
      parts.push({ text: `Khung hình t=${f.t}` }, { inlineData: { mimeType: "image/jpeg", data: buf.toString("base64") } });
    }
    parts.push({ text: "Mỗi khung hình là màn hình thầy giáo chiếu tài liệu Toán hoặc viết bảng. Với TỪNG khung hình đọc: label = nhãn câu đang hiện rõ nhất (vd 'TDHT 6', 'Ví dụ 3', 'Câu 12'; nhiều nhãn thì lấy câu thầy đang viết/khoanh; '' nếu không có); page = số trang dạng 'a/b' ở thanh tiêu đề cửa sổ ('' nếu không thấy); view = đề / lời giải/bảng / lý thuyết / khác. Trả JSON frames đúng thứ tự t." });
    const r = await gen({ contents: [{ role: "user", parts }], config: { responseMimeType: "application/json", responseSchema: schema, temperature: 0, thinkingConfig: { thinkingLevel: "MINIMAL" } } }, "đọc khung hình");
    all.push(...r.frames);
  }
  fs.writeFileSync(out, JSON.stringify(all));
  return all;
}

/* ---------------- B3: chia đoạn ---------------- */
function segPrompt(lesson, source, meta, timeline, blockDesc, pdfPages) {
  const kind = source === "HOMEWORK"
    ? `video CHỮA BÀI TẬP VỀ NHÀ: thầy chữa lần lượt các câu bài tập về nhà. title dạng "Chữa câu n: <dạng bài cụ thể>" (n = số câu như thầy gọi / như trong PDF; đề nhiều phần thì "Chữa phần 2 câu 5: …").`
    : `video BÀI GIẢNG trên lớp: thầy giảng lý thuyết và các ví dụ. title dạng "VDn: <dạng bài cụ thể>" (n = số ví dụ NHƯ NHÃN TRÊN MÀN HÌNH, vd màn hình "Ví dụ 4" → "VD4", kể cả khi câu đó trùng một câu số khác trong PDF) hoặc "Lý thuyết: <nội dung>". block/num là vị trí trong PDF, độc lập với số trong title. Ví dụ thầy giảng có thể KHÔNG có trong PDF (PDF có khi chỉ là đề BTVN).`;
  const tl = timeline.length
    ? `${(() => {
      const runs = labelRuns(timeline, EVERY);
      return runs.length ? `Các quãng màn hình hiện cùng một nhãn câu (tính sẵn từ khung hình — GỢI Ý MẠNH cho ranh giới đoạn; một câu thường bắt đầu gần lúc nhãn của nó xuất hiện lần đầu):\n${runs.map((r) => `${r.first}s–${r.end}s: ${r.label} (${r.frames} khung${r.pages.length ? `, trang ${r.pages.slice(0, 3).join(", ")}` : ""})`).join("\n")}\n\n` : "";
    })()}Nhãn đọc tự động từ khung hình màn hình mỗi ${EVERY} giây ("trang a/b" = trang PDF đang chiếu; nhãn có thể sai lẻ tẻ; thầy có lúc kéo lên xem lại câu cũ vài giây). Dùng để biết câu nào đang giảng và ranh giới đoạn, kết hợp với lời thầy:\n${timeline.map((x) => `${x.t}s: ${x.label || "-"} | trang ${x.page || "?"} | ${x.view}`).join("\n")}\n`
    : "";
  return `Bạn lập mục lục cho một video Toán THPT của thầy giáo, từ phụ đề tự động tiếng Việt (mốc [giây]s tính từ đầu video), nhãn câu đọc từ khung hình, và PDF tài liệu của bài.
Bài học: ${lesson.title}. Đây là ${kind} Video dài ${meta.duration} giây.
PDF đánh số câu thành nhiều KHỐI, mỗi lần số câu bắt đầu lại từ 1 là một khối mới (vd khối 1 = ví dụ trên lớp TDHT 1–15, khối 2 = mục "BÀI TẬP VỀ NHÀ" TDHT 1–14; hoặc khối 1/2/3 = Phần 1 trắc nghiệm / Phần 2 đúng sai / Phần 3 trả lời ngắn). Cùng số "TDHT 13" ở hai khối là hai câu KHÁC nhau.${blockDesc ? `\nCác khối của PDF này (đọc tự động): ${blockDesc}.` : ""}${pdfPages ? `\nPDF có ${pdfPages} trang. Thầy có thể chiếu bản tài liệu ĐẦY ĐỦ hơn (thêm phần ví dụ trên lớp, số trang khác) hoặc một tài liệu KHÁC: chỉ gán block/num khi đề thầy giảng KHỚP đề trong PDF; ví dụ trùng số mà khác đề thì block 0, num 0.` : ""}

Chia video thành các đoạn: mỗi đoạn là MỘT ví dụ, MỘT câu chữa hoặc MỘT phần lý thuyết.
- startSec = lúc thầy bắt đầu đọc/viết đề HOẶC bắt đầu nhắc lại kiến thức dùng riêng cho câu đó (lùi 3–5 giây); endSec = lúc giải xong. Không chồng nhau, theo thứ tự thời gian, số nguyên giây, endSec ≤ ${meta.duration}.
- Thường 2–15 phút. Hai câu khác nhau là hai đoạn. Một câu dài hơn 25 phút: tách thành "(phần 1)", "(phần 2)" theo các ý / bước lớn nếu nghe rõ chỗ chuyển.
- Bỏ qua: chào hỏi, điểm danh, chờ chép bài, nghỉ giữa giờ, chuyện ngoài lề. KHÔNG tạo đoạn cho câu thầy chỉ nhắc tên rồi bỏ qua ("câu 5 tự làm", "câu này trên lớp chữa rồi").
- Thầy chữa thêm bài KHÔNG có trong PDF (bài cũ, đề kiểm tra…) mà vẫn là kiến thức Toán: VẪN tạo đoạn, block 0, note "Bài ngoài PDF".
- block, num: câu này là câu số num của khối thứ block trong PDF (đếm khối theo thứ tự xuất hiện, từ 1). Không có trong PDF (ví dụ thầy tự cho, lý thuyết, bài ngoài) thì block 0, num 0.
- exampleGuess: đề đoán từ lời thầy (chỉ để đối chiếu; đề thật sẽ được chép lại từ PDF ở bước sau).
- summary: 1–3 câu các bước giải chính và công thức then chốt, KHÔNG nêu đáp số. tags: 3–8 từ khoá học sinh hay gõ, có dấu (tên dạng bài, vật thể, khái niệm). difficulty: dễ/vừa/khó.
- confidence "cao" chỉ khi chắc về câu và mốc thời gian. note: điều thầy cần kiểm ('' nếu không có).
Mọi công thức (kể cả trong summary) nằm trong $…$. Không Markdown.
${tl}
Phụ đề:
${meta.transcript}`;
}

async function segmentVideo(work, lesson, source, vid, meta, timeline, pdf, blockDesc, pdfPages) {
  const out = path.join(work, `raw2-${vid}.json`);
  if (fs.existsSync(out)) return JSON.parse(fs.readFileSync(out, "utf8"));
  const s = S();
  const schema = s.obj({ segments: s.arr(s.obj({
    startSec: s.int, endSec: s.int, title: s.str, block: s.int, num: s.int,
    exampleGuess: s.str, summary: s.str, tags: s.arr(s.str), difficulty: s.en(["dễ", "vừa", "khó"]), confidence: s.en(["cao", "thấp"]), note: s.str,
  })) });
  const parts = [];
  if (pdf) parts.push({ inlineData: { mimeType: "application/pdf", data: pdf.toString("base64") } });
  parts.push({ text: segPrompt(lesson, source, meta, timeline, blockDesc, pdfPages) });
  const r = await gen({ contents: [{ role: "user", parts }], config: { responseMimeType: "application/json", responseSchema: schema, temperature: 0.2, thinkingConfig: { thinkingLevel: "MEDIUM" }, maxOutputTokens: 32768 } }, "chia đoạn", { critical: true });
  r._model = usage.lastModel;
  fs.writeFileSync(out, JSON.stringify(r, null, 1));
  return r;
}

/* ---------------- B4: chép đề từ PDF (bước riêng — tránh nhầm phần trên lớp / BTVN) ---------------- */
async function copyProblems(work, vid, segs, pdf) {
  const out = path.join(work, `problems2-${vid}.json`);
  if (fs.existsSync(out)) return JSON.parse(fs.readFileSync(out, "utf8"));
  const refs = segs.map((x, i) => ({ i, block: x.block, num: x.num, title: x.title, guess: x.exampleGuess })).filter((x) => pdf && x.block > 0 && x.num > 0);
  if (!refs.length) return [];
  const by = await bySplitting(refs, refs.length, (xs) => copyProblemsBatch(xs, pdf), "chép đề");
  const res = Object.values(by);
  fs.writeFileSync(out, JSON.stringify(res, null, 1));
  return res;
}
async function copyProblemsBatch(refs, pdf) {
  const s = S();
  const schema = s.obj({ problems: s.arr(s.obj({ i: s.int, found: { type: Type.BOOLEAN }, latex: s.str })) });
  const list = refs.map((x) => `- i=${x.i}: câu số ${x.num} của KHỐI thứ ${x.block} (đoạn video "${x.title}"; lời thầy gợi ý: ${x.guess.slice(0, 200)})`).join("\n");
  const prompt = `Chép NGUYÊN VĂN đề các câu sau từ PDF đính kèm (đề bài, KHÔNG chép lời giải / đáp án / hình vẽ). PDF đánh số câu thành nhiều KHỐI: mỗi lần số câu bắt đầu lại từ 1 là một khối mới (đếm từ 1 theo thứ tự trong PDF) — chép đúng khối.
Nếu đề trong PDF không khớp nội dung "lời thầy gợi ý" (thầy đang giảng câu khác) thì found=false.
Quy ước: MỌI công thức, biến, số có đơn vị toán, ký hiệu nằm trong $…$ (ví dụ "$a\\sqrt{b}$", "$P = a^2 + b^2$", "$30^\\circ$", "$(H)$", "$Ox$"); phân số \\dfrac, căn \\sqrt; trắc nghiệm chép cả 4 phương án mỗi phương án một dòng; câu đúng/sai chép các ý a) b) c) d). Không Markdown, không nhãn "TDHT n."/"Câu n:" ở đầu.
${list}`;
  const r = await gen({ contents: [{ role: "user", parts: [{ inlineData: { mimeType: "application/pdf", data: pdf.toString("base64") } }, { text: prompt }] }], config: { responseMimeType: "application/json", responseSchema: schema, temperature: 0, thinkingConfig: { thinkingLevel: "LOW" }, maxOutputTokens: 32768 } }, "chép đề", { critical: true });
  return Object.fromEntries(r.problems.map((p) => [p.i, p]));
}

/** Gọi fn theo lô; lô bị AI từ chối (RECITATION…) thì chia đôi đến từng phần tử, phần tử vẫn bị từ chối thì bỏ (để trống) */
async function bySplitting(items, size, fn, label) {
  const out = {};
  const part = async (xs) => {
    try { return await fn(xs); }
    catch (e) {
      if (!e?.refused) throw e;
      if (xs.length === 1) { log(`    ${label}: ${e.message} ở đoạn i=${xs[0].i} → để trống cho thầy điền`); return {}; }
      const h = Math.ceil(xs.length / 2);
      return { ...(await part(xs.slice(0, h))), ...(await part(xs.slice(h))) };
    }
  };
  for (let k = 0; k < items.length; k += size) Object.assign(out, await part(items.slice(k, k + size)));
  return out;
}

/** Sửa $…$ cho các trường còn lỗi (1 lần gọi, không gửi PDF) */
async function repairLatex(items) {
  if (!items.length) return {};
  const s = S();
  const schema = s.obj({ fixed: s.arr(s.obj({ k: s.str, text: s.str })) });
  const prompt = `Các đoạn văn Toán sau có công thức chưa bọc trong $…$. Viết lại Y NGUYÊN nội dung, chỉ thêm cặp $…$ quanh MỌI công thức / biến / ký hiệu LaTeX (\\dfrac, \\sqrt, ^, _, \\circ…) và sửa dấu $ thừa/thiếu. Không đổi chữ, không thêm bớt ý.\n${items.map((x) => `k=${x.k}:\n${x.text}`).join("\n\n")}`;
  const r = await gen({ contents: [{ role: "user", parts: [{ text: prompt }] }], config: { responseMimeType: "application/json", responseSchema: schema, temperature: 0, thinkingConfig: { thinkingLevel: "MINIMAL" } } }, "sửa $");
  return Object.fromEntries(r.fixed.map((x) => [x.k, x.text]));
}

/** Đối chiếu đề đã chép với chữ PDF (pdftotext): tìm câu cùng số trong đúng phần, so tỉ lệ từ trùng */
/** Chữ PDF → các khối đánh số (số câu quay về 1 = khối mới): blocks[k-1] = { max, btvnHeader, heads: { n: đầu đề } } */
export function pdfBlocks(pdfText) {
  const lines = pdfText.split("\n");
  const blocks = [];
  let cur = null, prev = 0, sawBtvn = false;
  lines.forEach((l, i) => {
    if (/BÀI TẬP VỀ NHÀ/i.test(l)) sawBtvn = true;
    const m = l.match(/^\s*(?:TDHT|Ví dụ|VD|Câu|Bài)\s*(\d+)\s*[.:)]\s*(.*)/i);
    if (!m) return;
    const n = Number(m[1]);
    // khối mới chỉ khi đếm lại từ 1 (tiêu đề "BÀI 7.3" hay số lẻ trước câu 1 không thành khối)
    if (n === 1 && (!cur || prev >= 1)) { cur = { max: 0, btvnHeader: sawBtvn, heads: {} }; blocks.push(cur); }
    if (!cur) return;
    prev = n;
    cur.max = Math.max(cur.max, n);
    if (!cur.heads[n]) cur.heads[n] = [m[2], ...lines.slice(i + 1, i + 4)].join(" ");
  });
  return blocks;
}

/**
 * Câu online của đề BTVN ứng với (khối, câu) trong PDF: các khối BTVN là các khối CUỐI PDF, mỗi khối ứng một phần của đề
 * online theo thứ tự (sections = số câu từng phần). Trả null nếu không khớp.
 */
export function onlineQuestion(blocks, sections, block, num) {
  if (!sections?.length || !blocks.length || block < 1 || num < 1) return null;
  const first = blocks.length - sections.length; // chỉ số (0) khối ứng phần 1
  const k = block - 1 - first;
  if (first < 0 || k < 0 || k >= sections.length || num > sections[k]) return null;
  return sections.slice(0, k).reduce((a, b) => a + b, 0) + num;
}
/**
 * AI hay nhầm KHỐI (bài 7.3: video chữa BTVN gán "câu 3" vào khối ví dụ trên lớp) → so lời thầy / đề đoán với đầu đề
 * cùng số ở mọi khối; khối khác khớp rõ hơn (≥ 0,5 và hơn ≥ 0,2) thì chuyển. Hoà / không khớp: video BTVN ưu tiên khối BTVN
 * (các khối cuối ứng đề online) khi chỉ có đúng một khối như vậy chứa số câu đó. Trả { block, why } hoặc null nếu giữ nguyên.
 */
export function fixBlock(blocks, seg, { homework = false, sections = [] } = {}) {
  if (!(seg.block > 0) || !(seg.num > 0) || !blocks.length) return null;
  const text = `${seg.exampleGuess || ""} ${seg.title || ""}`;
  const score = (b) => (blocks[b - 1]?.heads[seg.num] ? overlap(blocks[b - 1].heads[seg.num], text) : -1);
  const cur = score(seg.block);
  let best = seg.block, bestScore = cur;
  for (let b = 1; b <= blocks.length; b++) if (b !== seg.block && score(b) > bestScore) { best = b; bestScore = score(b); }
  if (best !== seg.block && bestScore >= 0.5 && bestScore - Math.max(cur, 0) >= 0.2) return { block: best, why: `đề khớp khối ${best} hơn khối ${seg.block}` };
  if (homework && sections.length) {
    const first = blocks.length - sections.length + 1;
    if (first >= 1 && seg.block < first) {
      const cand = [];
      for (let b = first; b <= blocks.length; b++) if (blocks[b - 1].heads[seg.num]) cand.push(b);
      if (cand.length === 1 && score(cand[0]) >= Math.max(cur, 0)) return { block: cand[0], why: `video chữa BTVN → khối BTVN ${cand[0]} thay vì khối ${seg.block}` };
    }
  }
  return null;
}

/**
 * Chọn đề cho một đoạn: đề chép từ PDF (sạch hơn) nếu khớp đề đọc trên màn hình (≥ 40 % từ đầu đề màn hình có trong đề PDF)
 * hoặc màn hình không đọc được; khác hẳn thì lấy đề màn hình.
 */
export function pickProblem(pdfLatex, screenLatex) {
  // bỏ ghi chú trong ngoặc vuông của thầy ("[HAY] [Cần tự gắn trục tìm hàm - demo cho buổi sau]") trước khi so — chúng chiếm hết từ đầu đề
  const core = (t) => t.replace(/\[[^\]]{0,80}\]/g, " ");
  if (pdfLatex && (!screenLatex || overlap(core(pdfLatex), core(screenLatex)) >= 0.4)) return { latex: pdfLatex, from: "pdf" };
  if (screenLatex) return { latex: screenLatex, from: "screen" };
  return { latex: "", from: "none" };
}

/** Bỏ nhãn đầu đề ("Ví dụ 2:", "TDHT 5.", "Câu 3:") — AI đọc màn hình hay chép kèm dù đã dặn */
export const stripLabel = (s) => s.replace(/^\s*(?:TDHT|Ví dụ|VD|Câu|Bài)\s*\d+\s*(?:\[[^\]]{0,80}\]\s*)*[.:)]\s*/i, "");

/**
 * Đề đã chép từ PDF khớp đầu đề cùng số ở KHỐI KHÁC rõ hơn (≥ 0,5, khối đang gán < 0,5) → trả khối đó (bài 6.1: AI gán
 * "câu 18 (Sở Đà Nẵng)" vào khối 1 nhưng bản chép đúng là câu 18 phần 3). null = giữ.
 */
export function blockByLatex(blocks, block, num, latex) {
  if (!latex || !(num > 0)) return null;
  const sc = (b) => (blocks[b - 1]?.heads[num] ? overlap(latex, blocks[b - 1].heads[num]) : -1);
  if (sc(block) >= 0.5) return null;
  let best = null;
  for (let b = 1; b <= blocks.length; b++) if (b !== block && sc(b) >= 0.5 && (best === null || sc(b) > sc(best))) best = b;
  return best;
}

/** Số câu trong nhãn khung hình ("TDHT 5", "Ví dụ 5", "Câu 5") — null nếu không có */
export function labelNum(label) {
  const m = String(label || "").match(/(?:TDHT|Ví dụ|VD|Câu|Bài)\s*(\d+)\b/i);
  return m ? Number(m[1]) : null;
}

/**
 * Gộp dòng thời gian khung hình thành các quãng cùng nhãn câu (khung trống / lý thuyết không cắt quãng; một khung lẻ quay về
 * câu đã gặp — thầy kéo lên xem lại câu cũ — bỏ qua). Đưa AI làm gợi ý ranh giới đoạn rõ hơn 200+ dòng rời.
 */
export function labelRuns(timeline, every = 45) {
  const pts = timeline.map((f) => ({ t: f.t, n: labelNum(f.label), label: String(f.label || "").trim(), page: f.page || "" })).filter((x) => x.n !== null);
  const clean = [];
  const seen = new Set();
  pts.forEach((x, i) => {
    const prev = clean[clean.length - 1];
    // khung lẻ quay về câu ĐÃ gặp (thầy kéo lên xem lại) → bỏ; câu mới gặp lần đầu thì luôn giữ
    const glance = seen.has(x.n) && prev && prev.n !== x.n && pts[i + 1]?.n !== x.n;
    if (!glance) clean.push(x);
    seen.add(x.n);
  });
  const runs = [];
  for (const x of clean) {
    const r = runs[runs.length - 1];
    if (r && r.n === x.n) { r.last = x.t; r.frames++; if (x.page && !r.pages.includes(x.page)) r.pages.push(x.page); }
    else runs.push({ n: x.n, label: x.label, first: x.t, last: x.t, frames: 1, pages: x.page ? [x.page] : [] });
  }
  return runs.map((r) => ({ ...r, end: r.last + every }));
}

/**
 * Câu hiện trên màn hình (khung "đề") mà KHÔNG đoạn nào ghi số đó → có thể AI gộp mất một câu (bài 7.3: "VD13" nuốt TDHT 14).
 * Trả [{ seg, t, num }] — lần đầu mỗi số, chỉ khi nằm trong một đoạn.
 */
export function missingLabels(timeline, segs) {
  const have = new Set(segs.flatMap((x) => [x.num, labelNum(x.title)]).filter((n) => n > 0));
  const out = [];
  const seen = new Set();
  for (const f of timeline) {
    if (f.view !== "đề") continue;
    const num = labelNum(f.label);
    if (num === null) continue;
    if (have.has(num) || seen.has(num)) continue;
    const seg = segs.findIndex((x) => f.t >= x.startSec && f.t < x.endSec);
    if (seg < 0) continue;
    seen.add(num);
    out.push({ seg, t: f.t, num });
  }
  return out;
}

/** Số câu khung hình hiện nhiều nhất trong đoạn (nhãn "TDHT 5", "Ví dụ 5", "Câu 5"…) — null nếu không đọc được */
export function frameNum(timeline, startSec, endSec) {
  const count = new Map();
  for (const f of timeline) {
    if (f.t < startSec || f.t >= endSec) continue;
    const n = labelNum(f.label);
    if (n !== null) count.set(n, (count.get(n) || 0) + 1);
  }
  let best = null, n = 0, total = 0;
  for (const [k, v] of count) { total += v; if (v > n) { best = k; n = v; } }
  return total >= 2 && n / total >= 0.6 ? best : null;
}

const words = (s) => s.normalize("NFC").toLowerCase().replace(/\$|\\[a-z]+|TDHT \d+/g, " ").replace(/[^\p{L}\p{N} ]/gu, " ").split(/\s+/).filter((w) => w.length > 1);
export function overlap(latex, ref) {
  const a = new Set(words(latex));
  const b = words(ref).slice(0, 14);
  return b.length ? b.filter((w) => a.has(w)).length / b.length : 0;
}

/* ---------------- chạy một video ---------------- */
async function processVideo(outDir, lesson, source, pdf, pdfText) {
  const vid = youtubeId(source === "LECTURE" ? lesson.videoUrl : lesson.homeworkVideoUrl);
  if (!vid) return null;
  const work = path.join(outDir, "work");
  const t0 = Date.now();
  const u0 = { ...usage };
  log(`  ${source} ${vid}: tải phụ đề…`);
  const meta = await prepareVideo(work, vid);
  log(`  ${source} ${vid}: ${fmt(meta.duration)}, ${meta.transcript.split("\n").length} dòng phụ đề; chụp khung hình mỗi ${EVERY}s…`);
  const frames = await grabFrames(work, vid, meta);
  const timeline = await frameTimeline(work, vid, frames);
  log(`  ${source} ${vid}: ${timeline.length} khung hình đã đọc; chia đoạn…`);
  const blocks = pdfText ? pdfBlocks(pdfText) : [];
  const blockDesc = blocks.map((b, k) => `khối ${k + 1}: câu 1–${b.max}${b.btvnHeader ? " (sau tiêu đề BÀI TẬP VỀ NHÀ)" : ""}`).join("; ");
  const pdfPages = pdfText ? (pdfText.match(/\f/g) || []).length : 0;
  const raw = await segmentVideo(work, lesson, source, vid, meta, timeline, pdf, blockDesc, pdfPages);
  // khung hình trong đoạn (±20 s vì 45 s mới chụp một khung) có nhãn đúng số câu (số trong tên hoặc số PDF) → đoạn ngắn vẫn là thật
  const confirmed = (x) => {
    const want = [x.num, labelNum(x.title.replace(/^Chữa\s+(?:phần\s+\d+\s+)?câu/i, "Câu"))].filter((n) => n > 0);
    return want.length > 0 && timeline.some((f) => f.t >= x.startSec - 20 && f.t <= x.endSec + 20 && want.includes(labelNum(f.label)));
  };
  const { segments: segs, notes } = normalizeSegments(raw.segments, meta.duration, confirmed);
  for (const x of segs) {
    const fb = fixBlock(blocks, x, { homework: source === "HOMEWORK", sections: lesson.sections });
    if (fb) {
      x.block = fb.block;
      x.note = [x.note, `đã đổi khối: ${fb.why}`].filter(Boolean).join("; ");
    }
    // video bài giảng: số "VDn" trong tên theo nhãn màn hình chiếm đa số (bài 7.1 AI tự đánh VD1–VD15 liên tục, màn hình là Ví dụ 1–21)
    const shown = source === "LECTURE" && /^VD\s*\d+/i.test(x.title) ? frameNum(timeline, x.startSec, x.endSec) : null;
    if (shown && shown !== labelNum(x.title)) x.title = x.title.replace(/^VD\s*\d+/i, `VD${shown}`);
    // so với số trong TÊN đoạn ("VD4", "Chữa câu 3") — số đó theo nhãn màn hình; không có thì so với số câu PDF
    const want = labelNum(x.title.replace(/^Chữa\s+(?:phần\s+\d+\s+)?câu/i, "Câu")) ?? (x.block > 0 ? x.num : null);
    const seen = want ? frameNum(timeline, x.startSec, x.endSec) : null;
    if (seen && seen !== want) x.note = [x.note, `khung hình phần lớn hiện câu ${seen} nhưng tên đoạn ghi ${want} — thầy kiểm`].filter(Boolean).join("; ");
  }
  for (const m of missingLabels(timeline, segs)) {
    const x = segs[m.seg];
    x.note = [x.note, `ở ${fmt(m.t)} màn hình hiện câu ${m.num} mà không đoạn nào ghi câu ${m.num} — có thể thiếu một đoạn, thầy kiểm`].filter(Boolean).join("; ");
  }
  const problems = await copyProblems(work, `${vid}-${hashOf(segs.map((x) => [x.block, x.num]))}`, segs, pdf);
  const byI = Object.fromEntries(problems.map((p) => [p.i, p]));
  const rows = segs.map((x, i) => {
    const p = byI[i];
    const warn = [...(x.note ? [x.note] : [])];
    let latex = "";
    if (p?.found && p.latex.trim()) {
      latex = tidy(p.latex);
      const moved = blockByLatex(blocks, x.block, x.num, latex);
      if (moved) {
        warn.push(`đã đổi khối ${x.block} → ${moved}: đề chép khớp câu ${x.num} của khối ${moved}`);
        x.block = moved;
      }
      const ref = blocks[x.block - 1]?.heads[x.num];
      if (ref && overlap(latex, ref) < 0.5) warn.push(`đề chép có thể KHÔNG khớp khối ${x.block} câu ${x.num} của PDF — thầy kiểm`);
    }
    if (x.confidence !== "cao") warn.push("AI không chắc");
    if (x.endSec - x.startSec > 25 * 60) warn.push(`dài ${Math.round((x.endSec - x.startSec) / 60)} phút`);
    return { ...x, exampleLatex: latex, summary: tidy(x.summary), warn };
  });
  // đọc đề trên màn hình cho MỌI đoạn (trừ lý thuyết) rồi đối chiếu với đề chép từ PDF: AI hay chép câu PDF trùng số
  // của tài liệu khác (bài 7.1: tài liệu giảng 37 trang "Ví dụ 4: bình gốm" ≠ PDF BTVN "TDHT 4"). Không dựa vào số trang:
  // bài 7.2 thầy chiếu bản đầy đủ 19–20 trang, PDF đề trên web chỉ 9 trang mà vẫn cùng câu.
  const fromFrames = await problemsFromFrames(work, vid, rows, frames, timeline);
  rows.forEach((x, i) => {
    const f = fromFrames[i];
    const screen = f?.found && f.latex.trim() ? stripLabel(tidy(f.latex)) : "";
    const pick = pickProblem(x.exampleLatex, screen);
    if (pick.from === "screen") {
      if (x.exampleLatex) {
        x.warn.push(`đề chép từ PDF (khối ${x.block} câu ${x.num}) KHÁC đề trên màn hình → dùng đề trên màn hình — thầy kiểm`);
        x.block = 0;
        x.num = 0;
      } else x.warn.push("đề đọc từ khung hình — thầy kiểm");
    }
    x.exampleLatex = pick.latex;
    if (!x.exampleLatex && !/^lý thuyết/i.test(x.title)) x.warn.push("chưa có đề — thầy điền");
  });
  // sửa $…$ một lượt
  const bad = [];
  rows.forEach((x, i) => {
    if (latexProblems(x.exampleLatex).length) bad.push({ k: `${i}.e`, text: x.exampleLatex });
    if (latexProblems(x.summary).length) bad.push({ k: `${i}.s`, text: x.summary });
  });
  const fixed = await repairLatex(bad);
  rows.forEach((x, i) => {
    if (fixed[`${i}.e`]) x.exampleLatex = tidy(fixed[`${i}.e`]);
    if (fixed[`${i}.s`]) x.summary = tidy(fixed[`${i}.s`]);
    for (const [f, v] of [["đề", x.exampleLatex], ["tóm tắt", x.summary]]) for (const p of latexProblems(v)) x.warn.push(`${f}: ${p}`);
  });
  const body = {
    videoSource: source,
    segments: rows.map((x) => ({
      startSec: x.startSec, endSec: x.endSec, title: x.title.slice(0, 200), exampleLatex: x.exampleLatex.slice(0, 4000) || null,
      summary: x.summary.slice(0, 2000) || null, tags: x.tags.slice(0, 20).map((t) => t.slice(0, 50)), difficulty: x.difficulty,
    })),
  };
  fs.writeFileSync(path.join(outDir, `${source}.json`), JSON.stringify(body, null, 1));
  const cost = { calls: usage.calls - u0.calls, in: usage.in - u0.in, out: usage.out - u0.out, sec: Math.round((Date.now() - t0) / 1000) };
  log(`  ${source} ${vid}: ${rows.length} đoạn · ${cost.calls} lần gọi · vào ${cost.in} · ra ${cost.out} token · ${cost.sec}s`);
  return { source, vid, duration: meta.duration, rows, notes, cost, blocks };
}

/** Đọc đề trên màn hình cho các đoạn chưa có đề: khung "đề" đầu tiên trong 4 phút đầu đoạn (hoặc giây 30 của đoạn) */
async function problemsFromFrames(work, vid, rows, frames, timeline) {
  const view = new Map(timeline.map((x) => [x.t, x.view]));
  const need = rows.map((x, i) => ({ x, i })).filter(({ x }) => !/^lý thuyết/i.test(x.title));
  if (!need.length) return {};
  const out = path.join(work, `frameprob-${vid}-${hashOf(need.map(({ x, i }) => [i, x.startSec, x.endSec]))}.json`);
  if (fs.existsSync(out)) return JSON.parse(fs.readFileSync(out, "utf8"));
  const by = {};
  // lô 4 đoạn (8 ảnh); lô bị từ chối (RECITATION) thì chia nhỏ dần
  Object.assign(by, await bySplitting(need, 4, (xs) => readFramesBatch(xs, frames, view), "đọc đề từ khung hình"));
  fs.writeFileSync(out, JSON.stringify(by, null, 1));
  return by;
}

async function readFramesBatch(need, frames, view) {
  const sharp = require("sharp");
  const parts = [];
  for (const { x, i } of need) {
    const inSeg = frames.filter((f) => f.t >= x.startSec && f.t < Math.min(x.endSec, x.startSec + 240));
    const pick = inSeg.filter((f) => view.get(f.t) === "đề").slice(0, 2);
    const use = pick.length ? pick : inSeg.slice(0, 2);
    if (!use.length) continue;
    parts.push({ text: `Đoạn i=${i} ("${x.title}"):` });
    for (const f of use) parts.push({ inlineData: { mimeType: "image/jpeg", data: (await sharp(f.file).resize({ width: 1280, withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer()).toString("base64") } });
  }
  const s = S();
  const schema = s.obj({ problems: s.arr(s.obj({ i: s.int, found: { type: Type.BOOLEAN }, latex: s.str })) });
  parts.push({ text: `Mỗi đoạn kèm 1–2 khung hình màn hình thầy giáo. Chép NGUYÊN VĂN đề bài (ví dụ) đang hiện ứng với tên đoạn — đề in sẵn hoặc thầy viết tay; KHÔNG chép lời giải. Không thấy đề rõ ràng thì found=false (không đoán). Mọi công thức nằm trong $…$ (\\dfrac, \\sqrt); trắc nghiệm chép cả 4 phương án. Không Markdown, không nhãn "TDHT n."/"Câu n:" ở đầu.` });
  const r = await gen({ contents: [{ role: "user", parts }], config: { responseMimeType: "application/json", responseSchema: schema, temperature: 0, thinkingConfig: { thinkingLevel: "LOW" }, maxOutputTokens: 32768 } }, "đọc đề từ khung hình");
  return Object.fromEntries(r.problems.map((p) => [p.i, p]));
}

function reviewMd(lesson, results, map) {
  const cell = (s) => String(s || "").replace(/\n/g, " ").replace(/\|/g, "\\|");
  const out = [`# Mục lục nháp: ${lesson.title}`, "", `Lập tự động bằng ${MODEL} (${new Date().toISOString().slice(0, 10)}). Thầy sửa trực tiếp file ${"`"}LECTURE.json${"`"} / ${"`"}HOMEWORK.json${"`"} / ${"`"}map.json${"`"} rồi mới gửi.`, ""];
  for (const r of results.filter(Boolean)) {
    out.push(`## ${r.source === "LECTURE" ? "Video bài giảng" : "Video chữa BTVN"} (${fmt(r.duration)}) — ${r.rows.length} đoạn`, "",
      "| # | Từ – đến | Tên đoạn | Đề (rút gọn) | Tóm tắt | Từ khoá | Cần thầy kiểm |", "|---|---|---|---|---|---|---|");
    r.rows.forEach((x, i) => {
      const de = cell(x.exampleLatex);
      out.push(`| ${i} | [${fmt(x.startSec)}](https://youtu.be/${r.vid}?t=${x.startSec}) – ${fmt(x.endSec)} | ${cell(x.title)} | ${de.length > 150 ? de.slice(0, 150) + "…" : de || "—"} | ${cell(x.summary)} | ${cell(x.tags.join(", "))} | ${cell(x.warn.join("; "))} |`);
    });
    for (const n of r.notes) out.push(`\n> ${n}`);
    out.push("");
  }
  if (map.length) out.push("## Nối câu BTVN online ↔ đoạn chữa", "", map.map((m) => `- Câu ${m.question} → đoạn ${m.segmentIndex}`).join("\n"), "");
  return out.join("\n");
}

/* ---------------- lệnh ---------------- */
async function cmdRun(listFile, outRoot, opts) {
  const lessons = JSON.parse(fs.readFileSync(listFile, "utf8")).filter((l) => !opts.only || l.id === opts.only);
  let pdftotext = true;
  try { await run("pdftotext", ["-v"]); } catch (e) { pdftotext = !(e.code === "ENOENT"); }
  for (const lesson of lessons) {
    log(`\n${lesson.title} (${lesson.id})`);
    const outDir = path.join(outRoot, lesson.id);
    fs.mkdirSync(path.join(outDir, "work"), { recursive: true });
    let pdf = null, pdfText = null;
    if (lesson.pdfUrl) {
      const f = path.join(outDir, "work", "de.pdf");
      if (!fs.existsSync(f)) {
        const res = await fetch(lesson.pdfUrl);
        if (!res.ok) throw new Error(`Tải PDF lỗi ${res.status}`);
        fs.writeFileSync(f, Buffer.from(await res.arrayBuffer()));
      }
      pdf = fs.readFileSync(f);
      if (pdf.length > 18e6) { log("  PDF > 18 MB: bỏ, chỉ dùng phụ đề + khung hình"); pdf = null; }
      if (pdf && pdftotext) pdfText = (await run("pdftotext", ["-layout", f, "-"], { maxBuffer: 64e6 })).stdout;
    }
    const results = [];
    for (const source of ["LECTURE", "HOMEWORK"]) {
      if (opts.source && opts.source !== source) continue;
      try { results.push(await processVideo(outDir, lesson, source, pdf, pdfText)); }
      catch (e) { log(`  ${source}: LỖI ${e?.status || ""} ${String(e?.message || e).slice(0, 300)}`); }
    }
    const hw = results.find((r) => r?.source === "HOMEWORK");
    const map = [];
    if (hw) {
      const seen = new Set();
      hw.rows.forEach((x, i) => {
        const q = onlineQuestion(hw.blocks, lesson.sections, x.block, x.num);
        if (q && !seen.has(q)) {
          seen.add(q);
          map.push({ question: q, videoSource: "HOMEWORK", segmentIndex: i });
        }
      });
      map.sort((a, b) => a.question - b.question);
      fs.writeFileSync(path.join(outDir, "map.json"), JSON.stringify({ map }, null, 1));
    }
    fs.writeFileSync(path.join(outDir, "review.md"), reviewMd(lesson, results, map));
    fs.writeFileSync(path.join(outDir, "cost.json"), JSON.stringify(results.filter(Boolean).map((r) => ({ source: r.source, ...r.cost }))));
    log(`  → ${path.join(outDir, "review.md")}`);
  }
  log(`\nTổng: ${usage.calls} lần gọi ${MODEL}${usage.fallback ? ` (${usage.fallback} lần bằng ${FALLBACK})` : ""} · vào ${usage.in} · ra ${usage.out} token`);
}

async function cmdSend(dir, base) {
  const key = process.env.TDK_API_KEY;
  if (!key) throw new Error("Thiếu TDK_API_KEY (mã giáo viên tdk_…)");
  const lessonId = path.basename(path.resolve(dir));
  const call = async (method, p, body) => {
    for (let i = 0; ; i++) {
      const res = await fetch(`${base}/api/v1/lessons/${lessonId}/${p}`, { method, headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: body && JSON.stringify(body) });
      if (res.status === 429 && i < 3) { await new Promise((r) => setTimeout(r, 20000)); continue; }
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`${method} ${p}: ${res.status} ${JSON.stringify(j).slice(0, 300)}`);
      return j;
    }
  };
  for (const source of ["LECTURE", "HOMEWORK"]) {
    const f = path.join(dir, `${source}.json`);
    if (!fs.existsSync(f)) continue;
    const r = await call("PUT", "segments", JSON.parse(fs.readFileSync(f, "utf8")));
    log(`${source}: ${JSON.stringify(r).slice(0, 200)}`);
  }
  const mf = path.join(dir, "map.json");
  if (fs.existsSync(mf)) log(`map: ${JSON.stringify(await call("PUT", "test-video-map", JSON.parse(fs.readFileSync(mf, "utf8")))).slice(0, 200)}`);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const [cmd, a, b, ...rest] = process.argv.slice(2);
  const opt = (n) => { const i = rest.indexOf(n); return i >= 0 ? rest[i + 1] : undefined; };
  const p = cmd === "run" && a && b ? cmdRun(a, b, { only: opt("--only"), source: opt("--source") })
    : cmd === "send" && a ? cmdSend(a, (b === "--base" ? rest[0] : opt("--base")) || "http://localhost:3000")
    : Promise.reject(new Error("Lệnh: run <bai.json> <thư mục> [--only id] [--source LECTURE|HOMEWORK] | send <thư mục>/<lessonId> [--base url]"));
  p.catch((e) => { console.error("LỖI", e?.status || "", e?.message || e); process.exit(1); });
}
