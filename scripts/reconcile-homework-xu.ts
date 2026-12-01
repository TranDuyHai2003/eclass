/**
 * Cộng bù xu "nộp BTVN" cho bài nộp trước hạn HIỆN TẠI (thầy gia hạn sau khi học sinh đã nộp) — lib/points/reconcile.ts.
 * Xét mọi đề BTVN online / bài nộp ảnh có bài nộp từ mốc mở xu (HOMEWORK_XU_START).
 *
 *   ALLOW_NON_LOCAL_TEST_DB=1 HOMEWORK_XU_START=2026-11-29T07:00:00+07:00 GAME_CONFIG_SOURCE=db \
 *     node --no-experimental-strip-types -r ./tests/setup/register.cjs scripts/reconcile-homework-xu.ts [--apply]
 */
import { prisma } from "@/lib/prisma";
import { HOMEWORK_XU } from "@/lib/points/config";
import { reconcileXuSafely } from "@/lib/points/reconcile";

async function main() {
  const apply = process.argv.includes("--apply");
  const since = HOMEWORK_XU.start;
  console.log(`Mốc mở xu: ${since.toISOString()} · ${apply ? "GHI THẬT" : "chạy thử"}`);
  const tests = await prisma.test.findMany({ where: { type: "HOMEWORK", attempts: { some: { completedAt: { gte: since } } } }, select: { id: true, title: true } });
  const lessons = await prisma.lesson.findMany({ where: { hasHomework: true, homeworkSubmissions: { some: { createdAt: { gte: since } } } }, select: { id: true, title: true } });
  let total = 0;
  for (const t of tests) {
    const n = await reconcileXuSafely({ testId: t.id }, { dryRun: !apply });
    if (n) console.log(`  đề ${t.title}: ${n} bạn`);
    total += n;
  }
  for (const l of lessons) {
    const n = await reconcileXuSafely({ lessonId: l.id }, { dryRun: !apply });
    if (n) console.log(`  bài nộp ảnh ${l.title}: ${n} bạn`);
    total += n;
  }
  console.log(`Tổng: ${total} bạn ${apply ? "đã được" : "sẽ được"} cộng bù`);
  await prisma.$disconnect();
}
main();
