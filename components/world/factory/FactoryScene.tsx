"use client";
/**
 * Bến Bình Lưu — cảnh 3D (docs/ai-reviews/factory-map/PLAN.md §3).
 * Hiển thị chỉ ĐỌC dữ liệu từ lõi (Worker): bố cục (khi đổi cấu trúc) + khung (vị trí món, trạng thái máy) — không React state
 * theo khung. Đất = một hình gộp; băng / công trình / đèn / món vẽ theo chunk + LOD (factoryRender.ts): mỗi họ ≤ 2 lệnh vẽ (gần / xa)
 * bất kể cỡ bản đồ, chỉ phần nhìn thấy được gửi lên GPU.
 * Máy quay nhìn xuống chéo (xoay 90° khi màn hình dọc để trục dài của đảo nằm dọc màn), kéo / chụm để di chuyển, phóng to.
 * Xây: chuột (kéo băng, R xoay, chuột phải gỡ), chạm (kéo một ngón hoặc chạm–chạm, hai ngón = di chuyển), tay cầm (tâm màn).
 */
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { DX, DY, KIND, TER, isRs4Kind, opposite, type Dir } from "@/lib/world/factory/defs";
import { beltPath, isBeltTool, isWaterTool, strokeCmds, toolCmd, type ToolId } from "@/lib/world/factory/levels";
import { acceptsTravel, connectLast, protectGates } from "@/lib/world/factory/diag";
import { dragEnd } from "@/lib/world/factory/gesture";
import { ARROWS, camQuarter, screenDir } from "@/lib/world/factory/facing";
import { sinkName, turnable } from "@/lib/world/factory/toolNames";
import { qolToast } from "../ui/notes";
import { lastDevice } from "@/lib/world/prefs";
import { fxReducedMotion } from "../fx/fxClock";
import { Label3D } from "../ui/Labels";
import { transitBusy } from "../ui/transit";
import { useWorld } from "../store";
import { beltClock, famGeo, landMergedGeo, toonVC, type FamKey } from "./factoryGeo";
import { setAtmosOverride, type SceneLook } from "../fx/sceneLook";
// lượt "Sống động": ngày – đêm, âm thanh nhà máy, biển sống (thuyền, sóng vỗ vách đá)
import { FactoryDayNight, dayLive } from "./FactoryDayNight";
import { FactorySound, soundLive } from "./FactorySound";
import { rotateSfx } from "./factoryAudio";
import { FactorySea, seaLive } from "./FactorySea";
import { create } from "zustand";
import {
  ISLANDS,
  OccMap,
  cellElev,
  pickGround,
  BELT_LIFT,
  setTerrain,
  applyIslandLook,
  setA1bLook,
  floorMaterial,
  grassGeo,
  grassMaterial,
  cliffRocks,
  islandOf,
  lookU,
  oceanMaterial,
  outsOf,
  routeCells,
  shoreMaterial,
  shoreRingGeo,
  skyMaterial,
  type IslandId,
} from "./factoryLook";
import { BORROW, FactoryRender, RCFG, famOf, type FamKey2, type RFamKey } from "./factoryRender";
import { islandLut } from "./factoryLut";
import { FactoryShafts } from "./FactoryShafts";
import { FactoryOverlays } from "./overlays/FactoryOverlays";
import { FactoryWater } from "./FactoryWater";
import { pickTagAnchor, sinkLabel, type AvoidPt, type TagCand } from "./sinkLabel";
import { useCoach } from "./ui/coachStore";
import { pierGeo, planPiers } from "./dressPlan";
import { SEA_Y } from "./factoryBargeRig";
import { FactoryOrbit } from "./FactoryOrbit";
import { CoopLayer } from "./CoopLayer";
// sandbox thế giới mở (Giai đoạn 2 — A2): vệt quặng + máy quay theo khung
import { SandboxLayer } from "./sandbox/SandboxLayer";
import { camFocus } from "./sandbox/sandboxState";
import { FactoryDress, useDressReady } from "./FactoryDress";
import { LEVEL2_BY_ID } from "@/lib/world/factory/levels2";
import { buildTerrainChunks, terrainBase, terrainBaseCommon, terrainNeeded, type TerrainSrc } from "./overlays/terrainMesh";
/** họ có công cụ xây giai đoạn 0 (hình thủ tục dựng sẵn cho bóng ma) */
const GHOST_FAMS: FamKey[] = ["split", "chest", "press", "assemble"];
/** họ hình bóng ma của công cụ: dựng lệnh đặt của công cụ rồi tra famOf (một ánh xạ với lô vẽ); hầm / cầu (đặt hai đầu) → null */
function ghostFam(tool: string): RFamKey | null {
  if (tool === "view" || tool === "remove" || isBeltTool(tool) || tool === "tunnel" || tool === "bridge") return null;
  const c = toolCmd(tool as ToolId, 0, 0, 0);
  if (c.k !== "place") return null;
  return famOf({ id: -1, kind: c.kind, dir: 0, x: 0, y: 0, entry: 0, p0: c.p0 ?? 0, p1: c.p1 ?? 0, seg: -1, locked: false } as MirrorEnt);
}
import { GRAIN_K, factoryModels, loadFactoryModels, modelU, setIsland } from "./factoryModels";
import { issue, live, loadLevel, mirrorMap, placeAt, removeAt, rotateAt, sitesNow, specOf, stars2, startFactory, stopFactory, useFactory, type MirrorEnt } from "./factoryState";
// Lượt Vui: juice sản xuất, cinematic hoàn thành màn, sản lượng tổng / mốc (factoryJuice.ts · factoryCine.ts · factoryEvents.ts)
import { CINE_BOOST_MAX, cineActive, cineBoost, cineStep, endCine, startCine, type CineFx } from "./factoryCine";
import { noteTools, resetSinkCounters, useFactoryOutput } from "./factoryEvents";
import { FactoryLife } from "./FactoryLife";

export { famOf };
/** họ A1d chỉ có mẫu Blender (không hình thủ tục) */
const MODEL_OF2: Record<string, true> = { pipeO: true, pipeI: true, pipeL: true, pipeT: true, pipeX: true, tank: true, pump: true, intake: true, valve: true, sensor: true, gate: true };

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpS = new THREE.Vector3(1, 1, 1);
const tmpV3 = new THREE.Vector3();
const tmpP = new THREE.Vector3();
const Y = new THREE.Vector3(0, 1, 0);
const tmpCol = new THREE.Color();
const wx = (gx: number) => gx - live.W / 2;
const wz = (gy: number) => gy - live.H / 2;

/** hướng xây → góc quay quanh trục y (hình dựng hướng +x) */
const yawOf = (d: number) => (-d * Math.PI) / 2;

/** cầu nối hiệu ứng cho cinematic (Batches đăng ký khi FactoryRender sẵn sàng) */
const juiceFx: { fx: CineFx | null } = { fx: null };
export const juiceBusy = () => cineActive();

/** trạng thái con trỏ xây (đọc trong useFrame) */
export const cursor = {
  hover: null as null | { x: number; y: number },
  over: false,
  path: null as null | { x: number; y: number; dir: Dir }[],
  removing: null as null | { x: number; y: number }[],
  pressing: false,
  /**
   * màn cảm ứng không có con trỏ lơ lửng → không thấy bóng ma trước khi chạm (chơi thử mù đợt 5: không xoay trước khi đặt được). Bấm
   * nút Xoay (ui/TurnButton) → bóng ma XEM TRƯỚC hiện ở ô trống gần tâm màn (`aim`) tới `until` (ms, performance.now) để thấy nó quay
   */
  aim: null as null | { x: number; y: number; until: number },
};
/** thời gian bóng ma xem trước còn hiện sau lần bấm Xoay cuối (ms) */
export const AIM_MS = 3200;

/** ô (x, y) đặt được công cụ hiện tại? */
export function cellOk(x: number, y: number, belt: boolean) {
  if (x < 0 || y < 0 || x >= live.W || y >= live.H) return false;
  const c = y * live.W + x;
  // bộ luật 4: luồng / bến / đèn / sà lan chỉ trên NƯỚC (cùng luật lõi) — trước: mọi công cụ đòi đất nên nét luồng bị lọc sạch
  const wet = isWaterTool(useFactory.getState().tool);
  if (wet ? !(live.layout?.tflags ? live.layout.tflags[c] & TER.WATER : !live.land[c]) : !live.land[c]) return false;
  const e = live.grid.get(c);
  if (!e) return true;
  return belt && e.kind === (wet ? KIND.LANE : KIND.BELT) && !e.locked;
}

/** thực thể ở ô n có đẩy hàng vào ô (x, y) không */
function feeds(n: MirrorEnt, x: number, y: number) {
  const outs = n.kind === KIND.SPLIT ? [(n.dir + 3) & 3, n.dir, (n.dir + 1) & 3] : n.kind === KIND.SINK ? [] : [n.dir];
  return outs.some((d) => n.x + DX[d] === x && n.y + DY[d] === y);
}
/** ô (x, y) có nhận hàng đi theo hướng d không (cùng luật với lõi) */
function accepts(x: number, y: number, d: number) {
  const e = live.grid.get(y * live.W + x);
  return !!e && acceptsTravel(e, d);
}

// ───────────── gốc cảnh ─────────────

export function FactoryScene() {
  useEffect(() => {
    startFactory();
    return () => stopFactory();
  }, []);
  return (
    <group>
      <FactorySky />
      {/* Giai đoạn 1 — hình ảnh: đèn / bóng / bảng màu theo đảo, texture chiếm chỗ (bóng tiếp xúc, tiêu điểm) — factoryLook.ts */}
      <FactoryLookDriver />
      <FactoryLights />
      <Ocean />
      <Island />
      {/* Giai đoạn 1 — cảnh quan: kè bậc, cột basalt, gờ dốc, sơn sàn, đạo cụ quanh đảo (FactoryDress.tsx / dressPlan.ts) */}
      <DressLayer />
      {/* A1 · mỹ thuật Endfield: tia nắng thế giới (bậc cao) — FactoryShafts.tsx */}
      <ShaftLayer />
      <BuildCursor />
      <FocusPorts />
      <WorldLabels />
      <CameraRig />
      {/* sau CameraRig: cắt khung nhìn theo vị trí máy quay của CHÍNH khung này */}
      <Batches />
      {/* Lượt Vui: thế giới sống — drone chở hàng giữa các bến, chim biển (FactoryLife.tsx) */}
      <FactoryLife />
      {/* B4 · đường thuỷ: luồng, bến, đèn tín hiệu, sà lan (FactoryWater.tsx — chỉ dựng khi bản đồ có ô luồng) */}
      <FactoryWater />
      {/* B5 · Trạm Kinh Tuyến: cửa phóng, bệ đón, khoang bay, bão từ (FactoryOrbit.tsx — chỉ dựng khi bản đồ có bộ luật 5) */}
      <FactoryOrbit />
      {/* lượt "Sống động": thuyền ngoài khơi + vệt sóng đuôi, sóng bọt vỗ chân vách đá (FactorySea.tsx); âm thanh (FactorySound.tsx) */}
      <FactorySea />
      <FactorySound />
      {/* màn 4–12: lớp Điện, bóng ma hầm / cầu / tay gắp, công trình dự phòng (overlays/FactoryOverlays.tsx) */}
      <FactoryOverlays />
      <SandboxLayer />
      {/* co-op: con trỏ / bóng người chơi khác + vùng nhìn (AOI) cho món */}
      <CoopLayer />
      <InputController />
      <DevHooks />
    </group>
  );
}

// ───────────── trời + biển ─────────────

function FactorySky() {
  const mat = useMemo(() => skyMaterial(), []);
  useEffect(() => () => mat.dispose(), [mat]);
  // trời theo máy quay (shader chỉ dùng hướng): bản đồ rất lớn đẩy máy quay ra xa hơn bán kính cầu trời
  const sky = useRef<THREE.Mesh>(null);
  useFrame(({ camera }) => void sky.current?.position.copy(camera.position));
  return (
    <mesh ref={sky} material={mat} frustumCulled={false} renderOrder={-10}>
      <sphereGeometry args={[420, 32, 16]} />
    </mesh>
  );
}

