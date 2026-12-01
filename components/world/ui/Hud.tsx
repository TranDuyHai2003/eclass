"use client";
/**
 * In-game HUD in the anime action-RPG idiom:
 *  - top-left: north-up minimap (canvas, 10 Hz) + realm chip + online count
 *  - top-right: three round glass buttons (emotes, menu, fullscreen); everything else lives in the menu sheet
 *  - bottom-centre: HP bar with a delayed "damage trail"
 *  - bottom-right: action pad — attack, skill (cooldown sweep), burst (energy ring), jump, weapon switch
 *  - right of centre: interact prompt with key cap
 * Every element is absolutely positioned with fixed sizes (no layout shift), scaled by --u and kept inside
 * the safe area (notches, rounded corners) via .w-hud padding.
 */
import { memo, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Binoculars, Box, ChevronsRight, ChevronsUp, Crosshair as Crosshair2, Hand, Home, Keyboard, Maximize2, Menu, Minimize2, Pickaxe, Repeat, Smile, Sparkles, Sword, Wind, X, type LucideIcon, Camera, Captions, CaptionsOff, Ellipsis, BookOpen, Info } from "lucide-react";
import { useWorld, useT } from "../store";
import { attackDown, attackUp, burst, cycleWeapon, dodge, jump, skill, useCombat, SKILL_CD, ENERGY_MAX, STAMINA_MAX, enemies, startAim, endAim, CHARGE_MS } from "../combat/combat";
import { MOVESETS } from "@/lib/world/combo";
import { togglePdxStyle, usePdxStyle } from "../scene/VoidHybrid";
import { useGfx } from "../gfx";
import { setPhoto, setPrefs, toggleLabels, usePrefs } from "./prefs";
import { fillKeys, keyOf } from "@/lib/world/prefs";
import { useKeyOf } from "../input/hints";
import { ZOOM_MAX, ZOOM_MIN, toggleScope, useScope, zoomBy } from "../scope";
import { useFlight, useRings } from "../flight";
import { LabCard } from "./LabCard";
import { WEAPON_DEFS, useBag, type WeaponId } from "../combat/items";
import { WaveWeaponHud } from "./WaveWeaponHud";
import { useCompact, useHintOff } from "./Paged";
import { BagButton, BagOverlay, PickupFeed, WeaponReveal } from "./Bag";
import { SigilButton, SigilOverlay } from "./Sigil";
import { ArchiveOverlay, QuestTracker } from "./Story";
import { useBossUi } from "../scene/Siren";
import { ExpanseBossHud } from "../bosses/BossHud";
import { netPeers, samplePeer } from "../net";
import { NetPill } from "./NetPill";
import { useEscLayer } from "./escStack";
import { useTransit, worldVisible } from "./transit";
import { PROMPT_HOLD_MS, stepPrompt, type PromptHold } from "@/lib/world/notify";
import { HUB_DESTS, HUB_DEST_BY_ID } from "@/lib/world/hubMap";
import { BigMap } from "./BigMap";
import { guideTo, openHubMap, useHubNav } from "./hubNav";
import { AVATAR_BY_ID, avatarText, worldAsset } from "@/lib/world/avatars";
import type { Lang } from "@/lib/world/i18n";
import { GrappleHud } from "../grapple/GrappleHud";
import { HoldButton } from "./HoldButton";
import { PartyStrip } from "../party/PartyLayer";
import { FriendsButton } from "../friends/FriendsLayer";
import { useParty } from "../party/party";
import { mateColor } from "@/lib/world/partyView";
import { qolToast } from "./notes";
import { ArchiveHud, drawArchiveMinimap } from "../scene/archive/ArchiveHud";

/** Biểu tượng vũ khí (ảnh vẽ tay kiểu anime; lucide chỉ dùng khi ảnh chưa tải) */
function WeaponGlyph({ id }: { id: WeaponId }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={worldAsset(`items/w_${id}.webp`)} alt="" draggable={false} className="w-skill__art" />;
}

