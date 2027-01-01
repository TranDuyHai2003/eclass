"use client";
import { useRef, type ReactNode } from "react";
import Link from "next/link";
import { Check, ChevronDown, ChevronRight, CirclePlay, FileText, Lock, MonitorPlay, PencilLine, Upload } from "lucide-react";
import { cn } from "@/lib/utils";
import { splitLessonTitle } from "@/lib/lesson-title";
import s from "./LessonLadder.module.css";

const KINDS = {
  video: { icon: CirclePlay, bg: "from-[#4A68EA] to-[#324FD6]" },
  file: { icon: FileText, bg: "from-[#9B7BF0] to-[#6F4BD8]" },
  test: { icon: PencilLine, bg: "from-[#2A3F92] to-[#17234B]" },
  practice: { icon: MonitorPlay, bg: "from-[#23AE84] to-[#0D8560]" },
  upload: { icon: Upload, bg: "from-[#FF9A62] to-[#E5692F]" },
};

/** Một bậc thang = một việc của bài. `main` = việc chính chưa làm, nổi màu vàng. */
export function Rung({ kind, label, note, action, done, main, href, external, onClick, expanded }: {
  kind: keyof typeof KINDS;
  label: string;
  note?: string;
  action: string;
  done?: boolean;
  main?: boolean;
  href?: string;
  external?: boolean;
  onClick?: (e: React.MouseEvent) => void;
  expanded?: boolean;
}) {
  const { icon: Icon, bg } = KINDS[kind];
  const className = cn(s.rung, "rounded-2xl py-2 pl-2.5 pr-[9px] text-left text-[#17234B]", main ? cn(s.main, "bg-gradient-to-b from-[#FFDC7E] to-[#FFCB48]") : "bg-white");
  const inner = (
    <>
      <span className={cn("grid shrink-0 place-items-center text-white", main ? "h-11 w-11 rounded-[13px] bg-[#17234B] text-[#FFCE54]" : cn("h-[34px] w-[34px] rounded-[11px] bg-gradient-to-br", bg))}>
        <Icon className={main ? "h-[22px] w-[22px]" : "h-[19px] w-[19px]"} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("block font-bold leading-snug", main ? "text-[17px] max-[359px]:text-[15px]" : "text-[15.5px] max-[359px]:text-[14.5px]")}>{label}</span>
        {note && <span className="block text-sm font-semibold leading-tight">{note}</span>}
      </span>
      <span className={cn("flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[11px] text-sm font-bold", main ? "bg-[#17234B] py-2.5 pl-3.5 pr-2.5 text-white max-[359px]:pl-2.5 max-[359px]:pr-1.5" : "bg-[#EEF1FF] px-2.5 py-1.5 text-[#1D2F8C]")}>
        {done && <Check className="h-4 w-4 text-[#0A7A54]" strokeWidth={3} aria-hidden />}
        {action}
        {!done && <ChevronRight className="h-3.5 w-3.5" aria-hidden />}
      </span>
    </>
  );
  if (!href) return <button type="button" onClick={onClick} aria-expanded={expanded} className={className}>{inner}</button>;
  if (external) return <a href={href} target="_blank" rel="noopener" className={className}>{inner}</a>;
  return <Link href={href} onClick={onClick} className={className}>{inner}</Link>;
}

/** Thẻ một bài học. Bấm đầu thẻ thì thang thả xuống ngay tại chỗ. */
export function LessonCard({ lessonId, title, sub, tone, active, locked, open, closing, onToggle, children }: {
  lessonId: string;
  title: string;
  sub: string;
  tone?: "due" | "done";
  active: boolean;
  locked: boolean;
  open: boolean;
  /** Đang thu lại (giữ nội dung tới hết hoạt ảnh) */
  closing: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { no, name } = splitLessonTitle(title);
  const click = () => {
    onToggle();
    // Bài phía trên vừa đóng có thể đẩy bài này lên khỏi màn hình: xong hoạt ảnh thì kéo lại cho thấy
    if (!open) setTimeout(() => {
      const r = ref.current?.getBoundingClientRect();
      const box = ref.current?.closest("[data-lesson-scroll]")?.getBoundingClientRect();
      if (r && r.top < Math.max(box?.top ?? 0, 64)) ref.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    }, 340);
  };
  return (
    <div ref={ref} data-lesson={lessonId} className={cn(s.card, open && s.open, "scroll-mt-28 border-[1.5px] bg-white xl:scroll-mt-2", open ? "border-[#1B2D90]" : "border-[#E1DCF6]")}>
      <button type="button" onClick={click} aria-expanded={open} aria-current={active || undefined} className={cn(s.head, "relative flex w-full items-center gap-3 rounded-[18px] px-3.5 py-3 text-left", locked && "opacity-60")}>
        <span className={cn("grid h-[42px] w-[42px] shrink-0 place-items-center rounded-[13px] text-[16px] font-extrabold tabular-nums transition-colors", open || active || tone === "due" ? "bg-[#324FD6] text-white" : "bg-[#F0EDFB] text-[#324FD6]")}>
          {locked ? <Lock className="h-[18px] w-[18px]" aria-hidden /> : no ?? <PencilLine className="h-[19px] w-[19px]" aria-hidden />}
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn("block break-words text-[15px] font-bold leading-snug transition-colors", open ? "text-white" : "text-[#17234B]")}>{name}</span>
          <span className={cn("mt-0.5 block text-sm leading-snug transition-colors", tone === "due" ? cn("font-bold", open ? "text-[#FFD570]" : "text-[#A84A06]") : cn("font-medium", open ? "text-[#CFD8FF]" : tone === "done" ? "text-[#0B6B47]" : "text-[#4C587E]"))}>
            {active && "Đang học · "}{sub}
          </span>
        </span>
        <ChevronDown className={cn("h-5 w-5 shrink-0 transition-transform duration-300", open ? "rotate-180 text-white" : "text-[#4C587E]")} aria-hidden />
      </button>
      {(open || closing) && (
        <div className={cn(s.body, closing && s.closing)} inert={closing}>
          <div className={s.clip}><div className={cn(s.ladder, "px-3 pb-[23px] pt-3")}>{children}</div></div>
        </div>
      )}
    </div>
  );
}
