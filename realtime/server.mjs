/**
 * Math World realtime server (WebSocket, no framework).
 * - Rooms per realm + channel (max 40 players): presence snapshots at 10 Hz.
 * - Voxel edits for the Wonder Expanse: validated, rate-limited, persisted to data/edits-<realm>.jsonl, broadcast.
 * - Auth: short-lived HMAC token signed by the Next.js app (WORLD_RT_SECRET). ALLOW_ANON=1 allows LAN testing.
 * - Hầm Bổ đề (realm "vault"): phòng TỔ ĐỘI ≤ 4 người vào bằng mã 4 ký tự, ghế theo uid (kết nối lại giữ ghế),
 *   câu đố do server quyết (realtime/vault.mjs, sinh từ lib/world/vault/*.ts); trạng thái gửi kèm ảnh chụp ở trường "v"
 *   (chỉ khi đổi). Bộ ảnh chụp p giữ nguyên thứ tự [id, ...state(7), name, avatar, tilt] (+ zone ở vị trí 11 khi người đó
 *   đang ở một khu khác hub của Mê cung Hoạ âm — đồ thị khu, docs/ai-reviews/siren-witch/PHASE2_PLAN.md). Cờ câu đố của đồ thị khu
 *   (tin "zf": đê / vé / mode sa mạc) giữ theo phòng "siren", gửi người vào sau.
 * - Boss / sự kiện Vùng Kỳ quan nhiều người: chỗ trận theo phòng, "chủ trận" giữ mô phỏng (bfight / bstate / bhit / bhost / bend).
 * - Chat an toàn + ping (docs/ai-reviews/coop-chat/PLAN.md § 1): "welcome" báo features; say → said (kênh w = mọi phòng,
 *   l = gần 20 m cùng khu, p = tổ Hầm Bổ đề); chữ chỉ cho tài khoản đăng nhập (khách: chat nhanh + ping); lọc + giới hạn bằng
 *   realtime/chat.mjs (sinh từ lib/world/chatRules.ts); danh sách từ cấm = tệp dữ liệu CHAT_WORDS_FILE / data/chat-words.json;
 *   ping → pinged; report → data/chat-reports.jsonl; CHAT_ENABLED=0 hoặc tệp data/chat.off tắt chat. Lịch sử chỉ trong RAM.
 * - Tổ đội khám phá cùng nhau (coop-chat § 2, luật chung realtime/party.mjs ← lib/world/party.ts): features có "party";
 *   party {op: invite|accept|decline|leave|kick|down|up|revive, id} → partyInv (lời mời) / partyRes (kết quả) / revived;
 *   mọi thay đổi → party {id, seed, leader, members[{id, name, realm, rk, on, down}]} cho từng thành viên (id null = không ở tổ).
 *   Tối đa 4, lời mời 30 s, mất kết nối giữ chỗ 30 s (kết nối lại cùng tài khoản nhận lại chỗ), vào realm thì xếp chung kênh với
 *   trưởng tổ / bạn cùng tổ; kênh chat "p" ngoài Hầm Bổ đề = tổ này (chữ vẫn theo luật chat: khách chỉ chat nhanh).
 * - Tơ nhện / thẻ mặt / kéo bạn (docs/ai-reviews/face-grapple/PLAN.md, luật chung realtime/coopnet.mjs ← lib/world/coopNet.ts):
 *   features "grapple" | "face" | "yank". gr {a:[x,y,z]} (bắn / móc) | {m:id} (móc vào bạn cùng tổ) | {} (thả) → gr {id, …} cho
 *   CÙNG PHÒNG (≤ 4 tin / s, điểm bám ≤ 60 m quanh người bắn, số hữu hạn). Thẻ mặt = MÃ SỐ NHỎ (không ảnh / URL): join {face} /
 *   face {f} → hồ sơ (peer / joined.peers có trường face). Ảnh thẻ mặt tự tải ĐÃ DUYỆT: client chỉ gửi cờ ph: 1, server chép mã
 *   từ claim "fp" của vé (web ký) vào hồ sơ (peer {…, fp}); PUT / DELETE / thu hồi ảnh qua HTTP /upload/face* (realtime/upload.mjs,
 *   docs/ai-reviews/cdn-assets/PLAN.md). yank {id} → kiểm cùng tổ, cùng phòng + khu, ≤ 34 m, người kia cho phép
 *   (yankPref {on}), không gục, hồi 4 s (người kéo) / 3 s (người bị kéo) → yanked {by, name, x, y, z} cho người bị kéo, yankRes.
 * - Nhà máy co-op (docs/ai-reviews/factory-map/PLAN.md "Giai đoạn 1 — co-op, lưu, blueprint"; realtime/factoryhost.mjs + realtime/factory.mjs
 *   sinh từ lib/world/factory/*.ts): feature "factory"; tin fj / fl / fc / fp / fr / fg / fgs → phòng authoritative 20 tick/s, nhật ký +
 *   ảnh chụp trong <DATA>/factory/, chấm chính thức trong worker. FACTORY_ENABLED=0 tắt. Client cũ không gửi các tin này.
 * - Bạn bè · online · nhắn riêng (coop-chat mục "Bạn bè · online · nhắn riêng"; realtime/friends.mjs + realtime/social.mjs sinh từ
 *   lib/world/social/*.ts): features "friends" | "dm" | "who"; tin bud / budl / who / hide / dm / dmh / dmrd / dmrep; dữ liệu SQLite
 *   <DATA>/social.db (node:sqlite). SOCIAL_ENABLED=0 hoặc tệp <DATA>/social.off tắt; DB lỗi → tự tắt, realtime vẫn chạy.
 * - Làng Bến Mây F2 (docs/ai-reviews/farm-map/PLAN.md "F2"; realtime/farm.mjs + realtime/farmnet.mjs sinh từ lib/world/farm/farmNet.ts):
 *   feature "farm"; realm "farm" có phòng chung; tin fm* (Ghé Vườn, tưới hộ, Hộp Thư Lá, đổi 1–1). FARM_ENABLED=0 tắt.
 * Never grants coins/XP — rewards only go through the web app's server actions + database.
 */
import { WebSocketServer } from "ws";
import { createHmac, timingSafeEqual, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, appendFileSync, existsSync, writeFileSync, statSync } from "node:fs";
import { createServer } from "node:http";

const PORT = Number(process.env.PORT || 2567);
const SECRET = process.env.WORLD_RT_SECRET || "";
const ALLOW_ANON = process.env.ALLOW_ANON === "1";
const MAX_PER_ROOM = 40;
/** id khu hợp lệ (đồ thị khu Mê cung Hoạ âm — cùng mẫu với lib/world/zoneId.ts ZONE_WIRE) */
const ZONE_WIRE = /^[a-z][a-z0-9_-]{0,15}$/;
/**
 * Cờ câu đố dùng chung của đồ thị khu Mê cung Hoạ âm (phòng "siren"): { dike, ticket: 0/1 — đã mở thì giữ (chốt), desert: mode 0…15 }.
 * Cùng luật với lib/world/zoneId.ts zfMerge (test: tests/world/zoneGraph.test.ts + selftest). ≤ 8 khoá mỗi phòng.
 */
const ZF_KEY = /^[a-z][a-z0-9_]{0,15}$/;
const ZF_LATCH = new Set(["dike", "ticket"]);
function zfMerge(f, k, v) {
  if (typeof k !== "string" || !ZF_KEY.test(k)) return false;
  const n = v === true ? 1 : v === false ? 0 : typeof v === "number" ? v : NaN;
  if (!Number.isInteger(n) || n < 0 || n > 15) return false;
  if (!Object.prototype.hasOwnProperty.call(f, k) && Object.keys(f).length >= 8) return false;
  if (ZF_LATCH.has(k) && f[k] === 1) return false;
  if (f[k] === n) return false;
  f[k] = n;
  return true;
}
const TICK_MS = 100;
import { newBoss, tickBoss, hitBoss, hitNode, packBoss } from "./boss.mjs";
import { newRun, seatJoin, seatLeave, tickRun, actRun, packRun, validCode, makeCode, MAX_SEATS } from "./vault.mjs";
import { validForge, expandForge, forgePivot } from "./forge.mjs";
import { BR, validFight, slotNear, pickHost, takeToken, validHit } from "./bossrelay.mjs";
import { CHAT, compileWords, filterChat, dupKey, newChatBudget, chatTake, pingTake, validSay, validPing, inLocal, pushRing, MASK, isQuick } from "./chat.mjs";
import { COOP, coopTake, validGr, grNear, validFace, validFacePhoto, validYank, yankCheck } from "./coopnet.mjs";
import { createFaceUpload } from "./upload.mjs";
import { PARTY, newPartyBook, validPartyMsg, partySeed, partyOf, partyInvite, partyDecline, partyAccept, partyLeave, partyKick, partyDrop, partyRebind, partySweep, reviveOk, partyTake } from "./party.mjs";
import { createFactoryHost } from "./factoryhost.mjs";
import { createFriends } from "./friends.mjs";
import { createFarm } from "./farm.mjs";
/** id khối lớn nhất được sửa qua mạng — khớp độ dài BLOCKS trong lib/world/blocks.ts (khối mới luôn thêm ở cuối) */
const MAX_BLOCK_ID = 21;
const DATA = process.env.DATA_DIR || "./data";
const REALMS = new Set(["hub", "valley", "expanse", "impossible", "siren", "babel", "paradox", "study", "torus", "bazaar", "coast", "farm"]);
mkdirSync(DATA, { recursive: true });

