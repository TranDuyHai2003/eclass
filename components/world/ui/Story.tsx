"use client";
/**
 * Story UI:
 *  - QuestTracker (Genshin-style, under the minimap): chapter, quest title, objective + progress
 *  - DialogueOverlay (Blue Archive-style): large portrait sliding in, name card with title, typewriter text, ▼ to advance
 *  - QuestDone: centre banner when a quest completes
 *  - ArchiveOverlay: codex of theorems and mathematicians unlocked through play
 */
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { BookOpen, ChevronDown, ChevronLeft, FastForward, Navigation, Play, Pause } from "lucide-react";
import { useWorld } from "../store";
import { allQuests, chapterOf, CODEX, DIALOGUES, NPCS, type CodexId, type Quest } from "@/lib/world/story";
import { advanceDialogue, initQuest, questProgress, useDialogue, useQuest } from "../story/quest";
import { worldAsset } from "@/lib/world/avatars";
import { GamePanel, PagedGrid, Pager, useBox, useCompact } from "./Paged";
import { fillKeys } from "@/lib/world/prefs";
import { advancesDialogue, liveBinds } from "@/lib/world/keymap";
import { addKeyLayer } from "../input/keyRemap";
import { HUB_DEST_BY_ID, destForScene, type HubDestId } from "@/lib/world/hubMap";
import { guideTo, useHubNav } from "./hubNav";

/** Nhiệm vụ → điểm đến ở Quảng trường (nút "Dẫn đường" dưới thẻ nhiệm vụ) */
export function questDest(q: Quest): HubDestId | null {
  const o = q.obj;
  if (o.type === "enter") return destForScene(o.scene);
  if (o.type === "talk") return o.npc in HUB_DEST_BY_ID ? (o.npc as HubDestId) : null;
  if (o.type === "kill" && o.kind !== "siren") return "yard";
  return null;
}

function useLang(): "en" | "vi" {
  return useWorld((s) => (s.lang === "vi" ? "vi" : "en"));
}

/**
 * Theo dõi nhiệm vụ: gọn = một dòng (◆ tên · tiến độ), chạm để mở chương + mục tiêu. Điện thoại mặc định gọn; nhiệm vụ mới
 * tự mở ~6 s rồi thu lại. Máy tính mặc định mở. Phòng Học cùng nhau: luôn là chip nhỏ (không tự mở).
 */
export function QuestTracker() {
  const lang = useLang();
  const qi = useQuest((s) => s.qi);
  useQuest((s) => s.progress);
  useEffect(() => initQuest(), []);
  const compact = useCompact();
  // cảnh yên tĩnh (phòng Học cùng nhau): luôn gọn thành chip một dòng, không tự mở — chạm để xem
  const calm = useWorld((s) => s.scene === "study");
  const [open, setOpen] = useState<boolean | null>(null);
  const [peek, setPeek] = useState(false);
  // đổi giữa cảnh yên tĩnh / thường → bỏ lựa chọn mở tay trước đó, về mặc định của cảnh mới
  useEffect(() => setOpen(null), [calm]);
  const q = allQuests()[qi];
  const qid = q?.id;
  useEffect(() => {
    if (!qid) return;
    setPeek(true);
    const id = window.setTimeout(() => setPeek(false), 6000);
    return () => window.clearTimeout(id);
  }, [qid]);
  if (!q) return null;
  const { have, need } = questProgress();
  const expanded = open ?? (!calm && (!compact || peek));
  return (
    <>
    <AnimatePresence mode="wait">
      <motion.button
        type="button"
        key={q.id}
        className={`w-quest ${expanded ? "is-open" : ""} ${calm && !expanded ? "is-calm" : ""}`}
        initial={{ opacity: 0, x: -16 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: -10 }}
        transition={{ type: "spring", stiffness: 300, damping: 26 }}
        onClick={() => setOpen(!expanded)}
        aria-expanded={expanded}
        title={q.goal[lang]}
      >
        {expanded && <span className="w-quest__chapter">{chapterOf(qi).title[lang]}</span>}
        <span className="w-quest__title">
          <i className="w-quest__gem" />
          <span className="w-quest__name">{q.title[lang]}</span>
          {need > 1 && (
            <b className="w-quest__n">
              {have}/{need}
            </b>
          )}
          <ChevronDown className="w-quest__chev" />
        </span>
        {expanded && <span className="w-quest__goal">{q.goal[lang]}</span>}
      </motion.button>
    </AnimatePresence>
    <QuestGo q={q} lang={lang} />
    </>
  );
}

