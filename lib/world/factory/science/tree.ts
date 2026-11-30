/**
 * A3 · Cây công nghệ đa ngành dạng DỮ LIỆU (RESEARCH_SCIENCE_CODEX.md §4): 144 nút = 6 kỷ × 8 nhánh × 3 nút (a → b → c).
 *  • Cạnh: a → b → c cùng hàng; a của kỷ k ≥ II nhận cạnh từ b cùng nhánh kỷ k − 1; cộng các cạnh bổ sung (bảng §4).
 *    Tiên quyết ghép AND.
 *  • Cửa vào kỷ: số Hồ sơ A–E (vật phẩm vật lý theo Sandbox) — II: 12 A · III: 24 A + 16 B · IV: 32 B + 24 C · V: 48 C + 32 D · VI: 64 D + 48 E.
 *  • Mở nút: (1) bằng NHIỆM VỤ (bằng chứng đo — quests.ts) hoặc (2) bằng NGHIÊN CỨU tốn điểm nghiên cứu + thời gian chạy xưởng
 *    + kiện hàng giao tới bến (vật tư) — progress.ts. Giáo viên có thể cấp mọi nút.
 * Thuần dữ liệu + hàm thuần (test, giao diện, máy chủ dùng chung).
 */
import type { L2 } from "../defs";
import type { Branch } from "./model";

export type Dossier = "A" | "B" | "C" | "D" | "E";
export interface TechNode {
  id: string;
  branch: Branch;
  era: number;
  slot: "a" | "b" | "c";
  name: L2;
  /** tiên quyết (AND) */
  req: string[];
  /** giá nghiên cứu: điểm nghiên cứu, giây chạy xưởng, kiện giao tới bến */
  cost: { rp: number; secs: number; items: number };
}

export const BRANCHES: { id: Branch; name: L2; color: string }[] = [
  { id: "M", name: { vi: "Toán", en: "Mathematics" }, color: "#7fd6ff" },
  { id: "P", name: { vi: "Vật lý", en: "Physics" }, color: "#ffb35c" },
  { id: "C", name: { vi: "Hoá học", en: "Chemistry" }, color: "#5ce0a4" },
  { id: "B", name: { vi: "Sinh học", en: "Biology" }, color: "#9be06a" },
  { id: "E", name: { vi: "Khoa học Trái Đất", en: "Earth science" }, color: "#d9b26a" },
  { id: "A", name: { vi: "Thiên văn & không gian", en: "Astronomy & space" }, color: "#b48cf0" },
  { id: "I", name: { vi: "Tin học", en: "Informatics" }, color: "#ff7a9a" },
  { id: "O", name: { vi: "Kinh tế & vận trù", en: "Economics & OR" }, color: "#ecd7a9" },
];

export const ERAS: { n: number; name: L2; gate: Partial<Record<Dossier, number>> }[] = [
  { n: 1, name: { vi: "I · Nối mạch", en: "I · Wiring Up" }, gate: {} },
  { n: 2, name: { vi: "II · Phân dòng", en: "II · Splitting Flows" }, gate: { A: 12 } },
  { n: 3, name: { vi: "III · Liên kết", en: "III · Linking" }, gate: { A: 24, B: 16 } },
  { n: 4, name: { vi: "IV · Dự phòng", en: "IV · Redundancy" }, gate: { B: 32, C: 24 } },
  { n: 5, name: { vi: "V · Điều phối", en: "V · Coordination" }, gate: { C: 48, D: 32 } },
  { n: 6, name: { vi: "VI · Kiểm chứng", en: "VI · Verification" }, gate: { D: 64, E: 48 } },
];

