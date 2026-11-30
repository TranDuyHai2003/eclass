/**
 * Làng Bến Mây · F1.5 — người làng: danh sách NPC, lịch sinh hoạt theo giờ game, đường đi trên mạng lối mòn (thuần, tất định,
 * có test: tests/world/farmVillage.test.ts). Không import gì ngoài farmSim (hằng thời gian).
 *
 * Vị trí NPC là HÀM của (ngày, phút game): đứng ở điểm hẹn của mục lịch hiện tại, hoặc đang đi trên đường ngắn nhất từ điểm hẹn
 * trước sang điểm hẹn này (tốc độ m/giây THẬT đổi sang phút game). Thời gian chỉ trôi khi đang chơi nên NPC cũng "đứng hình" khi
 * mở bảng. Cảnh giữ thêm độ trễ riêng từng NPC (đứng lại chào khi người chơi tới gần) — xem components/world/scene/farm/farmNpcs.tsx.
 *
 * Vai (LORE.md §4) ↔ model VRoid Hub (D:\eclass-assets\README-farm-npc.md, mọi điều kiện Allow):
 *  Cô Lam = merchant-wanta (cô gái nón rơm, áo kimono hồng) · Cụ Thóc = elder-albert · Bé Gạo = kid-ryo ·
 *  Chú Tùng = yukata-beapia (TẠM: model trẻ hơn vai) · Bà Gió Ngân = shrine-sakura (TẠM, chờ người dùng chọn model bà cụ).
 */
import { GAME_MIN_PER_SEC } from "./farmSim";

export type NpcId = "lam" | "thoc" | "gao" | "tung" | "gio";
export const NPC_IDS: NpcId[] = ["lam", "thoc", "gao", "tung", "gio"];

/** điểm trên mạng lối mòn (x, z) — đặt trên lối / sân, tránh vật chặn của farmLayout */
export const NODES = {
  gate: [14, 15.4],
  plazaN: [12.6, 9.8],
  plazaC: [11.6, 9.4],
  plazaW: [7.6, 9.4],
  lamStall: [9.4, 6.05],
  stallB: [14.6, 5.5],
  stallBe1: [16.9, 7.0],
  stallBe2: [16.6, 5.6],
  junction: [8.5, 4.4],
  sakura: [7.0, 2.6],
  cross: [4, 3.4],
  stairLow: [4, 0.4],
  lane: [4, -4.6],
  fieldGate: [-3.2, -4.0],
  shipBox: [-2.0, -7.2],
  barn: [10.0, -6.5],
  stairHigh: [4, -9.6],
  houseLane: [4, -11.6],
  windmill: [10.2, -13.2],
  westA: [-2, 3.2],
  westB: [-9.5, 4.6],
  pond: [-11.2, 5.6],
  pondW: [-15, 2.4],
  westC: [-19.6, 1.9],
  bridge: [-22.3, 1.5],
  east: [19.6, 8.4],
  shrine: [20.0, 5.4],
  lamp: [11.0, 11.6],
} as const satisfies Record<string, readonly [number, number]>;
export type NodeId = keyof typeof NODES;

const EDGES: [NodeId, NodeId][] = [
  ["gate", "plazaN"],
  ["plazaN", "plazaC"],
  ["plazaC", "plazaW"],
  ["plazaN", "lamp"],
  ["lamp", "plazaW"],
  ["plazaW", "junction"],
  ["plazaC", "stallBe1"],
  ["stallBe1", "stallBe2"],
  ["stallBe2", "stallB"],
  ["plazaN", "east"],
  ["east", "shrine"],
  ["junction", "lamStall"],
  ["junction", "sakura"],
  ["junction", "cross"],
  ["sakura", "cross"],
  ["cross", "stairLow"],
  ["stairLow", "lane"],
  ["lane", "fieldGate"],
  ["fieldGate", "shipBox"],
  ["lane", "barn"],
  ["lane", "stairHigh"],
  ["stairHigh", "houseLane"],
  ["houseLane", "windmill"],
  ["cross", "westA"],
  ["westA", "westB"],
  ["westB", "pond"],
  ["pond", "pondW"],
  ["pondW", "westC"],
  ["westC", "bridge"],
];

