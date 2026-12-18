/** Ảnh xem trước tức thì khi chọn ảnh nộp bài chữa: đọc ảnh nhỏ nhúng sẵn trong JPEG (EXIF IFD1) */
import { test } from "node:test";
import assert from "node:assert/strict";
import { findExifThumbnail, orientationDegrees, readExifThumbnail } from "@/lib/exif-thumb";
import { createLimiter } from "@/lib/limit";

const THUMB = [0xff, 0xd8, 0xff, 0xdb, 1, 2, 3, 4, 0xff, 0xd9];

/** JPEG tối giản: SOI + APP1 Exif (IFD0: hướng xoay, IFD1: vị trí ảnh nhỏ) + ảnh nhỏ + SOS */
function jpegWithExif({ orientation = 6, littleEndian = true, withThumb = true, otherSegmentFirst = false } = {}): Uint8Array<ArrayBuffer> {
  const tiff: number[] = [];
  const u16 = (n: number) => (littleEndian ? [n & 0xff, n >> 8] : [n >> 8, n & 0xff]);
  const u32 = (n: number) =>
    littleEndian ? [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, n >>> 24] : [n >>> 24, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
  const entry = (tag: number, type: number, value: number) =>
    type === 3 ? [...u16(tag), ...u16(type), ...u32(1), ...u16(value), 0, 0] : [...u16(tag), ...u16(type), ...u32(1), ...u32(value)];
  const ifd0At = 8;
  const ifd1At = ifd0At + 2 + 12 + 4;
  const thumbAt = ifd1At + 2 + 24 + 4;
  tiff.push(...(littleEndian ? [0x49, 0x49] : [0x4d, 0x4d]), ...u16(42), ...u32(ifd0At));
  tiff.push(...u16(1), ...entry(0x0112, 3, orientation), ...u32(withThumb ? ifd1At : 0));
  tiff.push(...u16(2), ...entry(0x0201, 4, thumbAt), ...entry(0x0202, 4, THUMB.length), ...u32(0));
  tiff.push(...THUMB);
  const exif = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
  const app1 = [0xff, 0xe1, (exif.length + 2) >> 8, (exif.length + 2) & 0xff, ...exif];
  const app0 = [0xff, 0xe0, 0, 4, 0x4a, 0x46];
  return new Uint8Array([0xff, 0xd8, ...(otherSegmentFirst ? app0 : []), ...app1, 0xff, 0xda, 0, 2, 9, 9, 9]);
}
const buf = (u: Uint8Array) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;

test("đọc vị trí ảnh nhỏ + hướng xoay (little / big endian, có đoạn APP0 trước)", () => {
  for (const littleEndian of [true, false]) {
    const bytes = jpegWithExif({ littleEndian, otherSegmentFirst: !littleEndian });
    const loc = findExifThumbnail(buf(bytes));
    assert.ok(loc, `không thấy ảnh nhỏ (littleEndian=${littleEndian})`);
    assert.equal(loc.orientation, 6);
    assert.deepEqual([...bytes.slice(loc.start, loc.start + loc.length)], THUMB);
  }
});

test("không có ảnh nhỏ / không phải JPEG / tệp cụt → null, không ném lỗi", () => {
  assert.equal(findExifThumbnail(buf(jpegWithExif({ withThumb: false }))), null);
  assert.equal(findExifThumbnail(buf(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]))), null);
  const full = jpegWithExif();
  for (const cut of [3, 12, 30, 60]) assert.equal(findExifThumbnail(buf(full.slice(0, cut))), null, `cắt ${cut} byte`);
  assert.equal(findExifThumbnail(new ArrayBuffer(0)), null);
});

test("góc xoay CSS theo hướng EXIF", () => {
  assert.equal(orientationDegrees(1), 0);
  assert.equal(orientationDegrees(3), 180);
  assert.equal(orientationDegrees(6), 90);
  assert.equal(orientationDegrees(8), -90);
});

test("readExifThumbnail: trả Blob ảnh nhỏ + góc; tệp PNG thì bỏ qua", async () => {
  const file = new File([jpegWithExif({ orientation: 8 })], "IMG_1.jpg", { type: "image/jpeg" });
  const r = await readExifThumbnail(file);
  assert.ok(r);
  assert.equal(r.rotate, -90);
  assert.equal(r.blob.type, "image/jpeg");
  assert.deepEqual([...new Uint8Array(await r.blob.arrayBuffer())], THUMB);
  // Android hay để type rỗng → nhận theo đuôi tên
  assert.ok(await readExifThumbnail(new File([jpegWithExif()], "anh.JPG", { type: "" })));
  assert.equal(await readExifThumbnail(new File([jpegWithExif()], "anh.png", { type: "image/png" })), null);
});

test("giới hạn đồng thời: tối đa 3 việc một lúc, việc lỗi không chặn việc sau", async () => {
  const limit = createLimiter(3);
  let running = 0;
  let peak = 0;
  const job = (i: number) => async () => {
    running++;
    peak = Math.max(peak, running);
    await new Promise((r) => setTimeout(r, 5 + (i % 3) * 5));
    running--;
    if (i === 2) throw new Error("lỗi 2");
    return i;
  };
  const results = await Promise.allSettled(Array.from({ length: 8 }, (_, i) => limit(job(i))));
  assert.equal(peak, 3);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 7);
  assert.equal(results[2].status, "rejected");
});
