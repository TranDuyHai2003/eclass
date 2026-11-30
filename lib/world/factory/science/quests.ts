/**
 * A3 · Nhiệm vụ "MỞ HỘP" (RESEARCH_SCIENCE_CODEX.md §6) — chơi được, chấm bằng ĐO THẬT: mỗi lượt dựng một bàn thử (FactorySim bộ luật 2
 * + ScienceLab gắn trong lõi), chạy đúng số tick, đọc kênh đo của công cụ / kernel. Đáp số thiết kế §6 nằm trong `expect` và được test
 * đối chiếu với số đo (tests/world/factoryScience.test.ts).
 *
 * Vòng chơi (§6): DỰ ĐOÁN (khoá trước khi đo) → ĐO (bàn thử chạy, đồ thị hiện dần) → MỞ MÔ HÌNH (L3, so dự đoán / đo / mô hình)
 * → CHUYỂN GIAO (đổi đúng một điều kiện, dự đoán lại trước khi xem đáp số mới).
 */
import { GEN_WIND, ITEM, KIND, RECIPE, TPS, type L2 } from "../defs";
import { FactorySim, type Command } from "../sim";
import { ScienceLab, val, type Device } from "./lab";
import type { QuestReward } from "./progress";

const L = (vi: string, en: string): L2 => ({ vi, en });
const perH = (perMin: number) => perMin * 60;

export type Pass = "main" | "transfer";
export interface QOption {
  id: string;
  label: string;
  /** giá trị số của lựa chọn (chấm gần nhất) */
  v: number;
}
export interface QuestRig {
  sim: FactorySim;
  lab: ScienceLab;
  /** thiết bị chính (mở hộp) */
  dev: Device;
  /** tổng tick cần chạy */
  ticks: number;
  /** gọi sau MỖI tick (ghi mốc riêng của bài — vd. dò cực tiểu vệt nhoè) */
  onTick?: (t: number) => void;
  /** đọc kết quả khi xong */
  result: () => number;
}
export interface QuestDef {
  id: string;
  /** số bài §6 */
  n: number;
  model: string;
  /** nút cây được mở bằng bằng chứng của bài */
  node: string;
  /** cần trước (nút cây) — đã nghiên cứu / mở bằng bài khác */
  needs: string[];
  title: L2;
  /** khối lớp gợi ý (GDPT 2018 / đại học) */
  level: L2;
  passes: Record<Pass, { q: L2; setup: L2; options: QOption[]; unit: string }>;
  /** đáp số thiết kế (§6) — test kiểm số đo khớp */
  expect: Record<Pass, number>;
  /** dung sai chấm (cùng đơn vị) */
  tol: number;
  rig: (pass: Pass) => QuestRig;
  /** sau khi đo: lời mô hình (trích số) */
  explain: (pass: Pass, measured: number) => L2;
  reward: QuestReward;
}

// ───────────── tiện ích bàn thử ─────────────

function benchSim(W: number, H: number, cmds: Command[], o: { gridPower?: boolean } = {}): FactorySim {
  const sim = new FactorySim(W, H, { ruleset: 2, gridPower: o.gridPower });
  for (const c of cmds) {
    const r = sim.setup(c);
    if (!r.ok) throw new Error(`bàn thử: lệnh hỏng ${JSON.stringify(c)} → ${r.err}`);
  }
  return sim;
}
const P = (x: number, y: number, kind: number, dir: number, p0 = 0, p1 = 0): Command => ({ k: "place", x, y, kind: kind as never, dir: dir as never, p0, p1 });
const line = (x0: number, x1: number, y: number, dir = 0, p0 = 0): Command[] => {
  const o: Command[] = [];
  for (let x = x0; x <= x1; x++) o.push(P(x, y, KIND.BELT, dir, p0));
  return o;
};
function labRig(model: string, over: Record<string, number>, ticks: number, read: (d: Device, lab: ScienceLab) => number, onTick?: (d: Device, t: number) => void): QuestRig {
  const sim = new FactorySim(1, 1, { ruleset: 2 });
  const lab = ScienceLab.attach(sim);
  const dev = lab.add(model, -1, over, sim);
  return { sim, lab, dev, ticks, result: () => read(dev, lab), onTick: onTick ? (t) => onTick(dev, t) : undefined };
}
const opts = (unit: string, ...vs: number[]): QOption[] => vs.map((v) => ({ id: String(v), label: `${String(v).replace(".", ",")} ${unit}`.trim(), v }));

