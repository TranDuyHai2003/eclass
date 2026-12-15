"use client";
/**
 * Đồ hoạ đợt 3 (tham khảo cách các game thủ thành / diorama làm cảnh): đảo nổi mép bo cong, vách đất – đá nhiều tầng,
 * chóp đá treo bên dưới; cỏ 3D + hoa đung đưa theo gió; hạt bay (phấn hoa / bụi sương / tàn lửa); chim lượn;
 * đảo nhỏ xa xa ở nền; đá bay quanh đảo. Chỉ là phần vẽ — không ảnh hưởng luật chơi.
 */
import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { distanceToRoad, pathTable, pointAt, type MapDef } from "@/lib/phao-dai/map";
import { createRng } from "@/lib/world/rng";
import { insideIsland, islandOutline, islandShape, type IslandShape, type OutlinePoint } from "./island-shape";
import { castleSpot, PONDS, pondDistance } from "./decor";
import { burntTree, puffTree } from "./scenery-models";
import { WIND } from "./wind";
import { GROUND_PAD, groundTexture, softTexture } from "./textures";

// ───────────── Dựng hình đảo ─────────────

interface Level {
  y: number;
  /** Thụt vào (đơn vị thế giới, âm = lồi ra) theo pháp tuyến mép */
  inset?: number;
  /** Hoặc co về tâm theo tỉ lệ (phần chóp bên dưới) */
  scale?: number;
  color: THREE.Color;
  /** Độ xô lệch ngẫu nhiên của đỉnh (đá lởm chởm) */
  jitter: number;
}