export function Hud({ onInteract, readOnly, rootRef, onFullscreen }: { onInteract: () => void; readOnly: boolean; rootRef: React.RefObject<HTMLDivElement | null>; onFullscreen: () => void }) {
  const t = useT();
  // gợi ý phím sống (đổi phím / tay cầm) — vẽ lại cả HUD khi đổi
  useKeyOf();
  const scene = useWorld((s) => s.scene);
  const overlay = useWorld((s) => s.overlay);
  const creatures = useWorld((s) => s.state.creatures);
  const labelsOff = usePrefs((s) => s.hideLabels);
  const scopeOn = useScope((s) => s.on);
  const vi = useWorld((s) => s.lang === "vi");
  const [bag, setBag] = useState(false);
  const [sigil, setSigil] = useState(false);
  const [archive, setArchive] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      // đang gõ chữ (ô tìm Babel, ô số…) → không bật Túi / Thư khố / Phù chú
      const typing = !!(e.target as HTMLElement)?.closest?.("input,textarea,select,[contenteditable=true]");
      if ((e.key === "i" || e.key === "I" || e.key === "b" || e.key === "B") && !typing) setBag((v) => !v);
      if ((e.key === "j" || e.key === "J") && !e.repeat && !typing) setArchive((v) => !v);
      // bản đồ lớn Quảng trường (ui/BigMap.tsx)
      if ((e.key === "m" || e.key === "M") && !e.repeat && !typing && useWorld.getState().scene === "hub") openHubMap(!useHubNav.getState().open);
      if (e.key === "Escape") {
        openHubMap(false);
        setArchive(false);
        setBag(false);
        setSigil(false);
      }
      if ((e.key === "t" || e.key === "T") && !e.repeat && !typing && (["hub", "expanse", "siren"].includes(useWorld.getState().scene))) setSigil((v) => !v);
    };
    window.addEventListener("keydown", k);
    // Thư khố mở từ bảng Menu (ui/Settings.tsx)
    const arc = () => setArchive(true);
    window.addEventListener("world:archive", arc);
    return () => {
      window.removeEventListener("keydown", k);
      window.removeEventListener("world:archive", arc);
    };
  }, []);
  // Phép vẽ không dùng GamePanel → tự đăng ký Esc (Túi / Thư khố đăng ký qua GamePanel) — Esc chỉ đóng bảng trên cùng
  useEscLayer(sigil, () => setSigil(false));
  const [fs, setFs] = useState(false);
  useEffect(() => {
    const h = () => setFs(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", h);
    return () => document.removeEventListener("fullscreenchange", h);
  }, []);
  const armed = scene === "hub" || scene === "expanse" || scene === "siren";
  const feral = creatures.filter((c) => c.state === "feral").length;
  // Thung lũng / Bến Bình Lưu có HUD riêng (không bản đồ nhỏ, không nút tương tác / đánh)
  const hidden = scene === "valley" || scene === "factory";
  void rootRef;
  const compact = useCompact();
  const [more, setMore] = useState(false);
  // "N sinh vật hoang dã": báo vào hàng thông báo chung (ui/notes.ts) khi số tăng — chờ (đã vào, hết màn chờ / đường hầm,
  // không có bảng) rồi mới báo, trước đây dải riêng chạy hết 6 s sau màn chờ, không ai thấy. Chấm đỏ trên bản đồ nhỏ vẫn hiện.
  const [feralNew, setFeralNew] = useState(false);
  const feralSeen = useRef(0);
  useEffect(() => {
    if (feral > feralSeen.current) setFeralNew(true);
    feralSeen.current = feral;
    if (!feral) setFeralNew(false);
  }, [feral]);
  const visible = useTransit(worldVisible);
  useEffect(() => {
    if (!feralNew || !visible || overlay || scene !== "hub") return;
    setFeralNew(false);
    qolToast(t("feralBanner", { n: feral }), { key: "feral", kind: "warn", ms: 6000 });
  }, [feralNew, visible, overlay, scene, feral, t]);
  // nút phụ: hàng ngang trên máy tính, cột xổ xuống (⋯) trên điện thoại
  const quick = (
    <>
      {!hidden && <RoundBtn icon={Smile} label={t("emotes")} onClick={() => useWorld.setState({ overlay: "emotes" })} />}
      {!hidden && scene !== "babel" && <RoundBtn icon={Binoculars} label={`${vi ? "Ống nhòm" : "Binoculars"} (${keyOf("scope")})`} onClick={() => toggleScope()} />}
      {/* ngắm cảnh: ẩn chữ trên đầu (L) · chế độ chụp ảnh (P) */}
      <RoundBtn icon={labelsOff ? CaptionsOff : Captions} active={labelsOff} label={`${labelsOff ? (vi ? "Hiện chữ trên đầu" : "Show overhead text") : vi ? "Ẩn chữ trên đầu" : "Hide overhead text"} (${keyOf("labels")})`} onClick={toggleLabels} />
      <RoundBtn icon={Camera} label={`${vi ? "Chế độ chụp ảnh" : "Photo mode"} (${keyOf("photo")})`} onClick={() => setPhoto(true)} />
      <RoundBtn icon={fs ? Minimize2 : Maximize2} label={t("fullscreen")} onClick={onFullscreen} />
      {/* thoát game về trang chủ: tải lại trang đầy đủ để giải phóng WebGL / âm thanh */}
      {/* giữ để thoát (vòng giữ — không lỡ tay bấm mù mất phiên chơi) */}
      <HoldButton
        className="w-round"
        label={vi ? "Giữ để thoát về trang chủ" : "Hold to exit to home"}
        onDone={() => {
          if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
          window.location.assign("/home");
        }}
      >
        <Home strokeWidth={2.2} />
      </HoldButton>
    </>
  );
  return (
    <div className="w-hud">
      {!hidden && (
        <div className="w-topleft pointer-events-auto">
          <Minimap feral={scene === "hub" ? feral : 0} />
          <RealmChip readOnly={readOnly} />
          <QuestTracker />
          {/* tổ đội: bạn cùng tổ, realm của từng bạn, "Đi tới" (party/PartyLayer.tsx) */}
          <PartyStrip />
        </div>
      )}

      {/* Thanh trên phải. Điện thoại (gọn): Túi · Menu · ⋯ (các nút còn lại xổ xuống thành cột) — không đè bản đồ nhỏ */}
      <div className="w-topbar pointer-events-auto">
        {!hidden && <BagButton onOpen={() => setBag(true)} />}
        {/* bạn bè · online · nhắn riêng (friends/FriendsLayer.tsx) — chấm đỏ: tin chưa đọc / lời mời; chỉ khi server có */}
        <FriendsButton />
        {!compact && quick}
        <RoundBtn icon={Menu} label={t("menu")} onClick={() => setPrefs({ settings: "menu" })} />
        {compact && <RoundBtn icon={more ? X : Ellipsis} active={more} label={vi ? "Thêm" : "More"} onClick={() => setMore((v) => !v)} />}
        <AnimatePresence>
          {compact && more && (
            <motion.div className="w-topbar__more" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.16 }} onClick={() => setMore(false)}>
              {quick}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {!hidden && !overlay && !scopeOn && <InteractPrompt onInteract={onInteract} />}
      {(scene === "impossible" || scene === "siren") && !overlay && !scopeOn && <FlightHud />}
      {scene === "impossible" && !overlay && !scopeOn && <LabCard />}
      {armed && !overlay && !scopeOn && <HpBar raised={scene === "expanse"} />}
      {armed && !overlay && !scopeOn && <CombatFeedback />}
      {armed && !overlay && !scopeOn && <WaveWeaponHud />}
      {armed && !overlay && !scopeOn && <ActionPad blocks={scene === "expanse"} onSigil={() => setSigil(true)} />}
      <AnimatePresence>{scopeOn && <ScopeOverlay />}</AnimatePresence>
      {(scene === "paradox" || scene === "impossible") && !overlay && <PdxStyleToggle />}
      {(scene === "impossible" || scene === "paradox") && !overlay && (
        <div className="pointer-events-auto absolute bottom-[var(--pb)] right-[var(--pr)]">
          <SkillBtn icon={ChevronsUp} size={60} label={t("jump")} keycap={keyOf("jump")} onPress={jump} />
        </div>
      )}
      <DownVeil />
      <ControlsToast armed={armed} />

      {!hidden && <PickupFeed />}
      {/* Thư khố: la bàn lối ra + nút "Rời Thư khố" (chống kẹt) */}
      {scene === "archive" && !overlay && !scopeOn && <ArchiveHud />}
      {scene === "siren" && <BossBar />}
      {scene === "expanse" && !overlay && <ExpanseBossHud />}
      <Crosshair />
      {/* tơ nhện: nút cảm ứng + bảng đo (components/world/grapple) */}
      <GrappleHud />
      <WeaponReveal />
      <AnimatePresence>{bag && <BagOverlay onClose={() => setBag(false)} />}</AnimatePresence>
      <AnimatePresence>
        <BigMap />
      </AnimatePresence>
      <AnimatePresence>{sigil && armed && <SigilOverlay onClose={() => setSigil(false)} />}</AnimatePresence>
      <AnimatePresence>{archive && <ArchiveOverlay onClose={() => setArchive(false)} />}</AnimatePresence>
      <FpsMeter />
    </div>
  );
}

function RoundBtn({ icon: Icon, label, onClick, active, extra }: { icon: LucideIcon; label: string; onClick: () => void; active?: boolean; extra?: boolean }) {
  return (
    <motion.button type="button" whileTap={{ scale: 0.9 }} aria-label={label} title={label} onClick={onClick} className={`w-round ${active ? "w-round--on" : ""} ${extra ? "w-round--extra" : ""}`}>
      <Icon strokeWidth={2.2} />
    </motion.button>
  );
}

// ───────────── Minimap ─────────────

