/**
 * Phụ huynh đăng nhập chỉ bằng số điện thoại + chặn máy từng đăng nhập học sinh (docs/ai-reviews/parent-app/PLAN-dang-nhap-sdt.md).
 */
import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import { hash } from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { ParentError } from "@/lib/parent/errors";
import { addParentByPhone, revokeSessions } from "@/lib/parent/account";
import { getStudentsWithParents } from "@/lib/parent/links";
import { MAX_PARENTS_PER_CHILD } from "@/lib/parent/shared";
import { resetRateLimitsForTests } from "@/lib/parent-api/rate-limit";
import { DEVICE_BLOCKED_MSG, login } from "@/lib/parent-api/auth";
import { hashDeviceId, isStudentDevice } from "@/lib/parent-api/device";
import { authenticate } from "@/lib/parent-api/session";
import { webLogin } from "@/lib/student-app/auth";
import { POST as loginPOST } from "@/app/api/m/v1/auth/login/route";
import { POST as webLoginPOST } from "@/app/api/m/v1/auth/web-login/route";
import { DELETE as meDELETE } from "@/app/api/m/v1/me/route";
import { createFixture, disconnect } from "./helpers/fixtures";

const fx = createFixture();
const phones: string[] = [];
let pn = 0;
const nextPhone = () => {
  const p = `07${String(Date.now() % 1_000_000).padStart(6, "0")}${String(++pn).padStart(2, "0")}`;
  phones.push(p);
  return p;
};
const NOW = new Date("2026-12-13T03:00:00Z");
const meta = (deviceHash: string | null, deviceName = "Samsung SM-A155F", ip = "5.5.5.5") => ({ ip, now: NOW, deviceName, deviceHash });
const rejects = (p: Promise<unknown>, code: string, re?: RegExp) => assert.rejects(p, (e: unknown) => e instanceof ParentError && e.code === code && (!re || re.test(e.message)));
const dev = (s: string) => hashDeviceId(`test-device-${s}-${Date.now()}-${pn}`)!;
const req = (path: string, init: RequestInit & { headers?: Record<string, string> } = {}) =>
  new Request(`http://localhost${path}`, { ...init, headers: { "content-type": "application/json", ...(init.headers ?? {}) } });

after(async () => {
  await prisma.parent.deleteMany({ where: { phone: { in: phones } } });
  await fx.cleanup();
  await disconnect();
});

async function studentInClass(password?: string) {
  const cls = await fx.cls();
  const u = await fx.user({ classId: cls.id });
  await prisma.user.update({ where: { id: u.id }, data: { studentType: "OFFLINE", ...(password ? { password: await hash(password, 4) } : {}) } });
  return { ...u, classId: cls.id };
}
const teacherBells = (since: Date) => prisma.notification.findMany({ where: { title: "Phụ huynh đăng nhập máy mới", createdAt: { gte: since } }, select: { userId: true, message: true, link: true } });

