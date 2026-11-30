/**
 * A3 · Hộp kính — sổ đăng ký mô hình / thiết bị (một nguồn cho lõi, test, giao diện).
 * Thêm máy mới: viết ModelDef (models/*.ts) rồi thêm vào MODELS — checkDef + test định mức tự áp.
 */
import { KIND } from "../defs";
import type { ModelDef } from "./model";
import { PHYSICS_LAB, gasBulb, heatTwoNode, hoistPulley, lensThin, pipePoiseuille, rcStep, resonanceString, wheelFlume } from "./models/physics";
import { INSTRUMENTS, beltMeter, crackerPorts, curveFitTool, cutScanner, doeTool, gridShare, machineRhythm, stockClock } from "./models/instruments";

export { gasBulb, heatTwoNode, hoistPulley, lensThin, pipePoiseuille, rcStep, resonanceString, wheelFlume, beltMeter, crackerPorts, curveFitTool, cutScanner, doeTool, gridShare, machineRhythm, stockClock };

/** mọi mô hình — THỨ TỰ CỐ ĐỊNH (chỉ thêm vào cuối: chỉ số dùng trong băm của phòng thí nghiệm) */
export const MODELS: readonly ModelDef[] = [...INSTRUMENTS, ...PHYSICS_LAB];
export const MODEL_BY_ID: ReadonlyMap<string, ModelDef> = new Map(MODELS.map((m) => [m.id, m]));
export const modelIndex = (id: string) => MODELS.findIndex((m) => m.id === id);

/** đợt máy đầu (§5.1 Toán · §5.2 Vật lý) — đếm cho báo cáo / bảng */
export const MATH_DEVICES = MODELS.filter((m) => m.branch === "M");
export const PHYSICS_DEVICES = MODELS.filter((m) => m.branch === "P");

/** thiết bị bàn thử tương ứng của một công trình (để "xem trên bàn thử" — vd. Guồng Máng ↔ wheel.flume) */
export function labTwinOf(kind: number, p0: number): ModelDef | null {
  if (kind === KIND.GEN && p0 <= 40) return wheelFlume;
  return null;
}
