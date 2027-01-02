"use server";

import { demoGuard } from "@/lib/demo";
import { shownChapters } from "@/lib/shown-chapters";
import { deadlineText, setAutoDeadlines } from "@/lib/auto-deadline";
import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { s3Client } from "@/lib/s3";
import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import { Prisma, User } from "@prisma/client";
import { matchesQuery } from "@/lib/text-fold";

function buildCourseVisibilityWhere(user: User | null): Prisma.CourseWhereInput {
  if (!user || user.role === 'ADMIN' || user.role === 'TEACHER') return {};

  if (!user.classId) {
    return {};
  }

  return {
    OR: [
      { classes: { some: { id: user.classId } } },
      { classes: { none: {} }, level: user.level }
    ]
  };
}

// =============================================
// COURSE ACTIONS
// =============================================

export async function getDashboardData(sort: "desc" | "asc" | "default" = "default") {
  const session = await auth();
  const userId = session?.user?.id;
  const isAdminOrTeacher =
    session?.user?.role === "ADMIN" || session?.user?.role === "TEACHER";
  const user = userId ? await prisma.user.findUnique({ where: { id: userId } }) : null;

  // 1. Fetch courses (filter by level for students only, admin/teacher sees all)
  const found = await prisma.course.findMany({
    where: {
      ...buildCourseVisibilityWhere(user as unknown as User),
    },
    include: {
      chapters: {
        orderBy: { position: "asc" },
        include: {
          lessons: {
            orderBy: { position: "asc" },
            select: { id: true },
          },
        },
      },
      user: {
        select: { name: true, image: true },
      },
      category: true,
      classes: { select: { grade: true } },
    },
    orderBy: sort === "default" ? { createdAt: "desc" } : { updatedAt: sort },
  });

  const allCourses = isAdminOrTeacher ? found : found.map((c) => ({ ...c, chapters: shownChapters(c) }));

  if (!userId) {
    return {
      courses: allCourses.map((course) => ({
        ...course,
        progress: 0,
        isEnrolled: false,
      })),
      lastLesson: null,
      stats: {
        completedLessons: 0,
        totalLessons: 0,
        courseCount: 0,
      },
    };
  }

  // 2. Fetch user enrollment and progress
  const enrollments = await prisma.enrollment.findMany({
    where: { userId, status: "ACTIVE" },
    select: { courseId: true },
  });

  const enrolledCourseIds = enrollments.map((e) => e.courseId);

  const userProgress = await prisma.progress.findMany({
    where: { userId, isCompleted: true },
    include: {
      lesson: {
        select: {
          id: true,
          title: true,
          chapter: {
            select: {
              course: {
                select: { id: true, title: true },
              },
            },
          },
        },
      },
    },
    orderBy: { updatedAt: "desc" },
  });

  // Calculate progress for each course
  const coursesWithProgress = allCourses.map((course) => {
    const isEnrolled = enrolledCourseIds.includes(course.id);
    const courseLessonIds = course.chapters.flatMap((chap) =>
      chap.lessons.map((l) => l.id),
    );
    const completedInCourse = userProgress.filter((p) =>
      courseLessonIds.includes(p.lessonId),
    ).length;

    const progressPercent =
      courseLessonIds.length > 0
        ? Math.round((completedInCourse / courseLessonIds.length) * 100)
        : 0;

    return {
      ...course,
      progress: progressPercent,
      isEnrolled,
    };
  });

  // Find last watched lesson
  const lastProgress = userProgress[0];
  const lastLesson = lastProgress
    ? {
        id: lastProgress.lesson.id,
        title: lastProgress.lesson.title,
        courseTitle: lastProgress.lesson.chapter.course.title,
      }
    : null;

  return {
    courses: coursesWithProgress,
    lastLesson,
    stats: {
      completedLessons: userProgress.length,
      totalLessons: allCourses.reduce(
        (acc, c) => acc + c.chapters.reduce((a, ch) => a + ch.lessons.length, 0),
        0,
      ),
      courseCount: enrolledCourseIds.length,
    },
  };
}

