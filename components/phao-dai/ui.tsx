"use client";
/**
 * Giao diện kiểu game hoạt hình (PLAN-do-hoa-moi GĐ 3): nút dày có viền tối và gờ dưới (bấm thì lún xuống), chữ trắng viền
 * tối, bảng nền xanh đêm viền vàng, số nảy lên khi đổi. Chỉ CSS + SVG tự vẽ; lớp nào cũng có tiền tố `pd-`.
 */
import { useState, type ReactNode } from "react";
import type { TowerKind } from "@/lib/phao-dai/config";

const INK = "#1a1530";

const ink = (w: number) =>
  [`0 ${w + 1}px 0 ${INK}`, `${w}px 0 0 ${INK}`, `-${w}px 0 0 ${INK}`, `0 -${w}px 0 ${INK}`, `${w * 0.7}px ${w * 0.7}px 0 ${INK}`, `-${w * 0.7}px ${w * 0.7}px 0 ${INK}`, `${w * 0.7}px -${w * 0.7}px 0 ${INK}`, `-${w * 0.7}px -${w * 0.7}px 0 ${INK}`].join(",");

/**
 * postcss.config.mjs dịch @layer cho Safari cũ bằng cách cộng độ ưu tiên `:not(#\#)` vào lớp base của Tailwind (preflight
 * xoá viền, bo góc của nút). Lớp `pd-` cộng đúng mức đó để thắng preflight; tiện ích Tailwind (rounded-full…) được cộng nhiều
 * hơn nên vẫn ghi đè được lớp `pd-`.
 */
const BOOST = ":not(#\\#):not(#\\#)";

