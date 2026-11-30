// Tự kiểm Làng Bến Mây F2 (realtime/farm.mjs) — chạy: node realtime/selftest-farm.mjs (Node ≥ 20; không cần node:sqlite).
// Server tạm cổng 2598, dữ liệu thư mục tạm, vé HMAC như web app. Kiểm:
//   gói vườn (sai schema / quá cỡ bị từ chối) → danh sách Ghé Vườn → ghé + tưới hộ (chỉ ô sống đang khô, mỗi ô 1 lần, hạn mức
//   ngày) → chủ nhận lượt tưới + xác nhận → thư lá có quà (lọc chữ, quà chỉ nhận 1 lần, khách không gõ chữ) → đổi 1–1 (mời, xa
//   quá bị từ chối, sửa đồ thì mất khoá, hai bên khoá + đồng ý mới xong, huỷ) → rác / khung lớn không làm sập server → khởi
//   động lại vẫn còn vườn + thư; uid lấy từ vé (mã vườn ổn định, không giả được).
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { createHmac } from "node:crypto";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const WebSocket = require("ws");
const HERE = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.SELFTEST_FARM_PORT || 2598);
const DATA = mkdtempSync(join(tmpdir(), "rt-farm-"));
const SECRET = "selftest-farm-secret";
writeFileSync(join(DATA, "chat-words.json"), JSON.stringify({ sub: ["zork"], tok: ["blarg"] }));
const env = { ...process.env, PORT: String(PORT), ALLOW_ANON: "1", ALLOW_ANON_CHAT: "", WORLD_RT_SECRET: SECRET, DATA_DIR: DATA, FACTORY_ENABLED: "0", SOCIAL_ENABLED: "0" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let srv = null;
async function start() {
  srv = spawn(process.execPath, [join(HERE, "server.mjs")], { env, stdio: ["ignore", "inherit", "inherit"] });
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`http://127.0.0.1:${PORT}/health`)).ok) return;
    } catch {}
    await sleep(100);
  }
  throw new Error("server không lên");
}
async function stop() {
  if (!srv) return;
  const p = new Promise((r) => srv.once("exit", r));
  srv.kill("SIGTERM");
  await Promise.race([p, sleep(3000)]);
  srv = null;
}
const fails = [];
const check = (ok, msg) => {
  console.log(ok ? "PASS" : "FAIL", "farm ·", msg);
  if (!ok) fails.push(msg);
};
const ticket = (uid, name) => {
  const body = Buffer.from(JSON.stringify({ uid, name, demo: false, exp: Date.now() + 600000 })).toString("base64url");
  return `${body}.${createHmac("sha256", SECRET).update(body).digest("base64url")}`;
};
function client(token, name) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
  const got = [];
  const c = {
    ws,
    got,
    id: "",
    last: (t) => got.filter((m) => m.t === t).pop(),
    send: (m) => ws.readyState === 1 && ws.send(typeof m === "string" ? m : JSON.stringify(m)),
    clear: () => (got.length = 0),
    async wait(pred, ms = 3000) {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) {
        const m = got.find(pred);
        if (m) return m;
        await sleep(20);
      }
      return null;
    },
    async at(x, z) {
      c.send({ t: "s", s: [x, 0, z, 0, "idle", null, null, "", null] });
      await sleep(40);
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
      await c.wait((m) => m.t === "welcome");
      c.send({ t: "join", realm: "farm", name, avatar: "adventurer" });
      await c.wait((m) => m.t === "joined");
      c.send({ t: "fmHi", name, av: "adventurer" });
      await c.wait((m) => m.t === "fmMe");
      res(c);
    }),
  );
}
/** vườn mẫu: ô (−39, −15) củ cải khô, (−38, −15) cà chua ẩm, (−37, −15) cây chết, (−36, −15) bắp cải đang héo */
const garden = () => ({
  day: 3,
  min: 600,
  season: 0,
  t: [
    [-39, -15, 0, 1, 3, 1, 0],
    [-38, -15, 80, 3, 4, 1, 0],
    [-37, -15, 0, 2, 3, 1, 4],
    [-36, -15, 10, 2, 2, 2, 2],
  ],
});

