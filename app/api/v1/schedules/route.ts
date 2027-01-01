import { handleApi } from "@/lib/lesson-api-route";
import { listSchedules } from "@/lib/schedule-api";

export const dynamic = "force-dynamic";

/** Các lớp + lịch học tuần */
export function GET(req: Request) {
  return handleApi(req, async (ctx) => ({ classes: await listSchedules(ctx) }));
}