const ADJ = new Map<NodeId, { to: NodeId; d: number }[]>();
for (const [a, b] of EDGES) {
  const d = Math.hypot(NODES[a][0] - NODES[b][0], NODES[a][1] - NODES[b][1]);
  (ADJ.get(a) ?? ADJ.set(a, []).get(a)!).push({ to: b, d });
  (ADJ.get(b) ?? ADJ.set(b, []).get(b)!).push({ to: a, d });
}
const ROUTES = new Map<string, NodeId[]>();
/** đường ngắn nhất (Dijkstra trên ~25 điểm, nhớ kết quả) */
export function route(a: NodeId, b: NodeId): NodeId[] {
  const key = `${a}>${b}`;
  const hit = ROUTES.get(key);
  if (hit) return hit;
  const dist = new Map<NodeId, number>([[a, 0]]);
  const prev = new Map<NodeId, NodeId>();
  const open = new Set<NodeId>([a]);
  while (open.size) {
    let u: NodeId | null = null;
    for (const n of open) if (u === null || dist.get(n)! < dist.get(u)!) u = n;
    open.delete(u!);
    if (u === b) break;
    for (const e of ADJ.get(u!) ?? []) {
      const nd = dist.get(u!)! + e.d;
      if (nd < (dist.get(e.to) ?? Infinity)) {
        dist.set(e.to, nd);
        prev.set(e.to, u!);
        open.add(e.to);
      }
    }
  }
  const out: NodeId[] = [b];
  while (out[0] !== a) {
    const p = prev.get(out[0]);
    if (!p) return [a, b];
    out.unshift(p);
  }
  ROUTES.set(key, out);
  return out;
}
export function routeLength(r: NodeId[]): number {
  let L = 0;
  for (let i = 1; i < r.length; i++) L += Math.hypot(NODES[r[i]][0] - NODES[r[i - 1]][0], NODES[r[i]][1] - NODES[r[i - 1]][1]);
  return L;
}

/** một mục lịch: từ phút `at` (6:00 = 360), đi tới `to`, tới nơi thì quay mặt `face` (rad, 0 = +z); away = khuất (về nhà / xuống thuyền) */
export type Stop = { at: number; to: NodeId; face?: number; away?: boolean; doing?: "idle" | "work" | "sit" | "look" };
export type NpcDef = {
  id: NpcId;
  name: { vi: string; en: string };
  role: { vi: string; en: string };
  /** VRM (ngoài git, CDN) + chân dung public/world/portraits/<portrait>.webp */
  file: string;
  portrait: string;
  color: string;
  /** cao độ giọng "lách tách" khi chữ chạy (Hz) */
  voice: number;
  /** tốc độ đi (m / giây thật) */
  speed: number;
  /** quà: thích nhất / thích / không thích (khoá món trong giỏ: "tomato", "cabbage", "radish", "compost", "seed") */
  loves: string[];
  likes: string[];
  dislikes: string[];
  sched: Stop[];
  /** lịch riêng ngày 7 mỗi mùa (phiên chợ cuối tuần) — không có thì như thường */
  sched7?: Stop[];
};

const H = (h: number, m = 0) => h * 60 + m;
const PI = Math.PI;

