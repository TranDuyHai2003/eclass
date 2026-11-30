/**
 * Bảng màu theo mùa của Làng Bến Mây (F0 khoá Xuân; Hè / Thu / Đông là khung để làm tiếp — cùng cấu trúc, đổi bằng LUT + uniform).
 * Một nguồn màu cho: địa hình + cỏ (paintTerrain / FieldGrass), trời vẽ (FarmSky), nước, đèn, sương + chỉnh màu (SceneAtmos), LUT.
 * Màu đỉnh của model (farm_kit.glb) nướng theo Xuân; mùa khác dịch sắc lá / hoa bằng dải sắc trong LUT (chọn dải, không nhuộm cả ảnh).
 */
export type Season = "spring" | "summer" | "autumn" | "winter";
export const SEASONS: Season[] = ["spring", "summer", "autumn", "winter"];
type V3 = [number, number, number];
export type HueBand = { h: number; w: number; shift: number; sat: number; val?: number };

export type SeasonLook = {
  name: { vi: string; en: string };
  /** địa hình vẽ tay (fx/paintTerrain TerrainPalette) */
  terrain: { gDeep: string; gMid: string; gSun: string; gDry: string; rCool: string; rWarm: string; rDark: string; rTop: string; sand: string; sandWet: string };
  /** đất làng (lối, sân chợ, ruộng, lòng ao) — màu đỉnh; "sand" của paintTerrain vẽ đè lối / sân */
  ground: { path: string; plaza: string; field: string; mud: string; bed: string };
  /** trời vẽ tay: thiên đỉnh → chân trời; mây tích trắng bồng, bụng mây lam tím, viền nắng vàng (cloudRim); núi xa phối cảnh khí quyển */
  sky: { zen: string; mid: string; hor: string; horSun: string; cloud: string; cloudShade: string; cloudRim: string; hills: string };
  /** hướng TỚI mặt trời (chưa chuẩn hoá) */
  sun: V3;
  sunCol: string;
  sunI: number;
  hemiSky: string;
  hemiGround: string;
  hemiI: number;
  water: { deep: string; shallow: string; foam: string; paddy: string };
  fog: { away: string; sunward: string; start: number; density: number; y0: number; height: number; max: number };
  grade: { shadow: V3; high: V3; lift: V3; vibrance: number; contrast: number };
  bands: HueBand[];
  /** richToon: biến thiên màu theo thế giới + chân sẫm + viền sáng trời */
  rich: { k: number; warm: V3; cool: V3; base: V3; rim: V3 };
  /** dải toon: [bóng, giữa, sáng] (nhân màu) */
  ramp: [V3, V3, V3];
};

