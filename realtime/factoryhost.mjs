/**
 * Phòng nhà máy co-op trên máy chủ realtime (docs/ai-reviews/factory-map/PLAN.md "Giai đoạn 1 — co-op, lưu, blueprint").
 * Lõi + luật phòng: realtime/factory.mjs (SINH từ lib/world/factory/*.ts — cùng mã với Worker của client). File này chỉ lo:
 *  • tin mạng (feature "factory" trong welcome): fj vào / fl rời / fc ý định / fp con trỏ / fr xin ảnh chụp / fg chấm / fgs chấm solo
 *    → fjd vào được / fst tick (lệnh + mốc + digest + con trỏ) / frj từ chối / fmem thành viên / fsn ảnh chụp / fgr kết quả chấm / fer lỗi;
 *  • nhịp 20 tick/s cho phòng có người (đồng hồ đơn điệu, đuổi tối đa 4 tick / vòng, tụt quá xa thì bỏ — phòng chậm lại, không bùng);
 *  • BỀN VỮNG không cần thư viện native: mỗi phòng một thư mục — `snap-<gen>.bin` (ảnh chụp phòng, ghi tạm + fsync + đổi tên),
 *    `log-<gen>.jsonl` (dòng có CRC, ghi trước khi phát; fsync GỘP một lần cho mọi phòng mỗi vòng), `head.json` (con trỏ thế hệ hiện
 *    hành + thế hệ trước, đổi tên nguyên tử). Sập giữa chừng → mở ảnh chụp + phát lại nhật ký (bỏ đuôi cắt ngang), epoch + 1.
 *    Ảnh chụp mỗi 60 s mô phỏng / nhật ký > 4 MiB / khi phòng trống bị dỡ khỏi RAM. Giữ 2 thế hệ.
 *  • chấm chính thức trong worker_threads (không chặn vòng 10 Hz của thế giới); hàng đợi ≤ 8.
 *  • CHẾ ĐỘ CHIẾU (B2 — AOI, lib/world/factory/aoi.ts): `fj {…, pm: 1}` → không gửi ảnh chụp lõi; client gửi khung nhìn `fv {x0, y0, x1, y1}`
 *    (≤ 5 / s), máy chủ chỉ gửi các chunk 32² đã đăng ký: `fpc {ep, T, se, a: [[chunk, bố cục?, động?, băm, băm]…], u: [chunk huỷ]}`
 *    5 Hz, chỉ phần đổi. Lệnh / biên nhận / thành viên đi qua giao thức cũ. Nối lại = vào lại + gửi lại khung nhìn → nhận mốc mới.
 * Biến môi trường: FACTORY_ENABLED=0 tắt hẳn · FACTORY_FSYNC=0 (máy thử, không fsync) · FACTORY_TTL_DAYS (mặc định 14: xoá phòng
 * không ai vào) · FACTORY_MAX_ROOMS (mặc định 64 phòng trong RAM).
 */
import { mkdirSync, openSync, writeSync, closeSync, fsyncSync, readFileSync, writeFileSync, renameSync, existsSync, readdirSync, statSync, rmSync, ftruncateSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { Worker } from "node:worker_threads";
import { FactoryRoom, ROOM, AOI, AoiHub, roomLevelOk, actorKey, logLine, parseLog, recoverRoom, gradeLayout, layoutFromBlueprint, stateToWire } from "./factory.mjs";

const CODE_ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_RE = /^[A-HJ-NP-Z2-9]{4}$/;
const TICK_MS = 1000 / ROOM.TPS;
const IDLE_UNLOAD_MS = 60_000;
const LOG_MAX = 4 * 1024 * 1024;
const WM_TICKS = 20;

/** khoá phòng → tên thư mục an toàn */
const dirName = (key) => key.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 64);