function Ocean() {
  const mat = useMemo(() => oceanMaterial(), []);
  useEffect(() => () => mat.dispose(), [mat]);
  // biển phủ quá mép đảo cả khi bản đồ rất lớn (thử tải ×16)
  const sea = Math.max(1, (Math.max(live.W, live.H) * 3 + 60) / 600);
  // vẽ SAU đất và công trình (groupOrder 2): phần biển bị đảo che bị loại sớm bằng depth (cùng kết quả — mọi thứ đều đục)
  return (
    <group renderOrder={2}>
      <mesh material={mat} rotation-x={-Math.PI / 2} position={[0, -0.32, 0]} scale={[sea, sea, 1]} frustumCulled={false} receiveShadow>
        <planeGeometry args={[600, 600, 1, 1]} />
      </mesh>
    </group>
  );
}

// ───────────── look: đảo, đèn, bóng, tiêu điểm (Giai đoạn 1 — hình ảnh) ─────────────

/** đảo ép bằng móc dev (`__factoryRender.island`) — null = theo màn */
const useLookDev = create<{ island: IslandId | null; lut: boolean; ao: boolean }>(() => ({ island: null, lut: true, ao: true }));
/** A1b: AO rẻ trong SceneAtmos — bán kính 0,55 m (khe máy / chân băng / mép gờ), tắt dần sau 60 m */
const AO_LOOK = { radius: 0.55, strength: 0.75, far: 60 };
/** bậc chất lượng → shadow map: "low" (điện thoại) không có (bóng giả trên sàn), "mid" 1024², "high" 2048² */
const SHADOW_MAP: Record<string, number> = { low: 0, mid: 1024, high: 2048 };
/** trạng thái look đọc trong useFrame của các thành phần khác */
export const look = { island: "binhLuu" as IslandId, shadowSize: 0, shadowK: 0 };

function useIsland(): IslandId {
  const level = useFactory((s) => s.level);
  const dev = useLookDev((s) => s.island);
  return dev ?? islandOf(specOf(level));
}

function FactoryLookDriver() {
  const island = useIsland();
  // móc dev so sánh trước / sau (__factoryDress.setState({ legacy: true })): bậc nền cũ, sàn cũ, không cửa eo, không cảnh quan
  const legacy = useDressReady((s) => s.legacy);
  const rev = useFactory((s) => s.rev);
  const tool = useFactory((s) => s.tool);
  const phase = useFactory((s) => s.phase);
  const selected = useFactory((s) => s.selected);
  const occ = useMemo(() => new OccMap(), []);
  const focusKey = useRef("");
  const hoverAt = useRef({ cell: -1, t: 0 });
  useEffect(
    () => () => {
      occ.dispose();
      setAtmosOverride(null);
    },
    [occ],
  );
  // bảng màu đảo: uniform + màu đỉnh mẫu Blender + sương / chỉnh màu (kẹp sương trên sân xây)
  // A1b: bảng sáng mới (móc dev so sánh `__factoryDress.setState({ a1b: false })` → bảng A1)
  const a1b = useDressReady((s) => s.a1b && !s.legacy);
  useEffect(() => {
    look.island = island;
    setA1bLook(a1b);
    applyIslandLook(island);
    if (factoryModels.set) setIsland(factoryModels.set, island);
  }, [island, a1b]);
  // LUT 3D theo đảo (factoryLut.ts) ở bậc ≥ mid; điện thoại giữ chỉnh tham số (RESEARCH_RENDER_CODEX §4.6). Móc dev: __factoryLut(false)
  const quality = useWorld((s) => s.quality);
  const lutDev = useLookDev((s) => s.lut);
  const aoDev = useLookDev((s) => s.ao);
  useEffect(() => {
    const L = ISLANDS[island];
    const atmos: SceneLook = {
      fog: { sun: L.sun, away: L.fogAway, sunward: L.fogSun, sunPow: 5, start: 30, density: 0.009, y0: -0.5, height: 8, max: 0.5, yard: { hx: live.W / 2 + 1.5, hz: live.H / 2 + 1.5, cap: 0.1 } },
      grade: L.grade,
      lut: quality !== "low" && lutDev ? islandLut(island, L) : null,
      // A1b: AO rẻ từ depth (SceneAtmos) — chỉ bậc high; móc dev __factoryAo(false)
      ao: quality === "high" && a1b && aoDev ? AO_LOOK : null,
    };
    setAtmosOverride(atmos);
    // ngày – đêm (FactoryDayNight): sửa màu / hướng sương tại chỗ theo giờ
    dayLive.atmos = atmos;
  }, [island, rev, quality, lutDev, a1b, aoDev]);
  // texture chiếm chỗ + cao độ bậc: dựng lại theo bố cục
  useLayoutEffect(() => {
    const ts = terrainSrc();
    setTerrain(ts, ts ? (legacy ? terrainBaseCommon(ts) : terrainBase(ts)) : 0);
    lookU.uMouth.value = ts && !legacy ? 1 : 0;
    lookU.uLegacy.value = legacy ? 1 : 0;
    occ.build(live.W, live.H, live.land, live.grid, live.layout?.tflags, TER.WATER);
    focusKey.current = "";
  }, [rev, occ, legacy]);
  // lưới ô chỉ khi đang cầm công cụ xây
  useEffect(() => {
    lookU.uGrid.value = tool !== "view" && phase !== "measure" ? 1 : 0;
  }, [tool, phase]);
  // tiêu điểm: công trình đang chọn, hoặc (công cụ Xem, chưa chọn) công trình dưới con trỏ sau 150 ms
  useFrame((st) => {
    lookU.uTime.value = st.clock.elapsedTime;
    lookU.uMotion.value = fxReducedMotion() ? 0 : 1;
    let target: MirrorEnt | undefined;
    if (selected !== null) target = live.byId.get(selected);
    else if (tool === "view" && cursor.over && cursor.hover && !cursor.pressing) {
      const h = cursor.hover;
      const c = h.x >= 0 && h.y >= 0 && h.x < live.W && h.y < live.H ? h.y * live.W + h.x : -1;
      if (c !== hoverAt.current.cell) hoverAt.current = { cell: c, t: st.clock.elapsedTime };
      const e = c >= 0 ? live.grid.get(c) : undefined;
      if (e && e.kind !== KIND.BELT && st.clock.elapsedTime - hoverAt.current.t > 0.15) target = e;
    }
    const key = target ? `${target.id}:${rev}` : "";
    if (key === focusKey.current) return;
    focusKey.current = key;
    occ.setFocus(target ? routeCells(live.W, live.H, live.grid, target) : new Map());
    focus.ent = target ?? null;
  });
  return <FactoryDayNight island={island} />;
}
/** địa hình bậc của bản đồ bộ luật 2 (null = đất phẳng như giai đoạn 0) */
function terrainSrc(): TerrainSrc | null {
  const L = live.layout;
  if (!L || L.ruleset !== 2 || !L.height || L.W !== live.W || L.H !== live.H) return null;
  const src: TerrainSrc = { W: L.W, H: L.H, land: L.land, height: L.height, tflags: L.tflags, ramp: L.ramp };
  return terrainNeeded(src) ? src : null;
}
/** công trình đang được tô tiêu điểm (FocusPorts đọc) */
const focus = { ent: null as MirrorEnt | null };

/** thống kê cache bóng (móc dev __factoryShadow): số khung / số lần vẽ lại; `shAlways` = vẽ lại mỗi khung như trước A1 (đo so sánh) */
const shStat = { frames: 0, updates: 0 };
const shAlways = { on: false };
let shFrame = 0;
const _sun = new THREE.Vector3();
const _tgt = new THREE.Vector3();
const _r = new THREE.Vector3();
const _u = new THREE.Vector3();
function FactoryLights() {
  const island = useIsland();
  const quality = useWorld((s) => s.quality);
  // A1b: bảng sáng đổi theo móc so sánh (ISLANDS sửa tại chỗ bởi setA1bLook) → vẽ lại đèn
  useDressReady((s) => s.a1b && !s.legacy);
  const L = ISLANDS[island];
  const size = SHADOW_MAP[quality] ?? 0;
  const key = useRef<THREE.DirectionalLight>(null);
  // ngày – đêm: cường độ / màu đèn theo bảng sống (FactoryDayNight chạy trước trong cây → giá trị của chính khung này)
  const hemiRef = useRef<THREE.HemisphereLight>(null);
  const ambRef = useRef<THREE.AmbientLight>(null);
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    look.shadowSize = size;
    const prevEn = gl.shadowMap.enabled;
    const prevType = gl.shadowMap.type;
    gl.shadowMap.enabled = size > 0;
    gl.shadowMap.type = THREE.PCFShadowMap;
    return () => {
      gl.shadowMap.enabled = prevEn;
      gl.shadowMap.type = prevType;
    };
  }, [size, gl]);
  // cache shadow map (A1): chỉ vẽ lại khi khung bóng (đã khoá texel) / bố cục / đảo đổi, vài khung sau khi tải, hoặc khi mô phỏng đang
  // chạy (bộ phận động: búa ép, kẹp, tay gắp) — 30 Hz. Máy quay + bố cục đứng yên, sim dừng → 0 lượt vẽ bóng.
  const rev = useFactory((s) => s.rev);
  const shKey = useRef("");
  const shWarm = useRef(0);
  useEffect(() => {
    shWarm.current = 90;
  }, [rev, island, size]);
  useFrame(() => {
    const d = key.current;
    if (!d) return;
    const dl = dayLive.look;
    _sun.copy(dayLive.dir);
    d.intensity = dl.key;
    d.color.copy(dl.sunCol);
    const hm = hemiRef.current;
    if (hm) {
      hm.color.copy(dl.hemiSky);
      hm.groundColor.copy(dl.hemiGround);
      hm.intensity = dl.hemi;
    }
    if (ambRef.current) ambRef.current.intensity = dl.amb;
    // bóng chỉ cho vùng đang thao tác: tâm = tâm nhìn của máy quay, nửa cạnh theo khoảng cách (kẹp 7–24 m); nhìn quá xa → tắt dần
    // (bản xa không đổ bóng), sàn dùng bóng giả từ texture chiếm chỗ thay thế
    const half = THREE.MathUtils.clamp(cam.dist * 0.72, 7, 24);
    const k = size ? 1 - THREE.MathUtils.smoothstep(cam.dist, 30, 44) : 0;
    look.shadowK = k;
    lookU.uFakeSh.value = 1 - k;
    _tgt.set(cam.tx, 0, cam.tz);
    if (size) {
      const sh = d.shadow;
      sh.intensity = k * 0.85 * dl.shadowK;
      sh.autoUpdate = false;
      // khoá tâm bóng theo texel trong hệ toạ độ của đèn → bóng không "bò" khi kéo máy quay
      const texel = (2 * half) / size;
      _r.crossVectors(Y, _sun).normalize();
      _u.crossVectors(_sun, _r).normalize();
      const a = Math.round(_tgt.dot(_r) / texel) * texel;
      const b = Math.round(_tgt.dot(_u) / texel) * texel;
      const c = _tgt.dot(_sun);
      _tgt.set(0, 0, 0).addScaledVector(_r, a).addScaledVector(_u, b).addScaledVector(_sun, c);
      const oc = sh.camera as THREE.OrthographicCamera;
      if (oc.right !== half) {
        oc.left = oc.bottom = -half;
        oc.right = oc.top = half;
        oc.updateProjectionMatrix();
      }
    }
    d.target.position.copy(_tgt);
    d.position.copy(_tgt).addScaledVector(_sun, 40);
    d.target.updateMatrixWorld();
    if (size) {
      const sh = d.shadow;
      const on = k > 0.001;
      // khoá: khung bóng + đảo + mẫu GLB / đạo cụ đã nạp (nạp xong → vẽ lại một lần)
      const kk = on ? `${_tgt.x.toFixed(3)},${_tgt.y.toFixed(3)},${_tgt.z.toFixed(3)},${half.toFixed(3)},${island},${factoryModels.set ? 1 : 0}${useDressReady.getState().props ? 1 : 0}` : "off";
      // sim đang chạy = khung lõi mới tới gần đây với tốc độ > 0 (dừng thì lõi ngừng gửi khung → khung cuối vẫn mang speed cũ)
      const running = (live.frame?.speed ?? 0) > 0 && performance.now() - live.frameAt < 250;
      if (on && (shAlways.on || kk !== shKey.current || shWarm.current > 0 || (running && (shFrame = (shFrame + 1) & 1) === 0))) {
        sh.needsUpdate = true;
        shStat.updates++;
      }
      shStat.frames++;
      if (shWarm.current > 0) shWarm.current--;
      shKey.current = kk;
      // ma trận của map ĐANG dùng (cập nhật ở lượt vẽ bóng — cache thì giữ nguyên, khớp nội dung map)
      lookU.uShMat.value.copy(sh.matrix);
      lookU.uShOn.value = on ? 1 : 0;
    } else lookU.uShOn.value = 0;
  });
  return (
    <>
      <hemisphereLight ref={hemiRef} args={[L.hemiSky, L.hemiGround, L.hemi]} />
      <directionalLight
        key={size}
        ref={key}
        intensity={L.key}
        color={L.sunCol}
        castShadow={size > 0}
        shadow-mapSize={[size || 512, size || 512]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.025}
        shadow-camera-near={1}
        shadow-camera-far={90}
      />
      <ambientLight ref={ambRef} intensity={L.amb} />
    </>
  );
}

