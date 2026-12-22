/**
 * Rương bí ẩn — phần thuần (tỉ lệ, bể quà, quay bằng RNG truyền vào). Không import Prisma → dùng ở client và test.
 * Ba nhóm quà (22/12/2026, Hải — docs/ai-reviews/vong-quay-dot2/PLAN.md): đồ trang trí, gói xu / ngọc, quà hiện vật thầy tạo
 * (thay quyết định 21/11 "chỉ đồ ảo"). Chọn bậc theo tỉ lệ → chọn nhóm theo trọng số → chọn quà trong nhóm. Trùng đồ → trả xu theo bậc.
 */
import type { Rarity } from "@/lib/points/rarity";
import { DUPLICATE_REFUND, ITEMS, type Item } from "./items";

export type ChestId = "xu" | "gem";

export interface Chest {
  id: ChestId;
  name: string;
  emoji: string;
  cost: { xu: number } | { gem: number };
  /** Tỉ lệ phần trăm theo bậc, tổng = 100 */
  rates: Partial<Record<Rarity, number>>;
  /** Bảo hiểm: sau `pity - 1` lượt liên tiếp không ra Sử thi+, lượt thứ `pity` chắc chắn ≥ Sử thi (null = không có) */
  pity: number | null;
  /** Tối đa lượt mỗi ngày (giờ VN); null = không trần (review Gemini: Rương Xu 3/ngày) */
  dailyLimit: number | null;
  description: string;
}

export const CHESTS: Record<ChestId, Chest> = {
  xu: {
    id: "xu",
    name: "Rương Xu",
    emoji: "🧰",
    cost: { xu: 600 },
    // 07/12/2026 thầy: tăng tỉ lệ "vào đồ" (trước 60 / 28 / 10 / 2). Giữ trung bình hoàn xu khi đã có đủ đồ < 500
    // (giá thấp nhất cho phép) — tests/game/gacha.test.ts "không phải máy in xu"
    rates: { common: 50, rare: 34, epic: 13, legendary: 3 },
    pity: 5,
    dailyLimit: 3,
    description: "Mở bằng xu. Ưu tiên ra đồ bạn chưa có. Lần mở thứ 5 liên tiếp chưa ra Sử thi sẽ chắc chắn Sử thi trở lên.",
  },
  gem: {
    id: "gem",
    name: "Rương Ngọc",
    emoji: "💎",
    cost: { gem: 3 },
    rates: { rare: 45, epic: 40, legendary: 15 }, // 07/12/2026 (trước 55 / 35 / 10)
    pity: null,
    dailyLimit: null,
    description: "Mở bằng ngọc thầy phát. Không có đồ Phổ thông, ưu tiên ra đồ bạn chưa có.",
  },
};

export const RARITY_ORDER: Rarity[] = ["common", "rare", "epic", "legendary"];

/** Gói tiền trong bể quà (ngoài đồ trang trí) */
export interface CurrencyPrize {
  kind: "xu" | "gem";
  amount: number;
  rarity: Rarity;
  /** Rương nào có gói này */
  chests: ChestId[];
}
export const CURRENCY_PRIZES: CurrencyPrize[] = [
  { kind: "xu", amount: 150, rarity: "common", chests: ["xu"] },
  { kind: "xu", amount: 300, rarity: "common", chests: ["xu"] },
  { kind: "xu", amount: 600, rarity: "rare", chests: ["xu"] },
  { kind: "xu", amount: 1000, rarity: "rare", chests: ["xu", "gem"] },
  { kind: "xu", amount: 2000, rarity: "rare", chests: ["gem"] },
  { kind: "xu", amount: 2000, rarity: "epic", chests: ["xu", "gem"] },
  { kind: "xu", amount: 5000, rarity: "epic", chests: ["gem"] },
  { kind: "gem", amount: 2, rarity: "epic", chests: ["gem"] },
  { kind: "xu", amount: 5000, rarity: "legendary", chests: ["xu", "gem"] },
  { kind: "gem", amount: 1, rarity: "legendary", chests: ["xu"] },
  { kind: "gem", amount: 3, rarity: "legendary", chests: ["gem"] },
  { kind: "gem", amount: 5, rarity: "legendary", chests: ["gem"] },
];

/** Quà hiện vật thầy tạo trong tiệm, học sinh đang được nhận (server lọc: đang bán, đúng lớp, offline, còn hàng, chưa chạm giới hạn tháng) */
export interface PhysicalPrize {
  rewardId: string;
  title: string;
  /** Giá trong tiệm (xu) — để xếp bậc và để test "không lãi" */
  price: number;
  imageUrl?: string | null;
  emoji?: string | null;
}

