/**
 * E2E trang /ranking (Hunter lớp offline): thầy xem tổng quát rồi mở lớp; khách, học sinh bị chuyển đi và phản hồi không có tên em nào.
 * Cần server đang chạy (BASE_URL) và DB local. Tự tạo, tự xoá dữ liệu giả. SHOTS=<thư mục> để lưu ảnh.
 */
import { createRequire } from "module";
import path from "path";
import { fileURLToPath } from "url";
import { openBrowser, sleep } from "./cdp.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(path.join(root, "package.json"));
require(path.join(root, "tests/setup/load-env.cjs")).loadEnv(path.join(root, ".env"));
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(process.env.CUSTOM_DATABASE_URL || "")) {
  console.error("Từ chối chạy: DB không phải local");
  process.exit(1);
}
const { PrismaClient } = require("@prisma/client");
const { encode } = await import("file:///" + require.resolve("@auth/core/jwt").replace(/\\/g, "/"));
const prisma = new PrismaClient();
const baseUrl = process.env.BASE_URL || "http://localhost:3000";
const shots = process.env.SHOTS;
const TAG = "e2e-hunter-offline";
const token = (u) => encode({ salt: "authjs.session-token", secret: process.env.AUTH_SECRET, token: { sub: u.id, role: u.role, isApproved: true, name: u.name }, maxAge: 3600 });

