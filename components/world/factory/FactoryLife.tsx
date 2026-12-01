"use client";
/**
 * Lượt Vui — "thế giới sống" quanh nhà máy: drone chở kiện bay giữa kho phát / bến (cất cánh, bay vòng cung, hạ, lơ lửng), cánh quạt
 * quay; chim biển lượn vòng quanh đảo, vỗ cánh trong vertex shader. Mẫu Blender `public/world/factory/factory_life.glb`
 * (scripts/factory-life.py) — chưa có / lỗi tải → không vẽ gì (cảnh vẫn chạy).
 * Ngân sách: drone + cánh quạt + chim = 3 lệnh vẽ instancing (thấp: 2 drone, không chim — 2 lệnh vẽ; LOD1). Giảm chuyển động: drone
 * đậu yên ở bến, không chim.
 * Art lượt 2 (logic thuần ở factoryCrew.ts): ROBOT CÔNG NHÂN đi tuần theo ô trống giữa các máy (không giẫm băng / máy), dừng cạnh máy
 * "sửa" (nhún + tia hàn mềm ≤ 2,5 Hz); CỜ GIÓ vẫy trong vertex shader + ĐÈN HIỆU nhịp chậm ≤ 1 Hz trên chân cổng mỗi bến. +3 lệnh vẽ
 * (robot, cờ, đèn + tia hàn chung một lô phát sáng). Bậc thấp: 2 robot LOD1, ≤ 4 cờ không vẫy. Giảm chuyển động: robot đứng yên, cờ
 * không vẫy, đèn hiệu sáng đứng, không tia hàn. Đèn ca đêm: lượt "Sống động" (FactoryDayNight.tsx — tăng phát sáng chung, không đèn thật).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { worldAsset } from "@/lib/world/avatars";
import { KIND } from "@/lib/world/factory/defs";
import { fxReducedMotion } from "../fx/fxClock";
import { useWorld } from "../store";
import { FACTORY_DIR } from "./factoryModels";
import { toonVC } from "./factoryGeo";
import { cellElev } from "./factoryLook";
import { live, useFactory } from "./factoryState";
import { beaconOffset, beaconPulse, crewBudget, crewPath, freeCellNear, repairSpots, walkable, weldFlicker, type CrewWorld } from "./factoryCrew";

/** đầu tay drone (Blender x, y, z → three x, z, −y) — khớp ROTOR_AT của scripts/factory-life.py */
const ROTOR_AT = [
  [0.2, 0.075, -0.2],
  [0.2, 0.075, 0.2],
  [-0.2, 0.075, -0.2],
  [-0.2, 0.075, 0.2],
] as const;

interface LifeGeos {
  drone: THREE.BufferGeometry;
  rotor: THREE.BufferGeometry;
  gull: THREE.BufferGeometry;
  low: { drone: THREE.BufferGeometry; rotor: THREE.BufferGeometry; worker: THREE.BufferGeometry | null };
  /** art lượt 2 (GLB cũ chưa có → null: bỏ phần đó) */
  worker: THREE.BufferGeometry | null;
  pennant: THREE.BufferGeometry | null;
  beacon: THREE.BufferGeometry | null;
}

let cache: Promise<LifeGeos | null> | null = null;

/** gộp mọi lưới dưới node `name` về hệ toạ độ của node (màu đỉnh RGB) */
function merged(root: THREE.Object3D, name: string): THREE.BufferGeometry | null {
  const node = root.getObjectByName(name);
  if (!node) return null;
  node.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(node.matrixWorld).invert();
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  node.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
    const M = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
    nm.getNormalMatrix(M);
    const P = g.getAttribute("position");
    const N = g.getAttribute("normal");
    const C = g.getAttribute("color");
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(M);
      pos.push(v.x, v.y, v.z);
      if (N) {
        n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
        nor.push(n.x, n.y, n.z);
      }
      if (C) col.push(C.getX(i), C.getY(i), C.getZ(i));
      else col.push(1, 1, 1);
    }
  });
  if (!pos.length) return null;
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  if (nor.length === pos.length) out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  else out.computeVertexNormals();
  out.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}