// ───────────── Chat an toàn + ping (docs/ai-reviews/coop-chat/PLAN.md § 1; quy tắc chung: realtime/chat.mjs ← lib/world/chatRules.ts) ─────────────
// Tính năng báo cho client trong "welcome" (client cũ bỏ qua trường lạ; server cũ không gửi → client ẩn / báo "chưa khả dụng").
const FEATURES = ["chat", "ping", "report", "party", "grapple", "face", "yank"];
// nhà máy co-op: tạo sau khi có sổ tổ đội (phòng theo tổ) — xem dưới "Tổ đội"; tên feature thêm vào FEATURES ở đó
// Công tắc toàn cục: CHAT_ENABLED=0 trong .env tắt chat; tạo tệp <DATA>/chat.off cũng tắt NGAY khi đang chạy (kiểm mỗi 5 s).
const CHAT_ENV_ON = !/^(0|false|off|no)$/i.test(process.env.CHAT_ENABLED ?? "1");
const CHAT_OFF_FILE = `${DATA}/chat.off`;
let chatOn = CHAT_ENV_ON && !existsSync(CHAT_OFF_FILE);
// Thử trong LAN: ALLOW_ANON=1 + ALLOW_ANON_CHAT=1 cho khách gõ chữ (mặc định khách chỉ chat nhanh + ping)
const ALLOW_ANON_CHAT = ALLOW_ANON && process.env.ALLOW_ANON_CHAT === "1";
// Danh sách từ cấm là DỮ LIỆU (không nằm trong git): CHAT_WORDS_FILE hoặc <DATA>/chat-words.json — {sub, tok, plain, acc, join, phrase, unit}
const WORDS_FILE = process.env.CHAT_WORDS_FILE || `${DATA}/chat-words.json`;
let WORDS = compileWords(null);
let wordsMtime = -1;
function loadWords() {
  try {
    const mt = existsSync(WORDS_FILE) ? statSync(WORDS_FILE).mtimeMs : 0;
    if (mt === wordsMtime) return;
    wordsMtime = mt;
    WORDS = compileWords(mt ? JSON.parse(readFileSync(WORDS_FILE, "utf8")) : null);
    console.log(`[realtime] chat words: ${WORDS.size}${WORDS.size ? "" : " (CHƯA có danh sách từ cấm — chỉ lọc liên kết / số điện thoại / ký tự lạ)"}`);
  } catch (e) {
    console.error("[realtime] chat words: lỗi đọc", WORDS_FILE, e?.message);
  }
}
loadWords();
/** khoá tắt tiếng: băm uid (không lộ uid cho người khác), ổn định qua các phiên */
const MUTE_SALT = SECRET || randomUUID();
const muteKey = (uid) => createHmac("sha256", MUTE_SALT).update(`mute:${uid}`).digest("base64url").slice(0, 10);
/** lịch sử trong RAM: kênh Thế giới (chung), kênh Tổ đội (theo tổ Hầm Bổ đề). Kênh Gần KHÔNG phát lại (lọc theo vị trí lúc nói). */
const worldLog = [];
/** tin gần đây theo mid (để báo cáo) — tối đa 600 */
const recent = new Map();
let midSeq = 0;
/** cả server: kênh Thế giới ≤ 1 tin / giây (dồn 5) */
const worldAll = { tokens: 5, at: Date.now() };
// An toàn: CHƯA có danh sách từ cấm (CHAT_WORDS_FILE / data/chat-words.json) → TẮT gõ chữ cho mọi người, chỉ còn chat nhanh + ping.
// Chỉ bỏ chặn này khi thử nghiệm: CHAT_TEXT_WITHOUT_WORDS=1.
const TEXT_WITHOUT_WORDS = /^(1|true|on|yes)$/i.test(process.env.CHAT_TEXT_WITHOUT_WORDS ?? "");
const canText = (u) => (WORDS.size > 0 || TEXT_WITHOUT_WORDS) && (u.anon ? ALLOW_ANON_CHAT : !u.demo);
const chatStateOf = (ws) => ({ t: "chatState", enabled: chatOn, text: !!ws.user && canText(ws.user), party: !!ws.room?.code || !!partyOf(book, ws.id) });

// ───────────── Xác thực ─────────────
function verify(token) {
  if (!token || typeof token !== "string") return null;
  if (token.startsWith("anon:") && ALLOW_ANON) return { uid: token.slice(5, 41) || randomUUID(), name: "Guest", demo: false, anon: true };
  const [body, sig] = token.split(".");
  if (!body || !sig || !SECRET) return null;
  const want = createHmac("sha256", SECRET).update(body).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(want);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (!p.uid || typeof p.exp !== "number" || p.exp < Date.now()) return null;
    // fp: ảnh thẻ mặt ĐÃ DUYỆT (web chỉ ký khi đã duyệt) — mã mờ, kiểm mẫu chặt
    return { uid: String(p.uid), name: String(p.name || "Player").slice(0, 24), demo: !!p.demo, anon: false, fp: validFacePhoto(p.fp) };
  } catch {
    return null;
  }
}

