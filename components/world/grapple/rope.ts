"use client";
/**
 * Tơ nhện — phần chạy trong game (không React): trạng thái dây, ngắm điểm bám, bấm / nhả, và `ropeDrive` mà Player gọi mỗi
 * khung để tự lái nhân vật khi đang kéo / đu. Logic thuần (con lắc, kéo, chọn điểm, tia qua khối): lib/world/grapple.ts.
 * Điểm bám theo cảnh: lib/world/grappleAnchors.ts. Hình (dây, vòng điểm bám): ./Grapple.tsx. Nút cảm ứng + bảng đo: ./GrappleHud.tsx.
 *
 * Qua mạng (lib/world/coopNet.ts): bắn / móc / thả → "gr" cho người cùng phòng (nhắc lại mỗi 2 s khi còn móc); ngắm vào bạn cùng
 * tổ + giữ → dây móc vào bạn (pha tether) và gửi "yank" — người bị kéo tự bay tới (./yank.ts).
 *
 * Không cấp phát trong vòng lặp nóng: mọi vectơ tạm là hằng của module.
 */
import * as THREE from "three";
import { create } from "zustand";
import { useWorld } from "../store";
import { CAM, motion, useCombat } from "../combat/combat";
import { FLIGHT } from "../flight";
import { useScope } from "../scope";
import { strike } from "../fx/StrikeFx";
import { fxReducedMotion } from "../fx/fxClock";
import { useBossUi, useEventUi } from "../bosses/bossStore";
import { ropeSfx } from "./ropeSfx";
import {
  HOLD_S,
  PICK_DESKTOP,
  PICK_TOUCH,
  ROPE_G,
  ROPE_RANGE,
  SHOT_SPEED,
  SWING_CLEAR,
  bottomSpeed,
  canFire,
  mantleSpot,
  markFired,
  markGrounded,
  newBudget,
  newSwing,
  newZip,
  pendulumPeriod,
  pickAnchor,
  segmentClear,
  startSwing,
  startZip,
  swingAdvance,
  voxelRay,
  zipAt,
  zipVel,
  type RopeMode,
  type Swing,
  type VoxelHit,
} from "@/lib/world/grapple";
import { anchorSource, type AnchorSet } from "@/lib/world/grappleAnchors";
import { blockAt } from "@/lib/world/voxels";
import { isSolidBlock } from "@/lib/world/blocks";
import { COOP } from "@/lib/world/coopNet";
import { netGr, netYank } from "../net";
import { MATES, YANK, matePos, mateTargets, yankStop, yanking } from "./yank";

export type Ground = (x: number, z: number, y?: number) => number;
export type Blocked = (x: number, z: number, y: number) => boolean;

/** tether = dây móc vào bạn cùng tổ (mình đi tự do, bạn bị kéo về phía mình) */
export const PH = { idle: 0, shot: 1, swing: 2, zip: 3, fade: 4, tether: 5 } as const;
type Phase = (typeof PH)[keyof typeof PH];

export const ROPE = {
  phase: PH.idle as Phase,
  /** điểm bám đang dùng + có chỗ đứng trên mép không */
  a: new THREE.Vector3(),
  ledge: false,
  /** đầu dây ở tay + đầu dây đang vẽ (bay tới / thu về) */
  hand: new THREE.Vector3(),
  tip: new THREE.Vector3(),
  /** thời gian trong pha (s) */
  t: 0,
  shotDur: 0.1,
  /** lúc bấm (s, performance.now / 1000) + còn giữ phím không */
  pressAt: -1e9,
  held: false,
  zip: newZip(),
  swing: newSwing(),
  /** đà ngang còn lại sau khi thả dây (m/s) — giảm dần trên không, tắt nhanh khi chạm đất */
  carry: new THREE.Vector3(),
  /** 0 = căng … 1 = chùng (hình dây) */
  slack: 1,
  /** độ giãn FOV hiện tại (độ, Player cộng vào) */
  fov: 0,
  budget: newBudget(),
  /** điểm bám đang được ngắm (vòng sáng to) */
  tgtOk: false,
  tgt: new THREE.Vector3(),
  tgtLedge: false,
  tgtIdx: -1,
  /** nguồn điểm bám của cảnh + chế độ (full / chỉ kéo / tắt) */
  scene: "",
  src: null as AnchorSet | "voxel" | null,
  mode: "off" as RopeMode,
  touch: false,
  // ── số đo cho bảng học ──
  /** số cú đu từ lần chạm đất gần nhất; vị trí cất cánh */
  chain: 0,
  fromX: 0,
  fromZ: 0,
  /** thời gian gần như đứng yên khi đu (s) — quá 0,45 s thì thả */
  stall: 0,
  /** đang kéo tới điểm bắt đầu đu (giữ phím) */
  thenSwing: false,
  /** tốc độ lớn nhất đo được trong cú đu hiện tại; độ cao lúc móc so với đáy vòng đu */
  vMax: 0,
  hDrop: 0,
  // ── kéo bạn cùng tổ ──
  /** id bạn đang được ngắm (vòng to ở ngực) / dây đang móc vào; "" = không */
  tgtMate: "",
  mate: "",
  /** đã gửi yêu cầu kéo cho dây hiện tại */
  yankSent: false,
  /** server trả lời không được → thu dây */
  yankFail: false,
  // ── tin "gr" ──
  grOn: false,
  grAt: 0,
};

