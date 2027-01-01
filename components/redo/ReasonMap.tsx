"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Calculator, ChevronDown, CircleHelp, Clock, Lightbulb, PencilLine, ScanSearch, Sigma, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { ALL_GROUPS, type GroupCode } from "@/lib/redo/reasons";

export const ICON: Record<GroupCode, LucideIcon> = { TINH: Calculator, DE: ScanSearch, GHI: PencilLine, CT: Sigma, CACH: Lightbulb, GIO: Clock, CHUA: CircleHelp };

/** Dòng trong cùng: một câu của em, hoặc một em trong lớp */
export interface MapRow { key: string; title: string; sub?: string; note?: string | null; state?: string; done?: boolean; href?: string; action?: string }
export interface MapError { code: string; group: GroupCode; label: string; fix: string; count: number; hint: string; rows: MapRow[] }

const tone = (careless: boolean, unsure: boolean) =>
  unsure ? { icon: "bg-slate-200 text-slate-700", bar: "bg-slate-400", on: "border-slate-500 bg-slate-50" }
  : careless ? { icon: "bg-amber-100 text-amber-800", bar: "bg-amber-400", on: "border-amber-500 bg-amber-50" }
  : { icon: "bg-blue-100 text-blue-700", bar: "bg-blue-600", on: "border-blue-600 bg-blue-50" };
const percent = (n: number, all: number) => Math.round((n / all) * 100);

/** Ít lỗi quá mà nói "phần lớn" là nói quá */
const ENOUGH = 5;

/** Bản đồ lỗi, mở dần: tổng quan → nhóm → lỗi cụ thể → từng câu. Dùng cho sổ của em, thầy xem một em, và cả lớp */
export function ReasonMap({ errors, who }: { errors: MapError[]; who: "Em" | "Em này" | "Cả lớp" }) {
  const [open, setOpen] = useState<GroupCode | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open) panel.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [open]);

  const groups = ALL_GROUPS.map((g) => ({ g, list: errors.filter((e) => e.group === g.code) })).map((x) => ({ ...x, count: x.list.reduce((s, e) => s + e.count, 0) })).filter((x) => x.count > 0).sort((a, b) => b.count - a.count);
  const total = groups.reduce((s, x) => s + x.count, 0);
  if (!total) return null;
  const sum = (f: (x: (typeof groups)[number]) => boolean) => groups.filter(f).reduce((s, x) => s + x.count, 0);
  const slip = sum((x) => x.g.careless), unsure = sum((x) => x.g.code === "CHUA"), weak = total - slip - unsure;
  const cur = groups.find((x) => x.g.code === open);
  const max = groups[0].count;
  const known = slip + weak;
  const by = `Theo lỗi ${who === "Cả lớp" ? "các em" : who === "Em" ? "em" : "em này"} đã ghi`;
  const headline = known < ENOUGH ? `Mới ghi ${total} lỗi, chưa đủ để kết luận` : slip / known >= 0.6 ? `${by}, phần lớn là nhầm lẫn` : weak / known >= 0.6 ? `${by}, phần lớn là chưa vững` : `${by}, nhầm lẫn và chưa vững gần ngang nhau`;

  return (
    <div data-testid="reason-map">
      <p className="text-lg font-extrabold leading-snug text-slate-900 sm:text-xl">{headline}</p>
      <div className="mt-3 flex h-4 gap-0.5 overflow-hidden rounded-full" aria-hidden>
        {[[slip, "bg-amber-400"], [weak, "bg-blue-600"], [unsure, "bg-slate-300"]].map(([n, c]) => Number(n) > 0 && <span key={String(c)} className={String(c)} style={{ width: `${(Number(n) / total) * 100}%` }} />)}
      </div>
      <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm font-semibold text-slate-600">
        {slip > 0 && <Key c="bg-amber-400" t="Nhầm lẫn" n={percent(slip, total)} />}
        {weak > 0 && <Key c="bg-blue-600" t="Chưa vững, hết giờ" n={100 - (slip ? percent(slip, total) : 0) - (unsure ? percent(unsure, total) : 0)} />}
        {unsure > 0 && <Key c="bg-slate-300" t="Chưa biết vì sao" n={percent(unsure, total)} />}
      </p>

      <div className={cn("mt-4 grid grid-cols-2 gap-2.5", groups.length === 4 ? "md:grid-cols-4" : groups.length !== 2 && "sm:grid-cols-3")}>
        {groups.map(({ g, count }) => {
          const Icon = ICON[g.code], c = tone(g.careless, g.code === "CHUA"), on = open === g.code;
          return (
            <button key={g.code} type="button" onClick={() => setOpen(on ? null : g.code)} aria-expanded={on} data-map-group={g.code}
              className={cn("touch-manipulation rounded-2xl border-2 p-3 text-left transition-colors", on ? c.on : "border-slate-200 bg-white hover:border-slate-400")}>
              <span className="flex items-center justify-between gap-2">
                <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", c.icon)}><Icon className="h-5 w-5" aria-hidden /></span>
                <span className="text-3xl font-extrabold tabular-nums leading-none text-slate-900">{count}</span>
              </span>
              <span className="mt-2 flex items-center justify-between gap-1 text-base font-extrabold text-slate-900"><span className="min-w-0">{g.label}</span> <ChevronDown className={cn("h-4 w-4 shrink-0 text-slate-400 transition-transform", on && "rotate-180")} aria-hidden /></span>
              <span className="mt-2 block h-1.5 rounded-full bg-slate-100" aria-hidden><span className={cn("block h-full rounded-full", c.bar)} style={{ width: `${(count / max) * 100}%` }} /></span>
            </button>
          );
        })}
      </div>

      {cur ? (
        <div ref={panel} key={cur.g.code} className="mt-3 rounded-2xl bg-slate-50 px-3 py-1 sm:px-4" data-testid="map-panel">
          <ul className="divide-y divide-slate-200">{cur.list.map((e) => <ErrorLine key={e.code} e={e} only={cur.list.length === 1} />)}</ul>
        </div>
      ) : <p className="mt-3 text-sm font-semibold text-slate-500">Bấm vào một ô để xem lỗi cụ thể.</p>}
    </div>
  );
}

