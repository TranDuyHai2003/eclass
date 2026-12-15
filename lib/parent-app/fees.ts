/**
 * Học phí theo tháng (PLAN-dot2-3 mục 3.7): thầy tự ghi trên web, phụ huynh xem trong app (số tiền, hạn, đã đóng, số buổi đã học) + nhắc hạn.
 * App không có phần thanh toán: tài khoản nhận, mã QR, "Tôi vừa chuyển khoản" (Đợt 4) đã bỏ 15/12/2026 (PLAN-hoc-phi-tu-dong mục 0).
 */
import { prisma } from "@/lib/prisma";
import { compareVietnameseName } from "@/lib/utils";
import { daysOfMonth, diffDays, formatDMY, formatMonth, isValidDay, isValidMonth, vnDay } from "@/shared/vn-date";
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
  /** Số buổi đã điểm danh trong tháng (có mặt + muộn) / tổng buổi đã điểm danh */
  attended: number;
  sessions: number;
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

type FeeRow = { id: string; month: string; amount: number; paidAmount: number; dueDay: string | null; note: string | null; paidAt: Date | null };
const toView = (r: FeeRow, today: string, att?: Map<string, { attended: number; sessions: number }>): FeeView => ({
  id: r.id,
  month: r.month,
  amount: r.amount,
  paidAmount: r.paidAmount,
  dueDay: r.dueDay,
  note: r.note,
  paidAt: r.paidAt?.toISOString() ?? null,
  status: feeStatus(r, today),
  attended: att?.get(r.month)?.attended ?? 0,
  sessions: att?.get(r.month)?.sessions ?? 0,
});

