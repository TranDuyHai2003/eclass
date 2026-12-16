/** Số liệu "Đấu Pha Lê". Chỉnh ở đây; tests/phao-dai-duel-balance.test.ts giữ cho trận cân (PLAN mục 4). */
import type { Home, HomeTowerKind, SideState, SpellKind, TroopKind } from "./types";

export interface TroopDef {
  kind: TroopKind;
  name: string;
  desc: string;
  gold: number;
  /** Số con mỗi đội */
  count: number;
  hp: number;
  damage: number;
  /** Đòn / giây */
  rate: number;
  /** Tầm đánh (ô) */
  range: number;
  /** Ô / giây */
  speed: number;
  flying: boolean;
  /** Đánh được quân bay */
  air: boolean;
  /** Mỗi đòn quét thêm bấy nhiêu kẻ đứng sát đích */
  sweep: number;
}

export const TROOPS: Record<TroopKind, TroopDef> = {
  guard: { kind: "guard", name: "Lính Gác", desc: "Khiên chắc, chặn bầy Sói.", gold: 30, count: 3, hp: 78, damage: 11, rate: 1.1, range: 0.7, speed: 1.35, flying: false, air: false, sweep: 0 },
  wolf: { kind: "wolf", name: "Sói Bóng Đêm", desc: "Chạy rất nhanh, vồ Xạ Thủ.", gold: 30, count: 3, hp: 46, damage: 12, rate: 1.3, range: 0.7, speed: 2.2, flying: false, air: false, sweep: 0 },
  archer: { kind: "archer", name: "Xạ Thủ", desc: "Bắn xa, hạ được Dơi.", gold: 40, count: 2, hp: 42, damage: 12.5, rate: 1.2, range: 3.4, speed: 1.25, flying: false, air: true, sweep: 0 },
  bat: { kind: "bat", name: "Dơi Quỷ", desc: "Bay trên cao, rỉa Golem. Lính cận chiến không đánh tới.", gold: 40, count: 3, hp: 40, damage: 7.5, rate: 1.2, range: 0.8, speed: 1.6, flying: true, air: true, sweep: 0 },
  golem: { kind: "golem", name: "Golem Đá", desc: "Rất trâu, đập tan Lính Gác. Đi chậm.", gold: 60, count: 1, hp: 400, damage: 17, rate: 0.6, range: 0.8, speed: 0.95, flying: false, air: false, sweep: 2 },
};
export const TROOP_KINDS: TroopKind[] = ["guard", "wolf", "archer", "bat", "golem"];

/** Đánh loại này thì đau gấp `RULES.counter` */
export const BEATS: Record<TroopKind, TroopKind> = { guard: "wolf", wolf: "archer", archer: "bat", bat: "golem", golem: "guard" };
/** Loại quân nên ra khi đối phương ra loại này */
export const COUNTER: Record<TroopKind, TroopKind> = { wolf: "guard", archer: "wolf", bat: "archer", golem: "bat", guard: "golem" };

export interface SpellDef {
  kind: SpellKind;
  name: string;
  desc: string;
  crystals: number;
}
export const SPELLS: Record<SpellKind, SpellDef> = {
  meteor: { kind: "meteor", name: "Mưa Thiên Thạch", desc: "Rơi xuống đám quân địch đông nhất.", crystals: 2 },
  freeze: { kind: "freeze", name: "Đóng Băng", desc: "Quân địch đứng im 3 giây khi áp sát nhà mình.", crystals: 2 },
};

export const RULES = {
  rounds: 6,
  /** Từ hiệp này quân đánh Pha Lê đau gấp đôi */
  sudden: 5,
  /** Câu hỏi tối đa mỗi hiệp, giây mỗi câu */
  questions: 2,
  answerTime: 60,
  /** Vàng hiệp 1, mỗi hiệp sau thêm; bên đang thua thêm `catchUp` */
  gold: 90,
  goldPer: 20,
  catchUp: 10,
  /** Pha Lê để lên khí giới bậc 1, 2, 3; mỗi bậc quân mạnh thêm */
  gearCost: [2, 3, 4],
  gearBonus: 0.2,
  counter: 1.5,
  /** Máu Pha Lê; mỗi cấp lâu đài thêm 8 % */
  core: 240,
  coreLevel: 0.08,
  /** Mỗi cấp quân thêm */
  armyLevel: 0.05,
  /** Phần sát thương tính vào Pha Lê */
  siege: 0.07,
  /** Sát thương tháp nhà so với chế độ thủ thành */
  tower: 0.36,
  towerLevel: 0.5,
  /** Chỉnh riêng từng loại tháp nhà: giữ cho không loại nào là lựa chọn duy nhất */
  towerKind: { cannon: 1, archer: 1.35, tesla: 1, frost: 1, alchemy: 1 },
  /** Tháp Băng nhà làm chậm nhẹ hơn chế độ thủ thành bấy nhiêu lần */
  towerSlow: 0.75,
  /** Giao tranh dài tối đa (giây); tối đa số quân mỗi bên */
  fightTime: 54,
  maxUnits: 24,
  meteor: { radius: 1.8, damage: 70, count: 3, gap: 0.35, after: 6 },
  freeze: { sec: 3, near: 6.5 },
} as const;

export const coreHp = (h: Pick<Home, "castle">) => Math.round(RULES.core * (1 + RULES.coreLevel * (h.castle - 1)));
export const armyPower = (s: Pick<SideState, "gear" | "home">) => (1 + RULES.gearBonus * s.gear) * (1 + RULES.armyLevel * (s.home.army - 1));
/** Vàng nhận đầu hiệp `round` (1-based); `behind` = Pha Lê đang ít hơn đối phương */
export const roundGold = (round: number, behind: boolean) => RULES.gold + RULES.goldPer * (round - 1) + (behind ? RULES.catchUp : 0);

export const HOME_TOWERS: HomeTowerKind[] = ["cannon", "archer", "tesla", "frost", "alchemy"];
