/**
 * Hướng dẫn trong cảnh (lib/world/factory/tutorial.ts — D1): chọn đúng bài theo màn / công cụ, tiến bước theo việc người chơi làm,
 * không xả nhiều bài trong Thế giới mở, mọi công cụ của mọi màn đều có bài giới thiệu, bản lưu đọc an toàn.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { KIND } from "@/lib/world/factory/defs";
import { ALL_BY_ID, ALL_LEVELS, isLevel2 } from "@/lib/world/factory/levels2";
import { WORLD_SPEC } from "@/lib/world/factory/world/spec";
import { EMPTY_SNAP, TUTORIALS, TUT_BY_ID, parseTutSave, pickTutorial, startTool, stepAt, tutorialOfTool, type TutSnap } from "@/lib/world/factory/tutorial";

const snap = (o: Partial<TutSnap>): TutSnap => ({ ...EMPTY_SNAP, ...o });
/** bảng ô nhỏ: "x,y" → [kind, dir] */
const cells = (m: Record<string, [number, number]>) => (x: number, y: number) => {
  const c = m[`${x},${y}`];
  return c ? { kind: c[0], dir: c[1], locked: false } : null;
};

test("màn 1 lần đầu: dự đoán → xoay ô ngược → chọn Băng → lấp hai ô (bóng ma) → Chấm; đã có sao thì không chạy", () => {
  const base = snap({ level: "first", tools: ["belt"], hasPredict: true, predictOpen: true, cell: cells({ "4,3": [KIND.BELT, 2] }) });
  const t = pickTutorial(base, new Set());
  assert.equal(t?.id, "basics");
  assert.equal(pickTutorial({ ...base, stars: 1 }, new Set()), null, "đã qua màn 1 → không dạy lại");
  const b = t!;
  assert.equal(b.steps[stepAt(b, 0, base, base)].id, "predict");
  const s1 = { ...base, predict: "12" };
  assert.equal(b.steps[stepAt(b, 0, s1, base)].id, "reverse");
  const s2 = { ...s1, cell: cells({ "4,3": [KIND.BELT, 0] }) };
  assert.equal(b.steps[stepAt(b, 1, s2, base)].id, "pick");
  const s3 = { ...s2, tool: "belt" };
  const i3 = stepAt(b, 2, s3, base);
  assert.equal(b.steps[i3].id, "fill");
  assert.deepEqual(b.steps[i3].target, { ghost: [[6, 3], [7, 3]], dir: 0 });
  const s4 = { ...s3, cell: cells({ "4,3": [KIND.BELT, 0], "6,3": [KIND.BELT, 0], "7,3": [KIND.BELT, 0] }) };
  assert.equal(b.steps[stepAt(b, 3, s4, base)].id, "grade");
  assert.equal(stepAt(b, 4, { ...s4, phase: "measure" }, base), b.steps.length, "bấm Chấm → xong");
  // màn không có câu dự đoán: bỏ bước dự đoán
  assert.equal(b.steps[stepAt(b, 0, { ...base, hasPredict: false }, base)].id, "reverse");
});

test("chơi thử mù 1/12: màn 1 lần đầu cầm Xem (chạm băng ngược mở thẻ Xoay, không bắt đầu nối băng); bước cuối gọi đúng nút Đo", () => {
  const first = ALL_BY_ID.first;
  assert.ok(first && first.tools.includes("belt"));
  assert.equal(startTool("first", first.tools, 0), "view", "lần đầu: bước 2 cần chạm vào băng có sẵn → phải cầm Xem");
  assert.equal(startTool("first", first.tools, 3), "belt", "đã qua (không còn hướng dẫn): cầm Băng như mọi màn");
  for (const l of ALL_LEVELS) {
    if (l.id === "first") continue;
    assert.equal(startTool(l.id, l.tools, 0), l.tools.includes("belt") ? "belt" : (l.tools[0] ?? "view"), l.id);
  }
  // bước "Chọn Băng" chỉ có nghĩa khi lúc vào chưa cầm Băng
  const b = TUT_BY_ID.get("basics")!;
  const base = snap({ level: "first", tools: first.tools, tool: startTool("first", first.tools, 0), cell: cells({ "4,3": [KIND.BELT, 0] }) });
  assert.equal(b.steps[stepAt(b, 0, { ...base, predictOpen: false }, base)].id, "pick");
  // màn 1 không phải màn lớp 2 → nút ghi "Đo" / "Measure" (FactoryUi), chữ hướng dẫn phải gọi đúng tên đó
  assert.equal(isLevel2(first), false);
  const grade = b.steps.find((s) => s.id === "grade")!;
  assert.match(grade.text.vi, /Bấm Đo\b/);
  assert.match(grade.text.en, /Press Measure\b/);
});