/** chạy trọn một lượt (test / dự phòng không hoạt hình) */
export function runQuest(q: QuestDef, pass: Pass): { value: number; rig: QuestRig } {
  const rig = q.rig(pass);
  for (let t = 1; t <= rig.ticks; t++) {
    rig.sim.step();
    rig.onTick?.(t);
  }
  return { value: rig.result(), rig };
}
/** lựa chọn gần số đo nhất */
export function nearest(options: QOption[], v: number): QOption {
  return options.reduce((b, o) => (Math.abs(o.v - v) < Math.abs(b.v - v) ? o : b), options[0]);
}
/** chấm một lượt: máy đúng mô hình (số đo trong dung sai đáp số thiết kế) + dự đoán khớp lựa chọn gần số đo */
export function gradeQuest(q: QuestDef, pass: Pass, measured: number, predicted: string | null) {
  const pass_ = Math.abs(measured - q.expect[pass]) <= q.tol;
  const near = nearest(q.passes[pass].options, measured);
  return { modelOk: pass_, right: predicted === near.id, answer: near };
}

// ═════════════ 01 · M1b · Nhịp kiện ═════════════

const q01: QuestDef = {
  id: "q01",
  n: 1,
  model: "belt.meter@1",
  node: "M1b",
  needs: [],
  title: L("Nhịp kiện", "Crate Rhythm"),
  level: L("Lớp 6–7 · Toán, KHTN", "Grades 6–7 · Maths, science"),
  passes: {
    main: {
      q: L("Băng thường đầy kiện cho 120 kiện qua vạch mỗi 30 s. Thay bằng BĂNG NHANH (nguồn vẫn dư, bến vẫn thoáng): 30 s qua bao nhiêu kiện?", "A full normal belt sends 120 crates over the line every 30 s. Swap in a FAST belt (supply still ample, dock still clear): how many cross in 30 s?"),
      setup: L("Nguồn 1 200 kiện/phút → 10 ô băng nhanh → bến. Thước băng gắn giữa tuyến, cửa sổ 600 tick (30 s) đã ổn định.", "Source 1,200 crates/min → 10 fast belt tiles → dock. Belt gauge mid-line, 600-tick (30 s) window after warm-up."),
      options: opts("kiện", 120, 160, 200, 240),
      unit: "kiện",
    },
    transfer: {
      q: L("Vẫn băng nhanh, nhưng nguồn chỉ còn 120 kiện/phút. 30 s qua bao nhiêu kiện?", "Still a fast belt, but the source now gives only 120 crates/min. How many cross in 30 s?"),
      setup: L("Cùng tuyến, nguồn hạ còn 120 kiện/phút.", "Same line, source cut to 120 crates/min."),
      options: opts("kiện", 60, 120, 200),
      unit: "kiện",
    },
  },
  expect: { main: 200, transfer: 60 },
  tol: 0,
  rig: (pass) => {
    const src = pass === "main" ? perH(1200) : perH(120);
    const sim = benchSim(12, 3, [P(0, 1, KIND.SOURCE, 0, ITEM.CRATE, src), ...line(1, 10, 1, 0, 1), P(11, 1, KIND.SINK, 0)]);
    const lab = ScienceLab.attach(sim);
    const dev = lab.add("belt.meter@1", sim.idx(5, 1), { win: 600 }, sim);
    // cửa sổ 1 = khởi động (tick 1–601), cửa sổ 2 = đo (601–1201]
    return { sim, lab, dev, ticks: 1201, result: () => val(dev, "qWin") };
  },
  explain: (pass, m) =>
    pass === "main"
      ? L(`q = 20·v/g: băng nhanh 10/30 đơn vị con mỗi tick → 400/phút → ${m} kiện trong 30 s. Băng đầy nên trần do BĂNG quyết định.`, `q = 20·v/g: a fast belt moves 10/30 sub-units per tick → 400/min → ${m} crates in 30 s. The belt is full, so the BELT sets the ceiling.`)
      : L(`Nguồn 120/phút → ${m} kiện / 30 s dù băng chở được 400/phút: băng thưa, nút thắt là NGUỒN. q = ρ·v với ρ nhỏ.`, `A 120/min source → ${m} crates / 30 s although the belt could carry 400/min: the belt is sparse, the SOURCE is the bottleneck. q = ρ·v with small ρ.`),
  reward: { rp: 4, dossiers: { A: 1 }, nodes: ["M1b"] },
};

// ═════════════ 02 · M2a · Hai nhịp máy ═════════════