export async function getCourses(options?: {
  search?: string;
  isPublished?: boolean;
  userId?: string;
  level?: "BASIC" | "ADVANCED";
  sort?: "desc" | "asc" | "default";
}) {
  const { search, isPublished, userId, level, sort = "default" } = options || {};
  
  const session = await auth();
  const viewerId = session?.user?.id;
  const viewerUser = viewerId ? await prisma.user.findUnique({ where: { id: viewerId } }) : null;

  const all = await prisma.course.findMany({
    where: {
      // AND: trước đây điều kiện tìm kiếm (OR) ghi đè điều kiện "khoá của lớp mình" (cũng là OR) → học sinh tìm thấy khoá lớp khác
      AND: [
        buildCourseVisibilityWhere(viewerUser as unknown as User),
        isPublished !== undefined ? { isPublished } : {},
        userId ? { userId } : {},
        level ? { level } : {},
      ],
    },
    include: {
      chapters: {
        include: {
          lessons: {
            orderBy: { position: "asc" },
          },
        },
        orderBy: { position: "asc" },
      },
      category: true,
      user: {
        select: {
          name: true,
          image: true,
        },
      },
      classes: {
        select: {
          id: true,
          name: true,
          grade: true,
        }
      }
    },
    orderBy: sort === "default" ? { createdAt: "desc" } : { updatedAt: sort },
  });
  const isStaff = viewerUser?.role === "ADMIN" || viewerUser?.role === "TEACHER";
  const courses = isStaff ? all : all.map((c) => ({ ...c, chapters: shownChapters(c) }));
  // Tìm không dấu (lib/text-fold.ts): "dao ham" khớp "Đạo hàm" — lọc sau khi lấy (ít khoá)
  return search?.trim() ? courses.filter((c) => matchesQuery(`${c.title} ${c.description ?? ""}`, search)) : courses;
}

export async function getCourseById(courseId: string) {
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    include: {
      chapters: {
        include: {
          lessons: {
            // _count.videoSegments: nhãn "N đoạn AI" ở trang quản lý bài (PLAN ai-tim-bai mục 6.4)
            include: { attachments: true, _count: { select: { videoSegments: true } } },
            orderBy: { position: "asc" },
          },
        },
        orderBy: { position: "asc" },
      },
      attachments: true,
      category: true,
      classes: true,
    },
  });
  return course;
}

export async function createCourse(data: {
  title: string;
  description?: string;
  thumbnail?: string;
  isStructured?: boolean;
  level?: "BASIC" | "ADVANCED";
}) {
  const demoBlocked = await demoGuard();
  if (demoBlocked) return demoBlocked;

  const session = await auth();
  if (
    !session ||
    (session.user.role !== "ADMIN" && session.user.role !== "TEACHER")
  )
    throw new Error("Unauthorized");

  if (!session.user.id) {
    throw new Error("Session expired. Please sign in again.");
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true },
  });

  if (!user) {
    throw new Error("Session expired. Please sign in again.");
  }

  const { title, description, thumbnail, isStructured = true, level } = data;

  const course = await prisma.course.create({
    data: {
      userId: user.id,
      title,
      description,
      thumbnail,
      isStructured,
      ...(level ? { level } : {}),
    },
  });

  // If flat structure, create a hidden General chapter
  if (!isStructured) {
    await prisma.chapter.create({
      data: {
        title: "General",
        courseId: course.id,
        isHidden: true,
        position: 0,
      },
    });
  }

  revalidatePath("/teacher/courses");
  return { success: true, courseId: course.id };
}

export async function getDefaultChapter(courseId: string) {
  const session = await auth();
  if (!session) return null;
  return prisma.chapter.findFirst({
    where: { courseId, isHidden: true },
  });
}

export async function getOrCreateFlatChapter(courseId: string) {
  const demoBlocked = await demoGuard();
  if (demoBlocked) return demoBlocked;

  const session = await auth();
  if (
    !session ||
    (session.user.role !== "ADMIN" && session.user.role !== "TEACHER")
  )
    throw new Error("Unauthorized");

  let chapter = await prisma.chapter.findFirst({
    where: { courseId, isHidden: true },
  });

  if (!chapter) {
    chapter = await prisma.chapter.create({
      data: {
        title: "General",
        courseId,
        isHidden: true,
        position: 0,
      },
    });
  }
  return chapter;
}

