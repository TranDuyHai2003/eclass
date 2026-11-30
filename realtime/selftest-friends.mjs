// Tự kiểm bạn bè · online · nhắn riêng (realtime/friends.mjs) — chạy: node realtime/selftest-friends.mjs (selftest.mjs gọi ở cuối).
// Server tạm cổng 2597, dữ liệu trong thư mục tạm, vé đăng nhập ký HMAC như web app. Cần Node ≥ 22.5 (node:sqlite).
//   kết bạn (chỉ khi đã gặp: cùng phòng) → online / realm của bạn → đổi realm thấy cập nhật → nhắn riêng qua bộ lọc chat
//   (+ chat nhanh, lịch sử, đã đọc, báo cáo kèm ngữ cảnh) → ẩn online (bạn thấy offline, "Đang online" không có) → chặn
//   (mất bạn, không nhắn / mời được) → khởi động lại server vẫn còn bạn bè; bảo mật: khung quá cỡ, sai schema, uid giả, demo /
//   khách bị từ chối, hạn mức nhắn, flood 1 000 tin không làm chậm client khác (đo ping), DB bị khoá / bị xoá / social.off →
//   tính năng tắt nhưng realtime vẫn chạy, rồi tự bật lại.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync, unlinkSync } from "node:fs";
import { createHmac } from "node:crypto";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const WebSocket = require("ws");
const HERE = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.SELFTEST_FRIENDS_PORT || 2597);
const DATA = mkdtempSync(join(tmpdir(), "rt-social-"));
const SECRET = "selftest-social-secret";
writeFileSync(join(DATA, "chat-words.json"), JSON.stringify({ sub: ["zork"], tok: ["blarg"] }));
const env = { ...process.env, PORT: String(PORT), ALLOW_ANON: "1", ALLOW_ANON_SOCIAL: "", WORLD_RT_SECRET: SECRET, DATA_DIR: DATA, SOCIAL_RETRY_MS: "1500", FACTORY_ENABLED: "0" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let srv = null;
async function start() {
  srv = spawn(process.execPath, [join(HERE, "server.mjs")], { env, stdio: ["ignore", "inherit", "inherit"] });
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(`http://127.0.0.1:${PORT}/health`)).ok) return;
    } catch {}
    await sleep(100);
  }
  throw new Error("server không lên");
}
const fails = [];
const check = (ok, msg) => {
  console.log(ok ? "PASS" : "FAIL", "social ·", msg);
  if (!ok) fails.push(msg);
};
const ticket = (uid, name, demo = false) => {
  const body = Buffer.from(JSON.stringify({ uid, name, demo, exp: Date.now() + 600000 })).toString("base64url");
  return `${body}.${createHmac("sha256", SECRET).update(body).digest("base64url")}`;
};
/** client có vé; realm = phòng vào (null = không vào phòng) */
function client(token, realm, name) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
  const got = [];
  const c = {
    ws,
    got,
    id: "",
    of: (t) => got.filter((m) => m.t === t),
    last: (t) => got.filter((m) => m.t === t).pop(),
    send: (m) => ws.send(typeof m === "string" ? m : JSON.stringify(m)),
    clear: () => (got.length = 0),
    async wait(pred, ms = 3000) {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) {
        const m = got.find(pred);
        if (m) return m;
        await sleep(25);
      }
      return null;
    },
    join(r) {
      c.send({ t: "join", realm: r, avatar: "", name });
    },
  };
  ws.on("message", (raw) => {
    const m = JSON.parse(raw.toString());
    if (m.t === "welcome") c.id = m.id;
    got.push(m);
  });
  return new Promise((res) =>
    ws.on("open", async () => {
      c.send({ t: "hello", token });
      await c.wait((m) => m.t === "socState");
      if (realm) {
        c.join(realm);
        await c.wait((m) => m.t === "joined");
      }
      res(c);
    }),
  );
}

