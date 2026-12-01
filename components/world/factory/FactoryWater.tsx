"use client";
/**
 * B4 · đường thuỷ (bộ luật 4 — lib/world/factory/rs4.ts): luồng nước chảy, phao viền luồng, bến sà lan, đèn khối / xích hai mặt,
 * ô sà lan (bến đậu) và SÀ LAN chạy theo khung Worker (`frame.barges`, nội suy theo tick), nhấp nhô, xếp kiện theo số món, vệt
 * sóng mũi / đuôi khi chạy, đèn trạng thái (đi = ngọc, đậu = vàng, chờ / kẹt = đỏ nhịp 1 Hz). KẸT (vòng chờ) → vòng đỏ dưới các sà
 * lan đang đứng chờ + tiếng "cộc" một lần. Mẫu Blender `public/world/factory/factory_water.glb` (scripts/factory-water.py) — chưa có /
 * lỗi tải → hình dự phòng thủ tục (cảnh vẫn chạy).
 * Lượt 5 "bến có nhịp": mỗi kiện bốc / dỡ BAY theo cung từ bờ (kho / chợ) lên khoang và ngược lại (≤ 48 kiện bay, 1 lệnh vẽ khi có),
 * sà lan rời bến bốc có hàng → "+N" vàng nổi trên khoang, cập bến → vòng nước + vài giọt bắn (bể hạt riêng, chỉ vẽ khi có). Tua nhanh /
 * giảm chuyển động: không bay / không hạt (kiện hiện thẳng trên khoang như trước).
 * Ngân sách: ~12 lệnh vẽ instancing (luồng, phao, bến + bảng vai, đèn khối, đèn xích, mặt đèn, bến đậu, thân sà lan, đèn sà lan,
 * kiện, vệt sóng, vòng kẹt). Giảm chuyển động: không nhấp nhô, luồng không chảy, đèn đứng, không vệt sóng.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { worldAsset } from "@/lib/world/avatars";
import { DX, DY, KIND } from "@/lib/world/factory/defs";
import { BST } from "@/lib/world/factory/rs4";
import { fxReducedMotion } from "../fx/fxClock";
import { FACTORY_DIR } from "./factoryModels";
import { toonVC } from "./factoryGeo";
import { craftThunk } from "./factoryAudio";
import { live, useFactory, type MirrorEnt } from "./factoryState";
import { cellElev, lookU } from "./factoryLook";
import { GlyphPool, JK, JuicePool } from "./factoryJuice";
import { Label3D } from "../ui/Labels";
import { useWorld } from "../store";
import { bargeNames } from "@/lib/world/factory/waterDiag";
import { CHEV, CRATE_FLIGHT, SEA_Y, bargeAt, bargeTroubles, bargeEvents, bargeLamp, berthOffset, berthYaw, bob, buoyEdges, crateArc, crateSlots, headingOf, laneAxis, signalYaw, readWater, turnToward, type BargePrev, type BargeTrouble } from "./factoryBargeRig";

const MODELS = ["waterBarge", "waterCrate", "waterDock", "waterSignal", "waterChain", "waterBuoy", "waterMoor"] as const;
type MKey = (typeof MODELS)[number];
interface Geo {
  body: THREE.BufferGeometry;
  /** lá đèn (glow) theo tên lá: glow / lampA / lampB */
  glow: Record<string, THREE.BufferGeometry>;
}
type Geos = Record<MKey, Geo>;

const isGlowLeaf = (name: string) => /_(glow|lampA|lampB)$/.test(name);

