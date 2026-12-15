/** In ma trận cân bằng (bot) cho mọi bản đồ: node --no-experimental-strip-types -r ./tests/setup/register.cjs tests/tools/phao-dai-balance.ts */
import { playBot } from "@/lib/phao-dai/bot";
import { MAPS } from "@/lib/phao-dai/map";
const only = process.argv[2];
const rows: string[] = [];
for (const map of MAPS.filter((m) => !only || m.id === only)) {
  rows.push(`── ${map.name} (hp×${map.hpMul})`);
  for (const difficulty of ["easy", "normal", "hard"] as const)
    for (const [rate, q] of [[0, 0], [0.5, 3], [0.7, 3], [0.9, 4], [1, 5]] as const) {
      const rs = [1, 2, 3].map((seed) => playBot({ difficulty, correctRate: rate, questionsPerWave: q, seed, map }));
      rows.push(`${difficulty.padEnd(6)} rate=${rate} q=${q} → ${rs.map((r) => (r.won ? `WIN(${r.lives})` : `lose@${r.wave}`)).join(" ")}`);
    }
}
console.log(rows.join("\n"));

// So từng cách chơi: chỉ một loại tháp, và đủ loại (độ khó Vừa, đúng 70%)
import { TOWER_KINDS, type TowerKind } from "@/lib/phao-dai/config";
const MIX: Record<string, TowerKind[]> = {
  ...Object.fromEntries(TOWER_KINDS.map((k) => [`chỉ ${k}`, Array<TowerKind>(8).fill(k)])),
  "ba loại cũ": ["cannon", "tesla", "frost", "cannon", "tesla", "cannon", "frost", "tesla"],
  "không lính": ["cannon", "archer", "frost", "alchemy", "tesla", "cannon", "archer", "tesla"],
  "hai trại": ["barracks", "cannon", "archer", "alchemy", "barracks", "tesla", "cannon", "archer"],
};
for (const map of MAPS.filter((m) => !only || m.id === only))
  for (const [name, plan] of Object.entries(MIX)) {
    const rs = [1, 2, 3].map((seed) => playBot({ difficulty: "normal", correctRate: 0.7, questionsPerWave: 3, seed, map, plan }));
    console.log(`${map.id.padEnd(7)} ${name.padEnd(14)} ${rs.map((r) => (r.won ? `WIN(${r.lives})` : `lose@${r.wave}`)).join(" ")}`);
  }
