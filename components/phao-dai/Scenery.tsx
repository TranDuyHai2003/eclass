"use client";
/**
 * Cảnh đứng yên của đảo: cây, nhà, đá, bờ đường, bệ tháp, lâu đài, cổng quái, cầu, đuốc, gộp hết vào MỘT khối (batch.ts) cho nhẹ máy.
 * Chỗ đặt lấy từ decor.ts (cố định theo seed). Vẽ riêng chỉ còn cánh cối xay gió và nước. Khói, lửa do Fx.tsx vẽ.
 */
import { useFrame } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { MapDef } from "@/lib/phao-dai/map";
import { batchMaterial, bakeItems, lineMaterial, type Item } from "./batch";
import { bridgeSpots, castleSpot, curbStones, FACING, gateYaw, LANDSCAPE_AZ, pondDistance, PONDS, shownDecor, torchSpots, type DecorKind, type Placed } from "./decor";
import { farTrees } from "./terrain";
import { castleFile, gateFile, propFiles, PROPS, useProps } from "./props";
import { markShadows } from "./shadows";
import { barrelGeometry, bridgeGeometry, bushGeometry, crateGeometry, curbGeometry, farTree, hayGeometry, MILL_HUB, millGeometry, millSailGeometry, padGeometry, pedestalGeometry, pineTree, puffTree, torchGeometry } from "./scenery-models";

/** Màu tán lá theo bản đồ: [chân tán, ngọn] */
const LEAF: Record<string, Partial<Record<DecorKind, [string, string]>>> = {
  valley: { puff: ["#2f8a3c", "#b4e455"], puffPink: ["#d0558c", "#ffc4dd"], puffGold: ["#d9772b", "#ffd75e"], pine: ["#1f7a55", "#7fd06a"] },
  mist: { puff: ["#3c8f74", "#b5e0a8"], pine: ["#2a6f74", "#93cfae"] },
  lava: { puffGold: ["#a83a1e", "#ff9d3c"] },
};

/** Rừng phía xa: loại cây và màu tán [chân, ngọn] */
const FAR_KINDS: Record<string, DecorKind[]> = { valley: ["puff", "pine", "pine", "puffGold", "puffPink", "puff"], mist: ["pine", "pine", "pine", "puff"], lava: ["pine", "puffGold"] };
const FAR_LEAF: Record<string, Partial<Record<DecorKind, [string, string]>>> = {
  valley: LEAF.valley,
  mist: LEAF.mist,
  lava: { pine: ["#3a2433", "#7a4a58"], puffGold: ["#7a2c22", "#d9683a"] },
};

/** Đá bờ đường: [tối, sáng] */
const CURB: Record<string, [string, string]> = { valley: ["#d8c7a8", "#fff2d8"], mist: ["#b9bfcc", "#eef2f8"], lava: ["#8a6a5c", "#c9a48c"] };
/** Đá lát bệ tháp nhuốm màu bản đồ */
const PAD_TINT: Record<string, string> = { valley: "#ffffff", mist: "#e6e4ff", lava: "#f2cfc4" };

/** `hide` = bỏ bớt vật che khung hình (màn chọn); `az` = góc máy quay, để nhà cửa, tượng quay mặt ra người xem */
export function Scenery({ map, high, rich, hide, az = LANDSCAPE_AZ }: { map: MapDef; high: boolean; rich: boolean; az?: number; hide?: (x: number, z: number) => boolean }) {
  const files = useMemo(() => propFiles(map.id), [map.id]);
  const props = useProps(files);
  const place = useMemo(() => {
    const turn = az - LANDSCAPE_AZ;
    return new Map([...shownDecor(map, az)].map(([k, list]) => [k, list.filter((p) => !hide?.(p.x, p.z)).map((p) => (FACING.has(k) && turn ? { ...p, rot: p.rot + turn } : p))]));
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
      if (models) models.forEach((f, i) => items.push({ geo: prop(`canh/${f}`), at: at.filter((_, k) => k % models.length === i), lo: "#e9e4ea", outline: 0.026 }));
      else if (tree) items.push({ geo: kind === "pine" ? pineTree(...tree) : puffTree(...tree, kind.length), at, lo: "#dfe6d2", sway: { height: 1.5, k: 0.55 } });
      else if (kind === "bush") items.push({ geo: bushGeometry(), at, lo: "#dfe6d2", sway: { height: 1.5, k: 0.55 } });
      else if (s) items.push({ geo: s[0], at, outline: s[1] });
    }
    const [lo, hi] = CURB[map.id] ?? CURB.valley;
    items.push({ geo: curbGeometry(), at: curbStones(map), lo, hi });
    const keep = castleSpot(map);
    items.push({ geo: prop(castleFile(map.id)), at: [{ ...keep, rot: Math.atan2(map.core.x - keep.x, map.core.z - keep.z), s: 1 }], outline: 0.03 });
    items.push({ geo: pedestalGeometry(), at: [{ ...map.core, rot: 0, s: 1 }], outline: 0.026 });
    items.push({ geo: prop(gateFile(map.id)), at: map.paths.map((p) => ({ x: p[0].x + 0.4, z: p[0].z, rot: gateYaw(p, az), s: 1 })), outline: 0.028 });
    items.push({ geo: padGeometry(), at: map.pads.map((p, i) => ({ ...p, rot: i * 0.7, s: 1 })), lo: PAD_TINT[map.id] ?? "#ffffff", outline: 0.024 });
    items.push({ geo: torchGeometry(), at: torchSpots(map).map((p) => ({ ...p, rot: 0, s: 1 })), outline: 0.016 });
    const rv = map.theme.river;
    if (rv) items.push({ geo: bridgeGeometry(rv.width + 1.3), at: bridgeSpots(map).map((p) => ({ ...p, s: 1 })), outline: 0.02 });
    const far = farTrees(map, az, FAR_KINDS[map.id] ?? FAR_KINDS.valley, high ? 190 : 110);
    for (const kind of new Set(far.map((t) => t.kind))) {
      const [a, b] = FAR_LEAF[map.id]?.[kind] ?? ["#2f8a3c", "#a6dc55"];
      items.push({ geo: farTree(kind === "pine", a, b), at: far.filter((t) => t.kind === kind), lo: "#cfdccf" });
    }
    return bakeItems(items);
  }, [map, props, files, place, az, high]);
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
      <mesh geometry={baked.body} material={batchMaterial(rich)} castShadow={high} receiveShadow={high} raycast={() => null} />
      {baked.line && <mesh geometry={baked.line} material={lineMaterial()} raycast={() => null} />}
      {(place.get("mill") ?? []).map((m, i) => (
        <Sails key={i} at={m} />
      ))}
      {PONDS[map.id] && <PondWater map={map} />}
    </group>
  );
}