/** gộp lưới dưới node `id` (không gồm LOD1) theo bộ lọc tên lá → hệ toạ độ của node (màu đỉnh RGB) */
function mergeUnder(root: THREE.Object3D, id: string, keep: (leaf: string) => boolean): THREE.BufferGeometry | null {
  const node = root.getObjectByName(id);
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
    const leaf = m.name && m.name !== "" ? m.name : (m.parent?.name ?? "");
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

// ───────────── hình dự phòng (GLB chưa có) ─────────────
function boxGeo(w: number, h: number, d: number, y: number, c: string, x = 0, z = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  g.translate(x, y, z);
  const col = new THREE.Color(c);
  const n = g.getAttribute("position").count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([col.r, col.g, col.b], i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(a, 3));
  g.deleteAttribute("uv");
  return g;
}
function mergeGeos(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  for (const g of gs) {
    pos.push(...(g.getAttribute("position").array as Float32Array));
    nor.push(...(g.getAttribute("normal").array as Float32Array));
    col.push(...(g.getAttribute("color").array as Float32Array));
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return out;
}
function fallbackGeos(): Geos {
  const lamp = (x: number, y: number) => boxGeo(0.02, 0.08, 0.08, y, "#ffffff", x);
  return {
    waterBarge: { body: mergeGeos([boxGeo(0.88, 0.16, 0.54, 0.04, "#2a3138"), boxGeo(0.18, 0.16, 0.34, 0.2, "#f2eee4", -0.33)]), glow: { glow: boxGeo(0.08, 0.08, 0.08, 0.34, "#ffffff", -0.38) } },
    waterCrate: { body: boxGeo(0.13, 0.1, 0.115, 0.05, "#a57e5c"), glow: {} },
    // bến cập mạn (lượt 5): cầu tàu dọc mép bờ (+X), khoang nước trống cho sà lan đậu ngang
    waterDock: {
      body: mergeGeos([boxGeo(0.27, 0.05, 0.94, 0.135, "#59636c", 0.335), boxGeo(0.09, 0.5, 0.09, 0.41, "#f2c230", 0.36, -0.3), boxGeo(0.6, 0.05, 0.06, 0.78, "#f2c230", 0.12, -0.3), boxGeo(0.1, 0.36, 0.1, -0.04, "#c2bdb0", -0.41, 0.41), boxGeo(0.1, 0.36, 0.1, -0.04, "#c2bdb0", -0.41, -0.41)]),
      glow: { glow: boxGeo(0.03, 0.1, 0.16, 0.43, "#ffffff", 0.41, 0.36) },
    },
    waterSignal: { body: mergeGeos([boxGeo(0.4, 0.2, 0.4, 0.0, "#2a3138"), boxGeo(0.05, 0.62, 0.05, 0.41, "#8a979e"), boxGeo(0.12, 0.2, 0.16, 0.78, "#2a3138")]), glow: { lampA: lamp(0.07, 0.78), lampB: lamp(-0.07, 0.78) } },
    waterChain: { body: mergeGeos([boxGeo(0.4, 0.2, 0.4, 0.0, "#2a3138"), boxGeo(0.05, 0.62, 0.05, 0.41, "#9884e0"), boxGeo(0.12, 0.2, 0.16, 0.78, "#2a3138")]), glow: { lampA: lamp(0.07, 0.78), lampB: lamp(-0.07, 0.78) } },
    waterBuoy: { body: boxGeo(0.12, 0.18, 0.12, 0.03, "#e5684c"), glow: {} },
    waterMoor: { body: mergeGeos([boxGeo(0.1, 0.5, 0.1, 0.1, "#5e4535", -0.4, -0.38), boxGeo(0.1, 0.5, 0.1, 0.1, "#5e4535", -0.4, 0.38)]), glow: {} },
  };
}

let cache: Promise<Geos> | null = null;
function loadWater(): Promise<Geos> {
  if (cache) return cache;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  cache = loader.loadAsync(worldAsset(`${FACTORY_DIR}/factory_water.glb`)).then(
    (gl) => {
      const fb = fallbackGeos();
      const out = {} as Geos;
      for (const id of MODELS) {
        const body = mergeUnder(gl.scene, id, (leaf) => leaf.startsWith(id) && !isGlowLeaf(leaf) && !leaf.endsWith("_LOD1"));
        const glow: Record<string, THREE.BufferGeometry> = {};
        for (const k of ["glow", "lampA", "lampB"]) {
          const g = mergeUnder(gl.scene, id, (leaf) => leaf === `${id}_${k}`);
          if (g) glow[k] = g;
        }
        out[id] = body ? { body, glow } : fb[id];
      }
      return out;
    },
    (e) => {
      console.warn("[factory] chưa tải được factory_water.glb — dùng hình dự phòng", e);
      return fallbackGeos();
    },
  );
  return cache;
}

// ───────────── vật liệu ─────────────

const waterT = { value: 0 };
/** mặt luồng: dải nước sáng viền mép + vạch chảy (một chiều: mũi tên cuộn theo hướng; hai chiều: vạch giữa đứt + gợn đứng) */
function laneMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    // lượt "Sống động": đêm — nền luồng tối theo mặt nước, mũi tên chảy giữ sáng (đọc hướng luồng ở mọi giờ)
    uniforms: { uT: waterT, uNight: lookU.uNight },
    vertexShader: /* glsl */ `
      attribute float aOne;
      varying vec2 vUv; varying float vOne;
      void main() { vUv = uv; vOne = aOne; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uT; uniform float uNight; varying vec2 vUv; varying float vOne;
      void main() {
        float edge = smoothstep(0.5, 0.36, abs(vUv.y - 0.5));
        vec3 base = vec3(0.16, 0.62, 0.72) * mix(1.0, 0.45, uNight);
        float a = 0.16 * edge + 0.22 * (1.0 - edge) * step(0.36, abs(vUv.y - 0.5));
        float g = 0.0;
        if (vOne > 0.5) {
          // F18: mũi tên ">" dày, ĐỈNH phía trước theo chiều chảy (trước: đỉnh chữ V ở phía sau → luồng chạy đông hiện "‹ ‹ ‹"),
          // một mũi mỗi ô, cuộn theo hướng chảy (2 ô / s như sà lan) — hằng số dùng chung với laneChevron (factoryBargeRig, có test)
          float u = fract(vUv.x - uT * 2.0);
          float v = abs(vUv.y - 0.5);
          float d = u - ${CHEV.apex.toFixed(3)} + v * ${CHEV.slope.toFixed(3)};
          float chev = smoothstep(-0.03, 0.0, -d) * smoothstep(-0.03, 0.0, d + ${CHEV.width.toFixed(3)}) * smoothstep(${CHEV.half.toFixed(3)}, ${(CHEV.half - 0.03).toFixed(3)}, v);
          g = chev;
        } else {
          float dash = step(0.5, fract(vUv.x * 2.0)) * smoothstep(0.05, 0.0, abs(vUv.y - 0.5));
          float rip = 0.5 + 0.5 * sin((vUv.y * 9.0 + uT * 1.4) * 6.2831);
          g = dash * 0.8 + rip * 0.08 * edge;
        }
        gl_FragColor = vec4(mix(base, vec3(0.92, 1.0, 0.97), g), a + g * (vOne > 0.5 ? 0.82 : 0.55));
      }`,
  });
}
/** vệt sóng: chữ V bọt trắng sau đuôi + gợn mũi, mờ dần theo chiều dài (aK = độ mạnh 0..1) */
function wakeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uT: waterT },
    vertexShader: /* glsl */ `
      attribute float aK; varying vec2 vUv; varying float vK;
      void main() { vUv = uv; vK = aK; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uT; varying vec2 vUv; varying float vK;
      void main() {
        float x = vUv.x; float y = abs(vUv.y - 0.5) * 2.0;
        float v = smoothstep(0.16, 0.0, abs(y - (1.0 - x) * 0.95));
        float foam = v * (0.6 + 0.4 * sin(x * 30.0 + uT * 9.0)) + smoothstep(0.35, 0.0, y) * smoothstep(0.4, 1.0, x) * 0.35;
        float a = foam * x * vK;
        gl_FragColor = vec4(vec3(0.92, 0.98, 1.0), a * 0.8);
      }`,
  });
}
const glowMat = () => new THREE.MeshBasicMaterial({ toneMapped: false, color: "#ffffff" });

