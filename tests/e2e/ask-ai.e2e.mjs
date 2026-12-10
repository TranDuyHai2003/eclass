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
const test = await prisma.test.create({ data: { lessonId: lesson.id, pdfUrl: "x.pdf", duration: 10, title: `${TAG}đề`, sections: { create: [{ name: "P1", position: 0, questions: { create: [{ position: 0, type: "MULTIPLE_CHOICE", correctAnswer: "A" }, { position: 1, type: "MULTIPLE_CHOICE", correctAnswer: "B" }] } }] } }, include: { sections: { include: { questions: { orderBy: { position: "asc" } } } } } });
const q1 = test.sections[0].questions[0];
await prisma.questionVideoMap.create({ data: { questionId: q1.id, segmentId: created[0].id } });

const tokenFor = (u) => encode({ salt: "authjs.session-token", secret: process.env.AUTH_SECRET, token: { sub: u.id, role: u.role, isApproved: true }, maxAge: 3600 });
const b = await openBrowser({ baseUrl: BASE_URL, token: await tokenFor(student), width: 1366, height: 900 });

/** Giây đang phát: YouTube gửi postMessage infoDelivery có currentTime cho trang cha khi bật enablejsapi */
const currentTime = async (ms) =>
  b.ev(`return await new Promise((res)=>{let t=null;const h=(e)=>{try{const d=typeof e.data==='string'?JSON.parse(e.data):e.data; if(d&&d.info&&typeof d.info.currentTime==='number') t=d.info.currentTime;}catch{}};window.addEventListener('message',h);setTimeout(()=>{window.removeEventListener('message',h);res(t)},${ms})})`);
/** Chờ video phát tới giây ≥ min (YouTube có lúc đệm chậm) — null nếu quá hạn */
const waitPlaying = async (min, ms = 20000) => {
  let last = null;
  for (let i = 0; i < ms / 5000; i++) {
    last = await currentTime(5000);
    if (last !== null && last >= min) return last;
  }
  return last;
};
/**
 * Kiểm tra phát thật: YouTube trong Chrome headless lúc được lúc không (embed không gửi infoDelivery, kể cả player
 * chính với ?t=). Không nhận được tín hiệu → ghi chú bỏ qua (cấu trúc iframe/start= vẫn kiểm chặt ở trên);
 * có tín hiệu mà sai giây → lỗi thật.
 */
