import { Course, Chapter, Lesson, Attachment, StudyClass } from "@prisma/client";

export type CourseWithRelations = Course & {
  examDate?: Date | null;
  chapters: (Chapter & {
    lessons: (Lesson & {
      attachments: Attachment[];
      /** Số đoạn video đã đánh dấu cho Trợ lý AI (tdk.py gửi lên) */
      _count?: { videoSegments: number };
    })[];
  })[];
  attachments: Attachment[];
  classes: StudyClass[];
};
