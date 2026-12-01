"use client";
/**
 * Hiển thị theo CHUNK + LOD cho Bến Bình Lưu (docs/ai-reviews/factory-map/PLAN.md §2.3 — giai đoạn 1).
 *
 * Ý chính: số lệnh vẽ KHÔNG phụ thuộc cỡ bản đồ. Mỗi họ hình (3 kiểu băng, 7 họ công trình, đèn) có đúng 2 InstancedMesh: bản GẦN
 * (hình đầy đủ như giai đoạn 0) và bản XA (hình rút gọn). Dữ liệu bản sao được giữ theo chunk (RCFG.chunk × RCFG.chunk ô); mỗi khung
 * chỉ thử khung nhìn + đo cỡ trên màn cho từng chunk (vài chục – vài trăm hộp), rồi khi tập chunk nhìn thấy / mức LOD ĐỔI mới "dồn"
 * (chép liền) ma trận của các chunk nhìn thấy vào đầu bộ đệm của bản gần / bản xa → GPU chỉ nhận phần thấy được, mỗi họ ≤ 2 lệnh vẽ.
 *  • LOD theo số điểm ảnh một ô chiếm trên màn (px CSS): gần khi > RCFG.near, xa khi < RCFG.far (trễ giữa hai ngưỡng → không nhấp nháy).
 *  • Dựng lại bố cục theo chunk: băm nội dung từng chunk, chunk không đổi giữ nguyên ma trận (xây một ô ≠ dựng lại 100 k thực thể).
 *  • Mỗi khung chỉ ghi phần ĐỘNG của chunk nhìn thấy: đèn trạng thái (chỉ khi đổi trạng thái / đang nhấp nháy), máy nhún (chỉ bản gần),
 *    món (độ dời 3 số, nội suy giữa hai tick; món ở chunk khuất bị bỏ qua; chunk xa → ô vuông 2 tam giác, một lệnh vẽ cho mọi loại).
 * Lớp này thuần three (không React, không phụ thuộc Worker): FactoryScene gọi setLayout / setColors / update với nguồn `live`.
 *
 * Model Blender (factoryModels.ts — "Giai đoạn 1 — lắp model"): khi nạp xong, `setModels` thay hình thủ tục của từng họ công trình
 * bằng LOD0 (gần, gồm cả bộ phận động + đèn glow + decal) và LOD1 (xa). Bộ phận động KHÔNG thêm lệnh vẽ: mỗi bản sao gần mang
 * `aAnim` (≤ 4 giá trị kênh) tính từ trạng thái + tiến độ của thực thể; đèn trạng thái = đỉnh glow của chính mẫu, màu = instanceColor;
 * huy hiệu hình (cảnh báo / mất điện / chờ nguyên liệu) để trạng thái không chỉ dựa vào màu. GLB lỗi / chưa có → giữ hình thủ tục.
 */
import * as THREE from "three";
import { DX, DY, GEN_WHEEL, INS, ITEM, KIND, RECIPE, RECIPES, SPLIT_MODE } from "@/lib/world/factory/defs";
import { ORE, ORE_MASK } from "@/lib/world/factory/world/gen";
import { ITEM_STRIDE } from "@/lib/world/factory/host";
import {
  ITEM_FAR_COL,
  beltCurveGeo,
  beltFarGeo,
  beltMaterial,
  beltStraightGeo,
  famFarGeo,
  famGeo,
  itemFarGeo,
  itemGeo,
  itemMaterial,
  lampFarGeo,
  lampGeo,
  toonVC,
  type FamKey,
} from "./factoryGeo";
import { FLAG, MODEL_OF, modelDepthMaterial, modelMaterial, modelU, partXf, poseDynamic, poseValue, type FactoryModel, type ModelSet, type StateName } from "./factoryModels";
import type { FrameMsg, StatsMsg } from "@/lib/world/factory/host";
import { TERRAIN, cellElev, pointElev } from "./factoryLook";
import { FX_KIND, mkPuffBatch, mkSparkBatch, popScale, type FxBatch } from "./factoryFx";
import { GlyphPool, JK, JuicePool, WarnBatch, kickScale, upstreamCells, waveSchedule, type GridEnt } from "./factoryJuice";
import { craftThunk, fireworkPop, lineOnline, sinkTing } from "./factoryAudio";
import { addDeliveries, emitFactoryEvent } from "./factoryEvents";
import type { MirrorEnt } from "./factoryState";

/** dữ liệu cảnh cần đọc (FactoryScene truyền `live` của factoryState; test truyền bản giả) */
export interface RenderSrc {
  W: number;
  H: number;
  grid: Map<number, MirrorEnt>;
  frame: FrameMsg | null;
  frameAt: number;
  tickDur: number;
  entIx: Map<number, number>;
  stats: StatsMsg | null;
  /** địa hình (A1d: cửa lấy nước = bơm có ô sau là nước; máy khoan = nguồn trên ô quặng) — tuỳ chọn */
  layout?: { land?: ArrayLike<number>; tflags?: ArrayLike<number> } | null;
}

/** A1d: họ hình mới (lưu chất / mạch / lò mẻ / tái chế / máy khoan) — chỉ có mẫu Blender; thiếu mẫu → mượn họ cũ hoặc lớp dự phòng */
export type FamKey2 =
  | "pipeO"
  | "pipeI"
  | "pipeL"
  | "pipeT"
  | "pipeX"
  | "tank"
  | "pump"
  | "intake"
  | "valve"
  | "sensor"
  | "gate"
  | "kiln"
  | "dryRack"
  | "dryer"
  | "burner"
  | "recycler"
  | "drill"
  | "oreSand"
  | "oreShell";
