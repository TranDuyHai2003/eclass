/**
 * Quần đảo Mạch Nguồn — hằng số, vật phẩm, công thức của lõi mô phỏng nhà máy (docs/ai-reviews/factory-map/PLAN.md).
 * Thuần TypeScript, không phụ thuộc three / React: dùng chung cho Web Worker, luồng chính (dự phòng), test và sau này máy chủ phòng.
 * Mọi đại lượng là SỐ NGUYÊN (tick, đơn vị con của ô, số món, watt, đơn vị công) → tất định, phát lại được.
 *
 * Bộ luật (`ruleset`): 1 = giai đoạn 0 (màn 1–3 + replay cũ, kết quả / băm giữ nguyên từng bit); 2 = giai đoạn 1
 * (tay gắp, hầm / cầu, điện, bộ chia ưu tiên / lọc, nguồn xung, bến theo vé, công thức hai đầu vào, đồng sản phẩm, băng nhanh, địa hình).
 */

/** nhịp mô phỏng cố định (tick / giây) — độc lập FPS hiển thị */
export const TPS = 20;
export const TICK_MS = 1000 / TPS;
/** một ô băng dài SUB đơn vị con */
export const SUB = 120;
/** khoảng cách tối thiểu giữa hai món trên băng (đơn vị con) → SUB / GAP = 4 món mỗi ô */
export const GAP = 30;
/** tốc độ băng (đơn vị con / tick) → 1 ô / giây */
export const BELT_SPEED = 6;
/** băng nhanh (bộ luật 2, `p0 = 1` của băng): 1 ô / 12 tick → 400 món / phút */
export const BELT_FAST_SPEED = 10;
/** tốc độ theo bậc băng (p0 của băng ở bộ luật 2) */
export const BELT_SPEEDS = [BELT_SPEED, BELT_FAST_SPEED] as const;
/** công suất băng (món / phút) = tốc độ / khoảng cách */
export const BELT_PER_MIN = (BELT_SPEED * TPS * 60) / GAP;
/** đầu ra tối đa máy giữ trước khi dừng (đầu ra đầy) — mỗi loại đầu ra */
export const OUT_CAP = 2;
/** đầu vào tối đa máy giữ cho mỗi nguyên liệu = IN_MULT × lượng cần mỗi mẻ */
export const IN_MULT = 2;
/** kho đệm mặc định */
export const CHEST_CAP = 24;

/** hướng: 0 Đông (+x), 1 Nam (+y), 2 Tây (−x), 3 Bắc (−y) — lưới y hướng xuống (khớp trục z của thế giới 3D) */
export type Dir = 0 | 1 | 2 | 3;
export const DX = [1, 0, -1, 0] as const;
export const DY = [0, 1, 0, -1] as const;
export const opposite = (d: number) => ((d + 2) & 3) as Dir;
export const rotCW = (d: number) => ((d + 1) & 3) as Dir;
/** hướng từ ô a tới ô kề b (−1 nếu không kề) */
export function dirBetween(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  for (let d = 0; d < 4; d++) if (DX[d] === dx && DY[d] === dy) return d;
  return -1;
}

