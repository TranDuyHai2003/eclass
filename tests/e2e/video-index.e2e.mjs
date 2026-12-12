/**
 * E2E trang "Mục lục video" của thầy (docs/ai-reviews/ai-tim-bai/PLAN.md mục 6.5): mở từ trình dựng khoá học → sửa tên,
 * giờ, nối câu → Lưu → DB đổi đúng (đoạn giữ chữ giữ id); thêm / xoá đoạn; lỗi chồng giờ không lưu; học sinh không vào được.
 * Không cần AI (không gọi Gemini).
 */
import { createRequire } from "module";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { openBrowser, sleep } from "./cdp.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(path.join(root, "package.json"));
require(path.join(root, "tests/setup/load-env.cjs")).loadEnv(path.join(root, ".env"));
const dbHost = (() => {
  try {
    return new URL(process.env.CUSTOM_DATABASE_URL || "").hostname;
  } catch {
    return "";
  }
})();
if (!["localhost", "127.0.0.1", "::1", "[::1]"].includes(dbHost)) {
  console.error(`Từ chối chạy: DB không phải local (${dbHost || "?"})`);
  process.exit(1);
}
const BASE_URL = process.env.BASE_URL || "http://localhost:3000";
const SHOTS = process.env.E2E_SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), "video-index-shots-"));
fs.mkdirSync(SHOTS, { recursive: true });
const { PrismaClient } = require("@prisma/client");
const { createHash } = require("crypto");
const { encode } = await import(require.resolve("@auth/core/jwt"));
const prisma = new PrismaClient();
const TAG = "e2e-video-index-";

let failed = 0;
async function step(name, fn) {
  try {
    await fn();
    console.log(`✔ ${name}`);
  } catch (err) {
    failed++;
    console.log(`✖ ${name}\n    ${err.message}`);
  }
}
const expect = (c, m) => {
  if (!c) throw new Error(m);
};
async function cleanup() {
  await prisma.course.deleteMany({ where: { title: { startsWith: TAG } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: TAG } } });
}

await cleanup();
const teacher = await prisma.user.create({ data: { email: `${TAG}gv@test.local`, name: `${TAG}Thầy`, role: "TEACHER", isApproved: true } });
const student = await prisma.user.create({ data: { email: `${TAG}hs@test.local`, name: `${TAG}HS`, role: "STUDENT", isApproved: true } });
const course = await prisma.course.create({
  data: {
    title: `${TAG}Khoá mục lục`,
    userId: teacher.id,
    chapters: { create: [{ title: "Chương 1", position: 0, lessons: { create: [{ title: "Bài 1: Thể tích", position: 0, type: "VIDEO", videoUrl: "https://youtu.be/aqz-KE-bpKQ", homeworkVideoUrl: "https://youtu.be/aqz-KE-bpKQ" }] } }] },
  },
  include: { chapters: { include: { lessons: true } } },
});
const lesson = course.chapters[0].lessons[0];
const hash = (s) => createHash("sha256").update([s.title, s.exampleLatex ?? "", s.summary ?? "", (s.tags ?? []).join(", ")].join("\n")).digest("hex");
const mk = async (source, i, s) => prisma.videoSegment.create({ data: { lessonId: lesson.id, videoSource: source, position: i, tags: [], ...s, textHash: hash(s) } });
const g1 = await mk("LECTURE", 0, { startSec: 60, endSec: 300, title: "VD1: Thể tích khối tròn xoay", exampleLatex: "Tính thể tích khi quay $y=\\sqrt{x}$ quanh $Ox$", summary: "Dùng $V=\\pi\\int_a^b f^2(x)dx$", tags: ["khối tròn xoay"] });
const g2 = await mk("LECTURE", 1, { startSec: 300, endSec: 600, title: "VD2: Thiết diện hình vuông", tags: [] });
const h1 = await mk("HOMEWORK", 0, { startSec: 0, endSec: 200, title: "Chữa câu 1: Lều mái vòm", tags: [] });
const test = await prisma.test.create({ data: { lessonId: lesson.id, pdfUrl: "x.pdf", duration: 10, sections: { create: [{ name: "BTVN", position: 0, questions: { create: [0, 1, 2].map((p) => ({ position: p, type: "SHORT_ANSWER", correctAnswer: String(p) })) } }] } }, include: { sections: { include: { questions: { orderBy: { position: "asc" } } } } } });
const qs = test.sections[0].questions;
await prisma.questionVideoMap.create({ data: { questionId: qs[0].id, segmentId: h1.id } });

