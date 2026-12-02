/**
 * Hồi quy các mục còn mở của "Đợt 3 — nhà máy màn 4–24" (docs/ai-reviews/qa-blind/REPORT.md): F19 (màn 23 chấm 0, sà lan đứng yên
 * không lý do), F18 (mũi tên luồng một chiều chỉ ngược), F21 (máy quay tự phóng lại khi đổi công cụ), F26 (đơn vị nhãn bến), F27 (dự
 * đoán bị hỏi lại sau khi tải lại trang).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ITEM, KIND, TPS } from "@/lib/world/factory/defs";
import { LEVEL2_BY_ID, buildSim, runContract, type JudgeCtx, type Level2 } from "@/lib/world/factory/levels2";
import { LEVELS4, waterHint } from "@/lib/world/factory/levels4";
import { barge, dock, laneRoute, place, route } from "@/lib/world/factory/layoutKit";
import { outIssue, layoutIssue, type DEnt, type DMap } from "@/lib/world/factory/diag";
import { bargeNames, simMap, waterIssue, waterJam } from "@/lib/world/factory/waterDiag";
import { BST } from "@/lib/world/factory/rs4";
import { CHEV, IDLE_HOLD, bargeTroubles, laneChevron, type WaterFrame } from "@/components/world/factory/factoryBargeRig";
import { sinkLabel } from "@/components/world/factory/sinkLabel";
import { PREDICT_KEY, readPredicts, restoredPredict, writePredict } from "@/components/world/factory/predictMemo";
import type { Command } from "@/lib/world/factory/sim";
import { pierGeo, planKerbs, planPiers, type DressSrc } from "@/components/world/factory/dressPlan";
import { islandOf } from "@/components/world/factory/factoryLook";

const root = path.resolve(__dirname, "../..");
const L23 = LEVEL2_BY_ID["onelane"] as Level2;
const L22 = LEVEL2_BY_ID["bargeclock"] as Level2;
const L24 = LEVEL2_BY_ID["fleet"] as Level2;
const chest = (x: number, y: number, d: 0 | 1 | 2 | 3) => place(x, y, KIND.CHEST, d, 24);
/** băng mỏ → kho → bến bốc quay về kho (đúng như người chơi đã dựng, ảnh f3-d-75) */
const quay: Command[] = [...route([[2, 7], [4, 7]]), chest(5, 7, 0), dock(6, 7, 2, 0)];
/**
 * Bố cục người chơi mù ở màn 23 (ảnh f3-d-58 / f3-d-59 / f3-d-78): vòng luồng MỘT CHIỀU (hàng 7 chạy đông qua eo → cột 22 lên Bắc →
 * hàng 1 chạy tây → cột 7 xuống), bến bốc (6, 7) và bến dỡ (23, 7) treo CẠNH vòng, 2 sà lan trong vịnh Tây.
 */
const qaLayout: Command[] = [...quay, ...laneRoute([[7, 7], [22, 7], [22, 1], [7, 1], [7, 6]], true, 1), dock(23, 7, 0, 1), barge(9, 2), barge(10, 2)];

function grade(spec: Level2, layout: Command[]): JudgeCtx {
  const r = runContract(spec, layout);
  assert.ok(r.g, r.err);
  return { g: r.g!, layout, scen: r.scen, mode: "main" };
}
function mapOf(spec: Level2, layout: Command[]) {
  const s = buildSim(spec);
  for (const c of layout) s.setup(c);
  return simMap(s);
}

test("F19 màn 23: bố cục người chơi chấm 0 vì bến TREO cạnh luồng một chiều — chẩn đoán nói đúng nguyên nhân, chỉ đúng ô", () => {
  const ctx = grade(L23, qaLayout);
  assert.equal(L23.judge(ctx).pass, false);
  assert.equal(ctx.g.sinks[0].minPerMin, 0, "tái hiện: 0 kiện/phút");
  // lõi: sà lan đứng yên ở trạng thái IDLE vì không tìm được bến bốc (không phải kẹt)
  const s = buildSim(L23);
  for (const c of qaLayout) s.setup(c);
  s.run(3 * 60 * TPS);
  assert.equal(s.x4!.stuck, false, "không phải kẹt đối đầu");
  assert.ok(s.x4!.barges.every((b) => b.st === BST.IDLE && b.goal < 0 && b.n === 0), "hai sà lan đứng yên, chưa từng bốc");
  const { m, ents } = mapOf(L23, qaLayout);
  assert.deepEqual(waterIssue(m, ents), { k: "hang", x: 6, y: 7, role: 0, side: true });
  const h = L23.hintOf!(ctx)!;
  assert.ok(h && "at" in h, "gợi ý có ô để tô vòng vàng");
  assert.deepEqual((h as { at: { x: number; y: number } }).at, { x: 6, y: 7 });
  assert.match(h.vi, /Không có luồng nào chạy VÀO bến bốc/);
  assert.match(h.vi, /xuyên qua ô bến/);
  assert.match(h.en, /No lane leads INTO the loading dock/);
  const why = L23.why(ctx);
  assert.doesNotMatch(why.vi, /vòng đỏ/, "không đổ lỗi cho kẹt khi sà lan chỉ đứng yên");
  assert.match(why.vi, /không tới được bến/);
});

