"use client";
/**
 * Sự sống của cảnh, chỉ để ngắm: con vật hiền ngoài đồng (cừu / ốc nấm / thằn lằn lửa) đi vài bước rồi đứng gặm, và vật trôi trên trời xa
 * (khinh khí cầu / cá voi sương). Mỗi loại một lệnh vẽ, chỗ đứng cố định theo bản đồ, không bao giờ ra đường hay bệ.
 */
import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { MapDef } from "@/lib/phao-dai/map";
import { createRng } from "@/lib/world/rng";
import { lump } from "./batch";
import { glowMaterial } from "./creatures";
import { castleSpot, decorPlacements, SHADOW_R } from "./decor";
import { grassFree } from "./Island";
import { outlineMaterial, smoothNormals } from "./outline";
import { TURN } from "./turn";
import { WIND } from "./wind";

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, "YXZ");
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

type Part = [THREE.BufferGeometry, string, number];
const ball = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, detail = 1) => new THREE.IcosahedronGeometry(r, detail).scale(sx, sy, sz).translate(x, y, z);
const rod = (r0: number, r1: number, h: number, x: number, y: number, z: number, n = 5) => new THREE.CylinderGeometry(r0, r1, h, n).translate(x, y, z);

/** Cừu: mình bông, mặt sẫm, tai cụp. Mặt quay về +z, cao chừng 0,6 */
function sheep(): Part[] {
  const out: Part[] = [
    [ball(0.25, 0, 0.36, -0.02, 1, 0.9, 1.22), "#fff6e6", 0.12],
    [ball(0.15, 0.13, 0.46, 0.1), "#ffffff", 0.14],
    [ball(0.15, -0.13, 0.44, -0.12), "#ffffff", 0.14],
    [ball(0.14, 0.12, 0.42, -0.2, 1, 1, 1, 0), "#f4e8dc", 0.1],
    [ball(0.14, -0.1, 0.48, 0.14, 1, 1, 1, 0), "#f8eee2", 0.1],
    [ball(0.115, 0, 0.42, 0.34, 0.82, 1.05, 1.1), "#4a3a48", 0],
    [ball(0.11, 0, 0.54, 0.28, 1.1, 0.7, 0.9, 0), "#ffffff", 0.14],
    [ball(0.08, 0, 0.36, -0.36, 1, 1, 1, 0), "#ffffff", 0.14],
  ];
  for (const s of [1, -1]) {
    out.push([ball(0.055, s * 0.13, 0.46, 0.3, 1.6, 0.5, 0.8, 0), "#6a5260", 0]);
    for (const z of [0.16, -0.2]) out.push([rod(0.04, 0.035, 0.2, s * 0.12, 0.1, z), "#4a3a48", 0]);
  }
  return out;
}
/** Ốc nấm của rừng sương: vỏ là mũ nấm phát sáng, hai râu mắt */
function snail(): Part[] {
  const out: Part[] = [
    [ball(0.16, 0, 0.1, 0.04, 0.8, 0.6, 2), "#c9bfe6", 0.12],
    [ball(0.1, 0, 0.2, 0.32, 0.9, 1.15, 0.9), "#d9d0f2", 0.14],
    [new THREE.CylinderGeometry(0.06, 0.3, 0.24, 9).translate(0, 0.36, -0.08), "#7a4fd0", 0.18],
    [rod(0.29, 0.22, 0.07, 0, 0.215, -0.08, 9), "#efe6ff", 0.2],
  ];
  for (const s of [1, -1]) {
    out.push([rod(0.014, 0.018, 0.15, s * 0.05, 0.36, 0.36, 4), "#d9d0f2", 0.1], [ball(0.035, s * 0.05, 0.45, 0.36, 1, 1, 1, 0), "#8ffcf0", 0.8]);
    out.push([ball(0.05, s * 0.13, 0.4, 0.06, 1, 0.6, 1, 0), "#d6fff6", 0.75]);
  }
  out.push([ball(0.055, 0.02, 0.48, -0.1, 1, 0.5, 1, 0), "#d6fff6", 0.75]);
  return out;
}
/** Thằn lằn lửa: mình dẹt, đuôi cong, sống lưng than hồng */
function lizard(): Part[] {
  const out: Part[] = [
    [ball(0.15, 0, 0.13, 0, 1, 0.7, 1.9), "#5a3350", 0.04],
    [ball(0.12, 0, 0.17, 0.34, 1.05, 0.75, 1.2), "#7a4058", 0.06],
    [new THREE.ConeGeometry(0.085, 0.5, 6).rotateX(-Math.PI / 2).translate(0.03, 0.11, -0.46), "#5a3350", 0.04],
    [new THREE.ConeGeometry(0.06, 0.2, 5).translate(0.03, 0.2, -0.68), "#ff8a2a", 0.85],
  ];
  for (let i = 0; i < 4; i++) out.push([new THREE.ConeGeometry(0.05, 0.13 - i * 0.015, 4).translate(0, 0.27 - i * 0.012, 0.16 - i * 0.15), "#ff7a1e", 0.8]);
  for (const s of [1, -1]) {
    out.push([ball(0.03, s * 0.08, 0.24, 0.38, 1, 1, 1, 0), "#ffe27a", 0.9]);
    for (const z of [0.18, -0.16]) out.push([rod(0.035, 0.03, 0.2, s * 0.17, 0.07, z, 4).rotateY(0), "#7a4058", 0]);
  }
  return out;
}

