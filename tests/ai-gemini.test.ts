/**
 * Cấu hình gọi Gemini — không gọi mạng.
 * Hồi quy 11/12/2026: khoá mới không dùng được gemini-2.5-flash; dòng 3.x trả 400 khi thinkingBudget = 0
 * → bước đọc ảnh đề (ngân sách 0) hỏng hết với gemini-3.5-flash-lite.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { ThinkingLevel } from "@google/genai";
import { fallbackModel, isTransient, restoreLatexEscapes, retryOnce, thinkingConfigFor, withFallback } from "@/lib/ai/gemini";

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
  test("400 / 429 / lỗi lạ / hết giờ: không thử lại", async () => {
    for (const e of [fail(400), fail(429), new Error("mạng"), new Error("The operation was aborted due to timeout")]) {
      let calls = 0;
      await assert.rejects(retryOnce(async () => { calls++; throw e; }, 1));
      assert.equal(calls, 1);
    }
  });
});

// Hồi quy 12/12/2026: Google trả 503 hàng chục phút liền và có lúc rớt mạng ("fetch failed", không có status) →
// thử lại cả lỗi mạng; vẫn lỗi thì gọi model dự phòng thay vì báo học sinh "AI đang bận"
describe("isTransient / withFallback", () => {
  const fail = (status: number) => Object.assign(new Error(`lỗi ${status}`), { status });
  const netErr = () => Object.assign(new TypeError("fetch failed"), { cause: new Error("read ECONNRESET") });
  test("lỗi mạng trước khi có trả lời là lỗi tạm; hết giờ / 4xx thì không", () => {
    assert.equal(isTransient(netErr()), true);
    assert.equal(isTransient(fail(503)), true);
    assert.equal(isTransient(fail(502)), true);
    assert.equal(isTransient(fail(429)), false);
    assert.equal(isTransient(fail(404)), false);
    assert.equal(isTransient(new Error("fetch failed: The operation was aborted due to timeout")), false);
  });
  test("retryOnce thử lại lỗi mạng", async () => {
    let calls = 0;
    assert.equal(await retryOnce(async () => (++calls === 1 ? Promise.reject(netErr()) : "ok"), 1), "ok");
    assert.equal(calls, 2);
  });
  test("model chính 503 hai lần → gọi model dự phòng đúng một lần", async () => {
    const seen: string[] = [];
    const r = await withFallback("chinh", "phu", async (m) => { seen.push(m); if (m === "chinh") throw fail(503); return m; }, 1);
    assert.equal(r, "phu");
    assert.deepEqual(seen, ["chinh", "chinh", "phu"]);
  });
  test("504 (Google hết giờ sau ~30 s): không thử lại model chính, gọi dự phòng đúng một lần", async () => {
    assert.equal(isTransient(fail(504)), false);
    const seen: string[] = [];
    const r = await withFallback("chinh", "phu", async (m) => { seen.push(m); if (m === "chinh") throw fail(504); return m; }, 1);
    assert.equal(r, "phu");
    assert.deepEqual(seen, ["chinh", "phu"]);
  });
  test("lỗi không tạm (400 / 404) ở model chính: không gọi dự phòng", async () => {
    for (const st of [400, 404]) {
      const seen: string[] = [];
      await assert.rejects(withFallback("chinh", "phu", async (m) => { seen.push(m); throw fail(st); }, 1));
      assert.deepEqual(seen, ["chinh"]);
    }
  });
  test("tắt dự phòng (null / trùng model chính) thì ném lỗi của model chính", async () => {
    for (const fb of [null, "chinh"]) {
      let calls = 0;
      await assert.rejects(withFallback("chinh", fb, async () => { calls++; throw fail(503); }, 1), /lỗi 503/);
      assert.equal(calls, 2);
    }
  });
  test("GEMINI_FALLBACK_MODEL: không đặt = gemini-3.1-flash-lite; 'none' / rỗng = tắt", () => {
    assert.equal(fallbackModel(undefined), "gemini-3.1-flash-lite");
    assert.equal(fallbackModel("none"), null);
    assert.equal(fallbackModel(" "), null);
    assert.equal(fallbackModel("gemini-3.5-flash"), "gemini-3.5-flash");
  });
});

describe("restoreLatexEscapes", () => {
  test("JSON có LaTeX một gạch chéo (\\text, \\frac, \\beta, \\rho, \\neq) → trả lại lệnh; chữ thường giữ nguyên", () => {
    // đúng như model trả (gặp thật 12/12/2026: "$6 ext{ dm}$")
    const raw = JSON.parse('{"a":"$6\\text{ dm}$ và $\\frac{1}{2}$, $\\beta$, $\\rho$, $x \\neq 1$","b":["$\\times$"],"n":3}');
    assert.equal(raw.a.includes("\t"), true); // xác nhận JSON.parse đã biến \t thành tab
    const r = restoreLatexEscapes(raw);
    assert.equal(r.a, "$6\\text{ dm}$ và $\\frac{1}{2}$, $\\beta$, $\\rho$, $x \\neq 1$");
    assert.deepEqual(r.b, ["$\\times$"]);
    assert.equal(r.n, 3);
    // xuống dòng / tab thật giữa câu không bị đổi
    assert.equal(restoreLatexEscapes("Bước 1.\nTính đạo hàm\t 2"), "Bước 1.\nTính đạo hàm\t 2");
  });
});
