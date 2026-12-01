"use client";
/**
 * Math World 3D — main shell: Canvas (three.js / R3F) + HUD + controls + overlays.
 * English by default (i18n EN/VI), adaptive quality for mobile, fullscreen on start.
 * PLAN: docs/ai-reviews/game-3d/PLAN.md
 */
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Canvas } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import { EffectComposer, Bloom, BrightnessContrast, ChromaticAberration, DepthOfField, GodRays, HueSaturation, N8AO, Noise, SMAA, ToneMapping, Vignette } from "@react-three/postprocessing";
import { useGodSun, usePdxStyle } from "./scene/VoidHybrid";
import { autoDowngrade, autoLowered, autoRaise, gfxTier, useGfx } from "./gfx";
import { newQualityGate, qualityStep, renderDpr } from "@/lib/world/perfGate";
import { fpsBounds, superSample, viewTier } from "@/lib/world/gfxPresets";
import { RenderTools } from "./ui/RenderTools";
import { QolLayer, qolToast } from "./ui/Qol";
import { useEscLayer } from "./ui/escStack";
import { restoreSpot, useSpotRecorder } from "./resumeSpot";
import { usePrefs } from "./ui/prefs";
// nạp sớm: cài lớp chuyển phím (đổi phím) trước mọi bộ nghe phím khác + tay cầm
import { useInputBridge } from "./input/useInputBridge";
import { transitBusy, useTransit } from "./ui/transit";
import { UiGuard } from "./ui/UiGuard";
import { toggleScope } from "./scope";
import { ToneMappingMode, type BloomEffect } from "postprocessing";
import * as THREE from "three";
import { useWorld, useT, type Quality, type SceneId } from "./store";
import { WorldApiContext, type WorldApi } from "./api";
import { Sky, Lights } from "./scene/Environment";
import { Hub } from "./scene/Hub";
import { Valley } from "./scene/Valley";
import { Expanse } from "./scene/Expanse";
import { Impossible } from "./scene/Impossible";
import { Babel } from "./scene/Babel";
import { BabelUI } from "./ui/BabelUI";
import { HilbertPanel } from "./ui/HilbertPanel";
import { GuideBook } from "./ui/GuideBook";
import { CavePanel } from "./ui/CavePanel";
import { MontyPanel } from "./ui/MontyPanel";
import { TheseusPanel } from "./ui/TheseusPanel";
import { MaxwellPanel } from "./ui/MaxwellPanel";
import { ChineseRoomPanel } from "./ui/ChineseRoomPanel";
import { ParadoxPanel } from "./ui/ParadoxPanel";
import { ParadoxHall } from "./scene/ParadoxHall";
import { Study } from "./scene/study/StudyRoom";
import { studyInteract } from "./scene/study/studyState";
import { StudyPanel } from "./ui/StudyPanel";
import { Vault } from "./vault/VaultScene";
import { VaultUi } from "./vault/VaultUi";
import { Torus } from "./scene/torus/TorusScene";
import { TorusUi } from "./scene/torus/TorusUi";
import { SPAWN as TORUS_SPAWN } from "@/lib/world/torusWorld";
import { Coast } from "./scene/coast/CoastScene";
import { CoastUi } from "./scene/coast/CoastUi";
import { SPAWN as COAST_SPAWN } from "@/lib/world/coastWorld";
import { Bazaar } from "./scene/bazaar/BazaarScene";
import { Archive } from "./scene/archive/ArchiveScene";
import { ArchivePost } from "./scene/archive/ArchivePost";
import { SPAWN as ARCHIVE_SPAWN, GATE_FRONT as ARCHIVE_GATE } from "@/lib/world/archiveLayout";
import { BazaarUi } from "./scene/bazaar/BazaarUi";
import { SPAWN as BAZAAR_SPAWN } from "@/lib/world/bazaarWorld";
import { FactoryScene } from "./factory/FactoryScene";
import { FactoryUi } from "./factory/FactoryUi";
import { FarmScene } from "./scene/farm/FarmScene";
import { FarmUi } from "./scene/farm/FarmUi";
import { SPAWN as FARM_SPAWN } from "@/lib/world/farm/farmLayout";
// giai đoạn 1 — co-op / AOI / bản thiết kế: lớp cảnh riêng (khung nhìn cho Worker, con trỏ bạn cùng phòng, bóng ma chờ, chọn / dán)
import { usePdx } from "./scene/paradoxData";
import { penroseEye } from "./scene/ParadoxVoidFx";
import { anamorphView } from "./scene/anamorphView";
import { runAction } from "./actions";
import { paradoxTeleport } from "./scene/ParadoxCosmos";
import { toggleLab } from "./lab";
import type { LabId } from "@/lib/world/impCosmos";
import { Lensing } from "./fx/Lensing";
import { openBabelUi } from "./scene/babelState";
import { Siren } from "./scene/Siren";
import { ForgeOverlay } from "./scene/Forge";
import { HoloConsole } from "./ui/HoloConsole";
import { TRAVEL_MS, WormholeTravel } from "./ui/WormholeTravel";
import { LoadingScreen } from "./ui/LoadingScreen";
import { PerfProbe } from "./fx/PerfProbe";
import { HUB_SUN } from "./scene/HubPlaza";
import { FARM_DOOR, FARM_RETURN, SPAWN as HUB_SPAWN } from "@/lib/world/hubLayout";
import { STUDY_SPAWN } from "@/lib/world/studyRoom";
const HUB_SUN_POS = HUB_SUN.clone().multiplyScalar(40).toArray() as [number, number, number];
import { AreaTitle, TITLES } from "./ui/AreaTitle";
import { ZoneMusic } from "./audio/ZoneMusic";
import { CameraShake, MagicCircle, Shield } from "./fx/Effects";
import { BattleOverlay, CharacterOverlay, EmoteOverlay, MuseumOverlay, WonderOverlay } from "./ui/Overlays";
import { ValleyPanel } from "./ui/ValleyPanel";
import { DEFAULT_AVATAR, AVATAR_BY_ID, worldAsset } from "@/lib/world/avatars";
import { DEFAULT_LANG, isLang, type Lang } from "@/lib/world/i18n";
import type { WorldState } from "@/lib/world/service";
import type { KcId } from "@/lib/world/kcs";
import { sfx } from "@/lib/world/sfx";
import { Sparkles } from "lucide-react";
import { CraftPanel, VoxelHud } from "./craft/VoxelHud";
import { SceneWipe, motion } from "./ui/kit";
import { Ink } from "./fx/Ink";
import { HeightFog } from "./fx/HeightFog";
import { HubAtmos } from "./fx/HubAtmos";
import { SceneAtmos } from "./fx/SceneAtmos";
import { sceneLook } from "./fx/sceneLook";
import { InkMask } from "./fx/InkMask";
import { Ward } from "./fx/Ward";
import { Sparks } from "./fx/Sparks";
import { Puffs } from "./fx/Puffs";
import { CastAura } from "./fx/CastAura";
import { SpellFx } from "./fx/SpellFx";
import { RENDER_STYLE } from "./fx/renderStyle";
import { Hud } from "./ui/Hud";
import { attackDown, attackUp, burst, curWeapon, cycleWeapon, dodge, endAim, jump, skill, startAim, weaponAlt, weaponTune } from "./combat/combat";
import { LabelLayer, LabelProjector } from "./ui/Labels";
import { SocialLayer } from "./chat/SocialLayer";
import { SocialProjector } from "./chat/SocialProjector";
import { chatWantsEnter } from "./chat/social";
import { PartyLayer } from "./party/PartyLayer";
import { FriendsLayer } from "./friends/FriendsLayer";
import { PartyProjector } from "./party/PartyProjector";
import { partyHoldsF } from "./party/party";
import { canTravel } from "@/lib/world/partyView";
import { netConnect, netDisconnect, netEdit, netJoin } from "./net";
import { NameField } from "./ui/NameField";
import { PrewarmShaders } from "./fx/PrewarmShaders";
import { LoadProbe } from "./ui/LoadProbe";
import { Credit } from "./ui/Credit";
import { cleanName } from "@/lib/world/playerName";
import { onLocalEdit } from "@/lib/world/voxels";
import { installKtx2 } from "./fx/ktx2";
import { beVietnam } from "@/lib/fonts/be-vietnam";
import { nunito } from "@/lib/fonts/shop";
import { chakra, mplus } from "@/lib/fonts/world";
import { DialogueOverlay, QuestDone } from "./ui/Story";
import { questEvent, talkTo } from "./story/quest";
import type { NpcId } from "@/lib/world/story";