// ───────────── thành phần ─────────────

interface StaticSet {
  lanes: { x: number; y: number; rot: number; one: number }[];
  buoys: { x: number; z: number }[];
  docks: { x: number; y: number; dir: number; load: boolean }[];
  sigs: { id: number; x: number; y: number; dir: number; chain: boolean }[];
  moors: { x: number; y: number }[];
}

function buildStatic(): StaticSet {
  const s: StaticSet = { lanes: [], buoys: [], docks: [], sigs: [], moors: [] };
  const W = live.W;
  const at = (x: number, y: number): MirrorEnt | undefined => (x < 0 || y < 0 || x >= W || y >= live.H ? undefined : live.grid.get(y * W + x));
  const isLane = (x: number, y: number) => {
    const e = at(x, y);
    return !!e && e.kind >= KIND.LANE && e.kind <= KIND.BARGE;
  };
  for (const e of live.grid.values()) {
    if (e.kind < KIND.LANE || e.kind > KIND.BARGE) continue;
    const axis = laneAxis((dx, dy) => isLane(e.x + dx, e.y + dy));
    const one = e.kind === KIND.LANE && e.p0 === 1;
    s.lanes.push({ x: e.x, y: e.y, rot: one ? -e.dir * (Math.PI / 2) : axis ? -Math.PI / 2 : 0, one: one ? 1 : 0 });
    for (const d of buoyEdges(e.x, e.y, isLane)) {
      const DX = [1, 0, -1, 0][d];
      const DY = [0, 1, 0, -1][d];
      s.buoys.push({ x: e.x + 0.5 + DX * 0.46, z: e.y + 0.5 + DY * 0.46 });
    }
    if (e.kind === KIND.DOCK) s.docks.push({ x: e.x, y: e.y, dir: e.dir, load: e.p0 === 0 });
    else if (e.kind === KIND.SIGNAL) s.sigs.push({ id: e.id, x: e.x, y: e.y, dir: e.dir, chain: e.p0 === 1 });
    else if (e.kind === KIND.BARGE) s.moors.push({ x: e.x, y: e.y });
  }
  return s;
}