/** loại thực thể (một ô mỗi thực thể; cặp hầm / cầu = hai thực thể nối nhau) */
export const KIND = {
  EMPTY: 0,
  /** băng: p0 = bậc tốc độ (bộ luật 2: 0 thường, 1 nhanh) */
  BELT: 1,
  /** bộ chia: nhận từ phía sau, chia cho trái / trước / phải. Bộ luật 2: p0 = chế độ (SPLIT_MODE), p1 = cấu hình */
  SPLIT: 2,
  /** nguồn: mỗi p1 món / GIỜ nhả một món p0 ra phía trước. Bộ luật 2: p2 = lịch xung + 1 (0 = nguồn đều) */
  SOURCE: 3,
  /** máy theo công thức p0 */
  MACHINE: 4,
  /** kho đệm (FIFO, sức chứa p0), nhả ra phía trước */
  CHEST: 5,
  /** bến / hợp đồng: nhận mọi phía, p0 = món nhận (0 = mọi món), p1 = nhãn. Bộ luật 2: p2 = lịch vé + 1 (0 = luôn nhận) */
  SINK: 6,
  /** tay gắp (bộ luật 2): ô bản lề, dir chỉ về đích thả. p0 = biến thể (INS), p1 = món lọc */
  INSERTER: 7,
  /** miệng Hầm đá (bộ luật 2): p0 = vai (0 vào, 1 ra), p1 = ô đầu kia, p2 = d (khoảng cách tâm) */
  TUNNEL: 8,
  /** miệng Cầu guồng (bộ luật 2): như hầm */
  BRIDGE: 9,
  /** Cột Sứ (bộ luật 2) */
  POLE: 10,
  /** nguồn điện (bộ luật 2): p0 = watt cấp tối đa (80 Trạm Gió Vòm, 40 Guồng Máng) */
  GEN: 11,
  // ── bộ luật 3 (rs3 — cờ trên bộ luật 2, Giai đoạn 2 · B3): lưu chất + mạch logic. Bộ luật 1 / 2 từ chối các loại này ("ruleset") ──
  /** ống: nối 4 phía với ống / bể kề → một MẠNG = một bể chung (mức đều). p0 = 0 */
  PIPE: 12,
  /** bơm: hút từ ô SAU (mạng ống, hoặc ô nước = cửa lấy nước theo triều) đẩy sang ô TRƯỚC (mạng ống / bến lưu chất) */
  PUMP: 13,
  /** bể chứa: thuộc mạng như ống, sức chứa p0 (đơn vị lưu chất) */
  TANK: 14,
  /** van tràn: một chiều sau → trước, chỉ cho qua phần mạng sau VƯỢT ngưỡng p1 % (ưu tiên làm đầy mạng sau trước) */
  VALVE: 15,
  /** cảm biến (mạch logic): đọc ô TRƯỚC — p0 = đại lượng (SENSE), p1 = ngưỡng; xuất 0/1 sang ô SAU */
  SENSOR: 16,
  /** cổng logic: p0 = phép (GATE); nhận tín hiệu từ các ô logic kề TRỎ vào nó, xuất ra ô trước — điều khiển bơm / van / bộ chia / tay gắp ở ô đó */
  GATE: 17,
  // ── bộ luật 4 (rs4 — cờ trên bộ luật 2, Giai đoạn 2 · B4): ĐƯỜNG THUỶ — luồng, bến sà lan, đèn tín hiệu, sà lan. Đặt TRÊN Ô NƯỚC ──
  /** luồng nước: p0 = 0 hai chiều, 1 MỘT CHIỀU theo dir (ra chỉ theo dir, không vào ngược đầu — như băng) */
  LANE: 18,
  /** bến sà lan: ô luồng sát bờ, dir chỉ vào ô đất có kho (bốc) / bến nhận (dỡ). p0 = vai (0 bốc, 1 dỡ); p1 = rời bến: 0 = khi đầy, k = sau k giây */
  DOCK: 19,
  /**
   * đèn tín hiệu: ô luồng CẮT KHỐI, CÓ HƯỚNG (dir): chỉ chặn sà lan đi cùng hướng đèn (đi ngược = rời khối, qua tự do). p0 = 0 đèn khối
   * (giữ khối ngay sau đèn), 1 đèn xích (giữ MỌI khối tới bến đích — đặt chỗ nguyên tuyến)
   */
  SIGNAL: 20,
  /** ô sà lan: ô luồng hai chiều + MỘT sà lan xuất phát tại đây (gỡ ô = gỡ sà lan) */
  BARGE: 21,
  // ── bộ luật 5 (rs5 — cờ trên bộ luật 2, Giai đoạn 3 · B5): TRẠM KINH TUYẾN — cửa phóng theo cửa sổ + bệ đón. Đặt TRÊN ĐẤT ──
  /**
   * cửa phóng: phễu nhận hàng từ sau / hai bên (sức chứa = một khoang); mỗi CỬA SỔ (chu kỳ theo cỡ, lệch pha p1 giây) phóng một khoang
   * tối đa N kiện theo `dir` tới BỆ ĐÓN đầu tiên trên đường bay trong tầm. p0 = cỡ (0 thường, 1 lớn — LAUNCH_SPEC), p1 = pha (giây)
   */
  LAUNCH: 22,
  /** bệ đón: nhận khoang (mỗi lần đáp cần dọn sàn — hai khoang đáp sát nhau thì khoang sau hoãn chuyến), xuất hàng ra phía trước */
  CATCH: 23,
} as const;
export type Kind = (typeof KIND)[keyof typeof KIND];
/** các loại thực thể bộ luật 1 chấp nhận */
export const KINDS_V1: readonly number[] = [KIND.BELT, KIND.SPLIT, KIND.SOURCE, KIND.MACHINE, KIND.CHEST, KIND.SINK];
/** ô "kiểu băng" (thuộc đoạn vận chuyển) */
export const isBeltLike = (k: number) => k === KIND.BELT || k === KIND.TUNNEL || k === KIND.BRIDGE;
export const isPairKind = (k: number) => k === KIND.TUNNEL || k === KIND.BRIDGE;
/** loại của bộ luật 3 (rs3) */
export const isRs3Kind = (k: number) => k >= KIND.PIPE && k <= KIND.GATE;
/** ô thuộc mạng lưu chất (ống / bể) */
export const isFluidCell = (k: number) => k === KIND.PIPE || k === KIND.TANK;
/** loại có mặt trong lớp lưu chất (dựng lại mạng khi đặt / gỡ) */
export const isFluidKind = (k: number) => k === KIND.PIPE || k === KIND.TANK || k === KIND.PUMP || k === KIND.VALVE;
export const isLogicKind = (k: number) => k === KIND.SENSOR || k === KIND.GATE;
/** loại của bộ luật 4 (rs4) — mọi loại này là Ô LUỒNG (sà lan đi qua được) và chỉ đặt trên ô nước */
export const isRs4Kind = (k: number) => k >= KIND.LANE && k <= KIND.BARGE;
/** loại của bộ luật 5 (rs5) — cửa phóng / bệ đón, đặt trên đất */
export const isRs5Kind = (k: number) => k === KIND.LAUNCH || k === KIND.CATCH;