export async function updateCourse(
  courseId: string,
  data: {
    title?: string;
    description?: string;
    thumbnail?: string;
    price?: number;
    categoryId?: string;
    isPublished?: boolean;
    isStructured?: boolean;
    examDate?: Date | null;
    level?: "BASIC" | "ADVANCED";
    classIds?: string[];
  },
) {
  const demoBlocked = await demoGuard();
  if (demoBlocked) return demoBlocked;

  const session = await auth();
  if (
    !session ||
    !session.user?.id ||
    (session.user.role !== "ADMIN" && session.user.role !== "TEACHER")
  )
    throw new Error("Unauthorized");

  if (data.classIds) {
    const classes = await prisma.studyClass.findMany({ where: { id: { in: data.classIds } } });
    if (classes.length !== data.classIds.length) return { success: false, error: "Một số lớp học không tồn tại hoặc đã bị xóa." };
  }

  // Validation for publishing
  if (data.isPublished) {
    const course = await prisma.course.findUnique({
      where: { id: courseId },
      include: { chapters: { include: { lessons: true } } },
    });
    if (!course?.title || !course?.description || !course?.thumbnail) {
      return {
        success: false,
        error: "Vui lòng điền đầy đủ thông tin khóa học trước khi publish.",
      };
    }
    const level = data.level || course?.level;
    if (!level) {
      return {
        success: false,
        error: "Vui lòng chọn cấp độ khóa học (Cơ bản / Nâng cao) trước khi publish.",
      };
    }
    const hasPublishedChapter = course.chapters.some((ch) => ch.isPublished);
    if (!hasPublishedChapter) {
      return {
        success: false,
        error: "Vui lòng publish ít nhất 1 chương trước khi publish khóa học.",
      };
    }
  }

  // Logic for Flat Structure Switch
  // Logic for Flat Structure Switch
  if (data.isStructured === false) {
    // 1. Hierarchical -> Flat
    // Find or create hidden "General" chapter
    let generalChapter = await prisma.chapter.findFirst({
      where: { courseId, isHidden: true },
    });

    if (!generalChapter) {
      generalChapter = await prisma.chapter.create({
        data: { title: "General", courseId, isHidden: true, position: 0 },
      });
    }

    // Get all other chapters
    const otherChapters = await prisma.chapter.findMany({
      where: {
        courseId,
        id: { not: generalChapter.id },
      },
      include: { lessons: true },
    });

    // Move all lessons to General chapter
    let currentPosition = 0;

    // First, get max position in General chapter if it has lessons
    const generalLessonsCount = await prisma.lesson.count({
      where: { chapterId: generalChapter.id },
    });
    currentPosition = generalLessonsCount;

    for (const chapter of otherChapters) {
      for (const lesson of chapter.lessons) {
        await prisma.lesson.update({
          where: { id: lesson.id },
          data: {
            chapterId: generalChapter.id,
            position: currentPosition++,
          },
        });
      }
      // Delete the empty chapter
      await prisma.chapter.delete({
        where: { id: chapter.id },
      });
    }
  } else if (data.isStructured === true) {
    // 2. Flat -> Hierarchical
    // Find the hidden "General" chapter
    const generalChapter = await prisma.chapter.findFirst({
      where: { courseId, isHidden: true },
    });

    if (generalChapter) {
      // Unhide and rename to "Chương 1"
      await prisma.chapter.update({
        where: { id: generalChapter.id },
        data: {
          isHidden: false,
          title: "Chương 1",
          isPublished: true, // Optional: make it published so it's visible if it has content
        },
      });
    }
  }

  const { classIds, ...restData } = data;
  const updateData: any = { ...restData };
  if (classIds) {
    updateData.classes = { set: classIds.map(id => ({ id })) };
  }

  console.log(`[UPDATE COURSE] courseId: ${courseId}, updateData:`, JSON.stringify(updateData));

  const fs = require('fs');
  fs.appendFileSync('updateCourse.log', JSON.stringify({ time: new Date().toISOString(), courseId, data, updateData }) + '\n');

  await prisma.course.update({
    where: { id: courseId },
    data: updateData,
  });
  revalidatePath(`/teacher/courses`);
  revalidatePath(`/teacher/courses/${courseId}`);
  return { success: true, debug: updateData };
}

