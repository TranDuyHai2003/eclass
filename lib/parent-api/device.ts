/**
 * Mã máy của app (PLAN-dang-nhap-sdt): app gửi header X-Device-Id (Android ID / iOS identifierForVendor, hoặc UUID ngẫu nhiên lưu
 * trên máy). Máy chủ chỉ giữ bản băm kèm AUTH_SECRET để mã máy gốc không nằm trong DB.
 */
import { createHash } from "crypto";
import { prisma } from "@/lib/prisma";
import { maskPhone } from "@/lib/parent/shared";
import { notifyTeachers } from "@/lib/parent-app/notify";

/** Thiếu mã máy (app 1.0.0 trước PLAN-dang-nhap-sdt) → bắt cập nhật app */
export const UPDATE_APP_MSG = "Bản app này đã cũ. Hãy cập nhật app Thật dễ học Toán lên bản mới rồi đăng nhập lại.";

export function hashDeviceId(raw: string | null | undefined): string | null {
  const id = (raw || "").trim();
  if (id.length < 8 || id.length > 200) return null;
  return createHash("sha256").update(`device:${process.env.AUTH_SECRET || ""}:${id}`).digest("hex");
}

/** Máy này từng đăng nhập tài khoản học sinh trong app? Có → học sinh đã đăng nhập (để báo thầy) */
export async function studentOnDevice(deviceHash: string | null): Promise<{ userId: string; name: string | null; classId: string | null } | null> {
  if (!deviceHash) return null;
  const m = await prisma.studentDeviceMark.findUnique({ where: { deviceHash }, select: { user: { select: { id: true, name: true, classId: true } } } });
  return m ? { userId: m.user.id, name: m.user.name, classId: m.user.classId } : null;
}

const parentLabel = (p: { name: string; phone: string }) => `${p.name} (số ${maskPhone(p.phone)})`;

/**
 * Học sinh đăng nhập trên máy này: ghi dấu máy học sinh và đăng xuất mọi phiên phụ huynh trên máy đó. Có phiên phụ huynh bị đăng
 * xuất → chuông cho thầy (có thể là máy của bố mẹ bị con đăng nhập hộ → thầy bỏ chặn ở trang Phụ huynh; PLAN mục 7.4).
 */
export async function markStudentDevice(deviceHash: string | null, user: { id: string; name?: string | null; classId?: string | null }, now: Date = new Date(), deviceName: string | null = null): Promise<number> {
  if (!deviceHash) return 0;
  const name = deviceName?.slice(0, 80) || null;
  await prisma.studentDeviceMark.upsert({
    where: { deviceHash },
    create: { deviceHash, userId: user.id, deviceName: name, createdAt: now, lastSeenAt: now },
    update: { userId: user.id, lastSeenAt: now, ...(name ? { deviceName: name } : {}) },
  });
  const live = await prisma.parentSession.findMany({ where: { deviceHash, revokedAt: null, expiresAt: { gt: now } }, select: { id: true, parent: { select: { name: true, phone: true } } } });
  const r = await prisma.parentSession.updateMany({ where: { deviceHash, revokedAt: null }, data: { revokedAt: now } });
  if (live.length > 0) {
    const parents = [...new Map(live.map((s) => [s.parent.phone, parentLabel(s.parent)])).values()].join(", ");
    await notifyTeachers(
      "Máy phụ huynh vừa đăng nhập tài khoản học sinh",
      `${user.name || "Một học sinh"} vừa đăng nhập tài khoản học sinh trên ${name || "một máy"} đang mở app phụ huynh ${parents}. App phụ huynh trên máy này đã bị đăng xuất. Nếu đó là máy của bố mẹ, vào trang Phụ huynh bấm "Bỏ chặn máy".`,
      user.classId ? `/teacher/parents?class=${user.classId}` : "/teacher/parents",
    ).catch((e) => console.error("[device] chuông máy học sinh", e));
  }
  return r.count;
}