export type Group = "item" | "money" | "physical";
/**
 * Trọng số nhóm trong từng bậc: đồ trang trí / tiền / quà hiện vật. Nhóm trống thì phần đó dồn cho nhóm khác.
 * Test "không phải máy in xu" (tests/game/gacha.test.ts) giữ trung bình nhận về mỗi lượt Rương Xu < 500 xu (tính cả quà hiện vật theo giá).
 */
export const GROUP_WEIGHTS: Record<ChestId, Partial<Record<Rarity, Record<Group, number>>>> = {
  xu: {
    common: { item: 92, money: 8, physical: 0 },
    rare: { item: 90, money: 8, physical: 2 },
    epic: { item: 89, money: 8, physical: 3 },
    legendary: { item: 84, money: 10, physical: 6 },
  },
  gem: {
    rare: { item: 60, money: 25, physical: 15 },
    epic: { item: 50, money: 25, physical: 25 },
    legendary: { item: 35, money: 25, physical: 40 },
  },
};

/** Bậc của một quà hiện vật theo giá — cùng thang nhãn trong tiệm (lib/points/rarity.ts rarityOf) */
export function physicalRarity(price: number): Rarity {
  return price <= 1500 ? "common" : price <= 3000 ? "rare" : price <= 7500 ? "epic" : "legendary";
}

export type Prize = { kind: "item"; item: Item } | CurrencyPrize | ({ kind: "physical" } & PhysicalPrize);

/** Đồ trang trí vào được rương ở một bậc: không miễn phí, không món `studio` (GĐ8), không biệt danh nhiệm vụ */
const itemsOf = (rarity: Rarity) => ITEMS.filter((i) => !i.free && !i.studio && !i.quest && i.rarity === rarity);

/** Bể quà của một rương ở một bậc (cả ba nhóm, không trọng số) — để hiện danh sách và kiểm thử */
export function poolFor(chest: ChestId, rarity: Rarity, physical: PhysicalPrize[] = []): Prize[] {
  const items: Prize[] = itemsOf(rarity).map((item) => ({ kind: "item", item }));
  const money: Prize[] = CURRENCY_PRIZES.filter((p) => p.rarity === rarity && p.chests.includes(chest));
  const gifts: Prize[] = physical.filter((p) => physicalRarity(p.price) === rarity).map((p) => ({ kind: "physical", ...p }));
  return [...items, ...money, ...gifts];
}

/** Trọng số nhóm thực tế (bỏ nhóm trống) */
export function groupWeights(chest: ChestId, rarity: Rarity, physical: PhysicalPrize[] = []): Record<Group, number> {
  const w = GROUP_WEIGHTS[chest][rarity] ?? { item: 1, money: 0, physical: 0 };
  const has: Record<Group, boolean> = {
    item: itemsOf(rarity).length > 0,
    money: CURRENCY_PRIZES.some((p) => p.rarity === rarity && p.chests.includes(chest)),
    physical: physical.some((p) => physicalRarity(p.price) === rarity),
  };
  return { item: has.item ? w.item : 0, money: has.money ? w.money : 0, physical: has.physical ? w.physical : 0 };
}

export type Outcome =
  | { kind: "item"; itemId: string; name: string; rarity: Rarity; duplicate: boolean; refundXu: number }
  | { kind: "physical"; rewardId: string; title: string; rarity: Rarity; price: number; imageUrl?: string | null; emoji?: string | null }
  | { kind: "xu"; amount: number; rarity: Rarity }
  | { kind: "gem"; amount: number; rarity: Rarity };

/** Chọn bậc theo tỉ lệ; `forceMinEpic` khi tới lượt bảo hiểm */
export function rollRarity(chest: Chest, rng: () => number, forceMinEpic = false): Rarity {
  const entries = RARITY_ORDER.filter((r) => (chest.rates[r] ?? 0) > 0 && (!forceMinEpic || r === "epic" || r === "legendary"));
  const total = entries.reduce((s, r) => s + (chest.rates[r] ?? 0), 0);
  let x = rng() * total;
  for (const r of entries) {
    x -= chest.rates[r] ?? 0;
    if (x < 0) return r;
  }
  return entries[entries.length - 1];
}

const pick = <T,>(list: T[], rng: () => number) => list[Math.min(list.length - 1, Math.floor(rng() * list.length))];

