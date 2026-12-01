"use client";
/**
 * Biển sống (lượt "Sống động") — đọc được ở góc xây mặc định (toàn đảo):
 *  • thuyền đánh cá (mẫu Blender `fishBoat` có sẵn trong factory_props.glb — không thêm asset) chạy chậm trên luồng ngoài khơi Đông /
 *    Tây, bồng bềnh, kèm VỆT SÓNG ĐUÔI chữ V (shader, bọt đứt đoạn trôi theo) — 2 lệnh vẽ;
 *  • sóng bọt vỗ chân vách đá (màn có vách — Vịnh Thuỷ Lộ 22–24): bụi nước bắn lên rồi rơi ở cạnh ô đá giáp nước, mỗi chỗ một nhịp
 *    2,6–4,2 s lệch pha (không đồng loạt, không chớp) — 1 lệnh vẽ, chỉ dựng khi có vách.
 * Giảm chuyển động: thuyền neo đứng, không bụi nước. Móc so sánh: `__factoryLive(false)` (seaLive.on) ẩn cả lớp.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { fxReducedMotion } from "../fx/fxClock";
import { useWorld } from "../store";
import { propMaterial, type DressSrc } from "./dressPlan";
import { loadProps } from "./FactoryDress";
import { cliffRocks, islandOf, lookU } from "./factoryLook";
import { loadFactoryModels, type FactoryModel } from "./factoryModels";
import { boatLanes, boatPose, surfPeriod, surfSpots } from "./seaPlan";
import { live, specOf, useFactory } from "./factoryState";
import { SEA_Y } from "./factoryBargeRig";

export const seaLive = { on: true };

const LAMP = new THREE.Color(1.25, 0.86, 0.5);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

export function FactorySea() {
  const level = useFactory((s) => s.level);
  const rev = useFactory((s) => s.rev);
  const quality = useWorld((s) => s.quality);
  const [boat, setBoat] = useState<FactoryModel | null>(null);
  useEffect(() => {
    let alive = true;
    loadFactoryModels()
      .then((set) => loadProps(set.man))
      .then((p) => {
        if (alive && p.fishBoat) setBoat(p.fishBoat);
      })
      .catch(() => {
        /* thiếu mẫu → không thuyền (cảnh vẫn chạy) */
      });
    return () => {
      alive = false;
    };
  }, []);
  // luồng theo cỡ bản đồ
  const W = live.W;
  const H = live.H;
  const lanes = useMemo(() => {
    const all = boatLanes(W, H);
    return quality === "low" ? all.slice(0, 2) : all;
  }, [W, H, quality]);
  // vách đá: chỉ màn có cờ vách (Thuỷ Lộ) — dựng lại khi bố cục / màn đổi
  const spots = useMemo(() => {
    const spec = specOf(level);
    const L = live.layout;
    if (!cliffRocks(spec) || !L || L.ruleset !== 2 || !L.height || L.W !== live.W || L.H !== live.H) return [];
    const src: DressSrc = { W: L.W, H: L.H, land: live.land, height: L.height, tflags: L.tflags, ramp: L.ramp, ents: [], island: islandOf(spec), level, cliff: true };
    return surfSpots(src, quality === "low" ? 28 : 72);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level, rev, quality]);
  return (
    <group name="perf:sea">
      {boat && <Boats boat={boat} lanes={lanes} />}
      {spots.length > 0 && <Surf spots={spots} />}
    </group>
  );
}

// ───────────── thuyền + vệt sóng đuôi ─────────────

function wakeMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: lookU.uTime, uMotion: lookU.uMotion, uFoam: lookU.uFoam, uNight: lookU.uNight },
    vertexShader: /* glsl */ `
varying vec2 vUv; varying vec3 vW;
void main() {
  vUv = uv;
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    fragmentShader: /* glsl */ `
uniform float uTime; uniform float uMotion; uniform vec3 uFoam; uniform float uNight;
varying vec2 vUv; varying vec3 vW;
float h1(vec2 p){ p = fract(p * vec2(0.1031, 0.103)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float n1(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h1(i), h1(i + vec2(1.0, 0.0)), f.x), mix(h1(i + vec2(0.0, 1.0)), h1(i + vec2(1.0, 1.0)), f.x), f.y); }
void main() {
  // u: 0 ở đuôi thuyền → 1 cuối vệt; v: −1…1 ngang
  float u = vUv.x;
  float v = vUv.y * 2.0 - 1.0;
  float t = uTime * uMotion;
  // hai nhánh chữ V (góc Kelvin ~ 19°) + vệt rối giữa sát đuôi
  float arm = abs(abs(v) - u * 0.92);
  float px = fwidth(arm) + 0.02;
  // nhánh loe rộng dần + đứt đoạn theo nhiễu trôi (không thành hai vạch thẳng)
  float lines = 1.0 - smoothstep(0.02 + u * 0.05, 0.08 + u * 0.12 + px, arm);
  float mid = (1.0 - smoothstep(0.0, 0.22 + u * 0.25, abs(v))) * (1.0 - smoothstep(0.0, 0.55, u));
  float br = smoothstep(0.4, 0.8, n1(vec2(u * 11.0 + t * 1.3, v * 5.0 + t * 0.4)));
  float a = max(lines * br * 0.85, mid * (0.3 + 0.5 * br)) * (1.0 - smoothstep(0.25, 0.9, u)) * smoothstep(0.0, 0.04, u);
  if (a < 0.01) discard;
  gl_FragColor = vec4(uFoam * (1.0 - 0.35 * uNight), a * 0.8);
}`,
  });
}

function Boats({ boat, lanes }: { boat: FactoryModel; lanes: ReturnType<typeof boatLanes> }) {
  const n = lanes.length;
  const set = useMemo(() => {
    const g = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(boat.near.attributes)) g.setAttribute(k, a);
    g.setIndex(boat.near.index);
    g.setAttribute("aAnim", new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4));
    const mat = propMaterial(boat.parts, boat.parts.names.map(() => 0));
    const mesh = new THREE.InstancedMesh(g, mat, n);
    for (let i = 0; i < n; i++) mesh.setColorAt(i, LAMP);
    mesh.frustumCulled = false;
    mesh.name = "perf:sea-boats";
    // vệt sóng: mặt phẳng dài 5,5 m × rộng 4 m, gốc ở đuôi (u = 0) kéo về −X (phía sau thuyền)
    const wg = new THREE.PlaneGeometry(5.5, 4, 1, 1).rotateX(-Math.PI / 2).translate(-2.75, 0, 0);
    // uv.x: 0 ở đuôi → 1 cuối vệt (PlaneGeometry uv.x tăng theo +X → đảo)
    const uv = wg.getAttribute("uv") as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
    const wmat = wakeMaterial();
    const wake = new THREE.InstancedMesh(wg, wmat, n);
    wake.frustumCulled = false;
    wake.renderOrder = 3;
    wake.name = "perf:sea-wakes";
    return { g, mat, mesh, wg, wmat, wake };
  }, [boat, n]);
  useEffect(
    () => () => {
      set.g.dispose();
      set.mat.dispose();
      set.mesh.dispose();
      set.wg.dispose();
      set.wmat.dispose();
      set.wake.dispose();
    },
    [set],
  );
  const grp = useRef<THREE.Group>(null);
  const tAnchor = useRef(0);
  useFrame((st, dt) => {
    if (grp.current) grp.current.visible = seaLive.on;
    if (!seaLive.on) return;
    const calm = fxReducedMotion();
    if (!calm) tAnchor.current += Math.min(dt, 0.1);
    const t = tAnchor.current;
    const tb = st.clock.elapsedTime;
    // đuôi thuyền ở −0,95 m theo trục mẫu (thuyền dài 2 m)
    for (let i = 0; i < n; i++) {
      const l = lanes[i];
      const p = boatPose(l, t);
      const bob = calm ? 0 : Math.sin(tb * 1.3 + i * 2.1);
      _e.set(calm ? 0 : 0.035 * Math.sin(tb * 0.9 + i), p.yaw, calm ? 0 : 0.025 * bob, "YXZ");
      _q.setFromEuler(_e);
      _p.set(p.x, SEA_Y - 0.1 + 0.035 * bob, p.z);
      _s.setScalar(l.scale);
      set.mesh.setMatrixAt(i, _m.compose(_p, _q, _s));
      // vệt: phẳng trên mặt nước, gốc tại đuôi; giảm chuyển động → thuyền đứng, không vệt
      _q.setFromAxisAngle(_p.set(0, 1, 0), p.yaw);
      const bx = Math.cos(p.yaw);
      const bz = -Math.sin(p.yaw);
      _p.set(p.x - bx * 0.95 * l.scale, SEA_Y + 0.012, p.z - bz * 0.95 * l.scale);
      _s.set(l.scale, 1, l.scale * (calm ? 0 : 1));
      set.wake.setMatrixAt(i, _m.compose(_p, _q, _s));
    }
    set.mesh.instanceMatrix.needsUpdate = true;
    set.wake.instanceMatrix.needsUpdate = true;
  });
  return (
    <group ref={grp}>
      <primitive object={set.mesh} />
      <primitive object={set.wake} />
    </group>
  );
}

// ───────────── sóng vỗ vách đá ─────────────

function Surf({ spots }: { spots: ReturnType<typeof surfSpots> }) {
  const set = useMemo(() => {
    const n = spots.length;
    const base = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute("position", base.getAttribute("position"));
    g.setAttribute("uv", base.getAttribute("uv"));
    const off = new Float32Array(n * 3);
    const par = new Float32Array(n * 4);
    spots.forEach((s, i) => {
      off[i * 3] = s.x;
      off[i * 3 + 1] = SEA_Y;
      off[i * 3 + 2] = s.z;
      par[i * 4] = s.phase;
      par[i * 4 + 1] = s.size;
      par[i * 4 + 2] = s.nx;
      par[i * 4 + 3] = s.nz;
    });
    g.setAttribute("aOff", new THREE.InstancedBufferAttribute(off, 3));
    g.setAttribute("aPar", new THREE.InstancedBufferAttribute(par, 4));
    g.instanceCount = n;
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: lookU.uTime, uMotion: lookU.uMotion, uFoam: lookU.uFoam, uNight: lookU.uNight, uSunCol: lookU.uSunCol },
      vertexShader: /* glsl */ `