/** tên nút: kỷ → nhánh → [a, b, c] × [vi, en] */
const NAMES: Record<number, Record<Branch, [string, string][]>> = {
  1: {
    M: [["Đổi đơn vị", "Unit conversion"], ["Thước băng", "Belt gauge"], ["Nhịp mẻ", "Batch rhythm"]],
    P: [["Đo chuyển động", "Measuring motion"], ["Công cơ", "Mechanical work"], ["Nhiệt kế", "Thermometer"]],
    C: [["Thẻ cấu tử", "Component tags"], ["Cân mẻ", "Batch scale"], ["Kính nồng độ", "Concentration glass"]],
    B: [["Ô sinh cảnh", "Habitat plot"], ["Đếm quần thể", "Population count"], ["Nhật ký mẻ sống", "Living-batch log"]],
    E: [["Bản đồ cao độ", "Elevation map"], ["Cọc nước", "Water gauge"], ["Nhật ký gió", "Wind log"]],
    A: [["Đồng hồ trời", "Sky clock"], ["Bản đồ thiên cầu", "Star chart"], ["Trạm đo bóng", "Shadow station"]],
    I: [["Cờ nhị phân", "Binary flags"], ["Bộ lọc mã", "Code filter"], ["Vết sự kiện", "Event trace"]],
    O: [["Sổ giá", "Price ledger"], ["Kho FIFO", "FIFO store"], ["Thẻ giao hàng", "Delivery card"]],
  },
  2: {
    M: [["Bội nhịp", "Common rhythm"], ["Đồ thị tích luỹ", "Cumulative plot"], ["Sai số cảm biến", "Sensor error"]],
    P: [["Palăng", "Hoist"], ["Guồng", "Water wheel"], ["Chia watt", "Watt sharing"]],
    C: [["Phối liệu giới hạn", "Limiting batching"], ["Tách đồng phẩm", "Co-product split"], ["Tái chế mảnh", "Shard recycling"]],
    B: [["Mẻ lên men", "Fermentation batch"], ["Lai một locus", "One-locus cross"], ["Chuỗi thức ăn", "Food chain"]],
    E: [["Lõi khoan", "Drill core"], ["Đo phẩm cấp", "Grade assay"], ["Lịch cảng", "Port calendar"]],
    A: [["Đĩa định hướng", "Orientation disc"], ["Trạm bức xạ", "Radiation station"], ["Lịch chiếu sáng", "Light calendar"]],
    I: [["Cổng logic", "Logic gate"], ["Timer", "Timer"], ["Bộ đếm", "Counter"]],
    O: [["Giá vốn", "Unit cost"], ["Lô đặt hàng", "Order lot"], ["Vé bến", "Dock ticket"]],
  },
  3: {
    M: [["Đồ thị mạng", "Network graph"], ["Lát cắt", "Cuts"], ["Dư lượng khớp mô hình", "Model-fit residuals"]],
    P: [["Áo nhiệt", "Heat jacket"], ["Bầu khí", "Gas bulb"], ["Ống trở", "Resistance pipe"]],
    C: [["Phản ứng thuận", "Forward reaction"], ["Cân bằng động", "Dynamic equilibrium"], ["Xúc tác", "Catalysis"]],
    B: [["Bể tăng trưởng", "Growth tank"], ["Cột enzyme", "Enzyme column"], ["Mạng sinh cảnh", "Habitat network"]],
    E: [["Pha triều", "Tide phase"], ["Tuyển quặng", "Ore dressing"], ["Bản đồ độ tin cậy", "Confidence map"]],
    A: [["Vòng tròn Kepler", "Kepler circle"], ["Xung quỹ đạo", "Orbital burn"], ["Đo phổ và công suất", "Spectrum & power"]],
    I: [["Máy trạng thái", "State machine"], ["Liên động", "Interlock"], ["Khoá đường ray", "Track lock"]],
    O: [["Tồn và độ trễ", "Stock & delay"], ["Giá biên", "Marginal price"], ["Đồ thị vận tải", "Transport graph"]],
  },
  4: {
    M: [["Sai phân", "Finite differences"], ["Sai số bước", "Step error"], ["Ước lượng tham số", "Parameter estimation"]],
    P: [["Mạch RC", "RC circuit"], ["Thấu kính", "Lenses"], ["Cộng hưởng", "Resonance"]],
    C: [["Ô điện hoá", "Electrochemical cell"], ["Dây polymer", "Polymer chain"], ["Nhiệt phản ứng", "Reaction heat"]],
    B: [["Bioreactor", "Bioreactor"], ["Dịch sâu hư cấu", "Fictional blight"], ["Quần xã theo ô", "Plot communities"]],
    E: [["Khí tượng ô", "Cell weather"], ["Hiệu chuẩn dự báo", "Forecast calibration"], ["Cửa ngập", "Flood gate"]],
    A: [["Ngân sách delta-v", "Delta-v budget"], ["Hohmann", "Hohmann transfer"], ["Cửa sổ pha", "Phase window"]],
    I: [["DSL điều khiển", "Control DSL"], ["PID", "PID"], ["Lập lịch tác vụ", "Task scheduling"]],
    O: [["Quy hoạch tuyến tính", "Linear programming"], ["Dòng chi phí nhỏ", "Min-cost flow"], ["Chứng nhận cận", "Bound certificates"]],
  },
  5: {
    M: [["Cân bằng ma trận", "Matrix balance"], ["Xác suất có điều kiện", "Conditional probability"], ["Nhận dạng mô hình", "System identification"]],
    P: [["Động cơ từ", "Magnetic motor"], ["Đổi pha", "Phase change"], ["Mạng áp suất–nhiệt", "Pressure–heat network"]],
    C: [["Mạng phản ứng", "Reaction network"], ["Cân bằng nhiều pha", "Multiphase equilibrium"], ["Vật liệu vòng kín", "Closed-loop materials"]],
    B: [["Chemostat", "Chemostat"], ["Di truyền nhiều locus", "Multi-locus genetics"], ["Phân mảnh sinh cảnh", "Habitat fragmentation"]],
    E: [["Dòng lưu vực", "Catchment flow"], ["Điều độ bão", "Storm dispatch"], ["Dự trữ mỏ", "Ore reserves"]],
    A: [["Ghép tầng", "Staging"], ["Gặp và ghép trạm", "Rendezvous & docking"], ["Trạm Kinh Tuyến", "Meridian Station"]],
    I: [["Mạng thông điệp", "Message network"], ["Điều độ liên vùng", "Inter-region dispatch"], ["Kiểm chứng bất biến", "Invariant checking"]],
    O: [["Quy hoạch nguyên", "Integer programming"], ["Giá ngoại tác", "Externality pricing"], ["Biên Pareto", "Pareto frontier"]],
  },
  6: {
    M: [["Thiết kế thí nghiệm", "Design of experiments"], ["Độ nhạy", "Sensitivity"], ["Lượng hoá bất định", "Uncertainty quantification"]],
    P: [["Hiệu chuẩn liên miền", "Cross-domain calibration"], ["Bảo toàn lưới", "Conservative grids"], ["Mô hình tín hiệu ghép", "Coupled signal models"]],
    C: [["Suy tham số động học", "Kinetic inference"], ["Điều khiển phản ứng", "Reaction control"], ["Thiết kế quy trình", "Process design"]],
    B: [["Cá thể ↔ ODE", "Agents ↔ ODE"], ["Sinh cảnh khép vòng", "Closed-loop habitat"], ["Đánh giá độ bền", "Robustness review"]],
    E: [["Kịch bản khí hậu", "Climate scenarios"], ["Giá trị thông tin", "Value of information"], ["Phục hồi lưu vực", "Catchment restoration"]],
    A: [["Nguyệt trạm Viễn Tiêu", "Far-Beacon Moon Base"], ["Vận tải cận nguyệt", "Cislunar logistics"], ["Đài khảo sát", "Survey observatory"]],
    I: [["Bộ kiểm vết chạy", "Trace checker"], ["Tác nhân headless", "Headless agents"], ["Kiểm chứng bộ điều khiển", "Controller verification"]],
    O: [["Tối ưu vững", "Robust optimisation"], ["Hợp đồng mạng", "Network contracts"], ["Đánh giá ngoài mẫu", "Out-of-sample review"]],
  },
};