const RAW_CSS = `
.pd-btn{position:relative;border:2.5px solid ${INK};border-radius:16px;font-weight:900;
  box-shadow:inset 0 2px 0 rgba(255,255,255,.5),inset 0 -4px 0 rgba(0,0,0,.2),0 4px 0 ${INK},0 7px 14px rgba(10,8,30,.35);
  transition:transform .08s,box-shadow .08s,filter .15s}
.pd-btn:hover:not(:disabled){filter:brightness(1.08)}
.pd-btn:active:not(:disabled){transform:translateY(3px);
  box-shadow:inset 0 2px 0 rgba(255,255,255,.4),inset 0 -2px 0 rgba(0,0,0,.2),0 1px 0 ${INK},0 3px 6px rgba(10,8,30,.35)}
.pd-btn:disabled,.pd-btn[data-dim=true]{filter:grayscale(.65) brightness(.82)}
.pd-gold{background:linear-gradient(#ffe68a,#f7b733 55%,#e0900f);color:#3d2604}
.pd-green{background:linear-gradient(#b4f57a,#5ec43c 55%,#3a9a24);color:#fff}
.pd-red{background:linear-gradient(#ffa184,#f2553c 55%,#c5302b);color:#fff}
.pd-blue{background:linear-gradient(#93e6ff,#4ba9f2 55%,#3b6cd9);color:#fff}
.pd-violet{background:linear-gradient(#d3a8ff,#9a5cf0 55%,#6a35c9);color:#fff}
.pd-ice{background:linear-gradient(#c4f4ff,#5fd0f0 55%,#2f95c9);color:#fff}
.pd-stone{background:linear-gradient(#a3adc4,#6f7b98 55%,#4d5874);color:#fff}
.pd-night{background:linear-gradient(#4a5d8c,#34446d 55%,#283558);color:#fff}
.pd-ink{text-shadow:${ink(2)}}
.pd-ink-sm{text-shadow:${ink(1.2)}}
.pd-panel{background:linear-gradient(#304a80,#1d2b50);border:3px solid ${INK};border-radius:22px;color:#fff;
  box-shadow:inset 0 0 0 2px rgba(255,214,120,.6),inset 0 3px 0 2px rgba(255,255,255,.12),0 8px 0 rgba(26,21,48,.6),0 14px 34px rgba(0,0,0,.45)}
.pd-pill{background:rgba(24,20,52,.78);border:2.5px solid ${INK};border-radius:999px;color:#fff;
  box-shadow:inset 0 2px 0 rgba(255,255,255,.14),0 3px 0 rgba(26,21,48,.55)}
.pd-ribbon{background:linear-gradient(#ffd45e,#f0a92b);border:2.5px solid ${INK};border-radius:12px;color:#fff;
  box-shadow:inset 0 2px 0 rgba(255,255,255,.5),0 3px 0 ${INK}}
.pd-card{border:2.5px solid ${INK};border-radius:18px;overflow:hidden;
  box-shadow:inset 0 2px 0 rgba(255,255,255,.35),0 4px 0 ${INK},0 7px 14px rgba(10,8,30,.35);transition:transform .08s,box-shadow .08s,filter .15s}
.pd-card:hover:not([data-dim=true]){transform:translateY(-2px)}
.pd-card:active{transform:translateY(3px);box-shadow:inset 0 2px 0 rgba(255,255,255,.3),0 1px 0 ${INK}}
.pd-card[data-dim=true]{filter:grayscale(.7) brightness(.8)}
.pd-go{overflow:hidden}
.pd-go::after{content:"";position:absolute;inset:0;background:linear-gradient(105deg,transparent 40%,rgba(255,255,255,.55) 50%,transparent 60%);transform:translateX(-100%);animation:pd-shine 3.4s ease-in-out infinite}
.pd-cloud-l{animation:pd-cl 1.5s .25s cubic-bezier(.6,0,.8,.4) forwards}
.pd-cloud-r{animation:pd-cr 1.5s .25s cubic-bezier(.6,0,.8,.4) forwards}
.pd-slam{animation:pd-slam 2.4s .35s cubic-bezier(.3,1,.5,1) both}
.pd-bar-t{animation:pd-bt .35s ease-out}
.pd-bar-b{animation:pd-bb .35s ease-out}
.pd-pop{animation:pd-pop .35s cubic-bezier(.3,1.6,.5,1)}
.pd-rise{animation:pd-rise .9s ease-out forwards}
.pd-in{animation:pd-in .22s cubic-bezier(.3,1.4,.5,1)}
@keyframes pd-pop{0%{transform:scale(1)}35%{transform:scale(1.4)}100%{transform:scale(1)}}
@keyframes pd-shine{0%,62%{transform:translateX(-100%)}100%{transform:translateX(100%)}}
@keyframes pd-cl{to{transform:translateX(-115%) scale(1.25)}}
@keyframes pd-cr{to{transform:translateX(115%) scale(1.25)}}
@keyframes pd-slam{0%{opacity:0;transform:scale(2.6)}45%{opacity:1;transform:scale(.94)}60%{transform:scale(1)}100%{opacity:1;transform:scale(1.03)}}
@keyframes pd-bt{from{transform:translateY(-100%)}to{transform:none}}
@keyframes pd-bb{from{transform:translateY(100%)}to{transform:none}}
@keyframes pd-rise{0%{opacity:0;transform:translateY(4px)}15%{opacity:1}100%{opacity:0;transform:translateY(-22px)}}
@keyframes pd-in{from{opacity:0;transform:translateY(14px) scale(.94)}to{opacity:1;transform:none}}
@keyframes pd-shake{0%,100%{transform:translateX(0)}25%{transform:translateX(-4px)}75%{transform:translateX(4px)}}
@keyframes pd-star{0%{opacity:0;transform:scale(2.4) rotate(-30deg)}70%{opacity:1;transform:scale(.9)}100%{transform:scale(1)}}
@media (prefers-reduced-motion:reduce){.pd-pop,.pd-rise,.pd-in,.pd-slam,.pd-bar-t,.pd-bar-b,.pd-go::after{animation:none}.pd-btn,.pd-card{transition:none}}
`;

export const PD_CSS = RAW_CSS.replace(/\.pd-[a-z-]+/g, (cls) => cls + BOOST);

export function PdStyles() {
  return <style>{PD_CSS}</style>;
}

/**
 * Số trên thanh trạng thái: nảy lên mỗi lần đổi, kèm "+N" / "−N" bay lên.
 * Dùng mẫu "điều chỉnh state lúc render" của React (không cần effect).
 */
