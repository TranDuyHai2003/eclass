"use client";
/**
 * Tơ nhện — hình + điều khiển (gắn trong Player): dây ribbon có độ chùng khi bắn, căng khi kéo / đu (1 lệnh vẽ) và vòng sáng
 * đánh dấu điểm bám trong tầm, vòng to xoay = điểm đang ngắm (InstancedMesh, 1 lệnh vẽ). Phím V: chạm = kéo tới, giữ = đu.
 * Cả hai mesh luôn "hiện" với drawRange / count 0 khi không dùng → shader được biên dịch lúc nạp cảnh, không khựng lần bắn đầu.
 * Không cấp phát mỗi khung: hình học và mảng đệm dựng một lần, chỉ ghi số vào.
 */
import { useEffect, useMemo } from "react";
import { useFrame, type RootState } from "@react-three/fiber";
import * as THREE from "three";
import { useWorld } from "../store";
import { fxReducedMotion } from "../fx/fxClock";
import { PREFS } from "../ui/prefs";
import { PH, ROPE, ropeAim, ropeCancel, ropeModeNow, ropePress, ropeRelease, ropeReset, setRopeScene, useRopeUi, type Blocked, type Ground } from "./rope";
import { ROPE_RANGE } from "@/lib/world/grapple";
import { ArmReach, type ArmTarget } from "./ArmReach";
import { drawRibbon, disposeRopeMesh, hideRibbon, makeRopeMesh } from "./ribbon";
import { mateName, yanking } from "./yank";
import { CAM } from "../combat/combat";

const MAX_RINGS = 40;

const RING_VS = /* glsl */ `
attribute float aHi;
uniform float uTime;
varying vec2 vUv;
varying float vHi;
void main() {
  vUv = uv * 2.0 - 1.0;
  vHi = aHi;
  vec4 c = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float d = distance(c.xyz, cameraPosition);
  // cỡ gần như không đổi trên màn hình
  float s = clamp(d * 0.034, 0.3, 1.7) * (1.0 + aHi * (0.55 + 0.08 * sin(uTime * 6.0)));
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 wp = c.xyz + (right * position.x + up * position.y) * s;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`;
const RING_FS = /* glsl */ `
uniform float uTime;
varying vec2 vUv;
varying float vHi;
void main() {
  float r = length(vUv);
  float ring = smoothstep(0.07, 0.0, abs(r - 0.62));
  float dot0 = smoothstep(0.14, 0.08, r);
  // điểm đang ngắm: 4 ngoặc xoay quanh + chấm giữa
  float ang = atan(vUv.y, vUv.x) + uTime * 2.2;
  float br = smoothstep(0.06, 0.0, abs(r - 0.86)) * step(0.55, fract(ang / 1.5707963 + 0.25));
  vec3 cold = vec3(0.55, 0.92, 1.0);
  vec3 warm = vec3(1.0, 0.86, 0.45);
  vec3 col = mix(cold, warm, vHi);
  float a = ring * mix(0.55, 1.0, vHi) + (br + dot0) * vHi;
  if (a < 0.01) discard;
  gl_FragColor = vec4(col * (1.0 + vHi * 1.5), a);
}`;

