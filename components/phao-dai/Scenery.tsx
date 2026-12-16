"use client";
/**
 * Cảnh đứng yên của đảo: cây, nhà, đá, bờ đường, bệ tháp, lâu đài, cổng quái, cầu, đuốc, gộp hết vào MỘT khối (batch.ts) cho nhẹ máy.
 * Chỗ đặt lấy từ decor.ts (cố định theo seed). Vẽ riêng chỉ còn cánh cối xay gió và nước. Khói, lửa do Fx.tsx vẽ.
 */
import { useFrame } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { MapDef } from "@/lib/phao-dai/map";
import { batchMaterial, bakeItems, depthMaterial, lineMaterial, type Item } from "./batch";
import { bridgeSpots, castleSeen, castleSpot, curbStones, decorSeen, FACING, gateYaw, homesOf, LANDSCAPE_AZ, meander, pondDistance, PONDS, type Seen, seenSize, torchSpots, type DecorKind } from "./decor";
import { FISH, fishSpot } from "./Island";
import { farTrees, landmarks } from "./terrain";
import { LAND_GLSL, TURN, turnUniforms } from "./turn";
import { castleFile, gateFile, propFiles, PROPS, useProps } from "./props";
import { markShadows } from "./shadows";
import { barrelGeometry, bridgeGeometry, bushGeometry, crateGeometry, curbGeometry, farTree, hayGeometry, MILL_HUB, millGeometry, millSailGeometry, padGeometry, pedestalGeometry, torchGeometry } from "./scenery-models";

/** Màu tán lá theo bản đồ: [chân tán, ngọn] */
const LEAF: Record<string, Partial<Record<DecorKind, [string, string]>>> = {
  valley: { puff: ["#2f8a3c", "#b4e455"], puffPink: ["#d0558c", "#ffc4dd"], puffGold: ["#d9772b", "#ffd75e"], pine: ["#1f7a55", "#7fd06a"] },
  duel: { puff: ["#4a9a3c", "#cfe25a"], puffPink: ["#d9568a", "#ffc9d8"], puffGold: ["#e07a26", "#ffe06a"], pine: ["#2b7d4e", "#9fd866"] },
  mist: { puff: ["#3c8f74", "#b5e0a8"], pine: ["#2a6f74", "#93cfae"] },
  lava: { puffGold: ["#a83a1e", "#ff9d3c"] },
};

/** Rừng phía xa: loại cây và màu tán [chân, ngọn] */
const FAR_KINDS: Record<string, DecorKind[]> = { valley: ["puff", "pine", "pine", "puffGold", "puffPink", "puff"], duel: ["puffGold", "puff", "pine", "puffGold", "puffPink", "puff"], mist: ["pine", "pine", "pine", "puff"], lava: ["pine", "puffGold"] };
const FAR_LEAF: Record<string, Partial<Record<DecorKind, [string, string]>>> = {
  valley: LEAF.valley,
  duel: LEAF.duel,
  mist: LEAF.mist,
  lava: { pine: ["#35203a", "#96505f"], puffGold: ["#6a1c2c", "#ff8a3e"] },
};

/** Cảnh lớn ngoài vùng chơi, nhìn ra xa thấy có làng, phế tích, miệng núi lửa chứ không chỉ rừng */
type Mark = Parameters<typeof landmarks>[1][number];
const MARKS: Record<string, Mark[]> = {
  valley: [
    { kind: "oak", count: 3, s: [1.25, 1.5], r: 1.3 },
    { kind: "cottage", count: 9, s: [1.15, 1.45], r: 1.25 },
    { kind: "farm", count: 5, s: [1.3, 1.6], r: 1.4 },
    { kind: "shard", count: 9, s: [1.8, 3.4], r: 0.7 },
    { kind: "boulder", count: 14, s: [1.1, 2.1], r: 0.8 },
  ],
  duel: [
    { kind: "farm", count: 9, s: [1.3, 1.7], r: 1.4 },
    { kind: "cottage", count: 6, s: [1.15, 1.45], r: 1.25 },
    { kind: "oak", count: 5, s: [1.25, 1.6], r: 1.3 },
    { kind: "boulder", count: 12, s: [1.1, 2.1], r: 0.8 },
    { kind: "shard", count: 8, s: [1.8, 3.2], r: 0.7 },
  ],
  mist: [
    { kind: "statue", count: 3, s: [1.5, 2.1], r: 1.3 },
    { kind: "ruin", count: 6, s: [1.4, 2], r: 1.4 },
    { kind: "shroom", count: 16, s: [1.3, 2.6], r: 1 },
    { kind: "gnarl", count: 7, s: [1.5, 2], r: 1 },
    { kind: "shard", count: 10, s: [1.7, 3], r: 0.7 },
    { kind: "boulder", count: 12, s: [1.2, 2.2], r: 0.8 },
  ],
  lava: [
    { kind: "volcano", count: 4, s: [1, 1.5], r: 2.2 },
    { kind: "bones", count: 4, s: [1.4, 2], r: 1.4 },
    { kind: "basalt", count: 22, s: [1.6, 3], r: 0.8 },
    { kind: "vent", count: 8, s: [1.3, 1.8], r: 0.9 },
    { kind: "ember", count: 12, s: [1.4, 2], r: 0.8 },
    { kind: "shard", count: 12, s: [1.6, 2.8], r: 0.7 },
  ],
};

