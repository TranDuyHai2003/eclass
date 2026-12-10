import { getAttendanceClasses } from "@/lib/attendance/queries";
import { ANNOUNCEMENT_BODY_MAX, ANNOUNCEMENT_TITLE_MAX, listAnnouncementsForTeacher } from "@/lib/parent-app/announcements";
import { AnnouncementsManager } from "@/components/teacher/announcements/AnnouncementsManager";

/** Thông báo gửi app phụ huynh (PLAN-dot2-3 mục 3.3): soạn, ghim, sửa, xoá, đếm đã xem. Quyền thầy / admin kiểm ở app/teacher/layout.tsx. */
export default async function TeacherAnnouncementsPage() {
  const [classes, rows] = await Promise.all([getAttendanceClasses(), listAnnouncementsForTeacher()]);
  return <AnnouncementsManager classes={classes.map((c) => ({ id: c.id, name: c.name }))} rows={rows} titleMax={ANNOUNCEMENT_TITLE_MAX} bodyMax={ANNOUNCEMENT_BODY_MAX} />;
}
