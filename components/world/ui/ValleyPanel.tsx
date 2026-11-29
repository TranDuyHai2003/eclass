"use client";
/**
 * HUD Thung lũng Hàm số — "Nắn dốc, thả ván" (docs/ai-reviews/function-valley/PLAN.md).
 * Chip màn + một dòng mục tiêu (trên trái) · thanh Đặt lại / Thả / Bảng (dưới giữa) · bảng biến thiên nhỏ · thẻ kết quả nhỏ.
 * Phát hiện (máy chủ chấm) và luyện tập nằm trong một tấm gọn, chỉ mở khi người chơi bấm chip — không bảng nào che màn chơi.
 */
import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronLeft, Dumbbell, Lightbulb, Play, RotateCcw, Send, Sparkles, Star, Table2, Undo2, X } from "lucide-react";
import { useWorld, useLang } from "../store";
import { tr } from "@/lib/world/i18n";
import { useApi } from "../api";
import { ChallengePanel } from "./ChallengePanel";
import { MathText } from "./MathText";
import { DISCOVERIES, KCS, type DiscoveryId, type KcId } from "@/lib/world/kcs";
import type { IssuedChallenge, SubmitResult } from "@/lib/world/service";
import { cubicFromHandles, LEVELS, varTable, type Handles, type Level, type RunResult } from "@/lib/world/valleyLevels";
import { f, vn } from "@/lib/world/cubic";
import { sfx } from "@/lib/world/sfx";
import { useCompact } from "./Paged";
import { useEscLayer } from "./escStack";
import { chapterDone, cycleSel, editAgain, enterValley, launch, levelOpen, nudge, resetLevel, setLevel, useValley } from "../scene/valleyState";
import "./valley.css";

/** chương → phát hiện được xác nhận khi qua hết chương */
const CHAPTER_DISC: Record<number, DiscoveryId> = { 1: "D_STILLPOINT", 2: "D_SLOPE_SIGN", 3: "D_FLAT_NOT_PEAK" };

/** gợi ý một dòng cho từng màn (chỉ vị trí cần nhìn, không đưa lời giải) */
const HINTS: Record<string, { vi: string; en: string }> = {
  nest: { vi: "Ván chỉ nằm yên ở đáy (cực tiểu). Kéo điểm CT về đúng hoành độ của tổ.", en: "The board only rests at a dip (local min). Drag the min to the nest's x." },
  gem: { vi: "Đường phải đi qua viên ngọc, mà chỗ nào cũng thấp hơn mức đà.", en: "The track must pass the gem and stay under the energy line." },
  two: { vi: "Đỉnh nằm ngay bệ xuất phát thì ván lăn xuống; đáy đặt ở tổ.", en: "Put a peak at the start so the board rolls down; the dip goes at the nest." },
  up: { vi: "Tại hoành độ của ngọc xanh, đường phải đang đi lên: đáy nằm bên trái ngọc.", en: "At the green gem's x the track must climb: put the dip left of it." },
  updown: { vi: "Xanh rồi đỏ: lên rồi xuống — đỉnh nằm giữa hai viên.", en: "Green then red: up then down — the peak sits between them." },
  sled: { vi: "Muốn cả đoạn đi xuống thì không có điểm dừng nào nằm trong đoạn.", en: "To fall the whole way, no still point may sit inside the stretch." },
  thorns: { vi: "Giá trị lớn nhất trên đoạn có thể nằm ở đầu mút — nhìn hai đầu.", en: "The max on an interval can sit at an endpoint — check both ends." },
  shelf: { vi: "Cần f′(0) = 0 nhưng f′ không được đổi dấu. Thử chập hai điểm dừng.", en: "Need f′(0) = 0 without f′ changing sign. Try merging the two points." },
};