/**
 * Máy học sinh thử vào phần phụ huynh (bị chặn): ghi lại để trang thầy hiện, và chuông cho thầy — mỗi máy + phụ huynh tối đa
 * 1 lần / 24 giờ (ghi đè triedAt có điều kiện nên hai lần thử cùng lúc chỉ một lần báo).
 */
export async function recordBlockedAttempt(
  deviceHash: string,
  student: { name: string | null; classId: string | null },
  parent: { id: string; name: string; phone: string },
  deviceName: string | null,
  now: Date = new Date(),
): Promise<boolean> {
  const dayAgo = new Date(now.getTime() - 86_400_000);
  const r = await prisma.studentDeviceMark.updateMany({
    where: { deviceHash, OR: [{ triedParentId: { not: parent.id } }, { triedParentId: null }, { triedAt: null }, { triedAt: { lt: dayAgo } }] },
    data: { triedParentId: parent.id, triedAt: now },
  });
  if (r.count === 0) return false;
  await notifyTeachers(
    "Máy học sinh thử vào phần phụ huynh",
    `Có người vừa gõ số phụ huynh ${parentLabel(parent)} trên ${deviceName || "một máy"} từng đăng nhập tài khoản học sinh ${student.name || ""}. App đã chặn. Nếu đó là máy của bố mẹ, vào trang Phụ huynh bấm "Bỏ chặn máy".`,
    student.classId ? `/teacher/parents?class=${student.classId}` : "/teacher/parents",
  ).catch((e) => console.error("[device] chuông máy bị chặn", e));
  return true;
}

/** Thầy bỏ chặn một máy (máy của bố mẹ từng bị con đăng nhập học sinh). Học sinh đăng nhập lại trên máy đó thì bị chặn lại. */
export async function unblockDevice(deviceHash: string): Promise<boolean> {
  const r = await prisma.studentDeviceMark.deleteMany({ where: { deviceHash } });
  return r.count > 0;
}

export interface SharedDevice {
  deviceHash: string;
  deviceName: string | null;
  /** Phụ huynh từng mở app trên máy này */
  parents: string[];
  lastSeenAt: string;
}

/**
 * Máy đã đăng nhập tài khoản học sinh VÀ từng mở app phụ huynh (học sinh thử vào phần phụ huynh, hoặc máy bố mẹ bị con đăng nhập).
 * Theo học sinh, để trang Phụ huynh của thầy hiện cảnh báo + nút Bỏ chặn.
 */
export async function sharedDevicesOf(studentIds: string[]): Promise<Map<string, SharedDevice[]>> {
  const out = new Map<string, SharedDevice[]>();
  if (studentIds.length === 0) return out;
  const marks = await prisma.studentDeviceMark.findMany({
    where: { userId: { in: studentIds } },
    orderBy: { lastSeenAt: "desc" },
    select: { deviceHash: true, userId: true, deviceName: true, lastSeenAt: true, triedParentId: true },
  });
  if (marks.length === 0) return out;
  const [sessions, tried] = await Promise.all([
    prisma.parentSession.findMany({
      where: { deviceHash: { in: marks.map((m) => m.deviceHash) } },
      distinct: ["deviceHash", "parentId"],
      select: { deviceHash: true, parentId: true, parent: { select: { name: true, phone: true } } },
    }),
    prisma.parent.findMany({ where: { id: { in: marks.flatMap((m) => (m.triedParentId ? [m.triedParentId] : [])) } }, select: { id: true, name: true, phone: true } }),
  ]);
  for (const m of marks) {
    const byId = new Map(sessions.filter((s) => s.deviceHash === m.deviceHash).map((s) => [s.parentId, parentLabel(s.parent)]));
    const t = tried.find((p) => p.id === m.triedParentId);
    if (t && !byId.has(t.id)) byId.set(t.id, parentLabel(t));
    const parents = [...byId.values()];
    if (parents.length === 0) continue;
    const list = out.get(m.userId) ?? [];
    list.push({ deviceHash: m.deviceHash, deviceName: m.deviceName, parents, lastSeenAt: m.lastSeenAt.toISOString() });
    out.set(m.userId, list);
  }
  return out;
}
