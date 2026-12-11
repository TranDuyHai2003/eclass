/** Hồi quy 11/12/2026: bài nộp có tệp thiếu `name` (seed demo) làm sập trang Duyệt bài (`file.name.match`). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { attachmentName, isImageName } from "@/lib/attachment-name";
import { isHeicFile, isHeicUrl, jpgName } from "@/lib/heic";

test("attachmentName: có name thì dùng name", () => {
  assert.equal(attachmentName({ name: "bai-lam.jpg", url: "https://cdn/x/abc.png" }), "bai-lam.jpg");
});
test("attachmentName: thiếu / rỗng name → lấy tên từ url (bỏ query, giải mã %)", () => {
  assert.equal(attachmentName({ url: "a.jpg" }), "a.jpg");
  assert.equal(attachmentName({ name: "  ", url: "https://cdn.teacherduc.me/images/x-homework_B%C3%A0i%201.png?v=2" }), "x-homework_Bài 1.png");
  assert.equal(attachmentName({ url: "https://cdn/x/%E0%A4%A.jpg" }), "%E0%A4%A.jpg"); // % hỏng → giữ nguyên
});
test("attachmentName: không có gì / null → chữ mặc định, không ném lỗi", () => {
  assert.equal(attachmentName({}), "Tệp đính kèm");
  assert.equal(attachmentName(null), "Tệp đính kèm");
  assert.equal(attachmentName("chuỗi lạ"), "Tệp đính kèm");
});
test("isImageName", () => {
  for (const n of ["a.jpg", "B.JPEG", "c.png", "d.webp", "e.gif", "f.heic", "G.HEIF"]) assert.equal(isImageName(n), true, n);
  for (const n of ["a.pdf", "jpg", "Tệp đính kèm"]) assert.equal(isImageName(n), false, n);
});

// Ảnh HEIC (11/12/2026): 130 ảnh / 16 bài trên prod tải nguyên .heic lên, Chrome không xem được
test("isHeicFile: theo MIME hoặc đuôi tên (Android hay để type rỗng)", () => {
  assert.equal(isHeicFile({ name: "IMG_1.HEIC", type: "" }), true);
  assert.equal(isHeicFile({ name: "anh", type: "image/heif" }), true);
  assert.equal(isHeicFile({ name: "x", type: "image/heic-sequence" }), true);
  assert.equal(isHeicFile({ name: "a.jpg", type: "image/jpeg" }), false);
  assert.equal(isHeicFile({ name: "heic.pdf", type: "application/pdf" }), false);
});
test("isHeicUrl: bỏ query/hash, không phân biệt hoa thường", () => {
  assert.equal(isHeicUrl("https://cdn.teacherduc.me/file/b/images/x-homework-img2026.heic"), true);
  assert.equal(isHeicUrl("https://cdn/x/A.HEIF?v=1#z"), true);
  assert.equal(isHeicUrl("https://cdn/x/heic.jpg"), false);
  assert.equal(isHeicUrl(undefined), false);
});
test("jpgName: đổi đuôi .heic/.heif sang .jpg", () => {
  assert.equal(jpgName("IMG_1.HEIC"), "IMG_1.jpg");
  assert.equal(jpgName("bai lam.heif"), "bai lam.jpg");
  assert.equal(jpgName(".heic"), "anh.jpg");
});
