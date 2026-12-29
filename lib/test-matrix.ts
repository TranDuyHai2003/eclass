import type { Tx } from "@/lib/points/engine";
import { dropHintsOfOldPaper } from "@/lib/redo/hints";

/**
 * Lưu ma trận đề (phần / câu / đáp án) — dùng trong saveTestMatrix (actions/test.ts), trong giao dịch.
 */
const normalizeType = (raw: unknown) => {
  if (typeof raw !== "string") return "MULTIPLE_CHOICE";
  const type = raw.trim().toUpperCase();
  if (type === "MCQ" || type === "MULTIPLE_CHOICE_SINGLE") return "MULTIPLE_CHOICE";
  if (type === "TRUE_FALSE" || type === "SHORT_ANSWER" || type === "ESSAY" || type === "MULTIPLE_CHOICE" || type === "MULTIPLE_CHOICE_GROUP") return type;
  return "MULTIPLE_CHOICE";
};

const normalizeAnswer = (raw: unknown) => {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  return value.length > 0 ? value.toUpperCase() : null;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function applyTestMatrix(tx: Tx, testId: string, sections: any[], commitTempFile: (u: any) => Promise<string | null | undefined> = async () => null) {
  // Lưu phần / câu KHÔNG phá bài làm (rà soát 01/12/2026): xoá câu = xoá luôn bài làm của học sinh (cascade) → điểm tụt / về 0.
  //    - Câu đã có (id thật) chuyển phần thì CẬP NHẬT sang phần mới, không xoá rồi tạo lại;
  //    - "Tạo ma trận" lại từ PDF (mọi câu là câu mới): câu mới thứ i dùng lại câu cũ thứ i chưa được giữ (theo thứ tự trong đề)
  //      → bài làm, lời giải đã cắt vẫn gắn đúng câu, chấm lại theo đáp án mới;
  //    - chỉ xoá câu cũ thừa (đề mới ít câu hơn) và phần trống.
  const isTempId = (id: unknown) => typeof id !== "string" || !id || id.startsWith("temp-") || id.startsWith("parsed-") || id.startsWith("section-");
    const existingSections = await tx.testSection.findMany({
      where: { testId },
      orderBy: { position: "asc" },
      include: { questions: { orderBy: { position: "asc" }, include: { subQuestions: { orderBy: { position: "asc" }, select: { id: true } } } } },
    }) as { id: string; questions: { id: string; subQuestions: { id: string }[] }[] }[];
    const existingSectionIds = new Set(existingSections.map((s) => s.id));
    const oldQuestions = existingSections.flatMap((s) => s.questions);
    const oldById = new Map(oldQuestions.map((q) => [q.id, q]));

    // Câu cũ được giữ theo id; câu mới thứ i (theo thứ tự cả đề) dùng lại câu cũ thứ i nếu câu đó không được giữ
    const flat: any[] = sections.flatMap((sec: any) => (Array.isArray(sec.questions) ? sec.questions : []));
    const kept = new Set(flat.filter((q) => !isTempId(q.id) && oldById.has(q.id)).map((q) => q.id as string));
    const assigned = new Map<any, string>();
    flat.forEach((q, i) => {
      if (!isTempId(q.id) && oldById.has(q.id)) return;
      const old = oldQuestions[i];
      if (old && !kept.has(old.id)) {
        kept.add(old.id);
        assigned.set(q, old.id);
      }
    });

    const keptSectionIds = new Set<string>();
    for (const [sectionIndex, section] of sections.entries()) {
      let sectionId = section.id;
      if (isTempId(sectionId) || !existingSectionIds.has(sectionId)) {
        const createdSection = await tx.testSection.create({ data: { testId, name: section.name, position: sectionIndex } });
        sectionId = createdSection.id;
      } else {
        await tx.testSection.update({ where: { id: sectionId }, data: { name: section.name, position: sectionIndex } });
      }
      keptSectionIds.add(sectionId);

      const newQuestions = section.questions || [];
      for (const [qIndex, q] of newQuestions.entries()) {
        const reuseId = !isTempId(q.id) && oldById.has(q.id) ? (q.id as string) : assigned.get(q);

        const committedExplanation = await commitTempFile(q.explanation) || q.explanation;
        const committedVideoUrl = await commitTempFile(q.videoUrl) || q.videoUrl;
        const committedAudioUrl = await commitTempFile(q.audioUrl) || q.audioUrl;

        const questionData: any = {
          sectionId,
          position: qIndex,
          category: q.category ?? q.question_category ?? null,
          type: normalizeType(q.type),
          correctAnswer: normalizeAnswer(q.correctAnswer),
          points: Number.isFinite(q.points) ? q.points : 1.0,
          explanation: committedExplanation,
          videoUrl: committedVideoUrl,
          audioUrl: committedAudioUrl,
          needsManualGrading: q.needsManualGrading || false,
        };
        const subs: any[] = q.type === "MULTIPLE_CHOICE_GROUP" && Array.isArray(q.subQuestions) ? q.subQuestions : [];

        if (!reuseId) {
          await tx.question.create({
            data: {
              ...questionData,
              subQuestions: subs.length
                ? { create: subs.map((sq: any, sqIdx: number) => ({ content: sq.content || `Ý ${sqIdx + 1}`, type: "TRUE_FALSE", correctAnswer: normalizeAnswer(sq.correctAnswer) || "T", position: sqIdx })) }
                : undefined,
            },
          });
        } else {
          // Ý con: giữ theo id; câu dùng lại (tạo ma trận lại) thì ý thứ k dùng lại ý cũ thứ k → bài làm ý con không mất
          const oldSubIds = oldById.get(reuseId)?.subQuestions.map((x) => x.id) ?? [];
          const isOwn = reuseId === q.id;
          const subIds = subs.map((sq: any, k: number) => (isOwn ? (!isTempId(sq.id) && oldSubIds.includes(sq.id) ? sq.id : null) : (oldSubIds[k] ?? null)));
          await tx.question.update({
            where: { id: reuseId },
            data: {
              ...questionData,
              subQuestions: subs.length
                ? {
                    deleteMany: { id: { notIn: subIds.filter(Boolean) } },
                    upsert: subs.map((sq: any, sqIdx: number) => ({
                      where: { id: subIds[sqIdx] ?? "fake-non-existent-id" },
                      update: { content: sq.content || `Ý ${sqIdx + 1}`, correctAnswer: normalizeAnswer(sq.correctAnswer) || "T", position: sqIdx },
                      create: { content: sq.content || `Ý ${sqIdx + 1}`, type: "TRUE_FALSE", correctAnswer: normalizeAnswer(sq.correctAnswer) || "T", position: sqIdx },
                    })),
                  }
                : undefined,
            },
          });
        }
      }
    }

    // Câu cũ thừa (không giữ, không dùng lại) và phần không còn trong ma trận
    const toDelete = oldQuestions.filter((q) => !kept.has(q.id)).map((q) => q.id);
    if (toDelete.length > 0) await tx.question.deleteMany({ where: { id: { in: toDelete } } });
    const sectionsToDelete = [...existingSectionIds].filter((id) => !keptSectionIds.has(id as string));
    if (sectionsToDelete.length > 0) await tx.testSection.deleteMany({ where: { id: { in: sectionsToDelete } } });
    await dropHintsOfOldPaper(tx, testId);
}
