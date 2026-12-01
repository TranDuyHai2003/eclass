"use client";
/**
 * Bảng tạm dừng kiểu game (thay menu trượt + bảng cài đặt cuộn dài): MỘT khung, thanh biểu tượng bên trái (màn dọc: trên cùng),
 * 7 trang — Menu · Hiển thị · Đồ hoạ · Hiệu ứng · Âm thanh · Điều khiển · Trợ năng. Mỗi trang VỪA màn hình không cần cuộn
 * ở 844×390 và 390×844: dòng gọn (nhãn ngắn + nút chọn / công tắc / thanh trượt), giải thích + chi phí GPU/CPU nằm sau nút (i).
 * Mọi thay đổi áp dụng ngay (zustand) và lưu localStorage: đồ hoạ → components/world/gfx.ts, còn lại → ui/prefs.ts.
 * Điều khiển có 3 trang con: Chung · Đổi phím (lib/world/keymap.ts) · Tay cầm (bảng nút, lib/world/gamepad.ts).
 */
import { createContext, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { Accessibility, BookOpen, Camera, Captions, CaptionsOff, Gamepad2, GraduationCap, Home, Info, Keyboard, LayoutGrid, LifeBuoy, Lightbulb, Monitor, MonitorCog, MousePointer2, Music, Music2, AudioLines, RotateCcw, Scaling, ScrollText, Sparkles, Users, Vibrate, Volume2, VolumeX, X, Zap, Move3d, Languages, Gauge, Cpu, Activity, Contact, Spline, MessageCircle, MessageSquare, Type, UserX, ShieldCheck, Smartphone, Sun, Factory, Waves, type LucideIcon } from "lucide-react";
import { useWorld } from "../store";
import { applyPreset, autoLowered, setGfx, useGfx, type Gfx } from "../gfx";
import { GFX_COST, PRESET_IDS, type PresetId } from "@/lib/world/gfxPresets";
import { LIMITS, keyOf, type FaceSpot, type FaceSrc } from "@/lib/world/prefs";
import { REBINDS, bindKey, bindLabel, codeLabel, resetKey } from "@/lib/world/keymap";
import { GLYPH, PAD_BINDS } from "@/lib/world/gamepad";
import { tr } from "@/lib/world/i18n";
import { PagedGrid } from "./Paged";
import { useKeyOf } from "../input/hints";
import { startKeyCapture, stopKeyCapture } from "../input/keyRemap";
import { usePad } from "../input/gamepad";
import "../input/input.css";
import { replayTutorial, setPhoto, setPrefs, toggleLabels, usePrefs, type SettingsTab } from "./prefs";
import { isSfxEnabled, setSfxEnabled } from "@/lib/world/sfx";
import { getVol, onAudioChange, setVol, soundOn } from "../audio/engine";
import { reduceMotion, setReduceMotion } from "../scene/siren/SirenGravity";
import { setSirenVolume, sirenVolume } from "../scene/siren/sirenSynth";
import { factoryVol, onFactoryVol, setFactoryVol } from "../factory/factoryAudio";
import { dayMode, onDayMode, setDayMode, type DayMode } from "../factory/factoryDay";
import { NameField } from "./NameField";
import { FacePhotoReports, FacePhotoRow } from "./FacePhotoPanel";
import { useFacePhoto } from "../player/faceConfig";
import { Credit } from "./Credit";
import { setChatOn, unmuteAll, useSocial } from "../chat/social";
import type { Lang } from "@/lib/world/i18n";

type Tr = (vi: string, en: string) => string;
function useL(): Tr {
  const vi = useWorld((s) => s.lang === "vi");
  return (a, b) => (vi ? a : b);
}

const TABS: { id: SettingsTab; icon: LucideIcon; vi: string; en: string }[] = [
  { id: "menu", icon: LayoutGrid, vi: "Menu", en: "Menu" },
  { id: "display", icon: Monitor, vi: "Hiển thị", en: "Display" },
  { id: "graphics", icon: MonitorCog, vi: "Đồ hoạ", en: "Graphics" },
  { id: "effects", icon: Sparkles, vi: "Hiệu ứng", en: "Effects" },
  { id: "audio", icon: Volume2, vi: "Âm thanh", en: "Audio" },
  { id: "controls", icon: Gamepad2, vi: "Điều khiển", en: "Controls" },
  { id: "social", icon: MessageCircle, vi: "Chat", en: "Chat" },
  { id: "access", icon: Accessibility, vi: "Trợ năng", en: "Access" },
];

/** Bảng (đặt trong QolLayer); mở bằng setPrefs({ settings: tab }) */
export function SettingsSheet() {
  const tab = usePrefs((s) => s.settings);
  const L = useL();
  // gợi ý phím (kbd) vẽ lại khi đổi phím / đổi thiết bị
  useKeyOf();
  const [info, setInfo] = useState<string | null>(null);
  const [ctl, setCtl] = useState<CtlView>("gen");
  const close = () => setPrefs({ settings: null });
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && setPrefs({ settings: null });
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  useEffect(() => setInfo(null), [tab]);
  if (!tab) return null;
  const cur = TABS.find((t) => t.id === tab) ?? TABS[0];
  return (
    <motion.div className="w-set-wrap pointer-events-auto" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={close}>
      <motion.section className="w-set" initial={{ scale: 0.97, y: 8 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.98, y: 6 }} transition={{ type: "spring", stiffness: 420, damping: 34 }} onClick={(e) => (e.stopPropagation(), setInfo(null))} role="dialog" aria-label={L("Menu & cài đặt", "Menu & settings")}>
        <nav className="w-set__rail" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? "is-on" : ""} onClick={() => setPrefs({ settings: t.id })}>
              <t.icon />
              <span>{L(t.vi, t.en)}</span>
            </button>
          ))}
        </nav>
        <div className="w-set__main">
          <header className="w-set__head">
            <b>{L(cur.vi, cur.en)}</b>
            <button type="button" className="w-set__x" aria-label={L("Đóng", "Close")} onClick={close}>
              <X />
            </button>
          </header>
          <InfoCtx.Provider value={{ info, setInfo }}>
            <div className={`w-set__body w-set__body--${tab} ${tab === "controls" && ctl !== "gen" ? "w-set__body--ctlsub" : ""}`} key={tab}>
              {tab === "menu" && <MenuTab L={L} />}
              {tab === "display" && <DisplayTab L={L} />}
              {tab === "graphics" && <GraphicsTab L={L} />}
              {tab === "effects" && <EffectsTab L={L} />}
              {tab === "audio" && <AudioTab L={L} />}
              {tab === "controls" && <ControlsTab L={L} view={ctl} setView={setCtl} />}
              {tab === "social" && <SocialTab L={L} />}
              {tab === "access" && <AccessTab L={L} />}
            </div>
          </InfoCtx.Provider>
        </div>
      </motion.section>
    </motion.div>
  );
}