/** cạnh bổ sung (đích ← nguồn), bảng §4 */
const EXTRA: Record<string, string[]> = {
  // II
  M2a: ["O1b"],
  P2c: ["M1b"],
  C2a: ["M1a"],
  B2a: ["C1b", "P1c"],
  E2c: ["E1b", "O1c"],
  A2b: ["P1b"],
  I2a: ["M1a"],
  O2c: ["I1c"],
  // III
  M3b: ["O2c"],
  P3a: ["P2c"],
  P3b: ["C2a"],
  C3b: ["M2b"],
  B3a: ["B2a", "M2b"],
  E3a: ["A2c", "E2c"],
  E3b: ["C2b"],
  A3a: ["A2b", "M2a"],
  I3a: ["O2c"],
  O3c: ["E2c"],
  // IV
  P4a: ["I2c", "M3c"],
  P4c: ["I2b", "M3c"],
  C4a: ["P2c", "C3a"],
  C4b: ["C3a"],
  B4a: ["P3a", "C3a", "B3b"],
  B4b: ["B3c", "M3c"],
  E4a: ["P3b", "P3c"],
  E4c: ["E3a", "P3c"],
  A4a: ["C2a", "P2b"],
  A4b: ["A3a", "A3b"],
  I4a: ["I3b"],
  I4b: ["P3a"],
  O4a: ["M3b"],
  O4b: ["O3c", "M3b"],
  // V
  P5c: ["E4c", "C4c"],
  C5b: ["P3a", "C4c"],
  B5a: ["I4b", "P3c"],
  E5b: ["O4b", "E4b"],
  A5b: ["I4c", "A4c"],
  A5c: ["P4b", "A4c", "O4b"],
  I5b: ["A4c", "O4a"],
  O5a: ["I4c"],
  // VI
  P6b: ["C5a", "E5a"],
  C6c: ["O5c", "P5c"],
  B6b: ["P5c", "C5c"],
  E6c: ["B5c", "O5b"],
  A6a: ["A5c", "P5c", "B5a", "I5b", "O5a"],
  A6b: ["A5b", "E5b"],
  I6b: ["M5b", "I5c"],
  O6a: ["M5b", "O5a"],
};

