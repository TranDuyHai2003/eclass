/**
 * Đo Trợ lý AI trên bộ câu thử (docs/ai-reviews/ai-tim-bai/PLAN.md mục 9): mỗi câu chạy đúng chuỗi của ask() —
 * đọc đề (nếu là ảnh) → embedding → tìm ứng viên → AI chọn đoạn — rồi so với đoạn thầy kỳ vọng.
 * CHỈ ĐỌC DB (không ghi AiChatLog, không trừ lượt của ai). Cần GEMINI_API_KEY thật (AI_FAKE=1 chỉ để thử công cụ).
 *
 *   node --env-file=.env --no-experimental-strip-types -r ./tests/setup/register.cjs tests/tools/eval-ask.ts bo-cau.json [--course <courseId>]
 *   (khoá phải vào bằng --env-file hoặc biến môi trường: register.cjs bỏ khoá chỉ có trong .env để test thường không gọi mạng;
 *   khoá mới không dùng được gemini-2.5-flash → thêm GEMINI_MODEL=gemini-3.5-flash-lite nếu .env chưa đặt)
 *
 * bo-cau.json: [{ "text": "Xét tính đơn điệu…", "expect": "đơn điệu" }, { "image": "anh/cau7.jpg", "expect": "VD3" }, { "text": "…", "expect": null }]
 *   - text / image (đường dẫn ảnh JPG/PNG/WEBP trên máy, tương đối so với file json): đầu vào của học sinh
 *   - expect: chuỗi phải có trong "tên đoạn · tên bài" của một đoạn AI chọn (không phân biệt hoa thường), hoặc id đoạn;
 *     mảng = chấp nhận bất kỳ chuỗi nào trong mảng; null = câu không có video → đúng khi AI không chọn đoạn nào
 *   - thêm --out ket-qua.json để lưu từng câu (đề, AI chọn, gợi ý, kết quả) cho người duyệt đọc lại
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { prisma } from "@/lib/prisma";
import { getAi, type Problem } from "@/lib/ai/provider";
import { findCandidates } from "@/lib/ai/search";

type Case = { text?: string; image?: string; expect: string | string[] | null; note?: string };
const MIME: Record<string, string> = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };
/** Giá gemini-3.5-flash-lite trộn vào/ra ước lượng (~90 % token vào $0,30 + 10 % ra $2,50 / 1M), chỉ để tham khảo */
const USD_PER_1M_TOKENS = 0.52;
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