function failText(lv: Level, r: RunResult, vi: boolean, h: Handles): { title: string; why: string } {
  const x = r.fail ? vn(Math.round(r.fail.x * 10) / 10) : "";
  const T = (a: string, b: string) => (vi ? a : b);
  const sky = lv.ceil >= 6;
  switch (r.fail?.kind) {
    case "back":
      return { title: T("Không đủ đà", "Not enough speed"), why: T("Ván lăn ngược về bệ: có chỗ cao hơn mức đà.", "The board rolled back: something is higher than the energy line.") };
    case "crash-ceil":
      return sky
        ? { title: T("Đường ray vọt lên trời", "Track shoots off the sky"), why: T(`Tại x = ${x} đồ thị quá cao — làm dốc thoải hơn.`, `At x = ${x} the graph is too high — make it gentler.`) }
        : { title: T("Chạm mây gai", "Hit the thorns"), why: T(`Tại x = ${x}: giá trị lớn nhất trên đoạn vượt trần.`, `At x = ${x}: the max on the interval is above the ceiling.`) };
    case "crash-floor":
      return { title: T("Chìm xuống nước", "Into the water"), why: T(`Tại x = ${x}: giá trị nhỏ nhất trên đoạn thấp hơn mặt nước.`, `At x = ${x}: the min on the interval is below the water.`) };
    case "uphill":
      return { title: T("Ván gãy", "Board snapped"), why: T(`Tại x = ${x} đường đi lên (f′ > 0).`, `At x = ${x} the track climbs (f′ > 0).`) };
    case "gate":
      return { title: T("Cổng đóng", "Gate closed"), why: T(`Tại x = ${x} đường chưa nằm ngang (f′ ≠ 0).`, `At x = ${x} the track isn't flat (f′ ≠ 0).`) };
    case "overshoot":
      return { title: T("Lao qua tổ", "Flew past the nest"), why: T("Không có đáy nào giữ ván lại trong đoạn.", "No dip held the board inside the stretch.") };
    case "wrong-nest":
      return { title: T("Dừng sai chỗ", "Stopped in the wrong spot"), why: T(`Ván nằm yên ở x = ${vn(r.rest ?? 0)}; tổ ở x = ${vn(lv.win.kind === "rest" ? lv.win.x : 0)}.`, `Rested at x = ${vn(r.rest ?? 0)}; the nest is at x = ${vn(lv.win.kind === "rest" ? lv.win.x : 0)}.`) };
    case "missing-gems": {
      const miss = r.events.find((e) => e.kind === "gem-miss");
      if (miss) {
        const g = lv.gems[miss.i ?? 0];
        return {
          title: T("Ngọc không nhận", "Gem refused"),
          why: g.kind === "up" ? T(`Tại x = ${vn(g.x)} đường đang đi xuống — ngọc xanh cần f′ > 0.`, `At x = ${vn(g.x)} the track falls — green needs f′ > 0.`) : T(`Tại x = ${vn(g.x)} đường đang đi lên — ngọc đỏ cần f′ < 0.`, `At x = ${vn(g.x)} the track climbs — red needs f′ < 0.`),
        };
      }
      // ngọc bị lỡ: đường ray cao / thấp hơn ngọc bao nhiêu tại hoành độ của ngọc (đọc f(x₀))
      const k = cubicFromHandles(h, lv.merge);
      const gi = lv.gems.findIndex((g, i) => !g.bonus && !r.gems[i]);
      if (k && gi >= 0) {
        const g = lv.gems[gi];
        const d = f(k, g.x) - g.y;
        const dd = vn(Math.round(Math.abs(d) * 10) / 10);
        return {
          title: T("Lỡ viên ngọc", "Missed a gem"),
          why: d < 0 ? T(`Tại x = ${vn(g.x)} đường ray thấp hơn ngọc ${dd}.`, `At x = ${vn(g.x)} the track is ${dd} below the gem.`) : T(`Tại x = ${vn(g.x)} đường ray cao hơn ngọc ${dd}.`, `At x = ${vn(g.x)} the track is ${dd} above the gem.`),
        };
      }
      return { title: T("Còn ngọc chưa nhặt", "Gems missed"), why: T("Đường ray phải đi qua ngọc.", "The track must pass through the gem.") };
    }
    case "stuck":
      return { title: T("Kẹt trong đáy", "Stuck in a dip"), why: T(`Ván nằm yên ở x = ${vn(r.rest ?? r.fail?.x ?? 0)}: phía trước cao hơn mức đà.`, `It settled at x = ${vn(r.rest ?? r.fail?.x ?? 0)}: the way ahead is above the energy line.`) };
    default:
      return { title: "", why: "" };
  }
}