export async function deleteCourse(courseId: string) {
  const demoBlocked = await demoGuard();
  if (demoBlocked) return demoBlocked;

  try {
    const session = await auth();
    if (
      !session ||
      (session.user.role !== "ADMIN" && session.user.role !== "TEACHER")
    )
      throw new Error("Unauthorized");

    // Find all lessons to delete their files from R2
    const course = await prisma.course.findUnique({
      where: { id: courseId },
      include: {
        chapters: { include: { lessons: { include: { attachments: true } } } },
        attachments: true,
      },
    });

    if (course) {
      // Delete all files from R2
      for (const chapter of course.chapters) {
        for (const lesson of chapter.lessons) {
          if (lesson.videoUrl) await deleteFileFromR2(lesson.videoUrl);
          for (const att of lesson.attachments) {
            await deleteFileFromR2(att.url);
          }
        }
      }
      for (const att of course.attachments) {
        await deleteFileFromR2(att.url);
      }
      if (course.thumbnail) await deleteFileFromR2(course.thumbnail);
    }

    await prisma.course.delete({ where: { id: courseId } });
    revalidatePath("/teacher/courses");
    return { success: true };
  } catch (error) {
    console.error("Delete Course Error:", error);
    return { success: false, error: "Không thể xóa khóa học này" };
  }
}

// =============================================
// CHAPTER ACTIONS
// =============================================

export async function createChapter(courseId: string, title?: string) {
  const demoBlocked = await demoGuard();
  if (demoBlocked) return demoBlocked;

  const session = await auth();
  if (
    !session ||
    (session.user.role !== "ADMIN" && session.user.role !== "TEACHER")
  )
    throw new Error("Unauthorized");

  const lastChapter = await prisma.chapter.findFirst({
    where: { courseId },
    orderBy: { position: "desc" },
  });
  const newPosition = lastChapter ? lastChapter.position + 1 : 0;

  const defaultTitle =
    title && title.trim() !== "" && title !== "Chương mới"
      ? title
      : `Chương ${newPosition + 1}`;

  const chapter = await prisma.chapter.create({
    data: { title: defaultTitle, courseId, position: newPosition, isHidden: false },
  });
  revalidatePath(`/teacher/courses/${courseId}`);
  return { success: true, chapter };
}

export async function updateChapter(
  chapterId: string,
  data: {
    title?: string;
    description?: string;
    isPublished?: boolean;
  },
) {
  const demoBlocked = await demoGuard();
  if (demoBlocked) return demoBlocked;

  const session = await auth();
  if (
    !session ||
    (session.user.role !== "ADMIN" && session.user.role !== "TEACHER")
  )
    throw new Error("Unauthorized");

  const currentChapter = await prisma.chapter.findUnique({
    where: { id: chapterId },
  });

  if (!currentChapter) {
    throw new Error("Chapter not found");
  }

  const updatedData = { ...data };
  if (updatedData.title !== undefined) {
    if (updatedData.title.trim() === "") {
      updatedData.title = `Chương ${currentChapter.position + 1}`;
    }
  }

  // Validation for publishing
  if (updatedData.isPublished) {
    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
      include: { lessons: true },
    });
    const hasPublishedLesson = chapter?.lessons.some((l) => l.isPublished);
    if (!hasPublishedLesson) {
      return {
        success: false,
        error: "Chương cần có ít nhất 1 bài giảng được publish.",
      };
    }
  }

  const chapter = await prisma.chapter.update({
    where: { id: chapterId },
    data: updatedData,
  });
  revalidatePath(`/teacher/courses/${chapter.courseId}`);
  return { success: true };
}

export async function deleteChapter(chapterId: string) {
  const demoBlocked = await demoGuard();
  if (demoBlocked) return demoBlocked;

  try {
    const session = await auth();
    if (
      !session ||
      (session.user.role !== "ADMIN" && session.user.role !== "TEACHER")
    )
      throw new Error("Unauthorized");

    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
      include: { lessons: { include: { attachments: true } } },
    });

    if (chapter) {
      for (const lesson of chapter.lessons) {
        if (lesson.videoUrl) await deleteFileFromR2(lesson.videoUrl);
        for (const att of lesson.attachments) {
          await deleteFileFromR2(att.url);
        }
      }
    }

    await prisma.chapter.delete({ where: { id: chapterId } });
    revalidatePath(`/teacher/courses/${chapter?.courseId}`);
    return { success: true };
  } catch (error) {
    return { success: false, error: "Lỗi khi xóa chương" };
  }
}

/**
 * Reorder Chapters: Update positions based on the new order array.
 * @param list Array of { id: string, position: number }
 */
export async function reorderChapters(
  list: { id: string; position: number }[],
) {
  const demoBlocked = await demoGuard();
  if (demoBlocked) return demoBlocked;

  const session = await auth();
  if (
    !session ||
    (session.user.role !== "ADMIN" && session.user.role !== "TEACHER")
  )
    throw new Error("Unauthorized");

  // Use a transaction to update all positions atomically
  const updates = list.map((item) =>
    prisma.chapter.update({
      where: { id: item.id },
      data: { position: item.position },
    }),
  );
  await prisma.$transaction(updates);
  // Can't easily get courseId here, caller should revalidate
  return { success: true };
}