const SPRING: SeasonLook = {
  name: { vi: "Xuân", en: "Spring" },
  // nhiều sắc lục (lục lam ở trũng, lục non nắng, lục ô liu khô) — tươi nhưng không gắt; đất nâu ấm
  // art bible §1: lục 3–4 tông (A9D86E · 7FBF4F · 5E9E45 · 3F7A3F) xen ô liu 8FA34A + lục lam 5FA88A — paintTerrain trộn theo nhiễu thế giới
  terrain: { gDeep: "#4f8a68", gMid: "#76ac52", gSun: "#a3cc6c", gDry: "#9aa654", rCool: "#8b89a4", rWarm: "#ae9c89", rDark: "#5d5972", rTop: "#d1c8b3", sand: "#e6d1a2", sandWet: "#bd9c70" },
  ground: { path: "#d6b98a", plaza: "#dfc79a", field: "#9a6a45", mud: "#7a5236", bed: "#5c6f5c" },
  sky: { zen: "#3e8fd6", mid: "#7fbde9", hor: "#bfe3f5", horSun: "#fbe9c8", cloud: "#ffffff", cloudShade: "#b9c3e3", cloudRim: "#fff1c9", hills: "#9fc2d9" },
  sun: [-0.42, 0.78, 0.46],
  sunCol: "#fff1d6",
  sunI: 2.55,
  hemiSky: "#d4e8ff",
  hemiGround: "#8fbf6a",
  hemiI: 1.2,
  water: { deep: "#3f8fa8", shallow: "#8fd6c8", foam: "#f5fcff", paddy: "#94cdc4" },
  // phối cảnh khí quyển rõ: lớp xa nhạt và lam hơn (đồi 30–50 m)
  fog: { away: "#bfe3f5", sunward: "#ffe4c4", start: 14, density: 0.012, y0: -0.5, height: 12, max: 0.6 },
  grade: { shadow: [0.93, 0.95, 1.09], high: [1.045, 1.0, 0.95], lift: [0.005, 0.005, 0.013], vibrance: 0.05, contrast: 0.06 },
  bands: [
    // lục: bớt gắt (không neon), lục vàng ngả nhẹ về lục ô liu
    { h: 90, w: 40, shift: 5, sat: 0.84, val: 0.98 },
    { h: 140, w: 35, shift: -4, sat: 0.9 },
    { h: 335, w: 30, shift: 0, sat: 1.05 },
    { h: 215, w: 30, shift: 0, sat: 1.03 },
    { h: 30, w: 22, shift: 0, sat: 1.03 },
  ],
  rich: { k: 0.32, warm: [1.04, 1.02, 0.94], cool: [0.95, 0.99, 1.04], base: [0.84, 0.87, 0.98], rim: [0.2, 0.22, 0.25] },
  // bóng = trắng × lam tím 6E74B8 ~30 % (không đen) → giữa → sáng
  ramp: [[0.66, 0.68, 0.86], [0.9, 0.9, 0.96], [1, 1, 1]],
};

/** Hè: nắng gắt hơn, lục đậm, trời lam sâu */
const SUMMER: SeasonLook = {
  ...SPRING,
  name: { vi: "Hè", en: "Summer" },
  terrain: { ...SPRING.terrain, gDeep: "#3f8a52", gMid: "#6fb04c", gSun: "#a9c95a" },
  sky: { ...SPRING.sky, zen: "#2a73d0", mid: "#62aaee", hor: "#cfe8f6" },
  sun: [-0.3, 0.88, 0.36],
  sunI: 2.8,
  grade: { ...SPRING.grade, contrast: 0.08, vibrance: 0.16 },
  bands: [
    { h: 95, w: 40, shift: 6, sat: 1.08, val: 0.97 },
    { h: 335, w: 30, shift: -10, sat: 0.9 },
  ],
};

/** Thu: lục → cam đỏ (dải sắc), nắng xiên ấm */
const AUTUMN: SeasonLook = {
  ...SPRING,
  name: { vi: "Thu", en: "Autumn" },
  terrain: { ...SPRING.terrain, gDeep: "#6f8a4a", gMid: "#b0a44e", gSun: "#d9b25a", gDry: "#d9a86a" },
  sky: { ...SPRING.sky, hor: "#f2e2cc", horSun: "#ffd2a0" },
  sun: [-0.62, 0.5, 0.6],
  sunCol: "#ffe2bc",
  fog: { ...SPRING.fog, away: "#d8c9c0", sunward: "#ffd1a0" },
  grade: { shadow: [0.94, 0.94, 1.06], high: [1.07, 1.0, 0.92], lift: [0.006, 0.004, 0.008], vibrance: 0.12, contrast: 0.07 },
  bands: [
    { h: 100, w: 55, shift: -62, sat: 1.12 },
    { h: 150, w: 35, shift: -40, sat: 0.95 },
    { h: 335, w: 30, shift: 22, sat: 1.0 },
  ],
};

