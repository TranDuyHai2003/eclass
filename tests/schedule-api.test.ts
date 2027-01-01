/** Lịch tuần qua API v1: thay lịch đúng một lớp, chặn mã giới hạn khoá, dữ liệu sai thì giữ nguyên lịch cũ */
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { ApiError, type ApiCtx } from "@/lib/lesson-api";
import { listSchedules, replaceSchedule } from "@/lib/schedule-api";
import { createFixture, disconnect } from "./helpers/fixtures";

const fx = createFixture();
after(async () => {
  await fx.cleanup();
  await disconnect();
});
const buoi = (weekday: number, startTime: string, endTime: string) => ({ weekday, startTime, endTime, mode: "OFFLINE" });
const loi = (status: number) => (e: unknown) => e instanceof ApiError && e.status === status;

test("thay lịch của một lớp, lớp khác giữ nguyên, sai thì không mất lịch cũ", async () => {
  const [a, b, t] = [await fx.cls(), await fx.cls(), await fx.user({ role: "TEACHER" })];
  const ctx: ApiCtx = { keyId: "k", userId: t.id, userName: null, courseIds: [] };
  const lich = async (id: string) => (await listSchedules(ctx)).find((c) => c.id === id)?.schedules;
  await replaceSchedule(ctx, b.id, { items: [buoi(1, "18:45", "21:45")] });
  await replaceSchedule(ctx, a.id, { items: [buoi(7, "09:00", "11:15"), buoi(2, "18:45", "21:00")] });
  await replaceSchedule(ctx, a.id, { items: [buoi(6, "18:00", "20:00"), buoi(5, "18:00", "20:00")] });
  const moi = [buoi(5, "18:00", "20:00"), buoi(6, "18:00", "20:00")];
  assert.deepEqual(await lich(a.id), moi);
  assert.deepEqual(await lich(b.id), [buoi(1, "18:45", "21:45")]);

  for (const items of [undefined, [], [buoi(8, "18:00", "20:00")], [buoi(5, "20:00", "18:00")]]) await assert.rejects(replaceSchedule(ctx, a.id, { items }), loi(400));
  await assert.rejects(replaceSchedule(ctx, "khong-co", { items: moi }), loi(404));
  const hep = { ...ctx, courseIds: ["x"] };
  await assert.rejects(replaceSchedule(hep, a.id, { items: [buoi(1, "08:00", "09:00")] }), loi(403));
  await assert.rejects(listSchedules(hep), loi(403));
  assert.deepEqual(await lich(a.id), moi);
});
