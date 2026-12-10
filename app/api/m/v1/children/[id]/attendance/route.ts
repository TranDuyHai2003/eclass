import { handle } from "@/lib/parent-api/route";
import { requireChild } from "@/lib/parent-api/children";
import { childAttendanceMonth, childSchedule, countStatuses } from "@/lib/parent-api/attendance";
import { ParentError } from "@/lib/parent/errors";
import { addMonths, daysOfMonth, isValidMonth, vnDay, vnMonth } from "@/shared/vn-date";
import { listLeavesForChild } from "@/lib/parent-app/leaves";

export const dynamic = "force-dynamic";

/** GET /children/{id}/attendance?month=YYYY-MM (mặc định tháng này, tối đa tháng sau) */
export function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(req, {}, async (c) => {
    const child = await requireChild(c.session.parentId, (await params).id);
    const q = c.query("month");
    const month = q || vnMonth(c.now); // thiếu hoặc rỗng → tháng này
    // Đợt 2: cho xem trước 1 tháng (lịch nghỉ / học bù / đơn xin nghỉ), điểm danh tháng tới luôn rỗng
    if (!isValidMonth(month) || month > addMonths(vnMonth(c.now), 1)) throw new ParentError("VALIDATION", "Tháng không hợp lệ.");
    const days = await childAttendanceMonth(child.id, month);
    const { counts, rate } = countStatuses(days);
    const monthDays = daysOfMonth(month);
    const leaves = (await listLeavesForChild(child.id, monthDays[0])).filter((l) => l.day <= monthDays[monthDays.length - 1]);
    return { month, days, counts, rate, schedule: await childSchedule(child.classId, c.now, c.config.scheduleNotice), today: vnDay(c.now), leaves };
  });
}