// =============================================
// LESSON ACTIONS
// =============================================

export async function createLesson(chapterId: string, title: string) {
  const demoBlocked = await demoGuard();
  if (demoBlocked) return demoBlocked;

  const session = await auth();
  if (
    !session ||
    (session.user.role !== "ADMIN" && session.user.role !== "TEACHER")
  )
    throw new Error("Unauthorized");

  const lastLesson = await prisma.lesson.findFirst({
    where: { chapterId },
    orderBy: { position: "desc" },
  });
  const newPosition = lastLesson ? lastLesson.position + 1 : 0;

  const lesson = await prisma.lesson.create({
    data: { title, chapterId, position: newPosition },
  });

  const chapter = await prisma.chapter.findUnique({ where: { id: chapterId } });
  revalidatePath(`/teacher/courses/${chapter?.courseId}`);

  // Return full lesson for UI
  const fullLesson = await prisma.lesson.findUnique({
    where: { id: lesson.id },
    include: { attachments: true },
  });
  return { success: true, lesson: fullLesson };
}

export async function updateLesson(
  lessonId: string,
  data: {
    title?: string;
    description?: string;
    videoUrl?: string;
    isPublished?: boolean;
    isFree?: boolean;
    hasHomework?: boolean;
    homeworkVideoUrl?: string;
    type?: "VIDEO" | "DOCUMENT" | "QUIZ";
  },
) {
  const demoBlocked = await demoGuard();
  if (demoBlocked) return demoBlocked;

  const session = await auth();
  if (
    !session ||
    (session.user.role !== "ADMIN" && session.user.role !== "TEACHER")
  )
    throw new Error("Unauthorized");

  // 1. Kiểm tra điều kiện khi Publish
  if (data.isPublished) {
    const lesson = await prisma.lesson.findUnique({ where: { id: lessonId } });

    // Lưu ý: Phải kiểm tra cả dữ liệu mới đang update (data) và dữ liệu cũ trong DB
    const finalTitle = data.title || lesson?.title;
    const finalType = data.type || lesson?.type;
    const finalVideoUrl = data.videoUrl || lesson?.videoUrl;

    if (!finalTitle) {
      return {
        success: false,
        error: "Bài giảng cần có tiêu đề trước khi duyệt (publish).",
      };
    }

    if (finalType === "VIDEO" && !finalVideoUrl) {
      return {
        success: false,
        error: "Bài giảng cần có video trước khi duyệt (publish).",
      };
    }
  }

  // 2. Cập nhật Lesson
  const before = await prisma.lesson.findUnique({ where: { id: lessonId }, select: { hasHomework: true } });
  const lesson = await prisma.lesson.update({
    where: { id: lessonId },
    data, // Bây giờ 'data' đã hợp lệ vì có 'isFree' trong type định nghĩa ở trên
  });

  // Vừa bật "Yêu cầu nộp bài tập" → web tự đặt hạn theo lịch lớp
  const due = data.hasHomework && !before?.hasHomework ? await setAutoDeadlines(lessonId) : [];

  // 3. Revalidate cache
  const chapter = await prisma.chapter.findUnique({
    where: { id: lesson.chapterId },
    select: { courseId: true }, // Chỉ lấy courseId để tối ưu tốc độ
  });

  if (chapter?.courseId) {
    revalidatePath(`/teacher/courses/${chapter.courseId}`);
  }

  return { success: true, due: deadlineText(due), dueHref: `/teacher/homework/check?class=${due[0]?.classId}&lesson=${lessonId}` };
}

export async function deleteLesson(lessonId: string) {
  const demoBlocked = await demoGuard();
  if (demoBlocked) return demoBlocked;

  try {
    const session = await auth();
    if (
      !session ||
      (session.user.role !== "ADMIN" && session.user.role !== "TEACHER")
    )
      throw new Error("Unauthorized");

    const lesson = await prisma.lesson.findUnique({
      where: { id: lessonId },
      include: { attachments: true, chapter: true },
    });

    if (lesson) {
      // Delete video from R2
      if (lesson.videoUrl) {
        console.log(`[R2 Delete] Deleting video: ${lesson.videoUrl}`);
        await deleteFileFromR2(lesson.videoUrl);
      }
      // Delete all attachments from R2
      for (const att of lesson.attachments) {
        console.log(`[R2 Delete] Deleting attachment: ${att.url}`);
        await deleteFileFromR2(att.url);
      }
    }

    await prisma.lesson.delete({ where: { id: lessonId } });
    revalidatePath(`/teacher/courses/${lesson?.chapter?.courseId}`);
    return { success: true };
  } catch (error) {
    return { success: false, error: "Lỗi khi xóa bài giảng" };
  }
}