// ───────────── Khối đã sửa (voxel) ─────────────
/** cột chunk (m) — khớp CHUNK trong lib/world/terrain.ts (test tests/world/blockIds.test.ts) */
const CHUNK = 32;
const ckeyOf = (x, z) => `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;
const edits = new Map(); // realm -> Map("x,y,z" -> id)
/** chỉ mục theo cột chunk: realm -> Map("cx,cz" -> Map("x,y,z" -> id)) — ảnh chụp theo chunk cho người đăng ký (G6) */
const editsByChunk = new Map();
function indexEdit(realm, x, y, z, id) {
  let byC = editsByChunk.get(realm);
  if (!byC) editsByChunk.set(realm, (byC = new Map()));
  const ck = ckeyOf(x, z);
  let m = byC.get(ck);
  if (!m) byC.set(ck, (m = new Map()));
  m.set(`${x},${y},${z}`, id);
}
function loadEdits(realm) {
  if (edits.has(realm)) return edits.get(realm);
  const m = new Map();
  const f = `${DATA}/edits-${realm}.jsonl`;
  if (existsSync(f)) {
    for (const line of readFileSync(f, "utf8").split("\n")) {
      if (!line) continue;
      try {
        const [x, y, z, id] = JSON.parse(line);
        m.set(`${x},${y},${z}`, id);
      } catch {}
    }
    // Gộp lại file (bỏ bản ghi trùng)
    writeFileSync(f, [...m].map(([k, id]) => JSON.stringify([...k.split(",").map(Number), id])).join("\n") + "\n");
  }
  edits.set(realm, m);
  for (const [k, id] of m) {
    const [x, y, z] = k.split(",").map(Number);
    indexEdit(realm, x, y, z, id);
  }
  return m;
}
/** khối đã sửa trong các cột chunk "cx,cz" → mảng phẳng [x, y, z, id]* */
function editsInChunks(realm, keys) {
  loadEdits(realm);
  const byC = editsByChunk.get(realm);
  const out = [];
  if (!byC) return out;
  for (const ck of keys) {
    const m = byC.get(ck);
    if (!m) continue;
    for (const [k, id] of m) {
      const [x, y, z] = k.split(",").map(Number);
      out.push(x, y, z, id);
    }
  }
  return out;
}
function saveEdit(realm, x, y, z, id) {
  loadEdits(realm).set(`${x},${y},${z}`, id);
  indexEdit(realm, x, y, z, id);
  appendFileSync(`${DATA}/edits-${realm}.jsonl`, JSON.stringify([x, y, z, id]) + "\n");
}
const forgeAll = { tokens: 3, at: Date.now() };
/** Lưu một loạt khối (khai triển của thông điệp "forge") bằng MỘT lần ghi */
function saveEdits(realm, list) {
  const m = loadEdits(realm);
  for (const [x, y, z, id] of list) {
    m.set(`${x},${y},${z}`, id);
    indexEdit(realm, x, y, z, id);
  }
  if (list.length) appendFileSync(`${DATA}/edits-${realm}.jsonl`, list.map((e) => JSON.stringify(e)).join("\n") + "\n");
}

// ───────────── Phòng ─────────────
/** roomKey = realm#channel (tổ đội Hầm Bổ đề: vault#MÃ) */
const rooms = new Map();
/** Tổ đội Hầm Bổ đề: mã → { run, last (JSON gửi lần trước), at (lúc còn người gần nhất), tickAt } — giữ 30 phút sau khi mọi người rời */
const parties = new Map();
const PARTY_TTL = 30 * 60 * 1000;
function vaultRoom(code) {
  const key = `vault#${code}`;
  const r = rooms.get(key) ?? { key, realm: "vault", clients: new Set(), code };
  if (!rooms.has(key)) rooms.set(key, r);
  return r;
}
function pickRoom(realm, ws) {
  // tổ đội: vào chung kênh với trưởng tổ, rồi tới bạn cùng tổ (nếu kênh đó còn chỗ)
  const p = ws ? partyOf(book, ws.id) : null;
  if (p) {
    const ids = [p.leader, ...p.members.map((m) => m.id).filter((id) => id !== p.leader && id !== ws.id)];
    for (const id of ids) {
      const r = conns.get(id)?.room;
      if (r && r.realm === realm && !r.code && r.clients.size < MAX_PER_ROOM) return r;
    }
  }
  for (let ch = 1; ; ch++) {
    const key = `${realm}#${ch}`;
    const r = rooms.get(key) ?? { key, realm, clients: new Set() };
    if (!rooms.has(key)) rooms.set(key, r);
    if (r.clients.size < MAX_PER_ROOM) return r;
  }
}
function send(ws, msg) {
  if (ws.readyState === 1) ws.send(JSON.stringify(msg));
}
/** Tên tự đặt — cùng quy tắc với lib/world/playerName.ts (cleanName) */
function cleanName(raw) {
  if (typeof raw !== "string") return "";
  const s = raw.normalize("NFC").replace(/\s+/g, " ").replace(/[^\p{L}\p{M}\p{N} ._'-]/gu, "").replace(/ +/g, " ").trim();
  return Array.from(s).slice(0, 24).join("").trim();
}
/**
 * hồ sơ hiện cho người khác: tên, nhân vật 3D, mã thẻ mặt (số nhỏ đã kiểm — không có thì bỏ trường), ảnh thẻ mặt "fp" = mã
 * ảnh ĐÃ DUYỆT lấy từ VÉ của chính người đó (không bao giờ từ tin client), chỉ khi client xin dùng ảnh (ph: 1) và đang bật thẻ.
 */
function profileOf(name, m, user) {
  const face = validFace(m.face) ?? null;
  const fp = face != null && m.ph === 1 && user?.fp ? user.fp : null;
  return { name, avatar: String(m.avatar || "").slice(0, 32), ...(face != null ? { face } : {}), ...(fp ? { fp } : {}) };
}
function broadcast(room, msg, except) {
  const s = JSON.stringify(msg);
  for (const c of room.clients) if (c !== except && c.readyState === 1) c.send(s);
}
/** sửa khối: chỉ gửi người đang đăng ký cột chunk đó (client cũ không đăng ký → subs = null → nhận hết) */
function broadcastChunk(room, ck, msg, except) {
  const s = JSON.stringify(msg);
  for (const c of room.clients) if (c !== except && c.readyState === 1 && (!c.subs || c.subs.has(ck))) c.send(s);
}
// ───────────── Boss / sự kiện Vùng Kỳ quan nhiều người (mô hình "chủ trận", realtime/bossrelay.mjs) ─────────────
// room.bf: [{ fid, kind, f, host, t0, last, lastAt }] — server KHÔNG mô phỏng boss: chỉ giữ chỗ trận, chuyển tiếp trạng thái
// của chủ (bstate) cho cả phòng, đòn của khách (bhit) cho chủ, và chọn chủ mới khi chủ rời. Client cũ bỏ qua các tin này.
const slotMsg = (sl) => ({ t: "bfight", fid: sl.fid, kind: sl.kind, f: sl.f, host: sl.host, t0: sl.t0 });
function endSlot(r, sl, why) {
  r.bf = (r.bf ?? []).filter((x) => x !== sl);
  broadcast(r, { t: "bend", fid: sl.fid, r: why });
}
/** chủ rời phòng / mất kết nối → người còn lại gần tâm nhất làm chủ (hoặc kết thúc trận) */
function bossHandoff(r, gone) {
  for (const sl of [...(r.bf ?? [])]) {
    if (sl.host !== gone.id) continue;
    const cands = [...r.clients].filter((c) => c !== gone && c.state).map((c) => ({ id: c.id, x: c.state[0], z: c.state[2] }));
    const h = pickHost(sl.f.cx, sl.f.cz, cands, BR.HOST_R);
    if (!h) endSlot(r, sl, "lost");
    else {
      sl.host = h;
      sl.lastAt = Date.now();
      broadcast(r, { t: "bhost", fid: sl.fid, host: h });
    }
  }
}

function leave(ws) {
  const r = ws.room;
  if (!r) return;
  r.clients.delete(ws);
  if (r.realm === "farm") farm.onLeaveRoom(ws);
  if (r.bf?.length) bossHandoff(r, ws);
  // tổ đội: ghế chuyển cho Tiếng Vọng giữ (trừ khi cùng tài khoản còn một kết nối khác trong phòng)
  const party = r.code ? parties.get(r.code) : null;
  if (party && ws.user && ![...r.clients].some((c) => c.user?.uid === ws.user.uid)) {
    seatLeave(party.run, ws.user.uid, Date.now());
    party.at = Date.now();
  }
  broadcast(r, { t: "left", id: ws.id });
  ws.room = null;
  if (r.clients.size === 0) rooms.delete(r.key);
}

// ───────────── Chat / ping / báo cáo ─────────────
/** vào phòng: trạng thái chat + lịch sử (Thế giới; Tổ đội nếu là phòng tổ đội) */
function sendChatJoin(ws, party) {
  send(ws, chatStateOf(ws));
  if (!chatOn) return;
  const crew = party ? null : partyOf(book, ws.id);
  const list = [...worldLog, ...(party?.chat ?? []), ...((crew && partyChat.get(crew.pid)) || [])].sort((a, b) => a.at - b.at);
  if (list.length) send(ws, { t: "chatLog", list });
}
const chatErr = (ws, why, wait) => send(ws, wait ? { t: "chatErr", why, wait: Math.ceil(wait) } : { t: "chatErr", why });
function onSay(ws, m) {
  const v = validSay(m);
  if (!v) return;
  if (!chatOn) return chatErr(ws, "off");
  const r = ws.room;
  const party = r.code ? parties.get(r.code) : null;
  // kênh Tổ đội: phòng Hầm Bổ đề → tổ theo mã; ngoài ra → tổ khám phá cùng nhau (mọi realm)
  const crew = party ? null : partyOf(book, ws.id);
  if (v.ch === "p" && !party && !crew) return chatErr(ws, "party");
  let text = null;
  let key = "";
  if ("text" in v) {
    if (!canText(ws.user)) return chatErr(ws, "guest");
    text = filterChat(v.text, WORDS).text;
    if (!text.split(MASK).join("").trim()) return chatErr(ws, text ? "masked" : "empty");
    key = dupKey(text);
  }
  const now = Date.now();
  const ok = chatTake(ws.chatBudget, v.ch, now, key);
  if (!ok.ok) return chatErr(ws, ok.why, ok.wait);
  if (v.ch === "w") {
    worldAll.tokens = Math.min(5, worldAll.tokens + (now - worldAll.at) / 1000);
    worldAll.at = now;
    if (worldAll.tokens < 1) return chatErr(ws, "busy", 1000);
    worldAll.tokens -= 1;
  }
  const msg = { t: "said", mid: `${(now % 1e9).toString(36)}${(midSeq++ % 1296).toString(36)}`, id: ws.id, u: muteKey(ws.user.uid), name: ws.profile.name, ch: v.ch, ...(text != null ? { text } : { q: v.q }), at: now };
  recent.set(msg.mid, { at: now, room: r.key, uid: ws.user.uid, id: ws.id, name: msg.name, ch: v.ch, text: text ?? undefined, q: text == null ? v.q : undefined });
  if (recent.size > 600) recent.delete(recent.keys().next().value);
  const s = JSON.stringify(msg);
  if (v.ch === "w") {
    pushRing(worldLog, msg, CHAT.HISTORY);
    // mọi phòng, mọi realm
    for (const c of wss.clients) if (c.room && c.readyState === 1) c.send(s);
  } else if (v.ch === "p" && party) {
    pushRing((party.chat ??= []), msg, CHAT.HISTORY);
    for (const c of r.clients) if (c.readyState === 1) c.send(s);
  } else if (v.ch === "p") {
    if (!partyChat.has(crew.pid)) partyChat.set(crew.pid, []);
    pushRing(partyChat.get(crew.pid), msg, CHAT.HISTORY);
    for (const mb of crew.members) {
      const c = conns.get(mb.id);
      if (c?.readyState === 1) c.send(s);
    }
  } else {
    // Gần: cùng phòng, cùng khu, ≤ 20 m (người gửi luôn nhận lại — thấy bản đã lọc)
    for (const c of r.clients) if (c.readyState === 1 && (c === ws || inLocal(ws.state, ws.zone, c.state, c.zone))) c.send(s);
  }
}
function onPing(ws, m) {
  const p = validPing(m);
  const st = ws.state;
  if (!p || !st) return;
  if (Math.hypot(st[0] - p.x, st[1] - p.y, st[2] - p.z) > CHAT.PING_RANGE) return;
  if (!pingTake(ws.pingBudget, Date.now())) return;
  broadcast(ws.room, { t: "pinged", id: ws.id, name: ws.profile?.name ?? "", k: p.k, x: p.x, y: p.y, z: p.z, ...(ws.zone ? { zn: ws.zone } : {}), at: Date.now() });
}
/** báo cáo tin: ghi <DATA>/chat-reports.jsonl cho giáo viên xem (≤ 5 lần / phút mỗi kết nối, mỗi tin một lần) */
function onReport(ws, m) {
  const mid = typeof m.mid === "string" ? m.mid.slice(0, 24) : "";
  const rec = recent.get(mid);
  const now = Date.now();
  const rb = ws.repBudget;
  rb.tokens = Math.min(5, rb.tokens + ((now - rb.at) / 60000) * 5);
  rb.at = now;
  if (!rec || ws.reported.has(mid) || rb.tokens < 1) return send(ws, { t: "reported", mid, ok: false });
  rb.tokens -= 1;
  ws.reported.add(mid);
  const line = { time: new Date(now).toISOString(), msgAt: new Date(rec.at).toISOString(), room: rec.room, ch: rec.ch, senderId: rec.uid, senderName: rec.name, text: rec.text ?? null, quick: rec.q ?? null, reporterId: ws.user.uid, mid };
  try {
    appendFileSync(`${DATA}/chat-reports.jsonl`, JSON.stringify(line) + "\n");
  } catch (e) {
    console.error("[realtime] chat-reports:", e?.message);
    return send(ws, { t: "reported", mid, ok: false });
  }
  send(ws, { t: "reported", mid, ok: true });
}
// công tắc tắt chat khi đang chạy (tệp chat.off) + nạp lại danh sách từ khi tệp đổi
let hadWords = WORDS.size > 0;
setInterval(() => {
  loadWords();
  const on = CHAT_ENV_ON && !existsSync(CHAT_OFF_FILE);
  const hasWords = WORDS.size > 0;
  if (on === chatOn && hasWords === hadWords) return;
  hadWords = hasWords;
  chatOn = on;
  console.log(`[realtime] chat ${on ? "BẬT" : "TẮT"} · gõ chữ ${hasWords || TEXT_WITHOUT_WORDS ? "bật" : "tắt (chưa có danh sách từ cấm)"}`);
  for (const c of wss.clients) if (c.user) send(c, chatStateOf(c));
}, 5000);

// ───────────── Tổ đội khám phá cùng nhau (coop-chat § 2; luật chung: realtime/party.mjs ← lib/world/party.ts) ─────────────
const book = newPartyBook();
/** id kết nối → ws (tra người được mời / bạn cùng tổ) */
const conns = new Map();
/** lịch sử kênh Tổ đội (ngoài Hầm Bổ đề) theo pid — chỉ trong RAM, xoá khi tổ giải tán */
const partyChat = new Map();
/** realm / cảnh mà client báo đang ở (kể cả cảnh chưa có phòng như Thư khố) — để bạn cùng tổ biết "đang ở đâu" */
const PLACES = new Set([...REALMS, "vault", "archive"]);
const partyMsg = (p) => {
  const now = Date.now();
  return {
    t: "party",
    id: p.pid,
    seed: partySeed(p.pid),
    leader: p.leader,
    members: p.members.map((m) => {
      const c = conns.get(m.id);
      return { id: m.id, name: c?.profile?.name ?? c?.user?.name ?? "", realm: c?.place ?? "", rk: c?.room?.key ?? "", on: !m.off && !!c, down: !!c && c.downUntil > now };
    }),
  };
};
function sendParty(pid) {
  const p = book.parties.get(pid);
  if (!p) return void partyChat.delete(pid);
  // bạn bè: cùng tổ = "đã gặp" (được gửi lời mời kết bạn trong 24 h, kể cả sau khi rời tổ)
  friends.metParty(p.members.map((m) => conns.get(m.id)?.user?.uid));
  const s = JSON.stringify(partyMsg(p));
  for (const m of p.members) {
    const c = conns.get(m.id);
    if (c?.readyState === 1) c.send(s);
  }
}
/** áp kết quả của luật tổ đội: phát trạng thái cho tổ bị đổi, báo "không ở tổ" cho người bị ra, cập nhật kênh chat Tổ đội */
function applyParty(res, extra) {
  if (!res.ok) return;
  for (const pid of res.touched) sendParty(pid);
  for (const id of res.dropped) {
    const c = conns.get(id);
    if (!c) continue;
    c.downUntil = 0;
    send(c, { t: "party", id: null, ...(extra?.[id] ?? {}) });
    if (c.user) send(c, chatStateOf(c));
  }
  for (const pid of res.touched)
    for (const m of book.parties.get(pid)?.members ?? []) {
      const c = conns.get(m.id);
      if (c?.user) send(c, chatStateOf(c));
    }
  for (const pid of [...partyChat.keys()]) if (!book.parties.has(pid)) partyChat.delete(pid);
}
const partyErr = (ws, op, why, id) => send(ws, { t: "partyRes", op, ok: false, why, ...(id ? { id } : {}) });
function onParty(ws, m) {
  const v = validPartyMsg(m);
  if (!v) return;
  const now = Date.now();
  if (!partyTake(ws.partyBudget, now)) return partyErr(ws, v.op, "rate");
  const other = v.id ? conns.get(v.id) : null;
  const live = !!other && !!other.user && !!other.room && other.readyState === 1;
  if (v.op === "invite") {
    if (!live) return partyErr(ws, "invite", "gone", v.id);
    const r = partyInvite(book, ws.id, v.id, now);
    if (!r.ok) return partyErr(ws, "invite", r.why, v.id);
    send(other, { t: "partyInv", from: ws.id, name: ws.profile?.name ?? ws.user.name, ms: PARTY.INVITE_MS });
    return send(ws, { t: "partyRes", op: "invite", ok: true, id: v.id });
  }
  if (v.op === "decline") {
    const r = partyDecline(book, ws.id, v.id, now);
    if (r.ok && live) send(other, { t: "partyRes", op: "declined", ok: true, id: ws.id, name: ws.profile?.name ?? ws.user.name });
    return;
  }
  if (v.op === "accept") {
    if (!live) {
      partyDecline(book, ws.id, v.id, now);
      return partyErr(ws, "accept", "gone", v.id);
    }
    const newPid = () => {
      let pid = "";
      for (let i = 0; i < 20 && (!pid || book.parties.has(pid)); i++) pid = randomUUID().slice(0, 12);
      return pid;
    };
    const r = partyAccept(book, ws.id, v.id, now, newPid, (id) => conns.get(id)?.user?.uid ?? "");
    if (!r.ok) return partyErr(ws, "accept", r.why, v.id);
    send(ws, { t: "partyRes", op: "accept", ok: true, id: v.id });
    return applyParty(r);
  }
  if (v.op === "leave") {
    const r = partyLeave(book, ws.id);
    if (!r.ok) return partyErr(ws, "leave", r.why);
    return applyParty(r);
  }
  if (v.op === "kick") {
    const r = partyKick(book, ws.id, v.id);
    if (!r.ok) return partyErr(ws, "kick", r.why, v.id);
    return applyParty(r, { [v.id]: { kicked: true } });
  }
  const p = partyOf(book, ws.id);
  if (v.op === "down" || v.op === "up") {
    // gục / đứng dậy: chỉ có nghĩa khi ở tổ (bạn thấy dấu "kéo dậy"); hết DOWN_MS thì client tự đứng dậy như cũ
    const was = ws.downUntil > now;
    ws.downUntil = v.op === "down" && p ? now + PARTY.DOWN_MS : 0;
    if (p && was !== ws.downUntil > now) sendParty(p.pid);
    return;
  }
  if (v.op === "revive") {
    const sa = ws.state;
    const sb = other?.state;
    const ok = live && !!p && !!sa && !!sb && reviveOk({ sameParty: partyOf(book, v.id) === p, sameRoom: ws.room === other.room, sameZone: (ws.zone ?? null) === (other.zone ?? null), dist: Math.hypot(sa[0] - sb[0], sa[1] - sb[1], sa[2] - sb[2]), downUntil: other.downUntil ?? 0, now });
    if (!ok) return partyErr(ws, "revive", "gone", v.id);
    other.downUntil = 0;
    send(other, { t: "revived", by: ws.id, name: ws.profile?.name ?? ws.user.name });
    send(ws, { t: "partyRes", op: "revive", ok: true, id: v.id });
    return sendParty(p.pid);
  }
}
/** đổi realm / phòng / tên → báo lại cho cả tổ */
function partyMoved(ws) {
  const p = partyOf(book, ws.id);
  if (p) sendParty(p.pid);
  // bạn bè thấy realm mới / tên mới (gộp 1,5 s)
  friends.onPlace(ws);
}
// ───────────── Tơ nhện / thẻ mặt / kéo bạn (luật chung: realtime/coopnet.mjs ← lib/world/coopNet.ts) ─────────────
/** dây của người khác: chỉ chuyển cho cùng phòng; móc vào người → người đó phải cùng tổ, cùng phòng */
function onGr(ws, m) {
  const g = validGr(m);
  if (!g) return;
  if ("a" in g && !grNear(ws.state, g.a)) return;
  if ("m" in g) {
    const o = conns.get(g.m);
    const p = partyOf(book, ws.id);
    if (!o || o === ws || o.room !== ws.room || !p || partyOf(book, g.m) !== p) return;
  }
  if (!coopTake(ws.grBudget, Date.now(), COOP.GR_RATE, COOP.GR_BURST)) return;
  broadcast(ws.room, { t: "gr", id: ws.id, ...("a" in g ? { a: g.a } : "m" in g ? { m: g.m } : {}) }, ws);
}
/** đổi thẻ mặt (mã số nhỏ): đổi thật → phát hồ sơ mới cho cả phòng */
function onFace(ws, m) {
  const f = validFace(m.f);
  if (f === undefined) return;
  // ảnh đã duyệt: chỉ từ vé (ws.user.fp), client chỉ bật / tắt (ph: 1)
  const fp = f !== null && m.ph === 1 && ws.user?.fp ? ws.user.fp : null;
  if ((ws.profile.face ?? null) === f && (ws.profile.fp ?? null) === fp) return;
  if (!coopTake(ws.faceBudget, Date.now(), COOP.FACE_RATE, COOP.FACE_BURST)) return;
  if (f === null) delete ws.profile.face;
  else ws.profile.face = f;
  if (fp) ws.profile.fp = fp;
  else delete ws.profile.fp;
  broadcast(ws.room, { t: "peer", id: ws.id, ...ws.profile });
}
/** ảnh thẻ mặt bị thu hồi (báo cáo / từ chối / thay — web gọi /upload/face/<id>/revoke | DELETE): gỡ ngay khỏi người đang chơi */
function revokeFacePhoto(id) {
  for (const ws of conns.values()) {
    if (ws.user?.fp !== id) continue;
    ws.user.fp = null;
    if (ws.profile?.fp === id) {
      delete ws.profile.fp;
      if (ws.room) broadcast(ws.room, { t: "peer", id: ws.id, ...ws.profile });
    }
  }
}
/** PUT ảnh thẻ mặt từ web app (realtime/upload.mjs): thư mục ghi được FACE_UPLOAD_DIR (compose: ./assets/u/faces) */
const faceUpload = createFaceUpload({ secret: SECRET, dir: process.env.FACE_UPLOAD_DIR || "", onRevoke: revokeFacePhoto });
/** kéo bạn cùng tổ về phía mình: server quyết (cùng tổ / phòng / khu, tầm, cho phép, hồi chiêu), người bị kéo tự áp chuyển động */
function onYank(ws, m) {
  const v = validYank(m);
  if (!v) return;
  const now = Date.now();
  const res = (why) => send(ws, { t: "yankRes", ok: !why, id: v.id, ...(why ? { why } : {}) });
  if (!coopTake(ws.yankBudget, now, COOP.YANK_RATE, COOP.YANK_BURST)) return res("rate");
  const o = conns.get(v.id);
  const p = partyOf(book, ws.id);
  const sa = ws.state;
  const sb = o?.state;
  const why = yankCheck({
    self: o === ws,
    live: !!o && !!o.room && o.readyState === 1 && !!sb,
    sameParty: !!p && partyOf(book, v.id) === p,
    sameRoom: !!o && o.room === ws.room,
    sameZone: (ws.zone ?? null) === (o?.zone ?? null),
    dist: sa && sb ? Math.hypot(sa[0] - sb[0], sa[1] - sb[1], sa[2] - sb[2]) : NaN,
    off: !!o?.yankOff,
    down: !!o && o.downUntil > now,
    now,
    lastAt: ws.yankAt,
    targetAt: o?.yankedAt ?? -1e15,
  });
  if (why) return res(why);
  ws.yankAt = now;
  o.yankedAt = now;
  send(o, { t: "yanked", by: ws.id, name: ws.profile?.name ?? ws.user.name, x: sa[0], y: sa[1], z: sa[2] });
  res(null);
}

// dọn lời mời hết hạn + người mất kết nối quá hạn giữ chỗ (mỗi giây)
setInterval(() => applyParty({ ok: true, ...partySweep(book, Date.now()) }), 1000);

// ───────────── Nhà máy co-op (realtime/factoryhost.mjs) ─────────────
const factory = createFactoryHost({
  DATA,
  // tên hiện cho bạn cùng phòng: tên tự đặt gửi kèm (lọc như join) → hồ sơ realm → tên tài khoản
  nameOf: (ws, m) => cleanName(m?.name) || ws.profile?.name || ws.user?.name || "Player",
  partyIdOf: (ws) => partyOf(book, ws.id)?.pid ?? null,
  // khoá người chơi trong nhật ký = băm uid có muối (ổn định qua khởi động lại để khử trùng lặp / giữ ghế)
  salt: SECRET || "factory-dev",
});
if (factory.feature) FEATURES.push(factory.feature);

// ───────────── Bạn bè · online · nhắn riêng (realtime/friends.mjs) ─────────────
const ALLOW_ANON_SOCIAL = ALLOW_ANON && process.env.ALLOW_ANON_SOCIAL === "1";
const friends = await createFriends({
  DATA,
  secret: SECRET,
  anonSocial: ALLOW_ANON_SOCIAL,
  conns,
  send,
  sameParty: (a, b) => {
    const p = partyOf(book, a.id);
    return !!p && partyOf(book, b.id) === p;
  },
  // nhắn riêng dùng CHUNG bộ lọc chat (từ cấm, liên kết, số điện thoại, ký tự ẩn), tối đa 300 ký tự
  filter: (raw) => {
    const text = filterChat(raw, WORDS, 300).text;
    return { text, key: dupKey(text), empty: !text.split(MASK).join("").trim() };
  },
  isQuick,
  // gõ chữ trong tin nhắn riêng: cùng luật với chat (có danh sách từ cấm, chat đang bật, không phải demo / khách)
  canText: (u) => chatOn && canText(u),
});
FEATURES.push(...friends.features);
// Làng Bến Mây F2 (realtime/farm.mjs): chữ trong thư lá dùng CHUNG bộ lọc + luật gõ chữ của chat
const farm = createFarm({ DATA, secret: SECRET, conns, send, filter: (raw) => {
  const text = filterChat(raw, WORDS, 120).text;
  return { text, empty: !text.split(MASK).join("").trim() };
}, canText: (u) => chatOn && canText(u) });
if (farm.feature) FEATURES.push(farm.feature);
for (const sig of ["SIGTERM", "SIGINT"])
  process.on(sig, () => {
    // dừng gọn: chốt ảnh chụp mọi phòng nhà máy rồi thoát
    try {
      factory.shutdown();
      friends.shutdown();
      farm.shutdown();
    } finally {
      process.exit(0);
    }
  });

// ───────────── HTTP (kiểm tra sức khoẻ) + WebSocket ─────────────
const http = createServer((req, res) => {
  if (faceUpload(req, res)) return;
  if (req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size, players: [...rooms.values()].reduce((s, r) => s + r.clients.size, 0), factory: factory.health(), social: friends.health(), farm: farm.health() }));
    return;
  }
  res.writeHead(404);
  res.end();
});
const wss = new WebSocketServer({ server: http, maxPayload: 16 * 1024 });

