import { prisma } from "@/lib/prisma";
import { videoCards, type VideoCard } from "./search";

/**
 * Thống kê Trợ lý AI cho thầy (PLAN ai-tim-bai mục 6.4): 7 / 30 ngày, lọc theo lớp — câu được hỏi nhiều,
 * đoạn video được bấm nhiều, số lượt AI không tìm thấy (dạng nào thiếu video), log gần nhất + cờ "gợi ý sai".
 */

export type StatsRange = 7 | 30;

export type QuestionLabel = { questionId: string; label: string; testTitle: string; lessonId: string | null };

export type AiStats = {
  days: StatsRange;
  classId: string | null;
  totals: { asks: number; aiCalls: number; mapHits: number; notFound: number; errors: number; clicks: number; tokens: number; flagged: number; students: number };
  topQuestions: (QuestionLabel & { count: number })[];
  topSegments: (VideoCard & { count: number })[];
  recent: {
    id: string;
    at: string;
    student: string;
    className: string | null;
    source: string;
    question: QuestionLabel | null;
    inputText: string | null;
    answer: string | null;
    videos: VideoCard[];
    clickedId: string | null;
    usedAi: boolean;
    ok: boolean;
    error: string | null;
    tokens: number | null;
    flagged: boolean;
  }[];
};

/** Nhãn "Câu 3 · Đề …" cho một tập câu (cùng một lần truy vấn) */
async function questionLabels(ids: string[]): Promise<Map<string, QuestionLabel>> {
  const out = new Map<string, QuestionLabel>();
  if (!ids.length) return out;
  const qs = await prisma.question.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      section: { select: { name: true, questions: { orderBy: { position: "asc" }, select: { id: true } }, test: { select: { title: true, lessonId: true, lesson: { select: { title: true } }, sections: { select: { name: true } } } } } },
    },
  });
  for (const q of qs) {
    const t = q.section.test;
    const testTitle = t.title || t.lesson?.title || "Đề";
    const prefix = t.sections.length > 1 ? `${q.section.name} · ` : "";
    // Số câu = thứ tự trong phần (như học sinh thấy ở TestTakerClient / ResultReview), không dùng position thô (có thể hở số)
    const no = q.section.questions.findIndex((x) => x.id === q.id) + 1;
    out.set(q.id, { questionId: q.id, label: `${prefix}Câu ${no}`, testTitle, lessonId: t.lessonId });
  }
  return out;
}

export async function aiStats(opts: { days?: StatsRange; classId?: string | null } = {}, now = new Date()): Promise<AiStats> {
  const days: StatsRange = opts.days === 30 ? 30 : 7;
  const classId = opts.classId || null;
  const since = new Date(now.getTime() - days * 86_400_000);
  const where = { createdAt: { gte: since, lte: now }, ...(classId ? { user: { classId } } : {}) };

  const [asks, aiCalls, mapHits, notFound, errors, clicks, flagged, tokenAgg, students, byQuestion, bySegment, logs] = await Promise.all([
    prisma.aiChatLog.count({ where }),
    prisma.aiChatLog.count({ where: { ...where, usedAi: true, ok: true } }),
    prisma.aiChatLog.count({ where: { ...where, usedAi: false, ok: true } }),
    prisma.aiChatLog.count({ where: { ...where, usedAi: true, ok: true, segmentIds: { isEmpty: true } } }),
    prisma.aiChatLog.count({ where: { ...where, ok: false } }),
    prisma.aiChatLog.count({ where: { ...where, clickedId: { not: null } } }),
    prisma.aiChatLog.count({ where: { ...where, flagged: true } }),
    prisma.aiChatLog.aggregate({ where: { ...where, usedAi: true }, _sum: { tokens: true } }),
    prisma.aiChatLog.findMany({ where, distinct: ["userId"], select: { userId: true } }),
    prisma.aiChatLog.groupBy({ by: ["questionId"], where: { ...where, questionId: { not: null } }, _count: { _all: true }, orderBy: { _count: { questionId: "desc" } }, take: 10 }),
    prisma.aiChatLog.groupBy({ by: ["clickedId"], where: { ...where, clickedId: { not: null } }, _count: { _all: true }, orderBy: { _count: { clickedId: "desc" } }, take: 10 }),
    prisma.aiChatLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, createdAt: true, source: true, questionId: true, inputText: true, answer: true, segmentIds: true, clickedId: true, usedAi: true, ok: true, error: true, tokens: true, flagged: true, user: { select: { name: true, email: true, studyClass: { select: { name: true } } } } },
    }),
  ]);

  const qIds = [...new Set([...byQuestion.map((g) => g.questionId!), ...logs.map((l) => l.questionId).filter((x): x is string => !!x)])];
  const segIds = [...new Set([...bySegment.map((g) => g.clickedId!), ...logs.flatMap((l) => l.segmentIds)])];
  const [labels, cards] = await Promise.all([questionLabels(qIds), videoCards(segIds)]);
  const cardBy = new Map(cards.map((c) => [c.segmentId, c]));

  return {
    days,
    classId,
    totals: { asks, aiCalls, mapHits, notFound, errors, clicks, tokens: tokenAgg._sum.tokens ?? 0, flagged, students: students.length },
    topQuestions: byQuestion
      .map((g) => {
        const l = labels.get(g.questionId!);
        return l ? { ...l, count: g._count._all } : null;
      })
      .filter((x): x is QuestionLabel & { count: number } => !!x),
    topSegments: bySegment
      .map((g) => {
        const c = cardBy.get(g.clickedId!);
        return c ? { ...c, count: g._count._all } : null;
      })
      .filter((x): x is VideoCard & { count: number } => !!x),
    recent: logs.map((l) => ({
      id: l.id,
      at: l.createdAt.toISOString(),
      student: l.user.name || l.user.email || "?",
      className: l.user.studyClass?.name ?? null,
      source: l.source,
      question: l.questionId ? (labels.get(l.questionId) ?? null) : null,
      inputText: l.inputText,
      answer: l.answer,
      videos: l.segmentIds.map((id) => cardBy.get(id)).filter((c): c is VideoCard => !!c),
      clickedId: l.clickedId,
      usedAi: l.usedAi,
      ok: l.ok,
      error: l.error,
      tokens: l.tokens,
      flagged: l.flagged,
    })),
  };
}

/** Thầy đánh dấu / bỏ đánh dấu "gợi ý sai" một lượt hỏi */
export async function setAiLogFlag(logId: string, flagged: boolean) {
  const r = await prisma.aiChatLog.updateMany({ where: { id: logId }, data: { flagged } });
  if (!r.count) throw new Error("Không tìm thấy lượt hỏi.");
}
