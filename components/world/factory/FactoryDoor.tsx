"use client";
/**
 * Cổng Bến Bình Lưu ở Quảng trường (lượt 2): lầu cổng xưởng cơ giới — model Blender `hx_factory_gate`
 * (props/hub_factory_gate.glb, scripts/hub-factory-gate.py) + chuyển động bằng code trên các node pivot (factoryGateRig.ts):
 *  • cụm bánh răng ăn khớp đúng tỉ số số răng, tay quay – con trượt kéo pít-tông dọc trụ, quạt, đèn xoay, ra-đa, quạt mái;
 *  • cẩu tháp quay cần (chỉ ra phía sau, không quét qua sân) + xe con chạy dọc cần; kiện hàng chạy trên cầu băng tải trên cao;
 *  • hơi nước ở đỉnh ống khói (hạt rẻ, một lệnh vẽ); đèn báo hàng không chớp ≤ 1 lần / giây;
 *  • cửa cuốn kéo lên khi người chơi lại gần (≤ 30 m) → lộ XƯỞNG BÊN TRONG (cảnh 3D dựng sẵn, ánh sáng nướng Cycles) chỉ vẽ trong
 *    ô cửa bằng stencil (lan can / mặt sân Quảng trường xuyên qua chỗ nhà xưởng không lộ ra): băng tải bước, búa dập, tay gắp,
 *    cẩu trục, kiện hàng đi sâu vào trong rồi chìm vào ánh sáng cửa cuối xưởng.
 * Xa > 42 m: bản LOD1 một lưới, tắt mọi chuyển động trừ hơi nước. Giảm chuyển động (fxReducedMotion): đứng yên, cửa mở tức thì.
 * Bấm F → lỗ sâu tới vùng "factory" (vị trí FACTORY_DOOR ở lib/world/hubLayout.ts). Gắn trong scene/Hub.tsx.
 */
import { useEffect, useMemo, useRef } from "react";
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { worldAsset } from "@/lib/world/avatars";
import { FACTORY_DOOR } from "@/lib/world/hubLayout";
import { toonize } from "../fx/glbToon";
import { MagicCircle } from "../fx/Effects";
import { GRADIENT } from "../fx/shaders";
import { fxReducedMotion } from "../fx/fxClock";
import { useWorld } from "../store";
import { Label3D } from "../ui/Labels";
import {
  BAKE_GAIN,
  BRIDGE,
  DOOR,
  LINE,
  LOD_FAR,
  LOD_NEAR,
  PIVOT,
  STACK_TOP,
  TROLLEY_REST,
  blinkOn,
  bridgeCrate,
  craneMotion,
  crank,
  doorStep,
  doorTarget,
  gearAngles,
  lineCrate,
  lineCycle,
} from "./factoryGateRig";

const N_BRIDGE = 6;
const N_STEAM = 26;
const STENCIL_REF = 1;

/** nhãn: trước mái hắt, dưới hộp đèn huy hiệu (tầm nhìn người đứng gần vẫn thấy; không bị nút HUD góc trên che) */
const LABEL_LOCAL = { y: 5.0, z: 1.4 };

type Rig = {
  root: THREE.Object3D;
  lod0: THREE.Group;
  lod1: THREE.Object3D | null;
  node: (n: string) => THREE.Object3D | undefined;
  interior: THREE.Object3D[];
  blinkMats: THREE.MeshBasicMaterial[];
  crateGeo: THREE.BufferGeometry;
  crateMat: THREE.Material;
  inCrateMat: THREE.MeshBasicMaterial;
  owned: THREE.Material[];
};

function stencilize(m: THREE.Material) {
  m.stencilWrite = true;
  m.stencilRef = STENCIL_REF;
  m.stencilFunc = THREE.EqualStencilFunc;
  m.stencilZPass = THREE.KeepStencilOp;
  m.stencilFail = THREE.KeepStencilOp;
}

