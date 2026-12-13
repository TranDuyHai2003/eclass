import { playBot } from "@/lib/phao-dai/bot";
const rows: string[] = [];
for (const difficulty of ["easy", "normal", "hard"] as const)
  for (const [rate, q] of [[0, 0], [0.5, 3], [0.7, 3], [0.9, 4], [1, 5]] as const) {
    const rs = [1, 2, 3].map((seed) => playBot({ difficulty, correctRate: rate, questionsPerWave: q, seed }));
    rows.push(`${difficulty.padEnd(6)} rate=${rate} q=${q} → ${rs.map((r) => (r.won ? `WIN(${r.lives})` : `lose@${r.wave}`)).join(" ")} crystals=${rs[0].crystalsEarned}`);
  }
console.log(rows.join("\n"));
