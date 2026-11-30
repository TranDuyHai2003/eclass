"use client";
/**
 * Làng Bến Mây · F0 — cảnh mẫu khoá phong cách Azuma (docs/ai-reviews/farm-map/PLAN.md mục "F0 — cảnh mẫu").
 * Vào từ Cổng Mây ở mép đông Quảng trường (scene/farmgate/FarmGate.tsx); về bằng cổng làng (bấm F → "hub"). Bố cục / va chạm: lib/world/farm/farmLayout.ts;
 * máy quay 2.5D: lib/world/farm/farmCamera.ts; màu theo mùa: lib/world/farm/farmSeasons.ts; model: scripts/farm-kit.py.
 *
 * Lệnh vẽ (máy tính mid, ước lượng): trời 1 · địa hình 1 · nước 1 · cỏ 1 · cánh hoa 1 · công trình + cây theo ô 16 m (≈ 10–14,
 * cắt khung nhìn) · đèn lồng 2–3 · luống 1 · cánh cối gió 1 · nhân vật ≈ 10 + lượt bóng.
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { useWorld } from "../../store";
import { AVATAR_BY_ID, worldAsset } from "@/lib/world/avatars";
import { Player, type Nearby } from "../Hub";
import { RemotePlayers } from "../RemotePlayers";
import { CAM } from "../../combat/combat";
import { PREFS } from "../../ui/prefs";
import { paintTerrain, type TerrainPalette } from "../../fx/paintTerrain";
import { FieldGrass, seedField } from "../../fx/FieldGrass";
import { useRichSurfaces, type RichLook } from "../../fx/richToon";
import { setAtmosOverride, sceneLook } from "../../fx/sceneLook";
import { Label3D } from "../../ui/Labels";
import { fxReducedMotion } from "../../fx/fxClock";
import { registerAction } from "../../actions";
import {
  BOUNDS,
  CROP_NAMES,
  FIELD,
  GATE,
  PLOT_TOP,
  SPAWN,
  STATE_NAMES,
  TERRAIN,
  W1,
  W2,
  WALL_HALF,
  WINDMILL,
  farmBlocked,
  farmGround,
  farmPlaces,
  frontCell,
  pathK,
  smooth,
  tillable,
  surfaceAt,
  waterAt,
  zoneAt,
  type CropTile,
} from "@/lib/world/farm/farmLayout";
import { SEASON_LOOK, withTime, type Season, type SeasonLook } from "@/lib/world/farm/farmSeasons";
import { farmView, stepYaw, yawToward } from "@/lib/world/farm/farmCamera";
import { byCell, extractKit, mergePlaced, type Kit, type Placed } from "./farmKit";
import { FarmSky, FarmWater, Petals, farmGlow, farmRamp, farmToon } from "./farmFx";
import { seasonLut } from "./farmLut";
import { FARM, togglePlan, useFarm } from "./farmState";

export const FARM_KIT_GLB = () => worldAsset("farm/farm_kit.glb");
/** mốc trục cánh cối gió (three, so với gốc cối gió) — farm_kit.json anchors.windmill_hub */
const ROTOR_HUB: [number, number, number] = [0, 3.95, 1.02];