test("công cụ mới: bộ chia — chọn ở hotbar rồi đặt (đếm so với lúc bắt đầu, không tính công trình có sẵn)", () => {
  const base = snap({ level: "split", tools: ["belt", "split"], placed: { belt: 3, split: 1 } });
  const t = pickTutorial(base, new Set(["basics"]));
  assert.equal(t?.id, "t-split");
  assert.equal(stepAt(t!, 0, base, base), 0);
  const held = { ...base, tool: "split" };
  assert.equal(stepAt(t!, 0, held, base), 1, "cầm bộ chia → bước đặt");
  assert.equal(stepAt(t!, 1, held, base), 1, "bộ chia có sẵn từ trước không tính");
  assert.equal(stepAt(t!, 1, { ...held, placed: { belt: 3, split: 2 } }, base), t!.steps.length);
});

test("tay gắp: bước xoay chỉ xong khi đã xoay thêm sau lúc bắt đầu; điện: bước lưới chỉ xong khi bật lớp điện", () => {
  const ins = TUT_BY_ID.get("t-ins")!;
  const b = snap({ level: "slots", tools: ["belt", "split", "inserter"], dirTurns: 5 });
  const placed = { ...b, tool: "inserter", placed: { inserter: 1 } };
  assert.equal(ins.steps[stepAt(ins, 0, placed, b)].id, "turn");
  assert.equal(stepAt(ins, 2, { ...placed, dirTurns: 6 }, b), ins.steps.length);
  const pw = TUT_BY_ID.get("t-power")!;
  const p0 = snap({ level: "wires", tools: ["pole"] });
  assert.equal(pickTutorial(p0, new Set(["basics"]))?.id, "t-power", "màn chỉ có cột vẫn mở bài Điện");
  const p1 = { ...p0, tool: "pole", placed: { pole: 1 } };
  assert.equal(pw.steps[stepAt(pw, 0, p1, p0)].id, "grid");
  assert.equal(stepAt(pw, 2, { ...p1, power: true }, p0), pw.steps.length);
});

test("ưu tiên + đã xem + tắt: màn có nhiều công cụ mới chạy lần lượt, tắt thì không chạy gì", () => {
  const s = snap({ level: "membrane", tools: ["belt", "split", "filterInserter", "tunnel", "bridge", "pole", "seal"] });
  const seen = new Set<string>(["basics"]);
  const order: string[] = [];
  for (let k = 0; k < 10; k++) {
    const t = pickTutorial(s, seen);
    if (!t) break;
    order.push(t.id);
    seen.add(t.id);
  }
  assert.deepEqual(order, ["t-split", "t-machine", "t-filter", "t-cross", "t-power"]);
  assert.equal(pickTutorial(s, new Set(), true), null);
});

