"use client";
/**
 * Làng Bến Mây — F0 cảnh mẫu khoá phong cách + F0.1 (mây impostor, bóng lilac, cỏ ô liu / lục lam, lối đất mép mềm, texture chi
 * tiết vẽ tay, tán cây LOD1) + F1 vòng chơi (docs/ai-reviews/farm-map/PLAN.md mục "F0.1", "F1").
 * Vào từ Cổng Mây ở mép đông Quảng trường (scene/farmgate/FarmGate.tsx); về bằng cổng làng (bấm F → "hub"). Bố cục / va chạm:
 * lib/world/farm/farmLayout.ts; máy quay 2.5D: farmCamera.ts; màu theo mùa + ngày / đêm: farmSeasons.ts; vòng chơi: farmSim.ts;
 * model: scripts/farm-kit.py.
 *
 * Lệnh vẽ (máy tính mid, ước lượng): trời 1 · mây 1 · địa hình 1 · đất ruộng 1 · nước 1 · cỏ 1 · cánh hoa 1 · công trình + cây theo
 * ô 24 m (≈ 10–14, cắt khung nhìn) · đèn lồng 2–3 · luống 2 · cánh cối gió 1 · hiệu ứng 1–3 · biểu tượng ô 1 · nhân vật ≈ 10 + lượt bóng.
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
import { useRichSurfaces, type RichLook } from "../../fx/richToon";
import { setAtmosOverride, sceneLook } from "../../fx/sceneLook";
import { Label3D } from "../../ui/Labels";
import { fxReducedMotion } from "../../fx/fxClock";
import { registerAction } from "../../actions";
import { BOARD, BOUNDS, GATE, GBRIDGE, GB_AT, GB_ARC, GB_OPEN, GB_STELE, HOUSE, LAN_AT, MAILBOX, MAT_SPOTS, PLOT_TOP, SPAWN, WINDMILL, farmBlocked, farmGround, farmPlaces, farmStandY, frontCell, frontOf, tillable, zoneAt, type CropTile } from "@/lib/world/farm/farmLayout";
import { woodLeft } from "@/lib/world/farm/farmCommunity";
import { FarmCommunity } from "./farmCommunity";
import { CM, communityMount, lanternOpen, pickWoodAt, useCommunity } from "./farmCommunityClient";
import { SEASON_LOOK } from "@/lib/world/farm/farmSeasons";
import { camAvoid, farmOccluders, farmView, liftCam, pullStep, stepYaw, yawToward, type Occluder } from "@/lib/world/farm/farmCamera";
import { cellKey } from "@/lib/world/farm/farmSim";
import { CANOPY_FADE } from "@/lib/world/farm/canopyFade";
import { byCell, extractKit, mergePlaced, type Kit, type Placed } from "./farmKit";
import { FarmSky, FarmWater, OCC_U, Petals, farmGlow, farmRamp, farmToon, glowLevel, writeRamp } from "./farmFx";
import { FarmClouds } from "./farmClouds";
import { FarmGrass, FieldSoil, buildTerrain, terrainMaterial } from "./farmGround";
import { ANIM, FarmFxLayer, FarmLoop, HandTool, KIT_REF, TileMarkers, WET_AT, actionLabel, cropYaw, doUse, planFor } from "./farmPlay";
import { seasonLut } from "./farmLut";
import { FARM, LOOK, farmToast, togglePlan, useFarm } from "./farmState";
import { FarmNpcs } from "./farmNpcs";
import { FarmHouses } from "./farmHouses";
import { NPC_LIVE, openTalk } from "./farmTalk";
import { farmNetMount, tradeAsk, useFarmNet } from "./farmNetClient";
import { NODES, NPCS, NPC_IDS, type NpcId } from "@/lib/world/farm/farmNpc";
import { netPeers, samplePeerPos } from "../../net";
import { FarmBeacon } from "./farmTut";
import { FarmBubbles } from "./farmBubbles";

export const FARM_KIT_GLB = () => worldAsset("farm/farm_kit.glb");
/** mốc trục cánh cối gió (three, so với gốc cối gió) — farm_kit.json anchors.windmill_hub */
const ROTOR_HUB: [number, number, number] = [0, 3.95, 1.02];
/** điểm tương tác */
export const SLEEP_AT = { x: HOUSE.x, z: HOUSE.z + 4.3 };
export const SHOP_AT = { x: 9.4, z: 8.4 };
export const SHIP_AT = { x: -3.0, z: -7.6 };
const COARSE = () => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

