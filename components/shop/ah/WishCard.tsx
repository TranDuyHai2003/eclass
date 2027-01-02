"use client";

import type { StudentPointsPageData } from "@/lib/points/queries";
import { POINTS } from "@/lib/points/config";
import { cn } from "@/lib/utils";
import { RewardPic } from "./RewardArt";
import { CoinDot, fmt } from "./parts";

type Reward = StudentPointsPageData["rewards"][number];

export const HeartIcon = ({ size, className }: { size: number; className?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="#f472b6" stroke="#241e1a" strokeWidth="2" strokeLinejoin="round" aria-hidden className={className}>
    <path d="M12 21 3.4 12.3a5.6 5.6 0 0 1 7.9-7.9l.7.7.7-.7a5.6 5.6 0 0 1 7.9 7.9Z" />
    <path d="M7.2 7.3c-1.4.4-2.1 1.6-1.9 3" fill="none" stroke="#fffdf8" strokeLinecap="round" />
  </svg>
);

/** Mong muốn của em: món đã ghim và đường tới món đó; chưa ghim thì bày vài món để chạm chọn */
export function WishCard({ goal, rewards, balance, pending, onPin, onOpen, onEarn }: {
  goal: Reward | null;
  rewards: Reward[];
  balance: number;
  pending: boolean;
  onPin: (id: string | null) => void;
  onOpen: (r: Reward) => void;
  onEarn: () => void;
}) {
  const title = (
    <h2 className="ah-hand flex items-center gap-2 text-[17px] font-bold text-[#a32a5f]"><HeartIcon size={21} /> Mong muốn của em</h2>
  );

  if (!goal) {
    // Món để phấn đấu trước, món đủ xu rồi xếp sau
    const open = rewards.filter((r) => r.stock !== 0);
    const picks = [...open.filter((r) => r.price > balance), ...open.filter((r) => r.price <= balance).reverse()].slice(0, 4);
    if (picks.length === 0) return null;
    return (
      <section data-testid="wish-card" className="ah-panel ah-wish flex flex-wrap items-center gap-x-8 gap-y-3 px-6 py-4 max-sm:px-4">
        <div className="min-w-0 flex-[1_1_240px]">
          {title}
          <p className="mt-1 text-[15px] font-bold">Em thích món nào nhất? Chạm để ghim.</p>
        </div>
        <ul className="grid max-w-[540px] flex-[2_1_420px] grid-cols-4 gap-5 max-sm:gap-2">
          {picks.map((r) => (
            <li key={r.id} className="min-w-0">
              <button type="button" disabled={pending} onClick={() => onPin(r.id)} aria-label={`Ghim ${r.title}, ${fmt(r.price)} xu`} className="ah-wish-pick group w-full cursor-pointer text-center">
                <span className="relative flex aspect-square items-center justify-center rounded-[18px] border-[2.5px] border-[#241e1a] bg-[#fffdf8] p-2 shadow-[0_3px_0_#241e1a]">
                  <RewardPic title={r.title} kind={r.kind} imageUrl={r.imageUrl} className="h-full max-w-full" />
                  <HeartIcon size={24} className="absolute -right-2 -top-2 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
                </span>
                <span className="mt-2 line-clamp-2 text-[13px] font-extrabold leading-tight">{r.title}</span>
                <span className="mt-0.5 block text-xs font-bold text-[#6e4722]">{fmt(r.price)} xu</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  const left = Math.max(0, goal.price - balance);
  const pct = Math.min(100, Math.max(0, (balance / goal.price) * 100));
  const perWork = POINTS.homeworkSubmit + POINTS.homeworkReview.full;
  const soldOut = goal.stock === 0;
  return (
    <section data-testid="wish-card" className="ah-panel ah-wish flex items-center gap-7 px-6 py-5 max-sm:flex-col max-sm:items-stretch max-sm:gap-3 max-sm:px-4 max-sm:py-4">
      <button type="button" onClick={() => onOpen(goal)} aria-label={`Xem ${goal.title}`} className="ah-wish-stage relative flex h-[156px] w-[196px] shrink-0 cursor-pointer items-center justify-center max-sm:h-[118px] max-sm:w-full">
        <RewardPic title={goal.title} kind={goal.kind} imageUrl={goal.imageUrl} className="ah-gift-item relative h-[112px] max-sm:h-[92px]" />
        <HeartIcon size={38} className="absolute -right-3 -top-3 rotate-12" />
      </button>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center justify-between gap-3">
          {title}
          <button type="button" data-testid="wish-change" disabled={pending} onClick={() => onPin(null)} className="min-h-9 shrink-0 cursor-pointer text-[13px] font-extrabold text-[#8a5527] underline decoration-dotted underline-offset-4">Chọn món khác</button>
        </div>
        <p className="ah-hand text-[26px] font-bold leading-tight [overflow-wrap:anywhere] max-sm:text-[21px]">{goal.title}</p>
        <div className="mt-3 flex items-center gap-5 max-sm:flex-col max-sm:items-stretch max-sm:gap-3">
          <div className="min-w-0 flex-1">
            <div role="progressbar" aria-label={`Xu để đổi ${goal.title}`} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} className="relative h-[22px] rounded-full border-[2.5px] border-[#241e1a] bg-[#fffdf8]">
              <span className={cn("ah-wish-fill block h-full rounded-full", left === 0 && "ah-wish-full")} style={{ width: `${pct}%` }} />
              <span aria-hidden className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ left: `clamp(13px, ${pct}%, calc(100% - 13px))` }}><CoinDot size={30} /></span>
            </div>
            <p className="mt-2 flex justify-between gap-3 text-sm font-extrabold tabular-nums"><span>Em có {fmt(balance)} xu</span><span>{fmt(goal.price)} xu</span></p>
          </div>
          {soldOut ? (
            <span className="ah-btn ah-cream h-[50px] px-6 text-base" aria-disabled="true">Tạm hết hàng</span>
          ) : left === 0 ? (
            <button type="button" data-testid="wish-redeem" onClick={() => onOpen(goal)} className="ah-btn ah-gold h-[50px] shrink-0 px-7 text-[17px]">Đổi quà ngay</button>
          ) : (
            <button type="button" onClick={onEarn} className="ah-btn ah-coral h-[50px] shrink-0 px-6 text-base">Nộp bài kiếm xu</button>
          )}
        </div>
        <p className="mt-1.5 text-sm font-bold text-[#6e4722]">
          {left === 0 ? "Đủ xu rồi, món này là của em." : <>Còn <b className="text-[#a32a5f]">{fmt(left)} xu</b>{perWork > 0 && <>, khoảng {fmt(Math.ceil(left / perWork))} bài nộp đúng hạn và chữa đủ</>}.</>}
        </p>
      </div>
    </section>
  );
}
