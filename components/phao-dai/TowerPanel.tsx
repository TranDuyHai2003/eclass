"use client";
import type { ReactNode } from "react";
import { SOLDIERS, TOWER_KINDS, TOWERS, type TowerKind } from "@/lib/phao-dai/config";
import { sellValue, statsOf, upgradeCost, type Focus, type Game, type Tower } from "@/lib/phao-dai/sim";
import { CoinIcon, CrystalIcon } from "./icons";
import { TowerArt } from "./ui";

/** Nền thẻ tháp (bảng xây / nâng cấp) */
const CARD_BG: Record<TowerKind, string> = {
  cannon: "from-[#9aa4bd] to-[#525d7a]",
  tesla: "from-[#b48af5] to-[#5b3bb5]",
  frost: "from-[#7fdcf7] to-[#2f86c0]",
  archer: "from-[#f2c879] to-[#a8692c]",
  alchemy: "from-[#a6e06a] to-[#3f8a3a]",
  barracks: "from-[#7fb0f5] to-[#3a56b0]",
};
/** Dòng chữ nhỏ trên thẻ xây: đánh được gì */
const REACH: Record<TowerKind, string> = {
  cannon: "Chỉ đánh mặt đất",
  tesla: "Bắn cả quái bay",
  frost: "Bắn cả quái bay",
  archer: "Bắn cả quái bay",
  alchemy: "Chỉ đánh mặt đất",
  barracks: "Chặn quái mặt đất",
};
const FOCUS: [Focus, string][] = [
  ["first", "Gần Pha Lê"],
  ["strong", "Trâu nhất"],
];
const n1 = (x: number) => Math.round(x * 10) / 10;

function Chip({ children }: { children: ReactNode }) {
  return <span className="rounded-full border-2 border-[#1a1530] bg-[#1a1530]/40 px-2 py-0.5 text-sky-100">{children}</span>;
}

/** Số liệu đang có hiệu lực (đã tính hướng cấp 4 và Phước Lành) */
function StatChips({ g, t }: { g: Game; t: Tower }) {
  const v = statsOf(g, t);
  if (t.kind === "barracks")
    return (
      <>
        <Chip>3 {t.branch == null ? SOLDIERS.names[t.level] : TOWERS.barracks.branches[t.branch].name}</Chip>
        <Chip>máu {v.soldierHp}</Chip>
        <Chip>đánh {Math.round(v.damage)}</Chip>
        <Chip>gọi lại sau {v.respawn} giây</Chip>
        {v.sweep && <Chip>quét {v.sweep + 1} quái</Chip>}
      </>
    );
  return (
    <>
      <Chip>Sát thương {Math.round(v.damage)}</Chip>
      <Chip>{n1(v.rate)} phát/giây</Chip>
      <Chip>tầm {n1(v.range)}</Chip>
      {t.kind === "alchemy" && <Chip>độc {Math.round(v.poison ?? 0)}/giây, xuyên giáp</Chip>}
      {t.kind === "cannon" && v.poison && <Chip>lửa {Math.round(v.poison)}/giây</Chip>}
      {t.kind === "tesla" && (v.chain ?? 1) > 1 && <Chip>giật {v.chain} quái</Chip>}
      {v.stun && <Chip>choáng {n1(v.stun)} giây</Chip>}
      {v.multi && <Chip>{v.multi} mũi một lúc</Chip>}
      {v.pierce === 1 && <Chip>xuyên giáp</Chip>}
      {t.kind === "frost" && <Chip>chậm {Math.round((v.slow ?? 0) * 100)}%</Chip>}
    </>
  );
}

export interface TowerPanelProps {
  g: Game;
  /** Tháp trên bệ đang chọn; null = bệ trống */
  sel: Tower | null;
  gold: number;
  crystals: number;
  onBuild: (k: TowerKind) => void;
  onUpgrade: () => void;
  onBranch: (b: 0 | 1) => void;
  onFocus: (f: Focus) => void;
  onSell: () => void;
  onClose: () => void;
}

