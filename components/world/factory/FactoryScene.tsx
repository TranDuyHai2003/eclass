"use client";
/**
 * Bến Bình Lưu — cảnh 3D (docs/ai-reviews/factory-map/PLAN.md §3).
 * Hiển thị chỉ ĐỌC dữ liệu từ lõi (Worker): bố cục (khi đổi cấu trúc) + khung (vị trí món, trạng thái máy) — không React state
 * theo khung. Mỗi họ hình = một InstancedMesh: ô đất, 3 kiểu băng, 7 họ công trình, đèn trạng thái, 4 loại món → ~16 lệnh vẽ.
 * Máy quay nhìn xuống chéo (xoay 90° khi màn hình dọc để trục dài của đảo nằm dọc màn), kéo / chụm để di chuyển, phóng to.
 * Xây: chuột (kéo băng, R xoay, chuột phải gỡ), chạm (kéo một ngón hoặc chạm–chạm, hai ngón = di chuyển), tay cầm (tâm màn).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { DX, DY, ITEM, KIND, opposite, type Dir } from "@/lib/world/factory/defs";
import { beltPath } from "@/lib/world/factory/levels";
import { ITEM_STRIDE } from "@/lib/world/factory/host";
import { lastDevice } from "@/lib/world/prefs";
import { fxReducedMotion } from "../fx/fxClock";
import { Label3D } from "../ui/Labels";
import { transitBusy } from "../ui/transit";
import { useWorld } from "../store";
import { beltClock, beltCurveGeo, beltMaterial, beltStraightGeo, famGeo, gridFade, itemGeo, landMaterial, landTileGeo, toonVC, type FamKey } from "./factoryGeo";
import { issue, live, placeAt, removeAt, rotateAt, startFactory, stopFactory, useFactory, type MirrorEnt } from "./factoryState";

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpS = new THREE.Vector3(1, 1, 1);
const tmpP = new THREE.Vector3();
const Y = new THREE.Vector3(0, 1, 0);
const wx = (gx: number) => gx - live.W / 2;
const wz = (gy: number) => gy - live.H / 2;

/** hướng xây → góc quay quanh trục y (hình dựng hướng +x) */
const yawOf = (d: number) => (-d * Math.PI) / 2;

export function famOf(e: MirrorEnt): FamKey | null {
  switch (e.kind) {
    case KIND.SOURCE:
      return e.p0 === ITEM.SAND ? "sandSrc" : "crateSrc";
    case KIND.MACHINE:
      return e.p0 === 1 ? "assemble" : "press";
    case KIND.SPLIT:
      return "split";
    case KIND.CHEST:
      return "chest";
    case KIND.SINK:
      return "sink";
  }
  return null;
}

/** trạng thái con trỏ xây (đọc trong useFrame) */
export const cursor = {
  hover: null as null | { x: number; y: number },
  over: false,
  path: null as null | { x: number; y: number; dir: Dir }[],
  removing: null as null | { x: number; y: number }[],
  pressing: false,
};

/** ô (x, y) đặt được công cụ hiện tại? */
export function cellOk(x: number, y: number, belt: boolean) {
  if (x < 0 || y < 0 || x >= live.W || y >= live.H) return false;
  const c = y * live.W + x;
  if (!live.land[c]) return false;
  const e = live.grid.get(c);
  if (!e) return true;
  return belt && e.kind === KIND.BELT && !e.locked;
}

/** thực thể ở ô n có đẩy hàng vào ô (x, y) không */
function feeds(n: MirrorEnt, x: number, y: number) {
  const outs = n.kind === KIND.SPLIT ? [(n.dir + 3) & 3, n.dir, (n.dir + 1) & 3] : n.kind === KIND.SINK ? [] : [n.dir];
  return outs.some((d) => n.x + DX[d] === x && n.y + DY[d] === y);
}
/** ô (x, y) có nhận hàng đi theo hướng d không (cùng luật với lõi) */
function accepts(x: number, y: number, d: number) {
  const e = live.grid.get(y * live.W + x);
  if (!e) return false;
  if (e.kind === KIND.SINK) return true;
  if (e.kind === KIND.SOURCE) return false;
  if (e.kind === KIND.SPLIT) return d === e.dir;
  return d !== opposite(e.dir);
}

// ───────────── gốc cảnh ─────────────

export function FactoryScene() {
  useEffect(() => {
    startFactory();
    return () => stopFactory();
  }, []);
  return (
    <group>
      <FactorySky />
      <hemisphereLight args={["#dff1ff", "#6f8a5a", 0.9]} />
      <directionalLight position={[-14, 26, 18]} intensity={1.7} color="#fff3dc" />
      <ambientLight intensity={0.25} />
      <Ocean />
      <Island />
      <BeltLayer />
      <MachineLayer />
      <ItemLayer />
      <BuildCursor />
      <WorldLabels />
      <CameraRig />
      <InputController />
      <DevHooks />
    </group>
  );
}

// ───────────── trời + biển ─────────────

