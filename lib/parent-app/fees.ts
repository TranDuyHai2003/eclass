/** Học phí theo tháng (PLAN-dot2-3 mục 3.7): ghi nhận + nhắc, không thanh toán trong app */
import { prisma } from "@/lib/prisma";
import { compareVietnameseName } from "@/lib/utils";
import { diffDays, formatDMY, formatMonth, isValidDay, isValidMonth, vnDay } from "@/shared/vn-date";
import { notifyStudentParents } from "./notify";

export class FeeError extends Error {}
import { FEE_NOTE_MAX } from "./shared";
export { FEE_NOTE_MAX } from "./shared";
export const FEE_MAX = 100_000_000;
export type FeeStatus = "paid" | "due_soon" | "overdue" | "unpaid";

export interface FeeView {
  id: string;
  month: string;
  amount: number;
  paidAmount: number;
  dueDay: string | null;
  note: string | null;
  paidAt: string | null;
  status: FeeStatus;
}

/** Trạng thái (thuần): đã đóng đủ / sắp hạn (≤ 3 ngày) / quá hạn / chưa đóng */
export function feeStatus(f: { amount: number; paidAmount: number; dueDay: string | null }, today: string): FeeStatus {
  if (f.paidAmount >= f.amount) return "paid";
  if (f.dueDay) {
    if (today > f.dueDay) return "overdue";
    if (diffDays(today, f.dueDay) <= 3) return "due_soon";
  }
  return "unpaid";
}

export const fmtVnd = (n: number) => `${n.toLocaleString("vi-VN")} ₫`;

const toView = (r: { id: string; month: string; amount: number; paidAmount: number; dueDay: string | null; note: string | null; paidAt: Date | null }, today: string): FeeView => ({
  id: r.id,
  month: r.month,
  amount: r.amount,
  paidAmount: r.paidAmount,
  dueDay: r.dueDay,
  note: r.note,
  paidAt: r.paidAt?.toISOString() ?? null,
  status: feeStatus(r, today),
});

export async function listFeesForChild(studentId: string, now = new Date()): Promise<FeeView[]> {
  const rows = await prisma.tuitionFee.findMany({ where: { studentId }, orderBy: { month: "desc" }, take: 24 });
  return rows.map((r) => toView(r, vnDay(now)));
}

export interface ClassFeeRow {
  studentId: string;
  name: string;
  fee: FeeView | null;
}

/** Bảng học phí một lớp một tháng (thầy) */
export async function listClassFees(classId: string, month: string, now = new Date()): Promise<ClassFeeRow[]> {
  const students = await prisma.user.findMany({
    where: { classId, role: "STUDENT", studentType: "OFFLINE", isApproved: true, isDemo: false },
    select: { id: true, name: true, tuitionFees: { where: { month }, take: 1 } },
  });
  students.sort((a, b) => compareVietnameseName(a.name, b.name));
  const today = vnDay(now);
  return students.map((s) => ({ studentId: s.id, name: s.name ?? "Học sinh", fee: s.tuitionFees[0] ? toView(s.tuitionFees[0], today) : null }));
}

function validateFee(amount: number, dueDay: string | null, note: string | null) {
  if (!Number.isInteger(amount) || amount <= 0 || amount > FEE_MAX) throw new FeeError("Số tiền chưa đúng (nhập số nguyên đồng, vd 1500000).");
  if (dueDay && !isValidDay(dueDay)) throw new FeeError("Hạn đóng chưa đúng.");
  if (note && note.length > FEE_NOTE_MAX) throw new FeeError(`Ghi chú tối đa ${FEE_NOTE_MAX} ký tự.`);
}

