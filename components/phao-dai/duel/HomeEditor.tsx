"use client";
/** Nhà của em: tháp (chọn trên cảnh 3D hoặc trong hàng ô), nâng lâu đài và quân, xếp quân giữ nhà */
import { useState, type ReactNode } from "react";
import { TOWERS } from "@/lib/phao-dai/config";
import { SLOTS } from "@/lib/phao-dai/duel/field";
import { actionCost, HOME_RULES, safeStone, slotsOf, storageCap, type HomeAction } from "@/lib/phao-dai/duel/home";
import { coreHp, HOME_TOWERS, RULES, TROOP_KINDS, TROOPS } from "@/lib/phao-dai/duel/rules";
import type { Home, HomeTowerKind, TroopKind } from "@/lib/phao-dai/duel/types";
import { FullscreenButton } from "../fullscreen";
import { LockIcon, StoneIcon } from "../icons";
import { Counter, TowerArt } from "../ui";
import { SHORT, Stone, TROOP_BG, TroopArt } from "./bits";

const TOWER_BG: Record<HomeTowerKind, string> = {
  cannon: "from-[#9aa4bd] to-[#525d7a]",
  tesla: "from-[#b48af5] to-[#5b3bb5]",
  frost: "from-[#7fdcf7] to-[#2f86c0]",
  archer: "from-[#f2c879] to-[#a8692c]",
  alchemy: "from-[#a6e06a] to-[#3f8a3a]",
};
const TOWER_NOTE: Record<HomeTowerKind, string> = {
  cannon: "Nổ lan, chỉ đánh mặt đất",
  archer: "Bắn nhanh, trúng cả Dơi",
  tesla: "Giật lan, trúng cả Dơi",
  frost: "Làm chậm, trúng cả Dơi",
  alchemy: "Độc lan, chỉ đánh mặt đất",
};
/** Lâu đài cấp mấy thì mở ô này */
const opensAt = (slot: number) => HOME_RULES.slots.findIndex((n) => n > slot) + 1;

type Tab = "towers" | "levels" | "guard";
const TABS: [Tab, string][] = [["towers", "Tháp"], ["levels", "Nâng cấp"], ["guard", "Giữ nhà"]];

export function HomeEditor({ measure, ...p }: {
  home: Home;
  stone: number;
  slot: number | null;
  onSlot: (s: number) => void;
  onAction: (a: HomeAction, done: string) => void;
  busy: boolean;
  onBack: () => void;
  measure: (el: HTMLElement | null) => void | (() => void);
}) {
  const { home, stone } = p;
  const [tab, setTab] = useState<Tab>("towers");
  const slot = p.slot ?? 0;
  // bấm tháp trên cảnh 3D khi đang ở thẻ khác: về thẻ Tháp
  const [lastSlot, setLastSlot] = useState(p.slot);
  if (p.slot !== lastSlot) {
    setLastSlot(p.slot);
    setTab("towers");
  }

  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col justify-between" data-testid="duel-home">
      <div className="flex items-center gap-2 bg-gradient-to-b from-[#141034]/60 to-transparent p-2 pb-4 sm:px-3">
        <button type="button" onClick={p.onBack} data-testid="duel-home-back" className="pd-btn pd-stone pd-ink-sm pointer-events-auto h-10 shrink-0 px-3 text-sm">
          ← Sảnh
        </button>
        <h1 className="pd-ink min-w-0 flex-1 truncate text-center text-lg font-black text-amber-200 sm:text-2xl">
          Nhà của em<span className="max-sm:hidden"> · lâu đài cấp {home.castle}</span>
        </h1>
        <div className="pd-pill pointer-events-auto flex h-10 shrink-0 items-center px-3 text-base font-black">
          <Counter value={stone} icon={<StoneIcon className="h-6 w-6" />} title="Tinh Thạch" testId="duel-stone" gainClass="text-emerald-200" />
        </div>
        <FullscreenButton className="pd-stone pointer-events-auto hidden h-10 w-10 shrink-0 sm:grid" />
      </div>

      <div ref={measure} className="pd-panel pd-sheet pd-in pointer-events-auto mx-auto w-full max-w-4xl p-2.5 pb-[max(0.6rem,env(safe-area-inset-bottom))] sm:w-[calc(100%-1rem)] sm:[@media(min-height:501px)]:mb-3 sm:[@media(min-height:501px)]:p-3.5">
        <div className="mb-2 grid grid-cols-3 gap-1.5 rounded-2xl bg-[#141034]/55 p-1" role="tablist" aria-label="Sửa nhà">
          {TABS.map(([id, name]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-tab={id} onClick={() => setTab(id)} className={tab === id ? "pd-btn pd-gold py-1 text-[15px]" : "pd-focus rounded-2xl py-1 text-[15px] font-black text-slate-200 hover:text-white"}>
              {name}
            </button>
          ))}
        </div>
        {tab === "towers" && <Towers key={slot} {...p} slot={slot} />}
        {tab === "levels" && <Levels {...p} />}
        {tab === "guard" && <Guard home={home} onAction={p.onAction} />}
      </div>
    </div>
  );
}

