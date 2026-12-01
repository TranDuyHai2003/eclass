"use client";
/**
 * Làng Bến Mây — hướng dẫn đầu vào + mũi tên chỉ chỗ trong cảnh (chơi thử mù 1/12).
 *  • G4: thẻ hướng dẫn nhỏ kiểu game ở dải trên (không che cảnh, bỏ qua được): ra ruộng → cuốc → gieo → tưới → đợi lớn; mỗi bước
 *    có mũi tên vàng nhấp nhô trên đúng ô / đúng lối cần tới, ô công cụ cần cầm sáng nhịp. Logic thuần: lib/world/farm/farmTut.ts.
 *    Trong farm, thẻ hướng dẫn chung của thế giới (.w-tut) nhường chỗ (farmui.css) — về Quảng trường thì hiện tiếp.
 *  • G5: chạm dải "N ô đang héo" → máy quay quay về ô khát gần nhất + mũi tên cam trên ô + thông báo có hướng / khoảng cách,
 *    tay cầm sẵn bình tưới.
 */
import { useEffect, useMemo, useReducer, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { create } from "zustand";
import { useWorld } from "../../store";
import { sfx } from "@/lib/world/sfx";
import { keyOf } from "@/lib/world/prefs";
import { useTransit } from "../../ui/transit";
import { fxReducedMotion } from "../../fx/fxClock";
import { PLOT_TOP, farmGround, wayArrow, wayToField } from "@/lib/world/farm/farmLayout";
import { yawToward } from "@/lib/world/farm/farmCamera";
import { nearestThirsty, tileAt, type ActionKind, type Tool } from "@/lib/world/farm/farmSim";
import { fitBand } from "@/lib/world/farm/farmBubble";
import type { Box } from "@/lib/world/labelFit";
import { TUT_DONE, TUT_KEY, TUT_STEPS, parseTut, tutAfterAct, tutAfterMove, tutStart, tutTarget, type Cell } from "@/lib/world/farm/farmTut";
import { FARM, SIM, farmToast, syncFarm, useFarm } from "./farmState";
import { Footprints, Sprout } from "lucide-react";
import { ToolIcon } from "./farmIcons";

export const useFarmTut = create<{ step: number; target: Cell | null }>(() => ({ step: TUT_DONE, target: null }));
/** ô vừa cuốc / vừa gieo (bước sau chỉ đúng ô ấy) */
const MEM: { tilled?: Cell; planted?: Cell } = {};

/** mũi tên trong cảnh: hướng dẫn (vàng) hoặc ô khát (cam, có hạn giờ — đè lên mũi tên hướng dẫn) */
export const BEACON: { tut: Cell | null; warn: (Cell & { until: number }) | null } = { tut: null, warn: null };
/** máy quay tự quay về một điểm (chạm dải cảnh báo) */
const FOCUS = { x: 0, z: 0, until: 0 };

function saveTut(step: number) {
  try {
    localStorage.setItem(TUT_KEY, step < 0 ? "done" : String(step));
  } catch {
    /* chế độ riêng tư */
  }
}
function setStep(step: number) {
  const cur = useFarmTut.getState().step;
  if (step === cur) return;
  if (step > cur && cur >= 0) sfx.chime(1);
  useFarmTut.setState({ step, target: null });
  saveTut(step);
}
const INIT = { done: false };
export function tutInit() {
  INIT.done = true;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(TUT_KEY);
  } catch {
    /* riêng tư */
  }
  const step = tutStart(parseTut(raw), SIM.s);
  useFarmTut.setState({ step, target: null });
  if (step < 0 && raw === null) saveTut(step);
}
export function tutSkip() {
  sfx.uiBack();
  setStep(TUT_DONE);
  BEACON.tut = null;
}
/** farmPlay.doUse gọi sau mỗi hành động thành công trên ô */
export function tutAct(kind: ActionKind, x: number, z: number) {
  if (kind === "till") MEM.tilled = { x, z };
  if (kind === "plant") MEM.planted = { x, z };
  const st = useFarmTut.getState().step;
  if (st < 0) return;
  const onCrop = !!tileAt(SIM.s, x, z)?.crop;
  setStep(tutAfterAct(st, kind, onCrop));
}

