/**
 * Bạn bè · online · nhắn riêng (docs/ai-reviews/coop-chat/PLAN.md mục "Bạn bè · online · nhắn riêng") — giao thức + móc vào server.mjs.
 * Luật / lưu trữ / nghiệp vụ: realtime/social.mjs (SINH từ lib/world/social/*.ts). Dữ liệu: ${DATA_DIR}/social.db (SQLite qua
 * node:sqlite — có sẵn trong Node ≥ 22.5, không gói native). Mọi truy cập dữ liệu qua interface SocialStore (đổi sang Postgres:
 * realtime/README.md).
 *
 * Tin client → server (mỗi khung ≤ 2 KB, ≤ 10 tin xã hội / s mỗi kết nối, trường lạ bị bỏ qua — KHÔNG đọc uid / tên từ tin):
 *   bud {op: invite (id kết nối) | accept | decline | cancel | remove | unblock (k) | block (id hoặc k)} → budRes {op, ok, why?, name?}
 *   budl {} → budl {friends[{k, name, on, realm?, id?, seen?, unread?}], inv[{k, name, at}], out[…], blocked[{k, name}], hidden, max}
 *   who {pg} → who {n: {realm: số}, tot, pg, pages, list[{name, realm, fr?}]}          hide {on} → hide {on} (+ báo bạn bè)
 *   dm {k, text | q, c} → dmAck {c, ok, why?, m?} (+ dm {m} tới người nhận)   dmh {k, b?} → dmh {k, list, more}
 *   dmrd {k} (đã đọc)      dmrep {id} → dmrep {id, ok} (ghi <DATA>/chat-reports.jsonl kèm ngữ cảnh)
 * Server → client: socState {on, acct} · pres {k, name, on, realm?, id?, seen?} · budInv {k, name} · socErr {why}.
 * ("fr" / "frl" của bản gợi ý bị nhà máy dùng — mọi tin bắt đầu bằng "f" đi qua factory.onMessage — nên dùng họ "bud*".)
 *
 * An toàn: chỉ tài khoản đăng nhập (vé HMAC) không phải demo / khách; hạn mức trước mọi truy cập DB; chặn kiểm ở server;
 * người ẩn online không lộ ở API nào; DB lỗi / bị xoá → tự tắt (socState on:false), realtime vẫn chạy, thử mở lại sau
 * SOCIAL_RETRY_MS; công tắc SOCIAL_ENABLED=0 hoặc tệp <DATA>/social.off.
 */
import { createHmac } from "node:crypto";
import { existsSync, appendFileSync, statSync } from "node:fs";
import { SOCIAL, takeRate, isFriendKey, validBud, validWho, validHide, validDm, validDmh, validDmRead, validDmReport, presenceView, whoSnapshot, whoPage, safeName, SqliteSocialStore, newActor, inviteOp, acceptOp, declineOp, cancelOp, removeOp, blockOp, unblockOp, dmOp, historyOp, reportCtx } from "./social.mjs";

export const SOCIAL_TYPES = new Set(["bud", "budl", "who", "hide", "dm", "dmh", "dmrd", "dmrep"]);
const FEATURES = ["friends", "dm", "who"];

/**
 * @param {object} o
 * @param {string} o.DATA thư mục dữ liệu
 * @param {string} o.secret muối khoá bạn (WORLD_RT_SECRET)
 * @param {boolean} o.anonSocial cho khách ẩn danh dùng như tài khoản (CHỈ thử trong LAN: ALLOW_ANON=1 + ALLOW_ANON_SOCIAL=1)
 * @param {Map<string, any>} o.conns id kết nối → ws
 * @param {(ws: any, m: object) => void} o.send
 * @param {(a: any, b: any) => boolean} o.sameParty
 * @param {(raw: string) => {text: string, key: string, empty: boolean}} o.filter lọc chữ nhắn riêng (chat.mjs + từ cấm)
 * @param {(q: unknown) => boolean} o.isQuick
 * @param {(user: any) => boolean} o.canText được gõ chữ (luật chat: có danh sách từ cấm, chat đang bật, không phải demo)
 */