function Towers({ home, stone, slot, onSlot, onAction, busy }: { home: Home; stone: number; slot: number; onSlot: (s: number) => void; onAction: (a: HomeAction, done: string) => void; busy: boolean }) {
  const [sure, setSure] = useState(false);
  const open = slotsOf(home.castle);
  const at = (s: number) => home.towers.find((t) => t.slot === s);
  const t = at(slot);
  const up = t ? actionCost(home, { type: "upgrade", slot }) : null;
  return (
    <div className="flex flex-col gap-2.5 sm:flex-row sm:gap-3">
      <div className="grid shrink-0 grid-cols-4 gap-2 sm:w-[168px] sm:grid-cols-2" role="group" aria-label="Ô tháp">
        {Array.from({ length: SLOTS }, (_, s) => {
          const x = at(s);
          const locked = s >= open;
          return (
            <button
              key={s}
              type="button"
              aria-pressed={s === slot}
              aria-label={`Ô ${s + 1}: ${x ? `${TOWERS[x.kind].name} cấp ${x.level + 1}` : locked ? `mở khi lâu đài cấp ${opensAt(s)}` : "trống"}`}
              data-slot={s}
              data-kind={x?.kind ?? ""}
              onClick={() => onSlot(s)}
              className={`pd-card relative grid h-[68px] place-items-center bg-gradient-to-b text-[11px] font-bold sm:h-[60px] sm:[@media(min-height:501px)]:h-[74px] ${x ? TOWER_BG[x.kind] : "from-[#3b4a78] to-[#27335c]"} ${s === slot ? "outline outline-[3px] outline-offset-1 outline-[#ffd34d]" : ""}`}
            >
              {x ? (
                <>
                  <TowerArt kind={x.kind} className="h-[54px] w-[54px] sm:h-12 sm:w-12 sm:[@media(min-height:501px)]:h-[60px] sm:[@media(min-height:501px)]:w-[60px]" />
                  <Pips n={x.level + 1} />
                </>
              ) : locked ? (
                <span className="grid place-items-center text-slate-200">
                  <LockIcon className="h-6 w-6" />
                  lâu đài cấp {opensAt(s)}
                </span>
              ) : (
                <span className="pd-ink-sm grid place-items-center text-lime-200">
                  <span className="text-2xl font-black leading-none">+</span>
                  trống
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="min-w-0 flex-1 sm:min-h-[128px]">
        {t ? (
          <div className="flex h-full flex-col justify-between gap-2">
            <div>
              <div className="pd-ink-sm text-lg font-black leading-tight">
                {TOWERS[t.kind].name} <span className="text-sm text-amber-200">cấp {t.level + 1}</span>
              </div>
              <p className="text-[13px] leading-snug text-slate-200">
                {TOWER_NOTE[t.kind]}. {up !== null && <>Lên cấp {t.level + 2}: đánh mạnh thêm {Math.round((100 * RULES.towerLevel) / (1 + RULES.towerLevel * t.level))} %, bắn xa hơn một chút.</>}
              </p>
            </div>
            {sure ? (
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 text-sm font-semibold leading-tight">Phá {TOWERS[t.kind].name}? Em được lại {-(actionCost(home, { type: "remove", slot }) ?? 0)} Tinh Thạch.</span>
                <button type="button" onClick={() => setSure(false)} className="pd-btn pd-night pd-ink-sm h-11 px-4">
                  Giữ lại
                </button>
                <button type="button" disabled={busy} onClick={() => onAction({ type: "remove", slot }, `Đã phá ${TOWERS[t.kind].name}`)} data-testid="duel-remove-yes" className="pd-btn pd-red pd-ink-sm h-11 px-4">
                  Phá
                </button>
              </div>
            ) : (
              <div className="flex items-stretch gap-2">
                {up !== null ? (
                  <Buy cost={up} stone={stone} busy={busy} testId="duel-upgrade" onClick={() => onAction({ type: "upgrade", slot }, `${TOWERS[t.kind].name} lên cấp ${t.level + 2}!`)}>
                    Nâng lên cấp {t.level + 2}
                  </Buy>
                ) : (
                  <div className="pd-pill pd-ink-sm grid min-h-12 flex-1 place-items-center rounded-2xl text-sm font-black text-amber-200">Đã cấp tối đa</div>
                )}
                <button type="button" onClick={() => setSure(true)} data-testid="duel-remove" className="pd-btn pd-night pd-ink-sm px-3 text-sm">
                  Phá tháp
                </button>
              </div>
            )}
          </div>
        ) : slot >= open ? (
          <div className="grid h-full min-h-[104px] place-items-center rounded-2xl bg-[#141034]/45 p-3 text-center text-sm font-semibold text-slate-100">
            <span>
              Ô này mở khi lâu đài lên <b className="text-amber-200">cấp {opensAt(slot)}</b>. Vào thẻ Nâng cấp để xây lâu đài.
            </span>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
              {HOME_TOWERS.map((k) => {
                const short = HOME_RULES.towerCost[0] - stone;
                return (
                  <button key={k} type="button" data-build={k} data-dim={short > 0} disabled={busy} onClick={() => onAction({ type: "build", slot, kind: k }, `Đã xây ${TOWERS[k].name}`)} aria-label={`Xây ${TOWERS[k].name}, ${HOME_RULES.towerCost[0]} Tinh Thạch. ${TOWER_NOTE[k]}`} title={TOWER_NOTE[k]} className={`pd-card flex min-w-0 flex-col items-center bg-gradient-to-b px-0.5 pb-1 pt-1 ${TOWER_BG[k]}`}>
                    <TowerArt kind={k} className="h-12 w-12 sm:[@media(min-height:501px)]:h-16 sm:[@media(min-height:501px)]:w-16" />
                    <span className="pd-ink-sm w-full text-[12px] font-black leading-tight text-white sm:text-sm">{TOWERS[k].name}</span>
                    <Stone n={HOME_RULES.towerCost[0]} icon="h-3.5 w-3.5" className="pd-ink-sm mt-0.5 text-[13px] font-black text-white" />
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-center text-[12px] leading-tight text-slate-200">{stone < HOME_RULES.towerCost[0] ? `Còn thiếu ${HOME_RULES.towerCost[0] - stone} Tinh Thạch. Thắng một trận là có thêm.` : "Chọn một tháp để xây. Tháp Nỏ, Sét, Băng bắn được Dơi."}</p>
          </>
        )}
      </div>
    </div>
  );
}

const Pips = ({ n }: { n: number }) => (
  <span className="pd-ink-sm absolute bottom-0 left-1/2 -translate-x-1/2 text-[12px] leading-none text-amber-300" aria-hidden>
    {"★".repeat(n)}
  </span>
);

/** Nút trả bằng Tinh Thạch: thiếu thì vẫn đọc được giá và nói rõ thiếu bao nhiêu */
function Buy({ cost, stone, busy, onClick, children, testId }: { cost: number; stone: number; busy: boolean; onClick: () => void; children: ReactNode; testId: string }) {
  const short = cost - stone;
  return (
    <button type="button" disabled={busy || short > 0} onClick={onClick} data-testid={testId} className={`pd-btn flex min-h-12 min-w-0 flex-1 flex-wrap items-center justify-center gap-x-2 px-2 py-1 text-base leading-tight ${short > 0 ? "pd-stone pd-ink-sm" : "pd-gold"}`}>
      {children}
      <Stone n={cost} icon="h-5 w-5" className="font-black" />
      {short > 0 && <span className="w-full text-[12px] font-bold">còn thiếu {short} Tinh Thạch</span>}
    </button>
  );
}

function Levels({ home, stone, onAction, busy }: { home: Home; stone: number; onAction: (a: HomeAction, done: string) => void; busy: boolean }) {
  const castle = actionCost(home, { type: "castle" });
  const army = actionCost(home, { type: "army" });
  const c = home.castle;
  const rows: [string, (n: number) => number][] = [
    ["Ô tháp", slotsOf],
    ["Máu Pha Lê", (n) => coreHp({ castle: n })],
    ["Kho chứa", storageCap],
    ["Kho được bảo vệ", safeStone],
  ];
  return (
    <div className="grid gap-2.5 sm:grid-cols-[3fr_2fr]">
      <div className="flex flex-col justify-between gap-2 rounded-2xl bg-[#141034]/45 p-2.5">
        <div>
          <div className="pd-ink-sm text-base font-black">
            Lâu đài <span className="text-sm text-amber-200">cấp {c}</span>
          </div>
          <dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-0.5 text-[13px]">
            {rows.map(([name, f]) => (
              <div key={name} className="flex justify-between gap-2">
                <dt className="text-slate-300">{name}</dt>
                <dd className="whitespace-nowrap font-black tabular-nums text-white">
                  {f(c)}
                  {castle !== null && f(c + 1) !== f(c) && <span className="text-lime-300"> ▸ {f(c + 1)}</span>}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        {castle !== null ? (
          <div className="flex">
            <Buy cost={castle} stone={stone} busy={busy} testId="duel-castle" onClick={() => onAction({ type: "castle" }, `Lâu đài lên cấp ${c + 1}!`)}>
              Nâng lâu đài
            </Buy>
          </div>
        ) : (
          <p className="pd-ink-sm py-2 text-center text-sm font-black text-amber-200">Lâu đài đã cấp tối đa</p>
        )}
      </div>
      <div className="flex flex-col justify-between gap-2 rounded-2xl bg-[#141034]/45 p-2.5">
        <div>
          <div className="pd-ink-sm text-base font-black">
            Đạo quân <span className="text-sm text-amber-200">cấp {home.army}</span>
          </div>
          <p className="mt-1 text-[13px] leading-snug text-slate-200">
            Mọi quân khoẻ và đánh mạnh thêm {Math.round(RULES.armyLevel * 100)} % mỗi cấp, cả khi đi công lẫn giữ nhà. Đang thêm {Math.round(RULES.armyLevel * 100 * (home.army - 1))} %.
          </p>
        </div>
        {army !== null ? (
          <div className="flex">
            <Buy cost={army} stone={stone} busy={busy} testId="duel-army" onClick={() => onAction({ type: "army" }, `Đạo quân lên cấp ${home.army + 1}!`)}>
              Nâng quân
            </Buy>
          </div>
        ) : (
          <p className="pd-ink-sm py-2 text-center text-sm font-black text-amber-200">Đạo quân đã cấp tối đa</p>
        )}
      </div>
    </div>
  );
}

/** Quân chủ lực giữ nhà, lặp lại sau ba hiệp. Người công thấy trước qua trinh sát nên xen kẽ thì khó đoán hơn */
function Guard({ home, onAction }: { home: Home; onAction: (a: HomeAction, done: string) => void }) {
  const set = (i: number, k: TroopKind) => {
    if (home.defense[i] === k) return;
    const defense = [...home.defense] as Home["defense"];
    defense[i] = k;
    onAction({ type: "defense", defense }, "");
  };
  return (
    <div>
      <p className="mb-2 text-center text-[13px] leading-snug text-slate-200 [@media(max-height:500px)]:sr-only">Khi có bạn tới công, nhà em ra nhiều quân này nhất. Chọn khác nhau để bạn khó đoán.</p>
      <div className="grid gap-2 sm:grid-cols-3 sm:gap-3">
        {home.defense.map((d, i) => (
          <div key={i} className="flex items-center gap-2 rounded-2xl bg-[#141034]/45 p-1.5 sm:flex-col sm:items-stretch" role="radiogroup" aria-label={`Hiệp ${i + 1} và ${i + 4}`}>
            <span className="pd-ink-sm w-[4.6rem] shrink-0 pl-1 text-[13px] font-black leading-tight sm:flex sm:w-full sm:justify-between sm:px-1 sm:text-sm">
              <span className="block">Hiệp {i + 1}, {i + 4}</span>
              <span className="block text-amber-200">{SHORT[d]}</span>
            </span>
            <span className="grid flex-1 grid-cols-5 gap-1.5">
              {TROOP_KINDS.map((k) => (
                <button key={k} type="button" role="radio" aria-checked={d === k} aria-label={TROOPS[k].name} title={TROOPS[k].name} data-guard={`${i}-${k}`} onClick={() => set(i, k)} className={`pd-focus grid h-12 min-w-0 place-items-center rounded-xl border-[2.5px] bg-gradient-to-b sm:h-11 sm:[@media(min-height:501px)]:h-14 ${TROOP_BG[k]} ${d === k ? "border-[#ffd34d] shadow-[0_0_0_2px_#1a1530]" : "border-[#1a1530] opacity-55 hover:opacity-90"}`}>
                  <TroopArt kind={k} className="h-9 w-9 sm:[@media(min-height:501px)]:h-11 sm:[@media(min-height:501px)]:w-11" />
                </button>
              ))}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
