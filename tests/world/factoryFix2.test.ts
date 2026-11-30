/**
 * Hồi quy từ chơi thử mù vòng 2 (D, lớp 9 — docs/ai-reviews/factory-map/playtest/D-lop9-round2/REPORT.md): mỗi test ghi số bug.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { CHEST_CAP, INS, ITEM, KIND, RECIPE, opposite } from "@/lib/world/factory/defs";
import { FactorySim, type Command } from "@/lib/world/factory/sim";
import { LEVELS, specText } from "@/lib/world/factory/levels";
import { LEVEL2_BY_ID, LEVELS2, buildSim, modOf, pairTimeHidden, runContract, type JudgeCtx, type Level2, type Mode } from "@/lib/world/factory/levels2";
import { grade, gradeKey, officialStatus } from "@/lib/world/factory/grading";
import { gradeLayout, layoutFromBlueprint } from "@/lib/world/factory/room";
import { capture, encodeBlueprint, entsOfSim } from "@/lib/world/factory/blueprint";
import { belt, ins, pair, place, pole, route } from "@/lib/world/factory/layoutKit";
import { ARROWS, camQuarter, facingChip, gridDirOf, mainPortCell, screenDirOfVec } from "@/lib/world/factory/facing";
import { describePorts } from "@/lib/world/factory/ports";
import { landmarkOf, orientToFeed, type DEnt, type DMap } from "@/lib/world/factory/diag";

const ctxOf = (spec: Level2, layout: Command[], mode: Mode = "main"): JudgeCtx => {
  const r = runContract(spec, layout, mode);
  assert.ok(r.g, `${spec.id}: ${r.err}`);
  return { g: r.g!, layout, scen: r.scen, mode };
};

/** như client: dựng bố cục trên bản đồ màn → chụp bản thiết kế → máy chủ giải + chấm lạnh */
function serverGrade(spec: Level2, layout: Command[], mode: Mode) {
  const sim = buildSim(spec, modOf(spec, mode));
  for (const c of layout) assert.ok(sim.setup(c).ok, JSON.stringify(c));
  const bp = capture(entsOfSim(sim), 0, 0, sim.W - 1, sim.H - 1, 2)!;
  const out = gradeLayout(spec.id, mode, layoutFromBlueprint(encodeBlueprint(bp), bp.ox, bp.oy)!);
  assert.ok(out && out.rs === 2);
  return out.res;
}

test("bug 1 · nhãn Chính thức chỉ XÁC NHẬN cùng số đo, không tự kết luận \"chưa đạt\" — cầu nạp cạnh màn 8 (máy chủ cùng lõi → ok; lõi cũ → \"đo khác\")", () => {
  const l = LEVEL2_BY_ID.shoulder;
  // cầu qua vịnh hàng trên, băng lên dọc cột 11 rồi NẠP CẠNH vào miệng cầu (đúng bố cục ảnh 222)
  const bridge = [...route([[3, 7], [11, 7], [11, 1]]), pair(KIND.BRIDGE, 11, 0, 0, 5), ...route([[17, 0], [24, 0], [24, 6]], 1), belt(24, 7, 0)];
  for (const mode of ["main", "variant"] as const) {
    const local = runContract(l, bridge, mode);
    assert.ok(local.g && l.judge({ g: local.g, layout: bridge, mode }).pass);
    const srv = serverGrade(l, bridge, mode);
    // cùng lõi, cùng bố cục (qua bản thiết kế) → cùng dấu số đo → "Chính thức ✓"
    assert.equal(gradeKey(srv.g, srv.err), gradeKey(local.g));
    assert.equal(officialStatus({ key: gradeKey(srv.g, srv.err) }, gradeKey(local.g)), "ok");
  }
  // máy chủ chạy lõi CŨ (chưa nạp cạnh): cầu không nhận gì → số đo khác → "differs" (tạm tính), không phải một lời "chưa đạt" thứ hai
  const local = runContract(l, bridge, "main");
  const stale = runContract(l, [...route([[3, 7], [11, 7], [11, 1]]), ...route([[17, 0], [24, 0], [24, 6]], 1), belt(24, 7, 0)], "main");
  assert.equal(officialStatus({ key: gradeKey(stale.g, stale.err) }, gradeKey(local.g)), "differs");
  // các trạng thái còn lại
  assert.equal(officialStatus(null, gradeKey(local.g)), "none");
  assert.equal(officialStatus({ pending: true }, gradeKey(local.g)), "pending");
  assert.equal(officialStatus({ err: "rate" }, gradeKey(local.g)), "err");
  // bố cục không hợp lệ ở cả hai bên → cùng dấu lỗi
  assert.equal(gradeKey(null, "terrain"), gradeKey(undefined, "terrain"));
});

