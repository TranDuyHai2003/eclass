"use client";
/**
 * Lớp tiện ích (ngoài Canvas, anh em của HUD):
 *  • phím tắt chung: L ẩn chữ trên đầu · P chế độ chụp ảnh · K chụp PNG · ? / F1 bảng phím · Esc thoát chế độ ảnh / bảng
 *  • lớp CSS trên .w-root: is-photo (ẩn mọi UI trừ canvas + thanh ảnh), no-guide (ẩn gợi ý), --ui (cỡ giao diện)
 *  • thanh chụp ảnh, bảng phím & cử chỉ, thẻ hướng dẫn 5 bước, bảng hiệu năng, bảng Cài đặt, thông báo ngắn
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Aperture, Camera, CircleHelp, Download, Eye, Gamepad2, Hand, Keyboard, MousePointer2, Smartphone, Snowflake, X } from "lucide-react";
import { useWorld } from "../store";
import { useGfx } from "../gfx";
import { FX_FREEZE } from "../fx/fxClock";
import { KEYBINDS, TOUCH_GESTURES, fillKeys, keyOf, liveKeys, type BindGroup } from "@/lib/world/prefs";
import { useKeyOf } from "../input/hints";
import { PadHelp } from "../input/PadHelp";
import { setPhoto, setPrefs, toggleLabels, togglePhoto, usePrefs } from "./prefs";
import { requestShot, usePerfStats } from "./RenderTools";
import { SettingsSheet } from "./Settings";
import { transitBusy, useTransit } from "./transit";
import { useEscLayer } from "./escStack";
import { Pager } from "./Paged";
import { noteBadge, tickNotes } from "@/lib/world/notify";
import { useNotes } from "./notes";
import { prefersReducedMotion } from "@/lib/world/loadProgress";

// ───────────── Thông báo ngắn ─────────────
// Hàng đợi chung (lib/world/notify.ts): gộp trùng (×N), tối đa 3 dòng, thừa thì xếp hàng theo ưu tiên,
// đang bay lỗ sâu / màn chờ che thì giữ lại tới khi thế giới hiện; tránh đè thanh nút / cụm trên trái / thẻ hướng dẫn.
// Kho + qolToast: ui/notes.ts (bảng boss, nhặt đồ, sinh vật hoang dã… cũng báo vào đây)
import { qolToast } from "./notes";
export { qolToast };
const TOAST_AVOID = ".w-topbar, .w-topleft, .w-tut";
function Toasts() {
  const notes = useNotes((s) => s.shown);
  const pending = useNotes((s) => s.queue.length);
  const box = useRef<HTMLDivElement>(null);
  const [reduced, setReduced] = useState(false);
  useEffect(() => setReduced(prefersReducedMotion()), []);
  // nhịp hết hạn / đưa dòng chờ ra — chỉ chạy khi có thông báo
  const live = notes.length > 0 || pending > 0;
  useEffect(() => {
    if (!live) return;
    const id = window.setInterval(() => useNotes.setState((s) => tickNotes(s, performance.now(), transitBusy())), 150);
    return () => window.clearInterval(id);
  }, [live]);
  // đặt ngay dưới các khối HUD nằm cùng cột giữa (điện thoại dọc: dưới cụm bản đồ + nhiệm vụ; có thẻ hướng dẫn: dưới thẻ)
  useLayoutEffect(() => {
    const el = box.current;
    const root = el?.parentElement;
    if (!el || !root || !notes.length) return;
    const place = () => {
      const r0 = root.getBoundingClientRect();
      const cx = r0.left + r0.width / 2;
      const half = Math.min(180, r0.width / 2 - 12);
      let top = 56;
      for (const o of root.querySelectorAll(TOAST_AVOID)) {
        const r = o.getBoundingClientRect();
        if (!r.width || !r.height || r.right < cx - half || r.left > cx + half) continue;
        if (r.bottom - r0.top > r0.height * 0.7) continue;
        top = Math.max(top, r.bottom - r0.top + 8);
      }
      el.style.top = `${Math.round(top)}px`;
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [notes]);
  return (
    <div ref={box} className="w-qtoasts" role="status" aria-live="polite">
      <AnimatePresence initial={false}>
        {notes.map((t) => (
          <motion.div
            key={t.id}
            layout={!reduced}
            className={`w-qtoast w-qtoast--${t.kind} ${t.accent ? "has-accent" : ""}`}
            style={t.accent ? ({ ["--nc" as string]: t.accent } as React.CSSProperties) : undefined}
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.2 } }}
            transition={{ duration: reduced ? 0.15 : 0.22 }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {t.icon && <img className="w-qtoast__ico" src={t.icon} alt="" draggable={false} />}
            <span className="w-qtoast__t">{t.text}</span>
            {noteBadge(t) && <b className="w-qtoast__n">{noteBadge(t)}</b>}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

const isTyping = (e: KeyboardEvent) => {
  const el = e.target as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
};

export function shoot(vi: boolean) {
  requestShot((ok) => qolToast(ok ? (vi ? "Đã lưu ảnh PNG" : "PNG saved") : vi ? "Không chụp được ảnh" : "Screenshot failed", { key: "shot", kind: ok ? "ok" : "warn" }));
}

/** Cả lớp: đặt trong .w-root, sau <Hud/> */
export function QolLayer({ rootRef, started }: { rootRef: React.RefObject<HTMLDivElement | null>; started: boolean }) {
  const photo = usePrefs((s) => s.photo);
  const help = usePrefs((s) => s.help);
  const settings = usePrefs((s) => s.settings);
  const scene = useWorld((s) => s.scene);
  // Esc đóng lớp trên cùng (ui/escStack.ts): chế độ ảnh → Cài đặt → bảng phím (mở sau nằm trên)
  useEscLayer(photo, () => setPhoto(false));
  useEscLayer(!!settings, () => setPrefs({ settings: null }));
  useEscLayer(help, () => setPrefs({ help: false }));

  // lớp CSS + biến cỡ giao diện trên .w-root
  useEffect(() => {
    const apply = () => {
      const el = rootRef.current;
      if (!el) return;
      const s = usePrefs.getState();
      el.classList.toggle("is-photo", s.photo);
      el.classList.toggle("no-guide", !s.guide);
      el.classList.toggle("hide-labels", s.hideLabels);
      el.style.setProperty("--ui", String(s.uiScale));
      el.style.setProperty("--flash", String(s.flash));
    };
    apply();
    return usePrefs.subscribe(apply);
  }, [rootRef]);

  // dừng hiệu ứng (chế độ ảnh)
  useEffect(
    () =>
      usePrefs.subscribe((s, p) => {
        if (s.photoFreeze !== p.photoFreeze) FX_FREEZE.at = s.photoFreeze ? performance.now() : 0;
      }),
    [],
  );

  // đổi cảnh / qua lỗ sâu → thoát chế độ ảnh; nhớ khu vừa chơi
  useEffect(() => {
    setPhoto(false);
    if (started) setPrefs({ lastScene: scene });
  }, [scene, started]);

  // phím tắt chung
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (isTyping(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      const vi = useWorld.getState().lang === "vi";
      const key = e.key;
      if (key === "F1" || key === "?") {
        e.preventDefault();
        setPrefs({ help: !usePrefs.getState().help, settings: null });
        return;
      }
      if (e.repeat) return;
      const low = key.toLowerCase();
      if (low === "l") {
        toggleLabels();
        qolToast(usePrefs.getState().hideLabels ? (vi ? `Đã ẩn chữ trên đầu (${keyOf("labels")})` : `Overhead text hidden (${keyOf("labels")})`) : vi ? `Đã hiện chữ trên đầu (${keyOf("labels")})` : `Overhead text shown (${keyOf("labels")})`, { key: "labels" });
      } else if (low === "p") {
        togglePhoto();
      } else if (low === "k") {
        shoot(vi);
      } else if (key === "Escape") {
        const s = usePrefs.getState();
        if (s.help) setPrefs({ help: false });
        else if (s.photo) setPhoto(false);
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  return (
    <>
      <AnimatePresence>{photo && <PhotoBar key="photo" />}</AnimatePresence>
      <AnimatePresence>{help && <HelpOverlay key="help" />}</AnimatePresence>
      <AnimatePresence>{settings && <SettingsSheet key="settings" />}</AnimatePresence>
      {started && !photo && <Tutorial />}
      <PerfOverlay />
      <Toasts />
    </>
  );
}

// ───────────── Chế độ chụp ảnh ─────────────
function PhotoBar() {
  const p = usePrefs();
  const vi = useWorld((s) => s.lang === "vi");
  const L = (a: string, b: string) => (vi ? a : b);
  const [mini, setMini] = useState(false);
  return (
    <motion.div className={`w-photo ${mini ? "is-mini" : ""}`} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }} onPointerDown={(e) => e.stopPropagation()}>
      {mini ? (
        <button type="button" className="w-photo__btn" onClick={() => setMini(false)} aria-label={L("Hiện thanh chụp ảnh", "Show photo bar")}>
          <Camera />
        </button>
      ) : (
        <>
          <span className="w-photo__title">
            <Camera />
            {L("Chụp ảnh", "Photo")}
          </span>
          <label className="w-photo__fov">
            <span>FOV {Math.round(p.photoFov)}°</span>
            <input type="range" min={20} max={90} step={1} value={p.photoFov} onChange={(e) => setPrefs({ photoFov: Number(e.target.value) })} aria-label="FOV" />
          </label>
          <button type="button" className={`w-photo__chip ${p.photoDof ? "is-on" : ""}`} aria-pressed={p.photoDof} onClick={() => setPrefs({ photoDof: !p.photoDof })} title={L("Xoá phông: lấy nét vào nhân vật", "Depth of field: focus on your character")}>
            <Aperture />
            {L("Xoá phông", "Bokeh")}
          </button>
          <button type="button" className={`w-photo__chip ${p.photoFreeze ? "is-on" : ""}`} aria-pressed={p.photoFreeze} onClick={() => setPrefs({ photoFreeze: !p.photoFreeze })} title={L("Dừng hiệu ứng phép / hạt", "Freeze spell & particle effects")}>
            <Snowflake />
            {L("Dừng hiệu ứng", "Freeze FX")}
          </button>
          <button type="button" className="w-photo__shot" onClick={() => shoot(vi)}>
            <Download />
            {L("Lưu ảnh", "Save PNG")} <kbd className="w-kbd">{keyOf("shot")}</kbd>
          </button>
          <button type="button" className="w-photo__btn" onClick={() => setMini(true)} aria-label={L("Thu gọn thanh", "Collapse bar")} title={L("Thu gọn thanh", "Collapse bar")}>
            <Eye />
          </button>
          <button type="button" className="w-photo__btn" onClick={() => setPhoto(false)} aria-label={L("Thoát chế độ chụp ảnh", "Exit photo mode")} title={`${L("Thoát", "Exit")} (${keyOf("photo")} / Esc)`}>
            <X />
          </button>
          <span className="w-photo__hint">{L("Kéo / vuốt để xoay · lăn / chụm để lại gần · ảnh không có giao diện", "Drag / swipe to orbit · wheel / pinch to zoom · UI is never in the shot")}</span>
        </>
      )}
    </motion.div>
  );
}

// ───────────── Bảng phím & cử chỉ ─────────────
const GROUP: Record<BindGroup, [string, string]> = { move: ["Di chuyển & máy quay", "Move & camera"], combat: ["Chiến đấu", "Combat"], world: ["Thế giới", "World"], ui: ["Giao diện", "Interface"] };
function HelpOverlay() {
  const vi = useWorld((s) => s.lang === "vi");
  const lang = vi ? "vi" : "en";
  const L = (a: string, b: string) => (vi ? a : b);
  const [touch, setTouch] = useState(false);
  // điện thoại: chỉ cử chỉ cảm ứng (vừa một màn, không cuộn); bảng phím mở khi cần
  const [keys, setKeys] = useState(false);
  useEffect(() => setTouch(window.matchMedia("(pointer: coarse)").matches), []);
  const close = () => setPrefs({ help: false });
  const groups = (["move", "combat", "world", "ui"] as BindGroup[]).map((g) => ({ g, list: KEYBINDS.filter((b) => b.group === g) }));
  const touchBlock = (
    <section className="w-help__grp">
      <h3>
        <Smartphone /> {L("Cảm ứng", "Touch")}
      </h3>
      <ul>
        {TOUCH_GESTURES.map((t) => (
          <li key={t.icon}>
            <span className="w-help__ico">{t.icon === "joystick" ? <Gamepad2 /> : t.icon === "tap" ? <Hand /> : <MousePointer2 />}</span>
            <span>{t.label[lang]}</span>
          </li>
        ))}
      </ul>
    </section>
  );
  return (
    <motion.div className="w-help" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={close} role="dialog" aria-label={L("Phím tắt & cử chỉ", "Keys & gestures")}>
      <motion.div className="w-help__card" initial={{ y: 16, scale: 0.98 }} animate={{ y: 0, scale: 1 }} exit={{ y: 10 }} onClick={(e) => e.stopPropagation()}>
        <header className="w-help__head">
          <span>
            <Keyboard /> {L("Phím tắt & cử chỉ", "Keys & gestures")}
          </span>
          <button type="button" className="w-round w-round--sm" onClick={close} aria-label={L("Đóng", "Close")}>
            <X strokeWidth={2.4} />
          </button>
        </header>
        {/* chia trang (ui/Paged.tsx Pager: 2 cột / trang trên máy tính, 1 cột trên điện thoại) — không cuộn ở mọi cỡ màn */}
        <div className="w-help__body">
          <Pager className="w-help__pg" minCol={250} gap={22} k={`${touch}|${keys}`}>
          <PadHelp />
          {touch && touchBlock}
          {touch && !keys && (
            <button type="button" className="w-help__more" onClick={() => setKeys(true)}>
              <Keyboard /> {L("Xem phím bàn phím", "Show keyboard keys")}
            </button>
          )}
          {(!touch || keys) && groups.map(({ g, list }) => (
            <section key={g} className="w-help__grp">
              <h3>{L(GROUP[g][0], GROUP[g][1])}</h3>
              <ul>
                {list.map((b) => (
                  <li key={b.id}>
                    <span className="w-help__keys">
                      {liveKeys(b).map((k) => (
                        <kbd key={k} className="w-kbd">
                          {k}
                        </kbd>
                      ))}
                    </span>
                    <span>{b.label[lang]}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {!touch && touchBlock}
          </Pager>
        </div>
        <footer className={`w-help__foot ${touch ? "is-touch" : ""}`}>{L("Nhấn ? hoặc F1 để mở / đóng · Esc để đóng", "Press ? or F1 to toggle · Esc to close")}</footer>
      </motion.div>
    </motion.div>
  );
}

// ───────────── Thẻ hướng dẫn ─────────────
const STEPS: { icon: typeof Keyboard; title: [string, string]; pc: [string, string]; touch: [string, string] }[] = [
  { icon: Gamepad2, title: ["Di chuyển", "Move"], pc: ["{key:move} để đi · giữ {key:dodge} để chạy · {key:jump} để nhảy", "{key:move} to walk · hold {key:dodge} to run · {key:jump} to jump"], touch: ["Kéo cần bên trái để đi · đẩy sát mép để chạy", "Drag the left stick to walk · push to the edge to run"] },
  { icon: MousePointer2, title: ["Nhìn quanh", "Look around"], pc: ["Bấm vào cảnh để khoá chuột rồi rê chuột · lăn chuột để lại gần · Esc nhả chuột", "Click the scene to lock the cursor, then move the mouse · wheel to zoom · Esc to free it"], touch: ["Vuốt nửa phải màn hình để xoay · chụm hai ngón để lại gần", "Swipe the right side to look · pinch to zoom"] },
  { icon: Hand, title: ["Tương tác", "Interact"], pc: ["Tới gần vật phát sáng / NPC rồi nhấn {key:interact}", "Walk up to glowing things / NPCs and press {key:interact}"], touch: ["Tới gần rồi chạm bong bóng bàn tay", "Walk up and tap the hand bubble"] },
  { icon: CircleHelp, title: ["Menu & phím tắt", "Menu & shortcuts"], pc: ["Nút ☰ góc phải: cài đặt, đồ hoạ, âm thanh · nhấn {key:help} để xem mọi phím", "☰ at the top right: settings, graphics, audio · press {key:help} for every key"], touch: ["Nút ☰ góc phải: cài đặt, đồ hoạ, âm thanh, phím & cử chỉ", "☰ at the top right: settings, graphics, audio, keys & gestures"] },
  { icon: Camera, title: ["Ngắm cảnh & chụp ảnh", "Sightseeing & photos"], pc: ["{key:labels} ẩn chữ trên đầu · {key:photo} chế độ chụp ảnh · {key:shot} lưu PNG", "{key:labels} hides overhead text · {key:photo} photo mode · {key:shot} saves a PNG"], touch: ["Nút chữ và nút máy ảnh trên thanh trên cùng", "The text and camera buttons in the top bar"] },
];
function Tutorial() {
  useKeyOf();
  const tut = usePrefs((s) => s.tut);
  const done = usePrefs((s) => s.tutDone);
  const guide = usePrefs((s) => s.guide);
  const loading = useTransit((s) => s.load !== "idle" || !!s.travelTo);
  // thẻ chương của khu vừa tới đang hiện → tạm ẩn (sau chuyến đi thẻ hướng dẫn đang mở dở từng hiện chồng lên thẻ chương)
  const chap = useTransit((s) => s.chap);
  const vi = useWorld((s) => s.lang === "vi");
  const overlay = useWorld((s) => s.overlay);
  const [touch, setTouch] = useState(false);
  useEffect(() => setTouch(window.matchMedia("(pointer: coarse)").matches), []);
  // lần đầu vào game (sau màn chờ): tự mở thẻ đầu
  useEffect(() => {
    if (!done && guide && tut < 0 && !loading) {
      // đợi thẻ chương của khu (AreaTitle .w-chap) tắt hẳn rồi mới hiện — hai thẻ cùng giữa màn hình chồng lên nhau
      let calm = 0;
      const id = window.setInterval(() => {
        calm = document.querySelector(".w-chap") ? 0 : calm + 1;
        if (calm < 3) return;
        window.clearInterval(id);
        if (usePrefs.getState().tut < 0 && !usePrefs.getState().tutDone) setPrefs({ tut: 0 });
      }, 500);
      return () => window.clearInterval(id);
    }
  }, [done, guide, tut, loading]);
  if (tut < 0 || loading || overlay || chap) return null;
  const st = STEPS[Math.min(tut, STEPS.length - 1)];
  const L = (p: [string, string]) => (vi ? p[0] : p[1]);
  const finish = () => setPrefs({ tut: -1, tutDone: true });
  const last = tut >= STEPS.length - 1;
  return (
    <AnimatePresence mode="wait">
      <motion.div key={tut} className="w-tut" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} role="dialog" aria-modal="false" data-nonmodal aria-label={L(st.title)}>
        <span className="w-tut__ico">
          <st.icon />
        </span>
        <span className="w-tut__txt">
          <b>
            {L(st.title)} <i>{tut + 1}/{STEPS.length}</i>
          </b>
          <span>{fillKeys(L(touch ? st.touch : st.pc))}</span>
        </span>
        <span className="w-tut__act">
          <button type="button" className="w-tut__skip" onClick={finish}>
            {vi ? "Bỏ qua" : "Skip"}
          </button>
          <button type="button" className="w-tut__next" onClick={() => (last ? finish() : setPrefs({ tut: tut + 1 }))}>
            {last ? (vi ? "Xong" : "Done") : vi ? "Tiếp" : "Next"}
          </button>
        </span>
        <span className="w-tut__dots">
          {STEPS.map((_, i) => (
            <i key={i} className={i === tut ? "is-on" : ""} />
          ))}
        </span>
      </motion.div>
    </AnimatePresence>
  );
}

// ───────────── Bảng hiệu năng ─────────────
function PerfOverlay() {
  const on = useGfx((s) => s.perf);
  const preset = useGfx((s) => s.preset);
  const quality = useWorld((s) => s.quality);
  const st = usePerfStats();
  if (!on) return null;
  const tris = st.tris >= 1e6 ? `${(st.tris / 1e6).toFixed(2)}M` : `${Math.round(st.tris / 1000)}k`;
  return (
    <div className="w-perf" aria-hidden>
      <b className={st.fps < 30 ? "is-low" : st.fps < 50 ? "is-mid" : ""}>{st.fps} FPS</b>
      <span>JS {st.cpuMs} ms</span>
      <span>
        {st.calls} draw · {tris} tri · {st.renders}× render
      </span>
      <span>
        {st.w}×{st.h} @ {st.dpr}× · {preset}/{quality}
      </span>
    </div>
  );
}