/** Đá bờ đường: [tối, sáng] */
const CURB: Record<string, [string, string]> = { valley: ["#d8c7a8", "#fff2d8"], duel: ["#d9bf98", "#ffeccb"], mist: ["#b9bfcc", "#eef2f8"], lava: ["#8a6a5c", "#c9a48c"] };
/** Đá lát bệ tháp nhuốm màu bản đồ */
const PAD_TINT: Record<string, string> = { valley: "#ffffff", duel: "#fff1dc", mist: "#e6e4ff", lava: "#f2cfc4" };

/** `hide` = bỏ bớt vật che khung hình (màn chọn); `az` = góc máy quay, để nhà cửa, tượng quay mặt ra người xem */
export function Scenery({ map, high, rich, hide, az = LANDSCAPE_AZ }: { map: MapDef; high: boolean; rich: boolean; az?: number; hide?: (x: number, z: number) => boolean }) {
  const files = useMemo(() => propFiles(map.id, !map.core2), [map]);
  const props = useProps(files);
  const place = useMemo(() => {
    const turn = az - LANDSCAPE_AZ;
    return new Map<DecorKind, Seen[]>([...decorSeen(map, az)].map(([k, list]) => [k, list.filter((p) => !hide?.(p.x, p.z)).map((p) => (FACING.has(k) && turn ? { ...p, rot: p.rot + turn } : p))]));
  }, [map, hide, az]);
  const baked = useMemo(() => {
    const prop = (f: string) => props[files.indexOf(f)];
    const leaf = LEAF[map.id] ?? LEAF.valley;
    const own = PROPS[map.id] ?? PROPS.valley;
    const solid: Partial<Record<DecorKind, [THREE.BufferGeometry, number]>> = {
      hay: [hayGeometry(), 0],
      mill: [millGeometry(), 0.032],
      barrel: [barrelGeometry(), 0.016],
      crate: [crateGeometry(), 0.016],
    };
    const items: Item[] = [];
    for (const [kind, at] of place) {
      const models = own[kind];
      const tree = leaf[kind];
      const s = solid[kind];
      if (models)
        models.forEach((f, i) => {
          const mine = at.filter((_, k) => k % models.length === i);
          // máy yếu: vật nhỏ lấp bãi trống không cần viền
          const inked = (p: Seen) => high || p.s >= 0.85;
          items.push({ geo: prop(`canh/${f}`), at: mine.filter(inked), lo: "#e9e4ea", outline: 0.026 });
          if (!high) items.push({ geo: prop(`canh/${f}`), at: mine.filter((p) => !inked(p)), lo: "#e9e4ea" });
        });
      else if (tree) items.push({ geo: farTree(kind === "pine", ...tree, map.id, kind.length), at, lo: "#dfe6d2", sway: { height: 1.5, k: 0.55 } });
      else if (kind === "bush") items.push({ geo: bushGeometry(), at, lo: "#dfe6d2", sway: { height: 1.5, k: 0.55 } });
      else if (s) items.push({ geo: s[0], at, outline: s[1] });
    }
    const [lo, hi] = CURB[map.id] ?? CURB.valley;
    items.push({ geo: curbGeometry(), at: curbStones(map), lo, hi });
    const keep = hide ? castleSpot(map) : castleSeen(map, az);
    // hai nhà đối kháng: lâu đài đổi theo cấp nên vẽ riêng (duel/Homes.tsx), không có cổng quái
    if (!map.core2) items.push({ geo: prop(castleFile(map.id)), at: [{ ...keep, rot: Math.atan2(map.core.x - keep.x, map.core.z - keep.z), s: 1 }], outline: 0.03 });
    items.push({ geo: pedestalGeometry(), at: homesOf(map).map(({ core }) => ({ ...core, rot: 0, s: 1 })), outline: 0.026 });
    if (!map.core2) items.push({ geo: prop(gateFile(map.id)), at: map.paths.map((p) => ({ x: p[0].x + 0.4, z: p[0].z, rot: gateYaw(p, az), s: 1 })), outline: 0.028 });
    items.push({ geo: padGeometry(), at: map.pads.map((p, i) => ({ ...p, rot: i * 0.7, s: 1 })), lo: PAD_TINT[map.id] ?? "#ffffff", outline: 0.024 });
    items.push({ geo: torchGeometry(), at: torchSpots(map).map((p) => ({ ...p, rot: 0, s: 1 })), outline: 0.016 });
    const rv = map.theme.river;
    if (rv) items.push({ geo: bridgeGeometry(rv.width + 1.3), at: bridgeSpots(map).map((p) => ({ ...p, s: 1 })), outline: 0.02 });
    // máy yếu: bớt hai phần ba cảnh xa, bỏ viền
    const marks = landmarks(map, (MARKS[map.id] ?? MARKS.valley).map((m) => (high ? m : { ...m, count: Math.ceil(m.count * 0.3) }))).filter((m) => !hide?.(m.x, m.z));
    for (const kind of new Set(marks.map((m) => m.kind))) {
      const models = own[kind]!;
      const at = marks.filter((m) => m.kind === kind);
      models.forEach((f, i) => items.push({ geo: prop(`canh/${f}`), at: at.filter((_, k) => k % models.length === i), lo: "#e9e4ea", outline: high ? 0.02 : 0 }));
    }
    const far = farTrees(map, FAR_KINDS[map.id] ?? FAR_KINDS.valley, high ? 520 : 110, marks).filter((m) => !hide?.(m.x, m.z));
    for (const kind of new Set(far.map((t) => t.kind))) {
      const [a, b] = FAR_LEAF[map.id]?.[kind] ?? ["#2f8a3c", "#a6dc55"];
      items.push({ geo: farTree(kind === "pine", a, b, map.id), at: far.filter((t) => t.kind === kind), lo: "#cfdccf" });
    }
    return bakeItems(items, high);
  }, [map, props, files, place, az, high, hide]);
  useLayoutEffect(() => markShadows(), [baked]);
  useEffect(
    () => () => {
      baked.body.dispose();
      baked.line?.dispose();
    },
    [baked],
  );
  return (
    <group>
      <mesh geometry={baked.body} material={batchMaterial(rich)} customDepthMaterial={depthMaterial()} castShadow={high} receiveShadow={high} raycast={() => null} />
      {baked.line && <mesh geometry={baked.line} material={lineMaterial()} raycast={() => null} />}
      {(place.get("mill") ?? []).map((m, i) => (
        <Sails key={i} at={m} />
      ))}
      {PONDS[map.id] && <PondWater map={map} high={high} />}
    </group>
  );
}

