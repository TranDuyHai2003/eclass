/**
 * Ngôi nhà và kho Tinh Thạch (tài nguyên chỉ dùng trong game này, không đổi ra xu của web): nâng cấp, phần bị lấy khi nhà thua.
 * Bị công không bao giờ mất nhà, mất cấp hay mất phần kho được bảo vệ. Thuần; máy chủ gọi trong giao dịch.
 */
import { SLOTS } from "./field";
import { HOME_TOWERS, TROOP_KINDS } from "./rules";
import type { Home, HomeTowerKind, TroopKind } from "./types";

export const HOME_RULES = {
  start: 120,
  maxCastle: 5,
  maxArmy: 5,
  /** Giá lên cấp 2, 3, 4, 5 */
  castleCost: [150, 300, 550, 900],
  armyCost: [100, 200, 360, 600],
  /** Xây tháp, lên cấp 2, lên cấp 3 */
  towerCost: [60, 130, 260],
  /** Phá tháp được lại phần này */
  refund: 0.5,
  /** Số ô tháp theo cấp lâu đài 1…5 */
  slots: [2, 3, 3, 4, 4],
  /** Phần kho không ai lấy được: gốc + mỗi cấp lâu đài */
  safe: 80,
  safePer: 80,
  /** Sức chứa kho */
  cap: 600,
  capPer: 500,
  /** Mỗi câu đúng trong trận đối kháng */
  perCorrect: 5,
  /** Thưởng của hệ thống theo số sao (0…3), không lấy của ai */
  prize: [0, 15, 35, 55],
  /** Phần kho (ngoài phần bảo vệ) bị lấy theo số sao, và mức trần một trận */
  loot: [0, 0.06, 0.12, 0.18],
  lootMax: 180,
  /** Giữ được nhà (đối phương 0 sao) thì nhận */
  holdPrize: 20,
  /** Nhà thua từ 2 sao: khiên bấy nhiêu giờ; mỗi ngày bị lấy tối đa mấy lần; công lại cùng một nhà phải cách mấy giờ */
  shieldHours: 8,
  raidsPerDay: 3,
  againHours: 12,
  /** Trận đang đánh bỏ dở bấy nhiêu phút thì huỷ, không ai mất gì */
  matchMinutes: 120,
} as const;

export const newHome = (): Home => ({
  castle: 1,
  army: 1,
  towers: [{ slot: 0, kind: "cannon", level: 0 }, { slot: 1, kind: "archer", level: 0 }],
  defense: ["guard", "archer", "wolf"],
});

export const slotsOf = (castle: number) => HOME_RULES.slots[castle - 1];
export const storageCap = (castle: number) => HOME_RULES.cap + HOME_RULES.capPer * (castle - 1);
export const safeStone = (castle: number) => HOME_RULES.safe + HOME_RULES.safePer * castle;

/** Tinh Thạch người công lấy được từ kho `stone` */
export const lootOf = (stone: number, castle: number, stars: number) => Math.min(HOME_RULES.lootMax, Math.floor(Math.max(0, stone - safeStone(castle)) * HOME_RULES.loot[stars]));

/** Sức mạnh nhà: để xếp đối thủ vừa tầm */
export const homePower = (h: Home) => 100 + (h.castle - 1) * 22 + (h.army - 1) * 26 + h.towers.reduce((n, t) => n + 14 + t.level * 10, 0);

export type HomeAction =
  | { type: "castle" }
  | { type: "army" }
  | { type: "build"; slot: number; kind: HomeTowerKind }
  | { type: "upgrade"; slot: number }
  | { type: "remove"; slot: number }
  | { type: "defense"; defense: [TroopKind, TroopKind, TroopKind] };

export type HomeResult = { ok: true; home: Home; stone: number } | { ok: false; error: string };

