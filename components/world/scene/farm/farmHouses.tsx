"use client";
/**
 * Làng Bến Mây — Nhà Vá Gió (nhà Bà Gió Ngân trên sườn đồi bắc, điểm nhấn nhìn thấy từ ruộng) + khói bếp của các nhà chắp vá.
 * Model: scripts/farm-kit.py (fk_windhouse + LOD1 fk_windhouse_l1, cánh guồng fk_windhouse_wheel, fk_cottage đặt trong farmPlaces).
 *  • LOD: gần ≤ 46 m vẽ bản đủ (~8 k tam giác), xa hơn vẽ LOD1 (~1 k); chỉ đổi khi vượt ngưỡng có trễ ±2 m (không nhấp nháy).
 *  • Guồng gió phên tre quay theo gió chung (nhanh hơn khi có cơn gió), cờ / vải phơi / chuông gió lay bằng shader (aSway).
 *  • Khói: hạt mềm bay lên từ miệng ống khói đồng, trôi theo hướng gió, nở to và mờ dần; ban đêm ngả lam xám. Giảm chuyển động: ít
 *    hạt, bay chậm, guồng quay chậm.
 *  • Cửa sổ tròn: vật liệu phát sáng chung (farmGlow) — ấm và sáng hơn về đêm theo LOOK.
 * Ngân sách: 2–3 lệnh vẽ (nhà, phát sáng, guồng) + 1 lệnh khói cho mọi ống khói.
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { COTTAGES, WINDHOUSE, farmGround } from "@/lib/world/farm/farmLayout";
import { fxReducedMotion } from "../../fx/fxClock";
import { WIND } from "../../fx/water";
import { mergePlaced, type Kit } from "./farmKit";
import { farmGlow, farmToon, glowLevel } from "./farmFx";
import { LOOK } from "./farmState";

/** mốc (toạ độ three so với gốc model, chưa xoay) — farm_kit.json anchors */
const ANCHOR = { whSmoke: [-0.73, 8.43, -0.9], whWheel: [2.2, 4.05, 1.21], cotSmoke: [0.65, 5.05, -0.65] } as const;
const rot = (x: number, z: number, r: number) => [x * Math.cos(r) + z * Math.sin(r), -x * Math.sin(r) + z * Math.cos(r)] as const;
export function anchorAt(o: { x: number; z: number; r: number }, a: readonly [number, number, number]) {
  const [ax, az] = rot(a[0], a[2], o.r);
  return new THREE.Vector3(o.x + ax, farmGround(o.x, o.z) + a[1], o.z + az);
}

export function FarmHouses({ kit, ramp, shadows }: { kit: Kit; ramp: THREE.Texture; shadows: boolean }) {
  const mats = useMemo(() => ({ toon: farmToon(ramp), still: farmToon(ramp, false), glow: farmGlow() }), [ramp]);
  const geo = useMemo(() => {
    const at = { x: 0, y: 0, z: 0 };
    return {
      near: mergePlaced(kit, [{ m: "fk_windhouse", ...at }], false),
      nearGlow: mergePlaced(kit, [{ m: "fk_windhouse", ...at }], true),
      far: mergePlaced(kit, [{ m: "fk_windhouse_l1", ...at }], false),
      farGlow: mergePlaced(kit, [{ m: "fk_windhouse_l1", ...at }], true),
      wheel: mergePlaced(kit, [{ m: "fk_windhouse_wheel", ...at }], false),
    };
  }, [kit]);
  useEffect(
    () => () => {
      Object.values(geo).forEach((g) => g?.dispose());
      Object.values(mats).forEach((m) => m.dispose());
    },
    [geo, mats],
  );
  const near = useRef<THREE.Group>(null);
  const far = useRef<THREE.Group>(null);
  const wheel = useRef<THREE.Mesh>(null);
  const st = useRef({ lod: 0, rev: -1, spin: 0 });
  const reduced = useMemo(() => fxReducedMotion(), []);
  const y = farmGround(WINDHOUSE.x, WINDHOUSE.z);
  const hub = useMemo(() => {
    const [x, z] = rot(ANCHOR.whWheel[0], ANCHOR.whWheel[2], WINDHOUSE.r);
    return [x, ANCHOR.whWheel[1], z] as const;
  }, []);
  useFrame(({ camera }, dt) => {
    const o = st.current;
    const d = Math.hypot(camera.position.x - WINDHOUSE.x, camera.position.z - WINDHOUSE.z);
    const want = o.lod === 0 ? (d > 48 ? 1 : 0) : d < 44 ? 0 : 1;
    if (want !== o.lod) o.lod = want;
    if (near.current) near.current.visible = o.lod === 0;
    if (far.current) far.current.visible = o.lod === 1;
    // guồng: tốc độ theo cơn gió (WIND.gust 0…1)
    o.spin += dt * (reduced ? 0.25 : 0.9 + 1.6 * WIND.gust.value);
    if (wheel.current) {
      wheel.current.rotation.z = -o.spin;
      wheel.current.visible = o.lod === 0;
    }
    if (o.rev !== LOOK.rev) {
      o.rev = LOOK.rev;
      glowLevel(mats.glow, LOOK.L.glow);
    }
  });
  return (
    <group name="perf:windhouse" position={[WINDHOUSE.x, y, WINDHOUSE.z]} rotation-y={WINDHOUSE.r}>
      <group ref={near}>
        {geo.near && <mesh geometry={geo.near} material={mats.toon} castShadow={shadows} receiveShadow={shadows} />}
        {geo.nearGlow && <mesh geometry={geo.nearGlow} material={mats.glow} />}
      </group>
      <group ref={far} visible={false}>
        {geo.far && <mesh geometry={geo.far} material={mats.toon} receiveShadow={shadows} />}
        {geo.farGlow && <mesh geometry={geo.farGlow} material={mats.glow} />}
      </group>
      {geo.wheel && <mesh ref={wheel} geometry={geo.wheel} material={mats.still} position={[hub[0], hub[1], hub[2]]} rotation-y={0} castShadow={shadows} />}
      <ChimneySmoke />
    </group>
  );
}

