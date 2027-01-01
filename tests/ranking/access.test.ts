/** Bảng Hunter chỉ trả dữ liệu cho thầy và quản trị (actions/ranking.ts) — DB local. Phiên đăng nhập và bộ nhớ đệm của Next được thay bằng bản giả. */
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

const fx = createFixture();
before(() => {
  loader._load = function (request, ...rest) {
    return request in fakes ? fakes[request] : load.call(this, request, ...rest);
  };
  ({ getRankingData } = require("@/actions/ranking"));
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