// ───────────── Khối dựng (dòng gọn) ─────────────
const InfoCtx = createContext<{ info: string | null; setInfo: (v: string | null) => void }>({ info: null, setInfo: () => {} });

/** Vạch chi phí 1–3 (màu theo mức nặng) — chi tiết GPU / CPU trong (i) */
function CostBar({ k }: { k?: keyof Gfx }) {
  const c = k ? GFX_COST[k] : undefined;
  if (!c) return null;
  const lv = Math.max(c.gpu, c.cpu);
  if (!lv) return null;
  return (
    <span className={`w-c__cost is-${lv}`} aria-hidden>
      <i />
      <i />
      <i />
    </span>
  );
}
function costText(L: Tr, k?: keyof Gfx) {
  const c = k ? GFX_COST[k] : undefined;
  if (!c) return "";
  const w = (n: number) => [L("không", "none"), L("nhẹ", "light"), L("vừa", "medium"), L("nặng", "heavy")][n];
  return `GPU ${w(c.gpu)} · CPU ${w(c.cpu)}`;
}
/** Nhãn dòng: biểu tượng + chữ ngắn + vạch chi phí + nút (i) mở giải thích */
function Lab({ id, icon: Icon, label, tip, cost, L, kbd }: { id: string; icon?: LucideIcon; label: string; tip?: string; cost?: keyof Gfx; L: Tr; kbd?: string }) {
  const { info, setInfo } = useContext(InfoCtx);
  const body = [tip, costText(L, cost)].filter(Boolean).join(" — ");
  // nửa dưới màn hình → bong bóng mở lên trên (khung không cuộn, không bị cắt)
  const open = info === id || info === id + "^";
  return (
    <span className="w-c__lab">
      {Icon && <Icon className="w-c__ico" />}
      <span className="w-c__txt">{label}</span>
      {kbd && <kbd className="w-kbd">{kbd}</kbd>}
      <CostBar k={cost} />
      {body && (
        <button
          type="button"
          className={`w-c__i ${open ? "is-on" : ""}`}
          aria-label={L("Giải thích", "Explain")}
          onClick={(e) => {
            e.stopPropagation();
            const up = e.currentTarget.getBoundingClientRect().top > window.innerHeight * 0.55;
            setInfo(open ? null : up ? id + "^" : id);
          }}
        >
          <Info />
        </button>
      )}
      {open && body && (
        <span className={`w-c__tip ${info === id + "^" ? "is-up" : ""}`} role="tooltip" onClick={(e) => (e.stopPropagation(), setInfo(null))}>
          {body}
        </span>
      )}
    </span>
  );
}
type Common = { id: string; icon?: LucideIcon; label: string; tip?: string; cost?: keyof Gfx; L: Tr; full?: boolean; kbd?: string };
function Sw({ on, onClick, ...p }: Common & { on: boolean; onClick: () => void }) {
  return (
    <div className={`w-c ${p.full ? "w-c--full" : ""}`}>
      <Lab {...p} />
      <button type="button" role="switch" aria-checked={on} aria-label={p.label} className={`w-switch ${on ? "is-on" : ""}`} onClick={onClick} />
    </div>
  );
}
function Seg<T extends string | number>({ value, options, onPick, ...p }: Common & { value: T; options: { v: T; label: string }[]; onPick: (v: T) => void }) {
  return (
    <div className={`w-c ${p.full ? "w-c--full" : ""}`}>
      <Lab {...p} />
      <span className="w-c__seg" role="radiogroup" aria-label={p.label}>
        {options.map((o) => (
          <button key={String(o.v)} type="button" role="radio" aria-checked={value === o.v} className={value === o.v ? "is-on" : ""} onClick={() => onPick(o.v)}>
            {o.label}
          </button>
        ))}
      </span>
    </div>
  );
}
function Sl({ value, min, max, step, fmt, onChange, ...p }: Common & { value: number; min: number; max: number; step: number; fmt: (v: number) => string; onChange: (v: number) => void }) {
  return (
    <div className={`w-c ${p.full ? "w-c--full" : ""}`}>
      <Lab {...p} />
      <span className="w-c__range">
        <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={p.label} />
        <b>{fmt(value)}</b>
      </span>
    </div>
  );
}
function Act({ icon: Icon, label, onClick, kbd, on }: { icon: LucideIcon; label: string; onClick: () => void; kbd?: string; on?: boolean }) {
  return (
    <button type="button" className={`w-tile ${on ? "is-on" : ""}`} onClick={onClick}>
      <Icon />
      <span>{label}</span>
      {kbd && <kbd className="w-kbd">{kbd}</kbd>}
    </button>
  );
}