function Minimap({ feral = 0 }: { feral?: number }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const scene = useWorld((s) => s.scene);
  useEffect(() => {
    const c = cv.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const draw = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const css = c.clientWidth;
      if (c.width !== Math.round(css * dpr)) {
        c.width = c.height = Math.round(css * dpr);
      }
      const W = c.width;
      if (W < 8) return; // canvas chưa có kích thước (đang ẩn) → bỏ qua, tránh bán kính âm
      const R = W / 2;
      const w = useWorld.getState();
      const p = w.player;
      const scale = (R * 0.92) / (w.scene === "expanse" ? 34 : 18); // px mỗi mét
      ctx.clearRect(0, 0, W, W);
      ctx.save();
      ctx.beginPath();
      ctx.arc(R, R, R - 1, 0, Math.PI * 2);
      ctx.clip();
      const bg = ctx.createRadialGradient(R, R, R * 0.1, R, R, R);
      bg.addColorStop(0, "rgba(46,58,104,0.78)");
      bg.addColorStop(1, "rgba(18,22,43,0.82)");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, W);
      // Vòng lưới
      ctx.strokeStyle = "rgba(236,215,169,0.16)";
      ctx.lineWidth = dpr;
      for (const k of [0.33, 0.66]) {
        ctx.beginPath();
        ctx.arc(R, R, R * k, 0, Math.PI * 2);
        ctx.stroke();
      }
      const toMap = (x: number, z: number) => [R + (x - p.x) * scale, R + (z - p.z) * scale] as const;
      // Sảnh: vành quảng trường + cổng
      if (w.scene === "hub") {
        const [cx, cy] = toMap(0, 0);
        ctx.strokeStyle = "rgba(236,215,169,0.45)";
        ctx.lineWidth = 2 * dpr;
        ctx.beginPath();
        ctx.arc(cx, cy, 15 * scale, 0, Math.PI * 2);
        ctx.stroke();
        // cổng / cửa các khu: ngoài tầm thì ghim ở mép (vẫn thấy hướng)
        const edge = R - 6 * dpr;
        for (const d of HUB_DESTS) {
          if (d.kind !== "realm") continue;
          let [x, y] = toMap(d.mx ?? d.x, d.mz ?? d.z);
          const ox = x - R;
          const oy = y - R;
          const o = Math.hypot(ox, oy);
          if (o > edge) {
            x = R + (ox / o) * edge;
            y = R + (oy / o) * edge;
          }
          ctx.fillStyle = d.color;
          ctx.beginPath();
          ctx.moveTo(x, y - 4 * dpr);
          ctx.lineTo(x + 4 * dpr, y);
          ctx.lineTo(x, y + 4 * dpr);
          ctx.lineTo(x - 4 * dpr, y);
          ctx.fill();
        }
        // điểm đang dẫn đường: sao vàng to + vạch tới đó (ngoài tầm: ghim mép)
        const gd = useHubNav.getState().dest;
        if (gd) {
          const d = HUB_DEST_BY_ID[gd];
          let [x, y] = toMap(d.x, d.z);
          const ox = x - R;
          const oy = y - R;
          const o = Math.hypot(ox, oy);
          if (o > edge) {
            x = R + (ox / o) * edge;
            y = R + (oy / o) * edge;
          }
          ctx.strokeStyle = "rgba(255,224,138,0.85)";
          ctx.lineWidth = 2 * dpr;
          ctx.setLineDash([4 * dpr, 3 * dpr]);
          ctx.beginPath();
          ctx.moveTo(R, R);
          ctx.lineTo(x, y);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = "#ffe08a";
          ctx.strokeStyle = "#12162b";
          ctx.lineWidth = 1.5 * dpr;
          ctx.beginPath();
          for (let i = 0; i < 10; i++) {
            const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
            const rr = (i % 2 ? 3 : 7) * dpr;
            ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }
      // Thư khố: ô quanh người chơi + đường tới lối ra / cầu thang lên
      if (w.scene === "archive") drawArchiveMinimap(ctx, R, dpr, toMap, scale, p.x, p.z);
      // Quái
      for (const e of enemies) {
        if (e.deadAt) continue;
        const [x, y] = toMap(e.pos.x, e.pos.z);
        ctx.fillStyle = "#ff5d7a";
        ctx.beginPath();
        ctx.arc(x, y, 3 * dpr, 0, Math.PI * 2);
        ctx.fill();
      }
      // Người chơi khác (bạn cùng tổ: chấm to hơn, màu riêng từng bạn, viền trắng)
      const now = performance.now();
      const pv = useParty.getState().view;
      for (const peer of netPeers().values()) {
        const sp = samplePeer(peer, now);
        if (!sp) continue;
        const [x, y] = toMap(sp.x, sp.z);
        const mi = pv ? pv.members.findIndex((m) => m.id === peer.id) : -1;
        ctx.fillStyle = mi >= 0 ? mateColor(mi) : "#7fe3ff";
        ctx.beginPath();
        ctx.arc(x, y, (mi >= 0 ? 4.5 : 3) * dpr, 0, Math.PI * 2);
        ctx.fill();
        if (mi >= 0) {
          ctx.strokeStyle = "#fff";
          ctx.lineWidth = 1.5 * dpr;
          ctx.stroke();
        }
      }
      // Hình quạt tầm nhìn của máy quay
      const va = Math.atan2(-Math.cos(w.camYaw), -Math.sin(w.camYaw)); // hướng nhìn trên bản đồ (x=dx, y=dz)
      const cone = ctx.createRadialGradient(R, R, 0, R, R, R * 0.7);
      cone.addColorStop(0, "rgba(255,255,255,0.35)");
      cone.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(R, R);
      ctx.arc(R, R, R * 0.7, va - 0.55, va + 0.55);
      ctx.fill();
      ctx.restore();
      // Mũi tên người chơi
      ctx.save();
      ctx.translate(R, R);
      ctx.rotate(Math.atan2(Math.cos(w.playerYaw), Math.sin(w.playerYaw)) + Math.PI / 2);
      ctx.fillStyle = "#fff6dc";
      ctx.strokeStyle = "#3a2440";
      ctx.lineWidth = 1.5 * dpr;
      ctx.beginPath();
      ctx.moveTo(0, -7 * dpr);
      ctx.lineTo(5 * dpr, 6 * dpr);
      ctx.lineTo(0, 3 * dpr);
      ctx.lineTo(-5 * dpr, 6 * dpr);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };
    draw();
    const id = window.setInterval(draw, 100);
    return () => window.clearInterval(id);
  }, [scene]);
  const vi = useWorld((s) => s.lang === "vi");
  const guided = useHubNav((s) => s.dest);
  const inHub = scene === "hub";
  return (
    <div
      className="w-minimap"
      role={inHub ? "button" : undefined}
      aria-label={inHub ? (vi ? "Mở bản đồ (M)" : "Open map (M)") : undefined}
      title={inHub ? (vi ? "Mở bản đồ (M)" : "Open map (M)") : undefined}
      // chạm bản đồ nhỏ không được tính là đòn đánh / xoay máy quay bên dưới
      onPointerDown={inHub ? (e) => e.stopPropagation() : undefined}
      onClick={inHub ? () => openHubMap(true) : undefined}
      style={inHub ? { cursor: "pointer" } : undefined}
    >
      <canvas ref={cv} className="h-full w-full rounded-full" />
      {inHub && guided && (
        <button
          type="button"
          className="w-minimap__guide"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            guideTo(null);
          }}
          title={vi ? "Thôi dẫn đường" : "Stop guiding"}
        >
          {HUB_DEST_BY_ID[guided].name[vi ? "vi" : "en"].split(" · ")[0]} <X />
        </button>
      )}
      <span className="w-minimap__n">N</span>
      {/* sinh vật hoang dã: chấm đỏ có số (dải thông báo chỉ hiện lúc đầu) */}
      {feral > 0 && <span className="w-minimap__alert">{feral}</span>}
    </div>
  );
}

