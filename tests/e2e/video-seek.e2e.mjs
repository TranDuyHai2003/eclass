/**
 * E2E player tua giây (/watch/[lessonId]?t=): YouTube qua IFrame API phát từ đúng giây — Trợ lý AI GĐ 1
 * (docs/ai-reviews/ai-tim-bai/PLAN.md mục 6.1). Cần server đang chạy (BASE_URL), DB local và mạng ra youtube.com.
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
const SHOTS = process.env.E2E_SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), "video-seek-shots-"));
fs.mkdirSync(SHOTS, { recursive: true });
const { PrismaClient } = require("@prisma/client");
const { encode } = await import(require.resolve("@auth/core/jwt"));
const prisma = new PrismaClient();
const TAG = "e2e-video-seek-";
const VIDEO = "https://www.youtube.com/watch?v=aqz-KE-bpKQ"; // Big Buck Bunny (public, 10 phút)
const HW_ID = "dQw4w9WgXcQ";
const VIDEO_HW = `https://www.youtube.com/watch?v=${HW_ID}`;
const T = 30;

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
const student = await prisma.user.create({ data: { email: `${TAG}hs@test.local`, name: `${TAG}Học sinh`, role: "STUDENT", isApproved: true } });
const course = await prisma.course.create({
  data: {
    title: `${TAG}Khoá thử tua video`,
    userId: teacher.id,
    isPublished: true,
    chapters: { create: [{ title: "Chương 1", position: 0, isPublished: true, lessons: { create: [{ title: "Bài 1: Video có tua", position: 0, isPublished: true, type: "VIDEO", videoUrl: VIDEO, homeworkVideoUrl: VIDEO_HW }] } }] },
  },
  include: { chapters: { include: { lessons: true } } },
});
const lesson = course.chapters[0].lessons[0];
const token = await encode({ salt: "authjs.session-token", secret: process.env.AUTH_SECRET, token: { sub: student.id, role: "STUDENT", isApproved: true }, maxAge: 3600 });
const b = await openBrowser({ baseUrl: BASE_URL, token, width: 1366, height: 900 });

const waitReady = async () => {
  for (let i = 0; i < 60; i++) {
    const st = await b.ev(`const e=document.querySelector('[data-testid="youtube-player"]'); return e ? e.getAttribute('data-ready') : (document.querySelector('iframe[src*="youtube.com/embed"]') ? 'fallback' : null)`);
    if (st === "1" || st === "fallback") return st;
    await sleep(500);
  }
  return null;
};
/** Giây đang phát: YouTube gửi postMessage infoDelivery có currentTime cho trang cha khi bật enablejsapi */
const currentTime = async (ms) =>
  b.ev(`return await new Promise((res)=>{let t=null;const h=(e)=>{try{const d=typeof e.data==='string'?JSON.parse(e.data):e.data; if(d&&d.info&&typeof d.info.currentTime==='number') t=d.info.currentTime;}catch{}};window.addEventListener('message',h);setTimeout(()=>{window.removeEventListener('message',h);res(t)},${ms})})`);

try {
  await step(`?t=${T}: player YouTube qua IFrame API sẵn sàng, iframe có start=${T}`, async () => {
    await b.goto(`/watch/${lesson.id}?t=${T}`, /Bài 1: Video có tua/);
    const st = await waitReady();
    expect(st === "1", st === "fallback" ? "rơi về iframe thường (IFrame API không nạp được)" : "player không sẵn sàng sau 30 giây");
    const src = await b.ev(`return document.querySelector('[data-testid="youtube-player"] iframe')?.src || ''`);
    expect(/youtube\.com\/embed\/aqz-KE-bpKQ/.test(src), `iframe sai video: ${src}`);
    expect(/[?&]start=30(&|$)/.test(src), `iframe không có start=${T}: ${src}`);
    expect(/enablejsapi=1/.test(src), "iframe không bật jsapi");
    await b.screenshot(path.join(SHOTS, "watch-t30.png"));
  });

  await step(`Video phát từ giây ≥ ${T - 1} (không phải từ đầu)`, async () => {
    const t = await currentTime(6000);
    expect(t !== null, "không nhận được currentTime từ YouTube (trình duyệt chặn autoplay?)");
    expect(t >= T - 1, `đang ở giây ${t}, cần ≥ ${T - 1}`);
  });

  await step("?v=homework&t= dùng video chữa BTVN và vẫn tua; ?t= lạ bị bỏ qua", async () => {
    await b.goto(`/watch/${lesson.id}?v=homework&t=45`, /Hướng dẫn: Bài 1/);
    expect((await waitReady()) === "1", "player chữa BTVN không sẵn sàng");
    const src = await b.ev(`return document.querySelector('[data-testid="youtube-player"] iframe')?.src || ''`);
    expect(/[?&]start=45(&|$)/.test(src), `thiếu start=45: ${src}`);
    await b.goto(`/watch/${lesson.id}?t=abc`, /Bài 1: Video có tua/);
    expect((await waitReady()) === "1", "player không sẵn sàng với ?t=abc");
    const src2 = await b.ev(`return document.querySelector('[data-testid="youtube-player"] iframe')?.src || ''`);
    expect(!/[?&]start=/.test(src2) || /[?&]start=0(&|$)/.test(src2), `?t=abc lại thành start: ${src2}`);
  });

  await step("Đổi video cùng trang (bài giảng ?t=30 → bấm 'Video chữa BTVN' ở sidebar, không tải lại trang): player mới KHÔNG mang start=30 cũ", async () => {
    await b.goto(`/watch/${lesson.id}?t=30`, /Bài 1: Video có tua/);
    expect((await waitReady()) === "1", "player không sẵn sàng");
    // Sidebar mở chương thu gọn khi vào lần đầu → bấm tiêu đề chương hiện tại rồi bấm link (Link của Next → điều hướng client)
    await b.ev(`document.querySelector('button[data-current-chapter][aria-expanded="false"]')?.click()`);
    let clicked = false;
    for (let i = 0; i < 20 && !clicked; i++) {
      clicked = await b.ev(`const a=document.querySelector('a[href="/watch/${lesson.id}?v=homework"]'); if(!a) return false; a.click(); return true`);
      if (!clicked) await sleep(250);
    }
    expect(clicked, "không thấy link 'Video chữa BTVN' ở sidebar");
    let src = "";
    for (let i = 0; i < 60; i++) {
      src = await b.ev(`return document.querySelector('[data-testid="youtube-player"] iframe')?.src || ''`);
      if (src.includes(HW_ID)) break;
      await sleep(500);
    }
    expect(src.includes(HW_ID), `player chưa đổi sang video chữa BTVN: ${src}`);
    expect(!/[?&]start=30(&|$)/.test(src), `video chữa BTVN bị phát từ giây 30 của bài giảng: ${src}`);
    expect(!/[?&]autoplay=1/.test(src), `video chữa BTVN tự phát dù không có ?t=: ${src}`);
  });

  await step("Không lỗi JS khi tải trang", async () => {
    expect(b.errors.length === 0, `lỗi JS: ${b.errors.slice(0, 3).join(" | ")}`);
  });
} finally {
  await b.close();
  await cleanup();
  await prisma.$disconnect();
}
console.log(`\nẢnh: ${SHOTS}`);
if (failed) {
  console.log(`\n${failed} bước lỗi`);
  process.exit(1);
}