const M4 = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const P = new THREE.Vector3();
const S1 = new THREE.Vector3(1, 1, 1);
const COL = new THREE.Color();
const BASE = new THREE.Matrix4();
const CM = new THREE.Matrix4();
const WS = new THREE.Vector3(1.1, 1, 0.9);
const RS = new THREE.Vector3();
const FS = new THREE.Vector3();
const GOLD = new THREE.Color(1.0, 0.85, 0.3);
const FOAM = new THREE.Color(0.75, 0.95, 1.0);
const wx = (gx: number) => gx - live.W / 2;
const wz = (gy: number) => gy - live.H / 2;

function inst(geo: THREE.BufferGeometry, mat: THREE.Material, cap: number, color = false): THREE.InstancedMesh {
  const m = new THREE.InstancedMesh(geo, mat, Math.max(1, cap));
  m.count = 0;
  m.frustumCulled = false;
  if (color) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, cap) * 3), 3);
  return m;
}

export function FactoryWater() {
  const rev = useFactory((s) => s.rev);
  const [geos, setGeos] = useState<Geos | null>(null);
  const [has, setHas] = useState(false);
  // chỉ dựng khi bản đồ có ô luồng (bộ luật 4) — màn khác không tốn gì
  useEffect(() => {
    let any = false;
    for (const e of live.grid.values())
      if (e.kind >= KIND.LANE && e.kind <= KIND.BARGE) {
        any = true;
        break;
      }
    setHas(any);
  }, [rev]);
  useEffect(() => {
    if (!has || geos) return;
    let alive = true;
    loadWater().then((g) => alive && setGeos(g));
    return () => {
      alive = false;
    };
  }, [has, geos]);
  if (!has || !geos) return null;
  return <WaterLayer geos={geos} rev={rev} />;
}

