"use client";
/** Mảnh giao diện dùng chung của "Đấu Pha Lê": bố cục theo cỡ màn, ảnh có phương án thay, thanh hai Pha Lê, hộp thoại */
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { coreHp, TROOPS } from "@/lib/phao-dai/duel/rules";
import { SHORT } from "@/lib/phao-dai/duel/story";
import type { MatchState, TroopKind } from "@/lib/phao-dai/duel/types";
import { FullscreenButton } from "../fullscreen";
import { SoundIcon, StoneIcon, SwordsIcon, TroopIcon } from "../icons";
import { boostCss } from "../ui";
import type { StageTick } from "./stage-types";

export { SHORT };
export const TROOP_BG: Record<TroopKind, string> = {
  guard: "from-[#7fb8f7] to-[#3763bd]",
  wolf: "from-[#a79bd8] to-[#564a94]",
  archer: "from-[#a5dd74] to-[#3f8a4a]",
  bat: "from-[#d79af2] to-[#7a3bb0]",
  golem: "from-[#e0bf8e] to-[#8d6440]",
};

/**
 * Bố cục: điện thoại dọc xếp chồng, màn rộng (kể cả điện thoại cầm ngang) chia cột. Viết bằng lưới có tên cho một cây DOM
 * dùng được ở mọi cỡ.
 */
const CSS = boostCss(`
.pd-btn:focus-visible,.pd-card:focus-visible,.pd-focus:focus-visible{outline:3px solid #ffd34d;outline-offset:2px}
.pd-sheet{border-bottom-left-radius:0;border-bottom-right-radius:0;border-bottom-width:0;box-shadow:inset 0 2px 0 rgba(255,214,120,.6),0 -8px 26px rgba(10,8,30,.4)}
.pd-prep{display:grid;gap:8px;grid-template-columns:minmax(0,5fr) minmax(0,6fr);grid-template-areas:"scout scout" "cards cards" "ask extra" "go go"}
.pd-prep-ask{grid-area:ask}
.pd-scroll{overflow-x:hidden;overflow-y:auto;scrollbar-width:thin;scrollbar-color:#6f86c4 transparent}
.pd-prep-scout{grid-area:scout}.pd-prep-cards{grid-area:cards}.pd-prep-extra{grid-area:extra}.pd-prep-go{grid-area:go}
.pd-units{display:grid;gap:7px;grid-template-columns:repeat(3,minmax(0,1fr))}
.pd-hot{outline:3px solid #8dff6a;outline-offset:1px}
.pd-bar{height:20px;border:2.5px solid #1a1530;border-radius:999px;background:rgba(20,16,44,.82);overflow:hidden;box-shadow:0 3px 0 rgba(26,21,48,.5)}
.pd-fill{height:100%;transition:width .18s linear}
.pd-fill-mine{background:linear-gradient(#b7f1ff,#4bb4f7 50%,#2f6fe0)}
.pd-fill-foe{margin-left:auto;background:linear-gradient(#ffc1a8,#f7604a 50%,#bd2430)}
.pd-nudge{animation:pd-nudge 1.6s ease-in-out infinite}
.pd-dot{animation:pd-dot 1.8s ease-in-out infinite}
.pd-call{outline:3px solid #ffe066;outline-offset:1px;animation:pd-call .7s ease-in-out infinite}
.pd-alarm{animation:pd-alarm .45s ease-in-out infinite alternate}
.pd-stamp{animation:pd-stamp 2.2s cubic-bezier(.3,1.4,.5,1) both}
@keyframes pd-nudge{0%,100%{transform:none}50%{transform:translateY(-3px)}}
@keyframes pd-call{0%,100%{transform:none}50%{transform:scale(1.05)}}
@keyframes pd-alarm{from{transform:scale(1)}to{transform:scale(1.07)}}
@keyframes pd-dot{0%,100%{transform:scale(1)}50%{transform:scale(1.14)}}
@keyframes pd-stamp{0%{opacity:0;transform:scale(1.7)}14%{opacity:1;transform:scale(1)}82%{opacity:1}100%{opacity:0;transform:scale(1.02)}}
@media (min-width:640px){
  .pd-sheet{border-bottom-width:3px;border-radius:22px}
  .pd-prep{gap:9px 12px;grid-template-columns:minmax(236px,320px) minmax(0,1fr);grid-template-rows:auto 1fr auto;grid-template-areas:"scout cards" "extra cards" "ask go"}
  .pd-units{grid-template-columns:repeat(6,minmax(0,1fr))}
}
@media (prefers-reduced-motion:reduce){.pd-nudge,.pd-dot,.pd-stamp,.pd-call,.pd-alarm{animation:none}.pd-fill{transition:none}}
`);
export const DuelStyles = () => <style>{CSS}</style>;

