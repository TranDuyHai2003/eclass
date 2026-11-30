/**
 * A3 · Hộp kính — các máy VẬT LÝ chạy trên bàn thử (RESEARCH_SCIENCE_CODEX.md §5.2). Mỗi máy = một ModelDef + một kernel số nguyên.
 * Số liệu vật lý thật, nguồn ghi trong `sources`; giả định / miền hiệu lực ghi trong `assumptions` (§10 "Nhãn khoa học").
 *
 *  P2a Palăng (ròng rọc)       — cân lực F = mg/(nη), công nâng mgh, hiệu suất đo = Ethế / Evào
 *  P2b Guồng Máng              — P = η ρ g q H, đường hiệu suất có miền
 *  P3a Áo nhiệt Hạ Lò          — hai nút nhiệt, q = G ΔT h, bảo toàn năng lượng (sổ mJ), chống mất ổn định Euler bằng bước con
 *  P3b Bầu khí                 — pV = nRT, nén đoạn nhiệt T V^(γ−1) rồi ổn nhiệt với bể
 *  P3c Bơm và ống trở          — Poiseuille q = π r⁴ Δp / (8 µ L), Reynolds kiểm dòng tầng, sổ thể tích hai bể
 *  P4a Mạch RC                 — Euler bước h/k, so nghiệm liên tục (tham chiếu ngoài kernel)
 *  P4b Cụm kính Tiêu Tuyến     — thấu kính mỏng 1/f = 1/dₒ + 1/dᵢ, độ nhoè trên cảm biến theo tam giác đồng dạng
 *  P4c Hộp cộng hưởng          — dây hai đầu cố định fₙ = n v / 2L, v = √(T/µ); đường đáp ứng cưỡng bức có cản (Q) khi quét tần số
 * (P2c Tủ chia điện là công cụ đo gắn lên lưới điện THẬT của lõi — xem instruments.ts.)
 */
import type { L2 } from "../../defs";
import { G_MM, PI_DEN, PI_NUM, RHO_WATER, R_MJ, T_ROOM_MK, carryDiv, clampI, floorDiv, fmtNum, isqrt, mulDiv } from "../units";
import { ixMap, type ModelDef, type VarDef } from "../model";

const L = (vi: string, en: string): L2 => ({ vi, en });
const f = fmtNum;
const P = (key: string, sym: string, vi: string, en: string, unit: string, scale: number, dflt: number, min?: number, max?: number, step?: number, who: VarDef["who"] = "player", off?: number): VarDef => ({
  key,
  sym,
  name: L(vi, en),
  unit,
  scale,
  off,
  role: "param",
  dflt,
  min,
  max,
  step,
  who,
});
const S = (key: string, sym: string, vi: string, en: string, unit: string, scale: number, role: "state" | "out" = "out", off?: number, dflt = 0): VarDef => ({
  key,
  sym,
  name: L(vi, en),
  unit,
  scale,
  off,
  role,
  dflt,
});
const C = (key: string): VarDef => ({ key, sym: "", name: L("phần dư", "remainder"), unit: "", scale: 1, role: "carry", dflt: 0 });

// ═════════════ P3a · Áo nhiệt Hạ Lò (hai nút nhiệt) ═════════════