/**
 * Món. 9–10 (đất sét, phôi gốm) chỉ có ở bộ luật 3; 11–12 là LƯU CHẤT (nước, khí nóng): không đi trên băng, chỉ trong ống / bể; bến
 * lưu chất đếm vào `got` như món (đơn vị = 1 lít / 1 đơn vị nhiệt) nên chấm thông lượng dùng chung đường của bến.
 */
export const ITEM = { NONE: 0, CRATE: 1, SAND: 2, CORE: 3, FILTER: 4, SHELL: 5, MEMBRANE: 6, PLATE: 7, SHARD: 8, CLAY: 9, BLANK: 10, WATER: 11, HEAT: 12 } as const;
export type ItemId = (typeof ITEM)[keyof typeof ITEM];
/** sải mảng `got` theo thực thể (mọi món + lưu chất) */
export const ITEM_COUNT = 13;
/** số loại món của bộ luật 2 (băm / ảnh chụp bộ luật 2 trộn đúng 9 ô `got` — fixture vàng không đổi) */
export const ITEM_COUNT_V2 = 9;
export const isFluidItem = (it: number) => it === ITEM.WATER || it === ITEM.HEAT;
/** số loại món của bộ luật 1 (băm giai đoạn 0 trộn đúng 5 ô `got` mỗi bến) */
export const ITEM_COUNT_V1 = 5;