// ───────────── Menu ─────────────
function MenuTab({ L }: { L: Tr }) {
  const creatures = useWorld((s) => s.state.creatures);
  const labelsOff = usePrefs((s) => s.hideLabels);
  const go = (fn: () => void) => () => (setPrefs({ settings: null }), fn());
  return (
    <>
      <div className="w-tiles">
        <Link href="/home" className="w-tile">
          <Home />
          <span>{L("Trang chủ", "Home")}</span>
        </Link>
        <Act icon={BookOpen} label={L("Thư khố", "Archive")} kbd={keyOf("archive")} onClick={go(() => window.dispatchEvent(new Event("world:archive")))} />
        <Act icon={ScrollText} label={L("Sổ tay", "Guidebook")} onClick={go(() => useWorld.setState({ overlay: "guide" }))} />
        <Act icon={Users} label={L("Nhân vật", "Characters")} onClick={go(() => useWorld.setState({ overlay: "characters" }))} />
        <Act icon={labelsOff ? CaptionsOff : Captions} on={labelsOff} label={labelsOff ? L("Hiện chữ", "Show text") : L("Ẩn chữ", "Hide text")} kbd={keyOf("labels")} onClick={toggleLabels} />
        <Act icon={Camera} label={L("Chụp ảnh", "Photo")} kbd={keyOf("photo")} onClick={() => setPhoto(true)} />
        <Act icon={Keyboard} label={L("Phím & cử chỉ", "Controls")} kbd={keyOf("help")} onClick={() => setPrefs({ settings: null, help: true })} />
        <Act icon={GraduationCap} label={L("Hướng dẫn", "Tutorial")} onClick={replayTutorial} />
        <Act icon={LifeBuoy} label={L("Kẹt? Về chỗ an toàn", "Stuck? Respawn")} onClick={go(() => window.dispatchEvent(new Event("world:unstuck")))} />
        <Act icon={MonitorCog} label={L("Đồ hoạ", "Graphics")} onClick={() => setPrefs({ settings: "graphics" })} />
      </div>
      {creatures.length > 0 && (
        <div className="w-beasts" title={L("Sinh vật", "Bestiary")}>
          <BookOpen />
          {creatures.map((c) => (
            <i key={c.kc} title={c.state === "wild" ? "?" : `${c.creature} — ${c.name}`} className={c.state === "feral" ? "is-feral" : ""} style={{ background: c.state === "wild" ? "rgba(30,27,75,.6)" : `radial-gradient(circle at 35% 35%, #fff, ${c.color})`, opacity: c.state === "fading" ? 0.6 : 1 }} />
          ))}
        </div>
      )}
      <Credit className="w-set__credit" />
    </>
  );
}

// ───────────── Hiển thị ─────────────
function DisplayTab({ L }: { L: Tr }) {
  const lang = useWorld((s) => s.lang);
  const p = usePrefs();
  const photoOn = useFacePhoto((s) => s.enabled);
  const setLang = (l: Lang) => {
    useWorld.setState({ lang: l });
    try {
      localStorage.setItem("world.lang", l);
    } catch {}
  };
  return (
    <>
      <Seg id="lang" L={L} icon={Languages} label={L("Ngôn ngữ", "Language")} value={lang} options={[{ v: "vi", label: "VI" }, { v: "en", label: "EN" }]} onPick={(v) => setLang(v as Lang)} />
      <Sw id="labels" L={L} icon={Captions} label={L("Ẩn chữ trên đầu", "Hide overhead text")} kbd={keyOf("labels")} tip={L(`Tên, biển trạm, nhãn công thức. Lời nhắc ${keyOf("interact")} vẫn hiện khi đứng gần.`, `Names, signs, formula tags. The ${keyOf("interact")} prompt still shows up close.`)} on={p.hideLabels} onClick={toggleLabels} />
      <Sw id="guide" L={L} icon={Lightbulb} label={L("Hiện hướng dẫn", "Show hints")} tip={L("Phím trên nút, gợi ý điều khiển, thẻ hướng dẫn, mục tiêu chi tiết.", "Key caps, control hints, tutorial cards, detailed goals.")} on={p.guide} onClick={() => setPrefs(p.guide ? { guide: false, tut: -1 } : { guide: true })} />
      <Sl id="ui" L={L} icon={Scaling} label={L("Cỡ giao diện", "UI size")} value={p.uiScale} min={LIMITS.uiScale[0]} max={LIMITS.uiScale[1]} step={0.05} fmt={(v) => `${Math.round(v * 100)}%`} onChange={(v) => setPrefs({ uiScale: v })} />
      <Sl id="fov" L={L} icon={Move3d} label={L("Góc nhìn", "Field of view")} tip={L("Rộng hơn = thấy nhiều hơn, vật nhỏ lại.", "Wider = see more, things look smaller.")} value={p.fov} min={LIMITS.fov[0]} max={LIMITS.fov[1]} step={1} fmt={(v) => `${v}°`} onChange={(v) => setPrefs({ fov: v })} />
      {/* thẻ mặt: nhân vật chibi của mình dán lên nhân vật 3D (components/world/player/FacePlate.tsx) */}
      <Seg<FaceSpot> id="face" L={L} icon={Contact} label={L("Thẻ mặt", "Face card")} tip={L("Dán nhân vật chibi của em lên nhân vật 3D: che mặt kiểu mặt nạ giấy, trước ngực hoặc trên đầu. Ẩn khi ẩn chữ trên đầu.", "Show your chibi on your 3D character: as a paper mask, on the chest or above the head. Hidden with overhead text.")} value={p.face} options={[{ v: "off", label: L("Tắt", "Off") }, { v: "mask", label: L("Mặt", "Face") }, { v: "chest", label: L("Ngực", "Chest") }, { v: "above", label: L("Đầu", "Head") }]} onPick={(v) => setPrefs({ face: v })} />
      <Sw id="facePhoto" L={L} icon={Camera} label={L("Thẻ mặt khi chụp ảnh", "Face card in photos")} on={p.facePhoto} onClick={() => setPrefs({ facePhoto: !p.facePhoto })} />
      <Sw id="faceOthers" L={L} icon={Users} label={L("Thẻ mặt của người khác", "Other players' face cards")} tip={L("Nhân vật chibi vẽ sẵn của các bạn; ảnh tự tải chỉ hiện khi đã được thầy cô duyệt.", "Their pre-drawn chibi characters; uploaded photos only after a teacher approves them.")} on={p.faceOthers} onClick={() => setPrefs({ faceOthers: !p.faceOthers })} />
      {/* ảnh thẻ mặt tự tải (CDN 99, có duyệt) — docs/ai-reviews/cdn-assets/PLAN.md */}
      {photoOn && <Seg<FaceSrc> id="faceSrc" L={L} icon={Contact} label={L("Thẻ mặt hiện", "Face card shows")} tip={L("Ảnh của em: chỉ em thấy cho tới khi thầy cô duyệt; trước đó bạn bè thấy nhân vật chibi.", "Your photo: only you see it until a teacher approves; others see your chibi until then.")} value={p.faceSrc} options={[{ v: "chibi", label: "Chibi" }, { v: "photo", label: L("Ảnh của em", "My photo") }]} onPick={(v) => setPrefs({ faceSrc: v, ...(p.face === "off" ? { face: "mask" } : {}) })} />}
      {photoOn && <Sw id="faceOthersImg" L={L} icon={Users} label={L("Ảnh tự tải của người khác", "Others' uploaded photos")} tip={L("Tắt: luôn thấy nhân vật chibi của các bạn thay cho ảnh.", "Off: always see their chibi instead of photos.")} on={p.faceOthersImg} onClick={() => setPrefs({ faceOthersImg: !p.faceOthersImg })} />}
      <FacePhotoRow L={L} />
      {photoOn && <FacePhotoReports L={L} />}
      <div className="w-c w-c--name">
        <NameField />
      </div>
    </>
  );
}

