"use client";
/**
 * Hướng dẫn trong cảnh (D1): thẻ nhiệm vụ nhỏ + mũi tên / vòng sáng chỉ đúng nút HUD hoặc ô trong cảnh (WorldMarks vẽ phần cảnh).
 * Làm được thì tự qua bước; "Bỏ qua" / "Tiếp"; xong hoặc bỏ qua thì lưu đã xem (lib/world/factory/tutorial.ts — thuần, có test).
 * Chơi thử mù 1/12 (F7): giữa hai bước có nhịp ✓, giữa hai bài có nhịp nghỉ (Bỏ qua = nghỉ lâu); điện thoại ngang thẻ thu thành chip khi
 * người chơi chạm cảnh, thân thẻ không nuốt chạm (chỉ nút bấm được); bước có đích trong cảnh thì tô sáng ô (WorldMarks), không chỉ có chữ.
 * Xem lại / tắt hết: tab "Hướng dẫn" của Trạm điều hành (TutorialList).
 */
import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, GraduationCap, RotateCcw } from "lucide-react";
import { ALL_BY_ID, ORDER, isLevel2 } from "@/lib/world/factory/levels2";
import { toolKey } from "@/lib/world/factory/sim";
import { TER } from "@/lib/world/factory/defs";
import { EMPTY_SNAP, TUTORIALS, TUT_BY_ID, TUT_STEP_GAP_MS, chipText, debutOf, focusOf, pickTutorial, stepAt, stepTarget, stepText, tutRest, type Tutorial, type TutSnap } from "@/lib/world/factory/tutorial";
import { sfx } from "@/lib/world/sfx";
import { qolToast } from "../../ui/notes";
import { live, specOf, useFactory } from "../factoryState";
import { useSandbox } from "../sandbox/sandboxState";
import { useB1 } from "../sandbox/B1Hud";
import { useSci } from "../science/scienceStore";
import { safeInsets, tileCenter } from "./anchor";
import { loadCoach, markSeen, replayTut, resetTuts, setTutOff, useCoach } from "./coachStore";
import { termTab } from "./termStore";
import { useLaneSlot } from "./Lane";
import { useCoarse, useFine } from "./coarse";

/** khối HUD thẻ hướng dẫn phải tránh (UI lượt 3 — chồng lấn) */
const COACH_AVOID = ".w-qtoast, .w-b1__alert, .w-fc__ms, .w-fc__cine, .w-fc__card--info, .w-hb, .w-hb__wi, .w-fc__acts, .w-fc__goal, .w-fc__lvl, .w-fc__sys, .w-fc__out, .w-sb__bar, .w-fc__pow, .w-fc__unl, .w-sci__glass, .w-sci__pins";


type Lang = "vi" | "en";

/** công cụ của màn đang chơi (cùng luật với hotbar) */
export function toolsOf(level: string, mode: string): string[] {
  const spec = specOf(level);
  let tools = [...((spec?.tools as string[] | undefined) ?? ["belt", "split", "press", "assemble", "chest"])];
  if (isLevel2(spec)) {
    const extra = mode === "variant" ? spec.variant2.mods.tools : mode === "deep" ? spec.deep.mods?.tools : undefined;
    if (extra) tools = [...new Set([...tools, ...extra])];
  }
  return tools;
}

/** khoá công cụ mà lời giải tham chiếu của màn dùng (+ công cụ thêm của biến thể / bài Sâu) — lọc bài "công cụ mới" (tutorial.ts) */
const focusMemo = new Map<string, { focus?: string[]; debut: string[] }>();
function levelFocus(level: string, mode: string): { focus?: string[]; debut: string[] } {
  const k = `${level}|${mode}`;
  const hit = focusMemo.get(k);
  if (hit) return hit;
  const spec = specOf(level);
  const order = ORDER.map((id) => ({ id, tools: (ALL_BY_ID[id]?.tools ?? []) as readonly string[] }));
  const debut = debutOf(order, level);
  let focus: string[] | undefined;
  if (isLevel2(spec)) {
    const extra = mode === "variant" ? spec.variant2.mods.tools : mode === "deep" ? spec.deep.mods?.tools : undefined;
    focus = focusOf(spec.refs, extra ?? [], debut);
  }
  const out = { focus, debut };
  focusMemo.set(k, out);
  return out;
}