export interface L2 {
  vi: string;
  en: string;
}
export interface ItemDef {
  id: ItemId;
  key: string;
  name: L2;
  color: string;
}
export const ITEMS: Record<number, ItemDef> = {
  [ITEM.CRATE]: { id: ITEM.CRATE, key: "crate", name: { vi: "Kiện hàng", en: "Crate" }, color: "#c98a4b" },
  [ITEM.SAND]: { id: ITEM.SAND, key: "sand", name: { vi: "Cát thạch anh", en: "Quartz sand" }, color: "#f1d98a" },
  [ITEM.CORE]: { id: ITEM.CORE, key: "core", name: { vi: "Lõi lọc", en: "Filter core" }, color: "#7fd6ff" },
  [ITEM.FILTER]: { id: ITEM.FILTER, key: "filter", name: { vi: "Bộ lọc nước", en: "Water filter" }, color: "#5ce0a4" },
  [ITEM.SHELL]: { id: ITEM.SHELL, key: "shell", name: { vi: "Vỏ gốm", en: "Ceramic shell" }, color: "#d98b6a" },
  [ITEM.MEMBRANE]: { id: ITEM.MEMBRANE, key: "membrane", name: { vi: "Màng lọc", en: "Membrane" }, color: "#b48cf0" },
  [ITEM.PLATE]: { id: ITEM.PLATE, key: "plate", name: { vi: "Tấm vỏ", en: "Shell plate" }, color: "#e0b090" },
  [ITEM.SHARD]: { id: ITEM.SHARD, key: "shard", name: { vi: "Mảnh vỏ", en: "Shell shard" }, color: "#9a6a52" },
  [ITEM.CLAY]: { id: ITEM.CLAY, key: "clay", name: { vi: "Đất sét ướt", en: "Wet clay" }, color: "#a07858" },
  [ITEM.BLANK]: { id: ITEM.BLANK, key: "blank", name: { vi: "Phôi gốm", en: "Greenware blank" }, color: "#d8c3a0" },
  [ITEM.WATER]: { id: ITEM.WATER, key: "water", name: { vi: "Nước", en: "Water" }, color: "#4aa8ff" },
  [ITEM.HEAT]: { id: ITEM.HEAT, key: "heat", name: { vi: "Khí nóng", en: "Hot air" }, color: "#ff8a4a" },
};