export type RFamKey = FamKey | FamKey2;
export const FAMS2: FamKey2[] = ["pipeO", "pipeI", "pipeL", "pipeT", "pipeX", "tank", "pump", "intake", "valve", "sensor", "gate", "kiln", "dryRack", "dryer", "burner", "recycler", "drill", "oreSand", "oreShell"];
const FAM2_SET = new Set<string>(FAMS2);
/** họ A1d chưa có mẫu (CDN chưa cập nhật / tắt model) → mượn họ cũ gần nhất (như B3); họ lưu chất / mạch → lớp dự phòng FactoryOverlays */
export const BORROW: Partial<Record<FamKey2, FamKey>> = { kiln: "fuser", dryRack: "assemble", dryer: "press", burner: "crack", recycler: "crack", drill: "sandSrc" };
/** họ của lưu chất / mạch (trạng thái từ stats.rs3, không từ khung) */
const RS3_FAMS = new Set<string>(["pipeO", "pipeI", "pipeL", "pipeT", "pipeX", "tank", "pump", "intake", "valve", "sensor", "gate"]);
const emptyGeo = () => {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([], 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute([], 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute([], 3));
  return g;
};
/** hình thủ tục của họ (họ A1d: mượn hình họ cũ hoặc rỗng) */
const geoOf = (k: RFamKey, far: boolean) => {
  if (!FAM2_SET.has(k)) return far ? famFarGeo(k as FamKey) : famGeo(k as FamKey);
  const b = BORROW[k as FamKey2];
  return b ? (far ? famFarGeo(b) : famGeo(b)) : emptyGeo();
};

/** ngữ cảnh lưới cho họ phụ thuộc hàng xóm / địa hình */
export interface FamCtx {
  grid: Map<number, MirrorEnt>;
  W: number;
  H: number;
  land?: ArrayLike<number> | null;
  tflags?: ArrayLike<number> | null;
}
/** ô kề theo hướng d có nối lưu chất với ống ở (e.x, e.y) không */
export function fluidLink(n: MirrorEnt | undefined, d: number): boolean {
  if (!n) return false;
  if (n.kind === KIND.PIPE || n.kind === KIND.TANK) return true;
  // bơm / van chỉ nối hai đầu theo trục của nó
  if (n.kind === KIND.PUMP || n.kind === KIND.VALVE) return n.dir === d || ((n.dir + 2) & 3) === d;
  if (n.kind === KIND.MACHINE) {
    const r = RECIPES[n.p0];
    return !!(r && (r.fin || r.fout));
  }
  if (n.kind === KIND.SINK) return n.p0 === ITEM.WATER || n.p0 === ITEM.HEAT;
  return false;
}
/** mặt nạ 4 bit nhánh ống (bit d = có nối theo hướng d) */
export function pipeMask(e: { x: number; y: number }, ctx: FamCtx): number {
  let m = 0;
  for (let d = 0; d < 4; d++) {
    const x = e.x + DX[d];
    const y = e.y + DY[d];
    if (x < 0 || y < 0 || x >= ctx.W || y >= ctx.H) continue;
    if (fluidLink(ctx.grid.get(y * ctx.W + x), d)) m |= 1 << d;
  }
  return m;
}
/**
 * Mặt nạ hàng xóm → [họ ống, hướng quay d] (như băng tự nối): mẫu dựng với nhánh 0 = +X, 1 = three +Z (= hướng d + 1 sau khi quay):
 * O một nhánh (0) · I hai nhánh đối (0, 2) · L hai nhánh kề (0, 1) · T ba nhánh (0, 1, 2) · X bốn nhánh. Ống lẻ (0 nối) = O hướng 0.
 */
export function pipeShape(mask: number): [FamKey2, number] {
  const m = mask & 15;
  const n = (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1) + ((m >> 3) & 1);
  if (n === 0) return ["pipeO", 0];
  if (n === 4) return ["pipeX", 0];
  if (n === 1) return ["pipeO", m === 1 ? 0 : m === 2 ? 1 : m === 4 ? 2 : 3];
  if (n === 3) {
    const miss = (~m & 15) === 1 ? 0 : (~m & 15) === 2 ? 1 : (~m & 15) === 4 ? 2 : 3;
    return ["pipeT", (miss + 1) & 3];
  }
  if (m === 5) return ["pipeI", 0];
  if (m === 10) return ["pipeI", 1];
  for (let a = 0; a < 4; a++) if (m === ((1 << a) | (1 << ((a + 1) & 3)))) return ["pipeL", a];
  return ["pipeO", 0];
}

/** họ công trình: 7 họ giai đoạn 0 trước (giữ thứ tự cũ), rồi giai đoạn 1 (kè / cỏ mép nước: chuẩn bị, lõi chưa có loại thực thể), rồi A1d */
export const FAMS: RFamKey[] = [
  "crateSrc",
  "sandSrc",
  "press",
  "assemble",
  "split",
  "chest",
  "sink",
  "fuser",
  "inserter",
  "filterInserter",
  "longInserter",
  "tunnel",
  "bridgeHead",
  "bridgeSpan",
  "windStation",
  "waterWheel",
  "pole",
  "terraceWall",
  "terraceWallOuter",
  "terraceWallInner",
  "mooringReeds",
  // pass 2 của model (29/11): máy tách vỏ (công thức CRACK) + miệng RA của hầm có mẫu riêng — thêm cuối để giữ chỉ số họ cũ
  "crack",
  "tunnelExit",
  ...FAMS2,
];
/** "thực thể" ảo: một ô nhịp cầu giữa hai miệng Cầu guồng (sinh khi chia chunk, không có trong lõi) */
export const SPAN_KIND = 100;
/** "thực thể" ảo A1d: một ô quặng (cờ ORE trong tflags, sandbox) chưa có công trình — cụm đá + tinh thể (p0: 0 cát, 1 vỏ) */
export const ORE_KIND = 101;
const ORE_ID0 = 1_000_000_000;

/**
 * Thực thể → họ hình. Loại mới của lõi chỉ cần thêm một nhánh ở đây (+ một dòng MODEL_OF trong factoryModels nếu có mẫu mới).
 * Kè / cỏ mép nước chờ lõi xuất địa hình dạng thực thể.
 */
export function famOf(e: MirrorEnt, ctx?: FamCtx): RFamKey | null {
  switch (e.kind) {
    case KIND.SOURCE:
      // A1d: nguồn đặt trên ô quặng (sandbox thế giới mở) = máy khoan
      if (ctx?.tflags && (ctx.tflags[e.y * ctx.W + e.x] ?? 0) & ORE_MASK) return "drill";
      return e.p0 === ITEM.SAND ? "sandSrc" : "crateSrc";
    case KIND.MACHINE:
      // A1d: máy bộ luật 3 có mẫu riêng (thiếu mẫu → FactoryRender.resolve mượn họ cũ như B3)
      if (e.p0 === RECIPE.KILN) return "kiln";
      if (e.p0 === RECIPE.DRY_AIR) return "dryRack";
      if (e.p0 === RECIPE.DRY_HOT) return "dryer";
      if (e.p0 === RECIPE.BURNER) return "burner";
      if (e.p0 === RECIPE.RECYCLE) return "recycler";
      return e.p0 === RECIPE.ASSEMBLE ? "assemble" : e.p0 === RECIPE.SEAL ? "fuser" : e.p0 === RECIPE.CRACK ? "crack" : "press";
    case KIND.PIPE:
      return ctx ? pipeShape(pipeMask(e, ctx))[0] : "pipeI";
    case KIND.TANK:
      return "tank";
    case KIND.PUMP: {
      // cửa lấy nước: ô SAU là nước (lõi rs3.endOf) — mẫu có ống hút thả xuống nước
      if (ctx?.land) {
        const b = (e.dir + 2) & 3;
        const x = e.x + DX[b];
        const y = e.y + DY[b];
        if (x >= 0 && y >= 0 && x < ctx.W && y < ctx.H && !ctx.land[y * ctx.W + x]) return "intake";
      }
      return "pump";
    }
    case KIND.VALVE:
      return "valve";
    case KIND.SENSOR:
      return "sensor";
    case KIND.GATE:
      return "gate";
    case KIND.SPLIT:
      return "split";
    case KIND.CHEST:
      return "chest";
    case KIND.SINK:
      return "sink";
    case KIND.INSERTER:
      return e.p0 === INS.LONG ? "longInserter" : e.p0 === INS.FILTER ? "filterInserter" : "inserter";
    case KIND.TUNNEL:
      // miệng ra (p0 = 1) có mẫu riêng; vẫn quay 180° trong yawEnt như miệng ra cũ
      return e.p0 === 1 ? "tunnelExit" : "tunnel";
    case KIND.BRIDGE:
      return "bridgeHead";
    case SPAN_KIND:
      return "bridgeSpan";
    case ORE_KIND:
      return e.p0 ? "oreShell" : "oreSand";
    case KIND.POLE:
      return "pole";
    case KIND.GEN:
      return e.p0 > GEN_WHEEL ? "windStation" : "waterWheel";
  }
  return null;
}
/** miệng RA của cặp hầm / cầu: mẫu dựng theo miệng vào (mặt đất ở −x) → quay ngược hướng đi */
const yawEnt = (e: MirrorEnt) => yawOf((e.kind === KIND.TUNNEL || e.kind === KIND.BRIDGE) && e.p0 === 1 ? e.dir + 2 : e.dir);
/** họ đang có mẫu Blender (FactoryOverlays.FallbackEnts: chỉ vẽ hình dự phòng cho họ lưu chất / mạch chưa có mẫu) */
export const modelFamKeys = { set: new Set<string>(), rev: 0 };
/** công trình bộ luật 3 đã có mẫu (họ của nó, không cần ngữ cảnh: ống → pipeI, bơm → pump) */
export const rs3HasModel = (e: MirrorEnt) => {
  const k = famOf(e);
  return !!k && modelFamKeys.set.has(k);
};
/** màu lưu chất (đèn / dải chỉ thị: nước lam, khí nóng cam) */
const FLUID_C: Record<number, THREE.Color> = { [ITEM.WATER]: new THREE.Color("#3f9dff"), [ITEM.HEAT]: new THREE.Color("#ff7c3a") };
const SIG_ON = new THREE.Color("#ff8cf0");
const DIM = new THREE.Color("#262b33");

/**
 * Cấu hình (móc dev `__factoryRender.cfg` đổi được khi chạy để đo).
 * chunk: cạnh chunk (ô) — 16 chọn theo đo (8 / 16 / 32: GPU như nhau, 32 vẽ gấp ~1,8 tam giác khi phóng gần, 8 giật hơn khi phóng
 * liên tục); near / far: ngưỡng px CSS mỗi ô để lên / xuống LOD; dots: dưới ngưỡng này (px THIẾT BỊ / ô) món < 1 px → không vẽ món
 * của chunk đó (bản đồ rất lớn nhìn toàn cảnh); cull / lod: tắt để so sánh.
 */
export const RCFG = { chunk: 16, near: 11, far: 8, dots: 3, cull: true, lod: true };

const FLOW_COL = [new THREE.Color("#b6bccb"), new THREE.Color("#8ff0ad"), new THREE.Color("#ff8f7d")];
const LAMP_COL = [new THREE.Color("#ffc857"), new THREE.Color("#5cf08f"), new THREE.Color("#ff5d5d")];

/**
 * Trạng thái hiển thị của công trình có mẫu: màu đèn + HÌNH huy hiệu (ô trong decal_atlas) — không chỉ dựa vào màu (trợ năng).
 * Nhấp nháy (chỉ BLOCK): 1 Hz, độ sáng 0,65 ↔ 1 (tương phản thấp, ≪ 3 Hz — an toàn cho người nhạy cảm ánh sáng); giảm chuyển động → đứng.
 */
export const SC = { IDLE: 0, WORK: 1, BLOCK: 2, NOPOW: 3, NEUTRAL: 4, STARVE: 5 } as const;
const SC_COL = [
  new THREE.Color("#ffc857"),
  new THREE.Color("#5cf08f"),
  new THREE.Color("#ff5d5d"),
  new THREE.Color("#6f7d9c").multiplyScalar(0.6),
  new THREE.Color("#7cf0c4").multiplyScalar(0.55),
  new THREE.Color("#ffc857"),
];
const SC_POSE: StateName[] = ["idle", "working", "blocked", "noPower", "idle", "idle"];
/** huy hiệu: −1 = không; 11 tam giác cảnh báo (tắc đầu ra), 4 phích gạch (mất điện), 1 chữ V vào (chờ nguyên liệu) */
export const SC_BADGE = [-1, -1, 11, 4, -1, 1];
export const BLINK_HZ = 1;
/** độ sáng đèn khi nhấp nháy (BLOCK): 0,65 … 1 */
export const blinkK = (t: number) => 0.825 + 0.175 * Math.sin(t * Math.PI * 2 * BLINK_HZ);
/** bến: một lần "nhận hàng" (cờ kéo + lưỡi quét) dài bao lâu */
const SINK_EVENT_S = 1.1;

/** mã trạng thái hiển thị từ (loại, trạng thái lõi, tiến độ) — thuần, test được */
export function statusCode(kind: number, st: number, p: number): number {
  switch (kind) {
    case KIND.MACHINE:
      // bộ luật 2: mẻ dở mà tỷ lệ cấp = 0 → BLOCKED với tiến độ < 1 (tắc đầu ra luôn báo tiến độ 1)
      return st === 1 ? SC.WORK : st === 2 ? (p < 0.999 ? SC.NOPOW : SC.BLOCK) : SC.STARVE;
    case KIND.SOURCE:
    case KIND.INSERTER:
      return st === 1 ? SC.WORK : st === 2 ? SC.BLOCK : SC.IDLE;
    case KIND.SPLIT:
      // giữ món vì các ngả đang đầy = áp lực ngược bình thường khi phía sau chạy hết công suất → đèn chờ (vàng), không nháy đỏ
      // (chơi thử B: màn 3 đạt, máy bận 100% mà bộ chia báo đỏ). Lỗi nối thật hiện bằng thanh đỏ của DiagLayer.
      return st === 2 ? SC.IDLE : SC.NEUTRAL;
  }
  return SC.NEUTRAL;
}
/** ngả đang chọn của bộ chia (kênh "lane"): ưu tiên / lọc → ngả cấu hình, luân phiên → trước */
function laneOf(e: MirrorEnt): "L" | "F" | "R" {
  const w = e.p0 === SPLIT_MODE.PRIORITY ? e.p1 : e.p0 === SPLIT_MODE.FILTER ? e.p1 & 3 : 1;
  return w === 0 ? "L" : w === 2 ? "R" : "F";
}
/** đèn ở LOD xa to hơn một chút để vẫn đọc được trạng thái (chấm màu) */
const LAMP_FAR_SCALE = 1.6;
const ITEM_TYPES = [ITEM.CRATE, ITEM.SAND, ITEM.CORE, ITEM.FILTER];

// họ: 0–2 băng (thẳng / cua trái / cua phải), 3… công trình (FAMS), cuối = đèn rời (chỉ cho họ còn hình thủ tục)
const F_BELT = 0;
const F_MACH = 3;
const F_LAMP = F_MACH + FAMS.length;
const NF = F_LAMP + 1;
const F_PRESS = F_MACH + FAMS.indexOf("press");
const F_ASSEMBLE = F_MACH + FAMS.indexOf("assemble");

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpS = new THREE.Vector3(1, 1, 1);
const tmpP = new THREE.Vector3();
const tmpC = new THREE.Color();
const Y = new THREE.Vector3(0, 1, 0);
const yawOf = (d: number) => (-d * Math.PI) / 2;
const pow2 = (n: number) => Math.max(16, 1 << Math.ceil(Math.log2(Math.max(1, n))));

interface Chunk {
  /** hộp thế giới (cắt khung nhìn + khoảng cách) */
  box: THREE.Box3;
  hash: number;
  /** số bản sao / ma trận / màu / thực thể theo họ */
  n: Int32Array;
  mat: Float32Array[];
  col: (Float32Array | null)[];
  ents: MirrorEnt[][];
  /** 0 khuất · 1 gần · 2 xa */
  state: number;
  /** họ cần dồn lại (bản sao thêm / bớt / đổi màu kể từ lần dồn trước) */
  touch: Uint8Array;
}

interface Fam {
  key: RFamKey | null;
  /** mẫu Blender đang dùng (null = hình thủ tục) */
  model: FactoryModel | null;
  near: THREE.InstancedMesh;
  far: THREE.InstancedMesh;
  geoN: THREE.BufferGeometry;
  geoF: THREE.BufferGeometry;
  mat: THREE.Material;
  color: boolean;
  dynamic: boolean;
  cap: number;
  nearEnts: MirrorEnt[];
  farEnts: MirrorEnt[];
  /** trạng thái đèn đã ghi (−1 = chưa) */
  lastN: Int8Array;
  lastF: Int8Array;
  /** mẫu: giá trị kênh theo bản sao gần (thuộc tính aAnim của geoN), tiến độ hai tick gần nhất, sự kiện bến (lúc bắt đầu, số đếm) */
  anim: THREE.InstancedBufferAttribute | null;
  pPrev: Float32Array;
  pCur: Float32Array;
  evT: Float32Array;
  evX: Float32Array;
  /** mẫu: tâm đèn trạng thái (toạ độ mẫu, tư thế nghỉ) — quầng sáng; null = không có đèn */
  lamp: THREE.Vector3 | null;
  /** tay gắp: điểm kẹp (toạ độ của bộ phận `part`) — món đang cầm vẽ ở đây theo tư thế thật của cần */
  hand: { part: number; local: THREE.Vector3 } | null;
  /** A1d: neo khói / bụi (toạ độ mẫu) + loại hiệu ứng */
  fx: { at: THREE.Vector3; kind: number } | null;
}

/** lô món: InstancedBufferGeometry + độ dời (và màu nếu bản xa) */
interface ItemBatch {
  base: THREE.BufferGeometry;
  geo: THREE.InstancedBufferGeometry;
  mesh: THREE.Mesh;
  off: Float32Array;
  col: Float32Array | null;
  /** huy hiệu: ô atlas theo bản sao */
  cell?: Float32Array;
  cap: number;
  n: number;
}

/** cạnh huy hiệu trạng thái (ô) */
const BADGE_SIZE = 0.38;
/**
 * Quầng sáng đèn trạng thái (Giai đoạn 1 — hình ảnh): đèn glow của mẫu chỉ ≈ 0,1 ô → thêm một quầng mềm hướng máy quay, cộng sáng
 * (additive), cường độ thấp hơn ngưỡng bloom trên nền tối (không chói, không loé toàn khung). Đường kính QUAD_HALO ô.
 * Hệ số theo trạng thái: chạy · rảnh / chờ · tắc (nhấp nháy 1 Hz như đèn) · mất điện = 0 (huy hiệu phích gạch đã nói) · trung tính = 0.
 */
const QUAD_HALO = 0.5;
/** model pass 2: đèn là vòm phát sáng ≈ 0,18 ô → quầng chỉ còn vầng nhẹ quanh vòm (không chồng thành "kẹo mút") */
const HALO_K = [0.1, 0.16, 0.24, 0, 0, 0.1];
/**
 * Điểm kẹp của tay gắp trong hệ toạ độ bộ phận cha (manifest: anchors.handAnchor = vị trí trong mẫu ở tư thế xuất, kênh = 0) — đảo
 * chuỗi pivot ở kênh 0 (biến đổi cứng: R⁻¹ = Rᵀ).
 */
function handLocal(md: FactoryModel, anchor: { parent?: string; pos: [number, number, number] } | undefined) {
  if (!anchor?.parent) return null;
  const part = md.parts.names.indexOf(anchor.parent);
  if (part <= 0) return null;
  const zero = [0, 0, 0, 0];
  const o = partXf(md.parts, zero, part, new THREE.Vector3());
  const ax = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)].map((v) => partXf(md.parts, zero, part, v).sub(o));
  const d = new THREE.Vector3(...anchor.pos).sub(o);
  return { part, local: new THREE.Vector3(d.dot(ax[0]), d.dot(ax[1]), d.dot(ax[2])) };
}
const _hp = new THREE.Vector3();
/** tâm các đỉnh đèn (cờ GLOW) của LOD0 ở tư thế nghỉ */
function lampCenter(md: FactoryModel): THREE.Vector3 | null {
  const meta = md.near.getAttribute("aMeta") as THREE.BufferAttribute | undefined;
  const pos = md.near.getAttribute("position") as THREE.BufferAttribute | undefined;
  if (!meta || !pos) return null;
  const rest = md.slots.map((s) => s.rest);
  const bb = new THREE.Box3();
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    if (Math.round(meta.getY(i)) !== FLAG.GLOW) continue;
    bb.expandByPoint(partXf(md.parts, rest, Math.round(meta.getX(i)), p.set(pos.getX(i), pos.getY(i), pos.getZ(i))));
  }
  return bb.isEmpty() ? null : bb.getCenter(new THREE.Vector3());
}

export class FactoryRender {
  group = new THREE.Group();
  private gBelts = new THREE.Group();
  private gMach = new THREE.Group();
  private gItems = new THREE.Group();
  private fams: Fam[] = [];
  private chunks: Chunk[] = [];
  private ncx = 0;
  private ncy = 0;
  private C = 0;
  private W = 0;
  private H = 0;
  private dirty = new Set<number>();
  private allDirty = true;
  /** trạng thái chunk theo chỉ số (đọc nhanh khi rải món) */
  private cstate = new Uint8Array(0);
  private frustum = new THREE.Frustum();
  private proj = new THREE.Matrix4();
  private itemsN: ItemBatch[] = [];
  private itemF: ItemBatch;
  private beltMat: THREE.Material;
  private machMat: THREE.Material;
  private lampMat: THREE.Material;
  private itemMatN: THREE.Material;
  private itemMatF: THREE.Material;
  private badge: ItemBatch;
  private halo: ItemBatch;
  /** shadow map: bản GẦN của công trình đổ bóng, mọi lô nhận bóng (FactoryScene bật theo bậc chất lượng) */
  private shadows = false;
  private overlay = false;
  private lastFrame: FrameMsg | null = null;
  /** số liệu (móc dev) */
  info = { crafts: 0, onlines: 0, plus: 0, warns: 0, layoutMs: 0, rebuiltChunks: 0, compactMs: 0, compacts: 0, visChunks: 0, nearChunks: 0, farChunks: 0, chunks: 0, near: 0, far: 0, itemsNear: 0, itemsFar: 0, badges: 0, halos: 0 };

