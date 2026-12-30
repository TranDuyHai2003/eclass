import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Eye } from "lucide-react";
import { auth } from "@/auth";
import { ErrorBookView } from "@/components/redo/ErrorBookView";
import { StudentNotebook } from "@/components/redo/StudentNotebook";
import { getErrorBook } from "@/lib/redo/book";
import { PREVIEW } from "@/lib/redo/preview";
import { coverInfo } from "@/lib/redo/saved";
import { redoStudent } from "@/lib/redo/report";

export const dynamic = "force-dynamic";

/** Thầy xem sổ lỗi của một em (chỉ đọc) */
export default async function TeacherErrorBookPage({ params, searchParams }: { params: Promise<{ userId: string }>; searchParams: Promise<{ xem?: string }> }) {
  const session = await auth();
  if (!session || (session.user.role !== "ADMIN" && session.user.role !== "TEACHER")) redirect("/login");
  const student = await redoStudent((await params).userId);
  if (!student) notFound();
  const book = await getErrorBook(student.id);
  // Tài khoản demo không đọc được lời các em tự ghi
  if (session.user.isDemo) for (const i of [...book.items, ...book.saved]) i.note = null;
  if ((await searchParams).xem === "hoc-sinh") {
    const mark = (i: (typeof book.items)[number]) => ({ ...i, itemId: PREVIEW + i.itemId });
    const cover = await coverInfo(student.id);
    return <StudentNotebook preview book={{ ...book, items: book.items.map(mark), saved: book.saved.map(mark) }} cover={session.user.isDemo ? { ...cover, goal: null } : cover} />;
  }
  return (
    <div className="space-y-5">
      <header className="flex items-center gap-3">
        <Link href="/teacher/redo" aria-label="Quay lại" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border-2 border-slate-200 bg-white text-slate-700 hover:border-blue-300"><ArrowLeft className="h-5 w-5" /></Link>
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-black text-slate-900">Sổ lỗi: {student.name ?? "Chưa có tên"}</h1>
          <p className="text-sm font-semibold text-slate-500">{student.studyClass?.name ?? "Chưa xếp lớp"}</p>
        </div>
        <Link href="?xem=hoc-sinh" prefetch={false} data-testid="as-student" className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl border-2 border-slate-200 bg-white px-3 text-sm font-bold text-slate-700 hover:border-blue-300"><Eye className="h-4 w-4" /> Xem như học sinh</Link>
      </header>
      <ErrorBookView book={book} readOnly />
    </div>
  );
}
