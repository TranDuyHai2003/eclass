import { MESSAGE_MAX, listMessages, listThreadsForTeacher, markReadByTeacher } from "@/lib/parent-app/messages";
import { MessagesManager } from "@/components/teacher/messages/MessagesManager";

/**
 * Hộp thư phụ huynh (PLAN-dot2-3 mục 3.8): luồng đang mở lấy từ ?thread=; mở luồng là đánh dấu thầy đã đọc để tắt số đỏ.
 * Quyền thầy / admin kiểm ở app/teacher/layout.tsx.
 */
export default async function TeacherMessagesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const threads = await listThreadsForTeacher();
  const threadId = threads.find((t) => t.id === sp.thread)?.id ?? null;
  let initial: Awaited<ReturnType<typeof listMessages>> | null = null;
  if (threadId) {
    await markReadByTeacher(threadId);
    initial = await listMessages(threadId, undefined);
  }
  const rows = threads.map((t) => (t.id === threadId ? { ...t, unread: 0 } : t));
  return <MessagesManager threads={rows} threadId={threadId} initial={initial} messageMax={MESSAGE_MAX} />;
}
