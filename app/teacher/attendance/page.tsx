import { getAllSchedules, getAttendanceClasses, getClassMonth, getDaySaved, getOfflineStudents, getRoster, getSchedule } from "@/lib/attendance/queries";
import { upcomingTopics } from "@/lib/attendance/topics";
import { plansForClass } from "@/lib/attendance/plan";
import { isValidDay, isValidMonth, vnDay } from "@/shared/vn-date";
import { AttendanceManager } from "@/components/teacher/attendance/AttendanceManager";
import { listLeavesForTeacher } from "@/lib/parent-app/leaves";
import { listOverridesForTeacher } from "@/lib/parent-app/overrides";
import { pickupReplies, pickupToday } from "@/lib/parent-app/pickup";

/**
 * Điểm danh & lịch học của lớp (09/12/2026, docs/ai-reviews/parent-app/PLAN.md mục 8.4).
 * Quyền thầy / admin kiểm ở app/teacher/layout.tsx. Mọi tham số lấy từ URL để tải lại / chia sẻ đúng trạng thái.
 */
export default async function AttendancePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const classes = await getAttendanceClasses();
  const today = vnDay();
  const classId = classes.find((c) => c.id === sp.class)?.id ?? classes[0]?.id ?? null;
  const day = isValidDay(sp.day) && sp.day <= today ? sp.day : today;
  const month = isValidMonth(sp.month) && sp.month <= today.slice(0, 7) ? sp.month : day.slice(0, 7);
  const tab = sp.tab === "schedule" ? "schedule" : sp.tab === "leaves" ? "leaves" : "attendance";
  const [roster, monthDays, schedule, todaySaved, overrides] = classId
    ? await Promise.all([getRoster(classId, day), getClassMonth(classId, month), getSchedule(classId), getDaySaved(classId, today), listOverridesForTeacher(classId)])
    : [null, [], [], null, []];
  const [leaves, plans, allSchedules, students, topics] = await Promise.all([
    listLeavesForTeacher(),
    classId && tab === "schedule" ? plansForClass(classId) : Promise.resolve([]),
    tab === "schedule" ? getAllSchedules() : Promise.resolve([]),
    tab !== "leaves" ? getOfflineStudents() : Promise.resolve([]),
    classId && tab === "schedule" ? upcomingTopics(classId) : Promise.resolve({}),
  ]);
  const notice = await pickupToday(classId);
  const pickup = { notice, replies: notice ? await pickupReplies(notice.id) : [] };
  return (
    <AttendanceManager classes={classes} classId={classId} day={day} month={month} today={today} tab={tab} roster={roster} monthDays={monthDays} schedule={schedule} todaySaved={todaySaved} overrides={overrides} leaves={leaves} pickup={pickup} plans={plans} allSchedules={allSchedules} students={students} topics={topics} />
  );
}
