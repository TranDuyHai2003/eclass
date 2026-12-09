/** Quyền xem con: MỌI route children/{id}/* đi qua requireChild (PLAN mục 7) */
import { prisma } from "@/lib/prisma";
import { ParentError } from "@/lib/parent/errors";
import { firstNameOf } from "@/lib/parent/link-code";
import type { Child } from "@/shared/parent-api";

export const CHILD_NOT_FOUND_MESSAGE = "Con này không còn trong tài khoản của bạn. Nếu cần xem lại, hãy gọi thầy.";

const childSelect = { id: true, name: true, image: true, studentType: true, classId: true, level: true, studyClass: { select: { name: true } } } as const;
type ChildRow = { id: string; name: string | null; image: string | null; studentType: "ONLINE" | "OFFLINE"; classId: string | null; studyClass: { name: string } | null };

export const toChild = (s: ChildRow, relation: string): Child => ({
  id: s.id,
  name: s.name || "Học sinh",
  firstName: firstNameOf(s.name),
  className: s.studyClass?.name ?? null,
  studentType: s.studentType,
  avatarUrl: s.image,
  relation,
});

export interface ChildCtx extends Child {
  classId: string | null;
}

/** Liên kết phải có thật ở thời điểm gọi; không tin danh sách con app đang giữ. Không có → 404 CHILD_NOT_FOUND. */
export async function requireChild(parentId: string, childId: string): Promise<ChildCtx> {
  const link = await prisma.parentLink.findUnique({ where: { parentId_studentId: { parentId, studentId: childId } }, select: { relation: true, student: { select: childSelect } } });
  if (!link || link.student.id !== childId) throw new ParentError("CHILD_NOT_FOUND", CHILD_NOT_FOUND_MESSAGE);
  return { ...toChild(link.student, link.relation), classId: link.student.classId };
}

export async function listChildren(parentId: string): Promise<Child[]> {
  const rows = await prisma.parentLink.findMany({ where: { parentId }, orderBy: { createdAt: "asc" }, select: { relation: true, student: { select: childSelect } } });
  return rows.map((r) => toChild(r.student, r.relation));
}