export function FarmScene() {
  const avatar = useWorld((s) => s.avatar);
  const quality = useWorld((s) => s.quality);
  const season = useFarm((s) => s.season);
  const reduced = useMemo(() => fxReducedMotion(), []);
  const L = SEASON_LOOK[season];
  const root = useRef<THREE.Group>(null);
  const rich = useMemo<RichLook>(() => ({ k: L.rich.k, warm: L.rich.warm, cool: L.rich.cool, ground: 0, gradH: 1.6, base: L.rich.base, rim: L.rich.rim }), [L]);
  useRichSurfaces(root, rich, season);
  /** dải toon dùng chung (địa hình, đất, bộ kit, luống) — ghi lại tại chỗ theo giờ */
  const ramp = useMemo(() => farmRamp(LOOK.L), []);
  useEffect(() => () => ramp.dispose(), [ramp]);

  useEffect(() => {
    useWorld.setState({ camPitch: TP.pitch, camDist: TP.dist });
    const idle = () => !useFarm.getState().panel;
    const offs = [
      registerAction("farm:use", doUse),
      registerAction("farm:sleep", () => idle() && useFarm.setState({ panel: "sleep" })),
      registerAction("farm:shop", () => idle() && useFarm.setState({ panel: "shop", ship: false })),
      registerAction("farm:ship", () => idle() && useFarm.setState({ panel: "shop", ship: true })),
      registerAction("farm:talk", () => idle() && NEAR.npc && openTalk(NEAR.npc)),
      registerAction("farm:board", () => idle() && useFarm.setState({ panel: "board" })),
      registerAction("farm:post", () => idle() && useFarm.setState({ panel: "post" })),
      registerAction("farm:trade", () => idle() && NEAR.peer && tradeAsk(NEAR.peer)),
      // F2 cộng đồng: nhặt cành khô · Cầu Gom Gỗ · Đèn Trôi Bến · Chợ Trải Khăn
      registerAction("farm:wood", () => idle() && NEAR.wood && pickWoodAt(NEAR.wood.i, NEAR.wood.x, NEAR.wood.z)),
      registerAction("farm:bridge", () => idle() && useFarm.setState({ panel: "bridge" })),
      registerAction("farm:lantern", () => idle() && useFarm.setState({ panel: "lantern" })),
      registerAction("farm:stall", () => {
        if (!idle() || NEAR.spot === null) return;
        useCommunity.setState({ spot: NEAR.spot });
        useFarm.setState({ panel: "stall" });
      }),
      registerAction("farm:stallv", () => {
        if (!idle() || NEAR.spot === null) return;
        useCommunity.setState({ view: NEAR.spot });
        useFarm.setState({ panel: "stallv" });
      }),
      registerAction("farm:forest", () => farmToast("Rừng Lặng còn ngủ yên. Chú Tùng bảo đợi mùa sau rồi hẵng vào.", "The Silent Forest is still asleep. Uncle Tung says wait until next season.", "info")),
      registerAction("farm:closed", () => farmToast("Cô Lam chưa ra sạp (bán từ 7:00 đến 17:30). Thùng giao hàng cạnh ruộng vẫn nhận nông sản.", "Lam isn't at her stall (open 7:00–17:30). The shipping box by the field still takes produce.", "info")),
    ];
    const offNet = farmNetMount();
    const offCommunity = communityMount();
    if (process.env.NODE_ENV !== "production") Object.assign(window, { __farm: useFarm, __farmCam: FARM, __farmGround: farmGround, __farmNet: useFarmNet, __farmNpc: NPC_LIVE, __farmTalk: openTalk, __farmNear: NEAR, __farmCm: useCommunity, __farmCM: CM });
    return () => {
      offs.forEach((f) => f());
      offNet();
      offCommunity();
      GB_OPEN.on = false;
      CAM.fovKick = 0;
      FARM.on = false;
      setAtmosOverride(null);
      useFarm.setState({ hint: null, plan: false, cell: null, panel: null });
    };
  }, []);

  return (
    <group ref={root}>
      <FarmLoop />
      <LookApply quality={quality} ramp={ramp} />
      <FarmLights />
      <FarmSky />
      <FarmClouds />
      <FarmCamRig />
      <TileCursor />
      <Terrain ramp={ramp} />
      <FieldSoil ramp={ramp} />
      <FarmGrass L={L} />
      <FarmWater />
      <KitScene quality={quality} ramp={ramp} />
      <FarmNpcs ramp={ramp} />
      <TileMarkers />
      <HandTool />
      {!reduced && <Petals count={quality === "low" ? 70 : 160} />}
      <RemotePlayers />
      <FarmBeacon />
      <Player avatarFile={AVATAR_BY_ID[avatar]?.file} ground={farmStandY} blocked={farmBlocked} findNearby={farmNearby} camClamp={farmCamClamp} />
      <CanopyFade />
      <FarmBubbles />
      <Label3D text={useWorld.getState().lang === "vi" ? "Về Quảng trường" : "Back to the Plaza"} position={[GATE.x, 4.7, GATE.z]} maxDist={30} />
    </group>
  );
}