/**
 * Cổng của công trình đang được tiêu điểm: đầu ra = mũi tên nổi màu hổ phách, đầu vào đã nối = khe chữ V màu ngọc (đọc được cả khi
 * ảnh xám: hình khác nhau). Một lệnh vẽ / loại, ≤ 12 dấu.
 */
function FocusPorts() {
  const outGeo = useMemo(() => {
    const sh = new THREE.Shape();
    sh.moveTo(0.2, 0);
    sh.lineTo(-0.02, 0.2);
    sh.lineTo(-0.02, 0.09);
    sh.lineTo(-0.16, 0.09);
    sh.lineTo(-0.16, -0.09);
    sh.lineTo(-0.02, -0.09);
    sh.lineTo(-0.02, -0.2);
    sh.closePath();
    return new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: false }).rotateX(-Math.PI / 2);
  }, []);
  const inGeo = useMemo(() => {
    // khe chữ V hướng VÀO công trình
    const sh = new THREE.Shape();
    sh.moveTo(0.06, 0);
    sh.lineTo(-0.14, 0.2);
    sh.lineTo(-0.02, 0.2);
    sh.lineTo(0.18, 0);
    sh.lineTo(-0.02, -0.2);
    sh.lineTo(-0.14, -0.2);
    sh.closePath();
    return new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: false }).rotateX(-Math.PI / 2);
  }, []);
  const outMat = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color("#f2b85a").multiplyScalar(0.95), toneMapped: false }), []);
  const inMat = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color("#58d6c4").multiplyScalar(0.9), toneMapped: false }), []);
  useEffect(
    () => () => {
      [outGeo, inGeo].forEach((g) => g.dispose());
      [outMat, inMat].forEach((m) => m.dispose());
    },
    [outGeo, inGeo, outMat, inMat],
  );
  const outs = useRef<THREE.InstancedMesh>(null);
  const ins = useRef<THREE.InstancedMesh>(null);
  useFrame(() => {
    const o = outs.current;
    const i = ins.current;
    if (!o || !i) return;
    let no = 0;
    let ni = 0;
    const e = focus.ent;
    if (e && live.grid.get(e.y * live.W + e.x) === e) {
      const put = (m: THREE.InstancedMesh, n: number, d: number, inward: boolean) => {
        // dấu nằm ở mép ô, cao hơn băng (0,24), hướng theo chiều đi của hàng
        tmpQ.setFromAxisAngle(Y, yawOf(inward ? (d + 2) & 3 : d));
        tmpP.set(wx(e.x + 0.5 + DX[d] * 0.62), cellElev(e.x, e.y) + 0.24, wz(e.y + 0.5 + DY[d] * 0.62));
        tmpM.compose(tmpP, tmpQ, tmpS);
        m.setMatrixAt(n, tmpM);
      };
      for (const d of outsOf(e)) if (no < 6) put(o, no++, d, false);
      for (let d = 0; d < 4 && ni < 6; d++) {
        const n = live.grid.get((e.y + DY[d]) * live.W + (e.x + DX[d]));
        if (n && e.x + DX[d] >= 0 && e.x + DX[d] < live.W && outsOf(n).some((q) => n.x + DX[q] === e.x && n.y + DY[q] === e.y)) put(i, ni++, d, true);
      }
    }
    o.count = no;
    i.count = ni;
    o.instanceMatrix.needsUpdate = true;
    i.instanceMatrix.needsUpdate = true;
  });
  return (
    <group>
      <instancedMesh ref={outs} args={[outGeo, outMat, 6]} frustumCulled={false} renderOrder={5} />
      <instancedMesh ref={ins} args={[inGeo, inMat, 6]} frustumCulled={false} renderOrder={5} />
    </group>
  );
}

// ───────────── đảo ─────────────

function DressLayer() {
  const island = useIsland();
  // móc dev (__factoryDress.setState({ off: true })) — tắt để đo so sánh
  const off = useDressReady((s) => s.off || s.legacy);
  return off ? null : <FactoryDress island={island} />;
}

/** A1: tia nắng (bậc "high") — dựng lại theo cỡ bản đồ */
function ShaftLayer() {
  const island = useIsland();
  useFactory((s) => s.rev);
  const off = useDressReady((s) => s.off || s.legacy);
  return off ? null : <FactoryShafts island={island} W={live.W} H={live.H} />;
}

