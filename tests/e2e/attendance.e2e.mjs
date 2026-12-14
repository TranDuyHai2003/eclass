/**
 * Luồng điểm danh + lịch học của thầy trên trình duyệt thật (Chrome headless) — PLAN app phụ huynh mục 11.2.
 * Cần server đang chạy (BASE_URL, mặc định http://localhost:3000) và DB local. Tự tạo lớp / thầy / học sinh thử, chạy xong tự dọn.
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
const SHOTS = process.env.E2E_SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), "attendance-shots-"));
fs.mkdirSync(SHOTS, { recursive: true });

const { PrismaClient } = require("@prisma/client");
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

const tag = `e2e-att-${Date.now()}`;
const token = (u) => encode({ salt: "authjs.session-token", secret: process.env.AUTH_SECRET, token: { sub: u.id, email: u.email, name: u.name, role: u.role, isApproved: true }, maxAge: 3600 });
const VN = 7 * 3600_000;
const today = new Date(Date.now() + VN).toISOString().slice(0, 10);
const weekday = (() => {
  const js = new Date(`${today}T00:00:00Z`).getUTCDay();
  return js === 0 ? 7 : js;
})();

async function cleanupStale() {
  await prisma.user.deleteMany({ where: { email: { startsWith: "e2e-att-" } } });
  await prisma.studyClass.deleteMany({ where: { name: { startsWith: "e2e-att-" } } });
}
async function setup() {
  await cleanupStale();
  const cls = await prisma.studyClass.create({ data: { name: `${tag} lớp`, grade: 7 } });
  const teacher = await prisma.user.create({ data: { email: `${tag}-gv@test.local`, name: `${tag} Thầy`, role: "TEACHER", isApproved: true } });
  const students = [];
  for (const n of ["An", "Bình", "Chi"]) {
    students.push(await prisma.user.create({ data: { email: `${tag}-${n}@test.local`, name: `${tag} ${n}`, role: "STUDENT", isApproved: true, studentType: "OFFLINE", classId: cls.id } }));
  }
  // Lịch có buổi tại lớp đúng thứ hôm nay → dải gợi ý hiện
  await prisma.classSchedule.create({ data: { classId: cls.id, weekday, startTime: "19:00", endTime: "21:00", mode: "OFFLINE" } });
  // Lớp B cùng thứ hôm nay (lịch riêng: Dũng học ghép sang lớp trên; Em được thêm tay một buổi)
  const clsB = await prisma.studyClass.create({ data: { name: `${tag} lớp B`, grade: 7 } });
  await prisma.classSchedule.create({ data: { classId: clsB.id, weekday, startTime: "17:00", endTime: "18:30", mode: "OFFLINE" } });
  const others = [];
  for (const n of ["Dũng", "Em"]) {
    others.push(await prisma.user.create({ data: { email: `${tag}-${n}@test.local`, name: `${tag} ${n}`, role: "STUDENT", isApproved: true, studentType: "OFFLINE", classId: clsB.id } }));
  }
  return { cls, clsB, teacher, students, others };
}
async function cleanup() {
  await prisma.user.deleteMany({ where: { email: { startsWith: tag } } });
  await prisma.studyClass.deleteMany({ where: { name: { startsWith: tag } } });
}

const data = await setup();
const tTok = await token(data.teacher);
{
  let res;
  try {
    res = await fetch(BASE_URL + "/teacher/attendance", { headers: { cookie: `authjs.session-token=${tTok}` }, redirect: "manual" });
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

const b = await openBrowser({ baseUrl: BASE_URL, token: tTok });
const page = `/teacher/attendance?class=${data.cls.id}`;
try {
  await step("Mở trang: danh sách 3 bạn mặc định 'Có mặt', nhãn Chưa lưu, dải gợi ý hôm nay có buổi", async () => {
    await b.goto(page, /Điểm danh/i);
    expect(await b.waitText(/Chưa lưu/), "không thấy 'Chưa lưu'");
    const rows = await b.ev(`return document.querySelectorAll('[data-testid=roster-rows] li').length`);
    expect(rows === 3, `có ${rows} dòng, cần 3`);
    const present = await b.ev(`return [...document.querySelectorAll('[role=radio][aria-checked=true]')].map(e=>e.innerText.trim())`);
    expect(present.every((t) => t === "Có mặt"), `mặc định phải là Có mặt: ${present}`);
    const hint = await b.ev(`return document.querySelector('[data-testid=today-hint]')?.innerText || ''`);
    expect(/có buổi 19:00–21:00/.test(hint) && /chưa điểm danh/.test(hint), `dải gợi ý: "${hint}"`);
    expect(await b.isDisabled(/Lưu điểm danh/) === false, "nút Lưu phải bấm được dù chưa đổi gì (ngày chưa lưu)");
    await b.screenshot(path.join(SHOTS, "01-roster.png"), { fullPage: true });
  });

  await step("Đổi Bình → Vắng + ghi chú, Chi → Muộn; tổng kết đếm đúng", async () => {
    const s = data.students;
    await b.ev(`[...document.querySelectorAll('[data-student="${s[1].id}"] [role=radio]')].find(e=>e.innerText.trim()==="Vắng").click()`);
    await b.fill(`[data-student="${s[1].id}"] input`, "Không báo trước");
    await b.ev(`[...document.querySelectorAll('[data-student="${s[2].id}"] [role=radio]')].find(e=>e.innerText.trim()==="Muộn").click()`);
    await sleep(300);
    const counts = await b.ev(`return document.querySelector('[data-testid=counts]').innerText`);
    expect(/Có mặt 1/.test(counts) && /Muộn 1/.test(counts) && /Vắng 1/.test(counts), `tổng kết: ${counts}`);
    expect(/có thay đổi chưa lưu|Chưa lưu/.test(await b.ev(`return document.querySelector('[data-testid=save-state]').innerText`)), "phải báo chưa lưu");
  });

  await step("Lưu → 'Đã lưu … bởi Thầy'; tải lại vẫn đúng; lịch tháng tô ngày đã điểm danh; dải gợi ý chuyển 'đã điểm danh'", async () => {
    await b.click(/Lưu điểm danh/);
    expect(await b.waitText(/Đã lưu \d\d:\d\d bởi/), "không thấy 'Đã lưu … bởi'");
    await b.goto(page, /Điểm danh/i);
    await b.waitText(/Đã lưu/);
    const s = data.students;
    const st = async (id) => b.ev(`return document.querySelector('[data-student="${id}"] [role=radio][aria-checked=true]').innerText.trim()`);
    expect((await st(s[0].id)) === "Có mặt" && (await st(s[1].id)) === "Vắng" && (await st(s[2].id)) === "Muộn", "trạng thái sau tải lại sai");
    expect((await b.ev(`return document.querySelector('[data-student="${s[1].id}"] input').value`)) === "Không báo trước", "ghi chú không giữ");
    expect(await b.isDisabled(/Lưu điểm danh/) === true, "chưa đổi gì thì nút Lưu khoá");
    const state = await b.ev(`return document.querySelector('[data-testid=month-calendar] [data-day="${today}"]')?.dataset.state`);
    expect(state === "saved", `ô lịch hôm nay: ${state}`);
    const hint = await b.ev(`return document.querySelector('[data-testid=today-hint]')?.innerText || ''`);
    expect(/đã điểm danh lúc/.test(hint), `dải gợi ý sau lưu: "${hint}"`);
    const row = await prisma.attendance.findFirst({ where: { studentId: s[1].id }, select: { status: true, note: true } });
    expect(row?.status === "ABSENT_UNEXCUSED" && row.note === "Không báo trước", "DB không đúng");
    await b.screenshot(path.join(SHOTS, "02-saved.png"), { fullPage: true });
  });

  await step("Lưu đè khi người khác vừa lưu → báo xung đột, không ghi", async () => {
    // Giả lập thầy khác lưu sau khi trang đã mở
    const s = await prisma.classSession.findFirstOrThrow({ where: { classId: data.cls.id, day: today } });
    await sleep(1100);
    await prisma.classSession.update({ where: { id: s.id }, data: { updatedById: data.teacher.id } });
    await b.ev(`[...document.querySelectorAll('[data-student="${data.students[0].id}"] [role=radio]')].find(e=>e.innerText.trim()==="Muộn").click()`);
    await b.click(/Lưu điểm danh/);
    expect(await b.waitText(/đã được .* lưu lúc .* tải lại/), "không báo xung đột");
    const row = await prisma.attendance.findFirst({ where: { studentId: data.students[0].id }, select: { status: true } });
    expect(row?.status === "PRESENT", "bị ghi đè dù xung đột");
    await b.click(/^Tải lại$/);
    await sleep(1500);
  });

  await step("Tab Lịch học: thêm buổi Thứ 2 (hoặc khác), lưu, tóm tắt cho phụ huynh đúng; giờ sai bị chặn", async () => {
    await b.goto(`${page}&tab=schedule`, /Lịch học hằng tuần/);
    expect((await b.ev(`return document.querySelectorAll('[data-testid=schedule-row]').length`)) === 1, "phải có 1 buổi sẵn");
    await b.click(/Thêm buổi/);
    const rows = await b.ev(`return document.querySelectorAll('[data-testid=schedule-row]').length`);
    expect(rows === 2, `sau thêm có ${rows} dòng`);
    // Buổi mới trùng thứ với buổi cũ và trùng giờ → báo lỗi, nút Lưu khoá
    await b.fill(`[data-testid=schedule-row]:nth-child(2) select`, String(weekday));
    expect(/trùng giờ/.test(await b.text()), "phải báo trùng giờ");
    expect(await b.isDisabled(/Lưu lịch/) === true, "Lưu lịch phải khoá khi lỗi");
    const other = weekday === 7 ? 1 : weekday + 1;
    await b.fill(`[data-testid=schedule-row]:nth-child(2) select`, String(other));
    await b.fill(`[data-testid=schedule-row]:nth-child(2) input[type=time]`, "17:30");
    await b.fill(`[data-testid=schedule-row]:nth-child(2) input[type=time]:nth-of-type(1)`, "17:30");
    await b.ev(`const i=document.querySelectorAll('[data-testid=schedule-row]:nth-child(2) input[type=time]'); const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; set.call(i[1],'19:30'); i[1].dispatchEvent(new Event('input',{bubbles:true}));`);
    await sleep(300);
    await b.click(/Lưu lịch/);
    expect(await b.waitText(/Đã lưu lịch học/), "không thấy báo đã lưu");
    const saved = await prisma.classSchedule.findMany({ where: { classId: data.cls.id }, orderBy: { weekday: "asc" } });
    expect(saved.length === 2 && saved.some((r) => r.weekday === other && r.startTime === "17:30" && r.endTime === "19:30"), `DB lịch: ${JSON.stringify(saved)}`);
    await b.screenshot(path.join(SHOTS, "03-schedule.png"), { fullPage: true });
  });

  const WD = { 1: "Thứ 2", 2: "Thứ 3", 3: "Thứ 4", 4: "Thứ 5", 5: "Thứ 6", 6: "Thứ 7", 7: "Chủ nhật" };
  const [dung, em] = data.others;
  await step("Lịch riêng: Đặt lịch riêng cho Dũng (lớp B) học buổi hôm nay ở lớp này; hộp tích sẵn lịch lớp B", async () => {
    await b.goto(`${page}&tab=schedule`, /Học sinh học khác lịch lớp/);
    expect(/đang học theo lịch lớp/.test(await b.text()), "chưa có ai thì phải báo mọi em theo lịch lớp");
    await b.click(/Đặt lịch riêng/);
    expect(await b.waitText(/Chọn học sinh rồi tích/), "không mở hộp Đặt lịch riêng");
    await b.fill(`[data-testid=plan-form] select`, dung.id);
    const box = (cls) => `[data-testid=plan-form] input[aria-label="${WD[weekday]} lớp ${cls}"]`;
    expect(await b.ev(`return document.querySelector(${JSON.stringify(box(data.clsB.name))})?.checked`) === true, "phải tích sẵn buổi lớp B của em");
    await b.ev(`document.querySelector(${JSON.stringify(box(data.clsB.name))}).click(); document.querySelector(${JSON.stringify(box(data.cls.name))}).click();`);
    await sleep(300);
    await b.screenshot(path.join(SHOTS, "05-plan-dialog.png"));
    await b.click(/Lưu lịch riêng/);
    expect(await b.waitText(/Đã lưu lịch riêng/), "không báo đã lưu lịch riêng");
    await sleep(800);
    const slots = await prisma.studentScheduleSlot.findMany({ where: { studentId: dung.id } });
    expect(slots.length === 1 && slots[0].classId === data.cls.id && slots[0].weekday === weekday, `DB lịch riêng: ${JSON.stringify(slots)}`);
    const row = await b.ev(`return document.querySelector('[data-testid=plan-rows] [data-student="${dung.id}"]')?.innerText || ''`);
    expect(row.includes(`${WD[weekday]} · ${data.cls.name}`) && /lớp .*lớp B/.test(row), `dòng lịch riêng: "${row}"`);
    await b.screenshot(path.join(SHOTS, "06-plans.png"), { fullPage: true });
  });

  await step("Điểm danh hôm nay: Dũng hiện với nhãn học ghép; Thêm học sinh (Em) rồi lưu, cả hai được ghi", async () => {
    await b.goto(page, /Điểm danh/i);
    const dRow = await b.ev(`return document.querySelector('[data-student="${dung.id}"] [data-testid=row-from]')?.innerText || ''`);
    expect(/học ghép · lớp .*lớp B/.test(dRow), `nhãn học ghép: "${dRow}"`);
    await b.click(/Thêm học sinh/);
    await b.fill(`[data-testid=add-student] select`, em.id);
    const n = await b.ev(`return document.querySelectorAll('[data-testid=roster-rows] li').length`);
    expect(n === 5, `sau khi thêm có ${n} dòng, cần 5`);
    await b.click(/Lưu điểm danh/);
    expect(await b.waitText(/Đã lưu điểm danh/), "không lưu được");
    await sleep(800);
    const recs = await prisma.attendance.findMany({ where: { studentId: { in: [dung.id, em.id] }, session: { classId: data.cls.id, day: today } } });
    expect(recs.length === 2, `DB có ${recs.length} bản ghi cho Dũng / Em`);
    await b.screenshot(path.join(SHOTS, "07-roster-guests.png"), { fullPage: true });
  });

  await step("Theo lịch lớp: bỏ lịch riêng của Dũng", async () => {
    await b.goto(`${page}&tab=schedule`, /Học sinh học khác lịch lớp/);
    await b.click(/Theo lịch lớp/);
    expect(await b.waitText(/về học theo lịch lớp/), "không báo đã về lịch lớp");
    expect((await prisma.studentScheduleSlot.count({ where: { studentId: dung.id } })) === 0, "DB còn lịch riêng");
  });

  await step("Không lỗi JS, không tràn khung ở máy tính và điện thoại", async () => {
    expect(b.errors.length === 0, `lỗi JS: ${b.errors.join(" | ")}`);
    await b.goto(page, /Điểm danh/i);
    let problems = await b.layoutProblems();
    expect(problems.length === 0, `desktop: ${problems.join(" | ")}`);
    await b.setSize(390, 844);
    await sleep(600);
    problems = await b.layoutProblems();
    expect(problems.length === 0, `mobile: ${problems.join(" | ")}`);
    await b.screenshot(path.join(SHOTS, "04-mobile.png"), { fullPage: true });
    await b.setSize(1366, 900);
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
console.log("\nTất cả bước đạt");
