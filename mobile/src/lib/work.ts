/**
 * Mục "Bài và điểm": gộp bài làm trên web và bài tập về nhà nộp ảnh vào MỘT danh sách (PLAN mục 8.3, 14b).
 * Ba nhóm: Chưa làm / Chờ chấm / Đã chấm. Thứ tự: quá hạn → còn hạn; chờ chấm và đã chấm mới nhất trước.
 */
import type { GradeItem, HomeworkItem } from "@/shared/parent-api";
import { fmtScore } from "./format";

export type WorkGroup = "todo" | "pending" | "done";
export const GROUP_LABEL: Record<WorkGroup, string> = { todo: "Chưa làm", pending: "Chờ chấm", done: "Đã chấm" };

export interface WorkItem {
  key: string;
  kind: "test" | "homework";
  id: string;
  title: string;
  /** "Làm trên web · Toán 12" / "Bài tập về nhà · nộp ảnh" */
  typeLine: string;
  courseTitle: string;
  dueAt: string | null;
  group: WorkGroup;
  overdue: boolean;
  /** Chữ bên phải: "8,5" · "Đạt" · "Chưa đạt" · "Chờ chấm" · "Chưa làm" */
  right: string;
  rightTone: "score" | "good" | "bad" | "pending" | "todo";
  /** Mốc để xếp mới nhất trước */
  at: string | null;
  /** Đã có điểm nhưng lần nộp mới đang chờ chấm */
  pendingNew: boolean;
}

export function groupOfGrade(g: GradeItem): WorkGroup {
  if (g.state === "graded") return "done";
  if (g.state === "pending") return "pending";
  return "todo";
}
export function groupOfHomework(h: HomeworkItem): WorkGroup {
  if (h.state === "passed" || h.state === "failed") return "done";
  if (h.state === "pending") return "pending";
  return "todo";
}

export function fromGrade(g: GradeItem): WorkItem {
  const group = groupOfGrade(g);
  const right = group === "done" ? fmtScore(g.bestScore) : group === "pending" ? "Chờ chấm" : "Chưa làm";
  return {
    key: `t:${g.testId}`,
    kind: "test",
    id: g.testId,
    title: g.title,
    typeLine: `${g.kind === "EXAM" ? "Bài kiểm tra trên web" : "Làm trên web"} · ${g.courseTitle}`,
    courseTitle: g.courseTitle,
    dueAt: g.dueAt,
    group,
    overdue: g.state === "overdue",
    right,
    rightTone: group === "done" ? "score" : group === "pending" ? "pending" : "todo",
    at: g.latestSubmittedAt,
    pendingNew: g.pendingNew,
  };
}

export function fromHomework(h: HomeworkItem): WorkItem {
  const group = groupOfHomework(h);
  const right = h.state === "passed" ? "Đạt" : h.state === "failed" ? "Chưa đạt" : group === "pending" ? "Chờ chấm" : "Chưa nộp";
  return {
    key: `h:${h.lessonId}`,
    kind: "homework",
    id: h.lessonId,
    title: h.title,
    typeLine: `Bài tập về nhà · nộp ảnh · ${h.courseTitle}`,
    courseTitle: h.courseTitle,
    dueAt: h.dueAt,
    group,
    overdue: h.state === "overdue",
    right,
    rightTone: h.state === "passed" ? "good" : h.state === "failed" ? "bad" : group === "pending" ? "pending" : "todo",
    at: h.submittedAt,
    pendingNew: false,
  };
}

function cmpTodo(a: WorkItem, b: WorkItem) {
  if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
  const da = a.dueAt ?? "9999";
  const db = b.dueAt ?? "9999";
  return a.overdue ? db.localeCompare(da) : da.localeCompare(db);
}
function cmpLatest(a: WorkItem, b: WorkItem) {
  return (b.at ?? "").localeCompare(a.at ?? "");
}

export function mergeWork(grades: GradeItem[], homework: HomeworkItem[]): WorkItem[] {
  const all = [...grades.map(fromGrade), ...homework.map(fromHomework)];
  const todo = all.filter((x) => x.group === "todo").sort(cmpTodo);
  const pending = all.filter((x) => x.group === "pending").sort(cmpLatest);
  const done = all.filter((x) => x.group === "done").sort(cmpLatest);
  return [...todo, ...pending, ...done];
}

export function countBy(items: WorkItem[]): Record<WorkGroup, number> {
  const c: Record<WorkGroup, number> = { todo: 0, pending: 0, done: 0 };
  for (const i of items) c[i.group]++;
  return c;
}