export function Counter({ value, icon, title, testId, gainClass = "text-lime-300", lossClass = "text-rose-300" }: { value: number; icon: ReactNode; title: string; testId: string; gainClass?: string; lossClass?: string }) {
  const [prev, setPrev] = useState(value);
  const [bump, setBump] = useState({ n: 0, delta: 0 });
  if (value !== prev) {
    setPrev(value);
    setBump({ n: bump.n + 1, delta: value - prev });
  }
  return (
    <span className="relative flex items-center gap-0.5 sm:gap-1" title={title} data-testid={testId}>
      <span key={`i${bump.n}`} className={`grid place-items-center ${bump.n ? "pd-pop" : ""}`}>
        {icon}
      </span>
      <span key={`v${bump.n}`} className={`pd-ink-sm min-w-[1.1em] tabular-nums sm:min-w-[1.6em] ${bump.n ? "pd-pop" : ""}`}>
        {value}
      </span>
      {bump.n > 0 && bump.delta !== 0 && (
        <span key={`d${bump.n}`} aria-hidden className={`pd-rise pd-ink-sm pointer-events-none absolute -bottom-4 left-6 text-xs font-black ${bump.delta > 0 ? gainClass : lossClass}`}>
          {bump.delta > 0 ? `+${bump.delta}` : `−${-bump.delta}`}
        </span>
      )}
    </span>
  );
}

/** Tranh nhỏ cho thẻ xây tháp (tự vẽ, không lấy từ game khác) */
export function TowerArt({ kind, className = "h-16 w-16" }: { kind: TowerKind; className?: string }) {
  const stone = (
    <>
      <path d="M18 62h28l-3-30H21z" fill="#8a93a8" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M22 44h20M21 53h22M30 32v12M34 44v9M27 53v9" stroke="#5d6680" strokeWidth="1.6" />
      <path d="M16 32h32v-6h-5v3h-5v-3h-4v3h-4v-3h-5v3h-4v-3h-5z" fill="#a4adc2" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M29 62v-7a3 3 0 0 1 6 0v7" fill="#5a3a24" stroke={INK} strokeWidth="2" />
    </>
  );
  if (kind === "cannon")
    return (
      <svg viewBox="0 0 64 64" className={className} aria-hidden>
        {stone}
        <circle cx="32" cy="20" r="7" fill="#4a4f5e" stroke={INK} strokeWidth="2.5" />
        <path d="M34 18l14-8 3 5-14 8z" fill="#3b3f4c" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
        <circle cx="50" cy="12" r="2.5" fill="#ffb347" />
        <circle cx="29" cy="18" r="2" fill="#fff" opacity=".5" />
      </svg>
    );
  if (kind === "tesla")
    return (
      <svg viewBox="0 0 64 64" className={className} aria-hidden>
        {stone}
        <path d="M32 26V14" stroke={INK} strokeWidth="3" />
        <circle cx="32" cy="11" r="7.5" fill="#c9a2ff" stroke={INK} strokeWidth="2.5" />
        <circle cx="29.5" cy="8.5" r="2.4" fill="#fff" opacity=".8" />
        <path d="M19 6l5 4-3 2 5 4M45 6l-5 4 3 2-5 4" stroke="#ffe066" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      {stone}
      <path d="M32 2l7 11-7 13-7-13z" fill="#9ff0ff" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M32 2v24M25 13h14" stroke="#4aa8d8" strokeWidth="1.4" />
      <path d="M14 18l3 2M50 18l-3 2M17 9l2 2M47 9l-2 2" stroke="#d8f8ff" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** Sao kết quả (0–3), sao đầy rơi xuống lần lượt */
export function Stars({ n }: { n: number }) {
  return (
    <div className="flex items-end justify-center gap-1" aria-label={`${n}/3 sao`} data-stars={n}>
      {[0, 1, 2].map((i) => (
        <svg
          key={i}
          viewBox="0 0 24 24"
          className={i === 1 ? "h-16 w-16" : "h-12 w-12"}
          style={i < n ? { animation: `pd-star .45s ${0.25 + i * 0.25}s cubic-bezier(.3,1.5,.5,1) both` } : undefined}
          aria-hidden
        >
          <path
            d="M12 1.8l3 6.4 7 .8-5.2 4.8 1.4 6.9L12 17.2l-6.2 3.5 1.4-6.9L2 9l7-.8z"
            fill={i < n ? "#ffd34d" : "#2a3354"}
            stroke={INK}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          {i < n && <path d="M9 7.5l1.6-3.3" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" opacity=".8" />}
        </svg>
      ))}
    </div>
  );
}
