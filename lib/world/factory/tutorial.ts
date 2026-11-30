/**
 * Hướng dẫn TRONG CẢNH của nhà máy (PLAN.md "Giai đoạn 2 — D1"): nhiệm vụ nhỏ, mỗi bước một câu ngắn + một mũi tên chỉ vào
 * cảnh (ô lưới / bóng ma bố cục mẫu) hoặc vào nút trên HUD; làm được thì tự qua bước, bỏ qua / xem lại được, lưu đã xem.
 *
 * Thuần (không React / DOM): giao diện (components/world/factory/ui/Coach.tsx) dựng `TutSnap` từ các kho trạng thái mỗi ~¼ s,
 * thư viện này chọn hướng dẫn nào chạy và bước nào đang dở. Test: tests/world/factoryTutorial.test.ts.
 */
import { KIND } from "./defs";
import type { ToolId } from "./levels";

export type L2 = { vi: string; en: string };
const L = (vi: string, en: string): L2 => ({ vi, en });

/** chỗ mũi tên chỉ: nút HUD (giá trị data-tut, hoặc "tool:<id>" = ô hotbar chứa công cụ đó) / ô lưới / bóng ma các ô cần đặt */
export type TutTarget = { ui: string } | { cell: [number, number] } | { ghost: [number, number][]; dir: number };

export interface TutSnap {
  level: string;
  mode: string;
  /** sao kỷ lục của màn đang chơi (0 = chưa qua) */
  stars: number;
  phase: "build" | "measure" | "result";
  tool: string;
  /** công cụ màn này có (hotbar) */
  tools: readonly string[];
  /** số công trình CỦA NGƯỜI CHƠI theo khoá công cụ (lõi `toolKey`: belt, split, inserter, tunnel, pole, gen, source = máy khoan…) */
  placed: Readonly<Record<string, number>>;
  /** ô (x, y): loại / hướng / khoá, null = trống */
  cell: (x: number, y: number) => { kind: number; dir: number; locked: boolean } | null;
  predict: string | null;
  predictOpen: boolean;
  /** màn có câu dự đoán */
  hasPredict: boolean;
  runs: number;
  /** loại công trình đang chọn (thẻ ngữ cảnh), −1 = không */
  selectedKind: number;
  overlay: boolean;
  power: boolean;
  /** số lần đã xoay hướng đặt (R / nút Xoay) từ lúc vào nhà máy */
  dirTurns: number;
  /** tab đang mở của tấm phủ (Terminal) */
  term: string | null;
  world: null | { scouted: number; ops: number; active: number; frames: number; hazards: boolean; alerts: number; b1tab: string };
  glass: null | { layer: number };
}

export interface TutStep {
  id: string;
  text: L2;
  target?: TutTarget;
  /** xong bước (so với ảnh chụp lúc bắt đầu hướng dẫn `base`) */
  done?: (s: TutSnap, base: TutSnap) => boolean;
  /** bước đọc: chỉ qua bằng nút "Tiếp" */
  ack?: boolean;
  /** bỏ bước này khi không áp dụng (vd. màn không có câu dự đoán) */
  skip?: (s: TutSnap) => boolean;
}

export interface Tutorial {
  id: string;
  title: L2;
  /** ưu tiên khi nhiều hướng dẫn cùng đủ điều kiện (nhỏ = trước) */
  prio: number;
  when: (s: TutSnap) => boolean;
  steps: TutStep[];
}

export const WORLD = "world";

/**
 * Công cụ cầm sẵn khi vào một màn (không phải Thế giới mở). Màn 1 lần đầu (hướng dẫn "basics" sẽ chạy) bắt đầu bằng Xem: bước 2
 * bảo "chạm băng rồi Xoay" — cầm sẵn Băng thì chạm vào băng lại thành bắt đầu nối băng, không có thẻ Xoay (chơi thử mù 1/12);
 * bước 3 mới bảo chọn Băng. Màn khác / đã có sao: cầm Băng nếu màn có.
 */
export function startTool(level: string, tools: readonly string[], stars: number): string {
  if (level === "first" && !(stars > 0)) return "view";
  return tools.includes("belt") ? "belt" : (tools[0] ?? "view");
}

const sum = (s: TutSnap, keys: readonly string[]) => keys.reduce((a, k) => a + (s.placed[k] ?? 0), 0);
const placedMore = (keys: readonly string[], n = 1) => (s: TutSnap, b: TutSnap) => sum(s, keys) >= sum(b, keys) + n;
const holding = (tools: readonly string[]) => (s: TutSnap) => tools.includes(s.tool);
const isBelt = (s: TutSnap, x: number, y: number, dir?: number) => {
  const c = s.cell(x, y);
  return !!c && c.kind === KIND.BELT && (dir === undefined || c.dir === dir);
};