function RealmChip({ readOnly }: { readOnly: boolean }) {
  const t = useT();
  const scene = useWorld((s) => s.scene);
  const name = scene === "hub" ? t("plazaName") : scene === "expanse" ? t("expanseName") : scene === "impossible" ? t("impossibleName") : scene === "siren" ? t("sirenName") : scene === "babel" ? t("babelName") : scene === "paradox" ? t("paradoxName") : scene === "study" ? t("studyName") : scene === "vault" ? t("vaultName") : scene === "torus" ? t("torusName") : scene === "coast" ? t("coastName") : scene === "bazaar" ? t("bazaarName") : scene === "archive" ? t("archiveName") : t("title");
  return (
    <div className="flex items-center gap-[calc(var(--u)*6px)]">
      <span className="w-chip w-chip--gold">
        <span>{name}</span>
      </span>
      {/* máy chủ realtime: số người / "Đang kết nối lại…" (ui/NetPill.tsx) */}
      <NetPill />
      {readOnly && <span className="w-pill w-pill--rose">{t("viewOnly")}</span>}
    </div>
  );
}

// ───────────── Thanh máu ─────────────

function HpBar({ raised }: { raised: boolean }) {
  const hp = useCombat((s) => s.hp);
  const maxHp = useCombat((s) => s.maxHp);
  const avatar = useWorld((s) => s.avatar);
  // tên người chơi đã gõ (ô tên ở màn chọn nhân vật); chưa có thì mới dùng tên nhân vật
  const playerName = useWorld((s) => s.playerName);
  const lang = useWorld((s) => s.lang);
  const [trail, setTrail] = useState(hp);
  useEffect(() => {
    // Vệt trắng tụt chậm sau khi mất máu (thấy rõ lượng vừa mất)
    if (hp >= trail) {
      setTrail(hp);
      return;
    }
    const id = window.setTimeout(() => setTrail(hp), 450);
    return () => window.clearTimeout(id);
  }, [hp, trail]);
  const a = AVATAR_BY_ID[avatar];
  const r = hp / maxHp;
  return (
    <div className={`w-hp ${raised ? "w-hp--raised" : ""}`}>
      <div className="w-hp__row">
        <span className="w-hp__name">{playerName || (a ? avatarText(a, lang).name : "")}</span>
        <span className="w-hp__num">
          {Math.ceil(hp)} <span className="opacity-60">/ {maxHp}</span>
        </span>
      </div>
      <div className="w-hp__track">
        {/* vệt máu vừa mất nằm CHỒNG dưới thanh máu là cố ý → script dò chồng lấn bỏ qua */}
        <div className="w-hp__trail" data-audit-skip aria-hidden="true" style={{ width: `${(trail / maxHp) * 100}%` }} />
        <div className={`w-hp__fill ${r < 0.3 ? "w-hp__fill--low" : ""}`} style={{ width: `${r * 100}%` }} />
      </div>
    </div>
  );
}

/**
 * Kính + thước ngắm của ống nhòm: SVG TĨNH (mặt nạ có lọc Gaussian toàn màn hình) — tách riêng + memo + layer riêng
 * để không bị raster lại mỗi khi la bàn / khoảng cách đổi (trước đây vẽ lại theo từng khung xoay máy quay → cực lag).
 */
const ScopeGlass = memo(function ScopeGlass() {
  return (
    <div style={{ position: "absolute", inset: 0, willChange: "transform", contain: "strict" }}>
      {/* hai vòng kính (mép mềm) khoét trong nền tối — SVG mask, toạ độ vuông (luôn tròn) */}
      <svg className="w-scope__mask" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet">
        <defs>
          <filter id="scopeSoft" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="1.4" />
          </filter>
          <mask id="scopeHole" maskUnits="userSpaceOnUse" x="-500" y="-500" width="1100" height="1100">
            <rect x="-500" y="-500" width="1100" height="1100" fill="white" />
            <g filter="url(#scopeSoft)">
              <circle cx="34" cy="50" r="33" fill="black" />
              <circle cx="66" cy="50" r="33" fill="black" />
            </g>
          </mask>
        </defs>
        <rect x="-500" y="-500" width="1100" height="1100" fill="rgba(4,6,14,0.96)" mask="url(#scopeHole)" />
        <circle cx="34" cy="50" r="33" fill="none" stroke="rgba(140,210,255,.18)" strokeWidth="0.4" />
        <circle cx="66" cy="50" r="33" fill="none" stroke="rgba(140,210,255,.18)" strokeWidth="0.4" />
      </svg>
      <svg className="w-scope__reticle" viewBox="-100 -100 200 200">
        <circle r="38" fill="none" stroke="rgba(190,240,255,.55)" strokeWidth="0.8" />
        <path d="M-70 0H-12M12 0H70M0 -70V-12M0 12V70" stroke="rgba(190,240,255,.8)" strokeWidth="0.9" />
        {[-48, -36, -24, 24, 36, 48].map((x) => (
          <path key={x} d={`M${x} -3V3`} stroke="rgba(190,240,255,.7)" strokeWidth="0.8" />
        ))}
        {[-48, -36, -24, 24, 36, 48].map((y) => (
          <path key={`y${y}`} d={`M-3 ${y}H3`} stroke="rgba(190,240,255,.7)" strokeWidth="0.8" />
        ))}
        <circle r="1.6" fill="#ffd27a" />
      </svg>
    </div>
  );
});

