/**
 * Hướng dẫn TRONG CẢNH của nhà máy (PLAN.md "Giai đoạn 2 — D1"): nhiệm vụ nhỏ, mỗi bước một câu ngắn + một mũi tên chỉ vào
 * cảnh (ô lưới / bóng ma bố cục mẫu) hoặc vào nút trên HUD; làm được thì tự qua bước, bỏ qua / xem lại được, lưu đã xem.
 *
 * Thuần (không React / DOM): giao diện (components/world/factory/ui/Coach.tsx) dựng `TutSnap` từ các kho trạng thái mỗi ~¼ s,
 * thư viện này chọn hướng dẫn nào chạy và bước nào đang dở. Test: tests/world/factoryTutorial.test.ts.
 */
import { KIND } from "./defs";
import type { ToolId } from "./levels";
import { bargeSpots } from "./placeHint";
import { toolKey, type Command } from "./sim";
import { TOOL_NAMES, byPointer, type ToolName } from "./toolNames";

export type L2 = { vi: string; en: string };
const L = (vi: string, en: string): L2 => ({ vi, en });
/** tên công cụ — CÙNG nguồn với hotbar / thẻ (toolNames.ts; chơi thử mù 1/12: "Bộ chia" ≠ "Chia") */
const N = (t: ToolName) => TOOL_NAMES[t];

/**
 * chỗ mũi tên chỉ: nút HUD (giá trị data-tut, hoặc "tool:<id>" = ô hotbar chứa công cụ đó) / ô lưới / bóng ma các ô cần đặt /
 * `spots` = nhiều ô trong cảnh cùng sáng (chỗ đặt được: ô nước sát luồng cho sà lan, máy cần chạm…) — hướng dẫn chỉ VÀO vật trong
 * cảnh thay vì chỉ có chữ (chơi thử mù 1/12, F7 / F8)
 */
export type TutTarget = { ui: string } | { cell: [number, number] } | { ghost: [number, number][]; dir: number } | { spots: [number, number][] };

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
  /** ô (x, y): loại / hướng / khoá (+ tham số p0 nếu biết: bến bốc 0 / dỡ 1…), null = trống */
  cell: (x: number, y: number) => { kind: number; dir: number; locked: boolean; p0?: number } | null;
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
  /** cỡ lưới + ô nước (để tìm chỗ trong cảnh — tuỳ chọn: snapshot cũ / test không có thì bỏ qua đích động) */
  W?: number;
  H?: number;
  water?: (x: number, y: number) => boolean;
  /**
   * khoá công cụ (lõi `toolKey`) mà lời giải tham chiếu của màn THẬT SỰ dùng (`focusOf`) — undefined = không biết (màn lớp 1, Thế giới
   * mở, test cũ): coi như màn dùng mọi công cụ có trên hotbar. Chơi thử mù đợt 4: màn 23 (sà lan) có ô Bộ chia trên hotbar nhưng không
   * lời giải nào cần, vậy mà thẻ "Chọn Bộ chia mới ở thanh dưới" chiếm khe trái suốt lúc người chơi đang dựng luồng.
   */
  focus?: readonly string[];
  /**
   * mã công cụ RA MẮT ở màn này (`debutOf`) — bài của chúng chạy TRƯỚC bài công cụ cũ (chơi thử mù đợt 5, màn 25: thẻ "Chọn Bộ chia mới"
   * chiếm khe suốt màn ra mắt cửa phóng, bài Cửa phóng tới màn 26 mới hiện)
   */
  debut?: readonly string[];
}

