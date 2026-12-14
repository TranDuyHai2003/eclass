/**
 * App phụ huynh trên trình duyệt thật: trang Phụ huynh của thầy (thêm phụ huynh bằng số điện thoại, đăng xuất các máy, gỡ —
 * PLAN-dang-nhap-sdt), Cài đặt app phụ huynh (admin), trang /p/{mã} (phiếu cũ) và /privacy công khai.
 */
import { createRequire } from "module";
import crypto from "crypto";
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
const PHONE2 = `07${String(Date.now()).slice(-8)}`;
const hex = () => crypto.randomBytes(32).toString("hex");
const SAMSUNG = hex();
const OPPO = hex();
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
  await prisma.parentSession.create({ data: { parentId: parent.id, tokenHash: `${tag}-h`, prefix: "tdp_e2e", deviceName: "Samsung A12", deviceHash: SAMSUNG, expiresAt: new Date(Date.now() + 86400000) } });
  // Máy Oppo: mẹ từng mở app phụ huynh (đã bị thu hồi), rồi An đăng nhập tài khoản học sinh → bị chặn, thầy thấy cảnh báo + Bỏ chặn
  await prisma.parentSession.create({ data: { parentId: parent.id, tokenHash: `${tag}-h2`, prefix: "tdp_e2e2", deviceName: "Oppo A57", deviceHash: OPPO, revokedAt: new Date(), expiresAt: new Date(Date.now() + 86400000) } });
  await prisma.studentDeviceMark.create({ data: { deviceHash: OPPO, userId: student.id, deviceName: "Oppo A57" } });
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
try {
  await step("Thầy: trang Phụ huynh hiện học sinh + phụ huynh (tên, quan hệ, SĐT che giữa)", async () => {
    await b.goto(`/teacher/parents?class=${d.cls.id}`, /Phụ huynh/i);
    const row = await b.ev(`return document.querySelector('[data-student="${d.student.id}"]')?.innerText || ''`);
    expect(/Mẹ/.test(row) && new RegExp(`${PHONE.slice(0, 3)}\\*\\*\\*${PHONE.slice(-3)}`).test(row), `dòng học sinh: ${row}`);
    expect(!row.includes(PHONE), "SĐT phải che giữa");
    await b.screenshot(path.join(SHOTS, "01-parents.png"), { fullPage: true });
  });

  await step("Thầy: Thêm phụ huynh bằng số điện thoại → số sai báo rõ; số đúng → tài khoản không mật khẩu + liên kết; dòng hiện 'Chưa đăng nhập app'", async () => {
    await b.ev(`document.querySelector('[data-student="${d.student.id}"] [data-testid=add-parent]').click()`);
    expect(await b.waitText(/Thêm phụ huynh cho/), "không mở hộp thêm phụ huynh");
    await b.fill("[data-testid=add-parent-phone]", "091234");
    await b.ev(`document.querySelector('[data-testid=add-parent-dialog] button[type=submit]').click()`);
    expect(await b.waitText(/cần đủ 10 số/), "số sai không báo");
    await b.fill("[data-testid=add-parent-phone]", PHONE2);
    await b.fill("[data-testid=add-parent-relation]", "Bố");
    await b.fill("[data-testid=add-parent-name]", `${tag} Bố`);
    await b.screenshot(path.join(SHOTS, "02-add-parent.png"));
    await b.ev(`document.querySelector('[data-testid=add-parent-dialog] button[type=submit]').click()`);
    expect(await b.waitText(/gõ số điện thoại này là vào/), "không báo đã thêm");
    await sleep(1500);
    const np = await prisma.parent.findUnique({ where: { phone: PHONE2 }, include: { links: true } });
    expect(np && np.passwordHash === null && np.links.length === 1 && np.links[0].studentId === d.student.id && np.links[0].relation === "Bố", `DB: ${JSON.stringify(np)}`);
    const row = await b.ev(`return document.querySelector('[data-parent="${np.id}"]')?.innerText || ''`);
    expect(/Chưa đăng nhập app/.test(row), `dòng phụ huynh mới: ${row}`);
  });

  await step("Thầy: máy vừa đăng nhập học sinh vừa dùng số phụ huynh → cảnh báo vàng ở học sinh; Bỏ chặn máy → xoá dấu máy, cảnh báo mất", async () => {
    const warn = await b.ev(`return document.querySelector('[data-student="${d.student.id}"] [data-testid=shared-device]')?.innerText || ''`);
    expect(/Oppo A57/.test(warn) && /đang bị chặn/.test(warn) && new RegExp(`${tag} Mẹ`).test(warn), `cảnh báo: ${warn}`);
    await b.screenshot(path.join(SHOTS, "02b-shared-device.png"));
    await b.ev(`document.querySelector('[data-student="${d.student.id}"] [data-testid=unblock-device]').click()`);
    expect(await b.waitText(/Đã bỏ chặn/), "không báo đã bỏ chặn");
    expect((await prisma.studentDeviceMark.count({ where: { deviceHash: OPPO } })) === 0, "DB còn dấu máy");
    await sleep(1500);
    expect(!(await b.ev(`return !!document.querySelector('[data-student="${d.student.id}"] [data-testid=shared-device]')`)), "cảnh báo chưa mất");
  });

  await step("Thầy: phụ huynh đang dùng app → 'Đang dùng app trên 1 máy · Samsung A12 (hôm nay)'; Đăng xuất các máy → phiên bị thu hồi", async () => {
    const row = await b.ev(`return document.querySelector('[data-parent="${d.parent.id}"]')?.innerText || ''`);
    expect(/Đang dùng app trên 1 máy/.test(row) && /Samsung A12 \(hôm nay\)/.test(row), `dòng: ${row}`);
    await b.ev(`document.querySelector('[data-parent="${d.parent.id}"] [data-testid=logout-devices]').click()`);
    expect(await b.waitText(/Đã đăng xuất các máy/), "không báo đã đăng xuất");
    expect((await prisma.parentSession.count({ where: { parentId: d.parent.id, revokedAt: null } })) === 0, "phiên chưa thu hồi");
    await sleep(1500);
    expect(/Chưa đăng nhập app/.test(await b.ev(`return document.querySelector('[data-parent="${d.parent.id}"]')?.innerText || ''`)), "dòng chưa cập nhật");
  });

  await step("Thầy: Gỡ phụ huynh → mất khỏi danh sách và DB", async () => {
    await b.ev(`[...document.querySelectorAll('[data-parent="${d.parent.id}"] button')].find(e=>/^Gỡ$/.test(e.innerText.trim())).click()`);
    await sleep(2500);
    expect((await prisma.parentLink.count({ where: { parentId: d.parent.id } })) === 0, "DB còn liên kết");
    expect(!(await b.ev(`return !!document.querySelector('[data-parent="${d.parent.id}"]')`)), "trang chưa cập nhật");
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
  await step("/p/{mã} (QR phiếu cũ): không cần đăng nhập, hướng dẫn tải app rồi gõ số điện thoại; không nhắc mã, không lộ tên học sinh", async () => {
    await b.goto(`/p/K7MX4P2Q`, /Cài app/);
    const t = await b.text();
    expect(!t.includes("K7MX"), "vẫn nhắc mã cũ");
    expect(!t.includes(d.student.name), "lộ tên học sinh");
    expect(/Gọi thầy/.test(t) && /gõ số điện thoại/.test(t), "thiếu hướng dẫn");
    await b.setSize(390, 844);
    await sleep(400);
    const pr = await b.layoutProblems();
    expect(pr.length === 0, `mobile: ${pr.join(" | ")}`);
    await b.screenshot(path.join(SHOTS, "06-p-code.png"), { fullPage: true });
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