function FactorySky() {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: { uSun: { value: new THREE.Vector3(-0.45, 0.42, 0.55).normalize() } },
        vertexShader: "varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: `uniform vec3 uSun; varying vec3 vD;
void main(){
  float h = clamp(vD.y, -0.2, 1.0);
  vec3 zen = vec3(0.36, 0.62, 0.93);
  vec3 hor = vec3(0.98, 0.86, 0.72);
  vec3 c = mix(hor, zen, smoothstep(0.0, 0.55, h));
  float s = max(dot(normalize(vD), uSun), 0.0);
  c += vec3(1.0, 0.82, 0.55) * (pow(s, 64.0) * 1.4 + pow(s, 6.0) * 0.18);
  // dải mây mỏng gần chân trời
  float band = smoothstep(0.02, 0.1, h) * (1.0 - smoothstep(0.1, 0.26, h));
  float n = sin(vD.x * 18.0 + vD.z * 7.0) * 0.5 + sin(vD.z * 23.0 - vD.x * 5.0) * 0.5;
  c = mix(c, vec3(1.0, 0.97, 0.94), band * smoothstep(0.1, 0.9, n) * 0.55);
  gl_FragColor = vec4(c, 1.0);
}`,
      }),
    [],
  );
  useEffect(() => () => mat.dispose(), [mat]);
  return (
    <mesh material={mat} frustumCulled={false} renderOrder={-10}>
      <sphereGeometry args={[420, 32, 16]} />
    </mesh>
  );
}

function Ocean() {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uT: { value: 0 }, uHalf: { value: new THREE.Vector2(8, 6) }, uCalm: { value: 0 } },
        vertexShader: "varying vec2 vP; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }",
        fragmentShader: `uniform float uT; uniform vec2 uHalf; uniform float uCalm; varying vec2 vP;
float sdBox(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main(){
  float d = sdBox(vP, uHalf, 2.2);
  vec3 shallow = vec3(0.36, 0.85, 0.86);
  vec3 deep = vec3(0.12, 0.42, 0.66);
  vec3 c = mix(shallow, deep, smoothstep(0.0, 9.0, d));
  float t = uT * (1.0 - uCalm);
  // vệt bọt viền đảo
  float foam = 1.0 - smoothstep(0.0, 0.55, abs(d - 0.35 - 0.12 * sin(t * 1.3 + vP.x * 0.7 + vP.y * 0.5)));
  c = mix(c, vec3(0.97, 1.0, 1.0), foam * 0.85);
  // lấp lánh kiểu hoạt hình
  float g = sin(vP.x * 1.7 + t * 0.9) * sin(vP.y * 1.3 - t * 0.7) + sin((vP.x + vP.y) * 0.9 + t * 0.5) * 0.6;
  c += vec3(0.9, 1.0, 1.0) * smoothstep(1.15, 1.45, g) * 0.35 * smoothstep(1.0, 4.0, d);
  gl_FragColor = vec4(c, 1.0);
}`,
      }),
    [],
  );
  useEffect(() => () => mat.dispose(), [mat]);
  const rev = useFactory((s) => s.rev);
  useEffect(() => {
    mat.uniforms.uHalf.value.set(live.W / 2 + 0.6, live.H / 2 + 0.6);
  }, [rev, mat]);
  useFrame((_, dt) => {
    mat.uniforms.uT.value += dt;
    mat.uniforms.uCalm.value = fxReducedMotion() ? 1 : 0;
  });
  return (
    <mesh material={mat} rotation-x={-Math.PI / 2} position={[0, -0.32, 0]} frustumCulled={false}>
      <planeGeometry args={[600, 600, 1, 1]} />
    </mesh>
  );
}

// ───────────── đảo ─────────────

const MARGIN = 2;
function Island() {
  const rev = useFactory((s) => s.rev);
  const W = live.W;
  const H = live.H;
  const key = `${W}x${H}`;
  const geo = useMemo(() => landTileGeo("#cfe3a0", "#a77f5c"), []);
  const mat = useMemo(() => landMaterial(), []);
  const beach = useMemo(() => landTileGeo("#f0dca6", "#b8946a"), []);
  const beachMat = useMemo(() => toonVC(), []);
  const deco = useMemo(() => decoGeo(W, H), [W, H]);
  const decoMat = useMemo(() => toonVC(), []);
  useEffect(
    () => () => {
      [geo, beach].forEach((g) => g.dispose());
      [mat, beachMat, decoMat].forEach((m) => m.dispose());
    },
    [geo, beach, mat, beachMat, decoMat],
  );
  useEffect(() => () => deco.dispose(), [deco]);
  const land = useRef<THREE.InstancedMesh>(null);
  const sand = useRef<THREE.InstancedMesh>(null);
  const tool = useFactory((s) => s.tool);
  useEffect(() => {
    gridFade.value = tool === "view" ? 0.35 : 1;
  }, [tool]);
  useLayoutEffect(() => {
    const m = land.current;
    const b = sand.current;
    if (!m || !b) return;
    let n = 0;
    let nb = 0;
    const col = new THREE.Color();
    for (let y = -MARGIN; y < H + MARGIN; y++)
      for (let x = -MARGIN; x < W + MARGIN; x++) {
        const inGrid = x >= 0 && y >= 0 && x < W && y < H;
        if (inGrid) {
          if (!live.land[y * W + x]) continue;
          tmpM.makeTranslation(wx(x + 0.5), 0, wz(y + 0.5));
          m.setMatrixAt(n, tmpM);
          col.set((x + y) & 1 ? "#ffffff" : "#f1f6e6");
          m.setColorAt(n, col);
          n++;
        } else {
          // bờ cát: bo tròn góc
          const dx = x < 0 ? -x : x >= W ? x - W + 1 : 0;
          const dy = y < 0 ? -y : y >= H ? y - H + 1 : 0;
          if (dx + dy > MARGIN + (dx && dy ? 0 : 1)) continue;
          if (dx === MARGIN && dy === MARGIN) continue;
          tmpM.makeTranslation(wx(x + 0.5), -0.1 - 0.06 * Math.max(dx, dy), wz(y + 0.5));
          b.setMatrixAt(nb++, tmpM);
        }
      }
    m.count = n;
    b.count = nb;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    b.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
    b.computeBoundingSphere();
  }, [rev, W, H, key]);
  const cap = (W + MARGIN * 2) * (H + MARGIN * 2);
  return (
    <group>
      <instancedMesh key={`l${key}`} ref={land} args={[geo, mat, cap]} />
      <instancedMesh key={`b${key}`} ref={sand} args={[beach, beachMat, cap]} />
      <mesh geometry={deco} material={decoMat} />
    </group>
  );
}

/** trang trí ven bờ (một lệnh vẽ): hải đăng, tháp nước gốm, cọ, đá kè, phao */
function decoGeo(W: number, H: number) {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, color: string, x: number, y: number, z: number) => {
    const ng = g.index ? g.toNonIndexed() : g;
    ng.deleteAttribute("uv");
    ng.translate(x, y, z);
    const c = new THREE.Color(color);
    const col = new Float32Array(ng.attributes.position.count * 3);
    for (let i = 0; i < col.length; i += 3) col.set([c.r, c.g, c.b], i);
    ng.setAttribute("color", new THREE.BufferAttribute(col, 3));
    parts.push(ng);
  };
  const ex = W / 2 + 1.3;
  const ez = H / 2 + 1.3;
  // hải đăng (góc tây bắc — phía xa máy quay)
  add(new THREE.CylinderGeometry(0.3, 0.42, 2.2, 10), "#f4efe6", -ex, 0.95, -ez);
  add(new THREE.CylinderGeometry(0.44, 0.44, 0.3, 10), "#c8573f", -ex, 0.6, -ez);
  add(new THREE.CylinderGeometry(0.33, 0.33, 0.3, 10), "#c8573f", -ex, 1.5, -ez);
  add(new THREE.CylinderGeometry(0.25, 0.25, 0.36, 8), "#ffe7a3", -ex, 2.22, -ez);
  add(new THREE.ConeGeometry(0.36, 0.36, 8), "#2f3850", -ex, 2.58, -ez);
  // tháp nước gốm men (góc đông bắc)
  for (const [dx, dz] of [
    [-0.26, -0.26],
    [0.26, 0.26],
    [-0.26, 0.26],
    [0.26, -0.26],
  ])
    add(new THREE.CylinderGeometry(0.06, 0.06, 1.4, 6), "#566079", ex + dx, 0.6, -ez + dz);
  add(new THREE.SphereGeometry(0.52, 14, 10), "#3fa7b5", ex, 1.6, -ez);
  add(new THREE.CylinderGeometry(0.14, 0.14, 0.22, 8), "#2c7f8c", ex, 2.18, -ez);
  // cọ nhỏ dọc bờ bắc (không che tầm nhìn từ phía nam)
  const palm = (x: number, z: number, h: number) => {
    add(new THREE.CylinderGeometry(0.05, 0.08, h, 6), "#8a6a4a", x, h / 2 - 0.1, z);
    add(new THREE.ConeGeometry(0.45, 0.3, 7), "#4fae6a", x, h, z);
    add(new THREE.ConeGeometry(0.32, 0.26, 7), "#69c47e", x, h + 0.16, z);
  };
  for (let i = 0; i < Math.max(2, Math.floor(W / 4)); i++) palm(-W / 2 + 2.5 + i * 4 + (i % 2) * 0.6, -ez + 0.3, 1.0 + (i % 3) * 0.2);
  // đá kè ở mép tây và đông
  for (let k = 0; k < H; k += 2) {
    add(new THREE.DodecahedronGeometry(0.3 + (k % 3) * 0.06, 0), "#8d93a8", -W / 2 - 2.6, -0.12, -H / 2 + k + 0.6);
    add(new THREE.DodecahedronGeometry(0.28 + (k % 2) * 0.08, 0), "#7d849a", W / 2 + 2.6, -0.14, -H / 2 + k + 1.4);
  }
  // phao
  add(new THREE.CylinderGeometry(0.22, 0.26, 0.3, 10), "#ff7a6b", W / 2 + 4.5, -0.2, -H / 4);
  add(new THREE.CylinderGeometry(0.22, 0.26, 0.3, 10), "#ffd27a", -W / 2 - 4.2, -0.2, H / 4);
  const g = mergeAll(parts);
  return g;
}
function mergeAll(parts: THREE.BufferGeometry[]) {
  let n = 0;
  for (const p of parts) n += p.attributes.position.count;
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  let o = 0;
  for (const p of parts) {
    pos.set(p.attributes.position.array as Float32Array, o * 3);
    nor.set(p.attributes.normal.array as Float32Array, o * 3);
    col.set(p.attributes.color.array as Float32Array, o * 3);
    o += p.attributes.position.count;
    p.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}

// ───────────── băng ─────────────

const FLOW_COL = [new THREE.Color("#b6bccb"), new THREE.Color("#8ff0ad"), new THREE.Color("#ff8f7d")];
const WHITE = new THREE.Color("#ffffff");

function BeltLayer() {
  const rev = useFactory((s) => s.rev);
  const overlay = useFactory((s) => s.overlay);
  const statsAt = useFactory((s) => s.statsAt);
  const geos = useMemo(() => ({ s: beltStraightGeo(), l: beltCurveGeo(true), r: beltCurveGeo(false) }), []);
  const mat = useMemo(() => {
    const m = beltMaterial();
    m.side = THREE.DoubleSide;
    return m;
  }, []);
  useEffect(
    () => () => {
      Object.values(geos).forEach((g) => g.dispose());
      mat.dispose();
    },
    [geos, mat],
  );
  const lists = useMemo(() => {
    const s: MirrorEnt[] = [];
    const l: MirrorEnt[] = [];
    const r: MirrorEnt[] = [];
    for (const e of live.grid.values()) {
      if (e.kind !== KIND.BELT) continue;
      const turn = (e.dir - e.entry + 4) & 3;
      (turn === 1 ? r : turn === 3 ? l : s).push(e);
    }
    return { s, l, r };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- dựng lại theo bản bố cục (live.grid đổi tại chỗ)
  }, [rev]);
  const caps = { s: cap2(lists.s.length), l: cap2(lists.l.length), r: cap2(lists.r.length) };
  const refs = { s: useRef<THREE.InstancedMesh>(null), l: useRef<THREE.InstancedMesh>(null), r: useRef<THREE.InstancedMesh>(null) };
  useLayoutEffect(() => {
    for (const k of ["s", "l", "r"] as const) {
      const m = refs[k].current;
      if (!m) continue;
      const list = lists[k];
      list.forEach((e, i) => {
        tmpQ.setFromAxisAngle(Y, yawOf(k === "s" ? e.dir : e.entry));
        tmpP.set(wx(e.x + 0.5), 0, wz(e.y + 0.5));
        tmpM.compose(tmpP, tmpQ, tmpS);
        m.setMatrixAt(i, tmpM);
      });
      m.count = list.length;
      m.instanceMatrix.needsUpdate = true;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lists]);
  // tô theo dòng chảy (lớp Quan sát): xanh = chạy, đỏ = dồn, xám = rỗng
  useLayoutEffect(() => {
    const segs = live.stats?.segs;
    for (const k of ["s", "l", "r"] as const) {
      const m = refs[k].current;
      if (!m) continue;
      lists[k].forEach((e, i) => {
        let c = WHITE;
        if (overlay && segs && e.seg >= 0 && e.seg * 3 + 1 < segs.length) c = FLOW_COL[segs[e.seg * 3 + 1]] ?? WHITE;
        m.setColorAt(i, c);
      });
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lists, overlay, statsAt]);
  useFrame((_, dt) => {
    const f = live.frame;
    const sp = f && !transitBusy() ? f.speed : 0;
    beltClock.value = (beltClock.value + dt * Math.min(sp, 12)) % 1000;
  });
  return (
    <group name="perf:belts">
      <instancedMesh key={`s${caps.s}`} ref={refs.s} args={[geos.s, mat, caps.s]} frustumCulled={false} />
      <instancedMesh key={`l${caps.l}`} ref={refs.l} args={[geos.l, mat, caps.l]} frustumCulled={false} />
      <instancedMesh key={`r${caps.r}`} ref={refs.r} args={[geos.r, mat, caps.r]} frustumCulled={false} />
    </group>
  );
}
const cap2 = (n: number) => Math.max(16, 1 << Math.ceil(Math.log2(Math.max(1, n))));

// ───────────── công trình ─────────────

const FAMS: FamKey[] = ["crateSrc", "sandSrc", "press", "assemble", "split", "chest", "sink"];
const LAMP_COL = [new THREE.Color("#ffc857"), new THREE.Color("#5cf08f"), new THREE.Color("#ff5d5d")];

function MachineLayer() {
  const rev = useFactory((s) => s.rev);
  const geos = useMemo(() => Object.fromEntries(FAMS.map((k) => [k, famGeo(k)])) as Record<FamKey, THREE.BufferGeometry>, []);
  const mat = useMemo(() => toonVC(), []);
  const lampGeo = useMemo(() => new THREE.SphereGeometry(0.09, 10, 8), []);
  const lampMat = useMemo(() => new THREE.MeshBasicMaterial({ toneMapped: false }), []);
  useEffect(
    () => () => {
      Object.values(geos).forEach((g) => g.dispose());
      mat.dispose();
      lampGeo.dispose();
      lampMat.dispose();
    },
    [geos, mat, lampGeo, lampMat],
  );
  const lists = useMemo(() => {
    const out = Object.fromEntries(FAMS.map((k) => [k, [] as MirrorEnt[]])) as Record<FamKey, MirrorEnt[]>;
    for (const e of live.grid.values()) {
      const f = famOf(e);
      if (f) out[f].push(e);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rev]);
  const lamps = useMemo(() => [...lists.crateSrc, ...lists.sandSrc, ...lists.press, ...lists.assemble], [lists]);
  const refs = useRef<Partial<Record<FamKey, THREE.InstancedMesh | null>>>({});
  const lampRef = useRef<THREE.InstancedMesh>(null);
  const place = (m: THREE.InstancedMesh, e: MirrorEnt, i: number, sy = 1) => {
    tmpQ.setFromAxisAngle(Y, yawOf(e.dir));
    tmpP.set(wx(e.x + 0.5), 0, wz(e.y + 0.5));
    tmpS.set(1, sy, 1);
    tmpM.compose(tmpP, tmpQ, tmpS);
    tmpS.set(1, 1, 1);
    m.setMatrixAt(i, tmpM);
  };
  useLayoutEffect(() => {
    for (const k of FAMS) {
      const m = refs.current[k];
      if (!m) continue;
      lists[k].forEach((e, i) => place(m, e, i));
      m.count = lists[k].length;
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
    }
  }, [lists]);
  useFrame((st) => {
    const f = live.frame;
    const t = st.clock.elapsedTime;
    const calm = fxReducedMotion();
    // máy đang chạy: nhún nhẹ theo nhịp
    for (const k of ["press", "assemble"] as FamKey[]) {
      const m = refs.current[k];
      if (!m || !f) continue;
      lists[k].forEach((e, i) => {
        const ix = live.entIx.get(e.id);
        const working = ix !== undefined && f.ents[ix + 1] === 1;
        place(m, e, i, working && !calm ? 1 + 0.045 * Math.sin(t * (k === "press" ? 11 : 7) + e.id) : 1);
      });
      m.instanceMatrix.needsUpdate = true;
    }
    const lm = lampRef.current;
    if (!lm) return;
    lamps.forEach((e, i) => {
      const ix = f ? live.entIx.get(e.id) : undefined;
      const st2 = ix !== undefined && f ? f.ents[ix + 1] : 0;
      const pulse = st2 === 2 && !calm ? 0.75 + 0.25 * Math.sin(t * 8) : 1;
      tmpP.set(wx(e.x + 0.5), e.kind === KIND.SOURCE ? (e.p0 === ITEM.SAND ? 1.2 : 1.05) : e.p0 === 1 ? 0.86 : 1.0, wz(e.y + 0.5));
      tmpM.compose(tmpP, tmpQ.identity(), tmpS.setScalar(st2 === 2 ? 1.25 : 1));
      tmpS.set(1, 1, 1);
      lm.setMatrixAt(i, tmpM);
      const c = LAMP_COL[st2] ?? LAMP_COL[0];
      lm.setColorAt(i, tmpCol.copy(c).multiplyScalar(1.6 * pulse));
    });
    lm.count = lamps.length;
    lm.instanceMatrix.needsUpdate = true;
    if (lm.instanceColor) lm.instanceColor.needsUpdate = true;
  });
  return (
    <group name="perf:machines">
      {FAMS.map((k) => (
        <instancedMesh key={`${k}${cap2(lists[k].length)}`} ref={(m) => void (refs.current[k] = m)} args={[geos[k], mat, cap2(lists[k].length)]} />
      ))}
      <instancedMesh key={`lamp${cap2(lamps.length)}`} ref={lampRef} args={[lampGeo, lampMat, cap2(lamps.length)]} frustumCulled={false} />
    </group>
  );
}
const tmpCol = new THREE.Color();

// ───────────── món hàng ─────────────

const ITEM_TYPES = [ITEM.CRATE, ITEM.SAND, ITEM.CORE, ITEM.FILTER];
function ItemLayer() {
  const geos = useMemo(() => ITEM_TYPES.map((t) => itemGeo(t)), []);
  const mat = useMemo(() => toonVC(), []);
  useEffect(
    () => () => {
      geos.forEach((g) => g.dispose());
      mat.dispose();
    },
    [geos, mat],
  );
  const [caps, setCaps] = useState([512, 512, 512, 512]);
  const refs = useRef<(THREE.InstancedMesh | null)[]>([]);
  const counts = useMemo(() => new Int32Array(5), []);
  useFrame(() => {
    const f = live.frame;
    counts.fill(0);
    const ms = refs.current;
    if (f) {
      const fast = f.speed > 2;
      const a = fast ? 1 : Math.min(1, Math.max(0, (performance.now() - live.frameAt) / live.tickDur));
      const it = f.items;
      const hw = live.W / 2;
      const hh = live.H / 2;
      let need = -1;
      for (let k = 0; k < f.n; k++) {
        const o = k * ITEM_STRIDE;
        const ti = it[o + 4] - 1;
        const m = ms[ti];
        if (!m) continue;
        const c = counts[ti];
        if (c >= caps[ti]) {
          need = ti;
          continue;
        }
        const x = it[o + 2] + (it[o] - it[o + 2]) * a - hw;
        const z = it[o + 3] + (it[o + 1] - it[o + 3]) * a - hh;
        const arr = m.instanceMatrix.array as Float32Array;
        arr[c * 16 + 12] = x;
        arr[c * 16 + 13] = 0.21;
        arr[c * 16 + 14] = z;
        counts[ti] = c + 1;
      }
      if (need >= 0) setCaps((cs) => cs.map((v, i) => (i === need ? v * 2 : v)));
    }
    ms.forEach((m, i) => {
      if (!m) return;
      m.count = counts[i];
      m.instanceMatrix.needsUpdate = true;
    });
  });
  return (
    <group name="perf:items">
      {ITEM_TYPES.map((t, i) => (
        <instancedMesh key={`${t}-${caps[i]}`} ref={(m) => void (refs.current[i] = m)} args={[geos[i], mat, caps[i]]} frustumCulled={false} />
      ))}
    </group>
  );
}

// ───────────── con trỏ xây (bóng ma, ô đang trỏ, chỗ nối) ─────────────

function BuildCursor() {
  const geoArrow = useMemo(() => {
    const sh = new THREE.Shape();
    sh.moveTo(0.36, 0);
    sh.lineTo(-0.1, 0.3);
    sh.lineTo(-0.1, 0.12);
    sh.lineTo(-0.4, 0.12);
    sh.lineTo(-0.4, -0.12);
    sh.lineTo(-0.1, -0.12);
    sh.lineTo(-0.1, -0.3);
    sh.closePath();
    return new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2).translate(0, 0.2, 0);
  }, []);
  const ghostMat = useMemo(() => new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.75, depthWrite: false, toneMapped: false }), []);
  const famGeos = useMemo(() => Object.fromEntries(FAMS.map((k) => [k, famGeo(k)])) as Record<FamKey, THREE.BufferGeometry>, []);
  const famMat = useMemo(() => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false }), []);
  const ringGeo = useMemo(() => new THREE.TorusGeometry(0.42, 0.05, 6, 28).rotateX(Math.PI / 2), []);
  const ringMat = useMemo(() => new THREE.MeshBasicMaterial({ color: "#7dffb2", toneMapped: false, transparent: true, opacity: 0.9 }), []);
  const sqGeo = useMemo(() => {
    const g = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.98, 0.02, 0.98));
    return g;
  }, []);
  const sqMat = useMemo(() => new THREE.LineBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.9 }), []);
  const selMat = useMemo(() => new THREE.LineBasicMaterial({ color: "#ffd27a" }), []);
  useEffect(
    () => () => {
      [geoArrow, ringGeo, sqGeo, ...Object.values(famGeos)].forEach((g) => g.dispose());
      [ghostMat, famMat, ringMat, sqMat, selMat].forEach((m) => m.dispose());
    },
    [geoArrow, ringGeo, sqGeo, famGeos, ghostMat, famMat, ringMat, sqMat, selMat],
  );
  const arrows = useRef<THREE.InstancedMesh>(null);
  const rings = useRef<THREE.InstancedMesh>(null);
  const famRef = useRef<THREE.Mesh>(null);
  const sq = useRef<THREE.LineSegments>(null);
  const sel = useRef<THREE.LineSegments>(null);
  const tap = useRef<THREE.Mesh>(null);
  useFrame((st) => {
    const s = useFactory.getState();
    const a = arrows.current;
    const r = rings.current;
    const fm = famRef.current;
    if (!a || !r || !fm || !sq.current || !sel.current || !tap.current) return;
    let na = 0;
    let nr = 0;
    const ring = (x: number, y: number, ok: boolean) => {
      if (nr >= 8) return;
      tmpM.makeTranslation(wx(x + 0.5), 0.06 + 0.02 * Math.sin(st.clock.elapsedTime * 6), wz(y + 0.5));
      r.setMatrixAt(nr, tmpM);
      r.setColorAt(nr, tmpCol.set(ok ? "#7dffb2" : "#ff7a7a"));
      nr++;
    };
    const arrow = (x: number, y: number, dir: number, ok: boolean, col?: string) => {
      if (na >= 128) return;
      tmpQ.setFromAxisAngle(Y, yawOf(dir));
      tmpP.set(wx(x + 0.5), 0, wz(y + 0.5));
      tmpM.compose(tmpP, tmpQ, tmpS);
      a.setMatrixAt(na, tmpM);
      a.setColorAt(na, tmpCol.set(col ?? (ok ? "#8dffb9" : "#ff6b6b")));
      na++;
    };
    fm.visible = false;
    const h = cursor.hover;
    const showHover = !!h && (cursor.over || cursor.pressing) && !transitBusy();
    if (cursor.path) {
      for (const p of cursor.path) arrow(p.x, p.y, p.dir, cellOk(p.x, p.y, true));
      const last = cursor.path[cursor.path.length - 1];
      const first = cursor.path[0];
      const nx = last.x + DX[last.dir];
      const ny = last.y + DY[last.dir];
      if (live.grid.has(ny * live.W + nx)) ring(nx, ny, accepts(nx, ny, last.dir));
      for (let d = 0; d < 4; d++) {
        const n = live.grid.get((first.y - DY[d]) * live.W + (first.x - DX[d]));
        if (n && n.kind !== KIND.BELT && feeds(n, first.x, first.y) && d !== opposite(first.dir)) ring(n.x, n.y, true);
      }
    } else if (cursor.removing) {
      for (const p of cursor.removing) {
        const e = live.grid.get(p.y * live.W + p.x);
        if (e) arrow(p.x, p.y, e.dir, false, e.locked ? "#8a8fa3" : "#ff5d5d");
      }
    } else if (showHover && h && s.tool !== "view" && s.tool !== "remove") {
      const ok = cellOk(h.x, h.y, s.tool === "belt");
      if (s.tool === "belt") arrow(h.x, h.y, s.dir, ok);
      else {
        const fam: FamKey = s.tool === "split" ? "split" : s.tool === "chest" ? "chest" : s.tool === "press" ? "press" : "assemble";
        fm.geometry = famGeos[fam];
        fm.position.set(wx(h.x + 0.5), 0.02, wz(h.y + 0.5));
        fm.rotation.y = yawOf(s.dir);
        fm.visible = ok;
        if (!ok) arrow(h.x, h.y, s.dir, false);
        // đầu ra: nối được với công trình phía trước?
        const outs = s.tool === "split" ? [(s.dir + 3) & 3, s.dir, (s.dir + 1) & 3] : [s.dir];
        for (const d of outs) {
          const nx = h.x + DX[d];
          const ny = h.y + DY[d];
          if (live.grid.has(ny * live.W + nx)) ring(nx, ny, accepts(nx, ny, d));
        }
      }
      // đầu vào đang trỏ vào ô này
      for (let d = 0; d < 4; d++) {
        const n = live.grid.get((h.y - DY[d]) * live.W + (h.x - DX[d]));
        if (n && feeds(n, h.x, h.y) && n.kind !== KIND.BELT) ring(n.x, n.y, true);
      }
    }
    a.count = na;
    r.count = nr;
    a.instanceMatrix.needsUpdate = true;
    r.instanceMatrix.needsUpdate = true;
    if (a.instanceColor) a.instanceColor.needsUpdate = true;
    if (r.instanceColor) r.instanceColor.needsUpdate = true;
    sq.current.visible = showHover;
    if (h) sq.current.position.set(wx(h.x + 0.5), 0.03, wz(h.y + 0.5));
    const se = s.selected !== null ? live.byId.get(s.selected) : null;
    sel.current.visible = !!se;
    if (se) {
      sel.current.position.set(wx(se.x + 0.5), 0.05, wz(se.y + 0.5));
      sel.current.scale.setScalar(1.08 + 0.04 * Math.sin(st.clock.elapsedTime * 5));
    }
    tap.current.visible = !!s.tapStart;
    if (s.tapStart) tap.current.position.set(wx(s.tapStart.x + 0.5), 0.08, wz(s.tapStart.y + 0.5));
  });
  return (
    <group>
      <instancedMesh ref={arrows} args={[geoArrow, ghostMat, 128]} frustumCulled={false} renderOrder={5} />
      <instancedMesh ref={rings} args={[ringGeo, ringMat, 8]} frustumCulled={false} renderOrder={6} />
      <mesh ref={famRef} material={famMat} renderOrder={4} />
      <lineSegments ref={sq} geometry={sqGeo} material={sqMat} />
      <lineSegments ref={sel} geometry={sqGeo} material={selMat} />
      <mesh ref={tap} geometry={ringGeo} material={ringMat} />
    </group>
  );
}

// ───────────── nhãn trong thế giới ─────────────

function WorldLabels() {
  const lang = useWorld((s) => s.lang);
  const statsAt = useFactory((s) => s.statsAt);
  const overlay = useFactory((s) => s.overlay);
  const rev = useFactory((s) => s.rev);
  const vi = lang === "vi";
  const fmt = (v: number) => (vi ? (Math.round(v * 10) / 10).toString().replace(".", ",") : (Math.round(v * 10) / 10).toString());
  const sinks = useMemo(() => {
    const out: { e: MirrorEnt; text: string }[] = [];
    const st = live.stats;
    let nSink = 0;
    for (const e of live.grid.values()) if (e.kind === KIND.SINK) nSink++;
    // bố cục lớn (thử tải): không gắn nhãn cho từng bến (nhãn DOM tốn CPU)
    if (nSink > 12) return out;
    for (const e of live.grid.values()) {
      if (e.kind !== KIND.SINK) continue;
      let rate = 0;
      let total = 0;
      if (st)
        for (let i = 0; i < st.sinks.length; i += 5)
          if (st.sinks[i] === e.id) {
            total = st.sinks[i + 2];
            rate = st.sinks[i + 3];
          }
      const name = `${vi ? "Bến" : "Dock"} ${"ABCD"[e.p1] ?? ""}`.trim();
      out.push({ e, text: `${name} · ${fmt(rate)}/${vi ? "ph" : "min"} · ${total}` });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statsAt, rev, vi]);
  const flows = useMemo(() => {
    if (!overlay || !live.layout || !live.stats) return [];
    const L = live.layout;
    const st = live.stats;
    const out: { k: string; x: number; z: number; text: string }[] = [];
    for (let s = 0; s < L.segN && out.length < 48; s++) {
      if (L.segTiles[s] < 2 || s * 3 >= st.segs.length) continue;
      const rate = st.segs[s * 3];
      const state = st.segs[s * 3 + 1];
      if (state === 0 && rate < 0.05) continue;
      const c = L.segMid[s];
      out.push({ k: `s${s}`, x: (c % L.W) + 0.5, z: Math.floor(c / L.W) + 0.5, text: `${state === 2 ? "⚠ " : ""}${fmt(rate)}/${vi ? "ph" : "min"}` });
    }
    for (let i = 0; i < st.util.length && out.length < 64; i += 2) {
      const e = live.byId.get(st.util[i]);
      if (e) out.push({ k: `m${e.id}`, x: e.x + 0.5, z: e.y + 0.5, text: `${Math.round(st.util[i + 1] * 100)}%` });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overlay, statsAt, rev, vi]);
  return (
    <group>
      {sinks.map(({ e, text }) => (
        <Label3D key={`k${e.id}`} text={text} position={[wx(e.x + 0.5), 1.65, wz(e.y + 0.5)]} variant="small" maxDist={200} />
      ))}
      {flows.map((f) => (
        <Label3D key={f.k} text={f.text} position={[wx(f.x), 0.75, wz(f.z)]} variant="small" scale={0.9} maxDist={200} />
      ))}
    </group>
  );
}

// ───────────── máy quay ─────────────

const PITCH = 0.98;
const FOV_T = Math.tan(THREE.MathUtils.degToRad(22.5));
/** trạng thái máy quay (tâm nhìn tx, tz; khoảng cách; góc xoay) */
export const cam = { tx: 0, tz: 0, dist: 20, yaw: 0, fit: 20, W: 0, H: 0, portrait: false, cur: null as null | { p: THREE.Vector3; l: THREE.Vector3 }, obj: null as THREE.Camera | null };

/** chỗ HUD che (px) — máy quay chừa ra */
function insets(w: number, h: number) {
  if (w < 640 && h > w) return { top: 110, bottom: 150 };
  if (h < 500) return { top: 56, bottom: 70 };
  return { top: 80, bottom: 96 };
}

function CameraRig() {
  const { camera, size } = useThree();
  const rev = useFactory((s) => s.rev);
  useEffect(() => {
    cam.obj = camera;
    return () => void (cam.obj = null);
  }, [camera]);
  useEffect(() => {
    const portrait = size.width / size.height < 0.85;
    const W = live.W;
    const H = live.H;
    const span = portrait ? H : W;
    const depth = portrait ? W : H;
    const ins = insets(size.width, size.height);
    const effH = Math.max(120, size.height - ins.top - ins.bottom);
    const aspect = size.width / size.height;
    const pad = 3.2;
    const visH = Math.max((depth + pad) * Math.sin(PITCH) * (size.height / effH), ((span + pad) / aspect) * 1.02);
    const fit = visH / (2 * FOV_T) + 1;
    const resized = cam.W !== W || cam.H !== H || cam.portrait !== portrait;
    cam.fit = fit;
    cam.portrait = portrait;
    if (resized) {
      cam.W = W;
      cam.H = H;
      cam.dist = fit;
      cam.yaw = portrait ? Math.PI / 2 : 0;
      // dời tâm để vùng không bị HUD che nằm giữa
      const shift = ((ins.bottom - ins.top) / 2 / size.height) * visH;
      cam.tx = portrait ? shift * 0.9 : 0;
      cam.tz = portrait ? 0 : shift * 0.9;
      cam.cur = null;
    }
  }, [rev, size.width, size.height]);
  useFrame((_, dt) => {
    // phím / cần trái: di chuyển tâm nhìn theo hướng màn hình
    const inp = useWorld.getState().input;
    if ((inp.x || inp.y) && !transitBusy()) {
      const sp = cam.dist * 0.9 * dt;
      const fx = -Math.sin(cam.yaw);
      const fz = -Math.cos(cam.yaw);
      const rx = Math.cos(cam.yaw);
      const rz = -Math.sin(cam.yaw);
      cam.tx += (rx * inp.x + fx * inp.y) * sp;
      cam.tz += (rz * inp.x + fz * inp.y) * sp;
    }
    clampCam();
    const h = cam.dist * Math.cos(PITCH);
    const p = new THREE.Vector3(cam.tx + Math.sin(cam.yaw) * h, cam.dist * Math.sin(PITCH), cam.tz + Math.cos(cam.yaw) * h);
    const l = new THREE.Vector3(cam.tx, 0, cam.tz);
    if (!cam.cur) cam.cur = { p, l };
    else {
      const k = fxReducedMotion() ? 1 : 1 - Math.exp(-dt * 14);
      cam.cur.p.lerp(p, k);
      cam.cur.l.lerp(l, k);
    }
    camera.position.copy(cam.cur.p);
    camera.lookAt(cam.cur.l);
  });
  return null;
}
function clampCam() {
  const mx = live.W / 2 + 3;
  const mz = live.H / 2 + 3;
  cam.tx = Math.max(-mx, Math.min(mx, cam.tx));
  cam.tz = Math.max(-mz, Math.min(mz, cam.tz));
  cam.dist = Math.max(Math.min(6, cam.fit * 0.5), Math.min(cam.fit * 1.8, cam.dist));
}

// ───────────── điều khiển xây ─────────────

const ray = new THREE.Raycaster();
const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const hitV = new THREE.Vector3();

function InputController() {
  const { camera, gl } = useThree();
  useEffect(() => {
    const el = gl.domElement;
    const toNdc = (cx: number, cy: number) => {
      const r = el.getBoundingClientRect();
      return new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    };
    const groundAt = (cx: number, cy: number): THREE.Vector3 | null => {
      ray.setFromCamera(toNdc(cx, cy), camera);
      return ray.ray.intersectPlane(ground, hitV) ? hitV.clone() : null;
    };
    const cellAt = (cx: number, cy: number) => {
      const g = groundAt(cx, cy);
      if (!g) return null;
      return { x: Math.floor(g.x + live.W / 2), y: Math.floor(g.z + live.H / 2) };
    };
    const inGrid = (c: { x: number; y: number } | null) => !!c && c.x >= 0 && c.y >= 0 && c.x < live.W && c.y < live.H;
    type P = { x: number; y: number; sx: number; sy: number; btn: number; touch: boolean };
    const pts = new Map<number, P>();
    let mode: "none" | "belt" | "place" | "remove" | "view" | "pan" | "pinch" = "none";
    let start: { x: number; y: number } | null = null;
    let moved = false;
    let anchor: THREE.Vector3 | null = null;
    let pinch: { d: number; dist: number; mid: THREE.Vector3 | null } | null = null;
    const mid = () => {
      const a = [...pts.values()];
      return { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2, d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) };
    };
    const cancelBuild = () => {
      cursor.path = null;
      cursor.removing = null;
      mode = "none";
    };
    const down = (e: PointerEvent) => {
      if (transitBusy() || useWorld.getState().overlay) return;
      el.setPointerCapture?.(e.pointerId);
      const touch = e.pointerType === "touch";
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, btn: e.button, touch });
      moved = false;
      if (pts.size === 2) {
        cancelBuild();
        const m = mid();
        mode = "pinch";
        pinch = { d: m.d, dist: cam.dist, mid: groundAt(m.x, m.y) };
        return;
      }
      if (pts.size > 2) return;
      cursor.pressing = true;
      const c = cellAt(e.clientX, e.clientY);
      cursor.hover = c;
      if (e.button === 1 || e.button === 2) {
        mode = "pan";
        anchor = groundAt(e.clientX, e.clientY);
        start = c;
        return;
      }
      const s = useFactory.getState();
      start = c;
      if (s.phase === "measure") {
        mode = "view";
        anchor = groundAt(e.clientX, e.clientY);
        return;
      }
      if (s.tool === "belt" && inGrid(c)) {
        mode = "belt";
        cursor.path = beltPath(c!.x, c!.y, c!.x, c!.y, s.dir);
      } else if (s.tool === "remove" && inGrid(c)) {
        mode = "remove";
        cursor.removing = [c!];
      } else if (s.tool !== "view" && s.tool !== "remove" && s.tool !== "belt" && inGrid(c)) {
        mode = "place";
      } else {
        mode = "view";
        anchor = groundAt(e.clientX, e.clientY);
      }
    };
    const move = (e: PointerEvent) => {
      const p = pts.get(e.pointerId);
      if (p) {
        p.x = e.clientX;
        p.y = e.clientY;
        if (Math.hypot(p.x - p.sx, p.y - p.sy) > (p.touch ? 10 : 5)) moved = true;
      }
      if (e.pointerType !== "touch") cursor.over = true;
      if (mode === "pinch" && pts.size === 2 && pinch) {
        const m = mid();
        cam.dist = pinch.dist * (pinch.d / Math.max(20, m.d));
        clampCam();
        const g = groundAt(m.x, m.y);
        if (g && pinch.mid) {
          cam.tx += pinch.mid.x - g.x;
          cam.tz += pinch.mid.z - g.z;
          snapCam();
        }
        return;
      }
      const c = cellAt(e.clientX, e.clientY);
      if (!p) {
        cursor.hover = c;
        return;
      }
      cursor.hover = c;
      if ((mode === "pan" || mode === "view") && anchor && moved) {
        const g = groundAt(e.clientX, e.clientY);
        if (g) {
          cam.tx += anchor.x - g.x;
          cam.tz += anchor.z - g.z;
          snapCam();
        }
        return;
      }
      if (mode === "belt" && start && c) {
        const s = useFactory.getState();
        const cx = Math.max(0, Math.min(live.W - 1, c.x));
        const cy = Math.max(0, Math.min(live.H - 1, c.y));
        cursor.path = beltPath(start.x, start.y, cx, cy, s.dir);
      } else if (mode === "remove" && c && inGrid(c) && cursor.removing && !cursor.removing.some((q) => q.x === c.x && q.y === c.y)) {
        cursor.removing.push(c);
      }
    };
    const up = (e: PointerEvent) => {
      const p = pts.get(e.pointerId);
      pts.delete(e.pointerId);
      el.releasePointerCapture?.(e.pointerId);
      if (mode === "pinch") {
        if (pts.size === 0) mode = "none";
        return;
      }
      if (!p) return;
      cursor.pressing = false;
      const c = cellAt(e.clientX, e.clientY);
      const s = useFactory.getState();
      if (mode === "pan") {
        // chuột phải không kéo = gỡ
        if (!moved && p.btn === 2 && inGrid(c) && s.phase !== "measure") removeAt([c!]);
      } else if (mode === "belt" && cursor.path) {
        const path = cursor.path;
        if (!moved && p.touch) {
          // chạm–chạm: lần đầu đặt điểm đầu, lần hai nối tới
          const t0 = s.tapStart;
          if (t0 && (t0.x !== path[0].x || t0.y !== path[0].y)) {
            commitBelt(beltPath(t0.x, t0.y, path[0].x, path[0].y, s.dir));
            useFactory.setState({ tapStart: null });
          } else if (t0) {
            commitBelt(path);
            useFactory.setState({ tapStart: null });
          } else useFactory.setState({ tapStart: { x: path[0].x, y: path[0].y } });
        } else commitBelt(path);
      } else if (mode === "remove" && cursor.removing) {
        removeAt(cursor.removing);
      } else if (mode === "place" && !moved && inGrid(c) && start && c!.x === start.x && c!.y === start.y) {
        placeAt(c!.x, c!.y);
      } else if (mode === "view" && !moved) {
        const ent = inGrid(c) ? live.grid.get(c!.y * live.W + c!.x) : undefined;
        useFactory.setState({ selected: ent && ent.id >= 0 ? ent.id : null });
      }
      cancelBuild();
      if (pts.size === 0) start = null;
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (transitBusy()) return;
      const before = groundAt(e.clientX, e.clientY);
      cam.dist *= Math.exp(e.deltaY * 0.0012);
      clampCam();
      snapCam();
      // phóng quanh điểm dưới con trỏ
      const after = groundAt(e.clientX, e.clientY);
      if (before && after) {
        cam.tx += before.x - after.x;
        cam.tz += before.z - after.z;
        snapCam();
      }
    };
    const leave = () => {
      cursor.over = false;
    };
    const menu = (e: Event) => e.preventDefault();
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    el.addEventListener("pointerleave", leave);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("contextmenu", menu);
    return () => {
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      el.removeEventListener("pointerleave", leave);
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("contextmenu", menu);
      cancelBuild();
    };
  }, [camera, gl]);
  // tay cầm: con trỏ = tâm màn hình
  useFrame(() => {
    if (lastDevice() !== "pad") return;
    ray.setFromCamera(new THREE.Vector2(0, 0), camera);
    if (ray.ray.intersectPlane(ground, hitV)) {
      cursor.hover = { x: Math.floor(hitV.x + live.W / 2), y: Math.floor(hitV.z + live.H / 2) };
      cursor.over = true;
    }
  });
  return null;
}
/** áp vị trí máy quay ngay (kéo / chụm không trễ) */
function snapCam() {
  clampCam();
  if (!cam.cur) return;
  const h = cam.dist * Math.cos(PITCH);
  cam.cur.p.set(cam.tx + Math.sin(cam.yaw) * h, cam.dist * Math.sin(PITCH), cam.tz + Math.cos(cam.yaw) * h);
  cam.cur.l.set(cam.tx, 0, cam.tz);
  const o = cam.obj;
  if (o) {
    o.position.copy(cam.cur.p);
    o.lookAt(cam.cur.l);
    o.updateMatrixWorld();
  }
}

/** gửi đường băng (bỏ ô không đặt được) */
export function commitBelt(path: { x: number; y: number; dir: Dir }[]) {
  const ok = path.filter((p) => cellOk(p.x, p.y, true));
  if (!ok.length) return;
  issue(ok.map((p) => ({ k: "place" as const, x: p.x, y: p.y, kind: KIND.BELT, dir: p.dir })));
  useFactory.setState({ dir: path[path.length - 1].dir });
}

/** hành động của tay cầm / phím Space ở ô đang trỏ */
export function actAtCursor() {
  const h = cursor.hover;
  const s = useFactory.getState();
  if (!h || h.x < 0 || h.y < 0 || h.x >= live.W || h.y >= live.H) return;
  if (s.tool === "belt") commitBelt([{ x: h.x, y: h.y, dir: s.dir }]);
  else if (s.tool === "remove") removeAt([h]);
  else if (s.tool === "view") {
    const e = live.grid.get(h.y * live.W + h.x);
    useFactory.setState({ selected: e && e.id >= 0 ? e.id : null });
  } else placeAt(h.x, h.y);
}
/** R: xoay hướng đặt; công cụ Xem → xoay công trình đang trỏ / đang chọn */
export function rotateKey() {
  const s = useFactory.getState();
  if (s.tool === "view") {
    const se = s.selected !== null ? live.byId.get(s.selected) : null;
    const h = cursor.hover;
    if (se && rotateAt(se.x, se.y)) return;
    if (h && rotateAt(h.x, h.y)) return;
  }
  useFactory.setState({ dir: ((s.dir + 1) & 3) as Dir });
}

// ───────────── DEV ─────────────

function DevHooks() {
  const { camera, size } = useThree();
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    const w = window as unknown as Record<string, unknown>;
    /** ô lưới → điểm ảnh trên màn (script kiểm thử trình duyệt) */
    w.__factoryScreen = (x: number, y: number) => {
      const v = new THREE.Vector3(wx(x + 0.5), 0.1, wz(y + 0.5)).project(camera);
      return [Math.round(((v.x + 1) / 2) * size.width), Math.round(((1 - v.y) / 2) * size.height)];
    };
    w.__factoryCam = cam;
  }, [camera, size]);
  return null;
}