export interface TutStep {
  id: string;
  text: L2;
  /** chữ cho màn cảm ứng (không có phím R / V / C — gọi tên nút thay vì phím) */
  touch?: L2;
  target?: TutTarget;
  /** đích tính theo cảnh lúc này (ô nước sát luồng, máy đã đặt…) — ưu tiên hơn `target` khi trả về khác null */
  targetOf?: (s: TutSnap) => TutTarget | null;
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
  /** công cụ mà hướng dẫn giới thiệu (sau "Bỏ qua" trong màn: chỉ chạy lại khi người chơi tự cầm công cụ đó) */
  group?: readonly string[];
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

/** màn có dùng một trong các khoá công cụ này không (không biết `focus` → có) */
const usesAny = (s: TutSnap, keys: readonly string[]) => !s.focus || keys.some((k) => s.focus!.includes(k));

const sum = (s: TutSnap, keys: readonly string[]) => keys.reduce((a, k) => a + (s.placed[k] ?? 0), 0);
const placedMore = (keys: readonly string[], n = 1) => (s: TutSnap, b: TutSnap) => sum(s, keys) >= sum(b, keys) + n;
const holding = (tools: readonly string[]) => (s: TutSnap) => tools.includes(s.tool);
const isBelt = (s: TutSnap, x: number, y: number, dir?: number) => {
  const c = s.cell(x, y);
  return !!c && c.kind === KIND.BELT && (dir === undefined || c.dir === dir);
};

/** các ô (x, y) thoả `ok` — đích "spots" (giới hạn số ô để dấu trong cảnh không rối) */
function cellsWhere(s: TutSnap, ok: (c: { kind: number; dir: number; locked: boolean; p0?: number }) => boolean, max = 24): [number, number][] {
  const out: [number, number][] = [];
  if (!s.W || !s.H) return out;
  for (let y = 0; y < s.H && out.length < max; y++)
    for (let x = 0; x < s.W && out.length < max; x++) {
      const c = s.cell(x, y);
      if (c && ok(c)) out.push([x, y]);
    }
  return out;
}
const spotsOr = (cells: [number, number][]): TutTarget | null => (cells.length ? { spots: cells } : null);

/** ô đất TRỐNG sát nước trong lưới — cửa lấy nước: bơm đặt ở đây, lưng quay ra nước (màn lưu chất) */
export function intakeTargets(s: TutSnap, max = 16): [number, number][] {
  const out: [number, number][] = [];
  const wet = s.water;
  if (!s.W || !s.H || !wet) return out;
  const W = s.W;
  const H = s.H;
  const isWet = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && wet(x, y);
  for (let y = 0; y < H && out.length < max; y++)
    for (let x = 0; x < W && out.length < max; x++) {
      if (wet(x, y) || s.cell(x, y)) continue;
      if (isWet(x + 1, y) || isWet(x - 1, y) || isWet(x, y + 1) || isWet(x, y - 1)) out.push([x, y]);
    }
  return out;
}

/** ô nước TRỐNG sát luồng / bến / đèn — chỗ đặt sà lan chạy được (placeHint.bargeSpots) */
export function bargeTargets(s: TutSnap, max = 40): [number, number][] {
  const { W, H, water } = s;
  if (!W || !H || !water) return [];
  const kindAt = (c: number) => s.cell(c % W, Math.floor(c / W))?.kind ?? -1;
  return bargeSpots(W, H, (c) => water(c % W, Math.floor(c / W)), kindAt)
    .slice(0, max)
    .map((c) => [c % W, Math.floor(c / W)] as [number, number]);
}

/**
 * Giới thiệu công cụ mới: chọn ở thanh dưới → đặt một cái (→ một bước riêng nếu có). Màn có sẵn công cụ đó thì chạy lần đầu
 * thấy nó; Thế giới mở (có đủ công cụ một lúc) chỉ chạy khi người chơi CẦM công cụ đó lần đầu — không xả cả chục hướng dẫn.
 */
/** khoá lõi (`toolKey`) của từng bài công cụ — focusOf đếm lời giải theo bài */
const TUT_KEYS = new Map<string, readonly string[]>();
function toolTut(id: string, prio: number, title: L2, group: readonly ToolId[], keys: readonly string[], pick: L2, place: L2, ...extra: TutStep[]): Tutorial {
  TUT_KEYS.set(id, keys);
  return {
    id,
    title,
    prio,
    group,
    // Thế giới mở / màn không dùng công cụ này (không lời giải tham chiếu nào đặt nó): chỉ chạy khi người chơi TỰ CẦM công cụ đó
    when: (s) => group.some((t) => s.tools.includes(t)) && ((s.level !== WORLD && (usesAny(s, keys) || usesAny(s, group))) || group.includes(s.tool as ToolId)),
    steps: [
      { id: "pick", text: pick, target: { ui: `tool:${group.join(",")}` }, done: holding(group) },
      { id: "place", text: place, done: placedMore(keys) },
      ...extra,
    ],
  };
}
/** bước "đặt" của bài công cụ chỉ vào chỗ đặt được trong cảnh (vd. bộ chia → các ô băng của người chơi) */
function withPlaceTarget(t: Tutorial, targetOf: (s: TutSnap) => TutTarget | null): Tutorial {
  return { ...t, steps: t.steps.map((st) => (st.id === "place" ? { ...st, targetOf } : st)) };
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
        touch: L("Băng quay ngược. Chạm băng rồi bấm Xoay ↻ trên thẻ của nó.", "This belt points backwards. Tap it, then Rotate ↻ on its card."),
        target: { cell: [4, 3] },
        done: (s) => isBelt(s, 4, 3, 0),
      },
      {
        id: "pick",
        text: L(`Chọn ${N("belt").vi} ở thanh dưới.`, `Pick ${N("belt").en} on the bar below.`),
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
  withPlaceTarget(toolTut(
    "t-split",
    10,
    L("Bộ chia", "Splitter"),
    ["split"],
    ["split"],
    L(`Chọn ${N("split").vi} mới ở thanh dưới.`, `New tool: ${N("split").en}. Pick it on the bar below.`),
    L("Đặt lên ô băng: hàng lần lượt rẽ trái → trước → phải.", "Place it on a belt: items go left → front → right in turn."),
  ), (s) => spotsOr(cellsWhere(s, (c) => c.kind === KIND.BELT && !c.locked, 16))),
  toolTut(
    "t-machine",
    11,
    L("Máy chế biến", "Machines"),
    ["press", "assemble", "seal", "crack"],
    ["press", "assemble", "seal", "crack"],
    L("Chọn máy mới ở thanh dưới.", "New tool: a machine. Pick it on the bar below."),
    L("Đặt máy. Nối băng vào chấm xanh, nối băng ra từ mũi tên trắng.", "Place it, feed its input face (green dot) and lead belts away from the white arrow."),
    {
      id: "inspect",
      text: L("Chạm máy để xem máy cần gì, vì sao dừng.", "Tap the machine to see what it needs and why it idles."),
      targetOf: (s) => spotsOr(cellsWhere(s, (c) => c.kind === KIND.MACHINE, 6)),
      done: (s) => s.selectedKind === KIND.MACHINE,
    },
  ),
  toolTut(
    "t-chest",
    12,
    L("Kho đệm", "Buffer"),
    ["chest"],
    ["chest"],
    L(`Chọn ${N("chest").vi} mới ở thanh dưới.`, `New tool: ${N("chest").en}. Pick it on the bar below.`),
    L("Đặt kho giữa tuyến: dư thì cất, thiếu thì nhả hàng.", "Place it in the line: surplus piles up, shortfalls drain it."),
  ),
  toolTut(
    "t-ins",
    13,
    L("Tay gắp", "Inserter"),
    ["inserter", "longInserter"],
    ["inserter", "longInserter"],
    L(`Chọn ${N("inserter").vi} mới ở thanh dưới.`, `New tool: ${N("inserter").en}. Pick it on the bar below.`),
    L(`Đặt ${N("inserter").vi}: LẤY ở ô sau, THẢ vào ô trước.`, "Place one: it PICKS from behind and DROPS ahead."),
    {
      id: "turn",
      text: L("Bấm Xoay (R) để đổi hướng lấy → thả.", "Press Rotate (R) to turn the pick → drop direction."),
      touch: L("Bấm nút Xoay ↻ để đổi hướng lấy → thả.", "Tap Rotate ↻ to turn the pick → drop direction."),
      // đặt đúng hướng ngay từ đầu thì không cần xoay: đặt thêm tay nữa cũng tính là xong (chơi thử mù đợt 3: bước này treo suốt màn 4
      // rồi theo sang màn 5, che bài "Tay lọc")
      done: (s, b) => s.dirTurns > b.dirTurns || placedMore(["inserter", "longInserter"], 2)(s, b),
    },
  ),
  toolTut(
    "t-filter",
    14,
    L("Tay lọc", "Filter inserter"),
    ["filterInserter"],
    ["filterInserter"],
    L(`${N("filterInserter").vi} mới — chạm lại ô ${N("inserter").vi} rồi chọn ${N("filterInserter").vi}.`, `New tool: ${N("filterInserter").en} — tap the ${N("inserter").en} slot again, choose ${N("filterInserter").en}.`),
    L(`Chọn món rồi đặt ${N("filterInserter").vi}: tay chỉ gắp món đó.`, "Choose the item, then place it: only that item gets picked."),
  ),
  toolTut(
    "t-cross",
    15,
    L("Hầm và cầu", "Tunnels and bridges"),
    ["tunnel", "bridge"],
    ["tunnel", "bridge"],
    // màn 8 dùng hầm / cầu để vượt VAI ĐÁ / vịnh, không phải để hai băng vượt nhau (chơi thử mù đợt 3) — nói cả hai công dụng
    L(`${N("tunnel").vi} / ${N("bridge").vi} mới — đưa băng qua đá, qua nước hay qua băng khác.`, `New tool: ${N("tunnel").en} / ${N("bridge").en} — carry a belt through rock, over water or across another belt.`),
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
    {
      id: "grid",
      text: L("Bấm V hai lần (nút mắt) để xem lưới điện.", "Press V twice (eye button) to see the grid."),
      touch: L("Bấm nút mắt hai lần để xem lưới điện.", "Tap the eye button twice to see the grid."),
      target: { ui: "layer" },
      done: (s) => s.power,
    },
  ),
  toolTut(
    "t-fast",
    17,
    L("Băng nhanh", "Fast belt"),
    ["fastBelt"],
    ["fastBelt"],
    L(`${N("fastBelt").vi} mới — chạm lại ô ${N("belt").vi} để chọn.`, `New tool: ${N("fastBelt").en} — tap the ${N("belt").en} slot again to choose it.`),
    L("Băng nhanh chở gấp đôi, tốn thêm vật tư.", "Twice the speed, more materials."),
  ),
  // bước "đặt" chỉ vào CỬA LẤY NƯỚC trong cảnh (ô đất sát nước) — chơi thử mù đợt 3, màn 13: đề nói "lạch sâu góc Tây Bắc / cầu tàu
  // giữa / bãi cạn" nhưng cảnh không đánh dấu chỗ nào hút được nước, người chơi không biết đặt bơm ở đâu
  withPlaceTarget(toolTut(
    "t-fluid",
    18,
    L("Lưu chất", "Fluids"),
    ["pipe", "pump", "tank", "valve"],
    ["pipe", "pump", "tank", "valve"],
    L(`Có ống, bơm, bể mới. Chọn ô ${N("pipe").vi}, chạm lại ô đó để đổi loại.`, `New tools: pipe, pump, tank. Pick the ${N("pipe").en} slot; tap it again for the others.`),
    L("Bơm đặt ở ô sáng sát nước, lưng quay ra nước. Ống nối thành bể chung.", "Put a pump on a lit tile by the water, its back to the water. Connected pipes form one shared tank."),
  ), (s) => spotsOr(intakeTargets(s))),
  toolTut(
    "t-logic",
    19,
    L("Mạch logic", "Logic"),
    ["sensor", "gate"],
    ["sensor", "gate"],
    L(`Có cảm biến, cổng logic mới. Chọn ô ${N("sensor").vi}, chạm lại để đổi sang ${N("gate").vi}.`, `New tools: sensors and logic gates. Pick the ${N("sensor").en} slot; tap it again for the ${N("gate").en}.`),
    L("Cảm biến đọc ô sau, phát 0 / 1 ra ô trước.", "A sensor reads the tile behind and outputs 0 / 1 ahead."),
    {
      id: "cfg",
      text: L("Chạm cổng rồi bấm C để đổi phép (AND, OR…).", "Tap a gate, then press C to change its op (AND, OR…)."),
      touch: L("Chạm một cổng, đổi phép (AND, OR…) trên thẻ của nó.", "Tap a gate and change its op (AND, OR…) on its card."),
      targetOf: (s) => spotsOr(cellsWhere(s, (c) => c.kind === KIND.GATE || c.kind === KIND.SENSOR, 8)),
      done: (s) => s.selectedKind === KIND.GATE || s.selectedKind === KIND.SENSOR,
    },
  ),
  toolTut(
    "t-heat",
    20,
    L("Lò và sấy", "Kilns and dryers"),
    ["kiln", "dryAir", "dryHot", "burner", "recycle"],
    ["kiln", "dryAir", "dryHot", "burner", "recycle"],
    L(`Có lò nung, giàn phơi, buồng sấy mới. Chọn ô ${N("dryAir").vi}, chạm lại để đổi loại.`, `New tools: kiln, racks, dryers. Pick the ${N("dryAir").en} slot; tap it again for the others.`),
    L("Lò nguội phải làm nóng lại. Giữ lò chạy đều.", "A cold kiln must reheat — keep it busy."),
  ),
  // ── B4 · đường thuỷ ──
  toolTut(
    "t-water",
    21,
    L("Luồng và sà lan", "Lanes and barges"),
    ["lane", "oneway", "dockLoad", "dockUnload", "barge"],
    ["lane", "oneway", "dockLoad", "dockUnload", "barge"],
    L(`Chọn ${N("lane").vi} ở thanh dưới. Chạm lại ô đó để chọn bến, sà lan.`, `Pick ${N("lane").en} on the bar below; tap the slot again for docks and barges.`),
    L("Kéo luồng trên mặt nước. Xoay bến về phía kho hoặc bến nhận trên bờ.", "Drag lanes over water. A dock faces the store / receiver on shore."),
    {
      id: "barge",
      text: L(`Chọn ${N("barge").vi}, chạm một ô nước TRỐNG sát luồng (ô viền xanh). Sà lan tự chạy bốc ↔ dỡ.`, `Pick ${N("barge").en} and tap an EMPTY water tile next to the lane (outlined). It shuttles load ↔ unload by itself.`),
      target: { ui: "tool:barge" },
      // đang cầm sà lan → chỉ thẳng các ô đặt được trong cảnh (F8: đặt lên luồng chỉ báo "Ô đã có công trình")
      targetOf: (s) => (s.tool === "barge" ? spotsOr(bargeTargets(s)) : null),
      done: placedMore(["barge"]),
      skip: (s) => !s.tools.includes("barge"),
    },
    {
      id: "rule",
      text: L("Chạm bến bốc rồi bấm C. Chọn chờ đầy hoặc rời bến theo giờ.", "Tap a loading dock, press C: leave when full, or on a timer."),
      touch: L("Chạm bến bốc, chọn chờ đầy hay rời bến theo giờ trên thẻ của nó.", "Tap a loading dock and pick on its card: leave when full, or on a timer."),
      // chỉ BẾN BỐC (p0 = 0) — chơi thử mù đợt 5, màn 22: mũi tên "Chạm bến bốc" chỉ vào bến DỠ cạnh chợ (bến dỡ là ô DOCK đầu tiên
      // theo thứ tự quét), bến bốc thật nằm dưới thẻ hướng dẫn
      targetOf: (s) => spotsOr(cellsWhere(s, (c) => c.kind === KIND.DOCK && (c.p0 ?? 0) === 0, 6)),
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
    L(`${N("signal").vi} mới: chia luồng thành các khối. Chọn nó ở thanh dưới.`, `New: ${N("signal").en}s — they cut a lane into blocks. Pick one on the bar below.`),
    L("Mỗi khối chỉ cho một sà lan vào. Đèn đỏ báo khối phía sau đèn đang bận.", "One barge per block. Red = the block past the light is busy."),
    {
      id: "chain",
      text: L("Đèn xích giữ cả đường tới bến. Sà lan chờ lâu hơn nhưng không bị kẹt.", "A chain signal books the whole route: longer waits, never a jam."),
      ack: true,
      skip: (s) => !s.tools.includes("chain"),
    },
  ),
  // ── B5 · Trạm Kinh Tuyến ──
  toolTut(
    "t-launch",
    23,
    L("Cửa phóng và bệ đón", "Launchers and catch pads"),
    ["launch", "launchBig", "catch"],
    ["launch", "launchBig", "catch"],
    L(`Chọn cửa phóng, đặt ở mép vực, mũi tên chỉ sang bờ kia. Chạm lại ô đó để có ${N("catch").vi}.`, `Pick ${N("launch").en} on the bar below; place it at the cliff edge facing across. Tap the slot again for the ${N("catch").en}.`),
    L("Đặt bệ đón cùng hàng, trong tầm bay. Cửa chỉ phóng khi cửa sổ mở, mỗi lần một khoang.", "Put a catch pad in line and in range. A gate fires only when its window opens, one capsule each time."),
    {
      id: "phase",
      text: L("Chạm cửa phóng rồi bấm C để dời pha 1 s.", "Tap a launcher, press C to shift its phase by 1 s."),
      touch: L("Chạm cửa phóng, chỉnh pha −1 s / +1 s trên thẻ của nó.", "Tap a launcher and nudge its phase −1 s / +1 s on its card."),
      targetOf: (s) => spotsOr(cellsWhere(s, (c) => c.kind === KIND.LAUNCH, 6)),
      done: (s) => s.selectedKind === KIND.LAUNCH,
      skip: (s) => !s.tools.includes("launch") && !s.tools.includes("launchBig"),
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
      { id: "drill", text: L(`Đóng bản đồ, chọn ${N("drill").vi} rồi đặt lên mỏ.`, `Close the map, pick the ${N("drill").en} and place it on a deposit.`), target: { ui: "tool:drill" }, done: placedMore(["source"]) },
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
        text: L(`Đặt ${N("stab").vi} gần xưởng để chặn bầy Vân Rỗng.`, `Defense: place a ${N("stab").en} near your works to stop the swarm.`),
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

/** công cụ màn `id` RA MẮT: có trên hotbar màn này mà chưa có ở màn nào đứng trước trong thứ tự mở màn */
export function debutOf(order: readonly { id: string; tools: readonly string[] }[], id: string): string[] {
  const seen = new Set<string>();
  for (const l of order) {
    if (l.id === id) return l.tools.filter((t) => !seen.has(t));
    for (const t of l.tools) seen.add(t);
  }
  return [];
}

/** mã công cụ + khoá lõi của một bài giới thiệu công cụ (rỗng với bài không phải công cụ) */
function tutKeys(t: Tutorial): readonly string[] {
  return t.group ? [...t.group, ...(TUT_KEYS.get(t.id) ?? [])] : [];
}

/**
 * Công cụ màn THẬT SỰ dùng (lọc bài "công cụ mới" — chơi thử mù đợt 4: màn 23 có ô Bộ chia nhưng thẻ "Chọn Bộ chia mới" chiếm khe trái
 * suốt lúc người chơi dựng luồng). Một bài công cụ tính là "màn dùng" khi:
 *  - ít nhất một nửa số lời giải tham chiếu đặt công cụ của bài (đếm theo BÀI: hầm hoặc cầu đều là bài "Hầm và cầu"); hoặc
 *  - màn RA MẮT công cụ đó (`debut`: công cụ chưa có ở màn nào trước — đèn ở màn 23 chỉ một lời giải dùng nhưng là ý chính của màn); hoặc
 *  - công cụ thêm của biến thể / bài Sâu (`extra`).
 * Còn lại (bộ chia ở màn 23: một trong ba lời giải) chỉ mở khi người chơi tự cầm. Không có lời giải nào → undefined (không lọc).
 */
export function focusOf(refs: readonly { layout: readonly Command[] }[] | undefined, extra: readonly string[] = [], debut: readonly string[] = []): string[] | undefined {
  if (!refs?.length) return undefined;
  const tuts = TUTORIALS.filter((t) => t.group);
  const cnt = new Map<string, number>();
  for (const r of refs) {
    const keys = new Set<string>();
    const walk = (cs: readonly Command[]) => {
      for (const c of cs) {
        if (c.k === "place" || c.k === "pair") {
          if (!c.locked) keys.add(toolKey(c.kind, c.k === "place" ? (c.p0 ?? 0) : 0));
        } else if (c.k === "batch") walk(c.cmds);
      }
    };
    walk(r.layout);
    for (const t of tuts) if (tutKeys(t).some((k) => keys.has(k))) cnt.set(t.id, (cnt.get(t.id) ?? 0) + 1);
  }
  const out = new Set<string>([...extra, ...debut]);
  for (const t of tuts) if ((cnt.get(t.id) ?? 0) * 2 >= refs.length) for (const k of tutKeys(t)) out.add(k);
  return [...out];
}

/** công cụ → hướng dẫn giới thiệu nó (test: mọi công cụ của mọi màn đều có) */
export function tutorialOfTool(tool: string): Tutorial | undefined {
  if (tool === "belt") return TUT_BY_ID.get("basics");
  if (tool === "drill") return TUT_BY_ID.get("world");
  if (tool === "stab" || tool === "silencer") return TUT_BY_ID.get("b1");
  return TUTORIALS.find((t) => t.id.startsWith("t-") && t.steps[0].target && "ui" in t.steps[0].target && t.when({ ...EMPTY_SNAP, tools: [tool], tool }));
}

/**
 * NHỊP NGHỈ giữa các hướng dẫn (chơi thử mù 1/12, F7: bấm "Bỏ qua" xong hướng dẫn khác hiện NGAY):
 *  - xong một bài → nghỉ TUT_REST_DONE_MS rồi mới mở bài kế;
 *  - "Bỏ qua" → nghỉ TUT_REST_SKIP_MS, và trong màn đó các bài giới thiệu công cụ chỉ mở khi người chơi TỰ CẦM công cụ ấy ("calm");
 *  - giữa hai bước của một bài: thẻ báo ✓ trong TUT_STEP_GAP_MS rồi mới sang chữ bước kế.
 */
export const TUT_STEP_GAP_MS = 900;
export const TUT_REST_DONE_MS = 5000;
export const TUT_REST_SKIP_MS = 25000;
export interface TutPace {
  /** mốc thời gian (ms, đồng hồ của người gọi) trước đó không mở bài mới */
  until: number;
  /** màn đang "nghỉ" sau Bỏ qua (null = không) */
  calm: string | null;
}
export const NO_PACE: TutPace = { until: 0, calm: null };
export function tutRest(kind: "done" | "skip", now: number, level: string, prev: TutPace = NO_PACE): TutPace {
  return {
    until: now + (kind === "skip" ? TUT_REST_SKIP_MS : TUT_REST_DONE_MS),
    calm: kind === "skip" ? level : prev.calm === level ? level : null,
  };
}

/** hướng dẫn nên chạy bây giờ: chưa xem, đủ điều kiện, ưu tiên nhỏ nhất — tôn trọng nhịp nghỉ `pace` (nếu có `now`) */
export function pickTutorial(s: TutSnap, seen: ReadonlySet<string>, off = false, pace: TutPace = NO_PACE, now?: number): Tutorial | null {
  // bài của công cụ RA MẮT ở màn này đứng trước (−1000), rồi mới theo ưu tiên
  const rank = (t: Tutorial) => t.prio - (s.debut && t.group?.some((g) => s.debut!.includes(g)) ? 1000 : 0);
  if (off) return null;
  if (now !== undefined && now < pace.until) return null;
  const calm = pace.calm !== null && pace.calm === s.level;
  let best: Tutorial | null = null;
  for (const t of TUTORIALS) {
    if (seen.has(t.id) || !t.when(s)) continue;
    // đang nghỉ sau Bỏ qua: chỉ bài của công cụ người chơi đang cầm
    if (calm && !t.group?.includes(s.tool)) continue;
    if (!best || rank(t) < rank(best)) best = t;
  }
  return best;
}

/** đích của bước lúc này: đích động (theo cảnh) nếu có, không thì đích cố định */
export function stepTarget(step: TutStep, s: TutSnap): TutTarget | null {
  return step.targetOf?.(s) ?? step.target ?? null;
}

/**
 * chữ của bước: màn cảm ứng dùng bản không nhắc phím (nếu có); dùng chuột (`fine`) thì "Chạm" / "Tap" → "Nhấp" / "Click"
 * (toolNames.byPointer — chơi thử mù đợt 5: máy tính vẫn ghi "Chạm")
 */
export function stepText(step: TutStep, lang: "vi" | "en", touch: boolean, fine = !touch): string {
  return byPointer((touch && step.touch ? step.touch : step.text)[lang], fine);
}

/** số ký tự tối đa của chữ trong CHIP hướng dẫn (khe trái điện thoại ngang: ~34 ký tự / dòng × 3 dòng, chừa lề) */
export const CHIP_MAX = 96;
/**
 * chữ của chip hướng dẫn (thẻ thu gọn ở khe trái): đủ câu nếu vừa, không thì CÂU ĐẦU (việc cần làm) — chơi thử mù đợt 5: chip rút
 * 2 dòng cắt "Sà lan tự ch…", "mỗi lầ…". Câu đầu vẫn quá dài thì trả nguyên (CSS rút 3 dòng — test giữ mọi bước ≤ CHIP_MAX).
 */
export function chipText(text: string): string {
  if (text.length <= CHIP_MAX) return text;
  const m = /^.+?[.!?](?=\s|$)/u.exec(text);
  return m && m[0].length <= CHIP_MAX ? m[0] : text;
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
