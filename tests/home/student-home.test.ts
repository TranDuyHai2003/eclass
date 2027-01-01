/**
 * Trang chủ học sinh: "Bài cần làm" và "Kết quả gần đây" (lib/home/student-home.ts) — DB local.
 */
import { test, describe, after, before } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@/lib/prisma";
import { getStudentHomeExtras } from "@/lib/home/student-home";
import { createFixture, disconnect } from "../helpers/fixtures";

const fx = createFixture();
after(async () => {
  await fx.cleanup(); // xoá thầy → xoá khoá, chương, bài, đề, bài làm
  await disconnect();
});

const day = 24 * 3600 * 1000;
let courseId = "";
const L: Record<string, { lessonId: string; testId: string }> = {};

before(async () => {
  const teacher = await fx.user({ role: "TEACHER" });
  const course = await prisma.course.create({ data: { title: `${fx.tag} khoá`, userId: teacher.id, isPublished: true } });
  courseId = course.id;
  // Chương 1: B1 (không hạn), B2 (hạn sau 5 ngày) · Chương 2: B3 (hạn ngày mai) · Chương ẩn: B4 · Bài không có đề: B5
  const spec: { ch: number; hidden?: boolean; lessons: { key: string; due?: number | null; noTest?: boolean }[] }[] = [
    { ch: 0, lessons: [{ key: "B1" }, { key: "B2", due: 5 }] },
    { ch: 1, lessons: [{ key: "B3", due: 1 }, { key: "B5", noTest: true }] },
    { ch: 2, hidden: true, lessons: [{ key: "B4" }] },
    { ch: 3, lessons: [{ key: "B6", due: -30 }, { key: "B7", due: -2 }] },
  ];
  for (const c of spec) {
    const chapter = await prisma.chapter.create({ data: { title: `Chương ${c.ch + 1}`, position: c.ch, courseId, isHidden: !!c.hidden } });
    for (const [i, l] of c.lessons.entries()) {
      const lesson = await prisma.lesson.create({ data: { title: `${l.key} bài`, position: i, chapterId: chapter.id, type: "QUIZ" } });
      if (l.noTest) continue;
      const t = await prisma.test.create({
        data: { title: fx.tag, pdfUrl: "x.pdf", duration: 15, lessonId: lesson.id, dueDate: l.due ? new Date(Date.now() + l.due * day) : null },
      });
      L[l.key] = { lessonId: lesson.id, testId: t.id };
    }
  }
});

describe("Bài cần làm", () => {
  test("chỉ bài có đề, chưa nộp, chương không ẩn; còn hạn (gần nhất) → không hạn → quá hạn (mới quá hạn trước)", async () => {
    const s = await fx.user();
    const r = await getStudentHomeExtras(s.id, [courseId], 10);
    assert.deepEqual(r.todo.map((t) => t.lessonId), [L.B3.lessonId, L.B2.lessonId, L.B1.lessonId, L.B7.lessonId, L.B6.lessonId]);
    assert.equal(r.todoTotal, 5);
    assert.equal(r.todo[0].duration, 15);
    assert.ok(r.todo[0].dueDate);
  });

  test("đã nộp (kể cả 0 điểm) thì không còn trong danh sách; lượt đang làm dở vẫn tính là chưa làm", async () => {
    const s = await fx.user();
    await fx.attempt(L.B3.testId, s.id, 0);
    await fx.attempt(L.B1.testId, s.id, null, null); // chưa nộp
    const r = await getStudentHomeExtras(s.id, [courseId], 10);
    assert.deepEqual(r.todo.map((t) => t.lessonId), [L.B2.lessonId, L.B1.lessonId, L.B7.lessonId, L.B6.lessonId]);
  });

  test("giới hạn số dòng nhưng todoTotal vẫn đếm đủ; không có khoá → rỗng", async () => {
    const s = await fx.user();
    const r = await getStudentHomeExtras(s.id, [courseId], 1);
    assert.equal(r.todo.length, 1);
    assert.equal(r.todoTotal, 5);
    assert.deepEqual(await getStudentHomeExtras(s.id, []), { todo: [], homework: [], todoTotal: 0, recent: [] });
  });
});

