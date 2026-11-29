import type { PrismaClient } from "@prisma/client";
import { homeworkKeyOf } from "./homework-files";

/**
 * Chống lấy xu bằng ảnh cũ (rà soát xu 28/11/2026): học sinh lấy URL ảnh đã nộp ở bài khác (của mình hoặc của bạn)
 * gửi lại cho bài mới → vẫn có +100 xu "nộp BTVN". Tệp MỚI thêm vào bài nộp phải chưa nằm trong bài nộp nào khác.
 * Trả về URL đầu tiên bị dùng lại (hoặc null). `exceptSubmissionId`: bài nộp đang sửa của chính học sinh (giữ ảnh cũ được).
 */
export async function findReusedHomeworkFile(
  db: Pick<PrismaClient, "$queryRaw">,
  urls: string[],
  exceptSubmissionId: string | null,
): Promise<string | null> {
  for (const url of urls) {
    const key = homeworkKeyOf(url);
    if (!key) continue;
    const like = "%" + key.replace(/[\\%_]/g, (c) => "\\" + c) + "%";
    const rows = await db.$queryRaw<{ n: bigint }[]>`
      SELECT COUNT(*)::bigint AS n FROM "HomeworkSubmission"
      WHERE "id" <> ${exceptSubmissionId ?? ""} AND array_to_string("attachments", ' ') LIKE ${like}
    `;
    if (Number(rows[0]?.n ?? 0) > 0) return url;
  }
  return null;
}
