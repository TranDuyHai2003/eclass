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
  /** Phần giáp bị bỏ qua (0..1) */
  pierce?: number;
  /** Làm choáng mục tiêu (giây; trùm chỉ chịu một phần ba) */
  stun?: number;
  /** Nỏ: bắn mấy con một lúc */
  multi?: number;
  /** Băng: mỗi phát trúng mọi quái trong tầm */
  aura?: boolean;
  /** Băng: cứ phát thứ `freezeEvery` thì đóng băng cả tốp `freezeTime` giây */
  freezeEvery?: number;
  freezeTime?: number;
  /** Vạc Độc: quái trong vũng mất hết giáp và chịu thêm bấy nhiêu phần sát thương */
  weaken?: number;
  /** Vạc Độc: quái chết trong vũng rơi thêm bấy nhiêu phần vàng */
  loot?: number;
  /** Trại Lính: mỗi nhát trúng thêm mấy con đứng sát; phần máu hồi mỗi giây ngay cả khi đang đánh */
  sweep?: number;
  mend?: number;
}

/** Hướng chuyên sâu ở cấp 4 (PLAN-gameplay mục 2) */
export interface TowerBranch {
  name: string;
  desc: string;
  stats: TowerLevel;
}

export interface TowerDef {
  kind: TowerKind;
  name: string;
  desc: string;
  /** Bắn được quái bay không */
  air: boolean;
  levels: [TowerLevel, TowerLevel, TowerLevel];
  /** Cấp 4: chọn một trong hai hướng */
  branches: [TowerBranch, TowerBranch];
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
    branches: [
      { name: "Hoả Long", desc: "Đạn rất to, để lại lửa cháy trên đường.", stats: { gold: 90, crystals: 3, damage: 100, rate: 0.8, range: 4.1, splash: 1.8, poison: 26, poisonTime: 2.6 } },
      { name: "Liên Thanh", desc: "Bắn dồn dập, phát nào cũng nổ lan.", stats: { gold: 90, crystals: 3, damage: 50, rate: 2.2, range: 4.1, splash: 1.15 } },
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
    branches: [
      { name: "Bão Sấm", desc: "Tia sét giật lan tới 8 quái.", stats: { gold: 90, crystals: 3, damage: 29, rate: 1.7, range: 3.6, chain: 8 } },
      { name: "Thiên Lôi", desc: "Một tia cực mạnh, xuyên nửa giáp, làm choáng.", stats: { gold: 90, crystals: 3, damage: 130, rate: 0.85, range: 4, chain: 1, stun: 0.7, pierce: 0.5 } },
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
    branches: [
      { name: "Bão Tuyết", desc: "Làm chậm mọi quái trong tầm cùng lúc.", stats: { gold: 90, crystals: 3, damage: 16, rate: 1.5, range: 3.4, aura: true, slow: 0.6, slowTime: 1.4 } },
      { name: "Tim Băng", desc: "Cứ phát thứ tư đóng băng cả tốp quái.", stats: { gold: 90, crystals: 3, damage: 36, rate: 1.3, range: 3.4, splash: 1.4, slow: 0.6, slowTime: 2, freezeEvery: 4, freezeTime: 0.9 } },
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
    branches: [
      { name: "Nỏ Công Thành", desc: "Tầm rất xa, mũi tên lớn xuyên mọi lớp giáp.", stats: { gold: 90, crystals: 3, damage: 88, rate: 1.05, range: 5.4, pierce: 1 } },
      { name: "Mưa Tên", desc: "Bắn ba quái cùng một lúc.", stats: { gold: 90, crystals: 3, damage: 27, rate: 1.9, range: 4.2, multi: 3 } },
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
    branches: [
      { name: "Axit", desc: "Quái trong vũng mất hết giáp, chịu thêm 25% sát thương.", stats: { gold: 90, crystals: 3, damage: 20, rate: 0.62, range: 3.7, splash: 1.55, poison: 54, poisonTime: 4, weaken: 0.25 } },
      { name: "Vạc Vàng", desc: "Quái chết trong vũng rơi thêm 60% vàng.", stats: { gold: 90, crystals: 3, damage: 24, rate: 0.66, range: 3.7, splash: 1.5, poison: 58, poisonTime: 4, loot: 0.6 } },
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
    branches: [
      { name: "Thánh Kỵ", desc: "Giáp vàng rất trâu, vừa đánh vừa hồi máu.", stats: { gold: 90, crystals: 3, damage: 36, rate: 1.2, range: 3, soldierHp: 470, respawn: 8, mend: 0.03 } },
      { name: "Cuồng Chiến", desc: "Rìu quét trúng ba quái một nhát, gọi lại rất nhanh.", stats: { gold: 90, crystals: 3, damage: 46, rate: 1.35, range: 3, soldierHp: 310, respawn: 4.5, sweep: 2 } },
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

/** Tinh Anh: to hơn, trâu hơn, mỗi vai một mánh (runner: cả bầy nhanh hơn; tank: khiên chặn phát đầu; flyer: chết thì tách ba) */
export const ELITE = {
  hp: 3,
  gold: 3,
  haste: 0.2,
  hasteRadius: 2.2,
  ward: 10,
  split: 3,
  names: { runner: "Thủ Lĩnh", tank: "Khiên Đá", flyer: "Tách Bầy", boss: "" } as Record<EnemyRole, string>,
  desc: { runner: "cả bầy chạy nhanh hơn", tank: "khiên chặn 10 phát đầu", flyer: "hạ xong tách thành ba", boss: "" } as Record<EnemyRole, string>,
};

export type BossCast = "charge" | "heal" | "hurl";
/** Chiêu của trùm: gồng `windup` giây rồi mới ra; Đóng Băng trúng lúc gồng thì hỏng chiêu */
export const BOSS_SKILLS = {
  boar: { cast: "charge", name: "Húc", tip: "Đóng Băng lúc nó gồng để chặn cú húc", windup: 1.2, at: [0.7, 0.35], speed: 3.2, dur: 1.7, trample: 60 },
  stag: { cast: "heal", name: "Lời Ru Sương", tip: "Nó hồi máu cho quái đứng quanh", windup: 1.3, every: 9, radius: 3.4, heal: 0.18, self: 0.015 },
  lavaGolem: { cast: "hurl", name: "Ném Đá Lửa", tip: "Chạm vào tháp đang cháy để dập lửa", windup: 1.1, every: 8, radius: 6, fly: 0.7, stun: 5 },
} as const;
export const bossSkill = (k: EnemyKind) => (BOSS_SKILLS as Partial<Record<EnemyKind, (typeof BOSS_SKILLS)[keyof typeof BOSS_SKILLS]>>)[k];

export const isBoss = (k: EnemyKind) => ENEMIES[k].role === "boss";

/** Một nhóm quái trong đợt: `count` con, cách nhau `gap` giây, bắt đầu sau `delay` giây */
export interface SpawnGroup {
  enemy: EnemyRole;
  count: number;
  gap: number;
  delay: number;
  elite?: boolean;
}

/** Bộ đợt của Thung Lũng; bản đồ khác có bộ riêng ở map.ts (`waves`), cùng số đợt */
export const WAVES: SpawnGroup[][] = [
  [{ enemy: "runner", count: 8, gap: 1.1, delay: 0 }],
  [{ enemy: "runner", count: 10, gap: 0.9, delay: 0 }, { enemy: "tank", count: 1, gap: 1, delay: 9 }],
  [{ enemy: "flyer", count: 8, gap: 1.0, delay: 0 }, { enemy: "runner", count: 6, gap: 0.8, delay: 4 }],
  [{ enemy: "tank", count: 4, gap: 2.2, delay: 0 }, { enemy: "runner", count: 10, gap: 0.6, delay: 3 }],
  [{ enemy: "runner", count: 12, gap: 0.6, delay: 0 }, { enemy: "runner", count: 1, gap: 1, delay: 1.5, elite: true }, { enemy: "flyer", count: 6, gap: 0.8, delay: 6 }],
  [{ enemy: "runner", count: 18, gap: 0.45, delay: 0 }, { enemy: "flyer", count: 8, gap: 0.8, delay: 6 }],
  [{ enemy: "tank", count: 6, gap: 1.6, delay: 0 }, { enemy: "flyer", count: 10, gap: 0.7, delay: 4 }, { enemy: "runner", count: 10, gap: 0.5, delay: 9 }],
  [{ enemy: "flyer", count: 14, gap: 0.5, delay: 0 }, { enemy: "flyer", count: 1, gap: 1, delay: 3, elite: true }, { enemy: "tank", count: 5, gap: 1.5, delay: 3 }],
  [{ enemy: "runner", count: 22, gap: 0.4, delay: 0 }, { enemy: "tank", count: 7, gap: 1.2, delay: 2 }, { enemy: "flyer", count: 12, gap: 0.6, delay: 8 }],
  [{ enemy: "boss", count: 1, gap: 1, delay: 0 }, { enemy: "runner", count: 14, gap: 0.7, delay: 2 }, { enemy: "flyer", count: 10, gap: 0.8, delay: 8 }],
];

/** Các nhóm quái của đợt `wave` (0-based) trên một bản đồ, đã đổi vai thành con cụ thể */
export const waveGroups = (map: { roster: Record<EnemyRole, EnemyKind>; waves?: SpawnGroup[][] }, wave: number) =>
  (wave < WAVES.length ? (map.waves ?? WAVES)[wave] : endlessWave(wave)).map((g) => ({ ...g, kind: map.roster[g.enemy] }));

/** Vô Tận: cứ 5 đợt một trùm, còn lại xoay vòng ba kiểu đợt, đông dần tới một mức rồi chỉ trâu thêm (giữ số quái trên màn vừa sức máy yếu) */
export function endlessWave(wave: number): SpawnGroup[] {
  const n = wave - WAVES.length;
  const more = Math.min(1.5, 1 + n * 0.05);
  const c = (k: number) => Math.round(k * more);
  if (n % 5 === 4)
    return [{ enemy: "boss", count: n >= 14 ? 2 : 1, gap: 12, delay: 0 }, { enemy: "runner", count: c(14), gap: 0.6, delay: 2 }, { enemy: "tank", count: c(4), gap: 1.5, delay: 6 }];
  const kinds: SpawnGroup[][] = [
    [{ enemy: "runner", count: c(20), gap: 0.4, delay: 0 }, { enemy: "runner", count: 2, gap: 5, delay: 2, elite: true }, { enemy: "flyer", count: c(8), gap: 0.7, delay: 5 }],
    [{ enemy: "tank", count: c(7), gap: 1.2, delay: 0 }, { enemy: "tank", count: 2, gap: 4, delay: 3, elite: true }, { enemy: "runner", count: c(10), gap: 0.5, delay: 6 }],
    [{ enemy: "flyer", count: c(14), gap: 0.5, delay: 0 }, { enemy: "flyer", count: 2, gap: 4, delay: 2, elite: true }, { enemy: "tank", count: c(4), gap: 1.4, delay: 4 }],
  ];
  return kinds[n % 3];
}

/** Máu quái nhân thêm theo đợt (đợt 1 = ×1) */
export const waveHpScale = (wave: number) => (1 + 0.14 * wave) * Math.pow(1.09, Math.max(0, wave - WAVES.length + 1));

export interface DifficultyDef {
  name: string;
  /** Hệ số máu quái ở đợt đầu và đợt cuối (ở giữa tăng dần đều): Khó mở đầu vừa sức rồi gắt dần, để Pha Lê kịp có tác dụng */
  hp: [number, number];
  lives: number;
  /** Giây cho mỗi câu hỏi */
  answerTime: number;
}

export const DIFFICULTIES: Record<Difficulty, DifficultyDef> = {
  easy: { name: "Dễ", hp: [0.72, 0.48], lives: 20, answerTime: 60 },
  normal: { name: "Vừa", hp: [1, 1], lives: 15, answerTime: 40 },
  hard: { name: "Khó", hp: [1, 1.22], lives: 10, answerTime: 25 },
};

export const difficultyHp = (d: Difficulty, wave: number) => {
  const [a, b] = DIFFICULTIES[d].hp;
  return a + ((b - a) * Math.min(wave, WAVES.length - 1)) / (WAVES.length - 1);
};

export const ECONOMY = {
  startGold: 130,
  /** Vàng thưởng khi qua đợt n (0-based): base + per × n */
  waveBonusBase: 20,
  waveBonusPer: 7,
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
  /** Gọi sớm đợt kế: vàng mỗi quái còn trên đường, tối thiểu / tối đa */
  earlyPer: 3,
  earlyMin: 8,
  earlyMax: 36,
};

/** Phước Lành: chọn một lá sau các đợt ở PERK_WAVES (Vô Tận: cứ ba đợt một lần) */
export type PerkId =
  | "gold" | "streak" | "powder" | "sight" | "chill" | "range" | "haste" | "steel" | "bounty" | "meteor" | "hourglass" | "heart" | "interest" | "execute";
export interface PerkDef {
  id: PerkId;
  name: string;
  desc: string;
  /** Phần tăng (nghĩa tuỳ lá) */
  v: number;
}
const perk = (id: PerkId, name: string, desc: string, v: number): [PerkId, PerkDef] => [id, { id, name, desc, v }];
export const PERKS = Object.fromEntries([
  perk("gold", "Kho Báu", "Nhận ngay 130 vàng.", 130),
  perk("streak", "Trí Tuệ", "Đúng liền 2 câu là được thưởng thêm 1 Pha Lê (bình thường phải 3 câu).", 2),
  perk("powder", "Thuốc Súng", "Pháo Đá và Vạc Độc mạnh thêm 25%.", 0.25),
  perk("sight", "Tinh Nhãn", "Tháp Nỏ và Tháp Sét mạnh thêm 25%.", 0.25),
  perk("chill", "Gió Bấc", "Quái bị chậm lâu gấp rưỡi và chịu thêm 12% sát thương khi đang chậm.", 0.12),
  perk("range", "Mắt Đại Bàng", "Mọi tháp bắn xa thêm 12%.", 0.12),
  perk("haste", "Trống Trận", "Mọi tháp bắn nhanh thêm 12%.", 0.12),
  perk("steel", "Thép Tôi", "Lính nhiều máu và đánh đau thêm 40%.", 0.4),
  perk("bounty", "Săn Thưởng", "Hạ quái được thêm 25% vàng.", 0.25),
  perk("meteor", "Sao Băng", "Mưa Thiên Thạch rơi thêm 2 viên.", 2),
  perk("hourglass", "Đồng Hồ Cát", "Kỹ năng hồi nhanh hơn 35% và rẻ hơn 1 Pha Lê.", 0.35),
  perk("heart", "Trái Tim Pha Lê", "Thêm 4 mạng, cả mức tối đa.", 4),
  perk("interest", "Lợi Tức", "Sau mỗi đợt nhận thêm 12% vàng đang có, nhiều nhất 45.", 0.12),
  perk("execute", "Kết Liễu", "Quái thường còn dưới 12% máu thì gục luôn.", 0.12),
]) as Record<PerkId, PerkDef>;
export const PERK_IDS = Object.keys(PERKS) as PerkId[];
/** Có Phước Lành sau khi qua đợt `wave` (1-based) */
export const perkAfter = (wave: number) => wave % 3 === 0;
/** Câu đúng (kể từ lần chọn trước) để mở lá thứ ba */
export const PERK_NEED = 2;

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
