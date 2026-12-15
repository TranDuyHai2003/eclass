/**
 * Học phí: thầy ghi tay trên web (docs/ai-reviews/parent-app/PLAN-hoc-phi-tu-dong.md mục 0): nhận một phần / đủ, chống cộng đôi, bỏ đánh dấu.
 * Khoản phí trong file này không đặt hạn để không lọt vào lượt nhắc hạn của file test khác.
 */
import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@/lib/prisma";
import { createParent } from "@/lib/parent/account";
import { createLinkCode } from "@/lib/parent/link-code";
import { linkByCode } from "@/lib/parent/links";
import { configurePush } from "@/lib/parent-app/push";
import { FeeError, listFeesForChild, markFeePaid, recordFeePayment, setFees } from "@/lib/parent-app/fees";
import { createFixture, disconnect } from "./helpers/fixtures";

const fx = createFixture();
const phones: string[] = [];
const NOW = new Date("2026-12-16T15:00:00+07:00");
const MONTH = "2026-12";
before(() => configurePush({ transport: async (m) => m.map(() => ({ status: "ok" as const })), resetThrottle: true, autoSweep: false }));
after(async () => {
  configurePush({ transport: null, autoSweep: true });
  await prisma.parent.deleteMany({ where: { phone: { in: phones } } });
  await fx.cleanup();
  await disconnect();
});

let pn = 0;
/** Học sinh có phụ huynh và một khoản 1.500.000 */
async function family() {
  const teacher = await fx.user({ role: "TEACHER" });
  const child = await fx.user({});
  const phone = `08${String(Date.now() % 1_000_000).padStart(6, "0")}${String(++pn).padStart(2, "0")}`;
  phones.push(phone);
  const parent = await prisma.$transaction((tx) => createParent(tx, { name: "Mẹ An", phone, password: "matkhau123" }));
  await linkByCode(parent.id, (await createLinkCode(child.id, teacher.id)).code, "Mẹ");
  await setFees({ studentIds: [child.id], month: MONTH, amount: 1_500_000, dueDay: null, note: null, teacherId: teacher.id }, NOW);
  const fee = await prisma.tuitionFee.findFirstOrThrow({ where: { studentId: child.id } });
  return { teacher, child, parent, feeId: fee.id };
}
const row = (id: string) => prisma.tuitionFee.findUniqueOrThrow({ where: { id } });
const received = (parentId: string) => prisma.parentNotification.findMany({ where: { parentId, type: "fee", title: { startsWith: "Đã nhận" } }, orderBy: { createdAt: "asc" } });
const later = (min: number) => new Date(NOW.getTime() + min * 60_000);
const feeError = (p: Promise<unknown>, re: RegExp) => assert.rejects(p, (e: unknown) => e instanceof FeeError && re.test(e.message));

test("nhận một phần rồi nhận nốt: cộng dồn, phụ huynh thấy thông báo, đủ thì có mốc đã đóng", async () => {
  const a = await family();
  assert.deepEqual(await recordFeePayment({ feeId: a.feeId, received: 1_000_000, expectedPaid: 0, teacherId: a.teacher.id }, later(1)), { paid: false, remaining: 500_000 });
  let v = (await listFeesForChild(a.child.id, NOW))[0];
  assert.deepEqual([v.status, v.paidAmount, v.paidAt], ["unpaid", 1_000_000, null]);
  assert.deepEqual(await recordFeePayment({ feeId: a.feeId, received: 500_000, expectedPaid: 1_000_000, teacherId: a.teacher.id }, later(2)), { paid: true, remaining: 0 });
  v = (await listFeesForChild(a.child.id, NOW))[0];
  assert.deepEqual([v.status, v.paidAmount, v.paidAt], ["paid", 1_500_000, later(2).toISOString()]);
  const n = await received(a.parent.id);
  assert.deepEqual(n.map((x) => x.body), ["Thầy đã nhận 1.000.000 ₫, còn 500.000 ₫.", "Thầy đã ghi nhận 1.500.000 ₫. Cảm ơn gia đình."]);
  assert.match(n[0].title, /^Đã nhận một phần học phí tháng 12\/2026/);
  await feeError(recordFeePayment({ feeId: a.feeId, received: 1, expectedPaid: 1_500_000, teacherId: a.teacher.id }), /đóng đủ/);
});

test("bấm nhiều lần / hai thầy cùng ghi: chỉ một lần được cộng", async () => {
  const a = await family();
  const pay = () => recordFeePayment({ feeId: a.feeId, received: 500_000, expectedPaid: 0, teacherId: a.teacher.id }, later(1));
  const rs = await Promise.allSettled([pay(), pay(), pay()]);
  assert.equal(rs.filter((x) => x.status === "fulfilled").length, 1);
  for (const x of rs) if (x.status === "rejected") assert.ok(x.reason instanceof FeeError && /cập nhật ở nơi khác/.test(x.reason.message));
  await feeError(pay(), /cập nhật ở nơi khác/); // trang cũ chưa tải lại
  assert.equal((await row(a.feeId)).paidAmount, 500_000);
});

test("số tiền sai / nhiều hơn số còn thiếu / khoản không có → không ghi", async () => {
  const a = await family();
  const pay = (n: number) => recordFeePayment({ feeId: a.feeId, received: n, expectedPaid: 0, teacherId: a.teacher.id });
  for (const bad of [0, -1, 1.5, NaN]) await feeError(pay(bad), /Số tiền chưa đúng/);
  await feeError(pay(1_500_001), /Nhiều hơn số còn thiếu \(1\.500\.000 ₫\)/);
  await feeError(recordFeePayment({ feeId: "khong-co", received: 1, expectedPaid: 0, teacherId: a.teacher.id }), /Không tìm thấy/);
  assert.equal((await row(a.feeId)).paidAmount, 0);
});

test("Đã đóng sau khi nhận một phần; bấm hai lần chỉ báo một lần; bỏ đánh dấu về 0; tăng học phí sau khi đóng đủ → còn thiếu phần chênh", async () => {
  const a = await family();
  await recordFeePayment({ feeId: a.feeId, received: 500_000, expectedPaid: 0, teacherId: a.teacher.id }, later(1));
  await markFeePaid(a.feeId, true, a.teacher.id, later(2));
  await markFeePaid(a.feeId, true, a.teacher.id, later(3));
  assert.equal((await received(a.parent.id)).length, 2);
  await setFees({ studentIds: [a.child.id], month: MONTH, amount: 1_800_000, dueDay: null, note: null, teacherId: a.teacher.id }, later(4));
  let r = await row(a.feeId);
  assert.deepEqual([r.paidAmount, r.paidAt], [1_500_000, null]);
  await markFeePaid(a.feeId, false, a.teacher.id, later(5));
  r = await row(a.feeId);
  assert.deepEqual([r.paidAmount, r.paidAt], [0, null]);
});
