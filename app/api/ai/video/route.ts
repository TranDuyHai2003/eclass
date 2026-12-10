import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { lessonVideoFor } from "@/lib/ai/lookup";

export const dynamic = "force-dynamic";

/** GET ?lessonId=&source=lecture|homework → { url, lessonTitle } cho Mini-Player (chỉ bài thuộc khoá được xem) */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  const sp = new URL(req.url).searchParams;
  const lessonId = sp.get("lessonId")?.trim();
  if (!lessonId) return NextResponse.json({ error: "Thiếu lessonId." }, { status: 400 });
  const source = sp.get("source") === "homework" ? "HOMEWORK" : "LECTURE";
  const v = await lessonVideoFor(session.user.id, lessonId, source);
  if (!v) return NextResponse.json({ error: "Không có video hoặc bạn không được xem bài này." }, { status: 404 });
  return NextResponse.json(v, { headers: { "Cache-Control": "no-store" } });
}