/** gợi ý hướng tới ruộng theo màn hình ("Bậc đá ↖ 9 m" / "Ruộng ← 12 m"); trong ruộng thì nhắc quay mặt vào ô */
export function wayText(vi: boolean) {
  const w = useWorld.getState();
  const to = wayToField(w.player.x, w.player.z);
  if (!to) return vi ? "Quay mặt vào một ô ruộng" : "Face a plot";
  const { arrow, m } = wayArrow(w.player.x, w.player.z, to.x, to.z, w.camYaw);
  return to.via === "stairs" ? (vi ? `Bậc đá ${arrow} ${m} m` : `Stone steps ${arrow} ${m} m`) : vi ? `Ruộng ${arrow} ${m} m` : `Field ${arrow} ${m} m`;
}

/** công cụ bước này cần cầm (null = không cần) */
export function tutTool(step: number): Tool | null {
  const k = TUT_STEPS[step];
  return k === "till" ? "hoe" : k === "plant" ? "seed" : k === "water" ? "can" : null;
}

// ───────── G5: chạm dải cảnh báo → chỉ tới ô khát gần nhất ─────────
export function focusThirsty() {
  const vi = useWorld.getState().lang === "vi";
  const w = useWorld.getState();
  const n = nearestThirsty(SIM.s, w.player.x, w.player.z);
  if (!n) return;
  const now = performance.now();
  // mũi tên cam ở lại tới khi tưới xong ô (hoặc 30 s); người chơi còn ở bậc khác → mũi tên + máy quay chỉ LỐI lên ruộng trước
  BEACON.warn = { x: n.x, z: n.z, until: now + 30000 };
  const to = wayToField(w.player.x, w.player.z);
  const aim = to ?? n;
  FOCUS.x = aim.x;
  FOCUS.z = aim.z;
  FOCUS.until = now + 1100;
  if (SIM.s.tool !== "can") {
    SIM.s.tool = "can";
    syncFarm(true);
  }
  sfx.click();
  // máy quay sẽ quay về phía điểm cần tới → mũi tên chữ tính theo hướng nhìn SAU khi quay
  const yaw = Math.atan2(-(aim.x - w.player.x), -(aim.z - w.player.z));
  if (to) {
    const a = wayArrow(w.player.x, w.player.z, to.x, to.z, yaw);
    const via = to.via === "stairs" ? (vi ? "bậc đá" : "the stone steps") : vi ? "cổng ruộng" : "the field gate";
    farmToast(`Vào ruộng qua ${via} ${a.arrow} ${a.m} m. Tìm ô có mũi tên cam.`, `That plot is in the field. Take ${via} ${a.arrow} ${a.m} m, then find the orange arrow.`, n.level >= 3 ? "bad" : "warn");
  } else {
    const a = wayArrow(w.player.x, w.player.z, n.x, n.z, yaw);
    farmToast(`Ô cần tưới ở ${a.arrow} ${a.m} m, dưới mũi tên cam. Em đang cầm bình tưới.`, `The thirsty plot is ${a.arrow} ${a.m} m away, under the orange arrow. Your watering can is ready.`, n.level >= 3 ? "bad" : "warn");
  }
}

// ───────── vòng cập nhật (HUD) ─────────
function useTutLoop() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") Object.assign(window, { __farmTut: useFarmTut });
    const id = window.setInterval(() => {
      // đợi bản lưu farm nạp xong (người chơi cũ đã có cây tự trồng → không hiện hướng dẫn)
      if (!INIT.done) {
        if (!SIM.loaded) return;
        tutInit();
      }
      const st = useFarmTut.getState();
      if (st.step < 0) {
        BEACON.tut = null;
        return;
      }
      const p = useWorld.getState().player;
      let step = tutAfterMove(st.step, p.x, p.z);
      const target = tutTarget(step, SIM.s, p.x, p.z, st.target, MEM);
      // bước tưới mà không còn ô nào khô (đã tưới trước khi gieo / mưa…): sang bước đợi lớn
      if (TUT_STEPS[step] === "water" && !target && MEM.planted) step = 4;
      if (step !== st.step) setStep(step);
      else if (target?.x !== st.target?.x || target?.z !== st.target?.z) useFarmTut.setState({ target });
      BEACON.tut = step === useFarmTut.getState().step ? target : null;
    }, 200);
    return () => {
      window.clearInterval(id);
      INIT.done = false;
      BEACON.tut = null;
    };
  }, []);
}

