"use client";
/**
 * Cổng Mây — lối lên Làng Bến Mây ở mép đông Quảng trường: model Blender `hx_farm_gate` (props/hub_farm_gate.glb,
 * scripts/hub-farm-gate.py) + atlas vẽ tay (props/hub_farm_gate.webp — texture Codex nướng chung một ảnh).
 *  • vật liệu: toon dải mềm (vùng tối ngả tím lilac, không nhựa — skill farm-ghibli-look §6) × atlas × AO nướng (COLOR_0.rgb);
 *    lá tre / chùm hoa là thẻ alpha (alphaTest); tre, tán anh đào, tua rơm lay theo trường gió chung WIND (COLOR_0.a = trọng số);
 *  • động: bánh xe nước quay, chuông gió lắc theo cơn gió, mây thấp nhấp nhô, nước chảy thành sọc dọc dòng, cánh hoa anh đào
 *    bay theo gió, đèn lồng sáng hơn khi về đêm (DAY.night, không nhấp nháy);
 *  • giảm chuyển động (fxReducedMotion): mọi thứ đứng yên, không có cánh hoa.
 * Bấm F → chuyến đi tới "farm" (vị trí FARM_DOOR ở lib/world/hubLayout.ts). Gắn trong scene/Hub.tsx.
 */
import { useEffect, useMemo, useRef } from "react";
import { useGLTF, useTexture } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { worldAsset } from "@/lib/world/avatars";
import { FARM_DOOR } from "@/lib/world/hubLayout";
import { MagicCircle } from "../../fx/Effects";
import { fxReducedMotion } from "../../fx/fxClock";
import { WIND } from "../../fx/water";
import { DAY } from "../../fx/dayState";
import { useWorld } from "../../store";
import { Label3D } from "../../ui/Labels";
import { FARM_GATE_ATLAS, FARM_GATE_GLB, GATE_TOP, PETALS, SAKURA, WHEEL, chimeSwing, cloudDrift, lanternGlow, wheelAngle } from "./farmGateRig";

/** dải toon mềm: tối = lilac (≈ 0,72), sáng = trắng; chuyển êm (bề rộng ~0,3) thay vì hai bậc gắt */
function softRamp(): THREE.DataTexture {
  const N = 32;
  const d = new Uint8Array(N * 4);
  const shade = [0.7, 0.71, 0.86];
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1);
    const k = Math.min(1, Math.max(0, (t - 0.3) / 0.32));
    const s = k * k * (3 - 2 * k);
    d.set([...shade.map((c) => (c + (1 - c) * s) * 255), 255], i * 4);
  }
  const tex = new THREE.DataTexture(d, N, 1, THREE.RGBAFormat);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Hình học GLB (meshopt + lượng tử hoá: vị trí SHORT, node mang tỉ lệ giải lượng tử) → float thường, áp ma trận node vào đỉnh
 * (để lay gió tính bằng mét); COLOR_0 RGBA → `color` (3) + `aSway` (1) (alpha màu đỉnh không lọt vào alphaTest).
 */