function loadLife(): Promise<LifeGeos | null> {
  if (cache) return cache;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  cache = loader.loadAsync(worldAsset(`${FACTORY_DIR}/factory_life.glb`)).then(
    (gl) => {
      const s = gl.scene;
      const drone = merged(s, "lifeDrone");
      const rotor = merged(s, "lifeRotor");
      const gull = merged(s, "lifeGull");
      if (!drone || !rotor || !gull) return null;
      const worker = merged(s, "lifeWorker");
      return {
        drone,
        rotor,
        gull,
        worker,
        pennant: merged(s, "lifePennant"),
        beacon: merged(s, "lifeBeacon"),
        low: { drone: merged(s, "lifeDrone_LOD1") ?? drone, rotor: merged(s, "lifeRotor_LOD1") ?? rotor, worker: merged(s, "lifeWorker_LOD1") ?? worker },
      };
    },
    (e) => {
      console.warn("[factory] chưa tải được factory_life.glb — bỏ drone / chim", e);
      return null;
    },
  );
  return cache;
}

/** vật liệu chim: toon như máy + vỗ cánh theo khoảng cách tới trục thân (|z| mẫu), pha theo vị trí bản sao */
function gullMaterial(): THREE.Material {
  const m = toonVC(false) as THREE.MeshToonMaterial;
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prev.call(m, sh, r);
    sh.uniforms.uFlapT = flapT;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uFlapT;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
{
  float ph = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.21;
  float glide = smoothstep(-0.2, 0.4, sin(uFlapT * 0.35 + ph));
  float w = max(0.0, abs(transformed.z) - 0.035);
  transformed.y += sin(uFlapT * 7.5 + ph) * w * 0.9 * glide + w * w * 0.6;
}`,
      );
  };
  m.customProgramCacheKey = () => "factory-gull-v1";
  return m;
}
const flapT = { value: 0 };

/** vật liệu cờ gió: toon + vẫy theo khoảng cách tới cột (x mẫu), sóng chạy ra đuôi cờ; uWave = 0 → đứng (bậc thấp / giảm chuyển động) */
function pennantMaterial(): THREE.Material {
  const m = toonVC(false) as THREE.MeshToonMaterial;
  m.side = THREE.DoubleSide;
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prev.call(m, sh, r);
    sh.uniforms.uFlapT = flapT;
    sh.uniforms.uWave = waveK;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uFlapT; uniform float uWave;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
{
  float ph = instanceMatrix[3].x * 0.71 + instanceMatrix[3].z * 0.43;
  float w = max(0.0, transformed.x - 0.014);
  float gust = 0.75 + 0.25 * sin(uFlapT * 0.6 + ph);
  transformed.z += sin(uFlapT * 6.5 - transformed.x * 16.0 + ph) * w * 0.32 * uWave * gust;
  transformed.y -= w * w * 0.25 * (1.0 - 0.6 * uWave);
}`,
      );
  };
  m.customProgramCacheKey = () => "factory-pennant-v1";
  return m;
}
const waveK = { value: 1 };

interface Worker {
  /** ô hiện tại (đứng / vừa rời) */
  cx: number;
  cy: number;
  path: [number, number][];
  /** chỉ số đoạn đang đi + tiến độ 0…1 trên đoạn */
  seg: number;
  u: number;
  state: "walk" | "work" | "idle";
  /** thời gian còn lại của trạng thái work / idle (s) */
  left: number;
  /** máy đang sửa (ô) */
  mx: number;
  my: number;
  yaw: number;
  seed: number;
  pick: number;
}

/** điểm sân máy quay đang nhìn (giao tia nhìn với mặt y = 0) → toạ độ ô */
function focusCell(cam: THREE.Camera): [number, number] {
  cam.getWorldDirection(_r);
  const t = _r.y < -0.05 ? -cam.position.y / _r.y : 20;
  const x = cam.position.x + _r.x * t;
  const z = cam.position.z + _r.z * t;
  return [Math.round(x + live.W / 2 - 0.5), Math.round(z + live.H / 2 - 0.5)];
}

const crewWorld = (): CrewWorld => ({ W: live.W, H: live.H, land: live.land, grid: live.grid, elev: cellElev });
const BEACON_COL = new THREE.Color("#ffb04a");
const WELD_COL = new THREE.Color("#bfe8ff");
const _c = new THREE.Color();
const _w = new THREE.Vector3();

interface Drone {
  a: THREE.Vector3;
  b: THREE.Vector3;
  t: number;
  dur: number;
  hover: number;
  pos: THREE.Vector3;
  yaw: number;
  tilt: number;
  seed: number;
}