function Island() {
  const rev = useFactory((s) => s.rev);
  const island = useIsland();
  const propsReady = useDressReady((s) => s.props && !s.off && !s.legacy);
  const legacy = useDressReady((s) => s.legacy);
  const W = live.W;
  const H = live.H;
  const mat = useMemo(() => floorMaterial(), []);
  const shoreMat = useMemo(() => shoreMaterial(), []);
  const grassMat = useMemo(() => grassMaterial(), []);
  const decoMat = useMemo(() => toonVC(), []);
  useEffect(() => () => [mat, shoreMat, grassMat, decoMat].forEach((m) => m.dispose()), [mat, shoreMat, grassMat, decoMat]);
  const shore = useMemo(() => shoreRingGeo(W, H), [W, H]);
  // đá chắn sóng: khi có đạo cụ GLB thì dùng cụm đá Blender `rockSet` (dressPlan.planProps) — bỏ đá đa diện thủ tục
  // A1b: hải đăng / tháp nước / phao thủ tục → mẫu Blender (dressPlan.planLandmarks) khi GLB đạo cụ có đủ
  const landmarks = useDressReady((s) => s.landmarks && s.a1b && !s.off && !s.legacy);
  const deco = useMemo(() => decoGeo(W, H, false, !propsReady, !landmarks), [W, H, propsReady, landmarks]);
  // cây thủ tục cũ: chỉ khi chưa có cây mẫu (factory_props.glb) — dự phòng khi thiếu / lỗi GLB
  const trees = useMemo(() => decoGeo(W, H, true), [W, H]);
  useEffect(() => () => [shore, deco, trees].forEach((g) => g.dispose()), [shore, deco, trees]);
  // đất gộp: chỉ dựng lại khi lưới / mặt nạ đất đổi (xây không đổi đất)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- live.land thay tại chỗ theo bản bố cục
  const landKey = useMemo(() => landSig(live.land), [rev]);
  // cỏ ven bờ: bỏ khóm trước cửa eo / vịnh (ô mép lưới là nước) — bãi cát mở ra ở đó
  // eslint-disable-next-line react-hooks/exhaustive-deps -- landKey đại diện cho live.land
  const grass = useMemo(() => grassGeo(W, H, 7, (x, y) => !live.land[y * W + x] && !!live.layout?.tflags && live.layout.ruleset === 2 && !!(live.layout.tflags[y * W + x] & TER.WATER)), [W, H, landKey]);
  useEffect(() => () => grass.dispose(), [grass]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- landKey đại diện cho live.land
  const landGeo = useMemo(() => landMergedGeo(W, H, live.land, "#aab59a", "#9a8a72"), [W, H, landKey]);
  useEffect(() => () => landGeo.dispose(), [landGeo]);
  // bộ luật 2 có bậc / vách / ổ / dốc: lưới gộp theo chunk 16×16 (overlays/terrainMesh, elevate) thay đất phẳng, cùng vật liệu sàn
  const L = live.layout;
  const tsig = L && L.ruleset === 2 && L.height ? `${L.W}x${L.H}:${sig(L.land)}:${sig(L.height)}:${L.tflags ? sig(L.tflags) : 0}:${L.ramp ? sig(L.ramp) : 0}` : "";
  const terrain = useMemo(() => {
    const ts = terrainSrc();
    // khối chắn theo đảo (Bình Lưu: kè gốm kem; Bậc Đá: basalt); vách ô đất lùi 4 cm — kè mẫu Blender (FactoryDress) phủ đúng mép
    const I = ISLANDS[island];
    // lượt 5: vách đá Vịnh Thuỷ Lộ — vách / đỉnh khối chắn màu basalt Bậc Đá (trước: kè gốm kem → đọc như bệ đất)
    const cliff = cliffRocks(specOf(useFactory.getState().level));
    const R = cliff ? ISLANDS.eoBacDa : I;
    if (legacy && ts) return buildTerrainChunks(ts, { elevate: true, base: terrainBaseCommon(ts) }).filter((c) => c.geo);
    return ts ? buildTerrainChunks(ts, { elevate: true, wallInset: 0.04, palette: { rock: R.rockSide, rockTop: R.rockTop }, cliff }).filter((c) => c.geo) : [];
    // eslint-disable-next-line react-hooks/exhaustive-deps -- tsig đại diện cho địa hình của live.layout
  }, [tsig, island, legacy]);
  useEffect(() => () => terrain.forEach((c) => c.geo?.dispose()), [terrain]);
  // chơi thử mù đợt 3 · F16 (màn 13): cầu tàu một ô bề ngang → sàn gỗ kín đúng ô lưới + cọc (trước: gờ thép hai bên + dải LED cong → thanh
  // mảnh lệch nửa ô)
  const piers = useMemo(() => {
    const L2 = live.layout;
    if (!L2 || L2.ruleset !== 2 || !L2.height || !L2.tflags) return null;
    return pierGeo(planPiers({ W, H, land: live.land, height: L2.height, tflags: L2.tflags, ramp: L2.ramp ?? null, ents: [], island, level: "" }), W, H);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- tsig đại diện cho địa hình của live.layout
  }, [tsig, island]);
  useEffect(() => () => piers?.dispose(), [piers]);
  // groupOrder 1: sau băng / công trình / món (che phần lớn mặt đất), trước biển
  return (
    <group renderOrder={1}>
      {terrain.length ? terrain.map((c) => <mesh key={c.key} geometry={c.geo!} material={mat} castShadow receiveShadow />) : <mesh geometry={landGeo} material={mat} receiveShadow />}
      {piers && <mesh geometry={piers} material={decoMat} castShadow receiveShadow name="perf:pier" />}
      <mesh geometry={shore} material={shoreMat} receiveShadow />
      <mesh geometry={grass} material={grassMat} frustumCulled={false} />
      <mesh geometry={deco} material={decoMat} castShadow receiveShadow />
      {!propsReady && <mesh geometry={trees} material={decoMat} castShadow receiveShadow />}
    </group>
  );
}

/** trang trí ven bờ (một lệnh vẽ): hải đăng, tháp nước gốm, đá kè, phao — `trees` = chỉ cây tán bè (dự phòng khi chưa có cây mẫu) */
function decoGeo(W: number, H: number, trees: boolean, rocks = true, landmarks = true) {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, color: string, x: number, y: number, z: number) => {
    const ng = g.index ? g.toNonIndexed() : g;
    ng.deleteAttribute("uv");
    ng.translate(x, y, z);
    const c = new THREE.Color(color);
    const col = new Float32Array(ng.attributes.position.count * 3);
    for (let i = 0; i < col.length; i += 3) col.set([c.r, c.g, c.b], i);
    ng.setAttribute("color", new THREE.BufferAttribute(col, 3));
    parts.push(ng);
  };
  const ex = W / 2 + 1.3;
  const ez = H / 2 + 1.3;
  const tree = (x: number, z: number, h: number, k: number) => {
    add(new THREE.CylinderGeometry(0.045, 0.08, h, 6).rotateZ((k % 2 ? 1 : -1) * 0.12), "#7a5c43", x, h / 2 - 0.16, z);
    add(new THREE.IcosahedronGeometry(0.5, 0).scale(1.25, 0.42, 1.1), "#4f7f45", x + 0.05, h - 0.02, z);
    add(new THREE.IcosahedronGeometry(0.36, 0).scale(1.2, 0.45, 1.1), "#76a356", x - 0.12, h + 0.16, z + 0.06);
  };
  if (trees) {
    // cây tán bè thấp dọc bờ bắc (không che tầm nhìn từ phía nam): thân ngả nhẹ + hai tầng tán dẹt lệch nhau, gom thành khóm
    for (let i = 0; i < Math.max(2, Math.floor(W / 5)); i++) {
      const x0 = -W / 2 + 2 + i * 5 + (i % 2) * 0.8;
      tree(x0, -ez + 0.35, 1.0 + (i % 3) * 0.22, i);
      if (i % 2 === 0) tree(x0 + 0.9, -ez + 0.65, 0.75, i + 1);
    }
    return mergeAll(parts);
  }
  // hải đăng (góc tây bắc — phía xa máy quay)
  if (landmarks) {
  add(new THREE.CylinderGeometry(0.3, 0.42, 2.2, 10), "#f4efe6", -ex, 0.95, -ez);
  add(new THREE.CylinderGeometry(0.44, 0.44, 0.3, 10), "#c8573f", -ex, 0.6, -ez);
  add(new THREE.CylinderGeometry(0.33, 0.33, 0.3, 10), "#c8573f", -ex, 1.5, -ez);
  add(new THREE.CylinderGeometry(0.25, 0.25, 0.36, 8), "#ffe7a3", -ex, 2.22, -ez);
  add(new THREE.ConeGeometry(0.36, 0.36, 8), "#2f3850", -ex, 2.58, -ez);
  // tháp nước gốm men (góc đông bắc)
  for (const [dx, dz] of [
    [-0.26, -0.26],
    [0.26, 0.26],
    [-0.26, 0.26],
    [0.26, -0.26],
  ])
    add(new THREE.CylinderGeometry(0.06, 0.06, 1.4, 6), "#566079", ex + dx, 0.6, -ez + dz);
  add(new THREE.SphereGeometry(0.52, 14, 10), "#3fa7b5", ex, 1.6, -ez);
  add(new THREE.CylinderGeometry(0.14, 0.14, 0.22, 8), "#2c7f8c", ex, 2.18, -ez);
  }
  // kè đá chắn sóng ở mép tây / đông: cụm đá dẹt chìm nửa trong nước (không còn "chấm" đá rời lơ lửng) — dự phòng khi thiếu GLB
  if (rocks)
  for (let k = 0; k < H; k += 3)
    for (const [sx, off] of [
      [-1, 0.6],
      [1, 1.6],
    ]) {
      const x = sx * (W / 2 + 2.3);
      const z = -H / 2 + k + off;
      add(new THREE.DodecahedronGeometry(0.42, 0).scale(1.35, 0.55, 1.1).rotateY(k * 0.7), "#6f757d", x, -0.34, z);
      add(new THREE.DodecahedronGeometry(0.3, 0).scale(1.2, 0.6, 1.2).rotateY(k * 1.3), "#828891", x + sx * 0.45, -0.3, z + 0.4);
    }
  // phao
  if (landmarks) {
    add(new THREE.CylinderGeometry(0.22, 0.26, 0.3, 10), "#ff7a6b", W / 2 + 4.5, -0.2, -H / 4);
    add(new THREE.CylinderGeometry(0.22, 0.26, 0.3, 10), "#ffd27a", -W / 2 - 4.2, -0.2, H / 4);
  }
  if (!parts.length) add(new THREE.BoxGeometry(0.001, 0.001, 0.001), "#000000", 0, -5, 0);
  const g = mergeAll(parts);
  return g;
}
function mergeAll(parts: THREE.BufferGeometry[]) {
  let n = 0;
  for (const p of parts) n += p.attributes.position.count;
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  let o = 0;
  for (const p of parts) {
    pos.set(p.attributes.position.array as Float32Array, o * 3);
    nor.set(p.attributes.normal.array as Float32Array, o * 3);
    col.set(p.attributes.color.array as Float32Array, o * 3);
    o += p.attributes.position.count;
    p.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}

function sig(a: ArrayLike<number>) {
  let h = 0;
  for (let i = 0; i < a.length; i++) h = (h * 31 + a[i] * (i + 7)) | 0;
  return h;
}
/** chữ ký nhanh của mặt nạ đất (đổi màn / đổi đất → dựng lại hình gộp) */
function landSig(a: Uint8Array) {
  let h = 2166136261 | 0;
  for (let i = 0; i < a.length; i++) h = Math.imul(h ^ a[i], 16777619);
  return `${a.length}:${h}`;
}

// ───────────── băng · công trình · đèn · món (chunk + LOD) ─────────────

function Batches() {
  const { camera, size } = useThree();
  const r = useMemo(() => new FactoryRender(live), []);
  useEffect(() => () => r.dispose(), [r]);
  // model Blender: tải nền (không Suspense); chưa xong / lỗi → giữ hình thủ tục, cảnh vẫn chạy
  useEffect(() => {
    let alive = true;
    loadFactoryModels().then(
      (set) => {
        if (!alive) return;
        factoryModels.set = set;
        setIsland(set, look.island);
        if (factoryModels.enabled) r.setModels(set);
      },
      (e) => console.warn("[factory] chưa tải được model Blender — dùng hình thủ tục", e),
    );
    return () => {
      alive = false;
    };
  }, [r]);
  const rev = useFactory((s) => s.rev);
  const overlay = useFactory((s) => s.overlay);
  const statsAt = useFactory((s) => s.statsAt);
  const quality = useWorld((s) => s.quality);
  useEffect(() => r.setShadows((SHADOW_MAP[quality] ?? 0) > 0), [quality, r]);
  useEffect(() => void (r.quality = quality === "low" ? "low" : quality === "high" ? "high" : "mid"), [quality, r]);
  useLayoutEffect(() => r.setLayout(), [rev, r]);
  useLayoutEffect(() => r.setColors(overlay), [overlay, statsAt, r]);
  // Lượt Vui: nạp màn → quên bến đã "thông" + công cụ lần đầu gặp; màn ĐẠT → cinematic (camera lướt tuyến, pháo sáng, sao)
  const level = useFactory((s) => s.level);
  useEffect(() => {
    r.resetSession();
    resetSinkCounters();
    const tools = (specOf(level) as { tools?: string[] } | undefined)?.tools;
    if (tools?.length) noteTools(level, tools);
    endCine(cam, true);
  }, [level, r]);
  useEffect(() => {
    juiceFx.fx = {
      lines: () => r.sinkLines(),
      cellPos: (x, y, h) => r.cellPos(x, y, h),
      wave: (cells, dur, col, delay) => r.wave(cells, dur, col as THREE.Color, delay),
      firework: (x, y, z, hue, delay) => r.firework(x, y, z, hue, delay),
      star: (x, y, z, delay) => r.star(x, y, z, delay),
      gold: new THREE.Color("#ffd84a"),
    };
    const off = useFactory.subscribe((s, p) => {
      if (s.phase !== "result" || p.phase === "result") return;
      const pass = s.result ? s.result.v.pass : !!(s.res2 && s.res2.mode === "main" && s.res2.j?.pass);
      if (!pass || !juiceFx.fx) return;
      const stars = s.result ? s.result.stars : stars2(s.progress[s.level]);
      startCine(juiceFx.fx, cam, live.W, live.H, stars, s.level, fxReducedMotion());
    });
    return () => {
      off();
      juiceFx.fx = null;
      endCine(cam, true);
    };
  }, [r]);
  // đồng hồ hoạt ảnh: chạy nhanh hơn khi cinematic "tăng tốc" (≤ ×2,2 → nhấp nháy đèn tắc vẫn ≤ 2,2 Hz)
  const animT = useRef(0);
  useFrame((st, dt) => {
    // vạch chữ V cuộn theo đồng hồ mô phỏng (đứng khi tạm dừng / đang chuyển cảnh)
    const f = live.frame;
    const sp = f && !transitBusy() ? f.speed : 0;
    const boost = 1 + (CINE_BOOST_MAX - 1) * cineBoost();
    beltClock.value = (beltClock.value + dt * Math.min(sp, 12) * boost) % 960; // 960: chia hết cho chu kỳ nhịp sáng (3 ô)
    animT.current += Math.min(dt, 0.1) * boost;
    r.update(camera as THREE.PerspectiveCamera, size.height, animT.current, fxReducedMotion(), st.gl.getPixelRatio());
  });
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    const w = window as unknown as Record<string, unknown>;
    w.__factoryRender = {
      cfg: RCFG,
      info: () => ({ ...r.info, tris: r.triangles(), models: r.modelFams().length, tex: [modelU.uDecalOn.value, modelU.uLeafOn.value, modelU.uGrainK.value] }),
      /** lượt "Sống động": bật / tắt nhịp sáng chạy dọc băng */
      pulse: (on: boolean) => {
        r.pulse = on;
        r.setColors(useFactory.getState().overlay, true);
        return on;
      },
      /** bật / tắt model Blender (so sánh với hình thủ tục) */
      useModels: (on: boolean) => {
        factoryModels.enabled = on;
        r.setModels(on ? factoryModels.set : null);
        return r.modelFams();
      },
      /** đảo màu: "binhLuu" | "eoBacDa" */
      island: (id: string) => {
        useLookDev.setState({ island: id === "eoBacDa" || id === "binhLuu" ? id : null });
        if (factoryModels.set) setIsland(factoryModels.set, id);
        return factoryModels.set?.island;
      },
      /** hạt sơn (0 = tắt) */
      grain: (k = GRAIN_K) => (modelU.uGrainK.value = k),
      /** đổi cấu hình rồi dựng lại (vd. { chunk: 32 }) */
      set: (o: Partial<typeof RCFG>) => {
        Object.assign(RCFG, o);
        r.setLayout(true);
        return { ...RCFG };
      },
      /** nạp màn 4–12 rồi dựng lời giải tham chiếu thứ i (kiểm hình: bậc, điện, tay gắp) */
      ref: (id: string, i = 0) => {
        const L = LEVEL2_BY_ID[id];
        if (!L) return null;
        loadLevel(id);
        setTimeout(() => issue(L.refs[i]?.layout ?? []), 400);
        return L.refs.map((r) => r.id);
      },
      /** Lượt Vui: thử hiệu ứng — "fire" pháo ở tâm, "cine" chạy cinematic (3 sao), "online" mạch thông bến đầu tiên */
      juice: (what: string) => {
        const fx = juiceFx.fx;
        if (!fx) return false;
        if (what === "fire") {
          const [x, y, z] = fx.cellPos(Math.floor(live.W / 2), Math.floor(live.H / 2), 2.5);
          r.celebrate(x, y, z, 3, 0);
        } else if (what === "cine") startCine(fx, cam, live.W, live.H, 3, useFactory.getState().level, fxReducedMotion());
        else if (what === "online") r.forgetOnline();
        return { pool: r.jp.busy };
      },
      /** thử tải lớn: k × bố cục thử tải mặc định (k = 4 → ~28 k thực thể; 16 → ~110 k) */
      stress: (k = 4) => loadLevel("stress", { prod: Math.round(250 * k), haul: Math.round(40 * k), cols: Math.round(6 * Math.sqrt(k)) }),
    };
    return () => void delete w.__factoryRender;
  }, [r]);
  return <primitive object={r.group} />;
}

// ───────────── con trỏ xây (bóng ma, ô đang trỏ, chỗ nối) ─────────────

