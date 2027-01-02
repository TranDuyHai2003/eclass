/**
 * NPC "Lucky Boy" — câu thoại tính ở server từ dữ liệu, theo thứ tự ưu tiên, KHÔNG ngẫu nhiên (HTML server/client khớp).
 * Review Gemini: không bao giờ nhắc về rương/bảo hiểm (tránh thúc quay).
 */
import { POINTS } from "@/lib/points/config";
import type { SessionStreak } from "@/lib/points/streak";
export interface NpcContext {
  name?: string | null;
  canEarn?: boolean;
  /** Bài quá hạn chưa nộp */
  overdue?: { title: string }[];
  /** Bài sắp hạn (≤ 2 ngày) chưa nộp */
  dueSoon?: { title: string; dueDate: Date | string }[];
  /** Bài chưa nộp còn lại (không hạn) */
  todoCount?: number;
  streak?: Pick<SessionStreak, "count" | "done" | "total" | "frozen">;
  lifetimeEarned?: number;
  levelName?: string;
  nextLevel?: { name: string; toNext: number } | null;
  balance?: number;
  gems?: number;
  goal?: { title: string; price: number } | null;
}

const given = (name?: string | null) => {
  const p = (name || "").trim().split(/\s+/).filter(Boolean);
  return p.length ? p[p.length - 1] : "bạn";
};

const fmt = (n: number) => n.toLocaleString("vi-VN");

export function buildNpcLines(c: NpcContext): string[] {
  const lines: string[] = [];
  const me = given(c.name);
  if (c.canEarn === false) lines.push(`Chào ${me}! Tài khoản đang chờ thầy duyệt — duyệt xong là nhận xu ngay nha.`);
  if (c.overdue?.length) lines.push(`Ơ ${me} ơi, "${c.overdue[0].title}" quá hạn rồi đó 😱 Làm ngay thôi kẻo thầy chờ!`);
  if (c.dueSoon?.length) {
    const d = new Date(c.dueSoon[0].dueDate);
    const hours = Math.max(1, Math.round((d.getTime() - Date.now()) / 3600000));
    lines.push(`"${c.dueSoon[0].title}" chỉ còn ${hours < 48 ? `${hours} giờ` : "2 ngày"} nữa là hết hạn — nộp sớm kẻo lỡ nha ⏰`);
  }
  if (c.streak && c.streak.done < c.streak.total) {
    const left = c.streak.total - c.streak.done;
    lines.push(c.streak.frozen ? `Lửa của ${me} đóng băng rồi 🧊 Nộp bù ${left} bài là cháy lại ngay!` : `Nộp thêm ${left} bài nữa là chuỗi lên ${c.streak.count + 1} buổi 🔥`);
  }
  if ((c.todoCount ?? 0) > 0 && !c.overdue?.length && !c.dueSoon?.length) {
    lines.push(
      POINTS.homeworkSubmit > 0
        ? `Còn ${c.todoCount} bài cần nộp, nộp kịp hạn là +${fmt(POINTS.homeworkSubmit)} xu đó ${me} 📝`
        : `Còn ${c.todoCount} bài cần nộp — làm dần thôi ${me} 📝`,
    );
  }
  if (c.nextLevel && c.nextLevel.toNext <= 1000) lines.push(`Chỉ còn ${fmt(c.nextLevel.toNext)} xu nữa là lên danh hiệu "${c.nextLevel.name}" rồi! 🎉`);
  if (c.goal && (c.balance ?? 0) >= c.goal.price) lines.push(`Đủ xu đổi "${c.goal.title}" rồi — ghé tiệm quà đổi thôi 🎁`);
  if ((c.gems ?? 0) > 0) lines.push(`Bạn đang có ${c.gems} ngọc 💎 — ngọc mua được đồ Huyền thoại cho nhân vật đó!`);
  if ((c.lifetimeEarned ?? 0) === 0 && c.canEarn !== false) lines.push(
      `Nộp bài tập về nhà đúng hạn để nhận ${fmt(POINTS.homeworkSubmit)} xu nhé ${me}! Thầy duyệt chữa bài còn được thêm tới ${fmt(POINTS.homeworkReview.full)} xu.`,
    );
  if (lines.length === 0) {
    lines.push(`Học đều mỗi tuần là lên danh hiệu nhanh lắm, cố lên ${me} 💪`);
  }
  lines.push("Mình là Lucky Boy, bấm vào mình để nghe tiếp nhé 😉");
  return lines;
}