export const NPCS: Record<NpcId, NpcDef> = {
  lam: {
    id: "lam",
    name: { vi: "Cô Lam", en: "Lam" },
    role: { vi: "Chủ sạp chợ", en: "Stall keeper" },
    file: "avatars/npc-farm-merchant-wanta.vrm",
    portrait: "farm_lam",
    color: "#e0569a",
    voice: 520,
    speed: 1.25,
    loves: ["tomato"],
    likes: ["cabbage", "radish"],
    dislikes: ["compost"],
    sched: [
      { at: H(6), to: "gate", away: true },
      { at: H(7), to: "lamStall", face: 0, doing: "work" },
      { at: H(17, 30), to: "plazaC", face: PI * 0.8, doing: "look" },
      { at: H(19), to: "lamp", face: PI, doing: "idle" },
      { at: H(21), to: "gate", away: true },
    ],
    sched7: [
      { at: H(6), to: "gate", away: true },
      { at: H(6, 40), to: "lamStall", face: 0, doing: "work" },
      { at: H(20), to: "plazaC", face: PI * 0.8, doing: "look" },
      { at: H(22), to: "gate", away: true },
    ],
  },
  thoc: {
    id: "thoc",
    name: { vi: "Cụ Thóc", en: "Old Thoc" },
    role: { vi: "Lão nông", en: "Veteran farmer" },
    file: "avatars/npc-farm-elder-albert.vrm",
    portrait: "farm_thoc",
    color: "#8a6a3a",
    voice: 190,
    speed: 0.85,
    loves: ["cabbage"],
    likes: ["radish", "compost"],
    dislikes: ["seed"],
    sched: [
      { at: H(6), to: "fieldGate", face: -PI / 2, doing: "look" },
      { at: H(11), to: "sakura", face: PI * 0.25, doing: "sit" },
      { at: H(14), to: "barn", face: PI / 2, doing: "work" },
      { at: H(17, 30), to: "fieldGate", face: -PI / 2, doing: "look" },
      { at: H(20), to: "houseLane", away: true },
    ],
  },
  gao: {
    id: "gao",
    name: { vi: "Bé Gạo", en: "Gao" },
    role: { vi: "Cậu bé trong làng", en: "Village kid" },
    file: "avatars/npc-farm-kid-ryo.vrm",
    portrait: "farm_gao",
    color: "#f0a43a",
    voice: 640,
    speed: 2.1,
    loves: ["tomato"],
    likes: ["radish"],
    dislikes: ["cabbage", "compost"],
    sched: [
      { at: H(7), to: "pond", face: -1.13, doing: "look" },
      { at: H(10), to: "plazaW", face: PI / 2, doing: "idle" },
      { at: H(12), to: "bridge", face: -PI / 2, doing: "look" },
      { at: H(15), to: "shipBox", face: PI, doing: "idle" },
      { at: H(17), to: "lamp", face: PI, doing: "idle" },
      { at: H(19, 30), to: "cross", away: true },
    ],
    sched7: [
      { at: H(7), to: "plazaC", face: PI, doing: "idle" },
      { at: H(11), to: "pond", face: -1.13, doing: "look" },
      { at: H(16), to: "lamStall", face: PI / 2, doing: "idle" },
      { at: H(20), to: "cross", away: true },
    ],
  },
  tung: {
    id: "tung",
    name: { vi: "Chú Tùng", en: "Tung" },
    role: { vi: "Thợ mộc", en: "Carpenter" },
    file: "avatars/npc-farm-yukata-beapia.vrm",
    portrait: "farm_tung",
    color: "#6b8f3a",
    voice: 260,
    speed: 1.15,
    loves: ["radish", "wood"],
    likes: ["tomato", "compost"],
    dislikes: [],
    sched: [
      { at: H(6), to: "barn", face: PI / 2, doing: "work" },
      { at: H(10), to: "bridge", face: -PI / 2, doing: "work" },
      { at: H(15), to: "stallB", face: 0, doing: "work" },
      { at: H(19), to: "plazaN", face: PI, doing: "idle" },
      { at: H(21, 30), to: "barn", away: true },
    ],
  },
  gio: {
    id: "gio",
    name: { vi: "Bà Gió Ngân", en: "Granny Ngan" },
    role: { vi: "Người trông đền gió", en: "Keeper of the wind shrine" },
    file: "avatars/npc-farm-shrine-sakura.vrm",
    portrait: "farm_gio",
    color: "#6fa8d8",
    voice: 330,
    speed: 0.9,
    loves: ["compost"],
    likes: ["cabbage", "tomato"],
    dislikes: ["seed"],
    sched: [
      { at: H(6), to: "shrine", face: 0, doing: "look" },
      { at: H(12), to: "windmill", face: PI, doing: "look" },
      { at: H(16), to: "east", face: -PI / 2, doing: "idle" },
      { at: H(18), to: "lamp", face: PI, doing: "look" },
      { at: H(22), to: "shrine", away: true },
    ],
  },
};

export type NpcPose = { x: number; z: number; yaw: number; moving: boolean; visible: boolean; doing: Stop["doing"]; stop: number };

/** lịch dùng cho ngày `day` */
export function schedOf(id: NpcId, day: number): Stop[] {
  const d = NPCS[id];
  return (day % 7) + 1 === 7 && d.sched7 ? d.sched7 : d.sched;
}

/**
 * Vị trí NPC lúc `min` (phút game của ngày `day`, 6:00 → 26:00). Trước mục đầu tiên: đứng ở điểm của mục đầu (khuất nếu away).
 * Đi: quãng đã đi = phút đã qua / GAME_MIN_PER_SEC × tốc độ. Tới nơi: đứng, quay mặt `face`.
 */
