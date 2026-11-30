"use client";
/**
 * Realtime client: connect, join a realm room, send own state at 10 Hz, keep a snapshot buffer of peers
 * for interpolation, sync voxel edits. Auto-reconnects with backoff. Pure module (no React state per frame).
 */
import { useWorld } from "./store";
import { BLOCKS, setBlock } from "@/lib/world/voxels";
import { CHUNK } from "@/lib/world/terrain";
import { expandForge, forgePivot, validForge, type ForgeOp } from "@/lib/world/matrixForge";
import { parseGrRelay, validFace, validFacePhoto, type GrMsg } from "@/lib/world/coopNet";

export interface PeerSnap {
  at: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pose: string;
  emote: string | null;
  expr: string | null;
  /** hướng "lên" lệch khỏi trục y (vùng trọng lực kỳ dị, Mê cung Hoạ âm): quaternion [x, y, z, w]; null = đứng thẳng */
  tilt?: [number, number, number, number] | null;
  /** khu của đồ thị khu Mê cung Hoạ âm (lib/world/zoneGraph.ts); thiếu = "hub" — người ở khu khác không hiện avatar */
  zone?: string;
}
/** tin "gr" của người khác (dây tơ nhện) — `at` = performance.now() lúc nhận; người xem áp trễ như ảnh chụp vị trí */
export interface PeerGr {
  at: number;
  g: GrMsg;
}
export interface Peer {
  id: string;
  name: string;
  avatar: string;
  snaps: PeerSnap[];
  /** mã thẻ mặt (lib/world/coopNet.ts — số nhỏ, không phải ảnh); null = không hiện */
  face: number | null;
  /** mã ảnh thẻ mặt tự tải ĐÃ DUYỆT (server lấy từ vé của người đó; mẫu tên chặt) — null = dùng mẫu chibi */
  fp: string | null;
  /** dây tơ nhện gần đây (≤ 4 tin, mới nhất cuối) */
  gr: PeerGr[];
}

const peers = new Map<string, Peer>();
const listeners = new Set<() => void>();
let ws: WebSocket | null = null;
let cfg: { url: string; token: string } | null = null;
/** Lấy token mới (token realtime hết hạn sau ~10 phút → kết nối lại phải xin token mới) */
let refresh: (() => Promise<{ url: string; token: string } | null>) | null = null;
let realm = "";
let tries = 0;
let sendTimer: ReturnType<typeof setInterval> | null = null;
let status: "off" | "connecting" | "online" = "off";
/** đã từng vào được máy chủ trong phiên này (rớt sau đó = "đang kết nối lại", không phải "không có máy chủ") */
let everOnline = false;
/** lúc (Date.now) sẽ thử lại; hẹn giờ thử lại đang chờ (chạm huy hiệu = thử ngay) */
let retryAt = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let retryFn: (() => void) | null = null;
/** id kết nối của chính mình (từ "welcome") — để bỏ mình ra khỏi danh sách người chơi khác */
let selfId: string | null = null;