export interface Recipe {
  id: number;
  key: "press" | "assemble" | "seal" | "crack" | "kiln" | "dryAir" | "dryHot" | "burner" | "recycle";
  name: L2;
  /** nguyên liệu mỗi mẻ (tối đa 2 loại: bufA, bufB) */
  inputs: readonly (readonly [ItemId, number])[];
  out: ItemId;
  outN: number;
  /** đồng sản phẩm (xuất bên PHẢI, bộ đệm riêng sức chứa OUT_CAP) */
  out2?: ItemId;
  out2N?: number;
  /** thời gian một mẻ (tick) ở điện đủ */
  ticks: number;
  /** phụ tải định mức (W) — bộ luật 2, chỉ khi mô phỏng bật lưới điện */
  watts: number;
  // ── bộ luật 3 (mẻ, nhiệt, lưu chất) — công thức có `rs3` bị bộ luật 2 từ chối ──
  rs3?: true;
  /** sức chứa đầu ra (mặc định OUT_CAP) — mẻ lớn (lò nung 4 phôi → 4 vỏ) */
  cap?: number;
  /** lưu chất vào mỗi mẻ: trừ NGUYÊN TỬ từ mạng ống kề khi bắt đầu mẻ (thiếu → chờ) */
  fin?: readonly [ItemId, number];
  /** lưu chất ra mỗi mẻ: khi xong mẻ đẩy vào mạng ống ở MẶT TRÁI của máy (cổng xả); thiếu chỗ / không có ống → xả ra trời */
  fout?: readonly [ItemId, number];
  /** lò nguội: rảnh quá `cool` tick (hoặc chưa chạy lần nào) thì mẻ kế cần thêm `preheat` tick và thêm `preheatFin` lưu chất (làm nóng lại) */
  preheat?: number;
  preheatFin?: number;
  cool?: number;
}
export const RECIPES: readonly Recipe[] = [
  { id: 0, key: "press", name: { vi: "Lò ép lõi", en: "Core press" }, inputs: [[ITEM.SAND, 1]], out: ITEM.CORE, outN: 1, ticks: 80, watts: 60 },
  { id: 1, key: "assemble", name: { vi: "Máy lắp bộ lọc", en: "Filter assembler" }, inputs: [[ITEM.CORE, 1]], out: ITEM.FILTER, outN: 1, ticks: 120, watts: 40 },
  {
    id: 2,
    key: "seal",
    name: { vi: "Máy dán màng", en: "Membrane sealer" },
    inputs: [
      [ITEM.CORE, 2],
      [ITEM.SHELL, 1],
    ],
    out: ITEM.MEMBRANE,
    outN: 1,
    ticks: 60,
    watts: 60,
  },
  { id: 3, key: "crack", name: { vi: "Máy tách vỏ", en: "Shell cracker" }, inputs: [[ITEM.SHELL, 2]], out: ITEM.PLATE, outN: 1, out2: ITEM.SHARD, out2N: 1, ticks: 80, watts: 60 },
  // ── bộ luật 3 ──
  /**
   * Lò nung (Cao nguyên Gốm): mẻ 4 phôi → 4 vỏ gốm trong 12 s, đốt 240 khí nóng / mẻ (vào từ ống kề bất kỳ phía); lò nguội (rảnh > 6 s
   * hoặc chưa chạy) cần thêm 12 s và 240 khí nóng làm nóng lại; khói thải mang 120 / mẻ ra cổng xả (mặt trái) — thu hồi được.
   * Giữ được 2 mẻ thành phẩm → nạp đủ thì chạy liền (không nguội).
   */
  { id: 4, key: "kiln", name: { vi: "Lò nung mẻ", en: "Batch kiln" }, inputs: [[ITEM.BLANK, 4]], out: ITEM.SHELL, outN: 4, ticks: 240, watts: 120, rs3: true, cap: 8, preheat: 240, preheatFin: 240, cool: 120, fin: [ITEM.HEAT, 240], fout: [ITEM.HEAT, 120] },
  /** Giàn phơi gió: 1 đất sét → 1 phôi trong 12 s (chậm, không tốn gì) */
  { id: 5, key: "dryAir", name: { vi: "Giàn phơi gió", en: "Air drying rack" }, inputs: [[ITEM.CLAY, 1]], out: ITEM.BLANK, outN: 1, ticks: 240, watts: 0, rs3: true },
  /** Buồng sấy nhiệt: 1 đất sét + 60 khí nóng → 1 phôi trong 3 s */
  { id: 6, key: "dryHot", name: { vi: "Buồng sấy nhiệt", en: "Heat dryer" }, inputs: [[ITEM.CLAY, 1]], out: ITEM.BLANK, outN: 1, ticks: 60, watts: 20, rs3: true, fin: [ITEM.HEAT, 60] },
  /** Lò đốt mảnh: 1 mảnh vỏ → 120 khí nóng trong 2 s (mảnh — đồng sản phẩm của máy tách — thành nhiên liệu) */
  { id: 7, key: "burner", name: { vi: "Lò đốt mảnh", en: "Shard burner" }, inputs: [[ITEM.SHARD, 1]], out: ITEM.NONE, outN: 0, ticks: 40, watts: 0, rs3: true, fout: [ITEM.HEAT, 120] },
  /** Máy tái chế: 3 mảnh + 40 nước → 1 vỏ gốm trong 6 s (khép vòng đồng sản phẩm) */
  { id: 8, key: "recycle", name: { vi: "Máy tái chế", en: "Recycler" }, inputs: [[ITEM.SHARD, 3]], out: ITEM.SHELL, outN: 1, ticks: 120, watts: 60, rs3: true, fin: [ITEM.WATER, 40] },
];
export const RECIPE = { PRESS: 0, ASSEMBLE: 1, SEAL: 2, CRACK: 3, KILN: 4, DRY_AIR: 5, DRY_HOT: 6, BURNER: 7, RECYCLE: 8 } as const;
/** sức chứa đầu ra của công thức */
export const outCapOf = (r: Recipe) => r.cap ?? OUT_CAP;

/** sản lượng lý thuyết của một máy (món / phút) ở điện đủ */
export const recipePerMin = (r: Recipe) => (r.outN * TPS * 60) / r.ticks;
/** tick mỗi giờ — tốc độ nguồn lưu theo món / GIỜ (số nguyên) để 9 món / phút (chu kỳ 133⅓ tick) vẫn chính xác */
export const TICKS_PER_HOUR = TPS * 3600;
/**
 * Khoảng chờ (tick) trước lần nhả thứ n + 1 của nguồn tốc độ `perHour`: ⌊(n+1)·T/r⌋ − ⌊n·T/r⌋ → trung bình đúng T/r,
 * vd. 540 món/giờ (9/phút) → 133, 133, 134, … (không trôi); 10 800 món/giờ (180/phút) → 6, 7, 7.
 */
