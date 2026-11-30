"use client";
/**
 * Đồ thị kênh đo của hộp kính (RESEARCH_SCIENCE_CODEX.md §9.1 "Đồ thị"): một trục thời gian chung, tối đa HAI đường CÙNG đơn vị mỗi hàng;
 * đơn vị khác → hàng riêng (chung con trỏ thời gian). Rút gọn min/max theo cột điểm ảnh để giữ đỉnh. Có bảng số thay đồ thị.
 * Đường "ma" (lượt trước) để so A/B. SVG thuần — không chớp, không hoạt hình ngoài việc dữ liệu tăng dần.
 */
import { useMemo, useState } from "react";
import type { ModelDef, VarDef } from "@/lib/world/factory/science/model";
import { realOf, varIx } from "@/lib/world/factory/science/model";
import type { Recorder } from "@/lib/world/factory/science/lab";
import { fmtNum } from "@/lib/world/factory/science/units";
import { TPS } from "@/lib/world/factory/defs";
import { fitLine, pairedCompare } from "@/lib/world/factory/science/models/math";

type Lang = "vi" | "en";
const COL = ["#ecd7a9", "#7fd6ff", "#5ce0a4", "#ff9f7a"];
const W = 320;
const H = 92;

interface Series {
  x: VarDef;
  ys: number[];
  ghost?: number[];
}

function columns(t: number[], ys: number[], t0: number, t1: number, lo: number, hi: number): string {
  if (!t.length) return "";
  const cols = new Map<number, [number, number]>();
  for (let i = 0; i < t.length; i++) {
    const c = Math.round(((t[i] - t0) / Math.max(1, t1 - t0)) * (W - 2)) + 1;
    const v = ys[i];
    const m = cols.get(c);
    if (!m) cols.set(c, [v, v]);
    else {
      if (v < m[0]) m[0] = v;
      if (v > m[1]) m[1] = v;
    }
  }
  const yOf = (v: number) => (hi === lo ? H / 2 : H - 4 - ((v - lo) / (hi - lo)) * (H - 8));
  let d = "";
  for (const [c, [a, b]] of [...cols.entries()].sort((p, q) => p[0] - q[0])) {
    d += `${d ? "L" : "M"}${c},${yOf(a).toFixed(1)}`;
    if (b !== a) d += `L${c},${yOf(b).toFixed(1)}`;
  }
  return d;
}

