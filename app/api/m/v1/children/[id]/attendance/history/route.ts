import { handle } from "@/lib/parent-api/route";
import { requireChild } from "@/lib/parent-api/children";
import { childAttendanceHistory } from "@/lib/parent-api/attendance";

export const dynamic = "force-dynamic";

/** GET /children/{id}/attendance/history — 6 tháng gần nhất cho biểu đồ */
export function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(req, {}, async (c) => {
    const child = await requireChild(c.session.parentId, (await params).id);
    return { months: await childAttendanceHistory(child.id, c.now) };
  });
}
