/**
 * Làng Bến Mây · F2 cộng đồng (docs/ai-reviews/farm-map/PLAN.md mục "F2") — giao thức + lưu trữ + móc vào server.mjs.
 * Luật thuần dùng chung với client: realtime/farmnet.mjs (SINH từ lib/world/farm/farmNet.ts — đừng sửa tay).
 *
 * Danh tính: mã vườn `gid` = HMAC(muối, uid) 12 ký tự — uid lấy từ VÉ đã kiểm (ws.user), KHÔNG BAO GIỜ từ tin client; người khác
 * chỉ thấy gid + tên hiển thị. Muối = WORLD_RT_SECRET, không có (thử LAN) thì muối ngẫu nhiên lưu ở <DATA>/farm/salt.
 *
 * Tin client → server (mọi tin "fm*", ≤ 10 KB, xô token theo loại; trường lạ bỏ qua; dữ liệu sai → bỏ / fmErr, không sập):
 *   fmHi {name, av}                      → fmMe {gid, unread, help[]}     (vào cảnh farm; help = lượt tưới hộ chưa áp)
 *   fmPub {g}                            → (lưu ảnh chụp vườn; khách đang ghé nhận fmGarden mới)   ≤ 1 / 2 s
 *   fmHelpAck {ids[]}                    → (xoá lượt tưới hộ chủ đã áp)
 *   fmList {}                            → fmList {gs[{gid, name, av, on, at, crops, ripe, thirsty}]}   (≤ 24 vườn, trừ vườn mình)
 *   fmVisit {gid}                        → fmGarden {gid, name, av, g, on} | fmErr {why}   (+ fmGuest {name, on:true} cho chủ)
 *   fmBack {}                            → (rời vườn đang ghé; chủ nhận fmGuest on:false)
 *   fmWater {gid, x, z}  (x, z = ô × 2)  → fmWaterRes {x, z, ok, why?} + fmTile {gid, x, z, r} cho khách khác + fmHelp {help[]} cho chủ
 *   fmMail {to, p, x?, g?, c}            → fmMailRes {c, ok, why?, g?}   (+ fmMailNew {unread} cho người nhận đang online)
 *   fmBox {}                             → fmBox {mail[{id, from, name, p, x, g, at, read, got}]}
 *   fmRead {id} · fmDel {id}             → fmBox
 *   fmClaim {id}                         → fmClaim {id, ok, g?}   (quà chỉ nhận được MỘT lần — máy chủ giữ cờ)
 *   fmTr {op: ask, to} | {op: yes|no, from} | {op: set, items} | {op: lock|unlock|ok|cancel}
 *                                        → fmTrAsk {from, name} · fmTrNo {name} · fmTr {view} · fmTrDone {give, get} · fmTrEnd {why}
 * F2 cộng đồng (1/12):
 *   fmWood {n}                           → fmWoodRes {ok, n, why?} + fmBridge {total, top[{name, n}]} cho cả làng   (Cầu Gom Gỗ)
 *   fmLan {c}                            → fmLan {chain, d{id, c, ok, by, complete}, top} cho cả làng · lúc vào: fmLanSt {chain, recent, top}
 *   fmStall {op: open, spot, items} | {op: set, items} | {op: close} | {op: buy, spot, k}
 *                                        → fmStalls {s[{spot, id, name, items}]} cho cả làng · fmStallRes {ok, why?} · fmBuyRes {ok, k, p} ·
 *                                          fmSold {k, p, name} cho người bán   (Chợ Trải Khăn: khăn của người đang online; rời làng = gấp khăn)
 * Lưu: <DATA>/farm/gardens.json, <DATA>/farm/mail.json, <DATA>/farm/village.json (Cầu Gom Gỗ) (ghi gộp 2 s, ghi tạm rồi đổi tên). Không có tiền thật / xu được chuyển.
 * Giới hạn tin cậy (F2): túi đồ vẫn ở máy người chơi (localStorage) — máy chủ chốt LUẬT (tưới hộ, nhận quà một lần, đổi 1–1 hai
 * bước xác nhận, hạn mức) nhưng chưa chốt TỒN KHO; chuyển túi đồ lên máy chủ là việc F3 (ghi trong PLAN).
 */
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { FN, validGarden, applyHelp, gardenStats, validLetter, newTrade, tradeAct, tradeView, take, cleanFarmName, GB, woodAccept, bridgeView, LAN, lanNew, lanDrop, MKT, validStall, stallTake } from "./farmnet.mjs";

