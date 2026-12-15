/** Số đo của tháp dùng chung cho phần vẽ tháp, người canh và hiệu ứng (tách riêng để test đọc được, không kéo theo React) */
import type { TowerKind } from "@/lib/phao-dai/config";

/** Đế bệ cao 0,2 */
export const BASE = 0.2;
/** Độ cao mặt sàn đỉnh tháp theo cấp: phải khớp `top` trong scripts/phao-dai-thap.py (có test) */
export const TOWER_TOP: Record<TowerKind, number[]> = {
  cannon: [0.95, 1.2, 1.5],
  tesla: [1.3, 1.55, 1.8],
  frost: [1.2, 1.45, 1.7],
  archer: [1.2, 1.45, 1.75],
  alchemy: [0.95, 1.2, 1.45],
  barracks: [0.8, 1.4, 1.85],
};
export const towerFile = (kind: TowerKind, level: number) => `thap/${kind}-${level + 1}`;
/** Phần quay về mục tiêu: nòng pháo, nỏ lớn */
const HEAD: Partial<Record<TowerKind, string>> = { cannon: "phao-dau", archer: "no-dau" };
export const headFile = (kind: TowerKind, level: number) => (HEAD[kind] ? `thap/${HEAD[kind]}-${level + 1}` : null);

/** Độ cao gốc đạn / tia sét so với mặt đất */
export function towerMuzzle(kind: TowerKind, level: number) {
  const top = BASE + TOWER_TOP[kind][level];
  return top + { cannon: 0.2, archer: 0.25, alchemy: 0.6, tesla: 1.17, frost: 1.17, barracks: 0.5 }[kind];
}