/** ngữ cảnh cảnh hiện tại (Grapple.tsx đặt): mặt đất + vật cản của Player */
const CTX: { ground: Ground | null; blocked: Blocked | null } = { ground: null, blocked: null };
export function setRopeScene(scene: string, ground: Ground | undefined, blocked: Blocked | undefined) {
  if (ROPE.scene !== scene) {
    ROPE.scene = scene;
    ROPE.src = anchorSource(scene);
    ropeCancel();
  }
  CTX.ground = ground ?? null;
  CTX.blocked = blocked ?? null;
}

/** thông tin cho HUD (cập nhật thưa ≤ 8 lần / giây) */
export const useRopeUi = create<{ mode: RopeMode; target: boolean; mate: string; pulling: boolean; cdUntil: number; L: number; T: number; vPred: number; vMeas: number; chain: number; best: number; ch1: boolean; ch2: boolean }>(() => ({
  mode: "off",
  target: false,
  /** tên bạn cùng tổ đang ngắm / đang kéo ("" = không) + đã gửi yêu cầu kéo */
  mate: "",
  pulling: false,
  cdUntil: 0,
  L: 0,
  T: 0,
  vPred: 0,
  vMeas: 0,
  chain: 0,
  best: 0,
  ch1: loadCh(1),
  ch2: loadCh(2),
}));
function loadCh(n: number): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(`world.ropeCh${n}`) === "1";
  } catch {
    return false;
  }
}
function saveCh(n: number) {
  try {
    localStorage.setItem(`world.ropeCh${n}`, "1");
  } catch {}
}

// ───────────── Vectơ tạm ─────────────
const P = { x: 0, y: 0, z: 0 };
const V = { x: 0, y: 0, z: 0 };
const EYE = { x: 0, y: 0, z: 0 };
const FWD = { x: 0, y: 0, z: 0 };
const PL = { x: 0, y: 0, z: 0 };
const A = { x: 0, y: 0, z: 0 };
const M = { x: 0, y: 0, z: 0 };
const HIT: VoxelHit = { x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, t: 0 };
const TMPV = new THREE.Vector3();
const LAST = { x: 0, z: 0, touched: false };

const nowS = () => performance.now() / 1000;

/**
 * Vật cản 3D. Cảnh có vật cản chỉ theo mặt phẳng (Sảnh: cột, thân cây, đèn, ghế) → coi cao `flatH` m: dây (3 m) bị che; người
 * đang đu chỉ vướng ở tầm chân (1 m) — lướt qua cột đèn / ghế thay vì kẹt; đang kéo thì bỏ qua (0).
 */
function solidAt(x: number, y: number, z: number, flatH = 3): boolean {
  const b = CTX.blocked;
  if (!b) return false;
  if (ROPE.scene === "hub") {
    if (flatH <= 0) return false;
    const g = CTX.ground ? CTX.ground(x, z) : 0;
    return y < g + flatH && b(x, z, y);
  }
  return b(x, z, y);
}
const groundAt = (x: number, z: number, y: number) => (CTX.ground ? CTX.ground(x, z, y) : 0);
const voxSolid = (ix: number, iy: number, iz: number) => isSolidBlock(blockAt(ix, iy, iz));

/** chế độ tơ nhện lúc này: tắt ở cảnh không có điểm bám, trong bốt Bất Khả, góc nhìn thứ nhất, trận boss; sự kiện → chỉ kéo */
export function ropeModeNow(): RopeMode {
  if (!ROPE.src || CAM.hideSelf) return "off";
  if (ROPE.scene === "impossible" && !FLIGHT.enabled) return "off";
  if (ROPE.scene === "expanse") {
    if (useBossUi.getState().on) return "off";
    if (useEventUi.getState().on) return "pull";
  }
  return "full";
}

