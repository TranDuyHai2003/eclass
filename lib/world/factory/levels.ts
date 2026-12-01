/**
 * Bến Bình Lưu — các thử thách giai đoạn 0 (docs/ai-reviews/factory-map/PLAN.md §4).
 * Mỗi màn: lưới nhỏ, thực thể dựng sẵn (khoá / không khoá), công cụ được dùng + giới hạn, câu DỰ ĐOÁN trước khi chạy,
 * cửa sổ ĐO (khởi động + đo, tính bằng tick mô phỏng), cách CHẤM và lời GIẢI THÍCH ngắn.
 * Thuần dữ liệu + hàm thuần: worker, luồng chính và test dùng chung; sau này máy chủ chấm lại bằng chính các hàm này.
 */
import { GEN_WHEEL, GEN_WIND, INS, ITEM, ITEM_COUNT, KIND, POWER_Q, RECIPE, RECIPES, TANK_CAP, TPS, recipePerMin, type Dir, type L2 } from "./defs";
import { FactorySim, toolKey, type Command, type LogEntry, type Schedule, type SimOptions, type ToolKey } from "./sim";
import { seedFluid, type Tide } from "./rs3";
import type { Rs5Opts } from "./rs5";

/**
 * Công cụ xây. Giai đoạn 0: belt / split / press / assemble / chest. Giai đoạn 1 (bộ luật 2, màn 4–12): tay gắp thường / lọc / tầm xa,
 * hầm / cầu (đặt HAI đầu — xem factoryState.placeAt), cột sứ, Trạm Gió Vòm (80 W), Guồng Máng (40 W), máy dán màng.
 */
export type ToolId =
  | "belt"
  | "split"
  | "press"
  | "assemble"
  | "chest"
  | "inserter"
  | "filterInserter"
  | "longInserter"
  | "tunnel"
  | "bridge"
  | "pole"
  | "wind"
  | "wheel"
  | "seal"
  // ── sandbox thế giới mở (Giai đoạn 2 — A2) ──
  /** băng nhanh (p0 = 1, 400 món / phút) */
  | "fastBelt"
  /** máy tách vỏ (đồng sản phẩm: tấm + mảnh) */
  | "crack"
  /** máy khoan: nguồn trên ô quặng — món + tốc độ do vỏ sandbox gán theo mỏ (lib/world/factory/world/runtime.ts) */
  | "drill"
  // ── B1 · thế giới phản ứng: cột điện mang vai trò (p0) — lõi coi như cột thường, vỏ B1 (world/reactive.ts) đọc p0 ──
  /** Tháp ổn định (cột p0 = 1): làm tan Vân Rỗng trong 6 ô khi lưới có điện */
  | "stab"
  /** Bộ lọc nhiễu (cột p0 = 2): hút tối đa 24 nhiễu / chunk / 2 s khi có điện */
  | "silencer"
  // ── B3 · bộ luật 3: lưu chất, lò mẻ, mạch logic ──
  | "pipe"
  | "pump"
  | "tank"
  | "valve"
  | "sensor"
  | "gate"
  | "kiln"
  | "dryAir"
  | "dryHot"
  | "burner"
  | "recycle"
  // ── B4 · bộ luật 4: đường thuỷ ──
  /** luồng hai chiều (kéo như ống) */
  | "lane"
  /** luồng một chiều (kéo — hướng theo nét kéo) */
  | "oneway"
  /** bến bốc (quay mặt vào kho trên bờ) / bến dỡ (quay mặt vào bến nhận / kho) */
  | "dockLoad"
  | "dockUnload"
  /** đèn khối / đèn xích */
  | "signal"
  | "chain"
  /** sà lan (đặt trên nước: một ô luồng + một sà lan) */
  | "barge"
  // ── B5 · bộ luật 5: Trạm Kinh Tuyến ──
  /** cửa phóng thường (6 kiện / 6 s) / cửa phóng lớn (15 kiện / 10 s) — p1 = pha (giây) */
  | "launch"
  | "launchBig"
  /** bệ đón (nhận khoang, xuất hàng ra phía trước) */
  | "catch";

export interface PreEnt {
  kind: (typeof KIND)[keyof typeof KIND];
  x: number;
  y: number;
  dir: Dir;
  p0?: number;
  p1?: number;
  p2?: number;
  locked?: boolean;
}

/** vùng địa hình (bộ luật 2), bao cả hai đầu */
export interface TerrainRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** cao độ bậc */
  h?: number;
  water?: boolean;
  /** dải đá cấm khoan (hầm từ chối) */
  noBore?: boolean;
  /** false = vật cản (đá / vách) — không xây, hầm vẫn đào được nếu không cấm khoan */
  land?: boolean;
  /** ổ chỉ nhận tay gắp (TER.SLOT) */
  slot?: boolean;
}

export interface Choice {
  id: string;
  label: string;
}
export interface Question {
  q: L2;
  options: Choice[];
  answer: string;
}