/** gắn trong Player: ground / blocked của cảnh (giống Player) */
export function Grapple({ ground, blocked }: { ground?: Ground; blocked?: Blocked }) {
  const scene = useWorld((s) => s.scene);
  // ngữ cảnh cảnh hiện tại cho bộ ngắm / kéo (mỗi lần dựng lại: ground / blocked của cảnh có thể là hàm mới)
  useEffect(() => setRopeScene(scene, ground, blocked));

  const rope = useMemo(() => makeRopeMesh("grapple:rope"), []);

  const rings = useMemo(() => {
    const g = new THREE.PlaneGeometry(1, 1);
    const hi = new THREE.InstancedBufferAttribute(new Float32Array(MAX_RINGS), 1);
    hi.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("aHi", hi);
    const m = new THREE.ShaderMaterial({ vertexShader: RING_VS, fragmentShader: RING_FS, uniforms: { uTime: { value: 0 } }, transparent: true, depthWrite: false, depthTest: false });
    const im = new THREE.InstancedMesh(g, m, MAX_RINGS);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled = false;
    im.renderOrder = 4;
    im.count = 1;
    im.name = "grapple:rings";
    im.userData.noReal = true;
    // một vòng nằm sẵn dưới đất lúc nạp (biên dịch shader), ẩn sau khung đầu
    const a = im.instanceMatrix.array as Float32Array;
    for (let i = 0; i < MAX_RINGS; i++) a.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -500, 0, 1], i * 16);
    return im;
  }, []);

  useEffect(
    () => () => {
      disposeRopeMesh(rope);
      rings.geometry.dispose();
      (rings.material as THREE.Material).dispose();
    },
    [rope, rings],
  );

  // phím V: chạm = kéo, giữ = đu
  useEffect(() => {
    ROPE.touch = typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;
    const typing = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
    };
    const down = (e: KeyboardEvent) => {
      if (e.repeat || typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "v" || e.key === "V") ropePress();
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === "v" || e.key === "V") ropeRelease();
    };
    const blur = () => ropeRelease();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      ropeCancel();
      ropeReset();
      useRopeUi.setState({ mode: "off", target: false });
    };
  }, []);

  const st = useMemo<Tick>(() => ({ aimAt: 0, uiAt: 0, frames: 0 }), []);

  useFrame((state, rawDt) => tick(state, rawDt, rope, rings, st));

  return (
    <>
      <primitive object={rope} />
      <primitive object={rings} />
      <ArmReach root={selfRoot} target={LOCAL_ARM} />
    </>
  );
}