// ───────────── Ngắm ─────────────
let ANCH_I = -1;
const visibleAnchor = (i: number) => {
  const s = ROPE.src;
  if (!s || s === "voxel") return false;
  ANCH_I = i;
  A.x = s.pts[i * 3];
  A.y = s.pts[i * 3 + 1];
  A.z = s.pts[i * 3 + 2];
  return segmentClear(PL, A, solidAt, groundAt, 1.2);
};
/** ngắm bạn cùng tổ: tầm kéo bạn, nón hẹp hơn điểm bám (chỉ khi nhắm gần trúng người) */
const PICK_MATE = { range: COOP.YANK_R, cosCone: Math.cos((11 * Math.PI) / 180), maxBelow: 30 };
const PICK_MATE_TOUCH = { range: COOP.YANK_R, cosCone: Math.cos((18 * Math.PI) / 180), maxBelow: 30 };
const visibleMate = (i: number) => {
  A.x = MATES.pts[i * 3];
  A.y = MATES.pts[i * 3 + 1];
  A.z = MATES.pts[i * 3 + 2];
  return segmentClear(PL, A, solidAt, groundAt, 0.6);
};
/**
 * Tìm điểm bám gần tâm màn hình nhất (gọi ~12 lần / giây và ngay lúc bấm). Vùng Kỳ quan: tia từ máy quay (bắt đầu ngang người
 * chơi để khỏi bám vào khối sau lưng) + 4 tia lệch 5° (hỗ trợ ngắm).
 */
export function ropeAim(cam: THREE.Camera) {
  ROPE.tgtOk = false;
  ROPE.tgtIdx = -1;
  ROPE.tgtMate = "";
  const src = ROPE.src;
  if (!src || ROPE.mode === "off") return;
  const p = useWorld.getState().player;
  cam.getWorldPosition(TMPV);
  EYE.x = TMPV.x;
  EYE.y = TMPV.y;
  EYE.z = TMPV.z;
  cam.getWorldDirection(TMPV);
  FWD.x = TMPV.x;
  FWD.y = TMPV.y;
  FWD.z = TMPV.z;
  PL.x = p.x;
  PL.y = p.y + 1.4;
  PL.z = p.z;
  // bạn cùng tổ ở gần tâm màn hình (nón hẹp) → ưu tiên hơn điểm bám: giữ = kéo bạn về phía mình
  if (mateTargets() > 0) {
    const i = pickAnchor(MATES.pts, MATES.count, EYE, FWD, PL, ROPE.touch ? PICK_MATE_TOUCH : PICK_MATE, visibleMate);
    if (i >= 0) {
      ROPE.tgt.set(MATES.pts[i * 3], MATES.pts[i * 3 + 1], MATES.pts[i * 3 + 2]);
      ROPE.tgtOk = true;
      ROPE.tgtMate = MATES.ids[i];
      ROPE.tgtLedge = false;
      return;
    }
  }
  if (src === "voxel") {
    // điểm trên tia gần người chơi nhất
    const t0 = Math.max(0, (PL.x - EYE.x) * FWD.x + (PL.y - EYE.y) * FWD.y + (PL.z - EYE.z) * FWD.z);
    const ox = EYE.x + FWD.x * t0;
    const oy = EYE.y + FWD.y * t0;
    const oz = EYE.z + FWD.z * t0;
    // lệch tâm: (0,0) rồi 4 hướng 5°
    const k = 0.087;
    const ux = -FWD.z;
    const uz = FWD.x;
    const ul = Math.hypot(ux, uz) || 1;
    for (let r = 0; r < 5 && !ROPE.tgtOk; r++) {
      const ox2 = r === 1 ? 1 : r === 2 ? -1 : 0;
      const oy2 = r === 3 ? 1 : r === 4 ? -1 : 0;
      V.x = FWD.x + (ux / ul) * ox2 * k;
      V.y = FWD.y + oy2 * k;
      V.z = FWD.z + (uz / ul) * ox2 * k;
      const vl = Math.hypot(V.x, V.y, V.z);
      V.x /= vl;
      V.y /= vl;
      V.z /= vl;
      P.x = ox;
      P.y = oy;
      P.z = oz;
      if (!voxelRay(voxSolid, P, V, ROPE_RANGE + 2, HIT)) continue;
      const d = Math.hypot(HIT.x - PL.x, HIT.y - PL.y, HIT.z - PL.z);
      if (d > ROPE_RANGE || d < 2) continue;
      if (HIT.y < p.y - 4) continue;
      ROPE.tgt.set(HIT.x, HIT.y, HIT.z);
      ROPE.tgtOk = true;
    }
  } else {
    const i = pickAnchor(src.pts, src.count, EYE, FWD, PL, ROPE.touch ? PICK_TOUCH : PICK_DESKTOP, visibleAnchor);
    if (i >= 0 && ANCH_I === i) {
      ROPE.tgt.set(src.pts[i * 3], src.pts[i * 3 + 1], src.pts[i * 3 + 2]);
      ROPE.tgtOk = true;
      ROPE.tgtIdx = i;
    }
  }
  if (ROPE.tgtOk && CTX.ground && CTX.blocked) {
    A.x = ROPE.tgt.x;
    A.y = ROPE.tgt.y;
    A.z = ROPE.tgt.z;
    ROPE.tgtLedge = mantleSpot(A, p, groundAt, CTX.blocked, M) && (ROPE.src === "voxel" || (src !== "voxel" && src.ledge[ROPE.tgtIdx] === 1));
  } else ROPE.tgtLedge = false;
}