export function FarmScene() {
  const avatar = useWorld((s) => s.avatar);
  const quality = useWorld((s) => s.quality);
  const season = useFarm((s) => s.season);
  const time = useFarm((s) => s.time);
  const reduced = useMemo(() => fxReducedMotion(), []);
  const L = useMemo(() => withTime(SEASON_LOOK[season], time), [season, time]);
  const root = useRef<THREE.Group>(null);
  const rich = useMemo<RichLook>(() => ({ k: L.rich.k, warm: L.rich.warm, cool: L.rich.cool, ground: 0, gradH: 1.6, base: L.rich.base, rim: L.rich.rim }), [L]);
  useRichSurfaces(root, rich, season);

  // look: sương + chỉnh màu theo mùa; LUT ở bậc ≥ mid (điện thoại giữ chỉnh tham số)
  useEffect(() => {
    const base = sceneLook("farm", false);
    if (!base) return;
    // art bible §2b: màu sương = màu chân trời của trời (không tách đường chân trời)
    setAtmosOverride({ fog: { sun: L.sun, ...L.fog, away: L.sky.hor }, grade: L.grade, lut: quality === "low" ? null : seasonLut(season) });
    return () => setAtmosOverride(null);
  }, [L, season, quality]);

  useEffect(() => {
    const s = useWorld.getState();
    useWorld.setState({ camPitch: TP.pitch, camDist: TP.dist });
    const offs = [registerAction("farm:inspect", inspectNearest)];
    if (process.env.NODE_ENV !== "production") Object.assign(window, { __farm: useFarm, __farmCam: FARM, __farmGround: farmGround });
    return () => {
      offs.forEach((f) => f());
      CAM.fovKick = 0;
      FARM.on = false;
      useFarm.setState({ hint: null, plan: false, cell: null });
    };
  }, []);

  return (
    <group ref={root}>
      <color attach="background" args={[L.sky.hor]} />
      <FarmLights L={L} />
      <FarmSky L={L} />
      <FarmCamRig />
      <TileCursor />
      <Terrain season={season} />
      <FieldSoil />
      <FarmGrass L={L} />
      <FarmWater L={L} />
      <KitScene quality={quality} />
      {!reduced && <Petals count={quality === "low" ? 70 : 160} />}
      <RemotePlayers />
      <Player avatarFile={AVATAR_BY_ID[avatar]?.file} ground={farmGround} blocked={farmBlocked} findNearby={farmNearby} />
      <Label3D text={useWorld.getState().lang === "vi" ? "Về Quảng trường" : "Back to the Plaza"} position={[GATE.x, 4.7, GATE.z]} maxDist={30} />
    </group>
  );
}

// ───────── chế độ quy hoạch: máy quay 2.5D chéo (chạy TRƯỚC Player trong khung: gắn trước Player) ─────────
/** góc thứ ba mặc định khi rời quy hoạch (như Quảng trường) */
const TP = { pitch: 0.3, dist: 5.2 };
function FarmCamRig() {
  const size = useThree((s) => s.size);
  const plan = useFarm((s) => s.plan);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.key === "Tab") {
        e.preventDefault();
        togglePlan();
        return;
      }
      if (!useFarm.getState().plan) return;
      const k = e.key.toLowerCase();
      if (k === "q") FARM.step -= 1;
      if (k === "e") FARM.step += 1;
      if (e.key === "Escape") togglePlan(false);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  // vào quy hoạch: bắt đầu từ góc hiện tại (nấc gần nhất với hướng máy quay); ra: về góc thứ ba sau lưng
  useEffect(() => {
    const s = useWorld.getState();
    if (plan) {
      FARM.step = Math.round(s.camYaw / (Math.PI / 2));
      FARM.yaw = s.camYaw;
      FARM.pitch = s.camPitch;
      FARM.dist = s.camDist;
      FARM.written = 0;
      FARM.on = true;
      if (document.pointerLockElement) document.exitPointerLock();
    } else if (FARM.on) {
      FARM.on = false;
      CAM.fovKick = 0;
      useWorld.setState({ camPitch: TP.pitch, camDist: TP.dist });
    }
  }, [plan]);
  useFrame((_, dt) => {
    if (!FARM.on) return;
    const s = useWorld.getState();
    // phóng / thu: Player đổi camDist (lăn chuột / chụm hai ngón) → đọc chiều đổi rồi ghi lại khoảng cách của mình
    if (FARM.written > 0 && Math.abs(s.camDist - FARM.written) > 1e-4) FARM.zoom = Math.min(1, Math.max(0, FARM.zoom + (s.camDist > FARM.written ? 0.09 : -0.09)));
    const v = farmView(zoneAt(s.player.x, s.player.z), FARM.zoom, size.width / Math.max(1, size.height));
    const k = Math.min(1, dt * 5);
    FARM.yaw = yawToward(FARM.yaw, stepYaw(FARM.step), Math.min(1, dt * 7));
    FARM.pitch += (v.pitch - FARM.pitch) * k;
    FARM.dist += (v.dist - FARM.dist) * k;
    s.camYaw = FARM.yaw;
    s.camPitch = FARM.pitch;
    s.camDist = FARM.dist;
    FARM.written = FARM.dist;
    CAM.fovKick = v.fov - PREFS.fov;
  });
  return null;
}

