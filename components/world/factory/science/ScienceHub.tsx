"use client";
/**
 * Bảng KHOA HỌC của nhà máy: Điều tra (nhiệm vụ "mở hộp" §6) · Bàn thử (máy vật lý) · Cây công nghệ (144 nút, 8 nhánh) · Sổ & nhắc nhở.
 * Nhiệm vụ: DỰ ĐOÁN (khoá) → ĐO (bàn thử lõi thật, đồ thị hiện dần) → so mô hình → CHUYỂN GIAO. Thưởng = bằng chứng (progress.ts).
 */
import { useMemo, useState } from "react";
import { BookOpen, Check, FlaskConical, Lock, Microscope, Network, Play, Trash2, X } from "lucide-react";
import { MODEL_BY_ID, PHYSICS_DEVICES } from "@/lib/world/factory/science/catalog";
import { PHYSICS_LAB } from "@/lib/world/factory/science/models/physics";
import { QUESTS, QUEST_BY_ID, gradeQuest, type Pass, type QuestDef } from "@/lib/world/factory/science/quests";
import { BRANCHES, ERAS, TECH, TECH_BY_ID, available, eraOpen, missing } from "@/lib/world/factory/science/tree";
import {
  addNote,
  cancelResearch,
  dossiersWithProgress,
  dropNote,
  dropReminder,
  pageCap,
  peekModel,
  probeCap,
  recordQuest,
  reminderCap,
  researchProgress,
  startResearch,
  unpin,
  type SciState,
} from "@/lib/world/factory/science/progress";
import { fmtNum } from "@/lib/world/factory/science/units";
import { useEscLayer } from "../../ui/escStack";
import { qolToast } from "../../ui/notes";
import { live, useFactory } from "../factoryState";
import { Chart } from "./Chart";
import { useBenchRun, type Rig } from "./benchRun";
import { sciSet, useSci, type HubTab } from "./scienceStore";

type Lang = "vi" | "en";
const TABS: { id: HubTab; vi: string; en: string; Icon: typeof BookOpen }[] = [
  { id: "quests", vi: "Điều tra", en: "Investigate", Icon: Microscope },
  { id: "lab", vi: "Bàn thử", en: "Bench", Icon: FlaskConical },
  { id: "tree", vi: "Cây công nghệ", en: "Tech tree", Icon: Network },
  { id: "notes", vi: "Sổ & nhắc", en: "Notes", Icon: BookOpen },
];

/** Hồ sơ tính cả tiến trình xưởng (sao màn 4–12, biến thể sâu) */
export function useDossiers(s: SciState) {
  const stars = useFactory((st) => st.stars);
  const progress = useFactory((st) => st.progress);
  return useMemo(() => {
    const n = Object.values(stars).reduce((a, b) => a + (b || 0), 0);
    const deeps = Object.values(progress).filter((p) => p?.deep).length;
    return dossiersWithProgress(s, n, deeps);
  }, [s, stars, progress]);
}

export function ScienceHub({ lang, onClose }: { lang: Lang; onClose: () => void }) {
  const T = (a: string, b: string) => (lang === "vi" ? a : b);
  const tab = useSci((st) => st.hub) ?? "quests";
  const s = useSci((st) => st.s);
  const quest = useSci((st) => st.quest);
  useEscLayer(true, () => (quest ? useSci.setState({ quest: null }) : onClose()));
  const doss = useDossiers(s);
  return (
    <div className="w-sci__panel w-sci__hub w-fc__glass" role="dialog" aria-label={T("Khoa học", "Science")} data-nonmodal>
      <header className="w-sci__head">
        <FlaskConical size={18} />
        <div className="w-sci__ttl">
          <b>{T("Hộp kính khoa học", "Glass-box science")}</b>
          <small>
            {T("Điểm nghiên cứu", "Research pts")}: <b>{s.rp}</b> · {T("Hồ sơ", "Dossiers")} A {doss.A ?? 0} · B {doss.B ?? 0}
            {s.teacher ? T(" · chế độ giáo viên", " · teacher mode") : ""}
          </small>
        </div>
        <button type="button" className="w-sci__x" onClick={onClose} aria-label={T("Đóng", "Close")}>
          <X size={16} />
        </button>
      </header>
      <nav className="w-sci__tabs" role="tablist">
        {TABS.map(({ id, vi, en, Icon }) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={`w-sci__tab ${tab === id ? "is-on" : ""}`} onClick={() => useSci.setState({ hub: id, quest: null })}>
            <Icon size={15} /> {T(vi, en)}
          </button>
        ))}
      </nav>
      <div className="w-sci__body">
        {tab === "quests" ? quest && QUEST_BY_ID.get(quest) ? <QuestView q={QUEST_BY_ID.get(quest)!} lang={lang} /> : <QuestList lang={lang} /> : tab === "lab" ? <LabList lang={lang} /> : tab === "tree" ? <TreeView lang={lang} /> : <NotesView lang={lang} />}
      </div>
    </div>
  );
}