// ───────────── Đồ hoạ ─────────────
const PRESET_LABEL: Record<PresetId, [string, string]> = { low: ["Thấp", "Low"], medium: ["Vừa", "Med"], high: ["Cao", "High"], ultra: ["Siêu", "Ultra"], sota: ["Đỉnh", "SOTA"] };
const PRESET_NOTE: Record<PresetId, [string, string]> = {
  low: ["Điện thoại / máy yếu: hậu kỳ nhẹ, độ phân giải 75%.", "Phones / weak PCs: light post, 75% resolution."],
  medium: ["Laptop phổ thông (Iris Xe): SMAA + quầng sáng.", "Typical laptops (Iris Xe): SMAA + bloom."],
  high: ["Thêm phản chiếu, hiệu ứng dày, độ phân giải đầy đủ.", "Adds reflections, dense effects, full resolution."],
  ultra: ["Thêm AO, bóng đổ, tia sáng, xoá phông, siêu lấy mẫu 1,5×. Cần card rời.", "Adds AO, shadows, god rays, DOF, 1.5× supersampling. Needs a discrete GPU."],
  sota: ["Tốt nhất: AO cao, bóng mềm, MSAA + SMAA, AgX, tầm xa. Card mạnh.", "Best stack: high AO, soft shadows, MSAA + SMAA, AgX, far view. Strong GPUs."],
};
function GraphicsTab({ L }: { L: Tr }) {
  const g = useGfx();
  const lowered = autoLowered();
  const aa = g.msaa ? "msaa" : g.aa ? "smaa" : "off";
  const note = g.preset === "custom" ? L("Đang dùng tuỳ chỉnh riêng.", "Custom settings.") : L(...PRESET_NOTE[g.preset]);
  return (
    <>
      <Seg
        id="preset"
        full
        L={L}
        icon={Gauge}
        label={lowered ? L("Mức · đang tạm hạ", "Preset · auto-lowered") : L("Mức chất lượng", "Quality")}
        tip={lowered ? L("FPS thấp kéo dài nên máy tạm hạ. Tắt “Tự chỉnh” để giữ nguyên.", "Sustained low FPS lowered it. Turn off “Auto” to keep yours.") : note}
        value={g.preset as PresetId}
        options={PRESET_IDS.map((id) => ({ v: id, label: L(...PRESET_LABEL[id]) }))}
        onPick={(v) => applyPreset(v)}
      />
      <Sl id="scale" L={L} label={L("Độ phân giải", "Resolution")} tip={L("Giảm cái này trước nếu máy chậm.", "Lower this first if it's slow.")} cost="scale" value={Math.round(g.scale * 100)} min={50} max={100} step={5} fmt={(v) => `${v}%`} onChange={(v) => setGfx({ scale: v / 100 })} />
      <Seg id="dpr" L={L} label={L("Trần DPR", "DPR cap")} tip={L("Màn hình nét cao: 2× rất nặng.", "High-DPI screens: 2× is heavy.")} cost="dprCap" value={g.dprCap} options={[{ v: 0, label: L("Tự", "Auto") }, { v: 1, label: "1×" }, { v: 1.5, label: "1,5" }, { v: 2, label: "2×" }]} onPick={(v) => setGfx({ dprCap: v })} />
      <Seg id="aa" L={L} label={L("Khử răng cưa", "Anti-alias")} tip={L("MSAA 4×: mép hình học sắc nhất (kèm SMAA).", "MSAA 4×: sharpest edges (plus SMAA).")} cost={g.msaa ? "msaa" : "aa"} value={aa} options={[{ v: "off", label: L("Tắt", "Off") }, { v: "smaa", label: "SMAA" }, { v: "msaa", label: "MSAA" }]} onPick={(v) => setGfx(v === "off" ? { aa: false, msaa: false } : v === "smaa" ? { aa: true, msaa: false } : { aa: true, msaa: true })} />
      <Seg id="view" L={L} label={L("Tầm nhìn", "View distance")} tip={L("Vùng Kỳ quan: số khối quanh mình.", "Wonder Expanse: chunks around you.")} cost="view" value={g.view} options={[{ v: 0, label: L("Tự", "Auto") }, { v: 1, label: L("Gần", "Near") }, { v: 2, label: L("Vừa", "Mid") }, { v: 3, label: L("Xa", "Far") }]} onPick={(v) => setGfx({ view: v })} />
      <Seg id="vfx" L={L} label={L("Hạt hiệu ứng", "Particles")} cost="vfx" value={g.vfx} options={[{ v: 0, label: L("Ít", "Low") }, { v: 1, label: L("Vừa", "Mid") }, { v: 2, label: L("Nhiều", "High") }]} onPick={(v) => setGfx({ vfx: v })} />
      <Seg id="cap" L={L} icon={Zap} label={L("Giới hạn FPS", "FPS cap")} tip={L("30: mát máy, đỡ tốn pin.", "30: cooler, saves battery.")} value={g.fpsCap} options={[{ v: 30, label: "30" }, { v: 60, label: "60" }, { v: 0, label: "∞" }]} onPick={(v) => setGfx({ fpsCap: v })} />
      <Sw id="auto" L={L} icon={Cpu} label={L("Tự chỉnh chất lượng", "Auto quality")} tip={L("FPS thấp lâu: hạ độ phân giải rồi hạ mức; máy khoẻ lại thì nâng.", "Low FPS for long: lower resolution, then preset; raises back later.")} on={g.autoQ} onClick={() => setGfx({ autoQ: !g.autoQ })} />
      <Sw id="fps" L={L} icon={Activity} label={L("Hiện FPS", "Show FPS")} on={g.fps} onClick={() => setGfx({ fps: !g.fps })} />
      <Sw id="perf" L={L} icon={Gauge} label={L("Bảng hiệu năng", "Perf overlay")} tip={L("ms / khung, lệnh vẽ, tam giác, DPR.", "ms / frame, draw calls, triangles, DPR.")} on={g.perf} onClick={() => setGfx({ perf: !g.perf })} />
    </>
  );
}

