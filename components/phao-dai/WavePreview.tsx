"use client";
import { bossSkill, ELITE, ENEMIES, TOWERS, waveGroups, type EnemyKind } from "@/lib/phao-dai/config";
import type { Game } from "@/lib/phao-dai/sim";

interface Foe {
  kind: EnemyKind;
  elite: boolean;
  count: number;
}

/** Đàn quái của đợt kế, gộp theo loại; trùm và Tinh Anh đứng đầu */
export function nextFoes(g: Pick<Game, "map" | "wave">): Foe[] {
  const list: Foe[] = [];
  for (const x of waveGroups(g.map, g.wave)) {
    const had = list.find((f) => f.kind === x.kind && f.elite === !!x.elite);
    if (had) had.count += x.count;
    else list.push({ kind: x.kind, elite: !!x.elite, count: x.count });
  }
  const rank = (f: Foe) => (ENEMIES[f.kind].role === "boss" ? 0 : f.elite ? 1 : 2);
  return list.sort((a, b) => rank(a) - rank(b));
}

/** Một câu gợi ý cho đợt kế, xét theo tháp đang có */
export function waveTip(g: Game): string | null {
  const foes = nextFoes(g);
  const boss = foes.find((f) => ENEMIES[f.kind].role === "boss");
  if (boss) return bossSkill(boss.kind)?.tip ?? null;
  const own = (...kinds: string[]) => g.towers.some((t) => kinds.includes(t.kind));
  if (foes.some((f) => ENEMIES[f.kind].flying) && !g.towers.some((t) => TOWERS[t.kind].air && t.kind !== "frost")) return "Có quái bay: cần Tháp Nỏ hoặc Tháp Sét";
  const elite = foes.find((f) => f.elite);
  if (elite) return `${ELITE.names[ENEMIES[elite.kind].role]}: ${ELITE.desc[ENEMIES[elite.kind].role]}`;
  if (foes.some((f) => ENEMIES[f.kind].armor >= 4) && !own("cannon", "alchemy")) return "Quái giáp dày: Pháo Đá và Vạc Độc ăn giáp tốt";
  if (foes.some((f) => f.count >= 14) && !own("cannon", "tesla", "alchemy")) return "Bầy rất đông: cần tháp đánh lan";
  return null;
}

export function FoeFace({ kind, elite, className = "h-12 w-12 sm:h-14 sm:w-14" }: { kind: EnemyKind; elite?: boolean; className?: string }) {
  const boss = ENEMIES[kind].role === "boss";
  return (
    <span className={`relative grid shrink-0 place-items-center rounded-xl border-[2.5px] border-[#1a1530] bg-gradient-to-b ${boss ? "from-[#ff9a5a] to-[#a3203a]" : elite ? "from-[#ffe17a] to-[#b8741a]" : "from-[#7f93c9] to-[#3b4a7d]"} ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- ảnh tĩnh nhỏ, đã nén sẵn */}
      <img src={`/games/phao-dai/quai/${kind}.webp`} alt="" draggable={false} className="h-full w-full object-contain" />
      {(elite || boss) && (
        <svg viewBox="0 0 24 16" className="absolute -top-2.5 left-1/2 h-4 w-6 -translate-x-1/2" aria-hidden>
          <path d="M2 14 1 4l6 4 5-7 5 7 6-4-1 10z" fill={boss ? "#ff5a3c" : "#ffd34d"} stroke="#1a1530" strokeWidth="2" strokeLinejoin="round" />
        </svg>
      )}
    </span>
  );
}

/** Bảng "Đợt tới": mặt quái, số lượng, gợi ý; nằm ngay dưới thanh trên lúc chưa đánh */
export function WavePreview({ g, bonus }: { g: Game; bonus: number | null }) {
  const foes = nextFoes(g);
  const tip = waveTip(g);
  const text = foes.map((f) => `${f.count} ${ENEMIES[f.kind].name}${f.elite ? ` ${ELITE.names[ENEMIES[f.kind].role]}` : ""}${ENEMIES[f.kind].flying ? " (bay)" : ""}`).join(", ");
  return (
    <div className="pd-in pointer-events-none mx-auto flex w-fit max-w-full flex-col items-center gap-1" data-testid="phao-dai-next" aria-label={`Đợt tới: ${text}`}>
      {bonus != null && (
        <div className="pd-ribbon pd-ink-sm px-3 py-0.5 text-sm font-black">
          Qua đợt {g.wave}! +{bonus} vàng
        </div>
      )}
      <div className="flex items-center gap-2 rounded-2xl border-[2.5px] border-[#1a1530] bg-[#181434]/80 px-2.5 pb-1.5 pt-2.5">
        <span className="pd-ink-sm text-center text-xs font-black leading-tight text-sky-200">
          Đợt
          <br />
          tới
        </span>
        {foes.map((f) => (
          <span key={f.kind + f.elite} className="relative" title={`${ENEMIES[f.kind].name}${f.elite ? `, ${ELITE.names[ENEMIES[f.kind].role]}: ${ELITE.desc[ENEMIES[f.kind].role]}` : ""}`}>
            <FoeFace kind={f.kind} elite={f.elite} />
            <span className="pd-ink-sm absolute -bottom-1.5 -right-1.5 text-sm font-black text-white">×{f.count}</span>
            {ENEMIES[f.kind].flying && (
              <svg viewBox="0 0 24 16" className="absolute -left-2 -top-1.5 h-4 w-6" aria-label="bay">
                <path d="M2 3c6-2 12 0 20 10-5 2-9 1-12-2 0 2-1 3-2 4C6 12 3 8 2 3z" fill="#e8f6ff" stroke="#1a1530" strokeWidth="2" strokeLinejoin="round" />
              </svg>
            )}
          </span>
        ))}
      </div>
      {tip && <div className="pd-ink-sm max-w-[92vw] rounded-full bg-[#181434]/75 px-3 py-0.5 text-center text-xs font-bold text-amber-100">{tip}</div>}
    </div>
  );
}