function prepMesh(mesh: THREE.Mesh, M: THREE.Matrix4): THREE.BufferGeometry {
  const src = mesh.geometry as THREE.BufferGeometry;
  const P = src.getAttribute("position");
  const N = src.getAttribute("normal");
  const UV = src.getAttribute("uv");
  const C = src.getAttribute("color");
  const n = P.count;
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  const uv = new Float32Array(n * 2);
  const col = new Float32Array(n * 3);
  const sw = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = P.getX(i);
    pos[i * 3 + 1] = P.getY(i);
    pos[i * 3 + 2] = P.getZ(i);
    if (N) {
      nor[i * 3] = N.getX(i);
      nor[i * 3 + 1] = N.getY(i);
      nor[i * 3 + 2] = N.getZ(i);
    }
    if (UV) {
      uv[i * 2] = UV.getX(i);
      uv[i * 2 + 1] = UV.getY(i);
    }
    if (C) {
      col[i * 3] = C.getX(i);
      col[i * 3 + 1] = C.getY(i);
      col[i * 3 + 2] = C.getZ(i);
      sw[i] = C.itemSize > 3 ? C.getW(i) : 0;
    } else col.fill(1, i * 3, i * 3 + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.setAttribute("aSway", new THREE.BufferAttribute(sw, 1));
  if (src.index) g.setIndex(new THREE.BufferAttribute(Uint32Array.from(src.index.array as ArrayLike<number>), 1));
  for (const gr of src.groups) g.addGroup(gr.start, gr.count, gr.materialIndex);
  g.applyMatrix4(M);
  if (!N) g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

type Rig = {
  root: THREE.Object3D;
  wheel?: THREE.Object3D;
  chime?: THREE.Object3D;
  cloud?: THREE.Object3D;
  cloudRest: THREE.Vector3;
  owned: { dispose(): void }[];
  waterT: { value: number };
  motion: { value: number };
  glow: THREE.MeshBasicMaterial;
  water: THREE.MeshBasicMaterial;
};

function buildRig(scene: THREE.Object3D, atlas: THREE.Texture): Rig | null {
  const src = scene.getObjectByName("hx_farm_gate");
  if (!src) return null;
  const root = src.clone(true);
  root.position.set(0, 0, 0);
  root.rotation.set(0, 0, 0);
  const owned: { dispose(): void }[] = [];
  const ramp = softRamp();
  owned.push(ramp);
  const motion = { value: 1 };
  const waterT = { value: 0 };
  const paint = new THREE.MeshToonMaterial({ map: atlas, vertexColors: true, gradientMap: ramp, alphaTest: 0.5 });
  paint.name = "farmgate-paint";
  paint.onBeforeCompile = (sh) => {
    sh.uniforms.uT = WIND.t;
    sh.uniforms.uWindDir = WIND.dir;
    sh.uniforms.uGust = WIND.gust;
    sh.uniforms.uMotion = motion;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aSway; uniform float uT; uniform vec2 uWindDir; uniform float uGust; uniform float uMotion;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
{
  // lay theo trường gió chung: pha theo vị trí (sóng gió chạy qua khóm tre / tán), biên độ = trọng số đỉnh (gốc 0 → ngọn 1)
  float ph = dot(position.xz, vec2(0.31, 0.23)) + uT * 1.5;
  float g = 0.55 + 0.7 * uGust;
  float a = aSway * uMotion * g * (0.62 * sin(ph) + 0.3 * sin(ph * 2.3 + position.y * 0.9)) * 0.22;
  transformed.xz += uWindDir * a;
  transformed.y -= abs(a) * 0.15;
}`,
      );
  };
  paint.customProgramCacheKey = () => "farmgate-paint-v1";
  const glow = new THREE.MeshBasicMaterial({ map: atlas, toneMapped: false });
  glow.name = "farmgate-glow";
  const water = new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true });
  water.name = "farmgate-water";
  water.onBeforeCompile = (sh) => {
    sh.uniforms.uWT = waterT;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aSway; varying float vS;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvS = aSway;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uWT; varying float vS;")
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
{
  // sọc bọt trôi dọc dòng (vS = toạ độ dọc dòng 0…1 từ máng → thác)
  float st = smoothstep(0.72, 1.0, 0.5 + 0.5 * sin(vS * 95.0 - uWT * 5.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.99, 0.96), st * 0.45);
}`,
      );
  };
  water.customProgramCacheKey = () => "farmgate-water-v1";
  owned.push(paint, glow, water);
  // ma trận từ lưới lên tới pivot gần nhất (gốc / trục bánh xe / điểm treo chuông): GLTFLoader đặt tỉ lệ giải lượng tử ở node
  // lưới — hoặc ở Group cha khi lưới có hai vật liệu (thân tĩnh) → nướng cả chuỗi vào đỉnh rồi đưa các node đó về đơn vị
  const PIVOTS = new Set(["hx_farm_gate", "hfm_wheel", "hfm_chime"]);
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
  });
  const reset = new Set<THREE.Object3D>();
  const mats = new Map<THREE.Mesh, THREE.Matrix4>();
  for (const m of meshes) {
    const M = new THREE.Matrix4();
    for (let o: THREE.Object3D | null = m; o && !PIVOTS.has(o.name); o = o.parent) {
      o.updateMatrix();
      M.premultiply(o.matrix);
      reset.add(o);
    }
    mats.set(m, M);
  }
  for (const o of reset) {
    o.position.set(0, 0, 0);
    o.quaternion.identity();
    o.scale.set(1, 1, 1);
  }
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const g = prepMesh(m, mats.get(m) ?? new THREE.Matrix4());
    owned.push(g);
    m.geometry = g;
    const isWater = m.name.startsWith("hfm_water") || m.parent?.name === "hfm_water";
    const conv = (mat: THREE.Material) => (mat.name.startsWith("glow") ? glow : isWater ? water : paint);
    m.material = Array.isArray(m.material) ? m.material.map(conv) : conv(m.material);
  });
  const cloud = root.getObjectByName("hfm_cloud") ?? undefined;
  return {
    root,
    wheel: root.getObjectByName("hfm_wheel") ?? undefined,
    chime: root.getObjectByName("hfm_chime") ?? undefined,
    cloud,
    cloudRest: cloud ? cloud.position.clone() : new THREE.Vector3(),
    owned,
    waterT,
    motion,
    glow,
    water,
  };
}