type Tick = { aimAt: number; uiAt: number; frames: number };
/** mỗi khung: ngắm, HUD thưa, FOV, vòng điểm bám, dây */
function tick(state: RootState, rawDt: number, rope: THREE.Mesh, rings: THREE.InstancedMesh, st: Tick) {
  const now = performance.now();
  const t = state.clock.elapsedTime;
  st.frames++;
  ROPE.mode = ropeModeNow();
  const cam = state.camera;
  const idle = ROPE.phase === PH.idle;
  // ── ngắm ~12 lần / giây (chỉ khi rảnh)
  if (idle && now - st.aimAt > 80) {
    st.aimAt = now;
    ropeAim(cam);
  }
  if (ROPE.mode === "off") ROPE.tgtOk = false;
  // ── HUD (thưa)
  if (now - st.uiAt > 150) {
    st.uiAt = now;
    const u = useRopeUi.getState();
    const target = ROPE.tgtOk || !idle;
    // đang ngắm / đang kéo bạn cùng tổ → HUD nhắc "Giữ V: kéo …"
    const mid = idle && ROPE.tgtOk && !yanking() ? ROPE.tgtMate : ROPE.phase === PH.tether || (ROPE.phase === PH.shot && ROPE.mate) ? ROPE.mate : "";
    const mate = mid ? mateName(mid) : "";
    const pulling = !!mid && ROPE.phase === PH.tether && ROPE.yankSent;
    if (u.mode !== ROPE.mode || u.target !== target || u.mate !== mate || u.pulling !== pulling) useRopeUi.setState({ mode: ROPE.mode, target, mate, pulling });
  }
  // ── FOV giãn nhẹ khi bị kéo / đu nhanh (giảm chuyển động → 30%)
  let fk = 0;
  if (ROPE.phase === PH.zip) fk = 7 * (1 - Math.min(1, ROPE.zip.t / ROPE.zip.dur));
  else if (ROPE.phase === PH.swing) fk = Math.min(8, Math.hypot(ROPE.swing.vx, ROPE.swing.vy, ROPE.swing.vz) * 0.28);
  if (fxReducedMotion()) fk *= 0.3;
  ROPE.fov += (fk - ROPE.fov) * Math.min(1, rawDt * 6);
  if (Math.abs(ROPE.fov) < 0.01) ROPE.fov = 0;

  // ── vòng điểm bám (cập nhật khi đổi / 10 lần / giây)
  const src = ROPE.src;
  const showRings = ROPE.mode !== "off" && !PREFS.photo;
  const ma = rings.instanceMatrix.array as Float32Array;
  const hi = rings.geometry.getAttribute("aHi") as THREE.InstancedBufferAttribute;
  const ha = hi.array as Float32Array;
  let n = 0;
  if (st.frames <= 2) n = 1;
  else if (showRings) {
    const p = useWorld.getState().player;
    // bạn cùng tổ đang được ngắm: vòng to ở ngực bạn ấy
    if (idle && ROPE.tgtOk && ROPE.tgtMate) {
      ma[12] = ROPE.tgt.x;
      ma[13] = ROPE.tgt.y;
      ma[14] = ROPE.tgt.z;
      ha[0] = 1;
      n = 1;
    }
    if (src && src !== "voxel") {
      for (let i = 0; i < src.count && n < MAX_RINGS; i++) {
        const x = src.pts[i * 3];
        const y = src.pts[i * 3 + 1];
        const z = src.pts[i * 3 + 2];
        if (Math.hypot(x - p.x, y - p.y, z - p.z) > ROPE_RANGE) continue;
        ma[n * 16 + 12] = x;
        ma[n * 16 + 13] = y;
        ma[n * 16 + 14] = z;
        ha[n] = idle && ROPE.tgtOk && ROPE.tgtIdx === i ? 1 : 0;
        n++;
      }
    } else if (src === "voxel" && idle && ROPE.tgtOk && !ROPE.tgtMate) {
      ma[12] = ROPE.tgt.x;
      ma[13] = ROPE.tgt.y;
      ma[14] = ROPE.tgt.z;
      ha[0] = 1;
      n = 1;
    }
    // dây đang móc: giữ vòng ở điểm bám
    if (!idle && ROPE.phase !== PH.fade && n < MAX_RINGS && src === "voxel" && !ROPE.mate) {
      ma[n * 16 + 12] = ROPE.a.x;
      ma[n * 16 + 13] = ROPE.a.y;
      ma[n * 16 + 14] = ROPE.a.z;
      ha[n] = 0;
      n++;
    }
  }
  rings.count = n;
  rings.visible = n > 0;
  rings.instanceMatrix.needsUpdate = true;
  hi.needsUpdate = true;
  (rings.material as THREE.ShaderMaterial).uniforms.uTime.value = t;

  // ── dây (ArmReach vẽ lại sau khi đặt đầu dây vào bàn tay thật)
  LIVE.mesh = rope;
  LIVE.cam = cam;
  LIVE.t = t;
  drawRope(rope, cam, t, st.frames <= 2);
}

const LIVE: { mesh: THREE.Mesh | null; cam: THREE.Camera | null; t: number } = { mesh: null, cam: null, t: 0 };
/** vẽ lại dây với ROPE.hand mới (gọi từ ArmReach sau khi tay đã vươn) */
export function redrawRope() {
  if (LIVE.mesh && LIVE.cam && ROPE.phase !== PH.idle) drawRope(LIVE.mesh, LIVE.cam, LIVE.t, false);
}

/** dây của mình: tay → đầu dây (đang bay / móc / thu về) */
function drawRope(mesh: THREE.Mesh, cam: THREE.Camera, t: number, warm: boolean) {
  if (ROPE.phase === PH.idle && !warm) return hideRibbon(mesh);
  drawRibbon(mesh, cam, t, ROPE.hand, ROPE.tip, ROPE.slack, ROPE.phase === PH.fade ? Math.max(0, 1 - ROPE.t / 0.14) : 1, warm);
}

/** tay phải của mình vươn theo dây (ArmReach) */
const selfRoot = () => CAM.self;
const LOCAL_ARM: ArmTarget = {
  active: () => ROPE.phase === PH.shot || ROPE.phase === PH.swing || ROPE.phase === PH.zip || ROPE.phase === PH.tether,
  tip: ROPE.tip,
  hand: ROPE.hand,
  onHand: redrawRope,
};
