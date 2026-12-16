"use client";
/** Kết quả một hiệp và tổng kết trận. Khen điều cụ thể em làm được; thua thì động viên và nhắc là không mất gì. */
import { useMemo, type ReactNode } from "react";
import type { RoundRes } from "@/lib/phao-dai/duel/api";
import { storageCap } from "@/lib/phao-dai/duel/home";
import { RULES, TROOP_KINDS, TROOPS } from "@/lib/phao-dai/duel/rules";
import { tellRound } from "@/lib/phao-dai/duel/story";
import type { MatchState, Orders } from "@/lib/phao-dai/duel/types";
import { StoneIcon } from "../icons";
import { Stars } from "../ui";
import { Art, percent, Stone, TroopBadge } from "./bits";
import type { Notes } from "./notes";

const lost = (before: number, after: number, max: number) => percent(before, max) - percent(after, max);

function Army({ label, orders }: { label: string; orders: Orders }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-20 shrink-0 text-left text-[13px] font-bold leading-tight text-slate-200">{label}</span>
      <span className="flex flex-wrap gap-1.5">
        {TROOP_KINDS.filter((k) => orders.squads[k]).map((k) => (
          <span key={k} className="relative" aria-label={`${orders.squads[k]} đội ${TROOPS[k].name}`}>
            <TroopBadge kind={k} className="h-9 w-9" />
            <span className="pd-ink-sm absolute -bottom-1 -right-1 rounded-full border-2 border-[#1a1530] bg-amber-500 px-1 text-[11px] font-black leading-[14px]">×{orders.squads[k]}</span>
          </span>
        ))}
      </span>
    </div>
  );
}

