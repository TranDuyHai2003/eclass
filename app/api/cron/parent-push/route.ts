import { NextResponse } from "next/server";
import { sweepPush } from "@/lib/parent-app/push";
import { runDailyReminders } from "@/lib/parent-app/reminders";

export const dynamic = "force-dynamic";

/**
 * GET /api/cron/parent-push?key=CRON_SECRET — gửi hàng đợi push + nhắc hằng ngày (dự phòng khi app ít mở;
 * Heroku Scheduler / cron-job.org gọi mỗi 10 phút). Không đặt CRON_SECRET → tắt.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const key = new URL(req.url).searchParams.get("key");
  if (!secret || key !== secret) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const now = new Date();
  const daily = await runDailyReminders(now);
  const push = await sweepPush(now);
  return NextResponse.json({ ok: true, daily, push, at: now.toISOString() }, { headers: { "Cache-Control": "no-store" } });
}
