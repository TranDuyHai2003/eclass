"use client";
/**
 * Sơ đồ cấu tạo L2 (RESEARCH_SCIENCE_CODEX.md §9.1 "CẤU TẠO: mặt cắt ↔ biến đã đo ↔ luật"): mỗi bộ phận là một khối nối với biến của kernel;
 * bộ phận "nóng" (biến ≠ 0, vd. áo đang dẫn nhiệt) viền vàng; chạm một bộ phận → bảng biến của nó (giá trị, đơn vị, vai trò).
 * Thấu kính có sơ đồ tia riêng (tia qua quang tâm + tia song song qua tiêu điểm) theo đúng số của kernel.
 * SVG thuần, tĩnh (không chớp).
 */
import { useState } from "react";
import type { ModelDef } from "@/lib/world/factory/science/model";
import { realOf, varIx } from "@/lib/world/factory/science/model";
import { fmtNum } from "@/lib/world/factory/science/units";

type Lang = "vi" | "en";
const ROLE: Record<string, [string, string]> = {
  param: ["tham số", "parameter"],
  state: ["trạng thái", "state"],
  out: ["đầu ra", "output"],
};

export function Diagram({ def, v, lang }: { def: ModelDef; v: number[]; lang: Lang }) {
  const [sel, setSel] = useState<string | null>(def.parts[0]?.id ?? null);
  const get = (k: string) => realOf(def.vars[varIx(def, k)], v[varIx(def, k)]);
  const n = def.parts.length;
  const BW = 92;
  const GAPX = 18;
  const Wd = n * BW + (n - 1) * GAPX + 8;
  const part = def.parts.find((p) => p.id === sel) ?? null;
  return (
    <div className="w-sci__diag">
      {def.id === "lens.thin@1" ? (
        <LensRays get={get} lang={lang} />
      ) : (
        <svg viewBox={`0 0 ${Wd} 96`} className="w-sci__parts" role="group" aria-label={lang === "vi" ? "Sơ đồ bộ phận" : "Part diagram"}>
          <defs>
            <marker id="sci-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
              <path d="M0,0 L8,4 L0,8 z" fill="rgba(236,215,169,0.7)" />
            </marker>
          </defs>
          {def.parts.map((p, i) => {
            const x = 4 + i * (BW + GAPX);
            const hot = p.hot ? get(p.hot) !== 0 : false;
            return (
              <g key={p.id}>
                {i > 0 && <line x1={x - GAPX + 1} y1={48} x2={x - 2} y2={48} className="arr" markerEnd="url(#sci-arr)" />}
                <rect
                  x={x}
                  y={8}
                  width={BW}
                  height={80}
                  rx={12}
                  className={`box ${hot ? "hot" : ""} ${sel === p.id ? "sel" : ""}`}
                  tabIndex={0}
                  role="button"
                  aria-pressed={sel === p.id}
                  aria-label={p.name[lang]}
                  onClick={() => setSel(p.id)}
                  onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setSel(p.id)}
                />
                <text x={x + BW / 2} y={26} className="nm">
                  {p.name[lang].length > 15 ? p.name[lang].slice(0, 14) + "…" : p.name[lang]}
                </text>
                {p.vars.slice(0, 3).map((k, j) => {
                  const x0 = def.vars[varIx(def, k)];
                  return (
                    <text key={k} x={x + BW / 2} y={46 + j * 15} className="vv">
                      {x0.sym}: {fmtNum(get(k), lang)} {x0.unit}
                    </text>
                  );
                })}
              </g>
            );
          })}
        </svg>
      )}
      {part && (
        <table className="w-sci__vars">
          <caption>{part.name[lang]}</caption>
          <tbody>
            {part.vars.map((k) => {
              const x = def.vars[varIx(def, k)];
              return (
                <tr key={k}>
                  <th>{x.sym}</th>
                  <td>{x.name[lang]}</td>
                  <td className="num">
                    {fmtNum(get(k), lang)} {x.unit}
                  </td>
                  <td className="role">{ROLE[x.role]?.[lang === "vi" ? 0 : 1] ?? ""}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {def.id === "lens.thin@1" && (
        <div className="w-sci__chips">
          {def.parts.map((p) => (
            <button key={p.id} type="button" className={`w-sci__chip ${sel === p.id ? "is-on" : ""}`} onClick={() => setSel(p.id)}>
              {p.name[lang]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** sơ đồ tia của thấu kính mỏng: vật, kính, ảnh, cảm biến — theo dₒ, f, dᵢ, hₒ, hᵢ thật của kernel (cm) */
function LensRays({ get, lang }: { get: (k: string) => number; lang: Lang }) {
  const f = get("fl");
  const dO = get("dobj");
  const di = get("di");
  const ho = get("ho");
  const hi = get("hi");
  const xs = get("xs");
  const kind = get("kind");
  const W = 320;
  const H = 120;
  const cx = W * 0.45;
  const k = Math.min((cx - 12) / Math.max(dO, f, 1e-6), (W - 12 - cx) / Math.max(Math.abs(di), xs, f, 1e-6));
  const sx = (d: number) => cx + d * k;
  const hmax = Math.max(Math.abs(ho), Math.abs(hi), 1) * 1.2;
  const sy = (h: number) => H / 2 - (h / hmax) * (H / 2 - 8);
  const ox = sx(-dO);
  const ix = sx(di);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-sci__rays" role="img" aria-label={lang === "vi" ? "Sơ đồ tia thấu kính" : "Lens ray diagram"}>
      <line x1="0" x2={W} y1={H / 2} y2={H / 2} className="axis" />
      <line x1={cx} x2={cx} y1={6} y2={H - 6} className="lens" />
      <circle cx={sx(f)} cy={H / 2} r="2.5" className="focus" />
      <circle cx={sx(-f)} cy={H / 2} r="2.5" className="focus" />
      <line x1={ox} x2={ox} y1={H / 2} y2={sy(ho)} className="obj" />
      {kind === 0 && (
        <>
          <line x1={ox} y1={sy(ho)} x2={cx} y2={sy(ho)} className="ray" />
          <line x1={cx} y1={sy(ho)} x2={ix} y2={sy(hi)} className="ray" />
          <line x1={ox} y1={sy(ho)} x2={ix} y2={sy(hi)} className="ray" />
          <line x1={ix} x2={ix} y1={H / 2} y2={sy(hi)} className="img" />
        </>
      )}
      <rect x={sx(xs) - 2} y={10} width="4" height={H - 20} className="sensor" />
      <text x={ox} y={H - 2} className="lb">
        {lang === "vi" ? "vật" : "object"}
      </text>
      <text x={sx(xs)} y={9} className="lb">
        {lang === "vi" ? "cảm biến" : "sensor"}
      </text>
      {kind !== 0 && (
        <text x={W / 2} y={14} className="warn">
          {kind === 1 ? (lang === "vi" ? "ảnh ảo — không hứng được" : "virtual image — cannot be caught") : lang === "vi" ? "ảnh ở vô cực" : "image at infinity"}
        </text>
      )}
    </svg>
  );
}
