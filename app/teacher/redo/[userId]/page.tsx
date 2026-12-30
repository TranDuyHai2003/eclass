import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { auth } from "@/auth";
import { ErrorBookView } from "@/components/redo/ErrorBookView";
import { getErrorBook } from "@/lib/redo/book";
import { redoStudent } from "@/lib/redo/report";

export const dynamic = "force-dynamic";

/** Thầy xem sổ lỗi của một em (chỉ đọc) */
export default async function TeacherErrorBookPage({ params }: { params: Promise<{ userId: string }> }) {
  const session = await auth();
  if (!session || (session.user.role !== "ADMIN" && session.user.role !== "TEACHER")) redirect("/login");
  const student = await redoStudent((await params).userId);
  if (!student) notFound();
  const book = await getErrorBook(student.id);
  // Tài khoản demo không đọc được lời các em tự ghi
  if (session.user.isDemo) for (const i of book.items) i.note = null;
  return (
    <div className="space-y-5">
      <header className="flex items-center gap-3">
        <Link href="/teacher/redo" aria-label="Quay lại" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border-2 border-slate-200 bg-white text-slate-700 hover:border-blue-300"><ArrowLeft className="h-5 w-5" /></Link>
        <div className="min-w-0">
          <h1 className="text-xl font-black text-slate-900">Sổ lỗi: {student.name ?? "Chưa có tên"}</h1>
          <p className="text-sm font-semibold text-slate-500">{student.studyClass?.name ?? "Chưa xếp lớp"}</p>
        </div>
      </header>
      <ErrorBookView book={book} readOnly />
    </div>
  );
}
