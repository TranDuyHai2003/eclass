"use client";
/**
 * Dây tơ nhện của NGƯỜI KHÁC (tin "gr" — lib/world/coopNet.ts, components/world/net.ts): bắn → đầu dây bay tới điểm bám, móc →
 * dây căng từ bàn tay (tay phải vươn theo, ArmReach) tới điểm bám / ngực bạn cùng tổ đang bị kéo, thả → thu dây. Tin được áp
 * TRỄ như ảnh chụp vị trí (200 ms) để dây khớp với dáng đu đang nội suy. Dây không được nhắc lại quá GR_STALE_MS → thu.
 * Một lưới / người, chỉ dựng dải khi đang có dây; tay chỉ gắn IK khi có dây (không tốn gì lúc rảnh).
 */
import { useEffect, useMemo, useState, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useWorld } from "../store";
import { netPeers, netSelf, samplePeerPos, type Peer } from "../net";
import { COOP } from "@/lib/world/coopNet";
import { SHOT_SPEED } from "@/lib/world/grapple";
import { ArmReach, type ArmTarget } from "./ArmReach";
import { disposeRopeMesh, drawRibbon, hideRibbon, makeRopeMesh } from "./ribbon";

/** trễ áp tin (khớp samplePeer: ảnh chụp trễ 200 ms) */
const DELAY = 200;
const FADE_S = 0.14;
const CHEST = 1.1;

type Ph = "idle" | "shot" | "taut" | "fade";
interface St {
  ph: Ph;
  /** lúc vào pha (ms) */
  t0: number;
  /** lúc nhận tin gần nhất còn móc (ms) */
  seen: number;
  shotDur: number;
  a: THREE.Vector3;
  mate: string;
  tip: THREE.Vector3;
  hand: THREE.Vector3;
  /** bàn tay thật đã ghi trong khung này (ArmReach) */
  real: boolean;
  slack: number;
}

const TMP = { x: 0, y: 0, z: 0, zone: "" };
const UPQ = new THREE.Vector3();

interface Remote {
  mesh: THREE.Mesh;
  st: St;
  arm: ArmTarget;
  cam: THREE.Camera | null;
  t: number;
}

/** lưới + trạng thái + đích IK tay của một người (dựng một lần, ngoài React) */
function newRemote(): Remote {
  const mesh = makeRopeMesh("grapple:remote");
  mesh.visible = false;
  const st: St = { ph: "idle", t0: 0, seen: 0, shotDur: 0.1, a: new THREE.Vector3(), mate: "", tip: new THREE.Vector3(), hand: new THREE.Vector3(), real: false, slack: 1 };
  const r: Remote = { mesh, st, cam: null, t: 0, arm: { active: () => st.ph === "shot" || st.ph === "taut", tip: st.tip, hand: st.hand } };
  r.arm.onHand = () => {
    st.real = true;
    if (r.cam && st.ph !== "idle") draw(mesh, r.cam, r.t, st);
  };
  return r;
}

export function RemoteRope({ peer, group }: { peer: Peer; group: RefObject<THREE.Group | null> }) {
  const r = useMemo(() => newRemote(), []);
  useEffect(() => () => disposeRopeMesh(r.mesh), [r]);
  // IK tay chỉ gắn khi có dây
  const [armed, setArmed] = useState(false);
  useFrame((state, dt) => {
    const want = step(r, peer, group.current, state.camera, state.clock.elapsedTime, dt, armed);
    if (want !== armed) setArmed(want);
  });
  return (
    <>
      <primitive object={r.mesh} />
      {armed && <ArmReach root={() => group.current} target={r.arm} />}
    </>
  );
}

