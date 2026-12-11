/** Nhận ra app "Thật dễ học Toán" (chế độ học sinh mở web trong WebView, PLAN-hoc-sinh.md) qua User-Agent */
import { test } from "node:test";
import assert from "node:assert/strict";
import { APP_UA_MARK, isAppUA } from "@/lib/app-ua";

test("isAppUA: chỉ nhận đuôi ThatDeHocToanApp/<phiên bản> mà app thêm vào", () => {
  assert.equal(APP_UA_MARK, "ThatDeHocToanApp");
  assert.equal(isAppUA("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 ThatDeHocToanApp/1.0.0"), true);
  assert.equal(isAppUA("Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36 ThatDeHocToanApp/1.0.0"), true);
  assert.equal(isAppUA("Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36"), false);
  assert.equal(isAppUA("ThatDeHocToanAppX"), false);
  assert.equal(isAppUA(""), false);
  assert.equal(isAppUA(null), false);
  assert.equal(isAppUA(undefined), false);
});