function WaterLayer({ geos, rev }: { geos: Geos; rev: number }) {
  const st = useMemo(() => buildStatic(), [rev]); // eslint-disable-line react-hooks/exhaustive-deps -- dựng lại theo bố cục
  const mats = useMemo(() => ({ toon: toonVC(false), glow: glowMat(), lane: laneMaterial(), wake: wakeMaterial(), ring: new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.66, depthWrite: false, toneMapped: false }) }), []);
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);
  const laneGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);
  const wakeGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);
  /** quả đèn trên đỉnh cột tín hiệu — nhìn từ máy quay trên cao vẫn đọc được đỏ / xanh */
  const haloGeo = useMemo(() => new THREE.SphereGeometry(0.11, 12, 8), []);
  useEffect(() => () => haloGeo.dispose(), [haloGeo]);
  const ringGeo = useMemo(() => {
    const g = new THREE.RingGeometry(0.5, 0.6, 32);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);
  useEffect(
    () => () => {
      laneGeo.dispose();
      wakeGeo.dispose();
      ringGeo.dispose();
    },
    [laneGeo, wakeGeo, ringGeo],
  );
  const MAXB = 32;
  const MAXFLY = 48;
  const fx = useMemo(() => ({ jp: new JuicePool(96), gp: new GlyphPool(24) }), []);
  useEffect(
    () => () => {
      fx.jp.dispose();
      fx.gp.dispose();
    },
    [fx],
  );
  const meshes = useMemo(() => {
    const sigBlock = st.sigs.filter((s) => !s.chain).length;
    const sigChain = st.sigs.length - sigBlock;
    const lanes = inst(laneGeo, mats.lane, st.lanes.length);
    const one = new Float32Array(Math.max(1, st.lanes.length));
    st.lanes.forEach((l, i) => (one[i] = l.one));
    lanes.geometry = laneGeo.clone();
    lanes.geometry.setAttribute("aOne", new THREE.InstancedBufferAttribute(one, 1));
    const wake = inst(wakeGeo.clone(), mats.wake, MAXB);
    wake.geometry.setAttribute("aK", new THREE.InstancedBufferAttribute(new Float32Array(MAXB), 1));
    return {
      lanes,
      buoys: inst(geos.waterBuoy.body, mats.toon, st.buoys.length),
      docks: inst(geos.waterDock.body, mats.toon, st.docks.length),
      dockGlow: inst(geos.waterDock.glow.glow ?? fallbackGeos().waterDock.glow.glow, mats.glow, st.docks.length, true),
      sigB: inst(geos.waterSignal.body, mats.toon, sigBlock),
      sigC: inst(geos.waterChain.body, mats.toon, sigChain),
      lampA: inst(geos.waterSignal.glow.lampA ?? fallbackGeos().waterSignal.glow.lampA, mats.glow, st.sigs.length, true),
      lampB: inst(geos.waterSignal.glow.lampB ?? fallbackGeos().waterSignal.glow.lampB, mats.glow, st.sigs.length, true),
      halo: inst(haloGeo, mats.glow, st.sigs.length, true),
      moors: inst(geos.waterMoor.body, mats.toon, st.moors.length),
      hull: inst(geos.waterBarge.body, mats.toon, MAXB),
      hullGlow: inst(geos.waterBarge.glow.glow ?? fallbackGeos().waterBarge.glow.glow, mats.glow, MAXB, true),
      crates: inst(geos.waterCrate.body, mats.toon, MAXB * 12),
      fly: inst(geos.waterCrate.body, mats.toon, MAXFLY),
      wake,
      rings: inst(ringGeo, mats.ring, MAXB, true),
    };
  }, [st, geos, mats, laneGeo, wakeGeo, ringGeo, haloGeo]);
  useEffect(
    () => () => {
      meshes.lanes.geometry.dispose();
      meshes.wake.geometry.dispose();
      for (const m of Object.values(meshes)) m.dispose();
    },
    [meshes],
  );

  // tĩnh: luồng, bến, đèn, bến đậu (một lần theo bố cục)
  useEffect(() => {
    const { lanes, docks, dockGlow, sigB, sigC, lampA, lampB, moors } = meshes;
    st.lanes.forEach((l, i) => {
      Q.setFromEuler(E.set(0, l.rot, 0));
      M4.compose(P.set(wx(l.x + 0.5), SEA_Y + 0.012, wz(l.y + 0.5)), Q, S1);
      lanes.setMatrixAt(i, M4);
    });
    lanes.count = st.lanes.length;
    lanes.instanceMatrix.needsUpdate = true;
    st.docks.forEach((d, i) => {
      Q.setFromEuler(E.set(0, -d.dir * (Math.PI / 2), 0));
      M4.compose(P.set(wx(d.x + 0.5), SEA_Y, wz(d.y + 0.5)), Q, S1);
      docks.setMatrixAt(i, M4);
      dockGlow.setMatrixAt(i, M4);
      dockGlow.setColorAt(i, d.load ? COL.setRGB(2.4, 1.6, 0.3) : COL.setRGB(0.3, 2.2, 1.8));
    });
    docks.count = dockGlow.count = st.docks.length;
    docks.instanceMatrix.needsUpdate = dockGlow.instanceMatrix.needsUpdate = true;
    if (dockGlow.instanceColor) dockGlow.instanceColor.needsUpdate = true;
    let nb = 0;
    let nc = 0;
    st.sigs.forEach((s, i) => {
      Q.setFromEuler(E.set(0, signalYaw(s.dir), 0));
      M4.compose(P.set(wx(s.x + 0.5), SEA_Y, wz(s.y + 0.5)), Q, S1);
      (s.chain ? sigC : sigB).setMatrixAt(s.chain ? nc++ : nb++, M4);
      lampA.setMatrixAt(i, M4);
      lampB.setMatrixAt(i, M4);
      M4.compose(P.set(wx(s.x + 0.5), SEA_Y + (s.chain ? 1.16 : 1.02), wz(s.y + 0.5)), Q, S1);
      meshes.halo.setMatrixAt(i, M4);
    });
    meshes.halo.count = st.sigs.length;
    meshes.halo.instanceMatrix.needsUpdate = true;
    sigB.count = nb;
    sigC.count = nc;
    lampA.count = lampB.count = st.sigs.length;
    for (const m of [sigB, sigC, lampA, lampB]) m.instanceMatrix.needsUpdate = true;
    st.moors.forEach((m, i) => {
      M4.compose(P.set(wx(m.x + 0.5), SEA_Y, wz(m.y + 0.5)), Q.identity(), S1);
      moors.setMatrixAt(i, M4);
    });
    moors.count = st.moors.length;
    moors.instanceMatrix.needsUpdate = true;
  }, [meshes, st]);

  const heads = useRef(new Map<number, number>());
  /** độ "cập mạn" 0..1 của từng sà lan (êm khi vào / rời bến) */
  const berth = useRef(new Map<number, number>());
  const prevStuck = useRef(false);
  /** F19: mốc bắt đầu đứng yên (không có đường) theo id sà lan */
  const idleAt = useRef(new Map<number, number>());
  const prevSt = useRef(new Map<number, number>());
  const prevB = useRef(new Map<number, BargePrev>());
  const lastDock = useRef(new Map<number, number>());
  /** kiện đang bay: bờ ↔ khoang (toạ độ thế giới chốt lúc sinh — sà lan đứng yên khi đậu) */
  const flights = useRef<{ id: number; t0: number; a: [number, number, number]; b: [number, number, number]; load: boolean }[]>([]);
  const dockAt = useMemo(() => {
    const m = new Map<number, { x: number; y: number; dir: number; load: boolean }>();
    for (const d of st.docks) m.set(d.y * 100000 + d.x, d);
    return m;
  }, [st]);
  useFrame((s3, dt0) => {
    const dt = Math.min(dt0, 0.1);
    const t = s3.clock.elapsedTime;
    const calm = fxReducedMotion();
    if (!calm) waterT.value = t;
    const f = live.frame;
    const w = readWater(f?.barges);
    fx.jp.update(t);
    fx.gp.update(t);
    // bốc / dỡ thấy được: so khung trước — tua nhanh / giảm chuyển động thì bỏ (kiện hiện thẳng trên khoang)
    const lively = !calm && !!f && f.speed <= 2;
    const ev = bargeEvents(prevB.current, w.barges);
    // F19: sà lan kẹt / đứng yên vì không có đường → vòng (đỏ / hổ phách) + nhãn tên (BargeTags)
    const trouble = new Map<number, BargeTrouble>();
    for (const tr of bargeTroubles(w, idleAt.current, t)) trouble.set(tr.id, tr);
    waterTroubles.list = [...trouble.values()];
    prevB.current.clear();
    for (const b of w.barges) prevB.current.set(b.id, { n: b.n, st: b.st });
    const evFlights = lively ? ev.flights : [];
    if (lively) {
      for (const id of ev.departs) {
        const b = w.barges.find((x) => x.id === id.id);
        if (b) fx.gp.text(`+${id.n}`, wx(b.x0 + 0.5), SEA_Y + 0.75, wz(b.y0 + 0.5), 0.42, GOLD);
      }
      for (const id of ev.docks) {
        const b = w.barges.find((x) => x.id === id);
        if (!b) continue;
        const X = wx(b.x0 + 0.5);
        const Z = wz(b.y0 + 0.5);
        fx.jp.spawn(JK.RING, X, SEA_Y + 0.05, Z, 0, 0, 0, 0.55, 1.5, FOAM);
        for (let k = 0; k < 5; k++) {
          const a0 = (k / 5) * Math.PI * 2 + b.id;
          fx.jp.spawn(JK.SPARK, X + Math.cos(a0) * 0.35, SEA_Y + 0.05, Z + Math.sin(a0) * 0.35, Math.cos(a0) * 0.6, 1.6 + (k % 2) * 0.5, Math.sin(a0) * 0.6, 0.45, 0.07, FOAM);
        }
      }
    }
    // kiện đang bay tới khoang (bốc) chưa vẽ trên khoang
    const incoming = new Map<number, number>();
    for (const fl of flights.current) if (fl.load && t - fl.t0 < CRATE_FLIGHT) incoming.set(fl.id, (incoming.get(fl.id) ?? 0) + 1);
    // phao nhấp nhô
    const { buoys, lampA, lampB, hull, hullGlow, crates, wake, rings } = meshes;
    st.buoys.forEach((b, i) => {
      const k = calm ? 0 : Math.sin(t * 2.1 + b.x * 1.7 + b.z * 1.3);
      Q.setFromEuler(E.set(k * 0.06, 0, k * 0.05));
      M4.compose(P.set(wx(b.x), SEA_Y + k * 0.015, wz(b.z)), Q, S1);
      buoys.setMatrixAt(i, M4);
    });
    buoys.count = st.buoys.length;
    buoys.instanceMatrix.needsUpdate = true;
    // đèn tín hiệu: mặt trước đỏ / xanh theo khối sau đèn (đứng, không nháy); mặt sau tắt
    st.sigs.forEach((s, i) => {
      const red = !!w.red.get(s.id);
      lampA.setColorAt(i, red ? COL.setRGB(3.0, 0.35, 0.25) : COL.setRGB(0.35, 2.8, 0.9));
      meshes.halo.setColorAt(i, COL);
      lampB.setColorAt(i, COL.setRGB(0.08, 0.09, 0.1));
    });
    if (meshes.halo.instanceColor) meshes.halo.instanceColor.needsUpdate = true;
    if (lampA.instanceColor) lampA.instanceColor.needsUpdate = true;
    if (lampB.instanceColor) lampB.instanceColor.needsUpdate = true;
    // sà lan
    const a = f && f.speed <= 2 ? Math.min(1, Math.max(0, (performance.now() - live.frameAt) / Math.max(1, live.tickDur))) : 1;
    const tick = (f?.tick ?? 0) + a;
    let nc = 0;
    let nr = 0;
    const n = Math.min(w.barges.length, MAXB);
    const wk = wake.geometry.getAttribute("aK") as THREE.InstancedBufferAttribute;
    for (let i = 0; i < n; i++) {
      const b = w.barges[i];
      const p = bargeAt(b, tick);
      // bến cập mạn (lượt 5): đậu ở bến → quay NGANG cầu tàu + dạt vào tâm khoang nước (trước: đậu giữa ô, bị sàn bến che mất)
      const dk = b.st === BST.DOCK && b.t0 < 0 ? dockAt.get(b.y0 * 100000 + b.x0) : undefined;
      let want = headingOf(b.x1 - b.x0, b.y1 - b.y0);
      let h = heads.current.get(b.id) ?? want ?? 0;
      const bt = berthYaw(dk ? dk.dir : -1, h);
      if (bt !== null) want = bt;
      if (want !== null) h = calm ? want : turnToward(h, want, dt, 4);
      heads.current.set(b.id, h);
      const kb0 = berth.current.get(b.id) ?? 0;
      const kb = calm ? (dk ? 1 : 0) : Math.max(0, Math.min(1, kb0 + (dk ? 1 : -1) * dt * 2.6));
      berth.current.set(b.id, kb);
      const moving = b.t0 >= 0;
      const bb = bob(t, b.id, calm, moving);
      Q.setFromEuler(E.set(bb.roll, h, bb.pitch, "YXZ"));
      const off = berthOffset(dk ? dk.dir : lastDock.current.get(b.id) ?? -1, kb);
      if (dk) lastDock.current.set(b.id, dk.dir);
      const X = wx(p.gx + 0.5) + off[0];
      const Z = wz(p.gy + 0.5) + off[1];
      M4.compose(P.set(X, SEA_Y + bb.dy, Z), Q, S1);
      hull.setMatrixAt(i, M4);
      hullGlow.setMatrixAt(i, M4);
      hullGlow.setColorAt(i, COL.setRGB(...bargeLamp(b.st, t, calm, w.stuck && b.wait > 0)));
      // kiện trên khoang (theo số món)
      BASE.copy(M4);
      // bốc / dỡ: kiện bay giữa bờ (ô đất mà bến chĩa vào) và chỗ xếp trên khoang
      for (const e of evFlights) {
        if (e.id !== b.id) continue;
        const dk = dockAt.get(b.y0 * 100000 + b.x0);
        if (!dk) continue;
        const lx = dk.x + DX[dk.dir];
        const ly = dk.y + DY[dk.dir];
        const shore: [number, number, number] = [wx(dk.x + 0.5 + DX[dk.dir] * 0.72), cellElev(lx, ly) + 0.38, wz(dk.y + 0.5 + DY[dk.dir] * 0.72)];
        const slots = crateSlots(12);
        for (let k = 0; k < Math.min(e.count, 12); k++) {
          const si = e.dir > 0 ? e.from + k : e.from - 1 - k;
          const sl = slots[Math.max(0, Math.min(11, si))];
          P.set(sl[0], 0.1, sl[1]).applyMatrix4(BASE);
          const deck: [number, number, number] = [P.x, P.y, P.z];
          const delay = (k * 0.25) / Math.max(1, e.count);
          if (flights.current.length >= MAXFLY) flights.current.shift();
          flights.current.push({ id: b.id, t0: t + delay, a: e.dir > 0 ? shore : deck, b: e.dir > 0 ? deck : shore, load: e.dir > 0 });
          if (e.dir > 0) incoming.set(b.id, (incoming.get(b.id) ?? 0) + 1);
        }
      }
      for (const [cx, cz] of crateSlots(b.n - (incoming.get(b.id) ?? 0))) crates.setMatrixAt(nc++, CM.makeTranslation(cx, 0.1, cz).premultiply(BASE));
      // vệt sóng sau đuôi (dài theo tốc độ)
      const k = moving && !calm ? 1 : 0;
      wk.setX(i, k);
      Q.setFromEuler(E.set(0, h, 0));
      P.set(X - Math.cos(h) * 0.85, SEA_Y + 0.02, Z + Math.sin(h) * 0.85);
      M4.compose(P, Q, WS);
      wake.setMatrixAt(i, M4);
      // kẹt: vòng đỏ dưới sà lan đang chờ; đứng yên vì không có đường (F19): vòng hổ phách, nhịp chậm
      const tr = trouble.get(b.id);
      if ((w.stuck && (b.st === BST.BLOCKED || b.st === BST.SIGNAL)) || tr) {
        const jam = !tr || tr.kind === "jam";
        const pulse = calm ? 1 : 1 + 0.12 * Math.sin(t * Math.PI * 2 * (jam ? 1.2 : 0.6));
        M4.compose(P.set(X, SEA_Y + 0.03, Z), Q.identity(), RS.set(pulse, 1, pulse));
        rings.setColorAt(nr, COL.set(jam ? "#ff4a3d" : "#ffb627"));
        rings.setMatrixAt(nr++, M4);
      }
      // cập bến: tiếng "cộc" nhẹ (một lần mỗi lần đổi sang đậu)
      const was = prevSt.current.get(b.id);
      if (was !== undefined && was !== BST.DOCK && b.st === BST.DOCK && f && f.speed <= 2) craftThunk(KIND.CHEST, 0.35);
      prevSt.current.set(b.id, b.st);
    }
    hull.count = hullGlow.count = n;
    crates.count = nc;
    // kiện đang bay (chưa tới lượt thì chưa vẽ; tới nơi thì bỏ)
    let nf = 0;
    flights.current = flights.current.filter((fl) => t - fl.t0 <= CRATE_FLIGHT);
    for (const fl of flights.current) {
      const r = crateArc((t - fl.t0) / CRATE_FLIGHT, fl.a, fl.b);
      if (!r) continue;
      Q.setFromEuler(E.set(0, r.spin, r.spin * 0.4));
      M4.compose(P.set(r.p[0], r.p[1] - 0.05, r.p[2]), Q, FS.set(r.sx, r.sy, r.sx));
      meshes.fly.setMatrixAt(nf++, M4);
    }
    meshes.fly.count = nf;
    meshes.fly.instanceMatrix.needsUpdate = true;
    wake.count = n;
    rings.count = nr;
    wk.needsUpdate = true;
    for (const m of [hull, hullGlow, crates, wake, rings]) m.instanceMatrix.needsUpdate = true;
    if (hullGlow.instanceColor) hullGlow.instanceColor.needsUpdate = true;
    if (rings.instanceColor) rings.instanceColor.needsUpdate = true;
    if (w.stuck && !prevStuck.current && f && f.speed <= 2) craftThunk(KIND.MACHINE, 0.8);
    prevStuck.current = w.stuck;
  });
  return (
    <group>
      {Object.entries(meshes).map(([k, m]) => (
        <primitive key={k} object={m} />
      ))}
      <primitive object={fx.jp.mesh} />
      <primitive object={fx.gp.mesh} />
      <BargeTags />
    </group>
  );
}