  constructor(private src: RenderSrc) {
    this.group.add(this.gBelts, this.gMach, this.gItems);
    this.gBelts.name = "perf:belts";
    this.gMach.name = "perf:machines";
    this.gItems.name = "perf:items";
    const bm = beltMaterial();
    bm.side = THREE.DoubleSide;
    this.beltMat = bm;
    this.machMat = toonVC(true);
    this.lampMat = new THREE.MeshBasicMaterial({ toneMapped: false });
    const beltGeos: [THREE.BufferGeometry, THREE.BufferGeometry][] = [
      [beltStraightGeo(), beltFarGeo("s")],
      [beltCurveGeo(true), beltFarGeo("l")],
      [beltCurveGeo(false), beltFarGeo("r")],
    ];
    this.beltProc = beltGeos.map(([n]) => n);
    beltGeos.forEach(([n, f]) => this.fams.push(this.mkFam(n, f, this.beltMat, true, false, this.gBelts)));
    FAMS.forEach((k, i) => this.fams.push(this.mkFam(geoOf(k, false), geoOf(k, true), this.machMat, false, F_MACH + i === F_PRESS || F_MACH + i === F_ASSEMBLE, this.gMach, k)));
    this.fams.push(this.mkFam(lampGeo(), lampFarGeo(), this.lampMat, true, true, this.gMach));
    this.badge = this.mkBadges();
    this.halo = this.mkHalos();
    this.itemMatN = itemMaterial(false);
    this.itemMatF = itemMaterial(true);
    this.itemsN = ITEM_TYPES.map((t) => this.mkItems(itemGeo(t), this.itemMatN, false));
    this.itemF = this.mkItems(itemFarGeo(), this.itemMatF, true);
    this.puffs = mkPuffBatch();
    this.sparks = mkSparkBatch();
    this.gItems.add(this.puffs.mesh, this.sparks.mesh);
    this.jp = new JuicePool(512);
    this.jpStar = new JuicePool(16, false);
    this.glyphs = new GlyphPool(96);
    this.warn = new WarnBatch();
    this.gItems.add(this.jp.mesh, this.jpStar.mesh, this.glyphs.mesh, this.warn.mesh);
  }
  // ───────────── Lượt Vui: juice (factoryJuice.ts) ─────────────
  /** hạt (tia lửa ra món, hút vào bến, pháo sáng, sao, đốm mạch thông) · số bay "+N" · vòng cảnh báo trên mặt đất */
  readonly jp: JuicePool;
  /** sao (pha trộn thường, có viền tối — cộng sáng trên nền sáng bị loá) */
  private jpStar: JuicePool;
  private glyphs: GlyphPool;
  private warn: WarnBatch;
  /** bậc chất lượng ("low" → ít hạt hơn) */
  quality: "low" | "mid" | "high" = "mid";
  /** tiến độ máy ở khung trước (phát hiện "ra món": tiến độ vòng về 0) */
  private lastP = new Map<number, number>();
  /** "dập" khi ra món: id → lúc bắt đầu + ma trận gốc */
  private kicks = new Map<number, { t: number; orig: Float32Array | null }>();
  /** máy đói liên tục từ lúc nào (vòng hổ phách sau WARN_STARVE_S) */
  private starveSince = new Map<number, number>();
  /** bến: số đã nhận ở khung trước, món dồn chờ hiện "+N", lần hiện gần nhất */
  private sinkSeen = new Map<number, number>();
  private sinkAcc = new Map<number, { n: number; at: number }>();
  /** bến đã có khoảnh khắc "mạch thông" trong lượt chơi màn này */
  private online = new Set<number>();
  private sinkIds: number[] = [];
  private sinkEnt = new Map<number, MirrorEnt>();
  private sinkCnt: number[] = [];
  private juiceFrame: FrameMsg | null = null;
  private lastSound = 0;
  /** A1d: khói / hơi / bụi (một lệnh vẽ) + tia nối (một lệnh vẽ, chỉ khi có) */
  private puffs: FxBatch;
  private sparks: FxBatch;
  /** công trình vừa đặt: id → lúc bắt đầu "bật" (−1 = chờ khung tới) + ma trận gốc */
  private born = new Map<number, { t: number; orig: Float32Array | null }>();
  /** tia sáng chạy dọc ống / băng sau khi nối đúng: điểm (thế giới) theo thứ tự + lúc bắt đầu */
  private pulses: { pts: number[]; t: number }[] = [];
  private newPulses: number[][] = [];
  private seenIds: Set<number> | null = null;
  /** ống: hướng quay theo mặt nạ hàng xóm (id → d) */
  private pipeDir = new Map<number, number>();
  private rs3Map = new Map<number, number>();
  private rs3Of: unknown = null;
  private lastT = 0;

  private mkInst(geo: THREE.BufferGeometry, mat: THREE.Material, cap: number, color: boolean, dynamic: boolean) {
    const m = new THREE.InstancedMesh(geo, mat, cap);
    m.receiveShadow = this.shadows;
    m.frustumCulled = false; // cắt theo chunk ở đây
    m.count = 0;
    m.visible = false;
    if (dynamic) m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (color) {
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
      if (dynamic) m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }
    return m;
  }
  private mkFam(
    geoN: THREE.BufferGeometry,
    geoF: THREE.BufferGeometry,
    mat: THREE.Material,
    color: boolean,
    dynamic: boolean,
    g: THREE.Group,
    key: RFamKey | null = null,
    model: FactoryModel | null = null,
  ): Fam {
    const cap = 16;
    const f: Fam = {
      key,
      model,
      near: this.mkInst(geoN, mat, cap, color, dynamic),
      far: this.mkInst(geoF, mat, cap, color, dynamic),
      geoN,
      geoF,
      mat,
      color,
      dynamic,
      cap,
      nearEnts: [],
      farEnts: [],
      lastN: new Int8Array(cap),
      lastF: new Int8Array(cap),
      anim: null,
      pPrev: new Float32Array(0),
      pCur: new Float32Array(0),
      evT: new Float32Array(0),
      evX: new Float32Array(0),
      lamp: model ? lampCenter(model) : null,
      hand: null,
      fx: null,
    };
    this.sizeModelArrays(f);
    this.shadowFlags(f);
    g.add(f.near, f.far);
    return f;
  }
  /** chỉ bản GẦN của công trình đổ bóng (bản xa nhỏ hơn texel bóng; băng / đèn thấp sát đất — bóng tiếp xúc của sàn lo) */
  private shadowFlags(f: Fam) {
    const caster = this.shadows && !!f.key;
    f.near.castShadow = caster;
    f.far.castShadow = false;
    f.near.receiveShadow = f.far.receiveShadow = this.shadows;
    if (f.model) f.near.customDepthMaterial = this.depthMats.get(f.model) ?? undefined;
  }
  private depthMats = new Map<FactoryModel, THREE.Material>();
  /** bật / tắt shadow map cho mọi lô (đổi cờ, không dựng lại) */
  setShadows(on: boolean) {
    if (on === this.shadows) return;
    this.shadows = on;
    for (const f of this.fams) this.shadowFlags(f);
    for (const b of [...this.itemsN, this.itemF]) b.mesh.receiveShadow = on;
  }
  /** mẫu: thuộc tính aAnim theo bản sao (gắn vào geoN riêng của họ) + mảng phụ theo sức chứa */
  private sizeModelArrays(f: Fam) {
    if (!f.model) return;
    const cap = f.cap;
    const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    a.setUsage(THREE.DynamicDrawUsage);
    f.geoN.setAttribute("aAnim", a);
    f.anim = a;
    f.pPrev = new Float32Array(cap).fill(-1);
    f.pCur = new Float32Array(cap).fill(-1);
    f.evT = new Float32Array(cap).fill(-1e9);
    f.evX = new Float32Array(cap).fill(NaN);
  }
  private growFam(f: Fam, need: number, g: THREE.Group) {
    if (need <= f.cap) return;
    this.allDirty = true;
    const cap = pow2(need);
    g.remove(f.near, f.far);
    f.near.dispose();
    f.far.dispose();
    f.near = this.mkInst(f.geoN, f.mat, cap, f.color, f.dynamic);
    f.far = this.mkInst(f.geoF, f.mat, cap, f.color, f.dynamic);
    f.cap = cap;
    f.lastN = new Int8Array(cap);
    f.lastF = new Int8Array(cap);
    this.sizeModelArrays(f);
    this.shadowFlags(f);
    g.add(f.near, f.far);
  }

  // ───────────── model Blender ─────────────

  private models: ModelSet | null = null;
  private modelMats: THREE.Material[] = [];
  /** hình thủ tục bản gần của 3 họ băng (giữ để quay về khi bỏ mẫu Blender) */
  private beltProc: THREE.BufferGeometry[] = [];
  /**
   * art lượt 2: băng Blender (khung chữ C, mép trùm, nắp con lăn, con lăn hồi, chân) thay bản GẦN của 3 họ băng; bản xa giữ dải phẳng.
   * Hình bọc (chung thuộc tính với ModelSet) — dispose của FactoryRender không phá dữ liệu gốc.
   */
  private setBelts(set: ModelSet | null) {
    const bg = set?.belts ?? null;
    for (let i = 0; i < 3; i++) {
      const f = this.fams[i];
      const src = bg ? [bg.s, bg.l, bg.r][i] : null;
      let next: THREE.BufferGeometry;
      if (src) {
        next = new THREE.BufferGeometry();
        for (const [name, a] of Object.entries(src.attributes)) next.setAttribute(name, a);
        next.setIndex(src.index);
        next.boundingSphere = src.boundingSphere;
      } else next = this.beltProc[i];
      if (f.geoN === next) continue;
      if (!this.beltProc.includes(f.geoN)) f.geoN.dispose();
      f.geoN = next;
      f.near.geometry = next;
    }
  }
  /**
   * Dùng bộ mẫu Blender (null = quay về hình thủ tục). Họ thiếu mẫu giữ hình thủ tục. Dựng lại toàn bộ (đèn rời chỉ còn cho họ thủ tục).
   */
  setModels(set: ModelSet | null) {
    if (set === this.models) return;
    this.models = set;
    const oldMats = this.modelMats;
    this.modelMats = [];
    for (const m of this.depthMats.values()) oldMats.push(m);
    this.depthMats.clear();
    for (let i = 0; i < FAMS.length; i++) {
      const k = FAMS[i];
      const old = this.fams[F_MACH + i];
      const md = set?.fams[k] ?? null;
      if (!md && !old.model) continue;
      // (họ A1d thiếu mẫu: hình mượn — classify chuyển bản sao sang họ cũ có mẫu, xem resolve)
      this.gMach.remove(old.near, old.far);
      old.near.dispose();
      old.far.dispose();
      old.geoN.dispose();
      old.geoF.dispose();
      let f: Fam;
      if (md) {
        // geoN / geoF riêng (chung thuộc tính đỉnh với mẫu) — aAnim theo bản sao gắn vào geoN của họ này
        const wrap = (src: THREE.BufferGeometry) => {
          const g = new THREE.BufferGeometry();
          for (const [name, a] of Object.entries(src.attributes)) g.setAttribute(name, a);
          g.setIndex(src.index);
          g.boundingSphere = src.boundingSphere;
          return g;
        };
        const mat = modelMaterial(md.parts);
        this.modelMats.push(mat);
        this.depthMats.set(md, modelDepthMaterial(md.parts));
        f = this.mkFam(wrap(md.near), wrap(md.far), mat, true, false, this.gMach, k, md);
        const id0 = MODEL_OF[k]?.[0];
        const an = id0 ? (set!.man.models[id0]?.anchors?.handAnchor as { parent?: string; pos: [number, number, number] } | undefined) : undefined;
        f.hand = handLocal(md, an);
        const anc = id0 ? set!.man.models[id0]?.anchors : undefined;
        const sm = anc?.smokeAnchor ?? anc?.dustAnchor;
        if (sm) f.fx = { at: new THREE.Vector3(...sm.pos), kind: anc?.dustAnchor ? FX_KIND.DUST : k === "dryer" ? FX_KIND.STEAM : FX_KIND.SMOKE };
      } else f = this.mkFam(geoOf(k, false), geoOf(k, true), this.machMat, false, F_MACH + i === F_PRESS || F_MACH + i === F_ASSEMBLE, this.gMach, k);
      this.fams[F_MACH + i] = f;
    }
    oldMats.forEach((m) => m.dispose());
    this.setBelts(set);
    modelFamKeys.set = new Set(this.fams.filter((f) => f.model && f.key).map((f) => f.key as string));
    modelFamKeys.rev++;
    this.setLayout(true);
  }
  get modelsOn() {
    return !!this.models;
  }

