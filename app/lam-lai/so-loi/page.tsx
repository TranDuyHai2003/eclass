import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { StudentNotebook } from "@/components/redo/StudentNotebook";
import { isRedoEnabled, redoClassOpen } from "@/lib/redo/config";
import { getErrorBook } from "@/lib/redo/book";
import { coverInfo } from "@/lib/redo/saved";

export const metadata: Metadata = { title: "Sổ lỗi của em" };
export const dynamic = "force-dynamic";

/** Sổ lỗi riêng của học sinh (docs/ai-reviews/lam-lai-cau-sai/PLAN.md mục 6) */
export default async function ErrorBookPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  if (session.user.role === "ADMIN" || session.user.role === "TEACHER") redirect("/teacher/redo");
  if (!isRedoEnabled()) redirect("/");
  if (!(session.user as { isApproved?: boolean }).isApproved) redirect("/profile");
  const [book, cover] = await Promise.all([getErrorBook(session.user.id), coverInfo(session.user.id)]);
  if (!redoClassOpen(cover.className)) redirect("/");
  return <StudentNotebook book={book} cover={cover} />;
}