// ───────── khói ống khói (1 lệnh vẽ cho mọi ống) ─────────
const PER = 22;
function ChimneySmoke() {
  const reduced = useMemo(() => fxReducedMotion(), []);
  const emit = useMemo(() => {
    // toạ độ trong hệ của group nhà gió → đổi sang thế giới rồi trừ gốc group (mesh khói con của group, không xoay riêng)
    const base = new THREE.Vector3(WINDHOUSE.x, farmGround(WINDHOUSE.x, WINDHOUSE.z), WINDHOUSE.z);
    const toLocal = (w: THREE.Vector3) => {
      const v = w.clone().sub(base);
      const [x, z] = rot(v.x, v.z, -WINDHOUSE.r);
      return new THREE.Vector3(x, v.y, z);
    };
    return [toLocal(anchorAt(WINDHOUSE, ANCHOR.whSmoke)), ...COTTAGES.map((c) => toLocal(anchorAt(c, ANCHOR.cotSmoke)))];
  }, []);
  const n = emit.length * PER;
  const { geo, mat } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const seed = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      seed[i * 2] = i % PER;
      seed[i * 2 + 1] = Math.floor(i / PER);
    }
    g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 2));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    const m = new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uWind: { value: new THREE.Vector2(1, 0) }, uCol: { value: new THREE.Color("#f4efe6") }, uPx: { value: 900 }, uE: { value: emit }, uSlow: { value: reduced ? 0.35 : 1 } },
      vertexShader: /* glsl */ `attribute vec2 aSeed; uniform float uT; uniform vec2 uWind; uniform float uPx; uniform vec3 uE[${emit.length}]; uniform float uSlow;
        varying float vA; varying float vR;
        void main(){
          float life = 6.0;
          float ph = fract(uT * uSlow / life + aSeed.x / ${PER}.0);
          vec3 e = uE[int(aSeed.y + 0.5)];
          float h = ph * 3.4;
          vec3 p = e + vec3(uWind.x, 0.0, uWind.y) * (ph * ph * 2.2) + vec3(sin(aSeed.x * 2.1 + uT * 0.6) * 0.18 * ph, h, cos(aSeed.x * 1.7 + uT * 0.5) * 0.18 * ph);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float s = 0.45 + ph * 1.6;
          gl_PointSize = uPx * s / -mv.z;
          vA = smoothstep(0.0, 0.08, ph) * (1.0 - smoothstep(0.45, 1.0, ph)) * 0.7;
          vR = aSeed.x;
        }`,
      fragmentShader: /* glsl */ `uniform vec3 uCol; varying float vA; varying float vR;
        void main(){ vec2 q = gl_PointCoord - 0.5; float d = length(q); if (d > 0.5) discard;
          float lump = 0.82 + 0.18 * sin(atan(q.y, q.x) * 3.0 + vR);
          float a = vA * (1.0 - smoothstep(0.22 * lump, 0.5 * lump, d));
          gl_FragColor = vec4(uCol * (0.92 + 0.08 * (0.5 - q.y)), a); }`,
      transparent: true,
      depthWrite: false,
    });
    return { geo: g, mat: m };
  }, [emit, n, reduced]);
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  const night = useRef(-1);
  useFrame((_, dt) => {
    mat.uniforms.uT.value += Math.min(0.1, dt);
    const w = WIND.dir.value;
    // hướng gió trong hệ group (group xoay WINDHOUSE.r)
    const [wx, wz] = rot(w.x, w.y, -WINDHOUSE.r);
    (mat.uniforms.uWind.value as THREE.Vector2).set(wx, wz);
    if (night.current !== LOOK.rev) {
      night.current = LOOK.rev;
      // khói lấy màu trời: ban ngày trắng ngà, chiều tà ấm, đêm lam xám
      // phải tách được khỏi nền trời: xám ấm hơi tối hơn chân trời (ban ngày), sáng hơn trời đêm (ban đêm)
      const c = mat.uniforms.uCol.value as THREE.Color;
      c.set(LOOK.L.sky.hor);
      const lum = c.r * 0.3 + c.g * 0.59 + c.b * 0.11;
      c.lerp(lum > 0.35 ? new THREE.Color("#8d867d") : new THREE.Color("#c9cfdc"), 0.42);
    }
  });
  return <points name="perf:smoke" geometry={geo} material={mat} frustumCulled={false} renderOrder={5} />;
}
