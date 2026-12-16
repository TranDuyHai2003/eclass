/**
 * Số liệu cân bằng của "Pháo Đài Pha Lê" (docs/ai-reviews/phao-dai/PLAN.md mục 2).
 * Chỉnh số ở đây; test cân bằng (tests/phao-dai-balance.test.ts) giữ cho game không quá dễ / quá khó.
 */

export type TowerKind = "cannon" | "tesla" | "frost" | "archer" | "alchemy" | "barracks";
/** Vai của quái trong đợt: chạy nhanh, trâu, bay, trùm. Mỗi bản đồ có một con riêng cho từng vai (map.ts `roster`) */
export type EnemyRole = "runner" | "tank" | "flyer" | "boss";
export type EnemyKind =
  | "wolf" | "golem" | "bat" | "boar"
  | "shroom" | "treant" | "wisp" | "stag"
  | "imp" | "beetle" | "crow" | "lavaGolem";
export type Difficulty = "easy" | "normal" | "hard";

export interface TowerLevel {
  /** Vàng để xây (cấp 1) hoặc để nâng lên cấp này */
  gold: number;
  /** Pha Lê để nâng lên cấp này (cấp 1 = 0) */
  crystals: number;
  /** Sát thương mỗi phát (Trại Lính: mỗi nhát của một lính; Vạc Độc: lúc bình vỡ) */
  damage: number;
  /** Phát / giây */
  rate: number;
  range: number;
  /** Pháo: bán kính nổ lan; Vạc Độc: bán kính vũng độc; Băng: hơi lạnh lan quanh mục tiêu */
  splash?: number;
  /** Sét: số quái giật lan (gồm quái đầu) */
  chain?: number;
  /** Băng: phần tốc độ bị giảm (0..1) và thời gian (s) */
  slow?: number;
  slowTime?: number;
  /** Vạc Độc: sát thương mỗi giây trong vũng (bỏ qua giáp) và số giây vũng còn lại */
  poison?: number;
  poisonTime?: number;
  /** Trại Lính: máu mỗi lính, giây chờ lính mới sau khi ngã */
  soldierHp?: number;
  respawn?: number;
}

export interface TowerDef {
  kind: TowerKind;
  name: string;
  desc: string;
  /** Bắn được quái bay không */
  air: boolean;
  levels: [TowerLevel, TowerLevel, TowerLevel];
}