/**
 * Reorder Lessons: Update positions based on the new order array.
 * @param list Array of { id: string, position: number }
 */
export async function reorderLessons(list: { id: string; position: number }[]) {
  const demoBlocked = await demoGuard();
  if (demoBlocked) return demoBlocked;

  const session = await auth();
  if (
    !session ||
    (session.user.role !== "ADMIN" && session.user.role !== "TEACHER")
  )
    throw new Error("Unauthorized");

  const updates = list.map((item) =>
    prisma.lesson.update({
      where: { id: item.id },
      data: { position: item.position },
    }),
  );
  await prisma.$transaction(updates);
  return { success: true };
}

// =============================================
// LESSON PROGRESS ACTIONS
// =============================================

export async function updateLessonProgress({
  lessonId,
  isCompleted,
}: {
  lessonId: string;
  isCompleted: boolean;
}) {
  const demoBlocked = await demoGuard();
  if (demoBlocked) return demoBlocked;

  try {
    const session = await auth();
    if (!session?.user?.id) throw new Error("Unauthorized");

    const progress = await prisma.progress.upsert({
      where: {
        userId_lessonId: {
          userId: session.user.id,
          lessonId,
        },
      },
      update: {
        isCompleted,
      },
      create: {
        userId: session.user.id,
        lessonId,
        isCompleted,
      },
    });

    revalidatePath(`/watch/${lessonId}`);
    return { success: true, progress };
  } catch (error) {
    console.error("Progress Update Error:", error);
    return { success: false, error: "Không thể cập nhật tiến độ" };
  }
}

// =============================================
// ATTACHMENT ACTIONS
// =============================================

export async function createAttachment(data: {
  name: string;
  url: string;
  type: string;
  courseId?: string;
  lessonId?: string;
}) {
  const demoBlocked = await demoGuard();
  if (demoBlocked) return demoBlocked;

  const session = await auth();
  if (
    !session ||
    (session.user.role !== "ADMIN" && session.user.role !== "TEACHER")
  )
    throw new Error("Unauthorized");

  const attachment = await prisma.attachment.create({ data });
  // Revalidate based on parent
  if (data.courseId) revalidatePath(`/teacher/courses/${data.courseId}`);
  return { success: true, attachment };
}

export async function deleteAttachment(attachmentId: string) {
  const demoBlocked = await demoGuard();
  if (demoBlocked) return demoBlocked;

  const session = await auth();
  if (
    !session ||
    (session.user.role !== "ADMIN" && session.user.role !== "TEACHER")
  )
    throw new Error("Unauthorized");

  const attachment = await prisma.attachment.findUnique({
    where: { id: attachmentId },
  });
  if (attachment) {
    await deleteFileFromR2(attachment.url);
  }
  await prisma.attachment.delete({ where: { id: attachmentId } });
  if (attachment?.courseId)
    revalidatePath(`/teacher/courses/${attachment.courseId}`);
  return { success: true };
}

// =============================================
// HELPER: Delete file from Cloudflare R2
// =============================================

async function deleteFileFromR2(fileUrl: string) {
  try {
    // 1. Parse URL
    const url = new URL(fileUrl);

    // 2. Lấy pathname và decode để xử lý ký tự đặc biệt (ví dụ: %20 -> khoảng trắng)
    const key = decodeURIComponent(url.pathname.substring(1));

    if (!key) {
      console.warn("[R2 Delete] Could not extract key from URL:", fileUrl);
      return;
    }

    console.log(`[R2 Delete] Deleting key: ${key}`);

    await s3Client.send(
      new DeleteObjectCommand({
        Bucket: process.env.R2_BUCKET_NAME,
        Key: key,
      }),
    );

    console.log(`[R2 Delete] Successfully deleted: ${key}`);
  } catch (error) {
    console.error("[R2 Delete] Error deleting file:", error);
    // Vẫn để code chạy tiếp (không throw error) để Prisma có thể xóa record trong DB
  }
}