// ───────────── Hiệu ứng ─────────────
function EffectsTab({ L }: { L: Tr }) {
  const g = useGfx();
  const sh = !g.shadows ? 0 : g.shadowHq ? 2 : 1;
  const ao = !g.ao ? 0 : g.aoHq ? 2 : 1;
  const factory = useWorld((s) => s.scene === "factory");
  const [dn, setDn] = useState<DayMode>("cycle");
  useEffect(() => {
    const read = () => setDn(dayMode());
    read();
    return onDayMode(read);
  }, []);
  return (
    <>
      {factory && (
        <Seg
          id="daynight"
          L={L}
          icon={Sun}
          label={L("Ngày – đêm", "Day / night")}
          tip={L("Chu kỳ chậm (18 phút) hoặc theo giờ máy. Đêm: đèn máy, đèn băng, cửa sổ sáng; trạng thái máy vẫn rõ.", "Slow cycle (18 min) or your clock. Night: machine, belt and window lights glow; machine status stays clear.")}
          value={dn}
          options={[
            { v: "cycle" as DayMode, label: L("Chu kỳ", "Cycle") },
            { v: "clock" as DayMode, label: L("Giờ thật", "Clock") },
            { v: "off" as DayMode, label: L("Tắt", "Off") },
          ]}
          onPick={(v) => setDayMode(v)}
        />
      )}
      <Seg id="sh" L={L} label={L("Bóng đổ", "Shadows")} tip={L("Hư Không / sân Bất Khả (siêu thực). Cao = 2048² mềm.", "Paradox Void / Impossible court (hyper-real). High = soft 2048².")} cost={sh === 2 ? "shadowHq" : "shadows"} value={sh} options={[{ v: 0, label: L("Tắt", "Off") }, { v: 1, label: L("Thấp", "Low") }, { v: 2, label: L("Cao", "High") }]} onPick={(v) => setGfx({ shadows: v > 0, shadowHq: v === 2 })} />
      <Seg id="ao" L={L} label={L("Che khuất (AO)", "Ambient occl.")} tip={L("N8AO: góc, khe tối tự nhiên. Rất nặng trên GPU tích hợp.", "N8AO contact shadows. Very heavy on integrated GPUs.")} cost={ao === 2 ? "aoHq" : "ao"} value={ao} options={[{ v: 0, label: L("Tắt", "Off") }, { v: 1, label: L("Nhanh", "Fast") }, { v: 2, label: L("Đẹp", "Best") }]} onPick={(v) => setGfx({ ao: v > 0, aoHq: v === 2 })} />
      <Sw id="bloom" L={L} label={L("Quầng sáng", "Bloom")} cost="bloom" on={g.bloom} onClick={() => setGfx({ bloom: !g.bloom })} />
      <Sw id="refl" L={L} label={L("Phản chiếu", "Reflections")} tip={L("Mặt hồ, sàn gương: vẽ cảnh thêm một lần.", "Water, mirror floor: renders the scene again.")} cost="reflections" on={g.reflections} onClick={() => setGfx({ reflections: !g.reflections })} />
      <Sw id="rays" L={L} label={L("Tia sáng thể tích", "God rays")} tip={L("Tia từ hố đen (siêu thực).", "Rays from the black hole (hyper-real).")} cost="godrays" on={g.godrays} onClick={() => setGfx({ godrays: !g.godrays })} />
      <Sw id="ink" L={L} label={L("Viền mực", "Ink outlines")} cost="ink" on={g.ink} onClick={() => setGfx({ ink: !g.ink })} />
      <Seg id="tone" L={L} label={L("Tông màu", "Tone map")} tip={L("Hoạt hình (Neutral) hay điện ảnh (AgX).", "Anime (Neutral) or filmic (AgX).")} value={g.tone} options={[{ v: "neutral", label: L("Hoạt hình", "Anime") }, { v: "agx", label: "AgX" }]} onPick={(v) => setGfx({ tone: v })} />
      <Sw id="dof" L={L} label={L("Xoá phông", "Depth of field")} cost="dof" on={g.dof} onClick={() => setGfx({ dof: !g.dof })} />
      <Sw id="grain" L={L} label={L("Hạt phim", "Film grain")} tip={L("Siêu thực, Thư khố.", "Hyper-real, Archive.")} on={g.grain} onClick={() => setGfx({ grain: !g.grain })} />
    </>
  );
}