const MAX_GARDENS = 3000;
const MAX_RAW = 10 * 1024;

/**
 * @param {object} o
 * @param {string} o.DATA thư mục dữ liệu
 * @param {string} o.secret WORLD_RT_SECRET (muối mã vườn)
 * @param {Map<string, any>} o.conns id kết nối → ws
 * @param {(ws: any, m: object) => void} o.send
 * @param {(raw: string) => {text: string, empty: boolean}} o.filter lọc chữ (bộ lọc chat + từ cấm)
 * @param {(user: any) => boolean} o.canText được gõ chữ tự do (luật chat)
 */
export function createFarm(o) {
  const on = !/^(0|false|off|no)$/i.test(process.env.FARM_ENABLED ?? "1");
  if (!on) {
    console.log("[farm] TẮT (FARM_ENABLED=0)");
    return { feature: null, onMessage: () => false, onClose() {}, visitConn: () => null, health: () => ({ on: false }), shutdown() {} };
  }
  const DIR = `${o.DATA}/farm`;
  mkdirSync(DIR, { recursive: true });
  let salt = o.secret;
  if (!salt) {
    const f = `${DIR}/salt`;
    try {
      salt = existsSync(f) ? readFileSync(f, "utf8").trim() : "";
    } catch {
      salt = "";
    }
    if (!salt) {
      salt = randomBytes(18).toString("base64url");
      try {
        writeFileSync(f, salt);
      } catch {
        /* chỉ mất tính ổn định của gid giữa các lần chạy thử */
      }
    }
  }
  const gidOf = (uid) => createHmac("sha256", salt).update(`garden:${uid}`).digest("base64url").slice(0, 12);

  // ───────── lưu trữ ─────────
  /** gid → {name, av, g, at, help[{id, x, z, by, at}], log{"visitor|day": [ô]}} */
  const gardens = new Map();
  /** gid → [{id, from, name, p, x, g, at, read, got}] */
  const mail = new Map();
  const load = (file, into) => {
    try {
      if (!existsSync(file)) return;
      const obj = JSON.parse(readFileSync(file, "utf8"));
      for (const [k, v] of Object.entries(obj)) if (typeof k === "string" && k.length === 12 && v && typeof v === "object") into.set(k, v);
    } catch (e) {
      console.error("[farm] đọc lỗi", file, e?.message);
    }
  };
  /** Cầu Gom Gỗ chung: tổng gỗ + người góp (gid → {name, n}) + hạn mức ngày ("gid|ngày" → n) */
  const village = { bridge: { total: 0, by: {} }, day: {} };
  try {
    const f = `${DIR}/village.json`;
    if (existsSync(f)) {
      const v = JSON.parse(readFileSync(f, "utf8"));
      if (v?.bridge && Number.isInteger(v.bridge.total)) village.bridge.total = Math.max(0, Math.min(GB.GOAL, v.bridge.total));
      if (v?.bridge?.by && typeof v.bridge.by === "object") village.bridge.by = v.bridge.by;
      if (v?.day && typeof v.day === "object") village.day = v.day;
    }
  } catch (e) {
    console.error("[farm] đọc lỗi village.json", e?.message);
  }
  load(`${DIR}/gardens.json`, gardens);
  load(`${DIR}/mail.json`, mail);
  for (const [k, v] of gardens) if (!validGarden(v.g)) gardens.delete(k);
  let dirty = false;
  const save = () => {
    if (!dirty) return;
    dirty = false;
    try {
      // vườn quá nhiều → bỏ vườn lâu không cập nhật nhất
      if (gardens.size > MAX_GARDENS) [...gardens.entries()].sort((a, b) => a[1].at - b[1].at).slice(0, gardens.size - MAX_GARDENS).forEach(([k]) => gardens.delete(k));
      for (const [file, map] of [
        [`${DIR}/gardens.json`, gardens],
        [`${DIR}/mail.json`, mail],
      ]) {
        writeFileSync(`${file}.tmp`, JSON.stringify(Object.fromEntries(map)));
        renameSync(`${file}.tmp`, file);
      }
      const today = dayKey();
      for (const k of Object.keys(village.day)) if (!k.endsWith(today)) delete village.day[k];
      writeFileSync(`${DIR}/village.json.tmp`, JSON.stringify(village));
      renameSync(`${DIR}/village.json.tmp`, `${DIR}/village.json`);
    } catch (e) {
      console.error("[farm] ghi lỗi", e?.message);
    }
  };
  const saveTimer = setInterval(save, 2000);
  const touch = () => (dirty = true);
  const dayKey = () => new Date().toISOString().slice(0, 10);

  // ───────── kết nối ─────────
  /** gid → Set(ws) đang ở cảnh farm với danh tính này */
  const online = new Map();
  /** gid → Set(ws) đang ghé vườn này */
  const guests = new Map();
  const trades = new Map();
  /** người gửi thư hôm nay: "gid|ngày" → số thư (RAM) */
  const sent = new Map();
  const bucket = (ws, k, perSec, burst) => {
    ws.fmB ??= {};
    ws.fmB[k] ??= { tokens: burst, at: Date.now() };
    return take(ws.fmB[k], Date.now(), perSec, burst);
  };
  const add = (map, k, ws) => (map.get(k) ?? map.set(k, new Set()).get(k)).add(ws);
  const del = (map, k, ws) => {
    const s = map.get(k);
    if (!s) return;
    s.delete(ws);
    if (!s.size) map.delete(k);
  };
  const toGid = (gid, msg) => {
    for (const c of online.get(gid) ?? []) o.send(c, msg);
  };
  const unread = (gid) => (mail.get(gid) ?? []).filter((x) => !x.read).length;
  const boxOf = (gid) => ({ t: "fmBox", mail: (mail.get(gid) ?? []).map((x) => ({ id: x.id, from: x.from, name: x.name, p: x.p, x: x.x, g: x.g, at: x.at, read: !!x.read, got: !!x.got })) });

  function leaveVisit(ws) {
    const v = ws.fm?.visit;
    if (!v) return;
    ws.fm.visit = null;
    del(guests, v, ws);
    toGid(v, { t: "fmGuest", name: ws.fm.name, on: false });
  }
  function endTrade(ws, why) {
    const id = ws.fmTrade;
    const t = id ? trades.get(id) : null;
    if (!t) return;
    trades.delete(id);
    for (const cid of [t.a.id, t.b.id]) {
      const c = o.conns.get(cid);
      if (!c) continue;
      c.fmTrade = null;
      o.send(c, { t: "fmTrEnd", why: c === ws && why === "left" ? "self" : why });
    }
  }
  const sendTrade = (t) => {
    for (const cid of [t.a.id, t.b.id]) {
      const c = o.conns.get(cid);
      if (c) o.send(c, { t: "fmTr", v: tradeView(t, cid), name: o.conns.get(cid === t.a.id ? t.b.id : t.a.id)?.fm?.name ?? "" });
    }
  };
  const near = (a, b) => {
    const s = a.state;
    const q = b.state;
    return !!s && !!q && Math.hypot(s[0] - q[0], s[2] - q[2]) <= FN.TRADE_R;
  };

  const TYPES = new Set(["fmHi", "fmPub", "fmHelpAck", "fmList", "fmVisit", "fmBack", "fmWater", "fmMail", "fmBox", "fmRead", "fmDel", "fmClaim", "fmTr", "fmWood", "fmLan", "fmStall"]);

  // ───────── F2 cộng đồng: Cầu Gom Gỗ · Đèn Trôi Bến · Chợ Trải Khăn ─────────
  const toAll = (msg) => {
    for (const set of online.values()) for (const c of set) o.send(c, msg);
  };
  const bridgeTop = () =>
    Object.values(village.bridge.by)
      .filter((x) => x && typeof x.n === "number")
      .sort((a, b) => b.n - a.n)
      .slice(0, GB.TOP)
      .map((x) => ({ name: String(x.name).slice(0, FN.NAME), n: x.n }));
  const bridgeMsg = () => ({ t: "fmBridge", total: village.bridge.total, top: bridgeTop() });
  /** dòng đèn của làng (RAM): nghỉ quá LAN.IDLE thì tan, bảng đêm nay xoá */
  let lan = { chain: lanNew(0), recent: [], top: new Map(), at: Date.now(), seq: 1 };
  const lanFresh = () => {
    if (Date.now() - lan.at > LAN.IDLE) lan = { chain: lanNew(0), recent: [], top: new Map(), at: Date.now(), seq: lan.seq };
  };
  const lanTop = () => [...lan.top.entries()].sort((a, b) => b[1] - a[1]).slice(0, LAN.TOP).map(([name, n]) => ({ name, n }));
  const lanState = () => ({ t: "fmLanSt", chain: lan.chain, recent: lan.recent.map((x) => ({ id: x.id, c: x.c, ok: x.ok, by: x.by, age: Date.now() - x.at })), top: lanTop() });
  /** khăn đang trải: spot → {id (kết nối), gid, name, items} */
  const stalls = new Map();
  const stallsMsg = () => ({ t: "fmStalls", s: [...stalls.entries()].map(([spot, v]) => ({ spot, id: v.id, name: v.name, items: v.items })) });
  function closeStall(ws, tell = true) {
    let any = false;
    for (const [spot, v] of stalls)
      if (v.id === ws.id) {
        stalls.delete(spot);
        any = true;
      }
    if (any && tell) toAll(stallsMsg());
  }
  function onStall(ws, m) {
    if (!bucket(ws, "stall", 3, 6)) return;
    const me = ws.fm.gid;
    if (m.op === "open") {
      const spot = Number.isInteger(m.spot) && m.spot >= 0 && m.spot < MKT.SPOTS ? m.spot : -1;
      const items = validStall(m.items);
      if (spot < 0 || !items || !items.length) return o.send(ws, { t: "fmStallRes", ok: false, why: "bad" });
      if (!ws.room || ws.room.realm !== "farm" || ws.fm.visit) return o.send(ws, { t: "fmStallRes", ok: false, why: "away" });
      const cur = stalls.get(spot);
      if (cur && cur.id !== ws.id) return o.send(ws, { t: "fmStallRes", ok: false, why: "taken", spot });
      closeStall(ws, false);
      stalls.set(spot, { id: ws.id, gid: me, name: ws.fm.name, items });
      o.send(ws, { t: "fmStallRes", ok: true, spot });
      return toAll(stallsMsg());
    }
    if (m.op === "set") {
      const items = validStall(m.items);
      const mine = [...stalls.entries()].find(([, v]) => v.id === ws.id);
      if (!items || !mine) return o.send(ws, { t: "fmStallRes", ok: false, why: "bad" });
      if (!items.length) stalls.delete(mine[0]);
      else mine[1].items = items;
      return toAll(stallsMsg());
    }
    if (m.op === "close") return closeStall(ws);
    if (m.op === "buy") {
      const st = stalls.get(m.spot);
      if (!st || st.id === ws.id) return o.send(ws, { t: "fmBuyRes", ok: false, why: "gone", k: m.k });
      const seller = o.conns.get(st.id);
      if (!seller) {
        stalls.delete(m.spot);
        toAll(stallsMsg());
        return o.send(ws, { t: "fmBuyRes", ok: false, why: "gone", k: m.k });
      }
      if (!near(ws, seller)) return o.send(ws, { t: "fmBuyRes", ok: false, why: "far", k: m.k });
      const p = stallTake(st.items, m.k);
      if (!p) return o.send(ws, { t: "fmBuyRes", ok: false, why: "gone", k: m.k });
      if (!st.items.length) stalls.delete(m.spot);
      o.send(seller, { t: "fmSold", k: m.k, p, name: ws.fm.name });
      o.send(ws, { t: "fmBuyRes", ok: true, k: m.k, p, name: st.name });
      console.log(`[farm] chợ: ${ws.fm.name} mua ${m.k} của ${st.name} ${p} xu game`);
      return toAll(stallsMsg());
    }
  }

  function handle(ws, m) {
    if (m.t === "fmHi") {
      if (!bucket(ws, "hi", 0.5, 3)) return;
      const gid = gidOf(ws.user.uid);
      if (ws.fm?.gid && ws.fm.gid !== gid) del(online, ws.fm.gid, ws);
      ws.fm = { gid, name: cleanFarmName(m.name) || ws.user.name || "Guest", av: typeof m.av === "string" ? m.av.slice(0, 32) : "", visit: ws.fm?.visit ?? null };
      add(online, gid, ws);
      const gd = gardens.get(gid);
      if (gd) {
        gd.name = ws.fm.name;
        gd.av = ws.fm.av;
      }
      o.send(ws, { t: "fmMe", gid, unread: unread(gid), help: gd?.help ?? [] });
      lanFresh();
      o.send(ws, bridgeMsg());
      o.send(ws, lanState());
      return o.send(ws, stallsMsg());
    }
    if (!ws.fm) return o.send(ws, { t: "fmErr", why: "hi" });
    const me = ws.fm.gid;
    switch (m.t) {
      case "fmPub": {
        if (!bucket(ws, "pub", 0.5, 3)) return;
        const g = validGarden(m.g);
        if (!g) return o.send(ws, { t: "fmErr", why: "garden" });
        const old = gardens.get(me);
        gardens.set(me, { name: ws.fm.name, av: ws.fm.av, g, at: Date.now(), help: old?.help ?? [], log: old?.log ?? {} });
        touch();
        for (const c of guests.get(me) ?? []) o.send(c, { t: "fmGarden", gid: me, name: ws.fm.name, av: ws.fm.av, g, on: true });
        return;
      }
      case "fmHelpAck": {
        const gd = gardens.get(me);
        if (!gd || !Array.isArray(m.ids)) return;
        const ids = new Set(m.ids.filter((x) => typeof x === "string").slice(0, 64));
        gd.help = gd.help.filter((h) => !ids.has(h.id));
        touch();
        return;
      }
      case "fmList": {
        if (!bucket(ws, "list", 1, 3)) return;
        const all = [...gardens.entries()].filter(([k]) => k !== me);
        // đang online trước, rồi mới cập nhật gần nhất
        all.sort((a, b) => (online.has(b[0]) ? 1 : 0) - (online.has(a[0]) ? 1 : 0) || b[1].at - a[1].at);
        return o.send(ws, { t: "fmList", gs: all.slice(0, 24).map(([gid, v]) => ({ gid, name: v.name, av: v.av, on: online.has(gid), at: v.at, ...gardenStats(v.g) })) });
      }
      case "fmVisit": {
        if (!bucket(ws, "visit", 0.5, 3)) return;
        const gid = typeof m.gid === "string" ? m.gid : "";
        const gd = gardens.get(gid);
        if (!gd || gid === me) return o.send(ws, { t: "fmErr", why: "nogarden" });
        leaveVisit(ws);
        ws.fm.visit = gid;
        add(guests, gid, ws);
        const host = [...(online.get(gid) ?? [])].find((c) => c.room?.realm === "farm");
        o.send(ws, { t: "fmGarden", gid, name: gd.name, av: gd.av, g: gd.g, on: online.has(gid), conn: host?.id ?? null, left: FN.HELP_DAY - (gd.log?.[`${me}|${dayKey()}`]?.length ?? 0) });
        toGid(gid, { t: "fmGuest", name: ws.fm.name, on: true });
        return;
      }
      case "fmBack":
        return leaveVisit(ws);
      case "fmWater": {
        if (!bucket(ws, "water", 4, 6)) return;
        const gid = m.gid;
        const x = m.x;
        const z = m.z;
        if (gid !== ws.fm.visit || !Number.isInteger(x) || !Number.isInteger(z)) return o.send(ws, { t: "fmWaterRes", x, z, ok: false, why: "visit" });
        const gd = gardens.get(gid);
        if (!gd) return;
        gd.log ??= {};
        const lk = `${me}|${dayKey()}`;
        // sổ cũ hơn hôm nay: dọn
        for (const k of Object.keys(gd.log)) if (!k.endsWith(dayKey())) delete gd.log[k];
        const log = (gd.log[lk] ??= []);
        const r = applyHelp(gd.g, x, z, log);
        o.send(ws, { t: "fmWaterRes", x, z, ok: r.ok, why: r.why, left: FN.HELP_DAY - log.length });
        if (!r.ok) return;
        const h = { id: randomUUID().slice(0, 8), x, z, by: ws.fm.name, at: Date.now() };
        gd.help = [...(gd.help ?? []), h].slice(-60);
        touch();
        const row = gd.g.t.find((t) => t[0] === x && t[1] === z);
        for (const c of guests.get(gid) ?? []) if (c !== ws) o.send(c, { t: "fmTile", gid, x, z, r: row });
        toGid(gid, { t: "fmHelp", help: [h] });
        return;
      }
      case "fmMail": {
        const c = typeof m.c === "number" ? m.c : 0;
        if (!bucket(ws, "mail", 0.2, 3)) return o.send(ws, { t: "fmMailRes", c, ok: false, why: "rate" });
        const to = typeof m.to === "string" ? m.to : "";
        if (!gardens.has(to) || to === me) return o.send(ws, { t: "fmMailRes", c, ok: false, why: "to" });
        const L = validLetter(m);
        if (!L) return o.send(ws, { t: "fmMailRes", c, ok: false, why: "bad" });
        const sk = `${me}|${dayKey()}`;
        if ((sent.get(sk) ?? 0) >= FN.MAIL_DAY) return o.send(ws, { t: "fmMailRes", c, ok: false, why: "day" });
        let text = "";
        if (L.x && o.canText(ws.user)) {
          const f = o.filter(L.x);
          text = f.empty ? "" : f.text;
        }
        sent.set(sk, (sent.get(sk) ?? 0) + 1);
        if (sent.size > 5000) for (const k of sent.keys()) if (!k.endsWith(dayKey())) sent.delete(k);
        const box = mail.get(to) ?? [];
        box.unshift({ id: randomUUID().slice(0, 8), from: me, name: ws.fm.name, p: L.p, x: text, g: L.g, at: Date.now(), read: false, got: false });
        // hộp đầy: bỏ thư cũ nhất (ưu tiên giữ thư còn quà chưa nhận)
        while (box.length > FN.MAILBOX) {
          let i = box.length - 1;
          for (let k = box.length - 1; k >= 0; k--)
            if (!box[k].g || box[k].got) {
              i = k;
              break;
            }
          box.splice(i, 1);
        }
        mail.set(to, box);
        touch();
        o.send(ws, { t: "fmMailRes", c, ok: true, g: L.g, x: text });
        toGid(to, { t: "fmMailNew", unread: unread(to), name: ws.fm.name });
        return;
      }
      case "fmBox":
        if (!bucket(ws, "box", 1, 4)) return;
        return o.send(ws, boxOf(me));
      case "fmRead":
      case "fmDel": {
        if (!bucket(ws, "box", 1, 4)) return;
        const box = mail.get(me) ?? [];
        const i = box.findIndex((x) => x.id === m.id);
        if (i >= 0) {
          if (m.t === "fmRead") box[i].read = true;
          else if (!box[i].g || box[i].got) box.splice(i, 1);
          touch();
        }
        return o.send(ws, boxOf(me));
      }
      case "fmClaim": {
        if (!bucket(ws, "claim", 2, 4)) return;
        const L = (mail.get(me) ?? []).find((x) => x.id === m.id);
        if (!L || !L.g || L.got) return o.send(ws, { t: "fmClaim", id: m.id, ok: false });
        L.got = true;
        L.read = true;
        touch();
        save();
        return o.send(ws, { t: "fmClaim", id: L.id, ok: true, g: L.g });
      }
      case "fmTr":
        return onTrade(ws, m);
      case "fmWood": {
        if (!bucket(ws, "wood", 1, 3)) return o.send(ws, { t: "fmWoodRes", ok: false, why: "rate" });
        const dk = `${me}|${dayKey()}`;
        const k = woodAccept(village.bridge.total, village.day[dk] ?? 0, m.n);
        if (!k) return o.send(ws, { t: "fmWoodRes", ok: false, n: 0, why: village.bridge.total >= GB.GOAL ? "done" : Number.isInteger(m.n) && m.n > 0 ? "day" : "bad" });
        const before = bridgeView(village.bridge.total);
        village.bridge.total += k;
        village.day[dk] = (village.day[dk] ?? 0) + k;
        const row = (village.bridge.by[me] ??= { name: ws.fm.name, n: 0 });
        row.name = ws.fm.name;
        row.n += k;
        touch();
        const after = bridgeView(village.bridge.total);
        o.send(ws, { t: "fmWoodRes", ok: true, n: k, mine: row.n });
        toAll({ ...bridgeMsg(), by: ws.fm.name, n: k, up: after.stage > before.stage || after.planks > before.planks });
        return;
      }
      case "fmLan": {
        if (!bucket(ws, "lan", 0.5, 2)) return o.send(ws, { t: "fmErr", why: "lan:rate" });
        if (!ws.room || ws.room.realm !== "farm") return;
        lanFresh();
        const r = lanDrop(lan.chain, m.c);
        if (!r.valid) return o.send(ws, { t: "fmErr", why: "lan:bad" });
        lan.at = Date.now();
        const d = { id: lan.seq++, c: m.c, ok: r.ok, by: ws.fm.name, complete: r.complete };
        lan.recent.push({ ...d, at: Date.now() });
        if (lan.recent.length > LAN.KEEP) lan.recent.splice(0, lan.recent.length - LAN.KEEP);
        if (r.ok) lan.top.set(ws.fm.name, (lan.top.get(ws.fm.name) ?? 0) + 1);
        if (lan.top.size > 200) lan.top = new Map(lanTop().map((x) => [x.name, x.n]));
        toAll({ t: "fmLan", chain: lan.chain, d, top: lanTop() });
        return;
      }
      case "fmStall":
        return onStall(ws, m);
    }
  }

  function onTrade(ws, m) {
    if (!bucket(ws, "tr", 6, 10)) return;
    const op = m.op;
    if (op === "ask") {
      const to = o.conns.get(m.to);
      if (!to || to === ws || !to.fm || !ws.room || to.room !== ws.room || ws.room.realm !== "farm") return o.send(ws, { t: "fmTrEnd", why: "away" });
      if (ws.fmTrade || to.fmTrade) return o.send(ws, { t: "fmTrEnd", why: "busy" });
      if (!near(ws, to)) return o.send(ws, { t: "fmTrEnd", why: "far" });
      if (!bucket(ws, "ask", 0.2, 2)) return o.send(ws, { t: "fmTrEnd", why: "rate" });
      ws.fmAsk = { to: to.id, at: Date.now() };
      return o.send(to, { t: "fmTrAsk", from: ws.id, name: ws.fm.name });
    }
    if (op === "yes" || op === "no") {
      const from = o.conns.get(m.from);
      if (!from || from.fmAsk?.to !== ws.id || Date.now() - from.fmAsk.at > 30000) return o.send(ws, { t: "fmTrEnd", why: "expired" });
      from.fmAsk = null;
      if (op === "no") return o.send(from, { t: "fmTrNo", name: ws.fm.name });
      if (ws.fmTrade || from.fmTrade) return o.send(ws, { t: "fmTrEnd", why: "busy" });
      const t = newTrade(randomUUID().slice(0, 8), from.id, ws.id, Date.now());
      trades.set(t.id, t);
      from.fmTrade = ws.fmTrade = t.id;
      return sendTrade(t);
    }
    const t = ws.fmTrade ? trades.get(ws.fmTrade) : null;
    if (!t) return o.send(ws, { t: "fmTrEnd", why: "none" });
    if (!["set", "lock", "unlock", "ok", "cancel"].includes(op)) return;
    const r = tradeAct(t, ws.id, { op, items: m.items }, Date.now());
    if (!r.ok) return o.send(ws, { t: "fmErr", why: `trade:${r.why}` });
    if (t.stage === "cancel") return endTrade(ws, "cancel");
    if (t.stage === "done") {
      trades.delete(t.id);
      for (const [mine, other] of [
        [t.a, t.b],
        [t.b, t.a],
      ]) {
        const c = o.conns.get(mine.id);
        if (!c) continue;
        c.fmTrade = null;
        o.send(c, { t: "fmTrDone", give: mine.items, get: other.items, name: o.conns.get(other.id)?.fm?.name ?? "" });
      }
      console.log(`[farm] đổi xong ${t.id}: ${JSON.stringify(t.a.items)} ⇄ ${JSON.stringify(t.b.items)}`);
      return;
    }
    sendTrade(t);
  }

  // phiên đổi bỏ trống quá lâu → huỷ
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const t of [...trades.values()])
      if (now - t.at > FN.TRADE_IDLE) {
        const ws = o.conns.get(t.a.id) ?? o.conns.get(t.b.id);
        if (ws) endTrade(ws, "idle");
        else trades.delete(t.id);
      }
  }, 10000);

  return {
    feature: "farm",
    /** true = tin farm (đã xử lý hoặc bỏ) */
    onMessage(ws, m, len) {
      if (typeof m.t !== "string" || !TYPES.has(m.t)) return false;
      if (len > MAX_RAW || !ws.user) return true;
      try {
        handle(ws, m);
      } catch (e) {
        console.error("[farm] lỗi xử lý", m.t, e?.message);
      }
      return true;
    },
    /** rời phòng farm (kể cả đổi kênh): phiên đổi đồ kết thúc */
    onLeaveRoom(ws) {
      endTrade(ws, "left");
    },
    /** sang realm khác: thôi ghé vườn */
    onLeaveRealm(ws) {
      endTrade(ws, "left");
      leaveVisit(ws);
      closeStall(ws);
    },
    onClose(ws) {
      endTrade(ws, "left");
      leaveVisit(ws);
      closeStall(ws);
      if (ws.fm) del(online, ws.fm.gid, ws);
    },
    /** "join" với `with` = id kết nối chủ vườn đang ghé → vào chung kênh (thấy nhau trong vườn) */
    visitConn(ws, id) {
      const c = o.conns.get(id);
      return c && ws.fm?.visit && c.fm?.gid === ws.fm.visit ? c : null;
    },
    health: () => ({ on: true, gardens: gardens.size, online: online.size, trades: trades.size, bridge: village.bridge.total, stalls: stalls.size, lanterns: lan.chain.n }),
    shutdown() {
      clearInterval(saveTimer);
      clearInterval(sweep);
      dirty = true;
      save();
    },
  };
}
