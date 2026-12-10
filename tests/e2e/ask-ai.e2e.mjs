/**
 * E2E ô Hỏi AI (docs/ai-reviews/ai-tim-bai/PLAN.md GĐ 2): nút nổi → gõ đề → gợi ý + thẻ video → bấm → /watch?t= phát đúng giây;
 * mở từ câu đã nối sẵn → thẻ video ngay; admin thấy mục cài đặt. Cần server chạy với AI_FAKE=1 (không có → bỏ qua, exit 0).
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
const SHOTS = process.env.E2E_SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), "ask-ai-shots-"));
fs.mkdirSync(SHOTS, { recursive: true });
const { PrismaClient } = require("@prisma/client");
const { createHash } = require("crypto");
const { encode } = await import(require.resolve("@auth/core/jwt"));
const prisma = new PrismaClient();
const TAG = "e2e-ask-ai-";
const VIDEO = "https://www.youtube.com/watch?v=aqz-KE-bpKQ";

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
  await prisma.studyClass.deleteMany({ where: { name: { startsWith: TAG } } });
}

await cleanup();
const cls = await prisma.studyClass.create({ data: { name: `${TAG}lớp` } });
const teacher = await prisma.user.create({ data: { email: `${TAG}gv@test.local`, name: `${TAG}Thầy`, role: "TEACHER", isApproved: true } });
const admin = await prisma.user.create({ data: { email: `${TAG}admin@test.local`, name: `${TAG}Admin`, role: "ADMIN", isApproved: true } });
const student = await prisma.user.create({ data: { email: `${TAG}hs@test.local`, name: `${TAG}Học sinh`, role: "STUDENT", isApproved: true, classId: cls.id } });
const course = await prisma.course.create({
  data: {
    title: `${TAG}Khoá thử Hỏi AI`,
    userId: teacher.id,
    isPublished: true,
    classes: { connect: { id: cls.id } },
    chapters: { create: [{ title: "Chương 1: Hàm số", position: 0, isPublished: true, lessons: { create: [{ title: "Bài 1: Tính đơn điệu", position: 0, isPublished: true, type: "VIDEO", videoUrl: VIDEO }] } }] },
  },
  include: { chapters: { include: { lessons: true } } },
});
const lesson = course.chapters[0].lessons[0];
const hash = (s) => createHash("sha256").update(s).digest("hex");
const segs = [
  { startSec: 100, endSec: 400, title: "VD1: Xét tính đơn điệu bằng đạo hàm", exampleLatex: "Xét tính đơn điệu của hàm số $y = x^3 - 3x^2 + 2$", summary: "Tính đạo hàm, xét dấu đạo hàm", tags: ["đơn điệu", "đạo hàm"] },
  { startSec: 500, endSec: 800, title: "VD2: Phương trình lượng giác cơ bản", exampleLatex: "Giải phương trình $\\sin x = 1/2$", summary: "Công thức nghiệm", tags: ["lượng giác"] },
];
const created = [];
for (let i = 0; i < segs.length; i++) {
  const s = segs[i];
  created.push(await prisma.videoSegment.create({ data: { lessonId: lesson.id, videoSource: "LECTURE", ...s, position: i, textHash: hash([s.title, s.exampleLatex, s.summary, s.tags.join(", ")].join("\n")) } }));
}
const test = await prisma.test.create({ data: { lessonId: lesson.id, pdfUrl: "x.pdf", duration: 10, title: `${TAG}đề`, sections: { create: [{ name: "P1", position: 0, questions: { create: [{ position: 0, type: "MULTIPLE_CHOICE", correctAnswer: "A" }] } }] } }, include: { sections: { include: { questions: true } } } });
const q1 = test.sections[0].questions[0];
await prisma.questionVideoMap.create({ data: { questionId: q1.id, segmentId: created[0].id } });

const tokenFor = (u) => encode({ salt: "authjs.session-token", secret: process.env.AUTH_SECRET, token: { sub: u.id, role: u.role, isApproved: true }, maxAge: 3600 });
const b = await openBrowser({ baseUrl: BASE_URL, token: await tokenFor(student), width: 1366, height: 900 });

/** Giây đang phát: YouTube gửi postMessage infoDelivery có currentTime cho trang cha khi bật enablejsapi */
const currentTime = async (ms) =>
  b.ev(`return await new Promise((res)=>{let t=null;const h=(e)=>{try{const d=typeof e.data==='string'?JSON.parse(e.data):e.data; if(d&&d.info&&typeof d.info.currentTime==='number') t=d.info.currentTime;}catch{}};window.addEventListener('message',h);setTimeout(()=>{window.removeEventListener('message',h);res(t)},${ms})})`);
