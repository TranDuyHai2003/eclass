/**
 * Làng Bến Mây · F1 — vòng chơi cốt lõi (thuần, tất định, có test: tests/world/farmSim.test.ts).
 * Luật lấy từ docs/ai-reviews/farm-map/PLAN.md mục 2b / 4:
 *  • thời gian trong game CHỈ trôi khi đang chơi (cảnh gọi tick(dt) mỗi khung; ẩn tab / mở bảng thì dừng);
 *  • một ngày ≈ 12 phút chơi (6:00 → 24:00), muộn tới 2:00 thì ngất, sáng sau dậy ở nhà với 60 % sức;
 *  • tưới → đất ẩm 24 giờ game; hết ẩm: 1 ngày không lớn, đủ 1 ngày khô thì HÉO, đủ 2 ngày khô thì CHẾT
 *    (tưới lúc héo vẫn cứu được, mất 1 bậc chất lượng); sang mùa mới, cây trái mùa chết;
 *  • sức lực có hạn mỗi ngày, hết sức thì không làm nặng được (vẫn thu hoạch / ăn được), đi chậm;
 *  • thu hoạch vào túi, bán ở sạp lấy xu GAME (không có tiền thật).
 * Mọi hàm hành động trả { ok, ... } và KHÔNG ném lỗi; trạng thái được sửa tại chỗ (cảnh sao chép khi cần cho React).
 */
import { SEASONS, type Season } from "./farmSeasons";

export type CropId = "radish" | "cabbage" | "tomato";
export const CROP_IDS: CropId[] = ["radish", "cabbage", "tomato"];
export type CropDef = {
  /** số ngày (đủ ẩm) từ gieo tới chín */
  days: number;
  seasons: Season[];
  seed: number;
  /** giá bán 1 nông sản chất lượng thường (1 sao) */
  sell: number;
  /** số quả mỗi lần thu */
  yield: number;
  /** chín lại sau N ngày (0 = thu xong là hết cây) */
  regrow: number;
  /** ăn hồi sức */
  eat: number;
};
export const CROP_DEFS: Record<CropId, CropDef> = {
  radish: { days: 3, seasons: ["spring", "autumn", "winter"], seed: 10, sell: 30, yield: 1, regrow: 0, eat: 18 },
  cabbage: { days: 5, seasons: ["spring", "autumn", "winter"], seed: 22, sell: 75, yield: 1, regrow: 0, eat: 30 },
  tomato: { days: 6, seasons: ["spring", "summer"], seed: 30, sell: 18, yield: 3, regrow: 2, eat: 10 },
};

/** đồng hồ: phút kể từ 0:00 của ngày hiện tại (qua nửa đêm vẫn là ngày cũ: 24:30 = 1470) */
export const DAY_START = 6 * 60;
export const LATE = 22 * 60;
export const PASS_OUT = 26 * 60;
/** 6:00 → 24:00 (18 giờ game) trong 12 phút chơi */
export const GAME_MIN_PER_SEC = (18 * 60) / (12 * 60);
export const SEASON_DAYS = 7;
export const WET_HOURS = 24;
export const WILT_AT = 24;
export const DEAD_AT = 48;
export const MAX_STAMINA = 150;
export const CAN_MAX = 20;
export const COST = { hoe: 3, water: 1, plant: 1, pull: 2 } as const;

export type Tool = "hoe" | "can" | "seed" | "hand";
export const TOOLS: Tool[] = ["hoe", "can", "seed", "hand"];

