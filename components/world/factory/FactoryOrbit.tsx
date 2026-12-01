"use client";
/**
 * B5 · Trạm Kinh Tuyến (bộ luật 5 — lib/world/factory/rs5.ts): cửa phóng (thường / lớn), bệ đón, KHOANG bay theo cung giữa hai bên,
 * vòng cuộn từ sáng theo độ đầy phễu (chớp một lần khi phóng, cam đứng khi bị hoãn vì bão / tranh sàn), vùng BÃO TỪ (màn sương tím +
 * chớp ≤ 1,5 lần / s, tắt khi giảm chuyển động), vòng sóng đáp trên bệ đón. Chỉ dựng khi bản đồ có bộ luật 5 — màn khác không tốn gì.
 *
 * Mẫu Blender `factory_orbit.glb` (scripts/factory-orbit.py, chạy nền — KHÔNG Blender MCP): orbitLauncher, orbitLauncherBig, orbitCatch,
 * orbitCapsule. Bảng màu × AO trong màu đỉnh + texture VẼ TAY `tex/orbit_plates.webp` phủ theo chiếu hộp (UV tính khi gộp lưới), toon
 * chung của nhà máy. Chưa có GLB / texture → hình dự phòng cùng dáng (vẫn chơi được).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { worldAsset } from "@/lib/world/avatars";
import { KIND, LAUNCH_SPEC, TPS } from "@/lib/world/factory/defs";
import { fxReducedMotion } from "../fx/fxClock";
import { GRADIENT } from "../fx/shaders";
import { FACTORY_DIR } from "./factoryModels";
import { hybridToon, cellElev } from "./factoryLook";
import { live, useFactory } from "./factoryState";
import { capsuleAt, coilColor, readOrbit, stormFlash, yawOfDir } from "./factoryOrbitRig";

const MODELS = ["orbitLauncher", "orbitLauncherBig", "orbitCatch", "orbitCapsule"] as const;
type MKey = (typeof MODELS)[number];
interface Geo {
  body: THREE.BufferGeometry;
  glow: THREE.BufferGeometry | null;
}
type Geos = Record<MKey, Geo>;

/**
 * gộp lưới dưới node `id` theo bộ lọc tên lá → hệ toạ độ của node; UV = chiếu hộp theo pháp tuyến trội (texture vẽ tay lặp 2 lần / ô,
 * không méo trên mặt nghiêng của ray)
 */
function mergeUnder(root: THREE.Object3D, id: string, keep: (leaf: string) => boolean): THREE.BufferGeometry | null {
  const node = root.getObjectByName(id);
  if (!node) return null;
  node.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(node.matrixWorld).invert();
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const uv: number[] = [];
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  node.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const leaf = m.name || (m.parent?.name ?? "");
    if (!keep(leaf) && !keep(m.parent?.name ?? "")) return;
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
    const M = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
    nm.getNormalMatrix(M);
    const P = g.getAttribute("position");
    const N = g.getAttribute("normal");
    const C = g.getAttribute("color");
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(M);
      pos.push(v.x, v.y, v.z);
      if (N) n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      else n.set(0, 1, 0);
      nor.push(n.x, n.y, n.z);
      if (C) col.push(C.getX(i), C.getY(i), C.getZ(i));
      else col.push(1, 1, 1);
      const ax = Math.abs(n.x);
      const ay = Math.abs(n.y);
      const az = Math.abs(n.z);
      if (ay >= ax && ay >= az) uv.push(v.x * 2, v.z * 2);
      else if (ax >= az) uv.push(v.z * 2, v.y * 2);
      else uv.push(v.x * 2, v.y * 2);
    }
  });
  if (!pos.length) return null;
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  out.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  out.computeBoundingSphere();
  return out;
}

