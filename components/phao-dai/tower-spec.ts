/** Số đo của tháp dùng chung cho phần vẽ tháp, người canh và hiệu ứng (tách riêng để test đọc được, không kéo theo React) */
import type { TowerKind } from "@/lib/phao-dai/config";

type Branch = 0 | 1 | null | undefined;

/** Đế bệ cao 0,2 */
export const BASE = 0.2;
/** Bậc mô hình: 0…2 = cấp 1…3; 3, 4 = cấp 4 theo hướng 0, 1 */
export const tierOf = (level: number, branch?: Branch) => (branch == null ? level : 3 + branch);
/** Độ cao mặt sàn đỉnh tháp theo bậc: phải khớp TOP, TOP4 trong scripts/phao-dai-thap.py (có test) */
export const TOWER_TOP: Record<TowerKind, number[]> = {
  cannon: [0.95, 1.2, 1.5, 1.3, 1.45],
  tesla: [1.3, 1.55, 1.8, 1.7, 1.8],
  frost: [1.2, 1.45, 1.7, 1.5, 1.55],
  archer: [1.2, 1.45, 1.75, 1.4, 1.75],
  alchemy: [0.95, 1.2, 1.45, 1.5, 1.35],
  barracks: [0.8, 1.4, 1.85, 1.75, 1.5],
};
const NAME = ["1", "2", "3", "4a", "4b"];
export const towerFile = (kind: TowerKind, tier: number) => `thap/${kind}-${NAME[tier]}`;
/** Phần quay về mục tiêu: nòng pháo, nỏ lớn */
const HEAD: Partial<Record<TowerKind, string>> = { cannon: "phao-dau", archer: "no-dau" };
export const headFile = (kind: TowerKind, tier: number) => (HEAD[kind] ? `thap/${HEAD[kind]}-${NAME[tier]}` : null);

/** Phần tự quay của cấp 4: cao bao nhiêu so với chân tháp; khớp SPINS trong scripts/phao-dai-thap.py. Nòng xoay Liên Thanh gắn trên đầu pháo */
export const SPIN: Partial<Record<TowerKind, Partial<Record<number, number>>>> = {
  cannon: { 4: 0 },
  tesla: { 3: TOWER_TOP.tesla[3] + 1.66, 4: TOWER_TOP.tesla[4] + 1.75 },
  frost: { 3: 0, 4: TOWER_TOP.frost[4] + 1.75 },
};
export const spinFile = (kind: TowerKind, tier: number) => (SPIN[kind]?.[tier] === undefined ? null : `thap/xoay-${kind}-${NAME[tier]}`);
/** Trục nòng xoay Liên Thanh so với gốc đầu pháo, và độ ngẩng (rad) */
export const GATLING = { at: [0, 0.468, -0.12] as const, tilt: -Math.atan(0.22) };

/** Mọi mô hình của một loại tháp ở một bậc */
export const tierFiles = (kind: TowerKind, tier: number) => [towerFile(kind, tier), headFile(kind, tier), spinFile(kind, tier)].filter((f): f is string => !!f);

/** Độ cao gốc đạn / tia sét so với mặt đất */
export function towerMuzzle(kind: TowerKind, level: number, branch?: Branch) {
  const tier = tierOf(level, branch);
  const top = BASE + TOWER_TOP[kind][tier];
  const own: Partial<Record<TowerKind, number[]>> = { cannon: [0.62, 0.42], archer: [0.5, 0.45], tesla: [1.35, 1.6], frost: [1.3, 1.4] };
  return top + ((tier > 2 && own[kind]?.[tier - 3]) || { cannon: 0.2, archer: 0.25, alchemy: 0.6, tesla: 1.48, frost: 1.35, barracks: 0.5 }[kind]);
}