/** cánh hoa anh đào: hạt tự chạy trong vertex shader (rơi + trôi theo gió, quay vòng), một lệnh vẽ */
function petalMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uScale: { value: 300 }, uWind: WIND.dir },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uT; uniform float uScale; uniform vec2 uWind;
      varying float vA; varying float vR;
      void main(){
        float life = fract(uT * 0.06 + aSeed);
        float s1 = fract(aSeed * 7.13), s2 = fract(aSeed * 3.71);
        vec3 p = position;
        p.xz += uWind * life * 6.0 + vec2(sin(uT * 0.9 + aSeed * 30.0), cos(uT * 0.7 + aSeed * 17.0)) * 0.35 * life;
        p.y -= life * (4.6 + s1 * 1.5);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (0.07 + 0.04 * s2) * uScale / -mv.z;
        vA = smoothstep(0.0, 0.1, life) * (1.0 - smoothstep(0.8, 1.0, life));
        vR = uT * (1.5 + s2 * 2.0) + aSeed * 6.0;
      }`,
    fragmentShader: /* glsl */ `
      varying float vA; varying float vR;
      void main(){
        vec2 q = gl_PointCoord * 2.0 - 1.0;
        float c = cos(vR), s = sin(vR);
        q = mat2(c, -s, s, c) * q;
        // cánh hình giọt dẹt (không tròn)
        float d = (q.x * q.x) / 0.35 + (q.y + 0.25 * q.x * q.x) * (q.y + 0.25 * q.x * q.x);
        if (d > 1.0 || vA < 0.02) discard;
        gl_FragColor = vec4(mix(vec3(1.0, 0.78, 0.86), vec3(1.0, 0.92, 0.95), 1.0 - d), 1.0);
      }`,
  });
}

function GateModel() {
  const gltf = useGLTF(worldAsset(FARM_GATE_GLB));
  const atlas = useTexture(worldAsset(FARM_GATE_ATLAS));
  const tex = useMemo(() => {
    atlas.flipY = false;
    atlas.colorSpace = THREE.SRGBColorSpace;
    atlas.anisotropy = 4;
    atlas.needsUpdate = true;
    return atlas;
  }, [atlas]);
  const rig = useMemo(() => buildRig(gltf.scene, tex), [gltf, tex]);
  const petals = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(PETALS * 3);
    const seed = new Float32Array(PETALS);
    for (let i = 0; i < PETALS; i++) {
      seed[i] = i / PETALS + (((i * 7919) % 97) / 97) * 0.02;
      const a = i * 2.39;
      const r = 0.6 + 1.0 * (((i * 31) % 11) / 11);
      pos[i * 3] = SAKURA[0] + Math.cos(a) * r;
      pos[i * 3 + 1] = SAKURA[1] + (((i * 17) % 7) / 7 - 0.5) * 1.2;
      pos[i * 3 + 2] = SAKURA[2] + Math.sin(a) * r * 0.8;
    }
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(SAKURA[0], SAKURA[1] - 2.5, SAKURA[2]), 8);
    return { geo: g, mat: petalMaterial() };
  }, []);
  useEffect(
    () => () => {
      petals.geo.dispose();
      petals.mat.dispose();
      rig?.owned.forEach((o) => o.dispose());
    },
    [petals, rig],
  );
  const axis = useMemo(() => new THREE.Vector3(...WHEEL.axis).normalize(), []);
  const petalRef = useRef<THREE.Points>(null);
  const st = useRef({ t: 0 });
  useFrame(({ camera, size, viewport }, rawDt) => {
    if (!rig) return;
    const dt = Math.min(rawDt, 0.1);
    const still = fxReducedMotion();
    const s = st.current;
    if (!still) s.t += dt;
    const t = s.t;
    rig.motion.value = still ? 0 : 1;
    rig.waterT.value = t;
    if (rig.wheel) rig.wheel.quaternion.setFromAxisAngle(axis, wheelAngle(t));
    if (rig.chime) {
      const c = chimeSwing(t, still ? 0 : WIND.gust.value);
      rig.chime.rotation.set(still ? 0 : c.x, 0, still ? 0 : c.z);
    }
    if (rig.cloud) {
      const d = cloudDrift(t);
      rig.cloud.position.set(rig.cloudRest.x + d.x, rig.cloudRest.y + d.y, rig.cloudRest.z);
    }
    // đèn lồng ấm hơn khi về đêm; nước / mây theo độ sáng môi trường
    rig.glow.color.setScalar(lanternGlow(DAY.night.value) * 1.25);
    rig.water.color.setScalar(0.55 + 0.45 * DAY.level.value);
    const pt = petalRef.current;
    if (pt) {
      pt.visible = !still;
      const fov = ((camera as THREE.PerspectiveCamera).fov ?? 45) * (Math.PI / 180);
      petals.mat.uniforms.uScale.value = (size.height * viewport.dpr) / (2 * Math.tan(fov / 2));
      petals.mat.uniforms.uT.value = t;
    }
  });
  if (!rig) return null;
  return (
    <>
      <primitive object={rig.root} />
      <points ref={petalRef} geometry={petals.geo} material={petals.mat} />
    </>
  );
}

export function FarmGate() {
  const vi = useWorld((s) => s.lang === "vi");
  const d = FARM_DOOR;
  // nhãn: trước mái, trên vòng Bánh Xe Mùa
  const lz = 1.3;
  const lx = d.dx + Math.sin(d.yaw) * lz;
  const lzW = d.dz + Math.cos(d.yaw) * lz;
  return (
    <group name="perf:farmGate">
      <group position={[d.dx, 0, d.dz]} rotation-y={d.yaw}>
        <GateModel />
      </group>
      <MagicCircle radius={2.1} position={[d.x, 0.05, d.z]} color="#9fe3a6" color2="#ffc9dd" intensity={0.7} spin={0.4} />
      <Label3D text={vi ? "Làng Bến Mây" : "Ben May Village"} position={[lx, GATE_TOP + 0.9, lzW]} maxDist={70} />
    </group>
  );
}