test("Thế giới mở: bài thế giới trước; bài công cụ chỉ khi CẦM công cụ đó (không xả cả chục bài)", () => {
  const w = { scouted: 1, ops: 0, active: 0, frames: 400, hazards: true, alerts: 0, b1tab: "alerts" };
  const s = snap({ level: "world", tools: WORLD_SPEC.tools, world: w });
  assert.equal(pickTutorial(s, new Set())?.id, "world");
  assert.equal(pickTutorial(s, new Set(["world"])), null, "không cầm gì, chưa có cảnh báo → yên");
  assert.equal(pickTutorial({ ...s, tool: "inserter" }, new Set(["world"]))?.id, "t-ins");
  assert.equal(pickTutorial({ ...s, world: { ...w, alerts: 1 } }, new Set(["world"]))?.id, "b1", "cảnh báo đầu tiên → bài Thế giới phản ứng");
  const t = TUT_BY_ID.get("world")!;
  const opened = { ...s, term: "map" };
  assert.equal(t.steps[stepAt(t, 0, opened, s)].id, "scout");
  const scouted = { ...opened, world: { ...w, ops: 1 } };
  assert.equal(t.steps[stepAt(t, 1, scouted, s)].id, "drill");
  const drilled = { ...scouted, placed: { source: 1 } };
  assert.equal(t.steps[stepAt(t, 2, drilled, s)].id, "board");
  const took = { ...drilled, term: "board", world: { ...w, ops: 1, active: 1 } };
  const i = stepAt(t, 3, took, s);
  assert.equal(t.steps[i].id, "grow", "bước đọc dừng chờ nút Tiếp");
  assert.equal(stepAt(t, i, took, s), i);
  // Hoà bình (không thiên tai): bỏ bước dựng tháp phòng hộ
  const b1 = TUT_BY_ID.get("b1")!;
  const calm = { ...s, world: { ...w, hazards: false }, term: "b1" };
  assert.equal(b1.steps[stepAt(b1, 0, calm, calm)].id, "mkt");
});

test("hộp kính: bốn lớp theo thứ tự, mỗi lớp mở là qua bước", () => {
  const g = TUT_BY_ID.get("glass")!;
  const s = snap({ glass: { layer: 0 } });
  assert.equal(pickTutorial(s, new Set())?.id, "glass");
  assert.equal(stepAt(g, 0, s, s), 0, "bước đầu là bước đọc");
  assert.equal(g.steps[stepAt(g, 1, s, s)].id, "l1");
  assert.equal(g.steps[stepAt(g, 1, { ...s, glass: { layer: 2 } }, s)].id, "l3");
  assert.equal(stepAt(g, 1, { ...s, glass: { layer: 3 } }, s), g.steps.length);
});

test("mọi công cụ của mọi màn (và Thế giới mở) đều có bài giới thiệu; mỗi bài có đích chỉ vào cảnh / HUD ở bước đầu", () => {
  const all = new Set<string>([...ALL_LEVELS.flatMap((l) => l.tools as string[]), ...WORLD_SPEC.tools]);
  for (const tool of all) assert.ok(tutorialOfTool(tool), `công cụ ${tool} chưa có hướng dẫn`);
  for (const t of TUTORIALS) {
    assert.ok(t.steps.length >= 2, `${t.id}: ít nhất 2 bước`);
    assert.ok(t.steps.some((s) => s.target), `${t.id}: phải có ít nhất một bước chỉ vào cảnh / HUD`);
    for (const s of t.steps) {
      assert.ok(s.text.vi.length <= 110 && s.text.en.length <= 110, `${t.id}/${s.id}: câu hướng dẫn quá dài cho điện thoại`);
      assert.ok(s.ack || s.done, `${t.id}/${s.id}: bước phải có điều kiện xong hoặc nút Tiếp`);
    }
  }
});

test("bản lưu: đọc an toàn (rác / id lạ / trùng), giữ cờ tắt", () => {
  assert.deepEqual(parseTutSave(null), { seen: [], off: false });
  assert.deepEqual(parseTutSave("{oops"), { seen: [], off: false });
  assert.deepEqual(parseTutSave(JSON.stringify({ seen: ["basics", "basics", "nope", 3], off: true })), { seen: ["basics"], off: true });
});