/** Khung ống nhòm: mặt nạ hai vòng kính, thước ngắm, độ phóng, khoảng cách, la bàn, mục tiêu đang nhìn; thanh phóng cho điện thoại */
function ScopeOverlay() {
  const zoom = useScope((s) => s.zoom);
  const target = useScope((s) => s.target);
  const dist = useScope((s) => s.dist);
  // hướng nhìn (độ nguyên, 0 = bắc / −z, theo chiều kim đồng hồ) — chỉ re-render khi đổi ≥ 1°
  const heading = useWorld((s) => Math.round(((((-s.camYaw * 180) / Math.PI) % 360) + 360) % 360) % 360);
  const vi = useWorld((s) => s.lang === "vi");
  const dirs = vi ? ["B", "ĐB", "Đ", "ĐN", "N", "TN", "T", "TB"] : ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  const dir = dirs[Math.round(heading / 45) % 8];
  return (
    <motion.div className="w-scope" initial={{ opacity: 0, scale: 1.08 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 1.05 }} transition={{ duration: 0.25 }}>
      <ScopeGlass />
      <div className="w-scope__hud">
        <span className="w-scope__zoom">×{zoom.toFixed(1)}</span>
        <span>
          {dir} {Math.round(heading)}°
        </span>
        <span>{dist != null ? `${dist < 100 ? dist.toFixed(1) : Math.round(dist)} m` : "∞"}</span>
      </div>
      <AnimatePresence mode="wait">
        {target && (
          <motion.div key={target} className="w-scope__target" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <small>{vi ? "Đang quan sát" : "Observing"}</small>
            {target}
          </motion.div>
        )}
      </AnimatePresence>
      <div className="w-scope__ctrl pointer-events-auto">
        <button type="button" onClick={() => zoomBy(1 / 1.4)} aria-label="zoom out">
          −
        </button>
        <input type="range" min={Math.log(ZOOM_MIN)} max={Math.log(ZOOM_MAX)} step={0.01} value={Math.log(zoom)} onChange={(e) => useScope.setState({ zoom: Math.exp(Number(e.target.value)) })} />
        <button type="button" onClick={() => zoomBy(1.4)} aria-label="zoom in">
          +
        </button>
        <button type="button" className="w-scope__close" onClick={() => toggleScope(false)}>
          {`${vi ? "Thoát" : "Exit"} (${keyOf("scope")})`}
        </button>
      </div>
      <p className="w-scope__hint">{vi ? "Rê chuột / vuốt để nhìn quanh · lăn chuột để phóng" : "Move mouse / swipe to look · scroll to zoom"}</p>
    </motion.div>
  );
}

/** Bay lượn (sân Bất Khả): độ cao · tốc độ · đường bay vòng sáng (vòng / giờ / kỷ lục) · gợi ý điều khiển · vệt gió khi được đẩy */
function FlightHud() {
  const { enabled, soaring, alt, spd, boost } = useFlight();
  const { passed, total, startedAt, best, finishedAt, lastTime } = useRings();
  const vi = useWorld((s) => s.lang === "vi");
  const [now, setNow] = useState(0);
  const racing = passed > 0;
  useEffect(() => {
    if (!racing && !finishedAt) return;
    const id = window.setInterval(() => setNow(performance.now()), 100);
    return () => window.clearInterval(id);
  }, [racing, finishedAt]);
  const fmt = (ms: number) => `${Math.floor(ms / 60000)}:${((ms / 1000) % 60).toFixed(1).padStart(4, "0")}`;
  // gợi ý bay: chạm để tắt hẳn (nhớ trong prefs gợi ý — mỗi gợi ý một id), chữ theo cảm ứng / bàn phím
  const [takeoffOff, takeoffDismiss] = useHintOff("fly-takeoff");
  const [soarOff, soarDismiss] = useHintOff("fly-soar");
  const [touch, setTouch] = useState(false);
  useEffect(() => setTouch(window.matchMedia("(pointer: coarse)").matches), []);
  const hintOff = soaring ? soarOff : takeoffOff;
  const justDone = finishedAt > 0 && now - finishedAt < 6000;
  return (
    <>
      <AnimatePresence>
        {(soaring || racing || justDone) && (
          <motion.div className="w-fly" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
            {soaring && (
              <span className="w-fly__gauge">
                <b>{alt}</b> m <i /> <b>{Math.round(spd * 3.6)}</b> km/h
              </span>
            )}
            {racing && (
              <span className="w-fly__race">
                {vi ? "Vòng" : "Ring"} <b>{passed}</b>/{total} · {fmt(Math.max(0, now - startedAt))}
              </span>
            )}
            {!racing && justDone && (
              <span className="w-fly__race is-done">
                {vi ? "Về đích" : "Finished"} {fmt(lastTime)} {best !== null && Math.abs(best - lastTime) < 1 ? (vi ? "· KỶ LỤC MỚI" : "· NEW RECORD") : best !== null ? `· ${vi ? "kỷ lục" : "best"} ${fmt(best)}` : ""}
              </span>
            )}
            {!racing && !justDone && soaring && best !== null && <span className="w-fly__best">{vi ? "Kỷ lục vòng bay" : "Ring record"} {fmt(best)}</span>}
          </motion.div>
        )}
      </AnimatePresence>
      {enabled && !hintOff && (
      // gợi ý bay: chạm để tắt (tắt hẳn mọi gợi ý: Menu › Hiển thị › Hiện hướng dẫn)
      <button type="button" className="w-fly__hint pointer-events-auto" onClick={soaring ? soarDismiss : takeoffDismiss}>
        {soaring
          ? touch
            ? vi
              ? "Nhìn lên: bay lên · nhìn xuống: lao xuống · chạm Nhảy: gập cánh"
              : "Look up: climb · look down: dive · tap Jump: fold wings"
            : vi
              ? `Nhìn lên: bay lên · nhìn xuống: lao xuống · ${keyOf("dodge")}: tăng tốc · ${keyOf("jump")}: gập cánh`
              : `Look up: climb · look down: dive · ${keyOf("dodge")}: boost · ${keyOf("jump")}: fold wings`
          : vi
            ? "Nhảy rồi bấm nhảy lần nữa trên không để giang cánh bay"
            : "Jump, then press jump again in mid-air to spread your wings"}
        <X size={12} className="ml-1.5 inline -translate-y-px opacity-60" />
      </button>
      )}
      <div className={`w-fly__wind ${boost ? "is-on" : ""}`} />
    </>
  );
}

/** Công tắc phong cách Hư Không Nghịch Lý: lai siêu thực ↔ hoạt hình (cel) */
function PdxStyleToggle() {
  const real = usePdxStyle((s) => s.real);
  const vi = useWorld((s) => s.lang === "vi");
  return (
    <button type="button" onClick={togglePdxStyle} className="w-style-toggle pointer-events-auto" title={vi ? "Đổi phong cách đồ hoạ" : "Switch art style"}>
      <Sparkles size={14} />
      <span className={real ? "is-on" : ""}>{vi ? "Siêu thực" : "Hyper-real"}</span>
      <i />
      <span className={real ? "" : "is-on"}>{vi ? "Hoạt hình" : "Anime"}</span>
    </button>
  );
}

// ───────────── Phản hồi chiến đấu: thể lực, combo, đánh giá nhịp, Khúc xạ thời gian ─────────────

function CombatFeedback() {
  const stamina = useCombat((s) => s.stamina);
  const combo = useCombat((s) => s.combo);
  const comboAt = useCombat((s) => s.comboAt);
  const judge = useCombat((s) => s.judge);
  const slowAt = useCombat((s) => s.slowAt);
  // đồng hồ HUD (cập nhật 10 lần/giây) — để ẩn combo / lời đánh giá khi hết hạn
  const [now, setNow] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setNow(performance.now()), 100);
    return () => window.clearInterval(id);
  }, []);
  const showCombo = combo >= 2 && now - comboAt < 2600;
  const slow = now - slowAt < 2200;
  return (
    <>
      <div className={`w-stam ${stamina >= STAMINA_MAX - 0.5 ? "w-stam--full" : ""}`}>
        <div className="w-stam__fill" style={{ width: `${(stamina / STAMINA_MAX) * 100}%` }} />
      </div>
      <AnimatePresence>
        {showCombo && (
          <motion.div key="combo" className="w-combo" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}>
            <motion.b key={combo} initial={{ scale: 1.45 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 520, damping: 18 }}>
              {combo}
            </motion.b>
            <span>COMBO</span>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {judge && now - judge.at < 1100 && (
          <motion.div key={judge.at} className={`w-judge w-judge--${judge.kind}`} initial={{ opacity: 0, y: 10, scale: 0.8 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -12 }} transition={{ type: "spring", stiffness: 480, damping: 22 }}>
            {judge.text}
          </motion.div>
        )}
      </AnimatePresence>
      {slow && <div className="w-slowmo" key={slowAt} />}
    </>
  );
}