/** Đặt (hoặc sửa) học phí tháng cho nhiều học sinh; học sinh đã có phí tháng đó thì chỉ đổi số tiền / hạn / ghi chú */
export async function setFees(input: { studentIds: string[]; month: string; amount: number; dueDay: string | null; note: string | null; teacherId: string }, now = new Date()): Promise<number> {
  if (!isValidMonth(input.month)) throw new FeeError("Tháng chưa đúng.");
  const note = input.note?.trim() || null;
  const dueDay = input.dueDay?.trim() || null;
  validateFee(input.amount, dueDay, note);
  if (input.studentIds.length === 0) throw new FeeError("Chưa chọn học sinh.");
  const students = await prisma.user.findMany({ where: { id: { in: input.studentIds }, role: "STUDENT" }, select: { id: true, name: true, tuitionFees: { where: { month: input.month }, select: { id: true, amount: true, dueDay: true } } } });
  let changed = 0;
  for (const s of students) {
    const cur = s.tuitionFees[0];
    if (cur && cur.amount === input.amount && cur.dueDay === dueDay) {
      await prisma.tuitionFee.update({ where: { id: cur.id }, data: { note, updatedById: input.teacherId } });
      continue;
    }
    await prisma.tuitionFee.upsert({
      where: { studentId_month: { studentId: s.id, month: input.month } },
      update: { amount: input.amount, dueDay, note, updatedById: input.teacherId },
      create: { studentId: s.id, month: input.month, amount: input.amount, dueDay, note, createdById: input.teacherId },
    });
    changed++;
    const first = (s.name ?? "con").trim().split(/\s+/).pop();
    await notifyStudentParents(s.id, {
      type: "fee",
      title: `Học phí ${formatMonth(input.month).toLowerCase()} của ${first}: ${fmtVnd(input.amount)}`,
      body: dueDay ? `Hạn đóng ${formatDMY(dueDay)}.${note ? ` ${note}` : ""}` : note ?? "Đóng trực tiếp cho thầy hoặc theo hướng dẫn của thầy.",
      data: { screen: "fees" },
      dedupeKey: `fee:${s.id}:${input.month}:${input.amount}:${dueDay ?? ""}`,
      now,
    });
  }
  return changed;
}

/** Đánh dấu đã đóng đủ (hoặc bỏ đánh dấu) */
export async function markFeePaid(feeId: string, paid: boolean, teacherId: string, now = new Date()) {
  const fee = await prisma.tuitionFee.findUnique({ where: { id: feeId }, select: { id: true, amount: true, month: true, studentId: true, student: { select: { name: true } } } });
  if (!fee) throw new FeeError("Không tìm thấy khoản phí.");
  await prisma.tuitionFee.update({ where: { id: feeId }, data: paid ? { paidAmount: fee.amount, paidAt: now, updatedById: teacherId } : { paidAmount: 0, paidAt: null, updatedById: teacherId } });
  if (paid) {
    const first = (fee.student.name ?? "con").trim().split(/\s+/).pop();
    await notifyStudentParents(fee.studentId, {
      type: "fee",
      title: `Đã nhận học phí ${formatMonth(fee.month).toLowerCase()} của ${first}`,
      body: `Thầy đã ghi nhận ${fmtVnd(fee.amount)}. Cảm ơn gia đình.`,
      data: { screen: "fees" },
      dedupeKey: `fee:${fee.id}:paid:${now.getTime()}`,
      now,
    });
  }
}

export async function deleteFee(feeId: string) {
  await prisma.tuitionFee.deleteMany({ where: { id: feeId } });
}

/** Nhắc trước hạn 3 ngày (gọi từ lượt nhắc hằng ngày), mỗi khoản một lần */
export async function sendFeeReminders(now = new Date()): Promise<number> {
  const today = vnDay(now);
  const rows = await prisma.tuitionFee.findMany({ where: { dueDay: { gte: today }, paidAt: null }, select: { id: true, month: true, amount: true, paidAmount: true, dueDay: true, studentId: true, student: { select: { name: true } } } });
  let n = 0;
  for (const f of rows) {
    if (feeStatus(f, today) !== "due_soon") continue;
    const first = (f.student.name ?? "con").trim().split(/\s+/).pop();
    n += await notifyStudentParents(f.studentId, {
      type: "fee",
      title: `Sắp tới hạn học phí ${formatMonth(f.month).toLowerCase()} của ${first}`,
      body: `${fmtVnd(f.amount - f.paidAmount)} · hạn ${formatDMY(f.dueDay!)}.`,
      data: { screen: "fees" },
      dedupeKey: `fee:${f.id}:soon`,
      now,
    });
  }
  return n;
}