/** Học phí của con (app), kèm số buổi đã học mỗi tháng */
export async function listFeesForChild(studentId: string, now = new Date()): Promise<FeeView[]> {
  const rows = await prisma.tuitionFee.findMany({ where: { studentId }, orderBy: { month: "desc" }, take: 24 });
  if (rows.length === 0) return [];
  const months = rows.map((r) => r.month);
  const oldest = months[months.length - 1];
  const att = await prisma.attendance.findMany({ where: { studentId, session: { day: { gte: daysOfMonth(oldest)[0] } } }, select: { status: true, session: { select: { day: true } } } });
  const byMonth = new Map<string, { attended: number; sessions: number }>();
  for (const a of att) {
    const m = a.session.day.slice(0, 7);
    const cur = byMonth.get(m) ?? { attended: 0, sessions: 0 };
    cur.sessions++;
    if (a.status === "PRESENT" || a.status === "LATE") cur.attended++;
    byMonth.set(m, cur);
  }
  return rows.map((r) => toView(r, vnDay(now), byMonth));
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
  const students = await prisma.user.findMany({ where: { id: { in: input.studentIds }, role: "STUDENT" }, select: { id: true, name: true, tuitionFees: { where: { month: input.month }, select: { id: true, amount: true, paidAmount: true, dueDay: true } } } });
  let changed = 0;
  for (const s of students) {
    const cur = s.tuitionFees[0];
    if (cur && cur.amount === input.amount && cur.dueDay === dueDay) {
      await prisma.tuitionFee.update({ where: { id: cur.id }, data: { note, updatedById: input.teacherId } });
      continue;
    }
    await prisma.tuitionFee.upsert({
      where: { studentId_month: { studentId: s.id, month: input.month } },
      // Khoản đã đóng đủ mà tăng tiền → còn thiếu phần chênh, bỏ mốc đã đóng (lượt nhắc hạn chỉ xét khoản chưa có mốc này)
      update: { amount: input.amount, dueDay, note, updatedById: input.teacherId, ...(cur && input.amount > cur.paidAmount ? { paidAt: null } : {}) },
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

const STALE = "Khoản này vừa được cập nhật ở nơi khác. Hãy tải lại trang rồi xem lại.";
const feeForTeacher = async (feeId: string) => {
  const fee = await prisma.tuitionFee.findUnique({ where: { id: feeId }, select: { id: true, amount: true, paidAmount: true, month: true, studentId: true, student: { select: { name: true } } } });
  if (!fee) throw new FeeError("Không tìm thấy khoản phí.");
  return fee;
};

/**
 * Thầy ghi số tiền vừa nhận, cộng vào số đã đóng; đủ thì khoản thành "Đã đóng".
 * `expectedPaid`: số đã đóng thầy đang nhìn thấy — khác số trong DB (hai thầy cùng ghi, bấm hai lần) thì không ghi, tránh cộng đôi.
 */
export async function recordFeePayment(input: { feeId: string; received: number; expectedPaid: number; teacherId: string }, now = new Date()): Promise<{ paid: boolean; remaining: number }> {
  const fee = await feeForTeacher(input.feeId);
  const left = fee.amount - fee.paidAmount;
  if (fee.paidAmount !== input.expectedPaid) throw new FeeError(STALE);
  if (left <= 0) throw new FeeError("Khoản này đã đóng đủ rồi.");
  if (!Number.isInteger(input.received) || input.received <= 0) throw new FeeError("Số tiền chưa đúng (nhập số nguyên đồng, vd 500000).");
  if (input.received > left) throw new FeeError(`Nhiều hơn số còn thiếu (${fmtVnd(left)}). Hãy kiểm tra lại.`);
  const paidAmount = fee.paidAmount + input.received;
  const paid = paidAmount >= fee.amount;
  const r = await prisma.tuitionFee.updateMany({ where: { id: fee.id, paidAmount: fee.paidAmount, amount: fee.amount }, data: { paidAmount, paidAt: paid ? now : null, updatedById: input.teacherId } });
  if (r.count === 0) throw new FeeError(STALE);
  const first = (fee.student.name ?? "con").trim().split(/\s+/).pop();
  const month = formatMonth(fee.month).toLowerCase();
  await notifyStudentParents(fee.studentId, {
    type: "fee",
    title: paid ? `Đã nhận học phí ${month} của ${first}` : `Đã nhận một phần học phí ${month} của ${first}`,
    body: paid ? `Thầy đã ghi nhận ${fmtVnd(fee.amount)}. Cảm ơn gia đình.` : `Thầy đã nhận ${fmtVnd(input.received)}, còn ${fmtVnd(fee.amount - paidAmount)}.`,
    data: { screen: "fees" },
    dedupeKey: `fee:${fee.id}:paid:${now.getTime()}`,
    now,
  });
  return { paid, remaining: fee.amount - paidAmount };
}

/** Đánh dấu đã đóng đủ, hoặc bỏ đánh dấu (đưa số đã đóng về 0, kể cả phần đóng một phần) */
export async function markFeePaid(feeId: string, paid: boolean, teacherId: string, now = new Date()) {
  const fee = await feeForTeacher(feeId);
  if (!paid) {
    await prisma.tuitionFee.update({ where: { id: feeId }, data: { paidAmount: 0, paidAt: null, updatedById: teacherId } });
    return;
  }
  if (fee.paidAmount >= fee.amount) return; // bấm hai lần → không báo phụ huynh lần nữa
  await recordFeePayment({ feeId, received: fee.amount - fee.paidAmount, expectedPaid: fee.paidAmount, teacherId }, now);
}

export async function deleteFee(feeId: string) {
  await prisma.tuitionFee.deleteMany({ where: { id: feeId } });
}

/**
 * Nhắc học phí (gọi từ lượt nhắc hằng ngày), mỗi khoản mỗi loại một lần: trước hạn 3 ngày và quá hạn 1 ngày
 * (Đợt 4: đẩy "trong hạn mức" — 0–2 push có điều kiện mỗi tuần)
 */
export async function sendFeeReminders(now = new Date()): Promise<number> {
  const today = vnDay(now);
  const rows = await prisma.tuitionFee.findMany({ where: { dueDay: { not: null }, paidAt: null }, select: { id: true, month: true, amount: true, paidAmount: true, dueDay: true, studentId: true, student: { select: { name: true } } } });
  let n = 0;
  for (const f of rows) {
    const st = feeStatus(f, today);
    const first = (f.student.name ?? "con").trim().split(/\s+/).pop();
    if (st === "due_soon") {
      n += await notifyStudentParents(f.studentId, {
        type: "fee",
        title: `Sắp tới hạn học phí ${formatMonth(f.month).toLowerCase()} của ${first}`,
        body: `${fmtVnd(f.amount - f.paidAmount)} · hạn ${formatDMY(f.dueDay!)}. Mở app để xem chi tiết.`,
        data: { screen: "fees" },
        dedupeKey: `fee:${f.id}:soon`,
        push: "quota",
        now,
      });
    } else if (st === "overdue" && diffDays(f.dueDay!, today) >= 1) {
      n += await notifyStudentParents(f.studentId, {
        type: "fee",
        title: `Học phí ${formatMonth(f.month).toLowerCase()} của ${first} đã quá hạn`,
        body: `Còn ${fmtVnd(f.amount - f.paidAmount)} (hạn ${formatDMY(f.dueDay!)}). Nếu gia đình đã đóng, hãy gọi hoặc nhắn thầy để thầy kiểm tra.`,
        data: { screen: "fees" },
        dedupeKey: `fee:${f.id}:overdue`,
        push: "quota",
        now,
      });
    }
  }
  return n;
}
