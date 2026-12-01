/**
 * Hồi quy cho các lỗi NHÀ MÁY còn mở sau lượt CHƠI THỬ MÙ 1/12 (docs/ai-reviews/qa-blind/REPORT.md): F7 (hướng dẫn che nửa trái,
 * nuốt chạm, hiện liên tiếp), F8 (sà lan đặt lên luồng chỉ báo "Ô đã có công trình"), F11 (thẻ kết quả màn 3 phải cuộn mà không có
 * dấu hiệu) + lỗi nhỏ (tên phím trên màn cảm ứng, tên công cụ hai nguồn, chữ hotbar 9 px, ✕ đè ô "Vật liệu").
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { LEVEL2_BY_ID, buildSim } from "@/lib/world/factory/levels2";
import { beltPath, strokeCmds } from "@/lib/world/factory/levels";
import { DX, DY, KIND, TER } from "@/lib/world/factory/defs";
import { bargeSpots } from "@/lib/world/factory/placeHint";
import { TOOL_NAMES } from "@/lib/world/factory/toolNames";
import {
  EMPTY_SNAP,
  NO_PACE,
  TUTORIALS,
  TUT_BY_ID,
  TUT_REST_DONE_MS,
  TUT_REST_SKIP_MS,
  TUT_STEP_GAP_MS,
  bargeTargets,
  pickTutorial,
  stepTarget,
  stepText,
  tutRest,
  type TutSnap,
} from "@/lib/world/factory/tutorial";

const read = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");

/** màn 22 sau khi kéo luồng ngang vịnh (hàng 4, cột 6…21) — như QA làm bằng chạm */
function bay22() {
  const spec = LEVEL2_BY_ID.bargeclock;
  assert.ok(spec);
  const sim = buildSim(spec);
  for (const c of strokeCmds("lane", beltPath(6, 4, 21, 4, 0))) assert.equal(sim.setup(c).ok, true);
  const W = sim.W;
  const H = sim.H;
  const water = (c: number) => !!(sim.tflags[sim.at(c)] & TER.WATER);
  const kindAt = (c: number) => {
    const e = sim.entAt(c % W, Math.floor(c / W));
    return e < 0 ? -1 : sim.kind[e];
  };
  return { spec, sim, W, H, water, kindAt };
}

test("F8: ô gợi ý đặt sà lan = ô nước TRỐNG có luồng / bến / đèn kề cạnh; đặt ở đó lõi nhận, đặt lên luồng lõi từ chối", () => {
  const { sim, W, H, water, kindAt } = bay22();
  const spots = bargeSpots(W, H, water, kindAt);
  assert.ok(spots.length >= 16, `đủ ô gợi ý dọc luồng (${spots.length})`);
  for (const c of spots) {
    const x = c % W;
    const y = Math.floor(c / W);
    assert.ok(water(c), `ô ${x},${y} là nước`);
    assert.equal(kindAt(c), -1, `ô ${x},${y} trống`);
    const nb = [0, 1, 2, 3].map((d) => [x + DX[d], y + DY[d]]).filter(([a, b]) => a >= 0 && b >= 0 && a < W && b < H);
    assert.ok(
      nb.some(([a, b]) => [KIND.LANE, KIND.DOCK, KIND.SIGNAL].includes(kindAt(b * W + a) as 18 | 19 | 20)),
      `ô ${x},${y} sát luồng / bến / đèn`,
    );
  }
  // ngay trên / dưới luồng (6, 3) / (6, 5) là chỗ đặt; chính ô luồng (6, 4) thì không
  assert.ok(spots.includes(3 * W + 6) || spots.includes(5 * W + 6));
  assert.ok(!spots.includes(4 * W + 6));
  // lõi: đặt sà lan lên luồng → "occupied" (lỗi QA gặp); đặt ở ô gợi ý → nhận
  const onLane = sim.setup({ k: "place", x: 6, y: 4, kind: KIND.BARGE, dir: 0 });
  assert.equal(onLane.ok, false);
  assert.equal(onLane.err, "occupied");
  const c0 = spots[0];
  assert.equal(sim.setup({ k: "place", x: c0 % W, y: Math.floor(c0 / W), kind: KIND.BARGE, dir: 0 }).ok, true);
  // ô vừa có sà lan không còn là chỗ gợi ý
  assert.ok(!bargeSpots(W, H, water, kindAt).includes(c0));
});