test("F19: kho xuất về ô bến bốc không còn bị báo \"đâm vào vách bậc không dốc\" (lỗi chẩn đoán cũ)", () => {
  const { m, ents } = mapOf(L23, qaLayout);
  const s = buildSim(L23);
  for (const c of qaLayout) s.setup(c);
  const mh: DMap = { ...m, height: s.height, ramp: s.ramp };
  const ch = ents.find((e) => e.kind === KIND.CHEST)!;
  assert.equal(outIssue(mh, ch), null, "bến bốc quay vào kho tự lấy hàng");
  // kho quay ra nước mà KHÔNG có bến lấy → vẫn báo (không che lỗi thật)
  const lone: DEnt = { ...ch };
  const m2: DMap = { ...mh, at: (x, y) => (x === 6 && y === 7 ? undefined : x === 5 && y === 7 ? lone : m.at(x, y)) };
  assert.equal(outIssue(m2, lone), "cliff");
  assert.equal(layoutIssue(mh, ents), null);
});

test("F19: bố cục sai thường gặp ở màn 22–24 — mỗi nguyên nhân một lời đúng; lời giải tham chiếu không bị báo nhầm", () => {
  const cases: [string, Level2, Command[], RegExp][] = [
    // hai sà lan, một làn hai chiều, không đèn (đề bàn thử): kẹt mũi chạm mũi ngay ở bến bốc
    ["kẹt ở bến", L23, [...quay, ...laneRoute([[7, 7], [22, 7]]), dock(23, 7, 0, 1), barge(8, 8), barge(22, 8)], /Sà lan A và B mũi chạm mũi ở bến bốc/],
    // đèn đặt đúng hướng vào eo nhưng không tách làn ở vịnh: vẫn kẹt
    [
      "đèn không tách làn",
      L23,
      [...quay, ...laneRoute([[7, 7], [10, 7]]), place(11, 7, KIND.SIGNAL, 0), ...laneRoute([[12, 7], [17, 7]]), place(18, 7, KIND.SIGNAL, 2), ...laneRoute([[19, 7], [22, 7]]), dock(23, 7, 0, 1), barge(8, 8), barge(22, 8)],
      /mũi chạm mũi/,
    ],
    // không có kho: băng đổ thẳng tới bến bốc
    ["không kho", L23, [...route([[2, 7], [5, 7]]), dock(6, 7, 2, 0), ...laneRoute([[7, 7], [22, 7]]), dock(23, 7, 0, 1), barge(8, 8)], /không quay vào kho đệm/],
    // luồng một chiều không khép vòng: chạy được đúng một chuyến
    ["một chiều cụt", L23, [...quay, ...laneRoute([[7, 7], [8, 7]]), ...laneRoute([[9, 7], [22, 7]], true, 0), dock(23, 7, 0, 1), barge(8, 8)], /không có đường quay về bến bốc/],
    // luồng một chiều chạy ngang qua ô trước bến bốc (không rẽ vào): sà lan không bao giờ tới được bến
    ["một chiều ngang bến", L23, [...quay, ...laneRoute([[7, 7], [22, 7]], true, 0), dock(23, 7, 0, 1), barge(8, 8)], /Không có luồng nào chạy VÀO bến bốc/],
    ["chưa có bến dỡ", L23, [...quay, ...laneRoute([[7, 7], [22, 7]]), barge(8, 8)], /Chưa có bến dỡ/],
    ["chưa có sà lan", L22, [...route([[2, 4], [4, 4]]), chest(5, 4, 0), dock(6, 4, 2, 0), ...laneRoute([[7, 4], [20, 4], [20, 6]]), dock(21, 6, 0, 1)], /Chưa có sà lan/],
    // sà lan đặt ở vũng nước tách khỏi luồng
    ["sà lan lạc", L22, [...route([[2, 4], [4, 4]]), chest(5, 4, 0), dock(6, 4, 2, 0), ...laneRoute([[7, 4], [20, 4], [20, 6]]), dock(21, 6, 0, 1), barge(12, 9)], /Sà lan A \(vòng vàng\) không có đường luồng tới bến bốc/],
    // màn 24: bến dỡ quay ra biển thay vì vào chợ
    ["bến dỡ quay sai", L24, [...route([[2, 3], [4, 3]]), chest(5, 3, 0), dock(6, 3, 2, 0), ...laneRoute([[7, 3], [22, 3], [22, 8]]), dock(23, 8, 2, 1), barge(8, 4)], /Bến dỡ \(vòng vàng\) không quay vào chợ/],
  ];
  for (const [name, spec, layout, re] of cases) {
    const ctx = grade(spec, layout);
    assert.equal(spec.judge(ctx).pass, false, name);
    const h = spec.hintOf!(ctx);
    assert.ok(h, `${name}: có lời chẩn đoán`);
    assert.match(h!.vi, re, `${name}: ${h!.vi}`);
    assert.ok(h!.en.length > 20, name);
    assert.match(spec.why(ctx).vi, re, `${name}: thẻ "Vì sao" cùng nguyên nhân`);
  }
  for (const l of LEVELS4)
    for (const ref of l.refs) {
      const { m, ents } = mapOf(l, ref.layout);
      assert.equal(waterIssue(m, ents), null, `${l.id}/${ref.id}: không báo nhầm lỗi tĩnh`);
      assert.equal(waterHint(l, ref.layout), null, `${l.id}/${ref.id}: không báo nhầm kẹt`);
    }
});