/** kho bền vững của một phòng (ảnh chụp + nhật ký theo thế hệ) */
class RoomStore {
  constructor(dir, fsync) {
    this.dir = dir;
    this.fsync = fsync;
    this.fd = -1;
    this.gen = 0;
    this.bytes = 0;
    this.dirty = false;
    mkdirSync(dir, { recursive: true });
  }
  head() {
    try {
      const h = JSON.parse(readFileSync(join(this.dir, "head.json"), "utf8"));
      return Number.isInteger(h.gen) ? h : null;
    } catch {
      return null;
    }
  }
  /** nạp phòng từ đĩa (null = chưa có / hỏng hết) */
  load() {
    const h = this.head();
    if (!h) return null;
    const read = (g) => {
      const f = join(this.dir, `log-${g}.jsonl`);
      return existsSync(f) ? parseLog(readFileSync(f, "utf8")) : { items: [], validBytes: 0, torn: false };
    };
    const tries = [[h.gen, [h.gen]]];
    if (Number.isInteger(h.prev)) tries.push([h.prev, [h.prev, h.gen]]);
    for (const [g, logs] of tries) {
      try {
        const snap = readFileSync(join(this.dir, `snap-${g}.bin`));
        const parsed = logs.map(read);
        const room = recoverRoom(new Uint8Array(snap.buffer, snap.byteOffset, snap.byteLength), parsed.flatMap((p) => p.items));
        // bỏ đuôi cắt ngang của nhật ký hiện hành (ghi tiếp sau phần hợp lệ)
        const last = parsed[parsed.length - 1];
        this.gen = h.gen;
        this.openLog(last.validBytes);
        return room;
      } catch (e) {
        console.error(`[factory] ${this.dir}: thế hệ ${g} hỏng (${e?.message ?? e}) — thử thế hệ trước`);
      }
    }
    return null;
  }
  openLog(keepBytes) {
    if (this.fd >= 0) closeSync(this.fd);
    const f = join(this.dir, `log-${this.gen}.jsonl`);
    this.fd = openSync(f, existsSync(f) ? "r+" : "w");
    ftruncateSync(this.fd, keepBytes);
    this.bytes = keepBytes;
    this.pos = keepBytes;
  }
  append(line) {
    const b = Buffer.from(line, "utf8");
    writeSync(this.fd, b, 0, b.length, this.pos);
    this.pos += b.length;
    this.bytes += b.length;
    this.dirty = true;
  }
  sync() {
    if (!this.dirty || this.fd < 0) return;
    this.dirty = false;
    if (this.fsync) fsyncSync(this.fd);
  }
  /** chốt thế hệ mới: ảnh chụp (tạm → fsync → đổi tên) → nhật ký rỗng → head.json (đổi tên nguyên tử) → xoá thế hệ cũ hơn prev */
  checkpoint(bytes) {
    this.sync();
    const g = this.gen + 1;
    const snapF = join(this.dir, `snap-${g}.bin`);
    writeDurable(snapF, bytes, this.fsync);
    const prev = this.head() ? this.gen : null;
    this.gen = g;
    this.openLog(0);
    writeDurable(join(this.dir, "head.json"), Buffer.from(JSON.stringify({ gen: g, prev, at: Date.now() })), this.fsync);
    for (const f of readdirSync(this.dir)) {
      const m = /^(snap|log)-(\d+)\.(bin|jsonl)$/.exec(f);
      if (m && Number(m[2]) < (prev ?? g)) rmSync(join(this.dir, f), { force: true });
    }
  }
  close() {
    if (this.fd >= 0) {
      this.sync();
      closeSync(this.fd);
    }
    this.fd = -1;
  }
}
function writeDurable(file, bytes, fsync) {
  const tmp = `${file}.tmp`;
  const fd = openSync(tmp, "w");
  writeSync(fd, bytes);
  if (fsync) fsyncSync(fd);
  closeSync(fd);
  renameSync(tmp, file);
}

/** bản ghi tick cho client: bỏ khoá người gửi (a) → [q, ghế, cs, lệnh, ok 0/1, n, rev, lỗi?, at?] */
const wireRec = (r) => {
  const a = [r.q, r.s, r.cs, r.c, r.ok ? 1 : 0, r.n, r.r];
  if (r.e || r.at !== undefined) a.push(r.e ?? null);
  if (r.at !== undefined) a.push(r.at);
  return a;
};
const wireTick = (rec) => [rec.T, rec.recs.map(wireRec)];

/**
 * @param {{ DATA: string, nameOf: (ws) => string, partyIdOf: (ws) => string | null, salt: string }} o
 */
