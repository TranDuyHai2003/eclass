import { countBy, fromGrade, fromHomework, mergeWork } from "@/lib/work";
import type { GradeItem, HomeworkItem } from "@/shared/parent-api";

const g = (over: Partial<GradeItem>): GradeItem => ({
  testId: "t",
  lessonId: null,
  title: "Đề",
  courseTitle: "Toán 12",
  kind: "HOMEWORK",
  dueAt: null,
  state: "graded",
  bestScore: 8.5,
  latestScore: 8,
  attempts: 2,
  firstSubmittedAt: "2026-12-01T10:00:00.000Z",
  latestSubmittedAt: "2026-12-02T10:00:00.000Z",
  onTime: true,
  pendingNew: false,
  submissions: [],
  ...over,
});
const h = (over: Partial<HomeworkItem>): HomeworkItem => ({
  lessonId: "l",
  title: "Bài",
  courseTitle: "Toán 12",
  dueAt: null,
  state: "passed",
  feedback: null,
  submittedAt: "2026-12-03T10:00:00.000Z",
  attachmentCount: 2,
  onTime: true,
  review: null,
  ...over,
});

describe("gộp bài web + BTVN", () => {
  it("nhóm và chữ bên phải", () => {
    expect(fromGrade(g({})).right).toBe("8,5");
    expect(fromGrade(g({ state: "pending", bestScore: null })).right).toBe("Chờ chấm");
    expect(fromGrade(g({ state: "not_done" })).group).toBe("todo");
    expect(fromGrade(g({ state: "overdue" })).overdue).toBe(true);
    expect(fromHomework(h({ state: "failed" })).right).toBe("Chưa đạt");
    expect(fromHomework(h({ state: "not_submitted" })).right).toBe("Chưa nộp");
    expect(fromHomework(h({})).typeLine).toBe("Bài tập về nhà · nộp ảnh · Toán 12");
    expect(fromGrade(g({ kind: "EXAM" })).typeLine).toBe("Bài kiểm tra trên web · Toán 12");
  });
  it("thứ tự: quá hạn (mới quá hạn trước) → còn hạn (gần hạn trước) → chờ chấm → đã chấm, mới nhất trước", () => {
    const items = mergeWork(
      [
        g({ testId: "done-old", latestSubmittedAt: "2026-12-01T00:00:00.000Z" }),
        g({ testId: "todo-far", state: "not_done", dueAt: "2026-12-20T00:00:00.000Z" }),
        g({ testId: "over-1", state: "overdue", dueAt: "2026-12-01T00:00:00.000Z" }),
        g({ testId: "pending", state: "pending", latestSubmittedAt: "2026-12-05T00:00:00.000Z" }),
      ],
      [h({ lessonId: "over-2", state: "overdue", dueAt: "2026-12-05T00:00:00.000Z" }), h({ lessonId: "todo-near", state: "not_submitted", dueAt: "2026-12-11T00:00:00.000Z" }), h({ lessonId: "done-new", submittedAt: "2026-12-08T00:00:00.000Z" })],
    );
    expect(items.map((i) => i.id)).toEqual(["over-2", "over-1", "todo-near", "todo-far", "pending", "done-new", "done-old"]);
    expect(countBy(items)).toEqual({ todo: 4, pending: 1, done: 2 });
  });
});