function Stars({ n, size = 13 }: { n: number; size?: number }) {
  return (
    <span className="w-fv__stars" aria-label={`${n}/3`}>
      {[1, 2, 3].map((i) => (
        <Star key={i} size={size} strokeWidth={2.4} fill={i <= n ? "#ffd27a" : "none"} color={i <= n ? "#ffd27a" : "rgba(255,255,255,.45)"} />
      ))}
    </span>
  );
}

function VarTableCard({ vi }: { vi: boolean }) {
  const level = useValley((s) => s.level);
  const handles = useValley((s) => s.handles);
  const lv = LEVELS[level];
  const t = useMemo(() => {
    const k = cubicFromHandles(handles, lv.merge);
    return k ? varTable(k, lv.xa, lv.xb) : null;
  }, [handles, lv]);
  if (!t) return null;
  // cột: mốc và khoảng xen kẽ
  const cells: { x?: string; d: string; dc: string; y: string; yc: string }[] = [];
  t.xs.forEach((x, i) => {
    cells.push({ x: vn(x), d: t.zero[i] ? "0" : "", dc: "z", y: vn(Math.round(t.ys[i] * 10) / 10), yc: "" });
    if (i < t.signs.length) {
      const s = t.signs[i];
      cells.push({ d: s === "+" ? "+" : s === "-" ? "−" : "0", dc: s === "+" ? "up" : s === "-" ? "dn" : "z", y: s === "+" ? "↗" : s === "-" ? "↘" : "→", yc: s === "+" ? "up" : s === "-" ? "dn" : "z" });
    }
  });
  return (
    <div className="w-fv__table w-fv__glass" aria-label={vi ? "Bảng biến thiên" : "Variation table"}>
      <table>
        <caption>{vi ? "Bảng biến thiên trên đoạn" : "Variation table on the interval"}</caption>
        <tbody>
          <tr>
            <th>x</th>
            {cells.map((c, i) => (
              <td key={i}>{c.x ?? ""}</td>
            ))}
          </tr>
          <tr>
            <th>f′</th>
            {cells.map((c, i) => (
              <td key={i} className={c.dc}>
                {c.d}
              </td>
            ))}
          </tr>
          <tr>
            <th>f</th>
            {cells.map((c, i) => (
              <td key={i} className={c.yc}>
                {c.y}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

type Sheet = null | { kind: "disc"; id: DiscoveryId } | { kind: "practice" };

export function ValleyPanel({ onExit }: { onExit: () => void }) {
  const lang = useLang();
  const vi = lang === "vi";
  const T = (a: string, b: string) => (vi ? a : b);
  const compact = useCompact();
  const level = useValley((s) => s.level);
  const stars = useValley((s) => s.stars);
  const run = useValley((s) => s.run);
  const table = useValley((s) => s.table);
  const sel = useValley((s) => s.sel);
  const launches = useValley((s) => s.launches);
  const challengeCubic = useWorld((s) => s.challengeCubic);
  const state = useWorld((s) => s.state);
  const [picker, setPicker] = useState(false);
  const [hint, setHint] = useState(false);
  const [sheet, setSheet] = useState<Sheet>(null);
  const lv = LEVELS[level];

  useEffect(() => {
    enterValley(window.matchMedia("(max-width: 640px) and (orientation: portrait)").matches);
  }, []);
  // DEV: móc cho script kiểm thử trình duyệt (docs/ai-reviews/function-valley)
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    (window as unknown as Record<string, unknown>).__valley = { useValley, setLevel, launch, LEVELS };
  }, []);
  useEffect(() => {
    setHint(false);
    setPicker(false);
  }, [level]);
  // sau 2 lần hỏng tự gợi ý một dòng
  useEffect(() => {
    if (run?.done && !run.result.ok && launches >= 2) setHint(true);
  }, [run?.done, run?.result.ok, launches]);
  // âm thanh / reo khi xem xong
  useEffect(() => {
    if (!run?.done) return;
    const w = useWorld.getState();
    if (run.result.ok) {
      sfx.levelUp();
      w.act("cheer", 2000);
    } else sfx.miss();
  }, [run?.done, run?.result.ok]);

  // phát hiện đang chờ: qua hết chương, đã mở khoá, chưa xác nhận
  const pending = useMemo(() => {
    for (const ch of [1, 2, 3]) {
      const id = CHAPTER_DISC[ch];
      const d = state.discoveries.find((x) => x.id === id);
      if (d && d.unlocked && (!d.stage || d.stage === "hunch") && chapterDone(ch, stars)) return id;
    }
    return null;
  }, [state.discoveries, stars]);
  const tamed = state.creatures.filter((c) => c.state !== "wild");

  useEscLayer(!!sheet || picker, () => {
    setSheet(null);
    setPicker(false);
  });

  // phím: Space thả · Backspace đặt lại · Tab / 1 / 2 chọn tay cầm · mũi tên nhích
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (useWorld.getState().challengeCubic || useWorld.getState().overlay) return;
      const v = useValley.getState();
      if (e.code === "Space") {
        e.preventDefault();
        if (v.run?.done) editAgain();
        else if (!v.run) launch();
        return;
      }
      if (v.run) return;
      if (e.code === "Backspace") {
        e.preventDefault();
        resetLevel();
      } else if (e.code === "Tab") {
        e.preventDefault();
        cycleSel();
      } else if (e.code === "Digit1" || e.code === "Digit2") {
        const id = e.code === "Digit1" ? "A" : "B";
        if (!LEVELS[v.level].lock?.includes(id)) useValley.setState({ sel: id });
      } else if (v.sel && e.code.startsWith("Arrow")) {
        e.preventDefault();
        e.stopPropagation();
        nudge(e.code === "ArrowLeft" ? -1 : e.code === "ArrowRight" ? 1 : 0, e.code === "ArrowUp" ? 1 : e.code === "ArrowDown" ? -1 : 0);
      }
    };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, []);

  const handles = useValley((s) => s.handles);
  const res = run?.done ? (run.result.ok ? null : failText(lv, run.result, vi, handles)) : null;
  const myStars = stars[lv.id] ?? 0;
  const next = level + 1 < LEVELS.length ? level + 1 : -1;

  return (
    <div className="w-fv">
      <div className="w-fv__top">
        <div className="w-fv__row">
          <button type="button" className="w-fv__icon w-fv__glass" onClick={onExit} aria-label={T("Về sảnh", "Back to plaza")} title={T("Về sảnh", "Back to plaza")}>
            <ChevronLeft size={20} />
          </button>
          <button type="button" className="w-fv__lvl w-fv__glass" onClick={() => setPicker((p) => !p)} aria-expanded={picker}>
            <b>
              <span className="lbl">{T("Màn ", "Level ")}</span>
              {level + 1}/{LEVELS.length}
            </b>
            <span className="n">{lv.name[lang]}</span>
            <Stars n={myStars} />
          </button>
          {pending && (
            <button type="button" className="w-fv__chip w-fv__chip--new" onClick={() => setSheet({ kind: "disc", id: pending })}>
              <Sparkles size={14} /> {T("Phát hiện", "Discovery")}
            </button>
          )}
          {!pending && tamed.length > 0 && !compact && (
            <button type="button" className="w-fv__chip w-fv__chip--ghost" onClick={() => setSheet({ kind: "practice" })}>
              <Dumbbell size={14} /> {T("Luyện", "Practice")}
            </button>
          )}
        </div>
        {picker ? (
          <div className="w-fv__pick w-fv__glass" role="listbox" aria-label={T("Chọn màn", "Choose level")}>
            {LEVELS.map((l, i) => (
              <button
                key={l.id}
                type="button"
                className={i === level ? "is-on" : ""}
                disabled={!levelOpen(i, stars)}
                onClick={() => {
                  setLevel(i);
                  setPicker(false);
                  sfx.click();
                }}
                title={l.name[lang]}
              >
                {i + 1}
                <small>{"★".repeat(stars[l.id] ?? 0) || "·"}</small>
              </button>
            ))}
            {compact && tamed.length > 0 && (
              <button type="button" onClick={() => (setSheet({ kind: "practice" }), setPicker(false))} title={T("Luyện tập", "Practice")}>
                <Dumbbell size={16} />
              </button>
            )}
          </div>
        ) : (
          !challengeCubic && (
            <div className="w-fv__goal w-fv__glass">
              {hint ? (
                <>
                  <i>💡 </i>
                  {HINTS[lv.id]?.[lang]}
                </>
              ) : (
                lv.goal[lang]
              )}
            </div>
          )
        )}
      </div>

      {/* kết quả lượt thả */}
      {run?.done && !challengeCubic && !sheet && (
        <div className={`w-fv__res w-fv__glass ${run.result.ok ? "is-ok" : "is-bad"}`} role="status">
          {run.result.ok ? (
            <>
              <p>
                <strong>{T("Qua màn!", "Cleared!")}</strong>
                <Stars n={myStars} size={15} />
              </p>
              <button type="button" className="w-fv__btn" onClick={editAgain} aria-label={T("Xem lại", "Edit")}>
                <Undo2 size={18} />
              </button>
              {next >= 0 && (
                <button type="button" className="w-fv__btn w-fv__btn--go" onClick={() => setLevel(next)}>
                  {T("Màn tiếp", "Next")} <ArrowRight size={16} />
                </button>
              )}
            </>
          ) : (
            <>
              <p>
                <strong>{res?.title}</strong>
                {res?.why}
              </p>
              <button type="button" className="w-fv__btn w-fv__btn--go" style={{ minWidth: 0 }} onClick={editAgain}>
                {T("Sửa", "Fix")}
              </button>
            </>
          )}
        </div>
      )}

      {table && !challengeCubic && !(compact && run) && <VarTableCard vi={vi} />}

      {/* thanh nút */}
      {!challengeCubic && (
        <div className="w-fv__bar w-fv__glass">
          <button type="button" className="w-fv__btn" onClick={resetLevel} disabled={!!run && !run.done} aria-label={T("Đặt lại", "Reset")} title={`${T("Đặt lại", "Reset")} (Backspace)`}>
            <RotateCcw size={18} />
          </button>
          <button
            type="button"
            className="w-fv__btn w-fv__btn--go"
            disabled={!!run && !run.done}
            onClick={() => {
              if (run?.done) editAgain();
              else {
                sfx.cast();
                launch();
              }
            }}
          >
            {run?.done ? <Undo2 size={18} /> : <Play size={18} fill="currentColor" />}
            {run?.done ? T("Sửa", "Edit") : T("Thả", "Launch")}
            <kbd>Space</kbd>
          </button>
          <button type="button" className={`w-fv__btn ${table ? "is-on" : ""}`} onClick={() => useValley.setState({ table: !table })} aria-pressed={table} aria-label={T("Bảng biến thiên", "Variation table")} title={T("Bảng biến thiên", "Variation table")}>
            <Table2 size={18} />
          </button>
          <button type="button" className={`w-fv__btn ${hint ? "is-on" : ""}`} onClick={() => setHint((v) => !v)} aria-pressed={hint} aria-label={T("Gợi ý", "Hint")} title={T("Gợi ý", "Hint")}>
            <Lightbulb size={18} />
          </button>
        </div>
      )}

      {/* nút nhích (cảm ứng) khi đã chọn tay cầm */}
      {sel && !run && !challengeCubic && (
        <div className="w-fv__nudge">
          {(
            [
              ["u", ArrowUp, 0, 1],
              ["l", ArrowLeft, -1, 0],
              ["d", ArrowDown, 0, -1],
              ["r", ArrowRight, 1, 0],
            ] as const
          ).map(([c, Icon, dx, dy]) => (
            <button key={c} type="button" className={`${c} w-fv__glass`} onClick={() => nudge(dx, dy)} aria-label={`${dx ? (dx < 0 ? "←" : "→") : dy > 0 ? "↑" : "↓"}`}>
              <Icon size={18} />
            </button>
          ))}
        </div>
      )}

      {sheet?.kind === "disc" && <DiscoverySheet id={sheet.id} onClose={() => setSheet(null)} />}
      {sheet?.kind === "practice" && <PracticeSheet onClose={() => setSheet(null)} />}
    </div>
  );
}

/** Xác nhận phát hiện (đề sinh + chấm ở máy chủ): dự đoán → bài xác nhận (neo trong thế giới hoặc câu ngắn) → năng lực mới */
function DiscoverySheet({ id, onClose }: { id: DiscoveryId; onClose: () => void }) {
  const api = useApi();
  const lang = useLang();
  const vi = lang === "vi";
  const T = (a: string, b: string) => (vi ? a : b);
  const def = DISCOVERIES[id];
  const view = useWorld((s) => s.state.discoveries.find((d) => d.id === id));
  const anchors = useWorld((s) => s.anchors);
  const [ch, setCh] = useState<IssuedChallenge | null>(null);
  const [reveal, setReveal] = useState<SubmitResult["discovery"] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const st = await api.state(lang);
    if (st.success) useWorld.setState({ state: st.data });
  }
  async function predict(opt: string) {
    sfx.click();
    await api.predict(id, opt, lang);
    await refresh();
  }
  async function start() {
    setMsg(null);
    setBusy(true);
    const r = await api.request({ mode: "discovery", discoveryId: id }, lang);
    setBusy(false);
    if (!r.success) return setMsg(r.error);
    setCh(r.data);
    sfx.circle();
    const g = r.data.prompt.graph;
    if (r.data.prompt.format === "ANCHOR" && g) {
      useValley.setState({ chRange: { xMin: g.xMin, xMax: g.xMax }, run: null });
      useWorld.setState({ challengeCubic: g.cubic, anchors: [], valleyX: (g.xMin + g.xMax) / 2 });
    }
  }
  function done(r: SubmitResult) {
    useWorld.setState({ challengeCubic: null, anchors: [] });
    if (r.discovery) {
      setReveal(r.discovery);
      sfx.shatter();
      const w = useWorld.getState();
      w.act("cheer", 2400);
      w.burst([0, 6, 0], "#ffd27a", 120);
    } else {
      setCh(null);
      sfx.miss();
      setMsg(r.misconception ? `${r.misconception.name}: ${r.misconception.fix}` : T("Chưa đúng — xem lại rồi thử đề mới.", "Not yet — think again and try a fresh one."));
    }
  }
  async function submitAnchors() {
    if (!ch || busy) return;
    setBusy(true);
    sfx.cast();
    const r = await api.submit({ challengeId: ch.challengeId, answer: { kind: "ANCHOR", xs: anchors } });
    setBusy(false);
    if (!r.success) return setMsg(r.error);
    done(r.data);
  }
  function close() {
    useWorld.setState({ challengeCubic: null, anchors: [] });
    onClose();
  }

  return (
    <div className="w-fv__sheet w-fv__glass" role="dialog" aria-label={T("Phát hiện", "Discovery")}>
      <h3>
        <Sparkles size={14} /> {T("Phát hiện", "Discovery")}
        <button type="button" onClick={close} aria-label={T("Đóng", "Close")}>
          <X size={16} />
        </button>
      </h3>
      {reveal ? (
        <>
          <p style={{ fontWeight: 900, fontSize: 16 }}>{reveal.title}</p>
          <p>{reveal.statement}</p>
          <p className="w-fv__note">
            {T("Năng lực mới", "New ability")}: <b style={{ color: "#ecd7a9" }}>{reveal.ability.name}</b> — {reveal.ability.desc}
          </p>
          <div className="w-fv__acts">
            <button
              type="button"
              className="w-fv__btn w-fv__btn--go"
              onClick={async () => {
                await refresh();
                onClose();
              }}
            >
              {T("Tiếp tục", "Continue")}
            </button>
          </div>
        </>
      ) : !view?.prediction ? (
        <>
          <p style={{ fontWeight: 800 }}>{tr(lang, def.predictPrompt)}</p>
          {def.predictOptions.map((o) => (
            <button key={o.id} type="button" className="w-fv__opt" onClick={() => predict(o.id)}>
              {tr(lang, o.label)}
            </button>
          ))}
        </>
      ) : !ch ? (
        <>
          <p>{tr(lang, def.teaser)}</p>
          {msg && <p className="w-fv__err">{msg}</p>}
          <div className="w-fv__acts">
            <button type="button" className="w-fv__btn w-fv__btn--go" onClick={start} disabled={busy}>
              <Sparkles size={16} /> {T("Xác nhận", "Confirm")}
            </button>
          </div>
        </>
      ) : ch.prompt.format === "ANCHOR" ? (
        <>
          <MathText text={ch.prompt.stem} className="text-sm text-white" />
          <p className="w-fv__note">{T(`Chạm đường ray để đặt neo (hoặc ← → rồi Space). Đã đặt: ${anchors.length}`, `Tap the track to drop anchors (or ← → then Space). Placed: ${anchors.length}`)}</p>
          {msg && <p className="w-fv__err">{msg}</p>}
          <div className="w-fv__acts">
            <button type="button" className="w-fv__btn" onClick={() => useWorld.setState({ anchors: anchors.slice(0, -1) })} disabled={!anchors.length}>
              <Undo2 size={16} /> {T("Hoàn tác", "Undo")}
            </button>
            <button type="button" className="w-fv__btn w-fv__btn--go" onClick={submitAnchors} disabled={!anchors.length || busy}>
              <Send size={16} /> {T("Nộp", "Submit")}
            </button>
          </div>
        </>
      ) : (
        <ChallengePanel
          challenge={ch}
          hints={def.hints.map((h) => tr(lang, h))}
          title={T("Xác nhận phát hiện", "Confirm discovery")}
          onSubmit={async (answer, meta) => {
            sfx.cast();
            const r = await api.submit({ challengeId: ch.challengeId, answer, ...meta });
            return r.success ? r.data : { error: r.error };
          }}
          onDone={done}
        />
      )}
    </div>
  );
}