/** 2 lò ép (mỗi lò một mỏ cát) → gộp một băng → bộ chia → n máy lắp → bến */
function q02Layout(nAsm: number): Command[] {
  const c: Command[] = [
    P(0, 1, KIND.SOURCE, 0, ITEM.SAND, perH(1200)),
    P(1, 1, KIND.MACHINE, 0, RECIPE.PRESS),
    P(2, 1, KIND.BELT, 1),
    P(2, 2, KIND.BELT, 1),
    P(0, 3, KIND.SOURCE, 0, ITEM.SAND, perH(1200)),
    P(1, 3, KIND.MACHINE, 0, RECIPE.PRESS),
    ...line(2, 4, 3),
    P(5, 3, KIND.SPLIT, 0),
    P(5, 2, KIND.MACHINE, 3, RECIPE.ASSEMBLE),
    P(5, 1, KIND.SINK, 0),
    P(6, 3, KIND.MACHINE, 0, RECIPE.ASSEMBLE),
    P(7, 3, KIND.SINK, 0),
  ];
  if (nAsm >= 3) c.push(P(5, 4, KIND.MACHINE, 1, RECIPE.ASSEMBLE), P(5, 5, KIND.SINK, 0));
  return c;
}
const q02: QuestDef = {
  id: "q02",
  n: 2,
  model: "machine.rhythm@1",
  node: "M2a",
  needs: [],
  title: L("Hai nhịp máy", "Two Machine Rhythms"),
  level: L("Lớp 7 · Toán (tỉ lệ), đại học · vận trù", "Grade 7 · Maths (ratio), university · OR"),
  passes: {
    main: {
      q: L("Lò ép 4 s/mẻ, máy lắp 6 s/mẻ. Hai lò ép nuôi BA máy lắp: bến nhận bao nhiêu bộ lọc mỗi phút?", "Presses take 4 s per batch, assemblers 6 s. Two presses feed THREE assemblers: how many filters per minute reach the docks?"),
      setup: L("2 mỏ cát dư → 2 lò ép → gộp một băng → bộ chia → 3 máy lắp → 3 bến. Đo 60 s sau 2 phút khởi động.", "2 ample sand pits → 2 presses → one merged belt → splitter → 3 assemblers → 3 docks. Measure 60 s after a 2-minute warm-up."),
      options: opts("/phút", 10, 20, 30, 45),
      unit: "/phút",
    },
    transfer: {
      q: L("Bớt còn HAI máy lắp. Bến nhận bao nhiêu bộ lọc mỗi phút?", "Remove one: TWO assemblers. How many filters per minute now?"),
      setup: L("Cùng xưởng, gỡ máy lắp phía nam.", "Same factory, the southern assembler removed."),
      options: opts("/phút", 10, 20, 30),
      unit: "/phút",
    },
  },
  expect: { main: 30, transfer: 20 },
  tol: 1,
  rig: (pass) => {
    const sim = benchSim(9, 7, q02Layout(pass === "main" ? 3 : 2));
    const lab = ScienceLab.attach(sim);
    const dev = lab.add("machine.rhythm@1", sim.idx(5, 2), { win: 1200 }, sim);
    const cut = lab.add("cut.scanner@1", -1, { every: 1200 }, sim);
    // cửa sổ quét 1200 tick: mốc ở tick 1, 1201, 2401, 3601 → số đo (2401, 3601]
    return { sim, lab, dev, ticks: 3601, result: () => Math.round(val(cut, "qMin") / 100) };
  },
  explain: (pass, m) =>
    pass === "main"
      ? L(`2 lò × 15 = 30 lõi/phút; 3 máy lắp × 10 = 30 → cân: đo ${m}/phút. lcm(4 s, 6 s) = 12 s: mỗi lò 3 mẻ, mỗi máy lắp 2 mẻ.`, `2 presses × 15 = 30 cores/min; 3 assemblers × 10 = 30 → balanced: measured ${m}/min. lcm(4 s, 6 s) = 12 s: 3 batches per press, 2 per assembler.`)
      : L(`2 máy lắp × 10 = 20 < 30 lõi/phút: máy lắp là nút thắt (Máy quét lát cắt chỉ đúng cụm máy lắp), lõi dồn lại. Đo ${m}/phút.`, `2 assemblers × 10 = 20 < 30 cores/min: assembly is the bottleneck (the Cut Scanner points right at it), cores pile up. Measured ${m}/min.`),
  reward: { rp: 4, dossiers: { A: 1 }, nodes: ["M2a"] },
};

// ═════════════ 03 · P2c · Chia một luồng gió ═════════════

