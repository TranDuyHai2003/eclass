import { prisma } from "@/lib/prisma";

/** Hạn mức lượt hỏi AI theo ngày Việt Nam (UTC+7, không có giờ mùa hè) + chặn IP gửi dồn. */

const VN_OFFSET_MS = 7 * 3600 * 1000;
const DAY_MS = 86_400_000;

export function startOfDayVN(now: Date): Date {
  return new Date(Math.floor((now.getTime() + VN_OFFSET_MS) / DAY_MS) * DAY_MS - VN_OFFSET_MS);
}

/** Số lượt đã gọi AI hôm nay (chỉ lượt usedAi, lỗi AI không tính) */
export async function aiUsesToday(userId: string, now = new Date()): Promise<number> {
  return prisma.aiChatLog.count({ where: { userId, usedAi: true, ok: true, createdAt: { gte: startOfDayVN(now) } } });
}

// 200 lượt gọi AI / 15 phút / IP (trong bộ nhớ mỗi dyno): cả lớp 40 em chung Wi-Fi trường, mỗi em hỏi 5 lượt
// trong một tiết vẫn đủ; chặn kịch bản nhiều tài khoản giả từ một máy (mỗi tài khoản đã có hạn mức ngày riêng)
const DEFAULT_IP_LIMIT = 200;
let ipLimit = DEFAULT_IP_LIMIT;
const IP_WINDOW_MS = 15 * 60_000;
const ipHits = new Map<string, number[]>();
export function checkIpRate(ip: string, now = Date.now()): boolean {
  const recent = (ipHits.get(ip) ?? []).filter((t) => now - t < IP_WINDOW_MS);
  if (recent.length >= ipLimit) return false;
  recent.push(now);
  ipHits.set(ip, recent);
  if (ipHits.size > 5000) for (const [k, v] of ipHits) if (!v.some((t) => now - t < IP_WINDOW_MS)) ipHits.delete(k);
  return true;
}
/** Test: xoá bộ đếm, tuỳ chọn đặt hạn mức nhỏ để thử nhanh (bỏ limit → về mặc định) */
export function resetIpRate(limit = DEFAULT_IP_LIMIT) {
  ipHits.clear();
  ipLimit = limit;
}
