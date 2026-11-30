"use client";
/**
 * World-space labels drawn in ONE DOM layer (instead of one React root per drei <Html>):
 * no React 19 "synchronously unmount a root" errors, and much cheaper per frame.
 * - <Label3D> (inside the Canvas) registers an anchor object + text.
 * - <LabelProjector/> (inside the Canvas) projects anchors to screen each frame.
 * - <LabelLayer/> (outside the Canvas) provides the DOM container.
 * "Ẩn chữ trên đầu" (phím L) / chế độ chụp ảnh (ui/prefs.ts): nhãn không được chiếu (đỡ CPU), số sát thương bay vẫn hiện
 * (chế độ ảnh ẩn cả lớp bằng CSS). Ống nhòm vẫn chọn mục tiêu theo nhãn dù đang ẩn.
 * `fit` (nhãn kiểu thẻ — nhà máy, UI lượt 3): nhãn tự KẸP vào trong màn (chừa vùng an toàn / tai thỏ), mũi nhọn dưới thẻ trượt
 * theo điểm neo; neo ra khỏi màn → thu gọn (chữ `short`) + mũi tên chỉ hướng ở mép; nhãn fit đè nhau / đè HUD có
 * [data-label-avoid] → nhãn ưu tiên thấp hơn (prio, rồi xa hơn) tạm ẩn (mờ dần). Không bật `fit` = hành vi cũ.
 */
import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { SCOPE, useScope } from "../scope";
import { PREFS } from "./prefs";
import { declutter, placeTag, wantShort, type Box, type Safe, type TagPlace } from "@/lib/world/labelFit";

type Variant = "default" | "small" | "warn" | "name" | "math" | "tag" | "tagWarn";
interface Entry {
  obj: THREE.Object3D;
  el: HTMLDivElement;
  scale: number;
  /** quá khoảng này thì ẩn (mờ dần 6 m cuối) — tên NPC chỉ hiện khi đứng gần, đỡ rối và đỡ "nhìn xuyên tường" */
  maxDist: number;
  /** giá trị CSS đã ghi lần trước — chỉ ghi DOM khi đổi (nhãn ẩn không bị ghi opacity = "0" mỗi khung) */
  op: string;
  tf: string;
  /** nhãn kiểu thẻ tự kẹp vào màn / thu gọn / ẩn khi trùng (xem đầu tệp) */
  fit?: { short?: string; prio: number };
  /** chữ đầy đủ (đổi sang `fit.short` khi thu gọn) */
  full?: string;
  /** cỡ đo được (px, chưa nhân tỉ lệ); −1 = cần đo lại (đổi chữ) */
  w: number;
  h: number;
  /** trạng thái kẹp ghi lần trước (chỉ ghi DOM khi đổi) */
  side: string;
  short: boolean;
  hid: boolean;
}
const entries = new Set<Entry>();
let container: HTMLDivElement | null = null;
const pending: Entry[] = [];

const CLASS: Record<Variant, string> = {
  default: "rounded-full bg-white/85 px-3 py-1 text-sm font-black text-indigo-900 shadow-lg",
  small: "rounded-full bg-white/85 px-2.5 py-0.5 text-xs font-bold text-indigo-900 shadow",
  warn: "rounded-full bg-rose-500/85 px-2.5 py-0.5 text-xs font-black text-white shadow",
  name: "rounded-full bg-[#12162b]/75 px-2.5 py-0.5 text-[11px] font-black italic text-[#ecd7a9] ring-1 ring-[#ecd7a9]/50",
  math: "rounded-full px-3 py-1 text-sm font-black text-white shadow-lg",
  // thẻ nhãn kiểu Endfield (vẽ ở factory/ui/ui3.css — .w-lbl-tag)
  tag: "w-lbl-tag",
  tagWarn: "w-lbl-tag w-lbl-tag--warn",
};

export function LabelLayer() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    container = ref.current;
    for (const e of pending.splice(0)) container?.appendChild(e.el);
    return () => {
      container = null;
    };
  }, []);
  return <div ref={ref} className="w-labels pointer-events-none absolute inset-0 z-[15] overflow-hidden" />;
}