function q03Layout(): Command[] {
  return [
    P(5, 4, KIND.POLE, 0),
    P(5, 2, KIND.GEN, 0, GEN_WIND),
    P(4, 5, KIND.SOURCE, 3, ITEM.SAND, perH(60)),
    P(4, 4, KIND.MACHINE, 3, RECIPE.PRESS),
    P(4, 3, KIND.SINK, 0),
    P(6, 5, KIND.SOURCE, 3, ITEM.SAND, perH(60)),
    P(6, 4, KIND.MACHINE, 3, RECIPE.PRESS),
    P(6, 3, KIND.SINK, 0),
  ];
}
const q03: QuestDef = {
  id: "q03",
  n: 3,
  model: "grid.share@1",
  node: "P2c",
  needs: ["P1b"],
  title: L("Chia một luồng gió", "Sharing One Wind"),
  level: L("Lớp 9–10 · Vật lí (công suất), Tin học (luật chia)", "Grades 9–10 · Physics (power), Informatics (sharing rule)"),
  passes: {
    main: {
      q: L("Hai lò ép (60 W mỗi lò) cùng một Trạm Gió 80 W. Đủ điện một mẻ mất 80 tick (4 s). Giờ một mẻ mất bao lâu?", "Two presses (60 W each) share one 80 W Wind Station. At full power a batch takes 80 ticks (4 s). How long now?"),
      setup: L("Cùng một mạng: S = 80 W, D = 120 W. Tủ chia watt gắn ở lò phía tây, đo thời gian mẻ đã xong.", "One grid: S = 80 W, D = 120 W. Watt-share cabinet on the western press, timing completed batches."),
      options: opts("s", 4, 5, 6, 8),
      unit: "s",
    },
    transfer: {
      q: L("Gió yếu: trạm chỉ còn 40 W. Một mẻ mất bao lâu?", "Weak wind: the station gives only 40 W. How long per batch?"),
      setup: L("Cùng xưởng, công suất trạm hạ còn 40 W ngay từ đầu.", "Same factory, the station set to 40 W from the start."),
      options: opts("s", 6, 8, 10, 12),
      unit: "s",
    },
  },
  expect: { main: 6, transfer: 12 },
  tol: 0,
  rig: (pass) => {
    const sim = benchSim(12, 8, q03Layout(), { gridPower: true });
    if (pass === "transfer") sim.setup({ k: "param", x: 5, y: 2, p0: 40 });
    const lab = ScienceLab.attach(sim);
    const dev = lab.add("grid.share@1", sim.idx(4, 4), {}, sim);
    return { sim, lab, dev, ticks: 1000, result: () => val(dev, "tMeas") / TPS };
  },
  explain: (pass, m) =>
    pass === "main"
      ? L(`s = ⌊1200·80/120⌋ = 800 → công một mẻ 80 × 1200 = 96 000 chia 800 = 120 tick = ${m} s. Cả hai lò cùng chậm: 2 × 10 = 20 lõi/phút.`, `s = ⌊1200·80/120⌋ = 800 → a batch's 80 × 1200 = 96,000 work units ÷ 800 = 120 ticks = ${m} s. Both presses slow equally: 2 × 10 = 20 cores/min.`)
      : L(`s = ⌊1200·40/120⌋ = 400 → 96 000 / 400 = 240 tick = ${m} s. Thiếu một nửa điện → mẻ dài gấp ba so với đủ điện.`, `s = ⌊1200·40/120⌋ = 400 → 96,000 / 400 = 240 ticks = ${m} s. A third of the needed power → batches three times as long.`),
  reward: { rp: 5, dossiers: { A: 1 }, nodes: ["P2c"] },
};

// ═════════════ 04 · C2b · Cổng mảnh ═════════════

