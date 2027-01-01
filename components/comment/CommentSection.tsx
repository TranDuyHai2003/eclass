"use client";

import { useEffect, useState } from "react";
import { getComments } from "@/actions/comment";
import { CommentForm } from "./CommentForm";
import { CommentItem } from "./CommentItem";
import { BlockedUsers } from "./BlockedUsers";
import { Loader2, MessageSquareDashed } from "lucide-react";
import { useSession } from "next-auth/react";

interface CommentSectionProps {
  lessonId: string;
}

export function CommentSection({ lessonId }: CommentSectionProps) {
  const { data: session } = useSession();
  const [comments, setComments] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [blockedVersion, setBlockedVersion] = useState(0);

  const fetchComments = async () => {
    const res = await getComments(lessonId);
    setBlockedVersion((v) => v + 1);
    if (res.success) {
      setComments(res.comments);
    }
    setIsLoading(false);
  };

  useEffect(() => {
    fetchComments();
  }, [lessonId]);

  const currentUserId = session?.user?.id;
  const isTeacherOrAdmin =
    session?.user?.role === "ADMIN" || session?.user?.role === "TEACHER";

  return (
    <div className="flex flex-col h-full w-full relative">
      {/* Khung nhập bình luận chính (Được làm nổi bật) */}
      <div className="shrink-0 pb-4">
        <CommentForm
          lessonId={lessonId}
          onSuccess={fetchComments}
          placeholder="Em muốn hỏi gì về bài này?"
        />
      </div>

      {/* Danh sách bình luận */}
      <div className="flex-1 overflow-y-auto custom-scrollbar space-y-5 pt-1">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center h-40 space-y-3">
            <Loader2 className="h-6 w-6 animate-spin text-blue-500" />
            <p className="text-sm text-slate-500">Đang tải bình luận...</p>
          </div>
        ) : comments.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl bg-[#F8F6FF] px-4 py-8 text-center">
            <div className="w-12 h-12 bg-white rounded-2xl flex items-center justify-center mb-3">
              <MessageSquareDashed className="w-6 h-6 text-blue-600" />
            </div>
            <p className="text-sm font-bold text-[#17234B]">
              Chưa có câu hỏi nào
            </p>
            <p className="text-sm text-[#4C587E] mt-0.5">
              Em chưa hiểu chỗ nào thì hỏi ngay ở đây.
            </p>
          </div>
        ) : (
          comments.map((comment) => (
            <CommentItem
              key={comment.id}
              comment={comment}
              currentUserId={currentUserId}
              isTeacherOrAdmin={isTeacherOrAdmin}
              onReplySuccess={fetchComments}
              lessonId={lessonId}
            />
          ))
        )}
      </div>
      {!isTeacherOrAdmin && <BlockedUsers version={blockedVersion} onChange={fetchComments} />}
    </div>
  );
}