// ───────── nhìn theo giờ → sương / chỉnh màu / LUT / nền / dải toon ─────────
function LookApply({ quality, ramp }: { quality: string; ramp: THREE.DataTexture }) {
  const scene = useThree((s) => s.scene);
  const season = useFarm((s) => s.season);
  const seen = useRef({ rev: -1, season: "", quality: "" });
  useEffect(() => {
    if (!sceneLook("farm", false)) return;
    seen.current.rev = -1;
  }, [season, quality]);
  useFrame(() => {
    const o = seen.current;
    if (o.rev === LOOK.rev && o.season === season && o.quality === quality) return;
    o.rev = LOOK.rev;
    o.season = season;
    o.quality = quality;
    const L = LOOK.L;
    // art bible §7: màu sương = màu chân trời của trời
    setAtmosOverride({ fog: { sun: L.sun, ...L.fog, away: L.sky.hor }, grade: L.grade, lut: quality === "low" ? null : seasonLut(season) });
    if (scene.background instanceof THREE.Color) scene.background.set(L.sky.hor);
    else scene.background = new THREE.Color(L.sky.hor);
    writeRamp(ramp, L.ramp);
  });
  useEffect(
    () => () => {
      scene.background = null;
    },
    [scene],
  );
  return null;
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

// ───────── máy quay góc thứ ba không bị nhà / bảng che (G7) ─────────
/** Player gọi mỗi khung với chỗ máy quay muốn đặt (pos) + điểm nhìn (target): vướng khối che → kéo máy quay vào trước vật, hết vướng
 *  thì lùi ra từ từ (lib/world/farm/farmCamera.ts). Chỉ ở farm (prop camClamp) — Quảng trường / nhà máy không đổi. */
const OCC: { list: Occluder[] | null; k: number; lift: number; at: number } = { list: null, k: 1, lift: 0, at: 0 };
function farmCamClamp(pos: THREE.Vector3, target: THREE.Vector3) {
  const now = performance.now();
  const dt = Math.min(0.1, Math.max(0, (now - OCC.at) / 1000));
  OCC.at = now;
  // quy hoạch: máy quay chéo từ trên cao, không kéo
  if (FARM.on) {
    OCC.k = 1;
    OCC.lift = 0;
    return;
  }
  if (pos.distanceToSquared(target) < 1e-4) return;
  const want = camAvoid(target.x, target.y, target.z, pos.x, pos.y, pos.z, (OCC.list ??= farmOccluders(farmGround)));
  // vật che sát lưng: nâng máy quay qua đỉnh vật; xa hơn: kéo máy quay vào trước vật (cùng luật mượt: vào ngay, ra từ từ)
  OCC.lift = -pullStep(-OCC.lift, -want.lift, dt);
  OCC.k = pullStep(OCC.k, want.k, dt);
  if (OCC.lift > 1e-3) {
    const [x, y, z] = liftCam(target.x, target.y, target.z, pos.x, pos.y, pos.z, OCC.lift);
    pos.set(x, y, z);
  }
  if (OCC.k < 0.999) pos.sub(target).multiplyScalar(OCC.k).add(target);
}

// ───────── tán / thân cây chắn máy quay → đục lỗ mờ (đợt sửa 2 · G7 phần cây; lib/world/farm/canopyFade.ts) ─────────
/** đặt SAU <Player> (useFrame chạy theo thứ tự gắn) để đọc vị trí máy quay của chính khung này; ngực = chân + CANOPY_FADE.chest */
function CanopyFade() {
  useEffect(
    () => () => {
      OCC_U.uOccK.value = 0;
    },
    [],
  );
  useFrame(({ camera }, dt) => {
    const p = useWorld.getState().player;
    OCC_U.uOccCam.value.copy(camera.position);
    OCC_U.uOccEye.value.set(p.x, p.y + CANOPY_FADE.chest, p.z);
    // vào cảnh: bật dần 0,4 s (không bật phụt cả mảng lá)
    OCC_U.uOccK.value = Math.min(1, OCC_U.uOccK.value + Math.min(0.1, dt) * 2.5);
  });
  return null;
}

// ───────── con trỏ ô (khoá lưới 1 m trước mặt nhân vật) ─────────
/** viền ô: khung vuông 4 dải mỏng nổi trên mặt đất; vàng khi ô đã xới / có cây, trắng khi ô trống trồng được; quy hoạch: lưới mờ */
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

// ───────── ánh sáng + bóng (theo giờ) ─────────
const _t = new THREE.Vector3();
const SH = { x: 1e9, y: 0, z: 0, n: 0, rev: -1 };
function FarmLights() {
  const quality = useWorld((s) => s.quality);
  const gl = useThree((s) => s.gl);
  const sun = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const size = quality === "low" ? 0 : quality === "high" ? 2048 : 1024;
  useEffect(() => {
    const prev = gl.shadowMap.enabled;
    gl.shadowMap.enabled = size > 0;
    gl.shadowMap.type = THREE.PCFShadowMap;
    return () => {
      gl.shadowMap.enabled = prev;
    };
  }, [gl, size]);
  const dir = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  useFrame(() => {
    const d = sun.current;
    if (!d) return;
    const L = LOOK.L;
    const relit = SH.rev !== LOOK.rev;
    if (relit) {
      SH.rev = LOOK.rev;
      dir.set(...L.sun).normalize();
      d.color.set(L.sunCol);
      d.intensity = L.sunI;
      if (hemi.current) {
        hemi.current.color.set(L.hemiSky);
        hemi.current.groundColor.set(L.hemiGround);
        hemi.current.intensity = L.hemiI;
      }
    }
    const p = useWorld.getState().player;
    // khung bóng theo người chơi, khoá theo texel (bóng không "bò")
    const half = 24;
    const tex = (2 * half) / Math.max(512, size);
    _t.set(Math.round(p.x / tex) * tex, 0, Math.round(p.z / tex) * tex);
    d.target.position.copy(_t);
    d.position.copy(_t).addScaledVector(dir, 50);
    d.target.updateMatrixWorld();
    // bóng đệm: chỉ vẽ lại khi nhân vật dịch chuyển / nắng đổi hướng, hoặc 1 lần mỗi 20 khung (cánh cối gió, cây lay)
    if (size) {
      const moved = Math.abs(p.x - SH.x) + Math.abs(p.z - SH.z) + Math.abs(p.y - SH.y) > 0.01;
      d.shadow.autoUpdate = false;
      if (moved || relit || ++SH.n >= 20) {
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
      <hemisphereLight ref={hemi} args={["#d4e8ff", "#8fbf6a", 1.2]} />
      <directionalLight
        key={size}
        ref={sun}
        intensity={2.5}
        color="#fff1d6"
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
function Terrain({ ramp }: { ramp: THREE.Texture }) {
  const quality = useWorld((s) => s.quality);
  const season = useFarm((s) => s.season);
  const t = useMemo(() => {
    const L = SEASON_LOOK[season];
    return { geo: buildTerrain(quality === "low" ? 1 : 0.5, L), mat: terrainMaterial(L, ramp) };
  }, [quality, season, ramp]);
  useEffect(
    () => () => {
      t.geo.dispose();
      t.mat.dispose();
    },
    [t],
  );
  return <mesh name="perf:terrain" geometry={t.geo} material={t.mat} receiveShadow />;
}

// ───────── công trình + cây + đạo cụ + luống (gộp theo ô) ─────────
/** chi tiết nhỏ: lưới riêng mỗi ô, tắt khi xa (LOD rẻ nhất: bớt tam giác + lượt vẽ ở góc nhìn xa) */
const DETAIL = new Set(["fk_flowers", "fk_rock_b", "fk_lily", "fk_basket", "fk_fence", "fk_post", "fk_bush"]);
const DETAIL_FAR = 42;
/** không đổ bóng (vẫn nhận bóng) */
const NO_SHADOW = new Set(["fk_wall", "fk_rice", "fk_rock_a", "fk_stairs", "fk_bridge", "fk_tree_cone"]);
/** cây trên đồi (ngoài vùng chơi, luôn xa máy quay ≥ 20 m) dùng LOD1 có sẵn trong bộ kit */
const LOD1: Record<string, string> = { fk_tree_round: "fk_tree_round_l1", fk_tree_sakura: "fk_tree_sakura_l1" };

/** luống: vật liệu HAI MẶT (lá cây trồng một mặt) + đất sẫm dần theo ẩm (aWet: ẩm, lúc tưới, loại ô) */
function bedToon(ramp: THREE.Texture) {
  const m = farmToon(ramp, true);
  m.side = THREE.DoubleSide;
  const prev = m.onBeforeCompile;
  const U = { uNow: { value: 0 } };
  m.onBeforeCompile = (sh, r) => {
    prev.call(m, sh, r);
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 aWet; varying vec3 vWet;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvWet = aWet;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vWet; uniform float uNow;").replace(
      "#include <color_fragment>",
      `#include <color_fragment>
{
  // đất ẩm sẫm dần ~0,9 s sau khi tưới, nhạt dần theo độ ẩm còn lại; ô bón phân ủ lấm tấm vụn sáng
  float plot = step(0.5, vWet.z);
  float wk = plot * smoothstep(0.0, 0.3, vWet.x) * (0.55 + 0.45 * vWet.x) * smoothstep(vWet.y, vWet.y + 0.9, uNow);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.5, 0.57, 0.86), wk);
  if (vWet.z > 1.5) diffuseColor.rgb *= 0.9;
}`,
    );
  };
  m.customProgramCacheKey = () => "farm-bed-v1";
  m.userData.bedU = U;
  return m;
}

function KitScene({ quality, ramp }: { quality: string; ramp: THREE.Texture }) {
  const gltf = useGLTF(FARM_KIT_GLB());
  const tiles = useFarm((s) => s.tiles);
  const animTick = useFarm((s) => s.animTick);
  const kit = useMemo<Kit>(() => extractKit(gltf.scene), [gltf]);
  useEffect(() => {
    KIT_REF.kit = kit;
    return () => {
      KIT_REF.kit = null;
    };
  }, [kit]);
  const mats = useMemo(() => ({ toon: farmToon(ramp), still: farmToon(ramp, false), glow: farmGlow(), bed: bedToon(ramp) }), [ramp]);
  const shadows = quality !== "low";
  const cells = useMemo(() => {
    const inPlay = (x: number, z: number) => x > BOUNDS.x0 - 2 && x < BOUNDS.x1 + 2 && z > BOUNDS.z0 - 2 && z < BOUNDS.z1 + 2;
    const places: Placed[] = farmPlaces()
      .filter((p) => quality !== "low" || p.m !== "fk_rice" || Math.round(p.x * 3 + p.z * 7) % 2 === 0)
      .map((p) => ({ m: LOD1[p.m] && !inPlay(p.x, p.z) && kit.has(LOD1[p.m]) ? LOD1[p.m] : p.m, x: p.x, z: p.z, y: p.y ?? farmGround(p.x, p.z) - (p.m.startsWith("fk_tree") || p.m === "fk_bamboo" ? 0.06 : 0), r: p.r, s: p.s }));
    return byCell(places, 24).map((list) => {
      const det = list.filter((p) => DETAIL.has(p.m));
      const flat = list.filter((p) => !DETAIL.has(p.m) && NO_SHADOW.has(p.m));
      const main = list.filter((p) => !DETAIL.has(p.m) && !NO_SHADOW.has(p.m));
      const cx = list.reduce((a, p) => a + p.x, 0) / list.length;
      const cz = list.reduce((a, p) => a + p.z, 0) / list.length;
      return { paint: mergePlaced(kit, main, false), flat: mergePlaced(kit, flat, false), glow: mergePlaced(kit, list, true), detail: mergePlaced(kit, det, false), cx, cz };
    });
  }, [kit, quality]);
  const bed = useMemo(() => buildBed(kit, tiles), [kit, tiles, animTick]); // eslint-disable-line react-hooks/exhaustive-deps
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
  useEffect(
    () => () => {
      bed.plots?.dispose();
      bed.crops?.dispose();
    },
    [bed],
  );
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);
  const rot = useRef<THREE.Mesh>(null);
  const dets = useRef<(THREE.Mesh | null)[]>([]);
  const glowRev = useRef(-1);
  useFrame(({ camera }, dt) => {
    if (rot.current) rot.current.rotation.z -= dt * 0.55;
    const far = quality === "low" ? DETAIL_FAR * 0.7 : DETAIL_FAR;
    cells.forEach((c, i) => {
      const m = dets.current[i];
      if (m) m.visible = Math.hypot(camera.position.x - c.cx, camera.position.z - c.cz) < far;
    });
    (mats.bed.userData.bedU as { uNow: { value: number } }).uNow.value = performance.now() / 1000;
    if (glowRev.current !== LOOK.rev) {
      glowRev.current = LOOK.rev;
      glowLevel(mats.glow, LOOK.L.glow);
    }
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
      {bed.plots && <mesh name="perf:bed" geometry={bed.plots} material={mats.bed} receiveShadow={shadows} />}
      {bed.crops && <mesh name="perf:crops" geometry={bed.crops} material={mats.bed} castShadow={quality === "high"} receiveShadow={shadows} />}
      {rotor && <mesh ref={rot} geometry={rotor} material={mats.still} position={[WINDMILL.x + ROTOR_HUB[0], wy + ROTOR_HUB[1], WINDMILL.z + ROTOR_HUB[2]]} castShadow={shadows} />}
      <FarmFxLayer bedMat={mats.bed} />
      <FarmHouses kit={kit} ramp={ramp} shadows={shadows} />
      <FarmCommunity kit={kit} ramp={ramp} shadows={shadows} />
    </group>
  );
}

/** luống: ô đất (ẩm → shader sẫm dần) + cây theo giai đoạn; bỏ qua ô đang diễn hoạt cảnh (lớp FX vẽ riêng) */
function buildBed(kit: Kit, tiles: CropTile[]): { plots: THREE.BufferGeometry | null; crops: THREE.BufferGeometry | null } {
  const plots: Placed[] = [];
  const crops: Placed[] = [];
  const wet: number[] = [];
  for (const t of tiles) {
    const y = farmGround(t.x, t.z);
    plots.push({ m: "fk_plot", x: t.x, y, z: t.z });
    const k = cellKey(t.x, t.z);
    wet.push(t.moist ?? (t.wet ? 1 : 0), WET_AT.get(k) ?? 0, t.fert ? 2 : 1);
    if (t.crop && t.state && !ANIM.has(k)) crops.push({ m: `cr_${t.crop}_${t.state}`, x: t.x, y: y + PLOT_TOP, z: t.z, r: cropYaw(t.x, t.z, t.crop) });
  }
  const pg = mergePlaced(kit, plots, false);
  if (pg) {
    const n = pg.getAttribute("position").count;
    const per = n / Math.max(1, plots.length);
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const j = Math.floor(i / per) * 3;
      a[i * 3] = wet[j];
      a[i * 3 + 1] = wet[j + 1];
      a[i * 3 + 2] = wet[j + 2];
    }
    pg.setAttribute("aWet", new THREE.BufferAttribute(a, 3));
  }
  return { plots: pg, crops: mergePlaced(kit, crops, false) };
}

// ───────── tương tác ─────────
function shortWhy(why: string | null, vi: boolean): string {
  const M: Record<string, [string, string]> = {
    stamina: ["hết sức", "no energy"],
    "empty-can": ["bình cạn", "can empty"],
    "no-seed": ["hết hạt", "no seeds"],
    tilled: ["đã xới", "tilled"],
    planted: ["đã có cây", "planted"],
    untilled: ["chưa xới", "untilled"],
    "not-ready": ["chưa chín", "not ripe"],
    "full-can": ["bình đầy", "can full"],
    "no-compost": ["chưa có phân", "no compost"],
    "wilted-wait": ["cần tưới", "needs water"],
    visit: ["chỉ tưới hộ", "water only"],
    "visit-wet": ["không cần tưới", "no water needed"],
  };
  const m = why ? M[why] : null;
  return m ? m[vi ? 0 : 1] : "";
}
/** đối tượng đang ở gần (farmNearby ghi, hành động farm:talk / farm:trade đọc) */
const NEAR: { npc: NpcId | null; peer: string | null; wood: { i: number; x: number; z: number } | null; spot: number | null } = { npc: null, peer: null, wood: null, spot: null };
const _pp = { x: 0, y: 0, z: 0, zone: "" };
/** Cô Lam có đang đứng sạp không (để sạp mở / đóng) */
function lamAtStall(): boolean {
  const l = NPC_LIVE.get("lam");
  return !!l && l.visible && !l.moving && Math.hypot(l.x - NODES.lamStall[0], l.z - NODES.lamStall[1]) < 0.8;
}
function farmNearby(p: THREE.Vector3): Nearby | null {
  const vi = useWorld.getState().lang === "vi";
  NEAR.npc = null;
  NEAR.peer = null;
  NEAR.wood = null;
  NEAR.spot = null;
  // đang mở bảng / hộp thoại: không gợi ý "[F] …" (F đang dùng cho hộp thoại)
  if (useFarm.getState().panel) return null;
  if (Math.hypot(p.x - GATE.x, p.z - (GATE.z + 0.6)) < 2.2) return { kind: "portal", id: "hub", label: vi ? "Về Quảng trường" : "Back to the Plaza" };
  if (Math.hypot(p.x - SLEEP_AT.x, p.z - SLEEP_AT.z) < 1.9) return { kind: "action", id: "farm:sleep", label: vi ? "Vào nhà ngủ" : "Go to bed" };
  // sạp: Cô Lam đứng sạp → nói chuyện (có lựa chọn Mua bán); vắng → sạp đóng
  if (Math.hypot(p.x - SHOP_AT.x, p.z - SHOP_AT.z) < 2.2) {
    if (lamAtStall()) {
      NEAR.npc = "lam";
      return { kind: "action", id: "farm:talk", label: vi ? "Cô Lam · mua bán" : "Lam · trade" };
    }
    return { kind: "action", id: "farm:closed", label: vi ? "Sạp Cô Lam · đang đóng" : "Lam's stall · closed" };
  }
  // người làng gần nhất (≤ 2,2 m)
  let best: NpcId | null = null;
  let bd = 2.2;
  for (const id of NPC_IDS) {
    const l = NPC_LIVE.get(id);
    if (!l?.shown) continue;
    const d = Math.hypot(p.x - l.x, p.z - l.z);
    if (d < bd) {
      bd = d;
      best = id;
    }
  }
  if (best) {
    NEAR.npc = best;
    return { kind: "action", id: "farm:talk", label: vi ? `Nói chuyện với ${NPCS[best].name.vi}` : `Talk to ${NPCS[best].name.en}` };
  }
  const cm = communityNear(p, vi);
  if (cm) return cm;
  const bf = frontOf(BOARD, 1.1);
  if (Math.hypot(p.x - bf.x, p.z - bf.z) < 1.6) return { kind: "action", id: "farm:board", label: vi ? "Bảng Việc Làng" : "Village Job Board" };
  const mf = frontOf(MAILBOX, 0.9);
  if (Math.hypot(p.x - mf.x, p.z - mf.z) < 1.5) return { kind: "action", id: "farm:post", label: vi ? "Hộp Thư Lá · ghé vườn bạn" : "Leaf Post · visit friends" };
  if (Math.hypot(p.x - SHIP_AT.x, p.z - SHIP_AT.z) < 1.5) return { kind: "action", id: "farm:ship", label: vi ? "Thùng giao hàng · bán" : "Shipping box · sell" };
  // người chơi khác đứng gần → mời đổi đồ (F2)
  if (useFarmNet.getState().on && !useFarmNet.getState().trade) {
    const now = Date.now();
    let pb = 2.6;
    for (const peer of netPeers().values()) {
      if (!samplePeerPos(peer, now, _pp)) continue;
      const d = Math.hypot(p.x - _pp.x, p.z - _pp.z);
      if (d < pb) {
        pb = d;
        NEAR.peer = peer.id;
      }
    }
    if (NEAR.peer) {
      const name = netPeers().get(NEAR.peer)?.name || (vi ? "bạn" : "friend");
      return { kind: "action", id: "farm:trade", label: vi ? `Mời ${name} đổi đồ` : `Trade with ${name}` };
    }
  }
  // tác vụ trên ô: điện thoại dùng nút lớn riêng (không trùng gợi ý)
  if (COARSE()) return null;
  const f = planFor();
  if (!f) return null;
  const why = f.plan.ok ? "" : shortWhy(f.plan.why, vi);
  return { kind: "action", id: "farm:use", label: actionLabel(f.plan, vi) + (why ? ` · ${why}` : "") };
}

/** F2 cộng đồng: bó cành khô · đầu Cầu Gom Gỗ / bia đá · đầu bến thả đèn · chỗ trải khăn · đầu cầu bên kia (Rừng Lặng) */
function communityNear(p: THREE.Vector3, vi: boolean): Nearby | null {
  const day = useFarm.getState().hud.day;
  for (const w of woodLeft(CM.c, day))
    if (Math.hypot(p.x - w.x, p.z - w.z) < 1.35) {
      NEAR.wood = { i: w.i, x: w.x, z: w.z };
      return { kind: "action", id: "farm:wood", label: vi ? `Nhặt cành khô · ${w.n} gỗ` : `Pick up dry wood · ${w.n}` };
    }
  if (GB_OPEN.on && p.x < GBRIDGE.x + GB_ARC.x1 + 0.2 && Math.abs(p.z - GBRIDGE.z) < 1) return { kind: "action", id: "farm:forest", label: vi ? "Rừng Lặng · chưa mở" : "Silent Forest · not open yet" };
  if (Math.hypot(p.x - GB_AT.x, p.z - GB_AT.z) < 1.7 || Math.hypot(p.x - GB_STELE.x, p.z - GB_STELE.z) < 1.5) {
    return { kind: "action", id: "farm:bridge", label: vi ? "Cầu Gom Gỗ · góp gỗ" : "Gathering Bridge · give wood" };
  }
  if (Math.hypot(p.x - LAN_AT.x, p.z - LAN_AT.z) < 1.4) return { kind: "action", id: "farm:lantern", label: lanternOpen() ? (vi ? "Thả đèn hoa sen" : "Float a lantern") : vi ? "Bến Đèn Trôi · thả từ 18:00" : "Lantern Pier · from 18:00" };
  const st = useCommunity.getState();
  for (let i = 0; i < MAT_SPOTS.length; i++) {
    const sp = MAT_SPOTS[i];
    if (Math.hypot(p.x - sp.x, p.z - sp.z) > 1.6) continue;
    NEAR.spot = i;
    if (st.mine?.spot === i) return { kind: "action", id: "farm:stall", label: vi ? "Khăn của em · xem / gấp" : "Your cloth · view / pack" };
    const other = st.stalls.find((r) => r.spot === i);
    if (other) return { kind: "action", id: "farm:stallv", label: vi ? `Xem khăn của ${other.name}` : `Browse ${other.name}'s cloth` };
    if (st.mine) {
      NEAR.spot = null;
      return null;
    }
    return { kind: "action", id: "farm:stall", label: vi ? "Trải khăn bán hàng" : "Lay out a market cloth" };
  }
  return null;
}

export { SPAWN as FARM_SPAWN };
