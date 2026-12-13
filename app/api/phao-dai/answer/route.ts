import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { PhaoDaiError, checkAnswer } from "@/lib/phao-dai/service";

export const dynamic = "force-dynamic";

/** GET ?token=…&choice=0..3 (-1 = hết giờ) → { correct, correctIndex, explain }. GET: không ghi DB (xem question/route.ts) */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  try {
    const sp = new URL(req.url).searchParams;
    const choice = Number(sp.get("choice") ?? "-1");
    return NextResponse.json(checkAnswer(session.user.id, sp.get("token"), Number.isInteger(choice) ? choice : -1), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof PhaoDaiError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[phao-dai answer]", e);
    return NextResponse.json({ error: "Lỗi máy chủ." }, { status: 500 });
  }
}
