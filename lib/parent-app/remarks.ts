/** Nhận xét định kỳ theo tháng (PLAN-dot2-3 mục 3.4) */
import { prisma } from "@/lib/prisma";
import { formatMonth, isValidMonth } from "@/shared/vn-date";
import { notifyStudentParents } from "./notify";

export class RemarkError extends Error {}
import { REMARK_EDIT_DAYS, REMARK_MAX } from "./shared";
export { REMARK_EDIT_DAYS, REMARK_MAX } from "./shared";

export interface RemarkView {
  id: string;
  period: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export async function listRemarksForChild(studentId: string, limit = 24): Promise<RemarkView[]> {
  const rows = await prisma.studentRemark.findMany({ where: { studentId }, orderBy: [{ period: "desc" }, { createdAt: "desc" }], take: limit });
  return rows.map((r) => ({ id: r.id, period: r.period, content: r.content, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() }));
}

/** Nhận xét mới nhất của một tháng cho từng học sinh của lớp (màn thầy) */
export async function remarksOfClass(classId: string, period: string): Promise<Map<string, RemarkView>> {
  const rows = await prisma.studentRemark.findMany({ where: { period, student: { classId } }, orderBy: { createdAt: "desc" } });
  const m = new Map<string, RemarkView>();
  for (const r of rows) if (!m.has(r.studentId)) m.set(r.studentId, { id: r.id, period: r.period, content: r.content, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() });
  return m;
}

/** Thầy viết: còn trong 7 ngày thì sửa bản cũ của tháng đó, không thì tạo bản mới; báo phụ huynh */
export async function saveRemark(input: { studentId: string; period: string; content: string; teacherId: string }, now = new Date()): Promise<RemarkView> {
  const content = input.content.trim();
  if (!isValidMonth(input.period)) throw new RemarkError("Tháng chưa đúng.");
  if (!content) throw new RemarkError("Hãy nhập nhận xét.");
  if (content.length > REMARK_MAX) throw new RemarkError(`Nhận xét tối đa ${REMARK_MAX} ký tự.`);
  const student = await prisma.user.findFirst({ where: { id: input.studentId, role: "STUDENT" }, select: { id: true, name: true } });
  if (!student) throw new RemarkError("Không tìm thấy học sinh.");
  const latest = await prisma.studentRemark.findFirst({ where: { studentId: input.studentId, period: input.period }, orderBy: { createdAt: "desc" } });
  const editable = latest && now.getTime() - latest.createdAt.getTime() < REMARK_EDIT_DAYS * 86_400_000;
  const row = editable
    ? await prisma.studentRemark.update({ where: { id: latest.id }, data: { content } })
    : await prisma.studentRemark.create({ data: { studentId: input.studentId, period: input.period, content, createdById: input.teacherId, createdAt: now } });
  const first = (student.name ?? "con").trim().split(/\s+/).pop();
  await notifyStudentParents(input.studentId, {
    type: "remark",
    title: `Thầy nhận xét ${first} ${formatMonth(input.period).toLowerCase()}`,
    body: content.length > 140 ? `${content.slice(0, 140)}…` : content,
    data: { screen: "remarks", id: row.id },
    dedupeKey: `remark:${row.id}:${row.updatedAt.getTime()}`,
    now,
  });
  return { id: row.id, period: row.period, content: row.content, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
}