export interface LevelSpec {
  id: string;
  /** số thứ tự hiển thị (0 = xưởng tự do) */
  n: number;
  name: L2;
  /** mục tiêu một dòng */
  goal: L2;
  /** cấp học gợi ý */
  band: L2;
  W: number;
  H: number;
  /** các ô nước (không xây được): "x,y" */
  water?: string[];
  pre: PreEnt[];
  /** món đặt sẵn trên băng: [x, y, loại, quãng tới mép ra] */
  seeds?: [number, number, number, number][];
  tools: ToolId[];
  limits?: Partial<Record<ToolKey, number>>;
  predict?: Question;
  /** câu hỏi ở bước giải thích (chuyển giao: vd. ƯCLN sau BCNN) */
  quiz?: Question;
  /** lời giải câu chuyển giao — chỉ hiện sau khi người chơi đã trả lời */
  quizExplain?: L2;
  /** thời gian khởi động / cửa sổ đo (tick) */
  warm: number;
  win: number;
  /** giải thích ngắn sau khi đo (1–2 dòng) + công thức một dòng */
  explain: L2;
  formula: Formula;
  /** gợi ý một dòng (sau 2 lần đo chưa đạt) */
  hint: L2;
  /** tiêu chí sao 3 (mô tả) */
  star3: L2;
  /** biến thể sao 3 (C2: đổi tốc độ nguồn) */
  /**
   * biến thể sao 3 (C2: đổi tốc độ nguồn) + chữ RIÊNG của bản đồ biến thể (mục tiêu, giải thích, công thức) — chơi thử D · bug 6:
   * biến thể nguồn 9/phút vẫn in "12 ÷ 3 = 4 … 8 … 4" và "A cần 8, B cần 4"
   */
  variant?: { label: L2; cmds: Command[]; predict: Question; goal?: L2; explain?: L2; formula?: Formula; hint?: L2 };
  // ── bộ luật 2 (màn 4–12, RESEARCH_PHASE1_CODEX.md §2) ──
  /** bộ luật lõi: 1 = giai đoạn 0 (mặc định, màn 1–3 + replay cũ), 2 = giai đoạn 1 */
  ruleset?: 1 | 2;
  /** bật lưới điện (màn 9–12); tắt = máy được cấp sẵn điện theo kịch bản (màn 4–8) */
  gridPower?: boolean;
  /** địa hình theo vùng, áp theo thứ tự */
  terrain?: TerrainRect[];
  /** cạnh dốc do tác giả màn đặt: [x, y, hướng] */
  ramps?: [number, number, Dir][];
  /** lịch tuyệt đối cho nguồn xung (p2 = chỉ số + 1) / bến theo vé */
  scheds?: Schedule[];
  /** lệnh kịch bản theo tick (gió đổi, đóng hành lang…) — một phần trạng thái đầu */
  script?: LogEntry[];
  /** cặp hầm / cầu dựng sẵn */
  pairs?: { kind: (typeof KIND)[keyof typeof KIND]; x: number; y: number; dir: Dir; len: number; locked?: boolean }[];
  // ── bộ luật 3 (B3, màn 13–24) ──
  /** bật bộ luật 3 (lưu chất, lò mẻ, mạch logic) — cờ trên bộ luật 2 */
  rs3?: boolean;
  /** lịch triều (cửa lấy nước) */
  tide?: Tide;
  /** lưu chất đặt sẵn trong bể / ống khoá: [x, y, món, thể tích] */
  fluidSeeds?: [number, number, number, number][];
  // ── bộ luật 4 (B4, màn 22–24) ──
  /** bật bộ luật 4 (đường thuỷ: luồng, bến sà lan, đèn tín hiệu, sà lan) — cờ trên bộ luật 2 */
  rs4?: boolean;
  // ── bộ luật 5 (B5, màn 25–27) ──
  /** bật bộ luật 5 (cửa phóng theo cửa sổ, bệ đón, bão từ theo kịch bản) — cờ trên bộ luật 2 */
  rs5?: boolean | Rs5Opts;
}

const per = (perMin: number) => perMin * 60; // món / giờ

/** công thức một dòng: chuỗi ký hiệu chung cho cả hai ngôn ngữ, hoặc { vi, en } khi có chữ (bản en từng hiện "BCNN… lõi") */
export type Formula = string | L2;
export const fmla = (f: Formula | undefined, lang: keyof L2): string => (f == null ? "" : typeof f === "string" ? f : f[lang]);

/** chữ của màn theo bản đồ đang chơi (biến thể có chữ riêng thì dùng chữ đó) — bảng mục tiêu, thẻ kết quả, gợi ý */
export function specText(spec: LevelSpec, variant: boolean): { goal: L2; explain: L2; formula: Formula; hint: L2 } {
  const v = variant ? spec.variant : undefined;
  return { goal: v?.goal ?? spec.goal, explain: v?.explain ?? spec.explain, formula: v?.formula ?? spec.formula, hint: v?.hint ?? spec.hint };
}