/** chữ của bước (vi / en, điện thoại / máy tính) */
function stepText(step: number, vi: boolean, touch: boolean, tool: Tool, can: number): { title: string; body: string } {
  const use = keyOf("interact");
  const k = TUT_STEPS[step];
  const need = tutTool(step);
  const pick = (n: number, nameVi: string, nameEn: string) =>
    touch ? (vi ? `Chạm ${nameVi} trong vòng công cụ.` : `Tap the ${nameEn} in the tool ring.`) : vi ? `Nhấn ${n} để cầm ${nameVi}.` : `Press ${n} to hold the ${nameEn}.`;
  const press = touch ? (vi ? "chạm nút tròn lớn" : "tap the big round button") : vi ? `nhấn ${use}` : `press ${use}`;
  switch (k) {
    case "walk":
      return { title: vi ? "Ra ruộng" : "Head to the field", body: vi ? `Đi theo mũi tên vàng. ${wayText(vi)}` : `Follow the gold arrow: ${wayText(vi)}` };
    case "till":
      return { title: vi ? "Cuốc đất" : "Till the soil", body: need && tool !== need ? pick(1, "Cuốc", "hoe") : vi ? `Quay về ô có mũi tên rồi ${press}.` : `Face the plot under the arrow, then ${press}.` };
    case "plant":
      return { title: vi ? "Gieo hạt" : "Plant seeds", body: need && tool !== need ? pick(3, "Hạt giống", "seed bag") : vi ? `Để gieo vào ô vừa cuốc, ${press}.` : `Plant in the tilled plot: ${press}.` };
    case "water":
      if (tool === "can" && can <= 0) return { title: vi ? "Tưới nước" : "Water it", body: vi ? "Bình cạn rồi. Ra ao hoặc kênh múc thêm nước." : "The can is empty. Refill it at the pond or the stream." };
      return { title: vi ? "Tưới nước" : "Water it", body: need && tool !== need ? pick(2, "Bình tưới", "watering can") : vi ? `Để tưới ô vừa gieo, ${press}.` : `Water the new seed: ${press}.` };
    default:
      return {
        title: vi ? "Đợi cây lớn" : "Let it grow",
        body: vi ? "Cây lớn dần theo giờ trong game. Tưới mỗi ngày. Tối về nhà ngủ." : "Plants grow with in-game time. Water them every day and sleep at home at night.",
      };
  }
}

/** thẻ hướng dẫn (HUD farm, dải trên — không che giữa màn) */
/** ô HUD thẻ hướng dẫn / cột thông báo phải tránh (bản đồ nhỏ, nhiệm vụ ghim, nút góc phải của thế giới, nút phụ farm, thẻ ô) */
const AVOID_HUD = ".w-hud .w-round, .w-minimap, .w-quest, .fm-side > *, .fm-tile, .fm-pad > *";
/** xếp thẻ (và cột thông báo ngay dưới) vào khe trống dưới bảng giờ — lib/world/farm/farmBubble.ts fitBand */
function placeTut(el: HTMLElement) {
  const root = el.closest<HTMLElement>(".fm-root");
  if (!root) return;
  const R = root.getBoundingClientRect();
  const probe = document.createElement("div");
  probe.style.cssText = "position:absolute;left:0;top:0;width:0;height:0;visibility:hidden;padding:0 env(safe-area-inset-right,0px) 0 env(safe-area-inset-left,0px)";
  root.appendChild(probe);
  const cs = getComputedStyle(probe);
  const margin = 12 + Math.max(parseFloat(cs.paddingLeft) || 0, parseFloat(cs.paddingRight) || 0);
  probe.remove();
  const st = root.querySelector(".fm-status")?.getBoundingClientRect();
  const top0 = (st && st.height ? st.bottom - R.top : 10) + 6;
  const avoid: Box[] = [];
  for (const a of document.querySelectorAll<HTMLElement>(AVOID_HUD)) {
    const r = a.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) avoid.push({ L: r.left - R.left, T: r.top - R.top, R: r.right - R.left, B: r.bottom - R.top });
  }
  const p = fitBand(R.width, top0, el.offsetHeight || 52, avoid, Math.min(300, R.width - 2 * margin), 480, margin);
  Object.assign(el.style, { left: `${p.x}px`, top: `${p.top}px`, width: `${p.w}px`, transform: "none" });
  const ts = root.querySelector<HTMLElement>(".fm-toasts");
  if (ts) {
    const t = fitBand(R.width, p.top + el.offsetHeight + 6, 90, avoid, Math.min(260, R.width - 2 * margin), 440, margin);
    Object.assign(ts.style, { left: `${t.x}px`, top: `${t.top}px`, width: `${t.w}px`, transform: "none" });
  }
}
function useTutPlace(ref: RefObject<HTMLDivElement | null>, on: boolean, step: number) {
  useEffect(() => {
    if (!on) return;
    const run = () => ref.current && placeTut(ref.current);
    const raf = requestAnimationFrame(run);
    const id = window.setInterval(run, 250);
    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(id);
      // thẻ tắt: trả cột thông báo về chỗ mặc định (CSS)
      const ts = document.querySelector<HTMLElement>(".fm-toasts");
      if (ts) for (const k of ["left", "top", "width", "transform"] as const) ts.style[k] = "";
    };
  }, [ref, on, step]);
}