/** điểm đỗ của drone: kho phát + bến (≤ 12), thiếu thì góc đảo */
function stops(): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  for (const e of live.grid.values()) {
    if (e.kind !== KIND.SOURCE && e.kind !== KIND.SINK) continue;
    out.push(new THREE.Vector3(e.x + 0.5 - live.W / 2, cellElev(e.x, e.y) + 1.55, e.y + 0.5 - live.H / 2));
    if (out.length >= 12) break;
  }
  if (out.length < 2) {
    const hw = live.W / 2 - 1.5;
    const hh = live.H / 2 - 1.5;
    out.push(new THREE.Vector3(-hw, 1.6, -hh), new THREE.Vector3(hw, 1.6, hh), new THREE.Vector3(hw, 1.6, -hh));
  }
  return out;
}

const _m = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _sd = new THREE.Vector3(1, 1, 1);
const _p = new THREE.Vector3();
const _r = new THREE.Vector3();

export function FactoryLife() {
  const [geos, setGeos] = useState<LifeGeos | null>(null);
  const quality = useWorld((s) => s.quality);
  const rev = useFactory((s) => s.rev);
  useEffect(() => {
    let alive = true;
    loadLife().then((g) => alive && setGeos(g));
    return () => {
      alive = false;
    };
  }, []);
  const low = quality === "low";
  const nDrone = low ? 2 : quality === "high" ? 4 : 3;
  const nGull = low ? 0 : quality === "high" ? 5 : 3;
  const crew = crewBudget(quality);
  const mats = useMemo(
    () => ({ body: toonVC(false), gull: gullMaterial(), flag: pennantMaterial(), glow: new THREE.MeshBasicMaterial({ toneMapped: false }) }),
    [],
  );
  useEffect(() => () => void [mats.body, mats.gull, mats.flag, mats.glow].forEach((m) => m.dispose()), [mats]);
  const workersRef = useRef<THREE.InstancedMesh>(null);
  const flagsRef = useRef<THREE.InstancedMesh>(null);
  const glowsRef = useRef<THREE.InstancedMesh>(null);
  const crewSt = useRef<{ workers: Worker[]; sinks: { x: number; y: number; dir: number; ph: number }[]; dim: number }>({ workers: [], sinks: [], dim: 0 });
  // bến (cờ + đèn hiệu): theo bố cục; robot: ô đứng bị xây đè → về ô trống gần nhất, bỏ đường cũ
  useEffect(() => {
    const sinks: { x: number; y: number; dir: number; ph: number }[] = [];
    for (const e of live.grid.values()) {
      if (e.kind !== KIND.SINK) continue;
      sinks.push({ x: e.x, y: e.y, dir: e.dir, ph: ((e.x * 7 + e.y * 13) % 10) / 10 });
      if (sinks.length >= 64) break;
    }
    crewSt.current.sinks = sinks;
    // đổi màn / cỡ bản đồ → robot xuất phát lại gần điểm nhìn
    if (crewSt.current.dim !== live.W * 100000 + live.H) crewSt.current.workers = [];
    crewSt.current.dim = live.W * 100000 + live.H;
    const w = crewWorld();
    for (const k of crewSt.current.workers) {
      if (!walkable(w, k.cx, k.cy)) {
        const f = freeCellNear(w, k.cx, k.cy, 6);
        if (f) [k.cx, k.cy] = f;
      }
      k.path = [];
      k.state = "idle";
      k.left = 0.3 + k.seed * 0.5;
    }
  }, [rev]);
  const dronesRef = useRef<THREE.InstancedMesh>(null);
  const rotorsRef = useRef<THREE.InstancedMesh>(null);
  const gullsRef = useRef<THREE.InstancedMesh>(null);
  const st = useRef<{ drones: Drone[]; stops: THREE.Vector3[] }>({ drones: [], stops: [] });
  // điểm đỗ theo bố cục; drone mới xuất phát lệch pha
  useEffect(() => {
    const S = stops();
    st.current.stops = S;
    const ds = st.current.drones;
    while (ds.length < nDrone) {
      const i = ds.length;
      const a = S[i % S.length].clone();
      ds.push({ a, b: S[(i + 1) % S.length].clone(), t: -i * 1.7, dur: 4, hover: 0.8, pos: a.clone(), yaw: 0, tilt: 0, seed: i * 1.37 + 0.3 });
    }
    ds.length = nDrone;
    for (const d of ds) {
      // điểm đỗ cũ không còn (đổi màn) → về điểm mới gần nhất
      if (!S.some((p) => p.distanceToSquared(d.b) < 0.01)) d.b = S[Math.floor(d.seed * 7) % S.length].clone();
      if (!S.some((p) => p.distanceToSquared(d.a) < 0.01)) {
        d.a = S[Math.floor(d.seed * 3) % S.length].clone();
        d.pos.copy(d.a);
      }
    }
  }, [rev, nDrone]);
  useFrame((s3, dt0) => {
    const dm = dronesRef.current;
    const rm = rotorsRef.current;
    if (!geos || !dm || !rm) return;
    const dt = Math.min(dt0, 0.1);
    const calm = fxReducedMotion();
    const t = s3.clock.elapsedTime;
    flapT.value = t;
    const S = st.current.stops;
    const ds = st.current.drones;
    let nr = 0;
    for (let i = 0; i < ds.length; i++) {
      const d = ds[i];
      if (calm) {
        d.pos.copy(d.a);
        d.tilt = 0;
      } else {
        d.t += dt;
        const fly = d.dur;
        if (d.t >= fly + d.hover) {
          // chặng mới: tới điểm đỗ khác (không quay lại ngay điểm vừa rời)
          d.a.copy(d.b);
          let k = Math.floor((Math.sin(d.seed * 91.7 + t) * 0.5 + 0.5) * S.length) % S.length;
          if (S.length > 1 && S[k].distanceToSquared(d.a) < 0.01) k = (k + 1) % S.length;
          d.b.copy(S[k]);
          d.dur = Math.max(2.5, d.a.distanceTo(d.b) / 2.2 + 1.2);
          d.hover = 0.6 + ((d.seed * 13.1) % 1) * 1.2;
          d.t = 0;
        }
        const u = Math.max(0, Math.min(1, d.t / fly));
        const e = u * u * (3 - 2 * u);
        const prev = _p.copy(d.pos);
        d.pos.lerpVectors(d.a, d.b, e);
        // vòng cung: cất cánh lên cao rồi hạ
        d.pos.y += Math.sin(Math.PI * u) * (1.6 + (d.seed % 1) * 0.8) + Math.sin(t * 2.1 + d.seed) * 0.04;
        const vx = d.pos.x - prev.x;
        const vz = d.pos.z - prev.z;
        const sp = Math.hypot(vx, vz) / Math.max(dt, 1e-3);
        if (sp > 0.05) {
          let dy = Math.atan2(-vz, vx) - d.yaw;
          dy = Math.atan2(Math.sin(dy), Math.cos(dy));
          d.yaw += dy * Math.min(1, dt * 5);
        }
        d.tilt += (Math.min(0.32, sp * 0.09) - d.tilt) * Math.min(1, dt * 4);
      }
      _e.set(0, d.yaw, -d.tilt, "YXZ");
      _q.setFromEuler(_e);
      // gần máy quay (xem cận cảnh) → thu nhỏ dần rồi ẩn, không che chỗ đang xây
      const cd = d.pos.distanceTo(s3.camera.position);
      const k = Math.max(0, Math.min(1, (cd - 3) / 2.5));
      _sd.setScalar(k * k * (3 - 2 * k));
      _m.compose(d.pos, _q, _sd);
      dm.setMatrixAt(i, _m);
      for (let k = 0; k < 4; k++) {
        const ra = ROTOR_AT[k];
        _r.set(ra[0], ra[1], ra[2]).applyMatrix4(_m);
        _e.set(0, d.yaw + (calm ? k : t * (k & 1 ? 38 : -38)), -d.tilt, "YXZ");
        _q.setFromEuler(_e);
        _p.copy(_r);
        rm.setMatrixAt(nr++, _m2.compose(_p, _q, _sd));
      }
    }
    dm.count = ds.length;
    rm.count = nr;
    dm.instanceMatrix.needsUpdate = true;
    rm.instanceMatrix.needsUpdate = true;
    const gm = gullsRef.current;
    if (gm) {
      const n = calm ? 0 : nGull;
      const R = Math.max(live.W, live.H) / 2;
      for (let i = 0; i < n; i++) {
        const sd = i * 2.39;
        const r = R + 2 + (i % 3) * 1.6;
        const w = (0.11 + (i % 2) * 0.04) * (i % 2 ? 1 : -1);
        const a = t * w + sd;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r * 0.8;
        const y = 2.8 + (i % 3) * 0.7 + Math.sin(t * 0.5 + sd) * 0.3;
        // hướng bay = tiếp tuyến vòng
        const dx = -Math.sin(a) * w;
        const dz = Math.cos(a) * 0.8 * w;
        _e.set(0, Math.atan2(-dz, dx), (w > 0 ? 1 : -1) * 0.22, "YXZ");
        _q.setFromEuler(_e);
        _p.set(x, y, z);
        _m.compose(_p, _q, _r.set(1.6, 1.6, 1.6));
        gm.setMatrixAt(i, _m);
      }
      gm.count = n;
      gm.instanceMatrix.needsUpdate = true;
    }
    stepCrew(s3.camera, t, dt, calm);
  });

  /** robot công nhân + cờ gió + đèn hiệu / tia hàn */
  function stepCrew(cam: THREE.Camera, t: number, dt: number, calm: boolean) {
    const wm = workersRef.current;
    const fm = flagsRef.current;
    const gm = glowsRef.current;
    if (!geos) return;
    waveK.value = calm || !crew.wave ? 0 : 1;
    const S = crewSt.current;
    const w = crewWorld();
    let ng = 0;
    if (wm && geos.worker) {
      const [fx, fy] = focusCell(cam);
      while (S.workers.length < crew.workers) {
        const i = S.workers.length;
        const f = freeCellNear(w, fx, fy, 10, i * 5);
        if (!f) break;
        S.workers.push({ cx: f[0], cy: f[1], path: [], seg: 0, u: 0, state: "idle", left: 0.4 + i * 0.7, mx: f[0], my: f[1] + 1, yaw: 0, seed: (i * 0.618) % 1, pick: i * 3 });
      }
      S.workers.length = Math.min(S.workers.length, crew.workers);
      for (let i = 0; i < S.workers.length; i++) {
        const k = S.workers[i];
        // điểm đang đứng (ô, liên tục)
        let px = k.cx;
        let py = k.cy;
        let bob = 0;
        let tilt = 0;
        if (!calm) {
          if (k.state === "walk") {
            k.u += dt * 0.9;
            while (k.u >= 1 && k.seg < k.path.length - 1) {
              k.u -= 1;
              k.seg++;
              [k.cx, k.cy] = k.path[k.seg];
            }
            if (k.seg >= k.path.length - 1) {
              k.state = "work";
              k.left = 2.4 + ((k.seed * 7.3 + t) % 1) * 1.8;
              k.u = 0;
            } else {
              const [nx, ny] = k.path[k.seg + 1];
              if (!walkable(w, nx, ny)) {
                // ô phía trước vừa bị xây → dừng, tìm đường khác
                k.state = "idle";
                k.left = 0.2;
              } else {
                px = k.cx + (nx - k.cx) * k.u;
                py = k.cy + (ny - k.cy) * k.u;
                const want = Math.atan2(-(ny - k.cy), nx - k.cx);
                let d = want - k.yaw;
                d = Math.atan2(Math.sin(d), Math.cos(d));
                k.yaw += d * Math.min(1, dt * 10);
                bob = Math.abs(Math.sin(t * 10 + k.seed * 6)) * 0.018;
              }
            }
          } else {
            k.left -= dt;
            if (k.state === "work") {
              const want = Math.atan2(-(k.my - k.cy), k.mx - k.cx);
              let d = want - k.yaw;
              d = Math.atan2(Math.sin(d), Math.cos(d));
              k.yaw += d * Math.min(1, dt * 6);
              tilt = 0.1 + Math.sin(t * 4 + k.seed * 9) * 0.05;
              bob = Math.abs(Math.sin(t * 4 + k.seed * 9)) * 0.008;
            }
            if (k.left <= 0) {
              // chặng mới: một máy gần điểm nhìn (khác máy vừa sửa), đường qua ô trống
              const [fx, fy] = focusCell(cam);
              const spots = repairSpots(w, fx, fy, 11);
              let ok = false;
              for (let tries = 0; tries < 5 && spots.length; tries++) {
                k.pick = (k.pick * 7 + 3 + i) % 997;
                const sp = spots[k.pick % spots.length];
                if (sp.mx === k.mx && sp.my === k.my && spots.length > 1) continue;
                const path = crewPath(w, [k.cx, k.cy], [sp.x, sp.y], 700);
                if (!path) continue;
                k.path = path;
                k.seg = 0;
                k.u = 0;
                k.mx = sp.mx;
                k.my = sp.my;
                k.state = path.length > 1 ? "walk" : "work";
                k.left = 2.5;
                ok = true;
                break;
              }
              if (!ok) {
                k.state = "idle";
                k.left = 1.5 + k.seed;
              }
            }
          }
        }
        const gx = Math.round(px);
        const gy = Math.round(py);
        _p.set(px + 0.5 - live.W / 2, cellElev(gx, gy) + bob, py + 0.5 - live.H / 2);
        _e.set(0, k.yaw, -tilt, "YXZ");
        _q.setFromEuler(_e);
        const cd = _p.distanceTo(cam.position);
        const fade = Math.max(0, Math.min(1, (cd - 2.2) / 1.6));
        _sd.setScalar(1.3 * fade * fade * (3 - 2 * fade));
        _m.compose(_p, _q, _sd);
        wm.setMatrixAt(i, _m);
        // tia hàn ở đầu cờ lê khi đang sửa
        if (gm && k.state === "work" && !calm) {
          const f = weldFlicker(t, k.seed * 5, calm);
          _w.set(0.18, 0.1, -0.09).applyMatrix4(_m);
          _m2.compose(_w, _q, _r.setScalar(0.5 * (0.6 + 0.6 * f)));
          gm.setMatrixAt(ng, _m2);
          gm.setColorAt(ng, _c.copy(WELD_COL).multiplyScalar(0.8 + 2.6 * f));
          ng++;
        }
      }
      wm.count = S.workers.length;
      wm.instanceMatrix.needsUpdate = true;
    }
    // cờ gió + đèn hiệu trên bến
    let nf = 0;
    const maxF = crew.pennants;
    for (const sk of S.sinks) {
      if (nf >= maxF) break;
      const [ox, oy, oz] = beaconOffset(sk.dir);
      const bx = sk.x + 0.5 - live.W / 2 + ox;
      const by = cellElev(sk.x, sk.y) + oy;
      const bz = sk.y + 0.5 - live.H / 2 + oz;
      if (gm && geos.beacon) {
        _p.set(bx, by - 0.03, bz);
        _m2.compose(_p, _q.identity(), _sd.setScalar(1));
        gm.setMatrixAt(ng, _m2);
        gm.setColorAt(ng, _c.copy(BEACON_COL).multiplyScalar(0.6 + 2.4 * beaconPulse(t, sk.ph, calm)));
        ng++;
      }
      if (fm && geos.pennant) {
        // gió Tây → cờ bay về Đông (+x), lệch nhẹ theo bến
        _p.set(bx, by + 0.04, bz);
        _e.set(0, (sk.ph - 0.5) * 0.5, 0, "YXZ");
        _q.setFromEuler(_e);
        _m.compose(_p, _q, _sd.setScalar(1.15));
        fm.setMatrixAt(nf, _m);
      }
      nf++;
    }
    if (fm) {
      fm.count = geos.pennant ? nf : 0;
      fm.instanceMatrix.needsUpdate = true;
    }
    if (gm) {
      gm.count = ng;
      gm.instanceMatrix.needsUpdate = true;
      if (gm.instanceColor) gm.instanceColor.needsUpdate = true;
    }
  }
  if (!geos) return null;
  return (
    <group name="perf:life">
      <instancedMesh ref={dronesRef} args={[low ? geos.low.drone : geos.drone, mats.body, 4]} frustumCulled={false} castShadow={!low} />
      <instancedMesh ref={rotorsRef} args={[low ? geos.low.rotor : geos.rotor, mats.body, 16]} frustumCulled={false} />
      {nGull > 0 && <instancedMesh ref={gullsRef} args={[geos.gull, mats.gull, 6]} frustumCulled={false} />}
      {geos.worker && <instancedMesh ref={workersRef} args={[low ? (geos.low.worker ?? geos.worker) : geos.worker, mats.body, 8]} frustumCulled={false} castShadow={!low} />}
      {geos.pennant && <instancedMesh ref={flagsRef} args={[geos.pennant, mats.flag, 16]} frustumCulled={false} />}
      {geos.beacon && <instancedMesh ref={glowsRef} args={[geos.beacon, mats.glow, 24]} frustumCulled={false} />}
    </group>
  );
}