const emit = () => listeners.forEach((f) => f());
export const netPeers = () => peers;
export const netStatus = () => status;
/** trạng thái cho huy hiệu kết nối (lib/world/notify.connPill) */
export const netConn = () => ({ status, everOnline, retryAt });
/** đang chờ thử lại sau khi rớt mạng → thử ngay (và đặt lại giãn cách) */
export function netRetryNow() {
  if (!retryFn || !retryTimer) return;
  clearTimeout(retryTimer);
  tries = 0;
  const f = retryFn;
  retryTimer = null;
  retryFn = null;
  f();
}
export function onNet(fn: () => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

export function netConnect(c: { url: string; token: string }, getFresh?: () => Promise<{ url: string; token: string } | null>) {
  cfg = c;
  refresh = getFresh ?? null;
  open();
}
export function netDisconnect() {
  cfg = null;
  everOnline = false;
  retryAt = 0;
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
  retryFn = null;
  ws?.close();
  ws = null;
  status = "off";
  features = new Set();
  roomKey = "";
  peers.clear();
  emit();
  socialFn?.({ t: "net" });
  partyFn?.({ t: "net" });
  factoryFn?.({ t: "net" });
  friendsFn?.({ t: "net" });
}
export function netJoin(r: string) {
  realm = r;
  peers.clear();
  emit();
  if (ws?.readyState === 1) sendJoin(ws);
}
/** Hầm Bổ đề: mã tổ đội ("new" = lập mới; null = chơi một mình → rời phòng, không vào phòng nào) */
let vaultCode: string | null = null;
export function netVaultCode(code: string | null) {
  vaultCode = code;
}
/** Bộ nhận tin Hầm Bổ đề (cảnh tự đăng ký — net không import cảnh): {t:"vault"} khi vào phòng, {t:"v"} trạng thái mới */
let vaultFn: ((m: { t: string; [k: string]: unknown }) => void) | null = null;
export function setNetVault(fn: typeof vaultFn) {
  vaultFn = fn;
}
/** Gửi động từ Hầm Bổ đề (false nếu chưa kết nối / không ở phòng tổ đội) */
export function netVaultAct(a: { k: string; [k: string]: unknown }): boolean {
  if (ws?.readyState !== 1 || realm !== "vault" || !vaultCode) return false;
  ws.send(JSON.stringify({ t: "va", a }));
  return true;
}
/** Đồng hồ server − đồng hồ máy (ms), lấy từ ảnh chụp (đếm ngược chung chạy theo giờ server) */
export const netClock = { offset: 0, at: 0 };
function sendJoin(sock: WebSocket) {
  const s = useWorld.getState();
  // thẻ mặt: chỉ gửi mã số nhỏ, và chỉ khi server có tính năng "face" (server cũ: không gửi trường lạ)
  const face = features.has("face") ? (faceFn?.() ?? null) : null;
  // ph: 1 = xin hiện ảnh tự tải đã duyệt (server tự lấy mã từ vé — client không gửi mã / URL)
  const ph = face != null && facePhFn?.() ? { ph: 1 } : {};
  if (realm === "vault" && !vaultCode) sock.send(JSON.stringify({ t: "leave" }));
  else {
    // "Đi tới" bạn bè: xin vào chung kênh với bạn (server kiểm đúng là bạn) — chỉ một lần, đúng realm, còn hạn
    const w = joinWith && joinWith.realm === realm && joinWith.until > Date.now() && features.has("friends") ? { with: joinWith.id } : {};
    if (joinWith?.realm === realm) joinWith = null;
    sock.send(JSON.stringify({ t: "join", realm, avatar: s.avatar, name: s.playerName, ...(face != null ? { face, ...ph } : {}), ...(realm === "vault" ? { code: vaultCode } : {}), ...(realm === "expanse" ? { sub: true } : {}), ...w }));
  }
}
/**
 * G6 — Vùng Kỳ quan: đăng ký khối đã sửa theo cột chunk (9 × 9 quanh người chơi). Server gửi ảnh chụp các cột mới ("chunks")
 * và chỉ phát "edit" của cột đang đăng ký → vào phòng không còn tải toàn bộ thế giới; rời cột rồi quay lại nhận lại ảnh chụp.
 */
const SUB_R = 4;
const sub = { sent: new Set<string>(), cx: NaN, cz: NaN };
function subTick(sock: WebSocket, px: number, pz: number) {
  const cx = Math.floor(px / CHUNK);
  const cz = Math.floor(pz / CHUNK);
  if (cx === sub.cx && cz === sub.cz) return;
  const want = new Set<string>();
  for (let dz = -SUB_R; dz <= SUB_R; dz++) for (let dx = -SUB_R; dx <= SUB_R; dx++) want.add(`${cx + dx},${cz + dz}`);
  const a: number[][] = [];
  const d: number[][] = [];
  for (const k of want) if (!sub.sent.has(k)) a.push(k.split(",").map(Number));
  for (const k of sub.sent) if (!want.has(k)) d.push(k.split(",").map(Number));
  sub.cx = cx;
  sub.cz = cz;
  sub.sent = want;
  if (a.length || d.length) sock.send(JSON.stringify({ t: "sub", a, d }));
}
/** Gửi một khối vừa sửa cho người khác */
/** Trạng thái boss phó bản do server gửi (null = không có / chơi một mình) */
export const netBoss: { data: number[] | null; offset: number; at: number } = { data: null, offset: 0, at: 0 };
/** Đổi tên hiển thị giữa chừng: server cập nhật hồ sơ và báo lại cho cả phòng */
export function netName(name: string) {
  if (ws?.readyState === 1 && realm) ws.send(JSON.stringify({ t: "name", name }));
}
/**
 * Cờ câu đố dùng chung của đồ thị khu Mê cung Hoạ âm (tin "zf" — lib/world/zoneId.ts zfMerge): cảnh đăng ký `apply` (nhận cờ của
 * phòng) + `local` (cờ máy mình — gửi lại sau mỗi lần vào phòng, để phòng mới / server khởi động lại không làm mất tiến độ).
 * Server cũ bỏ qua tin này → chơi như cũ (cờ chỉ cục bộ).
 */
let zfFns: { apply: (f: Record<string, number>) => void; local: () => Record<string, number> } | null = null;
let zfLast: Record<string, number> | null = null;
export function setNetZoneFlags(fns: typeof zfFns) {
  zfFns = fns;
  if (fns && zfLast) fns.apply(zfLast);
}
export function netZoneFlag(k: string, v: number) {
  if (ws?.readyState === 1 && realm === "siren") ws.send(JSON.stringify({ t: "zf", k, v }));
}
function zfResend() {
  if (!zfFns || realm !== "siren") return;
  for (const [k, v] of Object.entries(zfFns.local())) netZoneFlag(k, v);
}
export function netBossHit(d: number, node?: 0 | 1) {
  if (ws?.readyState === 1) ws.send(JSON.stringify({ t: "bh", d: Math.round(d), n: node ?? -1 }));
}

export function netEdit(x: number, y: number, z: number, id: number) {
  if (ws?.readyState === 1) ws.send(JSON.stringify({ t: "edit", e: [x, y, z, id] }));
}
/**
 * Boss / sự kiện Vùng Kỳ quan nhiều người (components/world/bosses/encounterNet.ts tự đăng ký — net không import cảnh):
 * nhận bfight / bstate / bhit / bhost / bend (+ "breset" khi vào phòng mới), gửi bằng netEncounter (chỉ trong phòng expanse).
 */
let encFn: ((m: { t: string; [k: string]: unknown }) => void) | null = null;
export function setNetEncounter(fn: typeof encFn) {
  encFn = fn;
}
export function netEncounter(m: { t: string; [k: string]: unknown }): boolean {
  if (ws?.readyState !== 1 || realm !== "expanse") return false;
  ws.send(JSON.stringify(m));
  return true;
}
/**
 * Chat / ping (coop-chat § 1 — components/world/chat/social.ts tự đăng ký): server mới báo `features` trong "welcome";
 * server cũ không báo → netFeature() = false → giao diện báo "chưa khả dụng", không gửi tin lạ.
 * Nhận: chatState / said / chatLog / chatErr / pinged / reported (+ "net" khi đổi kết nối).
 */
let features = new Set<string>();
let socialFn: ((m: { t: string; [k: string]: unknown }) => void) | null = null;
export function setNetSocial(fn: typeof socialFn) {
  socialFn = fn;
}
export const netFeature = (f: string) => status === "online" && features.has(f);
/** gửi tin chat / ping / báo cáo (false nếu chưa kết nối hoặc server không hỗ trợ) */
export function netSocial(f: "chat" | "ping" | "report", m: { t: string; [k: string]: unknown }): boolean {
  if (ws?.readyState !== 1 || !features.has(f) || !realm) return false;
  ws.send(JSON.stringify(m));
  return true;
}
/** id kết nối của chính mình (null = chưa vào mạng) */
/**
 * Nhà máy co-op (docs/ai-reviews/factory-map/PLAN.md "Giai đoạn 1 — co-op, lưu, blueprint" — components/world/factory/coop.ts tự đăng ký):
 * server mới báo "factory" trong features; server cũ không báo → nút Co-op ẩn, nhà máy chạy một mình trong Worker như trước.
 * Tin vào: fjd / fst / frj / fmem / fsn / fgr / fer; {t:"net"} khi kết nối đổi (vào lại phòng sau khi rớt).
 */
let factoryFn: ((m: { t: string; [k: string]: unknown }) => void) | null = null;
export function setNetFactory(fn: typeof factoryFn) {
  factoryFn = fn;
}
/** số byte tin factory đã nhận / gửi (đo băng thông co-op) */
export const netFactoryBytes = { rx: 0, tx: 0 };
export function netFactory(m: { t: string; [k: string]: unknown }): boolean {
  if (ws?.readyState !== 1 || !features.has("factory")) return false;
  const s = JSON.stringify(m);
  netFactoryBytes.tx += s.length;
  ws.send(s);
  return true;
}
const FACTORY_IN = new Set(["fjd", "fst", "frj", "fmem", "fsn", "fgr", "fer"]);
/**
 * Bạn bè · online · nhắn riêng (components/world/friends/friends.ts tự đăng ký): server mới báo "friends" / "dm" / "who" trong
 * features (+ socState bật / tắt lúc chạy); server cũ không báo → không gửi gì, giao diện ẩn hẳn.
 * Nhận: socState / budl / budRes / budInv / pres / who / dm / dmAck / dmh / dmrep / hide / socErr (+ "net" khi đổi kết nối).
 */
let friendsFn: ((m: { t: string; [k: string]: unknown }) => void) | null = null;
export function setNetFriends(fn: typeof friendsFn) {
  friendsFn = fn;
}
const FRIENDS_IN = new Set(["socState", "budl", "budRes", "budInv", "pres", "who", "dm", "dmAck", "dmh", "dmrep", "hide", "socErr"]);
export function netFriends(m: { t: string; [k: string]: unknown }): boolean {
  if (ws?.readyState !== 1 || !features.has(m.t === "who" ? "who" : m.t.startsWith("dm") ? "dm" : "friends")) return false;
  ws.send(JSON.stringify(m));
  return true;
}
/**
 * Làng Bến Mây F2 (components/world/scene/farm/farmNetClient.ts tự đăng ký): server mới báo "farm" trong features; server cũ
 * không báo → Ghé Vườn / Hộp Thư Lá / đổi 1–1 ẩn, farm chơi một mình như F1. Tin vào: FARM_IN (+ {t:"net"} khi đổi kết nối).
 */
let farmFn: ((m: { t: string; [k: string]: unknown }) => void) | null = null;
export function setNetFarm(fn: typeof farmFn) {
  farmFn = fn;
}
const FARM_IN = new Set(["fmMe", "fmErr", "fmList", "fmGarden", "fmGuest", "fmWaterRes", "fmTile", "fmHelp", "fmMailRes", "fmMailNew", "fmBox", "fmClaim", "fmTrAsk", "fmTrNo", "fmTr", "fmTrDone", "fmTrEnd", "fmBridge", "fmWoodRes", "fmLan", "fmLanSt", "fmStalls", "fmStallRes", "fmBuyRes", "fmSold"]);
export function netFarm(m: { t: string; [k: string]: unknown }): boolean {
  if (ws?.readyState !== 1 || !features.has("farm")) return false;
  ws.send(JSON.stringify(m));
  return true;
}
/** "Đi tới" bạn bè: lần vào realm kế tiếp (≤ 60 s) xin chung kênh với id kết nối này */
let joinWith: { id: string; realm: string; until: number } | null = null;
export function netJoinWith(id: string, realm: string) {
  joinWith = id ? { id, realm, until: Date.now() + 60000 } : null;
}
export const netSelf = () => selfId;
export const netRealm = () => realm;
/**
 * Tổ đội (coop-chat § 2 — components/world/party/party.ts tự đăng ký): server mới báo "party" trong features; server cũ không
 * báo → netFeature("party") = false → giao diện tổ đội ẩn hẳn, không gửi tin lạ.
 * Nhận: party / partyInv / partyRes / revived (+ "net" khi đổi kết nối, "joined" khi vào phòng mới).
 */
let partyFn: ((m: { t: string; [k: string]: unknown }) => void) | null = null;
export function setNetParty(fn: typeof partyFn) {
  partyFn = fn;
}
export function netParty(m: { op: string; id?: string }): boolean {
  if (ws?.readyState !== 1 || !features.has("party")) return false;
  ws.send(JSON.stringify({ t: "party", ...m }));
  return true;
}
/**
 * Tơ nhện / thẻ mặt / kéo bạn (docs/ai-reviews/face-grapple/PLAN.md — luật chung lib/world/coopNet.ts): server mới báo
 * "grapple" / "face" / "yank" trong features; server cũ không báo → không gửi gì, người khác không thấy dây / thẻ mặt, không kéo bạn.
 * Mã thẻ mặt: player/faceNet.ts đăng ký (gửi kèm "join" + tin "face" khi đổi). Kéo bạn: grapple/yank.ts đăng ký (yanked / yankRes).
 */
let faceFn: (() => number | null) | null = null;
/** đang chọn "Ảnh của em" và có ảnh → xin server hiện ảnh đã duyệt (player/faceNet.ts) */
let facePhFn: (() => boolean) | null = null;
export function setNetFace(fn: typeof faceFn, ph?: typeof facePhFn) {
  faceFn = fn;
  facePhFn = ph ?? null;
}
export function netFace(f: number | null, ph = false) {
  if (ws?.readyState === 1 && features.has("face") && roomKey) ws.send(JSON.stringify({ t: "face", f, ...(f != null && ph ? { ph: 1 } : {}) }));
}
/** dây của mình: {a} = bắn / móc điểm, {m} = móc vào bạn cùng tổ, {} = thả */
export function netGr(g: { a: [number, number, number] } | { m: string } | Record<string, never>): boolean {
  if (ws?.readyState !== 1 || !features.has("grapple") || !roomKey) return false;
  ws.send(JSON.stringify({ t: "gr", ...g }));
  return true;
}
let yankFn: ((m: { t: string; [k: string]: unknown }) => void) | null = null;
let yankPrefFn: (() => boolean) | null = null;
export function setNetYank(fn: typeof yankFn, pref: typeof yankPrefFn) {
  yankFn = fn;
  yankPrefFn = pref;
}
export function netYank(id: string): boolean {
  if (ws?.readyState !== 1 || !features.has("yank") || !roomKey) return false;
  ws.send(JSON.stringify({ t: "yank", id }));
  return true;
}
export function netYankPref(on: boolean) {
  if (ws?.readyState === 1 && features.has("yank")) ws.send(JSON.stringify({ t: "yankPref", on }));
}
/** Player đăng ký tư thế đang hiện — gửi "jump" / "fall" khi bay (đu dây, bị kéo, nhảy) để người khác thấy đúng dáng */
let poseFn: (() => string) | null = null;
export function setNetPose(fn: typeof poseFn) {
  poseFn = fn;
}

/** khoá phòng hiện tại (realm#kênh, từ "joined"); "" = chưa vào phòng */
let roomKey = "";
export const netRoom = () => roomKey;
/** vào lại realm hiện tại (server xếp chung kênh với trưởng tổ) */
export function netRejoin() {
  if (ws?.readyState === 1 && realm && realm !== "vault") sendJoin(ws);
}

/** Lò rèn Ma trận: gửi MỘT thông điệp cho cả phép biến đổi (máy khác + server tự khai triển giống hệt) */
export function netForge(op: ForgeOp) {
  if (ws?.readyState === 1 && realm === "expanse") ws.send(JSON.stringify({ t: "forge", m: op.m, y: op.y, c: op.c }));
}

function open() {
  if (!cfg) return;
  status = "connecting";
  emit();
  const sock = new WebSocket(cfg.url);
  selfId = null;
  ws = sock;
  sock.onopen = () => {
    tries = 0;
    sock.send(JSON.stringify({ t: "hello", token: cfg!.token }));
  };
  sock.onmessage = (ev) => {
    let m: { t: string; [k: string]: unknown };
    try {
      m = JSON.parse(String(ev.data));
    } catch {
      return;
    }
    if (FARM_IN.has(m.t)) {
      farmFn?.(m);
      return;
    }
    if (FACTORY_IN.has(m.t)) {
      netFactoryBytes.rx += String(ev.data).length;
      factoryFn?.(m);
      return;
    }
    if (m.t === "welcome") {
      // id của chính mình: ảnh chụp phòng gồm MỌI người, kể cả mình → phải bỏ qua, nếu không sẽ thấy "bóng ma" của chính mình
      selfId = (m.id as string) ?? null;
      features = new Set(Array.isArray(m.features) ? (m.features as unknown[]).filter((x): x is string => typeof x === "string") : []);
      status = "online";
      everOnline = true;
      retryAt = 0;
      roomKey = "";
      socialFn?.({ t: "net" });
      partyFn?.({ t: "net" });
      factoryFn?.({ t: "net" });
      friendsFn?.({ t: "net" });
      farmFn?.({ t: "net" });
      if (features.has("yank") && yankPrefFn && !yankPrefFn()) sock.send(JSON.stringify({ t: "yankPref", on: false }));
      if (realm) sendJoin(sock);
      startSending();
      emit();
    } else if (m.t === "joined") {
      roomKey = typeof m.room === "string" ? m.room : "";
      peers.clear();
      for (const p of (m.peers as { id: string; name: string; avatar: string; face?: unknown; fp?: unknown }[]) ?? []) if (p.id !== selfId) peers.set(p.id, { id: p.id, name: p.name, avatar: p.avatar, snaps: [], face: validFace(p.face) ?? null, fp: validFacePhoto(p.fp), gr: [] });
      for (const [x, y, z, id] of (m.edits as number[][]) ?? []) setBlock(x, y, z, id, true);
      // kết nối / phòng mới: server chưa giữ đăng ký nào → gửi lại từ đầu ở nhịp gửi kế tiếp
      sub.sent = new Set();
      sub.cx = sub.cz = NaN;
      encFn?.({ t: "breset" });
      zfLast = null;
      zfResend();
      partyFn?.({ t: "joined" });
      emit();
    } else if (m.t === "zf") {
      if (m.f && typeof m.f === "object") {
        zfLast = m.f as Record<string, number>;
        zfFns?.apply(zfLast);
      }
    } else if (m.t === "peer") {
      if (m.id === selfId) return;
      const old = peers.get(m.id as string);
      // "peer" luôn mang cả hồ sơ: không có face = không hiện thẻ mặt (server cũ không bao giờ gửi face)
      const face = validFace(m.face) ?? null;
      const fp = validFacePhoto(m.fp);
      if (old) Object.assign(old, { name: m.name as string, avatar: m.avatar as string, face, fp });
      else peers.set(m.id as string, { id: m.id as string, name: m.name as string, avatar: m.avatar as string, snaps: [], face, fp, gr: [] });
      emit();
    } else if (m.t === "left") {
      peers.delete(m.id as string);
      emit();
    } else if (m.t === "vault") {
      // vào tổ đội thành công → nhớ mã thật (lập mới bằng "new"; kết nối lại phải dùng mã này)
      if (typeof m.code === "string" && !m.error) vaultCode = m.code;
      vaultFn?.(m);
    } else if (m.t === "snap") {
      const at = performance.now();
      if (typeof m.at === "number") {
        const off = m.at - Date.now();
        netClock.offset = netClock.at ? netClock.offset + (off - netClock.offset) * 0.2 : off;
        netClock.at = at;
      }
      if (m.v && realm === "vault") vaultFn?.({ t: "v", s: m.v });
      if (Array.isArray(m.b)) {
        netBoss.data = m.b as number[];
        netBoss.offset = (m.at as number) - Date.now();
        netBoss.at = at;
      }
      let changed = false;
      for (const [id, x, y, z, yaw, pose, emote, expr, name, avatar, tilt, zone] of m.p as [string, number, number, number, number, string, string | null, string | null, string, string, [number, number, number, number] | null | undefined, string | undefined][]) {
        if (id === selfId) continue;
        let p = peers.get(id);
        if (!p) {
          p = { id, name: name || "…", avatar: avatar || "", snaps: [], face: null, fp: null, gr: [] };
          peers.set(id, p);
          changed = true;
        } else if ((name && p.name !== name) || (avatar && p.avatar !== avatar)) {
          p.name = name || p.name;
          p.avatar = avatar || p.avatar;
          changed = true;
        }
        // đổi khu (qua cửa) → làm mới bộ đệm nội suy, không nội suy xuyên hai khu
        const zn = typeof zone === "string" ? zone : "";
        if (p.snaps.length && (p.snaps[p.snaps.length - 1].zone ?? "") !== zn) p.snaps.length = 0;
        p.snaps.push({ at, x, y, z, yaw, pose, emote, expr, tilt: tilt ?? null, zone: zn });
        if (p.snaps.length > 12) p.snaps.shift();
      }
      if (changed) emit();
    } else if (m.t === "chatState" || m.t === "said" || m.t === "chatLog" || m.t === "chatErr" || m.t === "pinged" || m.t === "reported") {
      socialFn?.(m);
    } else if (m.t === "party" || m.t === "partyInv" || m.t === "partyRes" || m.t === "revived") {
      partyFn?.(m);
    } else if (m.t === "gr") {
      const r = parseGrRelay(m);
      const p = r && r.id !== selfId ? peers.get(r.id) : null;
      if (!r || !p) return;
      p.gr.push({ at: performance.now(), g: r.g });
      if (p.gr.length > 4) p.gr.shift();
    } else if (FRIENDS_IN.has(m.t)) {
      friendsFn?.(m);
    } else if (m.t === "yanked" || m.t === "yankRes") {
      yankFn?.(m);
    } else if (m.t === "bfight" || m.t === "bstate" || m.t === "bhit" || m.t === "bhost" || m.t === "bend") {
      encFn?.(m);
    } else if (m.t === "chunks") {
      const e = m.e as number[];
      for (let i = 0; i + 3 < e.length; i += 4) setBlock(e[i], e[i + 1], e[i + 2], e[i + 3], true);
    } else if (m.t === "edit") {
      const [x, y, z, id] = m.e as number[];
      setBlock(x, y, z, id, true);
    } else if (m.t === "forge") {
      const op = validForge(m, BLOCKS.length - 1);
      if (!op) return;
      for (const [x, y, z, id] of expandForge(op)) setBlock(x, y, z, id, true);
      const p = forgePivot(op.y);
      useWorld.getState().burst([p.x, op.y + 2, p.z], "#ffd27a", 40);
    }
  };
  sock.onclose = () => {
    if (ws !== sock) return;
    status = "off";
    features = new Set();
    roomKey = "";
    stopSending();
    emit();
    socialFn?.({ t: "net" });
    partyFn?.({ t: "net" });
    factoryFn?.({ t: "net" });
    friendsFn?.({ t: "net" });
    farmFn?.({ t: "net" });
    if (!cfg) return;
    // Thử lại có giãn cách (1, 2, 4… tối đa 30 s)
    const wait = Math.min(30000, 1000 * 2 ** tries++);
    retryAt = Date.now() + wait;
    retryFn = async () => {
      retryTimer = null;
      retryFn = null;
      if (!cfg || ws !== sock) return;
      // Xin token mới trước khi mở lại (token cũ có thể đã hết hạn)
      if (refresh) {
        const fresh = await refresh().catch(() => null);
        if (!cfg) return;
        if (fresh) cfg = fresh;
      }
      open();
    };
    retryTimer = setTimeout(retryFn, wait);
    emit();
  };
}

/** Cảnh đang có trọng lực kỳ dị đăng ký hàm trả quaternion "lên" (null = thẳng) — net không phải import cảnh */
let tiltFn: (() => [number, number, number, number] | null) | null = null;
export function setNetTilt(fn: typeof tiltFn) {
  tiltFn = fn;
}
/** Đồ thị khu (Mê cung Hoạ âm) đăng ký hàm trả id khu hiện tại; "hub" / null = không gửi (server cũ vẫn nhận gói 9 phần tử) */
let zoneFn: (() => string) | null = null;
export function setNetZone(fn: typeof zoneFn) {
  zoneFn = fn;
}
/** id khu của chính mình ("hub" nếu cảnh không có đồ thị khu) */
export const netZone = () => zoneFn?.() ?? "hub";
function startSending() {
  stopSending();
  sendTimer = setInterval(() => {
    if (ws?.readyState !== 1) return;
    const s = useWorld.getState();
    const shown = poseFn?.();
    const pose = s.action && performance.now() < s.action.until ? s.action.pose : shown === "jump" || shown === "fall" ? shown : Math.hypot(s.input.x, s.input.y) > 0.05 ? (s.input.run ? "run" : "walk") : "idle";
    const tq = tiltFn?.() ?? null;
    const zn = zoneFn?.() ?? "hub";
    const st: unknown[] = [s.player.x, s.player.y, s.player.z, s.playerYaw, pose, s.emote, s.expression, s.avatar, tq ? tq.map((v) => Math.round(v * 1000) / 1000) : null];
    if (zn !== "hub") st.push(zn);
    ws.send(JSON.stringify({ t: "s", s: st }));
    if (realm === "expanse") subTick(ws, s.player.x, s.player.z);
  }, 100);
}
function stopSending() {
  if (sendTimer) clearInterval(sendTimer);
  sendTimer = null;
}

/** Vị trí nội suy (như samplePeer) ghi vào out — KHÔNG cấp phát (lớp bong bóng / dấu ping gọi mỗi khung); false = chưa có ảnh chụp */
export function samplePeerPos(p: Peer, now: number, out: { x: number; y: number; z: number; zone: string }): boolean {
  const n = p.snaps.length;
  if (!n) return false;
  const t = now - 200;
  for (let i = n - 1; i > 0; i--) {
    const a = p.snaps[i - 1];
    const b = p.snaps[i];
    if (a.at <= t && t <= b.at) {
      const k = (t - a.at) / Math.max(1, b.at - a.at);
      out.x = a.x + (b.x - a.x) * k;
      out.y = a.y + (b.y - a.y) * k;
      out.z = a.z + (b.z - a.z) * k;
      out.zone = b.zone ?? "";
      return true;
    }
  }
  const l = p.snaps[n - 1];
  out.x = l.x;
  out.y = l.y;
  out.z = l.z;
  out.zone = l.zone ?? "";
  return true;
}

/** Nội suy vị trí của một người chơi khác (trễ ~200 ms để luôn có 2 ảnh chụp kẹp hai bên) */
export function samplePeer(p: Peer, now: number): PeerSnap | null {
  const n = p.snaps.length;
  if (!n) return null;
  const t = now - 200;
  for (let i = n - 1; i > 0; i--) {
    const a = p.snaps[i - 1];
    const b = p.snaps[i];
    if (a.at <= t && t <= b.at) {
      const k = (t - a.at) / Math.max(1, b.at - a.at);
      let dy = b.yaw - a.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      return { ...b, x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, yaw: a.yaw + dy * k };
    }
  }
  return p.snaps[n - 1];
}