/** Đông: lục → xám lam nhạt, trời trắng sữa (tuyết làm sau: lớp phủ trắng theo pháp tuyến) */
const WINTER: SeasonLook = {
  ...SPRING,
  name: { vi: "Đông", en: "Winter" },
  terrain: { ...SPRING.terrain, gDeep: "#7f9aa0", gMid: "#a9bcb8", gSun: "#d6dfdc", gDry: "#d4d2c6" },
  sky: { ...SPRING.sky, zen: "#6f95c8", mid: "#a9c6e6", hor: "#eef3f6", horSun: "#fbefe2" },
  sun: [-0.5, 0.42, 0.62],
  sunI: 2.2,
  fog: { ...SPRING.fog, away: "#dde6ee", sunward: "#f6ede2", density: 0.014 },
  grade: { shadow: [0.92, 0.96, 1.1], high: [1.02, 1.01, 1.0], lift: [0.008, 0.009, 0.014], vibrance: 0.02, contrast: 0.04 },
  bands: [
    { h: 100, w: 60, shift: 60, sat: 0.35, val: 1.08 },
    { h: 335, w: 30, shift: 0, sat: 0.4, val: 1.1 },
  ],
};

export const SEASON_LOOK: Record<Season, SeasonLook> = { spring: SPRING, summer: SUMMER, autumn: AUTUMN, winter: WINTER };

/** sRGB hex → tuyến tính */
export function hexLin(h: string): V3 {
  const c = h.replace("#", "");
  return [0, 2, 4].map((i) => {
    const x = parseInt(c.slice(i, i + 2), 16) / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  }) as V3;
}

/** giờ trong ngày cho ảnh khoá phong cách: sáng trong (mặc định) / giờ vàng buổi chiều (nắng xiên ấm, bóng dài lam tím) */
export type FarmTime = "morning" | "golden";
export function withTime(L: SeasonLook, t: FarmTime): SeasonLook {
  if (t === "morning") return L;
  return {
    ...L,
    sky: { ...L.sky, zen: "#5b86c9", mid: "#9ab4d8", hor: "#f7d9a6", horSun: "#ffc98a", cloud: "#fff4e2", cloudShade: "#c7a9c9", cloudRim: "#ffc870", hills: "#b0aecb" },
    sun: [-0.78, 0.3, 0.56],
    sunCol: "#ffd29a",
    sunI: 2.45,
    hemiSky: "#c6d0ee",
    hemiGround: "#a9b86a",
    hemiI: 1.05,
    fog: { ...L.fog, away: "#c8c4dc", sunward: "#ffcf98", density: 0.011, max: 0.6 },
    grade: { shadow: [0.93, 0.91, 1.1], high: [1.08, 1.0, 0.9], lift: [0.006, 0.004, 0.012], vibrance: 0.08, contrast: 0.07 },
    ramp: [[0.68, 0.64, 0.84], [0.92, 0.88, 0.94], [1, 1, 1]],
    water: { ...L.water, deep: "#3a7fa8", shallow: "#9fd2c4", paddy: "#a8c6c0" },
  };
}