// ───────── con trỏ ô (khoá lưới 1 m trước mặt nhân vật) ─────────
/** viền ô: khung vuông 4 dải mỏng nổi trên mặt đất; vàng khi ô có cây, trắng khi ô trống trồng được; quy hoạch: thêm lưới mờ quanh */
function TileCursor() {
  const plan = useFarm((s) => s.plan);
  const { geo, mat, grid, gmat } = useMemo(() => {
    const ring = (half: number, w: number) => {
      const P: number[] = [];
      const quad = (x0: number, z0: number, x1: number, z1: number) => P.push(x0, 0, z0, x1, 0, z0, x1, 0, z1, x0, 0, z0, x1, 0, z1, x0, 0, z1);
      quad(-half, -half, half, -half + w);
      quad(-half, half - w, half, half);
      quad(-half, -half + w, -half + w, half - w);
      quad(half - w, -half + w, half, half - w);
      return P;
    };
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(ring(0.5, 0.07), 3));
    const m = new THREE.MeshBasicMaterial({ color: "#fff6d8", transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    // lưới 7 × 7 ô quanh con trỏ (chỉ ở chế độ quy hoạch)
    const G: number[] = [];
    for (let i = -3; i <= 3; i++)
      for (let j = -3; j <= 3; j++) {
        const r = ring(0.5, 0.025);
        for (let k = 0; k < r.length; k += 3) G.push(r[k] + i, 0, r[k + 2] + j);
      }
    const gg = new THREE.BufferGeometry();
    gg.setAttribute("position", new THREE.Float32BufferAttribute(G, 3));
    const gm = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
    return { geo: g, mat: m, grid: gg, gmat: gm };
  }, []);
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
      grid.dispose();
      gmat.dispose();
    },
    [geo, mat, grid, gmat],
  );
  const ref = useRef<THREE.Mesh>(null);
  const gref = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    const s = useWorld.getState();
    const c = targetCell(s.player, s.playerYaw);
    const prev = useFarm.getState().cell;
    if (prev?.x !== c?.x || prev?.z !== c?.z || prev?.tile !== c?.tile) useFarm.setState({ cell: c });
    const m = ref.current;
    if (!m) return;
    m.visible = !!c;
    if (!c) return;
    const y = farmGround(c.x, c.z) + (c.tile ? PLOT_TOP + 0.03 : 0.04);
    m.position.set(c.x, y, c.z);
    const pulse = 0.5 + 0.5 * Math.sin(clock.elapsedTime * 4);
    mat.color.set(c.tile ? "#ffd36a" : "#fff6d8").multiplyScalar(1.1 + 0.5 * pulse);
    if (gref.current) gref.current.position.set(c.x, y - 0.01, c.z);
  });
  return (
    <>
      <mesh ref={ref} name="perf:cursor" geometry={geo} material={mat} renderOrder={7} />
      {plan && <mesh ref={gref} geometry={grid} material={gmat} renderOrder={6} />}
    </>
  );
}
/** ô nhắm: ô trước mặt (khoá lưới) nếu trồng được; điện thoại / đứng lệch: ô có cây gần nhất trong 1,2 m */
function targetCell(p: THREE.Vector3, yaw: number): { x: number; z: number; tile: boolean } | null {
  const f = frontCell(p.x, p.z, yaw);
  const tiles = useFarm.getState().tiles;
  const has = (x: number, z: number) => tiles.some((t) => Math.abs(t.x - x) < 0.01 && Math.abs(t.z - z) < 0.01);
  if (tillable(f.x, f.z)) return { ...f, tile: has(f.x, f.z) };
  let best: CropTile | null = null;
  let bd = 1.2;
  for (const t of tiles) {
    const d = Math.hypot(p.x - t.x, p.z - t.z);
    if (d < bd) {
      bd = d;
      best = t;
    }
  }
  return best ? { x: best.x, z: best.z, tile: true } : null;
}