/** tạo mô phỏng cho màn: đất, thực thể dựng sẵn, món đặt sẵn, giới hạn */
export function makeSim(spec: LevelSpec, opts: SimOptions = {}): FactorySim {
  const sim = new FactorySim(spec.W, spec.H, { ruleset: spec.ruleset ?? 1, gridPower: spec.gridPower, rs3: spec.rs3, rs4: spec.rs4, rs5: spec.rs5, tide: spec.tide, ...opts });
  for (const w of spec.water ?? []) {
    const [x, y] = w.split(",").map(Number);
    const c = sim.idx(x, y);
    if (c >= 0) sim.setCellTerrain(c, { land: 0 });
  }
  for (const r of spec.terrain ?? [])
    for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) sim.setTerrain(x, y, { h: r.h, water: r.water, noBore: r.noBore, land: r.land, slot: r.slot });
  for (const [x, y, d] of spec.ramps ?? []) sim.setRamp(x, y, d);
  if (spec.scheds) sim.setSchedules(spec.scheds);
  if (spec.script) sim.script = spec.script.map((x) => ({ tick: x.tick, cmd: x.cmd }));
  for (const p of spec.pairs ?? []) sim.setup({ k: "pair", x: p.x, y: p.y, kind: p.kind, dir: p.dir, len: p.len, locked: p.locked });
  for (const p of spec.pre) sim.setup({ k: "place", x: p.x, y: p.y, kind: p.kind, dir: p.dir, p0: p.p0, p1: p.p1, p2: p.p2, locked: p.locked });
  for (const [x, y, item, o] of spec.seeds ?? []) sim.seed(x, y, item, o);
  for (const [x, y, fl, v] of spec.fluidSeeds ?? []) seedFluid(sim, x, y, fl, v);
  sim.limits = { ...(spec.limits ?? {}) };
  return sim;
}

// ───────────── các màn ─────────────

const SRC = KIND.SOURCE;
const SINK = KIND.SINK;
const BELT = KIND.BELT;

