/**
 * App phụ huynh giai đoạn 2 trên trình duyệt thật: trang Phụ huynh của thầy (tạo mã, gỡ, đặt lại mật khẩu),
 * thẻ "Mã cho phụ huynh" ở Hồ sơ học sinh, Cài đặt app phụ huynh (admin), trang /p/{mã} và /privacy công khai.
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
const SHOTS = process.env.E2E_SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), "parents-shots-"));
fs.mkdirSync(SHOTS, { recursive: true });
const { PrismaClient } = require("@prisma/client");
const { hash } = require("bcryptjs");
const { encode } = await import(require.resolve("@auth/core/jwt"));
const prisma = new PrismaClient();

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
const expect = (cond, msg) => {
  if (!cond) throw new Error(msg);
};
const tag = `e2e-par-${Date.now()}`;
const PHONE = `09${String(Date.now()).slice(-8)}`;
const token = (u) => encode({ salt: "authjs.session-token", secret: process.env.AUTH_SECRET, token: { sub: u.id, email: u.email, name: u.name, role: u.role, isApproved: true, studentType: u.studentType }, maxAge: 3600 });

async function cleanupStale() {
  await prisma.parent.deleteMany({ where: { name: { startsWith: "e2e-par-" } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: "e2e-par-" } } });
  await prisma.studyClass.deleteMany({ where: { name: { startsWith: "e2e-par-" } } });
}
async function setup() {
  await cleanupStale();
  const cls = await prisma.studyClass.create({ data: { name: `${tag} lớp`, grade: 7 } });
  const teacher = await prisma.user.create({ data: { email: `${tag}-gv@test.local`, name: `${tag} Thầy`, role: "TEACHER", isApproved: true } });
  const admin = await prisma.user.create({ data: { email: `${tag}-admin@test.local`, name: `${tag} Admin`, role: "ADMIN", isApproved: true } });
  const student = await prisma.user.create({ data: { email: `${tag}-hs@test.local`, name: `${tag} An`, role: "STUDENT", isApproved: true, studentType: "OFFLINE", classId: cls.id, password: await hash("x", 4) } });
  const parent = await prisma.parent.create({ data: { name: `${tag} Mẹ`, phone: PHONE, passwordHash: await hash("matkhau123", 4) } });
  await prisma.parentLink.create({ data: { parentId: parent.id, studentId: student.id, relation: "Mẹ" } });
  await prisma.parentSession.create({ data: { parentId: parent.id, tokenHash: `${tag}-h`, prefix: "tdp_e2e", expiresAt: new Date(Date.now() + 86400000) } });
  return { cls, teacher, admin, student, parent };
}
async function cleanup() {
  await prisma.gameConfig.deleteMany({ where: { key: "parentApp" } }).catch(() => {});
  await prisma.parent.deleteMany({ where: { name: { startsWith: tag } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: tag } } });
  await prisma.studyClass.deleteMany({ where: { name: { startsWith: tag } } });
}

const d = await setup();
const savedConfig = await prisma.gameConfig.findUnique({ where: { key: "parentApp" } });
const tTok = await token(d.teacher);
{
  let res;
  try {
    res = await fetch(BASE_URL + "/teacher/parents", { headers: { cookie: `authjs.session-token=${tTok}` }, redirect: "manual" });
  } catch {
    await cleanup();
    console.error(`Không kết nối được ${BASE_URL} — hãy chạy server trước.`);
    process.exit(1);
  }
  if (res.status === 307 || res.status === 302) {
    await cleanup();
    console.error("Server không nhận token (AUTH_SECRET khác?)");
    process.exit(1);
  }
}

let b = await openBrowser({ baseUrl: BASE_URL, token: tTok });
let codeFromTeacher = "";
try {
  await step("Thầy: trang Phụ huynh hiện học sinh + phụ huynh (tên, quan hệ, SĐT che giữa)", async () => {
    await b.goto(`/teacher/parents?class=${d.cls.id}`, /Phụ huynh/i);
    const row = await b.ev(`return document.querySelector('[data-student="${d.student.id}"]')?.innerText || ''`);
    expect(/Mẹ/.test(row) && new RegExp(`${PHONE.slice(0, 3)}\\*\\*\\*${PHONE.slice(-3)}`).test(row), `dòng học sinh: ${row}`);
    expect(!row.includes(PHONE), "SĐT phải che giữa");
    await b.screenshot(path.join(SHOTS, "01-parents.png"), { fullPage: true });
  });

  await step("Thầy: Tạo mã → phiếu hiện mã 8 ký tự dạng XXXX-XXXX + QR; DB chỉ lưu băm; trang ghi 'có mã còn hạn'", async () => {
    await b.ev(`[...document.querySelectorAll('[data-student="${d.student.id}"] button')].find(e=>/Tạo mã/.test(e.innerText)).click()`);
    expect(await b.waitText(/Phiếu theo dõi việc học/i), "không hiện phiếu");
    codeFromTeacher = await b.ev(`return document.querySelector('[data-testid=slip-code]').innerText.trim()`);
    expect(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(codeFromTeacher) && !/[0O1IL]/.test(codeFromTeacher), `mã: ${codeFromTeacher}`);
    expect(await b.ev(`return !!document.querySelector('[data-testid=slip-dialog] svg')`), "thiếu QR");
    const rows = await prisma.parentLinkCode.findMany({ where: { studentId: d.student.id } });
    expect(rows.length === 1 && !JSON.stringify(rows).includes(codeFromTeacher.replace("-", "")), "DB phải chỉ lưu băm");
    await b.screenshot(path.join(SHOTS, "02-slip.png"));
    await b.click(/^Đóng$/);
    await sleep(1500);
    expect(/có mã còn hạn tới/.test(await b.text()), "không ghi 'có mã còn hạn'");
  });

  await step("Thầy: Đặt lại mật khẩu → mật khẩu tạm hiện một lần, phiên phụ huynh bị thu hồi", async () => {
    await b.ev(`[...document.querySelectorAll('[data-parent="${d.parent.id}"] button')].find(e=>/Đặt lại/.test(e.innerText)).click()`);
    expect(await b.waitText(/Mật khẩu tạm cho/), "không hiện hộp mật khẩu tạm");
    const tmp = await b.ev(`return document.querySelector('[data-testid=temp-password]').innerText.trim()`);
    expect(/^[A-Z2-9]{8}$/.test(tmp), `mật khẩu tạm: ${tmp}`);
    const p = await prisma.parent.findUniqueOrThrow({ where: { id: d.parent.id } });
    expect(p.mustChangePassword, "chưa bắt đổi mật khẩu");
    expect((await prisma.parentSession.count({ where: { parentId: d.parent.id, revokedAt: null } })) === 0, "phiên chưa thu hồi");
    await b.click(/Đã ghi lại/);
  });

  await step("Thầy: Gỡ phụ huynh → mất khỏi danh sách và DB", async () => {
    await b.ev(`[...document.querySelectorAll('[data-parent="${d.parent.id}"] button')].find(e=>/^Gỡ$/.test(e.innerText.trim())).click()`);
    await sleep(2500);
    expect((await prisma.parentLink.count({ where: { parentId: d.parent.id } })) === 0, "DB còn liên kết");
    expect(await b.waitText(/Chưa có phụ huynh/), "trang chưa cập nhật");
  });

  await step("Thầy: không lỗi JS, không tràn khung (máy tính / điện thoại)", async () => {
    expect(b.errors.length === 0, `lỗi JS: ${b.errors.join(" | ")}`);
    let pr = await b.layoutProblems();
    expect(pr.length === 0, `desktop: ${pr.join(" | ")}`);
    await b.setSize(390, 844);
    await sleep(500);
    pr = await b.layoutProblems();
    expect(pr.length === 0, `mobile: ${pr.join(" | ")}`);
    await b.screenshot(path.join(SHOTS, "03-parents-mobile.png"), { fullPage: true });
  });
} finally {
  await b.close();
}

// ---- Học sinh: Hồ sơ
b = await openBrowser({ baseUrl: BASE_URL, token: await token(d.student) });
try {
  await step("Học sinh: thẻ 'Mã cho phụ huynh' → Tạo mã hiện mã + hạn; mã cũ của thầy bị thu hồi", async () => {
    await b.goto("/profile", /Cài đặt tài khoản/i);
    await b.click(/Cài đặt tài khoản/);
    expect(await b.waitText(/Mã cho phụ huynh/i), "không thấy thẻ Mã cho phụ huynh trong tab Cài đặt tài khoản");
    await b.ev(`[...document.querySelectorAll('[data-testid=parent-link-card] button')].find(e=>/Tạo mã/.test(e.innerText)).click()`);
    expect(await b.waitText(/chỉ hiện lần này/), "không hiện mã");
    const code = await b.ev(`return document.querySelector('[data-testid=my-code] .font-mono').innerText.trim()`);
    expect(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(code), `mã: ${code}`);
    const active = await prisma.parentLinkCode.findMany({ where: { studentId: d.student.id, revokedAt: null, usedAt: null } });
    expect(active.length === 1, `mã còn hiệu lực: ${active.length} (mã của thầy phải bị thu hồi)`);
    expect(b.errors.length === 0, `lỗi JS: ${b.errors.join(" | ")}`);
    await b.screenshot(path.join(SHOTS, "04-profile.png"), { fullPage: true });
  });
} finally {
  await b.close();
}

// ---- Admin: cài đặt app
b = await openBrowser({ baseUrl: BASE_URL, token: await token(d.admin) });
try {
  await step("Admin: Cài đặt app phụ huynh — phiên bản sai bị chặn, lưu đúng → đọc lại đúng", async () => {
    await b.goto("/admin/settings", /Cài đặt app phụ huynh/);
    await b.fill("#pa-min", "1.2");
    expect(/dạng 1\.2\.3/.test(await b.text()), "không báo lỗi phiên bản");
    expect((await b.isDisabled(/Lưu cài đặt/)) === true, "nút Lưu phải khoá khi lỗi");
    await b.fill("#pa-min", "1.0.0");
    await b.fill("#pa-latest", "1.0.5");
    await b.fill("#pa-notice", "Nghỉ Tết 25/01–02/02");
    await b.click(/Lưu cài đặt/);
    expect(await b.waitText(/Đã lưu/), "không báo đã lưu");
    const row = await prisma.gameConfig.findUnique({ where: { key: "parentApp" } });
    expect(row?.value?.latestVersion === "1.0.5" && row?.value?.scheduleNotice === "Nghỉ Tết 25/01–02/02", `DB: ${JSON.stringify(row?.value)}`);
    expect(b.errors.length === 0, `lỗi JS: ${b.errors.join(" | ")}`);
    await b.screenshot(path.join(SHOTS, "05-settings.png"), { fullPage: true });
  });
} finally {
  await b.close();
}

// ---- Công khai: /p/{mã} và /privacy (không đăng nhập)
b = await openBrowser({ baseUrl: BASE_URL });
try {
  await step("/p/{mã}: không cần đăng nhập, hiện mã và cách tải app, KHÔNG hiện tên học sinh; mã sai thì không hiện ô mã", async () => {
    await b.goto(`/p/${codeFromTeacher.replace("-", "")}`, /Cài app/);
    const t = await b.text();
    expect(t.includes(codeFromTeacher), "không hiện mã");
    expect(!t.includes("An") || !t.includes(d.student.name), "lộ tên học sinh");
    expect(/Gọi thầy/.test(t) && /Bắt đầu/.test(t), "thiếu hướng dẫn");
    await b.setSize(390, 844);
    await sleep(400);
    const pr = await b.layoutProblems();
    expect(pr.length === 0, `mobile: ${pr.join(" | ")}`);
    await b.screenshot(path.join(SHOTS, "06-p-code.png"), { fullPage: true });
    await b.goto("/p/abc", /Cài app/);
    expect(!(await b.ev(`return !!document.querySelector('[data-testid=code]')`)), "mã sai vẫn hiện ô mã");
  });
  await step("/privacy công khai", async () => {
    await b.goto("/privacy", /Chính sách quyền riêng tư/);
    expect(/Xoá tài khoản/.test(await b.text()), "thiếu mục xoá tài khoản");
  });
} finally {
  await b.close();
  if (savedConfig) await prisma.gameConfig.upsert({ where: { key: "parentApp" }, create: { key: "parentApp", value: savedConfig.value }, update: { value: savedConfig.value } });
  await cleanup();
  await prisma.$disconnect();
}
console.log(`\nẢnh: ${SHOTS}`);
if (failed) {
  console.log(`\n${failed} bước lỗi`);
  process.exit(1);
}
console.log("\nTất cả bước đạt");
