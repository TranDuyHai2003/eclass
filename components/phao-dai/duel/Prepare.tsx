"use client";
/** Chuẩn bị một hiệp: đọc trinh sát, trả lời câu hỏi, mua quân, khí giới, phép rồi xuất quân */
import { useEffect, type ReactNode } from "react";
import { unitCount } from "@/lib/phao-dai/duel/fight";
import { advise, ordersCost, ordersCrystals, scout } from "@/lib/phao-dai/duel/match";
import { BEATS, RULES, SPELLS, TROOP_KINDS, TROOPS } from "@/lib/phao-dai/duel/rules";
import type { MatchState, Orders, SpellKind, TroopKind } from "@/lib/phao-dai/duel/types";
import { CoinIcon, CrystalIcon, GearIcon, MeteorIcon, SnowIcon, SwordsIcon, TroopIcon } from "../icons";
import { Art, SHORT, TROOP_BG, TroopArt, TroopBadge } from "./bits";

export const EMPTY: Orders = { squads: {}, gear: 0, spell: null };

export function Prepare({ measure, ...p }: {
  state: MatchState;
  orders: Orders;
  onOrders: (o: Orders) => void;
  onAsk: () => void;
  onHint: () => void;
  onSend: () => void;
  sending: boolean;
  /** Gửi lệnh không tới nơi: lệnh còn nguyên, cho gửi lại */
  failed: string | null;
  /** Người mới: làm nổi nút Gợi ý */
  fresh: boolean;
  /** Mấy trận đầu: chỉ thẳng quân nên ra */
  guide: boolean;
  /** Đã mở một câu mà chưa trả lời (tải lại trang giữa chừng) */
  pending: boolean;
  /** Đang có hộp thoại che: tắt phím tắt */
  busy: boolean;
  measure: (el: HTMLElement | null) => void | (() => void);
}) {
  const { state, orders } = p;
  const me = state.sides[0];
  const foe = scout(state);
  const pick = advise(state);
  const gold = me.gold - ordersCost(orders);
  const crystals = me.crystals - ordersCrystals(me, orders);
  const units = unitCount(orders.squads);
  const asks = RULES.questions - state.asked;
  const gear = me.gear + orders.gear;
  const gearCost = RULES.gearCost[gear] as number | undefined;

  const squad = (k: TroopKind, by: number) => {
    const n = (orders.squads[k] ?? 0) + by;
    if (n < 0 || (by > 0 && !canAdd(k))) return;
    p.onOrders({ ...orders, squads: { ...orders.squads, [k]: n } });
  };
  const canAdd = (k: TroopKind) => TROOPS[k].gold <= gold && units + TROOPS[k].count <= RULES.maxUnits;
  const spell = (s: SpellKind) => p.onOrders({ ...orders, spell: orders.spell === s ? null : s });
  const spellOk = (s: SpellKind) => orders.spell === s || crystals + (orders.spell ? SPELLS[orders.spell].crystals : 0) >= SPELLS[s].crystals;

  // phím tắt: 1–5 thêm quân (Shift: bớt), Q câu hỏi, G gợi ý, Enter xuất quân
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (p.busy || p.sending || e.ctrlKey || e.metaKey || e.altKey) return;
      const i = e.code.startsWith("Digit") ? Number(e.code.slice(5)) - 1 : -1;
      if (i >= 0 && i < TROOP_KINDS.length) squad(TROOP_KINDS[i], e.shiftKey ? -1 : 1);
      else if (e.key === "q" || e.key === "Q") p.onAsk();
      else if (e.key === "g" || e.key === "G") p.onHint();
      else if (e.key === "Enter" && (e.target as HTMLElement)?.tagName !== "BUTTON" && units) p.onSend();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  return (
    <div ref={measure} className="pd-panel pd-sheet pd-in mx-auto w-full max-w-6xl p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:w-[calc(100%-1rem)] sm:p-3 sm:[@media(min-height:501px)]:mb-3 [@media(max-height:500px)]:sm:p-2" data-testid="duel-prep">
      {state.round >= RULES.sudden && (
        <p className="pd-ink-sm absolute -top-4 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full border-[2.5px] border-[#1a1530] bg-gradient-to-b from-orange-400 to-rose-600 px-3 py-0.5 text-[13px] font-black">Đập Pha Lê đau gấp đôi</p>
      )}
      <div className="pd-prep">
        {/* Trinh sát */}
        <div className="pd-prep-scout flex items-center gap-2 rounded-2xl bg-[#141034]/55 p-1.5 pr-2" data-testid="duel-scout" data-foe={foe} data-pick={pick}>
          <TroopBadge kind={foe} className="h-12 w-12 sm:[@media(min-height:501px)]:h-16 sm:[@media(min-height:501px)]:w-16" />
          <p className="min-w-0 flex-1 text-pretty text-[13px] font-semibold leading-snug text-slate-100 sm:[@media(min-height:501px)]:text-[15px]">
            <b className="text-amber-200">Trinh sát:</b> đối phương ra nhiều <b className="text-rose-200">{TROOPS[foe].name}</b>.{" "}
            {p.guide ? (
              <>
                Nên ra <b className="text-lime-300">{TROOPS[pick].name}</b>.
              </>
            ) : (
              "Quân nào hạ được?"
            )}
          </p>
          {p.guide && (
            <>
              <span aria-hidden className="pd-ink-sm text-lg font-black text-lime-300">
                ▸
              </span>
              <TroopBadge kind={pick} className="pd-hot h-12 w-12 sm:[@media(min-height:501px)]:h-16 sm:[@media(min-height:501px)]:w-16" />
            </>
          )}
        </div>

        {/* Năm loại quân và khí giới */}
        <div className="pd-prep-cards pd-units">
          {TROOP_KINDS.map((k, i) => {
            const d = TROOPS[k];
            const n = orders.squads[k] ?? 0;
            return (
              <UnitCard
                key={k}
                id={k}
                name={SHORT[k]}
                bg={TROOP_BG[k]}
                art={<TroopArt kind={k} className="h-full w-full" />}
                tag={`${d.count} con`}
                count={n}
                hot={p.guide && k === pick}
                canAdd={canAdd(k) && !p.sending}
                canSub={n > 0 && !p.sending}
                onAdd={() => squad(k, 1)}
                onSub={() => squad(k, -1)}
                title={`${d.name}: ${d.desc} (phím ${i + 1})`}
                addLabel={`Thêm một đội ${d.name}, ${d.count} con, ${d.gold} vàng. Khắc chế ${TROOPS[BEATS[k]].name}`}
                subLabel={`Bớt một đội ${d.name}`}
                note={
                  <>
                    hạ <TroopIcon kind={BEATS[k]} className="h-4 w-4" />
                  </>
                }
                price={
                  <>
                    <CoinIcon className="h-4 w-4" />
                    {d.gold}
                  </>
                }
              />
            );
          })}
          <UnitCard
            id="gear"
            name="Khí giới"
            bg="from-[#f7c562] to-[#a8622a]"
            art={
              <Art name="khi-gioi" className="h-full w-full object-contain drop-shadow-[0_3px_3px_rgba(10,8,30,.45)]">
                <GearIcon className="h-[76%] w-[76%]" />
              </Art>
            }
            tag={<><span className="sm:max-lg:hidden">bậc </span>{gear}/{RULES.gearCost.length}</>}
            wideNote
            count={orders.gear}
            plus
            canAdd={gearCost !== undefined && gearCost <= crystals && !p.sending}
            canSub={orders.gear > 0 && !p.sending}
            onAdd={() => p.onOrders({ ...orders, gear: orders.gear + 1 })}
            onSub={() => p.onOrders({ ...orders, gear: orders.gear - 1 })}
            title={`Khí giới: mỗi bậc cả đạo quân mạnh thêm ${Math.round(RULES.gearBonus * 100)} %, giữ tới hết trận`}
            addLabel={gearCost === undefined ? "Khí giới đã tối đa" : `Nâng khí giới lên bậc ${gear + 1}, ${gearCost} Pha Lê`}
            subLabel="Bớt một bậc khí giới"
            note={`mạnh +${Math.round(RULES.gearBonus * 100)}%`}
            price={
              gearCost === undefined ? (
                "Tối đa"
              ) : (
                <>
                  <CrystalIcon className="h-4 w-4" />
                  {gearCost}
                </>
              )
            }
          />
        </div>

        <button type="button" onClick={p.onAsk} disabled={asks <= 0 || p.sending} data-testid="duel-ask" className={`pd-prep-ask pd-btn pd-ink-sm flex min-h-12 min-w-0 items-center justify-center gap-1.5 px-2 py-1 text-[15px] leading-tight sm:text-base ${asks > 0 ? "pd-blue" : "pd-stone"}`}>
          <CrystalIcon className="h-6 w-6 shrink-0" />
          <span className="text-left">
            {p.pending ? "Làm tiếp câu hỏi" : asks > 0 ? `Trả lời câu hỏi (${asks})` : "Hết lượt hỏi"}
            <span className="block text-[12px] font-bold">{p.pending ? "đồng hồ đang chạy" : asks > 0 ? `đúng: +1 Pha Lê, +1 Hiệu Lệnh` : "hiệp sau có thêm"}</span>
          </span>
        </button>
        <div className="pd-prep-extra flex min-w-0 gap-2" role="group" aria-label="Phép, chọn một">
          {(["meteor", "freeze"] as const).map((s) => {
            const on = orders.spell === s;
            return (
              <button
                key={s}
                type="button"
                aria-pressed={on}
                aria-label={`${SPELLS[s].name}, ${SPELLS[s].crystals} Pha Lê. ${SPELLS[s].desc}`}
                title={`${SPELLS[s].name}: ${SPELLS[s].desc}`}
                data-testid={`duel-spell-${s}`}
                data-dim={!spellOk(s)}
                disabled={!spellOk(s) || p.sending}
                onClick={() => spell(s)}
                className={`pd-btn pd-ink-sm flex min-h-12 min-w-0 flex-1 items-center justify-center gap-1 px-1 py-0.5 text-[13px] leading-tight ${s === "meteor" ? "pd-red" : "pd-ice"} ${on ? "outline outline-[3px] outline-offset-1 outline-[#ffd34d]" : ""}`}
              >
                {/* máy dọc: giá nằm dưới hình cho tên phép đủ chỗ */}
                <span className="shrink-0">
                  <Art name={`phep-${s}`} className="mx-auto h-7 w-7 object-contain sm:h-9 sm:w-9">
                    {s === "meteor" ? <MeteorIcon className="mx-auto h-7 w-7" /> : <SnowIcon className="mx-auto h-7 w-7" />}
                  </Art>
                  <Price on={on} n={SPELLS[s].crystals} className="sm:hidden" />
                </span>
                <span className="min-w-0 text-left">
                  {s === "meteor" ? "Thiên thạch" : "Đóng băng"}
                  <Price on={on} n={SPELLS[s].crystals} className="max-sm:hidden" />
                </span>
              </button>
            );
          })}
        </div>

        {/* Còn lại và nút ra quân */}
        <div className="pd-prep-go flex items-stretch gap-2">
          <div className="pd-ink-sm grid shrink-0 grid-cols-2 items-center gap-x-2.5 rounded-2xl bg-[#141034]/55 px-2.5 text-sm font-black tabular-nums sm:flex sm:gap-3 sm:px-3 sm:text-base lg:gap-5 lg:px-4 lg:text-lg" aria-live="polite">
            <span className="flex items-center gap-1" title="Vàng còn lại" data-testid="duel-gold">
              <CoinIcon className="h-5 w-5" />
              {gold}
            </span>
            <span className="flex items-center gap-1" title="Pha Lê còn lại" data-testid="duel-crystals">
              <CrystalIcon className="h-5 w-5" />
              {crystals}
            </span>
            <span className={`max-sm:col-span-2 max-sm:text-[12px] ${units >= RULES.maxUnits ? "text-amber-300" : "text-sky-100"}`} data-testid="duel-units">
              {units}/{RULES.maxUnits} quân
            </span>
          </div>
          <button type="button" onClick={p.onHint} disabled={p.sending} title="Chọn giúp một đội hình hợp lý (phím G)" data-testid="duel-hint" className={`pd-btn pd-gold min-h-12 px-3 text-[15px] leading-tight sm:px-4 sm:text-lg lg:px-7 ${p.fresh && !units ? "pd-nudge" : ""}`}>
            Gợi ý
          </button>
          <button type="button" onClick={p.onSend} disabled={!units || p.sending} data-testid="duel-send" className={`pd-btn pd-ink flex min-h-12 min-w-0 flex-1 items-center justify-center gap-2 whitespace-nowrap px-2 text-lg sm:text-xl lg:text-2xl ${p.failed ? "pd-red" : "pd-green pd-go"}`}>
            <SwordsIcon className="h-7 w-7 shrink-0 sm:max-lg:h-6 sm:max-lg:w-6" />
            {p.sending ? "Đang gửi…" : p.failed ? "Gửi lại" : "Xuất quân"}
          </button>
        </div>
      </div>
      {p.failed && (
        <p role="alert" data-testid="duel-failed" className="pd-in pd-ink-sm mt-2 rounded-xl border-[2.5px] border-[#1a1530] bg-rose-700 px-3 py-1.5 text-center text-sm font-bold">
          {p.failed} Lệnh ra quân của em còn nguyên, bấm Gửi lại.
        </p>
      )}
    </div>
  );
}