export const LEVELS: LevelSpec[] = [
  {
    id: "first",
    n: 1,
    name: { vi: "Kiện hàng đầu tiên", en: "The first crate" },
    goal: { vi: "Nối kho với bến. Có một đoạn băng quay ngược!", en: "Connect the yard to the dock. One belt piece is turned backwards!" },
    band: { vi: "Tiểu học", en: "Primary" },
    W: 12,
    H: 7,
    water: ["0,0", "1,0", "0,1", "11,0", "11,6", "10,6", "0,6", "0,5"],
    pre: [
      { kind: SRC, x: 1, y: 3, dir: 0, p0: ITEM.CRATE, p1: per(12), locked: true },
      { kind: BELT, x: 2, y: 3, dir: 0 },
      { kind: BELT, x: 3, y: 3, dir: 0 },
      { kind: BELT, x: 4, y: 3, dir: 2 },
      { kind: BELT, x: 5, y: 3, dir: 0 },
      { kind: BELT, x: 8, y: 3, dir: 0 },
      { kind: BELT, x: 9, y: 3, dir: 0 },
      { kind: SINK, x: 10, y: 3, dir: 0, p0: 0, p1: 0, locked: true },
    ],
    seeds: [
      [3, 3, ITEM.CRATE, 0],
      [3, 3, ITEM.CRATE, 30],
      [3, 3, ITEM.CRATE, 60],
    ],
    tools: ["belt"],
    predict: {
      q: { vi: "Kho nhả 12 kiện mỗi phút, băng chở tối đa 240. Nối xong, mỗi phút bến nhận mấy kiện?", en: "The yard sends 12 crates a minute; the belt can carry 240. Once connected, how many crates reach the dock per minute?" },
      options: [
        { id: "6", label: "6" },
        { id: "12", label: "12" },
        { id: "240", label: "240" },
      ],
      answer: "12",
    },
    warm: 20 * TPS,
    win: 60 * TPS,
    explain: {
      vi: "Băng chở đúng lượng kho cấp. Kho nhả 12/phút, bến nhận 12/phút. Một ô quay ngược chặn cả tuyến dù băng vẫn chạy.",
      en: "A belt only carries what it's given: 12/min in means 12/min out. One reversed piece blocks the whole line even while the belt moves.",
    },
    formula: "min(12, 240) = 12",
    hint: { vi: "Chạm ô băng có mũi tên chỉ về kho, bấm Xoay rồi nối 2 ô còn thiếu.", en: "Tap the reversed piece (arrow points back) and Rotate it; fill the 2 missing tiles." },
    star3: { vi: "Sửa bằng ≤ 2 ô băng mới", en: "Fix it with ≤ 2 new belt tiles" },
  },
  {
    id: "split",
    n: 2,
    name: { vi: "Hai bến, ba phần", en: "Two docks, three shares" },
    goal: { vi: "Bến A cần 8 kiện/phút, bến B cần 4. Có đúng 1 bộ chia.", en: "Dock A needs 8 crates/min, dock B needs 4. You have one splitter." },
    band: { vi: "Tiểu học – THCS", en: "Primary – lower secondary" },
    W: 14,
    H: 9,
    water: ["0,0", "13,0", "0,8", "13,8", "6,0", "7,0", "7,8"],
    pre: [
      { kind: SRC, x: 1, y: 4, dir: 0, p0: ITEM.CRATE, p1: per(12), locked: true },
      { kind: BELT, x: 2, y: 4, dir: 0 },
      { kind: BELT, x: 3, y: 4, dir: 0 },
      { kind: SINK, x: 12, y: 1, dir: 0, p0: 0, p1: 0, locked: true },
      { kind: SINK, x: 12, y: 7, dir: 0, p0: 0, p1: 1, locked: true },
    ],
    tools: ["belt", "split"],
    limits: { split: 1 },
    predict: {
      q: { vi: "Bộ chia đưa hàng lần lượt qua các ngả đã nối. Nguồn 12/phút, nối đủ 3 ngả. Mỗi ngả nhận mấy kiện/phút?", en: "A splitter takes turns across every connected way. 12/min in, all 3 ways connected: how many per way per minute?" },
      options: [
        { id: "3", label: "3" },
        { id: "4", label: "4" },
        { id: "6", label: "6" },
      ],
      answer: "4",
    },
    warm: 30 * TPS,
    win: 60 * TPS,
    explain: {
      vi: "Bộ chia luân phiên qua 3 ngả. 12 ÷ 3 = 4. Bến A nhận 2 ngả → 8, bến B nhận 1 ngả → 4. Nguồn đổi, tỉ lệ 2 : 1 vẫn giữ nguyên.",
      en: "Turns across 3 ways: 12 ÷ 3 = 4. Dock A gets 2 ways → 8, dock B 1 way → 4. The 2 : 1 ratio holds when the source changes.",
    },
    formula: "A = 12 · ⅔ = 8 ; B = 12 · ⅓ = 4",
    hint: { vi: "Nối cả 3 ngả ra của bộ chia (trái, trước, phải). Dẫn 2 ngả về bến A, 1 ngả về bến B.", en: "Use all 3 outputs (left, front, right): 2 ways to dock A, 1 way to dock B." },
    star3: { vi: "Nguồn giảm còn 9/phút. Dự đoán đúng, đo lại vẫn đạt 2 : 1", en: "Source drops to 9/min: predict, then re-measure — still 2 : 1" },
    variant: {
      label: { vi: "Nguồn còn 9/phút", en: "Source at 9/min" },
      cmds: [{ k: "param", x: 1, y: 4, p1: per(9) }],
      goal: { vi: "Nguồn còn 9 kiện/phút, bến A cần 6 kiện/phút, bến B cần 3. Giữ nguyên tuyến.", en: "The source is down to 9 crates/min: dock A needs 6 crates/min, dock B needs 3. Keep your layout." },
      explain: {
        vi: "Vẫn chia đều qua 3 ngả. 9 ÷ 3 = 3. Bến A nhận 2 ngả → 6, bến B nhận 1 ngả → 3. Nguồn đổi, tỉ lệ 2 : 1 vẫn giữ nguyên.",
        en: "Still turns across 3 ways: 9 ÷ 3 = 3. Dock A gets 2 ways → 6, dock B 1 way → 3. The source changed; the 2 : 1 ratio did not.",
      },
      formula: "A = 9 · ⅔ = 6 ; B = 9 · ⅓ = 3",
      predict: {
        q: { vi: "Nguồn còn 9 kiện/phút. Giữ nguyên tuyến, bến A nhận mấy kiện/phút?", en: "The source drops to 9 crates/min, same layout. How many reach dock A per minute?" },
        options: [
          { id: "5", label: "5" },
          { id: "6", label: "6" },
          { id: "8", label: "8" },
        ],
        answer: "6",
      },
    },
  },
  {
    id: "rhythm",
    n: 3,
    name: { vi: "Hai nhịp máy", en: "Two machine rhythms" },
    goal: { vi: "Bến cần 30 bộ lọc/phút. Thêm máy lắp để mọi máy chạy liên tục.", en: "The dock needs 30 filters/min. Add assemblers so no machine waits." },
    band: { vi: "THCS", en: "Lower secondary" },
    W: 16,
    H: 11,
    water: ["0,0", "15,0", "0,10", "15,10", "1,0", "14,10"],
    pre: [
      { kind: SRC, x: 1, y: 5, dir: 0, p0: ITEM.SAND, p1: per(30), locked: true },
      { kind: BELT, x: 2, y: 5, dir: 0, locked: true },
      { kind: KIND.SPLIT, x: 3, y: 5, dir: 0, locked: true },
      { kind: BELT, x: 3, y: 4, dir: 3, locked: true },
      { kind: BELT, x: 3, y: 3, dir: 0, locked: true },
      { kind: KIND.MACHINE, x: 4, y: 3, dir: 0, p0: RECIPE.PRESS, locked: true },
      { kind: BELT, x: 3, y: 6, dir: 1, locked: true },
      { kind: BELT, x: 3, y: 7, dir: 0, locked: true },
      { kind: KIND.MACHINE, x: 4, y: 7, dir: 0, p0: RECIPE.PRESS, locked: true },
      { kind: BELT, x: 5, y: 3, dir: 1, locked: true },
      { kind: BELT, x: 5, y: 4, dir: 1, locked: true },
      { kind: BELT, x: 5, y: 7, dir: 3, locked: true },
      { kind: BELT, x: 5, y: 6, dir: 3, locked: true },
      { kind: BELT, x: 5, y: 5, dir: 0, locked: true },
      { kind: BELT, x: 6, y: 5, dir: 0, locked: true },
      { kind: BELT, x: 7, y: 5, dir: 0, locked: true },
      { kind: SINK, x: 14, y: 5, dir: 0, p0: ITEM.FILTER, p1: 0, locked: true },
    ],
    tools: ["belt", "split", "assemble"],
    limits: { assemble: 4, split: 2 },
    predict: {
      q: { vi: "Lò ép làm 1 lõi / 4 s, máy lắp dùng 1 lõi / 6 s. 2 lò ép cần mấy máy lắp để mọi máy chạy liên tục?", en: "Press: 1 core / 4 s. Assembler uses 1 core / 6 s. How many assemblers keep 2 presses busy with no one waiting?" },
      options: [
        { id: "2", label: "2" },
        { id: "3", label: "3" },
        { id: "4", label: "4" },
      ],
      answer: "3",
    },
    quiz: {
      q: { vi: "Bài áp dụng. Chia 18 lõi và 24 vỏ thành nhiều nhóm GIỐNG HỆT nhất. Được mấy nhóm?", en: "Transfer: split 18 cores and 24 casings into as many IDENTICAL groups as possible. How many groups?" },
      options: [
        { id: "3", label: "3" },
        { id: "6", label: "6" },
        { id: "12", label: "12" },
      ],
      answer: "6",
    },
    warm: 40 * TPS,
    win: 60 * TPS,
    explain: {
      vi: "Chu kỳ chung 12 s = BCNN(4; 6). 2 lò ép làm 2 · 3 = 6 lõi, mỗi máy lắp dùng 2 lõi → cần 3 máy.",
      en: "Common cycle 12 s = LCM(4, 6): 2 presses make 2 · 3 = 6 cores, each assembler uses 2 → 3 assemblers.",
    },
    // chỉ hiện SAU khi đã trả lời câu chuyển giao (chơi thử C · B5: trước in sẵn đáp án ngay trên câu hỏi)
    quizExplain: { vi: "Số nhóm giống nhau tối đa = ƯCLN(18; 24) = 6 nhóm, mỗi nhóm 3 lõi + 4 vỏ.", en: "Most identical groups = GCD(18, 24) = 6 groups of 3 cores + 4 casings." },
    formula: { vi: "BCNN(4; 6) = 12 s → 6 lõi = 3 · 2", en: "LCM(4, 6) = 12 s → 6 cores = 3 · 2" },
    hint: { vi: "Dùng bộ chia 3 ngả cấp đều cho 3 máy lắp, rồi gộp các đầu ra về bến.", en: "A 3-way splitter feeds 3 assemblers evenly; merge their outputs to the dock." },
    star3: { vi: "Đúng 3 máy lắp, mọi máy bận ≥ 90%", en: "Exactly 3 assemblers and every machine ≥ 90% busy" },
  },
  {
    id: "sandbox",
    n: 0,
    name: { vi: "Xưởng tự do", en: "Free workshop" },
    goal: { vi: "Xây tự do. Bật Quan sát dòng để tìm nút thắt.", en: "Build freely. Turn on Flow view to spot bottlenecks." },
    band: { vi: "Mọi cấp", en: "All levels" },
    W: 24,
    H: 16,
    water: ["0,0", "1,0", "0,1", "23,0", "22,0", "23,15", "0,15", "1,15", "12,0", "12,15"],
    pre: [
      { kind: SRC, x: 1, y: 3, dir: 0, p0: ITEM.CRATE, p1: per(12), locked: true },
      { kind: SRC, x: 1, y: 11, dir: 0, p0: ITEM.SAND, p1: per(30), locked: true },
      { kind: SINK, x: 22, y: 3, dir: 0, p0: 0, p1: 0, locked: true },
      { kind: SINK, x: 22, y: 11, dir: 0, p0: 0, p1: 1, locked: true },
    ],
    tools: ["belt", "split", "press", "assemble", "chest"],
    warm: 20 * TPS,
    win: 60 * TPS,
    explain: { vi: "", en: "" },
    formula: "",
    hint: { vi: "", en: "" },
    star3: { vi: "", en: "" },
  },
];
export const LEVEL_BY_ID: Record<string, LevelSpec> = Object.fromEntries(LEVELS.map((l) => [l.id, l]));
/** các màn có chấm (không gồm xưởng tự do) */
export const CHALLENGES = LEVELS.filter((l) => l.n > 0);

