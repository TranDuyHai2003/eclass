"use client";
/**
 * Bong bóng lời người làng (chào theo buổi) — tự kẹp vào vùng an toàn của màn và né các ô HUD (chơi thử mù 1/12: bong bóng bị mép
 * màn / nút ⊞ / cụm nút góc phải che). Vị trí: lib/world/farm/farmBubble.ts (placeTag của labelFit + né HUD).
 *  • <BubbleAnchor> (trong nhóm NPC) ghi điểm neo + chữ; <FarmBubbles> (trong Canvas) chiếu mỗi khung, ghi DOM trong `.fm-root`
 *    chỉ khi đổi (không qua React). Ẩn theo "Ẩn chữ trên đầu" (PREFS.hidden) như nhãn khác.
 */
import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { PREFS } from "../../ui/prefs";
import { placeBubble } from "@/lib/world/farm/farmBubble";
import type { Box, Safe } from "@/lib/world/labelFit";

type Bubble = { obj: THREE.Object3D; text: string; el: HTMLDivElement | null; w: number; h: number; tf: string; op: string; side: string; tx: string };
const LIVE = new Set<Bubble>();
const MAX_DIST = 22;

/** điểm neo bong bóng (đặt trong nhóm NPC, trên đầu) */
export function BubbleAnchor({ text, position }: { text: string; position: [number, number, number] }) {
  const ref = useRef<THREE.Group>(null);
  useEffect(() => {
    if (!ref.current) return;
    const b: Bubble = { obj: ref.current, text, el: null, w: -1, h: 0, tf: "", op: "", side: "", tx: "" };
    LIVE.add(b);
    return () => {
      LIVE.delete(b);
      b.el?.remove();
    };
  }, [text]);
  return <group ref={ref} position={position} />;
}

/** ô HUD bong bóng phải né (đọc lại mỗi 12 khung) */
const AVOID = ".fm-status > *, .fm-side > *, .fm-pad, .fm-pad > *, .fm-tut, .fm-tile, .fm-toasts > *, .fm-bar, .w-hud .w-round, .w-minimap, .w-quest, .w-joy, [data-label-avoid]";
const safe: Safe = { l: 8, t: 8, r: 8, b: 8 };
let avoid: Box[] = [];
let tick = 0;
const seen = { w: 0, h: 0 };
function measure(root: HTMLElement, W: number, H: number) {
  if (seen.w !== W || seen.h !== H || tick % 60 === 0) {
    seen.w = W;
    seen.h = H;
    const p = document.createElement("div");
    p.style.cssText = "position:absolute;left:0;top:0;width:0;height:0;visibility:hidden;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)";
    root.appendChild(p);
    const cs = getComputedStyle(p);
    safe.l = 8 + (parseFloat(cs.paddingLeft) || 0);
    safe.r = 8 + (parseFloat(cs.paddingRight) || 0);
    safe.t = 8 + (parseFloat(cs.paddingTop) || 0);
    safe.b = 8 + (parseFloat(cs.paddingBottom) || 0);
    p.remove();
  }
  if (tick % 12 === 0) {
    const o = root.getBoundingClientRect();
    avoid = [];
    for (const a of document.querySelectorAll<HTMLElement>(AVOID)) {
      if (a.classList.contains("fm-bubble")) continue;
      const r = a.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && getComputedStyle(a).visibility !== "hidden") avoid.push({ L: r.left - o.left, T: r.top - o.top, R: r.right - o.left, B: r.bottom - o.top });
    }
  }
}

const P = new THREE.Vector3();
const C = new THREE.Vector3();
const setOp = (b: Bubble, op: string) => {
  if (b.el && op !== b.op) b.el.style.opacity = b.op = op;
};

export function FarmBubbles() {
  const { camera, size } = useThree();
  useEffect(
    () => () => {
      for (const b of LIVE) {
        b.el?.remove();
        b.el = null;
      }
    },
    [],
  );
  useFrame(() => {
    if (!LIVE.size) return;
    const root = document.querySelector<HTMLElement>(".fm-root");
    if (!root) return;
    tick++;
    measure(root, size.width, size.height);
    camera.getWorldPosition(C);
    for (const b of LIVE) {
      if (!b.el) {
        const el = document.createElement("div");
        el.className = "fm-bubble";
        el.textContent = b.text;
        el.style.opacity = b.op = "0";
        b.el = el;
        b.w = -1;
      }
      if (b.el.parentElement !== root) root.appendChild(b.el);
      b.obj.getWorldPosition(P);
      const dist = P.distanceTo(C);
      P.project(camera);
      if (PREFS.hidden || P.z >= 1 || dist >= MAX_DIST || Math.abs(P.x) > 1.3 || Math.abs(P.y) > 1.3) {
        setOp(b, "0");
        continue;
      }
      if (b.w < 0) {
        b.w = b.el.offsetWidth;
        b.h = b.el.offsetHeight;
      }
      const x = (P.x * 0.5 + 0.5) * size.width;
      const y = (-P.y * 0.5 + 0.5) * size.height;
      const s = Math.max(0.7, Math.min(1.1, 9 / Math.max(1, dist) + 0.35));
      const pl = placeBubble(x, y, b.w, b.h, s, size.width, size.height, safe, avoid);
      const fade = dist > MAX_DIST - 6 ? Math.max(0, (MAX_DIST - dist) / 6) : 1;
      setOp(b, pl.hid ? "0" : String(Math.round(fade * 100) / 100));
      if (pl.hid) continue;
      const tf = `translate(${Math.round(pl.x * 10) / 10}px, ${Math.round(pl.y * 10) / 10}px) translate(-50%, -50%) scale(${Math.round(s * 100) / 100})`;
      if (tf !== b.tf) b.el.style.transform = b.tf = tf;
      const tx = `${Math.round(pl.tx)}px`;
      if (tx !== b.tx) b.el.style.setProperty("--tx", (b.tx = tx));
      if (pl.side !== b.side) {
        b.side = pl.side;
        if (pl.side) b.el.dataset.side = pl.side;
        else delete b.el.dataset.side;
      }
    }
  });
  return null;
}