describe("thầy thêm phụ huynh bằng số điện thoại", () => {
  test("số mới → tài khoản không mật khẩu, tên mặc định theo quan hệ + tên con; số đã có → gắn thêm con, giữ tên; lỗi rõ ràng", async () => {
    const s1 = await studentInClass();
    const s2 = await studentInClass();
    const phone = nextPhone();
    const r = await addParentByPhone(s1.id, { phone: `${phone.slice(0, 4)} ${phone.slice(4, 7)} ${phone.slice(7)}`, relation: "Mẹ" });
    assert.ok(r.created);
    const first = (await prisma.user.findUniqueOrThrow({ where: { id: s1.id } })).name!.trim().split(/\s+/).pop();
    assert.equal(r.name, `Mẹ ${first}`);
    const row = await prisma.parent.findUniqueOrThrow({ where: { phone } });
    assert.equal(row.passwordHash, null);
    // Số đã có: gắn thêm con thứ hai, tên cũ giữ nguyên dù thầy gõ tên khác
    const r2 = await addParentByPhone(s2.id, { phone, relation: "Mẹ", name: "Tên khác" });
    assert.ok(!r2.created && r2.parentId === r.parentId && r2.name === r.name);
    assert.equal(await prisma.parentLink.count({ where: { parentId: r.parentId } }), 2);
    // Trùng con → ALREADY_LINKED; số sai → VALIDATION có số chữ số đã gõ; quan hệ sai; tên 1 ký tự
    await rejects(addParentByPhone(s1.id, { phone, relation: "Bố" }), "ALREADY_LINKED");
    await rejects(addParentByPhone(s1.id, { phone: "091234", relation: "Bố" }), "VALIDATION", /6 số/);
    await rejects(addParentByPhone(s1.id, { phone: nextPhone(), relation: "Chú" }), "VALIDATION");
    await rejects(addParentByPhone(s1.id, { phone: nextPhone(), relation: "Bố", name: "A" }), "VALIDATION");
    // Học sinh chưa duyệt → không thêm được, không để lại tài khoản thừa
    const pending = await fx.user({ isApproved: false });
    const p3 = nextPhone();
    await rejects(addParentByPhone(pending.id, { phone: p3, relation: "Bố" }), "VALIDATION", /chưa được duyệt/);
    assert.equal(await prisma.parent.count({ where: { phone: p3 } }), 0);
    // Tối đa MAX_PARENTS_PER_CHILD phụ huynh / con
    const s3 = await studentInClass();
    for (let i = 0; i < MAX_PARENTS_PER_CHILD; i++) await addParentByPhone(s3.id, { phone: nextPhone(), relation: "Khác" });
    await rejects(addParentByPhone(s3.id, { phone: nextPhone(), relation: "Bố" }), "LINK_LIMIT");
    // Tên mặc định của "Khác" là "Phụ huynh <tên con>"
    const names = (await prisma.parentLink.findMany({ where: { studentId: s3.id }, select: { parent: { select: { name: true } } } })).map((l) => l.parent.name);
    assert.ok(names.every((n) => n.startsWith("Phụ huynh ")));
  });
});