// ───────────── hình dự phòng (GLB chưa có) ─────────────
function boxGeo(w: number, h: number, d: number, y: number, c: string, x = 0, z = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  g.translate(x, y, z);
  const col = new THREE.Color(c);
  const n = g.getAttribute("position").count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([col.r, col.g, col.b], i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(a, 3));
  return g;
}
function mergeGeos(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const keys = ["position", "normal", "color", "uv"] as const;
  const data: Record<string, number[]> = { position: [], normal: [], color: [], uv: [] };
  for (const g of gs) for (const k of keys) data[k].push(...(g.getAttribute(k).array as Float32Array));
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(data.position, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(data.normal, 3));
  out.setAttribute("color", new THREE.Float32BufferAttribute(data.color, 3));
  out.setAttribute("uv", new THREE.Float32BufferAttribute(data.uv, 2));
  return out;
}
function fallbackGeos(): Geos {
  const coil = (x: number, y: number) => boxGeo(0.04, 0.3, 0.3, y, "#ffffff", x);
  const launcher = (big: boolean) => ({
    body: mergeGeos([boxGeo(0.94, 0.18, 0.9, 0.09, "#2b3139"), boxGeo(0.3, 0.26, big ? 0.7 : 0.6, 0.33, "#e8ddc5", -0.27), boxGeo(big ? 0.8 : 0.66, 0.05, 0.3, big ? 0.48 : 0.42, "#9aa6ad", 0.18)]),
    glow: mergeGeos(big ? [coil(0.0, 0.36), coil(0.2, 0.46), coil(0.4, 0.56)] : [coil(0.02, 0.34), coil(0.3, 0.46)]),
  });
  return {
    orbitLauncher: launcher(false),
    orbitLauncherBig: launcher(true),
    orbitCatch: { body: mergeGeos([boxGeo(0.94, 0.12, 0.94, 0.06, "#2b3139"), boxGeo(0.8, 0.05, 0.8, 0.14, "#c9c2b2"), boxGeo(0.16, 0.06, 0.3, 0.15, "#8a979e", 0.42)]), glow: mergeGeos([boxGeo(0.08, 0.08, 0.08, 0.4, "#ffffff", -0.36, -0.36), boxGeo(0.08, 0.08, 0.08, 0.4, "#ffffff", 0.3, 0.36)]) },
    orbitCapsule: { body: mergeGeos([boxGeo(0.3, 0.16, 0.16, 0.1, "#f2ecdf"), boxGeo(0.06, 0.17, 0.17, 0.1, "#39b8cb")]), glow: null },
  };
}

let cache: Promise<Geos> | null = null;
function loadOrbit(): Promise<Geos> {
  if (cache) return cache;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  cache = loader.loadAsync(worldAsset(`${FACTORY_DIR}/factory_orbit.glb`)).then(
    (gl) => {
      const fb = fallbackGeos();
      const out = {} as Geos;
      for (const id of MODELS) {
        const body = mergeUnder(gl.scene, id, (leaf) => leaf.startsWith(id) && !/_glow$/.test(leaf) && !leaf.endsWith("_LOD1"));
        const glow = mergeUnder(gl.scene, id, (leaf) => leaf === `${id}_glow`);
        out[id] = body ? { body, glow } : fb[id];
      }
      return out;
    },
    (e) => {
      console.warn("[factory] chưa tải được factory_orbit.glb — dùng hình dự phòng", e);
      return fallbackGeos();
    },
  );
  return cache;
}