/** Thẻ "Thế võ" của vũ khí đang cầm: chuỗi đòn, tụ lực, kỹ năng, mẹo luyện */
function MovesetCard({ id, color, onClose }: { id: WeaponId; color: string; onClose: () => void }) {
  const lang = useWorld((s) => (s.lang === "vi" ? "vi" : "en"));
  const ms = MOVESETS[id];
  const vi = lang === "vi";
  // luật Nhịp dài → sau nút (i), thẻ mặc định gọn
  const [rule, setRule] = useState(false);
  return (
    <motion.div className="w-moves" style={{ ["--wc" as string]: color }} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }} onPointerDown={(e) => e.stopPropagation()}>
      <div className="w-moves__head">
        <b>{vi ? "Thế võ" : "Moveset"}</b>
        <button type="button" className={rule ? "is-on" : ""} onClick={() => setRule((v) => !v)} aria-label={vi ? "Luật Nhịp" : "Rhythm rules"}>
          <Info size={15} />
        </button>
        <button type="button" onClick={onClose} aria-label="close">
          <X size={15} />
        </button>
      </div>
      <ol className="w-moves__chain">
        {ms.chain.map((m, i) => (
          <li key={i}>
            <span>{i + 1}</span>
            {m.name[lang]}
          </li>
        ))}
      </ol>
      <div className="w-moves__row">
        <i>{vi ? "Giữ chuột" : "Hold"}</i> {ms.charged.name[lang]}
      </div>
      <div className="w-moves__row">
        <i>{keyOf("skill")}</i> {ms.skill.name[lang]}
      </div>
      <div className="w-moves__row">
        <i>{keyOf("dodge")}</i> {vi ? "Né · sát đòn = Khúc xạ thời gian" : "Dodge · last-moment = Time Refraction"}
      </div>
      <p className="w-moves__tip">{fillKeys(ms.tip[lang])}</p>
      {rule && (
      <p className="w-moves__rule">
        {vi
          ? "Nhịp: bấm nhát kế ngay khi vũ khí loé (sau mỗi nhát trúng) → +35% sát thương, nhát sau nhanh hơn; 3 Nhịp liền → nhát kết cường hoá. Bấm loạn ≥ 3 lần một nhát → mất Nhịp."
          : "Rhythm: press the next hit right as the weapon flashes (after each impact) → +35% damage, faster follow-up; 3 in a row → empowered finisher. Mashing ≥ 3 times in one hit breaks the Rhythm."}
      </p>
      )}
    </motion.div>
  );
}

// ───────────── Bảng hành động ─────────────

function ActionPad({ blocks, onSigil }: { blocks: boolean; onSigil: () => void }) {
  const t = useT();
  const lang = useWorld((s) => s.lang);
  const weapon = useCombat((s) => s.weapon);
  const energy = useCombat((s) => s.energy);
  const skillAt = useCombat((s) => s.skillAt);
  const loadout = useBag((s) => s.loadout).filter(Boolean) as WeaponId[];
  const curId = loadout[weapon % Math.max(1, loadout.length)] ?? "blade";
  const wp = WEAPON_DEFS[curId];
  const [touch, setTouch] = useState(false);
  useEffect(() => setTouch(window.matchMedia("(pointer: coarse)").matches), []);
  const fire = (d: "mine-start" | "mine-stop" | "place") => window.dispatchEvent(new CustomEvent("world-block", { detail: d }));
  const [moves, setMoves] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "h" && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) setMoves((v) => !v);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  return (
    <div className="w-pad" style={{ ["--wc" as string]: wp.color }}>
      <div className="w-pad__slot" style={{ right: "calc(var(--u) * 14px)", bottom: "calc(var(--u) * 14px)" }}>
        <SkillBtn icon={Sword} art={<WeaponGlyph id={curId} />} size={80} label={t("attack")} keycap={keyOf("attack")} onPress={attackDown} onRelease={attackUp} tone="attack" />
      </div>
      <div className="w-pad__slot" style={{ right: "calc(var(--u) * 104px)", bottom: "calc(var(--u) * 10px)" }}>
        <SkillBtn icon={Wind} size={58} label={t("skill")} keycap={keyOf("skill")} onPress={skill} cooldownFrom={skillAt} cooldownMs={SKILL_CD} />
      </div>
      <div className="w-pad__slot" style={{ right: "calc(var(--u) * 26px)", bottom: "calc(var(--u) * 106px)" }}>
        <SkillBtn icon={Sparkles} size={62} label={t("burst")} keycap={keyOf("burst")} onPress={burst} energy={energy / ENERGY_MAX} tone="burst" />
      </div>
      <div className="w-pad__slot" style={{ right: "calc(var(--u) * 100px)", bottom: "calc(var(--u) * 82px)" }}>
        <SkillBtn icon={ChevronsUp} size={50} label={t("jump")} keycap={keyOf("jump")} onPress={jump} />
      </div>
      <div className="w-pad__slot" style={{ right: "calc(var(--u) * 168px)", bottom: "calc(var(--u) * 14px)" }}>
        <SkillBtn icon={ChevronsRight} size={52} label={lang === "vi" ? "Né" : "Dodge"} keycap={keyOf("dodge")} onPress={dodge} />
      </div>
      <div className="w-pad__slot" style={{ right: "calc(var(--u) * 166px)", bottom: "calc(var(--u) * 78px)" }}>
        <motion.button type="button" whileTap={{ scale: 0.9 }} onClick={() => cycleWeapon(1)} className="w-weapon" aria-label={t("switchWeapon")} title={wp.name[lang as Lang] ?? wp.name.en}>
          <span className="w-weapon__inner">
            <Repeat strokeWidth={2.4} />
            <span className="w-weapon__dots">
              {loadout.map((w, i) => (
                <i key={w} style={{ background: i === weapon % loadout.length ? WEAPON_DEFS[w].color : "rgba(255,255,255,.35)" }} />
              ))}
            </span>
            <span className="w-key">{keyOf("weapon")}</span>
          </span>
        </motion.button>
      </div>
      <div className="w-pad__slot" style={{ right: "calc(var(--u) * 30px)", bottom: "calc(var(--u) * 176px)" }}>
        <SigilButton onOpen={onSigil} />
      </div>
      {curId === "bow" && (
        <div className="w-pad__slot" style={{ right: "calc(var(--u) * 92px)", bottom: "calc(var(--u) * 150px)" }}>
          <AimButton />
        </div>
      )}
      {blocks && touch && (
        <>
          {/* trên kim cương đổi vũ khí, không chạm nút Ping (cụm chat màn dọc) */}
          <div className="w-pad__slot" style={{ right: "calc(var(--u) * 160px)", bottom: "calc(var(--u) * 136px)" }}>
            <SkillBtn icon={Box} size={46} label={t("place")} onPress={() => fire("place")} />
          </div>
          <div className="w-pad__slot" style={{ right: "calc(var(--u) * 112px)", bottom: "calc(var(--u) * 146px)" }}>
            <SkillBtn icon={Pickaxe} size={46} label={t("break")} onPress={() => fire("mine-start")} onRelease={() => fire("mine-stop")} />
          </div>
        </>
      )}
      <AnimatePresence mode="popLayout">
        <motion.button key={weapon} type="button" onClick={() => setMoves((v) => !v)} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="w-weapon__name" title={`${lang === "vi" ? "Thế võ" : "Moveset"} (${keyOf("moves")})`}>
          {/* tên vũ khí + mở thẻ Thế võ — đặt TRÊN cụm nút (không đè nút Phép vẽ) */}
          <BookOpen />
          <span>{wp.name[lang as Lang] ?? wp.name.en}</span>
        </motion.button>
      </AnimatePresence>
      <AnimatePresence>{moves && MOVESETS[curId] && <MovesetCard id={curId} color={wp.color} onClose={() => setMoves(false)} />}</AnimatePresence>
    </div>
  );
}