const q04: QuestDef = {
  id: "q04",
  n: 4,
  model: "cracker.ports@1",
  node: "C2b",
  needs: [],
  title: L("Cổng mảnh", "The Shard Port"),
  level: L("Lớp 8 · KHTN (bảo toàn), Toán", "Grade 8 · Science (conservation), Maths"),
  passes: {
    main: {
      q: L("Máy tách vỏ có đầu TẤM thông ra bến nhưng cổng MẢNH bên phải bị chặn. Trong 60 s máy tách được mấy mẻ?", "The shell cracker's PLATE exit is clear to a dock but the SHARD port on the right is blocked. How many batches in 60 s?"),
      setup: L("Kho vỏ 60/phút → máy tách vỏ → bến tấm. Không có gì nhận mảnh. Đếm mẻ tại máy.", "Shell store 60/min → shell cracker → plate dock. Nothing takes shards. Count batches at the machine."),
      options: opts("mẻ", 0, 2, 7, 15),
      unit: "mẻ",
    },
    transfer: {
      q: L("Đặt một bến nhận MẢNH ở cổng phải. Mỗi phút (đã chạy ổn) máy tách được mấy mẻ?", "Put a SHARD dock on the right port. Batches per minute once running?"),
      setup: L("Cùng xưởng + bến mảnh. Đo 60 s sau 20 s khởi động.", "Same factory + shard dock. Measure 60 s after 20 s warm-up."),
      options: opts("mẻ", 2, 10, 15, 30),
      unit: "mẻ",
    },
  },
  expect: { main: 2, transfer: 15 },
  tol: 0,
  rig: (pass) => {
    const cmds = [P(0, 2, KIND.SOURCE, 0, ITEM.SHELL, perH(60)), P(1, 2, KIND.MACHINE, 0, RECIPE.CRACK), P(2, 2, KIND.SINK, 0, ITEM.PLATE)];
    if (pass === "transfer") cmds.push(P(1, 3, KIND.SINK, 0, ITEM.SHARD));
    const sim = benchSim(5, 5, cmds);
    const lab = ScienceLab.attach(sim);
    const dev = lab.add("cracker.ports@1", sim.idx(1, 2), {}, sim);
    if (pass === "main") return { sim, lab, dev, ticks: 1200, result: () => val(dev, "crafts") };
    let at400 = 0;
    return {
      sim,
      lab,
      dev,
      ticks: 1600,
      onTick: (t) => {
        if (t === 400) at400 = val(dev, "crafts");
      },
      result: () => val(dev, "crafts") - at400,
    };
  },
  explain: (pass, m) =>
    pass === "main"
      ? L(`Mỗi mẻ ra 1 tấm + 1 mảnh. Cổng mảnh giữ tối đa 2 → sau ${m} mẻ máy DỪNG dù đầu tấm trống: b_mảnh + 1 ≤ 2 không còn đúng.`, `Each batch makes 1 plate + 1 shard. The shard port holds at most 2 → after ${m} batches the machine STOPS although the plate exit is empty: b_shard + 1 ≤ 2 no longer holds.`)
      : L(`Cả hai cổng thông: 2 vỏ mỗi 4 s → ${m} mẻ/phút, đồng thời ${m} tấm và ${m} mảnh. Mảnh giờ là nguyên liệu dùng được.`, `Both ports clear: 2 shells per 4 s → ${m} batches/min, with ${m} plates and ${m} shards. Shards are now a usable feedstock.`),
  reward: { rp: 4, dossiers: { A: 1 }, nodes: ["C2b"] },
};

// ═════════════ 05 · P3a · Hai bình một áo ═════════════

const q05: QuestDef = {
  id: "q05",
  n: 5,
  model: "heat.twoNode@1",
  node: "P3a",
  needs: ["P1c"],
  title: L("Hai bình một áo", "Two Vessels, One Jacket"),
  level: L("Lớp 8 · KHTN (truyền nhiệt) · đại học: giải tích số", "Grade 8 · Science (heat transfer) · university: numerical analysis"),
  passes: {
    main: {
      q: L("Hai bình 1000 J/K ở 20 °C và 40 °C nối qua áo G = 100 W/K. Tick đầu (0,05 s) có bao nhiêu nhiệt đi qua áo?", "Two 1000 J/K vessels at 20 °C and 40 °C joined by a G = 100 W/K jacket. How much heat crosses in the first tick (0.05 s)?"),
      setup: L("Bàn thử nhiệt cách ly ngoài, đọc sổ nhiệt của áo sau tick 1 (và chạy tiếp 20 s để xem cân bằng).", "Insulated heat bench; read the jacket's heat ledger after tick 1 (then run on for 20 s to watch equilibrium)."),
      options: opts("J", 20, 50, 100, 2000),
      unit: "J",
    },
    transfer: {
      q: L("Thay áo mỏng hơn: G = 50 W/K. Tick đầu qua bao nhiêu nhiệt?", "A thinner jacket: G = 50 W/K. Heat in the first tick?"),
      setup: L("Cùng hai bình, chỉ đổi G.", "Same vessels, only G changed."),
      options: opts("J", 25, 50, 100, 200),
      unit: "J",
    },
  },
  expect: { main: 100, transfer: 50 },
  tol: 0,
  rig: (pass) => {
    let first = 0;
    return labRig(
      "heat.twoNode@1",
      pass === "main" ? {} : { G: 50000 },
      400,
      () => first / 1000,
      (d, t) => {
        if (t === 1) first = val(d, "q");
      },
    );
  },
  explain: (pass, m) =>
    pass === "main"
      ? L(`q = G·ΔT·h = 100 × 20 × 0,05 = ${m} J → 20,1 °C và 39,9 °C; tick sau 99 J vì chênh còn 19,8 K. Cân bằng ở 30 °C.`, `q = G·ΔT·h = 100 × 20 × 0.05 = ${m} J → 20.1 °C and 39.9 °C; the next tick moves 99 J since the gap is now 19.8 K. Equilibrium at 30 °C.`)
      : L(`G giảm một nửa → q = ${m} J: nhiệt đi chậm hơn nhưng vẫn tới cùng 30 °C (G đổi TỐC ĐỘ, không đổi đích).`, `Half the G → q = ${m} J: heat moves slower but still ends at 30 °C (G changes the RATE, not the destination).`),
  reward: { rp: 5, dossiers: { A: 1 }, nodes: ["P3a"] },
};