export const TOWERS: Record<TowerKind, TowerDef> = {
  cannon: {
    kind: "cannon",
    name: "Pháo Đá",
    desc: "Sát thương lớn, nổ lan. Không bắn được quái bay.",
    air: false,
    levels: [
      { gold: 60, crystals: 0, damage: 22, rate: 0.8, range: 3.4, splash: 1.1 },
      { gold: 55, crystals: 1, damage: 38, rate: 0.85, range: 3.6, splash: 1.25 },
      { gold: 85, crystals: 2, damage: 62, rate: 0.9, range: 3.9, splash: 1.4 },
    ],
  },
  tesla: {
    kind: "tesla",
    name: "Tháp Sét",
    desc: "Giật lan sang nhiều quái, bắn cả quái bay.",
    air: true,
    levels: [
      { gold: 70, crystals: 0, damage: 10, rate: 1.4, range: 3.0, chain: 2 },
      { gold: 60, crystals: 1, damage: 15, rate: 1.5, range: 3.2, chain: 3 },
      { gold: 90, crystals: 2, damage: 23, rate: 1.6, range: 3.4, chain: 4 },
    ],
  },
  frost: {
    kind: "frost",
    name: "Tháp Băng",
    desc: "Hơi lạnh làm chậm cả tốp quái, trúng cả quái bay.",
    air: true,
    levels: [
      { gold: 50, crystals: 0, damage: 5, rate: 1.0, range: 2.8, splash: 1, slow: 0.35, slowTime: 1.6 },
      { gold: 45, crystals: 1, damage: 9, rate: 1.1, range: 3.0, splash: 1.15, slow: 0.45, slowTime: 1.8 },
      { gold: 70, crystals: 2, damage: 14, rate: 1.2, range: 3.2, splash: 1.3, slow: 0.55, slowTime: 2.0 },
    ],
  },
  archer: {
    kind: "archer",
    name: "Tháp Nỏ",
    desc: "Bắn nhanh, tầm xa, trúng cả quái bay. Yếu với quái có giáp.",
    air: true,
    levels: [
      { gold: 55, crystals: 0, damage: 10, rate: 1.6, range: 3.6 },
      { gold: 50, crystals: 1, damage: 15, rate: 1.75, range: 3.8 },
      { gold: 80, crystals: 2, damage: 23, rate: 1.9, range: 4.1 },
    ],
  },
  alchemy: {
    kind: "alchemy",
    name: "Vạc Độc",
    desc: "Ném bình tạo vũng độc, ăn mòn xuyên giáp. Không trúng quái bay.",
    air: false,
    levels: [
      { gold: 65, crystals: 0, damage: 6, rate: 0.5, range: 3.2, splash: 1.1, poison: 14, poisonTime: 3 },
      { gold: 60, crystals: 1, damage: 10, rate: 0.55, range: 3.4, splash: 1.25, poison: 23, poisonTime: 3.4 },
      { gold: 90, crystals: 2, damage: 16, rate: 0.6, range: 3.6, splash: 1.4, poison: 38, poisonTime: 3.8 },
    ],
  },
  barracks: {
    kind: "barracks",
    name: "Trại Lính",
    desc: "Ba lính ra đường chặn quái dưới đất cho tháp khác bắn.",
    air: false,
    levels: [
      { gold: 60, crystals: 0, damage: 8, rate: 1.1, range: 2.7, soldierHp: 85, respawn: 10 },
      { gold: 55, crystals: 1, damage: 14, rate: 1.15, range: 2.8, soldierHp: 160, respawn: 9 },
      { gold: 85, crystals: 2, damage: 24, rate: 1.2, range: 2.9, soldierHp: 275, respawn: 8 },
    ],
  },
};
/** Thứ tự trên bảng xây và phím tắt 1…6 */
export const TOWER_KINDS: TowerKind[] = ["cannon", "tesla", "frost", "archer", "alchemy", "barracks"];

/** Lính của Trại Lính */
export const SOLDIERS = {
  perTower: 3,
  names: ["Dân Binh", "Kiếm Sĩ", "Hiệp Sĩ Pha Lê"],
  /** Ô / giây */
  speed: 2.1,
  /** Xông ra đón quái cách chỗ đứng tối đa bấy nhiêu */
  reach: 1.5,
  /** Đứng cách quái bấy nhiêu thì đánh được (trùm to hơn thì xa hơn) */
  contact: 0.62,
  contactBoss: 1.15,
  /** Phần máu hồi mỗi giây khi rảnh tay */
  regen: 0.08,
  /** Kiếm đâm khe giáp: bỏ qua bấy nhiêu phần giáp (không có thì gặp Bọ Giáp như gãi ngứa) */
  pierce: 0.5,
};

export interface EnemyDef {
  kind: EnemyKind;
  role: EnemyRole;
  name: string;
  hp: number;
  /** Ô / giây */
  speed: number;
  /** Giáp: trừ thẳng vào mỗi phát (tối thiểu còn 1) */
  armor: number;
  flying: boolean;
  gold: number;
  /** Mạng mất khi lọt tới Pha Lê */
  leak: number;
  /** Đánh lính chặn đường: sát thương mỗi đòn, đòn / giây (trùm đánh lan) */
  hit: number;
  hitRate: number;
  /** Phần máu tự hồi mỗi giây khi 2 giây liền không bị đánh */
  regen?: number;
  /** Phần hiệu lực làm chậm bị bỏ qua (1 = không chậm được) */
  slowResist?: number;
}

const enemy = (kind: EnemyKind, role: EnemyRole, name: string, d: Omit<EnemyDef, "kind" | "role" | "name" | "flying">): EnemyDef => ({ kind, role, name, flying: role === "flyer", ...d });