// ───────────── đo ─────────────

export interface SinkReading {
  e: number;
  label: number;
  item: number;
  perMin: number;
  count: number;
}
export interface MachineReading {
  e: number;
  kind: number;
  recipe: number;
  /** tỉ lệ thời gian bận trong cửa sổ đo (0..1) */
  util: number;
}
export interface Measurement {
  tick: number;
  seconds: number;
  sinks: SinkReading[];
  machines: MachineReading[];
  /** số máy lắp / ép người chơi đặt */
  placed: Partial<Record<ToolKey, number>>;
}

/** đo theo cửa sổ: khởi động `warm` tick rồi đếm trong `win` tick — dùng được giữa lúc mô phỏng đang chạy */
export class Measurer {
  readonly start: number;
  readonly warm: number;
  readonly win: number;
  private base: Map<number, number[]> | null = null;
  private baseCrafts: Map<number, number> | null = null;
  constructor(sim: FactorySim, warm: number, win: number) {
    this.start = sim.tick;
    this.warm = warm;
    this.win = win;
  }
  /** 0..1 */
  progress(sim: FactorySim) {
    return Math.min(1, (sim.tick - this.start) / (this.warm + this.win));
  }
  /** gọi sau mỗi tick; trả kết quả khi xong cửa sổ */
  update(sim: FactorySim): Measurement | null {
    const t = sim.tick - this.start;
    if (!this.base && t >= this.warm) {
      this.base = new Map();
      this.baseCrafts = new Map();
      for (let e = 0; e < sim.maxId; e++) {
        if (sim.kind[e] === KIND.SINK) this.base.set(e, Array.from(sim.got.subarray(e * ITEM_COUNT, e * ITEM_COUNT + ITEM_COUNT)));
        if (sim.kind[e] === KIND.MACHINE) this.baseCrafts.set(e, sim.crafts[e] + workedFrac(sim, e));
      }
    }
    if (!this.base || t < this.warm + this.win) return null;
    const secs = this.win / TPS;
    const sinks: SinkReading[] = [];
    const machines: MachineReading[] = [];
    for (let e = 0; e < sim.maxId; e++) {
      if (sim.kind[e] === KIND.SINK) {
        const b = this.base.get(e) ?? new Array(ITEM_COUNT).fill(0);
        let best = 0;
        let item = sim.p0[e];
        let count = 0;
        for (let i = 1; i < ITEM_COUNT; i++) {
          const d = sim.got[e * ITEM_COUNT + i] - b[i];
          count += d;
          if (d > best) {
            best = d;
            if (!sim.p0[e]) item = i;
          }
        }
        sinks.push({ e, label: sim.p1[e], item, perMin: (count / secs) * 60, count });
      }
      if (sim.kind[e] === KIND.MACHINE) {
        const r = RECIPES[sim.p0[e]];
        const b = this.baseCrafts!.get(e) ?? 0;
        const done = sim.crafts[e] + workedFrac(sim, e) - b;
        machines.push({ e, kind: KIND.MACHINE, recipe: sim.p0[e], util: Math.max(0, Math.min(1, (done * r.ticks) / this.win)) });
      }
    }
    sinks.sort((a, b) => a.label - b.label);
    const placed: Partial<Record<ToolKey, number>> = {};
    for (const k of ["belt", "split", "press", "assemble", "chest"] as ToolKey[]) placed[k] = sim.countTool(k);
    return { tick: sim.tick, seconds: secs, sinks, machines, placed };
  }
}
/** phần mẻ đang làm dở (để tỉ lệ bận không lệch vì mẻ cắt ngang cửa sổ) */
function workedFrac(sim: FactorySim, e: number) {
  const r = RECIPES[sim.p0[e]];
  if (!r) return 0;
  // bộ luật 2: theo đơn vị công (đúng cả khi brownout / mất điện giữa mẻ)
  if (sim.ruleset === 2) return sim.workDone(e) / (r.ticks * POWER_Q) - sim.crafts[e];
  if (sim.finish[e] < 0) return 0;
  return 1 - (sim.finish[e] - sim.tick) / r.ticks;
}

