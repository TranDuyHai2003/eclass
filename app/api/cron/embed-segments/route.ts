import { NextResponse } from "next/server";
import { embedPending } from "@/lib/ai/embed-queue";

export const dynamic = "force-dynamic";

/**
 * GET /api/cron/embed-segments?key=CRON_SECRET — tính embedding cho đoạn video chưa có (dự phòng khi lúc nhận đoạn
 * chưa có khoá Gemini / gọi lỗi) và tính lại đoạn có embedding của model khác model đang dùng (đổi model embedding).
 * Heroku Scheduler / cron-job.org gọi mỗi 10 phút. Không đặt CRON_SECRET → tắt.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const key = new URL(req.url).searchParams.get("key");
  if (!secret || key !== secret) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const r = await embedPending(200, { refresh: true });
  return NextResponse.json({ ok: true, ...r, at: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
}