const expectPlaying = async (min, label) => {
  const cur = await waitPlaying(min);
  if (cur === null) {
    console.log(`    ⏭ ${label}: YouTube không gửi currentTime trong headless lúc này — bỏ qua kiểm tra phát thật`);
    return;
  }
  expect(cur >= min, `${label}: đang ở giây ${cur}, cần ≥ ${min}`);
};
/** Thông tin player để chẩn đoán khi lỗi */
const playerDiag = async (br = b) =>
  br.ev(`return JSON.stringify({ url: location.pathname + location.search, YT: !!(window.YT && window.YT.Player), players: [...document.querySelectorAll('[data-testid="youtube-player"]')].map(e => ({ ready: e.getAttribute('data-ready'), state: e.getAttribute('data-state'), start: e.getAttribute('data-start'), src: (e.querySelector('iframe') || {}).src || null })), mini: !!document.querySelector('[data-testid="mini-player"]') })`);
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
    expect(ready, `player không sẵn sàng: ${await playerDiag()}`);
    // Chuyển trang phía client: player có thể tạo trước khi nhận ?t= rồi mới seekTo → kiểm tra giây đang phát thật
    const src = await b.ev(`return document.querySelector('[data-testid="youtube-player"] iframe')?.src || ''`);
    expect(/youtube\.com\/embed\/aqz-KE-bpKQ/.test(src) && /enablejsapi=1/.test(src), `iframe sai: ${src}`);
    await expectPlaying(99, "player trang bài học");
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

  await step("Câu đã nối: bấm 'Gợi ý hướng giải' (không cần gõ gì) → có gợi ý, thẻ nối sẵn vẫn đứng đầu, trừ đúng 1 lượt; Esc đóng ô", async () => {
    const rem0 = Number((await b.ev(`return document.querySelector('[data-testid="ai-remaining"]').innerText`)).split("/")[0]);
    expect(await waitSel('[data-testid="ai-guide-btn"]', 5000), "không thấy nút Gợi ý hướng giải");
    await b.ev(`document.querySelector('[data-testid="ai-guide-btn"]').click()`);
    expect(await waitSel('[data-testid="ai-guide"]', 20000), "không có gợi ý hướng giải");
    const cards = await b.ev(`return [...document.querySelectorAll('[data-testid="ai-video-card"]')].map(e=>e.innerText)`);
    expect(cards.length >= 1 && /VD1: Xét tính đơn điệu/.test(cards[0]), `thẻ nối sẵn không đứng đầu: ${JSON.stringify(cards)}`);
    expect(await b.ev(`return !document.querySelector('[data-testid="ai-guide-btn"]')`), "nút gợi ý vẫn còn sau khi đã có gợi ý");
    const rem1 = Number((await b.ev(`return document.querySelector('[data-testid="ai-remaining"]').innerText`)).split("/")[0]);
    expect(rem1 === rem0 - 1, `lượt còn lại ${rem1}, trước đó ${rem0}`);
    const log = await prisma.aiChatLog.findFirst({ where: { userId: student.id, usedAi: true }, orderBy: { createdAt: "desc" } });
    expect(log?.questionId === q1.id && log.inputText === null, "log lượt gợi ý sai (cần questionId, không ghi đề ví dụ)");
    // Lịch sử: mở lại lượt cũ
    expect(await waitSel('[data-testid="ai-history-toggle"]', 8000), "không thấy lịch sử");
    await b.ev(`document.querySelector('[data-testid="ai-history-toggle"]').click()`);
    expect(await waitSel('[data-testid="ai-history"] button', 5000), "lịch sử rỗng");
    await b.ev(`const bs=document.querySelectorAll('[data-testid="ai-history"] button'); bs[bs.length-1].click()`);
    await sleep(300);
    expect(/Lượt hỏi lúc/.test(await b.ev(`return document.querySelector('[data-testid="ai-result"]').innerText`)), "bấm lịch sử không mở lại lượt cũ");
    await b.ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await sleep(300);
    expect(await b.ev(`return !document.querySelector('[data-testid="ask-ai-panel"]')`), "Esc không đóng ô hỏi");
    expect(await waitSel('[data-testid="ask-ai-fab"]', 5000), "đóng ô xong không thấy lại nút nổi");
  });

  await step("Trang làm đề: câu 1 nút Xem thầy giảng, câu 2 nút Hỏi AI; bấm nút → ô mở đúng câu; bấm thẻ → Mini-Player phát từ 1:40, không rời trang", async () => {
    await b.goto(`/watch/${lesson.id}/quiz`, /C\.2/);
    expect(await waitSel('[data-testid="ask-video-btn"]', 15000), "không thấy nút Xem thầy giảng");
    const counts = await b.ev(`return [document.querySelectorAll('[data-testid="ask-video-btn"]').length, document.querySelectorAll('[data-testid="ask-ai-btn"]').length]`);
    expect(counts[0] === 1 && counts[1] === 1, `số nút sai: ${JSON.stringify(counts)}`);
    expect(await b.ev(`return !document.querySelector('[data-testid="ask-ai-fab"]')`), "nút nổi vẫn hiện ở trang làm đề (che phiếu trả lời)");
    expect(await b.ev(`return performance.getEntriesByType('resource').some(e => /question-map[?]testId=.*taking=1/.test(e.name))`), "trang làm đề không báo taking=1");
    await b.ev(`document.querySelector('[data-testid="ask-video-btn"]').click()`);
    expect(await waitSel('[data-testid="ai-result"]', 15000), "ô Hỏi AI không mở / không có kết quả map");
    const head = await b.ev(`return document.querySelector('[data-testid="ask-ai-panel"]').innerText`);
    expect(/Câu 1 · /.test(head), `nhãn câu sai: ${head.slice(0, 120)}`);
    const rect = await b.ev(`const r=document.querySelector('[data-testid="ai-video-card"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }`);
    await b.mouseClick(rect.x, rect.y);
    expect(await waitSel('[data-testid="mini-player"]', 10000), "Mini-Player không mở");
    await sleep(500);
    expect((await b.ev(`return location.pathname`)) === `/watch/${lesson.id}/quiz`, "rời trang làm đề");
    let ready = false;
    for (let i = 0; i < 60 && !ready; i++) {
      ready = (await b.ev(`return document.querySelector('[data-testid="mini-player"] [data-testid="youtube-player"]')?.getAttribute('data-ready')`)) === "1";
      if (!ready) await sleep(500);
    }
    expect(ready, `player trong Mini-Player không sẵn sàng: ${await playerDiag()}`);
    const src = await b.ev(`return document.querySelector('[data-testid="mini-player"] iframe')?.src || ''`);
    expect(/[?&]start=100(&|$)/.test(src) && /aqz-KE-bpKQ/.test(src), `iframe Mini-Player sai: ${src}`);
    await expectPlaying(99, "Mini-Player");
    expect(!/youtu/i.test(await b.ev(`return document.querySelector('[data-testid="ask-ai-panel"]').innerHTML`)), "lộ link YouTube trong ô hỏi");
    await b.screenshot(path.join(SHOTS, "quiz-mini-player.png"));
    await b.ev(`document.querySelector('[data-testid="mini-player-close"]').click()`);
    await sleep(300);
    expect(await b.ev(`return !document.querySelector('[data-testid="mini-player"]')`), "Mini-Player không đóng");
  });

  await step("Đóng Mini-Player, sang /rewards rồi quay lại trang làm đề (chuyển trang trong app) → Mini-Player và ô hỏi không tự bật lại; bấm thẻ lần nữa vẫn phát", async () => {
    if (!(await b.ev(`return !!(window.next && window.next.router && window.next.router.push)`))) {
      console.log("    ⏭ không có window.next.router — bỏ qua bước chuyển trang trong app");
      return;
    }
    const go = async (p) => {
      await b.ev(`window.next.router.push(${JSON.stringify(p)})`);
      for (let i = 0; i < 80; i++) {
        if ((await b.ev(`return location.pathname`)) === p) return;
        await sleep(250);
      }
      throw new Error(`không chuyển được sang ${p}`);
    };
    await go("/rewards");
    await sleep(1000);
    expect(await b.ev(`return !document.querySelector('[data-testid="ask-ai-panel"]') && !document.querySelector('[data-testid="mini-player"]')`), "trang /rewards vẫn còn ô hỏi / Mini-Player");
    await go(`/watch/${lesson.id}/quiz`);
    expect(await waitSel('[data-testid="ask-video-btn"]', 20000), "quay lại trang làm đề không thấy nút cạnh câu");
    await sleep(2500);
    expect(await b.ev(`return !document.querySelector('[data-testid="mini-player"]')`), "Mini-Player tự bật lại với video cũ");
    expect(await b.ev(`return !document.querySelector('[data-testid="ask-ai-panel"]')`), "ô hỏi tự bật lại");
    await b.ev(`document.querySelector('[data-testid="ask-video-btn"]').click()`);
    expect(await waitSel('[data-testid="ai-video-card"]', 15000), "bấm lại nút không ra thẻ video");
    const rect = await b.ev(`const r=document.querySelector('[data-testid="ai-video-card"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }`);
    await b.mouseClick(rect.x, rect.y);
    expect(await waitSel('[data-testid="mini-player"] [data-testid="youtube-player"]', 15000), "bấm thẻ lần nữa Mini-Player không mở");
    // Bấm lại đúng thẻ đang phát → vẫn là một Mini-Player, không lỗi
    await b.mouseClick(rect.x, rect.y);
    await sleep(500);
    expect((await b.ev(`return document.querySelectorAll('[data-testid="mini-player"]').length`)) === 1, "bấm lại thẻ sinh thêm Mini-Player");
    await b.ev(`document.querySelector('[data-testid="mini-player-close"]').click()`);
    await b.ev(`document.querySelector('[data-testid="ai-close"]').click()`);
    await sleep(300);
  });

  await step("Bài kiểm tra (EXAM) đang làm dở: API tắt nút và từ chối hỏi theo câu; nộp xong thì mở lại", async () => {
    await prisma.test.update({ where: { id: test.id }, data: { type: "EXAM" } });
    await prisma.studentAttempt.deleteMany({ where: { userId: student.id, testId: test.id } });
    const attempt = await prisma.studentAttempt.create({ data: { userId: student.id, testId: test.id } });
    try {
      const m = await b.ev(`const r = await fetch('/api/ai/question-map?testId=${test.id}'); return await r.json()`);
      expect(m.enabled === false && m.mapped.length === 0, `đang làm bài kiểm tra mà vẫn trả map: ${JSON.stringify(m)}`);
      const r = await b.ev(`const r = await fetch('/api/ai/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ source: 'button', questionId: ${JSON.stringify(q1.id)} }) }); return { status: r.status, body: await r.json() }`);
      expect(r.status === 403 && /nộp bài xong/.test(r.body.error || ""), `không chặn: ${JSON.stringify(r)}`);
      // Ô chat tự do trong giờ kiểm tra cũng bị chặn
      const c = await b.ev(`const r = await fetch('/api/ai/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ source: 'chat', text: 'Xét tính đơn điệu của hàm số' }) }); return { status: r.status, body: await r.json() }`);
      expect(c.status === 403 && /giờ làm bài kiểm tra/.test(c.body.error || ""), `ô chat không bị chặn trong giờ kiểm tra: ${JSON.stringify(c)}`);
      // Mở ô từ nút cạnh câu lúc này: hiện đúng lý do, không ghi "thầy chưa nối video"
      await b.ev(`window.dispatchEvent(new CustomEvent('tdk:ask-ai', { detail: { questionId: ${JSON.stringify(q1.id)}, label: 'Câu 1' } }))`);
      expect(await waitSel('[data-testid="ai-notice"]', 10000), "ô hỏi không hiện lý do bị chặn");
      const note = await b.ev(`return document.querySelector('[data-testid="ask-ai-panel"]').innerText`);
      expect(/kiểm tra/.test(note) && !/chưa nối video/.test(note), `nội dung ô sai: ${note.slice(0, 200)}`);
      await b.ev(`document.querySelector('[data-testid="ai-close"]').click()`);
      await prisma.studentAttempt.update({ where: { id: attempt.id }, data: { completedAt: new Date(), score: 5 } });
      const m2 = await b.ev(`const r = await fetch('/api/ai/question-map?testId=${test.id}'); return await r.json()`);
      expect(m2.mapped.length === 1, "nộp bài xong vẫn tắt nút");
    } finally {
      await prisma.studentAttempt.deleteMany({ where: { userId: student.id, testId: test.id } });
      await prisma.test.update({ where: { id: test.id }, data: { type: "HOMEWORK" } });
    }
  });

  await step("Không lỗi JS", async () => {
    expect(b.errors.length === 0, `lỗi JS: ${b.errors.slice(0, 3).join(" | ")}`);
    if (b.consoleErrors?.length) console.log("    console.error:", b.consoleErrors.slice(0, 3).join(" | ").slice(0, 600));
  });
  await b.close();

  await step("Gói ô hỏi không tải được (mất mạng / bản web vừa cập nhật): trang không sập, báo một dòng, nút nổi hiện lại", async () => {
    // Lần 1: tìm tệp JS chỉ tải khi mở ô hỏi
    const p = await openBrowser({ baseUrl: BASE_URL, token: await tokenFor(student), width: 1366, height: 900 });
    let lazy = [];
    try {
      await p.goto(`/courses/${course.id}`, /Khoá thử Hỏi AI/);
      for (let i = 0; i < 60 && !(await p.ev(`return !!document.querySelector('[data-testid="ask-ai-fab"]')`)); i++) await sleep(250);
      const before = await p.ev(`return performance.getEntriesByType('resource').map(e => e.name)`);
      await p.ev(`document.querySelector('[data-testid="ask-ai-fab"]').click()`);
      for (let i = 0; i < 60 && !(await p.ev(`return !!document.querySelector('[data-testid="ask-ai-panel"]')`)); i++) await sleep(250);
      const after = await p.ev(`return performance.getEntriesByType('resource').map(e => e.name)`);
      lazy = after.filter((u) => !before.includes(u) && /\.js(\?|$)/.test(u));
    } finally {
      await p.close();
    }
    expect(lazy.length > 0, "ô hỏi không còn được tải lười (không có tệp JS nào tải thêm khi mở)");
    // Lần 2: chặn đúng các tệp đó rồi bấm nút nổi
    const x = await openBrowser({ baseUrl: BASE_URL, token: await tokenFor(student), width: 1366, height: 900 });
    try {
      await x.send("Network.setBlockedURLs", { urls: lazy });
      await x.goto(`/courses/${course.id}`, /Khoá thử Hỏi AI/);
      for (let i = 0; i < 60 && !(await x.ev(`return !!document.querySelector('[data-testid="ask-ai-fab"]')`)); i++) await sleep(250);
      await x.ev(`document.querySelector('[data-testid="ask-ai-fab"]').click()`);
      let told = false;
      for (let i = 0; i < 60 && !told; i++) {
        told = /Không mở được Hỏi AI/.test(await x.ev(`return document.body.innerText`));
        if (!told) await sleep(250);
      }
      expect(told, "không báo lỗi tải ô hỏi");
      expect(/Khoá thử Hỏi AI/.test(await x.ev(`return document.body.innerText`)), "trang bị sập khi gói ô hỏi không tải được");
      expect(await x.ev(`return !!document.querySelector('[data-testid="ask-ai-fab"]') && !document.querySelector('[data-testid="ask-ai-panel"]')`), "nút nổi không hiện lại sau khi lỗi tải");
    } finally {
      await x.close();
    }
  });

  await step("Điện thoại 390 px: nút nổi chỉ còn biểu tượng; trang làm đề bấm thẻ → Mini-Player dính mép trên (cao ≥ 200 px), ô hỏi tự đóng, không rời trang", async () => {
    const m = await openBrowser({ baseUrl: BASE_URL, token: await tokenFor(student), width: 390, height: 844 });
    try {
      await m.goto(`/courses/${course.id}`, /Khoá thử Hỏi AI/);
      const wait = async (sel, ms = 15000) => {
        for (let i = 0; i < ms / 250; i++) {
          if (await m.ev(`return !!document.querySelector(${JSON.stringify(sel)})`)) return true;
          await sleep(250);
        }
        return false;
      };
      expect(await wait('[data-testid="ask-ai-fab"]'), "không thấy nút nổi trên điện thoại");
      const fab = await m.ev(`const r=document.querySelector('[data-testid="ask-ai-fab"]').getBoundingClientRect(); return { w: r.width, h: r.height }`);
      expect(fab.w <= 56 && fab.h >= 44, `nút nổi điện thoại phải là nút tròn ≥ 44 px: ${JSON.stringify(fab)}`);
      await m.goto(`/watch/${lesson.id}/quiz`, /C\.2/);
      expect(await wait('[data-testid="ask-video-btn"]'), "không thấy nút Xem thầy giảng");
      const btn = await m.ev(`const r=document.querySelector('[data-testid="ask-video-btn"]').getBoundingClientRect(); return { w: r.width, h: r.height }`);
      expect(btn.w >= 36 && btn.h >= 36, `nút cạnh câu quá nhỏ để bấm trên điện thoại: ${JSON.stringify(btn)}`);
      await m.ev(`document.querySelector('[data-testid="ask-video-btn"]').click()`);
      expect(await wait('[data-testid="ai-video-card"]'), "ô hỏi không ra thẻ video");
      const panel = await m.ev(`const r=document.querySelector('[data-testid="ask-ai-panel"]').getBoundingClientRect(); return { w: r.width, bottom: r.bottom, vh: innerHeight, vw: innerWidth }`);
      expect(panel.w === panel.vw && Math.abs(panel.bottom - panel.vh) <= 1, `ô hỏi điện thoại phải là bảng trượt đáy rộng hết màn: ${JSON.stringify(panel)}`);
      await m.screenshot(path.join(SHOTS, "mobile-quiz-panel.png"));
      const rect = await m.ev(`const r=document.querySelector('[data-testid="ai-video-card"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }`);
      await m.mouseClick(rect.x, rect.y);
      expect(await wait('[data-testid="mini-player"]', 10000), "Mini-Player không mở trên điện thoại");
      expect((await m.ev(`return location.pathname`)) === `/watch/${lesson.id}/quiz`, "rời trang làm đề");
      expect(await m.ev(`return !document.querySelector('[data-testid="ask-ai-panel"]')`), "ô hỏi không tự đóng (che video)");
      expect(await wait('[data-testid="mini-player"] [data-testid="youtube-player"]', 15000), "Mini-Player không có trình phát");
      const mp = await m.ev(`const r=document.querySelector('[data-testid="mini-player"]').getBoundingClientRect(); const p=document.querySelector('[data-testid="mini-player"] [data-testid="youtube-player"]').getBoundingClientRect(); return { top: r.top, w: r.width, vw: innerWidth, ph: p.height, pw: p.width }`);
      expect(mp.top === 0 && mp.w === mp.vw, `Mini-Player điện thoại phải dính mép trên, rộng hết màn: ${JSON.stringify(mp)}`);
      expect(mp.ph >= 200 && mp.pw >= 200, `trình phát < 200 px, YouTube không phát: ${JSON.stringify(mp)}`);
      await sleep(1500);
      await m.screenshot(path.join(SHOTS, "mobile-quiz-mini-player.png"));
      await m.ev(`document.querySelector('[data-testid="mini-player-close"]').click()`);
      await sleep(300);
      expect(await m.ev(`return !document.querySelector('[data-testid="mini-player"]')`), "Mini-Player không đóng");
      expect(m.errors.length === 0, `lỗi JS: ${m.errors.slice(0, 3).join(" | ")}`);
    } finally {
      await m.close();
    }
  });

  await step("Thầy: /teacher/ai-stats có menu, tổng quan, top câu (Câu 1), log gần nhất; đánh dấu 'gợi ý sai' lưu DB; lọc lớp", async () => {
    const t = await openBrowser({ baseUrl: BASE_URL, token: await tokenFor(teacher), width: 1366, height: 900 });
    try {
      await t.goto("/teacher/ai-stats", /Trợ lý AI — thống kê/);
      expect(await t.ev(`return !!document.querySelector('a[href="/teacher/ai-stats"]')`), "menu thầy không có Trợ lý AI");
      expect(await t.ev(`return !!document.querySelector('[data-testid="ai-stats"]')`), "không thấy trang thống kê");
      const top = await t.ev(`return document.querySelector('[data-testid="ai-top-questions"]')?.innerText || ''`);
      expect(/Câu 1/.test(top), `top câu thiếu Câu 1: ${top}`);
      const rows = await t.ev(`return document.querySelectorAll('[data-testid="ai-log-row"]').length`);
      expect(rows >= 3, `log gần nhất chỉ ${rows} dòng`);
      expect(!/youtu/i.test(await t.ev(`return document.querySelector('[data-testid="ai-stats"]').innerHTML`)), "lộ link YouTube trong thống kê");
      await t.ev(`document.querySelector('[data-testid="ai-flag-btn"]').click()`);
      const newest = await prisma.aiChatLog.findFirst({ where: { userId: student.id }, orderBy: { createdAt: "desc" } });
      let flagged = false;
      for (let i = 0; i < 40 && !flagged; i++) {
        flagged = (await prisma.aiChatLog.findUniqueOrThrow({ where: { id: newest.id } })).flagged;
        if (!flagged) await sleep(250);
      }
      expect(flagged, "chưa lưu cờ gợi ý sai");
      let btn = "";
      for (let i = 0; i < 40 && !/Gợi ý sai/.test(btn); i++) {
        btn = await t.ev(`return document.querySelector('[data-testid="ai-flag-btn"]').innerText`);
        if (!/Gợi ý sai/.test(btn)) await sleep(250);
      }
      expect(/Gợi ý sai/.test(btn), `nút không đổi trạng thái: ${btn}`);
      await t.goto(`/teacher/ai-stats?days=30&classId=${cls.id}`, /Trợ lý AI — thống kê/);
      expect((await t.ev(`return document.querySelectorAll('[data-testid="ai-log-row"]').length`)) >= 3, "lọc theo lớp mất log");
      await t.screenshot(path.join(SHOTS, "teacher-ai-stats.png"));
    } finally {
      await t.close();
    }
  });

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
  if (process.env.E2E_KEEP) console.log(`E2E_KEEP: giữ dữ liệu — student=${student.id} lesson=${lesson.id} q1=${q1.id} seg=${created[0].id}`);
  else await cleanup();
  await prisma.$disconnect();
}
console.log(`\nẢnh: ${SHOTS}`);
if (failed) {
  console.log(`\n${failed} bước lỗi`);
  process.exit(1);
}
