"use client";
/**
 * Cảnh quan nhà máy (Giai đoạn 1 — cảnh quan; docs/ai-reviews/factory-map/PLAN.md "Giai đoạn 1 — cảnh quan").
 * Lớp hiển thị THUẦN (không đổi ô / luật của lõi): kè bậc từ mẫu Blender terraceWall*, cột basalt trên ô đá, gờ + lan can dốc, rêu /
 * nước rỉ chân kè, sơn sàn (bản đồ sơn → factoryLook.floorMaterial), đạo cụ GLB quanh đảo (public/world/factory/factory_props.glb —
 * thiếu / lỗi → bỏ qua, cảnh vẫn đủ phần thủ tục). Mỗi loại một lệnh vẽ instancing; đạo cụ đổi LOD1 khi máy quay xa.
 * Kế hoạch dựng lại khi đổi màn / địa hình / công trình KHOÁ (không theo từng lệnh xây của người chơi).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { create } from "zustand";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { worldAsset } from "@/lib/world/avatars";
import { useWorld } from "../store";
import { toonVC } from "./factoryGeo";
import { ISLANDS, cliffRocks, lookU, setPools, type IslandId } from "./factoryLook";
import { FACTORY_DIR, applyIsland, extractModel, factoryModels, loadFactoryModels, modelDepthMaterial, modelMaterial, modelU, type FactoryModel, type Manifest } from "./factoryModels";
import { A1C_PROPS, columnGeo, columnMaterial, kerbGeo, planDress, propMaterial, rampTrimGeo, stripMossIndex, wetGeo, wetMaterial, type DressPlan, type DressSrc, type PropPlace, type WallPiece } from "./dressPlan";
import { live, specOf, useFactory } from "./factoryState";

/** đạo cụ GLB đã sẵn sàng (Island ẩn cây thủ tục cũ khi có cây mẫu) */
export const useDressReady = create<{ props: boolean; off: boolean; legacy: boolean; a1b: boolean; a1c: boolean; landmarks: boolean }>(() => ({
  props: false,
  off: false,
  legacy: false,
  /** A1b (sàn AIC, gờ + LED mép sân, khung cảnh công nghiệp, mốc ven bờ Blender, AO rẻ) — false = khung hình A1 để so sánh */
  a1b: true,
  /** A1c (sân đỗ bê tông + kè khối đá thay bãi cát, khối chắn sóng, kiến trúc hậu cảnh, biến thể đạo cụ) — false = khung hình A1b */
  a1c: true,
  /** đạo cụ GLB có đủ mốc ven bờ (hải đăng / tháp nước / giàn ăng-ten / phao) → FactoryScene bỏ khối thủ tục cũ */
  landmarks: false,
}));
/** id đạo cụ mới của A1b — ẩn khi so sánh với A1 */
export const A1B_PROPS = new Set(["lightMast", "cableTray", "powerCabinet", "pipeRun", "antennaMast", "containerStack", "lighthouse", "waterTower", "navBuoy"]);
const LANDMARKS = ["lighthouse", "waterTower", "antennaMast", "navBuoy"];
if (typeof window !== "undefined" && process.env.NODE_ENV !== "production") (window as unknown as Record<string, unknown>).__factoryDress = useDressReady;

// ───────────── nạp đạo cụ ─────────────

let propsP: Promise<Record<string, FactoryModel>> | null = null;
export function loadProps(man: Manifest): Promise<Record<string, FactoryModel>> {
  if (!propsP) {
    const file = (man.files as Record<string, string>).props;
    propsP = (async () => {
      if (!file) throw new Error("models.json chưa có files.props");
      const loader = new GLTFLoader();
      loader.setMeshoptDecoder(MeshoptDecoder);
      const g = await loader.loadAsync(worldAsset(`${FACTORY_DIR}/${file}`));
      const out: Record<string, FactoryModel> = {};
      for (const [id, def] of Object.entries(man.models)) {
        if ((def as { family?: string }).family !== "props") continue;
        try {
          const md = extractModel(g.scene, id, [def], man);
          if (md) out[id] = md;
        } catch (e) {
          console.warn("[factory] bỏ đạo cụ", id, e);
        }
      }
      return out;
    })().catch((e) => {
      propsP = null;
      throw e;
    });
  }
  return propsP;
}

// ───────────── kế hoạch ─────────────

