"use client";
/**
 * Lớp tiện ích (ngoài Canvas, anh em của HUD):
 *  • phím tắt chung: L ẩn chữ trên đầu · P chế độ chụp ảnh · K chụp PNG · ? / F1 bảng phím · Esc thoát chế độ ảnh / bảng
 *  • lớp CSS trên .w-root: is-photo (ẩn mọi UI trừ canvas + thanh ảnh), no-guide (ẩn gợi ý), --ui (cỡ giao diện)
 *  • thanh chụp ảnh, bảng phím & cử chỉ, thẻ hướng dẫn 5 bước, bảng hiệu năng, bảng Cài đặt, thông báo ngắn
 */
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Aperture, Camera, CircleHelp, Download, Eye, Gamepad2, Hand, Keyboard, MousePointer2, Smartphone, Snowflake, X } from "lucide-react";
import { useWorld } from "../store";
import { useGfx } from "../gfx";
import { FX_FREEZE } from "../fx/fxClock";
import { KEYBINDS, TOUCH_GESTURES, keyOf, type BindGroup } from "@/lib/world/prefs";
import { setPhoto, setPrefs, toggleLabels, togglePhoto, usePrefs } from "./prefs";
import { requestShot, usePerfStats } from "./RenderTools";
import { SettingsSheet } from "./Settings";
import { useTransit } from "./transit";

// ───────────── Thông báo ngắn ─────────────
let pushToast: ((t: string) => void) | null = null;
export function qolToast(text: string) {
  pushToast?.(text);
}
function Toasts() {
  const [list, setList] = useState<{ id: number; text: string }[]>([]);
  useEffect(() => {
    let n = 0;
    pushToast = (text) => {
      const id = ++n;
      setList((l) => [...l.slice(-2), { id, text }]);
      window.setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), 1800);
    };
    return () => {
      pushToast = null;
    };
  }, []);
  return (
    <div className="w-qtoasts" aria-live="polite">
      <AnimatePresence>
        {list.map((t) => (
          <motion.div key={t.id} className="w-qtoast" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            {t.text}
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
  requestShot((ok) => qolToast(ok ? (vi ? "Đã lưu ảnh PNG" : "PNG saved") : vi ? "Không chụp được ảnh" : "Screenshot failed"));
}

/** Cả lớp: đặt trong .w-root, sau <Hud/> */
export function QolLayer({ rootRef, started }: { rootRef: React.RefObject<HTMLDivElement | null>; started: boolean }) {
  const photo = usePrefs((s) => s.photo);
  const help = usePrefs((s) => s.help);
  const settings = usePrefs((s) => s.settings);
  const scene = useWorld((s) => s.scene);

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
        qolToast(usePrefs.getState().hideLabels ? (vi ? "Đã ẩn chữ trên đầu (L)" : "Overhead text hidden (L)") : vi ? "Đã hiện chữ trên đầu (L)" : "Overhead text shown (L)");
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
          <button type="button" className="w-photo__btn" onClick={() => setPhoto(false)} aria-label={L("Thoát chế độ chụp ảnh", "Exit photo mode")} title={`${L("Thoát", "Exit")} (P / Esc)`}>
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
        <div className="w-help__body">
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
                      {b.keys.map((k) => (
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
        </div>
        <footer className={`w-help__foot ${touch ? "is-touch" : ""}`}>{L("Nhấn ? hoặc F1 để mở / đóng · Esc để đóng", "Press ? or F1 to toggle · Esc to close")}</footer>
      </motion.div>
    </motion.div>
  );
}

// ───────────── Thẻ hướng dẫn ─────────────
const STEPS: { icon: typeof Keyboard; title: [string, string]; pc: [string, string]; touch: [string, string] }[] = [
  { icon: Gamepad2, title: ["Di chuyển", "Move"], pc: ["W A S D để đi · giữ Shift để chạy · Space để nhảy", "W A S D to walk · hold Shift to run · Space to jump"], touch: ["Kéo cần bên trái để đi · đẩy sát mép để chạy", "Drag the left stick to walk · push to the edge to run"] },
  { icon: MousePointer2, title: ["Nhìn quanh", "Look around"], pc: ["Bấm vào cảnh để khoá chuột rồi rê chuột · lăn chuột để lại gần · Esc nhả chuột", "Click the scene to lock the cursor, then move the mouse · wheel to zoom · Esc to free it"], touch: ["Vuốt nửa phải màn hình để xoay · chụm hai ngón để lại gần", "Swipe the right side to look · pinch to zoom"] },
  { icon: Hand, title: ["Tương tác", "Interact"], pc: ["Tới gần vật phát sáng / NPC rồi nhấn F", "Walk up to glowing things / NPCs and press F"], touch: ["Tới gần rồi chạm bong bóng bàn tay", "Walk up and tap the hand bubble"] },
  { icon: CircleHelp, title: ["Menu & phím tắt", "Menu & shortcuts"], pc: ["Nút ☰ góc phải: cài đặt, đồ hoạ, âm thanh · nhấn ? để xem mọi phím", "☰ at the top right: settings, graphics, audio · press ? for every key"], touch: ["Nút ☰ góc phải: cài đặt, đồ hoạ, âm thanh, phím & cử chỉ", "☰ at the top right: settings, graphics, audio, keys & gestures"] },
  { icon: Camera, title: ["Ngắm cảnh & chụp ảnh", "Sightseeing & photos"], pc: ["L ẩn chữ trên đầu · P chế độ chụp ảnh · K lưu PNG", "L hides overhead text · P photo mode · K saves a PNG"], touch: ["Nút chữ và nút máy ảnh trên thanh trên cùng", "The text and camera buttons in the top bar"] },
];
function Tutorial() {
  const tut = usePrefs((s) => s.tut);
  const done = usePrefs((s) => s.tutDone);
  const guide = usePrefs((s) => s.guide);
  const loading = useTransit((s) => s.load !== "idle" || !!s.travelTo);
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
  if (tut < 0 || loading || overlay) return null;
  const st = STEPS[Math.min(tut, STEPS.length - 1)];
  const L = (p: [string, string]) => (vi ? p[0] : p[1]);
  const finish = () => setPrefs({ tut: -1, tutDone: true });
  const last = tut >= STEPS.length - 1;
  return (
    <AnimatePresence mode="wait">
      <motion.div key={tut} className="w-tut" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} role="dialog" aria-label={L(st.title)}>
        <span className="w-tut__ico">
          <st.icon />
        </span>
        <span className="w-tut__txt">
          <b>
            {L(st.title)} <i>{tut + 1}/{STEPS.length}</i>
          </b>
          <span>{L(touch ? st.touch : st.pc)}</span>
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