export function RoundEnd({ res, before, mine, onNext }: { res: RoundRes; before: MatchState; /** Lệnh của em, kể cả các lệnh đã hô */ mine: Orders; onNext: () => void }) {
  const max = before.sides.map((s) => s.coreMax);
  const hit = lost(res.coreBefore[1], res.coreAfter[1], max[1]);
  const hurt = lost(res.coreBefore[0], res.coreAfter[0], max[0]);
  const title = hit > hurt ? "Hiệp này em thắng thế!" : hit === hurt ? (res.kills[0] > res.kills[1] ? "Em hạ được nhiều quân hơn" : "Hai bên ngang nhau") : "Đối phương lấn tới";
  const tale = useMemo(() => tellRound(before, mine), [before, mine]);
  const next = before.round + 1;
  return (
    <div className="absolute inset-0 z-20 flex items-end justify-center p-3 sm:items-center" data-testid="duel-round-end" role="dialog" aria-modal="true" aria-label={`Kết quả hiệp ${before.round}`}>
      {/* điện thoại cầm ngang: hai cột cho vừa chiều cao */}
      <div className="pd-panel pd-in w-full max-w-md p-4 text-center [@media(max-height:500px)]:max-w-2xl [@media(max-height:500px)]:p-3">
        <h2 className="pd-ink text-2xl font-black leading-tight text-amber-200">
          <span className="pd-ink-sm mr-2 align-middle text-[14px] font-bold text-sky-200 [@media(min-height:501px)]:block">Hiệp {before.round}</span>
          {title}
        </h2>
        <div className="mt-2.5 grid gap-2.5 [@media(max-height:500px)]:grid-cols-2">
          <div className="space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <Box label="Pha Lê đối phương" value={hit ? `−${hit}%` : "0%"} cls="text-lime-300" />
              <Box label="Pha Lê nhà em" value={hurt ? `−${hurt}%` : "0%"} cls={hurt ? "text-rose-300" : "text-white"} />
            </div>
            <div className="space-y-2 rounded-2xl bg-[#141034]/45 p-2">
              <Army label="Em đã ra" orders={mine} />
              <Army label="Đối phương" orders={res.foeOrders} />
            </div>
          </div>
          <div className="flex flex-col gap-2.5">
            <div className="flex flex-1 items-center gap-2.5 rounded-2xl bg-[#141034]/45 p-2 text-left" data-testid="duel-tale">
              {tale.hero && (
                <span className="shrink-0 text-center text-[11px] font-bold leading-tight text-amber-200" title="Quân gây nhiều sát thương nhất">
                  <TroopBadge kind={tale.hero.kind} className="mx-auto h-12 w-12" />
                  công {tale.hero.share}%
                </span>
              )}
              <p className="text-sm font-semibold leading-snug text-slate-100">
                {tale.why}
                {tale.next && <span className="mt-1 block text-lime-200">{tale.next}</span>}
                {next === RULES.sudden && <span className="mt-1 block text-orange-200">Từ hiệp sau đập Pha Lê đau gấp đôi.</span>}
              </p>
            </div>
            <button type="button" autoFocus onClick={onNext} data-testid="duel-next" className="pd-btn pd-green pd-ink w-full shrink-0 py-2 text-xl">
              Sang hiệp {next}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Một câu khen nói đúng việc em làm tốt nhất trong trận */
function praise(res: RoundRes, notes: Notes): string {
  const { totalAsked: asked, totalCorrect: ok, sides } = res.state;
  const best = [...notes.rounds].sort((a, b) => b.hit - a.hit)[0];
  const smart = notes.rounds.filter((r) => r.smart).length;
  if (asked >= 4 && ok / asked >= 0.8) return `Em trả lời đúng ${ok} trên ${asked} câu. Nhờ vậy đạo quân của em mạnh hẳn lên.`;
  if (res.end!.stars === 3) return `Em phá vỡ Pha Lê mà nhà mình vẫn còn ${percent(sides[0].core, sides[0].coreMax)} %. Công giỏi, giữ cũng giỏi!`;
  if (smart >= 3) return `${smart} hiệp em ra đúng quân khắc chế. Em đọc trinh sát rất tốt.`;
  if (best && best.hit >= 10) return `Hiệp ${best.round} là hiệp hay nhất: ${best.main ? `${TROOPS[best.main].name} của em` : "quân của em"} phá được ${best.hit} % Pha Lê.`;
  if (ok) return `Em trả lời đúng ${ok} câu, mỗi câu đều thành Tinh Thạch mang về.`;
  return "Em đã đánh trọn trận. Trả lời thêm câu hỏi thì quân sẽ mạnh lên rất nhanh.";
}

export function MatchResult({ res, foe, notes, onLobby, onAgain, again }: { res: RoundRes; foe: string; notes: Notes; onLobby: () => void; onAgain: () => void; again: string | null }) {
  const end = res.end!;
  const full = end.stone >= storageCap(res.state.sides[0].home.castle);
  const title = end.stars === 3 ? "Đại thắng!" : end.stars === 2 ? "Phá vỡ Pha Lê!" : end.won ? (end.stars ? "Công thành công!" : "Em nhỉnh hơn!") : end.damage >= 30 ? "Suýt nữa thôi!" : "Lần sau sẽ khác!";
  const total = end.loot + end.prize + end.fromAnswers;
  const { totalAsked, totalCorrect } = res.state;
  // chủ đề sai từ 2 câu, hoặc sai hết khi chỉ gặp một lần trong trận sai quá nửa
  const review = Object.entries(notes.topics)
    .filter(([, [ok, bad]]) => bad >= 2 && bad >= ok)
    .sort((a, b) => b[1][1] - a[1][1])
    .slice(0, 2)
    .map(([name]) => name);
  if (!review.length && totalAsked >= 4 && totalCorrect * 2 < totalAsked) {
    const worst = Object.entries(notes.topics).find(([, [ok, bad]]) => bad > ok);
    if (worst) review.push(worst[0]);
  }
  return (
    <div className={`absolute inset-0 z-20 pd-scroll grid place-items-center p-3 ${end.won ? "bg-[#0d0a24]/45" : "bg-[#0d0a24]/65"}`} data-testid="duel-end" data-won={end.won} role="dialog" aria-modal="true" aria-label="Tổng kết trận">
      <div className="pd-panel pd-in grid w-full max-w-md gap-3 p-3 text-center sm:max-w-3xl sm:grid-cols-[5fr_6fr] sm:gap-4 sm:p-4">
        <div className="flex flex-col items-center justify-between gap-2">
          <Art name={end.won ? "thang" : "thua"} className="max-h-[22dvh] w-full rounded-2xl border-[2.5px] border-[#1a1530] object-cover sm:max-h-none sm:min-h-0 sm:flex-1 [@media(max-height:500px)]:sm:max-h-[128px]" />
          <div>
            <Stars n={end.stars} />
            <h2 className={`pd-ink mt-1 text-balance text-2xl font-black leading-tight sm:text-3xl ${end.won ? "text-amber-200" : "text-sky-200"}`}>{title}</h2>
            <p className="mt-1 text-[14px] font-semibold leading-snug text-slate-100">
              Phá được <b className="text-white">{end.damage} %</b> Pha Lê của {foe}.
              {!end.won && " Em không mất gì cả, nhà và kho vẫn nguyên."}
            </p>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-2.5">
          <div className="rounded-2xl bg-[#141034]/55 p-2.5">
            <div className="flex items-center justify-center gap-2">
              <Art name="ruong" className="h-12 w-12 object-contain">
                <StoneIcon className="h-9 w-9" />
              </Art>
              <span className="pd-ink text-4xl font-black text-emerald-100" data-testid="duel-reward">
                +{total}
              </span>
              <span className="text-left text-sm font-bold leading-tight text-emerald-100">
                Tinh Thạch
                <span className="block text-[12px] font-semibold text-slate-300">{full ? "kho đã đầy" : `kho có ${end.stone}`}</span>
              </span>
            </div>
            <dl className="mt-2 space-y-1 text-[14px]">
              <Line label="Lấy từ kho đối phương" n={end.loot} />
              <Line label={end.stars ? `Thưởng ${end.stars} sao` : "Thưởng sao (phá từ 50 % là có)"} n={end.prize} />
              <Line label={`${totalCorrect} câu trả lời đúng`} n={end.fromAnswers} />
            </dl>
          </div>
          <div className="rounded-2xl bg-[#141034]/45 p-2.5 text-left text-[14px] leading-snug">
            <p className="font-semibold text-lime-200" data-testid="duel-praise">{praise(res, notes)}</p>
            <p className="mt-1 text-slate-200">
              Câu đúng: <b className="text-white">{totalCorrect}/{totalAsked}</b>
              {review.length > 0 && (
                <>
                  . Nên ôn thêm: <b className="text-amber-200">{review.join(", ")}</b>
                </>
              )}
            </p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={onLobby} data-testid="duel-to-lobby" className="pd-btn pd-night pd-ink-sm min-h-12 flex-1 px-2 text-base">
              Về sảnh
            </button>
            <button type="button" onClick={onAgain} disabled={!again} data-testid="duel-again" className="pd-btn pd-green pd-ink-sm min-h-12 min-w-0 flex-[1.4] px-2 text-lg leading-tight">
              Đánh tiếp
              {again && <span className="block truncate text-[12px] font-bold">{again}</span>}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

const Line = ({ label, n }: { label: string; n: number }) => (
  <div className={`flex items-center justify-between gap-2 ${n ? "text-slate-100" : "text-slate-400"}`}>
    <dt>{label}</dt>
    <dd>
      <Stone n={n ? `+${n}` : "0"} icon="h-4 w-4" className="font-black" />
    </dd>
  </div>
);

const Box = ({ label, value, cls }: { label: string; value: ReactNode; cls: string }) => (
  <div className="rounded-2xl border-[2.5px] border-[#1a1530] bg-[#1a1530]/35 p-2">
    <div className={`pd-ink-sm text-2xl font-black ${cls}`}>{value}</div>
    <div className="text-[12px] font-semibold text-sky-200">{label}</div>
  </div>
);
