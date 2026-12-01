/**
 * Chấm đáp án (lib/answer-match.ts). 29/11/2026 thầy báo: đáp án "520/519,62" (2 đáp án đúng) mà học sinh ghi 519,62 vẫn bị Sai.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { checkAnswerMatch, checkSubQuestionCorrect, parseMathValue, shortAnswerOptions } from "@/lib/answer-match";

const SA = (given: string, key: string) => checkAnswerMatch(given, key, "SHORT_ANSWER");

describe("Trả lời ngắn nhiều đáp án đúng", () => {
  test('"520/519,62": ghi 520 hay 519,62 / 519.62 đều đúng; ghi số khác sai', () => {
    for (const g of ["520", "519,62", "519.62", " 519,62 "]) assert.equal(SA(g, "520/519,62"), true, g);
    for (const g of ["519", "1", "1,0007", ""]) assert.equal(SA(g, "520/519,62"), false, g);
  });
  test('ngăn bằng "|" hoặc từ 3 đáp án trở lên', () => {
    assert.equal(SA("7", "6|7"), true);
    assert.equal(SA("2", "1/2/3"), true);
    assert.deepEqual(shortAnswerOptions("520/519,62"), ["520", "519,62"]);
  });
  test('rà soát 01/12: toạ độ / khoảng có ";" không bị tách — "(1;2)" đúng, "2)" sai; "1 / 2" là phân số', () => {
    assert.equal(SA("(1;2)", "(1;2)"), true);
    assert.equal(SA("2)", "(1;2)"), false);
    assert.equal(SA("[-1;3]", "[-1;3]"), true);
    assert.equal(SA("3]", "[-1;3]"), false);
    assert.equal(SA("0,5", "1 / 2"), true);
    assert.equal(SA("1", "1 / 2"), false);
  });
  test('"1/2" vẫn là phân số: ghi 0,5 / 1/2 đúng; ghi 1 hay 2 sai', () => {
    assert.equal(SA("0,5", "1/2"), true);
    assert.equal(SA("1/2", "1/2"), true);
    assert.equal(SA("1", "1/2"), false);
    assert.equal(SA("2", "1/2"), false);
  });
  test("số thập phân: 0,50 = 0.5 = .5; -3 = -3,0", () => {
    assert.equal(parseMathValue("0,50"), "0.5");
    assert.equal(SA("0.5", "0,50"), true);
    assert.equal(SA(".5", "0,5"), true);
    assert.equal(SA("-3,0", "-3"), true);
    assert.equal(SA("3", "-3"), false);
  });
  test('"4PI/12,6": ghi 4pi, 4π, 4 pi, 12,6 đều đúng; 12,57 sai', () => {
    for (const g of ["4pi", "4π", "4 pi", "4PI", "12,6"]) assert.equal(SA(g, "4PI/12,6"), true, g);
    assert.equal(SA("12,57", "4PI/12,6"), false);
  });
  test("ý con trả lời ngắn trong câu nhóm cũng nhận nhiều đáp án", () => {
    assert.equal(checkSubQuestionCorrect("519,62", "520/519,62", "SHORT_ANSWER"), true);
    assert.equal(checkSubQuestionCorrect("đúng", "T", "TRUE_FALSE"), true);
  });
});

describe("Trắc nghiệm giữ nguyên cách chấm", () => {
  test("nhiều đáp án đúng A,D: chọn A hoặc A,D đúng; chọn B sai", () => {
    assert.equal(checkAnswerMatch("A", "A,D", "MULTIPLE_CHOICE"), true);
    assert.equal(checkAnswerMatch("d,a", "A,D", "MULTIPLE_CHOICE"), true);
    assert.equal(checkAnswerMatch("B", "A,D", "MULTIPLE_CHOICE"), false);
    assert.equal(checkAnswerMatch("C", "A|C", "MULTIPLE_CHOICE"), true);
  });
});

describe("Trang cũ sau deploy (29/11: thầy bấm Lưu cắt lời giải không có tác dụng)", async () => {
  const { isStaleDeployError } = await import("@/lib/stale-deploy-match");
  test("nhận ra lỗi server action không còn / tải chunk lỗi; lỗi thường thì không", () => {
    assert.equal(isStaleDeployError(new Error('Server Action "00eb01c4f8" was not found on the server.')), true);
    assert.equal(isStaleDeployError(new Error("Failed to find Server Action \"x\". This request might be from an older or newer deployment.")), true);
    assert.equal(isStaleDeployError(new Error("An unexpected response was received from the server.")), true);
    assert.equal(isStaleDeployError(Object.assign(new Error("Loading chunk 123 failed."), { name: "ChunkLoadError" })), true);
    assert.equal(isStaleDeployError(new Error("Không có quyền")), false);
    assert.equal(isStaleDeployError(undefined), false);
  });
});
