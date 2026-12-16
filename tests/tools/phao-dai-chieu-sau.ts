/**
 * Đo phần chiều sâu của thủ thành (PLAN-gameplay mục 3): tỉ lệ thắng theo độ khó, từng hướng cấp 4, từng Phước Lành, gọi sớm, Vô Tận.
 * node --no-experimental-strip-types -r ./tests/setup/register.cjs tests/tools/phao-dai-chieu-sau.ts [khó|hướng|lành|sớm|vôtận] [số trận]
 */
import { playBot, type BotOptions } from "@/lib/phao-dai/bot";
import { PERKS, PERK_IDS, TOWERS, TOWER_KINDS, type TowerKind } from "@/lib/phao-dai/config";
import { MAPS } from "@/lib/phao-dai/map";
import { createRng } from "@/lib/world/rng";

const what = process.argv[2] ?? "khó";
const N = Number(process.argv[3] ?? 40);
/** Đội hình hợp lý ngẫu nhiên: 8 bệ, đủ ít nhất 4 loại */
const plans = (() => {
  const rng = createRng(5);
  return Array.from({ length: N }, () => {
    for (;;) {
      const p = Array.from({ length: 8 }, () => rng.pick(TOWER_KINDS) as TowerKind);
      if (new Set(p).size >= 4 && p.slice(0, 3).some((k) => k !== "frost" && k !== "barracks")) return p;
    }
  });
})();
const run = (o: BotOptions) => {
  const rs = plans.map((plan, i) => playBot({ ...o, plan, seed: i + 1 }));
  const win = rs.filter((r) => r.won).length / N;
  const score = rs.reduce((n, r) => n + (r.won ? 10 + r.lives / 5 : r.wave), 0) / N;
  return { win, score, text: `${String(Math.round(win * 100)).padStart(3)}% (${score.toFixed(1)})`, rs };
};

for (const map of MAPS) {
  console.log(`── ${map.name} (máu ×${map.hpMul})`);
  if (what === "khó")
    for (const difficulty of ["easy", "normal", "hard"] as const)
      console.log(difficulty.padEnd(7), [[0, 0], [0.5, 3], [0.7, 3], [0.9, 4], [1, 5]].map(([correctRate, questionsPerWave]) => `${correctRate * 100}%×${questionsPerWave}: ${run({ map, difficulty, correctRate, questionsPerWave }).text}`).join("  "));
  if (what === "hướng") {
    // ba tháp loại k ở ba bệ tốt nhất, đánh Vô Tận: càng đi xa thì hướng đó càng khoẻ
    const far = (k: TowerKind, branch: BotOptions["branch"]) => {
      const rest = TOWER_KINDS.filter((x) => x !== k);
      const w = Array.from({ length: N }, (_, i) => playBot({ map, difficulty: "easy", correctRate: 0.9, questionsPerWave: 5, seed: i + 1, plan: [k, rest[i % 5], k, rest[(i + 1) % 5], k, rest[(i + 2) % 5], rest[(i + 3) % 5], rest[(i + 4) % 5]], branch, endlessTo: 70 }).wave);
      return (w.reduce((a, b) => a + b, 0) / N).toFixed(1);
    };
    for (const k of TOWER_KINDS) console.log(k.padEnd(10), `không cấp 4: ${far(k, "none")}`, ...([0, 1] as const).map((b) => `  ${TOWERS[k].branches[b].name}: ${far(k, { [k]: b })}`));
  }
  if (what === "lành") {
    const o = { map, difficulty: "hard" as const, correctRate: 0.7, questionsPerWave: 3 };
    console.log("không lấy lá nào".padEnd(34), run({ ...o, perk: "none" }).text, " ngẫu nhiên", run(o).text);
    for (const id of PERK_IDS) {
      const r = run({ ...o, perk: id });
      const has = r.rs.filter((x) => x.perks.includes(id));
      console.log(PERKS[id].name.padEnd(18), `có lá: ${has.length}/${N} thắng ${Math.round((100 * has.filter((x) => x.won).length) / Math.max(1, has.length))}%   chung ${r.text}`);
    }
  }
  if (what === "sớm") for (const early of [false, true]) console.log(early ? "gọi sớm" : "không   ", run({ map, difficulty: "normal", correctRate: 0.6, questionsPerWave: 3, early }).text);
  if (what === "vôtận") {
    const r = run({ map, difficulty: "normal", correctRate: 0.8, questionsPerWave: 4, endlessTo: 60 });
    const w = r.rs.map((x) => x.wave).sort((a, b) => a - b);
    console.log("tới đợt: thấp nhất", w[0], "giữa", w[w.length >> 1], "cao nhất", w.at(-1));
  }
}