try {
  await start();
  const A = await client(ticket("user-a", "An"), "An");
  const B = await client(ticket("user-b", "Bình"), "Bình");
  const gidA = A.last("fmMe").gid;
  check(typeof gidA === "string" && gidA.length === 12 && gidA !== B.last("fmMe").gid, "mã vườn 12 ký tự, khác nhau theo uid");

  // ── gói vườn ──
  A.send({ t: "fmPub", g: { ...garden(), t: [[1, 2, 3]] } });
  check(!!(await A.wait((m) => m.t === "fmErr" && m.why === "garden")), "gói vườn sai schema bị từ chối");
  A.send({ t: "fmPub", g: garden() });
  await sleep(150);
  B.send({ t: "fmList" });
  const list = await B.wait((m) => m.t === "fmList");
  const row = list?.gs.find((g) => g.gid === gidA);
  check(!!row && row.name === "An" && row.on === true && row.crops === 3 && row.thirsty === 2, "Ghé Vườn: thấy vườn của An (online, 3 cây sống, 2 ô khát)");

  // ── ghé + tưới hộ ──
  B.send({ t: "fmWater", gid: gidA, x: -39, z: -15 });
  check((await B.wait((m) => m.t === "fmWaterRes"))?.ok === false, "chưa ghé thì không tưới được");
  B.clear();
  B.send({ t: "fmVisit", gid: gidA });
  const gv = await B.wait((m) => m.t === "fmGarden");
  check(gv?.g?.t?.length === 4 && gv.on === true, "ghé vườn nhận ảnh chụp vườn");
  check(!!(await A.wait((m) => m.t === "fmGuest" && m.on && m.name === "Bình")), "chủ vườn biết có khách");
  A.clear();
  B.clear();
  B.send({ t: "fmWater", gid: gidA, x: -39, z: -15 });
  const w1 = await B.wait((m) => m.t === "fmWaterRes");
  check(w1?.ok === true, "tưới hộ ô khô có cây sống: được");
  const h = await A.wait((m) => m.t === "fmHelp");
  check(h?.help?.[0]?.x === -39 && h.help[0].by === "Bình", "chủ nhận lượt tưới hộ (ai tưới, ô nào)");
  B.clear();
  for (const [x, why] of [
    [-39, "again"],
    [-38, "tile"],
    [-37, "tile"],
    [-50, "tile"],
  ]) {
    B.send({ t: "fmWater", gid: gidA, x, z: -15 });
    const r = await B.wait((m) => m.t === "fmWaterRes" && m.x === x);
    check(r?.ok === false && r.why === why, `tưới hộ ô ${x}: từ chối (${why})`);
    B.clear();
    await sleep(260);
  }
  B.send({ t: "fmWater", gid: gidA, x: -36, z: -15 });
  check((await B.wait((m) => m.t === "fmWaterRes"))?.ok === true, "cứu cây đang héo giúp bạn: được");
  // chủ xác nhận đã áp → lần vào sau không còn lượt chờ
  A.send({ t: "fmHelpAck", ids: [h.help[0].id] });
  await sleep(100);
  A.send({ t: "fmHi", name: "An", av: "adventurer" });
  const me2 = await A.wait((m) => m.t === "fmMe" && Array.isArray(m.help) && m.help.length === 1);
  check(!!me2, "lượt tưới đã xác nhận bị xoá, còn 1 lượt chưa áp");

  // ── thư lá ──
  B.clear();
  A.clear();
  B.send({ t: "fmMail", to: gidA, p: 3, x: "chào zork nhé", g: { k: "tomato:2", n: 2 }, c: 7 });
  const mr = await B.wait((m) => m.t === "fmMailRes" && m.c === 7);
  check(mr?.ok === true && mr.g?.k === "tomato:2", "gửi thư lá kèm 2 cà chua");
  check(!!(await A.wait((m) => m.t === "fmMailNew" && m.unread === 1)), "người nhận online được báo thư mới");
  B.send({ t: "fmMail", to: gidA, p: 99, c: 8 });
  check((await B.wait((m) => m.t === "fmMailRes" && m.c === 8))?.why === "bad", "câu mẫu ngoài danh sách bị từ chối");
  await sleep(5200);
  B.send({ t: "fmMail", to: gidA, p: 1, g: { k: "gold:1", n: 1 }, c: 9 });
  check((await B.wait((m) => m.t === "fmMailRes" && m.c === 9))?.why === "bad", "quà không phải đồ trong game bị từ chối");
  A.send({ t: "fmBox" });
  const box = await A.wait((m) => m.t === "fmBox");
  const L = box?.mail?.[0];
  check(!!L && L.name === "Bình" && L.p === 3 && !L.got, "hộp thư có lá thư của Bình");
  check(!!L && !/zork/i.test(L.x), "chữ trong thư đã lọc (khách tài khoản: theo luật chat)");
  A.send({ t: "fmClaim", id: L.id });
  const c1 = await A.wait((m) => m.t === "fmClaim");
  A.clear();
  A.send({ t: "fmClaim", id: L.id });
  const c2 = await A.wait((m) => m.t === "fmClaim");
  check(c1?.ok === true && c1.g?.n === 2 && c2?.ok === false, "quà trong thư chỉ nhận được MỘT lần");

  // ── đổi 1–1 ──
  await A.at(10, 8);
  await B.at(30, 8);
  A.clear();
  B.clear();
  A.send({ t: "fmTr", op: "ask", to: B.id });
  check((await A.wait((m) => m.t === "fmTrEnd"))?.why === "far", "đứng xa quá 8 m: không mời đổi được");
  await B.at(12, 9);
  A.clear();
  A.send({ t: "fmTr", op: "ask", to: B.id });
  const ask = await B.wait((m) => m.t === "fmTrAsk");
  check(ask?.from === A.id && ask.name === "An", "Bình nhận lời mời đổi đồ của An");
  B.send({ t: "fmTr", op: "yes", from: A.id });
  check(!!(await A.wait((m) => m.t === "fmTr")), "mở phiên đổi cho cả hai");
  A.send({ t: "fmTr", op: "set", items: { "radish:1": 3 } });
  B.send({ t: "fmTr", op: "set", items: { "seed:tomato": 2, bogus: 1 } });
  check(!!(await B.wait((m) => m.t === "fmErr" && m.why === "trade:bad")), "bày món lạ bị từ chối");
  B.send({ t: "fmTr", op: "set", items: { "seed:tomato": 2 } });
  await sleep(100);
  A.send({ t: "fmTr", op: "lock" });
  await sleep(80);
  B.send({ t: "fmTr", op: "set", items: { "seed:tomato": 1 } });
  await sleep(100);
  const v1 = A.last("fmTr")?.v;
  check(v1?.me?.lock === false && v1.them.items["seed:tomato"] === 1, "bạn đổi đồ sau khi mình khoá → khoá về 0");
  A.send({ t: "fmTr", op: "ok" });
  check(!!(await A.wait((m) => m.t === "fmErr" && m.why === "trade:stage")), "chưa khoá cả hai thì chưa đồng ý được");
  A.send({ t: "fmTr", op: "lock" });
  B.send({ t: "fmTr", op: "lock" });
  await sleep(100);
  check(A.last("fmTr")?.v?.stage === "review", "hai bên khoá → xem lại");
  A.send({ t: "fmTr", op: "ok" });
  B.send({ t: "fmTr", op: "ok" });
  const dA = await A.wait((m) => m.t === "fmTrDone");
  const dB = await B.wait((m) => m.t === "fmTrDone");
  check(dA?.give?.["radish:1"] === 3 && dA.get?.["seed:tomato"] === 1 && dB?.give?.["seed:tomato"] === 1 && dB.get?.["radish:1"] === 3, "đổi xong: mỗi bên nhận đúng đồ của bên kia");
  A.clear();
  B.clear();
  A.send({ t: "fmTr", op: "ask", to: B.id });
  await B.wait((m) => m.t === "fmTrAsk");
  B.send({ t: "fmTr", op: "yes", from: A.id });
  await A.wait((m) => m.t === "fmTr");
  B.send({ t: "fmTr", op: "cancel" });
  check(!!(await A.wait((m) => m.t === "fmTrEnd" && m.why === "cancel")), "huỷ phiên đổi: bên kia được báo");

  // ── F2 cộng đồng: Cầu Gom Gỗ ──
  A.clear();
  await sleep(2100);
  A.send({ t: "fmHi", name: "An", av: "adventurer" });
  await A.wait((m) => m.t === "fmStalls");
  check(A.got.some((m) => m.t === "fmBridge" && m.total === 0) && A.got.some((m) => m.t === "fmLanSt" && m.chain?.n === 2) && A.got.some((m) => m.t === "fmStalls"), "vào làng nhận tiến độ cầu, dòng đèn (Bà Gió thả sẵn 2 đèn), khăn chợ");
  A.clear();
  B.clear();
  A.send({ t: "fmWood", n: 12 });
  const wr = await A.wait((m) => m.t === "fmWoodRes");
  check(wr?.ok === true && wr.n === 12, "góp 12 gỗ cho cầu: được");
  const bb = await B.wait((m) => m.t === "fmBridge" && m.total === 12);
  check(!!bb && bb.top?.[0]?.name === "An" && bb.top[0].n === 12 && bb.by === "An", "cả làng thấy cầu lên 12 gỗ + bia đá ghi tên An");
  A.clear();
  A.send({ t: "fmWood", n: 99 });
  check((await A.wait((m) => m.t === "fmWoodRes"))?.ok === false, "góp quá 20 gỗ một lần: từ chối");
  for (let i = 0; i < 2; i++) {
    await sleep(1100);
    A.send({ t: "fmWood", n: 20 });
  }
  await sleep(300);
  const wr3 = A.got.filter((m) => m.t === "fmWoodRes").pop();
  check(wr3?.ok === true && wr3.n === 8 && wr3.mine === 40, "hạn mức 40 gỗ / người / ngày: lần cuối chỉ nhận 8");

  // ── Đèn Trôi Bến ──
  A.clear();
  B.clear();
  A.send({ t: "fmLan", c: 0 });
  const l1 = await B.wait((m) => m.t === "fmLan");
  check(l1?.d?.ok === true && l1.d.by === "An" && l1.chain.n === 3, "thả đèn đúng mẫu (son sau lam): dòng dài thêm, cả làng thấy");
  await sleep(2100);
  B.send({ t: "fmLan", c: 3 });
  const l2 = await A.wait((m) => m.t === "fmLan" && m.d.by === "Bình");
  check(l2?.d?.ok === false && l2.chain.n === 2, "thả sai màu: đèn tắt, dòng tan về lượt mẫu đầu");
  B.send({ t: "fmLan", c: 9 });
  check(!!(await B.wait((m) => m.t === "fmErr" && /^lan:/.test(m.why))), "màu đèn lạ / thả dồn dập: từ chối");
  check(l2?.top?.[0]?.name === "An" && l2.top[0].n === 1, "bảng đêm nay đếm đèn đúng");

  // ── Chợ Trải Khăn ──
  A.clear();
  B.clear();
  B.send({ t: "fmBack" });
  await A.at(10, 12);
  await B.at(11, 12);
  A.send({ t: "fmStall", op: "open", spot: 0, items: [{ k: "radish:1", n: 2, p: 999 }] });
  check((await A.wait((m) => m.t === "fmStallRes"))?.why === "bad", "giá ngoài dải: không trải được khăn");
  A.clear();
  A.send({ t: "fmStall", op: "open", spot: 0, items: [{ k: "radish:1", n: 2, p: 36 }, { k: "wood", n: 1, p: 6 }] });
  check((await A.wait((m) => m.t === "fmStallRes"))?.ok === true, "trải khăn bày củ cải + gỗ");
  const ss = await B.wait((m) => m.t === "fmStalls" && m.s.length === 1);
  check(ss?.s?.[0]?.name === "An" && ss.s[0].items.length === 2, "người khác thấy khăn của An");
  B.clear();
  B.send({ t: "fmStall", op: "open", spot: 0, items: [{ k: "compost", n: 1, p: 4 }] });
  check((await B.wait((m) => m.t === "fmStallRes"))?.why === "taken", "chỗ đã có khăn: không trải chồng");
  A.clear();
  B.clear();
  B.send({ t: "fmStall", op: "buy", spot: 0, k: "radish:1" });
  const br = await B.wait((m) => m.t === "fmBuyRes");
  const sd = await A.wait((m) => m.t === "fmSold");
  check(br?.ok === true && br.p === 36 && sd?.p === 36 && sd.name === "Bình", "Bình mua 1 củ cải 36 xu, An được báo đã bán");
  A.send({ t: "fmStall", op: "buy", spot: 0, k: "wood" });
  check((await A.wait((m) => m.t === "fmBuyRes"))?.ok === false, "không tự mua khăn của mình");
  await B.at(40, 12);
  B.clear();
  await sleep(200);
  B.send({ t: "fmStall", op: "buy", spot: 0, k: "wood" });
  check((await B.wait((m) => m.t === "fmBuyRes"))?.why === "far", "đứng xa khăn: không mua được");
  await B.at(11, 12);
  B.clear();
  A.send({ t: "fmStall", op: "close" });
  check(!!(await B.wait((m) => m.t === "fmStalls" && m.s.length === 0)), "gấp khăn: khăn biến mất với cả làng");
  A.send({ t: "fmStall", op: "open", spot: 1, items: [{ k: "wood", n: 1, p: 6 }] });
  await B.wait((m) => m.t === "fmStalls" && m.s.length === 1);
  B.clear();

  // ── rác / khung lớn ──
  const t0 = Date.now();
  for (let i = 0; i < 300; i++) B.send(i % 3 ? { t: "fmWater", gid: 1, x: "a" } : i % 2 ? '{"t":"fmPub","g":' : { t: "fmTr", op: { x: 1 } });
  B.send({ t: "fmMail", to: gidA, p: 1, x: "x".repeat(12000), c: 1 });
  A.clear();
  A.send({ t: "fmList" });
  check(!!(await A.wait((m) => m.t === "fmList")) && Date.now() - t0 < 4000, "300 tin rác + khung lớn: server vẫn trả lời");
  check((await fetch(`http://127.0.0.1:${PORT}/health`)).ok, "server còn sống sau tin rác");

  // ── khởi động lại: vườn + thư còn ──
  A.ws.close();
  check(!!(await B.wait((m) => m.t === "fmStalls" && m.s.length === 0)), "người bán rời làng: khăn tự gấp");
  B.ws.close();
  await stop();
  await start();
  const A2 = await client(ticket("user-a", "An"), "An");
  check(A2.last("fmMe")?.gid === gidA, "khởi động lại: cùng uid → cùng mã vườn");
  A2.send({ t: "fmBox" });
  const box2 = await A2.wait((m) => m.t === "fmBox");
  check(box2?.mail?.[0]?.got === true, "khởi động lại: thư + cờ đã nhận quà còn nguyên");
  const C = await client(ticket("user-c", "Chi"), "Chi");
  C.send({ t: "fmList" });
  check(!!(await C.wait((m) => m.t === "fmList" && m.gs.some((g) => g.gid === gidA && g.thirsty === 0))), "khởi động lại: vườn còn, ô đã được tưới hộ");
  check(C.got.some((m) => m.t === "fmBridge" && m.total === 40 && m.top?.[0]?.name === "An"), "khởi động lại: Cầu Gom Gỗ còn 40 gỗ + tên người góp");
  A2.ws.close();
  C.ws.close();
} catch (e) {
  check(false, "lỗi: " + (e?.stack || e));
} finally {
  await stop();
  try {
    rmSync(DATA, { recursive: true, force: true });
  } catch {}
}
console.log(fails.length ? `FARM SELFTEST: ${fails.length} lỗi` : "FARM SELFTEST: OK");
process.exit(fails.length ? 1 : 0);
