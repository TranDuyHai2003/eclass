/**
 * Danh sách "Nộp bài tập nhận xu" ở Tiệm quà (lib/home/submit-list.ts): thầy 01/01/2027 "nộp bài kiểu gì có tận 87 bài cần nộp".
 */
import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@/lib/prisma";
import { getSubmitList } from "@/lib/home/submit-list";
import { createFixture, disconnect } from "../helpers/fixtures";

const fx = createFixture();
after(async () => {
  await fx.cleanup();
  await disconnect();
});
const DAY = 86_400_000;
const at = (days: number) => new Date(Date.now() + days * DAY);

type Spec = { title: string; due?: number; classDue?: number; lessonDue?: number; old?: boolean; exam?: boolean; photo?: boolean; noTest?: boolean; hidden?: boolean };
async function setup(specs: Spec[], other = false) {
  const [cls, cls2] = [await fx.cls(), await fx.cls()];
  const s = await fx.user({ classId: cls.id });
  const teacher = await fx.user({ role: "TEACHER" });
  const course = await prisma.course.create({ data: { title: fx.tag, userId: teacher.id, classes: { connect: [{ id: other ? cls2.id : cls.id }] } } });
  const ids: Record<string, { lessonId: string; testId?: string }> = {};
  for (const [position, x] of specs.entries()) {
    const chapter = await prisma.chapter.create({ data: { title: "C", position, courseId: course.id, isHidden: !!x.hidden } });
    const createdAt = x.old ? at(-90) : new Date();
    const lesson = await prisma.lesson.create({ data: { title: x.title, position, chapterId: chapter.id, type: "QUIZ", hasHomework: !!x.photo, createdAt } });
    const t = x.noTest ? null : await prisma.test.create({ data: { title: x.title, pdfUrl: "x.pdf", duration: 15, lessonId: lesson.id, type: x.exam ? "EXAM" : "HOMEWORK", createdAt, dueDate: x.due === undefined ? null : at(x.due) } });
    if (x.classDue !== undefined) await prisma.testDeadline.create({ data: { testId: t!.id, classId: cls.id, dueDate: at(x.classDue) } });
    if (x.lessonDue !== undefined) await prisma.homeworkDeadline.create({ data: { lessonId: lesson.id, classId: cls.id, dueDate: at(x.lessonDue) } });
    ids[x.title] = { lessonId: lesson.id, testId: t?.id };
  }
  const list = (limit?: number, now?: Date) => getSubmitList(s.id, [course.id], limit, now);
  return { s, ids, list };
}
const names = (r: { todo: { title: string }[] }) => r.todo.map((t) => t.title);

describe("Danh sách nộp bài nhận xu", () => {
  test("87 bài cũ không hạn không còn bị đếm; chỉ bài chưa tới hạn, gần hạn trước", async () => {
    const { list } = await setup([...Array.from({ length: 87 }, (_, i) => ({ title: `Cũ ${i}`, old: true })), { title: "Hạn 5 ngày", due: 5 }, { title: "Hạn mai", due: 1 }]);
    const r = await list();
    assert.deepEqual(names(r), ["Hạn mai", "Hạn 5 ngày"]);
    assert.equal(r.todoTotal, 2);
    assert.ok(r.todo.every((t) => t.xu));
  });

  test("không hạn: bài giao trong 30 ngày hiện sau bài có hạn và có xu; bài cũ thì không hiện", async () => {
    const { list } = await setup([{ title: "Mới" }, { title: "Cũ", old: true }, { title: "Có hạn", due: 3 }]);
    const r = await list();
    assert.deepEqual(r.todo.map((t) => [t.title, t.xu]), [["Có hạn", true], ["Mới", true]]);
    assert.equal(r.todoTotal, 2);
  });

  test("quá hạn dưới 8 ngày: hiện cuối, không xu, không tính vào số; quá 8 ngày thì thôi", async () => {
    const { list } = await setup([{ title: "Trễ 9 ngày", due: -9 }, { title: "Trễ 2 ngày", due: -2 }, { title: "Còn hạn", due: 3 }]);
    const r = await list();
    assert.deepEqual(names(r), ["Còn hạn", "Trễ 2 ngày"]);
    assert.equal(r.todoTotal, 1);
    assert.equal(r.todo[1].xu, false);
  });

  test("đúng giờ hạn vẫn còn xu, một giây sau là trễ", async () => {
    const { s, ids, list } = await setup([{ title: "A", due: 1 }]);
    const due = (await prisma.test.findUniqueOrThrow({ where: { id: ids.A.testId! } })).dueDate!;
    assert.equal((await list(6, due)).todo[0].xu, true);
    const after = await list(6, new Date(due.getTime() + 1000));
    assert.equal(after.todo[0].xu, false);
    assert.equal(after.todoTotal, 0);
    assert.ok(s);
  });

  test("hạn lớp thắng hạn chung; hạn đặt ở trang Duyệt chữa bài cũng tính", async () => {
    const { list } = await setup([{ title: "Gia hạn", due: -3, classDue: 2 }, { title: "Hạn của bài học", lessonDue: 1 }]);
    const r = await list();
    assert.deepEqual(names(r), ["Hạn của bài học", "Gia hạn"]);
    assert.equal(r.todoTotal, 2);
  });

  test("đã nộp thì biến mất: làm online, nộp ảnh cho bài có cả hai, nộp ảnh bài chỉ có ảnh; làm dở thì còn", async () => {
    const { s, ids, list } = await setup([
      { title: "Online", due: 1 },
      { title: "Cả hai", due: 1, photo: true },
      { title: "Chỉ ảnh", lessonDue: 1, photo: true, noTest: true },
      { title: "Làm dở", due: 2 },
    ]);
    assert.equal((await list()).todoTotal, 4);
    await fx.attempt(ids["Online"].testId!, s.id, 0);
    await fx.attempt(ids["Làm dở"].testId!, s.id, null, null);
    for (const k of ["Cả hai", "Chỉ ảnh"]) await prisma.homeworkSubmission.create({ data: { userId: s.id, lessonId: ids[k].lessonId, attachments: [] } });
    assert.deepEqual(names(await list()), ["Làm dở"]);
  });

  test("đề thi còn hạn vẫn nhắc nhưng không hứa xu; khoá lớp khác không hứa xu; chương ẩn không hiện; không có khoá → rỗng", async () => {
    const a = await setup([{ title: "Đề thi", due: 1, exam: true }, { title: "Ẩn", due: 1, hidden: true }]);
    assert.deepEqual((await a.list()).todo.map((t) => [t.title, t.xu]), [["Đề thi", false]]);
    const b = await setup([{ title: "Lớp khác", due: 1 }], true);
    assert.equal((await b.list()).todo[0].xu, false);
    assert.deepEqual(await getSubmitList(a.s.id, []), { todo: [], todoTotal: 0 });
  });

  test("giới hạn số dòng nhưng số đếm vẫn đủ", async () => {
    const { list } = await setup(Array.from({ length: 9 }, (_, i) => ({ title: `B${i}`, due: i + 1 })));
    const r = await list();
    assert.equal(r.todo.length, 6);
    assert.equal(r.todoTotal, 9);
  });
});
