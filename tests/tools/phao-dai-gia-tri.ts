/** Giá trị từng loại tháp: đội hình ngẫu nhiên, hồi quy điểm theo số tháp mỗi loại */
import { playBot } from "@/lib/phao-dai/bot";
import { TOWER_KINDS, TOWERS, type TowerKind } from "@/lib/phao-dai/config";
import { MAPS } from "@/lib/phao-dai/map";
import { createRng } from "@/lib/world/rng";
const C = JSON.parse(process.env.CHINH ?? "{}") as Record<string, Record<string, number[]>>;
for (const [k, o] of Object.entries(C)) for (const [f, v] of Object.entries(o)) v.forEach((x, i) => ((TOWERS[k as TowerKind].levels[i] as unknown as Record<string, number>)[f] = x));
for (const m of MAPS) m.hpMul *= Number(process.env.HP ?? 1);
const N = Number(process.argv[2] ?? 150);
const diff = (process.argv[3] ?? "normal") as "normal";
const rate = Number(process.argv[4] ?? 0.6);
for (const map of MAPS) {
  const rng = createRng(77);
  const rows: { c: number[]; s: number; w: boolean }[] = [];
  for (let i = 0; i < N; i++) {
    const plan = Array.from({ length: 8 }, () => rng.pick(TOWER_KINDS) as TowerKind);
    const r = playBot({ difficulty: diff, correctRate: rate, questionsPerWave: 3, seed: i + 1, map, plan });
    rows.push({ c: TOWER_KINDS.map((k) => plan.filter((p) => p === k).length), s: r.won ? 10 + r.lives / 5 : r.wave, w: r.won });
  }
  const out = TOWER_KINDS.map((k, j) => {
    const by = [0, 1, 2, 3].map((n) => rows.filter((r) => (n === 3 ? r.c[j] >= 3 : r.c[j] === n)));
    return `${k}:` + by.map((b) => `${(b.reduce((a, r) => a + r.s, 0) / Math.max(1, b.length)).toFixed(1)}/${Math.round((100 * b.filter((r) => r.w).length) / Math.max(1, b.length))}%`).join(" ");
  });
  console.log(`${map.id} thắng chung ${Math.round((100 * rows.filter((r) => r.w).length) / N)}%\n  ` + out.join("\n  "));
}
