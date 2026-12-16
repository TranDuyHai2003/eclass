/** Bảng cân bằng "Đấu Pha Lê": node --no-experimental-strip-types -r ./tests/setup/register.cjs tests/tools/phao-dai-duel.ts [số trận] */
import { playDuel } from "@/lib/phao-dai/duel/bot";
import { createFight, runFight } from "@/lib/phao-dai/duel/fight";
import { createMatch, prepare } from "@/lib/phao-dai/duel/match";
import { TROOPS, TROOP_KINDS } from "@/lib/phao-dai/duel/rules";
import type { Home, TroopKind } from "@/lib/phao-dai/duel/types";

const N = Number(process.argv[2] ?? 300);
const D: TroopKind[][] = TROOP_KINDS.map((k, i) => [k, TROOP_KINDS[(i + 1) % 5], TROOP_KINDS[(i + 3) % 5]]);
const home = (i: number, up: Partial<Home> = {}): Home => ({ castle: 1, army: 1, towers: [{ slot: 0, kind: "cannon", level: 0 }, { slot: 1, kind: "archer", level: 0 }], defense: D[i % 5] as Home["defense"], ...up });
const row = (a: { math: number; wit: number }, b: number, mine: Partial<Home> = {}, theirs: Partial<Home> = {}) => {
  const s = [0, 0, 0, 0];
  let w = 0, r = 0, l = 0, ln = 0;
  for (let i = 0; i < N; i++) {
    const e = playDuel(home(i, mine), home(i + 2, theirs), a, b, i * 7919 + 5);
    w += e.won ? 1 : 0; r += e.rounds; s[e.stars]++;
    if (e.lead2) { ln++; l += (e.lead2 > 0) === e.won ? 1 : 0; }
  }
  return { thắng: `${Math.round((100 * w) / N)}%`, hiệp: (r / N).toFixed(1), "sao 0/1/2/3": s.map((x) => Math.round((100 * x) / N)).join("/"), "dẫn hiệp 2 thắng": `${Math.round((100 * l) / Math.max(1, ln))}%` };
};
console.table({
  "70 vs 70, khéo vừa": row({ math: 0.7, wit: 0.4 }, 0.7),
  "90 vs 60": row({ math: 0.9, wit: 0.4 }, 0.6),
  "90 vs 30": row({ math: 0.9, wit: 0.4 }, 0.3),
  "60 khéo vs 90": row({ math: 0.6, wit: 1 }, 0.9),
  "70 khéo vs 70": row({ math: 0.7, wit: 1 }, 0.7),
  "70 bừa vs 70": row({ math: 0.7, wit: 0 }, 0.7),
  "0 vs 70": row({ math: 0, wit: 0.4 }, 0.7),
  "70 nhà cấp 3 vs cấp 1": row({ math: 0.7, wit: 0.4 }, 0.7, { castle: 3, army: 3 }),
  "70, địch 4 tháp cấp 3": row({ math: 0.7, wit: 0.4 }, 0.7, {}, { towers: [0, 1, 2, 3].map((slot) => ({ slot, kind: (["cannon", "archer", "tesla", "frost"] as const)[slot], level: 2 })) }),
});
// từng cặp quân, cùng số vàng (240), không tháp: phần Pha Lê đã đập (xanh − đỏ)
const bare = (): Home => ({ castle: 1, army: 1, towers: [], defense: ["guard", "guard", "guard"] });
const duel = (a: TroopKind, b: TroopKind) => {
  const m = createMatch(bare(), bare(), 1, 0);
  const sq = (k: TroopKind) => ({ squads: { [k]: Math.floor(240 / TROOPS[k].gold) }, gear: 0, spell: null });
  const p = prepare(m, { squads: {}, gear: 0, spell: null });
  const f = runFight(createFight(p.ready, [sq(a), sq(b)]));
  return `${Math.round(240 - f.core[1])}-${Math.round(240 - f.core[0])} k${f.kills[0]}:${f.kills[1]} ${f.t.toFixed(0)}s`;
};
console.table(Object.fromEntries(TROOP_KINDS.map((a) => [a, Object.fromEntries(TROOP_KINDS.map((b) => [b, duel(a, b)]))])));
// nhà mới của người chơi gặp ba nhà máy
import { botHome, BOTS, newHome } from "@/lib/phao-dai/duel/home";
const vsBots = (math: number, wit: number) =>
  Object.fromEntries(
    (["easy", "normal", "hard"] as const).map((lv) => {
      let w = 0;
      for (let i = 0; i < N; i++) w += playDuel(newHome(), botHome(lv, newHome(), i * 7919 + 13), { math, wit }, BOTS[lv].skill, i * 7919 + 5).won ? 1 : 0;
      return [BOTS[lv].name, `${Math.round((100 * w) / N)}%`];
    }),
  );
console.table(Object.fromEntries([0, 0.3, 0.6, 0.9].flatMap((m) => [0.4, 1].map((w) => [`đúng ${m * 100}%, ${w === 1 ? "luôn khắc chế" : "khéo vừa"}`, vsBots(m, w)]))));
