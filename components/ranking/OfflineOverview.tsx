import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ClassSummary } from "@/actions/ranking-offline";
import type { Trend } from "@/lib/ranking/offline-trend";
import { PANEL, TREND_STYLE } from "./trend-style";

const SHOWN = ["up", "flat", "down"] as const;

/** Tổng quát: ba thanh số em, rồi từng lớp (xuống vẽ sang trái, lên vẽ sang phải) */
export function OfflineOverview({ classes }: { classes: ClassSummary[] }) {
  const sum = (t: Trend) => classes.reduce((n, c) => n + c.counts[t], 0);
  const most = Math.max(1, ...SHOWN.map(sum));
  const widest = Math.max(1, ...classes.flatMap((c) => [c.counts.up, c.counts.down]));
  const few = sum("few");

  return (
    <div className="space-y-4">
      <section className={`${PANEL} space-y-3 p-4 sm:p-6`} aria-label="Số em đi lên, giữ mức, đi xuống">
        {SHOWN.map((t) => (
          <div key={t} className="flex items-center gap-3">
            <span className="w-[104px] shrink-0 text-sm font-bold sm:w-32 sm:text-base"><span style={{ color: TREND_STYLE[t].color }} aria-hidden>{TREND_STYLE[t].mark}</span> {TREND_STYLE[t].label}</span>
            <div className="h-9 flex-1">
              <div className="h-full rounded-r" style={{ width: `${(sum(t) / most) * 100}%`, background: TREND_STYLE[t].color }} />
            </div>
            <span className="w-14 shrink-0 text-right text-xl font-extrabold tabular-nums">{sum(t)} <span className="text-sm font-medium text-[#5B678F]">em</span></span>
          </div>
        ))}
        {few > 0 && <p className="text-sm text-[#5B678F]">○ {few} em chưa đủ bài để so</p>}
      </section>

      <section className={`${PANEL} p-2 sm:p-4`}>
        <div className="flex items-center gap-2 px-2 pb-1 pt-2 text-sm font-bold sm:px-3" aria-hidden>
          <span className="w-16 shrink-0 sm:w-28">Lớp</span>
          <span className="flex-1 text-right"><span style={{ color: TREND_STYLE.down.color }}>▼</span> Xuống</span>
          <span className="flex-1"><span style={{ color: TREND_STYLE.up.color }}>▲</span> Lên</span>
          <span className="w-5" />
        </div>
        {classes.map((c) => (
          <Link
            key={c.id}
            href={`/ranking?lop=${c.id}`}
            aria-label={`${c.name}: ${c.counts.down} em đi xuống, ${c.counts.up} em đi lên, ${c.counts.flat} em giữ mức, ${c.counts.few} em chưa đủ bài`}
            className="flex min-h-14 items-center gap-2 rounded-xl px-2 hover:bg-[#F3F1FD] sm:px-3"
          >
            <span className="w-16 shrink-0 break-words text-sm font-bold sm:w-28 sm:text-base">{c.name}</span>
            <Half n={c.counts.down} widest={widest} trend="down" />
            <Half n={c.counts.up} widest={widest} trend="up" />
            <ChevronRight className="h-5 w-5 shrink-0 text-[#5B678F]" aria-hidden />
          </Link>
        ))}
      </section>
    </div>
  );
}

function Half({ n, widest, trend }: { n: number; widest: number; trend: "up" | "down" }) {
  const left = trend === "down";
  return (
    <span className={`flex h-9 flex-1 items-center gap-1.5 ${left ? "-mr-2 flex-row-reverse border-r-2 border-[#9AA5C4]" : ""}`}>
      {/* Chừa chỗ cho con số để thanh dài nhất không đẩy số ra ngoài */}
      <span className={`h-6 ${left ? "rounded-l" : "rounded-r"}`} style={{ width: `calc((100% - 30px) * ${n / widest})`, background: TREND_STYLE[trend].color }} />
      <span className="text-sm font-bold tabular-nums">{n}</span>
    </span>
  );
}
