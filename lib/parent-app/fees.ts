/**
 * Học phí theo tháng (PLAN-dot2-3 mục 3.7, Đợt 4): ghi nhận + nhắc; app không thu tiền nhưng (Đợt 4) hiện tài khoản nhận,
 * nội dung chuyển khoản chuẩn, mã VietQR, nút "Tôi vừa chuyển khoản" (khoá 24 giờ) và số buổi đã học trong tháng.
 */
import { prisma } from "@/lib/prisma";
import { compareVietnameseName } from "@/lib/utils";
import { ParentError } from "@/lib/parent/errors";
import { foldText } from "@/lib/text-fold";
import { daysOfMonth, diffDays, formatDMY, formatMonth, isValidDay, isValidMonth, vnDay } from "@/shared/vn-date";
import { notifyStudentParents, notifyTeachers } from "./notify";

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
  /** Đợt 4 */
  claimedAt: string | null;
  /** Nội dung chuyển khoản chuẩn, null khi đã đóng */
  transferContent: string | null;
  /** Ảnh VietQR (null khi chưa cấu hình tài khoản nhận hoặc đã đóng) */
  qrUrl: string | null;
  /** Số buổi đã điểm danh trong tháng (có mặt + muộn) / tổng buổi đã điểm danh */
  attended: number;
  sessions: number;
}

export interface BankInfo {
  bankCode: string;
  account: string;
  holder: string;
}
/** Khoá "Tôi vừa chuyển khoản" 24 giờ */
export const CLAIM_LOCK_MS = 24 * 3_600_000;

