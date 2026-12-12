import { notFound } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { getTestVideoMap, listSegments, webCtx } from "@/lib/segment-api";
import { VideoIndexEditor, type VideoIndexData } from "@/components/teacher/video-index/VideoIndexEditor";

export const dynamic = "force-dynamic";

/** Mục lục video của một bài (PLAN ai-tim-bai mục 6.5). Quyền thầy / admin kiểm ở app/teacher/layout.tsx. */
export default async function VideoIndexPage({ params, searchParams }: { params: Promise<{ lessonId: string }>; searchParams: Promise<{ v?: string }> }) {
  const { lessonId } = await params;
  const sp = await searchParams;
  const session = await auth();
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    select: {
      id: true, title: true, videoUrl: true, homeworkVideoUrl: true,
      chapter: { select: { title: true, course: { select: { id: true, title: true } } } },
      test: { select: { sections: { orderBy: { position: "asc" }, select: { name: true, _count: { select: { questions: true } } } } } },
    },
  });
  if (!lesson || !session?.user?.id) notFound();
  const ctx = webCtx({ id: session.user.id, name: session.user.name, role: session.user.role });
  const [{ segments }, map] = await Promise.all([listSegments(ctx, lessonId), lesson.test ? getTestVideoMap(ctx, lessonId).then((r) => r.map) : Promise.resolve([])]);
  const data: VideoIndexData = {
    lessonId: lesson.id,
    lessonTitle: lesson.title,
    courseId: lesson.chapter.course.id,
    courseTitle: lesson.chapter.course.title,
    chapterTitle: lesson.chapter.title,
    videos: { LECTURE: lesson.videoUrl || null, HOMEWORK: lesson.homeworkVideoUrl || null },
    sections: (lesson.test?.sections ?? []).map((s) => ({ name: s.name, count: s._count.questions })),
    segments: segments.map((s) => ({ id: s.id, source: s.videoSource, startSec: s.startSec, endSec: s.endSec, title: s.title, exampleLatex: s.exampleLatex, summary: s.summary, tags: s.tags, difficulty: s.difficulty, embedded: s.embedded })),
    map: map.map((m) => ({ question: m.question, segmentId: m.segmentId })),
  };
  const initial = sp.v === "homework" || (!lesson.videoUrl && lesson.homeworkVideoUrl) ? "HOMEWORK" : "LECTURE";
  return <VideoIndexEditor data={data} initialSource={initial} />;
}