test("F8: hướng dẫn 'Luồng và sà lan' — đang cầm Sà lan thì chỉ thẳng các ô đặt được trong cảnh (không chỉ chữ)", () => {
  const { W, H, water, kindAt } = bay22();
  const snap: TutSnap = {
    ...EMPTY_SNAP,
    level: "bargeclock",
    tools: LEVEL2_BY_ID.bargeclock.tools,
    tool: "barge",
    W,
    H,
    cell: (x, y) => {
      const k = kindAt(y * W + x);
      return k < 0 ? null : { kind: k, dir: 0, locked: false };
    },
    water: (x, y) => water(y * W + x),
  };
  const step = TUT_BY_ID.get("t-water")!.steps.find((s) => s.id === "barge")!;
  const t = stepTarget(step, snap);
  assert.ok(t && "spots" in t, "đích là các ô trong cảnh");
  assert.deepEqual(
    t.spots.map(([x, y]) => y * W + x),
    bargeTargets(snap).map(([x, y]) => y * W + x),
  );
  // chưa cầm sà lan → chỉ ô hotbar
  assert.deepEqual(stepTarget(step, { ...snap, tool: "lane" }), { ui: "tool:barge" });
  // chữ gọi đúng tên công cụ trên hotbar
  assert.match(step.text.vi, new RegExp(TOOL_NAMES.barge.vi));
});

test("F7: nhịp nghỉ — xong bài nghỉ 5 s; Bỏ qua nghỉ lâu và bài công cụ khác của màn chỉ mở khi TỰ CẦM công cụ đó", () => {
  assert.ok(TUT_STEP_GAP_MS >= 600 && TUT_STEP_GAP_MS <= 1500, "nhịp ✓ giữa hai bước");
  assert.ok(TUT_REST_SKIP_MS > TUT_REST_DONE_MS);
  const s: TutSnap = { ...EMPTY_SNAP, level: "bargeclock", tools: LEVEL2_BY_ID.bargeclock.tools, tool: "view" };
  const seen = new Set<string>();
  const first = pickTutorial(s, seen, false, NO_PACE, 0);
  assert.ok(first, "có bài để mở");
  // xong một bài lúc t = 1000 → trong 5 s không mở bài mới, sau đó mở
  const done = tutRest("done", 1000, "bargeclock");
  assert.equal(pickTutorial(s, seen, false, done, 1000 + TUT_REST_DONE_MS - 1), null);
  assert.ok(pickTutorial(s, seen, false, done, 1000 + TUT_REST_DONE_MS + 1));
  // Bỏ qua: nghỉ lâu…
  const skip = tutRest("skip", 1000, "bargeclock");
  assert.equal(pickTutorial(s, seen, false, skip, 1000 + TUT_REST_DONE_MS + 1), null, "trước đây: bài khác hiện NGAY sau Bỏ qua");
  // …hết nghỉ vẫn không tự mở bài công cụ khi đang cầm Xem
  assert.equal(pickTutorial(s, seen, false, skip, 1000 + TUT_REST_SKIP_MS + 1), null);
  // tự cầm Kho đệm → bài Kho đệm mở
  assert.equal(pickTutorial({ ...s, tool: "chest" }, seen, false, skip, 1000 + TUT_REST_SKIP_MS + 1)?.id, "t-chest");
  // màn khác không bị "calm"
  const other: TutSnap = { ...s, level: "first", tools: ["belt"], stars: 0 };
  assert.equal(pickTutorial(other, seen, false, skip, 1000 + TUT_REST_SKIP_MS + 1)?.id, "basics");
  // xong bài sau đó trong cùng màn vẫn giữ "calm"
  assert.equal(tutRest("done", 5000, "bargeclock", skip).calm, "bargeclock");
  assert.equal(tutRest("done", 5000, "first", skip).calm, null);
});

test("lỗi nhỏ: màn cảm ứng không thấy tên phím trong chữ hướng dẫn (R / V / C)", () => {
  const keyRe = /\(R\)|\bbấm C\b|\bpress C\b|Bấm V\b|Press V\b|\(V\)/i;
  let withKeys = 0;
  for (const t of TUTORIALS)
    for (const st of t.steps)
      for (const lang of ["vi", "en"] as const) {
        if (keyRe.test(st.text[lang])) withKeys++;
        assert.doesNotMatch(stepText(st, lang, true), keyRe, `${t.id}/${st.id} (${lang}) trên màn cảm ứng`);
      }
  assert.ok(withKeys >= 8, "bản bàn phím vẫn giữ tên phím");
});

