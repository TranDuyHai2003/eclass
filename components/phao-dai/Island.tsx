"use client";
/** Cỏ và hoa đung đưa theo gió, hạt bay (phấn hoa / bụi sương / tàn lửa), chim lượn. Chỉ là phần vẽ, không ảnh hưởng luật chơi. */
import { useTexture } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { Suspense, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { distanceToRoad, type MapDef } from "@/lib/phao-dai/map";
import { createRng } from "@/lib/world/rng";
import { insideIsland, islandShape } from "./island-shape";
import { castleSpot, decorPlacements, pondDistance, SHADOW_R } from "./decor";
import { GROUND } from "./terrain";
import { CLOUD, CLOUD_GLSL, TURN } from "./turn";
import { WIND } from "./wind";
import { softTexture } from "./textures";

// ───────────── Cỏ + hoa đung đưa ─────────────

/**
 * Vật liệu có gió: đỉnh càng cao (theo y) càng lắc; gió thổi thành từng luồng chạy qua đồng cỏ, luồng tới đâu ngọn cỏ rạp và sáng tới đó.
 * Pháp tuyến dùng nguyên của lưới cho cả hai mặt lá: cỏ ăn sáng y như mặt đất dưới chân nên không lộ ra là tấm phẳng.
 */
function windMaterial(height: number, key: string, strength = 1) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uWind = WIND;
    shader.uniforms.uCloud = CLOUD;
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nuniform float uWind;\nvarying vec3 vBlade;").replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float hh = clamp(position.y / ${height.toFixed(3)}, 0.0, 1.0);
        vec4 root = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float gust = sin(uWind * 1.35 - root.x * 0.5 - root.z * 0.3 + sin(root.z * 0.35) * 1.1) * 0.5 + 0.5;
        gust *= gust;
        float flutter = sin(uWind * 4.2 + root.x * 2.3 + root.z * 1.7);
        vec3 wind = vec3(0.04 + 0.17 * gust + 0.018 * flutter, -0.05 * gust, 0.05 * gust + 0.03 * sin(uWind * 2.3 + root.z * 1.3 + root.x));
        transformed += (inverse(mat3(instanceMatrix)) * wind) * hh * hh * ${strength.toFixed(2)};
        vBlade = vec3(root.xz, gust * hh);
      #endif`,
    );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vBlade;\n${CLOUD_GLSL}`)
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= cloudShade(vBlade.xy) * (1.0 + 0.16 * vBlade.z);")
      .replace("#include <normal_fragment_begin>", "vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;");
  };
  m.customProgramCacheKey = () => `phao-dai-wind-${key}`;
  return m;
}

/** Một khóm cỏ: `blades` lá cong xoè ra, mỗi lá ba mặt. Màu đỉnh là hệ số nhân: gốc = đúng màu đất, ngọn sáng và ngả vàng */
function tuftGeometry(h: number, blades: number) {
  const r = createRng(31);
  const pos: number[] = [];
  const col: number[] = [];
  const ink = [[0.9, 0.92, 0.9], [1.2, 1.2, 1.02], [1.75, 1.62, 1.12]];
  for (let k = 0; k < blades; k++) {
    const a = (k / blades) * 6.283 + r.next() * 0.7;
    const [ca, sa] = [Math.cos(a), Math.sin(a)];
    const tall = h * (0.62 + r.next() * 0.38);
    const w = 0.03 + r.next() * 0.014;
    const lean = 0.05 + r.next() * 0.11;
    const off = 0.02 + r.next() * 0.05;
    // điểm giữa lá thẳng, ngọn cong ra
    const at = (side: number, t: number) => {
      const out = off + lean * t * t;
      const ww = w * (t ? 0.82 : 1) * side;
      return [ca * out - sa * ww, tall * t, sa * out + ca * ww];
    };
    const [b0, b1, m0, m1] = [at(-1, 0), at(1, 0), at(-1, 0.55), at(1, 0.55)];
    const tip = at(0, 1);
    for (const [p, c] of [[b0, 0], [b1, 0], [m1, 1], [b0, 0], [m1, 1], [m0, 1], [m0, 1], [m1, 1], [tip, 2]] as [number[], number][]) {
      pos.push(...p);
      col.push(...ink[c]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(new Array(pos.length / 3).fill(0).flatMap(() => [0, 1, 0]), 3));
  return g;
}

/** Một bông hoa năm cánh ngửa mặt lên, nhuỵ vàng, kèm cuống và hai lá */
function flowerGeometry(h: number) {
  const pos: number[] = [];
  const col: number[] = [];
  const tri = (c: number[][], ...p: number[][]) => p.forEach((q, i) => {
    pos.push(...q);
    col.push(...c[i % c.length]);
  });
  const green = [[0.16, 0.34, 0.1]];
  tri(green, [-0.012, 0, 0], [0.012, 0, 0], [0, h, 0]);
  tri(green, [0, 0.02, 0], [0.09, h * 0.5, 0.02], [0.02, h * 0.16, 0.03]);
  tri(green, [0, 0.02, 0], [-0.08, h * 0.42, -0.03], [-0.02, h * 0.16, -0.03]);
  const N = 5;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * 6.283;
    const pt = (d: number, t: number, y: number) => [Math.cos(a + t) * d, h + y, Math.sin(a + t) * d];
    const inner = [0.78, 0.74, 0.8];
    tri([inner, [1, 1, 1], [1, 1, 1]], pt(0.012, 0, 0), pt(0.066, -0.44, 0.012), pt(0.088, 0, 0.026));
    tri([inner, [1, 1, 1], [1, 1, 1]], pt(0.012, 0, 0), pt(0.088, 0, 0.026), pt(0.066, 0.44, 0.012));
  }
  const heart = [[1, 0.62, 0.1]];
  for (let i = 0; i < 4; i++) tri(heart, [0, h + 0.03, 0], [Math.cos(i * 1.571) * 0.026, h + 0.014, Math.sin(i * 1.571) * 0.026], [Math.cos((i + 1) * 1.571) * 0.026, h + 0.014, Math.sin((i + 1) * 1.571) * 0.026]);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(new Array(pos.length / 3).fill(0).flatMap(() => [0, 1, 0]), 3));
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
export function grassFree(map: MapDef, x: number, z: number, castle: { x: number; z: number }, gap = 0) {
  if (!insideIsland(map, x, z, 0.25)) return false;
  if (distanceToRoad(map, { x, z }) < 1.08 + gap) return false;
  if (map.pads.some((p) => Math.hypot(p.x - x, p.z - z) < 1.22 + gap)) return false;
  if ([map.core, map.core2].some((c) => c && Math.hypot(c.x - x, c.z - z) < 1.45)) return false;
  if (map.paths.some(([a]) => Math.hypot(a.x - x, a.z - z) < 1.6)) return false;
  if (Math.hypot(castle.x - x, castle.z - z) < 1.9) return false;
  const rv = map.theme.river;
  if (rv && Math.abs(x - rv.x) < rv.width / 2 + 0.55) return false;
  return pondDistance(map, x, z) > 0.12 + gap;
}

/** Màu của ảnh mặt đất vẽ tay tại một điểm (thu nhỏ trước nên đã là màu trung bình quanh đó) */
function groundReader(img: CanvasImageSource) {
  const W = 256;
  const H = 144;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H).data;
  return (x: number, z: number, out: THREE.Color) => {
    const i = Math.min(W - 1, Math.max(0, Math.round((x / GROUND.width + 0.5) * W)));
    const j = Math.min(H - 1, Math.max(0, Math.round((z / GROUND.depth + 0.5) * H)));
    const q = (j * W + i) * 4;
    return out.setRGB(d[q] / 255, d[q + 1] / 255, d[q + 2] / 255, THREE.SRGBColorSpace);
  };
}

const H_GRASS = 0.36;
const H_FLOWER = 0.28;
/** Màu hoa theo bản đồ: mỗi cụm một bộ */
const PETALS: Record<string, string[][]> = {
  valley: [["#fff3a8", "#ffd23f"], ["#ff9fc6", "#ffffff"], ["#9fc8ff", "#ffffff"], ["#ff8f78", "#ffe08a"], ["#d9b0ff", "#ffffff"]],
  duel: [["#fff3a8", "#ffc93f"], ["#ff9f8a", "#fff0d8"], ["#ffffff", "#ffd8a8"]],
  mist: [["#e8eef7", "#a9bcf5"], ["#ffffff", "#cdb8ff"], ["#9ff0e6", "#ffffff"]],
};

/** Cỏ dày ven đường, quanh gốc cây, chân đá rồi thưa dần ra chỗ trống; hoa thành cụm. Gốc lá lấy đúng màu ảnh mặt đất nên liền vào tranh */
export function Grass(p: { map: MapDef; high: boolean }) {
  return (
    <Suspense fallback={null}>
      <Meadow {...p} />
    </Suspense>
  );
}

function Meadow({ map, high }: { map: MapDef; high: boolean }) {
  const painted = useTexture(`/games/phao-dai/nen/dat-${map.id}.webp`);
  const lava = !!map.theme.river;
  const tuft = useMemo(() => tuftGeometry(H_GRASS, high ? 5 : 4), [high]);
  const flower = useMemo(() => flowerGeometry(H_FLOWER), []);
  const tuftMat = useMemo(() => windMaterial(H_GRASS, "grass"), []);
  const flowerMat = useMemo(() => windMaterial(H_FLOWER, "flower", 0.7), []);
  const { tufts, flowers } = useMemo(() => {
    const r = createRng(4100 + map.id.length * 13);
    const ground = groundReader(painted.image as CanvasImageSource);
    const castle = castleSpot(map);
    const s = islandShape(map);
    const dry = new THREE.Color("#a89048");
    const warm = new THREE.Color(map.theme.grass);
    const roots = [...decorPlacements(map)].flatMap(([k, list]) => list.map((d) => ({ x: d.x, z: d.z, r: SHADOW_R[k] * d.s })));
    const tufts: Sprout[] = [];
    const want = Math.round((lava ? 520 : 2300) * (high ? 1 : 0.42));
    for (let n = 0, guard = 0; n < want && guard < want * 14; guard++) {
      const x = (r.next() * 2 - 1) * s.hw;
      const z = (r.next() * 2 - 1) * s.hd;
      // mảng dày mảng thưa theo sóng, cộng thêm quanh gốc cây, chân đá và mép đường
      const wave = Math.sin(x * 0.9 + Math.sin(z * 0.7) * 1.8) * Math.sin(z * 1.05 + Math.sin(x * 0.6) * 1.5);
      let near = 9;
      for (const q of roots) near = Math.min(near, Math.hypot(q.x - x, q.z - z) - q.r);
      if (near < -0.15) continue;
      const road = distanceToRoad(map, { x, z });
      const dense = Math.max(0.05, wave * 0.75) + Math.max(0, 0.75 - near * 0.8) + Math.max(0, 1.9 - road) * 0.8;
      if (r.next() > dense || !grassFree(map, x, z, castle)) continue;
      n++;
      const color = ground(x, z, new THREE.Color()).lerp(warm, 0.12);
      if (lava) color.lerp(dry, 0.3);
      // mọc trên vệt đất sát đường: kéo về màu cỏ, không thành cỏ úa
      else if (color.r > color.g * 0.9) color.lerp(warm, Math.min(0.75, (color.r / color.g - 0.9) * 2.5));
      color.multiplyScalar(0.94 + r.next() * 0.16);
      tufts.push({ x, z, rot: r.next() * 6.283, s: (0.55 + r.next() * 0.5) * (0.85 + Math.min(0.5, dense * 0.35)), color });
    }
    const flowers: Sprout[] = [];
    const sets = PETALS[map.id];
    if (sets) {
      const clusters = Math.round((map.theme.mist ? 20 : 34) * (high ? 1 : 0.5));
      for (let c = 0, guard = 0; c < clusters && guard < 3000; guard++) {
        const cx = (r.next() * 2 - 1) * s.hw;
        const cz = (r.next() * 2 - 1) * s.hd;
        if (!grassFree(map, cx, cz, castle)) continue;
        c++;
        const set = r.pick(sets);
        for (let k = 0, n = 4 + Math.floor(r.next() * 6); k < n; k++) {
          // dày ở giữa cụm, thưa ra ngoài
          const a = r.next() * 6.283;
          const d = r.next() * 0.62;
          const x = cx + Math.cos(a) * d;
          const z = cz + Math.sin(a) * d;
          if (!grassFree(map, x, z, castle)) continue;
          flowers.push({ x, z, rot: r.next() * 6.3, s: 0.85 + r.next() * 0.6, color: new THREE.Color(r.pick(set)) });
        }
      }
    }
    return { tufts, flowers };
  }, [map, high, lava, painted]);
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

/** Màu cánh bướm; dung nham không có bướm */
const BUTTERFLY: Record<string, string[]> = { valley: ["#ff9a3c", "#ffe14a", "#7ab8ff", "#ff8fc0"], duel: ["#ffb03c", "#fff0a0", "#ff9a7a"], mist: ["#9ff6ff", "#d0b4ff"] };
const BIRDS = 7;
/** Cá nhảy dưới ao mỗi bấy nhiêu giây (Fx vẽ cá, Scenery vẽ gợn nước, cùng nhịp), bay trên mặt nước bấy lâu */
export const FISH = { every: 6.5, air: 0.9 };
/** Lần nhảy thứ `n` ở chỗ nào trong ao, so với tâm (theo phần bán kính) */
export const fishSpot = (n: number) => ({ x: 0.5 * Math.sin(n * 2.4), z: 0.34 * Math.cos(n * 1.7) });

/** Đàn chim nhỏ lượn trên cao (dung nham: quạ đen), bướm chập chờn quanh hoa: chung một lệnh vẽ, mỗi con hai tấm cánh */
export function Birds({ map, high }: { map: MapDef; high: boolean }) {
  const lava = !!map.theme.river;
  const birds = useMemo(
    () =>
      Array.from({ length: BIRDS }, (_, i) => {
        const flock = i < 4 ? 0 : 1;
        return { flock, off: (i % 4) * 0.55, side: (i % 2 ? 1 : -1) * (0.4 + (i % 3) * 0.3), ph: i * 1.3 };
      }),
    [],
  );
  const wing = useMemo(() => {
    const g = new THREE.BufferGeometry();
    // cánh trước và cánh sau, mỗi cánh xoè từ một điểm giữa sáng ra mép sẫm: [x, z, độ sáng]
    const fans = [
      [[0.2, 0.06, 1.15], [0, 0.03, 0.3], [0.17, 0.16, 0.75], [0.38, 0.16, 0.3], [0.42, 0.05, 0.3], [0.3, -0.02, 0.7], [0, -0.01, 0.3]],
      [[0.14, -0.08, 1.1], [0, -0.01, 0.3], [0.26, -0.03, 0.75], [0.29, -0.12, 0.35], [0.17, -0.2, 0.3], [0, -0.06, 0.3]],
    ];
    const tri = fans.flatMap(([mid, ...rim]) => rim.flatMap((p, i) => [mid, p, rim[(i + 1) % rim.length]]));
    g.setAttribute("position", new THREE.Float32BufferAttribute(tri.flatMap(([x, z]) => [x, 0, z]), 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(tri.flatMap(([, , v]) => [v, v, v]), 3));
    g.computeVertexNormals();
    return g;
  }, []);
  const ref = useRef<THREE.InstancedMesh>(null);
  const body = useMemo(() => new THREE.Matrix4(), []);
  const flies = useMemo(() => {
    const r = createRng(5150 + map.id.length);
    const inks = BUTTERFLY[map.id];
    const castle = castleSpot(map);
    const s = islandShape(map);
    const out: { x: number; z: number; ph: number; ink: THREE.Color }[] = [];
    for (let guard = 0; inks && out.length < (high ? 9 : 5) && guard < 900; guard++) {
      const x = (r.next() * 2 - 1) * s.hw;
      const z = (r.next() * 1.6 - 0.6) * s.hd;
      if (grassFree(map, x, z, castle, 0.6)) out.push({ x, z, ph: r.next() * 40, ink: new THREE.Color(r.pick(inks)) });
    }
    return out;
  }, [map, high]);
  const total = (birds.length + flies.length) * 2;
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const ink = new THREE.Color(lava ? "#5a3a44" : "#f4f7ff");
    for (let i = 0; i < total; i++) m.setColorAt(i, i < birds.length * 2 ? ink : flies[(i >> 1) - birds.length].ink);
    m.instanceColor!.needsUpdate = true;
  }, [total, lava, birds, flies]);
  useFrame((st) => {
    const m = ref.current;
    if (!m) return;
    const t = st.clock.elapsedTime;
    birds.forEach((b, i) => {
      const R = b.flock ? 15 : 11;
      const a = t * (b.flock ? 0.09 : -0.12) + b.flock * 2.4 - b.off * 0.12;
      const y = (b.flock ? 7 : 5.5) + Math.sin(t * 0.8 + b.ph) * 0.3;
      _p.set(Math.cos(a) * R * 1.3 + Math.cos(a) * b.side, y, Math.sin(a) * R * 0.85 + Math.sin(a) * b.side);
      // bay vòng ra phía máy quay thì nhỏ dần rồi ẩn: không thành mảng trắng to lướt qua mặt
      const far = -(_p.x * TURN.value.x + _p.z * TURN.value.y);
      const size = Math.min(1, Math.max(0, (far - 1) / 4));
      body.compose(_p, _q.setFromAxisAngle(_y, -a + (b.flock ? 0 : Math.PI)), _s.set(size, size, size * 0.75));
      const flap = Math.sin(t * 9 + b.ph) * 0.55;
      m.setMatrixAt(i * 2, _m.makeRotationZ(flap).premultiply(body));
      m.setMatrixAt(i * 2 + 1, _m.makeRotationZ(Math.PI - flap).premultiply(body));
    });
    let n = birds.length * 2;
    for (const f of flies) {
      // bay chập chờn: hai vòng lượn lệch nhịp, thỉnh thoảng hạ xuống đậu
      const u = t * 0.42 + f.ph;
      const x = f.x + Math.sin(u) * 0.9 + Math.sin(u * 2.7) * 0.3;
      const z = f.z + Math.cos(u * 0.8) * 0.9 + Math.sin(u * 2.2) * 0.25;
      const dx = Math.cos(u) * 0.9 + Math.cos(u * 2.7) * 0.81;
      const dz = -Math.sin(u * 0.8) * 0.72 + Math.cos(u * 2.2) * 0.55;
      const rest = Math.max(0, Math.sin(u * 0.55)) ** 4;
      _p.set(x, 0.34 + (1 - rest) * (0.35 + 0.3 * Math.sin(u * 5.1)), z);
      body.compose(_p, _q.setFromAxisAngle(_y, Math.atan2(dx, dz)), _s.set(0.42, 0.42, 0.5));
      const flap = 0.35 + Math.sin(t * (rest > 0.5 ? 3 : 17) + f.ph) * 0.75;
      m.setMatrixAt(n++, _m.makeRotationZ(flap).premultiply(body));
      m.setMatrixAt(n++, _m.makeRotationZ(Math.PI - flap).premultiply(body));
    }
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh key={total} ref={ref} args={[wing, undefined, total]} frustumCulled={false} raycast={() => null}>
      <meshBasicMaterial vertexColors side={THREE.DoubleSide} />
    </instancedMesh>
  );
}
