/**
 * Chấm lại câu TRẢ LỜI NGẮN đã nộp theo cách chấm mới (lib/answer-match.ts, 29/11/2026):
 * nhiều đáp án ngăn bằng "/" (vd 520/519,62), 1,0 = 1, 4.47 = 4,47, π = pi, bỏ dấu cách, URL CDN dính vào đáp án.
 *
 * Chỉ sửa đúng các câu đổi kết quả (isCorrect, pointsAwarded) và điểm lượt làm tương ứng
 * (điểm thang 10 = điểm cũ + điểm câu thay đổi / tổng điểm đề × 10). Không đụng câu khác, tự luận, câu nhóm.
 *
 *   node scripts/regrade-short-answers.mts            # chạy thử: chỉ in thay đổi
 *   node scripts/regrade-short-answers.mts --apply    # ghi vào DB (CUSTOM_DATABASE_URL)
 */
import { PrismaClient } from "@prisma/client";
// @ts-ignore -- chạy thẳng bằng node (tự bỏ kiểu TS) nên cần đuôi .ts; tsconfig của app không bật allowImportingTsExtensions
import { shortAnswerCorrect } from "../lib/answer-match.ts";

const apply = process.argv.includes("--apply");
const prisma = new PrismaClient();

const answers = await prisma.studentAnswer.findMany({
  where: { question: { type: "SHORT_ANSWER" }, answerProvided: { not: null }, attempt: { completedAt: { not: null } } },
  select: {
    id: true,
    attemptId: true,
    answerProvided: true,
    isCorrect: true,
    pointsAwarded: true,
    question: { select: { correctAnswer: true, points: true, section: { select: { testId: true } } } },
  },
});

type Change = { id: string; attemptId: string; testId: string; isCorrect: boolean; points: number; delta: number };
const changes: Change[] = [];
for (const a of answers) {
  const now = shortAnswerCorrect(a.answerProvided, a.question.correctAnswer);
  if (now === (a.isCorrect === true)) continue;
  const points = now ? a.question.points : 0;
  changes.push({ id: a.id, attemptId: a.attemptId, testId: a.question.section.testId, isCorrect: now, points, delta: points - (a.pointsAwarded ?? 0) });
}

const testIds = [...new Set(changes.map((c) => c.testId))];
const maxByTest = new Map<string, number>();
for (const t of await prisma.test.findMany({ where: { id: { in: testIds } }, select: { id: true, sections: { select: { questions: { select: { points: true } } } } } })) {
  maxByTest.set(t.id, t.sections.flatMap((s) => s.questions).reduce((sum, q) => sum + (q.points || 0), 0));
}

const byAttempt = new Map<string, Change[]>();
for (const c of changes) byAttempt.set(c.attemptId, [...(byAttempt.get(c.attemptId) ?? []), c]);
const attempts = await prisma.studentAttempt.findMany({ where: { id: { in: [...byAttempt.keys()] } }, select: { id: true, testId: true, score: true } });

const plan = attempts.map((at) => {
  const max = maxByTest.get(at.testId) || 0;
  const delta = (byAttempt.get(at.id) ?? []).reduce((s, c) => s + c.delta, 0);
  const old = at.score ?? 0;
  const next = max > 0 ? Math.min(10, Math.max(0, Math.round((old + (delta / max) * 10) * 100) / 100)) : old;
  return { id: at.id, old, next };
});

console.log(`Câu đổi kết quả: ${changes.length} (thành Đúng ${changes.filter((c) => c.isCorrect).length}, thành Sai ${changes.filter((c) => !c.isCorrect).length})`);
console.log(`Lượt làm: ${plan.length} · đề: ${testIds.length}`);
for (const p of plan.slice(0, 15)) console.log(`  ${p.id}: ${p.old} → ${p.next}`);
if (plan.length > 15) console.log(`  … và ${plan.length - 15} lượt nữa`);

if (!apply) {
  console.log("\nChạy thử — chưa ghi gì. Thêm --apply để ghi.");
} else {
  for (const [attemptId, cs] of byAttempt) {
    const p = plan.find((x) => x.id === attemptId)!;
    await prisma.$transaction([
      ...cs.map((c) => prisma.studentAnswer.update({ where: { id: c.id }, data: { isCorrect: c.isCorrect, pointsAwarded: c.points } })),
      prisma.studentAttempt.update({ where: { id: attemptId }, data: { score: p.next } }),
    ]);
  }
  console.log(`\nĐã ghi ${changes.length} câu, ${plan.length} lượt làm.`);
}
await prisma.$disconnect();