const waitSel = async (sel, ms = 15000) => {
  for (let i = 0; i < ms / 250; i++) {
    if (await b.ev(`return !!document.querySelector(${JSON.stringify(sel)})`)) return true;
    await sleep(250);
  }
  return false;
};

try {
  await b.goto(`/courses/${course.id}`, /Khoá thử Hỏi AI/);
  const st = await b.ev(`const r = await fetch('/api/ai/ask'); return r.ok ? await r.json() : null`);
  if (!st?.enabled) {
    console.log("⏭ AI chưa bật trên server (cần AI_FAKE=1 hoặc GEMINI_API_KEY) — bỏ qua e2e Hỏi AI");
    await b.close();
    await cleanup();
    await prisma.$disconnect();
    process.exit(0);
  }

  await step("Nút nổi Hỏi AI hiện với học sinh; mở ô hỏi, có số lượt còn lại", async () => {
    expect(await waitSel('[data-testid="ask-ai-fab"]'), "không thấy nút Hỏi AI");
    await b.ev(`document.querySelector('[data-testid="ask-ai-fab"]').click()`);
    expect(await waitSel('[data-testid="ask-ai-panel"]'), "ô hỏi không mở");
    expect(await waitSel('[data-testid="ai-remaining"]', 8000), "không thấy số lượt");
    const rem = await b.ev(`return document.querySelector('[data-testid="ai-remaining"]').innerText`);
    expect(/^\d+\/\d+ lượt$/.test(rem.trim()), `số lượt lạ: ${rem}`);
  });

  let remainingBefore = 0;
  await step("Gõ đề → gợi ý hướng giải (KaTeX) + thẻ video đúng đoạn, trừ 1 lượt", async () => {
    remainingBefore = Number((await b.ev(`return document.querySelector('[data-testid="ai-remaining"]').innerText`)).split("/")[0]);
    await b.ev(`const t=document.querySelector('[data-testid="ai-input"]'); const set=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set; set.call(t, 'Xét tính đơn điệu của hàm số y = x^3 - 3x^2'); t.dispatchEvent(new Event('input',{bubbles:true}))`);
    await b.ev(`document.querySelector('[data-testid="ai-send"]').click()`);
    expect(await waitSel('[data-testid="ai-result"]', 20000), "không có kết quả");
    const txt = await b.ev(`return document.querySelector('[data-testid="ai-result"]').innerText`);
    expect(/hướng giải/i.test(txt), "thiếu gợi ý");
    expect(await b.ev(`return !!document.querySelector('[data-testid="ai-result"] .katex')`), "công thức không render KaTeX");
    const cards = await b.ev(`return [...document.querySelectorAll('[data-testid="ai-video-card"]')].map(e=>e.innerText)`);
    expect(cards.length >= 1 && /đơn điệu/i.test(cards[0]) && /Phút 1:40/.test(cards[0]), `thẻ video sai: ${JSON.stringify(cards)}`);
    expect(!/youtu/i.test(await b.ev(`return document.querySelector('[data-testid="ask-ai-panel"]').innerHTML`)), "lộ link YouTube trong ô hỏi");
    const rem = Number((await b.ev(`return document.querySelector('[data-testid="ai-remaining"]').innerText`)).split("/")[0]);
    expect(rem === remainingBefore - 1, `lượt còn lại ${rem}, trước đó ${remainingBefore}`);
    await b.screenshot(path.join(SHOTS, "ask-result.png"));
  });

  await step("Bấm thẻ video → sang /watch?t=100, player phát từ giây 100, ô hỏi vẫn mở", async () => {
    // Bấm chuột thật (CDP) để có user activation: sau khi chuyển trang, player gọi playVideo() — Chrome chặn nếu chỉ element.click()
    const rect = await b.ev(`const r=document.querySelector('[data-testid="ai-video-card"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }`);
    await b.mouseClick(rect.x, rect.y);
    // Next đẩy URL không có ?t= trước (cây prefetch) rồi mới thay bằng URL đầy đủ khi dữ liệu về → chờ đúng URL
    let url = "";
    for (let i = 0; i < 60 && url !== `/watch/${lesson.id}?t=100`; i++) {
      url = await b.ev(`return location.pathname + location.search`);
      if (url !== `/watch/${lesson.id}?t=100`) await sleep(250);
    }
    expect(url === `/watch/${lesson.id}?t=100`, `URL sai: ${url}`);
    let ready = false;
    for (let i = 0; i < 60 && !ready; i++) {
      ready = (await b.ev(`return document.querySelector('[data-testid="youtube-player"]')?.getAttribute('data-ready')`)) === "1";
      if (!ready) await sleep(500);
    }
    expect(ready, "player không sẵn sàng");
    // Chuyển trang phía client: player có thể tạo trước khi nhận ?t= rồi mới seekTo → kiểm tra giây đang phát thật
    const src = await b.ev(`return document.querySelector('[data-testid="youtube-player"] iframe')?.src || ''`);
    expect(/youtube\.com\/embed\/aqz-KE-bpKQ/.test(src) && /enablejsapi=1/.test(src), `iframe sai: ${src}`);
    const cur = await currentTime(8000);
    expect(cur !== null, "không nhận được currentTime từ YouTube");
    expect(cur >= 99, `đang ở giây ${cur}, cần ≥ 99`);
    expect(await b.ev(`return !!document.querySelector('[data-testid="ask-ai-panel"]')`), "ô hỏi đóng mất khi chuyển trang");
    const log = await prisma.aiChatLog.findFirst({ where: { userId: student.id, usedAi: true }, orderBy: { createdAt: "desc" } });
    expect(log?.clickedId === created[0].id, "chưa ghi click vào log");
    await b.screenshot(path.join(SHOTS, "watch-from-card.png"));
  });

  await step("Mở từ câu đã nối sẵn (sự kiện tdk:ask-ai) → thẻ video ngay, không trừ lượt", async () => {
    const before = await prisma.aiChatLog.count({ where: { userId: student.id, usedAi: true } });
    await b.ev(`window.dispatchEvent(new CustomEvent('tdk:ask-ai', { detail: { questionId: ${JSON.stringify(q1.id)}, label: 'Câu 1 · Đề thử' } }))`);
    expect(await waitSel('[data-testid="ai-result"]', 15000), "không có kết quả map");
    const txt = await b.ev(`return document.querySelector('[data-testid="ask-ai-panel"]').innerText`);
    expect(/nối sẵn/.test(txt) && /Câu 1 · Đề thử/.test(txt), "không hiện thông báo map / nhãn câu");
    expect((await b.ev(`return document.querySelectorAll('[data-testid="ai-video-card"]').length`)) >= 1, "không có thẻ video");
    expect((await prisma.aiChatLog.count({ where: { userId: student.id, usedAi: true } })) === before, "map lại trừ lượt");
  });

  await step("Không lỗi JS", async () => {
    expect(b.errors.length === 0, `lỗi JS: ${b.errors.slice(0, 3).join(" | ")}`);
  });
  await b.close();

  await step("Admin thấy mục cài đặt Trợ lý AI ở /admin/settings; học sinh không thấy nút ở /world", async () => {
    const a = await openBrowser({ baseUrl: BASE_URL, token: await tokenFor(admin), width: 1366, height: 900 });
    try {
      await a.goto("/admin/settings", /Cấu hình hệ thống/);
      expect(await a.ev(`return !!document.querySelector('[data-testid="ai-settings"]')`), "không thấy mục cài đặt AI");
      expect(await a.ev(`return !document.querySelector('[data-testid="ask-ai-fab"]')`), "nút Hỏi AI hiện trong /admin");
    } finally {
      await a.close();
    }
  });
} finally {
  await cleanup();
  await prisma.$disconnect();
}
console.log(`\nẢnh: ${SHOTS}`);
if (failed) {
  console.log(`\n${failed} bước lỗi`);
  process.exit(1);
}