test("F19 (chơi lại đợt 4, chạm 844×390): vòng một chiều hở ở góc — chỉ đúng ô CỤT, không chỉ chung chung", () => {
  // bố cục chạm thật (giải mã bản tự lưu): cột 6 xuống, hàng 0 chạy tây, hàng 7 chạy đông, cột 23 lên tới hàng 3 rồi ô (23, 2) lỡ quay đông
  const one = (x: number, y: number, dir: 0 | 1 | 2 | 3) => place(x, y, KIND.LANE, dir, 1);
  const lay: Command[] = [
    ...quay,
    ...Array.from({ length: 7 }, (_, y) => one(6, y, 1)),
    ...Array.from({ length: 17 }, (_, i) => one(7 + i, 0, 2)),
    ...Array.from({ length: 16 }, (_, i) => one(7 + i, 7, 0)),
    dock(23, 7, 0, 1),
    one(23, 2, 0),
    ...[3, 4, 5, 6].map((y) => one(23, y, 3)),
    barge(8, 8),
    barge(10, 8),
    barge(20, 8),
  ];
  const ctx = grade(L23, lay);
  assert.equal(ctx.g.sinks[0].minPerMin, 0);
  const h = L23.hintOf!(ctx)! as { vi: string; at: { x: number; y: number } };
  assert.deepEqual(h.at, { x: 23, y: 2 }, "vòng vàng ở ô cụt");
  assert.match(h.vi, /CỤT ở ô vòng vàng/);
  // sửa đúng chỗ (nối (23, 2) lên (23, 1) rồi sang hàng 0) → đạt
  const fixed = lay.map((c) => (c.k === "place" && c.x === 23 && c.y === 2 ? one(23, 2, 3) : c)).concat([one(23, 1, 3), one(23, 0, 2)]);
  const ok = grade(L23, fixed);
  assert.ok(L23.judge(ok).pass, `sau khi nối góc: ${ok.g.sinks[0].minPerMin}/phút`);
  assert.equal(L23.hintOf!(ok), null);
});