/** Bảng bệ đang chọn: xây sáu loại tháp, hoặc nâng cấp / chọn hướng cấp 4 / đổi mục tiêu / bán */
export function TowerPanel({ g, sel, gold, crystals, onBuild, onUpgrade, onBranch, onFocus, onSell, onClose }: TowerPanelProps) {
  const up = sel ? upgradeCost(sel) : null;
  const choose = sel && !up && sel.branch == null;
  return (
    <div className="pd-panel pd-in relative w-full max-w-xl p-3 pt-4">
      <button type="button" onClick={onClose} className="pd-btn pd-red pd-ink-sm absolute -right-2 -top-3 grid h-9 w-9 place-items-center rounded-full text-sm" aria-label="Đóng">
        ✕
      </button>
      {!sel ? (
        <>
          <div className="pd-ribbon pd-ink-sm absolute -top-3.5 left-4 px-3 py-0.5 text-sm font-black">Xây tháp</div>
          <div className="mt-1 grid grid-cols-3 gap-2 sm:gap-3">
            {TOWER_KINDS.map((k, n) => {
              const def = TOWERS[k];
              const cost = def.levels[0].gold;
              return (
                <button key={k} type="button" data-build={k} data-dim={gold < cost} title={`${def.desc} (phím ${n + 1})`} onClick={() => onBuild(k)} className={`pd-card relative flex flex-col bg-gradient-to-b text-left sm:flex-row sm:items-center ${CARD_BG[k]}`}>
                  <div className="grid place-items-center self-stretch bg-[radial-gradient(circle_at_50%_45%,rgba(255,255,255,.45),transparent_65%)] pt-1 sm:w-[5.2rem] sm:shrink-0 sm:pt-0">
                    <TowerArt kind={k} className="h-[3.6rem] w-[3.6rem] sm:h-[5rem] sm:w-[5rem]" />
                  </div>
                  <div className="w-full flex-1 px-1.5 pb-1 text-center sm:py-1.5 sm:pl-0 sm:text-left">
                    <div className="pd-ink-sm text-[13px] font-black leading-tight text-white sm:text-base">{def.name}</div>
                    <div className="pd-ink-sm mt-0.5 text-[10px] font-bold leading-tight text-white/95 sm:text-[11px]">{REACH[k]}</div>
                    <div className="pd-ink-sm mt-0.5 flex items-center justify-center gap-1 text-sm font-black text-amber-200 sm:justify-start">
                      <CoinIcon className="h-4 w-4" /> {cost}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <>
          <div className="flex items-center gap-3 pr-6">
            <div className={`pd-card grid h-16 w-16 shrink-0 place-items-center bg-gradient-to-b ${CARD_BG[sel.kind]}`}>
              <TowerArt kind={sel.kind} branch={sel.branch} className="h-14 w-14" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="pd-ink-sm flex flex-wrap items-center gap-x-2 font-black">
                <span className="text-lg leading-tight">{sel.branch == null ? TOWERS[sel.kind].name : TOWERS[sel.kind].branches[sel.branch].name}</span>
                <span className="text-sm text-amber-200">cấp {sel.branch == null ? sel.level + 1 : 4}</span>
                <span className="flex gap-0.5 text-base leading-none" aria-hidden>
                  {[0, 1, 2, 3].map((i) => (
                    <span key={i} className={i <= (sel.branch == null ? sel.level : 3) ? "text-amber-300" : "text-slate-600"}>
                      ★
                    </span>
                  ))}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap gap-1 text-[11px] font-bold">
                <StatChips g={g} t={sel} />
              </div>
            </div>
          </div>
          {choose && (
            <div className="mt-2.5 grid grid-cols-2 gap-2" data-testid="phao-dai-branches">
              {([0, 1] as const).map((b) => {
                const w = TOWERS[sel.kind].branches[b];
                return (
                  <button
                    key={b}
                    type="button"
                    data-branch={b}
                    data-dim={gold < w.stats.gold || crystals < w.stats.crystals}
                    onClick={() => onBranch(b)}
                    className={`pd-card flex flex-col items-center bg-gradient-to-b p-1.5 text-center sm:flex-row sm:gap-2 sm:text-left ${CARD_BG[sel.kind]}`}
                  >
                    <TowerArt kind={sel.kind} branch={b} className="h-14 w-14 shrink-0 sm:h-[4.6rem] sm:w-[4.6rem]" />
                    <span className="min-w-0 flex-1">
                      <span className="pd-ink-sm block text-[15px] font-black leading-tight text-amber-100">{w.name}</span>
                      <span className="pd-ink-sm mt-0.5 block text-[11px] font-bold leading-tight text-white">{w.desc}</span>
                      <span className="pd-ink-sm mt-1 flex items-center justify-center gap-1 text-sm font-black text-amber-200 sm:justify-start">
                        <CoinIcon className="h-4 w-4" /> {w.stats.gold} <CrystalIcon className="h-4 w-4" /> {w.stats.crystals}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          <div className="mt-2.5 flex flex-wrap items-stretch gap-2">
            {up && (
              <button type="button" data-action="upgrade" data-dim={!(gold >= up.gold && crystals >= up.crystals)} onClick={onUpgrade} className="pd-btn pd-gold flex min-w-[10rem] flex-1 flex-wrap items-center justify-center gap-x-2 px-3 py-2" title="Phím U">
                Nâng cấp {sel.level + 2}
                <span className="flex items-center gap-1 text-sm">
                  <CoinIcon className="h-4 w-4" /> {up.gold} + <CrystalIcon className="h-4 w-4" /> {up.crystals}
                </span>
              </button>
            )}
            {choose && <div className="pd-ink-sm grid flex-1 place-items-center text-center text-sm font-black text-amber-200">Chọn hướng cấp 4</div>}
            {sel.branch != null && <div className="pd-pill pd-ink-sm grid min-w-0 flex-1 place-items-center px-1 text-center text-xs font-black leading-tight text-amber-200 sm:text-sm">Cấp tối đa</div>}
            {sel.kind !== "barracks" && (
              <div className="flex items-center gap-1 rounded-2xl border-[2.5px] border-[#1a1530] bg-[#141034]/55 p-1" role="radiogroup" aria-label="Ưu tiên bắn">
                {FOCUS.map(([f, label]) => (
                  <button key={f} type="button" role="radio" aria-checked={sel.focus === f} data-focus={f} onClick={() => onFocus(f)} className={`rounded-xl px-2 py-1 text-[11px] font-black leading-tight ${sel.focus === f ? "bg-amber-300 text-[#3d2604]" : "text-slate-200"}`}>
                    {label}
                  </button>
                ))}
              </div>
            )}
            <button type="button" data-action="sell" onClick={onSell} className="pd-btn pd-red pd-ink-sm px-3 py-2 text-sm">
              Bán +{sellValue(sel)}
            </button>
          </div>
          {((up && crystals < up.crystals) || (choose && crystals < TOWERS[sel.kind].branches[0].stats.crystals)) && <p className="pd-ink-sm mt-1.5 text-xs font-bold text-sky-200">Cần Pha Lê: bấm “Trả lời lấy Pha Lê” ở dưới.</p>}
        </>
      )}
    </div>
  );
}
