"use client";
/**
 * HỘP KÍNH — mở một máy theo 4 lớp ngay trong cảnh (RESEARCH_SCIENCE_CODEX.md §3, §9.1):
 *   Vận hành (L0) · Đo (L1: bàn thử chạy lõi thật, đồ thị / bảng số, so lượt trước) · Cấu tạo (L2: sơ đồ bộ phận ↔ biến) ·
 *   Mô hình (L3: phương trình lời → số → đầy đủ, "Áp dụng khi…", giả định, nguồn; THIẾT KẾ: chỉnh tham số rồi chạy A/B).
 * Cùng MỘT kernel cho mọi lớp — đổi lớp chỉ đổi cách trình bày. Lớp khoá theo tiến trình (progress.ts) — có đường mở bằng Hồ sơ.
 * Điện thoại: tấm dưới, tab ≥ 44 px, cuộn trong bảng.
 */
import { useMemo, useState } from "react";
import { Lock, Pin, NotebookPen, BellPlus, Play, RotateCcw, X } from "lucide-react";
import { MODEL_BY_ID } from "@/lib/world/factory/science/catalog";
import { getter, realOf, varIx, type ModelDef } from "@/lib/world/factory/science/model";
import type { Recorder } from "@/lib/world/factory/science/lab";
import { QUESTS } from "@/lib/world/factory/science/quests";
import { BRANCHES, TECH_BY_ID } from "@/lib/world/factory/science/tree";
import { addNote, addReminder, buyCutaway, layerCap, pin, probeCap } from "@/lib/world/factory/science/progress";
import { fmtNum } from "@/lib/world/factory/science/units";
import { useEscLayer } from "../../ui/escStack";
import { qolToast } from "../../ui/notes";
import { live } from "../factoryState";
import { Chart } from "./Chart";
import { Diagram } from "./Diagram";
import { entRig, labRig, useBenchRun, type Rig } from "./benchRun";
import { sciSet, useSci, type GlassTarget } from "./scienceStore";
import { usePtr } from "../ui/coarse";

type Lang = "vi" | "en";
/** thời lượng bàn thử theo mô hình (tick) */
const LAB_TICKS: Record<string, number> = {
  "heat.twoNode@1": 400,
  "gas.bulb@1": 600,
  "pipe.poiseuille@1": 400,
  "rc.step@1": 40,
  "lens.thin@1": 80,
  "hoist.pulley@1": 1200,
  "wheel.flume@1": 200,
  "resonance.string@1": 400,
};
const ENT_TICKS = 2400;
const LAYERS: [string, string][] = [
  ["Vận hành", "Operate"],
  ["Đo", "Measure"],
  ["Cấu tạo", "Inside"],
  ["Mô hình", "Model"],
];
const TIERS: [string, string][] = [
  ["Lời", "Words"],
  ["Số", "Numbers"],
  ["Đầy đủ", "Full"],
];

/** định mức L0 sinh từ ca chuẩn (chạy kernel thật một lần) */
function ratedOf(def: ModelDef, lang: Lang): string | null {
  if (!def.rated || !def.kernel) return null;
  const r = labRig(def.id, def.rated.over ?? {}, def.rated.ticks);
  for (let i = 0; i < def.rated.ticks; i++) r.sim.step();
  const x = def.vars[varIx(def, def.rated.key)];
  return `${x.sym} = ${fmtNum(realOf(x, r.dev.v[varIx(def, def.rated.key)]), lang)} ${x.unit}`;
}

export function liveWatchKey(model: string, x: number, y: number): string | null {
  if (model === "chest.stock@1") return `chest:${x},${y}`;
  if (model === "machine.rhythm@1") return `busy:${x},${y}`;
  if (model === "belt.meter@1") return `belt:${x},${y}`;
  return null;
}