async function main() {
  const args = process.argv.slice(2);
  const file = args.find((a, i) => !a.startsWith("--") && !["--course", "--out"].includes(args[i - 1]));
  const ci = args.indexOf("--course");
  const courseIds = ci >= 0 && args[ci + 1] ? [args[ci + 1]] : null;
  const oi = args.indexOf("--out");
  const outFile = oi >= 0 ? args[oi + 1] : null;
  const detail: Record<string, unknown>[] = [];
  if (!file) throw new Error("Thiếu file bộ câu thử. Xem hướng dẫn ở đầu file tests/tools/eval-ask.ts");
  const ai = getAi();
  if (!ai) throw new Error("Chưa có GEMINI_API_KEY (hoặc AI_FAKE=1 để thử công cụ).");
  const cases = JSON.parse(readFileSync(file, "utf8")) as Case[];
  if (!Array.isArray(cases) || cases.length === 0) throw new Error("File phải là mảng câu thử.");
  const total = await prisma.videoSegment.count({ where: { embedModel: ai.embedModel } });
  const other = await prisma.videoSegment.count({ where: { NOT: { embedModel: ai.embedModel } } });
  if (other > 0) console.log(`⚠ ${other} đoạn chưa có embedding của model ${ai.embedModel} (chưa tính / tính bằng model khác) — gọi /api/cron/embed-segments trước khi đo, nếu không các đoạn này chỉ được tìm theo chữ.`);
  console.log(`AI: ${ai.name} · ${total} đoạn video đã embed${courseIds ? ` · chỉ khoá ${courseIds[0]}` : ""} · ${cases.length} câu thử\n`);

  let right = 0;
  let firstRight = 0;
  let inTop = 0;
  let tokens = 0;
  let ms = 0;
  const rows: Record<string, string | number>[] = [];
  for (const [i, c] of cases.entries()) {
    const t0 = Date.now();
    let used = 0;
    let verdict = "";
    let picked = "";
    let guide = "";
    let read = "";
    try {
      let problem: Problem;
      if (c.image) {
        const p = path.resolve(path.dirname(file), c.image);
        const mimeType = MIME[path.extname(p).toLowerCase()];
        if (!mimeType) throw new Error(`Ảnh phải là JPG/PNG/WEBP: ${c.image}`);
        const r = await ai.readProblem({ text: c.text, image: { data: readFileSync(p).toString("base64"), mimeType } });
        used += r.tokens;
        problem = { latex: r.latex, topic: r.topic, keywords: r.keywords };
      } else problem = { latex: (c.text ?? "").trim(), topic: "", keywords: [] };
      if (!problem.latex) throw new Error("không đọc được đề");
      read = problem.latex;
      const queryText = [problem.latex, problem.topic, problem.keywords.join(" ")].filter(Boolean).join("\n");
      const [vector] = await ai.embed([queryText], "query");
      const cands = await findCandidates({ vector, embedModel: ai.embedModel, text: queryText, courseIds, limit: 12 });
      const r = await ai.answer(problem, cands.map((x) => ({ id: x.id, lessonTitle: x.lessonTitle, title: x.title, exampleLatex: x.exampleLatex, summary: x.summary, tags: x.tags })));
      used += r.tokens;
      const label = (id: string) => {
        const x = cands.find((k) => k.id === id);
        return x ? `${x.title} · ${x.lessonTitle}` : id;
      };
      const expects = c.expect === null ? [] : Array.isArray(c.expect) ? c.expect : [c.expect];
      const hit = (id: string) => expects.some((e) => id === e || label(id).toLowerCase().includes(e.toLowerCase()));
      const picks = r.picks.map((p) => p.segmentId);
      guide = r.guide;
      if (c.expect !== null && picks.length && hit(picks[0])) firstRight++;
      picked = picks.map(label).join(" | ") || "(không chọn)";
      const ok = c.expect === null ? picks.length === 0 : picks.some(hit);
      // Tách lỗi: đoạn đúng có trong 12 ứng viên mà AI không chọn (lỗi prompt) hay không lọt ứng viên (lỗi tìm kiếm)
      const candHit = c.expect !== null && cands.some((k) => hit(k.id));
      if (ok) right++;
      if (candHit) inTop++;
      verdict = ok ? "đúng" : c.expect === null ? "SAI (chọn thừa)" : candHit ? "SAI (có trong ứng viên, AI không chọn)" : "SAI (không lọt ứng viên)";
    } catch (e) {
      verdict = `LỖI: ${cut(e instanceof Error ? e.message : String(e), 60)}`;
    }
    const dt = Date.now() - t0;
    tokens += used;
    ms += dt;
    const exp = c.expect === null ? "(không có video)" : [c.expect].flat().join(" / ");
    rows.push({ "#": i + 1, "đề": cut(c.image ? `[ảnh] ${c.image}` : (c.text ?? ""), 44), "kỳ vọng": cut(exp, 24), "AI chọn": cut(picked, 60), "kết quả": verdict, token: used, "giây": +(dt / 1000).toFixed(1) });
    detail.push({ i: i + 1, input: c.image ? `[ảnh] ${c.image}` : c.text, note: c.note, read: c.image ? read : undefined, expect: exp, picked, verdict, guide, tokens: used, sec: +(dt / 1000).toFixed(1) });
  }
  console.table(rows);
  const n = cases.length;
  const withVideo = cases.filter((c) => c.expect !== null).length;
  console.log(`\nĐúng ${right}/${n} (${Math.round((right / n) * 100)}%) · thẻ ĐẦU TIÊN đúng ${firstRight}/${withVideo} câu có video · đoạn đúng lọt 12 ứng viên ${inTop}/${withVideo} · trung bình ${Math.round(tokens / n)} token, ${(ms / n / 1000).toFixed(1)} giây / câu`);
  if (outFile) writeFileSync(outFile, JSON.stringify({ model: ai.name, right, firstRight, inTop, n, withVideo, tokens, ms, detail }, null, 1));
  console.log(`Ước tính ${((tokens / n / 1e6) * USD_PER_1M_TOKENS * 1000).toFixed(2)} USD / 1000 lượt hỏi (giá trộn ${USD_PER_1M_TOKENS} USD / 1 triệu token).`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
