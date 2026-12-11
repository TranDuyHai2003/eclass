/** Hồi quy 11/12/2026: bài nộp có tệp thiếu `name` (seed demo) làm sập trang Duyệt bài (`file.name.match`). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { attachmentName, isImageName } from "@/lib/attachment-name";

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
  for (const n of ["a.jpg", "B.JPEG", "c.png", "d.webp", "e.gif"]) assert.equal(isImageName(n), true, n);
  for (const n of ["a.pdf", "jpg", "Tệp đính kèm"]) assert.equal(isImageName(n), false, n);
});
