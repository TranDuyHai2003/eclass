import { prisma } from "@/lib/prisma";
import { aiStats } from "@/lib/ai/stats";
import { readAiConfig } from "@/lib/ai/config";
import { getAi } from "@/lib/ai/provider";
import { AiStatsView } from "@/components/teacher/ai-stats/AiStatsView";

export const dynamic = "force-dynamic";

/** Thống kê Trợ lý AI (PLAN ai-tim-bai mục 6.4). Quyền thầy / admin kiểm ở app/teacher/layout.tsx. */
export default async function TeacherAiStatsPage({ searchParams }: { searchParams: Promise<{ days?: string; classId?: string }> }) {
  const sp = await searchParams;
  const days = sp.days === "30" ? 30 : 7;
  const classId = sp.classId?.trim() || null;
  const [stats, classes, config] = await Promise.all([
    aiStats({ days, classId }),
    prisma.studyClass.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    readAiConfig(),
  ]);
  return <AiStatsView stats={stats} classes={classes} enabled={config.enabled && !!getAi()} hasKey={!!getAi()} dailyLimit={config.dailyLimit} />;
}
