/**
 * E2E thang bài học ở danh sách "Nội dung khoá học" (/watch/[lessonId]): mở tại chỗ, mỗi lúc một bài,
 * đúng việc / điểm / hạn nộp / đường dẫn, không tràn ở 320–1920px. Cần server và DB local; tự tạo, tự xoá dữ liệu thử.
 */
import { createRequire } from "module";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath, pathToFileURL } from "url";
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
const SHOTS = process.env.E2E_SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), "thang-shots-"));
fs.mkdirSync(SHOTS, { recursive: true });
const { PrismaClient } = require("@prisma/client");
const { encode } = await import(pathToFileURL(require.resolve("@auth/core/jwt")).href);
const prisma = new PrismaClient();
const TAG = "e2e-thang-";

let failed = 0;
const results = [];
async function step(name, fn) {
  try {
    await fn();
    results.push(`✔ ${name}`);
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
const teacher = await prisma.user.create({ data: { email: `${TAG}gv@test.local`, name: `${TAG}Thầy`, role: "TEACHER", isApproved: true } });
const lop = await prisma.studyClass.create({ data: { name: `${TAG}10` } });
const student = await prisma.user.create({ data: { email: `${TAG}hs@test.local`, name: `${TAG}Học sinh`, role: "STUDENT", isApproved: true, classId: lop.id } });
const day = (n) => new Date(Date.now() + n * 86_400_000);
const de = (title, n, more = {}) => ({ create: { title, pdfUrl: "x.pdf", duration: 45, ...more, sections: { create: [{ name: "I", questions: { create: Array.from({ length: n }, (_, position) => ({ position, correctAnswer: "A" })) } }] } } });
const files = (...names) => ({ create: names.map((name) => ({ name, type: "application/pdf", url: `https://cdn.teacherduc.me/${name}` })) });
const V = "https://www.youtube.com/watch?v=jNQXAC9IVRw";
const LONG = "BÀI 2.2 - HÀM SỐ BẬC HAI: GTLN, GTNN & TOÁN THỰC TẾ PARABOL, ĐỒ THỊ HÀM SỐ BẬC HAI (BUỔI 2 - 26/12)";
const course = await prisma.course.create({
  data: {
    title: `${TAG}Toán 10`, userId: teacher.id, isPublished: true,
    chapters: { create: [{ title: "CHƯƠNG 6 (ĐẠI): HÀM SỐ, ĐỒ THỊ VÀ ỨNG DỤNG", position: 0, isPublished: true, lessons: { create: [
      { title: "BÀI 2 - ĐỒ THỊ HÀM SỐ BẬC HAI", videoUrl: V, homeworkVideoUrl: V, hasHomework: true, attachments: files("a.pdf"), test: de("BTVN 2", 22, { dueDate: day(-3) }) },
      { title: LONG, videoUrl: V, homeworkVideoUrl: V, hasHomework: true, attachments: files("b.pdf"), test: de("BTVN 2.2", 26, { dueDate: day(-30) }) },
      { title: "BÀI 3 - DẤU CỦA TAM THỨC BẬC HAI", videoUrl: V, test: de("BTVN 3", 10, { dueDate: day(-2) }) },
      { title: "BUỔI 9 - ÔN TẬP", type: "DOCUMENT", attachments: files("c.pdf", "d.pdf"), test: de("BTVN 9", 5, { dueDate: day(-20) }) },
      { title: "KIỂM TRA 45 PHÚT", type: "QUIZ", test: de("KT", 12) },
      { title: "(BTVN) ĐỀ TỔNG ÔN", type: "DOCUMENT", test: de("Đề tự luận", 3) },
      { title: "BÀI 7 - ĐỌC THÊM", type: "DOCUMENT" },
    ].map((l, position) => ({ position, isPublished: true, ...l })) } }] },
  },
  include: { chapters: { include: { lessons: { orderBy: { position: "asc" }, include: { test: true } } } } },
});
const L = course.chapters[0].lessons;
await prisma.testDeadline.create({ data: { testId: L[1].test.id, classId: lop.id, dueDate: day(1) } }); // hạn riêng của lớp thắng hạn chung đã qua
await prisma.studentAttempt.create({ data: { userId: student.id, testId: L[0].test.id, score: 4, startedAt: day(-2), completedAt: day(-2) } });
const moi = await prisma.studentAttempt.create({ data: { userId: student.id, testId: L[0].test.id, score: 8.5, startedAt: day(-1), completedAt: day(-1) } });
await prisma.studentAttempt.create({ data: { userId: student.id, testId: L[5].test.id, score: null, completedAt: day(-1) } });
await prisma.studentAttempt.create({ data: { userId: teacher.id, testId: L[2].test.id, score: 10, completedAt: day(-1) } }); // bài của người khác không được lẫn vào
await prisma.progress.create({ data: { userId: student.id, lessonId: L[0].id, isCompleted: true } });
const token = await encode({ salt: "authjs.session-token", secret: process.env.AUTH_SECRET, token: { sub: student.id, role: "STUDENT", isApproved: true }, maxAge: 3600 });

const b = await openBrowser({ baseUrl: BASE_URL, token, width: 390, height: 844 });
const card = (i) => `document.querySelector('[data-lesson="${L[i].id}"]')`;
const text = (i) => b.ev(`return ${card(i)}?.innerText.replace(/\\s+/g," ") || ""`);
const opened = () => b.ev(`return [...document.querySelectorAll('[data-lesson]')].filter(e=>e.querySelector('button[aria-expanded="true"]')).map(e=>e.dataset.lesson)`);
const tap = async (i) => { await b.ev(`${card(i)}.querySelector("button").click(); return 1`); await sleep(700); };
const rungs = (i) => b.ev(`return [...${card(i)}.querySelectorAll("a,button")].slice(1).map(e=>[e.innerText.replace(/\\s+/g," ").trim(), e.getAttribute("href")])`);
const openChapter = async () => { await b.ev(`document.querySelector('[data-current-chapter]').click(); return 1`); await sleep(500); };
const at = `/watch/${L[2].id}`;

try {
  await step("Mới vào: chương đóng; mở chương thì chỉ bài đang học mở", async () => {
    await b.goto(at, /DẤU CỦA TAM THỨC/);
    await sleep(800);
    expect((await b.ev(`return document.querySelectorAll('[data-lesson]').length`)) === 0, "chương tự mở sẵn");
    await openChapter();
    expect(String(await opened()) === L[2].id, `bài mở: ${await opened()}`);
  });
  await step("Dòng nhỏ đúng: điểm mới nhất, hạn riêng của lớp, quá hạn, quá hạn lâu thì thôi, chờ chấm", async () => {
    const want = [/Đã làm, 8,5 điểm/, /Hạn nộp ngày mai/, /Đang học · Quá hạn/, /BUỔI 9 - ÔN TẬP Bài tập$/, /Bài kiểm tra$/, /Đã nộp, chờ chấm/, /^7 ĐỌC THÊM Tài liệu$/];
    for (let i = 0; i < want.length; i++) { const t = await text(i); expect(want[i].test(i === 2 ? t : t.trim()), `bài ${i}: ${t}`); }
  });
  await step("Bấm bài khác: bài cũ tự đóng, vẫn ở trang cũ, đủ 5 việc đúng đường dẫn", async () => {
    await tap(1);
    expect(String(await opened()) === L[1].id, "bài cũ chưa đóng");
    expect((await b.ev("return location.pathname")) === at, "bấm đầu bài mà bị chuyển trang");
    const r = await rungs(1), p = `/watch/${L[1].id}`;
    expect(JSON.stringify(r.map((x) => x[1])) === JSON.stringify([p, "https://cdn.teacherduc.me/b.pdf", `${p}/quiz`, `${p}?v=homework`, null]), JSON.stringify(r));
    expect(/Làm bài tập 26 câu Làm ngay/.test(r[2][0]), r[2][0]);
    await tap(1);
    expect((await opened()).length === 0, "bấm lần nữa không đóng");
  });
  await step("Bài đã nộp: bậc bài tập hiện điểm và mở đúng lượt mới nhất", async () => {
    await tap(0);
    const r = await rungs(0);
    expect(r[2][0] === "Làm bài tập 8,5 điểm" && r[2][1] === `/watch/${L[0].id}/results/${moi.id}`, JSON.stringify(r[2]));
    expect(/Xem lại/.test(r[0][0]), r[0][0]);
  });
  await step("Nhiều tài liệu đều mở được; bài kiểm tra vào trang dặn dò; bài trống vẫn có lối vào", async () => {
    await tap(3);
    let r = await rungs(3);
    expect(r[0][1] === `/watch/${L[3].id}` && r[1][1].endsWith("/d.pdf") && r.length === 3, JSON.stringify(r));
    await tap(4);
    r = await rungs(4);
    expect(r.length === 1 && r[0][1] === `/watch/${L[4].id}`, JSON.stringify(r));
    await tap(6);
    r = await rungs(6);
    expect(r.length === 1 && /Vào trang bài học/.test(r[0][0]), JSON.stringify(r));
  });
  await step("Bấm bài ở dưới khi bài trên đang mở: đầu bài vẫn nằm trong màn hình", async () => {
    await tap(0); await sleep(300);
    await b.ev(`${card(1)}.scrollIntoView({block:"start"}); return 1`); await sleep(500);
    await tap(1); await sleep(900);
    const y = await b.ev(`return ${card(1)}.getBoundingClientRect().top`);
    expect(y > 40 && y < 800, `đầu bài ở ${y}px`);
  });
  await step("Nút Nộp bài chữa mở khung chọn tệp ngay tại chỗ", async () => {
    await b.ev(`[...${card(1)}.querySelectorAll("button")].find(e=>/Nộp bài chữa/.test(e.innerText)).click(); return 1`); await sleep(400);
    expect(await b.ev(`return !!${card(1)}.querySelector('input[type=file]')`), "không có ô chọn tệp");
  });
  for (const w of [320, 390, 768, 1366, 1920]) await step(`Không tràn, không cắt chữ ở ${w}px; nút cao từ 44px`, async () => {
    await b.setSize(w, w < 768 ? 844 : 900);
    await b.goto(at, /DẤU CỦA TAM THỨC/); await sleep(700);
    if (!(await b.ev(`return document.querySelectorAll('[data-lesson]').length`))) await openChapter();
    if (!(await opened()).includes(L[1].id)) await tap(1);
    const probs = await b.layoutProblems();
    expect(!probs.length, probs.join("\n    "));
    const h = await b.ev(`return Math.min(...[...document.querySelectorAll('[data-lesson] a,[data-lesson] button')].map(e=>e.getBoundingClientRect().height))`);
    expect(h >= 44, `nút thấp nhất ${h}px`);
    // CSS chung của web từng đè mất lề, viền, nền của thẻ
    const css = await b.ev(`const g=(e)=>getComputedStyle(e), c=${card(1)}, r=[...c.querySelectorAll("a,button")].slice(1); return [g(c).borderTopWidth, r[0].getBoundingClientRect().left-c.getBoundingClientRect().left, ...r.map(e=>g(e).paddingLeft+(g(e).backgroundColor==="rgba(0, 0, 0, 0)"&&g(e).backgroundImage==="none"?" mất nền":"")+(g(e).borderTopLeftRadius==="0px"?" vuông góc":""))]`);
    expect(parseFloat(css[0]) > 0 && css[1] > 8 && css.slice(2).every((x) => x === "10px"), `mất lề / viền / nền: ${css}`);
    await b.ev(`document.querySelector('[data-panel="curriculum"]').scrollIntoView(); return 1`); await sleep(300);
    await b.screenshot(path.join(SHOTS, `thang-${w}.png`));
  });
  await step("Bấm Video bài giảng mở đúng bài, không lỗi JavaScript", async () => {
    await b.ev(`${card(1)}.querySelector("a").click(); return 1`);
    for (let i = 0; i < 40 && (await b.ev("return location.pathname")) !== `/watch/${L[1].id}`; i++) await sleep(300);
    expect((await b.ev("return location.pathname")) === `/watch/${L[1].id}`, "không sang bài");
    expect(!b.errors.length, b.errors.join("\n    "));
  });
} finally {
  await b.close();
  await cleanup();
  await prisma.$disconnect();
}
console.log(`\n${results.length}/${results.length + failed} bước đạt. Ảnh chụp: ${SHOTS}`);
process.exit(failed ? 1 : 0);
