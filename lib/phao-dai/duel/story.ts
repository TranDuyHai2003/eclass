/**
 * Trận tự kể chuyện: câu tường thuật ngắn lúc đang đánh và lời giải thích vì sao thắng thua khi hết hiệp. Thuần, chỉ đọc luật.
 * Nhìn từ phía người chơi (phe 0).
 */
import { createFight, runFight, type Dealt, type DuelEvent, type Fight } from "./fight";
import { prepare } from "./match";
import { BEATS, CALLS, SPELLS, TROOPS, TROOP_KINDS } from "./rules";
import type { MatchState, Orders, Side, TroopKind } from "./types";

export const SHORT: Record<TroopKind, string> = { guard: "Lính Gác", wolf: "Sói", archer: "Xạ Thủ", bat: "Dơi", golem: "Golem" };
const HIT: Record<TroopKind, string> = { guard: "chặn đứng", wolf: "vồ trúng", archer: "bắn rụng", bat: "rỉa", golem: "đập tan" };
const prey = (k: TroopKind) => SHORT[BEATS[k]];

export interface Line {
  text: string;
  /** Tin vui, tin xấu, tin chung */
  tone: "good" | "bad" | "info";
}

/** Kể từng hiệp: mỗi chuyện chỉ nói một lần, chuyện lớn chen được chuyện nhỏ */
export class Narrator {
  private readonly told = new Set<string>();
  private readonly kinds = new Map<number, { side: Side; kind: TroopKind }>();

  constructor(f: Fight) {
    for (const u of f.units) this.kinds.set(u.id, u);
  }

  /** Câu đáng nói nhất trong nhóm sự kiện này, hoặc null; `weight` càng lớn càng được chen ngang */
  hear(f: Fight, events: DuelEvent[]): (Line & { weight: number }) | null {
    let best: (Line & { weight: number }) | null = null;
    const say = (key: string, weight: number, text: string, tone: Line["tone"]) => {
      if (this.told.has(key) || (best && best.weight >= weight)) return;
      this.told.add(key);
      best = { text, tone, weight };
    };
    for (const e of events) {
      if (e.type === "strike" || e.type === "shoot") {
        say("meet", 1, "Hai quân giáp mặt!", "info");
        const by = this.kinds.get(e.type === "shoot" ? e.from : e.by);
        if (e.strong && by) say(`beat${by.side}${by.kind}`, 3, by.side ? `${SHORT[by.kind]} địch khắc chế ${prey(by.kind)} của em` : `${SHORT[by.kind]} của em ${HIT[by.kind]} ${prey(by.kind)}, đau gần gấp đôi!`, by.side ? "bad" : "good");
      } else if (e.type === "fall") {
        if (e.kind === "golem") say(`golem${e.side}${e.id}`, 4, e.side ? "Hạ được một Golem địch!" : "Một Golem của em đã ngã", e.side ? "good" : "bad");
        if (!f.units.some((u) => u.side === e.side)) say(`out${e.side}`, 6, e.side ? "Địch hết quân rồi, tiến lên!" : "Quân em đã hết, tháp nhà đang giữ", e.side ? "good" : "bad");
      } else if (e.type === "siege") say(`siege${e.side}`, 5, e.side ? "Quân em đang đập Pha Lê địch!" : "Địch đang đập Pha Lê nhà em!", e.side ? "good" : "bad");
      else if (e.type === "call") say(`call${e.side}${e.kind}${f.callers[e.side].left}`, 5, e.side ? `Địch ${CALLS[e.kind].name}!` : e.kind === "charge" ? "Xung phong! Đánh đau hơn 40 %" : f.callers[1].warn === "charge" || (f.callers[1].kind === "charge" && f.callers[1].until > f.t) ? "Thủ thế đúng lúc! Đỡ được một nửa" : "Thủ thế! Đỡ được gần một phần ba", e.side ? "bad" : "good");
      else if (e.type === "spell") say(`spell${e.side}`, 5, e.side ? `Địch dùng ${SPELLS[e.kind].name}!` : `${SPELLS[e.kind].name}!`, e.side ? "bad" : "good");
    }
    return best;
  }
}