/** dựng giàn từ GLB: toonize, gom LOD0 vào một nhóm, đổi vật liệu xưởng trong (ánh sáng nướng) sang MeshBasic + stencil */
function buildRig(glb: THREE.Object3D): Rig | null {
  const src = glb.getObjectByName("hx_factory_gate");
  if (!src) return null;
  const root = toonize(src);
  const owned: THREE.Material[] = [];
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (m) (Array.isArray(m) ? m : [m]).forEach((x) => owned.push(x));
  });
  const lod1 = root.getObjectByName("hfg_lod1") ?? null;
  const lod0 = new THREE.Group();
  lod0.name = "hfg_lod0";
  for (const c of [...root.children]) if (c !== lod1) lod0.add(c);
  root.add(lod0);
  if (lod1) lod1.visible = false;
  const byName = new Map<string, THREE.Object3D>();
  root.traverse((o) => {
    if (o.name && !byName.has(o.name)) byName.set(o.name, o);
  });
  const node = (n: string) => byName.get(n);
  // xưởng trong: màu đỉnh = ánh sáng nướng ÷ BAKE_GAIN → MeshBasic (không chiếu sáng lại), chỉ vẽ trong ô cửa (stencil)
  const interior: THREE.Object3D[] = [];
  for (const n of ["hfg_inside", "hfg_iram", "hfg_iarm", "hfg_icrane"]) {
    const o = node(n);
    if (!o) continue;
    interior.push(o);
    o.traverse((x) => {
      const mesh = x as THREE.Mesh;
      if (!mesh.isMesh) return;
      const swap = (mat: THREE.Material) => {
        let out = mat;
        if (mat.name.startsWith("bake_")) {
          out = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(BAKE_GAIN, BAKE_GAIN, BAKE_GAIN) });
          out.name = mat.name;
          owned.push(out);
        }
        stencilize(out);
        return out;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
      mesh.renderOrder = 3;
    });
  }
  // đèn chớp: vật liệu riêng (đổi độ sáng theo nhịp)
  const blinkMats: THREE.MeshBasicMaterial[] = [];
  node("hfg_blink")?.traverse((x) => {
    const mesh = x as THREE.Mesh;
    if (!mesh.isMesh) return;
    const m = mesh.material as THREE.MeshBasicMaterial;
    m.userData.base = m.color.clone();
    blinkMats.push(m);
  });
  // kiện hàng mẫu → hình cho InstancedMesh (cầu băng tải ngoài + băng trong xưởng)
  const crateNode = node("hfg_crate");
  let crateGeo: THREE.BufferGeometry | null = null;
  let crateMat: THREE.Material | null = null;
  crateNode?.traverse((x) => {
    const mesh = x as THREE.Mesh;
    if (mesh.isMesh && !crateGeo) {
      crateGeo = mesh.geometry;
      crateMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    }
  });
  if (crateNode) crateNode.visible = false;
  if (!crateGeo || !crateMat) return null;
  const inCrateMat = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.15, 1.12, 1.08) });
  stencilize(inCrateMat);
  owned.push(inCrateMat);
  return { root, lod0, lod1, node, interior, blinkMats, crateGeo, crateMat, inCrateMat, owned };
}