/**
 * Giới thiệu công cụ mới: chọn ở thanh dưới → đặt một cái (→ một bước riêng nếu có). Màn có sẵn công cụ đó thì chạy lần đầu
 * thấy nó; Thế giới mở (có đủ công cụ một lúc) chỉ chạy khi người chơi CẦM công cụ đó lần đầu — không xả cả chục hướng dẫn.
 */
function toolTut(id: string, prio: number, title: L2, group: readonly ToolId[], keys: readonly string[], pick: L2, place: L2, ...extra: TutStep[]): Tutorial {
  return {
    id,
    title,
    prio,
    when: (s) => group.some((t) => s.tools.includes(t)) && (s.level !== WORLD || group.includes(s.tool as ToolId)),
    steps: [
      { id: "pick", text: pick, target: { ui: `tool:${group.join(",")}` }, done: holding(group) },
      { id: "place", text: place, done: placedMore(keys) },
      ...extra,
    ],
  };
}

export const TUTORIALS: readonly Tutorial[] = [
  {
    id: "basics",
    title: L("Kiện hàng đầu tiên", "The first crate"),
    prio: 0,
    when: (s) => s.level === "first" && s.mode === "main" && s.stars === 0,
    steps: [
      {
        id: "predict",
        text: L("Mỗi phút bến nhận mấy kiện? Chọn một dự đoán.", "Guess first: how many crates reach the dock per minute? Pick one."),
        target: { ui: "predict" },
        done: (s) => !!s.predict || !s.predictOpen,
        skip: (s) => !s.hasPredict,
      },
      {
        id: "reverse",
        text: L("Băng quay ngược. Chạm băng rồi bấm Xoay (R).", "This belt points backwards. Tap it, then Rotate (R)."),
        target: { cell: [4, 3] },
        done: (s) => isBelt(s, 4, 3, 0),
      },
      {
        id: "pick",
        text: L("Chọn Băng ở thanh dưới.", "Pick Belt on the bar below."),
        target: { ui: "tool:belt" },
        done: (s) => s.tool === "belt" || (isBelt(s, 6, 3) && isBelt(s, 7, 3)),
      },
      {
        id: "fill",
        text: L("Kéo qua hai ô sáng để nối tuyến.", "Drag across the two glowing tiles to close the gap."),
        target: { ghost: [[6, 3], [7, 3]], dir: 0 },
        done: (s) => isBelt(s, 6, 3) && isBelt(s, 7, 3),
      },
      {
        id: "grade",
        // nút ở màn 1 ghi "Đo" / "Measure" (màn lớp 2 mới ghi "Chấm") — chơi thử mù 1/12: chữ hướng dẫn phải khớp nhãn nút
        text: L("Đã nối tuyến. Bấm Đo để chạy thử một phút.", "The line is whole. Press Measure to run it for a minute."),
        target: { ui: "grade" },
        done: (s, b) => s.phase !== "build" || s.runs > b.runs,
      },
    ],
  },
  toolTut(
    "t-split",
    10,
    L("Bộ chia", "Splitter"),
    ["split"],
    ["split"],
    L("Chọn Bộ chia mới ở thanh dưới.", "New tool: Splitter. Pick it on the bar below."),
    L("Đặt lên ô băng: hàng lần lượt rẽ trái → trước → phải.", "Place it on a belt: items go left → front → right in turn."),
  ),
  toolTut(
    "t-machine",
    11,
    L("Máy chế biến", "Machines"),
    ["press", "assemble", "seal", "crack"],
    ["press", "assemble", "seal", "crack"],
    L("Chọn máy mới ở thanh dưới.", "New tool: a machine. Pick it on the bar below."),
    L("Đặt máy. Nối băng vào chấm xanh, nối băng ra từ mũi tên trắng.", "Place it, feed its input face (green dot) and lead belts away from the white arrow."),
    { id: "inspect", text: L("Chạm máy để xem máy cần gì, vì sao dừng.", "Tap the machine to see what it needs and why it idles."), done: (s) => s.selectedKind === KIND.MACHINE },
  ),
  toolTut(
    "t-chest",
    12,
    L("Kho đệm", "Buffer"),
    ["chest"],
    ["chest"],
    L("Chọn Kho đệm mới ở thanh dưới.", "New tool: Buffer. Pick it on the bar below."),
    L("Đặt kho giữa tuyến: dư thì cất, thiếu thì nhả hàng.", "Place it in the line: surplus piles up, shortfalls drain it."),
  ),
  toolTut(
    "t-ins",
    13,
    L("Tay gắp", "Inserter"),
    ["inserter", "longInserter"],
    ["inserter", "longInserter"],
    L("Chọn Tay gắp mới ở thanh dưới.", "New tool: Inserter. Pick it on the bar below."),
    L("Đặt Tay gắp: LẤY ở ô sau, THẢ vào ô trước.", "Place one: it PICKS from behind and DROPS ahead."),
    { id: "turn", text: L("Bấm Xoay (R) để đổi hướng lấy → thả.", "Press Rotate (R) to turn the pick → drop direction."), done: (s, b) => s.dirTurns > b.dirTurns },
  ),
  toolTut(
    "t-filter",
    14,
    L("Tay lọc", "Filter inserter"),
    ["filterInserter"],
    ["filterInserter"],
    L("Tay lọc mới — chạm lại ô Tay gắp rồi chọn Tay lọc.", "New tool: Filter — tap the Inserter slot again, choose Filter."),
    L("Chọn món rồi đặt Tay lọc: tay chỉ gắp món đó.", "Choose the item, then place it: only that item gets picked."),
  ),
  toolTut(
    "t-cross",
    15,
    L("Hầm và cầu", "Tunnels and bridges"),
    ["tunnel", "bridge"],
    ["tunnel", "bridge"],
    L("Hầm / Cầu mới — cho băng vượt nhau.", "New tool: Tunnel / Bridge — belts cross each other."),
    L("Chạm miệng vào nơi băng tới, rồi chạm miệng ra xanh cùng hàng.", "Tap the entry (where the belt arrives), then a green exit in line."),
  ),
  toolTut(
    "t-power",
    16,
    L("Điện", "Power"),
    ["wind", "wheel", "pole"],
    ["gen", "pole"],
    L("Máy cần điện. Chọn máy phát hoặc cột điện bên dưới.", "Machines need power. Pick a generator or a pole below."),
    L("Cột cách máy ≤ 2 ô. Nối về máy phát, cột cách ≤ 6 ô.", "Poles within 2 tiles of machines, ≤ 6 apart, back to a generator."),
    { id: "grid", text: L("Bấm V hai lần (nút mắt) để xem lưới điện.", "Press V twice (eye button) to see the grid."), target: { ui: "layer" }, done: (s) => s.power },
  ),
  toolTut(
    "t-fast",
    17,
    L("Băng nhanh", "Fast belt"),
    ["fastBelt"],
    ["fastBelt"],
    L("Băng nhanh mới — chạm lại ô Băng để chọn.", "New tool: Fast belt — tap the Belt slot again to choose it."),
    L("Băng nhanh chở gấp đôi, tốn thêm vật tư.", "Twice the speed, more materials."),
  ),
  toolTut(
    "t-fluid",
    18,
    L("Lưu chất", "Fluids"),
    ["pipe", "pump", "tank", "valve"],
    ["pipe", "pump", "tank", "valve"],
    L("Có ống, bơm, bể mới. Chọn nhóm Lưu chất.", "New tools: pipe, pump, tank. Pick the Fluids group."),
    L("Ống nối thành bể chung. Bơm đẩy từ ô sau sang ô trước.", "Connected pipes form one shared tank; a pump pushes from behind to ahead."),
  ),
  toolTut(
    "t-logic",
    19,
    L("Mạch logic", "Logic"),
    ["sensor", "gate"],
    ["sensor", "gate"],
    L("Có cảm biến, cổng logic mới. Chọn nhóm Mạch.", "New tools: sensors and logic gates. Pick the Logic group."),
    L("Cảm biến đọc ô sau, phát 0 / 1 ra ô trước.", "A sensor reads the tile behind and outputs 0 / 1 ahead."),
    { id: "cfg", text: L("Chạm cổng rồi bấm C để đổi phép (AND, OR…).", "Tap a gate, then press C to change its op (AND, OR…)."), done: (s) => s.selectedKind === KIND.GATE || s.selectedKind === KIND.SENSOR },
  ),
  toolTut(
    "t-heat",
    20,
    L("Lò và sấy", "Kilns and dryers"),
    ["kiln", "dryAir", "dryHot", "burner", "recycle"],
    ["kiln", "dryAir", "dryHot", "burner", "recycle"],
    L("Có lò nung, giàn phơi, buồng sấy mới. Chọn Lò & sấy.", "New tools: kiln, racks, dryers. Pick the Kiln & dry group."),
    L("Lò nguội phải làm nóng lại. Giữ lò chạy đều.", "A cold kiln must reheat — keep it busy."),
  ),
  // ── B4 · đường thuỷ ──
  toolTut(
    "t-water",
    21,
    L("Luồng và sà lan", "Lanes and barges"),
    ["lane", "oneway", "dockLoad", "dockUnload", "barge"],
    ["lane", "oneway", "dockLoad", "dockUnload", "barge"],
    L("Chọn nhóm Sà lan để dùng luồng, bến và sà lan mới.", "New: water lanes, docks, barges. Pick the Barges group."),
    L("Kéo luồng trên mặt nước. Xoay bến về phía kho hoặc bến nhận trên bờ.", "Drag lanes over water. A dock faces the store / receiver on shore."),
    {
      id: "barge",
      text: L("Đặt một sà lan cạnh luồng. Sà lan tự chạy qua lại giữa bến bốc và bến dỡ.", "Place a Barge next to the lane — it shuttles load ↔ unload on its own."),
      target: { ui: "tool:barge" },
      done: placedMore(["barge"]),
      skip: (s) => !s.tools.includes("barge"),
    },
    {
      id: "rule",
      text: L("Chạm bến bốc rồi bấm C. Chọn chờ đầy hoặc rời bến theo giờ.", "Tap a loading dock, press C: leave when full, or on a timer."),
      done: (s) => s.selectedKind === KIND.DOCK,
      skip: (s) => !s.tools.includes("dockLoad"),
    },
  ),
  toolTut(
    "t-signal",
    22,
    L("Đèn tín hiệu", "Signals"),
    ["signal", "chain"],
    ["signal", "chain"],
    L("Dùng đèn tín hiệu mới để chia luồng thành các khối.", "New: signals — they cut a lane into blocks."),
    L("Mỗi khối chỉ cho một sà lan vào. Đèn đỏ báo khối phía sau đèn đang bận.", "One barge per block. Red = the block past the light is busy."),
    {
      id: "chain",
      text: L("Đèn xích giữ cả đường tới bến. Sà lan chờ lâu hơn nhưng không bị kẹt.", "A chain signal books the whole route: longer waits, never a jam."),
      ack: true,
      skip: (s) => !s.tools.includes("chain"),
    },
  ),
  {
    id: "world",
    title: L("Thế giới mở", "Open world"),
    prio: 1,
    when: (s) => s.level === WORLD && !!s.world,
    steps: [
      { id: "map", text: L("Mở Bản đồ để xem cả quần đảo.", "Open the Map to see the whole archipelago."), target: { ui: "sb-map" }, done: (s) => s.term === "map" },
      { id: "scout", text: L("Chạm vùng có sương để khảo sát tìm mỏ.", "Tap a fogged region to survey it — find deposits."), done: (s, b) => !!s.world && !!b.world && (s.world.ops > b.world.ops || s.world.scouted > b.world.scouted) },
      { id: "drill", text: L("Đóng bản đồ, chọn Máy khoan rồi đặt lên mỏ.", "Close the map, pick the Drill and place it on a deposit."), target: { ui: "tool:drill" }, done: placedMore(["source"]) },
      { id: "board", text: L("Mở Hợp đồng: bến trả xu khi giao đơn.", "Open Contracts: docks pay for orders you take."), target: { ui: "sb-board" }, done: (s) => s.term === "board" },
      { id: "take", text: L("Nhận một đơn vừa sức.", "Take an order you can fill."), done: (s, b) => !!s.world && !!b.world && s.world.active > b.world.active },
      { id: "grow", text: L("Hết chỗ xây? Mở rộng bốn hướng trong Bản đồ.", "Out of room? The Map has buttons to grow the build frame."), ack: true },
    ],
  },
  {
    id: "b1",
    title: L("Thế giới phản ứng", "A living world"),
    prio: 2,
    when: (s) => s.level === WORLD && !!s.world && (s.world.alerts > 0 || s.term === "b1"),
    steps: [
      { id: "sit", text: L("Có cảnh báo. Mở Tình hình để xem sắp có gì và còn bao lâu.", "An alert. Open Situation to see what's coming and when."), target: { ui: "b1-sit" }, done: (s) => s.term === "b1" },
      {
        id: "guard",
        text: L("Đặt Tháp ổn định gần xưởng để chặn bầy Vân Rỗng.", "Defense: place a Stabilizer near your works to stop the swarm."),
        target: { ui: "tool:stab" },
        done: placedMore(["pole"]),
        skip: (s) => !s.world?.hazards || !s.tools.includes("stab"),
      },
      { id: "mkt", text: L("Tab Thị trường: giá theo cung cầu — canh bán lúc giá cao.", "Market tab: prices follow supply and demand — sell high."), done: (s) => s.world?.b1tab === "mkt" },
    ],
  },
  {
    id: "glass",
    title: L("Hộp kính", "Glass box"),
    prio: 3,
    when: (s) => !!s.glass,
    steps: [
      { id: "l0", text: L("Lớp 1 — Hộp đen: chỉ thấy đầu vào, đầu ra. Đoán thử bên trong.", "Layer 1 — Black box: only inputs and outputs. Guess what's inside."), ack: true },
      { id: "l1", text: L("Mở lớp 2 — Đồng hồ: theo dõi số đo theo thời gian.", "Open layer 2 — Gauges: measure each quantity over time."), target: { ui: "glass-1" }, done: (s) => (s.glass?.layer ?? 0) >= 1 },
      { id: "l2", text: L("Lớp 3 — Sơ đồ: xem các bộ phận nối nhau ra sao.", "Layer 3 — Diagram: how the parts connect."), target: { ui: "glass-2" }, done: (s) => (s.glass?.layer ?? 0) >= 2 },
      { id: "l3", text: L("Lớp 4 — Mô hình: đối chiếu công thức với số đo.", "Layer 4 — Model: the real formula. Check it against the gauges."), target: { ui: "glass-3" }, done: (s) => (s.glass?.layer ?? 0) >= 3 },
    ],
  },
];
export const TUT_BY_ID = new Map(TUTORIALS.map((t) => [t.id, t]));

