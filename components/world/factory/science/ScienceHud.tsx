"use client";
/**
 * Móc giao diện A3 · Hộp kính vào HUD nhà máy (FactoryUi chỉ thêm ba dòng: nút, bảng, nút "Mở hộp kính" trên thẻ công trình).
 *  • ScienceButton — nút bình thí nghiệm (hàng trên trái), vòng tiến độ nghiên cứu.
 *  • SciencePanels — bảng Khoa học / hộp kính, dải đồ thị ghim, bộ đếm nhịp: nghiên cứu chỉ tiến khi XƯỞNG CHẠY (tick lõi) và GIAO
 *    HÀNG (kiện tới bến); thu phí giữ nhắc nhở; báo nhắc nhở khi kênh sống vượt ngưỡng.
 *  • GlassOpenButton — trên thẻ công trình: công cụ đo áp được cho băng / máy / kho / bộ chia (+ máy bàn thử tương ứng).
 */
import { useEffect, useRef, type CSSProperties } from "react";
import { FlaskConical, Microscope, X } from "lucide-react";
import { MODEL_BY_ID, labTwinOf } from "@/lib/world/factory/science/catalog";
import { instrumentsFor } from "@/lib/world/factory/science/models/instruments";
import { advance, checkReminders, unpin, researchProgress } from "@/lib/world/factory/science/progress";
import { TECH_BY_ID } from "@/lib/world/factory/science/tree";
import { fmtNum } from "@/lib/world/factory/science/units";
import { isLevel2 } from "@/lib/world/factory/levels2";
import { qolToast } from "../../ui/notes";
import { live, specOf, useFactory, type MirrorEnt } from "../factoryState";
import { GlassBox } from "./GlassBox";
import { ScienceHub } from "./ScienceHub";
import { sciBoot, sciSet, useSci } from "./scienceStore";
import "./science.css";

type Lang = "vi" | "en";
type Tx = (vi: string, en: string) => string;

/** đọc kênh SỐNG của xưởng đang chơi (ghim / nhắc nhở): "chest:x,y" tồn kho · "busy:x,y" % bận · "belt:x,y" món/phút */
export function liveRead(watch: string): number | null {
  const m = /^(chest|busy|belt):(\d+),(\d+)$/.exec(watch);
  if (!m) return null;
  const e = live.grid.get(Number(m[3]) * live.W + Number(m[2]));
  if (!e) return null;
  if (m[1] === "chest") {
    const ix = live.entIx.get(e.id);
    return ix !== undefined && live.frame ? live.frame.ents[ix + 3] : null;
  }
  const st = live.stats;
  if (!st) return null;
  if (m[1] === "busy") {
    for (let i = 0; i < st.util.length; i += 2) if (st.util[i] === e.id) return Math.round(st.util[i + 1] * 100);
    return null;
  }
  return e.seg >= 0 && e.seg * 3 < st.segs.length ? Math.round(st.segs[e.seg * 3] * 10) / 10 : null;
}
const WATCH_NAME: Record<string, [string, string, string]> = {
  chest: ["Kho", "Bin", "món"],
  busy: ["Máy bận", "Machine busy", "%"],
  belt: ["Băng", "Belt", "/phút"],
};

export function ScienceButton({ T }: { T: Tx }) {
  const hub = useSci((s) => s.hub);
  const s = useSci((st) => st.s);
  const p = researchProgress(s);
  return (
    <button
      type="button"
      className={`w-fc__icon w-fc__glass w-sci__btn ${hub ? "is-coop" : ""}`}
      onClick={() => useSci.setState({ hub: hub ? null : "quests", glass: null })}
      aria-expanded={!!hub}
      aria-label={T("Khoa học: điều tra, bàn thử, cây công nghệ", "Science: investigations, bench, tech tree")}
      title={T("Hộp kính khoa học — điều tra, bàn thử, cây công nghệ, sổ ghi", "Glass-box science — investigations, bench, tech tree, notebook")}
    >
      <FlaskConical size={18} />
      {s.research && <i className="w-sci__ring" style={{ "--p": `${Math.round(p * 100)}%` } as CSSProperties} aria-hidden />}
    </button>
  );
}

export function SciencePanels({ lang }: { lang: Lang }) {
  const hub = useSci((s) => s.hub);
  const glass = useSci((s) => s.glass);
  useEffect(() => sciBoot(), []);
  useTicker(lang);
  return (
    <>
      <PinStrip lang={lang} />
      {glass ? <GlassBox key={glass.kind === "ent" ? `${glass.model}@${glass.x},${glass.y}` : glass.model} target={glass} lang={lang} onClose={() => useSci.setState({ glass: null })} /> : hub ? <ScienceHub lang={lang} onClose={() => useSci.setState({ hub: null, quest: null })} /> : null}
    </>
  );
}