// ───────────── Bấm / nhả ─────────────
export function canUse(): boolean {
  const w = useWorld.getState();
  if (w.overlay || useScope.getState().on) return false;
  if (performance.now() < useCombat.getState().downUntil) return false;
  if (motion.swimming || motion.plunging) return false;
  return true;
}

/** bấm phím / nút: bắn dây vào điểm đang ngắm */
export function ropePress() {
  ROPE.held = true;
  if (ROPE.phase !== PH.idle && ROPE.phase !== PH.fade) return;
  const now = nowS();
  ROPE.mode = ropeModeNow();
  if (!canUse() || !canFire(ROPE.budget, now, motion.grounded, ROPE.mode)) {
    if (ROPE.mode !== "off") ropeSfx.dud();
    return;
  }
  if (CAM.cam) ropeAim(CAM.cam);
  if (!ROPE.tgtOk) {
    ropeSfx.dud();
    return;
  }
  const p = useWorld.getState().player;
  // đang bị bạn kéo mà tự bắn dây → thôi bị kéo
  if (yanking()) yankStop();
  ROPE.a.copy(ROPE.tgt);
  ROPE.ledge = ROPE.tgtLedge;
  ROPE.mate = ROPE.tgtMate;
  ROPE.yankSent = false;
  ROPE.yankFail = false;
  handPoint(p, useWorld.getState().playerYaw);
  ROPE.tip.copy(ROPE.hand);
  ROPE.phase = PH.shot;
  ROPE.t = 0;
  ROPE.shotDur = Math.max(0.06, ROPE.hand.distanceTo(ROPE.a) / SHOT_SPEED);
  ROPE.pressAt = now;
  ROPE.slack = 1;
  markFired(ROPE.budget, now, motion.grounded);
  useRopeUi.setState({ cdUntil: performance.now() + 600 });
  if (motion.gliding) motion.gliding = false;
  // tay vươn về phía điểm bám
  useWorld.getState().playerYaw = Math.atan2(ROPE.a.x - p.x, ROPE.a.z - p.z);
  useWorld.getState().act("cast", ROPE.shotDur * 1000 + 260);
  ropeSfx.shoot();
  grSend(true);
}

/** báo người cùng phòng: dây đang móc (điểm / bạn cùng tổ) hoặc đã thả */
function grSend(on: boolean) {
  if (on) {
    const a = ROPE.a;
    ROPE.grOn = netGr(ROPE.mate ? { m: ROPE.mate } : { a: [Math.round(a.x * 100) / 100, Math.round(a.y * 100) / 100, Math.round(a.z * 100) / 100] });
    ROPE.grAt = performance.now();
  } else if (ROPE.grOn) {
    netGr({});
    ROPE.grOn = false;
  }
}

/** nhả phím / nút: đang đu → thả (giữ đà); nhả sớm (< HOLD_S) → đổi sang kéo */
export function ropeRelease() {
  ROPE.held = false;
  if (ROPE.phase !== PH.swing) return;
  const p = useWorld.getState().player;
  if (nowS() - ROPE.pressAt < HOLD_S) beginZip(p);
  else releaseSwing();
}

/** huỷ ngay (đổi cảnh, mở bảng…): giữ vận tốc hiện tại */
export function ropeCancel() {
  if (ROPE.phase === PH.swing) releaseSwing();
  else if (ROPE.phase === PH.zip) {
    zipVel(ROPE.zip, V);
    motion.vy = V.y * 0.3;
    ROPE.carry.set(V.x * 0.3, 0, V.z * 0.3);
    fadeOut();
  } else if (ROPE.phase === PH.shot || ROPE.phase === PH.tether) fadeOut();
  ROPE.held = false;
}

function fadeOut() {
  ROPE.phase = PH.fade;
  ROPE.t = 0;
  ROPE.mate = "";
  grSend(false);
}

