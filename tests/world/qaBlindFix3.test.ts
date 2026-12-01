/**
 * Hồi quy "Đợt 3 — nhà máy màn 4–24" sau CHƠI THỬ MÙ (docs/ai-reviews/qa-blind/REPORT.md).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { KIND } from "@/lib/world/factory/defs";
import { checkPair } from "@/lib/world/factory/crossing";
import { pairMirror } from "@/components/world/factory/pairMirror";
import { laneHintOn, laneStackW, laneTabsFit } from "@/components/world/factory/ui/laneLogic";
import { EMPTY_SNAP, TUT_BY_ID, stepAt, type TutSnap } from "@/lib/world/factory/tutorial";

/** gương lưới tối thiểu như màn 8 (vai đá giữa hai bãi): lưới 12×5, cột 4–6 là đá cao 1 */
function fakeShoulder() {
  const W = 12;
  const H = 5;
  const height = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 4; x <= 6; x++) height[y * W + x] = 1;
  return pairMirror({ W, H, land: new Uint8Array(W * H).fill(1), height, tflags: new Uint8Array(W * H), grid: [] });
}

test("F12 màn 8: chạm miệng hầm không làm sập thế giới — gương lưới có `at` (lõi lưới theo trang đọc mảng qua sim.at)", () => {
  const a = fakeShoulder();
  assert.equal(a.at(17), 17, "lưới đặc: chỉ số mảng = ô logic");
  // trước: TypeError "sim.at is not a function" ném ra trong checkPair → ranh giới lỗi của thế giới bắt → "Thế giới vừa bị gián đoạn"
  assert.doesNotThrow(() => checkPair(a, KIND.TUNNEL, 3, 2, 0, 4));
  assert.equal(checkPair(a, KIND.TUNNEL, 3, 2, 0, 4).ok, true, "hầm từ ô (3, 2) qua vai đá ra ô (7, 2) hợp lệ");
  assert.equal(checkPair(a, KIND.TUNNEL, 3, 2, 0, 2).ok, false, "miệng ra nằm TRÊN đá thì không hợp lệ");
  assert.equal(checkPair(a, KIND.BRIDGE, 3, 2, 0, 4).ok, false, "cầu không vượt được đá cao hơn mặt cầu");
});

test("F13 màn 4: bước \"Bấm Xoay (R)\" của bài Tay gắp không treo khi người chơi đặt đúng hướng ngay — đặt thêm tay là xong", () => {
  const ins = TUT_BY_ID.get("t-ins")!;
  const b: TutSnap = { ...EMPTY_SNAP, level: "slots", tools: ["belt", "split", "inserter"], dirTurns: 0 };
  const one = { ...b, tool: "inserter", placed: { inserter: 1 } };
  assert.equal(ins.steps[stepAt(ins, 0, one, b)].id, "turn", "mới đặt 1 tay: còn bước xoay");
  const three = { ...one, placed: { inserter: 3 } };
  assert.equal(stepAt(ins, 0, three, b), ins.steps.length, "đặt 3 tay đúng hướng (không xoay): bài xong, không theo sang màn 5");
  assert.equal(stepAt(ins, 0, { ...one, dirTurns: 1 }, b), ins.steps.length, "xoay vẫn là cách qua bước");
});

test("PLAN lượt 5 còn mở: 3 tab chờ ở hàng cuối khe 280 px — nhãn xếp DƯỚI biểu tượng thay vì mất chữ", () => {
  // bề ngang nhãn ngang = 52 + chữ 12 px: "Cảnh báo" ~56, "Công cụ" ~52, "Hướng dẫn" ~66
  const full = [108, 104, 118];
  assert.ok(full.reduce((a, w) => a + w, 0) + 12 > 280, "nhãn ngang không vừa 280 px");
  assert.equal(laneTabsFit(full, 280), "stack");
  assert.ok(full.reduce((a, w) => a + laneStackW(w), 0) + 12 <= 280);
  assert.equal(laneTabsFit(full, 400), "label", "đủ chỗ: nhãn ngang");
  assert.equal(laneTabsFit(full, 150), "icon", "quá hẹp: chỉ biểu tượng");
  assert.equal(laneStackW(52), 44, "tab không chữ vẫn ≥ 44 px (ô chạm)");
});

test("PLAN lượt 5 còn mở: gợi ý nhãn lần đầu không chiếm hàng cuối khe khi thẻ công trình đang hiện (nút Thước băng không khuất)", () => {
  assert.equal(laneHintOn(true, "info"), false);
  assert.equal(laneHintOn(true, "coach"), true);
  assert.equal(laneHintOn(true, null), true);
  assert.equal(laneHintOn(false, "alert"), false);
});

const read = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");

test("preflight cỡ chữ (PLAN lượt 5): ô bánh xe máy tính + nút CHẤM / ĐO có font-size !important; ui7.css được nạp", () => {
  const css = read("components/world/factory/ui/ui7.css");
  assert.match(css, /\.w-hb__wi \{ font-size: 11px !important/);
  assert.match(css, /\.w-fc__btn--go \{ font-size: 15px !important/);
  assert.match(css, /\.w-fc__btn--go \{ font-size: 12\.5px !important/);
  assert.match(read("components/world/factory/FactoryUi.tsx"), /import "\.\/ui\/ui7\.css"/);
});

test("thẻ kết quả có tab: hàng tiêu đề xuống dòng (tab không trượt dưới nút ✕); nút rời nhà máy không dùng dấu ‹", () => {
  assert.match(read("components/world/factory/ui/ui7.css"), /w-fc__card--tabs > h3 \{ flex-wrap: wrap/);
  const ui = read("components/world/factory/FactoryUi.tsx");
  assert.doesNotMatch(ui, /ChevronLeft/);
  assert.match(ui, /w-fc__lvlcaret/);
});