// ───────── ánh sáng + bóng ─────────
const _t = new THREE.Vector3();
const SH = { x: 1e9, y: 0, z: 0, n: 0 };
function FarmLights({ L }: { L: SeasonLook }) {
  const quality = useWorld((s) => s.quality);
  const gl = useThree((s) => s.gl);
  const sun = useRef<THREE.DirectionalLight>(null);
  const size = quality === "low" ? 0 : quality === "high" ? 2048 : 1024;
  useEffect(() => {
    const prev = gl.shadowMap.enabled;
    gl.shadowMap.enabled = size > 0;
    gl.shadowMap.type = THREE.PCFShadowMap;
    return () => {
      gl.shadowMap.enabled = prev;
    };
  }, [gl, size]);
  const dir = useMemo(() => new THREE.Vector3(...L.sun).normalize(), [L]);
  useFrame(() => {
    const d = sun.current;
    if (!d) return;
    const p = useWorld.getState().player;
    // khung bóng theo người chơi, khoá theo texel (bóng không "bò")
    const half = 24;
    const tex = (2 * half) / Math.max(512, size);
    _t.set(Math.round(p.x / tex) * tex, 0, Math.round(p.z / tex) * tex);
    d.target.position.copy(_t);
    d.position.copy(_t).addScaledVector(dir, 50);
    d.target.updateMatrixWorld();
    // bóng đệm sẵn (như nhà máy): chỉ vẽ lại lượt bóng khi nhân vật dịch chuyển / khung bóng đổi, hoặc 1 lần mỗi 20 khung (cánh cối gió)
    if (size) {
      const moved = Math.abs(p.x - SH.x) + Math.abs(p.z - SH.z) + Math.abs(p.y - SH.y) > 0.01;
      d.shadow.autoUpdate = false;
      if (moved || ++SH.n >= 20) {
        d.shadow.needsUpdate = true;
        SH.n = 0;
        SH.x = p.x;
        SH.y = p.y;
        SH.z = p.z;
      }
    }
  });
  return (
    <>
      <hemisphereLight args={[L.hemiSky, L.hemiGround, L.hemiI]} />
      <directionalLight
        key={size}
        ref={sun}
        intensity={L.sunI}
        color={L.sunCol}
        castShadow={size > 0}
        shadow-mapSize={[size || 512, size || 512]}
        shadow-bias={-0.0005}
        shadow-normalBias={0.04}
        shadow-camera-near={1}
        shadow-camera-far={120}
        shadow-camera-left={-24}
        shadow-camera-right={24}
        shadow-camera-top={24}
        shadow-camera-bottom={-24}
        shadow-intensity={0.62}
      />
      <directionalLight position={[20, 12, -16]} intensity={0.32} color="#bcd4ff" />
    </>
  );
}

// ───────── địa hình ─────────
const TERRAIN_GREEN = new THREE.Color("#7fbf5a");
function terrainPalette(season: Season): TerrainPalette {
  return SEASON_LOOK[season].terrain;
}
function buildTerrain(step: number, season: Season): THREE.BufferGeometry {
  const G = SEASON_LOOK[season].ground;
  const cs: Record<string, THREE.Color> = { grass: TERRAIN_GREEN, path: new THREE.Color(G.path), plaza: new THREE.Color(G.plaza), field: new THREE.Color(G.path), mud: new THREE.Color(G.mud), bed: new THREE.Color(G.bed) };
  const xs: number[] = [];
  for (let x = TERRAIN.x0; x <= TERRAIN.x1 + 1e-6; x += x > BOUNDS.x0 - 2 && x < BOUNDS.x1 + 2 ? step : step * 2) xs.push(+x.toFixed(3));
  const zset = new Set<number>();
  for (let z = TERRAIN.z0; z <= TERRAIN.z1 + 1e-6; z += z > BOUNDS.z0 - 2 && z < BOUNDS.z1 + 2 ? step : step * 2) zset.add(+z.toFixed(3));
  // hàng đỉnh đúng mép tường đá (dốc 0,5 m nằm gọn trong lòng tường)
  for (const w of [W1, W2]) for (const d of [-WALL_HALF, WALL_HALF]) zset.add(+(w + d).toFixed(3));
  const zs = [...zset].sort((a, b) => a - b);
  const nx = xs.length;
  const nz = zs.length;
  const pos = new Float32Array(nx * nz * 3);
  const col = new Float32Array(nx * nz * 3);
  const c = new THREE.Color();
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const x = xs[i];
      const z = zs[j];
      const o = (j * nx + i) * 3;
      pos[o] = x;
      pos[o + 1] = farmGround(x, z);
      pos[o + 2] = z;
      const sf = surfaceAt(x, z);
      if (sf === "bed" || sf === "mud" || sf === "field") c.copy(cs[sf]);
      else {
        // lối / sân: trộn mềm theo độ "lối" (không răng cưa theo lưới)
        const pk = Math.max(pathK(x, z), 1 - smooth(0.85, 1.05, ((x - 11.5) / 5.2) ** 2 + ((z - 8.8) / 3.4) ** 2));
        c.copy(cs.grass).lerp(cs.path, smooth(0.25, 0.75, pk));
      }
      // chân tường đá / mép nước sẫm nhẹ (AO giả trong màu đỉnh)
      const nearWall = Math.min(Math.abs(z - W1 - WALL_HALF), Math.abs(z - W2 - WALL_HALF));
      if (nearWall < 0.8 && z > W2) c.multiplyScalar(0.82 + 0.18 * (nearWall / 0.8));
      if (waterAt(x, z) !== null) c.multiplyScalar(0.8);
      col.set([c.r, c.g, c.b], o);
    }
  const idx: number[] = [];
  for (let j = 0; j < nz - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      idx.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}