  /** huy hiệu trạng thái: quad hướng máy quay, ô decal_atlas theo bản sao (aCell), một lệnh vẽ */
  private mkBadges(): ItemBatch {
    // không chỉ mục (lô InstancedBufferGeometry chỉ chép thuộc tính đỉnh)
    const base = new THREE.PlaneGeometry(1, 1).toNonIndexed();
    const mat = new THREE.MeshBasicMaterial({ alphaTest: 0.5, toneMapped: false, color: "#ffffff" });
    // đĩa tối + vành màu trạng thái + biểu tượng (hình) ở giữa: đọc được trên nền sáng lẫn tối, không chỉ dựa vào màu
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uDecal = modelU.uDecal;
      sh.uniforms.uDecalOn = modelU.uDecalOn;
      sh.vertexShader = sh.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
attribute vec3 aOff;
attribute float aCell;
attribute vec3 aCol;
varying vec2 vQ;
varying vec2 vCell;
varying vec3 vRing;`,
        )
        .replace(
          "#include <project_vertex>",
          `// hướng máy quay: tâm theo thế giới, cạnh quad theo hệ nhìn (cỡ BADGE ô)
vec4 mvPosition = modelViewMatrix * vec4(aOff, 1.0);
mvPosition.xy += position.xy * ${BADGE_SIZE.toFixed(2)};
gl_Position = projectionMatrix * mvPosition;
vQ = position.xy;
vCell = vec2(mod(aCell, 4.0), floor(aCell / 4.0));
vRing = aCol;`,
        );
      sh.fragmentShader = sh.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
uniform sampler2D uDecal;
uniform float uDecalOn;
varying vec2 vQ;
varying vec2 vCell;
varying vec3 vRing;`,
        )
        .replace(
          "#include <map_fragment>",
          `float rr = length(vQ);
vec2 iq = vQ / 0.66 + 0.5;
vec4 ic = (uDecalOn > 0.5 && all(greaterThan(iq, vec2(0.0))) && all(lessThan(iq, vec2(1.0)))) ? texture2D(uDecal, (vCell + vec2(iq.x, 1.0 - iq.y)) * 0.25) : vec4(0.0);
vec3 bc = mix(vec3(0.09, 0.1, 0.15), ic.rgb, ic.a);
bc = mix(bc, vRing, smoothstep(0.36, 0.38, rr));
diffuseColor = vec4(bc, rr < 0.5 ? 1.0 : 0.0);`,
        );
    };
    mat.customProgramCacheKey = () => "factory-badge";
    const b: ItemBatch = { base, geo: null as unknown as THREE.InstancedBufferGeometry, mesh: new THREE.Mesh(undefined, mat), off: new Float32Array(0), col: null, cap: 0, n: 0 };
    b.mesh.frustumCulled = false;
    b.mesh.visible = false;
    b.mesh.renderOrder = 3;
    this.growItems(b, 64, true, true);
    this.gMach.add(b.mesh);
    return b;
  }
  /** quầng sáng đèn trạng thái: quad hướng máy quay, cộng sáng, đẩy về phía máy quay để không bị chính thân máy che */
  private mkHalos(): ItemBatch {
    const base = new THREE.PlaneGeometry(1, 1).toNonIndexed();
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
attribute vec3 aOff;
attribute vec3 aCol;
varying vec2 vQ;
varying vec3 vC;
void main() {
  vec4 mv = modelViewMatrix * vec4(aOff, 1.0);
  mv.xyz += normalize(-mv.xyz) * 0.32;
  mv.xy += position.xy * ${QUAD_HALO.toFixed(2)};
  gl_Position = projectionMatrix * mv;
  vQ = position.xy * 2.0;
  vC = aCol;
}`,
      fragmentShader: /* glsl */ `
varying vec2 vQ;
varying vec3 vC;
void main() {
  float r2 = dot(vQ, vQ);
  float a = exp(-r2 * 4.5) * (1.0 - smoothstep(0.7, 1.0, r2));
  gl_FragColor = vec4(vC * a, 1.0);
}`,
    });
    const b: ItemBatch = { base, geo: null as unknown as THREE.InstancedBufferGeometry, mesh: new THREE.Mesh(undefined, mat), off: new Float32Array(0), col: null, cap: 0, n: 0 };
    b.mesh.frustumCulled = false;
    b.mesh.visible = false;
    b.mesh.renderOrder = 2;
    this.growItems(b, 64, true);
    this.gMach.add(b.mesh);
    return b;
  }
  private mkItems(base: THREE.BufferGeometry, mat: THREE.Material, color: boolean): ItemBatch {
    const b: ItemBatch = { base, geo: null as unknown as THREE.InstancedBufferGeometry, mesh: new THREE.Mesh(undefined, mat), off: new Float32Array(0), col: null, cap: 0, n: 0 };
    b.mesh.frustumCulled = false;
    b.mesh.visible = false;
    this.growItems(b, 1024, color);
    this.gItems.add(b.mesh);
    return b;
  }
  private growItems(b: ItemBatch, need: number, color = !!b.col, cell = !!b.cell) {
    if (need <= b.cap) return;
    const cap = pow2(need * 1.25);
    // bộ đệm GPU của thuộc tính dùng chung (position…) được tạo lại tự động khi geometry mới vẽ lần đầu
    b.geo?.dispose();
    const g = new THREE.InstancedBufferGeometry();
    for (const [k, a] of Object.entries(b.base.attributes)) g.setAttribute(k, a);
    b.off = new Float32Array(cap * 3);
    const off = new THREE.InstancedBufferAttribute(b.off, 3);
    off.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("aOff", off);
    if (color) {
      b.col = new Float32Array(cap * 3);
      const c = new THREE.InstancedBufferAttribute(b.col, 3);
      c.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute("aCol", c);
    }
    if (cell) {
      b.cell = new Float32Array(cap);
      const c = new THREE.InstancedBufferAttribute(b.cell, 1);
      c.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute("aCell", c);
    }
    g.instanceCount = 0;
    b.geo = g;
    b.mesh.geometry = g;
    b.cap = cap;
  }

  // ───────────── bố cục ─────────────

  /** dựng lại theo bố cục hiện tại (this.src.grid); chunk có nội dung không đổi giữ nguyên ma trận */
  setLayout(force = false) {
    const t0 = performance.now();
    const W = this.src.W;
    const H = this.src.H;
    const C = Math.max(4, RCFG.chunk | 0);
    const ncx = Math.ceil(W / C);
    const ncy = Math.ceil(H / C);
    // nạp màn / đổi cỡ / dựng lại toàn bộ: không coi là "vừa đặt" (không bật, không tia)
    const relayout = force || W !== this.W || H !== this.H;
    if (force || W !== this.W || H !== this.H || C !== this.C) {
      this.W = W;
      this.H = H;
      this.C = C;
      this.ncx = ncx;
      this.ncy = ncy;
      this.chunks = [];
      for (let cy = 0; cy < ncy; cy++)
        for (let cx = 0; cx < ncx; cx++) {
          const x0 = cx * C - W / 2;
          const z0 = cy * C - H / 2;
          const x1 = Math.min(W, (cx + 1) * C) - W / 2;
          const z1 = Math.min(H, (cy + 1) * C) - H / 2;
          // biên 1,2 ô: tay gắp dài với tới ô thứ hai, món nhô ra mép chunk; y tới 2,4 (Trạm Gió Vòm cao 2,2 ô + huy hiệu)
          this.chunks.push({
            box: new THREE.Box3(new THREE.Vector3(x0 - 1.2, -0.5 - TERRAIN.max, z0 - 1.2), new THREE.Vector3(x1 + 1.2, 2.4 + TERRAIN.max, z1 + 1.2)),
            hash: -1,
            n: new Int32Array(NF),
            mat: Array.from({ length: NF }, () => new Float32Array(0)),
            col: Array.from({ length: NF }, () => null),
            ents: Array.from({ length: NF }, () => []),
            state: 0,
            touch: new Uint8Array(NF),
          });
        }
      this.cstate = new Uint8Array(this.chunks.length);
      this.allDirty = true;
    }
    // chia thực thể theo chunk + băm nội dung (thứ tự, id, loại, hướng, ô…)
    const lists: MirrorEnt[][] = this.chunks.map(() => []);
    const hash = new Int32Array(this.chunks.length).fill(-2128831035);
    const ctx = this.ctx();
    this.pipeDir.clear();
    const add = (e: MirrorEnt) => {
      const ci = Math.min(ncy - 1, (e.y / C) | 0) * ncx + Math.min(ncx - 1, (e.x / C) | 0);
      lists[ci].push(e);
      let h = hash[ci];
      h = Math.imul(h ^ (e.id + 7), 16777619);
      // ống: hình + hướng theo hàng xóm (hàng xóm đổi → chunk dựng lại); bơm: cửa lấy nước theo ô sau
      let ex = 0;
      if (e.kind === KIND.PIPE) {
        const [, d] = pipeShape((ex = pipeMask(e, ctx)));
        this.pipeDir.set(e.id, d);
      } else if (e.kind === KIND.PUMP || e.kind === KIND.SOURCE) ex = famOf(e, ctx) === "intake" || famOf(e, ctx) === "drill" ? 1 : 0;
      else if (e.kind === KIND.GATE || e.kind === KIND.VALVE) ex = e.p1 & 255;
      h = Math.imul(h ^ (e.kind | (e.dir << 4) | (e.entry << 6) | (e.p0 << 8) | (ex << 20)), 16777619);
      h = Math.imul(h ^ (e.x | (e.y << 16)), 16777619);
      if (TERRAIN.on) h = Math.imul(h ^ Math.round(cellElev(e.x, e.y) * 100 + 1000), 16777619);
      hash[ci] = h;
    };
    for (const e of this.src.grid.values()) {
      add(e);
      // nhịp cầu: các ô giữa miệng vào (p0 = 0) và miệng ra (p1 = ô đầu kia) — vẽ ở chunk của chính ô đó
      if (e.kind === KIND.BRIDGE && e.p0 === 0 && e.p1 > 0) {
        const ox = e.p1 % W;
        const oy = (e.p1 / W) | 0;
        const len = Math.abs(ox - e.x) + Math.abs(oy - e.y);
        const dx = Math.sign(ox - e.x);
        const dy = Math.sign(oy - e.y);
        const deck = Math.round(Math.max(cellElev(e.x, e.y), cellElev(ox, oy)) * 1000);
        if (dx === 0 || dy === 0) for (let j = 1; j < len && j < 8; j++) add({ ...e, kind: SPAN_KIND, x: e.x + dx * j, y: e.y + dy * j, p0: 0, p2: deck });
      }
    }
    // vệt quặng (sandbox): ô quặng trống → cụm quặng (chỉ khi có mẫu — không thì lớp sandbox vẽ đá tạm)
    const tf = ctx.tflags;
    if (tf && (this.fams[F_MACH + FAMS.indexOf("oreSand")].model || this.fams[F_MACH + FAMS.indexOf("oreShell")].model))
      for (let c = 0, n = Math.min(tf.length, W * H); c < n; c++) {
        const o = tf[c] & ORE_MASK;
        if (!o || this.src.grid.has(c)) continue;
        const h = Math.imul(c ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
        add({ id: ORE_ID0 + c, kind: ORE_KIND, dir: h & 3, x: c % W, y: (c / W) | 0, p0: o & ORE.SAND ? 0 : 1, p1: 0, locked: true, entry: h & 3, seg: -1 });
      }
    this.noteNew(relayout, ctx);
    let rebuilt = 0;
    const totals = new Int32Array(NF);
    for (let ci = 0; ci < this.chunks.length; ci++) {
      const ch = this.chunks[ci];
      const list = lists[ci];
      if (ch.hash !== hash[ci]) {
        this.buildChunk(ch, list, ctx);
        ch.hash = hash[ci];
        this.dirty.add(ci);
        rebuilt++;
      } else {
        // cùng nội dung + thứ tự: chỉ thay tham chiếu thực thể (đoạn băng có thể đã đánh số lại)
        const ents = ch.ents;
        for (let f = 0; f < NF; f++) ents[f].length = 0;
        for (const e of list) this.classify(e, ents, ctx);
      }
      for (let f = 0; f < NF; f++) totals[f] += ch.n[f];
    }
    for (let f = 0; f < NF; f++) this.growFam(this.fams[f], totals[f], f < F_MACH ? this.gBelts : this.gMach);
    this.info.layoutMs = +(performance.now() - t0).toFixed(2);
    this.info.rebuiltChunks = rebuilt;
    this.info.chunks = this.chunks.length;
    // màu lớp Quan sát đọc e.seg (đoạn đánh số lại sau mỗi bố cục) → tô lại; lớp tắt: chunk mới dựng đã trắng
    if (this.overlay || this.pulse) this.setColors(this.overlay, this.overlay);
  }

  private ctx(): FamCtx {
    const L = this.src.layout;
    return { grid: this.src.grid, W: this.src.W, H: this.src.H, land: L?.land ?? null, tflags: L?.tflags ?? null };
  }
  /** họ A1d chưa có mẫu → họ cũ có mẫu (mượn như B3), để không tụt về hình thủ tục khi CDN chưa có GLB mới */
  private resolve(k: RFamKey): RFamKey {
    const b = BORROW[k as FamKey2];
    if (!b || this.fams[F_MACH + FAMS.indexOf(k)].model) return k;
    return this.fams[F_MACH + FAMS.indexOf(b)].model ? b : k;
  }

  private classify(e: MirrorEnt, ents: MirrorEnt[][], ctx: FamCtx = this.ctx()) {
    if (e.kind === KIND.BELT) {
      const turn = (e.dir - e.entry + 4) & 3;
      ents[F_BELT + (turn === 3 ? 1 : turn === 1 ? 2 : 0)].push(e);
      return;
    }
    const k0 = famOf(e, ctx);
    if (!k0) return;
    const k = this.resolve(k0);
    const fi = F_MACH + FAMS.indexOf(k);
    ents[fi].push(e);
    // đèn rời chỉ cho họ còn hình thủ tục (mẫu Blender có đèn glow của chính nó)
    if ((e.kind === KIND.SOURCE || e.kind === KIND.MACHINE) && !this.fams[fi].model) ents[F_LAMP].push(e);
  }

  private buildChunk(ch: Chunk, list: MirrorEnt[], ctx: FamCtx = this.ctx()) {
    const ents = ch.ents;
    for (let f = 0; f < NF; f++) ents[f].length = 0;
    for (const e of list) this.classify(e, ents, ctx);
    const hw = this.W / 2;
    const hh = this.H / 2;
    for (let f = 0; f < NF; f++) {
      const es = ents[f];
      const n = es.length;
      if (n || ch.n[f]) ch.touch[f] = 1;
      ch.n[f] = n;
      if (ch.mat[f].length < n * 16) ch.mat[f] = new Float32Array(n * 16);
      if (this.fams[f].color) {
        if (!ch.col[f] || ch.col[f]!.length < n * 3) ch.col[f] = new Float32Array(n * 3);
        ch.col[f]!.fill(1, 0, n * 3);
      }
      const arr = ch.mat[f];
      for (let i = 0; i < n; i++) {
        const e = es[i];
        // cao độ địa hình (bậc Eo Bậc Đá): nhịp cầu theo mặt cầu, còn lại theo ô
        const ey = e.kind === SPAN_KIND ? (e.p2 ?? 0) / 1000 : cellElev(e.x, e.y);
        if (f === F_LAMP) {
          const y = e.kind === KIND.SOURCE ? (e.p0 === ITEM.SAND ? 1.2 : 1.05) : e.p0 === 1 ? 0.86 : 1.0;
          tmpM.makeTranslation(e.x + 0.5 - hw, y + ey, e.y + 0.5 - hh);
        } else {
          // ống: hướng theo mặt nạ hàng xóm; bể: luôn khe kính về phía máy quay (Nam)
          const yaw = f < F_MACH ? yawOf(f === F_BELT ? e.dir : e.entry) : e.kind === KIND.PIPE ? yawOf(this.pipeDir.get(e.id) ?? 0) : e.kind === KIND.TANK ? 0 : yawEnt(e);
          tmpQ.setFromAxisAngle(Y, yaw);
          tmpP.set(e.x + 0.5 - hw, ey, e.y + 0.5 - hh);
          tmpM.compose(tmpP, tmpQ, tmpS);
        }
        tmpM.toArray(arr, i * 16);
      }
    }
  }

  /**
   * Nhịp sáng chạy dọc băng khi đoạn băng ĐANG CÓ HÀNG CHẠY (lượt "Sống động"): cờ mã hoá vào instanceColor.r (+2) — shader băng
   * (factoryGeo.beltMaterial) giải mã ở vertex rồi trả màu gốc → 0 thuộc tính / lệnh vẽ mới. false = tắt (móc so sánh).
   */
  pulse = true;
  /** màu băng theo lớp Quan sát (xanh chạy · đỏ dồn · xám rỗng); tắt = trắng. Kèm cờ nhịp sáng (đoạn đang chạy) */
  setColors(overlay: boolean, force = false) {
    if (!force && !overlay && !this.overlay && !this.pulse && !this.pulseWas) return;
    this.overlay = overlay;
    this.pulseWas = this.pulse;
    const segs = this.src.stats?.segs;
    for (let ci = 0; ci < this.chunks.length; ci++) {
      const ch = this.chunks[ci];
      let any = false;
      for (let f = F_BELT; f < F_MACH; f++) {
        const col = ch.col[f];
        const es = ch.ents[f];
        if (!col || !es.length) continue;
        let changed = false;
        for (let i = 0; i < es.length; i++) {
          const e = es[i];
          let r = 1;
          let g = 1;
          let b = 1;
          const flow = segs && e.seg >= 0 && e.seg * 3 + 1 < segs.length ? segs[e.seg * 3 + 1] : 0;
          if (overlay) {
            const c = FLOW_COL[flow];
            if (c && segs) {
              r = c.r;
              g = c.g;
              b = c.b;
            }
          }
          if (this.pulse && flow === 1) r += 2;
          if (col[i * 3] !== r || col[i * 3 + 1] !== g || col[i * 3 + 2] !== b) {
            col[i * 3] = r;
            col[i * 3 + 1] = g;
            col[i * 3 + 2] = b;
            changed = true;
          }
        }
        if (changed || force) {
          any = true;
          ch.touch[f] = 1;
        }
      }
      if (any) this.dirty.add(ci);
    }
  }
  private pulseWas = true;

  // ───────────── mỗi khung ─────────────

  /** cssH: chiều cao khung vẽ (px CSS) — LOD theo cỡ nhìn thấy (px CSS); dpr chỉ dùng cho ngưỡng bỏ món (< 1 px thiết bị) */
  update(camera: THREE.PerspectiveCamera, cssH: number, t: number, calm: boolean, dpr = 1) {
    this.jp.t = this.jpStar.t = this.glyphs.t = t;
    this.cull(camera, cssH, dpr);
    if (this.allDirty || this.dirty.size) this.compact();
    this.animate(t, calm);
    this.animateModels(t, calm);
    this.items();
    this.popBorn(t, calm);
    this.applyKicks(t, calm);
    this.drawSparks(t, calm);
    this.tickSinks(t, calm);
    this.warn.commit(t, calm);
    this.info.warns = this.warn.n;
    this.jp.update(t);
    this.jpStar.update(t);
    this.glyphs.update(t);
    this.lastT = t;
  }

  private cull(camera: THREE.PerspectiveCamera, cssH: number, dpr: number) {
    camera.updateMatrixWorld();
    this.proj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.proj);
    const k = cssH / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    const cp = camera.position;
    const mid = (RCFG.near + RCFG.far) / 2;
    let vis = 0;
    let near = 0;
    for (let ci = 0; ci < this.chunks.length; ci++) {
      const ch = this.chunks[ci];
      let st = 0;
      // trạng thái cho món: 3 = xa tới mức món < 1 px (bỏ món, công trình vẫn vẽ bản xa)
      let sItem = 0;
      if (!RCFG.cull || this.frustum.intersectsBox(ch.box)) {
        if (!RCFG.lod) st = sItem = 1;
        else {
          const px = k / Math.max(0.1, ch.box.distanceToPoint(cp));
          st = ch.state === 1 ? (px < RCFG.far ? 2 : 1) : ch.state === 2 ? (px > RCFG.near ? 1 : 2) : px >= mid ? 1 : 2;
          sItem = st === 2 && px * dpr < RCFG.dots ? 3 : st;
        }
      }
      if (st !== ch.state) {
        ch.state = st;
        for (let f = 0; f < NF; f++) if (ch.n[f]) ch.touch[f] = 1;
        this.dirty.add(ci);
      }
      this.cstate[ci] = sItem;
      if (st) vis++;
      if (st === 1) near++;
    }
    this.info.visChunks = vis;
    this.info.nearChunks = near;
    this.info.farChunks = vis - near;
  }

  /** chép ma trận / màu của chunk nhìn thấy vào đầu bộ đệm bản gần / bản xa (chỉ họ có bản sao trong chunk vừa đổi) */
  private compact() {
    const t0 = performance.now();
    const all = this.allDirty;
    let nTot = 0;
    let fTot = 0;
    for (let f = 0; f < NF; f++) {
      const fam = this.fams[f];
      let touched = all;
      if (!touched) for (const ci of this.dirty) if (this.chunks[ci].touch[f]) touched = true;
      if (!touched) {
        nTot += fam.near.count;
        fTot += fam.far.count;
        continue;
      }
      const nm = fam.near.instanceMatrix.array as Float32Array;
      const fm = fam.far.instanceMatrix.array as Float32Array;
      const nc = fam.near.instanceColor?.array as Float32Array | undefined;
      const fc = fam.far.instanceColor?.array as Float32Array | undefined;
      fam.nearEnts.length = 0;
      fam.farEnts.length = 0;
      let a = 0;
      let b = 0;
      for (const ch of this.chunks) {
        const n = ch.n[f];
        if (!n || !ch.state) continue;
        const src = ch.mat[f].subarray(0, n * 16);
        const col = ch.col[f];
        if (ch.state === 1) {
          nm.set(src, a * 16);
          if (nc && col) nc.set(col.subarray(0, n * 3), a * 3);
          for (let i = 0; i < n; i++) fam.nearEnts.push(ch.ents[f][i]);
          a += n;
        } else {
          fm.set(src, b * 16);
          if (fc && col) fc.set(col.subarray(0, n * 3), b * 3);
          for (let i = 0; i < n; i++) fam.farEnts.push(ch.ents[f][i]);
          b += n;
        }
      }
      // đèn: bản xa to hơn
      if (f === F_LAMP) for (let i = 0; i < b; i++) fm[i * 16] = fm[i * 16 + 5] = fm[i * 16 + 10] = LAMP_FAR_SCALE;
      this.commit(fam.near, a, true);
      this.commit(fam.far, b, true);
      fam.lastN.fill(-1);
      fam.lastF.fill(-1);
      if (fam.model) {
        // thứ tự bản sao gần đổi → tính lại kênh / tiến độ / sự kiện từ đầu
        fam.pPrev.fill(-1);
        fam.pCur.fill(-1);
        fam.evT.fill(-1e9);
        fam.evX.fill(NaN);
      }
      nTot += a;
      fTot += b;
    }
    for (const ci of this.dirty) this.chunks[ci].touch.fill(0);
    if (all) for (const ch of this.chunks) ch.touch.fill(0);
    this.dirty.clear();
    this.allDirty = false;
    this.info.compactMs = +(performance.now() - t0).toFixed(2);
    this.info.compacts++;
    this.info.near = nTot;
    this.info.far = fTot;
  }

  private commit(m: THREE.InstancedMesh, n: number, color: boolean) {
    m.count = n;
    m.visible = n > 0;
    if (!n) return;
    m.instanceMatrix.clearUpdateRanges();
    m.instanceMatrix.addUpdateRange(0, n * 16);
    m.instanceMatrix.needsUpdate = true;
    if (color && m.instanceColor) {
      m.instanceColor.clearUpdateRanges();
      m.instanceColor.addUpdateRange(0, n * 3);
      m.instanceColor.needsUpdate = true;
    }
  }

  /** máy nhún (bản gần) + đèn trạng thái (gần + xa) */
  private animate(t: number, calm: boolean) {
    const f = this.src.frame;
    const ix = this.src.entIx;
    if (f) {
      for (const k of [F_PRESS, F_ASSEMBLE]) {
        const fam = this.fams[k];
        const es = fam.nearEnts;
        if (!es.length || fam.model) continue;
        const arr = fam.near.instanceMatrix.array as Float32Array;
        const w = k === F_PRESS ? 11 : 7;
        let dirty = false;
        for (let i = 0; i < es.length; i++) {
          const e = es[i];
          const j = ix.get(e.id);
          const working = j !== undefined && f.ents[j + 1] === 1;
          const sy = working && !calm ? 1 + 0.045 * Math.sin(t * w + e.id) : 1;
          if (arr[i * 16 + 5] !== sy) {
            arr[i * 16 + 5] = sy;
            dirty = true;
          }
        }
        if (dirty) this.commit(fam.near, es.length, false);
      }
    }
    const lamp = this.fams[F_LAMP];
    const pulse = calm ? 1 : 0.75 + 0.25 * Math.sin(t * 8);
    for (const [m, es, last, s0] of [
      [lamp.near, lamp.nearEnts, lamp.lastN, 1],
      [lamp.far, lamp.farEnts, lamp.lastF, LAMP_FAR_SCALE],
    ] as const) {
      if (!es.length) continue;
      const arr = m.instanceMatrix.array as Float32Array;
      const col = m.instanceColor!.array as Float32Array;
      let dirty = false;
      for (let i = 0; i < es.length; i++) {
        const j = f ? ix.get(es[i].id) : undefined;
        const st = j !== undefined && f ? f.ents[j + 1] : 0;
        // chỉ ghi khi đổi trạng thái, hoặc đang nhấp nháy (đầu ra đầy)
        if (st === last[i] && st !== 2) continue;
        last[i] = st;
        const s = (st === 2 ? 1.25 : 1) * s0;
        arr[i * 16] = arr[i * 16 + 5] = arr[i * 16 + 10] = s;
        tmpC.copy(LAMP_COL[st] ?? LAMP_COL[0]).multiplyScalar(1.6 * (st === 2 ? pulse : 1));
        col[i * 3] = tmpC.r;
        col[i * 3 + 1] = tmpC.g;
        col[i * 3 + 2] = tmpC.b;
        dirty = true;
      }
      if (dirty) this.commit(m, es.length, true);
    }
  }

  /**
   * Họ có mẫu Blender: màu đèn (gần + xa; chỉ ghi khi đổi trạng thái hoặc đang nhấp nháy), kênh animation + huy hiệu (CHỈ chunk gần).
   * Kênh của bản sao chỉ tính lại khi trạng thái đổi hoặc tư thế của trạng thái đó động (theo tiến độ / quay) → máy rảnh không tốn gì.
   */
  private animateModels(t: number, calm: boolean) {
    const f = this.src.frame;
    const ix = this.src.entIx;
    const fresh = f !== this.lastFrame;
    this.lastFrame = f;
    const a = f && f.speed <= 2 ? Math.min(1, Math.max(0, (performance.now() - this.src.frameAt) / this.src.tickDur)) : 1;
    const blink = calm ? 1 : blinkK(t);
    const bd = this.badge;
    bd.n = 0;
    const hl = this.halo;
    hl.n = 0;
    // sức chứa huy hiệu đủ cho mọi bản sao gần (tăng giữa chừng sẽ mất dữ liệu đã ghi)
    let nearTot = 0;
    let fxTot = 0;
    for (let fi = F_MACH; fi < F_LAMP; fi++)
      if (this.fams[fi].model) {
        nearTot += this.fams[fi].nearEnts.length;
        if (this.fams[fi].fx) fxTot += this.fams[fi].nearEnts.length;
      }
    this.growItems(bd, nearTot);
    this.growItems(hl, nearTot);
    const pf = this.puffs;
    pf.n = 0;
    this.warn.n = 0;
    const slow = !!f && f.speed <= 2;
    if (!calm) this.growFx(pf, fxTot * FX_PER);
    this.indexRs3();
    for (let fi = F_MACH; fi < F_LAMP; fi++) {
      const fam = this.fams[fi];
      const md = fam.model;
      if (!md) continue;
      if (fam.key && RS3_FAMS.has(fam.key)) {
        this.animateRs3(fam, md, t, calm);
        continue;
      }
      for (let pass = 0; pass < 2; pass++) {
        const isNear = pass === 0;
        const mesh = isNear ? fam.near : fam.far;
        const es = isNear ? fam.nearEnts : fam.farEnts;
        const last = isNear ? fam.lastN : fam.lastF;
        if (!es.length || !mesh.instanceColor) continue;
        const col = mesh.instanceColor.array as Float32Array;
        const mat = mesh.instanceMatrix.array as Float32Array;
        const an = isNear && md.slots.length && fam.anim ? (fam.anim.array as Float32Array) : null;
        let cDirty = false;
        let aDirty = false;
        for (let i = 0; i < es.length; i++) {
          const e = es[i];
          const k = e.kind;
          const live = k === KIND.SOURCE || k === KIND.MACHINE || k === KIND.SPLIT || k === KIND.INSERTER || (isNear && (k === KIND.CHEST || k === KIND.SINK));
          // công trình không có trạng thái trong khung (cột, hầm, cầu, nguồn điện…): đèn trung tính, chỉ ghi một lần
          if (!live && last[i] === SC.NEUTRAL && !an) continue;
          let st = 0;
          let p = 0;
          let x = 0;
          if (live && f) {
            const j = ix.get(e.id);
            if (j !== undefined) {
              st = f.ents[j + 1];
              p = f.ents[j + 2];
              x = f.ents[j + 3];
            }
          }
          let code = statusCode(k, st, p);
          let pose = SC_POSE[code];
          let pu = -1;
          if (k === KIND.SINK && isNear) {
            // bến: số món đã nhận tăng → một lần "nhận hàng" (đèn xanh, cờ kéo lên, lưỡi quét)
            if (!Number.isNaN(fam.evX[i]) && x > fam.evX[i]) fam.evT[i] = t;
            fam.evX[i] = x;
            const u = (t - fam.evT[i]) / SINK_EVENT_S;
            if (u >= 0 && u < 1) {
              code = SC.WORK;
              pose = "working";
              pu = u;
            }
          } else if (k === KIND.CHEST) pose = "idle"; // cửa xả của kho không có nhịp riêng; thước đầy = tiến độ (tỉ lệ đầy)
          const prev = last[i];
          if (code !== prev || code === SC.BLOCK) {
            tmpC.copy(SC_COL[code]).multiplyScalar(code === SC.BLOCK ? blink : 1);
            col[i * 3] = tmpC.r;
            col[i * 3 + 1] = tmpC.g;
            col[i * 3 + 2] = tmpC.b;
            last[i] = code;
            cDirty = true;
          }
          // Lượt Vui: vòng cảnh báo trên mặt đất — máy / nguồn TẮC đầu ra (đỏ, đập 1 Hz), máy ĐÓI liên tục ≥ WARN_STARVE_S (hổ phách)
          if (live && (k === KIND.MACHINE || k === KIND.SOURCE)) {
            let warn = -1;
            if (code === SC.BLOCK) warn = 0;
            else if (code === SC.STARVE && k === KIND.MACHINE) {
              const s0 = this.starveSince.get(e.id);
              if (s0 === undefined) this.starveSince.set(e.id, t);
              else if (t - s0 > WARN_STARVE_S) warn = 1;
            }
            if (code !== SC.STARVE) this.starveSince.delete(e.id);
            if (warn >= 0) {
              const m = i * 16;
              this.warn.push(mat[m + 12], mat[m + 13] + 0.04, mat[m + 14], warn === 0, (e.id * 0.37) % 1, warn === 0 ? 1.9 : 1.6, warn === 0 ? 1 : 0.6);
            }
          }
          if (!isNear) continue;
          // Lượt Vui: máy ra món (tiến độ vòng về 0 ở khung mới) → tia lửa ở cổng ra + "dập" + tiếng (tốc độ thường)
          if (k === KIND.MACHINE && fresh) {
            const lp = this.lastP.get(e.id);
            this.lastP.set(e.id, p);
            if (lp !== undefined && p < lp - 0.3 && slow && !calm) this.onCraft(fam, i, mat, e.id, t);
          }
          // A1d: khói / hơi / bụi khi máy đang chạy (giảm chuyển động → không)
          if (fam.fx && code === SC.WORK && !calm && pf.n < pf.cap) {
            const a2 = fam.fx.at;
            const m = i * 16;
            const wx = mat[m] * a2.x + mat[m + 4] * a2.y + mat[m + 8] * a2.z + mat[m + 12];
            const wy = mat[m + 1] * a2.x + mat[m + 5] * a2.y + mat[m + 9] * a2.z + mat[m + 13];
            const wz = mat[m + 2] * a2.x + mat[m + 6] * a2.y + mat[m + 10] * a2.z + mat[m + 14];
            for (let q = 0; q < FX_PER && pf.n < pf.cap; q++) {
              const o = pf.n++;
              pf.off[o * 3] = wx;
              pf.off[o * 3 + 1] = wy;
              pf.off[o * 3 + 2] = wz;
              pf.par![o * 4] = (q + ((e.id * 0.6180339) % 1)) / FX_PER;
              pf.par![o * 4 + 1] = fam.fx.kind;
              pf.par![o * 4 + 2] = 1;
              pf.par![o * 4 + 3] = (e.id % 7) / 7;
            }
          }
          const hk = HALO_K[code] ?? 0;
          if (hk > 0 && fam.lamp) {
            const o = hl.n++ * 3;
            const lp = fam.lamp;
            const m = i * 16;
            hl.off[o] = mat[m] * lp.x + mat[m + 4] * lp.y + mat[m + 8] * lp.z + mat[m + 12];
            hl.off[o + 1] = mat[m + 1] * lp.x + mat[m + 5] * lp.y + mat[m + 9] * lp.z + mat[m + 13];
            hl.off[o + 2] = mat[m + 2] * lp.x + mat[m + 6] * lp.y + mat[m + 10] * lp.z + mat[m + 14];
            const rc = SC_COL[code];
            const k = hk * (code === SC.BLOCK ? blink : 1);
            hl.col![o] = rc.r * k;
            hl.col![o + 1] = rc.g * k;
            hl.col![o + 2] = rc.b * k;
          }
          const badge = SC_BADGE[code];
          if (badge >= 0) {
            const o = bd.n++ * 3;
            bd.off[o] = mat[i * 16 + 12];
            bd.off[o + 1] = md.top + 0.3 + mat[i * 16 + 13];
            bd.off[o + 2] = mat[i * 16 + 14];
            bd.cell![bd.n - 1] = badge;
            const rc = SC_COL[code];
            bd.col![o] = rc.r;
            bd.col![o + 1] = rc.g;
            bd.col![o + 2] = rc.b;
          }
          if (!an) continue;
          // tiến độ nội suy giữa hai khung (vòng lại 1 → 0 thì nhảy thẳng)
          if (fresh || fam.pCur[i] < 0) {
            fam.pPrev[i] = fam.pCur[i] < 0 ? p : fam.pCur[i];
            fam.pCur[i] = p;
          }
          const p0 = fam.pPrev[i];
          const p1 = fam.pCur[i];
          const pi = pu >= 0 ? pu : p1 < p0 - 0.3 ? p1 : p0 + (p1 - p0) * a;
          let dyn = code !== prev;
          if (!dyn) for (const s of md.slots) if (poseDynamic(s, pose, calm)) dyn = true;
          if (!dyn) continue;
          const lane = k === KIND.SPLIT ? laneOf(e) : undefined;
          for (let sI = 0; sI < md.slots.length; sI++) {
            const s = md.slots[sI];
            let v = poseValue(s, pose, pi, t, calm, lane);
            if (v === null) {
              if (prev !== -1) continue;
              v = s.rest;
            }
            if (an[i * 4 + sI] !== v) {
              an[i * 4 + sI] = v;
              aDirty = true;
            }
          }
        }
        if (cDirty) {
          mesh.instanceColor.clearUpdateRanges();
          mesh.instanceColor.addUpdateRange(0, es.length * 3);
          mesh.instanceColor.needsUpdate = true;
        }
        if (aDirty && fam.anim) {
          fam.anim.clearUpdateRanges();
          fam.anim.addUpdateRange(0, es.length * 4);
          fam.anim.needsUpdate = true;
        }
      }
    }
    bd.geo.instanceCount = bd.n;
    bd.mesh.visible = bd.n > 0;
    if (bd.n) {
      for (const [name, sz] of [
        ["aOff", 3],
        ["aCell", 1],
        ["aCol", 3],
      ] as const) {
        const at = bd.geo.getAttribute(name) as THREE.InstancedBufferAttribute;
        at.clearUpdateRanges();
        at.addUpdateRange(0, bd.n * sz);
        at.needsUpdate = true;
      }
    }
    this.info.badges = bd.n;
    hl.geo.instanceCount = hl.n;
    hl.mesh.visible = hl.n > 0;
    if (hl.n)
      for (const name of ["aOff", "aCol"]) {
        const at = hl.geo.getAttribute(name) as THREE.InstancedBufferAttribute;
        at.clearUpdateRanges();
        at.addUpdateRange(0, hl.n * 3);
        at.needsUpdate = true;
      }
    this.info.halos = hl.n;
    this.commitFx(pf, t);
  }

  // ───────────── A1d: lưu chất / mạch (trạng thái từ stats.rs3) ─────────────

  /** id → vị trí trong stats.rs3.ent (dựng lại khi có số liệu mới, ~4 lần / s) */
  private indexRs3() {
    const r = this.src.stats?.rs3;
    if (r === this.rs3Of) return;
    this.rs3Of = r;
    this.rs3Map.clear();
    if (r) for (let i = 0; i < r.ent.length; i += 4) this.rs3Map.set(r.ent[i], i + 1);
  }

  /**
   * Họ lưu chất / mạch: màu đèn / dải chỉ thị (gần + xa) và kênh (gần) theo số liệu Worker:
   *  • ống / bể [V, Σ, lưu chất]: màu lưu chất × độ sáng theo mức, cột trong bể dâng / hạ mềm;
   *  • bơm / van [đã chuyển, điều khiển]: chạy = piston + bánh đà / vô lăng mở; mạch tắt = đỏ; kim van theo ngưỡng p1;
   *  • cảm biến / cổng [mức ra, trạng thái]: 1 = hồng sáng + cờ giơ; trống cổng quay tới mặt phép (p0).
   * Không nhấp nháy (màu đổi theo số liệu, đèn đứng).
   */
  private animateRs3(fam: Fam, md: FactoryModel, t: number, calm: boolean) {
    const r = this.src.stats?.rs3?.ent;
    const dt = Math.min(0.1, Math.max(0, t - this.lastT));
    const k = calm ? 1 : 1 - Math.exp(-dt * 5);
    for (let pass = 0; pass < 2; pass++) {
      const isNear = pass === 0;
      const mesh = isNear ? fam.near : fam.far;
      const es = isNear ? fam.nearEnts : fam.farEnts;
      if (!es.length || !mesh.instanceColor) continue;
      const col = mesh.instanceColor.array as Float32Array;
      const an = isNear && md.slots.length && fam.anim ? (fam.anim.array as Float32Array) : null;
      let cDirty = false;
      let aDirty = false;
      for (let i = 0; i < es.length; i++) {
        const e = es[i];
        const j = this.rs3Map.get(e.id);
        const a = r && j !== undefined ? r[j] : 0;
        const b = r && j !== undefined ? r[j + 1] : 0;
        const c = r && j !== undefined ? r[j + 2] : 0;
        let level = 0;
        let pose: StateName = "idle";
        let p = 0;
        if (e.kind === KIND.PIPE || e.kind === KIND.TANK) {
          level = b > 0 ? Math.min(1, a / b) : 0;
          const fc = FLUID_C[c];
          if (a > 0 && fc) tmpC.copy(fc).multiplyScalar(0.35 + 0.95 * level);
          else tmpC.copy(DIM);
          p = level;
        } else if (e.kind === KIND.PUMP || e.kind === KIND.VALVE) {
          const off = j !== undefined && b === 0;
          const run = !off && a > 0;
          pose = off ? "blocked" : run ? "working" : "idle";
          tmpC.copy(SC_COL[off ? SC.BLOCK : run ? SC.WORK : SC.IDLE]).multiplyScalar(run || off ? 1 : 0.6);
          p = (t * 1.2 + e.id * 0.137) % 1;
        } else {
          const on = a > 0;
          pose = on ? "working" : "idle";
          tmpC.copy(on ? SIG_ON : DIM).multiplyScalar(on ? 1.3 : 1);
        }
        if (col[i * 3] !== tmpC.r || col[i * 3 + 1] !== tmpC.g || col[i * 3 + 2] !== tmpC.b) {
          col[i * 3] = tmpC.r;
          col[i * 3 + 1] = tmpC.g;
          col[i * 3 + 2] = tmpC.b;
          cDirty = true;
        }
        if (!an) continue;
        for (let sI = 0; sI < md.slots.length; sI++) {
          const s = md.slots[sI];
          let v: number | null;
          let smooth = false;
          if (s.name === "drum") v = ((e.p0 | 0) % 6) * (Math.PI / 3);
          else if (s.name === "needle") v = -Math.PI * (1 - Math.min(100, Math.max(0, e.p1)) / 100);
          else if (s.name === "level") {
            v = s.ch.range[0] + (s.ch.range[1] - s.ch.range[0]) * level;
            smooth = true;
          } else if (s.name === "wheel" || s.name === "flag") {
            v = poseValue(s, pose, p, t, calm);
            smooth = true;
          } else v = poseValue(s, pose, p, t, calm);
          const o = i * 4 + sI;
          if (v === null) {
            if (Number.isNaN(an[o]) || fam.pCur[i] < 0) v = s.rest;
            else continue;
          }
          const nv = smooth && fam.pCur[i] >= 0 ? an[o] + (v - an[o]) * k : v;
          if (an[o] !== nv) {
            an[o] = nv;
            aDirty = true;
          }
        }
        fam.pCur[i] = 1;
      }
      if (cDirty) {
        mesh.instanceColor.clearUpdateRanges();
        mesh.instanceColor.addUpdateRange(0, es.length * 3);
        mesh.instanceColor.needsUpdate = true;
      }
      if (aDirty && fam.anim) {
        fam.anim.clearUpdateRanges();
        fam.anim.addUpdateRange(0, es.length * 4);
        fam.anim.needsUpdate = true;
      }
    }
  }

  // ───────────── A1d: phản hồi khi đặt (bật nhẹ) + tia nối + khói ─────────────

  /** công trình mới so với bố cục trước (người chơi đặt): ≤ 6 cái mỗi lần, không tính lúc nạp màn */
  private noteNew(reset: boolean, ctx: FamCtx) {
    const ids = new Set<number>();
    for (const e of this.src.grid.values()) ids.add(e.id);
    const prev = this.seenIds;
    this.seenIds = ids;
    if (reset || !prev || !prev.size) return;
    const fresh: MirrorEnt[] = [];
    for (const e of this.src.grid.values()) if (!prev.has(e.id)) fresh.push(e);
    if (!fresh.length || fresh.length > 6) return;
    for (const e of fresh) {
      this.born.set(e.id, { t: -1, orig: null });
      const pts = connectPath(e, ctx);
      if (pts) this.newPulses.push(pts);
    }
  }

  /** "bật nhẹ" của công trình vừa đặt: co 0,85 → vượt 1,06 → 1 trong 0,4 s (chỉ bản gần; giảm chuyển động → không) */
  private popBorn(t: number, calm: boolean) {
    if (!this.born.size) return;
    for (const b of this.born.values()) if (b.t < 0) b.t = t;
    for (const fam of this.fams) {
      const es = fam.nearEnts;
      if (!es.length) continue;
      const arr = fam.near.instanceMatrix.array as Float32Array;
      let dirty = false;
      for (let i = 0; i < es.length; i++) {
        const b = this.born.get(es[i].id);
        if (!b) continue;
        const u = calm ? 1 : (t - b.t) / 0.4;
        const m = i * 16;
        if (!b.orig) b.orig = arr.slice(m, m + 16);
        const s = popScale(u);
        for (let q = 0; q < 16; q++) arr[m + q] = q < 11 && q % 4 !== 3 ? b.orig[q] * s : b.orig[q];
        dirty = true;
        if (u >= 1) this.born.delete(es[i].id);
      }
      if (dirty) this.commit(fam.near, es.length, false);
    }
    // id không còn trong bản gần (xa / khuất): bỏ sau 1 s
    for (const [id, b] of this.born) if (b.t >= 0 && t - b.t > 1) this.born.delete(id);
  }

  // ───────────── Lượt Vui: phản hồi sản xuất ─────────────

  /** máy vừa ra món: tia lửa bắn từ cổng ra (màu chức năng của máy) + "dập" thân máy + tiếng cạch (giới hạn nhịp) */
  private onCraft(fam: Fam, i: number, mat: Float32Array, id: number, t: number) {
    this.info.crafts++;
    const m = i * 16;
    // cổng ra của mẫu: (0,52; 0,4; 0) theo hướng máy (+x cục bộ)
    const lx = 0.52;
    const ly = 0.4;
    const x = mat[m] * lx + mat[m + 4] * ly + mat[m + 12];
    const y = mat[m + 1] * lx + mat[m + 5] * ly + mat[m + 13];
    const z = mat[m + 2] * lx + mat[m + 6] * ly + mat[m + 14];
    // hướng ra (cột x của ma trận, chuẩn hoá)
    const ox = mat[m];
    const oz = mat[m + 2];
    const ol = Math.hypot(ox, oz) || 1;
    const key = fam.key ?? "press";
    const col = CRAFT_COL[key] ?? CRAFT_COL.press;
    // art lượt 2: ít hạt hơn nhưng TO + vệt kéo theo vận tốc (shader), cỡ bù khoảng cách máy quay → đọc được ở góc xây mặc định
    // (máy 25–40 px); một chớp tròn ngắn + vòng sóng mỏng sát cổng ra cho "nhịp" máy — không loé toàn khung (≤ 4 lần / s / máy)
    const n = this.quality === "low" ? 4 : 7;
    for (let q = 0; q < n; q++) {
      const a = (q / n) * Math.PI * 2 + id;
      const sp = 0.7 + ((q * 0.618 + id * 0.31) % 1) * 0.8;
      this.jp.spawn(JK.SPARK, x, y, z, (ox / ol) * 1.25 + Math.cos(a) * sp * 0.55, 1.6 + sp * 0.9, (oz / ol) * 1.25 + Math.sin(a) * sp * 0.55, 0.5 + (q % 3) * 0.06, 0.14, col);
    }
    this.jp.spawn(JK.GLOW, x, y, z, 0, 0, 0, 0.26, 0.85, col);
    this.jp.spawn(JK.RING, x + (ox / ol) * 0.06, y - 0.28, z + (oz / ol) * 0.06, 0, 0, 0, 0.38, 0.9, col);
    if (!this.kicks.has(id) && !this.born.has(id)) this.kicks.set(id, { t, orig: null });
    if (t - this.lastSound > 0.2) {
      this.lastSound = t;
      craftThunk(key === "press" ? 0 : key === "assemble" ? 1 : key === "fuser" ? 2 : key === "crack" ? 3 : 4, 0.8);
    }
  }

  /** "dập" của máy ra món (bản gần): nén dọc rồi bật lại — ghi đè ma trận từ bản gốc như popBorn */
  private applyKicks(t: number, calm: boolean) {
    if (!this.kicks.size) return;
    for (const fam of this.fams) {
      const es = fam.nearEnts;
      if (!es.length || !fam.model) continue;
      const arr = fam.near.instanceMatrix.array as Float32Array;
      let dirty = false;
      for (let i = 0; i < es.length; i++) {
        const k = this.kicks.get(es[i].id);
        if (!k) continue;
        const u = calm ? 1 : (t - k.t) / KICK_S;
        const m = i * 16;
        if (!k.orig) k.orig = arr.slice(m, m + 16);
        const [sxz, sy] = kickScale(u);
        for (let q = 0; q < 3; q++) {
          arr[m + q] = k.orig[q] * sxz;
          arr[m + 4 + q] = k.orig[4 + q] * sy;
          arr[m + 8 + q] = k.orig[8 + q] * sxz;
        }
        dirty = true;
        if (u >= 1) this.kicks.delete(es[i].id);
      }
      if (dirty) this.commit(fam.near, es.length, false);
    }
    for (const [id, k] of this.kicks) if (t - k.t > KICK_S * 2) this.kicks.delete(id);
  }

  /** màn mới / nạp lại: quên bến đã "thông", bộ đếm máy / bến */
  resetSession() {
    this.online.clear();
    this.sinkSeen.clear();
    this.sinkAcc.clear();
    this.sinkEnt.clear();
    this.lastP.clear();
    this.starveSince.clear();
  }

  /** móc dev: cho "mạch thông" phát lại ở món kế tiếp */
  forgetOnline() {
    this.online.clear();
  }

  /** toạ độ thế giới tâm ô (x, y) ở độ cao h trên mặt ô */
  cellPos(x: number, y: number, h: number): [number, number, number] {
    return [x + 0.5 - this.src.W / 2, cellElev(x, y) + h, y + 0.5 - this.src.H / 2];
  }

  /**
   * Bến (mọi bến, kể cả xa / khuất): món mới tới → dồn rồi hiện "+N" + hạt hút vào (≤ 2 lần / s / bến); món ĐẦU TIÊN trong lượt
   * chơi màn này → "mạch thông" (đốm sáng chạy từ nguồn dọc cả tuyến về bến + hợp âm). Cộng sản lượng tổng
   * (factoryEvents.addDeliveries) → vượt mốc thì bắn pháo sáng ở bến. Tua nhanh (chấm ×40): chỉ ghi số, không hiệu ứng.
   */
  private tickSinks(t: number, calm: boolean) {
    const f = this.src.frame;
    if (!f) return;
    const fresh = f !== this.juiceFrame;
    this.juiceFrame = f;
    const ix = this.src.entIx;
    const fast = f.speed > 2;
    if (fresh) {
      this.sinkIds.length = 0;
      this.sinkCnt.length = 0;
      let best: MirrorEnt | null = null;
      let bestD = 0;
      for (const e of this.src.grid.values()) {
        if (e.kind !== KIND.SINK) continue;
        const j = ix.get(e.id);
        if (j === undefined) continue;
        const c = f.ents[j + 3];
        this.sinkIds.push(e.id);
        this.sinkCnt.push(c);
        this.sinkEnt.set(e.id, e);
        const prev = this.sinkSeen.get(e.id);
        this.sinkSeen.set(e.id, c);
        if (prev === undefined) {
          // lần đầu thấy bến này trong lượt: đã có hàng (bản lưu / chạy lại) → coi như đã thông, không ăn mừng
          if (c > 0) this.online.add(e.id);
          continue;
        }
        const d = c - prev;
        if (d <= 0) continue;
        if (d > bestD) {
          bestD = d;
          best = e;
        }
        if (!this.online.has(e.id)) {
          this.online.add(e.id);
          if (!fast) this.lineOnline(e, calm);
        }
        if (fast) continue;
        const acc = this.sinkAcc.get(e.id) ?? { n: 0, at: -1 };
        acc.n += d;
        this.sinkAcc.set(e.id, acc);
      }
      const hit = addDeliveries(this.sinkIds, this.sinkCnt, fast);
      if (hit.length && best && !calm) {
        const tier = Math.max(...hit.map((h) => h.tier));
        const [x, y, z] = this.cellPos(best.x, best.y, 1.4);
        this.celebrate(x, y, z, tier + 1, 0.2);
      }
    }
    // "+N" dồn: hiện khi đã ≥ 0,5 s từ lần trước
    for (const [id, acc] of this.sinkAcc) {
      if (!acc.n || t - acc.at < 0.5) continue;
      const e = this.sinkEnt.get(id);
      if (!e) {
        this.sinkAcc.delete(id);
        continue;
      }
      const [x, y, z] = this.cellPos(e.x, e.y, 1.05);
      if (!calm) {
        this.info.plus++;
        // trên nhãn DOM của bến (≈ 1,65) để không bị che
        this.glyphs.text(`+${acc.n}`, x, y + 1.05, z, 0.5, GOLD);
        const n = this.quality === "low" ? 3 : 6;
        for (let q = 0; q < n; q++) {
          const a = (q / n) * Math.PI * 2 + t * 3;
          this.jp.spawn(JK.SUCK, x + Math.cos(a) * 0.85, y - 0.6, z + Math.sin(a) * 0.85, x, y - 0.25, z, 0.5, 0.16, TEAL, q * 0.03);
        }
        this.jp.spawn(JK.RING, x, y - 0.5, z, 0, 0, 0, 0.45, 1.3, TEAL);
      }
      sinkTing();
      acc.n = 0;
      acc.at = t;
    }
  }

  /** "mạch thông": đốm sáng chạy dọc mọi ô cấp hàng cho bến (từ nguồn → bến), vòng sóng + pháo nhỏ ở bến, hợp âm */
  private lineOnline(sink: MirrorEnt, calm: boolean) {
    const cells = upstreamCells(sink as GridEnt, this.src.grid as Map<number, GridEnt>, this.src.W, this.src.H);
    this.info.onlines++;
    emitFactoryEvent({ k: "line-online", sink: sink.id, x: sink.x, y: sink.y, cells: cells.length });
    if (cells.length < 3) return;
    const dur = Math.min(1.6, 0.25 + cells.length * 0.06);
    lineOnline(dur);
    if (calm) return;
    this.wave(cells, dur, GOLD);
    const [x, y, z] = this.cellPos(sink.x, sink.y, 1.2);
    this.jp.spawn(JK.RING, x, y - 0.6, z, 0, 0, 0, 0.8, 3.2, GOLD, dur);
    this.jp.spawn(JK.RING, x, y - 0.6, z, 0, 0, 0, 0.9, 2.2, TEAL, dur + 0.12);
    this.firework(x, y + 0.9, z, 0, dur + 0.05);
  }

  /** đốm sáng chạy dọc danh sách ô (cinematic dùng lại) */
  wave(cells: { x: number; y: number; d: number; kind: number }[], dur: number, col: THREE.Color, delay = 0) {
    for (const w of waveSchedule(cells, this.src.W, this.src.H, dur)) {
      this.jp.spawn(JK.GLOW, w.x, w.y, w.z, 0, 0, 0, 0.6, w.end ? 2.2 : 1.35, col, w.delay + delay);
      this.jp.spawn(JK.SPARK, w.x, w.y, w.z, 0, 1.6, 0, 0.35, 0.12, col, w.delay + delay);
    }
  }

  /** một chùm pháo sáng (mềm, không loé toàn khung) ở (x, y, z) sau `delay` giây */
  firework(x: number, y: number, z: number, hue: number, delay = 0) {
    const n = this.quality === "low" ? 18 : 36;
    const c = FIRE_COL[hue % FIRE_COL.length];
    const c2 = FIRE_COL[(hue + 2) % FIRE_COL.length];
    for (let q = 0; q < n; q++) {
      // phân bố đều trên cầu (xoắn Fibonacci)
      const k = (q + 0.5) / n;
      const ph = Math.acos(1 - 2 * k);
      const th = Math.PI * (1 + Math.sqrt(5)) * q;
      const sp = 3.2 + (q % 3) * 0.45;
      this.jp.spawn(JK.FIRE, x, y, z, Math.cos(th) * Math.sin(ph) * sp, Math.cos(ph) * sp * 0.8 + 0.5, Math.sin(th) * Math.sin(ph) * sp, 1.4 + (q % 4) * 0.1, 0.24, q % 3 ? c : c2, delay);
    }
    this.jp.spawn(JK.GLOW, x, y, z, 0, 0, 0, 0.55, 2.4, c, delay);
    if (delay < 0.05) fireworkPop(hue);
    else setTimeout(() => fireworkPop(hue), delay * 1000);
  }

  /** ăn mừng ở (x, y, z): cấp 1 vòng sóng, 2 + một pháo, 3 + ba pháo lần lượt (≤ 2 chùm / s) */
  celebrate(x: number, y: number, z: number, level: number, delay: number) {
    this.jp.spawn(JK.RING, x, y - 0.8, z, 0, 0, 0, 0.9, 3.4, GOLD, delay);
    if (level >= 2) this.firework(x, y + 1, z, 0, delay + 0.1);
    if (level >= 3) {
      this.firework(x - 1.2, y + 1.5, z + 0.4, 1, delay + 0.65);
      this.firework(x + 1.1, y + 1.3, z - 0.3, 3, delay + 1.2);
    }
  }

  /** ngôi sao bật trong cảnh (cinematic) */
  star(x: number, y: number, z: number, delay: number) {
    this.jpStar.spawn(JK.STAR, x, y, z, 0, 0, 0, 3.2, 1.35, GOLD, delay);
    this.jp.spawn(JK.RING, x, y, z, 0, 0, 0, 0.6, 2.6, GOLD, delay);
    this.jp.spawn(JK.GLOW, x, y, z, 0, 0, 0, 0.7, 2.4, GOLD, delay);
  }

  /** mọi bến + tuyến cấp hàng của nó (cinematic) */
  sinkLines(): { sink: MirrorEnt; cells: { x: number; y: number; d: number; kind: number }[] }[] {
    const out: { sink: MirrorEnt; cells: { x: number; y: number; d: number; kind: number }[] }[] = [];
    for (const e of this.src.grid.values()) if (e.kind === KIND.SINK) out.push({ sink: e, cells: upstreamCells(e as GridEnt, this.src.grid as Map<number, GridEnt>, this.src.W, this.src.H) });
    return out;
  }

  /** tia sáng chạy dọc ống / băng (mỗi ô sáng lên lần lượt — một vệt, không chớp toàn khung) */
  private drawSparks(t: number, calm: boolean) {
    const sp = this.sparks;
    sp.n = 0;
    for (const pts of this.newPulses) if (!calm) this.pulses.push({ pts, t });
    this.newPulses.length = 0;
    if (this.pulses.length) {
      let need = 0;
      for (const p of this.pulses) need += p.pts.length / 3;
      this.growFx(sp, need);
      this.pulses = this.pulses.filter((p) => t - p.t < SPARK_STEP * (p.pts.length / 3) + SPARK_LIFE);
      for (const p of this.pulses) {
        const n = p.pts.length / 3;
        for (let k = 0; k < n && sp.n < sp.cap; k++) {
          const u = (t - p.t - k * SPARK_STEP) / SPARK_LIFE;
          if (u < 0 || u >= 1) continue;
          const o = sp.n++;
          sp.off[o * 3] = p.pts[k * 3];
          sp.off[o * 3 + 1] = p.pts[k * 3 + 1];
          sp.off[o * 3 + 2] = p.pts[k * 3 + 2];
          sp.par![o * 4] = u;
          sp.par![o * 4 + 1] = k === 0 ? 1.4 : 1;
          sp.par![o * 4 + 2] = 1;
          sp.par![o * 4 + 3] = 0;
        }
      }
    }
    this.commitFx(sp, t);
  }

  private growFx(b: FxBatch, need: number) {
    if (need <= b.cap) return;
    const cap = pow2(need);
    const off = new Float32Array(cap * 3);
    const par = new Float32Array(cap * 4);
    b.geo.setAttribute("aOff", new THREE.InstancedBufferAttribute(off, 3).setUsage(THREE.DynamicDrawUsage));
    b.geo.setAttribute("aPar", new THREE.InstancedBufferAttribute(par, 4).setUsage(THREE.DynamicDrawUsage));
    b.off = off;
    b.par = par;
    b.cap = cap;
  }
  private commitFx(b: FxBatch, t: number) {
    (b.mesh.material as THREE.ShaderMaterial).uniforms.uT.value = t;
    b.geo.instanceCount = b.n;
    b.mesh.visible = b.n > 0;
    if (!b.n) return;
    for (const [name, sz] of [
      ["aOff", 3],
      ["aPar", 4],
    ] as const) {
      const at = b.geo.getAttribute(name) as THREE.InstancedBufferAttribute;
      at.clearUpdateRanges();
      at.addUpdateRange(0, b.n * sz);
      at.needsUpdate = true;
    }
  }

  /** món: nội suy giữa hai tick; chunk khuất bỏ qua; chunk gần → hình theo loại, chunk xa → ô vuông màu */
  private items() {
    const f = this.src.frame;
    const bs = this.itemsN;
    const far = this.itemF;
    for (const b of bs) b.n = 0;
    far.n = 0;
    if (f && f.n) {
      // + món trên tay gắp gần (không nằm trong f.items) — đủ chỗ trước khi ghi (tăng giữa chừng làm mất dữ liệu đã ghi)
      let hands = 0;
      for (let fi = F_MACH; fi < F_LAMP; fi++) if (this.fams[fi].hand) hands += this.fams[fi].nearEnts.length;
      for (const b of bs) this.growItems(b, f.n + hands);
      this.growItems(far, f.n);
      const fast = f.speed > 2;
      const a = fast ? 1 : Math.min(1, Math.max(0, (performance.now() - this.src.frameAt) / this.src.tickDur));
      const it = f.items;
      const hw = this.src.W / 2;
      const hh = this.src.H / 2;
      const C = this.C;
      const ncx = this.ncx;
      const mx = ncx - 1;
      const my = this.ncy - 1;
      const cs = this.cstate;
      const fo = far.off;
      const fcol = far.col!;
      for (let k = 0; k < f.n; k++) {
        const o = k * ITEM_STRIDE;
        const gx = it[o + 2] + (it[o] - it[o + 2]) * a;
        const gy = it[o + 3] + (it[o + 1] - it[o + 3]) * a;
        let cx = (gx / C) | 0;
        let cy = (gy / C) | 0;
        if (cx > mx) cx = mx;
        else if (cx < 0) cx = 0;
        if (cy > my) cy = my;
        else if (cy < 0) cy = 0;
        const st = cs[cy * ncx + cx];
        if (!st || st === 3) continue;
        const ti = it[o + 4] - 1;
        if (st === 1) {
          const b = bs[ti];
          if (!b) continue;
          const c = b.n++ * 3;
          b.off[c] = gx - hw;
          b.off[c + 1] = 0.21 + (TERRAIN.on ? pointElev(gx, gy) : 0);
          b.off[c + 2] = gy - hh;
        } else {
          const col = ITEM_FAR_COL[ti];
          if (!col) continue;
          const c = far.n++ * 3;
          fo[c] = gx - hw;
          fo[c + 1] = 0.21 + (TERRAIN.on ? pointElev(gx, gy) : 0);
          fo[c + 2] = gy - hh;
          fcol[c] = col.r;
          fcol[c + 1] = col.g;
          fcol[c + 2] = col.b;
        }
      }
    }
    // món đang cầm của tay gắp (frame ents[ix+3]) ở điểm kẹp theo tư thế cần hiện tại (kênh aAnim của bản sao)
    if (f) {
      const ix = this.src.entIx;
      for (let fi = F_MACH; fi < F_LAMP; fi++) {
        const fam = this.fams[fi];
        const hd = fam.hand;
        if (!hd || !fam.model || !fam.anim || !fam.nearEnts.length) continue;
        const an = fam.anim.array as Float32Array;
        const mat = fam.near.instanceMatrix.array as Float32Array;
        for (let i = 0; i < fam.nearEnts.length; i++) {
          const j = ix.get(fam.nearEnts[i].id);
          if (j === undefined) continue;
          const held = f.ents[j + 3];
          const b = bs[held - 1];
          if (!(held > 0) || !b || b.n >= b.cap) continue;
          _hp.copy(hd.local);
          partXf(fam.model.parts, an.subarray(i * 4, i * 4 + 4), hd.part, _hp);
          const m = i * 16;
          const c = b.n++ * 3;
          b.off[c] = mat[m] * _hp.x + mat[m + 4] * _hp.y + mat[m + 8] * _hp.z + mat[m + 12];
          b.off[c + 1] = mat[m + 1] * _hp.x + mat[m + 5] * _hp.y + mat[m + 9] * _hp.z + mat[m + 13] - 0.12;
          b.off[c + 2] = mat[m + 2] * _hp.x + mat[m + 6] * _hp.y + mat[m + 10] * _hp.z + mat[m + 14];
        }
      }
    }
    let nn = 0;
    for (const b of [...bs, far]) {
      b.geo.instanceCount = b.n;
      b.mesh.visible = b.n > 0;
      if (b !== far) nn += b.n;
      if (!b.n) continue;
      for (const name of b.col ? ["aOff", "aCol"] : ["aOff"]) {
        const at = b.geo.getAttribute(name) as THREE.InstancedBufferAttribute;
        at.clearUpdateRanges();
        at.addUpdateRange(0, b.n * 3);
        at.needsUpdate = true;
      }
    }
    this.info.itemsNear = nn;
    this.info.itemsFar = far.n;
  }

  /** đếm tam giác ước tính đang vẽ (móc dev) */
  triangles() {
    let t = 0;
    const tri = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3;
    for (const f of this.fams) t += tri(f.geoN) * f.near.count + tri(f.geoF) * f.far.count;
    for (const b of [...this.itemsN, this.itemF]) t += tri(b.base) * b.n;
    return Math.round(t);
  }

  dispose() {
    for (const f of this.fams) {
      f.near.dispose();
      f.far.dispose();
      f.geoN.dispose();
      f.geoF.dispose();
    }
    for (const g of this.beltProc) g.dispose();
    for (const b of [...this.itemsN, this.itemF, this.badge, this.halo]) {
      b.geo.dispose();
      b.base.dispose();
    }
    for (const b of [this.puffs, this.sparks]) {
      b.geo.dispose();
      (b.mesh.material as THREE.Material).dispose();
    }
    this.jp.dispose();
    this.jpStar.dispose();
    this.glyphs.dispose();
    this.warn.dispose();
    [this.beltMat, this.machMat, this.lampMat, this.itemMatN, this.itemMatF, this.badge.mesh.material as THREE.Material, this.halo.mesh.material as THREE.Material, ...this.modelMats, ...this.depthMats.values()].forEach((m) => m.dispose());
  }

  /** số họ đang dùng mẫu Blender (móc dev) */
  modelFams() {
    return this.fams.filter((f) => f.model).map((f) => f.key);
  }
}

/** Lượt Vui: máy đói liên tục bao lâu (s) thì hiện vòng hổ phách; "dập" dài bao lâu */
const WARN_STARVE_S = 4;
const KICK_S = 0.32;
const GOLD = new THREE.Color("#ffd84a");
const TEAL = new THREE.Color("#5ff0d8");
const FIRE_COL = [new THREE.Color("#ffd84a"), new THREE.Color("#5ff0d8"), new THREE.Color("#ff8a6b"), new THREE.Color("#b58cff"), new THREE.Color("#9dff7a")];
/** màu tia lửa khi ra món theo họ máy (màu chức năng của A1d) */
const CRAFT_COL: Record<string, THREE.Color> = {
  press: new THREE.Color("#ffb347"),
  assemble: new THREE.Color("#5ff0d8"),
  fuser: new THREE.Color("#c58cff"),
  crack: new THREE.Color("#ff8a6b"),
  kiln: new THREE.Color("#ff7a3a"),
  burner: new THREE.Color("#ff7a3a"),
  dryer: new THREE.Color("#ffe0a0"),
  dryRack: new THREE.Color("#9fd8ff"),
  recycler: new THREE.Color("#8cff9a"),
};
/** A1d: số hạt khói / bụi mỗi máy đang chạy; tia nối: khoảng trễ giữa hai ô và đời một đốm */
const FX_PER = 5;
const SPARK_STEP = 0.05;
const SPARK_LIFE = 0.32;
/**
 * Đường tia khi nối ĐÚNG (thuần, test được): ống / bể / bơm / van vừa đặt có hàng xóm lưu chất → loang BFS theo mạng (≤ 24 ô, gần trước);
 * băng vừa đặt → đi xuôi theo hướng băng tới công trình đầu tiên (≤ 24 ô). Không nối → null. Trả toạ độ thế giới [x, y, z]…
 */
export function connectPath(e: MirrorEnt, ctx: FamCtx): number[] | null {
  const W = ctx.W;
  const H = ctx.H;
  const P = (x: number, y: number, h: number, out: number[]) => out.push(x + 0.5 - W / 2, cellElev(x, y) + h, y + 0.5 - H / 2);
  const out: number[] = [];
  if (e.kind === KIND.BELT) {
    let x = e.x;
    let y = e.y;
    let d = e.dir;
    P(x, y, 0.16, out);
    for (let k = 0; k < 24; k++) {
      x += DX[d];
      y += DY[d];
      if (x < 0 || y < 0 || x >= W || y >= H) break;
      const n = ctx.grid.get(y * W + x);
      if (!n) break;
      P(x, y, n.kind === KIND.BELT ? 0.16 : 0.3, out);
      if (n.kind !== KIND.BELT) break;
      d = n.dir;
    }
    return out.length > 3 ? out : null;
  }
  if (e.kind !== KIND.PIPE && e.kind !== KIND.TANK && e.kind !== KIND.PUMP && e.kind !== KIND.VALVE) return null;
  const seen = new Set<number>([e.y * W + e.x]);
  const q: MirrorEnt[] = [e];
  for (let h = 0; h < q.length && out.length < 24 * 3; h++) {
    const c = q[h];
    P(c.x, c.y, 0.38, out);
    // máy / bến lưu chất là điểm cuối; bơm / van: chỉ loang theo trục của nó; ống / bể: 4 phía
    if (c.kind === KIND.MACHINE || c.kind === KIND.SINK) continue;
    for (let d = 0; d < 4; d++) {
      if ((c.kind === KIND.PUMP || c.kind === KIND.VALVE) && (c.dir & 1) !== (d & 1)) continue;
      const x = c.x + DX[d];
      const y = c.y + DY[d];
      if (x < 0 || y < 0 || x >= W || y >= H || seen.has(y * W + x)) continue;
      const n = ctx.grid.get(y * W + x);
      if (!n || !fluidLink(n, d)) continue;
      seen.add(y * W + x);
      q.push(n);
    }
  }
  return out.length > 3 ? out : null;
}
