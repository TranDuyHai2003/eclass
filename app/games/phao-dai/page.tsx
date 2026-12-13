import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { TOPICS } from "@/lib/phao-dai/questions";
import { PhaoDaiClient } from "@/components/phao-dai/PhaoDaiClient";

export const viewport = { viewportFit: "cover" as const };
export const dynamic = "force-dynamic";
export const metadata = { title: "Pháo Đài Pha Lê" };

/** Game thủ thành trả lời câu hỏi Toán. PLAN: docs/ai-reviews/phao-dai/PLAN.md */
export default async function Page() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  // chỉ gửi danh sách chủ đề (không gửi bộ sinh câu hỏi xuống máy học sinh)
  return <PhaoDaiClient topics={TOPICS} />;
}
