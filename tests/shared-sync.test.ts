/**
 * mobile/src/shared/*.ts là bản chép của shared/*.ts (app đóng gói độc lập). Sửa ở web mà quên
 * `cd mobile && npm run sync-shared` thì app hiểu lệch hợp đồng API → test này báo ngay.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { test } from "node:test";

test("mobile/src/shared khớp với shared/ (chạy `cd mobile && npm run sync-shared` nếu lệch)", () => {
  const r = spawnSync(process.execPath, [path.join(process.cwd(), "mobile/scripts/sync-shared.mjs"), "--check"], { encoding: "utf8" });
  assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
});
