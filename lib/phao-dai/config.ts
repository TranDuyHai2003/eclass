/**
 * Số liệu cân bằng của "Pháo Đài Pha Lê" (docs/ai-reviews/phao-dai/PLAN.md mục 2).
 * Chỉnh số ở đây; test cân bằng (tests/phao-dai-balance.test.ts) giữ cho game không quá dễ / quá khó.
 */

export type TowerKind = "cannon" | "tesla" | "frost";
export type EnemyKind = "wolf" | "golem" | "bat" | "boss";
export type Difficulty = "easy" | "normal" | "hard";

export interface TowerLevel {
  /** Vàng để xây (cấp 1) hoặc để nâng lên cấp này */
  gold: number;
  /** Pha Lê để nâng lên cấp này (cấp 1 = 0) */
  crystals: number;
  damage: number;
  /** Phát / giây */
  rate: number;
  range: number;
  /** Pháo: bán kính nổ lan */
  splash?: number;
  /** Sét: số quái giật lan (gồm quái đầu) */
  chain?: number;
  /** Băng: phần tốc độ bị giảm (0..1) và thời gian (s) */
  slow?: number;
  slowTime?: number;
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
      { gold: 60, crystals: 1, damage: 16, rate: 1.5, range: 3.2, chain: 3 },
      { gold: 90, crystals: 2, damage: 25, rate: 1.6, range: 3.4, chain: 4 },
    ],
  },
  frost: {
    kind: "frost",
    name: "Tháp Băng",
    desc: "Làm chậm quái, bắn cả quái bay.",
    air: true,
    levels: [
      { gold: 50, crystals: 0, damage: 5, rate: 1.0, range: 2.8, slow: 0.35, slowTime: 1.6 },
      { gold: 45, crystals: 1, damage: 8, rate: 1.1, range: 3.0, slow: 0.45, slowTime: 1.8 },
      { gold: 70, crystals: 2, damage: 12, rate: 1.2, range: 3.2, slow: 0.55, slowTime: 2.0 },
    ],
  },
};

export interface EnemyDef {
  kind: EnemyKind;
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
}

export const ENEMIES: Record<EnemyKind, EnemyDef> = {
  wolf: { kind: "wolf", name: "Sói Bóng Đêm", hp: 42, speed: 1.7, armor: 0, flying: false, gold: 4, leak: 1 },
  golem: { kind: "golem", name: "Golem Đá", hp: 170, speed: 0.72, armor: 4, flying: false, gold: 10, leak: 2 },
  bat: { kind: "bat", name: "Dơi Quỷ", hp: 34, speed: 1.35, armor: 0, flying: true, gold: 5, leak: 1 },
  boss: { kind: "boss", name: "Golem Dung Nham", hp: 1350, speed: 0.5, armor: 6, flying: false, gold: 120, leak: 10 },
};

/** Một nhóm quái trong đợt: `count` con, cách nhau `gap` giây, bắt đầu sau `delay` giây */
export interface SpawnGroup {
  enemy: EnemyKind;
  count: number;
  gap: number;
  delay: number;
}

export const WAVES: SpawnGroup[][] = [
  [{ enemy: "wolf", count: 8, gap: 1.1, delay: 0 }],
  [{ enemy: "wolf", count: 10, gap: 0.9, delay: 0 }, { enemy: "golem", count: 1, gap: 1, delay: 9 }],
  [{ enemy: "bat", count: 8, gap: 1.0, delay: 0 }, { enemy: "wolf", count: 6, gap: 0.8, delay: 4 }],
  [{ enemy: "golem", count: 4, gap: 2.2, delay: 0 }, { enemy: "wolf", count: 10, gap: 0.6, delay: 3 }],
  [{ enemy: "bat", count: 12, gap: 0.7, delay: 0 }, { enemy: "golem", count: 3, gap: 2, delay: 5 }],
  [{ enemy: "wolf", count: 18, gap: 0.45, delay: 0 }, { enemy: "bat", count: 8, gap: 0.8, delay: 6 }],
  [{ enemy: "golem", count: 6, gap: 1.6, delay: 0 }, { enemy: "bat", count: 10, gap: 0.7, delay: 4 }, { enemy: "wolf", count: 10, gap: 0.5, delay: 9 }],
  [{ enemy: "bat", count: 18, gap: 0.5, delay: 0 }, { enemy: "golem", count: 5, gap: 1.5, delay: 3 }],
  [{ enemy: "wolf", count: 22, gap: 0.4, delay: 0 }, { enemy: "golem", count: 7, gap: 1.2, delay: 2 }, { enemy: "bat", count: 12, gap: 0.6, delay: 8 }],
  [{ enemy: "boss", count: 1, gap: 1, delay: 0 }, { enemy: "wolf", count: 14, gap: 0.7, delay: 2 }, { enemy: "bat", count: 10, gap: 0.8, delay: 8 }],
];

/** Máu quái nhân thêm theo đợt (đợt 1 = ×1) */
export const waveHpScale = (wave: number) => 1 + 0.14 * wave;

export interface DifficultyDef {
  name: string;
  hp: number;
  lives: number;
  /** Giây cho mỗi câu hỏi */
  answerTime: number;
}

export const DIFFICULTIES: Record<Difficulty, DifficultyDef> = {
  easy: { name: "Dễ", hp: 0.8, lives: 20, answerTime: 60 },
  normal: { name: "Vừa", hp: 1, lives: 15, answerTime: 40 },
  hard: { name: "Khó", hp: 1.3, lives: 10, answerTime: 25 },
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
