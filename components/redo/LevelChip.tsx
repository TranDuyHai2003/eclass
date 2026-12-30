import { cn } from "@/lib/utils";
import { LEVEL_NAME, isUrgent, type Level } from "@/lib/redo/traps";

/** Mức của câu; câu chưa gắn mức thì không hiện gì */
export function LevelChip({ level }: { level: Level }) {
  if (!level) return null;
  return <span className={cn("inline-block shrink-0 whitespace-nowrap rounded-md px-2 py-0.5 align-middle text-[13px] font-bold", isUrgent(level) ? "bg-rose-100 text-rose-800" : "bg-slate-100 text-slate-700")}>{LEVEL_NAME[level]}</span>;
}
