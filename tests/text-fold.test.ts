/** Tìm kiếm không dấu (02/12/2026 thầy: "Thành" thì gõ "thanh" cũng ra) */
import { test } from "node:test";
import assert from "node:assert/strict";
import { foldText, matchesQuery } from "@/lib/text-fold";

test("gõ không dấu / viết hoa / đ vẫn khớp", () => {
  assert.equal(matchesQuery("Nguyễn Thành Long", "thanh"), true);
  assert.equal(matchesQuery("Nguyễn Thành Long", "THANH long"), true);
  assert.equal(matchesQuery("ĐẠO HÀM", "dao ham"), true);
  assert.equal(matchesQuery("Phương trình mặt phẳng", "mat phang phuong"), true, "không cần đúng thứ tự");
  assert.equal(matchesQuery("Phương trình mặt phẳng", "mat cau"), false);
  assert.equal(matchesQuery("abc", "   "), false);
  assert.equal(foldText("  Đỗ   Minh  Đức "), "do minh duc");
});