let failed = 0;
const check = (name, ok, extra = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "✔" : "✘"} ${name}${ok ? "" : ` ${extra}`}`);
};
const wipe = async () => {
  await prisma.test.deleteMany({ where: { description: TAG } });
  await prisma.user.deleteMany({ where: { email: { startsWith: TAG } } });
  await prisma.studyClass.deleteMany({ where: { name: { startsWith: "Giả " } } });
};
const user = (key, name, data = {}) => prisma.user.create({ data: { email: `${TAG}-${key}@test.local`, name, role: "STUDENT", isApproved: true, studentType: "OFFLINE", ...data } });

// Độ khó chung của 8 đề giả và độ lệch của từng em so với mức của mình
const HARD = [0, 0.3, -0.4, 0.2, -0.8, 0.1, -1.2, 0];
const WOBBLE = [0, 0.25, -0.25, 0.25, 0, -0.25, 0.25, 0];
const NAMES = ["An", "Bình", "Chi", "Dũng", "Giang", "Hà", "Khôi", "Linh", "Minh", "Ngọc Phương Thảo", "Oanh", "Phúc"];
const MOVE = { 1: [-1.5, -2, -2.5], 4: [-1.25, -1, -1.5], 7: [1.5, 1.25, 1.75] };
async function seedClass(name, grade, size, tests, move = MOVE) {
  const cls = await prisma.studyClass.create({ data: { name, grade } });
  const ids = [];
  for (let i = 0; i < tests; i++) ids.push((await prisma.test.create({ data: { pdfUrl: "gia.pdf", duration: 45, title: `Đề giả số ${i + 1}`, description: TAG, createdAt: new Date(Date.now() - (tests - i) * 5 * 86_400_000) } })).id);
  const rows = [];
  for (let k = 0; k < size; k++) {
    const s = await user(`${grade}-${name.replace(/\W/g, "")}-${k}`, `Giả ${NAMES[k]}`, { classId: cls.id });
    const base = 5.5 + ((k * 7) % 8) * 0.5;
    ids.forEach((testId, i) => {
      if (k === size - 1 && i < tests - 2) return; // em cuối mới vào lớp, ít bài
      const shift = i >= tests - 3 ? (move[k]?.[i - tests + 3] ?? 0) : 0;
      const score = Math.round(Math.max(0, Math.min(10, base + HARD[i] + WOBBLE[(i + k) % 8] + shift)) * 4) / 4;
      rows.push({ testId, userId: s.id, score, completedAt: new Date(Date.now() - (tests - i) * 5 * 86_400_000 + k * 60_000) });
    });
  }
  await prisma.studentAttempt.createMany({ data: rows });
  return cls;
}

const open = [];
try {
  await wipe();
  const cls = await seedClass("Giả 12A", 12, 12, 8);
  await seedClass("Giả 11A", 11, 10, 8, { 2: [1.5, 1.5, 2], 5: [1.25, 1.5, 1], 8: [-2, -1.5, -2] });
  const few = await seedClass("Giả 10", 10, 8, 4);
  await user("on", "Giả Trực Tuyến", { classId: cls.id, studentType: "ONLINE" });
  await user("chua", "Giả Chưa Duyệt", { classId: cls.id, isApproved: false });
  await user("demo", "Giả Dùng Thử", { classId: cls.id, isDemo: true });
  const teacher = await user("gv", "Thầy Thử", { role: "TEACHER" });
  const admin = await user("ad", "Quản Trị Thử", { role: "ADMIN" });
  const student = await prisma.user.findFirst({ where: { classId: cls.id, name: "Giả An" } });
  const names = (await prisma.user.findMany({ where: { email: { startsWith: TAG }, role: "STUDENT", NOT: { name: student.name } }, select: { name: true } })).map((u) => u.name);
  const classUrl = `/ranking?lop=${cls.id}`;

  for (const [who, u, to] of [["khách", null, "/login"], ["học sinh", student, "/"]]) {
    const cookie = u ? `authjs.session-token=${await token(u)}` : "";
    for (const url of ["/ranking", classUrl]) {
      for (const headers of [{ cookie }, { cookie, RSC: "1" }]) {
        const res = await fetch(baseUrl + url, { headers, redirect: "manual" });
        const body = await res.text();
        const leak = names.filter((n) => body.includes(n));
        // Yêu cầu RSC: Next trả 200, lệnh chuyển trang nằm trong nội dung
        const moved = headers.RSC ? body.includes(`NEXT_REDIRECT;replace;${to};307`) : res.status === 307 && new URL(res.headers.get("location"), baseUrl).pathname === to;
        check(`${who} mở ${url.split("=")[0]}${headers.RSC ? " (RSC)" : ""}: chuyển về ${to}, không có tên em nào`, leak.length === 0 && names.length > 20 && moved, `${res.status} ${res.headers.get("location")} ${leak} ${body.slice(-200)}`);
      }
    }
  }

  for (const [who, u] of [["thầy", teacher], ["quản trị", admin]]) {
    const res = await fetch(baseUrl + classUrl, { headers: { cookie: `authjs.session-token=${await token(u)}` } });
    const body = await res.text();
    check(`${who} xem được lớp; không có em online, chưa duyệt, dùng thử`, body.includes("Giả Bình") && !/Trực Tuyến|Chưa Duyệt|Dùng Thử/.test(body));
  }

  for (const [size, width, height] of [["390", 390, 844], ["may-tinh", 1440, 900]]) {
    const s = await openBrowser({ baseUrl, width, height, token: await token(teacher) });
    open.push(s);
    const settle = async (name) => {
      await sleep(1200);
      check(`${size} ${name}: không tràn, không lỗi`, (await s.layoutProblems()).length === 0 && s.errors.length === 0, [...(await s.layoutProblems()), ...s.errors].join(" | ").slice(0, 400));
      if (shots) await s.screenshot(path.join(shots, `${name}-${size}.png`), { fullPage: true });
    };
    await s.goto("/ranking", /Đi xuống/);
    await settle("tong-quat");
    const text = await s.text();
    check(`${size}: bỏ hạng, điểm thợ săn, quy tắc rank, cứu trợ, bứt phá`, !/SSS|thợ săn|quy tắc rank|cứu trợ|bứt phá|hạng/i.test(text.replace(/Bảng Vàng.*/g, "")), text.slice(0, 300));
    await s.ev(`document.querySelector('a[href="${classUrl}"]').click()`);
    for (let i = 0; i < 60 && !(await s.ev(`return !!document.querySelector("[data-trend]")`)); i++) await sleep(250);
    await settle("lop");
    const cards = await s.ev(`return [...document.querySelectorAll("[data-trend]")].map((e) => e.dataset.trend + " " + e.querySelector("p").innerText)`);
    check(`${size}: bấm lớp mở đúng lớp, em đi xuống đứng đầu`, cards.length === 12 && cards[0] === "down Giả Bình" && cards[1] === "down Giả Giang" && cards.some((c) => c === "up Giả Linh") && cards.at(-1) === "few Giả Phúc", cards.join(", "));
    await s.ev(`const c = document.querySelector('[data-trend] [role="group"]'); c.focus(); c.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })); return 1`);
    await sleep(200);
    check(`${size}: đọc được điểm thô từng đề trên thẻ`, /Điểm 6,5 · Đề giả số 8/.test(await s.ev(`return document.querySelector("[data-trend]").innerText`)));
    await s.ev(`window.__x = null; const make = URL.createObjectURL; URL.createObjectURL = (b) => { b.arrayBuffer().then((a) => { window.__x = btoa(String.fromCharCode(...new Uint8Array(a))); }); return make.call(URL, b); }; HTMLAnchorElement.prototype.click = () => {}; [...document.querySelectorAll("button")].find((b) => b.innerText.includes("Xuất Excel")).click(); return 1`);
    let file = null;
    for (let i = 0; i < 60 && !file; i++) { await sleep(250); file = await s.ev("return window.__x"); }
    const wb = new (require("exceljs").Workbook)();
    if (file) await wb.xlsx.load(Buffer.from(file, "base64"));
    const sheet = wb.worksheets[0];
    check(`${size}: Excel có 12 em offline, đủ 8 bài, không có hạng`, sheet?.rowCount === 13 && sheet.columnCount === 13 && sheet.getCell("A2").value === "Giả Bình" && sheet.getCell("B2").value === "Đi xuống" && !/hạng|rank/i.test(sheet.getRow(1).values.join(" ")));
    await s.goto(`/ranking?lop=${few.id}`, /Chưa đủ bài/);
    await settle("lop-it-bai");
  }
} finally {
  for (const s of open) await s.close();
  await wipe();
  await prisma.$disconnect();
}
console.log(failed ? `${failed} mục hỏng` : "Đạt hết");
process.exit(failed ? 1 : 0);