export type Crop = {
  id: CropId;
  /** giờ đã lớn (đủ ẩm) */
  g: number;
  /** giờ khô liên tục (reset khi tưới) */
  dry: number;
  wilt: boolean;
  dead: boolean;
  /** chất lượng 0…2 (hiện 1…3 sao) */
  q: number;
  /** vì sao chết (để báo đúng nguyên nhân) */
  cause?: "dry" | "season";
  /** cây CỦA NGƯỜI CHƠI (tự gieo, hoặc đã tưới — nhận chăm). Cây sẵn của ruộng bỏ hoang không có cờ này → dải HUD
   *  "N ô sắp héo / đang héo" bỏ qua (chơi thử mù 1/12 · G5: vừa vào ngày 1 đã báo "2 ô đang héo!" cho cây chưa từng gieo) */
  mine?: true;
};
export type Tile = { x: number; z: number; wet: number; fert: boolean; crop: Crop | null };
export type DayStats = { harvested: number; earned: number; wilted: number; died: number; saved: number; grew: number };
export type FarmState = {
  v: 1;
  day: number;
  min: number;
  stamina: number;
  coins: number;
  can: number;
  seed: CropId;
  tool: Tool;
  bag: Record<string, number>;
  tiles: Tile[];
  today: DayStats;
  /** tổng (sổ thành tích) */
  total: { harvested: number; earned: number; died: number };
  /** đã ngất đêm qua (sáng nay ít sức) */
  fainted: boolean;
  /** bản lưu đã ghi cờ `mine` của cây (bản lưu cũ không có → đoán khi tải, xem parseSave) */
  mk?: 1;
};

export type Stage = "1" | "2" | "3" | "4" | "5" | "wilt" | "dead";

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const emptyDay = (): DayStats => ({ harvested: 0, earned: 0, wilted: 0, died: 0, saved: 0, grew: 0 });

