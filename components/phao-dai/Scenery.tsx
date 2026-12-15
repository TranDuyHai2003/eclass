"use client";
/**
 * Cảnh vật trên đảo (PLAN-do-hoa-moi GĐ 3b): cây, nhà, cối xay gió, bụi hoa, đá, bờ đá dọc đường, ao + suối + thác nước.
 * Chỗ đặt lấy từ decor.ts (cố định theo seed). Cây, bụi dựng ở scenery-models.ts; công trình riêng từng bản đồ ở props.tsx; thùng gỗ là KayKit.
 */
import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { MapDef } from "@/lib/phao-dai/map";
import { curbStones, decorPlacements, FACING, LANDSCAPE_AZ, pondDistance, PONDS, type DecorKind, type Placed } from "./decor";
import { windMaterial } from "./Island";
import { useKitGeometry, type KitName } from "./kit";
import { glowMaterial } from "./creatures";
import { outlineMaterial, smoothNormals } from "./outline";
import { PROPS, useProp } from "./props";
import { mistTexture } from "./textures";
import { bushGeometry, curbGeometry, hayGeometry, MILL_HUB, millGeometry, millSailGeometry, pineTree, puffTree } from "./scenery-models";

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _y = new THREE.Vector3(0, 1, 0);
const _c = new THREE.Color();

/** Nhiều bản sao một hình; `lo` / `hi` = màu nhân theo `tone` để mỗi cây một sắc */
function Many({ geo, mat, items, shadow, lo = "#ffffff", hi = "#ffffff", y = 0, outline = 0 }: { geo: THREE.BufferGeometry; mat: THREE.Material; items: Placed[]; shadow: boolean; lo?: string; hi?: string; y?: number; outline?: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const a = new THREE.Color(lo);
    const b = new THREE.Color(hi);
    items.forEach((it, i) => {
      m.setMatrixAt(i, _m.compose(_p.set(it.x, y, it.z), _q.setFromAxisAngle(_y, it.rot), _s.setScalar(it.s)));
      m.setColorAt(i, _c.copy(a).lerp(b, it.tone));
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
    if (!outline) return;
    const o = new THREE.InstancedMesh(smoothNormals(geo), outlineMaterial(outline), 1);
    o.instanceMatrix = m.instanceMatrix;
    o.count = items.length;
    o.frustumCulled = false;
    m.add(o);
    return () => void o.removeFromParent();
  }, [items, lo, hi, y, outline, geo]);
  if (!items.length) return null;
  return <instancedMesh key={items.length} ref={ref} args={[geo, mat, items.length]} castShadow={shadow} receiveShadow={shadow} />;
}

function KitMany({ name, items, shadow }: { name: KitName; items: Placed[]; shadow: boolean }) {
  const { geometry, material } = useKitGeometry(name);
  return <Many geo={geometry} mat={material} items={items} shadow={shadow} lo="#fff3e4" hi="#ffffff" />;
}

const KIT_KIND: Partial<Record<DecorKind, KitName>> = { barrel: "barrel", crate: "crate" };

function Prop({ name, items, shadow }: { name: string; items: Placed[]; shadow: boolean }) {
  return <Many geo={useProp(`canh/${name}`)} mat={glowMaterial()} items={items} shadow={shadow} lo="#e9e4ea" outline={0.026} />;
}

/** Khói bốc từ miệng núi lửa, miệng phun */
function Smoke({ at, top, size, color }: { at: Placed; top: number; size: number; color: string }) {
  const refs = useRef<(THREE.Sprite | null)[]>([]);
  useFrame((st) => {
    refs.current.forEach((s, i) => {
      if (!s) return;
      const k = (st.clock.elapsedTime * 0.14 + i / refs.current.length + at.tone) % 1;
      s.position.set(at.x + k * k * size * 1.2, top + k * size * 2.4, at.z - k * size * 0.5);
      s.scale.setScalar(size * (0.5 + k * 1.3));
      s.material.opacity = Math.min(1, k * 6) * (1 - k) * 0.6;
    });
  });
  return (
    <>
      {[0, 1, 2, 3].map((i) => (
        <sprite key={i} ref={(s) => void (refs.current[i] = s)}>
          <spriteMaterial map={mistTexture()} color={color} transparent depthWrite={false} />
        </sprite>
      ))}
    </>
  );
}

/** Màu tán lá theo bản đồ: [chân tán, ngọn] */
const LEAF: Record<string, Partial<Record<DecorKind, [string, string]>>> = {
  valley: { puff: ["#2f8a3c", "#b4e455"], puffPink: ["#d0558c", "#ffc4dd"], puffGold: ["#d9772b", "#ffd75e"], pine: ["#1f7a55", "#7fd06a"] },
  mist: { puff: ["#3c8f74", "#b5e0a8"], pine: ["#2a6f74", "#93cfae"] },
  lava: { puffGold: ["#a83a1e", "#ff9d3c"] },
};

/** Đá bờ đường: [tối, sáng] */
const CURB: Record<string, [string, string]> = { valley: ["#d8c7a8", "#fff2d8"], mist: ["#b9bfcc", "#eef2f8"], lava: ["#8a6a5c", "#c9a48c"] };

/** `hide` = bỏ bớt vật che khung hình (màn chọn); `az` = góc máy quay, để nhà cửa, tượng quay mặt ra người xem */
export function Scenery({ map, high, hide, az = LANDSCAPE_AZ }: { map: MapDef; high: boolean; az?: number; hide?: (x: number, z: number) => boolean }) {
  const place = useMemo(() => {
    const turn = az - LANDSCAPE_AZ;
    return new Map([...decorPlacements(map)].map(([k, list]) => [k, list.filter((p) => !hide?.(p.x, p.z)).map((p) => (FACING.has(k) && turn ? { ...p, rot: p.rot + turn } : p))]));
  }, [map, hide, az]);
  const curbs = useMemo(() => curbStones(map), [map]);
  const geos = useMemo(() => {
    const leaf = LEAF[map.id] ?? LEAF.valley;
    const g: Partial<Record<DecorKind, THREE.BufferGeometry>> = {
      bush: bushGeometry(),
      hay: hayGeometry(),
      mill: millGeometry(),
    };
    for (const k of ["puff", "puffPink", "puffGold"] as const) if (leaf[k]) g[k] = puffTree(...leaf[k]!, k.length);
    if (leaf.pine) g.pine = pineTree(...leaf.pine);
    return g;
  }, [map.id]);
  const props = PROPS[map.id] ?? PROPS.valley;
  const curb = useMemo(() => curbGeometry(), []);
  const mats = useMemo(
    () => ({
      leaf: windMaterial(1.5, "leaf", 0.55),
      solid: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }),
    }),
    [],
  );
  const [curbLo, curbHi] = CURB[map.id] ?? CURB.valley;
  return (
    <group>
      {[...place.entries()].map(([kind, items]) => {
        const kit = KIT_KIND[kind];
        if (kit) return <KitMany key={kind} name={kit} items={items} shadow={high} />;
        const files = props[kind];
        if (files) return files.map((f, i) => <Prop key={f} name={f} items={items.filter((_, k) => k % files.length === i)} shadow={high} />);
        const geo = geos[kind];
        if (!geo) return null;
        const leafy = kind.startsWith("puff") || kind === "pine" || kind === "bush";
        return <Many key={kind} geo={geo} mat={leafy ? mats.leaf : mats.solid} items={items} shadow={high} lo={leafy ? "#dfe6d2" : "#ffffff"} outline={kind === "mill" ? 0.032 : 0} />;
      })}
      {(place.get("mill") ?? []).map((m, i) => (
        <Sails key={i} at={m} shadow={high} />
      ))}
      {(place.get("volcano") ?? []).map((m, i) => (
        <Smoke key={i} at={m} top={2.3 * m.s} size={1.5} color="#c99aa0" />
      ))}
      {(place.get("vent") ?? []).slice(0, high ? 4 : 0).map((m, i) => (
        <Smoke key={i} at={m} top={0.4 * m.s} size={0.5} color="#f0b8a0" />
      ))}
      <Many geo={curb} mat={mats.solid} items={curbs} shadow={high} lo={curbLo} hi={curbHi} />
      {PONDS[map.id] && <PondWater map={map} />}
    </group>
  );
}