try {
  await start();
  const TA = ticket("uid-aaaa", "An");
  const TB = ticket("uid-bbbb", "Bình");
  const TC = ticket("uid-cccc", "Chi");
  let A = await client(TA, "hub", "An");
  let B = await client(TB, "coast", "Bình");
  let C = await client(TC, "hub", "Chi");
  const D = await client(ticket("uid-dddd", "Demo", true), "hub", "Demo");
  const G = await client("anon:gggggggg-0000-0000-0000-000000000009", "hub", "Khách");
  const wel = A.last("welcome");
  check(["friends", "dm", "who"].every((f) => wel?.features?.includes(f)), `features có friends / dm / who: ${JSON.stringify(wel?.features)}`);
  check(A.last("socState")?.on === true && A.last("socState")?.acct === true, "tài khoản: socState on + acct");
  check(D.last("socState")?.acct === false && G.last("socState")?.acct === false, "demo / khách: acct = false");

  // ───── kết bạn: chỉ khi đã gặp ─────
  A.send({ t: "bud", op: "invite", id: B.id });
  let r = await A.wait((m) => m.t === "budRes" && m.op === "invite");
  check(r?.ok === false && r.why === "notmet", `mời người chưa gặp (khác phòng) → notmet: ${JSON.stringify(r)}`);
  B.join("hub");
  await B.wait((m) => m.t === "joined" && m.room?.startsWith("hub"));
  A.clear();
  A.send({ t: "bud", op: "invite", id: B.id });
  r = await A.wait((m) => m.t === "budRes" && m.op === "invite");
  check(r?.ok === true && r.name === "Bình", `cùng phòng → mời được: ${JSON.stringify(r)}`);
  const inv = await B.wait((m) => m.t === "budInv");
  check(!!inv && inv.name === "An" && /^[A-Za-z0-9_-]{12}$/.test(inv.k), `B nhận lời mời có tên + khoá (không lộ uid): ${JSON.stringify(inv)}`);
  check(!JSON.stringify(B.got).includes("uid-aaaa"), "không tin nào lộ uid của A cho B");
  const KA = inv?.k;
  B.send({ t: "budl" });
  const lb = await B.wait((m) => m.t === "budl");
  check(lb?.inv?.[0]?.k === KA && lb.friends.length === 0, "danh sách của B: 1 lời mời, 0 bạn");
  // uid giả trong tin bị bỏ qua: C nhận lời mời của A "thay B"
  C.send({ t: "bud", op: "accept", k: KA, uid: "uid-bbbb" });
  r = await C.wait((m) => m.t === "budRes" && m.op === "accept");
  check(r?.ok === false && r.why === "none", `uid giả trong tin bị bỏ qua (C không có lời mời): ${JSON.stringify(r)}`);
  A.clear();
  B.clear();
  B.send({ t: "bud", op: "accept", k: KA });
  r = await B.wait((m) => m.t === "budRes" && m.op === "accept");
  check(r?.ok === true, "B nhận lời mời");
  const la = await A.wait((m) => m.t === "budl" && m.friends.length === 1);
  const fb = la?.friends[0];
  check(fb?.name === "Bình" && fb.on === true && fb.realm === "hub" && fb.id === B.id, `A thấy B online ở hub (+ id kết nối để mời tổ / đi tới): ${JSON.stringify(fb)}`);
  const KB = fb?.k;

  // ───── đổi realm → bạn thấy cập nhật (gộp ≤ 1,5 s) ─────
  A.clear();
  B.join("coast");
  const pr = await A.wait((m) => m.t === "pres" && m.k === KB && m.realm === "coast", 4000);
  check(!!pr && pr.on === true, `B qua coast → A nhận pres: ${JSON.stringify(pr)}`);

  // ───── nhắn riêng ─────
  A.clear();
  B.clear();
  A.send({ t: "dm", k: KB, text: "chào zork, vào abc.com nhé 0912 345 678", c: 1 });
  const ack = await A.wait((m) => m.t === "dmAck" && m.c === 1);
  const din = await B.wait((m) => m.t === "dm");
  check(ack?.ok === true && ack.m?.o === 1, `A nhận biên nhận: ${JSON.stringify(ack)}`);
  check(!!din && din.m.k === KA && din.m.o === 0 && !/zork|abc\.com|0912/.test(din.m.text) && din.m.text.includes("•"), `B nhận tin ĐÃ LỌC (từ cấm, link, số điện thoại): ${JSON.stringify(din?.m)}`);
  await sleep(1100);
  A.send({ t: "dm", k: KB, q: "thanks", c: 2 });
  check((await A.wait((m) => m.t === "dmAck" && m.c === 2))?.ok === true && !!(await B.wait((m) => m.t === "dm" && m.m.q === "thanks")), "chat nhanh qua nhắn riêng");
  A.send({ t: "dm", k: KB, text: "abcdefghij ".repeat(60), c: 3 });
  const longAck = await A.wait((m) => m.t === "dmAck" && m.c === 3);
  check(longAck?.ok === true && Array.from(longAck.m.text).length <= 300 && Array.from(longAck.m.text).length > 120, `tin dài cắt còn ≤ 300 ký tự (${longAck?.m?.text?.length})`);
  A.send({ t: "dm", k: "AAAAAAAAAAAA", text: "hi", c: 4 });
  r = await A.wait((m) => m.t === "dmAck" && m.c === 4);
  check(r?.ok === false && r.why === "nofriend", `nhắn người không phải bạn → nofriend: ${JSON.stringify(r)}`);
  B.send({ t: "dmh", k: KA });
  const h = await B.wait((m) => m.t === "dmh");
  check(h?.list?.length === 3 && h.list[0].o === 0, `lịch sử B thấy 3 tin (mới nhất trước): ${h?.list?.length}`);
  B.send({ t: "budl" });
  const unread = await B.wait((m) => m.t === "budl" && m.friends.length === 1);
  check(unread?.friends[0]?.unread === 3, `chưa đọc = 3: ${unread?.friends[0]?.unread}`);
  B.clear();
  B.send({ t: "dmrd", k: KA });
  await sleep(100);
  B.send({ t: "budl" });
  const read = await B.wait((m) => m.t === "budl");
  check(!read?.friends[0]?.unread, "đánh dấu đã đọc → hết chưa đọc");
  // báo cáo: chỉ người nhận
  const mid = din?.m?.id;
  A.send({ t: "dmrep", id: mid });
  check((await A.wait((m) => m.t === "dmrep"))?.ok === false, "người gửi không tự báo cáo tin của mình");
  B.send({ t: "dmrep", id: mid });
  check((await B.wait((m) => m.t === "dmrep"))?.ok === true, "B báo cáo tin của A");
  const rep = existsSync(join(DATA, "chat-reports.jsonl")) ? readFileSync(join(DATA, "chat-reports.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l)).pop() : null;
  check(rep?.kind === "dm" && rep.senderId === "uid-aaaa" && rep.reporterId === "uid-bbbb" && Array.isArray(rep.context), `chat-reports.jsonl có dòng dm + ngữ cảnh: ${JSON.stringify(rep)?.slice(0, 200)}`);

  // ───── "Đang online" ─────
  C.send({ t: "who" });
  let w = await C.wait((m) => m.t === "who");
  check(w?.tot === 5 && w.n.hub === 4 && w.n.coast === 1, `số người theo realm: ${JSON.stringify(w?.n)} tổng ${w?.tot}`);
  check(w?.list?.some((e) => e.name === "Bình" && e.realm === "coast") && !w.list.some((e) => e.name === "Chi") && !w.list.some((e) => e.name === "Demo" || e.name === "Khách"), `danh sách: có B, không có chính mình / demo / khách: ${JSON.stringify(w?.list)}`);
  C.clear();
  C.send({ t: "who" });
  w = await C.wait((m) => m.t === "socErr" || m.t === "who", 800);
  check(w?.t === "socErr" && w.why === "rate", `"who" ≤ 1 / 3 s: ${JSON.stringify(w)}`);
  G.send({ t: "who" });
  check(!!(await G.wait((m) => m.t === "who")), "khách vẫn xem được Đang online (chỉ tên + realm)");

  // ───── ẩn trạng thái online ─────
  A.clear();
  B.send({ t: "hide", on: true });
  const hp = await A.wait((m) => m.t === "pres" && m.k === KB && m.on === false, 4000);
  check(!!hp && hp.realm === undefined && hp.id === undefined, `B ẩn → A thấy offline, không realm / id: ${JSON.stringify(hp)}`);
  await sleep(3100);
  C.clear();
  C.send({ t: "who" });
  w = await C.wait((m) => m.t === "who");
  check(w && !w.list.some((e) => e.name === "Bình") && !w.n.coast, `B ẩn → không có ở Đang online, không được đếm: ${JSON.stringify(w)}`);
  A.send({ t: "budl" });
  const lh = await A.wait((m) => m.t === "budl" && m.friends.length === 1);
  check(lh?.friends[0]?.on === false && !lh.friends[0].realm, "danh sách bạn của A: B offline");
  B.send({ t: "hide", on: false });
  check(!!(await A.wait((m) => m.t === "pres" && m.k === KB && m.on === true, 4000)), "B bỏ ẩn → A thấy online lại");

  // ───── bảo mật: khung quá cỡ, sai schema, demo / khách ─────
  A.clear();
  A.send({ t: "dm", k: KB, text: "y".repeat(3000), c: 9 });
  check((await A.wait((m) => m.t === "socErr"))?.why === "big", "khung > 2 KB → socErr big");
  A.clear();
  A.send({ t: "bud", op: "drop table", k: KB });
  check((await A.wait((m) => m.t === "socErr"))?.why === "bad", "sai schema → socErr bad");
  D.send({ t: "dm", k: KA, text: "hi", c: 1 });
  check((await D.wait((m) => m.t === "socErr"))?.why === "acct", "tài khoản demo không nhắn riêng được");
  G.send({ t: "bud", op: "invite", id: A.id });
  check((await G.wait((m) => m.t === "socErr"))?.why === "acct", "khách không kết bạn được");
  A.clear();
  A.send({ t: "bud", op: "invite", id: D.id });
  check((await A.wait((m) => m.t === "budRes"))?.why === "acct", "không mời demo được");

  // ───── hạn mức nhắn: 1 tin / s dồn 5 ─────
  await sleep(5200);
  A.clear();
  for (let i = 0; i < 12; i++) A.send({ t: "dm", k: KB, text: `nhanh ${i}`, c: 100 + i });
  await sleep(600);
  const acks = A.of("dmAck").filter((m) => m.c >= 100);
  check(acks.filter((m) => m.ok).length === 5 && acks.some((m) => m.why === "rate"), `12 tin dồn → 5 qua, còn lại rate (${acks.filter((m) => m.ok).length} qua)`);

  // ───── flood 1 000 tin từ A không làm chậm client khác ─────
  const rtt = async (c) => {
    const t0 = performance.now();
    await new Promise((res) => {
      c.ws.once("pong", res);
      c.ws.ping();
    });
    return performance.now() - t0;
  };
  const base = Math.max(await rtt(C), await rtt(C));
  const payload = JSON.stringify({ t: "dm", k: KB, text: "flood flood flood", c: 7 });
  const pings = [];
  const floodDone = (async () => {
    for (let i = 0; i < 1000; i++) {
      A.ws.send(i % 3 ? payload : JSON.stringify({ t: "who", pg: i % 5 }));
      if (i % 100 === 0) await sleep(1);
    }
  })();
  for (let i = 0; i < 8; i++) {
    pings.push(await rtt(C));
    await sleep(20);
  }
  await floodDone;
  pings.push(await rtt(C));
  const worst = Math.max(...pings);
  check(worst < 250, `flood 1 000 tin: ping client khác ≤ ${worst.toFixed(1)} ms (nền ${base.toFixed(1)} ms)`);
  await sleep(300);
  const hb = await (await fetch(`http://127.0.0.1:${PORT}/health`)).json();
  check(hb.ok && hb.social?.on === true, `server vẫn sống sau flood: ${JSON.stringify(hb.social)}`);

  // ───── chặn ─────
  await sleep(1200);
  A.clear();
  B.clear();
  B.send({ t: "bud", op: "block", k: KA });
  r = await B.wait((m) => m.t === "budRes" && m.op === "block");
  check(r?.ok === true, "B chặn A");
  const lab = await A.wait((m) => m.t === "budl");
  check(lab?.friends.length === 0, "A mất B khỏi danh sách bạn");
  const lbb = await B.wait((m) => m.t === "budl");
  check(lbb?.blocked?.[0]?.k === KA && lbb.blocked[0].name === "An", "B thấy A trong danh sách chặn");
  await sleep(1100);
  A.send({ t: "dm", k: KB, text: "sao chặn mình", c: 50 });
  r = await A.wait((m) => m.t === "dmAck" && m.c === 50);
  check(r?.ok === false && r.why === "nofriend", `bị chặn → không nhắn được: ${JSON.stringify(r)}`);
  B.join("hub");
  await B.wait((m) => m.t === "joined" && m.room?.startsWith("hub"));
  A.clear();
  A.send({ t: "bud", op: "invite", id: B.id });
  r = await A.wait((m) => m.t === "budRes" && m.op === "invite");
  check(r?.ok === false && r.why === "cant", `bị chặn → không mời được (lý do không lộ "chặn"): ${JSON.stringify(r)}`);
  check(!B.of("budInv").length, "B không nhận lời mời nào từ A sau khi chặn");
  C.clear();
  await sleep(3100);
  A.send({ t: "who" });
  w = await A.wait((m) => m.t === "who");
  check(w && !w.list.some((e) => e.name === "Bình"), "người chặn mình không hiện ở Đang online của mình");

  // A + C thành bạn (cùng phòng hub) — để kiểm sau khi khởi động lại
  A.clear();
  A.send({ t: "bud", op: "invite", id: C.id });
  const ic = await C.wait((m) => m.t === "budInv");
  C.send({ t: "bud", op: "accept", k: ic?.k });
  check(!!(await A.wait((m) => m.t === "budl" && m.friends.some((f) => f.name === "Chi"))), "A + C thành bạn");

  // ───── khởi động lại server: dữ liệu còn ─────
  for (const c of [A, B, C, D, G]) c.ws.close();
  srv.kill("SIGTERM");
  await new Promise((r) => srv.once("exit", r));
  await start();
  A = await client(TA, "hub", "An");
  B = await client(TB, "hub", "Bình");
  C = await client(TC, "hub", "Chi");
  A.send({ t: "budl" });
  const la2 = await A.wait((m) => m.t === "budl");
  check(la2?.friends.length === 1 && la2.friends[0].name === "Chi" && la2.friends[0].on === true, `khởi động lại: A vẫn có bạn C (online): ${JSON.stringify(la2?.friends)}`);
  B.send({ t: "budl" });
  const lb2 = await B.wait((m) => m.t === "budl");
  check(lb2?.blocked?.length === 1, "khởi động lại: danh sách chặn của B còn");

  // ───── DB bị khoá giữa chừng → tắt, realtime vẫn sống, mở lại ─────
  const { DatabaseSync } = await import("node:sqlite");
  const lock = new DatabaseSync(join(DATA, "social.db"));
  lock.exec("PRAGMA busy_timeout=0; BEGIN EXCLUSIVE");
  A.clear();
  C.clear();
  const KC = la2?.friends[0]?.k;
  await sleep(1100);
  A.send({ t: "dm", k: KC, text: "khi DB bị khoá", c: 77 });
  const offMsg = await C.wait((m) => m.t === "socState" && m.on === false, 3000);
  check(!!offMsg, "DB bị khoá → socState on:false tới mọi client");
  A.send({ t: "say", ch: "l", q: "hi" });
  check(!!(await A.wait((m) => m.t === "said")), "realtime vẫn chạy (chat Gần) khi bạn bè tắt");
  A.send({ t: "budl" });
  check((await A.wait((m) => m.t === "socErr"))?.why === "off", "tin bạn bè khi đang tắt → socErr off");
  lock.exec("ROLLBACK");
  lock.close();
  const back = await C.wait((m) => m.t === "socState" && m.on === true, 9000);
  check(!!back, "hết khoá → tự bật lại (thử lại sau SOCIAL_RETRY_MS)");
  A.clear();
  A.send({ t: "budl" });
  check((await A.wait((m) => m.t === "budl"))?.friends?.length === 1, "sau khi bật lại: dữ liệu nguyên vẹn");

  // ───── DB bị xoá giữa chừng ─────
  C.clear();
  for (const f of ["social.db", "social.db-wal", "social.db-shm"]) if (existsSync(join(DATA, f))) unlinkSync(join(DATA, f));
  check(!!(await C.wait((m) => m.t === "socState" && m.on === false, 7000)), "tệp DB bị xoá → tự tắt");
  const h3 = await (await fetch(`http://127.0.0.1:${PORT}/health`)).json();
  check(h3.ok === true && h3.players >= 3, `realtime vẫn sống: ${JSON.stringify(h3.social)}`);
  check(!!(await C.wait((m) => m.t === "socState" && m.on === true, 9000)), "thử lại → mở DB mới, bật lại");

  // ───── công tắc social.off ─────
  C.clear();
  writeFileSync(join(DATA, "social.off"), "");
  check(!!(await C.wait((m) => m.t === "socState" && m.on === false, 7000)), "tệp social.off → tắt ngay khi đang chạy");
  unlinkSync(join(DATA, "social.off"));
  check(!!(await C.wait((m) => m.t === "socState" && m.on === true, 9000)), "xoá social.off → bật lại");
  for (const c of [A, B, C]) c.ws.close();
} catch (e) {
  check(false, `ngoại lệ: ${e?.stack ?? e}`);
} finally {
  srv?.kill("SIGTERM");
  await sleep(200);
  try {
    rmSync(DATA, { recursive: true, force: true });
  } catch {}
}
console.log(fails.length ? `social: ${fails.length} FAIL` : "social: ALL PASS");
process.exit(fails.length ? 1 : 0);