const HV = ["C1", "C2", "G", "Ga", "P1", "T10", "T20", "U1", "U2", "T1", "T2", "q", "Q", "Qa", "Ein", "nsub", "cq", "ca", "ch"] as const;
const H = ixMap(HV);
/** năng lượng nút = C·T (J/K × mK = mJ) — lưu U chính xác, T = ⌊U / C⌋ */
export const heatTwoNode: ModelDef = {
  id: "heat.twoNode@1",
  node: "P3a",
  branch: "P",
  name: L("Áo nhiệt Hạ Lò", "Kiln-Drop Heat Jacket"),
  blurb: L("Nối hai bình qua một áo dẫn nhiệt: bình nóng nguội đi, bình lạnh ấm lên.", "Links two vessels through a conducting jacket: the hot one cools, the cold one warms."),
  attach: "lab",
  vars: [
    P("C1", "C₁", "Nhiệt dung bình 1", "Heat capacity, vessel 1", "J/K", 1, 1000, 10, 100000, 10, "fixture"),
    P("C2", "C₂", "Nhiệt dung bình 2", "Heat capacity, vessel 2", "J/K", 1, 1000, 10, 100000, 10, "fixture"),
    P("G", "G", "Độ dẫn nhiệt của áo", "Jacket conductance", "W/K", 1000, 100000, 0, 2000000, 5000),
    P("Ga", "Gₐ", "Rò ra không khí (bình 1)", "Leak to room air (vessel 1)", "W/K", 1000, 0, 0, 200000, 1000),
    P("P1", "P₁", "Bếp nung bình 1", "Heater on vessel 1", "W", 1000, 0, 0, 2000000, 10000),
    P("T10", "T₁(0)", "Nhiệt độ đầu bình 1", "Start temperature, vessel 1", "°C", 1000, 293150, 173150, 773150, 1000, "fixture", -273.15),
    P("T20", "T₂(0)", "Nhiệt độ đầu bình 2", "Start temperature, vessel 2", "°C", 1000, 313150, 173150, 773150, 1000, "fixture", -273.15),
    S("U1", "U₁", "Năng lượng bình 1", "Energy, vessel 1", "J", 1000, "state"),
    S("U2", "U₂", "Năng lượng bình 2", "Energy, vessel 2", "J", 1000, "state"),
    S("T1", "T₁", "Nhiệt độ bình 1", "Temperature, vessel 1", "°C", 1000, "out", -273.15),
    S("T2", "T₂", "Nhiệt độ bình 2", "Temperature, vessel 2", "°C", 1000, "out", -273.15),
    S("q", "q", "Nhiệt qua áo tick vừa rồi (2 → 1)", "Heat through jacket last tick (2 → 1)", "J", 1000),
    S("Q", "Q", "Tổng nhiệt qua áo", "Total heat through jacket", "J", 1000, "state"),
    S("Qa", "Qₐ", "Tổng nhiệt rò ra không khí", "Total heat leaked to air", "J", 1000, "state"),
    S("Ein", "E_bếp", "Năng lượng bếp đã cấp", "Heater energy supplied", "J", 1000, "state"),
    S("nsub", "k", "Số bước con mỗi tick", "Sub-steps per tick", "", 1),
    C("cq"),
    C("ca"),
    C("ch"),
  ],
  kernel: {
    init(v) {
      // lần đầu: nạp nhiệt độ đầu thành năng lượng; đổi tham số sau đó không đổi năng lượng đang có (giao dịch ở biên tick)
      if (v[H.U1] === 0 && v[H.U2] === 0) {
        v[H.U1] = v[H.C1] * v[H.T10];
        v[H.U2] = v[H.C2] * v[H.T20];
      }
      // ổn định Euler: h·(G/C₁ + G/C₂ + Gₐ/C₁)/k ≤ 1 (G mW/K, C J/K → 1/s = G/(1000 C); h = 1/20 s)
      const num = v[H.G] * v[H.C2] + v[H.G] * v[H.C1] + v[H.Ga] * v[H.C2];
      v[H.nsub] = Math.max(1, Math.ceil(num / (20000 * v[H.C1] * v[H.C2])));
      v[H.T1] = floorDiv(v[H.U1], v[H.C1]);
      v[H.T2] = floorDiv(v[H.U2], v[H.C2]);
    },
    step(v) {
      const k = v[H.nsub];
      const den = 20000 * k;
      let qt = 0;
      for (let i = 0; i < k; i++) {
        const T1 = floorDiv(v[H.U1], v[H.C1]);
        const T2 = floorDiv(v[H.U2], v[H.C2]);
        // G (mW/K) · ΔT (mK) = µW; × 1/(20k) s → µJ/(20k) → mJ: chia 1000·20·k
        let q: number;
        [q, v[H.cq]] = carryDiv([v[H.G], T2 - T1], den, v[H.cq]);
        v[H.U1] += q;
        v[H.U2] -= q;
        qt += q;
        if (v[H.Ga]) {
          let qa: number;
          [qa, v[H.ca]] = carryDiv([v[H.Ga], T1 - T_ROOM_MK], den, v[H.ca]);
          v[H.U1] -= qa;
          v[H.Qa] += qa;
        }
        if (v[H.P1]) {
          let e: number;
          [e, v[H.ch]] = carryDiv(v[H.P1], 20 * k, v[H.ch]);
          v[H.U1] += e;
          v[H.Ein] += e;
        }
      }
      v[H.q] = qt;
      v[H.Q] += qt;
      v[H.T1] = floorDiv(v[H.U1], v[H.C1]);
      v[H.T2] = floorDiv(v[H.U2], v[H.C2]);
    },
  },
  channels: ["T1", "T2", "q"],
  parts: [
    { id: "v1", name: L("Bình 1", "Vessel 1"), vars: ["C1", "T1", "U1"] },
    { id: "jacket", name: L("Áo dẫn nhiệt", "Conducting jacket"), vars: ["G", "q", "Q"], hot: "q" },
    { id: "v2", name: L("Bình 2", "Vessel 2"), vars: ["C2", "T2", "U2"] },
    { id: "leak", name: L("Vỏ rò ra không khí", "Leaky shell"), vars: ["Ga", "Qa"], hot: "Ga" },
    { id: "heater", name: L("Bếp nung", "Heater"), vars: ["P1", "Ein"], hot: "P1" },
  ],
  eqs: [
    {
      id: "flux",
      words: L("Nhiệt đi từ bình nóng sang bình lạnh, càng chênh nhiệt càng đi nhanh.", "Heat flows from hot to cold — the bigger the gap, the faster."),
      num: (g, lang) => `q = G·ΔT·h = ${f(g("G"), lang)} W/K × ${f(g("T2") - g("T1"), lang)} K × 0,05 s = ${f(g("G") * (g("T2") - g("T1")) * 0.05, lang)} J`,
      full: "C₁ dT₁/dt = G (T₂ − T₁) − Gₐ (T₁ − Tₐ) + P₁ ;  C₂ dT₂/dt = G (T₁ − T₂)",
      applies: L("Mỗi bình trộn đều (một nhiệt độ), G không đổi theo nhiệt độ, bước Euler h = 0,05 s chia k bước con.", "Each vessel well mixed (one temperature), G constant, Euler step h = 0.05 s split into k sub-steps."),
    },
    {
      id: "store",
      words: L("Cùng một lượng nhiệt làm bình nhỏ nóng lên nhiều hơn bình lớn.", "The same heat warms a small vessel more than a big one."),
      num: (g, lang) => `ΔT₁ = q / C₁ = ${f(g("q"), lang)} J / ${f(g("C1"), lang)} J/K = ${f(g("q") / g("C1"), lang)} K`,
      full: "Q = C ΔT ,  C = m c_p",
      applies: L("Nhiệt dung không đổi trong dải nhiệt đang xét (không đổi pha).", "Constant heat capacity in the range (no phase change)."),
    },
    {
      id: "eq",
      words: L("Không rò, không bếp: hai bình tiến tới cùng nhiệt độ cân bằng.", "No leak, no heater: both vessels approach one shared temperature."),
      num: (g, lang) => `T* = (C₁T₁ + C₂T₂)/(C₁ + C₂) = ${f((g("C1") * g("T1") + g("C2") * g("T2")) / (g("C1") + g("C2")), lang)} °C`,
      full: "T* = (C₁ T₁(0) + C₂ T₂(0)) / (C₁ + C₂) ;  ổn định Euler: h·Σⱼ Gᵢⱼ / Cᵢ ≤ 1",
      applies: L("Hệ kín (Gₐ = 0, P₁ = 0).", "Closed system (Gₐ = 0, P₁ = 0)."),
    },
  ],
  assumptions: [
    L("Mô hình nút: mỗi bình một nhiệt độ (trộn đều).", "Lumped nodes: one temperature per vessel (well mixed)."),
    L("Euler hiện, bước con tự tăng khi h·G/C > 1 để không dao động.", "Explicit Euler; sub-steps added automatically when h·G/C > 1 so it never oscillates."),
    L("Số học nguyên: năng lượng mJ, nhiệt độ mK, phần dư mang sang tick sau.", "Integer arithmetic: energy in mJ, temperature in mK, remainders carried."),
  ],
  invariants: [L("U₁ + U₂ + Qₐ − E_bếp không đổi (tới từng mJ).", "U₁ + U₂ + Qₐ − E_heater stays constant (to the mJ).")],
  sources: [
    { t: "OpenStax, University Physics Vol. 2, §1.6 Mechanisms of Heat Transfer (conduction)", url: "https://openstax.org/books/university-physics-volume-2/pages/1-6-mechanisms-of-heat-transfer" },
    { t: "Incropera et al., Fundamentals of Heat and Mass Transfer — lumped capacitance method (Ch. 5)" },
  ],
  uses: L("Tái dùng nhiệt thải, chọn áo / cách nhiệt, đặt cảm biến; nối sang Hoá (nhiệt phản ứng) và Sinh (áo nhiệt bioreactor).", "Reuse waste heat, choose jacket / insulation, place sensors; links to Chemistry (reaction heat) and Biology (bioreactor jacket)."),
  links: ["C", "B", "M"],
  rated: { key: "q", ticks: 1, label: L("Áo tiêu chuẩn: 100 J ở tick đầu khi chênh 20 K", "Standard jacket: 100 J on the first tick at a 20 K gap") },
};

// ═════════════ P3b · Bầu khí ═════════════