export interface RoundTale {
  /** Quân có công nhất của em và phần sát thương (phần trăm) */
  hero: { kind: TroopKind; share: number } | null;
  /** Vì sao, và hiệp sau nên làm gì */
  why: string;
  next: string | null;
}

const total = (d: Dealt) => TROOP_KINDS.reduce((n, k) => n + d[k], 0);
const spent = (o: Orders, k: TroopKind) => (o.squads[k] ?? 0) * TROOPS[k].gold;
const mostOf = (o: Orders) => TROOP_KINDS.reduce((a, b) => (spent(o, b) > spent(o, a) ? b : a));

/** Đánh lại hiệp vừa xong (cùng luật, cùng lệnh) để biết ai làm được gì */
export function tellRound(m: MatchState, mine: Orders): RoundTale {
  const { ready, orders } = prepare(m, mine);
  const f = runFight(createFight(ready, orders));
  const [me, foe] = f.dealt;
  const [all, theirs] = [total(me), total(foe)];
  const top = TROOP_KINDS.reduce((a, b) => (me[b] > me[a] ? b : a));
  const hero = all > 0 ? { kind: top, share: Math.round((100 * me[top]) / all) } : null;
  const hit = (ready.sides[1].core - f.core[1]) / ready.sides[1].coreMax;
  const hurt = (ready.sides[0].core - f.core[0]) / ready.sides[0].coreMax;
  const [good, bad] = [me.strong / (all || 1), foe.strong / (theirs || 1)];
  const gear = ready.sides.map((s) => s.gear);
  const unused = f.callers[0].left;
  const enemy = mostOf(orders[1]);
  const own = mostOf(mine);

  if (hit >= hurt) {
    const why =
      good > 0.35 ? `Ra quân đúng: ${Math.round(good * 100)} % sát thương của em là đòn khắc chế.`
      : gear[0] > gear[1] ? `Khí giới của em hơn địch ${gear[0] - gear[1]} bậc nên quân em trụ lâu hơn.`
      : me.spell > all * 0.3 ? "Phép của em thả đúng chỗ địch đông."
      : `${hero ? SHORT[hero.kind] : "Quân"} của em gánh cả trận.`;
    return { hero, why, next: unused > 0 && hit < 0.2 ? `Còn ${unused} lượt Hiệu Lệnh chưa dùng: tới Pha Lê rồi hãy Xung Phong, đập đau hơn hẳn.` : null };
  }
  if (bad > 0.3 && bad > good)
    return { hero, why: `${SHORT[enemy]} của địch khắc chế quân em: ${Math.round(bad * 100)} % sát thương là đòn khắc chế.`, next: BEATS[enemy] === own ? `Bớt ${SHORT[own]} khi địch ra ${SHORT[enemy]}.` : `Xem dòng "hạ" trên thẻ: chọn quân hạ được ${SHORT[enemy]}.` };
  if (gear[1] > gear[0]) return { hero, why: `Khí giới địch bậc ${gear[1]}, của em bậc ${gear[0]}.`, next: "Mỗi câu đúng được một Pha Lê để rèn khí giới, và thêm một lượt Hiệu Lệnh." };
  if (foe.tower > theirs * 0.8) return { hero, why: "Tháp địch hạ phần lớn quân em.", next: "Thủ Thế lúc quân đi ngang tháp, hoặc ra vài Golem đi đầu đỡ đạn." };
  if (unused > 0) return { hero, why: "Hai quân ngang sức, địch hô lệnh đúng lúc hơn.", next: `Em còn ${unused} lượt Hiệu Lệnh chưa dùng. Thấy địch giơ cờ đỏ thì Thủ Thế.` };
  return { hero, why: "Hai quân ngang sức, địch nhỉnh hơn ở cuối trận.", next: m.correct < 2 ? "Trả lời đúng cả hai câu thì có thêm Hiệu Lệnh và Pha Lê." : null };
}
