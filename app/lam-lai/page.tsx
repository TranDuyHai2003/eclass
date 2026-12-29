import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { RedoSession } from "@/components/redo/RedoSession";
import { isRedoEnabled } from "@/lib/redo/config";
import { getRedoDeck } from "@/lib/redo/service";

export const metadata: Metadata = { title: "Làm lại câu sai" };
export const dynamic = "force-dynamic";

/** Học sinh làm lại các câu đã sai (docs/ai-reviews/lam-lai-cau-sai/PLAN.md) */
export default async function RedoPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  if (session.user.role === "ADMIN" || session.user.role === "TEACHER") redirect("/teacher/redo");
  if (!isRedoEnabled()) redirect("/");
  if (!(session.user as { isApproved?: boolean }).isApproved) redirect("/profile");
  const deck = await getRedoDeck(session.user.id);
  return <RedoSession deck={deck} />;
}