export const ENEMIES: Record<EnemyKind, EnemyDef> = {
  // Thung Lũng Pha Lê
  wolf: enemy("wolf", "runner", "Sói Bóng Đêm", { hp: 42, speed: 1.7, armor: 0, gold: 4, leak: 1, hit: 7, hitRate: 1.2 }),
  golem: enemy("golem", "tank", "Golem Đá", { hp: 170, speed: 0.72, armor: 4, gold: 10, leak: 2, hit: 20, hitRate: 0.6 }),
  bat: enemy("bat", "flyer", "Dơi Quỷ", { hp: 34, speed: 1.35, armor: 0, gold: 5, leak: 1, hit: 0, hitRate: 0 }),
  boar: enemy("boar", "boss", "Heo Rừng Chúa", { hp: 1300, speed: 0.54, armor: 5, gold: 120, leak: 10, hit: 45, hitRate: 0.6 }),
  // Đèo Sương Mù: cây tự liền vết thương, ma trơi ít bị làm chậm
  shroom: enemy("shroom", "runner", "Nấm Độc", { hp: 46, speed: 1.5, armor: 0, gold: 4, leak: 1, hit: 8, hitRate: 1 }),
  treant: enemy("treant", "tank", "Cây Ma", { hp: 190, speed: 0.66, armor: 2, gold: 10, leak: 2, hit: 24, hitRate: 0.55, regen: 0.03 }),
  wisp: enemy("wisp", "flyer", "Ma Trơi", { hp: 38, speed: 1.2, armor: 0, gold: 5, leak: 1, hit: 0, hitRate: 0, slowResist: 0.6 }),
  stag: enemy("stag", "boss", "Hươu Sương", { hp: 1250, speed: 0.6, armor: 3, gold: 120, leak: 10, hit: 40, hitRate: 0.7, regen: 0.006 }),
  // Cầu Dung Nham: quỷ chạy rất nhanh, bọ giáp dày
  imp: enemy("imp", "runner", "Quỷ Lửa", { hp: 36, speed: 1.95, armor: 0, gold: 4, leak: 1, hit: 8, hitRate: 1.3 }),
  beetle: enemy("beetle", "tank", "Bọ Giáp Dung Nham", { hp: 140, speed: 0.78, armor: 8, gold: 10, leak: 2, hit: 18, hitRate: 0.7 }),
  crow: enemy("crow", "flyer", "Quạ Lửa", { hp: 30, speed: 1.6, armor: 0, gold: 5, leak: 1, hit: 0, hitRate: 0 }),
  lavaGolem: enemy("lavaGolem", "boss", "Golem Dung Nham", { hp: 1350, speed: 0.5, armor: 6, gold: 120, leak: 10, hit: 55, hitRate: 0.5 }),
};
export const isBoss = (k: EnemyKind) => ENEMIES[k].role === "boss";

/** Một nhóm quái trong đợt: `count` con, cách nhau `gap` giây, bắt đầu sau `delay` giây */
export interface SpawnGroup {
  enemy: EnemyRole;
  count: number;
  gap: number;
  delay: number;
}

export const WAVES: SpawnGroup[][] = [
  [{ enemy: "runner", count: 8, gap: 1.1, delay: 0 }],
  [{ enemy: "runner", count: 10, gap: 0.9, delay: 0 }, { enemy: "tank", count: 1, gap: 1, delay: 9 }],
  [{ enemy: "flyer", count: 8, gap: 1.0, delay: 0 }, { enemy: "runner", count: 6, gap: 0.8, delay: 4 }],
  [{ enemy: "tank", count: 4, gap: 2.2, delay: 0 }, { enemy: "runner", count: 10, gap: 0.6, delay: 3 }],
  [{ enemy: "flyer", count: 12, gap: 0.7, delay: 0 }, { enemy: "tank", count: 3, gap: 2, delay: 5 }],
  [{ enemy: "runner", count: 18, gap: 0.45, delay: 0 }, { enemy: "flyer", count: 8, gap: 0.8, delay: 6 }],
  [{ enemy: "tank", count: 6, gap: 1.6, delay: 0 }, { enemy: "flyer", count: 10, gap: 0.7, delay: 4 }, { enemy: "runner", count: 10, gap: 0.5, delay: 9 }],
  [{ enemy: "flyer", count: 18, gap: 0.5, delay: 0 }, { enemy: "tank", count: 5, gap: 1.5, delay: 3 }],
  [{ enemy: "runner", count: 22, gap: 0.4, delay: 0 }, { enemy: "tank", count: 7, gap: 1.2, delay: 2 }, { enemy: "flyer", count: 12, gap: 0.6, delay: 8 }],
  [{ enemy: "boss", count: 1, gap: 1, delay: 0 }, { enemy: "runner", count: 14, gap: 0.7, delay: 2 }, { enemy: "flyer", count: 10, gap: 0.8, delay: 8 }],
];

