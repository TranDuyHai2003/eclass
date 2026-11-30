/**
 * B1 · Thế giới phản ứng — thông số preset + biến số theo seed (RESEARCH_SANDBOX_CODEX.md §1.2, §4, §6, §7, §11.1).
 * Mọi số là NGUYÊN (phần nghìn khi là hệ số); biến seed là hàm thuần của (seed, khoá) — không Math.random.
 * Hoà bình: tắt bầy, tắt mọi tác động phá hoại / đóng tuyến / mất hàng; thời tiết + triều chỉ hiện để QUAN SÁT (§1.2).
 */
import { TPS, type L2 } from "../defs";
import { hash4 } from "./hash";
import type { PresetId } from "./gen";

export interface B1Preset {
  /** bầy Vân Rỗng có thực thể */
  swarm: boolean;
  /** thiên tai gây tác động (đóng bến, ngập, giảm điện); false = chỉ quan sát */
  hazards: boolean;
  /** ân hạn bầy từ tick 0 (tick) */
  grace: number;
  /** hệ số phát thải (‰) — dùng cho cả sổ đo */
  emission: number;
  /** ngân sách tối đa mỗi đợt (điểm) */
  waveCap: number;
  /** dãn tối thiểu giữa hai đợt cùng căn cứ (tick) */
  waveGap: number;
  /** hệ số ngân sách đợt từ tổ (‰) */
  nestFactor: number;
  /** khoảng xét mở tổ (tick) */
  expandEvery: number;
  /** hệ số hazard (‰) áp vào xác suất CHUYỂN VÀO Bão / Nóng */
  hazard: number;
  /** cảnh báo tối thiểu trước tổn thất (tick) */
  minWarn: number;
  /** trần áp lực đồng thời tại một căn cứ */
  pressureCap: number;
  /** chu kỳ xét mục tiêu của phe AI (tick) */
  rivalCycle: number;
  /** số nút mở rộng của planner mỗi chu kỳ */
  planNodes: number;
}

const MIN = 60 * TPS;

export const B1_PRESETS: Record<PresetId, B1Preset> = {
  peace: { swarm: false, hazards: false, grace: Infinity, emission: 1000, waveCap: 0, waveGap: 0, nestFactor: 0, expandEvery: 0, hazard: 1000, minWarn: 60 * TPS, pressureCap: 0, rivalCycle: 400, planNodes: 128 },
  class: { swarm: true, hazards: true, grace: 20 * MIN, emission: 650, waveCap: 36, waveGap: 12 * MIN, nestFactor: 500, expandEvery: 30 * MIN, hazard: 450, minWarn: 120 * TPS, pressureCap: 2, rivalCycle: 400, planNodes: 128 },
  std: { swarm: true, hazards: true, grace: 12 * MIN, emission: 1000, waveCap: 96, waveGap: 8 * MIN, nestFactor: 1000, expandEvery: 16 * MIN, hazard: 1000, minWarn: 60 * TPS, pressureCap: 3, rivalCycle: 200, planNodes: 256 },
  hard: { swarm: true, hazards: true, grace: 8 * MIN, emission: 1250, waveCap: 144, waveGap: 5 * MIN, nestFactor: 1300, expandEvery: 10 * MIN, hazard: 1350, minWarn: 45 * TPS, pressureCap: 4, rivalCycle: 120, planNodes: 512 },
};

/** ghi đè cho test / phòng nghiên cứu (manifest) */
export type B1Overrides = Partial<B1Preset>;