/** Nhãn gắn vào một điểm trong cảnh; onEl cho phép cập nhật chữ/màu mỗi khung hình (không re-render) */
export function Label3D({
  text,
  position = [0, 0, 0],
  variant = "default",
  scale = 1,
  maxDist,
  onEl,
  fit,
  short,
  prio = 0,
}: {
  text?: string;
  position?: [number, number, number];
  variant?: Variant;
  scale?: number;
  maxDist?: number;
  onEl?: (el: HTMLDivElement) => void;
  /** kẹp vào màn / thu gọn / ẩn khi trùng (nhãn kiểu thẻ) */
  fit?: boolean;
  /** chữ thu gọn khi điểm neo ra khỏi màn (chỉ khi fit) */
  short?: string;
  /** ưu tiên giữ lại khi các nhãn fit đè nhau (lớn hơn = giữ) */
  prio?: number;
}) {
  const anchor = useRef<THREE.Group>(null);
  const entry = useRef<Entry | null>(null);
  useEffect(() => {
    if (!anchor.current) return;
    const el = document.createElement("div");
    el.className = `absolute left-0 top-0 whitespace-nowrap will-change-transform ${CLASS[variant]}`;
    el.style.opacity = "0";
    const e: Entry = { obj: anchor.current, el, scale, maxDist: maxDist ?? (variant === "name" ? 24 : 60), op: "0", tf: "", fit: fit ? { short, prio } : undefined, w: -1, h: 0, side: "", short: false, hid: false };
    entry.current = e;
    entries.add(e);
    if (container) container.appendChild(el);
    else pending.push(e);
    onEl?.(el);
    return () => {
      entries.delete(e);
      el.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variant]);
  useEffect(() => {
    const e = entry.current;
    if (!e || text === undefined) return;
    e.full = text;
    if (e.fit) {
      e.fit.short = short;
      setFitText(e);
    } else e.el.textContent = text;
  }, [text, short]);
  useEffect(() => {
    if (entry.current?.fit) entry.current.fit.prio = prio;
  }, [prio]);
  return <group ref={anchor} position={position} />;
}

const P = new THREE.Vector3();
const C = new THREE.Vector3();

/** Số sát thương / chữ bay lên rồi mờ dần (pool DOM, không qua React) */
interface Floater {
  pos: THREE.Vector3;
  el: HTMLDivElement;
  born: number;
  dx: number;
}
const floaters: Floater[] = [];
const FLOAT_CLASS = {
  dmg: "w-float",
  crit: "w-float w-float--crit",
  hurt: "w-float w-float--hurt",
  info: "w-float w-float--info",
} as const;
export function floatText(pos: THREE.Vector3, text: string, kind: keyof typeof FLOAT_CLASS = "dmg") {
  if (!container) return;
  const el = document.createElement("div");
  el.className = `absolute left-0 top-0 ${FLOAT_CLASS[kind]}`;
  // phần tử con để "nảy" bằng CSS (transform của phần tử ngoài do JS đặt theo vị trí 3D)
  const inner = document.createElement("span");
  inner.textContent = text;
  el.appendChild(inner);
  container.appendChild(el);
  floaters.push({ pos: pos.clone(), el, born: performance.now(), dx: (Math.random() - 0.5) * 40 });
  if (floaters.length > 40) floaters.shift()?.el.remove();
}
const FLOAT_MS = 900;

/** Nhãn DOM không tự theo visible của cây cảnh → kiểm cả tổ tiên (vd. sân bị ẩn khi đang ở trong bốt) */
function worldVisible(o: THREE.Object3D | null) {
  for (let c = o; c; c = c.parent) if (!c.visible) return false;
  return true;
}
function setOp(e: Entry, v: string) {
  if (e.op !== v) e.el.style.opacity = e.op = v;
}

/** chữ của nhãn fit (đầy đủ / thu gọn) — đổi chữ thì đo lại cỡ ở khung sau */
function setFitText(e: Entry) {
  const t = e.short && e.fit?.short ? e.fit.short : (e.full ?? "");
  if (e.el.textContent !== t) {
    e.el.textContent = t;
    e.w = -1;
  }
}
/** lề an toàn (px) của lớp nhãn: env(safe-area-inset-*) + 8 px — đo bằng phần tử dò, đo lại khi đổi cỡ */
const safe: Safe & { w: number; h: number } = { w: 0, h: 0, l: 8, t: 8, r: 8, b: 8 };
let safeTick = 0;
function measureSafe(w: number, h: number) {
  // đổi cỡ → đo ngay; ngoài ra đo lại mỗi ~1 s (vùng an toàn có thể đổi khi xoay máy mà cỡ khung chưa kịp đổi)
  if (!container || (safe.w === w && safe.h === h && ++safeTick % 60 !== 0)) return;
  safe.w = w;
  safe.h = h;
  const p = document.createElement("div");
  p.style.cssText = "position:absolute;left:0;top:0;width:0;height:0;visibility:hidden;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)";
  container.appendChild(p);
  const cs = getComputedStyle(p);
  safe.l = 8 + (parseFloat(cs.paddingLeft) || 0);
  safe.r = 8 + (parseFloat(cs.paddingRight) || 0);
  safe.t = 8 + (parseFloat(cs.paddingTop) || 0);
  safe.b = 8 + (parseFloat(cs.paddingBottom) || 0);
  p.remove();
}
/** vùng HUD nhãn fit phải tránh ([data-label-avoid]) — đọc lại mỗi 12 khung */
let avoid: Box[] = [];
let avoidTick = 0;
type FitPos = TagPlace & { e: Entry; s: number; d: number };
const fitList: FitPos[] = [];

/** vị trí nhãn fit (lib/world/labelFit.ts): neo ra ngoài màn → chữ thu gọn (đo lại cỡ) rồi kẹp vào màn */
function fitPlace(e: Entry, x: number, y: number, s: number, d: number, W: number, H: number): FitPos {
  const want = wantShort(x, y, W, H, safe, e.short);
  if (want !== e.short && e.fit?.short) {
    e.short = want;
    setFitText(e);
  }
  if (e.w < 0) {
    e.w = e.el.offsetWidth;
    e.h = e.el.offsetHeight;
  }
  return { ...placeTag(x, y, e.w, e.h, s, W, H, safe), e, s, d };
}
/** trùng nhau / đè HUD: giữ nhãn ưu tiên cao (rồi gần hơn), ẩn phần còn lại; chỉ ghi DOM khi đổi */
function resolveFit(ops: Map<Entry, string>) {
  const hid = declutter(
    fitList.map((f) => ({ L: f.L, T: f.T, R: f.R, B: f.B, prio: f.e.fit!.prio, d: f.d, hid: f.e.hid })),
    avoid,
  );
  fitList.forEach((f, i) => {
    const e = f.e;
    const blocked = hid[i];
    if (blocked !== e.hid) {
      e.hid = blocked;
      e.el.classList.toggle("is-hid", blocked);
    }
    setOp(e, blocked ? "0" : (ops.get(e) ?? "1"));
    if (blocked) return;
    if (f.side !== e.side) {
      e.side = f.side;
      if (f.side) e.el.dataset.side = f.side;
      else delete e.el.dataset.side;
    }
    const tf = `translate(${Math.round(f.x * 10) / 10}px, ${Math.round(f.y * 10) / 10}px) translate(-50%, -50%) scale(${Math.round(f.s * 100) / 100})`;
    if (tf !== e.tf) {
      e.el.style.transform = e.tf = tf;
      e.el.style.setProperty("--tx", `${Math.round(f.tx)}px`);
    }
  });
}
const fitOps = new Map<Entry, string>();

export function LabelProjector() {
  const { camera, size } = useThree();
  useFrame(() => {
    camera.getWorldPosition(C);
    // ống nhòm: khoảng cách hiệu dụng = d / zoom (nhãn xa hiện ra khi phóng); nhãn gần tâm ngắm nhất = mục tiêu
    const zoom = SCOPE.zoom;
    const scoping = useScope.getState().on;
    const hidden = PREFS.hidden;
    fitList.length = 0;
    fitOps.clear();
    measureSafe(size.width, size.height);
    if (++avoidTick % 12 === 0) {
      avoid = [];
      for (const a of document.querySelectorAll<HTMLElement>("[data-label-avoid], .w-hud .w-round")) {
        const r = a.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && getComputedStyle(a).visibility !== "hidden") avoid.push({ L: r.left, T: r.top, R: r.right, B: r.bottom });
      }
    }
    let best: string | null = null;
    let bestD = 0.14;
    for (const e of entries) {
      // ẩn chữ: khỏi chiếu / ghi DOM (trừ khi ống nhòm cần tìm mục tiêu)
      if (hidden && !scoping) {
        setOp(e, "0");
        continue;
      }
      e.obj.getWorldPosition(P);
      const dist = P.distanceTo(C) / zoom;
      // xa quá tầm (và không đang ngắm ống nhòm — ống nhòm chọn mục tiêu theo mọi nhãn trong khung): khỏi chiếu / ghi DOM
      if (!scoping && dist >= e.maxDist) {
        setOp(e, "0");
        continue;
      }
      P.project(camera);
      if (scoping && P.z < 1 && worldVisible(e.obj)) {
        const dc = Math.hypot(P.x, P.y);
        if (dc < bestD) {
          bestD = dc;
          best = e.el.textContent;
        }
      }
      const visible = !hidden && P.z < 1 && Math.abs(P.x) < 1.2 && Math.abs(P.y) < 1.2 && dist < e.maxDist && worldVisible(e.obj);
      if (!visible) {
        setOp(e, "0");
        continue;
      }
      const x = (P.x * 0.5 + 0.5) * size.width;
      const y = (-P.y * 0.5 + 0.5) * size.height;
      const s = Math.max(0.55, Math.min(1.15, (9 / Math.max(1, dist)) * e.scale + 0.35));
      const fade = Math.min(20, e.maxDist / 3);
      const op = dist > e.maxDist - fade ? String(Math.round(Math.max(0, (e.maxDist - dist) / fade) * 100) / 100) : "1";
      if (e.fit) {
        // nhãn kiểu thẻ: xếp chỗ sau vòng lặp (cần biết mọi nhãn fit để bỏ nhãn trùng)
        fitList.push(fitPlace(e, x, y, s, dist, size.width, size.height));
        fitOps.set(e, op);
        continue;
      }
      setOp(e, op);
      // làm tròn 0,1 px / 0,01 tỉ lệ: đứng yên thì chuỗi không đổi → không ghi DOM
      const tf = `translate(${Math.round(x * 10) / 10}px, ${Math.round(y * 10) / 10}px) translate(-50%, -50%) scale(${Math.round(s * 100) / 100})`;
      if (tf !== e.tf) e.el.style.transform = e.tf = tf;
    }
    if (fitList.length) resolveFit(fitOps);
    if (scoping && useScope.getState().target !== best) useScope.setState({ target: best });
    const now = performance.now();
    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i];
      const k = (now - f.born) / FLOAT_MS;
      if (k >= 1) {
        f.el.remove();
        floaters.splice(i, 1);
        continue;
      }
      P.copy(f.pos);
      P.y += k * 0.9;
      P.project(camera);
      if (P.z >= 1) {
        f.el.style.opacity = "0";
        continue;
      }
      const x = (P.x * 0.5 + 0.5) * size.width + f.dx * k;
      const y = (-P.y * 0.5 + 0.5) * size.height;
      // Bật to rồi thu lại (cảm giác "đập"), mờ ở 35% cuối
      const pop = k < 0.12 ? 0.6 + (k / 0.12) * 0.75 : 1.35 - Math.min(0.35, (k - 0.12) * 1.2);
      f.el.style.opacity = String(k > 0.65 ? (1 - k) / 0.35 : 1);
      f.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${pop})`;
    }
  });
  return null;
}