export function Chart({ def, rec, ghost, lang, frame }: { def: ModelDef; rec: Recorder | null; ghost?: Recorder | null; lang: Lang; frame: number }) {
  const [table, setTable] = useState(false);
  const rows = useMemo(() => {
    if (!rec) return [];
    const byUnit = new Map<string, Series[]>();
    rec.keys.forEach((k, i) => {
      const x = def.vars[varIx(def, k)];
      const ys = rec.ch[i].map((v) => realOf(x, v));
      const g = ghost ? ghost.ch[i]?.map((v) => realOf(x, v)) : undefined;
      const arr = byUnit.get(x.unit) ?? [];
      if (arr.length < 2) arr.push({ x, ys, ghost: g });
      byUnit.set(x.unit, arr);
    });
    return [...byUnit.values()].slice(0, 2);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `frame` đổi khi bàn thử ghi thêm mẫu (Recorder là đối tượng đột biến)
  }, [def, rec, ghost, frame]);
  if (!rec || !rec.t.length) return <p className="w-sci__muted">{lang === "vi" ? "Chưa có số đo — bấm Đo." : "No samples yet — press Measure."}</p>;
  const t0 = Math.min(rec.t[0], ghost?.t[0] ?? Infinity);
  const t1 = Math.max(rec.t[rec.t.length - 1], ghost?.t[ghost.t.length - 1] ?? 0);
  const label = (s: Series) => `${s.x.sym || s.x.key} · ${s.x.name[lang]}`;
  // M4c · khớp đường cho chuỗi đầu (nửa sau của lượt — phần đã ổn định); M6 · so cặp với lượt trước (cùng chỉ số mẫu)
  const s0 = rows[0]?.[0];
  const half = Math.floor(rec.t.length / 2);
  const fit = s0 && rec.t.length >= 8 ? fitLine(rec.t.slice(half).map((t) => t - rec.t[half]), rec.ch[0].slice(half)) : null;
  const pc = s0 && s0.ghost && s0.ghost.length > 1 ? pairedCompare(s0.ghost.slice(0, s0.ys.length), s0.ys.slice(0, s0.ghost.length)) : null;
  return (
    <div className="w-sci__chart">
      {rows.map((ss, r) => {
        let lo = Infinity;
        let hi = -Infinity;
        for (const s of ss) for (const v of [...s.ys, ...(s.ghost ?? [])]) {
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
        const last = (s: Series) => s.ys[s.ys.length - 1];
        return (
          <figure key={r} className="w-sci__row">
            <figcaption>
              {ss.map((s, i) => (
                <span key={s.x.key}>
                  <i style={{ background: COL[i + r * 2] }} />
                  {label(s)}: <b>{fmtNum(last(s), lang)}</b> {s.x.unit}
                </span>
              ))}
            </figcaption>
            {!table && (
              <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ss.map(label).join(", ")} preserveAspectRatio="none">
                <line x1="0" x2={W} y1={H - 1} y2={H - 1} className="ax" />
                {ss.map((s, i) =>
                  s.ghost ? <path key={`g${i}`} d={columns(ghost!.t, s.ghost, t0, t1, lo, hi)} className="ghost" style={{ stroke: COL[i + r * 2] }} /> : null,
                )}
                {ss.map((s, i) => (
                  <path key={i} d={columns(rec.t, s.ys, t0, t1, lo, hi)} style={{ stroke: COL[i + r * 2] }} />
                ))}
                <text x="3" y="11">
                  {fmtNum(hi, lang)}
                </text>
                <text x="3" y={H - 5}>
                  {fmtNum(lo, lang)}
                </text>
              </svg>
            )}
          </figure>
        );
      })}
      {(fit || pc) && s0 && (
        <p className="w-sci__muted">
          {fit && (
            <>
              <b>{lang === "vi" ? "Khớp đường (M4c)" : "Line fit (M4c)"}</b> {s0.x.sym}: β = {fmtNum((fit.slope * TPS) / s0.x.scale, lang)} {s0.x.unit}/s · R² = {fmtNum(fit.r2, lang)}
            </>
          )}
          {fit && pc && " · "}
          {pc && (
            <>
              <b>{lang === "vi" ? "So lượt trước (M6)" : "vs previous run (M6)"}</b>: Δ̄ = {fmtNum(pc.mean, lang)} {s0.x.unit} ∈ [{fmtNum(pc.lo, lang)}; {fmtNum(pc.hi, lang)}] (n = {pc.n})
            </>
          )}
        </p>
      )}
      <div className="w-sci__chartfoot">
        <span>
          t: {fmtNum(t0 / TPS, lang)} → {fmtNum(t1 / TPS, lang)} s{ghost ? (lang === "vi" ? " · nét mờ = lượt trước" : " · faint = previous run") : ""}
        </span>
        <button type="button" className="w-sci__link" onClick={() => setTable((v) => !v)} aria-pressed={table}>
          {table ? (lang === "vi" ? "Đồ thị" : "Chart") : lang === "vi" ? "Bảng số" : "Table"}
        </button>
      </div>
      {table && (
        <table className="w-sci__table">
          <thead>
            <tr>
              <th>t (s)</th>
              {rows.flat().map((s) => (
                <th key={s.x.key}>
                  {s.x.sym || s.x.key} ({s.x.unit})
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pickRows(rec.t.length).map((i) => (
              <tr key={i}>
                <td>{fmtNum(rec.t[i] / TPS, lang)}</td>
                {rows.flat().map((s) => (
                  <td key={s.x.key}>{fmtNum(s.ys[i], lang)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
/** ≤ 10 hàng: đầu, cuối và rải đều */
function pickRows(n: number): number[] {
  if (n <= 10) return [...Array(n).keys()];
  const o = new Set<number>([0, n - 1]);
  for (let k = 1; k < 9; k++) o.add(Math.round((k * (n - 1)) / 9));
  return [...o].sort((a, b) => a - b);
}
