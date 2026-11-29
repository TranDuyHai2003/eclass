"use client";
/**
 * HUD Bến Bình Lưu (docs/ai-reviews/factory-map/PLAN.md §3.4) — gọn kiểu Thung lũng (ui/valley.css):
 *  trên trái: ← · chip màn (n/3 · tên · sao) · một dòng mục tiêu; thẻ DỰ ĐOÁN trước lần đo đầu;
 *  dưới: thanh công cụ (Xem · Băng · Bộ chia · Máy · Kho · Gỡ) + thao tác (hoàn tác, xoay, Quan sát, dừng, ĐO);
 *  thẻ KẾT QUẢ sau khi đo (số đo, sao, giải thích một dòng + công thức, câu chuyển giao / biến thể); thẻ công trình khi chạm.
 * Không bảng nào phải cuộn trên điện thoại; mọi nút ≥ 44 px.
 */
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { ArrowRight, ChevronLeft, Cog, Eraser, Eye, Gauge, Hammer, Hand, Lightbulb, Package, Pause, Play, Redo2, RotateCw, Split, Star, Undo2, Waypoints, X } from "lucide-react";
import { ITEM, ITEMS, KIND, RECIPES, recipePerMin } from "@/lib/world/factory/defs";
import { CHALLENGES, LEVEL_BY_ID, type Question, type ToolId } from "@/lib/world/factory/levels";
import { sfx } from "@/lib/world/sfx";
import { lastDevice } from "@/lib/world/prefs";
import { useLang } from "../store";
import { useCompact } from "../ui/Paged";
import { useEscLayer } from "../ui/escStack";
import { addModKeyLayer } from "../input/keyRemap";
import { transitBusy } from "../ui/transit";
import { actAtCursor, rotateKey } from "./FactoryScene";
import { cancelMeasure, choosePredict, issue, live, loadLevel, redo, removeAt, requestCheck, rotateAt, runVariant, setSpeed, startMeasure, undo, useFactory, type Tool } from "./factoryState";
import "./factory.css";

type Tx = (vi: string, en: string) => string;

const TOOL_META: Record<Tool, { icon: typeof Hand; vi: string; en: string; key: string }> = {
  view: { icon: Hand, vi: "Xem", en: "View", key: "1" },
  belt: { icon: Waypoints, vi: "Băng", en: "Belt", key: "2" },
  split: { icon: Split, vi: "Chia", en: "Split", key: "3" },
  press: { icon: Hammer, vi: "Lò ép", en: "Press", key: "4" },
  assemble: { icon: Cog, vi: "Máy lắp", en: "Assembler", key: "5" },
  chest: { icon: Package, vi: "Kho", en: "Buffer", key: "6" },
  remove: { icon: Eraser, vi: "Gỡ", en: "Remove", key: "X" },
};

function Stars({ n, size = 13 }: { n: number; size?: number }) {
  return (
    <span className="w-fc__stars" aria-label={`${n}/3`}>
      {[1, 2, 3].map((i) => (
        <Star key={i} size={size} strokeWidth={2.4} fill={i <= n ? "#ffd27a" : "none"} color={i <= n ? "#ffd27a" : "rgba(255,255,255,.45)"} />
      ))}
    </span>
  );
}

