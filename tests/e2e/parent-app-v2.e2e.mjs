/**
 * App phụ huynh đợt 2–3 trên trình duyệt thật, phía thầy: tab Xin nghỉ + ngoại lệ lịch ở /teacher/attendance,
 * nút Nhận xét ở /teacher/parents, trang Thông báo chung, Học phí, Tin nhắn. Mỗi thao tác kiểm tra cả DB
 * (bản ghi + hàng đợi thông báo cho phụ huynh), lỗi JS và tràn khung máy tính / điện thoại.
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
const SHOTS = process.env.E2E_SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), "parent-v2-shots-"));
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
const tag = `e2e-pv2-${Date.now()}`;
const PHONE = `09${String(Date.now()).slice(-8)}`;
const token = (u) => encode({ salt: "authjs.session-token", secret: process.env.AUTH_SECRET, token: { sub: u.id, email: u.email, name: u.name, role: u.role, isApproved: true, studentType: u.studentType }, maxAge: 3600 });

// Ngày giờ VN "YYYY-MM-DD" (+7, không đổi theo mùa)
const vnDay = (d = new Date()) => new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
const addDays = (day, n) => new Date(new Date(`${day}T00:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);
/** 1 = Thứ 2 … 7 = Chủ nhật */
const weekdayOf = (day) => ((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;
const today = vnDay();
const tomorrow = addDays(today, 1);
// Đơn xin nghỉ hôm nay (bảng điểm danh chỉ mở tới hôm nay, nên chỉ ngày này mới thấy điền sẵn)
const leaveDay = today;
const cancelDay = addDays(today, 3);

async function cleanupStale() {
  await prisma.announcement.deleteMany({ where: { title: { startsWith: "e2e-pv2-" } } });
  await prisma.parent.deleteMany({ where: { name: { startsWith: "e2e-pv2-" } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: "e2e-pv2-" } } });
  await prisma.studyClass.deleteMany({ where: { name: { startsWith: "e2e-pv2-" } } });
}
async function setup() {
  await cleanupStale();
  const cls = await prisma.studyClass.create({ data: { name: `${tag} lớp`, grade: 7 } });
  const teacher = await prisma.user.create({ data: { email: `${tag}-gv@test.local`, name: `${tag} Thầy`, role: "TEACHER", isApproved: true } });
  const student = await prisma.user.create({ data: { email: `${tag}-hs@test.local`, name: `${tag} An`, role: "STUDENT", isApproved: true, studentType: "OFFLINE", classId: cls.id, password: await hash("x", 4) } });
  const parent = await prisma.parent.create({ data: { name: `${tag} Mẹ`, phone: PHONE, passwordHash: await hash("matkhau123", 4) } });
  await prisma.parentLink.create({ data: { parentId: parent.id, studentId: student.id, relation: "Mẹ" } });
  // Lịch cố định rơi đúng ngày xin nghỉ + ngày lớp nghỉ, để hai ngày đó là buổi học thật
  for (const day of [leaveDay, cancelDay]) {
    await prisma.classSchedule.create({ data: { classId: cls.id, weekday: weekdayOf(day), startTime: "19:00", endTime: "21:00", mode: "OFFLINE" } });
  }
  const leave = await prisma.leaveRequest.create({ data: { studentId: student.id, parentId: parent.id, day: leaveDay, reason: "Con ốm", note: "Sốt nhẹ" } });
  const thread = await prisma.messageThread.create({ data: { parentId: parent.id, lastPreview: "Thầy ơi mai con nghỉ", teacherUnread: 1 } });
  await prisma.message.create({ data: { threadId: thread.id, senderType: "PARENT", senderId: parent.id, text: "Thầy ơi mai con nghỉ" } });
  return { cls, teacher, student, parent, leave, thread };
}
async function cleanup() {
  await prisma.announcement.deleteMany({ where: { title: { startsWith: tag } } });
  await prisma.parent.deleteMany({ where: { name: { startsWith: tag } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: tag } } });
  await prisma.studyClass.deleteMany({ where: { name: { startsWith: tag } } });
}
const notifs = (parentId, type) => prisma.parentNotification.findMany({ where: { parentId, ...(type ? { type } : {}) }, orderBy: { createdAt: "asc" } });

const d = await setup();
const tTok = await token(d.teacher);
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