// Không dùng shadow map (bóng mờ vẽ trong shader mặt đất) — tiết kiệm nhiều nhất trên điện thoại
const QUALITY: Record<Quality, { dpr: [number, number]; post: boolean }> = {
  // Điện thoại có DPR 2–3: render tối thiểu 1,5× để không nhoè; bù lại bằng cảnh nhẹ (không hậu kỳ)
  low: { dpr: [1, 1.5], post: false }, // post=false: chỉ một lượt Ink (viền mực) — không bloom/SMAA
  mid: { dpr: [1.25, 1.75], post: true },
  high: { dpr: [1.5, 2], post: true },
};

/** độ phân giải động (PerformanceMonitor) — nhân với DPR của mức chất lượng */
function useDrs() {
  return useState(1);
}

export function WorldClient({ initialState, api: rawApi, readOnly = false, defaultName = "" }: { initialState: WorldState; api: WorldApi; readOnly?: boolean; defaultName?: string }) {
  const scene = useWorld((s) => s.scene);
  const avatarId = useWorld((s) => s.avatar);
  const overlay = useWorld((s) => s.overlay);
  const battleKc = useWorld((s) => s.battleKc);
  const lang = useWorld((s) => s.lang);
  const quality = useWorld((s) => s.quality);
  // phong cách siêu thực (lai PBR) dùng cho Hư Không Nghịch Lý + Thế giới Bất Khả
  const pdxReal = usePdxStyle((s) => s.real) && (scene === "paradox" || scene === "impossible");
  RENDER_STYLE.real = pdxReal;
  const gfx = useGfx();
  const [drsRaw, setDrs] = useDrs();
  // tắt "Tự chỉnh chất lượng" → bỏ cả độ phân giải động
  const drs = gfx.autoQ ? drsRaw : 1;
  // chế độ chụp ảnh: xoá phông lấy nét vào nhân vật
  const photoDof = usePrefs((s) => s.photo && s.photoDof);
  const godSun = useGodSun((s) => s.sun);
  const camDist = useWorld((s) => Math.round(s.camDist * 2) / 2);
  const t = useT();
  const [webgl, setWebgl] = useState<boolean | null>(null);
  const [fade, setFade] = useState(false);
  const [travel, setTravel] = useState<{ from: string; to: string } | null>(null);
  const [title, setTitle] = useState<{ id: string; at: number } | null>(null);
  const [wipeKind, setWipeKind] = useState<"stripes" | "wormhole">("stripes");
  const [started, setStarted] = useState(false);
  // lúc cảnh sẵn sàng (màn chờ / lỗ sâu đã tắt) — mốc ân hạn cho tự hạ chất lượng (lib/world/perfGate.qualityStep); 0 = đang tải
  const readyAt = useRef(0);
  const qGate = useRef(newQualityGate());
  useEffect(() => {
    readyAt.current = 0;
    const upd = () => {
      const t = useTransit.getState();
      if (t.load !== "idle" || t.travelTo) readyAt.current = 0;
      else if (!readyAt.current) readyAt.current = performance.now();
    };
    upd();
    return useTransit.subscribe(upd);
  }, [scene, started]);
  const root = useRef<HTMLDivElement>(null);
  // đang chuyển cảnh → .w-root.is-travel: mọi nút / cần điều khiển / canvas không nhận chạm (trừ màn chờ) — hud.css
  useEffect(() => {
    const upd = () => root.current?.classList.toggle("is-travel", transitBusy());
    upd();
    return useTransit.subscribe(upd);
  }, [webgl]);

  // Gắn ngôn ngữ hiện tại vào mọi lời gọi server
  const api = useMemo<WorldApi>(
    () => ({
      state: (l) => rawApi.state(l ?? useWorld.getState().lang),
      request: (req, l) => rawApi.request(req, l ?? useWorld.getState().lang),
      submit: (input) => rawApi.submit(input),
      predict: (id, p, l) => rawApi.predict(id, p, l ?? useWorld.getState().lang),
      explain: (id, text, l) => rawApi.explain(id, text, l ?? useWorld.getState().lang),
    }),
    [rawApi],
  );

  useEffect(() => {
    let avatar = DEFAULT_AVATAR;
    let l: Lang = DEFAULT_LANG;
    let name = cleanName(defaultName);
    try {
      const saved = localStorage.getItem("world.avatar");
      if (saved && AVATAR_BY_ID[saved] && !AVATAR_BY_ID[saved].npcOnly) avatar = saved;
      const sl = localStorage.getItem("world.lang");
      if (isLang(sl)) l = sl;
      name = cleanName(localStorage.getItem("world.name")) || name;
    } catch {}
    // bậc chất lượng theo mức đồ hoạ người dùng đã chọn (mức tuỳ chỉnh / chưa chọn → đoán theo máy)
    useWorld.setState({ state: initialState, avatar, lang: l, quality: gfxTier(), playerName: name });
    try {
      const c = document.createElement("canvas");
      setWebgl(!!(c.getContext("webgl2") || c.getContext("webgl")));
    } catch {
      setWebgl(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- tên mặc định chỉ dùng lúc vào
  }, [initialState]);

  // Đổi ngôn ngữ → tải lại tên sinh vật / phát hiện theo ngôn ngữ mới
  const firstLang = useRef(true);
  useEffect(() => {
    if (firstLang.current) {
      firstLang.current = false;
      if (lang === DEFAULT_LANG) return;
    }
    api.state(lang).then((r) => r.success && useWorld.setState({ state: r.data }));
  }, [lang, api]);

  useKeyboard();
  useInputBridge();
  useSpotRecorder(started);
  // Esc đóng bảng khu đang mở (Hilbert, Hang, Monty, Theseus, Maxwell, Phòng Trung Hoa, Nghịch lý…) qua ngăn xếp Esc
  // (ui/escStack.ts) — bảng / ô chat mở sau nằm trên, Esc chỉ đóng lớp trên cùng
  useEscLayer(!!overlay, () => useWorld.setState({ overlay: null }));

  function go(next: SceneId) {
    if (travel) return;
    sfx.circle();
    // khoá thao tác suốt chuyến đi: dừng bước, nhả đòn / ngắm (không đánh / đi tiếp ở thế giới cũ sau lớp đường hầm)
    useWorld.setState({ input: { x: 0, y: 0, run: false } });
    // khoá ngay (không đợi WormholeTravel gắn xong ~1 khung hình nặng): phím bấm trong khoảng đó từng làm đi / nhảy tiếp
    useTransit.setState({ travelTo: next, travelEnd: performance.now() + TRAVEL_MS });
    attackUp();
    endAim(false);
    setTravel({ from: useWorld.getState().scene, to: next });
  }
  // DEV: móc kiểm thử chuyến đi lỗ sâu
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") (window as unknown as { __go: unknown }).__go = go;
  });
  // DEV: /world/preview#go-farm → tự đi thẳng tới thế giới đó sau khi tải (xem thử map chưa có cổng)
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    const m = /go-([a-z]+)/.exec(location.hash);
    if (!m) return;
    const t = setTimeout(() => (window as unknown as { __go?: (s: string) => void }).__go?.(m[1]), 2500);
    return () => clearTimeout(t);
  }, []);
  /** Giữa đường hầm: đổi thế giới + chỗ xuất hiện + góc máy nhìn ra khoảng trống đẹp */
  function arrive(next: SceneId) {
    // từ Thư khố về: đứng trước cửa hầm ở mép đông sân, quay lưng vào cửa
    const fromArchive = next === "impossible" && useWorld.getState().scene === "archive";
    // từ Làng Bến Mây về: đứng trước Cổng Mây (mép đông sân), quay mặt vào tâm sân
    const fromFarm = next === "hub" && useWorld.getState().scene === "farm";
    const spawn = next === "archive" ? new THREE.Vector3(ARCHIVE_SPAWN.x, 0, ARCHIVE_SPAWN.z) : fromArchive ? new THREE.Vector3(ARCHIVE_GATE.x - 0.6, 0, ARCHIVE_GATE.z) : next === "expanse" ? new THREE.Vector3(0, 0, 0) : next === "impossible" ? new THREE.Vector3(0, 0, 7) : next === "siren" ? new THREE.Vector3(0, 0, 10) : next === "babel" ? new THREE.Vector3(1.2, 0, 2.7) : next === "paradox" ? new THREE.Vector3(0, 0, 6.5) : next === "study" ? new THREE.Vector3(STUDY_SPAWN.x, 0, STUDY_SPAWN.z) : next === "torus" ? new THREE.Vector3(TORUS_SPAWN.x, 0.6, TORUS_SPAWN.z) : next === "coast" ? new THREE.Vector3(COAST_SPAWN.x, 1.3, COAST_SPAWN.z) : next === "bazaar" ? new THREE.Vector3(BAZAAR_SPAWN.x, 0, BAZAAR_SPAWN.z) : next === "factory" ? new THREE.Vector3(0, 0, 0) : next === "farm" ? new THREE.Vector3(FARM_SPAWN.x, 0, FARM_SPAWN.z) : fromFarm ? new THREE.Vector3(FARM_RETURN.x, 0, FARM_RETURN.z) : new THREE.Vector3(HUB_SPAWN.x, 0, HUB_SPAWN.z);
    // Babel: quay về phía Thủ thư (tây) — máy quay phía sau thấy cả lan can giếng và giá sách
    const yaw = next === "expanse" ? Math.atan2(6, -10) : next === "babel" ? -Math.PI / 2 - 0.35 : fromArchive ? -Math.PI / 2 : fromFarm ? FARM_DOOR.yaw : Math.PI;
    useWorld.setState({ scene: next, overlay: null, challengeCubic: null, anchors: [], input: { x: 0, y: 0, run: false }, player: spawn, playerYaw: yaw, camYaw: yaw + Math.PI, camPitch: next === "babel" ? 0.18 : next === "archive" ? 0.12 : 0.28, camDist: next === "babel" ? 3.4 : next === "study" ? 3.6 : next === "archive" ? 3.4 : 4.6 });
  }

  function interact() {
    const n = useWorld.getState().nearby;
    if (!n || useWorld.getState().overlay) return;
    sfx.click();
    if (n.kind === "portal") go(n.id === "expanse" ? "expanse" : n.id === "impossible" ? "impossible" : n.id === "siren" ? "siren" : n.id === "babel" ? "babel" : n.id === "paradox" ? "paradox" : n.id === "study" ? "study" : n.id === "torus" ? "torus" : n.id === "coast" ? "coast" : n.id === "bazaar" ? "bazaar" : n.id === "factory" ? "factory" : n.id === "farm" ? "farm" : n.id === "archive" ? "archive" : n.id === "hub" ? "hub" : "valley");
    else if (n.kind === "shelf") openBabelUi(n.id === "desk" ? { mode: "desk" } : { mode: "shelf", wall: Number(n.id) || 0 });
    else if (n.kind === "stair") openBabelUi({ mode: "stair" });
    else if (n.kind === "study") studyInteract(n.id);
    else if (n.kind === "paradox" && n.id === "eye") penroseEye();
    else if (n.kind === "paradox" && n.id === "anamorph") anamorphView();
    else if (n.kind === "action" && n.id) runAction(n.id);
    else if (n.kind === "paradox" && n.id?.startsWith("tp:")) paradoxTeleport(n.id);
    else if (n.kind === "paradox" && n.id === "locked") return;
    else if (n.kind === "lab" && n.id) toggleLab(n.id as LabId);
    else if (n.kind === "paradox") {
      usePdx.setState({ id: Number(n.id) || 0 });
      useWorld.setState({ overlay: "paradox" });
    }
    else if (n.kind === "npc" && n.id) talkTo(n.id as NpcId);
    else if (n.kind === "forge") useWorld.setState({ overlay: "forge" });
    else if (n.kind === "console") useWorld.setState({ overlay: "console" });
    else if (n.kind === "museum") useWorld.setState({ overlay: "museum" });
    else if (n.kind === "characters") useWorld.setState({ overlay: "characters" });
    else if (n.kind === "wonder" && n.id) useWorld.setState({ overlay: "wonder", wonderId: n.id });
    else if (n.kind === "creature" && n.id && !readOnly) useWorld.setState({ overlay: "battle", battleKc: n.id });
  }
  // Cổng do giao diện phát ra (vd. "Rời Thư viện" trên bàn đọc Babel)
  useEffect(() => {
    const h = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      if (id === "impossible" || id === "hub" || id === "study" || id === "vault") go(id);
    };
    window.addEventListener("world:portal", h);
    return () => window.removeEventListener("world:portal", h);
  });
  // Tổ đội: "Đi tới bạn" / "Đi theo?" (party/party.ts) → cùng chuyến đi lỗ sâu như qua cổng
  useEffect(() => {
    const h = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      if (canTravel(id) && id !== useWorld.getState().scene && !useWorld.getState().overlay) go(id);
    };
    window.addEventListener("world:party-go", h);
    return () => window.removeEventListener("world:party-go", h);
  });
  // "Kẹt? Về điểm an toàn" (menu / Cài đặt › Điều khiển): về điểm xuất phát của khu hiện tại
  useEffect(() => {
    const h = () => {
      if (travel) return;
      arrive(useWorld.getState().scene);
      sfx.circle();
      qolToast(useWorld.getState().lang === "vi" ? "Đã về điểm an toàn" : "Back at a safe spot");
    };
    window.addEventListener("world:unstuck", h);
    return () => window.removeEventListener("world:unstuck", h);
  });
  const interactRef = useRef(interact);
  useEffect(() => {
    interactRef.current = interact;
  });
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      // đang bay lỗ sâu / màn chờ: không tương tác / đánh / nhảy (thế giới cũ đang bị che, thế giới mới chưa hiện)
      if (isTyping(e) || transitBusy()) return;
      const k = e.key.toLowerCase();
      // Enter: mở ô chat khi máy chủ có chat (chat/SocialLayer.tsx); máy chủ cũ / tắt chat → vẫn là "tương tác" ở Quảng trường
      // F đang dùng để kéo bạn cùng tổ dậy (party/PartyLayer.tsx) → không "tương tác"
      if ((k === "f" && !partyHoldsF()) || (e.key === "Enter" && useWorld.getState().scene === "hub" && !chatWantsEnter())) interactRef.current();
      if (k === "e") skill();
      if (k === "q") burst();
      if (k === "r" && !e.repeat) cycleWeapon(1);
      // X: chỉnh tham số vũ khí (λ của Giáo Sin, dây L của Khiên Con lắc)
      if (k === "x" && !e.repeat) weaponTune();
      // Z: ống nhòm (bật / tắt)
      if (k === "z" && !e.repeat) toggleScope();
      if (e.key === "Escape") toggleScope(false);
      // Shift: nhấn = né (bất tử ngắn), giữ = chạy
      if (e.key === "Shift" && !e.repeat) dodge();
      // Thung lũng: Space = thả ván (ui/ValleyPanel.tsx), không nhảy
      if (e.code === "Space" && !useWorld.getState().challengeCubic && useWorld.getState().scene !== "valley") {
        e.preventDefault();
        jump();
      }
      if (e.key === "Escape") useWorld.setState({ overlay: null });
      if ((e.key === "g" || e.key === "G") && useWorld.getState().scene !== "valley")
        useWorld.setState((st) => ({ overlay: st.overlay === "emotes" ? null : st.overlay ?? "emotes" }));
      if (e.code === "Space" && useWorld.getState().challengeCubic) {
        e.preventDefault();
        const w = useWorld.getState();
        useWorld.setState({ anchors: [...w.anchors, Math.round(w.valleyX * 20) / 20] });
        sfx.circle();
      }
    };
    // Chuột trái = đánh (nhấn: chuỗi đòn, giữ: tụ lực); chuột phải = né (cung: ngắm).
    // Đánh được cả khi CHƯA khoá chuột (bấm thẳng lên màn chơi) — trước đây chưa khoá / vừa Esc thì mọi cú bấm bị bỏ.
    // (Thế giới khối tự xử lý: đánh quái trước mặt, không thì phá khối.)
    const click = (e: MouseEvent) => {
      if (useWorld.getState().scene === "expanse" || transitBusy()) return;
      if (!document.pointerLockElement && !(e.target instanceof HTMLCanvasElement)) return;
      if (e.button === 2) {
        if (curWeapon().id === "bow") startAim();
        else if (!weaponAlt(true)) dodge();
      }
      if (e.button === 0) attackDown();
    };
    const release = (e: MouseEvent) => {
      if (e.button === 2) {
        endAim(true);
        weaponAlt(false);
      }
      if (e.button === 0) attackUp();
    };
    const noMenu = (e: MouseEvent) => {
      if (document.pointerLockElement) e.preventDefault();
    };
    window.addEventListener("mouseup", release);
    window.addEventListener("contextmenu", noMenu);
    window.addEventListener("keydown", h);
    window.addEventListener("mousedown", click);
    return () => {
      window.removeEventListener("keydown", h);
      window.removeEventListener("mousedown", click);
      window.removeEventListener("mouseup", release);
      window.removeEventListener("contextmenu", noMenu);
    };
  }, []);

  // Nhiều người chơi: kết nối sau khi vào game, đổi phòng theo map
  useEffect(() => {
    if (!started || !rawApi.realtime) return;
    let alive = true;
    const getFresh = async () => {
      const r = await rawApi.realtime!();
      return r.success && r.data ? r.data : null;
    };
    rawApi.realtime().then((r) => alive && r.success && r.data && netConnect(r.data, getFresh));
    const off = onLocalEdit((x, y, z, id) => netEdit(x, y, z, id));
    return () => {
      alive = false;
      off();
      netDisconnect();
    };
  }, [started, rawApi]);
  useEffect(() => {
    if (started) netJoin(scene);
    if (started) questEvent({ type: "enter", scene });
  }, [scene, started]);

  async function start() {
    sfx.chime(0);
    setStarted(true);
    // màn chờ "lên dây" ngay (LoadingScreen tự hạ về idle nếu không cần) — không có khe hở để thông báo chạy hết giờ sau màn chờ
    useTransit.setState({ started: true, load: useTransit.getState().load === "shown" ? "shown" : "armed" });
    // thẻ chương của thế giới đầu tiên — tự chờ màn chờ tắt rồi mới hiện
    setTitle({ id: useWorld.getState().scene, at: performance.now() });
    await enterFullscreen(root.current);
  }

  if (webgl === false) {
    return (
      <div className="flex h-dvh items-center justify-center bg-indigo-950 p-6 text-center text-white">
        <div>
          <p className="text-lg font-black">{t("noWebgl")}</p>
          <p className="mt-2 text-sm text-white/70">{t("noWebglHint")}</p>
          <Link href="/home" className="mt-4 inline-block rounded-full bg-white px-4 py-1.5 font-bold text-indigo-950">
            {t("backHome")}
          </Link>
        </div>
      </div>
    );
  }

  const q = QUALITY[quality];
  const look = sceneLook(scene, pdxReal);
  // trần DPR người dùng chọn (0 = theo bậc chất lượng)
  const dprRange: [number, number] = gfx.dprCap ? [Math.min(q.dpr[0], gfx.dprCap), gfx.dprCap] : q.dpr;
  // tông AgX: siêu thực luôn dùng; hoạt hình khi người dùng chọn "Điện ảnh"
  const agx = pdxReal || gfx.tone === "agx";
  const inkFar = { low: 55, mid: 75, high: 95 }[viewTier(gfx.view, quality)];
  const dofOn = gfx.dof || photoDof;
  return (
    <WorldApiContext.Provider value={api}>
      <div ref={root} className={`w-root relative h-dvh w-full touch-none select-none overflow-hidden bg-sky-200 ${nunito.variable} ${beVietnam.variable} ${chakra.variable} ${mplus.variable}`}>
        <Canvas
          // DPR dễ đoán (lib/world/perfGate.renderDpr): kẹp DPR thiết bị rồi mới nhân scale × độ phân giải động
          dpr={renderDpr(typeof window === "undefined" ? 1 : window.devicePixelRatio, dprRange, gfx.scale, drs, superSample(gfx, quality))}
          className="w-canvas"
          camera={{ fov: 45, near: 0.1, far: 1000, position: [0, 4, 14] }}
          gl={{ antialias: false, powerPreference: "high-performance", stencil: true }}
          onCreated={({ gl }) => {
            // Tone map do hiệu ứng ToneMapping (Neutral) đảm nhận ở cuối chuỗi hậu kỳ
            // Texture nén KTX2: một KTX2Loader dùng chung cho mọi GLTF / VRM (fx/ktx2.ts)
            installKtx2(gl);
          }}
        >
          <PerformanceMonitor
            // không dùng onFallback của drei (đếm mọi lần lên / xuống, flipflops nhỏ → hạ thẳng xuống "thấp" ~7 s sau khi vào,
            // rồi tắt luôn bộ theo dõi): hạ / nâng do qualityStep quyết, có ân hạn sau màn chờ + trễ
            factor={1}
            // ngưỡng theo giới hạn FPS (giới hạn 30 không bị coi là "chậm" → không tự hạ nhầm)
            bounds={(r) => fpsBounds(r, gfx.fpsCap)}
            // Độ phân giải động (rẻ nhất, GPU đang nghẽn ở tô điểm ảnh): hệ số 1 → 0,65 theo FPS, tăng lại khi máy khoẻ
            onChange={({ factor }) => setDrs(Math.round((0.65 + 0.35 * factor) * 20) / 20)}
            onDecline={({ factor }) => {
              if (!useGfx.getState().autoQ) return;
              // Bỏ qua khựng lúc vừa tải / đổi cảnh (9 s sau màn chờ); chỉ HẠ khi chậm liên tục ≥ 5 s và độ phân giải động đã xuống đáy
              if (qualityStep(qGate.current, "decline", performance.now(), readyAt.current, factor <= 0.05, autoLowered()) !== "down") return;
              const cur = useWorld.getState().quality;
              // hạ cả các cờ đắt (phản chiếu, bóng, AO, mật độ hiệu ứng) — gfx.autoDowngrade
              if (cur !== "low") autoDowngrade(cur === "high" ? "mid" : "low");
            }}
            // máy khoẻ lại liên tục ≥ 15 s → nâng lại một bậc (không vượt mức người dùng chọn)
            onIncline={({ factor }) => useGfx.getState().autoQ && qualityStep(qGate.current, "incline", performance.now(), readyAt.current, factor <= 0.05, autoLowered()) === "up" && autoRaise()}
          />
          {/* giới hạn FPS · chụp PNG · bảng hiệu năng (ui/RenderTools.tsx) */}
          <RenderTools />
          <Suspense fallback={null}>
            {scene !== "babel" && scene !== "paradox" && scene !== "impossible" && scene !== "hub" && scene !== "siren" && scene !== "study" && scene !== "vault" && scene !== "torus" && scene !== "bazaar" && scene !== "coast" && scene !== "expanse" && scene !== "archive" && scene !== "factory" && scene !== "farm" && <Sky panorama={worldAsset("art/sky_panorama.webp")} />}
            {process.env.NODE_ENV !== "production" && <PerfProbe />}
            {/* tán lá kiểu Genshin ở Quảng trường: mặt nạ để viền mực không vẽ bên trong tán */}
            {scene === "hub" && <InkMask />}
            {/* Bất Khả siêu thực tự đặt đèn (một mặt trời) — đèn chung thêm mặt trời thứ hai lệch hướng làm khối phẳng lỳ */}
            {!(scene === "impossible" && pdxReal) && scene !== "study" && scene !== "vault" && scene !== "torus" && scene !== "bazaar" && scene !== "coast" && scene !== "archive" && scene !== "factory" && scene !== "farm" && <Lights fog={scene === "valley" || scene === "siren"} sun={scene === "hub" ? HUB_SUN_POS : undefined} warm={scene === "hub"} />}
            {scene === "hub" ? <Hub /> : scene === "valley" ? <Valley /> : scene === "expanse" ? <Expanse /> : scene === "siren" ? <Siren /> : scene === "babel" ? <Babel /> : scene === "paradox" ? <ParadoxHall /> : scene === "study" ? <Study /> : scene === "vault" ? <Vault /> : scene === "torus" ? <Torus /> : scene === "coast" ? <Coast /> : scene === "bazaar" ? <Bazaar /> : scene === "archive" ? <Archive /> : scene === "factory" ? <FactoryScene /> : scene === "farm" ? <FarmScene /> : <Impossible />}
            {scene === "hub" && overlay === "battle" && <BattleCircle />}
            <PlayerShield />
            {/* khiên phép (vẽ vòng tròn): bong bóng hiện suốt thời gian hiệu lực, mọi cảnh */}
            <Ward />
            {/* hạt kiểu HoYo: tia mềm kéo dài theo vận tốc + glint (thay khối sao / pha lê / lục giác) */}
            <Sparks />
            {/* VFX-AAA: khói / bụi cel (dư âm va chạm, đập đất, quái gục) — 1 lệnh vẽ, texture thủ tục 128² nướng một lần */}
            <Puffs />
            {/* hào quang khi đang vẽ phép */}
            <CastAura />
            {/* T24: hiệu ứng 5 phép vẽ — 3 pool dùng chung (vòng / mảnh / dải) = 3 lệnh vẽ */}
            <SpellFx />
            <CameraShake />
            <LabelProjector />
            {/* bong bóng chat + dấu ping: chiếu lên ô DOM cố định (0 lệnh vẽ) */}
            <SocialProjector />
            {/* tổ đội: mũi tên tới bạn cùng tổ + tìm bạn đang gục ở gần (0 lệnh vẽ) */}
            <PartyProjector />
            {/* biên dịch trước shader của cảnh (song song, không chặn) → bớt khựng lần đầu thấy vật / hiệu ứng */}
            <PrewarmShaders key={scene} />
            {/* màn chờ: cảnh đã gắn + khung mượt (tiến độ thật theo giai đoạn) */}
            <LoadProbe key={`probe-${scene}`} scene={scene} />
          </Suspense>
          {/* Thư khố: chuỗi hậu kỳ tả thực riêng (AO, AgX, hạt phim, không viền mực) */}
          {scene === "archive" && <ArchivePost quality={quality} />}
          {scene !== "archive" && !q.post && (
            <EffectComposer multisampling={gfx.msaa ? 4 : 0} stencilBuffer>
              {/* thấu kính hố đen / nhoè khi qua lỗ sâu (tự thoát sớm khi không dùng) */}
              <Lensing />
              {/* máy yếu: hoạt hình = 1 lượt viền mực; siêu thực = không viền, chỉ sương độ cao (1 lần đọc depth) */}
              {pdxReal ? scene === "impossible" ? <HeightFog /> : <></> : gfx.ink ? <Ink width={1.6} far={inkFar} tone={scene === "hub" || scene === "farm" ? 0.5 : 0.16} strength={scene === "hub" ? 0.85 : scene === "farm" ? 0.8 : 1} dedither={scene === "hub"} /> : <></>}
              {/* Quảng trường: sương độ cao + phối cảnh khí quyển + chỉnh màu (cùng EffectPass, 0 lệnh vẽ) */}
              {/* luôn gắn (tắt bằng uniform ngoài Quảng trường) — bộ hiệu ứng không đổi khi đổi cảnh → không dựng lại / biên dịch lại chuỗi hậu kỳ */}
              <HubAtmos on={scene === "hub"} />
              {/* các map khác: sương độ cao + phối cảnh khí quyển + chỉnh màu riêng (fx/sceneLook.ts, cùng EffectPass) */}
              <SceneAtmos look={look} />
              {/* chế độ chụp ảnh: xoá phông cả ở máy yếu (ảnh tĩnh, chịu được) */}
              {photoDof ? <DepthOfField worldFocusDistance={camDist + 0.4} worldFocusRange={Math.max(2.5, camDist * 1.2)} bokehScale={3} /> : <></>}
              <ToneMapping mode={agx ? ToneMappingMode.AGX : ToneMappingMode.NEUTRAL} />
              {/* AgX làm nhạt màu → bù bão hoà / tương phản SAU tone mapping (trên ảnh LDR: đèn HDR không bị đẩy âm → NaN ô đen) */}
              {agx ? <HueSaturation saturation={0.16} /> : <></>}
              {agx ? <BrightnessContrast brightness={0.01} contrast={0.1} /> : <></>}
            </EffectComposer>
          )}
          {scene !== "archive" && q.post && (
            <EffectComposer multisampling={gfx.msaa ? 4 : 0} stencilBuffer>
              {/* che khuất môi trường thời gian thực (N8AO: SSAO bán cầu + khử nhiễu) — trước mọi hiệu ứng màu */}
              {/* siêu thực (Endfield): AO chỉ cho tiếp xúc gần (0,5 m) — không quầng tối quanh mép đảo */}
              {/* AO "Đẹp" (aoHq): N8AO chất lượng cao (nhiều mẫu + khử nhiễu kỹ), vẫn nửa độ phân giải */}
              {gfx.ao ? <N8AO aoRadius={pdxReal ? 0.5 : 1.4} intensity={pdxReal ? 1.4 : 1.6} distanceFalloff={1} quality={gfx.aoHq ? "high" : "performance"} halfRes depthAwareUpsampling /> : <></>}
              {/* thấu kính hấp dẫn + chấn màn hình phải đứng đầu chuỗi hiệu ứng (đọc thẳng ảnh cảnh) */}
              <Lensing />
              {/* hoạt hình: viền mực; siêu thực (kiểu Endfield): KHÔNG viền, thay bằng sương theo độ cao (tách sân / đảo / trời) */}
              {/* Quảng trường kiểu Genshin: nét MÀU (sắc tối của chính bề mặt) thay nét gần đen trên cỏ / đèn / tán */}
              {pdxReal ? scene === "impossible" ? <HeightFog /> : <></> : gfx.ink ? <Ink width={quality === "high" ? 2.4 : 2} far={inkFar} tone={scene === "hub" || scene === "farm" ? 0.5 : 0.16} strength={scene === "hub" ? 0.85 : scene === "farm" ? 0.8 : 1} dedither={scene === "hub"} /> : <></>}
              {/* luôn gắn (tắt bằng uniform ngoài Quảng trường) — bộ hiệu ứng không đổi khi đổi cảnh → không dựng lại / biên dịch lại chuỗi hậu kỳ */}
              <HubAtmos on={scene === "hub"} />
              {/* các map khác: sương độ cao + phối cảnh khí quyển + chỉnh màu riêng (fx/sceneLook.ts, cùng EffectPass) */}
              <SceneAtmos look={look} />
              {/* tia sáng thể tích từ hố đen (god rays, tán xạ hướng tâm) */}
              {gfx.godrays && pdxReal && godSun ? <GodRays sun={godSun} samples={36} density={0.86} decay={0.9} weight={0.22} exposure={0.16} clampMax={0.6} blur /> : <></>}
              {/* Chỉ vật phát sáng HDR (vòng phép, pha lê) mới loé — không làm chói cả cảnh */}
              {gfx.bloom ? <SceneBloom intensity={pdxReal ? 0.55 : scene === "hub" ? 0.5 : 0.6} threshold={pdxReal || scene === "hub" ? 1.2 : 1.05} /> : <></>}
              {/* bokeh: nhân vật nét, nền nhoà theo khoảng cách thật (đơn vị thế giới) */}
              {/* chế độ chụp ảnh: dải nét hẹp hơn, bokeh to hơn (lấy nét vào nhân vật) */}
              {dofOn ? <DepthOfField worldFocusDistance={camDist + 0.4} worldFocusRange={photoDof ? Math.max(2.5, camDist * 1.2) : Math.max(6, camDist * 2.2)} bokehScale={photoDof ? 3.6 : pdxReal ? 3.2 : 2.2} /> : <></>}
              {/* siêu thực sạch kiểu Endfield: bỏ tách màu, hạt phim rất nhẹ */}
              {pdxReal && gfx.grain ? <Noise opacity={0.02} premultiply /> : <></>}
              {gfx.aa ? <SMAA /> : <></>}
              {/* Chỉnh màu kiểu anime: rực hơn một chút, tương phản mềm */}
              {!pdxReal ? <HueSaturation saturation={0.04} /> : <></>}
              {!pdxReal ? <BrightnessContrast brightness={0.01} contrast={0.03} /> : <></>}
              <Vignette eskil={false} offset={0.3} darkness={pdxReal ? 0.38 : 0.22} />
              {/* siêu thực / tông "Điện ảnh": AgX (tông phim, giữ màu ở vùng rất sáng); hoạt hình: Neutral */}
              <ToneMapping mode={agx ? ToneMappingMode.AGX : ToneMappingMode.NEUTRAL} />
              {/* AgX: chỉnh màu sau tone map (xem nhánh máy yếu) */}
              {agx ? <HueSaturation saturation={0.16} /> : <></>}
              {agx ? <BrightnessContrast brightness={0.01} contrast={0.1} /> : <></>}
            </EffectComposer>
          )}
        </Canvas>

        <UiGuard name="labels" resetKey={scene}>
          <LabelLayer />
        </UiGuard>
        <Hud onInteract={interact} readOnly={readOnly} rootRef={root} onFullscreen={() => (document.fullscreenElement ? document.exitFullscreen().catch(() => {}) : enterFullscreen(root.current))} />
        {/* phím tắt chung, chế độ chụp ảnh, bảng phím, hướng dẫn, Cài đặt, bảng hiệu năng (ui/Qol.tsx) */}
        <QolLayer rootRef={root} started={started} />
        {/* giao tiếp an toàn: ô chat, chat nhanh, ping, bong bóng (coop-chat § 1) */}
        <UiGuard name="social" resetKey={scene}>
          <SocialLayer started={started} />
        </UiGuard>
        {/* tổ đội khám phá cùng nhau (coop-chat § 2) — chỉ hiện khi server có "party" */}
        <PartyLayer started={started} />
        {/* bạn bè · online · nhắn riêng — chỉ hiện khi server có "friends" (friends/FriendsLayer.tsx) */}
        <FriendsLayer started={started} />
        {/* UI riêng của khu: lỗi chỉ ẩn phần đó (đổi khu = thử lại) — ui/UiGuard.tsx */}
        <UiGuard name="realm-ui" resetKey={scene}>
          {scene === "valley" && <ValleyPanel onExit={() => go("hub")} />}
          {scene === "study" && <StudyPanel />}
          <VaultUi />
          {scene === "torus" && <TorusUi />}
          {scene === "coast" && <CoastUi />}
          {scene === "bazaar" && <BazaarUi />}
          {scene === "factory" && <FactoryUi onExit={() => go("hub")} />}
          {scene === "farm" && <FarmUi />}
        </UiGuard>
        {/* bảng phủ: lỗi → đóng bảng (không sập cả màn chơi); mở lại = thử lại */}
        <UiGuard name="overlay" resetKey={overlay} onError={() => useWorld.setState({ overlay: null, battleKc: null })}>
          {overlay === "museum" && <MuseumOverlay onClose={() => useWorld.setState({ overlay: null })} />}
          {overlay === "characters" && <CharacterOverlay onClose={() => useWorld.setState({ overlay: null })} />}
          {overlay === "wonder" && <WonderOverlay onClose={() => useWorld.setState({ overlay: null })} />}
          {overlay === "emotes" && <EmoteOverlay onClose={() => useWorld.setState({ overlay: null })} />}
          {overlay === "forge" && <ForgeOverlay onClose={() => useWorld.setState({ overlay: null })} />}
          {overlay === "console" && <HoloConsole onClose={() => useWorld.setState({ overlay: null })} />}
          {overlay === "babel" && <BabelUI />}
          {overlay === "hilbert" && <HilbertPanel onClose={() => useWorld.setState({ overlay: null })} />}
          {overlay === "guide" && <GuideBook onClose={() => useWorld.setState({ overlay: null })} />}
          {overlay === "cave" && <CavePanel onClose={() => useWorld.setState({ overlay: null })} />}
          {overlay === "monty" && <MontyPanel onClose={() => useWorld.setState({ overlay: null })} />}
          {overlay === "theseus" && <TheseusPanel onClose={() => useWorld.setState({ overlay: null })} />}
          {overlay === "maxwell" && <MaxwellPanel onClose={() => useWorld.setState({ overlay: null })} />}
          {overlay === "croom" && <ChineseRoomPanel onClose={() => useWorld.setState({ overlay: null })} />}
          {overlay === "paradox" && <ParadoxPanel onClose={() => useWorld.setState({ overlay: null })} />}
          {overlay === "battle" && battleKc && <BattleOverlay kc={battleKc as KcId} onClose={() => useWorld.setState({ overlay: null, battleKc: null })} />}
        </UiGuard>
        <UiGuard name="story" resetKey={scene}>
          <QuestDone />
          <DialogueOverlay />
        </UiGuard>
        <SceneWipe show={fade} kind={wipeKind} />
        {travel && (
          <WormholeTravel
            from={travel.from}
            to={travel.to}
            onSwap={() => arrive(travel.to as SceneId)}
            onDone={() => {
              setTitle({ id: travel.to, at: performance.now() });
              setTravel(null);
            }}
          />
        )}
        {started && <LoadingScreen armKey={`${scene}|${avatarId}`} scene={scene} />}
        {started && (
          <UiGuard name="music" resetKey={scene}>
            <ZoneMusic />
          </UiGuard>
        )}
        <UiGuard name="area-title" resetKey={title?.at}>
          <AreaTitle title={title} />
        </UiGuard>
        <Joystick />
        <UiGuard name="voxel-ui" resetKey={`${scene}|${overlay}`}>
          {scene === "expanse" && !overlay && <VoxelHud />}
          {scene === "expanse" && overlay === "craft" && <CraftPanel />}
        </UiGuard>
        {!started && (
          <StartScreen
            onStart={start}
            onResume={(id) => {
              // vào thẳng khu lần trước (đặt cảnh + chỗ xuất hiện trước khi bắt đầu — không bay qua Quảng trường),
              // đúng chỗ đứng an toàn lần trước nếu khu đó nhớ được (resumeSpot.ts)
              arrive(id);
              restoreSpot(id);
              start();
            }}
          />
        )}
      </div>
    </WorldApiContext.Provider>
  );
}

