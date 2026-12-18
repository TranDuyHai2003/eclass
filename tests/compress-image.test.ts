/** Nén ảnh trước khi nộp BTVN — 18/12/2026 Chrome điện thoại sập tab khi nén nhiều ảnh lớn cùng lúc */
import { test } from "node:test";
import assert from "node:assert/strict";
import { canKeepOriginal, MAX_BYTES, runOneAtATime, targetSize, toJpgName } from "@/lib/compressImage";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

test("hàng đợi: nhiều ảnh gọi cùng lúc vẫn chỉ nén một ảnh mỗi lúc, giữ thứ tự", async () => {
  let running = 0;
  let maxRunning = 0;
  const order: number[] = [];
  const job = (i: number, ms: number) => async () => {
    running++;
    maxRunning = Math.max(maxRunning, running);
    await sleep(ms);
    order.push(i);
    running--;
    return i;
  };
  const results = await Promise.all([runOneAtATime(job(1, 30)), runOneAtATime(job(2, 5)), runOneAtATime(job(3, 10))]);
  assert.deepEqual(results, [1, 2, 3]);
  assert.deepEqual(order, [1, 2, 3]);
  assert.equal(maxRunning, 1);
});

test("hàng đợi: ảnh trước lỗi thì ảnh sau vẫn được nén", async () => {
  const failed = runOneAtATime(async () => {
    throw new Error("hỏng");
  });
  const next = runOneAtATime(async () => "ok");
  await assert.rejects(failed, /hỏng/);
  assert.equal(await next, "ok");
});

test("thu nhỏ: cạnh dài về 1600, giữ tỉ lệ, không phóng to ảnh nhỏ", () => {
  assert.deepEqual(targetSize(4000, 3000), { width: 1600, height: 1200 });
  assert.deepEqual(targetSize(3000, 4000), { width: 1200, height: 1600 });
  assert.deepEqual(targetSize(8160, 6120), { width: 1600, height: 1200 });
  assert.deepEqual(targetSize(800, 600), { width: 800, height: 600 });
  assert.deepEqual(targetSize(20000, 10), { width: 1600, height: 1 });
});

test("tên tệp sau khi đổi sang JPEG", () => {
  assert.equal(toJpgName("bai.png"), "bai.jpg");
  assert.equal(toJpgName("IMG_1.JPEG"), "IMG_1.JPEG");
  assert.equal(toJpgName("CamScanner 18-12-26 12.28_1.jpeg"), "CamScanner 18-12-26 12.28_1.jpeg");
  assert.equal(toJpgName("anh.webp"), "anh.jpg");
  assert.equal(toJpgName("khong-duoi"), "khong-duoi.jpg");
  assert.equal(toJpgName(".png"), "anh.jpg");
});

test("ảnh đã nhỏ (≤500KB, JPEG/PNG/WebP) gửi nguyên, không giải mã", () => {
  assert.equal(canKeepOriginal({ size: MAX_BYTES, type: "image/jpeg" }), true);
  assert.equal(canKeepOriginal({ size: 200 * 1024, type: "image/png" }), true);
  assert.equal(canKeepOriginal({ size: MAX_BYTES + 1, type: "image/jpeg" }), false);
  assert.equal(canKeepOriginal({ size: 100 * 1024, type: "image/bmp" }), false);
});
