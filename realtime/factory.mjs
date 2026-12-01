// AUTO-SINH từ lib/world/factory/*.ts bằng scripts/gen-realtime.mjs — ĐỪNG SỬA TAY (sửa file .ts rồi chạy lại script).
// ─────────── lib/world/factory/defs.ts ───────────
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
export const BELT_SPEEDS = [BELT_SPEED, BELT_FAST_SPEED];
/** công suất băng (món / phút) = tốc độ / khoảng cách */
export const BELT_PER_MIN = (BELT_SPEED * TPS * 60) / GAP;
/** đầu ra tối đa máy giữ trước khi dừng (đầu ra đầy) — mỗi loại đầu ra */
export const OUT_CAP = 2;
/** đầu vào tối đa máy giữ cho mỗi nguyên liệu = IN_MULT × lượng cần mỗi mẻ */
export const IN_MULT = 2;
/** kho đệm mặc định */
export const CHEST_CAP = 24;
export const DX = [1, 0, -1, 0];
export const DY = [0, 1, 0, -1];
export const opposite = (d) => ((d + 2) & 3);
export const rotCW = (d) => ((d + 1) & 3);
/** hướng từ ô a tới ô kề b (−1 nếu không kề) */
export function dirBetween(ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    for (let d = 0; d < 4; d++)
        if (DX[d] === dx && DY[d] === dy)
            return d;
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
};
/** các loại thực thể bộ luật 1 chấp nhận */
export const KINDS_V1 = [KIND.BELT, KIND.SPLIT, KIND.SOURCE, KIND.MACHINE, KIND.CHEST, KIND.SINK];
/** ô "kiểu băng" (thuộc đoạn vận chuyển) */
export const isBeltLike = (k) => k === KIND.BELT || k === KIND.TUNNEL || k === KIND.BRIDGE;
export const isPairKind = (k) => k === KIND.TUNNEL || k === KIND.BRIDGE;
/** loại của bộ luật 3 (rs3) */
export const isRs3Kind = (k) => k >= KIND.PIPE && k <= KIND.GATE;
/** ô thuộc mạng lưu chất (ống / bể) */
export const isFluidCell = (k) => k === KIND.PIPE || k === KIND.TANK;
/** loại có mặt trong lớp lưu chất (dựng lại mạng khi đặt / gỡ) */
export const isFluidKind = (k) => k === KIND.PIPE || k === KIND.TANK || k === KIND.PUMP || k === KIND.VALVE;
export const isLogicKind = (k) => k === KIND.SENSOR || k === KIND.GATE;
/** loại của bộ luật 4 (rs4) — mọi loại này là Ô LUỒNG (sà lan đi qua được) và chỉ đặt trên ô nước */
export const isRs4Kind = (k) => k >= KIND.LANE && k <= KIND.BARGE;
/** loại của bộ luật 5 (rs5) — cửa phóng / bệ đón, đặt trên đất */
export const isRs5Kind = (k) => k === KIND.LAUNCH || k === KIND.CATCH;
/**
 * Món. 9–10 (đất sét, phôi gốm) chỉ có ở bộ luật 3; 11–12 là LƯU CHẤT (nước, khí nóng): không đi trên băng, chỉ trong ống / bể; bến
 * lưu chất đếm vào `got` như món (đơn vị = 1 lít / 1 đơn vị nhiệt) nên chấm thông lượng dùng chung đường của bến.
 */
export const ITEM = { NONE: 0, CRATE: 1, SAND: 2, CORE: 3, FILTER: 4, SHELL: 5, MEMBRANE: 6, PLATE: 7, SHARD: 8, CLAY: 9, BLANK: 10, WATER: 11, HEAT: 12 };
/** sải mảng `got` theo thực thể (mọi món + lưu chất) */
export const ITEM_COUNT = 13;
/** số loại món của bộ luật 2 (băm / ảnh chụp bộ luật 2 trộn đúng 9 ô `got` — fixture vàng không đổi) */
export const ITEM_COUNT_V2 = 9;
export const isFluidItem = (it) => it === ITEM.WATER || it === ITEM.HEAT;
/** số loại món của bộ luật 1 (băm giai đoạn 0 trộn đúng 5 ô `got` mỗi bến) */
export const ITEM_COUNT_V1 = 5;
export const ITEMS = {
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
export const RECIPES = [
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
export const RECIPE = { PRESS: 0, ASSEMBLE: 1, SEAL: 2, CRACK: 3, KILN: 4, DRY_AIR: 5, DRY_HOT: 6, BURNER: 7, RECYCLE: 8 };
/** sức chứa đầu ra của công thức */
export const outCapOf = (r) => r.cap ?? OUT_CAP;
/** sản lượng lý thuyết của một máy (món / phút) ở điện đủ */
export const recipePerMin = (r) => (r.outN * TPS * 60) / r.ticks;
/** tick mỗi giờ — tốc độ nguồn lưu theo món / GIỜ (số nguyên) để 9 món / phút (chu kỳ 133⅓ tick) vẫn chính xác */
export const TICKS_PER_HOUR = TPS * 3600;
/**
 * Khoảng chờ (tick) trước lần nhả thứ n + 1 của nguồn tốc độ `perHour`: ⌊(n+1)·T/r⌋ − ⌊n·T/r⌋ → trung bình đúng T/r,
 * vd. 540 món/giờ (9/phút) → 133, 133, 134, … (không trôi); 10 800 món/giờ (180/phút) → 6, 7, 7.
 */
export function sourceGap(perHour, n) {
    const r = Math.max(1, perHour);
    return Math.max(1, Math.floor(((n + 1) * TICKS_PER_HOUR) / r) - Math.floor((n * TICKS_PER_HOUR) / r));
}
// ───────────── bộ luật 2 ─────────────
/** biến thể tay gắp (p0 của INSERTER) */
export const INS = { NORMAL: 0, FILTER: 1, LONG: 2 };
/** tầm (ô từ bản lề tới điểm lấy / thả) và thời gian quay MỘT chiều (tick) theo biến thể: 10 + 10 → 60/phút, 12 + 12 → 50/phút */
export const INS_REACH = [1, 1, 2];
export const INS_SWING = [10, 10, 12];
/** trạng thái tay gắp */
export const INS_ST = { READY: 0, OUT: 1, HOLD: 2, BACK: 3 };
/** chế độ bộ chia (p0 của SPLIT, bộ luật 2). PRIORITY: p1 = ngả ưu tiên (0 trái, 1 trước, 2 phải). FILTER: p1 = món · 4 + ngả */
export const SPLIT_MODE = { RR: 0, PRIORITY: 1, FILTER: 2 };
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
export const TER = { WATER: 1, NOBORE: 2, SLOT: 4 };
/**
 * Vật tư `C` (§1.6): băng thường 1, nhanh 2, chia cơ bản 4, chia ưu tiên / lọc 5, kho 10, tay 5 / 6 / 8, miệng hầm 10, miệng cầu 8,
 * cột 3, nguồn điện 12 (40 W) / 20 (80 W), máy 12. Công trình khoá không tính.
 */
export function costOf(kind, p0) {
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
};
/** cổng logic: AND / OR / XOR trên các tín hiệu vào; NOT đảo; LATCH = chốt SR (vào trái = đặt, phải = xoá); COUNT = đếm sườn lên, xuất 1 khi đếm ≥ p1 */
export const GATE = { AND: 0, OR: 1, NOT: 2, XOR: 3, LATCH: 4, COUNT: 5 };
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
];
/** khoang bay 2 s (mọi quãng — đồng hồ đọc được bằng một số) */
export const FLIGHT_TICKS = 40;
/** dọn sàn đáp: 1 s */
export const CATCH_COOL = 20;
/** sức chứa bệ đón (kiện, gồm cả khoang đang bay tới) */
export const CATCH_CAP = 24;
/** thông lượng tối đa của một cửa phóng (kiện / phút) */
export const launchRate = (tier) => (LAUNCH_SPEC[tier ? 1 : 0].n * 60) / LAUNCH_SPEC[tier ? 1 : 0].period;
// ───────────── hằng số lõi dùng chung giữa các mô-đun (sim / topo / inserter / power) ─────────────
/** khoá hẹn giờ: tick · 2^21 + id (chính xác tới ~4·10⁹ tick) */
export const TKEY = 2097152;
/** độ dài một hàng đợi tick-xuất-phát trong máy: A[4] B[4] ra[2] ra2[2] mẻ[1] */
export const MB = 13;
/** histogram độ trễ: 1 tick mỗi ô tới LAT_MAX, ô cuối = tràn */
export const LAT_MAX = 6000;
/** lý do của máy / tay gắp (bộ đếm thời gian rảnh §1.6): máy — chờ nguyên liệu / đầu ra đầy / mất điện / đang chạy; tay — chờ món / giữ hàng / đang quay */
export const REASON = { NONE: 0, STARVED: 1, OUTFULL: 2, NOPOWER: 3, WORK: 4 };
export const N_REASON = 5;

// ─────────── lib/world/factory/paged.ts ───────────
/**
 * Lưới ô THEO TRANG cho lõi mô phỏng (Giai đoạn 2 — B2 kiến trúc; RESEARCH_ARCH_CODEX.md §4 "Layout TypeScript cho mốc 10×",
 * RESEARCH_SANDBOX_CODEX.md §9.1 "Sparse pages theo tọa độ").
 *
 * Chỉ số ô LOGIC giữ nguyên nghĩa cũ `c = y·W + x` (khoá đoạn, thứ tự pha đoạn, băm, ảnh chụp, lệnh — không đổi gì). Chỉ chỗ CẤT
 * mảng theo ô là thưa: thế giới chia trang `side × side` (mặc định 32 × 32 = chunk của bộ sinh / AOI); trang được cấp khi có công
 * trình (kèm lề `PAGE_MARGIN` ô quanh nó) hoặc khi kiểm lệnh ở đó. Ô ở trang chưa cấp đọc ra TRANG RỖNG (khe 0, chỉ đọc: không
 * công trình, không đoạn). Chỉ số lưu `S = khe · side² + (y mod side) · side + (x mod side)`.
 *
 * Việc cấp trang là BỘ ĐỆM thuần: trạng thái có nghĩa (băm, ảnh chụp, digest) không phụ thuộc trang nào đã cấp — địa hình của trang
 * = nguồn địa hình (hàm của toạ độ, vd. bộ sinh theo seed) + các lệnh sửa địa hình đã ghi (`terr`). Bất biến lề: mọi ô cách một
 * công trình ≤ PAGE_MARGIN (Chebyshev) đều đã cấp → mọi phép đọc địa hình / ghi của luật (tầm tay ≤ 2, cặp ≤ 6, cột ≤ 6) nằm trong
 * trang thật.
 */
/** lề cấp trang quanh công trình (≥ tầm xa nhất của luật: cặp 6, cột 6, tay dài 2 + ô kề) */
export const PAGE_MARGIN = 8;
/** nguồn mặc định = như lưới đặc mới tạo: đất xây được, cao độ 0, không cờ, không dốc */
export const flatTerrain = (_x0, _y0, w, h, out) => {
    out.land.fill(1, 0, w * h);
    out.height.fill(0, 0, w * h);
    out.tflags.fill(0, 0, w * h);
    out.ramp.fill(0, 0, w * h);
};
export class PageDir {
    W;
    H;
    bits;
    side;
    mask;
    /** ô / trang */
    area;
    PW;
    PH;
    /** log2 W nếu W là luỹ thừa 2 (dịch bit thay cho chia), −1 nếu không */
    wb;
    /** trang (py · PW + px) → khe (0 = chưa cấp = trang rỗng) */
    slot;
    /** khe → trang (khe 0 = −1) */
    pages = [-1];
    /** tăng mỗi lần cấp trang (vô hiệu bộ đệm thứ tự) */
    version = 0;
    ordV = -1;
    ord = new Int32Array(0);
    constructor(W, H, bits = 5) {
        if (!(bits >= 2 && bits <= 8))
            throw new Error("paged: bits ngoài [2, 8]");
        this.W = W;
        this.H = H;
        this.bits = bits;
        this.side = 1 << bits;
        this.mask = this.side - 1;
        this.area = this.side * this.side;
        this.PW = Math.ceil(W / this.side);
        this.PH = Math.ceil(H / this.side);
        this.wb = W > 0 && (W & (W - 1)) === 0 ? Math.round(Math.log2(W)) : -1;
        this.slot = new Int32Array(this.PW * this.PH);
    }
    /** số khe (kể cả khe rỗng 0) */
    get n() {
        return this.pages.length;
    }
    /** chỉ số LƯU của ô logic c (0 ≤ c < W·H); ô ở trang chưa cấp → trang rỗng (khe 0) */
    at(c) {
        let x;
        let y;
        if (this.wb >= 0) {
            y = c >> this.wb;
            x = c & (this.W - 1);
        }
        else {
            y = (c / this.W) | 0;
            x = c - y * this.W;
        }
        const b = this.bits;
        return (this.slot[(y >> b) * this.PW + (x >> b)] << (b + b)) | ((y & this.mask) << b) | (x & this.mask);
    }
    /** trang của ô (x, y) */
    pageAt(x, y) {
        return (y >> this.bits) * this.PW + (x >> this.bits);
    }
    has(pid) {
        return this.slot[pid] > 0;
    }
    /** cấp khe cho trang (trả khe mới; gọi qua FactorySim — lõi cấp mảng + điền địa hình) */
    add(pid) {
        const s = this.pages.length;
        this.pages.push(pid);
        this.slot[pid] = s;
        this.version++;
        return s;
    }
    /** các trang giao với hình vuông [x − r, x + r] × [y − r, y + r] (cắt theo lưới) chưa cấp — theo thứ tự trang tăng */
    missingAround(x, y, r, out) {
        const b = this.bits;
        const px0 = Math.max(0, (x - r) >> b);
        const py0 = Math.max(0, (y - r) >> b);
        const px1 = Math.min(this.PW - 1, (x + r) >> b);
        const py1 = Math.min(this.PH - 1, (y + r) >> b);
        for (let py = py0; py <= py1; py++)
            for (let px = px0; px <= px1; px++) {
                const p = py * this.PW + px;
                if (this.slot[p] === 0)
                    out.push(p);
            }
        return out;
    }
    /** mọi ô logic (trong W × H) của các trang đã cấp, theo thứ tự logic tăng — cho các vòng quét toàn lưới (đặc: 0..N−1) */
    order() {
        if (this.ordV === this.version)
            return this.ord;
        const live = this.pages.slice(1).sort((a, b) => a - b);
        let n = 0;
        for (const p of live)
            n += this.cellsIn(p);
        const out = new Int32Array(n);
        let k = 0;
        // theo dải trang (py) → hàng ô → trang trong dải (px tăng) → cột
        let i = 0;
        while (i < live.length) {
            const py = Math.floor(live[i] / this.PW);
            let j = i;
            while (j < live.length && Math.floor(live[j] / this.PW) === py)
                j++;
            const y0 = py << this.bits;
            const y1 = Math.min(this.H, y0 + this.side);
            for (let y = y0; y < y1; y++)
                for (let q = i; q < j; q++) {
                    const x0 = (live[q] % this.PW) << this.bits;
                    const x1 = Math.min(this.W, x0 + this.side);
                    for (let x = x0; x < x1; x++)
                        out[k++] = y * this.W + x;
                }
            i = j;
        }
        this.ord = out;
        this.ordV = this.version;
        return out;
    }
    /** số ô hợp lệ (trong W × H) của trang */
    cellsIn(pid) {
        const x0 = (pid % this.PW) << this.bits;
        const y0 = Math.floor(pid / this.PW) << this.bits;
        return (Math.min(this.W, x0 + this.side) - x0) * (Math.min(this.H, y0 + this.side) - y0);
    }
    clone() {
        const p = new PageDir(this.W, this.H, this.bits);
        p.slot.set(this.slot);
        p.pages.length = 0;
        p.pages.push(...this.pages);
        p.version = this.version;
        return p;
    }
}

// ─────────── lib/world/factory/crossing.ts ───────────
/**
 * Đoạn vượt địa hình — Hầm đá và Cầu guồng (bộ luật 2 — RESEARCH_PHASE1_CODEX.md §1.3).
 *
 * Đặt NGUYÊN TỬ cả hai miệng: miệng vào ở (x, y), miệng ra ở (x, y) + d·dir, 2 ≤ d ≤ 6 (tối đa 5 ô ở giữa). Miệng vào nhận từ sau và nạp cạnh (như băng), không nhận từ
 * phía trước; miệng ra chỉ xuất tới trước. Trên đồ thị đoạn, cặp là một quãng d + 1 ô logic (hai miệng + d − 1 ô ẩn): cặp d = 5 dài
 * 6 × 120 đơn vị con → 120 tick từ biên vào tới biên ra ở tốc độ 6, chứa 24 vị trí nén, vẫn tối đa 240 món/phút.
 *  • Hầm: hai miệng cùng cao độ; mọi ô giữa không phải nước, không cấm khoan, cao độ ≥ miệng (đi dưới nền / dải đá); hai hầm CÙNG
 *    trục không được chung ô ngầm (khác trục thì giao nhau được — hai độ sâu).
 *  • Cầu: hai miệng chênh ≤ 1 bậc; mặt cầu = cao độ miệng cao hơn; ô giữa không cao hơn mặt cầu, ô cao bằng mặt cầu phải trống (và
 *    bị giữ chỗ khi cầu còn); có ít nhất một ô giữa là nước hoặc thấp hơn mặt cầu; hai cầu không giao / chồng nhau.
 */

/** các ô giữa của cặp (miệng vào (x, y), hướng dir, khoảng cách tâm len) */
export function pairCells(x, y, dir, len) {
    const out = [];
    for (let j = 1; j < len; j++)
        out.push({ x: x + DX[dir] * j, y: y + DY[dir] * j });
    return out;
}
export function checkPair(sim, kind, x, y, dir, len) {
    if (sim.ruleset === 1)
        return { ok: false, err: "ruleset" };
    if (kind !== KIND.TUNNEL && kind !== KIND.BRIDGE)
        return { ok: false, err: "param" };
    const ex = x + DX[dir] * len;
    const ey = y + DY[dir] * len;
    if (!Number.isInteger(len) || len < PAIR_MIN || len > PAIR_MAX)
        return { ok: false, err: "range", ex, ey };
    const a = sim.idx(x, y);
    const b = sim.idx(ex, ey);
    if (a < 0 || b < 0)
        return { ok: false, err: "bounds", ex, ey };
    for (const c of [a, b]) {
        if (!sim.land[sim.at(c)])
            return { ok: false, err: "water", ex, ey };
        if (sim.cell[sim.at(c)] >= 0)
            return { ok: false, err: "occupied", ex, ey };
        if (sim.tflags[sim.at(c)] & TER.SLOT)
            return { ok: false, err: "slot", ex, ey };
        if (sim.deck[sim.at(c)] >= 0 && sim.height[sim.at(c)] >= sim.deck[sim.at(c)])
            return { ok: false, err: "clearance", ex, ey };
    }
    const ha = sim.height[sim.at(a)];
    const hb = sim.height[sim.at(b)];
    const axis = dir & 1 ? 2 : 1;
    if (kind === KIND.TUNNEL) {
        if (ha !== hb)
            return { ok: false, err: "height", ex, ey };
        for (let j = 1; j < len; j++) {
            const mx = x + DX[dir] * j;
            const my = y + DY[dir] * j;
            const m = sim.idx(mx, my);
            if (sim.tflags[sim.at(m)] & (TER.WATER | TER.NOBORE) || sim.height[sim.at(m)] < ha)
                return { ok: false, err: "terrain", ex, ey, at: { x: mx, y: my } };
            if (sim.under[sim.at(m)] & axis)
                return { ok: false, err: "cross", ex, ey, at: { x: mx, y: my } };
        }
        return { ok: true, ex, ey };
    }
    if (Math.abs(ha - hb) > 1)
        return { ok: false, err: "height", ex, ey };
    const deck = Math.max(ha, hb);
    let gap = false;
    for (let j = 1; j < len; j++) {
        const mx = x + DX[dir] * j;
        const my = y + DY[dir] * j;
        const m = sim.idx(mx, my);
        const h = sim.height[sim.at(m)];
        if (sim.deck[sim.at(m)] >= 0)
            return { ok: false, err: "cross", ex, ey, at: { x: mx, y: my } };
        if (h > deck)
            return { ok: false, err: "clearance", ex, ey, at: { x: mx, y: my } };
        if (h === deck && !(sim.tflags[sim.at(m)] & TER.WATER) && sim.cell[sim.at(m)] >= 0)
            return { ok: false, err: "clearance", ex, ey, at: { x: mx, y: my } };
        if (sim.tflags[sim.at(m)] & TER.WATER || h < deck)
            gap = true;
    }
    if (!gap)
        return { ok: false, err: "terrain", ex, ey };
    return { ok: true, ex, ey };
}
/** bóng ma: với miệng vào đã chọn, mọi ô ra trên trục (d = 1 … PAIR_MAX + 1) kèm hợp lệ / lý do */
export function pairTargets(sim, kind, x, y, dir) {
    const out = [];
    // lưới theo trang: đọc địa hình tới PAIR_MAX + 1 ô → cấp trang (bộ đệm)
    sim.ensureAround(x, y, PAIR_MAX + 2);
    for (let len = 1; len <= PAIR_MAX + 1; len++) {
        const r = checkPair(sim, kind, x, y, dir, len);
        out.push({ len, x: x + DX[dir] * len, y: y + DY[dir] * len, ok: r.ok, err: r.err });
    }
    return out;
}

// ─────────── lib/world/factory/ports.ts ───────────
/**
 * Mô tả CỔNG dùng chung cho lõi, cảnh và bóng ma (RESEARCH_PHASE1_CODEX.md §1.1 "Tương thích"): mặt nào nhận / xuất gì, đầu kia
 * của cặp vượt, ô lấy / thả / quét của tay gắp, bán kính cấp / nối của cột. Thay cho việc cảnh tự suy (`feeds` / `accepts`).
 *  • `describePorts(...)`: hàm thuần theo (loại, hướng, ô, tham số) — dùng được cho bóng ma TRƯỚC khi đặt, trên luồng chính.
 *  • `entPorts(sim, e)`: như trên + trạng thái sống (tay hợp lệ, thành phần điện, tỷ lệ cấp, đầu kia của cặp).
 * Hướng ở đây luôn là HƯỚNG ĐI của món (món đi theo hướng d để vào / ra ô).
 */

const at = (x, y, d, k = 1) => ({ x: x + DX[d] * k, y: y + DY[d] * k });
/** cổng theo loại / hướng / tham số (thuần — bóng ma trước khi đặt) */
export function describePorts(kind, dir, x, y, p0 = 0, p1 = 0, p2 = 0) {
    const back = opposite(dir);
    const all = [0, 1, 2, 3];
    const base = { kind, x, y, dir, inDirs: [], accepts: [], outs: [], pickDirs: [] };
    switch (kind) {
        case KIND.BELT:
            return { ...base, inDirs: all.filter((d) => d !== back), accepts: null, outs: [{ ...at(x, y, dir), dir, role: "main" }], pickDirs: all };
        case KIND.SPLIT: {
            const ways = [(dir + 3) & 3, dir, (dir + 1) & 3];
            return { ...base, inDirs: [dir], accepts: null, outs: ways.map((d, i) => ({ ...at(x, y, d), dir: d, role: "way", way: i, only: p0 === SPLIT_MODE.FILTER && (p1 & 3) === i ? p1 >> 2 : 0 })), pickDirs: [] };
        }
        case KIND.SOURCE:
            return { ...base, outs: [{ ...at(x, y, dir), dir, role: "main" }], pickDirs: p2 ? [] : [dir] };
        case KIND.MACHINE: {
            const r = RECIPES[p0];
            const outs = [{ ...at(x, y, dir), dir, role: "main" }];
            const faces = [dir];
            if (r?.out2) {
                const d2 = (dir + 1) & 3;
                outs.push({ ...at(x, y, d2), dir: d2, role: "side" });
                faces.push(d2);
            }
            return { ...base, inDirs: all.filter((d) => !faces.includes(opposite(d))), accepts: r ? r.inputs.map(([it]) => it) : [], outs, pickDirs: faces, needsPole: POLE_SUPPLY };
        }
        case KIND.CHEST:
            return { ...base, inDirs: all.filter((d) => d !== back), accepts: null, outs: [{ ...at(x, y, dir), dir, role: "main" }], pickDirs: [dir] };
        case KIND.SINK:
            return { ...base, inDirs: all, accepts: p0 ? [p0] : null };
        case KIND.INSERTER: {
            const r = INS_REACH[p0] ?? 1;
            return {
                ...base,
                pick: at(x, y, back, r),
                drop: at(x, y, dir, r),
                sweep: r === 2 ? [at(x, y, back), at(x, y, dir)] : [],
                accepts: p0 === INS.FILTER ? (p1 ? [p1] : []) : null,
            };
        }
        case KIND.TUNNEL:
        case KIND.BRIDGE: {
            const entry = p0 === 0;
            const len = p2;
            const span = [];
            for (let j = 1; j < len; j++)
                span.push(entry ? at(x, y, dir, j) : at(x, y, back, j));
            return {
                ...base,
                role: entry ? "entry" : "exit",
                // miệng vào nhận từ sau và nạp cạnh (không nhận từ phía trước)
                inDirs: entry ? all.filter((d) => d !== back) : [],
                accepts: entry ? null : [],
                outs: entry ? [] : [{ ...at(x, y, dir), dir, role: "main" }],
                partner: entry ? at(x, y, dir, len) : at(x, y, back, len),
                span,
            };
        }
        case KIND.POLE:
            return { ...base, supplyR: POLE_SUPPLY, linkR: POLE_LINK };
        case KIND.GEN:
            return { ...base, needsPole: POLE_SUPPLY };
        // bộ luật 5: cửa phóng nhận vào phễu từ sau / hai bên (mặt phóng không nhận); bệ đón xuất ra phía trước như kho
        case KIND.LAUNCH:
            return { ...base, inDirs: all.filter((d) => d !== back), accepts: null };
        case KIND.CATCH:
            return { ...base, outs: [{ ...at(x, y, dir), dir, role: "main" }] };
    }
    return base;
}
/** cổng của thực thể đang có + trạng thái sống */
export function entPorts(sim, e) {
    const p = describePorts(sim.kind[e], sim.dir[e], sim.ex[e], sim.ey[e], sim.p0[e], sim.p1[e], sim.p2[e]);
    const k = sim.kind[e];
    if (k === KIND.INSERTER)
        p.valid = !!sim.insValid[e];
    if (k === KIND.MACHINE || k === KIND.GEN || k === KIND.POLE) {
        const c = sim.comp[e];
        p.comp = c;
        p.rate = k === KIND.MACHINE ? sim.wRate[e] : c >= 0 ? sim.compRate[c] : 0;
    }
    if (k === KIND.TUNNEL || k === KIND.BRIDGE) {
        const o = sim.p1[e];
        p.partner = { x: o % sim.W, y: (o / sim.W) | 0 };
    }
    return p;
}

// ─────────── lib/world/factory/power.ts ───────────
/**
 * Điện cơ bản (bộ luật 2 — RESEARCH_PHASE1_CODEX.md §1.4).
 *  • Cột Sứ nối tự động hai cột Manhattan ≤ 6, chênh cao độ ≤ 1 (dây vượt nước). Thành phần = liên thông của đồ thị cột.
 *  • Vùng cấp: máy / nguồn điện bám cột GẦN NHẤT trong Manhattan ≤ 2, CÙNG cao độ (hoà → ô nhỏ hơn). Không bám → s = 0.
 *  • Mỗi thành phần: S = Σ watt nguồn, D = Σ phụ tải định mức máy (bật là giữ tải, kể cả khi thiếu hàng / đầy đầu ra),
 *    s = min(Q, ⌊Q·S/D⌋) với Q = 1200 (D = 0: không tải). Máy tích s đơn vị công mỗi tick, mẻ cần ticks · Q.
 *  • Epoch: khi s của máy đổi ở tick t, hạch toán công tới hết t − 1 theo tỷ lệ cũ, tỷ lệ mới từ t; còn công + s > 0 → hẹn
 *    t − 1 + ⌈còn / s⌉; s = 0 → dừng (finish = −2), giữ công dở. Năng lượng = Σ D·s / (Q · TPS) J, cộng theo epoch.
 * Dựng lại khi có lệnh đổi cột / nguồn / máy / watt (cờ powDirty): toàn bộ đồ thị cột O(cột · 85 + thiết bị · 13) — rẻ so với
 * tick (đo trong test thử tải); chỉ máy có s đổi mới tạo epoch → kết quả giống hệt dựng lại cục bộ.
 */

function find(p, a) {
    while (p[a] !== a) {
        p[a] = p[p[a]];
        a = p[a];
    }
    return a;
}
/** đổi tỷ lệ cấp của máy e ở mốc "từ tick t" (công tới hết t − 1 theo tỷ lệ cũ) */
export function applyRate(sim, e, s, t) {
    const old = sim.wRate[e];
    if (old === s)
        return;
    if (sim.finish[e] !== -1) {
        const upto = Math.max(sim.wLast[e], t - 1);
        sim.wRem[e] -= (upto - sim.wLast[e]) * old;
        sim.wLast[e] = upto;
        sim.wRate[e] = s;
        if (sim.wRem[e] <= 0)
            sim.finish[e] = Math.max(t, upto);
        else
            sim.finish[e] = s > 0 ? upto + Math.ceil(sim.wRem[e] / s) : -2;
        if (sim.finish[e] >= 0)
            sim.timers.push(sim.finish[e] * TKEY + e);
    }
    else
        sim.wRate[e] = s;
    sim.setReason(e, sim.machineReason(e));
}
/**
 * Tính lại lưới điện. `t` = tick mà tỷ lệ mới bắt đầu áp dụng (trong step: tick hiện tại; ngoài step: tick kế).
 * `restore` (nạp ảnh chụp): chỉ dựng thành phần, không tạo epoch / không cộng năng lượng.
 */
export function updatePower(sim, restore = false, t = sim.tick) {
    sim.powDirty = false;
    if (sim.ruleset === 1)
        return;
    if (!restore && t - 1 > sim.energyLast) {
        sim.energyAcc += sim.energyDs * (t - 1 - sim.energyLast);
        sim.energyLast = t - 1;
    }
    const M = sim.maxId;
    if (!sim.gridPower) {
        // "cấp sẵn theo kịch bản": mọi máy đủ điện, không theo dõi năng lượng
        for (let e = 0; e < M; e++) {
            if (sim.kind[e] === KIND.MACHINE && !restore)
                applyRate(sim, e, POWER_Q, t);
            sim.comp[e] = -1;
        }
        sim.compN = 0;
        sim.energyDs = 0;
        return;
    }
    // cột theo thứ tự ô (quét ô — không sắp xếp, không Map)
    const poles = [];
    const pix = new Int32Array(M);
    const cells = sim.cell;
    if (sim.pg) {
        // lưới theo trang: cột theo thứ tự ô logic (sắp theo ô = đúng thứ tự quét lưới đặc) — O(thực thể), không quét lưới
        const ps = [];
        for (let e = 0; e < M; e++)
            if (sim.kind[e] === KIND.POLE)
                ps.push(e);
        ps.sort((a, b) => sim.cellOf(a) - sim.cellOf(b));
        for (const f of ps) {
            pix[f] = poles.length;
            poles.push(f);
        }
    }
    else
        for (let c = 0; c < sim.N; c++) {
            const f = cells[c];
            if (f >= 0 && sim.kind[f] === KIND.POLE) {
                pix[f] = poles.length;
                poles.push(f);
            }
        }
    const P = poles.length;
    const par = new Int32Array(P);
    for (let i = 0; i < P; i++)
        par[i] = i;
    const W = sim.W;
    const H = sim.H;
    for (let i = 0; i < P; i++) {
        const c = sim.cellOf(poles[i]);
        const x = c % W;
        const y = (c / W) | 0;
        const h = sim.height[sim.at(c)];
        // chỉ nửa sau theo thứ tự ô (n > c) — mỗi cặp xét một lần
        for (let dy = 0; dy <= POLE_LINK; dy++) {
            const yy = y + dy;
            if (yy >= H)
                break;
            const r = POLE_LINK - dy;
            for (let dx = dy === 0 ? 1 : -r; dx <= r; dx++) {
                const xx = x + dx;
                if (xx < 0 || xx >= W)
                    continue;
                const n = yy * W + xx;
                const f = cells[sim.at(n)];
                if (f < 0 || sim.kind[f] !== KIND.POLE || Math.abs(sim.height[sim.at(n)] - h) > 1)
                    continue;
                const a = find(par, i);
                const b = find(par, pix[f]);
                if (a !== b)
                    par[Math.max(a, b)] = Math.min(a, b);
            }
        }
    }
    // số thành phần theo thứ tự ô của cột đầu tiên
    const compOfPole = new Int32Array(P);
    const rootComp = new Int32Array(P).fill(-1);
    let nc = 0;
    for (let i = 0; i < P; i++) {
        const r = find(par, i);
        if (rootComp[r] < 0)
            rootComp[r] = nc++;
        compOfPole[i] = rootComp[r];
    }
    sim.compN = nc;
    sim.compS = new Int32Array(nc);
    sim.compD = new Int32Array(nc);
    sim.compRate = new Int32Array(nc);
    sim.compPoles = new Int32Array(nc);
    sim.compUsers = new Int32Array(nc);
    sim.compGens = new Int32Array(nc);
    for (let i = 0; i < P; i++) {
        sim.comp[poles[i]] = compOfPole[i];
        sim.compPoles[compOfPole[i]]++;
    }
    // thiết bị bám cột gần nhất (Manhattan ≤ 2, cùng cao độ; hoà → ô nhỏ hơn)
    for (let e = 0; e < M; e++) {
        const k = sim.kind[e];
        if (k !== KIND.MACHINE && k !== KIND.GEN)
            continue;
        const c = sim.cellOf(e);
        const x = c % W;
        const y = (c / W) | 0;
        let best = -1;
        let bd = 99;
        for (let dy = -POLE_SUPPLY; dy <= POLE_SUPPLY; dy++) {
            const r = POLE_SUPPLY - Math.abs(dy);
            for (let dx = -r; dx <= r; dx++) {
                const n = sim.idx(x + dx, y + dy);
                if (n < 0)
                    continue;
                const f = sim.cell[sim.at(n)];
                if (f < 0 || sim.kind[f] !== KIND.POLE || sim.height[sim.at(n)] !== sim.height[sim.at(c)])
                    continue;
                const dist = Math.abs(dx) + Math.abs(dy);
                if (dist < bd || (dist === bd && n < sim.cellOf(best))) {
                    bd = dist;
                    best = f;
                }
            }
        }
        const cp = best >= 0 ? sim.comp[best] : -1;
        sim.comp[e] = cp;
        if (cp < 0)
            continue;
        if (k === KIND.GEN) {
            sim.compS[cp] += Math.max(0, sim.p0[e]);
            sim.compGens[cp]++;
        }
        else {
            sim.compD[cp] += RECIPES[sim.p0[e]]?.watts ?? 0;
            sim.compUsers[cp]++;
        }
    }
    let ds = 0;
    for (let i = 0; i < nc; i++) {
        const D = sim.compD[i];
        sim.compRate[i] = D > 0 ? Math.min(POWER_Q, Math.floor((POWER_Q * sim.compS[i]) / D)) : 0;
        ds += D * sim.compRate[i];
    }
    sim.energyDs = ds;
    if (restore)
        return;
    for (let e = 0; e < M; e++) {
        if (sim.kind[e] !== KIND.MACHINE)
            continue;
        const cp = sim.comp[e];
        applyRate(sim, e, cp >= 0 ? sim.compRate[cp] : 0, t);
    }
}

// ─────────── lib/world/factory/rs3.ts ───────────
/**
 * Bộ luật 3 (rs3 — cờ `rs3` trên bộ luật 2, Giai đoạn 2 · B3): LƯU CHẤT (ống, bơm, bể, van tràn, cửa lấy nước theo triều, máy dùng /
 * thải lưu chất, lò mẻ nguội) + MẠCH LOGIC (cảm biến, cổng AND / OR / NOT / XOR / chốt / đếm điều khiển bơm, van, bộ chia, tay gắp).
 * Mô hình: xem chú thích ở defs.ts ("bộ luật 3"). Số nguyên, tất định; mọi trạng thái nằm trong băm + ảnh chụp; bộ luật 1 / 2 không
 * chạm tới mô-đun này (sim.x3 = null) → fixture vàng y nguyên.
 *
 * Pha rs3 chạy CUỐI tick (sau pha đoạn, trước phần mở rộng khoa học):
 *   1. logic: mọi cổng / cảm biến tính đầu ra MỚI từ đầu ra CŨ (đồng bộ — mỗi cổng trễ 1 tick, vòng phản hồi / chốt tất định);
 *      điều khiển bơm / van (áp ngay ở bước 2), bộ chia / tay gắp (đổi → đánh thức, có hiệu lực tick sau);
 *   2. lưu chất (Jacobi trên thể tích đầu pha): yêu cầu của bơm / van → chia theo tỷ lệ ở mạng nguồn → chia chỗ theo tỷ lệ ở mạng đích;
 *   3. bến lưu chất hút cạn mạng kề; 4. đánh thức máy đang chờ lưu chất (chạy lại tick sau — ngủ = không ngủ).
 * Máy lấy (fin, nguyên tử) / đẩy (fout, phần dư xả ra trời) lưu chất trong PHA THỰC THỂ của chính nó.
 */

const grow32 = (a, n, fill = 0) => {
    if (a.length >= n)
        return a;
    const b = new Int32Array(Math.max(n, a.length * 2)).fill(fill);
    b.set(a);
    return b;
};
const grow8 = (a, n, fill = 0) => {
    if (a.length >= n)
        return a;
    const b = new Int8Array(Math.max(n, a.length * 2)).fill(fill);
    b.set(a);
    return b;
};
/** chia `total` cho các phần `parts` theo tỷ lệ (phần nguyên + phần dư lớn nhất, hoà → thứ tự trong mảng) — Σ kết quả = min(total, Σ parts) */
export function shareOut(total, parts) {
    let sum = 0;
    for (const p of parts)
        sum += p;
    if (sum <= total)
        return parts.slice();
    const out = parts.map((p) => Math.floor((total * p) / sum));
    let left = total - out.reduce((a, b) => a + b, 0);
    if (left > 0) {
        const order = parts.map((p, i) => [(total * p) % sum, i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
        for (const [, i] of order) {
            if (left <= 0)
                break;
            if (out[i] < parts[i]) {
                out[i]++;
                left--;
            }
        }
    }
    return out;
}
/**
 * Chia CÔNG BẰNG theo thời gian: như `shareOut` nhưng mỗi bên mang phần lẻ (định điểm 1/65 536) sang tick sau → về lâu dài mỗi bên nhận
 * ĐÚNG tỷ lệ (vd. 5 / tick chia 2 : 5 → 1,43 và 3,57 trung bình, không phải 1 và 4 mãi). `car` = mảng phần lẻ theo id thực thể.
 */
export function shareFair(total, parts, ents, car) {
    let sum = 0;
    for (const p of parts)
        sum += p;
    if (sum <= total)
        return parts.slice();
    const S = 65536;
    const want = parts.map((p, i) => Math.floor((total * p * S) / sum) + car[ents[i]]);
    const out = want.map((w, i) => Math.min(parts[i], Math.floor(w / S)));
    let over = out.reduce((a, b) => a + b, 0) - total;
    // vượt tổng (phần lẻ dồn) → bớt ở bên có phần lẻ còn lại nhỏ nhất (hoà → id lớn)
    while (over > 0) {
        let j = -1;
        for (let i = 0; i < out.length; i++)
            if (out[i] > 0 && (j < 0 || want[i] - out[i] * S < want[j] - out[j] * S))
                j = i;
        if (j < 0)
            break;
        out[j]--;
        over--;
    }
    out.forEach((o, i) => (car[ents[i]] = Math.max(0, Math.min(S - 1, want[i] - o * S))));
    return out;
}
export class Rs3 {
    tide = null;
    /** thể tích + món của từng ô ống / bể — CHỈ có nghĩa sau `flush()` (khi mạng đang sống, nguồn sự thật là Net.vol) */
    fv = new Int32Array(64);
    ft = new Int8Array(64);
    /** máy: tick xong mẻ cuối (−1 = chưa chạy — lò nguội) */
    lastEnd = new Int32Array(64).fill(-1);
    /** logic: đầu ra hiện hành, trạng thái (chốt / bộ đếm: số đếm · 2 + đầu vào trước) */
    lv = new Int8Array(64);
    ls = new Int32Array(64);
    /** điều khiển: −1 không có mạch trỏ vào; 0 tắt; 1 bật */
    ctl = new Int8Array(64).fill(-1);
    nets = [];
    /** id thực thể → chỉ số mạng (−1) */
    netOf = new Int32Array(64).fill(-1);
    dirty = true;
    /** máy chờ lưu chất (đánh thức cuối tick) */
    waitF = new Set();
    fIn = 0;
    fOut = 0;
    fLost = 0;
    fVent = 0;
    /** số lần mạch đổi trạng thái bơm / van giữa tắt ↔ bật (độ mòn — chỉ là số liệu, không vào băm) */
    toggles = 0;
    /** đã chuyển qua từng bơm / van ở tick gần nhất + cộng dồn (số liệu UI / chấm) */
    moved = new Int32Array(64);
    movedSum = new Int32Array(64);
    /** phần lẻ mang sang tick sau khi chia theo tỷ lệ: phía LẤY (bơm / van từ mạng nguồn, bến từ mạng kề) và phía ĐỔ (bơm vào mạng / bến) */
    carT = new Int32Array(64);
    carP = new Int32Array(64);
    ensure(n) {
        this.fv = grow32(this.fv, n);
        this.ft = grow8(this.ft, n);
        this.lastEnd = grow32(this.lastEnd, n, -1);
        this.lv = grow8(this.lv, n);
        this.ls = grow32(this.ls, n);
        this.ctl = grow8(this.ctl, n, -1);
        this.netOf = grow32(this.netOf, n, -1);
        this.moved = grow32(this.moved, n);
        this.movedSum = grow32(this.movedSum, n);
        this.carT = grow32(this.carT, n);
        this.carP = grow32(this.carP, n);
    }
    /** mực triều ở tick t (không có lịch → 9: mọi cửa lấy luôn ngập) */
    tideAt(t) {
        const T = this.tide;
        if (!T || !T.levels.length || T.period <= 0)
            return 9;
        const m = ((t % T.period) + T.period) % T.period;
        return T.levels[Math.floor((m * T.levels.length) / T.period)];
    }
    /** chia thể tích mỗi mạng về các ô (mức đều theo sức chứa; dư → id nhỏ) — trước khi dựng lại / băm / chụp */
    flush(sim) {
        for (const n of this.nets)
            distribute(sim, this, n);
    }
}
function cellCap(sim, e) {
    return sim.kind[e] === KIND.TANK ? Math.max(0, sim.p0[e]) : PIPE_CAP;
}
function distribute(sim, x, n) {
    let left = n.vol;
    for (const e of n.ents) {
        const v = n.cap > 0 ? Math.floor((n.vol * cellCap(sim, e)) / n.cap) : 0;
        x.fv[e] = v;
        x.ft[e] = n.vol > 0 ? n.fl : 0;
        left -= v;
    }
    for (const e of n.ents) {
        if (left <= 0)
            break;
        if (x.fv[e] < cellCap(sim, e)) {
            x.fv[e]++;
            x.ft[e] = n.fl;
            left--;
        }
    }
}
/** ô kề theo hướng d (−1 ngoài lưới) */
function nbCell(sim, c, d) {
    const x = (c % sim.W) + DX[d];
    const y = ((c / sim.W) | 0) + DY[d];
    return x < 0 || y < 0 || x >= sim.W || y >= sim.H ? -1 : y * sim.W + x;
}
function entAtCell(sim, c) {
    return c < 0 ? -1 : sim.cell[sim.at(c)];
}
/** dựng lại các mạng ống (thành phần liên thông của ống + bể), giữ thể tích theo ô — gọi khi lớp lưu chất đổi */
export function rebuildFluid(sim) {
    const x = sim.x3;
    x.flush(sim);
    x.nets = [];
    x.netOf.fill(-1);
    const stack = [];
    for (let e = 0; e < sim.maxId; e++) {
        if (!isFluidCell(sim.kind[e]) || x.netOf[e] >= 0)
            continue;
        const idx = x.nets.length;
        const ents = [];
        x.netOf[e] = idx;
        stack.push(e);
        while (stack.length) {
            const f = stack.pop();
            ents.push(f);
            const c = sim.cellOf(f);
            for (let d = 0; d < 4; d++) {
                const g = entAtCell(sim, nbCell(sim, c, d));
                if (g >= 0 && isFluidCell(sim.kind[g]) && x.netOf[g] < 0) {
                    x.netOf[g] = idx;
                    stack.push(g);
                }
            }
        }
        ents.sort((a, b) => a - b);
        // trộn hai lưu chất khác loại: loại nhiều hơn thắng (hoà → món nhỏ), phần kia mất
        const byFl = new Map();
        let cap = 0;
        for (const f of ents) {
            cap += cellCap(sim, f);
            if (x.fv[f] > 0)
                byFl.set(x.ft[f], (byFl.get(x.ft[f]) ?? 0) + x.fv[f]);
        }
        let fl = 0;
        let vol = 0;
        for (const [k, v] of [...byFl].sort((a, b) => a[0] - b[0]))
            if (v > vol) {
                fl = k;
                vol = v;
            }
        for (const [k, v] of byFl)
            if (k !== fl)
                x.fLost += v;
        if (vol > cap) {
            x.fLost += vol - cap;
            vol = cap;
        }
        x.nets.push({ key: ents[0], ents, cap, vol, fl: vol > 0 ? fl : 0 });
    }
    x.dirty = false;
}
/** gỡ một ô ống / bể: lưu chất trong ô đó mất (như món trên băng bị gỡ) — gọi TRƯỚC khi thực thể bị xoá */
export function fluidRemoved(sim, e) {
    const x = sim.x3;
    const n = x.netOf[e];
    if (n >= 0 && x.nets[n]) {
        const N = x.nets[n];
        distribute(sim, x, N);
        N.vol -= x.fv[e];
        N.cap -= cellCap(sim, e);
        N.ents = N.ents.filter((f) => f !== e);
    }
    x.netOf[e] = -1;
    x.fLost += x.fv[e];
    x.fv[e] = 0;
    x.ft[e] = 0;
}
/** mạng của ô c (−1 nếu ô không phải ống / bể) */
export function netAtCell(sim, c) {
    const e = entAtCell(sim, c);
    return e >= 0 && isFluidCell(sim.kind[e]) ? sim.x3.netOf[e] : -1;
}
/** mức (%) của mạng chứa ô c, −1 nếu không có */
export function levelAt(sim, c) {
    const n = netAtCell(sim, c);
    if (n < 0)
        return -1;
    const N = sim.x3.nets[n];
    return N.cap > 0 ? Math.floor((100 * N.vol) / N.cap) : 0;
}
// ───────────── máy dùng / thải lưu chất (pha thực thể) ─────────────
/** máy e bắt đầu mẻ cần `r.fin` (+ `extra` khi lò nguội): lấy NGUYÊN TỬ từ một mạng kề (thứ tự hướng 0..3) đủ lượng; thiếu → false + chờ */
export function fluidTake(sim, e, r, extra = 0) {
    if (!r.fin)
        return true;
    const x = sim.x3;
    const fl = r.fin[0];
    const q = r.fin[1] + extra;
    const c = sim.cellOf(e);
    for (let d = 0; d < 4; d++) {
        const n = netAtCell(sim, nbCell(sim, c, d));
        if (n < 0)
            continue;
        const N = x.nets[n];
        if (N.fl === fl && N.vol >= q) {
            N.vol -= q;
            if (N.vol === 0)
                N.fl = 0;
            x.fOut += q;
            return true;
        }
    }
    x.waitF.add(e);
    return false;
}
/** mặt xả của máy (cổng `fout`): bên TRÁI theo hướng máy */
export const exhaustDir = (dir) => (dir + 3) & 3;
/**
 * Máy CHỈ ra lưu chất (lò đốt) có BỘ ĐIỀU NHIỆT: chỉ bắt đầu mẻ khi mạng ở cổng xả DƯỚI NỬA sức chứa và còn đủ chỗ cho cả mẻ (không
 * đốt nhiên liệu ra trời; nửa trên để dành cho khói thu hồi — thu hồi thật sự bớt nhiên liệu). Máy có thành phẩm (lò nung) xả tự do.
 */
export function fluidRoom(sim, e, r) {
    if (!r.fout || r.outN > 0)
        return true;
    const x = sim.x3;
    const n = netAtCell(sim, nbCell(sim, sim.cellOf(e), exhaustDir(sim.dir[e])));
    if (n >= 0) {
        const N = x.nets[n];
        if ((N.vol === 0 || N.fl === r.fout[0]) && N.cap - N.vol >= r.fout[1] && N.vol * 2 < N.cap)
            return true;
    }
    x.waitF.add(e);
    return false;
}
/** máy e xong mẻ có `r.fout`: đẩy vào mạng ống ở mặt xả (trái) nếu còn chỗ, phần còn lại xả ra trời */
export function fluidPut(sim, e, r) {
    if (!r.fout)
        return;
    const x = sim.x3;
    const [fl, q] = r.fout;
    let left = q;
    x.fIn += q;
    const n = netAtCell(sim, nbCell(sim, sim.cellOf(e), exhaustDir(sim.dir[e])));
    if (n >= 0) {
        const N = x.nets[n];
        if (N.vol === 0 || N.fl === fl) {
            const m = Math.min(left, N.cap - N.vol);
            if (m > 0) {
                N.vol += m;
                N.fl = fl;
                left -= m;
            }
        }
    }
    x.fVent += left;
}
// ───────────── điều khiển (đọc từ lõi) ─────────────
/** thực thể e bị mạch logic TẮT (bơm / van / tay gắp); bộ chia đọc `ctl` trực tiếp */
export const ctlOff = (sim, e) => sim.x3 !== null && sim.x3.ctl[e] === 0;
// ───────────── pha rs3 cuối tick ─────────────
export function rs3Tick(sim) {
    const x = sim.x3;
    if (x.dirty)
        rebuildFluid(sim);
    logicPhase(sim, x);
    fluidPhase(sim, x);
    if (x.waitF.size) {
        const w = [...x.waitF].sort((a, b) => a - b);
        x.waitF.clear();
        for (const e of w)
            if (sim.kind[e] === KIND.MACHINE)
                sim.wakeEnt(e);
    }
}
/** ô logic e: các ô logic khác có ô TRƯỚC trỏ vào e, kèm phía (0 trái, 1 sau, 2 phải — theo hướng của e) */
function logicInputs(sim, e) {
    const c = sim.cellOf(e);
    const out = [];
    for (let d = 0; d < 4; d++) {
        const f = entAtCell(sim, nbCell(sim, c, d));
        if (f < 0 || !isLogicKind(sim.kind[f]))
            continue;
        // f ở hướng d của e; f trỏ vào e ⇔ hướng của f = ngược d
        if (sim.dir[f] !== ((d + 2) & 3))
            continue;
        const rel = (d - sim.dir[e] + 4) & 3; // 0 trước, 1 phải, 2 sau, 3 trái
        if (rel === 0)
            continue;
        out.push([f, rel === 3 ? 0 : rel === 2 ? 1 : 2]);
    }
    return out;
}
/** số món ở ô c: kho → số món; máy → thành phẩm chờ; ô băng → số món của đoạn chứa ô */
function countAt(sim, c) {
    if (c < 0)
        return 0;
    const f = entAtCell(sim, c);
    if (f < 0)
        return 0;
    const k = sim.kind[f];
    if (k === KIND.CHEST)
        return sim.chestCount(f);
    if (k === KIND.MACHINE)
        return sim.outN[f];
    if (k === KIND.BELT) {
        const s = sim.segOf[sim.at(c)];
        return s >= 0 ? sim.rbCnt[s] : 0;
    }
    return 0;
}
function sensorValue(sim, x, e) {
    const c = sim.cellOf(e);
    const back = nbCell(sim, c, (sim.dir[e] + 2) & 3);
    const thr = sim.p1[e];
    switch (sim.p0[e]) {
        case SENSE.LEVEL: {
            const l = levelAt(sim, back);
            return l >= 0 && l >= thr ? 1 : 0;
        }
        case SENSE.STOCK:
            return countAt(sim, back) >= thr ? 1 : 0;
        case SENSE.ITEM:
            return countAt(sim, back) >= Math.max(1, thr) ? 1 : 0;
        case SENSE.BATCH: {
            const v = countAt(sim, back);
            return v >= Math.max(1, thr) ? 1 : v === 0 ? 0 : x.lv[e];
        }
        case SENSE.TIDE:
            return x.tideAt(sim.tick) >= thr ? 1 : 0;
    }
    return 0;
}
function logicPhase(sim, x) {
    // đầu ra mới từ đầu ra cũ (đồng bộ)
    const nv = [];
    for (let e = 0; e < sim.maxId; e++) {
        const k = sim.kind[e];
        if (k === KIND.SENSOR)
            nv.push([e, sensorValue(sim, x, e), 0]);
        else if (k === KIND.GATE) {
            const ins = logicInputs(sim, e);
            let any = 0;
            let all = ins.length ? 1 : 0;
            let par = 0;
            let set = 0;
            let reset = 0;
            for (const [f, side] of ins) {
                const v = x.lv[f];
                any |= v;
                all &= v;
                par ^= v;
                if (side === 2)
                    reset |= v;
                else
                    set |= v;
            }
            let out = 0;
            let st = x.ls[e];
            switch (sim.p0[e]) {
                case GATE.AND:
                    out = all;
                    break;
                case GATE.OR:
                    out = any;
                    break;
                case GATE.NOT:
                    out = any ? 0 : 1;
                    break;
                case GATE.XOR:
                    out = par;
                    break;
                case GATE.LATCH:
                    // chốt SR: xoá thắng (an toàn — bơm tắt khi cả hai cùng bật)
                    out = reset ? 0 : set ? 1 : x.lv[e];
                    break;
                case GATE.COUNT: {
                    // đếm sườn lên của OR(vào); đủ p1 → xuất 1 trong MỘT tick rồi về 0 (chia tần)
                    const prev = st & 1;
                    let n = st >> 1;
                    if (any && !prev)
                        n++;
                    const lim = Math.max(1, sim.p1[e]);
                    if (n >= lim) {
                        out = 1;
                        n = 0;
                    }
                    st = n * 2 + any;
                    break;
                }
            }
            nv.push([e, out, st]);
        }
    }
    for (const [e, v, st] of nv) {
        x.lv[e] = v;
        x.ls[e] = st;
    }
    // điều khiển: ô trước của mọi ô logic (không phải ô logic) — OR của các mạch trỏ vào
    const ctl = new Map();
    for (const [e] of nv) {
        const f = entAtCell(sim, nbCell(sim, sim.cellOf(e), sim.dir[e]));
        if (f < 0 || isLogicKind(sim.kind[f]))
            continue;
        const k = sim.kind[f];
        if (k !== KIND.PUMP && k !== KIND.VALVE && k !== KIND.SPLIT && k !== KIND.INSERTER)
            continue;
        ctl.set(f, (ctl.get(f) ?? 0) | x.lv[e]);
    }
    for (let f = 0; f < sim.maxId; f++) {
        const k = sim.kind[f];
        if (k !== KIND.PUMP && k !== KIND.VALVE && k !== KIND.SPLIT && k !== KIND.INSERTER) {
            x.ctl[f] = -1;
            continue;
        }
        const v = ctl.has(f) ? ctl.get(f) : -1;
        if (x.ctl[f] !== v) {
            if ((k === KIND.PUMP || k === KIND.VALVE) && x.ctl[f] >= 0 && v >= 0)
                x.toggles++;
            x.ctl[f] = v;
            if (k === KIND.SPLIT || k === KIND.INSERTER)
                sim.wakeEnt(f);
        }
    }
}
/** đầu bơm / van: −2 = biển (cửa lấy nước), −3 = bến lưu chất (id trong `sink`), ≥ 0 = mạng, −1 = không có */
function endOf(sim, x, c, front) {
    if (c < 0)
        return { n: -1, sink: -1, seaH: 0 };
    const e = entAtCell(sim, c);
    if (e >= 0) {
        if (isFluidCell(sim.kind[e]))
            return { n: x.netOf[e], sink: -1, seaH: 0 };
        if (front && sim.kind[e] === KIND.SINK && isFluidItem(sim.p0[e]))
            return { n: -3, sink: e, seaH: 0 };
        return { n: -1, sink: -1, seaH: 0 };
    }
    const [land, h, tf] = sim.terrainAt(c);
    if (!front && !land && tf & TER.WATER)
        return { n: -2, sink: -1, seaH: h };
    return { n: -1, sink: -1, seaH: 0 };
}
/** nhu cầu còn lại của bến lưu chất trong tick này (p2 = nhu cầu / tick; 0 = không giới hạn) */
const sinkRoom = (sim, e, recv) => (sim.p2[e] > 0 ? Math.max(0, sim.p2[e] - (recv.get(e) ?? 0)) : Infinity);
function fluidPhase(sim, x) {
    const tide = x.tideAt(sim.tick);
    const recv = new Map();
    const acts = [];
    for (let e = 0; e < sim.maxId; e++) {
        const k = sim.kind[e];
        if (k !== KIND.PUMP && k !== KIND.VALVE)
            continue;
        x.moved[e] = 0;
        if (x.ctl[e] === 0)
            continue;
        const c = sim.cellOf(e);
        const d = sim.dir[e];
        const a = endOf(sim, x, nbCell(sim, c, (d + 2) & 3), false);
        const b = endOf(sim, x, nbCell(sim, c, d), true);
        if (a.n === -1 || b.n === -1)
            continue;
        if (k === KIND.VALVE && a.n < 0)
            continue;
        let req = k === KIND.PUMP ? PUMP_RATE : VALVE_RATE;
        let fl = ITEM.WATER;
        if (a.n === -2) {
            // cửa lấy nước: hút khi mực triều cao hơn đáy ô nước sau bơm
            if (tide <= a.seaH)
                continue;
        }
        else {
            const N = x.nets[a.n];
            if (!N || N.vol <= 0)
                continue;
            fl = N.fl;
            if (k === KIND.VALVE)
                req = Math.min(req, Math.max(0, N.vol - Math.floor((N.cap * Math.max(0, Math.min(100, sim.p1[e]))) / 100)));
        }
        if (b.n === -3 && sim.p0[b.sink] !== fl)
            continue;
        if (b.n >= 0 && b.n === a.n)
            continue;
        if (req > 0)
            acts.push({ e, src: a.n, dst: b.n, sink: b.sink, req, fl, g: 0 });
    }
    // 1. mạng nguồn: chia theo tỷ lệ yêu cầu
    const bySrc = new Map();
    for (const a of acts) {
        if (a.src === -2)
            a.g = a.req;
        else {
            const l = bySrc.get(a.src) ?? [];
            l.push(a);
            bySrc.set(a.src, l);
        }
    }
    for (const [n, l] of bySrc) {
        const s = shareFair(x.nets[n].vol, l.map((a) => a.req), l.map((a) => a.e), x.carT);
        l.forEach((a, i) => (a.g = s[i]));
    }
    // 2. mạng đích: chia chỗ theo tỷ lệ; khác lưu chất với mạng đích đang chứa → 0 (mạng rỗng nhận lưu chất của bơm id nhỏ nhất)
    const byDst = new Map();
    for (const a of acts) {
        if (a.dst < 0)
            continue;
        const l = byDst.get(a.dst) ?? [];
        l.push(a);
        byDst.set(a.dst, l);
    }
    // bến có nhu cầu giới hạn: chia nhu cầu theo tỷ lệ giữa các bơm đổ thẳng vào
    const bySink = new Map();
    for (const a of acts)
        if (a.dst === -3 && sim.p2[a.sink] > 0) {
            const l = bySink.get(a.sink) ?? [];
            l.push(a);
            bySink.set(a.sink, l);
        }
    for (const [e, l] of bySink) {
        const s = shareFair(sim.p2[e], l.map((a) => a.g), l.map((a) => a.e), x.carP);
        l.forEach((a, i) => (a.g = s[i]));
    }
    for (const [n, l] of byDst) {
        const N = x.nets[n];
        const fl = N.vol > 0 ? N.fl : l.find((a) => a.g > 0)?.fl ?? 0;
        for (const a of l)
            if (a.fl !== fl)
                a.g = 0;
        const s = shareFair(Math.max(0, N.cap - N.vol), l.map((a) => a.g), l.map((a) => a.e), x.carP);
        l.forEach((a, i) => (a.g = s[i]));
    }
    // 3. áp dụng (tổng ra ≤ V đầu pha, tổng vào ≤ chỗ đầu pha → 0 ≤ V ≤ sức chứa)
    for (const a of acts) {
        if (a.g <= 0)
            continue;
        if (a.src === -2)
            x.fIn += a.g;
        else {
            const S = x.nets[a.src];
            S.vol -= a.g;
            if (S.vol === 0)
                S.fl = 0;
        }
        if (a.dst >= 0) {
            const D = x.nets[a.dst];
            D.vol += a.g;
            D.fl = a.fl;
        }
        else {
            deliver(sim, x, a.sink, a.g);
            recv.set(a.sink, (recv.get(a.sink) ?? 0) + a.g);
        }
        x.moved[a.e] = a.g;
        x.movedSum[a.e] += a.g;
    }
    // 4. bến lưu chất hút mạng kề cùng loại theo nhu cầu còn lại; nhiều bến chung một mạng thiếu nước → chia theo TỶ LỆ nhu cầu
    const byNet = new Map();
    for (let e = 0; e < sim.maxId; e++) {
        if (sim.kind[e] !== KIND.SINK || !isFluidItem(sim.p0[e]))
            continue;
        const c = sim.cellOf(e);
        for (let d = 0; d < 4; d++) {
            const n = netAtCell(sim, nbCell(sim, c, d));
            if (n < 0)
                continue;
            const l = byNet.get(n) ?? [];
            if (!l.includes(e))
                l.push(e);
            byNet.set(n, l);
        }
    }
    for (const n of [...byNet.keys()].sort((a, b) => a - b)) {
        const N = x.nets[n];
        const l = byNet.get(n).filter((e) => N.vol > 0 && N.fl === sim.p0[e]);
        if (!l.length)
            continue;
        const req = l.map((e) => Math.min(N.vol, sinkRoom(sim, e, recv)));
        const s = shareFair(N.vol, req, l, x.carT);
        l.forEach((e, i) => {
            if (s[i] <= 0)
                return;
            deliver(sim, x, e, s[i]);
            recv.set(e, (recv.get(e) ?? 0) + s[i]);
            N.vol -= s[i];
        });
        if (N.vol === 0)
            N.fl = 0;
    }
}
function deliver(sim, x, e, q) {
    sim.got[e * ITEM_COUNT + sim.p0[e]] += q;
    x.fOut += q;
    if (sim.firstAt[e] < 0)
        sim.firstAt[e] = sim.tick;
    sim.crafts[e] += q;
}
// ───────────── băm / ảnh chụp ─────────────
export function rs3Hash(sim, mix) {
    const x = sim.x3;
    if (x.dirty)
        rebuildFluid(sim);
    x.flush(sim);
    mix(0x52533300);
    for (let e = 0; e < sim.maxId; e++) {
        if (!sim.kind[e])
            continue;
        mix(x.fv[e]);
        mix(x.ft[e]);
        mix(x.lastEnd[e]);
        mix(x.lv[e]);
        mix(x.ls[e]);
        mix(x.ctl[e]);
        mix(x.carT[e]);
        mix(x.carP[e]);
    }
    mix(x.fIn);
    mix(x.fOut);
    mix(x.fLost);
    mix(x.fVent);
}
export function rs3Snap(sim) {
    const x = sim.x3;
    if (x.dirty)
        rebuildFluid(sim);
    x.flush(sim);
    const fv = [];
    const le = [];
    const lg = [];
    const car = [];
    for (let e = 0; e < sim.maxId; e++) {
        const k = sim.kind[e];
        if (!k)
            continue;
        if (x.fv[e])
            fv.push(e, x.fv[e], x.ft[e]);
        if (k === KIND.MACHINE && x.lastEnd[e] >= 0)
            le.push(e, x.lastEnd[e]);
        if (isLogicKind(k) && (x.lv[e] || x.ls[e]))
            lg.push(e, x.lv[e], x.ls[e]);
        if (x.carT[e] || x.carP[e])
            car.push(e, x.carT[e], x.carP[e]);
    }
    return { tide: x.tide ? { period: x.tide.period, levels: [...x.tide.levels] } : null, fv, le, lg, car, cnt: [x.fIn, x.fOut, x.fLost, x.fVent] };
}
/** khôi phục SAU khi thực thể đã được dựng lại (ctl tính lại ở tick kế — lưu luôn để băm khớp) */
export function rs3Load(sim, s) {
    const x = sim.x3;
    x.tide = s.tide ? { period: s.tide.period, levels: [...s.tide.levels] } : null;
    for (let i = 0; i + 2 < s.fv.length; i += 3) {
        x.fv[s.fv[i]] = s.fv[i + 1];
        x.ft[s.fv[i]] = s.fv[i + 2];
    }
    for (let i = 0; i + 1 < s.le.length; i += 2)
        x.lastEnd[s.le[i]] = s.le[i + 1];
    for (let i = 0; i + 2 < s.lg.length; i += 3) {
        x.lv[s.lg[i]] = s.lg[i + 1];
        x.ls[s.lg[i]] = s.lg[i + 2];
    }
    const car = s.car ?? [];
    for (let i = 0; i + 2 < car.length; i += 3) {
        x.carT[car[i]] = car[i + 1];
        x.carP[car[i]] = car[i + 2];
    }
    [x.fIn, x.fOut, x.fLost, x.fVent] = s.cnt;
    x.dirty = true;
    // ctl được suy lại từ lv (OR các mạch trỏ vào) — đúng như cuối tick đã chụp
    for (let f = 0; f < sim.maxId; f++)
        x.ctl[f] = -1;
    for (let e = 0; e < sim.maxId; e++) {
        if (!isLogicKind(sim.kind[e]))
            continue;
        const f = entAtCell(sim, nbCell(sim, sim.cellOf(e), sim.dir[e]));
        if (f < 0)
            continue;
        const k = sim.kind[f];
        if (k !== KIND.PUMP && k !== KIND.VALVE && k !== KIND.SPLIT && k !== KIND.INSERTER)
            continue;
        x.ctl[f] = Math.max(0, x.ctl[f]) | x.lv[e];
    }
}
/** đặt sẵn lưu chất vào ô ống / bể (dựng màn / bàn thử — trước tick đầu; phần vượt sức chứa bỏ) */
export function seedFluid(sim, x, y, fl, vol) {
    const e = sim.entAt(x, y);
    if (e < 0 || !isFluidCell(sim.kind[e]) || !sim.x3)
        return;
    const X = sim.x3;
    if (X.dirty)
        rebuildFluid(sim);
    X.flush(sim);
    const old = X.fv[e];
    X.fv[e] = Math.min(cellCap(sim, e), vol);
    X.ft[e] = fl;
    X.fIn += X.fv[e] - old;
    // thể tích các mạng đã nằm ở fv (flush) → dựng lại từ fv, không chia lại từ mạng cũ
    X.nets = [];
    rebuildFluid(sim);
}
/** tổng lưu chất đang nằm trong các mạng (kiểm bảo toàn: fIn = trong mạng + fOut + fLost + fVent) */
export function fluidStored(sim) {
    const x = sim.x3;
    if (x.dirty)
        rebuildFluid(sim);
    return x.nets.reduce((a, n) => a + n.vol, 0);
}
/**
 * Số liệu giao diện (gửi kèm `stats` của Worker): mực triều + mỗi thực thể rs3 một bộ 4 số [id, a, b, c]:
 * ống / bể → [id, thể tích mạng, sức chứa mạng, món]; bơm / van → [id, lượng chuyển / tick, điều khiển (−1 / 0 / 1), 0];
 * cảm biến / cổng → [id, đầu ra, trạng thái, 0].
 */
export const RS3_STAT_STRIDE = 4;
export function rs3Stats(sim) {
    const x = sim.x3;
    if (x.dirty)
        rebuildFluid(sim);
    const ent = [];
    for (let e = 0; e < sim.maxId; e++) {
        const k = sim.kind[e];
        if (isFluidCell(k)) {
            const n = x.nets[x.netOf[e]];
            ent.push(e, n ? n.vol : 0, n ? n.cap : 0, n ? n.fl : 0);
        }
        else if (k === KIND.PUMP || k === KIND.VALVE)
            ent.push(e, x.moved[e], x.ctl[e], 0);
        else if (isLogicKind(k))
            ent.push(e, x.lv[e], x.ls[e], 0);
    }
    return { tide: x.tideAt(sim.tick), ent };
}
/** số liệu UI: mỗi mạng [khoá, thể tích, sức chứa, món], mỗi bơm / van [id, đã chuyển tick vừa rồi, điều khiển] */
export function fluidStats(sim) {
    const x = sim.x3;
    if (x.dirty)
        rebuildFluid(sim);
    return {
        tide: x.tideAt(sim.tick),
        nets: x.nets.map((n) => ({ key: n.key, ents: n.ents, vol: n.vol, cap: n.cap, fl: n.fl })),
        movers: (() => {
            const out = [];
            for (let e = 0; e < sim.maxId; e++)
                if (sim.kind[e] === KIND.PUMP || sim.kind[e] === KIND.VALVE)
                    out.push({ e, moved: x.moved[e], ctl: x.ctl[e] });
            return out;
        })(),
    };
}

// ─────────── lib/world/factory/rs4.ts ───────────
/**
 * Bộ luật 4 (rs4 — cờ `rs4` trên bộ luật 2, Giai đoạn 2 · B4): ĐƯỜNG THUỶ — luồng, bến sà lan, đèn tín hiệu khối / xích, sà lan.
 * Mô hình: xem chú thích ở defs.ts ("bộ luật 4"). Số nguyên, tất định; mọi trạng thái nằm trong băm + ảnh chụp; bộ luật 1 / 2 / 3
 * không chạm tới mô-đun này (sim.x4 = null) → fixture vàng y nguyên.
 *
 * Pha rs4 chạy CUỐI tick (sau pha đoạn + pha rs3, trước phần mở rộng khoa học), từng sà lan theo id ô sà lan TĂNG DẦN:
 *   1. tới ô kế (đi đủ BARGE_STEP tick) → nhả ô cũ; rời khối → nhả khoá khối đó;
 *   2. đang ở bến đích → bốc / dỡ một món mỗi DOCK_TICKS; đủ điều kiện rời bến (đầy / hết giờ / rỗng) → đổi vai, chọn bến kế;
 *   3. chưa có đường → chọn bến đúng vai (đường ngắn nhất + phạt 10 mỗi sà lan khác đang nhắm bến đó), tìm đường;
 *   4. bước: ô kế trống → giữ ô kế (đi 10 tick). Ô kế là ĐÈN → cần khoá khối sau đèn (đèn khối) / mọi khối tới đích (đèn xích):
 *      khối phải trống và không ai giữ — giữ NGUYÊN TỬ rồi mới vào đèn. Chờ quá BARGE_REPATH tick → tính lại đường tránh ô / khối bận.
 * Bốc từ KHO ở ô đất trước bến (đầu FIFO, cùng loại món đang chở); dỡ bằng `sim.offer` vào ô đất trước bến (bến nhận / kho / máy) —
 * đánh thức như tay gắp → ngủ = không ngủ. KẸT = vòng chờ (sà lan A chờ ô / khối của B, B chờ A…) đứng yên ≥ BARGE_STUCK tick.
 */

/** trạng thái sà lan (hiển thị + chấm) */
export const BST = { IDLE: 0, MOVE: 1, DOCK: 2, SIGNAL: 3, BLOCKED: 4 };
export class Rs4 {
    /** lớp luồng đổi → dựng lại khối + tính lại đường */
    dirty = true;
    barges = [];
    /** ô logic → id sà lan đang giữ ô (đứng hoặc đang đi vào) */
    occ = new Map();
    /** ô luồng → khoá khối (−1 = ô đèn) */
    blockOf = new Map();
    /** khoá khối → id sà lan đang giữ */
    res = new Map();
    /** bến (id thực thể, tăng dần) */
    docks = [];
    // ── số liệu (vào băm + ảnh chụp) ──
    trips = 0;
    shipped = 0;
    landed = 0;
    sigWait = 0;
    cellWait = 0;
    stuckTicks = 0;
    /** tick đầu tiên phát hiện kẹt (−1 = chưa) */
    stuckAt = -1;
    /** đang kẹt (tick này) */
    stuck = false;
    /** tổng món đang chở (bảo toàn: món trong công trình) */
    cargo() {
        let n = 0;
        for (const b of this.barges)
            n += b.n;
        return n;
    }
}
/** ô kề theo hướng d (−1 ngoài lưới) */
function nbLane(sim, c, d) {
    const x = (c % sim.W) + DX[d];
    const y = ((c / sim.W) | 0) + DY[d];
    return x < 0 || y < 0 || x >= sim.W || y >= sim.H ? -1 : y * sim.W + x;
}
function entAt(sim, c) {
    return c < 0 ? -1 : sim.cell[sim.at(c)];
}
const isLaneAt = (sim, c) => {
    const e = entAt(sim, c);
    return e >= 0 && isRs4Kind(sim.kind[e]);
};
/** sà lan đi được từ ô u sang ô kề theo hướng d? (ô đích; −1 = không). Luồng một chiều: ra chỉ theo dir, không vào ngược đầu */
export function laneStep(sim, u, d) {
    const v = nbLane(sim, u, d);
    if (v < 0)
        return -1;
    const ev = entAt(sim, v);
    if (ev < 0 || !isRs4Kind(sim.kind[ev]))
        return -1;
    const eu = entAt(sim, u);
    if (eu >= 0 && sim.kind[eu] === KIND.LANE && sim.p0[eu] === 1 && sim.dir[eu] !== d)
        return -1;
    if (sim.kind[ev] === KIND.LANE && sim.p0[ev] === 1 && d === opposite(sim.dir[ev]))
        return -1;
    return v;
}
/** dựng lại khối (thành phần liên thông của ô luồng không phải đèn) + danh sách bến; giữ khoá còn hợp lệ, buộc mọi sà lan tìm lại đường */
export function rebuildLanes(sim) {
    const x = sim.x4;
    x.dirty = false;
    x.blockOf.clear();
    x.docks = [];
    const cells = [];
    for (let e = 0; e < sim.maxId; e++) {
        const k = sim.kind[e];
        if (!isRs4Kind(k))
            continue;
        cells.push(sim.cellOf(e));
        if (k === KIND.DOCK)
            x.docks.push(e);
    }
    cells.sort((a, b) => a - b);
    for (const c of cells) {
        if (x.blockOf.has(c))
            continue;
        if (sim.kind[entAt(sim, c)] === KIND.SIGNAL) {
            x.blockOf.set(c, -1);
            continue;
        }
        // c là ô nhỏ nhất chưa thăm của khối → khoá chính tắc
        const st = [c];
        x.blockOf.set(c, c);
        while (st.length) {
            const u = st.pop();
            for (let d = 0; d < 4; d++) {
                const v = nbLane(sim, u, d);
                if (v < 0 || x.blockOf.has(v) || !isLaneAt(sim, v) || sim.kind[entAt(sim, v)] === KIND.SIGNAL)
                    continue;
                x.blockOf.set(v, c);
                st.push(v);
            }
        }
    }
    // khoá còn hợp lệ (khoá vẫn là ô nhỏ nhất của một khối) giữ lại; người giữ đầu tiên theo thứ tự id thắng
    x.res.clear();
    for (const b of x.barges) {
        b.held = b.held.filter((k) => x.blockOf.get(k) === k && !x.res.has(k));
        for (const k of b.held)
            x.res.set(k, b.id);
        b.path = [];
        b.pi = 0;
        if (b.goal >= 0 && sim.kind[b.goal] !== KIND.DOCK)
            b.goal = -1;
    }
}
/** ô sà lan vừa đặt → thêm sà lan rỗng tại ô đó (đi bốc) */
export function bargeCreated(sim, e) {
    const x = sim.x4;
    const c = sim.cellOf(e);
    const b = { id: e, cur: c, nxt: -1, t0: 0, n: 0, it: 0, born: [], phase: 0, goal: -1, arr: -1, lt: -1, path: [], pi: 0, wait: 0, st: BST.IDLE, held: [], wf: -1 };
    x.barges.push(b);
    x.barges.sort((a, z) => a.id - z.id);
    x.occ.set(c, e);
    x.dirty = true;
}
/** gỡ ô luồng: ô sà lan → gỡ sà lan (hàng mất); còn lại chỉ đánh dấu dựng lại (sim chặn gỡ ô có sà lan khác đang đứng / đi vào) */
export function laneRemoved(sim, e) {
    const x = sim.x4;
    x.dirty = true;
    if (sim.kind[e] !== KIND.BARGE)
        return;
    const i = x.barges.findIndex((b) => b.id === e);
    if (i < 0)
        return;
    const b = x.barges[i];
    sim.lost += b.n;
    if (x.occ.get(b.cur) === b.id)
        x.occ.delete(b.cur);
    if (b.nxt >= 0 && x.occ.get(b.nxt) === b.id)
        x.occ.delete(b.nxt);
    for (const k of b.held)
        if (x.res.get(k) === b.id)
            x.res.delete(k);
    x.barges.splice(i, 1);
}
/** có sà lan đứng / đi vào ô c (trừ sà lan `except`)? — chặn gỡ ô luồng dưới sà lan */
export function bargeAt(sim, c, except = -1) {
    const o = sim.x4?.occ.get(c);
    return o !== undefined && o !== except;
}
// ───────────── tìm đường ─────────────
/** heap nhị phân số nguyên (khoá = chi phí · N + ô) */
function hpush(h, v) {
    h.push(v);
    let i = h.length - 1;
    while (i > 0) {
        const p = (i - 1) >> 1;
        if (h[p] <= v)
            break;
        h[i] = h[p];
        i = p;
    }
    h[i] = v;
}
function hpop(h) {
    const top = h[0];
    const last = h.pop();
    if (h.length) {
        let i = 0;
        for (;;) {
            const l = 2 * i + 1;
            if (l >= h.length)
                break;
            const r = l + 1;
            const m = r < h.length && h[r] < h[l] ? r : l;
            if (h[m] >= last)
                break;
            h[i] = h[m];
            i = m;
        }
        h[i] = last;
    }
    return top;
}
/**
 * Dijkstra trên ô luồng từ `from` (chi phí 1 / ô; `avoid` → +6 ô có sà lan khác, +3 ô thuộc khối người khác giữ). Hoà → ô nhỏ hơn
 * (khoá heap) → tất định. Trả khoảng cách + ô trước của mọi ô tới được.
 */
function dijkstra(sim, from, me, avoid) {
    const x = sim.x4;
    const N = sim.W * sim.H;
    const dist = new Map([[from, 0]]);
    const prev = new Map();
    const h = [from];
    while (h.length) {
        const k = hpop(h);
        const c = k % N;
        const d = (k - c) / N;
        if (d > (dist.get(c) ?? Infinity))
            continue;
        for (let dir = 0; dir < 4; dir++) {
            const v = laneStep(sim, c, dir);
            if (v < 0)
                continue;
            let w = 1;
            if (avoid) {
                const o = x.occ.get(v);
                if (o !== undefined && o !== me)
                    w += 6;
                const bk = x.blockOf.get(v) ?? -1;
                const r = bk >= 0 ? x.res.get(bk) : undefined;
                if (r !== undefined && r !== me)
                    w += 3;
            }
            const nd = d + w;
            if (nd < (dist.get(v) ?? Infinity)) {
                dist.set(v, nd);
                prev.set(v, c);
                hpush(h, nd * N + v);
            }
        }
    }
    return { dist, prev };
}
function pathTo(prev, from, to) {
    const out = [];
    let c = to;
    while (c !== from) {
        out.push(c);
        const p = prev.get(c);
        if (p === undefined)
            return [];
        c = p;
    }
    return out.reverse();
}
/** chọn bến đúng vai + đường (true nếu có) */
function plan(sim, b, avoid) {
    const x = sim.x4;
    const { dist, prev } = dijkstra(sim, b.cur, b.id, avoid);
    let best = -1;
    let bs = Infinity;
    for (const d of x.docks) {
        if (sim.p0[d] !== b.phase)
            continue;
        const c = sim.cellOf(d);
        const dd = dist.get(c);
        if (dd === undefined)
            continue;
        let crowd = 0;
        for (const o of x.barges)
            if (o !== b && o.goal === d)
                crowd++;
        const s = dd + 10 * crowd;
        if (s < bs) {
            bs = s;
            best = d;
        }
    }
    b.goal = best;
    b.pi = 0;
    b.path = best >= 0 ? pathTo(prev, b.cur, sim.cellOf(best)) : [];
    prune(x, b);
    return best >= 0;
}
/** đổi đường → nhả khoá khối không còn nằm trên đường mới và không đang đứng trong (tránh giữ khối "treo" mãi) */
function prune(x, b) {
    if (!b.held.length)
        return;
    const keep = new Set();
    for (const c of [b.cur, b.nxt, ...b.path]) {
        const k = c >= 0 ? (x.blockOf.get(c) ?? -1) : -1;
        if (k >= 0)
            keep.add(k);
    }
    for (const k of [...b.held])
        if (!keep.has(k))
            release(x, b, k);
}
/** tính lại đường tới bến đích hiện tại (tránh ô / khối bận) — khi đường cũ không còn đi được */
function replan(sim, b) {
    if (b.goal < 0)
        return;
    const { prev } = dijkstra(sim, b.cur, b.id, true);
    const p = pathTo(prev, b.cur, sim.cellOf(b.goal));
    if (p.length || sim.cellOf(b.goal) === b.cur) {
        b.path = p;
        b.pi = 0;
        prune(sim.x4, b);
    }
}
// ───────────── khối ─────────────
function blockBusy(x, k, me) {
    for (const o of x.barges) {
        if (o.id === me)
            continue;
        if (x.blockOf.get(o.cur) === k || (o.nxt >= 0 && x.blockOf.get(o.nxt) === k))
            return o.id;
    }
    const r = x.res.get(k);
    return r !== undefined && r !== me ? r : -1;
}
/** khối cần giữ để vào đèn ở path[pi]: đèn khối → khối đầu tiên sau đèn; đèn xích → mọi khối còn lại tới đích */
function needBlocks(sim, b, chain) {
    const x = sim.x4;
    const out = [];
    // khối đang đứng trong (quay đầu qua ô đèn rồi vào lại chính khối đó) không phải giành lại
    const own = x.blockOf.get(b.cur) ?? -1;
    for (let i = b.pi + 1; i < b.path.length; i++) {
        const k = x.blockOf.get(b.path[i]) ?? -1;
        if (k < 0)
            continue;
        if (k !== own && !out.includes(k))
            out.push(k);
        // đèn khối: chỉ khối ĐẦU TIÊN sau đèn (là khối đang đứng → không cần giữ gì)
        if (!chain)
            break;
    }
    return out;
}
function release(x, b, k) {
    if (x.res.get(k) === b.id)
        x.res.delete(k);
    b.held = b.held.filter((h) => h !== k);
}
// ───────────── bến ─────────────
/** bốc / dỡ một món (true nếu đã chuyển) */
function transfer(sim, b, dock) {
    const dc = sim.cellOf(dock);
    const d = sim.dir[dock];
    const t = nbLane(sim, dc, d);
    if (t < 0)
        return false;
    const g = entAt(sim, t);
    if (g < 0)
        return false;
    if (sim.p0[dock] === 0) {
        if (b.n >= BARGE_CAP || sim.kind[g] !== KIND.CHEST)
            return false;
        const q = sim.chest.get(g);
        if (!q || !q.n)
            return false;
        const it = q.item[q.head];
        if (b.n > 0 && it !== b.it)
            return false;
        const born = sim.trace ? q.born[q.head] : 0;
        sim.chestShift(q);
        sim.crafts[g]++;
        sim.wakeCell(t);
        b.it = it;
        b.n++;
        b.born.push(born);
        return true;
    }
    if (b.n <= 0)
        return false;
    if (!sim.offer(t, d, b.it, b.born[0] ?? 0, 0))
        return false;
    b.born.shift();
    b.n--;
    sim.x4.landed++;
    return true;
}
/** sà lan đang ở bến đích: bốc / dỡ + xét rời bến. Trả true nếu còn đậu */
function dockWork(sim, b) {
    const x = sim.x4;
    const dock = b.goal;
    if (b.arr < 0) {
        b.arr = sim.tick;
        b.lt = sim.tick;
    }
    if (sim.tick - b.lt >= DOCK_TICKS && transfer(sim, b, dock))
        b.lt = sim.tick;
    const load = sim.p0[dock] === 0;
    const rule = sim.p1[dock];
    const done = load ? b.n >= BARGE_CAP || (rule > 0 && sim.tick - b.arr >= rule * TPS) : b.n === 0;
    if (!done) {
        b.st = BST.DOCK;
        b.wait = 0;
        b.wf = -1;
        return true;
    }
    if (load && b.n > 0) {
        x.trips++;
        x.shipped += b.n;
    }
    b.phase = b.n > 0 ? 1 : 0;
    b.goal = -1;
    b.arr = -1;
    b.path = [];
    b.pi = 0;
    return false;
}
// ───────────── pha tick ─────────────
export function rs4Tick(sim) {
    const x = sim.x4;
    if (x.dirty)
        rebuildLanes(sim);
    const T = sim.tick;
    for (const b of x.barges) {
        // 1. tới ô kế
        if (b.nxt >= 0 && T >= b.t0 + BARGE_STEP) {
            const prev = b.cur;
            if (x.occ.get(prev) === b.id)
                x.occ.delete(prev);
            b.cur = b.nxt;
            b.nxt = -1;
            b.pi++;
            const kp = x.blockOf.get(prev) ?? -1;
            if (kp >= 0 && kp !== (x.blockOf.get(b.cur) ?? -1))
                release(x, b, kp);
        }
        if (b.nxt >= 0) {
            b.st = BST.MOVE;
            b.wait = 0;
            b.wf = -1;
            continue;
        }
        // 2. ở bến đích
        if (b.goal >= 0 && sim.kind[b.goal] === KIND.DOCK && sim.cellOf(b.goal) === b.cur && dockWork(sim, b))
            continue;
        // 3. đường (bến đích ngay ô đang đứng → cập bến luôn; rời ngay mà vẫn chọn lại bến này → chờ thêm một lượt)
        if (b.goal < 0 || sim.kind[b.goal] !== KIND.DOCK || b.pi >= b.path.length) {
            if (!plan(sim, b, true)) {
                b.st = BST.IDLE;
                b.wait = 0;
                b.wf = -1;
                continue;
            }
            if (sim.cellOf(b.goal) === b.cur && (dockWork(sim, b) || !plan(sim, b, true) || !b.path.length)) {
                if (b.st !== BST.DOCK)
                    b.st = BST.IDLE;
                continue;
            }
        }
        // 4. bước
        let n = b.path[b.pi];
        if (laneStep(sim, b.cur, dirOf(sim, b.cur, n)) !== n) {
            replan(sim, b);
            if (b.pi >= b.path.length)
                continue;
            n = b.path[b.pi];
        }
        const o = x.occ.get(n);
        let ok = o === undefined;
        let wf = o ?? -1;
        let sig = false;
        // đèn CÓ HƯỚNG: chỉ chặn sà lan đi CÙNG hướng đèn (dir); đi ngược chiều đèn = rời khối, qua tự do (như đèn một phía của đường ray)
        const se = entAt(sim, n);
        if (ok && sim.kind[se] === KIND.SIGNAL && dirOf(sim, b.cur, n) === sim.dir[se]) {
            sig = true;
            const need = needBlocks(sim, b, sim.p0[se] === 1);
            for (const k of need) {
                const by = blockBusy(x, k, b.id);
                if (by >= 0) {
                    ok = false;
                    wf = by;
                    break;
                }
            }
            if (ok)
                for (const k of need)
                    if (!b.held.includes(k)) {
                        x.res.set(k, b.id);
                        b.held.push(k);
                    }
        }
        if (ok) {
            x.occ.set(n, b.id);
            b.nxt = n;
            b.t0 = T;
            b.st = BST.MOVE;
            b.wait = 0;
            b.wf = -1;
            continue;
        }
        b.st = sig ? BST.SIGNAL : BST.BLOCKED;
        b.wf = wf;
        b.wait++;
        if (sig)
            x.sigWait++;
        else
            x.cellWait++;
        // chờ lâu: chọn lại bến + đường (tránh ô / khối bận, phạt bến đã có sà lan nhắm tới)
        if (b.wait % BARGE_REPATH === 0)
            plan(sim, b, true);
    }
    // KẸT: vòng trong đồ thị chờ, mọi sà lan trên vòng đứng ≥ BARGE_STUCK
    x.stuck = false;
    const byId = new Map(x.barges.map((b) => [b.id, b]));
    for (const b of x.barges) {
        if (b.wait < BARGE_STUCK)
            continue;
        let c = b;
        const seen = new Set();
        while (c && c.wait >= BARGE_STUCK && c.wf >= 0 && !seen.has(c.id)) {
            seen.add(c.id);
            c = byId.get(c.wf);
        }
        if (c && seen.has(c.id)) {
            x.stuck = true;
            break;
        }
    }
    if (x.stuck) {
        x.stuckTicks++;
        if (x.stuckAt < 0)
            x.stuckAt = T;
    }
}
function dirOf(sim, a, b) {
    const dx = (b % sim.W) - (a % sim.W);
    const dy = ((b / sim.W) | 0) - ((a / sim.W) | 0);
    for (let d = 0; d < 4; d++)
        if (DX[d] === dx && DY[d] === dy)
            return d;
    return 0;
}
// ───────────── băm / ảnh chụp / số liệu ─────────────
export function rs4Hash(sim, mix) {
    const x = sim.x4;
    mix(0x52533400);
    mix(x.dirty ? 1 : 0);
    mix(x.barges.length);
    for (const b of x.barges) {
        for (const v of [b.id, b.cur, b.nxt, b.t0, b.n, b.it, b.phase, b.goal, b.arr, b.lt, b.pi, b.wait, b.path.length, b.held.length])
            mix(v);
        for (const v of b.path)
            mix(v);
        for (const v of b.held)
            mix(v);
        for (const v of b.born)
            mix(v);
    }
    for (const v of [x.trips, x.shipped, x.landed, x.sigWait, x.cellWait, x.stuckTicks, x.stuckAt])
        mix(v);
}
export function rs4Snap(sim) {
    const x = sim.x4;
    const b = [];
    for (const s of x.barges)
        b.push(s.id, s.cur, s.nxt, s.t0, s.n, s.it, s.phase, s.goal, s.arr, s.lt, s.pi, s.wait, s.st, s.wf, s.born.length, ...s.born, s.path.length, ...s.path, s.held.length, ...s.held);
    return { b, d: x.dirty ? 1 : 0, cnt: [x.trips, x.shipped, x.landed, x.sigWait, x.cellWait, x.stuckTicks, x.stuckAt] };
}
export function rs4Load(sim, s) {
    const x = sim.x4;
    x.barges = [];
    x.occ.clear();
    x.res.clear();
    const a = s.b;
    let i = 0;
    while (i < a.length) {
        const [id, cur, nxt, t0, n, it, phase, goal, arr, lt, pi, wait, st, wf] = a.slice(i, i + 14);
        i += 14;
        const born = a.slice(i + 1, i + 1 + a[i]);
        i += 1 + a[i];
        const path = a.slice(i + 1, i + 1 + a[i]);
        i += 1 + a[i];
        const held = a.slice(i + 1, i + 1 + a[i]);
        i += 1 + a[i];
        x.barges.push({ id, cur, nxt, t0, n, it, born, phase, goal, arr, lt, path, pi, wait, st, held, wf });
        x.occ.set(cur, id);
        if (nxt >= 0)
            x.occ.set(nxt, id);
        for (const k of held)
            x.res.set(k, id);
    }
    [x.trips, x.shipped, x.landed, x.sigWait, x.cellWait, x.stuckTicks, x.stuckAt] = s.cnt;
    // khối dựng lại từ bố cục (khoá chính tắc = ô nhỏ nhất → trùng bản gốc); đường + khoá giữ nguyên. Ảnh chụp lúc lớp luồng vừa đổi
    // (chưa dựng lại) → để bẩn: tick kế dựng lại và bỏ đường y như bản gốc
    if (s.d) {
        x.dirty = true;
        return;
    }
    const keep = x.barges.map((b) => ({ path: b.path, pi: b.pi, goal: b.goal }));
    rebuildLanes(sim);
    x.barges.forEach((b, j) => Object.assign(b, keep[j]));
    for (const b of x.barges)
        for (const k of b.held)
            x.res.set(k, b.id);
}
/** số liệu khung cho cảnh: mỗi sà lan BARGE_FRAME số */
export const BARGE_FRAME = 10;
/**
 * [số sà lan, đang kẹt, …mỗi sà lan [id, x0, y0, x1, y1, t0, n, st, phase, wait], …mỗi đèn [id, đỏ 0/1]] — cảnh nội suy (x0, y0) →
 * (x1, y1) theo (tick − t0) / BARGE_STEP; đèn đỏ = khối ngay sau đèn (theo hướng đèn) đang bận
 */
export function rs4Frame(sim) {
    const x = sim.x4;
    if (x.dirty)
        rebuildLanes(sim);
    const sig = [];
    for (let e = 0; e < sim.maxId; e++) {
        if (sim.kind[e] !== KIND.SIGNAL)
            continue;
        // đèn nhìn về phía sà lan tới (ngược dir): ĐỎ khi khối ngay sau đèn (theo dir) đang có sà lan / bị giữ
        const ahead = nbLane(sim, sim.cellOf(e), sim.dir[e]);
        const k = ahead >= 0 ? (x.blockOf.get(ahead) ?? -1) : -1;
        sig.push(e, k >= 0 && blockBusy(x, k, -2) >= 0 ? 1 : 0);
    }
    const out = new Float32Array(2 + x.barges.length * BARGE_FRAME + sig.length);
    out[0] = x.barges.length;
    out[1] = x.stuck ? 1 : 0;
    let k = 2;
    for (const b of x.barges) {
        const to = b.nxt >= 0 ? b.nxt : b.cur;
        out[k++] = b.id;
        out[k++] = b.cur % sim.W;
        out[k++] = (b.cur / sim.W) | 0;
        out[k++] = to % sim.W;
        out[k++] = (to / sim.W) | 0;
        out[k++] = b.nxt >= 0 ? b.t0 : -1;
        out[k++] = b.n;
        out[k++] = b.st;
        out[k++] = b.phase;
        out[k++] = b.wait;
    }
    for (const v of sig)
        out[k++] = v;
    return out;
}
/** số liệu tổng (thẻ công trình / HUD): chuyến, món chở đi, món đã dỡ, đang kẹt */
export function rs4Stats(sim) {
    const x = sim.x4;
    return { trips: x.trips, shipped: x.shipped, landed: x.landed, stuck: x.stuck, stuckAt: x.stuckAt, barges: x.barges.length, cargo: x.cargo() };
}

// ─────────── lib/world/factory/rs5.ts ───────────
/**
 * Bộ luật 5 (rs5 — cờ `rs5` trên bộ luật 2, Giai đoạn 3 · B5): TRẠM KINH TUYẾN — cửa phóng theo cửa sổ + bệ đón + bão từ (tuỳ chọn).
 * Mô hình: xem chú thích ở defs.ts ("bộ luật 5"). Số nguyên, tất định; mọi trạng thái nằm trong băm + ảnh chụp; bộ luật 1 / 2 / 3 / 4
 * không chạm tới mô-đun này (sim.x5 = null) → fixture vàng y nguyên.
 *
 * Pha rs5 chạy CUỐI tick (sau pha đoạn + rs3 + rs4), theo thứ tự:
 *   1. khoang tới hạn ĐÁP (thứ tự phóng) → vào hàng đợi bệ đón (bệ đã bị gỡ → hàng mất, `lost`);
 *   2. mỗi bệ đón (id tăng) xuất tối đa MỘT kiện ra ô trước (`sim.offer` — như kho);
 *   3. mỗi cửa phóng (id tăng) đúng tick cửa sổ: ngắm bệ đón → kiểm bão → kiểm sàn đáp → phóng n = min(phễu, N, chỗ trống) kiện.
 * Phễu nhận hàng qua `sim.offer` (băng / tay gắp / bộ chia đổ vào; không nhận từ mặt phóng). Cửa phóng không có lượt thực thể; phóng
 * xong đánh thức ô của nó (băng đang chờ phễu có chỗ) → ngủ = không ngủ.
 */

/** lý do bỏ lỡ cửa sổ (thẻ công trình + chấm) */
export const MISS = { NONE: 0, EMPTY: 1, NOTARGET: 2, COLLIDE: 3, STORM: 4, FULL: 5 };
const SPEC = (tier) => LAUNCH_SPEC[tier ? 1 : 0];
export class Rs5 {
    faults;
    cool;
    /** phễu cửa phóng / hàng đợi bệ đón (id thực thể → FIFO) */
    q = new Map();
    flights = [];
    /** cửa phóng → [tick phóng gần nhất, số kiện, tick bỏ lỡ gần nhất, lý do, bỏ lỡ do sàn, bỏ lỡ do bão] */
    info = new Map();
    // ── số liệu (vào băm + ảnh chụp) ──
    launches = 0;
    sent = 0;
    landed = 0;
    /** cửa sổ bị hoãn vì sàn đáp bận / vì bão / bỏ trống (phễu rỗng hoặc chưa ngắm bệ) */
    collide = 0;
    storm = 0;
    idle = 0;
    constructor(o) {
        const opts = typeof o === "object" ? o : {};
        this.faults = (opts.faults ?? []).map((f) => ({ ...f }));
        this.cool = opts.cool ?? CATCH_COOL;
    }
    opts() {
        return { faults: this.faults.map((f) => ({ ...f })), cool: this.cool };
    }
    /** tổng món đang nằm trong phễu / bệ đón / khoang (bảo toàn) */
    cargo() {
        let n = 0;
        for (const v of this.q.values())
            n += v.it.length;
        for (const f of this.flights)
            n += f.it.length;
        return n;
    }
}
const qOf = (x, e) => {
    let v = x.q.get(e);
    if (!v) {
        v = { it: [], born: [] };
        x.q.set(e, v);
    }
    return v;
};
const infoOf = (x, e) => {
    let v = x.info.get(e);
    if (!v) {
        v = [-1, 0, -1, 0, 0, 0];
        x.info.set(e, v);
    }
    return v;
};
/** cửa sổ của cửa phóng e mở đúng tick t? (lịch tuyệt đối: (t − pha) chia hết cho chu kỳ) */
export function windowOpen(sim, e, t) {
    const s = SPEC(sim.p0[e]);
    const P = s.period * TPS;
    const r = (t - sim.p1[e] * TPS) % P;
    return t > 0 && r === 0;
}
/** số tick tới cửa sổ kế (> t) */
export function nextWindow(sim, e, t) {
    const P = SPEC(sim.p0[e]).period * TPS;
    const ph = sim.p1[e] * TPS;
    let r = (((ph - t) % P) + P) % P;
    if (r === 0)
        r = P;
    return r;
}
/** bệ đón đầu tiên trên đường bay của cửa phóng e (ô logic, −1 = không có trong tầm); khoảng cách ≥ 2 ô */
export function launchTarget(sim, e) {
    const c = sim.cellOf(e);
    const d = sim.dir[e];
    const x0 = c % sim.W;
    const y0 = (c / sim.W) | 0;
    const R = SPEC(sim.p0[e]).range;
    for (let k = 2; k <= R; k++) {
        const x = x0 + DX[d] * k;
        const y = y0 + DY[d] * k;
        if (x < 0 || y < 0 || x >= sim.W || y >= sim.H)
            return -1;
        const t = y * sim.W + x;
        const f = sim.cell[sim.at(t)];
        if (f >= 0 && sim.kind[f] === KIND.CATCH)
            return t;
    }
    return -1;
}
/** đường bay a → b (thẳng theo trục) có cắt vùng bão đang hoạt động ở tick t không */
function stormOn(sim, a, b, t) {
    const x = sim.x5;
    if (!x.faults.length)
        return false;
    const ax = a % sim.W;
    const ay = (a / sim.W) | 0;
    const bx = b % sim.W;
    const by = (b / sim.W) | 0;
    const lx = Math.min(ax, bx);
    const hx = Math.max(ax, bx);
    const ly = Math.min(ay, by);
    const hy = Math.max(ay, by);
    for (const f of x.faults)
        if (t >= f.from && t < f.to && f.x0 <= hx && f.x1 >= lx && f.y0 <= hy && f.y1 >= ly)
            return true;
    return false;
}
/** vùng bão đang hoạt động ở tick t (hiển thị) */
export function activeStorms(sim, t = sim.tick) {
    return sim.x5 ? sim.x5.faults.filter((f) => t >= f.from && t < f.to) : [];
}
// ───────────── vào / gỡ ─────────────
/** sim.offer → phễu cửa phóng (không nhận từ mặt phóng; tối đa một khoang) */
export function launchOffer(sim, e, d, item, bornT) {
    if (d === opposite(sim.dir[e]))
        return false;
    const v = qOf(sim.x5, e);
    if (v.it.length >= SPEC(sim.p0[e]).n)
        return false;
    v.it.push(item);
    v.born.push(sim.trace ? bornT : 0);
    return true;
}
/** phễu / bệ đón có món đang chờ ra (inputReady của chỗ gộp) */
export function rs5Ready(sim, e) {
    return sim.kind[e] === KIND.CATCH && (sim.x5?.q.get(e)?.it.length ?? 0) > 0;
}
export function rs5Count(sim, e) {
    return sim.x5?.q.get(e)?.it.length ?? 0;
}
/** gỡ cửa phóng / bệ đón: hàng trong đó mất (khoang đang bay tới bệ đã gỡ sẽ mất khi đáp) */
export function rs5Removed(sim, e) {
    const x = sim.x5;
    const v = x.q.get(e);
    if (v)
        sim.lost += v.it.length;
    x.q.delete(e);
    x.info.delete(e);
}
// ───────────── pha tick ─────────────
export function rs5Tick(sim) {
    const x = sim.x5;
    const T = sim.tick;
    // 1. đáp
    if (x.flights.length) {
        const keep = [];
        for (const f of x.flights) {
            if (f.land > T) {
                keep.push(f);
                continue;
            }
            const g = sim.cell[sim.at(f.to)];
            if (g >= 0 && sim.kind[g] === KIND.CATCH) {
                const v = qOf(x, g);
                for (let i = 0; i < f.it.length; i++) {
                    v.it.push(f.it[i]);
                    v.born.push(f.born[i]);
                }
                x.landed += f.it.length;
            }
            else
                sim.lost += f.it.length;
        }
        x.flights = keep;
    }
    // 2. bệ đón xuất ra ô trước + 3. cửa sổ phóng (id tăng)
    for (let e = 0; e < sim.maxId; e++) {
        const k = sim.kind[e];
        if (k === KIND.CATCH) {
            const v = x.q.get(e);
            if (!v || !v.it.length)
                continue;
            const t = sim.outCell(sim.cellOf(e), sim.dir[e]);
            if (t >= 0 && sim.offer(t, sim.dir[e], v.it[0], v.born[0], sim.dir[e] * 2)) {
                v.it.shift();
                v.born.shift();
                sim.crafts[e]++;
            }
            continue;
        }
        if (k !== KIND.LAUNCH || !windowOpen(sim, e, T))
            continue;
        const inf = infoOf(x, e);
        const miss = (why) => {
            inf[2] = T;
            inf[3] = why;
            if (why === MISS.COLLIDE) {
                inf[4]++;
                x.collide++;
            }
            else if (why === MISS.STORM) {
                inf[5]++;
                x.storm++;
            }
            else
                x.idle++;
        };
        const hop = x.q.get(e);
        if (!hop || !hop.it.length) {
            miss(MISS.EMPTY);
            continue;
        }
        const tc = launchTarget(sim, e);
        if (tc < 0) {
            miss(MISS.NOTARGET);
            continue;
        }
        const c = sim.cellOf(e);
        if (stormOn(sim, c, tc, T)) {
            miss(MISS.STORM);
            continue;
        }
        const land = T + FLIGHT_TICKS;
        let inAir = 0;
        let clash = false;
        for (const f of x.flights) {
            if (f.to !== tc)
                continue;
            inAir += f.it.length;
            if (Math.abs(f.land - land) < x.cool)
                clash = true;
        }
        if (clash) {
            miss(MISS.COLLIDE);
            continue;
        }
        const g = sim.cell[sim.at(tc)];
        const free = CATCH_CAP - (x.q.get(g)?.it.length ?? 0) - inAir;
        const n = Math.min(hop.it.length, SPEC(sim.p0[e]).n, free);
        if (n <= 0) {
            miss(MISS.FULL);
            continue;
        }
        const it = hop.it.splice(0, n);
        const born = hop.born.splice(0, n);
        x.flights.push({ from: e, to: tc, t0: T, land, it, born });
        x.launches++;
        x.sent += n;
        inf[0] = T;
        inf[1] = n;
        inf[3] = MISS.NONE;
        sim.wakeCell(c);
    }
}
// ───────────── băm / ảnh chụp / số liệu ─────────────
export function rs5Hash(sim, mix) {
    const x = sim.x5;
    mix(0x52533500);
    mix(x.cool);
    mix(x.faults.length);
    for (const f of x.faults)
        for (const v of [f.x0, f.y0, f.x1, f.y1, f.from, f.to])
            mix(v);
    const ids = [...x.q.keys()].sort((a, b) => a - b);
    for (const e of ids) {
        const v = x.q.get(e);
        if (!v.it.length)
            continue;
        mix(e);
        mix(v.it.length);
        for (const i of v.it)
            mix(i);
        for (const b of v.born)
            mix(b);
    }
    mix(x.flights.length);
    for (const f of x.flights) {
        for (const v of [f.from, f.to, f.t0, f.land, f.it.length])
            mix(v);
        for (const i of f.it)
            mix(i);
        for (const b of f.born)
            mix(b);
    }
    const ls = [...x.info.keys()].sort((a, b) => a - b);
    for (const e of ls) {
        mix(e);
        for (const v of x.info.get(e))
            mix(v);
    }
    for (const v of [x.launches, x.sent, x.landed, x.collide, x.storm, x.idle])
        mix(v);
}
export function rs5Snap(sim) {
    const x = sim.x5;
    const q = [];
    for (const e of [...x.q.keys()].sort((a, b) => a - b)) {
        const v = x.q.get(e);
        if (v.it.length)
            q.push(e, v.it.length, ...v.it, ...v.born);
    }
    const f = [];
    for (const fl of x.flights)
        f.push(fl.from, fl.to, fl.t0, fl.land, fl.it.length, ...fl.it, ...fl.born);
    const l = [];
    for (const e of [...x.info.keys()].sort((a, b) => a - b))
        l.push(e, ...x.info.get(e));
    return { q, f, l, cnt: [x.launches, x.sent, x.landed, x.collide, x.storm, x.idle], opts: x.opts() };
}
export function rs5Load(sim, s) {
    const x = sim.x5;
    x.faults = (s.opts.faults ?? []).map((f) => ({ ...f }));
    x.cool = s.opts.cool ?? CATCH_COOL;
    x.q.clear();
    x.flights = [];
    x.info.clear();
    let i = 0;
    while (i < s.q.length) {
        const e = s.q[i];
        const n = s.q[i + 1];
        x.q.set(e, { it: s.q.slice(i + 2, i + 2 + n), born: s.q.slice(i + 2 + n, i + 2 + 2 * n) });
        i += 2 + 2 * n;
    }
    i = 0;
    while (i < s.f.length) {
        const [from, to, t0, land, n] = s.f.slice(i, i + 5);
        x.flights.push({ from, to, t0, land, it: s.f.slice(i + 5, i + 5 + n), born: s.f.slice(i + 5 + n, i + 5 + 2 * n) });
        i += 5 + 2 * n;
    }
    for (let j = 0; j + 7 <= s.l.length; j += 7)
        x.info.set(s.l[j], s.l.slice(j + 1, j + 7));
    [x.launches, x.sent, x.landed, x.collide, x.storm, x.idle] = s.cnt;
}
/** số liệu khung cho cảnh: mỗi cửa phóng LAUNCH_FRAME số, mỗi khoang FLIGHT_FRAME số, mỗi vùng bão 4 số */
export const LAUNCH_FRAME = 11;
export const FLIGHT_FRAME = 7;
/**
 * [số cửa phóng, số khoang, số vùng bão, …mỗi cửa [id, x, y, đích x, đích y (−1), phễu, N, tick tới cửa sổ, tick phóng gần nhất, tick
 * bỏ lỡ gần nhất, lý do], …mỗi khoang [x0, y0, x1, y1, t0, tick đáp, số kiện], …mỗi vùng bão đang / sắp (≤ 5 s) hoạt động [x0, y0, x1,
 * y1]] — cảnh vẽ khoang theo cung (t − t0) / (đáp − t0)
 */
export function rs5Frame(sim) {
    const x = sim.x5;
    const L = [];
    for (let e = 0; e < sim.maxId; e++) {
        if (sim.kind[e] !== KIND.LAUNCH)
            continue;
        const c = sim.cellOf(e);
        const tc = launchTarget(sim, e);
        const inf = x.info.get(e) ?? [-1, 0, -1, 0, 0, 0];
        L.push(e, c % sim.W, (c / sim.W) | 0, tc < 0 ? -1 : tc % sim.W, tc < 0 ? -1 : (tc / sim.W) | 0, x.q.get(e)?.it.length ?? 0, SPEC(sim.p0[e]).n, nextWindow(sim, e, sim.tick), inf[0], inf[2], inf[3]);
    }
    const F = [];
    for (const f of x.flights) {
        const a = sim.cellOf(f.from);
        F.push(a % sim.W, (a / sim.W) | 0, f.to % sim.W, (f.to / sim.W) | 0, f.t0, f.land, f.it.length);
    }
    const S = [];
    for (const f of x.faults)
        if (sim.tick + 5 * TPS >= f.from && sim.tick < f.to)
            S.push(f.x0, f.y0, f.x1, f.y1);
    const out = new Float32Array(3 + L.length + F.length + S.length);
    out[0] = L.length / LAUNCH_FRAME;
    out[1] = F.length / FLIGHT_FRAME;
    out[2] = S.length / 4;
    out.set(L, 3);
    out.set(F, 3 + L.length);
    out.set(S, 3 + L.length + F.length);
    return out;
}
/** số liệu tổng (thẻ công trình / HUD): khoang đã phóng, kiện đã chở / đã đáp, cửa sổ hoãn vì sàn / bão, bỏ trống; theo từng cửa phóng */
export function rs5Stats(sim) {
    const x = sim.x5;
    const per = [];
    for (const [e, v] of [...x.info.entries()].sort((a, b) => a[0] - b[0]))
        per.push(e, v[1], v[4], v[5], v[3]);
    return { launches: x.launches, sent: x.sent, landed: x.landed, collide: x.collide, storm: x.storm, idle: x.idle, storming: activeStorms(sim).length > 0, per };
}

// ─────────── lib/world/factory/inserter.ts ───────────
/**
 * Tay gắp (bộ luật 2 — RESEARCH_PHASE1_CODEX.md §1.2).
 *
 * Ô tay là bản lề, `dir` chỉ về đích thả. Tay thường / lọc lấy ở c − dir, thả ở c + dir; tay dài lấy ở c − 2·dir, thả ở c + 2·dir
 * (hai ô trung gian phải trống hoặc là băng thường — `insValid`). Máy trạng thái:
 *   READY  lấy đúng một món ở tick t → OUT, hẹn thả t + quay;
 *   OUT    tới hạn: thả; đích từ chối → HOLD (chờ "ô thả có chỗ");
 *   HOLD   thử thả mỗi lần được đánh thức; thả được ở u → BACK, hẹn về u + quay;
 *   BACK   tới hạn → READY và lấy NGAY trong cùng lượt.
 * Chu kỳ khi nguồn đầy, đích thoáng: 10 + 10 tick → 60 món/phút (tay dài 12 + 12 → 50/phút).
 *
 * Lấy (trong lượt của tay, pha thực thể — trước khi đoạn tiến): băng = món gần mép ra nhất trong ô lấy (ô lấy luôn là ĐUÔI đoạn,
 * xem topo.ts), tay thường chỉ xét món đầu, tay lọc xét lần lượt; máy = thành phẩm ở mặt đầu ra (chính: trước, phụ: phải); kho = đầu
 * FIFO ở mặt xuất; nguồn đều = món đã tới hạn ở cửa xuất (khởi động đồng hồ lần phát sau). Bộ chia KHÔNG bị kéo: bộ chia tự giao
 * món cho tay READY đặt ở một ngả ra (`tryPushToInserter`). Tay rảnh chỉ lấy món mà đích chấp nhận về LOẠI (đầy tạm thời vẫn lấy).
 */


export function insPickCell(sim, e) {
    return sim.nbk(sim.cellOf(e), opposite(sim.dir[e]), INS_REACH[sim.p0[e]] ?? 1);
}
export function insDropCell(sim, e) {
    return sim.nbk(sim.cellOf(e), sim.dir[e], INS_REACH[sim.p0[e]] ?? 1);
}
/** hình học hợp lệ: hai đầu trong lưới; tay dài: hai ô trung gian trống hoặc băng thường (cao độ kiểm khi đặt) */
export function insGeomValid(sim, e) {
    const c = sim.cellOf(e);
    const d = sim.dir[e];
    const r = INS_REACH[sim.p0[e]] ?? 1;
    if (sim.nbk(c, d, r) < 0 || sim.nbk(c, opposite(d), r) < 0)
        return false;
    if (r === 2)
        for (const k of [-1, 1]) {
            const m = sim.nbk(c, d, k);
            const f = sim.cell[sim.at(m)];
            if (f >= 0 && sim.kind[f] !== KIND.BELT)
                return false;
        }
    return true;
}
/** cổng tay ở chỗ gộp có món chờ giao: đang giữ hoặc đã tới hạn thả (đọc trạng thái) */
export function insReady(sim, f) {
    if (!sim.held[f])
        return false;
    const st = sim.iSt[f];
    return st === INS_ST.HOLD || (st === INS_ST.OUT && sim.finish[f] <= sim.tick);
}
/** đích thả của tay e chấp nhận món `item` về LOẠI và hướng (không xét chỗ trống) */
export function dropAccepts(sim, e, item) {
    const t = insDropCell(sim, e);
    if (t < 0)
        return false;
    const g = sim.cell[sim.at(t)];
    if (g < 0)
        return false;
    const d = sim.dir[e];
    switch (sim.kind[g]) {
        case KIND.BELT:
            return d !== opposite(sim.dir[g]);
        case KIND.SPLIT:
            return d === sim.dir[g];
        case KIND.CHEST:
            return d !== opposite(sim.dir[g]);
        case KIND.SINK:
            return !sim.p0[g] || sim.p0[g] === item;
        case KIND.MACHINE: {
            const r = RECIPES[sim.p0[g]];
            if (!r || d === opposite(sim.dir[g]))
                return false;
            if (r.out2 && d === opposite((sim.dir[g] + 1) & 3))
                return false;
            return r.inputs.some(([it]) => it === item);
        }
    }
    return false;
}
function passes(sim, e, item) {
    if (sim.p0[e] === INS.FILTER && item !== sim.p1[e])
        return false;
    return dropAccepts(sim, e, item);
}
function startSwing(sim, e, item, bornT) {
    sim.held[e] = item;
    sim.heldBorn[e] = bornT;
    sim.iSt[e] = INS_ST.OUT;
    sim.finish[e] = sim.tick + INS_SWING[sim.p0[e]];
    sim.timers.push(sim.finish[e] * TKEY + e);
    sim.setReason(e, REASON.WORK);
}
/** gỡ món thứ i (tính từ đầu ra) khỏi đoạn s: khoảng cách của nó cộng vào món sau; các món trước dời một chỗ về phía đầu ra */
function removeAt(sim, s, i) {
    const off = sim.rbOff[s];
    const cap = sim.rbCap[s];
    const head = sim.rbHead[s];
    const n = sim.rbCnt[s];
    const ji = off + ((head + i) % cap);
    const gi = sim.gap[ji];
    if (i === n - 1)
        sim.segSum[s] = n === 1 ? 0 : sim.segSum[s] - gi;
    else
        sim.gap[off + ((head + i + 1) % cap)] += gi;
    for (let k = i; k > 0; k--) {
        const a = off + ((head + k) % cap);
        const b = off + ((head + k - 1) % cap);
        sim.gap[a] = sim.gap[b];
        sim.itm[a] = sim.itm[b];
        sim.mv[a] = sim.mv[b];
        sim.born[a] = sim.born[b];
    }
    sim.rbHead[s] = (head + 1) % cap;
    sim.rbCnt[s] = n - 1;
    sim.segPrefix[s] = 0;
    sim.wakeSeg(s);
}
/** thử lấy một món ở ô lấy; true nếu đã bắt đầu quay */
function tryPick(sim, e) {
    const P = insPickCell(sim, e);
    if (P < 0)
        return false;
    const g = sim.cell[sim.at(P)];
    if (g < 0)
        return false;
    const d = sim.dir[e];
    switch (sim.kind[g]) {
        case KIND.BELT: {
            const s = sim.segOf[sim.at(P)];
            if (s < 0)
                return false;
            const tiles = sim.segTiles[s];
            if (sim.tileList[sim.segStart[s] + tiles - 1] !== P)
                return false;
            const n = sim.rbCnt[s];
            const off = sim.rbOff[s];
            const cap = sim.rbCap[s];
            const head = sim.rbHead[s];
            let p = 0;
            for (let i = 0; i < n; i++) {
                const j = off + ((head + i) % cap);
                p += sim.gap[j];
                if (tiles > 1 && p >= SUB)
                    break;
                const it = sim.itm[j];
                if (passes(sim, e, it)) {
                    const b = sim.born[j];
                    removeAt(sim, s, i);
                    startSwing(sim, e, it, b);
                    return true;
                }
                if (sim.p0[e] !== INS.FILTER)
                    break; // tay thường chỉ xét món đầu trong ô
            }
            return false;
        }
        case KIND.MACHINE: {
            const r = RECIPES[sim.p0[g]];
            if (!r)
                return false;
            if (sim.dir[g] === d && sim.outN[g] > 0 && passes(sim, e, r.out)) {
                const b = sim.trace ? sim.mBorn[g * MB + 8] : 0;
                sim.outN[g]--;
                if (sim.trace)
                    sim.mbShift(g, 8, 1, sim.outN[g] + 1);
                sim.wakeEnt(g);
                startSwing(sim, e, r.out, b);
                return true;
            }
            if (r.out2 && ((sim.dir[g] + 1) & 3) === d && sim.outB[g] > 0 && passes(sim, e, r.out2)) {
                const b = sim.trace ? sim.mBorn[g * MB + 10] : 0;
                sim.outB[g]--;
                if (sim.trace)
                    sim.mbShift(g, 10, 1, sim.outB[g] + 1);
                sim.wakeEnt(g);
                startSwing(sim, e, r.out2, b);
                return true;
            }
            return false;
        }
        case KIND.CHEST: {
            const q = sim.chest.get(g);
            if (!q || !q.n || sim.dir[g] !== d)
                return false;
            const it = q.item[q.head];
            if (!passes(sim, e, it))
                return false; // đầu FIFO sai loại → chặn đầu hàng
            const b = sim.trace ? q.born[q.head] : 0;
            sim.chestShift(q);
            sim.crafts[g]++;
            sim.wakeCell(P);
            startSwing(sim, e, it, b);
            return true;
        }
        case KIND.SOURCE: {
            if (sim.p2[g] || sim.dir[g] !== d || sim.outN[g] <= 0 || !passes(sim, e, sim.p0[g]))
                return false;
            sim.sourceReleased(g);
            startSwing(sim, e, sim.p0[g], sim.tick);
            return true;
        }
    }
    return false;
}
export function runInserter(sim, e) {
    if (!sim.insValid[e]) {
        sim.setReason(e, sim.held[e] ? REASON.OUTFULL : REASON.STARVED);
        return;
    }
    let st = sim.iSt[e];
    if (st === INS_ST.BACK) {
        if (sim.finish[e] > sim.tick)
            return;
        st = sim.iSt[e] = INS_ST.READY;
        sim.finish[e] = -1;
        // bộ chia chờ ở ngả này → thử giao lại
        sim.wakeCell(sim.cellOf(e));
    }
    if (st === INS_ST.OUT && sim.finish[e] > sim.tick)
        return;
    if (st === INS_ST.OUT || st === INS_ST.HOLD) {
        const t = insDropCell(sim, e);
        const d = sim.dir[e];
        const port = d * 2 + (sim.p0[e] === INS.LONG ? 1 : 0);
        if (t >= 0 && sim.offer(t, d, sim.held[e], sim.heldBorn[e], port)) {
            sim.held[e] = 0;
            sim.iSt[e] = INS_ST.BACK;
            sim.finish[e] = sim.tick + INS_SWING[sim.p0[e]];
            sim.timers.push(sim.finish[e] * TKEY + e);
            sim.crafts[e]++;
            sim.setReason(e, REASON.WORK);
        }
        else {
            sim.iSt[e] = INS_ST.HOLD;
            sim.finish[e] = -1;
            sim.wait(t, e);
            sim.setReason(e, REASON.OUTFULL);
        }
        return;
    }
    // READY — bộ luật 3: mạch logic tắt tay → không lấy (đổi tín hiệu đánh thức tay)
    if (ctlOff(sim, e)) {
        sim.setReason(e, REASON.STARVED);
        return;
    }
    if (tryPick(sim, e))
        return;
    sim.setReason(e, REASON.STARVED);
    const P = insPickCell(sim, e);
    const g = P >= 0 ? sim.cell[sim.at(P)] : -1;
    // bộ chia tự giao (không kéo) → không chờ ô lấy; còn lại chờ "có món"
    if (!(g >= 0 && sim.kind[g] === KIND.SPLIT))
        sim.waitPick(P, e);
}
/**
 * Bộ chia (ô src) giao món cho tay f đặt ở một ngả ra: chỉ khi tay READY (hoặc về tới hạn đúng tick này), tầm 1, lấy đúng từ ô src,
 * món qua bộ lọc + đích nhận loại. Hẹn giờ BACK của tay đánh thức kẻ chờ ở ô tay ngay đầu tick (sim.step) → noSleep = ngủ.
 */
export function tryPushToInserter(sim, f, src, item, bornT) {
    // READY, hoặc đang về và tới hạn đúng tick này (tay "đến lượt đầu tiên" — bộ chia chạy trước hay sau tay đều thấy như nhau)
    const st = sim.iSt[f];
    if (!(st === INS_ST.READY || (st === INS_ST.BACK && sim.finish[f] <= sim.tick)) || !sim.insValid[f] || INS_REACH[sim.p0[f]] !== 1)
        return false;
    if (insPickCell(sim, f) !== src)
        return false;
    if (ctlOff(sim, f))
        return false;
    if (!passes(sim, f, item))
        return false;
    startSwing(sim, f, item, bornT);
    return true;
}

// ─────────── lib/world/factory/topo.ts ───────────
/**
 * Dựng cấu trúc đoạn vận chuyển TĂNG DẦN (docs/ai-reviews/factory-map/PLAN.md §8.3; RESEARCH_PHASE1_CODEX.md §5 "Rebuild theo vùng").
 *
 * Phân đoạn là hàm thuần của bố cục: mỗi ô kiểu băng có (nối tiếp?, ô trước, ép-đuôi?) — "chuỗi" là đường đi tối đại qua các liên kết
 * ô trước → ô sau. Khoá đoạn = ô đầu (vòng kín: N + ô nhỏ nhất) — trùng thứ tự id của giai đoạn 0 nên pha đoạn chạy theo khoá cho kết
 * quả y hệt. Khi có lệnh, chỉ:
 *   1) phân loại lại ô bẩn + 4 ô kề (và ô lấy / thả của tay gắp, đầu kia của cặp, tay dài có ô trung gian bẩn);
 *   2) gỡ mọi đoạn chứa ô đó, ô trước mới và ô sau của chúng (tập A — đóng: mọi chuỗi mới chạm A nằm trọn trong A ∪ ô mới);
 *   3) thu món của A theo (ô neo, quãng), đi lại các chuỗi trong vùng đó (đầu đoạn theo thứ tự ô, rồi vòng kín), đặt lại món;
 *   4) đánh thức đoạn mới, kẻ chờ ở ô đầu, tay chờ ở ô đuôi và thực thể quanh ô bẩn (đánh thức thừa không đổi luật).
 * Dựng toàn bộ = cùng thuật toán với mọi ô bẩn. Cờ `checkTopo` so hai cách sau mỗi lần dựng (test).
 */


const SLOTS = Math.ceil(SUB / GAP);
function growI(a, n) {
    if (a.length >= n)
        return a;
    const b = new Int32Array(Math.max(n, a.length * 2, 64));
    b.set(a);
    return b;
}
function growU(a, n) {
    if (a.length >= n)
        return a;
    const b = new Uint8Array(Math.max(n, a.length * 2, 64));
    b.set(a);
    return b;
}
/** bảo đảm mảng theo đoạn đủ chỗ cho id < n */
function ensureSeg(sim, n) {
    if (sim.segKey.length >= n)
        return;
    const m = Math.max(n, sim.segKey.length * 2, 64);
    const I = (a) => {
        const b = new Int32Array(m);
        b.set(a);
        return b;
    };
    const U = (a) => {
        const b = new Uint8Array(m);
        b.set(a);
        return b;
    };
    sim.segKey = I(sim.segKey);
    sim.segAlive = U(sim.segAlive);
    sim.segStart = I(sim.segStart);
    sim.segTiles = I(sim.segTiles);
    sim.segOut = I(sim.segOut);
    sim.segLen = I(sim.segLen);
    sim.segSpd = I(sim.segSpd);
    sim.rbOff = I(sim.rbOff);
    sim.rbCap = I(sim.rbCap);
    sim.rbHead = I(sim.rbHead);
    sim.rbCnt = I(sim.rbCnt);
    sim.segSum = I(sim.segSum);
    sim.segPrefix = I(sim.segPrefix);
    sim.segBlocked = U(sim.segBlocked);
    sim.segWalk = I(sim.segWalk);
    sim.segFull = I(sim.segFull);
    sim.segDone = I(sim.segDone);
    sim.segOutCnt = I(sim.segOutCnt);
    sim.segHS = I(sim.segHS);
    sim.segLS = I(sim.segLS);
    sim.segOS = I(sim.segOS);
    sim.segKX = I(sim.segKX);
}
function ensureRing(sim, n) {
    if (sim.gap.length >= n)
        return;
    sim.gap = growI(sim.gap, n);
    sim.born = growI(sim.born, n);
    sim.itm = growU(sim.itm, n);
    sim.mv = growU(sim.mv, n);
}
// mảng đánh dấu dùng lại giữa các lần dựng (tem số → không phải xoá)
let stampA = new Int32Array(0);
let stampR = new Int32Array(0);
let stampS = new Int32Array(0);
let epoch = 0;
/** ô có tay gắp hợp lệ (tầm r, hướng D) lấy từ ô c không → c bị ép làm đuôi đoạn */
function pickedFrom(sim, c) {
    for (let D = 0; D < 4; D++)
        for (let r = 1; r <= 2; r++) {
            const h = sim.nbk(c, D, r);
            if (h < 0)
                continue;
            const f = sim.cell[sim.at(h)];
            if (f >= 0 && sim.kind[f] === KIND.INSERTER && sim.insValid[f] && sim.dir[f] === D && INS_REACH[sim.p0[f]] === r)
                return true;
        }
    return false;
}
/**
 * Phân loại ô c: mặt nạ cổng vào, nối tiếp (đúng một cổng, là ô kiểu băng cùng tốc độ, không ép đuôi), ô trước, hướng vào (vẽ).
 * Bộ luật 1: đúng quy tắc giai đoạn 0 (cổng = hướng đi của các thực thể kề đẩy vào ô).
 */
function classify(sim, c) {
    const ci = sim.at(c);
    const e = sim.cell[ci];
    sim.isCont[ci] = 0;
    sim.pred[ci] = -1;
    sim.headIn[ci] = 0;
    if (e < 0 || !isBeltLike(sim.kind[e]))
        return;
    const bd = sim.dir[e];
    const k = sim.kind[e];
    const rs2 = sim.ruleset === 2;
    if (isPairKind(k) && sim.p0[e] === 1) {
        // miệng ra: chỉ nhận từ lòng cặp
        sim.isCont[ci] = 1;
        sim.pred[ci] = sim.p1[e];
        sim.entry[ci] = bd;
        return;
    }
    const entryOnly = isPairKind(k);
    let mask = 0;
    let count = 0;
    let onlySrc = -1;
    let onlyTravel = -1;
    let onlyAdj = false;
    let firstTravel = -1;
    let hasBd = false;
    for (let d = 0; d < 4; d++) {
        const n = sim.nb(c, d);
        if (n < 0)
            continue;
        const f = sim.cell[sim.at(n)];
        if (f < 0)
            continue;
        const travel = opposite(d); // từ n sang c
        if (travel === opposite(bd))
            continue; // vào từ phía trước của băng: không nhận
        // miệng vào: nhận từ sau HOẶC nạp cạnh từ công trình đẩy vào (như ô băng thường — chơi thử C: B3); cổng tay gắp không vào mặt nạ gộp
        let port = -1;
        let adj = false;
        if (sim.pushesInto(f, n, travel)) {
            port = rs2 ? travel * 2 : travel;
            adj = true;
        }
        else if (rs2 && !entryOnly && sim.kind[f] === KIND.INSERTER && sim.insValid[f] && sim.dir[f] === travel && INS_REACH[sim.p0[f]] === 1)
            port = travel * 2;
        if (port < 0)
            continue;
        mask |= 1 << port;
        count++;
        onlySrc = n;
        onlyTravel = travel;
        onlyAdj = adj;
        if (firstTravel < 0)
            firstTravel = travel;
        if (travel === bd)
            hasBd = true;
    }
    if (rs2 && !entryOnly)
        for (let travel = 0; travel < 4; travel++) {
            if (travel === opposite(bd))
                continue;
            const n2 = sim.nbk(c, opposite(travel), 2);
            if (n2 < 0)
                continue;
            const f = sim.cell[sim.at(n2)];
            if (f >= 0 && sim.kind[f] === KIND.INSERTER && sim.insValid[f] && sim.dir[f] === travel && sim.p0[f] === INS.LONG) {
                mask |= 1 << (travel * 2 + 1);
                count++;
                onlyAdj = false;
                if (firstTravel < 0)
                    firstTravel = travel;
                if (travel === bd)
                    hasBd = true;
            }
        }
    sim.headIn[ci] = mask;
    if (count === 1 && onlyAdj) {
        const f = sim.cell[sim.at(onlySrc)];
        const cont = rs2 ? isBeltLike(sim.kind[f]) && !sim.tailF[sim.at(onlySrc)] && sim.cellSpeed(f) === sim.cellSpeed(e) : sim.kind[f] === KIND.BELT;
        if (cont) {
            sim.isCont[ci] = 1;
            sim.pred[ci] = onlySrc;
            sim.entry[ci] = onlyTravel;
            return;
        }
    }
    sim.entry[ci] = count && !hasBd ? firstTravel : bd;
}
/** ô kế tiếp mà ô kiểu băng c đổ vào (miệng vào → miệng ra) */
function nextOf(sim, c) {
    const e = sim.cell[sim.at(c)];
    if (e < 0 || !isBeltLike(sim.kind[e]))
        return -1;
    if (isPairKind(sim.kind[e]) && sim.p0[e] === 0)
        return sim.p1[e];
    return sim.ruleset === 1 ? sim.nb(c, sim.dir[e]) : sim.outCell(c, sim.dir[e]);
}
function allocSeg(sim) {
    const s = sim.segFree.length ? sim.segFree.pop() : sim.segN++;
    ensureSeg(sim, s + 1);
    return s;
}
function freeSeg(sim, s) {
    const st = sim.segStart[s];
    const n = sim.segTiles[s];
    for (let i = 0; i < n; i++) {
        const c = sim.tileList[st + i];
        if (c >= 0 && sim.segOf[sim.at(c)] === s)
            sim.segOf[sim.at(c)] = -1;
    }
    const ki = sim.kx(sim.segKey[s]);
    if (sim.segAtKey[ki] === s)
        sim.segAtKey[ki] = -1;
    sim.segAlive[s] = 0;
    sim.segTiles[s] = 0;
    sim.rbCnt[s] = 0;
    sim.tileGarbage += n;
    sim.rbGarbage += sim.rbCap[s];
    sim.segFree.push(s);
}
function pushTile(sim, v) {
    if (sim.tileTop >= sim.tileList.length)
        sim.tileList = growI(sim.tileList, sim.tileTop + 1);
    sim.tileList[sim.tileTop++] = v;
}
/** đi một chuỗi từ ô đầu h; trả id đoạn mới */
function walk(sim, h, loop) {
    const s = allocSeg(sim);
    const start = sim.tileTop;
    let cur = h;
    let idx = 0;
    let out = -1;
    for (;;) {
        const ci = sim.at(cur);
        sim.segOf[ci] = s;
        sim.segIdx[ci] = idx++;
        pushTile(sim, cur);
        const e = sim.cell[ci];
        if (isPairKind(sim.kind[e]) && sim.p0[e] === 0) {
            // lòng cặp: d − 1 ô ẩn (không ghi segOf — ô mặt đất phía trên / dưới thuộc công trình khác)
            const d = sim.dir[e];
            const len = sim.p2[e];
            for (let j = 1; j < len; j++) {
                pushTile(sim, -sim.nbk(cur, d, j) - 1);
                idx++;
            }
        }
        const nx = nextOf(sim, cur);
        const ni = nx >= 0 ? sim.at(nx) : -1;
        if (nx >= 0 && sim.isCont[ni] && sim.pred[ni] === cur && !sim.tailF[ci] && sim.segOf[ni] < 0)
            cur = nx;
        else {
            out = nx;
            break;
        }
    }
    const tiles = sim.tileTop - start;
    const key = loop ? sim.N + h : h;
    sim.segKey[s] = key;
    sim.segAtKey[sim.kx(key)] = s;
    sim.segAlive[s] = 1;
    sim.segStart[s] = start;
    sim.segTiles[s] = tiles;
    sim.segOut[s] = out;
    sim.segLen[s] = tiles * SUB;
    sim.segSpd[s] = sim.cellSpeed(sim.cell[sim.at(h)]);
    const cap = tiles * SLOTS + 2;
    ensureRing(sim, sim.rbTop + cap);
    sim.rbOff[s] = sim.rbTop;
    sim.rbCap[s] = cap;
    sim.rbTop += cap;
    sim.rbHead[s] = 0;
    sim.rbCnt[s] = 0;
    sim.segSum[s] = 0;
    sim.segPrefix[s] = 0;
    sim.segBlocked[s] = 0;
    sim.segWalk[s] = 0;
    sim.segFull[s] = 0;
    sim.segDone[s] = -1;
    sim.segOutCnt[s] = 0;
    // chỉ số lưu tính sẵn cho vòng nóng (runSeg) — trang không bao giờ dời nên ổn định tới lần dựng lại kế
    sim.segHS[s] = sim.at(h);
    const last = sim.tileList[start + tiles - 1];
    sim.segLS[s] = last >= 0 ? sim.at(last) : -1;
    sim.segOS[s] = out >= 0 ? sim.at(out) : -1;
    sim.segKX[s] = sim.kx(key);
    return s;
}
/** dồn bể ô / bể hàng đợi khi rác vượt phần đang dùng (thuần bộ nhớ — không đổi luật) */
function compact(sim) {
    const liveTiles = sim.tileTop - sim.tileGarbage;
    const liveRing = sim.rbTop - sim.rbGarbage;
    if (sim.tileGarbage < 4096 && sim.rbGarbage < 16384)
        return;
    if (sim.tileGarbage < liveTiles && sim.rbGarbage < liveRing)
        return;
    const tl = new Int32Array(Math.max(64, liveTiles * 2));
    const ring = Math.max(64, liveRing * 2);
    const gap = new Int32Array(ring);
    const born = new Int32Array(ring);
    const itm = new Uint8Array(ring);
    const mv = new Uint8Array(ring);
    let tt = 0;
    let rt = 0;
    for (let s = 0; s < sim.segN; s++) {
        if (!sim.segAlive[s])
            continue;
        const n = sim.segTiles[s];
        tl.set(sim.tileList.subarray(sim.segStart[s], sim.segStart[s] + n), tt);
        sim.segStart[s] = tt;
        tt += n;
        const off = sim.rbOff[s];
        const cap = sim.rbCap[s];
        const head = sim.rbHead[s];
        for (let i = 0; i < sim.rbCnt[s]; i++) {
            const j = off + ((head + i) % cap);
            gap[rt + i] = sim.gap[j];
            born[rt + i] = sim.born[j];
            itm[rt + i] = sim.itm[j];
            mv[rt + i] = sim.mv[j];
        }
        sim.rbOff[s] = rt;
        sim.rbHead[s] = 0;
        rt += cap;
    }
    sim.tileList = tl;
    sim.tileTop = tt;
    sim.tileGarbage = 0;
    sim.gap = gap;
    sim.born = born;
    sim.itm = itm;
    sim.mv = mv;
    sim.rbTop = rt;
    sim.rbGarbage = 0;
}
/** dựng lại cấu trúc (tăng dần theo ô bẩn; toàn bộ nếu `topoFull`) */
export function rebuildTopo(sim) {
    const t0 = typeof performance !== "undefined" ? performance.now() : 0;
    const N = sim.N;
    const full = sim.topoFull;
    // tem theo chỉ số LƯU (lưới theo trang: số ô đã cấp)
    const cap = sim.cell.length;
    if (stampA.length < cap) {
        stampA = new Int32Array(cap);
        stampR = new Int32Array(cap);
        // (giữ epoch: tem đoạn stampS còn giá trị cũ)
    }
    epoch++;
    if (epoch > 2e9) {
        stampA.fill(0);
        stampR.fill(0);
        stampS.fill(0);
        epoch = 1;
    }
    const ep = epoch;
    const cand = [];
    const addCand = (c) => {
        if (c < 0)
            return;
        const i = sim.at(c);
        if (stampA[i] !== ep) {
            stampA[i] = ep;
            cand.push(c);
        }
    };
    const dirty = sim.dirtyList;
    if (full) {
        if (sim.pg)
            for (const c of sim.pg.order())
                addCand(c);
        else
            for (let c = 0; c < N; c++)
                addCand(c);
    }
    else {
        // tay dài có ô trung gian bẩn → hợp lệ có thể đổi → bẩn cả ô lấy / thả
        for (let i = 0; i < dirty.length; i++) {
            const c = dirty[i];
            if (sim.ruleset === 2)
                for (let d = 0; d < 4; d++) {
                    const n = sim.nb(c, d);
                    if (n < 0)
                        continue;
                    const f = sim.cell[sim.at(n)];
                    if (f >= 0 && sim.kind[f] === KIND.INSERTER && sim.p0[f] === INS.LONG && (sim.dir[f] & 1) === (d & 1)) {
                        const was = sim.insValid[f];
                        if (insGeomValid(sim, f) !== !!was)
                            sim.touchEnt(f);
                    }
                }
        }
        for (let i = 0; i < dirty.length; i++) {
            const c = dirty[i];
            addCand(c);
            for (let d = 0; d < 4; d++)
                addCand(sim.nb(c, d));
        }
    }
    for (const c of dirty)
        sim.dirtyMark[sim.at(c)] = 0;
    dirty.length = 0;
    // 1) hợp lệ của tay gắp trên ô ứng viên, rồi ép đuôi, rồi phân loại
    if (sim.ruleset === 2) {
        for (const c of cand) {
            const f = sim.cell[sim.at(c)];
            if (f >= 0 && sim.kind[f] === KIND.INSERTER)
                sim.insValid[f] = insGeomValid(sim, f) ? 1 : 0;
        }
        for (const c of cand) {
            const f = sim.cell[sim.at(c)];
            sim.tailF[sim.at(c)] = f >= 0 && sim.kind[f] === KIND.BELT && pickedFrom(sim, c) ? 1 : 0;
        }
    }
    for (const c of cand)
        classify(sim, c);
    // 2) tập đoạn bị ảnh hưởng
    if (stampS.length < sim.segN) {
        const b = new Int32Array(Math.max(64, sim.segN * 2));
        b.set(stampS);
        stampS = b;
    }
    const A = [];
    const addSeg = (c) => {
        if (c < 0)
            return;
        const s = sim.segOf[sim.at(c)];
        if (s >= 0 && stampS[s] !== ep) {
            stampS[s] = ep;
            A.push(s);
        }
    };
    if (full) {
        for (let s = 0; s < sim.segN; s++)
            if (sim.segAlive[s] && stampS[s] !== ep) {
                stampS[s] = ep;
                A.push(s);
            }
    }
    else
        for (const c of cand) {
            addSeg(c);
            addSeg(sim.pred[sim.at(c)]);
            addSeg(nextOf(sim, c));
        }
    // 3) thu món, gỡ đoạn cũ, gom vùng đi lại
    const saved = sim.pendingItems ?? [];
    sim.pendingItems = null;
    const R = [];
    const addR = (c) => {
        const i = sim.at(c);
        if (stampR[i] !== ep) {
            stampR[i] = ep;
            R.push(c);
        }
    };
    for (const s of A) {
        sim.collectSegItems(s, saved);
        const st = sim.segStart[s];
        const n = sim.segTiles[s];
        for (let i = 0; i < n; i++) {
            const c = sim.tileList[st + i];
            if (c >= 0)
                addR(c);
        }
        freeSeg(sim, s);
    }
    for (const c of cand) {
        const e = sim.cell[sim.at(c)];
        if (e >= 0 && isBeltLike(sim.kind[e]) && sim.segOf[sim.at(c)] < 0)
            addR(c);
    }
    const Rs = new Int32Array(R).sort();
    // 4) đi chuỗi: đầu đoạn theo thứ tự ô, rồi vòng kín còn lại (khoá = ô nhỏ nhất)
    const fresh = [];
    for (let i = 0; i < Rs.length; i++) {
        const c = Rs[i];
        const e = sim.cell[sim.at(c)];
        if (e >= 0 && isBeltLike(sim.kind[e]) && !sim.isCont[sim.at(c)] && sim.segOf[sim.at(c)] < 0)
            fresh.push(walk(sim, c, false));
    }
    for (let i = 0; i < Rs.length; i++) {
        const c = Rs[i];
        const e = sim.cell[sim.at(c)];
        if (e >= 0 && isBeltLike(sim.kind[e]) && sim.segOf[sim.at(c)] < 0)
            fresh.push(walk(sim, c, true));
    }
    // 5) đặt lại món
    sim.placeItems(saved);
    compact(sim);
    // 6) đánh thức: đoạn mới, kẻ chờ ở ô đầu / tay chờ ở ô đuôi của chúng, thực thể quanh ô bẩn
    for (const s of fresh) {
        sim.wakeSeg(s);
        const st = sim.segStart[s];
        sim.wakeCell(sim.tileList[st]);
        if (sim.ruleset === 2) {
            const tail = sim.tileList[st + sim.segTiles[s] - 1];
            if (tail >= 0)
                sim.notifyPick(tail);
        }
    }
    for (const c of cand) {
        const e = sim.cell[sim.at(c)];
        if (e >= 0 && sim.kind[e] !== KIND.BELT)
            sim.wakeEnt(e);
        // tay dài cách 2 ô: ô lấy / thả của nó vừa đổi → thử lại
        if (sim.ruleset === 2)
            for (let d = 0; d < 4; d++) {
                const h = sim.nbk(c, d, 2);
                const f = h >= 0 ? sim.cell[sim.at(h)] : -1;
                if (f >= 0 && sim.kind[f] === KIND.INSERTER && sim.p0[f] === INS.LONG)
                    sim.wakeEnt(f);
            }
    }
    sim.topoDirty = false;
    sim.topoFull = false;
    sim.rebuilds++;
    sim.topoCells = R.length;
    sim.topoSegs = fresh.length;
    sim.topoMs = typeof performance !== "undefined" ? performance.now() - t0 : 0;
    if (sim.checkTopo && !full)
        sim.verifyTopo();
}
/** mô tả cấu trúc + món theo khoá chính tắc (không phụ thuộc id đoạn / vị trí trong bể) — so tăng dần với toàn bộ */
export function canonTopo(sim) {
    const parts = [];
    for (const key of sim.liveKeys()) {
        const s = sim.segAtKey[sim.kx(key)];
        const st = sim.segStart[s];
        const tiles = Array.from(sim.tileList.subarray(st, st + sim.segTiles[s])).join(",");
        const items = [];
        for (let i = 0; i < sim.rbCnt[s]; i++) {
            const j = sim.rbOff[s] + ((sim.rbHead[s] + i) % sim.rbCap[s]);
            items.push(sim.gap[j], sim.itm[j], sim.born[j]);
        }
        parts.push(`${key}|${tiles}|${sim.segOut[s]}|${sim.segLen[s]}|${sim.segSpd[s]}|${items.join(",")}`);
    }
    const cells = [];
    for (const c of sim.pg ? sim.pg.order() : Array.from({ length: sim.N }, (_, i) => i)) {
        const e = sim.cell[sim.at(c)];
        if (e < 0 || !isBeltLike(sim.kind[e]))
            continue;
        const s = sim.segOf[sim.at(c)];
        cells.push(`${c}:${s >= 0 ? sim.segKey[s] : -1}:${sim.segIdx[sim.at(c)]}:${sim.entry[sim.at(c)]}:${sim.headIn[sim.at(c)]}:${sim.isCont[sim.at(c)]}:${sim.pred[sim.at(c)]}:${sim.tailF[sim.at(c)]}`);
    }
    const ins = [];
    for (let e = 0; e < sim.maxId; e++)
        if (sim.kind[e] === KIND.INSERTER)
            ins.push(`${e}:${sim.insValid[e]}`);
    return parts.join("\n") + "\n#\n" + cells.join(" ") + "\n#\n" + ins.join(" ");
}

// ─────────── lib/world/factory/sim.ts ───────────
/**
 * Lõi mô phỏng nhà máy tất định (docs/ai-reviews/factory-map/PLAN.md §2 và §8 — giai đoạn 1).
 *
 * Hướng dữ liệu: mảng kiểu số theo thực thể (SoA), lưới ô → id thực thể. Không import three / React / DOM.
 *  • Băng tải KHÔNG mô phỏng từng món: các ô băng nối liền được gộp thành ĐOẠN (transport line). Mỗi đoạn giữ hàng đợi vòng
 *    các món theo thứ tự từ đầu ra, lưu KHOẢNG CÁCH tới món phía trước (gap) thay vì vị trí → dòng chạy tự do chỉ sửa 1 số / tick,
 *    hàng dồn (đã nén) không phải duyệt lại nhờ "tiền tố nén" (prefix).
 *  • Đoạn có KHOÁ thứ tự chính tắc = ô đầu (vòng kín: N + ô nhỏ nhất). Pha đoạn chạy theo khoá tăng dần, không theo id → dựng lại
 *    cấu trúc TĂNG DẦN (topo.ts: chỉ các đoạn chạm ô đổi) cho kết quả giống hệt dựng lại toàn bộ.
 *  • Ngủ / đánh thức: thực thể không làm được gì (thiếu nguyên liệu, đầu ra đầy) thì ngủ; đăng ký "chờ ô" ở ô đích, ô đích có
 *    chỗ thì đánh thức. Tay gắp chờ "có món" ở ô lấy (pickWait). Hẹn giờ cho máy / tay / nguồn / lịch.
 *  • Thứ tự tick: việc dồn → lệnh lịch màn → lệnh người chơi → dựng lại cấu trúc (nếu đổi) → điện + epoch → hẹn giờ → pha THỰC THỂ
 *    (id tăng) → pha ĐOẠN (khoá tăng). Đánh thức trong pha: lớn hơn cái đang xử lý → chạy ngay tick này, còn lại → tick sau. Nhờ vậy
 *    chế độ noSleep (xử lý mọi thứ mỗi tick) cho kết quả GIỐNG HỆT chế độ ngủ (test so băm từng tick) — ngủ chỉ là tối ưu.
 *  • Bộ luật 1 = đúng thuật toán giai đoạn 0 (fixture vàng tests/world/fixtures/factory/rs1-*.json). Bộ luật 2 thêm các cơ chế §1
 *    của RESEARCH_PHASE1_CODEX.md: tay gắp (inserter.ts), hầm / cầu (crossing.ts), điện (power.ts), bộ chia ưu tiên / lọc, nguồn xung,
 *    bến theo vé, công thức hai đầu vào, đồng sản phẩm, băng nhanh, địa hình (cao độ, nước, cấm khoan, cạnh dốc).
 *  • Lệnh xây có tick; nhật ký lệnh + trạng thái đầu = phát lại cho cùng băm; ảnh chụp JSON (v1 đọc được, v2 đầy đủ).
 */










const MACHINE_KEYS = ["press", "assemble", "seal", "crack", "kiln", "dryAir", "dryHot", "burner", "recycle"];
export function toolKey(kind, p0) {
    switch (kind) {
        case KIND.BELT:
            return p0 === 1 ? "fastBelt" : "belt";
        case KIND.SPLIT:
            return "split";
        case KIND.MACHINE:
            return MACHINE_KEYS[p0] ?? "press";
        case KIND.CHEST:
            return "chest";
        case KIND.PIPE:
            return "pipe";
        case KIND.PUMP:
            return "pump";
        case KIND.TANK:
            return "tank";
        case KIND.VALVE:
            return "valve";
        case KIND.SENSOR:
            return "sensor";
        case KIND.GATE:
            return "gate";
        case KIND.SOURCE:
            return "source";
        case KIND.INSERTER:
            return p0 === INS.LONG ? "longInserter" : p0 === INS.FILTER ? "filterInserter" : "inserter";
        case KIND.TUNNEL:
            return "tunnel";
        case KIND.BRIDGE:
            return "bridge";
        case KIND.POLE:
            return "pole";
        case KIND.GEN:
            return "gen";
        case KIND.LANE:
            return p0 === 1 ? "oneway" : "lane";
        case KIND.DOCK:
            return p0 === 1 ? "dockUnload" : "dockLoad";
        case KIND.SIGNAL:
            return p0 === 1 ? "chain" : "signal";
        case KIND.BARGE:
            return "barge";
        case KIND.LAUNCH:
            return p0 ? "launchBig" : "launch";
        case KIND.CATCH:
            return "catch";
    }
    return "sink";
}
/** trạng thái hiển thị của thực thể */
export const ST = { IDLE: 0, WORK: 1, BLOCKED: 2 };

const ENT_FIELDS = 15;
export const ENT_FIELDS_V2 = 26;
const NO_CELL = -1;
export function grow(a, n) {
    if (a.length >= n)
        return a;
    const b = new a.constructor(Math.max(n, a.length * 2, 16));
    b.set(a);
    return b;
}
/** hàng đợi ưu tiên số nguyên nhỏ nhất trước */
export class MinHeap {
    a = new Int32Array(64);
    n = 0;
    push(v) {
        if (this.n >= this.a.length)
            this.a = grow(this.a, this.n + 1);
        let i = this.n++;
        const a = this.a;
        while (i > 0) {
            const p = (i - 1) >> 1;
            if (a[p] <= v)
                break;
            a[i] = a[p];
            i = p;
        }
        a[i] = v;
    }
    pop() {
        const a = this.a;
        const top = a[0];
        const last = a[--this.n];
        let i = 0;
        const n = this.n;
        for (;;) {
            let c = 2 * i + 1;
            if (c >= n)
                break;
            if (c + 1 < n && a[c + 1] < a[c])
                c++;
            if (a[c] >= last)
                break;
            a[i] = a[c];
            i = c;
        }
        a[i] = last;
        return top;
    }
}
/** hàng đợi hẹn giờ (khoá số thực chính xác, mảng Float64 không cấp phát mỗi lần đẩy) */
export class TimerHeap {
    a = new Float64Array(64);
    n = 0;
    push(v) {
        if (this.n >= this.a.length)
            this.a = grow(this.a, this.n + 1);
        const a = this.a;
        let i = this.n++;
        while (i > 0) {
            const p = (i - 1) >> 1;
            if (a[p] <= v)
                break;
            a[i] = a[p];
            i = p;
        }
        a[i] = v;
    }
    peek() {
        return this.n ? this.a[0] : Infinity;
    }
    pop() {
        const a = this.a;
        const top = a[0];
        const last = a[--this.n];
        const n = this.n;
        if (n) {
            let i = 0;
            for (;;) {
                let c = 2 * i + 1;
                if (c >= n)
                    break;
                if (c + 1 < n && a[c + 1] < a[c])
                    c++;
                if (a[c] >= last)
                    break;
                a[i] = a[c];
                i = c;
            }
            a[i] = last;
        }
        return top;
    }
}
/** danh sách chờ theo ô bằng danh sách liên kết trong mảng kiểu số (không cấp phát mảng mỗi lần chờ) */
export class CellWaiters {
    head;
    val = new Int32Array(256);
    next = new Int32Array(256);
    freeTop = -1;
    top = 0;
    constructor(n) {
        this.head = new Int32Array(n).fill(-1);
    }
    has(c) {
        return this.head[c] >= 0;
    }
    add(c, h) {
        // khử trùng lặp (danh sách mỗi ô thường 1–4 phần tử) → không phình khi một kẻ chờ bị đánh thức đường khác rồi chờ lại
        for (let i = this.head[c]; i >= 0; i = this.next[i])
            if (this.val[i] === h)
                return;
        let i = this.freeTop;
        if (i >= 0)
            this.freeTop = this.next[i];
        else {
            i = this.top++;
            if (i >= this.val.length) {
                this.val = grow(this.val, i + 1);
                this.next = grow(this.next, i + 1);
            }
        }
        this.val[i] = h;
        this.next[i] = this.head[c];
        this.head[c] = i;
    }
    /** lấy cả danh sách của ô c ra (trả nút đầu, −1 nếu rỗng); gọi `release` cho từng nút sau khi đọc */
    take(c) {
        const h = this.head[c];
        this.head[c] = -1;
        return h;
    }
    release(i) {
        const n = this.next[i];
        this.next[i] = this.freeTop;
        this.freeTop = i;
        return n;
    }
    clear() {
        this.head.fill(-1);
        this.freeTop = -1;
        this.top = 0;
    }
    /** lưới theo trang: nới mảng đầu danh sách (ô mới = rỗng) */
    growTo(n) {
        if (this.head.length >= n)
            return;
        const h = new Int32Array(n).fill(-1);
        h.set(this.head);
        this.head = h;
    }
}
export class FactorySim {
    W;
    H;
    /** số ô */
    N;
    noSleep;
    ruleset;
    /** bộ luật 3 (cờ trên bộ luật 2) — `x3` khác null */
    rs3;
    /** trạng thái bộ luật 3 (lưu chất, lò, logic) — null ở bộ luật 1 / 2 */
    x3 = null;
    /** bộ luật 4 (cờ trên bộ luật 2) — `x4` khác null */
    rs4;
    /** trạng thái bộ luật 4 (đường thuỷ) — null ở bộ luật 1 / 2 / 3 */
    x4 = null;
    /** bộ luật 5 (cờ trên bộ luật 2) — `x5` khác null */
    rs5;
    /** trạng thái bộ luật 5 (cửa phóng, bệ đón, khoang bay) — null khi tắt */
    x5 = null;
    trace;
    checkTopo;
    gridPower;
    tick = 0;
    /**
     * MẢNG THEO Ô: chỉ số = `at(c)` (c = ô logic y · W + x). Lưới đặc: at(c) = c. Lưới theo trang (`pg`): chỉ số lưu trong trang đã cấp —
     * mảng có thể được CẤP LẠI (lớn hơn) khi cấp trang mới, đừng giữ tham chiếu mảng qua một lệnh / tick.
     * 1 = xây được
     */
    land;
    /** địa hình (bộ luật 2): cao độ bậc, cờ (TER), cạnh dốc (bit hướng) */
    height;
    tflags;
    ramp;
    /** bit d: món được đi từ ô này sang ô kề theo hướng d (cùng cao độ, hoặc cạnh dốc chênh 1) — suy từ địa hình */
    edge;
    /** chiếm chỗ ngầm theo trục (bit 0 Đông–Tây, bit 1 Bắc–Nam) / cao độ mặt cầu phía trên ô (−1 = không có cầu) */
    under;
    deck;
    /** ô → id thực thể (−1 trống) */
    cell;
    /** lưới theo trang (null = lưới đặc W × H) */
    pg = null;
    /** lưới theo trang: nguồn địa hình + lệnh sửa địa hình đã ghi (ô logic → land | h << 8 | cờ << 16 | dốc << 24) */
    terrSrc = flatTerrain;
    terr = new Map();
    pagedOpts = null;
    limits = {};
    /** số món bị mất (gỡ băng / máy đang chứa hàng / tay đang mang / thu hồi khi gỡ cặp) */
    lost = 0;
    /** số lần dựng lại cấu trúc băng */
    rebuilds = 0;
    /** bộ đếm dòng toàn xưởng (bảo toàn): món nguồn đã nhả / nguyên liệu máy đã trừ / thành phẩm máy đã ra / món bến đã nhận */
    nCreated = 0;
    nConsumed = 0;
    nProduced = 0;
    nDelivered = 0;
    /** lịch tuyệt đối (nguồn xung / bến theo vé) — dữ liệu màn */
    scheds = [];
    /** bảng tra "tick mod period → còn bao nhiêu tick tới sự kiện kế (0 = đúng sự kiện)" của từng lịch */
    schedNext = [];
    /** lệnh lịch màn (vd. gió đổi 80 → 40 W), áp dụng đầu tick — KHÔNG ghi nhật ký người chơi (là một phần trạng thái đầu) */
    script = [];
    scriptAt = 0;
    // ── thực thể (SoA) ──
    maxId = 0;
    free = [];
    kind = new Uint8Array(64);
    dir = new Uint8Array(64);
    ex = new Int16Array(64);
    ey = new Int16Array(64);
    p0 = new Int32Array(64);
    p1 = new Int32Array(64);
    p2 = new Int32Array(64);
    locked = new Uint8Array(64);
    bufA = new Int32Array(64);
    bufB = new Int32Array(64);
    outN = new Int32Array(64);
    /** đồng sản phẩm (đầu ra phụ, bên phải) */
    outB = new Int32Array(64);
    /** tick xong mẻ / tick nguồn tới hạn / tick tay quay xong / tick sự kiện lịch kế; −1 rảnh; −2 mẻ đang dừng vì mất điện */
    finish = new Int32Array(64);
    rr = new Uint8Array(64);
    /** món đang giữ (bộ chia / tay gắp) */
    held = new Uint8Array(64);
    /** mẻ đã xong (máy) / món đã nhả (nguồn) / món đã nhận (bến) / lần chia (bộ chia) / lần thả (tay) — tích luỹ */
    crafts = new Int32Array(64);
    /** tay gắp: trạng thái INS_ST */
    iSt = new Uint8Array(64);
    /** tay gắp: hình học hợp lệ (ô trung gian của tay dài trống / băng) — tính khi dựng cấu trúc */
    insValid = new Uint8Array(64);
    /** máy (bộ luật 2): công còn lại của mẻ (đơn vị = tick · Q), tick đã hạch toán tới, tỷ lệ cấp đang dùng s ∈ [0, Q] */
    wRem = new Int32Array(64);
    wLast = new Int32Array(64);
    wRate = new Int32Array(64);
    /** thành phần điện của máy / cột / nguồn (−1 = không nối) */
    comp = new Int32Array(64);
    /** nguồn xung: lần phát hụt; bến theo vé: vé trống */
    cnt2 = new Int32Array(64);
    /** bến theo vé: tick vé gần nhất đã tới / tick vé gần nhất đã dùng */
    tkPrev = new Int32Array(64);
    tkLast = new Int32Array(64);
    /** tick xuất phát của món đang giữ (bộ chia / tay) */
    heldBorn = new Int32Array(64);
    /** nguồn: tick phát món đầu; bến: tick nhận món đầu (−1 chưa có) */
    firstAt = new Int32Array(64);
    /** bộ đếm lý do (máy / tay): lý do hiện tại, từ tick, số tick tích luỹ theo lý do (Float64, mỗi thực thể N_REASON ô) */
    reason = new Uint8Array(64);
    since = new Int32Array(64);
    racc = new Float64Array(64 * N_REASON);
    /** tick xuất phát của nguyên liệu / thành phẩm trong máy (chỉ khi trace) */
    mBorn = new Int32Array(64 * MB);
    /** bến: số món nhận theo loại (id · ITEM_COUNT + loại) */
    got = new Int32Array(64 * ITEM_COUNT);
    chest = new Map();
    /** histogram độ trễ của bến (trace) */
    lat = new Map();
    /** chỉ ghi độ trễ cho món xuất phát trong [latFrom, latTo) (nhóm đo của bản chấm) */
    latFrom = 0;
    latTo = 2147483647;
    // ── đoạn băng (topo.ts dựng / dựng lại tăng dần) ──
    /** số id đoạn đã cấp (id < segN; id trống có segAlive = 0) */
    segN = 0;
    segFree = [];
    segOf;
    /** chỉ số ô trong đoạn (0 = đầu vào) */
    segIdx;
    /** hướng món đi VÀO ô (khác hướng băng = ô cua) */
    entry;
    /** ô đầu đoạn: mặt nạ cổng vào (bộ luật 1: bit = hướng đi; bộ luật 2: bit = hướng·2 + (tay dài)) — ≥ 2 bit = chỗ gộp */
    headIn;
    /** chỗ gộp: cổng được ưu tiên kế tiếp (luân phiên kiểu khoá kéo) — giữ theo ô qua các lần dựng lại */
    headRr;
    /** phân loại ô (topo.ts): nối tiếp ô trước trong cùng đoạn / ô trước / ô lấy của tay gắp (ép làm đuôi đoạn) */
    isCont;
    pred;
    tailF;
    /** khoá đoạn → id (−1) */
    segAtKey;
    segKey = new Int32Array(0);
    segAlive = new Uint8Array(0);
    segStart = new Int32Array(0);
    segTiles = new Int32Array(0);
    /** ô của từng đoạn theo thứ tự từ đầu vào; ô ẩn trong lòng hầm / cầu mã hoá −(ô + 1) */
    tileList = new Int32Array(0);
    tileTop = 0;
    tileGarbage = 0;
    segOut = new Int32Array(0);
    segLen = new Int32Array(0);
    segSpd = new Int32Array(0);
    rbOff = new Int32Array(0);
    rbCap = new Int32Array(0);
    rbHead = new Int32Array(0);
    rbCnt = new Int32Array(0);
    segSum = new Int32Array(0);
    segPrefix = new Int32Array(0);
    segBlocked = new Uint8Array(0);
    segWalk = new Int32Array(0);
    segFull = new Int32Array(0);
    segDone = new Int32Array(0);
    /** số món đã ra khỏi đầu ra của đoạn (tích luỹ — đo thông lượng) */
    segOutCnt = new Int32Array(0);
    /**
     * chỉ số LƯU tính sẵn khi dựng đoạn (lưới theo trang: tránh dịch ô logic → ô lưu trong vòng nóng; lưới đặc: = chỉ số logic):
     * ô đầu, ô cuối (đuôi — luôn là ô thật), ô đích (−1 nếu không có), khoá trong segAtKey
     */
    segHS = new Int32Array(0);
    segLS = new Int32Array(0);
    segOS = new Int32Array(0);
    segKX = new Int32Array(0);
    rbTop = 0;
    rbGarbage = 0;
    gap = new Int32Array(0);
    itm = new Uint8Array(0);
    mv = new Uint8Array(0);
    born = new Int32Array(0);
    // ── dựng lại cấu trúc ──
    topoDirty = true;
    /** dựng lại toàn bộ ở lần tới (lần đầu, nạp ảnh chụp) */
    topoFull = true;
    dirtyList = [];
    dirtyMark;
    /** món chờ đặt vào đoạn mới ở lần dựng lại kế (nạp ảnh chụp) */
    pendingItems = null;
    powDirty = true;
    // ── điện (power.ts) ──
    compN = 0;
    compS = new Int32Array(0);
    compD = new Int32Array(0);
    compRate = new Int32Array(0);
    compPoles = new Int32Array(0);
    compUsers = new Int32Array(0);
    compGens = new Int32Array(0);
    /** năng lượng: Σ D·s tích luỹ (J = giá trị / (Q · TPS)), tick đã hạch toán tới, Σ D·s hiện tại */
    energyAcc = 0;
    energyLast = 0;
    energyDs = 0;
    // ── lập lịch ──
    phase = 0;
    curE = -1;
    curK = -1;
    eHeap = new MinHeap();
    sHeap = new MinHeap();
    /**
     * khoá đoạn được đánh thức TRƯỚC pha đoạn (việc dồn, hẹn giờ, pha thực thể): gom mảng rồi SẮP một lần (sắp mảng kiểu số) thay vì đẩy
     * vào đống từng cái; pha đoạn trộn mảng đã sắp với đống (chỉ chứa khoá đánh thức trong pha, > khoá đang chạy) → cùng thứ tự khoá.
     */
    sBatch = new Int32Array(64);
    sBatchN = 0;
    eInCur = new Uint8Array(64);
    sInCurK;
    eNext = [];
    sNext = [];
    eInNext = new Uint8Array(64);
    sInNextK;
    timers = new TimerHeap();
    /** chờ "ô có chỗ" (h ≥ 0: thực thể, h < 0: đoạn có khoá −h − 1) */
    waiters;
    /** chờ "ô có món" (tay gắp ở ô lấy) */
    pickWaiters;
    pending = [];
    /** nhật ký lệnh đã áp dụng (phát lại) */
    log = [];
    /** kết quả lệnh của tick vừa chạy */
    lastResults = [];
    /** số thực thể / đoạn đã xử lý ở tick vừa chạy (đo hiệu quả ngủ) */
    workE = 0;
    workS = 0;
    /** thời gian dựng lại cấu trúc gần nhất (ms) và số ô / đoạn đã dựng lại */
    topoMs = 0;
    topoCells = 0;
    topoSegs = 0;
    /** phần mở rộng khoa học (null = không gắn — hành vi bộ luật 1 / 2 nguyên vẹn) */
    ext = null;
    constructor(W, H, opts = {}) {
        this.W = W;
        this.H = H;
        const N = W * H;
        this.N = N;
        this.noSleep = !!opts.noSleep;
        this.ruleset = opts.ruleset ?? 1;
        this.rs3 = this.ruleset === 2 && !!opts.rs3;
        if (this.rs3) {
            this.x3 = new Rs3();
            if (opts.tide)
                this.x3.tide = { period: opts.tide.period, levels: [...opts.tide.levels] };
        }
        this.rs4 = this.ruleset === 2 && !!opts.rs4;
        if (this.rs4)
            this.x4 = new Rs4();
        this.rs5 = this.ruleset === 2 && !!opts.rs5;
        if (this.rs5)
            this.x5 = new Rs5(opts.rs5);
        this.trace = this.ruleset === 2 && !!opts.trace;
        this.gridPower = this.ruleset === 2 && !!opts.gridPower;
        this.checkTopo = !!opts.checkTopo;
        if (opts.paged) {
            // lưới theo trang: khe 0 = trang rỗng chỉ đọc (không xây được, không cạnh, không công trình); trang thật cấp khi cần
            const pg = new PageDir(W, H, opts.paged.bits ?? 5);
            this.pg = pg;
            this.pagedOpts = { ...opts.paged };
            if (opts.paged.terrain)
                this.terrSrc = opts.paged.terrain;
            const A = pg.area;
            this.land = new Uint8Array(A);
            this.height = new Uint8Array(A);
            this.tflags = new Uint8Array(A);
            this.ramp = new Uint8Array(A);
            this.edge = new Uint8Array(A);
            this.under = new Uint8Array(A);
            this.deck = new Int8Array(A).fill(-1);
            this.cell = new Int32Array(A).fill(-1);
            this.segOf = new Int32Array(A).fill(-1);
            this.segIdx = new Int32Array(A);
            this.entry = new Uint8Array(A);
            this.headIn = new Uint8Array(A);
            this.headRr = new Uint8Array(A);
            this.isCont = new Uint8Array(A);
            this.pred = new Int32Array(A).fill(-1);
            this.tailF = new Uint8Array(A);
            this.segAtKey = new Int32Array(2 * A).fill(-1);
            this.sInCurK = new Uint8Array(2 * A);
            this.sInNextK = new Uint8Array(2 * A);
            this.dirtyMark = new Uint8Array(A);
            this.waiters = new CellWaiters(A);
            this.pickWaiters = new CellWaiters(A);
            if (opts.paged.all) {
                const n = pg.PW * pg.PH;
                for (let i = 0; i < n; i++)
                    this.allocPage(opts.paged.reverse ? n - 1 - i : i);
            }
            return;
        }
        this.land = new Uint8Array(N).fill(1);
        this.height = new Uint8Array(N);
        this.tflags = new Uint8Array(N);
        this.ramp = new Uint8Array(N);
        this.edge = new Uint8Array(N).fill(15);
        this.under = new Uint8Array(N);
        this.deck = new Int8Array(N).fill(-1);
        this.cell = new Int32Array(N).fill(-1);
        this.segOf = new Int32Array(N).fill(-1);
        this.segIdx = new Int32Array(N);
        this.entry = new Uint8Array(N);
        this.headIn = new Uint8Array(N);
        this.headRr = new Uint8Array(N);
        this.isCont = new Uint8Array(N);
        this.pred = new Int32Array(N).fill(-1);
        this.tailF = new Uint8Array(N);
        this.segAtKey = new Int32Array(2 * N).fill(-1);
        this.sInCurK = new Uint8Array(2 * N);
        this.sInNextK = new Uint8Array(2 * N);
        this.dirtyMark = new Uint8Array(N);
        this.waiters = new CellWaiters(N);
        this.pickWaiters = new CellWaiters(N);
    }
    // ───────────── lưới theo trang ─────────────
    /** chỉ số LƯU của ô logic c trong các mảng theo ô (lưới đặc: chính c) */
    at(c) {
        return this.pg === null ? c : this.pg.at(c);
    }
    /** chỉ số lưu của khoá đoạn k (đầu đoạn: k < N; vòng kín: N + ô) trong segAtKey / sInCurK / sInNextK */
    kx(k) {
        const pg = this.pg;
        if (pg === null)
            return k;
        return k < this.N ? 2 * pg.at(k) : 2 * pg.at(k - this.N) + 1;
    }
    /**
     * Địa hình THẬT của ô logic c: [land, height, tflags, ramp] — mã ngoài lõi đọc địa hình qua đây (lưới theo trang: cấp trang chứa ô
     * trước khi đọc; đọc thẳng `tflags[at(c)]` ở trang chưa cấp ra trang rỗng = sai và làm kết quả phụ thuộc trang đã cấp).
     */
    terrainAt(c) {
        if (c < 0 || c >= this.N)
            return [0, 0, 0, 0];
        if (this.pg)
            this.ensureAround(c % this.W, (c / this.W) | 0, 0);
        const i = this.at(c);
        return [this.land[i], this.height[i], this.tflags[i], this.ramp[i]];
    }
    /** lưới theo trang: số ô đã cấp (không gồm trang rỗng) — đo bộ nhớ */
    pagedCells() {
        return this.pg ? (this.pg.n - 1) * this.pg.area : this.N;
    }
    /** cấp các trang quanh ô (x, y) bán kính r (lưới đặc: không làm gì) */
    ensureAround(x, y, r = PAGE_MARGIN) {
        const pg = this.pg;
        if (pg === null || x < 0 || y < 0 || x >= this.W || y >= this.H)
            return;
        const miss = pg.missingAround(x, y, r, []);
        for (const p of miss)
            this.allocPage(p);
    }
    /** nới mọi mảng theo ô tới `cap` ô lưu (ô mới = giá trị rỗng) */
    growCells(cap) {
        const G = (a, n, fill) => {
            if (a.length >= n)
                return a;
            const b = new a.constructor(n);
            b.set(a);
            if (fill)
                b.fill(fill, a.length);
            return b;
        };
        this.land = G(this.land, cap, 0);
        this.height = G(this.height, cap, 0);
        this.tflags = G(this.tflags, cap, 0);
        this.ramp = G(this.ramp, cap, 0);
        this.edge = G(this.edge, cap, 0);
        this.under = G(this.under, cap, 0);
        this.deck = G(this.deck, cap, -1);
        this.cell = G(this.cell, cap, -1);
        this.segOf = G(this.segOf, cap, -1);
        this.segIdx = G(this.segIdx, cap, 0);
        this.entry = G(this.entry, cap, 0);
        this.headIn = G(this.headIn, cap, 0);
        this.headRr = G(this.headRr, cap, 0);
        this.isCont = G(this.isCont, cap, 0);
        this.pred = G(this.pred, cap, -1);
        this.tailF = G(this.tailF, cap, 0);
        this.dirtyMark = G(this.dirtyMark, cap, 0);
        this.segAtKey = G(this.segAtKey, 2 * cap, -1);
        this.sInCurK = G(this.sInCurK, 2 * cap, 0);
        this.sInNextK = G(this.sInNextK, 2 * cap, 0);
        this.waiters.growTo(cap);
        this.pickWaiters.growTo(cap);
    }
    /** cấp trang `pid`: mảng (nới gấp đôi khi cần), địa hình = nguồn + lệnh sửa đã ghi, cạnh dốc của trang */
    allocPage(pid) {
        const pg = this.pg;
        if (pg.has(pid))
            return;
        const s = pg.add(pid);
        const A = pg.area;
        if (this.cell.length < (s + 1) * A)
            this.growCells(Math.max((s + 1) * A, this.cell.length * 2));
        const b = pg.bits;
        const x0 = (pid % pg.PW) << b;
        const y0 = Math.floor(pid / pg.PW) << b;
        const x1 = Math.min(this.W, x0 + pg.side);
        const y1 = Math.min(this.H, y0 + pg.side);
        // khối có lề 1 ô (cắt theo lưới) — cao độ / dốc ô kề cho cạnh của ô mép trang
        const bx0 = Math.max(0, x0 - 1);
        const by0 = Math.max(0, y0 - 1);
        const bw = Math.min(this.W, x1 + 1) - bx0;
        const bh = Math.min(this.H, y1 + 1) - by0;
        const blk = this.terrBlock(bx0, by0, bw, bh);
        const rs2 = this.ruleset === 2;
        for (let y = y0; y < y1; y++)
            for (let x = x0; x < x1; x++) {
                const i = (y - by0) * bw + (x - bx0);
                const si = (s << (b + b)) | ((y & pg.mask) << b) | (x & pg.mask);
                this.land[si] = blk.land[i];
                this.height[si] = blk.height[i];
                this.tflags[si] = blk.tflags[i];
                this.ramp[si] = blk.ramp[i];
                if (!rs2) {
                    this.edge[si] = 15;
                    continue;
                }
                let m = 0;
                for (let d = 0; d < 4; d++) {
                    const nx = x + DX[d];
                    const ny = y + DY[d];
                    if (nx < 0 || ny < 0 || nx >= this.W || ny >= this.H)
                        continue;
                    const dh = blk.height[(ny - by0) * bw + (nx - bx0)] - blk.height[i];
                    if (dh === 0 || ((dh === 1 || dh === -1) && (blk.ramp[i] >> d) & 1))
                        m |= 1 << d;
                }
                this.edge[si] = m;
            }
    }
    /** khối địa hình thật (nguồn + lệnh sửa đã ghi) */
    terrBlock(x0, y0, w, h) {
        const n = w * h;
        const blk = { land: new Uint8Array(n), height: new Uint8Array(n), tflags: new Uint8Array(n), ramp: new Uint8Array(n) };
        this.terrSrc(x0, y0, w, h, blk);
        if (this.terr.size)
            for (const [c, v] of this.terr) {
                const y = (c / this.W) | 0;
                const x = c - y * this.W;
                if (x < x0 || y < y0 || x >= x0 + w || y >= y0 + h)
                    continue;
                const i = (y - y0) * w + (x - x0);
                blk.land[i] = v & 255;
                blk.height[i] = (v >>> 8) & 255;
                blk.tflags[i] = (v >>> 16) & 255;
                blk.ramp[i] = (v >>> 24) & 255;
            }
        return blk;
    }
    /** lưới theo trang: ghi địa hình ô c (đã cấp) vào sổ sửa + tính lại cạnh của c và 4 ô kề */
    terrEdit(c) {
        const i = this.at(c);
        this.terr.set(c, (this.land[i] | (this.height[i] << 8) | (this.tflags[i] << 16) | (this.ramp[i] << 24)) >>> 0);
        this.edgeAt(c);
        for (let d = 0; d < 4; d++) {
            const n = this.nb(c, d);
            if (n >= 0)
                this.edgeAt(n);
        }
    }
    /**
     * Địa hình dạng mảng đặc W × H, hàng-cột (xuất cho hiển thị / gương luồng chính). Lưới đặc: bản sao; lưới theo trang: nguồn + sổ sửa
     * (O(W·H) — chỉ dùng cho khung cỡ giao diện).
     */
    denseTerrain() {
        if (!this.pg)
            return { land: this.land.slice(), height: this.height.slice(), tflags: this.tflags.slice(), ramp: this.ramp.slice() };
        return this.terrBlock(0, 0, this.W, this.H);
    }
    /** lưới theo trang: tính lại cạnh của một ô (ô kề chưa cấp → địa hình thật từ nguồn) */
    edgeAt(c) {
        if (this.ruleset === 1)
            return;
        const i = this.at(c);
        let m = 0;
        for (let d = 0; d < 4; d++) {
            const n = this.nb(c, d);
            if (n < 0)
                continue;
            const dh = this.heightOf(n) - this.height[i];
            if (dh === 0 || ((dh === 1 || dh === -1) && (this.ramp[i] >> d) & 1))
                m |= 1 << d;
        }
        this.edge[i] = m;
    }
    heightOf(c) {
        const y = (c / this.W) | 0;
        const x = c - y * this.W;
        const pg = this.pg;
        if (pg.has(pg.pageAt(x, y)))
            return this.height[this.at(c)];
        return this.terrBlock(x, y, 1, 1).height[0];
    }
    // ───────────── tiện ích ô ─────────────
    idx(x, y) {
        return x < 0 || y < 0 || x >= this.W || y >= this.H ? NO_CELL : y * this.W + x;
    }
    /** ô kề theo hướng d (−1 ngoài lưới) */
    nb(c, d) {
        const x = (c % this.W) + DX[d];
        const y = ((c / this.W) | 0) + DY[d];
        return this.idx(x, y);
    }
    /** ô cách c đúng k bước theo hướng d (−1 ngoài lưới) */
    nbk(c, d, k) {
        const x = (c % this.W) + DX[d] * k;
        const y = ((c / this.W) | 0) + DY[d] * k;
        return this.idx(x, y);
    }
    /** ô kề theo hướng d nếu món đi qua được cạnh đó (địa hình) — −1 nếu không */
    outCell(c, d) {
        if (!((this.edge[this.at(c)] >> d) & 1))
            return -1;
        return this.nb(c, d);
    }
    entAt(x, y) {
        const c = this.idx(x, y);
        return c < 0 ? -1 : this.cell[this.at(c)];
    }
    cellOf(e) {
        return this.ey[e] * this.W + this.ex[e];
    }
    /** tốc độ (đơn vị con / tick) của ô kiểu băng */
    cellSpeed(e) {
        if (this.ruleset === 1 || this.kind[e] !== KIND.BELT)
            return BELT_SPEED;
        return BELT_SPEEDS[this.p0[e] & 1];
    }
    /** các ô mà thực thể e đẩy hàng vào (băng / máy / nguồn / kho: phía trước; bộ chia: trái, trước, phải; máy đồng sản phẩm: + phải) */
    outCells(e) {
        const k = this.kind[e];
        const c = this.cellOf(e);
        const d = this.dir[e];
        if (k === KIND.SPLIT)
            return [this.outCell(c, (d + 3) & 3), this.outCell(c, d), this.outCell(c, (d + 1) & 3)];
        if (k === KIND.SINK || k === KIND.INSERTER || k === KIND.POLE || k === KIND.GEN || k === KIND.LAUNCH)
            return [];
        if (isPairKind(k) && this.p0[e] === 0)
            return [];
        if (k === KIND.MACHINE && RECIPES[this.p0[e]]?.out2)
            return [this.outCell(c, d), this.outCell(c, (d + 1) & 3)];
        return [this.outCell(c, d)];
    }
    /** thực thể f (ở ô n) đẩy hàng vào ô kề c theo hướng đi `travel` không (đúng như outCells, không cấp phát) */
    pushesInto(f, n, travel) {
        if (!((this.edge[this.at(n)] >> travel) & 1))
            return false;
        const k = this.kind[f];
        const d = this.dir[f];
        switch (k) {
            case KIND.BELT:
            case KIND.SOURCE:
            case KIND.CHEST:
            case KIND.CATCH:
                return d === travel;
            case KIND.SPLIT:
                return travel !== opposite(d);
            case KIND.MACHINE:
                return d === travel || (!!RECIPES[this.p0[f]]?.out2 && ((d + 1) & 3) === travel);
            case KIND.TUNNEL:
            case KIND.BRIDGE:
                return this.p0[f] === 1 && d === travel;
        }
        return false;
    }
    /** đặt địa hình một ô (dựng màn, trước khi đặt công trình) */
    setTerrain(x, y, t) {
        const c0 = this.idx(x, y);
        if (c0 < 0)
            return;
        this.ensureAround(x, y, 2);
        const c = this.at(c0);
        if (t.h !== undefined)
            this.height[c] = t.h;
        if (t.water !== undefined)
            this.tflags[c] = t.water ? this.tflags[c] | TER.WATER : this.tflags[c] & ~TER.WATER;
        if (t.noBore !== undefined)
            this.tflags[c] = t.noBore ? this.tflags[c] | TER.NOBORE : this.tflags[c] & ~TER.NOBORE;
        if (t.slot !== undefined)
            this.tflags[c] = t.slot ? this.tflags[c] | TER.SLOT : this.tflags[c] & ~TER.SLOT;
        if (t.land !== undefined)
            this.land[c] = t.land ? 1 : 0;
        if (t.water)
            this.land[c] = 0;
        if (t.ramp !== undefined)
            this.ramp[c] = t.ramp & 15;
        if (this.pg)
            this.terrEdit(c0);
        else
            this.computeEdges();
        this.topoDirty = this.topoFull = true;
        this.powDirty = true;
    }
    /** cạnh dốc giữa ô (x, y) và ô kề hướng d (cả hai phía) */
    setRamp(x, y, d) {
        const c = this.idx(x, y);
        const n = c < 0 ? -1 : this.nb(c, d);
        if (n < 0)
            return;
        this.ensureAround(x, y, 3);
        this.ramp[this.at(c)] |= 1 << d;
        this.ramp[this.at(n)] |= 1 << opposite(d);
        if (this.pg) {
            this.terrEdit(c);
            this.terrEdit(n);
        }
        else
            this.computeEdges();
        this.topoDirty = this.topoFull = true;
    }
    /**
     * Ghi địa hình một ô theo chỉ số logic (dựng màn / fixture vàng; như ghi thẳng vào mảng ở lưới đặc — bên gọi tự `computeEdges()`).
     * Lưới theo trang: cấp trang + ghi vào sổ sửa địa hình (vào ảnh chụp) + tính lại cạnh quanh ô.
     */
    setCellTerrain(c, t) {
        if (c < 0 || c >= this.N)
            return;
        if (this.pg)
            this.ensureAround(c % this.W, (c / this.W) | 0, 2);
        const i = this.at(c);
        if (t.land !== undefined)
            this.land[i] = t.land;
        if (t.height !== undefined)
            this.height[i] = t.height;
        if (t.tflags !== undefined)
            this.tflags[i] = t.tflags;
        if (t.ramp !== undefined)
            this.ramp[i] = t.ramp;
        if (this.pg)
            this.terrEdit(c);
    }
    computeEdges() {
        if (this.ruleset === 1)
            return;
        if (this.pg) {
            for (const c of this.pg.order())
                this.edgeAt(c);
            return;
        }
        for (let c = 0; c < this.N; c++) {
            let m = 0;
            for (let d = 0; d < 4; d++) {
                const n = this.nb(c, d);
                if (n < 0)
                    continue;
                const dh = this.height[n] - this.height[c];
                if (dh === 0 || ((dh === 1 || dh === -1) && (this.ramp[c] >> d) & 1))
                    m |= 1 << d;
            }
            this.edge[c] = m;
        }
    }
    /** đặt bảng lịch (dữ liệu màn) */
    setSchedules(s) {
        this.scheds = s.map((x) => ({ period: x.period, phases: [...x.phases] }));
        this.schedNext = this.scheds.map((x) => {
            const P = Math.max(1, x.period);
            const hit = new Uint8Array(P);
            for (const p of x.phases)
                hit[((p % P) + P) % P] = 1;
            const nx = new Int32Array(P).fill(-1);
            // khoảng tới sự kiện kế (≥ 0), vòng qua chu kỳ
            let any = false;
            for (let i = 0; i < P; i++)
                if (hit[i])
                    any = true;
            if (!any)
                return nx;
            for (let r = 0; r < P; r++) {
                let k = 0;
                while (!hit[(r + k) % P])
                    k++;
                nx[r] = k;
            }
            return nx;
        });
    }
    /** tick sự kiện kế ≥ t của lịch i (−1 nếu lịch rỗng) */
    nextEvent(i, t) {
        const s = this.scheds[i];
        const nx = this.schedNext[i];
        if (!s || !nx)
            return -1;
        const k = nx[t % s.period];
        return k < 0 ? -1 : t + k;
    }
    isEvent(i, t) {
        const s = this.scheds[i];
        const nx = this.schedNext[i];
        return !!s && !!nx && nx[t % s.period] === 0;
    }
    // ───────────── lệnh ─────────────
    /** xếp lệnh — áp dụng đầu tick kế tiếp (ghi nhật ký kèm tick đó) */
    enqueue(cmd) {
        this.pending.push(cmd);
    }
    /** đặt thực thể NGAY (dựng màn trước tick 0; không ghi nhật ký) */
    setup(cmd) {
        return this.apply(cmd);
    }
    /** kiểm tra lệnh mà KHÔNG áp dụng (bóng ma / xem trước) — chỉ lệnh đơn */
    check(cmd) {
        return this.validate(cmd);
    }
    /** đặt sẵn một món lên ô băng (x, y), cách mép ra của ô `o` đơn vị con (dựng màn) */
    seed(x, y, item, o = SUB / 2) {
        const c = this.idx(x, y);
        if (c < 0 || this.cell[this.at(c)] < 0 || this.kind[this.cell[this.at(c)]] !== KIND.BELT)
            return false;
        if (this.topoDirty)
            rebuildTopo(this);
        const s = this.segOf[this.at(c)];
        if (s < 0)
            return false;
        const items = this.collectSegItems(s, []);
        items.push(c, o, item, 0);
        this.resetSegItems(s);
        this.placeItems(items);
        this.rebuilds++;
        return true;
    }
    ok(applied = 1) {
        return { ok: true, applied };
    }
    fail(err) {
        return { ok: false, applied: 0, err };
    }
    /** kiểm tra một lệnh đơn (không đổi trạng thái); trả ok = true nếu sẽ áp dụng được */
    validate(cmd) {
        if (cmd.k === "batch")
            return this.fail("param");
        if ((cmd.k === "pair" || cmd.k === "config") && this.ruleset === 1)
            return this.fail("ruleset");
        const c = this.idx(cmd.x, cmd.y);
        if (c < 0)
            return this.fail("bounds");
        // lưới theo trang: lệnh đặt cần địa hình thật quanh ô → cấp trang (bộ đệm — không đổi trạng thái có nghĩa)
        if (this.pg && (cmd.k === "place" || cmd.k === "pair"))
            this.ensureAround(cmd.x, cmd.y, PAGE_MARGIN + (cmd.k === "pair" ? PAIR_MAX : 0));
        const ci = this.at(c);
        const e = this.cell[ci];
        if (cmd.k === "remove") {
            if (e < 0)
                return this.fail("empty");
            if (this.locked[e])
                return this.fail("locked");
            // bộ luật 4: không gỡ ô luồng dưới sà lan (trừ chính ô sà lan của nó — gỡ cả sà lan)
            if (this.x4 && isRs4Kind(this.kind[e]) && bargeAt(this, c, this.kind[e] === KIND.BARGE ? e : -1))
                return this.fail("busy");
            if (isPairKind(this.kind[e])) {
                const o = this.cell[this.at(this.p1[e])];
                if (o >= 0 && this.locked[o])
                    return this.fail("locked");
            }
            return this.ok();
        }
        if (cmd.k === "param")
            return e < 0 ? this.fail("empty") : this.ok();
        if (cmd.k === "config") {
            // người chơi chỉ cấu hình: tay gắp — món lọc (p1); bộ chia — chế độ (p0) + cấu hình (p1)
            if (e < 0)
                return this.fail("empty");
            if (this.locked[e])
                return this.fail("locked");
            const k = this.kind[e];
            if (k === KIND.INSERTER)
                return this.validParams(k, this.p0[e], cmd.p1 ?? this.p1[e], 0) ? this.ok() : this.fail("param");
            if (k === KIND.SPLIT)
                return this.validParams(k, cmd.p0 ?? this.p0[e], cmd.p1 ?? this.p1[e], 0) ? this.ok() : this.fail("param");
            // bộ luật 3: phép của cổng, đại lượng / ngưỡng cảm biến, ngưỡng van tràn
            if (this.rs3 && (k === KIND.GATE || k === KIND.SENSOR || k === KIND.VALVE))
                return this.validParams(k, cmd.p0 ?? this.p0[e], cmd.p1 ?? this.p1[e], 0) ? this.ok() : this.fail("param");
            // bộ luật 4: luật rời bến (p1) — vai bến (p0) đổi = đổi công cụ → không cấu hình
            if (this.rs4 && k === KIND.DOCK)
                return cmd.p0 === undefined && this.validParams(k, this.p0[e], cmd.p1 ?? this.p1[e], 0) ? this.ok() : this.fail("param");
            // bộ luật 5: pha cửa phóng (p1) — cỡ (p0) đổi = đổi công cụ → không cấu hình
            if (this.rs5 && k === KIND.LAUNCH)
                return cmd.p0 === undefined && this.validParams(k, this.p0[e], cmd.p1 ?? this.p1[e], 0) ? this.ok() : this.fail("param");
            return this.fail("param");
        }
        if (cmd.k === "rotate") {
            if (e < 0)
                return this.fail("empty");
            if (this.locked[e])
                return this.fail("locked");
            if (this.ruleset === 2) {
                if (isPairKind(this.kind[e]))
                    return this.fail("pair");
                const nd = cmd.dir ?? ((this.dir[e] + 1) & 3);
                if (this.kind[e] === KIND.INSERTER) {
                    const g = this.insGeomErr(c, nd, this.p0[e]);
                    if (g)
                        return this.fail(g);
                }
            }
            return this.ok();
        }
        if (cmd.k === "pair") {
            const r = checkPair(this, cmd.kind, cmd.x, cmd.y, cmd.dir, cmd.len);
            if (!r.ok)
                return this.fail(r.err);
            if (!cmd.locked) {
                const key = toolKey(cmd.kind, 0);
                const lim = this.limits[key];
                if (lim !== undefined && this.countTool(key) + 2 > lim)
                    return this.fail("limit");
            }
            return this.ok(2);
        }
        // place
        if (this.ruleset === 1 && !KINDS_V1.includes(cmd.kind))
            return this.fail("ruleset");
        if (!this.rs3 && isRs3Kind(cmd.kind))
            return this.fail("ruleset");
        if (!this.rs4 && isRs4Kind(cmd.kind))
            return this.fail("ruleset");
        if (!this.rs5 && isRs5Kind(cmd.kind))
            return this.fail("ruleset");
        if (this.ruleset === 2 && isPairKind(cmd.kind))
            return this.fail("pair");
        // bộ luật 4: ô luồng chỉ trên nước; mọi loại khác chỉ trên đất
        if (isRs4Kind(cmd.kind)) {
            if (!(this.tflags[ci] & TER.WATER))
                return this.fail("dry");
        }
        else if (!this.land[ci])
            return this.fail("water");
        if (this.ruleset === 2 && this.tflags[ci] & TER.SLOT && cmd.kind !== KIND.INSERTER)
            return this.fail("slot");
        if (e >= 0) {
            // kéo luồng qua luồng cũ = đổi hướng / chiều (như băng)
            if ((cmd.kind === KIND.BELT && this.kind[e] === KIND.BELT) || (this.rs4 && cmd.kind === KIND.LANE && this.kind[e] === KIND.LANE)) {
                if (this.locked[e])
                    return this.fail("locked");
                return this.ok(this.dir[e] === cmd.dir && (this.ruleset === 1 || (cmd.p0 ?? 0) === this.p0[e]) ? 0 : 1);
            }
            return this.fail("occupied");
        }
        if (this.ruleset === 2) {
            if (this.deck[ci] >= 0 && this.height[ci] >= this.deck[ci])
                return this.fail("clearance");
            const p0 = cmd.p0 ?? (cmd.kind === KIND.CHEST ? CHEST_CAP : 0);
            if (!this.validParams(cmd.kind, p0, cmd.p1 ?? 0, cmd.p2 ?? 0))
                return this.fail("param");
            if (cmd.kind === KIND.INSERTER) {
                const g = this.insGeomErr(c, cmd.dir, p0);
                if (g)
                    return this.fail(g);
            }
        }
        const p0 = cmd.p0 ?? (cmd.kind === KIND.CHEST ? CHEST_CAP : 0);
        if (!cmd.locked) {
            const key = toolKey(cmd.kind, p0);
            const lim = this.limits[key];
            if (lim !== undefined && this.countTool(key) >= lim)
                return this.fail("limit");
        }
        return this.ok();
    }
    /** tham số hợp lệ theo loại (bộ luật 2) */
    validParams(kind, p0, p1, p2) {
        if (this.ruleset === 1)
            return true;
        switch (kind) {
            case KIND.BELT:
                return p0 === 0 || p0 === 1;
            case KIND.MACHINE:
                return !!RECIPES[p0] && (this.rs3 || !RECIPES[p0].rs3);
            case KIND.INSERTER:
                return p0 >= 0 && p0 <= 2 && p1 >= 0 && p1 < ITEM_COUNT;
            case KIND.SPLIT:
                if (p0 === SPLIT_MODE.RR)
                    return true;
                if (p0 === SPLIT_MODE.PRIORITY)
                    return p1 >= 0 && p1 <= 2;
                if (p0 === SPLIT_MODE.FILTER)
                    return (p1 & 3) <= 2 && p1 >> 2 > 0 && p1 >> 2 < ITEM_COUNT;
                return false;
            case KIND.SOURCE:
                return (p2 === 0 || !!this.scheds[p2 - 1]) && !isFluidItem(p0);
            case KIND.SINK:
                // bến lưu chất (bộ luật 3): p2 = nhu cầu / tick (0 = hút hết) thay cho lịch vé
                if (isFluidItem(p0))
                    return this.rs3 && p2 >= 0 && p2 <= 100000;
                return p2 === 0 || !!this.scheds[p2 - 1];
            case KIND.CHEST:
                return p0 >= 0;
            case KIND.GEN:
                return p0 >= 0;
            case KIND.PIPE:
            case KIND.PUMP:
                return p0 === 0;
            case KIND.TANK:
                return p0 > 0 && p0 <= 1000000;
            case KIND.VALVE:
                return p1 >= 0 && p1 <= 100;
            case KIND.SENSOR:
                return p0 >= 0 && p0 <= 4 && p1 >= 0 && p1 <= 1000000;
            case KIND.GATE:
                return p0 >= 0 && p0 <= 5 && p1 >= 0 && p1 <= 1000;
            case KIND.LANE:
            case KIND.SIGNAL:
                return (p0 === 0 || p0 === 1) && p1 === 0;
            case KIND.DOCK:
                return (p0 === 0 || p0 === 1) && p1 >= 0 && p1 <= 600;
            case KIND.BARGE:
                return p0 === 0 && p1 === 0;
            case KIND.LAUNCH:
                return (p0 === 0 || p0 === 1) && p1 >= 0 && p1 < LAUNCH_SPEC[p0].period && p2 === 0;
            case KIND.CATCH:
                return p0 === 0 && p1 === 0 && p2 === 0;
        }
        return true;
    }
    /** lỗi hình học tay gắp: hai đầu trong lưới, bản lề + ô lấy + ô thả (+ ô trung gian tay dài) cùng cao độ */
    insGeomErr(c, d, variant) {
        const r = INS_REACH[variant] ?? 1;
        const h = this.height[this.at(c)];
        for (let k = -r; k <= r; k++) {
            if (k === 0)
                continue;
            const n = this.nbk(c, d, k);
            if (n < 0)
                return "bounds";
            if (this.height[this.at(n)] !== h)
                return "height";
        }
        return null;
    }
    apply(cmd) {
        if (cmd.k === "batch") {
            if (cmd.atomic) {
                // nguyên tử: chạy thử trên bản sao chỉ-bố-cục (không món, không cấu trúc) — kiểm tra chỉ phụ thuộc bố cục + địa hình, nên lần
                // áp thật cho cùng kết quả từng lệnh; một lệnh hỏng → không áp gì (trạng thái thật không bị chạm)
                const probe = this.layoutProbe();
                for (let i = 0; i < cmd.cmds.length; i++) {
                    const r = probe.apply(cmd.cmds[i]);
                    if (!r.ok)
                        return { ok: false, applied: 0, err: r.err, at: i };
                }
            }
            let applied = 0;
            let err;
            for (const c of cmd.cmds) {
                const r = this.apply(c);
                applied += r.applied;
                if (!r.ok && !err)
                    err = r.err;
            }
            return { ok: !err, applied, err };
        }
        const v = this.validate(cmd);
        if (!v.ok || v.applied === 0)
            return v;
        const c = this.idx(cmd.x, cmd.y);
        const e = this.cell[this.at(c)];
        switch (cmd.k) {
            case "remove":
                if (isPairKind(this.kind[e])) {
                    const o = this.cell[this.at(this.p1[e])];
                    this.destroy(e);
                    if (o >= 0)
                        this.destroy(o);
                    return this.ok(2);
                }
                this.destroy(e);
                return this.ok();
            case "param":
            case "config": {
                if (this.ruleset === 2)
                    this.touchEnt(e);
                if (cmd.p0 !== undefined && !(cmd.k === "config" && this.kind[e] === KIND.INSERTER))
                    this.p0[e] = cmd.p0;
                if (cmd.p1 !== undefined)
                    this.p1[e] = cmd.p1;
                if (cmd.k === "param" && cmd.p2 !== undefined)
                    this.p2[e] = cmd.p2;
                if (this.ruleset === 2) {
                    this.touchEnt(e);
                    this.topoDirty = true;
                    this.powDirty = true;
                    this.reschedule(e);
                }
                this.wakeEnt(e);
                return this.ok();
            }
            case "rotate": {
                const nd = cmd.dir ?? ((this.dir[e] + 1) & 3);
                if (nd === this.dir[e])
                    return this.ok(0);
                this.touchEnt(e);
                this.dir[e] = nd;
                this.touchEnt(e);
                this.topoDirty = true;
                this.wakeEnt(e);
                return this.ok();
            }
            case "pair": {
                const r = checkPair(this, cmd.kind, cmd.x, cmd.y, cmd.dir, cmd.len);
                const cx = this.idx(r.ex, r.ey);
                const a = this.create(c, cmd.kind, cmd.dir, 0, cx, !!cmd.locked, undefined, cmd.len);
                const b = this.create(cx, cmd.kind, cmd.dir, 1, c, !!cmd.locked, undefined, cmd.len);
                this.markPairSpan(a, true);
                void b;
                return this.ok(2);
            }
            case "place": {
                if (e >= 0) {
                    // băng đè băng = đổi hướng (kéo tuyến qua băng cũ); bộ luật 2: cũng đổi bậc tốc độ
                    this.touchEnt(e);
                    this.dir[e] = cmd.dir;
                    if (this.ruleset === 2)
                        this.p0[e] = cmd.p0 ?? 0;
                    this.touchEnt(e);
                    this.topoDirty = true;
                    return this.ok();
                }
                const p0 = cmd.p0 ?? (cmd.kind === KIND.CHEST ? CHEST_CAP : 0);
                this.create(c, cmd.kind, cmd.dir, p0, cmd.p1 ?? 0, !!cmd.locked, undefined, cmd.p2 ?? 0);
                return this.ok();
            }
        }
        return this.fail("param");
    }
    /**
     * Bản sao CHỈ BỐ CỤC để kiểm lệnh (batch nguyên tử, xem trước blueprint): địa hình, lịch, giới hạn, thực thể cùng id / tham số, dải
     * ngầm / mặt cầu — không món, không cấu trúc đoạn, không điện. O(số thực thể + số ô), không chạm trạng thái thật.
     */
    layoutProbe() {
        if (this.pg) {
            // lưới theo trang: cùng nguồn + sổ sửa địa hình; trang cấp theo công trình (create) — O(thực thể + trang)
            const p = new FactorySim(this.W, this.H, { ruleset: this.ruleset, gridPower: this.gridPower, rs3: this.rs3, rs4: this.rs4, rs5: this.rs5, paged: { bits: this.pg.bits, terrain: this.terrSrc } });
            p.terr = new Map(this.terr);
            p.tick = this.tick;
            if (this.scheds.length)
                p.setSchedules(this.scheds);
            p.limits = { ...this.limits };
            for (let e = 0; e < this.maxId; e++)
                if (this.kind[e])
                    p.create(this.cellOf(e), this.kind[e], this.dir[e], this.p0[e], this.p1[e], !!this.locked[e], e, this.p2[e]);
            for (let e = 0; e < this.maxId; e++)
                if (isPairKind(this.kind[e]) && this.p0[e] === 0)
                    p.markPairSpan(e, true);
            p.maxId = this.maxId;
            p.free = [...this.free];
            return p;
        }
        const p = new FactorySim(this.W, this.H, { ruleset: this.ruleset, gridPower: this.gridPower, rs3: this.rs3, rs4: this.rs4, rs5: this.rs5 });
        p.land.set(this.land);
        p.height.set(this.height);
        p.tflags.set(this.tflags);
        p.ramp.set(this.ramp);
        p.edge.set(this.edge);
        p.under.set(this.under);
        p.deck.set(this.deck);
        p.tick = this.tick;
        if (this.scheds.length)
            p.setSchedules(this.scheds);
        p.limits = { ...this.limits };
        for (let e = 0; e < this.maxId; e++)
            if (this.kind[e])
                p.create(this.cellOf(e), this.kind[e], this.dir[e], this.p0[e], this.p1[e], !!this.locked[e], e, this.p2[e]);
        p.maxId = this.maxId;
        p.free = [...this.free];
        return p;
    }
    /** số thực thể người chơi đặt (không khoá) theo công cụ */
    countTool(key) {
        let n = 0;
        for (let e = 0; e < this.maxId; e++)
            if (this.kind[e] && !this.locked[e] && toolKey(this.kind[e], this.p0[e]) === key)
                n++;
        return n;
    }
    ensureEnt(n) {
        this.x3?.ensure(n);
        if (this.kind.length >= n)
            return;
        this.kind = grow(this.kind, n);
        this.dir = grow(this.dir, n);
        this.ex = grow(this.ex, n);
        this.ey = grow(this.ey, n);
        this.p0 = grow(this.p0, n);
        this.p1 = grow(this.p1, n);
        this.p2 = grow(this.p2, n);
        this.locked = grow(this.locked, n);
        this.bufA = grow(this.bufA, n);
        this.bufB = grow(this.bufB, n);
        this.outN = grow(this.outN, n);
        this.outB = grow(this.outB, n);
        this.finish = grow(this.finish, n);
        this.rr = grow(this.rr, n);
        this.held = grow(this.held, n);
        this.crafts = grow(this.crafts, n);
        this.iSt = grow(this.iSt, n);
        this.insValid = grow(this.insValid, n);
        this.wRem = grow(this.wRem, n);
        this.wLast = grow(this.wLast, n);
        this.wRate = grow(this.wRate, n);
        this.comp = grow(this.comp, n);
        this.cnt2 = grow(this.cnt2, n);
        this.tkPrev = grow(this.tkPrev, n);
        this.tkLast = grow(this.tkLast, n);
        this.heldBorn = grow(this.heldBorn, n);
        this.firstAt = grow(this.firstAt, n);
        this.reason = grow(this.reason, n);
        this.since = grow(this.since, n);
        this.eInCur = grow(this.eInCur, n);
        this.eInNext = grow(this.eInNext, n);
        const L = this.kind.length;
        this.racc = grow(this.racc, L * N_REASON);
        this.mBorn = grow(this.mBorn, L * MB);
        this.got = grow(this.got, L * ITEM_COUNT);
    }
    /** tạo thực thể (đã kiểm tra) — id tất định: tái dùng id trống gần nhất (ngăn xếp), không thì id mới */
    create(c, kind, dir, p0, p1, locked, id, p2 = 0) {
        const e = id ?? (this.free.length ? this.free.pop() : this.maxId++);
        this.ensureEnt(Math.max(e, this.maxId) + 1);
        // lưới theo trang: bất biến lề — mọi ô cách công trình ≤ PAGE_MARGIN đã cấp
        if (this.pg)
            this.ensureAround(c % this.W, (c / this.W) | 0);
        this.kind[e] = kind;
        this.dir[e] = dir;
        this.ex[e] = c % this.W;
        this.ey[e] = (c / this.W) | 0;
        this.p0[e] = p0;
        this.p1[e] = p1;
        this.p2[e] = p2;
        this.locked[e] = locked ? 1 : 0;
        this.bufA[e] = 0;
        this.bufB[e] = 0;
        this.outN[e] = 0;
        this.outB[e] = 0;
        this.finish[e] = -1;
        this.rr[e] = 0;
        this.held[e] = 0;
        this.crafts[e] = 0;
        this.iSt[e] = INS_ST.READY;
        this.insValid[e] = 0;
        this.wRem[e] = 0;
        this.wLast[e] = 0;
        this.wRate[e] = this.gridPower ? 0 : POWER_Q;
        this.comp[e] = -1;
        this.cnt2[e] = 0;
        this.tkPrev[e] = -1;
        this.tkLast[e] = -1;
        this.heldBorn[e] = 0;
        this.firstAt[e] = -1;
        this.reason[e] = 0;
        this.since[e] = this.tick;
        this.racc.fill(0, e * N_REASON, e * N_REASON + N_REASON);
        this.mBorn.fill(0, e * MB, e * MB + MB);
        this.got.fill(0, e * ITEM_COUNT, e * ITEM_COUNT + ITEM_COUNT);
        this.cell[this.at(c)] = e;
        if (kind === KIND.CHEST) {
            const cap = Math.max(0, p0);
            this.chest.set(e, { item: new Uint8Array(cap), born: new Int32Array(this.trace ? cap : 0), head: 0, n: 0 });
        }
        if (kind === KIND.SINK && this.trace)
            this.lat.set(e, new Int32Array(LAT_MAX + 1));
        if (this.x3) {
            const x = this.x3;
            x.lastEnd[e] = -1;
            x.fv[e] = 0;
            x.ft[e] = 0;
            x.lv[e] = 0;
            x.ls[e] = 0;
            x.ctl[e] = -1;
            x.moved[e] = 0;
            x.movedSum[e] = 0;
            x.carT[e] = 0;
            x.carP[e] = 0;
            if (isFluidKind(kind))
                x.dirty = true;
        }
        if (this.x4 && isRs4Kind(kind)) {
            this.x4.dirty = true;
            if (kind === KIND.BARGE)
                bargeCreated(this, e);
        }
        if (kind === KIND.SOURCE && !(this.ruleset === 2 && p2 > 0)) {
            this.finish[e] = this.tick + 1;
            this.timers.push((this.tick + 1) * TKEY + e);
        }
        if (this.ruleset === 2)
            this.reschedule(e);
        this.touchEnt(e);
        this.topoDirty = true;
        if (kind === KIND.POLE || kind === KIND.GEN || kind === KIND.MACHINE)
            this.powDirty = true;
        return e;
    }
    /** nguồn xung / bến theo vé: hẹn sự kiện lịch kế tiếp (> tick hiện tại) */
    reschedule(e) {
        const k = this.kind[e];
        const sc = this.p2[e] - 1;
        if (sc < 0 || (k !== KIND.SOURCE && k !== KIND.SINK) || (k === KIND.SINK && isFluidItem(this.p0[e])))
            return;
        const t = this.nextEvent(sc, this.tick + 1);
        this.finish[e] = t;
        if (t >= 0)
            this.timers.push(t * TKEY + e);
    }
    destroy(e) {
        const c = this.cellOf(e);
        const k = this.kind[e];
        this.touchEnt(e);
        if (k === KIND.MACHINE) {
            this.lost += this.bufA[e] + this.bufB[e] + this.outN[e] + this.outB[e];
            // bộ luật 2: nguyên liệu của mẻ dở đã trừ → thu hồi (giao dịch có đếm)
            const r = RECIPES[this.p0[e]];
            if (this.ruleset === 2 && r && this.finish[e] !== -1)
                for (const [, q] of r.inputs) {
                    this.lost += q;
                    this.nConsumed -= q;
                }
        }
        if ((k === KIND.SPLIT || k === KIND.INSERTER) && this.held[e])
            this.lost++;
        if (k === KIND.CHEST)
            this.lost += this.chest.get(e)?.n ?? 0;
        if (isPairKind(k) && this.p0[e] === 0)
            this.markPairSpan(e, false);
        if (k === KIND.POLE || k === KIND.GEN || k === KIND.MACHINE)
            this.powDirty = true;
        if (this.x3) {
            if (isFluidCell(k))
                fluidRemoved(this, e);
            if (isFluidKind(k))
                this.x3.dirty = true;
            this.x3.waitF.delete(e);
            this.x3.ctl[e] = -1;
            this.x3.lv[e] = 0;
            this.x3.ls[e] = 0;
        }
        if (this.x4 && isRs4Kind(k))
            laneRemoved(this, e);
        if (this.x5 && isRs5Kind(k))
            rs5Removed(this, e);
        this.chest.delete(e);
        this.lat.delete(e);
        this.kind[e] = KIND.EMPTY;
        this.finish[e] = -1;
        this.held[e] = 0;
        this.cell[this.at(c)] = -1;
        this.free.push(e);
        this.topoDirty = true;
    }
    /** ghi / xoá chiếm chỗ ngầm (hầm) hoặc mặt cầu (cầu) trên các ô giữa của cặp có miệng vào e */
    markPairSpan(e, on) {
        const c = this.cellOf(e);
        const d = this.dir[e];
        const len = this.p2[e];
        const axis = d & 1 ? 2 : 1;
        const deck = Math.max(this.height[this.at(c)], this.height[this.at(this.p1[e])]);
        for (let j = 1; j < len; j++) {
            const m0 = this.nbk(c, d, j);
            if (m0 < 0)
                continue;
            const m = this.at(m0);
            if (this.kind[e] === KIND.TUNNEL)
                this.under[m] = on ? this.under[m] | axis : this.under[m] & ~axis;
            else
                this.deck[m] = on ? deck : -1;
        }
    }
    /** đánh dấu ô bẩn (dựng lại cấu trúc quanh đó) */
    markDirty(c) {
        if (c < 0 || this.dirtyMark[this.at(c)])
            return;
        this.dirtyMark[this.at(c)] = 1;
        this.dirtyList.push(c);
        this.topoDirty = true;
    }
    /** đánh dấu mọi ô mà cấu trúc quanh thực thể e phụ thuộc (ô của nó, ô lấy / thả của tay, đầu kia của cặp) */
    touchEnt(e) {
        const c = this.cellOf(e);
        this.markDirty(c);
        const k = this.kind[e];
        // bộ luật 4: đổi hướng / chiều / tham số ô luồng → dựng lại khối, tính lại đường
        if (this.x4 && isRs4Kind(k))
            this.x4.dirty = true;
        if (k === KIND.INSERTER) {
            this.markDirty(insPickCell(this, e));
            this.markDirty(insDropCell(this, e));
        }
        else if (isPairKind(k))
            this.markDirty(this.p1[e]);
    }
    // ───────────── lập lịch ─────────────
    wakeEnt(e) {
        if (this.phase === 0 || (this.phase === 1 && e > this.curE)) {
            if (!this.eInCur[e]) {
                this.eInCur[e] = 1;
                this.eHeap.push(e);
            }
        }
        else if (!this.eInNext[e]) {
            this.eInNext[e] = 1;
            this.eNext.push(e);
        }
    }
    wakeSeg(s) {
        this.wakeKeyAt(this.segKey[s], this.segKX[s]);
    }
    wakeKey(k) {
        this.wakeKeyAt(k, this.kx(k));
    }
    /** đánh thức khoá k (i = chỉ số lưu của khoá) */
    wakeKeyAt(k, i) {
        if (this.phase < 2) {
            if (!this.sInCurK[i]) {
                this.sInCurK[i] = 1;
                if (this.sBatchN >= this.sBatch.length)
                    this.sBatch = grow(this.sBatch, this.sBatchN + 1);
                this.sBatch[this.sBatchN++] = k;
            }
        }
        else if (k > this.curK) {
            if (!this.sInCurK[i]) {
                this.sInCurK[i] = 1;
                this.sHeap.push(k);
            }
        }
        else if (!this.sInNextK[i]) {
            this.sInNextK[i] = 1;
            this.sNext.push(k);
        }
    }
    stayEnt(e) {
        if (!this.eInNext[e]) {
            this.eInNext[e] = 1;
            this.eNext.push(e);
        }
    }
    /** đăng ký "chờ ô c có chỗ" (h ≥ 0: thực thể, h < 0: đoạn khoá −h−1) */
    wait(c, h) {
        if (c < 0 || this.noSleep)
            return;
        this.waiters.add(this.at(c), h);
    }
    /** ô c vừa có chỗ → đánh thức mọi kẻ đang chờ */
    wakeCell(c) {
        const W = this.waiters;
        const ci = this.at(c);
        if (W.head[ci] < 0)
            return;
        let i = W.take(ci);
        while (i >= 0) {
            const h = W.val[i];
            i = W.release(i);
            if (h >= 0) {
                if (this.kind[h])
                    this.wakeEnt(h);
            }
            else {
                const k = -h - 1;
                if (this.segAtKey[this.kx(k)] >= 0)
                    this.wakeKey(k);
            }
        }
    }
    /** tay e chờ "ô lấy c có món" */
    waitPick(c, e) {
        if (c < 0 || this.noSleep)
            return;
        this.pickWaiters.add(this.at(c), e);
    }
    /** ô c vừa có món để lấy → đánh thức tay đang chờ */
    notifyPick(c) {
        const P = this.pickWaiters;
        const ci = this.at(c);
        if (P.head[ci] < 0)
            return;
        let i = P.take(ci);
        while (i >= 0) {
            const h = P.val[i];
            i = P.release(i);
            if (this.kind[h])
                this.wakeEnt(h);
        }
    }
    wakeAll() {
        for (let e = 0; e < this.maxId; e++)
            if (this.kind[e] && this.kind[e] !== KIND.BELT)
                this.wakeEnt(e);
        for (let s = 0; s < this.segN; s++)
            if (this.segAlive[s])
                this.wakeSeg(s);
    }
    // ───────────── tick ─────────────
    step() {
        this.tick++;
        this.phase = 0;
        // việc dồn từ tick trước
        for (const e of this.eNext) {
            this.eInNext[e] = 0;
            this.wakeEnt(e);
        }
        this.eNext.length = 0;
        for (const k of this.sNext) {
            const i = this.kx(k);
            this.sInNextK[i] = 0;
            if (this.segAtKey[i] >= 0)
                this.wakeKey(k);
        }
        this.sNext.length = 0;
        // lệnh lịch màn (một phần trạng thái đầu, không ghi nhật ký) rồi lệnh người chơi
        while (this.scriptAt < this.script.length && this.script[this.scriptAt].tick <= this.tick)
            this.apply(this.script[this.scriptAt++].cmd);
        this.lastResults = [];
        if (this.pending.length) {
            const cmds = this.pending;
            this.pending = [];
            for (const cmd of cmds) {
                this.log.push({ tick: this.tick, cmd });
                this.lastResults.push(this.apply(cmd));
            }
        }
        if (this.topoDirty)
            rebuildTopo(this);
        if (this.powDirty)
            updatePower(this);
        if (this.x3?.dirty)
            rebuildFluid(this);
        if (this.noSleep)
            this.wakeAll();
        // hẹn giờ tới hạn
        while (this.timers.peek() < (this.tick + 1) * TKEY) {
            const k = this.timers.pop();
            const e = k % TKEY;
            if (!this.kind[e])
                continue;
            this.wakeEnt(e);
            // bến theo vé: vé chỉ có trong đúng tick này → đánh thức kẻ chờ NGAY đầu tick (như noSleep: ai tới lượt trước cũng thấy vé)
            if (this.kind[e] === KIND.SINK && this.p2[e] && this.finish[e] === this.tick) {
                this.ticketRollover(e);
                this.wakeCell(this.cellOf(e));
            }
            // tay về tới hạn: bộ chia chờ ở ô tay giao được ngay tick này (giao dịch đọc "về tới hạn" như READY)
            else if (this.kind[e] === KIND.INSERTER && this.iSt[e] === INS_ST.BACK && this.finish[e] === this.tick)
                this.wakeCell(this.cellOf(e));
        }
        // pha thực thể
        this.phase = 1;
        this.workE = 0;
        while (this.eHeap.n) {
            const e = this.eHeap.pop();
            this.eInCur[e] = 0;
            this.curE = e;
            this.workE++;
            this.runEnt(e);
        }
        // pha đoạn băng (theo khoá chính tắc)
        this.phase = 2;
        this.workS = 0;
        const B = this.sBatch;
        const bn = this.sBatchN;
        B.subarray(0, bn).sort();
        let bi = 0;
        for (;;) {
            let k;
            if (bi < bn && (this.sHeap.n === 0 || B[bi] < this.sHeap.a[0]))
                k = B[bi++];
            else if (this.sHeap.n)
                k = this.sHeap.pop();
            else
                break;
            const ki = this.kx(k);
            this.sInCurK[ki] = 0;
            const s = this.segAtKey[ki];
            if (s < 0)
                continue;
            this.curK = k;
            this.workS++;
            this.runSeg(s);
        }
        this.sBatchN = 0;
        this.phase = 0;
        this.curE = -1;
        this.curK = -1;
        // bộ luật 3: logic → lưu chất → bến lưu chất → đánh thức máy chờ lưu chất (rs3.ts)
        if (this.x3)
            rs3Tick(this);
        // bộ luật 4: sà lan (tới ô / bến / đèn / bước) theo id tăng dần (rs4.ts)
        if (this.x4)
            rs4Tick(this);
        // bộ luật 5: khoang đáp → bệ đón xuất → cửa sổ phóng (rs5.ts)
        if (this.x5)
            rs5Tick(this);
        if (this.ext)
            this.ext.afterTick(this);
    }
    run(ticks) {
        for (let i = 0; i < ticks; i++)
            this.step();
    }
    /** bảo đảm cấu trúc đã dựng (đọc số liệu ngoài tick) */
    ensureTopo() {
        if (this.topoDirty)
            rebuildTopo(this);
        if (this.powDirty)
            updatePower(this, false, this.tick + 1);
        if (this.x3?.dirty)
            rebuildFluid(this);
    }
    // ───────────── thực thể ─────────────
    runEnt(e) {
        switch (this.kind[e]) {
            case KIND.SOURCE:
                return this.ruleset === 2 && this.p2[e] ? this.runPulse(e) : this.runSource(e);
            case KIND.MACHINE:
                return this.ruleset === 1 ? this.runMachine1(e) : this.runMachine2(e);
            case KIND.SPLIT:
                return this.ruleset === 1 ? this.runSplit1(e) : this.runSplit2(e);
            case KIND.CHEST:
                return this.runChest(e);
            case KIND.INSERTER:
                return runInserter(this, e);
            case KIND.SINK:
                return;
        }
    }
    /** nguồn đều: món tới hạn chờ ở cửa xuất tới khi giao được (hoặc tay gắp lấy) rồi mới hẹn lần sau */
    runSource(e) {
        if (this.outN[e] === 0 && this.finish[e] >= 0 && this.finish[e] <= this.tick) {
            this.outN[e] = 1;
            this.finish[e] = -1;
            if (this.ruleset === 2)
                this.notifyPick(this.cellOf(e));
        }
        if (this.outN[e] > 0) {
            const c = this.cellOf(e);
            const d = this.dir[e];
            const t = this.outCell(c, d);
            if (t >= 0 && this.offer(t, d, this.p0[e], this.tick, this.ruleset === 1 ? d : d * 2))
                this.sourceReleased(e);
            else
                this.wait(t, e);
        }
    }
    /** món của nguồn đều đã rời cửa xuất (giao băng / tay lấy) → hẹn lần phát sau */
    sourceReleased(e) {
        this.outN[e] = 0;
        this.finish[e] = this.tick + sourceGap(this.p1[e], this.crafts[e]);
        this.nCreated++;
        if (this.crafts[e] === 0)
            this.firstAt[e] = this.tick;
        this.crafts[e]++;
        this.timers.push(this.finish[e] * TKEY + e);
    }
    /** nguồn xung (bộ luật 2): mỗi sự kiện lịch thử giao ĐÚNG MỘT lần; tắc → ghi `missedRelease` (cnt2), món không sinh ra */
    runPulse(e) {
        const sc = this.p2[e] - 1;
        if (!this.isEvent(sc, this.tick))
            return;
        if (this.finish[e] === this.tick) {
            const c = this.cellOf(e);
            const d = this.dir[e];
            const t = this.outCell(c, d);
            if (t >= 0 && this.offer(t, d, this.p0[e], this.tick, d * 2)) {
                this.nCreated++;
                if (this.crafts[e] === 0)
                    this.firstAt[e] = this.tick;
                this.crafts[e]++;
            }
            else
                this.cnt2[e]++;
            this.reschedule(e);
        }
    }
    /**
     * Bến theo vé: ĐẦU tick vé (pha hẹn giờ, trước mọi thực thể — không phụ thuộc ai chạy trước) chốt vé trước (trống nếu chưa dùng)
     * và hẹn vé kế. Vé của tick này dùng được trong cả tick.
     */
    ticketRollover(e) {
        if (this.ruleset !== 2)
            return;
        if (this.tkPrev[e] >= 0 && this.tkLast[e] !== this.tkPrev[e])
            this.cnt2[e]++;
        this.tkPrev[e] = this.tick;
        this.reschedule(e);
    }
    /** máy giai đoạn 0 (bộ luật 1) — giữ nguyên từng dòng */
    runMachine1(e) {
        const r = RECIPES[this.p0[e]];
        if (!r)
            return;
        if (this.finish[e] >= 0 && this.finish[e] <= this.tick) {
            this.outN[e] += r.outN;
            this.finish[e] = -1;
            this.crafts[e]++;
            this.nProduced += r.outN;
        }
        const c = this.cellOf(e);
        if (this.outN[e] > 0) {
            const d = this.dir[e];
            const t = this.nb(c, d);
            if (t >= 0 && this.offer(t, d, r.out, 0, d)) {
                this.outN[e]--;
                if (this.outN[e] > 0)
                    this.stayEnt(e);
            }
            else
                this.wait(t, e);
        }
        if (this.finish[e] < 0 && this.outN[e] + r.outN <= OUT_CAP) {
            const a = r.inputs[0];
            const b = r.inputs[1];
            if (a && this.bufA[e] >= a[1] && (!b || this.bufB[e] >= b[1])) {
                this.bufA[e] -= a[1];
                if (b)
                    this.bufB[e] -= b[1];
                this.nConsumed += a[1] + (b ? b[1] : 0);
                this.finish[e] = this.tick + r.ticks;
                this.timers.push(this.finish[e] * TKEY + e);
                this.wakeCell(c);
            }
        }
    }
    /**
     * Máy bộ luật 2: tiến độ theo ĐƠN VỊ CÔNG (mẻ cần ticks · Q, mỗi tick tích s = tỷ lệ cấp của thành phần điện; mẻ bắt đầu ở t
     * tích đơn vị đầu ở t + 1). Hai đầu vào trừ nguyên tử khi bắt đầu; đồng sản phẩm cần đủ chỗ CẢ HAI đầu ra trước mỗi mẻ.
     */
    runMachine2(e) {
        const r = RECIPES[this.p0[e]];
        if (!r)
            return;
        const c = this.cellOf(e);
        if (this.finish[e] >= 0 && this.finish[e] <= this.tick) {
            this.wRem[e] -= (this.tick - this.wLast[e]) * this.wRate[e];
            this.wLast[e] = this.tick;
            if (this.wRem[e] <= 0) {
                this.wRem[e] = 0;
                this.outN[e] += r.outN;
                if (r.out2)
                    this.outB[e] += r.out2N ?? 1;
                this.finish[e] = -1;
                this.crafts[e]++;
                this.nProduced += r.outN + (r.out2 ? (r.out2N ?? 1) : 0);
                if (this.trace)
                    this.mbCraftDone(e, r.outN, r.out2 ? (r.out2N ?? 1) : 0);
                if (this.x3) {
                    this.x3.lastEnd[e] = this.tick;
                    if (r.fout)
                        fluidPut(this, e, r);
                }
                this.notifyPick(c);
            }
            else {
                // (không xảy ra: hẹn đúng hạn) — hẹn lại theo tỷ lệ hiện tại
                this.finish[e] = this.wRate[e] > 0 ? this.tick + Math.ceil(this.wRem[e] / this.wRate[e]) : -2;
                if (this.finish[e] >= 0)
                    this.timers.push(this.finish[e] * TKEY + e);
            }
        }
        const d = this.dir[e];
        if (this.outN[e] > 0) {
            const t = this.outCell(c, d);
            if (t >= 0 && this.offer(t, d, r.out, this.trace ? this.mBorn[e * MB + 8] : 0, d * 2)) {
                this.outN[e]--;
                // hàng tick xuất phát của thành phẩm có 2 ô: mẻ lớn (lò nung, bộ luật 3) kẹp lại — bộ luật 2 luôn ≤ 2 (không đổi)
                if (this.trace)
                    this.mbShift(e, 8, 1, Math.min(2, this.outN[e] + 1));
                if (this.outN[e] > 0)
                    this.stayEnt(e);
            }
            else
                this.wait(t, e);
        }
        if (this.outB[e] > 0 && r.out2) {
            const d2 = (d + 1) & 3;
            const t = this.outCell(c, d2);
            if (t >= 0 && this.offer(t, d2, r.out2, this.trace ? this.mBorn[e * MB + 10] : 0, d2 * 2)) {
                this.outB[e]--;
                if (this.trace)
                    this.mbShift(e, 10, 1, Math.min(2, this.outB[e] + 1));
                if (this.outB[e] > 0)
                    this.stayEnt(e);
            }
            else
                this.wait(t, e);
        }
        if (this.finish[e] === -1 && this.outN[e] + r.outN <= outCapOf(r) && (!r.out2 || this.outB[e] + (r.out2N ?? 1) <= OUT_CAP)) {
            const a = r.inputs[0];
            const b = r.inputs[1];
            // lò mẻ (bộ luật 3): nguội (chưa chạy / rảnh quá `cool` tick) → làm nóng lại: thêm `preheat` tick + `preheatFin` lưu chất
            let cold = false;
            if (r.preheat && this.x3) {
                const le = this.x3.lastEnd[e];
                cold = le < 0 || this.tick - le > (r.cool ?? 0);
            }
            // bộ luật 3: lưu chất vào (fin) trừ nguyên tử CÙNG lúc với nguyên liệu — kiểm sau cùng (chỉ trừ khi món đã đủ)
            if (a && this.bufA[e] >= a[1] && (!b || this.bufB[e] >= b[1]) && (!r.fout || fluidRoom(this, e, r)) && (!r.fin || fluidTake(this, e, r, cold ? (r.preheatFin ?? 0) : 0))) {
                if (this.trace)
                    this.mbStart(e, a[1], b ? b[1] : 0);
                this.bufA[e] -= a[1];
                if (b)
                    this.bufB[e] -= b[1];
                this.nConsumed += a[1] + (b ? b[1] : 0);
                const tk = r.ticks + (cold ? (r.preheat ?? 0) : 0);
                this.wRem[e] = tk * POWER_Q;
                this.wLast[e] = this.tick;
                const s = this.wRate[e];
                this.finish[e] = s > 0 ? this.tick + Math.ceil(this.wRem[e] / s) : -2;
                if (this.finish[e] >= 0)
                    this.timers.push(this.finish[e] * TKEY + e);
                this.wakeCell(c);
            }
        }
        this.setReason(e, this.machineReason(e, r));
    }
    machineReason(e, r = RECIPES[this.p0[e]]) {
        if (!r)
            return REASON.STARVED;
        if (this.finish[e] !== -1)
            return this.wRate[e] > 0 ? REASON.WORK : REASON.NOPOWER;
        if (this.outN[e] + r.outN > outCapOf(r) || (r.out2 && this.outB[e] + (r.out2N ?? 1) > OUT_CAP))
            return REASON.OUTFULL;
        return REASON.STARVED;
    }
    /** đổi lý do (bộ đếm theo sự kiện: cộng dồn số tick của lý do cũ) */
    setReason(e, r) {
        const o = this.reason[e];
        if (o === r)
            return;
        this.racc[e * N_REASON + o] += this.tick - this.since[e];
        this.reason[e] = r;
        this.since[e] = this.tick;
    }
    /** số tick theo lý do tới hiện tại */
    reasonTicks(e, r) {
        return this.racc[e * N_REASON + r] + (this.reason[e] === r ? this.tick - this.since[e] : 0);
    }
    // ── truy dấu tick xuất phát trong máy (trace) ──
    mbPush(e, off, n, v) {
        this.mBorn[e * MB + off + n] = v;
    }
    mbShift(e, off, k, n) {
        const b = e * MB + off;
        for (let i = 0; i + k < n; i++)
            this.mBorn[b + i] = this.mBorn[b + i + k];
    }
    mbStart(e, ka, kb) {
        const b = e * MB;
        let m = 2147483647;
        for (let i = 0; i < ka; i++)
            m = Math.min(m, this.mBorn[b + i]);
        for (let i = 0; i < kb; i++)
            m = Math.min(m, this.mBorn[b + 4 + i]);
        this.mbShift(e, 0, ka, this.bufA[e]);
        this.mbShift(e, 4, kb, this.bufB[e]);
        this.mBorn[b + 12] = m === 2147483647 ? this.tick : m;
    }
    mbCraftDone(e, n1, n2) {
        const b = e * MB;
        const v = this.mBorn[b + 12];
        for (let i = 0; i < n1; i++)
            this.mbPush(e, 8, Math.min(1, this.outN[e] - n1 + i), v);
        for (let i = 0; i < n2; i++)
            this.mbPush(e, 10, Math.min(1, this.outB[e] - n2 + i), v);
    }
    /** bộ chia giai đoạn 0 (bộ luật 1) — giữ nguyên */
    runSplit1(e) {
        const item = this.held[e];
        if (!item)
            return;
        const c = this.cellOf(e);
        const base = this.dir[e];
        for (let k = 0; k < 3; k++) {
            const o = (this.rr[e] + k) % 3;
            const d = (base + 3 + o) & 3; // 0: trái, 1: trước, 2: phải
            const t = this.nb(c, d);
            if (t >= 0 && this.offer(t, d, item, 0, d)) {
                this.held[e] = 0;
                this.rr[e] = (o + 1) % 3;
                this.crafts[e]++;
                this.wakeCell(c);
                return;
            }
        }
        for (let o = 0; o < 3; o++)
            this.wait(this.nb(c, (base + 3 + o) & 3), e);
    }
    /** bộ chia bộ luật 2: luân phiên / ưu tiên (fallback luân phiên 2 ngả còn lại) / lọc theo loại */
    runSplit2(e) {
        const item = this.held[e];
        if (!item)
            return;
        // bộ luật 3: bộ chia có mạch logic trỏ vào = GHI ĐƯỜNG — tín hiệu 1 → chỉ ngả trái, 0 → chỉ ngả phải
        if (this.x3 && this.x3.ctl[e] >= 0) {
            const o = this.x3.ctl[e] ? 0 : 2;
            if (this.splitTry(e, o, item))
                return this.splitDone(e);
            return this.wait(this.outCell(this.cellOf(e), (this.dir[e] + 3 + o) & 3), e);
        }
        const mode = this.p0[e];
        if (mode === SPLIT_MODE.RR) {
            for (let k = 0; k < 3; k++) {
                const o = (this.rr[e] + k) % 3;
                if (this.splitTry(e, o, item)) {
                    this.rr[e] = (o + 1) % 3;
                    return this.splitDone(e);
                }
            }
            return this.splitWait(e);
        }
        let main = -1;
        if (mode === SPLIT_MODE.PRIORITY)
            main = this.p1[e];
        else if (mode === SPLIT_MODE.FILTER && item === this.p1[e] >> 2) {
            // món khớp CHỈ đi ngả chỉ định (chặn đầu hàng nếu ngả đó đầy)
            if (this.splitTry(e, this.p1[e] & 3, item))
                return this.splitDone(e);
            return this.wait(this.outCell(this.cellOf(e), (this.dir[e] + 3 + (this.p1[e] & 3)) & 3), e);
        }
        if (mode === SPLIT_MODE.PRIORITY && this.splitTry(e, main, item))
            return this.splitDone(e);
        // fallback: luân phiên trên hai ngả còn lại; con trỏ chỉ tiến khi fallback thành công
        const ex = mode === SPLIT_MODE.PRIORITY ? main : this.p1[e] & 3;
        for (let k = 0; k < 2; k++) {
            const j = (this.rr[e] + k) & 1;
            const o = j === 0 ? (ex === 0 ? 1 : 0) : ex === 2 ? 1 : 2;
            if (this.splitTry(e, o, item)) {
                this.rr[e] = (j + 1) & 1;
                return this.splitDone(e);
            }
        }
        this.splitWait(e);
    }
    /** thử đưa món sang ngả o (0 trái, 1 trước, 2 phải): băng / máy… hoặc giao dịch với tay gắp Ready đặt ở ngả đó */
    splitTry(e, o, item) {
        const c = this.cellOf(e);
        const d = (this.dir[e] + 3 + o) & 3;
        const t = this.outCell(c, d);
        if (t < 0)
            return false;
        const f = this.cell[this.at(t)];
        if (f >= 0 && this.kind[f] === KIND.INSERTER)
            return tryPushToInserter(this, f, c, item, this.heldBorn[e]);
        return this.offer(t, d, item, this.heldBorn[e], d * 2);
    }
    splitDone(e) {
        this.held[e] = 0;
        this.crafts[e]++;
        this.wakeCell(this.cellOf(e));
    }
    splitWait(e) {
        const c = this.cellOf(e);
        const base = this.dir[e];
        for (let o = 0; o < 3; o++)
            this.wait(this.outCell(c, (base + 3 + o) & 3), e);
    }
    runChest(e) {
        const q = this.chest.get(e);
        if (!q || !q.n)
            return;
        const c = this.cellOf(e);
        const d = this.dir[e];
        const t = this.ruleset === 1 ? this.nb(c, d) : this.outCell(c, d);
        if (t >= 0 && this.offer(t, d, q.item[q.head], this.trace ? q.born[q.head] : 0, this.ruleset === 1 ? d : d * 2)) {
            this.chestShift(q);
            this.crafts[e]++;
            this.wakeCell(c);
            if (q.n)
                this.stayEnt(e);
        }
        else
            this.wait(t, e);
    }
    chestShift(q) {
        q.head = q.head + 1 === q.item.length ? 0 : q.head + 1;
        q.n--;
    }
    /**
     * Đưa một món vào ô t, đi theo hướng d. `port` = cổng của kẻ đưa ở chỗ gộp (bộ luật 1: hướng; bộ luật 2: hướng · 2 + tay dài).
     * Băng: chỉ nhận ở đầu đoạn, không nhận từ phía trước. Máy / kho / bộ chia: không nhận từ mặt đầu ra. Tay gắp không nhận (trừ
     * giao dịch với bộ chia — tryPushToInserter). Trả true nếu ô nhận.
     */
    offer(t, d, item, bornT, port, ti = this.at(t)) {
        const e = this.cell[ti];
        if (e < 0)
            return false;
        const k = this.kind[e];
        switch (k) {
            case KIND.BELT:
            case KIND.TUNNEL:
            case KIND.BRIDGE: {
                if (d === opposite(this.dir[e]))
                    return false;
                const s = this.segOf[ti];
                if (s < 0 || this.segIdx[ti] !== 0)
                    return false;
                // miệng ra chỉ nhận từ lòng cặp; miệng vào nhận từ sau và nạp cạnh (giống ô băng — chơi thử C: B3)
                if (k !== KIND.BELT && this.p0[e] !== 0)
                    return false;
                const L = this.segLen[s];
                const n = this.rbCnt[s];
                const spd = this.segSpd[s];
                let g;
                let p;
                if (n > 0) {
                    if (this.segSum[s] + GAP > L + spd)
                        return false;
                    p = Math.max(L, this.segSum[s] + GAP);
                    g = p - this.segSum[s];
                }
                else {
                    p = L;
                    g = L;
                }
                // chỗ gộp: nhường cổng được ưu tiên hơn nếu nó đang có món chờ sát mép (luân phiên, không đói)
                const mask = this.headIn[ti];
                if (mask & (mask - 1)) {
                    const rr = this.headRr[ti];
                    const P = this.ruleset === 1 ? 4 : 8;
                    for (let kk = 0; kk < P; kk++) {
                        const pp = (rr + kk) % P;
                        if (pp === port)
                            break;
                        if ((mask >> pp) & 1 && this.portReady(t, pp))
                            return false;
                    }
                    this.headRr[ti] = (port + 1) % P;
                }
                const i = this.rbOff[s] + ((this.rbHead[s] + n) % this.rbCap[s]);
                this.gap[i] = g;
                this.itm[i] = item;
                this.mv[i] = 0;
                this.born[i] = this.trace ? bornT : 0;
                this.rbCnt[s] = n + 1;
                this.segSum[s] = p;
                this.wakeSeg(s);
                if (this.ruleset === 2 && this.segTiles[s] === 1)
                    this.notifyPick(t);
                return true;
            }
            case KIND.SPLIT: {
                if (d !== this.dir[e] || this.held[e])
                    return false;
                this.held[e] = item;
                this.heldBorn[e] = bornT;
                this.wakeEnt(e);
                return true;
            }
            case KIND.MACHINE: {
                if (d === opposite(this.dir[e]))
                    return false;
                const r = RECIPES[this.p0[e]];
                if (!r)
                    return false;
                if (r.out2 && d === opposite((this.dir[e] + 1) & 3))
                    return false;
                const a = r.inputs[0];
                const b = r.inputs[1];
                if (a && a[0] === item && this.bufA[e] < a[1] * IN_MULT) {
                    if (this.trace)
                        this.mbPush(e, 0, this.bufA[e], bornT);
                    this.bufA[e]++;
                    this.wakeEnt(e);
                    return true;
                }
                if (b && b[0] === item && this.bufB[e] < b[1] * IN_MULT) {
                    if (this.trace)
                        this.mbPush(e, 4, this.bufB[e], bornT);
                    this.bufB[e]++;
                    this.wakeEnt(e);
                    return true;
                }
                return false;
            }
            case KIND.CHEST: {
                if (d === opposite(this.dir[e]))
                    return false;
                const q = this.chest.get(e);
                if (q.n >= this.p0[e] || q.n >= q.item.length)
                    return false;
                const j = (q.head + q.n) % q.item.length;
                q.item[j] = item;
                if (this.trace)
                    q.born[j] = bornT;
                q.n++;
                this.wakeEnt(e);
                if (this.ruleset === 2)
                    this.notifyPick(t);
                return true;
            }
            case KIND.LAUNCH:
                return !!this.x5 && launchOffer(this, e, d, item, bornT);
            case KIND.SINK: {
                if (this.p0[e] && this.p0[e] !== item)
                    return false;
                if (this.ruleset === 2 && this.p2[e]) {
                    // bến theo vé: tối đa một món tại mỗi tick vé
                    if (!this.isEvent(this.p2[e] - 1, this.tick) || this.tkLast[e] === this.tick)
                        return false;
                    this.tkLast[e] = this.tick;
                }
                this.got[e * ITEM_COUNT + item]++;
                this.nDelivered++;
                if (this.ruleset === 2) {
                    if (this.firstAt[e] < 0)
                        this.firstAt[e] = this.tick;
                    if (this.trace && bornT >= this.latFrom && bornT < this.latTo) {
                        const h = this.lat.get(e);
                        if (h)
                            h[Math.min(LAT_MAX, this.tick - bornT)]++;
                    }
                }
                this.crafts[e]++;
                return true;
            }
        }
        return false;
    }
    /** cổng pp của ô đầu đoạn t có món đang chờ giao không (đọc trạng thái — như nhau ở chế độ ngủ / không ngủ) */
    portReady(t, pp) {
        if (this.ruleset === 1)
            return this.inputReady(t, pp);
        const d = pp >> 1;
        const src = this.nbk(t, opposite(d), (pp & 1) + 1);
        if (src < 0)
            return false;
        const f = this.cell[this.at(src)];
        if (f >= 0 && this.kind[f] === KIND.INSERTER)
            return insReady(this, f);
        return (pp & 1) === 0 && this.inputReady(t, d);
    }
    /** nguồn đi vào ô t theo hướng d (từ ô kề phía sau) có món đang chờ giao không */
    inputReady(t, d) {
        const n = this.nb(t, opposite(d));
        if (n < 0)
            return false;
        const ni = this.at(n);
        const e = this.cell[ni];
        if (e < 0)
            return false;
        switch (this.kind[e]) {
            case KIND.BELT:
            case KIND.TUNNEL:
            case KIND.BRIDGE: {
                const s = this.segOf[ni];
                return s >= 0 && this.rbCnt[s] > 0 && this.gap[this.rbOff[s] + this.rbHead[s]] === 0;
            }
            case KIND.MACHINE:
                if (this.ruleset === 2 && this.dir[e] !== d)
                    return this.outB[e] > 0;
                return this.outN[e] > 0;
            case KIND.SOURCE:
                return this.outN[e] > 0;
            case KIND.SPLIT:
                return this.held[e] > 0;
            case KIND.CHEST:
                return (this.chest.get(e)?.n ?? 0) > 0;
            case KIND.CATCH:
                return rs5Ready(this, e);
        }
        return false;
    }
    // ───────────── đoạn băng ─────────────
    runSeg(s) {
        const n = this.rbCnt[s];
        if (n === 0) {
            this.segBlocked[s] = 0;
            return;
        }
        this.segDone[s] = this.tick;
        const off = this.rbOff[s];
        const cap = this.rbCap[s];
        const head = this.rbHead[s];
        const gap = this.gap;
        const spd = this.segSpd[s];
        // 1) di chuyển: bắt đầu từ món đầu tiên chưa nén; món nào đi đủ tốc độ thì mọi món sau cũng vậy (dừng duyệt)
        let i = this.segPrefix[s];
        const walk = i;
        let prev = 0;
        let broke = false;
        for (; i < n; i++) {
            const j = off + ((head + i) % cap);
            let slack = i === 0 ? gap[j] : gap[j] - GAP + prev;
            if (slack < 0)
                slack = 0;
            const d = slack < spd ? slack : spd;
            gap[j] += (i === 0 ? 0 : prev) - d;
            this.mv[j] = d;
            prev = d;
            if (d === spd) {
                broke = true;
                i++;
                break;
            }
        }
        this.segWalk[s] = walk;
        this.segFull[s] = broke ? i : n;
        this.segSum[s] -= broke ? spd : prev;
        // 2) món đầu ra đã tới mép → giao cho ô phía trước
        const j0 = off + head;
        if (gap[j0] === 0) {
            const out = this.segOut[s];
            const od = this.dir[this.cell[this.segLS[s]]];
            if (out >= 0 && this.offer(out, od, this.itm[j0], this.born[j0], this.ruleset === 1 ? od : od * 2, this.segOS[s])) {
                this.rbHead[s] = (head + 1) % cap;
                this.rbCnt[s] = n - 1;
                if (n === 1)
                    this.segSum[s] = 0;
                this.segOutCnt[s]++;
                this.segPrefix[s] = 0;
                this.segBlocked[s] = 0;
                this.segWalk[s] = Math.max(0, this.segWalk[s] - 1);
                this.segFull[s] = Math.max(0, this.segFull[s] - 1);
            }
            else {
                this.segBlocked[s] = 1;
                // tiền tố nén: món đầu kẹt + các món sát nhau phía sau
                let k = Math.max(1, this.segPrefix[s]);
                while (k < n && gap[off + ((head + k) % cap)] === GAP)
                    k++;
                this.segPrefix[s] = k;
            }
        }
        else {
            this.segBlocked[s] = 0;
            this.segPrefix[s] = 0;
        }
        const cnt = this.rbCnt[s];
        // 3) đầu vào có chỗ → đánh thức kẻ chờ ở ô đầu đoạn
        const headCell = this.tileList[this.segStart[s]];
        if (this.waiters.has(this.segHS[s]) && (cnt === 0 || this.segSum[s] + GAP <= this.segLen[s] + spd))
            this.wakeCell(headCell);
        // 3b) ô đuôi có món → đánh thức tay gắp chờ lấy ở đó
        if (cnt > 0 && this.ruleset === 2) {
            const tail = this.tileList[this.segStart[s] + this.segTiles[s] - 1];
            if (tail >= 0 && this.pickWaiters.has(this.segLS[s]) && (this.segTiles[s] === 1 || gap[off + this.rbHead[s]] < SUB))
                this.notifyPick(tail);
        }
        // 4) ngủ khi rỗng, hoặc đầu bị chặn và mọi món đã nén
        if (cnt === 0)
            return;
        if (this.segBlocked[s] && this.segPrefix[s] >= cnt) {
            this.wait(this.segOut[s], -this.segKey[s] - 1);
            return;
        }
        const key = this.segKey[s];
        const ki = this.segKX[s];
        if (!this.sInNextK[ki]) {
            this.sInNextK[ki] = 1;
            this.sNext.push(key);
        }
    }
    // ───────────── món trên đoạn: thu / đặt lại (topo.ts, seed, ảnh chụp) ─────────────
    /**
     * Thu các món của đoạn s vào `out` theo bộ 4 số: ô neo, quãng tới mép ra của ô neo, loại, tick xuất phát.
     * Ô neo = ô thật gần nhất về phía đầu vào (món trong lòng hầm / cầu neo vào miệng vào, quãng âm).
     */
    collectSegItems(s, out) {
        const n = this.rbCnt[s];
        if (!n)
            return out;
        const tiles = this.segTiles[s];
        const st = this.segStart[s];
        let p = 0;
        for (let i = 0; i < n; i++) {
            const j = this.rbOff[s] + ((this.rbHead[s] + i) % this.rbCap[s]);
            p += this.gap[j];
            let ti = tiles - 1 - Math.min(tiles - 1, Math.floor(p / SUB));
            while (ti > 0 && this.tileList[st + ti] < 0)
                ti--;
            out.push(this.tileList[st + ti], p - (tiles - 1 - ti) * SUB, this.itm[j], this.born[j]);
        }
        return out;
    }
    /** xoá hàng đợi của đoạn s (không đổi cấu trúc) */
    resetSegItems(s) {
        this.rbHead[s] = 0;
        this.rbCnt[s] = 0;
        this.segSum[s] = 0;
        this.segPrefix[s] = 0;
    }
    /**
     * Đặt các món (bộ 4 số như collectSegItems) vào các đoạn hiện có: theo đoạn, sắp theo vị trí, giữ khoảng cách tối thiểu
     * (món thừa / ô không còn băng = mất). Đúng quy tắc dựng lại của giai đoạn 0.
     */
    placeItems(items) {
        const cnt = items.length >> 2;
        if (!cnt)
            return;
        const segs = new Int32Array(cnt);
        const ps = new Int32Array(cnt);
        const order = [];
        for (let q = 0; q < cnt; q++) {
            const c = items[q * 4];
            const s = c >= 0 && c < this.N ? this.segOf[this.at(c)] : -1;
            if (s < 0) {
                this.lost++;
                segs[q] = -1;
                continue;
            }
            segs[q] = s;
            ps[q] = (this.segTiles[s] - 1 - this.segIdx[this.at(c)]) * SUB + items[q * 4 + 1];
            order.push(q);
        }
        order.sort((a, b) => segs[a] - segs[b] || ps[a] - ps[b] || items[a * 4 + 2] - items[b * 4 + 2] || items[a * 4 + 3] - items[b * 4 + 3]);
        let i = 0;
        while (i < order.length) {
            const s = segs[order[i]];
            let last = -GAP;
            let sum = 0;
            let n = 0;
            const L = this.segLen[s];
            const spd = this.segSpd[s];
            for (; i < order.length && segs[order[i]] === s; i++) {
                const q = order[i];
                const p0 = ps[q];
                const p = n === 0 ? Math.max(0, p0) : Math.max(p0, last + GAP);
                if (p > L + spd || n >= this.rbCap[s]) {
                    this.lost++;
                    continue;
                }
                const j = this.rbOff[s] + n;
                this.gap[j] = p - sum;
                this.itm[j] = items[q * 4 + 2];
                this.born[j] = items[q * 4 + 3];
                this.mv[j] = 0;
                sum = p;
                last = p;
                n++;
            }
            this.rbHead[s] = 0;
            this.rbCnt[s] = n;
            this.segSum[s] = sum;
            this.segPrefix[s] = 0;
        }
    }
    // ───────────── đo, băm, ảnh chụp ─────────────
    /** số món đang trên băng (kể cả trong lòng hầm / trên cầu) */
    itemsOnBelts() {
        let n = 0;
        for (let s = 0; s < this.segN; s++)
            n += this.rbCnt[s];
        return n;
    }
    /** món đang nằm trong máy / bộ chia / kho / tay gắp / nguồn chờ ở cửa xuất? (không gồm nguồn — nguồn chưa "nhả") */
    itemsInside() {
        let n = 0;
        for (let e = 0; e < this.maxId; e++) {
            const k = this.kind[e];
            if (k === KIND.MACHINE)
                n += this.bufA[e] + this.bufB[e] + this.outN[e] + this.outB[e];
            else if (k === KIND.SPLIT || k === KIND.INSERTER)
                n += this.held[e] ? 1 : 0;
            else if (k === KIND.CHEST)
                n += this.chest.get(e)?.n ?? 0;
        }
        if (this.x4)
            n += this.x4.cargo();
        if (this.x5)
            n += this.x5.cargo();
        return n;
    }
    /** trạng thái hiển thị + tiến độ (0..1) */
    entState(e) {
        const k = this.kind[e];
        if (k === KIND.MACHINE) {
            const r = RECIPES[this.p0[e]];
            if (this.ruleset === 2 && r && this.finish[e] !== -1) {
                const total = r.ticks * POWER_Q;
                const rem = this.wRem[e] - (this.tick - this.wLast[e]) * this.wRate[e];
                return [this.wRate[e] > 0 ? ST.WORK : ST.BLOCKED, Math.max(0, Math.min(1, 1 - rem / total))];
            }
            if (this.finish[e] >= 0)
                return [ST.WORK, r ? 1 - (this.finish[e] - this.tick) / r.ticks : 0];
            if (r && (this.outN[e] + r.outN > outCapOf(r) || (r.out2 && this.outB[e] + (r.out2N ?? 1) > OUT_CAP)))
                return [ST.BLOCKED, 1];
            return [ST.IDLE, 0];
        }
        if (k === KIND.SOURCE) {
            if (this.ruleset === 2 && this.p2[e])
                return [ST.WORK, 0];
            if (this.outN[e] > 0)
                return [ST.BLOCKED, 1];
            const per = sourceGap(this.p1[e], Math.max(0, this.crafts[e] - 1));
            return [ST.WORK, this.finish[e] >= 0 ? Math.max(0, 1 - (this.finish[e] - this.tick) / per) : 0];
        }
        if (k === KIND.SPLIT)
            return [this.held[e] ? ST.BLOCKED : ST.IDLE, 0];
        if (k === KIND.CHEST) {
            const q = this.chest.get(e);
            return [q && q.n ? ST.WORK : ST.IDLE, q ? q.n / Math.max(1, this.p0[e]) : 0];
        }
        if (k === KIND.INSERTER) {
            const st = this.iSt[e];
            const sw = this.finish[e] >= 0 ? Math.max(0, Math.min(1, 1 - (this.finish[e] - this.tick) / 12)) : 0;
            if (st === INS_ST.HOLD)
                return [ST.BLOCKED, 1];
            if (st === INS_ST.OUT)
                return [ST.WORK, sw * 0.5];
            if (st === INS_ST.BACK)
                return [ST.WORK, 0.5 + sw * 0.5];
            return [ST.IDLE, 0];
        }
        return [ST.IDLE, 0];
    }
    chestCount(e) {
        return this.chest.get(e)?.n ?? 0;
    }
    /** món trong kho theo thứ tự FIFO */
    chestItems(e) {
        const q = this.chest.get(e);
        if (!q)
            return [];
        const out = [];
        for (let i = 0; i < q.n; i++)
            out.push(q.item[(q.head + i) % q.item.length]);
        return out;
    }
    /** mô tả cổng của thực thể e (ports.ts) — bóng ma / hiển thị đọc cùng luật lõi dùng */
    ports(e) {
        return entPorts(this, e);
    }
    /**
     * Khoá của mọi đoạn đang sống theo thứ tự tăng (= quét segAtKey theo khoá ở lưới đặc) — O(số đoạn), không phụ thuộc cỡ lưới.
     */
    liveKeys() {
        let n = 0;
        for (let s = 0; s < this.segN; s++)
            if (this.segAlive[s])
                n++;
        const out = new Int32Array(n);
        n = 0;
        for (let s = 0; s < this.segN; s++)
            if (this.segAlive[s])
                out[n++] = this.segKey[s];
        return out.sort();
    }
    /** con trỏ gộp khác 0 theo ô logic tăng: [ô, giá trị]… */
    rrCells() {
        const out = [];
        if (this.pg) {
            for (const c of this.pg.order()) {
                const v = this.headRr[this.pg.at(c)];
                if (v)
                    out.push(c, v);
            }
        }
        else
            for (let c = 0; c < this.N; c++)
                if (this.headRr[c])
                    out.push(c, this.headRr[c]);
        return out;
    }
    /**
     * băm FNV-1a 32 bit của toàn bộ trạng thái có ý nghĩa (không gồm cờ lập lịch / số liệu hiển thị / truy dấu).
     * `withTerrain = false` bỏ phần địa hình (bộ luật 2) — đối chiếu lưới theo trang với lưới đặc (lưới theo trang băm địa hình bằng sổ
     * sửa địa hình, phần còn lại là hàm của nguồn địa hình nằm ngoài lõi).
     */
    hash(withTerrain = true) {
        // bộ luật 1: như giai đoạn 0 (băm cấu trúc đã dựng, không ép dựng lại); bộ luật 2: luôn băm cấu trúc hiện hành
        if (this.ruleset === 2 && this.topoDirty)
            rebuildTopo(this);
        let h = 0x811c9dc5;
        const mix = (v) => {
            v |= 0;
            for (let k = 0; k < 4; k++) {
                h ^= (v >>> (k * 8)) & 0xff;
                h = Math.imul(h, 0x01000193);
            }
        };
        const rs2 = this.ruleset === 2;
        if (rs2)
            mix(0x52533200);
        mix(this.tick);
        mix(this.lost);
        for (let e = 0; e < this.maxId; e++) {
            const k = this.kind[e];
            mix(k);
            if (!k)
                continue;
            mix(this.dir[e]);
            mix(this.ex[e]);
            mix(this.ey[e]);
            mix(this.p0[e]);
            mix(this.p1[e]);
            mix(this.bufA[e]);
            mix(this.bufB[e]);
            mix(this.outN[e]);
            mix(this.finish[e]);
            mix(this.rr[e]);
            mix(this.held[e]);
            mix(this.crafts[e]);
            for (let i = 0; i < (rs2 ? (this.rs3 ? ITEM_COUNT : ITEM_COUNT_V2) : ITEM_COUNT_V1); i++)
                mix(this.got[e * ITEM_COUNT + i]);
            const q = this.chest.get(e);
            if (q) {
                mix(q.n);
                for (let i = 0; i < q.n; i++)
                    mix(q.item[(q.head + i) % q.item.length]);
            }
            if (rs2) {
                mix(this.p2[e]);
                mix(this.locked[e]);
                mix(this.outB[e]);
                mix(this.iSt[e]);
                mix(this.wRem[e]);
                mix(this.wLast[e]);
                mix(this.wRate[e]);
                mix(this.cnt2[e]);
                mix(this.tkPrev[e]);
                mix(this.tkLast[e]);
            }
        }
        const rr = this.rrCells();
        for (let i = 0; i < rr.length; i++)
            mix(rr[i]);
        // đoạn theo khoá chính tắc (= thứ tự id của giai đoạn 0)
        const keys = this.liveKeys();
        for (let q = 0; q < keys.length; q++) {
            const s = this.segAtKey[this.kx(keys[q])];
            const n = this.rbCnt[s];
            mix(n);
            for (let i = 0; i < n; i++) {
                const j = this.rbOff[s] + ((this.rbHead[s] + i) % this.rbCap[s]);
                mix(this.gap[j]);
                mix(this.itm[j]);
            }
        }
        if (rs2) {
            mix(this.gridPower ? 1 : 0);
            if (!withTerrain) {
                // bỏ địa hình
            }
            else if (this.pg) {
                for (const [c, v] of [...this.terr].sort((a, b) => a[0] - b[0])) {
                    const t = ((v >>> 8) & 255) | (((v >>> 16) & 255) << 8) | (((v >>> 24) & 255) << 16) | ((v & 255) << 24);
                    if (t) {
                        mix(c);
                        mix(t);
                    }
                }
            }
            else
                for (let c = 0; c < this.N; c++) {
                    const t = this.height[c] | (this.tflags[c] << 8) | (this.ramp[c] << 16) | (this.land[c] << 24);
                    if (t) {
                        mix(c);
                        mix(t);
                    }
                }
            mix(this.energyAcc % 4294967296);
            mix(Math.floor(this.energyAcc / 4294967296));
            mix(this.script.length - this.scriptAt);
        }
        if (this.x3)
            rs3Hash(this, mix);
        if (this.x4)
            rs4Hash(this, mix);
        if (this.x5)
            rs5Hash(this, mix);
        if (this.ext)
            mix(this.ext.hash());
        return h >>> 0;
    }
    /** món trên băng dạng ảnh chụp (v1: bộ 3; v2: bộ 4) */
    collectItems(v2) {
        if (this.topoDirty)
            rebuildTopo(this);
        const out = [];
        const tmp = [];
        const keys = this.liveKeys();
        for (let q = 0; q < keys.length; q++) {
            const s = this.segAtKey[this.kx(keys[q])];
            tmp.length = 0;
            this.collectSegItems(s, tmp);
            for (let i = 0; i < tmp.length; i += 4) {
                out.push(tmp[i], tmp[i + 1], tmp[i + 2]);
                if (v2)
                    out.push(tmp[i + 3]);
            }
        }
        return out;
    }
    snapshot() {
        if (this.topoDirty)
            rebuildTopo(this);
        const got = [];
        const gotN = this.ruleset === 1 ? ITEM_COUNT_V1 : this.rs3 ? ITEM_COUNT : ITEM_COUNT_V2;
        for (let e = 0; e < this.maxId; e++)
            if (this.kind[e] === KIND.SINK)
                got.push([e, Array.from(this.got.subarray(e * ITEM_COUNT, e * ITEM_COUNT + gotN))]);
        const rrc = this.rrCells();
        const rr = [];
        for (let i = 0; i < rrc.length; i += 2)
            rr.push([rrc[i], rrc[i + 1]]);
        // lưới theo trang: địa hình = nguồn của bên gọi + sổ sửa (không chép mảng W × H)
        const paged = this.pg ? { paged: { bits: this.pg.bits, terr: [...this.terr].sort((a, b) => a[0] - b[0]).flat() } } : {};
        const terrain = (a) => (this.pg ? [] : Array.from(a));
        if (this.ruleset === 1) {
            const ents = [];
            for (let e = 0; e < this.maxId; e++) {
                if (!this.kind[e])
                    continue;
                ents.push(e, this.kind[e], this.dir[e], this.ex[e], this.ey[e], this.p0[e], this.p1[e], this.locked[e], this.bufA[e], this.bufB[e], this.outN[e], this.finish[e], this.rr[e], this.held[e], this.crafts[e]);
            }
            return {
                v: 1,
                W: this.W,
                H: this.H,
                tick: this.tick,
                land: terrain(this.land),
                ...paged,
                maxId: this.maxId,
                free: [...this.free],
                ents,
                chests: [...this.chest.keys()].sort((a, b) => a - b).map((e) => [e, this.chestItems(e)]),
                got,
                items: this.collectItems(false),
                lost: this.lost,
                limits: { ...this.limits },
                rr,
            };
        }
        const ents = [];
        const reasons = [];
        const mborn = [];
        const lat = [];
        for (let e = 0; e < this.maxId; e++) {
            if (!this.kind[e])
                continue;
            ents.push(e, this.kind[e], this.dir[e], this.ex[e], this.ey[e], this.p0[e], this.p1[e], this.p2[e], this.locked[e], this.bufA[e], this.bufB[e], this.outN[e], this.outB[e], this.finish[e], this.rr[e], this.held[e], this.crafts[e], this.iSt[e], this.wRem[e], this.wLast[e], this.wRate[e], this.cnt2[e], this.tkPrev[e], this.tkLast[e], this.heldBorn[e], this.firstAt[e]);
            if (this.kind[e] === KIND.MACHINE || this.kind[e] === KIND.INSERTER) {
                reasons.push(e, this.reason[e], this.since[e]);
                for (let r = 0; r < N_REASON; r++)
                    reasons.push(this.racc[e * N_REASON + r]);
            }
            if (this.trace && this.kind[e] === KIND.MACHINE)
                mborn.push(e, ...Array.from(this.mBorn.subarray(e * MB, e * MB + MB)));
            const h = this.lat.get(e);
            if (h) {
                const pairs = [];
                for (let i = 0; i < h.length; i++)
                    if (h[i])
                        pairs.push(i, h[i]);
                lat.push(e, pairs.length >> 1, ...pairs);
            }
        }
        const chests = [];
        for (const e of [...this.chest.keys()].sort((a, b) => a - b)) {
            const q = this.chest.get(e);
            const it = [];
            const bo = [];
            for (let i = 0; i < q.n; i++) {
                const j = (q.head + i) % q.item.length;
                it.push(q.item[j]);
                bo.push(this.trace ? q.born[j] : 0);
            }
            chests.push([e, it, bo]);
        }
        return {
            v: 2,
            ruleset: 2,
            W: this.W,
            H: this.H,
            tick: this.tick,
            land: terrain(this.land),
            height: terrain(this.height),
            tflags: terrain(this.tflags),
            ramp: terrain(this.ramp),
            ...paged,
            gridPower: this.gridPower,
            trace: this.trace,
            maxId: this.maxId,
            free: [...this.free],
            ents,
            chests,
            got,
            items: this.collectItems(true),
            lost: this.lost,
            limits: { ...this.limits },
            rr,
            scheds: this.scheds.map((s) => ({ period: s.period, phases: [...s.phases] })),
            script: this.script.slice(this.scriptAt).map((x) => ({ tick: x.tick, cmd: x.cmd })),
            energy: [this.energyAcc, this.energyLast, this.energyDs],
            latFrom: this.latFrom,
            latTo: this.latTo,
            flow: [this.nCreated, this.nConsumed, this.nProduced, this.nDelivered],
            reasons,
            mborn,
            lat,
            ...(this.ext ? { sci: this.ext.snap() } : {}),
            ...(this.x3 ? { rs3: rs3Snap(this) } : {}),
            ...(this.x4 ? { rs4: rs4Snap(this) } : {}),
            ...(this.x5 ? { rs5: rs5Snap(this) } : {}),
        };
    }
    static fromSnapshot(s, opts = {}) {
        const v2 = s.v === 2;
        const paged = s.paged ? { ...(opts.paged ?? {}), bits: s.paged.bits } : opts.paged;
        const sim = new FactorySim(s.W, s.H, { ...opts, paged, ruleset: v2 ? (s.ruleset ?? 2) : 1, gridPower: !!s.gridPower, trace: opts.trace ?? !!s.trace, rs3: v2 && !!s.rs3, rs4: v2 && !!s.rs4, rs5: v2 && s.rs5 ? s.rs5.opts : false });
        if (sim.pg) {
            // lưới theo trang: sổ sửa địa hình; ảnh chụp lưới đặc (có mảng địa hình) → ghi các ô khác nguồn thành lệnh sửa
            const t = s.paged?.terr ?? [];
            for (let i = 0; i + 1 < t.length; i += 2)
                sim.terr.set(t[i], t[i + 1] >>> 0);
            if (!s.paged && s.land.length === s.W * s.H) {
                const src = sim.terrBlock(0, 0, s.W, s.H);
                for (let c = 0; c < s.W * s.H; c++) {
                    const land = s.land[c];
                    const height = v2 && s.height ? s.height[c] : src.height[c];
                    const tflags = v2 && s.tflags ? s.tflags[c] : src.tflags[c];
                    const ramp = v2 && s.ramp ? s.ramp[c] : src.ramp[c];
                    if (land !== src.land[c] || height !== src.height[c] || tflags !== src.tflags[c] || ramp !== src.ramp[c])
                        sim.terr.set(c, (land | (height << 8) | (tflags << 16) | (ramp << 24)) >>> 0);
                }
            }
            if (sim.pagedOpts?.all) {
                // trang cấp sẵn (đối chứng): điền lại địa hình theo sổ sửa vừa nạp
                for (const [c, v] of sim.terr)
                    sim.setCellTerrain(c, { land: v & 255, height: (v >>> 8) & 255, tflags: (v >>> 16) & 255, ramp: (v >>> 24) & 255 });
            }
        }
        else
            sim.land.set(s.land);
        if (v2) {
            if (!sim.pg) {
                if (s.height)
                    sim.height.set(s.height);
                if (s.tflags)
                    sim.tflags.set(s.tflags);
                if (s.ramp)
                    sim.ramp.set(s.ramp);
                sim.computeEdges();
            }
            sim.setSchedules(s.scheds ?? []);
            sim.script = (s.script ?? []).map((x) => ({ tick: x.tick, cmd: x.cmd }));
        }
        sim.tick = s.tick;
        sim.limits = { ...s.limits };
        const F = v2 ? ENT_FIELDS_V2 : ENT_FIELDS;
        for (let i = 0; i < s.ents.length; i += F) {
            const a = s.ents.slice(i, i + F);
            const e = a[0];
            sim.maxId = Math.max(sim.maxId, e + 1);
            if (!v2) {
                const [, kind, dir, x, y, p0, p1, locked, bufA, bufB, outN, finish, rr, held, crafts] = a;
                sim.create(y * s.W + x, kind, dir, p0, p1, !!locked, e);
                sim.bufA[e] = bufA;
                sim.bufB[e] = bufB;
                sim.outN[e] = outN;
                sim.finish[e] = finish;
                sim.rr[e] = rr;
                sim.held[e] = held;
                sim.crafts[e] = crafts;
                continue;
            }
            const [, kind, dir, x, y, p0, p1, p2, locked, bufA, bufB, outN, outB, finish, rr, held, crafts, iSt, wRem, wLast, wRate, cnt2, tkPrev, tkLast, heldBorn, firstAt] = a;
            sim.create(y * s.W + x, kind, dir, p0, p1, !!locked, e, p2);
            sim.bufA[e] = bufA;
            sim.bufB[e] = bufB;
            sim.outN[e] = outN;
            sim.outB[e] = outB;
            sim.finish[e] = finish;
            sim.rr[e] = rr;
            sim.held[e] = held;
            sim.crafts[e] = crafts;
            sim.iSt[e] = iSt;
            sim.wRem[e] = wRem;
            sim.wLast[e] = wLast;
            sim.wRate[e] = wRate;
            sim.cnt2[e] = cnt2;
            sim.tkPrev[e] = tkPrev;
            sim.tkLast[e] = tkLast;
            sim.heldBorn[e] = heldBorn;
            sim.firstAt[e] = firstAt;
            if (isPairKind(kind) && p0 === 0)
                sim.markPairSpan(e, true);
        }
        sim.maxId = s.maxId;
        sim.free = [...s.free];
        sim.timers = new TimerHeap();
        for (let e = 0; e < sim.maxId; e++)
            if (sim.kind[e] && sim.finish[e] >= 0)
                sim.timers.push(sim.finish[e] * TKEY + e);
        for (const [e, q, b] of s.chests) {
            const c = sim.chest.get(e);
            if (!c)
                continue;
            for (let i = 0; i < q.length && i < c.item.length; i++) {
                c.item[i] = q[i];
                if (sim.trace && b)
                    c.born[i] = b[i] ?? 0;
            }
            c.head = 0;
            c.n = Math.min(q.length, c.item.length);
        }
        for (const [e, g] of s.got)
            sim.got.set(g, e * ITEM_COUNT);
        if (sim.x3 && s.rs3)
            rs3Load(sim, s.rs3);
        if (sim.x4 && s.rs4)
            rs4Load(sim, s.rs4);
        if (sim.x5 && s.rs5)
            rs5Load(sim, s.rs5);
        sim.eHeap = new MinHeap();
        sim.eInCur.fill(0);
        for (const [c, v] of s.rr ?? []) {
            if (sim.pg)
                sim.ensureAround(c % s.W, (c / s.W) | 0, 0);
            sim.headRr[sim.at(c)] = v;
        }
        if (v2) {
            const r = s.reasons ?? [];
            for (let i = 0; i < r.length; i += 3 + N_REASON) {
                const e = r[i];
                sim.reason[e] = r[i + 1];
                sim.since[e] = r[i + 2];
                for (let k = 0; k < N_REASON; k++)
                    sim.racc[e * N_REASON + k] = r[i + 3 + k];
            }
            const m = s.mborn ?? [];
            if (sim.trace)
                for (let i = 0; i < m.length; i += 1 + MB)
                    for (let k = 0; k < MB; k++)
                        sim.mBorn[m[i] * MB + k] = m[i + 1 + k];
            const l = s.lat ?? [];
            for (let i = 0; i < l.length;) {
                const e = l[i];
                const np = l[i + 1];
                const h = sim.lat.get(e);
                for (let k = 0; k < np; k++)
                    if (h)
                        h[l[i + 2 + 2 * k]] = l[i + 3 + 2 * k];
                i += 2 + 2 * np;
            }
            if (s.energy)
                [sim.energyAcc, sim.energyLast, sim.energyDs] = s.energy;
            sim.latFrom = s.latFrom ?? 0;
            sim.latTo = s.latTo ?? 2147483647;
            if (s.flow)
                [sim.nCreated, sim.nConsumed, sim.nProduced, sim.nDelivered] = s.flow;
        }
        // dựng toàn bộ cấu trúc + đặt lại món
        sim.topoDirty = sim.topoFull = true;
        sim.pendingItems = v2 ? s.items : toItems4(s.items);
        rebuildTopo(sim);
        if (v2) {
            // điện: tính lại thành phần (tỷ lệ máy đã lưu → không tạo epoch mới); giữ năng lượng tích luỹ đã lưu
            const acc = sim.energyAcc;
            const last = sim.energyLast;
            updatePower(sim, true);
            sim.energyAcc = acc;
            sim.energyLast = last;
        }
        else
            sim.powDirty = false;
        sim.lost = s.lost;
        return sim;
    }
    /** tạo bản sao bằng ảnh chụp */
    clone(opts = {}) {
        return FactorySim.fromSnapshot(this.snapshot(), { noSleep: opts.noSleep, checkTopo: opts.checkTopo, trace: opts.trace, paged: this.pagedLike() });
    }
    /** tuỳ chọn lưới theo trang để dựng bản sao cùng nguồn địa hình (null → lưới đặc) */
    pagedLike() {
        return this.pagedOpts ? { ...this.pagedOpts, terrain: this.terrSrc } : undefined;
    }
    /** mô tả cấu trúc chính tắc (so dựng lại tăng dần với dựng toàn bộ) */
    canonTopo() {
        return canonTopo(this);
    }
    /** số lần đã đối chiếu dựng tăng dần với dựng toàn bộ (cờ checkTopo) */
    topoChecks = 0;
    /** debug: dựng TOÀN BỘ trên bản sao (qua ảnh chụp) và so mô tả chính tắc với cấu trúc tăng dần hiện tại */
    verifyTopo() {
        const ref = FactorySim.fromSnapshot(this.snapshot(), { paged: this.pagedLike() });
        const a = canonTopo(this);
        const b = canonTopo(ref);
        this.topoChecks++;
        if (a !== b) {
            const la = a.split("\n");
            const lb = b.split("\n");
            let i = 0;
            while (i < la.length && la[i] === lb[i])
                i++;
            throw new Error(`dựng tăng dần ≠ toàn bộ ở tick ${this.tick}: dòng ${i}\n  tăng dần: ${la[i]?.slice(0, 300)}\n  toàn bộ:  ${lb[i]?.slice(0, 300)}`);
        }
    }
    /** năng lượng đã cấp (J) tới tick hiện tại: Σ D·s / (Q · TPS) */
    energyJ() {
        return (this.energyAcc + this.energyDs * (this.tick - this.energyLast)) / (POWER_Q * 20);
    }
    /** công đã làm của máy (đơn vị công, tính cả mẻ dở) — "% công chuẩn" = Δ / (Δtick · Q) */
    workDone(e) {
        const r = RECIPES[this.p0[e]];
        if (!r)
            return 0;
        const total = r.ticks * POWER_Q;
        let w = this.crafts[e] * total;
        if (this.ruleset === 2 && this.finish[e] !== -1)
            w += total - Math.max(0, this.wRem[e] - (this.tick - this.wLast[e]) * this.wRate[e]);
        else if (this.ruleset === 1 && this.finish[e] >= 0)
            w += (r.ticks - (this.finish[e] - this.tick)) * POWER_Q;
        return w;
    }
    // ───────────── xuất cho hiển thị ─────────────
    /**
     * Ghi vị trí mọi món trên băng: [x, y, xTrước, yTrước, loại] theo ô (tâm ô (i, j) = (i + 0,5; j + 0,5)).
     * xTrước = vị trí ở tick trước (nội suy hình ảnh). Món trong lòng HẦM không ghi (camera ẩn), trên cầu vẫn ghi.
     * Trả số món đã ghi (dừng khi đầy bộ đệm).
     */
    /**
     * Ghi món trên băng (x, y, xTrước, yTrước, loại). `view` (ô, [x0, x1) × [y0, y1)) = chỉ món trong khung nhìn (AOI — giảm việc xuất
     * và dung lượng chuyển sang luồng chính); `segBox` (4 số / đoạn: x0, y0, x1, y1 của các ô) bỏ qua nguyên đoạn nằm ngoài khung.
     */
    writeItems(out, view, segBox) {
        const max = Math.floor(out.length / 5);
        let k = 0;
        const W = this.W;
        for (let s = 0; s < this.segN && k < max; s++) {
            const n = this.rbCnt[s];
            if (!n || !this.segAlive[s])
                continue;
            if (view && segBox && s * 4 + 3 < segBox.length) {
                const b = s * 4;
                if (segBox[b + 2] + 1 < view.x0 || segBox[b] > view.x1 || segBox[b + 3] + 1 < view.y0 || segBox[b + 1] > view.y1)
                    continue;
            }
            const tiles = this.segTiles[s];
            const st = this.segStart[s];
            const moving = this.segDone[s] === this.tick;
            const walk = this.segWalk[s];
            const full = this.segFull[s];
            const spd = this.segSpd[s];
            let p = 0;
            for (let i = 0; i < n && k < max; i++) {
                const j = this.rbOff[s] + ((this.rbHead[s] + i) % this.rbCap[s]);
                p += this.gap[j];
                const m = !moving || i < walk ? 0 : i >= full ? spd : this.mv[j];
                const o = k * 5;
                if (!this.posAt(st, tiles, p, W, out, o))
                    continue;
                if (m)
                    this.posAt(st, tiles, p + m, W, out, o + 2);
                else {
                    out[o + 2] = out[o];
                    out[o + 3] = out[o + 1];
                }
                out[o + 4] = this.itm[j];
                if (view && (out[o] < view.x0 || out[o] >= view.x1 || out[o + 1] < view.y0 || out[o + 1] >= view.y1))
                    continue;
                k++;
            }
        }
        return k;
    }
    /** vị trí (ô) của điểm cách mép ra p trên đoạn — ô thẳng: đường thẳng; ô cua: cung phần tư quanh góc trong. false = trong lòng hầm */
    posAt(st, tiles, p, W, out, o) {
        let fromTail = Math.floor(p / SUB);
        if (fromTail > tiles - 1)
            fromTail = tiles - 1;
        let c = this.tileList[st + tiles - 1 - fromTail];
        let t = 1 - (p - fromTail * SUB) / SUB; // 0 = mép vào, 1 = mép ra
        if (c < 0) {
            // ô ẩn của cặp: hầm → không vẽ; cầu → thẳng theo hướng cặp
            c = -c - 1;
            let a = tiles - 1 - fromTail;
            while (a > 0 && this.tileList[st + a] < 0)
                a--;
            const ent = this.cell[this.at(this.tileList[st + a])];
            if (ent < 0 || this.kind[ent] === KIND.TUNNEL)
                return false;
            const d = this.dir[ent];
            out[o] = (c % W) + 0.5 - DX[d] * 0.5 + DX[d] * t;
            out[o + 1] = ((c / W) | 0) + 0.5 - DY[d] * 0.5 + DY[d] * t;
            return true;
        }
        const cx = (c % W) + 0.5;
        const cy = ((c / W) | 0) + 0.5;
        const ci = this.at(c);
        const d = this.dir[this.cell[ci]];
        const en = this.entry[ci];
        if (en === d || t < 0) {
            // thẳng: từ trung điểm mép vào tới mép ra; t < 0 (món vừa chồm sang từ ô trước) → ngoại suy lùi theo hướng vào
            out[o] = cx - DX[en] * 0.5 + DX[en] * t;
            out[o + 1] = cy - DY[en] * 0.5 + DY[en] * t;
            return true;
        }
        if (t > 1)
            t = 1;
        // cua: tâm cung = góc trong Q = tâm − e/2 + d/2, bán kính 0,5
        const qx = cx - DX[en] * 0.5 + DX[d] * 0.5;
        const qy = cy - DY[en] * 0.5 + DY[d] * 0.5;
        const th = (t * Math.PI) / 2;
        const co = Math.cos(th);
        const si = Math.sin(th);
        out[o] = qx - DX[d] * 0.5 * co + DX[en] * 0.5 * si;
        out[o + 1] = qy - DY[d] * 0.5 * co + DY[en] * 0.5 * si;
        return true;
    }
}
/** món ảnh chụp v1 (bộ 3) → bộ 4 (tick xuất phát 0) */
function toItems4(a) {
    const out = [];
    for (let i = 0; i < a.length; i += 3)
        out.push(a[i], a[i + 1], a[i + 2], 0);
    return out;
}

// ─────────── lib/world/factory/grading.ts ───────────
/**
 * Chấm nhiều trục (RESEARCH_PHASE1_CODEX.md §1.6) — thuần, chạy trên chính lõi (Worker, test, máy chủ chấm lại).
 *  • Vật tư C (bảng costOf, công trình khoá không tính), mặt bằng F (ô bề mặt người chơi chiếm; cặp = 2 ô) + chẩn đoán: số ô ngầm /
 *    nhịp cầu, diện tích hình bao.
 *  • Thông lượng: đúng bến, đúng món, từng cửa sổ: n · 1200 / N; xét chỉ tiêu bằng cửa sổ THẤP NHẤT (không cộng bù giữa các bến).
 *  • Thời gian: T_first = từ tick nguồn đầu tiên phát tới lần giao hợp lệ đầu tiên; P50 / P95 đầu–cuối của nhóm món XUẤT PHÁT trong
 *    các cửa sổ đo (tick xuất phát truyền qua tay, kho, chia; mẻ ghép lấy tick sớm nhất của nguyên liệu) — cần `trace`.
 *  • Điện: công suất lắp, W cấp bình quân, J / món hợp lệ, tỷ lệ cấp thấp nhất của máy.
 *  • Thời gian rảnh: mỗi máy — chờ nguyên liệu / đầu ra đầy / mất điện / đang chạy (số tick trong phạm vi đo) + % công chuẩn;
 *    tay gắp — chờ món / giữ hàng / đang quay.
 *  • Giao thức: `coldRun` dựng LẠNH bản đồ khoá + bố cục chỉ gồm công trình (theo thứ tự ô, kèm cấu hình) rồi khởi động và đo các cửa
 *    sổ liên tiếp (mặc định 2 × 1200 tick) — không mang tồn thử, hàng trên tay, mẻ dở của lượt trước.
 */


/** vật tư C, mặt bằng F và chẩn đoán của bố cục hiện tại (chỉ công trình người chơi — không khoá) */
export function costFootprint(sim) {
    let cost = 0;
    let footprint = 0;
    let underground = 0;
    let bridgeSpan = 0;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (let e = 0; e < sim.maxId; e++) {
        const k = sim.kind[e];
        if (!k || sim.locked[e])
            continue;
        cost += costOf(k, sim.p0[e]);
        footprint++;
        if (isPairKind(k) && sim.p0[e] === 0) {
            if (k === KIND.TUNNEL)
                underground += sim.p2[e] - 1;
            else
                bridgeSpan += sim.p2[e] - 1;
        }
        x0 = Math.min(x0, sim.ex[e]);
        y0 = Math.min(y0, sim.ey[e]);
        x1 = Math.max(x1, sim.ex[e]);
        y1 = Math.max(y1, sim.ey[e]);
    }
    return { cost, footprint, underground, bridgeSpan, bboxArea: footprint ? (x1 - x0 + 1) * (y1 - y0 + 1) : 0 };
}
/** bố cục chỉ gồm công trình người chơi, theo thứ tự ô, kèm cấu hình (cặp = một lệnh "pair" ở miệng vào) */
export function layoutCommands(sim) {
    const out = [];
    // theo thứ tự ô = thực thể sắp theo ô (mỗi ô một thực thể) — O(thực thể), không quét lưới (lưới theo trang 4 096²)
    const ents = [];
    for (let e = 0; e < sim.maxId; e++)
        if (sim.kind[e])
            ents.push(e);
    ents.sort((a, b) => sim.cellOf(a) - sim.cellOf(b));
    for (const e of ents) {
        if (sim.locked[e])
            continue;
        const k = sim.kind[e];
        const x = sim.ex[e];
        const y = sim.ey[e];
        const dir = sim.dir[e];
        if (isPairKind(k)) {
            if (sim.p0[e] === 0)
                out.push({ k: "pair", x, y, kind: k, dir, len: sim.p2[e] });
            continue;
        }
        out.push({ k: "place", x, y, kind: k, dir, p0: sim.p0[e], p1: sim.p1[e], p2: sim.p2[e] });
    }
    return out;
}
function pct(h, q) {
    let n = 0;
    for (const a of h)
        for (let i = 0; i < a.length; i++)
            n += a[i];
    if (!n)
        return null;
    const want = Math.ceil(q * n);
    let acc = 0;
    for (let i = 0; i <= LAT_MAX; i++) {
        for (const a of h)
            acc += a[i];
        if (acc >= want)
            return i;
    }
    return LAT_MAX;
}
/** vé trống đã chốt của bến theo vé (+ vé hiện tại đã qua mà chưa dùng) */
function ticketEmpty(sim, e) {
    return sim.cnt2[e] + (sim.p2[e] && sim.tkPrev[e] >= 0 && sim.tkLast[e] !== sim.tkPrev[e] ? 1 : 0);
}
/** đo trên mô phỏng `sim` (thường là bản dựng lạnh): khởi động, các cửa sổ liên tiếp, theo dõi thêm cho nhóm độ trễ */
export function grade(sim, o) {
    const windows = o.windows ?? 2;
    const win = o.win ?? 20 * 60;
    sim.run(o.warm);
    const start = sim.tick;
    sim.latFrom = start;
    sim.latTo = start + windows * win;
    const sinks = [];
    for (let e = 0; e < sim.maxId; e++) {
        if (sim.kind[e] !== KIND.SINK)
            continue;
        if (o.targets && !o.targets.some((t) => t.label === sim.p1[e]))
            continue;
        sinks.push(e);
    }
    const itemOf = (e) => o.targets?.find((t) => t.label === sim.p1[e])?.item ?? sim.p0[e];
    const delivered = (e) => {
        const it = itemOf(e);
        if (it)
            return sim.got[e * ITEM_COUNT + it];
        let n = 0;
        for (let i = 1; i < ITEM_COUNT; i++)
            n += sim.got[e * ITEM_COUNT + i];
        return n;
    };
    const machines = [];
    const ins = [];
    for (let e = 0; e < sim.maxId; e++) {
        if (sim.kind[e] === KIND.MACHINE)
            machines.push(e);
        if (sim.kind[e] === KIND.INSERTER)
            ins.push(e);
    }
    const r0 = (e) => Array.from({ length: N_REASON }, (_, r) => sim.reasonTicks(e, r));
    const mBase = machines.map((e) => ({ r: r0(e), w: sim.workDone(e), n: sim.crafts[e] }));
    const iBase = ins.map((e) => ({ r: r0(e), m: sim.crafts[e] }));
    const j0 = sim.energyJ();
    const inv0 = sim.itemsOnBelts() + sim.itemsInside();
    const fl0 = sim.x3 ? { s: fluidStored(sim), v: sim.x3.fVent, t: sim.x3.toggles } : null;
    const lost0 = sim.lost;
    let missed0 = 0;
    for (let e = 0; e < sim.maxId; e++)
        if (sim.kind[e] === KIND.SOURCE)
            missed0 += sim.cnt2[e];
    const perWin = sinks.map(() => []);
    let prev = sinks.map(delivered);
    const count0 = prev.slice();
    const empty0 = sinks.map((e) => ticketEmpty(sim, e));
    const insWin = ins.map(() => []);
    let insPrev = ins.map((e) => sim.crafts[e]);
    let peak = -1;
    let stockSum = 0;
    const srcs = [];
    for (let e = 0; e < sim.maxId; e++)
        if (sim.kind[e] === KIND.SOURCE)
            srcs.push(e);
    // phát / nhận lũy kế (tuyệt đối từ tick 0) mỗi tick trong các cửa sổ → chỗ chờ đỉnh
    const cumA = o.sampleStock ? new Int32Array(windows * win) : null;
    const cumD = o.sampleStock ? new Int32Array(windows * win) : null;
    const pr = o.probe ? { min: Infinity, max: -Infinity, sum: 0, n: 0 } : null;
    for (let w = 0; w < windows; w++) {
        if (cumA && cumD)
            for (let t = 0; t < win; t++) {
                sim.step();
                const v = sim.itemsOnBelts() + sim.itemsInside();
                stockSum += v;
                if (v > peak)
                    peak = v;
                let a = 0;
                for (const e of srcs)
                    a += sim.crafts[e];
                let d = 0;
                for (const e of sinks)
                    d += delivered(e);
                cumA[w * win + t] = a;
                cumD[w * win + t] = d;
            }
        else if (o.probe) {
            for (let t = 0; t < win; t++) {
                sim.step();
                const v = o.probe(sim);
                pr.min = Math.min(pr.min, v);
                pr.max = Math.max(pr.max, v);
                pr.sum += v;
                pr.n++;
            }
        }
        else
            sim.run(win);
        const now = sinks.map(delivered);
        for (let i = 0; i < sinks.length; i++)
            perWin[i].push(((now[i] - prev[i]) * TPS * 60) / win);
        prev = now;
        const ip = ins.map((e) => sim.crafts[e]);
        for (let i = 0; i < ins.length; i++)
            insWin[i].push(ip[i] - insPrev[i]);
        insPrev = ip;
    }
    const end = sim.tick;
    const ticks = end - start;
    const idle = machines.map((e, i) => {
        const r = r0(e);
        const d = (k) => r[k] - mBase[i].r[k];
        return { e, recipe: sim.p0[e], starved: d(REASON.STARVED) + d(REASON.NONE), outFull: d(REASON.OUTFULL), noPower: d(REASON.NOPOWER), working: d(REASON.WORK), workPct: (sim.workDone(e) - mBase[i].w) / (ticks * POWER_Q), crafts: sim.crafts[e] - mBase[i].n };
    });
    const insIdle = ins.map((e, i) => {
        const r = r0(e);
        const d = (k) => r[k] - iBase[i].r[k];
        return { e, wait: d(REASON.STARVED) + d(REASON.NONE), hold: d(REASON.OUTFULL), swing: d(REASON.WORK), moves: sim.crafts[e] - iBase[i].m, perWindow: insWin[i] };
    });
    const energyJ = sim.energyJ() - j0;
    const inv1 = sim.itemsOnBelts() + sim.itemsInside();
    const fluid = fl0 && sim.x3 ? { stored0: fl0.s, stored1: fluidStored(sim), vent: sim.x3.fVent - fl0.v, toggles: sim.x3.toggles - fl0.t } : undefined;
    const probe = pr ? { min: pr.min, max: pr.max, mean: pr.sum / Math.max(1, pr.n) } : undefined;
    let missed = 0;
    let installedW = 0;
    let firstSrc = Infinity;
    for (let e = 0; e < sim.maxId; e++) {
        if (sim.kind[e] === KIND.SOURCE) {
            missed += sim.cnt2[e];
            if (sim.firstAt[e] >= 0)
                firstSrc = Math.min(firstSrc, sim.firstAt[e]);
        }
        if (sim.kind[e] === KIND.GEN && sim.comp[e] >= 0)
            installedW += Math.max(0, sim.p0[e]);
    }
    const lost = sim.lost - lost0;
    const sinkGrades = sinks.map((e, i) => ({
        e,
        label: sim.p1[e],
        item: itemOf(e),
        perWindow: perWin[i],
        minPerMin: Math.min(...perWin[i]),
        count: prev[i] - count0[i],
        emptyTickets: ticketEmpty(sim, e) - empty0[i],
    }));
    const validCount = sinkGrades.reduce((a, s) => a + s.count, 0);
    // theo dõi thêm cho nhóm độ trễ
    sim.run(o.trackAfter ?? win);
    let firstGot = Infinity;
    for (const e of sinks)
        if (sim.firstAt[e] >= 0)
            firstGot = Math.min(firstGot, sim.firstAt[e]);
    const hist = sinks.map((e) => sim.lat.get(e)).filter((h) => !!h);
    let n = 0;
    let max = null;
    for (const h of hist)
        for (let i = 0; i <= LAT_MAX; i++)
            if (h[i]) {
                n += h[i];
                max = max === null ? i : Math.max(max, i);
            }
    // chỗ chờ đỉnh: τ = độ trễ nhỏ nhất đã ghi (chuyến không phải chờ ai)
    let queuePeak;
    if (cumA && cumD) {
        let tau = -1;
        for (const h of hist)
            for (let i = 0; i <= LAT_MAX; i++)
                if (h[i]) {
                    if (tau < 0 || i < tau)
                        tau = i;
                    break;
                }
        if (tau >= 0 && tau < cumA.length) {
            queuePeak = 0;
            for (let t = tau; t < cumA.length; t++)
                queuePeak = Math.max(queuePeak, cumA[t - tau] - cumD[t]);
        }
    }
    let minRate = POWER_Q;
    for (const e of machines)
        minRate = Math.min(minRate, sim.wRate[e]);
    sim.latTo = 2147483647;
    return {
        ruleset: sim.ruleset,
        start,
        ticks,
        ...costFootprint(sim),
        sinks: sinkGrades,
        minPerMin: sinkGrades.length ? Math.min(...sinkGrades.map((s) => s.minPerMin)) : 0,
        tFirst: Number.isFinite(firstGot) && Number.isFinite(firstSrc) ? firstGot - firstSrc : null,
        latency: { n, p50: pct(hist, 0.5), p95: pct(hist, 0.95), max },
        energyJ,
        avgW: energyJ / (ticks / TPS),
        jPerItem: validCount ? energyJ / validCount : null,
        installedW,
        minRate: machines.length ? minRate : POWER_Q,
        idle,
        inserters: insIdle,
        inventory: o.sampleStock ? { start: inv0, end: inv1, peak, avg: stockSum / Math.max(1, ticks), ...(queuePeak !== undefined ? { queuePeak } : {}) } : { start: inv0, end: inv1 },
        lost,
        missedRelease: missed - missed0,
        ...(fluid ? { fluid } : {}),
        ...(probe ? { probe } : {}),
    };
}
/**
 * Chấm hợp đồng bằng lượt chạy LẠNH: `base(opts)` dựng bản đồ khoá của màn (địa hình, công trình khoá, lịch, biến thể), rồi đặt bố cục
 * (thường là `layoutCommands` của bản người chơi) theo thứ tự — mọi lệnh phải hợp lệ. Bật truy dấu để có độ trễ.
 */
export function coldRun(base, layout, o) {
    const sim = base({ trace: true });
    for (const c of layout) {
        const r = sim.setup(c);
        if (!r.ok)
            throw new Error(`bố cục không hợp lệ ở lệnh ${JSON.stringify(c)}: ${r.err}`);
    }
    return grade(sim, o);
}
/**
 * Dấu vân tay số đo của một lượt chấm (bộ luật 2): hai lượt chạy lạnh CÙNG bố cục trên CÙNG lõi cho cùng dấu. Máy chủ chấm lại
 * "chính thức" — nếu dấu khác dấu của máy người chơi thì hai bên đang chạy lõi / bố cục khác nhau (vd. máy chủ còn bản cũ), không
 * phải "chưa đạt" (chơi thử D · bug 1: "Đạt!" cạnh "CHÍNH THỨC · CHƯA ĐẠT").
 */
export function gradeKey(g, err) {
    if (!g)
        return `err:${err ?? "?"}`;
    const r = (v) => (v === null || v === undefined || !Number.isFinite(v) ? "-" : String(Math.round(v * 1000) / 1000));
    return [g.cost, g.footprint, r(g.tFirst), r(g.latency.p95), g.missedRelease, r(g.minRate), g.sinks.map((s) => `${s.label}:${s.count}:${s.perWindow.map(r).join("/")}`).join(","), r(g.inventory.peak)].join("|");
}
export function officialStatus(o, localKey) {
    if (!o)
        return "none";
    if (o.pending)
        return "pending";
    if (o.err || !o.key)
        return "err";
    if (localKey === null)
        return "pending";
    return o.key === localKey ? "ok" : "differs";
}
/** phụ tải lắp đặt (W) của các máy */
export function installedLoad(sim) {
    let w = 0;
    for (let e = 0; e < sim.maxId; e++)
        if (sim.kind[e] === KIND.MACHINE)
            w += RECIPES[sim.p0[e]]?.watts ?? 0;
    return w;
}

// ─────────── lib/world/factory/layoutKit.ts ───────────
/**
 * Bộ dựng bố cục bằng lệnh công khai (lời giải tham chiếu của màn 4–12, bàn thử, test). Thuần dữ liệu — không chạm mô phỏng.
 * Mọi hàm trả `Command[]` y như lệnh người chơi gửi lên (place / pair), nên lời giải tham chiếu đi qua đúng cửa kiểm tra của lõi.
 */

/** một ô băng */
export const belt = (x, y, dir, p0 = 0) => ({ k: "place", x, y, kind: KIND.BELT, dir, p0 });
/** chuỗi ô → băng, mỗi ô hướng về ô kế; ô cuối theo `lastDir` (hoặc theo bước cuối) */
export function cellsToBelts(cells, lastDir) {
    const o = [];
    for (let i = 0; i < cells.length; i++) {
        const [x, y] = cells[i];
        const n = cells[i + 1];
        let d;
        if (n)
            d = (n[0] > x ? 0 : n[1] > y ? 1 : n[0] < x ? 2 : 3);
        else if (lastDir !== undefined)
            d = lastDir;
        else {
            const p = cells[i - 1];
            d = (x > p[0] ? 0 : y > p[1] ? 1 : x < p[0] ? 2 : 3);
        }
        o.push(belt(x, y, d));
    }
    return o;
}
/** đường băng qua các điểm góc (giữa hai điểm: đi theo x trước rồi y) */
export function route(pts, lastDir) {
    const cells = [[pts[0][0], pts[0][1]]];
    for (let i = 1; i < pts.length; i++) {
        let [x, y] = cells[cells.length - 1];
        const [tx, ty] = pts[i];
        while (x !== tx) {
            x += Math.sign(tx - x);
            cells.push([x, y]);
        }
        while (y !== ty) {
            y += Math.sign(ty - y);
            cells.push([x, y]);
        }
    }
    return cellsToBelts(cells, lastDir);
}
export const place = (x, y, kind, dir, p0 = 0, p1 = 0) => ({ k: "place", x, y, kind: kind, dir, p0, p1 });
export const ins = (x, y, dir, variant = INS.NORMAL, filter = 0) => place(x, y, KIND.INSERTER, dir, variant, filter);
export const pole = (x, y) => place(x, y, KIND.POLE, 0);
export const pair = (kind, x, y, dir, len) => ({ k: "pair", x, y, kind: kind, dir, len });
// ── bộ luật 3 (B3) ──
/** đường ỐNG qua các điểm góc (như `route` nhưng đặt ống; ống không có hướng) */
export function pipeRoute(pts) {
    return route(pts, 0).map((c) => (c.k === "place" ? { ...c, kind: KIND.PIPE, dir: 0, p0: 0 } : c));
}
export const pump = (x, y, dir) => place(x, y, KIND.PUMP, dir);
export const tank = (x, y, cap) => place(x, y, KIND.TANK, 0, cap);
export const valve = (x, y, dir, pct) => place(x, y, KIND.VALVE, dir, 0, pct);
export const sensor = (x, y, dir, what, thr) => place(x, y, KIND.SENSOR, dir, what, thr);
export const gate = (x, y, dir, op, p1 = 0) => place(x, y, KIND.GATE, dir, op, p1);
export const machine = (x, y, dir, recipe) => place(x, y, KIND.MACHINE, dir, recipe);
// ── bộ luật 4 (B4 — đường thuỷ) ──
/** đường LUỒNG qua các điểm góc: hai chiều (mặc định) hoặc MỘT chiều (hướng mỗi ô theo bước kế — như băng) */
export function laneRoute(pts, oneWay = false, lastDir) {
    return route(pts, lastDir).map((c) => (c.k === "place" ? { ...c, kind: KIND.LANE, p0: oneWay ? 1 : 0 } : c));
}
/** bến sà lan: dir chỉ vào ô đất (kho / bến nhận); vai 0 bốc, 1 dỡ; `secs` = rời bến sau k giây (0 = khi đầy) */
export const dock = (x, y, dir, role, secs = 0) => place(x, y, KIND.DOCK, dir, role, secs);
/** đèn tín hiệu có hướng (chặn sà lan đi theo `dir`): khối (mặc định) hoặc xích */
export const signal = (x, y, dir, chain = false) => place(x, y, KIND.SIGNAL, dir, chain ? 1 : 0);
export const barge = (x, y) => place(x, y, KIND.BARGE, 0);

// ─────────── lib/world/factory/solver.ts ───────────
/**
 * Bộ giải đối chiếu (Giai đoạn 2 · B3 — RESEARCH_CODEX §3 "Chỉ công bố chữ tối ưu khi có căn cứ", §4 bài 12–14): TypeScript thuần,
 * không thư viện. Dùng để tính CẬN TRÊN / TỐI ƯU LÝ THUYẾT của bản đồ rồi hiện cạnh số đo của bố cục người chơi ("đạt x % tối ưu").
 *  • `minCostFlow` — luồng cực đại chi phí nhỏ nhất bằng đường tăng ngắn nhất (Bellman–Ford trên đồ thị dư; chi phí âm được), kèm
 *    LÁT CẮT CỰC TIỂU (tập đỉnh tới được từ nguồn trên đồ thị dư cuối) — chứng chỉ tối ưu: luồng = tổng sức chứa lát cắt.
 *  • `simplex` — quy hoạch tuyến tính max cᵀx, Ax ≤ b, x ≥ 0 (b ≥ 0) bằng bảng đơn hình, quy tắc Bland (không lặp vòng), trả nghiệm,
 *    giá trị và GIÁ BÓNG (biến đối ngẫu y: tăng 1 đơn vị b_i làm tối ưu tăng y_i trong miền giữ cơ sở).
 * Giả định ghi rõ (để giao diện in kèm): mô hình dòng ỔN ĐỊNH — không tính khởi động, đệm, độ trễ; số máy liên tục (không nguyên).
 */
/** luồng cực đại chi phí nhỏ nhất từ s tới t (tối đa `limit` đơn vị) */
export function minCostFlow(n, edges, s, t, limit = Infinity) {
    // đồ thị dư: cạnh 2i xuôi, 2i + 1 ngược
    const to = [];
    const cap = [];
    const cost = [];
    const adj = Array.from({ length: n }, () => []);
    edges.forEach((e) => {
        adj[e.from].push(to.length);
        to.push(e.to);
        cap.push(e.cap);
        cost.push(e.cost ?? 0);
        adj[e.to].push(to.length);
        to.push(e.from);
        cap.push(0);
        cost.push(-(e.cost ?? 0));
    });
    let flow = 0;
    let total = 0;
    const EPS = 1e-9;
    for (let guard = 0; guard < 100000 && flow < limit - EPS; guard++) {
        // Bellman–Ford (thứ tự tất định)
        const dist = new Array(n).fill(Infinity);
        const prev = new Array(n).fill(-1);
        dist[s] = 0;
        for (let it = 0; it < n; it++) {
            let changed = false;
            for (let u = 0; u < n; u++) {
                if (dist[u] === Infinity)
                    continue;
                for (const k of adj[u])
                    if (cap[k] > EPS && dist[u] + cost[k] < dist[to[k]] - EPS) {
                        dist[to[k]] = dist[u] + cost[k];
                        prev[to[k]] = k;
                        changed = true;
                    }
            }
            if (!changed)
                break;
        }
        if (dist[t] === Infinity)
            break;
        let push = limit - flow;
        for (let v = t; v !== s; v = to[prev[v] ^ 1])
            push = Math.min(push, cap[prev[v]]);
        for (let v = t; v !== s; v = to[prev[v] ^ 1]) {
            cap[prev[v]] -= push;
            cap[prev[v] ^ 1] += push;
        }
        flow += push;
        total += push * dist[t];
    }
    // lát cắt: đỉnh tới được từ s qua cạnh dư > 0
    const side = new Array(n).fill(false);
    const st = [s];
    side[s] = true;
    while (st.length) {
        const u = st.pop();
        for (const k of adj[u])
            if (cap[k] > EPS && !side[to[k]]) {
                side[to[k]] = true;
                st.push(to[k]);
            }
    }
    const cut = [];
    let cutCap = 0;
    edges.forEach((e, i) => {
        if (side[e.from] && !side[e.to]) {
            cut.push(i);
            cutCap += e.cap;
        }
    });
    return { flow, cost: total, edgeFlow: edges.map((_, i) => cap[2 * i + 1]), sourceSide: side, cut, cutCap };
}
/** max cᵀx với Ax ≤ b, x ≥ 0, b ≥ 0 — bảng đơn hình, quy tắc Bland */
export function simplex(c, A, b) {
    const m = A.length;
    const n = c.length;
    const EPS = 1e-9;
    // bảng m × (n + m + 1): [A | I | b]; hàng mục tiêu z = −c
    const T = A.map((row, i) => [...row, ...Array.from({ length: m }, (_, j) => (i === j ? 1 : 0)), b[i]]);
    const z = [...c.map((v) => -v), ...new Array(m).fill(0), 0];
    const basis = Array.from({ length: m }, (_, i) => n + i);
    for (let guard = 0; guard < 10000; guard++) {
        // cột vào: chỉ số nhỏ nhất có hệ số âm (Bland)
        let col = -1;
        for (let j = 0; j < n + m; j++)
            if (z[j] < -EPS) {
                col = j;
                break;
            }
        if (col < 0)
            break;
        let row = -1;
        let best = Infinity;
        for (let i = 0; i < m; i++)
            if (T[i][col] > EPS) {
                const r = T[i][n + m] / T[i][col];
                if (r < best - EPS || (Math.abs(r - best) <= EPS && basis[i] < basis[row])) {
                    best = r;
                    row = i;
                }
            }
        if (row < 0)
            return { status: "unbounded", x: [], value: Infinity, dual: [] };
        const p = T[row][col];
        for (let j = 0; j <= n + m; j++)
            T[row][j] /= p;
        for (let i = 0; i < m; i++)
            if (i !== row && Math.abs(T[i][col]) > EPS) {
                const f = T[i][col];
                for (let j = 0; j <= n + m; j++)
                    T[i][j] -= f * T[row][j];
            }
        const f = z[col];
        for (let j = 0; j <= n + m; j++)
            z[j] -= f * T[row][j];
        basis[row] = col;
    }
    const x = new Array(n).fill(0);
    basis.forEach((v, i) => {
        if (v < n)
            x[v] = T[i][n + m];
    });
    return { status: "optimal", x, value: z[n + m], dual: Array.from({ length: m }, (_, i) => z[n + i]) };
}
/** trình bày gọn: phần trăm đạt so với tối ưu (0 nếu tối ưu ≤ 0) */
export const pctOf = (measured, optimum) => (optimum > 0 ? Math.max(0, Math.min(1.5, measured / optimum)) * 100 : 0);

// ─────────── lib/world/factory/levels.ts ───────────
/**
 * Bến Bình Lưu — các thử thách giai đoạn 0 (docs/ai-reviews/factory-map/PLAN.md §4).
 * Mỗi màn: lưới nhỏ, thực thể dựng sẵn (khoá / không khoá), công cụ được dùng + giới hạn, câu DỰ ĐOÁN trước khi chạy,
 * cửa sổ ĐO (khởi động + đo, tính bằng tick mô phỏng), cách CHẤM và lời GIẢI THÍCH ngắn.
 * Thuần dữ liệu + hàm thuần: worker, luồng chính và test dùng chung; sau này máy chủ chấm lại bằng chính các hàm này.
 */



const per = (perMin) => perMin * 60; // món / giờ
export const fmla = (f, lang) => (f == null ? "" : typeof f === "string" ? f : f[lang]);
/** chữ của màn theo bản đồ đang chơi (biến thể có chữ riêng thì dùng chữ đó) — bảng mục tiêu, thẻ kết quả, gợi ý */
export function specText(spec, variant) {
    const v = variant ? spec.variant : undefined;
    return { goal: v?.goal ?? spec.goal, explain: v?.explain ?? spec.explain, formula: v?.formula ?? spec.formula, hint: v?.hint ?? spec.hint };
}
/** tạo mô phỏng cho màn: đất, thực thể dựng sẵn, món đặt sẵn, giới hạn */
export function makeSim(spec, opts = {}) {
    const sim = new FactorySim(spec.W, spec.H, { ruleset: spec.ruleset ?? 1, gridPower: spec.gridPower, rs3: spec.rs3, rs4: spec.rs4, rs5: spec.rs5, tide: spec.tide, ...opts });
    for (const w of spec.water ?? []) {
        const [x, y] = w.split(",").map(Number);
        const c = sim.idx(x, y);
        if (c >= 0)
            sim.setCellTerrain(c, { land: 0 });
    }
    for (const r of spec.terrain ?? [])
        for (let y = r.y0; y <= r.y1; y++)
            for (let x = r.x0; x <= r.x1; x++)
                sim.setTerrain(x, y, { h: r.h, water: r.water, noBore: r.noBore, land: r.land, slot: r.slot });
    for (const [x, y, d] of spec.ramps ?? [])
        sim.setRamp(x, y, d);
    if (spec.scheds)
        sim.setSchedules(spec.scheds);
    if (spec.script)
        sim.script = spec.script.map((x) => ({ tick: x.tick, cmd: x.cmd }));
    for (const p of spec.pairs ?? [])
        sim.setup({ k: "pair", x: p.x, y: p.y, kind: p.kind, dir: p.dir, len: p.len, locked: p.locked });
    for (const p of spec.pre)
        sim.setup({ k: "place", x: p.x, y: p.y, kind: p.kind, dir: p.dir, p0: p.p0, p1: p.p1, p2: p.p2, locked: p.locked });
    for (const [x, y, item, o] of spec.seeds ?? [])
        sim.seed(x, y, item, o);
    for (const [x, y, fl, v] of spec.fluidSeeds ?? [])
        seedFluid(sim, x, y, fl, v);
    sim.limits = { ...(spec.limits ?? {}) };
    return sim;
}
// ───────────── các màn ─────────────
const SRC = KIND.SOURCE;
const SINK = KIND.SINK;
const BELT = KIND.BELT;
export const LEVELS = [
    {
        id: "first",
        n: 1,
        name: { vi: "Kiện hàng đầu tiên", en: "The first crate" },
        goal: { vi: "Nối kho với bến. Có một đoạn băng quay ngược!", en: "Connect the yard to the dock. One belt piece is turned backwards!" },
        band: { vi: "Tiểu học", en: "Primary" },
        W: 12,
        H: 7,
        water: ["0,0", "1,0", "0,1", "11,0", "11,6", "10,6", "0,6", "0,5"],
        pre: [
            { kind: SRC, x: 1, y: 3, dir: 0, p0: ITEM.CRATE, p1: per(12), locked: true },
            { kind: BELT, x: 2, y: 3, dir: 0 },
            { kind: BELT, x: 3, y: 3, dir: 0 },
            { kind: BELT, x: 4, y: 3, dir: 2 },
            { kind: BELT, x: 5, y: 3, dir: 0 },
            { kind: BELT, x: 8, y: 3, dir: 0 },
            { kind: BELT, x: 9, y: 3, dir: 0 },
            { kind: SINK, x: 10, y: 3, dir: 0, p0: 0, p1: 0, locked: true },
        ],
        seeds: [
            [3, 3, ITEM.CRATE, 0],
            [3, 3, ITEM.CRATE, 30],
            [3, 3, ITEM.CRATE, 60],
        ],
        tools: ["belt"],
        predict: {
            q: { vi: "Kho nhả 12 kiện mỗi phút, băng chở tối đa 240. Nối xong, mỗi phút bến nhận mấy kiện?", en: "The yard sends 12 crates a minute; the belt can carry 240. Once connected, how many crates reach the dock per minute?" },
            options: [
                { id: "6", label: "6" },
                { id: "12", label: "12" },
                { id: "240", label: "240" },
            ],
            answer: "12",
        },
        warm: 20 * TPS,
        win: 60 * TPS,
        explain: {
            vi: "Băng chở đúng lượng kho cấp. Kho nhả 12/phút, bến nhận 12/phút. Một ô quay ngược chặn cả tuyến dù băng vẫn chạy.",
            en: "A belt only carries what it's given: 12/min in means 12/min out. One reversed piece blocks the whole line even while the belt moves.",
        },
        formula: "min(12, 240) = 12",
        hint: { vi: "Chạm ô băng có mũi tên chỉ về kho, bấm Xoay rồi nối 2 ô còn thiếu.", en: "Tap the reversed piece (arrow points back) and Rotate it; fill the 2 missing tiles." },
        star3: { vi: "Sửa bằng ≤ 2 ô băng mới", en: "Fix it with ≤ 2 new belt tiles" },
    },
    {
        id: "split",
        n: 2,
        name: { vi: "Hai bến, ba phần", en: "Two docks, three shares" },
        goal: { vi: "Bến A cần 8 kiện/phút, bến B cần 4. Có đúng 1 bộ chia.", en: "Dock A needs 8 crates/min, dock B needs 4. You have one splitter." },
        band: { vi: "Tiểu học – THCS", en: "Primary – lower secondary" },
        W: 14,
        H: 9,
        water: ["0,0", "13,0", "0,8", "13,8", "6,0", "7,0", "7,8"],
        pre: [
            { kind: SRC, x: 1, y: 4, dir: 0, p0: ITEM.CRATE, p1: per(12), locked: true },
            { kind: BELT, x: 2, y: 4, dir: 0 },
            { kind: BELT, x: 3, y: 4, dir: 0 },
            { kind: SINK, x: 12, y: 1, dir: 0, p0: 0, p1: 0, locked: true },
            { kind: SINK, x: 12, y: 7, dir: 0, p0: 0, p1: 1, locked: true },
        ],
        tools: ["belt", "split"],
        limits: { split: 1 },
        predict: {
            q: { vi: "Bộ chia đưa hàng lần lượt qua các ngả đã nối. Nguồn 12/phút, nối đủ 3 ngả. Mỗi ngả nhận mấy kiện/phút?", en: "A splitter takes turns across every connected way. 12/min in, all 3 ways connected: how many per way per minute?" },
            options: [
                { id: "3", label: "3" },
                { id: "4", label: "4" },
                { id: "6", label: "6" },
            ],
            answer: "4",
        },
        warm: 30 * TPS,
        win: 60 * TPS,
        explain: {
            vi: "Bộ chia luân phiên qua 3 ngả. 12 ÷ 3 = 4. Bến A nhận 2 ngả → 8, bến B nhận 1 ngả → 4. Nguồn đổi, tỉ lệ 2 : 1 vẫn giữ nguyên.",
            en: "Turns across 3 ways: 12 ÷ 3 = 4. Dock A gets 2 ways → 8, dock B 1 way → 4. The 2 : 1 ratio holds when the source changes.",
        },
        formula: "A = 12 · ⅔ = 8 ; B = 12 · ⅓ = 4",
        hint: { vi: "Nối cả 3 ngả ra của bộ chia (trái, trước, phải). Dẫn 2 ngả về bến A, 1 ngả về bến B.", en: "Use all 3 outputs (left, front, right): 2 ways to dock A, 1 way to dock B." },
        star3: { vi: "Nguồn giảm còn 9/phút. Dự đoán đúng, đo lại vẫn đạt 2 : 1", en: "Source drops to 9/min: predict, then re-measure — still 2 : 1" },
        variant: {
            label: { vi: "Nguồn còn 9/phút", en: "Source at 9/min" },
            cmds: [{ k: "param", x: 1, y: 4, p1: per(9) }],
            goal: { vi: "Nguồn còn 9 kiện/phút, bến A cần 6 kiện/phút, bến B cần 3. Giữ nguyên tuyến.", en: "The source is down to 9 crates/min: dock A needs 6 crates/min, dock B needs 3. Keep your layout." },
            explain: {
                vi: "Vẫn chia đều qua 3 ngả. 9 ÷ 3 = 3. Bến A nhận 2 ngả → 6, bến B nhận 1 ngả → 3. Nguồn đổi, tỉ lệ 2 : 1 vẫn giữ nguyên.",
                en: "Still turns across 3 ways: 9 ÷ 3 = 3. Dock A gets 2 ways → 6, dock B 1 way → 3. The source changed; the 2 : 1 ratio did not.",
            },
            formula: "A = 9 · ⅔ = 6 ; B = 9 · ⅓ = 3",
            predict: {
                q: { vi: "Nguồn còn 9 kiện/phút. Giữ nguyên tuyến, bến A nhận mấy kiện/phút?", en: "The source drops to 9 crates/min, same layout. How many reach dock A per minute?" },
                options: [
                    { id: "5", label: "5" },
                    { id: "6", label: "6" },
                    { id: "8", label: "8" },
                ],
                answer: "6",
            },
        },
    },
    {
        id: "rhythm",
        n: 3,
        name: { vi: "Hai nhịp máy", en: "Two machine rhythms" },
        goal: { vi: "Bến cần 30 bộ lọc/phút. Thêm máy lắp để mọi máy chạy liên tục.", en: "The dock needs 30 filters/min. Add assemblers so no machine waits." },
        band: { vi: "THCS", en: "Lower secondary" },
        W: 16,
        H: 11,
        water: ["0,0", "15,0", "0,10", "15,10", "1,0", "14,10"],
        pre: [
            { kind: SRC, x: 1, y: 5, dir: 0, p0: ITEM.SAND, p1: per(30), locked: true },
            { kind: BELT, x: 2, y: 5, dir: 0, locked: true },
            { kind: KIND.SPLIT, x: 3, y: 5, dir: 0, locked: true },
            { kind: BELT, x: 3, y: 4, dir: 3, locked: true },
            { kind: BELT, x: 3, y: 3, dir: 0, locked: true },
            { kind: KIND.MACHINE, x: 4, y: 3, dir: 0, p0: RECIPE.PRESS, locked: true },
            { kind: BELT, x: 3, y: 6, dir: 1, locked: true },
            { kind: BELT, x: 3, y: 7, dir: 0, locked: true },
            { kind: KIND.MACHINE, x: 4, y: 7, dir: 0, p0: RECIPE.PRESS, locked: true },
            { kind: BELT, x: 5, y: 3, dir: 1, locked: true },
            { kind: BELT, x: 5, y: 4, dir: 1, locked: true },
            { kind: BELT, x: 5, y: 7, dir: 3, locked: true },
            { kind: BELT, x: 5, y: 6, dir: 3, locked: true },
            { kind: BELT, x: 5, y: 5, dir: 0, locked: true },
            { kind: BELT, x: 6, y: 5, dir: 0, locked: true },
            { kind: BELT, x: 7, y: 5, dir: 0, locked: true },
            { kind: SINK, x: 14, y: 5, dir: 0, p0: ITEM.FILTER, p1: 0, locked: true },
        ],
        tools: ["belt", "split", "assemble"],
        limits: { assemble: 4, split: 2 },
        predict: {
            q: { vi: "Lò ép làm 1 lõi / 4 s, máy lắp dùng 1 lõi / 6 s. 2 lò ép cần mấy máy lắp để mọi máy chạy liên tục?", en: "Press: 1 core / 4 s. Assembler uses 1 core / 6 s. How many assemblers keep 2 presses busy with no one waiting?" },
            options: [
                { id: "2", label: "2" },
                { id: "3", label: "3" },
                { id: "4", label: "4" },
            ],
            answer: "3",
        },
        quiz: {
            q: { vi: "Bài áp dụng. Chia 18 lõi và 24 vỏ thành nhiều nhóm GIỐNG HỆT nhất. Được mấy nhóm?", en: "Transfer: split 18 cores and 24 casings into as many IDENTICAL groups as possible. How many groups?" },
            options: [
                { id: "3", label: "3" },
                { id: "6", label: "6" },
                { id: "12", label: "12" },
            ],
            answer: "6",
        },
        warm: 40 * TPS,
        win: 60 * TPS,
        explain: {
            vi: "Chu kỳ chung 12 s = BCNN(4; 6). 2 lò ép làm 2 · 3 = 6 lõi, mỗi máy lắp dùng 2 lõi → cần 3 máy.",
            en: "Common cycle 12 s = LCM(4, 6): 2 presses make 2 · 3 = 6 cores, each assembler uses 2 → 3 assemblers.",
        },
        // chỉ hiện SAU khi đã trả lời câu chuyển giao (chơi thử C · B5: trước in sẵn đáp án ngay trên câu hỏi)
        quizExplain: { vi: "Số nhóm giống nhau tối đa = ƯCLN(18; 24) = 6 nhóm, mỗi nhóm 3 lõi + 4 vỏ.", en: "Most identical groups = GCD(18, 24) = 6 groups of 3 cores + 4 casings." },
        formula: { vi: "BCNN(4; 6) = 12 s → 6 lõi = 3 · 2", en: "LCM(4, 6) = 12 s → 6 cores = 3 · 2" },
        hint: { vi: "Dùng bộ chia 3 ngả cấp đều cho 3 máy lắp, rồi gộp các đầu ra về bến.", en: "A 3-way splitter feeds 3 assemblers evenly; merge their outputs to the dock." },
        star3: { vi: "Đúng 3 máy lắp, mọi máy bận ≥ 90%", en: "Exactly 3 assemblers and every machine ≥ 90% busy" },
    },
    {
        id: "sandbox",
        n: 0,
        name: { vi: "Xưởng tự do", en: "Free workshop" },
        goal: { vi: "Xây tự do. Bật Quan sát dòng để tìm nút thắt.", en: "Build freely. Turn on Flow view to spot bottlenecks." },
        band: { vi: "Mọi cấp", en: "All levels" },
        W: 24,
        H: 16,
        water: ["0,0", "1,0", "0,1", "23,0", "22,0", "23,15", "0,15", "1,15", "12,0", "12,15"],
        pre: [
            { kind: SRC, x: 1, y: 3, dir: 0, p0: ITEM.CRATE, p1: per(12), locked: true },
            { kind: SRC, x: 1, y: 11, dir: 0, p0: ITEM.SAND, p1: per(30), locked: true },
            { kind: SINK, x: 22, y: 3, dir: 0, p0: 0, p1: 0, locked: true },
            { kind: SINK, x: 22, y: 11, dir: 0, p0: 0, p1: 1, locked: true },
        ],
        tools: ["belt", "split", "press", "assemble", "chest"],
        warm: 20 * TPS,
        win: 60 * TPS,
        explain: { vi: "", en: "" },
        formula: "",
        hint: { vi: "", en: "" },
        star3: { vi: "", en: "" },
    },
];
export const LEVEL_BY_ID = Object.fromEntries(LEVELS.map((l) => [l.id, l]));
/** các màn có chấm (không gồm xưởng tự do) */
export const CHALLENGES = LEVELS.filter((l) => l.n > 0);
/** đo theo cửa sổ: khởi động `warm` tick rồi đếm trong `win` tick — dùng được giữa lúc mô phỏng đang chạy */
export class Measurer {
    start;
    warm;
    win;
    base = null;
    baseCrafts = null;
    constructor(sim, warm, win) {
        this.start = sim.tick;
        this.warm = warm;
        this.win = win;
    }
    /** 0..1 */
    progress(sim) {
        return Math.min(1, (sim.tick - this.start) / (this.warm + this.win));
    }
    /** gọi sau mỗi tick; trả kết quả khi xong cửa sổ */
    update(sim) {
        const t = sim.tick - this.start;
        if (!this.base && t >= this.warm) {
            this.base = new Map();
            this.baseCrafts = new Map();
            for (let e = 0; e < sim.maxId; e++) {
                if (sim.kind[e] === KIND.SINK)
                    this.base.set(e, Array.from(sim.got.subarray(e * ITEM_COUNT, e * ITEM_COUNT + ITEM_COUNT)));
                if (sim.kind[e] === KIND.MACHINE)
                    this.baseCrafts.set(e, sim.crafts[e] + workedFrac(sim, e));
            }
        }
        if (!this.base || t < this.warm + this.win)
            return null;
        const secs = this.win / TPS;
        const sinks = [];
        const machines = [];
        for (let e = 0; e < sim.maxId; e++) {
            if (sim.kind[e] === KIND.SINK) {
                const b = this.base.get(e) ?? new Array(ITEM_COUNT).fill(0);
                let best = 0;
                let item = sim.p0[e];
                let count = 0;
                for (let i = 1; i < ITEM_COUNT; i++) {
                    const d = sim.got[e * ITEM_COUNT + i] - b[i];
                    count += d;
                    if (d > best) {
                        best = d;
                        if (!sim.p0[e])
                            item = i;
                    }
                }
                sinks.push({ e, label: sim.p1[e], item, perMin: (count / secs) * 60, count });
            }
            if (sim.kind[e] === KIND.MACHINE) {
                const r = RECIPES[sim.p0[e]];
                const b = this.baseCrafts.get(e) ?? 0;
                const done = sim.crafts[e] + workedFrac(sim, e) - b;
                machines.push({ e, kind: KIND.MACHINE, recipe: sim.p0[e], util: Math.max(0, Math.min(1, (done * r.ticks) / this.win)) });
            }
        }
        sinks.sort((a, b) => a.label - b.label);
        const placed = {};
        for (const k of ["belt", "split", "press", "assemble", "chest"])
            placed[k] = sim.countTool(k);
        return { tick: sim.tick, seconds: secs, sinks, machines, placed };
    }
}
/** phần mẻ đang làm dở (để tỉ lệ bận không lệch vì mẻ cắt ngang cửa sổ) */
function workedFrac(sim, e) {
    const r = RECIPES[sim.p0[e]];
    if (!r)
        return 0;
    // bộ luật 2: theo đơn vị công (đúng cả khi brownout / mất điện giữa mẻ)
    if (sim.ruleset === 2)
        return sim.workDone(e) / (r.ticks * POWER_Q) - sim.crafts[e];
    if (sim.finish[e] < 0)
        return 0;
    return 1 - (sim.finish[e] - sim.tick) / r.ticks;
}
/** chạy thẳng một lần đo (test / máy chủ chấm) */
export function measureNow(sim, warm, win) {
    const m = new Measurer(sim, warm, win);
    for (;;) {
        sim.step();
        const r = m.update(sim);
        if (r)
            return r;
    }
}
const fmt = (v) => (Math.round(v * 10) / 10).toString();
const near = (v, t, tol) => Math.abs(v - t) <= tol;
/** chấm một lần đo; `variant` = đang ở biến thể (C2: nguồn 9/phút) */
export function judge(spec, m, opts = {}) {
    const A = m.sinks.find((s) => s.label === 0);
    const B = m.sinks.find((s) => s.label === 1);
    switch (spec.id) {
        case "first": {
            const v = A?.perMin ?? 0;
            const pass = v >= 11;
            return {
                pass,
                lines: [{ vi: `Bến nhận ${fmt(v)} kiện/phút (cần 12)`, en: `Dock got ${fmt(v)} crates/min (need 12)` }],
                star3: pass && (opts.newBelts ?? 99) <= 2,
            };
        }
        case "split": {
            const a = A?.perMin ?? 0;
            const b = B?.perMin ?? 0;
            const ta = opts.variant ? 6 : 8;
            const tb = opts.variant ? 3 : 4;
            const pass = near(a, ta, 1) && near(b, tb, 1);
            return {
                pass,
                lines: [
                    { vi: `Bến A: ${fmt(a)}/phút (cần ${ta})`, en: `Dock A: ${fmt(a)}/min (need ${ta})` },
                    { vi: `Bến B: ${fmt(b)}/phút (cần ${tb})`, en: `Dock B: ${fmt(b)}/min (need ${tb})` },
                ],
                star3: pass && !!opts.variant,
            };
        }
        case "rhythm": {
            const v = A?.perMin ?? 0;
            const pass = v >= 28;
            const asm = m.machines.filter((x) => x.recipe === RECIPE.ASSEMBLE);
            const minUtil = m.machines.length ? Math.min(...m.machines.map((x) => x.util)) : 0;
            const idle = m.machines.filter((x) => x.util < 0.9).length;
            // cung – cầu lõi: lò ép làm ra bao nhiêu, máy lắp dùng bao nhiêu (phần dư dồn lên băng → nút thắt)
            const rate = (rid) => m.machines.filter((x) => x.recipe === rid).reduce((a, x) => a + x.util * recipePerMin(RECIPES[rid]), 0);
            const made = rate(RECIPE.PRESS);
            const used = rate(RECIPE.ASSEMBLE);
            return {
                pass,
                lines: [
                    { vi: `Bến nhận ${fmt(v)} bộ lọc/phút (cần 30)`, en: `Dock got ${fmt(v)} filters/min (need 30)` },
                    { vi: `Lõi: lò ép làm ${fmt(made)}/phút · máy lắp dùng ${fmt(used)}/phút`, en: `Cores: presses make ${fmt(made)}/min · assemblers use ${fmt(used)}/min` },
                    { vi: `${asm.length} máy lắp · độ bận thấp nhất ${Math.round(minUtil * 100)}%`, en: `${asm.length} assemblers · least busy machine ${Math.round(minUtil * 100)}%` },
                ],
                star3: pass && asm.length === 3 && idle === 0,
            };
        }
        default:
            return { pass: true, lines: m.sinks.map((s) => ({ vi: `Bến ${"AB"[s.label] ?? s.label}: ${fmt(s.perMin)}/phút`, en: `Dock ${"AB"[s.label] ?? s.label}: ${fmt(s.perMin)}/min` })), star3: false };
    }
}
/** số sao: 1 = đạt, +1 = dự đoán đúng (trước lần đo đầu), +1 = tiêu chí sao 3 */
export function starsOf(pass, predictedRight, star3) {
    return pass ? 1 + (predictedRight ? 1 : 0) + (star3 ? 1 : 0) : 0;
}
/** công cụ → lệnh đặt (hướng, tham số). `filter` = món lọc của tay gắp lọc. Hầm / cầu: lệnh "pair" cần độ dài → `len` (mặc định 2). */
export function toolCmd(tool, x, y, dir, o = {}) {
    switch (tool) {
        case "belt":
            return { k: "place", x, y, kind: KIND.BELT, dir };
        case "split":
            return { k: "place", x, y, kind: KIND.SPLIT, dir };
        case "press":
            return { k: "place", x, y, kind: KIND.MACHINE, dir, p0: RECIPE.PRESS };
        case "assemble":
            return { k: "place", x, y, kind: KIND.MACHINE, dir, p0: RECIPE.ASSEMBLE };
        case "chest":
            return { k: "place", x, y, kind: KIND.CHEST, dir };
        case "inserter":
            return { k: "place", x, y, kind: KIND.INSERTER, dir, p0: INS.NORMAL };
        case "filterInserter":
            return { k: "place", x, y, kind: KIND.INSERTER, dir, p0: INS.FILTER, p1: o.filter ?? ITEM.SAND };
        case "longInserter":
            return { k: "place", x, y, kind: KIND.INSERTER, dir, p0: INS.LONG };
        case "tunnel":
            return { k: "pair", x, y, kind: KIND.TUNNEL, dir, len: o.len ?? 2 };
        case "bridge":
            return { k: "pair", x, y, kind: KIND.BRIDGE, dir, len: o.len ?? 2 };
        case "pole":
            return { k: "place", x, y, kind: KIND.POLE, dir };
        case "wind":
            return { k: "place", x, y, kind: KIND.GEN, dir, p0: GEN_WIND };
        case "wheel":
            return { k: "place", x, y, kind: KIND.GEN, dir, p0: GEN_WHEEL };
        case "seal":
            return { k: "place", x, y, kind: KIND.MACHINE, dir, p0: RECIPE.SEAL };
        case "fastBelt":
            return { k: "place", x, y, kind: KIND.BELT, dir, p0: 1 };
        case "crack":
            return { k: "place", x, y, kind: KIND.MACHINE, dir, p0: RECIPE.CRACK };
        case "drill":
            // món / tốc độ thật do vỏ sandbox gán (luồng chính không biết ẩn số của mỏ)
            return { k: "place", x, y, kind: KIND.SOURCE, dir, p0: ITEM.SAND, p1: 60 };
        case "stab":
            return { k: "place", x, y, kind: KIND.POLE, dir, p0: 1 };
        case "silencer":
            return { k: "place", x, y, kind: KIND.POLE, dir, p0: 2 };
        case "pipe":
            return { k: "place", x, y, kind: KIND.PIPE, dir: 0 };
        case "pump":
            return { k: "place", x, y, kind: KIND.PUMP, dir };
        case "tank":
            return { k: "place", x, y, kind: KIND.TANK, dir: 0, p0: TANK_CAP };
        case "valve":
            return { k: "place", x, y, kind: KIND.VALVE, dir, p1: o.pct ?? 50 };
        case "sensor":
            return { k: "place", x, y, kind: KIND.SENSOR, dir, p0: o.sense ?? 0, p1: o.thr ?? 50 };
        case "gate":
            return { k: "place", x, y, kind: KIND.GATE, dir, p0: o.op ?? 0, p1: o.op === 5 ? (o.thr ?? 4) : 0 };
        case "kiln":
            return { k: "place", x, y, kind: KIND.MACHINE, dir, p0: RECIPE.KILN };
        case "dryAir":
            return { k: "place", x, y, kind: KIND.MACHINE, dir, p0: RECIPE.DRY_AIR };
        case "dryHot":
            return { k: "place", x, y, kind: KIND.MACHINE, dir, p0: RECIPE.DRY_HOT };
        case "burner":
            return { k: "place", x, y, kind: KIND.MACHINE, dir, p0: RECIPE.BURNER };
        case "recycle":
            return { k: "place", x, y, kind: KIND.MACHINE, dir, p0: RECIPE.RECYCLE };
        case "lane":
            return { k: "place", x, y, kind: KIND.LANE, dir };
        case "oneway":
            return { k: "place", x, y, kind: KIND.LANE, dir, p0: 1 };
        case "dockLoad":
            return { k: "place", x, y, kind: KIND.DOCK, dir, p1: o.secs ?? 0 };
        case "dockUnload":
            return { k: "place", x, y, kind: KIND.DOCK, dir, p0: 1 };
        case "signal":
            return { k: "place", x, y, kind: KIND.SIGNAL, dir };
        case "chain":
            return { k: "place", x, y, kind: KIND.SIGNAL, dir, p0: 1 };
        case "barge":
            return { k: "place", x, y, kind: KIND.BARGE, dir };
        case "launch":
            return { k: "place", x, y, kind: KIND.LAUNCH, dir, p1: o.phase ?? 0 };
        case "launchBig":
            return { k: "place", x, y, kind: KIND.LAUNCH, dir, p0: 1, p1: o.phase ?? 0 };
        case "catch":
            return { k: "place", x, y, kind: KIND.CATCH, dir };
    }
}
/** công cụ rải băng theo nét kéo (băng thường / băng nhanh) */
export const isBeltTool = (t) => t === "belt" || t === "fastBelt" || t === "pipe" || t === "lane" || t === "oneway";
/** công cụ đặt TRÊN NƯỚC (bộ luật 4: luồng, bến, đèn, sà lan) — lõi từ chối chúng trên đất ("dry"), mọi loại khác trên nước ("water") */
export const isWaterTool = (t) => t === "lane" || t === "oneway" || t === "dockLoad" || t === "dockUnload" || t === "barge" || t === "signal" || t === "chain";
/**
 * Lệnh đặt cho một nét kéo của công cụ rải (trừ ống — không hướng). Luồng / luồng một chiều là KIND.LANE (một chiều p0 = 1),
 * KHÔNG phải băng: chơi thử mù 1/12 — kéo / chạm–chạm / Ⓐ với Luồng gửi lệnh BĂNG, ô nước bị lọc bỏ trước khi gửi → màn 22–24
 * không đặt được luồng bằng thao tác thật, không một lời báo.
 */
export function strokeCmds(tool, path) {
    if (tool === "lane" || tool === "oneway")
        return path.map((p) => ({ k: "place", x: p.x, y: p.y, kind: KIND.LANE, dir: p.dir, ...(tool === "oneway" ? { p0: 1 } : {}) }));
    const p0 = tool === "fastBelt" ? 1 : undefined;
    return path.map((p) => ({ k: "place", x: p.x, y: p.y, kind: KIND.BELT, dir: p.dir, ...(p0 ? { p0 } : {}) }));
}
export const toolOfEnt = (kind, p0) => toolKey(kind, p0);
/**
 * Đường kéo băng từ ô a tới ô b: đi theo trục dài trước rồi rẽ (chữ L), hướng mỗi ô theo bước kế tiếp;
 * ô cuối giữ hướng của bước cuối (hoặc `lastDir` khi a = b).
 */
export function beltPath(ax, ay, bx, by, lastDir) {
    const pts = [{ x: ax, y: ay }];
    const horizFirst = Math.abs(bx - ax) >= Math.abs(by - ay);
    let x = ax;
    let y = ay;
    const stepX = () => {
        while (x !== bx) {
            x += Math.sign(bx - x);
            pts.push({ x, y });
        }
    };
    const stepY = () => {
        while (y !== by) {
            y += Math.sign(by - y);
            pts.push({ x, y });
        }
    };
    if (horizFirst) {
        stepX();
        stepY();
    }
    else {
        stepY();
        stepX();
    }
    const out = [];
    for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        let d = lastDir;
        if (b)
            d = (b.x > a.x ? 0 : b.y > a.y ? 1 : b.x < a.x ? 2 : 3);
        else if (i > 0) {
            const p = pts[i - 1];
            d = (a.x > p.x ? 0 : a.y > p.y ? 1 : a.x < p.x ? 2 : 3);
        }
        out.push({ x: a.x, y: a.y, dir: d });
    }
    return out;
}

// ─────────── lib/world/factory/levels3.ts ───────────
/**
 * Quần đảo Mạch Nguồn — màn 13–24 (Giai đoạn 2 · B3, BỘ LUẬT 3: lưu chất, lò mẻ / nhiệt, mạch logic). Đặc tả: RESEARCH_CODEX.md §3–§4,
 * PLAN.md §4 Giai đoạn 2 + mục "Giai đoạn 2 — B3 màn mới". Cùng khuôn màn 4–12 (levels2.ts): dự đoán có BÀN THỬ trên lõi thật → chấm
 * LẠNH nhiều trục → 3 sao độc lập (qua · tối ưu · hiểu cơ chế qua biến thể dự đoán trên CHÍNH bố cục) → câu chuyển giao → bài Sâu
 * đại học có mục tiêu đo được → ≥ 3 lời giải tham chiếu khác cấu trúc (test đối chiếu số đo).
 *
 * KHÔNG import levels2 lúc chạy (chỉ kiểu): levels2 nạp tệp này rồi gọi `bindLevels3` trao các hàm chấm (`K.*`, chỉ dùng lúc CHẠY) —
 * phụ thuộc một chiều, đóng gói esbuild (realtime/factory.mjs) và CJS (test) đều đúng thứ tự.
 */





let K;
/** levels2 trao hàm chấm / tiện ích (gọi một lần khi nạp levels2) */
export function bindLevels3(kit) {
    K = kit;
}

const SEC = TPS;
const MIN = 60 * TPS;
// (trùng hệt levels.ts) const per = (perMin) => perMin * 60;
// (trùng hệt levels.ts) const fmt = (v) => (Math.round(v * 10) / 10).toString();
const fmtVi = (v) => fmt(v).replace(".", ",");
/** số lớn: 3 600 / 3,600 */
const big = (v, vi) => Math.round(v).toLocaleString(vi ? "vi-VN" : "en-US");
const L = (vi, en) => ({ vi, en });
const opt = (...ids) => ids.map((id) => ({ id, label: id }));
const NO_TEXT = { explain: L("", ""), star3: L("", "") };
const lock = (kind, x, y, dir, p0 = 0, p1 = 0, p2 = 0) => ({ kind, x, y, dir, p0, p1, p2, locked: true });
const waterSink = (x, y, label, demand) => lock(KIND.SINK, x, y, 0, ITEM.WATER, label, demand);
const sinkOf = (g, label) => g.sinks.find((s) => s.label === label);
const rateOf = (g, label) => sinkOf(g, label)?.minPerMin ?? 0;
const meanOf = (g, label) => {
    const w = sinkOf(g, label)?.perWindow ?? [];
    return w.length ? w.reduce((a, b) => a + b, 0) / w.length : 0;
};
/** đếm mẻ xong của máy theo công thức trong các cửa sổ (nhiên liệu: lò đốt mảnh) */
const craftsOf = (g, recipe) => g.idle.filter((m) => m.recipe === recipe).reduce((a, m) => a + m.crafts, 0);
/** mảnh đốt / vỏ giao (đơn vị: mảnh / vỏ) */
const fuelPerShell = (g) => heatPerShell(g) / 120;
/** khí nóng TIÊU THỤ / vỏ = (lò đốt sinh − tăng tồn trong ống / bể) / vỏ giao — không tính phần đang nạp đầy bể lúc đo */
const heatPerShell = (g) => {
    const shells = sinkOf(g, 0)?.count ?? 0;
    const d = g.fluid ? g.fluid.stored1 - g.fluid.stored0 : 0;
    return shells > 0 ? (craftsOf(g, RECIPE.BURNER) * 120 - d) / shells : Infinity;
};
/** đầm phá phía Tây: cột x = 0 (đáy deep0 ở hàng < deepRows, còn lại đáy 1), x = 1 đáy 1 (lưng chừng), x = 2 đáy 2 (bãi cạn) */
function lagoon(H, deepRows, jetties) {
    const t = [
        { x0: 0, y0: 0, x1: 2, y1: H - 1, water: true, h: 1 },
        { x0: 2, y0: 0, x1: 2, y1: H - 1, h: 2 },
    ];
    if (deepRows > 0)
        t.push({ x0: 0, y0: 0, x1: 0, y1: deepRows - 1, h: 0 });
    // cầu tàu: đất từ x0 tới bờ (x = 2)
    for (const j of jetties)
        t.push({ x0: j.x0, y0: j.y, x1: 2, y1: j.y, water: false, land: true, h: 1 });
    return t;
}
// ═════════════════════════ ĐẦM VỌNG TRIỀU ═════════════════════════
// Triều 4 phút: phút 1 cao (3) · phút 2 vừa (2) · phút 3 ròng (1) · phút 4 vừa (2). Cửa lấy hút khi mực triều > đáy ô nước sau bơm:
// lạch sâu (đáy 0) luôn hút · lưng chừng (đáy 1) 3 / 4 thời gian · bãi cạn (đáy 2) chỉ phút triều cao.
const TIDE4 = { period: 4 * MIN, levels: [3, 2, 1, 2] };
// ═════════════════════════ MÀN 13 · Bể Đầy Lúc Nào? ═════════════════════════
const L13_DEMAND = 3; // đơn vị / tick = 3 600 L / phút
const L13_VILLAGE = [24, 7];
const L13 = {
    id: "tidetank",
    n: 13,
    island: "damvong",
    ruleset: 2,
    rs3: true,
    name: L("Bể Đầy Lúc Nào?", "When Is the Tank Full?"),
    goal: L("Làng Vọng cần ĐỀU 3 600 L/phút suốt con triều 4 phút. Cửa lấy nước chỉ hút khi triều phủ đáy. Lạch sâu (góc Tây Bắc) luôn hút, cửa lưng chừng (cầu tàu giữa) hút 3 phút, bãi cạn chỉ 1 phút. Kéo ống ra xa hay đặt bể đệm?", "Vong village needs a STEADY 3,600 L/min through the whole 4-minute tide. An intake only pumps while the tide covers its bed: the deep channel (north-west) always, the mid jetty 3 minutes, the flats only 1 minute. Pipe far, or buffer with tanks?"),
    band: L("Lớp 7–9 (hàm bậc nhất)", "Grades 7–9 (linear functions)"),
    W: 26,
    H: 15,
    terrain: [{ x0: 0, y0: 0, x1: 25, y1: 14, h: 1 }, ...lagoon(15, 3, [{ y: 1, x0: 1 }, { y: 8, x0: 2 }]), { x0: 6, y0: 3, x1: 8, y1: 5, land: false, h: 3 }, { x0: 14, y0: 10, x1: 16, y1: 12, land: false, h: 3 }],
    tide: TIDE4,
    pre: [waterSink(L13_VILLAGE[0], L13_VILLAGE[1], 0, L13_DEMAND)],
    tools: ["pipe", "pump", "tank"],
    limits: { pump: 4, tank: 8 },
    splitModes: [SPLIT_MODE.RR],
    warm: 4 * MIN,
    win: MIN,
    gradeOpts: { warm: 4 * MIN, windows: 4, win: MIN, targets: [{ label: 0, item: ITEM.WATER }] },
    axes: ["cost", "foot"],
    predict: {
        q: L("Bể 2 400 L đang có 600 L. Bơm cấp 6 000 L/phút, làng lấy 3 600 L/phút. Bao lâu thì bể đầy? (S(t) = S₀ + (vào − ra)·t)", "A 2,400 L tank holds 600 L. The pump adds 6,000 L/min, the village takes 3,600 L/min. When is it full? (S(t) = S₀ + (in − out)·t)"),
        options: opt("18 s", "30 s", "45 s", "75 s"),
        answer: "45 s",
    },
    bench: {
        note: L("Bàn thử: lạch sâu → bơm → bể 2 400 L (sẵn 600 L) → làng 3 600 L/phút. Đếm giây đến khi bể đầy.", "Bench: deep channel → pump → 2,400 L tank (600 L inside) → village 3,600 L/min; seconds until the tank is full"),
        run: () => {
            const s = new FactorySim(6, 3, { ruleset: 2, rs3: true });
            for (let y = 0; y < 3; y++)
                s.setTerrain(0, y, { water: true, h: 0 });
            s.setup(pump(1, 1, 0));
            s.setup(tank(2, 1, 2400));
            s.setup({ k: "place", x: 3, y: 1, kind: KIND.SINK, dir: 0, p0: ITEM.WATER, p1: 0, p2: L13_DEMAND });
            seedFluid(s, 2, 1, ITEM.WATER, 600);
            // "đầy" = bơm không còn đẩy đủ 5 / tick (mạng hết chỗ)
            const p = s.entAt(1, 1);
            for (let t = 0; t < 4000; t++) {
                s.step();
                if (s.tick > 1 && s.x3.moved[p] < 5)
                    return Math.round((s.tick - 1) / SEC);
            }
            return -1;
        },
        option: (v) => `${v} s`,
        unit: L("(giây đến lúc đầy)", "(seconds to full)"),
    },
    judge: ({ g, layout }) => {
        const r = rateOf(g, 0);
        const w = sinkOf(g, 0)?.perWindow ?? [];
        return {
            pass: r >= 3590,
            opt: r >= 3590 && (g.cost <= 36 || g.footprint <= 24),
            lines: [
                L(`Làng nhận từng phút: ${w.map((v) => big(v, true)).join(" · ")} L (cần ≥ 3 600 MỖI phút)`, `Village per minute: ${w.map((v) => big(v, false)).join(" · ")} L (need ≥ 3,600 EVERY minute)`),
                L(`Vật tư C = ${g.cost} · mặt bằng F = ${g.footprint} · ${K.countLayout(layout, KIND.TANK)} bể · ${K.countLayout(layout, KIND.PUMP)} bơm`, `Materials C = ${g.cost} · footprint F = ${g.footprint} · ${K.countLayout(layout, KIND.TANK)} tanks · ${K.countLayout(layout, KIND.PUMP)} pumps`),
            ],
        };
    },
    stars: {
        pass: L("Làng nhận ≥ 3 600 L mỗi phút suốt con triều", "Village ≥ 3,600 L in every minute of the tide"),
        opt: L("Vật tư C ≤ 36 HOẶC mặt bằng F ≤ 24 (cân nhắc ống dài và bể đệm)", "Materials C ≤ 36 OR footprint F ≤ 24 (two ends: long pipe vs buffer tanks)"),
        insight: L("Triều ròng 2 phút: dự đoán mức cấp thấp nhất của CHÍNH bố cục đang dùng", "Two-minute low-tide variant: predict YOUR layout's worst minute"),
    },
    why: ({ g, layout }) => {
        const w = sinkOf(g, 0)?.perWindow ?? [];
        const tanks = K.countLayout(layout, KIND.TANK);
        const worst = w.length ? Math.min(...w) : 0;
        if (worst < 3590)
            return L(`Vào phút ít nước nhất, làng chỉ nhận ${big(worst, true)} L. Khi cửa lấy cạn, bể mất đúng 3 600 L/phút: S(t) = S₀ − 3 600·t. Lúc bắt đầu cạn, bể cần ≥ 3 600 × (số phút cửa cạn) L. Hoặc kéo cửa lấy ra chỗ sâu hơn.`, `In the worst minute the village got only ${big(worst, false)} L. While the intake is dry the store falls by exactly 3,600 L/min: S(t) = S₀ − 3,600·t — hold ≥ 3,600 × (dry minutes) L when the dry spell starts, or move the intake deeper.`);
        return L(`Làng nhận đủ ${big(worst, true)} L mỗi phút nhờ ${tanks} bể. Khi triều phủ cửa, nước tăng (vào − ra)·t. Lúc cạn, nước giảm 3 600·t. Dung tích cần = phần thiếu LŨY KẾ lúc cạn. Cửa ở lạch sâu luôn ngập nên không cần bể.`, `A full ${big(worst, false)} L every minute with ${tanks} tanks. While the tide covers the intake the store rises (in − out)·t; dry, it falls 3,600·t — the capacity needed is the CUMULATIVE shortfall over the dry spell. A deep-channel intake never runs dry, so it needs no tank.`);
    },
    formula: { vi: "S(t) = S₀ + (vào − ra)·t · V_bể ≥ 3 600 × t_cạn", en: "S(t) = S₀ + (in − out)·t · V_tank ≥ 3,600 × t_dry" },
    hint: L("Chọn Bơm, đặt trên bờ và xoay về đất (ô SAU bơm là nước). Nối ống tới cạnh làng. Cửa ở bãi cạn chỉ hút 1 phút nên cần bể. Cầu tàu Tây Bắc chạm lạch sâu.", "Pick the Pump, place it on the shore facing inland (the tile BEHIND it is water). Pipe to the village. Flats intakes pump 1 minute only — add tanks; the north-west jetty reaches the deep channel."),
    variant2: {
        label: L("Triều ròng 2 phút", "Two-minute low tide"),
        desc: L("Triều kém: cao 1 phút · ròng 2 phút · vừa 1 phút. Cửa lưng chừng chỉ hút 2 / 4 phút.", "Weak season: high 1 min · low 2 min · mid 1 min. The mid intake pumps only 2 of 4 minutes."),
        mods: { tide: { period: 4 * MIN, levels: [3, 1, 1, 2] } },
        q: L("Triều ròng 2 phút. Bố cục của BẠN cấp ít nhất mấy L cho làng mỗi phút?", "Low tide lasts 2 minutes; YOUR layout. What does the village get in its worst minute (L)?"),
        options: opt("3600", "2400", "1200", "0"),
        answerOf: ({ g }) => K.nearestWithin(opt("3600", "2400", "1200", "0"), rateOf(g, 0), 300),
        why: {
            q: L("Vì sao bể đệm đủ lúc triều thường lại thiếu khi triều kém?", "Why does a buffer that sufficed fall short in the weak season?"),
            options: [
                { id: "a", label: "Phần thiếu lũy kế = 3 600 × số phút cạn; cạn 2 phút cần gấp đôi dung tích / Cumulative shortfall = 3,600 × dry minutes; 2 dry minutes need twice the storage" },
                { id: "b", label: "Bơm chạy chậm khi triều thấp / Pumps slow down at low tide" },
                { id: "c", label: "Bể bị rò / The tank leaks" },
            ],
            answer: "a",
        },
    },
    transfer: {
        q: L("Bài áp dụng. Trạm cần 3 600 L/phút, cửa lấy chỉ hút 2 phút trong mỗi 6 phút. Bể phải chứa ít nhất bao nhiêu?", "Transfer: another station needs 3,600 L/min; its intake runs only 2 minutes in every 6. Minimum storage?"),
        options: opt("7 200 L", "14 400 L", "21 600 L"),
        answer: "14 400 L",
    },
    deep: {
        label: L("Đường cong lũy kế và dung tích tối thiểu", "Cumulative curves & minimum storage"),
        goal: L("Lạch sâu bồi lên (đáy cao thêm 1). Triều bất thường 8 bước × 30 s: 3 · 3 · 2 · 1 · 1 · 1 · 2 · 2. Giữ ≥ 3 600 L mỗi phút với TỐI ĐA 2 bể. Dung tích cần = chênh lớn nhất giữa cầu lũy kế D(t) và cung lũy kế A(t) trong đợt cạn dài nhất (1,5 phút × 3 600 = 5 400 L), trừ lượng nước trữ trong ống.", "The deep channel silted up (bed raised to 1). Irregular tide, 8 steps × 30 s: 3 · 3 · 2 · 1 · 1 · 1 · 2 · 2. Keep ≥ 3,600 L every minute with AT MOST 2 tanks. Storage needed = the largest gap between cumulative demand D(t) and supply A(t) over the longest dry run (1.5 min × 3,600 = 5,400 L) — minus what the pipes already hold."),
        kind: "play",
        mods: { tide: { period: 4 * MIN, levels: [3, 3, 2, 1, 1, 1, 2, 2] }, terrain: [{ x0: 0, y0: 0, x1: 0, y1: 2, h: 1 }] },
        evaluate: ({ layout }) => {
            const r = K.runContract(L13, layout, "deep");
            if (!r.g)
                return { ok: false, lines: [L(`Bố cục không hợp lệ: ${r.err}`, `Invalid layout: ${r.err}`)] };
            const tanks = K.countLayout(layout, KIND.TANK);
            const w = rateOf(r.g, 0);
            return {
                ok: w >= 3590 && tanks <= 2,
                lines: [L(`Phút ít nước nhất: ${big(w, true)} L (cần ≥ 3 600) · ${tanks} bể (tối đa 2)`, `Worst minute ${big(w, false)} L (need ≥ 3,600) · ${tanks} tanks (max 2)`)],
            };
        },
        solution: L("Một cửa lưng chừng (hút 2,5 phút / 4) + 2 bể sát cửa + ống tới làng. Đợt cạn dài nhất 1,5 phút cần 5 400 L. Dùng 2 bể 4 800 L + ~20 ống × 50 L là đủ.", "One mid intake (pumps 2.5 of 4 min) + 2 tanks by the intake + pipe to the village: the longest dry run (1.5 min) needs 5,400 L; 2 tanks (4,800 L) + ~20 pipes × 50 L is enough."),
    },
    refs: [
        { id: "deep", name: L("Ống dài ra lạch sâu", "Long pipe to the deep channel"), layout: [pump(1, 1, 0), ...pipeRoute([[2, 1], [23, 1], [23, 7]])], expect: { rate: 3600, cost: 34, foot: 29, tanks: 0 } },
        { id: "mid", name: L("Cầu tàu giữa + 2 bể", "Mid jetty + 2 tanks"), layout: [pump(2, 8, 0), tank(3, 8, 2400), tank(4, 8, 2400), ...pipeRoute([[5, 8], [23, 8], [23, 7]])], expect: { rate: 3600, cost: 46, foot: 23, tanks: 2 } },
        {
            id: "flats",
            name: L("Ba cửa bãi cạn + 5 bể", "Three flats intakes + 5 tanks"),
            layout: [pump(3, 5, 0), pump(3, 6, 0), pump(3, 7, 0), tank(4, 5, 2400), tank(4, 6, 2400), tank(4, 7, 2400), tank(5, 6, 2400), tank(5, 7, 2400), ...pipeRoute([[6, 7], [23, 7]])],
            expect: { rate: 3600, cost: 86, foot: 26, tanks: 5 },
        },
    ],
    ...NO_TEXT,
};
// ═════════════════════════ MÀN 14 · Bệnh Xá Trước ═════════════════════════
const L14 = {
    id: "clinic",
    n: 14,
    island: "damvong",
    ruleset: 2,
    rs3: true,
    name: L("Bệnh Xá Trước", "The Clinic Comes First"),
    goal: L("Hai nơi lấy nước cùng một đầm. Bệnh xá cần 2 400 L/phút, KHÔNG thiếu phút nào. Làng cần 6 000 L/phút và nhận phần còn lại. Chỉ dùng cầu tàu lưng chừng (2 chỗ), bãi cạn và tối đa 2 bể. Dùng chung mạng ống thì lúc cạn, nước chia theo tỉ lệ nhu cầu và bệnh xá sẽ thiếu.", "One lagoon, two users: the clinic needs 2,400 L/min and may NEVER go short; the village wants 6,000 L/min and gets the rest. Only the mid jetties (2 spots) and the flats; at most 2 tanks. Share one network and, when water runs low, both get a share in proportion to demand — the clinic goes short."),
    band: L("Lớp 8–10 (ưu tiên, tỉ lệ)", "Grades 8–10 (priority, proportion)"),
    W: 26,
    H: 15,
    terrain: [{ x0: 0, y0: 0, x1: 25, y1: 14, h: 1 }, ...lagoon(15, 0, [{ y: 5, x0: 2 }, { y: 9, x0: 2 }]), { x0: 10, y0: 6, x1: 12, y1: 8, land: false, h: 3 }],
    tide: TIDE4,
    pre: [waterSink(24, 3, 0, 2), waterSink(24, 11, 1, 5)],
    tools: ["pipe", "pump", "tank", "valve", "sensor", "gate"],
    limits: { pump: 4, tank: 2, valve: 2 },
    splitModes: [SPLIT_MODE.RR],
    warm: 4 * MIN,
    win: MIN,
    gradeOpts: { warm: 4 * MIN, windows: 4, win: MIN, targets: [{ label: 0, item: ITEM.WATER }, { label: 1, item: ITEM.WATER }] },
    axes: ["cost", "logic"],
    predict: {
        q: L("Một bơm cấp 6 000 L/phút vào MỘT mạng ống chung. Bệnh xá cần 2 400, làng cần 6 000 (L/phút), tổng 8 400 > 6 000. Nếu không ưu tiên, mỗi phút bệnh xá nhận bao nhiêu?", "One pump feeds 6,000 L/min into ONE shared network. The clinic needs 2,400 and the village 6,000 (L/min) — 8,400 > 6,000. With no priority, how much does the clinic get per minute?"),
        options: opt("2400", "1714", "857", "0"),
        answer: "1714",
    },
    bench: {
        note: L("Bàn thử: lạch sâu → 1 bơm → ống chung → bệnh xá (2/tick) + làng (5/tick). Đo L/phút ở bệnh xá.", "Bench: deep channel → 1 pump → shared pipe → clinic (2/tick) + village (5/tick); clinic L/min"),
        run: () => {
            const s = new FactorySim(8, 5, { ruleset: 2, rs3: true });
            for (let y = 0; y < 5; y++)
                s.setTerrain(0, y, { water: true, h: 0 });
            for (const c of [pump(1, 2, 0), ...pipeRoute([[2, 2], [4, 2], [4, 1]]), ...pipeRoute([[4, 3], [4, 3]])])
                s.setup(c);
            s.setup({ k: "place", x: 5, y: 1, kind: KIND.SINK, dir: 0, p0: ITEM.WATER, p1: 0, p2: 2 });
            s.setup({ k: "place", x: 5, y: 3, kind: KIND.SINK, dir: 0, p0: ITEM.WATER, p1: 1, p2: 5 });
            const g = grade(s, { warm: 600, windows: 1, win: 1200, targets: [{ label: 0, item: ITEM.WATER }] });
            return Math.round(rateOf(g, 0));
        },
        option: (v) => K.nearestOpt(opt("2400", "1714", "857", "0"), v),
        unit: L("(L/phút tới bệnh xá)", "(L/min to the clinic)"),
    },
    judge: ({ g, layout }) => {
        const c = rateOf(g, 0);
        const v = meanOf(g, 1);
        return {
            pass: c >= 2390,
            opt: c >= 2390 && v >= 5000,
            lines: [
                L(`Bệnh xá nhận ít nhất ${big(c, true)} L một phút (cần ≥ 2 400) · làng trung bình ${big(v, true)} L/phút`, `Clinic worst minute ${big(c, false)} L (need ≥ 2,400) · village mean ${big(v, false)} L/min`),
                L(`Vật tư C = ${g.cost} · ô mạch logic ${K.countLayout(layout, KIND.SENSOR) + K.countLayout(layout, KIND.GATE)} · van ${K.countLayout(layout, KIND.VALVE)}`, `Materials C = ${g.cost} · logic blocks ${K.countLayout(layout, KIND.SENSOR) + K.countLayout(layout, KIND.GATE)} · valves ${K.countLayout(layout, KIND.VALVE)}`),
            ],
        };
    },
    stars: {
        pass: L("Bệnh xá ≥ 2 400 L mỗi phút", "Clinic ≥ 2,400 L every minute"),
        opt: L("Làng cũng đạt trung bình ≥ 5 000 L/phút (vừa ưu tiên, vừa tận dụng nước)", "And the village averages ≥ 5,000 L/min (priority without wasting water)"),
        insight: L("Biến thể triều ròng 2 phút: dự đoán mức cấp thấp nhất theo phút cho bệnh xá", "Two-minute low-tide variant: predict the clinic's worst minute in your layout"),
    },
    why: ({ g }) => {
        const c = rateOf(g, 0);
        if (c < 2390)
            return L(`Phút ít nước nhất, bệnh xá chỉ nhận ${big(c, true)} L. Khi thiếu nước, hai nơi chung mạng chia theo tỉ lệ nhu cầu (2 : 5), bệnh xá chỉ nhận 2/7. Hãy ƯU TIÊN bằng van tràn (làng chỉ lấy phần vượt ngưỡng), cửa lấy riêng hoặc mạch tắt bơm làng khi nước xuống thấp.`, `The clinic's worst minute was only ${big(c, false)} L: short of water, two users on one network share in proportion to demand (2 : 5) — the clinic gets 2/7. You need PRIORITY: an overflow valve (the village gets only what's above a threshold), a dedicated intake, or a circuit that cuts the village pump when the level is low.`);
        return L(`Bệnh xá nhận đủ ${big(c, true)} L mỗi phút, làng nhận trung bình ${big(meanOf(g, 1), true)} L. Ưu tiên = thứ tự cấp nước khi THIẾU. Nơi ưu tiên giữ riêng một phần dự trữ (≥ 2 400 × số phút cạn).`, `The clinic got ${big(c, false)} L every minute; the village averaged ${big(meanOf(g, 1), false)} L. Priority = the order of service when SHORT: the priority user keeps a reserve (≥ 2,400 × dry minutes) the other cannot touch.`);
    },
    formula: { vi: "thiếu nước: phần_i = cung × nhu_cầu_i / Σ nhu_cầu · dự trữ ưu tiên ≥ 2 400 × t_cạn", en: "shortage: share_i = supply × demand_i / Σ demand · priority reserve ≥ 2,400 × t_dry" },
    hint: L("Đặt van tràn giữa hai mạng, chọn ngưỡng (C). Nước chỉ sang mạng sau khi mạng trước vượt ngưỡng. Nối bệnh xá vào mạng TRƯỚC van.", "Overflow valve: place it between two networks and set a threshold (C) — water only crosses once the first network is above it. Put the clinic on the network BEFORE the valve."),
    variant2: {
        label: L("Triều ròng 2 phút", "Two-minute low tide"),
        desc: L("Cao 1 · ròng 2 · vừa 1 phút. Cửa lưng chừng cạn 2 phút liền.", "High 1 · low 2 · mid 1 min: the mid intakes are dry for 2 minutes."),
        mods: { tide: { period: 4 * MIN, levels: [3, 1, 1, 2] } },
        q: L("Triều ròng 2 phút. Mỗi phút, bố cục của BẠN cấp ít nhất mấy L cho bệnh xá?", "Two-minute low tide; YOUR layout. The clinic's worst minute (L)?"),
        options: opt("2400", "1800", "1200", "600"),
        answerOf: ({ g }) => K.nearestWithin(opt("2400", "1800", "1200", "600", "0"), rateOf(g, 0), 300),
        why: {
            q: L("Vì sao cạn càng lâu, bệnh xá càng cần trữ nhiều nước?", "Why must the clinic's reserve grow with the dry minutes?"),
            options: [
                { id: "a", label: "Lúc cạn chỉ còn dự trữ: cần ≥ 2 400 × số phút cạn / While dry only the reserve remains: need ≥ 2,400 × dry minutes" },
                { id: "b", label: "Van chảy chậm hơn lúc triều thấp / Valves flow slower at low tide" },
                { id: "c", label: "Làng lấy nước của bệnh xá qua van / The village pulls the clinic's water back through the valve" },
            ],
            answer: "a",
        },
    },
    transfer: {
        q: L("Bài áp dụng. Lưới thiếu điện, có bệnh viện và khu dân cư. Áp dụng cách ưu tiên ra sao?", "Transfer: a power grid runs short; a hospital and homes share it. The same idea?"),
        options: [
            { id: "shed", label: "Cắt tải theo thứ tự ưu tiên (sa thải phụ tải) / Shed load in priority order" },
            { id: "share", label: "Chia đều cho công bằng / Split evenly to be fair" },
            { id: "bigger", label: "Chỉ cần dây to hơn / Just use thicker wires" },
        ],
        answer: "shed",
    },
    deep: {
        label: L("Ưu tiên bệnh xá với một bể", "Priority service with one tank"),
        goal: L("Chỉ dùng 1 bể và 1 cửa lưng chừng (+ bãi cạn tùy ý). Bệnh xá vẫn nhận ≥ 2 400 L mỗi phút VÀ làng nhận trung bình ≥ 3 000 L/phút. Gợi ý: dự trữ R = 2 400 L đủ cho 1 phút cạn. Nước trung bình còn lại cho làng: (cung − 2 400 × 4) / 4 phút.", "Only 1 tank and 1 mid intake (+ any flats). Clinic still ≥ 2,400 L every minute AND village mean ≥ 3,000 L/min. Model hint: a priority reserve R = 2,400 L covers 1 dry minute; the rest of the cycle's supply is surplus for the village: (supply − 2,400 × 4) / 4 min."),
        kind: "play",
        mods: { limits: { tank: 1 } },
        evaluate: ({ layout }) => {
            const r = K.runContract(L14, layout, "deep");
            if (!r.g)
                return { ok: false, lines: [L(`Bố cục không hợp lệ: ${r.err}`, `Invalid layout: ${r.err}`)] };
            const c = rateOf(r.g, 0);
            const v = meanOf(r.g, 1);
            return {
                ok: c >= 2390 && v >= 3000 && K.countLayout(layout, KIND.TANK) <= 1,
                lines: [L(`Bệnh xá nhận ít nhất ${big(c, true)} L một phút · làng trung bình ${big(v, true)} L/phút (cần ≥ 2 400 và ≥ 3 000)`, `Clinic worst minute ${big(c, false)} L · village mean ${big(v, false)} L/min (need ≥ 2,400 and ≥ 3,000)`)],
            };
        },
        solution: L("Cửa lưng chừng → mạng bệnh xá có bể 2 400 L → van tràn ~85 % → làng. Khi triều cao, dẫn nước từ bãi cạn thẳng vào mạng làng.", "Mid intake → clinic network with the 2,400 L tank → overflow valve ~85 % → village; flats intakes feed the village network directly at high tide."),
    },
    refs: [
        {
            id: "valve",
            name: L("Van tràn ưu tiên", "Priority overflow valve"),
            // hai cửa lưng chừng → ống góp (3,5…9) = mạng bệnh xá (+ bể (4,4)); van (3,10) chỉ cho phần trên 85 % sang mạng làng (+ bể (5,12))
            layout: [pump(2, 5, 0), pump(2, 9, 0), ...pipeRoute([[3, 5], [3, 9]]), ...pipeRoute([[3, 4], [3, 3], [23, 3]]), tank(4, 4, 2400), valve(3, 10, 1, 85), ...pipeRoute([[3, 11], [23, 11]]), tank(5, 12, 2400)],
            expect: { cost: 84, logic: 0, tanks: 2 },
        },
        {
            id: "split",
            name: L("Hai cửa lấy riêng", "Two dedicated intakes"),
            layout: [pump(2, 5, 0), tank(3, 5, 2400), ...pipeRoute([[4, 5], [6, 5], [6, 3], [23, 3]]), pump(2, 9, 0), pump(3, 12, 0), pump(3, 13, 0), ...pipeRoute([[3, 9], [5, 9], [5, 11], [23, 11]]), ...pipeRoute([[4, 12], [4, 13]]), tank(4, 11, 2400)],
            expect: { cost: 91, logic: 0, tanks: 2 },
        },
        {
            id: "shed",
            name: L("Mạch cắt bơm làng khi mức thấp", "Circuit cuts the village pump when low"),
            layout: [
                pump(2, 5, 0),
                pump(2, 9, 0),
                ...pipeRoute([[3, 5], [3, 9]]),
                tank(4, 5, 2400),
                tank(4, 9, 2400),
                ...pipeRoute([[5, 5], [6, 5], [6, 3], [23, 3]]),
                // bơm làng (5,9) hướng Đông hút từ mạng chung; cảm biến (4,8) đọc ô sau (3,8) — mức ≥ 45 % → bật bơm qua tiếp sức (5,8)
                pump(5, 9, 0),
                sensor(4, 8, 0, SENSE.LEVEL, 45),
                gate(5, 8, 1, GATE.OR),
                ...pipeRoute([[6, 9], [6, 11], [23, 11]]),
            ],
            expect: { cost: 89, logic: 2, tanks: 2 },
        },
    ],
    ...NO_TEXT,
};
// ═════════════════════════ CAO NGUYÊN GỐM ═════════════════════════
// ═════════════════════════ MÀN 15 · Khói Lò Sấy Phôi ═════════════════════════
const L15_KILN = [14, 8];
const l15Heat = [...route([[2, 13], [9, 13]]), machine(10, 13, 0, RECIPE.BURNER), ...pipeRoute([[10, 12], [10, 9], [14, 9]]), tank(11, 12, 2400)];
const L15 = {
    id: "heatloop",
    n: 15,
    island: "caonguyen",
    ruleset: 2,
    rs3: true,
    name: L("Khói Lò Sấy Phôi", "Kiln Smoke Dries the Clay"),
    goal: L("Lò nung (khóa) cần 20 phôi/phút để làm 20 vỏ gốm/phút. Sấy đất sét ướt thành phôi bằng giàn phơi gió (12 s / phôi, không tốn nhiên liệu) hoặc buồng sấy nhiệt (3 s, 60 khí nóng / phôi). Lò đốt mảnh: 1 mảnh → 120 khí nóng. Có thể thu hồi khói lò (120 / mẻ, cổng xả bên TRÁI lò).", "The (locked) kiln needs 20 blanks/min to make 20 shells/min. Wet clay must be dried: air racks (12 s per blank, no fuel) or a heat dryer (3 s, 60 hot air per blank). Shard burner: 1 shard → 120 hot air. Kiln smoke (120 per batch, exhaust on the kiln's LEFT) can be piped back for reuse."),
    band: L("Lớp 9–12 (cân bằng năng lượng)", "Grades 9–12 (energy balance)"),
    W: 28,
    H: 16,
    terrain: [{ x0: 0, y0: 0, x1: 27, y1: 15, h: 2 }],
    pre: [
        lock(KIND.SOURCE, 1, 4, 0, ITEM.CLAY, per(20)),
        lock(KIND.SOURCE, 1, 13, 0, ITEM.SHARD, per(30)),
        lock(KIND.MACHINE, L15_KILN[0], L15_KILN[1], 0, RECIPE.KILN),
        lock(KIND.SINK, 15, 8, 0, ITEM.SHELL, 0),
    ],
    tools: ["belt", "split", "inserter", "pipe", "tank", "dryAir", "dryHot", "burner"],
    limits: { dryAir: 6, dryHot: 2, burner: 2, tank: 2 },
    splitModes: [SPLIT_MODE.RR],
    warm: 3 * MIN,
    win: MIN,
    gradeOpts: { warm: 3 * MIN, windows: 2, win: MIN, targets: [{ label: 0, item: ITEM.SHELL }] },
    axes: ["cost", "rate"],
    predict: {
        q: L("Lò chạy 5 mẻ/phút. Mỗi mẻ dùng 240 khí nóng, thải 120 qua khói. Sấy cần 20 phôi/phút × 60. Nếu thu hồi TOÀN BỘ khói, lò đốt mảnh phải cấp bao nhiêu khí nóng mỗi phút?", "The kiln runs 5 batches/min, each burning 240 hot air and exhausting 120 as smoke. Drying 20 blanks/min × 60. Reuse ALL the smoke: how much hot air must the burners supply per minute?"),
        options: opt("1200", "1800", "2400", "3000"),
        answer: "1800",
    },
    bench: {
        note: L("Bàn thử: chạy lại từ đầu với bố cục mẫu thu hồi khói. Đo mảnh đốt/phút × 120.", "Bench: the smoke-recovery reference run cold; shards burned/min × 120"),
        run: () => {
            const g = K.runContract(L15, L15_REC).g;
            const n = g.sinks[0]?.perWindow.length ?? 1;
            const shells = sinkOf(g, 0)?.count ?? 0;
            return Math.round((heatPerShell(g) * shells) / n / 100) * 100;
        },
        option: (v) => K.nearestOpt(opt("1200", "1800", "2400", "3000"), v),
        unit: L("(khí nóng / phút từ lò đốt)", "(hot air / min from burners)"),
    },
    judge: ({ g }) => {
        const r = rateOf(g, 0);
        const f = fuelPerShell(g);
        return {
            pass: r >= 19.9,
            opt: r >= 19.9 && f <= 0.8 && g.cost <= 90,
            lines: [
                L(`Bến ${fmtVi(r)} vỏ/phút (cần ≥ 20) · nhiên liệu ${Number.isFinite(f) ? fmtVi(f) : "—"} mảnh / vỏ`, `Dock ${fmt(r)} shells/min (need ≥ 20) · fuel ${Number.isFinite(f) ? fmt(f) : "—"} shards / shell`),
                L(`Vật tư C = ${g.cost} · mặt bằng F = ${g.footprint}`, `Materials C = ${g.cost} · footprint F = ${g.footprint}`),
            ],
        };
    },
    stars: {
        pass: L("Bến ≥ 20 vỏ gốm/phút", "Dock ≥ 20 shells/min"),
        opt: L("Nhiên liệu ≤ 0,8 mảnh / vỏ VÀ vật tư C ≤ 90", "Fuel ≤ 0.8 shards / shell AND materials C ≤ 90"),
        insight: L("Biến thể đất sét 10/phút: dự đoán nhiên liệu / vỏ theo bố cục. Lò có kịp nguội không?", "Clay 10/min variant: predict your layout's fuel per shell (does the kiln cool down?)"),
    },
    why: ({ g }) => {
        const f = fuelPerShell(g);
        if (rateOf(g, 0) < 19.9)
            return L(`Bến nhận ${fmtVi(rateOf(g, 0))} vỏ/phút. Lò cần 20 phôi/phút VÀ 240 khí nóng mỗi mẻ trong MỘT mạng ống kề lò (ống chứa 50 / ô, mạng chứa dưới 240 thì lò không đủ nhiên liệu, mẻ nguội cần 480).`, `Dock ${fmt(rateOf(g, 0))} shells/min: the kiln needs 20 blanks/min AND 240 hot air per batch in ONE pipe network touching it (pipes hold 50 per tile — a network under 240 never fuels a batch; a cold batch needs 480).`);
        return L(`Nhiên liệu ${fmtVi(f)} mảnh / vỏ = (nhiệt lò 240 + nhiệt sấy 4 × 60 − khói thu hồi) ÷ 120 ÷ 4 cho mỗi mẻ. Không thu hồi: 480 / 4 / 120 = 1. Thu hết khói: 360 → 0,75. Phơi gió: chỉ cần nhiệt lò → 0,5 nhưng cần 4 giàn.`, `Fuel ${fmt(f)} shards / shell = (kiln 240 + drying 4 × 60 − recovered smoke) ÷ 120 ÷ 4 per batch. No recovery: 480 / 4 / 120 = 1; all smoke reused: 360 → 0.75; air racks: kiln heat only → 0.5 but four racks.`);
    },
    formula: { vi: "Q_cấp = Q_lò + Q_sấy − Q_thu_hồi = 240 + 240 − 120 (mỗi mẻ 4 vỏ)", en: "Q_supply = Q_kiln + Q_dryer − Q_recovered = 240 + 240 − 120 (per batch of 4 shells)" },
    hint: L("Nối lò nung với mạng ống chứa ≥ 480 khí nóng (thêm bể), cho ống chạm cạnh lò. Lò đốt mảnh xả khí nóng qua cổng bên TRÁI. Để thu hồi khói, nối cổng xả LÒ NUNG (phía Bắc) vào mạng của buồng sấy.", "The kiln needs a pipe network touching it that holds ≥ 480 hot air (add a tank). A shard burner pushes hot air out of its LEFT side. Pipe the KILN's exhaust (north side) into the dryer's network to recover smoke."),
    variant2: {
        label: L("Đất sét 10/phút", "Clay 10/min"),
        desc: L("Mỏ đất sét chỉ cấp 10/phút. Lò đợi 24 s mới đủ một mẻ. Rảnh quá 6 s là nguội.", "The clay pit gives only 10/min: the kiln waits 24 s per batch — idle over 6 s means cold."),
        mods: { params: [{ k: "param", x: 1, y: 4, p1: per(10) }] },
        q: L("Đất sét 10/phút. Bố cục của BẠN tốn bao nhiêu mảnh / vỏ?", "Clay 10/min; YOUR layout. Fuel per shell (shards / shell)?"),
        options: opt("0,5", "0,75", "1", "1,25", "1,5"),
        answerOf: ({ g }) => K.nearestWithin(opt("0,5", "0,75", "1", "1,25", "1,5"), fuelPerShell(g), 0.13),
        why: {
            q: L("Vì sao tốn thêm nhiên liệu / vỏ khi đất sét về chậm?", "Why does fuel per shell rise when clay arrives slowly?"),
            options: [
                { id: "a", label: "Lò rảnh > 6 s giữa các mẻ → nguội → mỗi mẻ thêm 240 khí nóng làm nóng lại / Idle > 6 s between batches → cold → +240 hot air per batch to reheat" },
                { id: "b", label: "Buồng sấy cần nhiều nhiệt hơn khi chậm / The dryer needs more heat when slow" },
                { id: "c", label: "Khói thu hồi ít hơn vì ống nguội / Less smoke is recovered because pipes cool" },
            ],
            answer: "a",
        },
    },
    transfer: {
        q: L("Bài áp dụng. Nhà máy xi măng lấy khí thải lò quay để sấy nguyên liệu. Đại lượng nào giảm?", "Transfer: a cement plant uses kiln exhaust to dry raw meal. What goes down?"),
        options: [
            { id: "fuel", label: "Nhiên liệu trên mỗi tấn sản phẩm / Fuel per tonne of product" },
            { id: "out", label: "Sản lượng lò / Kiln output" },
            { id: "temp", label: "Nhiệt độ lò / Kiln temperature" },
        ],
        answer: "fuel",
    },
    deep: {
        label: L("Cân bằng năng lượng: kiểm chứng bằng mô phỏng", "Energy balance: verified by simulation"),
        goal: L("Tính cân bằng năng lượng mỗi mẻ (4 vỏ) để trả lời ba câu. Mô phỏng CHÍNH bố cục đang dùng với đất sét 20/phút. Kiểm tra số mảnh / vỏ đo được có khớp mô hình trong sai số ±0,05 không.", "Answer three questions from the per-batch energy balance (4 shells); the simulation runs YOUR layout at clay 20/min and checks the measured shards / shell matches your model (±0.05)."),
        kind: "quiz",
        quiz: [
            { id: "q1", q: L("Sấy nhiệt, không thu khói: mảnh / vỏ?", "No smoke recovery, heat drying: shards / shell?"), options: opt("0,5", "0,75", "1", "1,5") },
            { id: "q2", q: L("Sấy nhiệt, thu hết khói: mảnh / vỏ?", "All smoke recovered, heat drying: shards / shell?"), options: opt("0,5", "0,75", "1", "1,5") },
            { id: "q3", q: L("Mô hình cho bố cục CỦA BẠN: mảnh / vỏ?", "YOUR layout by the model: shards / shell?"), options: opt("0,25", "0,5", "0,75", "1") },
        ],
        evaluate: ({ layout, answers }) => {
            const r = K.runContract(L15, layout);
            const f = r.g ? fuelPerShell(r.g) : Infinity;
            const a3 = parseFloat((answers?.q3 ?? "").replace(",", "."));
            const ok = answers?.q1 === "1" && answers?.q2 === "0,75" && Number.isFinite(f) && Math.abs(a3 - f) <= 0.05 + 1e-9 && !!r.g && rateOf(r.g, 0) >= 19.9;
            return {
                ok,
                lines: [
                    L(`Đo được ${Number.isFinite(f) ? fmtVi(f) : "—"} mảnh / vỏ · dự đoán ${answers?.q3 ?? "—"}`, `Simulation measured your layout: ${Number.isFinite(f) ? fmt(f) : "—"} shards / shell · you predicted ${answers?.q3 ?? "—"}`),
                    L("Sấy nhiệt: (240 + 240 − khói thu hồi) / 480 mảnh / vỏ. Phơi gió thì bỏ phần 240 cho sấy.", "Model: (240 + 240 − recovered smoke) / 480 shards / shell with heat drying; air racks drop the 240 drying term."),
                ],
            };
        },
    },
    refs: [],
    ...NO_TEXT,
};
/** thu hồi khói: sấy nhiệt + ống từ cổng xả lò (Bắc) vòng qua bến vào mạng nhiệt */
const L15_REC = [...route([[2, 4], [9, 4], [9, 8]], 0), machine(10, 8, 0, RECIPE.DRY_HOT), ...route([[11, 8], [13, 8]]), ...l15Heat, ...pipeRoute([[14, 7], [16, 7], [16, 9], [15, 9]])];
L15.refs = [
    {
        id: "air",
        name: L("Bốn giàn phơi gió", "Four air racks"),
        layout: [
            ...route([[2, 4], [10, 4]]),
            ...[4, 6, 8, 10].flatMap((x) => [ins(x, 5, 1), machine(x, 6, 1, RECIPE.DRY_AIR)]),
            ...route([[4, 7], [12, 7], [12, 8], [13, 8]], 0),
            ...l15Heat,
        ],
        expect: { rate: 20, cost: 126, foot: 46 },
    },
    { id: "hot", name: L("Buồng sấy nhiệt, khói xả trời", "Heat dryer, smoke vented"), layout: [...route([[2, 4], [9, 4], [9, 8]], 0), machine(10, 8, 0, RECIPE.DRY_HOT), ...route([[11, 8], [13, 8]]), ...l15Heat], expect: { rate: 20, cost: 65, foot: 34 } },
    { id: "recover", name: L("Buồng sấy nhiệt + thu hồi khói", "Heat dryer + smoke recovery"), layout: L15_REC, expect: { rate: 20, cost: 71, foot: 40 } },
];
// ═════════════════════════ MÀN 16 · Mẻ Đầy, Lò Ấm ═════════════════════════
const L16_SRC = [1, 7];
/** ngưỡng chi phí bài Sâu màn 16 (khí nóng / vỏ + 2 × P95 giây) */
const L16_DEEP = 148;
/** trọng số thời gian chờ trong chi phí bài Sâu màn 16 (khí nóng / giây P95) */
const L16_W = 0.5;
const l16Fuel = (g) => heatPerShell(g);
const L16 = {
    id: "batch",
    n: 16,
    island: "caonguyen",
    ruleset: 2,
    rs3: true,
    name: L("Mẻ Đầy, Lò Ấm", "Full Batches, Warm Kiln"),
    goal: L("Phôi về 6/phút. Lò nung (khóa) dùng 4 phôi mỗi mẻ. Lò ẤM tốn 240 khí nóng / mẻ, lò NGUỘI (rảnh > 6 s) tốn 480 và nung lâu gấp đôi. Nạp thẳng thì mẻ nào cũng nguội. Gom phôi thành lô lớn rồi nạp dồn để nung liên tiếp. Giữ đủ 6 vỏ/phút.", "Blanks arrive at 6/min. The (locked) kiln runs batches of 4: WARM it burns 240 hot air per batch, COLD (idle > 6 s) 480 and twice as long. Fed directly, every batch is cold. Gather blanks into a big batch and load it at once so batches run back to back — still 6 shells/min."),
    band: L("Lớp 10–12 · đại học năm 1 (kích thước lô)", "Grades 10–12 · first-year university (lot sizing)"),
    W: 26,
    H: 15,
    terrain: [{ x0: 0, y0: 0, x1: 25, y1: 14, h: 2 }],
    pre: [
        lock(KIND.SOURCE, L16_SRC[0], L16_SRC[1], 0, ITEM.BLANK, per(6)),
        lock(KIND.MACHINE, 16, 7, 0, RECIPE.KILN),
        lock(KIND.SINK, 17, 7, 0, ITEM.SHELL, 0),
        lock(KIND.TANK, 16, 8, 0, 2400),
        lock(KIND.PIPE, 16, 9, 0),
        lock(KIND.MACHINE, 16, 10, 0, RECIPE.BURNER),
        lock(KIND.SOURCE, 14, 10, 0, ITEM.SHARD, per(30)),
        lock(KIND.BELT, 15, 10, 0),
    ],
    tools: ["belt", "chest", "inserter", "sensor", "gate"],
    limits: { chest: 2, inserter: 2 },
    splitModes: [SPLIT_MODE.RR],
    warm: 4 * MIN,
    win: 4 * MIN,
    gradeOpts: { warm: 4 * MIN, windows: 2, win: 4 * MIN, targets: [{ label: 0, item: ITEM.SHELL }] },
    axes: ["p95", "cost"],
    predict: {
        q: L("Phôi về 6/phút và vào THẲNG lò. Gom đủ 4 phôi mất 40 s, lò rảnh > 6 s nên mẻ nào cũng nguội (480 khí nóng). Mỗi vỏ tốn bao nhiêu khí nóng?", "Blanks at 6/min go STRAIGHT in: 4 blanks take 40 s to gather, the kiln idles > 6 s so every batch is cold (480 hot air). Hot air per shell?"),
        options: opt("60", "90", "120", "240"),
        answer: "120",
    },
    bench: {
        note: L("Bàn thử: băng thẳng nguồn → lò. Đo khí nóng (mảnh × 120) / vỏ.", "Bench: straight belt source → kiln; hot air (shards × 120) / shell"),
        run: () => Math.round(l16Fuel(K.runContract(L16, route([[2, 7], [15, 7]])).g)),
        option: (v) => K.nearestOpt(opt("60", "90", "120", "240"), v),
        unit: L("(khí nóng / vỏ)", "(hot air / shell)"),
    },
    judge: ({ g }) => {
        const r = rateOf(g, 0);
        const f = l16Fuel(g);
        const p = g.latency.p95 === null ? null : g.latency.p95 / SEC;
        return {
            pass: r >= 5.9,
            opt: r >= 5.9 && f <= 96,
            lines: [
                L(`Bến ${fmtVi(r)} vỏ/phút (cần ≥ 6) · khí nóng ${Number.isFinite(f) ? Math.round(f) : "—"} / vỏ (= ${Number.isFinite(f) ? fmtVi(f / 120) : "—"} mảnh)`, `Dock ${fmt(r)} shells/min (need ≥ 6) · hot air ${Number.isFinite(f) ? Math.round(f) : "—"} / shell (= ${Number.isFinite(f) ? fmt(f / 120) : "—"} shards)`),
                L(`Độ trễ P95 ${p === null ? "—" : fmtVi(p) + " s"} · vật tư C = ${g.cost}`, `Delivery P95 ${p === null ? "—" : fmt(p) + " s"} · materials C = ${g.cost}`),
            ],
        };
    },
    stars: {
        pass: L("Bến đạt trung bình ≥ 6 vỏ/phút mỗi 4 phút", "Dock ≥ 6 shells/min (averaged over each 4 minutes)"),
        opt: L("Khí nóng ≤ 96 / vỏ (≤ 0,8 mảnh), nung liên tục", "Hot air ≤ 96 / shell (≤ 0.8 shards) — batches back to back"),
        insight: L("Biến thể phôi 16/phút: dự đoán khí nóng / vỏ theo bố cục. Gom mẻ còn lợi không?", "Blanks 16/min variant: predict your layout's hot air / shell — does batching still pay?"),
    },
    why: ({ g }) => {
        const f = l16Fuel(g);
        const p = g.latency.p95 === null ? 0 : g.latency.p95 / SEC;
        return L(`Khí nóng ${Number.isFinite(f) ? Math.round(f) : "—"} / vỏ, P95 ${fmtVi(p)} s. Gom lô n phôi (n chia hết cho 4), chỉ mẻ đầu nguội → (480 + 240 × (n/4 − 1)) / n. n = 4 → 120, n = 8 → 90, n = 12 → 80. Lô càng lớn, càng lâu đủ phôi (nhiên liệu ↔ thời gian chờ).`, `Hot air ${Number.isFinite(f) ? Math.round(f) : "—"} / shell, P95 ${fmt(p)} s. Batch n blanks (n a multiple of 4): only the first sub-batch is cold → (480 + 240 × (n/4 − 1)) / n. n = 4 → 120, n = 8 → 90, n = 12 → 80 — but blanks wait for the batch: delivery time grows with n (fuel ↔ waiting trade-off).`);
    },
    formula: { vi: "nhiên_liệu / vỏ = (480 + 240·(n/4 − 1)) / n", en: "fuel / shell = (480 + 240·(n/4 − 1)) / n" },
    hint: L("Đặt TAY GẮP ở lối ra để kho giữ phôi (kho không tự đẩy hàng vào tay). Đặt cảm biến GOM MẺ sát kho (bấm C để đổi đại lượng). Tín hiệu bật khi kho ≥ ngưỡng và giữ đến khi kho rỗng. Dùng cổng OR để nối tín hiệu tới tay gắp.", "A buffer holds blanks if its exit is an INSERTER (buffers don't push into inserters). Put a BATCH sensor (C cycles the quantity) next to the buffer: on at ≥ threshold, held until empty. Carry the signal to the inserter with OR gates as wire."),
    variant2: {
        label: L("Phôi 16/phút", "Blanks 16/min"),
        desc: L("Phôi về nhanh gấp đôi. Nạp thẳng, lò chỉ nghỉ 3 s giữa các mẻ nên vẫn ấm.", "Blanks arrive twice as fast: fed directly the kiln idles only 3 s between batches — still warm."),
        mods: { params: [{ k: "param", x: L16_SRC[0], y: L16_SRC[1], p1: per(16) }] },
        q: L("Phôi 16/phút. Bố cục của BẠN: khí nóng / vỏ?", "Blanks 16/min; YOUR layout. Hot air / shell?"),
        options: opt("60", "75", "90", "120"),
        answerOf: ({ g }) => K.nearestWithin(opt("60", "75", "80", "90", "120"), l16Fuel(g), 8),
        why: {
            q: L("Vì sao ở 16/phút, gom mẻ có thể TỐN hơn nạp thẳng?", "Why can batching cost MORE than direct feeding at 16/min?"),
            options: [
                { id: "a", label: "Đưa thẳng: lò rảnh 3 s < 6 s nên luôn ấm (60 / vỏ); gom mẻ tạo khoảng nghỉ làm lò nguội / Direct: 3 s idle < 6 s keeps it warm (60 / shell); batching creates pauses that cool it" },
                { id: "b", label: "Kho làm phôi nguội / The buffer cools the blanks" },
                { id: "c", label: "Tay gắp tốn khí nóng / Inserters burn hot air" },
            ],
            answer: "a",
        },
    },
    transfer: {
        q: L("Bài áp dụng. Máy in tốn giấy chạy thử mỗi lần bật. Đơn 1 tờ đến đều. Làm sao bớt lãng phí giấy?", "Transfer: a press wastes setup sheets every start-up. One-sheet orders trickle in. How to cut waste?"),
        options: [
            { id: "batch", label: "Gom đơn rồi in theo lô (đổi lại khách chờ lâu hơn) / Batch orders (customers wait longer)" },
            { id: "fast", label: "In nhanh hơn / Print faster" },
            { id: "more", label: "Mua thêm máy in / Buy more presses" },
        ],
        answer: "batch",
    },
    deep: {
        label: L("Kích thước lô tối ưu (EOQ): nhiên liệu ↔ thời gian chờ", "Optimal lot size (EOQ): fuel ↔ waiting"),
        goal: L(`Chi phí mỗi vỏ = khí nóng / vỏ + ${fmtVi(L16_W)} × P95 (giây). Nhiên liệu (480 + 240(n/4 − 1))/n giảm khi n tăng. Thời gian chờ ≈ n / λ lại tăng. Lô tối ưu nằm ở GIỮA (lô kinh tế). Đạt chi phí ≤ ${L16_DEEP} (nạp thẳng ≈ 120 + ${fmtVi(L16_W)} × 68 ≈ 154, lô quá lớn lại đắt hơn).`, `Cost per shell = hot air / shell + ${fmt(L16_W)} × P95 (seconds). Model: fuel (480 + 240(n/4 − 1))/n falls with n, waiting ≈ n / λ grows with n — the optimum is IN BETWEEN (economic lot). Reach cost ≤ ${L16_DEEP} (direct ≈ 120 + ${fmt(L16_W)} × 68 ≈ 154; too big a lot costs more again).`),
        kind: "play",
        evaluate: ({ layout }) => {
            const r = K.runContract(L16, layout);
            if (!r.g)
                return { ok: false, lines: [L(`Bố cục không hợp lệ: ${r.err}`, `Invalid layout: ${r.err}`)] };
            const f = l16Fuel(r.g);
            const p = r.g.latency.p95 === null ? Infinity : r.g.latency.p95 / SEC;
            const cost = f + L16_W * p;
            return {
                ok: rateOf(r.g, 0) >= 5.9 && cost <= L16_DEEP,
                lines: [L(`Chi phí ${Number.isFinite(cost) ? Math.round(cost) : "—"} = khí nóng ${Math.round(f)} + ${fmtVi(L16_W)} × P95 ${fmtVi(p)} s (cần ≤ ${L16_DEEP})`, `Cost ${Number.isFinite(cost) ? Math.round(cost) : "—"} = hot air ${Math.round(f)} + ${fmt(L16_W)} × P95 ${fmt(p)} s (need ≤ ${L16_DEEP})`)],
            };
        },
    },
    refs: [
        { id: "direct", name: L("Băng thẳng vào lò", "Straight belt to the kiln"), layout: route([[2, 7], [15, 7]]), expect: { rate: 6, cost: 14, logic: 0 } },
        {
            id: "chest8",
            name: L("Kho + tay gắp + cảm biến gom mẻ 8", "Buffer + inserter + batch-8 sensor"),
            layout: [
                ...route([[2, 7], [9, 7]]),
                place(10, 7, KIND.CHEST, 0, 24),
                ins(11, 7, 0),
                ...route([[12, 7], [15, 7]]),
                sensor(10, 6, 3, SENSE.BATCH, 8),
                gate(10, 5, 0, GATE.OR),
                gate(11, 5, 1, GATE.OR),
                gate(11, 6, 1, GATE.OR),
            ],
            expect: { rate: 6, cost: 36, logic: 4 },
        },
        {
            id: "belt12",
            name: L("Băng làm kho + gom mẻ 12", "Belt as buffer + batch-12"),
            layout: [
                ...route([[2, 7], [9, 7]]),
                ins(10, 7, 0),
                ...route([[11, 7], [15, 7]]),
                sensor(9, 6, 3, SENSE.BATCH, 12),
                gate(9, 5, 0, GATE.OR),
                gate(10, 5, 1, GATE.OR),
                gate(10, 6, 1, GATE.OR),
            ],
            expect: { cost: 27, logic: 4 },
        },
    ],
    ...NO_TEXT,
};
// ═════════════════════════ BÃI DẤU TÍCH ═════════════════════════
// ═════════════════════════ MÀN 17 · Mảnh Không Bỏ Đi ═════════════════════════
const L17_SRC = [1, 7];
const l17Plates = route([[11, 7], [24, 7], [24, 4]], 0);
const L17 = {
    id: "coproduct",
    n: 17,
    island: "dautich",
    ruleset: 2,
    rs3: true,
    name: L("Mảnh Không Bỏ Đi", "No Shard Left Behind"),
    goal: L("Vỏ gốm tháo dỡ về 20/phút. Máy tách: 2 vỏ → 1 tấm (mặt trước) + 1 mảnh (mặt phải). Mảnh tắc thì máy dừng. Đưa mảnh ra bến thải cho 10 tấm/phút. Máy tái chế: 3 mảnh + 40 L nước → 1 vỏ. Khép vòng để đạt 12 tấm/phút và không đổ bỏ gì.", "Salvaged shells arrive at 20/min. Cracker: 2 shells → 1 plate (front) + 1 shard (right) — if shards can't leave, it stops. Dumping shards at the waste dock gives 10 plates/min. Recycler: 3 shards + 40 L water → 1 shell. Close the loop to reach 12 plates/min with nothing dumped."),
    band: L("Lớp 9–12 (cân bằng vật chất, phương trình)", "Grades 9–12 (mass balance, equations)"),
    W: 28,
    H: 16,
    terrain: [{ x0: 0, y0: 0, x1: 27, y1: 15, h: 1 }, { x0: 0, y0: 15, x1: 27, y1: 15, water: true, h: 0 }],
    pre: [lock(KIND.SOURCE, L17_SRC[0], L17_SRC[1], 0, ITEM.SHELL, per(20)), lock(KIND.SINK, 25, 4, 0, ITEM.PLATE, 0), lock(KIND.SINK, 25, 11, 0, ITEM.SHARD, 9)],
    tools: ["belt", "split", "inserter", "filterInserter", "crack", "recycle", "pipe", "pump"],
    limits: { crack: 2, recycle: 2, pump: 2 },
    splitModes: [SPLIT_MODE.RR, SPLIT_MODE.PRIORITY, SPLIT_MODE.FILTER],
    filterItems: [ITEM.SHELL, ITEM.SHARD, ITEM.PLATE],
    warm: 3 * MIN,
    win: MIN,
    gradeOpts: { warm: 3 * MIN, windows: 2, win: MIN, targets: [{ label: 0, item: ITEM.PLATE }, { label: 9, item: ITEM.SHARD }] },
    axes: ["waste", "cost"],
    predict: {
        q: L("Cấp 20 vỏ/phút cho máy tách (2 vỏ → 1 tấm + 1 mảnh). Bỏ mảnh thì được bao nhiêu tấm/phút? Nếu tái chế hết mảnh (3 mảnh → 1 vỏ) rồi đưa vỏ về máy tách thì sao?", "20 shells/min through the cracker (2 shells → 1 plate + 1 shard). Without recycling: plates/min? Recycling every shard (3 shards → 1 shell) back into the cracker: plates/min?"),
        options: opt("10/12", "10/13", "10/15", "20/24"),
        answer: "10/12",
    },
    bench: {
        note: L("Bàn thử: chạy lại từ đầu hai bố cục mẫu (đổ bỏ / khép vòng)", "Bench: the two reference layouts (dump / closed loop) run cold"),
        run: () => {
            const a = rateOf(K.runContract(L17, L17_DUMP).g, 0);
            const b = rateOf(K.runContract(L17, L17_LOOP).g, 0);
            return Math.round(a) * 1000 + Math.round(b);
        },
        option: (v) => `${Math.floor(v / 1000)}/${v % 1000}`,
        unit: L("(tấm/phút: đổ bỏ / khép vòng)", "(plates/min: dump / closed loop)"),
    },
    judge: ({ g }) => {
        const p = rateOf(g, 0);
        const w = meanOf(g, 9);
        return {
            pass: p >= 9.9,
            opt: p >= 11.8 && w <= 0.1,
            lines: [
                L(`Tấm ${fmtVi(p)}/phút (cần ≥ 10) · đổ bỏ ${fmtVi(w)} mảnh/phút`, `Plates ${fmt(p)}/min (need ≥ 10) · dumped ${fmt(w)} shards/min`),
                L(`Vật tư C = ${g.cost} · mặt bằng F = ${g.footprint}`, `Materials C = ${g.cost} · footprint F = ${g.footprint}`),
            ],
        };
    },
    stars: {
        pass: L("≥ 10 tấm/phút", "≥ 10 plates/min"),
        opt: L("≥ 12 tấm/phút và không đổ bỏ mảnh nào", "≥ 12 plates/min and no shard dumped"),
        insight: L("Biến thể vỏ 30/phút: dự đoán tấm/phút theo bố cục (máy tách tối đa 15 mẻ/phút)", "Shells 30/min variant: predict your layout's plates/min (a cracker tops out at 15 batches/min)"),
    },
    why: ({ g }) => {
        const p = rateOf(g, 0);
        if (p < 9.9)
            return L(`Chỉ có ${fmtVi(p)} tấm/phút. Máy tách giữ tối đa 2 mảnh. Mảnh tắc thì máy dừng, tấm cũng không ra. Dẫn mảnh về bến thải hoặc máy tái chế.`, `Only ${fmt(p)} plates/min: the cracker holds at most 2 shards — with no exit for shards it stops (the co-product blocks the main product). Lead shards to the waste dock or into a recycler.`);
        return L(`${fmtVi(p)} tấm/phút. Đặt C = số mẻ tách / phút. Số mảnh = C, vỏ tái chế = C/3. Vậy C = (20 + C/3)/2 → C = 12. Bỏ mảnh thì C = 20/2 = 10 và thải 10 mảnh / phút.`, `${fmt(p)} plates/min. Balance: let C = cracks / min; shards = C; recycled shells = C/3; C = (20 + C/3)/2 → C = 12. Without recycling: C = 20/2 = 10 and 10 shards / min dumped.`);
    },
    formula: "C = (S + C/3) / 2 → C = 0,6·S",
    hint: L("Mảnh ra ở mặt PHẢI máy tách. Cấp nước cho máy tái chế: đặt bơm trên bờ Nam, xoay mặt vào đất rồi dẫn ống tới cạnh máy. Nạp vỏ tái chế từ bên hông băng chở vỏ.", "Shards leave from the cracker's RIGHT side. The recycler needs water: a pump on the south shore facing inland, pipe to the machine. Merge recycled shells into the shell belt by side-loading."),
    variant2: {
        label: L("Vỏ 30/phút", "Shells 30/min"),
        desc: L("Lô tháo dỡ lớn, vỏ về 30/phút. Một máy tách chạy tối đa 15 mẻ/phút (30 vỏ).", "A big salvage lot: 30 shells/min. One cracker tops out at 15 batches/min (30 shells)."),
        mods: { params: [{ k: "param", x: L17_SRC[0], y: L17_SRC[1], p1: per(30) }] },
        q: L("Vỏ 30/phút. Bố cục của BẠN: tấm/phút?", "Shells 30/min; YOUR layout. Plates/min?"),
        options: opt("15", "18", "20"),
        answerOf: ({ g }) => K.nearestWithin(opt("15", "18", "20"), rateOf(g, 0), 1.4),
        why: {
            q: L("Vì sao khép vòng với MỘT máy tách vẫn không đạt 18?", "Why can't a closed loop with ONE cracker reach 18?"),
            options: [
                { id: "a", label: "Máy tách đã đầy 15 mẻ/phút; vỏ tái chế chỉ chen chỗ vỏ mới / The cracker is full at 15/min; recycled shells just displace new ones" },
                { id: "b", label: "Máy tái chế quá chậm / The recycler is too slow" },
                { id: "c", label: "Thiếu nước / Not enough water" },
            ],
            answer: "a",
        },
    },
    transfer: {
        q: L("Bài áp dụng. Lọc dầu cho xăng + phần nặng. Cracking phần nặng cho thêm xăng. Lợi ích chính là gì?", "Transfer: a refinery splits crude into petrol + heavy oil; cracking the heavy oil yields more petrol. Main benefit?"),
        options: [
            { id: "yield", label: "Tăng hiệu suất sản phẩm chính trên cùng nguyên liệu / More main product from the same feed" },
            { id: "speed", label: "Chạy nhanh hơn / Runs faster" },
            { id: "less", label: "Ít máy hơn / Fewer machines" },
        ],
        answer: "yield",
    },
    deep: {
        label: L("Cân bằng vật chất có vòng hồi lưu", "Mass balance with a recycle loop"),
        goal: L("Với tỉ lệ tái chế k mảnh → 1 vỏ, số mẻ tách C = S / (2 − 1/k). Trả lời rồi chạy mô phỏng để kiểm tra bố cục ở S = 20. Cần đạt tỉ lệ tấm / vỏ vào ≥ 0,59.", "With a recycle ratio of k shards → 1 shell, cracks C = S / (2 − 1/k). Answer, then the simulation checks your layout at S = 20: plates / shells in ≥ 0.59."),
        kind: "quiz",
        quiz: [
            { id: "k3", q: L("k = 3: tấm / vỏ vào?", "k = 3: plates / shells in?"), options: opt("0,5", "0,6", "0,67", "0,75") },
            { id: "k2", q: L("k = 2: tấm / vỏ vào?", "k = 2: plates / shells in?"), options: opt("0,5", "0,6", "0,67", "0,75") },
            { id: "k1", q: L("k = 1 (1 mảnh → 1 vỏ): tấm / vỏ vào?", "k = 1 (1 shard → 1 shell): plates / shells in?"), options: opt("0,5", "0,67", "1", "2") },
        ],
        evaluate: ({ layout, answers }) => {
            const r = K.runContract(L17, layout);
            const y = r.g ? rateOf(r.g, 0) / 20 : 0;
            const ok = answers?.k3 === "0,6" && answers?.k2 === "0,67" && answers?.k1 === "1" && y >= 0.59;
            return {
                ok,
                lines: [L(`Đo được ${fmtVi(y)} tấm / vỏ vào (cần ≥ 0,59)`, `Your layout: ${fmt(y)} plates / shell in (need ≥ 0.59)`), L("C = S/(2 − 1/k): k = 3 → 0,6S; k = 2 → ⅔S; k = 1 → S (vòng kín hoàn toàn).", "C = S/(2 − 1/k): k = 3 → 0.6S; k = 2 → ⅔S; k = 1 → S (a perfect loop).")],
            };
        },
    },
    refs: [],
    ...NO_TEXT,
};
const L17_DUMP = [...route([[2, 7], [9, 7]]), machine(10, 7, 0, RECIPE.CRACK), ...l17Plates, ...route([[10, 8], [10, 11], [24, 11]], 0)];
/** vòng: mảnh (10,8) ↓ → (10,10) ← → máy tái chế (8,10) hướng Bắc → vỏ ↑ nạp cạnh vào băng vỏ (8,7); nước: bơm (8,14) ↑ ống (8,11…13) */
const L17_LOOP = [
    ...route([[2, 7], [9, 7]]),
    machine(10, 7, 0, RECIPE.CRACK),
    ...l17Plates,
    ...route([[10, 8], [10, 10], [9, 10]], 2),
    machine(8, 10, 3, RECIPE.RECYCLE),
    ...route([[8, 9], [8, 8]], 3),
    pump(8, 14, 3),
    ...pipeRoute([[8, 13], [8, 11]]),
];
L17.refs = [
    { id: "dump", name: L("Đổ mảnh ra bến thải", "Dump shards at the waste dock"), layout: L17_DUMP, expect: { waste: 10, cost: 55, foot: 44 } },
    { id: "loop", name: L("Khép vòng về máy tách", "Close the loop into the cracker"), layout: L17_LOOP, expect: { waste: 0, cost: 64, foot: 37 } },
    {
        id: "two",
        name: L("Máy tách thứ hai cho vỏ tái chế", "A second cracker for recycled shells"),
        layout: [
            ...route([[2, 7], [9, 7]]),
            machine(10, 7, 0, RECIPE.CRACK),
            ...l17Plates,
            ...route([[10, 8], [10, 9]], 1),
            machine(10, 10, 0, RECIPE.RECYCLE),
            belt(11, 10, 0),
            machine(12, 10, 0, RECIPE.CRACK),
            ...route([[13, 10], [20, 10], [20, 8]], 3),
            ...route([[12, 11], [10, 11]], 3),
            pump(9, 14, 3),
            ...pipeRoute([[9, 13], [9, 10]]),
        ],
        expect: { waste: 0, cost: 87, foot: 49 },
    },
];
// ═════════════════════════ MÀN 18 · Lô Hàng Lẫn ═════════════════════════
/** lịch lô 2 phút: phút đầu "lô vỏ" (vỏ mỗi 3 s), phút sau "lô vụn" (mảnh mỗi 5 s, vỏ thưa); kiện rác đều mỗi 10 s */
const every = (from, step, n) => Array.from({ length: n }, (_, i) => from + i * step);
const L18_SCHED = [
    { period: 2 * MIN, phases: [...every(7, 60, 20), ...every(1210, 300, 4)] },
    { period: 2 * MIN, phases: every(1233, 100, 12) },
    { period: 2 * MIN, phases: every(41, 200, 12) },
];
/** biến thể: lô vụn dày — vỏ 8 / phút, mảnh 12 / phút */
const L18_SCHED_V = [{ period: 2 * MIN, phases: every(7, 150, 16) }, { period: 2 * MIN, phases: every(1213, 50, 24) }, L18_SCHED[2]];
/** bài Sâu: lô theo xích Markov 2 trạng thái (vỏ ↔ vụn), mỗi bước 30 s, P(vỏ→vỏ) = 0,9, P(vụn→vụn) = 0,6 — mẫu tất định 20 phút */
function markovLots(steps = 40, seed = 18) {
    let x = seed * 2654435761;
    const rnd = () => {
        x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
        return x / 4294967296;
    };
    const step = 30 * SEC;
    const sh = [];
    const sd = [];
    let st = 0;
    for (let k = 0; k < steps; k++) {
        const t0 = k * step;
        if (st === 0)
            sh.push(...every(t0 + 7, 60, 10));
        else {
            sh.push(...every(t0 + 10, 300, 2));
            sd.push(...every(t0 + 33, 100, 6));
        }
        st = st === 0 ? (rnd() < 0.1 ? 1 : 0) : rnd() < 0.6 ? 1 : 0;
    }
    const P = steps * step;
    return [
        { period: P, phases: sh },
        { period: P, phases: sd },
        { period: P, phases: every(41, 200, P / 200) },
    ];
}
const l18Yard = [
    { kind: KIND.SOURCE, x: 1, y: 7, dir: 0, p0: ITEM.SHELL, p1: 0, p2: 1, locked: true },
    { kind: KIND.SOURCE, x: 2, y: 6, dir: 1, p0: ITEM.SHARD, p1: 0, p2: 2, locked: true },
    { kind: KIND.SOURCE, x: 2, y: 8, dir: 3, p0: ITEM.CRATE, p1: 0, p2: 3, locked: true },
    lock(KIND.BELT, 2, 7, 0),
];
const L18 = {
    id: "mixedlots",
    n: 18,
    island: "dautich",
    ruleset: 2,
    rs3: true,
    name: L("Lô Hàng Lẫn", "Mixed Salvage Lots"),
    goal: L("Bãi nhận hàng tháo dỡ theo LÔ. Phút đầu nhiều vỏ, phút sau nhiều mảnh, kiện rác lẫn đều. Lọc kiện về bến rác, đưa vỏ vào máy tách, mảnh vào máy tái chế. Một món sai loại vào máy tách làm tắc cả tuyến. Xe sau không đổ được hàng (phát hụt).", "Salvage arrives in LOTS: first minute mostly shells, the next mostly shards; junk crates mixed in evenly. Sort crates to the junk dock, shells into the cracker, shards into the recycler. One stray item at the cracker jams the line — the next truck can't unload (missed release)."),
    band: L("Lớp 9–12 · đại học (phân loại, xích Markov)", "Grades 9–12 · university (sorting, Markov chains)"),
    W: 28,
    H: 16,
    terrain: [{ x0: 0, y0: 0, x1: 27, y1: 15, h: 1 }, { x0: 0, y0: 15, x1: 27, y1: 15, water: true, h: 0 }],
    scheds: L18_SCHED,
    pre: [...l18Yard, lock(KIND.SINK, 25, 7, 0, ITEM.PLATE, 0), lock(KIND.SINK, 25, 2, 0, ITEM.CRATE, 2), lock(KIND.SINK, 25, 12, 0, ITEM.SHARD, 9)],
    tools: ["belt", "split", "filterInserter", "crack", "recycle", "pipe", "pump"],
    limits: { crack: 2, recycle: 2, pump: 2 },
    splitModes: [SPLIT_MODE.RR, SPLIT_MODE.FILTER],
    filterItems: [ITEM.CRATE, ITEM.SHARD, ITEM.SHELL],
    warm: 4 * MIN,
    win: 2 * MIN,
    gradeOpts: { warm: 4 * MIN, windows: 2, win: 2 * MIN, targets: [{ label: 0, item: ITEM.PLATE }, { label: 9, item: ITEM.SHARD }] },
    axes: ["missed", "cost"],
    predict: {
        q: L("Mỗi phút có trung bình 12 vỏ, 6 mảnh, 6 kiện rác. Tái chế MỌI mảnh (cả mảnh trong lô và mảnh từ máy tách, 3 mảnh → 1 vỏ). Có bao nhiêu tấm/phút? (C = (12 + (C + 6)/3) / 2)", "Per minute on average: 12 shells, 6 shards, 6 junk crates. Recycle EVERY shard (from the lots and from the cracker; 3 shards → 1 shell). Plates per minute? (C = (12 + (C + 6)/3) / 2)"),
        options: opt("6", "7,2", "8,4", "9"),
        answer: "8,4",
    },
    bench: {
        note: L("Bàn thử: chạy lại từ đầu với bố cục tái chế mẫu. Đo tấm/phút.", "Bench: the recycling reference run cold; plates/min"),
        run: () => rateOf(K.runContract(L18, L18_REC).g, 0),
        option: (v) => K.nearestOpt(opt("6", "7,2", "8,4", "9"), v),
        unit: L("(tấm / phút)", "(plates / min)"),
    },
    judge: ({ g }) => {
        const p = rateOf(g, 0);
        const w = meanOf(g, 9);
        return {
            pass: p >= 5.9 && g.missedRelease === 0,
            opt: p >= 8.2 && w <= 0.1 && g.missedRelease === 0,
            lines: [
                L(`Tấm ${fmtVi(p)}/phút (cần ≥ 6) · phát hụt ${g.missedRelease} (cần 0) · thải ${fmtVi(w)} mảnh/phút`, `Plates ${fmt(p)}/min (need ≥ 6) · missed releases ${g.missedRelease} (need 0) · shards dumped ${fmt(w)}/min`),
                L(`Vật tư C = ${g.cost} · mặt bằng F = ${g.footprint}`, `Materials C = ${g.cost} · footprint F = ${g.footprint}`),
            ],
        };
    },
    stars: {
        pass: L("≥ 6 tấm/phút, không phát hụt", "≥ 6 plates/min, no missed release"),
        opt: L("≥ 8,2 tấm/phút, không đổ bỏ mảnh, không phát hụt", "≥ 8.2 plates/min, no shard dumped, no missed release"),
        insight: L("Biến thể lô vụn dày (vỏ 8, mảnh 12 / phút): dự đoán tấm/phút theo bố cục", "Shard-heavy variant (shells 8, shards 12 / min): predict your layout's plates/min"),
    },
    why: ({ g }) => {
        if (g.missedRelease > 0)
            return L(`Phát hụt ${g.missedRelease} lần vì tuyến tắc lúc xe đổ hàng. Thường do món sai loại chặn đầu vào máy tách (máy chỉ nhận vỏ) hoặc mảnh tắc ở đầu ra. Bộ chia LỌC đưa món khớp qua một ngả riêng, món khác đi các ngả còn lại.`, `${g.missedRelease} missed releases: the line was jammed when a truck unloaded — usually a wrong item at the head of the cracker (it only takes shells) or shards with no exit. A FILTER splitter sends the matching item down exactly one way; others take the remaining ways.`);
        return L(`${fmtVi(rateOf(g, 0))} tấm/phút. Cân bằng trung bình: C = (vỏ + (C + mảnh lô)/3) / 2 → với 12 vỏ, 6 mảnh: C = 8,4. Tỉ lệ vỏ và mảnh thay đổi theo từng lô. Miễn tuyến phân loại không tắc, thông lượng dài hạn chỉ phụ thuộc mức TRUNG BÌNH.`, `${fmt(rateOf(g, 0))} plates/min. Average balance: C = (shells + (C + lot shards)/3) / 2 → with 12 shells, 6 shards: C = 8.4. Lot composition changes over time, but long-run throughput depends only on the AVERAGE — as long as sorting never jams.`);
    },
    formula: "C = (S + (C + M)/3) / 2",
    hint: L("Chọn bộ chia, bấm C → chế độ lọc món (chip món). Kiện → một ngả về bến rác. Để trống ngả trái thì món khác đi thẳng. Cấp nước cho máy tái chế bằng bơm trên bờ Nam.", "Filter splitter: select it, C → filter mode (item chip). Crates → one way to the junk dock; leave the left way empty so other items go straight. The recycler needs water (pump on the south shore)."),
    variant2: {
        label: L("Lô vụn dày", "Shard-heavy lots"),
        desc: L("Thiết bị tháo dỡ vỡ nhiều. Trung bình có 8 vỏ, 12 mảnh, 6 kiện / phút.", "A season of broken equipment: on average 8 shells, 12 shards, 6 crates / min."),
        mods: { scheds: L18_SCHED_V },
        q: L("Lô vụn dày. Bố cục của BẠN: tấm/phút?", "Shard-heavy lots; YOUR layout. Plates/min?"),
        options: opt("4", "6", "7,2", "8,4"),
        answerOf: ({ g }) => (g.missedRelease > 0 ? "0" : K.nearestWithin(opt("4", "6", "7,2", "8,4"), rateOf(g, 0), 0.5)),
        why: {
            q: L("Vì sao lô càng nhiều mảnh thì tái chế càng có lợi?", "Why does recycling pay more when lots carry more shards?"),
            options: [
                { id: "a", label: "Mảnh là nguyên liệu: C = (S + (C + M)/3)/2 tăng theo M; đổ bỏ thì C = S/2 không đổi / Shards are feedstock: C = (S + (C + M)/3)/2 grows with M; dumping keeps C = S/2" },
                { id: "b", label: "Máy tách chạy nhanh hơn với mảnh / The cracker runs faster on shards" },
                { id: "c", label: "Bến tấm nhận nhiều hơn / The plate dock accepts more" },
            ],
            answer: "a",
        },
    },
    transfer: {
        q: L("Bài áp dụng. Mỗi xe chở một hỗn hợp rác khác nhau đến dây chuyền phân loại. Điều gì quyết định sản lượng dài hạn?", "Transfer: a recycling sorting line gets trucks of varying composition. What sets long-run output?"),
        options: [
            { id: "mean", label: "Thành phần TRUNG BÌNH — nếu phân loại không tắc và đệm đủ cho lô dài / The MEAN composition — if sorting never jams and buffers cover long lots" },
            { id: "first", label: "Xe đầu tiên trong ngày / The first truck of the day" },
            { id: "max", label: "Lô lớn nhất / The largest lot" },
        ],
        answer: "mean",
    },
    deep: {
        label: L("Xích Markov của lô hàng", "A Markov chain of lots"),
        goal: L("Lô 30 s theo xích Markov 2 trạng thái: P(vỏ → vỏ) = 0,9, P(vụn → vụn) = 0,6. Xác suất dừng của 'vỏ' là bao nhiêu? Một chuỗi vụn dài trung bình mấy lô? Chạy bố cục 20 phút trên MỘT mẫu xích (tất định), cần 0 phát hụt và không đổ mảnh.", "30 s lots follow a 2-state Markov chain: P(shell → shell) = 0.9, P(shard → shard) = 0.6. Answer: the stationary share of 'shell'? mean length of a run of shard lots (in lots)? Then your layout runs 20 minutes on ONE (deterministic) sample of the chain: 0 missed releases and no shard dumped."),
        kind: "quiz",
        quiz: [
            { id: "pi", q: L("π(vỏ) = ?", "π(shell) = ?"), options: opt("0,5", "0,6", "0,8", "0,9") },
            { id: "run", q: L("Một chuỗi vụn dài trung bình mấy lô?", "Mean run of shard lots (lots)?"), options: opt("1,5", "2,5", "4", "10") },
        ],
        mods: { scheds: markovLots() },
        evaluate: ({ layout, answers }) => {
            const r = K.runContract(L18, layout, "deep");
            const g = r.g;
            const ok = answers?.pi === "0,8" && answers?.run === "2,5" && !!g && g.missedRelease === 0 && meanOf(g, 9) <= 0.1 && rateOf(g, 0) > 0;
            return {
                ok,
                lines: [
                    L(g ? `Mẫu xích 20 phút: tấm ${fmtVi(meanOf(g, 0))}/phút · phát hụt ${g.missedRelease} · thải ${fmtVi(meanOf(g, 9))}/phút` : `Bố cục không hợp lệ: ${r.err}`, g ? `20-minute chain sample: plates ${fmt(meanOf(g, 0))}/min · missed ${g.missedRelease} · shards dumped ${fmt(meanOf(g, 9))}/min` : `Invalid layout: ${r.err}`),
                    L("Tìm π từ πP = π. π(vỏ) = 0,4 / (0,1 + 0,4) = 0,8. Chuỗi vụn dài trung bình 1 / (1 − 0,6) = 2,5 lô. Vẫn có lúc 5–6 lô vụn liền nhau, nên tuyến phân loại phải chịu được cả những chuỗi dài hiếm gặp.", "π solves πP = π: π(shell) = 0.4 / (0.1 + 0.4) = 0.8; shard runs last 1 / (1 − 0.6) = 2.5 lots on average — yet 5–6 shard lots in a row do occur: sorting must survive the tail, not just the mean."),
                ],
            };
        },
    },
    refs: [],
    ...NO_TEXT,
};
const l18Crates = [...route([[3, 7], [5, 7]]), place(6, 7, KIND.SPLIT, 0, SPLIT_MODE.FILTER, ITEM.CRATE * 4 + 0), ...route([[6, 6], [6, 2], [24, 2]], 0), belt(7, 7, 0)];
const l18Crack = [belt(9, 7, 0), machine(10, 7, 0, RECIPE.CRACK), ...route([[11, 7], [24, 7]])];
/** tái chế: bộ chia lọc mảnh (8,7) → máy tái chế (8,10) ← mảnh máy tách; vỏ tái chế nạp cạnh vào (4,7) */
const L18_REC = [
    ...l18Crates,
    place(8, 7, KIND.SPLIT, 0, SPLIT_MODE.FILTER, ITEM.SHARD * 4 + 2),
    ...l18Crack,
    ...route([[8, 8], [8, 9]], 1),
    machine(8, 10, 2, RECIPE.RECYCLE),
    ...route([[7, 10], [4, 10], [4, 8]], 3),
    ...route([[10, 8], [10, 10], [9, 10]], 2),
    pump(8, 14, 3),
    ...pipeRoute([[8, 13], [8, 11]]),
];
L18.refs = [
    {
        id: "dump",
        name: L("Lọc bằng bộ chia, đổ mảnh", "Splitter sorting, dump shards"),
        layout: [...l18Crates, place(8, 7, KIND.SPLIT, 0, SPLIT_MODE.FILTER, ITEM.SHARD * 4 + 2), ...l18Crack, ...route([[8, 8], [8, 12], [24, 12]], 0), ...route([[10, 8], [10, 11]], 1)],
        expect: { waste: 12, cost: 89, foot: 70, missed: 0 },
    },
    { id: "recycle", name: L("Lọc bằng bộ chia + tái chế", "Splitter sorting + recycling"), layout: L18_REC, expect: { waste: 0, cost: 97, foot: 62, missed: 0 } },
    {
        id: "arms",
        name: L("Tay lọc nhặt kiện và mảnh + tái chế", "Filter arms pick crates and shards + recycling"),
        layout: [
            ...route([[3, 7], [9, 7]]),
            ...l18Crack,
            // kiện: tay lọc (5,6) nhặt từ (5,7) thả lên (5,5) → bến rác
            place(5, 6, KIND.INSERTER, 3, 1, ITEM.CRATE),
            ...route([[5, 5], [5, 2], [24, 2]], 0),
            // mảnh: tay lọc (7,8) nhặt từ (7,7) thả (7,9) → máy tái chế (7,10) ← mảnh máy tách; vỏ tái chế về (3,7)
            place(7, 8, KIND.INSERTER, 1, 1, ITEM.SHARD),
            belt(7, 9, 1),
            machine(7, 10, 2, RECIPE.RECYCLE),
            ...route([[6, 10], [3, 10], [3, 8]], 3),
            ...route([[10, 8], [10, 10], [8, 10]], 2),
            pump(7, 14, 3),
            ...pipeRoute([[7, 13], [7, 11]]),
        ],
        expect: { waste: 0, cost: 101, foot: 64, missed: 0 },
    },
];
// ═════════════════════════ MÀN 19 · Giếng Không Được Cạn (mạch logic, điều khiển ngưỡng) ═════════════════════════
const L19_WELL = [6, 7];
const wellLevel = (sim) => levelAt(sim, sim.idx(L19_WELL[0], L19_WELL[1]));
const l19Village = pipeRoute([[8, 7], [23, 7]]);
const L19 = {
    id: "wellguard",
    n: 19,
    island: "damvong",
    ruleset: 2,
    rs3: true,
    name: L("Giếng Không Được Cạn", "Never Run the Well Dry"),
    goal: L("Giếng ngọt chứa 6 000 L. Mạch nước bù theo từng đợt, trung bình 1 200 L/phút. Làng muốn 3 600 L/phút, nhưng giao trung bình ≥ 1 000 L/phút là đạt. Dưới 20 %, nước mặn tràn vào giếng. KHÔNG để giếng xuống mức đó. Dùng van tràn hoặc cảm biến mức + cổng logic để điều khiển bơm.", "A 6,000 L freshwater well is refilled by a spring at 1,200 L/min on average (in bursts). The village wants 3,600 L/min, but a mean of ≥ 1,000 L/min passes. Below 20 % salt water seeps in — that must NEVER happen. Use an overflow valve, or a level sensor + logic gates driving the pump."),
    band: L("Lớp 8–11 (logic, điều khiển phản hồi)", "Grades 8–11 (logic, feedback control)"),
    W: 26,
    H: 15,
    terrain: [{ x0: 0, y0: 0, x1: 25, y1: 14, h: 1 }, { x0: 6, y0: 5, x1: 6, y1: 5, water: true, h: 2 }, { x0: 5, y0: 4, x1: 7, y1: 4, land: false, h: 3 }],
    // mạch nước: đáy 2 → chảy khi "triều" ≥ 3: 1 phần 5 thời gian × 6 000 L/phút = 1 200 L/phút trung bình
    tide: { period: 2 * MIN, levels: [3, 1, 1, 1, 1] },
    pre: [lock(KIND.PUMP, 6, 6, 1), lock(KIND.TANK, L19_WELL[0], L19_WELL[1], 0, 6000), waterSink(24, 7, 0, 3)],
    fluidSeeds: [[L19_WELL[0], L19_WELL[1], ITEM.WATER, 6000]],
    tools: ["pipe", "pump", "tank", "valve", "sensor", "gate"],
    limits: { pump: 2, tank: 2, valve: 2 },
    splitModes: [SPLIT_MODE.RR],
    warm: 4 * MIN,
    win: 2 * MIN,
    gradeOpts: { warm: 4 * MIN, windows: 2, win: 2 * MIN, targets: [{ label: 0, item: ITEM.WATER }], probe: wellLevel },
    axes: ["cost", "logic"],
    predict: {
        q: L("Giếng đầy 6 000 L. Làng hút 3 600 L/phút, mạch nước bù trung bình 1 200 L/phút. Nếu cứ bơm, khoảng bao lâu thì giếng cạn?", "The well holds 6,000 L; the village draws 3,600 L/min, the spring adds 1,200 L/min on average. With no control, roughly when is the well empty?"),
        options: opt("60 s", "150 s", "300 s"),
        answer: "150 s",
    },
    bench: {
        note: L("Bàn thử: bơm thẳng giếng → làng, không mạch logic. Đo giây đến 0 %.", "Bench: pump straight from the well to the village, no circuit; seconds until the well hits 0 %"),
        run: () => {
            const s = K.buildSim(L19);
            for (const c of [pump(7, 7, 0), ...l19Village])
                s.setup(c);
            for (let t = 0; t < 12000; t++) {
                s.step();
                if (wellLevel(s) <= 0)
                    return Math.round(s.tick / SEC);
            }
            return -1;
        },
        option: (v) => K.nearestOpt(opt("60 s", "150 s", "300 s"), v),
        unit: L("(giây đến lúc cạn)", "(seconds to empty)"),
    },
    judge: ({ g }) => {
        const mn = g.probe?.min ?? 0;
        const v = meanOf(g, 0);
        const tg = g.fluid?.toggles ?? 0;
        return {
            pass: mn >= 20 && v >= 1000,
            opt: mn >= 25 && v >= 1000,
            lines: [
                L(`Giếng thấp nhất ${Math.round(mn)} % (cần ≥ 20) · làng trung bình ${big(v, true)} L/phút (cần ≥ 1 000)`, `Well lowest ${Math.round(mn)} % (need ≥ 20) · village mean ${big(v, false)} L/min (need ≥ 1,000)`),
                L(`Bơm / van đổi trạng thái ${tg} lần trong 4 phút · vật tư C = ${g.cost}`, `Pump / valve switched ${tg} times in 4 minutes · materials C = ${g.cost}`),
            ],
        };
    },
    stars: {
        pass: L("Giếng luôn ≥ 20 %, làng nhận trung bình ≥ 1 000 L/phút", "Well always ≥ 20 % and village ≥ 1,000 L/min on average"),
        opt: L("Biên an toàn: giếng luôn ≥ 25 % (mỗi cổng làm trễ 1 nhịp, đặt ngưỡng có dư)", "Safety margin: the well always ≥ 25 % (each gate lags a tick — set thresholds with slack)"),
        insight: L("Biến thể mạch nước yếu: dự đoán lượng nước trung bình làng nhận theo bố cục", "Weak-spring variant: predict the village's mean with your layout"),
    },
    why: ({ g }) => {
        const mn = g.probe?.min ?? 0;
        if (mn < 20)
            return L(`Giếng xuống ${Math.round(mn)} %. Làng hút 3 600, mạch chỉ bù 1 200 L/phút. Cứ bơm thì giếng sẽ cạn. Cần NGẮT khi nước xuống thấp. Dùng van tràn (chỉ cho qua phần trên ngưỡng) hoặc xoay cảm biến "mức ≥ ngưỡng" về phía bơm (tín hiệu 0 = tắt).`, `The well fell to ${Math.round(mn)} %: the village draws 3,600 but the spring adds only 1,200 L/min — with nothing to stop it the well empties. CUT OFF when low: an overflow valve (passes only what's above the threshold) or a "level ≥ threshold" sensor pointing at the pump (signal 0 = off).`);
        const tg = g.fluid?.toggles ?? 0;
        return L(`Giếng giữ ≥ ${Math.round(mn)} %, làng nhận ${big(meanOf(g, 0), true)} L/phút ≈ mức bù 1 200. Nếu giữ được mực nước, dòng ra DÀI HẠN = dòng vào. ${tg > 30 ? `Bơm bật tắt ${tg} lần — một ngưỡng duy nhất gây "rung"; dùng CHỐT với hai ngưỡng (bật ≥ 60 %, tắt < 25 %) để có vùng trễ.` : "Vùng trễ / van giữ số lần bật tắt thấp."}`, `The well stays ≥ ${Math.round(mn)} %, the village gets ${big(meanOf(g, 0), false)} L/min ≈ the 1,200 refill: with the level held, LONG-RUN outflow = inflow. ${tg > 30 ? `The pump switched ${tg} times — a single threshold chatters; use a LATCH with two thresholds (on ≥ 60 %, off < 25 %) for hysteresis.` : "Hysteresis / the valve keep switching low."}`);
    },
    formula: { vi: "dòng ra dài hạn = dòng vào · bật khi ≥ cao, tắt khi < thấp (trễ)", en: "long-run outflow = inflow · on at ≥ high, off below low (hysteresis)" },
    hint: L("Đặt cảm biến cạnh ống / bể của giếng. Cảm biến đọc ô SAU và phát tín hiệu ra ô TRƯỚC. Xoay mũi tên về phía bơm (hoặc nối qua cổng OR). Tín hiệu 0 = bơm tắt.", "A sensor reads the tile BEHIND it and outputs AHEAD: put it against a pipe / tank tile of the well, arrow towards the pump (or chain OR gates as wire). Signal 0 = pump off."),
    variant2: {
        label: L("Mạch nước yếu", "Weak spring"),
        desc: L("Mùa khô, mạch chỉ chảy 1 phần 10 thời gian (trung bình 600 L/phút).", "Dry season: the spring flows only a tenth of the time (600 L/min on average)."),
        mods: { tide: { period: 2 * MIN, levels: [3, 1, 1, 1, 1, 1, 1, 1, 1, 1] } },
        q: L("Mạch nước yếu. Với bố cục của BẠN, làng nhận trung bình bao nhiêu L/phút?", "Weak spring; YOUR layout. The village's mean L/min?"),
        options: opt("600", "1200", "3600"),
        answerOf: ({ g }) => ((g.probe?.min ?? 0) < 20 ? "0" : K.nearestWithin(opt("600", "1200", "3600"), meanOf(g, 0), 200)),
        why: {
            q: L("Vì sao giữ được mực giếng thì làng luôn nhận cùng một lượng?", "Why does every well-keeping layout give the village the same number?"),
            options: [
                { id: "a", label: "Mức giếng được giữ → dài hạn ra = vào (bảo toàn); bố cục chỉ đổi NHỊP, không đổi trung bình / The level is held → long-run out = in (conservation); layouts change the RHYTHM, not the mean" },
                { id: "b", label: "Bơm chạy chậm lại / Pumps slow down" },
                { id: "c", label: "Làng giảm nhu cầu / The village needs less" },
            ],
            answer: "a",
        },
    },
    transfer: {
        q: L("Bài áp dụng. Vì sao máy điều hòa bật ở 26 °C, tắt ở 24 °C? Dùng chung ngưỡng 25 °C thì sao?", "Transfer: an air conditioner turns on at 26 °C and off at 24 °C rather than at one 25 °C threshold. Why?"),
        options: [
            { id: "hyst", label: "Vùng trễ tránh bật tắt liên tục (mòn máy, ồn) / Hysteresis avoids rapid cycling (wear, noise)" },
            { id: "cold", label: "Để lạnh hơn / To be colder" },
            { id: "cheap", label: "Vì cảm biến rẻ hơn / Cheaper sensors" },
        ],
        answer: "hyst",
    },
    deep: {
        label: L("Hai ngưỡng điều khiển và bảng chân trị chốt SR", "Hysteresis control: the SR latch truth table"),
        goal: L("Van tràn hỏng. Chỉ dùng cảm biến + cổng logic để giữ giếng luôn ≥ 20 %, làng nhận ≥ 1 000 L/phút và bơm đổi trạng thái ≤ 12 lần / 4 phút. Chốt SR: đặt (S) khi mức ≥ ngưỡng cao, xóa (R) khi mức < ngưỡng thấp, giữ nguyên ở giữa. Dùng hai cảm biến + một cổng NOT + một CHỐT.", "The overflow valve is broken (unavailable). Sensors + gates only: well always ≥ 20 %, village ≥ 1,000 L/min, pump switches ≤ 12 times / 4 min. SR latch: set (S) when level ≥ high, reset (R) when level < low, hold in between — two sensors + one NOT + one LATCH."),
        kind: "play",
        mods: { ban: ["valve"] },
        evaluate: ({ layout }) => {
            if (K.countLayout(layout, KIND.VALVE))
                return { ok: false, lines: [L("Van tràn hỏng trong bài Sâu.", "The overflow valve is broken in the deep task.")] };
            const r = K.runContract(L19, layout, "deep");
            if (!r.g)
                return { ok: false, lines: [L(`Bố cục không hợp lệ: ${r.err}`, `Invalid layout: ${r.err}`)] };
            const mn = r.g.probe?.min ?? 0;
            const tg = r.g.fluid?.toggles ?? 0;
            const v = meanOf(r.g, 0);
            return {
                ok: mn >= 20 && v >= 1000 && tg <= 12,
                lines: [L(`Mực giếng thấp nhất ${Math.round(mn)} % · làng ${big(v, true)} L/phút · bơm đổi ${tg} lần (cần ≥ 20 %, ≥ 1 000, ≤ 12)`, `Well lowest ${Math.round(mn)} % · village ${big(v, false)} L/min · pump switched ${tg} times (need ≥ 20 %, ≥ 1,000, ≤ 12)`)],
            };
        },
    },
    refs: [
        { id: "valve", name: L("Van tràn 25 %", "Overflow valve at 25 %"), layout: [valve(7, 7, 0, 25), ...l19Village], expect: { logic: 0, cost: 20, foot: 17 } },
        {
            id: "sensor",
            name: L("Cảm biến mức → bơm (một ngưỡng)", "Level sensor → pump (one threshold)"),
            layout: [pump(7, 7, 0), ...pipeRoute([[5, 7], [5, 8]]), sensor(6, 8, 0, SENSE.LEVEL, 25), gate(7, 8, 3, GATE.OR), ...l19Village],
            expect: { logic: 2, cost: 29, foot: 21 },
        },
        {
            id: "latch",
            name: L("Chốt SR hai ngưỡng (trễ 25–60 %)", "Two-threshold SR latch (25–60 % hysteresis)"),
            layout: [
                pump(7, 7, 0),
                ...pipeRoute([[5, 7], [5, 9]]),
                sensor(6, 8, 0, SENSE.LEVEL, 60),
                gate(7, 8, 3, GATE.LATCH),
                sensor(5, 10, 1, SENSE.LEVEL, 25),
                gate(5, 11, 0, GATE.NOT),
                gate(6, 11, 0, GATE.OR),
                gate(7, 11, 0, GATE.OR),
                gate(8, 11, 3, GATE.OR),
                gate(8, 10, 3, GATE.OR),
                gate(8, 9, 3, GATE.OR),
                gate(8, 8, 2, GATE.OR),
                ...l19Village,
            ],
            expect: { logic: 10, cost: 47, foot: 30 },
        },
    ],
    ...NO_TEXT,
};
// ═════════════════════════ TRẠM KINH TUYẾN · ĐỐI CHIẾU BỘ GIẢI ═════════════════════════
// ═════════════════════════ MÀN 20 · Lát Cắt Qua Vách (max-flow / min-cut) ═════════════════════════
/** mô hình dòng của bản đồ: nguồn s → hai bãi (220, bãi Nam `s2`) → ba hành lang (khe Bắc 2 tay = 120, cửa giữa 1 băng = 240, khe Nam 1 tay = 60) → bến */
function l20Graph(s2 = 220) {
    const S = 0;
    const T = 6;
    const edges = [
        { from: S, to: 1, cap: 220, label: "S1" },
        { from: S, to: 2, cap: s2, label: "S2" },
        ...[1, 2].flatMap((a) => [3, 4, 5].map((b) => ({ from: a, to: b, cap: 1e9 }))),
        { from: 3, to: T, cap: 120, label: "N" },
        { from: 4, to: T, cap: 240, label: "M" },
        { from: 5, to: T, cap: 60, label: "S" },
    ];
    return { n: 7, edges, s: S, t: T };
}
const l20S2 = (mode) => (mode === "variant" ? 120 : 220);
const l20Opt = (s2 = 220) => {
    const g = l20Graph(s2);
    return minCostFlow(g.n, g.edges, g.s, g.t);
};
const l20CutText = (s2 = 220) => {
    const g = l20Graph(s2);
    const r = minCostFlow(g.n, g.edges, g.s, g.t);
    return r.cut.map((i) => g.edges[i].label ?? "?").join(" + ");
};
const L20 = {
    id: "mincut",
    n: 20,
    island: "kinhtuyen",
    ruleset: 2,
    rs3: true,
    name: L("Lát Cắt Qua Vách", "The Cut Through the Wall"),
    goal: L("Hai bãi, mỗi bãi cấp 220 kiện/phút. Đưa hàng qua vách đá tới cảng. Khe Bắc có 2 ổ tay gắp (60/phút mỗi ổ), cửa giữa có 1 băng (240), Khe Nam có 1 ổ tay. Bộ giải luồng cực đại tính trần lý thuyết. Bố cục đạt bao nhiêu %?", "Two yards, 220 crates/min each, must cross the rock wall to the port. North gap: 2 inserter slots (60/min each). Middle gate: 1 belt (240). South gap: 1 inserter slot. A max-flow solver computes the map's theoretical ceiling — what % does your layout reach?"),
    band: L("Đại học (luồng cực đại / lát cắt cực tiểu)", "University (max-flow / min-cut)"),
    W: 28,
    H: 17,
    terrain: [
        { x0: 0, y0: 0, x1: 27, y1: 16, h: 1 },
        { x0: 14, y0: 0, x1: 14, y1: 16, land: false, noBore: true, h: 3 },
        { x0: 14, y0: 2, x1: 14, y1: 3, land: true, slot: true, h: 1 },
        { x0: 14, y0: 8, x1: 14, y1: 8, land: true, noBore: false, h: 1 },
        { x0: 14, y0: 13, x1: 14, y1: 13, land: true, slot: true, h: 1 },
    ],
    pre: [lock(KIND.SOURCE, 1, 4, 0, ITEM.CRATE, per(220)), lock(KIND.SOURCE, 1, 12, 0, ITEM.CRATE, per(220)), lock(KIND.SINK, 26, 8, 0, ITEM.CRATE, 0)],
    tools: ["belt", "split", "inserter"],
    limits: { inserter: 3 },
    splitModes: [SPLIT_MODE.RR, SPLIT_MODE.PRIORITY],
    warm: 90 * SEC,
    win: MIN,
    gradeOpts: { warm: 90 * SEC, windows: 2, win: MIN, targets: [{ label: 0, item: ITEM.CRATE }] },
    axes: ["rate", "cost"],
    predict: {
        q: L("Hai nguồn 220 + 220, ba lối chở 120 + 240 + 60. Tối đa mấy kiện/phút qua vách?", "Two sources 220 + 220; three corridors 120 + 240 + 60. At most how many crates/min can cross?"),
        options: opt("360", "420", "440", "480"),
        answer: "420",
    },
    bench: {
        note: L("Bàn thử: chạy lại từ đầu với đủ ba hành lang (bộ giải luồng cho cùng kết quả)", "Bench: the all-three-corridors reference run cold on the core (the flow solver agrees)"),
        run: () => Math.round(rateOf(K.runContract(L20, L20_ALL).g, 0)),
        option: (v) => K.nearestOpt(opt("360", "420", "440", "480"), v),
        unit: L("(kiện / phút)", "(crates / min)"),
    },
    judge: ({ g, mode }) => {
        const r = rateOf(g, 0);
        const o = l20Opt(l20S2(mode)).flow;
        const p = pctOf(r, o);
        return {
            pass: r >= 330,
            opt: r >= 405,
            lines: [
                L(`Cảng nhận ${fmtVi(r)} kiện/phút (cần ≥ 330), đạt ${Math.round(p)} % luồng cực đại lý thuyết ${o}`, `Port ${fmt(r)} crates/min (need ≥ 330) — ${Math.round(p)} % of the theoretical max-flow ${o}`),
                L(`Lát cắt cực tiểu (bộ giải): ${l20CutText(l20S2(mode))} = ${o} · vật tư C = ${g.cost}`, `Min cut (solver): ${l20CutText(l20S2(mode))} = ${o} · materials C = ${g.cost}`),
            ],
        };
    },
    stars: {
        pass: L("≥ 330 kiện/phút (≈ 79 % trần)", "≥ 330 crates/min (≈ 79 % of the ceiling)"),
        opt: L("≥ 405 kiện/phút, sát lát cắt cực tiểu 420 (gộp hai dòng vào một băng làm hụt vài %)", "≥ 405 crates/min — close to the 420 min cut (merging two flows onto one belt loses a few %)"),
        insight: L("Biến thể bãi Nam còn 120/phút: dự đoán thông lượng theo bố cục", "South yard down to 120/min: predict your layout's throughput"),
    },
    why: ({ g }) => {
        const r = rateOf(g, 0);
        return L(`${fmtVi(r)} kiện/phút. Mọi tuyến từ bãi đến cảng đều qua vách. Sức chở của ba hành lang là 120 + 240 + 60 = 420 < hai nguồn 440 → TRẦN là 420 (lát cắt cực tiểu). Muốn chạm trần, MỖI hành lang phải chở hết tải cùng lúc. Cấp đủ 240 cho cửa giữa từ cả hai bãi.`, `${fmt(r)} crates/min. Every path from yard to port crosses the wall: corridor capacity 120 + 240 + 60 = 420 < sources 440 → the CEILING is 420 (the min cut). To touch it, EVERY corridor must be full at once: the middle gate needs its full 240 from both yards.`);
    },
    formula: "max-flow = min-cut = min(440, 120 + 240 + 60) = 420",
    hint: L("Ổ trên vách (ô sáng) chỉ nhận tay gắp. Tay lấy hàng từ ô băng trước vách rồi thả sang bên kia. Cửa giữa chỉ có một băng, hãy nạp hàng từ hai bãi vào cạnh băng.", "Slots (lit tiles in the wall) take only inserters: an arm picks from the belt before the wall and drops beyond it. The middle gate is one belt — merge both yards into it by side-loading."),
    variant2: {
        label: L("Bãi Nam còn 120", "South yard at 120"),
        desc: L("Bãi Nam chỉ còn 120 kiện/phút. Lát cắt cực tiểu dời về nguồn: 220 + 120 = 340.", "The south yard drops to 120 crates/min — the min cut moves to the sources: 220 + 120 = 340."),
        mods: { params: [{ k: "param", x: 1, y: 12, p1: per(120) }] },
        q: L("Bãi Nam 120/phút. Bố cục của BẠN: mấy kiện / phút?", "South yard 120/min; YOUR layout. Crates / min?"),
        options: opt("240", "300", "340"),
        answerOf: ({ g }) => K.nearestWithin(opt("240", "300", "340"), rateOf(g, 0), 15),
        why: {
            q: L("Vì sao trần đổi từ 420 xuống 340 dù hành lang không đổi?", "Why does the ceiling fall from 420 to 340 though no corridor changed?"),
            options: [
                { id: "a", label: "Lát cắt cực tiểu giờ nằm ở hai nguồn (220 + 120 < 420) — cái nhỏ nhất trong mọi lát cắt quyết định / The min cut is now at the sources (220 + 120 < 420) — the smallest cut decides" },
                { id: "b", label: "Hành lang giữa chậm đi / The middle corridor slowed" },
                { id: "c", label: "Tay gắp mỏi / The arms got tired" },
            ],
            answer: "a",
        },
    },
    transfer: {
        q: L("Bài áp dụng. Ba dây 100 + 200 + 50 MW nối hai nhà máy 300 + 300 MW với thành phố. Cấp tối đa bao nhiêu?", "Transfer: a grid with three lines 100 + 200 + 50 MW links two 300 MW plants to a city. Supply ceiling?"),
        options: opt("350 MW", "600 MW", "200 MW"),
        answer: "350 MW",
    },
    deep: {
        label: L("Chứng chỉ tối ưu: luồng = lát cắt", "Optimality certificate: flow = cut"),
        goal: L("Chỉ ra lát cắt cực tiểu VÀ dựng tuyến đạt gần mức đó (≥ 405 kiện/phút khi mô phỏng). Luồng khả thi 420 + lát cắt 420 chứng minh đó là mức cao nhất nếu dòng ổn định. Mô phỏng hụt vài % ở chỗ gộp.", "Name the min cut AND build a flow close to it (≥ 405 crates/min measured on the core). A feasible 420 flow + a 420 cut together prove no layout can do better — under the steady-flow assumption (the real core loses a few % at merges)."),
        kind: "quiz",
        quiz: [{ id: "cut", q: L("Lát cắt cực tiểu?", "The min cut?"), options: [{ id: "src", label: "Hai nguồn (440)" }, { id: "cor", label: "Ba hành lang (420)" }, { id: "mid", label: "Cửa giữa + khe Nam (300)" }] }],
        evaluate: ({ layout, answers }) => {
            const r = K.runContract(L20, layout);
            const v = r.g ? rateOf(r.g, 0) : 0;
            const o = l20Opt();
            const want = o.cut.length === 3 ? "cor" : "src";
            return {
                ok: answers?.cut === want && v >= 405,
                lines: [L(`Bộ giải: luồng cực đại ${o.flow}, lát cắt ${l20CutText()} · đo được ${fmtVi(v)} kiện/phút (cần ≥ 405)`, `Solver: max-flow ${o.flow}, cut ${l20CutText()} · your layout ${fmt(v)} crates/min (need ≥ 405)`)],
            };
        },
    },
    refs: [],
    ...NO_TEXT,
};
const l20East = [...route([[15, 2], [15, 3], [26, 3], [26, 7]], 1), ...route([[15, 8], [25, 8]]), ...route([[15, 13], [26, 13], [26, 9]], 3)];
/** đủ ba hành lang: bãi Bắc chia (luân phiên) khe Bắc + cửa giữa; bãi Nam chia cửa giữa + khe Nam */
const L20_ALL = [
    ...route([[2, 4], [5, 4]]),
    place(6, 4, KIND.SPLIT, 0),
    ...route([[6, 3], [6, 2], [13, 2], [13, 3]], 1),
    ...route([[7, 4], [11, 4], [11, 8], [13, 8]]),
    belt(14, 8, 0),
    ...route([[2, 12], [5, 12]]),
    place(6, 12, KIND.SPLIT, 0),
    ...route([[6, 11], [6, 10], [12, 10], [12, 9]], 3),
    ...route([[7, 12], [13, 12], [13, 13]], 1),
    ins(14, 2, 0),
    ins(14, 3, 0),
    ins(14, 13, 0),
    ...l20East,
];
L20.refs = [
    {
        id: "northMid",
        name: L("Khe Bắc + cửa giữa", "North gap + middle gate"),
        layout: [
            ...route([[2, 4], [5, 4]]),
            place(6, 4, KIND.SPLIT, 0),
            ...route([[6, 3], [6, 2], [13, 2], [13, 3]], 1),
            ...route([[7, 4], [11, 4], [11, 8], [13, 8]]),
            belt(14, 8, 0),
            ...route([[2, 12], [6, 12], [6, 10], [12, 10], [12, 9]], 3),
            ins(14, 2, 0),
            ins(14, 3, 0),
            ...route([[15, 2], [15, 3], [26, 3], [26, 7]], 1),
            ...route([[15, 8], [25, 8]]),
        ],
        expect: { rate: 350, cost: 82, foot: 71 },
    },
    {
        id: "perYard",
        name: L("Mỗi bãi hành lang riêng", "Each yard its own corridors"),
        layout: [
            ...route([[2, 4], [6, 4], [6, 2], [13, 2], [13, 3]], 1),
            ...route([[2, 12], [5, 12]]),
            place(6, 12, KIND.SPLIT, 0),
            ...route([[6, 11], [6, 10], [12, 10], [12, 8], [13, 8]]),
            belt(14, 8, 0),
            ...route([[7, 12], [13, 12], [13, 13]], 1),
            ins(14, 2, 0),
            ins(14, 3, 0),
            ins(14, 13, 0),
            ...l20East,
        ],
        expect: { rate: 340, cost: 102, foot: 87 },
    },
    { id: "all", name: L("Đủ ba hành lang, gộp cửa giữa", "All three corridors, merged middle"), layout: L20_ALL, expect: { rate: 410, cost: 114, foot: 96 } },
];
// ═════════════════════════ MÀN 21 · Giá Bóng Của Vỏ (LP / giá bóng) ═════════════════════════
const L21_VALUE = { membrane: 4, filter: 1 };
/** LP của bản đồ: max 4M + F, 2M + F ≤ lõi, M ≤ vỏ (bỏ qua giới hạn máy — không ràng buộc) */
const l21Lp = (cores = 12, shells = 4) => simplex([L21_VALUE.membrane, L21_VALUE.filter], [[2, 1], [1, 0]], [cores, shells]);
const l21Value = (g) => L21_VALUE.membrane * meanOf(g, 0) + L21_VALUE.filter * meanOf(g, 1);
const l21Shells = (mode) => (mode === "variant" ? 6 : mode === "deep" ? 5 : 4);
const L21_SHELL_SRC = [1, 1];
const L21 = {
    id: "shadow",
    n: 21,
    island: "kinhtuyen",
    ruleset: 2,
    rs3: true,
    name: L("Giá Bóng Của Vỏ", "The Shadow Price of a Shell"),
    goal: L("Lõi 12/phút, vỏ 4/phút. Máy dán: 2 lõi + 1 vỏ → màng (giá 4). Máy lắp: 1 lõi → bộ lọc (giá 1). Tối đa hóa GIÁ TRỊ mỗi phút. Bộ giải quy hoạch tuyến tính (đơn hình) tính mức tối ưu lý thuyết và giá bóng. Chia lõi ra sao để đạt tối ưu?", "Cores 12/min, shells 4/min. Sealer: 2 cores + 1 shell → membrane (worth 4). Assembler: 1 core → filter (worth 1). Maximise VALUE per minute. A linear-programming (simplex) solver computes the theoretical optimum and shadow prices — how must cores be split to reach it?"),
    band: L("Đại học (quy hoạch tuyến tính, đối ngẫu)", "University (linear programming, duality)"),
    W: 26,
    H: 15,
    terrain: [{ x0: 0, y0: 0, x1: 25, y1: 14, h: 1 }],
    pre: [lock(KIND.SOURCE, 1, 4, 0, ITEM.CORE, per(12)), lock(KIND.SOURCE, L21_SHELL_SRC[0], L21_SHELL_SRC[1], 0, ITEM.SHELL, per(4)), lock(KIND.SINK, 24, 4, 0, ITEM.MEMBRANE, 0), lock(KIND.SINK, 24, 10, 0, ITEM.FILTER, 1)],
    tools: ["belt", "split", "inserter", "seal", "assemble"],
    limits: { seal: 2, assemble: 2 },
    splitModes: [SPLIT_MODE.RR, SPLIT_MODE.PRIORITY],
    warm: 6 * MIN,
    win: 2 * MIN,
    gradeOpts: { warm: 6 * MIN, windows: 2, win: 2 * MIN, targets: [{ label: 0, item: ITEM.MEMBRANE }, { label: 1, item: ITEM.FILTER }] },
    axes: ["cost", "foot"],
    predict: {
        q: L("Bộ chia LUÂN PHIÊN cấp đều lõi cho máy dán và máy lắp (6 + 6). Giá trị mỗi phút? (màng 4, bộ lọc 1)", "A ROUND-ROBIN splitter shares cores evenly between sealer and assembler (6 + 6). Value per minute? (membrane 4, filter 1)"),
        options: opt("16", "18", "20", "24"),
        answer: "18",
    },
    bench: {
        note: L("Bàn thử: chạy lại bố cục mẫu chia luân phiên. 4 × màng + 1 × bộ lọc mỗi phút.", "Bench: the round-robin reference run cold; 4 × membranes + 1 × filters per minute"),
        run: () => Math.round(l21Value(K.runContract(L21, L21_RR).g)),
        option: (v) => K.nearestOpt(opt("16", "18", "20", "24"), v),
        unit: L("(giá trị / phút)", "(value / min)"),
    },
    judge: ({ g, mode }) => {
        const v = l21Value(g);
        const lp = l21Lp(12, l21Shells(mode));
        const p = pctOf(v, lp.value);
        return {
            pass: v >= 17,
            opt: v >= 19.8,
            lines: [
                L(`Giá trị ${fmtVi(v)}/phút (màng ${fmtVi(meanOf(g, 0))} × 4 + bộ lọc ${fmtVi(meanOf(g, 1))} × 1), đạt ${Math.round(p)} % mức tối ưu LP ${fmtVi(lp.value)}`, `Value ${fmt(v)}/min (membranes ${fmt(meanOf(g, 0))} × 4 + filters ${fmt(meanOf(g, 1))} × 1) — ${Math.round(p)} % of the LP optimum ${fmt(lp.value)}`),
                L(`LP (đơn hình): M = ${fmtVi(lp.x[0])}, F = ${fmtVi(lp.x[1])} · giá bóng lõi ${fmtVi(lp.dual[0])}, vỏ ${fmtVi(lp.dual[1])} · vật tư C = ${g.cost}`, `LP (simplex): M = ${fmt(lp.x[0])}, F = ${fmt(lp.x[1])} · shadow price core ${fmt(lp.dual[0])}, shell ${fmt(lp.dual[1])} · materials C = ${g.cost}`),
            ],
        };
    },
    stars: {
        pass: L("Giá trị ≥ 17 / phút (≥ 85 % tối ưu)", "Value ≥ 17 / min (≥ 85 % of optimum)"),
        opt: L("Giá trị ≥ 19,8 / phút, gần mức tối ưu LP 20", "Value ≥ 19.8 / min — touch the LP optimum 20"),
        insight: L("Biến thể vỏ 6/phút: dự đoán giá trị theo bố cục (đổi đỉnh tối ưu LP)", "Shells 6/min variant: predict your layout's value (the LP optimum moves to another vertex)"),
    },
    why: ({ g }) => {
        const v = l21Value(g);
        return L(`Giá trị ${fmtVi(v)}. LP: max 4M + F với 2M + F ≤ 12 (lõi), M ≤ 4 (vỏ) → đỉnh M = 4, F = 4, giá trị 20. Giá bóng: lõi 1 (thêm 1 lõi → thêm 1 bộ lọc), vỏ 2 (thêm 1 vỏ → +1 màng (+4) và bớt 2 bộ lọc (−2)). Chia đều 6 + 6 thì máy dán chỉ nhận 6 lõi → 3 màng. Dựa vào giá bóng, hãy ƯU TIÊN cấp lõi cho máy dán để đạt tối ưu.`, `Value ${fmt(v)}. LP: max 4M + F with 2M + F ≤ 12 (cores), M ≤ 4 (shells) → vertex M = 4, F = 4, value 20. Shadow prices: core 1 (one more core → one more filter), shell 2 (one more shell → +1 membrane (+4) minus 2 filters (−2)). Round-robin 6 + 6 wastes: the sealer gets only 6 cores → 3 membranes. PRIORITISE cores to the sealer (use the shadow prices!) to reach the vertex.`);
    },
    formula: "max 4M + F · 2M + F ≤ 12 · M ≤ 4 → (4, 4), y = (1, 2)",
    hint: L("Chọn bộ chia rồi bấm C → ưu tiên ngả dẫn tới máy dán. Hoặc cho băng lõi chạy ngang máy dán và lắp tay gắp. Tay chỉ lấy khi máy cần.", "Splitter: select it, then C → prioritise the way to the sealer. Or run the core belt past the sealer and use an inserter: it only takes what the machine needs."),
    variant2: {
        label: L("Vỏ 6/phút", "Shells 6/min"),
        desc: L("Thêm vỏ, nghiệm tối ưu LP sang đỉnh M = 6, F = 0 (giá trị 24).", "More shells: the LP optimum moves to the vertex M = 6, F = 0 (value 24)."),
        mods: { params: [{ k: "param", x: L21_SHELL_SRC[0], y: L21_SHELL_SRC[1], p1: per(6) }] },
        q: L("Vỏ 6/phút. Giá trị / phút của bố cục BẠN?", "Shells 6/min; YOUR layout. Value / min?"),
        options: opt("18", "20", "24"),
        answerOf: ({ g }) => K.nearestWithin(opt("18", "20", "24"), l21Value(g), 1),
        why: {
            q: L("Vì sao ở đỉnh mới, để máy lắp nghỉ vẫn tối ưu?", "Why is the assembler idle at the new vertex yet optimal?"),
            options: [
                { id: "a", label: "Mỗi lõi làm màng (giá 4 / 2 lõi = 2) đáng hơn làm bộ lọc (1); đủ vỏ thì lõi dồn hết cho máy dán / A core in a membrane (4 / 2 cores = 2) beats a filter (1); with enough shells every core goes to the sealer" },
                { id: "b", label: "Máy lắp hỏng / The assembler broke" },
                { id: "c", label: "Bộ lọc hết giá / Filters are worthless" },
            ],
            answer: "a",
        },
    },
    transfer: {
        q: L("Bài áp dụng. Trại có 12 ha và 4 người. Lúa cần 2 ha + 1 người (lãi 4), rau cần 1 ha (lãi 1). Trả tối đa bao nhiêu để thuê thêm 1 người?", "Transfer: a farm has 12 ha and 4 workers; rice needs 2 ha + 1 worker (profit 4), vegetables 1 ha (profit 1). What is one more worker worth at most?"),
        options: opt("1", "2", "4"),
        answer: "2",
    },
    deep: {
        label: L("Đối ngẫu: mô phỏng để kiểm giá bóng", "Duality: shadow prices checked by simulation"),
        goal: L("Tính giá bóng của lõi và vỏ rồi chạy bố cục với vỏ 5/phút. Theo mô hình, tối ưu = 20 + 1 × 2 = 22. Đạt ≥ 21,8 / phút khi mô phỏng.", "Give the shadow prices of a core and a shell; then your layout runs at shells 5/min: the model says optimum = 20 + 1 × 2 = 22. Reach ≥ 21.8 / min on the real core."),
        kind: "quiz",
        mods: { params: [{ k: "param", x: L21_SHELL_SRC[0], y: L21_SHELL_SRC[1], p1: per(5) }] },
        quiz: [
            { id: "core", q: L("Giá bóng của 1 lõi / phút?", "Shadow price of 1 core / min?"), options: opt("0", "1", "2", "4") },
            { id: "shell", q: L("Giá bóng của 1 vỏ / phút?", "Shadow price of 1 shell / min?"), options: opt("0", "1", "2", "4") },
        ],
        evaluate: ({ layout, answers }) => {
            const lp = l21Lp();
            const r = K.runContract(L21, layout, "deep");
            const v = r.g ? l21Value(r.g) : 0;
            const ok = answers?.core === fmtVi(lp.dual[0]) && answers?.shell === fmtVi(lp.dual[1]) && v >= 21.8;
            return {
                ok,
                lines: [L(`Đơn hình: giá bóng lõi ${fmtVi(lp.dual[0])}, vỏ ${fmtVi(lp.dual[1])}, tối ưu ở vỏ 5 = ${fmtVi(l21Lp(12, 5).value)} · đo được ${fmtVi(v)} (cần ≥ 21,8)`, `Simplex: shadow price core ${fmt(lp.dual[0])}, shell ${fmt(lp.dual[1])}; optimum at shells 5 = ${fmt(l21Lp(12, 5).value)} · your layout ${fmt(v)} (need ≥ 21.8)`)],
            };
        },
    },
    refs: [],
    ...NO_TEXT,
};
const l21Shell = route([[2, 1], [10, 1], [10, 3]], 1);
const l21Seal = [machine(10, 4, 0, RECIPE.SEAL), ...route([[11, 4], [23, 4]])];
const l21Asm = [...route([[6, 5], [6, 8], [14, 8]]), machine(15, 8, 0, RECIPE.ASSEMBLE), ...route([[16, 8], [22, 8], [22, 10], [23, 10]], 0)];
const L21_RR = [...route([[2, 4], [5, 4]]), place(6, 4, KIND.SPLIT, 0), ...route([[7, 4], [9, 4]]), ...l21Seal, ...l21Shell, ...l21Asm];
L21.refs = [
    { id: "rr", name: L("Chia luân phiên", "Round-robin split"), layout: L21_RR, expect: { cost: 81, foot: 56 } },
    { id: "prio", name: L("Bộ chia ưu tiên máy dán", "Splitter prioritising the sealer"), layout: [...route([[2, 4], [5, 4]]), place(6, 4, KIND.SPLIT, 0, SPLIT_MODE.PRIORITY, 1), ...route([[7, 4], [9, 4]]), ...l21Seal, ...l21Shell, ...l21Asm], expect: { cost: 82, foot: 56 } },
    {
        id: "arm",
        name: L("Băng lõi chạy qua, tay gắp cấp máy dán", "Core belt runs past, an inserter feeds the sealer"),
        layout: [
            ...route([[2, 4], [14, 4]]),
            machine(15, 4, 0, RECIPE.ASSEMBLE),
            ...route([[16, 4], [16, 10], [23, 10]], 0),
            ins(8, 3, 3),
            machine(8, 2, 0, RECIPE.SEAL),
            ...route([[2, 1], [8, 1]], 1),
            ...route([[9, 2], [23, 2], [23, 4]], 0),
        ],
        expect: { cost: 80, foot: 54 },
    },
];
// ───────────── danh mục ─────────────
export const LEVELS3 = [L13, L14, L15, L16, L17, L18, L19, L20, L21];
export const ISLANDS3 = [
    { id: "damvong", name: L("Đầm Vọng Triều", "Echo Tide Lagoon"), levels: ["tidetank", "clinic", "wellguard"] },
    { id: "caonguyen", name: L("Cao nguyên Gốm", "Kiln Highlands"), levels: ["heatloop", "batch"] },
    { id: "dautich", name: L("Bãi Dấu Tích", "Salvage Flats"), levels: ["coproduct", "mixedlots"] },
    { id: "kinhtuyen", name: L("Trạm Kinh Tuyến · đối chiếu bộ giải", "Meridian Station · solver check"), levels: ["mincut", "shadow"] },
];

// ─────────── lib/world/factory/levels4.ts ───────────
/**
 * Quần đảo Mạch Nguồn — màn 22–24 (Giai đoạn 2 · B4, BỘ LUẬT 4: đường thuỷ — luồng, bến sà lan, đèn khối / xích, sà lan). Đặc tả:
 * RESEARCH_CODEX.md §4 (đề 15 hàng đợi, đề 19 Petri / deadlock, đề 23–24 điều độ đa đảo · heuristic ↔ bộ giải), PLAN.md mục "B4".
 * Cùng khuôn màn 13–21 (levels3.ts): dự đoán có BÀN THỬ trên lõi thật → chấm LẠNH → 3 sao độc lập → câu chuyển giao → bài Sâu → ≥ 3
 * lời giải tham chiếu khác cấu trúc (test đối chiếu số đo, tests/world/factoryLevels4.test.ts).
 *
 * KHÔNG import levels2 lúc chạy (chỉ kiểu): levels2 gọi `bindLevels4` trao hàm chấm — phụ thuộc một chiều như levels3.
 */




// (trùng hệt levels3.ts) let K;
/** levels2 trao hàm chấm / tiện ích (gọi một lần khi nạp levels2) */
export function bindLevels4(kit) {
    K = kit;
}
// (trùng hệt levels3.ts) const SEC = TPS;
// (trùng hệt levels3.ts) const MIN = 60 * TPS;
// (trùng hệt levels.ts) const per = (perMin) => perMin * 60;
// (trùng hệt levels.ts) const fmt = (v) => (Math.round(v * 10) / 10).toString();
// (trùng hệt levels3.ts) const fmtVi = (v) => fmt(v).replace(".", ",");
/** "1 barge" / "2 barges" (chơi thử mù đợt 5: thẻ kết quả bản en ghi "1 barges") */
const nBarges = (n) => `${n} barge${n === 1 ? "" : "s"}`;
// (trùng hệt levels3.ts) const L = (vi, en) => ({ vi, en });
// (trùng hệt levels3.ts) const opt = (...ids) => ids.map((id) => ({ id, label: id }));
// (trùng hệt levels3.ts) const NO_TEXT = { explain: L("", ""), star3: L("", "") };
// (trùng hệt levels3.ts) const lock = (kind, x, y, dir, p0 = 0, p1 = 0, p2 = 0) => ({ kind, x, y, dir, p0, p1, p2, locked: true });
const crateSrc = (x, y, perMin) => lock(KIND.SOURCE, x, y, 0, ITEM.CRATE, per(perMin));
const crateSink = (x, y, label = 0) => lock(KIND.SINK, x, y, 0, ITEM.CRATE, label);
// (trùng hệt levels3.ts) const sinkOf = (g, label) => g.sinks.find((s) => s.label === label);
const crateRate = (g, label = 0) => sinkOf(g, label)?.minPerMin ?? 0;
const p95Of = (g) => (g.latency.p95 === null ? Infinity : g.latency.p95 / SEC);
const chest = (x, y, dir) => place(x, y, KIND.CHEST, dir, 24);
const bargesOf = (layout) => K.countLayout(layout, KIND.BARGE);
/** chu kỳ một sà lan (giây) khi kho luôn đủ hàng: đi + về (2 ô / s) + bốc + dỡ đủ 12 kiện */
export const shuttleCycle = (cells) => (2 * cells * BARGE_STEP + 2 * BARGE_CAP * DOCK_TICKS) / SEC;
/** thông lượng tối đa của một sà lan (kiện / phút) trên quãng `cells` ô */
export const shuttleRate = (cells) => (BARGE_CAP * 60) / shuttleCycle(cells);
/** biển giữa hai bờ: đất cả bản đồ (cao 1), nước x ∈ [x0, x1] (đáy 0), rồi các ô đất / đá thêm */
function sea(W, H, x0, x1, extra = []) {
    return [{ x0: 0, y0: 0, x1: W - 1, y1: H - 1, h: 1 }, { x0, y0: 0, x1, y1: H - 1, water: true, h: 0 }, ...extra];
}
const rock = (x0, y0, x1, y1) => ({ x0, y0, x1, y1, water: false, land: false, h: 1 });
const spit = (x0, y0, x1, y1) => ({ x0, y0, x1, y1, water: false, land: true, h: 1 });
const diagMemo = new WeakMap();
/**
 * Chơi thử mù đợt 3 · F19: vì sao sà lan đứng yên / chợ nhận 0 — chẩn đoán trên CHÍNH bố cục chạy lạnh: lỗi tĩnh của mạng luồng
 * (thiếu sà lan / bến, bến không quay vào kho / chợ, không luồng nào chạy vào bến, không có đường bốc → dỡ → bốc) rồi tới KẸT (vòng chờ
 * của lõi sau thời gian khởi động). null = không thấy lỗi đường thuỷ (thẻ kết quả dùng chẩn đoán nối băng chung).
 */
export function waterHint(spec, layout) {
    const hit = diagMemo.get(layout);
    if (hit !== undefined)
        return hit;
    let out = null;
    try {
        const s = K.buildSim(spec);
        for (const c of layout)
            s.setup(c);
        const { m, ents } = simMap(s);
        const st = waterIssue(m, ents);
        // lỗi tĩnh của cả mạng → một tuyến đứt trong khi tuyến khác chạy được (waterPartial) → kẹt
        out = st ? issueText(st) : waterPartial(m, ents);
        if (!out) {
            s.run(spec.warm);
            const j = waterJam(s);
            if (j)
                out = jamText(j, waterPlace(m, ents, j.at.x, j.at.y, (x, y) => !!(s.terrainAt(y * s.W + x)[2] & TER.WATER)));
        }
    }
    catch {
        out = null;
    }
    diagMemo.set(layout, out);
    return out;
}
/**
 * Chơi thử mù đợt 5 (màn 24): MỘT tuyến chạy được nhưng tuyến kia đứt — bến bốc của mỏ B không có đường luồng tới bến dỡ nào, sà lan B
 * đứng yên ở bến B. `waterIssue` chỉ báo khi KHÔNG tuyến nào chạy được, nên thẻ kết quả chỉ lặp gợi ý chung. Ở đây báo cả lỗi một phần
 * (sà lan không tới được bến bốc nào / bến bốc không tới được bến dỡ nào), dùng lại lời của waterDiag. Chỉ đọc bố cục, không đổi luật.
 */
function waterPartial(m, ents) {
    const cell = (e) => e.y * m.W + e.x;
    const loads = ents.filter((e) => e.kind === KIND.DOCK && e.p0 === 0);
    const drops = ents.filter((e) => e.kind === KIND.DOCK && e.p0 === 1);
    if (!loads.length || !drops.length)
        return null;
    const barges = ents.filter((e) => e.kind === KIND.BARGE);
    const names = bargeNames(barges.map(cell));
    const dead = (r) => {
        const d = deadEnd(m, r);
        return d ? { dead: d } : {};
    };
    for (const b of barges) {
        const r = reachFrom(m, b.x, b.y);
        if (!loads.some((d) => r.has(cell(d))))
            return issueText({ k: "noroute", x: b.x, y: b.y, role: 0, from: "barge", name: names.get(cell(b)), ...dead(r) });
    }
    for (const l of loads) {
        const r = reachFrom(m, l.x, l.y);
        if (!drops.some((d) => r.has(cell(d))))
            return issueText({ k: "noroute", x: l.x, y: l.y, role: 1, from: "load", ...dead(r) });
    }
    return null;
}
/** câu "vì sao" khi chưa đạt: nguyên nhân thật của đường thuỷ (nếu có) thay cho lời chung */
const whyWater = (spec, layout) => {
    const w = waterHint(spec, layout);
    return w ? { vi: w.vi, en: w.en } : null;
};
// ═════════════════════════ MÀN 22 · Chờ Đầy Hay Chạy Đúng Giờ? ═════════════════════════
// Hai bờ cách nhau một vịnh. Mỏ đá phía Tây phát 24 kiện / phút; chợ phía Đông. Có mũi đất (hàng 10) chìa ra giữa vịnh.
// Ý: thông lượng một sà lan = 12 / chu kỳ; luật "chờ đầy" KHÔNG tăng thông lượng khi nguồn chậm, chỉ làm hàng chờ lâu (Little L = λW).
const L22_SRC = [1, 4];
const L22_LEN = 17; // bến bốc (6,4) → bến dỡ (21,6): 15 + 2 ô
const L22_P95 = 35;
const L22_VAR_OPTS = ["24", "33", "45", "48"];
const l22Line = (secs) => [...route([[2, 4], [4, 4]]), chest(5, 4, 0), dock(6, 4, 2, 0, secs), ...laneRoute([[7, 4], [20, 4], [20, 6]]), dock(21, 6, 0, 1)];
export const L22 = {
    id: "bargeclock",
    n: 22,
    island: "thuylo",
    ruleset: 2,
    rs4: true,
    name: L("Chờ Đầy Hay Chạy Đúng Giờ?", "Wait Until Full, or Sail on Time?"),
    goal: L("Mỏ phía tây xuất 24 kiện/phút. Chợ phía đông cần hàng đều. Kéo luồng qua vịnh. Đặt bến bốc sát kho, bến dỡ sát chợ, rồi đặt sà lan. Mỗi sà lan chở được 12 kiện. Cho sà lan chờ đầy hay rời bến theo giờ? Hàng chờ càng lâu, chợ càng phàn nàn.", "The west quarry ships 24 crates/min; the east market wants a STEADY flow. Lay a lane across the bay, put a loading dock (by a store), an unloading dock (by the market) and a barge — it carries 12 crates. Should the loading dock wait until full, or send the barge on a timer? The longer crates wait, the louder the market grumbles."),
    band: L("Lớp 8–11 (chu kỳ, tốc độ trung bình, hàng đợi)", "Grades 8–11 (cycles, average rate, queues)"),
    W: 28,
    H: 13,
    terrain: sea(28, 13, 6, 21, [spit(6, 10, 14, 10)]),
    pre: [crateSrc(L22_SRC[0], L22_SRC[1], 24), crateSink(22, 6)],
    tools: ["belt", "chest", "lane", "oneway", "dockLoad", "dockUnload", "barge"],
    limits: { barge: 2, chest: 2, dockLoad: 2, dockUnload: 2 },
    splitModes: [SPLIT_MODE.RR],
    warm: 2 * MIN,
    win: 4 * MIN,
    gradeOpts: { warm: 2 * MIN, windows: 1, win: 4 * MIN, targets: [{ label: 0, item: ITEM.CRATE }] },
    axes: ["p95", "cost"],
    predict: {
        q: L(`Sà lan chở 12 kiện, chạy 2 ô/s. Mỗi chiều dài ${L22_LEN} ô. Bốc mất 3 s, dỡ mất 3 s. Kho luôn đủ hàng. Mỗi phút chở được tối đa mấy kiện?`, `A barge carries 12 crates at 2 tiles/s over ${L22_LEN} tiles each way; loading 3 s, unloading 3 s; the store is never empty. At most how many crates per minute?`),
        options: opt("24", "31", "42", "60"),
        answer: "31",
    },
    bench: {
        note: L(`Bàn thử có kho đầy ắp (nguồn 240/phút). Một sà lan chạy tuyến thẳng ${L22_LEN} ô và chỉ rời bến khi đầy. Đo số kiện chợ nhận mỗi phút.`, `Bench: an overflowing store (source 240/min), one wait-until-full barge on the straight ${L22_LEN}-tile line; crates/min at the market`),
        run: () => {
            const s = K.buildSim(L22, { params: [{ k: "param", x: L22_SRC[0], y: L22_SRC[1], p1: per(240) }] });
            for (const c of [...l22Line(0), barge(7, 3)])
                s.setup(c);
            s.run(2 * MIN);
            const e = s.entAt(22, 6);
            const a = s.got[e * 13 + ITEM.CRATE];
            s.run(3 * MIN);
            return Math.round((s.got[e * 13 + ITEM.CRATE] - a) / 3);
        },
        option: (v) => K.nearestOpt(opt("24", "31", "42", "60"), v),
        unit: L("(kiện / phút)", "(crates / min)"),
    },
    judge: ({ g, layout }) => {
        const r = crateRate(g);
        const p = p95Of(g);
        return {
            pass: r >= 22,
            opt: r >= 22 && p <= L22_P95,
            lines: [
                L(`Phút chợ nhận ít hàng nhất: ${fmtVi(r)} kiện/phút (cần ≥ 22)`, `Market got ${fmt(r)} crates/min in its worst minute (need ≥ 22)`),
                L(`95% số kiện đến chợ trong ${Number.isFinite(p) ? fmtVi(p) : "—"} s tính từ lúc rời mỏ (★2: ≤ ${L22_P95} s) · ${bargesOf(layout)} sà lan · vật tư C = ${g.cost}`, `95 % of crates reach the market within ${Number.isFinite(p) ? fmt(p) : "—"} s of leaving the quarry (★2: ≤ ${L22_P95} s) · ${nBarges(bargesOf(layout))} · materials C = ${g.cost}`),
            ],
        };
    },
    stars: {
        pass: L("Chợ nhận ≥ 22 kiện mỗi phút", "Market ≥ 22 crates every minute"),
        opt: L(`Thêm điều kiện: 95% số kiện đến nơi trong ≤ ${L22_P95} s (hàng không nằm chờ ở bến)`, `And 95 % of crates arrive within ≤ ${L22_P95} s (no crates idling at the dock)`),
        insight: L("Mùa cao điểm, mỏ xuất 48 kiện/phút. Đoán xem tuyến của bạn giao được mấy kiện mỗi phút.", "Peak season (48/min from the quarry): predict what your layout delivers"),
    },
    why: ({ g, layout }) => {
        const r = crateRate(g);
        const p = p95Of(g);
        const timed = layout.some((c) => c.k === "place" && c.kind === KIND.DOCK && (c.p0 ?? 0) === 0 && (c.p1 ?? 0) > 0);
        if (r < 22)
            return whyWater(L22, layout) ?? L(`Chợ chỉ nhận ${fmtVi(r)} kiện/phút. Một sà lan chở 12 kiện mỗi chu kỳ (đi, về, bốc, dỡ). Mỗi phút chở được 12 ÷ chu kỳ × 60 kiện. Chu kỳ quá 30 s thì không theo kịp mỏ xuất 24 kiện/phút. Rút ngắn luồng hoặc thêm sà lan.`, `The market got only ${fmt(r)} crates/min. A barge moves 12 crates per cycle (out + back + load + unload): 12 ÷ cycle × 60 per minute. With a cycle over 30 s it can't keep up with 24/min — shorten the water route or add a barge.`);
        return L(timed
            ? `Đủ ${fmtVi(r)} kiện/phút. 95% số kiện đến nơi trong ${fmtVi(p)} s. Rời bến theo giờ thì mỗi chuyến chở ít hơn, hàng khỏi chờ gom đủ 12 kiện. Sà lan dư sức chở nên vẫn giao kịp lượng hàng mỏ xuất (24 kiện/phút).`
            : `Đủ ${fmtVi(r)} kiện/phút, nhưng 95% số kiện mất tới ${fmtVi(p)} s mới đến nơi. Chờ đầy thì kiện đầu tiên phải đợi thêm 11 kiện. Tính ra đợi 11 ÷ 0,4 ≈ 28 s ở bến. Hàng chờ dài ra, còn thông lượng vẫn bằng lượng mỏ xuất: 24 kiện/phút. Định luật Little: L = λ·W.`, timed
            ? `A full ${fmt(r)} crates/min, 95 % within ${fmt(p)} s. Sailing on a timer: smaller loads, but no crate waits for 11 more. Throughput still equals the quarry's 24 because the barge has spare capacity.`
            : `A full ${fmt(r)} crates/min, but 95 % of crates take up to ${fmt(p)} s. Waiting until full: the first crate waits for 11 more — 11 ÷ 0.4 ≈ 28 s at the dock. Throughput can't rise (still the quarry's 24); only the queue grows. Little: L = λ·W.`);
    },
    formula: { vi: "thông lượng = 12 ÷ chu kỳ · chu kỳ = 2·quãng ÷ 2 ô/s + bốc + dỡ · Little: L = λ·W", en: "throughput = 12 ÷ cycle · cycle = 2·distance ÷ 2 tiles/s + load + unload · Little: L = λ·W" },
    hintOf: ({ layout }) => waterHint(L22, layout),
    hint: L("Nối băng từ mỏ đến kho. Xoay kho ra phía nước. Đặt bến bốc ngay trước kho, quay mặt vào kho. Kéo luồng đến ô nước sát chợ. Đặt bến dỡ quay vào chợ. Đặt sà lan cạnh luồng. Chạm bến bốc rồi bấm C để đổi cách rời bến.", "Belt from the quarry → a store (facing the water) → a loading dock right in front, facing the store. Drag a lane to the water tile by the market, add an unloading dock facing it, then a barge beside the lane. Tap the loading dock and press C to change its departure rule."),
    variant2: {
        label: L("Mùa cao điểm · 48 kiện/phút", "Peak season: 48/min"),
        desc: L("Mỏ xuất gấp đôi, lên 48 kiện/phút. Một sà lan còn theo kịp không?", "The quarry doubles to 48 crates/min. Can one barge keep up?"),
        mods: { params: [{ k: "param", x: L22_SRC[0], y: L22_SRC[1], p1: per(48) }] },
        q: L("Mỏ xuất 48 kiện/phút. Tuyến của bạn giao được mấy kiện mỗi phút?", "The quarry ships 48/min. How many crates/min does YOUR layout deliver?"),
        options: opt(...L22_VAR_OPTS),
        answerOf: ({ g }) => K.nearestWithin(opt(...L22_VAR_OPTS), crateRate(g), 3),
        why: {
            q: L("Vì sao một sà lan chỉ giao được ~31 kiện/phút dù kho luôn đầy?", "Why does one barge stall around 31/min even with a full store?"),
            options: [
                { id: "a", label: "Thông lượng = sức chở ÷ chu kỳ (12 kiện trong 23 s). Kho đầy giúp khỏi chờ, còn đường đi vẫn dài như cũ / Throughput = capacity ÷ cycle (12 / 23 s); a full store removes waiting, not the voyage" },
                { id: "b", label: "Bến dỡ chậm lại khi đông sà lan / The unloading dock slows when busy" },
                { id: "c", label: "Sà lan chạy chậm khi chở nặng / Loaded barges sail slower" },
            ],
            answer: "a",
        },
        formula: { vi: "12 ÷ (2·17 ÷ 2 + 3 + 3) s × 60 ≈ 31 kiện/phút", en: "12 ÷ (2·17 ÷ 2 + 3 + 3) s × 60 ≈ 31 crates/min" },
    },
    transfer: {
        q: L("Bài áp dụng. Phà chở 40 xe. Một chuyến đi về mất 20 phút, tính cả lúc xe lên và xuống phà. Mỗi giờ phà đưa được tối đa bao nhiêu xe qua sông?", "Transfer: a ferry takes 40 cars; a round trip (loading included) takes 20 min. At most how many cars cross per hour?"),
        options: opt("40", "80", "120", "200"),
        answer: "120",
    },
    deep: {
        label: L("Định luật Little ở bến", "Little's law at the dock"),
        goal: L("Mỏ xuất 36 kiện/phút. Giao ≥ 35 kiện/phút và đưa 95% số kiện đến nơi trong ≤ 32 s. Dùng tối đa 2 sà lan. Thông lượng mỗi sà lan ≤ 12 ÷ chu kỳ. Hàng chờ ở bến theo L = λ·W. Muốn W nhỏ, hãy cho sà lan ghé bến thường xuyên.", "The quarry ships 36 crates/min. Deliver ≥ 35/min AND 95 % of crates within ≤ 32 s, with at most 2 barges. Each barge moves ≤ 12 ÷ cycle; the dock queue obeys L = λ·W — a short W needs frequent barges."),
        kind: "play",
        mods: { params: [{ k: "param", x: L22_SRC[0], y: L22_SRC[1], p1: per(36) }] },
        evaluate: ({ layout }) => {
            const r = K.runContract(L22, layout, "deep");
            if (!r.g)
                return { ok: false, lines: [L(`Cách bố trí chưa hợp lệ: ${r.err}`, `Invalid layout: ${r.err}`)] };
            const v = crateRate(r.g);
            const p = p95Of(r.g);
            return {
                ok: v >= 35 && p <= 32 && bargesOf(layout) <= 2,
                lines: [L(`${fmtVi(v)} kiện/phút (cần ≥ 35) · 95% số kiện đến nơi trong ${Number.isFinite(p) ? fmtVi(p) : "—"} s (cần ≤ 32) · ${bargesOf(layout)} sà lan`, `${fmt(v)} crates/min (need ≥ 35) · 95 % within ${Number.isFinite(p) ? fmt(p) : "—"} s (need ≤ 32) · ${nBarges(bargesOf(layout))}`)],
            };
        },
        solution: L("Hai sà lan chạy trên luồng một chiều khép vòng. Chiếc này vừa rời bến thì chiếc kia đã tới, nên kiện hàng không phải chờ lâu. Đặt băng tải dọc mũi đất giúp rút ngắn luồng, nhưng hàng đi chậm trên băng (1 ô/s). Một sà lan chạy tuyến thẳng thì không chở kịp 36.", "Two barges on a one-way loop: one leaves as the other arrives, so crates never wait long at the dock. The spit shortens the water route but crates crawl along the belt (1 tile/s), and a single straight-line barge can't carry 36."),
    },
    refs: [
        { id: "straight", name: L("Tuyến thẳng · 1 sà lan · rời sau 3 s", "Straight line · 1 barge · leave after 3 s"), layout: [...l22Line(3), barge(7, 3)], expect: { rate: 24.25, cost: 51, p95: 32.5 } },
        {
            id: "loop",
            name: L("Luồng một chiều khép vòng · 2 sà lan · chờ đầy", "One-way loop · 2 barges · wait until full"),
            layout: [
                ...route([[2, 4], [4, 4]]),
                chest(5, 4, 0),
                dock(6, 4, 2, 0, 0),
                ...laneRoute([[7, 4], [20, 4], [20, 6]], true, 0),
                dock(21, 6, 0, 1),
                ...laneRoute([[21, 7], [21, 8], [6, 8], [6, 5]], true, 3),
                barge(12, 5),
                barge(16, 5),
            ],
            expect: { rate: 24, cost: 81, p95: 39.2 },
        },
        {
            id: "spit",
            name: L("Băng dọc mũi đất · 1 sà lan · rời sau 5 s", "Belt along the spit · 1 barge · leave after 5 s"),
            layout: [...route([[2, 4], [2, 10], [13, 10]]), chest(14, 10, 0), dock(15, 10, 2, 0, 5), ...laneRoute([[16, 10], [20, 10], [20, 6]]), dock(21, 6, 0, 1), barge(16, 11)],
            expect: { rate: 25, cost: 59, p95: 38.25 },
        },
    ],
    ...NO_TEXT,
};
// ═════════════════════════ MÀN 23 · Một Luồng, Hai Chiều ═════════════════════════
// Hai vịnh nối bằng EO một làn (x 12..17, hàng 7) qua vách đá; phía Bắc có lối vòng dài (hàng 0–1). Mỏ Tây 60 kiện / phút.
// Ý (đề 19 · lưới Petri): hai luật cục bộ hợp lý ("đi đường ngắn nhất", "ô trống thì tiến") gặp nhau giữa eo → KẸT vĩnh viễn. Ba cách phá
// vòng chờ: (1) giữ khối TRƯỚC khi vào (đèn khối có hướng + tách làn ở vịnh để chỗ chờ không nằm trên đường ra), (2) bỏ vòng: luồng một
// chiều vòng qua lối Bắc, (3) bỏ dùng chung: hai tuyến riêng, mỗi tuyến một sà lan.
const L23_SRC = [1, 7];
const L23_W = 30;
const L23_H = 15;
const L23_TERRAIN = sea(L23_W, L23_H, 6, 23, [rock(12, 2, 17, 6), rock(12, 8, 17, 14)]);
const L23_PASS = 45;
const L23_OPT_RATE = 55;
const L23_OPT_COST = 90;
const L23_VAR_OPTS = ["55", "66", "76"];
const l23QuayW = [...route([[2, 7], [4, 7]]), chest(5, 7, 0), dock(6, 7, 2, 0)];
/** một làn hai chiều suốt tuyến (bàn thử: hai sà lan không đèn) */
const l23Single = [...l23QuayW, ...laneRoute([[7, 7], [22, 7]]), dock(23, 7, 0, 1)];
const l23Split = (chain) => [
    ...l23QuayW,
    ...laneRoute([[7, 7], [10, 7]], true, 0),
    signal(11, 7, 0, chain),
    ...laneRoute([[12, 7], [17, 7]]),
    signal(18, 7, 2, chain),
    ...laneRoute([[18, 8], [23, 8]], true, 3),
    dock(23, 7, 0, 1),
    ...laneRoute([[22, 7], [19, 7]], true, 2),
    ...laneRoute([[11, 6], [6, 6]], true, 1),
];
/** điều kiện kẹt mà bố cục phá: có đèn → giữ-và-chờ; không đèn mà có luồng một chiều → vòng chờ; còn lại → dùng chung */
function l23Breaks(layout) {
    if (K.countLayout(layout, KIND.SIGNAL) > 0)
        return "hold";
    if (layout.some((c) => c.k === "place" && c.kind === KIND.LANE && (c.p0 ?? 0) === 1))
        return "circ";
    return "share";
}
/** không kẹt, không lỗi đường thuỷ mà vẫn thiếu: một sà lan chỉ chở ~31/phút (chơi thử mù đợt 3 — lời cũ luôn nói "vòng đỏ") */
function l23Few(r, layout) {
    if (r >= L23_PASS || bargesOf(layout) >= 2)
        return null;
    // chưa có sà lan nào (chấm bố cục trống): nói "chưa có sà lan", không "0 sà lan chỉ chở được ~31 kiện/phút" (chơi thử mù đợt 5)
    if (bargesOf(layout) === 0)
        return issueText({ k: "nobarge" });
    const short = L(`${fmtVi(r)} kiện/phút: cần ≥ 2 sà lan tránh được nhau.`, `${fmt(r)}/min: you need ≥ 2 barges that can pass.`);
    return { short, ...L(`Chợ nhận ${fmtVi(r)} kiện/phút và không có kẹt, nhưng ${bargesOf(layout)} sà lan chỉ chở được ~31 kiện/phút trên tuyến này. Cần ít nhất 2 sà lan, và phải cho chúng tránh nhau: luồng một chiều khép vòng, đèn khối ở hai miệng eo, hoặc mỗi sà lan một tuyến riêng.`, `The market gets ${fmt(r)} crates/min with no jam, but ${nBarges(bargesOf(layout))} carry only ~31/min on this route. You need at least 2 barges — and a way for them to pass: a closed one-way loop, block signals at both mouths of the strait, or one private route per barge.`) };
}
export const L23 = {
    id: "onelane",
    n: 23,
    island: "thuylo",
    ruleset: 2,
    rs4: true,
    name: L("Một Luồng, Hai Chiều", "One Lane, Two Ways"),
    goal: L(`Mỏ phía tây xuất 60 kiện/phút. Một sà lan chỉ chở được ~31 kiện/phút. Bạn cần nhiều sà lan, nhưng eo giữa hai vách đá chỉ đủ chỗ cho một luồng. Hai sà lan gặp nhau giữa eo sẽ kẹt mãi. Giao cho chợ ≥ ${L23_PASS} kiện/phút.`, `The west quarry ships 60 crates/min; one barge carries only ~31. You need several barges — but the strait through the cliffs is ONE lane wide, and two barges meeting in it are stuck forever. The market needs ≥ ${L23_PASS}/min.`),
    band: L("Lớp 11 đến đại học (lưới Petri, khóa, kẹt)", "Grade 11 → university (Petri nets, locks, deadlock)"),
    W: L23_W,
    H: L23_H,
    terrain: L23_TERRAIN,
    pre: [crateSrc(L23_SRC[0], L23_SRC[1], 60), crateSink(24, 7)],
    tools: ["belt", "split", "chest", "lane", "oneway", "dockLoad", "dockUnload", "signal", "chain", "barge"],
    limits: { barge: 3, chest: 3, dockLoad: 2, dockUnload: 2 },
    splitModes: [SPLIT_MODE.RR],
    warm: 3 * MIN,
    win: 4 * MIN,
    gradeOpts: { warm: 3 * MIN, windows: 1, win: 4 * MIN, targets: [{ label: 0, item: ITEM.CRATE }] },
    axes: ["rate", "cost"],
    predict: {
        q: L("Cho hai sà lan chạy chung một luồng hai chiều suốt tuyến, không có đèn. Sau 3 phút, chợ nhận mấy kiện mỗi phút?", "One two-way lane end to end, NO signals, two barges running. After 3 minutes, how many crates per minute reach the market?"),
        options: opt("0", "15", "31", "62"),
        answer: "0",
    },
    bench: {
        note: L("Bàn thử có hai sà lan chạy chung một luồng hai chiều, không có đèn. Đếm số kiện chợ nhận trong phút thứ 4.", "Bench: one two-way lane, two barges, no signals; crates/min at the market in minute 4"),
        run: () => {
            const s = K.buildSim(L23);
            for (const c of [...l23Single, barge(8, 8), barge(22, 8)])
                s.setup(c);
            s.run(3 * MIN);
            const e = s.entAt(24, 7);
            const a = s.got[e * 13 + ITEM.CRATE];
            s.run(MIN);
            return s.got[e * 13 + ITEM.CRATE] - a;
        },
        option: (v) => K.nearestOpt(opt("0", "15", "31", "62"), v),
        unit: L("(kiện / phút)", "(crates / min)"),
    },
    judge: ({ g, layout }) => {
        const r = crateRate(g);
        return {
            pass: r >= L23_PASS,
            opt: r >= L23_OPT_RATE && g.cost <= L23_OPT_COST,
            lines: [
                L(`Phút chợ nhận ít hàng nhất: ${fmtVi(r)} kiện/phút (cần ≥ ${L23_PASS})`, `Market got ${fmt(r)} crates/min in its worst minute (need ≥ ${L23_PASS})`),
                L(`${bargesOf(layout)} sà lan · ${K.countLayout(layout, KIND.SIGNAL)} đèn · vật tư C = ${g.cost} (★2: ≥ ${L23_OPT_RATE}/phút với C ≤ ${L23_OPT_COST})`, `${nBarges(bargesOf(layout))} · ${K.countLayout(layout, KIND.SIGNAL)} signals · materials C = ${g.cost} (★2: ≥ ${L23_OPT_RATE}/min with C ≤ ${L23_OPT_COST})`),
            ],
        };
    },
    stars: {
        pass: L(`Chợ nhận ≥ ${L23_PASS} kiện mỗi phút, không kẹt`, `Market ≥ ${L23_PASS} crates every minute, no jam`),
        opt: L(`Giao ≥ ${L23_OPT_RATE} kiện/phút với C ≤ ${L23_OPT_COST} (luồng càng dài càng tốn vật tư)`, `≥ ${L23_OPT_RATE}/min with materials C ≤ ${L23_OPT_COST} (long lanes cost materials)`),
        insight: L("Mỏ xuất 90 kiện/phút. Đoán xem hệ thống của bạn giao được mấy kiện mỗi phút.", "Quarry at 90/min: predict your layout's output"),
    },
    why: ({ g, layout }) => {
        const r = crateRate(g);
        const sig = K.countLayout(layout, KIND.SIGNAL);
        if (r < L23_PASS)
            return whyWater(L23, layout) ?? l23Few(r, layout) ?? L(`Chợ chỉ nhận ${fmtVi(r)} kiện/phút. Sà lan không kẹt hẳn nhưng chờ nhau (chờ ô, chờ đèn) quá lâu ở đoạn dùng chung. Cho sà lan giữ cả eo trước khi vào (đèn), làm luồng một chiều khép vòng, hoặc tách tuyến riêng.`, `Only ${fmt(r)} crates/min. The barges aren't fully jammed, but they wait on each other (for tiles or signals) too long on the shared stretch. Book the strait before entering (signals), close a one-way loop, or split into separate routes.`);
        return L(sig
            ? `${fmtVi(r)} kiện/phút. Đèn có hướng giữ cả eo cho sà lan trước khi nó vào. Hãy hình dung eo là một "token" trong lưới Petri. Mỗi lúc chỉ một sà lan giữ token đó. Chỗ chờ ở vịnh nằm ngoài đường ra, nên không còn vòng chờ.`
            : `Giao ${fmtVi(r)} kiện/phút mà không cần đèn. Với luồng một chiều (hoặc tuyến riêng), sà lan đi cùng chiều nên không có vòng chờ. Cách này cần luồng dài hơn hoặc thêm bến.`, sig
            ? `${fmt(r)} crates/min. Directional signals book the whole strait before a barge enters: the strait is a Petri-net token held by one barge at a time, and the waiting spots in the bays are off the exit path — no circular wait.`
            : `${fmt(r)} crates/min with no signals: one-way lanes (or separate routes) keep every barge moving the same way, so a circular wait can't form — paid for with longer lanes or extra docks.`);
    },
    formula: { vi: "kẹt ⇔ vòng chờ · đèn = giữ khối trước khi vào (token) · một chiều = bỏ vòng", en: "deadlock ⇔ circular wait · signal = hold the block before entering (token) · one-way = break the cycle" },
    hintOf: ({ g, layout }) => waterHint(L23, layout) ?? l23Few(crateRate(g), layout),
    hint: L("Đèn chỉ chặn sà lan đi theo chiều mũi tên. Đặt một đèn ở mỗi miệng eo. Xoay mũi tên vào eo. Dùng luồng một chiều để tách lối vào và lối ra ở vịnh. Sà lan chờ đèn sẽ không chắn đường sà lan đang ra.", "A signal only stops barges moving WITH its arrow: one at each mouth, arrows pointing into the strait. In each bay split the in- and out-lanes (one-way) so a barge waiting at a red light never sits on the path of one coming out."),
    variant2: {
        label: L("Mỏ tăng lên 90 kiện/phút", "Quarry up to 90/min"),
        desc: L("Mỏ xuất 90 kiện/phút. Với eo, đèn và số sà lan hiện có, bạn theo kịp không?", "The quarry ships 90/min. Can your strait, signals and fleet keep up?"),
        mods: { params: [{ k: "param", x: L23_SRC[0], y: L23_SRC[1], p1: per(90) }] },
        q: L("Mỏ xuất 90 kiện/phút. Tuyến của bạn giao được mấy kiện mỗi phút?", "Quarry at 90/min. How many crates/min does YOUR layout deliver?"),
        options: opt(...L23_VAR_OPTS),
        answerOf: ({ g }) => K.nearestWithin(opt(...L23_VAR_OPTS), crateRate(g), 4),
        why: {
            q: L("Vì sao thêm hàng mà chợ không nhận thêm?", "Why does more supply not raise deliveries?"),
            options: [
                { id: "a", label: "Đội sà lan và eo giới hạn lượng giao (sức chở ÷ chu kỳ). Mỏ vẫn đủ hàng / The bottleneck is the fleet / strait (capacity ÷ cycle), not the quarry" },
                { id: "b", label: "Kho ở bến đầy làm mỏ dừng hẳn / The quay store is full so the quarry stops for good" },
                { id: "c", label: "Hàng càng nhiều, đèn đỏ càng lâu / Signals stay red longer with more cargo" },
            ],
            answer: "a",
        },
    },
    transfer: {
        q: L("Bài áp dụng. Hai luồng xử lý (thread) đều cần khóa A và khóa B. Luồng 1 lấy A rồi chờ B. Luồng 2 lấy B rồi chờ A. Cách nào chắc chắn xử lý được kẹt?", "Transfer: two threads both need locks A and B; thread 1 takes A then waits for B, thread 2 takes B then waits for A. Which fix SURELY ends the deadlock?"),
        options: [
            { id: "order", label: "Các luồng đều lấy khóa cùng thứ tự (A trước B) / Every thread takes the locks in the same order (A before B)" },
            { id: "sleep", label: "Cho luồng 2 ngủ 1 ms / Let thread 2 sleep 1 ms" },
            { id: "fast", label: "Dùng máy nhanh hơn / A faster CPU" },
        ],
        answer: "order",
    },
    deep: {
        label: L("Bốn điều kiện kẹt (Coffman)", "The four deadlock conditions (Coffman)"),
        goal: L(`Chỉ kẹt khi đủ bốn điều kiện. Mỗi tài nguyên dùng chung chỉ một bên được giữ. Có giữ-và-chờ. Tài nguyên đã giữ thì không giành lại được. Cuối cùng là vòng chờ. Hãy dựng tuyến giao ≥ ${L23_PASS} kiện/phút. Chọn điều kiện mà bạn đã phá. Trò chơi sẽ kiểm tra theo cách bạn bố trí.`, `A deadlock needs ALL four conditions: exclusive sharing, hold-and-wait, no preemption, circular wait. Build a layout with ≥ ${L23_PASS} crates/min, then name the condition YOUR layout breaks (checked against the layout itself).`),
        kind: "quiz",
        quiz: [
            {
                id: "breaks",
                q: L("Cách bạn bố trí phá được điều kiện nào?", "Which condition does your layout break?"),
                options: [
                    { id: "hold", label: "Giữ-và-chờ: đèn giữ cả khối trước khi sà lan vào / Hold-and-wait: signals book the block before entering" },
                    { id: "circ", label: "Vòng chờ: luồng một chiều cho mọi sà lan đi cùng chiều / Circular wait: one-way lanes" },
                    { id: "share", label: "Dùng chung: mỗi tuyến chỉ có một sà lan, không chung luồng / Sharing: one barge per private route" },
                ],
            },
        ],
        evaluate: ({ layout, answers }) => {
            const r = K.runContract(L23, layout);
            const v = r.g ? crateRate(r.g) : 0;
            const want = l23Breaks(layout);
            return {
                ok: v >= L23_PASS && answers?.breaks === want,
                lines: [L(`${fmtVi(v)} kiện/phút (cần ≥ ${L23_PASS})`, `${fmt(v)} crates/min (need ≥ ${L23_PASS})`)],
            };
        },
        solution: L("Đèn phá giữ-và-chờ: giữ cả khối rồi mới vào. Luồng một chiều phá vòng chờ. Tuyến riêng bỏ việc dùng chung. Nếu có cả đèn và luồng một chiều, đèn quyết định đáp án.", "Signals → no hold-and-wait (take the whole block, then enter). One-way → no circular wait. Private routes → no sharing. If a layout has both signals and one-way lanes, the signals are what decides."),
    },
    refs: [
        { id: "signals", name: L("Đèn khối ở hai miệng eo + tách luồng ở vịnh · 2 sà lan", "Block signals at both mouths + split bay lanes · 2 barges"), layout: [...l23Split(false), barge(8, 5), barge(9, 5)], expect: { rate: 57.75, cost: 77, p95: 40.25 } },
        {
            id: "loop",
            name: L("Luồng một chiều vòng qua lối bắc · 3 sà lan · không đèn", "One-way loop via the north passage · 3 barges · no signals"),
            layout: [...l23QuayW, ...laneRoute([[7, 7], [22, 7]], true, 0), dock(23, 7, 0, 1), ...laneRoute([[23, 6], [23, 1], [6, 1], [6, 6]], true, 1), barge(8, 8), barge(10, 8), barge(20, 8)],
            expect: { rate: 60, cost: 99, p95: 22.7 },
        },
        {
            id: "twolines",
            name: L("Hai tuyến riêng (qua eo và qua lối bắc) · mỗi tuyến 1 sà lan", "Two private routes (strait + north) · one barge each"),
            layout: [
                ...route([[2, 7], [2, 7]], 0),
                place(3, 7, KIND.SPLIT, 0),
                ...route([[4, 7], [4, 7]], 0),
                chest(5, 7, 0),
                dock(6, 7, 2, 0),
                ...route([[3, 6], [3, 2], [4, 2]]),
                chest(5, 2, 0),
                dock(6, 2, 2, 0),
                ...laneRoute([[7, 7], [22, 7]]),
                dock(23, 7, 0, 1),
                barge(8, 8),
                ...laneRoute([[7, 2], [7, 1], [23, 1], [23, 4]]),
                dock(23, 5, 0, 1),
                place(24, 5, KIND.CHEST, 1, 24),
                ...route([[24, 6], [24, 6]], 1),
                barge(8, 2),
            ],
            expect: { rate: 57, cost: 124 },
        },
    ],
    ...NO_TEXT,
};
// ═════════════════════════ MÀN 24 · Đội Sà Lan Ba Đảo ═════════════════════════
// Mỏ A (bờ Tây Bắc, 36 / phút, xa chợ), mỏ B (đảo nhỏ giữa vịnh, 24 / phút, gần chợ), chợ C (bờ Đông). Tối đa 3 sà lan.
// Ý (đề 23–24 · điều độ): bộ điều độ có sẵn là HEURISTIC tham lam ("bến gần nhất, tránh bến đã có sà lan nhắm tới"). Trên một vòng chung
// nó dồn cả đội về mỏ gần (B) và để mỏ xa (A) ứ hàng — 3 sà lan chỉ giao 24 / phút. Cận trên do bộ giải LP tính từ chu kỳ từng tuyến
// (60 / phút); người chơi tự GÁN TUYẾN bằng mạng luồng riêng để tới gần cận đó. Khoảng cách LP (số sà lan liên tục) ↔ nghiệm nguyên.
const L24_A = [1, 3];
const L24_B = [14, 13];
/** quãng bến A (6,3) → bến chợ (23,7) và bến B (17,13) → bến chợ (23,9) trên tuyến hai chiều tham chiếu */
const L24_A_LEN = 21;
const L24_B_LEN = 10;
const L24_PASS = 45;
const L24_OPT = 57;
const L24_VAR_OPTS = ["60", "72", "81"];
/**
 * cận trên LP (kiện / phút) với `n` sà lan: max xA + xB, xA ≤ sA, xB ≤ sB, xA ≤ rA·nA, xB ≤ rB·nB, nA + nB ≤ n (nA, nB ≥ 0 thực) —
 * rA, rB = thông lượng một sà lan trên tuyến (chu kỳ khi kho đủ hàng)
 */
export function l24Bound(n, sA = 36, sB = 24) {
    const rA = shuttleRate(L24_A_LEN);
    const rB = shuttleRate(L24_B_LEN);
    const r = simplex([1, 1, 0, 0], [
        [1, 0, 0, 0],
        [0, 1, 0, 0],
        [1, 0, -rA, 0],
        [0, 1, 0, -rB],
        [0, 0, 1, 1],
    ], [sA, sB, 0, 0, n]);
    return { value: r.value, nA: r.x[2], nB: r.x[3], price: r.dual[4], rA, rB };
}
const l24SB = (mode) => (mode === "variant" ? 48 : 24);
const l24QuayA = [...route([[2, 3], [4, 3]]), chest(5, 3, 0), dock(6, 3, 2, 0)];
const l24QuayB = [...route([[15, 13], [15, 13]], 0), chest(16, 13, 0), dock(17, 13, 2, 0)];
/** bến dỡ riêng của tuyến A (kho đổ xuống chợ) / của tuyến B */
const l24DropA = [dock(23, 7, 0, 1), place(24, 7, KIND.CHEST, 1, 24)];
const l24DropB = [dock(23, 9, 0, 1), place(24, 9, KIND.CHEST, 3, 24)];
const l24ShuttleA = [...laneRoute([[7, 3], [22, 3], [22, 7]]), ...l24DropA];
const l24ShuttleB = [...laneRoute([[18, 13], [23, 13], [23, 10]]), ...l24DropB];
/** vòng một chiều riêng của mỏ A: bến A → Đông theo hàng 3 → xuống bến dỡ (23,7) → về Tây theo hàng 7 → lên bến A */
const l24LoopA = [...laneRoute([[7, 3], [23, 3], [23, 6]], true, 1), ...l24DropA, ...laneRoute([[22, 7], [6, 7], [6, 4]], true, 3)];
/** vòng chung một chiều qua A → chợ → B (bàn thử: điều độ tham lam) */
const l24Ring = [
    ...l24QuayA,
    ...l24QuayB,
    ...laneRoute([[7, 3], [23, 3], [23, 7]], true, 1),
    dock(23, 8, 0, 1),
    ...laneRoute([[23, 9], [23, 13], [18, 13]], true, 2),
    ...laneRoute([[17, 12], [17, 10], [6, 10], [6, 4]], true, 3),
    barge(8, 4),
    barge(12, 4),
    barge(16, 4),
];
/**
 * Chơi thử mù đợt 5, màn 24: người chơi kéo HAI tuyến (mỗi mỏ một luồng) nhưng cả hai cùng vào MỘT bến dỡ trước chợ (chợ chỉ giáp nước
 * một mặt) → hai tuyến chạm nhau thành một mạng chung, bộ điều độ tham lam dồn cả đội về mỏ B → 24 kiện/phút. Không có lỗi tĩnh / kẹt
 * nên thẻ kết quả chỉ lặp gợi ý chung "làm mạng luồng riêng" — người chơi tưởng mình đã làm đúng. Nhận ra mạng chung (một sà lan tới
 * được ≥ 2 bến bốc) và chỉ ô hai tuyến gặp nhau (bến dỡ chung). Chỉ là chữ: luật / số đo không đổi.
 */
function l24Herd(r, layout) {
    if (r >= L24_PASS)
        return null;
    try {
        const s = K.buildSim(L24);
        for (const c of layout)
            s.setup(c);
        const { m, ents } = simMap(s);
        const loads = ents.filter((e) => e.kind === KIND.DOCK && e.p0 === 0);
        const drops = ents.filter((e) => e.kind === KIND.DOCK && e.p0 === 1);
        const barges = ents.filter((e) => e.kind === KIND.BARGE);
        if (loads.length < 2 || barges.length < 2)
            return null;
        const cell = (e) => e.y * m.W + e.x;
        const shared = barges.some((b) => {
            const R = reachFrom(m, b.x, b.y);
            return loads.filter((d) => R.has(cell(d))).length >= 2;
        });
        if (!shared)
            return null;
        // chỗ hai tuyến gặp nhau: bến dỡ mà từ ≥ 2 bến bốc đều tới được
        const meet = drops.find((d) => loads.filter((l) => reachFrom(m, l.x, l.y).has(cell(d))).length >= 2);
        return {
            short: L("Hai tuyến chạm nhau: sà lan dồn về mỏ B, mỏ A ứ hàng.", "Your routes touch: barges crowd to B, A piles up."),
            ...L(`Hai tuyến của bạn chạm nhau${meet ? " ở bến dỡ chung (vòng vàng)" : ""} nên thành MỘT mạng luồng. Trên mạng chung, bộ điều độ tham lam dồn mọi sà lan về mỏ B gần chợ, mỏ A ứ hàng (chợ chỉ nhận ${fmtVi(r)} kiện/phút). Tách thành hai mạng không chạm nhau, mỗi mạng một bến dỡ riêng. Chợ chỉ giáp nước một mặt: đặt kho đệm ở ô bờ ngay trên hoặc dưới chợ, mũi tên kho chỉ vào chợ, rồi cho bến dỡ thứ hai quay vào kho đó.`, `Your two routes touch${meet ? " at the shared unloading dock (amber ring)" : ""}, so they form ONE lane network. On a shared network the greedy dispatcher sends every barge to quarry B, near the market, while A piles up (the market gets only ${fmt(r)} crates/min). Split them into two networks that never touch, each with its own unloading dock. The market has one water side only: put a buffer on the shore tile just above or below the market, arrow into the market, and face the second unloading dock at it.`),
            ...(meet ? { at: { x: meet.x, y: meet.y } } : {}),
        };
    }
    catch {
        return null;
    }
}
export const L24 = {
    id: "fleet",
    n: 24,
    island: "thuylo",
    ruleset: 2,
    rs4: true,
    name: L("Đội Sà Lan Ba Đảo", "A Fleet for Three Islands"),
    goal: L(`Mỏ A ở phía tây bắc, xa chợ, xuất 36 kiện/phút. Mỏ B trên đảo nhỏ gần chợ, xuất 24 kiện/phút. Bạn có tối đa 3 sà lan. Bộ điều độ có sẵn dùng một quy tắc đơn giản. Nó chọn bến gần nhất mà chưa có sà lan khác chạy tới. Bộ giải LP tính mức giao tối đa theo lý thuyết. Hãy giao cho chợ ≥ ${L24_PASS} kiện/phút.`, `Quarry A (north-west) ships 36 crates/min but is far from the market; quarry B (a small island) ships 24 and is close. You have at most 3 barges. The built-in dispatcher is greedy: nearest dock, avoiding docks another barge is heading for. An LP solver computes the theoretical ceiling. The market needs ≥ ${L24_PASS}.`),
    band: L("Đại học (điều độ, LP, tham lam và tối ưu)", "University (dispatching, LP, greedy vs optimal)"),
    W: 30,
    H: 17,
    terrain: sea(30, 17, 6, 23, [spit(13, 11, 16, 15)]),
    pre: [crateSrc(L24_A[0], L24_A[1], 36), crateSrc(L24_B[0], L24_B[1], 24), crateSink(24, 8)],
    tools: ["belt", "chest", "lane", "oneway", "dockLoad", "dockUnload", "signal", "barge"],
    limits: { barge: 3, chest: 4, dockLoad: 3, dockUnload: 3 },
    splitModes: [SPLIT_MODE.RR],
    warm: 3 * MIN,
    win: 4 * MIN,
    gradeOpts: { warm: 3 * MIN, windows: 1, win: 4 * MIN, targets: [{ label: 0, item: ITEM.CRATE }] },
    axes: ["rate", "cost"],
    predict: {
        q: L("Luồng một chiều khép vòng qua mỏ A, chợ rồi mỏ B. Ba sà lan chạy chung vòng này. Bộ điều độ tham lam tự chọn bến. Chợ nhận được bao nhiêu kiện mỗi phút?", "One one-way ring passes quarry A, the market, then quarry B. Three barges share it and the greedy dispatcher picks their docks. How many crates/min reach the market?"),
        options: opt("24", "48", "60"),
        answer: "24",
    },
    bench: {
        note: L("Trên bàn thử, ba sà lan dùng chung vòng A → chợ → B và chờ đầy hàng mới rời bến. Bộ điều độ tham lam chọn bến. Đếm số kiện chợ nhận mỗi phút.", "Bench: shared ring A → market → B, three wait-until-full barges, greedy dispatch; crates/min at the market"),
        run: () => Math.round(crateRate(K.runContract(L24, l24Ring).g)),
        option: (v) => K.nearestOpt(opt("24", "48", "60"), v),
        unit: L("(kiện / phút)", "(crates / min)"),
    },
    judge: ({ g, layout, mode }) => {
        const r = crateRate(g);
        const n = bargesOf(layout);
        const b = l24Bound(Math.max(1, n), 36, l24SB(mode));
        const pct = b.value > 0 ? (100 * r) / b.value : 0;
        return {
            pass: r >= L24_PASS,
            opt: r >= L24_OPT,
            lines: [
                L(`Chợ nhận ${fmtVi(r)} kiện/phút (cần ≥ ${L24_PASS}) · ${n} sà lan`, `Market ${fmt(r)} crates/min (need ≥ ${L24_PASS}) · ${nBarges(n)}`),
                L(`Với ${n} sà lan, LP tính mức tối đa là ${fmtVi(b.value)} (nA = ${fmtVi(b.nA)}, nB = ${fmtVi(b.nB)}) · đạt ${Math.round(pct)}% · vật tư C = ${g.cost}`, `LP ceiling with ${nBarges(n)}: ${fmt(b.value)} (nA = ${fmt(b.nA)}, nB = ${fmt(b.nB)}) → ${Math.round(pct)} % reached · materials C = ${g.cost}`),
            ],
        };
    },
    stars: {
        pass: L(`Chợ nhận ≥ ${L24_PASS} kiện mỗi phút`, `Market ≥ ${L24_PASS} crates every minute`),
        opt: L(`Giao ≥ ${L24_OPT} kiện/phút, gần mức tối đa 60 theo LP`, `≥ ${L24_OPT}/min — close to the LP ceiling of 60`),
        insight: L("Mỏ B tăng lên 48 kiện/phút. Đoán xem hệ thống của bạn giao được bao nhiêu kiện mỗi phút.", "Quarry B rises to 48/min: predict your layout's output"),
    },
    why: ({ g, layout, mode }) => {
        const r = crateRate(g);
        const n = bargesOf(layout);
        const b = l24Bound(Math.max(1, n), 36, l24SB(mode));
        if (r < L24_PASS)
            return whyWater(L24, layout) ?? l24Herd(r, layout) ?? L(`Chỉ giao được ${fmtVi(r)} kiện/phút. Khi sà lan dùng chung mạng luồng, bộ điều độ tham lam dồn cả đội về mỏ B vì gần hơn. Mỏ A ứ hàng. Bến bốc trên luồng chính còn chắn đường sà lan phía sau. Hãy tự chia tuyến, mỗi mỏ một mạng luồng riêng. Mạng nào có từ 2 sà lan trở lên thì làm luồng một chiều khép vòng.`, `Only ${fmt(r)} crates/min. On one shared network the greedy dispatcher herds every barge to the near quarry (B) while A piles up — and a loading dock on the main line blocks the barges behind it. Assign routes yourself: one lane network per quarry, and a one-way loop wherever a network carries 2+ barges.`);
        return L(`${fmtVi(r)} kiện/phút với ${n} sà lan, đạt ${Math.round((100 * r) / Math.max(1, b.value))}% mức tối đa theo LP (${fmtVi(b.value)}). LP cho phép tính "phần lẻ của sà lan" (nA = ${fmtVi(b.nA)}, nB = ${fmtVi(b.nB)}). Thực tế phải làm tròn vì sà lan tính theo chiếc. Theo giá bóng, thêm 1 sà lan sẽ giao thêm ${fmtVi(b.price)} kiện/phút.`, `${fmt(r)} crates/min with ${nBarges(n)} — ${Math.round((100 * r) / Math.max(1, b.value))} % of the LP ceiling (${fmt(b.value)}). The LP may use "fractional barges" (nA = ${fmt(b.nA)}, nB = ${fmt(b.nB)}); real barges come whole, so you round. The shadow price says what one more barge is worth: ${fmt(b.price)} crates/min.`);
    },
    formula: "max xA + xB · xA ≤ 36, xB ≤ 24, xA ≤ rA·nA, xB ≤ rB·nB, nA + nB ≤ n",
    hintOf: ({ g, layout }) => waterHint(L24, layout) ?? l24Herd(crateRate(g), layout),
    hint: L("Ở mỗi mỏ, kéo băng tải đến kho rồi đặt bến bốc. Gần chợ, đặt bến dỡ hướng vào kho cấp hàng thẳng cho chợ hoặc hướng thẳng vào chợ. Làm mạng luồng riêng cho từng mỏ. Nếu 2 sà lan dùng chung một mạng, hãy làm luồng một chiều khép vòng để tránh kẹt như màn trước.", "At each quarry: belt → store → loading dock. Near the market put an unloading dock facing a store that feeds the market (or the market itself). Give each quarry its own lane network; two barges on one network need a one-way loop, or they jam as in the last level."),
    variant2: {
        label: L("Mỏ B tăng lên 48 kiện/phút", "Quarry B up to 48/min"),
        desc: L("Mỏ B tăng gấp đôi lượng hàng, lên 48 kiện/phút. Sà lan tuyến B có chở kịp không?", "Quarry B doubles to 48 crates/min. Can route B's barge keep up?"),
        mods: { params: [{ k: "param", x: L24_B[0], y: L24_B[1], p1: per(48) }] },
        q: L("Mỏ B xuất 48 kiện/phút. Bạn giao được bao nhiêu kiện mỗi phút?", "Quarry B at 48/min. How many crates/min does YOUR layout deliver?"),
        options: opt(...L24_VAR_OPTS),
        answerOf: ({ g }) => K.nearestWithin(opt(...L24_VAR_OPTS), crateRate(g), 4),
        why: {
            q: L("Khi mỏ B có thêm hàng, ràng buộc nào của LP giới hạn lượng hàng chở được trên tuyến B?", "With quarry B richer, which LP constraint binds on route B?"),
            options: [
                { id: "a", label: "Sức chở của đội sà lan tuyến B (xB ≤ rB·nB ≈ 45 mỗi sà lan). Muốn chở thêm hàng từ B thì phải thêm sà lan cho tuyến B / Route B's fleet capacity (xB ≤ rB·nB ≈ 45 per barge): more B cargo needs more barges on B" },
                { id: "b", label: "Lượng hàng mỏ A xuất (xA ≤ 36) / Quarry A's supply (xA ≤ 36)" },
                { id: "c", label: "Bến dỡ quá tải / The unloading dock is overloaded" },
            ],
            answer: "a",
        },
        formula: "xB ≤ min(48, rB·nB) · rB = 12 ÷ (2·10 ÷ 2 + 6) s × 60 = 45",
    },
    transfer: {
        q: L("Bài áp dụng. Mỗi xe tuyến 1 chở được 30 người/giờ. Tuyến này cần chở 45 người/giờ. Mỗi xe tuyến 2 chở được 60 người/giờ. Tuyến này cần chở 30 người/giờ. Bạn có 2 xe. Theo LP, chia 1,5 + 0,5 xe là đủ. Xe phải tính theo chiếc. Chia xe thế nào để chở được nhiều người nhất?", "Transfer: two bus routes — route 1 moves 30 people/h per bus (demand 45), route 2 moves 60/h per bus (demand 30). You have 2 buses; the LP says 1.5 + 0.5 buses is enough. Buses come whole: what carries the most?"),
        options: [
            { id: "share", label: "Một xe chỉ chạy tuyến 1, xe kia luân phiên chạy cả hai tuyến / One bus fixed on route 1, the other alternating both" },
            { id: "fixed", label: "Mỗi tuyến có một xe riêng / One fixed bus per route" },
            { id: "both1", label: "Cả hai xe chạy tuyến 1 / Both buses on route 1" },
        ],
        answer: "share",
    },
    deep: {
        label: L("Giá bóng của một sà lan", "The shadow price of a barge"),
        goal: L("LP tính xem thêm một sà lan thì giao thêm được bao nhiêu kiện/phút. Đó là giá bóng của ràng buộc nA + nB ≤ n. Với 1 sà lan, giá bóng là bao nhiêu? Sau đó, hãy bố trí 3 sà lan để giao ≥ 58 kiện/phút, gần mức tối đa 60.", "The LP tells what one more barge is worth in crates/min (the shadow price of nA + nB ≤ n). With 1 barge, what is it? Then build a 3-barge layout reaching ≥ 58 crates/min (close to the 60 ceiling)."),
        kind: "quiz",
        quiz: [{ id: "price", q: L("Khi n = 1, giá bóng của một sà lan là bao nhiêu?", "A barge's shadow price at n = 1?"), options: opt("0", "27", "45") }],
        evaluate: ({ layout, answers }) => {
            const r = K.runContract(L24, layout);
            const v = r.g ? crateRate(r.g) : 0;
            const p = l24Bound(1).price;
            const want = K.nearestOpt(opt("0", "27", "45"), p);
            return {
                ok: answers?.price === want && v >= 58,
                lines: [L(`Bạn giao được ${fmtVi(v)} kiện/phút (cần ≥ 58)`, `Layout ${fmt(v)} crates/min (need ≥ 58)`)],
            };
        },
        solution: L("Khi n = 1, LP ưu tiên tuyến B vì gần chợ, mỗi chuyến mất ít thời gian hơn. Cần 0,53 sà lan để chở hết hàng ở B. Phần còn lại chạy tuyến A. Sà lan thứ hai chạy tuyến A và giao thêm 12 ÷ 27 s × 60 ≈ 27 kiện/phút. Với ba sà lan, cho 2 sà lan chạy vòng một chiều riêng của A và 1 sà lan chạy tuyến B. Tổng cộng đạt 60.", "At n = 1 the LP serves route B first (short, fast cycles) until B runs dry (0.53 of a barge) and spends the rest on A — so the next barge is worth one barge's rate on route A: 12 ÷ 27 s × 60 ≈ 27 crates/min. With three barges: a private one-way loop with 2 barges for A plus 1 barge on B reaches 60."),
    },
    refs: [
        { id: "shuttles", name: L("Hai tuyến riêng, đều đi hai chiều · 1 + 1 sà lan", "Two private two-way routes · 1 + 1 barges"), layout: [...l24QuayA, ...l24QuayB, ...l24ShuttleA, ...l24ShuttleB, barge(8, 4), barge(18, 14)], expect: { rate: 51, cost: 117 } },
        { id: "loop2", name: L("Vòng một chiều riêng cho A (2 sà lan) + tuyến B (1 sà lan)", "Private one-way loop for A (2 barges) + route B (1 barge)"), layout: [...l24QuayA, ...l24QuayB, ...l24LoopA, ...l24ShuttleB, barge(8, 4), barge(12, 4), barge(18, 14)], expect: { rate: 60, cost: 147, p95: 32.05 } },
        { id: "loop1", name: L("Vòng một chiều cho A (1 sà lan) + tuyến B (1 sà lan)", "One-way loop for A (1 barge) + route B (1 barge)"), layout: [...l24QuayA, ...l24QuayB, ...l24LoopA, ...l24ShuttleB, barge(8, 4), barge(18, 14)], expect: { rate: 51, cost: 137 } },
    ],
    ...NO_TEXT,
};
// ───────────── danh mục ─────────────
export const LEVELS4 = [L22, L23, L24];
export const ISLANDS4 = [{ id: "thuylo", name: L("Vịnh Thuỷ Lộ", "Waterway Bay"), levels: ["bargeclock", "onelane", "fleet"] }];

// ─────────── lib/world/factory/levels5.ts ───────────
/**
 * Quần đảo Mạch Nguồn — màn 25–27 (Giai đoạn 3 · B5, BỘ LUẬT 5: Trạm Kinh Tuyến — cửa phóng theo cửa sổ, bệ đón, bão từ). Đặc tả:
 * RESEARCH_CODEX.md §3 ("Trạm Kinh Tuyến": cửa sổ vận chuyển, dung lượng tải, mạng có dự phòng), §7 (giai đoạn 3 "Endgame liên vùng":
 * thử thách Pareto, lịch vận tải), đề 23–24 (kế hoạch tốt theo trung bình mà mong manh; seed giữ kín). PLAN.md mục "B5".
 * Cùng khuôn màn 13–24: dự đoán có BÀN THỬ trên lõi thật → chấm LẠNH → 3 sao độc lập → câu chuyển giao → bài Sâu → ≥ 3 lời giải tham
 * chiếu khác cấu trúc (test đối chiếu số đo, tests/world/factoryLevels5.test.ts).
 *
 * KHÔNG import levels2 lúc chạy (chỉ kiểu): levels2 gọi `bindLevels5` trao hàm chấm — phụ thuộc một chiều như levels3 / levels4.
 */


// (trùng hệt levels3.ts) let K;
/** levels2 trao hàm chấm / tiện ích (gọi một lần khi nạp levels2) */
export function bindLevels5(kit) {
    K = kit;
}
// (trùng hệt levels3.ts) const SEC = TPS;
// (trùng hệt levels3.ts) const MIN = 60 * TPS;
// (trùng hệt levels.ts) const per = (perMin) => perMin * 60;
// (trùng hệt levels.ts) const fmt = (v) => (Math.round(v * 10) / 10).toString();
// (trùng hệt levels3.ts) const fmtVi = (v) => fmt(v).replace(".", ",");
// (trùng hệt levels3.ts) const L = (vi, en) => ({ vi, en });
// (trùng hệt levels3.ts) const opt = (...ids) => ids.map((id) => ({ id, label: id }));
// (trùng hệt levels3.ts) const NO_TEXT = { explain: L("", ""), star3: L("", "") };
// (trùng hệt levels3.ts) const lock = (kind, x, y, dir, p0 = 0, p1 = 0, p2 = 0) => ({ kind, x, y, dir, p0, p1, p2, locked: true });
const quarry5 = (x, y, perMin, dir = 0) => lock(KIND.SOURCE, x, y, dir, ITEM.CRATE, per(perMin));
// (trùng hệt levels4.ts) const crateSink = (x, y, label = 0) => lock(KIND.SINK, x, y, 0, ITEM.CRATE, label);
const rate5 = (g, label = 0) => g.sinks.find((s) => s.label === label)?.minPerMin ?? 0;
/** cửa phóng (cỡ 0 thường / 1 lớn, pha giây) và bệ đón */
export const launch = (x, y, dir, big = false, phase = 0) => place(x, y, KIND.LAUNCH, dir, big ? 1 : 0, phase);
export const catcher = (x, y, dir) => place(x, y, KIND.CATCH, dir);
const launchesOf = (layout, big) => (big === undefined ? K.countLayout(layout, KIND.LAUNCH) : K.countLayout(layout, KIND.LAUNCH, big ? 1 : 0));
const catchesOf = (layout) => K.countLayout(layout, KIND.CATCH);
const RATE_S = launchRate(0);
const RATE_B = launchRate(1);
const PER_S = LAUNCH_SPEC[0].period;
const PER_B = LAUNCH_SPEC[1].period;
/** nền đất cả bản đồ (cao 1) + các dải "vực gió" (nước, đáy 0) + đất thêm */
function station(W, H, voids, extra = []) {
    return [{ x0: 0, y0: 0, x1: W - 1, y1: H - 1, h: 1 }, ...voids.map((v) => ({ ...v, water: true, h: 0 })), ...extra];
}
const land = (x0, y0, x1, y1) => ({ x0, y0, x1, y1, water: false, land: true, h: 1 });
// ═════════════════════════ MÀN 25 · Rẻ Hay Nhiều? ═════════════════════════
// Bãi đá phía Tây xuất 120 kiện / phút; cảng Kinh Tuyến bên kia vực gió 8 ô. Cửa thường 6 kiện / 6 s (60 / phút), cửa lớn 15 kiện / 10 s
// (90 / phút). Ý: thông lượng = N ÷ P (cửa lớn chở 2,5 lần mỗi lượt nhưng chỉ giao 1,5 lần), và KHÔNG có thiết kế tốt nhất — chỉ có thiết kế
// KHÔNG BỊ TRỘI (đường biên Pareto chi phí ↔ thông lượng). ★2 = không lời giải tham chiếu nào vừa rẻ hơn vừa giao nhiều hơn (hoặc bằng).
const L25_SRC = [1, 5];
const L25_PASS = 58;
const L25_VAR_OPTS = ["60", "90", "120", "150"];
const l25Out = (y) => (y === 5 ? route([[18, 5], [24, 5]]) : route([[18, y], [25, y], [25, y < 5 ? 4 : 6]]));
const l25One = (big) => [...route([[2, 5], [7, 5]]), launch(8, 5, 0, big), catcher(17, 5, 0), ...l25Out(5)];
/** bộ chia ở cửa bãi → hai hàng 3 / 7, mỗi hàng một cửa phóng + một bệ đón, gộp vào cảng từ Bắc / Nam */
const l25Two = (bigN, bigS) => [
    place(2, 5, KIND.SPLIT, 0),
    ...route([[2, 4], [2, 3], [7, 3]]),
    launch(8, 3, 0, bigN),
    catcher(17, 3, 0),
    ...l25Out(3),
    ...route([[2, 6], [2, 7], [7, 7]]),
    launch(8, 7, 0, bigS),
    catcher(17, 7, 0),
    ...l25Out(7),
];
export const L25_REFS = [
    { id: "one", name: L("Một cửa thường", "One standard gate"), layout: l25One(false), expect: { rate: 60, cost: 33 } },
    { id: "big", name: L("Một cửa lớn", "One large gate"), layout: l25One(true), expect: { rate: 90, cost: 47 } },
    { id: "two", name: L("Hai cửa thường, hai hàng", "Two standard gates, two rows"), layout: l25Two(false, false), expect: { rate: 120, cost: 76 } },
    { id: "bigsmall", name: L("Cửa lớn + cửa thường, hai hàng", "Large + standard gate, two rows"), layout: l25Two(true, false), expect: { rate: 120, cost: 90 } },
];
/** lời giải tham chiếu nào TRỘI (giao ≥ và vật tư ≤, ít nhất một vế hơn hẳn) bố cục (rate, cost)? */
export function l25DominatedBy(rate, cost) {
    for (const r of L25_REFS) {
        const rr = r.expect.rate ?? 0;
        const rc = r.expect.cost ?? Infinity;
        if (rr >= rate - 0.5 && rc <= cost && (rr > rate + 0.5 || rc < cost))
            return r;
    }
    return null;
}
export const L25 = {
    id: "paretogate",
    n: 25,
    island: "kinhphong",
    ruleset: 2,
    rs5: true,
    name: L("Rẻ Hay Nhiều?", "Cheap or Plenty?"),
    goal: L("Mỏ đá phía tây gửi 120 kiện/phút. Cảng Kinh Tuyến ở bên kia vực gió. Đặt cửa phóng ở mép vực, hướng về cảng, rồi đặt bệ đón trên đường bay. Cửa thường chở 6 kiện mỗi 6 s, cửa phóng lớn chở 15 kiện mỗi 10 s. Giao ≥ 58 kiện/phút, tốn ít vật tư nhất.", "The west quarry ships 120 crates/min; Meridian Port is across the wind gorge. Put a launch gate on the cliff edge facing the port and a catch pad on its flight line. A standard gate throws 6 crates every 6 s, a large one 15 every 10 s. Deliver ≥ 58/min using as few materials as you can."),
    band: L("Lớp 7–10 (tỉ số, tốc độ trung bình, so sánh hai tiêu chí)", "Grades 7–10 (ratios, average rate, two criteria)"),
    W: 28,
    H: 11,
    terrain: station(28, 11, [{ x0: 9, y0: 0, x1: 16, y1: 10 }]),
    pre: [quarry5(L25_SRC[0], L25_SRC[1], 120), crateSink(25, 5)],
    tools: ["belt", "split", "chest", "launch", "launchBig", "catch"],
    limits: { launch: 2, launchBig: 2, catch: 2 },
    splitModes: [SPLIT_MODE.RR],
    warm: 90 * SEC,
    win: MIN,
    gradeOpts: { warm: 90 * SEC, windows: 2, win: MIN, targets: [{ label: 0, item: ITEM.CRATE }] },
    axes: ["rate", "cost"],
    predict: {
        q: L("Mỗi lượt, cửa lớn chở 15 kiện, gấp 2,5 lần cửa thường (6 kiện). Nhưng cửa lớn mở mỗi 10 s, cửa thường mỗi 6 s. Kho luôn đủ hàng. Cửa lớn giao gấp mấy lần cửa thường?", "A large gate throws 15 crates per launch, 2.5× a standard gate's 6 — but it opens every 10 s instead of every 6 s. With plenty of stock, how many times more does the large gate deliver?"),
        options: opt("1", "1,5", "2,5", "4"),
        answer: "1,5",
    },
    bench: {
        note: L("Bàn thử: mỏ gửi 240 kiện/phút. Trên cùng tuyến, chạy một cửa thường rồi một cửa lớn. So số kiện mỗi phút.", "Bench: quarry at 240/min; one standard gate, then one large gate on the same line; compare crates/min"),
        run: () => {
            const mod = { params: [{ k: "param", x: L25_SRC[0], y: L25_SRC[1], p1: per(240) }] };
            const g = (big) => {
                const s = K.buildSim(L25, mod);
                for (const c of l25One(big))
                    s.setup(c);
                s.run(90 * SEC);
                const e = s.entAt(25, 5);
                const a = s.got[e * 13 + ITEM.CRATE];
                s.run(2 * MIN);
                return (s.got[e * 13 + ITEM.CRATE] - a) / 2;
            };
            return g(true) / Math.max(1, g(false));
        },
        option: (v) => K.nearestOpt(opt("1", "1,5", "2,5", "4"), v),
        unit: L("(lần)", "(times)"),
    },
    judge: ({ g }) => {
        const r = rate5(g);
        const dom = r >= L25_PASS ? l25DominatedBy(r, g.cost) : null;
        return {
            pass: r >= L25_PASS,
            opt: r >= L25_PASS && !dom,
            lines: [
                L(`Phút cảng nhận ít nhất: ${fmtVi(r)} kiện/phút (cần ≥ ${L25_PASS}) · vật tư C = ${g.cost}`, `Port's worst minute: ${fmt(r)} crates/min (need ≥ ${L25_PASS}) · materials C = ${g.cost}`),
                dom
                    ? L(`Bị trội: “${dom.name.vi}” giao ${dom.expect.rate}/phút với C = ${dom.expect.cost}. Rẻ hơn hoặc bằng, giao nhiều hơn hoặc bằng.`, `Dominated: "${dom.name.en}" delivers ${dom.expect.rate}/min for C = ${dom.expect.cost} — no more cost, no less cargo.`)
                    : L("Không bị trội: không lời giải mẫu nào vừa rẻ hơn vừa giao nhiều hơn bạn (★2: nằm trên đường biên Pareto).", "Not dominated: no sample solution is both cheaper and delivers more (★2: on the Pareto frontier)."),
            ],
        };
    },
    stars: {
        pass: L(`Cảng nhận ≥ ${L25_PASS} kiện mỗi phút`, `Port ≥ ${L25_PASS} crates every minute`),
        opt: L("Không bị trội: không lời giải mẫu nào vừa rẻ hơn vừa giao nhiều hơn", "Not dominated: no sample solution is both cheaper and delivers more"),
        insight: L("Mỏ tăng lên 180 kiện/phút. Đoán xem tuyến của bạn giao được mấy kiện mỗi phút.", "The quarry rises to 180/min: predict what your layout delivers"),
    },
    why: ({ g, layout }) => {
        const r = rate5(g);
        const nS = launchesOf(layout, false);
        const nB = launchesOf(layout, true);
        const cap = nS * RATE_S + nB * RATE_B;
        const dom = l25DominatedBy(r, g.cost);
        if (r < L25_PASS)
            return L(`Cảng chỉ nhận ${fmtVi(r)} kiện/phút. Cửa phóng chỉ bắn khi cửa sổ mở. Mỗi lượt chở tối đa N kiện. Thông lượng = N ÷ chu kỳ: cửa thường 6 ÷ 6 s = 60/phút, cửa lớn 15 ÷ 10 s = 90/phút. Kiểm tra xem cửa có hướng về cảng, bệ đón có đúng đường bay và trong tầm không?`, `The port got only ${fmt(r)} crates/min. A gate fires only when its window opens, at most N crates a time: throughput = N ÷ period — standard 6 ÷ 6 s = 60/min, large 15 ÷ 10 s = 90/min. Check: does the gate face the port, and is the catch pad on its flight line and in range?`);
        return L(`${fmtVi(r)} kiện/phút với C = ${g.cost}. Công suất các cửa: ${cap}/phút (${nS} thường × 60 + ${nB} lớn × 90), mỏ gửi 120. Thông lượng = min(mỏ, Σ N ÷ P). ${dom ? `Bố cục "${dom.name.vi}" giao ≥ mà rẻ hơn: phần vật tư dư không đổi ra kiện hàng nào.` : "Không có lời giải mẫu nào trội hơn bạn. Muốn nhiều hàng hơn thì phải trả thêm vật tư. Đó là đường biên Pareto."}`, `${fmt(r)} crates/min for C = ${g.cost}. Gate capacity ${cap}/min (${nS} standard × 60 + ${nB} large × 90) against a 120 quarry: throughput = min(quarry, Σ N ÷ P). ${dom ? `"${dom.name.en}" delivers at least as much for less — your extra materials buy no crates.` : "No sample solution beats you on both: more cargo costs more materials. That is the Pareto frontier."}`);
    },
    formula: { vi: "thông lượng = min(nguồn, Σ N ÷ P) · trội: rẻ hơn VÀ giao không ít hơn", en: "throughput = min(source, Σ N ÷ P) · dominated: cheaper AND no less cargo" },
    hint: L("Kéo băng từ mỏ đến mép vực. Đặt cửa phóng ở ô cuối, mũi tên hướng về cảng. Bên kia vực, đặt bệ đón cùng hàng, trong tầm bay (cửa thường 10 ô, cửa lớn 16 ô). Nối băng từ bệ đón đến cảng. Bộ chia tách luồng sang hai hàng.", "Belt from the quarry to the cliff edge; put a launch gate on the last tile with its arrow toward the port. Across the gorge, a catch pad on the same row within range (standard 10 tiles, large 16), then a belt to the port. A splitter makes two rows."),
    variant2: {
        label: L("Mỏ tăng lên 180 kiện/phút", "Quarry up to 180/min"),
        desc: L("Mỏ gửi 180 kiện/phút. Cửa phóng của bạn có chở kịp không?", "The quarry ships 180 crates/min. Can your gates keep up?"),
        mods: { params: [{ k: "param", x: L25_SRC[0], y: L25_SRC[1], p1: per(180) }] },
        q: L("Mỏ gửi 180 kiện/phút. Tuyến của bạn giao mấy kiện mỗi phút?", "Quarry at 180/min. How many crates/min does YOUR layout deliver?"),
        options: opt(...L25_VAR_OPTS),
        answerOf: ({ g }) => K.nearestWithin(opt(...L25_VAR_OPTS), rate5(g), 4),
        why: {
            q: L("Mỏ gửi thêm mà cảng vẫn nhận như cũ. Vì sao?", "More supply, but the port doesn't get more. Why?"),
            options: [
                { id: "a", label: "Các cửa chạy hết công suất Σ N ÷ P. Muốn giao thêm phải thêm cửa / The gates already run at Σ N ÷ P — more cargo needs more gates" },
                { id: "b", label: "Bệ đón chậm lại khi đông hàng / Catch pads slow down when busy" },
                { id: "c", label: "Băng tải không chở nổi 180 / The belt can't carry 180" },
            ],
            answer: "a",
        },
        formula: { vi: "min(180, Σ N ÷ P): 1 thường 60 · 1 lớn 90 · 2 thường 120", en: "min(180, Σ N ÷ P): 1 standard 60 · 1 large 90 · 2 standard 120" },
    },
    transfer: {
        q: L("Bài áp dụng. Xe A chở 40 người, 20 phút một chuyến. Xe B chở 25 người, 10 phút một chuyến. Giá thuê A gấp đôi B. Mỗi giờ, xe nào chở được nhiều người hơn?", "Transfer: bus A carries 40 people every 20 min, bus B carries 25 every 10 min; A costs twice as much. Which moves more people per hour?"),
        options: [
            { id: "b", label: "Xe B: 150 người/giờ, hơn A (120) và rẻ hơn. A bị trội / Bus B: 150/h beats A's 120 and is cheaper — A is dominated" },
            { id: "a", label: "Xe A, vì mỗi chuyến chở nhiều hơn / Bus A, it carries more per trip" },
            { id: "eq", label: "Bằng nhau / The same" },
        ],
        answer: "b",
    },
    deep: {
        label: L("Đường biên Pareto", "The Pareto frontier"),
        goal: L("Mỏ tăng lên 150 kiện/phút. Hãy giao ≥ 140 kiện/phút với vật tư C ≤ 100. Có thể dùng cả cửa thường lẫn cửa lớn. Bộ chia luân phiên bỏ qua nhánh đầy, nên cửa còn chỗ sẽ nhận hàng dư.", "The quarry rises to 150/min. Deliver ≥ 140/min with materials C ≤ 100. You may mix standard and large gates; a round-robin splitter skips a full branch, so whichever gate has room takes the overflow."),
        kind: "play",
        mods: { params: [{ k: "param", x: L25_SRC[0], y: L25_SRC[1], p1: per(150) }] },
        evaluate: ({ layout }) => {
            const r = K.runContract(L25, layout, "deep");
            if (!r.g)
                return { ok: false, lines: [L(`Bố trí chưa hợp lệ: ${r.err}`, `Invalid layout: ${r.err}`)] };
            const v = rate5(r.g);
            return {
                ok: v >= 140 && r.g.cost <= 100,
                lines: [L(`${fmtVi(v)} kiện/phút (cần ≥ 140) · vật tư C = ${r.g.cost} (cần ≤ 100)`, `${fmt(v)} crates/min (need ≥ 140) · materials C = ${r.g.cost} (need ≤ 100)`)],
            };
        },
        solution: L("Một cửa lớn (90) và một cửa thường (60) vừa đủ 150. Hai cửa lớn phí vật tư vì thừa công suất, hai cửa thường chỉ chở được 120. Điểm này nằm trên đường biên: muốn rẻ hơn thì phải giao ít hàng hơn.", "One large gate (90) plus one standard (60) is exactly 150. Two large gates waste materials on spare capacity; two standard gates cap at 120. This point sits on the frontier: anything cheaper must carry less."),
    },
    refs: L25_REFS,
    ...NO_TEXT,
};
// ═════════════════════════ MÀN 26 · Hai Nhịp Phóng ═════════════════════════
// Mỏ A (đảo Tây, 60 / phút) dùng cửa thường (chu kỳ 6 s), mỏ B (đảo Bắc, 90 / phút) dùng cửa lớn (chu kỳ 10 s). Cả hai bắn vào MỘT bệ đón
// ở trạm. Bệ cần 1 s dọn sàn: hai khoang đáp cách nhau < 1 s thì khoang sau hoãn → mất hẳn một lượt.
// Ý (BCNN / ƯCLN — định lý số dư Trung Hoa): hai lịch 6 s và 10 s trùng lại sau BCNN(6, 10) = 30 s; trùng được KHI VÀ CHỈ KHI độ lệch pha
// chia hết cho ƯCLN(6, 10) = 2 → lệch pha LẺ thì không bao giờ tranh sàn.
const L26_A = [1, 8];
const L26_B = [14, 0];
const L26_PASS = 130;
const L26_OPT = 148;
const L26_VAR_OPTS = ["90", "108", "120", "150"];
const l26Out = route([[15, 8], [18, 8]]);
const l26Feed = (phaseA, phaseB, bigA = false) => [
    ...route([[2, 8], [5, 8]]),
    launch(6, 8, 0, bigA, phaseA),
    ...route([[14, 1], [14, 2]]),
    launch(14, 3, 1, true, phaseB),
];
/** một bệ đón chung ở (14, 8) */
const l26Shared = (phaseA, phaseB, bigA = false) => [...l26Feed(phaseA, phaseB, bigA), catcher(14, 8, 0), ...l26Out];
export const L26 = {
    id: "twobeats",
    n: 26,
    island: "kinhphong",
    ruleset: 2,
    rs5: true,
    name: L("Hai Nhịp Phóng", "Two Launch Rhythms"),
    goal: L("Mỏ A ở đảo tây gửi 60 kiện/phút qua cửa thường (mở mỗi 6 s). Mỏ B ở đảo bắc gửi 90 kiện/phút qua cửa phóng lớn (mở mỗi 10 s). Hai khoang đáp cách nhau dưới 1 s thì khoang sau phải chờ và mất lượt đó. Chạm cửa phóng để chỉnh pha. Giao cho trạm ≥ 130 kiện/phút.", "Quarry A (west isle) ships 60 crates/min through a standard gate that opens every 6 s; quarry B (north isle) ships 90/min through a large gate every 10 s. If two capsules land less than 1 s apart, the later one is postponed and that launch is lost. Tap a gate to set its phase. Deliver ≥ 130/min to the station."),
    band: L("Lớp 6–9 (BCNN, ƯCLN, lịch tuần hoàn)", "Grades 6–9 (LCM, GCD, periodic schedules)"),
    W: 24,
    H: 16,
    terrain: [{ x0: 0, y0: 0, x1: 23, y1: 15, water: true, h: 0 }, land(0, 6, 6, 10), land(9, 0, 17, 3), land(13, 6, 21, 12)],
    pre: [quarry5(L26_A[0], L26_A[1], 60), quarry5(L26_B[0], L26_B[1], 90, 1), crateSink(19, 8)],
    tools: ["belt", "split", "chest", "launch", "launchBig", "catch"],
    limits: { launch: 2, launchBig: 2, catch: 2 },
    splitModes: [SPLIT_MODE.RR],
    warm: 90 * SEC,
    win: MIN,
    gradeOpts: { warm: 90 * SEC, windows: 2, win: MIN, targets: [{ label: 0, item: ITEM.CRATE }], probe: (sim) => sim.x5?.collide ?? 0 },
    axes: ["rate", "cost"],
    predict: {
        q: L("Cửa A phóng mỗi 6 s, cửa B mỗi 10 s. Cả hai bắt đầu ở giây 0 và nhắm cùng một bệ đón. Cứ bao nhiêu giây thì hai khoang lại tranh chỗ đáp?", "Gate A fires every 6 s, gate B every 10 s, both starting at second 0 and aimed at ONE catch pad. Every how many seconds do two capsules fight for the pad?"),
        options: opt("6", "10", "16", "30", "60"),
        answer: "30",
    },
    bench: {
        note: L("Bàn thử: hai cửa cùng pha 0, chung một bệ đón. Ghi lại lúc hai khoang tranh chỗ đáp rồi đo thời gian giữa hai lần liên tiếp.", "Bench: one shared catch pad, both gates at phase 0; record each landing clash and measure the gap between clashes"),
        run: () => {
            const s = K.buildSim(L26);
            for (const c of l26Shared(0, 0))
                s.setup(c);
            const at = [];
            let last = 0;
            for (let t = 0; t < 3 * MIN; t++) {
                s.step();
                const c = s.x5?.collide ?? 0;
                if (c > last)
                    at.push(s.tick);
                last = c;
            }
            return at.length >= 2 ? (at[at.length - 1] - at[at.length - 2]) / SEC : 0;
        },
        option: (v) => K.nearestOpt(opt("6", "10", "16", "30", "60"), v),
        unit: L("(giây)", "(seconds)"),
    },
    judge: ({ g, layout }) => {
        const r = rate5(g);
        const clash = g.probe ? g.probe.max - g.probe.min : 0;
        return {
            pass: r >= L26_PASS,
            opt: r >= L26_OPT && clash === 0 && catchesOf(layout) === 1,
            lines: [
                L(`Phút trạm nhận ít nhất: ${fmtVi(r)} kiện/phút (cần ≥ ${L26_PASS})`, `Station's worst minute: ${fmt(r)} crates/min (need ≥ ${L26_PASS})`),
                L(`Tranh chỗ đáp trong 2 phút đo: ${clash} lần · ${catchesOf(layout)} bệ đón · vật tư C = ${g.cost} (★2: ≥ ${L26_OPT}/phút, 0 lần tranh, chỉ 1 bệ đón)`, `Landing clashes in the 2 measured minutes: ${clash} · ${catchesOf(layout)} catch pad(s) · materials C = ${g.cost} (★2: ≥ ${L26_OPT}/min, 0 clashes, a single catch pad)`),
            ],
        };
    },
    stars: {
        pass: L(`Trạm nhận ≥ ${L26_PASS} kiện mỗi phút`, `Station ≥ ${L26_PASS} crates every minute`),
        opt: L(`≥ ${L26_OPT}/phút, không lần nào tranh chỗ đáp, chỉ dùng MỘT bệ đón`, `≥ ${L26_OPT}/min, zero landing clashes, with ONE catch pad`),
        insight: L("Bệ đón cũ hơn, cần 2 s dọn sàn. Đoán xem tuyến của bạn còn giao mấy kiện mỗi phút.", "An older catch pad needs 2 s to clear: predict what your layout delivers"),
    },
    why: ({ g, layout }) => {
        const r = rate5(g);
        const clash = g.probe ? g.probe.max - g.probe.min : 0;
        if (clash > 0)
            return L(`${fmtVi(r)} kiện/phút, có ${clash} lần tranh chỗ đáp trong 2 phút. Hai lịch 6 s và 10 s cứ sau BCNN(6, 10) = 30 s lại trùng, mỗi lần mất cả một lượt phóng. Hai lịch chỉ trùng khi độ lệch pha chia hết cho ƯCLN(6, 10) = 2. Hãy chọn độ lệch pha LẺ.`, `${fmt(r)} crates/min with ${clash} landing clash(es) in 2 min. A 6 s and a 10 s schedule realign every LCM(6, 10) = 30 s and each clash costs a whole launch. They can only coincide when the phase gap is a multiple of GCD(6, 10) = 2 — pick an ODD gap.`);
        return L(catchesOf(layout) > 1
            ? `${fmtVi(r)} kiện/phút, không tranh chỗ đáp. Mỗi cửa có bệ đón riêng nên pha nào cũng được. Bạn tốn thêm một bệ và băng gộp (C = ${g.cost}).`
            : `${fmtVi(r)} kiện/phút, không tranh chỗ đáp dù chung một bệ đón. Khoảng cách giữa hai lần đáp luôn có dạng (độ lệch pha + bội của 2). Độ lệch pha lẻ nên khoảng cách luôn ≥ 1 s.`, catchesOf(layout) > 1
            ? `${fmt(r)} crates/min, zero clashes: each gate has its own pad, so any phase works — at the price of an extra pad and a merge belt (C = ${g.cost}).`
            : `${fmt(r)} crates/min, zero clashes on one shared pad: every landing gap has the form (phase gap + a multiple of 2), and an odd phase gap keeps it ≥ 1 s.`);
    },
    formula: { vi: "trùng mỗi BCNN(6, 10) = 30 s · trùng ⇔ độ lệch pha ⋮ ƯCLN(6, 10) = 2", en: "realign every LCM(6, 10) = 30 s · clash ⇔ phase gap divisible by GCD(6, 10) = 2" },
    hint: L("Mỏ A: kéo băng ra mép đảo tây, đặt cửa thường hướng đông. Mỏ B: kéo băng xuống mép đảo bắc, đặt cửa lớn hướng nam. Đặt bệ đón ở ô hai đường bay giao nhau trên trạm rồi nối băng đến cảng. Chạm cửa phóng (hoặc bấm C) để đổi pha.", "Quarry A: belt to the west isle's edge, a standard gate facing east. Quarry B: belt to the north isle's edge, a large gate facing south. Their flight lines cross on one station tile — put the catch pad there and belt it to the port. Tap a gate (or press C) to change its phase."),
    variant2: {
        label: L("Bệ đón cần 2 s dọn sàn", "Catch pad needs 2 s to clear"),
        desc: L("Bệ đón cũ hơn, cần 2 s để dọn sàn. Lệch pha lẻ còn đủ để khỏi tranh chỗ đáp?", "An older pad needs 2 s between landings. Is an odd phase gap still enough?"),
        mods: { rs5: { cool: 2 * SEC } },
        q: L("Bệ cần 2 s dọn sàn. Bạn giao được mấy kiện mỗi phút?", "With 2 s to clear, how many crates/min does YOUR layout deliver?"),
        options: opt(...L26_VAR_OPTS),
        answerOf: ({ g }) => K.nearestWithin(opt(...L26_VAR_OPTS), rate5(g), 4),
        why: {
            q: L("Vì sao dọn sàn mất 2 s thì chung một bệ sẽ tranh chỗ đáp?", "Why can't a shared pad avoid clashes once clearing takes 2 s?"),
            options: [
                { id: "a", label: "Khoảng cách ngắn nhất giữa hai lần đáp chỉ là 0 hoặc 1 s (ƯCLN = 2). Cả hai đều < 2 s / The closest landing gap can only be 0 or 1 s (GCD = 2) — both under 2 s" },
                { id: "b", label: "Khoang bay chậm hơn / Capsules fly slower" },
                { id: "c", label: "Cửa lớn phóng nhiều hàng hơn / The large gate throws more" },
            ],
            answer: "a",
        },
        formula: { vi: "khoảng cách nhỏ nhất = khoảng cách từ độ lệch pha đến bội ƯCLN gần nhất ≤ ƯCLN ÷ 2 = 1 s < 2 s", en: "smallest gap = distance from the phase gap to the nearest multiple of the GCD ≤ GCD ÷ 2 = 1 s < 2 s" },
    },
    transfer: {
        q: L("Bài áp dụng. Đèn A nháy mỗi 4 s, đèn B nháy mỗi 6 s. B nháy sau A 1 s. Hai đèn có bao giờ nháy cùng lúc không?", "Transfer: lamp A blinks every 4 s, lamp B every 6 s, B starting 1 s after A. Do they ever blink together?"),
        options: [
            { id: "never", label: "Không bao giờ: 1 không chia hết cho ƯCLN(4, 6) = 2 / Never: 1 is not a multiple of GCD(4, 6) = 2" },
            { id: "12", label: "Cứ 12 s một lần (BCNN) / Every 12 s (the LCM)" },
            { id: "24", label: "Cứ 24 s một lần / Every 24 s" },
        ],
        answer: "never",
    },
    deep: {
        label: L("Lịch tuần hoàn và ƯCLN", "Periodic schedules and the GCD"),
        goal: L("Ghép thử cửa mới có chu kỳ 9 s với cửa 6 s, dùng chung bệ cần 1 s dọn sàn. Trong 9 độ lệch pha 0, 1, …, 8 s, mấy độ lệch giúp tránh tranh chỗ đáp hoàn toàn? Rồi dựng tuyến của bạn: ≥ 148 kiện/phút, 0 lần tranh, chỉ một bệ đón.", "Suppose a new 9 s gate pairs with a 6 s gate on one pad that needs 1 s to clear. Of the 9 phase gaps 0, 1, …, 8 s, how many NEVER clash? Then build yours: ≥ 148/min, zero clashes, a single catch pad."),
        kind: "quiz",
        quiz: [{ id: "gaps", q: L("Mấy độ lệch pha (0–8 s) giúp tránh tranh chỗ đáp?", "How many phase gaps (0–8 s) never clash?"), options: opt("0", "3", "6", "9") }],
        evaluate: ({ layout, answers }) => {
            const r = K.runContract(L26, layout);
            const v = r.g ? rate5(r.g) : 0;
            const clash = r.g?.probe ? r.g.probe.max - r.g.probe.min : 1;
            const want = String(clashFreeGaps(6, 9, 1));
            return {
                ok: answers?.gaps === want && v >= L26_OPT && clash === 0 && catchesOf(layout) === 1,
                lines: [L(`${fmtVi(v)} kiện/phút (cần ≥ ${L26_OPT}) · ${clash} lần tranh · ${catchesOf(layout)} bệ đón`, `${fmt(v)} crates/min (need ≥ ${L26_OPT}) · ${clash} clash(es) · ${catchesOf(layout)} catch pad(s)`)],
            };
        },
        solution: L("ƯCLN(6, 9) = 3. Khoảng cách giữa hai lần đáp có dạng (độ lệch + bội của 3). Độ lệch chia hết cho 3 (0, 3, 6) sẽ có lúc trùng. Các độ lệch còn lại (1, 2, 4, 5, 7, 8) luôn cách ≥ 1 s. Vậy có 6 độ lệch an toàn.", "GCD(6, 9) = 3, so landing gaps look like (phase gap + a multiple of 3): gaps divisible by 3 (0, 3, 6) eventually coincide; the other six (1, 2, 4, 5, 7, 8) always stay ≥ 1 s apart — 6 safe gaps."),
    },
    refs: [
        {
            id: "twopads",
            name: L("Mỗi cửa một bệ đón, pha tuỳ ý", "A pad per gate, any phase"),
            layout: [...route([[2, 8], [5, 8]]), launch(6, 8, 0), ...route([[14, 1], [16, 1], [16, 2]]), launch(16, 3, 1, true), catcher(16, 7, 1), catcher(14, 8, 0), ...l26Out],
            expect: { rate: 150, cost: 66 },
        },
        { id: "odd", name: L("Chung một bệ, lệch pha 1 s", "One shared pad, 1 s phase gap"), layout: l26Shared(0, 1), expect: { rate: 150, cost: 56 } },
        { id: "bigbig", name: L("Hai cửa lớn, lệch pha 5 s", "Two large gates, 5 s phase gap"), layout: l26Shared(0, 5, true), expect: { rate: 150, cost: 70 } },
    ],
    ...NO_TEXT,
};
/** số độ lệch pha d ∈ [0, b) (giây) để hai lịch chu kỳ a, b KHÔNG BAO GIỜ có hai lần cách nhau < cool giây — duyệt một chu kỳ BCNN */
export function clashFreeGaps(a, b, cool) {
    const gcd = (x, y) => (y ? gcd(y, x % y) : x);
    const lcm = (a * b) / gcd(a, b);
    let n = 0;
    for (let d = 0; d < b; d++) {
        let ok = true;
        for (let i = 0; i < lcm / a && ok; i++)
            for (let j = -1; j <= lcm / b && ok; j++) {
                const dt = Math.abs(i * a - (j * b + d));
                if (dt < cool)
                    ok = false;
            }
        if (ok)
            n++;
    }
    return n;
}
// ═════════════════════════ MÀN 27 · Bão Từ Không Báo Trước ═════════════════════════
// Hai mỏ phía Tây (A ở Bắc, B ở Nam — mỗi mỏ 90 kiện / phút) → cảng Đông bên kia vực 10 ô; giữa vực có ba đảo con. Vực chia ba HÀNH LANG
// (hàng 0–4 · 5–9 · 10–14); bão từ đóng MỘT hành lang 40–60 s. Bản đồ công khai: bão ở hành lang BẮC. Chấm ★2 trên 6 SEED KÍN: mỗi seed một
// cơn bão — hành lang, thời điểm, độ dài giữ kín (mỗi hành lang hai lần).
// Ý (n − 1, học thuộc seed): bố cục né đúng cơn bão đã thấy (chỉ chạy tuyến Nam) đạt bản đồ công khai nhưng rớt khi bão đổi chỗ. Dự phòng
// thật: bỏ đi BẤT KỲ một tuyến, tuyến còn lại vẫn đủ 88 — và các tuyến phải ở HÀNH LANG KHÁC NHAU (chung hành lang = hỏng cùng lúc).
// Hai mỏ độc lập → dự phòng không đi qua bộ chia (bộ chia luân phiên vẫn đổ nửa dòng vào nhánh tắc tới khi nhánh đầy — đo ở PLAN "B5").
const L27_A = [1, 2];
const L27_B = [1, 12];
const L27_W = 32;
const L27_H = 15;
const L27_PASS = 88;
const L27_GAP = [8, 17];
/** ba hành lang (hàng) */
export const L27_BANDS = [
    [0, 4],
    [5, 9],
    [10, 14],
];
const L27_WARM = 2 * MIN;
const L27_WIN = MIN;
const L27_WINDOWS = 4;
const storm = (band, from, dur) => ({ x0: L27_GAP[0], x1: L27_GAP[1], y0: L27_BANDS[band][0], y1: L27_BANDS[band][1], from, to: from + dur });
/** cơn bão công khai: hành lang Bắc, 50 s, bắt đầu 50 s sau khởi động */
export const L27_PUBLIC = [storm(0, L27_WARM + 50 * SEC, 50 * SEC)];
/** mulberry32 — số giả ngẫu nhiên tất định */
function rng(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
/** hạt giống kín của bộ chấm (không hiện trong trò chơi) */
const HIDDEN_SEED = 0x6b742705;
/** 6 cơn bão kín: mỗi hành lang hai lần (xáo thứ tự), bắt đầu trong cửa sổ đo, dài 40–60 s — tất định theo `seed` */
export function l27HiddenStorms(seed = HIDDEN_SEED, n = 6) {
    const r = rng(seed);
    const bands = Array.from({ length: n }, (_, i) => i % 3);
    for (let i = bands.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [bands[i], bands[j]] = [bands[j], bands[i]];
    }
    return bands.map((b) => {
        const dur = (40 + Math.floor(r() * 21)) * SEC;
        const lo = L27_WARM + 5 * SEC;
        const hi = L27_WARM + L27_WINDOWS * L27_WIN - dur - 5 * SEC;
        return storm(b, lo + Math.floor(r() * (hi - lo)), dur);
    });
}
const l27Scen = (layout) => l27HiddenStorms().map((f, i) => ({ id: `s${i + 1}`, label: L(`Bão bất ngờ ${i + 1}`, `Surprise storm ${i + 1}`), layout, mod: { rs5: { faults: [f] } } }));
const worstOf = (scen) => (scen?.length ? Math.min(...scen.map((s) => s.min)) : 0);
const passedOf = (scen) => scen?.filter((s) => s.min >= L27_PASS).length ?? 0;
/** hành lang của mỗi cửa phóng bắn qua vực (theo hàng) — cửa nhỏ, cửa lớn */
function routesOf(layout) {
    const out = [];
    for (const c of layout)
        if (c.k === "place" && c.kind === KIND.LAUNCH && c.x < L27_GAP[0]) {
            const band = L27_BANDS.findIndex(([a, b]) => c.y >= a && c.y <= b);
            if (band >= 0)
                out.push({ band, big: (c.p0 ?? 0) === 1 });
        }
    return out;
}
const bandsUsed = (layout) => [...new Set(routesOf(layout).map((r) => r.band))].sort();
const BAND_NAME = [L("Bắc", "North"), L("Giữa", "Middle"), L("Nam", "South")];
/** từ cửa mỏ (2, y0) tới hàng y rồi sang đông tới x = 6 */
const l27Lead = (y0, y) => (y === y0 ? route([[2, y], [6, y]]) : route([[2, y0], [2, y], [6, y]]));
/** cảng (29, 7): băng từ bệ đón ở (18, y) sang đông tới cột 28 rồi dọc vào ô (28, 7) — trỏ đông vào cảng */
const l27Tail = (y) => route([[19, y], [28, y], [28, 7]], 0);
/** mỏ (A: hàng 2 · B: hàng 12) → một cửa lớn bắn thẳng qua vực ở hàng y */
const l27Big = (y0, y) => [...l27Lead(y0, y), launch(7, y, 0, true), catcher(18, y, 0), ...l27Tail(y)];
/** chuỗi trung chuyển qua đảo con ở hàng y: cửa thường (7) → bệ đón (12) → cửa thường (13) → bệ đón (18) */
const l27Relay = (y0, y) => [...l27Lead(y0, y), launch(7, y, 0), catcher(12, y, 0), launch(13, y, 0), catcher(18, y, 0), ...l27Tail(y)];
const L27_A_ROW = L27_A[1];
const L27_B_ROW = L27_B[1];
const L27_REFS = [
    { id: "south", name: L("Một cửa lớn ở hành lang Nam (né cơn bão đã thấy)", "One large gate in the South corridor (dodging the storm you saw)"), layout: l27Big(L27_B_ROW, 12), expect: { rate: 90, robust: 28, cost: 54 } },
    { id: "twobig", name: L("Mỗi mỏ một cửa lớn: Bắc + Nam", "A large gate per quarry: North + South"), layout: [...l27Big(L27_A_ROW, 2), ...l27Big(L27_B_ROW, 12)], expect: { rate: 105, robust: 105, cost: 107 } },
    { id: "bigrelay", name: L("Cửa lớn Nam + chuỗi trung chuyển nhỏ Bắc", "Large gate South + small relay chain North"), layout: [...l27Big(L27_B_ROW, 12), ...l27Relay(L27_A_ROW, 2)], expect: { rate: 102, robust: 83, cost: 113 } },
    { id: "samelane", name: L("Hai cửa lớn chung hành lang Giữa", "Two large gates sharing the Middle corridor"), layout: [...l27Big(L27_A_ROW, 6), ...l27Big(L27_B_ROW, 8)], expect: { rate: 180, robust: 59, cost: 107 } },
];
const L27_DEEP_COST = 120;
export const L27 = {
    id: "hiddenstorm",
    n: 27,
    island: "kinhphong",
    ruleset: 2,
    rs5: { faults: L27_PUBLIC },
    name: L("Bão Từ Không Báo Trước", "The Unannounced Storm"),
    goal: L(`Mỏ A (bắc) và mỏ B (nam) đều gửi 90 kiện/phút. Cảng ở bên kia vực rộng 10 ô. Bão từ đóng một hành lang (Bắc, Giữa hoặc Nam) trong 40–60 s, mọi khoang bay qua đó đều phải chờ. Trên bản đồ này, bão đánh vào hành lang Bắc. Khi chấm ★2, game thử thêm 6 cơn bão bất ngờ, mỗi cơn đánh vào một nơi khác. Cảng cần ≥ ${L27_PASS} kiện mỗi phút.`, `Quarry A (north) and quarry B (south) each ship 90 crates/min to a port across a 10-tile gorge. A magnetic storm closes ONE corridor (North, Middle or South) for 40–60 s and every capsule crossing it is postponed. On this map the storm hits the North — but the ★2 grader also runs 6 SURPRISE storms, each striking somewhere else. The port needs ≥ ${L27_PASS} crates every minute.`),
    band: L("Lớp 10 đến đại học (độ tin cậy, dự phòng n − 1, quá khớp)", "Grade 10 → university (reliability, n − 1 redundancy, overfitting)"),
    W: L27_W,
    H: L27_H,
    terrain: station(L27_W, L27_H, [{ x0: L27_GAP[0], y0: 0, x1: L27_GAP[1], y1: L27_H - 1 }], [land(12, 1, 13, 3), land(12, 6, 13, 8), land(12, 11, 13, 13)]),
    pre: [quarry5(L27_A[0], L27_A[1], 90), quarry5(L27_B[0], L27_B[1], 90), crateSink(29, 7)],
    tools: ["belt", "split", "chest", "launch", "launchBig", "catch"],
    limits: { launch: 6, launchBig: 3, catch: 6 },
    splitModes: [SPLIT_MODE.RR],
    warm: L27_WARM,
    win: L27_WIN,
    gradeOpts: { warm: L27_WARM, windows: L27_WINDOWS, win: L27_WIN, targets: [{ label: 0, item: ITEM.CRATE }] },
    axes: ["rate", "robust"],
    scenarios: (layout) => l27Scen(layout),
    predict: {
        q: L("Chỉ chạy mỏ B với một cửa lớn phóng qua hành lang Nam. Bão trên bản đồ này ở hành lang Bắc nên cảng vẫn nhận đủ 90 kiện/phút. Thử thêm 6 cơn bão bất ngờ, mỗi hành lang gặp bão hai lần. Qua bao nhiêu cơn bão mà phút nào cũng ≥ 88 kiện?", "Run quarry B only: one large gate across the South corridor. On this map the storm hits the North, so the port gets a full 90/min. The grader runs 6 surprise storms, each corridor stormed twice. In how many storms does it stay ≥ 88 every minute?"),
        options: opt("6", "4", "2", "0"),
        answer: "4",
    },
    bench: {
        note: L("Bàn thử: chỉ một cửa lớn ở hành lang Nam. Thử 6 cơn bão bất ngờ rồi đếm số cơn bão mà phút nào cũng ≥ 88 kiện.", "Bench: one large gate in the South corridor, graded on the 6 surprise storms; count the storms with ≥ 88 every minute"),
        run: () => passedOf(K.runContract(L27, l27Big(L27_B_ROW, 12)).scen),
        option: (v) => K.nearestOpt(opt("6", "4", "2", "0"), v),
        unit: L("(cơn bão qua được)", "(storms passed)"),
    },
    judge: ({ g, layout, scen }) => {
        const r = rate5(g);
        const w = worstOf(scen);
        const ok = passedOf(scen);
        const used = bandsUsed(layout);
        return {
            pass: r >= L27_PASS,
            opt: r >= L27_PASS && !!scen?.length && w >= L27_PASS,
            lines: [
                L(`Bản đồ công khai: phút ít hàng nhất ở cảng ${fmtVi(r)} kiện/phút (cần ≥ ${L27_PASS}) · hành lang: ${used.map((b) => BAND_NAME[b].vi).join(", ") || "—"}`, `Public map: port's worst minute ${fmt(r)} crates/min (need ≥ ${L27_PASS}) · corridors used: ${used.map((b) => BAND_NAME[b].en).join(", ") || "—"}`),
                L(`Bão bất ngờ: qua ${ok}/${scen?.length ?? 0} · phút ít hàng nhất ${fmtVi(w)} kiện/phút (★2: cả 6 cơn ≥ ${L27_PASS}) · vật tư C = ${g.cost}`, `Surprise storms: ${ok}/${scen?.length ?? 0} passed · worst minute ${fmt(w)} crates/min (★2: all 6 ≥ ${L27_PASS}) · materials C = ${g.cost}`),
            ],
        };
    },
    stars: {
        pass: L(`Bản đồ công khai: cảng nhận ≥ ${L27_PASS} kiện mỗi phút`, `Public map: port ≥ ${L27_PASS} crates every minute`),
        opt: L(`Qua cả 6 cơn bão bất ngờ: ≥ ${L27_PASS} kiện mỗi phút, dù bão ở hành lang nào`, `All 6 surprise storms ≥ ${L27_PASS} every minute, wherever the storm strikes`),
        insight: L("Mùa bão: Bắc và Nam cùng gặp bão 70 s. Đoán xem tuyến của bạn có trụ nổi không.", "Storm season: North and South storm together for 70 s — predict whether your network holds"),
    },
    why: ({ g, layout, scen }) => {
        const r = rate5(g);
        const routes = routesOf(layout);
        const used = bandsUsed(layout);
        const ok = passedOf(scen);
        const w = worstOf(scen);
        if (r < L27_PASS)
            return L(`Bản đồ công khai chỉ được ${fmtVi(r)} kiện/phút. Bão ở hành lang Bắc giữ khoang bay qua đó lại 50 s. Một cửa thường chỉ chở 60 kiện/phút, chưa đủ ${L27_PASS}. Hãy dùng cửa lớn, hoặc chạy cả hai mỏ.`, `Only ${fmt(r)} crates/min on the public map: the North storm holds capsules crossing it for 50 s, and a standard gate carries only 60/min (< ${L27_PASS}). Use a large gate, or run both quarries.`);
        if (scen?.length && w < L27_PASS) {
            const same = routes.length > 1 && used.length === 1;
            const weak = used.length > 1 && routes.some((x) => !x.big);
            return L(`Bản đồ công khai đạt ${fmtVi(r)}, nhưng chỉ qua ${ok}/${scen.length} cơn bão bất ngờ (phút ít hàng nhất ${fmtVi(w)}). ${same
                ? "Hai tuyến cùng đi một hành lang. Một cơn bão hạ cả hai, nên đó chưa phải dự phòng."
                : weak
                    ? `Có hai hành lang, nhưng khi tuyến cửa lớn gặp bão, tuyến còn lại chỉ chở 60 kiện/phút, chưa đủ ${L27_PASS}.`
                    : "Bạn đã né đúng cơn bão mình thấy. Đó là “học tủ”: bão đến hành lang của bạn là mất hàng."} Dự phòng n − 1: mất tuyến nào thì các tuyến còn lại vẫn phải đủ ${L27_PASS} kiện/phút, và không được chung hành lang.`, `${fmt(r)} on the public map, but only ${ok}/${scen.length} surprise storms pass (worst minute ${fmt(w)}). ${same
                ? "Both routes share one corridor: a single storm takes out both — that is not redundancy."
                : weak
                    ? `Two corridors, but when the large-gate route storms, the other carries only 60/min (< ${L27_PASS}).`
                    : "You dodged the storm you saw — “studying for one test”: a storm in your corridor stops everything."} n − 1 redundancy: remove ANY one route and the rest must still carry ${L27_PASS}/min, through different corridors.`);
        }
        return L(`Qua bản đồ công khai (${fmtVi(r)}) và ${ok}/${scen?.length ?? 0} cơn bão bất ngờ (phút ít hàng nhất ${fmtVi(w)}), dùng ${used.length} hành lang. Bão ở hành lang nào, tuyến kia vẫn đủ ${L27_PASS} kiện/phút. Đó là dự phòng n − 1. Mỗi mỏ có tuyến riêng nên hàng không bị dồn vào nhánh đang tắc.`, `Passes the public map (${fmt(r)}) and ${ok}/${scen?.length ?? 0} surprise storms (worst minute ${fmt(w)}) with ${used.length} corridors: whichever corridor storms, the other still carries ${L27_PASS}/min — n − 1 redundancy, and with one route per quarry no cargo gets stuck in a jammed branch.`);
    },
    formula: { vi: "n − 1: với mọi tuyến k, Σ công suất các tuyến còn lại ≥ 88 · đạt bản đồ công khai ≠ qua bão bất ngờ", en: "n − 1: for every route k, Σ capacity of the other routes ≥ 88 · passing the public map ≠ passing surprise storms" },
    hint: L("Cửa lớn có tầm 16 ô, đủ vượt thẳng qua vực. Cửa thường chỉ phóng xa 10 ô nên phải ghé đảo con: đặt bệ đón hướng đông, ngay sau đó là cửa thường. Mỗi mỏ có thể có tuyến riêng. Đổi hàng đặt băng để chọn hành lang (Bắc: hàng 0–4, Giữa: 5–9, Nam: 10–14).", "Large gates fly 16 tiles and cross in one go; standard gates fly 10, so they hop via an islet: a catch pad facing east with a standard gate right behind it. Each quarry can have its own route — the row you run the belt on picks the corridor (North rows 0–4, Middle 5–9, South 10–14)."),
    variant2: {
        label: L("Mùa bão: Bắc và Nam cùng lúc", "Storm season: North and South at once"),
        desc: L("Hai cơn bão cùng đóng hành lang Bắc và Nam trong 70 s. Tuyến của bạn còn chạy không?", "Two storms close North and South together for 70 s. Does your network survive?"),
        mods: { rs5: { faults: [storm(0, L27_WARM + 55 * SEC, 70 * SEC), storm(2, L27_WARM + 55 * SEC, 70 * SEC)] } },
        q: L(`Bắc và Nam cùng gặp bão 70 s. Tuyến bạn có giữ ≥ ${L27_PASS} kiện mỗi phút không?`, `North and South stormed together for 70 s. Does YOUR network keep ≥ ${L27_PASS} crates every minute?`),
        options: [
            { id: "ok", label: `Vẫn ≥ ${L27_PASS} mỗi phút / Still ≥ ${L27_PASS} every minute` },
            { id: "fail", label: `Có phút tụt dưới ${L27_PASS} / Some minute drops below ${L27_PASS}` },
        ],
        answerOf: ({ g }) => (rate5(g) >= L27_PASS ? "ok" : "fail"),
        why: {
            q: L("Vì sao dự phòng n − 1 không đủ khi hai hành lang cùng gặp bão?", "Why doesn't n − 1 redundancy save you when two corridors storm at once?"),
            options: [
                { id: "a", label: "n − 1 chỉ chịu được mất MỘT tuyến. Mất hai tuyến cần n − 2 (thêm tuyến hoặc kho đệm đủ lâu) / n − 1 only covers losing ONE route; two at once needs n − 2 (more routes or a long enough buffer)" },
                { id: "b", label: "Bộ chia hỏng khi có bão / Splitters break in storms" },
                { id: "c", label: "Bão làm cửa phóng chậm lại vĩnh viễn / Storms slow the gates forever" },
            ],
            answer: "a",
        },
    },
    transfer: {
        q: L("Bài áp dụng. Một bệnh viện cần 90 kW. Hai máy phát chạy song song, mỗi máy 60 kW. Một máy hỏng thì sao?", "Transfer: a hospital needs 90 kW and runs two 60 kW generators in parallel. What happens if one fails?"),
        options: [
            { id: "short", label: "Thiếu 30 kW. Hai máy 60 kW chưa phải dự phòng n − 1 cho tải 90 kW / 30 kW short — two 60 kW units are NOT n − 1 for a 90 kW load" },
            { id: "ok", label: "Vẫn đủ vì có hai máy / Fine, there are two" },
            { id: "half", label: "Còn 45 kW / 45 kW left" },
        ],
        answer: "short",
    },
    deep: {
        label: L("Dự phòng n − 1 rẻ nhất", "The cheapest n − 1 network"),
        goal: L(`Dựng mạng qua cả 6 cơn bão bất ngờ (≥ ${L27_PASS} kiện mỗi phút) với vật tư C ≤ ${L27_DEEP_COST}. Câu hỏi thêm: mỗi hành lang gặp bão 10% thời gian, độc lập với nhau. Nếu hai tuyến đi khác hành lang, xác suất cả hai cùng hỏng là bao nhiêu?`, `Build a network that passes all 6 surprise storms (≥ ${L27_PASS} every minute) with materials C ≤ ${L27_DEEP_COST}. Plus: each corridor is stormed 10 % of the time, independently. With two routes in two different corridors, how likely is it that both are down at once?`),
        kind: "quiz",
        quiz: [{ id: "p", q: L("Xác suất cả hai tuyến cùng hỏng?", "Chance both routes are down?"), options: opt("20%", "10%", "1%", "0,1%") }],
        evaluate: ({ layout, answers }) => {
            const r = K.runContract(L27, layout);
            const w = worstOf(r.scen);
            const c = r.g?.cost ?? Infinity;
            return {
                ok: answers?.p === "1%" && !!r.g && rate5(r.g) >= L27_PASS && w >= L27_PASS && c <= L27_DEEP_COST,
                lines: [L(`Bão bất ngờ: phút tệ nhất ${fmtVi(w)} (cần ≥ ${L27_PASS}) · vật tư C = ${Number.isFinite(c) ? c : "—"} (cần ≤ ${L27_DEEP_COST})`, `Surprise storms: worst minute ${fmt(w)} (need ≥ ${L27_PASS}) · materials C = ${Number.isFinite(c) ? c : "—"} (need ≤ ${L27_DEEP_COST})`)],
            };
        },
        solution: L("0,1 × 0,1 = 0,01 = 1%. Mỗi mỏ một cửa lớn, đặt ở hai hành lang khác nhau. Một cửa đủ 90 kiện/phút nên mất một tuyến vẫn đủ hàng. Chuỗi trung chuyển nhỏ đắt hơn mà chỉ chở 60. Hai tuyến chung hành lang không độc lập: một cơn bão hạ cả hai.", "0.1 × 0.1 = 0.01 = 1 %. One large gate per quarry, in two different corridors: either alone carries 90/min. A small relay chain costs more and carries only 60; two routes in one corridor aren't independent — one storm takes both."),
    },
    refs: L27_REFS,
    ...NO_TEXT,
};
// ───────────── danh mục ─────────────
export const LEVELS5 = [L25, L26, L27];
export const ISLANDS5 = [{ id: "kinhphong", name: L("Trạm Kinh Tuyến · cửa phóng", "Meridian Station · launch gates"), levels: ["paretogate", "twobeats", "hiddenstorm"] }];

// ─────────── lib/world/factory/levels2.ts ───────────
/**
 * Quần đảo Mạch Nguồn — màn 4–12 (giai đoạn 1, bộ luật 2). Đặc tả: docs/ai-reviews/factory-map/RESEARCH_PHASE1_CODEX.md §2,
 * điều chỉnh theo luật THẬT của lõi (PLAN.md "Giai đoạn 1 — lõi mô phỏng") và kiểm chứng bằng tests/world/factoryLevels2.test.ts.
 *
 * Mỗi màn = bản đồ (địa hình bậc / nước / cấm khoan / ổ chỉ nhận tay) + công trình khoá + bảng công cụ + câu dự đoán có BÀN THỬ
 * (đáp án do mô phỏng tính) + hợp đồng chấm LẠNH (cửa sổ, chỉ tiêu nhiều trục) + 3 sao độc lập (qua · tối ưu · hiểu cơ chế) +
 * biến thể (dự đoán cho CHÍNH bố cục của người chơi, đáp án do mô phỏng tính) + câu chuyển giao + biến thể sâu (đại học) có mục
 * tiêu đo được + lời "vì sao" trích số đo của người chơi + ≥ 3 lời giải tham chiếu khác kiến trúc (số đo ghi sẵn, test đối chiếu).
 *
 * Thuần dữ liệu + hàm thuần: Worker (chấm), luồng chính (sao, thẻ kết quả), test và sau này máy chủ dùng chung.
 */








// ───────────── tiện ích ─────────────
// (trùng hệt levels3.ts) const SEC = TPS;
// (trùng hệt levels.ts) const per = (perMin) => perMin * 60;
// (trùng hệt levels.ts) const fmt = (v) => (Math.round(v * 10) / 10).toString();
// (trùng hệt levels3.ts) const fmtVi = (v) => fmt(v).replace(".", ",");
// (trùng hệt levels3.ts) const L = (vi, en) => ({ vi, en });
const lockBelt = (x, y, dir) => ({ kind: KIND.BELT, x, y, dir, locked: true });
const lockLine = (cmds) => cmds.map((c) => (c.k === "place" ? { kind: c.kind, x: c.x, y: c.y, dir: c.dir, locked: true } : null));
// (trùng hệt levels3.ts) const opt = (...ids) => ids.map((id) => ({ id, label: id }));
// (trùng hệt levels3.ts) const NO_TEXT = { explain: L("", ""), star3: L("", "") };
/** lựa chọn gần số đo nhất (số) */
export function nearestOpt(options, v) {
    let best = options[0].id;
    let bd = Infinity;
    for (const o of options) {
        const n = parseFloat(o.id.replace(",", "."));
        if (Number.isFinite(n) && Math.abs(n - v) < bd) {
            bd = Math.abs(n - v);
            best = o.id;
        }
    }
    return best;
}
/**
 * như `nearestOpt` nhưng số đo cách mọi lựa chọn quá `tol` → trả chính số đo (vd. bố cục tắc ở biến thể giao 0/phút: không được
 * làm tròn thành "120" — chơi thử C, B2)
 */
export function nearestWithin(options, v, tol) {
    const id = nearestOpt(options, v);
    return Math.abs(parseFloat(id.replace(",", ".")) - v) <= tol ? id : fmtVi(v);
}
/** đáp án biến thể có nằm trong các lựa chọn không (không → bố cục chưa chạy ổn ở biến thể) */
export const variantViable = (spec, answer) => !!answer && spec.variant2.options.some((o) => o.id === answer);
/**
 * ★3 (hiểu cơ chế): câu "vì sao" đúng VÀ lượt biến thể chạy ổn VÀ dự đoán biến thể khớp số đo của chính bố cục đó (chơi thử A:
 * đoán sai, biến thể "chưa đạt" mà trả lời đúng "vì sao" vẫn được ★3). Đoán sai thì sửa mô hình rồi chạy biến thể lại.
 */
export function insightEarned(spec, variantAnswer, variantPredict, whyId) {
    return whyId === spec.variant2.why.answer && !!variantPredict && variantViable(spec, variantAnswer) && variantAnswer === variantPredict;
}
/** lựa chọn dạng "a/b" gần cặp số đo nhất */
function nearestPair(options, a, b) {
    let best = options[0].id;
    let bd = Infinity;
    for (const o of options) {
        const [x, y] = o.id.split("/").map(Number);
        const d = Math.abs(x - a) + Math.abs(y - b);
        if (d < bd) {
            bd = d;
            best = o.id;
        }
    }
    return best;
}
/** số công trình trong bố cục theo loại (cặp = 1 lệnh) */
export function countLayout(layout, kind, p0) {
    let n = 0;
    for (const c of layout)
        if (c.k === "place" && c.kind === kind && (p0 === undefined || (c.p0 ?? 0) === p0))
            n++;
    return n;
}
const sinkRate = (g, label) => g.sinks.find((s) => s.label === label)?.minPerMin ?? 0;
/**
 * chú thích "d + 1 ô logic = … s" của cặp vượt có lộ đáp án câu dự đoán không: giấu tới khi dự đoán đã KHOÁ (`locked` = đã chạy bàn
 * thử hoặc đã chấm một lượt) — chơi thử D: trước chỉ giấu tới lúc chọn đáp án, mà đáp án còn đổi được → chú thích "6 s" mách đáp án
 */
export function pairTimeHidden(level, mode, predict, locked = false) {
    const l = LEVEL2_BY_ID[level];
    return !!l && l.predictGate === "pairTime" && mode === "main" && (!predict || !locked);
}
/** áp biến thể lên đặc tả màn (không đổi bản gốc) */
export function withMod(spec, mod) {
    if (!mod)
        return spec;
    return {
        ...spec,
        terrain: [...(spec.terrain ?? []), ...(mod.terrain ?? [])],
        scheds: mod.scheds ?? spec.scheds,
        script: mod.script ?? spec.script,
        tide: mod.tide ?? spec.tide,
        rs5: mod.rs5 ?? spec.rs5,
        pre: [...spec.pre, ...(mod.pre ?? [])],
        tools: (mod.tools ? [...new Set([...spec.tools, ...mod.tools])] : spec.tools).filter((t) => !mod.ban?.includes(t)),
        limits: { ...(spec.limits ?? {}), ...(mod.limits ?? {}) },
    };
}
export function modOf(spec, mode) {
    return mode === "variant" ? spec.variant2.mods : mode === "deep" ? spec.deep.mods : undefined;
}
/** dựng mô phỏng của màn theo chế độ (biến thể áp terrain + lệnh param) */
export function buildSim(spec, mod, o = {}) {
    const sim = makeSim(withMod(spec, mod), o);
    for (const p of mod?.params ?? [])
        sim.setup(p);
    return sim;
}
/**
 * Kiểm bố cục người chơi trước khi chấm (chống lách phía máy chủ): chỉ lệnh đặt / cặp, đúng công cụ của màn, tham số chuẩn
 * (kho đúng 24 chỗ, nguồn điện đúng 40 / 80 W, bộ chia đúng chế độ được mở, không khoá, không p2). Trả lỗi đầu tiên hoặc null.
 */
export function validateLayout(spec, layout, mod) {
    const tools = new Set(withMod(spec, mod).tools);
    for (const c of layout) {
        if (c.k === "pair") {
            const t = c.kind === KIND.TUNNEL ? "tunnel" : c.kind === KIND.BRIDGE ? "bridge" : "";
            if (!t || !tools.has(t))
                return `tool:${t || c.kind}`;
            if (c.locked)
                return "locked";
            continue;
        }
        if (c.k !== "place")
            return `cmd:${c.k}`;
        if (c.locked)
            return "locked";
        if (c.p2)
            return "p2";
        const p0 = c.p0 ?? 0;
        const p1 = c.p1 ?? 0;
        switch (c.kind) {
            case KIND.BELT:
                if (p0 !== 0 || !tools.has("belt"))
                    return "tool:belt";
                break;
            case KIND.SPLIT:
                if (!tools.has("split") || !spec.splitModes.includes(p0))
                    return "tool:split";
                break;
            case KIND.CHEST:
                if (!tools.has("chest") || p0 !== CHEST_CAP)
                    return "tool:chest";
                break;
            case KIND.INSERTER: {
                const t = p0 === INS.NORMAL ? "inserter" : p0 === INS.FILTER ? "filterInserter" : p0 === INS.LONG ? "longInserter" : "";
                if (!t || !tools.has(t))
                    return `tool:${t || "inserter"}`;
                if (p0 !== INS.FILTER && p1)
                    return "param";
                break;
            }
            case KIND.POLE:
                if (!tools.has("pole"))
                    return "tool:pole";
                break;
            case KIND.GEN:
                if (!((p0 === GEN_WIND && tools.has("wind")) || (p0 === GEN_WHEEL && tools.has("wheel"))))
                    return "tool:gen";
                break;
            case KIND.MACHINE: {
                const t = RECIPES[p0]?.key;
                if (!t || !tools.has(t))
                    return `tool:${t ?? "machine"}`;
                break;
            }
            // ── bộ luật 3 ──
            case KIND.PIPE:
                if (!tools.has("pipe") || p0 || p1)
                    return "tool:pipe";
                break;
            case KIND.PUMP:
                if (!tools.has("pump") || p0 || p1)
                    return "tool:pump";
                break;
            case KIND.TANK:
                if (!tools.has("tank") || p0 !== TANK_CAP)
                    return "tool:tank";
                break;
            case KIND.VALVE:
                if (!tools.has("valve") || p0 || p1 < 0 || p1 > 100)
                    return "tool:valve";
                break;
            case KIND.SENSOR:
                if (!tools.has("sensor") || p0 < 0 || p0 > 4 || p1 < 0 || p1 > 100000)
                    return "tool:sensor";
                break;
            case KIND.GATE:
                if (!tools.has("gate") || p0 < 0 || p0 > 5 || p1 < 0 || p1 > 1000)
                    return "tool:gate";
                break;
            // ── bộ luật 4 ──
            case KIND.LANE:
                if (!tools.has(p0 === 1 ? "oneway" : "lane") || (p0 !== 0 && p0 !== 1) || p1)
                    return `tool:${p0 === 1 ? "oneway" : "lane"}`;
                break;
            case KIND.DOCK:
                if (!tools.has(p0 === 1 ? "dockUnload" : "dockLoad") || (p0 !== 0 && p0 !== 1) || p1 < 0 || p1 > 600)
                    return "tool:dock";
                break;
            case KIND.SIGNAL:
                if (!tools.has(p0 === 1 ? "chain" : "signal") || (p0 !== 0 && p0 !== 1) || p1)
                    return `tool:${p0 === 1 ? "chain" : "signal"}`;
                break;
            case KIND.BARGE:
                if (!tools.has("barge") || p0 || p1)
                    return "tool:barge";
                break;
            // ── bộ luật 5 ──
            case KIND.LAUNCH:
                if (!tools.has(p0 === 1 ? "launchBig" : "launch") || (p0 !== 0 && p0 !== 1) || p1 < 0 || p1 >= LAUNCH_SPEC[p0].period || !Number.isInteger(p1))
                    return `tool:${p0 === 1 ? "launchBig" : "launch"}`;
                break;
            case KIND.CATCH:
                if (!tools.has("catch") || p0 || p1)
                    return "tool:catch";
                break;
            default:
                return `kind:${c.kind}`;
        }
    }
    return null;
}
/** chấm hợp đồng LẠNH: bản đồ khoá (+ biến thể) + bố cục chỉ gồm công trình → khởi động → các cửa sổ (+ ca kịch bản) */
export function runContract(spec, layout, mode = "main") {
    const mod = modOf(spec, mode);
    const bad = validateLayout(spec, layout, mod);
    if (bad)
        return { g: null, layout, err: bad };
    let g;
    try {
        g = coldRun((o) => buildSim(spec, mod, o), layout, spec.gradeOpts);
    }
    catch (e) {
        return { g: null, layout, err: String(e.message ?? e) };
    }
    const scen = spec.scenarios?.(layout, spec).map((s) => {
        try {
            return { id: s.id, label: s.label, min: coldRun((o) => buildSim(spec, s.mod ?? mod, o), s.layout, spec.gradeOpts).minPerMin };
        }
        catch (e) {
            return { id: s.id, label: s.label, min: 0, err: String(e.message ?? e) };
        }
    });
    return { g, layout, scen };
}
/** chấm một bố cục trên bản đồ bất kỳ (bàn thử) */
function benchGrade(spec, layout, o, mod) {
    return coldRun((x) => buildSim(spec, mod, x), layout, o);
}
/** giá trị một trục (null = không áp dụng) */
export function axisValue(spec, axis, c) {
    const g = c.g;
    switch (axis) {
        case "rate":
            return g.minPerMin;
        case "cost":
            return g.cost;
        case "foot":
            return g.footprint;
        case "tFirst":
            return g.tFirst === null ? null : g.tFirst / SEC;
        case "p95":
            return g.latency.p95 === null ? null : g.latency.p95 / SEC;
        case "newW": {
            let locked = 0;
            for (const p of spec.pre)
                if (p.kind === KIND.GEN)
                    locked += p.p0 ?? 0;
            return Math.max(0, g.installedW - locked);
        }
        case "load": {
            let w = 0;
            for (const cmd of c.layout)
                if (cmd.k === "place" && cmd.kind === KIND.MACHINE)
                    w += RECIPES[cmd.p0 ?? 0]?.watts ?? 0;
            return w;
        }
        case "jPerItem":
            return g.jPerItem;
        case "idle": {
            if (!g.idle.length)
                return null;
            const t = g.idle.reduce((a, m) => a + m.starved + m.outFull + m.noPower, 0);
            return (100 * t) / (g.idle.length * g.ticks);
        }
        case "stock":
            return g.inventory.peak ?? null;
        case "missed":
            return g.missedRelease;
        case "poles":
            return countLayout(c.layout, KIND.POLE);
        case "inserters":
            return countLayout(c.layout, KIND.INSERTER);
        case "robust":
            return c.scen?.length ? Math.min(...c.scen.map((s) => s.min)) : null;
        case "tanks":
            return countLayout(c.layout, KIND.TANK);
        case "waste": {
            // bến thải (nhãn 9): món / phút đổ bỏ
            const w = g.sinks.find((s) => s.label === 9);
            return w ? w.minPerMin : 0;
        }
        case "logic":
            return countLayout(c.layout, KIND.SENSOR) + countLayout(c.layout, KIND.GATE);
    }
}
/** trục: tên, đơn vị, hướng tốt (1 = càng cao càng tốt) */
/** trục: tên dễ hiểu (lớp 6–7 đọc được) + `term` = thuật ngữ chuyên môn trong chú thích (chơi thử A: "Vật tư C, Mặt bằng F, P95" quá khó) */
export const AXES = {
    rate: { name: L("Hàng tới bến", "Delivered"), unit: L("/phút", "/min"), better: 1, term: L("Thông lượng: mức THẤP nhất ở bến (món / phút)", "Throughput: items / min at the LOWEST dock") },
    cost: { name: L("Vật liệu (C)", "Materials (C)"), unit: L("", ""), better: -1, term: L("Vật tư C: tổng giá công trình đã đặt (băng 1, bộ chia 4, kho 10, tay 5…)", "Materials C: total price of what you built (belt 1, splitter 4, buffer 10, inserter 5…)") },
    foot: { name: L("Diện tích (F)", "Area (F)"), unit: L(" ô", " tiles"), better: -1, term: L("Mặt bằng F: số ô công trình chiếm", "Footprint F: tiles your structures cover") },
    tFirst: { name: L("Món đầu tới bến", "First delivery"), unit: L(" s", " s"), better: -1 },
    p95: { name: L("Thời gian giao (95% món)", "Delivery time (95% of items)"), unit: L(" s", " s"), better: -1, term: L("P95 đầu–cuối: thời gian đủ cho 95% số món đi từ nguồn tới bến", "P95 end-to-end: 95% of items go source → dock within this time") },
    newW: { name: L("Nguồn điện mới", "New generation"), unit: L(" W", " W"), better: -1 },
    load: { name: L("Phụ tải lắp", "Installed load"), unit: L(" W", " W"), better: -1, term: L("Tổng công suất máy đã đặt", "Total power of the machines you placed") },
    jPerItem: { name: L("Năng lượng / món", "Energy / item"), unit: L(" J", " J"), better: -1 },
    idle: { name: L("Máy rảnh", "Machine idle"), unit: L(" %", " %"), better: -1 },
    stock: { name: L("Hàng tồn nhiều nhất", "Most items waiting"), unit: L(" món", " items"), better: -1, term: L("Tồn đỉnh: số món trong bãi (băng + kho) lúc đông nhất", "Peak stock: most items in the yard (belts + buffers) at once") },
    missed: { name: L("Phát hụt", "Missed releases"), unit: L("", ""), better: -1 },
    poles: { name: L("Số cột", "Poles"), unit: L("", ""), better: -1 },
    inserters: { name: L("Số tay gắp", "Inserters"), unit: L("", ""), better: -1 },
    robust: { name: L("Ca xấu nhất", "Worst case"), unit: L("/phút", "/min"), better: 1 },
    tanks: { name: L("Số bể", "Tanks"), unit: L("", ""), better: -1 },
    waste: { name: L("Đổ bỏ", "Wasted"), unit: L("/phút", "/min"), better: -1, term: L("Món / phút vào bến thải", "Items / min dumped at the waste dock") },
    logic: { name: L("Ô mạch logic", "Logic blocks"), unit: L("", ""), better: -1 },
};
export const AXIS_ORDER = ["rate", "robust", "cost", "foot", "tFirst", "p95", "stock", "missed", "inserters", "poles", "newW", "load", "jPerItem", "idle", "tanks", "waste", "logic"];
// ═════════════════════════ MÀN 4 · Nhịp Qua Khe ═════════════════════════
const L4_SRC = [1, 8];
/** ngân sách vật tư của biến thể sâu màn 4 (chia đều ba ngả với bộ chia sát vách: 55) */
const L4_DEEP_C = 55;
const l4East = [...route([[10, 4], [10, 7]], 1), ...route([[10, 8], [21, 8]])];
const L4 = {
    id: "slots",
    n: 4,
    island: "binhluu",
    ruleset: 2,
    name: L("Nhịp Qua Khe", "Rhythm Through the Slots"),
    goal: L("Đưa 120 kiện/phút qua vách. Vách có 3 ổ, mỗi ổ chỉ lắp được một tay gắp.", "Move 120 crates/min through the wall. It has only 3 slots — each takes one inserter."),
    band: L("Lớp 6–7", "Grades 6–7"),
    W: 24,
    H: 17,
    terrain: [
        { x0: 9, y0: 0, x1: 9, y1: 16, land: false },
        { x0: 9, y0: 4, x1: 9, y1: 4, land: true, slot: true },
        { x0: 9, y0: 8, x1: 9, y1: 8, land: true, slot: true },
        { x0: 9, y0: 12, x1: 9, y1: 12, land: true, slot: true },
        { x0: 13, y0: 6, x1: 15, y1: 6, land: false },
        { x0: 13, y0: 10, x1: 15, y1: 10, land: false },
    ],
    pre: [
        { kind: KIND.SOURCE, x: L4_SRC[0], y: L4_SRC[1], dir: 0, p0: ITEM.CRATE, p1: per(120), locked: true },
        { kind: KIND.SINK, x: 22, y: 8, dir: 0, p0: ITEM.CRATE, p1: 0, locked: true },
    ],
    tools: ["belt", "split", "inserter"],
    limits: { inserter: 3 },
    splitModes: [SPLIT_MODE.RR],
    warm: 90 * SEC,
    win: 60 * SEC,
    gradeOpts: { warm: 90 * SEC, windows: 2, win: 60 * SEC, targets: [{ label: 0, item: ITEM.CRATE }] },
    axes: ["rate", "cost"],
    predict: {
        q: L("Một tay gắp thường chuyển 1 kiện mất 1 s (quay đi 10 tick + quay về 10 tick, 20 tick = 1 s). Nguồn luôn có hàng, bến luôn thoáng. Mỗi phút bến nhận mấy kiện?", "One plain inserter: each move of 1 crate takes 1 s (10 ticks out + 10 back, 20 ticks = 1 s). The source always has stock, the dock is clear. How many crates per minute reach the dock?"),
        options: opt("60", "120", "240"),
        answer: "60",
    },
    bench: {
        note: L("Bàn thử: nguồn → băng → MỘT tay ở ổ giữa → băng → bến", "Bench: source → belt → ONE inserter in the middle slot → belt → dock"),
        run: () => benchGrade(L4, [...route([[2, 8], [8, 8]]), ins(9, 8, 0), ...route([[10, 8], [21, 8]])], L4.gradeOpts).minPerMin,
        option: (v) => nearestOpt(L4.predict.options, v),
        unit: L("kiện/phút", "crates/min"),
    },
    judge: ({ g, layout }) => {
        const r = g.minPerMin;
        const k = countLayout(layout, KIND.INSERTER);
        return {
            pass: r >= 110,
            opt: r >= 118 && g.cost <= 40,
            lines: [L(`Bến: thấp nhất ${fmtVi(r)} kiện/phút (cần ≥ 110)`, `Dock: ${fmt(r)} crates/min in the lower minute (need ≥ 110)`), L(`${k} tay gắp · vật tư C = ${g.cost}`, `${k} inserters · materials C = ${g.cost}`)],
        };
    },
    stars: {
        pass: L("Bến ≥ 110 kiện/phút trong cả hai phút đo", "Dock ≥ 110 crates/min in both measured minutes"),
        opt: L("≥ 118/phút với vật tư C ≤ 40 (rút ngắn đường cấp)", "≥ 118/min with materials C ≤ 40 (lean feeding)"),
        insight: L("Biến thể nguồn 150/phút: dự đoán theo bố cục, đo rồi giải thích phần dư", "Variant source 150/min: predict for your layout, measure, explain the surplus"),
    },
    why: ({ g, layout, mode }) => {
        const k = countLayout(layout, KIND.INSERTER);
        const src = mode === "main" || !mode ? 120 : 150;
        const cap = k * 60;
        const busy = g.inserters.length ? Math.round((100 * Math.max(...g.inserters.map((i) => i.moves))) / ((g.ticks / SEC / 60) * 60)) : 0;
        const by = cap < src ? L(`tay gắp là nút thắt: min(${src}, ${cap}) = ${cap}`, `the inserters are the bottleneck: min(${src}, ${cap}) = ${cap}`) : L(`nguồn là nút thắt: min(${src}, ${cap}) = ${src}`, `the source is the bottleneck: min(${src}, ${cap}) = ${src}`);
        const short = g.minPerMin < Math.min(src, cap) - 2 ? L(` Đo thấp hơn trần vì có tay thiếu hàng.`, ` You measured below the ceiling — some inserter is not fed enough.`) : L("", "");
        return L(`Mỗi tay quay 10 + 10 tick → tối đa 60 kiện/phút. Với ${k} tay → trần ${cap}; nguồn ${src}/phút → ${by.vi}. Đo được ${fmtVi(g.minPerMin)}; tay bận nhất hoạt động ${busy}% thời gian.${short.vi}`, `Each inserter swings 10 + 10 ticks → at most 60 crates/min. You used ${k} → ceiling ${cap}; source ${src}/min → ${by.en}. Measured ${fmt(g.minPerMin)}; the busiest inserter ran at ${busy}%.${short.en}`);
    },
    formula: "min(120, k × 60)",
    hint: L("Một tay chỉ chuyển 60/phút → cần 2 ổ. Băng phải DỪNG ngay trước ổ (hoặc chạy ngang qua ổ). Xoay tay về phía bến (ô xanh dương = LẤY, xanh lá = THẢ).", "One inserter moves only 60/min → use 2 slots. A belt must end at (or run past) the tile just before a slot; point the inserter's arrow toward the dock (blue tile = PICK, green = DROP)."),
    variant2: {
        label: L("Nguồn 150/phút", "Source 150/min"),
        desc: L("Nguồn tăng lên 150 kiện/phút. Giữ nguyên bố cục.", "The source rises to 150 crates/min; same layout."),
        mods: { params: [{ k: "param", x: L4_SRC[0], y: L4_SRC[1], p1: per(150) }] },
        q: L("Nguồn 150 kiện/phút. Giữ bố cục CỦA BẠN, bến nhận bao nhiêu/phút?", "Source at 150 crates/min, YOUR layout unchanged. What does the dock receive per minute?"),
        options: opt("120", "150", "180"),
        answerOf: ({ g }) => nearestWithin(opt("120", "150", "180"), g.minPerMin, 10),
        formula: "min(150, k × 60)",
        why: {
            q: L("Bến chỉ nhận 120 khi nguồn 150. 30 kiện/phút còn lại ở đâu?", "If the dock gets only 120 while the source offers 150, where do the other 30/min go?"),
            options: [
                { id: "a", label: "Nguồn nhả chậm lại — hàng dồn ngược về cửa nguồn / Source slows — stock backs up to it" },
                { id: "b", label: "Rơi khỏi băng / Fall off the belt" },
                { id: "c", label: "Nằm trong tay gắp / Pile up inside inserters" },
            ],
            answer: "a",
        },
    },
    transfer: {
        q: L("Bài áp dụng. Dây chuyền đóng gói cần 75 món/phút, mỗi cửa chuyển tối đa 50/phút. Cần ít nhất mấy cửa?", "Transfer: a packing line needs 75 items/min; each gate moves at most 50/min. How many gates at least?"),
        options: opt("1", "2", "3"),
        answer: "2",
    },
    deep: {
        label: L("Điều độ và chia đều", "Scheduling & fairness"),
        goal: L(`Nguồn 150/phút, dùng cả 3 ổ. Đạt ≥ 148/phút VÀ số lần chuyển của ba tay trong mỗi phút đo chênh nhau ≤ 1 (chia đều ba nhánh) VÀ vật tư C ≤ ${L4_DEEP_C} (mẫu "ba ngả" ở hợp đồng chính tốn 61). Cấp nối tiếp ít tốn băng nhưng ưu tiên tay đầu. Muốn chia đều, hãy tìm chỗ đặt bộ chia để rút ngắn các nhánh.`, `Source 150/min, use all 3 slots. Reach ≥ 148/min AND, in each measured minute, the three inserters' move counts differ by ≤ 1 (balanced three-way split) AND materials C ≤ ${L4_DEEP_C} (the main contract's "three ways" design costs 61). Serial feeding is cheap but the first inserter always wins; balance costs belts — find where the splitter makes the branches shortest.`),
        kind: "play",
        mods: { params: [{ k: "param", x: L4_SRC[0], y: L4_SRC[1], p1: per(150) }] },
        evaluate: ({ layout }) => {
            const r = runContract(L4, layout, "deep");
            if (!r.g)
                return { ok: false, lines: [L(`Bố cục không hợp lệ: ${r.err}`, `Invalid layout: ${r.err}`)] };
            const g = r.g;
            const w = g.inserters.map((i) => i.perWindow);
            let spread = 0;
            for (let k = 0; k < (w[0]?.length ?? 0); k++) {
                const col = w.map((a) => a[k]);
                spread = Math.max(spread, Math.max(...col) - Math.min(...col));
            }
            const ok = g.minPerMin >= 148 && g.inserters.length === 3 && spread <= 1 && g.cost <= L4_DEEP_C;
            return {
                ok,
                lines: [
                    L(`Bến ${fmtVi(g.minPerMin)}/phút (cần ≥ 148)`, `Dock ${fmt(g.minPerMin)}/min (need ≥ 148)`),
                    L(`Lượt chuyển mỗi phút: ${w.map((a) => a.join("/")).join(" · ")} → chênh lớn nhất ${spread} (cần ≤ 1)`, `Moves per minute: ${w.map((a) => a.join("/")).join(" · ")} → max spread ${spread} (need ≤ 1)`),
                    L(`Vật tư C = ${g.cost} (cần ≤ ${L4_DEEP_C})`, `Materials C = ${g.cost} (need ≤ ${L4_DEEP_C})`),
                ],
            };
        },
    },
    refs: [
        { id: "split2", name: L("Chia hai ngả tới hai ổ", "Split to two slots"), layout: [...route([[2, 8], [3, 8]]), place(4, 8, KIND.SPLIT, 0), ...route([[5, 8], [8, 8]]), ...route([[4, 7], [4, 4], [8, 4]]), ins(9, 4, 0), ins(9, 8, 0), ...l4East], expect: { rate: 120, cost: 44, foot: 33 } },
        { id: "serial", name: L("Một tuyến cấp chạy dọc hai ổ", "One feeder running past two slots"), layout: [...route([[2, 8], [7, 8]]), ...route([[8, 8], [8, 4]], 3), ins(9, 8, 0), ins(9, 4, 0), ...l4East], expect: { rate: 120, cost: 37, foot: 29 } },
        {
            id: "split3",
            name: L("Ba ngả đều tới ba ổ", "Three even ways to three slots"),
            layout: [...route([[2, 8], [3, 8]]), place(4, 8, KIND.SPLIT, 0), ...route([[5, 8], [8, 8]]), ...route([[4, 7], [4, 4], [8, 4]]), ...route([[4, 9], [4, 12], [8, 12]]), ins(9, 4, 0), ins(9, 8, 0), ins(9, 12, 0), ...route([[10, 4], [10, 7]], 1), ...route([[10, 12], [10, 9]], 3), ...route([[10, 8], [21, 8]])],
            expect: { rate: 120, cost: 61, foot: 46 },
        },
    ],
    ...NO_TEXT,
};
// ═════════════════════════ MÀN 5 · Màu Đi, Màu Ở ═════════════════════════
const L5 = {
    id: "sort",
    n: 5,
    island: "binhluu",
    ruleset: 2,
    name: L("Màu Đi, Màu Ở", "The Colour That Goes, the Colour That Stays"),
    goal: L("Kiện và cát đi CÙNG một băng. Tách kiện về bến A, cát về bến B (mỗi loại 30/phút). Để đặt TAY LỌC, chọn Tay, chọn \"Tay lọc\" rồi chọn món ở dải trên thanh công cụ (phím C đổi món).", "Crates and sand arrive on ONE belt. Sort them: dock A gets the crates, dock B the sand (30/min each). The FILTER inserter is in the Inserter group: pick Inserter, then \"Filter\" and its item in the strip above the toolbar (C cycles the item)."),
    band: L("Lớp 6–8", "Grades 6–8"),
    W: 26,
    H: 17,
    terrain: [
        // khu nguồn khoá (không lấy trộm trước điểm trộn)
        { x0: 0, y0: 0, x1: 7, y1: 16, land: false },
        { x0: 1, y0: 5, x1: 4, y1: 5, land: true },
        { x0: 4, y0: 5, x1: 4, y1: 11, land: true },
        { x0: 1, y0: 11, x1: 4, y1: 11, land: true },
        { x0: 4, y0: 8, x1: 7, y1: 8, land: true },
        { x0: 14, y0: 1, x1: 16, y1: 2, land: false },
        { x0: 14, y0: 14, x1: 16, y1: 15, land: false },
        // bến có cửa băng (nhận qua băng dẫn, không đặt tay thẳng vào bến)
        { x0: 23, y0: 3, x1: 25, y1: 3, land: false },
        { x0: 23, y0: 5, x1: 25, y1: 5, land: false },
        { x0: 24, y0: 4, x1: 25, y1: 4, land: false },
        { x0: 23, y0: 11, x1: 25, y1: 11, land: false },
        { x0: 23, y0: 13, x1: 25, y1: 13, land: false },
        { x0: 24, y0: 12, x1: 25, y1: 12, land: false },
    ],
    pre: [
        { kind: KIND.SOURCE, x: 1, y: 5, dir: 0, p0: ITEM.CRATE, p1: per(30), locked: true },
        { kind: KIND.SOURCE, x: 1, y: 11, dir: 0, p0: ITEM.SAND, p1: per(30), locked: true },
        lockBelt(2, 5, 0),
        lockBelt(3, 5, 0),
        lockBelt(4, 5, 1),
        lockBelt(4, 6, 1),
        lockBelt(4, 7, 1),
        lockBelt(4, 8, 0),
        lockBelt(2, 11, 0),
        lockBelt(3, 11, 0),
        lockBelt(4, 11, 3),
        lockBelt(4, 10, 3),
        lockBelt(4, 9, 3),
        lockBelt(5, 8, 0),
        lockBelt(6, 8, 0),
        lockBelt(7, 8, 0),
        { kind: KIND.SINK, x: 23, y: 4, dir: 0, p0: ITEM.CRATE, p1: 0, locked: true },
        lockBelt(21, 4, 0),
        lockBelt(22, 4, 0),
        { kind: KIND.SINK, x: 23, y: 12, dir: 0, p0: ITEM.SAND, p1: 1, locked: true },
        lockBelt(21, 12, 0),
        lockBelt(22, 12, 0),
    ],
    tools: ["belt", "split", "inserter", "filterInserter"],
    limits: { filterInserter: 4 },
    splitModes: [SPLIT_MODE.RR],
    filterItems: [ITEM.SAND, ITEM.CRATE],
    warm: 90 * SEC,
    win: 60 * SEC,
    gradeOpts: { warm: 90 * SEC, windows: 2, win: 60 * SEC, targets: [{ label: 0, item: ITEM.CRATE }, { label: 1, item: ITEM.SAND }] },
    axes: ["rate", "cost"],
    predict: {
        q: L("Băng chở lẫn 60 món/phút (30 kiện + 30 cát). Đặt một tay LỌC cát cạnh băng, kiện đi thẳng. Hai bến đều thoáng. Bến cát nhận bao nhiêu/phút?", "A mixed stream of 60/min (30 crates + 30 sand). One FILTER inserter for sand beside the belt, crates go straight on, both docks clear. How much sand reaches dock B per minute?"),
        options: opt("0", "30", "60"),
        answer: "30",
    },
    bench: {
        note: L("Bàn thử: tay lọc ở (9,9) lấy cát từ băng chở lẫn, kiện đi thẳng về bến A", "Bench: sand filter inserter at (9,9) picks from the mixed line; crates continue to dock A"),
        run: () => sinkRate(benchGrade(L5, L5_SIDE, L5.gradeOpts), 1),
        option: (v) => nearestOpt(L5.predict.options, v),
        unit: L("cát/phút", "sand/min"),
    },
    judge: ({ g, layout }) => {
        const a = sinkRate(g, 0);
        const b = sinkRate(g, 1);
        const nf = countLayout(layout, KIND.INSERTER, INS.FILTER);
        return {
            pass: a >= 29 && b >= 29,
            opt: a >= 30 && b >= 30 && nf <= 1,
            lines: [L(`Bến A (kiện): ${fmtVi(a)}/phút · bến B (cát): ${fmtVi(b)}/phút (mỗi bến cần ≥ 29)`, `Dock A (crates): ${fmt(a)}/min · dock B (sand): ${fmt(b)}/min (each needs ≥ 29)`), L(`${nf} tay lọc · vật tư C = ${g.cost}`, `${nf} filter inserters · materials C = ${g.cost}`)],
        };
    },
    stars: {
        pass: L("Mỗi bến ≥ 29 món đúng loại/phút", "Each dock ≥ 29 correct items/min"),
        opt: L("Dùng MỘT tay lọc, cả hai bến đủ 30", "Both docks at 30 with only ONE filter inserter"),
        insight: L("Biến thể cát 40/phút: dự đoán cho bến B, đo rồi giải thích", "Variant sand 40/min: predict your dock B, measure, explain"),
    },
    why: ({ g, layout }) => {
        const nf = countLayout(layout, KIND.INSERTER, INS.FILTER);
        const moves = g.inserters.map((i) => Math.round(i.moves / (g.ticks / SEC / 60))).join(" · ");
        return L(`Tay lọc chỉ gắp đúng món đã chọn. Các món khác tiếp tục đi trên băng. Có ${nf} tay lọc, mỗi tay chuyển ${moves} món/phút (tối đa 60). Bến A ${fmtVi(sinkRate(g, 0))}, bến B ${fmtVi(sinkRate(g, 1))}.`, `A filter inserter only picks the matching item; others ride on — the main line never stops. You used ${nf} filter inserter(s), moving ${moves} items/min each (ceiling 60). Dock A ${fmt(sinkRate(g, 0))}, dock B ${fmt(sinkRate(g, 1))}.`);
    },
    formula: "B = min(30, 60 × k)",
    // gợi ý theo bố cục THẬT (chơi thử D: tay lọc chọn nhầm món mà gợi ý vẫn nói về tay THƯỜNG — sai bệnh)
    hintOf: ({ layout }) => {
        const at = new Map();
        for (const p of L5.pre)
            at.set(`${p.x},${p.y}`, { kind: p.kind, dir: p.dir, p0: p.p0 ?? 0 });
        for (const c of layout)
            if (c.k === "place")
                at.set(`${c.x},${c.y}`, { kind: c.kind, dir: c.dir ?? 0, p0: c.p0 ?? 0 });
        const name = (it) => (it === ITEM.CRATE ? L("KIỆN", "CRATES") : L("CÁT", "SAND"));
        for (const c of layout) {
            if (c.k !== "place" || c.kind !== KIND.INSERTER || c.p0 !== INS.FILTER)
                continue;
            // lần theo băng từ ô thả của tay lọc tới bến
            let x = c.x + DX[c.dir];
            let y = c.y + DY[c.dir];
            for (let i = 0; i < 200; i++) {
                const e = at.get(`${x},${y}`);
                if (!e)
                    break;
                if (e.kind === KIND.SINK) {
                    const want = e.p0;
                    if (want && want !== (c.p1 ?? 0)) {
                        const [f, w] = [name(c.p1 ?? 0), name(want)];
                        return {
                            ...L(`Tay lọc (vòng vàng nhấp nháy) đang lọc ${f.vi} nhưng thả vào tuyến dẫn tới bến chỉ nhận ${w.vi}. Bến từ chối nên tuyến tắc. Dùng công cụ Xem, chạm tay lọc rồi đổi sang ${w.vi} (hoặc bấm C khi đặt).`, `Your filter inserter (blinking amber ring) picks ${f.en} but drops onto the line to the dock that only takes ${w.en} — the dock refuses and the line jams. Tap the filter inserter (Inspect) and set its item to ${w.en} (or press C while placing).`),
                            at: { x: c.x, y: c.y },
                        };
                    }
                    break;
                }
                if (e.kind !== KIND.BELT)
                    break;
                x += DX[e.dir];
                y += DY[e.dir];
            }
        }
        // còn lại: để chẩn đoán nối chung (đầu cụt, vòng kín…) rồi gợi ý chung của màn quyết định
        return null;
    },
    hint: L("Tay THƯỜNG gắp món đầu tiên dù là loại nào → hàng lại lẫn. Tay LỌC chỉ gắp món đã chọn (chạm tay để xem / đổi món). Đặt tay lọc cạnh băng chở lẫn, dẫn món được gắp về đúng bến. Loại kia đi thẳng về bến còn lại.", "A PLAIN inserter grabs whatever comes first → it re-mixes; a FILTER inserter takes only its chosen item (tap it to see / change the item). Put the filter beside the mixed line, dropping toward that item's dock; let the other type run straight to its own dock."),
    variant2: {
        label: L("Cát 40/phút", "Sand 40/min"),
        desc: L("Mỏ cát tăng lên 40/phút, kiện vẫn 30.", "The sand pit rises to 40/min; crates stay at 30."),
        mods: { params: [{ k: "param", x: 1, y: 11, p1: per(40) }] },
        q: L("Cát 40/phút. Giữ bố cục CỦA BẠN, bến cát nhận bao nhiêu/phút?", "Sand at 40/min, YOUR layout unchanged. How much reaches the sand dock per minute?"),
        options: opt("0", "30", "40"),
        answerOf: ({ g }) => nearestWithin(opt("0", "30", "40"), sinkRate(g, 1), 4),
        formula: "B = min(40, 60 × k)",
        why: {
            q: L("Vì sao một tay lọc vẫn theo kịp 40 cát/phút?", "Why can one filter inserter still keep up with 40 sand/min?"),
            options: [
                { id: "a", label: "Trần tay 60/phút > 40 cát/phút / Inserter ceiling 60 > 40" },
                { id: "b", label: "Băng 240 > 70 món/phút / Belt 240 > 70" },
                { id: "c", label: "Bến cát nhận nhanh hơn / The sand dock is faster" },
            ],
            answer: "a",
        },
    },
    transfer: {
        q: L("Bài áp dụng. Kho FIFO có kiện đứng đầu, cát xếp sau. Mặt xuất chỉ có tay lọc CÁT. Khi nào cát ra được?", "Transfer: a FIFO buffer holds a crate at the head, sand behind it. Only a SAND filter inserter sits on its output. When does sand come out?"),
        options: [
            { id: "now", label: "Ngay / Right away" },
            { id: "never", label: "Không bao giờ — kiện ở đầu chặn / Never — the head crate blocks" },
            { id: "later", label: "Sau 1 phút / After a minute" },
        ],
        answer: "never",
    },
    deep: {
        label: L("Logic Boolean của tay lọc", "Boolean logic of a filter inserter"),
        goal: L("Ô lấy luôn có hàng. Món có khớp bộ lọc? Ô đích còn chỗ? Dự đoán tay lọc cát làm gì trong mỗi ca. Mô phỏng đủ 4 ca, kiểm tra có hụt món không. Cần đúng 4/4.", "Four cases, the pick tile always holds an item: (type matches?, destination has room?). Predict the sand filter inserter's behaviour in each; the sim runs all four and checks conservation. Pass: 4/4."),
        kind: "quiz",
        quiz: [
            { id: "mr", q: L("Khớp loại · đích còn chỗ", "Match · room at destination"), options: BOOL_OPTS() },
            { id: "mf", q: L("Khớp loại · đích đầy", "Match · destination full"), options: BOOL_OPTS() },
            { id: "nr", q: L("Không khớp · đích còn chỗ", "No match · room"), options: BOOL_OPTS() },
            { id: "nf", q: L("Không khớp · đích đầy", "No match · full"), options: BOOL_OPTS() },
        ],
        evaluate: ({ answers }) => {
            const truth = boolCases();
            const right = Object.entries(truth).filter(([k, v]) => answers?.[k] === v.outcome).length;
            const conserved = Object.values(truth).every((v) => v.conserved);
            return {
                ok: right === 4 && conserved,
                lines: [
                    L(`Đúng ${right}/4 ca · bảo toàn món: ${conserved ? "có" : "KHÔNG"}`, `${right}/4 cases right · items conserved: ${conserved ? "yes" : "NO"}`),
                    L(`Mô phỏng: ${Object.entries(truth).map(([k, v]) => `${k}=${OUTCOME[v.outcome].vi}`).join(" · ")}`, `Sim: ${Object.entries(truth).map(([k, v]) => `${k}=${OUTCOME[v.outcome].en}`).join(" · ")}`),
                ],
            };
        },
    },
    refs: [
        { id: "side", name: L("Một tay lọc cạnh tuyến, kiện đi thẳng", "One side filter, crates run straight"), layout: [], expect: { rate: 30, cost: 37, foot: 32 } },
        { id: "hub", name: L("Ngõ cụt với hai tay lọc đối diện", "Dead-end hub, two opposed filters"), layout: [...route([[8, 8], [12, 8]]), ins(12, 7, 3, INS.FILTER, ITEM.CRATE), ins(12, 9, 1, INS.FILTER, ITEM.SAND), ...route([[12, 6], [12, 4], [20, 4]]), ...route([[12, 10], [12, 12], [20, 12]])], expect: { rate: 30, cost: 39, foot: 29 } },
        { id: "pullCrates", name: L("Lọc KIỆN ra, cát đi thẳng", "Pull the CRATES off, sand runs straight"), layout: [...route([[8, 8], [19, 8]]), ...route([[20, 8], [20, 12]], 0), ins(9, 7, 3, INS.FILTER, ITEM.CRATE), ...route([[9, 6], [9, 4], [20, 4]])], expect: { rate: 30, cost: 37, foot: 32 } },
    ],
    ...NO_TEXT,
};
const L5_SIDE = [...route([[8, 8], [19, 8]]), ...route([[20, 8], [20, 4]], 0), ins(9, 9, 1, INS.FILTER, ITEM.SAND), ...route([[9, 10], [9, 12], [20, 12]])];
L5.refs[0].layout = L5_SIDE;
const OUTCOME = {
    drop: L("lấy rồi thả", "pick & drop"),
    hold: L("lấy rồi giữ", "pick & hold"),
    pass: L("để món đi qua", "let it pass"),
};
function BOOL_OPTS() {
    return [
        { id: "drop", label: "Lấy rồi thả / Pick & drop" },
        { id: "hold", label: "Lấy rồi giữ / Pick & hold" },
        { id: "pass", label: "Để đi qua / Let it pass" },
    ];
}
/** bốn ca Boolean (khớp × đích sẵn sàng) chạy trên mô phỏng thật: tay lọc cát lấy từ băng đi qua, thả lên băng tới bến (mở / đóng) */
export function boolCases() {
    const out = {};
    for (const [id, match, ready] of [
        ["mr", true, true],
        ["mf", true, false],
        ["nr", false, true],
        ["nf", false, false],
    ]) {
        const sim = new FactorySim(8, 5, { ruleset: 2 });
        // tuyến chính: (1,2)→(6,2) tới bến nhận mọi món; tay lọc cát (3,3) hướng Nam lấy (3,2) thả (3,4) → băng → bến (đóng = bến chỉ nhận màng)
        for (let x = 1; x <= 5; x++)
            sim.setup({ k: "place", x, y: 2, kind: KIND.BELT, dir: 0 });
        sim.setup({ k: "place", x: 6, y: 2, kind: KIND.SINK, dir: 0 });
        sim.setup({ k: "place", x: 3, y: 3, kind: KIND.INSERTER, dir: 1, p0: INS.FILTER, p1: ITEM.SAND });
        sim.setup({ k: "place", x: 3, y: 4, kind: KIND.BELT, dir: 0 });
        sim.setup({ k: "place", x: 4, y: 4, kind: KIND.SINK, dir: 0, p0: ready ? 0 : ITEM.MEMBRANE });
        if (!ready) {
            // đích đầy: lấp băng thả bằng món khác loại (bến đóng không nhận) → không còn chỗ
            for (const o of [0, 30, 60, 90, 120])
                sim.seed(3, 4, ITEM.CRATE, o);
        }
        sim.seed(1, 2, match ? ITEM.SAND : ITEM.CRATE, 60);
        const before = sim.itemsOnBelts() + sim.itemsInside();
        const ie = sim.entAt(3, 3);
        sim.run(200);
        const mainSink = sim.entAt(6, 2);
        const side = sim.entAt(4, 4);
        const delivered = sim.crafts[mainSink] + sim.crafts[side];
        const after = sim.itemsOnBelts() + sim.itemsInside() + delivered;
        const held = sim.held[ie] > 0;
        const outcome = held ? "hold" : sim.crafts[ie] > 0 ? "drop" : "pass";
        out[id] = { outcome, conserved: before === after && sim.lost === 0 };
    }
    return out;
}
// ═════════════════════════ MÀN 6 · Phần Nước Giữ Lại ═════════════════════════
const l6Core = route([[12, 6], [16, 6], [16, 4], [21, 4]]);
/** nguồn cát màn 6 theo bản đồ đã chấm: hợp đồng 42, biến thể 24, sâu 60 */
const l6Src = (mode) => (mode === "variant" ? 24 : mode === "deep" ? 60 : 42);
const l6Sand = route([[10, 7], [10, 10], [21, 10]]);
const L6_PRIO = [...route([[2, 6], [9, 6]]), place(10, 6, KIND.SPLIT, 0, SPLIT_MODE.PRIORITY, 1), ...l6Sand, ...l6Core];
const L6 = {
    id: "priority",
    n: 6,
    island: "binhluu",
    ruleset: 2,
    name: L("Phần Nước Giữ Lại", "The Share That Stays"),
    goal: L("Ưu tiên cấp cát cho lò ép (15/phút), đưa cát dư về bến B và lõi về bến A.", "The press gets sand first (15/min); the surplus sand goes to dock B. Dock A takes the cores."),
    band: L("Lớp 7–9", "Grades 7–9"),
    W: 24,
    H: 15,
    terrain: [
        { x0: 12, y0: 2, x1: 15, y1: 3, land: false },
        { x0: 12, y0: 12, x1: 15, y1: 13, land: false },
    ],
    pre: [
        { kind: KIND.SOURCE, x: 1, y: 6, dir: 0, p0: ITEM.SAND, p1: per(42), locked: true },
        { kind: KIND.MACHINE, x: 11, y: 6, dir: 0, p0: RECIPE.PRESS, locked: true },
        { kind: KIND.SINK, x: 22, y: 4, dir: 0, p0: ITEM.CORE, p1: 0, locked: true },
        { kind: KIND.SINK, x: 22, y: 10, dir: 0, p0: ITEM.SAND, p1: 1, locked: true },
    ],
    tools: ["belt", "split", "inserter", "chest"],
    splitModes: [SPLIT_MODE.RR, SPLIT_MODE.PRIORITY],
    warm: 120 * SEC,
    win: 60 * SEC,
    gradeOpts: { warm: 120 * SEC, windows: 2, win: 60 * SEC, targets: [{ label: 0, item: ITEM.CORE }, { label: 1, item: ITEM.SAND }] },
    axes: ["rate", "cost"],
    predict: {
        q: L("Lò ép: 1 cát → 1 lõi mỗi 4 s (tối đa 15/phút). Đặt bộ chia sát lò, ƯU TIÊN ngả THẲNG vào lò và dẫn một ngả khác về bến cát. Nguồn 42 cát/phút. Khi ổn định, lõi / cát dư mỗi phút là bao nhiêu?", "Press: 1 sand → 1 core every 4 s (at most 15/min). A splitter right before the press, its STRAIGHT way PRIORITISED into the machine, another way to the sand dock. Source 42 sand/min. At steady state, cores / surplus sand per minute?"),
        options: opt("14/28", "15/27", "21/21"),
        answer: "15/27",
    },
    bench: {
        note: L("Bàn thử: bộ chia ưu tiên ngả trước ở (10,6)", "Bench: priority splitter (front way) at (10,6)"),
        run: () => {
            const g = benchGrade(L6, L6_PRIO, L6.gradeOpts);
            return sinkRate(g, 0) * 1000 + sinkRate(g, 1);
        },
        option: (v) => nearestPair(L6.predict.options, Math.floor(v / 1000), v % 1000),
        unit: L("lõi / cát mỗi phút", "cores / sand per min"),
    },
    judge: ({ g, layout, mode }) => {
        const a = sinkRate(g, 0);
        const b = sinkRate(g, 1);
        const dev = countLayout(layout, KIND.SPLIT) + countLayout(layout, KIND.INSERTER);
        const src = l6Src(mode);
        // ngưỡng theo nguồn của bản đồ đã chấm: lõi ≥ min(15, nguồn) − 1, cát dư ≥ nguồn − 15 − 1 (chơi thử A: biến thể 24 vẫn đòi ≥ 26)
        const needA = Math.min(15, src) - 1;
        const needB = Math.max(0, src - 15) - 1;
        return {
            pass: a >= needA && b >= needB,
            opt: a >= needA + 1 && b >= needB + 1 && dev <= 1,
            lines: [L(`Nguồn ${src} cát/phút · lõi: ${fmtVi(a)}/phút (cần ≥ ${needA}) · cát dư: ${fmtVi(b)}/phút (cần ≥ ${needB})`, `Source ${src} sand/min · cores: ${fmt(a)}/min (need ≥ ${needA}) · surplus sand: ${fmt(b)}/min (need ≥ ${needB})`), L(`${dev} thiết bị phân phối · C = ${g.cost}`, `${dev} distribution device(s) · C = ${g.cost}`)],
        };
    },
    stars: {
        pass: L("Mỗi phút: lõi ≥ 14, cát dư ≥ 26", "Cores ≥ 14 and surplus sand ≥ 26 per minute"),
        opt: L("Đủ 15 / 27 với tối đa MỘT bộ chia hoặc tay gắp", "Full 15 / 27 with at most ONE distribution device (splitter or inserter)"),
        insight: L("Biến thể nguồn 24/phút: dự đoán lõi / cát theo bố cục, đo rồi giải thích", "Variant source 24/min: predict your cores / sand, measure, explain"),
    },
    why: ({ g, mode }) => {
        const a = sinkRate(g, 0);
        const b = sinkRate(g, 1);
        const src = l6Src(mode);
        const m = g.idle[0];
        const busy = m ? Math.round((100 * m.working) / g.ticks) : 0;
        return L(`Lò ép dùng tối đa 15 cát/phút (mẻ 4 s), kho đầu vào chứa 2 cát. Khi kho đầy, cát rẽ sang nhánh dư. Nguồn ${src}/phút. Đo được lõi ${fmtVi(a)}, cát dư ${fmtVi(b)} (= ${src} − ${fmtVi(a)}), lò bận ${busy}%.`, `The press can only use 15 sand/min (4 s batches) and holds 2 in its input: once full it refuses and sand turns to the surplus branch. Source ${src}/min. Measured: cores ${fmt(a)}, surplus ${fmt(b)} (= ${src} − ${fmt(a)}), machine busy ${busy}%.`);
    },
    formula: "42 − min(42, 15) = 27",
    hint: L("Dùng công cụ Xem, chạm bộ chia → chọn Ưu tiên ngả Trước. Dẫn ngả ưu tiên vào lò, ngả kia về bến cát.", "Tap the splitter (View tool) → choose Priority: Front. The priority way feeds the press; another way runs to the sand dock."),
    variant2: {
        label: L("Nguồn 24/phút", "Source 24/min"),
        desc: L("Mỏ cát giảm còn 24/phút.", "The sand pit drops to 24/min."),
        mods: { params: [{ k: "param", x: 1, y: 6, p1: per(24) }] },
        q: L("Nguồn còn 24 cát/phút. Giữ bố cục CỦA BẠN. Mỗi phút có bao nhiêu lõi / cát dư?", "Source down to 24 sand/min, YOUR layout unchanged. Cores / surplus sand per minute?"),
        options: opt("15/9", "12/12", "8/16"),
        answerOf: ({ g }) => {
            const a = sinkRate(g, 0);
            const b = sinkRate(g, 1);
            const id = nearestPair(opt("15/9", "12/12", "8/16"), a, b);
            const [x, y] = id.split("/").map(Number);
            return Math.abs(x - a) + Math.abs(y - b) <= 3 ? id : `${fmtVi(a)}/${fmtVi(b)}`;
        },
        formula: { vi: "ưu tiên: 24 − min(24, 15) = 9 · luân phiên 2 ngả: 24 ÷ 2 = 12", en: "priority: 24 − min(24, 15) = 9 · round-robin, 2 ways: 24 ÷ 2 = 12" },
        why: {
            q: L("Sao chia ưu tiên cho 15/9, còn luân phiên hai ngả cho 12/12?", "Why does priority give 15/9 but a two-way round-robin 12/12?"),
            options: [
                { id: "a", label: "Ưu tiên thử máy trước: máy lấy đủ 15, phần còn lại mới sang bến / Priority tries the press first; only the rest goes on" },
                { id: "b", label: "Ưu tiên làm máy chạy nhanh hơn / Priority makes the press faster" },
                { id: "c", label: "Luân phiên làm rơi hàng / Round-robin drops items" },
            ],
            answer: "a",
        },
    },
    transfer: {
        q: L("Bài áp dụng. Hai máy ở nhánh ưu tiên dùng tổng 30/phút, nguồn chỉ 24. Bến nhận bao nhiêu cát dư/phút?", "Transfer: the priority branch feeds two machines using 30/min in total, the source gives only 24. Surplus to the dock per minute?"),
        options: opt("0", "6", "24"),
        answer: "0",
    },
    deep: {
        label: L("Thuyết ràng buộc (TOC)", "Theory of Constraints"),
        goal: L("Nguồn 60/phút, có thể đặt THÊM một lò ép. Nút thắt chuyển từ lò sang đâu? Đạt ≥ 29 lõi/phút VÀ ≥ 29 cát dư/phút.", "Source 60/min; you may place ONE extra press. Where does the constraint move? Reach ≥ 29 cores/min AND ≥ 29 surplus sand/min."),
        kind: "play",
        mods: { params: [{ k: "param", x: 1, y: 6, p1: per(60) }], tools: ["press"], limits: { press: 1 } },
        evaluate: ({ layout }) => {
            const r = runContract(L6, layout, "deep");
            if (!r.g)
                return { ok: false, lines: [L(`Bố cục không hợp lệ: ${r.err}`, `Invalid layout: ${r.err}`)] };
            const a = sinkRate(r.g, 0);
            const b = sinkRate(r.g, 1);
            return { ok: a >= 29 && b >= 29, lines: [L(`Lõi ${fmtVi(a)}/phút · cát dư ${fmtVi(b)}/phút (mỗi bên cần ≥ 29)`, `Cores ${fmt(a)}/min · surplus ${fmt(b)}/min (each needs ≥ 29)`)] };
        },
    },
    refs: [
        { id: "prio", name: L("Bộ chia ưu tiên sát máy", "Priority splitter at the press"), layout: L6_PRIO, expect: { rate: 15, cost: 40, foot: 36 } },
        { id: "inserter", name: L("Tay gắp lấy cát từ tuyến chính", "Inserter picks sand off the main line"), layout: [...route([[2, 6], [5, 6], [5, 8], [17, 8], [17, 10], [21, 10]]), ins(11, 7, 3), ...l6Core], expect: { rate: 15, cost: 41, foot: 37 } },
        { id: "rr3", name: L("Chia đều ba ngả (một vào máy)", "Even three-way split (one to the press)"), layout: [...route([[2, 6], [9, 6]]), place(10, 6, KIND.SPLIT, 0), ...l6Sand, ...route([[10, 5], [10, 1], [23, 1], [23, 10]], 2), ...l6Core], expect: { rate: 14, cost: 66, foot: 63 } },
    ],
    ...NO_TEXT,
};
// ═════════════════════════ MÀN 7 · Mẻ Hàng Đêm ═════════════════════════
const L7_PULSE = Array.from({ length: 24 }, (_, i) => 1 + 10 * i);
const L7_TICKETS = Array.from({ length: 24 }, (_, i) => 5 + 20 * i);
const L7_BURST = Array.from({ length: 18 }, (_, i) => 1 + Math.floor((i * 120) / 18));
/** biến thể sâu màn 7: đợt dồn 48 kiện / 12 s, bến 2 kiện/s, chỉ tiêu P95 (một vòng băng đủ chỗ: 12 ô, P95 ≈ 23 s; hai làn song song: ≈ 14 s) */
const L7_DEEP_N = 48;
const L7_DEEP_P95 = 15;
const L7 = {
    id: "night",
    n: 7,
    island: "binhluu",
    ruleset: 2,
    name: L("Mẻ Hàng Đêm", "The Night Batch"),
    goal: L("Mỗi chu kỳ 24 s, 24 kiện dồn tới trong 12 s đầu. Bến nhận đều 1 kiện/s suốt chu kỳ. Đừng để nguồn phát hụt.", "Every 24 s cycle: 24 crates arrive in the first 12 s; the dock takes 1 crate/s all cycle long. Never let a release miss."),
    band: L("Lớp 7–10", "Grades 7–10"),
    W: 24,
    H: 15,
    scheds: [
        { period: 480, phases: L7_PULSE },
        { period: 480, phases: L7_TICKETS },
    ],
    terrain: [
        { x0: 3, y0: 3, x1: 6, y1: 3, land: false },
        { x0: 18, y0: 3, x1: 21, y1: 3, land: false },
        { x0: 3, y0: 11, x1: 6, y1: 11, land: false },
        { x0: 18, y0: 11, x1: 21, y1: 11, land: false },
    ],
    pre: [
        { kind: KIND.SOURCE, x: 10, y: 6, dir: 0, p0: ITEM.CRATE, p1: 0, p2: 1, locked: true },
        { kind: KIND.SINK, x: 13, y: 6, dir: 0, p0: ITEM.CRATE, p1: 0, p2: 2, locked: true },
    ],
    tools: ["belt", "chest", "split"],
    splitModes: [SPLIT_MODE.RR],
    warm: 960,
    win: 480,
    gradeOpts: { warm: 960, windows: 5, win: 480, targets: [{ label: 0, item: ITEM.CRATE }], sampleStock: true },
    axes: ["rate", "foot"],
    predict: {
        q: L("Mỗi chu kỳ 24 s, 24 kiện dồn tới trong 12 s đầu (2 kiện/s). Bến lấy đều 1 kiện/s. Trên bàn thử, kho đệm sát nguồn và bến (bỏ qua chiều dài băng). Đến giữa chu kỳ (giây 12), kho có bao nhiêu kiện?", "Each 24 s cycle: 24 crates arrive in the first 12 s (2/s), the dock takes 1 crate/s all cycle. Bench: a buffer right between source and dock (ignore belt length). Mid-cycle (second 12), how many crates does it hold?"),
        options: opt("8", "12", "24"),
        answer: "12",
    },
    bench: {
        note: L("Bàn thử: đặt nguồn → kho → bến sát nhau, đọc tồn kho ở tick 240 của chu kỳ", "Bench: source → buffer → dock side by side; read stock at cycle tick 240"),
        run: () => {
            // nguồn → kho → bến sát nhau (bỏ qua chiều dài băng)
            const sim = new FactorySim(5, 3, { ruleset: 2 });
            sim.setSchedules(L7.scheds);
            sim.setup({ k: "place", x: 1, y: 1, kind: KIND.SOURCE, dir: 0, p0: ITEM.CRATE, p1: 0, p2: 1 });
            sim.setup(place(2, 1, KIND.CHEST, 0, CHEST_CAP));
            sim.setup({ k: "place", x: 3, y: 1, kind: KIND.SINK, dir: 0, p0: ITEM.CRATE, p1: 0, p2: 2 });
            sim.run(960);
            while (sim.tick % 480 !== 240)
                sim.step();
            return sim.chestCount(sim.entAt(2, 1));
        },
        option: (v) => nearestOpt(L7.predict.options, v),
        unit: L("kiện trong kho", "crates in the buffer"),
    },
    judge: ({ g, mode }) => {
        // số kiện mỗi chu kỳ theo bản đồ đã chấm: hợp đồng 24, biến thể 18 (chơi thử C · B1 — trước đòi 23/24 cả ở biến thể 18 kiện)
        const N = mode === "variant" ? L7_BURST.length : mode === "deep" ? L7_DEEP_N : 24;
        const cyc = (g.sinks[0]?.perWindow ?? []).map((v) => Math.round((v * 480) / 1200));
        const minC = cyc.length ? Math.min(...cyc) : 0;
        const full = minC >= N && g.missedRelease === 0;
        return {
            pass: minC >= N - 1 && g.missedRelease === 0,
            opt: full && (g.footprint <= 2 || g.cost <= 4),
            lines: [
                L(`Giao theo chu kỳ: ${cyc.join(" · ")} (cần ≥ ${N - 1}/${N}) · phát hụt ${g.missedRelease}`, `Delivered per cycle: ${cyc.join(" · ")} (need ≥ ${N - 1}/${N}) · missed releases ${g.missedRelease}`),
                L(
                // chưa đo được (không có hàng tới bến) → "—" thay vì "?" (chơi thử mù đợt 3: "chờ nhiều nhất ? kiện" trông như lỗi)
                `Mặt bằng F = ${g.footprint} ô · vật tư C = ${g.cost} · chờ nhiều nhất ${g.inventory.queuePeak ?? "—"} kiện (tính cả hàng đang đi: ${g.inventory.peak ?? "—"})`, `Footprint F = ${g.footprint} tiles · materials C = ${g.cost} · peak queue ${g.inventory.queuePeak ?? "—"} crates (with items riding: ${g.inventory.peak ?? "—"})`),
                // biến thể: bến vẫn mở vé 1/s (24 vé / chu kỳ) nhưng chỉ 18 kiện tới → 45/phút là đúng, 6 vé trống (chơi thử D · bug 2)
                ...(mode === "variant"
                    ? [
                        L(`Bến vẫn mở 1 vé/s = 24 vé mỗi chu kỳ. Chỉ ${N} kiện tới → ${N} × 2,5 chu kỳ/phút = ${fmtVi(N * 2.5)}/phút, nên còn đúng ${24 - N} vé trống mỗi chu kỳ.`, `The dock still offers 1 ticket/s = 24 per cycle, but only ${N} crates arrive → ${N} × 2.5 cycles/min = ${fmt(N * 2.5)}/min; ${24 - N} empty tickets per cycle are expected.`),
                    ]
                    : []),
            ],
        };
    },
    stars: {
        pass: L("≥ 23/24 từng chu kỳ (đo 5 chu kỳ), không phát hụt", "≥ 23/24 every cycle over 5 measured cycles, no missed release"),
        opt: L("Đủ 24/24 mỗi chu kỳ VÀ (mặt bằng F ≤ 2 ô HOẶC vật tư C ≤ 4). Kho gọn nhưng đắt (C 10), băng rẻ nhưng tốn chỗ.", "Full 24/24 every cycle AND (footprint F ≤ 2 OR materials C ≤ 4): a buffer is compact but costly (C 10), belts are cheap but take room — two ends of the trade-off"),
        insight: L("Biến thể 18 kiện dồn trong 6 s: dự đoán lượng kiện chờ nhiều nhất, đo theo bố cục rồi giải thích", "Variant 18 crates in 6 s: predict how many crates must wait at the busiest moment, measure on your layout, explain"),
    },
    why: ({ g, mode }) => {
        const peak = g.inventory.peak ?? 0;
        const q = g.inventory.queuePeak ?? peak;
        const v = mode === "variant";
        const [n, s, t] = v ? [18, 6, 6] : [24, 12, 12];
        return L(`Trong ${s} s đầu, ${n} kiện tới mà chỉ có ${t} vé → chênh lũy kế lớn nhất là ${n} − ${t} = ${n - t}. Sau đó hết hàng mới, bến vẫn mở đều 1/s để xả. Có lúc ${q} kiện phải chờ. Tính cả hàng đang đi, tồn kho tối đa ${peak} món. Phát hụt ${g.missedRelease}.`, `In the first ${s} s, ${n} crates arrive but only ${t} tickets pass → the largest cumulative gap is ${n} − ${t} = ${n - t}; afterwards no crates arrive but tickets keep draining 1/s. Your yard: at the busiest moment ${q} crates had to wait; adding those riding the route it held at most ${peak} items; ${g.missedRelease} missed releases.`);
    },
    formula: "max(A(t) − D(t)) = 24 − 12 = 12",
    hint: L("Nguồn phát hụt khi ô ngay trước nguồn còn đầy. Kho nhận ở 3 mặt và chỉ XUẤT ở mặt có mũi tên. Xoay mũi tên về bến. Nếu bỏ kho, băng phải chứa ≥ 12 kiện (4 kiện/ô).", "The source misses when the tile in front of it is still full. A buffer takes items on 3 faces and OUTPUTS only on its arrow face — rotate it so the arrow points toward the dock. Without a buffer, belts must hold ≥ 12 crates (4 per tile)."),
    hintOf: ({ g, layout }) => {
        // gợi ý theo bố cục THẬT (chơi thử C · B7: gợi ý cũ đổ lỗi "hai ô băng" trong khi kho bị xoay sai)
        const occ = new Set(["13,6"]);
        for (const c of layout)
            if (c.k === "place")
                occ.add(`${c.x},${c.y}`);
        for (const c of layout)
            if (c.k === "place" && c.kind === KIND.CHEST) {
                const ox = c.x + DX[c.dir ?? 0];
                const oy = c.y + DY[c.dir ?? 0];
                if (!occ.has(`${ox},${oy}`))
                    return {
                        ...L(`Kho của bạn đang xuất về một ô trống (vòng vàng nhấp nháy trên bản đồ), nên hàng dừng lại. Kho chỉ xuất ở mặt có mũi tên. Bấm R khi đặt (hoặc đặt lại) để xoay mũi tên về bến.`, `Your buffer outputs into an empty tile (the blinking amber ring on the map), so items go nowhere. A buffer outputs only on its arrow face: press R while placing (or re-place it) so the arrow points to the dock.`),
                        at: { x: ox, y: oy },
                    };
            }
        if (g.missedRelease > 0 && !countLayout(layout, KIND.CHEST)) {
            const tiles = countLayout(layout, KIND.BELT);
            return L(`${tiles} ô băng chứa tối đa ~${tiles * 4} kiện. Đợt dồn cần ≥ 12 chỗ chờ, chưa tính hàng đang đi → nguồn tắc ${g.missedRelease} lần. Kéo băng vòng dài hơn hoặc dùng kho.`, `${tiles} belt tiles hold at most ~${tiles * 4} crates but the burst needs ≥ 12 waiting spots plus room for items in transit → the source blocked ${g.missedRelease} times. Loop a longer belt or use a buffer.`);
        }
        return null;
    },
    variant2: {
        label: L("18 kiện trong 6 s", "18 crates in 6 s"),
        desc: L("Nguồn dồn 18 kiện trong 6 s đầu chu kỳ. Bến vẫn mở 1 vé/s (24 vé, chỉ 18 kiện → 45/phút).", "New schedule: 18 crates burst in the first 6 s of the cycle; the dock still offers 1 ticket/s (24 tickets, only 18 crates → 45/min)."),
        mods: {
            scheds: [
                { period: 480, phases: L7_BURST },
                { period: 480, phases: L7_TICKETS },
            ],
        },
        q: L("Lịch 18 kiện / 6 s, bến vẫn mở 1 vé/s. Giữ bố cục CỦA BẠN. Lúc đông nhất, mấy kiện phải ĐỨNG CHỜ (đã tới nhưng chưa có vé, bỏ qua hàng đang đi)?", "Schedule 18 crates / 6 s, the dock still 1 ticket/s, YOUR layout unchanged. At the busiest moment, how many crates must WAIT (arrived but no ticket yet — not counting crates still riding the route)?"),
        options: opt("6", "12", "18"),
        // đại lượng = chỗ chờ đỉnh max(A(t − τ) − D(t)); trước đây lấy tồn đỉnh GỒM hàng đang chạy nên tuyến 4 ô ra 16–18 ≠ 12 của đề (chơi thử D · bug 2)
        answerOf: ({ g }) => {
            const q = g.inventory.queuePeak ?? g.inventory.peak ?? 0;
            return g.missedRelease > 0 || !g.sinks[0]?.count ? fmtVi(q) : nearestOpt(opt("6", "12", "18"), q);
        },
        formula: "max(A(t) − D(t)) = 18 − 6 = 12",
        why: {
            q: L("Điều gì quyết định số chỗ đệm cần có?", "What sets how much buffer you need?"),
            options: [
                { id: "a", label: "Chênh lũy kế lớn nhất giữa phát và nhận / The largest cumulative gap between arrivals and pickups" },
                { id: "b", label: "Tốc độ băng / Belt speed" },
                { id: "c", label: "Tổng số vé trong chu kỳ / Total tickets per cycle" },
            ],
            answer: "a",
        },
    },
    transfer: {
        q: L("Bài áp dụng. Vẫn 24 kiện/chu kỳ, nhưng nguồn dồn hàng trong 6 s và bến giữ lịch cũ. Cần đệm nhiều hơn, ít hơn hay như cũ?", "Transfer: still 24 crates per cycle but released within 6 s; the dock keeps its schedule. Do you need more, less or the same buffer?"),
        options: [
            { id: "more", label: "Nhiều hơn / More" },
            { id: "less", label: "Ít hơn / Less" },
            { id: "same", label: "Như cũ / Same" },
        ],
        answer: "more",
    },
    deep: {
        label: L("Đường cong lũy kế và định luật Little: tính đệm theo P95", "Cumulative curves & Little's law: size a buffer to a P95 target"),
        goal: L(`Kho đang bảo trì. Chỉ dùng băng và bộ chia. Nguồn dồn ${L7_DEEP_N} kiện trong 12 s đầu mỗi chu kỳ 24 s (4 kiện/s), bến nhận 2 kiện/s. Giao đủ ${L7_DEEP_N}/chu kỳ, 0 phát hụt VÀ P95 đầu–cuối ≤ ${L7_DEEP_P95} s. Chỗ chờ cần = chênh lũy kế lớn nhất (dọc). Thời gian chờ = khoảng ngang giữa hai đường, CỘNG thời gian đi trên băng (1 s/ô). Vòng băng đủ chỗ thì quá chậm.`, `The buffer is under maintenance — belts and splitters only. New schedule: ${L7_DEEP_N} crates burst in the first 12 s of each 24 s cycle (4/s), the dock takes 2/s. Deliver all ${L7_DEEP_N} per cycle, 0 missed releases AND P95 end-to-end ≤ ${L7_DEEP_P95} s. Waiting room = the largest vertical gap of the cumulative curves; waiting time = their horizontal gap PLUS time riding belts (1 s/tile) — one long loop has the room but is too slow.`),
        kind: "play",
        mods: {
            scheds: [
                { period: 480, phases: Array.from({ length: L7_DEEP_N }, (_, i) => 1 + Math.floor((i * 240) / L7_DEEP_N)) },
                { period: 480, phases: Array.from({ length: L7_DEEP_N }, (_, i) => 5 + Math.floor((i * 480) / L7_DEEP_N)) },
            ],
            ban: ["chest"],
        },
        evaluate: ({ layout }) => {
            if (countLayout(layout, KIND.CHEST))
                return { ok: false, lines: [L("Kho bảo trì trong bài Sâu. Chỉ dùng băng và bộ chia.", "The buffer is under maintenance in the deep variant — belts and splitters only.")] };
            const r = runContract(L7, layout, "deep");
            if (!r.g)
                return { ok: false, lines: [L(`Bố cục không hợp lệ: ${r.err}`, `Invalid layout: ${r.err}`)] };
            const g = r.g;
            const cyc = (g.sinks[0]?.perWindow ?? []).map((v) => Math.round((v * 480) / 1200));
            const minC = cyc.length ? Math.min(...cyc) : 0;
            const p95 = g.latency.p95 === null ? Infinity : g.latency.p95 / SEC;
            const p50 = g.latency.p50 === null ? null : g.latency.p50 / SEC;
            const ok = minC >= L7_DEEP_N && g.missedRelease === 0 && p95 <= L7_DEEP_P95;
            return {
                ok,
                lines: [
                    L(`Giao theo chu kỳ: ${cyc.join(" · ")} (cần ${L7_DEEP_N}) · phát hụt ${g.missedRelease} (cần 0)`, `Delivered per cycle: ${cyc.join(" · ")} (need ${L7_DEEP_N}) · missed releases ${g.missedRelease} (need 0)`),
                    L(`P95 đầu–cuối ${Number.isFinite(p95) ? fmtVi(p95) + " s" : "—"} (cần ≤ ${L7_DEEP_P95} s) · P50 ${p50 === null ? "—" : fmtVi(p50) + " s"} · tồn đỉnh ${g.inventory.peak ?? "—"} · C = ${g.cost}`, `P95 end-to-end ${Number.isFinite(p95) ? fmt(p95) + " s" : "—"} (need ≤ ${L7_DEEP_P95} s) · P50 ${p50 === null ? "—" : fmt(p50) + " s"} · peak stock ${g.inventory.peak ?? "—"} · C = ${g.cost}`),
                    L(`Theo Little, tồn trung bình ≈ λ · W = 2 kiện/s × thời gian trong bãi. Vẫn đủ chỗ chờ mà ít ô nối tiếp hơn thì W giảm.`, `Little: mean stock ≈ λ · W = 2 crates/s × time in the yard — the same waiting room with fewer tiles in series gives a smaller W.`),
                ],
            };
        },
    },
    refs: [
        { id: "chest", name: L("Kho gọn sát nguồn", "Compact buffer at the source"), layout: [place(11, 6, KIND.CHEST, 0, CHEST_CAP), belt(12, 6, 0)], expect: { rate: 60, cost: 11, foot: 2, missed: 0 } },
        { id: "beltLoop", name: L("Tích trên băng vòng", "Store on a looped belt"), layout: [belt(11, 6, 3), belt(11, 5, 0), belt(12, 5, 0), belt(13, 5, 1)], expect: { rate: 60, cost: 4, foot: 4, missed: 0 } },
        { id: "twoQueues", name: L("Hai hàng chờ qua bộ chia", "Two queues via a splitter"), layout: [place(11, 6, KIND.SPLIT, 0), ...route([[11, 5], [11, 4], [13, 4], [13, 5]], 1), ...route([[11, 7], [11, 8], [13, 8], [13, 7]], 3), belt(12, 6, 0)], expect: { rate: 60, cost: 15, foot: 12, missed: 0 } },
    ],
    ...NO_TEXT,
};
/** bàn M/D/1: nguồn xung theo lịch giả Poisson (8 hạt) → kho → tay gắp (20 tick / món) → bến; đo λ, Wq (từ độ trễ), Lq (mẫu mỗi tick) */
export function mdOne(seeds = 8, warmTicks = 5 * 60 * SEC, measTicks = 30 * 60 * SEC) {
    let arrivals = 0;
    let waitSum = 0;
    let waitN = 0;
    let qSum = 0;
    let qN = 0;
    let overflow = 0;
    const period = warmTicks + measTicks;
    for (let seed = 1; seed <= seeds; seed++) {
        // LCG tất định; xác suất đến mỗi tick p = 36 / 1200 = 0,03 (Bernoulli → giả Poisson lượng tử theo tick)
        let x = seed * 2654435761;
        const rnd = () => {
            x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
            return x / 4294967296;
        };
        const phases = [];
        for (let t = 1; t < period; t++)
            if (rnd() < 36 / 1200)
                phases.push(t);
        const sim = new FactorySim(6, 3, { ruleset: 2, trace: true });
        sim.setSchedules([{ period: period + 10, phases }]);
        sim.setup({ k: "place", x: 0, y: 1, kind: KIND.SOURCE, dir: 0, p0: ITEM.CRATE, p1: 0, p2: 1 });
        sim.setup({ k: "place", x: 1, y: 1, kind: KIND.CHEST, dir: 0, p0: CHEST_CAP });
        sim.setup({ k: "place", x: 2, y: 1, kind: KIND.INSERTER, dir: 0 });
        sim.setup({ k: "place", x: 3, y: 1, kind: KIND.SINK, dir: 0 });
        sim.run(warmTicks);
        sim.latFrom = sim.tick;
        sim.latTo = sim.tick + measTicks;
        const ch = sim.entAt(1, 1);
        const src = sim.entAt(0, 1);
        const n0 = sim.crafts[src];
        for (let t = 0; t < measTicks; t++) {
            sim.step();
            qSum += sim.chestCount(ch);
            qN++;
        }
        arrivals += sim.crafts[src] - n0;
        overflow += sim.cnt2[src];
        sim.run(600);
        const h = sim.lat.get(sim.entAt(3, 1));
        if (h)
            for (let i = 0; i < h.length; i++)
                if (h[i]) {
                    // độ trễ = chờ trong kho + 10 tick quay tới bến → Wq = độ trễ − 10
                    waitSum += h[i] * Math.max(0, i - 10);
                    waitN += h[i];
                }
    }
    const lambda = arrivals / ((qN / SEC) || 1);
    const Wq = waitN ? waitSum / waitN / SEC : 0;
    return { lambda, Wq, Lq: qSum / (qN || 1), overflow };
}
// ═════════════════════════ MÀN 8 · Qua Vai Đá ═════════════════════════
const L8 = {
    id: "shoulder",
    n: 8,
    island: "bacda",
    ruleset: 2,
    name: L("Qua Vai Đá", "Over the Rock Shoulder"),
    goal: L("Đưa 180 kiện/phút qua vai đá. Chọn hầm xuyên đá, cầu qua vịnh hoặc dốc vòng xuống bãi thấp.", "Carry 180 crates/min past the rock shoulder. Three corridors: tunnel through rock, bridge over the bay, or ramps down to the low yard."),
    band: L("Lớp 6–9", "Grades 6–9"),
    W: 28,
    H: 15,
    terrain: [
        { x0: 0, y0: 0, x1: 27, y1: 14, h: 1 },
        { x0: 12, y0: 0, x1: 15, y1: 3, water: true, h: 0 },
        { x0: 12, y0: 4, x1: 15, y1: 10, h: 2, land: false },
        { x0: 12, y0: 11, x1: 15, y1: 14, h: 0 },
    ],
    ramps: [
        [11, 12, 0],
        [15, 12, 0],
    ],
    pre: [
        { kind: KIND.SOURCE, x: 2, y: 7, dir: 0, p0: ITEM.CRATE, p1: per(180), locked: true },
        { kind: KIND.SINK, x: 25, y: 7, dir: 0, p0: ITEM.CRATE, p1: 0, locked: true },
    ],
    tools: ["belt", "tunnel", "bridge"],
    predictGate: "pairTime",
    splitModes: [SPLIT_MODE.RR],
    warm: 90 * SEC,
    win: 60 * SEC,
    gradeOpts: { warm: 90 * SEC, windows: 2, win: 60 * SEC, targets: [{ label: 0, item: ITEM.CRATE }] },
    axes: ["tFirst", "cost"],
    predict: {
        // nêu đủ quy tắc cần dùng (chơi thử D: thiếu "cặp tâm cách d ô = d + 1 ô logic" nên phải đoán mò)
        q: L("Băng chở hàng đi 1 ô logic mỗi giây, tối đa 240 kiện/phút. Tâm hai miệng cách nhau d ô thì món đi d + 1 ô logic (miệng vào, d − 1 ô ngầm, miệng ra). Tâm hai miệng hầm qua vai đá cách nhau 5 ô, băng thoáng, nguồn 180. Món qua hầm mất bao lâu? Thông lượng đến bến là bao nhiêu?", "Belts move 1 logical tile per second, at most 240 crates/min. Crossing rule: two mouths whose centres are d tiles apart make an item travel d + 1 logical tiles (entry, d − 1 hidden tiles, exit). The tunnel pair through the shoulder has centres 5 apart, a clear belt, source 180. Time through the pair and final throughput?"),
        options: opt("5 s/180", "6 s/180", "6 s/240"),
        answer: "6 s/180",
    },
    bench: {
        note: L("Bàn thử: nguồn → miệng hầm → (5 ô) → miệng ra → bến. Đếm tick từ lúc nhả tới lúc nhận.", "Bench: source → tunnel entry → (5 tiles) → exit → dock; ticks from release to delivery"),
        run: () => {
            const sim = new FactorySim(9, 3, { ruleset: 2, trace: true });
            sim.setup({ k: "place", x: 0, y: 1, kind: KIND.SOURCE, dir: 0, p0: ITEM.CRATE, p1: per(180) });
            sim.setup(pair(KIND.TUNNEL, 1, 1, 0, 5));
            sim.setup({ k: "place", x: 7, y: 1, kind: KIND.SINK, dir: 0 });
            const g = grade(sim, { warm: 600, windows: 1 });
            const secs = Math.round((g.tFirst ?? 0) / SEC);
            return secs * 1000 + g.minPerMin;
        },
        option: (v) => `${Math.floor(v / 1000)} s/${v % 1000}`,
        unit: L("(thời gian qua cặp / thông lượng)", "(time through the pair / throughput)"),
    },
    judge: ({ g }) => {
        const t = g.tFirst === null ? null : g.tFirst / SEC;
        return {
            pass: g.minPerMin >= 179,
            opt: g.minPerMin >= 179 && ((t !== null && t <= 24) || g.cost <= 32),
            lines: [
                L(`Bến ${fmtVi(g.minPerMin)} kiện/phút (cần ≥ 179)`, `Dock ${fmt(g.minPerMin)} crates/min (need ≥ 179)`),
                L(`Kiện đầu đến sau ${t === null ? "—" : fmtVi(t) + " s"} · vật tư C = ${g.cost} · mặt bằng F = ${g.footprint}`, `First crate after ${t === null ? "—" : fmt(t) + " s"} · materials C = ${g.cost} · footprint F = ${g.footprint}`),
            ],
        };
    },
    stars: {
        pass: L("Bến ≥ 179 kiện/phút", "Dock ≥ 179 crates/min"),
        opt: L("Kiện đầu đến trong ≤ 24 s HOẶC vật tư C ≤ 32 (hai đầu đường Pareto)", "First crate ≤ 24 s OR materials C ≤ 32 (two ends of the Pareto front)"),
        insight: L("Biến thể cấm khoan: dự đoán thông lượng qua cầu / dốc, đo rồi giải thích chênh lệch thời gian", "No-bore variant: predict bridge / ramp throughput, measure, explain the time difference"),
    },
    why: ({ g }) => {
        const t = g.tFirst === null ? 0 : g.tFirst / SEC;
        if (g.minPerMin < 179)
            // tuyến chưa thông: không "giải thích" số 0 bằng min(180, 240) (chơi thử C · B2)
            return L(`Tuyến chỉ giao ${fmtVi(g.minPerMin)} kiện/phút vì có chỗ đứt hoặc tắc. Bật Xem rồi trỏ vào ô để biết lý do. Đầu băng màu đỏ = chưa nối. Khi tuyến thông, thông lượng = min(nguồn 180, băng 240) = 180 dù tuyến dài hay ngắn.`, `Your route delivers only ${fmt(g.minPerMin)} crates/min — something is broken or jammed (use Inspect and hover a tile to see why; a red belt end leads nowhere). Once the route flows, throughput = min(source 180, belt 240) = 180 however long it is.`);
        return L(`Qua mỗi ô logic mất 1 s. Nếu tâm hai miệng cách d ô, hàng đi d + 1 ô logic. Kiện đầu đến sau ${fmtVi(t)} s ≈ ${Math.round(t)} ô logic. Có ${g.inventory.end} món trên đường. Thông lượng = min(nguồn 180, băng 240) = ${fmtVi(g.minPerMin)}. Đường dài làm tăng độ trễ và tồn kho, thông lượng giữ nguyên.`, `Each logical tile takes 1 s; a crossing with centres d apart is d + 1 logical tiles. Your route delivers the first crate after ${fmt(t)} s ≈ ${Math.round(t)} logical tiles and holds ${g.inventory.end} items en route. Throughput = min(source 180, belt 240) = ${fmt(g.minPerMin)} — a longer route adds time and stock, not less flow.`);
    },
    formula: "T = n × 1 s · Q = min(180, 240)",
    hint: L("Chọn Hầm, chạm miệng vào (nơi băng dẫn tới) rồi chạm ô ra sáng xanh. Hai miệng hầm phải cùng cao độ. Cầu cần ít nhất một ô nước bên dưới.", "Pick the Tunnel tool, tap the entry (where the belt arrives), then tap a green exit tile. Tunnels need both mouths at the same height; bridges need water below."),
    variant2: {
        label: L("Đá cấm khoan", "No-bore rock"),
        desc: L("Dải đá này cấm khoan, nên không thể đặt hầm. Hãy đi qua cầu hoặc dốc.", "The rock band is marked no-bore — tunnels are refused. Rebuild via bridge or ramps."),
        mods: { terrain: [{ x0: 12, y0: 4, x1: 15, y1: 10, noBore: true }] },
        q: L("Đá cấm khoan. Tuyến cầu hoặc dốc của BẠN giao bao nhiêu/phút?", "Rock is no-bore; YOUR bridge or ramp route. What does the dock receive per minute?"),
        options: opt("120", "180", "240"),
        answerOf: ({ g }) => nearestWithin(opt("120", "180", "240"), g.minPerMin, 15),
        why: {
            q: L("Vì sao tuyến dài hơn vẫn giao 180?", "Why does the longer route still carry 180?"),
            options: [
                { id: "a", label: "Đường dài chỉ thêm thời gian & tồn; dòng = min(nguồn, băng) / Length adds time & stock; flow = min(source, belt)" },
                { id: "b", label: "Cầu chạy nhanh hơn / Bridges run faster" },
                { id: "c", label: "Dốc tăng tốc băng / Ramps speed belts up" },
            ],
            answer: "a",
        },
    },
    transfer: {
        q: L("Bài áp dụng. Bến dời xa hơn, qua vạt nước rộng 7 ô (tâm hai bờ cách 8). Nối tuyến thế nào?", "Transfer: the dock moves beyond a 7-tile-wide water gap (banks 8 apart). What do you do?"),
        options: [
            { id: "pier", label: "Thêm chỗ neo giữa nước, hai cặp nối tiếp / Add a pier, two pairs in series" },
            { id: "speed", label: "Tăng tốc băng / Speed up the belt" },
            { id: "none", label: "Không làm được / Impossible" },
        ],
        answer: "pier",
    },
    deep: {
        label: L("Tuyến và biên Pareto", "Paths & the Pareto front"),
        goal: L("Nộp ít nhất hai bố cục để thấy phải cân đối C / thời gian. Giành CẢ hai chứng chỉ C ≤ 32 và kiện đầu ≤ 24 s (hai lượt riêng hoặc một thiết kế đạt cả hai). Giải thích vì sao Dijkstra chọn khác nhau khi tối ưu chi phí và độ dài, nếu cạnh hầm đắt nhưng ngắn.", "Submit at least two layouts proving the C / time trade-off: earn BOTH certificates C ≤ 32 and first crate ≤ 24 s (two separate runs, or one design with both). Explain: Dijkstra by cost and by length disagree when the tunnel edge is costly but short."),
        kind: "bests",
        evaluate: ({ bests }) => {
            const c = bests?.cost;
            const t = bests?.tFirst;
            const okC = c !== undefined && c <= 32;
            const okT = t !== undefined && t <= 24;
            return {
                ok: okC && okT,
                lines: [
                    L(`Kỷ lục vật tư C (đạt hợp đồng): ${c ?? "—"} ${okC ? "✓" : "(cần ≤ 32)"}`, `Best materials C (passing): ${c ?? "—"} ${okC ? "✓" : "(need ≤ 32)"}`),
                    L(`Kỷ lục kiện đầu đến: ${t === undefined ? "—" : fmtVi(t) + " s"} ${okT ? "✓" : "(cần ≤ 24 s)"}`, `Best first crate: ${t === undefined ? "—" : fmt(t) + " s"} ${okT ? "✓" : "(need ≤ 24 s)"}`),
                ],
            };
        },
    },
    refs: [
        { id: "tunnel", name: L("Hầm thẳng qua vai đá", "Straight tunnel through the shoulder"), layout: [...route([[3, 7], [10, 7]]), pair(KIND.TUNNEL, 11, 7, 0, 5), ...route([[17, 7], [24, 7]])], expect: { rate: 180, cost: 36, foot: 18, tFirst: 21.95 } },
        { id: "bridge", name: L("Cầu qua vịnh hàng 3", "Bridge over the bay (row 3)"), layout: [...route([[3, 7], [3, 3], [10, 3]], 0), pair(KIND.BRIDGE, 11, 3, 0, 5), ...route([[17, 3], [24, 3], [24, 6]], 1), belt(24, 7, 0)], expect: { rate: 180, cost: 40, foot: 26, tFirst: 29.95 } },
        { id: "ramp", name: L("Dốc vòng xuống bãi thấp hàng 12", "Ramps through the low yard (row 12)"), layout: [...route([[3, 7], [3, 12], [23, 12], [23, 7]], 0), belt(24, 7, 0)], expect: { rate: 180, cost: 32, foot: 32, tFirst: 31.95 } },
    ],
    ...NO_TEXT,
};
// ═════════════════════════ MÀN 9 · Đường Dây Qua Mù ═════════════════════════
const L9_GEN = [2, 6];
const L9 = {
    id: "wires",
    n: 9,
    island: "bacda",
    ruleset: 2,
    gridPower: true,
    name: L("Đường Dây Qua Mù", "A Line Through the Mist"),
    goal: L("Lò ép trên bờ cao chưa có điện. Dùng cột sứ kéo điện từ Trạm Gió (80 W) qua eo nước để bến nhận 15 lõi/phút.", "The press on the high bank has no power. Run porcelain poles from the Wind Station (80 W) across the strait so the dock gets 15 cores/min."),
    band: L("Lớp 7–10", "Grades 7–10"),
    W: 27,
    H: 15,
    terrain: [
        { x0: 13, y0: 0, x1: 26, y1: 14, h: 1 },
        { x0: 10, y0: 3, x1: 12, y1: 9, water: true, h: 0 },
    ],
    pre: [
        { kind: KIND.GEN, x: L9_GEN[0], y: L9_GEN[1], dir: 0, p0: GEN_WIND, locked: true },
        { kind: KIND.SOURCE, x: 18, y: 3, dir: 1, p0: ITEM.SAND, p1: per(30), locked: true },
        lockBelt(18, 4, 1),
        lockBelt(18, 5, 1),
        { kind: KIND.MACHINE, x: 18, y: 6, dir: 0, p0: RECIPE.PRESS, locked: true },
        ...lockLine(route([[19, 6], [23, 6]])),
        { kind: KIND.SINK, x: 24, y: 6, dir: 0, p0: ITEM.CORE, p1: 0, locked: true },
    ],
    tools: ["pole"],
    splitModes: [],
    warm: 90 * SEC,
    win: 60 * SEC,
    gradeOpts: { warm: 90 * SEC, windows: 2, win: 60 * SEC, targets: [{ label: 0, item: ITEM.CORE }] },
    axes: ["rate", "poles"],
    predict: {
        q: L("Một cột đặt sát lò ép, đủ gần để cấp điện. Lưới của cột CHƯA nối tới bờ có trạm 80 W. Bến nhận bao nhiêu lõi/phút?", "One pole right next to the press (it covers the machine), but that pole's network is NOT linked to the 80 W station. How many cores/min reach the dock?"),
        options: opt("0", "10", "15"),
        answer: "0",
    },
    bench: {
        note: L("Bàn thử: chỉ một cột ở (17,6)", "Bench: a single pole at (17,6)"),
        run: () => benchGrade(L9, [pole(17, 6)], L9.gradeOpts).minPerMin,
        option: (v) => nearestOpt(L9.predict.options, v),
        unit: L("lõi/phút", "cores/min"),
    },
    scenarios: (layout) => {
        const poles = layout.filter((c) => c.k === "place" && c.kind === KIND.POLE);
        return poles.map((p) => ({ id: `${p.x},${p.y}`, label: L(`Mất cột (${p.x},${p.y})`, `Lose pole (${p.x},${p.y})`), layout: layout.filter((c) => c !== p) }));
    },
    judge: ({ g, layout, scen }) => {
        const n = countLayout(layout, KIND.POLE);
        const worst = scen?.length ? Math.min(...scen.map((s) => s.min)) : 0;
        return {
            pass: g.minPerMin >= 14.9,
            opt: g.minPerMin >= 14.9 && (n <= 4 || worst >= 14.9),
            lines: [
                L(`Bến ${fmtVi(g.minPerMin)} lõi/phút (cần ≥ 15) · ${n} cột`, `Dock ${fmt(g.minPerMin)} cores/min (need ≥ 15) · ${n} poles`),
                L(`Mất một cột bất kỳ, thấp nhất còn ${fmtVi(worst)}/phút`, `Lose any one pole: worst case ${fmt(worst)}/min`),
            ],
        };
    },
    stars: {
        pass: L("Bến ≥ 15 lõi/phút", "Dock ≥ 15 cores/min"),
        opt: L("≤ 4 cột HOẶC vẫn 15/phút khi mất BẤT KỲ một cột", "≤ 4 poles OR still 15/min after losing ANY one pole"),
        insight: L("Biến thể: cột sát trạm nhất đổ. Dự đoán, đo rồi giải thích.", "Variant: your pole nearest the station falls — predict, measure, explain"),
    },
    why: ({ g, layout, scen }) => {
        const n = countLayout(layout, KIND.POLE);
        const cuts = scen?.filter((s) => s.min < 14.9).map((s) => s.id) ?? [];
        return L(`Máy chạy khi nằm trong vùng cấp (≤ 2 ô, cùng cao độ) → cột nối lưới có nguồn → nguồn đủ công suất (80 ≥ 60). Đặt ${n} cột, đo được ${fmtVi(g.minPerMin)}/phút. ${cuts.length ? `Điểm khớp (mất là đứt): ${cuts.join(" · ")}.` : "Không có điểm khớp — mất một cột vẫn chạy."}`, `A machine runs when: inside a supply area (≤ 2 tiles, same height) → that pole's network has a source → the source has enough watts (80 ≥ 60). You used ${n} poles and measured ${fmt(g.minPerMin)}/min. ${cuts.length ? `Articulation points (losing one cuts power): ${cuts.join(" · ")}.` : "No articulation point — losing one pole still runs."}`);
    },
    formula: "S = 0 ⇒ s = 0 · S ≥ D ⇒ s = 1",
    hint: L("Cột nối nhau trong phạm vi ≤ 6 ô (Manhattan). Đặt cột cách máy hoặc trạm tối đa 2 ô, cùng cao độ. Bật Quan sát → Điện để xem lưới.", "Poles link within 6 tiles (Manhattan); machines and stations need a pole within 2 tiles at the same height. Turn on View → Power to see networks."),
    variant2: {
        label: L("Cột gần trạm đổ", "Pole by the station falls"),
        desc: L("Gió quật đổ cột gần Trạm Gió nhất.", "Wind knocks down your pole closest to the Wind Station."),
        mods: {},
        q: L("Cột của BẠN gần trạm nhất đã đổ. Bến nhận bao nhiêu lõi/phút?", "YOUR pole closest to the station falls. Cores/min at the dock?"),
        options: opt("0", "15"),
        answerOf: ({ scen, layout }) => {
            const near = nearestPoleId(layout);
            const s = scen?.find((x) => x.id === near);
            return nearestOpt(opt("0", "15"), s ? s.min : 0);
        },
        why: {
            q: L("Vì sao mất cột làm máy dừng HẲN thay vì chạy chậm?", "Why does losing a pole STOP the machine rather than slow it?"),
            options: [
                { id: "a", label: "Mạng của máy không còn nguồn: S = 0 → s = 0 / The machine's network has no source: S = 0 → s = 0" },
                { id: "b", label: "Thiếu gió / Not enough wind" },
                { id: "c", label: "Băng đầy / The belt is full" },
            ],
            answer: "a",
        },
    },
    transfer: {
        q: L("Bài áp dụng. Hai nhóm đèn dùng hai cột khác nhau. Một nhóm tắt. Kiểm tra gì để biết lưới đứt hay quá tải?", "Transfer: two lamp groups under two different poles; one is dark. What tells a broken link from an overload?"),
        options: [
            { id: "sd", label: "Nhãn S / D của mạng: S = 0 là đứt, S < D là quá tải / The network's S / D: S = 0 broken, S < D overload" },
            { id: "count", label: "Số cột / Pole count" },
            { id: "dist", label: "Khoảng cách tới trạm / Distance to the station" },
        ],
        answer: "sd",
    },
    deep: {
        label: L("Liên thông và điểm khớp", "Connectivity & articulation points"),
        goal: L("Thiết kế lưới chịu mất một cột. Đạt ≥ 15 lõi/phút ở MỌI lượt chạy lại từ đầu sau khi xóa đúng một cột bất kỳ. Mục tiêu phụ: ít cột nhất (đồ thị 2-liên thông đỉnh giữa trạm và máy).", "Design a single-fault-tolerant grid: ≥ 15 cores/min in EVERY cold run with any one of your poles deleted. Secondary goal: fewest poles (a 2-vertex-connected graph between station and machine)."),
        kind: "play",
        evaluate: ({ layout }) => {
            const r = runContract(L9, layout, "deep");
            if (!r.g)
                return { ok: false, lines: [L(`Bố cục không hợp lệ: ${r.err}`, `Invalid layout: ${r.err}`)] };
            const worst = r.scen?.length ? Math.min(...r.scen.map((s) => s.min)) : 0;
            const n = countLayout(layout, KIND.POLE);
            return {
                ok: r.g.minPerMin >= 14.9 && worst >= 14.9,
                lines: [L(`Đủ cột: ${fmtVi(r.g.minPerMin)}/phút · mất một cột (thấp nhất): ${fmtVi(worst)}/phút · ${n} cột`, `All poles: ${fmt(r.g.minPerMin)}/min · minus one pole (worst): ${fmt(worst)}/min · ${n} poles`)],
            };
        },
    },
    refs: [
        { id: "straight", name: L("Dây thẳng qua nước", "Straight across the water"), layout: [pole(4, 6), pole(9, 6), pole(15, 6), pole(17, 6)], expect: { rate: 15, poles: 4, cost: 12 } },
        { id: "north", name: L("Tuyến vòng vai Bắc", "Round the northern shoulder"), layout: [pole(3, 5), pole(6, 2), pole(12, 2), pole(16, 4), pole(17, 5)], expect: { rate: 15, poles: 5, cost: 15 } },
        { id: "redundant", name: L("Hai nhánh dự phòng", "Two redundant branches"), layout: [pole(4, 6), pole(9, 6), pole(15, 6), pole(17, 6), pole(3, 7), pole(6, 10), pole(12, 10), pole(16, 8), pole(18, 7)], expect: { rate: 15, poles: 9, cost: 27, robust: 15 } },
    ],
    ...NO_TEXT,
};
function nearestPoleId(layout) {
    let best = "";
    let bd = Infinity;
    for (const c of layout)
        if (c.k === "place" && c.kind === KIND.POLE) {
            const d = Math.abs(c.x - L9_GEN[0]) + Math.abs(c.y - L9_GEN[1]);
            if (d < bd) {
                bd = d;
                best = `${c.x},${c.y}`;
            }
        }
    return best;
}
// ═════════════════════════ MÀN 10 · Chia Một Luồng Gió ═════════════════════════
const L10_GEN = [3, 8];
const L10_TOP = [pole(4, 8), pole(7, 5), pole(12, 5)];
const L10 = {
    id: "brownout",
    n: 10,
    island: "bacda",
    ruleset: 2,
    gridPower: true,
    name: L("Chia Một Luồng Gió", "Sharing One Wind"),
    goal: L("Cấp đủ điện cho hai lò ép (60 W mỗi máy) để bến nhận 30 lõi/phút. Trạm Gió có sẵn chỉ cấp 80 W.", "Two presses (60 W each) need enough power for 30 cores/min at the dock. The existing Wind Station gives only 80 W."),
    band: L("Lớp 8 – THPT", "Grade 8 – upper secondary"),
    W: 28,
    H: 17,
    terrain: [
        { x0: 8, y0: 7, x1: 10, y1: 9, land: false },
        { x0: 19, y0: 6, x1: 21, y1: 10, land: false },
    ],
    pre: [
        { kind: KIND.GEN, x: L10_GEN[0], y: L10_GEN[1], dir: 0, p0: GEN_WIND, locked: true },
        { kind: KIND.SOURCE, x: 3, y: 4, dir: 0, p0: ITEM.SAND, p1: per(30), locked: true },
        ...lockLine(route([[4, 4], [12, 4]])),
        { kind: KIND.MACHINE, x: 13, y: 4, dir: 0, p0: RECIPE.PRESS, locked: true },
        ...lockLine(route([[14, 4], [25, 4], [25, 7]], 1)),
        { kind: KIND.SOURCE, x: 3, y: 12, dir: 0, p0: ITEM.SAND, p1: per(30), locked: true },
        ...lockLine(route([[4, 12], [12, 12]])),
        { kind: KIND.MACHINE, x: 13, y: 12, dir: 0, p0: RECIPE.PRESS, locked: true },
        ...lockLine(route([[14, 12], [25, 12], [25, 9]], 3)),
        { kind: KIND.SINK, x: 25, y: 8, dir: 0, p0: ITEM.CORE, p1: 0, locked: true },
    ],
    tools: ["pole", "wind", "wheel"],
    splitModes: [],
    warm: 120 * SEC,
    win: 60 * SEC,
    gradeOpts: { warm: 120 * SEC, windows: 2, win: 60 * SEC, targets: [{ label: 0, item: ITEM.CORE }] },
    axes: ["rate", "newW"],
    predict: {
        q: L("Mỗi lò ép cần 60 W để chạy hết tốc độ (15 lõi/phút). Thiếu điện, mọi máy trong lưới chậm theo cùng tỉ lệ. Hai lò cùng nối MỘT trạm 80 W, đủ cát, bến thoáng. Mỗi phút làm được bao nhiêu lõi?", "Both presses on ONE 80 W station, plenty of sand, clear dock. Total cores per minute?"),
        options: opt("15", "20", "30"),
        answer: "20",
    },
    bench: {
        note: L("Bàn thử: lưới 80 W cấp cả hai lò", "Bench: one 80 W network feeding both presses"),
        run: () => benchGrade(L10, [...L10_TOP, pole(13, 7), pole(13, 11)], L10.gradeOpts).minPerMin,
        option: (v) => nearestOpt(L10.predict.options, v),
        unit: L("lõi/phút", "cores/min"),
    },
    judge: ({ g }) => {
        const nw = axisValue(L10, "newW", { g, layout: [] }) ?? 0;
        return {
            pass: g.minPerMin >= 24.9,
            opt: g.minPerMin >= 29.9 && nw <= 40,
            lines: [
                L(`Bến ${fmtVi(g.minPerMin)} lõi/phút (cần ≥ 25)`, `Dock ${fmt(g.minPerMin)} cores/min (need ≥ 25)`),
                L(`Nguồn mới ${nw} W · tỉ lệ cấp thấp nhất ${Math.round((100 * g.minRate) / 1200)}% · ${Math.round(g.jPerItem ?? 0)} J/lõi`, `New generation ${nw} W · lowest supply ratio ${Math.round((100 * g.minRate) / 1200)}% · ${Math.round(g.jPerItem ?? 0)} J/core`),
            ],
        };
    },
    stars: {
        pass: L("Bến ≥ 25 lõi/phút", "Dock ≥ 25 cores/min"),
        opt: L("Đủ 30/phút với nguồn MỚI ≤ 40 W", "Full 30/min with ≤ 40 W of NEW generation"),
        insight: L("Biến thể trạm còn 40 W: dự đoán, đo rồi giải thích", "Variant: the station drops to 40 W — predict, measure, explain"),
    },
    why: ({ g }) => {
        const s = g.minRate / 1200;
        const batch = s > 0 ? 4 / s : 0;
        return L(`Mọi máy trên cùng lưới chạy theo tỉ lệ s = min(1, S/D). Máy chậm nhất nhận ${Math.round(s * 100)}% công suất cần → mẻ 4,0 s → ${batch ? fmtVi(batch) : "∞"} s. Đo ${fmtVi(g.minPerMin)} lõi/phút, cấp trung bình ${Math.round(g.avgW)} W.`, `Within one network every machine slows by s = min(1, S/D). Your slowest machine gets ${Math.round(s * 100)}% → batch 4.0 s → ${batch ? fmt(batch) : "∞"} s. Measured ${fmt(g.minPerMin)} cores/min, average supply ${Math.round(g.avgW)} W.`);
    },
    formula: "s = min(1, S/D) = 80/120 → 2 × 15 × ⅔ = 20",
    hint: L("Hai máy cần 120 W, trạm cấp 80 W → mỗi máy chạy ở 2/3 tốc độ. Nối Guồng Máng 40 W VÀO CÙNG lưới (cột liền nhau) để đủ 120 W.", "Two 120 W machines on an 80 W station → each runs at 2/3. Add a 40 W Water Wheel to the SAME network (linked poles) for 120 W total."),
    variant2: {
        label: L("Trạm còn 40 W", "Station at 40 W"),
        desc: L("Gió yếu, Trạm Gió có sẵn chỉ còn 40 W.", "Weak wind: the existing Wind Station drops to 40 W."),
        mods: { params: [{ k: "param", x: L10_GEN[0], y: L10_GEN[1], p0: GEN_WHEEL }] },
        q: L("Trạm có sẵn còn 40 W. Giữ bố cục CỦA BẠN, bến nhận bao nhiêu lõi/phút?", "The existing station drops to 40 W, YOUR layout unchanged. Cores/min at the dock?"),
        options: opt("10", "15", "20", "25"),
        answerOf: ({ g }) => nearestWithin(opt("10", "15", "20", "25"), g.minPerMin, 2.4),
        formula: { vi: "s = min(1, S/D) = (40 + nguồn mới) / 120", en: "s = min(1, S/D) = (40 + new source) / 120" },
        why: {
            q: L("Khi lưới thiếu điện, máy nào chậm lại?", "In an underpowered network, which machines slow down?"),
            options: [
                { id: "a", label: "Mọi máy cùng tỷ lệ s = S / D / Every machine by the same ratio s = S / D" },
                { id: "b", label: "Máy xa trạm nhất / The one farthest from the station" },
                { id: "c", label: "Máy đặt sau cùng / The last one built" },
            ],
            answer: "a",
        },
    },
    transfer: {
        q: L("Bài áp dụng. Xưởng A dư 20 W, xưởng B thiếu 20 W. Cần kiểm tra gì trước khi mua nguồn mới?", "Transfer: plant A has 20 W spare, plant B lacks 20 W. What must you confirm before buying a new source?"),
        options: [
            { id: "join", label: "Nối được hai mạng (cột trong tầm, chênh cao ≤ 1) và tổng S ≥ tổng D / The grids can be joined (poles in reach, height step ≤ 1) and total S ≥ total D" },
            { id: "colour", label: "Màu dây / Wire colour" },
            { id: "count", label: "Số máy mỗi xưởng / Machines per plant" },
        ],
        answer: "join",
    },
    deep: {
        label: L("Điều khiển theo lịch nguồn", "Control under a supply schedule"),
        goal: L("Gió đổi theo lịch 80 → LẶNG (0 W) → 80 W, mỗi pha 60 s (sau 120 s khởi động). Chỉ thêm Guồng 40 W (tối đa 2). Dùng ít nguồn mới nhất mà vẫn đạt ≥ 19 lõi/phút trong phút lặng gió VÀ ≥ 29/phút trong phút đo sau 30 s ổn định khi có gió lại. Tính cho pha XẤU NHẤT: lúc lặng, S chỉ còn công suất Guồng → cần S/D ≥ 19/30.", "Wind follows 80 → CALM (0 W) → 80 W, 60 s per phase (after a 120 s warm-up). You may add only 40 W wheels (at most 2). Reach ≥ 19 cores/min during the calm minute AND ≥ 29/min in the minute after a 30 s settle once the wind returns, with as little new generation as possible. Design for the schedule's WORST case: in the calm only the wheels remain → you need S/D ≥ 19/30."),
        kind: "play",
        mods: {
            script: [
                { tick: 120 * SEC, cmd: { k: "param", x: L10_GEN[0], y: L10_GEN[1], p0: 0 } },
                { tick: 180 * SEC, cmd: { k: "param", x: L10_GEN[0], y: L10_GEN[1], p0: GEN_WIND } },
            ],
            tools: ["pole", "wheel"],
            ban: ["wind"],
            limits: { gen: 2 },
        },
        evaluate: ({ layout }) => {
            const bad = validateLayout(L10, layout, L10.deep.mods);
            if (bad)
                return { ok: false, lines: [L(`Bố cục không hợp lệ: ${bad}`, `Invalid layout: ${bad}`)] };
            if (countLayout(layout, KIND.GEN, GEN_WIND))
                return { ok: false, lines: [L("Bài Sâu chỉ cho thêm Guồng 40 W", "The deep variant allows only 40 W wheels")] };
            const sim = buildSim(L10, L10.deep.mods, { trace: true });
            for (const c of layout)
                if (!sim.setup(c).ok)
                    return { ok: false, lines: [L("Không đặt được bố cục", "Layout cannot be placed")] };
            const sink = sim.entAt(25, 8);
            sim.run(120 * SEC);
            const a = sim.crafts[sink];
            sim.run(60 * SEC);
            const low = sim.crafts[sink] - a;
            sim.run(30 * SEC);
            const b = sim.crafts[sink];
            sim.run(60 * SEC);
            const rec = sim.crafts[sink] - b;
            return {
                ok: low >= 19 && rec >= 29,
                lines: [
                    L(`Phút lặng gió: ${low} lõi (cần ≥ 19) · phút đo sau khi gió về: ${rec} lõi (cần ≥ 29)`, `Calm minute: ${low} cores (need ≥ 19) · recovered minute: ${rec} cores (need ≥ 29)`),
                    L(`Nguồn mới ${countLayout(layout, KIND.GEN) * GEN_WHEEL} W · lúc lặng S/D = ${countLayout(layout, KIND.GEN) * GEN_WHEEL}/120`, `New generation ${countLayout(layout, KIND.GEN) * GEN_WHEEL} W · in the calm S/D = ${countLayout(layout, KIND.GEN) * GEN_WHEEL}/120`),
                ],
            };
        },
    },
    refs: [
        { id: "oneNet", name: L("Một mạng, thêm Guồng 40 W", "One grid plus a 40 W wheel"), layout: [...L10_TOP, pole(13, 7), pole(13, 11), place(14, 7, KIND.GEN, 0, GEN_WHEEL)], expect: { rate: 30, newW: 40, cost: 27 } },
        { id: "twoNetsWheel", name: L("Hai mạng 80 W + 40 W", "Two grids, 80 W + 40 W"), layout: [...L10_TOP, pole(13, 13), place(13, 14, KIND.GEN, 0, GEN_WHEEL)], expect: { rate: 25, newW: 40, cost: 24 } },
        { id: "twoNetsWind", name: L("Hai mạng 80 W + 80 W", "Two grids, 80 W + 80 W"), layout: [...L10_TOP, pole(13, 13), place(13, 14, KIND.GEN, 0, GEN_WIND)], expect: { rate: 30, newW: 80, cost: 32 } },
    ],
    ...NO_TEXT,
};
// ═════════════════════════ MÀN 11 · Màng Hai Dòng ═════════════════════════
const seal = (x, y, d) => place(x, y, KIND.MACHINE, d, RECIPE.SEAL);
const L11_TWO = [...route([[3, 4], [20, 4], [20, 6]], 1), ...route([[3, 10], [20, 10], [20, 8]], 3), seal(20, 7, 0), ...route([[21, 7], [28, 7]]), pole(15, 8), pole(19, 8)];
const L11 = {
    id: "membrane",
    n: 11,
    island: "bacda",
    ruleset: 2,
    gridPower: true,
    name: L("Màng Hai Dòng", "Two-Stream Membrane"),
    goal: L("Máy dán dùng 2 lõi + 1 vỏ mỗi mẻ. Nguồn cấp 30 lõi và 12 vỏ mỗi phút. Giao ≥ 12 màng/phút cho bến.", "A sealer needs 2 cores + 1 shell per batch. Sources: 30 cores and 12 shells per minute. Deliver ≥ 12 membranes/min."),
    band: L("Lớp 8 – THPT · bài Sâu đại học", "Grade 8 – upper secondary · university deep task"),
    W: 32,
    H: 16,
    terrain: [
        { x0: 8, y0: 6, x1: 10, y1: 8, land: false },
        { x0: 23, y0: 12, x1: 25, y1: 14, land: false },
    ],
    pre: [
        { kind: KIND.SOURCE, x: 2, y: 4, dir: 0, p0: ITEM.CORE, p1: per(30), locked: true },
        { kind: KIND.SOURCE, x: 2, y: 10, dir: 0, p0: ITEM.SHELL, p1: per(12), locked: true },
        { kind: KIND.GEN, x: 14, y: 7, dir: 0, p0: GEN_WIND, locked: true },
        { kind: KIND.SINK, x: 29, y: 7, dir: 0, p0: ITEM.MEMBRANE, p1: 0, locked: true },
        { kind: KIND.SINK, x: 29, y: 11, dir: 0, p0: ITEM.CORE, p1: 1, locked: true },
    ],
    tools: ["belt", "split", "filterInserter", "tunnel", "bridge", "pole", "seal"],
    limits: { seal: 2, filterInserter: 4 },
    splitModes: [SPLIT_MODE.RR, SPLIT_MODE.PRIORITY],
    filterItems: [ITEM.SHELL, ITEM.CORE],
    warm: 120 * SEC,
    win: 60 * SEC,
    gradeOpts: { warm: 120 * SEC, windows: 2, win: 60 * SEC, targets: [{ label: 0, item: ITEM.MEMBRANE }] },
    axes: ["rate", "load"],
    predict: {
        q: L("Máy dán đủ điện: 2 lõi + 1 vỏ → 1 màng trong 3 s. Nguồn cấp 30 lõi, 12 vỏ mỗi phút. Bến nhận bao nhiêu màng/phút?", "One fully powered sealer: 2 cores + 1 shell → 1 membrane in 3 s. Sources: 30 cores, 12 shells per minute. Membranes/min at the dock?"),
        options: opt("12", "15", "20"),
        answer: "12",
    },
    bench: {
        note: L("Bàn thử: hai tuyến riêng dẫn vào máy ở (20,7)", "Bench: two separate lines into one sealer at (20,7)"),
        run: () => benchGrade(L11, L11_TWO, L11.gradeOpts).minPerMin,
        option: (v) => nearestOpt(L11.predict.options, v),
        unit: L("màng/phút", "membranes/min"),
    },
    judge: ({ g, layout }) => {
        const load = axisValue(L11, "load", { g, layout }) ?? 0;
        const rec = g.sinks.find((s) => s.label === 0);
        return {
            pass: g.minPerMin >= 11.9,
            opt: g.minPerMin >= 11.9 && load <= 60,
            lines: [
                L(`Bến màng: ${fmtVi(rec?.minPerMin ?? 0)}/phút (cần ≥ 12)`, `Membrane dock: ${fmt(rec?.minPerMin ?? 0)}/min (need ≥ 12)`),
                L(`Phụ tải ${load} W · ${Math.round(g.jPerItem ?? 0)} J/màng · máy rảnh ${Math.round(axisValue(L11, "idle", { g, layout }) ?? 0)}%`, `Installed load ${load} W · ${Math.round(g.jPerItem ?? 0)} J/membrane · machine idle ${Math.round(axisValue(L11, "idle", { g, layout }) ?? 0)}%`),
            ],
        };
    },
    stars: {
        pass: L("≥ 12 màng/phút mỗi phút đo", "≥ 12 membranes/min in every window"),
        opt: L("Đủ 12 với phụ tải ≤ 60 W (một máy)", "Full 12 with installed load ≤ 60 W (one machine)"),
        insight: L("Biến thể 22 lõi + 18 vỏ: dự đoán, đo rồi xác định kho nào đầy", "Variant 22 cores + 18 shells: predict, measure, name the input that fills up"),
    },
    why: ({ g, mode }) => {
        const m = g.idle[0];
        const st = m ? Math.round((100 * m.starved) / g.ticks) : 0;
        if (mode === "variant")
            return L(`Ba giới hạn ở biến thể: lõi 22 ÷ 2 = 11, vỏ 18 ÷ 1 = 18, máy 20 mẻ/phút → min = 11. Lần này máy chờ LÕI. Đo được ${fmtVi(g.minPerMin)} màng/phút, máy chờ nguyên liệu ${st}% thời gian. Chia luân phiên có thể làm lệch tỉ lệ 2 : 1 ở từng máy, khiến sản lượng thấp hơn.`, `Three limits in the variant: cores 22 ÷ 2 = 11, shells 18 ÷ 1 = 18, machine 20 batches/min → min = 11, now waiting for CORES. Measured ${fmt(g.minPerMin)} membranes/min; the sealer waited ${st}% of the time. Two machines taking turns can mismatch 2 : 1 pairs and fall lower.`);
        return L(`Ba giới hạn: lõi 30 ÷ 2 = 15, vỏ 12 ÷ 1 = 12, máy 60 ÷ 3 s = 20 mẻ/phút → min = 12. Đo được ${fmtVi(g.minPerMin)} màng/phút. Máy thiếu nguyên liệu ${st}% thời gian vì chờ VỎ. 6 lõi/phút dư dồn trên tuyến (hoặc về bến thu hồi).`, `Three limits: cores 30 ÷ 2 = 15, shells 12 ÷ 1 = 12, machine 60 ÷ 3 s = 20 batches/min → min = 12. Measured ${fmt(g.minPerMin)} membranes/min; the sealer waited for input ${st}% of the time — for SHELLS. The 6 spare cores/min back up (or go to the recovery dock).`);
    },
    formula: "min(30 ÷ 2, 12 ÷ 1, 20) = 12",
    hint: L("Máy dán nhận hàng từ phía sau và hai bên. Dẫn lõi vào một bên, vỏ vào bên kia. Đặt cột cách máy tối đa 2 ô rồi nối về cột gần trạm.", "The sealer accepts from the back and both sides: bring cores in one side, shells the other. It needs a pole within 2 tiles, linked to a pole by the station."),
    variant2: {
        label: L("22 lõi + 18 vỏ", "22 cores + 18 shells"),
        desc: L("Nguồn cấp 22 lõi và 18 vỏ mỗi phút.", "Sources change: 22 cores and 18 shells per minute."),
        mods: {
            params: [
                { k: "param", x: 2, y: 4, p1: per(22) },
                { k: "param", x: 2, y: 10, p1: per(18) },
            ],
        },
        q: L("Nguồn 22 lõi + 18 vỏ mỗi phút. Giữ bố cục CỦA BẠN, bến nhận bao nhiêu màng/phút?", "22 cores + 18 shells per minute, YOUR layout unchanged. Membranes/min at the dock?"),
        options: opt("10", "11", "12", "18"),
        answerOf: ({ g }) => nearestWithin(opt("10", "11", "12", "18"), g.minPerMin, 0.6),
        formula: "min(22 ÷ 2, 18 ÷ 1, 20) = 11",
        why: {
            q: L("Ở biến thể này, đầu vào nào là nút thắt? Kho nào dễ đầy?", "In this variant which input limits, and which buffer fills?"),
            options: [
                { id: "a", label: "Lõi giới hạn (22 ÷ 2 = 11); kho VỎ đầy / Cores limit (22 ÷ 2 = 11); the SHELL buffer fills" },
                { id: "b", label: "Vỏ giới hạn; kho lõi đầy / Shells limit; the core buffer fills" },
                { id: "c", label: "Máy giới hạn / The machine limits" },
            ],
            answer: "a",
        },
    },
    transfer: {
        q: L("Bài áp dụng. Trạm dùng 3 lõi + 2 vỏ mỗi mẻ, nguồn cấp 30 lõi, 12 vỏ/phút. Đầu vào nào là nút thắt?", "Transfer: a station uses 3 cores + 2 shells per batch; sources 30 cores, 12 shells/min. Which input limits?"),
        options: [
            { id: "core", label: "Lõi: 30 ÷ 3 = 10 mẻ / Cores: 30 ÷ 3 = 10" },
            { id: "shell", label: "Vỏ: 12 ÷ 2 = 6 mẻ / Shells: 12 ÷ 2 = 6" },
            { id: "both", label: "Cả hai như nhau / Both equally" },
        ],
        answer: "shell",
    },
    deep: {
        label: L("Quy hoạch tuyến tính với số máy nguyên", "Linear programming & whole machines"),
        // đề KHÔNG in sẵn s = 800 / trần 26⅔ (chơi thử D · bug 3) — lời giải ở `solution`, hiện sau khi kiểm chứng
        goal: L("Nguồn 54 lõi + 24 vỏ/phút, giữ trạm 80 W. Dùng tối đa 2 máy dán (mỗi máy 60 W, 20 mẻ/phút khi đủ điện). Giao ≥ 24 màng/phút. Với x màng/phút, các ràng buộc là lõi 2x ≤ 54, vỏ x ≤ 24, máy x ≤ 20·n·s/Q (n máy, s = tỉ lệ cấp điện trên thang Q = 1200, thiếu điện thì s = Q·S/D). Tính tốc độ và sản lượng tối đa của hai máy trên trạm 80 W. Vì sao tăng lên 120 W vẫn không tăng sản lượng?", "Sources 54 cores + 24 shells/min, keep the 80 W station, at most 2 sealers (60 W each, 20 batches/min when fully powered). Deliver ≥ 24 membranes/min. Write the constraints for x membranes/min: cores 2x ≤ 54, shells x ≤ 24, machines x ≤ 20·n·s/Q (n machines, s = supply ratio on the Q = 1200 scale; an under-powered grid gives s = Q·S/D). Work out: how fast do two machines run on the 80 W station, what is the ceiling — and why would 120 W not raise the output here?"),
        solution: L("Hai máy cần D = 120 W, trạm S = 80 W → s = Q·S/D = 1200·80/120 = 800 (⅔ tốc độ) → trần máy 20·2·⅔ = 26⅔, lõi cho 54 ÷ 2 = 27, vỏ cho 24 → x = min(27, 24, 26⅔) = 24. Tăng lên 120 W, trần máy lên 40 nhưng vỏ vẫn chỉ 24. Vỏ đã thành nút thắt. Một máy đủ điện chỉ làm được 20 < 24.", "Solution: two machines need D = 120 W, the station gives S = 80 W → s = Q·S/D = 1200·80/120 = 800 (⅔ speed) → machine ceiling 20·2·⅔ = 26⅔; cores allow 54 ÷ 2 = 27, shells 24 → x = min(27, 24, 26⅔) = 24. At 120 W the machine ceiling becomes 40 but shells still cap at 24 — the bottleneck is shells, not power. One (fully powered) machine gives only 20 < 24."),
        kind: "play",
        mods: {
            params: [
                { k: "param", x: 2, y: 4, p1: per(54) },
                { k: "param", x: 2, y: 10, p1: per(24) },
            ],
        },
        evaluate: ({ layout }) => {
            const r = runContract(L11, layout, "deep");
            if (!r.g)
                return { ok: false, lines: [L(`Bố cục không hợp lệ: ${r.err}`, `Invalid layout: ${r.err}`)] };
            const g = r.g;
            // lời giải thích theo CHÍNH lượt chạy (chơi thử D · bug 3: "Bến 0" trơ trọi trong khi nhãn bến lúc mới chạy ghi ~7/phút):
            // cùng bản đồ + bố cục, đếm màng tới bến trong 2 phút khởi động, rồi lý do rảnh của từng máy trong 2 phút đo
            const sim = buildSim(L11, L11.deep.mods);
            for (const c of layout)
                sim.setup(c);
            sim.run(L11.gradeOpts.warm);
            const dock = sim.entAt(29, 7);
            const warmN = dock >= 0 ? sim.crafts[dock] : 0;
            const per = g.sinks.find((s) => s.label === 0)?.perWindow ?? [];
            const sPct = Math.round((100 * g.minRate) / 1200);
            const lines = [L(`Bến ${fmtVi(g.minPerMin)} màng/phút (cần ≥ 24) · từng phút đo: ${per.map(fmtVi).join(" · ")} · tỉ lệ cấp điện ${sPct}%`, `Dock ${fmt(g.minPerMin)} membranes/min (need ≥ 24) · each measured minute: ${per.map(fmt).join(" · ")} · supply ratio ${sPct}%`)];
            if (warmN > 0 && g.minPerMin < 1)
                lines.push(L(`Trong 2 phút khởi động bến đã nhận ${warmN} màng rồi dừng hẳn. Từ phút thứ 2, không còn màng tới vì tuyến tắc dần. Số trên nhãn bến lúc mới chạy chưa ổn định.`, `During the 2-minute warm-up the dock got ${warmN} membranes, then stopped — after minute 2 nothing arrives: the layout jams over time. The dock label right after starting is not the steady rate.`));
            const pc = (v) => Math.round((100 * v) / Math.max(1, g.ticks));
            for (const m of g.idle) {
                const at = `(${sim.ex[m.e]},${sim.ey[m.e]})`;
                const [w, st, of, np] = [pc(m.working), pc(m.starved), pc(m.outFull), pc(m.noPower)];
                const cause = of >= 25
                    ? L(" → đầu ra bị chặn: màng không đi tiếp. Kiểm tra xem lõi / vỏ có chặn đầu băng vào bến màng không. Bến chỉ nhận màng.", " → output blocked: membranes can't move on — check whether a core / shell is stuck at the head of the membrane dock's belt (it only takes membranes).")
                    : st >= 25
                        ? L(" → thiếu nguyên liệu: cấp đủ lõi và vỏ cho cả hai máy.", " → starved: split cores and shells so both machines get enough.")
                        : np >= 25
                            ? L(" → thiếu điện: đặt cột cách máy tối đa 2 ô rồi nối về trạm.", " → no power: needs a pole within 2 tiles, linked to the station.")
                            : L("", "");
                lines.push(L(`Máy dán ${at}: chạy ${w}% · chờ nguyên liệu ${st}% · đầu ra đầy ${of}% · mất điện ${np}%${cause.vi}`, `Sealer ${at}: working ${w}% · starved ${st}% · output full ${of}% · no power ${np}%${cause.en}`));
            }
            if (g.idle.length === 1 && g.minPerMin < 23.9)
                lines.push(L("Một máy đủ điện làm tối đa 20 mẻ/phút < 24 nên cần máy thứ hai.", "One fully powered machine makes at most 20 batches/min < 24 — you need a second one."));
            return { ok: g.minPerMin >= 23.9, lines };
        },
    },
    refs: [
        { id: "twoLines", name: L("Hai tuyến riêng, một máy", "Two separate lines, one machine"), layout: L11_TWO, expect: { rate: 12, load: 60, cost: 66 } },
        {
            id: "mixed",
            name: L("Tuyến trộn + hai tay lọc, lõi dư về bến thu hồi", "Mixed line + two filter inserters, spare cores to recovery"),
            layout: [...route([[3, 4], [5, 4], [5, 9]], 1), ...route([[3, 10], [27, 10], [27, 11], [28, 11]], 0), seal(20, 8, 3), ins(20, 9, 3, INS.FILTER, ITEM.SHELL), ins(21, 9, 3, INS.FILTER, ITEM.CORE), belt(21, 8, 2), ...route([[20, 7], [20, 6], [28, 6]], 1), belt(28, 7, 0), pole(15, 8), pole(19, 7)],
            expect: { rate: 12, load: 60, cost: 77 },
        },
        {
            id: "twoMachines",
            name: L("Hai máy, chia cả hai nguyên liệu, hầm cắt chéo", "Two machines, both inputs split, tunnel crossing"),
            layout: [
                ...route([[3, 4], [11, 4]]),
                place(12, 4, KIND.SPLIT, 0),
                ...route([[13, 4], [18, 4]]),
                seal(19, 4, 0),
                ...route([[20, 4], [28, 4], [28, 6]], 1),
                belt(28, 7, 0),
                pair(KIND.TUNNEL, 12, 5, 1, 2),
                belt(12, 8, 1),
                ...route([[12, 9], [18, 9]]),
                belt(19, 9, 1),
                seal(19, 10, 0),
                ...route([[20, 10], [28, 10], [28, 8]], 3),
                ...route([[3, 10], [10, 10]]),
                place(11, 10, KIND.SPLIT, 0),
                ...route([[12, 10], [18, 10]]),
                ...route([[11, 9], [11, 6], [18, 6]], 0),
                ...route([[19, 6], [19, 5]], 3),
                pole(15, 8),
                pole(17, 7),
                pole(18, 3),
                pole(18, 11),
            ],
            expect: { rate: 12, load: 120, cost: 139 },
        },
    ],
    ...NO_TEXT,
};
// ═════════════════════════ MÀN 12 · Ba Lối Ra Biển ═════════════════════════
const L12_CORR = [3, 10, 16];
const l12North = route([[3, 4], [8, 4], [8, 3], [33, 3], [33, 9], [37, 9]], 1);
const l12MidFromS2 = [...route([[3, 15], [10, 15], [10, 10], [15, 10]], 0), pair(KIND.BRIDGE, 16, 10, 0, 5), ...route([[22, 10], [36, 10]])];
const l12MidFromS1 = [...route([[3, 4], [8, 4], [8, 10], [15, 10]], 0), pair(KIND.BRIDGE, 16, 10, 0, 5), ...route([[22, 10], [36, 10]])];
const l12South = [...route([[3, 15], [8, 15], [8, 16], [15, 16]], 0), pair(KIND.TUNNEL, 16, 16, 0, 5), ...route([[22, 16], [33, 16], [33, 11], [37, 11]], 3)];
const L12_MERGED = [...route([[3, 4], [8, 4], [8, 10], [15, 10]], 0), ...route([[3, 15], [9, 15], [9, 11]], 3), pair(KIND.BRIDGE, 16, 10, 0, 5), ...route([[22, 10], [36, 10]])];
const L12 = {
    id: "seaways",
    n: 12,
    island: "bacda",
    ruleset: 2,
    name: L("Ba Lối Ra Biển", "Three Ways to the Sea"),
    goal: L("Hai nguồn 180 kiện/phút ở một bờ, bến ở bờ đối diện. Chỉ có ba hàng ô vượt được dải nước. Bến cần ≥ 358/phút.", "Two 180 crates/min sources on one bank, the dock on the far bank. Only three rows can cross the strait. The dock needs ≥ 358/min."),
    band: L("THCS – đại học", "Lower secondary – university"),
    W: 40,
    H: 20,
    terrain: [
        { x0: 0, y0: 0, x1: 39, y1: 19, h: 1 },
        { x0: 16, y0: 0, x1: 21, y1: 19, water: true, h: 0 },
        { x0: 16, y0: 3, x1: 21, y1: 3, water: false, land: true, h: 1 },
        { x0: 16, y0: 10, x1: 16, y1: 10, water: false, land: true, h: 1 },
        { x0: 21, y0: 10, x1: 21, y1: 10, water: false, land: true, h: 1 },
        { x0: 16, y0: 16, x1: 21, y1: 16, water: false, land: true, h: 1 },
        { x0: 17, y0: 16, x1: 20, y1: 16, land: false },
    ],
    pre: [
        { kind: KIND.SOURCE, x: 2, y: 4, dir: 0, p0: ITEM.CRATE, p1: per(180), locked: true },
        { kind: KIND.SOURCE, x: 2, y: 15, dir: 0, p0: ITEM.CRATE, p1: per(180), locked: true },
        { kind: KIND.SINK, x: 37, y: 10, dir: 0, p0: ITEM.CRATE, p1: 0, locked: true },
    ],
    tools: ["belt", "split", "tunnel", "bridge"],
    splitModes: [SPLIT_MODE.RR],
    warm: 120 * SEC,
    win: 60 * SEC,
    gradeOpts: { warm: 120 * SEC, windows: 2, win: 60 * SEC, targets: [{ label: 0, item: ITEM.CRATE }] },
    axes: ["rate", "foot"],
    predict: {
        q: L("Hai nguồn, mỗi nguồn 180 kiện/phút. Một băng chở tối đa 240/phút. Gộp hai nguồn qua ĐÚNG MỘT lối thông thoáng. Bến nhận bao nhiêu kiện/phút?", "Both sources merge, then cross through EXACTLY ONE corridor, clear exit. Crates/min at the dock?"),
        options: opt("180", "240", "360"),
        answer: "240",
    },
    bench: {
        note: L("Bàn thử: gộp hai nguồn ở (9,10) rồi qua cầu ở hàng 10", "Bench: both sources merge at (9,10), then cross the row-10 bridge"),
        run: () => benchGrade(L12, L12_MERGED, L12.gradeOpts).minPerMin,
        option: (v) => nearestOpt(L12.predict.options, v),
        unit: L("kiện/phút", "crates/min"),
    },
    scenarios: (layout) => L12_CORR.map((row) => ({
        id: `r${row}`,
        label: L(`Đóng hành lang hàng ${row}`, `Corridor row ${row} closed`),
        layout: layout.filter((c) => !(c.k !== "batch" && "y" in c && c.y === row && c.x >= 16 && c.x <= 21)),
    })),
    judge: ({ g, scen }) => {
        const worst = scen?.length ? Math.min(...scen.map((s) => s.min)) : 0;
        return {
            pass: g.minPerMin >= 358,
            opt: g.minPerMin >= 358 && (g.footprint <= 77 || worst >= 328),
            lines: [
                L(`Bến ${fmtVi(g.minPerMin)} kiện/phút (cần ≥ 358) · mặt bằng F = ${g.footprint} · C = ${g.cost}`, `Dock ${fmt(g.minPerMin)} crates/min (need ≥ 358) · footprint F = ${g.footprint} · C = ${g.cost}`),
                L(`Đóng từng hành lang: ${scen?.map((s) => `${s.id.slice(1)}→${Math.round(s.min)}`).join(" · ") ?? "—"}`, `Close one corridor: ${scen?.map((s) => `${s.id.slice(1)}→${Math.round(s.min)}`).join(" · ") ?? "—"}`),
            ],
        };
    },
    stars: {
        pass: L("Bến ≥ 358 kiện/phút cả hai phút đo", "Dock ≥ 358 crates/min in both minutes"),
        opt: L("Mặt bằng F ≤ 77 HOẶC ≥ 328/phút khi đóng BẤT KỲ một hành lang", "Footprint F ≤ 77 OR ≥ 328/min with ANY one corridor closed"),
        insight: L("Biến thể đóng hành lang giữa: dự đoán, đo rồi giải thích lát cắt", "Variant: middle corridor closed — predict, measure, explain the cut"),
    },
    why: ({ g, scen }) => {
        const lanes = scen ? scen.filter((s) => s.min < g.minPerMin - 1).length : 0;
        return L(`Một băng chở tối đa 240/phút. Trần qua lát cắt dải nước = 240 × số hành lang có hàng. Hai nguồn 180 cần ≥ 2 luồng độc lập (360 ≤ 2 × 240). Đo được ${fmtVi(g.minPerMin)}/phút, có ${lanes} hành lang chở hàng${scen?.length ? `, ca đóng xấu nhất còn ${Math.round(Math.min(...scen.map((s) => s.min)))}` : ""}.`, `One belt carries at most 240/min, so a cut across the strait is capped at 240 × corridors in use. Two 180 sources need ≥ 2 independent lanes (360 ≤ 2 × 240). You measured ${fmt(g.minPerMin)}/min; ${lanes} corridor(s) carry load${scen?.length ? `, worst closure leaves ${Math.round(Math.min(...scen.map((s) => s.min)))}` : ""}.`);
    },
    formula: "Q ≤ min(360, 240 × k)",
    hint: L("Gộp hai nguồn vào một băng thì tối đa 240. Dùng lối riêng cho mỗi nguồn: băng thường ở hàng 3, cầu ở hàng 10 (16→21), hầm ở hàng 16 (16→21).", "Merging both sources onto one belt caps at 240. Give each source its own corridor: row 3 is plain ground, row 10 needs a bridge (16→21), row 16 a tunnel (16→21)."),
    variant2: {
        label: L("Đóng hành lang giữa", "Middle corridor closed"),
        desc: L("Sự cố làm đóng hành lang ở hàng 10.", "The row-10 corridor is closed (incident)."),
        mods: {},
        q: L("Hành lang giữa (hàng 10) đóng. Giữ bố cục CỦA BẠN, bến nhận bao nhiêu/phút?", "The middle corridor (row 10) closes, YOUR layout unchanged. Crates/min at the dock?"),
        options: opt("180", "240", "330", "360"),
        answerOf: ({ scen }) => nearestOpt(opt("180", "240", "330", "360"), scen?.find((s) => s.id === "r10")?.min ?? 0),
        why: {
            q: L("Vì sao gộp hai nguồn qua một lối thì tối đa 240?", "Why does merging both sources into one corridor give only 240?"),
            options: [
                { id: "a", label: "Lát cắt qua một băng tối đa 240/phút / A cut through one belt is at most 240/min" },
                { id: "b", label: "Bộ chia làm chậm / Splitters slow things" },
                { id: "c", label: "Bến nhận tối đa 240 / The dock accepts 240 at most" },
            ],
            answer: "a",
        },
    },
    transfer: {
        q: L("Bài áp dụng. Ba hành lang dồn vào một cổng cuối chỉ nhận 300/phút. Nếu tăng mỗi hành lang lên 400/phút thì sao?", "Transfer: three corridors feed one final gate accepting 300/min. What if each corridor rises to 400/min?"),
        options: [
            { id: "gate", label: "Không tăng: lát cắt mới là cổng 300 — đo tiếp cổng / No gain: the gate (300) is the new cut — measure it next" },
            { id: "x3", label: "Tăng gấp ba / Triples" },
            { id: "1200", label: "Lên 1 200 / Reaches 1,200" },
        ],
        answer: "gate",
    },
    deep: {
        label: L("Luồng cực đại / lát cắt cực tiểu khi tắc", "Max-flow / min-cut & incidents"),
        goal: L("Một hành lang: tối đa 240 (lát cắt một cạnh). Hai hành lang: lát cắt tại nguồn 2 × 180 = 360. Dùng ba hành lang để chịu sự cố: đạt min(Q đóng Bắc, Q đóng giữa, Q đóng Nam) ≥ 328. Bộ chia luân phiên + dồn ứ ngược có thể làm luồng thực thấp hơn luồng tĩnh tối ưu.", "One corridor: bound 240 (a one-edge cut). Two corridors: the cut at the sources, 2 × 180 = 360. Three corridors under incidents: reach min(Q north closed, Q middle closed, Q south closed) ≥ 328 — real flow from round-robin splitters + backpressure can fall short of the optimal static flow."),
        kind: "play",
        evaluate: ({ layout }) => {
            const r = runContract(L12, layout, "deep");
            if (!r.g)
                return { ok: false, lines: [L(`Bố cục không hợp lệ: ${r.err}`, `Invalid layout: ${r.err}`)] };
            const q = r.scen ?? [];
            const worst = q.length ? Math.min(...q.map((s) => s.min)) : 0;
            return {
                ok: r.g.minPerMin >= 358 && worst >= 328,
                lines: [L(`Đủ lối: ${fmtVi(r.g.minPerMin)}/phút · đóng ${q.map((s) => `${s.id.slice(1)}→${Math.round(s.min)}`).join(" · ")} · thấp nhất ${Math.round(worst)} (cần ≥ 328)`, `All open: ${fmt(r.g.minPerMin)}/min · closed ${q.map((s) => `${s.id.slice(1)}→${Math.round(s.min)}`).join(" · ")} · worst ${Math.round(worst)} (need ≥ 328)`)],
            };
        },
    },
    refs: [
        { id: "northMid", name: L("Bắc + giữa", "North + middle"), layout: [...l12North, ...l12MidFromS2], expect: { rate: 360, foot: 77, cost: 91, robust: 180 } },
        { id: "midSouth", name: L("Giữa + Nam", "Middle + south"), layout: [...l12MidFromS1, ...l12South], expect: { rate: 360, foot: 73, cost: 105, robust: 180 } },
        {
            id: "three",
            name: L("Cả ba hành lang", "All three corridors"),
            layout: [
                ...route([[3, 4], [4, 4]]),
                place(5, 4, KIND.SPLIT, 0),
                ...route([[5, 3], [33, 3], [33, 9], [37, 9]], 1),
                ...route([[6, 4], [14, 4], [14, 9]], 1),
                ...route([[3, 15], [4, 15]]),
                place(5, 15, KIND.SPLIT, 0),
                ...route([[5, 16], [15, 16]], 0),
                pair(KIND.TUNNEL, 16, 16, 0, 5),
                ...route([[22, 16], [33, 16], [33, 11], [37, 11]], 3),
                ...route([[6, 15], [14, 15], [14, 11]], 3),
                belt(14, 10, 0),
                belt(15, 10, 0),
                pair(KIND.BRIDGE, 16, 10, 0, 5),
                ...route([[22, 10], [36, 10]]),
            ],
            expect: { rate: 360, foot: 125, cost: 163, robust: 330 },
        },
    ],
    ...NO_TEXT,
};
// ───────────── danh mục ─────────────
export const LEVELS2 = [L4, L5, L6, L7, L8, L9, L10, L11, L12];
/** màn 13–24 (giai đoạn 2 · B3, bộ luật 3) — CHỈ nạp qua đây (levels3.ts dùng hàm của tệp này lúc chạy, không lúc nạp) */

export const LEVEL2_BY_ID = Object.fromEntries([...LEVELS2, ...LEVELS3, ...LEVELS4, ...LEVELS5].map((l) => [l.id, l]));
/** mọi màn (giai đoạn 0 + 1 + 2) theo id */
export const ALL_LEVELS = [...LEVELS.filter((l) => l.n > 0), ...LEVELS2, ...LEVELS3, ...LEVELS4, ...LEVELS5, ...LEVELS.filter((l) => l.n === 0)];
export const ALL_BY_ID = Object.fromEntries(ALL_LEVELS.map((l) => [l.id, l]));
/** thứ tự chơi 1–12 */
export const ORDER = ALL_LEVELS.filter((l) => l.n > 0).map((l) => l.id);
export const ISLANDS = [
    { id: "binhluu", name: L("Bến Bình Lưu", "Binh Luu Wharf"), levels: ["first", "split", "rhythm", "slots", "sort", "priority", "night"] },
    { id: "bacda", name: L("Eo Bậc Đá", "Stepstone Strait"), levels: ["shoulder", "wires", "brownout", "membrane", "seaways"] },
    ...ISLANDS3,
    ...ISLANDS4,
    ...ISLANDS5,
];
export const isLevel2 = (s) => !!s && s.ruleset === 2 && "gradeOpts" in s;
// màn 13+ dùng hàm chấm của tệp này lúc chạy (phụ thuộc một chiều levels2 → levels3)
bindLevels3({ runContract, countLayout, nearestWithin, nearestOpt, buildSim });
bindLevels4({ runContract, countLayout, nearestWithin, nearestOpt, buildSim });
bindLevels5({ runContract, countLayout, nearestWithin, nearestOpt, buildSim });

// ─────────── lib/world/factory/canon.ts ───────────
/**
 * Biểu diễn CHÍNH TẮC của trạng thái mô phỏng + băm mạnh (RESEARCH_ARCH_CODEX.md §2 "Hash, desync và phục hồi", §5, §7).
 *
 *  • `canonEncode(v)`: mã hoá nhị phân tất định cho giá trị kiểu JSON (null / bool / số / chuỗi / mảng / đối tượng). Đối tượng xếp
 *    khoá theo thứ tự mã UTF-16; số nguyên an toàn (|n| < 2⁵²) = zigzag LEB128, còn lại float64 LE (NaN chính tắc, −0 → 0); mảng toàn
 *    số nguyên dùng thẻ riêng (không thẻ từng phần tử). Thứ tự + độ dài rõ ràng → hai trạng thái khác nhau cho hai chuỗi byte khác nhau.
 *  • `canonDecode(bytes)`: giải mã có giới hạn (độ sâu, độ dài, tổng phần tử) — không cấp phát theo số đọc từ dữ liệu bậy.
 *  • `fnv64(bytes)`: FNV-1a 64 bit (hai nửa 32 bit, không BigInt) → 16 ký tự hex. Dùng làm digest chẩn đoán trên byte chính tắc
 *    (băm FNV-1a 32 bit của `sim.hash()` giữ nguyên cho fixture vàng bộ luật 1).
 *  • `crc32(bytes)`: phát hiện lỗi nhập / dòng nhật ký bị cắt ngang.
 *  • `simCanon(sim)` = mã hoá ảnh chụp đầy đủ (`sim.snapshot()` — gồm `locked`, `free`, giới hạn, lịch, kịch bản…: mọi thứ ảnh hưởng
 *    tới diễn tiến về sau) → `simDigest(sim)` (64 bit) phân biệt hai trạng thái mà băm 32 bit cũ coi là một (vd. chỉ khác `locked`).
 *  • `encodeState / decodeState`: gói ảnh chụp nhị phân có magic "MNS", phiên bản, CRC — dùng cho máy chủ phòng (đĩa + gửi người
 *    vào giữa chừng) và bản lưu IndexedDB.
 * Thuần TypeScript, không phụ thuộc DOM / Node (TextEncoder có sẵn ở cả hai) — sinh sang realtime/factory.mjs.
 */

const T_NULL = 0;
const T_FALSE = 1;
const T_TRUE = 2;
const T_INT = 3;
const T_F64 = 4;
const T_STR = 5;
const T_ARR = 6;
const T_OBJ = 7;
const T_IARR = 8;
const INT_LIM = 2 ** 52;
/** bộ đệm ghi tăng dần (tái dùng mảng, nhân đôi khi đầy) */
export class ByteWriter {
    buf;
    n = 0;
    f64 = new Float64Array(1);
    f64b = new Uint8Array(this.f64.buffer);
    constructor(cap = 1024) {
        this.buf = new Uint8Array(cap);
    }
    need(k) {
        if (this.n + k <= this.buf.length)
            return;
        let c = this.buf.length * 2;
        while (c < this.n + k)
            c *= 2;
        const b = new Uint8Array(c);
        b.set(this.buf.subarray(0, this.n));
        this.buf = b;
    }
    byte(v) {
        this.need(1);
        this.buf[this.n++] = v & 0xff;
    }
    bytes(b) {
        this.need(b.length);
        this.buf.set(b, this.n);
        this.n += b.length;
    }
    /** số nguyên không âm < 2⁵³ (LEB128) */
    uv(v) {
        this.need(8);
        while (v >= 128) {
            this.buf[this.n++] = (v % 128) | 128;
            v = Math.floor(v / 128);
        }
        this.buf[this.n++] = v;
    }
    /** số nguyên có dấu (zigzag) |v| < 2⁵² */
    sv(v) {
        this.uv(v < 0 ? -2 * v - 1 : 2 * v);
    }
    f(v) {
        this.need(8);
        if (Number.isNaN(v)) {
            // NaN chính tắc (không phụ thuộc payload của máy)
            this.buf.set([0, 0, 0, 0, 0, 0, 0xf8, 0x7f], this.n);
        }
        else {
            this.f64[0] = v;
            // little-endian cố định: đảo nếu máy big-endian
            if (BIG_ENDIAN)
                for (let i = 0; i < 8; i++)
                    this.buf[this.n + i] = this.f64b[7 - i];
            else
                this.buf.set(this.f64b, this.n);
        }
        this.n += 8;
    }
    u32(v) {
        this.need(4);
        this.buf[this.n++] = v & 0xff;
        this.buf[this.n++] = (v >>> 8) & 0xff;
        this.buf[this.n++] = (v >>> 16) & 0xff;
        this.buf[this.n++] = (v >>> 24) & 0xff;
    }
    str(s) {
        const b = utf8(s);
        this.uv(b.length);
        this.bytes(b);
    }
    out() {
        return this.buf.slice(0, this.n);
    }
}
const BIG_ENDIAN = new Uint8Array(new Uint16Array([1]).buffer)[0] === 0;
const isIntNum = (v) => typeof v === "number" && Number.isInteger(v) && Math.abs(v) < INT_LIM;
let enc = null;
let dec = null;
function utf8(s) {
    enc ??= new TextEncoder();
    return enc.encode(s);
}
function unutf8(b) {
    dec ??= new TextDecoder("utf-8", { fatal: true });
    return dec.decode(b);
}
/** khoá đối tượng theo thứ tự chính tắc (mã UTF-16, giống Array.sort mặc định — không phụ thuộc locale) */
const keysOf = (o) => Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort();
function encodeInto(w, v, depth) {
    if (depth > 64)
        throw new Error("canon: quá sâu");
    if (v === null || v === undefined)
        return w.byte(T_NULL);
    if (v === false)
        return w.byte(T_FALSE);
    if (v === true)
        return w.byte(T_TRUE);
    if (typeof v === "number") {
        if (isIntNum(v)) {
            w.byte(T_INT);
            return w.sv(v === 0 ? 0 : v);
        }
        w.byte(T_F64);
        return w.f(v);
    }
    if (typeof v === "string") {
        w.byte(T_STR);
        return w.str(v);
    }
    if (Array.isArray(v) || ArrayBuffer.isView(v)) {
        const a = v;
        let allInt = true;
        for (let i = 0; i < a.length; i++)
            if (!isIntNum(a[i])) {
                allInt = false;
                break;
            }
        if (allInt) {
            w.byte(T_IARR);
            w.uv(a.length);
            for (let i = 0; i < a.length; i++)
                w.sv(a[i] || 0);
            return;
        }
        w.byte(T_ARR);
        w.uv(a.length);
        for (let i = 0; i < a.length; i++)
            encodeInto(w, a[i], depth + 1);
        return;
    }
    if (typeof v === "object") {
        const o = v;
        const ks = keysOf(o);
        w.byte(T_OBJ);
        w.uv(ks.length);
        for (const k of ks) {
            w.str(k);
            encodeInto(w, o[k], depth + 1);
        }
        return;
    }
    throw new Error(`canon: kiểu ${typeof v} không mã hoá được`);
}
/** mã hoá chính tắc một giá trị kiểu JSON */
export function canonEncode(v, w = new ByteWriter()) {
    encodeInto(w, v, 0);
    return w.out();
}
const DEF_LIMITS = { maxItems: 8_000_000, maxDepth: 64, maxStr: 1 << 20 };
class Reader {
    b;
    end;
    lim;
    i = 0;
    items = 0;
    f64 = new Float64Array(1);
    f64b = new Uint8Array(this.f64.buffer);
    constructor(b, end, lim) {
        this.b = b;
        this.end = end;
        this.lim = lim;
    }
    fail(why) {
        throw new Error(`canon: ${why} @${this.i}`);
    }
    byte() {
        if (this.i >= this.end)
            this.fail("hết dữ liệu");
        return this.b[this.i++];
    }
    uv() {
        let v = 0;
        let m = 1;
        for (let k = 0; k < 8; k++) {
            const c = this.byte();
            v += (c & 127) * m;
            if (!(c & 128))
                return v;
            m *= 128;
        }
        return this.fail("varint quá dài");
    }
    sv() {
        const u = this.uv();
        return u % 2 ? -(u + 1) / 2 : u / 2;
    }
    f() {
        if (this.i + 8 > this.end)
            this.fail("hết dữ liệu");
        if (BIG_ENDIAN)
            for (let k = 0; k < 8; k++)
                this.f64b[k] = this.b[this.i + 7 - k];
        else
            for (let k = 0; k < 8; k++)
                this.f64b[k] = this.b[this.i + k];
        this.i += 8;
        return this.f64[0];
    }
    count() {
        const n = this.uv();
        this.items += n;
        if (this.items > this.lim.maxItems || n > this.end - this.i + 1)
            this.fail("quá nhiều phần tử");
        return n;
    }
    str() {
        const n = this.uv();
        if (n > this.lim.maxStr || this.i + n > this.end)
            this.fail("chuỗi quá dài");
        const s = unutf8(this.b.subarray(this.i, this.i + n));
        this.i += n;
        return s;
    }
    val(depth) {
        if (depth > this.lim.maxDepth)
            this.fail("quá sâu");
        const t = this.byte();
        switch (t) {
            case T_NULL:
                return null;
            case T_FALSE:
                return false;
            case T_TRUE:
                return true;
            case T_INT:
                return this.sv();
            case T_F64:
                return this.f();
            case T_STR:
                return this.str();
            case T_IARR: {
                const n = this.count();
                const a = new Array(n);
                for (let k = 0; k < n; k++)
                    a[k] = this.sv();
                return a;
            }
            case T_ARR: {
                const n = this.count();
                const a = new Array(n);
                for (let k = 0; k < n; k++)
                    a[k] = this.val(depth + 1);
                return a;
            }
            case T_OBJ: {
                const n = this.count();
                const o = {};
                let prev = null;
                for (let k = 0; k < n; k++) {
                    const key = this.str();
                    // khoá phải tăng dần nghiêm ngặt (biểu diễn chính tắc duy nhất; chặn __proto__ trùng / lặp)
                    if (prev !== null && !(key > prev))
                        this.fail("khoá không chính tắc");
                    if (key === "__proto__")
                        this.fail("khoá cấm");
                    prev = key;
                    o[key] = this.val(depth + 1);
                }
                return o;
            }
        }
        return this.fail(`thẻ lạ ${t}`);
    }
}
/** giải mã chính tắc (ném lỗi nếu dữ liệu hỏng / vượt giới hạn / thừa byte) */
export function canonDecode(b, lim = {}, start = 0, end = b.length) {
    const r = new Reader(b, end, { ...DEF_LIMITS, ...lim });
    r.i = start;
    const v = r.val(0);
    if (r.i !== end)
        r.fail("thừa byte");
    return v;
}
// ───────────── băm / kiểm tổng ─────────────
/** FNV-1a 64 bit trên byte → 16 ký tự hex (hi‖lo). Phép nhân với số nguyên tố 0x100000001b3 = 2⁴⁰ + 0x1b3 tách hai nửa 32 bit. */
export function fnv64(b, hi = 0xcbf29ce4, lo = 0x84222325) {
    for (let i = 0; i < b.length; i++) {
        lo ^= b[i];
        lo >>>= 0;
        const p = lo * 0x1b3;
        const plo = p >>> 0;
        const carry = Math.floor(p / 4294967296);
        hi = (Math.imul(hi, 0x1b3) + carry + (lo << 8)) >>> 0;
        lo = plo;
    }
    return hex8(hi) + hex8(lo);
}
const hex8 = (v) => (v >>> 0).toString(16).padStart(8, "0");
let CRC_T = null;
/** CRC-32 (IEEE, như zlib) */
export function crc32(b, start = 0, end = b.length) {
    if (!CRC_T) {
        CRC_T = new Int32Array(256);
        for (let n = 0; n < 256; n++) {
            let c = n;
            for (let k = 0; k < 8; k++)
                c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
            CRC_T[n] = c;
        }
    }
    let c = -1;
    for (let i = start; i < end; i++)
        c = CRC_T[(c ^ b[i]) & 0xff] ^ (c >>> 8);
    return (c ^ -1) >>> 0;
}
/** CRC-32 của chuỗi (UTF-8) — dòng nhật ký */
export const crc32s = (s) => crc32(utf8(s));
// ───────────── base64url (không phụ thuộc Buffer / atob) ─────────────
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
let B64R = null;
export function b64url(b) {
    let s = "";
    let i = 0;
    for (; i + 2 < b.length; i += 3) {
        const v = (b[i] << 16) | (b[i + 1] << 8) | b[i + 2];
        s += B64[v >> 18] + B64[(v >> 12) & 63] + B64[(v >> 6) & 63] + B64[v & 63];
    }
    if (i < b.length) {
        const v = (b[i] << 16) | ((b[i + 1] ?? 0) << 8);
        s += B64[v >> 18] + B64[(v >> 12) & 63];
        if (i + 1 < b.length)
            s += B64[(v >> 6) & 63];
    }
    return s;
}
/** giải base64url (cho phép cả '+' '/' và '=' của base64 thường); null nếu có ký tự lạ */
export function unb64url(s) {
    if (!B64R) {
        B64R = new Int16Array(128).fill(-1);
        for (let i = 0; i < 64; i++)
            B64R[B64.charCodeAt(i)] = i;
        B64R["+".charCodeAt(0)] = 62;
        B64R["/".charCodeAt(0)] = 63;
    }
    s = s.replace(/=+$/, "");
    if (s.length % 4 === 1)
        return null;
    const out = new Uint8Array(Math.floor((s.length * 3) / 4));
    let o = 0;
    let acc = 0;
    let bits = 0;
    for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i);
        const v = c < 128 ? B64R[c] : -1;
        if (v < 0)
            return null;
        acc = (acc << 6) | v;
        bits += 6;
        if (bits >= 8) {
            bits -= 8;
            out[o++] = (acc >> bits) & 0xff;
        }
    }
    return out.subarray(0, o);
}
// ───────────── trạng thái mô phỏng ─────────────
/** byte chính tắc của toàn bộ trạng thái (gọi ở ranh giới tick) */
export function simCanon(sim) {
    return canonEncode(sim.snapshot());
}
/** digest chẩn đoán 64 bit của trạng thái (so bản sao ↔ máy chủ, phát hiện lệch) */
export function simDigest(sim) {
    return fnv64(simCanon(sim));
}
/** magic "MNS" + phiên bản định dạng ảnh chụp nhị phân */
export const STATE_MAGIC = [0x4d, 0x4e, 0x53];
export const STATE_VERSION = 1;
/** gói nhị phân: MNS · v · độ dài meta · meta (chính tắc) · ảnh chụp (chính tắc) · CRC32 LE của mọi byte trước */
export function encodeState(sim, meta = {}) {
    return encodeSnapshot(sim.snapshot(), meta);
}
export function encodeSnapshot(snap, meta = {}) {
    const w = new ByteWriter(4096);
    for (const m of STATE_MAGIC)
        w.byte(m);
    w.byte(STATE_VERSION);
    const mb = canonEncode(meta);
    w.uv(mb.length);
    w.bytes(mb);
    canonEncode(snap, w);
    w.u32(crc32(w.buf, 0, w.n));
    return w.out();
}
/** giải gói ảnh chụp: kiểm magic, phiên bản, CRC, cấu trúc tối thiểu — lỗi thì ném */
export function decodeState(b) {
    if (b.length < 9 || b[0] !== STATE_MAGIC[0] || b[1] !== STATE_MAGIC[1] || b[2] !== STATE_MAGIC[2])
        throw new Error("state: sai magic");
    if (b[3] !== STATE_VERSION)
        throw new Error(`state: phiên bản ${b[3]} chưa hỗ trợ`);
    const want = (b[b.length - 4] | (b[b.length - 3] << 8) | (b[b.length - 2] << 16) | (b[b.length - 1] << 24)) >>> 0;
    if (crc32(b, 0, b.length - 4) !== want)
        throw new Error("state: sai CRC");
    const r = new Reader(b, b.length - 4, DEF_LIMITS);
    r.i = 4;
    const ml = r.uv();
    const meta = canonDecode(b, {}, r.i, r.i + ml);
    const s0 = r.i + ml;
    const snap = canonDecode(b, {}, s0, b.length - 4);
    if (!snap || typeof snap !== "object" || (snap.v !== 1 && snap.v !== 2) || !Number.isInteger(snap.W) || !Number.isInteger(snap.H))
        throw new Error("state: ảnh chụp hỏng");
    // lưới theo trang (B2): không mang mảng địa hình W × H, chỉ sổ sửa `paged.terr`
    const pagedOk = !!snap.paged && snap.land?.length === 0 && Array.isArray(snap.paged.terr);
    if (snap.W < 1 || snap.H < 1 || snap.W * snap.H > 4096 * 4096 || !Array.isArray(snap.land) || (!pagedOk && snap.land.length !== snap.W * snap.H))
        throw new Error("state: kích thước hỏng");
    return { meta: meta && typeof meta === "object" ? meta : {}, snap, digest: fnv64(b.subarray(s0, b.length - 4)) };
}
/** dựng mô phỏng từ gói ảnh chụp */
export function simFromState(b, opts = {}) {
    const d = decodeState(b);
    return { sim: FactorySim.fromSnapshot(d.snap, opts), meta: d.meta, digest: d.digest };
}

// ─────────── lib/world/factory/aoi.ts ───────────
/**
 * VÙNG QUAN TÂM (AOI) cho phòng co-op nhà máy — chế độ CHIẾU (projection) cho bản đồ lớn / máy yếu (Giai đoạn 2 — B2;
 * RESEARCH_ARCH_CODEX.md §2 "AOI, vào giữa chừng và reconnect", "Phép tính băng thông").
 *
 * Phòng authoritative vẫn chạy toàn bộ lõi. Client ở chế độ chiếu KHÔNG chạy bản sao: gửi khung nhìn (`fv`, ô), máy chủ đăng ký các
 * chunk 32 × 32 giao khung (lề trễ 1 chunk khi huỷ — máy quay rung không làm đăng ký / huỷ liên tục; tối đa MAX_CHUNKS, mỗi lượt
 * gửi tối đa NEW_PER_SEND chunk mới — giới hạn tải đồng thời) và chỉ gửi chunk ĐÃ ĐĂNG KÝ:
 *  • phần BỐ CỤC của chunk (thực thể: id, loại, hướng | khoá, toạ độ trong chunk, p0, p1, p2) — gửi khi mới đăng ký và khi đổi;
 *  • phần ĐỘNG (món trên băng lượng tử 1/8 ô + bit "đang chạy" + trạng thái / tiến độ máy) — khung khoá 1 Hz, chỉ khi đổi (băng dồn /
 *    máy đứng không tốn gì); giữa hai khung client đẩy món đang chạy theo hướng + tốc độ băng của bố cục.
 * Mỗi phần kèm băm 32 bit của chính byte đã gửi (client kiểm giải mã). Gói của một chunk dựng MỘT lần / lượt rồi dùng chung cho mọi
 * client đăng ký chunk đó. Tin mang `ep` (epoch phòng) + `se` (lượt khung nhìn): client bỏ gói của khung nhìn cũ; nối lại / phòng
 * phục hồi (epoch mới) = đăng ký lại từ đầu → nhận lại phần bố cục làm mốc. Lệnh xây, biên nhận, digest phòng đi qua giao thức cũ.
 */


export const AOI = {
    CHUNK: 32,
    /** nhịp gửi bố cục / đăng ký (tick): 4 = 5 Hz — phản hồi xây nhanh */
    EVERY: 4,
    /**
     * nhịp KHUNG KHOÁ phần động (tick): 20 = 1 Hz. Món mang bit "đang chạy" → client đẩy món theo hướng băng (tốc độ băng từ bố cục, p0)
     * giữa hai khung khoá; tiến độ máy nội suy. Chunk mới đăng ký nhận phần động ngay.
     */
    DYN_EVERY: 20,
    /** lề đăng ký / lề huỷ (chunk) quanh khung nhìn — trễ chống rung */
    PAD_IN: 0,
    PAD_OUT: 1,
    MAX_CHUNKS: 64,
    NEW_PER_SEND: 12,
    /** khung nhìn tối đa (ô / cạnh) — client gửi khung to hơn bị cắt */
    MAX_VIEW: 256,
};
/** FNV-1a 32 bit của byte */
export function aoiHash(b) {
    let h = 0x811c9dc5;
    for (let i = 0; i < b.length; i++) {
        h ^= b[i];
        h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
}
const AOI_STATUS = (k) => k !== KIND.BELT && k !== KIND.POLE && k !== KIND.EMPTY;
/** lõi theo trang: chunk không giao trang đã cấp nào → chắc chắn không công trình (bỏ quét 1 024 ô) */
function chunkEmpty(sim, x0, y0, x1, y1) {
    const pg = sim.pg;
    if (!pg)
        return false;
    for (let y = y0; y < y1; y += pg.side)
        for (let x = x0; x < x1; x += pg.side)
            if (pg.has(pg.pageAt(x, y)))
                return false;
    return !pg.has(pg.pageAt(x1 - 1, y1 - 1));
}
/** byte BỐ CỤC của chunk (cx, cy): thực thể có ô trong chunk, theo ô tăng */
export function chunkLayoutBytes(sim, cx, cy) {
    const C = AOI.CHUNK;
    const w = new ByteWriter(256);
    w.byte(1);
    w.uv(cx);
    w.uv(cy);
    const ids = [];
    const x0 = cx * C;
    const y0 = cy * C;
    const x1 = Math.min(sim.W, x0 + C);
    const y1 = Math.min(sim.H, y0 + C);
    // lõi theo trang: trang chưa cấp = không có công trình (đọc ra −1) — không cấp thêm trang
    if (!chunkEmpty(sim, x0, y0, x1, y1))
        for (let y = y0; y < y1; y++)
            for (let x = x0; x < x1; x++) {
                const e = sim.cell[sim.at(y * sim.W + x)];
                if (e >= 0)
                    ids.push(e);
            }
    w.uv(ids.length);
    for (const e of ids) {
        w.uv(e);
        w.byte(sim.kind[e]);
        w.byte(sim.dir[e] | (sim.locked[e] ? 4 : 0));
        w.byte(sim.ex[e] - x0);
        w.byte(sim.ey[e] - y0);
        w.uv(Math.max(0, sim.p0[e]));
        w.uv(Math.max(0, sim.p1[e]));
        w.uv(Math.max(0, sim.p2[e]));
    }
    return w.out();
}
/** byte ĐỘNG của chunk: món (qx, qy theo 1/8 ô trong chunk, loại | đang chạy << 7) + trạng thái thực thể không phải băng (id, trạng thái, tiến độ / 255) */
export function chunkDynBytes(sim, cx, cy, items) {
    const C = AOI.CHUNK;
    const w = new ByteWriter(128);
    w.byte(2);
    w.uv(cx);
    w.uv(cy);
    const it = items ?? [];
    w.uv(it.length / 3);
    for (let i = 0; i < it.length; i++)
        w.byte(it[i]);
    const x0 = cx * C;
    const y0 = cy * C;
    const x1 = Math.min(sim.W, x0 + C);
    const y1 = Math.min(sim.H, y0 + C);
    const st = [];
    if (!chunkEmpty(sim, x0, y0, x1, y1))
        for (let y = y0; y < y1; y++)
            for (let x = x0; x < x1; x++) {
                const e = sim.cell[sim.at(y * sim.W + x)];
                if (e < 0 || !AOI_STATUS(sim.kind[e]))
                    continue;
                const [s, p] = sim.entState(e);
                st.push(e, s, Math.max(0, Math.min(255, Math.round(p * 255))));
            }
    w.uv(st.length / 3);
    for (let i = 0; i < st.length; i += 3) {
        w.uv(st[i]);
        w.byte(st[i + 1]);
        w.byte(st[i + 2]);
    }
    return w.out();
}
/** đọc varint không dấu */
function aoiRd(b, p) {
    let v = 0;
    let m = 1;
    for (let k = 0; k < 6; k++) {
        const c = b[p.i++];
        v += (c & 127) * m;
        if (!(c & 128))
            return v;
        m *= 128;
    }
    throw new Error("aoi: varint");
}
export function decodeChunkLayout(b) {
    const p = { i: 0 };
    if (b[p.i++] !== 1)
        throw new Error("aoi: không phải bố cục");
    const cx = aoiRd(b, p);
    const cy = aoiRd(b, p);
    const n = aoiRd(b, p);
    const ents = [];
    for (let k = 0; k < n; k++) {
        const id = aoiRd(b, p);
        const kind = b[p.i++];
        const dl = b[p.i++];
        const x = b[p.i++] + cx * AOI.CHUNK;
        const y = b[p.i++] + cy * AOI.CHUNK;
        ents.push(id, kind, dl & 3, x, y, dl >> 2, aoiRd(b, p), aoiRd(b, p), aoiRd(b, p));
    }
    return { cx, cy, ents };
}
export function decodeChunkDyn(b) {
    const p = { i: 0 };
    if (b[p.i++] !== 2)
        throw new Error("aoi: không phải phần động");
    const cx = aoiRd(b, p);
    const cy = aoiRd(b, p);
    const n = aoiRd(b, p);
    const items = [];
    for (let k = 0; k < n; k++) {
        items.push(cx * AOI.CHUNK + b[p.i] / 8, cy * AOI.CHUNK + b[p.i + 1] / 8, b[p.i + 2] & 127, b[p.i + 2] >> 7);
        p.i += 3;
    }
    const m = aoiRd(b, p);
    const status = [];
    for (let k = 0; k < m; k++) {
        const id = aoiRd(b, p);
        status.push(id, b[p.i], b[p.i + 1] / 255);
        p.i += 2;
    }
    return { cx, cy, items, status };
}
/**
 * Bộ đăng ký AOI của MỘT phòng: client (khoá chuỗi) → khung nhìn + chunk đã đăng ký; chunk → số người đăng ký.
 * `collect(sim)` mỗi AOI.EVERY tick: dựng gói các chunk có người đăng ký (một lần / chunk) rồi trả tin riêng từng client.
 */
export class AoiHub {
    W;
    H;
    subs = new Map();
    /** chunk → số client đăng ký */
    refs = new Map();
    /** số đo: byte payload đã gửi theo loại */
    stats = { layoutBytes: 0, dynBytes: 0, chunksBuilt: 0, msgs: 0 };
    itemBuf = new Float32Array(0);
    /** tick khung khoá phần động gần nhất */
    dynAt = -1e9;
    /** hạn mức (mặc định AOI.*; đối chứng "không AOI" bỏ hạn mức) */
    lim;
    constructor(W, H, lim = {}) {
        this.W = W;
        this.H = H;
        this.lim = {
            maxChunks: lim.maxChunks ?? AOI.MAX_CHUNKS,
            maxView: lim.maxView ?? AOI.MAX_VIEW,
            newPerSend: lim.newPerSend ?? AOI.NEW_PER_SEND,
        };
    }
    get ncx() {
        return Math.ceil(this.W / AOI.CHUNK);
    }
    /** đặt khung nhìn (ô; null = ẩn hết). Trả true nếu nhận */
    setView(id, v) {
        let s = this.subs.get(id);
        if (!s)
            this.subs.set(id, (s = { view: null, se: 0, chunks: new Map() }));
        if (v && ![v.x0, v.y0, v.x1, v.y1].every(Number.isFinite))
            return false;
        if (v) {
            const M = this.lim.maxView;
            const x0 = Math.max(0, Math.floor(v.x0));
            const y0 = Math.max(0, Math.floor(v.y0));
            v = {
                x0,
                y0,
                x1: Math.min(this.W, Math.ceil(v.x1), x0 + M),
                y1: Math.min(this.H, Math.ceil(v.y1), y0 + M),
            };
        }
        s.view = v;
        s.se++;
        return true;
    }
    /** client rời: bỏ đăng ký */
    drop(id) {
        const s = this.subs.get(id);
        if (!s)
            return;
        for (const c of s.chunks.keys())
            this.unref(c);
        this.subs.delete(id);
    }
    unref(c) {
        const n = (this.refs.get(c) ?? 0) - 1;
        if (n > 0)
            this.refs.set(c, n);
        else
            this.refs.delete(c);
    }
    /** các chunk giao khung (cx, cy theo hàng, gần tâm trước) mở rộng `pad` chunk */
    chunksOf(v, pad) {
        const C = AOI.CHUNK;
        const ncx = this.ncx;
        const nyc = Math.ceil(this.H / C);
        const cx0 = Math.max(0, Math.floor(v.x0 / C) - pad);
        const cy0 = Math.max(0, Math.floor(v.y0 / C) - pad);
        const cx1 = Math.min(ncx - 1, Math.floor((v.x1 - 1) / C) + pad);
        const cy1 = Math.min(nyc - 1, Math.floor((v.y1 - 1) / C) + pad);
        const mx = (v.x0 + v.x1) / 2 / C;
        const my = (v.y0 + v.y1) / 2 / C;
        const out = [];
        for (let cy = cy0; cy <= cy1; cy++)
            for (let cx = cx0; cx <= cx1; cx++)
                out.push(cy * ncx + cx);
        const d = (c) => Math.abs((c % ncx) + 0.5 - mx) + Math.abs(Math.floor(c / ncx) + 0.5 - my);
        return out.sort((a, b) => d(a) - d(b) || a - b);
    }
    /** một lượt gửi: tin cho từng client có thay đổi */
    collect(sim) {
        const out = new Map();
        const unsub = new Map();
        // 1) cập nhật đăng ký (trễ + hạn mức)
        for (const [id, s] of this.subs) {
            const u = [];
            if (!s.view) {
                for (const c of s.chunks.keys()) {
                    u.push(c);
                    this.unref(c);
                }
                s.chunks.clear();
            }
            else {
                const keep = new Set(this.chunksOf(s.view, AOI.PAD_OUT));
                for (const c of [...s.chunks.keys()])
                    if (!keep.has(c)) {
                        s.chunks.delete(c);
                        this.unref(c);
                        u.push(c);
                    }
                let fresh = 0;
                for (const c of this.chunksOf(s.view, AOI.PAD_IN)) {
                    if (s.chunks.has(c))
                        continue;
                    if (fresh >= this.lim.newPerSend || s.chunks.size >= this.lim.maxChunks)
                        break;
                    s.chunks.set(c, [-1, -1]);
                    this.refs.set(c, (this.refs.get(c) ?? 0) + 1);
                    fresh++;
                }
            }
            if (u.length)
                unsub.set(id, u.sort((a, b) => a - b));
        }
        // 2) phần động: ở khung khoá (1 Hz) cho mọi chunk có người đăng ký, ngoài ra chỉ chunk vừa đăng ký (chưa có phần động)
        const ncx = this.ncx;
        const C = AOI.CHUNK;
        const dynAll = sim.tick - this.dynAt >= AOI.DYN_EVERY;
        if (dynAll)
            this.dynAt = sim.tick;
        const dynNeed = new Set();
        for (const s of this.subs.values())
            for (const [c, sent] of s.chunks)
                if (dynAll || sent[1] === -1)
                    dynNeed.add(c);
        // món trên băng: một lần (khung bao các chunk cần) → xô theo chunk, lượng tử 1/8 ô, bit 7 của loại = đang chạy
        const bucket = new Map();
        if (dynNeed.size) {
            let bx0 = Infinity;
            let by0 = Infinity;
            let bx1 = -Infinity;
            let by1 = -Infinity;
            for (const c of dynNeed) {
                const x = (c % ncx) * C;
                const y = Math.floor(c / ncx) * C;
                bx0 = Math.min(bx0, x);
                by0 = Math.min(by0, y);
                bx1 = Math.max(bx1, x + C);
                by1 = Math.max(by1, y + C);
            }
            const need = Math.max(256, sim.itemsOnBelts()) * 5;
            if (this.itemBuf.length < need)
                this.itemBuf = new Float32Array(need * 1.5);
            const n = sim.writeItems(this.itemBuf, {
                x0: bx0,
                y0: by0,
                x1: bx1,
                y1: by1,
            });
            const b = this.itemBuf;
            for (let i = 0; i < n; i++) {
                const x = b[i * 5];
                const y = b[i * 5 + 1];
                const cx = Math.floor(x / C);
                const cy = Math.floor(y / C);
                const c = cy * ncx + cx;
                if (!dynNeed.has(c))
                    continue;
                let a = bucket.get(c);
                if (!a)
                    bucket.set(c, (a = []));
                const moving = b[i * 5 + 2] !== x || b[i * 5 + 3] !== y ? 128 : 0;
                a.push(Math.min(255, Math.floor((x - cx * C) * 8)), Math.min(255, Math.floor((y - cy * C) * 8)), b[i * 5 + 4] | moving);
            }
        }
        // 3) gói từng chunk có người đăng ký — một lần, dùng chung
        const built = new Map();
        for (const c of [...this.refs.keys()].sort((a, b) => a - b)) {
            const cx = c % ncx;
            const cy = Math.floor(c / ncx);
            const L = chunkLayoutBytes(sim, cx, cy);
            const D = dynNeed.has(c) ? chunkDynBytes(sim, cx, cy, bucket.get(c)) : null;
            built.set(c, [L, aoiHash(L), D, D ? aoiHash(D) : -1]);
            this.stats.chunksBuilt++;
        }
        const enc = new Map();
        const b64 = (u) => {
            let s = enc.get(u);
            if (s === undefined)
                enc.set(u, (s = b64url(u)));
            return s;
        };
        // 4) tin riêng: chỉ phần đã đổi so với lần gửi trước cho chính client đó
        for (const [id, s] of this.subs) {
            const a = [];
            for (const [c, sent] of s.chunks) {
                const g = built.get(c);
                if (!g)
                    continue;
                const [L, hL, D, hD] = g;
                const sendL = sent[0] !== hL;
                const sendD = D !== null && sent[1] !== hD;
                if (!sendL && !sendD)
                    continue;
                a.push([c, sendL ? b64(L) : null, sendD ? b64(D) : null, hL, sendD ? hD : sent[1]]);
                if (sendL)
                    this.stats.layoutBytes += L.length;
                if (sendD)
                    this.stats.dynBytes += D.length;
                sent[0] = hL;
                if (sendD)
                    sent[1] = hD;
            }
            const u = unsub.get(id) ?? [];
            if (!a.length && !u.length)
                continue;
            a.sort((x, y) => x[0] - y[0]);
            out.set(id, { se: s.se, a, u });
            this.stats.msgs++;
        }
        return out;
    }
}
/** khung nhìn phủ cả bản đồ (đối chứng "không AOI") */
export const fullView = (sim) => ({
    x0: 0,
    y0: 0,
    x1: sim.W,
    y1: sim.H,
});

// ─────────── lib/world/factory/blueprint.ts ───────────
/**
 * Bản thiết kế (blueprint) cá nhân — RESEARCH_ARCH_CODEX.md §7 "Migration và blueprint".
 *
 *  Chuỗi `MN1.<base64url(payload ‖ CRC32)>`, payload little-endian tất định:
 *    u8 phiên bản (1) · u8 bộ luật tương thích (1 | 2) · uv rộng · uv cao · uv số bản ghi ·
 *    mỗi bản ghi theo thứ tự ô (y, x) tăng: uv (chỉ số ô trong khung − chỉ số trước − 1) · u8 loại · u8 (hướng | cờ << 2) ·
 *    [sv p0] [sv p1] [uv độ dài cặp]  (cờ bit 0: có p0, bit 1: có p1, bit 2: cặp hầm / cầu)
 *  Không nén deflate (khác đề xuất `raw-deflate` của §7) để bộ mã đồng bộ, không phụ thuộc thư viện ở cả trình duyệt, Worker,
 *  máy chủ Node và test — chỉ số ô mã hoá chênh lệch + varint đã gọn (~4 byte / công trình). Không chứa tồn kho, món, RNG, chủ.
 *  Giới hạn: ≤ 10 000 bản ghi, khung ≤ 512 × 512, chuỗi ≤ 512 KiB. Digest chính tắc (fnv64 của payload) = danh tính.
 *
 *  Xoay 90° theo chiều kim đồng hồ (trục y hướng xuống): (x, y) → (H − 1 − y, x), hướng d → d + 1. Cấu hình bộ chia (trái / trước /
 *  phải) và bộ lọc tay gắp là TƯƠNG ĐỐI theo hướng nên giữ nguyên. Cặp hầm / cầu đặt ở miệng vào: miệng ra đi theo phép xoay.
 *  Dán = một lệnh `batch` NGUYÊN TỬ (lõi kiểm trên bản sao bố cục: hoặc áp hết, hoặc không áp gì).
 */


export const BP_PREFIX = "MN1.";
export const BP_VERSION = 1;
export const BP_MAX_RECORDS = 10_000;
export const BP_MAX_SIDE = 512;
export const BP_MAX_CHARS = 512 * 1024;
/** loại đặt được bằng bản thiết kế (công trình người chơi; nguồn / bến là của màn) */
const BP_KINDS = new Set([KIND.BELT, KIND.SPLIT, KIND.MACHINE, KIND.CHEST, KIND.INSERTER, KIND.POLE, KIND.GEN, KIND.TUNNEL, KIND.BRIDGE]);
/** công trình người chơi của mô phỏng (dạng nguồn cho `capture`) */
export function entsOfSim(sim) {
    const out = [];
    for (let e = 0; e < sim.maxId; e++) {
        if (!sim.kind[e])
            continue;
        out.push({ x: sim.ex[e], y: sim.ey[e], kind: sim.kind[e], dir: sim.dir[e], p0: sim.p0[e], p1: sim.p1[e], p2: sim.p2[e], locked: !!sim.locked[e] });
    }
    return out;
}
/**
 * Chọn khung [x0, x1] × [y0, y1] (ô, gồm cả hai đầu) → bản thiết kế. Bỏ công trình khoá / loại không đặt được; cặp hầm / cầu chỉ lấy
 * khi CẢ HAI miệng nằm trong khung (lấy một lần ở miệng vào). Khung thu lại vừa các công trình đã lấy.
 */
export function capture(ents, x0, y0, x1, y1, ruleset) {
    if (x1 < x0)
        [x0, x1] = [x1, x0];
    if (y1 < y0)
        [y0, y1] = [y1, y0];
    const inside = (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
    const picked = [];
    for (const e of ents) {
        if (e.locked || !BP_KINDS.has(e.kind) || !inside(e.x, e.y))
            continue;
        if (isPairKind(e.kind)) {
            if (e.p0 !== 0)
                continue;
            const len = e.p2 ?? 0;
            if (!inside(e.x + DX[e.dir & 3] * len, e.y + DY[e.dir & 3] * len))
                continue;
            picked.push({ x: e.x, y: e.y, kind: e.kind, dir: (e.dir & 3), p0: 0, p1: 0, len });
            continue;
        }
        picked.push({ x: e.x, y: e.y, kind: e.kind, dir: (e.dir & 3), p0: e.p0, p1: e.p1 });
    }
    if (!picked.length)
        return null;
    let mx = Infinity;
    let my = Infinity;
    let Mx = -Infinity;
    let My = -Infinity;
    for (const r of picked) {
        const ex = r.len ? r.x + DX[r.dir] * r.len : r.x;
        const ey = r.len ? r.y + DY[r.dir] * r.len : r.y;
        mx = Math.min(mx, r.x, ex);
        my = Math.min(my, r.y, ey);
        Mx = Math.max(Mx, r.x, ex);
        My = Math.max(My, r.y, ey);
    }
    const recs = picked.map((r) => ({ ...r, x: r.x - mx, y: r.y - my })).sort((a, b) => a.y - b.y || a.x - b.x);
    return { ruleset, W: Mx - mx + 1, H: My - my + 1, recs, ox: mx, oy: my };
}
/** mã hoá → chuỗi MN1.… (tất định: cùng nội dung → cùng chuỗi) */
export function encodeBlueprint(bp) {
    const recs = [...bp.recs].sort((a, b) => a.y - b.y || a.x - b.x);
    if (recs.length > BP_MAX_RECORDS)
        throw new Error("bp: quá nhiều công trình");
    if (bp.W < 1 || bp.H < 1 || bp.W > BP_MAX_SIDE || bp.H > BP_MAX_SIDE)
        throw new Error("bp: khung quá lớn");
    const w = new ByteWriter(16 + recs.length * 6);
    w.byte(BP_VERSION);
    w.byte(bp.ruleset);
    w.uv(bp.W);
    w.uv(bp.H);
    w.uv(recs.length);
    let prev = -1;
    for (const r of recs) {
        const i = r.y * bp.W + r.x;
        if (r.x < 0 || r.y < 0 || r.x >= bp.W || r.y >= bp.H || i <= prev)
            throw new Error("bp: bản ghi trùng / ngoài khung");
        w.uv(i - prev - 1);
        prev = i;
        const pair = isPairKind(r.kind);
        const flags = (!pair && r.p0 ? 1 : 0) | (!pair && r.p1 ? 2 : 0) | (pair ? 4 : 0);
        w.byte(r.kind);
        w.byte((r.dir & 3) | (flags << 2));
        if (flags & 1)
            w.sv(r.p0);
        if (flags & 2)
            w.sv(r.p1);
        if (flags & 4)
            w.uv(r.len ?? 0);
    }
    const payload = w.out();
    const all = new Uint8Array(payload.length + 4);
    all.set(payload);
    const c = crc32(payload);
    all[payload.length] = c & 0xff;
    all[payload.length + 1] = (c >>> 8) & 0xff;
    all[payload.length + 2] = (c >>> 16) & 0xff;
    all[payload.length + 3] = (c >>> 24) & 0xff;
    return BP_PREFIX + b64url(all);
}
/** giải chuỗi bản thiết kế (kiểm tiền tố, độ dài, CRC, phiên bản, giới hạn, khung) */
export function decodeBlueprint(s) {
    if (typeof s !== "string")
        return { ok: false, err: "format" };
    s = s.trim();
    if (!s.startsWith(BP_PREFIX))
        return { ok: false, err: "prefix" };
    if (s.length > BP_MAX_CHARS)
        return { ok: false, err: "size" };
    const all = unb64url(s.slice(BP_PREFIX.length));
    if (!all || all.length < 9)
        return { ok: false, err: "base64" };
    const payload = all.subarray(0, all.length - 4);
    const want = (all[all.length - 4] | (all[all.length - 3] << 8) | (all[all.length - 2] << 16) | (all[all.length - 1] << 24)) >>> 0;
    if (crc32(payload) !== want)
        return { ok: false, err: "crc" };
    let i = 0;
    const fail = (err) => ({ ok: false, err });
    const byte = () => (i < payload.length ? payload[i++] : -1);
    const uv = () => {
        let v = 0;
        let m = 1;
        for (let k = 0; k < 6; k++) {
            const c = byte();
            if (c < 0)
                return -1;
            v += (c & 127) * m;
            if (!(c & 128))
                return v;
            m *= 128;
        }
        return -1;
    };
    const sv = () => {
        const u = uv();
        return u < 0 ? NaN : u % 2 ? -(u + 1) / 2 : u / 2;
    };
    if (byte() !== BP_VERSION)
        return fail("version");
    const rs = byte();
    if (rs !== 1 && rs !== 2)
        return fail("format");
    const W = uv();
    const H = uv();
    const n = uv();
    if (W < 1 || H < 1 || W > BP_MAX_SIDE || H > BP_MAX_SIDE)
        return fail("limit");
    if (n < 0 || n > BP_MAX_RECORDS)
        return fail("limit");
    const recs = [];
    let prev = -1;
    for (let k = 0; k < n; k++) {
        const d = uv();
        if (d < 0)
            return fail("format");
        const idx = prev + 1 + d;
        if (idx >= W * H)
            return fail("format");
        prev = idx;
        const kind = byte();
        const df = byte();
        if (kind < 0 || df < 0 || !BP_KINDS.has(kind))
            return fail("format");
        const flags = df >> 2;
        const r = { x: idx % W, y: Math.floor(idx / W), kind, dir: (df & 3), p0: 0, p1: 0 };
        if (flags & 1)
            r.p0 = sv();
        if (flags & 2)
            r.p1 = sv();
        if (flags & 4)
            r.len = uv();
        if (!Number.isFinite(r.p0) || !Number.isFinite(r.p1) || (r.len !== undefined && r.len < 0))
            return fail("format");
        if (!!(flags & 4) !== isPairKind(kind))
            return fail("format");
        if (r.len !== undefined && (r.x + DX[r.dir] * r.len < 0 || r.y + DY[r.dir] * r.len < 0 || r.x + DX[r.dir] * r.len >= W || r.y + DY[r.dir] * r.len >= H))
            return fail("format");
        recs.push(r);
    }
    if (i !== payload.length)
        return fail("format");
    return { ok: true, bp: { ruleset: rs, W, H, recs }, id: fnv64(payload) };
}
/** xoay `q` lần 90° theo chiều kim đồng hồ */
export function rotateBlueprint(bp, q) {
    q = ((q % 4) + 4) % 4;
    let cur = bp;
    for (let k = 0; k < q; k++) {
        const H = cur.H;
        cur = {
            ruleset: cur.ruleset,
            W: cur.H,
            H: cur.W,
            recs: cur.recs
                .map((r) => ({ ...r, x: H - 1 - r.y, y: r.x, dir: ((r.dir + 1) & 3) }))
                .sort((a, b) => a.y - b.y || a.x - b.x),
        };
    }
    return cur;
}
/** lệnh đặt của bản thiết kế với góc trên-trái ở (ox, oy) — theo thứ tự ô */
export function blueprintCommands(bp, ox, oy) {
    return bp.recs.map((r) => {
        const x = ox + r.x;
        const y = oy + r.y;
        if (r.len !== undefined && isPairKind(r.kind))
            return { k: "pair", x, y, kind: r.kind, dir: r.dir, len: r.len };
        const c = { k: "place", x, y, kind: r.kind, dir: r.dir };
        if (r.p0)
            c.p0 = r.p0;
        if (r.p1)
            c.p1 = r.p1;
        return c;
    });
}
/** lệnh dán nguyên tử */
export function pasteCommand(bp, ox, oy) {
    return { k: "batch", atomic: true, cmds: blueprintCommands(bp, ox, oy) };
}

// ─────────── lib/world/factory/room.ts ───────────
/**
 * Phòng nhà máy AUTHORITATIVE (co-op 2–6) — RESEARCH_ARCH_CODEX.md §2 "Luồng lệnh", §3 "Durability", §8 pha 1.
 * Thuần TypeScript (không ws / fs): máy chủ realtime (realtime/factory.mjs ← sinh từ đây) bọc lớp mạng + lưu đĩa quanh lớp này;
 * test gọi thẳng. Cùng lõi `FactorySim` với Worker của client.
 *
 *  • Người chơi gửi Ý ĐỊNH `{cs, b, c, u?}`: cs = số thứ tự phía client (khử trùng lặp), b = revision client đã thấy, c = lệnh,
 *    u = nghiêm (hoàn tác: chỉ áp khi các ô liên quan chưa ai đổi sau revision b). Máy chủ kiểm hình thức + công cụ của màn + giới hạn
 *    tần suất (số tin và số ô) + hàng đợi hữu hạn, rồi XẾP vào tick kế tiếp (luân phiên giữa người chơi), áp ở tick T bằng lõi.
 *  • Mỗi tick có lệnh → bản ghi `{T, recs}` (seq, ghế, cs, lệnh chính tắc, kết quả, revision) — ghi nhật ký bền vững TRƯỚC khi phát.
 *    Client chạy bản sao tất định: nạp ảnh chụp + áp đúng các lệnh ở đúng tick → cùng trạng thái; digest 64 bit mỗi 2 s để phát hiện lệch.
 *  • Khử trùng lặp: gửi lại cùng cs + cùng nội dung → trả lại đúng biên nhận cũ (kể cả sau khi máy chủ khởi động lại — dựng lại từ
 *    nhật ký); cùng cs khác nội dung → "dup".
 *  • Revision theo ô: mỗi lệnh có hiệu lực tăng `rev` và ghi `cellRev` cho các ô nó chạm → hoàn tác (lệnh bù) kiểm đúng vùng của nó,
 *    không bị từ chối vì một thay đổi ở đầu kia bản đồ.
 *  • Phục hồi: ảnh chụp phòng (gói MNR: siêu dữ liệu phòng + revision theo ô + bảng khử trùng lặp + ảnh chụp lõi) + các dòng nhật ký
 *    sau đó (mỗi dòng có CRC; dòng cuối bị cắt ngang thì dừng ở đó) → phát lại tới tick đã chốt, tăng `epoch`.
 */







export const ROOM = {
    TPS,
    MAX_MEMBERS: 6,
    /** nhịp phát mốc tick khi không có lệnh (4 tick = 200 ms) */
    HEARTBEAT_TICKS: 4,
    /** digest trạng thái mỗi 40 tick (2 s) */
    DIGEST_TICKS: 40,
    /** chi phí ô tối đa áp trong một tick (phần dư chờ tick sau) */
    CELLS_PER_TICK: 2048,
    /** ý định / giây mỗi người (dồn) */
    INTENT_RATE: 20,
    INTENT_BURST: 40,
    /** ô / giây mỗi người (dồn) — blueprint tính theo số ô */
    CELL_RATE: 120,
    CELL_BURST: 2400,
    MAX_PENDING_ACTOR: 64,
    MAX_PENDING_ROOM: 256,
    /** lệnh con tối đa: batch thường / dán blueprint */
    BATCH_MAX: 128,
    BP_MAX: 2000,
    /** biên nhận nhớ lại mỗi người */
    DEDUPE: 256,
    /** lịch sử tick giữ trong RAM để client nối lại bắt kịp không cần ảnh chụp (60 s) */
    HIST_TICKS: 1200,
    /** chụp ảnh phòng mỗi 60 s mô phỏng */
    SNAP_TICKS: 1200,
    /** giữ ghế khi mất kết nối (ms) */
    SEAT_HOLD_MS: 120_000,
};
/** mô phỏng mới của màn (giống `SimHost.levelSim` chế độ main) */
export function roomSim(level) {
    const spec = ALL_BY_ID[level] ?? LEVEL_BY_ID[level];
    if (!spec)
        throw new Error(`màn lạ: ${level}`);
    return isLevel2(spec) ? buildSim(spec, modOf(spec, "main")) : makeSim(spec);
}
export const roomLevelOk = (level) => typeof level === "string" && !!(ALL_BY_ID[level] ?? LEVEL_BY_ID[level]);
const isInt = (v, lo, hi) => typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;
const isDir = (v) => isInt(v, 0, 3);
/** công cụ của màn → tập loại được đặt (kiểm hình thức lệnh của người chơi) */
function toolSet(spec) {
    return new Set(spec.tools);
}
/**
 * Kiểm + chuẩn hoá MỘT lệnh của người chơi theo màn (không dùng trạng thái): chỉ place / remove / rotate / config / pair / batch,
 * số nguyên trong bản đồ, đúng công cụ + tham số chuẩn của màn (như validateLayout), không khoá, không p2, không "param".
 * Trả lệnh chính tắc (đối tượng mới, chỉ các trường cần) + số ô (chi phí giới hạn tần suất).
 */
export function sanitizeCmd(spec, W, H, raw, depth = 0) {
    if (!raw || typeof raw !== "object")
        return { err: "form" };
    const o = raw;
    const rs = spec.ruleset ?? 1;
    const tools = toolSet(spec);
    if (o.k === "batch") {
        if (depth > 0 || !Array.isArray(o.cmds) || !o.cmds.length)
            return { err: "form" };
        const atomic = o.atomic === true;
        if (o.cmds.length > (atomic ? ROOM.BP_MAX : ROOM.BATCH_MAX))
            return { err: "form" };
        const cmds = [];
        let cells = 0;
        for (const x of o.cmds) {
            const r = sanitizeCmd(spec, W, H, x, 1);
            if ("err" in r)
                return r;
            cmds.push(r.c);
            cells += r.cells;
        }
        return { c: atomic ? { k: "batch", atomic: true, cmds } : { k: "batch", cmds }, cells };
    }
    if (!isInt(o.x, 0, W - 1) || !isInt(o.y, 0, H - 1))
        return { err: "bounds" };
    const x = o.x;
    const y = o.y;
    switch (o.k) {
        case "remove":
            return { c: { k: "remove", x, y }, cells: 1 };
        case "rotate":
            if (o.dir !== undefined && !isDir(o.dir))
                return { err: "form" };
            return { c: o.dir === undefined ? { k: "rotate", x, y } : { k: "rotate", x, y, dir: o.dir }, cells: 1 };
        case "config": {
            if (rs !== 2)
                return { err: "ruleset" };
            if (o.p0 !== undefined && !isInt(o.p0, 0, 7))
                return { err: "form" };
            // bộ luật 3: ngưỡng cảm biến / van tới 100 000 (lõi kiểm miền thật theo loại)
            if (o.p1 !== undefined && !isInt(o.p1, 0, Math.max(4 * ITEM_COUNT, 100000)))
                return { err: "form" };
            const c = { k: "config", x, y };
            if (o.p0 !== undefined)
                c.p0 = o.p0;
            if (o.p1 !== undefined)
                c.p1 = o.p1;
            return { c, cells: 1 };
        }
        case "pair": {
            if (rs !== 2)
                return { err: "ruleset" };
            const t = o.kind === KIND.TUNNEL ? "tunnel" : o.kind === KIND.BRIDGE ? "bridge" : "";
            if (!t || !tools.has(t))
                return { err: "tool" };
            if (!isDir(o.dir) || !isInt(o.len, 1, PAIR_MAX + 1) || o.locked)
                return { err: "form" };
            return { c: { k: "pair", x, y, kind: o.kind, dir: o.dir, len: o.len }, cells: o.len + 1 };
        }
        case "place": {
            if (!isDir(o.dir) || !isInt(o.kind, 1, 63) || o.locked || (o.p2 !== undefined && o.p2 !== 0))
                return { err: "form" };
            if ((o.p0 !== undefined && !isInt(o.p0, -1e6, 1e6)) || (o.p1 !== undefined && !isInt(o.p1, -1e6, 1e6)))
                return { err: "form" };
            const kind = o.kind;
            let p0 = o.p0 ?? 0;
            const p1 = o.p1 ?? 0;
            if (kind === KIND.CHEST && o.p0 === undefined)
                p0 = CHEST_CAP;
            const c = { k: "place", x, y, kind: kind, dir: o.dir };
            if (p0)
                c.p0 = p0;
            if (p1)
                c.p1 = p1;
            if (isLevel2(spec)) {
                const bad = validateLayout(spec, [{ ...c, p0, p1 }]);
                if (bad)
                    return { err: bad.startsWith("tool") || bad.startsWith("kind") ? "tool" : "param" };
            }
            else {
                // bộ luật 1 (màn 1–3, xưởng tự do): băng / bộ chia / lò ép / máy lắp / kho đúng công cụ, tham số mặc định
                const ok = (kind === KIND.BELT && tools.has("belt") && !p0 && !p1) ||
                    (kind === KIND.SPLIT && tools.has("split") && !p0 && !p1) ||
                    (kind === KIND.MACHINE && !p1 && ((p0 === RECIPE.PRESS && tools.has("press")) || (p0 === RECIPE.ASSEMBLE && tools.has("assemble")))) ||
                    (kind === KIND.CHEST && tools.has("chest") && p0 === CHEST_CAP && !p1);
                if (!ok)
                    return { err: "tool" };
            }
            if (kind === KIND.CHEST)
                c.p0 = CHEST_CAP;
            return { c, cells: 1 };
        }
    }
    return { err: "form" };
}
/** các ô mà lệnh chạm (revision theo ô) — trước khi áp, theo trạng thái hiện tại */
export function cmdCells(sim, c, out = []) {
    if (c.k === "batch") {
        for (const x of c.cmds)
            cmdCells(sim, x, out);
        return out;
    }
    const a = sim.idx(c.x, c.y);
    if (a < 0)
        return out;
    out.push(a);
    if (c.k === "pair") {
        for (let j = 1; j <= c.len; j++) {
            const m = sim.nbk(a, c.dir, j);
            if (m >= 0)
                out.push(m);
        }
        return out;
    }
    const e = sim.cell[sim.at(a)];
    if (e >= 0 && isPairKind(sim.kind[e])) {
        // gỡ / sửa một miệng chạm cả cặp (miệng kia + nhịp giữa)
        const o = sim.p1[e];
        if (o >= 0)
            out.push(o);
        const entry = sim.p0[e] === 0 ? a : o;
        const ent = sim.cell[sim.at(entry)];
        if (ent >= 0)
            for (let j = 1; j < sim.p2[ent]; j++) {
                const m = sim.nbk(entry, sim.dir[ent], j);
                if (m >= 0)
                    out.push(m);
            }
    }
    return out;
}
/** khoá khử trùng lặp của lệnh chính tắc */
export const cmdKey = (c) => fnv64(new TextEncoder().encode(JSON.stringify(c)));
/** khoá người chơi trong nhật ký: băm uid (không lưu uid thô) */
export const actorKey = (uid, salt = "") => fnv64(new TextEncoder().encode(`${salt}:${uid}`)).slice(0, 12);
export class FactoryRoom {
    info;
    sim;
    spec;
    /** revision phòng: số lệnh đã đổi trạng thái */
    rev = 0;
    /** số thứ tự lệnh đã vào lõi */
    seq = 0;
    /** tăng mỗi lần nạp lại từ đĩa (client cũ phải lấy ảnh chụp mới) */
    epoch = 1;
    /** revision theo ô (thưa: chỉ ô đã có lệnh chạm — bản đồ lớn / lõi theo trang không cấp mảng W × H) */
    cellRev = new Map();
    members = new Map();
    /** biên nhận theo người: cs → [biên nhận, khoá nội dung] */
    dedupe = new Map();
    queues = new Map();
    queuedN = 0;
    /** lịch sử tick có lệnh (bắt kịp khi nối lại) */
    hist = [];
    /** tick chụp ảnh gần nhất */
    snapTick = 0;
    constructor(info, sim) {
        this.info = info;
        const spec = ALL_BY_ID[info.level] ?? LEVEL_BY_ID[info.level];
        if (!spec)
            throw new Error(`màn lạ: ${info.level}`);
        this.spec = spec;
        this.sim = sim ?? roomSim(info.level);
        if (!sim)
            this.sim.ensureTopo();
        this.snapTick = this.sim.tick;
    }
    get tick() {
        return this.sim.tick;
    }
    // ───────────── thành viên ─────────────
    /** vào / nối lại: trả ghế (−1 = đầy). Cùng người → cùng ghế (giữ SEAT_HOLD_MS sau khi rớt) */
    join(actor, name, now, rk) {
        this.sweep(now);
        const m = this.members.get(actor);
        if (m) {
            m.online = true;
            m.name = name;
            return m;
        }
        const used = new Set([...this.members.values()].map((x) => x.slot));
        let slot = -1;
        for (let s = 0; s < ROOM.MAX_MEMBERS; s++)
            if (!used.has(s)) {
                slot = s;
                break;
            }
        if (slot < 0)
            return null;
        const nm = { slot, actor, name, online: true, goneAt: 0, cursor: null, cursorDirty: false, rk, ib: { tokens: ROOM.INTENT_BURST, at: now }, cb: { tokens: ROOM.CELL_BURST, at: now } };
        this.members.set(actor, nm);
        return nm;
    }
    leave(actor, now) {
        const m = this.members.get(actor);
        if (!m)
            return;
        m.online = false;
        m.goneAt = now;
        m.cursor = null;
        m.cursorDirty = true;
    }
    /** bỏ ghế người rớt quá hạn (và hàng đợi của họ) */
    sweep(now) {
        for (const [a, m] of this.members)
            if (!m.online && now - m.goneAt > ROOM.SEAT_HOLD_MS) {
                this.members.delete(a);
                this.queuedN -= this.queues.get(a)?.length ?? 0;
                this.queues.delete(a);
            }
    }
    onlineCount() {
        let n = 0;
        for (const m of this.members.values())
            if (m.online)
                n++;
        return n;
    }
    setCursor(actor, x, y) {
        const m = this.members.get(actor);
        if (!m)
            return;
        const c = isInt(x, 0, this.sim.W - 1) && isInt(y, 0, this.sim.H - 1) ? [x, y] : null;
        if ((c === null) === (m.cursor === null) && (!c || (c[0] === m.cursor[0] && c[1] === m.cursor[1])))
            return;
        m.cursor = c;
        m.cursorDirty = true;
    }
    /** con trỏ đã đổi: [ghế, x, y] (−1, −1 = ẩn) */
    takeCursors() {
        const out = [];
        for (const m of this.members.values())
            if (m.cursorDirty) {
                m.cursorDirty = false;
                out.push([m.slot, m.cursor?.[0] ?? -1, m.cursor?.[1] ?? -1]);
            }
        return out;
    }
    // ───────────── ý định ─────────────
    take(b, now, rate, burst, cost) {
        b.tokens = Math.min(burst, b.tokens + ((now - b.at) / 1000) * rate);
        b.at = now;
        if (b.tokens < cost)
            return false;
        b.tokens -= cost;
        return true;
    }
    /**
     * Nhận ý định. Trả biên nhận NGAY nếu bị từ chối ở vỏ (hoặc là lần gửi lại đã có biên nhận); null = đã xếp hàng (biên nhận tới cùng
     * bản ghi tick). `msg`: { cs, b, c, u? } — c có thể là { k: "bp", s, x, y, r } (dán bản thiết kế, máy chủ khai triển nguyên tử).
     */
    submit(actor, msg, now) {
        const m = this.members.get(actor);
        const o = (msg && typeof msg === "object" ? msg : {});
        const cs = isInt(o.cs, 1, 2 ** 31) ? o.cs : 0;
        if (!cs)
            return { cs: 0, ok: false, e: "form" };
        if (!m || !m.online)
            return { cs, ok: false, e: "view" };
        // chuẩn hoá TRƯỚC (thuần, tất định): khoá khử trùng lặp = băm lệnh chính tắc → gửi lại cùng nội dung (kể cả sau khi máy chủ
        // phục hồi từ nhật ký, nơi chỉ còn lệnh chính tắc) nhận lại đúng biên nhận cũ
        let raw = o.c;
        let err = null;
        const bp = raw;
        if (bp && typeof bp === "object" && bp.k === "bp") {
            // dán bản thiết kế: giải mã + xoay ở máy chủ (gói gọn, không vượt 16 KiB), khai triển thành batch NGUYÊN TỬ
            const d = decodeBlueprint(bp.s);
            if (!d.ok || !isInt(bp.x, -512, this.sim.W) || !isInt(bp.y, -512, this.sim.H) || !isInt(bp.r, 0, 3))
                err = "bp";
            else if (d.bp.ruleset !== (this.spec.ruleset ?? 1))
                err = "ruleset";
            else
                raw = { k: "batch", atomic: true, cmds: blueprintCommands(rotateBlueprint(d.bp, bp.r), bp.x, bp.y) };
        }
        const s = err ? null : sanitizeCmd(this.spec, this.sim.W, this.sim.H, raw);
        if (s && "err" in s)
            err = s.err;
        const key = s && !("err" in s) ? cmdKey(s.c) : "raw:" + fnv64(new TextEncoder().encode(JSON.stringify(o.c ?? null).slice(0, 64 * 1024)));
        const seen = this.dedupe.get(actor)?.get(cs);
        if (seen)
            return seen[1] === key ? seen[0] : { cs, ok: false, e: "dup" };
        const q = this.queues.get(actor) ?? [];
        const inQ = q.find((x) => x.cs === cs);
        if (inQ)
            return inQ.key === key ? null : { cs, ok: false, e: "dup" };
        if (!s || "err" in s) {
            const rc = { cs, ok: false, e: err ?? "form" };
            this.remember(actor, cs, rc, key);
            return rc;
        }
        if (!this.take(m.ib, now, ROOM.INTENT_RATE, ROOM.INTENT_BURST, 1))
            return { cs, ok: false, e: "rate" };
        if (q.length >= ROOM.MAX_PENDING_ACTOR || this.queuedN >= ROOM.MAX_PENDING_ROOM)
            return { cs, ok: false, e: "queue" };
        if (!this.take(m.cb, now, ROOM.CELL_RATE, ROOM.CELL_BURST, s.cells))
            return { cs, ok: false, e: "rate" };
        const base = isInt(o.b, 0, 2 ** 31) ? o.b : 0;
        q.push({ actor, cs, c: s.c, cells: s.cells, strict: o.u === 1 || o.u === true, base, key });
        this.queues.set(actor, q);
        this.queuedN++;
        return null;
    }
    remember(actor, cs, rc, key) {
        let d = this.dedupe.get(actor);
        if (!d)
            this.dedupe.set(actor, (d = new Map()));
        d.set(cs, [rc, key]);
        if (d.size > ROOM.DEDUPE)
            d.delete(d.keys().next().value);
    }
    /** chạy MỘT tick: chọn ý định luân phiên theo ghế, kiểm revision (lệnh nghiêm), áp bằng lõi, ghi bản ghi */
    step() {
        const T = this.sim.tick + 1;
        const rejects = [];
        const picked = [];
        let budget = ROOM.CELLS_PER_TICK;
        if (this.queuedN) {
            const order = [...this.members.values()].sort((a, b) => a.slot - b.slot).map((m) => m.actor);
            let more = true;
            while (more && budget > 0) {
                more = false;
                for (const a of order) {
                    const q = this.queues.get(a);
                    if (!q?.length)
                        continue;
                    if (q[0].cells > budget && picked.length)
                        continue;
                    const x = q.shift();
                    this.queuedN--;
                    budget -= x.cells;
                    picked.push(x);
                    if (q.length)
                        more = true;
                }
            }
        }
        // lệnh nghiêm: các ô chạm phải chưa đổi sau revision b (kể cả bởi lệnh trước trong cùng tick)
        const claimed = new Set();
        const enter = [];
        for (const x of picked) {
            const cells = cmdCells(this.sim, x.c);
            if (x.strict && cells.some((c) => (this.cellRev.get(c) ?? 0) > x.base || claimed.has(c))) {
                const rc = { cs: x.cs, ok: false, e: "stale" };
                this.remember(x.actor, x.cs, rc, x.key);
                rejects.push({ actor: x.actor, rc });
                continue;
            }
            for (const c of cells)
                claimed.add(c);
            enter.push({ x, cells });
            this.sim.enqueue(x.c);
        }
        this.sim.step();
        let rec = null;
        if (enter.length) {
            const res = this.sim.lastResults;
            rec = { T, recs: [] };
            enter.forEach(({ x, cells }, i) => {
                const r = res[i] ?? { ok: false, applied: 0, err: "param" };
                rec.recs.push(this.record(x.actor, x.cs, x.c, r, cells, x.key));
            });
            this.pushHist(rec);
        }
        return { T, rec, rejects, digest: T % ROOM.DIGEST_TICKS === 0 ? this.digest() : undefined };
    }
    /** ghi một lệnh đã vào lõi: seq, revision, revision theo ô, biên nhận */
    record(actor, cs, c, r, cells, key) {
        const q = ++this.seq;
        if (r.applied > 0) {
            this.rev++;
            for (const x of cells)
                this.cellRev.set(x, this.rev);
        }
        const slot = this.members.get(actor)?.slot ?? -1;
        const rc = { q, s: slot, a: actor, cs, c, ok: r.ok, n: r.applied, r: this.rev };
        if (r.err)
            rc.e = r.err;
        if (r.at !== undefined)
            rc.at = r.at;
        this.remember(actor, cs, { cs, ok: r.ok, e: r.err, T: this.sim.tick, q, r: this.rev, n: r.applied, at: r.at }, key);
        return rc;
    }
    pushHist(rec) {
        this.hist.push(rec);
        const lo = this.sim.tick - ROOM.HIST_TICKS;
        while (this.hist.length && this.hist[0].T < lo)
            this.hist.shift();
    }
    /** bản ghi tick sau `T` nếu lịch sử còn đủ (nối lại); null = phải gửi ảnh chụp */
    since(T) {
        if (T > this.sim.tick || T < this.sim.tick - ROOM.HIST_TICKS)
            return null;
        return this.hist.filter((r) => r.T > T);
    }
    digest() {
        return fnv64(simCanon(this.sim));
    }
    /** gói ảnh chụp lõi (gửi người vào giữa chừng) */
    stateBytes() {
        return encodeState(this.sim, { level: this.info.level, T: this.sim.tick, rev: this.rev, epoch: this.epoch });
    }
    /** bố cục hiện hành (chấm lạnh) */
    layout() {
        return layoutCommands(this.sim);
    }
    // ───────────── lưu / phục hồi ─────────────
    /** ảnh chụp PHÒNG: MNR1 · meta (chính tắc) · gói trạng thái lõi · CRC32 */
    roomBytes() {
        const cr = [];
        for (const [c, v] of [...this.cellRev].sort((a, b) => a[0] - b[0]))
            if (v)
                cr.push(c, v);
        const dd = [];
        for (const [a, m] of this.dedupe)
            for (const [cs, [rc, key]] of m)
                dd.push([a, cs, rc, key]);
        const meta = canonEncode({ v: 1, key: this.info.key, level: this.info.level, code: this.info.code, rev: this.rev, seq: this.seq, epoch: this.epoch, cellRev: cr, dedupe: dd.map(([a, cs, rc, key]) => [a, cs, JSON.stringify(rc), key]) });
        const st = this.stateBytes();
        const w = new ByteWriter(meta.length + st.length + 16);
        for (const b of [0x4d, 0x4e, 0x52, 0x31])
            w.byte(b);
        w.uv(meta.length);
        w.bytes(meta);
        w.uv(st.length);
        w.bytes(st);
        w.u32(crc32(w.buf, 0, w.n));
        this.snapTick = this.sim.tick;
        return w.out();
    }
    /** dựng lại phòng từ ảnh chụp phòng (ném lỗi nếu hỏng) */
    static fromRoomBytes(b) {
        if (b.length < 12 || b[0] !== 0x4d || b[1] !== 0x4e || b[2] !== 0x52 || b[3] !== 0x31)
            throw new Error("room: sai magic");
        const want = (b[b.length - 4] | (b[b.length - 3] << 8) | (b[b.length - 2] << 16) | (b[b.length - 1] << 24)) >>> 0;
        if (crc32(b, 0, b.length - 4) !== want)
            throw new Error("room: sai CRC");
        let i = 4;
        const uv = () => {
            let v = 0;
            let m = 1;
            for (let k = 0; k < 6; k++) {
                const c = b[i++];
                v += (c & 127) * m;
                if (!(c & 128))
                    return v;
                m *= 128;
            }
            throw new Error("room: varint");
        };
        const ml = uv();
        const meta = canonDecode(b, {}, i, i + ml);
        i += ml;
        const sl = uv();
        const st = decodeState(b.subarray(i, i + sl));
        const sim = FactorySim.fromSnapshot(st.snap);
        const room = new FactoryRoom({ key: String(meta.key), level: String(meta.level), code: String(meta.code ?? "") }, sim);
        room.rev = Number(meta.rev) || 0;
        room.seq = Number(meta.seq) || 0;
        room.epoch = Number(meta.epoch) || 1;
        const cr = meta.cellRev ?? [];
        for (let k = 0; k + 1 < cr.length; k += 2)
            if (cr[k] >= 0 && cr[k] < sim.N)
                room.cellRev.set(cr[k], cr[k + 1]);
        for (const row of meta.dedupe ?? [])
            room.remember(row[0], row[1], JSON.parse(row[2]), row[3]);
        room.snapTick = sim.tick;
        return room;
    }
    /** áp lại một bản ghi tick khi phục hồi (chạy tới T − 1, áp lệnh, kiểm kết quả trùng nhật ký) */
    replay(rec) {
        if (rec.T <= this.sim.tick)
            throw new Error(`replay: tick ${rec.T} ≤ ${this.sim.tick}`);
        while (this.sim.tick < rec.T - 1)
            this.sim.step();
        for (const r of rec.recs)
            this.sim.enqueue(r.c);
        this.sim.step();
        const res = this.sim.lastResults;
        rec.recs.forEach((r, i) => {
            const got = res[i];
            if (!got || got.ok !== r.ok || got.applied !== r.n)
                throw new Error(`replay: lệch kết quả ở tick ${rec.T} seq ${r.q}`);
            this.seq = Math.max(this.seq, r.q);
            if (r.n > 0)
                this.rev = Math.max(this.rev, r.r);
            this.remember(r.a, r.cs, { cs: r.cs, ok: r.ok, e: r.e, T: rec.T, q: r.q, r: r.r, n: r.n, at: r.at }, cmdKey(r.c));
        });
        this.pushHist(rec);
    }
    /** chạy không lệnh tới tick T (mốc đã chốt trong nhật ký) */
    advanceTo(T) {
        while (this.sim.tick < T)
            this.sim.step();
    }
}
/**
 * Revision theo ô khi phục hồi: cần các ô của lệnh TRƯỚC khi áp — tính lại bằng cách gọi cmdCells trên trạng thái trước tick.
 * (FactoryRoom.replay áp cả tick một lượt; hàm này dùng cho phục hồi chính xác: tính ô trước khi enqueue.)
 */
export function replayTick(room, rec) {
    if (rec.T <= room.sim.tick)
        throw new Error(`replay: tick ${rec.T} ≤ ${room.sim.tick}`);
    while (room.sim.tick < rec.T - 1)
        room.sim.step();
    // ô của từng lệnh theo trạng thái ĐẦU tick (giống lúc chạy thật: cmdCells trước khi enqueue cả tick)
    const cells = rec.recs.map((r) => cmdCells(room.sim, r.c));
    room.replay(rec);
    rec.recs.forEach((r, i) => {
        if (r.n > 0)
            for (const c of cells[i])
                room.cellRev.set(c, r.r);
    });
}
// ───────────── nhật ký (dòng văn bản có CRC) ─────────────
/** dòng nhật ký: "<crc32 hex 8>\t<json>" — json = { T, recs } (tick có lệnh) | { W: T } (mốc) | { E: epoch } */
export function logLine(o) {
    const j = JSON.stringify(o);
    return `${crc32s(j).toString(16).padStart(8, "0")}\t${j}\n`;
}
/** đọc các dòng nhật ký hợp lệ; dừng ở dòng hỏng đầu tiên (cắt ngang khi sập) — trả số byte hợp lệ để cắt bỏ phần đuôi */
export function parseLog(text) {
    const items = [];
    let pos = 0;
    const enc = new TextEncoder();
    let bytes = 0;
    while (pos < text.length) {
        const nl = text.indexOf("\n", pos);
        if (nl < 0)
            return { items, validBytes: bytes, torn: true };
        const line = text.slice(pos, nl);
        const tab = line.indexOf("\t");
        const j = tab === 8 ? line.slice(9) : "";
        if (!j || crc32s(j).toString(16).padStart(8, "0") !== line.slice(0, 8))
            return { items, validBytes: bytes, torn: true };
        try {
            items.push(JSON.parse(j));
        }
        catch {
            return { items, validBytes: bytes, torn: true };
        }
        bytes += enc.encode(line).length + 1;
        pos = nl + 1;
    }
    return { items, validBytes: bytes, torn: false };
}
/** phục hồi phòng: ảnh chụp phòng + các dòng nhật ký sau nó → phòng ở tick đã chốt cuối cùng, epoch + 1 */
export function recoverRoom(snap, log) {
    const room = FactoryRoom.fromRoomBytes(snap);
    let wm = room.sim.tick;
    let epoch = room.epoch;
    for (const it of log) {
        if (typeof it.E === "number")
            epoch = Math.max(epoch, it.E);
        else if (typeof it.W === "number")
            wm = Math.max(wm, it.W);
        else if (typeof it.T === "number" && Array.isArray(it.recs)) {
            if (it.T <= room.sim.tick)
                continue;
            replayTick(room, it);
            wm = Math.max(wm, it.T);
        }
    }
    room.advanceTo(wm);
    room.epoch = epoch + 1;
    return room;
}
/** chấm LẠNH bố cục trên bản đồ màn (cùng grading.ts / levels.ts với client) — kết quả "chính thức" */
export function gradeLayout(level, mode, layout) {
    const spec = ALL_BY_ID[level] ?? LEVEL_BY_ID[level];
    if (!spec || !spec.n)
        return null;
    if (isLevel2(spec))
        return { rs: 2, mode, res: runContract(spec, layout, mode) };
    // bộ luật 1 (màn 1–3): dựng màn, đặt bố cục (kiểm như phòng), biến thể = lệnh param của màn, đo khởi động + cửa sổ
    const sim = makeSim(spec);
    let dropped = 0;
    let belts = 0;
    for (const c of layout) {
        const s = sanitizeCmd(spec, sim.W, sim.H, c);
        if ("err" in s || s.c.k === "batch") {
            dropped++;
            continue;
        }
        // băng MỚI (ô đang trống — không tính băng dựng sẵn được xoay) cho tiêu chí sao 3 của màn 1
        const fresh = s.c.k === "place" && s.c.kind === KIND.BELT && sim.entAt(s.c.x, s.c.y) < 0;
        if (!sim.setup(s.c).ok) {
            dropped++;
            continue;
        }
        if (fresh)
            belts++;
    }
    const variant = mode === "variant" && !!spec.variant;
    if (variant)
        for (const c of spec.variant.cmds)
            sim.setup(c);
    const m = measureNow(sim, spec.warm, spec.win);
    return { rs: 1, mode: variant ? "variant" : "main", m, v: judge(spec, m, { variant, newBelts: belts }), dropped };
}
/** bố cục gửi kèm yêu cầu chấm của người chơi solo: chuỗi bản thiết kế + gốc */
export function layoutFromBlueprint(s, x, y) {
    const d = decodeBlueprint(s);
    if (!d.ok || !isInt(x, 0, 4095) || !isInt(y, 0, 4095))
        return null;
    return blueprintCommands(d.bp, x, y);
}
// ───────────── tiện ích dây (base64 của ảnh chụp) ─────────────
export const stateToWire = (b) => b64url(b);
export const stateFromWire = (s) => (typeof s === "string" && s.length < 8 * 1024 * 1024 ? unb64url(s) : null);