// kéo bạn: server trả lời không được → thu dây
YANK.onRes = (ok, id) => {
  if (!ok && ROPE.mate === id) ROPE.yankFail = true;
};
// bị bạn kéo: chỉ khi dây của mình đang rảnh, dùng tơ nhện được ở đây (không mở bảng / bơi / gục / ống nhòm)
YANK.guard = () => (ROPE.phase === PH.idle || ROPE.phase === PH.fade) && canUse() && ropeModeNow() !== "off";

/** điểm tay phải (ước lượng: vai phải + 0,5 m về phía đầu dây) */
function handPoint(p: THREE.Vector3, yaw: number) {
  const rx = Math.cos(yaw);
  const rz = -Math.sin(yaw);
  const sx = p.x - rx * 0.17;
  const sy = p.y + 1.38;
  const sz = p.z - rz * 0.17;
  const tx = (ROPE.phase === PH.idle ? ROPE.tgt : ROPE.a).x - sx;
  const ty = (ROPE.phase === PH.idle ? ROPE.tgt : ROPE.a).y - sy;
  const tz = (ROPE.phase === PH.idle ? ROPE.tgt : ROPE.a).z - sz;
  const l = Math.hypot(tx, ty, tz) || 1;
  ROPE.hand.set(sx + (tx / l) * 0.5, sy + (ty / l) * 0.5, sz + (tz / l) * 0.5);
}

function attach(p: THREE.Vector3) {
  ropeSfx.attach();
  if (ROPE.mate) {
    // móc vào bạn cùng tổ: giữ thêm chút nữa (HOLD_S) thì gửi yêu cầu kéo; nhả sớm = thu dây
    ROPE.phase = PH.tether;
    ROPE.t = 0;
    return;
  }
  const below = ROPE.a.y < p.y + 1.6;
  // mép có chỗ đứng (mép đảo, mái): giữ hay chạm đều kéo lên đứng — đu dưới mép đảo không có ý nghĩa
  if (ROPE.mode === "pull" || !ROPE.held || below || ROPE.ledge) return beginZip(p);
  // dây quá dài so với độ cao điểm bám (vòng đu sẽ quét đất): kéo nhanh tới điểm trên dây cách móc đúng độ dài an toàn
  // (thường ngang tầm móc, xa móc) rồi mới thả cho đu — cú đu có độ rơi thật, không lê người trên mặt đất
  const d = p.distanceTo(TMPV.set(ROPE.a.x, ROPE.a.y, ROPE.a.z));
  const gy = groundAt(p.x, p.z, p.y + 0.5);
  const L = Math.max(3, Math.min(d, ROPE.a.y - gy - SWING_CLEAR));
  if (d > L + 0.6) {
    const k = L / d;
    A.x = ROPE.a.x + (p.x - ROPE.a.x) * k;
    A.y = ROPE.a.y + (p.y - ROPE.a.y) * k;
    A.z = ROPE.a.z + (p.z - ROPE.a.z) * k;
    beginZipTo(p, true);
  } else beginSwing(p, ROPE.carry.x, motion.grounded ? 4 : motion.vy, ROPE.carry.z);
}

function beginSwing(p: THREE.Vector3, vx: number, vy: number, vz: number) {
  P.x = p.x;
  P.y = p.y + (motion.grounded ? 0.05 : 0);
  P.z = p.z;
  // vận tốc hiện có: đà ngang (đi bộ / đà cũ / đà kéo) + rơi
  V.x = vx;
  V.y = vy;
  V.z = vz;
  A.x = ROPE.a.x;
  A.y = ROPE.a.y;
  A.z = ROPE.a.z;
  const gy = groundAt(p.x, p.z, p.y + 0.5);
  startSwing(ROPE.swing, P, V, A, gy);
  ROPE.carry.set(0, 0, 0);
  motion.grounded = false;
  ROPE.phase = PH.swing;
  ROPE.t = 0;
  ROPE.stall = 0;
  // thử thách "bay xa": đo từ chỗ bắt đầu cú đu đầu tiên của chuỗi (không tính đoạn kéo trước đó)
  if (ROPE.chain === 0) {
    ROPE.fromX = p.x;
    ROPE.fromZ = p.z;
  }
  ROPE.chain++;
  ROPE.vMax = 0;
  ROPE.hDrop = Math.max(0, p.y - (ROPE.a.y - ROPE.swing.lenTarget));
  LAST.x = p.x;
  LAST.z = p.z;
  LAST.touched = false;
}

