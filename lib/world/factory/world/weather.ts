/**
 * B1 · Thời tiết + triều có dự báo (RESEARCH_SANDBOX_CODEX.md §6.1, §11.1 biến 25–28, §11.3 "Bayes với dự báo").
 *  • Mỗi vùng 256² có chuỗi Markov `Êm / Gió / Bão / Nóng`, bước mỗi W_EPOCH = 600 tick. Ma trận cơ sở /1 000 theo bảng §6.1; xác suất
 *    CHUYỂN VÀO Bão / Nóng nhân hệ số hazard preset × hệ số seed, phần tự lưu của hàng bù để tổng giữ 1 000.
 *  • Trạng thái epoch e là HÀM THUẦN của (seed, vùng, e): bốc thăm bằng băm `(seed, vùng, epoch, biến cố)` qua LUT ngưỡng nguyên.
 *    Thời điểm camera / người chơi nhìn không tham gia bốc thăm (§9.1 "chạy xa vẫn đúng luật").
 *  • Triều: LUT 1 024 pha (nội suy bảng cos 64 hướng nguyên), chu kỳ 8 / 12 / 16 phút, biên độ 2–4 mức; nước dâng khi bão cộng triều →
 *    rủi ro ngập bãi thấp và đóng bến có tương quan.
 *  • Dự báo công khai = luỹ thừa ma trận từ trạng thái ĐÃ XÁC NHẬN (≥ thời gian cảnh báo tối thiểu phía trước) → xác suất hiển thị
 *    hiệu chuẩn được bằng tần suất (điểm Brier). Xác suất đóng bến trong một cửa sổ tính đúng bằng quy hoạch động có hấp thụ.
 * Thuần TypeScript; số thực chỉ dùng cho xác suất hiển thị / định giá (cộng-nhân IEEE tất định), trạng thái authority là số nguyên.
 */
import { TPS, type L2 } from "../defs";
import { hash4 } from "./hash";
import { COS64 } from "./gen";
import type { SeedVars } from "./b1cfg";

export const W_EPOCH = 600;
export const WS = { CALM: 0, WIND: 1, STORM: 2, HEAT: 3 } as const;
export type WState = 0 | 1 | 2 | 3;
export const WS_NAME: L2[] = [
  { vi: "Êm", en: "Calm" },
  { vi: "Gió", en: "Windy" },
  { vi: "Bão", en: "Storm" },
  { vi: "Nóng", en: "Heat" },
];
/** ma trận cơ sở /1 000 (§6.1) */
export const BASE_M: readonly (readonly number[])[] = [
  [920, 50, 20, 10],
  [250, 670, 70, 10],
  [100, 250, 650, 0],
  [80, 10, 0, 910],
];
/** mức nước ngập bãi thấp (bậc 0) */
export const FLOOD_WL = 4;
/** mức nước đóng bến = DOCK_WL + độ khuất gió của bến */
export const DOCK_WL = 5;

/** ma trận chuyển đã nhân hazard (‰ preset) × hệ số seed (‰) cho cột Bão / Nóng; hàng tổng 1 000 */
export function weatherMatrix(hazard: number, storm: number, heat: number): number[][] {
  return BASE_M.map((row, i) => {
    const r = row.slice();
    if (i !== WS.STORM) r[WS.STORM] = Math.floor((row[WS.STORM] * hazard * storm) / 1_000_000);
    if (i !== WS.HEAT) r[WS.HEAT] = Math.floor((row[WS.HEAT] * hazard * heat) / 1_000_000);
    let other = 0;
    for (let j = 0; j < 4; j++) if (j !== i) other += r[j];
    r[i] = 1000 - other;
    return r;
  });
}

/** bốc trạng thái kế tiếp từ hàng ma trận bằng số u ∈ [0, 1 000) (LUT ngưỡng nguyên) */
export function drawNext(row: readonly number[], u: number): WState {
  let acc = 0;
  for (let j = 0; j < 4; j++) {
    acc += row[j];
    if (u < acc) return j as WState;
  }
  return 3;
}

/** nhân vectơ xác suất với ma trận (‰ → xác suất thực) */
function stepDist(p: number[], M: number[][]): number[] {
  const q = [0, 0, 0, 0];
  for (let i = 0; i < 4; i++) if (p[i]) for (let j = 0; j < 4; j++) q[j] += (p[i] * M[i][j]) / 1000;
  return q;
}

export class WeatherModel {
  readonly M: number[][];
  private chains = new Map<number, number[]>();
  constructor(
    readonly seed: number,
    readonly v: SeedVars,
    hazard: number,
  ) {
    this.M = weatherMatrix(hazard, v.storm, v.heat);
  }

  /** trạng thái vùng `region` ở epoch e (thuần theo seed; cache tăng dần) */
  state(region: number, e: number): WState {
    if (e < 0) e = 0;
    let c = this.chains.get(region);
    if (!c) {
      c = [WS.CALM];
      this.chains.set(region, c);
    }
    while (c.length <= e) {
      const k = c.length - 1;
      c.push(drawNext(this.M[c[k]], hash4(this.seed, region, k, 0x77) % 1000));
    }
    return c[e] as WState;
  }
  stateAt(region: number, tick: number): WState {
    return this.state(region, Math.floor(tick / W_EPOCH));
  }
  /** test: ghi đè trạng thái epoch (chỉ để kiểm thông tin ẩn — không dùng trong luật) */
  _poke(region: number, e: number, s: WState) {
    this.state(region, e);
    this.chains.get(region)![e] = s;
  }