const GV = ["n", "Vt", "vs", "Tb", "kb", "gm1", "V0", "T0", "V", "T", "p", "cV", "cT", "cR"] as const;
const GX = ixMap(GV);
export const gasBulb: ModelDef = {
  id: "gas.bulb@1",
  node: "P3b",
  branch: "P",
  name: L("Bầu khí", "Gas Bulb"),
  blurb: L("Giữ một lượng khí sau pít-tông và báo áp suất tuyệt đối.", "Holds a fixed amount of gas behind a piston and reports absolute pressure."),
  attach: "lab",
  vars: [
    P("n", "n", "Lượng khí", "Amount of gas", "mol", 1000, 10000, 100, 100000, 100, "fixture"),
    P("Vt", "V_đích", "Thể tích đặt (pít-tông)", "Set volume (piston)", "L", 1000, 100000, 10000, 400000, 10000),
    P("vs", "u", "Tốc độ pít-tông", "Piston speed", "L/s", 1000, 20000, 1000, 100000, 1000),
    P("Tb", "T_bể", "Nhiệt độ bể ổn nhiệt", "Bath temperature", "K", 1000, 300000, 250000, 400000, 1000),
    P("kb", "κ", "Độ ghép bể (‰ mỗi tick)", "Bath coupling (‰ per tick)", "‰", 1, 50, 0, 1000, 10),
    P("gm1", "γ − 1", "γ − 1 (khí hai nguyên tử)", "γ − 1 (diatomic gas)", "", 1000, 400, 400, 400, 0, "const"),
    P("V0", "V(0)", "Thể tích đầu", "Start volume", "L", 1000, 100000, 10000, 400000, 10000, "fixture"),
    P("T0", "T(0)", "Nhiệt độ đầu", "Start temperature", "K", 1000, 300000, 250000, 400000, 1000, "fixture"),
    S("V", "V", "Thể tích", "Volume", "L", 1000, "state"),
    S("T", "T", "Nhiệt độ khí", "Gas temperature", "K", 1000, "state"),
    S("p", "p", "Áp suất tuyệt đối", "Absolute pressure", "Pa", 1),
    C("cV"),
    C("cT"),
    C("cR"),
  ],
  kernel: {
    init(v) {
      if (v[GX.V] === 0) {
        v[GX.V] = v[GX.V0];
        v[GX.T] = v[GX.T0];
      }
      v[GX.p] = pressure(v);
    },
    step(v) {
      // pít-tông tiến về thể tích đặt với tốc độ u (mL/s → mL/tick có phần dư)
      const want = v[GX.Vt] - v[GX.V];
      let dV = 0;
      if (want !== 0) {
        let lim: number;
        [lim, v[GX.cV]] = carryDiv(v[GX.vs], 20, v[GX.cV]);
        dV = clampI(want, -lim, lim);
      }
      if (dV) {
        // nén / giãn đoạn nhiệt thuận nghịch: dT = −(γ − 1)·T·dV / V
        let dT: number;
        [dT, v[GX.cT]] = carryDiv([-v[GX.gm1] * v[GX.T], dV], 1000 * v[GX.V], v[GX.cT]);
        v[GX.T] += dT;
        v[GX.V] += dV;
      }
      // ổn nhiệt với bể: T += κ (T_bể − T)
      let r: number;
      [r, v[GX.cR]] = carryDiv([v[GX.Tb] - v[GX.T], v[GX.kb]], 1000, v[GX.cR]);
      v[GX.T] += r;
      v[GX.p] = pressure(v);
    },
  },
  channels: ["p", "T", "V"],
  parts: [
    { id: "piston", name: L("Pít-tông", "Piston"), vars: ["V", "Vt", "vs"] },
    { id: "gas", name: L("Khối khí", "Gas"), vars: ["n", "T", "p"] },
    { id: "bath", name: L("Bể ổn nhiệt", "Thermal bath"), vars: ["Tb", "kb"], hot: "kb" },
    { id: "gauge", name: L("Áp kế", "Pressure gauge"), vars: ["p"] },
  ],
  eqs: [
    {
      id: "boyle",
      words: L("Giữ nguyên lượng khí và nhiệt độ: thể tích gấp đôi thì áp suất còn một nửa.", "Same gas, same temperature: double the volume, half the pressure."),
      num: (g, lang) => `p·V = ${f(g("p"), lang)} Pa × ${f(g("V") / 1000, lang)} m³ = ${f((g("p") * g("V")) / 1000, lang)} J`,
      full: "p V = const  (n, T không đổi)",
      applies: L("Đọc SAU khi ổn nhiệt (T = T_bể).", "Read AFTER the gas has settled (T = T_bath)."),
    },
    {
      id: "ideal",
      words: L("Áp suất tăng theo lượng khí và nhiệt độ, giảm theo thể tích.", "Pressure rises with amount and temperature, falls with volume."),
      num: (g, lang) => `p = nRT/V = ${f(g("n"), lang)} × 8,314 × ${f(g("T"), lang)} / ${f(g("V") / 1000, lang)} = ${f((g("n") * 8.314 * g("T")) / (g("V") / 1000), lang)} Pa`,
      full: "p V = n R T ,  R = 8,314 J/(mol·K)",
      applies: L("Khí lý tưởng: áp suất thấp tới vừa, xa điểm hoá lỏng.", "Ideal gas: low to moderate pressure, far from condensation."),
    },
    {
      id: "adiabatic",
      words: L("Nén nhanh làm khí nóng lên, rồi bể kéo nhiệt độ về lại.", "Fast compression heats the gas; the bath then pulls it back."),
      num: (g, lang) => `T V^(γ−1): ${f(g("T"), lang)} K × (${f(g("V"), lang)} L)^0,4`,
      full: "dT = −(γ − 1) T dV / V ;  dT/dt|bể = κ (T_bể − T)",
      applies: L("Nén thuận nghịch, γ = 1,4 (khí hai nguyên tử như N₂, O₂).", "Reversible compression, γ = 1.4 (diatomic gas such as N₂, O₂)."),
    },
  ],
  assumptions: [
    L("Khí lý tưởng trộn đều; R = 8,314 J/(mol·K) (CODATA 8,314462618, làm tròn 4 chữ số).", "Ideal, well-mixed gas; R = 8.314 J/(mol·K) (CODATA 8.314462618, 4 digits)."),
    L("Pít-tông không ma sát, không rò khí.", "Frictionless, leak-free piston."),
  ],
  invariants: [L("n không đổi (bình kín).", "n is constant (sealed).")],
  sources: [
    { t: "NIST CODATA 2018 — molar gas constant R", url: "https://physics.nist.gov/cgi-bin/cuu/Value?r" },
    { t: "OpenStax, University Physics Vol. 2, §2.1 Molecular Model of an Ideal Gas", url: "https://openstax.org/books/university-physics-volume-2/pages/2-1-molecular-model-of-an-ideal-gas" },
    { t: "OpenStax, University Physics Vol. 2, §3.7 Adiabatic Processes for an Ideal Gas", url: "https://openstax.org/books/university-physics-volume-2/pages/3-7-adiabatic-processes-for-an-ideal-gas" },
  ],
  uses: L("Tách thiếu khí khỏi đổi áp do thể tích / nhiệt; dự trữ khí cho trạm (nối Trái Đất, Không gian).", "Tell missing gas from pressure changes caused by volume / heat; gas reserves for stations (links Earth, Space)."),
  links: ["E", "A", "C"],
  rated: { key: "p", ticks: 1, label: L("Bầu tiêu chuẩn 10 mol · 0,1 m³ · 300 K", "Standard bulb 10 mol · 0.1 m³ · 300 K") },
};
/** p (Pa) = n (mmol) · T (mK) · R (mJ/(mol·K)) / (1000 · V (mL)) */
function pressure(v: number[]): number {
  return mulDiv(v[GX.n] * v[GX.T], R_MJ, 1000 * v[GX.V]);
}

// ═════════════ P3c · Bơm và ống trở (Poiseuille) ═════════════

