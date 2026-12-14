/** Luồng tài khoản của API app (PLAN L4, L7): đăng ký kèm mã, đăng nhập, đăng xuất, đổi mật khẩu, xoá, thêm / bỏ con */
import { prisma } from "@/lib/prisma";
import { changeParentPassword, createParent, deleteParent } from "@/lib/parent/account";
import { ParentError } from "@/lib/parent/errors";
import { consumeLinkCode, previewLinkCode } from "@/lib/parent/link-code";
import { awardFirstLink, createLink, linkByCode, unlink } from "@/lib/parent/links";
import { maskPhone, normalizePhone, type Relation } from "@/lib/parent/shared";
import { notifyTeachers } from "@/lib/parent-app/notify";
import { UPDATE_APP_MSG, recordBlockedAttempt, studentOnDevice } from "./device";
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

export const NOT_LISTED_MSG = "Số này chưa có trong danh sách phụ huynh của thầy. Kiểm tra lại số, hoặc gọi thầy để thêm số.";
export const DEVICE_BLOCKED_MSG = "Máy này đã dùng để học bằng tài khoản học sinh nên không mở được phần phụ huynh. Hãy đăng nhập trên điện thoại của bố mẹ, hoặc gọi thầy nếu đây là máy của bố mẹ.";

/**
 * Đăng nhập chỉ bằng số điện thoại (PLAN-dang-nhap-sdt, thầy chốt 13/12/2026): số phải do thầy thêm trên web. Máy từng đăng nhập
 * học sinh → DEVICE_BLOCKED (ghi lại + chuông thầy). Thiếu mã máy → UPDATE_REQUIRED. Máy mới với tài khoản này → chuông cho thầy.
 * Mỗi máy một phiên. +xu "bố mẹ cài app" cho từng con (một lần / con). Số lạ đếm vào giới hạn sai theo IP (chặn dò số hàng loạt).
 */
export async function login(input: { phone: string; password?: string }, meta: ReqMeta & { deviceHash?: string | null }): Promise<{ token: string; parent: Parent; mustChangePassword: boolean }> {
  const phone = normalizePhone(input.phone);
  if (!phone) throw new ParentError("VALIDATION", "Số điện thoại cần đủ 10 số và bắt đầu bằng 0.");
  const ip = ipGuard(meta);
  const parent = await prisma.parent.findUnique({
    where: { phone },
    select: { id: true, name: true, phone: true, links: { orderBy: { createdAt: "asc" }, select: { relation: true, studentId: true, student: { select: { name: true, classId: true } } } } },
  });
  if (!parent) {
    const e = new ParentError("AUTH_INVALID", NOT_LISTED_MSG);
    ip.fail(e);
    throw e;
  }
  // Không có mã máy (app 1.0.0, gọi API tay) thì không chặn được máy học sinh → bắt cập nhật app (PLAN mục 7.1)
  const deviceHash = meta.deviceHash ?? null;
  if (!deviceHash) throw new ParentError("UPDATE_REQUIRED", UPDATE_APP_MSG);
  const student = await studentOnDevice(deviceHash);
  if (student) {
    await recordBlockedAttempt(deviceHash, student, parent, meta.deviceName ?? null, meta.now);
    throw new ParentError("DEVICE_BLOCKED", DEVICE_BLOCKED_MSG);
  }
  const seenHere = await prisma.parentSession.count({ where: { parentId: parent.id, deviceHash } });
  // Một máy một phiên: gỡ app cài lại / đăng nhập lại thì phiên cũ trên máy này hết hiệu lực (trang thầy đếm đúng số máy)
  await prisma.parentSession.updateMany({ where: { parentId: parent.id, deviceHash, revokedAt: null }, data: { revokedAt: meta.now } });
  const token = await createSession(parent.id, { ...meta, deviceHash }, meta.now);
  if (seenHere === 0) await notifyNewDevice(parent, meta.deviceName ?? null).catch((e) => console.error("[parent-login] chuông máy mới", e));
  // Xu "bố mẹ cài app": một lần / con (khoá theo con) nên gọi lại mỗi lần đăng nhập là an toàn, con thầy gắn sau cũng được
  for (const l of parent.links) await awardFirstLink({ id: l.studentId, firstLink: true });
  return { token, parent: toParent({ ...parent, mustChangePassword: false }), mustChangePassword: false };
}

/** Chuông cho thầy khi tài khoản phụ huynh vào app trên một máy chưa từng dùng */
async function notifyNewDevice(parent: { name: string; phone: string; links: { relation: string; student: { name: string | null; classId: string | null } }[] }, deviceName: string | null) {
  const kids = parent.links.map((l) => `${l.relation} của ${l.student.name || "học sinh"}`).join(", ");
  const classId = parent.links.find((l) => l.student.classId)?.student.classId;
  await notifyTeachers(
    "Phụ huynh đăng nhập máy mới",
    `${parent.name}${kids ? ` (${kids})` : ""}, số ${maskPhone(parent.phone)}, vừa vào app trên ${deviceName || "một máy mới"}. Không phải phụ huynh thì vào trang Phụ huynh bấm "Đăng xuất các máy".`,
    classId ? `/teacher/parents?class=${classId}` : "/teacher/parents",
  );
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

export async function deleteMe(parentId: string) {
  await deleteParent(parentId);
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