function BuildCursor() {
  const geoArrow = useMemo(() => {
    const sh = new THREE.Shape();
    sh.moveTo(0.36, 0);
    sh.lineTo(-0.1, 0.3);
    sh.lineTo(-0.1, 0.12);
    sh.lineTo(-0.4, 0.12);
    sh.lineTo(-0.4, -0.12);
    sh.lineTo(-0.1, -0.12);
    sh.lineTo(-0.1, -0.3);
    sh.closePath();
    return new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2).translate(0, 0.2, 0);
  }, []);
  // vẽ ĐÈ lên hàng trên băng (chơi thử C: mũi tên bóng ma bị hàng che)
  const ghostMat = useMemo(() => new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8, depthWrite: false, depthTest: false, toneMapped: false }), []);
  // hình thủ tục của bóng ma (khi GLB chưa nạp) — tạo lười theo họ
  const famGeos = useMemo(() => Object.fromEntries(GHOST_FAMS.map((k) => [k, famGeo(k)])) as Partial<Record<FamKey, THREE.BufferGeometry>>, []);
  const famMat = useMemo(() => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false }), []);
  const ringGeo = useMemo(() => new THREE.TorusGeometry(0.42, 0.05, 6, 28).rotateX(Math.PI / 2), []);
  const ringMat = useMemo(() => new THREE.MeshBasicMaterial({ color: "#7dffb2", toneMapped: false, transparent: true, opacity: 0.9 }), []);
  // vòng theo thực thể: màu TRẮNG nhân màu từng vòng (trước nhân với xanh nên vòng đỏ / vàng ra xỉn — vòng gợi ý vàng thành xanh)
  const ringIMat = useMemo(() => new THREE.MeshBasicMaterial({ color: "#ffffff", toneMapped: false, transparent: true, opacity: 0.9 }), []);
  const sqGeo = useMemo(() => {
    const g = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.98, 0.02, 0.98));
    return g;
  }, []);
  const sqMat = useMemo(() => new THREE.LineBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.9 }), []);
  const selMat = useMemo(() => new THREE.LineBasicMaterial({ color: "#ffd27a" }), []);
  useEffect(
    () => () => {
      [geoArrow, ringGeo, sqGeo, ...Object.values(famGeos)].forEach((g) => g?.dispose());
      [ghostMat, famMat, ringMat, ringIMat, sqMat, selMat].forEach((m) => m.dispose());
    },
    [geoArrow, ringGeo, sqGeo, famGeos, ghostMat, famMat, ringMat, ringIMat, sqMat, selMat],
  );
  const arrows = useRef<THREE.InstancedMesh>(null);
  const rings = useRef<THREE.InstancedMesh>(null);
  const famRef = useRef<THREE.Mesh>(null);
  const sq = useRef<THREE.LineSegments>(null);
  const sel = useRef<THREE.LineSegments>(null);
  const tap = useRef<THREE.Mesh>(null);
  // góc bóng ma đang hiện (quay mượt tới hướng đặt) · on = khung trước có vẽ bóng ma (vừa hiện lại → đặt thẳng, không quay)
  const ghostSpin = useRef({ yaw: 0, dir: -1, bump: 0, on: false });
  useFrame((st, delta) => {
    const s = useFactory.getState();
    const a = arrows.current;
    const r = rings.current;
    const fm = famRef.current;
    if (!a || !r || !fm || !sq.current || !sel.current || !tap.current) return;
    let na = 0;
    let nr = 0;
    const ring = (x: number, y: number, ok: boolean, col?: string, k = 1) => {
      if (nr >= 8) return;
      tmpM.makeTranslation(wx(x + 0.5), surfElev(x, y) + 0.06 + 0.02 * Math.sin(st.clock.elapsedTime * 6), wz(y + 0.5));
      if (k !== 1) tmpM.scale(tmpV3.set(k, k, k));
      r.setMatrixAt(nr, tmpM);
      r.setColorAt(nr, tmpCol.set(col ?? (ok ? "#7dffb2" : "#ff7a7a")));
      nr++;
    };
    // ô mà gợi ý nói tới: vòng vàng nhấp nháy (gợi ý không in toạ độ lưới — chơi thử D · bug 7)
    const hat = s.hint ? s.hintText?.at : undefined;
    // chơi thử mù đợt 4: ở khung Toàn cảnh (ô ~17 px) vòng cỡ thường gần như không thấy → vòng gợi ý to + dày hơn, nhịp phồng chậm
    if (hat && Math.sin(st.clock.elapsedTime * 5) > -0.6) ring(hat.x, hat.y, true, "#ffd27a", 1.45 + 0.12 * Math.sin(st.clock.elapsedTime * 3));
    const arrow = (x: number, y: number, dir: number, ok: boolean, col?: string, lift = 0, yaw = yawOf(dir), k = 1) => {
      if (na >= 128) return;
      tmpQ.setFromAxisAngle(Y, yaw);
      tmpP.set(wx(x + 0.5), surfElev(x, y) + lift, wz(y + 0.5));
      tmpM.compose(tmpP, tmpQ, k === 1 ? tmpS : tmpV3.set(k, k, k));
      a.setMatrixAt(na, tmpM);
      a.setColorAt(na, tmpCol.set(col ?? (ok ? "#8dffb9" : "#ff6b6b")));
      na++;
    };
    fm.visible = false;
    // bóng ma XEM TRƯỚC của màn cảm ứng (nút Xoay — turnPlacement): hiện ở ô `aim` khi không có ngón tay trên cảnh
    const now = performance.now();
    let aim = cursor.aim;
    if (aim && (now > aim.until || s.phase !== "build" || !turnable(s.tool) || !cellOk(aim.x, aim.y, false))) aim = cursor.aim = null;
    if (aim && (cursor.pressing || cursor.over)) aim = null;
    const h = aim ?? cursor.hover;
    const showHover = !!h && (!!aim || cursor.over || cursor.pressing) && !transitBusy();
    // hướng bóng ma QUAY MƯỢT tới hướng đặt (R / nút Xoay — chơi thử mù đợt 5: kèm hoạt cảnh xoay) + nảy nhẹ mỗi lần đổi hướng
    const gs = ghostSpin.current;
    const want = yawOf(s.dir);
    const dt = Math.min(0.05, delta);
    if (!gs.on || fxReducedMotion()) gs.yaw = want;
    else gs.yaw += Math.atan2(Math.sin(want - gs.yaw), Math.cos(want - gs.yaw)) * Math.min(1, dt * 16);
    if (gs.dir !== s.dir) {
      if (gs.on && !fxReducedMotion()) gs.bump = 1;
      gs.dir = s.dir;
    }
    gs.bump = Math.max(0, gs.bump - dt * 5);
    gs.on = false;
    if (cursor.path) {
      for (const p of cursor.path) arrow(p.x, p.y, p.dir, cellOk(p.x, p.y, true));
      const last = cursor.path[cursor.path.length - 1];
      const first = cursor.path[0];
      const nx = last.x + DX[last.dir];
      const ny = last.y + DY[last.dir];
      if (live.grid.has(ny * live.W + nx)) ring(nx, ny, accepts(nx, ny, last.dir));
      for (let d = 0; d < 4; d++) {
        const n = live.grid.get((first.y - DY[d]) * live.W + (first.x - DX[d]));
        if (n && n.kind !== KIND.BELT && feeds(n, first.x, first.y) && d !== opposite(first.dir)) ring(n.x, n.y, true);
      }
    } else if (cursor.removing) {
      for (const p of cursor.removing) {
        const e = live.grid.get(p.y * live.W + p.x);
        if (e) arrow(p.x, p.y, e.dir, false, e.locked ? "#8a8fa3" : "#ff5d5d");
      }
    } else if (showHover && h && s.tool !== "view" && s.tool !== "remove") {
      // băng của mình thay được bằng công trình khác (placeAt: gỡ + đặt một bước) — trừ hầm / cầu
      const ok = cellOk(h.x, h.y, s.tool !== "tunnel" && s.tool !== "bridge");
      if (isBeltTool(s.tool)) arrow(h.x, h.y, s.dir, ok);
      else {
        // họ hình của công cụ (cùng ánh xạ với lô vẽ — tay gắp / cột / nguồn / máy dán có bóng ma riêng); hầm / cầu: không có
        // khối bóng ma (PlacementGhost của lớp phủ vẽ ô ra hợp lệ)
        const fam0 = ghostFam(s.tool);
        // bóng ma = LOD1 của mẫu Blender (tư thế nghỉ, rẻ) nếu đã nạp, không thì hình thủ tục (họ A1d chưa có mẫu: hình mượn / không có)
        const md = fam0 && factoryModels.enabled ? factoryModels.set?.fams[fam0] : undefined;
        const fam = md ? fam0 : fam0 && fam0 in BORROW ? BORROW[fam0 as FamKey2]! : fam0 && !(fam0 in MODEL_OF2) ? (fam0 as FamKey) : null;
        const pop = 1 + 0.14 * Math.sin(Math.PI * gs.bump);
        if (fam) {
          fm.geometry = md ? md.far : (famGeos[fam as FamKey] ??= famGeo(fam as FamKey));
          fm.position.set(wx(h.x + 0.5), cellElev(h.x, h.y) + 0.02, wz(h.y + 0.5));
          fm.rotation.y = gs.yaw;
          fm.scale.setScalar(pop);
        }
        fm.visible = ok && !!fam;
        gs.on = ok;
        // hướng đặt đang nhớ: mũi tên nổi trên bóng ma (mọi công cụ có hướng; cột / nguồn điện / hầm–cầu không cần)
        const directional = s.tool !== "pole" && s.tool !== "wind" && s.tool !== "wheel" && s.tool !== "tunnel" && s.tool !== "bridge" && s.tool !== "tank";
        if (!ok) arrow(h.x, h.y, s.dir, false);
        else if (directional) arrow(h.x, h.y, s.dir, true, "#ffe27a", 0.85, gs.yaw, aim ? 1.25 * pop : pop);
        // đầu ra: nối được với công trình phía trước?
        const outs = s.tool === "split" ? [(s.dir + 3) & 3, s.dir, (s.dir + 1) & 3] : [s.dir];
        for (const d of outs) {
          const nx = h.x + DX[d];
          const ny = h.y + DY[d];
          if (live.grid.has(ny * live.W + nx)) ring(nx, ny, accepts(nx, ny, d));
        }
      }
      // đầu vào đang trỏ vào ô này
      for (let d = 0; d < 4; d++) {
        const n = live.grid.get((h.y - DY[d]) * live.W + (h.x - DX[d]));
        if (n && feeds(n, h.x, h.y) && n.kind !== KIND.BELT) ring(n.x, n.y, true);
      }
    }
    a.count = na;
    r.count = nr;
    a.instanceMatrix.needsUpdate = true;
    r.instanceMatrix.needsUpdate = true;
    if (a.instanceColor) a.instanceColor.needsUpdate = true;
    if (r.instanceColor) r.instanceColor.needsUpdate = true;
    sq.current.visible = showHover;
    if (h) sq.current.position.set(wx(h.x + 0.5), cellElev(h.x, h.y) + 0.03, wz(h.y + 0.5));
    const se = s.selected !== null ? live.byId.get(s.selected) : null;
    sel.current.visible = !!se;
    if (se) {
      sel.current.position.set(wx(se.x + 0.5), cellElev(se.x, se.y) + 0.05, wz(se.y + 0.5));
      sel.current.scale.setScalar(1.08 + 0.04 * Math.sin(st.clock.elapsedTime * 5));
    }
    tap.current.visible = !!s.tapStart;
    if (s.tapStart) tap.current.position.set(wx(s.tapStart.x + 0.5), cellElev(s.tapStart.x, s.tapStart.y) + 0.08, wz(s.tapStart.y + 0.5));
  });
  return (
    <group>
      <instancedMesh ref={arrows} args={[geoArrow, ghostMat, 128]} frustumCulled={false} renderOrder={5} />
      <instancedMesh ref={rings} args={[ringGeo, ringIMat, 8]} frustumCulled={false} renderOrder={6} />
      <mesh ref={famRef} material={famMat} renderOrder={4} />
      <lineSegments ref={sq} geometry={sqGeo} material={sqMat} />
      <lineSegments ref={sel} geometry={sqGeo} material={selMat} />
      <mesh ref={tap} geometry={ringGeo} material={ringMat} />
    </group>
  );
}

/**
 * mặt nhìn thấy của ô: ô nước có đáy thấp hơn mặt biển (đáy 0 → −0,65) thì vòng / mũi tên nổi trên MẶT BIỂN (chơi thử mù đợt 4: vòng
 * vàng của gợi ý đường thuỷ và mũi tên bóng ma khi kéo luồng nằm dưới mặt nước — không thấy)
 */
function surfElev(x: number, y: number) {
  return Math.max(cellElev(x, y), SEA_Y);
}

// ───────────── nhãn trong thế giới ─────────────