// ───────── F1: ngày / đêm liên tục (đồng hồ game: phút kể từ 0:00, qua nửa đêm vẫn đếm tiếp tới 26:00) ─────────
/** mốc nhìn theo giờ; giữa hai mốc nội suy mượt (màu sRGB hex, hướng nắng chuẩn hoá lại) */
export type LookKey = {
  at: number;
  sky?: Partial<SeasonLook["sky"]>;
  sun: V3;
  sunCol: string;
  sunI: number;
  hemiSky: string;
  hemiGround: string;
  hemiI: number;
  fog?: Partial<SeasonLook["fog"]>;
  grade?: SeasonLook["grade"];
  ramp?: SeasonLook["ramp"];
  water?: Partial<SeasonLook["water"]>;
  /** độ sáng đèn lồng (0 ngày → 1 đêm) */
  glow: number;
  /** sao trên trời (0…1) */
  stars: number;
};
/** đêm: lam chàm dịu (không đen kịt — trẻ vẫn đọc được ô ruộng), trăng lạnh làm "nắng", đèn lồng dẫn mắt */
const NIGHT: Omit<LookKey, "at"> = {
  sky: { zen: "#0e1838", mid: "#1d2a58", hor: "#3b4a7e", horSun: "#4a5288", cloud: "#5a6aa0", cloudShade: "#2a3266", cloudRim: "#8fa2e0", hills: "#26305a" },
  sun: [0.35, 0.78, -0.45],
  sunCol: "#a8b8ff",
  sunI: 0.62,
  hemiSky: "#5464a8",
  hemiGround: "#2c3450",
  hemiI: 0.95,
  fog: { away: "#33406e", sunward: "#3c4a80", density: 0.012 },
  grade: { shadow: [0.9, 0.95, 1.14], high: [0.98, 1.0, 1.06], lift: [0.008, 0.01, 0.02], vibrance: 0.0, contrast: 0.04 },
  ramp: [[0.62, 0.66, 0.9], [0.86, 0.88, 0.98], [1, 1, 1]],
  water: { deep: "#1f3a6a", shallow: "#3f6f98", paddy: "#3a5a80" },
  glow: 1,
  stars: 1,
};
/** mốc: đêm · bình minh 6:15 · sáng 8:00 (nắng đông) · trưa · chiều 15:30 (= ảnh "sáng" của F0) · giờ vàng 17:30 · giờ lam 19:30 · đêm 21:30 */
export function lookKeys(L: SeasonLook): LookKey[] {
  const G = withTime(L, "golden");
  const day = (at: number, sun: V3, sunI: number): LookKey => ({ at, sun, sunCol: L.sunCol, sunI, hemiSky: L.hemiSky, hemiGround: L.hemiGround, hemiI: L.hemiI, glow: 0, stars: 0 });
  return [
    { at: 0, ...NIGHT },
    { at: 300, ...NIGHT },
    {
      at: 375,
      sky: { zen: "#4f74b8", mid: "#a6add6", hor: "#f6c9a8", horSun: "#ffb98a", cloud: "#fff0e6", cloudShade: "#b9a2c8", cloudRim: "#ffbe8a", hills: "#a8a6c8" },
      sun: [0.86, 0.16, 0.42],
      sunCol: "#ffc9a0",
      sunI: 1.5,
      hemiSky: "#b8c0e6",
      hemiGround: "#8a9a70",
      hemiI: 0.95,
      fog: { away: "#c8bcd8", sunward: "#ffc9a0", density: 0.013 },
      grade: G.grade,
      ramp: G.ramp,
      water: G.water,
      glow: 0.35,
      stars: 0,
    },
    day(480, [0.52, 0.66, 0.48], L.sunI * 0.95),
    day(720, [0.12, 0.92, 0.36], L.sunI),
    day(930, [-0.42, 0.78, 0.46], L.sunI),
    { at: 1050, sky: G.sky, sun: G.sun, sunCol: G.sunCol, sunI: G.sunI, hemiSky: G.hemiSky, hemiGround: G.hemiGround, hemiI: G.hemiI, fog: G.fog, grade: G.grade, ramp: G.ramp, water: G.water, glow: 0.15, stars: 0 },
    {
      at: 1170,
      sky: { zen: "#2c3a78", mid: "#6a6aa8", hor: "#e2a8a0", horSun: "#ffa888", cloud: "#e8c8d8", cloudShade: "#6a5a96", cloudRim: "#ff9a78", hills: "#5e5e92" },
      sun: [-0.9, 0.08, 0.42],
      sunCol: "#ffae88",
      sunI: 0.75,
      hemiSky: "#7480c0",
      hemiGround: "#4a5468",
      hemiI: 1.0,
      fog: { away: "#8a84b8", sunward: "#e8a090", density: 0.012 },
      grade: { shadow: [0.9, 0.92, 1.14], high: [1.06, 0.98, 0.94], lift: [0.008, 0.006, 0.018], vibrance: 0.04, contrast: 0.05 },
      ramp: [[0.64, 0.62, 0.88], [0.88, 0.86, 0.96], [1, 1, 1]],
      water: { deep: "#2f4f88", shallow: "#7f8fb8", paddy: "#8a90b8" },
      glow: 0.8,
      stars: 0.25,
    },
    { at: 1290, ...NIGHT },
    { at: 1600, ...NIGHT },
  ];
}
const hex2 = (h: string): V3 => {
  const c = h.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16) / 255) as V3;
};
const toHex = (c: V3) =>
  "#" +
  c
    .map((v) =>
      Math.round(Math.min(1, Math.max(0, v)) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("");
export const lerpHex = (a: string, b: string, t: number) => {
  const x = hex2(a);
  const y = hex2(b);
  return toHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
};
const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
function lerpRec<T extends object>(a: T, b: T, t: number): T {
  const o: Record<string, unknown> = {};
  const A = a as Record<string, unknown>;
  const B = b as Record<string, unknown>;
  for (const k of Object.keys(A)) {
    const x = A[k];
    const y = B[k];
    o[k] = typeof x === "string" && typeof y === "string" && x.startsWith("#") ? lerpHex(x, y, t) : typeof x === "number" && typeof y === "number" ? x + (y - x) * t : t < 0.5 ? x : y;
  }
  return o as T;
}
export type TimedLook = SeasonLook & { glow: number; stars: number };
/** nhìn của mùa ở giờ `min` (phút từ 0:00, có thể > 1440 sau nửa đêm) — nội suy eased giữa hai mốc */
export function farmLook(L: SeasonLook, min: number): TimedLook {
  const keys = lookKeys(L);
  const m = Math.min(keys[keys.length - 1].at, Math.max(0, min));
  let i = 0;
  while (i < keys.length - 2 && keys[i + 1].at <= m) i++;
  const a = keys[i];
  const b = keys[i + 1];
  const r = Math.min(1, Math.max(0, (m - a.at) / Math.max(1, b.at - a.at)));
  const t = r * r * (3 - 2 * r);
  const full = (k: LookKey): SeasonLook => ({
    ...L,
    sky: { ...L.sky, ...k.sky },
    sun: k.sun,
    sunCol: k.sunCol,
    sunI: k.sunI,
    hemiSky: k.hemiSky,
    hemiGround: k.hemiGround,
    hemiI: k.hemiI,
    fog: { ...L.fog, ...k.fog },
    grade: k.grade ?? L.grade,
    ramp: k.ramp ?? L.ramp,
    water: { ...L.water, ...k.water },
  });
  const A = full(a);
  const B = full(b);
  const sun = lerp3(A.sun, B.sun, t);
  const n = Math.hypot(...sun) || 1;
  return {
    ...A,
    sky: lerpRec(A.sky, B.sky, t),
    sun: [sun[0] / n, sun[1] / n, sun[2] / n],
    sunCol: lerpHex(A.sunCol, B.sunCol, t),
    sunI: A.sunI + (B.sunI - A.sunI) * t,
    hemiSky: lerpHex(A.hemiSky, B.hemiSky, t),
    hemiGround: lerpHex(A.hemiGround, B.hemiGround, t),
    hemiI: A.hemiI + (B.hemiI - A.hemiI) * t,
    fog: lerpRec(A.fog, B.fog, t),
    grade: { shadow: lerp3(A.grade.shadow, B.grade.shadow, t), high: lerp3(A.grade.high, B.grade.high, t), lift: lerp3(A.grade.lift, B.grade.lift, t), vibrance: A.grade.vibrance + (B.grade.vibrance - A.grade.vibrance) * t, contrast: A.grade.contrast + (B.grade.contrast - A.grade.contrast) * t },
    ramp: [lerp3(A.ramp[0], B.ramp[0], t), lerp3(A.ramp[1], B.ramp[1], t), lerp3(A.ramp[2], B.ramp[2], t)],
    water: lerpRec(A.water, B.water, t),
    glow: a.glow + (b.glow - a.glow) * t,
    stars: a.stars + (b.stars - a.stars) * t,
  };
}
