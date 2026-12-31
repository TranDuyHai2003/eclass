import { test } from "node:test";
import assert from "node:assert/strict";
import { isAnswered, isContinuous, kindOf, missingParts, partTitle } from "../lib/answer-sheet";

const q = (id: string, type = "MULTIPLE_CHOICE", subs = 0) => ({ id, type, subQuestions: Array.from({ length: subs }, (_, i) => ({ id: `${id}${i}` })) });

test("câu đúng sai: đủ bốn ý mới là xong, thiếu thì chỉ đúng ý còn trống", () => {
  const g = q("g", "MULTIPLE_CHOICE_GROUP", 4);
  assert.equal(isAnswered(g, undefined), false);
  assert.equal(isAnswered(g, { g0: "T", g1: "F", g2: "T" }), false);
  assert.deepEqual(missingParts(g, { g0: "T", g2: "T" }), ["b", "d"]);
  assert.equal(isAnswered(g, { g0: "T", g1: "F", g2: "T", g3: "F" }), true);
  // Xoá chọn để lại chuỗi rỗng → coi như chưa làm, không phải làm dở
  assert.deepEqual(missingParts(g, { g0: "", g1: "", g2: "", g3: "" }), []);
  assert.equal(isAnswered(g, { g0: "", g1: "", g2: "", g3: "" }), false);
});

test("câu chọn, câu trả lời ngắn: chuỗi trống là chưa làm", () => {
  assert.equal(isAnswered(q("a"), "B"), true);
  assert.equal(isAnswered(q("a"), ""), false);
  assert.equal(isAnswered(q("s", "SHORT_ANSWER"), "  "), false);
  assert.equal(kindOf({ type: " mcq " }), "choice");
});

test("tên phần: tách số phần, không có tên thì gọi theo loại câu", () => {
  assert.deepEqual(partTitle("Dạng 2: Mặt phẳng và mặt cầu", 1, [q("a")]), { short: "Dạng 2", title: "Mặt phẳng và mặt cầu" });
  assert.deepEqual(partTitle("PHẦN II", 1, [q("a", "MULTIPLE_CHOICE_GROUP", 4)]), { short: "Phần II", title: "Đúng sai" });
  assert.deepEqual(partTitle("Phần 3", 2, [q("a", "SHORT_ANSWER")]), { short: "Phần 3", title: "Trả lời ngắn" });
  assert.deepEqual(partTitle("Phần vận dụng", 0, [q("a")]), { short: "Phần 1", title: "Phần vận dụng" });
  assert.deepEqual(partTitle("", 0, [q("a"), q("b", "ESSAY")]), { short: "Phần 1", title: "Bài tập" });
});

test("số câu theo đúng đề: đánh liền hay đánh lại từ 1", () => {
  const s = (name: string) => [{ name: `${name} 1`, questions: [q("a"), q("b")] }, { name: `${name} 2`, questions: [q("c"), q("d")] }];
  assert.equal(isContinuous(s("Phần"), { c: "Câu 3", d: "Câu 4" }), true);
  assert.equal(isContinuous(s("Dạng"), { c: "Câu 1", d: "Câu 2" }), false);
  assert.equal(isContinuous(s("Phần"), {}), false);
  assert.equal(isContinuous(s("Dạng"), {}), true);
  assert.equal(isContinuous([{ name: "Dạng 1", questions: [q("a")] }], {}), false);
});