function WorldLabels() {
  const lang = useWorld((s) => s.lang);
  const statsAt = useFactory((s) => s.statsAt);
  const overlay = useFactory((s) => s.overlay);
  const rev = useFactory((s) => s.rev);
  const level = useFactory((s) => s.level);
  const sites = sitesNow(level);
  const vi = lang === "vi";
  const fmt = (v: number) => (vi ? (Math.round(v * 10) / 10).toString().replace(".", ",") : (Math.round(v * 10) / 10).toString());
  const sinks = useMemo(() => {
    const out: { e: MirrorEnt; text: string; short: string }[] = [];
    const st = live.stats;
    let nSink = 0;
    for (const e of live.grid.values()) if (e.kind === KIND.SINK) nSink++;
    // bố cục lớn (thử tải): không gắn nhãn cho từng bến (nhãn DOM tốn CPU)
    if (nSink > 12) return out;
    for (const e of live.grid.values()) {
      if (e.kind !== KIND.SINK) continue;
      let rate = 0;
      let total = 0;
      let item = e.p0;
      if (st)
        for (let i = 0; i < st.sinks.length; i += 5)
          if (st.sinks[i] === e.id) {
            total = st.sinks[i + 2];
            rate = st.sinks[i + 3];
            if (!item) item = st.sinks[i + 4];
          }
      // tên theo màn (chợ / cảng / bến A) — cùng chữ với đề và thẻ (chơi thử mù đợt 5: cảng bị gọi "Bến A")
      const name = sinkName(sites.sink, e.p1, nSink, lang);
      // chưa có món nào: nói rõ đang chờ (chơi thử B: "0/ph" trong 22 s đầu trông như hỏng); số nguyên, không lẫn dấu thập phân
      // UI lượt 3: nhãn kiểu thẻ tự kẹp vào màn; neo ra ngoài màn → chữ gọn
      // F26 (chơi thử mù đợt 3): đơn vị theo loại hàng của bến — nước "L/ph" như đề (trước: "36/ph" cạnh đề ghi L/phút)
      out.push({ e, ...sinkLabel(name, rate, total, item, vi) });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statsAt, rev, vi, sites.sink]);
  const flows = useMemo(() => {
    if (!overlay || !live.layout || !live.stats) return [];
    const L = live.layout;
    const st = live.stats;
    const out: { k: string; x: number; z: number; text: string }[] = [];
    for (let s = 0; s < L.segN && out.length < 48; s++) {
      if (L.segTiles[s] < 2 || s * 3 >= st.segs.length) continue;
      const rate = st.segs[s * 3];
      const state = st.segs[s * 3 + 1];
      if (state === 0 && rate < 0.05) continue;
      const c = L.segMid[s];
      out.push({ k: `s${s}`, x: (c % L.W) + 0.5, z: Math.floor(c / L.W) + 0.5, text: `${state === 2 ? "⚠ " : ""}${fmt(rate)}/${vi ? "ph" : "min"}` });
    }
    for (let i = 0; i < st.util.length && out.length < 64; i += 2) {
      const e = live.byId.get(st.util[i]);
      if (e) out.push({ k: `m${e.id}`, x: e.x + 0.5, z: e.y + 0.5, text: `${Math.round(st.util[i + 1] * 100)}%` });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overlay, statsAt, rev, vi]);
  return (
    <group>
      {sinks.map(({ e, text, short }) => (
        <SinkTag key={`k${e.id}`} x={e.x} y={e.y} text={text} short={short} />
      ))}
      {flows.map((f) => (
        <Label3D key={f.k} text={f.text} position={[wx(f.x), 0.75 + cellElev(Math.floor(f.x), Math.floor(f.z)), wz(f.z)]} variant="tag" fit prio={f.text.startsWith("⚠") ? 1 : 0} scale={0.9} maxDist={200} />
      ))}
    </group>
  );
}

const TAG_SAFE = { l: 8, t: 8, r: 8, b: 8 };
const tagP = new THREE.Vector3();
const tagC = new THREE.Vector3();
/** ô (x, y) → điểm trên màn (px) + khoảng cách tới máy quay; null nếu sau máy quay */
function toScreen(camera: THREE.Camera, W: number, H: number, x: number, y: number, z: number) {
  tagP.set(x, y, z);
  const d = tagP.distanceTo(tagC);
  tagP.project(camera);
  if (tagP.z >= 1) return null;
  return { x: (tagP.x * 0.5 + 0.5) * W, y: (-tagP.y * 0.5 + 0.5) * H, d };
}

/**
 * Nhãn nơi nhận hàng — chỗ neo tự NÉ các ô người chơi cần thấy / chạm (luồng, bến, ô nước sát nơi nhận, vòng gợi ý, đích hướng dẫn):
 * thử neo trên chính ô nơi nhận và các ô đất quanh nó (≤ 2 ô), chọn chỗ mà thẻ (cùng hình học labelFit.placeTag) đè ít nhất — chơi thử
 * mù đợt 5, màn 22 / 24: "Bến A · đang chờ món đầu…" nằm đè đầu luồng. Tính lại mỗi ~10 khung, giữ chỗ cũ khi ngang điểm.
 */
function SinkTag({ x, y, text, short }: { x: number; y: number; text: string; short: string }) {
  const { camera, size } = useThree();
  const g = useRef<THREE.Group>(null);
  const el = useRef<HTMLDivElement | null>(null);
  const st = useRef({ tick: 0, cur: 0, key: "" });
  const lift = 1.65 + cellElev(x, y);
  useFrame(() => {
    const gr = g.current;
    const lb = el.current;
    const k = st.current;
    if (!gr || !lb || ++k.tick % 10 !== 1) return;
    const w = lb.offsetWidth;
    const h = lb.offsetHeight;
    if (!w || !h) return;
    camera.getWorldPosition(tagC);
    const W = size.width;
    const H = size.height;
    const wet = (cx: number, cy: number) => {
      const tf = live.layout?.tflags;
      const c = cy * live.W + cx;
      return tf ? !!(tf[c] & TER.WATER) : !live.land[c];
    };
    const inG = (cx: number, cy: number) => cx >= 0 && cy >= 0 && cx < live.W && cy < live.H;
    // ứng viên: chính ô nơi nhận + ô đất quanh (≤ 2 ô); xa hơn → đắt hơn (mũi nhọn vẫn gần nơi nhận)
    const offs: [number, number][] = [];
    const cands: TagCand[] = [];
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const cx = x + dx;
        const cy = y + dy;
        if (!inG(cx, cy) || ((dx || dy) && (wet(cx, cy) || live.grid.get(cy * live.W + cx)?.kind === KIND.SINK))) continue;
        const p = toScreen(camera, W, H, wx(cx + 0.5), lift, wz(cy + 0.5));
        if (!p) continue;
        offs.push([dx, dy]);
        cands.push({ ax: p.x, ay: p.y, s: Math.max(0.55, Math.min(1.15, 9 / Math.max(1, p.d) + 0.35)), cost: 0.9 * Math.max(Math.abs(dx), Math.abs(dy)) + 0.25 * (Math.abs(dx) + Math.abs(dy)) });
      }
    if (!cands.length) return;
    // ô cần thấy quanh nơi nhận (≤ 5 ô): công trình đường thuỷ / của người chơi, ô nước sát nơi nhận (đầu luồng / chỗ đặt bến)
    const s = useFactory.getState();
    const want = new Map<number, number>();
    const add = (cx: number, cy: number, wt: number) => {
      if (!inG(cx, cy)) return;
      const c = cy * live.W + cx;
      want.set(c, Math.max(want.get(c) ?? 0, wt));
    };
    for (let dy = -5; dy <= 5; dy++)
      for (let dx = -5; dx <= 5; dx++) {
        const cx = x + dx;
        const cy = y + dy;
        if (!inG(cx, cy) || (!dx && !dy)) continue;
        const e = live.grid.get(cy * live.W + cx);
        const near = Math.max(Math.abs(dx), Math.abs(dy)) <= 1;
        if (e && e.kind !== KIND.SINK) add(cx, cy, isRs4Kind(e.kind) ? 3 : e.kind === KIND.BELT ? 0.6 : 1.2);
        else if (!e && wet(cx, cy)) add(cx, cy, near ? 2.2 : 0.35);
      }
    const hat = s.hint ? s.hintText?.at : undefined;
    if (hat) add(hat.x, hat.y, 6);
    const tg = useCoach.getState().target;
    if (tg && !("ui" in tg)) for (const [cx, cy] of "cell" in tg ? [tg.cell] : "ghost" in tg ? tg.ghost : tg.spots) add(cx, cy, 5);
    // nửa cỡ ô trên màn: khoảng cách giữa tâm ô nơi nhận và ô kề
    const c0 = toScreen(camera, W, H, wx(x + 0.5), cellElev(x, y), wz(y + 0.5));
    const c1 = toScreen(camera, W, H, wx(x + 1.5), cellElev(x, y), wz(y + 0.5));
    const r = c0 && c1 ? Math.max(6, Math.hypot(c1.x - c0.x, c1.y - c0.y) * 0.45) : 12;
    const pts: AvoidPt[] = [];
    for (const [c, wt] of want) {
      const cx = c % live.W;
      const cy = Math.floor(c / live.W);
      const p = toScreen(camera, W, H, wx(cx + 0.5), Math.max(cellElev(cx, cy), SEA_Y), wz(cy + 0.5));
      if (p) pts.push({ x: p.x, y: p.y, r, w: wt });
    }
    const curKey = k.key;
    const curIdx = offs.findIndex(([dx, dy]) => `${dx},${dy}` === curKey);
    const best = pickTagAnchor(cands, pts, w, h, W, H, TAG_SAFE, curIdx);
    const [bx, by] = offs[best];
    const key = `${bx},${by}`;
    if (key !== k.key) {
      k.key = key;
      gr.position.set(wx(x + bx + 0.5), lift, wz(y + by + 0.5));
    }
  });
  return (
    <group ref={g} position={[wx(x + 0.5), lift, wz(y + 0.5)]}>
      <Label3D text={text} short={short} variant="tag" fit prio={2} maxDist={200} onEl={(d) => {
          el.current = d;
        }}
      />
    </group>
  );
}

// ───────────── máy quay ─────────────

const PITCH = 0.98;
const FOV_T = Math.tan(THREE.MathUtils.degToRad(22.5));
/** trạng thái máy quay (tâm nhìn tx, tz; khoảng cách; góc xoay) */
export const cam = { tx: 0, tz: 0, dist: 20, yaw: 0, fit: 20, W: 0, H: 0, portrait: false, cur: null as null | { p: THREE.Vector3; l: THREE.Vector3 }, obj: null as THREE.Camera | null, vh: 0, touch: false, free: false };

/** chỗ HUD che (px) — máy quay chừa ra */
function insets(w: number, h: number) {
  if (w < 640 && h > w) return { top: 110, bottom: 150 };
  if (h < 500) return { top: 56, bottom: 70 };
  return { top: 80, bottom: 96 };
}

function CameraRig() {
  const { camera, size } = useThree();
  const rev = useFactory((s) => s.rev);
  useEffect(() => {
    cam.obj = camera;
    return () => void (cam.obj = null);
  }, [camera]);
  // cầm công cụ xây trên màn cảm ứng mà ô quá nhỏ → gợi ý chụm (không tự phóng to)
  useEffect(() => useFactory.subscribe((s, p) => {
    if (s.tool !== p.tool && s.tool !== "view") smallCellHint();
  }), []);
  useEffect(() => {
    cam.vh = size.height;
    cam.touch = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
    const portrait = size.width / size.height < 0.85;
    const W = live.W;
    const H = live.H;
    const span = portrait ? H : W;
    const depth = portrait ? W : H;
    const ins = insets(size.width, size.height);
    const effH = Math.max(120, size.height - ins.top - ins.bottom);
    const aspect = size.width / size.height;
    const pad = 3.2;
    const visH = Math.max((depth + pad) * Math.sin(PITCH) * (size.height / effH), ((span + pad) / aspect) * 1.02);
    const fit = visH / (2 * FOV_T) + 1;
    const resized = cam.W !== W || cam.H !== H || cam.portrait !== portrait;
    cam.fit = fit;
    cam.portrait = portrait;
    if (resized) {
      cam.W = W;
      cam.H = H;
      cam.dist = fit;
      cam.yaw = portrait ? Math.PI / 2 : 0;
      cam.free = false;
      if (useFactory.getState().viewQ !== camQuarter(cam.yaw)) useFactory.setState({ viewQ: camQuarter(cam.yaw) });
      // dời tâm để vùng không bị HUD che nằm giữa
      const shift = ((ins.bottom - ins.top) / 2 / size.height) * visH;
      cam.tx = portrait ? shift * 0.9 : 0;
      cam.tz = portrait ? 0 : shift * 0.9;
      cam.cur = null;
    }
    // sandbox: vào thế giới → nhìn bến A; mở rộng vùng xây → giữ chỗ đang nhìn (toạ độ trong khung mới) — chỉ khi bố cục của
    // khung đó đã tới (đúng W × H)
    const fc = camFocus.pending;
    if (fc && fc.W === W && fc.H === H && useFactory.getState().level === "world") {
      camFocus.pending = null;
      cam.tx = fc.x + 0.5 - W / 2;
      cam.tz = fc.y + 0.5 - H / 2;
      cam.dist = Math.min(fit, fc.dist);
      cam.cur = null;
    }
  }, [rev, size.width, size.height]);
  useFrame((_, dt) => {
    // Lượt Vui: cinematic hoàn thành màn điều khiển máy quay (người chơi chạm / bấm = bỏ qua)
    const cine = cineStep(dt, juiceFx.fx, cam);
    // phím / cần trái: di chuyển tâm nhìn theo hướng màn hình
    const inp = cine ? { x: 0, y: 0 } : useWorld.getState().input;
    // đang kéo một nét xây / gỡ: máy quay đứng yên (không trượt dưới tay)
    const stroke = cursor.pressing && (!!cursor.path || !!cursor.removing);
    if ((inp.x || inp.y) && !transitBusy() && !stroke) {
      const sp = cam.dist * 0.9 * dt;
      const fx = -Math.sin(cam.yaw);
      const fz = -Math.cos(cam.yaw);
      const rx = Math.cos(cam.yaw);
      const rz = -Math.sin(cam.yaw);
      cam.tx += (rx * inp.x + fx * inp.y) * sp;
      cam.tz += (rz * inp.x + fz * inp.y) * sp;
    }
    clampCam();
    const h = cam.dist * Math.cos(PITCH);
    const p = new THREE.Vector3(cam.tx + Math.sin(cam.yaw) * h, cam.dist * Math.sin(PITCH), cam.tz + Math.cos(cam.yaw) * h);
    const l = new THREE.Vector3(cam.tx, 0, cam.tz);
    if (!cam.cur) cam.cur = { p, l };
    else {
      const k = fxReducedMotion() ? 1 : 1 - Math.exp(-dt * 14);
      cam.cur.p.lerp(p, k);
      cam.cur.l.lerp(l, k);
    }
    camera.position.copy(cam.cur.p);
    camera.lookAt(cam.cur.l);
  });
  return null;
}
function clampCam() {
  const mx = live.W / 2 + 3;
  const mz = live.H / 2 + 3;
  cam.tx = Math.max(-mx, Math.min(mx, cam.tx));
  cam.tz = Math.max(-mz, Math.min(mz, cam.tz));
  // KHÔNG tự phóng to khi cầm công cụ xây (người dùng 02/12: mất khung vừa chỉnh) — ô nhỏ thì chỉ gợi ý chụm (smallCellHint)
  cam.dist = Math.max(Math.min(6, cam.fit * 0.5), Math.min(cam.fit * 1.8, cam.dist));
}
/** cỡ ô lưới (px CSS) ở khoảng cách hiện tại */
export const cellPx = () => (cam.vh > 0 ? cam.vh / (2 * cam.dist * FOV_T) : 99);
let smallHintShown = false;
/** màn cảm ứng + cầm công cụ xây + ô < 28 px → nhắc một lần mỗi phiên "chụm hai ngón để phóng to" (thay cho tự phóng to) */
function smallCellHint() {
  if (smallHintShown || !cam.touch || cellPx() >= 28) return;
  smallHintShown = true;
  const vi = useWorld.getState().lang === "vi";
  qolToast(vi ? "Ô hơi nhỏ — chụm hai ngón để phóng to cho dễ đặt" : "Tiles are small — pinch with two fingers to zoom in", { key: "factory-zoom", ms: 3000 });
}
/** nút "Toàn cảnh": lùi máy quay về khung vừa cả bản đồ — GIỮ công cụ đang cầm (chơi thử D: trước tự đổi sang Xem, không báo) */
export function overviewCam() {
  useFactory.setState({ tapStart: null, pairStart: null });
  cam.free = true;
  cam.dist = cam.fit;
  cam.tx = 0;
  cam.tz = 0;
}
// F21 + người dùng 02/12: đổi công cụ KHÔNG bao giờ tự phóng to máy quay; cam.free chỉ còn đánh dấu đã bấm "Toàn cảnh".

// ───────────── điều khiển xây ─────────────

const ray = new THREE.Raycaster();
const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const hitV = new THREE.Vector3();

function InputController() {
  const { camera, gl } = useThree();
  useEffect(() => {
    const el = gl.domElement;
    const toNdc = (cx: number, cy: number) => {
      const r = el.getBoundingClientRect();
      return new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    };
    const groundAt = (cx: number, cy: number): THREE.Vector3 | null => {
      ray.setFromCamera(toNdc(cx, cy), camera);
      return ray.ray.intersectPlane(ground, hitV) ? hitV.clone() : null;
    };
    // ô dưới con trỏ: tia giao mặt bậc cao nhất trước (factoryLook.pickGround) — kéo / chụm máy quay vẫn neo mặt y = 0
    const cellAt = (cx: number, cy: number) => {
      ray.setFromCamera(toNdc(cx, cy), camera);
      const g = pickGround(ray.ray, live.W, live.H);
      return g ? { x: g.x, y: g.y } : null;
    };
    // nét kéo băng: điểm chạm LIÊN TỤC (đơn vị ô) trên mặt băng của bậc đang trỏ — ô cuối tính theo tâm ô đầu (gesture.dragEnd)
    const beltAt = (cx: number, cy: number) => {
      ray.setFromCamera(toNdc(cx, cy), camera);
      const g = pickGround(ray.ray, live.W, live.H, BELT_LIFT);
      return g ? { gx: g.p.x + live.W / 2, gy: g.p.z + live.H / 2 } : null;
    };
    const inGrid = (c: { x: number; y: number } | null) => !!c && c.x >= 0 && c.y >= 0 && c.x < live.W && c.y < live.H;
    type P = { x: number; y: number; sx: number; sy: number; btn: number; touch: boolean };
    const pts = new Map<number, P>();
    let mode: "none" | "belt" | "place" | "remove" | "view" | "pan" | "pinch" = "none";
    /** cử chỉ hiện tại đã từng có ≥ 2 ngón → không đặt / không chọn gì khi nhấc ngón (chơi thử B: ngón đầu của cú chụm đặt nhầm kho) */
    let multi = false;
    let start: { x: number; y: number } | null = null;
    let moved = false;
    let anchor: THREE.Vector3 | null = null;
    let pinch: { d: number; dist: number; mid: THREE.Vector3 | null } | null = null;
    const mid = () => {
      const a = [...pts.values()];
      return { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2, d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) };
    };
    const cancelBuild = () => {
      cursor.path = null;
      cursor.removing = null;
      mode = "none";
    };
    const down = (e: PointerEvent) => {
      if (transitBusy() || useWorld.getState().overlay) return;
      // con trỏ CHÍNH mới = cử chỉ mới: bỏ con trỏ "kẹt" của cử chỉ trước (mất pointerup) — chơi thử B: sau khi chụm, lần kéo sau
      // thành kéo máy quay
      if (e.isPrimary) {
        pts.clear();
        multi = false;
      }
      // chỉ nhận khi con trỏ thật sự nằm trên canvas (không có thẻ / nút HUD đè lên) — chơi thử A: bấm nút trên thẻ kết quả đặt băng bên dưới
      if (document.elementFromPoint(e.clientX, e.clientY) !== el) return;
      el.setPointerCapture?.(e.pointerId);
      const touch = e.pointerType === "touch";
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, btn: e.button, touch });
      moved = false;
      // chạm cảnh: bóng ma xem trước (nút Xoay) xong việc — từ giờ bóng ma theo ngón tay
      cursor.aim = null;
      if (pts.size >= 2) multi = true;
      if (pts.size === 2) {
        cancelBuild();
        cam.free = false;
        const m = mid();
        mode = "pinch";
        pinch = { d: m.d, dist: cam.dist, mid: groundAt(m.x, m.y) };
        return;
      }
      if (pts.size > 2) return;
      cursor.pressing = true;
      let c = cellAt(e.clientX, e.clientY);
      // cầm công cụ xây, bấm ngay sát mép bản đồ (≤ 1 ô ngoài lưới): bắt đầu nét ở ô mép thay vì kéo máy quay (chơi thử D: kéo băng
      // gần mép làm máy quay trượt, nét sau rơi chỗ khác)
      const tl = useFactory.getState().tool;
      if (c && !inGrid(c) && tl !== "view" && e.button === 0 && c.x >= -1 && c.y >= -1 && c.x <= live.W && c.y <= live.H)
        c = { x: Math.max(0, Math.min(live.W - 1, c.x)), y: Math.max(0, Math.min(live.H - 1, c.y)) };
      cursor.hover = c;
      if (e.button === 1 || e.button === 2) {
        mode = "pan";
        anchor = groundAt(e.clientX, e.clientY);
        start = c;
        return;
      }
      const s = useFactory.getState();
      start = c;
      if (s.phase === "measure") {
        // sửa trong lúc chấm không được áp — báo rõ thay vì im lặng (chơi thử D)
        if (s.tool !== "view") qolToast(useWorld.getState().lang === "vi" ? "Đang chấm — bố cục đang khoá. Đợi kết quả (vài giây) rồi sửa." : "Grading — the layout is frozen. Wait for the result (a few seconds), then edit.", { key: "factory-measure", kind: "warn", ms: 2000 });
        mode = "view";
        anchor = groundAt(e.clientX, e.clientY);
        return;
      }
      if (isBeltTool(s.tool) && inGrid(c)) {
        mode = "belt";
        cursor.path = beltPath(c!.x, c!.y, c!.x, c!.y, s.dir);
      } else if (s.tool === "remove" && inGrid(c)) {
        mode = "remove";
        cursor.removing = [c!];
      } else if (s.tool !== "view" && s.tool !== "remove" && !isBeltTool(s.tool) && inGrid(c)) {
        mode = "place";
      } else {
        mode = "view";
        anchor = groundAt(e.clientX, e.clientY);
      }
    };
    const move = (e: PointerEvent) => {
      const p = pts.get(e.pointerId);
      if (p) {
        p.x = e.clientX;
        p.y = e.clientY;
        if (Math.hypot(p.x - p.sx, p.y - p.sy) > (p.touch ? 10 : 5)) moved = true;
      }
      if (e.pointerType !== "touch") cursor.over = true;
      if (mode === "pinch" && pts.size === 2 && pinch) {
        const m = mid();
        cam.dist = pinch.dist * (pinch.d / Math.max(20, m.d));
        clampCam();
        const g = groundAt(m.x, m.y);
        if (g && pinch.mid) {
          cam.tx += pinch.mid.x - g.x;
          cam.tz += pinch.mid.z - g.z;
          snapCam();
        }
        return;
      }
      const c = cellAt(e.clientX, e.clientY);
      if (!p) {
        cursor.hover = c;
        return;
      }
      cursor.hover = c;
      if ((mode === "pan" || mode === "view") && anchor && moved) {
        const g = groundAt(e.clientX, e.clientY);
        if (g) {
          cam.tx += anchor.x - g.x;
          cam.tz += anchor.z - g.z;
          snapCam();
        }
        return;
      }
      if (mode === "belt" && start && c) {
        const s = useFactory.getState();
        // chưa rời ngưỡng chạm (10 px cảm ứng / 5 px chuột): giữ MỘT ô với hướng đang chọn — rung ngón qua mép ô không thành nét 2 ô
        // (chơi thử D #9: chạm–chạm 1 ô hướng ↓ ra ô quay ngang)
        const b = moved ? beltAt(e.clientX, e.clientY) : null;
        const end = b ? dragEnd(start.x, start.y, b.gx, b.gy) : start;
        const cx = Math.max(0, Math.min(live.W - 1, end.x));
        const cy = Math.max(0, Math.min(live.H - 1, end.y));
        // xem trước ĐÚNG thứ sẽ đặt: ô cuối giữ băng đang có / rẽ vào cổng nhận duy nhất kề bên
        cursor.path = connectLast(beltPath(start.x, start.y, cx, cy, s.dir), mirrorMap());
      } else if (mode === "remove" && c && inGrid(c) && cursor.removing && !cursor.removing.some((q) => q.x === c.x && q.y === c.y)) {
        cursor.removing.push(c);
      }
    };
    const up = (e: PointerEvent) => {
      const p = pts.get(e.pointerId);
      pts.delete(e.pointerId);
      el.releasePointerCapture?.(e.pointerId);
      if (mode === "pinch" || multi) {
        cursor.pressing = pts.size > 0;
        if (pts.size === 0) {
          mode = "none";
          multi = false;
          cancelBuild();
        }
        return;
      }
      if (!p) return;
      cursor.pressing = false;
      const c = cellAt(e.clientX, e.clientY);
      const s = useFactory.getState();
      if (mode === "pan") {
        // chuột phải không kéo = gỡ
        if (!moved && p.btn === 2 && inGrid(c) && s.phase !== "measure") removeAt([c!]);
      } else if (mode === "belt" && cursor.path) {
        // không kéo (chạm / nhấp tại chỗ): đúng MỘT ô ở ô bắt đầu, hướng đang chọn
        const path = moved ? cursor.path : beltPath(cursor.path[0].x, cursor.path[0].y, cursor.path[0].x, cursor.path[0].y, s.dir);
        if (!moved && p.touch) {
          // chạm–chạm: lần đầu đặt điểm đầu, lần hai nối tới
          const t0 = s.tapStart;
          if (t0 && (t0.x !== path[0].x || t0.y !== path[0].y)) {
            commitBelt(beltPath(t0.x, t0.y, path[0].x, path[0].y, s.dir));
            useFactory.setState({ tapStart: null });
          } else if (t0) {
            commitBelt(path);
            useFactory.setState({ tapStart: null });
          } else useFactory.setState({ tapStart: { x: path[0].x, y: path[0].y } });
        } else commitBelt(path);
      } else if (mode === "remove" && cursor.removing) {
        removeAt(cursor.removing);
      } else if (mode === "place" && !moved && inGrid(c) && start && c!.x === start.x && c!.y === start.y) {
        placeAt(c!.x, c!.y);
      } else if (mode === "view" && !moved) {
        const ent = inGrid(c) ? live.grid.get(c!.y * live.W + c!.x) : undefined;
        useFactory.setState({ selected: ent && ent.id >= 0 ? ent.id : null });
      }
      cancelBuild();
      if (pts.size === 0) start = null;
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (transitBusy()) return;
      const before = groundAt(e.clientX, e.clientY);
      cam.dist *= Math.exp(e.deltaY * 0.0012);
      clampCam();
      snapCam();
      // phóng quanh điểm dưới con trỏ
      const after = groundAt(e.clientX, e.clientY);
      if (before && after) {
        cam.tx += before.x - after.x;
        cam.tz += before.z - after.z;
        snapCam();
      }
    };
    const leave = () => {
      cursor.over = false;
    };
    const menu = (e: Event) => e.preventDefault();
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    el.addEventListener("pointerleave", leave);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("contextmenu", menu);
    return () => {
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      el.removeEventListener("pointerleave", leave);
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("contextmenu", menu);
      cancelBuild();
    };
  }, [camera, gl]);
  // tay cầm: con trỏ = tâm màn hình
  useFrame(() => {
    if (lastDevice() !== "pad") return;
    ray.setFromCamera(new THREE.Vector2(0, 0), camera);
    const g = pickGround(ray.ray, live.W, live.H);
    if (g) {
      cursor.hover = { x: g.x, y: g.y };
      cursor.over = true;
    }
  });
  return null;
}
/** áp vị trí máy quay ngay (kéo / chụm không trễ) */
function snapCam() {
  clampCam();
  if (!cam.cur) return;
  const h = cam.dist * Math.cos(PITCH);
  cam.cur.p.set(cam.tx + Math.sin(cam.yaw) * h, cam.dist * Math.sin(PITCH), cam.tz + Math.cos(cam.yaw) * h);
  cam.cur.l.set(cam.tx, 0, cam.tz);
  const o = cam.obj;
  if (o) {
    o.position.copy(cam.cur.p);
    o.lookAt(cam.cur.l);
    o.updateMatrixWorld();
  }
}

