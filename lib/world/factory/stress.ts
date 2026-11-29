/**
 * Bố cục thử tải (đo hiệu năng — docs/ai-reviews/factory-map/PLAN.md §5): nhiều dây chuyền giống nhau xếp lưới.
 *  • dây chuyền SẢN XUẤT: mỏ cát → băng → lò ép → băng → máy lắp → băng → bến (nguồn nhanh hơn máy → băng dồn, phần lớn ngủ);
 *  • dây chuyền VẬN CHUYỂN: kho → băng dài (có cua) → bến, chạy hết công suất băng → món luôn chuyển động.
 * Mặc định ≈ 5 000 ô băng, 500 máy, vài nghìn món trên băng.
 */
import { INS, ITEM, KIND, RECIPE, SPLIT_MODE, type Dir } from "./defs";
import { FactorySim, type Command } from "./sim";

export interface StressOpts {
  /** 2 = bố cục thử tải bộ luật 2 (stressCommands2) */
  ruleset?: 1 | 2;
  /** bộ luật 2: số mô-đun (mỗi mô-đun 34 thực thể) */
  modules?: number;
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

/**
 * Thử tải bộ luật 2: mô-đun 28 × 3 ô, 34 thực thể, lặp lưới. Hàng giữa: mỏ cát → băng → TAY → lò ép → băng → TAY → băng nhanh →
 * HẦM (d = 4) → băng → bộ chia ƯU TIÊN → máy lắp → băng → bến. Hàng trên: 4 cột sứ (cách 6) + trạm 80 W + guồng 40 W + bến tràn.
 * Hàng dưới: băng → băng → TAY DÀI → bến. Lưới điện: các mô-đun cột nối nhau (Manhattan 3) thành vài mạng lớn. Máy chạy liên tục
 * (hẹn giờ), tay quay liên tục, băng phần lớn nén (ngủ) — tải "xưởng nhiều cổng đang thức" của §5.
 */
export function stressCommands2(o: StressOpts = {}): { W: number; H: number; cmds: Command[] } {
  const modules = o.modules ?? 600;
  const cols = o.cols ?? 8;
  const MW = 28;
  const rows = Math.ceil(modules / cols);
  const W = cols * MW;
  const H = rows * 3;
  const cmds: Command[] = [];
  const P = (x: number, y: number, kind: number, dir: number, p0 = 0, p1 = 0) => cmds.push({ k: "place", x, y, kind: kind as never, dir: dir as Dir, p0, p1, locked: true });
  for (let i = 0; i < modules; i++) {
    const bx = (i % cols) * MW;
    const y0 = Math.floor(i / cols) * 3;
    const y = y0 + 1;
    const y2 = y0 + 2;
    P(bx, y, KIND.SOURCE, 0, ITEM.SAND, 30 * 60);
    for (let x = 1; x <= 3; x++) P(bx + x, y, KIND.BELT, 0);
    P(bx + 4, y, KIND.INSERTER, 0, INS.NORMAL);
    P(bx + 5, y, KIND.MACHINE, 0, RECIPE.PRESS);
    P(bx + 6, y, KIND.BELT, 0);
    P(bx + 7, y, KIND.INSERTER, 0, INS.FILTER, ITEM.CORE);
    for (let x = 8; x <= 11; x++) P(bx + x, y, KIND.BELT, 0, 1);
    P(bx + 12, y, KIND.BELT, 0);
    P(bx + 13, y, KIND.BELT, 0);
    cmds.push({ k: "pair", x: bx + 14, y, kind: KIND.TUNNEL as never, dir: 0, len: 4, locked: true });
    for (let x = 19; x <= 21; x++) P(bx + x, y, KIND.BELT, 0);
    P(bx + 22, y, KIND.SPLIT, 0, SPLIT_MODE.PRIORITY, 1);
    P(bx + 23, y, KIND.MACHINE, 0, RECIPE.ASSEMBLE);
    P(bx + 24, y, KIND.BELT, 0);
    P(bx + 25, y, KIND.SINK, 0);
    // hàng trên: điện + bến tràn (ngả trái của bộ chia)
    for (const x of [5, 11, 17, 23]) P(bx + x, y0, KIND.POLE, 0);
    P(bx + 4, y0, KIND.GEN, 0, 80);
    P(bx + 24, y0, KIND.GEN, 0, 40);
    P(bx + 22, y0, KIND.SINK, 0);
    // hàng dưới: ngả phải → băng → tay dài vượt một ô → bến
    P(bx + 22, y2, KIND.BELT, 0);
    P(bx + 23, y2, KIND.BELT, 0);
    P(bx + 24, y2, KIND.INSERTER, 0, INS.LONG);
    P(bx + 26, y2, KIND.SINK, 0);
  }
  return { W, H, cmds };
}

/** tạo mô phỏng thử tải đã dựng sẵn */
export function makeStressSim(o: StressOpts = {}): FactorySim {
  if (o.ruleset === 2) {
    const { W, H, cmds } = stressCommands2(o);
    const sim = new FactorySim(W, H, { ruleset: 2, gridPower: true });
    sim.setup({ k: "batch", cmds });
    return sim;
  }
  const { W, H, cmds } = stressCommands(o);
  const sim = new FactorySim(W, H);
  sim.setup({ k: "batch", cmds });
  return sim;
}