// ───────────── Fullscreen ─────────────

async function enterFullscreen(el: HTMLElement | null) {
  if (!el || document.fullscreenElement) return;
  try {
    await el.requestFullscreen?.({ navigationUI: "hide" });
    // Điện thoại: khoá ngang nếu trình duyệt cho phép (Android Chrome); iOS bỏ qua
    const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
    if (matchMedia("(pointer: coarse)").matches) await o.lock?.("landscape").catch(() => {});
  } catch {
    /* iPhone Safari không hỗ trợ — game vẫn chiếm trọn 100dvh */
  }
}

/** khu được phép "tiếp tục" thẳng khi vào game (thung lũng / hầm cần vào qua cổng có trạng thái riêng) */
const RESUMABLE: SceneId[] = ["expanse", "impossible", "siren", "babel", "paradox", "study", "torus", "coast", "bazaar", "archive", "factory"];

function StartScreen({ onStart, onResume }: { onStart: () => void; onResume: (id: SceneId) => void }) {
  const t = useT();
  const lang = useWorld((s) => s.lang);
  const last = usePrefs((s) => s.lastScene) as SceneId;
  const resume = RESUMABLE.includes(last) && TITLES[last] ? last : null;
  return (
    <div className="w-start absolute inset-0 z-50 flex flex-col items-center justify-end gap-4 bg-cover bg-center p-6 pb-[12vh] text-center" style={{ backgroundImage: `linear-gradient(180deg, rgba(12,16,48,.05) 30%, rgba(12,16,48,.85) 100%), url(${worldAsset("art/keyart_valley.webp")})` }}>
      <motion.div initial={{ y: 30, opacity: 0, skewX: -8 }} animate={{ y: 0, opacity: 1, skewX: -8 }} transition={{ type: "spring", stiffness: 200, damping: 20 }} className="w-title text-5xl sm:text-7xl">{t("title")}</motion.div>
      <p className="max-w-md text-sm text-white/85 sm:text-base">{t("tagline")}</p>
      <NameField onEnter={onStart} />
      <button
        type="button"
        onClick={onStart}
        className="w-btn w-btn--gold w-btn--lg"
      >
        <Sparkles size={20} className="mr-2 inline -translate-y-0.5" />
        {t("start")}
      </button>
      {resume && (
        <button type="button" onClick={() => onResume(resume)} className="w-btn w-btn--ghost">
          {lang === "vi" ? "Tiếp tục ở" : "Continue in"} {TITLES[resume].name[lang]}
        </button>
      )}
      <div className="flex gap-2">
        {(["en", "vi"] as const).map((l) => (
          <button
            key={l}
            type="button"
            onClick={() => {
              useWorld.setState({ lang: l });
              try {
                localStorage.setItem("world.lang", l);
              } catch {}
            }}
            className={`w-start__lang rounded-full px-3 py-1 text-xs font-black ${lang === l ? "bg-white text-indigo-950" : "bg-white/15 text-white"}`}
          >
            {l === "en" ? "English" : "Tiếng Việt"}
          </button>
        ))}
      </div>
      {/* màn cảm ứng không có phím Esc → câu riêng (chơi thử bản en · đợt sửa 2) */}
      <p className="text-[11px] text-white/60 pointer-coarse:hidden">{t("fullscreenNote")}</p>
      <p className="hidden text-[11px] text-white/60 pointer-coarse:block">{t("fullscreenNoteTouch")}</p>
      <Credit />
    </div>
  );
}

