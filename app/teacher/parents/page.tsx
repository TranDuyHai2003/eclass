import { getAttendanceClasses } from "@/lib/attendance/queries";
import { getStudentsWithParents } from "@/lib/parent/links";
import { sharedDevicesOf } from "@/lib/parent-api/device";
import { readParentAppConfig } from "@/lib/parent/app-config";
import { ParentsManager } from "@/components/teacher/parents/ParentsManager";
import { remarksOfClass } from "@/lib/parent-app/remarks";
import { vnMonth } from "@/shared/vn-date";

/** Trang Phụ huynh của thầy (PLAN mục 8.4, PLAN-dang-nhap-sdt): thêm số phụ huynh, máy đang dùng app, máy dùng chung với học sinh, gỡ */
export default async function TeacherParentsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const [classes, config] = await Promise.all([getAttendanceClasses(), readParentAppConfig()]);
  const classId = classes.find((c) => c.id === sp.class)?.id ?? classes[0]?.id ?? null;
  const students = classId ? await getStudentsWithParents(classId) : [];
  const [remarked, shared] = await Promise.all([classId ? remarksOfClass(classId, vnMonth()) : new Map<string, unknown>(), sharedDevicesOf(students.map((s) => s.id))]);
  return (
    <ParentsManager
      classes={classes.map((c) => ({ id: c.id, name: c.name }))}
      classId={classId}
      students={students.map((s) => ({ ...s, parents: s.parents.map((p) => ({ ...p, createdAt: p.createdAt.toISOString() })), remarkedThisMonth: remarked.has(s.id), sharedDevices: shared.get(s.id) ?? [] }))}
      contactPhone={config.contactPhone}
    />
  );
}
