import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { recordClick } from "@/lib/ai/ask";

export const dynamic = "force-dynamic";

/** POST { segmentId } — học sinh bấm thẻ video của một lượt hỏi (thống kê cho thầy) */
export async function POST(req: Request, { params }: { params: Promise<{ logId: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  const { logId } = await params;
  const body = (await req.json().catch(() => ({}))) as { segmentId?: unknown };
  if (typeof body.segmentId !== "string") return NextResponse.json({ error: "Thiếu segmentId." }, { status: 400 });
  const ok = await recordClick(session.user.id, logId, body.segmentId);
  return NextResponse.json({ ok });
}
