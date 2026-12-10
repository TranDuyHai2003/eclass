/** Luồng tài khoản của API app (PLAN L4, L7): đăng ký kèm mã, đăng nhập, đăng xuất, đổi mật khẩu, xoá, thêm / bỏ con */
import { prisma } from "@/lib/prisma";
import { changeParentPassword, createParent, deleteParent, verifyPassword } from "@/lib/parent/account";
import { ParentError } from "@/lib/parent/errors";
import { consumeLinkCode, previewLinkCode } from "@/lib/parent/link-code";
import { awardFirstLink, createLink, linkByCode, unlink } from "@/lib/parent/links";
import { normalizePhone, type Relation } from "@/lib/parent/shared";
import type { Child, Parent } from "@/shared/parent-api";
import { toChild } from "./children";
import { LIMITS, clear, hit, remaining } from "./rate-limit";
import { createSession, revokeSession } from "./session";

const toParent = (p: { id: string; name: string; phone: string; mustChangePassword: boolean }): Parent => ({ id: p.id, name: p.name, phone: p.phone, mustChangePassword: p.mustChangePassword });

const IP_MSG = "Bạn đã thử quá nhiều lần. Hãy đợi 15 phút rồi thử lại.";

/**
 * Giới hạn theo IP chỉ đếm lần SAI (PLAN L4/L7). Trước đây đếm cả lần đúng → họp phụ huynh chung Wi-Fi trường / 4G sau CGNAT
 * cứ ~10 người đăng ký là người thứ 11 bị chặn 15 phút.
 */
function ipGuard(meta: ReqMeta) {
  const key = `ip:${meta.ip}`;
  const now = meta.now.getTime();
  if (remaining(key, LIMITS.ip, now) === 0) throw new ParentError("RATE_LIMITED", IP_MSG);
  return {
    /** Gọi khi thất bại do người dùng nhập sai (mã sai, mật khẩu sai, SĐT đã có) */
    fail(e: unknown) {
      if (e instanceof ParentError && (e.code === "LINK_CODE_INVALID" || e.code === "AUTH_INVALID" || e.code === "PHONE_TAKEN")) {
        try {
          hit(key, LIMITS.ip, now, IP_MSG);
        } catch {
          /* bộ đếm đã đầy: lần sau sẽ bị chặn ở đầu */
        }
      }
    },
  };
}

export interface ReqMeta {
  ip: string;
  deviceName?: string | null;
  appVersion?: string | null;
  now: Date;
}

/** Xem trước mã (không đăng nhập): giới hạn theo IP, dùng chung bộ đếm với nhập mã */
export async function preview(code: string, meta: ReqMeta) {
  const ip = ipGuard(meta);
  try {
    const p = await previewLinkCode(code, meta.now);
    return { childFirstName: p.childFirstName, childName: p.childName, className: p.className, studentType: p.studentType };
  } catch (e) {
    ip.fail(e);
    throw e;
  }
}

/** Tạo tài khoản + liên kết + tiêu mã trong MỘT giao dịch, rồi mở phiên */
export async function register(input: { name: string; phone: string; password: string; linkCode: string; relation: Relation }, meta: ReqMeta): Promise<{ token: string; parent: Parent; child: Child; mustChangePassword: boolean }> {
  const ip = ipGuard(meta);
  const r = await prisma
    .$transaction(async (tx) => {
      const studentId = await consumeLinkCode(tx, input.linkCode, meta.now);
      const parent = await createParent(tx, input);
      const child = await createLink(tx, parent.id, studentId, input.relation);
      return { parent, child };
    })
    .catch((e) => {
      ip.fail(e);
      throw e;
    });
  await awardFirstLink(r.child);
  const token = await createSession(r.parent.id, meta, meta.now);
  const student = await prisma.user.findUniqueOrThrow({ where: { id: r.child.id }, select: { id: true, name: true, image: true, studentType: true, classId: true, studyClass: { select: { name: true } } } });
  return { token, parent: toParent(r.parent), child: toChild(student, input.relation, true), mustChangePassword: false };
}

/** Đăng nhập: sai 5 lần / 15 phút theo số → khoá 15 phút; câu báo kèm số lần còn lại */
export async function login(input: { phone: string; password: string }, meta: ReqMeta): Promise<{ token: string; parent: Parent; mustChangePassword: boolean }> {
  const phone = normalizePhone(input.phone);
  if (!phone) throw new ParentError("VALIDATION", "Số điện thoại cần đủ 10 số và bắt đầu bằng 0.");
  const now = meta.now.getTime();
  const ip = ipGuard(meta);
  const key = `login:${phone}`;
  if (remaining(key, LIMITS.loginPhone, now) === 0) throw new ParentError("RATE_LIMITED", "Bạn đã nhập sai 5 lần. Hãy đợi 15 phút rồi thử lại, hoặc gọi thầy để đặt lại mật khẩu.");
  const parent = await prisma.parent.findUnique({ where: { phone } });
  if (!parent || !(await verifyPassword(input.password, parent.passwordHash))) {
    hit(key, LIMITS.loginPhone, now);
    ip.fail(new ParentError("AUTH_INVALID", ""));
    const left = remaining(key, LIMITS.loginPhone, now);
    throw new ParentError("AUTH_INVALID", left > 0 ? `Số điện thoại hoặc mật khẩu chưa đúng. Còn ${left} lần thử.` : "Bạn đã nhập sai 5 lần. Hãy đợi 15 phút rồi thử lại, hoặc gọi thầy để đặt lại mật khẩu.");
  }
  clear(key);
  const token = await createSession(parent.id, meta, meta.now);
  return { token, parent: toParent(parent), mustChangePassword: parent.mustChangePassword };
}

export async function logout(sessionId: string, now: Date) {
  await revokeSession(sessionId, now);
}

export async function changePassword(parentId: string, sessionId: string, oldPassword: string, newPassword: string) {
  await changeParentPassword(parentId, oldPassword, newPassword, sessionId);
}

export async function me(parentId: string): Promise<Parent> {
  const p = await prisma.parent.findUnique({ where: { id: parentId } });
  if (!p) throw new ParentError("SESSION_EXPIRED", "Vì lý do an toàn, bạn cần đăng nhập lại.");
  return toParent(p);
}

export async function deleteMe(parentId: string, password: string) {
  await deleteParent(parentId, password);
}

/** Thêm con bằng mã (đã đăng nhập): sai 5 lần / 15 phút theo tài khoản, 20 lần sai theo IP */
export async function addChild(parentId: string, code: string, relation: Relation, meta: ReqMeta): Promise<Child> {
  const now = meta.now.getTime();
  const ip = ipGuard(meta);
  const key = `link:${parentId}`;
  if (remaining(key, LIMITS.linkParent, now) === 0) throw new ParentError("RATE_LIMITED", "Bạn đã nhập sai nhiều lần. Hãy đợi 15 phút rồi thử lại.");
  try {
    const c = await linkByCode(parentId, code, relation, meta.now);
    clear(key);
    return { id: c.id, name: c.name, firstName: c.name.trim().split(/\s+/).pop() || "con", className: c.className, studentType: c.studentType, avatarUrl: c.image, relation: c.relation };
  } catch (e) {
    if (e instanceof ParentError && e.code === "LINK_CODE_INVALID") hit(key, LIMITS.linkParent, now);
    ip.fail(e);
    throw e;
  }
}

export async function removeChild(parentId: string, childId: string) {
  if (!(await unlink(parentId, childId))) throw new ParentError("CHILD_NOT_FOUND", "Con này không còn trong tài khoản của bạn.");
}