interface Herd {
  make: () => Part[];
  count: number;
  size: number;
  /** Ô mỗi giây khi đi; nhấp nhô mỗi bước; uốn mình */
  speed: number;
  hop: number;
  wiggle: number;
}
const HERDS: Record<string, Herd> = {
  valley: { make: sheep, count: 6, size: 1, speed: 0.34, hop: 0.07, wiggle: 0 },
  duel: { make: sheep, count: 5, size: 1, speed: 0.34, hop: 0.07, wiggle: 0 },
  mist: { make: snail, count: 6, size: 1.05, speed: 0.09, hop: 0, wiggle: 0 },
  lava: { make: lizard, count: 6, size: 1.05, speed: 0.6, hop: 0, wiggle: 0.22 },
};
/** Mỗi chặng: đi tới điểm kế rồi nghỉ; cả vòng lặp sau bấy nhiêu giây */
const LEG = 9;

/** Bãi của từng con: ba điểm gần nhau đều đứng được (đoạn nối cũng không cắt đường) */
function pastures(map: MapDef, n: number) {
  const r = createRng(8800 + map.id.length * 31);
  const castle = castleSpot(map);
  const roots = [...decorPlacements(map)].flatMap(([k, l]) => l.map((d) => ({ x: d.x, z: d.z, r: SHADOW_R[k] * d.s + 0.42 })));
  const ok = (x: number, z: number) => Math.abs(z) < map.depth / 2 - 0.2 && grassFree(map, x, z, castle, 0.35) && !roots.some((q) => Math.hypot(q.x - x, q.z - z) < q.r);
  const out: { pts: { x: number; z: number }[]; ph: number; s: number }[] = [];
  for (let guard = 0; out.length < n && guard < 4000; guard++) {
    // ưu tiên nửa gần máy quay, chỗ đang trống
    const x = (r.next() - 0.5) * map.width;
    const z = (r.next() * 1.25 - 0.62) * map.depth;
    if (!ok(x, z) || out.some((o) => Math.hypot(o.pts[0].x - x, o.pts[0].z - z) < (out.length % 2 ? 0.8 : 3))) continue;
    const pts = [{ x, z }];
    for (let k = 0; pts.length < 3 && k < 60; k++) {
      const a = r.next() * 6.283;
      const [px, pz] = [x + Math.sin(a) * (0.5 + r.next() * 0.7), z + Math.cos(a) * (0.5 + r.next() * 0.7)];
      const q = pts[pts.length - 1];
      if (ok(px, pz) && ok((px + q.x) / 2, (pz + q.z) / 2)) pts.push({ x: px, z: pz });
    }
    if (pts.length === 3) out.push({ pts, ph: r.next() * LEG * 3, s: 0.85 + r.next() * 0.3 });
  }
  return out;
}

