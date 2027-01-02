/**
 * Chương thầy ẩn thì học sinh không thấy và không tính vào phần trăm (cùng luật với trang chủ, tìm kiếm, chuỗi tuần).
 * Khoá không chia chương (isStructured = false) cất mọi bài trong một chương ẩn tên "General" nên vẫn phải hiện.
 * keepLessonId: bài em đang mở; chương chứa nó vẫn hiện để em không lạc.
 */
export function shownChapters<T extends { isHidden: boolean; lessons: { id: string }[] }>(course: { isStructured: boolean; chapters: T[] }, keepLessonId?: string): T[] {
  return course.isStructured ? course.chapters.filter((c) => !c.isHidden || c.lessons.some((l) => l.id === keepLessonId)) : course.chapters;
}