export function npcPose(id: NpcId, day: number, min: number): NpcPose {
  const def = NPCS[id];
  const S = schedOf(id, day);
  let i = -1;
  for (let k = 0; k < S.length; k++) if (S[k].at <= min) i = k;
  if (i < 0) {
    const s0 = S[0];
    const [x, z] = NODES[s0.to];
    return { x, z, yaw: s0.face ?? 0, moving: false, visible: !s0.away, doing: s0.doing, stop: -1 };
  }
  const s = S[i];
  const from = i > 0 ? S[i - 1].to : s.to;
  const r = route(from, s.to);
  const walked = ((min - s.at) / GAME_MIN_PER_SEC) * def.speed;
  // khuất (đi về) chỉ khi đã tới nơi; người đi từ chỗ khuất ra hiện ngay từ đầu đường
  const L = routeLength(r);
  if (walked >= L || r.length < 2) {
    const [x, z] = NODES[s.to];
    return { x, z, yaw: s.face ?? 0, moving: false, visible: !s.away, doing: s.doing, stop: i };
  }
  let left = walked;
  for (let k = 1; k < r.length; k++) {
    const a = NODES[r[k - 1]];
    const b = NODES[r[k]];
    const seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (left <= seg || k === r.length - 1) {
      const t = seg > 0 ? Math.min(1, left / seg) : 1;
      return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, yaw: Math.atan2(b[0] - a[0], b[1] - a[1]), moving: true, visible: true, doing: "idle", stop: i };
    }
    left -= seg;
  }
  const [x, z] = NODES[s.to];
  return { x, z, yaw: s.face ?? 0, moving: false, visible: !s.away, doing: s.doing, stop: i };
}

/** chỗ NPC thường đứng lúc này (cho bảng việc: "Cụ Thóc đang ở cổng ruộng") */
export function whereText(id: NpcId, day: number, min: number): { vi: string; en: string } {
  const p = npcPose(id, day, min);
  if (!p.visible) return { vi: "đã về nhà", en: "has gone home" };
  const S = schedOf(id, day);
  const to = p.stop >= 0 ? S[p.stop].to : S[0].to;
  return PLACE_NAME[to] ?? { vi: "trong làng", en: "in the village" };
}
const PLACE_NAME: Partial<Record<NodeId, { vi: string; en: string }>> = {
  lamStall: { vi: "ở sạp chợ", en: "at the market stall" },
  plazaC: { vi: "giữa sân chợ", en: "in the market square" },
  plazaN: { vi: "ở sân chợ", en: "in the market square" },
  plazaW: { vi: "ở sân chợ", en: "in the market square" },
  lamp: { vi: "bên cột đèn sân chợ", en: "by the square's lantern" },
  fieldGate: { vi: "ở cổng ruộng", en: "at the field gate" },
  sakura: { vi: "dưới gốc anh đào", en: "under the cherry tree" },
  barn: { vi: "trước kho thóc", en: "in front of the barn" },
  pond: { vi: "bên bờ ao", en: "by the pond" },
  bridge: { vi: "ở cầu gỗ phía tây", en: "at the west bridge" },
  shipBox: { vi: "bên thùng giao hàng", en: "by the shipping box" },
  stallB: { vi: "ở sạp thứ hai", en: "at the second stall" },
  shrine: { vi: "ở đền gió phía đông", en: "at the east wind shrine" },
  windmill: { vi: "dưới cối gió", en: "under the windmill" },
  east: { vi: "ở lối đông", en: "on the east path" },
};

// ───────── tình bạn (chỉ tình bạn — không hẹn hò / kết hôn) ─────────
export const HEART = 200;
export const MAX_FRIEND = 1000;
export const hearts = (p: number) => Math.max(0, Math.min(5, Math.floor(p / HEART)));
export type GiftTaste = "love" | "like" | "neutral" | "dislike";
/** khoá vị: món trong giỏ "tomato:2" → "tomato"; "seed:radish" → "seed" */
export const tasteKey = (item: string) => (item.startsWith("seed:") ? "seed" : item.split(":")[0]);
export function giftTaste(id: NpcId, item: string): GiftTaste {
  const d = NPCS[id];
  const k = tasteKey(item);
  if (d.loves.includes(k)) return "love";
  if (d.likes.includes(k)) return "like";
  if (d.dislikes.includes(k)) return "dislike";
  return "neutral";
}
/** điểm tình bạn của một món quà (chất lượng cao +10 / sao) */
export function giftPoints(id: NpcId, item: string): number {
  const t = giftTaste(id, item);
  const q = Number(item.split(":")[1]);
  const bonus = Number.isInteger(q) && !item.startsWith("seed:") ? q * 10 : 0;
  return t === "love" ? 80 + bonus : t === "like" ? 45 + bonus : t === "neutral" ? 20 : -20;
}
export const TALK_POINTS = 15;
export const QUEST_POINTS = 40;