/** chạy thẳng một lần đo (test / máy chủ chấm) */
export function measureNow(sim: FactorySim, warm: number, win: number): Measurement {
  const m = new Measurer(sim, warm, win);
  for (;;) {
    sim.step();
    const r = m.update(sim);
    if (r) return r;
  }
}

// ───────────── chấm ─────────────

export interface Verdict {
  pass: boolean;
  /** dòng kết quả ngắn (đã dịch) */
  lines: L2[];
  /** sao 3 đạt (ngoài dự đoán) */
  star3: boolean;
}

const fmt = (v: number) => (Math.round(v * 10) / 10).toString();
const near = (v: number, t: number, tol: number) => Math.abs(v - t) <= tol;

/** chấm một lần đo; `variant` = đang ở biến thể (C2: nguồn 9/phút) */
export function judge(spec: LevelSpec, m: Measurement, opts: { variant?: boolean; newBelts?: number } = {}): Verdict {
  const A = m.sinks.find((s) => s.label === 0);
  const B = m.sinks.find((s) => s.label === 1);
  switch (spec.id) {
    case "first": {
      const v = A?.perMin ?? 0;
      const pass = v >= 11;
      return {
        pass,
        lines: [{ vi: `Bến nhận ${fmt(v)} kiện/phút (cần 12)`, en: `Dock got ${fmt(v)} crates/min (need 12)` }],
        star3: pass && (opts.newBelts ?? 99) <= 2,
      };
    }
    case "split": {
      const a = A?.perMin ?? 0;
      const b = B?.perMin ?? 0;
      const ta = opts.variant ? 6 : 8;
      const tb = opts.variant ? 3 : 4;
      const pass = near(a, ta, 1) && near(b, tb, 1);
      return {
        pass,
        lines: [
          { vi: `Bến A: ${fmt(a)}/phút (cần ${ta})`, en: `Dock A: ${fmt(a)}/min (need ${ta})` },
          { vi: `Bến B: ${fmt(b)}/phút (cần ${tb})`, en: `Dock B: ${fmt(b)}/min (need ${tb})` },
        ],
        star3: pass && !!opts.variant,
      };
    }
    case "rhythm": {
      const v = A?.perMin ?? 0;
      const pass = v >= 28;
      const asm = m.machines.filter((x) => x.recipe === RECIPE.ASSEMBLE);
      const minUtil = m.machines.length ? Math.min(...m.machines.map((x) => x.util)) : 0;
      const idle = m.machines.filter((x) => x.util < 0.9).length;
      // cung – cầu lõi: lò ép làm ra bao nhiêu, máy lắp dùng bao nhiêu (phần dư dồn lên băng → nút thắt)
      const rate = (rid: number) => m.machines.filter((x) => x.recipe === rid).reduce((a, x) => a + x.util * recipePerMin(RECIPES[rid]), 0);
      const made = rate(RECIPE.PRESS);
      const used = rate(RECIPE.ASSEMBLE);
      return {
        pass,
        lines: [
          { vi: `Bến nhận ${fmt(v)} bộ lọc/phút (cần 30)`, en: `Dock got ${fmt(v)} filters/min (need 30)` },
          { vi: `Lõi: lò ép làm ${fmt(made)}/phút · máy lắp dùng ${fmt(used)}/phút`, en: `Cores: presses make ${fmt(made)}/min · assemblers use ${fmt(used)}/min` },
          { vi: `${asm.length} máy lắp · độ bận thấp nhất ${Math.round(minUtil * 100)}%`, en: `${asm.length} assemblers · least busy machine ${Math.round(minUtil * 100)}%` },
        ],
        star3: pass && asm.length === 3 && idle === 0,
      };
    }
    default:
      return { pass: true, lines: m.sinks.map((s) => ({ vi: `Bến ${"AB"[s.label] ?? s.label}: ${fmt(s.perMin)}/phút`, en: `Dock ${"AB"[s.label] ?? s.label}: ${fmt(s.perMin)}/min` })), star3: false };
  }
}