export function Critters({ map, high }: { map: MapDef; high: boolean }) {
  const herd = HERDS[map.id] ?? HERDS.valley;
  const [geo, edge] = useMemo(() => {
    const g = lump(herd.make());
    return [g, smoothNormals(g)];
  }, [herd]);
  const list = useMemo(() => pastures(map, high ? herd.count : Math.ceil(herd.count / 2)), [map, herd, high]);
  const body = useRef<THREE.InstancedMesh>(null);
  const line = useRef<THREE.InstancedMesh>(null);
  useFrame(({ clock }) => {
    const [b, l] = [body.current, line.current];
    if (!b || !l) return;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      const t = clock.elapsedTime + c.ph;
      const leg = Math.floor(t / LEG) % 3;
      const from = c.pts[leg];
      const to = c.pts[(leg + 1) % 3];
      const prev = c.pts[(leg + 2) % 3];
      const d = Math.hypot(to.x - from.x, to.z - from.z) || 1;
      const u = t % LEG;
      const k = Math.min(1, (u * herd.speed) / d);
      const going = k < 1;
      const was = Math.atan2(from.x - prev.x, from.z - prev.z);
      const now = Math.atan2(to.x - from.x, to.z - from.z);
      const yaw = was + Math.atan2(Math.sin(now - was), Math.cos(now - was)) * Math.min(1, u * 1.6);
      const step = u * 9;
      // đi: nhún từng bước; nghỉ: cúi đầu gặm, thở phập phồng
      const rest = going ? 0 : Math.min(1, (u - d / herd.speed) * 1.2);
      _e.set(herd.hop ? rest * (0.16 + 0.06 * Math.sin(u * 5)) : 0, yaw + (going ? Math.sin(step * 1.6) * herd.wiggle : 0), going && herd.hop ? Math.sin(step) * 0.06 : 0);
      const puff = 1 + Math.sin(t * 2.2) * 0.02;
      _m.compose(_p.set(from.x + (to.x - from.x) * k, going ? Math.abs(Math.sin(step)) * herd.hop : 0, from.z + (to.z - from.z) * k), _q.setFromEuler(_e), _s.set(puff, 2 - puff, puff).multiplyScalar(c.s * herd.size));
      b.setMatrixAt(i, _m);
      l.setMatrixAt(i, _m);
    }
    b.instanceMatrix.needsUpdate = l.instanceMatrix.needsUpdate = true;
  });
  if (!list.length) return null;
  return (
    <group>
      <instancedMesh key={`b${list.length}`} ref={body} args={[geo, glowMaterial(high), list.length]} frustumCulled={false} raycast={() => null} />
      <instancedMesh key={`l${list.length}`} ref={line} args={[edge, outlineMaterial(0.016), list.length]} frustumCulled={false} raycast={() => null} />
    </group>
  );
}

// ───────────── Vật trôi trên trời xa ─────────────

/** Tô màu theo từng đỉnh rồi bỏ uv */
function tint(g: THREE.BufferGeometry, paint: (x: number, y: number, z: number, c: THREE.Color) => void) {
  const o = g.index ? g.toNonIndexed() : g;
  o.deleteAttribute("uv");
  o.computeVertexNormals();
  const p = o.attributes.position;
  const col = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    paint(p.getX(i), p.getY(i), p.getZ(i), c);
    // nắng từ trái trước, gầm ngả tím: không cần tính đèn
    const n = o.attributes.normal;
    const lit = Math.max(0, -n.getX(i) * 0.45 + n.getY(i) * 0.6 + n.getZ(i) * 0.5);
    c.multiplyScalar(0.62 + lit * 0.5).toArray(col, i * 3);
  }
  o.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return o;
}
function join(parts: THREE.BufferGeometry[]) {
  const n = parts.reduce((s, g) => s + g.attributes.position.count, 0);
  const g = new THREE.BufferGeometry();
  for (const k of ["position", "color"]) {
    const a = new Float32Array(n * 3);
    let o = 0;
    for (const p of parts) {
      a.set(p.attributes[k].array as Float32Array, o);
      o += p.attributes[k].array.length;
    }
    g.setAttribute(k, new THREE.BufferAttribute(a, 3));
  }
  return g;
}

/** Khinh khí cầu sọc màu, giỏ mây */
function balloon() {
  const pts = [[0.16, -1.15], [0.3, -1], [0.72, -0.5], [0.98, 0.05], [0.96, 0.42], [0.68, 0.82], [0.3, 1.02], [0, 1.06]].map(([x, y]) => new THREE.Vector2(x, y));
  const stripes = ["#ff6b5e", "#fff3dc", "#ffc44a", "#fff3dc"].map((c) => new THREE.Color(c));
  const bag = new THREE.LatheGeometry(pts, 16).toNonIndexed();
  const p = bag.attributes.position;
  // mỗi múi một màu trọn vẹn: lấy góc giữa của tam giác
  const mid: number[] = [];
  for (let i = 0; i < p.count; i += 3) {
    const a = Math.atan2(p.getX(i) + p.getX(i + 1) + p.getX(i + 2), p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2));
    mid.push(...[0, 1, 2].map(() => Math.floor(((a + Math.PI) / (Math.PI * 2)) * 16) % 4));
  }
  let k = 0;
  return join([
    tint(bag, (_x, _y, _z, c) => void c.copy(stripes[mid[k++]])),
    tint(new THREE.CylinderGeometry(0.2, 0.15, 0.24, 8).translate(0, -1.62, 0), (_x, y, _z, c) => void c.set(y > -1.52 ? "#e0a860" : "#9a6234")),
    ...[0, 1, 2, 3].map((i) => tint(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 3).translate(0.16 * (i % 2 ? 1 : -1), -1.33, 0.1 * (i < 2 ? 1 : -1)), (_x, _y, _z, c) => void c.set("#6a4a3a"))),
  ]);
}
/** Cá voi sương: mình thuôn, bụng sáng, hai vây, đuôi chẻ. Đầu quay về +z */
function whale() {
  const body = [[0, -1.5], [0.07, -1.42], [0.13, -1.0], [0.3, -0.4], [0.45, 0.2], [0.47, 0.6], [0.36, 1.0], [0.18, 1.22], [0, 1.28]].map(([x, y]) => new THREE.Vector2(x, y));
  const skin = (_x: number, y: number, _z: number, c: THREE.Color) => void c.set(y < -0.12 ? "#f4fbff" : "#8fb4e0");
  const fin = (s: number, at: number[][]) => {
    const g = new THREE.BufferGeometry();
    const [a, b, d, e] = at.map(([x, y, z]) => [x * s, y, z]);
    g.setAttribute("position", new THREE.Float32BufferAttribute([a, b, d, a, d, e].flat(), 3));
    g.computeVertexNormals();
    return tint(g, (_x, _y, _z, c) => void c.set("#a9c9ee"));
  };
  return join([
    tint(new THREE.LatheGeometry(body, 10).rotateX(Math.PI / 2).scale(1, 0.82, 1), skin),
    ...[1, -1].flatMap((s) => [fin(s, [[0.36, -0.12, 0.55], [0.4, -0.14, 0.2], [1.0, -0.34, -0.28], [0.86, -0.28, 0.1]]), fin(s, [[0, 0.02, -1.38], [0.1, 0.02, -1.62], [0.62, 0.06, -1.95], [0.4, 0.06, -1.5]])]),
  ]);
}

