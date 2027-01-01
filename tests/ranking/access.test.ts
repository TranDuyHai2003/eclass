/** Bảng Hunter chỉ trả dữ liệu cho thầy và quản trị (actions/ranking.ts, actions/ranking-offline.ts) — DB local. Phiên đăng nhập và bộ nhớ đệm của Next được thay bằng bản giả. */
import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";
import { createFixture, disconnect } from "../helpers/fixtures";

let userId: string | null = null;
let classReads = 0;
const fakes: Record<string, unknown> = {
  "@/auth": { auth: async () => (userId ? { user: { id: userId } } : null) },
  "@/lib/demo": { demoGuard: async () => null },
  "@/lib/demo-privacy": { maskUsersForDemo: async (rows: unknown) => rows },
  "next/cache": {
    unstable_cache: (fn: (...a: unknown[]) => unknown) => (...a: unknown[]) => (classReads++, fn(...a)),
    revalidatePath: () => {},
    revalidateTag: () => {},
  },
};
const loader = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
const load = loader._load;
let getRankingData: typeof import("@/actions/ranking").getRankingData;
let offline: typeof import("@/actions/ranking-offline");

const fx = createFixture();
before(() => {
  loader._load = function (request, ...rest) {
    return request in fakes ? fakes[request] : load.call(this, request, ...rest);
  };
  ({ getRankingData } = require("@/actions/ranking"));
  offline = require("@/actions/ranking-offline");
});
after(async () => {
  loader._load = load;
  await fx.cleanup();
  await disconnect();
});

test("học sinh và khách: bị từ chối trước khi đọc dữ liệu lớp", async () => {
  const cls = await fx.cls();
  userId = (await fx.user({ role: "STUDENT", classId: cls.id })).id;
  await assert.rejects(getRankingData(), /Forbidden/);
  await assert.rejects(getRankingData({ studyClassId: cls.id }), /Forbidden/);
  userId = null;
  await assert.rejects(getRankingData(), /Unauthorized/);
  assert.equal(classReads, 0);
});

test("thầy và quản trị: vẫn lấy được bảng của lớp kèm phần thống kê", async () => {
  const cls = await fx.cls();
  const s = await fx.user({ role: "STUDENT", classId: cls.id });
  for (const role of ["TEACHER", "ADMIN"] as const) {
    userId = (await fx.user({ role })).id;
    const r = await getRankingData({ studyClassId: cls.id });
    assert.equal(r.userRole, role);
    assert.deepEqual(r.leaderboard.map((u) => u.id), [s.id]);
    assert.ok(r.teacherAnalytics.studentsNeedingSupport);
  }
  assert.ok(classReads > 0);
});

test("lớp offline: học sinh và khách bị từ chối", async () => {
  const cls = await fx.cls();
  userId = (await fx.user({ classId: cls.id })).id;
  await assert.rejects(offline.getOfflineOverview(), /Forbidden/);
  await assert.rejects(offline.getOfflineClass(cls.id), /Forbidden/);
  userId = null;
  await assert.rejects(offline.getOfflineOverview(), /Unauthorized/);
  await assert.rejects(offline.getOfflineClass(cls.id), /Unauthorized/);
});

test("lớp offline: chỉ có em offline đã duyệt, không có em online, chưa duyệt, tài khoản thử", async () => {
  const cls = await fx.cls();
  const onlineOnly = await fx.cls();
  const s = await fx.user({ classId: cls.id });
  const hidden = await Promise.all([
    fx.user({ classId: cls.id, studentType: "ONLINE" }),
    fx.user({ classId: cls.id, isApproved: false }),
    fx.user({ classId: cls.id, isDemo: true }),
    fx.user({ classId: onlineOnly.id, studentType: "ONLINE" }),
  ]);
  const day = (n: number) => new Date(Date.now() - n * 86_400_000);
  const first = await fx.test();
  const second = await fx.test();
  await fx.attempt(first.id, s.id, 4, day(3));
  await fx.attempt(first.id, s.id, 8, day(2));
  await fx.attempt(second.id, s.id, null, null);
  for (const h of hidden) await fx.attempt(first.id, h.id, 1, day(2));

  for (const role of ["TEACHER", "ADMIN"] as const) {
    userId = (await fx.user({ role })).id;
    const overview = await offline.getOfflineOverview();
    assert.deepEqual(overview.find((c) => c.id === cls.id)?.counts, { up: 0, flat: 0, down: 0, few: 1 });
    assert.ok(!overview.some((c) => c.id === onlineOnly.id));
    const detail = (await offline.getOfflineClass(cls.id))!;
    assert.deepEqual(detail.students.map((x) => [x.id, x.scores]), [[s.id, [8]]]);
    assert.deepEqual(detail.tests.map((t) => [t.id, t.average, t.graded]), [[first.id, 8, 1]]);
    assert.equal(await offline.getOfflineClass(onlineOnly.id), null);
  }
});

test("lớp offline: bài còn tự luận chờ chấm không tính điểm, bảng ghi đã nộp", async () => {
  const cls = await fx.cls();
  const s = await fx.user({ classId: cls.id });
  const t = await fx.test();
  const a = await fx.attempt(t.id, s.id, 2);
  const section = await fx.prisma.testSection.create({ data: { testId: t.id, name: "Tự luận" } });
  const q = await fx.prisma.question.create({ data: { sectionId: section.id, type: "ESSAY" } });
  await fx.prisma.studentAnswer.create({ data: { attemptId: a.id, questionId: q.id, answerProvided: "bài làm", isCorrect: null } });
  userId = (await fx.user({ role: "TEACHER" })).id;
  const detail = (await offline.getOfflineClass(cls.id))!;
  assert.deepEqual(detail.students[0].scores, ["done"]);
  assert.equal(detail.tests[0].average, null);
});