/** Luyện tập các sinh vật đã thuần (máy chủ chấm, FSRS như cũ) */
function PracticeSheet({ onClose }: { onClose: () => void }) {
  const api = useApi();
  const lang = useLang();
  const vi = lang === "vi";
  const T = (a: string, b: string) => (vi ? a : b);
  const creatures = useWorld((s) => s.state.creatures);
  const tamed = creatures.filter((c) => c.state !== "wild");
  const [p, setP] = useState<{ kc: KcId; ch: IssuedChallenge; streak: number } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  async function start(kc: KcId, streak = 0) {
    const r = await api.request({ mode: "practice", kc }, lang);
    if (!r.success) return setMsg(r.error);
    setP({ kc, ch: r.data, streak });
    sfx.circle();
  }
  return (
    <div className="w-fv__sheet w-fv__glass" role="dialog" aria-label={T("Luyện tập", "Practice")}>
      <h3>
        <Dumbbell size={14} /> {p ? `${tr(lang, KCS[p.kc].creature)} · ${T("chuỗi", "streak")} ${p.streak}` : T("Luyện tập", "Practice")}
        <button type="button" onClick={onClose} aria-label={T("Đóng", "Close")}>
          <X size={16} />
        </button>
      </h3>
      {!p ? (
        <div className="w-fv__acts">
          {tamed.map((c) => (
            <button key={c.kc} type="button" className="w-fv__btn" style={{ background: c.color, color: "#12162b" }} onClick={() => start(c.kc as KcId)}>
              {c.creature}
            </button>
          ))}
        </div>
      ) : (
        <ChallengePanel
          challenge={p.ch}
          onSubmit={async (answer, meta) => {
            sfx.cast();
            const r = await api.submit({ challengeId: p.ch.challengeId, answer, ...meta });
            if (r.success) (r.data.correct ? sfx.chime(p.streak) : sfx.miss());
            return r.success ? r.data : { error: r.error };
          }}
          onDone={(r) => start(p.kc, r.correct ? p.streak + 1 : 0)}
        />
      )}
      {msg && <p className="w-fv__err">{msg}</p>}
    </div>
  );
}

export type { DiscoveryId };
