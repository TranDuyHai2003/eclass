"use client";

import { useState } from "react";
import Link from "next/link";
import { Draggable } from "@hello-pangea/dnd";
import { GripVertical, Pencil, Trash2, Film, FileText, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { ConfirmModal } from "@/components/modals/ConfirmModal";

interface LessonItemProps {
  lesson: any; // Bạn có thể thay bằng Type chính xác nếu có (VD: Lesson & { attachments: Attachment[] })
  index: number;
  onEdit: (lesson: any) => void;
  onDelete: (id: string) => void;
  isFlat?: boolean;
}

export function LessonItem({
  lesson,
  index,
  onEdit,
  onDelete,
  isFlat,
}: LessonItemProps) {
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDelete = async () => {
    setIsDeleting(true);
    await onDelete(lesson.id);
    setIsDeleting(false);
  };

  return (
    <Draggable draggableId={lesson.id} index={index}>
      {(provided, snapshot) => (
        <div
          ref={provided.innerRef}
          {...provided.draggableProps}
          className={cn(
            "flex items-center gap-x-2 bg-white border border-gray-200 text-gray-700 rounded-md mb-2 text-sm hover:bg-gray-50 transition-colors group",
            snapshot.isDragging && "shadow-lg bg-blue-50 border-blue-200",
            isFlat && "bg-gray-50 border-dashed", // Style tùy chọn nếu là flat view
          )}
        >
          {/* Drag Handle */}
          <div
            {...provided.dragHandleProps}
            className="px-2 py-3 border-r border-gray-100 cursor-grab active:cursor-grabbing hover:bg-gray-100 rounded-l-md"
          >
            <GripVertical className="h-4 w-4 text-gray-400" />
          </div>

          {/* Main Content Area - Click vào đây sẽ mở Edit Modal */}
          <div
            className="flex flex-wrap items-center gap-x-2 gap-y-1.5 sm:flex-nowrap py-3 px-2 flex-1 min-w-0 cursor-pointer"
            onClick={() => onEdit(lesson)}
          >
            {/* Icon based on content */}
            {lesson.videoUrl ? (
              <Film className="h-4 w-4 shrink-0 text-blue-500" />
            ) : (
              <FileText className="h-4 w-4 shrink-0 text-gray-400" />
            )}

            <span className="font-medium min-w-0 flex-1 basis-[calc(100%-2rem)] line-clamp-2 sm:basis-auto break-words hover:text-blue-600 transition-colors">
              {lesson.title}
            </span>

            <div className="ml-auto flex shrink-0 items-center gap-x-1 sm:gap-x-2">
              {/* Mục lục video cho Trợ lý AI: bấm mở trang duyệt / sửa (PLAN ai-tim-bai mục 6.5) */}
              {(lesson._count?.videoSegments > 0 || lesson.videoUrl || lesson.homeworkVideoUrl) && (
                <Link
                  href={`/teacher/lessons/${lesson.id}/video-index`}
                  onClick={(e) => e.stopPropagation()}
                  className={cn(
                    "hidden sm:inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold hover:underline",
                    lesson._count?.videoSegments > 0 ? "bg-indigo-50 text-indigo-700" : "bg-slate-50 text-slate-400 hover:text-indigo-700",
                  )}
                  title="Mục lục video cho Trợ lý AI — bấm để xem / sửa"
                  data-testid="lesson-ai-segments"
                >
                  <Sparkles className="h-3 w-3" />
                  {lesson._count?.videoSegments > 0 ? `${lesson._count.videoSegments} đoạn AI` : "Mục lục"}
                </Link>
              )}
              {lesson.isFree && (
                <Badge variant="secondary" className="text-xs">
                  Học thử
                </Badge>
              )}
              <Badge
                className={cn(
                  "text-xs",
                  lesson.isPublished
                    ? "bg-green-100 text-green-700"
                    : "bg-gray-100 text-gray-500",
                )}
              >
                {lesson.isPublished ? "Đã duyệt" : "Nháp"}
              </Badge>

              {/* --- ACTION GROUP (Sửa & Xóa) --- */}
              {/* Chặn sự kiện nổi bọt (Bubbling) ngay tại container này */}
              <div
                className="flex items-center gap-1 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity px-1 sm:px-2"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Edit Button */}
                <button
                  onClick={() => onEdit(lesson)}
                  className="p-1 hover:bg-blue-100 text-blue-600 rounded"
                >
                  <Pencil className="h-4 w-4" />
                </button>

                {/* Delete Button */}
                <ConfirmModal
                  onConfirm={handleDelete}
                  title="Xóa bài học?"
                  description="Bạn có chắc muốn xóa bài học này không? Hành động này không thể hoàn tác."
                  disabled={isDeleting}
                >
                  <button
                    className="p-1 hover:bg-blue-100 text-blue-600 rounded"
                    disabled={isDeleting}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </ConfirmModal>
              </div>
              {/* --- END ACTION GROUP --- */}
            </div>
          </div>
        </div>
      )}
    </Draggable>
  );
}