/** mỗi khung: áp tin đã đủ trễ, đổi pha, dựng dải; trả "có cần IK tay không" */
function step(r: Remote, peer: Peer, grp: THREE.Group | null, cam: THREE.Camera, t: number, dt: number, armed: boolean): boolean {
  const { st, mesh } = r;
  const now = performance.now();
  r.cam = cam;
  r.t = t;
  while (peer.gr.length && peer.gr[0].at <= now - DELAY) {
    const g = peer.gr.shift()!.g;
    if ("off" in g) {
      if (st.ph !== "idle" && st.ph !== "fade") enter(st, "fade", now);
      continue;
    }
    const same = st.ph !== "idle" && st.ph !== "fade" && ("m" in g ? st.mate === g.m : !st.mate && Math.abs(st.a.x - g.a[0]) + Math.abs(st.a.y - g.a[1]) + Math.abs(st.a.z - g.a[2]) < 0.05);
    st.seen = now;
    if (same) continue; // nhắc lại dây đang móc
    st.mate = "m" in g ? g.m : "";
    if ("a" in g) st.a.set(g.a[0], g.a[1], g.a[2]);
    if (st.ph === "idle" || st.ph === "fade") st.tip.copy(st.hand);
    enter(st, "shot", now);
  }
  if (st.ph !== "idle" && st.ph !== "fade" && now - st.seen > COOP.GR_STALE_MS) enter(st, "fade", now);
  // điểm móc vào người: theo vị trí nội suy (mình → vị trí của mình)
  if (st.mate && st.ph !== "idle" && !mateAt(st.mate, now, st.a) && st.ph !== "fade") enter(st, "fade", now);
  const want = st.ph === "shot" || st.ph === "taut";
  if (st.ph === "idle" || !grp || !grp.visible) {
    mesh.visible = false;
    return want;
  }
  // bàn tay ước lượng (vai phải + 0,5 m về phía điểm bám); ArmReach ghi đè bằng bàn tay thật sau khi VRM cập nhật
  if (!st.real || !armed) estHand(grp, st);
  st.real = false;
  const k = (now - st.t0) / 1000;
  const d = Math.min(0.1, dt);
  if (st.ph === "shot") {
    const u = Math.min(1, k / st.shotDur);
    st.tip.lerpVectors(st.hand, st.a, u);
    if (u >= 1) enter(st, "taut", now);
  } else if (st.ph === "taut") {
    st.tip.copy(st.a);
    st.slack = Math.max(0, st.slack - d * 9);
  } else {
    const u = Math.min(1, k / FADE_S);
    st.tip.lerp(st.hand, u);
    st.slack = Math.min(1, st.slack + d * 8);
    if (u >= 1) {
      st.ph = "idle";
      st.mate = "";
      mesh.visible = false;
      return false;
    }
  }
  mesh.visible = true;
  draw(mesh, cam, t, st);
  return st.ph === "shot" || st.ph === "taut";
}

function enter(st: St, ph: Ph, now: number) {
  st.ph = ph;
  st.t0 = now;
  if (ph === "shot") {
    st.slack = 1;
    st.shotDur = Math.max(0.06, st.hand.distanceTo(st.a) / SHOT_SPEED);
  }
}

function draw(mesh: THREE.Mesh, cam: THREE.Camera, t: number, st: St) {
  if (st.ph === "idle") return hideRibbon(mesh);
  const alpha = st.ph === "fade" ? Math.max(0, 1 - (performance.now() - st.t0) / 1000 / FADE_S) : 1;
  drawRibbon(mesh, cam, t, st.hand, st.tip, st.slack, alpha);
}

/** ngực người bị móc (người khác: nội suy; chính mình: vị trí hiện tại) */
function mateAt(id: string, now: number, out: THREE.Vector3): boolean {
  if (id === netSelf()) {
    const p = useWorld.getState().player;
    out.set(p.x, p.y + CHEST, p.z);
    return true;
  }
  const p = netPeers().get(id);
  if (!p || !samplePeerPos(p, now, TMP)) return false;
  out.set(TMP.x, TMP.y + CHEST, TMP.z);
  return true;
}

/** vai phải ước lượng từ nhóm nhân vật (vị trí + hướng), lệch 0,5 m về phía điểm bám */
function estHand(g: THREE.Group, st: St) {
  UPQ.set(-0.17, 1.38, 0).applyQuaternion(g.quaternion).add(g.position);
  const tx = st.a.x - UPQ.x;
  const ty = st.a.y - UPQ.y;
  const tz = st.a.z - UPQ.z;
  const l = Math.hypot(tx, ty, tz) || 1;
  st.hand.set(UPQ.x + (tx / l) * 0.5, UPQ.y + (ty / l) * 0.5, UPQ.z + (tz / l) * 0.5);
}