const QV = ["r", "Lp", "mu", "dpp", "hyd", "A1", "A2", "V10", "V20", "V1", "V2", "dp", "q", "moved", "Re", "lam", "cq"] as const;
const QX = ixMap(QV);
export const pipePoiseuille: ModelDef = {
  id: "pipe.poiseuille@1",
  node: "P3c",
  branch: "P",
  name: L("Bơm và ống trở", "Pump & Resistance Pipe"),
  blurb: L("Bơm đẩy chất lỏng từ bể 1 sang bể 2 qua một ống tròn.", "Pumps liquid from tank 1 to tank 2 through a round pipe."),
  attach: "lab",
  vars: [
    P("r", "r", "Bán kính ống", "Pipe radius", "mm", 1000, 2000, 250, 10000, 250),
    P("Lp", "L", "Chiều dài ống", "Pipe length", "m", 1000, 1000, 100, 20000, 100),
    P("mu", "µ", "Độ nhớt", "Viscosity", "Pa·s", 1000000, 10000, 500, 1000000, 500, "fixture"),
    P("dpp", "Δp_bơm", "Chênh áp của bơm", "Pump pressure rise", "Pa", 1, 100, 0, 100000, 10),
    P("hyd", "ρgh?", "Tính cột nước hai bể (0/1)", "Include tank heads (0/1)", "", 1, 0, 0, 1, 1, "fixture"),
    P("A1", "A₁", "Đáy bể 1", "Tank 1 floor area", "cm²", 100, 10000, 100, 1000000, 100, "fixture"),
    P("A2", "A₂", "Đáy bể 2", "Tank 2 floor area", "cm²", 100, 10000, 100, 1000000, 100, "fixture"),
    P("V10", "V₁(0)", "Nước đầu bể 1", "Start volume, tank 1", "mL", 1000000, 1000000000, 0, 5000000000, 1000000, "fixture"),
    P("V20", "V₂(0)", "Nước đầu bể 2", "Start volume, tank 2", "mL", 1000000, 0, 0, 5000000000, 1000000, "fixture"),
    S("V1", "V₁", "Thể tích bể 1", "Tank 1 volume", "mL", 1000000, "state"),
    S("V2", "V₂", "Thể tích bể 2", "Tank 2 volume", "mL", 1000000, "state"),
    S("dp", "Δp", "Chênh áp qua ống", "Pressure drop along the pipe", "Pa", 1),
    S("q", "q", "Lưu lượng", "Flow rate", "mL/s", 1000000),
    S("moved", "ΣV", "Thể tích đã chuyển", "Volume moved", "mL", 1000000, "state"),
    S("Re", "Re", "Số Reynolds", "Reynolds number", "", 1),
    S("lam", "tầng?", "Trong miền dòng tầng (Re < 2000)", "Inside the laminar range (Re < 2000)", "", 1),
    C("cq"),
  ],
  kernel: {
    init(v) {
      if (v[QX.V1] === 0 && v[QX.V2] === 0 && v[QX.moved] === 0) {
        v[QX.V1] = v[QX.V10];
        v[QX.V2] = v[QX.V20];
      }
      flowNow(v);
    },
    step(v) {
      flowNow(v);
      let dV: number;
      [dV, v[QX.cq]] = carryDiv(v[QX.q], 20, v[QX.cq]);
      // không hút quá nước đang có (bể cạn → dòng dừng, sổ vẫn kín)
      if (dV > v[QX.V1]) dV = v[QX.V1];
      if (-dV > v[QX.V2]) dV = -v[QX.V2];
      v[QX.V1] -= dV;
      v[QX.V2] += dV;
      v[QX.moved] += dV;
    },
  },
  channels: ["q", "V1", "V2"],
  parts: [
    { id: "t1", name: L("Bể 1", "Tank 1"), vars: ["V1", "A1"] },
    { id: "pump", name: L("Bơm", "Pump"), vars: ["dpp"], hot: "dpp" },
    { id: "pipe", name: L("Ống tròn", "Round pipe"), vars: ["r", "Lp", "mu", "q", "Re"], hot: "q" },
    { id: "t2", name: L("Bể 2", "Tank 2"), vars: ["V2", "A2"] },
  ],
  eqs: [
    {
      id: "poiseuille",
      words: L("Ống to gấp đôi cho dòng gấp 16 lần — bán kính mũ bốn.", "Double the radius, sixteen times the flow — radius to the fourth power."),
      num: (g, lang) =>
        `q = π r⁴ Δp / (8 µ L) = π × (${f(g("r") / 1000, lang)} m)⁴ × ${f(g("dp"), lang)} Pa / (8 × ${f(g("mu"), lang)} Pa·s × ${f(g("Lp"), lang)} m) = ${f(g("q"), lang)} mL/s`,
      full: "q = π r⁴ Δp / (8 µ L)   (Hagen–Poiseuille)",
      applies: L("Dòng tầng (Re < ~2000), ống tròn thẳng, chảy đã phát triển đầy đủ, chất lỏng Newton.", "Laminar (Re < ~2000), straight round pipe, fully developed flow, Newtonian liquid."),
    },
    {
      id: "tank",
      words: L("Bể 1 mất bao nhiêu thì bể 2 nhận bấy nhiêu.", "Whatever tank 1 loses, tank 2 gains."),
      num: (g, lang) => `V₁ + V₂ = ${f(g("V1") + g("V2"), lang)} mL`,
      full: "dV₁/dt = −q ,  dV₂/dt = +q ,  Δp = Δp_bơm + ρ g (h₁ − h₂)",
      applies: L("Bể hở, không bay hơi, không rò.", "Open tanks, no evaporation, no leaks."),
    },
    {
      id: "re",
      words: L("Chảy nhanh / ống to / chất loãng thì dòng dễ thành rối — công thức trên hết đúng.", "Fast, wide or thin-liquid flow turns turbulent — then the formula above stops holding."),
      num: (g, lang) => `Re = 2ρq/(π r µ) = ${f(g("Re"), lang)}`,
      full: "Re = ρ v D / µ = 2 ρ q / (π r µ)",
      applies: L("Ngưỡng chuyển tiếp ống tròn ~2000–2300.", "Round-pipe transition around 2000–2300."),
    },
  ],
  assumptions: [
    L("π lấy 355/113 trong lõi (sai 8,5·10⁻⁸); lưu lượng nL/s, áp suất Pa nguyên.", "π = 355/113 in the core (error 8.5·10⁻⁸); flow in nL/s, pressure in whole Pa."),
    L("Chất lỏng mặc định nhớt gấp 10 lần nước (0,01 Pa·s) như bài mẫu; nước 20 °C ≈ 0,001 Pa·s.", "Default liquid is 10× as viscous as water (0.01 Pa·s) like the worked task; water at 20 °C ≈ 0.001 Pa·s."),
  ],
  invariants: [L("V₁ + V₂ không đổi; ΣV = V₁(0) − V₁.", "V₁ + V₂ constant; ΣV = V₁(0) − V₁.")],
  sources: [
    { t: "OpenStax, University Physics Vol. 1, §14.7 Viscosity and Turbulence (Poiseuille's law, Reynolds number)", url: "https://openstax.org/books/university-physics-volume-1/pages/14-7-viscosity-and-turbulence" },
    { t: "NIST Chemistry WebBook — thermophysical properties of water (viscosity)", url: "https://webbook.nist.gov/chemistry/fluid/" },
  ],
  uses: L("Chọn cỡ ống, phân áp, chống cạn bể; nền cho mạng ống Đầm Vọng Triều (nối Sinh, Trái Đất).", "Size pipes, split pressure, keep tanks from running dry; base for the tide-marsh pipe network (links Biology, Earth)."),
  links: ["B", "E", "O"],
  rated: { key: "q", ticks: 1, label: L("Ống tiêu chuẩn r 2 mm · 1 m · 100 Pa", "Standard pipe r 2 mm · 1 m · 100 Pa") },
};
function flowNow(v: number[]) {
  let dp = v[QX.dpp];
  if (v[QX.hyd]) {
    // h (µm) = V (nL) / A (mm²) ; A lưu cm²·100 = mm² · 1 → A_mm² = A·1 (thang 100 = cm² → mm² là ×100 / 100)
    const h1 = floorDiv(v[QX.V1], v[QX.A1]);
    const h2 = floorDiv(v[QX.V2], v[QX.A2]);
    // ρ g h = 1000 kg/m³ · 9,807 m/s² · h µm · 10⁻⁶ = h · 9807 / 10⁶ Pa
    dp += mulDiv(h1 - h2, RHO_WATER * G_MM, 1000000000);
  }
  v[QX.dp] = dp;
  // q (nL/s) = π r⁴ Δp / (8 µ L) · 10⁻³  với r µm, Δp Pa, µ µPa·s, L mm
  const r2 = v[QX.r] * v[QX.r];
  const num = BigInt(PI_NUM) * BigInt(r2) * BigInt(r2) * BigInt(dp);
  const den = BigInt(PI_DEN) * BigInt(8) * BigInt(v[QX.mu]) * BigInt(v[QX.Lp]) * BigInt(1000);
  let q = num / den;
  if (num % den !== BigInt(0) && num < BigInt(0)) q -= BigInt(1);
  v[QX.q] = Number(q);
  // Re = 2 ρ q / (π r µ): q nL/s = 10⁻¹² m³/s, r µm, µ µPa·s → Re = 2000 q / (π r µ)
  const qa = Math.abs(v[QX.q]);
  v[QX.Re] = mulDiv(2000 * qa, PI_DEN, PI_NUM * v[QX.r] * v[QX.mu]);
  v[QX.lam] = v[QX.Re] < 2000 ? 1 : 0;
}

// ═════════════ P4a · Mạch RC ═════════════