const Price = ({ on, n, className }: { on: boolean; n: number; className: string }) => (
  <span className={`flex items-center gap-0.5 text-[12px] font-bold leading-tight ${className}`}>
    {on ? (
      "✓ chọn"
    ) : (
      <>
        <CrystalIcon className="h-3.5 w-3.5" /> {n}
      </>
    )}
  </span>
);

function UnitCard(p: {
  id: string;
  name: string;
  bg: string;
  art: ReactNode;
  tag: ReactNode;
  count: number;
  /** Số là phần cộng thêm (khí giới) chứ không phải số đội */
  plus?: boolean;
  note: ReactNode;
  /** Chú thích dài, chỉ hiện khi thẻ đủ rộng */
  wideNote?: boolean;
  price: ReactNode;
  hot?: boolean;
  canAdd: boolean;
  canSub: boolean;
  onAdd: () => void;
  onSub: () => void;
  title: string;
  addLabel: string;
  subLabel: string;
}) {
  return (
    <div className={`relative flex min-w-0 flex-col rounded-[18px] border-[2.5px] border-[#1a1530] bg-gradient-to-b shadow-[inset_0_2px_0_rgba(255,255,255,.35),0_3px_0_#1a1530] ${p.bg} ${p.hot ? "pd-hot" : ""}`} data-unit={p.id} data-count={p.count} title={p.title}>
      {p.hot && <span className="pd-ink-sm absolute -top-2.5 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full border-2 border-[#1a1530] sm:max-lg:-left-1.5 sm:max-lg:translate-x-0 sm:max-lg:px-1 bg-gradient-to-b from-[#8fe05a] to-[#3a9a24] px-2 text-[11px] font-black leading-4">Nên ra</span>}
      {p.count > 0 && (
        <span key={p.count} className="pd-pop pd-ink-sm absolute -right-1.5 -top-2 z-10 grid h-7 min-w-7 place-items-center rounded-full border-[2.5px] border-[#1a1530] bg-gradient-to-b from-amber-300 to-amber-500 px-1 text-sm font-black" aria-hidden>
          {p.plus ? "+" : "×"}
          {p.count}
        </span>
      )}
      {/* chạm vào hình cũng thêm quân; bàn phím dùng nút + bên dưới */}
      <div onClick={() => p.canAdd && p.onAdd()} className={`flex min-h-0 flex-1 flex-col items-center px-1 pb-1 pt-1 text-center ${p.canAdd ? "cursor-pointer" : p.count ? "" : "opacity-70"}`}>
        <div className="relative min-h-[52px] w-full flex-1 sm:min-h-[44px] sm:[@media(min-height:501px)]:min-h-[88px]">
          <div className="absolute inset-0 flex items-center justify-center">{p.art}</div>
        </div>
        <div className="pd-ink-sm w-full truncate text-[14px] font-black leading-tight text-white sm:[@media(min-height:501px)]:text-base">{p.name}</div>
        <div className="pd-ink-sm flex w-full items-center justify-center gap-x-1 whitespace-nowrap text-[11px] font-bold leading-4 text-white">
          <span>{p.tag}</span>
          <span className={`flex items-center gap-0.5 sm:max-lg:hidden ${p.wideNote ? "max-lg:hidden" : ""}`}>· {p.note}</span>
          {/* thẻ hẹp (điện thoại cầm ngang): giá lên hàng này, nút chỉ còn dấu */}
          <span className="hidden items-center gap-0.5 text-amber-100 sm:max-lg:flex">{p.price}</span>
        </div>
      </div>
      <div className="flex items-center gap-1 px-1 pb-1">
        <button type="button" onClick={p.onSub} disabled={!p.canSub} aria-label={p.subLabel} data-sub={p.id} className="pd-focus pd-ink-sm grid h-9 w-9 shrink-0 place-items-center rounded-xl border-2 border-[#1a1530] bg-[#2b3558] text-xl font-black leading-none active:translate-y-px disabled:opacity-40 sm:max-lg:h-8 sm:max-lg:flex-1">
          −
        </button>
        <button type="button" onClick={p.onAdd} disabled={!p.canAdd} aria-label={p.addLabel} data-add={p.id} className="pd-focus pd-ink-sm flex h-9 min-w-0 flex-1 items-center justify-center gap-0.5 rounded-xl border-2 border-[#1a1530] bg-[#2b3558] px-1 text-sm font-black tabular-nums text-amber-100 active:translate-y-px disabled:opacity-60 sm:max-lg:h-8">
          <span className="text-lg leading-none text-lime-300">+</span>
          <span className="flex items-center gap-0.5 sm:max-lg:hidden">{p.price}</span>
        </button>
      </div>
    </div>
  );
}