// ═════════════ 06 · P3b · Bầu khí đổi cỡ ═════════════

const q06: QuestDef = {
  id: "q06",
  n: 6,
  model: "gas.bulb@1",
  node: "P3b",
  needs: ["P1c"],
  title: L("Bầu khí đổi cỡ", "Resizing the Gas Bulb"),
  level: L("Lớp 8 (quan sát) · Lớp 12 Vật lí (khí lý tưởng)", "Grade 8 (observe) · Grade 12 Physics (ideal gas)"),
  passes: {
    main: {
      q: L("10 mol khí ở 300 K trong 0,1 m³ đo được 249 420 Pa. Kéo pít-tông cho gấp đôi thể tích, chờ ổn nhiệt. Áp suất?", "10 mol at 300 K in 0.1 m³ reads 249,420 Pa. Pull the piston to double the volume and let it settle. Pressure?"),
      setup: L("Bầu khí trong bể 300 K, pít-tông 20 L/s, đọc sau 30 s.", "Bulb in a 300 K bath, piston at 20 L/s, read after 30 s."),
      options: opts("Pa", 62355, 124710, 249420, 498840),
      unit: "Pa",
    },
    transfer: {
      q: L("Giữ 0,2 m³ nhưng hâm bể lên 360 K. Áp suất sau khi ổn nhiệt?", "Keep 0.2 m³ but warm the bath to 360 K. Pressure once settled?"),
      setup: L("Bầu đã ở 0,2 m³, bể 360 K.", "Bulb already at 0.2 m³, bath at 360 K."),
      options: opts("Pa", 124710, 149652, 179582, 249420),
      unit: "Pa",
    },
  },
  expect: { main: 124710, transfer: 149652 },
  tol: 0,
  rig: (pass) =>
    pass === "main" ? labRig("gas.bulb@1", { Vt: 200000 }, 600, (d) => val(d, "p")) : labRig("gas.bulb@1", { V0: 200000, Vt: 200000, Tb: 360000 }, 600, (d) => val(d, "p")),
  explain: (pass, m) =>
    pass === "main"
      ? L(`pV = nRT: n, T giữ nguyên → V gấp đôi thì p còn một nửa = ${m} Pa. Lúc kéo nhanh khí nguội đi một chút (giãn đoạn nhiệt) rồi bể kéo về 300 K.`, `pV = nRT: same n and T → double V halves p = ${m} Pa. During the fast pull the gas cools a little (adiabatic) before the bath brings it back to 300 K.`)
      : L(`p = nRT/V = 10 × 8,314 × 360 / 0,2 = ${m} Pa: T tăng 20 % → p tăng 20 %.`, `p = nRT/V = 10 × 8.314 × 360 / 0.2 = ${m} Pa: T up 20 % → p up 20 %.`),
  reward: { rp: 5, dossiers: { A: 1 }, nodes: ["P3b"] },
};

// ═════════════ 07 · P3c · Bán kính đường ống ═════════════