export function sourceGap(perHour: number, n: number): number {
  const r = Math.max(1, perHour);
  return Math.max(1, Math.floor(((n + 1) * TICKS_PER_HOUR) / r) - Math.floor((n * TICKS_PER_HOUR) / r));
}

// ───────────── bộ luật 2 ─────────────

/** biến thể tay gắp (p0 của INSERTER) */
export const INS = { NORMAL: 0, FILTER: 1, LONG: 2 } as const;
/** tầm (ô từ bản lề tới điểm lấy / thả) và thời gian quay MỘT chiều (tick) theo biến thể: 10 + 10 → 60/phút, 12 + 12 → 50/phút */
export const INS_REACH = [1, 1, 2] as const;
export const INS_SWING = [10, 10, 12] as const;
/** trạng thái tay gắp */
export const INS_ST = { READY: 0, OUT: 1, HOLD: 2, BACK: 3 } as const;

/** chế độ bộ chia (p0 của SPLIT, bộ luật 2). PRIORITY: p1 = ngả ưu tiên (0 trái, 1 trước, 2 phải). FILTER: p1 = món · 4 + ngả */
export const SPLIT_MODE = { RR: 0, PRIORITY: 1, FILTER: 2 } as const;

/** điện: thang tỷ lệ cấp nguyên Q (s = min(Q, ⌊Q·S/D⌋)), bán kính nối cột (Manhattan), bán kính cấp (Manhattan, cùng cao độ) */
export const POWER_Q = 1200;
export const POLE_LINK = 6;
export const POLE_SUPPLY = 2;
/** nguồn điện chuẩn (W) */
export const GEN_WIND = 80;
export const GEN_WHEEL = 40;

/** cặp vượt: khoảng cách tâm hai miệng */
export const PAIR_MIN = 2;
export const PAIR_MAX = 6;

/**
 * cờ địa hình (tflags). SLOT (bộ luật 2): "ổ chỉ nhận tay" — ô trong vách chỉ đặt được tay gắp (màn 4: tay là lối DUY NHẤT qua vách,
 * băng / cặp vượt / công trình khác bị từ chối). Nằm trong `tflags` nên đã có trong băm + ảnh chụp, không đổi định dạng.
 */
export const TER = { WATER: 1, NOBORE: 2, SLOT: 4 } as const;

/**
 * Vật tư `C` (§1.6): băng thường 1, nhanh 2, chia cơ bản 4, chia ưu tiên / lọc 5, kho 10, tay 5 / 6 / 8, miệng hầm 10, miệng cầu 8,
 * cột 3, nguồn điện 12 (40 W) / 20 (80 W), máy 12. Công trình khoá không tính.
 */
export function costOf(kind: number, p0: number): number {
  switch (kind) {
    case KIND.BELT:
      return p0 === 1 ? 2 : 1;
    case KIND.SPLIT:
      return p0 ? 5 : 4;
    case KIND.CHEST:
      // kho là công trình đắt (≈ 10 ô băng): đánh đổi thật với băng vòng ở màn 7 (chơi thử C — trước 4, kho thắng mọi trục)
      return 10;
    case KIND.INSERTER:
      return p0 === INS.LONG ? 8 : p0 === INS.FILTER ? 6 : 5;
    case KIND.TUNNEL:
      return 10;
    case KIND.BRIDGE:
      return 8;
    case KIND.POLE:
      return 3;
    case KIND.GEN:
      return p0 > GEN_WHEEL ? 20 : 12;
    case KIND.MACHINE:
      return 12;
    case KIND.PIPE:
      return 1;
    case KIND.PUMP:
      return 6;
    case KIND.TANK:
      return 10;
    case KIND.VALVE:
      return 4;
    case KIND.SENSOR:
      return 3;
    case KIND.GATE:
      return 2;
    case KIND.LANE:
      return 1;
    case KIND.DOCK:
      return 6;
    case KIND.SIGNAL:
      return p0 ? 4 : 3;
    case KIND.BARGE:
      return 10;
    case KIND.LAUNCH:
      return LAUNCH_SPEC[p0 ? 1 : 0].cost;
    case KIND.CATCH:
      return 8;
  }
  return 0;
}

// ───────────── bộ luật 3: lưu chất + mạch logic ─────────────

