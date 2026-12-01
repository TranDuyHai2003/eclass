import { NextRequest, NextResponse } from "next/server";
import { applyTestDeadlines } from "@/lib/test-deadlines";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { commitTempFile } from "@/lib/b2";
import { reconcileXuSafely } from "@/lib/points/reconcile";

async function requireTestAccess(
  testId: string,
  userId: string,
  isAdmin: boolean,
  includeSections = false,
) {
  const test = await prisma.test.findUnique({
    where: { id: testId },
    include: {
      lesson: { include: { chapter: { include: { course: true } } } },
      course: true,
      sections: includeSections
        ? {
            include: { questions: { include: { subQuestions: { orderBy: { position: "asc" } } }, orderBy: { position: "asc" } } },
            orderBy: { position: "asc" },
          }
        : false,
    },
  });

  if (!test) return null;

  if (isAdmin) return test;

  const ownerId =
    test.lesson?.chapter?.course?.userId ?? test.course?.userId ?? test.userId;
  if (ownerId !== userId) return null;

  return test;
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ testId: string }> },
) {
  const session = await auth();
  if (!session?.user?.id) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const { testId } = await params;

  // Giáo viên nào cũng xem / sửa được đề (thầy chốt 02/12/2026: nhóm nhỏ dùng chung; mọi khoá do admin tạo). Xoá đề: chủ khoá / admin.
  const test = await requireTestAccess(
    testId,
    session.user.id,
    session.user.role === "ADMIN" || session.user.role === "TEACHER",
    true,
  );

  if (!test) {
    return new NextResponse("Not Found", { status: 404 });
  }

  return NextResponse.json({
    test: {
      id: test.id,
      title: test.title,
      subject: test.subject,
      description: test.description,
      passScore: test.passScore,
      accessCode: test.accessCode,
      pdfUrl: test.pdfUrl,
      duration: test.duration,
      dueDate: test.dueDate,
      showAnswers: test.showAnswers,
      type: test.type,
      lessonId: test.lessonId,
      courseId: test.courseId,
      sections: test.sections,
    },
  });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ testId: string }> },
) {
  const session = await auth();
  if (
    !session?.user?.id ||
    (session.user.role !== "ADMIN" && session.user.role !== "TEACHER")
  ) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const { testId } = await params;

  const test = await requireTestAccess(
    testId,
    session.user.id,
    session.user.role === "ADMIN" || session.user.role === "TEACHER",
  );

  if (!test) {
    return new NextResponse("Not Found", { status: 404 });
  }

  const body = await req.json();
  // Hạn nộp riêng theo lớp (lib/test-deadlines.ts kiểm tra lớp thuộc khoá của đề)
  if (Array.isArray(body.deadlines)) {
    const r = await applyTestDeadlines(test.id, body.deadlines);
    if (!r.ok) return new NextResponse(r.error, { status: 400 });
    // Gia hạn cho lớp → cộng bù +xu BTVN cho bạn đã nộp trước hạn mới (lib/points/reconcile.ts)
    await reconcileXuSafely({ testId: test.id, lessonId: test.lessonId });
    if (Object.keys(body).length === 1) return NextResponse.json(r);
  }
  const title = typeof body.title === "string" ? body.title.trim() : undefined;
  const subject =
    typeof body.subject === "string" ? body.subject.trim() : undefined;
  const description =
    typeof body.description === "string" ? body.description.trim() : undefined;
  const pdfUrl =
    typeof body.pdfUrl === "string" ? body.pdfUrl.trim() : undefined;
  const finalPdfUrl = (await commitTempFile(pdfUrl)) || undefined;
  const duration =
    body.duration !== undefined ? Number(body.duration) : undefined;
  const passScore =
    body.passScore !== undefined ? Number(body.passScore) : undefined;
  const accessCode =
    typeof body.accessCode === "string" ? body.accessCode.trim() : undefined;
  const showAnswers =
    typeof body.showAnswers === "boolean" ? body.showAnswers : undefined;
  // null = bỏ hạn chung (trước đây null bị bỏ qua: thầy xoá hạn, báo "Đã cập nhật" mà hạn vẫn còn — rà soát 01/12)
  const dueDate = body.dueDate === null ? null : body.dueDate ? new Date(body.dueDate) : undefined;
  if (dueDate instanceof Date && Number.isNaN(dueDate.getTime())) return new NextResponse("Invalid dueDate", { status: 400 });
  const type =
    body.type === "EXAM"
      ? "EXAM"
      : body.type === "HOMEWORK"
        ? "HOMEWORK"
        : undefined;

  const explanation =
    typeof body.explanation === "string" ? body.explanation.trim() : undefined;
  const videoUrl =
    typeof body.videoUrl === "string" ? body.videoUrl.trim() : undefined;
  const audioUrl =
    typeof body.audioUrl === "string" ? body.audioUrl.trim() : undefined;
  const solutionVideos = body.solutionVideos;

  const finalExplanation = (await commitTempFile(explanation)) || undefined;
  const finalVideoUrl = (await commitTempFile(videoUrl)) || undefined;
  const finalAudioUrl = (await commitTempFile(audioUrl)) || undefined;

  let finalSolutionVideos = undefined;
  if (solutionVideos && Array.isArray(solutionVideos)) {
    finalSolutionVideos = [];
    for (const v of solutionVideos) {
      if (v.url) {
        v.url = (await commitTempFile(v.url)) || v.url;
      }
      finalSolutionVideos.push(v);
    }
  }

  if (duration !== undefined && (!Number.isFinite(duration) || duration <= 0)) {
    return new NextResponse("Invalid duration", { status: 400 });
  }

  if (
    passScore !== undefined &&
    (!Number.isFinite(passScore) || passScore < 0)
  ) {
    return new NextResponse("Invalid passScore", { status: 400 });
  }

  const updated = await prisma.test.update({
    where: { id: test.id },
    data: {
      title,
      subject,
      description,
      pdfUrl: finalPdfUrl,
      duration,
      passScore,
      accessCode,
      showAnswers,
      dueDate,
      type,
      explanation: finalExplanation,
      videoUrl: finalVideoUrl,
      audioUrl: finalAudioUrl,
      ...(finalSolutionVideos !== undefined && {
        solutionVideos: finalSolutionVideos,
      }),
    },
  });

  // Đổi hạn chung của đề (gia hạn) → cộng bù +xu BTVN cho bạn đã nộp trước hạn mới
  if (dueDate !== undefined) await reconcileXuSafely({ testId: updated.id, lessonId: updated.lessonId });
  return NextResponse.json({ testId: updated.id });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ testId: string }> },
) {
  const session = await auth();
  if (
    !session?.user?.id ||
    (session.user.role !== "ADMIN" && session.user.role !== "TEACHER")
  ) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const { testId } = await params;

  const test = await requireTestAccess(
    testId,
    session.user.id,
    session.user.role === "ADMIN",
  );

  if (!test) {
    return new NextResponse("Not Found", { status: 404 });
  }

  await prisma.test.delete({ where: { id: test.id } });
  return NextResponse.json({ success: true });
}