/** Nút "Dẫn đường" tới chỗ làm nhiệm vụ (chỉ ở Quảng trường) */
function QuestGo({ q, lang }: { q: Quest; lang: "en" | "vi" }) {
  const inHub = useWorld((s) => s.scene === "hub");
  const guided = useHubNav((s) => s.dest);
  const d = questDest(q);
  if (!inHub || !d || guided === d) return null;
  return (
    <button type="button" className="w-quest__go" onPointerDown={(e) => e.stopPropagation()} onClick={() => guideTo(d)}>
      <Navigation /> {lang === "vi" ? "Dẫn đường" : "Guide me"}
    </button>
  );
}

export function QuestDone() {
  const lang = useLang();
  const done = useQuest((s) => s.done);
  const [show, setShow] = useState<string | null>(null);
  useEffect(() => {
    if (!done) return;
    const q = allQuests().find((x) => x.id === done.title);
    setShow(q ? q.title[lang] : null);
    const t = window.setTimeout(() => setShow(null), 2600);
    return () => window.clearTimeout(t);
  }, [done, lang]);
  return (
    <AnimatePresence>
      {show && (
        <motion.div className="w-qdone" initial={{ opacity: 0, scaleX: 0.6 }} animate={{ opacity: 1, scaleX: 1 }} exit={{ opacity: 0, y: -10 }} transition={{ type: "spring", stiffness: 260, damping: 22 }}>
          <span className="w-qdone__kicker">{lang === "vi" ? "Hoàn thành nhiệm vụ" : "Quest complete"}</span>
          <span className="w-qdone__title">{show}</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Chữ chạy từng ký tự; chạm lần 1 hiện hết, lần 2 sang câu */
function useTypewriter(text: string, speed = 28) {
  const [n, setN] = useState(0);
  useEffect(() => {
    setN(0);
    const id = window.setInterval(() => setN((v) => (v >= text.length ? v : v + 1)), speed);
    return () => window.clearInterval(id);
  }, [text, speed]);
  return { shown: text.slice(0, n), full: n >= text.length, finish: () => setN(text.length) };
}

export function DialogueOverlay() {
  const lang = useLang();
  const id = useDialogue((s) => s.id);
  const i = useDialogue((s) => s.i);
  const line = id ? DIALOGUES[id]?.[i] : null;
  const npc = line && line.who !== "you" ? NPCS[line.who] : null;
  const tw = useTypewriter(line ? fillKeys(line.text[lang]) : "");
  // tự chạy (Auto): hết chữ → chờ theo độ dài câu rồi sang câu; Bỏ qua: chạy hết hội thoại (vẫn gọi onDone của nhiệm vụ)
  const [auto, setAuto] = useState(false);
  const total = id ? (DIALOGUES[id]?.length ?? 0) : 0;
  useEffect(() => {
    if (!auto || !tw.full || !id) return;
    const ms = 1400 + (line ? fillKeys(line.text[lang]).length : 0) * 28;
    const t = window.setTimeout(() => advanceDialogue(), ms);
    return () => window.clearTimeout(t);
  }, [auto, tw.full, id, i, line, lang]);
  const skip = () => {
    for (let k = 0; k < 64 && useDialogue.getState().id; k++) advanceDialogue();
  };
  useEffect(() => {
    if (!id) return;
    if (document.pointerLockElement) document.exitPointerLock();
    const step = () => (tw.full ? advanceDialogue() : tw.finish());
    // Phím thật: lớp chặn trước của input/keyRemap.ts (TRƯỚC khi đổi phím) — Enter / Space / phím Tương tác hiện tại sang câu
    // và bị dùng luôn (Space đã gán cho Túi / Ping… không mở hành động đó phía sau lời thoại). Ô gõ chữ giữ phím của nó.
    const off = addKeyLayer((e, code) => {
      if (!advancesDialogue(liveBinds(), code, false)) return false;
      if (!e.repeat) step();
      return true;
    });
    // Phím phát lại (tay cầm Ⓐ / Ⓧ, sự kiện thử) mang phím MẶC ĐỊNH: F / Space / Enter
    const k = (e: KeyboardEvent) => {
      if (e.isTrusted) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
      const code = e.code || (e.key === " " ? "Space" : e.key === "Enter" ? "Enter" : /^f$/i.test(e.key) ? "KeyF" : "");
      if (!advancesDialogue(liveBinds(), code, true)) return;
      e.preventDefault();
      // Chặn cả listener khác trên window (phím F cũng là "tương tác" → tránh mở lại hội thoại)
      e.stopImmediatePropagation();
      if (!e.repeat) step();
    };
    window.addEventListener("keydown", k, true);
    return () => {
      off();
      window.removeEventListener("keydown", k, true);
    };
  }, [id, tw]);
  return (
    <AnimatePresence>
      {id && line && (
        <motion.div className="w-dlg pointer-events-auto" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => (tw.full ? advanceDialogue() : tw.finish())}>
          <AnimatePresence mode="wait">
            {npc && (
              <motion.div key={npc.portrait} className="w-dlg__portrait" initial={{ x: -60, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -30, opacity: 0 }} transition={{ type: "spring", stiffness: 220, damping: 24 }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={worldAsset(`portraits/${npc.portrait}.webp`)} alt="" draggable={false} onError={(e) => ((e.target as HTMLImageElement).style.visibility = "hidden")} />
              </motion.div>
            )}
          </AnimatePresence>
          <motion.div className="w-dlg__box" initial={{ y: 30 }} animate={{ y: 0 }} transition={{ type: "spring", stiffness: 320, damping: 28 }} style={{ ["--nc" as string]: npc?.color ?? "#7fe0d0" }}>
            {npc && (
              <div className="w-dlg__name">
                <b>{npc.name[lang]}</b>
                <span>{npc.title[lang]}</span>
              </div>
            )}
            {/* Tự chạy · Bỏ qua (kiểu visual novel); chạm ô thoại = hiện hết / câu kế */}
            <div className="w-dlg__ctl" onClick={(e) => e.stopPropagation()}>
              {total > 1 && (
                <span className="w-dlg__step">
                  {i + 1}/{total}
                </span>
              )}
              <button type="button" className={auto ? "is-on" : ""} onClick={() => setAuto((v) => !v)} aria-pressed={auto} aria-label={lang === "vi" ? "Tự chạy" : "Auto"}>
                {auto ? <Pause /> : <Play />}
                <span>Auto</span>
              </button>
              <button type="button" onClick={skip} aria-label={lang === "vi" ? "Bỏ qua" : "Skip"}>
                <FastForward />
                <span>{lang === "vi" ? "Bỏ qua" : "Skip"}</span>
              </button>
            </div>
            <p className="w-dlg__text">{tw.shown}</p>
            {tw.full && (
              <motion.span className="w-dlg__next" animate={{ y: [0, 4, 0] }} transition={{ repeat: Infinity, duration: 0.9 }}>
                <ChevronDown size={18} strokeWidth={3} />
              </motion.span>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function ArchiveOverlay({ onClose }: { onClose: () => void }) {
  const lang = useLang();
  const codex = useQuest((s) => s.codex);
  const all = Object.keys(CODEX) as CodexId[];
  const [sel, setSel] = useState<CodexId | null>(codex[0] ?? null);
  useEffect(() => {
    useQuest.setState({ freshCodex: [] });
  }, []);
  const e = sel ? CODEX[sel] : null;
  // màn hẹp (dọc): mục lục ↔ trang đọc (nút quay lại); màn rộng: mục lục trái + trang đọc phải. Cả hai đều chia trang, không cuộn.
  const [ref, box] = useBox<HTMLDivElement>();
  const narrow = box.w > 0 && box.w < 600;
  const [reading, setReading] = useState(false);
  const showList = !narrow || !reading;
  const showPage = !narrow || reading;
  return (
    <GamePanel
      title={lang === "vi" ? "Thư khố Định lý" : "Archive of Theorems"}
      icon={BookOpen}
      onClose={onClose}
      size="lg"
      extra={
        <span className="w-archive__count">
          {codex.length}/{all.length}
        </span>
      }
    >
      <div className={`w-archive2 ${narrow ? "is-narrow" : ""}`} ref={ref}>
        {showList && (
          <PagedGrid
            className="w-archive2__list"
            items={all}
            min={narrow ? 150 : 200}
            maxCols={narrow ? 2 : 1}
            rowH={44}
            gap={6}
            sel={sel ? all.indexOf(sel) : -1}
            render={(id, i) => {
              const open = codex.includes(id);
              return (
                <button key={id} type="button" disabled={!open} className={`w-archive__item ${sel === id ? "is-sel" : ""}`} onClick={() => (setSel(id), setReading(true))}>
                  <span className="w-archive__no">{String(i + 1).padStart(2, "0")}</span>
                  <span className="w-archive__t">{open ? CODEX[id].title[lang] : "· · ·"}</span>
                </button>
              );
            }}
          />
        )}
        {showPage && (
          <article className="w-archive2__page">
            {narrow && (
              <button type="button" className="w-back" onClick={() => setReading(false)}>
                <ChevronLeft /> {lang === "vi" ? "Mục lục" : "Contents"}
              </button>
            )}
            {e ? (
              <Pager k={sel ?? ""} keys={!narrow || reading}>
                <h3 className="w-detail__name">{e.title[lang]}</h3>
                <p className="w-detail__meta">{e.who[lang]}</p>
                <p className="w-detail__text">{e.body[lang]}</p>
              </Pager>
            ) : (
              <p className="w-detail__text opacity-70">{lang === "vi" ? "Hoàn thành nhiệm vụ để mở các trang Thư khố." : "Complete quests to unlock Archive pages."}</p>
            )}
          </article>
        )}
      </div>
    </GamePanel>
  );
}