function Terrain({ season }: { season: Season }) {
  const quality = useWorld((s) => s.quality);
  const t = useMemo(() => {
    const geo = buildTerrain(quality === "low" ? 1 : 0.5, season);
    const mat = paintTerrain(new THREE.MeshToonMaterial({ color: "#ffffff", vertexColors: true, gradientMap: farmRamp(SEASON_LOOK[season]) }), terrainPalette(season), { greenCliffs: true });
    mat.userData.noRich = true;
    return { geo, mat };
  }, [quality, season]);
  useEffect(
    () => () => {
      t.geo.dispose();
      t.mat.dispose();
    },
    [t],
  );
  return <mesh name="perf:terrain" geometry={t.geo} material={t.mat} receiveShadow />;
}

// ───────── đất ruộng đã xới (một mặt phẳng phủ lòng ruộng rào: nâu ấm + rãnh luống, không bị địa hình vẽ thành cát) ─────────
function FieldSoil() {
  const { geo, mat } = useMemo(() => {
    const f = FIELD;
    const g = new THREE.PlaneGeometry(f.x1 - f.x0 - 0.5, f.z1 - f.z0 - 0.5, 1, 1).rotateX(-Math.PI / 2);
    g.translate((f.x0 + f.x1) / 2, farmGround((f.x0 + f.x1) / 2, (f.z0 + f.z1) / 2) + 0.012, (f.z0 + f.z1) / 2);
    const m = new THREE.MeshToonMaterial({ color: "#ffffff", gradientMap: farmRamp(SEASON_LOOK.spring) });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vSW;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvSW = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vSW;").replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float fur = 0.5 + 0.5 * sin(vSW.z * 6.2832 * 2.0);
        float n = fract(sin(dot(floor(vSW.xz * 9.0), vec2(12.9898, 78.233))) * 43758.5453);
        vec3 soil = mix(${"vec3(0.33, 0.19, 0.11)"}, ${"vec3(0.45, 0.28, 0.16)"}, smoothstep(0.3, 0.7, fur));
        diffuseColor.rgb = soil * (0.94 + 0.1 * n);`,
      );
    };
    m.userData.noRich = true;
    return { geo: g, mat: m };
  }, []);
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  return <mesh name="perf:soil" geometry={geo} material={mat} receiveShadow />;
}

// ───────── cỏ (một lệnh vẽ, cùng bảng màu đất) ─────────
const grassCache = new Map<string, Float32Array>();
function FarmGrass({ L }: { L: SeasonLook }) {
  const blades = useMemo(() => {
    const k = "b";
    let b = grassCache.get(k);
    if (!b)
      grassCache.set(
        k,
        (b = seedField({
          count: 30000,
          x0: BOUNDS.x0 - 4,
          x1: BOUNDS.x1 + 4,
          z0: BOUNDS.z0 - 3,
          z1: BOUNDS.z1 + 4,
          seed: 23,
          height: 1.25,
          ground: (x, z) => {
            if (surfaceAt(x, z) !== "grass" || waterAt(x, z) !== null) return null;
            // không mọc trong lòng tường / dưới bậc / trong nhà
            for (const w of [W1, W2]) if (Math.abs(z - w) < WALL_HALF + 0.05) return null;
            if (farmBlocked(x, z) && x > BOUNDS.x0 && x < BOUNDS.x1 && z > BOUNDS.z0 && z < BOUNDS.z1) return null;
            return farmGround(x, z);
          },
        })),
      );
    return b;
  }, []);
  const sun = useMemo(() => new THREE.Vector3(...L.sun).normalize(), [L]);
  return <FieldGrass blades={blades} palette={L.terrain} sun={sun} sunCol={L.sunCol} amb={L.hemiSky} fadeNear={20} fadeFar={34} />;
}

// ───────── công trình + cây + đạo cụ + luống (gộp theo ô) ─────────
/** chi tiết nhỏ: lưới riêng mỗi ô, tắt khi xa (LOD rẻ nhất: bớt tam giác + lượt vẽ ở góc nhìn xa) */
const DETAIL = new Set(["fk_flowers", "fk_rock_b", "fk_lily", "fk_basket", "fk_fence", "fk_post", "fk_bush"]);
const DETAIL_FAR = 42;
/** không đổ bóng (vẫn nhận bóng) */
const NO_SHADOW = new Set(["fk_wall", "fk_rice", "fk_rock_a", "fk_stairs", "fk_bridge", "fk_tree_cone"]);
function KitScene({ quality }: { quality: string }) {
  const gltf = useGLTF(FARM_KIT_GLB());
  const season = useFarm((s) => s.season);
  const tiles = useFarm((s) => s.tiles);
  const kit = useMemo<Kit>(() => extractKit(gltf.scene), [gltf]);
  const ramp = useMemo(() => farmRamp(SEASON_LOOK[season]), [season]);
  const mats = useMemo(() => ({ toon: farmToon(ramp), still: farmToon(ramp, false), glow: farmGlow() }), [ramp]);
  const shadows = quality !== "low";
  const cells = useMemo(() => {
    const places: Placed[] = farmPlaces()
      .filter((p) => quality !== "low" || p.m !== "fk_rice" || Math.round(p.x * 3 + p.z * 7) % 2 === 0)
      .map((p) => ({ m: p.m, x: p.x, z: p.z, y: p.y ?? farmGround(p.x, p.z) - (p.m.startsWith("fk_tree") || p.m === "fk_bamboo" ? 0.06 : 0), r: p.r, s: p.s }));
    // LOD: chi tiết nhỏ (hoa, đá nhỏ, giỏ, súng, rào) tách lưới riêng theo ô, tắt khi xa máy quay > DETAIL_FAR
    // mỗi ô 24 m: lưới đổ bóng (công trình, cây) · lưới KHÔNG đổ bóng (tường, mạ, đá, bậc — bóng của chúng gần như rơi lên chính
    // chúng, bỏ khỏi lượt bóng tiết kiệm ~40 % tam giác lượt bóng) · chi tiết nhỏ (tắt khi xa) · đèn lồng
    return byCell(places, 24).map((list) => {
      const det = list.filter((p) => DETAIL.has(p.m));
      const flat = list.filter((p) => !DETAIL.has(p.m) && NO_SHADOW.has(p.m));
      const main = list.filter((p) => !DETAIL.has(p.m) && !NO_SHADOW.has(p.m));
      const cx = list.reduce((a, p) => a + p.x, 0) / list.length;
      const cz = list.reduce((a, p) => a + p.z, 0) / list.length;
      return { paint: mergePlaced(kit, main, false), flat: mergePlaced(kit, flat, false), glow: mergePlaced(kit, list, true), detail: mergePlaced(kit, det, false), cx, cz };
    });
  }, [kit, quality]);
  const bed = useMemo(() => buildBed(kit, tiles), [kit, tiles]);
  const rotor = useMemo(() => mergePlaced(kit, [{ m: "fk_windmill_rotor", x: 0, y: 0, z: 0 }], false), [kit]);
  useEffect(
    () => () => {
      cells.forEach((c) => {
        c.paint?.dispose();
        c.glow?.dispose();
        c.detail?.dispose();
        c.flat?.dispose();
      });
    },
    [cells],
  );
  useEffect(() => () => bed?.dispose(), [bed]);
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);
  const rot = useRef<THREE.Mesh>(null);
  const dets = useRef<(THREE.Mesh | null)[]>([]);
  useFrame(({ camera }, dt) => {
    if (rot.current) rot.current.rotation.z -= dt * 0.55;
    const far = quality === "low" ? DETAIL_FAR * 0.7 : DETAIL_FAR;
    cells.forEach((c, i) => {
      const m = dets.current[i];
      if (m) m.visible = Math.hypot(camera.position.x - c.cx, camera.position.z - c.cz) < far;
    });
  });
  const wy = farmGround(WINDMILL.x, WINDMILL.z);
  return (
    <group name="perf:kit">
      {cells.map((c, i) => (
        <group key={i}>
          {c.paint && <mesh geometry={c.paint} material={mats.toon} castShadow={shadows} receiveShadow={shadows} />}
          {c.flat && <mesh geometry={c.flat} material={mats.toon} receiveShadow={shadows} />}
          {c.glow && <mesh geometry={c.glow} material={mats.glow} />}
          {c.detail && <mesh ref={(m) => void (dets.current[i] = m)} geometry={c.detail} material={mats.toon} receiveShadow={shadows} />}
        </group>
      ))}
      {bed && <mesh name="perf:bed" geometry={bed} material={mats.toon} castShadow={quality === "high"} receiveShadow={shadows} />}
      {rotor && <mesh ref={rot} geometry={rotor} material={mats.still} position={[WINDMILL.x + ROTOR_HUB[0], wy + ROTOR_HUB[1], WINDMILL.z + ROTOR_HUB[2]]} castShadow={shadows} />}
    </group>
  );
}

/** luống: ô đất (khô / ẩm) + cây theo trạng thái — dựng lại khi danh sách ô đổi (F1: cây lớn / héo / chết thật) */
function buildBed(kit: Kit, tiles: CropTile[]): THREE.BufferGeometry | null {
  const items: Placed[] = [];
  for (const t of tiles) {
    const y = farmGround(t.x, t.z);
    items.push({ m: t.wet ? "fk_plot_wet" : "fk_plot", x: t.x, y, z: t.z });
    items.push({ m: `cr_${t.crop}_${t.state}`, x: t.x, y: y + PLOT_TOP, z: t.z, r: ((t.x * 13.7 + t.z * 7.1) % 6.28) * (t.crop === "tomato" ? 0.15 : 1) });
  }
  return mergePlaced(kit, items, false);
}

// ───────── tương tác ─────────
function nearestTile(): CropTile | null {
  const c = useFarm.getState().cell;
  if (!c?.tile) return null;
  return useFarm.getState().tiles.find((t) => Math.abs(t.x - c.x) < 0.01 && Math.abs(t.z - c.z) < 0.01) ?? null;
}
function tileLabel(t: CropTile, vi: boolean) {
  const name = CROP_NAMES[t.crop][vi ? "vi" : "en"];
  const st = STATE_NAMES[t.state][vi ? "vi" : "en"];
  const tip =
    t.state === "wilt"
      ? vi
        ? " — tưới ngay để cứu"
        : " — water now to save it"
      : t.state === "dead"
        ? vi
          ? " — nhổ đi ủ phân"
          : " — pull it up for compost"
        : t.state === "5"
          ? vi
            ? " — thu hoạch được"
            : " — ready to harvest"
          : "";
  return `${name} · ${st}${tip}`;
}
function inspectNearest() {
  const t = nearestTile();
  if (!t) return;
  const vi = useWorld.getState().lang === "vi";
  const at = performance.now();
  useFarm.setState({ hint: { text: tileLabel(t, vi), at } });
  window.setTimeout(() => useFarm.getState().hint?.at === at && useFarm.setState({ hint: null }), 4000);
}
function farmNearby(p: THREE.Vector3): Nearby | null {
  const vi = useWorld.getState().lang === "vi";
  if (Math.hypot(p.x - GATE.x, p.z - (GATE.z + 0.6)) < 2.2) return { kind: "portal", id: "hub", label: vi ? "Về Quảng trường" : "Back to the Plaza" };
  const t = nearestTile();
  if (t) return { kind: "action", id: "farm:inspect", label: tileLabel(t, vi) };
  return null;
}

export { SPAWN as FARM_SPAWN };