attribute vec3 aOff; attribute vec4 aPar;
uniform float uTime; uniform float uMotion;
varying vec2 vUv; varying float vLife; varying float vSeed;
void main() {
  vUv = uv;
  float per = ${surfPeriod(0).toFixed(2)} + 1.6 * aPar.x;
  float life = fract(uTime / per + aPar.x * 7.31);
  vLife = life;
  vSeed = aPar.x;
  // bụi nước: dâng nhanh (0 → 0,35 chu kỳ) rồi rơi + loe rộng; ngả ra biển theo pháp tuyến
  float rise = sin(min(life / 0.55, 1.0) * 1.5708);
  float hgt = (0.35 + 0.75 * aPar.y) * rise;
  float wid = (0.45 + 0.5 * aPar.y) * (0.55 + 0.9 * life);
  vec3 c = aOff + vec3(aPar.z, 0.0, aPar.w) * (0.08 + 0.25 * life);
  c.y += hgt * 0.5;
  vec4 mv = viewMatrix * vec4(c, 1.0);
  mv.xy += position.xy * vec2(wid, max(hgt, 0.05) + 0.25);
  gl_Position = projectionMatrix * mv;
  if (uMotion < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`,
      fragmentShader: /* glsl */ `
uniform vec3 uFoam; uniform float uNight; uniform vec3 uSunCol;
varying vec2 vUv; varying float vLife; varying float vSeed;
float h1(vec2 p){ p = fract(p * vec2(0.1031, 0.103)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float n1(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h1(i), h1(i + vec2(1.0, 0.0)), f.x), mix(h1(i + vec2(0.0, 1.0)), h1(i + vec2(1.0, 1.0)), f.x), f.y); }
void main() {
  vec2 q = vUv * 2.0 - 1.0;
  // cụm bọt: đáy rộng đặc, ngọn tơi; vỡ theo nhiễu
  // bông mềm (không cắt ngưỡng cứng → không ra mảng vuông khi nhìn gần): thân tròn mờ mép, hai lớp nhiễu làm tơi, tan dần từ ngọn
  float body = 1.0 - smoothstep(0.2, 1.0, length(vec2(q.x * (1.0 + 0.4 * vUv.y), q.y * 0.9 + 0.1)));
  float tex = 0.6 * n1(vUv * vec2(4.0, 3.5) + vSeed * 31.0 + vLife * 2.0) + 0.4 * n1(vUv * vec2(9.0, 8.0) - vSeed * 17.0 - vLife * 3.0);
  float a = body * body * (0.45 + 0.55 * tex) * (1.0 - 0.6 * vLife * vUv.y);
  // tắt dần cuối đợt, mờ lúc mới dâng (không bật đột ngột)
  a *= smoothstep(0.0, 0.08, vLife) * (1.0 - smoothstep(0.55, 1.0, vLife));
  if (a < 0.02) discard;
  vec3 col = mix(uFoam, vec3(1.0), 0.35) * (1.0 - 0.45 * uNight) + uSunCol * 0.05;
  gl_FragColor = vec4(col, a * 0.85);
}`,
    });
    const mesh = new THREE.Mesh(g, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    mesh.name = "perf:sea-surf";
    return { g, mat, base, mesh };
  }, [spots]);
  useEffect(
    () => () => {
      set.g.dispose();
      set.base.dispose();
      set.mat.dispose();
    },
    [set],
  );
  useFrame(() => {
    set.mesh.visible = seaLive.on;
  });
  return <primitive object={set.mesh} />;
}