/** nhịp 2 Hz: tiến nghiên cứu theo tick lõi + kiện giao; phí nhắc nhở; nhắc nhở vượt ngưỡng */
function useTicker(lang: Lang) {
  const prev = useRef<{ tick: number; items: number } | null>(null);
  useEffect(() => {
    const T = (a: string, b: string) => (lang === "vi" ? a : b);
    const id = window.setInterval(() => {
      const f = live.frame;
      const st = live.stats;
      if (!f) return;
      let items = 0;
      if (st) for (let i = 0; i < st.sinks.length; i += 5) items += st.sinks[i + 2];
      const p = prev.current;
      prev.current = { tick: f.tick, items };
      if (!p) return;
      const dT = f.tick - p.tick;
      const dI = items - p.items;
      // nạp màn / chạy lại → tick lùi: bỏ qua bước này
      if (dT < 0 || dT > 4000) return;
      let s = useSci.getState().s;
      const a = advance(s, f.tick, dT, Math.max(0, dI));
      s = a.s;
      if (a.finished) qolToast(T(`Nghiên cứu xong: ${a.finished} ${TECH_BY_ID.get(a.finished)?.name.vi ?? ""}`, `Research done: ${a.finished} ${TECH_BY_ID.get(a.finished)?.name.en ?? ""}`), { ms: 3000 });
      if (a.dropped.length) qolToast(T("Hết điểm nghiên cứu — nhắc nhở đã tự gỡ", "Out of research points — reminders removed"), { kind: "warn", ms: 2600 });
      const c = checkReminders(s, liveRead);
      s = c.s;
      for (const r of c.fired) qolToast(`🔔 ${r.label}`, { ms: 3200 });
      if (s !== useSci.getState().s) sciSet(s);
    }, 500);
    return () => window.clearInterval(id);
  }, [lang]);
}

const hist = new Map<string, number[]>();
function PinStrip({ lang }: { lang: Lang }) {
  const s = useSci((st) => st.s);
  useFactory((st) => st.statsAt);
  if (!s.pins.length) return null;
  return (
    <div className="w-sci__pins" aria-label={lang === "vi" ? "Đồ thị ghim" : "Pinned graphs"}>
      {s.pins.map((k) => {
        const v = liveRead(k);
        const h = hist.get(k) ?? [];
        if (v !== null && (h.length === 0 || h[h.length - 1] !== v || h.length < 2)) {
          h.push(v);
          if (h.length > 40) h.shift();
          hist.set(k, h);
        }
        const [kind, xy] = k.split(":");
        const nm = WATCH_NAME[kind] ?? [kind, kind, ""];
        const lo = Math.min(...h, 0);
        const hi = Math.max(...h, 1);
        const d = h.map((y, i) => `${i ? "L" : "M"}${(i / 39) * 80},${22 - ((y - lo) / (hi - lo || 1)) * 20}`).join("");
        return (
          <div key={k} className="w-sci__pin w-fc__glass">
            <span>
              {lang === "vi" ? nm[0] : nm[1]} ({xy}): <b>{v === null ? "—" : fmtNum(v, lang)}</b> {nm[2]}
            </span>
            <svg viewBox="0 0 80 24" aria-hidden>
              <path d={d} />
            </svg>
            <button type="button" onClick={() => sciSet(unpin(useSci.getState().s, k))} aria-label={lang === "vi" ? "Bỏ ghim" : "Unpin"}>
              <X size={12} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

/** nút "Mở hộp kính" trên thẻ công trình */
export function GlassOpenButton({ e, T, lang }: { e: MirrorEnt; T: Tx; lang: Lang }) {
  const level = useFactory((s) => s.level);
  const spec = specOf(level);
  const grid = isLevel2(spec) && !!spec.gridPower;
  const list = [...instrumentsFor(null, e.kind, e.p0, grid), ...(labTwinOf(e.kind, e.p0) ? [labTwinOf(e.kind, e.p0)!] : [])];
  if (!list.length) return null;
  return (
    <div className="w-sci__open" role="group" aria-label={T("Mở hộp kính", "Open the glass box")}>
      {list.map((m) => (
        <button
          key={m.id}
          type="button"
          className="w-fc__btn w-fc__btn--soft"
          onClick={() => {
            useSci.setState({ glass: m.attach === "lab" ? { kind: "lab", model: m.id } : { kind: "ent", model: m.id, x: e.x, y: e.y, id: e.id }, layer: 0, hub: null });
            useFactory.setState({ selected: null });
          }}
          title={MODEL_BY_ID.get(m.id)?.blurb[lang]}
        >
          <Microscope size={15} /> {m.name[lang]}
        </button>
      ))}
    </div>
  );
}