/** hơi nước: hạt tự chạy trong vertex shader (vị trí = hàm của thời gian + hạt giống), một lệnh vẽ */
function steamMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uScale: { value: 300 } },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uT; uniform float uScale;
      varying float vA;
      void main(){
        float life = fract(uT * 0.16 + aSeed);
        vec3 p = position;
        float s1 = fract(aSeed * 7.13), s2 = fract(aSeed * 3.71);
        p.y += life * 4.2;
        p.x += life * (1.6 + s1 * 0.8) + sin(uT * 0.7 + aSeed * 20.0) * 0.25 * life;
        p.z += (s2 - 0.5) * 1.2 * life;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (0.7 + life * 2.6) * uScale / -mv.z;
        vA = smoothstep(0.0, 0.08, life) * (1.0 - life) * 0.55;
      }`,
    fragmentShader: /* glsl */ `
      varying float vA;
      void main(){
        vec2 q = gl_PointCoord * 2.0 - 1.0;
        float d = dot(q, q);
        if (d > 1.0) discard;
        float a = vA * (1.0 - d) * (1.0 - d);
        gl_FragColor = vec4(vec3(0.97, 0.98, 1.0), a);
      }`,
    transparent: true,
    depthWrite: false,
  });
}

function GateRig() {
  // gốc tải asset chỉ biết lúc chạy (CDN ở production) → lấy URL lúc dùng
  const glb = useGLTF(worldAsset("props/hub_factory_gate.glb")).scene;
  const rig = useMemo(() => buildRig(glb), [glb]);
  const d = FACTORY_DOOR;
  // cổng stencil: vùng ô cửa ghi stencil = 1 rồi đặt độ sâu về xa nhất ở đó → xưởng trong vẽ đè lên lan can / sân xuyên qua
  const mask = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        colorWrite: false,
        depthWrite: false,
        stencilWrite: true,
        stencilRef: STENCIL_REF,
        stencilFunc: THREE.AlwaysStencilFunc,
        stencilZPass: THREE.ReplaceStencilOp,
      }),
    [],
  );
  const resetDepth = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: "void main(){ vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = vec4(p.xy, p.w, p.w); }",
        fragmentShader: "void main(){ gl_FragColor = vec4(0.0); }",
        colorWrite: false,
        depthWrite: true,
        depthFunc: THREE.AlwaysDepth,
        stencilWrite: true,
        stencilRef: STENCIL_REF,
        stencilFunc: THREE.EqualStencilFunc,
        stencilZPass: THREE.KeepStencilOp,
      }),
    [],
  );
  const steam = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(N_STEAM * 3);
    const seed = new Float32Array(N_STEAM);
    for (let i = 0; i < N_STEAM; i++) {
      seed[i] = i / N_STEAM + (((i * 7919) % 97) / 97) * 0.03;
      pos[i * 3] = STACK_TOP[0] + (((i * 31) % 7) / 7 - 0.5) * 0.4;
      pos[i * 3 + 1] = STACK_TOP[1];
      pos[i * 3 + 2] = STACK_TOP[2] + (((i * 17) % 5) / 5 - 0.5) * 0.4;
    }
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(STACK_TOP[0] + 2, STACK_TOP[1] + 2.5, STACK_TOP[2]), 6);
    return { geo: g, mat: steamMaterial() };
  }, []);
  useEffect(
    () => () => {
      mask.dispose();
      resetDepth.dispose();
      steam.geo.dispose();
      steam.mat.dispose();
      rig?.owned.forEach((m) => m.dispose());
    },
    [mask, resetDepth, steam, rig],
  );

  const bridgeRef = useRef<THREE.InstancedMesh>(null);
  const lineRef = useRef<THREE.InstancedMesh>(null);
  const portalRef = useRef<THREE.Group>(null);
  const st = useRef({ t: 0, open: 0, far: false });
  const M = useMemo(() => new THREE.Matrix4(), []);
  const Q = useMemo(() => new THREE.Quaternion(), []);
  const P = useMemo(() => new THREE.Vector3(), []);
  const S = useMemo(() => new THREE.Vector3(), []);
  const rest = useMemo(() => {
    // vị trí nghỉ của các pivot (GLB) — chuyển động = nghỉ + lệch
    const r: Record<string, THREE.Vector3> = {};
    if (rig) for (const n of ["shutter", "slide", "rod", "trolley", "iram", "icrane"]) r[n] = rig.node(`hfg_${n}`)?.position.clone() ?? new THREE.Vector3();
    return r;
  }, [rig]);

  useFrame(({ camera, size, viewport }, rawDt) => {
    if (!rig) return;
    // cỡ hạt hơi nước theo mét: px = cỡ · (cao khung hình px / 2) / (tan(fov/2) · độ sâu)
    const fov = ((camera as THREE.PerspectiveCamera).fov ?? 45) * (Math.PI / 180);
    steam.mat.uniforms.uScale.value = (size.height * viewport.dpr) / (2 * Math.tan(fov / 2));
    const dt = Math.min(rawDt, 0.1);
    const still = fxReducedMotion();
    const s = st.current;
    if (!still) s.t += dt;
    steam.mat.uniforms.uT.value = s.t;
    const p = useWorld.getState().player;
    // LOD theo khoảng cách máy quay ↔ cổng (có trễ)
    const cd = Math.hypot(camera.position.x - d.dx, camera.position.z - d.dz);
    s.far = s.far ? cd > LOD_NEAR : cd > LOD_FAR;
    rig.lod0.visible = !s.far;
    if (rig.lod1) rig.lod1.visible = s.far;
    // cửa cuốn: mở dần khi người chơi lại gần điểm bấm F
    s.open = doorStep(s.open, doorTarget(Math.hypot(p.x - d.x, p.z - d.z)), dt, still);
    const shutter = rig.node("hfg_shutter");
    if (shutter) shutter.position.y = rest.shutter.y + DOOR.lift * s.open;
    const inside = !s.far && s.open > 0.015;
    for (const o of rig.interior) o.visible = inside;
    if (portalRef.current) portalRef.current.visible = inside;
    if (lineRef.current) lineRef.current.visible = inside;
    if (bridgeRef.current) bridgeRef.current.visible = !s.far;
    if (s.far) return;
    const t = s.t;
    // bánh răng + tay quay – con trượt
    const a = t * 0.55;
    const g = gearAngles(a);
    const gA = rig.node("hfg_gearA");
    const gB = rig.node("hfg_gearB");
    const gC = rig.node("hfg_gearC");
    if (gA) gA.rotation.z = g.a;
    if (gB) gB.rotation.z = g.b;
    if (gC) gC.rotation.z = g.c;
    const k = crank(a);
    const slide = rig.node("hfg_slide");
    const rod = rig.node("hfg_rod");
    if (slide) slide.position.y = rest.slide.y + k.slideDy;
    if (rod) {
      rod.position.y = rest.rod.y + k.slideDy;
      rod.rotation.z = k.rodAngle;
    }
    const fan = rig.node("hfg_fan");
    if (fan) fan.rotation.z = -t * 4.2;
    const beacon = rig.node("hfg_beacon");
    if (beacon) beacon.rotation.y = t * 2.4;
    const radar = rig.node("hfg_radar");
    if (radar) radar.rotation.y = t * 0.8;
    const rfan = rig.node("hfg_rfan");
    if (rfan) rfan.rotation.y = t * 5;
    const cm = craneMotion(t);
    const slew = rig.node("hfg_slew");
    if (slew) slew.rotation.y = cm.slew;
    const trolley = rig.node("hfg_trolley");
    if (trolley) trolley.position.x = rest.trolley.x + cm.trolley;
    // đèn báo hàng không (giảm chuyển động: sáng đều, không chớp)
    const on = still || blinkOn(t);
    for (const m of rig.blinkMats) m.color.copy(m.userData.base as THREE.Color).multiplyScalar(on ? 1 : 0.12);
    // kiện trên cầu băng tải
    const bm = bridgeRef.current;
    if (bm) {
      for (let i = 0; i < N_BRIDGE; i++) {
        const c = bridgeCrate(i, t, N_BRIDGE);
        P.set(c.x, BRIDGE.beltY, BRIDGE.z);
        S.setScalar(Math.max(0.001, c.s));
        Q.identity();
        bm.setMatrixAt(i, M.compose(P, Q, S));
      }
      bm.instanceMatrix.needsUpdate = true;
    }
    if (!inside) return;
    // xưởng trong: băng bước + búa dập + tay gắp + cẩu trục
    const lc = lineCycle(t);
    const ram = rig.node("hfg_iram");
    if (ram) ram.position.y = rest.iram.y - 0.36 * lc.ram;
    const arm = rig.node("hfg_iarm");
    if (arm) arm.rotation.y = lc.arm;
    const icrane = rig.node("hfg_icrane");
    if (icrane) icrane.position.z = rest.icrane.z + 1.8 * Math.sin((2 * Math.PI * t) / 15);
    const lm = lineRef.current;
    if (lm) {
      for (let i = 0; i < LINE.count; i++) {
        const c = lineCrate(i, lc.advance);
        // kiện vừa bị dập (đang dưới khuôn) lún nhẹ theo búa
        const pressed = Math.abs(c.z - LINE.pressZ) < 0.05 ? 1 - 0.18 * lc.ram : 1;
        P.set(LINE.x, LINE.beltY, c.z);
        const sc = Math.max(0.001, c.s);
        S.set(sc, sc * pressed, sc);
        Q.identity();
        lm.setMatrixAt(i, M.compose(P, Q, S));
      }
      lm.instanceMatrix.needsUpdate = true;
    }
  });

  if (!rig) return <FallbackFrame />;
  return (
    <>
      <primitive object={rig.root} />
      <instancedMesh ref={bridgeRef} args={[rig.crateGeo, rig.crateMat, N_BRIDGE]} frustumCulled={false} />
      <points geometry={steam.geo} material={steam.mat} />
      <group ref={portalRef} visible={false}>
        <mesh material={mask} renderOrder={1} position={[0, DOOR.h / 2, DOOR.maskZ]}>
          <planeGeometry args={[DOOR.w, DOOR.h]} />
        </mesh>
        <mesh material={resetDepth} renderOrder={2} position={[0, DOOR.h / 2, DOOR.maskZ]}>
          <planeGeometry args={[DOOR.w, DOOR.h]} />
        </mesh>
      </group>
      <instancedMesh ref={lineRef} args={[rig.crateGeo, rig.inCrateMat, LINE.count]} renderOrder={3} frustumCulled={false} visible={false} />
    </>
  );
}

/** khung thủ tục dự phòng khi GLB thiếu node (chỉ để còn thấy cổng) */
function FallbackFrame() {
  const mats = useMemo(
    () => ({
      steel: new THREE.MeshToonMaterial({ color: "#345E58", gradientMap: GRADIENT }),
      cream: new THREE.MeshToonMaterial({ color: "#E8DDC5", gradientMap: GRADIENT }),
    }),
    [],
  );
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);
  return (
    <>
      {[-1, 1].map((s) => (
        <mesh key={s} material={mats.cream} position={[s * 2.7, 2.2, 0]}>
          <boxGeometry args={[1.5, 4.4, 1.2]} />
        </mesh>
      ))}
      <mesh material={mats.steel} position={[0, 6.3, 0]}>
        <boxGeometry args={[6.9, 4, 1.2]} />
      </mesh>
    </>
  );
}

export function FactoryDoor() {
  const vi = useWorld((s) => s.lang === "vi");
  const d = FACTORY_DOOR;
  const lx = d.dx + Math.sin(d.yaw) * LABEL_LOCAL.z;
  const lz = d.dz + Math.cos(d.yaw) * LABEL_LOCAL.z;
  return (
    <group name="perf:factoryGate">
      <group position={[d.dx, 0, d.dz]} rotation-y={d.yaw}>
        <GateRig />
      </group>
      <MagicCircle radius={2.1} position={[d.x, 0.05, d.z]} color="#5fd0ff" color2="#ffd27a" intensity={0.75} spin={0.5} />
      <Label3D text={vi ? "Nhà máy · Bến Bình Lưu" : "Factory · Binh Luu Port"} position={[lx, LABEL_LOCAL.y, lz]} maxDist={70} />
    </group>
  );
}