/** F19: sà lan có vấn đề của khung gần nhất (useFrame ghi, BargeTags đọc theo nhịp số liệu) */
const waterTroubles: { list: BargeTrouble[] } = { list: [] };

/**
 * F19 (chơi thử mù đợt 3, màn 23): sà lan đứng yên mà không có lý do → nhãn tên ngay trên sà lan có vấn đề: "Sà lan A · kẹt" (vòng
 * chờ) / "Sà lan A · không có đường tới bến bốc". Tên theo thứ tự ô nhà (waterDiag.bargeNames) — trùng tên trên thẻ kết quả.
 */
function BargeTags() {
  const lang = useWorld((s) => s.lang);
  const statsAt = useFactory((s) => s.statsAt);
  const vi = lang === "vi";
  const tags = useMemo(() => {
    const list = waterTroubles.list;
    if (!list.length) return [];
    const homes: number[] = [];
    const home = new Map<number, number>();
    for (const e of live.grid.values())
      if (e.kind === KIND.BARGE) {
        homes.push(e.y * live.W + e.x);
        home.set(e.id, e.y * live.W + e.x);
      }
    const names = bargeNames(homes);
    return list.slice(0, 6).map((tr) => {
      const nm = names.get(home.get(tr.id) ?? -1) ?? "";
      const what =
        tr.kind === "jam"
          ? vi
            ? "kẹt — chờ nhau"
            : "jammed — waiting on each other"
          : tr.phase === 1
            ? vi
              ? "không có đường tới bến dỡ"
              : "no route to an unloading dock"
            : vi
              ? "không có đường tới bến bốc"
              : "no route to a loading dock";
      return {
        k: `${tr.id}:${tr.kind}`,
        x: tr.x,
        y: tr.y,
        prio: tr.kind === "jam" ? 3 : 2,
        text: `${vi ? "Sà lan" : "Barge"} ${nm} · ${what}`,
        short: `${nm} · ${tr.kind === "jam" ? (vi ? "kẹt" : "jammed") : vi ? "không đường" : "no route"}`,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- đọc khung theo nhịp số liệu (4 Hz)
  }, [statsAt, vi]);
  return (
    <>
      {tags.map((g) => (
        <Label3D key={g.k} text={g.text} short={g.short} position={[wx(g.x + 0.5), SEA_Y + 1.25, wz(g.y + 0.5)]} variant="tag" fit prio={g.prio} maxDist={200} />
      ))}
    </>
  );
}
