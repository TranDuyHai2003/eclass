/** Liên kết phụ huynh ↔ con: tạo (có giới hạn), gỡ, liệt kê — dùng cho web của thầy / học sinh và API app */
import { prisma } from "@/lib/prisma";
import { compareVietnameseName } from "@/lib/utils";
import { ParentError } from "./errors";
import { consumeLinkCode } from "./link-code";
import { MAX_CHILDREN_PER_PARENT, MAX_PARENTS_PER_CHILD, isRelation, maskPhone, type Relation } from "./shared";

import type { Tx } from "@/lib/points/engine";

export interface LinkedChild {
  id: string;
  name: string;
  className: string | null;
  studentType: "ONLINE" | "OFFLINE";
  image: string | null;
  relation: string;
}

/**
 * Tạo liên kết trong giao dịch của người gọi. Kiểm: con là học sinh đã duyệt không demo; con chưa đủ 4 phụ huynh;
 * phụ huynh chưa đủ 6 con; chưa liên kết trước đó (unique → ALREADY_LINKED kể cả khi hai yêu cầu chen nhau).
 */
export async function createLink(tx: Tx, parentId: string, studentId: string, relation: Relation): Promise<LinkedChild> {
  if (!isRelation(relation)) throw new ParentError("VALIDATION", "Hãy chọn bạn là gì của con (Bố / Mẹ / Ông / Bà / Người giám hộ / Khác).");
  const student = await tx.user.findFirst({
    where: { id: studentId, role: "STUDENT", isApproved: true, isDemo: false },
    select: { id: true, name: true, image: true, studentType: true, studyClass: { select: { name: true } }, _count: { select: { parentLinks: true } } },
  });
  if (!student) throw new ParentError("LINK_CODE_INVALID", "Học sinh này hiện không liên kết được. Hãy hỏi thầy.");
  if (await tx.parentLink.findUnique({ where: { parentId_studentId: { parentId, studentId } } })) {
    throw new ParentError("ALREADY_LINKED", `Bạn đã theo dõi ${student.name || "bạn này"} rồi.`);
  }
  if (student._count.parentLinks >= MAX_PARENTS_PER_CHILD) {
    throw new ParentError("LINK_LIMIT", `${student.name || "Bạn này"} đã có ${MAX_PARENTS_PER_CHILD} phụ huynh theo dõi. Hãy nhờ thầy gỡ bớt.`);
  }
  const mine = await tx.parentLink.count({ where: { parentId } });
  if (mine >= MAX_CHILDREN_PER_PARENT) throw new ParentError("LINK_LIMIT", `Mỗi tài khoản chỉ theo dõi tối đa ${MAX_CHILDREN_PER_PARENT} con.`);
  try {
    await tx.parentLink.create({ data: { parentId, studentId, relation } });
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") throw new ParentError("ALREADY_LINKED", `Bạn đã theo dõi ${student.name || "bạn này"} rồi.`);
    throw e;
  }
  return { id: student.id, name: student.name || "Học sinh", className: student.studyClass?.name ?? null, studentType: student.studentType, image: student.image, relation };
}

/** Nhập mã → liên kết, một giao dịch (mã hỏng giữa chừng thì không có liên kết; hai người cùng mã thì một người được) */
export async function linkByCode(parentId: string, code: string, relation: Relation, now: Date = new Date()): Promise<LinkedChild> {
  return prisma.$transaction(async (tx) => {
    const studentId = await consumeLinkCode(tx, code, now);
    return createLink(tx, parentId, studentId, relation);
  });
}

/** Gỡ liên kết (thầy, học sinh hoặc chính phụ huynh). Không có → false. */
export async function unlink(parentId: string, studentId: string): Promise<boolean> {
  const r = await prisma.parentLink.deleteMany({ where: { parentId, studentId } });
  return r.count > 0;
}

export interface ParentOfStudent {
  parentId: string;
  name: string;
  relation: string;
  phoneMasked: string;
  createdAt: Date;
}

export async function getParentsOfStudent(studentId: string): Promise<ParentOfStudent[]> {
  const rows = await prisma.parentLink.findMany({
    where: { studentId },
    orderBy: { createdAt: "asc" },
    select: { relation: true, createdAt: true, parent: { select: { id: true, name: true, phone: true } } },
  });
  return rows.map((r) => ({ parentId: r.parent.id, name: r.parent.name, relation: r.relation, phoneMasked: maskPhone(r.parent.phone), createdAt: r.createdAt }));
}

export interface StudentWithParents {
  id: string;
  name: string;
  studentType: "ONLINE" | "OFFLINE";
  /** Không tạo được mã (chưa duyệt / demo) */
  linkable: boolean;
  parents: ParentOfStudent[];
  /** Mã còn hạn tới (ISO) nếu có */
  activeCodeUntil: string | null;
}

/** Trang Phụ huynh của thầy: học sinh của một lớp kèm phụ huynh và mã còn hạn */
export async function getStudentsWithParents(classId: string, now: Date = new Date()): Promise<StudentWithParents[]> {
  const students = await prisma.user.findMany({
    where: { classId, role: "STUDENT", isDemo: false, studentType: "OFFLINE" }, // chốt 10/12: chỉ học sinh học tại lớp
    select: {
      id: true,
      name: true,
      studentType: true,
      isApproved: true,
      parentLinks: { orderBy: { createdAt: "asc" }, select: { relation: true, createdAt: true, parent: { select: { id: true, name: true, phone: true } } } },
      parentLinkCodes: { where: { usedAt: null, revokedAt: null, expiresAt: { gt: now } }, orderBy: { createdAt: "desc" }, take: 1, select: { expiresAt: true } },
    },
  });
  students.sort((a, b) => compareVietnameseName(a.name, b.name));
  return students.map((s) => ({
    id: s.id,
    name: s.name || "Học sinh",
    studentType: s.studentType,
    linkable: s.isApproved,
    parents: s.parentLinks.map((r) => ({ parentId: r.parent.id, name: r.parent.name, relation: r.relation, phoneMasked: maskPhone(r.parent.phone), createdAt: r.createdAt })),
    activeCodeUntil: s.parentLinkCodes[0]?.expiresAt.toISOString() ?? null,
  }));
}

/** Các con của một phụ huynh (API GET /children) */
export async function getChildren(parentId: string): Promise<LinkedChild[]> {
  const rows = await prisma.parentLink.findMany({
    where: { parentId },
    orderBy: { createdAt: "asc" },
    select: { relation: true, student: { select: { id: true, name: true, image: true, studentType: true, studyClass: { select: { name: true } } } } },
  });
  return rows.map((r) => ({ id: r.student.id, name: r.student.name || "Học sinh", className: r.student.studyClass?.name ?? null, studentType: r.student.studentType, image: r.student.image, relation: r.relation }));
}
