"use client";
/**
 * Lúc giao tranh: Hiệu Lệnh và phép ở dưới cùng (ngón cái với tới), câu tường thuật và báo động địch sắp hô ở trên, nút tốc độ, tạm dừng,
 * phó tướng, bỏ qua thành một cột bên phải. Máu và số quân hai bên ở thanh trên (bits.tsx MatchTop).
 */
import { useEffect, type ReactNode } from "react";
import { CALLS, RULES, SPELLS } from "@/lib/phao-dai/duel/rules";
import type { CallKind, Command } from "@/lib/phao-dai/duel/types";
import { FlagIcon, MeteorIcon, ShieldIcon, SnowIcon, SwordsIcon } from "../icons";
import { Art, useTick, type TickStore } from "./bits";

export type Speed = 1 | 2 | 4;
const NEXT: Record<Speed, Speed> = { 1: 2, 2: 4, 4: 1 };
const TONE = { good: "from-lime-500 to-green-700", bad: "from-rose-500 to-rose-800", info: "from-[#4d63a6] to-[#2b3a70]" } as const;

export function FightHud(p: {
  round: number;
  ticks: TickStore;
  speed: Speed;
  onSpeed: (s: Speed) => void;
  paused: boolean;
  onPause: (v: boolean) => void;
  onSkip: () => void;
  onCommand: (kind: Command["kind"]) => void;
  /** Phó tướng hô thay mọi lệnh */
  deputy: boolean;
  onDeputy: (on: boolean) => void;
  /** Đã diễn xong, đang gửi kết quả; `failed` = gửi không tới */
  sending: boolean;
  failed: string | null;
  onRetry: () => void;
}) {
  const t = useTick(p.ticks);
  const c = t?.call;
  const live = !p.paused && !p.sending && !!c;
  const call = (kind: CallKind) => {
    if (live && c.met && c.ready) p.onCommand(kind);
  };
  const cast = () => {
    if (live && c.spell) p.onCommand(c.spell);
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || p.sending) return;
      if (e.key === "p" || e.key === "P") p.onPause(!p.paused);
      else if (e.key === "x" || e.key === "X") p.onSpeed(NEXT[p.speed]);
      else if (e.code === "Digit1") call("charge");
      else if (e.code === "Digit2") call("guard");
      else if (e.code === "Digit3") cast();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  // quân em hết rồi thì địch hô gì cũng không cần đỡ nữa
  const alarm = c?.foeWarn === "charge" && !p.paused && t!.units[0] > 0;
  // chưa bấm lần nào mà đã giáp mặt: nút nhún nhảy mời bấm
  const invite = !!c && c.met && c.ready && !c.own && !c.auto && c.left > 0;
  return (
    <>
      {p.paused ? (
        <div className="pointer-events-none absolute inset-0 grid place-items-center bg-[#0d0a24]/35">
          <span className="pd-ink pd-in text-4xl font-black text-amber-200">Tạm dừng</span>
        </div>
      ) : (
        <div className="pointer-events-none absolute inset-x-0 top-[24%] grid place-items-center px-4 text-center" role="status">
          <div className="pd-stamp">
            <div className="pd-ink text-5xl font-black text-[#ffd750] sm:text-6xl">Hiệp {p.round}</div>
            {p.round >= RULES.sudden && <div className="pd-ink mt-1 text-xl font-black text-orange-300 sm:text-2xl">Đập Pha Lê đau gấp đôi!</div>}
          </div>
        </div>
      )}

      {/* một dòng duy nhất: địch sắp hô thì báo động, không thì kể chuyện trận */}
      <div className="pointer-events-none absolute inset-x-14 top-[66px] flex justify-center text-center" aria-live="polite" data-testid="duel-line">
        {alarm ? (
          <span key="alarm" className="pd-alarm pd-ink-sm flex items-center gap-1.5 rounded-2xl border-[2.5px] border-[#1a1530] bg-gradient-to-b from-[#ff7a4d] to-[#c4182c] px-3 py-1 text-[15px] font-black leading-tight text-white sm:text-lg">
            <FlagIcon className="h-6 w-6 shrink-0" /> Địch sắp Xung Phong!
          </span>
        ) : (
          t?.line && !p.paused && (
            <span key={t.line.text} className={`pd-in pd-ink-sm rounded-2xl border-[2.5px] border-[#1a1530] bg-gradient-to-b px-3 py-1 text-balance text-[14px] font-black leading-tight text-white sm:text-base ${TONE[t.line.tone]}`}>
              {t.line.text}
            </span>
          )
        )}
      </div>

      <div className="absolute right-2 top-[106px] flex flex-col gap-1.5 sm:right-3">
        <Small onClick={() => p.onSpeed(NEXT[p.speed])} label={`Tốc độ ×${p.speed}, bấm để đổi`} id="duel-speed" cls={p.speed > 1 ? "pd-gold" : "pd-night pd-ink-sm"}>
          ×{p.speed}
        </Small>
        <Small onClick={() => p.onPause(!p.paused)} label={p.paused ? "Chạy tiếp" : "Tạm dừng"} id="duel-pause" pressed={p.paused} cls={p.paused ? "pd-green pd-ink-sm" : "pd-night pd-ink-sm"}>
          {p.paused ? "▶︎" : "❚❚"}
        </Small>
        <Small onClick={() => p.onDeputy(!p.deputy)} label={p.deputy ? "Phó tướng đang hô lệnh, bấm để tự hô" : "Giao phó tướng hô lệnh"} id="duel-deputy" pressed={p.deputy} cls={p.deputy ? "pd-gold" : "pd-night"}>
          <FlagIcon className="h-6 w-6" />
        </Small>
        <Small onClick={p.onSkip} label="Bỏ qua, xem kết quả hiệp" id="duel-skip" cls="pd-night pd-ink-sm" disabled={p.sending}>
          ▶︎▎
        </Small>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center p-2 pb-[max(0.6rem,env(safe-area-inset-bottom))] sm:p-3 [@media(max-height:500px)]:sm:p-2" data-testid="duel-fight">
        <div className="flex w-full max-w-[34rem] items-center justify-center gap-1.5 *:pointer-events-auto sm:gap-2">
          <Call kind="charge" on={c?.mine === "charge" ? c.mineLeft : 0} ready={live && c.met && c.ready} hot={invite && !alarm} onClick={() => call("charge")} id="duel-charge" icon={<SwordsIcon className="h-8 w-8 shrink-0 max-sm:h-7 max-sm:w-7" />} note="đánh đau hơn" cls="pd-red" />
          <span className="pd-pill pd-ink-sm grid w-[62px] shrink-0 place-items-center gap-1 rounded-2xl py-1 text-center text-[10px] font-black leading-none text-amber-100" data-testid="duel-calls" data-left={c?.left ?? 0} aria-label={`Hiệu Lệnh, còn ${c?.left ?? 0} lượt`}>
            {p.deputy ? "phó tướng" : c && !c.met ? "sắp gặp" : "Hiệu Lệnh"}
            <span className="flex gap-0.5">
              {Array.from({ length: Math.max(c?.left ?? 0, 2) }, (_, i) => (
                <span key={i} className={`h-3 w-3 rounded-full border-2 border-[#1a1530] ${i < (c?.left ?? 0) ? "bg-[#ffd34d]" : "bg-slate-600"}`} />
              ))}
            </span>
          </span>
          <Call kind="guard" on={c?.mine === "guard" ? c.mineLeft : 0} ready={live && c.met && c.ready} hot={alarm && !!c?.ready} onClick={() => call("guard")} id="duel-guard" icon={<ShieldIcon className="h-8 w-8 shrink-0 max-sm:h-7 max-sm:w-7" />} note="đỡ đòn" cls="pd-blue" />
          {c?.spell && (
            <button type="button" onClick={cast} disabled={!live} aria-label={`${SPELLS[c.spell].name}. ${SPELLS[c.spell].desc}`} title={`${SPELLS[c.spell].name} (phím 3)`} data-testid="duel-cast" className={`pd-btn pd-ink-sm grid h-14 w-[60px] shrink-0 place-items-center [@media(max-height:500px)]:h-12 ${c.spell === "meteor" ? "pd-gold" : "pd-ice"} ${c.met ? "pd-nudge" : ""}`}>
              <Art name={`phep-${c.spell}`} className="h-10 w-10 object-contain">
                {c.spell === "meteor" ? <MeteorIcon className="h-8 w-8" /> : <SnowIcon className="h-8 w-8" />}
              </Art>
            </button>
          )}
        </div>
      </div>

      {p.sending && (
        <div className="absolute inset-x-0 bottom-0 grid place-items-center p-3 pb-6" role="status">
          <div className="pd-panel pd-in max-w-sm p-3 text-center">
            <p className="pd-ink-sm text-base font-black text-amber-100">{p.failed ?? "Đang chốt kết quả hiệp…"}</p>
            {p.failed && (
              <button type="button" onClick={p.onRetry} data-testid="duel-resend" className="pd-btn pd-green pd-ink-sm mt-2 w-full py-2 text-lg">
                Gửi lại
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}

function Small({ onClick, label, id, cls, pressed, disabled, children }: { onClick: () => void; label: string; id: string; cls: string; pressed?: boolean; disabled?: boolean; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label} title={label} aria-pressed={pressed} data-testid={id} className={`pd-btn grid h-10 w-10 place-items-center text-base leading-none ${cls}`}>
      {children}
    </button>
  );
}

function Call({ kind, on, ready, hot, onClick, id, icon, note, cls }: { kind: CallKind; /** Còn tác dụng 0…1 */ on: number; ready: boolean; hot: boolean; onClick: () => void; id: string; icon: ReactNode; note: string; cls: string }) {
  return (
    <button type="button" onClick={onClick} disabled={!ready && !on} aria-label={`${CALLS[kind].name}. ${CALLS[kind].desc}`} title={`${CALLS[kind].name} (phím ${kind === "charge" ? 1 : 2}): ${CALLS[kind].desc}`} data-testid={id} data-on={on > 0} className={`pd-btn pd-ink-sm relative flex h-14 min-w-0 flex-1 [@media(max-height:500px)]:h-12 items-center justify-center gap-1.5 overflow-hidden px-1.5 text-left ${cls} ${hot ? "pd-call" : ""}`}>
      {icon}
      <span className="min-w-0">
        <span className="block whitespace-nowrap text-[15px] font-black leading-tight sm:text-lg">{CALLS[kind].name}</span>
        <span className="block whitespace-nowrap text-[11px] font-bold leading-tight sm:text-[12px]">{on > 0 ? "đang hô!" : note}</span>
      </span>
      {on > 0 && <span className="absolute inset-x-0 bottom-0 h-1.5 origin-left bg-[#ffe066]" style={{ transform: `scaleX(${on})` }} />}
    </button>
  );
}