function Sails({ at }: { at: Seen }) {
  const whole = useRef<THREE.Group>(null);
  const geo = useMemo(() => millSailGeometry(), []);
  const ref = useRef<THREE.Mesh>(null);
  useFrame((_, d) => {
    if (ref.current) ref.current.rotation.z -= Math.min(d, 0.1) * 0.7;
    if (whole.current) {
      const k = seenSize(at, TURN.value.z) * at.s;
      whole.current.scale.setScalar(Math.max(0.001, k));
      whole.current.visible = k > 0.01;
    }
  });
  return (
    <group ref={whole} position={[at.x, 0, at.z]} rotation={[0, at.rot, 0]} scale={at.s}>
      <mesh ref={ref} geometry={geo} position={MILL_HUB}>
        <meshLambertMaterial vertexColors />
      </mesh>
    </group>
  );
}

// ───────────── Nước ─────────────

const WATER_VERT = `${LAND_GLSL}
varying vec2 vP; varying float vD; attribute float shore;
void main(){ vP = position.xz; vD = shore; vec3 p = position; p.y -= landDrop(p.xz); gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.0); }`;
const WATER_FRAG = `uniform float uT; uniform vec3 uFish; varying vec2 vP; varying float vD;
float wave(vec2 p){ return sin(p.x*3.1+uT*0.9+sin(p.y*2.3-uT*0.6)*1.2)*0.5+sin(p.y*4.3-uT*1.1+sin(p.x*2.7+uT*0.5)*1.3)*0.5; }
void main(){
  if (vD > 0.0) discard;
  // nông thấy đáy cát, sâu dần thành lam đậm
  float k = smoothstep(0.0, -0.6, vD);
  vec3 c = mix(vec3(0.30,0.62,0.50), vec3(0.05,0.42,0.62), smoothstep(0.0,0.45,k));
  c = mix(c, vec3(0.02,0.24,0.50), smoothstep(0.4,1.0,k));
  // trời phản chiếu loang theo sóng
  float w = wave(vP*1.1);
  c = mix(c, vec3(0.48,0.76,0.94), smoothstep(-0.2,0.9,w)*0.34);
  // gợn sáng mảnh
  float r = wave(vP*2.6+vec2(uT*0.12,0.0));
  c += vec3(0.55,0.75,0.8) * smoothstep(0.80,0.95,r) * 0.55;
  // vòng gợn chỗ cá vừa nhảy (lên và rơi xuống)
  float d_ = length(vP - uFish.xy);
  float wide_ = uFish.z * 0.75;
  c += vec3(0.5,0.62,0.66) * smoothstep(0.09, 0.0, abs(d_ - wide_)) * smoothstep(1.7, 0.2, uFish.z) * step(0.0, uFish.z);
  // nắng lấp lánh
  float glint_ = sin(vP.x*17.0+sin(vP.y*5.0+uT)*2.0)*sin(vP.y*21.0-uT*1.6+sin(vP.x*6.0)*2.0);
  c += vec3(0.8) * smoothstep(0.86, 0.97, glint_) * smoothstep(0.35, 0.9, wave(vP*1.7-vec2(uT*0.2,3.0)));
  // bọt mép nước: mảnh, đứt quãng, nhấp nhô
  float edge = vD + sin(uT*1.3+vP.x*4.0+vP.y*3.0)*0.018;
  float foam = smoothstep(-0.085,-0.045,edge) * (0.45 + 0.55*smoothstep(-0.3,0.4,sin(vP.x*9.0+uT*0.7)*sin(vP.y*8.0-uT*0.5)));
  c = mix(c, vec3(0.86,0.97,0.98), foam*0.8);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;
function PondWater({ map, high }: { map: MapDef; high: boolean }) {
  const p = PONDS[map.id]!;
  // suối chảy mãi ra xa, xoay góc nào cũng không thấy đầu cụt
  const EDGE = map.depth / 2 + 24;
  const geo = useMemo(() => {
    const x0 = Math.min(p.x - p.rx, p.outX - p.width) - 0.2;
    const x1 = Math.max(p.x + p.rx, p.outX + p.width) + 0.2;
    const z0 = p.z - p.rz - 0.2;
    const g = new THREE.PlaneGeometry(1, 1, high ? 54 : 36, high ? 170 : 100);
    const pos = g.attributes.position;
    const shore = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const z = z0 + (0.5 - pos.getY(i)) * (EDGE - z0);
      const x = x0 + (pos.getX(i) + 0.5) * (x1 - x0) + meander(z);
      pos.setXYZ(i, x, 0.025, z);
      shore[i] = pondDistance(map, x, z);
    }
    g.setAttribute("shore", new THREE.BufferAttribute(shore, 1));
    g.computeBoundingSphere();
    return g;
  }, [map, p, EDGE, high]);
  const water = useMemo(() => new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 }, uFish: { value: new THREE.Vector3(0, 0, -1) }, ...turnUniforms() }, vertexShader: WATER_VERT, fragmentShader: WATER_FRAG }), []);
  const ref = useRef<THREE.Mesh>(null);
  useFrame((st) => {
    if (!ref.current) return;
    const u = (ref.current.material as THREE.ShaderMaterial).uniforms;
    const t = (u.uT.value = st.clock.elapsedTime);
    const at = fishSpot(Math.floor(t / FISH.every));
    const since = t % FISH.every;
    const fell = since > FISH.air;
    (u.uFish.value as THREE.Vector3).set(p.x + at.x * p.rx + (fell ? 0.35 : -0.35), p.z + at.z * p.rz, fell ? since - FISH.air : since);
  });
  return <mesh ref={ref} geometry={geo} material={water} />;
}