// ───────────── Âm thanh ─────────────
function AudioTab({ L }: { L: Tr }) {
  const scene = useWorld((s) => s.scene);
  const [st, setSt] = useState({ sound: true, on: true, music: 0.55, sfx: 0.85, maze: 0.8, fac: 0.8, facAmb: 0.7 });
  useEffect(() => {
    const read = () => setSt({ sound: isSfxEnabled(), on: soundOn(), music: getVol("music"), sfx: getVol("sfx"), maze: sirenVolume(), fac: factoryVol("sfx"), facAmb: factoryVol("amb") });
    read();
    const off1 = onAudioChange(read);
    const off2 = onFactoryVol(read);
    return () => {
      off1();
      off2();
    };
  }, []);
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  return (
    <>
      <Sw id="snd" L={L} icon={st.sound ? Volume2 : VolumeX} label={L("Âm thanh", "Sound")} tip={L("Tự tạm dừng khi chuyển tab / ứng dụng.", "Pauses when you switch tabs / apps.")} on={st.sound} onClick={() => (setSfxEnabled(!st.sound), setSt({ ...st, sound: !st.sound }))} />
      <Sl id="music" L={L} icon={Music2} label={L("Nhạc nền", "Music")} value={st.music} min={0} max={1} step={0.05} fmt={pct} onChange={(v) => (setVol("music", v), setSt({ ...st, music: v }))} />
      <Sl id="sfx" L={L} icon={AudioLines} label={L("Hiệu ứng", "Effects")} value={st.sfx} min={0} max={1} step={0.05} fmt={pct} onChange={(v) => (setVol("sfx", v), setSt({ ...st, sfx: v }))} />
      {scene === "siren" && <Sl id="maze" L={L} icon={Music} label={L("Mê cung", "Labyrinth")} value={st.maze} min={0} max={1} step={0.05} fmt={pct} onChange={(v) => (setSirenVolume(v), setSt({ ...st, maze: v }))} />}
      {scene === "factory" && (
        <>
          <Sl id="fac" L={L} icon={Factory} label={L("Nhà máy", "Factory")} tip={L("Tiếng đặt / gỡ / xoay, máy xong mẻ, bến nhận, kẹt, đạt sao. 0% = tắt.", "Place / remove / rotate, crafts, docks, jams, stars. 0% = off.")} value={st.fac} min={0} max={1} step={0.05} fmt={pct} onChange={(v) => (setFactoryVol("sfx", v), setSt({ ...st, fac: v }))} />
          <Sl id="facAmb" L={L} icon={Waves} label={L("Tiếng nền", "Ambience")} tip={L("Biển, gió, tiếng máy chạy, băng chuyền. 0% = tắt.", "Sea, wind, running machines, belts. 0% = off.")} value={st.facAmb} min={0} max={1} step={0.05} fmt={pct} onChange={(v) => (setFactoryVol("amb", v), setSt({ ...st, facAmb: v }))} />
        </>
      )}
    </>
  );
}

// ───────────── Điều khiển ─────────────
type CtlView = "gen" | "keys" | "pad";
function ControlsTab({ L, view, setView }: { L: Tr; view: CtlView; setView: (v: CtlView) => void }) {
  const p = usePrefs();
  const pad = usePad((s) => s.connected);
  const views = (
    <Seg<CtlView>
      id="ctlView"
      full
      L={L}
      icon={Gamepad2}
      label={L("Điều khiển", "Controls")}
      value={view}
      options={[
        { v: "gen", label: L("Chung", "General") },
        { v: "keys", label: L("Đổi phím", "Keys") },
        { v: "pad", label: pad ? L("Tay cầm ●", "Gamepad ●") : L("Tay cầm", "Gamepad") },
      ]}
      onPick={setView}
    />
  );
  if (view !== "gen")
    return (
      <>
        {views}
        {view === "keys" ? <KeysView L={L} /> : <PadView L={L} />}
      </>
    );
  return (
    <>
      {views}
      <Sl id="sens" L={L} icon={MousePointer2} label={L("Độ nhạy", "Sensitivity")} tip={L("Chuột, vuốt và cần phải tay cầm.", "Mouse, swipe and the gamepad right stick.")} value={p.sens} min={LIMITS.sens[0]} max={LIMITS.sens[1]} step={0.05} fmt={(v) => `${v.toFixed(1)}×`} onChange={(v) => setPrefs({ sens: v })} />
      <Sw id="inv" L={L} icon={RotateCcw} label={L("Đảo trục dọc", "Invert Y")} tip={L("Chuột, vuốt và tay cầm.", "Mouse, swipe and gamepad.")} on={p.invertY} onClick={() => setPrefs({ invertY: !p.invertY })} />
      <Sw id="ropeHud" L={L} icon={Spline} label={L("Bảng đo tơ nhện", "Web-swing meter")} kbd={keyOf("grapple")} tip={L("Khi đu: độ dài dây L, chu kỳ T = 2π√(L/g), vận tốc đáy v = √(2gh) so với đo được, và thử thách.", "While swinging: rope length L, period T = 2π√(L/g), bottom speed v = √(2gh) vs measured, plus challenges.")} on={p.ropeHud} onClick={() => setPrefs({ ropeHud: !p.ropeHud })} />
      <div className="w-tiles w-tiles--row">
        <Act icon={Keyboard} label={L("Phím & cử chỉ", "Keys & touch")} kbd={keyOf("help")} onClick={() => setPrefs({ settings: null, help: true })} />
        <Act icon={GraduationCap} label={L("Xem lại hướng dẫn", "Replay tutorial")} onClick={replayTutorial} />
        <Act icon={LifeBuoy} label={L("Kẹt? Về chỗ an toàn", "Stuck? Respawn")} onClick={() => (setPrefs({ settings: null }), window.dispatchEvent(new Event("world:unstuck")))} />
      </div>
    </>
  );
}

