"use client";
/**
 * Lượt Vui — "thế giới sống" quanh nhà máy: drone chở kiện bay giữa kho phát / bến (cất cánh, bay vòng cung, hạ, lơ lửng), cánh quạt
 * quay; chim biển lượn vòng quanh đảo, vỗ cánh trong vertex shader. Mẫu Blender `public/world/factory/factory_life.glb`
 * (scripts/factory-life.py) — chưa có / lỗi tải → không vẽ gì (cảnh vẫn chạy).
 * Ngân sách: drone + cánh quạt + chim = 3 lệnh vẽ instancing (thấp: 2 drone, không chim — 2 lệnh vẽ; LOD1). Giảm chuyển động: drone
 * đậu yên ở bến, không chim.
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
  low: { drone: THREE.BufferGeometry; rotor: THREE.BufferGeometry };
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
      return { drone, rotor, gull, low: { drone: merged(s, "lifeDrone_LOD1") ?? drone, rotor: merged(s, "lifeRotor_LOD1") ?? rotor } };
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
  const mats = useMemo(() => ({ body: toonVC(false), gull: gullMaterial() }), []);
  useEffect(() => () => void [mats.body, mats.gull].forEach((m) => m.dispose()), [mats]);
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
  });
  if (!geos) return null;
  return (
    <group name="perf:life">
      <instancedMesh ref={dronesRef} args={[low ? geos.low.drone : geos.drone, mats.body, 4]} frustumCulled={false} castShadow={!low} />
      <instancedMesh ref={rotorsRef} args={[low ? geos.low.rotor : geos.rotor, mats.body, 16]} frustumCulled={false} />
      {nGull > 0 && <instancedMesh ref={gullsRef} args={[geos.gull, mats.gull, 6]} frustumCulled={false} />}
    </group>
  );
}