/** "TDHT1226 AN K7MX": đầu mối + tháng/năm + tên không dấu + 4 ký tự cuối mã học sinh (thuần, có test) */
export function transferContent(month: string, studentName: string | null, studentId: string): string {
  const first = foldText(studentName).split(" ").filter(Boolean).pop() ?? "hs";
  return `TDHT${month.slice(5, 7)}${month.slice(2, 4)} ${first.toUpperCase()} ${studentId.slice(-4).toUpperCase()}`;
}
/** Ảnh VietQR (img.vietqr.io) — không cần tài khoản dịch vụ; ngân hàng nhận là mã ngắn (MB, VCB…) hoặc BIN */
export function qrUrl(bank: BankInfo | null | undefined, amount: number, content: string): string | null {
  if (!bank || !bank.bankCode || !bank.account) return null;
  const q = new URLSearchParams({ amount: String(amount), addInfo: content, accountName: bank.holder });
  return `https://img.vietqr.io/image/${encodeURIComponent(bank.bankCode)}-${encodeURIComponent(bank.account)}-compact2.png?${q}`;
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

type FeeRow = { id: string; month: string; amount: number; paidAmount: number; dueDay: string | null; note: string | null; paidAt: Date | null; claimedAt?: Date | null; studentId?: string };
const toView = (r: FeeRow, today: string, extra?: { student: { name: string | null; id: string }; bank: BankInfo | null; att: Map<string, { attended: number; sessions: number }> }): FeeView => {
  const status = feeStatus(r, today);
  const content = extra && status !== "paid" ? transferContent(r.month, extra.student.name, extra.student.id) : null;
  return {
    id: r.id,
    month: r.month,
    amount: r.amount,
    paidAmount: r.paidAmount,
    dueDay: r.dueDay,
    note: r.note,
    paidAt: r.paidAt?.toISOString() ?? null,
    status,
    claimedAt: r.claimedAt?.toISOString() ?? null,
    transferContent: content,
    qrUrl: content ? qrUrl(extra?.bank, r.amount - r.paidAmount, content) : null,
    attended: extra?.att.get(r.month)?.attended ?? 0,
    sessions: extra?.att.get(r.month)?.sessions ?? 0,
  };
};

/** Học phí của con (app): kèm nội dung CK, QR (nếu thầy cấu hình tài khoản nhận) và số buổi đã học mỗi tháng */
export async function listFeesForChild(studentId: string, now = new Date(), bank: BankInfo | null = null): Promise<FeeView[]> {
  const rows = await prisma.tuitionFee.findMany({ where: { studentId }, orderBy: { month: "desc" }, take: 24 });
  if (rows.length === 0) return [];
  const student = await prisma.user.findUniqueOrThrow({ where: { id: studentId }, select: { id: true, name: true } });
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
  return rows.map((r) => toView(r, vnDay(now), { student, bank, att: byMonth }));
}

/** Phụ huynh bấm "Tôi vừa chuyển khoản": ghi mốc, khoá 24 giờ, chuông cho thầy. Khoản đã đóng → lỗi. */
export async function claimFee(input: { parentId: string; parentName: string; studentId: string; childName: string; feeId: string }, now = new Date()): Promise<FeeView> {
  const fee = await prisma.tuitionFee.findFirst({ where: { id: input.feeId, studentId: input.studentId } });
  if (!fee) throw new ParentError("NOT_FOUND", "Không tìm thấy khoản phí này.");
  if (feeStatus(fee, vnDay(now)) === "paid") throw new ParentError("VALIDATION", "Khoản này thầy đã ghi nhận đóng đủ rồi.");
  if (fee.claimedAt && now.getTime() - fee.claimedAt.getTime() < CLAIM_LOCK_MS) throw new ParentError("VALIDATION", "Bạn đã báo rồi. Thầy sẽ kiểm tra và ghi nhận trong hôm nay, không cần báo lại.");
  const updated = await prisma.tuitionFee.update({ where: { id: fee.id }, data: { claimedAt: now } });
  await notifyTeachers("Phụ huynh báo đã chuyển khoản", `${input.parentName} báo đã chuyển học phí ${formatMonth(fee.month).toLowerCase()} của ${input.childName} (${fmtVnd(fee.amount - fee.paidAmount)}). Kiểm tra tài khoản rồi bấm "Đã đóng".`, `/teacher/fees?month=${fee.month}`);
  return toView(updated, vnDay(now));
}

export interface ClassFeeRow {
  studentId: string;
  name: string;
  fee: FeeView | null;
}
/** Nhãn cho thầy: phụ huynh vừa báo chuyển khoản (chưa ghi nhận) */
export const feeClaimed = (f: FeeView | null) => !!f && f.status !== "paid" && !!f.claimedAt;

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

/**
 * Nhắc học phí (gọi từ lượt nhắc hằng ngày), mỗi khoản mỗi loại một lần: trước hạn 3 ngày và quá hạn 1 ngày
 * (Đợt 4: đẩy "trong hạn mức" — 0–2 push có điều kiện mỗi tuần; phụ huynh đã báo chuyển khoản thì không nhắc quá hạn)
 */
export async function sendFeeReminders(now = new Date()): Promise<number> {
  const today = vnDay(now);
  const rows = await prisma.tuitionFee.findMany({ where: { dueDay: { not: null }, paidAt: null }, select: { id: true, month: true, amount: true, paidAmount: true, dueDay: true, claimedAt: true, studentId: true, student: { select: { name: true } } } });
  let n = 0;
  for (const f of rows) {
    const st = feeStatus(f, today);
    const first = (f.student.name ?? "con").trim().split(/\s+/).pop();
    if (st === "due_soon") {
      n += await notifyStudentParents(f.studentId, {
        type: "fee",
        title: `Sắp tới hạn học phí ${formatMonth(f.month).toLowerCase()} của ${first}`,
        body: `${fmtVnd(f.amount - f.paidAmount)} · hạn ${formatDMY(f.dueDay!)}. Mở app để xem cách đóng.`,
        data: { screen: "fees" },
        dedupeKey: `fee:${f.id}:soon`,
        push: "quota",
        now,
      });
    } else if (st === "overdue" && !f.claimedAt && diffDays(f.dueDay!, today) >= 1) {
      n += await notifyStudentParents(f.studentId, {
        type: "fee",
        title: `Học phí ${formatMonth(f.month).toLowerCase()} của ${first} đã quá hạn`,
        body: `Còn ${fmtVnd(f.amount - f.paidAmount)} (hạn ${formatDMY(f.dueDay!)}). Nếu gia đình đã đóng, hãy bấm "Tôi vừa chuyển khoản" trong app để thầy kiểm tra.`,
        data: { screen: "fees" },
        dedupeKey: `fee:${f.id}:overdue`,
        push: "quota",
        now,
      });
    }
  }
  return n;
}
