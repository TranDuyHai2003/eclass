/**
 * Cấu hình gọi Gemini — không gọi mạng.
 * Hồi quy 11/12/2026: khoá mới không dùng được gemini-2.5-flash; dòng 3.x trả 400 khi thinkingBudget = 0
 * → bước đọc ảnh đề (ngân sách 0) hỏng hết với gemini-3.5-flash-lite.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { ThinkingLevel } from "@google/genai";
import { retryOnce, thinkingConfigFor } from "@/lib/ai/gemini";

describe("thinkingConfigFor", () => {
  test("Gemini 2.x: ngân sách 0 vẫn gửi thinkingBudget 0 (tắt suy nghĩ)", () => {
    assert.deepEqual(thinkingConfigFor("gemini-2.5-flash", 0), { thinkingBudget: 0 });
    assert.deepEqual(thinkingConfigFor("gemini-2.5-flash-lite", 0), { thinkingBudget: 0 });
  });
  test("model 3.x: ngân sách 0 không gửi số 0 mà dùng mức MINIMAL", () => {
    for (const m of ["gemini-3.5-flash-lite", "gemini-3.5-flash", "gemini-3.1-flash-lite"]) {
      const c = thinkingConfigFor(m, 0);
      assert.equal(c.thinkingBudget, undefined, m);
      assert.equal(c.thinkingLevel, ThinkingLevel.MINIMAL, m);
    }
  });
  test("ngân sách > 0 giữ nguyên ở mọi model", () => {
    assert.deepEqual(thinkingConfigFor("gemini-2.5-flash", 1024), { thinkingBudget: 1024 });
    assert.deepEqual(thinkingConfigFor("gemini-3.5-flash-lite", 1024), { thinkingBudget: 1024 });
  });
});

// Hồi quy 11/12/2026: khoá thật gặp 503 "high demand" liên tục → học sinh nhận "AI đang bận" dù chỉ cần gọi lại
describe("retryOnce", () => {
  const fail = (status: number) => Object.assign(new Error(`lỗi ${status}`), { status });
  test("503 / 500: thử lại đúng một lần", async () => {
    for (const status of [503, 500]) {
      let calls = 0;
      const r = await retryOnce(async () => (++calls === 1 ? Promise.reject(fail(status)) : "ok"), 1);
      assert.equal(r, "ok");
      assert.equal(calls, 2);
    }
  });
  test("lần hai vẫn 503 thì ném lỗi, không thử lần ba", async () => {
    let calls = 0;
    await assert.rejects(retryOnce(async () => { calls++; throw fail(503); }, 1), /lỗi 503/);
    assert.equal(calls, 2);
  });
  test("400 / 429 / lỗi không có status: không thử lại", async () => {
    for (const e of [fail(400), fail(429), new Error("mạng")]) {
      let calls = 0;
      await assert.rejects(retryOnce(async () => { calls++; throw e; }, 1));
      assert.equal(calls, 1);
    }
  });
});