/** Đổi phím: bấm ô phím → "nhấn phím mới…" (phím kế tiếp bị nuốt, Esc huỷ); phím đang thuộc hành động khác → đổi chỗ */
function KeysView({ L }: { L: Tr }) {
  const lang = useWorld((s) => s.lang);
  const keys = usePrefs((s) => s.keys);
  const [cap, setCap] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; warn?: boolean } | null>(null);
  // rời trang (đóng bảng, đổi thẻ) khi đang chờ phím → huỷ chờ
  useEffect(() => () => stopKeyCapture(), []);
  const name = (id: string) => {
    const r = REBINDS.find((x) => x.id === id);
    return r ? tr(lang, r.label) : id;
  };
  const begin = (id: string) => {
    if (cap === id) {
      stopKeyCapture();
      setCap(null);
      setMsg(null);
      return;
    }
    setCap(id);
    setMsg({ text: L(`${name(id)}: nhấn phím mới… (Esc: huỷ)`, `${name(id)}: press a new key… (Esc: cancel)`) });
    startKeyCapture((code) => {
      setCap(null);
      if (!code) return setMsg(null);
      const r = bindKey(usePrefs.getState().keys, id, code);
      if (r.error) return setMsg({ warn: true, text: L(`${codeLabel(code)} là phím dành riêng (Esc, F1, ?, mũi tên, Tab, 1–9)`, `${codeLabel(code)} is reserved (Esc, F1, ?, arrows, Tab, 1–9)`) });
      setPrefs({ keys: r.binds });
      const k = bindLabel(r.binds, id);
      if (!r.swapped) return setMsg({ text: `${name(id)} = ${k}` });
      const k2 = bindLabel(r.binds, r.swapped);
      setMsg({ warn: true, text: L(`${k} đang là ${name(r.swapped)} → đổi chỗ: ${name(id)} ${k} · ${name(r.swapped)} ${k2}`, `${k} was ${name(r.swapped)} → swapped: ${name(id)} ${k} · ${name(r.swapped)} ${k2}`) });
    });
  };
  const reset = (id: string) => {
    const r = resetKey(usePrefs.getState().keys, id);
    setPrefs({ keys: r.binds });
    setMsg(r.swapped ? { warn: true, text: `${name(id)} ${bindLabel(r.binds, id)} · ${name(r.swapped)} ${bindLabel(r.binds, r.swapped)}` } : { text: `${name(id)} = ${bindLabel(r.binds, id)}` });
  };
  const resetAll = () => {
    stopKeyCapture();
    setCap(null);
    setPrefs({ keys: {} });
    setMsg({ text: L("Đã về phím mặc định", "All keys reset to default") });
  };
  return (
    <>
      <div className="w-ctl__bar">
        <span className={`w-ctl__msg ${msg?.warn ? "is-warn" : ""}`} aria-live="polite">
          {msg?.text ?? L("Bấm ô phím để đổi · phím đã dùng sẽ đổi chỗ", "Click a key to change it · a taken key swaps places")}
        </span>
        <button type="button" className="w-ctl__btn" disabled={!Object.keys(keys).length} onClick={resetAll}>
          <RotateCcw />
          {L("Mặc định hết", "Reset all")}
        </button>
      </div>
      <div className="w-ctl__grid">
        <PagedGrid
          items={REBINDS}
          min={190}
          rowH={36}
          gap={6}
          render={(r) => {
            const on = cap === r.id;
            const moved = keys[r.id] !== undefined;
            const k = bindLabel(keys, r.id);
            return (
              // đang chờ phím: Esc huỷ gán phím chứ không đóng Cài đặt (ui/escStack.ts; input/keyRemap.ts cũng nuốt Esc trước)
              <div key={r.id} className={`w-kb ${on ? "is-cap" : ""}`} data-esc-own={on ? "capture" : undefined}>
                <span className="w-kb__lab">{tr(lang, r.label)}</span>
                <button type="button" className={`w-kb__key ${moved ? "is-mod" : ""}`} aria-label={`${tr(lang, r.label)}: ${k} — ${L("đổi phím", "change key")}`} onClick={() => begin(r.id)}>
                  {on ? "…" : k}
                </button>
                {moved && (
                  <button type="button" className="w-kb__reset" aria-label={L("Về phím mặc định", "Reset to default")} title={L("Về phím mặc định", "Reset to default")} onClick={() => reset(r.id)}>
                    <RotateCcw />
                  </button>
                )}
              </div>
            );
          }}
        />
      </div>
    </>
  );
}

/** Tay cầm: trạng thái, vùng chết, rung, bảng nút (theo khu đang ở) */
function PadView({ L }: { L: Tr }) {
  const lang = useWorld((s) => s.lang);
  const expanse = useWorld((s) => s.scene === "expanse");
  const pad = usePad();
  const p = usePrefs();
  const rows: { g: string; label: string }[] = [
    { g: "LS", label: L("Đi · đẩy hết: chạy", "Move · push fully: run") },
    { g: "RS", label: L("Nhìn quanh (độ nhạy, đảo trục: trang Chung)", "Look (sensitivity, invert: General)") },
    ...PAD_BINDS.filter((b) => (expanse ? !b.noExpanse : !b.expanse)).map((b) => ({ g: GLYPH[b.btn], label: tr(lang, b.label) })),
    { g: "D✚", label: L("Trong bảng: chọn · Ⓐ bấm · Ⓑ đóng · LB/RB đổi thẻ", "In panels: move · Ⓐ select · Ⓑ close · LB/RB tabs") },
  ];
  return (
    <>
      <div className="w-c">
        <Lab id="padStatus" L={L} icon={Gamepad2} label={pad.connected ? pad.name || L("Đã cắm tay cầm", "Gamepad connected") : L("Chưa thấy tay cầm — cắm vào rồi bấm một nút", "No gamepad yet — plug it in and press a button")} tip={L("Tay cầm chuẩn (Xbox, PlayStation, Switch Pro…) qua USB hoặc Bluetooth. Bấm một nút để trình duyệt nhận.", "Standard gamepads (Xbox, PlayStation, Switch Pro…) over USB or Bluetooth. Press a button so the browser sees it.")} />
      </div>
      <Sl id="padDead" L={L} icon={Gauge} label={L("Vùng chết cần", "Stick deadzone")} tip={L("Tăng nếu nhân vật tự trôi / máy quay tự xoay khi không chạm cần.", "Raise it if your character drifts / the camera turns on its own.")} value={p.padDead} min={LIMITS.padDead[0]} max={LIMITS.padDead[1]} step={0.01} fmt={(v) => `${Math.round(v * 100)}%`} onChange={(v) => setPrefs({ padDead: v })} />
      <Sw id="padVib" L={L} icon={Vibrate} label={L("Rung tay cầm / điện thoại", "Gamepad / phone rumble")} tip={L("Rung nhẹ khi trúng đòn, bị đánh, có ping.", "A light buzz on hits, when hurt, on pings.")} on={p.vibrate} onClick={() => setPrefs({ vibrate: !p.vibrate })} />
      <div className="w-ctl__grid">
        <PagedGrid
          items={rows}
          min={210}
          rowH={32}
          gap={6}
          render={(r, i) => (
            <div key={i} className="w-kb">
              <span className="w-kb__glyph">{r.g}</span>
              <span className="w-kb__lab">{r.label}</span>
            </div>
          )}
        />
      </div>
    </>
  );
}