/** Vách + đáy đảo: các vòng đỉnh theo tầng nối bằng dải tam giác, khép bằng một chóp nhọn */
function cliffGeometry(outline: OutlinePoint[], levels: Level[], tip: THREE.Vector3, seed: number) {
  const r = createRng(seed);
  const N = outline.length;
  const pos: number[] = [];
  const col: number[] = [];
  const lobe = [r.next() * 6.3, r.next() * 6.3];
  levels.forEach((L, k) => {
    for (let i = 0; i < N; i++) {
      const p = outline[i];
      const a = (i / N) * Math.PI * 2;
      let x: number;
      let z: number;
      if (L.scale != null) {
        const g = 1 + 0.16 * Math.sin(a * 3 + lobe[0]) + 0.08 * Math.sin(a * 7 + lobe[1]);
        x = p.x * L.scale * g;
        z = p.z * L.scale * g;
      } else {
        x = p.x - p.nx * (L.inset ?? 0);
        z = p.z - p.nz * (L.inset ?? 0);
      }
      let y = L.y;
      if (k > 0 && L.jitter > 0) {
        x += (r.next() - 0.5) * L.jitter;
        z += (r.next() - 0.5) * L.jitter;
        y += (r.next() - 0.5) * L.jitter * 0.6;
      }
      pos.push(x, y, z);
      // vệt màu sáng / tối xen kẽ cho đá có thớ
      const v = 0.92 + r.next() * 0.14;
      col.push(L.color.r * v, L.color.g * v, L.color.b * v);
    }
  });
  const tipIndex = levels.length * N;
  pos.push(tip.x, tip.y, tip.z);
  const last = levels[levels.length - 1].color;
  col.push(last.r * 0.8, last.g * 0.8, last.b * 0.8);

  // chiều quấn tam giác: kiểm tra một mặt, mặt phải hướng ra ngoài
  const v = (i: number) => new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  const n0 = new THREE.Vector3().crossVectors(v(N).sub(v(0)), v(1).sub(v(0)));
  const flip = n0.x * outline[0].nx + n0.z * outline[0].nz < 0;
  const idx: number[] = [];
  const tri = (a: number, b: number, c: number) => (flip ? idx.push(a, c, b) : idx.push(a, b, c));
  for (let k = 0; k < levels.length - 1; k++) {
    for (let i = 0; i < N; i++) {
      const a = k * N + i;
      const b = k * N + ((i + 1) % N);
      const c = (k + 1) * N + i;
      const d = (k + 1) * N + ((i + 1) % N);
      tri(a, c, b);
      tri(b, c, d);
    }
  }
  const lk = (levels.length - 1) * N;
  for (let i = 0; i < N; i++) tri(lk + i, tipIndex, lk + ((i + 1) % N));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/** Mặt đảo theo viền (UV khớp texture nền W × D; phần mép ngoài vùng chơi lấy màu viền texture) */
function topGeometry(outline: OutlinePoint[], W: number, D: number, pad = 0) {
  const shape = new THREE.Shape(outline.map((p) => new THREE.Vector2(p.x, p.z)));
  const g = new THREE.ShapeGeometry(shape, 1);
  const p = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getY(i);
    p.setXYZ(i, x, 0, z);
    uv.setXY(i, (x + W / 2 + pad) / (W + 2 * pad), 1 - (z + D / 2 + pad) / (D + 2 * pad));
  }
  // mặt phải hướng lên
  const ix = g.index!;
  const a = new THREE.Vector3().fromBufferAttribute(p, ix.getX(0));
  const b = new THREE.Vector3().fromBufferAttribute(p, ix.getX(1));
  const c = new THREE.Vector3().fromBufferAttribute(p, ix.getX(2));
  if (new THREE.Vector3().crossVectors(b.sub(a), c.sub(a)).y < 0) {
    for (let i = 0; i < ix.count; i += 3) {
      const t = ix.getX(i + 1);
      ix.setX(i + 1, ix.getX(i + 2));
      ix.setX(i + 2, t);
    }
  }
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/** Bảng màu vách theo bản đồ: mép cỏ → đất → đá → đáy tối */
function cliffColors(map: MapDef) {
  const th = map.theme;
  const grass = new THREE.Color(th.grassDark);
  const dirt = new THREE.Color(th.cliff).offsetHSL(0, 0, 0.06);
  const rock = new THREE.Color(th.cliff).lerp(new THREE.Color(th.river ? "#3b3230" : "#8a8e99"), 0.45);
  return {
    grass,
    lip: grass.clone().multiplyScalar(0.82),
    dirt,
    dirtDark: new THREE.Color(th.cliff).multiplyScalar(0.85),
    rock,
    rockDark: rock.clone().multiplyScalar(0.72),
    deep: rock.clone().multiplyScalar(0.52),
  };
}

function islandLevels(c: ReturnType<typeof cliffColors>, k = 1): Level[] {
  return [
    { y: 0, inset: 0, color: c.grass, jitter: 0 },
    { y: -0.14 * k, inset: -0.12 * k, color: c.lip, jitter: 0.04 },
    { y: -0.36 * k, inset: 0.03 * k, color: c.dirt, jitter: 0.06 },
    { y: -0.95 * k, inset: 0.14 * k, color: c.dirtDark, jitter: 0.16 * k },
    { y: -1.05 * k, inset: 0.42 * k, color: c.rock, jitter: 0.1 * k },
    { y: -1.9 * k, inset: 0.55 * k, color: c.rock, jitter: 0.3 * k },
    { y: -2.05 * k, inset: 1.15 * k, color: c.rockDark, jitter: 0.2 * k },
    { y: -3.3 * k, scale: 0.7, color: c.rockDark, jitter: 0.5 * k },
    { y: -4.7 * k, scale: 0.46, color: c.deep, jitter: 0.5 * k },
    { y: -6.1 * k, scale: 0.24, color: c.deep, jitter: 0.4 * k },
  ];
}

/** Đảo chính: mặt vẽ tay + vách nhiều tầng + chóp đá + vài hòn đá bay quanh */
export function IslandBoard({ map, high }: { map: MapDef; high: boolean }) {
  const ground = useMemo(() => groundTexture(map, !high), [map, high]);
  const geos = useMemo(() => {
    const s = islandShape(map);
    const rv = map.theme.river;
    const pond = PONDS[map.id];
    // chỗ sông / suối đổ ra mép đảo giữ mép phẳng để thác dung nham áp sát vách
    const outline = islandOutline(s, high ? 220 : 140, 777 + map.id.length, 0.4, (x, z) => (!!rv && Math.abs(x - rv.x) < rv.width + 0.6) || (!!pond && z > 0 && Math.abs(x - pond.outX) < pond.width + 0.5));
    const c = cliffColors(map);
    return {
      top: topGeometry(outline, map.width, map.depth, GROUND_PAD),
      cliff: cliffGeometry(outline, islandLevels(c), new THREE.Vector3(1.2, -8.2, -0.6), 31 + map.id.length),
    };
  }, [map, high]);
  return (
    <group>
      <mesh geometry={geos.top} receiveShadow>
        <meshLambertMaterial map={ground} />
      </mesh>
      <mesh geometry={geos.cliff} receiveShadow castShadow={high}>
        <meshLambertMaterial vertexColors flatShading />
      </mesh>
      <FloatingRocks map={map} />
    </group>
  );
}

/** Mấy hòn đá nhỏ lơ lửng sát vách, nhấp nhô chậm */
function FloatingRocks({ map }: { map: MapDef }) {
  const c = useMemo(() => cliffColors(map), [map]);
  const rocks = useMemo(() => {
    const s = islandShape(map);
    const r = createRng(55 + map.id.length);
    return Array.from({ length: 6 }, (_, i) => {
      const a = (i / 6) * Math.PI * 2 + r.next() * 0.6;
      const k = 1.15 + r.next() * 0.12;
      return { x: Math.cos(a) * s.hw * k, z: Math.sin(a) * s.hd * k, y: -1.5 - r.next() * 2.5, s: 0.35 + r.next() * 0.5, ph: r.next() * 6.3 };
    });
  }, [map]);
  const geo = useMemo(
    () => tinted([[new THREE.DodecahedronGeometry(0.5, 0).scale(1, 1.5, 1).translate(0, -0.25, 0), c.rock], [new THREE.DodecahedronGeometry(0.5, 0).scale(1.05, 0.25, 1.05).translate(0, 0.2, 0), c.grass]]),
    [c],
  );
  const ref = useRef<THREE.InstancedMesh>(null);
  useFrame((st) => {
    const m = ref.current;
    if (!m) return;
    const t = st.clock.elapsedTime;
    rocks.forEach((it, i) => m.setMatrixAt(i, _m.compose(_p.set(it.x, it.y + Math.sin(t * 0.6 + it.ph) * 0.18, it.z), _q.setFromAxisAngle(_y, t * 0.1 + it.ph), _s.setScalar(it.s))));
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[geo, undefined, rocks.length]} frustumCulled={false}>
      <meshLambertMaterial vertexColors flatShading />
    </instancedMesh>
  );
}

/** Gộp vài hình, mỗi hình một màu (hoặc giữ màu theo đỉnh có sẵn, nhân thêm `color`) */
function tinted(parts: [THREE.BufferGeometry, THREE.Color][]) {
  const g = mergeGeometries(
    parts.map(([src, color]) => {
      const o = src.index ? src.toNonIndexed() : src.clone();
      const n = o.attributes.position.count;
      const old = o.attributes.color;
      const col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) col.set(old ? [old.getX(i) * color.r, old.getY(i) * color.g, old.getZ(i) * color.b] : [color.r, color.g, color.b], i * 3);
      const out = new THREE.BufferGeometry();
      out.setAttribute("position", o.attributes.position);
      out.setAttribute("color", new THREE.BufferAttribute(col, 3));
      out.computeVertexNormals();
      return out;
    }),
  );
  g.computeBoundingSphere();
  return g;
}