/** công cụ → hướng dẫn giới thiệu nó (test: mọi công cụ của mọi màn đều có) */
export function tutorialOfTool(tool: string): Tutorial | undefined {
  if (tool === "belt") return TUT_BY_ID.get("basics");
  if (tool === "drill") return TUT_BY_ID.get("world");
  if (tool === "stab" || tool === "silencer") return TUT_BY_ID.get("b1");
  return TUTORIALS.find((t) => t.id.startsWith("t-") && t.steps[0].target && "ui" in t.steps[0].target && t.when({ ...EMPTY_SNAP, tools: [tool], tool }));
}

/** hướng dẫn nên chạy bây giờ: chưa xem, đủ điều kiện, ưu tiên nhỏ nhất */
export function pickTutorial(s: TutSnap, seen: ReadonlySet<string>, off = false): Tutorial | null {
  if (off) return null;
  let best: Tutorial | null = null;
  for (const t of TUTORIALS) if (!seen.has(t.id) && t.when(s) && (!best || t.prio < best.prio)) best = t;
  return best;
}

/** bước đang dở từ bước i: bỏ qua bước đã xong / không áp dụng (không bỏ bước đọc). ≥ steps.length = hết */
export function stepAt(t: Tutorial, i: number, s: TutSnap, base: TutSnap): number {
  let k = Math.max(0, i);
  while (k < t.steps.length) {
    const st = t.steps[k];
    if (st.skip?.(s)) k++;
    else if (!st.ack && st.done?.(s, base)) k++;
    else break;
  }
  return k;
}

/** lưu: đã xem (xong hoặc bỏ qua) + tắt hết */
export interface TutSave {
  seen: string[];
  off: boolean;
}
export const TUT_KEY = "world.factory.tut.v1";
export function parseTutSave(raw: string | null | undefined): TutSave {
  try {
    const v = JSON.parse(raw || "{}") as Partial<TutSave>;
    const seen = Array.isArray(v.seen) ? v.seen.filter((x): x is string => typeof x === "string" && TUT_BY_ID.has(x)) : [];
    return { seen: [...new Set(seen)], off: v.off === true };
  } catch {
    return { seen: [], off: false };
  }
}

export const EMPTY_SNAP: TutSnap = {
  level: "",
  mode: "main",
  stars: 0,
  phase: "build",
  tool: "view",
  tools: [],
  placed: {},
  cell: () => null,
  predict: null,
  predictOpen: false,
  hasPredict: false,
  runs: 0,
  selectedKind: -1,
  overlay: false,
  power: false,
  dirTurns: 0,
  term: null,
  world: null,
  glass: null,
};