/** gửi đường băng (bỏ ô không đặt được). Ô cuối: giữ băng tuyến chính, tự rẽ vào cổng nhận duy nhất kề bên (diag.connectLast) */
export function commitBelt(path: { x: number; y: number; dir: Dir }[]) {
  if (!path.length) return;
  // B3: nét kéo ỐNG — không hướng, không nối cửa bến; bỏ ô đã có ống
  if (useFactory.getState().tool === "pipe") {
    const ok = path.filter((p) => cellOk(p.x, p.y, false));
    if (ok.length) issue(ok.map((p) => ({ k: "place" as const, x: p.x, y: p.y, kind: KIND.PIPE, dir: 0 as Dir })));
    return;
  }
  const tl = useFactory.getState().tool;
  // luồng / luồng một chiều: lệnh LUỒNG trên ô nước (không nối cửa bến / giữ ô cửa — luật băng)
  if (tl === "lane" || tl === "oneway") {
    const ok = path.filter((p) => cellOk(p.x, p.y, true));
    if (!ok.length) return errToastLane();
    issue(strokeCmds(tl, ok));
    return;
  }
  const m = mirrorMap();
  const g = protectGates(connectLast(path, m), m);
  if (g.kept) qolToast(useWorld.getState().lang === "vi" ? "Giữ nguyên hướng ô cửa bến (băng đổ thẳng vào bến) — muốn đổi thì gỡ ô đó trước" : "Kept the dock gate tile's direction — remove it first to change it", { key: "factory-gate", ms: 2200 });
  const ok = g.path.filter((p) => cellOk(p.x, p.y, true));
  // KHÔNG đổi hướng nhớ theo nét kéo (chơi thử A / B: đổi công cụ thấy hướng "tự đặt lại") — nét kéo tự mang hướng của nó
  if (!ok.length) return;
  // băng nhanh (sandbox): p0 = 1 — kéo đè băng thường = nâng cấp
  issue(strokeCmds(tl, ok));
}
/** nét luồng không có ô nước nào đặt được — nói rõ thay vì im lặng */
function errToastLane() {
  qolToast(useWorld.getState().lang === "vi" ? "Luồng chỉ kéo trên mặt nước (ô trống hoặc luồng của mình)" : "Lanes go on open water only (empty tiles or your own lanes)", { key: "factory-lane", kind: "warn", ms: 2200 });
}

