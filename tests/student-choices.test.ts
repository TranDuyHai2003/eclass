/** Các chỗ thầy chốt 02/01/2027: chương ẩn, email viết hoa, hai bài về nhà khớp chuỗi tuần */
import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@/lib/prisma";
import { findByEmail } from "@/lib/find-by-email";
import { streakFirst, type HomeTodoItem } from "@/lib/home/student-home";
import { shownChapters } from "@/lib/shown-chapters";

const TAG = `chot${Date.now()}`;
after(() => prisma.user.deleteMany({ where: { email: { contains: TAG, mode: "insensitive" } } }));

describe("chương ẩn", () => {
  const chapters = [{ isHidden: false, lessons: [{ id: "a" }] }, { isHidden: true, lessons: [{ id: "b" }] }];
  test("học sinh không thấy chương ẩn, trừ khi đang mở bài trong đó", () => {
    assert.equal(shownChapters({ isStructured: true, chapters }).length, 1);
    assert.equal(shownChapters({ isStructured: true, chapters }, "b").length, 2);
  });
  test("khoá không chia chương vẫn hiện đủ bài", () => assert.equal(shownChapters({ isStructured: false, chapters }).length, 2));
});

test("email: viết hoa khác vẫn nhận; dấu _ không khớp nhầm người khác; hai người trùng thì không đoán", async () => {
  const mk = (email: string) => prisma.user.create({ data: { email, name: "Thử" } });
  const a = await mk(`an_${TAG}@x.vn`);
  await mk(`anb${TAG}@x.vn`);
  assert.equal((await findByEmail(`An_${TAG}@X.vn`))?.id, a.id);
  await mk(`AN_${TAG}@x.vn`);
  assert.equal(await findByEmail(`An_${TAG}@X.vn`), null);
  assert.equal((await findByEmail(a.email!))?.id, a.id);
});

test("hai bài về nhà: bài thiếu của chuỗi tuần đứng trước, không lặp, vẫn hai bài", () => {
  const item = (lessonId: string): HomeTodoItem => ({ lessonId, title: lessonId, chapterTitle: "", courseTitle: "", duration: 0, dueDate: null });
  const due = new Date();
  assert.deepEqual(streakFirst([item("x"), item("y")], [{ lessonId: "z", title: "z", due }, { lessonId: "y", title: "y", due }]).map((t) => t.lessonId), ["z", "y"]);
  assert.deepEqual(streakFirst([item("x"), item("y")], []).map((t) => t.lessonId), ["x", "y"]);
});