wss.on("connection", (ws) => {
  ws.id = randomUUID().slice(0, 8);
  ws.alive = true;
  ws.user = null;
  ws.state = null;
  ws.zone = null;
  ws.editBudget = { tokens: 10, at: Date.now() };
  ws.forgeBudget = { tokens: 2, at: Date.now() };
  ws.chatBudget = newChatBudget();
  ws.pingBudget = { at: -1e15 };
  ws.repBudget = { tokens: 5, at: Date.now() };
  ws.reported = new Set();
  ws.partyBudget = { tokens: PARTY.OP_BURST, at: Date.now() };
  ws.downUntil = 0;
  ws.place = "";
  ws.grBudget = { tokens: COOP.GR_BURST, at: Date.now() };
  ws.faceBudget = { tokens: COOP.FACE_BURST, at: Date.now() };
  ws.yankBudget = { tokens: COOP.YANK_BURST, at: Date.now() };
  ws.yankAt = -1e15;
  ws.yankedAt = -1e15;
  ws.yankOff = false;
  conns.set(ws.id, ws);
  ws.on("pong", () => (ws.alive = true));
  ws.on("message", (raw) => {
    let m;
    try {
      m = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (m.t === "hello") {
      const user = verify(m.token);
      if (!user) return send(ws, { t: "error", error: "auth" }), ws.close(4001, "auth");
      const first = !ws.user;
      ws.user = user;
      send(ws, { t: "welcome", id: ws.id, features: FEATURES });
      // kết nối lại trong thời gian giữ chỗ → nhận lại chỗ trong tổ (id kết nối mới)
      const pid = first ? partyRebind(book, user.uid, ws.id, Date.now()) : null;
      if (pid) sendParty(pid);
      if (first) friends.onHello(ws);
      return send(ws, chatStateOf(ws));
    }
    if (!ws.user) return;
    if (friends.onMessage(ws, m, raw.length)) return;
    if (farm.onMessage(ws, m, raw.length)) return;
    if (typeof m.t === "string" && m.t[0] === "f" && factory.onMessage(ws, m, raw.length)) return;
    if (m.t === "leave") return leave(ws);
    if (m.t === "join" && m.realm === "vault") {
      // Hầm Bổ đề: code "new" = lập tổ đội mới; mã hợp lệ = vào tổ đội có sẵn (kể cả kết nối lại)
      const now = Date.now();
      let code = null;
      if (m.code === "new") {
        for (let i = 0; i < 50 && (!code || parties.has(code)); i++) code = makeCode(Math.random);
        if (!code || parties.has(code)) return send(ws, { t: "vault", error: "busy" });
        parties.set(code, { run: newRun(code, (Math.random() * 2 ** 31) | 0, now), last: "", at: now, tickAt: now });
      } else if (validCode(m.code)) code = m.code;
      const party = code ? parties.get(code) : null;
      if (!party) return send(ws, { t: "vault", error: "nocode", code: typeof m.code === "string" ? m.code.slice(0, 4) : "" });
      const humans = new Set([...(rooms.get(`vault#${code}`)?.clients ?? [])].filter((c) => c !== ws).map((c) => c.user?.uid));
      if (!humans.has(ws.user.uid) && humans.size >= MAX_SEATS) return send(ws, { t: "vault", error: "full", code });
      const name = cleanName(m.name) || ws.user.name;
      leave(ws);
      ws.state = null;
      ws.tilt = null;
      ws.zone = null;
      const seat = seatJoin(party.run, ws.user.uid, name, now);
      if (seat < 0) return send(ws, { t: "vault", error: "full", code });
      const r = vaultRoom(code);
      ws.room = r;
      r.clients.add(ws);
      party.at = now;
      party.last = "";
      ws.profile = profileOf(name, m, ws.user);
      ws.vaultBudget = { tokens: 20, at: now };
      ws.place = "vault";
      send(ws, { t: "joined", room: r.key, peers: [...r.clients].filter((c) => c !== ws && c.state).map((c) => ({ id: c.id, ...c.profile, s: c.state })), edits: [] });
      send(ws, { t: "vault", code, seat, s: packRun(party.run) });
      sendChatJoin(ws, party);
      broadcast(r, { t: "peer", id: ws.id, ...ws.profile }, ws);
      partyMoved(ws);
      return;
    }
    if (m.t === "va" && ws.room?.code && m.a && typeof m.a === "object") {
      // động từ Hầm Bổ đề: ≤ 20 / giây; hợp lệ hay không do vault.mjs quyết (vị trí, pha, nghỉ, kẹp số)
      const party = parties.get(ws.room.code);
      if (!party) return;
      const now = Date.now();
      const vb = ws.vaultBudget;
      vb.tokens = Math.min(20, vb.tokens + ((now - vb.at) / 1000) * 20);
      vb.at = now;
      if (vb.tokens < 1) return;
      vb.tokens -= 1;
      const seat = party.run.seats.findIndex((x) => x.uid === ws.user.uid);
      if (seat < 0) return;
      const st = ws.state;
      actRun(party.run, seat, m.a, now, st ? [st[0], st[1], st[2]] : null);
      return;
    }
    if (m.t === "join") {
      if (!REALMS.has(m.realm)) {
        // cảnh chưa có phòng (Thư khố): chỉ ghi nhận chỗ cho tổ đội (giữ nguyên phòng như trước)
        if (PLACES.has(m.realm) && ws.place !== m.realm) {
          ws.place = m.realm;
          partyMoved(ws);
        }
        return;
      }
      leave(ws);
      if (m.realm !== "farm") farm.onLeaveRealm(ws);
      ws.place = m.realm;
      // "Đi tới" bạn bè (with = id kết nối của bạn): vào chung kênh nếu đúng là bạn, cùng realm, kênh còn chỗ
      const fw = m.with ? (friends.friendConn(ws, m.with) ?? farm.visitConn(ws, m.with)) : null;
      const fr = fw?.room;
      const r = fr && fr.realm === m.realm && !fr.code && fr.clients.size < MAX_PER_ROOM ? fr : pickRoom(m.realm, ws);
      ws.room = r;
      r.clients.add(ws);
      ws.profile = profileOf(cleanName(m.name) || ws.user.name, m, ws.user);
      // G6: client mới gửi sub: true → nhận khối theo cột chunk đăng ký ("sub" / "chunks"); client cũ nhận toàn bộ như trước
      ws.subs = r.realm === "expanse" && m.sub === true ? new Set() : null;
      ws.subBudget = { tokens: 8, at: Date.now() };
      send(ws, {
        t: "joined",
        room: r.key,
        peers: [...r.clients].filter((c) => c !== ws && c.state).map((c) => ({ id: c.id, ...c.profile, s: c.state })),
        edits: r.realm === "expanse" && !ws.subs ? [...loadEdits("expanse")].map(([k, id]) => [...k.split(",").map(Number), id]) : [],
      });
      broadcast(r, { t: "peer", id: ws.id, ...ws.profile }, ws);
      // boss / sự kiện Vùng Kỳ quan đang diễn ra → gửi chỗ trận + trạng thái gần nhất (người vào sau thấy ngay)
      for (const sl of r.bf ?? []) {
        send(ws, slotMsg(sl));
        if (sl.last) send(ws, sl.last);
      }
      ws.bfBudget = { tokens: 2, at: Date.now() };
      ws.bsBudget = { tokens: 12, at: Date.now() };
      ws.bhBudget = { tokens: 12, at: Date.now() };
      // Phó bản: boss do server giữ (máu theo số người lúc mở trận)
      if (r.realm === "siren" && (!r.boss || r.boss.deadAt)) r.boss = newBoss(r.clients.size, Date.now());
      ws.hitBudget = { tokens: 12, at: Date.now() };
      // cờ câu đố của đồ thị khu (đê đã hạ, vé đã mở, mode sa mạc) → người vào sau thấy ngay; client cũ bỏ qua tin "zf"
      ws.zfBudget = { tokens: 4, at: Date.now() };
      if (r.realm === "siren" && r.zf && Object.keys(r.zf).length) send(ws, { t: "zf", f: r.zf });
      sendChatJoin(ws, null);
      partyMoved(ws);
      return;
    }
    if (m.t === "say" && ws.room && ws.profile) return onSay(ws, m);
    if (m.t === "ping" && ws.room) return onPing(ws, m);
    if (m.t === "report") return onReport(ws, m);
    if (m.t === "party") return onParty(ws, m);
    if (m.t === "gr" && ws.room) return onGr(ws, m);
    if (m.t === "face" && ws.room && ws.profile) return onFace(ws, m);
    if (m.t === "yank" && ws.room) return onYank(ws, m);
    if (m.t === "yankPref") return void (ws.yankOff = m.on === false);
    if (m.t === "name" && ws.room && ws.profile) {
      // Đổi tên: phát tối đa 1 lần / 2 s; gõ dồn trong cửa sổ đó → giữ tên MỚI NHẤT, phát khi hết cửa sổ (không mất tên cuối)
      ws.pendingName = cleanName(m.name) || ws.user.name;
      const wait = 2000 - (Date.now() - (ws.renamedAt || 0));
      const apply = () => {
        ws.renameTimer = null;
        if (!ws.room || !ws.profile || ws.pendingName == null) return;
        ws.renamedAt = Date.now();
        ws.profile.name = ws.pendingName;
        ws.pendingName = null;
        broadcast(ws.room, { t: "peer", id: ws.id, ...ws.profile });
        partyMoved(ws);
      };
      if (wait <= 0) apply();
      else if (!ws.renameTimer) ws.renameTimer = setTimeout(apply, wait);
      return;
    }
    if (m.t === "bh" && ws.room?.boss) {
      // Đòn đánh vào boss: giới hạn 12 đòn/giây, sát thương ≤ 150 mỗi đòn (chống gian lận thô)
      const now = Date.now();
      const hb = ws.hitBudget;
      hb.tokens = Math.min(12, hb.tokens + ((now - hb.at) / 1000) * 12);
      hb.at = now;
      if (hb.tokens < 1) return;
      hb.tokens -= 1;
      const d = Math.max(0, Math.min(150, Number(m.d) || 0));
      if (m.n === 0 || m.n === 1) hitNode(ws.room.boss, m.n, d, now);
      else hitBoss(ws.room.boss, d, now);
      return;
    }
    if (m.t === "zf" && ws.room?.realm === "siren" && ws.zfBudget) {
      // cờ câu đố dùng chung (≤ 4 tin / giây): hợp lệ + đổi thật → phát cho cả phòng (kể cả người gửi — xác nhận)
      const now = Date.now();
      const zb = ws.zfBudget;
      zb.tokens = Math.min(4, zb.tokens + ((now - zb.at) / 1000) * 4);
      zb.at = now;
      if (zb.tokens < 1) return;
      zb.tokens -= 1;
      ws.room.zf ??= {};
      if (zfMerge(ws.room.zf, m.k, m.v)) broadcast(ws.room, { t: "zf", f: ws.room.zf });
      return;
    }
    if (m.t === "s" && ws.room && Array.isArray(m.s) && m.s.length <= 10) {
      if (typeof m.s[7] === "string" && ws.profile) ws.profile.avatar = m.s[7].slice(0, 32);
      // s[8]: quaternion hướng "lên" (trọng lực kỳ dị) — 4 số hữu hạn trong [−1, 1], gần đơn vị; còn lại = thẳng
      const tq = m.s[8];
      ws.tilt = Array.isArray(tq) && tq.length === 4 && tq.every((v) => Number.isFinite(v) && Math.abs(v) <= 1) && Math.abs(Math.hypot(...tq) - 1) < 0.05 ? tq.map((v) => Math.round(v * 1000) / 1000) : null;
      // s[9]: id khu của đồ thị khu Mê cung Hoạ âm (lib/world/zoneId.ts — cùng mẫu); thiếu / bậy = hub (gói cũ 9 phần tử vẫn hợp lệ)
      ws.zone = typeof m.s[9] === "string" && ZONE_WIRE.test(m.s[9]) && m.s[9] !== "hub" ? m.s[9] : null;
      // s = [x, y, z, yaw, pose, emote, expression]
      const [x, y, z, yaw] = m.s.map(Number);
      if (![x, y, z, yaw].every(Number.isFinite) || Math.abs(x) > 1e5 || Math.abs(z) > 1e5 || Math.abs(y) > 500) return;
      ws.state = [Math.round(x * 100) / 100, Math.round(y * 100) / 100, Math.round(z * 100) / 100, Math.round(yaw * 100) / 100, String(m.s[4] || "idle").slice(0, 8), m.s[5] ? String(m.s[5]).slice(0, 32) : null, m.s[6] ? String(m.s[6]).slice(0, 12) : null];
      return;
    }
    if (m.t === "sub" && ws.room?.realm === "expanse" && ws.subs) {
      // đăng ký / huỷ cột chunk: a = thêm, d = bỏ ([[cx, cz]…], ≤ 128 mỗi tin, ≤ 400 đang giữ, ≤ 4 tin / giây dồn 8)
      const now = Date.now();
      const sb = ws.subBudget;
      sb.tokens = Math.min(8, sb.tokens + ((now - sb.at) / 1000) * 4);
      sb.at = now;
      if (sb.tokens < 1) return;
      sb.tokens -= 1;
      const ok = (v) => Array.isArray(v) && v.length === 2 && v.every((n) => Number.isInteger(n) && Math.abs(n) < 1e5);
      const del = Array.isArray(m.d) ? m.d.slice(0, 128).filter(ok) : [];
      for (const [cx, cz] of del) ws.subs.delete(`${cx},${cz}`);
      const add = [];
      for (const v of Array.isArray(m.a) ? m.a.slice(0, 128) : []) {
        if (!ok(v) || ws.subs.size >= 400) continue;
        const ck = `${v[0]},${v[1]}`;
        if (ws.subs.has(ck)) continue;
        ws.subs.add(ck);
        add.push(ck);
      }
      if (add.length) send(ws, { t: "chunks", c: add.map((k) => k.split(",").map(Number)), e: editsInChunks("expanse", add) });
      return;
    }
    if (m.t === "bfight" && ws.room?.realm === "expanse" && ws.bfBudget) {
      // triệu hồi: ≤ 1 lần / 3 s (dồn 2); phải đứng gần tâm; gần trận đang có (GAP_R) → trả trận đó (người gửi vào làm khách)
      const r = ws.room;
      const now = Date.now();
      const f = validFight(m.f);
      const st = ws.state;
      if (!f || !st || Math.hypot(st[0] - f.cx, st[2] - f.cz) > BR.SUMMON_R) return;
      if (!takeToken(ws.bfBudget, now, 1 / 3, 2)) return;
      r.bf = r.bf ?? [];
      const near = slotNear(r.bf.map((x) => x.f), f.cx, f.cz, BR.GAP_R);
      if (near >= 0) {
        const sl = r.bf[near];
        send(ws, slotMsg(sl));
        if (sl.last) send(ws, sl.last);
        return;
      }
      if (r.bf.length >= BR.MAX_SLOTS) return send(ws, { t: "bfight", error: "full", kind: f.kind, seed: f.seed });
      const sl = { fid: randomUUID().slice(0, 8), kind: f.kind, f, host: ws.id, t0: now, last: null, lastAt: now };
      r.bf.push(sl);
      broadcast(r, slotMsg(sl));
      return;
    }
    if (m.t === "bstate" && ws.room?.bf && ws.bsBudget) {
      // trạng thái của chủ trận: ≤ 12 / giây, ≤ STATE_MAX byte → lưu (cho người vào sau) + phát cho cả phòng
      const sl = ws.room.bf.find((x) => x.fid === m.fid);
      if (!sl || sl.host !== ws.id || !m.s || typeof m.s !== "object") return;
      if (!takeToken(ws.bsBudget, Date.now(), 12, 12)) return;
      if (JSON.stringify(m.s).length > BR.STATE_MAX) return;
      sl.last = { t: "bstate", fid: sl.fid, at: Date.now(), s: m.s };
      sl.lastAt = Date.now();
      broadcast(ws.room, sl.last, ws);
      return;
    }
    if (m.t === "bhit" && ws.room?.bf && ws.bhBudget) {
      // đòn của khách → chỉ chủ trận nhận (chủ áp hệ số giáp / pha như khi chơi một mình)
      const sl = ws.room.bf.find((x) => x.fid === m.fid);
      const h = validHit(m);
      const st = ws.state;
      if (!sl || !h || sl.host === ws.id || !st || Math.hypot(st[0] - sl.f.cx, st[2] - sl.f.cz) > BR.HIT_R) return;
      if (!takeToken(ws.bhBudget, Date.now(), 12, 12)) return;
      for (const c of ws.room.clients) if (c.id === sl.host) send(c, { t: "bhit", fid: sl.fid, k: h.k, d: h.d, from: ws.id });
      return;
    }
    if (m.t === "bend" && ws.room?.bf) {
      const sl = ws.room.bf.find((x) => x.fid === m.fid);
      if (!sl || sl.host !== ws.id) return;
      endSlot(ws.room, sl, m.r === "win" ? "win" : "retreat");
      return;
    }
    if (m.t === "edit" && ws.room?.realm === "expanse") {
      if (ws.user.demo) return send(ws, { t: "error", error: "demo" });
      const now = Date.now();
      const b = ws.editBudget;
      b.tokens = Math.min(10, b.tokens + ((now - b.at) / 1000) * 6); // 6 khối/giây, dồn tối đa 10
      b.at = now;
      if (b.tokens < 1) return;
      b.tokens -= 1;
      const [x, y, z, id] = (m.e || []).map(Number);
      if (![x, y, z, id].every(Number.isInteger) || y < -40 || y > 80 || id < 0 || id > MAX_BLOCK_ID) return;
      // Chỉ sửa trong tầm với của chính người chơi (chống sửa từ xa)
      const s = ws.state;
      if (s && Math.hypot(s[0] - x, s[2] - z) > 16) return;
      saveEdit("expanse", x, y, z, id);
      broadcastChunk(ws.room, ckeyOf(x, z), { t: "edit", e: [x, y, z, id] }, ws);
    }
    if (m.t === "forge" && ws.room?.realm === "expanse") {
      // Lò rèn Ma trận: MỘT thông điệp cho cả phép biến đổi (thay hàng trăm "edit" bị giới hạn 6/s).
      // Kiểm (ma trận −2…2, ≤ 441 ô nguồn trong hộp đế, id hợp lệ), phải đứng gần đế, ≤ 1 lần / 2 s (dồn 2). Server khai triển
      // y như client (realtime/forge.mjs sinh từ lib/world/matrixForge.ts), LƯU từng khối (người vào sau nhận trong "joined"), phát op.
      if (ws.user.demo) return send(ws, { t: "error", error: "demo" });
      const now = Date.now();
      const fb = ws.forgeBudget;
      fb.tokens = Math.min(2, fb.tokens + ((now - fb.at) / 1000) * 0.5);
      fb.at = now;
      // cả server: ≤ 3 lần rèn / giây (khai triển xấu nhất ~40 ms CPU)
      forgeAll.tokens = Math.min(3, forgeAll.tokens + ((now - forgeAll.at) / 1000) * 3);
      forgeAll.at = now;
      const op = validForge(m, MAX_BLOCK_ID);
      if (!op || fb.tokens < 1 || forgeAll.tokens < 1) return;
      const s = ws.state;
      const p = forgePivot(op.y);
      if (!s || Math.hypot(s[0] - p.x, s[2] - p.z) > 16 || Math.abs(s[1] - op.y) > 24) return;
      fb.tokens -= 1;
      forgeAll.tokens -= 1;
      saveEdits("expanse", expandForge(op));
      broadcast(ws.room, { t: "forge", m: op.m, y: op.y, c: op.c }, ws);
    }
  });
  ws.on("close", () => {
    if (ws.renameTimer) clearTimeout(ws.renameTimer);
    leave(ws);
    factory.onClose(ws);
    conns.delete(ws.id);
    friends.onClose(ws);
    farm.onClose(ws);
    // tổ đội: giữ chỗ 30 s (kết nối lại cùng tài khoản nhận lại), trưởng tổ chuyển cho người còn kết nối
    applyParty(partyDrop(book, ws.id, Date.now()));
  });
});

// Ảnh chụp trạng thái 10 Hz cho từng phòng
setInterval(() => {
  for (const r of rooms.values()) {
    const list = [];
    // id khu chỉ thêm ở vị trí 11 khi có (người ở hub giữ dòng 11 phần tử như cũ)
    for (const c of r.clients) if (c.state) list.push(c.zone ? [c.id, ...c.state, c.profile?.name ?? "", c.profile?.avatar ?? "", c.tilt ?? null, c.zone] : [c.id, ...c.state, c.profile?.name ?? "", c.profile?.avatar ?? "", c.tilt ?? null]);
    // chủ trận im lặng quá lâu (treo tab) → huỷ trận
    if (r.bf?.length) {
      const now = Date.now();
      for (const sl of [...r.bf]) if (now - sl.lastAt > BR.STALE_MS) endSlot(r, sl, "lost");
    }
    if (r.boss) {
      const now = Date.now();
      tickBoss(r.boss, now);
      // Boss chết: 20 s sau mở trận mới cho người còn trong phòng
      if (r.boss.deadAt && now - r.boss.deadAt > 20000) r.boss = newBoss(r.clients.size, now);
    }
    // Hầm Bổ đề: tick câu đố bằng vị trí đã nhận; gửi trạng thái (trường v) chỉ khi đổi
    let v = null;
    const party = r.code ? parties.get(r.code) : null;
    if (party) {
      const now = Date.now();
      const ext = party.run.seats.map((s) => {
        if (!s.uid) return null;
        for (const c of r.clients) if (c.user?.uid === s.uid && c.state) return [c.state[0], c.state[1], c.state[2]];
        return null;
      });
      tickRun(party.run, ext, now, (now - party.tickAt) / 1000);
      party.tickAt = now;
      party.at = now;
      const json = JSON.stringify(packRun(party.run));
      if (json !== party.last) {
        party.last = json;
        v = json;
      }
    }
    if (list.length || v) {
      const base = JSON.stringify({ t: "snap", at: Date.now(), p: list, ...(r.boss ? { b: packBoss(r.boss) } : {}) });
      const msg = v ? base.slice(0, -1) + ',"v":' + v + "}" : base;
      for (const c of r.clients) if (c.readyState === 1) c.send(msg);
    }
  }
  // tổ đội bỏ trống quá 30 phút → xoá
  const now = Date.now();
  for (const [code, p] of parties) if (!rooms.has(`vault#${code}`) && now - p.at > PARTY_TTL) parties.delete(code);
}, TICK_MS);

// Heartbeat 20 s: đóng kết nối chết (proxy / tunnel cắt kết nối im lặng)
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) {
      ws.terminate();
      continue;
    }
    ws.alive = false;
    ws.ping();
  }
}, 20000);

http.listen(PORT, () => console.log(`[realtime] listening on :${PORT} anon=${ALLOW_ANON}`));