/** hành động của tay cầm / phím Space ở ô đang trỏ */
export function actAtCursor() {
  const h = cursor.hover;
  const s = useFactory.getState();
  if (!h || h.x < 0 || h.y < 0 || h.x >= live.W || h.y >= live.H) return;
  if (isBeltTool(s.tool)) commitBelt([{ x: h.x, y: h.y, dir: s.dir }]);
  else if (s.tool === "remove") removeAt([h]);
  else if (s.tool === "view") {
    const e = live.grid.get(h.y * live.W + h.x);
    useFactory.setState({ selected: e && e.id >= 0 ? e.id : null });
  } else placeAt(h.x, h.y);
}
/** R: xoay hướng đặt 90° (F: lật 180°); công cụ Xem → xoay công trình đang trỏ / đang chọn */
export function rotateKey(steps: 1 | 2 = 1) {
  const s = useFactory.getState();
  if (s.tool === "view") {
    const se = s.selected !== null ? live.byId.get(s.selected) : null;
    const h = cursor.hover;
    if (se && rotateAt(se.x, se.y, steps)) return;
    if (h && rotateAt(h.x, h.y, steps)) return;
  }
  const dir = ((s.dir + steps) & 3) as Dir;
  useFactory.setState({ dir });
  // tiếng "tách" xoay có sẵn (factoryAudio) — trước: đổi hướng đặt im lặng, chỉ xoay công trình có tiếng (FactorySound so bố cục)
  rotateSfx();
  // công cụ Xem, không trỏ vào công trình nào: báo hướng đặt đã nhớ (trước: bấm ↻ "không thấy gì")
  if (s.tool === "view") qolToast(`${useWorld.getState().lang === "vi" ? "Hướng đặt" : "Placement facing"}: ${ARROWS[screenDir(dir, camQuarter(cam.yaw))]} (R)`, { key: "factory-dir", ms: 1400 });
}

/**
 * nút Xoay trên màn cảm ứng (ui/TurnButton): xoay hướng đặt + hiện bóng ma XEM TRƯỚC ở ô trống gần tâm màn (giữ ô cũ nếu còn trống)
 * để người chơi thấy công trình quay trước khi chạm đặt (chơi thử mù đợt 5)
 */
export function turnPlacement() {
  rotateKey();
  const now = performance.now();
  const a = cursor.aim;
  if (a && cellOk(a.x, a.y, false)) {
    a.until = now + AIM_MS;
    return;
  }
  const c = aimCell(Math.floor(cam.tx + live.W / 2), Math.floor(cam.tz + live.H / 2));
  cursor.aim = c ? { ...c, until: now + AIM_MS } : null;
}
/** ô trống đặt được gần (cx, cy) nhất (xoắn ra tới 8 ô) — null nếu không có */
function aimCell(cx: number, cy: number): { x: number; y: number } | null {
  for (let r = 0; r <= 8; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (cellOk(cx + dx, cy + dy, false)) return { x: cx + dx, y: cy + dy };
      }
  return null;
}

// ───────────── DEV ─────────────

function DevHooks() {
  const { camera, size } = useThree();
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    const w = window as unknown as Record<string, unknown>;
    /** ô lưới → điểm ảnh trên màn (script kiểm thử trình duyệt) */
    w.__factoryScreen = (x: number, y: number) => {
      const v = new THREE.Vector3(wx(x + 0.5), 0.1, wz(y + 0.5)).project(camera);
      return [Math.round(((v.x + 1) / 2) * size.width), Math.round(((1 - v.y) / 2) * size.height)];
    };
    w.__factoryCam = cam;
    /** Lượt Vui: sản lượng tổng / mốc / công cụ đã gặp */
    w.__factoryOut = () => ({ ...useFactoryOutput.getState() });
    /** so trước / sau A1: tắt LUT 3D (về chỉnh tham số) · bật lại */
    w.__factoryLut = (on: boolean) => useLookDev.setState({ lut: on });
    w.__factoryAo = (on: boolean) => useLookDev.setState({ ao: on });
    w.__factoryLookU = lookU;
    /** cache shadow map: { frames, updates } từ lần gọi trước (reset), `always` = vẽ lại mỗi khung như trước A1 (so sánh) */
    w.__factoryShadow = (always?: boolean) => {
      const r = { ...shStat };
      shStat.frames = shStat.updates = 0;
      if (always !== undefined) shAlways.on = always;
      return r;
    };
    w.__factoryLook = () => ({ focusOn: lookU.uFocusOn.value, focus: focus.ent?.id ?? null, sel: useFactory.getState().selected, grid: lookU.uGrid.value, fakeSh: lookU.uFakeSh.value, look: { ...look } });
    /** lượt "Sống động": ép giờ (0…24, null = theo chế độ) · trạng thái ngày – đêm */
    const dayHook = (h: number | null) => {
      dayLive.force = h;
      return dayHook.state();
    };
    dayHook.state = () => ({ h: +dayLive.h.toFixed(2), mode: dayLive.mode, w: dayLive.w, key: +dayLive.look.key.toFixed(3), glowK: +dayLive.look.glowK.toFixed(3), dir: dayLive.dir.toArray().map((v) => +v.toFixed(3)), on: dayLive.on });
    w.__factoryDay = dayHook;
    /** so trước / sau cả lượt: tắt ngày – đêm (ban ngày nguyên bản), nhịp sáng băng, biển sống, ô trim mới, âm nền */
    w.__factoryLive = (on: boolean) => {
      dayLive.on = on;
      (w.__factoryRender as { pulse?: (on: boolean) => void } | undefined)?.pulse?.(on);
      modelU.uTrim2.value = on ? 1 : 0;
      seaLive.on = on;
      soundLive.on = on;
      return on;
    };
  }, [camera, size]);
  return null;
}
