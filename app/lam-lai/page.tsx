import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { RedoSession } from "@/components/redo/RedoSession";
import { isRedoEnabled } from "@/lib/redo/config";
import { getRedoDeck } from "@/lib/redo/service";

export const metadata: Metadata = { title: "Làm lại câu sai" };
export const dynamic = "force-dynamic";

/** Học sinh làm lại các câu đã sai (docs/ai-reviews/lam-lai-cau-sai/PLAN.md) */
export default async function RedoPage({ searchParams }: { searchParams: Promise<{ them?: string; cau?: string }> }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  if (session.user.role === "ADMIN" || session.user.role === "TEACHER") redirect("/teacher/redo");
  if (!isRedoEnabled()) redirect("/");
  if (!(session.user as { isApproved?: boolean }).isApproved) redirect("/profile");
  const { them, cau } = await searchParams;
  const extra = them === "1";
  const deck = await getRedoDeck(session.user.id, new Date(), extra);
  return <RedoSession key={`${extra} ${cau ?? ""}`} deck={deck} first={cau} />;
}
