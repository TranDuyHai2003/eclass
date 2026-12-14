/** Liên kết phụ huynh ↔ con: tạo (có giới hạn), gỡ, liệt kê — dùng cho web của thầy / học sinh và API app */
import { prisma } from "@/lib/prisma";
import { compareVietnameseName } from "@/lib/utils";
import { ParentError } from "./errors";
import { consumeLinkCode } from "./link-code";
import { MAX_CHILDREN_PER_PARENT, MAX_PARENTS_PER_CHILD, isRelation, maskPhone, type Relation } from "./shared";
import { awardOnce, lockWallet, runPointsSafely, type Tx } from "@/lib/points/engine";
import { POINTS } from "@/lib/points/config";

export interface LinkedChild {
  id: string;
  name: string;
  className: string | null;
  studentType: "ONLINE" | "OFFLINE";
  image: string | null;
  relation: string;
  /** Đợt 4: thầy tắt → không thấy học phí */
  canViewBilling: boolean;
  /** Liên kết đầu tiên của học sinh này (để cộng xu một lần, sau giao dịch) */
  firstLink?: boolean;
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
  return { id: student.id, name: student.name || "Học sinh", className: student.studyClass?.name ?? null, studentType: student.studentType, image: student.image, relation, canViewBilling: true, firstLink: student._count.parentLinks === 0 };
}

/**
 * Đợt 4: lần đầu học sinh có phụ huynh dùng app → +xu một lần (khoá theo học sinh). Gọi SAU giao dịch tạo liên kết
 * (runPointsSafely nuốt lỗi, không bao giờ làm hỏng việc liên kết).
 */
export async function awardFirstLink(child: Pick<LinkedChild, "id" | "firstLink">) {
  if (!child.firstLink || POINTS.parentLink <= 0) return;
  await runPointsSafely("parent-link", async (tx) => {
    await lockWallet(tx, child.id); // tạo ví nếu chưa có + khoá dòng
    await awardOnce(tx, { userId: child.id, amount: POINTS.parentLink, source: "PARENT_LINK", key: `parent-link:${child.id}`, reason: "Bố mẹ cài app phụ huynh" });
  });
}

/** Thầy bật / tắt quyền xem học phí của một phụ huynh với một con */
export async function setCanViewBilling(parentId: string, studentId: string, canViewBilling: boolean): Promise<boolean> {
  const r = await prisma.parentLink.updateMany({ where: { parentId, studentId }, data: { canViewBilling } });
  return r.count > 0;
}

/** Nhập mã → liên kết, một giao dịch (mã hỏng giữa chừng thì không có liên kết; hai người cùng mã thì một người được) */
export async function linkByCode(parentId: string, code: string, relation: Relation, now: Date = new Date()): Promise<LinkedChild> {
  const child = await prisma.$transaction(async (tx) => {
    const studentId = await consumeLinkCode(tx, code, now);
    return createLink(tx, parentId, studentId, relation);
  });
  await awardFirstLink(child);
  return child;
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
  canViewBilling: boolean;
  /** Số máy đang đăng nhập app (PLAN-dang-nhap-sdt); 0 = chưa vào app hoặc đã đăng xuất hết */
  activeDevices?: number;
  /** Lần dùng app gần nhất (ISO) */
  lastUsedAt?: string | null;
  /** Các máy đang đăng nhập, mới dùng trước: tên máy + lần dùng gần nhất (ISO) */
  devices?: { name: string | null; lastUsedAt: string }[];
}

export async function getParentsOfStudent(studentId: string): Promise<ParentOfStudent[]> {
  const rows = await prisma.parentLink.findMany({
    where: { studentId },
    orderBy: { createdAt: "asc" },
    select: { relation: true, createdAt: true, canViewBilling: true, parent: { select: { id: true, name: true, phone: true } } },
  });
  return rows.map((r) => ({ parentId: r.parent.id, name: r.parent.name, relation: r.relation, phoneMasked: maskPhone(r.parent.phone), createdAt: r.createdAt, canViewBilling: r.canViewBilling }));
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
/** Gộp phiên theo máy (phiên cũ không có mã máy thì mỗi phiên tính một máy) — sessions đã xếp mới dùng trước */
function deviceSummary(sessions: { lastUsedAt: Date; deviceName: string | null; deviceHash: string | null }[]) {
  const seen = new Set<string>();
  const devices: { name: string | null; lastUsedAt: string }[] = [];
  for (const [i, s] of sessions.entries()) {
    const key = s.deviceHash ?? `session-${i}`;
    if (seen.has(key)) continue;
    seen.add(key);
    devices.push({ name: s.deviceName, lastUsedAt: s.lastUsedAt.toISOString() });
  }
  return { activeDevices: devices.length, lastUsedAt: devices[0]?.lastUsedAt ?? null, devices };
}

export async function getStudentsWithParents(classId: string, now: Date = new Date()): Promise<StudentWithParents[]> {
  const students = await prisma.user.findMany({
    where: { classId, role: "STUDENT", isDemo: false, studentType: "OFFLINE" }, // chốt 10/12: chỉ học sinh học tại lớp
    select: {
      id: true,
      name: true,
      studentType: true,
      isApproved: true,
      parentLinks: {
        orderBy: { createdAt: "asc" },
        select: {
          relation: true,
          createdAt: true,
          canViewBilling: true,
          parent: {
            select: {
              id: true,
              name: true,
              phone: true,
              sessions: { where: { revokedAt: null, expiresAt: { gt: now } }, orderBy: { lastUsedAt: "desc" }, select: { lastUsedAt: true, deviceName: true, deviceHash: true } },
            },
          },
        },
      },
      parentLinkCodes: { where: { usedAt: null, revokedAt: null, expiresAt: { gt: now } }, orderBy: { createdAt: "desc" }, take: 1, select: { expiresAt: true } },
    },
  });
  students.sort((a, b) => compareVietnameseName(a.name, b.name));
  return students.map((s) => ({
    id: s.id,
    name: s.name || "Học sinh",
    studentType: s.studentType,
    linkable: s.isApproved,
    parents: s.parentLinks.map((r) => ({
      parentId: r.parent.id,
      name: r.parent.name,
      relation: r.relation,
      phoneMasked: maskPhone(r.parent.phone),
      createdAt: r.createdAt,
      canViewBilling: r.canViewBilling,
      ...deviceSummary(r.parent.sessions),
    })),
    activeCodeUntil: s.parentLinkCodes[0]?.expiresAt.toISOString() ?? null,
  }));
}

/** Các con của một phụ huynh (API GET /children) */
export async function getChildren(parentId: string): Promise<LinkedChild[]> {
  const rows = await prisma.parentLink.findMany({
    where: { parentId },
    orderBy: { createdAt: "asc" },
    select: { relation: true, canViewBilling: true, student: { select: { id: true, name: true, image: true, studentType: true, studyClass: { select: { name: true } } } } },
  });
  return rows.map((r) => ({ id: r.student.id, name: r.student.name || "Học sinh", className: r.student.studyClass?.name ?? null, studentType: r.student.studentType, image: r.student.image, relation: r.relation, canViewBilling: r.canViewBilling }));
}