function beginZip(p: THREE.Vector3) {
  // đích: mép có chỗ đứng → đứng lên mép; móc treo → dừng dưới móc 1,6 m, lùi 0,8 m về phía mình
  if (ROPE.ledge && CTX.blocked && mantleSpot(ROPE.a, p, groundAt, CTX.blocked, M)) {
    ROPE.ledge = true;
    A.x = M.x;
    A.y = M.y + 0.05;
    A.z = M.z;
  } else {
    ROPE.ledge = false;
    const dx = ROPE.a.x - p.x;
    const dz = ROPE.a.z - p.z;
    const dl = Math.hypot(dx, dz) || 1;
    A.x = ROPE.a.x - (dx / dl) * 0.8;
    A.y = ROPE.a.y - 1.6;
    A.z = ROPE.a.z - (dz / dl) * 0.8;
    // không kéo xuống dưới mặt đất
    const gy = groundAt(A.x, A.z, A.y + 1);
    if (A.y < gy) A.y = gy;
  }
  beginZipTo(p, false);
}

/** kéo tới A (đã tính); thenSwing = kéo tới điểm bắt đầu đu, tới nơi mà còn giữ phím thì đu */
function beginZipTo(p: THREE.Vector3, thenSwing: boolean) {
  ROPE.thenSwing = thenSwing;
  P.x = p.x;
  P.y = p.y;
  P.z = p.z;
  startZip(ROPE.zip, P, A);
  ROPE.phase = PH.zip;
  ROPE.t = 0;
  ROPE.carry.set(0, 0, 0);
  motion.grounded = false;
  ropeSfx.whoosh(Math.min(1.3, ROPE.zip.dur * 1.4));
}

function releaseSwing() {
  const s = ROPE.swing;
  motion.vy = s.vy + (s.vy > 0 ? 2 : 0);
  ROPE.carry.set(s.vx, 0, s.vz);
  motion.grounded = false;
  fadeOut();
  ropeSfx.whoosh(Math.min(1.3, Math.hypot(s.vx, s.vy, s.vz) / 18));
  hudSwing(true);
}

function finishZip(s: { player: THREE.Vector3; playerYaw: number; addShake: (n: number) => void }) {
  const p = s.player;
  if (ROPE.thenSwing && ROPE.held) {
    // tới điểm bắt đầu đu: giữ đà theo hướng kéo (ngang) để vòng đu bắt đầu mượt
    const dx = ROPE.zip.tx - ROPE.zip.sx;
    const dz = ROPE.zip.tz - ROPE.zip.sz;
    const dl = Math.hypot(dx, dz) || 1;
    beginSwing(p, (dx / dl) * 6, 0, (dz / dl) * 6);
    return;
  }
  if (ROPE.ledge && !ROPE.thenSwing) {
    // trèo lên mép: đứng hẳn trên đó
    motion.vy = 0;
    motion.grounded = true;
    motion.landAt = performance.now();
    ROPE.carry.set(0, 0, 0);
    strike("land", p.x, p.y + 0.05, p.z, { r: 1, yaw: s.playerYaw, color: "#e8f6ff" });
    s.addShake(fxReducedMotion() ? 0.02 : 0.06);
    markGrounded(ROPE.budget);
    ROPE.chain = 0;
  } else {
    // móc treo: bật lên + đà tới trước (nối tiếp được bằng dây khác / tàu lượn)
    const dx = ROPE.a.x - ROPE.zip.sx;
    const dz = ROPE.a.z - ROPE.zip.sz;
    const dl = Math.hypot(dx, dz) || 1;
    motion.vy = 7.5;
    ROPE.carry.set((dx / dl) * 6, 0, (dz / dl) * 6);
    motion.grounded = false;
  }
  fadeOut();
}

// ───────────── Mỗi khung (Player gọi) ─────────────
/**
 * Player gọi ngay sau phần trọng lực kỳ dị của cảnh. true = dây đang lái vị trí khung này (Player bỏ qua đi / rơi).
 * Ngoài lúc kéo / đu: áp đà ngang còn lại sau khi thả dây (có va chạm).
 */