/** Các nhóm quái của đợt `wave` (0-based) trên một bản đồ, đã đổi vai thành con cụ thể */
export const waveGroups = (map: { roster: Record<EnemyRole, EnemyKind> }, wave: number) =>
  WAVES[wave].map((g) => ({ ...g, kind: map.roster[g.enemy] }));

/** Máu quái nhân thêm theo đợt (đợt 1 = ×1) */
export const waveHpScale = (wave: number) => 1 + 0.14 * wave;

export interface DifficultyDef {
  name: string;
  /** Hệ số máu quái ở đợt đầu và đợt cuối (ở giữa tăng dần đều): Khó mở đầu vừa sức rồi gắt dần, để Pha Lê kịp có tác dụng */
  hp: [number, number];
  lives: number;
  /** Giây cho mỗi câu hỏi */
  answerTime: number;
}

export const DIFFICULTIES: Record<Difficulty, DifficultyDef> = {
  easy: { name: "Dễ", hp: [0.75, 0.6], lives: 20, answerTime: 60 },
  normal: { name: "Vừa", hp: [1, 1], lives: 15, answerTime: 40 },
  hard: { name: "Khó", hp: [1, 1.15], lives: 10, answerTime: 25 },
};

export const difficultyHp = (d: Difficulty, wave: number) => {
  const [a, b] = DIFFICULTIES[d].hp;
  return a + ((b - a) * wave) / (WAVES.length - 1);
};

export const ECONOMY = {
  startGold: 130,
  /** Vàng thưởng khi qua đợt n (0-based): base + per × n */
  waveBonusBase: 20,
  waveBonusPer: 4,
  sellRefund: 0.6,
  /** Pha Lê mỗi câu đúng, thưởng thêm khi đúng liền `streakEvery` câu */
  crystalPerCorrect: 1,
  streakEvery: 3,
  streakBonus: 1,
  /** Khiên Pha Lê: giá, mạng hồi, mỗi đợt mấy lần */
  shieldCost: 2,
  shieldLives: 3,
  /** Giây phải chờ sau câu sai */
  wrongCooldown: 5,
};

export type SkillKind = "meteor" | "freeze";

/** Kỹ năng anh hùng (GĐ 2): trả bằng Pha Lê, chỉ dùng khi đợt quái đang chạy */
export const SKILLS = {
  meteor: {
    name: "Mưa Thiên Thạch",
    desc: "Chọn chỗ trên đường: 3 thiên thạch rơi, nổ lan, xuyên nửa giáp.",
    cost: 3,
    cooldown: 25,
    count: 3,
    damage: 90,
    radius: 1.6,
    /** Phần giáp bị bỏ qua */
    pierce: 0.5,
    /** Giây từ lúc gọi tới viên đầu / giữa các viên */
    delay: 0.35,
    gap: 0.3,
    /** Các viên rơi lệch quanh điểm chọn */
    spread: 0.7,
  },
  freeze: {
    name: "Đóng Băng",
    desc: "Mọi quái đứng im 3 giây (trùm 1,5 giây).",
    cost: 2,
    cooldown: 30,
    duration: 3,
    bossDuration: 1.5,
  },
} as const;

/** Bước mô phỏng cố định (giây) */
export const DT = 1 / 30;
