"use client";
/**
 * Chiếu bong bóng chat + dấu ping lên màn hình (đặt TRONG Canvas) — MỘT useFrame, ô DOM cố định (SocialLayer dựng sẵn),
 * 0 lệnh vẽ WebGL, không setState / không cấp phát mỗi khung (chỉ ghi DOM khi giá trị làm tròn đổi).
 * Ẩn bong bóng khi: "Ẩn chữ trên đầu" / chế độ chụp ảnh (PREFS.hidden), tắt bong bóng hoặc tắt chat. Dấu ping ẩn ở chế độ ảnh.
 * Dấu ngoài khung hình / sau lưng → mũi tên ở mép màn hình (lib/world/ping.ts edgePlace).
 */
import { useEffect } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { netPeers, netSelf, netZone, samplePeerPos } from "../net";
import { useWorld } from "../store";
import { PREFS } from "../ui/prefs";
import { BUBBLES, PINGS, setPingCamera } from "./social";
import { bubbleAlpha } from "@/lib/world/chat";
import { edgePlace, pingAlpha, pingPop } from "@/lib/world/ping";
import { sameZone } from "@/lib/world/zoneId";

/** ô DOM do SocialLayer đăng ký */
export const SOCIAL_DOM = {
  bubbles: [] as (HTMLDivElement | null)[],
  pings: [] as (HTMLDivElement | null)[],
};
interface Last {
  op: number;
  x: number;
  y: number;
  s: number;
  ver: number;
  mode: string;
  d: number;
  a: number;
}
const mk = (): Last => ({ op: -1, x: NaN, y: NaN, s: NaN, ver: -1, mode: "", d: -1, a: NaN });
const LB = BUBBLES.map(mk);
const LP = PINGS.map(mk);
const V = new THREE.Vector3();
const VC = new THREE.Vector3();
const C = new THREE.Vector3();
const POS = { x: 0, y: 0, z: 0, zone: "" };
const EDGE = { x: 0, y: 0, ang: 0, on: true };

function op(el: HTMLElement, l: Last, v: number) {
  const r = Math.round(v * 50) / 50;
  if (r !== l.op) {
    l.op = r;
    el.style.opacity = String(r);
    el.style.visibility = r > 0 ? "visible" : "hidden";
  }
}
function place(el: HTMLElement, l: Last, x: number, y: number, s: number) {
  const rx = Math.round(x * 2) / 2;
  const ry = Math.round(y * 2) / 2;
  const rs = Math.round(s * 50) / 50;
  if (rx === l.x && ry === l.y && rs === l.s) return;
  l.x = rx;
  l.y = ry;
  l.s = rs;
  el.style.transform = `translate3d(${rx}px, ${ry}px, 0) scale(${rs})`;
}

export function SocialProjector() {
  const { camera } = useThree();
  useEffect(() => {
    setPingCamera(camera);
    return () => setPingCamera(null);
  }, [camera]);
  useFrame(({ size }) => {
    const now = performance.now();
    camera.getWorldPosition(C);
    const myZone = netZone();
    const self = netSelf();
    // ── bong bóng ──
    const hideB = PREFS.hidden || !PREFS.bubbles || !PREFS.chat;
    for (let i = 0; i < BUBBLES.length; i++) {
      const el = SOCIAL_DOM.bubbles[i];
      if (!el) continue;
      const s = BUBBLES[i];
      const l = LB[i];
      const a = hideB || !s.id ? 0 : bubbleAlpha(now - s.at);
      if (a <= 0) {
        op(el, l, 0);
        continue;
      }
      if (l.ver !== s.ver) {
        l.ver = s.ver;
        const t = el.firstElementChild as HTMLElement | null;
        if (t) t.textContent = s.text;
        el.classList.toggle("is-emoji", s.emoji);
      }
      if (s.id === self) {
        const p = useWorld.getState().player;
        POS.x = p.x;
        POS.y = p.y;
        POS.z = p.z;
        POS.zone = myZone;
      } else {
        const peer = netPeers().get(s.id);
        if (!peer || !samplePeerPos(peer, now, POS)) {
          op(el, l, 0);
          continue;
        }
      }
      if (!sameZone(myZone, POS.zone)) {
        op(el, l, 0);
        continue;
      }
      V.set(POS.x, POS.y + 2.5, POS.z);
      const dist = V.distanceTo(C);
      if (dist > 32) {
        op(el, l, 0);
        continue;
      }
      V.project(camera);
      if (V.z > 1 || Math.abs(V.x) > 1.1 || Math.abs(V.y) > 1.1) {
        op(el, l, 0);
        continue;
      }
      const k = Math.max(0.62, Math.min(1.05, 9 / Math.max(1, dist) + 0.35));
      place(el, l, (V.x * 0.5 + 0.5) * size.width, (-V.y * 0.5 + 0.5) * size.height, k);
      op(el, l, dist > 24 ? a * Math.max(0, (32 - dist) / 8) : a);
    }
    // ── dấu ping ──
    const hideP = PREFS.photo;
    for (let i = 0; i < PINGS.length; i++) {
      const el = SOCIAL_DOM.pings[i];
      if (!el) continue;
      const s = PINGS[i];
      const l = LP[i];
      const age = now - s.at;
      const a = hideP ? 0 : pingAlpha(age);
      if (a <= 0 || !sameZone(myZone, s.zn)) {
        op(el, l, 0);
        continue;
      }
      if (l.ver !== s.ver) {
        l.ver = s.ver;
        el.dataset.k = s.k;
        const n = el.querySelector(".w-pm__n");
        if (n) n.textContent = s.name;
      }
      V.set(s.x, s.y + 0.35, s.z);
      const dist = V.distanceTo(C);
      VC.copy(V).applyMatrix4(camera.matrixWorldInverse);
      V.project(camera);
      edgePlace(V.x, V.y, VC.z > 0, size.width, size.height, 44, EDGE);
      const mode = EDGE.on ? "on" : "edge";
      if (mode !== l.mode) {
        l.mode = mode;
        el.dataset.m = mode;
      }
      const ra = Math.round(EDGE.ang * 20) / 20;
      if (!EDGE.on && ra !== l.a) {
        l.a = ra;
        el.style.setProperty("--a", `${ra}rad`);
      }
      const d = Math.round(dist);
      if (d !== l.d) {
        l.d = d;
        const b = el.querySelector(".w-pm__d");
        if (b) b.textContent = `${d} m`;
      }
      place(el, l, EDGE.x, EDGE.y, pingPop(age) * (EDGE.on ? Math.max(0.7, Math.min(1.1, 14 / Math.max(1, dist) + 0.55)) : 0.9));
      op(el, l, a);
    }
  });
  return null;
}