describe("Bài về nhà ở trang chủ (nhiều nhất hai bài)", () => {
  test("bài vừa quá hạn không bị nhiều đề cũ không hạn đẩy mất; quá hạn lâu và đề ôn không hạn thì không hiện", async () => {
    const s = await fx.user();
    const teacher = await fx.user({ role: "TEACHER" });
    const old = new Date(Date.now() - 90 * day);
    const mk = async (title: string, position: number, dueDate: Date | null, createdAt = new Date()) =>
      ({ title, position, createdAt, type: "QUIZ" as const, test: { create: { title, pdfUrl: "x.pdf", duration: 15, dueDate, createdAt } } });
    const c = await prisma.course.create({
      data: {
        title: `${fx.tag} khoá nhiều đề`, userId: teacher.id,
        chapters: { create: { title: "C", position: 0, lessons: { create: await Promise.all([
          ...Array.from({ length: 20 }, (_, i) => mk(`BTVN cũ ${i}`, i, null, old)),
          mk("Vừa quá hạn", 20, new Date(Date.now() - day)),
          mk("Quá hạn lâu", 21, new Date(Date.now() - 60 * day)),
          mk("Đề ôn", 22, null),
          mk("BTVN mới", 23, null),
        ]) } } },
      },
    });
    const r = await getStudentHomeExtras(s.id, [c.id], 5);
    assert.deepEqual(r.homework.map((t) => t.title), ["Vừa quá hạn", "BTVN mới"]);
    const b = await getStudentHomeExtras(s.id, [courseId], 5);
    assert.deepEqual(b.homework.map((t) => t.lessonId), [L.B3.lessonId, L.B2.lessonId]);
  });

  /** Khoá mới, mỗi đề một mốc hạn tính bằng mili giây từ bây giờ (null = không hạn); trả tên bài và dấu "hạn xa" */
  const pick = async (dues: Record<string, number | null>) => {
    const teacher = await fx.user({ role: "TEACHER" });
    const lessons = Object.entries(dues).map(([title, ms], position) => ({ title, position, type: "QUIZ" as const, test: { create: { title, pdfUrl: "x.pdf", duration: 15, dueDate: ms === null ? null : new Date(Date.now() + ms) } } }));
    const c = await prisma.course.create({ data: { title: `${fx.tag} khoá hạn`, userId: teacher.id, chapters: { create: { title: "C", position: 0, lessons: { create: lessons } } } } });
    return (await getStudentHomeExtras((await fx.user()).id, [c.id], 5)).homework.map((t) => [t.title, t.far]);
  };
  const min = 60_000;

  test("quá hạn ngay trước mốc 8 ngày còn hiện, ngay sau thì biến mất", async () => {
    assert.deepEqual(await pick({ "trước mốc": -8 * day + min, "sau mốc": -8 * day - min }), [["trước mốc", false]]);
  });
  test("bài hạn xa không che bài vừa quá hạn và bài mới giao", async () => {
    assert.deepEqual(await pick({ "hạn 40 ngày": 40 * day, "hạn 50 ngày": 50 * day, "quá hạn": -day, "BTVN mới": null }), [["quá hạn", false], ["BTVN mới", false]]);
  });
  test("thứ tự: hạn trong 14 ngày → quá hạn; hạn xa chỉ lấp chỗ trống", async () => {
    assert.deepEqual(await pick({ "quá hạn": -day, "ngay trước 14 ngày": 14 * day - min, "ngay sau 14 ngày": 14 * day + min }), [["ngay trước 14 ngày", false], ["quá hạn", false]]);
    assert.deepEqual(await pick({ "ngay sau 14 ngày": 14 * day + min, "BTVN mới": null }), [["BTVN mới", false], ["ngay sau 14 ngày", true]]);
  });
});

describe("Hạn theo lớp", () => {
  test("học sinh trong lớp có hạn riêng thấy hạn riêng; lớp khác / chưa xếp lớp thấy hạn chung", async () => {
    const cls = await fx.cls();
    const inClass = await fx.user({ classId: cls.id });
    const noClass = await fx.user();
    // B1 không hạn chung → lớp cls có hạn ngày mai → với học sinh lớp cls, B1 nhảy lên nhóm "còn hạn" trước B2 (5 ngày)
    const due = new Date(Date.now() + 1.5 * day);
    await prisma.testDeadline.create({ data: { testId: L.B1.testId, classId: cls.id, dueDate: due } });
    const a = await getStudentHomeExtras(inClass.id, [courseId], 10);
    assert.deepEqual(a.todo.slice(0, 3).map((t) => t.lessonId), [L.B3.lessonId, L.B1.lessonId, L.B2.lessonId]);
    assert.equal(a.todo[1].dueDate?.getTime(), due.getTime());
    const b = await getStudentHomeExtras(noClass.id, [courseId], 10);
    assert.deepEqual(b.todo.slice(0, 3).map((t) => t.lessonId), [L.B3.lessonId, L.B2.lessonId, L.B1.lessonId]);
    assert.equal(b.todo[2].dueDate, null);
  });
});

describe("Kết quả gần đây", () => {
  test("mỗi đề lấy lượt nộp mới nhất, mới nhất lên trước; bỏ lượt chưa nộp và bài của bạn khác", async () => {
    const s = await fx.user();
    const other = await fx.user();
    await fx.attempt(L.B1.testId, s.id, 4, new Date(Date.now() - 3 * day));
    const latestB1 = await fx.attempt(L.B1.testId, s.id, 7.5, new Date(Date.now() - 1 * day));
    const b2 = await fx.attempt(L.B2.testId, s.id, 9, new Date(Date.now() - 2 * day));
    await fx.attempt(L.B3.testId, s.id, null, null);
    await fx.attempt(L.B3.testId, other.id, 10);
    const r = await getStudentHomeExtras(s.id, [courseId]);
    assert.deepEqual(r.recent.map((x) => [x.attemptId, x.score]), [[latestB1.id, 7.5], [b2.id, 9]]);
    assert.equal(r.recent[0].lessonId, L.B1.lessonId);
  });
});
