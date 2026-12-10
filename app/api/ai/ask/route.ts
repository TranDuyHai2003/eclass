import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { ask, AskError, askStatus, ASK_STATUS } from "@/lib/ai/ask";

export const dynamic = "force-dynamic";

/** GET: trạng thái Trợ lý AI của người đang đăng nhập (bật chưa, còn mấy lượt, lịch sử) */
export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  return NextResponse.json(await askStatus(session.user.id), { headers: { "Cache-Control": "no-store" } });
}

/** POST { source, questionId?, text?, imageUrl?, wantGuide? } → gợi ý + thẻ video (không có link video) */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
    if (!body || typeof body !== "object") throw new Error();
  } catch {
    return NextResponse.json({ error: "Dữ liệu gửi lên không hợp lệ." }, { status: 400 });
  }
  // Heroku router nối IP thật vào cuối x-forwarded-for
  const ip = (req.headers.get("x-forwarded-for") || "").split(",").pop()!.trim() || "local";
  try {
    const r = await ask({
      userId: session.user.id,
      source: body.source === "button" ? "button" : "chat",
      questionId: typeof body.questionId === "string" ? body.questionId : null,
      text: typeof body.text === "string" ? body.text : null,
      imageUrl: typeof body.imageUrl === "string" ? body.imageUrl : null,
      wantGuide: body.wantGuide === true,
      ip,
    });
    return NextResponse.json(r, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof AskError) return NextResponse.json({ error: e.message, code: e.code }, { status: ASK_STATUS[e.code] });
    console.error("[api/ai/ask]", e);
    return NextResponse.json({ error: "Lỗi máy chủ, thử lại sau." }, { status: 500 });
  }
}
