/**
 * Bố cục thử tải (đo hiệu năng — docs/ai-reviews/factory-map/PLAN.md §5): nhiều dây chuyền giống nhau xếp lưới.
 *  • dây chuyền SẢN XUẤT: mỏ cát → băng → lò ép → băng → máy lắp → băng → bến (nguồn nhanh hơn máy → băng dồn, phần lớn ngủ);
 *  • dây chuyền VẬN CHUYỂN: kho → băng dài (có cua) → bến, chạy hết công suất băng → món luôn chuyển động.
 * Mặc định ≈ 5 000 ô băng, 500 máy, vài nghìn món trên băng.
 */
import { ITEM, KIND, RECIPE, type Dir } from "./defs";
import { FactorySim, type Command } from "./sim";

export interface StressOpts {
  /** số dây chuyền sản xuất (mỗi dây 2 máy) */
  prod?: number;
  /** số dây chuyền vận chuyển */
  haul?: number;
  /** số ô băng mỗi đoạn */
  seg?: number;
  /** số cột khối */
  cols?: number;
}

export function stressCommands(o: StressOpts = {}): { W: number; H: number; cmds: Command[] } {
  const prod = o.prod ?? 250;
  const haul = o.haul ?? 40;
  const seg = o.seg ?? 9;
  const cols = o.cols ?? 6;
  const blockW = seg * 2 + 6;
  const lines = prod + haul;
  const rows = Math.ceil(lines / cols);
  const W = cols * blockW;
  const H = rows * 3 + 2;
  const cmds: Command[] = [];
  const place = (x: number, y: number, kind: number, dir: Dir, p0 = 0, p1 = 0) => cmds.push({ k: "place", x, y, kind: kind as never, dir, p0, p1, locked: true });
  for (let i = 0; i < lines; i++) {
    const bx = (i % cols) * blockW + 1;
    const by = Math.floor(i / cols) * 3 + 1;
    if (i < prod) {
      let x = bx;
      place(x++, by, KIND.SOURCE, 0, ITEM.SAND, 60 * 24);
      for (let k = 0; k < seg - 1; k++) place(x++, by, KIND.BELT, 0);
      place(x++, by, KIND.MACHINE, 0, RECIPE.PRESS);
      for (let k = 0; k < seg - 1; k++) place(x++, by, KIND.BELT, 0);
      place(x++, by, KIND.MACHINE, 0, RECIPE.ASSEMBLE);
      place(x++, by, KIND.BELT, 0);
      place(x++, by, KIND.SINK, 0);
    } else {
      // vận chuyển: đi phải trên hàng by, xuống, đi trái trên hàng by + 1 → bến (có 2 ô cua)
      let x = bx;
      place(x++, by, KIND.SOURCE, 0, ITEM.CRATE, 60 * 300);
      const end = bx + blockW - 3;
      while (x < end) place(x++, by, KIND.BELT, 0);
      place(x, by, KIND.BELT, 1);
      place(x, by + 1, KIND.BELT, 2);
      x--;
      while (x > bx) place(x--, by + 1, KIND.BELT, 2);
      place(x, by + 1, KIND.SINK, 0);
    }
  }
  return { W, H, cmds };
}

/** tạo mô phỏng thử tải đã dựng sẵn */
export function makeStressSim(o: StressOpts = {}): FactorySim {
  const { W, H, cmds } = stressCommands(o);
  const sim = new FactorySim(W, H);
  sim.setup({ k: "batch", cmds });
  return sim;
}
