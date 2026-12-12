/**
 * Gửi push qua Expo Push API (PLAN-dot2-3 mục 3.1). Hàng đợi là bảng ParentNotification (sentAt null).
 * - sweepPush(): gửi mọi thông báo đến hạn (sendAfter ≤ now, không im lặng) tới các máy của phụ huynh, theo lô 100.
 * - Token hỏng (DeviceNotRegistered) → xoá máy.
 * - maybeSweep(): tự chạy tối đa 1 lần / 5 phút nhân lúc có request API (không cần Scheduler).
 * - Test thay transport bằng configurePush({ transport }).
 */
import { prisma } from "@/lib/prisma";

export interface PushMessage {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  sound: "default";
  badge?: number;
}
export interface PushTicket {
  status: "ok" | "error";
  message?: string;
  details?: { error?: string };
}
export type PushTransport = (messages: PushMessage[]) => Promise<PushTicket[]>;

const EXPO_URL = "https://exp.host/--/api/v2/push/send";
const BATCH = 100;
export const SWEEP_EVERY_MS = 5 * 60_000;

async function expoTransport(messages: PushMessage[]): Promise<PushTicket[]> {
  const headers: Record<string, string> = { "Content-Type": "application/json", Accept: "application/json" };
  if (process.env.EXPO_ACCESS_TOKEN) headers.Authorization = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`;
  const res = await fetch(EXPO_URL, { method: "POST", headers, body: JSON.stringify(messages) });
  if (!res.ok) throw new Error(`Expo push HTTP ${res.status}`);
  const json = (await res.json()) as { data?: PushTicket[] };
  return json.data ?? [];
}

let transport: PushTransport = expoTransport;
let lastSweep = 0;
let sweeping: Promise<SweepResult> | null = null;
let autoSweep = true;

export function configurePush(opts: { transport?: PushTransport | null; resetThrottle?: boolean; autoSweep?: boolean }) {
  if (opts.transport !== undefined) transport = opts.transport ?? expoTransport;
  if (opts.resetThrottle) lastSweep = 0;
  if (opts.autoSweep !== undefined) autoSweep = opts.autoSweep;
}

export const isExpoPushToken = (t: string) => /^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/.test(t);

export interface SweepResult {
  notifications: number;
  pushed: number;
  removedDevices: number;
  /** Lượt quét chung: phần thông báo của học sinh */
  students?: SweepResult;
}

/** Thông báo của học sinh quá cũ (hàng đợi lâu không chạy) thì chỉ đánh dấu, không đẩy nữa */
export const STUDENT_PUSH_MAX_AGE_MS = 24 * 60 * 60_000;

/**
 * Gửi thông báo của học sinh đến hạn (bảng Notification: pushAfter ≤ now, chưa pushedAt) tới các máy StudentDevice.
 * Bấm vào → app mở trang web data.url trong chế độ học sinh. onlyUserIds: chỉ cho test (file test chạy song song).
 */
export async function sweepStudentPush(now: Date = new Date(), onlyUserIds?: string[]): Promise<SweepResult> {
  const result: SweepResult = { notifications: 0, pushed: 0, removedDevices: 0 };
  const due = await prisma.notification.findMany({
    where: { pushedAt: null, pushAfter: { lte: now }, ...(onlyUserIds ? { userId: { in: onlyUserIds } } : {}) },
    orderBy: { createdAt: "asc" },
    take: 500,
    select: { id: true, userId: true, title: true, message: true, link: true, pushAfter: true },
  });
  if (due.length === 0) return result;
  result.notifications = due.length;
  const fresh = due.filter((n) => now.getTime() - n.pushAfter!.getTime() <= STUDENT_PUSH_MAX_AGE_MS);
  const devices = fresh.length ? await prisma.studentDevice.findMany({ where: { userId: { in: [...new Set(fresh.map((n) => n.userId))] } }, select: { userId: true, expoToken: true } }) : [];
  const byUser = new Map<string, string[]>();
  for (const d of devices) byUser.set(d.userId, [...(byUser.get(d.userId) ?? []), d.expoToken]);
  const messages: { token: string; msg: PushMessage }[] = [];
  for (const n of fresh) {
    for (const token of byUser.get(n.userId) ?? []) {
      messages.push({ token, msg: { to: token, title: n.title.slice(0, 120), body: n.message.slice(0, 500), data: n.link ? { url: n.link } : undefined, sound: "default" } });
    }
  }
  const dead = new Set<string>();
  for (let i = 0; i < messages.length; i += BATCH) {
    const chunk = messages.slice(i, i + BATCH);
    try {
      const tickets = await transport(chunk.map((c) => c.msg));
      tickets.forEach((t, j) => {
        if (t.status === "ok") result.pushed++;
        else if (t.details?.error === "DeviceNotRegistered") dead.add(chunk[j].token);
      });
    } catch (err) {
      console.error("[student-push] gửi lỗi:", err);
      return result; // không đánh dấu → lượt sau thử lại (quá 24 giờ thì thôi)
    }
  }
  if (dead.size) result.removedDevices = (await prisma.studentDevice.deleteMany({ where: { expoToken: { in: [...dead] } } })).count;
  await prisma.notification.updateMany({ where: { id: { in: due.map((n) => n.id) } }, data: { pushedAt: now } });
  return result;
}

/** Gửi mọi thông báo đến hạn. Chạy đồng thời thì dùng chung một lượt.
 *  onlyParentIds: chỉ cho test — các file test chạy song song cùng DB, quét chung thì file này gửi mất thông báo của file kia. */
export function sweepPush(now: Date = new Date(), onlyParentIds?: string[]): Promise<SweepResult> {
  if (onlyParentIds) return doSweep(now, onlyParentIds);
  if (sweeping) return sweeping;
  // Thông báo của học sinh (PLAN-dang-nhap-chung mục 2) đi cùng lượt; lỗi phần học sinh không làm hỏng phần phụ huynh
  sweeping = Promise.all([doSweep(now), sweepStudentPush(now).catch((e) => (console.error("[student-push] sweep:", e), null))]).then(([r, students]) => ({ ...r, ...(students ? { students } : {}) })).finally(() => {
    sweeping = null;
  });
  return sweeping;
}

async function doSweep(now: Date, onlyParentIds?: string[]): Promise<SweepResult> {
  const result: SweepResult = { notifications: 0, pushed: 0, removedDevices: 0 };
  const due = await prisma.parentNotification.findMany({
    where: { sentAt: null, silent: false, sendAfter: { lte: now }, ...(onlyParentIds ? { parentId: { in: onlyParentIds } } : {}) },
    orderBy: { createdAt: "asc" },
    take: 500,
    select: { id: true, parentId: true, title: true, body: true, data: true },
  });
  if (due.length === 0) return result;
  result.notifications = due.length;
  const parentIds = [...new Set(due.map((n) => n.parentId))];
  const [devices, unread] = await Promise.all([
    prisma.parentDevice.findMany({ where: { parentId: { in: parentIds } }, select: { parentId: true, expoToken: true } }),
    prisma.parentNotification.groupBy({ by: ["parentId"], where: { parentId: { in: parentIds }, readAt: null }, _count: { _all: true } }),
  ]);
  const badge = new Map(unread.map((u) => [u.parentId, u._count._all]));
  const byParent = new Map<string, string[]>();
  for (const d of devices) byParent.set(d.parentId, [...(byParent.get(d.parentId) ?? []), d.expoToken]);

  const messages: { token: string; msg: PushMessage }[] = [];
  for (const n of due) {
    for (const token of byParent.get(n.parentId) ?? []) {
      messages.push({ token, msg: { to: token, title: n.title, body: n.body, data: (n.data as Record<string, unknown> | null) ?? undefined, sound: "default", badge: badge.get(n.parentId) ?? 0 } });
    }
  }
  const dead = new Set<string>();
  for (let i = 0; i < messages.length; i += BATCH) {
    const chunk = messages.slice(i, i + BATCH);
    try {
      const tickets = await transport(chunk.map((c) => c.msg));
      tickets.forEach((t, j) => {
        if (t.status === "ok") result.pushed++;
        else if (t.details?.error === "DeviceNotRegistered") dead.add(chunk[j].token);
      });
    } catch (err) {
      console.error("[parent-push] gửi lỗi:", err);
      // Không đánh dấu đã gửi → lượt sau thử lại; nhưng ghi lỗi để không treo vô hạn
      await prisma.parentNotification.updateMany({ where: { id: { in: due.map((n) => n.id) } }, data: { pushError: String(err).slice(0, 200) } });
      return result;
    }
  }
  if (dead.size) {
    const r = await prisma.parentDevice.deleteMany({ where: { expoToken: { in: [...dead] } } });
    result.removedDevices = r.count;
  }
  await prisma.parentNotification.updateMany({ where: { id: { in: due.map((n) => n.id) } }, data: { sentAt: now, pushError: null } });
  return result;
}

/** Gọi ở mỗi request API: tự gửi hàng đợi nếu đã 5 phút kể từ lần trước (không chờ kết quả) */
export function maybeSweep(now: Date = new Date()) {
  if (!autoSweep || now.getTime() - lastSweep < SWEEP_EVERY_MS) return;
  lastSweep = now.getTime();
  sweepPush(now).catch((e) => console.error("[parent-push] sweep:", e));
}

/** Gọi ngay sau khi tạo thông báo (không chờ) */
export function sweepSoon() {
  if (!autoSweep) return;
  lastSweep = Date.now();
  sweepPush().catch((e) => console.error("[parent-push] sweep:", e));
}