// ───────────── Trò chuyện (coop-chat § 1) ─────────────
function SocialTab({ L }: { L: Tr }) {
  const p = usePrefs();
  const caps = useSocial((s) => s.caps);
  const muted = useSocial((s) => s.muted);
  const status = !caps.chat ? L("Máy chủ chưa hỗ trợ", "Server: not yet") : !caps.enabled ? L("Đang tạm tắt", "Turned off") : caps.text ? L("Gõ chữ + chat nhanh", "Text + quick chat") : L("Khách: chat nhanh, ping", "Guest: quick chat, ping");
  return (
    <>
      <Sw id="chat" L={L} icon={MessageCircle} label={L("Chat", "Chat")} kbd={keyOf("chat")} tip={L("Tắt = ẩn ô chat, bong bóng, không nhận tin. Nói lịch sự; không chia sẻ số điện thoại, địa chỉ, mật khẩu. Tin xấu: giữ nút cờ để báo giáo viên.", "Off = hide the chat box and bubbles, receive nothing. Be kind; never share phone numbers, addresses or passwords. Bad message: hold the flag to tell the teacher.")} on={p.chat} onClick={() => setChatOn(!p.chat)} />
      <Sw id="bubbles" L={L} icon={MessageSquare} label={L("Bong bóng trên đầu", "Overhead bubbles")} tip={L(`Tin gần nhất hiện 6 giây trên đầu người nói. Cũng ẩn khi ẩn chữ trên đầu (${keyOf("labels")}) hoặc chụp ảnh.`, `Latest message shows for 6 s above the speaker. Also hidden with overhead text off (${keyOf("labels")}) or in photo mode.`)} on={p.bubbles} onClick={() => setPrefs({ bubbles: !p.bubbles })} />
      <Sw id="yankMe" L={L} icon={Spline} label={L("Cho bạn cùng tổ kéo em", "Let party mates pull me")} tip={L("Bạn cùng tổ giữ tơ nhện ngắm vào em để kéo em lại gần. Đi hoặc nhảy để thoát. Người ngoài tổ không kéo được.", "Party mates can hold the web line on you to pull you closer. Move or jump to break free. Strangers never can.")} on={p.yankMe} onClick={() => setPrefs({ yankMe: !p.yankMe })} />
      <Seg id="chatSize" L={L} icon={Type} label={L("Cỡ chữ chat", "Chat text size")} value={p.chatSize} options={[{ v: 0, label: L("Nhỏ", "S") }, { v: 1, label: L("Vừa", "M") }, { v: 2, label: L("Lớn", "L") }]} onPick={(v) => setPrefs({ chatSize: v })} />
      <div className="w-c">
        <Lab id="chatStatus" L={L} icon={ShieldCheck} label={L("Trạng thái", "Status")} tip={L("Máy chủ lọc từ ngữ, ẩn liên kết / số điện thoại, giới hạn 1 tin / 2 giây. Khách chưa đăng nhập chỉ dùng chat nhanh và ping.", "The server filters words, hides links / phone numbers, allows 1 message / 2 s. Guests can only use quick chat and pings.")} />
        <b className="w-c__val">{status}</b>
      </div>
      <div className="w-c">
        <Lab id="muted" L={L} icon={UserX} label={L(`Đã tắt tiếng: ${muted.length}`, `Muted: ${muted.length}`)} />
        <span className="w-c__seg">
          <button type="button" disabled={!muted.length} onClick={unmuteAll}>
            {L("Bỏ hết", "Unmute all")}
          </button>
        </span>
      </div>
    </>
  );
}

// ───────────── Trợ năng ─────────────
function AccessTab({ L }: { L: Tr }) {
  const p = usePrefs();
  const [rm, setRm] = useState(false);
  useEffect(() => setRm(reduceMotion()), []);
  return (
    <>
      <Sw id="rm" L={L} icon={Accessibility} label={L("Giảm chuyển động", "Reduce motion")} tip={L("Bỏ khung chấn, rung nhẹ, giữ chân trời ở Mê cung.", "No impact frames, gentle shake, level horizon in the Labyrinth.")} on={rm} onClick={() => (setReduceMotion(!rm), setRm(!rm))} />
      <Sl id="shake" L={L} icon={Vibrate} label={L("Rung máy quay", "Camera shake")} value={Math.round(p.shake * 100)} min={0} max={100} step={5} fmt={(v) => `${v}%`} onChange={(v) => setPrefs({ shake: v / 100 })} />
      <Sl id="flash" L={L} icon={Zap} label={L("Chớp màn hình", "Screen flash")} tip={L("Giảm nếu nhạy cảm với ánh sáng nhấp nháy.", "Lower if sensitive to flashing light.")} value={Math.round(p.flash * 100)} min={0} max={100} step={5} fmt={(v) => `${v}%`} onChange={(v) => setPrefs({ flash: v / 100 })} />
      <Sw id="vib" L={L} icon={Smartphone} label={L("Rung điện thoại", "Phone vibration")} tip={L("Rung nhẹ khi trúng đòn, bị đánh, có ping. Chỉ trên máy hỗ trợ.", "Light buzz on hits, when hurt, on pings. Supported phones only.")} on={p.vibrate} onClick={() => setPrefs({ vibrate: !p.vibrate })} />
      <Sw id="flicker" L={L} icon={Lightbulb} label={L("Ánh sáng chập chờn", "Flickering lights")} tip={L("Tắt (mặc định, an toàn): đèn hỏng chỉ mờ dần thật chậm, có tiếng rè + phụ đề thay cho chớp. Bật: chớp tắt nhanh như thật — không nên nếu nhạy cảm ánh sáng.", "Off (default, safe): broken lamps only dim slowly, with a buzz + caption instead of flashing. On: fast realistic flicker — avoid if light-sensitive.")} on={p.flicker} onClick={() => setPrefs({ flicker: !p.flicker })} />
      <Sl id="ui2" L={L} icon={Scaling} label={L("Cỡ giao diện", "UI size")} value={p.uiScale} min={LIMITS.uiScale[0]} max={LIMITS.uiScale[1]} step={0.05} fmt={(v) => `${Math.round(v * 100)}%`} onChange={(v) => setPrefs({ uiScale: v })} />
    </>
  );
}