/** Vật trên trời: lượn vòng rất rộng quanh cảnh, xoay góc nào cũng thường có một con trong khung */
export function SkyWonder({ map, az }: { map: MapDef; az: number }) {
  const mist = map.theme.mist > 0;
  const geo = useMemo(() => (mist ? whale() : balloon()), [mist]);
  const mat = useMemo(() => {
    const m = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false, toneMapped: false, transparent: mist, opacity: mist ? 0.72 : 1 });
    m.onBeforeCompile = (s) => {
      s.uniforms.uT = WIND;
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform float uT;");
      // cá voi quẫy: đuôi vẫy mạnh, đầu gần như yên; vây đập chậm
      if (mist) s.vertexShader = s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nfloat tail_ = clamp(0.8 - position.z, 0.0, 3.0);\ntransformed.y += sin(uT * 1.3 + position.z * 1.1) * 0.06 * tail_ * tail_ + sin(uT * 1.1) * 0.35 * max(0.0, abs(position.x) - 0.45);");
    };
    m.customProgramCacheKey = () => `phao-dai-wonder-${mist}`;
    return m;
  }, [mist]);
  const ref = useRef<THREE.InstancedMesh>(null);
  const items = useMemo(() => (mist ? [0.14, 2.3, 4.2] : [0.15, 0.7, 2.2, 4.1]).map((a, i) => ({ a, r: mist ? 34 : 33 + (i % 2) * 7, y: mist ? 3.6 : 3 + (i % 2) * 1.2, s: mist ? 2.3 : i % 2 ? 1.5 : 1.9 })), [mist]);
  useLayoutEffect(() => () => void geo.dispose(), [geo]);
  useLayoutEffect(() => () => void mat.dispose(), [mat]);
  useFrame(({ clock, camera }) => {
    const m = ref.current;
    if (!m) return;
    const t = clock.elapsedTime;
    items.forEach((it, i) => {
      // hướng −(sin, cos) là phía xa máy quay
      const sway = mist ? Math.sin(t * 0.045 + i * 2) * 0.42 : Math.sin(t * 0.03 + i * 1.7) * 0.08;
      const a = az + it.a + sway;
      const turn = Math.cos(t * (mist ? 0.045 : 0.03) + i * (mist ? 2 : 1.7));
      _p.set(-Math.sin(a) * it.r, it.y + Math.sin(t * 0.4 + i) * 0.35, -Math.cos(a) * it.r);
      // chân trời thật nằm thấp dần khi lùi ra xa: hạ theo đường nhìn cho vật luôn nằm trên bìa rừng
      _p.y += (camera.position.y - 1) * -Math.max(0, (it.r - 14) / (it.r + Math.hypot(camera.position.x, camera.position.z))) * 1.0;
      const far = -(_p.x * TURN.value.x + _p.z * TURN.value.y);
      _e.set(mist ? Math.sin(t * 0.4 + i) * 0.1 : 0, mist ? a + (turn > 0 ? -1.35 : 1.35) : t * 0.05 + i, mist ? 0 : Math.sin(t * 0.5 + i) * 0.04);
      m.setMatrixAt(i, _m.compose(_p, _q.setFromEuler(_e), _s.setScalar(it.s * Math.min(1, Math.max(0, (far - 6) / 8)))));
    });
    m.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={ref} args={[geo, mat, items.length]} frustumCulled={false} renderOrder={mist ? 3 : 0} raycast={() => null} />;
}