/** Giá của một việc (âm = được hoàn); null = không làm được */
export function actionCost(h: Home, a: HomeAction): number | null {
  const at = "slot" in a ? h.towers.find((t) => t.slot === a.slot) : undefined;
  switch (a.type) {
    case "castle":
      return HOME_RULES.castleCost[h.castle - 1] ?? null;
    case "army":
      return HOME_RULES.armyCost[h.army - 1] ?? null;
    case "build":
      return at || !Number.isInteger(a.slot) || a.slot < 0 || a.slot >= Math.min(SLOTS, slotsOf(h.castle)) || !HOME_TOWERS.includes(a.kind) ? null : HOME_RULES.towerCost[0];
    case "upgrade":
      return at ? (HOME_RULES.towerCost[at.level + 1] ?? null) : null;
    case "remove":
      return at ? -Math.floor(HOME_RULES.towerCost.slice(0, at.level + 1).reduce((x, y) => x + y, 0) * HOME_RULES.refund) : null;
    case "defense":
      return Array.isArray(a.defense) && a.defense.length === 3 && a.defense.every((k) => TROOP_KINDS.includes(k)) ? 0 : null;
  }
}

export function applyHome(h: Home, stone: number, a: HomeAction): HomeResult {
  const cost = actionCost(h, a);
  if (cost === null) return { ok: false, error: "Không làm được việc này." };
  if (cost > stone) return { ok: false, error: `Cần ${cost} Tinh Thạch.` };
  const home: Home = { ...h, towers: h.towers.map((t) => ({ ...t })), defense: [...h.defense] };
  if (a.type === "castle") home.castle++;
  else if (a.type === "army") home.army++;
  else if (a.type === "build") home.towers.push({ slot: a.slot, kind: a.kind, level: 0 });
  else if (a.type === "upgrade") home.towers.find((t) => t.slot === a.slot)!.level++;
  else if (a.type === "remove") home.towers = home.towers.filter((t) => t.slot !== a.slot);
  else home.defense = [...a.defense];
  return { ok: true, home, stone: Math.min(storageCap(home.castle), stone - cost) };
}

/** Nhà do máy giữ: ba mức, mạnh dần theo sức của người chơi nên lúc nào cũng vừa tầm */
export type BotLevel = "easy" | "normal" | "hard";
export const BOTS: Record<BotLevel, { name: string; skill: number; /** Hệ số thưởng sao */ prize: number; blurb: string }> = {
  easy: { name: "Trại Rừng Xanh", skill: 0.35, prize: 0.6, blurb: "Quân ít, hợp để làm quen." },
  normal: { name: "Đồn Đá Xám", skill: 0.6, prize: 1, blurb: "Ngang sức với nhà của em." },
  hard: { name: "Thành Hắc Nguyệt", skill: 0.85, prize: 1.4, blurb: "Quân mạnh, phải đọc đúng trinh sát." },
};
/** Thưởng của hệ thống theo số sao; nhà máy càng khó thưởng càng nhiều, công bạn thì như mức Vừa */
export const prizeOf = (bot: BotLevel | null, stars: number) => Math.round(HOME_RULES.prize[stars] * (bot ? BOTS[bot].prize : 1));

export function botHome(level: BotLevel, like: Home, seed: number): Home {
  const pick = <T,>(list: readonly T[], k: number) => list[(((seed >>> k) % list.length) + list.length) % list.length];
  const step = level === "easy" ? -1 : level === "hard" ? 1 : 0;
  const clamp = (n: number) => Math.max(1, Math.min(5, n));
  const castle = clamp(like.castle + step);
  const level0 = Math.max(0, Math.min(2, Math.round(like.towers.reduce((n, t) => n + t.level, 0) / Math.max(1, like.towers.length)) + Math.min(0, step)));
  const n = Math.max(1, Math.min(slotsOf(castle), like.towers.length + step));
  return {
    castle,
    army: clamp(like.army + step),
    towers: Array.from({ length: n }, (_, slot) => ({ slot, kind: pick(HOME_TOWERS, slot * 3 + 1), level: level0 })),
    defense: [pick(TROOP_KINDS, 2), pick(TROOP_KINDS, 7), pick(TROOP_KINDS, 12)],
  };
}
