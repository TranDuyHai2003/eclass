import { getAttendanceClasses } from "@/lib/attendance/queries";
import { getStudentsWithParents } from "@/lib/parent/links";
import { readParentAppConfig } from "@/lib/parent/app-config";
import { ParentsManager } from "@/components/teacher/parents/ParentsManager";
import { remarksOfClass } from "@/lib/parent-app/remarks";
import { vnMonth } from "@/shared/vn-date";

/** Trang Phụ huynh của thầy (PLAN mục 8.4): mã liên kết, in phiếu, gỡ phụ huynh, đặt lại mật khẩu */
export default async function TeacherParentsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const [classes, config] = await Promise.all([getAttendanceClasses(), readParentAppConfig()]);
  const classId = classes.find((c) => c.id === sp.class)?.id ?? classes[0]?.id ?? null;
  const students = classId ? await getStudentsWithParents(classId) : [];
  const remarked = classId ? await remarksOfClass(classId, vnMonth()) : new Map<string, unknown>();
  return (
    <ParentsManager
      classes={classes.map((c) => ({ id: c.id, name: c.name }))}
      classId={classId}
      students={students.map((s) => ({ ...s, parents: s.parents.map((p) => ({ ...p, createdAt: p.createdAt.toISOString() })), remarkedThisMonth: remarked.has(s.id) }))}
      contactPhone={config.contactPhone}
    />
  );
}