test("bug 1 · mọi lời giải tham chiếu × hợp đồng / biến thể: chấm máy chủ (qua bản thiết kế) cùng dấu với chấm trên máy", () => {
  for (const l of LEVELS2)
    for (const r of l.refs)
      for (const mode of ["main", "variant"] as const) {
        const local = runContract(l, r.layout, mode);
        if (!local.g) continue; // lời giải không hợp lệ ở bản đồ biến thể (vd. hầm ở đá cấm khoan) — không so
        const srv = serverGrade(l, r.layout, mode);
        assert.equal(gradeKey(srv.g, srv.err), gradeKey(local.g), `${l.id}/${r.id}/${mode}`);
      }
});

test("bug 2 · màn 7 ★3 (18 kiện / 6 s): đại lượng hỏi = số kiện ĐỨNG CHỜ lúc đông nhất = 18 − 6 = 12 với mọi lời giải tham chiếu (trước: tồn gồm hàng đang chạy → 16–18)", () => {
  const l = LEVEL2_BY_ID.night;
  assert.equal(l.variant2.formula, "max(A(t) − D(t)) = 18 − 6 = 12");
  for (const r of l.refs) {
    const c = ctxOf(l, r.layout, "variant");
    assert.equal(c.g.inventory.queuePeak, 12, r.id);
    assert.equal(l.variant2.answerOf(c), "12", r.id);
    // tồn gồm hàng đang chạy vẫn ghi riêng (≥ chỗ chờ)
    assert.ok((c.g.inventory.peak ?? 0) >= 12);
    // 45/phút được giải thích: bến có 24 vé / chu kỳ nhưng chỉ 18 kiện tới
    const j = l.judge(c);
    assert.ok(j.pass, r.id);
    assert.ok(j.lines.some((x) => /18 × 2,5 chu kỳ\/phút = 45\/phút/.test(x.vi)), r.id);
    assert.match(l.why(c).vi, /18 − 6 = 12/);
  }
  // băng chữ U 4 ô của người chơi (ảnh 200–204): trước ra "mô phỏng: 18"
  const u4 = [belt(11, 6, 1), belt(11, 7, 0), belt(12, 7, 3), belt(12, 6, 0)];
  assert.equal(l.variant2.answerOf(ctxOf(l, u4, "variant")), "12");
  assert.match(l.variant2.q.vi, /ĐỨNG CHỜ/);
  assert.match(l.variant2.desc.vi, /45\/phút/);
});

