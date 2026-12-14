import { POINTS } from "./config";
import { isEligibleStudent, lockWallet, writeEntry, type Tx } from "./engine";

/** Kiểm tra đầu vào thưởng/trừ tay. Trả về lỗi (chuỗi) hoặc null nếu hợp lệ. */
export function validateManualGrant(amount: number, reason: string | null | undefined): string | null {
  const max = POINTS.manual.maxPerGrant;
  if (!Number.isInteger(amount) || amount === 0 || Math.abs(amount) > max) return `Số xu từ -${max.toLocaleString("vi-VN")} đến ${max.toLocaleString("vi-VN")} (khác 0).`;
  if (!reason?.trim()) return "Nhập lý do để học sinh biết vì sao được thưởng/bị trừ.";
  return null;
}

/**
 * Thầy thưởng (dương) / trừ (âm) điểm cho một học sinh (không giới hạn số lần / ngày — 14/12/2026 bỏ trần ngày).
 * Trả về số điểm áp dụng, hoặc "skip" (không phải học sinh hợp lệ).
 */
export async function grantManualInTx(
  tx: Tx,
  p: { userId: string; amount: number; reason: string; staffId: string; now?: Date },
): Promise<number | "skip"> {
  if (!(await isEligibleStudent(tx, p.userId))) return "skip";
  await lockWallet(tx, p.userId);
  const reason = p.reason.trim().slice(0, 200);
  const value = p.amount;
  await writeEntry(tx, { userId: p.userId, amount: value, source: "MANUAL", reason, createdById: p.staffId });
  await tx.notification.create({
    data: {
      userId: p.userId,
      title: value > 0 ? `Thầy thưởng ${value.toLocaleString("vi-VN")} xu 💰` : `Bị trừ ${(-value).toLocaleString("vi-VN")} xu`,
      message: reason,
      link: "/rewards",
      type: "SYSTEM",
    },
  });
  return value;
}