const RV = ["Vs", "R", "Cn", "k", "V", "I", "t", "keff", "cV"] as const;
const RX = ixMap(RV);
export const rcStep: ModelDef = {
  id: "rc.step@1",
  node: "P4a",
  branch: "P",
  name: L("Mô-đun trễ RC", "RC Delay Module"),
  blurb: L("Nhận một bậc điện áp và nhả ra chậm dần — làm trễ tín hiệu.", "Takes a voltage step and lets it rise gradually — delays a signal."),
  attach: "lab",
  vars: [
    P("Vs", "V_s", "Điện áp bậc vào", "Input step voltage", "V", 1000000, 8000000, 0, 24000000, 500000),
    P("R", "R", "Điện trở", "Resistance", "kΩ", 1000, 200000, 1000, 10000000, 10000),
    P("Cn", "C", "Điện dung", "Capacitance", "µF", 1000, 1000, 10, 100000, 10),
    P("k", "k", "Số bước con mỗi tick", "Sub-steps per tick", "", 1, 1, 1, 64, 1),
    S("V", "V", "Điện áp tụ", "Capacitor voltage", "V", 1000000, "state"),
    S("I", "I", "Dòng nạp", "Charging current", "µA", 1000),
    S("t", "t", "Thời gian", "Time", "s", 20, "state"),
    S("keff", "k*", "Bước con thực dùng (≥ ổn định)", "Sub-steps actually used (≥ stable)", "", 1),
    C("cV"),
  ],
  kernel: {
    init(v) {
      // ổn định Euler: (h/k)/RC ≤ 1 ⇔ k ≥ h/RC = 5·10⁷ / (R·C_nF)
      v[RX.keff] = Math.max(v[RX.k], Math.ceil(50000000 / (v[RX.R] * v[RX.Cn])));
      v[RX.I] = mulDiv(v[RX.Vs] - v[RX.V], 1000, v[RX.R]);
    },
    step(v) {
      const k = v[RX.keff];
      // dV = (V_s − V)·(h/k)/RC ; h/RC = 5·10⁷ / (R·C_nF)
      const den = v[RX.R] * v[RX.Cn] * k;
      for (let i = 0; i < k; i++) {
        let dV: number;
        [dV, v[RX.cV]] = carryDiv([v[RX.Vs] - v[RX.V], 50000000], den, v[RX.cV]);
        v[RX.V] += dV;
      }
      v[RX.t]++;
      v[RX.I] = mulDiv(v[RX.Vs] - v[RX.V], 1000, v[RX.R]);
    },
  },
  channels: ["V", "I"],
  parts: [
    { id: "src", name: L("Nguồn bậc", "Step source"), vars: ["Vs"] },
    { id: "res", name: L("Điện trở", "Resistor"), vars: ["R", "I"], hot: "I" },
    { id: "cap", name: L("Tụ điện", "Capacitor"), vars: ["Cn", "V"] },
    { id: "clock", name: L("Bộ bước số", "Step clock"), vars: ["k", "keff", "t"] },
  ],
  eqs: [
    {
      id: "euler",
      words: L("Mỗi bước, tụ nạp thêm một phần của khoảng còn thiếu.", "Each step the capacitor gains a fixed share of what is still missing."),
      num: (g, lang) => `V ← V + (V_s − V)·h/RC = V + (${f(g("Vs"), lang)} − V) × ${f(0.05 / (g("R") * 1000 * g("Cn") * 1e-6) / g("keff"), lang)}`,
      full: "V_{k+1} = V_k + (V_s − V_k)·h / (R C)   (Euler hiện)",
      applies: L("Bước h/k nhỏ hơn RC; sai số Euler giảm khi tăng k.", "Step h/k smaller than RC; Euler error shrinks as k grows."),
    },
    {
      id: "exact",
      words: L("Đường thật cong mượt: sau một RC tụ đạt khoảng 63% của V_s.", "The true curve is smooth: after one RC the capacitor reaches about 63% of V_s."),
      num: (g, lang) => `RC = ${f(g("R") * 1000 * g("Cn") * 1e-6, lang)} s ; V(t) = ${f(g("Vs"), lang)}·(1 − e^(−t/RC))`,
      full: "R C dV/dt = V_s − V  ⇒  V(t) = V_s (1 − e^(−t/RC))",
      applies: L("Linh kiện lý tưởng, R và C không đổi.", "Ideal components, constant R and C."),
    },
  ],
  assumptions: [
    L("Bước tích phân Euler h = 0,05 s chia k; lõi tự tăng k khi h/RC > 1.", "Euler step h = 0.05 s split by k; the core raises k when h/RC > 1."),
    L("Điện áp µV nguyên, phần dư mang sang bước sau — sai lệch so với nghiệm là sai số Euler, không phải làm tròn.", "Integer µV with carried remainders — the gap to the exact curve is Euler error, not rounding."),
  ],
  invariants: [L("V luôn nằm giữa 0 và V_s; không vượt quá.", "V stays between 0 and V_s; never overshoots.")],
  sources: [
    { t: "OpenStax, University Physics Vol. 2, §10.5 RC Circuits", url: "https://openstax.org/books/university-physics-volume-2/pages/10-5-rc-circuits" },
    { t: "Euler method — Hairer, Nørsett & Wanner, Solving ODEs I, §I.7" },
  ],
  uses: L("Làm trễ / lọc tín hiệu cảm biến, chống nhiễu nút bấm; bảng kiểm hội tụ số (nối Tin học, Toán).", "Delay / smooth sensor signals, debounce switches; numerical convergence checks (links Informatics, Maths)."),
  links: ["I", "M"],
  rated: { key: "V", ticks: 4, label: L("Bản tiêu chuẩn RC 0,2 s · bậc 8 V: sau 4 tick", "Standard RC 0.2 s · 8 V step: after 4 ticks") },
};

// ═════════════ P4b · Cụm kính Tiêu Tuyến (thấu kính mỏng) ═════════════

const LV = ["fl", "dobj", "ho", "Ap", "xt", "sp", "x0", "xs", "di", "mag", "hi", "blur", "kind", "cx"] as const;
const LX = ixMap(LV);
export const lensThin: ModelDef = {
  id: "lens.thin@1",
  node: "P4b",
  branch: "P",
  name: L("Cụm kính Tiêu Tuyến", "Focal-Line Lens Unit"),
  blurb: L("Hội tụ ảnh của vạch đo lên cảm biến; cảm biến trượt trên ray.", "Focuses the image of a marker onto a sensor that slides on a rail."),
  attach: "lab",
  vars: [
    P("fl", "f", "Tiêu cự", "Focal length", "cm", 10000, 100000, 20000, 500000, 5000, "fixture"),
    P("dobj", "dₒ", "Khoảng cách vật", "Object distance", "cm", 10000, 300000, 10000, 1000000, 5000),
    P("ho", "hₒ", "Chiều cao vạch", "Marker height", "cm", 10000, 40000, 1000, 200000, 1000, "fixture"),
    P("Ap", "D", "Khẩu độ kính", "Lens aperture", "cm", 10000, 20000, 2000, 100000, 1000, "fixture"),
    P("xt", "x_đặt", "Vị trí cảm biến đặt", "Set sensor position", "cm", 10000, 200000, 10000, 1000000, 1000),
    P("sp", "u", "Tốc độ ray", "Rail speed", "cm/s", 10000, 50000, 1000, 500000, 1000),
    P("x0", "x(0)", "Vị trí cảm biến đầu", "Start sensor position", "cm", 10000, 200000, 10000, 1000000, 1000, "fixture"),
    S("xs", "x", "Vị trí cảm biến", "Sensor position", "cm", 10000, "state"),
    S("di", "dᵢ", "Khoảng cách ảnh", "Image distance", "cm", 10000),
    S("mag", "m", "Độ phóng đại", "Magnification", "×", 1000),
    S("hi", "hᵢ", "Chiều cao ảnh", "Image height", "cm", 10000),
    S("blur", "b", "Vệt nhoè trên cảm biến", "Blur spot on the sensor", "mm", 1000),
    S("kind", "loại", "Loại ảnh (0 thật · 1 ảo · 2 ở vô cực)", "Image type (0 real · 1 virtual · 2 at infinity)", "", 1),
    C("cx"),
  ],
  kernel: {
    init(v) {
      if (v[LX.xs] === 0) v[LX.xs] = v[LX.x0];
      optics(v);
    },
    step(v) {
      const want = v[LX.xt] - v[LX.xs];
      if (want) {
        let lim: number;
        [lim, v[LX.cx]] = carryDiv(v[LX.sp], 20, v[LX.cx]);
        v[LX.xs] += clampI(want, -lim, lim);
      }
      optics(v);
    },
  },
  channels: ["blur", "xs"],
  parts: [
    { id: "obj", name: L("Vạch đo (vật)", "Marker (object)"), vars: ["dobj", "ho"] },
    { id: "lens", name: L("Thấu kính hội tụ", "Converging lens"), vars: ["fl", "Ap"] },
    { id: "img", name: L("Ảnh", "Image"), vars: ["di", "mag", "hi", "kind"] },
    { id: "sensor", name: L("Cảm biến trên ray", "Sensor on rail"), vars: ["xs", "xt", "blur"], hot: "blur" },
  ],
  eqs: [
    {
      id: "thin",
      words: L("Vật càng gần tiêu điểm, ảnh càng ra xa; vật ở trong tiêu cự thì không hứng được ảnh.", "The closer the object to the focus, the farther the image; inside the focal length no image can be caught."),
      num: (g, lang) => `1/f = 1/dₒ + 1/dᵢ → dᵢ = f·dₒ/(dₒ − f) = ${f(g("fl"), lang)}·${f(g("dobj"), lang)}/(${f(g("dobj"), lang)} − ${f(g("fl"), lang)}) = ${f(g("di"), lang)} cm`,
      full: "1/f = 1/dₒ + 1/dᵢ ,  m = −dᵢ/dₒ ,  hᵢ = m hₒ",
      applies: L("Thấu kính mỏng, tia gần trục (cận trục), quy ước dấu: ảnh thật dᵢ > 0.", "Thin lens, paraxial rays, sign rule: real image has dᵢ > 0."),
    },
    {
      id: "blur",
      words: L("Cảm biến lệch khỏi chỗ ảnh rõ thì mỗi điểm thành một vệt tròn.", "A sensor off the sharp position turns each point into a round spot."),
      num: (g, lang) => `b = |x − dᵢ|·D/dᵢ = |${f(g("xs"), lang)} − ${f(g("di"), lang)}| × ${f(g("Ap"), lang)} / ${f(g("di"), lang)} = ${f(g("blur"), lang)} mm`,
      full: "b = D |x − dᵢ| / dᵢ   (tam giác đồng dạng của chùm tia)",
      applies: L("Ảnh thật; bỏ qua nhiễu xạ và quang sai.", "Real image; diffraction and aberrations ignored."),
    },
  ],
  assumptions: [
    L("Quang hình cận trục, thấu kính mỏng; khoảng cách lưu µm nguyên.", "Paraxial optics, thin lens; distances in whole µm."),
    L("Vật trong tiêu cự (dₒ < f) → ảnh ảo, cảm biến không hứng được (báo lỗi thay vì chia gần 0).", "Object inside the focal length (dₒ < f) → virtual image the sensor cannot catch (flagged instead of dividing by ~0)."),
  ],
  invariants: [L("dᵢ không phụ thuộc vị trí cảm biến; vệt nhoè = 0 đúng tại x = dᵢ.", "dᵢ does not depend on the sensor; blur = 0 exactly at x = dᵢ.")],
  sources: [{ t: "OpenStax, University Physics Vol. 3, §2.4 Thin Lenses", url: "https://openstax.org/books/university-physics-volume-3/pages/2-4-thin-lenses" }],
  uses: L("Căn cảm biến tuyển quặng và kính trạm thu; mở đường cho liên lạc quang (nối Trái Đất, Không gian).", "Align ore-sorting sensors and station optics; opens optical links (links Earth, Space)."),
  links: ["E", "A"],
  rated: { key: "di", ticks: 1, label: L("Kính f = 10 cm, vật cách 30 cm", "Lens f = 10 cm, object at 30 cm") },
};
function optics(v: number[]) {
  const fl = v[LX.fl];
  const d = v[LX.dobj];
  if (d === fl) {
    v[LX.kind] = 2;
    v[LX.di] = 0;
    v[LX.mag] = 0;
    v[LX.hi] = 0;
    v[LX.blur] = 0;
    return;
  }
  // dᵢ = f·dₒ/(dₒ − f): dₒ < f → âm (ảnh ảo, cùng phía vật)
  const di = d > fl ? floorDiv(fl * d, d - fl) : -floorDiv(fl * d, fl - d);
  v[LX.di] = di;
  v[LX.kind] = di > 0 ? 0 : 1;
  v[LX.mag] = -Math.round((di * 1000) / d);
  v[LX.hi] = -Math.round((di * v[LX.ho]) / d);
  // b (µm) = D·|x − dᵢ|/dᵢ — chỉ với ảnh thật
  v[LX.blur] = di > 0 ? floorDiv(v[LX.Ap] * Math.abs(v[LX.xs] - di), di) : 0;
}