const Key = ({ c, t, n }: { c: string; t: string; n: number }) => <span className="flex items-center gap-1.5"><span className={cn("h-2.5 w-2.5 rounded-full", c)} aria-hidden /> {t} <b className="font-extrabold tabular-nums text-slate-900">{n}%</b></span>;

const SHOWN = 5;
/** Một lỗi: tên và số lần; bấm mở ra cách tránh và các câu */
function ErrorLine({ e, only }: { e: MapError; only: boolean }) {
  const [all, setAll] = useState(false);
  return (
    <li>
      <details className="group" data-error={e.code} open={only}>
        <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 py-2.5 [&::-webkit-details-marker]:hidden">
          <span className="flex h-8 min-w-8 shrink-0 items-center justify-center rounded-lg bg-white px-1.5 text-base font-extrabold tabular-nums text-slate-900 ring-1 ring-slate-200">{e.count}</span>
          <span className="min-w-0 flex-1"><span className="block text-base font-bold text-slate-900">{e.label}</span><span className="block text-sm font-semibold text-slate-500">{e.hint}</span></span>
          <ChevronDown className="h-5 w-5 shrink-0 text-slate-500 transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="pb-3">
          {e.fix && <p className="rounded-xl bg-white px-3 py-2.5 text-sm font-semibold text-slate-800 ring-1 ring-slate-200"><b className="font-extrabold">Lần sau:</b> {e.fix}</p>}
          <ul className="mt-1 divide-y divide-slate-200">
            {(all ? e.rows : e.rows.slice(0, SHOWN)).map((r) => (
              <li key={r.key} className="flex items-start gap-2 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-base font-bold text-slate-900">{r.title}</p>
                  {r.sub && <p className="truncate text-sm font-semibold text-slate-500">{r.sub}</p>}
                  {r.note && <p className="text-sm font-semibold text-slate-700 [overflow-wrap:anywhere]">{r.note}</p>}
                  {r.state && <p className={cn("text-sm font-semibold", r.done ? "text-emerald-700" : "text-amber-700")}>{r.state}</p>}
                </div>
                {r.href && <Link href={r.href} prefetch={false} className="shrink-0 rounded-lg px-2 py-1.5 text-sm font-bold text-blue-700 hover:bg-blue-100">{r.action ?? "Xem câu"}</Link>}
              </li>
            ))}
          </ul>
          {!all && e.rows.length > SHOWN && <button type="button" onClick={() => setAll(true)} className="min-h-11 text-sm font-bold text-blue-700 underline underline-offset-2">Xem cả {e.rows.length}</button>}
        </div>
      </details>
    </li>
  );
}