const tokenFor = (u) => encode({ salt: "authjs.session-token", secret: process.env.AUTH_SECRET, token: { sub: u.id, role: u.role, isApproved: true }, maxAge: 3600 });
const b = await openBrowser({ baseUrl: BASE_URL, token: await tokenFor(teacher), width: 1366, height: 900 });
const waitSel = async (sel, ms = 15000) => {
  for (let i = 0; i < ms / 250; i++) {
    if (await b.ev(`return !!document.querySelector(${JSON.stringify(sel)})`)) return true;
    await sleep(250);
  }
  return false;
};
const segCount = () => b.ev(`return document.querySelectorAll('[data-testid="vi-seg"]').length`);
/** Gõ vào ô thứ n (0-based) trong đoạn thứ k */
const fillIn = (k, name, value) => b.fill(`[data-testid="vi-seg"]:nth-of-type(${k + 1}) [name="${name}"]`, value);
const toastText = async (ms = 6000) => {
  for (let i = 0; i < ms / 250; i++) {
    const t = await b.ev(`return [...document.querySelectorAll('[data-sonner-toast]')].map(e=>e.innerText).join(' | ')`);
    if (t) return t;
    await sleep(250);
  }
  return "";
};

try {
  await step("Trình dựng khoá học có nút 'N đoạn AI' dẫn tới trang mục lục", async () => {
    await b.goto(`/teacher/courses/${course.id}`, /Bài 1: Thể tích/);
    const href = await b.ev(`const a=document.querySelector('[data-testid="lesson-ai-segments"]'); return a ? a.getAttribute('href') + '|' + a.innerText : null`);
    expect(href && href.startsWith(`/teacher/lessons/${lesson.id}/video-index`), `link sai: ${href}`);
    expect(/3 đoạn AI/.test(href), `chữ sai: ${href}`);
  });

  await step("Trang mục lục: 2 thẻ video, đoạn bài giảng hiện đủ, KaTeX xem trước", async () => {
    await b.goto(`/teacher/lessons/${lesson.id}/video-index`, /Mục lục video/);
    expect(await waitSel('[data-testid="vi-seg"]'), "không thấy đoạn");
    expect((await segCount()) === 2, `có ${await segCount()} đoạn, cần 2`);
    const tabs = await b.ev(`return [...document.querySelectorAll('[role=tab]')].map(e=>e.innerText).join('|')`);
    expect(/Video bài giảng \(2\)/.test(tabs) && /Video chữa BTVN \(1\)/.test(tabs), tabs);
    expect(await b.isDisabled(/Lưu video bài giảng/), "nút Lưu phải mờ khi chưa sửa");
    await b.click(/Xem trước/);
    expect(await b.ev(`return !!document.querySelector('[data-testid="vi-seg"] .katex')`), "không render KaTeX");
    await b.screenshot(path.join(SHOTS, "1-muc-luc.png"));
  });

  await step("Sửa giờ + tên đoạn 2, nối câu 2 → Lưu → DB: đoạn 1 giữ id, đoạn 2 đổi chữ, map câu 2 (map câu 1 của video BTVN giữ)", async () => {
    await fillIn(1, "title", "VD2: Thiết diện là hình vuông cạnh $\\sqrt{4-x^2}$");
    await fillIn(1, "start", "5:10");
    await fillIn(1, "questions", "2");
    expect(!(await b.isDisabled(/Lưu video bài giảng/)), "nút Lưu không bật sau khi sửa");
    await b.click(/Lưu video bài giảng/);
    const t = await toastText(10000);
    expect(/Đã lưu 2 đoạn/.test(t), `toast: ${t}`);
    const rows = await prisma.videoSegment.findMany({ where: { lessonId: lesson.id, videoSource: "LECTURE" }, orderBy: { position: "asc" } });
    expect(rows[0].id === g1.id, "đoạn 1 không đổi chữ phải giữ id");
    expect(rows[1].title.includes("cạnh $\\sqrt{4-x^2}$") && rows[1].startSec === 310, `đoạn 2: ${rows[1].title} @${rows[1].startSec}`);
    expect(rows[1].id !== g2.id, "đoạn 2 đổi chữ → id mới (tính lại embedding)");
    const map = await prisma.questionVideoMap.findMany({ where: { questionId: { in: qs.map((q) => q.id) } }, include: { question: true } });
    const pairs = map.map((m) => `${m.question.position + 1}:${m.segmentId === h1.id ? "H1" : m.segmentId === rows[1].id ? "G2" : m.segmentId}`).sort();
    expect(JSON.stringify(pairs) === JSON.stringify(["1:H1", "2:G2"]), `map: ${pairs}`);
    expect(await b.isDisabled(/Lưu video bài giảng/), "lưu xong nút Lưu phải mờ lại");
  });

  await step("Giờ chồng nhau → báo lỗi, KHÔNG lưu", async () => {
    await fillIn(0, "end", "6:00");
    await b.click(/Lưu video bài giảng/);
    const t = await toastText();
    expect(/chồng nhau/.test(t), `toast: ${t}`);
    const r = await prisma.videoSegment.findFirst({ where: { id: g1.id } });
    expect(r.endSec === 300, `DB bị đổi: endSec ${r.endSec}`);
    await b.click(/Hoàn tác/);
  });

  await step("Thẻ video chữa BTVN: thêm đoạn mới + xoá đoạn cũ → Lưu → DB còn đúng đoạn mới, map câu 1 mất theo đoạn xoá", async () => {
    await b.ev(`document.querySelector('[data-testid="vi-tab-HOMEWORK"]').click()`);
    await sleep(800);
    expect((await segCount()) === 1, `thẻ BTVN có ${await segCount()} đoạn`);
    await b.ev(`document.querySelector('[data-testid="vi-add"]').click()`);
    await sleep(500);
    expect((await segCount()) === 2, "không thêm được đoạn");
    // đoạn mới từ giây 0 (player chưa phát) hoặc sau đoạn cuối → đặt rõ giờ cho chắc
    const newIdx = await b.ev(`return [...document.querySelectorAll('[data-testid="vi-seg"] [name=title]')].findIndex(e=>!e.value)`);
    await fillIn(newIdx, "start", "4:00");
    await fillIn(newIdx, "end", "9:30");
    await fillIn(newIdx, "title", "Chữa câu 3: Cốc nước nghiêng");
    await fillIn(newIdx, "questions", "3");
    const oldIdx = newIdx === 0 ? 1 : 0;
    await b.ev(`window.confirm = () => true; document.querySelectorAll('[data-testid="vi-del"]')[${oldIdx}].click()`);
    await sleep(400);
    await b.click(/Lưu video chữa btvn/);
    const t = await toastText(10000);
    expect(/Đã lưu 1 đoạn/.test(t), `toast: ${t}`);
    const rows = await prisma.videoSegment.findMany({ where: { lessonId: lesson.id, videoSource: "HOMEWORK" } });
    expect(rows.length === 1 && rows[0].title === "Chữa câu 3: Cốc nước nghiêng" && rows[0].startSec === 240 && rows[0].endSec === 570, JSON.stringify(rows.map((r) => [r.title, r.startSec, r.endSec])));
    const map = await prisma.questionVideoMap.findMany({ where: { questionId: { in: qs.map((q) => q.id) } }, include: { question: true } });
    const nums = map.map((m) => m.question.position + 1).sort();
    expect(JSON.stringify(nums) === "[2,3]", `map còn câu ${nums}`);
    await b.screenshot(path.join(SHOTS, "2-btvn.png"));
  });

  await step("Học sinh mở trang mục lục → bị chuyển đi (không thấy nội dung)", async () => {
    const sb = await openBrowser({ baseUrl: BASE_URL, token: await tokenFor(student), width: 1000, height: 700 });
    try {
      await sb.goto(`/teacher/lessons/${lesson.id}/video-index`);
      await sleep(1500);
      const txt = await sb.ev(`return location.pathname + ' ' + document.body.innerText.slice(0, 200)`);
      expect(!/Mục lục video/.test(txt), `học sinh thấy trang: ${txt}`);
    } finally {
      await sb.close();
    }
  });

  const errs = b.errors.filter((e) => !/youtube|ERR_BLOCKED|favicon|google/i.test(e));
  await step("Không có lỗi JS trên trang", async () => expect(errs.length === 0, errs.slice(0, 3).join(" | ")));
} finally {
  await b.close();
  await cleanup();
  await prisma.$disconnect();
}
console.log(`\n${failed ? `✖ ${failed} bước lỗi` : "✔ Trang mục lục video: tất cả bước đạt"} · ảnh: ${SHOTS}`);
process.exit(failed ? 1 : 0);
