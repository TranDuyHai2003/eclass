import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { PhaoDaiError, nextQuestion } from "@/lib/phao-dai/service";

export const dynamic = "force-dynamic";

/**
 * GET ?topics=a,b → { token, topic, topicName, stem, options } (không có đáp án).
 * GET vì không ghi gì vào DB (tài khoản demo cũng chơi được — middleware chặn demo gửi POST tới /api).
 */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  try {
    const topics = (new URL(req.url).searchParams.get("topics") ?? "").split(",").filter(Boolean).slice(0, 50);
    return NextResponse.json(nextQuestion(session.user.id, topics), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof PhaoDaiError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[phao-dai question]", e);
    return NextResponse.json({ error: "Lỗi máy chủ." }, { status: 500 });
  }
}