/** Ảnh hỏng nhớ lại để lần vẽ sau không nháy */
const broken = new Set<string>();

/** Ảnh vẽ tay ở public/games/phao-dai/doi-khang; chưa có hoặc hỏng thì hiện `children` */
export function Art({ name, className = "", children }: { name: string; className?: string; children?: ReactNode }) {
  const src = `/games/phao-dai/doi-khang/${name}.webp`;
  const [bad, setBad] = useState(() => broken.has(src));
  if (bad) return children ?? null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- ảnh tĩnh nhỏ, đã nén sẵn
    <img
      src={src}
      alt=""
      draggable={false}
      className={className}
      onError={() => {
        broken.add(src);
        setBad(true);
      }}
    />
  );
}

/** Chân dung quân; chưa có ảnh thì dùng dấu hiệu SVG cùng cỡ */
export const TroopArt = ({ kind, className = "h-14 w-14" }: { kind: TroopKind; className?: string }) => (
  <Art key={kind} name={`linh-${kind}`} className={`object-contain drop-shadow-[0_3px_3px_rgba(10,8,30,.45)] ${className}`}>
    <span className={`grid place-items-center ${className}`}>
      <TroopIcon kind={kind} className="h-[78%] w-[78%]" />
    </span>
  </Art>
);

/** Ô chân dung nhỏ có nền màu của quân */
export const TroopBadge = ({ kind, className = "h-12 w-12" }: { kind: TroopKind; className?: string }) => (
  <span className={`pd-card grid shrink-0 place-items-center bg-gradient-to-b ${TROOP_BG[kind]} ${className}`} title={TROOPS[kind].name}>
    <TroopArt kind={kind} className="h-[92%] w-[92%]" />
  </span>
);

export const Stone = ({ n, className = "", icon = "h-5 w-5" }: { n: number | string; className?: string; icon?: string }) => (
  <span className={`inline-flex items-center gap-1 whitespace-nowrap tabular-nums ${className}`}>
    <StoneIcon className={`${icon} shrink-0`} />
    {n}
  </span>
);

/* ---- số liệu đổi 10 lần mỗi giây khi giao tranh: để ngoài state cho cảnh 3D khỏi dựng lại ---- */
export interface TickStore {
  get: () => StageTick | null;
  set: (t: StageTick | null) => void;
  sub: (f: () => void) => () => void;
}
export function createTicks(): TickStore {
  let now: StageTick | null = null;
  const subs = new Set<() => void>();
  return {
    get: () => now,
    set: (t) => {
      now = t;
      subs.forEach((f) => f());
    },
    sub: (f) => {
      subs.add(f);
      return () => void subs.delete(f);
    },
  };
}
export const useTick = (s: TickStore) => useSyncExternalStore(s.sub, s.get, () => null);

/** Phần trăm hiện ra: còn chút máu thì không ghi 0 %, chưa đầy thì không ghi 100 % */
export function percent(core: number, max: number) {
  if (core <= 0) return 0;
  if (core >= max) return 100;
  return Math.min(99, Math.max(1, Math.round((core / max) * 100)));
}

function CoreBar({ name, core, max, units, foe = false }: { name: string; core: number; max: number; /** Quân còn lại, chỉ lúc giao tranh */ units?: number; foe?: boolean }) {
  const p = percent(core, max);
  return (
    <div className="min-w-0 flex-1" data-testid={foe ? "duel-core-foe" : "duel-core-mine"} data-left={p}>
      <div className={`pd-ink-sm flex items-baseline justify-between gap-1 text-[11px] font-black leading-none sm:text-[13px] ${foe ? "flex-row-reverse" : ""}`}>
        <span className="min-w-0 truncate pb-1 pt-0.5">{name}</span>
        <span className={`flex shrink-0 items-baseline gap-1.5 tabular-nums text-amber-100 ${foe ? "flex-row-reverse" : ""}`}>
          {units !== undefined && (
            <span className={`flex items-center gap-0.5 ${foe ? "text-rose-200" : "text-sky-200"}`} data-testid={foe ? "duel-units-foe" : "duel-units-mine"} aria-label={`còn ${units} quân`}>
              <SwordsIcon className="h-3.5 w-3.5" />
              {units}
            </span>
          )}
          {p}%
        </span>
      </div>
      <div className="pd-bar" role="progressbar" aria-label={`Pha Lê của ${name}`} aria-valuenow={p} aria-valuemin={0} aria-valuemax={100}>
        <div className={`pd-fill ${foe ? "pd-fill-foe" : "pd-fill-mine"}`} style={{ width: `${(100 * Math.max(0, core)) / max}%` }} />
      </div>
    </div>
  );
}