export function GlassBox({ target, lang, onClose }: { target: GlassTarget; lang: Lang; onClose: () => void }) {
  // dùng chuột: "Chạm" → "Nhấp" (toolNames.byPointer)
  const P = usePtr();
  const T = (a: string, b: string) => P(lang === "vi" ? a : b);
  const def = MODEL_BY_ID.get(target.model)!;
  const s = useSci((st) => st.s);
  const layer = useSci((st) => st.layer);
  const cap = layerCap(s, def.id, def.node);
  const [over, setOver] = useState<Record<string, number>>({});
  const [rig, setRig] = useState<Rig | null>(null);
  const [ghost, setGhost] = useState<Recorder | null>(null);
  const [tier, setTier] = useState(0);
  useEscLayer(true, onClose);
  const rated = useMemo(() => ratedOf(def, lang), [def, lang]);
  const preview = useMemo(() => (target.kind === "lab" && def.kernel ? labRig(def.id, over, 0).dev : null), [def, over, target.kind]);
  const run = useBenchRun(rig, target.kind === "lab" ? 8 : 60);
  const dev = rig?.dev ?? preview;
  const v = rig?.dev.v ?? (target.kind === "lab" && target.v ? target.v : (dev?.v ?? def.vars.map((x) => x.dflt ?? 0)));
  const g = getter(def, v);
  const br = BRANCHES.find((b) => b.id === def.branch)!;
  const node = TECH_BY_ID.get(def.node);
  const quests = QUESTS.filter((q) => q.model === def.id);

  const measure = () => {
    if (rig) setGhost(rig.lab.rec.get(rig.dev.id) ?? null);
    const r = target.kind === "lab" ? labRig(def.id, over, LAB_TICKS[def.id] ?? 400) : entRig(def.id, target.x, target.y, ENT_TICKS);
    if (!r) return qolToast(T("Không tạo được bàn thử cho màn này", "Couldn't build a bench for this level"), { kind: "warn" });
    setRig(r);
  };
  const setLayer = (l: 0 | 1 | 2 | 3) => useSci.setState({ layer: l });
  const note = () => {
    const outs = def.vars.filter((x) => x.role === "out" || x.role === "state").slice(0, 6);
    const r = addNote(s, {
      at: live.frame?.tick ?? 0,
      title: `${def.name[lang]}${target.kind === "ent" ? ` (${target.x},${target.y})` : ""}`,
      lines: outs.map((x) => `${x.sym || x.key} = ${fmtNum(realOf(x, v[varIx(def, x.key)]), lang)} ${x.unit}`),
    });
    if (!r.ok) return qolToast(T("Sổ đầy — thêm trang tốn 1 điểm nghiên cứu (còn 0)", "Notebook full — a new page costs 1 research point (you have 0)"), { kind: "warn" });
    sciSet(r.s);
    qolToast(T("Đã ghi số đo vào sổ", "Measurements copied to the notebook"), { ms: 1600 });
  };
  const watch = target.kind === "ent" ? liveWatchKey(def.id, target.x, target.y) : null;
  const doPin = () => {
    if (!watch) return;
    const r = pin(s, watch);
    if (!r.ok) return qolToast(T(`Hết đầu đo (${probeCap(s)}) — bỏ ghim một đồ thị hoặc nghiên cứu Thước băng / Nhiệt kế`, `Out of probes (${probeCap(s)}) — unpin a graph or research Belt gauge / Thermometer`), { kind: "warn" });
    sciSet(r.s);
    qolToast(T("Đã ghim (dùng 1 đầu đo)", "Pinned to the screen (uses 1 probe)"), { ms: 1600 });
  };
  const remind = () => {
    if (!watch) return;
    const [kind] = watch.split(":");
    const thr = kind === "chest" ? 20 : kind === "busy" ? 50 : 5;
    const op = kind === "chest" ? ">=" : "<=";
    const label =
      kind === "chest" ? T(`Kho (${target.kind === "ent" ? `${target.x},${target.y}` : ""}) ≥ 20 món`, `Bin ≥ 20 items`) : kind === "busy" ? T("Máy bận ≤ 50 %", "Machine busy ≤ 50 %") : T("Băng ≤ 5 món/phút", "Belt ≤ 5 items/min");
    const r = addReminder(s, { watch, label, op, thr }, live.frame?.tick ?? 0);
    if (!r.ok) return qolToast(r.why === "cap" ? T("Đã có 2 nhắc nhở", "Reminder limit reached (max 2)") : T("Đặt nhắc nhở: 1 điểm nghiên cứu", "A reminder costs 1 research point"), { kind: "warn" });
    sciSet(r.s);
    qolToast(T(`Nhắc nhở: ${label} · tốn 1 điểm / 10 phút xưởng chạy`, `Reminder: ${label} · upkeep 1 point / 10 factory minutes`), { ms: 2400 });
  };

  const locked = layer > cap;
  const playerParams = def.vars.filter((x) => x.role === "param" && x.who === "player");

  return (
    <div className="w-sci__panel w-sci__glass w-fc__glass" role="dialog" aria-label={def.name[lang]} data-nonmodal>
      <header className="w-sci__head">
        <span className="w-sci__node" style={{ background: br.color }}>
          {def.node}
        </span>
        <div className="w-sci__ttl">
          <b>{def.name[lang]}</b>
          <small>
            {br.name[lang]}
            {node ? ` · ${node.name[lang]}` : ""}
            {target.kind === "ent" ? T(` · tại (${target.x}, ${target.y})`, ` · fitted at (${target.x}, ${target.y})`) : T(" · bàn thử", " · bench")}
          </small>
        </div>
        <button type="button" className="w-sci__x" onClick={onClose} aria-label={T("Đóng", "Close")}>
          <X size={16} />
        </button>
      </header>
      <nav className="w-sci__tabs" role="tablist">
        {LAYERS.map(([a, b], i) => (
          <button key={i} type="button" role="tab" data-tut={`glass-${i}`} aria-selected={layer === i} className={`w-sci__tab ${layer === i ? "is-on" : ""}`} onClick={() => setLayer(i as 0 | 1 | 2 | 3)}>
            <small>L{i}</small> {T(a, b)}
            {i > cap && <Lock size={12} aria-label={T("khoá", "locked")} />}
          </button>
        ))}
      </nav>
      <div className="w-sci__body" data-scroll-ok>
        {locked ? (
          <LockedLayer def={def} layer={layer} lang={lang} />
        ) : layer === 0 ? (
          <>
            <p className="w-sci__lead">{def.blurb[lang]}</p>
            {rated && def.rated && (
              <p>
                <b>{T("Định mức", "Rating")}:</b> {def.rated.label[lang]} → <code>{rated}</code>
                <br />
                <small className="w-sci__muted">{T("Lấy từ ca chuẩn của mô hình máy.", "Generated from a standard case by the machine's own model.")}</small>
              </p>
            )}
            <p className="w-sci__muted">
              <b>{T("Áp dụng khi", "Valid when")}:</b> {def.eqs[0].applies[lang]}
            </p>
            <p>
              <b>{T("Mở ra để", "Open it to")}:</b> {def.uses[lang]}
            </p>
            <div className="w-sci__chips">
              {def.links.map((l) => {
                const b = BRANCHES.find((x) => x.id === l)!;
                return (
                  <span key={l} className="w-sci__chip" style={{ borderColor: b.color }}>
                    {b.name[lang]}
                  </span>
                );
              })}
            </div>
            {quests.length > 0 && (
              <p className="w-sci__muted">
                {T("Điều tra được", "Investigations")}: {quests.map((q) => `#${q.n} ${q.title[lang]}`).join(" · ")}
              </p>
            )}
          </>
        ) : layer === 1 && target.kind === "lab" && def.attach !== "lab" ? (
          <p className="w-sci__muted">
            {T(
              `Đo ngay tại xưởng: chọn công trình → "Mở hộp kính"${quests.length ? `, hoặc chạy lại nhiệm vụ #${quests.map((q) => q.n).join(", #")}` : ""}.`,
              `This instrument measures the real factory: pick a structure → "Open glass box"${quests.length ? `, or rerun investigation #${quests.map((q) => q.n).join(", #")}` : ""}.`,
            )}
          </p>
        ) : layer === 1 ? (
          <>
            <p className="w-sci__muted">
              {target.kind === "ent"
                ? T("Bàn thử sao lại bố cục hiện tại, gắn đầu đo rồi chạy 2 phút xưởng (tăng tốc, cùng lõi).", "The bench copies your current layout, fits the probe and runs 2 factory minutes (sped up, same core).")
                : T("Bàn thử dùng lõi của máy. Dừng / chạy lại tuỳ ý.", "The bench runs the machine's own kernel — rerun any time.")}
            </p>
            <div className="w-sci__acts">
              <button type="button" className="w-fc__btn w-fc__btn--go" onClick={measure} disabled={!!rig && !run.done}>
                <Play size={16} /> {rig && !run.done ? `${Math.round(run.p * 100)} %` : rig ? T("Đo lại", "Measure again") : T("Đo", "Measure")}
              </button>
              {watch && (
                <button type="button" className="w-fc__btn" onClick={doPin} title={T("Ghim số đo trực tiếp — tốn 1 đầu đo", "Pin the live channel to the screen — uses 1 probe")}>
                  <Pin size={16} /> {T("Ghim", "Pin")}
                </button>
              )}
              {watch && (
                <button type="button" className="w-fc__btn" onClick={remind} title={T("Nhắc nhở: 1 điểm + 1 điểm / 10 phút", "Reminder: 1 point + 1 point / 10 minutes")}>
                  <BellPlus size={16} />
                </button>
              )}
              <button type="button" className="w-fc__btn" onClick={note} disabled={!rig || !run.done} title={T("Ghi số đo vào sổ (3 trang miễn phí, sau đó 1 điểm / trang)", "Copy to the notebook (3 free pages, then 1 point / page)")}>
                <NotebookPen size={16} />
              </button>
            </div>
            <Chart def={def} rec={rig ? (rig.lab.rec.get(rig.dev.id) ?? null) : null} ghost={ghost} lang={lang} frame={run.frame} />
            {rig && (
              <table className="w-sci__vars">
                <tbody>
                  {def.vars
                    .filter((x) => x.role === "out" || x.role === "state")
                    .slice(0, 8)
                    .map((x) => (
                      <tr key={x.key}>
                        <th>{x.sym}</th>
                        <td>{x.name[lang]}</td>
                        <td className="num">
                          {fmtNum(g(x.key), lang)} {x.unit}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
          </>
        ) : layer === 2 ? (
          <>
            <Diagram def={def} v={v} lang={lang} />
            <p className="w-sci__muted">{T("Viền vàng = đang có dòng / tác động (biến ≠ 0). Chạm bộ phận để xem biến.", "Gold outline = active (variable ≠ 0). Tap a block to see its variables.")}</p>
          </>
        ) : (
          <>
            <div className="w-sci__seg" role="radiogroup" aria-label={T("Cách xem", "Presentation level")}>
              {TIERS.map(([a, b], i) => (
                <button key={i} type="button" role="radio" aria-checked={tier === i} className={`w-sci__chip ${tier === i ? "is-on" : ""}`} onClick={() => setTier(i)}>
                  {T(a, b)}
                </button>
              ))}
            </div>
            {def.eqs.map((e) => (
              <div key={e.id} className="w-sci__eq">
                <p className={tier === 2 ? "math" : ""}>{tier === 0 ? e.words[lang] : tier === 1 ? e.num(g, lang) : e.full}</p>
                <small>
                  <b>{T("Áp dụng khi", "Valid when")}:</b> {e.applies[lang]}
                </small>
              </div>
            ))}
            {target.kind === "lab" && playerParams.length > 0 && (
              <div className="w-sci__design">
                <h4>{T("Thiết kế — đổi tham số rồi chạy A/B", "Design — change parameters, then run A/B")}</h4>
                {playerParams.map((x) => {
                  const cur = over[x.key] ?? x.dflt ?? 0;
                  return (
                    <label key={x.key} className="w-sci__slider">
                      <span>
                        {x.sym} · {x.name[lang]}: <b>{fmtNum(realOf(x, cur), lang)}</b> {x.unit}
                      </span>
                      <input type="range" min={x.min} max={x.max} step={x.step || 1} value={cur} onChange={(ev) => setOver((o) => ({ ...o, [x.key]: Number(ev.target.value) }))} aria-label={x.name[lang]} />
                    </label>
                  );
                })}
                <div className="w-sci__acts">
                  <button
                    type="button"
                    className="w-fc__btn w-fc__btn--go"
                    onClick={() => {
                      measure();
                      setLayer(1);
                    }}
                  >
                    <Play size={16} /> {T("Chạy A/B", "Run A/B")}
                  </button>
                  <button type="button" className="w-fc__btn" onClick={() => setOver({})}>
                    <RotateCcw size={16} /> {T("Mặc định", "Defaults")}
                  </button>
                </div>
              </div>
            )}
            <details className="w-sci__more">
              <summary>{T("Giả định · bất biến · nguồn", "Assumptions · invariants · sources")}</summary>
              <ul>
                {def.assumptions.map((a, i) => (
                  <li key={`a${i}`}>{a[lang]}</li>
                ))}
                {def.invariants.map((a, i) => (
                  <li key={`i${i}`}>
                    <b>{T("Bất biến", "Invariant")}:</b> {a[lang]}
                  </li>
                ))}
                {def.sources.map((src, i) => (
                  <li key={`s${i}`}>
                    {src.url && src.url.startsWith("https://") ? (
                      <a href={src.url} target="_blank" rel="noreferrer noopener">
                        {src.t}
                      </a>
                    ) : (
                      src.t
                    )}
                  </li>
                ))}
              </ul>
            </details>
          </>
        )}
      </div>
    </div>
  );
}

function LockedLayer({ def, layer, lang }: { def: ModelDef; layer: number; lang: Lang }) {
  const T = (a: string, b: string) => (lang === "vi" ? a : b);
  const s = useSci((st) => st.s);
  const node = TECH_BY_ID.get(def.node);
  const quests = QUESTS.filter((q) => q.reward.nodes.includes(def.node));
  return (
    <div className="w-sci__locked">
      <Lock size={22} />
      <p>
        {layer === 2
          ? T("Cấu tạo còn khoá. Hai cách mở:", "The inside is still sealed. Two ways in:")
          : T("Mô hình (phương trình) còn khoá. Cần bằng chứng:", "The model (equations) is still sealed. Open it with evidence:")}
      </p>
      <ul>
        {quests.map((q) => (
          <li key={q.id}>
            <button type="button" className="w-sci__link" onClick={() => useSci.setState({ hub: "quests", quest: q.id, glass: null })}>
              {T("Nhiệm vụ", "Investigation")} #{q.n} · {q.title[lang]}
            </button>
          </li>
        ))}
        {node && (
          <li>
            <button type="button" className="w-sci__link" onClick={() => useSci.setState({ hub: "tree", glass: null })}>
              {T("Nghiên cứu nút", "Research node")} {node.id} · {node.name[lang]} ({node.cost.rp} {T("điểm", "pts")} · {node.cost.secs} s · {node.cost.items} {T("kiện", "crates")})
            </button>
          </li>
        )}
      </ul>
      {layer === 2 && (
        <button
          type="button"
          className="w-fc__btn"
          disabled={(s.dossiers.A ?? 0) < 1}
          onClick={() => {
            const r = buyCutaway(s, def.id);
            if (r.ok) sciSet(r.s);
          }}
        >
          {T(`Khảo sát bản mẫu: 1 Hồ sơ A (có ${s.dossiers.A ?? 0})`, `Survey a prototype: 1 Dossier A (have ${s.dossiers.A ?? 0})`)}
        </button>
      )}
    </div>
  );
}