const Q07_BASE = 62832; // nL/s — ống r = 2 mm của bài (ghi cạnh câu hỏi)
const q07: QuestDef = {
  id: "q07",
  n: 7,
  model: "pipe.poiseuille@1",
  node: "P3c",
  needs: ["P1a"],
  title: L("Bán kính đường ống", "Pipe Radius"),
  level: L("Lớp 8 (quan sát) · đại học: cơ học chất lưu", "Grade 8 (observe) · university: fluid mechanics"),
  passes: {
    main: {
      q: L("Ống 2 mm cho 0,0628 mL/s. Thay ống bán kính 4 mm (cùng dài 1 m, cùng chênh áp 100 Pa): lưu lượng gấp mấy lần?", "A 2 mm pipe gives 0.0628 mL/s. Swap in a 4 mm radius pipe (same 1 m, same 100 Pa): how many times the flow?"),
      setup: L("Bơm 100 Pa, chất lỏng 0,01 Pa·s, dòng tầng. Đo lưu lượng sau 1 s.", "100 Pa pump, 0.01 Pa·s liquid, laminar. Measure flow after 1 s."),
      options: opts("×", 2, 4, 8, 16),
      unit: "×",
    },
    transfer: {
      q: L("Giữ ống 4 mm nhưng dài gấp đôi (2 m). So với ống 2 mm · 1 m, lưu lượng gấp mấy lần?", "Keep the 4 mm pipe but double its length (2 m). Compared with the 2 mm · 1 m pipe, how many times the flow?"),
      setup: L("Cùng bơm, ống 4 mm · 2 m.", "Same pump, 4 mm · 2 m pipe."),
      options: opts("×", 4, 8, 16, 32),
      unit: "×",
    },
  },
  expect: { main: 16, transfer: 8 },
  tol: 0.16,
  rig: (pass) => labRig("pipe.poiseuille@1", pass === "main" ? { r: 4000 } : { r: 4000, Lp: 2000 }, 20, (d) => Math.round((val(d, "q") / Q07_BASE) * 100) / 100),
  explain: (pass, m) =>
    pass === "main"
      ? L(`Poiseuille q ∝ r⁴: 2⁴ = 16 → đo ${m}× (1,00531 mL/s). Re ≈ 16 ≪ 2000 nên công thức còn đúng.`, `Poiseuille q ∝ r⁴: 2⁴ = 16 → measured ${m}× (1.00531 mL/s). Re ≈ 16 ≪ 2000, so the formula still holds.`)
      : L(`q ∝ r⁴ / L: 16 / 2 = 8 → đo ${m}×. Ống dài gấp đôi chỉ làm mất một nửa, còn bán kính tác động mũ bốn.`, `q ∝ r⁴ / L: 16 / 2 = 8 → measured ${m}×. Doubling the length only halves it; the radius acts to the fourth power.`),
  reward: { rp: 5, dossiers: { A: 1 }, nodes: ["P3c"] },
};

// ═════════════ 08 · P4a · Xung qua RC ═════════════

const q08: QuestDef = {
  id: "q08",
  n: 8,
  model: "rc.step@1",
  node: "P4a",
  needs: ["P1b"],
  title: L("Xung qua RC", "A Step Through RC"),
  level: L("Lớp 11 Vật lí · đại học: giải tích số", "Grade 11 Physics · university: numerical analysis"),
  passes: {
    main: {
      q: L("Bậc 8 V vào mô-đun RC = 0,2 s, lõi bước Euler h = 0,05 s. Sau 4 tick (0,2 s) tụ ĐO được bao nhiêu volt?", "An 8 V step into an RC = 0.2 s module; the core takes Euler steps of h = 0.05 s. After 4 ticks (0.2 s), what does the capacitor READ?"),
      setup: L("V₀ = 0, k = 1 bước con. Đọc điện áp tụ từng tick.", "V₀ = 0, k = 1 sub-step. Read the capacitor every tick."),
      options: [
        { id: "4", label: "4 V", v: 4 },
        { id: "5.06", label: "5,06 V", v: 5.057 },
        { id: "5.47", label: "5,47 V", v: 5.469 },
        { id: "8", label: "8 V", v: 8 },
      ],
      unit: "V",
    },
    transfer: {
      q: L("Chia mỗi tick thành k = 4 bước con. Sau 0,2 s đọc bao nhiêu?", "Split each tick into k = 4 sub-steps. Reading after 0.2 s?"),
      setup: L("Cùng mạch, k = 4.", "Same circuit, k = 4."),
      options: [
        { id: "5.06", label: "5,06 V", v: 5.057 },
        { id: "5.15", label: "5,15 V", v: 5.151 },
        { id: "5.47", label: "5,47 V", v: 5.469 },
      ],
      unit: "V",
    },
  },
  expect: { main: 5.46875, transfer: 5.151 },
  tol: 0.01,
  rig: (pass) => labRig("rc.step@1", pass === "main" ? {} : { k: 4 }, 4, (d) => val(d, "V") / 1e6),
  explain: (pass, m) =>
    pass === "main"
      ? L(`Euler: V ← V + (8 − V)/4 → 2; 3,5; 4,625; ${m} V. Nghiệm thật 8(1 − e⁻¹) = 5,057 V — chênh 0,41 V là SAI SỐ BƯỚC, không phải lỗi đo.`, `Euler: V ← V + (8 − V)/4 → 2; 3.5; 4.625; ${m} V. The exact value 8(1 − e⁻¹) = 5.057 V — the 0.41 V gap is STEP ERROR, not a measuring fault.`)
      : L(`k = 4: 8(1 − (15/16)¹⁶) = ${m} V — bước nhỏ 4 lần, sai số còn ~¼ (Euler bậc 1).`, `k = 4: 8(1 − (15/16)¹⁶) = ${m} V — a 4× smaller step leaves ~¼ of the error (first-order Euler).`),
  reward: { rp: 6, dossiers: { A: 2 }, nodes: ["P4a"] },
};

