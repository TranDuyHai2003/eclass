"use client";
/**
 * Chiếu ô lưới → toạ độ màn hình (CSS px) bằng máy quay của cảnh nhà máy (`cam.obj`, chỉ ĐỌC) — để HUD DOM bám theo vật trong
 * cảnh: thẻ ngữ cảnh nổi cạnh công trình đang chọn, mũi tên hướng dẫn, bóng ma bố cục mẫu, nhịp phản hồi khi đặt.
 * Không sửa FactoryScene (nhánh A1d sở hữu).
 */
import * as THREE from "three";
import { cam } from "../FactoryScene";
import { cellElev } from "../factoryLook";
import { live } from "../factoryState";

const v = new THREE.Vector3();
let cv: HTMLCanvasElement | null = null;
function canvas(): HTMLCanvasElement | null {
  if (cv && cv.isConnected) return cv;
  cv = document.querySelector<HTMLCanvasElement>("canvas[data-engine]") ?? document.querySelector<HTMLCanvasElement>(".w-root canvas");
  return cv;
}

export type Pt = { x: number; y: number; vis: boolean };

/** điểm thế giới (toạ độ lưới gx, gy — số thực; độ nâng lift m trên mặt ô) → màn hình */
export function gridToScreen(gx: number, gy: number, lift = 0.25): Pt | null {
  const c = canvas();
  const o = cam.obj;
  if (!c || !o) return null;
  const ix = Math.min(live.W - 1, Math.max(0, Math.floor(gx)));
  const iy = Math.min(live.H - 1, Math.max(0, Math.floor(gy)));
  let h = 0;
  try {
    h = cellElev(ix, iy);
  } catch {
    h = 0;
  }
  v.set(gx - live.W / 2, h + lift, gy - live.H / 2).project(o);
  const r = c.getBoundingClientRect();
  return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height, vis: v.z < 1 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2 };
}
/** tâm ô (x, y) */
export const tileCenter = (x: number, y: number, lift = 0.25) => gridToScreen(x + 0.5, y + 0.5, lift);
/** bốn góc ô (đa giác SVG) */
export function tileQuad(x: number, y: number, lift = 0.06, inset = 0.06): string | null {
  const pts = [
    [x + inset, y + inset],
    [x + 1 - inset, y + inset],
    [x + 1 - inset, y + 1 - inset],
    [x + inset, y + 1 - inset],
  ].map(([a, b]) => gridToScreen(a, b, lift));
  if (pts.some((p) => !p)) return null;
  return pts.map((p) => `${p!.x.toFixed(1)},${p!.y.toFixed(1)}`).join(" ");
}
/** vùng an toàn (tai thỏ / thanh home) theo env(safe-area-inset-*) — đo bằng phần tử dò, nhớ theo cỡ màn (UI lượt 3) */
const SAFE = { w: -1, h: -1, l: 0, t: 0, r: 0, b: 0 };
export function safeInsets(): { l: number; t: number; r: number; b: number } {
  if (typeof document === "undefined") return SAFE;
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (SAFE.w === w && SAFE.h === h) return SAFE;
  const p = document.createElement("div");
  p.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)";
  document.body.appendChild(p);
  const cs = getComputedStyle(p);
  Object.assign(SAFE, { w, h, l: parseFloat(cs.paddingLeft) || 0, t: parseFloat(cs.paddingTop) || 0, r: parseFloat(cs.paddingRight) || 0, b: parseFloat(cs.paddingBottom) || 0 });
  p.remove();
  return SAFE;
}
/** cỡ một ô trên màn hình (px) quanh ô (x, y) — để chỉnh cỡ dấu */
export function tilePx(x: number, y: number): number {
  const a = gridToScreen(x, y + 0.5, 0);
  const b = gridToScreen(x + 1, y + 0.5, 0);
  return a && b ? Math.hypot(b.x - a.x, b.y - a.y) : 24;
}