/** biến số theo seed (§11.1) — phần lộ / ẩn ghi trong `seedSheet` */
export interface SeedVars {
  /** #24 phát thải thiết bị (‰) 650–1 500 */
  devEmit: number;
  /** #25 biên độ triều (mức nước) 2–4 */
  tideAmp: number;
  /** #26 chu kỳ triều (tick): 8 / 12 / 16 phút */
  tidePeriod: number;
  /** pha triều (tick) */
  tidePhase: number;
  /** nước dâng khi bão (mức) 2–4 */
  surge: number;
  /** #27 hệ số vào Bão (‰) 500–1 500 */
  storm: number;
  /** #28 hệ số vào Nóng (‰) 500–1 500 */
  heat: number;
  /** #33 khí chất bầy: 0 nguồn nhiễu · 1 nguồn điện (cột) · 2 hành lang (gần tổ nhất) */
  temper: 0 | 1 | 2;
  /** #34 mật độ tổ ngoài bảo hộ (0–3 mỗi vùng) */
  nestDensity: number;
  /** #35 độ nhạy cầu (%) quanh xu thế — trần theo preset */
  demandAmp: number;
  /** #36 chu kỳ mùa cầu (tick) 20–60 phút */
  season: number;
  /** pha mùa (tick) */
  seasonPhase: number;
  /** #42 khẩu vị rủi ro của phe (‰) 100–300 */
  rivalRisk: number;
  /** #43 độ kiên định đối tác AI (tick) 3–12 phút */
  rivalSteady: number;
  /** triết lý phe 0–3 (Hiệp Xưởng Vòm, Liên Bến Cánh Buồm, Hội Gốm Cố Kết, Viện Đo Lạch) */
  rivalProfile: 0 | 1 | 2 | 3;
  /** #51 độ khuất gió của bến A / B (0–2 mức) */
  shelter: [number, number];
}

export function seedVars(seed: number, demandCap: number): SeedVars {
  const h = (k: number) => hash4(seed, 0xb1, k, 0x5eed);
  const periods = [8, 12, 16];
  const tidePeriod = periods[h(2) % 3] * MIN;
  const season = (20 + (h(10) % 41)) * MIN;
  return {
    devEmit: 650 + (h(1) % 851),
    tideAmp: 2 + (h(3) % 3),
    tidePeriod,
    tidePhase: h(4) % tidePeriod,
    surge: 2 + (h(5) % 3),
    storm: 500 + (h(6) % 1001),
    heat: 500 + (h(7) % 1001),
    temper: (h(8) % 3) as 0 | 1 | 2,
    nestDensity: h(9) % 4,
    demandAmp: Math.max(1, Math.round((demandCap * (50 + (h(11) % 51))) / 100)),
    season,
    seasonPhase: h(12) % season,
    rivalRisk: 100 + (h(13) % 201),
    rivalSteady: (3 + (h(14) % 10)) * MIN,
    rivalProfile: (h(15) % 4) as 0 | 1 | 2 | 3,
    shelter: [h(16) % 3, h(17) % 3],
  };
}

/** bảng biến số cho giao diện "Hồ sơ seed": lộ ngay (hải đồ) hay chỉ suy được (mẫu / quan sát) */
export function seedSheet(v: SeedVars): { k: string; name: L2; value: string; shown: boolean }[] {
  const min = (t: number) => `${Math.round(t / MIN)}′`;
  return [
    { k: "tide", name: { vi: "Triều: biên độ · chu kỳ", en: "Tide: amplitude · period" }, value: `${v.tideAmp} · ${min(v.tidePeriod)}`, shown: true },
    { k: "shelter", name: { vi: "Độ khuất gió bến A · B", en: "Dock A · B shelter" }, value: `${v.shelter[0]} · ${v.shelter[1]}`, shown: true },
    { k: "season", name: { vi: "Chu kỳ mùa cầu", en: "Demand season" }, value: min(v.season), shown: true },
    { k: "surge", name: { vi: "Nước dâng khi bão", en: "Storm surge" }, value: "?", shown: false },
    { k: "storm", name: { vi: "Hệ số vào Bão", en: "Storm entry factor" }, value: "?", shown: false },
    { k: "heat", name: { vi: "Hệ số vào Nóng", en: "Heat entry factor" }, value: "?", shown: false },
    { k: "emit", name: { vi: "Phát thải thiết bị", en: "Device emission" }, value: "?", shown: false },
    { k: "temper", name: { vi: "Khí chất bầy", en: "Swarm temperament" }, value: "?", shown: false },
    { k: "rival", name: { vi: "Khẩu vị rủi ro của đối thủ", en: "Rival risk appetite" }, value: "?", shown: false },
  ];
}

/** giải mật biến ẩn (debrief / chế độ giáo viên) */
export function seedReveal(v: SeedVars): Record<string, string> {
  return {
    surge: String(v.surge),
    storm: `×${(v.storm / 1000).toFixed(2)}`,
    heat: `×${(v.heat / 1000).toFixed(2)}`,
    emit: `×${(v.devEmit / 1000).toFixed(2)}`,
    temper: ["nguồn nhiễu / emitters", "điện / power", "hành lang / corridor"][v.temper],
    rival: `${v.rivalRisk}‰`,
  };
}

export const B1_MIN = MIN;
