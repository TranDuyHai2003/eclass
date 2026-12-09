import { handle } from "@/lib/parent-api/route";
import { requireChild } from "@/lib/parent-api/children";
import { childAttendanceMonth, childSchedule, countStatuses } from "@/lib/parent-api/attendance";
import { ParentError } from "@/lib/parent/errors";
import { isValidMonth, vnDay, vnMonth } from "@/shared/vn-date";

export const dynamic = "force-dynamic";

/** GET /children/{id}/attendance?month=YYYY-MM (mặc định tháng này, không cho tháng tương lai) */
export function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(req, {}, async (c) => {
    const child = await requireChild(c.session.parentId, (await params).id);
    const q = c.query("month");
    const month = q || vnMonth(c.now); // thiếu hoặc rỗng → tháng này
    if (!isValidMonth(month) || month > vnMonth(c.now)) throw new ParentError("VALIDATION", "Tháng không hợp lệ.");
    const days = await childAttendanceMonth(child.id, month);
    const { counts, rate } = countStatuses(days);
    return { month, days, counts, rate, schedule: await childSchedule(child.classId, c.now, c.config.scheduleNotice), today: vnDay(c.now) };
  });
}