let dirTurns = 0;
if (typeof window !== "undefined")
  useFactory.subscribe((s, p) => {
    if (s.dir !== p.dir) dirTurns++;
  });

function buildSnap(): TutSnap {
  const f = useFactory.getState();
  const spec = specOf(f.level);
  const placed: Record<string, number> = {};
  for (const e of live.grid.values()) {
    if (e.locked) continue;
    const k = toolKey(e.kind, e.p0);
    placed[k] = (placed[k] ?? 0) + 1;
  }
  const st = useSandbox.getState().stats;
  const sci = useSci.getState();
  const b1 = st?.b1;
  return {
    level: f.level,
    mode: f.mode,
    stars: f.stars[f.level] ?? 0,
    phase: f.phase,
    tool: f.tool,
    tools: toolsOf(f.level, f.mode),
    ...levelFocus(f.level, f.mode),
    placed,
    cell: (x, y) => {
      const e = x >= 0 && y >= 0 && x < live.W && y < live.H ? live.grid.get(y * live.W + x) : undefined;
      return e ? { kind: e.kind, dir: e.dir, locked: e.locked, p0: e.p0 } : null;
    },
    predict: f.predict,
    predictOpen: f.predictOpen,
    hasPredict: !!spec?.predict,
    runs: f.runs,
    selectedKind: f.selected !== null ? (live.byId.get(f.selected)?.kind ?? -1) : -1,
    overlay: f.overlay,
    power: f.power,
    dirTurns,
    term: termTab(),
    world:
      f.level === "world" && st
        ? {
            scouted: st.scouted.length,
            ops: st.ops.length,
            active: st.active.filter((a) => a.state === "open").length,
            frames: st.frame.W * st.frame.H,
            hazards: !!b1?.hazards,
            alerts: b1 ? b1.alerts.filter((a) => a.seat === 1 && a.eta > b1.t && a.kind !== "tender").length : 0,
            b1tab: useB1.getState().tab,
          }
        : null,
    glass: sci.glass ? { layer: sci.layer } : null,
    W: live.W,
    H: live.H,
    water: (x, y) => {
      const c = y * live.W + x;
      const tf = live.layout?.tflags;
      return tf ? !!(tf[c] & TER.WATER) : !live.land[c];
    },
  };
}

/** phần tử HUD đang hiện của một đích "ui" */
function findUi(key: string): HTMLElement | null {
  let list: HTMLElement[];
  if (key.startsWith("tool:")) {
    const want = key.slice(5).split(",");
    list = [...document.querySelectorAll<HTMLElement>("[data-tools]")].filter((e) => (e.dataset.tools ?? "").split(" ").some((t) => want.includes(t)));
  } else list = [...document.querySelectorAll<HTMLElement>(`[data-tut="${key}"]`)];
  return list.find((e) => e.getClientRects().length > 0 && (e.checkVisibility?.({ visibilityProperty: true }) ?? true)) ?? null;
}