describe("đăng nhập chỉ bằng số điện thoại", () => {
  test("vào ngay, phiên gắn máy; máy mới → chuông cho thầy (một lần / máy); lần đầu vào app → +xu cho con một lần; trang thầy thấy số máy", async () => {
    resetRateLimitsForTests();
    await fx.user({ role: "TEACHER" });
    const s = await studentInClass();
    const phone = nextPhone();
    const { parentId } = await addParentByPhone(s.id, { phone, relation: "Bố" });
    const since = new Date(Date.now() - 1000);
    const d1 = dev("a");
    const r = await login({ phone }, meta(d1));
    const ctx = await authenticate(`Bearer ${r.token}`);
    assert.equal(ctx.parentId, parentId);
    const sess = await prisma.parentSession.findUniqueOrThrow({ where: { id: ctx.sessionId } });
    assert.equal(sess.deviceHash, d1);
    assert.ok(sess.expiresAt.getTime() > NOW.getTime() + 3600 * 86_400_000);
    let bells = await teacherBells(since);
    assert.ok(bells.length >= 1);
    assert.ok(bells.every((b) => /Bố của .+, số \d{3}\*\*\*\d{3}, vừa vào app trên Samsung SM-A155F/.test(b.message) && b.link === `/teacher/parents?class=${s.classId}`));
    const perTeacher = bells.length;
    // Cùng máy đăng nhập lại → không chuông thêm; máy khác → chuông
    await login({ phone }, meta(d1));
    assert.equal((await teacherBells(since)).length, perTeacher);
    await login({ phone }, meta(dev("b"), "iPhone"));
    bells = await teacherBells(since);
    assert.equal(bells.length, perTeacher * 2);
    // +xu "Bố mẹ cài app phụ huynh" đúng một lần
    const awards = await prisma.pointLedger.count({ where: { userId: s.id, source: "PARENT_LINK" } });
    assert.equal(awards, 1);
    // Trang Phụ huynh của thầy: 3 phiên đang mở; đăng xuất các máy → 0
    let row = (await getStudentsWithParents(s.classId)).find((x) => x.id === s.id)!;
    assert.equal(row.parents[0].activeDevices, 3);
    assert.ok(row.parents[0].lastUsedAt);
    await revokeSessions(parentId);
    row = (await getStudentsWithParents(s.classId)).find((x) => x.id === s.id)!;
    assert.equal(row.parents[0].activeDevices, 0);
    await rejects(authenticate(`Bearer ${r.token}`), "SESSION_EXPIRED");
  });

  test("máy từng đăng nhập học sinh → DEVICE_BLOCKED; học sinh đăng nhập sau → phiên phụ huynh trên máy đó bị thu hồi; tài khoản thầy không đánh dấu máy", async () => {
    resetRateLimitsForTests();
    const s = await studentInClass("matkhau123");
    const phone = nextPhone();
    await addParentByPhone(s.id, { phone, relation: "Mẹ" });
    const shared = dev("shared");
    // Học sinh đăng nhập hộ trên máy bố mẹ dưới dạng phụ huynh: được
    const r = await login({ phone }, meta(shared));
    // Sau đó học sinh đăng nhập tài khoản học trên CHÍNH máy đó → máy bị đánh dấu, phiên phụ huynh trên máy bị thu hồi
    await webLogin({ email: s.email!, password: "matkhau123" }, { ip: "5.5.5.5", now: NOW, deviceHash: shared });
    assert.ok(await isStudentDevice(shared));
    await rejects(authenticate(`Bearer ${r.token}`), "SESSION_EXPIRED");
    await rejects(login({ phone }, meta(shared)), "DEVICE_BLOCKED", /tài khoản học sinh/);
    assert.match(DEVICE_BLOCKED_MSG, /điện thoại của bố mẹ/);
    // Máy khác vẫn vào bình thường
    await login({ phone }, meta(dev("other")));
    // Thầy đăng nhập tài khoản web trên máy mình → không bị chặn phần phụ huynh
    const t = await fx.user({ role: "TEACHER" });
    await prisma.user.update({ where: { id: t.id }, data: { password: await hash("matkhau123", 4) } });
    const tDev = dev("teacher");
    await webLogin({ email: t.email!, password: "matkhau123" }, { ip: "5.5.5.5", now: NOW, deviceHash: tDev });
    assert.ok(!(await isStudentDevice(tDev)));
    await login({ phone }, meta(tDev));
  });

  test("qua route: header X-Device-Id được băm (không lưu mã gốc); web-login đánh dấu máy; DELETE /me không cần mật khẩu", async () => {
    resetRateLimitsForTests();
    const s = await studentInClass("matkhau123");
    const phone = nextPhone();
    await addParentByPhone(s.id, { phone, relation: "Bà" });
    const raw = `android-${Date.now()}-route`;
    let res = await loginPOST(req("/api/m/v1/auth/login", { method: "POST", body: JSON.stringify({ phone }), headers: { "x-device-id": raw, "x-device-name": encodeURIComponent("Máy của Bà") } }));
    assert.equal(res.status, 200);
    const body = await res.json();
    const sess = await prisma.parentSession.findFirstOrThrow({ where: { parentId: body.parent.id }, orderBy: { createdAt: "desc" } });
    assert.equal(sess.deviceHash, hashDeviceId(raw));
    assert.ok(!JSON.stringify(sess).includes(raw));
    assert.equal(sess.deviceName, "Máy của Bà");
    // Mã máy quá ngắn → coi như không có
    assert.equal(hashDeviceId("abc"), null);
    // Học sinh đăng nhập web trên cùng máy qua route → lần sau phụ huynh bị chặn (403)
    const raw2 = `android-${Date.now()}-student`;
    res = await webLoginPOST(req("/api/m/v1/auth/web-login", { method: "POST", body: JSON.stringify({ email: s.email, password: "matkhau123" }), headers: { "x-device-id": raw2 } }));
    assert.equal(res.status, 200);
    res = await loginPOST(req("/api/m/v1/auth/login", { method: "POST", body: JSON.stringify({ phone }), headers: { "x-device-id": raw2 } }));
    assert.equal(res.status, 403);
    assert.equal((await res.json()).error.code, "DEVICE_BLOCKED");
    // Xoá tài khoản: body rỗng (app mới) hoặc { password } (app cũ) đều được
    res = await meDELETE(req("/api/m/v1/me", { method: "DELETE", headers: { authorization: `Bearer ${body.token}` } }));
    assert.equal(res.status, 200);
    assert.equal(await prisma.parent.count({ where: { phone } }), 0);
    // Số đã bị xoá → báo chưa có trong danh sách
    res = await loginPOST(req("/api/m/v1/auth/login", { method: "POST", body: JSON.stringify({ phone }) }));
    assert.equal(res.status, 401);
    assert.match((await res.json()).error.message, /chưa có trong danh sách/);
  });
});