export function FarmTutCard({ vi, touch }: { vi: boolean; touch: boolean }) {
  useTutLoop();
  const step = useFarmTut((s) => s.step);
  const ref = useRef<HTMLDivElement>(null);
  const tool = useFarm((s) => s.hud.tool);
  const can = useFarm((s) => s.hud.can);
  // chữ chỉ đường đổi theo bước chân / góc máy quay → vẽ lại theo vòng 200 ms của target
  useFarmTut((s) => s.target);
  useFarm((s) => s.hud.min10);
  // bước "Ra ruộng": khoảng cách / mũi tên đổi theo từng bước chân — trước chỉ vẽ lại theo phút game nên thẻ ghi "Ruộng ← 8 m"
  // trong khi chip cạnh nút ghi "↙ 3 m" (chơi thử bản en · đợt sửa 2). Dò 250 ms, chỉ vẽ lại khi chữ thật sự đổi.
  const [, redraw] = useReducer((x: number) => x + 1, 0);
  const wayRef = useRef("");
  useEffect(() => {
    if (step !== 0) return;
    const id = window.setInterval(() => {
      const w = wayText(vi);
      if (w !== wayRef.current) {
        wayRef.current = w;
        redraw();
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [step, vi]);
  const chap = useTransit((s) => s.chap);
  useTutPlace(ref, step >= 0 && !chap, step);
  if (step < 0 || chap) return null;
  const { title, body } = stepText(step, vi, touch, tool, can);
  const last = step === TUT_STEPS.length - 1;
  const need = tutTool(step);
  return (
    <div ref={ref} className="fm-tut pointer-events-auto" role="status" aria-live="polite" key={step}>
      <span className="fm-tut__ico" aria-hidden="true">
        {need ? <ToolIcon tool={need} size={26} /> : last ? <Sprout size={22} /> : <Footprints size={22} />}
      </span>
      <span className="fm-tut__txt">
        <b>
          {title}
          <i>
            {step + 1}/{TUT_STEPS.length}
          </i>
        </b>
        <span>{body}</span>
      </span>
      <button type="button" className={`fm-tut__btn${last ? " is-gold" : ""}`} onClick={last ? () => setStep(TUT_DONE) : tutSkip} aria-label={last ? (vi ? "Xong phần hướng dẫn" : "Finish the guide") : vi ? "Bỏ qua hướng dẫn trồng trọt" : "Skip the farming guide"}>
        {last ? (vi ? "Xong" : "Done") : vi ? "Bỏ qua" : "Skip"}
      </button>
    </div>
  );
}

// ───────── mũi tên trong cảnh ─────────
function arrowTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  // mũi tên chỉ xuống: thân bo tròn + đầu nhọn, viền nâu đậm (đọc được trên trời / cỏ), vệt sáng mặt trên
  const path = () => {
    g.beginPath();
    g.moveTo(44, 10);
    g.lineTo(84, 10);
    g.quadraticCurveTo(90, 10, 90, 16);
    g.lineTo(90, 62);
    g.lineTo(112, 62);
    g.quadraticCurveTo(119, 63, 114, 69);
    g.lineTo(69, 116);
    g.quadraticCurveTo(64, 121, 59, 116);
    g.lineTo(14, 69);
    g.quadraticCurveTo(9, 63, 16, 62);
    g.lineTo(38, 62);
    g.lineTo(38, 16);
    g.quadraticCurveTo(38, 10, 44, 10);
    g.closePath();
  };
  path();
  g.lineJoin = "round";
  g.lineWidth = 12;
  g.strokeStyle = "#3b2a20";
  g.stroke();
  const grad = g.createLinearGradient(0, 10, 0, 118);
  grad.addColorStop(0, "#ffffff");
  grad.addColorStop(0.35, "#f4f4f4");
  grad.addColorStop(1, "#d8d8d8");
  g.fillStyle = grad;
  path();
  g.fill();
  g.fillStyle = "rgba(255,255,255,0.85)";
  g.fillRect(46, 18, 8, 40);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const GOLD = new THREE.Color("#ffc93d");
const ORANGE = new THREE.Color("#ff7a2e");
const _y = { v: 0 };

/** mũi tên vàng (hướng dẫn) / cam (ô khát) nhấp nhô trên điểm cần tới + vòng sáng loang trên mặt đất; quay máy quay khi chạm dải cảnh báo */
export function FarmBeacon() {
  const { tex, sprite, ring, ringMat } = useMemo(() => {
    const tex = arrowTexture();
    const sm = new THREE.SpriteMaterial({ map: tex, color: GOLD, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
    const sprite = new THREE.Sprite(sm);
    sprite.renderOrder = 30;
    sprite.center.set(0.5, 0);
    const rg = new THREE.RingGeometry(0.36, 0.5, 40);
    rg.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const ring = new THREE.Mesh(rg, ringMat);
    ring.renderOrder = 9;
    return { tex, sprite, ring, ringMat };
  }, []);
  useEffect(
    () => () => {
      tex.dispose();
      (sprite.material as THREE.SpriteMaterial).dispose();
      ring.geometry.dispose();
      ringMat.dispose();
    },
    [tex, sprite, ring, ringMat],
  );
  const grp = useRef<THREE.Group>(null);
  useFrame(({ clock }, rawDt) => {
    const now = performance.now();
    const s = useWorld.getState();
    // máy quay quay về ô khát (không khi đang quy hoạch — máy quay theo nấc)
    if (FOCUS.until > now && !FARM.on) {
      const want = Math.atan2(-(FOCUS.x - s.player.x), -(FOCUS.z - s.player.z));
      s.camYaw = fxReducedMotion() ? want : yawToward(s.camYaw, want, Math.min(1, rawDt * 6));
    }
    const wt = BEACON.warn ? tileAt(SIM.s, BEACON.warn.x, BEACON.warn.z) : null;
    // hết hạn / ô đã tưới (hoặc không còn cây) → tắt mũi tên cam
    if (BEACON.warn && (BEACON.warn.until < now || !wt?.crop || wt.crop.dead || wt.wet > 0)) BEACON.warn = null;
    // ô khát ở ruộng mà người chơi còn ở bậc khác: mũi tên cam đứng ở lối lên (bậc đá / cổng ruộng) trước
    const way = BEACON.warn ? wayToField(s.player.x, s.player.z) : null;
    const b = way ? { x: way.x, z: way.z } : (BEACON.warn ?? BEACON.tut);
    const g = grp.current;
    if (!g) return;
    g.visible = !!b;
    if (!b) return;
    const warn = !!BEACON.warn;
    const tile = !!tileAt(SIM.s, b.x, b.z);
    _y.v = farmGround(b.x, b.z) + (tile ? PLOT_TOP : 0);
    g.position.set(b.x, _y.v, b.z);
    const still = fxReducedMotion();
    const t = clock.elapsedTime;
    const bob = still ? 0 : Math.sin(t * 3.2) * 0.12;
    // xa thì to hơn chút (vẫn đọc được khi chỉ lối ở cuối khung nhìn)
    const d = Math.hypot(b.x - s.player.x, b.z - s.player.z);
    const k = 0.55 + Math.min(0.5, d * 0.03);
    sprite.position.set(0, 1.15 + bob, 0);
    sprite.scale.set(k, k, 1);
    (sprite.material as THREE.SpriteMaterial).color.copy(warn ? ORANGE : GOLD);
    const pulse = still ? 0.5 : (t * 0.9) % 1;
    ring.scale.setScalar(0.85 + pulse * 0.7);
    ringMat.opacity = 0.85 * (1 - pulse * 0.85);
    ringMat.color.copy(warn ? ORANGE : GOLD);
  });
  return (
    <group ref={grp} name="perf:beacon" visible={false}>
      <primitive object={sprite} />
      <primitive object={ring} position={[0, 0.04, 0]} />
    </group>
  );
}