// ───────── lịch ─────────
export const seasonOf = (day: number): Season => SEASONS[Math.floor(day / SEASON_DAYS) % 4];
export const dayOfSeason = (day: number) => (day % SEASON_DAYS) + 1;
/** số ngày còn lại của mùa, KỂ CẢ hôm nay */
export const daysLeft = (day: number) => SEASON_DAYS - (day % SEASON_DAYS);
export const yearOf = (day: number) => Math.floor(day / (SEASON_DAYS * 4)) + 1;
export function clockText(min: number): string {
  const m = Math.floor(min) % (24 * 60);
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

// ───────── giai đoạn ─────────
export const growHours = (id: CropId) => CROP_DEFS[id].days * 24;
export function stageOf(c: Crop): Stage {
  if (c.dead) return "dead";
  if (c.wilt) return "wilt";
  const f = c.g / growHours(c.id);
  if (f >= 1) return "5";
  if (f >= 0.66) return "4";
  if (f >= 0.36) return "3";
  if (f >= 0.1) return "2";
  return "1";
}
/** mức cảnh báo nước của ô có cây: 0 ổn · 1 đất khô (chưa lớn) · 2 sắp héo (≥ 12 giờ khô) · 3 đang héo · 4 sắp chết (héo ≥ 36 giờ khô) */
export function thirst(t: Tile): 0 | 1 | 2 | 3 | 4 {
  const c = t.crop;
  if (!c || c.dead || t.wet > 0) return 0;
  if (c.wilt) return c.dry >= DEAD_AT - 12 ? 4 : 3;
  return c.dry >= WILT_AT - 12 ? 2 : 1;
}
/** giờ còn lại tới khi héo / chết (để báo "còn N giờ") */
export function hoursToNext(t: Tile): number | null {
  const c = t.crop;
  if (!c || c.dead) return null;
  if (t.wet > 0) return t.wet * WET_HOURS + (c.wilt ? DEAD_AT - c.dry : WILT_AT);
  return c.wilt ? DEAD_AT - c.dry : WILT_AT - c.dry;
}

// ───────── trạng thái ban đầu: mảnh ruộng bỏ hoang (đã có món sẵn để thu, cây héo để cứu, cây chết để nhổ) ─────────
export const ROWS = [-7.5, -5.5, -3.5] as const;
export const COL0 = -19.5;
export function newFarm(): FarmState {
  const tiles: Tile[] = [];
  const crop = (id: CropId, g: number, extra: Partial<Crop> = {}): Crop => ({ id, g, dry: 0, wilt: false, dead: false, q: 1, ...extra });
  const T = (x: number, z: number, wet: number, c: Crop | null) => tiles.push({ x, z, wet, fert: false, crop: c });
  // hàng củ cải: 3 củ chín (thu ngay), 2 ô xới trống
  for (let i = 0; i < 3; i++) T(COL0 + i, ROWS[0], 0.6, crop("radish", growHours("radish")));
  T(COL0 + 3, ROWS[0], 0, null);
  T(COL0 + 4, ROWS[0], 0, null);
  // hàng bắp cải: 2 cây đang héo (tưới ngay để cứu), 1 cây non đủ ẩm
  T(COL0, ROWS[1], 0, crop("cabbage", 40, { dry: 30, wilt: true }));
  T(COL0 + 1, ROWS[1], 0, crop("cabbage", 40, { dry: 30, wilt: true }));
  T(COL0 + 2, ROWS[1], 0.8, crop("cabbage", 30));
  // hàng cà chua: 2 cây chết khô (nhổ → phân ủ), 1 cây sắp chín
  T(COL0, ROWS[2], 0, crop("tomato", 60, { dry: 50, wilt: true, dead: true, cause: "dry" }));
  T(COL0 + 1, ROWS[2], 0, crop("tomato", 60, { dry: 50, wilt: true, dead: true, cause: "dry" }));
  T(COL0 + 2, ROWS[2], 0.5, crop("tomato", growHours("tomato") - 20));
  return {
    v: 1,
    day: 0,
    min: DAY_START,
    stamina: MAX_STAMINA,
    coins: 60,
    can: CAN_MAX,
    seed: "radish",
    tool: "hoe",
    bag: { "seed:radish": 6, "seed:cabbage": 2 },
    tiles,
    today: emptyDay(),
    total: { harvested: 0, earned: 0, died: 0 },
    fainted: false,
    mk: 1,
  };
}
/** ô có cây sẵn của ruộng bỏ hoang lúc mới vào (để nhận ra cây "không phải của mình" trong bản lưu cũ) */
function starterAt(x: number, z: number, id: CropId): boolean {
  return newFarm().tiles.some((t) => t.crop?.id === id && Math.abs(t.x - x) < 0.01 && Math.abs(t.z - z) < 0.01);
}

// ───────── tìm ô ─────────
export const cellKey = (x: number, z: number) => `${Math.round(x * 2)},${Math.round(z * 2)}`;
export function tileAt(s: FarmState, x: number, z: number): Tile | undefined {
  return s.tiles.find((t) => Math.abs(t.x - x) < 0.01 && Math.abs(t.z - z) < 0.01);
}

// ───────── thời gian ─────────
export type SimEvent =
  | { k: "stage"; x: number; z: number; stage: Stage }
  | { k: "wilt"; x: number; z: number; id: CropId }
  | { k: "die"; x: number; z: number; id: CropId; cause: "dry" | "season" }
  | { k: "ripe"; x: number; z: number; id: CropId }
  | { k: "dry"; x: number; z: number };

/** cho thời gian trôi `hours` giờ game với mọi ô (cây lớn khi ẩm, khô thì héo / chết); trả sự kiện đổi trạng thái */
export function growTiles(s: FarmState, hours: number, ev: SimEvent[] = []): SimEvent[] {
  if (hours <= 0) return ev;
  for (const t of s.tiles) {
    const wetH = Math.min(hours, t.wet * WET_HOURS);
    const wasWet = t.wet > 0;
    t.wet = Math.max(0, t.wet - hours / WET_HOURS);
    const c = t.crop;
    if (!c || c.dead) continue;
    const before = stageOf(c);
    // hạt chưa từng được tưới thì chỉ nằm im trong đất (không héo) — chỉ cây đã nảy mầm mới khát
    const sprouted = c.g > 0 || wetH > 0;
    if (!c.wilt) c.g = Math.min(growHours(c.id), c.g + wetH * (t.fert ? 1.15 : 1));
    if (wetH < hours && sprouted) {
      c.dry += hours - wetH;
      if (wasWet) ev.push({ k: "dry", x: t.x, z: t.z });
    }
    if (!c.wilt && c.dry >= WILT_AT) {
      c.wilt = true;
      s.today.wilted++;
      ev.push({ k: "wilt", x: t.x, z: t.z, id: c.id });
    }
    if (c.dry >= DEAD_AT) {
      c.dead = true;
      c.cause = "dry";
      s.today.died++;
      s.total.died++;
      ev.push({ k: "die", x: t.x, z: t.z, id: c.id, cause: "dry" });
    }
    const after = stageOf(c);
    if (after !== before && !c.wilt && !c.dead) {
      s.today.grew++;
      ev.push({ k: "stage", x: t.x, z: t.z, stage: after });
      if (after === "5") ev.push({ k: "ripe", x: t.x, z: t.z, id: c.id });
    }
  }
  return ev;
}

/**
 * Trôi thời gian đang chơi (giây thật). Không vượt quá 2:00 (cảnh tự gọi faint khi chạm mốc).
 * Bước theo từng giờ game để cây đổi giai đoạn đúng lúc (không nhảy 2 bậc trong một khung bị treo lâu).
 */
export function tick(s: FarmState, realSec: number, ev: SimEvent[] = []): SimEvent[] {
  const dm = Math.max(0, Math.min(realSec, 5)) * GAME_MIN_PER_SEC;
  const to = Math.min(PASS_OUT, s.min + dm);
  growTiles(s, (to - s.min) / 60, ev);
  s.min = to;
  return ev;
}
export const mustFaint = (s: FarmState) => s.min >= PASS_OUT;

export type DayReport = DayStats & { day: number; fainted: boolean; newSeason: Season | null; seasonDeaths: number };
/** ngủ (hoặc ngất lúc 2:00): trôi hết đêm tới 6:00 sáng hôm sau, hồi sức, sang mùa thì cây trái mùa chết */
export function sleep(s: FarmState, fainted = false, ev: SimEvent[] = []): DayReport {
  const night = (24 * 60 + DAY_START - s.min) / 60;
  growTiles(s, night, ev);
  const report: DayReport = { ...s.today, day: s.day, fainted, newSeason: null, seasonDeaths: 0 };
  const before = seasonOf(s.day);
  s.day += 1;
  s.min = DAY_START;
  s.fainted = fainted;
  s.stamina = fainted ? Math.round(MAX_STAMINA * 0.6) : MAX_STAMINA;
  const now = seasonOf(s.day);
  if (now !== before) {
    report.newSeason = now;
    for (const t of s.tiles) {
      const c = t.crop;
      if (c && !c.dead && !CROP_DEFS[c.id].seasons.includes(now)) {
        c.dead = true;
        c.cause = "season";
        report.seasonDeaths++;
        s.total.died++;
        ev.push({ k: "die", x: t.x, z: t.z, id: c.id, cause: "season" });
      }
    }
  }
  s.today = emptyDay();
  return report;
}

// ───────── hành động ─────────
export type ActionKind = "till" | "water" | "plant" | "harvest" | "pull" | "fert" | "refill" | "none";
export type Why = "stamina" | "empty-can" | "no-seed" | "not-ready" | "tilled" | "untilled" | "planted" | "full-can" | "no-compost" | "wilted-wait" | null;
export type Plan = { kind: ActionKind; ok: boolean; why: Why; cost: number };

/**
 * Hành động sẽ làm khi dùng `tool` lên ô (x, z) — UI hiện nhãn trước khi bấm (gợi ý nổi "[F] Tưới").
 * canTill: ô nằm trong ruộng trồng được (layout). nearWater: đang đứng cạnh nước (múc nước bằng bình tưới).
 */
export function planAction(s: FarmState, tool: Tool, x: number, z: number, canTill: boolean, nearWater = false): Plan {
  const t = tileAt(s, x, z);
  const c = t?.crop ?? null;
  const tired = (cost: number): Plan | null => (s.stamina < cost ? { kind: "none", ok: false, why: "stamina", cost } : null);
  // cây chín: tay / cuốc / hạt đều thu hoạch (không ai muốn cuốc nát cây chín); bình tưới vẫn tưới (cà chua ra lứa sau)
  if (c && !c.dead && stageOf(c) === "5" && tool !== "can") return { kind: "harvest", ok: true, why: null, cost: 0 };
  if (c?.dead && (tool === "hand" || tool === "hoe")) return tired(COST.pull) ?? { kind: "pull", ok: true, why: null, cost: COST.pull };
  switch (tool) {
    case "hoe":
      if (!canTill && !t) return { kind: "none", ok: false, why: "untilled", cost: 0 };
      if (t) return { kind: "till", ok: false, why: c ? "planted" : "tilled", cost: 0 };
      return tired(COST.hoe) ?? { kind: "till", ok: true, why: null, cost: COST.hoe };
    case "can":
      if (!t) {
        if (nearWater) return s.can >= CAN_MAX ? { kind: "refill", ok: false, why: "full-can", cost: 0 } : { kind: "refill", ok: true, why: null, cost: 0 };
        return { kind: "water", ok: false, why: "untilled", cost: 0 };
      }
      if (s.can <= 0) return nearWater ? { kind: "refill", ok: true, why: null, cost: 0 } : { kind: "water", ok: false, why: "empty-can", cost: COST.water };
      return tired(COST.water) ?? { kind: "water", ok: true, why: null, cost: COST.water };
    case "seed":
      if (!t) return { kind: "plant", ok: false, why: "untilled", cost: 0 };
      if (c) return { kind: "plant", ok: false, why: "planted", cost: 0 };
      if ((s.bag[`seed:${s.seed}`] ?? 0) <= 0) return { kind: "plant", ok: false, why: "no-seed", cost: 0 };
      return tired(COST.plant) ?? { kind: "plant", ok: true, why: null, cost: COST.plant };
    case "hand":
      if (t && !c) return (s.bag.compost ?? 0) > 0 && !t.fert ? { kind: "fert", ok: true, why: null, cost: 0 } : { kind: "fert", ok: false, why: t.fert ? "tilled" : "no-compost", cost: 0 };
      if (c?.wilt) return { kind: "none", ok: false, why: "wilted-wait", cost: 0 };
      if (c) return { kind: "harvest", ok: false, why: "not-ready", cost: 0 };
      return { kind: "none", ok: false, why: "untilled", cost: 0 };
  }
}

export type Result = { ok: boolean; kind: ActionKind; why: Why; gained?: { item: string; n: number }; saved?: boolean; warn?: "late-season" };

/** làm hành động (cùng luật với planAction) */
export function act(s: FarmState, tool: Tool, x: number, z: number, canTill: boolean, nearWater = false): Result {
  const p = planAction(s, tool, x, z, canTill, nearWater);
  if (!p.ok) return { ok: false, kind: p.kind, why: p.why };
  s.stamina = Math.max(0, s.stamina - p.cost);
  const t = tileAt(s, x, z);
  switch (p.kind) {
    case "till":
      s.tiles.push({ x, z, wet: 0, fert: false, crop: null });
      return { ok: true, kind: "till", why: null };
    case "refill":
      s.can = CAN_MAX;
      return { ok: true, kind: "refill", why: null };
    case "water": {
      s.can -= 1;
      t!.wet = 1;
      const c = t!.crop;
      let saved = false;
      if (c && !c.dead) {
        c.dry = 0;
        // tưới = nhận chăm cây (kể cả cây sẵn của ruộng bỏ hoang): từ đây khô / héo được báo trên HUD
        c.mine = true;
        if (c.wilt) {
          c.wilt = false;
          c.q = Math.max(0, c.q - 1);
          s.today.saved++;
          saved = true;
        }
      }
      return { ok: true, kind: "water", why: null, saved };
    }
    case "plant": {
      const key = `seed:${s.seed}`;
      s.bag[key] -= 1;
      if (s.bag[key] <= 0) delete s.bag[key];
      t!.crop = { id: s.seed, g: 0, dry: 0, wilt: false, dead: false, q: t!.fert ? 2 : 1, mine: true };
      t!.fert = false;
      const late = CROP_DEFS[s.seed].days > daysLeft(s.day) - (s.min > 18 * 60 ? 1 : 0);
      return { ok: true, kind: "plant", why: null, warn: late ? "late-season" : undefined };
    }
    case "harvest": {
      const c = t!.crop!;
      const d = CROP_DEFS[c.id];
      const item = `${c.id}:${c.q}`;
      s.bag[item] = (s.bag[item] ?? 0) + d.yield;
      s.today.harvested += d.yield;
      s.total.harvested += d.yield;
      if (d.regrow > 0) {
        c.g = growHours(c.id) - d.regrow * 24;
        // hái xong cây còn ra lứa sau = cây đã thành của người chơi
        c.mine = true;
      }
      else t!.crop = null;
      return { ok: true, kind: "harvest", why: null, gained: { item, n: d.yield } };
    }
    case "pull":
      t!.crop = null;
      s.bag.compost = (s.bag.compost ?? 0) + 1;
      return { ok: true, kind: "pull", why: null, gained: { item: "compost", n: 1 } };
    case "fert":
      s.bag.compost -= 1;
      if (s.bag.compost <= 0) delete s.bag.compost;
      t!.fert = true;
      return { ok: true, kind: "fert", why: null };
    default:
      return { ok: false, kind: "none", why: null };
  }
}

// ───────── túi / chợ ─────────
export type ItemInfo = { kind: "seed" | "crop" | "compost" | "wood"; crop?: CropId; q?: number };
export function itemInfo(key: string): ItemInfo | null {
  if (key === "compost") return { kind: "compost" };
  // F2 cộng đồng: gỗ cành khô nhặt quanh làng — vật liệu góp Cầu Gom Gỗ (bán / đổi / tặng được)
  if (key === "wood") return { kind: "wood" };
  const [a, b] = key.split(":");
  if (a === "seed" && CROP_IDS.includes(b as CropId)) return { kind: "seed", crop: b as CropId };
  if (CROP_IDS.includes(a as CropId)) {
    const q = Number(b);
    if (q === 0 || q === 1 || q === 2) return { kind: "crop", crop: a as CropId, q };
  }
  return null;
}
/** giá bán ở sạp (xu game): 1 sao ×0,8 · 2 sao ×1 · 3 sao ×1,35; phân ủ 4 xu; hạt giống bán lại nửa giá */
export function sellPrice(key: string): number {
  const i = itemInfo(key);
  if (!i) return 0;
  if (i.kind === "compost") return 4;
  if (i.kind === "wood") return 6;
  if (i.kind === "seed") return Math.floor(CROP_DEFS[i.crop!].seed / 2);
  return Math.round(CROP_DEFS[i.crop!].sell * [0.8, 1, 1.35][i.q!]);
}
export const buyPrice = (id: CropId) => CROP_DEFS[id].seed;
/** hạt sạp bán hôm nay: chỉ giống hợp mùa */
export const shopSeeds = (day: number) => CROP_IDS.filter((id) => CROP_DEFS[id].seasons.includes(seasonOf(day)));

export function sell(s: FarmState, key: string, n = 1): number {
  const have = s.bag[key] ?? 0;
  const k = Math.min(have, Math.max(0, Math.floor(n)));
  if (k <= 0) return 0;
  const coins = sellPrice(key) * k;
  s.bag[key] = have - k;
  if (s.bag[key] <= 0) delete s.bag[key];
  s.coins += coins;
  s.today.earned += coins;
  s.total.earned += coins;
  return coins;
}
export function buy(s: FarmState, id: CropId, n = 1): boolean {
  const k = Math.max(0, Math.floor(n));
  const cost = buyPrice(id) * k;
  if (k <= 0 || s.coins < cost || !shopSeeds(s.day).includes(id)) return false;
  s.coins -= cost;
  s.bag[`seed:${id}`] = (s.bag[`seed:${id}`] ?? 0) + k;
  return true;
}
/** ăn một nông sản → hồi sức (chất lượng cao hồi nhiều hơn) */
export function eat(s: FarmState, key: string): number {
  const i = itemInfo(key);
  if (!i || i.kind !== "crop" || (s.bag[key] ?? 0) <= 0 || s.stamina >= MAX_STAMINA) return 0;
  const gain = Math.min(MAX_STAMINA - s.stamina, Math.round(CROP_DEFS[i.crop!].eat * (1 + 0.25 * i.q!)));
  s.stamina += gain;
  s.bag[key] -= 1;
  if (s.bag[key] <= 0) delete s.bag[key];
  return gain;
}

// ───────── lưu / tải (localStorage, JSON) ─────────
export const SAVE_KEY = "world.farm.v1";
export function serialize(s: FarmState): string {
  return JSON.stringify(s);
}
const num = (v: unknown, d: number, a = -Infinity, b = Infinity) => (typeof v === "number" && Number.isFinite(v) ? clamp(v, a, b) : d);
/** đọc bản lưu; hỏng / lạ → null (cảnh dùng newFarm) — không tin dữ liệu: kẹp mọi số, bỏ ô / món lạ */
export function parseSave(raw: string | null): FarmState | null {
  if (!raw) return null;
  let o: Record<string, unknown>;
  try {
    o = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!o || typeof o !== "object" || o.v !== 1 || !Array.isArray(o.tiles)) return null;
  const base = newFarm();
  const bag: Record<string, number> = {};
  if (o.bag && typeof o.bag === "object")
    for (const [k, v] of Object.entries(o.bag as Record<string, unknown>)) {
      const n = Math.floor(num(v, 0, 0, 9999));
      if (n > 0 && itemInfo(k)) bag[k] = n;
    }
  const tiles: Tile[] = [];
  const seen = new Set<string>();
  // bản lưu cũ (trước cờ `mine`): mọi cây là của người chơi, trừ cây sẵn của ruộng bỏ hoang còn nguyên chỗ
  const legacy = o.mk !== 1;
  for (const r of o.tiles as unknown[]) {
    if (!r || typeof r !== "object") continue;
    const t = r as Record<string, unknown>;
    const x = num(t.x, NaN, -60, 60);
    const z = num(t.z, NaN, -60, 60);
    if (!Number.isFinite(x) || !Number.isFinite(z) || seen.has(cellKey(x, z))) continue;
    seen.add(cellKey(x, z));
    let crop: Crop | null = null;
    const c = t.crop as Record<string, unknown> | null;
    if (c && typeof c === "object" && CROP_IDS.includes(c.id as CropId)) {
      const id = c.id as CropId;
      crop = { id, g: num(c.g, 0, 0, growHours(id)), dry: num(c.dry, 0, 0, 1e4), wilt: c.wilt === true, dead: c.dead === true, q: Math.round(num(c.q, 1, 0, 2)) };
      if (c.cause === "dry" || c.cause === "season") crop.cause = c.cause;
      if (c.mine === true || (legacy && !starterAt(x, z, id))) crop.mine = true;
    }
    tiles.push({ x, z, wet: num(t.wet, 0, 0, 1), fert: t.fert === true, crop });
  }
  const today = { ...emptyDay() };
  if (o.today && typeof o.today === "object") for (const k of Object.keys(today) as (keyof DayStats)[]) today[k] = Math.floor(num((o.today as Record<string, unknown>)[k], 0, 0, 1e7));
  const tot = (o.total ?? {}) as Record<string, unknown>;
  return {
    v: 1,
    day: Math.floor(num(o.day, 0, 0, 1e5)),
    min: num(o.min, DAY_START, DAY_START, PASS_OUT),
    stamina: num(o.stamina, MAX_STAMINA, 0, MAX_STAMINA),
    coins: Math.floor(num(o.coins, base.coins, 0, 1e7)),
    can: Math.floor(num(o.can, CAN_MAX, 0, CAN_MAX)),
    seed: CROP_IDS.includes(o.seed as CropId) ? (o.seed as CropId) : "radish",
    tool: TOOLS.includes(o.tool as Tool) ? (o.tool as Tool) : "hoe",
    bag,
    tiles,
    today,
    total: { harvested: Math.floor(num(tot.harvested, 0, 0, 1e7)), earned: Math.floor(num(tot.earned, 0, 0, 1e9)), died: Math.floor(num(tot.died, 0, 0, 1e7)) },
    fainted: o.fainted === true,
    mk: 1,
  };
}

/** ô nào đang cần nước gấp nhất (cho dải cảnh báo trên HUD) — chỉ cây của người chơi (`mine`), không báo cây chưa từng gieo */
export function worstThirst(s: FarmState): { level: number; count: number } {
  let level = 0;
  let count = 0;
  for (const t of s.tiles) {
    if (!t.crop?.mine) continue;
    const k = thirst(t);
    if (k >= 2) count++;
    level = Math.max(level, k);
  }
  return { level, count };
}

/**
 * Ô khát gần (x, z) nhất để chỉ đường khi chạm dải cảnh báo trên HUD: ưu tiên mức nặng nhất đang báo (héo trước, rồi sắp héo, rồi
 * đất khô), cùng mức thì gần nhất. Chỉ cây của người chơi. null = không có ô nào khát.
 */
export function nearestThirsty(s: FarmState, x: number, z: number): { x: number; z: number; level: number; d: number } | null {
  let best: { x: number; z: number; level: number; d: number } | null = null;
  for (const t of s.tiles) {
    if (!t.crop?.mine) continue;
    const k = thirst(t);
    if (!k) continue;
    const lv = Math.min(3, k);
    const d = Math.hypot(t.x - x, t.z - z);
    if (!best || lv > best.level || (lv === best.level && d < best.d)) best = { x: t.x, z: t.z, level: lv, d };
  }
  return best;
}