/** Thanh trên cùng trong trận: rời trận, hai Pha Lê, số hiệp, tiếng */
export function MatchTop({ foe, state, round, rounds, ticks, onQuit, muted, onMute }: { foe: string; state: MatchState; round: number; rounds: number; ticks: TickStore; onQuit: (() => void) | null; muted: boolean; onMute: () => void }) {
  const t = useTick(ticks);
  const core = t?.core ?? [state.sides[0].core, state.sides[1].core];
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center gap-1.5 bg-gradient-to-b from-[#141034]/60 to-transparent p-2 pb-4 sm:gap-3 sm:px-3">
      <button type="button" onClick={onQuit ?? undefined} disabled={!onQuit} aria-label="Rời trận" data-testid="duel-quit" className="pd-btn pd-stone pd-ink-sm pointer-events-auto grid h-10 w-10 shrink-0 place-items-center text-xl">
        ←
      </button>
      <div className="mx-auto flex min-w-0 max-w-3xl flex-1 items-center gap-1.5 text-white sm:gap-3">
        <CoreBar name="Nhà em" core={core[0]} max={state.sides[0].coreMax || coreHp(state.sides[0].home)} units={t?.units[0]} />
        <div className="pd-pill pd-ink-sm shrink-0 whitespace-nowrap px-2 py-1 text-center text-[13px] font-black leading-tight sm:px-3 sm:text-base" data-testid="duel-round">
          <span className="max-sm:block max-sm:text-[10px] max-sm:leading-none max-sm:text-amber-200">Hiệp </span>
          {Math.min(round, rounds)}/{rounds}
        </div>
        <CoreBar name={foe} core={core[1]} max={state.sides[1].coreMax || coreHp(state.sides[1].home)} units={t?.units[1]} foe />
      </div>
      <button type="button" onClick={onMute} aria-label={muted ? "Bật tiếng" : "Tắt tiếng"} aria-pressed={muted} className="pd-btn pd-night pointer-events-auto grid h-10 w-10 shrink-0 place-items-center">
        <SoundIcon muted={muted} />
      </button>
      <FullscreenButton className="pd-night pointer-events-auto hidden h-10 w-10 shrink-0 sm:grid" />
    </div>
  );
}

/** Hộp thoại: Esc hoặc bấm ra ngoài để đóng, tiêu điểm vào hộp rồi trả về nút cũ */
export function Dialog({ title, onClose, children, className = "max-w-md", testId }: { title: string; onClose: () => void; children: ReactNode; className?: string; testId?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") return close.current();
      if (e.key !== "Tab" || !box.current) return;
      const list = [...box.current.querySelectorAll<HTMLElement>("button:not(:disabled),a[href],input")];
      if (!list.length) return;
      const at = document.activeElement;
      const edge = e.shiftKey ? list[0] : list[list.length - 1];
      if (at === edge || at === box.current || !box.current.contains(at)) {
        e.preventDefault();
        list[e.shiftKey ? list.length - 1 : 0].focus();
      }
    };
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      before?.focus?.();
    };
  }, []);
  return (
    <div className="absolute inset-0 z-40 grid place-items-center bg-[#0d0a24]/70 p-3" onClick={onClose}>
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} data-testid={testId} onClick={(e) => e.stopPropagation()} className={`pd-panel pd-in flex max-h-[94dvh] w-full flex-col outline-none ${className}`}>
        <h2 className="pd-ink-sm px-4 pb-2 pt-3.5 text-xl font-black text-amber-100">{title}</h2>
        {children}
      </div>
    </div>
  );
}

/** "3 giờ trước" */
export function ago(iso: string, now = Date.now()) {
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  if (m < 2) return "vừa xong";
  if (m < 60) return `${m} phút trước`;
  if (m < 60 * 24) return `${Math.round(m / 60)} giờ trước`;
  return `${Math.round(m / 1440)} ngày trước`;
}
/** "5 giờ 20 phút" còn lại tới lúc `iso`; null nếu đã qua. `short`: chỉ giờ */
export function left(iso: string | null, now = Date.now(), short = false) {
  const m = iso ? Math.ceil((new Date(iso).getTime() - now) / 60000) : 0;
  if (m <= 0) return null;
  if (short && m >= 60) return `${Math.round(m / 60)} giờ`;
  return m < 60 ? `${m} phút` : `${Math.floor(m / 60)} giờ${m % 60 ? ` ${m % 60} phút` : ""}`;
}
