"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { demoGuard } from "@/lib/demo";
import { ApiError } from "@/lib/lesson-api";
import { saveVideoIndex, webCtx } from "@/lib/segment-api";
import type { SaveBody, VideoSourceName } from "@/lib/video-index";

type SavedRow = { id: string; startSec: number; endSec: number; title: string; exampleLatex: string | null; summary: string | null; tags: string[]; difficulty: string | null; embedded: boolean };
type Result =
  | { success: true; segments: SavedRow[]; map: { question: number; segmentId: string; videoSource: string }[]; created: number }
  | { success: false; error: string };

/** Thầy lưu mục lục một video ở /teacher/lessons/[lessonId]/video-index (PLAN ai-tim-bai mục 6.5) */
export async function saveVideoIndexAction(lessonId: string, source: VideoSourceName, body: SaveBody): Promise<Result> {
  const blocked = await demoGuard();
  if (blocked) return blocked;
  const session = await auth();
  const role = session?.user?.role;
  if (!session?.user?.id || (role !== "TEACHER" && role !== "ADMIN")) return { success: false, error: "Chỉ giáo viên mới sửa được mục lục video." };
  if (typeof lessonId !== "string" || !lessonId.trim()) return { success: false, error: "Thiếu mã bài học." };
  try {
    const r = await saveVideoIndex(webCtx({ id: session.user.id, name: session.user.name, role }), lessonId.trim(), source, body ?? { segments: [], links: [] });
    revalidatePath(`/teacher/lessons/${lessonId}/video-index`);
    revalidatePath(`/watch/${lessonId}`);
    return {
      success: true,
      created: r.created,
      segments: r.segments.map((s) => ({ id: s.id, startSec: s.startSec, endSec: s.endSec, title: s.title, exampleLatex: s.exampleLatex, summary: s.summary, tags: s.tags, difficulty: s.difficulty, embedded: s.embedded })),
      map: r.map.map((m) => ({ question: m.question, segmentId: m.segmentId, videoSource: m.videoSource })),
    };
  } catch (e) {
    if (e instanceof ApiError) return { success: false, error: e.message };
    console.error("[video-index] save failed:", e);
    return { success: false, error: "Không lưu được, thử lại sau." };
  }
}
