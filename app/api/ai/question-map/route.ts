import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { questionMapStatus } from "@/lib/ai/lookup";

export const dynamic = "force-dynamic";

/** GET ?testId=[&taking=1] → { enabled, mapped: [questionId…] } — nút "Xem thầy giảng" / "Hỏi AI" cạnh từng câu (PLAN mục 6.2) */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  const sp = new URL(req.url).searchParams;
  const testId = sp.get("testId")?.trim();
  if (!testId) return NextResponse.json({ error: "Thiếu testId." }, { status: 400 });
  return NextResponse.json(await questionMapStatus(session.user.id, testId, { taking: sp.get("taking") === "1" }), { headers: { "Cache-Control": "no-store" } });
}