export function ropeDrive(dt: number, s: { player: THREE.Vector3; playerYaw: number; camYaw: number; input: { x: number; y: number }; addShake: (n: number) => void }, blk: Blocked | undefined): boolean {
  const p = s.player;
  if (motion.grounded && ROPE.phase !== PH.zip && ROPE.phase !== PH.swing) {
    if (ROPE.budget.air || ROPE.chain) landed(p);
    markGrounded(ROPE.budget);
  }
  // dây còn móc: nhắc lại cho người cùng phòng (người vào sau / tin bị mất)
  if (ROPE.grOn && performance.now() - ROPE.grAt > COOP.GR_KEEP_MS) grSend(true);
  // huỷ khi không còn dùng được (mở bảng, ống nhòm, bơi, gục…)
  if ((ROPE.phase === PH.swing || ROPE.phase === PH.zip || ROPE.phase === PH.shot || ROPE.phase === PH.tether) && (!canUse() || ropeModeNow() === "off")) ropeCancel();
  // dây móc vào bạn cùng tổ: đầu dây theo bạn ấy (bạn ra khỏi phòng / khu → thu dây)
  if ((ROPE.phase === PH.shot || ROPE.phase === PH.tether) && ROPE.mate && !matePos(ROPE.mate, ROPE.a)) fadeOut();
  if (ROPE.phase === PH.shot || ROPE.phase === PH.fade || ROPE.phase === PH.idle) handPoint(p, s.playerYaw);
  switch (ROPE.phase) {
    case PH.shot: {
      ROPE.t += dt;
      const k = Math.min(1, ROPE.t / ROPE.shotDur);
      ROPE.tip.lerpVectors(ROPE.hand, ROPE.a, k);
      if (k >= 1) attach(p);
      break;
    }
    case PH.tether: {
      ROPE.t += dt;
      ROPE.tip.copy(ROPE.a);
      ROPE.slack = Math.max(0, ROPE.slack - dt * 9);
      handPoint(p, s.playerYaw);
      if (!ROPE.yankSent) {
        if (!ROPE.held) fadeOut();
        else if (nowS() - ROPE.pressAt >= HOLD_S) {
          ROPE.yankSent = true;
          if (!netYank(ROPE.mate)) fadeOut();
          else ropeSfx.whoosh(0.8);
        }
      } else {
        // bạn đã tới gần / hết giờ / server từ chối → thu dây
        const d = Math.hypot(ROPE.a.x - p.x, ROPE.a.y - 1.1 - p.y, ROPE.a.z - p.z);
        if (ROPE.yankFail || d < COOP.YANK_STOP + 1.3 || ROPE.t > COOP.YANK_MAX_S + 1.2) fadeOut();
      }
      return false;
    }
    case PH.fade: {
      ROPE.t += dt;
      const k = Math.min(1, ROPE.t / 0.14);
      ROPE.tip.lerp(ROPE.hand, k);
      ROPE.slack = Math.min(1, ROPE.slack + dt * 8);
      if (k >= 1) ROPE.phase = PH.idle;
      break;
    }
    case PH.zip: {
      ROPE.t += dt;
      motion.gliding = false;
      const z = ROPE.zip;
      z.t += dt;
      const u = zipAt(z, P);
      zipVel(z, V);
      // va vật cản giữa đường (trừ đoạn cuối — đích nằm sát vật) → dừng, rơi với một phần đà
      if (u < 0.85 && solidAt(P.x, P.y, P.z, 0) && !(blk === undefined && CTX.blocked)) {
        motion.vy = V.y * 0.3;
        ROPE.carry.set(V.x * 0.3, 0, V.z * 0.3);
        fadeOut();
        return false;
      }
      p.set(P.x, P.y, P.z);
      motion.vy = V.y;
      motion.grounded = false;
      faceAlong(s, V.x, V.z, dt);
      ROPE.slack = Math.max(0, ROPE.slack - dt * 9);
      ROPE.tip.copy(ROPE.a);
      handPoint(p, s.playerYaw);
      if (u >= 1) finishZip(s);
      return true;
    }
    case PH.swing: {
      ROPE.t += dt;
      const sw = ROPE.swing;
      // nhảy giữa lúc đu (jump() trên không bật tàu lượn) → thả dây + bật cao thêm
      if (motion.gliding) {
        motion.gliding = false;
        releaseSwing();
        motion.vy += 4;
        return false;
      }
      // hướng đạp theo máy quay (như đi bộ)
      const yaw = s.camYaw;
      const ix = -Math.sin(yaw) * s.input.y + Math.cos(yaw) * s.input.x;
      const iz = -Math.cos(yaw) * s.input.y - Math.sin(yaw) * s.input.x;
      LAST.touched = false;
      const ok = swingAdvance(sw, dt, ix, iz, collideSwing);
      if (!ok) {
        ROPE.carry.set(0, 0, 0);
        motion.vy = 0;
        fadeOut();
        return false;
      }
      p.set(sw.px, sw.py, sw.pz);
      motion.vy = sw.vy;
      motion.grounded = false;
      faceAlong(s, sw.vx, sw.vz, dt);
      const sp = Math.hypot(sw.vx, sw.vy, sw.vz);
      if (sp > ROPE.vMax) ROPE.vMax = sp;
      const dist = Math.hypot(sw.px - sw.ax, sw.py - sw.ay, sw.pz - sw.az);
      ROPE.slack = Math.min(1, Math.max(0, (sw.len - dist) / 1.5));
      ROPE.tip.copy(ROPE.a);
      handPoint(p, s.playerYaw);
      hudSwing(false);
      // kẹt (vướng vật cản / treo lặng dưới móc) → thả
      ROPE.stall = sp < 1.5 ? ROPE.stall + dt : 0;
      // chạm đất chậm → thôi đu (đứng xuống)
      if ((LAST.touched && Math.hypot(sw.vx, sw.vz) < 3 && ROPE.t > 0.25) || ROPE.stall > 0.45) {
        ROPE.carry.set(sw.vx, 0, sw.vz);
        motion.vy = 0;
        fadeOut();
        return false;
      }
      return true;
    }
  }
  // đà còn lại sau khi thả dây
  const c = ROPE.carry;
  if (c.x !== 0 || c.z !== 0) {
    const nx = p.x + c.x * dt;
    const nz = p.z + c.z * dt;
    if (!blk || !blk(nx, nz, p.y)) {
      p.x = nx;
      p.z = nz;
    } else if (!blk(nx, p.z, p.y)) {
      p.x = nx;
      c.z = 0;
    } else if (!blk(p.x, nz, p.y)) {
      p.z = nz;
      c.x = 0;
    } else c.set(0, 0, 0);
    if (!motion.gliding && Math.hypot(c.x, c.z) > 1.5) faceAlong(s, c.x, c.z, dt);
    c.multiplyScalar(Math.exp(-dt * (motion.grounded ? 7 : motion.gliding ? 1.2 : 0.35)));
    if (c.lengthSq() < 0.04) c.set(0, 0, 0);
  }
  return false;
}