/** Vòng tròn phép lớn dưới chân khi đang thuần hoá */
const CA_OFFSET = new THREE.Vector2(0.0009, 0.0006);

/**
 * Bloom có ngưỡng đổi theo cảnh: ngưỡng là đối số khởi tạo của <Bloom> → đổi là tạo BloomEffect mới → EffectComposer dựng lại cả
 * chuỗi, biên dịch lại EffectMaterial + LuminanceMaterial (đo: 0,1–0,7 s mỗi lần đổi cảnh). Ở đây giữ một hiệu ứng, đặt ngưỡng
 * thẳng vào vật liệu độ sáng (uniform; THRESHOLD define giữ nguyên vì ngưỡng luôn > 0).
 */
function SceneBloom({ intensity, threshold }: { intensity: number; threshold: number }) {
  const ref = useRef<BloomEffect>(null);
  useLayoutEffect(() => {
    if (ref.current) ref.current.luminanceMaterial.threshold = threshold;
  }, [threshold]);
  return <Bloom ref={ref} intensity={intensity} luminanceThreshold={1.05} luminanceSmoothing={0.15} mipmapBlur />;
}

function BattleCircle() {
  const p = useWorld((s) => s.player);
  return <MagicCircle radius={2.4} position={[p.x, 0.05, p.z]} color="#ff9ecb" color2="#ffd27a" intensity={1.2} revealSpeed={1.5} spin={1.4} />;
}

