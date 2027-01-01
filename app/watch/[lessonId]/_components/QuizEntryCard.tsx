"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ClipboardList,
  Clock,
  AlertTriangle,
  ChevronRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Reminder } from "@/lib/redo/reminder";
import { shortDay } from "@/components/redo/day-label";

interface QuizEntryCardProps {
  lessonId: string;
  lesson: { title: string };
  duration: number; // minutes
  test: { id: string } | null;
  currentAttempt?: any;
  /** Một lỗi của chính em trong sổ lỗi, nhắc trước khi vào làm */
  reminder?: Reminder | null;
}

export default function QuizEntryCard({
  lessonId,
  lesson,
  duration,
  test,
  currentAttempt,
  reminder,
}: QuizEntryCardProps) {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);

  const isCompleted = !!currentAttempt?.completedAt;

  if (!test) {
    return (
      <div className="flex flex-col items-center justify-center py-20 px-4 text-center">
        <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mb-4">
          <AlertTriangle className="w-8 h-8 text-slate-400" />
        </div>
        <h2 className="text-xl font-extrabold text-slate-900 mb-2">
          Bài kiểm tra chưa sẵn sàng
        </h2>
        <p className="text-slate-500 max-w-xs">
          Giảng viên hiện chưa thiết lập nội dung câu hỏi cho bài kiểm tra này.
        </p>
      </div>
    );
  }

  const handleStart = () => {
    setIsLoading(true);
    if (isCompleted) {
      router.push(`/watch/${lessonId}/results/${currentAttempt.id}`);
    } else {
      router.push(`/watch/${lessonId}/quiz`);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center py-2 px-4">
      <div className="max-w-lg w-full bg-white rounded-3xl p-5 text-center space-y-5 sm:p-8">
        {/* Icon */}
        <div className="w-16 h-16 bg-blue-50 rounded-2xl flex items-center justify-center mx-auto">
          <ClipboardList className="w-8 h-8 text-blue-600" />
        </div>

        {/* Title */}
        <div>
          <p className="text-sm font-bold text-blue-700 mb-1">
            Bài kiểm tra
          </p>
          <h2 className="text-2xl font-extrabold text-slate-900">{lesson.title}</h2>
        </div>

        {!isCompleted && reminder && (
          <div className="rounded-2xl border-2 border-blue-200 bg-blue-50 p-4 text-left" data-testid="redo-reminder">
            <p className="text-sm font-semibold text-slate-600">{reminder.note ? `Hôm ${shortDay(reminder.lastAt)} em tự ghi` : reminder.count > 1 ? `${reminder.count} lần trước em bị lỗi này` : `Hôm ${shortDay(reminder.lastAt)} em bị lỗi này`}</p>
            <p className="text-base font-extrabold text-slate-900 [overflow-wrap:anywhere]">{reminder.note ?? reminder.label}</p>
            {reminder.fix && <p className="mt-1 text-sm font-semibold text-slate-700">Bài này: {reminder.fix}</p>}
          </div>
        )}

        {/* Warning */}
        <div className="flex items-start gap-3 bg-amber-50 border border-amber-200 rounded-2xl p-4 text-left">
          <AlertTriangle className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
          <div className="text-sm text-amber-800">
            <p className="font-bold mb-1">Lưu ý trước khi làm bài</p>
            <ul className="space-y-1 list-disc pl-4 text-amber-800">
              <li>Bài làm được lưu tự động, không mất khi tải lại trang.</li>
              <li>Em làm bài không giới hạn thời gian, nộp lúc nào cũng được.</li>
            </ul>
          </div>
        </div>

        {/* CTA */}
        <Button
          onClick={handleStart}
          disabled={isLoading}
          className={cn(
            "w-full h-13 text-base font-extrabold gap-2",
            isCompleted 
              ? "bg-emerald-600 hover:bg-emerald-700" 
              : "bg-blue-600 hover:bg-blue-700"
          )}
        >
          {isLoading ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : isCompleted ? (
            <>
              Xem kết quả
              <ChevronRight className="w-5 h-5" />
            </>
          ) : (
            <>
              Bắt đầu làm bài
              <ChevronRight className="w-5 h-5" />
            </>
          )}
        </Button>
      </div>
    </div>
  );
}