// ═════════════ P2a · Palăng ═════════════

const PV = ["m", "n", "es", "u", "Fm", "Ht", "eta", "F", "stall", "h", "lift", "Ein", "Epot", "trips", "ch", "ce"] as const;
const PX = ixMap(PV);
/** hiệu suất cả cụm n ròng rọc (‰) = ⌊ηₛⁿ / 1000ⁿ⁻¹⌋ */
export function pulleyEta(es: number, n: number): number {
  let e = 1000;
  for (let i = 0; i < n; i++) e = floorDiv(e * es, 1000);
  return e;
}
export const hoistPulley: ModelDef = {
  id: "hoist.pulley@1",
  node: "P2a",
  branch: "P",
  name: L("Palăng", "Block-and-Tackle Hoist"),
  blurb: L("Nâng kiện lên bậc cao bằng dây kéo qua nhiều ròng rọc.", "Lifts a crate up a terrace with a rope over several pulleys."),
  attach: "lab",
  vars: [
    P("m", "m", "Khối lượng kiện", "Crate mass", "kg", 1000, 20000, 1000, 200000, 1000, "fixture"),
    P("n", "n", "Số nhánh dây đỡ", "Supporting rope segments", "", 1, 2, 1, 6, 1),
    P("es", "ηₛ", "Hiệu suất mỗi ròng rọc", "Efficiency per pulley", "‰", 1, 960, 800, 1000, 5, "fixture"),
    P("u", "u", "Tốc độ kéo dây", "Rope pull speed", "m/s", 1000, 400, 50, 2000, 50),
    P("Fm", "F_max", "Lực kéo tối đa của tời", "Winch max pull", "N", 1000, 150000, 10000, 2000000, 10000, "fixture"),
    P("Ht", "H", "Độ cao bậc", "Terrace height", "m", 1000, 3000, 500, 20000, 500, "fixture"),
    S("eta", "η", "Hiệu suất cả cụm", "Overall efficiency", "‰", 1),
    S("F", "F", "Lực kéo dây cần", "Rope pull needed", "N", 1000),
    S("stall", "kẹt?", "Tời không đủ lực (1 = kẹt)", "Winch too weak (1 = stalled)", "", 1),
    S("h", "h", "Độ cao kiện", "Crate height", "m", 1000000, "state"),
    S("lift", "Σh", "Tổng quãng nâng", "Total height lifted", "m", 1000000, "state"),
    S("Ein", "E_vào", "Công kéo dây", "Rope work in", "J", 1000, "state"),
    S("Epot", "E_thế", "Thế năng đã tạo", "Potential energy gained", "J", 1000),
    S("trips", "N", "Số kiện đã nâng", "Crates lifted", "", 1, "state"),
    C("ch"),
    C("ce"),
  ],
  kernel: {
    init(v) {
      v[PX.eta] = pulleyEta(v[PX.es], v[PX.n]);
      // F (mN) = ⌈m·g / (n·η)⌉ : m g, g mm/s² → µN; / (n · η‰) · 1000 / 1000 → mN
      const w = v[PX.m] * G_MM;
      v[PX.F] = Math.ceil(w / (v[PX.n] * v[PX.eta]));
      v[PX.stall] = v[PX.F] > v[PX.Fm] ? 1 : 0;
    },
    step(v) {
      if (v[PX.stall]) return;
      // kiện đi lên với u/n: dh (µm) = u (mm/s) · 1000 / (20 n)
      let dh: number;
      [dh, v[PX.ch]] = carryDiv(v[PX.u] * 1000, 20 * v[PX.n], v[PX.ch]);
      // công kéo: F (mN) · u/20 (mm) = µJ → mJ
      let e: number;
      [e, v[PX.ce]] = carryDiv([v[PX.F], v[PX.u]], 20000, v[PX.ce]);
      v[PX.Ein] += e;
      v[PX.h] += dh;
      v[PX.lift] += dh;
      const top = v[PX.Ht] * 1000;
      if (v[PX.h] >= top) {
        // trả kiện lên bậc trên; móc hạ tự do về đáy (không tốn công trong mô hình)
        const over = v[PX.h] - top;
        v[PX.lift] -= over;
        v[PX.h] = 0;
        v[PX.trips]++;
      }
      // E_thế (mJ) = m g Σh : g · mm/s² · µm = 10⁻¹² J
      v[PX.Epot] = mulDiv(v[PX.m] * G_MM, v[PX.lift], 1000000000);
    },
  },
  channels: ["h", "Ein", "Epot"],
  parts: [
    { id: "winch", name: L("Tời", "Winch"), vars: ["u", "Fm", "F", "stall"], hot: "stall" },
    { id: "block", name: L("Cụm ròng rọc", "Pulley block"), vars: ["n", "es", "eta"] },
    { id: "load", name: L("Kiện", "Crate"), vars: ["m", "h", "trips"] },
    { id: "meter", name: L("Đồng hồ công", "Work meter"), vars: ["Ein", "Epot"] },
  ],
  eqs: [
    {
      id: "force",
      words: L("Thêm nhánh dây thì kéo nhẹ hơn nhưng phải kéo dài hơn.", "More rope segments: lighter pull, but more rope to pull."),
      num: (g, lang) => `F = m g / (n η) = ${f(g("m"), lang)} × 9,807 / (${f(g("n"), lang)} × ${f(g("eta") / 1000, lang)}) = ${f(g("F"), lang)} N`,
      full: "F = m g / (n η) ,  quãng dây = n · quãng kiện",
      applies: L("Kéo đều (không gia tốc), dây không giãn, ma sát gộp vào η mỗi ròng rọc.", "Steady pull (no acceleration), inextensible rope, friction lumped into η per pulley."),
    },
    {
      id: "work",
      words: L("Công kéo vào luôn lớn hơn thế năng tạo ra một chút — phần đó thành nhiệt ở ổ trục.", "Work in is always a bit more than the potential energy gained — the rest heats the bearings."),
      num: (g, lang) => `η đo = E_thế / E_vào = ${f(g("Epot"), lang)} / ${f(g("Ein"), lang)} = ${f(g("Ein") ? g("Epot") / g("Ein") : 0, lang)}`,
      full: "W = m g h ;  P_vào = m g v / η",
      applies: L("Bỏ qua động năng kiện và khối lượng dây.", "Crate kinetic energy and rope mass ignored."),
    },
  ],
  assumptions: [
    L("Hiệu suất 96 % mỗi ròng rọc là giả định gameplay cùng bậc với ròng rọc ổ bi.", "96 % per pulley is a gameplay assumption in the range of ball-bearing pulleys."),
    L("g = 9,807 m/s² (chuẩn 9,80665).", "g = 9.807 m/s² (standard 9.80665)."),
  ],
  invariants: [L("E_thế ≤ E_vào; tỉ số → η khi đo đủ lâu.", "E_pot ≤ E_in; the ratio → η over a long run.")],
  sources: [
    { t: "OpenStax, University Physics Vol. 1, §7.1 Work and §8 Potential Energy", url: "https://openstax.org/books/university-physics-volume-1/pages/7-1-work" },
    { t: "BIPM — standard acceleration of gravity gₙ = 9.80665 m/s² (3rd CGPM, 1901)", url: "https://www.bipm.org/en/committees/cg/cgpm/3-1901/resolution-" },
  ],
  uses: L("Đổi tỉ số truyền để cân lực, tốc độ và watt; nâng hàng qua bậc Eo Bậc Đá (nối Tin học: hành trình, Trái Đất: địa hình).", "Trade force, speed and watts; lift goods up the Stone-Step terraces (links Informatics: travel limits, Earth: terrain)."),
  links: ["E", "I"],
  rated: { key: "F", ticks: 1, label: L("Palăng 2 nhánh, kiện 20 kg", "2-segment hoist, 20 kg crate") },
};