function collideSwing(sw: Swing) {
  // mặt đất
  const gy = groundAt(sw.px, sw.pz, sw.py + 0.5);
  if (sw.py < gy) {
    sw.py = gy;
    if (sw.vy < 0) sw.vy = 0;
    LAST.touched = true;
  }
  // tường: lùi về vị trí ngang cũ, mất vận tốc ngang
  if (solidAt(sw.px, sw.py, sw.pz, 1)) {
    sw.px = LAST.x;
    sw.pz = LAST.z;
    sw.vx *= -0.15;
    sw.vz *= -0.15;
  } else {
    LAST.x = sw.px;
    LAST.z = sw.pz;
  }
}

function faceAlong(s: { playerYaw: number }, vx: number, vz: number, dt: number) {
  if (vx * vx + vz * vz < 0.5) return;
  let d = Math.atan2(vx, vz) - s.playerYaw;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  s.playerYaw += d * Math.min(1, dt * 10);
}

// ───────────── Bảng đo + thử thách ─────────────
let hudAt = 0;
function hudSwing(final: boolean) {
  const t = performance.now();
  if (!final && t - hudAt < 125) return;
  hudAt = t;
  const L = ROPE.swing.len;
  useRopeUi.setState({ L, T: pendulumPeriod(L, ROPE_G), vPred: bottomSpeed(ROPE.hDrop, ROPE_G), vMeas: ROPE.vMax, chain: ROPE.chain });
  // thử thách 2: nối 3 cú đu không chạm đất
  if (ROPE.chain >= 3 && !useRopeUi.getState().ch2) {
    useRopeUi.setState({ ch2: true });
    saveCh(2);
  }
}
function landed(p: THREE.Vector3) {
  if (ROPE.chain >= 1) {
    const d = Math.hypot(p.x - ROPE.fromX, p.z - ROPE.fromZ);
    const ui = useRopeUi.getState();
    const patch: Partial<ReturnType<typeof useRopeUi.getState>> = { chain: 0 };
    if (ROPE.chain === 1 && d > ui.best) patch.best = Math.round(d * 10) / 10;
    // thử thách 1: một cú đu duy nhất bay xa ≥ 30 m
    if (ROPE.chain === 1 && d >= 30 && !ui.ch1) {
      patch.ch1 = true;
      saveCh(1);
    }
    useRopeUi.setState(patch);
  }
  ROPE.chain = 0;
}

/** dọn khi rời cảnh / gỡ Player */
export function ropeReset() {
  grSend(false);
  ROPE.mate = "";
  ROPE.phase = PH.idle;
  ROPE.held = false;
  ROPE.carry.set(0, 0, 0);
  ROPE.fov = 0;
  ROPE.tgtOk = false;
  ROPE.chain = 0;
}

// DEV: script kiểm thử trình duyệt bấm / nhả và đọc trạng thái dây
if (typeof window !== "undefined" && process.env.NODE_ENV !== "production") (window as unknown as { __rope: unknown }).__rope = { ROPE, ropePress, ropeRelease, useRopeUi, ropeAim };