function Sails({ at, shadow }: { at: Placed; shadow: boolean }) {
  const geo = useMemo(() => millSailGeometry(), []);
  const ref = useRef<THREE.Mesh>(null);
  useFrame((_, d) => {
    if (ref.current) ref.current.rotation.z -= Math.min(d, 0.1) * 0.7;
  });
  return (
    <group position={[at.x, 0, at.z]} rotation={[0, at.rot, 0]} scale={at.s}>
      <mesh ref={ref} geometry={geo} position={MILL_HUB} castShadow={shadow}>
        <meshStandardMaterial vertexColors roughness={0.9} />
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
const FALL_VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const FALL_FRAG = `uniform float uT; varying vec2 vUv;
void main(){
  float y = 1.0 - vUv.y;
  float s = sin(vUv.x*34.0 + sin(vUv.x*11.0)*3.0);
  float flow = sin((y*9.0 - uT*5.0) + s*1.6 + vUv.x*13.0);
  vec3 c = mix(vec3(0.12,0.58,0.82), vec3(0.62,0.93,0.98), smoothstep(-0.2,0.9,flow));
  c = mix(c, vec3(0.95,1.0,1.0), smoothstep(0.14,0.0,y) + smoothstep(0.72,0.98,flow)*0.6);
  float edge = smoothstep(0.0,0.10,vUv.x)*smoothstep(1.0,0.90,vUv.x);
  gl_FragColor = vec4(c, edge * smoothstep(1.0,0.35,y));
  #include <colorspace_fragment>
}`;

function PondWater({ map }: { map: MapDef }) {
  const p = PONDS[map.id]!;
  const EDGE = map.depth / 2 + 0.36;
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
  const fall = useMemo(() => {
    const H = 4.2;
    const g = new THREE.PlaneGeometry(p.width, H, 6, 10);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = H / 2 - pos.getY(i);
      pos.setXYZ(i, p.outX + pos.getX(i) * (1 + y * 0.05), 0.02 - y, EDGE + 0.12 * Math.min(1, y * 3) + 0.03 * y);
    }
    return g;
  }, [p, EDGE]);
  const water = useMemo(() => new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 } }, vertexShader: WATER_VERT, fragmentShader: WATER_FRAG }), []);
  const fallMat = useMemo(() => new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 } }, vertexShader: FALL_VERT, fragmentShader: FALL_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide }), []);
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  useFrame((st) => {
    for (const m of refs.current) if (m) (m.material as THREE.ShaderMaterial).uniforms.uT.value = st.clock.elapsedTime;
  });
  return (
    <group>
      <mesh ref={(m) => void (refs.current[0] = m)} geometry={geo} material={water} />
      <mesh ref={(m) => void (refs.current[1] = m)} geometry={fall} material={fallMat} />
    </group>
  );
}
