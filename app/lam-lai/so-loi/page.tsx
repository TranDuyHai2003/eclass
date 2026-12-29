import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, NotebookPen } from "lucide-react";
import { auth } from "@/auth";
import { ErrorBookView } from "@/components/redo/ErrorBookView";
import { REDO_PATH, isRedoEnabled } from "@/lib/redo/config";
import { getErrorBook } from "@/lib/redo/book";
import { countRedoDue } from "@/lib/redo/service";

export const metadata: Metadata = { title: "Sổ lỗi của em" };
export const dynamic = "force-dynamic";

/** Sổ lỗi riêng của từng em (docs/ai-reviews/lam-lai-cau-sai/PLAN.md) */
export default async function ErrorBookPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  if (session.user.role === "ADMIN" || session.user.role === "TEACHER") redirect("/teacher/redo");
  if (!isRedoEnabled()) redirect("/");
  if (!(session.user as { isApproved?: boolean }).isApproved) redirect("/profile");
  const [book, due] = await Promise.all([getErrorBook(session.user.id), countRedoDue(session.user.id)]);
  return (
    <div className="page-shell min-h-screen bg-[#EBF3FF] px-3 py-5 sm:px-6">
      <div className="mx-auto max-w-4xl">
        <header className="mb-4 flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-400 text-amber-950"><NotebookPen className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-black text-slate-900">Sổ lỗi của em</h1>
            <p className="text-sm font-semibold text-slate-500">Chỉ em và thầy xem được.</p>
          </div>
          {due > 0 && <Link href={REDO_PATH} prefetch={false} className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-blue-600 px-3 text-sm font-extrabold text-white hover:bg-blue-700">Thử lại 1 câu <ArrowRight className="h-4 w-4" /></Link>}
        </header>
        <ErrorBookView book={book} />
      </div>
    </div>
  );
}