/**
 * Mô hình lưu chất (đọc được, số nguyên, tất định — PLAN "Giai đoạn 2 — B3"):
 *  • MẠNG = thành phần liên thông của ống + bể (4 phía). Một mạng là MỘT bể chung: thể tích V, sức chứa Σ (ống PIPE_CAP, bể p0),
 *    mức = V / Σ (như Factorio 2.0: không mô phỏng áp từng đoạn ống — đọc được bằng một con số).
 *  • Bơm chuyển tối đa PUMP_RATE / tick từ mạng sau sang mạng trước (hoặc bến). Mạng nguồn thiếu → các bơm hút nó chia theo TỶ LỆ công
 *    suất; mạng đích thiếu chỗ → các bơm đổ vào chia chỗ theo tỷ lệ (như s = S / D của điện). Lượng chuyển = min(hai phần) → bảo toàn đúng.
 *  • Cửa lấy nước = bơm có ô sau là NƯỚC: chỉ hút khi mực triều > cao độ đáy của ô nước đó.
 *  • Van tràn: cho qua phần V mạng sau vượt ngưỡng p1 % sức chứa (tối đa VALVE_RATE / tick) — "làm đầy chỗ này trước".
 *  • Máy: lấy / đẩy lưu chất ở mạng ống kề (4 phía); bến lưu chất (p0 = nước / khí nóng) hút cạn mạng kề mỗi tick + nhận bơm đổ thẳng.
 */
export const PIPE_CAP = 50;
export const TANK_CAP = 2400;
/** bơm: 5 đơn vị / tick = 100 / s = 6 000 / phút */
export const PUMP_RATE = 5;
export const VALVE_RATE = 10;
/** cảm biến: đại lượng đo ở ô trước */
export const SENSE = {
  /** mức mạng lưu chất (%) ≥ ngưỡng */
  LEVEL: 0,
  /** số món trong kho ≥ ngưỡng */
  STOCK: 1,
  /** ô băng có ≥ ngưỡng món */
  ITEM: 2,
  /** mực triều ≥ ngưỡng */
  TIDE: 3,
  /**
   * GOM MẺ (có trễ): số món ô sau (kho / thành phẩm máy / đoạn băng) ≥ ngưỡng → bật; bật rồi giữ tới khi RỖNG mới tắt — một cảm
   * biến đủ để "đợi đủ mẻ rồi xả hết" (vòng trễ hysteresis)
   */
  BATCH: 4,
} as const;
/** cổng logic: AND / OR / XOR trên các tín hiệu vào; NOT đảo; LATCH = chốt SR (vào trái = đặt, phải = xoá); COUNT = đếm sườn lên, xuất 1 khi đếm ≥ p1 */
export const GATE = { AND: 0, OR: 1, NOT: 2, XOR: 3, LATCH: 4, COUNT: 5 } as const;

// ───────────── bộ luật 4: đường thuỷ (sà lan + tín hiệu — rs4.ts) ─────────────

/**
 * Mô hình đường thuỷ (đọc được, số nguyên, tất định — PLAN "B4"):
 *  • Ô LUỒNG (luồng / bến / đèn / ô sà lan) nằm trên ô nước, nối 4 phía. Mỗi sà lan chiếm 1 ô; muốn đi sang ô kế phải GIỮ ô đó trước
 *    (đang đi = giữ cả hai ô) → không bao giờ chồng nhau, nhưng hai sà lan đối đầu trên luồng một làn thì KẸT vĩnh viễn.
 *  • KHỐI = thành phần liên thông của ô luồng KHÔNG phải đèn. Đèn có hướng: sà lan đi CÙNG hướng đèn chỉ vào ô đèn khi khối phía sau
 *    đèn trống và chưa ai giữ (đèn khối) — hoặc MỌI khối trên đường tới bến đích trống (đèn xích); đi ngược hướng đèn thì qua tự do.
 *    Giữ khối tới khi rời khối (khoá tín hiệu = token của lưới Petri).
 *  • Sà lan đi bốc ↔ dỡ luân phiên: chọn bến đúng vai gần nhất (đường ngắn nhất, cộng phạt bến đã có sà lan nhắm tới), đi theo đường
 *    ngắn nhất (tránh ô / khối đang bận khi phải tính lại), bốc / dỡ mỗi DOCK_TICKS một món, rời bến theo luật của bến.
 */