export function Coach({ lang }: { lang: Lang }) {
  const T = (a: string, b: string) => (lang === "vi" ? a : b);
  const save = useCoach((s) => s.save);
  const loaded = useCoach((s) => s.loaded);
  const coarse = useCoarse();
  const fine = useFine();
  // gap: mốc hết nhịp nghỉ ✓ giữa hai bước (0 = không nghỉ), next: bước sẽ sang khi hết nghỉ, tk: khoá đích đang chỉ (đích động đổi theo cảnh)
  const run = useRef<{ t: Tutorial; i: number; base: TutSnap; gap: number; next: number; tk: string } | null>(null);
  // done = đang báo ✓ cho bước vừa xong (chơi thử mù 1/12, F7: bước kế hiện NGAY, không kịp thấy mình vừa làm đúng)
  const [view, setView] = useState<{ id: string; i: number; done?: boolean } | null>(null);
  // điện thoại ngang: thẻ thu thành CHIP (một dòng biểu tượng + chữ bước) — chạm cảnh / sau 9 s tự thu, chạm chip để mở lại
  const [chip, setChip] = useState(false);
  const chipRef = useRef(chip);
  chipRef.current = chip;
  const card = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  // UI lượt 4: điện thoại ngang — thẻ nằm trong khe thông tin (cột trái), nhường lớp ưu tiên cao hơn (thẻ công trình, cảnh báo…)
  const { lane, shown, attr } = useLaneSlot("coach", !!view);
  const laneRef = useRef({ lane, shown });
  laneRef.current = { lane, shown };

  useEffect(() => loadCoach(), []);

  // nhịp ¼ s: chọn / tiến bước
  useEffect(() => {
    if (!loaded) return;
    const clearTarget = () => {
      if (useCoach.getState().target) useCoach.setState({ target: null });
    };
    const tick = () => {
      const now = performance.now();
      const s = buildSnap();
      const st = useCoach.getState();
      let r = run.current;
      // "xem lại" đúng bài đang chạy: đã chạy rồi → bỏ cờ (trước: cờ treo mãi, bài chạy tiếp cả ở màn không có công cụ đó)
      if (r && st.force === r.t.id && r.t.when(s)) {
        useCoach.setState({ force: null });
        setChip(false);
      }
      if (r && ((!r.t.when(s) && st.force !== r.t.id) || r.base.level !== s.level)) {
        // rời màn / chế độ: tạm dừng, chưa tính là đã xem. Sang màn khác mà bài vẫn hợp lệ → bắt đầu lại theo cảnh màn mới (chơi thử
        // mù đợt 3: bước "Bấm Xoay" của màn 4 theo sang màn 5, đếm so với ảnh chụp của màn cũ)
        r = run.current = null;
      }
      if (!r) {
        const forced = st.force ? TUT_BY_ID.get(st.force) : undefined;
        // nhịp nghỉ (tutorial.ts tutRest): sau một bài / sau Bỏ qua không mở ngay bài khác; xem lại (force) thì chạy luôn
        const t = forced && forced.when(s) ? forced : pickTutorial(s, new Set(st.save.seen), st.save.off, st.pace, now);
        if (forced && forced.when(s)) useCoach.setState({ force: null });
        if (!t) {
          if (view) setView(null);
          if (st.target) useCoach.setState({ target: null, active: null });
          return;
        }
        r = run.current = { t, i: 0, base: s, gap: 0, next: 0, tk: "" };
        setChip(false);
        sfx.uiOpen();
      }
      // đang báo ✓: giữ chữ bước cũ, chưa chỉ đích mới
      if (r.gap) {
        if (now < r.gap) return;
        r.gap = 0;
        r.i = r.next;
      }
      const i = stepAt(r.t, r.i, s, r.base);
      // người chơi vừa làm xong bước đang HIỆN → nghỉ TUT_STEP_GAP_MS với dấu ✓ rồi mới sang bước kế / kết thúc bài
      if (i !== r.i && view && view.id === r.t.id && !view.done) {
        r.gap = now + TUT_STEP_GAP_MS;
        r.next = i;
        r.tk = "";
        setView({ id: r.t.id, i: r.i, done: true });
        clearTarget();
        sfx.click();
        return;
      }
      if (i >= r.t.steps.length) {
        markSeen(r.t.id);
        qolToast(`✓ ${T("Xong hướng dẫn", "Tutorial done")}: ${r.t.title[lang]}`, { key: "factory-tut", ms: 2200 });
        sfx.chime(1);
        useCoach.setState({ target: null, active: null, pace: tutRest("done", now, s.level, st.pace) });
        run.current = null;
        setView(null);
        return;
      }
      r.i = i;
      const step = r.t.steps[i];
      if (!view || view.id !== r.t.id || view.i !== i || view.done) setView({ id: r.t.id, i });
      // đích: động theo cảnh (ô nước sát luồng khi cầm sà lan…) hoặc cố định
      const tg = stepTarget(step, s);
      const key = tg ? JSON.stringify(tg) : "";
      if (r.tk !== key || st.active !== r.t.id) {
        r.tk = key;
        useCoach.setState({ target: tg, active: r.t.id });
      }
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- view đọc qua closure mỗi nhịp; lang đổi thì dựng lại
  }, [loaded, lang, view, save.off]);

  // khe (điện thoại ngang): thẻ mở → tự thu thành chip khi người chơi chạm cảnh (bắt đầu làm) hoặc sau 9 s
  // (đếm giờ chỉ khi thẻ ĐANG HIỆN trong khe — trước đó có thể đang chờ sau thẻ "Công cụ mới")
  // Chơi thử mù đợt 5 (màn 22): thẻ có lúc không tự thu, che bến bốc ở mép trái — đồng hồ 9 s phụ thuộc `view` (đối tượng mới mỗi
  // bước / mỗi nhịp ✓) nên bước nào cũng đếm lại từ đầu; chạm hotbar / thẻ công trình (không phải canvas) cũng không thu. Giờ: đếm
  // theo BÀI (id), chạm cảnh HAY chạm thanh công cụ đều thu; thẻ đè lên chính ô nó chỉ → thu ngay (place()).
  const hasView = !!view;
  const viewId = view?.id;
  useEffect(() => {
    if (!lane || !hasView || chip || !shown) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (t?.tagName === "CANVAS" || t?.closest?.(".w-hb, .w-fc__acts, .w-fc__turn")) setChip(true);
    };
    window.addEventListener("pointerdown", down, true);
    const tm = window.setTimeout(() => setChip(true), 9000);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.clearTimeout(tm);
    };
  }, [lane, hasView, viewId, chip, shown]);

  // đặt thẻ + vòng sáng theo đích (mỗi khung: máy quay trượt, HUD đổi bố cục)
  useEffect(() => {
    if (!view) return;
    let raf = 0;
    const place = () => {
      raf = requestAnimationFrame(place);
      const c = card.current;
      const rg = ring.current;
      if (!c || !rg) return;
      const W = window.innerWidth;
      const H = window.innerHeight;
      const cw = c.offsetWidth;
      const ch = c.offsetHeight;
      let ax: number | null = null;
      let ay = 0;
      let below = false;
      let tr: DOMRect | null = null;
      // đích hiện tại (Coach.tick đặt — có thể là đích động theo cảnh); đang báo ✓ thì không có
      const tg = view.done ? null : useCoach.getState().target;
      if (tg && "ui" in tg) {
        const el = findUi(tg.ui);
        if (el) {
          const r = el.getBoundingClientRect();
          tr = r;
          rg.style.cssText = `display:block;left:${r.left - 4}px;top:${r.top - 4}px;width:${r.width + 8}px;height:${r.height + 8}px`;
          ax = r.left + r.width / 2;
          below = r.top + r.height / 2 < H / 2;
          ay = below ? r.bottom + 12 : r.top - 12;
        } else rg.style.display = "none";
      } else {
        rg.style.display = "none";
        if (tg) {
          const [x, y] = "cell" in tg ? tg.cell : "ghost" in tg ? tg.ghost[0] : tg.spots[0];
          const p = tileCenter(x, y, 0.9);
          if (p && p.vis) {
            ax = p.x;
            below = p.y < H * 0.38;
            ay = below ? p.y + 46 : p.y - 34;
          }
        }
      }
      let left: number;
      let top: number;
      if (ax === null) {
        left = (W - cw) / 2;
        top = Math.min(H * 0.22, 120);
      } else {
        left = ax - cw / 2;
        top = below ? ay : ay - ch;
      }
      // lề = vùng an toàn (tai thỏ / thanh home) — UI lượt 3
      const sa = safeInsets();
      const minL = 10 + sa.l;
      const maxL = W - cw - 10 - sa.r;
      const minT = Math.max(56, 8 + sa.t);
      const maxT = H - ch - 10 - sa.b;
      left = Math.max(minL, Math.min(maxL, left));
      top = Math.max(minT, Math.min(maxT, top));
      // màn thấp (điện thoại ngang): đích lớn (thẻ dự đoán…) không chừa chỗ trên / dưới → đặt cạnh bên nếu đủ rộng,
      // không thì ẩn thẻ hướng dẫn (đích đã tự nói việc cần làm) thay vì đè lên nó (UI lượt 2)
      // thẻ dự đoán đang mở (ui/QuestCard) và bước này không chỉ vào nó: tạm ẩn (hotbar đang ẩn dưới thẻ, tránh chồng hai hộp thoại)
      const qc = document.querySelector(".w-qc");
      // + băng rôn chương của thế giới (UI lượt 4 — vài giây đầu khi vào nhà máy)
      const over = !!document.querySelector(".w-lm, .w-term, .w-fc__unl:not([data-lane]), .w-fc__card--res, .w-sci__panel, .w-chap");
      const tEl = tg && "ui" in tg ? findUi(tg.ui) : null;
      // đích HUD đang ẩn (hotbar dưới thẻ kết quả…) → không có gì để chỉ, tạm ẩn
      let hide = (!!tg && "ui" in tg && !tEl) || (!!qc && !tEl?.closest(".w-qc")) || (over && !tEl?.closest(".w-lm, .w-term, .w-sci__panel, .w-fc__card--res"));
      // khe thông tin (điện thoại ngang): CSS đặt thẻ vào khe; vòng sáng vẫn chỉ đích. Đang chờ lớp khác → ẩn cả thẻ lẫn vòng
      const ln = laneRef.current;
      if (ln.lane) {
        // khe đang nhường tấm lớn (thẻ dự đoán / Bài Sâu / kết quả / bản đồ / bánh xe — ui4.css) → tắt cả vòng sáng
        const yield_ = !!document.querySelector(".w-qc, .w-dq, .w-fc__card--res, .w-lm, .w-hb__wheel");
        const vis = ln.shown && !hide && !yield_;
        // thẻ mở đang ĐÈ lên chính ô nó chỉ trong cảnh (bến bốc ở mép trái — màn 22) → thu thành chip ngay
        if (vis && !chipRef.current && tg && !("ui" in tg)) {
          const cr = c.getBoundingClientRect();
          const cells = "cell" in tg ? [tg.cell] : "ghost" in tg ? tg.ghost : tg.spots;
          const under = cells.filter(([x, y]) => {
            const p = tileCenter(x, y, 0.4);
            return !!p && p.vis && p.x > cr.left - 8 && p.x < cr.right + 8 && p.y > cr.top - 8 && p.y < cr.bottom + 8;
          }).length;
          // một vài ô: đè ô nào cũng thu; nhiều chỗ sáng (ô nước sát luồng…): thu khi đè từ một nửa trở lên
          if (cells.length <= 3 ? under > 0 : under * 2 >= cells.length) setChip(true);
        }
        c.style.visibility = vis ? "" : "hidden";
        // "idle" = giữ khe nhưng đang tự ẩn (đích chưa có / tấm phủ mở) — CSS không coi là thẻ đang hiện (toast không phải né)
        if (ln.shown) c.dataset.lane = vis ? "on" : "idle";
        if (!vis) rg.style.display = "none";
        c.style.transform = "";
        c.dataset.side = "lane";
        c.style.removeProperty("--ax");
        return;
      }
      // khe tắt (máy tính / điện thoại dọc): đặt thẻ cạnh đích như cũ
      if (!hide && tr && top < tr.bottom - 4 && top + ch > tr.top + 4) {
        const side = tr.left - 20 >= cw ? tr.left - cw - 14 : W - tr.right - 20 >= cw ? tr.right + 14 : null;
        if (side === null) hide = true;
        else {
          left = side;
          top = Math.max(minT, Math.min(maxT, tr.top));
        }
      }
      // UI lượt 3: tránh các khối HUD khác (toast, cảnh báo B1, băng rôn, thẻ công trình, bánh xe, dòng mục tiêu…) — trừ chính
      // đích đang chỉ. Đè → thử ngay trên / dưới / trái / phải khối đó, chọn chỗ trống gần chỗ cũ nhất; mũi nhọn tắt khi đã dời.
      let moved = false;
      if (!hide) {
        const obs: { r: DOMRect; toast: boolean }[] = [];
        for (const o of document.querySelectorAll<HTMLElement>(COACH_AVOID)) {
          if (tEl && (tEl.contains(o) || (o.contains(tEl) && o.matches(".w-fc__card--info")))) continue;
          const r = o.getBoundingClientRect();
          // toast / thẻ công trình đang mở = việc người chơi đang xem → không né được thì thẻ hướng dẫn nhường (báo từ B4: che thẻ công
          // trình trên điện thoại ngang)
          if (r.width > 0 && r.height > 0 && getComputedStyle(o).visibility !== "hidden") obs.push({ r, toast: o.matches(".w-qtoast, .w-fc__card--info") });
        }
        const ovl = (l: number, t: number, r: DOMRect) => Math.max(0, Math.min(l + cw, r.right + 6) - Math.max(l, r.left - 6)) * Math.max(0, Math.min(t + ch, r.bottom + 6) - Math.max(t, r.top - 6));
        const cost = (l: number, t: number) => obs.reduce((a, o) => a + ovl(l, t, o.r), 0);
        if (cost(left, top) > 0) {
          const cl = (l: number) => Math.max(minL, Math.min(maxL, l));
          const ct = (t: number) => Math.max(minT, Math.min(maxT, t));
          const cands: [number, number][] = [];
          for (const { r } of obs) cands.push([cl(left), ct(r.top - ch - 8)], [cl(left), ct(r.bottom + 8)], [cl(r.left - cw - 8), ct(top)], [cl(r.right + 8), ct(top)]);
          // chỗ trống gần nhất; không có chỗ trống (màn chật) → chỗ đè ít nhất
          const scored = cands.map(([l, t]) => ({ l, t, c: cost(l, t), d: Math.hypot(l - left, t - top) })).sort((a, b) => a.c - b.c || a.d - b.d);
          const best = scored[0];
          if (best && best.c < cost(left, top)) {
            moved = best.d > 24;
            left = best.l;
            top = best.t;
          }
          // vẫn đè thông báo (toast — vài giây) / thẻ công trình: nhường, thẻ hướng dẫn tạm ẩn
          if (obs.some((o) => o.toast && ovl(left, top, o.r) > 0)) hide = true;
        }
      }
      c.style.visibility = hide ? "hidden" : "";
      if (hide) rg.style.display = "none";
      c.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
      c.dataset.side = moved ? "free" : below ? "below" : "above";
      if (ax !== null) c.style.setProperty("--ax", `${Math.round(Math.max(18, Math.min(cw - 18, ax - left)))}px`);
      else c.style.removeProperty("--ax");
    };
    place();
    return () => cancelAnimationFrame(raf);
  }, [view]);

  if (!view) return null;
  const t = TUT_BY_ID.get(view.id);
  const step = t?.steps[view.i];
  if (!t || !step) return null;
  const skip = () => {
    markSeen(t.id);
    run.current = null;
    setView(null);
    // Bỏ qua = "để tôi tự chơi": nghỉ lâu, bài công cụ khác trong màn này chỉ mở khi tự cầm công cụ đó (F7)
    const st = useCoach.getState();
    useCoach.setState({ target: null, active: null, pace: tutRest("skip", performance.now(), useFactory.getState().level, st.pace) });
    sfx.uiBack();
  };
  // dùng chuột: "Chạm" → "Nhấp" (toolNames.byPointer); chip: câu đầu nếu cả bước quá dài (chipText — không cắt "…" giữa câu)
  const text = stepText(step, lang, coarse, fine);
  const isChip = lane && chip;
  const Mark = view.done ? Check : GraduationCap;
  return (
    <>
      <div ref={ring} className="w-coach__ring" aria-hidden />
      <div ref={card} className={`w-coach${view.done ? " is-done" : ""}${isChip ? " is-chip" : ""}`} data-lane={attr} data-label-avoid role="status" aria-live="polite">
        {isChip ? (
          <button
            type="button"
            className="w-coach__chip"
            onClick={() => {
              setChip(false);
              sfx.click();
            }}
            aria-label={`${T("Mở hướng dẫn", "Open the tutorial")}: ${text}`}
          >
            <i className="w-coach__ci" aria-hidden>
              <Mark size={15} />
              <b>
                {view.i + 1}/{t.steps.length}
              </b>
            </i>
            <span key={`${view.id}:${view.i}:${view.done ? 1 : 0}`}>{chipText(text)}</span>
          </button>
        ) : (
          <>
            <div className="w-coach__h">
              <Mark size={14} aria-hidden />
              <span>{t.title[lang]}</span>
              <em>
                {view.i + 1}/{t.steps.length}
              </em>
            </div>
            <p key={`${view.id}:${view.i}:${view.done ? 1 : 0}`}>{text}</p>
            <div className="w-coach__acts">
              <button type="button" className="w-coach__skip" onClick={skip}>
                {T("Bỏ qua", "Skip")}
              </button>
              {lane && (
                <button type="button" className="w-coach__min" onClick={() => setChip(true)} aria-label={T("Thu gọn hướng dẫn", "Collapse the tutorial")} title={T("Thu gọn", "Collapse")}>
                  <ChevronDown size={18} aria-hidden />
                </button>
              )}
              {step.ack && (
                <button
                  type="button"
                  className="w-coach__next"
                  onClick={() => {
                    const r = run.current;
                    if (!r) return;
                    r.i = view.i + 1;
                    setView(null);
                  }}
                >
                  {T("Tiếp", "Next")}
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </>
  );
}

/** tab "Hướng dẫn" của Trạm điều hành: xem lại từng bài, tắt / bật, xem lại tất cả */
export function TutorialList({ lang }: { lang: Lang }) {
  const T = (a: string, b: string) => (lang === "vi" ? a : b);
  const save = useCoach((s) => s.save);
  useEffect(() => loadCoach(), []);
  const s = typeof window === "undefined" ? EMPTY_SNAP : buildSnap();
  return (
    <div className="w-tutlist">
      <ul>
        {TUTORIALS.map((t) => {
          const seen = save.seen.includes(t.id);
          const can = t.when(s);
          return (
            <li key={t.id} className={seen ? "is-seen" : ""}>
              <i aria-hidden>{seen ? <Check size={14} /> : null}</i>
              <span>
                <b>{t.title[lang]}</b>
                <small>{t.steps.length} {T("bước", "steps")}</small>
              </span>
              <button type="button" disabled={!can} onClick={() => replayTut(t.id)} title={can ? undefined : T("Xem ở màn có tính năng này", "Open a level with this system to play it")}>
                <RotateCcw size={14} /> {seen ? T("Xem lại", "Replay") : T("Chạy", "Start")}
              </button>
            </li>
          );
        })}
      </ul>
      <div className="w-tutlist__foot">
        <label>
          <input type="checkbox" checked={!save.off} onChange={(e) => setTutOff(!e.target.checked)} /> {T("Tự mở hướng dẫn khi có hệ thống mới", "Show tutorials for new systems")}
        </label>
        <button type="button" onClick={resetTuts}>
          {T("Xem lại từ đầu", "Reset all")}
        </button>
      </div>
    </div>
  );
}