/** số sao: 1 = đạt, +1 = dự đoán đúng (trước lần đo đầu), +1 = tiêu chí sao 3 */
export function starsOf(pass: boolean, predictedRight: boolean, star3: boolean) {
  return pass ? 1 + (predictedRight ? 1 : 0) + (star3 ? 1 : 0) : 0;
}

/** công cụ → lệnh đặt (hướng, tham số). `filter` = món lọc của tay gắp lọc. Hầm / cầu: lệnh "pair" cần độ dài → `len` (mặc định 2). */
export function toolCmd(tool: ToolId, x: number, y: number, dir: Dir, o: { filter?: number; len?: number; pct?: number; sense?: number; thr?: number; op?: number; secs?: number; phase?: number } = {}): Command {
  switch (tool) {
    case "belt":
      return { k: "place", x, y, kind: KIND.BELT, dir };
    case "split":
      return { k: "place", x, y, kind: KIND.SPLIT, dir };
    case "press":
      return { k: "place", x, y, kind: KIND.MACHINE, dir, p0: RECIPE.PRESS };
    case "assemble":
      return { k: "place", x, y, kind: KIND.MACHINE, dir, p0: RECIPE.ASSEMBLE };
    case "chest":
      return { k: "place", x, y, kind: KIND.CHEST, dir };
    case "inserter":
      return { k: "place", x, y, kind: KIND.INSERTER, dir, p0: INS.NORMAL };
    case "filterInserter":
      return { k: "place", x, y, kind: KIND.INSERTER, dir, p0: INS.FILTER, p1: o.filter ?? ITEM.SAND };
    case "longInserter":
      return { k: "place", x, y, kind: KIND.INSERTER, dir, p0: INS.LONG };
    case "tunnel":
      return { k: "pair", x, y, kind: KIND.TUNNEL, dir, len: o.len ?? 2 };
    case "bridge":
      return { k: "pair", x, y, kind: KIND.BRIDGE, dir, len: o.len ?? 2 };
    case "pole":
      return { k: "place", x, y, kind: KIND.POLE, dir };
    case "wind":
      return { k: "place", x, y, kind: KIND.GEN, dir, p0: GEN_WIND };
    case "wheel":
      return { k: "place", x, y, kind: KIND.GEN, dir, p0: GEN_WHEEL };
    case "seal":
      return { k: "place", x, y, kind: KIND.MACHINE, dir, p0: RECIPE.SEAL };
    case "fastBelt":
      return { k: "place", x, y, kind: KIND.BELT, dir, p0: 1 };
    case "crack":
      return { k: "place", x, y, kind: KIND.MACHINE, dir, p0: RECIPE.CRACK };
    case "drill":
      // món / tốc độ thật do vỏ sandbox gán (luồng chính không biết ẩn số của mỏ)
      return { k: "place", x, y, kind: KIND.SOURCE, dir, p0: ITEM.SAND, p1: 60 };
    case "stab":
      return { k: "place", x, y, kind: KIND.POLE, dir, p0: 1 };
    case "silencer":
      return { k: "place", x, y, kind: KIND.POLE, dir, p0: 2 };
    case "pipe":
      return { k: "place", x, y, kind: KIND.PIPE, dir: 0 };
    case "pump":
      return { k: "place", x, y, kind: KIND.PUMP, dir };
    case "tank":
      return { k: "place", x, y, kind: KIND.TANK, dir: 0, p0: TANK_CAP };
    case "valve":
      return { k: "place", x, y, kind: KIND.VALVE, dir, p1: o.pct ?? 50 };
    case "sensor":
      return { k: "place", x, y, kind: KIND.SENSOR, dir, p0: o.sense ?? 0, p1: o.thr ?? 50 };
    case "gate":
      return { k: "place", x, y, kind: KIND.GATE, dir, p0: o.op ?? 0, p1: o.op === 5 ? (o.thr ?? 4) : 0 };
    case "kiln":
      return { k: "place", x, y, kind: KIND.MACHINE, dir, p0: RECIPE.KILN };
    case "dryAir":
      return { k: "place", x, y, kind: KIND.MACHINE, dir, p0: RECIPE.DRY_AIR };
    case "dryHot":
      return { k: "place", x, y, kind: KIND.MACHINE, dir, p0: RECIPE.DRY_HOT };
    case "burner":
      return { k: "place", x, y, kind: KIND.MACHINE, dir, p0: RECIPE.BURNER };
    case "recycle":
      return { k: "place", x, y, kind: KIND.MACHINE, dir, p0: RECIPE.RECYCLE };
    case "lane":
      return { k: "place", x, y, kind: KIND.LANE, dir };
    case "oneway":
      return { k: "place", x, y, kind: KIND.LANE, dir, p0: 1 };
    case "dockLoad":
      return { k: "place", x, y, kind: KIND.DOCK, dir, p1: o.secs ?? 0 };
    case "dockUnload":
      return { k: "place", x, y, kind: KIND.DOCK, dir, p0: 1 };
    case "signal":
      return { k: "place", x, y, kind: KIND.SIGNAL, dir };
    case "chain":
      return { k: "place", x, y, kind: KIND.SIGNAL, dir, p0: 1 };
    case "barge":
      return { k: "place", x, y, kind: KIND.BARGE, dir };
    case "launch":
      return { k: "place", x, y, kind: KIND.LAUNCH, dir, p1: o.phase ?? 0 };
    case "launchBig":
      return { k: "place", x, y, kind: KIND.LAUNCH, dir, p0: 1, p1: o.phase ?? 0 };
    case "catch":
      return { k: "place", x, y, kind: KIND.CATCH, dir };
  }
}
/** công cụ rải băng theo nét kéo (băng thường / băng nhanh) */
export const isBeltTool = (t: string) => t === "belt" || t === "fastBelt" || t === "pipe" || t === "lane" || t === "oneway";
/** công cụ đặt TRÊN NƯỚC (bộ luật 4: luồng, bến, đèn, sà lan) — lõi từ chối chúng trên đất ("dry"), mọi loại khác trên nước ("water") */
export const isWaterTool = (t: string) => t === "lane" || t === "oneway" || t === "dockLoad" || t === "dockUnload" || t === "barge" || t === "signal" || t === "chain";
/**
 * Lệnh đặt cho một nét kéo của công cụ rải (trừ ống — không hướng). Luồng / luồng một chiều là KIND.LANE (một chiều p0 = 1),
 * KHÔNG phải băng: chơi thử mù 1/12 — kéo / chạm–chạm / Ⓐ với Luồng gửi lệnh BĂNG, ô nước bị lọc bỏ trước khi gửi → màn 22–24
 * không đặt được luồng bằng thao tác thật, không một lời báo.
 */
