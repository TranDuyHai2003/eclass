"use client";
/**
 * Tổ đội trong Canvas (coop-chat § 2): mũi tên ở mép màn hình chỉ tới bạn cùng tổ (cùng phòng, cùng khu) khi bạn ở ngoài khung
 * hình hoặc xa hơn tầm bảng tên; tìm bạn đang gục ngay cạnh để hiện nút "Kéo dậy". MỘT useFrame, ô DOM cố định (PartyLayer dựng),
 * không setState mỗi khung (chỉ khi người cần kéo dậy đổi), không cấp phát. Không ở tổ → thoát ngay.
 * Chọn người chơi bằng chạm / bấm: partyPick() dùng máy quay đăng ký ở đây (chỉ chạy lúc chạm, không mỗi khung).
 */
import { useEffect } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { netPeers, netRoom, netSelf, netZone, samplePeerPos } from "../net";
import { useWorld } from "../store";
import { PREFS } from "../ui/prefs";
import { useParty } from "./party";
import { edgePlace } from "@/lib/world/ping";
import { PARTY } from "@/lib/world/party";
import { mateColor } from "@/lib/world/partyView";
import { sameZone } from "@/lib/world/zoneId";

/** ô DOM do PartyLayer đăng ký (tối đa 3 bạn cùng tổ) */
export const PARTY_DOM = { arrows: [] as (HTMLDivElement | null)[] };
export const ARROW_SLOTS = PARTY.MAX - 1;

interface Last {
  op: number;
  x: number;
  y: number;
  a: number;
  d: number;
  id: string;
  mode: string;
}
const LA: Last[] = Array.from({ length: ARROW_SLOTS }, () => ({ op: -1, x: NaN, y: NaN, a: NaN, d: -1, id: "", mode: "" }));
const V = new THREE.Vector3();
const VC = new THREE.Vector3();
const C = new THREE.Vector3();
const POS = { x: 0, y: 0, z: 0, zone: "" };
const EDGE = { x: 0, y: 0, ang: 0, on: true };

let camRef: THREE.Camera | null = null;

function hide(el: HTMLElement, l: Last) {
  if (l.op !== 0) {
    l.op = 0;
    el.style.visibility = "hidden";
  }
}

export function PartyProjector() {
  const { camera } = useThree();
  useEffect(() => {
    camRef = camera;
    return () => {
      if (camRef === camera) camRef = null;
    };
  }, [camera]);
  useFrame(({ size }) => {
    const st = useParty.getState();
    const v = st.view;
    if (!v) {
      for (let i = 0; i < ARROW_SLOTS; i++) {
        const el = PARTY_DOM.arrows[i];
        if (el) hide(el, LA[i]);
      }
      if (st.revive) useParty.setState({ revive: null });
      return;
    }
    const now = performance.now();
    const self = netSelf();
    const rk = netRoom();
    const myZone = netZone();
    const me = useWorld.getState().player;
    camera.getWorldPosition(C);
    let slot = 0;
    let rev: { id: string; name: string } | null = null;
    let revD: number = PARTY.REVIVE_R;
    for (let mi = 0; mi < v.members.length; mi++) {
      const m = v.members[mi];
      if (m.id === self) continue;
      const i = slot++;
      if (i >= ARROW_SLOTS) break;
      const el = PARTY_DOM.arrows[i];
      const l = LA[i];
      const peer = m.on && m.rk && m.rk === rk ? netPeers().get(m.id) : undefined;
      if (!peer || !samplePeerPos(peer, now, POS) || !sameZone(myZone, POS.zone)) {
        if (el) hide(el, l);
        continue;
      }
      const dMe = Math.hypot(POS.x - me.x, POS.y - me.y, POS.z - me.z);
      if (m.down && dMe < revD) {
        revD = dMe;
        rev = { id: m.id, name: m.name };
      }
      if (!el) continue;
      if (PREFS.photo) {
        hide(el, l);
        continue;
      }
      V.set(POS.x, POS.y + 2.3, POS.z);
      const dist = V.distanceTo(C);
      VC.copy(V).applyMatrix4(camera.matrixWorldInverse);
      V.project(camera);
      edgePlace(V.x, V.y, VC.z > 0, size.width, size.height, 40, EDGE);
      // trong khung và gần (bảng tên đã tô màu tổ) → không cần dấu; bạn đang gục thì luôn hiện
      if (EDGE.on && dist < 22 && !m.down) {
        hide(el, l);
        continue;
      }
      if (l.op !== 1) {
        l.op = 1;
        el.style.visibility = "visible";
      }
      if (l.id !== m.id) {
        l.id = m.id;
        el.style.setProperty("--c", mateColor(mi));
        const n = el.querySelector(".w-pa__n");
        if (n) n.textContent = (m.name || "?").slice(0, 1).toUpperCase();
      }
      const mode = `${EDGE.on ? "on" : "edge"}${m.down ? " down" : ""}`;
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
        const b = el.querySelector(".w-pa__d");
        if (b) b.textContent = `${d} m`;
      }
      const rx = Math.round(EDGE.x * 2) / 2;
      const ry = Math.round(EDGE.y * 2) / 2;
      if (rx !== l.x || ry !== l.y) {
        l.x = rx;
        l.y = ry;
        el.style.transform = `translate3d(${rx}px, ${ry}px, 0)`;
      }
    }
    for (let i = slot; i < ARROW_SLOTS; i++) {
      const el = PARTY_DOM.arrows[i];
      if (el) hide(el, LA[i]);
    }
    if ((rev?.id ?? "") !== (st.revive?.id ?? "")) useParty.setState({ revive: rev });
  });
  return null;
}

const P1 = new THREE.Vector3();
const P2 = new THREE.Vector3();
/**
 * Người chơi khác gần điểm chạm (px trong khung canvas) nhất: chiếu đoạn chân → đầu của từng người cùng khu (≤ 40 m), lấy
 * khoảng cách tới đoạn đó ≤ 44 px. Chỉ chạy lúc chạm / bấm.
 */
export function partyPick(px: number, py: number, w: number, h: number): { id: string; name: string } | null {
  const cam = camRef;
  if (!cam) return null;
  cam.getWorldPosition(C);
  const now = performance.now();
  const myZone = netZone();
  let best: { id: string; name: string } | null = null;
  let bestD = 44;
  for (const p of netPeers().values()) {
    if (!samplePeerPos(p, now, POS) || !sameZone(myZone, POS.zone)) continue;
    P1.set(POS.x, POS.y + 0.3, POS.z);
    if (P1.distanceTo(C) > 40) continue;
    P2.set(POS.x, POS.y + 2.1, POS.z);
    P1.project(cam);
    P2.project(cam);
    if (P1.z > 1 || P2.z > 1) continue;
    const ax = (P1.x * 0.5 + 0.5) * w;
    const ay = (-P1.y * 0.5 + 0.5) * h;
    const bx = (P2.x * 0.5 + 0.5) * w;
    const by = (-P2.y * 0.5 + 0.5) * h;
    const dx = bx - ax;
    const dy = by - ay;
    const k = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / Math.max(1e-6, dx * dx + dy * dy)));
    const d = Math.hypot(px - (ax + dx * k), py - (ay + dy * k));
    if (d < bestD) {
      bestD = d;
      best = { id: p.id, name: p.name };
    }
  }
  return best;
}
