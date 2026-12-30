import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { StudentNotebook } from "@/components/redo/StudentNotebook";
import { isRedoEnabled } from "@/lib/redo/config";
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
  return <StudentNotebook book={book} due={due} />;
}