/**
 * Quay một lượt (thuần). `pityCount` = số lượt Rương Xu liên tiếp chưa ra Sử thi+ trước lượt này.
 * `physical` = quà hiện vật học sinh đang nhận được (rỗng với học sinh online). Trả về kết quả và pityCount mới.
 */
export function roll(chestId: ChestId, rng: () => number, pityCount: number, owned: Set<string>, physical: PhysicalPrize[] = []): { outcome: Outcome; pityAfter: number; guaranteed: boolean } {
  const chest = CHESTS[chestId];
  const guaranteed = chest.pity !== null && pityCount >= chest.pity - 1;
  const rarity = rollRarity(chest, rng, guaranteed);
  const w = groupWeights(chestId, rarity, physical);
  let x = rng() * (w.item + w.money + w.physical);
  const group: Group = (x -= w.item) < 0 ? "item" : (x -= w.money) < 0 ? "money" : "physical";
  let outcome: Outcome;
  if (group === "item") {
    const pool = itemsOf(rarity);
    let item = pick(pool, rng);
    // Ưu tiên đồ chưa có (07/12/2026 thầy): trúng món đã có mà cùng bậc còn món chưa có → đổi sang món chưa có
    if (owned.has(item.id)) {
      const fresh = pool.filter((i) => !owned.has(i.id));
      if (fresh.length) item = pick(fresh, rng);
    }
    const dup = owned.has(item.id);
    outcome = { kind: "item", itemId: item.id, name: item.name, rarity, duplicate: dup, refundXu: dup ? DUPLICATE_REFUND[rarity] : 0 };
  } else if (group === "money") {
    const p = pick(CURRENCY_PRIZES.filter((c) => c.rarity === rarity && c.chests.includes(chestId)), rng);
    outcome = { kind: p.kind, amount: p.amount, rarity };
  } else {
    const p = pick(physical.filter((g) => physicalRarity(g.price) === rarity), rng);
    outcome = { kind: "physical", rewardId: p.rewardId, title: p.title, rarity, price: p.price, imageUrl: p.imageUrl ?? null, emoji: p.emoji ?? null };
  }
  const epicPlus = rarity === "epic" || rarity === "legendary";
  const pityAfter = chest.pity === null ? pityCount : epicPlus ? 0 : pityCount + 1;
  return { outcome, pityAfter, guaranteed };
}

/** Gói tiền thay thế cùng bậc (quà hiện vật vừa hết hàng lúc trao) */
export function fallbackMoney(chestId: ChestId, rarity: Rarity): Outcome {
  const list = CURRENCY_PRIZES.filter((c) => c.rarity === rarity && c.chests.includes(chestId) && c.kind === "xu");
  const p = list.length ? list[list.length - 1] : { kind: "xu" as const, amount: DUPLICATE_REFUND[rarity] };
  return { kind: "xu", amount: p.amount, rarity };
}

const GROUP_LABEL: Record<Group, string> = { item: "đồ trang trí", money: "xu / ngọc", physical: "quà hiện vật" };

/** Bảng tỉ lệ để hiện cho học sinh: mỗi bậc, phần trăm từng nhóm và danh sách quà */
export function ratesTable(chestId: ChestId, physical: PhysicalPrize[] = []) {
  const chest = CHESTS[chestId];
  return RARITY_ORDER.filter((r) => (chest.rates[r] ?? 0) > 0).map((r) => {
    const w = groupWeights(chestId, r, physical);
    const total = w.item + w.money + w.physical || 1;
    return {
      rarity: r,
      percent: chest.rates[r] ?? 0,
      groups: (Object.keys(w) as Group[]).filter((g) => w[g] > 0).map((g) => ({ group: g, label: GROUP_LABEL[g], percent: Math.round((w[g] / total) * 100) })),
      prizes: poolFor(chestId, r, physical).map((p) => (p.kind === "item" ? p.item.name : p.kind === "physical" ? `🎁 ${p.title}` : `${p.amount.toLocaleString("vi-VN")} ${p.kind === "xu" ? "xu" : "ngọc"}`)),
    };
  });
}

/** Mô tả ngắn một kết quả mở rương (dùng ở thẻ kết quả, lịch sử) */
export function describeOutcome(o: Outcome) {
  if (o.kind === "item") return o.duplicate ? `${o.name} (trùng → +${o.refundXu.toLocaleString("vi-VN")} xu)` : o.name;
  if (o.kind === "physical") return `🎁 ${o.title} (nhận tại lớp)`;
  if (o.kind === "xu") return `+${o.amount.toLocaleString("vi-VN")} xu`;
  return `+${o.amount} ngọc`;
}