async function checkPage(b, name, file) {
  expect(b.errors.length === 0, `lỗi JS: ${b.errors.join(" | ")}`);
  let pr = await b.layoutProblems();
  expect(pr.length === 0, `${name} desktop: ${pr.join(" | ")}`);
  await b.setSize(390, 844);
  await sleep(500);
  pr = await b.layoutProblems();
  expect(pr.length === 0, `${name} mobile: ${pr.join(" | ")}`);
  await b.screenshot(path.join(SHOTS, file), { fullPage: true });
  await b.setSize(1366, 900);
  await sleep(300);
}

const b = await openBrowser({ baseUrl: BASE_URL, token: tTok });
// confirm() của trình duyệt → luôn đồng ý (các trang hỏi trước khi gửi / xoá)
const autoConfirm = () => b.ev("window.confirm = () => true; return true");
try {
  // ---- Điểm danh: tab Xin nghỉ
  await step("Điểm danh: tab Xin nghỉ có số đơn chờ; đơn hiện tên con, lý do, ghi chú; Đồng ý kèm lời nhắn → DB APPROVED + phụ huynh được báo", async () => {
    await b.goto(`/teacher/attendance?class=${d.cls.id}&tab=leaves`, /Đơn xin nghỉ từ app phụ huynh/);
    // Số trên tab = mọi đơn chờ của mọi lớp (DB local có thể còn đơn mẫu / đơn của bộ test khác)
    const pendingAll = await prisma.leaveRequest.count({ where: { status: "PENDING" } });
    const badge = await b.ev(`return document.querySelector('[data-testid=leaves-badge]')?.innerText.trim()`);
    expect(badge === String(pendingAll) && pendingAll >= 1, `số đơn chờ trên tab: ${badge} (DB ${pendingAll})`);
    const row = await b.ev(`return document.querySelector('[data-leave="${d.leave.id}"]')?.innerText || ''`);
    expect(row.includes(d.student.name) && /Con ốm/.test(row) && /Sốt nhẹ/.test(row) && /Chờ duyệt/i.test(row), `đơn: ${row}`);
    await b.fill(`[data-leave="${d.leave.id}"] input`, "Con khỏi thì đi học lại nhé");
    await b.screenshot(path.join(SHOTS, "01-leaves.png"), { fullPage: true });
    await b.click(/Đồng ý/, `[data-leave="${d.leave.id}"] button`);
    await sleep(2000);
    const l = await prisma.leaveRequest.findUniqueOrThrow({ where: { id: d.leave.id } });
    expect(l.status === "APPROVED" && l.teacherNote === "Con khỏi thì đi học lại nhé" && l.decidedById === d.teacher.id, `DB: ${JSON.stringify(l)}`);
    const n = await notifs(d.parent.id, "leave");
    expect(n.length === 1 && /đồng ý/i.test(n[0].title) && n[0].body.includes("Con khỏi thì đi học lại nhé"), `thông báo: ${JSON.stringify(n)}`);
    if (pendingAll === 1) expect(await b.waitText(/Không có đơn nào đang chờ/), "danh sách chờ chưa trống");
    else {
      let gone = false;
      for (let i = 0; i < 40 && !gone; i++) {
        gone = await b.ev(`const e = document.querySelector('[data-leave="${d.leave.id}"]'); return !e || !/Chờ duyệt/i.test(e.innerText)`);
        if (!gone) await sleep(250);
      }
      expect(gone, "đơn vừa duyệt vẫn ở trạng thái chờ");
    }
    expect(/Đã đồng ý/i.test(await b.text()), "đơn đã duyệt không hiện ở mục vừa xử lý");
  });

  await step("Điểm danh: ngày đã duyệt nghỉ → dòng học sinh ghi 'Xin nghỉ' và điền sẵn Nghỉ có phép", async () => {
    await b.goto(`/teacher/attendance?class=${d.cls.id}&day=${leaveDay}&month=${leaveDay.slice(0, 7)}`, /Điểm danh/);
    await sleep(500);
    const row = await b.ev(`return document.querySelector('[data-student="${d.student.id}"]')?.innerText || ''`);
    const dbg = async () => `${(await b.ev(`return document.querySelector('[data-testid=roster]')?.innerText.slice(0, 160) || ''`)).replace(/\n+/g, " | ")} || DB: ${JSON.stringify(await prisma.leaveRequest.findMany({ where: { studentId: d.student.id }, select: { day: true, status: true } }))} || url: ${await b.ev("return location.href")}`;
    expect(/xin nghỉ · đã đồng ý/i.test(row), `dòng học sinh: ${row.replace(/\n+/g, " | ")} || ${await dbg()}`);
    const checked = await b.ev(`const r=document.querySelector('[data-student="${d.student.id}"]'); const el=[...r.querySelectorAll('button,input,label')].find(e=>(e.getAttribute('aria-pressed')==='true'||e.getAttribute('aria-checked')==='true'||e.checked)); return el ? (el.innerText||el.value||el.getAttribute('aria-label')||'') : ''`);
    expect(/có phép/i.test(checked) || /có phép/i.test(row), `chưa điền sẵn Nghỉ có phép: ${checked || row}`);
    await b.screenshot(path.join(SHOTS, "02-roster-leave.png"), { fullPage: true });
  });

  // ---- Điểm danh: ngoại lệ lịch
  await step("Lịch học: thêm ngày lớp nghỉ có ghi chú → DB + lịch tháng đánh dấu nghỉ + phụ huynh được báo; xoá → mất", async () => {
    await b.goto(`/teacher/attendance?class=${d.cls.id}&tab=schedule`, /Lịch học/);
    expect(await b.ev(`return !!document.querySelector('[data-testid=overrides-editor]')`), "thiếu khung ngoại lệ");
    await autoConfirm();
    await b.fill('[data-testid=override-form] input[aria-label="Ngày ngoại lệ"]', cancelDay);
    await b.fill('[data-testid=override-form] input[aria-label="Ghi chú"]', "Thầy đi họp");
    await b.ev(`document.querySelector('[data-testid=override-submit]').click()`);
    await sleep(2500);
    const o = await prisma.sessionOverride.findFirst({ where: { classId: d.cls.id, day: cancelDay } });
    expect(o && o.kind === "CANCELLED" && o.note === "Thầy đi họp", `DB: ${JSON.stringify(o)}`);
    const rows = await b.ev(`return document.querySelector('[data-testid=override-rows]')?.innerText || ''`);
    expect(/Thầy đi họp/.test(rows), `bảng ngoại lệ: ${rows}`);
    const n = await notifs(d.parent.id, "schedule");
    expect(n.length === 1 && /nghỉ/i.test(n[0].title), `thông báo lịch: ${JSON.stringify(n)}`);
    await b.screenshot(path.join(SHOTS, "03-overrides.png"), { fullPage: true });
    await b.goto(`/teacher/attendance?class=${d.cls.id}&month=${cancelDay.slice(0, 7)}`, /Điểm danh/);
    const st = await b.ev(`return [...document.querySelectorAll('[data-testid=month-calendar] [data-state]')].map(e=>e.getAttribute('data-state'))`);
    expect(st.includes("cancelled"), `lịch tháng không có ô nghỉ: ${st.join(",")}`);
    await b.goto(`/teacher/attendance?class=${d.cls.id}&tab=schedule`, /Lịch học/);
    await autoConfirm();
    await b.ev(`document.querySelector('[aria-label="Xoá ngoại lệ ${cancelDay}"]').click()`);
    await sleep(2500);
    expect((await prisma.sessionOverride.count({ where: { classId: d.cls.id } })) === 0, "DB còn ngoại lệ");
    await checkPage(b, "Lịch học", "03b-overrides-mobile.png");
  });

  // ---- Phụ huynh: nhận xét
  await step("Phụ huynh: Nhận xét → hộp thoại, gửi → DB + nút đổi 'Đã nhận xét' + phụ huynh được báo", async () => {
    await b.goto(`/teacher/parents?class=${d.cls.id}`, /Phụ huynh/i);
    await b.ev(`document.querySelector('[data-student="${d.student.id}"] [data-testid=remark-open]').click()`);
    expect(await b.waitText(/Nhận xét gửi phụ huynh/i), "không mở hộp nhận xét");
    expect(await b.ev(`return !!document.querySelector('[data-testid=remark-dialog]')`), "thiếu remark-dialog");
    expect((await b.ev(`return document.querySelector('[data-testid=remark-submit]').disabled`)) === true, "nút gửi phải khoá khi trống");
    await b.fill('[data-testid=remark-dialog] textarea', "An tiến bộ rõ, cần luyện thêm hình học.");
    await b.screenshot(path.join(SHOTS, "04-remark.png"));
    await b.ev(`document.querySelector('[data-testid=remark-submit]').click()`);
    await sleep(2500);
    const r = await prisma.studentRemark.findFirst({ where: { studentId: d.student.id } });
    expect(r && r.content === "An tiến bộ rõ, cần luyện thêm hình học." && r.period === today.slice(0, 7), `DB: ${JSON.stringify(r)}`);
    const n = await notifs(d.parent.id, "remark");
    expect(n.length === 1 && n[0].body.includes("An tiến bộ rõ"), `thông báo: ${JSON.stringify(n)}`);
    expect(await b.waitText(/Đã nhận xét/), "nút chưa đổi thành Đã nhận xét");
    await checkPage(b, "Phụ huynh", "04b-parents-mobile.png");
  });

  // ---- Thông báo chung
  await step("Thông báo chung: gửi tới lớp (ghim) → DB + danh sách + phụ huynh được báo; sửa tiêu đề; xoá mềm", async () => {
    await b.goto("/teacher/announcements", /Thông báo/);
    await autoConfirm();
    expect((await b.isDisabled(/Gửi thông báo/)) === true, "nút Gửi phải khoá khi trống");
    await b.fill('[data-testid=announcement-form] input[name=title]', `${tag} Nghỉ Tết`);
    await b.fill('[data-testid=announcement-form] textarea[name=body]', "Lớp nghỉ từ 25/01 tới 02/02. Học lại 03/02.");
    await b.fill('[data-testid=announcement-form] select[name=classId]', d.cls.id);
    await b.ev(`const c=document.querySelector('[data-testid=announcement-form] input[name=pinned]'); if(!c.checked) c.click(); return true`);
    await b.click(/Gửi thông báo/);
    await sleep(2500);
    const a = await prisma.announcement.findFirst({ where: { title: `${tag} Nghỉ Tết` } });
    expect(a && a.classId === d.cls.id && a.pinned && a.createdById === d.teacher.id, `DB: ${JSON.stringify(a)}`);
    const n = await notifs(d.parent.id, "announcement");
    expect(n.length === 1 && n[0].title.includes("Nghỉ Tết"), `thông báo: ${JSON.stringify(n)}`);
    const rows = await b.ev(`return document.querySelector('[data-testid=announcement-rows]')?.innerText || ''`);
    expect(rows.includes(`${tag} Nghỉ Tết`) && /0\s*\/\s*1|0 \/ 1|0\/1/.test(rows), `danh sách: ${rows}`);
    await b.screenshot(path.join(SHOTS, "05-announcements.png"), { fullPage: true });
    // Sửa
    await b.click(/^Sửa$/);
    await b.fill('[data-testid=announcement-edit-form] input[aria-label="Tiêu đề"]', `${tag} Nghỉ Tết (cập nhật)`);
    await b.click(/^Lưu$/, "[data-testid=announcement-edit-form] button");
    await sleep(2500);
    expect((await prisma.announcement.findUniqueOrThrow({ where: { id: a.id } })).title === `${tag} Nghỉ Tết (cập nhật)`, "DB chưa đổi tiêu đề");
    expect(await b.waitText(/Nghỉ Tết \(cập nhật\)/), "danh sách chưa đổi");
    // Xoá mềm
    await autoConfirm();
    await b.click(/^Xoá$/);
    await sleep(2500);
    expect(!!(await prisma.announcement.findUniqueOrThrow({ where: { id: a.id } })).deletedAt, "DB chưa đánh dấu xoá");
    expect(!(await b.text()).includes(`${tag} Nghỉ Tết`), "danh sách còn thông báo đã xoá");
    await checkPage(b, "Thông báo chung", "05b-announcements-mobile.png");
  });

  // ---- Học phí
  await step("Học phí: chọn cả lớp, ghi 1.500.000 hạn mai → DB + chip 'Sắp tới hạn' + phụ huynh được báo; Đã đóng → chip đổi + paidAt", async () => {
    await b.goto(`/teacher/fees?class=${d.cls.id}&month=${today.slice(0, 7)}`, /Học phí/);
    await autoConfirm();
    expect((await b.ev(`return document.querySelector('[data-testid=fees-select-all]').checked`)) === false, "mặc định không chọn ai");
    await b.ev(`document.querySelector('[data-testid=fees-select-all]').click(); return true`);
    await b.fill('[data-testid=fee-form] input[name=amount]', "1500000");
    expect(/1\.500\.000/.test(await b.ev(`return document.querySelector('[data-testid=fee-amount-preview]')?.innerText || ''`)), "chưa hiện số tiền đọc được");
    await b.fill('[data-testid=fee-form] input[name=dueDay]', tomorrow);
    await b.fill('[data-testid=fee-form] input[name=note]', "Đóng trực tiếp cho thầy");
    await b.click(/Ghi học phí/);
    await sleep(2500);
    const f = await prisma.tuitionFee.findFirst({ where: { studentId: d.student.id, month: today.slice(0, 7) } });
    expect(f && f.amount === 1500000 && f.dueDay === tomorrow && f.note === "Đóng trực tiếp cho thầy", `DB: ${JSON.stringify(f)}`);
    const n = await notifs(d.parent.id, "fee");
    expect(n.length === 1 && /1\.500\.000/.test(n[0].body + n[0].title), `thông báo: ${JSON.stringify(n)}`);
    let status = await b.ev(`return document.querySelector('[data-testid=fees-rows] [data-student="${d.student.id}"] [data-status]')?.getAttribute('data-status') || document.querySelector('[data-testid=fees-rows] [data-student="${d.student.id}"]')?.getAttribute('data-status') || ''`);
    expect(status === "due_soon", `trạng thái: ${status}`);
    expect(/1\.500\.000/.test(await b.ev(`return document.querySelector('[data-testid=fees-summary]')?.innerText || ''`)), "tổng kết thiếu số tiền");
    await b.screenshot(path.join(SHOTS, "06-fees.png"), { fullPage: true });
    await autoConfirm();
    await b.click(/Đã đóng/, `[data-testid=fees-rows] [data-student="${d.student.id}"] button`);
    await sleep(2500);
    const f2 = await prisma.tuitionFee.findUniqueOrThrow({ where: { id: f.id } });
    expect(f2.paidAt && f2.paidAmount === 1500000, `DB sau Đã đóng: ${JSON.stringify(f2)}`);
    status = await b.ev(`return document.querySelector('[data-testid=fees-rows] [data-student="${d.student.id}"] [data-status]')?.getAttribute('data-status') || document.querySelector('[data-testid=fees-rows] [data-student="${d.student.id}"]')?.getAttribute('data-status') || ''`);
    expect(status === "paid", `trạng thái sau Đã đóng: ${status}`);
    await checkPage(b, "Học phí", "06b-fees-mobile.png");
  });

  // ---- Tin nhắn
  await step("Tin nhắn: luồng có chấm chưa đọc; mở → tin phụ huynh bên trái, chưa đọc về 0; trả lời → tin thầy bên phải + DB + phụ huynh được báo", async () => {
    await b.goto("/teacher/messages", /Tin nhắn/);
    const list = await b.ev(`return document.querySelector('[data-testid=thread-list]')?.innerText || ''`);
    expect(list.includes(d.parent.name) && list.includes("Thầy ơi mai con nghỉ"), `danh sách luồng: ${list}`);
    expect(await b.ev(`return !!document.querySelector('[data-thread="${d.thread.id}"] [data-testid=thread-unread]')`), "thiếu chấm chưa đọc");
    await b.goto(`/teacher/messages?thread=${d.thread.id}`, /Thầy ơi mai con nghỉ/);
    await sleep(800);
    expect((await prisma.messageThread.findUniqueOrThrow({ where: { id: d.thread.id } })).teacherUnread === 0, "mở luồng rồi mà vẫn chưa đọc");
    expect(await b.ev(`return document.querySelector('[data-testid=message-list] [data-from=PARENT]')?.innerText.includes('Thầy ơi mai con nghỉ')`), "tin phụ huynh không hiện");
    expect((await b.isDisabled(/^Gửi$/)) === true, "nút Gửi phải khoá khi trống");
    await b.fill('[data-testid=message-form] textarea', "Được em nhé, mai thầy gửi bài về.");
    await b.click(/^Gửi$/);
    await sleep(2500);
    const m = await prisma.message.findFirst({ where: { threadId: d.thread.id, senderType: "TEACHER" } });
    expect(m && m.text === "Được em nhé, mai thầy gửi bài về." && m.senderId === d.teacher.id, `DB: ${JSON.stringify(m)}`);
    expect(await b.ev(`return [...document.querySelectorAll('[data-testid=message-list] [data-from=TEACHER]')].some(e=>e.innerText.includes('Được em nhé'))`), "tin thầy không hiện");
    const t = await prisma.messageThread.findUniqueOrThrow({ where: { id: d.thread.id } });
    expect(t.parentUnread === 1 && t.lastPreview?.includes("Được em nhé"), `luồng: ${JSON.stringify(t)}`);
    const n = await notifs(d.parent.id, "message");
    expect(n.length === 1 && n[0].body.includes("Được em nhé"), `thông báo: ${JSON.stringify(n)}`);
    await b.screenshot(path.join(SHOTS, "07-messages.png"), { fullPage: true });
    await checkPage(b, "Tin nhắn", "07b-messages-mobile.png");
  });

  // ---- Đợt 4: Về muộn (đón con), công tắc xem học phí, nhãn "PH báo đã chuyển"
  await step("Đợt 4 · Điểm danh hôm nay: nút Về muộn +15 → DB PickupNotice + phụ huynh được báo ngay (kèm giờ tan mới); phụ huynh trả lời → thầy thấy; Huỷ → báo tan đúng giờ", async () => {
    // Buổi tại lớp đang diễn ra ngay lúc chạy test (lịch tạm, xoá cuối bước); trần 22:00 → sau 21:15 chỉ kiểm tra có bảng
    const nowMin = Math.floor(((Date.now() + 7 * 3600_000) % 86_400_000) / 60_000);
    const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    const canClick = nowMin >= 30 && nowMin + 30 + 15 <= 22 * 60;
    const tmp = canClick ? await prisma.classSchedule.create({ data: { classId: d.cls.id, weekday: weekdayOf(today), startTime: hhmm(nowMin - 30), endTime: hhmm(nowMin + 30), mode: "OFFLINE" } }) : null;
    try {
      await b.goto(`/teacher/attendance?class=${d.cls.id}&day=${today}`, /Điểm danh/);
      await autoConfirm();
      expect(await b.ev(`return !!document.querySelector('[data-testid=pickup-panel]')`), "thiếu bảng Về muộn ở ngày hôm nay");
      expect(await b.ev(`return !!document.querySelector('[data-testid=pickup-15]')`), "thiếu nút +15");
      if (!canClick) return;
      await b.ev(`document.querySelector('[data-testid=pickup-15]').click(); return true`);
      await sleep(2500);
      const n = await prisma.pickupNotice.findFirst({ where: { classId: d.cls.id, day: today } });
      expect(n && n.minutes === 15 && n.endTime === hhmm(nowMin + 45), `DB: ${JSON.stringify(n)}`);
      const pn = await notifs(d.parent.id, "pickup");
      expect(pn.length === 1 && pn[0].title.includes("về muộn 15 phút") && pn[0].title.includes(hhmm(nowMin + 45)) && !pn[0].silent, `thông báo: ${JSON.stringify(pn)}`);
      await prisma.pickupReply.create({ data: { noticeId: n.id, parentId: d.parent.id, studentId: d.student.id, reply: "WAITING" } });
      await b.goto(`/teacher/attendance?class=${d.cls.id}&day=${today}`, /Điểm danh/);
      await sleep(800);
      const replies = await b.ev(`return document.querySelector('[data-testid=pickup-replies]')?.innerText || ''`);
      expect(replies.includes(d.parent.name) || replies.includes("đợi"), `bảng trả lời: ${replies}`);
      await b.screenshot(path.join(SHOTS, "08-pickup.png"), { fullPage: true });
      await autoConfirm();
      await b.click(/Huỷ/, "[data-testid=pickup-panel] button");
      await sleep(2500);
      expect((await prisma.pickupNotice.count({ where: { classId: d.cls.id, day: today } })) === 0, "chưa xoá PickupNotice");
      const pn2 = await notifs(d.parent.id, "pickup");
      expect(pn2.length === 2 && /đúng giờ/.test(pn2[1].title + pn2[1].body), `thông báo huỷ: ${JSON.stringify(pn2.map((x) => x.title))}`);
    } finally {
      if (tmp) await prisma.classSchedule.delete({ where: { id: tmp.id } }).catch(() => {});
    }
  });

  await step("Đợt 4 · Phụ huynh: công tắc Học phí đang bật → bấm → tắt (DB canViewBilling=false) → bấm lại → bật", async () => {
    await b.goto(`/teacher/parents?class=${d.cls.id}`, /Phụ huynh/i);
    await autoConfirm();
    const sel = `[data-parent="${d.parent.id}"] [data-testid=billing-toggle]`;
    expect((await b.ev(`return document.querySelector('${sel}')?.getAttribute('data-on')`)) === "1", "mặc định phải đang xem được học phí");
    await b.ev(`document.querySelector('${sel}').click(); return true`);
    await sleep(2000);
    let link = await prisma.parentLink.findUniqueOrThrow({ where: { parentId_studentId: { parentId: d.parent.id, studentId: d.student.id } } });
    expect(link.canViewBilling === false, `DB sau tắt: ${link.canViewBilling}`);
    expect((await b.ev(`return document.querySelector('${sel}')?.getAttribute('data-on')`)) === "0", "nút chưa đổi sang tắt");
    await b.ev(`document.querySelector('${sel}').click(); return true`);
    await sleep(2000);
    link = await prisma.parentLink.findUniqueOrThrow({ where: { parentId_studentId: { parentId: d.parent.id, studentId: d.student.id } } });
    expect(link.canViewBilling === true, `DB sau bật lại: ${link.canViewBilling}`);
    await checkPage(b, "Phụ huynh (công tắc học phí)", "09-billing-toggle-mobile.png");
  });

  await step("Học phí · Nhận một phần: cộng dồn, dòng ghi còn thiếu, phụ huynh được báo; nhận nốt → Đã đóng; Bỏ đánh dấu → về 0", async () => {
    const month = addDays(today, 40).slice(0, 7);
    const fee = await prisma.tuitionFee.create({ data: { studentId: d.student.id, month, amount: 1200000, dueDay: addDays(today, 40), createdById: d.teacher.id } });
    const row = `[data-testid=fees-rows] [data-student="${d.student.id}"]`;
    const db = () => prisma.tuitionFee.findUniqueOrThrow({ where: { id: fee.id } });
    const pay = async (n) => {
      await b.click(/Nhận một phần/, `${row} button`);
      await b.fill(`${row} input[name=received]`, String(n));
    };
    await b.goto(`/teacher/fees?class=${d.cls.id}&month=${month}`, /Học phí/);
    await sleep(800);
    await pay(1300000);
    expect(await b.isDisabled(/^\s*Ghi\s*$/, `${row} button`), "nhập quá số còn thiếu mà nút Ghi vẫn bấm được");
    await b.fill(`${row} input[name=received]`, "200000");
    await checkPage(b, "Học phí (nhận một phần)", "10-fee-partial-mobile.png");
    await b.click(/^\s*Ghi\s*$/, `${row} button`);
    await sleep(2500);
    let f = await db();
    expect(f.paidAmount === 200000 && !f.paidAt, `DB sau nhận một phần: ${JSON.stringify(f)}`);
    const line = await b.ev(`return document.querySelector('${row} [data-testid=fee-partial]')?.innerText || ''`);
    expect(/200\.000/.test(line) && /1\.000\.000/.test(line), `dòng còn thiếu: ${line}`);
    expect((await notifs(d.parent.id, "fee")).some((n) => /một phần học phí/.test(n.title)), "phụ huynh chưa được báo");
    await pay(1000000);
    await b.click(/^\s*Ghi\s*$/, `${row} button`);
    await sleep(2500);
    f = await db();
    expect(f.paidAmount === 1200000 && f.paidAt, `DB sau nhận nốt: ${JSON.stringify(f)}`);
    await autoConfirm();
    await b.click(/Bỏ đánh dấu/, `${row} button`);
    await sleep(2500);
    f = await db();
    expect(f.paidAmount === 0 && !f.paidAt, `DB sau bỏ đánh dấu: ${JSON.stringify(f)}`);
  });

  await step("Menu: có 3 đường dẫn Thông báo chung / Học phí / Tin nhắn", async () => {
    await b.goto("/", /./);
    await sleep(500);
    const hrefs = await b.ev(`return [...document.querySelectorAll('a[href]')].map(a=>a.getAttribute('href'))`);
    for (const h of ["/teacher/announcements", "/teacher/fees", "/teacher/messages"]) expect(hrefs.includes(h), `menu thiếu ${h}`);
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