function SkillBtn({
  icon: Icon,
  size,
  label,
  keycap,
  onPress,
  onRelease,
  cooldownFrom,
  cooldownMs,
  energy,
  hold,
  tone,
  art,
}: {
  art?: React.ReactNode;
  icon: LucideIcon;
  size: number;
  label: string;
  keycap?: string;
  onPress: () => void;
  onRelease?: () => void;
  cooldownFrom?: number;
  cooldownMs?: number;
  energy?: number;
  hold?: boolean;
  tone?: "attack" | "burst";
}) {
  const [left, setLeft] = useState(0);
  const holdRef = useRef<number | null>(null);
  useEffect(() => {
    if (!cooldownMs || cooldownFrom === undefined) return;
    const tick = () => setLeft(Math.max(0, cooldownMs - (performance.now() - cooldownFrom)));
    tick();
    const id = window.setInterval(tick, 100);
    return () => window.clearInterval(id);
  }, [cooldownFrom, cooldownMs]);
  const cd = cooldownMs ? left / cooldownMs : 0;
  const ready = energy === undefined || energy >= 1;
  const stop = () => {
    if (holdRef.current) window.clearInterval(holdRef.current);
    holdRef.current = null;
  };
  useEffect(() => stop, []);
  return (
    <motion.button
      type="button"
      aria-label={label}
      title={label}
      whileTap={{ scale: 0.88 }}
      onPointerDown={(e) => {
        e.stopPropagation();
        onPress();
        // Giữ nút tấn công = đánh liên hoàn
        if (hold) {
          stop();
          holdRef.current = window.setInterval(onPress, 120);
        }
      }}
      onPointerUp={() => (stop(), onRelease?.())}
      onPointerLeave={() => (stop(), onRelease?.())}
      onPointerCancel={() => (stop(), onRelease?.())}
      className={`w-skill ${tone ? `w-skill--${tone}` : ""} ${energy !== undefined && ready ? "w-skill--ready" : ""}`}
      style={{ width: `calc(var(--u) * ${size}px)`, height: `calc(var(--u) * ${size}px)` }}
    >
      {energy !== undefined && (
        <svg className="w-skill__ring" viewBox="0 0 100 100">
          <circle cx="50" cy="50" r="46" pathLength={100} className="w-skill__ring-bg" />
          <circle cx="50" cy="50" r="46" pathLength={100} className="w-skill__ring-fg" style={{ strokeDasharray: `${Math.min(1, energy) * 100} 100` }} />
        </svg>
      )}
      {art ?? <Icon className="w-skill__icon" strokeWidth={2.2} />}
      {cd > 0 && (
        <>
          <span className="w-skill__cd" style={{ background: `conic-gradient(rgba(10,12,28,.72) ${cd * 360}deg, transparent 0)` }} />
          <span className="w-skill__num">{(left / 1000).toFixed(1)}</span>
        </>
      )}
      {keycap && <span className="w-key">{keycap}</span>}
    </motion.button>
  );
}

// ───────────── Tương tác ─────────────