test("Hoàn tác công trình đường thuỷ: gương lưới nhận ô NƯỚC cho luồng / bến / sà lan (trước ↶ bỏ qua, gỡ nhầm băng đặt trước)", () => {
  const src = readFileSync(path.join(root, "components/world/factory/factoryState.ts"), "utf8");
  assert.match(src, /!live\.land\[c\] && !\(isRs4Kind\(cmd\.kind\)/);
  assert.match(src, /Bến bốc này không sát kho đệm nào/, "đặt bến lệch kho: báo ngay lúc đặt");
});

test("F19: kẹt — tên sà lan theo ô nhà (cảnh và thẻ cùng tên), ô giữa vòng là chiếc đang chở hàng", () => {
  const lay = [...quay, ...laneRoute([[7, 7], [22, 7]]), dock(23, 7, 0, 1), barge(8, 8), barge(22, 8)];
  const s = buildSim(L23);
  for (const c of lay) s.setup(c);
  s.run(L23.warm);
  const j = waterJam(s)!;
  assert.ok(j);
  assert.deepEqual(
    j.barges.map((b) => [b.name, b.x, b.y, b.phase]),
    [
      ["A", 6, 7, 1],
      ["B", 7, 7, 0],
    ],
  );
  assert.deepEqual(j.at, { x: 6, y: 7 });
  assert.deepEqual([...bargeNames([5 * 30 + 22, 8 * 30 + 8, 8 * 30 + 22]).values()], ["A", "B", "C"]);
  // một sà lan, không kẹt: lời nói về sức chở, không nói "vòng đỏ"
  const one = grade(L23, [...quay, ...laneRoute([[7, 7], [22, 7]]), dock(23, 7, 0, 1), barge(8, 8)]);
  assert.match(L23.hintOf!(one)!.vi, /chỉ chở được ~31 kiện\/phút/);
  assert.doesNotMatch(L23.why(one).vi, /vòng đỏ/);
});

test("F19 cảnh: sà lan đứng yên vì không có đường được gắn vòng hổ phách sau 1,5 s; kẹt gắn ngay", () => {
  const w = (st: number, t0 = -1, stuck = false, wait = 0): WaterFrame => ({ barges: [{ id: 7, x0: 9, y0: 2, x1: 9, y1: 2, t0, n: 0, st, phase: 0, wait }], stuck, red: new Map() });
  const idle = new Map<number, number>();
  assert.deepEqual(bargeTroubles(w(BST.IDLE), idle, 10), [], "vừa đứng yên: chưa báo (tránh nháy lúc đổi vai)");
  assert.deepEqual(bargeTroubles(w(BST.IDLE), idle, 10 + IDLE_HOLD), [{ id: 7, x: 9, y: 2, kind: "route", phase: 0 }]);
  assert.deepEqual(bargeTroubles(w(BST.MOVE, 100), idle, 12), [], "chạy lại → hết báo");
  assert.equal(idle.size, 0);
  assert.equal(bargeTroubles(w(BST.BLOCKED, -1, true, 300), idle, 13)[0].kind, "jam");
  // cảnh dùng đúng hàm này + có nhãn tên
  const src = readFileSync(path.join(root, "components/world/factory/FactoryWater.tsx"), "utf8");
  assert.match(src, /bargeTroubles\(w, idleAt\.current, t\)/);
  assert.match(src, /không có đường tới bến bốc/);
});

test("F18: mũi tên luồng một chiều chỉ ĐÚNG chiều chảy (đỉnh ở phía trước), đủ to để đọc", () => {
  // dọc trục giữa (v = 0) nét nằm phía trước hơn ở hai cánh (v lớn) → hình ">" theo +u (= hướng dir của luồng)
  const front = (v: number) => {
    let hi = -1;
    for (let i = 0; i <= 1000; i++) if (laneChevron(i / 1000, v)) hi = i / 1000;
    return hi;
  };
  assert.ok(front(0) > front(0.2) + 0.15, `đỉnh ${front(0)} phải ở trước cánh ${front(0.2)}`);
  assert.ok(CHEV.width >= 0.2 && CHEV.half >= 0.28, "nét dày, cánh rộng (trước: 0,09 / 0,22)");
  const src = readFileSync(path.join(root, "components/world/factory/FactoryWater.tsx"), "utf8");
  assert.doesNotMatch(src, /u - 0\.5 - v \* 0\.9/, "bỏ công thức cũ (đỉnh ở phía sau)");
  assert.match(src, /float d = u - \$\{CHEV\.apex/);
});

test("F21: đổi công cụ không bỏ \"Toàn cảnh\" (máy quay không tự phóng to lại)", () => {
  const src = readFileSync(path.join(root, "components/world/factory/FactoryScene.tsx"), "utf8");
  assert.doesNotMatch(src, /s\.tool !== p\.tool\) cam\.free = false/);
  assert.match(src, /export function overviewCam\(\)[\s\S]{0,200}cam\.free = true/);
});

test("F26: nhãn bến theo đơn vị của loại hàng — nước L/phút như đề, kiện ghi kiện", () => {
  assert.deepEqual(sinkLabel("Bến A", 3600, 54000, ITEM.WATER, true), { text: "Bến A · 3.600 L/ph · 54.000 L", short: "Bến A · 3.600 L/ph" });
  assert.equal(sinkLabel("Dock A", 3600, 100, ITEM.WATER, false).short, "Dock A · 3,600 L/min");
  assert.equal(sinkLabel("Bến A", 36, 120, ITEM.CRATE, true).text, "Bến A · 36 kiện/ph · 120");
  assert.equal(sinkLabel("Bến A", 36, 120, ITEM.CRATE, true).short, "Bến A · 36/ph");
  assert.match(sinkLabel("Bến A", 0, 0, ITEM.WATER, true).text, /đang chờ món đầu/);
});

test("F27: câu dự đoán đã trả lời được nhớ theo màn qua lần tải lại", () => {
  const mem = new Map<string, string>();
  const st = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  const opts = L23.predict.options;
  assert.equal(restoredPredict("onelane", readPredicts(st), undefined, opts), null, "chưa trả lời → hỏi");
  writePredict(st, "onelane", "0");
  writePredict(st, "bargeclock", "31");
  assert.deepEqual(readPredicts(st), { onelane: "0", bargeclock: "31" });
  assert.equal(restoredPredict("onelane", readPredicts(st), undefined, opts), "0");
  assert.equal(restoredPredict("fleet", readPredicts(st), "24", L24.predict.options), "24", "lượt chấm trước đã ghi dự đoán đầu");
  assert.equal(restoredPredict("onelane", { onelane: "99" }, undefined, opts), null, "đáp án không còn trong lựa chọn → hỏi lại");
  mem.set(PREDICT_KEY, "{hỏng");
  assert.deepEqual(readPredicts(st), {});
  const src = readFileSync(path.join(root, "components/world/factory/factoryState.ts"), "utf8");
  assert.match(src, /predictOpen: !!spec\?\.predict && !pred/);
  assert.match(src, /writePredict\(lsOrNull\(\), useFactory\.getState\(\)\.level, id\)/);
});

test("Cầu tàu màn 13: ô đất chìa ra nước một ô bề ngang = cầu gỗ KÍN ĐÚNG ô lưới, không gờ thép; mũi đất dài (màn 22) vẫn là đất", () => {
  const srcOf = (id: string): DressSrc => {
    const spec = LEVEL2_BY_ID[id];
    const sim = buildSim(spec);
    return { W: spec.W, H: spec.H, land: sim.land, height: sim.height, tflags: sim.tflags, ramp: sim.ramp, ents: [], island: islandOf(spec), level: id };
  };
  const s13 = srcOf("tidetank");
  const piers = planPiers(s13);
  assert.deepEqual(
    piers.map((p) => [p.x, p.y, p.ew]),
    [
      [1, 1, true],
      [2, 1, true],
      [2, 8, true],
    ],
  );
  const pierCells = new Set(piers.map((p) => p.y * s13.W + p.x));
  assert.ok(!planKerbs(s13).some((k) => pierCells.has(k.cy * s13.W + k.cx)), "không gờ thép sân trên ô cầu");
  // sàn gỗ nằm trong đúng ô (2, 8): x ∈ [2 − W/2, 3 − W/2], z ∈ [8 − H/2, 9 − H/2] (cọc / dầm mép được phép sát mép)
  const g = pierGeo(piers.filter((p) => p.x === 2 && p.y === 8), s13.W, s13.H)!;
  g.computeBoundingBox();
  const b = g.boundingBox!;
  const x0 = 2 - s13.W / 2;
  const z0 = 8 - s13.H / 2;
  assert.ok(b.min.x >= x0 - 1e-6 && b.max.x <= x0 + 1 + 1e-6, `x ${b.min.x}..${b.max.x}`);
  assert.ok(b.min.z >= z0 - 1e-6 && b.max.z <= z0 + 1 + 1e-6, `z ${b.min.z}..${b.max.z}`);
  assert.ok(b.max.x - b.min.x > 0.99 && b.max.z - b.min.z > 0.99, "sàn phủ trọn bề ngang ô (trước: thanh mảnh)");
  assert.equal(planPiers(srcOf("bargeclock")).length, 0, "mũi đất 9 ô của màn 22 không thành cầu gỗ");
});

test("người dùng 02/12: cầm công cụ xây KHÔNG tự phóng to máy quay — ô nhỏ chỉ nhắc chụm một lần", () => {
  const src = readFileSync(path.join(root, "components/world/factory/FactoryScene.tsx"), "utf8");
  const clamp = /function clampCam\(\) \{([\s\S]*?)\n\}/.exec(src)?.[1] ?? "";
  assert.ok(clamp.length > 0);
  assert.doesNotMatch(clamp, /tool|32 \* FOV_T/);
  assert.match(src, /function smallCellHint\(\)[\s\S]{0,300}qolToast/);
  assert.match(src, /s\.tool !== p\.tool && s\.tool !== "view"\) smallCellHint\(\)/);
});