test("bug 3 · màn 11 Sâu: đề không in sẵn s = 800 / trần 26⅔; kết quả giải thích theo lượt chạy (khởi động rồi tắc, lý do từng máy); lời giải chỉ trong `solution`", () => {
  const l = LEVEL2_BY_ID.membrane;
  assert.doesNotMatch(l.deep.goal.vi, /26⅔|= 800|800 \(/);
  assert.doesNotMatch(l.deep.goal.en, /26⅔|= 800/);
  assert.match(l.deep.goal.vi, /2x ≤ 54/);
  assert.match(l.deep.solution!.vi, /26⅔/);
  // lời giải hai máy: đạt, dòng có từng phút đo + lý do của từng máy dán
  const two = l.refs.find((r) => r.id === "twoMachines")!.layout;
  const ok = l.deep.evaluate({ layout: two });
  assert.ok(ok.ok, JSON.stringify(ok.lines));
  assert.equal(ok.lines.filter((x) => /^Máy dán \(/.test(x.vi)).length, 2);
  // một máy: thiếu 24 → nói rõ cần máy thứ hai
  const one = l.deep.evaluate({ layout: l.refs[0].layout });
  assert.equal(one.ok, false);
  assert.ok(one.lines.some((x) => /cần máy thứ hai/.test(x.vi)));
  // tuyến màng bị lõi chen vào (đi vòng dài nên tới sau vài màng đầu): bến nhận ít màng lúc khởi động rồi tắc hẳn → báo đúng như vậy,
  // không chỉ "Bến 0 màng/phút" (ảnh 269: nhãn bến lúc mới chạy ~7/phút)
  const seal = (x: number, y: number) => place(x, y, KIND.MACHINE, 0, RECIPE.SEAL);
  const jam = [
    ...route([[3, 4], [11, 4]]),
    place(12, 4, KIND.SPLIT, 0),
    ...route([[13, 4], [20, 4], [20, 6]], 1),
    ...route([[12, 3], [12, 0], [30, 0], [30, 2], [24, 2], [24, 6]], 1),
    ...route([[3, 10], [20, 10], [20, 8]], 3),
    seal(20, 7),
    ...route([[21, 7], [28, 7]]),
    pole(15, 8),
    pole(19, 8),
  ];
  const r = l.deep.evaluate({ layout: jam });
  assert.equal(r.ok, false);
  assert.match(r.lines[0].vi, /^Bến 0 màng\/phút/);
  assert.ok(r.lines.some((x) => /Trong 2 phút khởi động bến đã nhận \d+ màng rồi dừng hẳn/.test(x.vi)), JSON.stringify(r.lines.map((x) => x.vi)));
  assert.ok(r.lines.some((x) => /đầu ra bị chặn/.test(x.vi)));
});

test("bug 4 / 9 · chip Hướng theo MÀN HÌNH: mũi tên của chip trùng hướng thật của cổng (thả / xuất / chạy) với mọi loại × hướng × góc máy quay", () => {
  // điện thoại dọc: máy quay quay 90° (FactoryScene: cam.yaw = π/2)
  assert.equal(camQuarter(Math.PI / 2), 1);
  assert.equal(camQuarter(0), 0);
  const kinds: [number, number][] = [
    [KIND.BELT, 0],
    [KIND.SPLIT, 0],
    [KIND.CHEST, CHEST_CAP],
    [KIND.INSERTER, INS.NORMAL],
    [KIND.INSERTER, INS.LONG],
    [KIND.MACHINE, RECIPE.PRESS],
    [KIND.MACHINE, RECIPE.ASSEMBLE],
    [KIND.MACHINE, RECIPE.SEAL],
  ];
  for (let q = 0; q < 4; q++) {
    const yaw = (q * Math.PI) / 2;
    for (const [k, p0] of kinds)
      for (let d = 0; d < 4; d++) {
        const c = facingChip(k, d, q, p0);
        const cell = mainPortCell(k, d, p0);
        // mũi tên chính = hướng trên màn hình của ô thả / ô xuất / ô kế, tính bằng hình học máy quay
        assert.equal(c.arrow, ARROWS[screenDirOfVec(cell.dx, cell.dy, yaw)], `kind ${k} p0 ${p0} d ${d} q ${q}`);
        if (k === KIND.INSERTER) {
          const p = describePorts(k, d, 0, 0, p0);
          assert.match(c.vi, new RegExp(`^lấy ${ARROWS[screenDirOfVec(p.pick!.x, p.pick!.y, yaw)]} · thả ${c.arrow}$`));
        }
        // mặt nhận: mỗi mũi tên f → ô kề phía đó đổ vào được (món đi hướng ngược phía f)
        for (const f of c.inFaces) {
          const g = gridDirOf(ARROWS.indexOf(f), q);
          assert.ok(describePorts(k, d, 0, 0, p0).inDirs.includes(opposite(g)), `face ${f} of kind ${k} d ${d} q ${q}`);
        }
      }
  }
  // đúng ca của báo cáo: điện thoại dọc, hướng lưới 0 → tay gắp lấy TRÊN, thả DƯỚI; chip giờ ghi đúng như vậy (trước ghi "→")
  assert.equal(facingChip(KIND.INSERTER, 0, 1).vi, "lấy ↑ · thả ↓");
  // máy lắp hướng lưới 0 trên điện thoại dọc: đầu ra xuống (trước chip ghi "→")
  assert.match(facingChip(KIND.MACHINE, 0, 1, RECIPE.ASSEMBLE).vi, /ra ↓/);
  // bug 9: băng hướng lưới 1 trên điện thoại dọc chạy sang TRÁI màn hình → chip ghi "←", không phải "↓"
  assert.equal(facingChip(KIND.BELT, 1, 1).arrow, "←");
  // màn ngang / máy tính: lưới = màn hình
  assert.equal(facingChip(KIND.BELT, 1, 0).arrow, "↓");
});

test("bug 6 · màn 1–3 biến thể: bảng mục tiêu, giải thích, công thức theo số của biến thể (nguồn 9/phút → 6 và 3)", () => {
  const l2 = LEVELS.find((l) => l.id === "split")!;
  const v = specText(l2, true);
  assert.match(v.goal.vi, /bến A cần 6/);
  assert.match(v.goal.vi, /bến B cần 3/);
  assert.doesNotMatch(v.goal.vi, /cần 8|cần 4/);
  assert.match(v.explain.vi, /9 ÷ 3 = 3/);
  assert.doesNotMatch(v.explain.vi, /12 ÷ 3/);
  assert.equal(v.formula, "A = 9 · ⅔ = 6 ; B = 9 · ⅓ = 3");
  // hợp đồng chính không đổi
  assert.match(specText(l2, false).goal.vi, /cần 8/);
  // quét: mọi màn 1–3 có biến thể đều có chữ riêng (khác hợp đồng chính) cho mục tiêu / giải thích / công thức
  for (const l of LEVELS.filter((x) => x.variant)) {
    const t = specText(l, true);
    assert.notEqual(t.goal.vi, l.goal.vi, l.id);
    assert.notEqual(t.explain.vi, l.explain.vi, l.id);
    assert.notEqual(t.formula, l.formula, l.id);
  }
  // màn 4–12: bảng mục tiêu ở biến thể = variant2.desc — phải nêu đúng tốc độ nguồn mới của bản đồ biến thể
  for (const l of LEVELS2)
    for (const c of l.variant2.mods.params ?? [])
      if (c.k === "param" && c.p1) assert.ok(l.variant2.desc.vi.includes(String(c.p1 / 60)), `${l.id}: "${l.variant2.desc.vi}" thiếu ${c.p1 / 60}`);
});

test("bug 7 · bộ chia / máy / kho đặt lên ô cuối băng tự quay đón dòng; hướng đã nhận được thì giữ; nhiều dòng thì không đoán", () => {
  const ents: DEnt[] = [
    { kind: KIND.BELT, dir: 0, x: 1, y: 2, p0: 0, p1: 0 },
    { kind: KIND.BELT, dir: 0, x: 2, y: 2, p0: 0, p1: 0 },
  ];
  const map = (list: DEnt[]): DMap => ({ W: 8, H: 6, at: (x, y) => list.find((e) => e.x === x && e.y === y) });
  const m = map(ents);
  // ô (3,2) nhận dòng đi sang phải; bộ chia chọn hướng ↓ (1) → quay về 0
  assert.equal(orientToFeed(m, KIND.SPLIT, 0, 3, 2, 1), 0);
  assert.equal(orientToFeed(m, KIND.SPLIT, 0, 3, 2, 0), null);
  // máy chọn hướng xuất NGƯỢC dòng (2) → mặt sau không nhận → quay; hướng 1 (xuất xuống) vẫn nhận từ trái → giữ
  assert.equal(orientToFeed(m, KIND.MACHINE, RECIPE.PRESS, 3, 2, 2), 0);
  assert.equal(orientToFeed(m, KIND.MACHINE, RECIPE.PRESS, 3, 2, 1), null);
  assert.equal(orientToFeed(m, KIND.CHEST, CHEST_CAP, 3, 2, 2), 0);
  // hai dòng đổ vào → không tự đoán
  const two = map([...ents, { kind: KIND.BELT, dir: 1, x: 3, y: 1, p0: 0, p1: 0 }]);
  assert.equal(orientToFeed(two, KIND.SPLIT, 0, 3, 2, 3), null);
  // băng / tay gắp không tự quay
  assert.equal(orientToFeed(m, KIND.BELT, 0, 3, 2, 1), null);
  assert.equal(orientToFeed(m, KIND.INSERTER, 0, 3, 2, 1), null);
});

test("bug 7 · gợi ý không in toạ độ lưới: nói theo mốc gần nhất + ô được tô vòng (`at`)", () => {
  const ents: DEnt[] = [
    { kind: KIND.SINK, dir: 0, x: 10, y: 3, p0: 0, p1: 0, locked: true },
    { kind: KIND.SOURCE, dir: 0, x: 1, y: 3, p0: ITEM.CRATE, p1: 0, locked: true },
    { kind: KIND.BELT, dir: 0, x: 9, y: 3, p0: 0, p1: 0 },
  ];
  assert.deepEqual(landmarkOf(ents, 9, 3), { vi: "cạnh bến A", en: "next to dock A" });
  assert.deepEqual(landmarkOf(ents, 4, 3), { vi: "cách nguồn 3 ô", en: "3 tiles from the source" });
  // màn 5: tay lọc chọn NHẦM món (ảnh 157) → gợi ý đúng bệnh, không phải chuyện tay THƯỜNG; không có "(x,y)"
  const l5 = LEVEL2_BY_ID.sort;
  const wrong = [...route([[8, 8], [19, 8]]), ...route([[20, 8], [20, 4]], 0), ins(9, 9, 1, INS.FILTER, ITEM.CRATE), ...route([[9, 10], [9, 12], [20, 12]])];
  const c = ctxOf(l5, wrong);
  assert.equal(l5.judge(c).pass, false);
  const h = l5.hintOf!(c)!;
  assert.match(h.vi, /đang lọc KIỆN nhưng thả vào tuyến dẫn tới bến chỉ nhận CÁT/);
  assert.doesNotMatch(h.vi, /\(\d+,\d+\)|tay THƯỜNG/);
  assert.deepEqual(h.at, { x: 9, y: 9 });
  // đúng món → không có gợi ý riêng (để chẩn đoán nối chung quyết định)
  const right = [...route([[8, 8], [19, 8]]), ...route([[20, 8], [20, 4]], 0), ins(9, 9, 1, INS.FILTER, ITEM.SAND), ...route([[9, 10], [9, 12], [20, 12]])];
  assert.equal(l5.hintOf!(ctxOf(l5, right)), null);
});

test("bug 11 · màn 8: câu dự đoán nêu quy tắc d + 1; chú thích \"… = 6 s\" giấu tới khi dự đoán đã KHOÁ (bàn thử / đã chấm), không chỉ tới lúc chọn", () => {
  const l = LEVEL2_BY_ID.shoulder;
  assert.match(l.predict.q.vi, /d \+ 1 ô logic/);
  assert.doesNotMatch(l.predict.q.vi, /\(\d+,\d+\)/);
  assert.equal(pairTimeHidden("shoulder", "main", null), true);
  // đã chọn (còn đổi được) → vẫn giấu (ảnh 212: chọn "5 s" xong bóng ma hiện "6 s")
  assert.equal(pairTimeHidden("shoulder", "main", "5 s/180", false), true);
  assert.equal(pairTimeHidden("shoulder", "main", "5 s/180", true), false);
  assert.equal(pairTimeHidden("shoulder", "variant", null), false);
  assert.equal(pairTimeHidden("night", "main", null), false);
});

test("bug 2 (lõi) · chỗ chờ đỉnh dùng τ = chuyến nhanh nhất: kho sát nguồn và tuyến băng dài cho cùng chênh lũy kế", () => {
  // nguồn xung → (kho | 6 ô băng) → bến theo vé — cùng lịch màn 7
  const mk = (layout: Command[]) => {
    const sim = new FactorySim(12, 3, { ruleset: 2, trace: true });
    sim.setSchedules(LEVEL2_BY_ID.night.scheds!);
    sim.setup({ k: "place", x: 0, y: 1, kind: KIND.SOURCE, dir: 0, p0: ITEM.CRATE, p1: 0, p2: 1 });
    for (const c of layout) assert.ok(sim.setup(c).ok);
    return sim;
  };
  const a = grade(mk([place(1, 1, KIND.CHEST, 0, CHEST_CAP), { k: "place", x: 2, y: 1, kind: KIND.SINK, dir: 0, p0: ITEM.CRATE, p1: 0, p2: 2 }]), { warm: 960, windows: 3, win: 480, sampleStock: true });
  const b = grade(mk([...route([[1, 1], [8, 1]]), { k: "place", x: 9, y: 1, kind: KIND.SINK, dir: 0, p0: ITEM.CRATE, p1: 0, p2: 2 }]), { warm: 960, windows: 3, win: 480, sampleStock: true });
  assert.equal(a.inventory.queuePeak, 12);
  assert.equal(b.inventory.queuePeak, 12);
  assert.ok((b.inventory.peak ?? 0) > (a.inventory.peak ?? 0), "tuyến dài giữ thêm hàng đang chạy");
});