let texP: THREE.Texture | null = null;
/** texture vẽ tay (tấm thép sơn kem mòn, đinh tán, vết xước) — lặp; chưa có → trắng (chỉ bảng màu × AO) */
function platesTex(): THREE.Texture {
  if (texP) return texP;
  texP = new THREE.TextureLoader().load(
    worldAsset(`${FACTORY_DIR}/tex/orbit_plates.webp`),
    undefined,
    undefined,
    () => console.warn("[factory] chưa tải được tex/orbit_plates.webp"),
  );
  texP.wrapS = texP.wrapT = THREE.RepeatWrapping;
  texP.colorSpace = THREE.SRGBColorSpace;
  texP.anisotropy = 4;
  return texP;
}
function paintedToon(): THREE.MeshToonMaterial {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: GRADIENT, map: platesTex() });
  m.onBeforeCompile = (sh) => hybridToon(sh, { pbr: "vec2(0.55, 0.45)", focus: "none" });
  m.customProgramCacheKey = () => "factory-orbit-painted";
  return m;
}
/** màn bão từ: sương tím mờ theo chiều cao + vân xoáy, chớp sét qua uniform (an toàn: ≤ 1,5 lần / s) */
function stormMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { uT: { value: 0 }, uFlash: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vP; varying vec2 vUv;
      void main() { vUv = uv; vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      uniform float uT; uniform float uFlash; varying vec3 vP; varying vec2 vUv;
      float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        vec2 q = vP.xz * 0.6 + vec2(uT * 0.25, -uT * 0.18);
        float sw = n(q) * 0.6 + n(q * 2.3 + 7.0) * 0.4;
        // mép mềm bốn phía + vân xoáy; giữa vùng đặc hơn một chút để đọc được "hành lang đang đóng" từ máy quay cao
        float e = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
        float edge = smoothstep(0.0, 0.08, e);
        float rim = smoothstep(0.06, 0.0, abs(e - 0.05));
        vec3 c = mix(vec3(0.33, 0.2, 0.62), vec3(0.72, 0.58, 1.0), sw) + uFlash * vec3(0.9, 0.85, 1.2);
        gl_FragColor = vec4(c + rim * vec3(0.4, 0.3, 0.6), (0.28 + 0.3 * sw) * edge + rim * 0.35 + uFlash * 0.25 * edge);
      }`,
  });
}

interface StaticSet {
  small: { x: number; y: number; dir: number }[];
  big: { x: number; y: number; dir: number }[];
  catches: { x: number; y: number; dir: number }[];
  /** id thực thể → [chỉ số trong nhóm, lớn?] — gán màu vòng cuộn theo khung */
  slot: Map<number, [number, boolean]>;
}
function buildStatic(): StaticSet {
  const s: StaticSet = { small: [], big: [], catches: [], slot: new Map() };
  for (const e of live.grid.values()) {
    if (e.kind === KIND.LAUNCH) {
      const arr = e.p0 ? s.big : s.small;
      s.slot.set(e.id, [arr.length, !!e.p0]);
      arr.push({ x: e.x, y: e.y, dir: e.dir });
    } else if (e.kind === KIND.CATCH) s.catches.push({ x: e.x, y: e.y, dir: e.dir });
  }
  return s;
}

const M4 = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const P = new THREE.Vector3();
const S1 = new THREE.Vector3(1, 1, 1);
const SV = new THREE.Vector3();
const COL = new THREE.Color();
const wx = (gx: number) => gx - live.W / 2;
const wz = (gy: number) => gy - live.H / 2;
const elev = (x: number, y: number) => cellElev(Math.round(x), Math.round(y));

function inst(geo: THREE.BufferGeometry, mat: THREE.Material, cap: number, color = false): THREE.InstancedMesh {
  const m = new THREE.InstancedMesh(geo, mat, Math.max(1, cap));
  m.count = 0;
  m.frustumCulled = false;
  if (color) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, cap) * 3), 3);
  return m;
}

export function FactoryOrbit() {
  const rev = useFactory((s) => s.rev);
  const level = useFactory((s) => s.level);
  const [geos, setGeos] = useState<Geos | null>(null);
  const [has, setHas] = useState(false);
  useEffect(() => {
    let any = !!live.frame?.launch;
    if (!any)
      for (const e of live.grid.values())
        if (e.kind === KIND.LAUNCH || e.kind === KIND.CATCH) {
          any = true;
          break;
        }
    setHas(any);
  }, [rev, level]);
  // khung đầu tiên có `launch` tới sau lần dựng bố cục (bão hiện cả khi chưa xây gì)
  useFrame(() => {
    if (!has && live.frame?.launch) setHas(true);
  });
  useEffect(() => {
    if (!has || geos) return;
    let alive = true;
    loadOrbit().then((g) => alive && setGeos(g));
    return () => {
      alive = false;
    };
  }, [has, geos]);
  if (!has || !geos) return null;
  return <OrbitLayer geos={geos} rev={rev} />;
}

function OrbitLayer({ geos, rev }: { geos: Geos; rev: number }) {
  const st = useMemo(() => buildStatic(), [rev]); // eslint-disable-line react-hooks/exhaustive-deps -- dựng lại theo bố cục
  const mats = useMemo(() => ({ toon: paintedToon(), glow: new THREE.MeshBasicMaterial({ toneMapped: false, color: "#ffffff" }), storm: stormMaterial(), ring: new THREE.MeshBasicMaterial({ color: "#9fe8ff", transparent: true, opacity: 0.7, depthWrite: false, toneMapped: false }) }), []);
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);
  const stormGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);
  const ringGeo = useMemo(() => {
    const g = new THREE.RingGeometry(0.3, 0.42, 28);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);
  useEffect(
    () => () => {
      stormGeo.dispose();
      ringGeo.dispose();
    },
    [stormGeo, ringGeo],
  );
  const MAXF = 24;
  const MAXS = 6;
  const meshes = useMemo(
    () => ({
      small: inst(geos.orbitLauncher.body, mats.toon, st.small.length),
      smallGlow: inst(geos.orbitLauncher.glow ?? fallbackGeos().orbitLauncher.glow!, mats.glow, st.small.length, true),
      big: inst(geos.orbitLauncherBig.body, mats.toon, st.big.length),
      bigGlow: inst(geos.orbitLauncherBig.glow ?? fallbackGeos().orbitLauncherBig.glow!, mats.glow, st.big.length, true),
      catches: inst(geos.orbitCatch.body, mats.toon, st.catches.length),
      catchGlow: inst(geos.orbitCatch.glow ?? fallbackGeos().orbitCatch.glow!, mats.glow, st.catches.length, true),
      caps: inst(geos.orbitCapsule.body, mats.toon, MAXF),
      storms: inst(stormGeo, mats.storm, MAXS),
      rings: inst(ringGeo, mats.ring, MAXF),
    }),
    [st, geos, mats, stormGeo, ringGeo],
  );
  useEffect(() => () => Object.values(meshes).forEach((m) => m.dispose()), [meshes]);

  // tĩnh: cửa phóng + bệ đón (một lần theo bố cục)
  useEffect(() => {
    const put = (m: THREE.InstancedMesh, g: THREE.InstancedMesh | null, arr: { x: number; y: number; dir: number }[]) => {
      arr.forEach((p, i) => {
        Q.setFromEuler(E.set(0, yawOfDir(p.dir), 0));
        M4.compose(P.set(wx(p.x + 0.5), elev(p.x, p.y), wz(p.y + 0.5)), Q, S1);
        m.setMatrixAt(i, M4);
        if (g) {
          g.setMatrixAt(i, M4);
          g.setColorAt(i, COL.setRGB(0.3, 1.4, 1.5));
        }
      });
      m.count = arr.length;
      m.instanceMatrix.needsUpdate = true;
      if (g) {
        g.count = arr.length;
        g.instanceMatrix.needsUpdate = true;
        if (g.instanceColor) g.instanceColor.needsUpdate = true;
      }
    };
    put(meshes.small, meshes.smallGlow, st.small);
    put(meshes.big, meshes.bigGlow, st.big);
    put(meshes.catches, meshes.catchGlow, st.catches);
  }, [meshes, st]);

  const lastLand = useRef(new Map<string, number>());
  useFrame((s3) => {
    const t = s3.clock.elapsedTime;
    const calm = fxReducedMotion();
    const f = live.frame;
    const o = readOrbit(f?.launch);
    const a = f && f.speed <= 2 ? Math.min(1, Math.max(0, (performance.now() - live.frameAt) / Math.max(1, live.tickDur))) : 1;
    const tick = (f?.tick ?? 0) + a;
    // vòng cuộn: sáng theo phễu, chớp khi phóng, cam khi bị hoãn
    for (const l of o.launchers) {
      const sl = st.slot.get(l.id);
      if (!sl) continue;
      const [i, big] = sl;
      const [r, g, b] = coilColor(l, tick, LAUNCH_SPEC[big ? 1 : 0].period * TPS);
      (big ? meshes.bigGlow : meshes.smallGlow).setColorAt(i, COL.setRGB(r, g, b));
    }
    for (const m of [meshes.smallGlow, meshes.bigGlow]) if (m.instanceColor) m.instanceColor.needsUpdate = true;
    // khoang bay + vòng sóng khi đáp
    let n = 0;
    let nr = 0;
    for (const fl of o.flights) {
      if (n >= MAXF) break;
      const c = capsuleAt(fl, tick);
      const yaw = Math.atan2(-(fl.y1 - fl.y0), fl.x1 - fl.x0) || 0;
      // cung bay tính từ mặt bệ phóng → mặt bệ đón (không theo ô bên dưới — bay qua vực thì đáy vực thấp hơn)
      const base = elev(fl.x0, fl.y0) + (elev(fl.x1, fl.y1) - elev(fl.x0, fl.y0)) * c.u;
      Q.setFromEuler(E.set(0, yaw, calm ? 0 : c.pitch, "YXZ"));
      SV.setScalar(0.8 + 0.04 * Math.min(15, fl.n));
      M4.compose(P.set(wx(c.gx + 0.5), base + c.h, wz(c.gy + 0.5)), Q, SV);
      meshes.caps.setMatrixAt(n++, M4);
      if (c.u > 0.82 && nr < MAXF && !calm) {
        const k = (c.u - 0.82) / 0.18;
        M4.compose(P.set(wx(fl.x1 + 0.5), elev(fl.x1, fl.y1) + 0.2, wz(fl.y1 + 0.5)), Q.identity(), SV.set(0.6 + k * 0.9, 1, 0.6 + k * 0.9));
        meshes.rings.setMatrixAt(nr++, M4);
      }
      lastLand.current.set(`${fl.x1},${fl.y1}`, fl.land);
    }
    meshes.caps.count = n;
    meshes.caps.instanceMatrix.needsUpdate = true;
    meshes.rings.count = nr;
    meshes.rings.instanceMatrix.needsUpdate = true;
    // bệ đón: xanh sẵn sàng, cam khi vừa có khoang đáp (đang dọn sàn 1 s)
    st.catches.forEach((p, i) => {
      const ld = lastLand.current.get(`${p.x},${p.y}`) ?? -1e9;
      const busy = tick >= ld && tick - ld < TPS;
      meshes.catchGlow.setColorAt(i, busy ? COL.setRGB(2.4, 1.1, 0.25) : COL.setRGB(0.3, 2.0, 1.2));
    });
    if (meshes.catchGlow.instanceColor) meshes.catchGlow.instanceColor.needsUpdate = true;
    // vùng bão
    let ns = 0;
    for (const s of o.storms) {
      if (ns >= MAXS) break;
      const w = s.x1 - s.x0 + 1;
      const d = s.y1 - s.y0 + 1;
      M4.compose(P.set(wx(s.x0 + w / 2), 0.9, wz(s.y0 + d / 2)), Q.identity(), SV.set(w, 1, d));
      meshes.storms.setMatrixAt(ns++, M4);
    }
    meshes.storms.count = ns;
    meshes.storms.instanceMatrix.needsUpdate = true;
    mats.storm.uniforms.uT.value = calm ? 0 : t;
    mats.storm.uniforms.uFlash.value = ns ? stormFlash(t, 0, calm) : 0;
  });

  return (
    <group>
      <primitive object={meshes.small} />
      <primitive object={meshes.smallGlow} />
      <primitive object={meshes.big} />
      <primitive object={meshes.bigGlow} />
      <primitive object={meshes.catches} />
      <primitive object={meshes.catchGlow} />
      <primitive object={meshes.caps} />
      <primitive object={meshes.rings} />
      <primitive object={meshes.storms} />
    </group>
  );
}
