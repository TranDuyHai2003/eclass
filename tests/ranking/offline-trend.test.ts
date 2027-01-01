/** Đo em lên, xuống (lib/ranking/offline-trend.ts): hàm thuần, không cần DB. Mọi tên và số đều là giả. */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { classTrends, type TrendAttempt } from "@/lib/ranking/offline-trend";

const NOW = new Date("2027-01-01T12:00:00Z");
const day = (n: number) => new Date(NOW.getTime() - n * 86_400_000);
/** Mỗi em một dãy điểm, đề 1 cũ nhất, mỗi đề cách nhau 4 ngày; null = không làm */
const run = (scores: Record<string, (number | null)[]>, extra: TrendAttempt[] = []) => {
  const attempts = Object.entries(scores).flatMap(([studentId, list]) =>
    list.flatMap((score, i) => (score === null ? [] : [{ studentId, testId: `de${i + 1}`, score, at: day((list.length - i) * 4) }])),
  );
  return classTrends(Object.keys(scores), [...attempts, ...extra], NOW);
};
/** Bảy bạn học đều ở các mức 6 đến 9, cộng độ khó chung của từng đề */
const mates = (shift: number[]) =>
  Object.fromEntries([6, 6.5, 7, 7.5, 8, 8.5, 9].map((base, k) => [`ban${k}`, shift.map((d) => Math.min(10, base + d))]));
const EVEN = [0, 0, 0, 0, 0, 0, 0, 0];
const near = (a: number | null, b: number) => assert.ok(a !== null && Math.abs(a - b) < 0.05, `${a} khác ${b}`);

describe("Xu hướng của từng em", () => {
  test("em tụt, em lên, các bạn giữ mức", () => {
    const r = run({ ...mates(EVEN), tut: [8, 8, 8, 8, 8, 6, 6, 6], len: [5, 5, 5, 5, 5, 7, 7, 7] });
    assert.equal(r.get("tut")!.trend, "down");
    near(r.get("tut")!.change, -2);
    near(r.get("tut")!.usual, 8);
    assert.equal(r.get("len")!.trend, "up");
    near(r.get("len")!.change, 2);
    for (let k = 0; k < 7; k++) assert.equal(r.get(`ban${k}`)!.trend, "flat");
  });

  test("ba đề khó liền: cả lớp cùng tụt điểm thì không em nào bị coi là đi xuống", () => {
    const r = run(mates([0, 0, 0, 0, 0, -3, -3, -3]));
    for (const t of r.values()) {
      assert.equal(t.trend, "flat");
      near(t.change, 0);
    }
  });

  test("đề khó mà riêng một em tụt thêm thì vẫn thấy", () => {
    const r = run({ ...mates([0, 0, 0, 0, 0, -2, -2, -2]), tut: [8, 8, 8, 8, 8, 4, 4, 4] });
    assert.equal(r.get("tut")!.trend, "down");
    near(r.get("tut")!.change, -2);
  });

  test("em toàn 10: giữ mức khi đề dễ, đề khó hay đề thường", () => {
    for (const d of [0, 1, -3]) {
      const r = run({ ...mates([0, 0, 0, 0, 0, d, d, d]), muoi: [10, 10, 10, 10, 10, 10, 10, 10] });
      assert.equal(r.get("muoi")!.trend, "flat", `độ khó ${d}`);
      near(r.get("muoi")!.change, 0);
    }
  });

  test("một bài hỏng nặng chưa phải đi xuống (cần 2 trong 3 bài)", () => {
    const r = run({ ...mates(EVEN), mot: [8, 8, 8, 8, 8, 8, 8, 3] });
    assert.ok(r.get("mot")!.change! <= -1);
    assert.equal(r.get("mot")!.trend, "flat");
  });

  test("đúng mốc 1,0 điểm thì tính, dưới mốc thì không", () => {
    const r = run({ ...mates(EVEN), dung: [8, 8, 8, 8, 8, 7, 7, 7], gan: [8, 8, 8, 8, 8, 7.1, 7.1, 7.1] });
    assert.equal(r.get("dung")!.trend, "down");
    assert.equal(r.get("gan")!.trend, "flat");
  });
});

describe("Khi chưa đủ dữ liệu", () => {
  test("lớp ít bài: cả lớp chưa đủ bài", () => {
    for (const t of run(mates([0, 0, 0, 0, 0])).values()) {
      assert.equal(t.trend, "few");
      assert.equal(t.change, null);
    }
  });

  test("đề dưới 6 em làm thì không dùng", () => {
    const five = Object.fromEntries(Object.entries(mates(EVEN)).slice(0, 5));
    for (const t of run(five).values()) assert.deepEqual([t.trend, t.points.length], ["few", 0]);
    const r = run({ ...mates([...EVEN]), le: [8, 8, 8, 8, 8, 8, 8, 8] }, [{ studentId: "le", testId: "de-le", score: 0, at: day(1) }]);
    assert.equal(r.get("le")!.points.length, 8);
  });

  test("lấy lượt mới nhất của mỗi đề, bỏ bài ngoài 8 tuần", () => {
    const r = run({ ...mates(EVEN), em: [8, 8, 8, 8, 8, 8, 8, 2] }, [
      { studentId: "em", testId: "de8", score: 9, at: day(1) },
      { studentId: "em", testId: "de1", score: 0, at: day(50) },
    ]);
    assert.deepEqual(r.get("em")!.points.map((p) => p.raw), [8, 8, 8, 8, 8, 8, 8, 9]);
    const old = classTrends(["x"], [{ studentId: "x", testId: "t", score: 5, at: day(57) }], NOW);
    assert.equal(old.get("x")!.points.length, 0);
  });

  test("em nộp bù đề cũ sau đề mới: đo theo lúc em nộp; đề đầu chưa có độ khó thì bỏ", () => {
    const r = run({ ...mates([0, 0, 0, 0, -2, 0, 0, 0]), bu: [8, 8, 8, 8, null, 8, 8, 8], dau: [null, 8, 8, 8, 8, 8, 8, 8] }, [
      { studentId: "bu", testId: "de5", score: 6, at: day(1) },
      { studentId: "dau", testId: "de1", score: 2, at: day(1) },
    ]);
    assert.equal(r.get("bu")!.points.at(-1)!.testId, "de5");
    near(r.get("bu")!.points.at(-1)!.adjusted, 8);
    assert.equal(r.get("bu")!.trend, "flat");
    assert.equal(r.get("dau")!.points.at(-1)!.testId, "de8");
  });
});