// ═════════════ P2b · Guồng Máng ═════════════

const WV = ["q", "Hd", "qd", "eta", "P", "E", "inr", "ce"] as const;
const WX = ixMap(WV);
/** đường hiệu suất guồng theo tỉ số q/q_tk (‰ → ‰) — miền 200–1200 ‰ */
export const WHEEL_ETA: readonly (readonly [number, number])[] = [
  [200, 450],
  [400, 650],
  [600, 720],
  [800, 750],
  [1000, 740],
  [1200, 680],
];
export function wheelEta(r: number): [number, boolean] {
  const T = WHEEL_ETA;
  if (r <= T[0][0]) return [T[0][1], r === T[0][0]];
  if (r >= T[T.length - 1][0]) return [T[T.length - 1][1], r === T[T.length - 1][0]];
  for (let i = 1; i < T.length; i++)
    if (r <= T[i][0]) {
      const [x0, y0] = T[i - 1];
      const [x1, y1] = T[i];
      return [y0 + floorDiv((y1 - y0) * (r - x0), x1 - x0), true];
    }
  return [T[T.length - 1][1], false];
}
export const wheelFlume: ModelDef = {
  id: "wheel.flume@1",
  node: "P2b",
  branch: "P",
  name: L("Guồng Máng", "Flume Wheel"),
  blurb: L("Nước chảy qua máng quay guồng, cấp điện cho lưới (định mức 40 W).", "Water down the flume turns the wheel and feeds the grid (rated 40 W)."),
  attach: "lab",
  vars: [
    P("q", "q", "Lưu lượng qua máng", "Flow through the flume", "L/s", 1000, 3900, 200, 8000, 100),
    P("Hd", "H", "Cột nước hữu ích", "Useful head", "m", 1000, 1400, 200, 5000, 100),
    P("qd", "q_tk", "Lưu lượng thiết kế", "Design flow", "L/s", 1000, 4000, 4000, 4000, 0, "const"),
    S("eta", "η", "Hiệu suất", "Efficiency", "‰", 1),
    S("P", "P", "Công suất điện", "Electrical power", "W", 1000),
    S("E", "E", "Năng lượng đã cấp", "Energy delivered", "J", 1000, "state"),
    S("inr", "miền?", "Trong miền đường hiệu suất (1/0)", "Inside the efficiency curve's range (1/0)", "", 1),
    C("ce"),
  ],
  kernel: {
    init(v) {
      const r = floorDiv(v[WX.q] * 1000, v[WX.qd]);
      const [eta, ok] = wheelEta(r);
      v[WX.eta] = eta;
      v[WX.inr] = ok ? 1 : 0;
      // P (mW) = η‰ · q (mL/s) · H (mm) · g (mm/s²) / 10⁹  (ρ = 1000 kg/m³ đã gộp)
      v[WX.P] = mulDiv(v[WX.q] * v[WX.Hd], G_MM * eta, 1000000000);
    },
    step(v) {
      let e: number;
      [e, v[WX.ce]] = carryDiv(v[WX.P], 20, v[WX.ce]);
      v[WX.E] += e;
    },
  },
  channels: ["P", "E"],
  parts: [
    { id: "flume", name: L("Máng dẫn", "Flume"), vars: ["q", "Hd"] },
    { id: "wheel", name: L("Bánh guồng", "Wheel"), vars: ["eta", "inr"] },
    { id: "gen", name: L("Máy phát", "Generator"), vars: ["P", "E"], hot: "P" },
  ],
  eqs: [
    {
      id: "hydro",
      words: L("Càng nhiều nước, rơi càng cao thì càng nhiều điện.", "More water falling farther gives more power."),
      num: (g, lang) => `P = η ρ g q H = ${f(g("eta") / 1000, lang)} × 1000 × 9,807 × ${f(g("q") / 1000, lang)} m³/s × ${f(g("Hd"), lang)} m = ${f(g("P"), lang)} W`,
      full: "P = η ρ g q H ,  η = η(q / q_tk) theo đường đo",
      applies: L("Trong miền đường hiệu suất (20–120 % lưu lượng thiết kế); ngoài miền chỉ là ngoại suy.", "Inside the curve's range (20–120 % of design flow); outside it is only extrapolation."),
    },
  ],
  assumptions: [
    L("Đường hiệu suất là minh hoạ gameplay, cùng bậc với guồng cột nước thấp đo thực tế (đỉnh ~70–85 %).", "The efficiency curve is a gameplay illustration in the range measured on real low-head wheels (peak ~70–85 %)."),
    L("ρ = 1000 kg/m³, g = 9,807 m/s².", "ρ = 1000 kg/m³, g = 9.807 m/s²."),
  ],
  invariants: [L("E tăng đúng P/20 mỗi tick (cộng phần dư).", "E grows by exactly P/20 per tick (with remainder).")],
  sources: [
    { t: "Müller G. & Kauppert K. (2004), Performance characteristics of water wheels, Journal of Hydraulic Research 42(5)" },
    { t: "OpenStax, University Physics Vol. 1, §7.4 Power", url: "https://openstax.org/books/university-physics-volume-1/pages/7-4-power" },
  ],
  uses: L("Chọn tải và bể đệm theo lưu lượng mùa; giải thích nhãn 40 W của Guồng Máng (nối Trái Đất: thuỷ văn, Kinh tế: giá điện).", "Size loads and buffers to seasonal flow; explains the Flume Wheel's 40 W label (links Earth: hydrology, Economics: power price)."),
  links: ["E", "O"],
  rated: { key: "P", ticks: 1, label: L("Guồng Máng tiêu chuẩn: 3,9 L/s · cột 1,4 m", "Standard Flume Wheel: 3.9 L/s · 1.4 m head") },
};

// ═════════════ P4c · Hộp cộng hưởng (dây + đáp ứng cưỡng bức) ═════════════