  /** triều 0 … biên độ (mức) — LUT 1 024 pha nội suy từ bảng cos nguyên */
  tide(tick: number): number {
    const P = this.v.tidePeriod;
    const ph = Math.floor((((tick + this.v.tidePhase) % P) * 1024) / P);
    const i = ph >> 4;
    const f = ph & 15;
    const c = COS64[i] + Math.trunc(((COS64[(i + 1) & 63] - COS64[i]) * f) / 16);
    // (1 − cos)/2 ∈ [0, 1] × biên độ, làm tròn xuống
    return Math.floor((this.v.tideAmp * (1024 - c)) / 2048);
  }
  surgeOf(s: WState): number {
    return s === WS.STORM ? this.v.surge : s === WS.WIND ? 1 : 0;
  }
  /** mực nước = triều + nước dâng của trạng thái vùng */
  wl(region: number, tick: number): number {
    return this.tide(tick) + this.surgeOf(this.stateAt(region, tick));
  }
  /** hệ số điện gió (‰) */
  static windFactor(s: WState): number {
    return s === WS.STORM ? 600 : s === WS.WIND ? 1250 : 1000;
  }
  /** hệ số tốc độ máy khoan (‰) — nắng nóng làm máy khoan quá nhiệt */
  static drillFactor(s: WState): number {
    return s === WS.HEAT ? 750 : 1000;
  }

  /** phân bố trạng thái ở các chân trời (epoch) sau epoch đã biết `e0` với trạng thái `s0` */
  forecast(s0: WState, horizons: number[]): number[][] {
    const out: number[][] = [];
    let p = [0, 0, 0, 0];
    p[s0] = 1;
    let h = 0;
    const hs = horizons.slice().sort((a, b) => a - b);
    for (const H of hs) {
      while (h < H) {
        p = stepDist(p, this.M);
        h++;
      }
      out.push(p.slice());
    }
    return out;
  }

  /**
   * Xác suất có ÍT NHẤT MỘT lần đóng bến (mực nước ≥ ngưỡng) trong cửa sổ [t0, t1), biết trạng thái ở epoch e0 (đã xác nhận) là s0.
   * Quy hoạch động có hấp thụ: ở mỗi epoch, phần khối lượng ở trạng thái làm mực nước vượt ngưỡng trong epoch đó bị hút ra.
   */
  pAnyOver(region: number, e0: number, s0: WState, t0: number, t1: number, thr: number): number {
    void region;
    let p = [0, 0, 0, 0];
    p[s0] = 1;
    let gone = 0;
    const eA = Math.floor(t0 / W_EPOCH);
    const eB = Math.floor((t1 - 1) / W_EPOCH);
    for (let e = e0; e <= eB; e++) {
      if (e > e0) p = stepDist(p, this.M);
      if (e < eA) continue;
      // triều cao nhất trong phần epoch thuộc cửa sổ (bước 20 tick)
      const a = Math.max(t0, e * W_EPOCH);
      const b = Math.min(t1, (e + 1) * W_EPOCH);
      let tmax = 0;
      for (let t = a; t < b; t += 20) tmax = Math.max(tmax, this.tide(t));
      for (let s = 0; s < 4; s++)
        if (p[s] && tmax + this.surgeOf(s as WState) >= thr) {
          gone += p[s];
          p[s] = 0;
        }
    }
    return Math.min(1, gone);
  }
}

/** tác động của thời tiết + triều tại một tick (vùng nhà): hàm thuần — dùng cho lịch cảnh báo (nhìn trước H tick) và áp dụng */
export interface Effects {
  state: WState;
  wl: number;
  flood: boolean;
  dock: [boolean, boolean];
  wind: number;
  drill: number;
}
export function effectsAt(w: WeatherModel, region: number, tick: number, shelter: [number, number], hazards: boolean): Effects {
  const state = w.stateAt(region, tick);
  const wl = w.tide(tick) + w.surgeOf(state);
  if (!hazards) return { state, wl, flood: false, dock: [false, false], wind: 1000, drill: 1000 };
  return {
    state,
    wl,
    flood: wl >= FLOOD_WL,
    dock: [wl >= DOCK_WL + shelter[0], wl >= DOCK_WL + shelter[1]],
    wind: WeatherModel.windFactor(state),
    drill: WeatherModel.drillFactor(state),
  };
}
/** hiệu ứng "QUAN SÁT" cho Hoà bình: cùng phép tính, không áp vào lõi */
export function observedAt(w: WeatherModel, region: number, tick: number, shelter: [number, number]): Effects {
  return effectsAt(w, region, tick, shelter, true);
}

export const fmtMin = (ticks: number) => Math.round(ticks / (60 * TPS));