export function FactoryUi({ onExit }: { onExit: () => void }) {
  const lang = useLang();
  const vi = lang === "vi";
  const T: Tx = (a, b) => (vi ? a : b);
  const compact = useCompact();
  const level = useFactory((s) => s.level);
  const tool = useFactory((s) => s.tool);
  const phase = useFactory((s) => s.phase);
  const stars = useFactory((s) => s.stars);
  const predict = useFactory((s) => s.predict);
  const predictOpen = useFactory((s) => s.predictOpen);
  const overlay = useFactory((s) => s.overlay);
  const paused = useFactory((s) => s.paused);
  const measureP = useFactory((s) => s.measureP);
  const selected = useFactory((s) => s.selected);
  const hint = useFactory((s) => s.hint);
  const tapStart = useFactory((s) => s.tapStart);
  const canUndo = useFactory((s) => s.undo.length > 0);
  const canRedo = useFactory((s) => s.redo.length > 0);
  const [picker, setPicker] = useState(false);
  const spec = LEVEL_BY_ID[level];
  const tools: Tool[] = useMemo(() => ["view", ...((spec?.tools ?? ["belt", "split", "press", "assemble", "chest"]) as ToolId[]), "remove"], [spec]);

  useEscLayer(picker || selected !== null || (predictOpen && !!spec?.predict && phase === "build"), () => {
    setPicker(false);
    useFactory.setState({ selected: null, predictOpen: false });
  });

  // DEV: móc cho script kiểm thử trình duyệt
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    (window as unknown as Record<string, unknown>).__factory = { useFactory, live, loadLevel, startMeasure, choosePredict, runVariant, issue, requestCheck };
  }, []);

  // phím: 1–6 / X công cụ · R xoay · Space dừng (tay cầm Ⓐ: đặt) · Enter đo · V quan sát · Esc thôi xây · Ctrl+Z / Ctrl+Y
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey || transitBusy()) return;
      const s = useFactory.getState();
      const k = e.key.toLowerCase();
      let used = true;
      const spc = LEVEL_BY_ID[s.level];
      const list: Tool[] = ["view", ...((spc?.tools ?? []) as ToolId[]), "remove"];
      if (k === "r" || k === "f") {
        if (!e.repeat) rotateKey();
      } else if (e.code === "Space") {
        if (!e.repeat) {
          if (lastDevice() === "pad") actAtCursor();
          else setSpeed(!s.paused);
        }
      } else if (e.key === "Enter") {
        if (!e.repeat && spc?.n) (s.phase === "measure" ? cancelMeasure : startMeasure)();
      } else if (k === "v") useFactory.setState({ overlay: !s.overlay });
      else if (k === "x" || e.key === "Delete") useFactory.setState({ tool: s.tool === "remove" ? "view" : "remove", tapStart: null, selected: null });
      else if (/^[1-6]$/.test(e.key)) {
        const t = (["view", "belt", "split", "press", "assemble", "chest"] as Tool[])[Number(e.key) - 1];
        if (list.includes(t)) useFactory.setState({ tool: t, tapStart: null, selected: t === "view" ? s.selected : null });
      } else if (k === "e" || k === "q") {
        // tay cầm D↑ / D→ (phát E / Q): đổi công cụ
        const i = list.indexOf(s.tool);
        useFactory.setState({ tool: list[(i + (k === "e" ? 1 : list.length - 1)) % list.length], tapStart: null, selected: null });
      } else if (e.key === "Escape" && (s.tool !== "view" || s.tapStart)) useFactory.setState({ tool: "view", tapStart: null });
      else if (k === "g" || k === "z" || k === "b") {
        /* không mở động tác / ống nhòm / túi trong khu xây */
      } else used = false;
      if (used) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (k !== "e" && k !== "q" && e.key !== "Escape") sfx.click();
      }
    };
    window.addEventListener("keydown", h, true);
    const off = addModKeyLayer((e, code) => {
      if (code === "KeyZ" && !e.shiftKey) undo();
      else if (code === "KeyY" || (code === "KeyZ" && e.shiftKey)) redo();
      else return false;
      return true;
    });
    return () => {
      window.removeEventListener("keydown", h, true);
      off();
    };
  }, []);

  const myStars = spec ? (stars[spec.id] ?? 0) : 0;
  const answered = spec?.predict?.options.find((o) => o.id === predict);
  const sel = selected !== null ? live.byId.get(selected) : undefined;

  return (
    <div className="w-fc">
      <div className="w-fc__top">
        <div className="w-fc__row">
          <button type="button" className="w-fc__icon w-fc__glass" onClick={onExit} aria-label={T("Về Quảng trường", "Back to the plaza")} title={T("Về Quảng trường", "Back to the plaza")}>
            <ChevronLeft size={20} />
          </button>
          <button type="button" className="w-fc__lvl w-fc__glass" onClick={() => setPicker((p) => !p)} aria-expanded={picker}>
            {spec?.n ? (
              <b>
                {spec.n}/{CHALLENGES.length}
              </b>
            ) : (
              <b>∞</b>
            )}
            <span className="n">{spec ? spec.name[lang] : T("Thử tải", "Stress test")}</span>
            {!!spec?.n && <Stars n={myStars} />}
          </button>
        </div>
        {picker ? (
          <div className="w-fc__pick w-fc__glass" role="listbox" aria-label={T("Chọn thử thách", "Choose a challenge")}>
            {[...CHALLENGES, LEVEL_BY_ID.sandbox].map((l, i) => {
              const open = l.n === 0 || i === 0 || !!stars[CHALLENGES[i - 1]?.id] || !!stars[l.id];
              return (
                <button
                  key={l.id}
                  type="button"
                  className={l.id === level ? "is-on" : ""}
                  disabled={!open}
                  onClick={() => {
                    loadLevel(l.id);
                    setPicker(false);
                    sfx.click();
                  }}
                  title={l.name[lang]}
                >
                  <span>{l.n || "∞"}</span>
                  <small>{l.n ? "★".repeat(stars[l.id] ?? 0) || "·" : T("tự do", "free")}</small>
                </button>
              );
            })}
          </div>
        ) : (
          spec && (
            <div className="w-fc__goal w-fc__glass">
              {hint ? (
                <>
                  <i>💡 </i>
                  {spec.hint[lang]}
                </>
              ) : tapStart ? (
                T("Chạm ô cuối để nối băng (chạm lại ô đầu = 1 ô)", "Tap the end tile to lay the belt (tap the start again = 1 tile)")
              ) : (
                spec.goal[lang]
              )}
              {answered && !predictOpen && (
                <span className="w-fc__predchip">
                  {T("Bạn đoán", "You guessed")}: <b>{answered.label}</b>
                </span>
              )}
            </div>
          )
        )}
      </div>

      {spec?.predict && predictOpen && phase === "build" && !picker && (
        <QuestionCard
          title={T("Dự đoán trước khi đo", "Predict before you measure")}
          q={spec.predict}
          lang={lang}
          onPick={(id) => choosePredict(id)}
          onLater={() => useFactory.setState({ predictOpen: false })}
          T={T}
        />
      )}

      {phase === "result" && <ResultCard T={T} lang={lang} />}
      {sel && phase === "build" && <InfoCard id={sel.id} T={T} lang={lang} />}

      <div className="w-fc__dock">
        <div className="w-fc__acts w-fc__glass">
          <button type="button" className="w-fc__btn" onClick={undo} disabled={!canUndo} aria-label={T("Hoàn tác", "Undo")} title={`${T("Hoàn tác", "Undo")} (Ctrl+Z)`}>
            <Undo2 size={18} />
          </button>
          {!compact && (
            <button type="button" className="w-fc__btn" onClick={redo} disabled={!canRedo} aria-label={T("Làm lại", "Redo")} title={`${T("Làm lại", "Redo")} (Ctrl+Y)`}>
              <Redo2 size={18} />
            </button>
          )}
          <button type="button" className="w-fc__btn" onClick={rotateKey} aria-label={T("Xoay", "Rotate")} title={`${T("Xoay", "Rotate")} (R)`}>
            <RotateCw size={18} />
          </button>
          <button type="button" className={`w-fc__btn ${overlay ? "is-on" : ""}`} onClick={() => useFactory.setState({ overlay: !overlay })} aria-pressed={overlay} aria-label={T("Quan sát dòng hàng", "Flow view")} title={`${T("Quan sát dòng hàng", "Flow view")} (V)`}>
            <Eye size={18} />
          </button>
          <button type="button" className="w-fc__btn" onClick={() => setSpeed(!paused)} disabled={phase === "measure"} aria-label={paused ? T("Chạy", "Run") : T("Tạm dừng", "Pause")} title={`${paused ? T("Chạy", "Run") : T("Tạm dừng", "Pause")} (Space)`}>
            {paused ? <Play size={18} fill="currentColor" /> : <Pause size={18} />}
          </button>
          {!!spec?.n && (
            <button
              type="button"
              className={`w-fc__btn w-fc__btn--go ${phase === "measure" ? "is-run" : ""}`}
              style={phase === "measure" ? ({ "--p": `${Math.round(measureP * 100)}%` } as CSSProperties) : undefined}
              onClick={() => (phase === "measure" ? cancelMeasure() : startMeasure())}
            >
              {phase === "measure" ? <X size={16} /> : <Gauge size={18} />}
              {phase === "measure" ? `${T("Đang đo", "Measuring")} ${Math.round(measureP * 100)}%` : T("Đo", "Measure")}
              {phase !== "measure" && !compact && <kbd>Enter</kbd>}
            </button>
          )}
        </div>
        <div className="w-fc__tools w-fc__glass" role="toolbar" aria-label={T("Công cụ", "Tools")}>
          {tools.map((t) => {
            const m = TOOL_META[t];
            const Icon = m.icon;
            return (
              <button
                key={t}
                type="button"
                className={`w-fc__tool ${tool === t ? "is-on" : ""} ${t === "remove" ? "is-rm" : ""}`}
                onClick={() => {
                  useFactory.setState({ tool: tool === t && t !== "view" ? "view" : t, tapStart: null, selected: null });
                  sfx.click();
                }}
                aria-pressed={tool === t}
                title={`${vi ? m.vi : m.en} (${m.key})`}
              >
                <Icon size={19} />
                <span>{vi ? m.vi : m.en}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function QuestionCard({ title, q, lang, onPick, onLater, T }: { title: string; q: Question; lang: "vi" | "en"; onPick: (id: string) => void; onLater?: () => void; T: Tx }) {
  return (
    <div className="w-fc__card w-fc__card--q w-fc__glass" role="dialog" data-nonmodal aria-label={title}>
      <h3>
        <Lightbulb size={14} /> {title}
        {onLater && (
          <button type="button" onClick={onLater} aria-label={T("Để sau", "Later")}>
            <X size={16} />
          </button>
        )}
      </h3>
      <p>{q.q[lang]}</p>
      <div className="w-fc__opts">
        {q.options.map((o) => (
          <button key={o.id} type="button" className="w-fc__opt" onClick={() => onPick(o.id)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function ResultCard({ T, lang }: { T: Tx; lang: "vi" | "en" }) {
  const level = useFactory((s) => s.level);
  const res = useFactory((s) => s.result);
  const predict = useFactory((s) => s.predict);
  const variant = useFactory((s) => s.variant);
  const variantPredict = useFactory((s) => s.variantPredict);
  const quiz = useFactory((s) => s.quiz);
  const spec = LEVEL_BY_ID[level];
  const [askVariant, setAskVariant] = useState(false);
  useEffect(() => setAskVariant(false), [res]);
  if (!res || !spec) return null;
  const { v, stars, predictedRight } = res;
  const idx = spec ? spec.n : 0;
  const next = idx > 0 && idx < 3 ? ["first", "split", "rhythm"][idx] : idx === 3 ? "sandbox" : null;
  const ans = spec.predict?.options.find((o) => o.id === spec.predict!.answer)?.label;
  return (
    <div className={`w-fc__card w-fc__card--res w-fc__glass ${v.pass ? "is-ok" : "is-bad"}`} role="status">
      <h3>
        <span className="t">{v.pass ? T("Đạt!", "Passed!") : T("Chưa đạt", "Not yet")}</span>
        {v.pass && <Stars n={stars} size={15} />}
        <button type="button" onClick={() => useFactory.setState({ phase: "build", result: null })} aria-label={T("Đóng", "Close")}>
          <X size={16} />
        </button>
      </h3>
      <ul className="w-fc__lines">
        {v.lines.map((l, i) => (
          <li key={i}>{l[lang]}</li>
        ))}
        {variant && spec.variant ? (
          <li className={variantPredict === spec.variant.predict.answer ? "ok" : "no"}>
            {variantPredict === spec.variant.predict.answer ? T(`Đoán ${variantPredict} cho nguồn 9/phút — đúng!`, `Guessed ${variantPredict} at 9/min — right!`) : T(`Bạn đoán ${variantPredict}, đo được ${spec.variant.predict.answer}`, `You guessed ${variantPredict}; measured ${spec.variant.predict.answer}`)}
          </li>
        ) : spec.predict && (
          <li className={predictedRight ? "ok" : "no"}>
            {predict ? (predictedRight ? T(`Dự đoán ${ans} — đúng!`, `Prediction ${ans} — right!`) : T(`Bạn đoán ${spec.predict.options.find((o) => o.id === predict)?.label}, đo được ${ans}`, `You guessed ${spec.predict.options.find((o) => o.id === predict)?.label}; measured ${ans}`)) : T(`Chưa dự đoán (đáp án ${ans})`, `No prediction (answer ${ans})`)}
          </li>
        )}
      </ul>
      {v.pass && (
        <p className="w-fc__why">
          {spec.explain[lang]} <code>{spec.formula}</code>
        </p>
      )}
      {v.pass && spec.quiz && (
        <div className="w-fc__quiz">
          <p>{spec.quiz.q[lang]}</p>
          <div className="w-fc__opts">
            {spec.quiz.options.map((o) => (
              <button
                key={o.id}
                type="button"
                className={`w-fc__opt ${quiz === o.id ? (o.id === spec.quiz!.answer ? "is-ok" : "is-no") : ""}`}
                onClick={() => {
                  useFactory.setState({ quiz: o.id });
                  if (o.id === spec.quiz!.answer) sfx.chime(2);
                  else sfx.miss();
                }}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
      )}
      {v.pass && spec.variant && !variant && (
        <div className="w-fc__quiz">
          {askVariant ? (
            <>
              <p>{spec.variant.predict.q[lang]}</p>
              <div className="w-fc__opts">
                {spec.variant.predict.options.map((o) => (
                  <button key={o.id} type="button" className="w-fc__opt" onClick={() => runVariant(o.id)}>
                    {o.label}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <button type="button" className="w-fc__btn w-fc__btn--soft" onClick={() => setAskVariant(true)}>
              ★3 · {spec.variant.label[lang]}
            </button>
          )}
        </div>
      )}
      {!v.pass && <p className="w-fc__why">{spec.hint[lang]}</p>}
      {v.pass && !spec.variant && stars < 3 && spec.star3[lang] && <p className="w-fc__note">★3: {spec.star3[lang]}</p>}
      <div className="w-fc__cardacts">
        <button type="button" className="w-fc__btn" onClick={() => useFactory.setState({ phase: "build", result: null })}>
          {T("Sửa tiếp", "Keep building")}
        </button>
        {v.pass && next && (
          <button type="button" className="w-fc__btn w-fc__btn--go" onClick={() => loadLevel(next)}>
            {next === "sandbox" ? T("Xưởng tự do", "Free workshop") : T("Thử thách tiếp", "Next challenge")} <ArrowRight size={16} />
          </button>
        )}
      </div>
    </div>
  );
}

const STATE_TEXT = [
  ["Chờ nguyên liệu", "Waiting for input"],
  ["Đang chạy", "Running"],
  ["Đầu ra đầy", "Output blocked"],
];
function InfoCard({ id, T, lang }: { id: number; T: Tx; lang: "vi" | "en" }) {
  useFactory((s) => s.statsAt);
  const e = live.byId.get(id);
  if (!e) return null;
  const ix = live.entIx.get(id);
  const st = ix !== undefined && live.frame ? live.frame.ents[ix + 1] : 0;
  const extra = ix !== undefined && live.frame ? live.frame.ents[ix + 3] : 0;
  let name = "";
  let detail = "";
  let util: number | null = null;
  if (live.stats) for (let i = 0; i < live.stats.util.length; i += 2) if (live.stats.util[i] === id) util = live.stats.util[i + 1];
  if (e.kind === KIND.MACHINE) {
    const r = RECIPES[e.p0];
    name = r.name[lang];
    detail = `${ITEMS[r.inputs[0][0]].name[lang]} → ${ITEMS[r.out].name[lang]} · ${r.ticks / 20} s = ${recipePerMin(r)}/${T("phút", "min")}`;
  } else if (e.kind === KIND.SOURCE) {
    name = e.p0 === ITEM.SAND ? T("Mỏ cát", "Sand pit") : T("Kho hàng", "Crate yard");
    detail = `${ITEMS[e.p0].name[lang]} · ${Math.round((e.p1 / 60) * 10) / 10}/${T("phút", "min")}`;
  } else if (e.kind === KIND.SPLIT) {
    name = T("Bộ chia", "Splitter");
    detail = T("Chia lần lượt: trái → trước → phải (chỉ ngả đang nhận)", "Takes turns: left → front → right (only ways that accept)");
  } else if (e.kind === KIND.CHEST) {
    name = T("Kho đệm", "Buffer");
    detail = `${extra}/${e.p0}`;
  } else if (e.kind === KIND.SINK) {
    name = `${T("Bến", "Dock")} ${"ABCD"[e.p1] ?? ""}`;
    detail = e.p0 ? `${T("Nhận", "Accepts")}: ${ITEMS[e.p0].name[lang]}` : T("Nhận mọi món", "Accepts anything");
  } else {
    name = T("Băng tải", "Belt");
    detail = T("1 ô/s · tối đa 240 món/phút", "1 tile/s · up to 240 items/min");
  }
  const hasState = e.kind === KIND.MACHINE || e.kind === KIND.SOURCE;
  return (
    <div className="w-fc__card w-fc__card--info w-fc__glass" role="dialog" data-nonmodal aria-label={name}>
      <h3>
        {name}
        {hasState && <span className={`w-fc__st s${st}`}>{STATE_TEXT[st]?.[lang === "vi" ? 0 : 1]}</span>}
        <button type="button" onClick={() => useFactory.setState({ selected: null })} aria-label={T("Đóng", "Close")}>
          <X size={16} />
        </button>
      </h3>
      <p>
        {detail}
        {util !== null && ` · ${T("bận", "busy")} ${Math.round(util * 100)}%`}
      </p>
      {!e.locked && (
        <div className="w-fc__cardacts">
          <button type="button" className="w-fc__btn" onClick={() => rotateAt(e.x, e.y)}>
            <RotateCw size={16} /> {T("Xoay", "Rotate")}
          </button>
          <button
            type="button"
            className="w-fc__btn"
            onClick={() => {
              removeAt([{ x: e.x, y: e.y }]);
              useFactory.setState({ selected: null });
            }}
          >
            <Eraser size={16} /> {T("Gỡ", "Remove")}
          </button>
        </div>
      )}
    </div>
  );
}