// ───────────── Đảo nhỏ xa xa ─────────────

/** Đảo nhỏ ở nền (nhạt dần về màu trời cho có chiều sâu), có cây, nhấp nhô chậm */
export function FarIslets({ map }: { map: MapDef }) {
  const lava = !!map.theme.river;
  const geo = useMemo(() => {
    const sky = new THREE.Color(map.theme.skyBottom);
    const fade = (col: THREE.Color, k: number) => col.clone().lerp(sky, k);
    const base = cliffColors(map);
    const tree = lava ? burntTree() : puffTree("#4f9a6a", "#b9e37a");
    const leaf = new THREE.Color(lava ? "#ffffff" : "#e6f0ff");
    const white = new THREE.Color("#ffffff");
    const spots = [
      { x: -21, y: -1.5, z: -12, s: 1, haze: 0.12 },
      { x: 20, y: 2.5, z: -14, s: 0.75, haze: 0.2 },
      { x: -19, y: -5, z: 10, s: 0.8, haze: 0.14 },
      { x: 23, y: -3.5, z: 9, s: 1.1, haze: 0.08 },
    ];
    return tinted(
      spots.flatMap((sp, i): [THREE.BufferGeometry, THREE.Color][] => {
        const s: IslandShape = { hw: 2.4 * sp.s, hd: 1.7 * sp.s, r: 1.3 * sp.s };
        const outline = islandOutline(s, 40, 900 + i, 0.3 * sp.s);
        const c = Object.fromEntries(Object.entries(base).map(([k, v]) => [k, fade(v, sp.haze)])) as typeof base;
        return [
          [topGeometry(outline, 1, 1).translate(sp.x, sp.y, sp.z), c.grass],
          [cliffGeometry(outline, islandLevels(c, 0.45 * sp.s), new THREE.Vector3(0, -3.6 * sp.s, 0), 70 + i).translate(sp.x, sp.y, sp.z), white],
          ...Array.from({ length: 2 + (i % 2) }, (_, k): [THREE.BufferGeometry, THREE.Color] => {
            const ts = (0.9 + (k % 2) * 0.35) * sp.s;
            return [tree.clone().scale(ts, ts, ts).translate(sp.x + (k - 0.8) * 1.1 * sp.s, sp.y, sp.z + ((k * 37) % 5) * 0.2 - 0.4), leaf];
          }),
        ];
      }),
    );
  }, [map, lava]);
  const ref = useRef<THREE.Mesh>(null);
  useFrame((st) => {
    if (ref.current) ref.current.position.y = Math.sin(st.clock.elapsedTime * 0.35) * 0.3;
  });
  return (
    <mesh ref={ref} geometry={geo}>
      <meshLambertMaterial vertexColors flatShading fog={false} />
    </mesh>
  );
}