const SV = ["Ls", "Tn", "mu", "nh", "Qf", "fd0", "sw", "v", "f1", "fn", "fd", "A", "peakF", "peakA", "cs"] as const;
const SX = ixMap(SV);
/**
 * Biên độ tương đối (‰ của đỉnh) của dao động tử có hệ số phẩm chất Q bị cưỡng bức ở r = f_d / fₙ:
 * A(r)/A(1) = (1/Q) / √((1 − r²)² + (r/Q)²) — tính nguyên: r‰, căn nguyên.
 */
export function resonanceAmp(rPermille: number, Q: number): number {
  const a = 1000000 - rPermille * rPermille;
  const b = Math.floor((rPermille * 1000) / Q);
  const den = isqrt(a * a + b * b);
  return den === 0 ? 1000 : Math.min(1000, Math.floor(1000000000 / (Q * den)));
}
export const resonanceString: ModelDef = {
  id: "resonance.string@1",
  node: "P4c",
  branch: "P",
  name: L("Hộp cộng hưởng", "Resonance Box"),
  blurb: L("Một dây căng rung mạnh nhất ở vài tần số riêng — lọc hoặc khuếch đại dao động đo được.", "A taut string rings hardest at a few natural frequencies — filters or boosts a measured vibration."),
  attach: "lab",
  vars: [
    P("Ls", "L", "Chiều dài dây", "String length", "cm", 10, 650, 100, 2000, 10),
    P("Tn", "T", "Lực căng", "Tension", "N", 1000, 100000, 1000, 500000, 1000),
    P("mu", "µ", "Khối lượng mỗi mét dây", "Mass per metre", "g/m", 1000, 1000, 100, 20000, 100, "fixture"),
    P("nh", "n", "Bậc hoạ âm đang xét", "Harmonic being checked", "", 1, 1, 1, 6, 1),
    P("Qf", "Q", "Hệ số phẩm chất (cản)", "Quality factor (damping)", "", 1, 30, 30, 30, 0, "const"),
    P("fd0", "f_d(0)", "Tần số lực đẩy lúc đầu", "Drive frequency at start", "Hz", 1000, 150000, 1000, 2000000, 1000),
    P("sw", "ḟ_d", "Tốc độ quét tần số", "Sweep rate", "Hz/s", 1000, 10000, 0, 200000, 1000),
    S("v", "v", "Tốc độ sóng trên dây", "Wave speed on the string", "m/s", 1000),
    S("f1", "f₁", "Tần số cơ bản", "Fundamental frequency", "Hz", 1000),
    S("fn", "fₙ", "Tần số riêng bậc n", "Natural frequency n", "Hz", 1000),
    S("fd", "f_d", "Tần số lực đẩy", "Drive frequency", "Hz", 1000, "state"),
    S("A", "A", "Biên độ (‰ của đỉnh)", "Amplitude (‰ of peak)", "‰", 1),
    S("peakF", "f*", "Tần số ở biên độ lớn nhất đã gặp", "Frequency at the largest amplitude so far", "Hz", 1000, "state"),
    S("peakA", "A*", "Biên độ lớn nhất đã gặp", "Largest amplitude so far", "‰", 1, "state"),
    C("cs"),
  ],
  kernel: {
    init(v) {
      // v (mm/s) = √(T/µ) = √(10⁹ · T(mN) / µ(mg/m)) ; f₁ (mHz) = v (mm/s) · 1000 / (2 L (mm))
      const vmm = isqrt(Math.floor((1000000000 * v[SX.Tn]) / v[SX.mu]));
      v[SX.v] = vmm;
      // L lưu mm (thang 10 của cm)
      v[SX.f1] = Math.floor((vmm * 1000) / (2 * v[SX.Ls]));
      v[SX.fn] = v[SX.f1] * v[SX.nh];
      if (v[SX.fd] === 0) v[SX.fd] = v[SX.fd0];
      v[SX.A] = resonanceAmp(Math.floor((v[SX.fd] * 1000) / Math.max(1, v[SX.fn])), v[SX.Qf]);
    },
    step(v) {
      let df: number;
      [df, v[SX.cs]] = carryDiv(v[SX.sw], 20, v[SX.cs]);
      v[SX.fd] += df;
      v[SX.A] = resonanceAmp(Math.floor((v[SX.fd] * 1000) / Math.max(1, v[SX.fn])), v[SX.Qf]);
      if (v[SX.A] > v[SX.peakA]) {
        v[SX.peakA] = v[SX.A];
        v[SX.peakF] = v[SX.fd];
      }
    },
  },
  channels: ["A", "fd"],
  parts: [
    { id: "string", name: L("Dây căng", "Taut string"), vars: ["Ls", "Tn", "mu", "v"] },
    { id: "modes", name: L("Các tần số riêng", "Natural modes"), vars: ["f1", "nh", "fn"] },
    { id: "drive", name: L("Bộ đẩy quét tần", "Sweeping driver"), vars: ["fd", "sw"], hot: "sw" },
    { id: "pickup", name: L("Đầu thu", "Pickup"), vars: ["A", "peakF", "peakA"], hot: "A" },
  ],
  eqs: [
    {
      id: "string",
      words: L("Dây ngắn hơn, căng hơn hoặc nhẹ hơn thì kêu cao hơn.", "A shorter, tighter or lighter string sounds higher."),
      num: (g, lang) => `f₁ = v/(2L) = √(T/µ)/(2L) = √(${f(g("Tn"), lang)} / ${f(g("mu") / 1000, lang)}) / (2 × ${f(g("Ls") / 100, lang)}) = ${f(g("f1"), lang)} Hz`,
      full: "v = √(T/µ) ;  fₙ = n v / (2L)   (dây hai đầu cố định)",
      applies: L("Dây mảnh, dẻo, biên độ nhỏ, hai đầu giữ chặt.", "Thin flexible string, small amplitude, both ends fixed."),
    },
    {
      id: "driven",
      words: L("Đẩy đúng nhịp riêng thì dao động lớn vọt; lệch nhịp thì nhỏ.", "Push at the natural rhythm and the swing shoots up; off-rhythm it stays small."),
      num: (g, lang) => `r = f_d/fₙ = ${f(g("fd"), lang)}/${f(g("fn"), lang)} → A = ${f(g("A"), lang)} ‰`,
      full: "m ẍ + b ẋ + k x = F₀ cos ωt  ⇒  A(r)/A(1) = (1/Q)/√((1 − r²)² + (r/Q)²)",
      applies: L("Tần số vượt xa nhịp tick 20 Hz → lõi dùng ĐƯỜNG ĐÁP ỨNG ổn định đã kiểm thay vì tích phân từng bước.", "Frequencies far above the 20 Hz tick → the core uses the checked steady-state RESPONSE CURVE instead of stepping."),
    },
  ],
  assumptions: [
    L("Một mode tại một thời điểm, cản nhẹ Q = 30, quét chậm so với thời gian ổn định.", "One mode at a time, light damping Q = 30, sweep slow compared with settling time."),
    L("Căn nguyên chính xác; tần số lưu mHz.", "Exact integer square root; frequencies stored in mHz."),
  ],
  invariants: [L("Đỉnh biên độ khi quét nằm ở fₙ (± bước quét).", "The swept amplitude peaks at fₙ (± one sweep step).")],
  sources: [
    { t: "OpenStax, University Physics Vol. 1, §16.6 Standing Waves and Resonance", url: "https://openstax.org/books/university-physics-volume-1/pages/16-6-standing-waves-and-resonance" },
    { t: "OpenStax, University Physics Vol. 1, §15.6 Forced Oscillations", url: "https://openstax.org/books/university-physics-volume-1/pages/15-6-forced-oscillations" },
  ],
  uses: L("Tách tín hiệu khỏi nhiễu, nhận bí danh lấy mẫu, chọn dải lọc (nối Tin học, Toán: chuỗi Fourier).", "Separate signal from noise, spot sampling aliases, choose filter bands (links Informatics, Maths: Fourier series)."),
  links: ["I", "M"],
  rated: { key: "f1", ticks: 1, label: L("Dây 65 cm · 100 N · 1 g/m", "String 65 cm · 100 N · 1 g/m") },
};

export const PHYSICS_LAB: readonly ModelDef[] = [hoistPulley, wheelFlume, heatTwoNode, gasBulb, pipePoiseuille, rcStep, lensThin, resonanceString];