/** giá nghiên cứu theo kỷ (điểm nghiên cứu, giây chạy xưởng, kiện giao) — nút c đắt hơn 50 % */
const ERA_COST = [
  { rp: 2, secs: 30, items: 10 },
  { rp: 4, secs: 60, items: 30 },
  { rp: 6, secs: 120, items: 60 },
  { rp: 10, secs: 240, items: 120 },
  { rp: 16, secs: 480, items: 240 },
  { rp: 24, secs: 900, items: 480 },
];

function build(): TechNode[] {
  const out: TechNode[] = [];
  const order: Branch[] = ["M", "P", "C", "B", "E", "A", "I", "O"];
  for (let era = 1; era <= 6; era++)
    for (const br of order) {
      const names = NAMES[era][br];
      (["a", "b", "c"] as const).forEach((slot, i) => {
        const id = `${br}${era}${slot}`;
        const req: string[] = [];
        if (slot === "b") req.push(`${br}${era}a`);
        if (slot === "c") req.push(`${br}${era}b`);
        if (slot === "a" && era > 1) req.push(`${br}${era - 1}b`);
        for (const r of EXTRA[id] ?? []) if (!req.includes(r)) req.push(r);
        const base = ERA_COST[era - 1];
        const k = slot === "c" ? 1.5 : 1;
        out.push({
          id,
          branch: br,
          era,
          slot,
          name: { vi: names[i][0], en: names[i][1] },
          req,
          cost: { rp: Math.round(base.rp * k), secs: Math.round(base.secs * k), items: Math.round(base.items * k) },
        });
      });
    }
  return out;
}

export const TECH: readonly TechNode[] = build();
export const TECH_BY_ID: ReadonlyMap<string, TechNode> = new Map(TECH.map((n) => [n.id, n]));

/** kiểm đồ thị: đủ 144 nút, mọi tiên quyết có thật, chỉ trỏ về kỷ trước hoặc cùng hàng nút trước (không chu trình) */
export function checkTree(): string[] {
  const errs: string[] = [];
  if (TECH.length !== 144) errs.push(`số nút ${TECH.length} ≠ 144`);
  const rank = (n: TechNode) => n.era * 10 + "abc".indexOf(n.slot);
  for (const n of TECH)
    for (const r of n.req) {
      const p = TECH_BY_ID.get(r);
      if (!p) errs.push(`${n.id} ← ${r}: không có`);
      else if (!(p.era < n.era || (p.era === n.era && p.branch === n.branch && rank(p) < rank(n)))) errs.push(`${n.id} ← ${r}: cạnh không hướng về trước`);
    }
  return errs;
}

/** kỷ đã vào được với số Hồ sơ đang có */
export function eraOpen(era: number, dossiers: Partial<Record<Dossier, number>>): boolean {
  const g = ERAS[era - 1]?.gate ?? {};
  return (Object.keys(g) as Dossier[]).every((k) => (dossiers[k] ?? 0) >= (g[k] ?? 0));
}

/** nút sẵn sàng nghiên cứu: chưa có, đủ tiên quyết, kỷ đã mở */
export function available(id: string, done: ReadonlySet<string>, dossiers: Partial<Record<Dossier, number>>): boolean {
  const n = TECH_BY_ID.get(id);
  if (!n || done.has(id)) return false;
  return eraOpen(n.era, dossiers) && n.req.every((r) => done.has(r));
}

/** tiên quyết còn thiếu (ghim đúng cạnh đang cản) */
export function missing(id: string, done: ReadonlySet<string>): string[] {
  return (TECH_BY_ID.get(id)?.req ?? []).filter((r) => !done.has(r));
}