export function createFactoryHost(o) {
  const enabled = !/^(0|false|off|no)$/i.test(process.env.FACTORY_ENABLED ?? "1");
  const fsync = !/^(0|false|off|no)$/i.test(process.env.FACTORY_FSYNC ?? "1");
  const MAX_ROOMS = Number(process.env.FACTORY_MAX_ROOMS || 64);
  const TTL_DAYS = Number(process.env.FACTORY_TTL_DAYS || 14);
  const ROOT = join(o.DATA, "factory");
  mkdirSync(ROOT, { recursive: true });
  /** key → { room, store, clients: Set<ws>, t0, steps, lastSentT, idleAt, wmAt } */
  const rooms = new Map();
  const stats = { ticks: 0, tickMs: 0, tickMsMax: 0, sentBytes: 0, recvBytes: 0, grades: 0 };

  // dọn phòng không ai vào quá FACTORY_TTL_DAYS
  try {
    for (const d of readdirSync(ROOT)) {
      const p = join(ROOT, d);
      const st = statSync(p);
      if (st.isDirectory() && Date.now() - st.mtimeMs > TTL_DAYS * 86400e3) rmSync(p, { recursive: true, force: true });
    }
  } catch {}

  const send = (ws, m) => {
    if (ws.readyState !== 1) return;
    const s = typeof m === "string" ? m : JSON.stringify(m);
    stats.sentBytes += s.length;
    ws.fBytes = (ws.fBytes ?? 0) + s.length;
    ws.send(s);
  };
  const fanout = (rt, m) => {
    const s = JSON.stringify(m);
    for (const c of rt.clients) send(c, s);
  };
  const membersMsg = (rt) => ({ t: "fmem", m: [...rt.room.members.values()].sort((a, b) => a.slot - b.slot).map((x) => [x.slot, x.name, x.online ? 1 : 0]) });

  function openRoom(key, level, code, create) {
    let rt = rooms.get(key);
    if (rt) return rt;
    if (rooms.size >= MAX_ROOMS) return null;
    const store = new RoomStore(join(ROOT, dirName(key)), fsync);
    let room = null;
    try {
      room = store.load();
    } catch (e) {
      console.error("[factory] nạp phòng lỗi:", key, e?.message ?? e);
    }
    if (room) {
      // phục hồi xong: chốt ngay thế hệ mới (lưu epoch mới, nhật ký sạch)
      store.checkpoint(room.roomBytes());
      console.log(`[factory] phục hồi ${key} tick ${room.tick} rev ${room.rev} epoch ${room.epoch}`);
    } else {
      if (!create) {
        store.close();
        return null;
      }
      room = new FactoryRoom({ key, level, code });
      store.checkpoint(room.roomBytes());
    }
    rt = { key, room, store, clients: new Set(), t0: performance.now(), steps: 0, lastSentT: room.tick, idleAt: Date.now(), aoi: null };
    rooms.set(key, rt);
    return rt;
  }
  function unload(rt) {
    try {
      rt.store.checkpoint(rt.room.roomBytes());
    } catch (e) {
      console.error("[factory] lưu khi dỡ phòng lỗi:", rt.key, e?.message ?? e);
    }
    rt.store.close();
    rooms.delete(rt.key);
  }

  function leaveRoom(ws) {
    const rt = ws.fRoom ? rooms.get(ws.fRoom) : null;
    ws.fRoom = null;
    if (!rt) return;
    rt.clients.delete(ws);
    if (ws.fPm) rt.aoi?.drop(ws.fAoiId);
    if (![...rt.clients].some((c) => c.fActor === ws.fActor)) rt.room.leave(ws.fActor, Date.now());
    if (!rt.clients.size) rt.idleAt = Date.now();
    fanout(rt, membersMsg(rt));
  }

  function snapMsg(rt, t = "fsn") {
    const r = rt.room;
    return { t, T: r.tick, rev: r.rev, epoch: r.epoch, st: stateToWire(r.stateBytes()) };
  }

  function onJoin(ws, m) {
    const lv = m.lv;
    if (!roomLevelOk(lv) || lv === "stress") return send(ws, { t: "fer", e: "level" });
    let code;
    let create = false;
    if (m.room === "new") {
      for (let i = 0; i < 40; i++) {
        code = Array.from(randomBytes(4), (b) => CODE_ABC[b % CODE_ABC.length]).join("");
        if (!rooms.has(`${lv}|${code}`) && !existsSync(join(ROOT, dirName(`${lv}|${code}`)))) break;
      }
      create = true;
    } else if (m.room === "party") {
      const pid = o.partyIdOf(ws);
      if (!pid) return send(ws, { t: "fer", e: "noparty" });
      code = `p-${pid}`;
      create = true;
    } else if (typeof m.room === "string" && (CODE_RE.test(m.room) || /^p-[A-Za-z0-9-]{4,16}$/.test(m.room))) code = m.room;
    else return send(ws, { t: "fer", e: "nocode" });
    const key = `${lv}|${code}`;
    if (ws.fRoom && ws.fRoom !== key) leaveRoom(ws);
    const rt = openRoom(key, lv, code, create);
    if (!rt) return send(ws, { t: "fer", e: create ? "busy" : "nocode", code });
    const actor = actorKey(ws.user.uid, o.salt);
    const now = Date.now();
    const had = rt.room.members.get(actor);
    const mem = rt.room.join(actor, o.nameOf(ws, m), now, had?.rk ?? randomBytes(6).toString("base64url"));
    if (!mem) return send(ws, { t: "fer", e: "full", code });
    ws.fRoom = key;
    ws.fActor = actor;
    // chế độ chiếu (AOI): không chạy bản sao, chỉ nhận chunk trong khung nhìn
    if (ws.fAoiId) rt.aoi?.drop(ws.fAoiId);
    ws.fAoiId = null;
    ws.fPm = m.pm === 1;
    if (ws.fPm) {
      ws.fAoiId = `${actor}:${randomBytes(4).toString("hex")}`;
      rt.aoi ??= new AoiHub(rt.room.sim.W, rt.room.sim.H);
    }
    rt.clients.add(ws);
    if (rt.clients.size === 1) {
      // phòng đang ngủ → bắt nhịp lại từ bây giờ (không bùng tick)
      rt.t0 = performance.now();
      rt.steps = 0;
    }
    const r = rt.room;
    const base = { t: "fjd", key, level: lv, code, slot: mem.slot, rk: mem.rk, epoch: r.epoch, T: r.tick, rev: r.rev, tps: ROOM.TPS };
    // nối lại: cùng mã ghế + cùng epoch + lịch sử còn đủ → chỉ gửi các tick đã lỡ; còn lại → ảnh chụp
    const since = m.rk === mem.rk && m.ep === r.epoch && Number.isInteger(m.T) ? r.since(m.T) : null;
    if (ws.fPm) send(ws, { ...base, pm: 1, W: r.sim.W, H: r.sim.H, chunk: AOI.CHUNK });
    else if (since) send(ws, { ...base, since: since.map(wireTick), from: m.T });
    else send(ws, { ...base, st: stateToWire(r.stateBytes()) });
    fanout(rt, membersMsg(rt));
    const cur = [...r.members.values()].filter((x) => x.cursor).map((x) => [x.slot, x.cursor[0], x.cursor[1]]);
    if (cur.length) send(ws, { t: "fst", T: r.tick, r: r.rev, p: cur });
  }

  function take(b, now, rate, burst) {
    b.tokens = Math.min(burst, b.tokens + ((now - b.at) / 1000) * rate);
    b.at = now;
    if (b.tokens < 1) return false;
    b.tokens -= 1;
    return true;
  }

  // ───────────── chấm chính thức (worker) ─────────────
  let worker = null;
  let busy = null;
  const jobs = [];
  function startWorker() {
    try {
      worker = new Worker(new URL("./factorygrade.mjs", import.meta.url));
      worker.on("message", (r) => {
        const j = busy;
        busy = null;
        if (j) j.done(r);
        pump();
      });
      worker.on("error", (e) => {
        console.error("[factory] worker chấm lỗi:", e?.message ?? e);
        const j = busy;
        busy = null;
        worker = null;
        if (j) j.done({ err: "worker" });
        pump();
      });
    } catch (e) {
      console.error("[factory] không mở được worker chấm — chấm ngay trên luồng chính:", e?.message ?? e);
      worker = null;
    }
  }
  function pump() {
    if (busy || !jobs.length) return;
    const j = jobs.shift();
    if (!worker) startWorker();
    if (worker) {
      busy = j;
      worker.postMessage({ level: j.level, mode: j.mode, layout: j.layout });
      return;
    }
    let r;
    try {
      r = { out: gradeLayout(j.level, j.mode, j.layout) };
    } catch (e) {
      r = { err: String(e?.message ?? e) };
    }
    j.done(r);
    pump();
  }
  function grade(ws, id, level, mode, layout) {
    if (jobs.length >= 8) return send(ws, { t: "fgr", id, err: "busy" });
    const t0 = performance.now();
    jobs.push({
      level,
      mode,
      layout,
      done: (r) => {
        stats.grades++;
        send(ws, { t: "fgr", id, level, mode, ms: Math.round(performance.now() - t0), ...(r.err ? { err: r.err } : { out: r.out }) });
      },
    });
    pump();
  }
  const MODES = new Set(["main", "variant", "deep"]);

  // ───────────── vòng tick ─────────────
  function loop() {
    const now = performance.now();
    const wall = Date.now();
    const out = [];
    for (const rt of rooms.values()) {
      if (!rt.clients.size) {
        rt.room.sweep(wall);
        if (wall - rt.idleAt > IDLE_UNLOAD_MS) unload(rt);
        continue;
      }
      let due = Math.floor((now - rt.t0) / TICK_MS) - rt.steps;
      if (due > 20) {
        // tụt quá xa (máy bận / tạm dừng tiến trình): bỏ phần lỡ, phòng chậm lại thay vì bùng
        rt.t0 = now - rt.steps * TICK_MS;
        due = 1;
      }
      if (due <= 0) continue;
      const ticks = [];
      const digs = [];
      for (let i = 0; i < Math.min(due, 4); i++) {
        const t0 = performance.now();
        const s = rt.room.step();
        const dt = performance.now() - t0;
        stats.ticks++;
        stats.tickMs = stats.tickMs * 0.99 + dt * 0.01;
        if (dt > stats.tickMsMax) stats.tickMsMax = dt;
        rt.steps++;
        if (s.rec) {
          rt.store.append(logLine(s.rec));
          ticks.push(wireTick(s.rec));
        } else if (s.T % WM_TICKS === 0) rt.store.append(logLine({ W: s.T }));
        if (s.digest) digs.push(s.T, s.digest);
        for (const { actor, rc } of s.rejects) for (const c of rt.clients) if (c.fActor === actor) send(c, { t: "frj", ...rc });
      }
      out.push([rt, ticks, digs]);
    }
    // ghi bền GỘP: một fsync / phòng / vòng, TRƯỚC khi phát (lệnh đã báo cho client đều nằm trên đĩa)
    for (const [rt] of out) {
      try {
        rt.store.sync();
      } catch (e) {
        console.error("[factory] fsync lỗi:", rt.key, e?.message ?? e);
      }
    }
    for (const [rt, ticks, digs] of out) {
      const r = rt.room;
      // chiếu AOI: lượt gửi khi tick vừa chạy chạm bội AOI.EVERY (5 Hz)
      if (rt.aoi?.subs.size && r.tick - (rt.aoiAt ?? -AOI.EVERY) >= AOI.EVERY) {
        rt.aoiAt = r.tick;
        const res = rt.aoi.collect(r.sim);
        for (const c of rt.clients) {
          if (!c.fPm) continue;
          const o = res.get(c.fAoiId);
          if (o) send(c, { t: "fpc", ep: r.epoch, T: r.tick, ...o });
        }
      }
      const cur = r.takeCursors();
      if (!ticks.length && !digs.length && !cur.length && r.tick - rt.lastSentT < ROOM.HEARTBEAT_TICKS) continue;
      rt.lastSentT = r.tick;
      const m = { t: "fst", T: r.tick, r: r.rev };
      if (ticks.length) m.c = ticks;
      if (digs.length) m.d = digs;
      if (cur.length) m.p = cur;
      fanout(rt, m);
      if (r.tick - r.snapTick >= ROOM.SNAP_TICKS || rt.store.bytes > LOG_MAX) {
        try {
          rt.store.checkpoint(r.roomBytes());
        } catch (e) {
          console.error("[factory] ảnh chụp lỗi:", rt.key, e?.message ?? e);
        }
      }
    }
  }
  let timer = null;
  if (enabled) timer = setInterval(loop, 10);

  return {
    enabled,
    feature: enabled ? "factory" : null,
    /** tin factory (t bắt đầu bằng "f") — true nếu đã xử lý */
    onMessage(ws, m, rawLen = 0) {
      if (!enabled || typeof m.t !== "string" || m.t[0] !== "f") return false;
      stats.recvBytes += rawLen;
      const now = Date.now();
      ws.fBudget ??= { cur: { tokens: 10, at: now }, rs: { tokens: 2, at: now }, gr: { tokens: 2, at: now }, join: { tokens: 4, at: now } };
      switch (m.t) {
        case "fj":
          // vào phòng ≤ 1 lần / 2 s (dồn 4): chặn dò mã phòng 4 ký tự
          if (!take(ws.fBudget.join, now, 0.5, 4)) return send(ws, { t: "fer", e: "busy" }), true;
          onJoin(ws, m);
          return true;
        case "fl":
          leaveRoom(ws);
          return true;
        case "fc": {
          const rt = ws.fRoom ? rooms.get(ws.fRoom) : null;
          if (!rt) return send(ws, { t: "frj", cs: Number.isInteger(m.cs) ? m.cs : 0, ok: false, e: "view" }), true;
          const rc = rt.room.submit(ws.fActor, m, now);
          if (rc) send(ws, { t: "frj", ...rc });
          return true;
        }
        case "fp": {
          const rt = ws.fRoom ? rooms.get(ws.fRoom) : null;
          if (rt && take(ws.fBudget.cur, now, 10, 10)) rt.room.setCursor(ws.fActor, m.x, m.y);
          return true;
        }
        case "fv": {
          // khung nhìn của client chiếu (AOI) — ≤ 5 / s
          const rt = ws.fRoom ? rooms.get(ws.fRoom) : null;
          ws.fBudget.view ??= { tokens: 5, at: now };
          if (rt?.aoi && ws.fPm && take(ws.fBudget.view, now, 5, 5)) rt.aoi.setView(ws.fAoiId, m.v === null ? null : { x0: m.x0, y0: m.y0, x1: m.x1, y1: m.y1 });
          return true;
        }
        case "fr": {
          const rt = ws.fRoom ? rooms.get(ws.fRoom) : null;
          if (rt && take(ws.fBudget.rs, now, 0.5, 2)) send(ws, snapMsg(rt));
          return true;
        }
        case "fg": {
          // chấm bố cục HIỆN HÀNH của phòng (chính thức)
          const rt = ws.fRoom ? rooms.get(ws.fRoom) : null;
          const id = Number.isInteger(m.id) ? m.id : 0;
          if (!rt) return send(ws, { t: "fgr", id, err: "view" }), true;
          if (!take(ws.fBudget.gr, now, 1 / 3, 2)) return send(ws, { t: "fgr", id, err: "rate" }), true;
          grade(ws, id, rt.room.info.level, MODES.has(m.mode) ? m.mode : "main", rt.room.layout());
          return true;
        }
        case "fgs": {
          // chấm bố cục của người chơi SOLO (gửi dạng bản thiết kế + gốc) — cùng hàm chấm, kết quả chính thức
          const id = Number.isInteger(m.id) ? m.id : 0;
          if (!roomLevelOk(m.lv)) return send(ws, { t: "fgr", id, err: "level" }), true;
          if (!take(ws.fBudget.gr, now, 1 / 3, 2)) return send(ws, { t: "fgr", id, err: "rate" }), true;
          const layout = m.bp === "" ? [] : layoutFromBlueprint(m.bp, m.x, m.y);
          if (!layout) return send(ws, { t: "fgr", id, err: "bp" }), true;
          grade(ws, id, m.lv, MODES.has(m.mode) ? m.mode : "main", layout);
          return true;
        }
      }
      return false;
    },
    onClose(ws) {
      if (ws.fRoom) leaveRoom(ws);
    },
    health() {
      let players = 0;
      for (const rt of rooms.values()) players += rt.clients.size;
      let aoiSubs = 0;
      for (const rt of rooms.values()) aoiSubs += rt.aoi?.subs.size ?? 0;
      return { rooms: rooms.size, players, aoiSubs, tickMs: Math.round(stats.tickMs * 1000) / 1000, tickMsMax: Math.round(stats.tickMsMax * 100) / 100, ticks: stats.ticks, sentBytes: stats.sentBytes, recvBytes: stats.recvBytes, grades: stats.grades };
    },
    /** dừng gọn (SIGTERM): chốt ảnh chụp mọi phòng */
    shutdown() {
      if (timer) clearInterval(timer);
      for (const rt of [...rooms.values()]) unload(rt);
      worker?.terminate();
    },
  };
}