function sig(a: ArrayLike<number> | null | undefined) {
  if (!a) return 0;
  let h = 2166136261 | 0;
  for (let i = 0; i < a.length; i++) h = Math.imul(h ^ a[i], 16777619);
  return h;
}
function dressSrc(island: IslandId, level: string): DressSrc {
  const L = live.layout;
  const r2 = !!L && L.ruleset === 2 && !!L.height && L.W === live.W && L.H === live.H;
  const ents = [...live.grid.values()].filter((e) => e.locked && e.id >= 0).map((e) => ({ x: e.x, y: e.y, kind: e.kind, dir: e.dir, p1: e.p1 }));
  return {
    W: live.W,
    H: live.H,
    land: live.land,
    height: r2 ? L!.height : null,
    tflags: r2 ? L!.tflags : null,
    ramp: r2 ? L!.ramp : null,
    ents,
    island,
    level,
    cliff: cliffRocks(specOf(level)),
  };
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const yawOf = (d: number) => (-d * Math.PI) / 2;

/** ô (x, y) → tâm thế giới */
const cxw = (W: number, x: number) => x + 0.5 - W / 2;

export function FactoryDress({ island }: { island: IslandId }) {
  const level = useFactory((s) => s.level);
  const rev = useFactory((s) => s.rev);
  const overlay = useFactory((s) => s.overlay);
  const power = useFactory((s) => s.power);
  const quality = useWorld((s) => s.quality);
  const shadows = quality !== "low";
  // khoá kế hoạch: màn + cỡ + địa hình + công trình khoá (xây của người chơi không đổi khoá)
  const key = useMemo(() => {
    const L = live.layout;
    let ls = 0;
    for (const e of live.grid.values()) if (e.locked) ls = (ls * 31 + e.x * 7 + e.y * 131 + e.kind * 17 + e.dir) | 0;
    return `${level}:${island}:${live.W}x${live.H}:${sig(live.land)}:${L?.ruleset}:${sig(L?.height)}:${sig(L?.tflags)}:${sig(L?.ramp)}:${ls}`;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- live thay tại chỗ theo rev
  }, [rev, level, island]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- key đại diện cho live
  const plan = useMemo<DressPlan>(() => planDress(dressSrc(island, level)), [key]);

  // bản đồ sơn sàn → uniform dùng chung của sàn
  useEffect(() => {
    const TW = plan.W + 2;
    const TH = plan.H + 2;
    const t = new THREE.DataTexture(plan.paint, TW, TH, THREE.RGBAFormat);
    t.magFilter = t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    lookU.uDress.value = t;
    lookU.uDressOn.value = 1;
    return () => {
      if (lookU.uDress.value === t) {
        lookU.uDressOn.value = 0;
        lookU.uDress.value = null;
      }
      t.dispose();
    };
  }, [plan]);
  useEffect(() => {
    lookU.uDecalK.value = overlay ? 0.3 : power ? 0.7 : 1;
  }, [overlay, power]);
  useEffect(
    () => () => {
      lookU.uDecalK.value = 1;
      lookU.uAtlasOn.value = 0;
    },
    [],
  );
  // atlas decal (biển mã) — nạp cùng mẫu máy
  useFrame(() => {
    if (lookU.uAtlasOn.value < 0.5 && modelU.uDecalOn.value > 0.5 && modelU.uDecal.value) {
      lookU.uAtlas.value = modelU.uDecal.value;
      lookU.uAtlasOn.value = 1;
    }
  });

  const a1b = useDressReady((s) => s.a1b);
  const a1c = useDressReady((s) => s.a1c);
  const propList = useMemo(() => {
    const all = plan.props.concat(plan.blockProps, plan.rails, plan.landmarks, a1c ? plan.armor : []);
    return all.filter((p) => (a1b || !A1B_PROPS.has(p.id)) && (a1c || !A1C_PROPS.has(p.id)));
  }, [plan, a1b, a1c]);
  // A1c: kiến trúc hậu cảnh — lô riêng, không đổ / nhận bóng (xa vùng shadow map), luôn LOD theo khoảng cách như đạo cụ
  const skyList = useMemo(() => (a1c ? plan.skyline : []), [plan, a1c]);
  useEffect(() => {
    lookU.uDeck.value = a1b ? 1 : 0;
  }, [a1b]);
  useEffect(() => {
    lookU.uA1c.value = a1c ? 1 : 0;
  }, [a1c]);
  // mẫu máy (kè) + đạo cụ
  const [models, setModels] = useState<Record<string, FactoryModel> | null>(factoryModels.set?.fams ?? null);
  const [props, setProps] = useState<Record<string, FactoryModel> | null>(null);
  const [man, setMan] = useState<Manifest | null>(factoryModels.set?.man ?? null);
  useEffect(() => {
    let alive = true;
    loadFactoryModels().then(
      (set) => {
        if (!alive) return;
        setModels(set.fams);
        setMan(set.man);
        loadProps(set.man).then(
          (p) => {
            if (!alive) return;
            setProps(p);
            useDressReady.setState({ props: Object.keys(p).length > 0, landmarks: LANDMARKS.every((id) => !!p[id]) });
          },
          (e) => console.warn("[factory] chưa tải được đạo cụ cảnh quan — bỏ qua", e),
        );
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, []);
  // màu đảo cho đạo cụ (vai trò)
  useEffect(() => {
    if (props && man) for (const md of Object.values(props)) applyIsland(md, man, island);
  }, [props, man, island]);
  // lượt "Sống động": vệt đèn ca đêm dưới cột đèn pha (chỉ khi mẫu cột đã nạp) — tâm lùi 2,3 m vào phía sân
  const lit = !!props?.lightMast;
  useEffect(() => {
    if (!lit) return setPools([]);
    setPools(
      propList
        .filter((p) => p.id === "lightMast")
        .map((p) => {
          const l = Math.hypot(p.x, p.z) || 1;
          return { x: p.x - (p.x / l) * 2.3, z: p.z - (p.z / l) * 2.3, r: 3.6, k: 0.6 };
        }),
    );
    return () => setPools([]);
  }, [propList, lit]);

  return (
    <group>
      <Columns plan={plan} island={island} shadows={shadows} />
      {models && <Walls plan={plan} models={models} />}
      <RampTrim plan={plan} shadows={shadows} />
      <Wet plan={plan} />
      {a1b && <Kerbs plan={plan} />}
      {props && <Props list={propList} props={props} shadows={shadows} />}
      {props && skyList.length > 0 && <Props list={skyList} props={props} shadows={false} far={quality === "low" ? 0 : SKY_FAR} name="perf:dress-sky" />}
    </group>
  );
}

// ───────────── cột basalt ─────────────

function Columns({ plan, island, shadows }: { plan: DressPlan; island: IslandId; shadows: boolean }) {
  const geo = useMemo(() => columnGeo(), []);
  const mat = useMemo(() => columnMaterial(), []);
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  const mesh = useMemo(() => {
    const n = plan.columns.length;
    if (!n) return null;
    const m = new THREE.InstancedMesh(geo, mat, n);
    // vách đá Vịnh Thuỷ Lộ (lượt 5): basalt Bậc Đá trên nền Bình Lưu
    const top = new THREE.Color(ISLANDS[plan.cliff ? "eoBacDa" : island].rockTop);
    const c = new THREE.Color();
    plan.columns.forEach((k, i) => {
      _p.set(k.x, k.y0, k.z);
      _q.setFromAxisAngle(UP, 0);
      _s.set(k.r, k.h, k.r);
      m.setMatrixAt(i, _m.compose(_p, _q, _s));
      m.setColorAt(i, c.copy(top).multiplyScalar(k.tone * 0.84));
    });
    m.computeBoundingSphere();
    return m;
  }, [plan, geo, mat, island]);
  useEffect(() => () => mesh?.dispose(), [mesh]);
  if (!mesh) return null;
  return <primitive object={mesh} castShadow={shadows} receiveShadow={shadows} />;
}

// ───────────── kè bậc (mẫu terraceWall*) ─────────────

function wallGeo(md: FactoryModel, n: number) {
  const g = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(md.near.attributes)) g.setAttribute(k, a);
  g.setIndex(stripMossIndex(md.near));
  g.setAttribute("aAnim", new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4));
  return g;
}
function Walls({ plan, models }: { plan: DressPlan; models: Record<string, FactoryModel> }) {
  const meshes = useMemo(() => {
    const out: THREE.InstancedMesh[] = [];
    const kinds: [0 | 1, FactoryModel | undefined][] = [
      [0, models.terraceWall],
      [1, models.terraceWallOuter],
    ];
    for (const [kind, md] of kinds) {
      if (!md) continue;
      const list = plan.walls.filter((w) => w.kind === kind);
      if (!list.length) continue;
      const m = new THREE.InstancedMesh(wallGeo(md, list.length), modelMaterial(md.parts), list.length);
      list.forEach((w: WallPiece, i) => {
        // mẫu: mặt kè hướng +X (góc lồi: +X và +Z) → quay về hướng d; thân cao 0,65 → kéo theo bậc thật; nhô 5 mm trên mặt bậc (mũ kè)
        _p.set(cxw(plan.W, w.cx), w.y0, cxw(plan.H, w.cy));
        _q.setFromAxisAngle(UP, yawOf(w.d));
        _s.set(1, (w.y1 - w.y0 + 0.005) / 0.65, 1);
        m.setMatrixAt(i, _m.compose(_p, _q, _s));
      });
      m.receiveShadow = true;
      m.computeBoundingSphere();
      out.push(m);
    }
    return out;
  }, [plan, models]);
  useEffect(
    () => () =>
      meshes.forEach((m) => {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
        m.dispose();
      }),
    [meshes],
  );
  return (
    <>
      {meshes.map((m, i) => (
        <primitive key={i} object={m} />
      ))}
    </>
  );
}

// ───────────── gờ dốc + rêu / nước rỉ ─────────────

function RampTrim({ plan, shadows }: { plan: DressPlan; shadows: boolean }) {
  const geo = useMemo(() => rampTrimGeo(plan.ramps, plan.W, plan.H), [plan]);
  const mat = useMemo(() => toonVC(true), []);
  useEffect(() => () => geo?.dispose(), [geo]);
  useEffect(() => () => mat.dispose(), [mat]);
  if (!geo) return null;
  return <mesh geometry={geo} material={mat} castShadow={shadows} receiveShadow={shadows} />;
}
function Wet({ plan }: { plan: DressPlan }) {
  const geo = useMemo(() => wetGeo(plan.walls, plan.W, plan.H), [plan]);
  const mat = useMemo(() => wetMaterial(), []);
  useEffect(() => () => geo?.dispose(), [geo]);
  useEffect(() => () => mat.dispose(), [mat]);
  if (!geo) return null;
  return <mesh geometry={geo} material={mat} renderOrder={3} />;
}

// ───────────── A1b: gờ thép mép sân ─────────────

function Kerbs({ plan }: { plan: DressPlan }) {
  const geo = useMemo(() => kerbGeo(plan.kerbs, plan.W, plan.H), [plan]);
  const mat = useMemo(() => toonVC(true), []);
  useEffect(() => () => geo?.dispose(), [geo]);
  useEffect(() => () => mat.dispose(), [mat]);
  if (!geo) return null;
  return <mesh geometry={geo} material={mat} receiveShadow name="perf:kerb" />;
}

// ───────────── đạo cụ GLB ─────────────

const FAR_DIST = 52;
/** A1c: kiến trúc hậu cảnh đổi LOD1 sớm hơn (luôn ở xa sân); điện thoại (low) luôn LOD1 */
const SKY_FAR = 34;
const LAMP = new THREE.Color(1.25, 0.86, 0.5);

function Props({ list, props, shadows, far: farDist = FAR_DIST, name = "perf:dress-props" }: { list: PropPlace[]; props: Record<string, FactoryModel>; shadows: boolean; far?: number; name?: string }) {
  const camera = useThree((s) => s.camera);
  const sets = useMemo(() => {
    const by = new Map<string, PropPlace[]>();
    for (const p of list) if (props[p.id]) by.set(p.id, [...(by.get(p.id) ?? []), p]);
    const out: { near: THREE.InstancedMesh; far: THREE.InstancedMesh; mats: THREE.Material[]; geos: THREE.BufferGeometry[] }[] = [];
    for (const [id, ps] of by) {
      const md = props[id];
      const sway = md.parts.names.map((n) => (n.endsWith("_sway") ? (id === "windFlag" ? 2 : 1) : 0));
      const mat = propMaterial(md.parts, sway);
      const depth = modelDepthMaterial(md.parts);
      const wrap = (src: THREE.BufferGeometry) => {
        const g = new THREE.BufferGeometry();
        for (const [k, a] of Object.entries(src.attributes)) g.setAttribute(k, a);
        g.setIndex(src.index);
        g.setAttribute("aAnim", new THREE.InstancedBufferAttribute(new Float32Array(ps.length * 4), 4));
        return g;
      };
      const gN = wrap(md.near);
      const gF = wrap(md.far);
      const mk = (g: THREE.BufferGeometry) => {
        const m = new THREE.InstancedMesh(g, mat, ps.length);
        ps.forEach((p, i) => {
          _p.set(p.x, p.y, p.z);
          _q.setFromAxisAngle(UP, p.yaw);
          _s.setScalar(p.s);
          m.setMatrixAt(i, _m.compose(_p, _q, _s));
          m.setColorAt(i, LAMP);
        });
        m.computeBoundingSphere();
        m.castShadow = shadows;
        m.receiveShadow = shadows;
        m.customDepthMaterial = depth;
        return m;
      };
      out.push({ near: mk(gN), far: mk(gF), mats: [mat, depth], geos: [gN, gF] });
    }
    return out;
  }, [list, props, shadows]);
  useEffect(
    () => () =>
      sets.forEach((s) => {
        s.geos.forEach((g) => g.dispose());
        s.mats.forEach((m) => m.dispose());
        s.near.dispose();
        s.far.dispose();
      }),
    [sets],
  );
  const far = useRef(false);
  useFrame(() => {
    const f = camera.position.length() > (far.current ? farDist - 4 : farDist);
    if (f === far.current) return;
    far.current = f;
    for (const s of sets) {
      s.near.visible = !f;
      s.far.visible = f;
    }
  });
  return (
    <group name={name}>
      {sets.map((s, i) => (
        <group key={i}>
          <primitive object={s.near} visible={!far.current} />
          <primitive object={s.far} visible={far.current} />
        </group>
      ))}
    </group>
  );
}