function Sails({ at }: { at: Placed }) {
  const geo = useMemo(() => millSailGeometry(), []);
  const ref = useRef<THREE.Mesh>(null);
  useFrame((_, d) => {
    if (ref.current) ref.current.rotation.z -= Math.min(d, 0.1) * 0.7;
  });
  return (
    <group position={[at.x, 0, at.z]} rotation={[0, at.rot, 0]} scale={at.s}>
      <mesh ref={ref} geometry={geo} position={MILL_HUB}>
        <meshLambertMaterial vertexColors />
      </mesh>
    </group>
  );
}

// ───────────── Nước ─────────────

const WATER_VERT = `varying vec2 vP; varying float vD; attribute float shore;
void main(){ vP = position.xz; vD = shore; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const WATER_FRAG = `uniform float uT; varying vec2 vP; varying float vD;
float wave(vec2 p){ return sin(p.x*3.1+uT*0.9+sin(p.y*2.3-uT*0.6)*1.2)*0.5+sin(p.y*4.3-uT*1.1+sin(p.x*2.7+uT*0.5)*1.3)*0.5; }
void main(){
  if (vD > 0.0) discard;
  float k = smoothstep(0.0, -0.75, vD);
  vec3 c = mix(vec3(0.16,0.72,0.80), vec3(0.03,0.36,0.70), k);
  float w = wave(vP*1.7);
  c = mix(c, vec3(0.50,0.92,0.95), smoothstep(0.62,0.80,w)*0.55);
  float foam = smoothstep(-0.13,-0.07, vD + sin(uT*1.6+vP.x*5.0+vP.y*4.0)*0.025);
  c = mix(c, vec3(0.93,1.0,1.0), foam);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;
function PondWater({ map }: { map: MapDef }) {
  const p = PONDS[map.id]!;
  // suối chảy ra khỏi khung hình phía trước
  const EDGE = map.depth / 2 + 6;
  const geo = useMemo(() => {
    const x0 = Math.min(p.x - p.rx, p.outX - p.width) - 0.2;
    const x1 = Math.max(p.x + p.rx, p.outX + p.width) + 0.2;
    const z0 = p.z - p.rz - 0.2;
    const N = 54;
    const g = new THREE.PlaneGeometry(1, 1, N, N);
    const pos = g.attributes.position;
    const shore = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const x = x0 + (pos.getX(i) + 0.5) * (x1 - x0);
      const z = z0 + (0.5 - pos.getY(i)) * (EDGE - z0);
      pos.setXYZ(i, x, 0.025, z);
      shore[i] = pondDistance(map, x, z);
    }
    g.setAttribute("shore", new THREE.BufferAttribute(shore, 1));
    g.computeBoundingSphere();
    return g;
  }, [map, p, EDGE]);
  const water = useMemo(() => new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 } }, vertexShader: WATER_VERT, fragmentShader: WATER_FRAG }), []);
  const ref = useRef<THREE.Mesh>(null);
  useFrame((st) => {
    if (ref.current) (ref.current.material as THREE.ShaderMaterial).uniforms.uT.value = st.clock.elapsedTime;
  });
  return <mesh ref={ref} geometry={geo} material={water} />;
}
