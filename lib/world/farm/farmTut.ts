/**
 * Hướng dẫn đầu vào Làng Bến Mây (chơi thử mù 1/12 · G4: trong farm chỉ có hướng dẫn chung của thế giới, không dạy cuốc / gieo / tưới).
 * Thuần (test: tests/world/farmQaFix.test.ts) — cảnh / HUD ở components/world/scene/farm/farmTut.tsx.
 * Năm bước ngắn kiểu game, mỗi bước chỉ vào MỘT chỗ trong cảnh (mũi tên vàng), tự sang bước khi người chơi làm đúng việc:
 *   0 ra ruộng (theo gợi ý hướng G2 `wayToField`) → 1 cuốc → 2 gieo → 3 tưới → 4 đợi lớn (bấm "Xong").
 * Làm vượt bước (vd. gieo luôn vào ô xới sẵn khi đang ở bước cuốc) thì nhảy tới bước sau việc đó. Bỏ qua được bất cứ lúc nào.
 */
import { FIELD, cellOf, tillable, wayToField } from "./farmLayout";
import { tileAt, type ActionKind, type FarmState } from "./farmSim";

export const TUT_STEPS = ["walk", "till", "plant", "water", "grow"] as const;
export type TutStep = (typeof TUT_STEPS)[number];
/** −1 = đã xong / bỏ qua */
export const TUT_DONE = -1;
export const TUT_KEY = "world.farm.tut";

/** đọc tiến độ đã lưu ("done" hoặc số bước); chưa có → null (lần đầu) */
export function parseTut(raw: string | null): number | null {
  if (raw === null) return null;
  if (raw === "done") return TUT_DONE;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 && n < TUT_STEPS.length ? n : null;
}

/** bước bắt đầu khi vào farm: đã xong → giữ xong; lần đầu mà đã có cây tự trồng (người chơi cũ) → coi như xong */
export function tutStart(saved: number | null, s: FarmState): number {
  if (saved !== null) return saved;
  return s.tiles.some((t) => t.crop?.mine) ? TUT_DONE : 0;
}

/** sau một hành động thành công trên ô: nhảy tới bước kế của việc vừa làm (không lùi) */
export function tutAfterAct(step: number, kind: ActionKind, onCrop: boolean): number {
  if (step < 0) return step;
  const next = kind === "till" ? 2 : kind === "plant" ? 3 : kind === "water" && onCrop ? 4 : -2;
  return next < 0 ? step : Math.max(step, next);
}

/** bước "ra ruộng": vào tới trong rào thì sang bước cuốc */
export function tutAfterMove(step: number, x: number, z: number): number {
  return step === 0 && wayToField(x, z) === null ? 1 : step;
}

export type Cell = { x: number; z: number };
/** ô trồng được trong ruộng rào (tâm ô lưới 1 m) */
export function fieldCells(): Cell[] {
  const out: Cell[] = [];
  for (let x = cellOf(FIELD.x0); x < FIELD.x1; x += 1)
    for (let z = cellOf(FIELD.z0); z < FIELD.z1; z += 1) if (tillable(x, z)) out.push({ x, z });
  return out;
}
let CELLS: Cell[] | null = null;
const near = (list: Cell[], x: number, z: number, minD = 0): Cell | null => {
  let best: Cell | null = null;
  let bd = Infinity;
  for (const c of list) {
    const d = Math.hypot(c.x - x, c.z - z);
    if (d >= minD && d < bd) {
      bd = d;
      best = c;
    }
  }
  return best;
};
const same = (a: Cell | null | undefined, b: Cell | null | undefined) => !!a && !!b && Math.abs(a.x - b.x) < 0.01 && Math.abs(a.z - b.z) < 0.01;

/**
 * Chỗ mũi tên chỉ vào cho bước `step` (người chơi ở (px, pz)). `prev` = chỗ đang chỉ (giữ nguyên nếu còn đúng — mũi tên không nhảy
 * theo từng bước chân); `mem` = ô vừa cuốc / vừa gieo (bước sau chỉ đúng ô ấy).
 */
export function tutTarget(step: number, s: FarmState, px: number, pz: number, prev: Cell | null, mem: { tilled?: Cell; planted?: Cell }): Cell | null {
  const t = (c: Cell) => tileAt(s, c.x, c.z);
  switch (TUT_STEPS[step]) {
    case "walk": {
      const w = wayToField(px, pz);
      return w ? { x: w.x, z: w.z } : null;
    }
    case "till": {
      const free = (c: Cell) => !t(c);
      if (prev && free(prev) && tillable(prev.x, prev.z)) return prev;
      // ô trống gần nhất (không phải ô đang đứng lên)
      return near((CELLS ??= fieldCells()).filter(free), px, pz, 0.6) ?? near(CELLS.filter(free), px, pz);
    }
    case "plant": {
      const empty = (c: Cell) => {
        const tt = t(c);
        return !!tt && !tt.crop;
      };
      if (mem.tilled && empty(mem.tilled)) return mem.tilled;
      if (prev && empty(prev)) return prev;
      return near(s.tiles.filter((tt) => !tt.crop), px, pz);
    }
    case "water": {
      const dry = (c: Cell) => {
        const tt = t(c);
        return !!tt?.crop && !tt.crop.dead && tt.wet <= 0;
      };
      if (mem.planted && dry(mem.planted)) return mem.planted;
      if (prev && dry(prev)) return prev;
      return near(
        s.tiles.filter((tt) => tt.crop?.mine && !tt.crop.dead && tt.wet <= 0),
        px,
        pz,
      );
    }
    case "grow":
      return mem.planted && t(mem.planted)?.crop ? mem.planted : prev;
    default:
      return null;
  }
}
export { same as sameCell };
