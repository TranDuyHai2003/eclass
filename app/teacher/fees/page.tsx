import { getAttendanceClasses } from "@/lib/attendance/queries";
import { FEE_NOTE_MAX, listClassFees } from "@/lib/parent-app/fees";
import { isValidMonth, vnMonth } from "@/shared/vn-date";
import { FeesManager } from "@/components/teacher/fees/FeesManager";

/** Học phí theo tháng (PLAN-dot2-3 mục 3.7): chọn lớp + tháng từ URL, ghi phí hàng loạt, đánh dấu đã đóng. Quyền thầy / admin kiểm ở app/teacher/layout.tsx. */
export default async function TeacherFeesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const classes = await getAttendanceClasses();
  const classId = classes.find((c) => c.id === sp.class)?.id ?? classes[0]?.id ?? null;
  const month = isValidMonth(sp.month) ? sp.month : vnMonth();
  const rows = classId ? await listClassFees(classId, month) : [];
  return <FeesManager classes={classes.map((c) => ({ id: c.id, name: c.name }))} classId={classId} month={month} rows={rows} noteMax={FEE_NOTE_MAX} />;
}