// ───────────── Điều tra ─────────────

const questOpen = (s: SciState, q: QuestDef) => !!s.teacher || q.needs.every((n) => s.done.includes(n));

function QuestList({ lang }: { lang: Lang }) {
  const T = (a: string, b: string) => (lang === "vi" ? a : b);
  const s = useSci((st) => st.s);
  return (
    <ul className="w-sci__list">
      {QUESTS.map((q) => {
        const st = s.quests[q.id] ?? {};
        const open = questOpen(s, q);
        const m = MODEL_BY_ID.get(q.model)!;
        const br = BRANCHES.find((b) => b.id === m.branch)!;
        return (
          <li key={q.id}>
            <button type="button" className="w-sci__item" onClick={() => useSci.setState({ quest: q.id })}>
              <span className="w-sci__node" style={{ background: br.color }}>
                #{q.n}
              </span>
              <span className="w-sci__itxt">
                <b>{q.title[lang]}</b>
                <small>
                  {m.name[lang]} · {q.level[lang]}
                </small>
                {!open && (
                  <small className="w-sci__need">
                    <Lock size={11} /> {T("Cần", "Needs")}: {q.needs.map((n) => `${n} ${TECH_BY_ID.get(n)?.name[lang] ?? ""}`).join(", ")}
                  </small>
                )}
              </span>
              <span className="w-sci__marks" aria-label={T("tiến độ", "progress")}>
                {st.main ? <Check size={14} /> : "○"}
                {st.transfer ? <Check size={14} /> : "○"}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function QuestView({ q, lang }: { q: QuestDef; lang: Lang }) {
  const T = (a: string, b: string) => (lang === "vi" ? a : b);
  const s = useSci((st) => st.s);
  const st = s.quests[q.id] ?? {};
  const [pass, setPass] = useState<Pass>(st.main ? "transfer" : "main");
  const [pick, setPick] = useState<string | null>(null);
  const [rig, setRig] = useState<Rig | null>(null);
  const [res, setRes] = useState<null | { v: number; right: boolean; ok: boolean; answer: string; gained: string }>(null);
  const open = questOpen(s, q);
  const P = q.passes[pass];
  const def = MODEL_BY_ID.get(q.model)!;
  const per = rig ? Math.max(1, Math.ceil(rig.ticks / 60)) : 40;
  const run = useBenchRun(rig, per, (v) => {
    if (v === null) return;
    const g = gradeQuest(q, pass, v, pick);
    const cur = useSci.getState().s;
    const r = recordQuest(cur, q.id, pass, g.right && g.modelOk, q.reward, pick ?? undefined);
    sciSet(r.s);
    const parts: string[] = [];
    if (r.gained.rp) parts.push(`+${r.gained.rp} ${T("điểm nghiên cứu", "research pts")}`);
    for (const [k, n] of Object.entries(r.gained.dossiers)) parts.push(`+${n} ${T("Hồ sơ", "Dossier")} ${k}`);
    for (const n of r.gained.nodes) parts.push(`${T("mở nút", "unlocked")} ${n} ${TECH_BY_ID.get(n)?.name[lang] ?? ""}`);
    setRes({ v, right: g.right, ok: g.modelOk, answer: g.answer.label, gained: parts.join(" · ") || T("(đã ghi bằng chứng lượt này trước đó)", "(evidence for this pass was already recorded)") });
  });
  const start = () => {
    if (!pick) return;
    setRes(null);
    setRig(q.rig(pass));
  };
  const switchPass = (p: Pass) => {
    setPass(p);
    setPick(null);
    setRig(null);
    setRes(null);
  };
  const fmtV = (v: number) => `${fmtNum(v, lang, 4)} ${P.unit}`;
  return (
    <div className="w-sci__quest">
      <button type="button" className="w-sci__link" onClick={() => useSci.setState({ quest: null })}>
        ← {T("Danh sách điều tra", "All investigations")}
      </button>
      <h4>
        #{q.n} · {q.title[lang]} <small>({def.name[lang]})</small>
      </h4>
      <div className="w-sci__seg">
        <button type="button" className={`w-sci__chip ${pass === "main" ? "is-on" : ""}`} onClick={() => switchPass("main")}>
          {T("Lượt 1", "Pass 1")} {st.main ? "✓" : ""}
        </button>
        <button type="button" className={`w-sci__chip ${pass === "transfer" ? "is-on" : ""}`} onClick={() => switchPass("transfer")} disabled={!st.main && !s.teacher}>
          {T("Chuyển giao", "Transfer")} {st.transfer ? "✓" : ""}
        </button>
      </div>
      {!open ? (
        <p className="w-sci__need">
          <Lock size={13} /> {T("Cần nghiên cứu trước", "Research first")}: {q.needs.map((n) => `${n} · ${TECH_BY_ID.get(n)?.name[lang] ?? ""}`).join(", ")} —{" "}
          <button type="button" className="w-sci__link" onClick={() => useSci.setState({ hub: "tree", quest: null })}>
            {T("mở Cây công nghệ", "open the Tech tree")}
          </button>
        </p>
      ) : (
        <>
          <p className="w-sci__lead">{P.q[lang]}</p>
          <p className="w-sci__muted">{P.setup[lang]}</p>
          <div className="w-sci__opts" role="radiogroup" aria-label={T("Dự đoán", "Prediction")}>
            {P.options.map((o) => (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={pick === o.id}
                disabled={!!rig}
                className={`w-fc__opt ${pick === o.id ? "is-pick" : ""} ${res && o.label === res.answer ? "is-ok" : ""} ${res && pick === o.id && !res.right ? "is-no" : ""}`}
                onClick={() => setPick(o.id)}
              >
                {o.label}
              </button>
            ))}
          </div>
          <div className="w-sci__acts">
            <button type="button" className="w-fc__btn w-fc__btn--go" onClick={start} disabled={!pick || (!!rig && !run.done)}>
              <Play size={16} />
              {!pick ? T("Chọn dự đoán trước", "Pick a prediction first") : rig && !run.done ? `${T("Đang đo", "Measuring")} ${Math.round(run.p * 100)} %` : rig ? T("Đo lại", "Measure again") : T("Khoá dự đoán & đo", "Lock prediction & measure")}
            </button>
            {!st.peek && !res && (
              <button
                type="button"
                className="w-fc__btn"
                title={T("Mở mô hình (L3) ngay — nhiệm vụ chỉ còn nửa điểm, không Hồ sơ", "Open the model (L3) now — the task then gives half points and no dossier")}
                onClick={() => {
                  sciSet(peekModel(s, q.model, q.id));
                  useSci.setState({ glass: { kind: "lab", model: q.model }, layer: 3 });
                }}
              >
                {T("Xem trước mô hình", "Peek at the model")}
              </button>
            )}
          </div>
          {rig && <Chart def={def} rec={rig.lab.rec.get(rig.dev.id) ?? null} lang={lang} frame={run.frame} />}
          {res && (
            <div className={`w-sci__res ${res.right ? "is-ok" : "is-bad"}`} role="status">
              <p>
                <b>{T("Đo được", "Measured")}:</b> {fmtV(res.v)} · <b>{T("Bạn đoán", "You guessed")}:</b> {P.options.find((o) => o.id === pick)?.label} ·{" "}
                {res.right ? T("khớp ✓", "match ✓") : T(`gần nhất: ${res.answer}`, `closest: ${res.answer}`)}
              </p>
              <p className="w-sci__muted">
                {res.ok ? T("Máy chạy đúng mô hình (số đo trong dung sai đáp số thiết kế).", "The machine follows its model (measurement within the design tolerance).") : T("Số đo lệch đáp số thiết kế — báo lỗi mô hình!", "Measurement off the design answer — model fault!")}
              </p>
              <p>{q.explain(pass, res.v)[lang]}</p>
              <p className="w-sci__gain">{res.gained}</p>
              <div className="w-sci__acts">
                <button type="button" className="w-fc__btn" onClick={() => useSci.setState({ glass: { kind: "lab", model: q.model, v: rig ? [...rig.dev.v] : undefined }, layer: 3 })}>
                  {T("Mở hộp kính (mô hình)", "Open the glass box (model)")}
                </button>
                <button
                  type="button"
                  className="w-fc__btn"
                  onClick={() => {
                    const r = addNote(useSci.getState().s, {
                      at: live.frame?.tick ?? 0,
                      quest: q.id,
                      title: `#${q.n} ${q.title[lang]} · ${pass === "main" ? T("lượt 1", "pass 1") : T("chuyển giao", "transfer")}`,
                      lines: [`${T("đoán", "guess")} ${P.options.find((o) => o.id === pick)?.label} · ${T("đo", "measured")} ${fmtV(res.v)}`, q.explain(pass, res.v)[lang]],
                    });
                    if (!r.ok) qolToast(T("Sổ đầy — trang mới tốn 1 điểm", "Notebook full — a new page costs 1 point"), { kind: "warn" });
                    else {
                      sciSet(r.s);
                      qolToast(T("Đã chép vào Sổ ghi", "Copied to the notebook"), { ms: 1500 });
                    }
                  }}
                >
                  {T("Chép vào sổ", "Copy to notebook")}
                </button>
                {pass === "main" && (
                  <button type="button" className="w-fc__btn w-fc__btn--soft" onClick={() => switchPass("transfer")}>
                    {T("Sang chuyển giao →", "On to the transfer →")}
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ───────────── Bàn thử ─────────────

function LabList({ lang }: { lang: Lang }) {
  const T = (a: string, b: string) => (lang === "vi" ? a : b);
  const s = useSci((st) => st.s);
  return (
    <>
      <p className="w-sci__muted">
        {T(
          `Máy vật lý chạy trên bàn thử (${PHYSICS_DEVICES.length} máy: ${PHYSICS_LAB.length} bàn thử + Tủ chia watt gắn lưới thật). Công cụ Toán gắn lên công trình: chọn băng / máy / kho / bộ chia trong xưởng → "Mở hộp kính".`,
          `Physics machines run on the bench (${PHYSICS_DEVICES.length}: ${PHYSICS_LAB.length} bench rigs + the Watt-share cabinet on the real grid). Maths instruments fit onto structures: pick a belt / machine / bin / splitter → "Open glass box".`,
        )}
      </p>
      <ul className="w-sci__list">
        {PHYSICS_LAB.map((m) => {
          const done = s.teacher || s.done.includes(m.node);
          return (
            <li key={m.id}>
              <button type="button" className="w-sci__item" onClick={() => useSci.setState({ glass: { kind: "lab", model: m.id }, layer: 0 })}>
                <span className="w-sci__node" style={{ background: BRANCHES[1].color }}>
                  {m.node}
                </span>
                <span className="w-sci__itxt">
                  <b>{m.name[lang]}</b>
                  <small>{m.blurb[lang]}</small>
                </span>
                <span className="w-sci__marks">{done ? "L3" : "L1"}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

// ───────────── Cây công nghệ ─────────────

function TreeView({ lang }: { lang: Lang }) {
  const T = (a: string, b: string) => (lang === "vi" ? a : b);
  const s = useSci((st) => st.s);
  const doss = useDossiers(s);
  const [era, setEra] = useState(1);
  const [sel, setSel] = useState<string | null>(null);
  const done = new Set(s.done);
  const E = ERAS[era - 1];
  const open = s.teacher || eraOpen(era, doss);
  const node = sel ? TECH_BY_ID.get(sel) : null;
  const act = s.research ? TECH_BY_ID.get(s.research.id) : null;
  return (
    <div className="w-sci__tree">
      {act && (
        <div className="w-sci__research">
          <span>
            {T("Đang nghiên cứu", "Researching")} <b>{act.id}</b> {act.name[lang]}
          </span>
          <span className="w-sci__bar">
            <i style={{ width: `${Math.round(researchProgress(s) * 100)}%` }} />
          </span>
          <small>
            {fmtNum(s.research!.ticks / 20, lang)}/{act.cost.secs} s · {s.research!.items}/{act.cost.items} {T("kiện", "crates")} — {T("chỉ tiến khi xưởng chạy và giao hàng", "only advances while the factory runs and delivers")}
          </small>
          <button type="button" className="w-sci__link" onClick={() => sciSet(cancelResearch(s))}>
            {T("Huỷ (hoàn nửa điểm)", "Cancel (half refund)")}
          </button>
        </div>
      )}
      <div className="w-sci__seg" role="tablist">
        {ERAS.map((e) => (
          <button key={e.n} type="button" role="tab" aria-selected={era === e.n} className={`w-sci__chip ${era === e.n ? "is-on" : ""}`} onClick={() => setEra(e.n)}>
            {e.name[lang].split(" · ")[0]}
            {!(s.teacher || eraOpen(e.n, doss)) && <Lock size={11} />}
          </button>
        ))}
      </div>
      <p className="w-sci__muted">
        <b>{E.name[lang]}</b>
        {Object.keys(E.gate).length
          ? ` · ${T("cửa vào", "gate")}: ${Object.entries(E.gate)
              .map(([k, n]) => `${doss[k as "A"] ?? 0}/${n} ${T("Hồ sơ", "Dossier")} ${k}`)
              .join(" + ")}`
          : ` · ${T("mở sẵn", "open")}`}
        {!open && T(" — kiếm Hồ sơ bằng sao hợp đồng các màn và nhiệm vụ điều tra.", " — earn dossiers from level stars and investigations.")}
      </p>
      <div className="w-sci__grid" role="grid">
        {BRANCHES.map((b) => (
          <div key={b.id} className="w-sci__brow" role="row">
            <span className="w-sci__bname" style={{ color: b.color }}>
              {b.name[lang]}
            </span>
            {(["a", "b", "c"] as const).map((sl) => {
              const id = `${b.id}${era}${sl}`;
              const n = TECH_BY_ID.get(id)!;
              const isDone = s.teacher || done.has(id);
              const can = !isDone && (s.teacher || available(id, done, doss));
              return (
                <button
                  key={id}
                  type="button"
                  role="gridcell"
                  className={`w-sci__tnode ${isDone ? "is-done" : can ? "is-can" : ""} ${sel === id ? "is-sel" : ""} ${s.research?.id === id ? "is-run" : ""}`}
                  style={{ borderColor: b.color }}
                  onClick={() => setSel(id)}
                  aria-label={`${id} ${n.name[lang]}`}
                >
                  <small>{id}</small>
                  {n.name[lang]}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      {node && (
        <div className="w-sci__ndet">
          <p>
            <b>
              {node.id} · {node.name[lang]}
            </b>{" "}
            — {T("giá", "cost")}: {node.cost.rp} {T("điểm", "pts")} + {node.cost.secs} s {T("xưởng chạy", "of factory time")} + {node.cost.items} {T("kiện giao tới bến", "crates delivered")}
          </p>
          {node.req.length > 0 && (
            <p className="w-sci__muted">
              {T("Cần", "Needs")}: {node.req.map((r) => `${r}${done.has(r) || s.teacher ? " ✓" : ""}`).join(" · ")}
            </p>
          )}
          {[...MODEL_BY_ID.values()]
            .filter((m) => m.node === node.id)
            .map((m) => (
              <p key={m.id}>
                {T("Mở hộp kính L3", "Unlocks glass box L3")}: <b>{m.name[lang]}</b>
              </p>
            ))}
          {QUESTS.filter((q) => q.needs.includes(node.id) || q.reward.nodes.includes(node.id)).map((q) => (
            <p key={q.id} className="w-sci__muted">
              {q.reward.nodes.includes(node.id) ? T("Mở được bằng nhiệm vụ", "Also opened by investigation") : T("Mở nhiệm vụ", "Opens investigation")} #{q.n} {q.title[lang]}
            </p>
          ))}
          {!(s.teacher || done.has(node.id)) && (
            <button
              type="button"
              className="w-fc__btn w-fc__btn--go"
              disabled={!!s.research}
              onClick={() => {
                const r = startResearch(s, node.id, doss);
                if (!r.ok)
                  qolToast(
                    r.why === "rp"
                      ? T(`Thiếu điểm nghiên cứu (cần ${node.cost.rp}, có ${s.rp}) — làm nhiệm vụ điều tra để kiếm`, `Not enough research points (need ${node.cost.rp}, have ${s.rp}) — run investigations`)
                      : r.why === "locked"
                        ? T(`Chưa mở: thiếu ${missing(node.id, done).join(", ") || T("Hồ sơ của kỷ", "era dossiers")}`, `Locked: missing ${missing(node.id, done).join(", ") || "era dossiers"}`)
                        : T("Đang nghiên cứu một nút khác", "Already researching another node"),
                    { kind: "warn", ms: 2600 },
                  );
                else sciSet(r.s);
              }}
            >
              {T("Nghiên cứu", "Research")}
            </button>
          )}
        </div>
      )}
      <p className="w-sci__muted">
        {TECH.length} {T("nút · 8 nhánh · 6 kỷ. Nút đã có viền đặc; nút mở được viền sáng.", "nodes · 8 branches · 6 eras. Owned = filled; available = bright outline.")}
      </p>
    </div>
  );
}

// ───────────── Sổ & nhắc nhở ─────────────

function NotesView({ lang }: { lang: Lang }) {
  const T = (a: string, b: string) => (lang === "vi" ? a : b);
  const s = useSci((st) => st.s);
  return (
    <div className="w-sci__notes">
      <h4>
        {T("Sổ ghi", "Notebook")} · {s.notes.length}/{pageCap(s)} {T("trang", "pages")}
      </h4>
      <p className="w-sci__muted">{T("Tự chép số đo + dự đoán + điều kiện để khỏi phải nhớ. 3 trang miễn phí, thêm trang 1 điểm (nút I1c Vết sự kiện: 12 trang).", "Copies measurements + guesses + conditions so you needn't remember them. 3 free pages, then 1 point per page (node I1c Event trace: 12 pages).")}</p>
      {s.notes.length === 0 && <p className="w-sci__muted">{T("Chưa có trang nào.", "No pages yet.")}</p>}
      <ul className="w-sci__list">
        {s.notes.map((n) => (
          <li key={n.id} className="w-sci__note">
            <b>{n.title}</b>
            {n.lines.map((l, i) => (
              <small key={i}>{l}</small>
            ))}
            <button type="button" className="w-sci__x" onClick={() => sciSet(dropNote(s, n.id))} aria-label={T("Xoá trang", "Delete page")}>
              <Trash2 size={14} />
            </button>
          </li>
        ))}
      </ul>
      <h4>
        {T("Nhắc nhở", "Reminders")} · {s.reminders.length}/{reminderCap(s)}
      </h4>
      <p className="w-sci__muted">{T("Canh kênh thay bạn (vd. kho sắp đầy). Đặt 1 điểm + giữ 1 điểm mỗi 10 phút xưởng chạy; hết điểm thì tự gỡ.", "Watches a channel for you (e.g. a bin filling). 1 point to set + 1 point per 10 factory minutes; removed when points run out.")}</p>
      <ul className="w-sci__list">
        {s.reminders.map((r) => (
          <li key={r.id} className="w-sci__note">
            <b>{r.label}</b>
            <small>{r.fired ? T("đang báo", "firing") : T("đang canh", "watching")}</small>
            <button type="button" className="w-sci__x" onClick={() => sciSet(dropReminder(s, r.id))} aria-label={T("Gỡ nhắc nhở", "Remove reminder")}>
              <Trash2 size={14} />
            </button>
          </li>
        ))}
      </ul>
      <h4>
        {T("Đồ thị ghim", "Pinned graphs")} · {s.pins.length}/{probeCap(s)} {T("đầu đo", "probes")}
      </h4>
      <ul className="w-sci__list">
        {s.pins.map((p) => (
          <li key={p} className="w-sci__note">
            <b>{p}</b>
            <button type="button" className="w-sci__x" onClick={() => sciSet(unpin(s, p))} aria-label={T("Bỏ ghim", "Unpin")}>
              <Trash2 size={14} />
            </button>
          </li>
        ))}
      </ul>
      <label className="w-sci__teacher">
        <input type="checkbox" checked={!!s.teacher} onChange={(e) => sciSet({ ...s, teacher: e.target.checked })} />
        {T("Chế độ giáo viên (mở mọi nút, mọi giá = 0 — để dạy / thử)", "Teacher mode (all nodes open, every cost 0 — for teaching / testing)")}
      </label>
    </div>
  );
}