test("lỗi nhỏ: tên công cụ MỘT nguồn — chữ hướng dẫn chọn công cụ dùng đúng tên ô hotbar", () => {
  const pick = (id: string) => TUT_BY_ID.get(id)!.steps[0].text;
  assert.match(pick("t-split").vi, new RegExp(TOOL_NAMES.split.vi));
  assert.match(pick("t-chest").vi, new RegExp(TOOL_NAMES.chest.vi));
  assert.match(pick("t-ins").vi, new RegExp(TOOL_NAMES.inserter.vi));
  // nhóm đường thuỷ: ô hotbar ghi tên công cụ đang hiện ("Luồng"), không ghi tên nhóm "Sà lan" (chơi thử mù: thẻ "Luồng" ≠ ô "Sà lan")
  assert.match(pick("t-water").vi, new RegExp(`Chọn ${TOOL_NAMES.lane.vi}`));
  assert.doesNotMatch(pick("t-water").vi, /nhóm Sà lan/);
  const hotbar = read("components/world/factory/ui/Hotbar.tsx");
  assert.match(hotbar, /const name = vi \? m\.vi : m\.en;/, "ô hotbar luôn ghi tên công cụ");
  const meta = read("components/world/factory/ui/toolMeta.ts");
  assert.match(meta, /\.\.\.TOOL_NAMES\[t\]/, "TOOL_META lấy tên từ toolNames.ts");
  assert.doesNotMatch(meta, /vi: "/, "không còn bảng tên thứ hai");
  // giá không nằm trong tên ô (trước "Tháp ổn định 30 xu" bị cắt)
  for (const n of Object.values(TOOL_NAMES)) assert.doesNotMatch(n.vi, /\d+\s*xu/);
});

test("lỗi nhỏ: tên ô hotbar vừa ô 46 px ở cỡ 10 px (tối đa 2 dòng, ngắt theo từ — 'Đèn khối' không bị cắt)", () => {
  // Đo bằng Chrome (M PLUS Rounded 1c, đậm 800, 10 px): "Inserter" 41,8 px, "Recycler" 42, "Overflow" 44,8, "Stabilizer" 49,5,
  // "Assembler" 51,8 → ~5,3 px / ký tự với chữ thường. Ô 46 px, đệm 1 px mỗi bên → 44 px. Từ dài hơn 8 ký tự phải có gạch nối mềm.
  const PX = 5.4;
  const ROOM = 44;
  for (const [id, n] of Object.entries(TOOL_NAMES))
    for (const lang of ["vi", "en"] as const) {
      // đoạn ngắt được: dấu cách hoặc gạch nối mềm U+00AD (khi ngắt hiện "-", tính thêm 1 ký tự)
      const segs = n[lang].split(/(?<=­)|\s/);
      for (const w of segs) assert.ok(w.length <= 8, `${id} (${lang}): đoạn "${w}" quá dài cho ô hotbar (${n[lang]})`);
      const lines: string[] = [];
      for (const w of segs) {
        const cur = lines[lines.length - 1];
        if (cur !== undefined && (cur.length + 1 + w.length) * PX <= ROOM) lines[lines.length - 1] = `${cur} ${w}`;
        else lines.push(w);
      }
      assert.ok(lines.length <= 2, `${id} (${lang}) "${n[lang]}" cần ${lines.length} dòng: ${lines.join(" | ")}`);
    }
  // "Đèn khối" → hai dòng "Đèn" / "khối", không cắt
  assert.equal(TOOL_NAMES.signal.vi, "Đèn khối");
  const css = read("components/world/factory/ui/ui6.css");
  const block = css.slice(css.indexOf("@media (max-height: 500px)"));
  const rule = block.match(/\.w-fc \.w-hb__name \{([^}]*)\}/);
  assert.ok(rule, "có luật chữ hotbar điện thoại ngang");
  const fs = Number(rule![1].match(/font-size:\s*([\d.]+)px/)![1]);
  assert.ok(fs >= 10, `chữ hotbar ${fs} px ≥ 10 px`);
  assert.match(rule![1], /-webkit-line-clamp:\s*2/);
});

test("F7 / F11 / lỗi nhỏ: CSS — thân thẻ hướng dẫn không nuốt chạm, phím ẩn trên cảm ứng, thẻ kết quả 2 cột + dấu 'còn nữa', ✕ trong hàng tiêu đề", () => {
  const css = read("components/world/factory/ui/ui6.css");
  assert.match(css, /\.w-coach \{ pointer-events: none !important; \}/);
  assert.match(css, /\.w-coach button \{ pointer-events: auto; \}/);
  const coarse = css.slice(css.indexOf("@media (pointer: coarse)"));
  assert.match(coarse.slice(0, coarse.indexOf("}")), /\.w-kbd[\s\S]*kbd[\s\S]*\.w-hb__key/);
  assert.match(css, /\.w-fc \.w-fc__card--r1 \{ display: grid; grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\)/);
  assert.match(css, /\.w-fc__more\.is-on \{[^}]*position: sticky/);
  assert.match(css, /\.w-fc__card--res > h3 \{ min-height: 44px[^}]*\}\s*\.w-fc \.w-fc__card--res > h3 > button\.w-fc__x \{ top: 0;/);
  // thẻ kết quả: hai cột + dấu còn nữa; thẻ nhiều trục cũng có dấu còn nữa
  const ui = read("components/world/factory/FactoryUi.tsx");
  assert.match(ui, /w-fc__rcol w-fc__rcol--a/);
  assert.match(ui, /w-fc__rcol w-fc__rcol--b/);
  assert.equal((ui.match(/<ScrollHint box=/g) ?? []).length, 2);
  // chip hướng: phím R trong <kbd class="w-kbd">
  assert.match(ui, /<kbd className="w-kbd"> · R<\/kbd>/);
  assert.doesNotMatch(ui, /<\/b> · R\n/);
});