export function strokeCmds(tool: string, path: readonly { x: number; y: number; dir: Dir }[]): Command[] {
  if (tool === "lane" || tool === "oneway") return path.map((p) => ({ k: "place" as const, x: p.x, y: p.y, kind: KIND.LANE, dir: p.dir, ...(tool === "oneway" ? { p0: 1 } : {}) }));
  const p0 = tool === "fastBelt" ? 1 : undefined;
  return path.map((p) => ({ k: "place" as const, x: p.x, y: p.y, kind: KIND.BELT, dir: p.dir, ...(p0 ? { p0 } : {}) }));
}
export const toolOfEnt = (kind: number, p0: number): ToolKey => toolKey(kind, p0);

/**
 * Đường kéo băng từ ô a tới ô b: đi theo trục dài trước rồi rẽ (chữ L), hướng mỗi ô theo bước kế tiếp;
 * ô cuối giữ hướng của bước cuối (hoặc `lastDir` khi a = b).
 */
export function beltPath(ax: number, ay: number, bx: number, by: number, lastDir: Dir): { x: number; y: number; dir: Dir }[] {
  const pts: { x: number; y: number }[] = [{ x: ax, y: ay }];
  const horizFirst = Math.abs(bx - ax) >= Math.abs(by - ay);
  let x = ax;
  let y = ay;
  const stepX = () => {
    while (x !== bx) {
      x += Math.sign(bx - x);
      pts.push({ x, y });
    }
  };
  const stepY = () => {
    while (y !== by) {
      y += Math.sign(by - y);
      pts.push({ x, y });
    }
  };
  if (horizFirst) {
    stepX();
    stepY();
  } else {
    stepY();
    stepX();
  }
  const out: { x: number; y: number; dir: Dir }[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    let d: Dir = lastDir;
    if (b) d = (b.x > a.x ? 0 : b.y > a.y ? 1 : b.x < a.x ? 2 : 3) as Dir;
    else if (i > 0) {
      const p = pts[i - 1];
      d = (a.x > p.x ? 0 : a.y > p.y ? 1 : a.x < p.x ? 2 : 3) as Dir;
    }
    out.push({ x: a.x, y: a.y, dir: d });
  }
  return out;
}