/** sức chở một sà lan (món) */
export const BARGE_CAP = 12;
/** tick để đi một ô (2 ô / giây — nhanh gấp đôi băng nhưng chở theo chuyến) */
export const BARGE_STEP = 10;
/** tick bốc / dỡ một món (4 món / giây → 12 món = 3 s) */
export const DOCK_TICKS = 5;
/** chờ quá số tick này mới tính lại đường (tránh ô / khối bận) */
export const BARGE_REPATH = 40;
/** mọi sà lan có việc đều đứng yên quá số tick này = KẸT (deadlock) */
export const BARGE_STUCK = 200;

// ───────────── bộ luật 5: Trạm Kinh Tuyến (cửa phóng theo cửa sổ — rs5.ts) ─────────────

/**
 * Mô hình cửa phóng (đọc được, số nguyên, tất định — PLAN "B5"):
 *  • CỬA SỔ: cửa cỡ k mở ở các tick t có (t − pha·TPS) chia hết cho chu kỳ·TPS — lịch TUYỆT ĐỐI theo đồng hồ mô phỏng (không theo
 *    lúc xây), nên hai cửa chu kỳ a, b trùng nhịp lặp lại sau BCNN(a, b) và chỉ trùng khi độ lệch pha chia hết cho ƯCLN(a, b).
 *  • Mỗi cửa sổ phóng MỘT khoang: n = min(phễu, N, chỗ trống của bệ đón trừ khoang đang bay tới) kiện, bay FLIGHT_TICKS rồi đáp.
 *    Bỏ lỡ cửa sổ (phễu rỗng / chưa ngắm bệ / sàn đáp bận / bão) thì chờ cửa sổ sau — dung lượng mất là mất hẳn.
 *  • Bệ đón cần CATCH_COOL tick dọn sàn giữa hai lần đáp: khoang thứ hai đáp sát (|Δ| < dọn sàn) bị HOÃN (không phóng, hàng ở lại phễu).
 *  • Bão (tuỳ chọn màn `rs5.faults`): trong [from, to) mọi khoang có đường bay cắt vùng bão đều hoãn.
 */
export const LAUNCH_SPEC = [
  /** cửa phóng thường: 6 kiện mỗi 6 s = 60 / phút, tầm 10 ô */
  { n: 6, period: 6, range: 10, cost: 12 },
  /** cửa phóng lớn: 15 kiện mỗi 10 s = 90 / phút, tầm 16 ô */
  { n: 15, period: 10, range: 16, cost: 26 },
] as const;
/** khoang bay 2 s (mọi quãng — đồng hồ đọc được bằng một số) */
export const FLIGHT_TICKS = 40;
/** dọn sàn đáp: 1 s */
export const CATCH_COOL = 20;
/** sức chứa bệ đón (kiện, gồm cả khoang đang bay tới) */
export const CATCH_CAP = 24;
/** thông lượng tối đa của một cửa phóng (kiện / phút) */
export const launchRate = (tier: number) => (LAUNCH_SPEC[tier ? 1 : 0].n * 60) / LAUNCH_SPEC[tier ? 1 : 0].period;

// ───────────── hằng số lõi dùng chung giữa các mô-đun (sim / topo / inserter / power) ─────────────

/** khoá hẹn giờ: tick · 2^21 + id (chính xác tới ~4·10⁹ tick) */
export const TKEY = 2097152;
/** độ dài một hàng đợi tick-xuất-phát trong máy: A[4] B[4] ra[2] ra2[2] mẻ[1] */
export const MB = 13;
/** histogram độ trễ: 1 tick mỗi ô tới LAT_MAX, ô cuối = tràn */
export const LAT_MAX = 6000;
/** lý do của máy / tay gắp (bộ đếm thời gian rảnh §1.6): máy — chờ nguyên liệu / đầu ra đầy / mất điện / đang chạy; tay — chờ món / giữ hàng / đang quay */
export const REASON = { NONE: 0, STARVED: 1, OUTFULL: 2, NOPOWER: 3, WORK: 4 } as const;
export const N_REASON = 5;