// ───────────── Cỏ + hoa đung đưa ─────────────


/** Vật liệu có gió: đỉnh càng cao (theo y) càng lắc; hướng gió cố định trong thế giới */
function windMaterial(height: number, key: string, strength = 1) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uWind = WIND;
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nuniform float uWind;").replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float hh = clamp(position.y / ${height.toFixed(3)}, 0.0, 1.0);
        vec4 root = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float gust = sin(uWind * 1.5 + root.x * 0.42 + root.z * 0.27) * 0.5 + 0.5;
        vec3 wind = vec3(0.07 + 0.11 * gust, 0.0, 0.045 * sin(uWind * 2.6 + root.z * 1.3 + root.x));
        transformed += (inverse(mat3(instanceMatrix)) * wind) * hh * hh * ${strength.toFixed(2)};
      #endif`,
    );
  };
  m.customProgramCacheKey = () => `phao-dai-wind-${key}`;
  return m;
}

/** Một khóm cỏ: 3 lá tam giác xoè, mỗi lá hai mặt; pháp tuyến hướng lên để sáng đều như thảm cỏ */
function tuftGeometry(h: number) {
  const pos: number[] = [];
  const col: number[] = [];
  const base = 0.5;
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI + 0.3;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const w = 0.05;
    const lean = (k - 1) * 0.06;
    const tri = [
      [-w * ca, 0, -w * sa],
      [w * ca, 0, w * sa],
      [lean * -sa, h * (0.75 + k * 0.12), lean * ca],
    ];
    for (const order of [
      [0, 1, 2],
      [1, 0, 2],
    ]) {
      for (const j of order) {
        pos.push(...tri[j]);
        const t = j === 2 ? 1 : base;
        col.push(t, t, t);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(new Array(pos.length / 3).fill(0).flatMap(() => [0, 1, 0]), 3));
  return g;
}

/** Một bông hoa: cuống mảnh + đầu hoa 8 mặt */
function flowerGeometry(h: number) {
  const stem = new THREE.CylinderGeometry(0.008, 0.012, h, 3).toNonIndexed();
  stem.translate(0, h / 2, 0);
  const head = new THREE.OctahedronGeometry(0.065, 0).toNonIndexed();
  head.scale(1, 0.6, 1);
  head.translate(0, h, 0);
  const paint = (g: THREE.BufferGeometry, c: number[]) => g.setAttribute("color", new THREE.Float32BufferAttribute(new Array(g.attributes.position.count).fill(0).flatMap(() => c), 3));
  paint(stem, [0.25, 0.5, 0.22]);
  paint(head, [1, 1, 1]);
  const pos = [...stem.attributes.position.array, ...head.attributes.position.array];
  const col = [...stem.attributes.color.array, ...head.attributes.color.array];
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

interface Sprout {
  x: number;
  z: number;
  rot: number;
  s: number;
  color: THREE.Color;
}

/** Chỗ trống để mọc cỏ: trong đảo, tránh đường, bệ, lâu đài, cổng quái, sông */
function grassFree(map: MapDef, x: number, z: number, castle: { x: number; z: number }) {
  if (!insideIsland(map, x, z, 0.25)) return false;
  if (distanceToRoad(map, { x, z }) < 1.08) return false;
  if (map.pads.some((p) => Math.hypot(p.x - x, p.z - z) < 0.95)) return false;
  if (Math.hypot(map.core.x - x, map.core.z - z) < 1.3) return false;
  if (map.paths.some(([a]) => Math.hypot(a.x - x, a.z - z) < 1.6)) return false;
  if (Math.hypot(castle.x - x, castle.z - z) < 1.9) return false;
  const rv = map.theme.river;
  if (rv && Math.abs(x - rv.x) < rv.width / 2 + 0.55) return false;
  return pondDistance(map, x, z) > 0.12;
}

const H_GRASS = 0.34;
const H_FLOWER = 0.3;

/** Cỏ mọc thành khóm (dày ven đường, ven mép đảo) + hoa thành cụm 2–3 màu */
export function Grass({ map, high }: { map: MapDef; high: boolean }) {
  const lava = !!map.theme.river;
  const mist = map.theme.mist > 0;
  const tuft = useMemo(() => tuftGeometry(H_GRASS), []);
  const flower = useMemo(() => flowerGeometry(H_FLOWER), []);
  const tuftMat = useMemo(() => windMaterial(H_GRASS, "grass"), []);
  const flowerMat = useMemo(() => windMaterial(H_FLOWER, "flower"), []);
  const { tufts, flowers } = useMemo(() => {
    const r = createRng(4100 + map.id.length * 13);
    const castle = castleSpot(map);
    const s = islandShape(map);
    const g1 = new THREE.Color(map.theme.grass);
    const g2 = new THREE.Color(map.theme.grassDark);
    const dry = new THREE.Color("#b8a45a");
    const tufts: Sprout[] = [];
    const clusters = Math.round((lava ? 70 : 230) * (high ? 0.75 : 0.45));
    for (let c = 0, guard = 0; c < clusters && guard < 5000; guard++) {
      const cx = (r.next() * 2 - 1) * s.hw;
      const cz = (r.next() * 2 - 1) * s.hd;
      if (!grassFree(map, cx, cz, castle)) continue;
      c++;
      const n = 3 + Math.floor(r.next() * 6);
      for (let k = 0; k < n; k++) {
        const x = cx + (r.next() - 0.5) * 0.9;
        const z = cz + (r.next() - 0.5) * 0.9;
        if (!grassFree(map, x, z, castle)) continue;
        const col = g1.clone().lerp(g2, r.next());
        if (lava) col.lerp(dry, 0.55);
        col.multiplyScalar(1.05 + r.next() * 0.2);
        tufts.push({ x, z, rot: r.next() * Math.PI, s: 0.7 + r.next() * 0.7, color: col });
      }
    }
    // dải cỏ dày hai bên mép đường (làm mềm viền đường như tranh vẽ)
    for (const path of map.paths) {
      const road = pathTable(path);
      for (let d = 0; d < road.length; d += high ? 0.35 : 0.7) {
        const p = pointAt(road, d);
        for (const side of [-1, 1]) {
          if (r.next() < 0.35) continue;
          const off = (1.12 + r.next() * 0.25) * side;
          const x = p.x + Math.cos(p.angle) * off;
          const z = p.z - Math.sin(p.angle) * off;
          if (!grassFree(map, x, z, castle)) continue;
          const col = g2.clone().lerp(g1, r.next() * 0.6);
          if (lava) col.lerp(dry, 0.55);
          tufts.push({ x, z, rot: r.next() * Math.PI, s: 0.6 + r.next() * 0.5, color: col });
        }
      }
    }
    const flowers: Sprout[] = [];
    if (!lava) {
      const sets = mist
        ? [["#e8eef7", "#b9c8f0"], ["#ffffff", "#d6c8ff"]]
        : [
            ["#fff4c2", "#ffd84d"],
            ["#ffd1e3", "#ffffff"],
            ["#b8dcff", "#fff7e0"],
            ["#ffb8a8", "#ffe7a3"],
          ];
      const nClusters = Math.round((mist ? 14 : 30) * (high ? 1 : 0.5));
      for (let c = 0, guard = 0; c < nClusters && guard < 3000; guard++) {
        const cx = (r.next() * 2 - 1) * s.hw;
        const cz = (r.next() * 2 - 1) * s.hd;
        if (!grassFree(map, cx, cz, castle)) continue;
        c++;
        const set = r.pick(sets);
        const n = 4 + Math.floor(r.next() * 6);
        for (let k = 0; k < n; k++) {
          const x = cx + (r.next() - 0.5) * 0.8;
          const z = cz + (r.next() - 0.5) * 0.8;
          if (!grassFree(map, x, z, castle)) continue;
          flowers.push({ x, z, rot: r.next() * 6.3, s: 0.8 + r.next() * 0.5, color: new THREE.Color(r.pick(set)) });
        }
      }
    }
    return { tufts, flowers };
  }, [map, high, lava, mist]);
  useFrame((st) => {
    WIND.value = st.clock.elapsedTime;
  });
  return (
    <group>
      <SproutMesh geo={tuft} mat={tuftMat} items={tufts} />
      <SproutMesh geo={flower} mat={flowerMat} items={flowers} />
    </group>
  );
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _y = new THREE.Vector3(0, 1, 0);

function SproutMesh({ geo, mat, items }: { geo: THREE.BufferGeometry; mat: THREE.Material; items: Sprout[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    items.forEach((it, i) => {
      m.setMatrixAt(i, _m.compose(_p.set(it.x, 0, it.z), _q.setFromAxisAngle(_y, it.rot), _s.setScalar(it.s)));
      m.setColorAt(i, it.color);
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
  }, [items]);
  if (!items.length) return null;
  return <instancedMesh key={items.length} ref={ref} args={[geo, mat, items.length]} receiveShadow />;
}

// ───────────── Hạt bay + chim ─────────────

/** Hạt bay lơ lửng theo bản đồ: phấn hoa vàng (thung lũng), bụi sương (đèo sương), tàn lửa bốc lên (dung nham) */
export function Motes({ map, high }: { map: MapDef; high: boolean }) {
  const lava = !!map.theme.river;
  const mist = map.theme.mist > 0;
  const n = lava ? (high ? 60 : 24) : high ? 90 : 36;
  const seeds = useMemo(() => {
    const r = createRng(612 + map.id.length);
    const rv = map.theme.river;
    return Array.from({ length: n }, () => ({
      x: lava && rv && r.next() < 0.85 ? rv.x + (r.next() - 0.5) * 2.4 : (r.next() - 0.5) * map.width,
      z: (r.next() - 0.5) * map.depth,
      y: lava ? r.next() * 4 : 0.25 + r.next() * 1.4,
      ph: r.next() * 6.3,
      sp: 0.4 + r.next() * 0.6,
    }));
  }, [map, n, lava]);
  const positions = useMemo(() => new Float32Array(n * 3), [n]);
  const geo = useRef<THREE.BufferGeometry>(null);
  useFrame((st) => {
    const g = geo.current;
    if (!g) return;
    const arr = g.attributes.position.array as Float32Array;
    const t = st.clock.elapsedTime;
    seeds.forEach((s, i) => {
      if (lava) {
        const y = (s.y + t * s.sp * 0.9) % 4;
        arr[i * 3] = s.x + Math.sin(t * 1.3 + s.ph) * 0.25;
        arr[i * 3 + 1] = 0.1 + y;
        arr[i * 3 + 2] = s.z + Math.cos(t * 1.1 + s.ph) * 0.25;
      } else {
        arr[i * 3] = s.x + Math.sin(t * 0.3 * s.sp + s.ph) * 1.2;
        arr[i * 3 + 1] = s.y + Math.sin(t * 0.7 * s.sp + s.ph * 3) * 0.35;
        arr[i * 3 + 2] = s.z + Math.cos(t * 0.25 * s.sp + s.ph) * 1.2;
      }
    });
    g.attributes.position.needsUpdate = true;
  });
  const color = lava ? "#ffb347" : mist ? "#f2f6ff" : "#fff2b0";
  return (
    <points frustumCulled={false}>
      <bufferGeometry ref={geo}>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial map={softTexture()} color={color} size={6} sizeAttenuation={false} transparent opacity={lava ? 0.95 : mist ? 0.5 : 0.7} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
    </points>
  );
}

/** Đàn chim nhỏ lượn vòng trên cao (bản đồ dung nham thì là quạ đen) */
export function Birds({ map }: { map: MapDef }) {
  const lava = !!map.theme.river;
  const birds = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const flock = i < 4 ? 0 : 1;
        return { flock, off: (i % 4) * 0.55, side: (i % 2 ? 1 : -1) * (0.4 + (i % 3) * 0.3), ph: i * 1.3 };
      }),
    [],
  );
  const wing = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, -0.09, 0, 0, 0.09, 0.42, 0, 0.02], 3));
    g.computeVertexNormals();
    return g;
  }, []);
  const ref = useRef<THREE.InstancedMesh>(null);
  const body = useMemo(() => new THREE.Matrix4(), []);
  useFrame((st) => {
    const m = ref.current;
    if (!m) return;
    const t = st.clock.elapsedTime;
    birds.forEach((b, i) => {
      const R = b.flock ? 15 : 11;
      const a = t * (b.flock ? 0.09 : -0.12) + b.flock * 2.4 - b.off * 0.12;
      const y = (b.flock ? 7 : 5.5) + Math.sin(t * 0.8 + b.ph) * 0.3;
      body.compose(_p.set(Math.cos(a) * R * 1.3 + Math.cos(a) * b.side, y, Math.sin(a) * R * 0.85 + Math.sin(a) * b.side), _q.setFromAxisAngle(_y, -a + (b.flock ? 0 : Math.PI)), _s.setScalar(1));
      const flap = Math.sin(t * 9 + b.ph) * 0.55;
      m.setMatrixAt(i * 2, _m.makeRotationZ(flap).premultiply(body));
      m.setMatrixAt(i * 2 + 1, _m.makeRotationZ(Math.PI - flap).premultiply(body));
    });
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[wing, undefined, birds.length * 2]} frustumCulled={false}>
      <meshBasicMaterial color={lava ? "#5a3a44" : "#f4f7ff"} side={THREE.DoubleSide} />
    </instancedMesh>
  );
}
