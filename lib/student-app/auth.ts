/**
 * Tài khoản web (học sinh, cả thầy) đăng nhập ở màn Đăng nhập chung của app (PLAN-dang-nhap-chung mục 1–2).
 * Kiểm mật khẩu như web (auth.ts: bcrypt trên User.password), giới hạn sai như phụ huynh.
 */
import { UPDATE_APP_MSG, markStudentDevice } from "@/lib/parent-api/device";
import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/lib/parent/account";
import { ParentError } from "@/lib/parent/errors";
import { LIMITS, clear, hit, remaining } from "@/lib/parent-api/rate-limit";
import { createHandoff, createStudentKey, readStudentKey, studentKeyMatches } from "./session";

const IP_MSG = "Bạn đã thử quá nhiều lần. Hãy đợi 15 phút rồi thử lại.";
const LOCK_MSG = "Bạn đã nhập sai 5 lần. Hãy đợi 15 phút rồi thử lại, hoặc gọi thầy để đặt lại mật khẩu.";
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface WebLoginResult {
  handoff: string;
  studentKey: string;
  account: { name: string; role: "STUDENT" | "TEACHER" | "ADMIN" };
}

/** Email trên web phân biệt hoa thường; điện thoại hay tự viết hoa chữ đầu → thử đúng nguyên văn, rồi không phân biệt nếu chỉ một người khớp */
async function findByEmail(email: string) {
  const exact = await prisma.user.findUnique({ where: { email } });
  if (exact) return exact;
  const many = await prisma.user.findMany({ where: { email: { equals: email, mode: "insensitive" } }, take: 2 });
  return many.length === 1 ? many[0] : null;
}

export async function webLogin(input: { email: string; password: string }, meta: { ip: string; now: Date; deviceHash?: string | null; deviceName?: string | null }): Promise<WebLoginResult> {
  const email = input.email.trim();
  if (!EMAIL_RE.test(email)) throw new ParentError("VALIDATION", "Email chưa đúng dạng, ví dụ: ten@gmail.com");
  const now = meta.now.getTime();
  const ipKey = `ip:${meta.ip}`;
  if (remaining(ipKey, LIMITS.ip, now) === 0) throw new ParentError("RATE_LIMITED", IP_MSG);
  const key = `weblogin:${email.toLowerCase()}`;
  if (remaining(key, LIMITS.loginPhone, now) === 0) throw new ParentError("RATE_LIMITED", LOCK_MSG);
  const user = await findByEmail(email);
  if (!user || !user.password || !(await verifyPassword(input.password, user.password))) {
    hit(key, LIMITS.loginPhone, now);
    try {
      hit(ipKey, LIMITS.ip, now, IP_MSG);
    } catch {
      /* bộ đếm IP đã đầy: lần sau bị chặn ở đầu */
    }
    const left = remaining(key, LIMITS.loginPhone, now);
    throw new ParentError("AUTH_INVALID", left > 0 ? `Email hoặc mật khẩu chưa đúng. Còn ${left} lần thử.` : LOCK_MSG);
  }
  clear(key);
  // Máy học sinh không mở được phần phụ huynh (PLAN-dang-nhap-sdt); tài khoản thầy không bị đánh dấu
  // Thiếu mã máy (app 1.0.0) thì máy không được đánh dấu → bắt cập nhật app như phía phụ huynh (PLAN mục 7.1)
  if (user.role === "STUDENT") {
    if (!meta.deviceHash) throw new ParentError("UPDATE_REQUIRED", UPDATE_APP_MSG);
    // Tài khoản chỉ xem (người duyệt app của Google / Apple thử cả hai vai trên một máy) không làm máy bị chặn phần phụ huynh
    if (!user.isDemo) await markStudentDevice(meta.deviceHash, user, meta.now, meta.deviceName ?? null);
  }
  return {
    handoff: createHandoff(user.id, meta.now),
    studentKey: createStudentKey(user, meta.now),
    account: { name: user.name ?? "", role: user.role },
  };
}

/** Khoá máy → người dùng (khoá sai / người đã xoá / đã đổi mật khẩu → SESSION_EXPIRED) */
async function userOfKey(studentKey: string) {
  const k = readStudentKey(studentKey);
  const user = k ? await prisma.user.findUnique({ where: { id: k.userId }, select: { id: true, password: true } }) : null;
  if (!k || !user || !studentKeyMatches(k.mark, user.password)) throw new ParentError("SESSION_EXPIRED", "Vì lý do an toàn, bạn cần đăng nhập lại.");
  return user;
}

/** Đăng ký máy nhận thông báo của học sinh; token đã thuộc người khác (máy dùng chung) → chuyển sang người này */
export async function registerStudentDevice(input: { studentKey: string; expoToken: string; platform: "ios" | "android"; appVersion?: string | null }, now: Date = new Date()) {
  const user = await userOfKey(input.studentKey);
  await prisma.$transaction([
    // Cùng máy không nhận thông báo của cả phụ huynh lẫn học sinh: máy chuyển sang chế độ học sinh → bỏ khỏi danh sách phụ huynh
    prisma.parentDevice.deleteMany({ where: { expoToken: input.expoToken } }),
    prisma.studentDevice.upsert({
      where: { expoToken: input.expoToken },
      create: { userId: user.id, expoToken: input.expoToken, platform: input.platform, appVersion: input.appVersion ?? null, lastSeenAt: now },
      update: { userId: user.id, platform: input.platform, appVersion: input.appVersion ?? null, lastSeenAt: now },
    }),
  ]);
}

/** Gỡ máy (đăng xuất / hết phiên web). Chỉ cần token máy: biết token mới gỡ được, và gỡ chỉ làm mất thông báo của chính máy đó */
export async function removeStudentDevice(expoToken: string) {
  await prisma.studentDevice.deleteMany({ where: { expoToken } });
}