/** Hộ thể của nhân vật loé lên khi đỡ đòn */
function PlayerShield() {
  const shieldAt = useWorld((s) => s.shieldAt);
  const scene = useWorld((s) => s.scene);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (performance.now() - shieldAt > 1000) return;
    setOn(true);
    const tm = setTimeout(() => setOn(false), 420);
    return () => clearTimeout(tm);
  }, [shieldAt]);
  if (!on || scene !== "hub") return null;
  const p = useWorld.getState().player;
  return <Shield radius={0.95} position={[p.x, p.y + 0.95, p.z]} color="#9fe6ff" />;
}

// ───────────── Điều khiển ─────────────

function isTyping(e: KeyboardEvent) {
  const el = e.target as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
}

function useKeyboard() {
  useEffect(() => {
    const keys = new Set<string>();
    const update = () => {
      // đang chuyển cảnh: đứng yên (phím giữ qua cổng tự lặp lại → đi tiếp ngay khi tới nơi)
      if (transitBusy()) {
        useWorld.setState({ input: { x: 0, y: 0, run: false } });
        return;
      }
      const x = (keys.has("d") || keys.has("arrowright") ? 1 : 0) - (keys.has("a") || keys.has("arrowleft") ? 1 : 0);
      const y = (keys.has("w") || keys.has("arrowup") ? 1 : 0) - (keys.has("s") || keys.has("arrowdown") ? 1 : 0);
      useWorld.setState({ input: { x, y, run: keys.has("shift") } });
    };
    const down = (e: KeyboardEvent) => {
      if (isTyping(e)) return;
      keys.add(e.key.toLowerCase());
      update();
    };
    const up = (e: KeyboardEvent) => {
      keys.delete(e.key.toLowerCase());
      update();
    };
    const blur = () => {
      keys.clear();
      update();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);
}

/** Joystick ảo cho màn hình cảm ứng */
function Joystick() {
  const [touch, setTouch] = useState(false);
  const base = useRef<HTMLDivElement>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const active = useRef<number | null>(null);
  const overlay = useWorld((s) => s.overlay);
  useEffect(() => setTouch(window.matchMedia("(pointer: coarse)").matches), []);
  if (!touch || overlay === "battle" || overlay === "museum" || overlay === "characters") return null;
  const R = 46;
  const move = (e: React.PointerEvent) => {
    if (active.current !== e.pointerId || !base.current || transitBusy()) return;
    const r = base.current.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2);
    let dy = e.clientY - (r.top + r.height / 2);
    const d = Math.hypot(dx, dy);
    if (d > R) {
      dx = (dx / d) * R;
      dy = (dy / d) * R;
    }
    setKnob({ x: dx, y: dy });
    useWorld.setState({ input: { x: dx / R, y: -dy / R, run: Math.min(1, d / R) > 0.92 } });
  };
  const end = () => {
    active.current = null;
    setKnob({ x: 0, y: 0 });
    useWorld.setState({ input: { x: 0, y: 0, run: false } });
  };
  return (
    <div
      ref={base}
      onPointerDown={(e) => {
        e.stopPropagation();
        active.current = e.pointerId;
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        move(e);
      }}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      className="w-joy absolute z-20 rounded-full border-2 border-white/40 bg-white/10 backdrop-blur"
    >
      <div className="absolute left-1/2 top-1/2 h-14 w-14 rounded-full bg-gradient-to-br from-white to-sky-200 shadow-lg" style={{ transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))` }} />
    </div>
  );
}