// ═════════════ 09 · P4b · Kính đọc vân ═════════════

const q09: QuestDef = {
  id: "q09",
  n: 9,
  model: "lens.thin@1",
  node: "P4b",
  needs: ["P1a"],
  title: L("Kính đọc vân", "Reading the Grain"),
  level: L("Lớp 9 · KHTN (thấu kính)", "Grade 9 · Science (lenses)"),
  passes: {
    main: {
      q: L("Kính hội tụ f = 10 cm, vạch đo cao 4 cm cách kính 30 cm. Đặt cảm biến cách kính bao nhiêu để ảnh rõ nhất?", "A converging lens, f = 10 cm; a 4 cm marker 30 cm away. How far behind the lens should the sensor sit for the sharpest image?"),
      setup: L("Cảm biến quét ray từ 10 cm tới 25 cm (5 cm/s), máy ghi vệt nhoè; lấy vị trí nhoè nhỏ nhất.", "The sensor sweeps the rail from 10 cm to 25 cm (5 cm/s) logging blur; take the least-blur position."),
      options: opts("cm", 10, 15, 20, 30),
      unit: "cm",
    },
    transfer: {
      q: L("Dời vạch đo lại gần: cách kính 20 cm. Cảm biến đặt ở đâu?", "Move the marker closer: 20 cm from the lens. Where should the sensor go?"),
      setup: L("Cùng kính, dₒ = 20 cm; quét 10 → 30 cm.", "Same lens, dₒ = 20 cm; sweep 10 → 30 cm."),
      options: opts("cm", 10, 15, 20, 40),
      unit: "cm",
    },
  },
  expect: { main: 15, transfer: 20 },
  tol: 0.1,
  rig: (pass) => {
    let best = Infinity;
    let at = 0;
    const end = pass === "main" ? 250000 : 300000;
    return labRig(
      "lens.thin@1",
      pass === "main" ? { x0: 100000, xt: end } : { dobj: 200000, x0: 100000, xt: end },
      pass === "main" ? 62 : 82,
      () => Math.round(at / 1000) / 10,
      (d) => {
        const b = val(d, "blur");
        if (b < best) {
          best = b;
          at = val(d, "xs");
        }
      },
    );
  },
  explain: (pass, m) =>
    pass === "main"
      ? L(`1/f = 1/dₒ + 1/dᵢ → dᵢ = 10·30/(30 − 10) = ${m} cm; m = −dᵢ/dₒ = −0,5 → ảnh cao 2 cm, NGƯỢC chiều.`, `1/f = 1/dₒ + 1/dᵢ → dᵢ = 10·30/(30 − 10) = ${m} cm; m = −dᵢ/dₒ = −0.5 → a 2 cm image, UPSIDE DOWN.`)
      : L(`dₒ = 2f → dᵢ = 2f = ${m} cm, ảnh bằng vật (m = −1). Vật càng gần tiêu điểm thì ảnh càng xa.`, `dₒ = 2f → dᵢ = 2f = ${m} cm, image the same size (m = −1). The closer the object to the focus, the farther the image.`),
  reward: { rp: 5, dossiers: { A: 1 }, nodes: ["P4b"] },
};

export const QUESTS: readonly QuestDef[] = [q01, q02, q03, q04, q05, q06, q07, q08, q09];
export const QUEST_BY_ID: ReadonlyMap<string, QuestDef> = new Map(QUESTS.map((q) => [q.id, q]));