export async function createFriends(o) {
  const env = process.env;
  const envOn = !/^(0|false|off|no)$/i.test(env.SOCIAL_ENABLED ?? "1");
  const OFF_FILE = `${o.DATA}/social.off`;
  const DB_FILE = env.SOCIAL_DB_FILE || `${o.DATA}/social.db`;
  const RETRY_MS = Math.max(1000, Number(env.SOCIAL_RETRY_MS) || 60000);
  const DB_MAX = Math.max(1, Number(env.SOCIAL_DB_MAX_MB) || SOCIAL.DB_MAX_BYTES / 1048576) * 1048576;
  const noop = { features: [], onHello() {}, onMessage: () => false, onPlace() {}, onClose() {}, metParty() {}, friendConn: () => null, health: () => ({ on: false }), shutdown() {} };
  if (!envOn) {
    console.log("[social] TẮT (SOCIAL_ENABLED=0)");
    return noop;
  }
  let DatabaseSync;
  try {
    ({ DatabaseSync } = await import("node:sqlite"));
  } catch (e) {
    console.error("[social] node:sqlite không có (cần Node ≥ 22.5) — bạn bè / nhắn riêng TẮT:", e?.message);
    return noop;
  }

  // ───────────── Mở DB + cô lập lỗi ─────────────
  /** @type {import("./social.mjs").SqliteSocialStore | null} */
  let st = null;
  let on = false;
  let broken = false;
  let brokenAt = 0;
  let dbFull = false;
  const logAt = new Map();
  /** log có giới hạn: mỗi khoá ≤ 1 dòng / 10 s */
  const logOnce = (k, ...a) => {
    const now = Date.now();
    if (now - (logAt.get(k) ?? 0) < 10000) return;
    logAt.set(k, now);
    if (logAt.size > 200) logAt.delete(logAt.keys().next().value);
    console.warn("[social]", ...a);
  };
  function open() {
    try {
      st = new SqliteSocialStore(new DatabaseSync(DB_FILE));
      on = true;
      broken = false;
      checkSize();
      console.log(`[social] BẬT · ${DB_FILE}`);
      return true;
    } catch (e) {
      st = null;
      on = false;
      broken = true;
      brokenAt = Date.now();
      logOnce("open", "không mở được DB — tính năng tắt:", e?.message);
      return false;
    }
  }
  function closeDb() {
    try {
      st?.close();
    } catch {}
    st = null;
  }
  /** DB lỗi giữa chừng → tắt tính năng, báo client, thử lại sau RETRY_MS (realtime vẫn chạy) */
  function fail(e) {
    logOnce("fail", "lỗi DB — tắt bạn bè / nhắn riêng:", e?.message);
    closeDb();
    on = false;
    broken = true;
    brokenAt = Date.now();
    online.clear();
    info.clear();
    broadcastState();
  }
  const switchedOff = () => existsSync(OFF_FILE);
  if (!switchedOff()) open();
  else console.log("[social] TẮT (tệp social.off)");

  const OFF = new Error("social-off");
  const BAD = new Error("social-bad");
  /**
   * chạy thao tác DB: đo thời gian (cảnh báo > 5 ms). Lỗi SQLite (bận / khoá / hỏng / đóng) → tắt tính năng (fail);
   * vi phạm ràng buộc (dữ liệu lạ) → chỉ từ chối tin đó; lỗi khác (lỗi lập trình) → ném tiếp cho handler ghi log.
   */
  function db(label, f) {
    if (!on || !st) throw OFF;
    const t0 = performance.now();
    try {
      return f(st);
    } catch (e) {
      if (e === OFF || e === BAD) throw e;
      const sql = typeof e?.code === "string" && /SQLITE|INVALID_STATE/.test(e.code);
      if (sql && ((e.errcode ?? 0) & 0xff) === 19) {
        logOnce("constraint", `ràng buộc ${label}:`, e?.message);
        throw BAD;
      }
      if (sql) {
        fail(e);
        throw OFF;
      }
      throw e;
    } finally {
      const dt = performance.now() - t0;
      if (dt > SOCIAL.SLOW_MS) logOnce(`slow:${label}`, `truy vấn chậm ${label}: ${dt.toFixed(1)} ms`);
    }
  }

  // ───────────── Định danh + bộ nhớ ─────────────
  const SALT = o.secret || "social-dev";
  const keyCache = new Map();
  const keyOf = (uid) => {
    let k = keyCache.get(uid);
    if (!k) {
      k = createHmac("sha256", SALT).update(`fk:${uid}`).digest("base64url").slice(0, 12);
      if (keyCache.size > 50000) keyCache.clear();
      keyCache.set(uid, k);
    }
    return k;
  };
  const acct = (ws) => !!ws?.user && !ws.user.demo && (!ws.user.anon || o.anonSocial);
  const nameOf = (ws) => safeName(ws.profile?.name || ws.user?.name || "") || "Player";
  /** uid → Set<ws> (tài khoản đang kết nối) */
  const online = new Map();
  /** uid → { hidden, seen, friends:Set<uid>, blk:Set<uid> (mình chặn), blkBy:Set<uid> (chặn mình), name } — nạp khi kết nối đầu tiên */
  const info = new Map();
  /** uid → Actor (hạn mức theo người — giữ 24 h sau lần cuối để kết nối lại không làm đầy lại) */
  const actors = new Map();
  const actorOf = (uid) => {
    let a = actors.get(uid);
    if (a) actors.delete(uid);
    else a = newActor(uid);
    a.last = Date.now();
    actors.set(uid, a);
    if (actors.size > 20000) actors.delete(actors.keys().next().value);
    return a;
  };
  /** "đã gặp" qua tổ đội: "uidA\nuidB" → lúc */
  const met = new Map();
  const pk = (a, b) => (a < b ? `${a}\n${b}` : `${b}\n${a}`);

  const softSend = (ws, msg) => {
    // client chậm: bỏ tin không quan trọng (≥ 256 KB đang chờ); quá 4 MB → ngắt
    if (ws.readyState !== 1) return;
    if (ws.bufferedAmount > 4 * 1048576) return void ws.terminate();
    if (ws.bufferedAmount > 262144) return;
    o.send(ws, msg);
  };
  const stateMsg = (ws) => ({ t: "socState", on, acct: acct(ws) });
  function broadcastState() {
    for (const ws of o.conns.values()) if (ws.user && ws.readyState === 1) o.send(ws, stateMsg(ws));
  }

  function loadInfo(uid, ws) {
    const u = db("user", (s) => s.user(uid));
    const friends = new Set(db("friends", (s) => s.listFriends(uid, SOCIAL.MAX_FRIENDS)).map((r) => r.uid));
    const blk = new Set(db("blocked", (s) => s.listBlocked(uid, SOCIAL.MAX_BLOCKS)).map((r) => r.uid));
    const blkBy = new Set(db("blockedBy", (s) => s.blockedBy(uid, SOCIAL.MAX_BLOCKS)));
    const i = { hidden: !!u?.hidden, seen: u?.seen ?? 0, friends, blk, blkBy, name: nameOf(ws) };
    info.set(uid, i);
    return i;
  }
  /** ws mới nhất của uid */
  const latest = (uid) => {
    let best = null;
    for (const c of online.get(uid) ?? []) if (!best || (c.socAt ?? 0) >= (best.socAt ?? 0)) best = c;
    return best;
  };
  function presOf(uid, seenFallback = 0) {
    const i = info.get(uid);
    const c = latest(uid);
    return presenceView({ online: !!c, hidden: !!i?.hidden, realm: c?.place ?? "", id: c?.id ?? "", seen: i?.seen || seenFallback });
  }

  // ───────────── Báo online cho bạn bè (gộp 1,5 s) ─────────────
  const dirty = new Set();
  const markDirty = (uid) => on && dirty.add(uid);
  function flushPresence() {
    if (!on || !dirty.size) return;
    const list = [...dirty];
    dirty.clear();
    for (const uid of list) {
      const i = info.get(uid);
      // người đã offline: info đã xoá → lấy bạn bè từ cache của bạn bè đang online
      const name = i?.name ?? offlineName.get(uid) ?? "";
      const msg = { t: "pres", k: keyOf(uid), name, ...presOf(uid, offlineSeen.get(uid) ?? 0) };
      for (const [fu, fi] of info) {
        if (!fi.friends.has(uid)) continue;
        for (const c of online.get(fu) ?? []) softSend(c, msg);
      }
      offlineName.delete(uid);
      offlineSeen.delete(uid);
    }
  }
  const offlineName = new Map();
  const offlineSeen = new Map();

  // ───────────── Danh sách bạn ─────────────
  function listMsg(uid) {
    const i = info.get(uid);
    const rows = db("listFriends", (s) => s.listFriends(uid, SOCIAL.MAX_FRIENDS));
    if (i) i.friends = new Set(rows.map((r) => r.uid));
    const unread = db("unread", (s) => s.unreadBy(uid, SOCIAL.MAX_FRIENDS * 2));
    const friends = rows.map((r) => {
      const c = latest(r.uid);
      const p = c ? presOf(r.uid, r.seen) : presenceView({ online: false, hidden: r.hidden, realm: "", id: "", seen: r.seen });
      const n = unread.get(r.uid) ?? 0;
      return { k: r.key, name: safeName(c ? nameOf(c) : r.name), ...p, ...(n ? { unread: Math.min(n, 999) } : {}) };
    });
    const peer = (r) => ({ k: r.key, name: safeName(r.name), at: r.at });
    const inv = db("invTo", (s) => s.invitesTo(uid, SOCIAL.MAX_PENDING)).map(peer);
    const out = db("invFrom", (s) => s.invitesFrom(uid, SOCIAL.MAX_PENDING)).map(peer);
    const blocked = db("listBlocked", (s) => s.listBlocked(uid, SOCIAL.MAX_BLOCKS)).map((r) => ({ k: r.key, name: safeName(r.name) }));
    return { t: "budl", friends, inv, out, blocked, hidden: !!i?.hidden, max: SOCIAL.MAX_FRIENDS };
  }
  /** gửi lại danh sách cho mọi kết nối của uid (nếu online) */
  function pushList(uid) {
    const conns = online.get(uid);
    if (!conns?.size) return;
    const m = listMsg(uid);
    for (const c of conns) o.send(c, m);
  }

  // ───────────── "Đang online" (tính từ bộ nhớ, cache 3 s) ─────────────
  let whoCache = { at: 0, snap: null };
  function whoSnap(now) {
    if (whoCache.snap && now - whoCache.at < SOCIAL.WHO_CACHE_MS) return whoCache.snap;
    const entries = [];
    for (const ws of o.conns.values()) {
      if (!ws.user || !ws.place || ws.readyState !== 1) continue;
      const a = acct(ws);
      entries.push({ uid: ws.user.uid, name: nameOf(ws), realm: ws.place, hidden: a && !!info.get(ws.user.uid)?.hidden, listed: a });
    }
    whoCache = { at: now, snap: whoSnapshot(entries) };
    return whoCache.snap;
  }

  // ───────────── Hạn mức + lỗi theo kết nối ─────────────
  const connB = (ws) => (ws.socB ??= {});
  const err = (ws, why, extra) => {
    if (takeRate(connB(ws), "err", Date.now())) o.send(ws, { t: "socErr", why, ...(extra ?? {}) });
  };
  const budRes = (ws, op, r, extra) => {
    if (r.ok) return o.send(ws, { t: "budRes", op, ok: true, ...(extra ?? {}) });
    if (takeRate(connB(ws), "err", Date.now())) o.send(ws, { t: "budRes", op, ok: false, why: r.why, ...(extra ?? {}) });
  };

  // ───────────── Xử lý tin ─────────────
  function onBud(ws, m, now) {
    const v = validBud(m);
    if (!v) return err(ws, "bad");
    const me = ws.user.uid;
    const actor = actorOf(me);
    // người kia: theo id kết nối (gặp trong game) hoặc theo khoá bạn
    let other = null;
    let otherWs = null;
    if (v.id) {
      otherWs = o.conns.get(v.id);
      if (!otherWs || otherWs === ws || otherWs.readyState !== 1 || !otherWs.user) return budRes(ws, v.op, { ok: false, why: otherWs === ws ? "self" : "gone" });
      if (!acct(otherWs) || !online.get(otherWs.user.uid)?.has(otherWs)) return budRes(ws, v.op, { ok: false, why: "acct" });
      other = otherWs.user.uid;
    } else {
      const u = db("byKey", (s) => s.userByKey(v.k));
      if (!u) return budRes(ws, v.op, { ok: false, why: "none" });
      other = u.uid;
    }
    // lời mời: hạn mức giờ / ngày trong inviteOp; thao tác khác: ≤ 4 / s mỗi kết nối (+ huỷ / chặn ≤ 30 / giờ trong service)
    if (v.op !== "invite" && !takeRate(connB(ws), "op", now)) return budRes(ws, v.op, { ok: false, why: "rate" });
    const otherName = () => safeName(otherWs ? nameOf(otherWs) : (db("user", (s) => s.user(other))?.name ?? ""));
    let r;
    switch (v.op) {
      case "invite": {
        const sameRoom = !!ws.room && otherWs.room === ws.room;
        const recent = (met.get(pk(me, other)) ?? 0) > now - SOCIAL.MET_MS;
        r = db("invite", (s) => inviteOp(s, actor, other, sameRoom || o.sameParty(ws, otherWs) || recent, now));
        if (r.ok && r.auto) {
          befriended(me, other);
          return budRes(ws, "friend", r, { name: otherName() });
        }
        if (r.ok) {
          const msg = { t: "budInv", k: keyOf(me), name: nameOf(ws) };
          for (const c of online.get(other) ?? []) o.send(c, msg);
          pushList(me);
        }
        return budRes(ws, "invite", r, { name: otherName() });
      }
      case "accept":
        r = db("accept", (s) => acceptOp(s, actor, other, now));
        if (r.ok) befriended(me, other);
        else pushList(me);
        return budRes(ws, "accept", r, { name: otherName() });
      case "decline":
        r = db("decline", (s) => declineOp(s, actor, other));
        pushList(me);
        return budRes(ws, "decline", r);
      case "cancel":
        r = db("cancel", (s) => cancelOp(s, actor, other, now));
        if (r.ok) {
          pushList(me);
          pushList(other);
        }
        return budRes(ws, "cancel", r);
      case "remove":
        r = db("remove", (s) => removeOp(s, actor, other, now));
        if (r.ok) unfriended(me, other);
        return budRes(ws, "remove", r, { name: otherName() });
      case "block":
        r = db("block", (s) => blockOp(s, actor, other, now));
        if (r.ok) {
          info.get(me)?.blk.add(other);
          info.get(other)?.blkBy.add(me);
          unfriended(me, other);
        }
        return budRes(ws, "block", r, { name: otherName() });
      case "unblock":
        r = db("unblock", (s) => unblockOp(s, actor, other, now));
        if (r.ok) {
          info.get(me)?.blk.delete(other);
          info.get(other)?.blkBy.delete(me);
          pushList(me);
        }
        return budRes(ws, "unblock", r);
    }
  }
  function befriended(a, b) {
    info.get(a)?.friends.add(b);
    info.get(b)?.friends.add(a);
    pushList(a);
    pushList(b);
  }
  function unfriended(a, b) {
    info.get(a)?.friends.delete(b);
    info.get(b)?.friends.delete(a);
    pushList(a);
    pushList(b);
  }

  function onWho(ws, m, now) {
    const v = validWho(m);
    if (!v) return err(ws, "bad");
    // khách / demo cũng xem được (chỉ tên + realm) — hạn mức theo người
    if (!takeRate(actorOf(ws.user.uid).b, "who", now)) return err(ws, "rate", { op: "who" });
    const s = whoSnap(now);
    const i = acct(ws) ? info.get(ws.user.uid) : null;
    const hide = i ? new Set([...i.blk, ...i.blkBy]) : new Set();
    const p = whoPage(s, ws.user.uid, hide, i?.friends ?? new Set(), v.pg);
    softSend(ws, { t: "who", n: s.n, tot: s.tot, ...p });
  }

  function onHide(ws, m) {
    const v = validHide(m);
    if (!v) return err(ws, "bad");
    const uid = ws.user.uid;
    if (!takeRate(connB(ws), "op", Date.now())) return err(ws, "rate");
    db("hide", (s) => s.setHidden(uid, v.on));
    const i = info.get(uid);
    if (i && i.hidden !== v.on) {
      // bật ẩn: KHÔNG cập nhật "lần cuối" nữa (bạn bè thấy offline từ lúc trước đó)
      if (v.on) {
        i.seen = Date.now();
        db("seen", (s) => s.touchSeen(uid, i.seen));
      }
      i.hidden = v.on;
      markDirty(uid);
      whoCache.at = 0;
    }
    for (const c of online.get(uid) ?? []) o.send(c, { t: "hide", on: v.on });
  }

  const dmWire = (row, self, peerUid, name) => ({ id: row.id, k: keyOf(peerUid), o: row.from === self ? 1 : 0, ...(row.text != null ? { text: row.text } : { q: row.q }), at: row.at, ...(name ? { name } : {}) });
  function onDm(ws, m, now) {
    const v = validDm(m, o.isQuick);
    if (!v) return err(ws, "bad");
    const me = ws.user.uid;
    const ack = (r) => (r.ok || takeRate(connB(ws), "err", now) ? o.send(ws, { t: "dmAck", c: v.c, ok: r.ok, ...(r.ok ? { m: r.m } : { why: r.why }) }) : undefined);
    if ("text" in v && !o.canText(ws.user)) return ack({ ok: false, why: "notext" });
    const u = db("byKey", (s) => s.userByKey(v.k));
    if (!u) return ack({ ok: false, why: "nofriend" });
    const r = db("dm", (s) => dmOp(s, actorOf(me), u.uid, "text" in v ? { text: v.text } : { q: v.q }, now, { filter: o.filter, dbFull }));
    if (!r.ok) return ack(r);
    const out = dmWire(r.row, me, u.uid);
    ack({ ok: true, m: out });
    // người nhận (mọi tab) + các tab khác của mình
    const inMsg = { t: "dm", m: dmWire(r.row, u.uid, me, nameOf(ws)) };
    for (const c of online.get(u.uid) ?? []) o.send(c, inMsg);
    for (const c of online.get(me) ?? []) if (c !== ws) o.send(c, { t: "dm", m: out });
  }
  function onDmh(ws, m, now) {
    const v = validDmh(m);
    if (!v) return err(ws, "bad");
    if (!takeRate(connB(ws), "op", now)) return err(ws, "rate");
    const me = ws.user.uid;
    const u = db("byKey", (s) => s.userByKey(v.k));
    const r = u ? db("dmh", (s) => historyOp(s, actorOf(me), u.uid, v.b)) : { ok: false, why: "nofriend" };
    if (!r.ok) return o.send(ws, { t: "dmh", k: v.k, list: [], more: false, why: r.why });
    o.send(ws, { t: "dmh", k: v.k, list: r.list.map((row) => dmWire(row, me, u.uid)), more: r.more, ...(v.b ? { b: v.b } : {}) });
  }
  function onDmRead(ws, m, now) {
    const v = validDmRead(m);
    if (!v) return err(ws, "bad");
    if (!takeRate(connB(ws), "op", now)) return;
    const u = db("byKey", (s) => s.userByKey(v.k));
    if (u) db("read", (s) => s.setRead(ws.user.uid, u.uid, now));
  }
  function onDmReport(ws, m, now) {
    const v = validDmReport(m);
    if (!v) return err(ws, "bad");
    ws.socRep ??= new Set();
    const res = (ok) => o.send(ws, { t: "dmrep", id: v.id, ok });
    if (ws.socRep.has(v.id) || ws.socRep.size > 200 || !takeRate(connB(ws), "report", now)) return res(false);
    const me = ws.user.uid;
    const r = db("report", (s) => reportCtx(s, actorOf(me), v.id));
    if (!r.ok) return res(false);
    ws.socRep.add(v.id);
    const sender = db("user", (s) => s.user(r.row.from));
    const line = {
      time: new Date(now).toISOString(),
      kind: "dm",
      msgAt: new Date(r.row.at).toISOString(),
      ch: "dm",
      senderId: r.row.from,
      senderName: sender?.name ?? "",
      text: r.row.text,
      quick: r.row.q,
      reporterId: me,
      dmId: r.row.id,
      // ngữ cảnh: ≤ 10 tin trước đó của cặp (cũ → mới)
      context: r.ctx.map((d) => ({ at: new Date(d.at).toISOString(), from: d.from === me ? "reporter" : "sender", text: d.text, quick: d.q })),
    };
    try {
      appendFileSync(`${o.DATA}/chat-reports.jsonl`, JSON.stringify(line) + "\n");
    } catch (e) {
      logOnce("report", "chat-reports:", e?.message);
      return res(false);
    }
    res(true);
  }

  // ───────────── Bảo trì: công tắc, DB bị xoá, dung lượng, dọn tin cũ, checkpoint WAL ─────────────
  function checkSize() {
    try {
      const n = st?.sizeBytes() ?? 0;
      let wal = 0;
      try {
        wal = statSync(`${DB_FILE}-wal`).size;
      } catch {}
      const full = n + wal > DB_MAX;
      if (full && !dbFull) logOnce("full", `DB ${(n / 1048576).toFixed(1)} MB + WAL ${(wal / 1048576).toFixed(1)} MB > ${DB_MAX / 1048576} MB — từ chối tin nhắn mới`);
      dbFull = full;
    } catch (e) {
      fail(e);
    }
  }
  let tick = 0;
  const maint = setInterval(() => {
    tick++;
    const now = Date.now();
    const off = switchedOff();
    if (off && on) {
      console.log("[social] TẮT (tệp social.off)");
      closeDb();
      on = false;
      online.clear();
      info.clear();
      broadcastState();
      return;
    }
    if (!off && !on && (!broken || now - brokenAt >= RETRY_MS)) {
      if (open()) {
        // nạp lại người đang online
        for (const ws of o.conns.values()) if (acct(ws) && ws.socAt) register(ws);
        broadcastState();
      }
      return;
    }
    if (!on) return;
    // DB bị xoá giữa chừng (tệp mất) → coi như lỗi: tắt, thử mở lại sau
    if (!DB_FILE.startsWith(":") && !existsSync(DB_FILE)) return fail(new Error("tệp DB đã mất"));
    try {
      if (tick % 12 === 0) checkSize();
      // dọn: mỗi phút ≤ 500 dòng (tin > 30 ngày, lời mời > 30 ngày)
      if (tick % 12 === 6) {
        const t0 = performance.now();
        const n = st.prune(now - SOCIAL.DM_TTL_MS, now - SOCIAL.INVITE_TTL_MS, 500);
        if (n) console.log(`[social] dọn ${n} dòng cũ (${(performance.now() - t0).toFixed(1)} ms)`);
      }
      if (tick % 60 === 30) st.checkpoint();
      // nhớ "đã gặp" quá hạn + hạn mức người không hoạt động > 24 h
      if (tick % 120 === 0) {
        for (const [k, at] of met) if (at < now - SOCIAL.MET_MS) met.delete(k);
        for (const [k, a] of actors) if (a.last < now - 86400000) actors.delete(k);
      }
    } catch (e) {
      fail(e);
    }
  }, 5000);
  const presTimer = setInterval(() => {
    try {
      flushPresence();
    } catch (e) {
      logOnce("pres", "báo online lỗi:", e?.message);
    }
  }, SOCIAL.PRES_DEBOUNCE_MS);
  maint.unref?.();
  presTimer.unref?.();

  /** kết nối tài khoản vào sổ online (nạp bạn bè / chặn lần đầu) */
  function register(ws) {
    const uid = ws.user.uid;
    const now = Date.now();
    ws.socAt = ws.socAt || now;
    ws.socName = nameOf(ws);
    db("upsert", (s) => s.upsertUser(uid, keyOf(uid), ws.socName, now));
    let set = online.get(uid);
    if (!set) online.set(uid, (set = new Set()));
    set.add(ws);
    const i = info.get(uid) ?? loadInfo(uid, ws);
    if (!i.hidden) {
      i.seen = now;
      db("seen", (s) => s.touchSeen(uid, now));
    }
    markDirty(uid);
  }

  return {
    features: FEATURES,
    /** sau khi xác thực vé (server.mjs "hello") */
    onHello(ws) {
      try {
        if (on && acct(ws)) register(ws);
      } catch (e) {
        if (e !== OFF) logOnce("hello", e?.message);
      }
      o.send(ws, stateMsg(ws));
    },
    /** tin xã hội → true (đã xử lý) */
    onMessage(ws, m, rawLen) {
      if (!SOCIAL_TYPES.has(m.t)) return false;
      const now = Date.now();
      if (rawLen > SOCIAL.FRAME_MAX) return err(ws, "big"), true;
      if (!takeRate(connB(ws), "frame", now)) return true;
      if (!on) return err(ws, "off"), true;
      if (m.t !== "who" && !acct(ws)) return err(ws, "acct"), true;
      if (m.t !== "who" && !online.get(ws.user.uid)?.has(ws)) {
        // vào lại sau khi DB phục hồi / kết nối trước khi bật
        try {
          register(ws);
        } catch {
          return err(ws, "off"), true;
        }
      }
      try {
        if (m.t === "bud") onBud(ws, m, now);
        else if (m.t === "budl") {
          if (takeRate(connB(ws), "op", now)) o.send(ws, listMsg(ws.user.uid));
          else err(ws, "rate");
        } else if (m.t === "who") onWho(ws, m, now);
        else if (m.t === "hide") onHide(ws, m);
        else if (m.t === "dm") onDm(ws, m, now);
        else if (m.t === "dmh") onDmh(ws, m, now);
        else if (m.t === "dmrd") onDmRead(ws, m, now);
        else if (m.t === "dmrep") onDmReport(ws, m, now);
      } catch (e) {
        if (e === BAD) err(ws, "bad");
        else {
          // lỗi lập trình trong một handler: không làm sập tiến trình
          if (e !== OFF) logOnce(`h:${m.t}`, `lỗi xử lý ${m.t}:`, e?.stack?.split("\n").slice(0, 3).join(" | "));
          err(ws, "off");
        }
      }
      return true;
    },
    /** đổi realm / tên (join, name) → cập nhật tên + báo bạn bè */
    onPlace(ws) {
      if (!on || !acct(ws) || !online.get(ws.user.uid)?.has(ws)) return;
      try {
        const n = nameOf(ws);
        const i = info.get(ws.user.uid);
        if (n !== ws.socName) {
          ws.socName = n;
          if (i) i.name = n;
          db("upsert", (s) => s.upsertUser(ws.user.uid, keyOf(ws.user.uid), n, Date.now()));
        }
        markDirty(ws.user.uid);
      } catch (e) {
        if (e !== OFF) logOnce("place", e?.message);
      }
    },
    onClose(ws) {
      if (!ws.user) return;
      const uid = ws.user.uid;
      const set = online.get(uid);
      if (!set?.delete(ws)) return;
      if (set.size) return markDirty(uid);
      online.delete(uid);
      const i = info.get(uid);
      info.delete(uid);
      if (!on) return;
      try {
        if (i && !i.hidden) {
          db("seen", (s) => s.touchSeen(uid, Date.now()));
          offlineSeen.set(uid, Date.now());
        } else if (i) offlineSeen.set(uid, i.seen);
        offlineName.set(uid, i?.name ?? "");
        // bạn bè đang online cần biết: giữ danh sách bạn tạm cho lần báo
        dirty.add(uid);
      } catch (e) {
        if (e !== OFF) logOnce("close", e?.message);
      }
    },
    /** server.mjs gọi khi phát trạng thái tổ: ghi nhớ "đã gặp" cho mọi cặp trong tổ (24 h) */
    metParty(uids) {
      const now = Date.now();
      const u = [...new Set(uids.filter(Boolean))];
      for (let i = 0; i < u.length; i++) for (let j = i + 1; j < u.length; j++) met.set(pk(u[i], u[j]), now);
      if (met.size > 50000) met.delete(met.keys().next().value);
    },
    /** "Đi tới" bạn: ws của người bạn có id kết nối `id` (null nếu không phải bạn / đang ẩn) — server xếp chung kênh */
    friendConn(ws, id) {
      if (!on || !acct(ws) || typeof id !== "string") return null;
      const c = o.conns.get(id);
      if (!c?.user || c === ws) return null;
      const i = info.get(ws.user.uid);
      if (!i?.friends.has(c.user.uid) || info.get(c.user.uid)?.hidden) return null;
      return c;
    },
    health() {
      return { on, broken, dbFull, online: online.size, store: st?.kind ?? null };
    },
    shutdown() {
      clearInterval(maint);
      clearInterval(presTimer);
      closeDb();
    },
    /** test / chẩn đoán */
    keyOf,
    isFriendKey,
  };
}