function InteractPrompt({ onInteract }: { onInteract: () => void }) {
  const nearby = useWorld((s) => s.nearby);
  // không nhấp nháy khi đi ngang mép vùng tương tác: vừa mất mục tiêu thì giữ thêm ~0,16 s (lib/world/notify.stepPrompt);
  // đổi sang mục tiêu khác: cùng một khung, chỉ đổi chữ (không hai khung chồng nhau lúc một cái đang trôi ra)
  const [hold, setHold] = useState<PromptHold<NonNullable<typeof nearby>>>({ shown: null, lostAt: 0 });
  useEffect(() => {
    setHold((h) => stepPrompt(h, nearby, performance.now()));
    if (nearby) return;
    const id = window.setTimeout(() => setHold((h) => stepPrompt(h, null, performance.now())), PROMPT_HOLD_MS + 20);
    return () => window.clearTimeout(id);
  }, [nearby]);
  const shown = hold.shown;
  return (
    <div className="w-prompt-at pointer-events-none absolute left-[57%] top-[44%]">
      <AnimatePresence>
        {shown && (
          <motion.button
            key="prompt"
            type="button"
            initial={{ opacity: 0, x: 18 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 18 }}
            transition={{ type: "spring", stiffness: 420, damping: 32 }}
            onClick={onInteract}
            className="w-prompt pointer-events-auto"
          >
            <span className="w-prompt__key">{keyOf("interact")}</span>
            <span className="w-prompt__body">
              <Hand size={15} strokeWidth={2.4} />
              <motion.span key={`${shown.kind}:${shown.id ?? ""}:${shown.label}`} className="truncate" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.14 }}>
                {shown.label}
              </motion.span>
            </span>
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}

function DownVeil() {
  const t = useT();
  const down = useCombat((s) => s.downUntil);
  const [on, setOn] = useState(false);
  useEffect(() => {
    // downUntil có thể bị RÚT NGẮN (bạn cùng tổ kéo dậy — party/party.ts) → luôn hẹn tắt, kể cả khi đã hết giờ
    const ms = down - performance.now();
    if (ms > 0) setOn(true);
    const id = window.setTimeout(() => setOn(false), Math.max(0, ms));
    return () => window.clearTimeout(id);
  }, [down]);
  return (
    <AnimatePresence>
      {on && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 flex items-center justify-center bg-[radial-gradient(circle,transparent_30%,rgba(90,10,40,.55))]">
          <span className="w-banner">
            <span>{t("recovering")}</span>
          </span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** phím trong gợi ý điều khiển — cùng thứ tự với nhãn trong i18n `controlsHint` (ngăn bằng " · ") */
const CONTROL_KEYS = ["move", "attack", "dodge", "skill", "burst", "interact", "help"] as const;

/**
 * Gợi ý điều khiển chiến đấu: chỉ ở cảnh có đánh nhau (`armed`), một dòng phím-nhãn, tự ẩn sau 9 s;
 * × = tắt hẳn (nhớ "world.hintsOff"); tắt mọi gợi ý: Menu › Hiển thị › Hiện hướng dẫn.
 */
function ControlsToast({ armed }: { armed: boolean }) {
  const t = useT();
  // thẻ hướng dẫn đang hiện thì nhường chỗ (cùng vị trí)
  const guide = usePrefs((s) => s.guide && s.tut < 0);
  const [off, dismiss] = useHintOff("controls");
  const [show, setShow] = useState(false);
  useEffect(() => setShow(window.matchMedia("(pointer: fine)").matches), []);
  // đếm 9 s chỉ khi thế giới đã hiện + đang ở cảnh chiến đấu + không bị thẻ hướng dẫn / thẻ tên khu (cùng giữa trên) che
  const visible = useTransit(worldVisible);
  const chap = useTransit((s) => s.chap);
  const ok = show && guide && visible && armed && !chap && !off;
  // đợi 1,5 s cho cảnh ổn định (thẻ tên khu thường bật ngay sau khi thế giới hiện) — không loé lên rồi tắt
  const [on, setOn] = useState(false);
  useEffect(() => {
    setOn(false);
    if (!ok) return;
    const a = window.setTimeout(() => setOn(true), 1500);
    const b = window.setTimeout(() => setShow(false), 1500 + 9000);
    return () => {
      window.clearTimeout(a);
      window.clearTimeout(b);
    };
  }, [ok]);
  const labels = t("controlsHint").split(" · ");
  return (
    <AnimatePresence>
      {on && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="w-toast w-ctl pointer-events-auto absolute left-1/2 top-[calc(var(--pt)+var(--u)*96px)] -translate-x-1/2" role="note">
          <Keyboard size={14} className="shrink-0" />
          <span className="w-ctl__keys">
            {CONTROL_KEYS.map((id, i) => (
              <span key={id} className="w-ctl__k">
                <kbd className="w-kbd">{keyOf(id)}</kbd>
                {labels[i]}
              </span>
            ))}
          </span>
          <button type="button" className="w-ctl__x" aria-label={t("hideForGood")} title={t("hideForGood")} onClick={dismiss}>
            <X size={14} />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Bộ đếm khung hình (bật trong cài đặt đồ hoạ) */
function FpsMeter() {
  const on = useGfx((s) => s.fps);
  const [fps, setFps] = useState(0);
  useEffect(() => {
    if (!on) return;
    let n = 0;
    let t0 = performance.now();
    let raf = 0;
    const loop = () => {
      n++;
      const now = performance.now();
      if (now - t0 >= 500) {
        setFps(Math.round((n * 1000) / (now - t0)));
        n = 0;
        t0 = now;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [on]);
  if (!on) return null;
  return <div className={`w-fps ${fps < 30 ? "is-low" : fps < 50 ? "is-mid" : ""}`}>{fps} FPS</div>;
}

function BossBar() {
  const lang = useWorld((st) => (st.lang === "vi" ? "vi" : "en"));
  const b = useBossUi();
  if (!b.on) return null;
  const ATK_NAME: Record<string, { en: string; vi: string }> = {
    standing: { en: "Standing Wave — stand on the nodes!", vi: "Sóng dừng — đứng ở nút sóng!" },
    beat: { en: "Beat Pulse — jump on the beat!", vi: "Nhịp phách — nhảy đúng nhịp!" },
    lissajous: { en: "Lissajous Comets — read the curve!", vi: "Sao chổi Lissajous — đọc đường cong!" },
    twin: { en: "Twin Nodes — break both within 1 s!", vi: "Nút giao thoa — phá cả hai trong 1 giây!" },
  };
  return (
    <div className="w-boss">
      <div className="w-boss__name">
        <span>{lang === "vi" ? "Nàng Tiên Cá Fourier" : "Fourier Siren"}</span>
        <i>{b.phase === 2 ? (lang === "vi" ? "Pha II" : "Phase II") : ""}</i>
      </div>
      <div className="w-boss__hp">
        <div style={{ width: `${(b.hp / b.maxHp) * 100}%` }} className={b.shield ? "is-shield" : ""} />
      </div>
      <div className="w-boss__coh">
        <div style={{ width: `${b.broken ? 100 : (b.coh / b.cohMax) * 100}%` }} className={b.broken ? "is-broken" : ""} />
      </div>
      {b.broken && <div className="w-boss__tag">{lang === "vi" ? "MẤT CỘNG HƯỞNG · sát thương ×1,5" : "DECOHERED · damage ×1.5"}</div>}
      {!b.broken && b.atk && <div className="w-boss__tag w-boss__tag--warn">{ATK_NAME[b.atk]?.[lang]}</div>}
      {b.dead && <div className="w-boss__tag">{lang === "vi" ? "Đã khôi phục Định lý Fourier!" : "Fourier's Theorem restored!"}</div>}
    </div>
  );
}

/** Tâm ngắm kiểu game bắn cung: chữ thập mảnh + vòng tích lực vàng (đầy sau 1 s) */
function Crosshair() {
  const aiming = useCombat((st) => st.aiming);
  const aimAt = useCombat((st) => st.aimAt);
  const [k, setK] = useState(0);
  useEffect(() => {
    if (!aiming) return;
    let raf = 0;
    const tick = () => {
      const v = Math.min(1, (performance.now() - aimAt) / CHARGE_MS);
      setK(v);
      // vòng đã đầy: thôi chạy rAF + setState mỗi khung trong lúc giữ ngắm
      if (v < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [aiming, aimAt]);
  if (!aiming) return null;
  return (
    <div className={`w-cross ${k >= 1 ? "is-full" : ""}`}>
      <svg viewBox="0 0 100 100">
        <circle cx="50" cy="50" r="30" pathLength={100} className="w-cross__bg" />
        <circle cx="50" cy="50" r="30" pathLength={100} className="w-cross__fg" style={{ strokeDasharray: `${k * 100} 100` }} />
        <path d="M50 30 V42 M50 58 V70 M30 50 H42 M58 50 H70" className="w-cross__lines" />
        <circle cx="50" cy="50" r="1.8" className="w-cross__dot" />
      </svg>
    </div>
  );
}

/** Nút ngắm (điện thoại): giữ để ngắm + tích lực, thả để bắn */
function AimButton() {
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.9 }}
      className="w-skill"
      style={{ width: "calc(var(--u) * 50px)", height: "calc(var(--u) * 50px)" }}
      onPointerDown={(e) => {
        e.stopPropagation();
        startAim();
      }}
      onPointerUp={() => endAim(true)}
      onPointerCancel={() => endAim(false)}
      aria-label="Aim"
    >
      <Crosshair2 className="w-skill__icon" strokeWidth={2.2} />
      <span className="w-key">RMB</span>
    </motion.button>
  );
}
