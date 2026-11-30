// Tự kiểm server realtime (chạy: node realtime/selftest.mjs) — server tạm cổng 2599, ALLOW_ANON, dữ liệu trong thư mục tạm:
//   cờ câu đố dùng chung của đồ thị khu Mê cung Hoạ âm (tin "zf": chốt, lọc, giới hạn, người vào sau nhận),
//   tên tự đặt (lọc), tên mặc định, đổi tên (gộp trong 2 s, phát tên mới nhất), quaternion nghiêng s[8] (hợp lệ / rác),
//   Hầm Bổ đề: lập tổ đội theo mã, vào bằng mã, mã sai, sẵn sàng → bắt đầu, ghế theo uid khi kết nối lại, đầy ghế, bộ ảnh chụp giữ thứ tự cũ
//   Lò rèn Ma trận: một thông điệp "forge" → người khác nhận đúng 1 tin + đúng khối, người vào sau thấy, op sai / đứng xa / dồn dập bị bỏ
//   G6: đăng ký theo cột chunk — "joined" rỗng, ảnh chụp "chunks" đúng cột, "edit" chỉ tới người đăng ký, đăng ký lại nhận khối mới
//   Boss Vùng Kỳ quan nhiều người: triệu hồi (rác / xa bị bỏ), chủ trận, trạng thái chủ → khách, đòn khách → chủ (kẹp), trận gần
//   → vào trận cũ, người vào sau nhận trạng thái, chủ rời → chọn chủ mới, chỉ chủ kết thúc trận
//   Chat an toàn + ping (coop-chat § 1): features trong welcome, chatState (khách không gõ chữ), say → said theo kênh (Gần 20 m,
//   Thế giới qua mọi phòng, Tổ đội), lọc phía server (từ cấm thử, liên kết, độ dài), chặn spam / trùng / kênh Thế giới 8 s,
//   khách chỉ chat nhanh, lịch sử cho người vào sau, ping (loại / tầm / 1,5 s), báo cáo → chat-reports.jsonl, công tắc chat.off
//   Tổ đội (coop-chat § 2): features "party", mời → partyInv, nhận → party {id, seed, leader, members}, tối đa 4, chỉ trưởng tổ
//   mời ra, trưởng tổ rời → chuyển trưởng, từ chối → báo người mời, mất kết nối → giữ chỗ (on=false) rồi kết nối lại nhận lại chỗ,
//   realm của bạn cùng tổ, kênh chat Tổ đội qua mọi realm, gục / kéo dậy (gần mới được), thao tác dồn dập bị giới hạn
//   Tơ nhện / thẻ mặt / kéo bạn (face-grapple): features, gr chỉ tới cùng phòng (rác / quá xa / móc người ngoài tổ bị bỏ, giới hạn
//   tần suất, thả dây), mã thẻ mặt (hợp lệ / rác, join + face + joined.peers, null = tắt), yank (ngoài tổ, chính mình, xa, tắt cho
//   kéo, được, hồi chiêu, dồn dập), dây móc vào bạn cùng tổ
//   Ảnh thẻ mặt tự tải (realtime/upload.mjs, docs/ai-reviews/cdn-assets/PLAN.md): PUT có chữ ký → file tên ngẫu nhiên trong
//   FACE_UPLOAD_DIR, phát lại / sai chữ ký / hết hạn / sai băm / không phải ảnh / quá cỡ bị từ chối; claim "fp" trong vé → hồ sơ
//   peer có fp chỉ khi xin ph: 1 (khách ẩn danh / tin client tự gửi fp không có tác dụng); thu hồi → peer mất fp; DELETE xoá file
//   Nhà máy co-op (factory): lập / vào phòng bằng mã, hai người cùng ô, gửi lại trước / sau biên nhận, dup, công cụ ngoài màn, tần suất,
//   bản sao = digest máy chủ, vào giữa chừng, nối lại chỉ tick đã lỡ, chấm chính thức (phòng màn 1 + solo màn 4), băng thông lúc yên,
//   kill -9 giữa phiên → khởi động lại cùng DATA → phục hồi từ nhật ký (epoch + 1, công trình đã báo còn, gửi lại = biên nhận cũ)
//   Bạn bè · online · nhắn riêng: realtime/selftest-friends.mjs (chạy ở cuối — server riêng cổng 2597)
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
import { mkdtempSync, writeFileSync, readFileSync, existsSync, unlinkSync } from "node:fs";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const HERE = dirname(fileURLToPath(import.meta.url));
const WebSocket = require("ws");
const PORT = 2599;
const DATA = mkdtempSync(join(tmpdir(), "rt-"));
// danh sách từ cấm THỬ (từ bịa, không phải từ thật) — danh sách thật là dữ liệu riêng của máy chủ, không nằm trong git
writeFileSync(join(DATA, "chat-words.json"), JSON.stringify({ sub: ["zork"], tok: ["blarg"] }));
const SECRET = "selftest-secret";
const srv = spawn(process.execPath, [join(HERE, "server.mjs")], {
  env: { ...process.env, PORT: String(PORT), ALLOW_ANON: "1", ALLOW_ANON_CHAT: "", CHAT_ENABLED: "1", WORLD_RT_SECRET: SECRET, DATA_DIR: DATA, FACE_UPLOAD_DIR: join(DATA, "faces") },
  stdio: "inherit",
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(800);
function client(uid, name) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
  const got = [];
  ws.on("message", (raw) => got.push(JSON.parse(raw.toString())));
  return new Promise((res) =>
    ws.on("open", () => {
      ws.send(JSON.stringify({ t: "hello", token: "anon:" + uid }));
      setTimeout(() => {
        ws.send(JSON.stringify({ t: "join", realm: "siren", avatar: "", name }));
        res({ ws, got });
      }, 200);
    }),
  );
}
const fails = [];
const check = (ok, msg) => { console.log(ok ? "PASS" : "FAIL", msg); if (!ok) fails.push(msg); };
const a = await client("aaaaaaaa-0000-0000-0000-000000000001", "  Lê <b>Đức</b>\tAnh  ");
const b = await client("bbbbbbbb-0000-0000-0000-000000000002", "");
await sleep(300);
const q = [0, 0, Math.sin(Math.PI / 4), Math.cos(Math.PI / 4)];
a.ws.send(JSON.stringify({ t: "s", s: [1, 2, 3, 0.5, "walk", null, null, "", q] }));
b.ws.send(JSON.stringify({ t: "s", s: [4, 0, 6, 0, "idle", null, null, "", [5, 5, 5, 5]] }));
await sleep(350);
const snapB = b.got.filter((m) => m.t === "snap").pop();
const rowA = snapB?.p.find((r) => r[1] === 1 && r[3] === 3);
check(!!rowA, "B nhận ảnh chụp của A");
check(rowA?.[8] === "Lê bĐứcb Anh", `tên A đã lọc: ${JSON.stringify(rowA?.[8])}`);
check(Array.isArray(rowA?.[10]) && Math.abs(rowA[10][2] - 0.707) < 0.002, `quaternion nghiêng của A: ${JSON.stringify(rowA?.[10])}`);
const snapA = a.got.filter((m) => m.t === "snap").pop();
const rowB = snapA?.p.find((r) => r[1] === 4);
check(rowB?.[8] === "Guest", `B không đặt tên → tên tài khoản: ${JSON.stringify(rowB?.[8])}`);
check(rowB?.[10] === null, "quaternion rác của B bị bỏ (null)");
a.ws.send(JSON.stringify({ t: "name", name: "Minh" }));
await sleep(200);
const ren = b.got.filter((m) => m.t === "peer").pop();
check(ren?.name === "Minh", `đổi tên phát cho cả phòng: ${JSON.stringify(ren?.name)}`);
a.ws.send(JSON.stringify({ t: "name", name: "Spam" }));
await sleep(200);
const ren2 = b.got.filter((m) => m.t === "peer").pop();
check(ren2?.name === "Minh", "đổi tên lần 2 trong 2 s chưa phát ngay");
a.ws.send(JSON.stringify({ t: "name", name: "Minh Anh" }));
await sleep(2000);
const ren3 = b.got.filter((m) => m.t === "peer").pop();
check(ren3?.name === "Minh Anh", `hết cửa sổ 2 s → phát tên MỚI NHẤT: ${JSON.stringify(ren3?.name)}`);
// ───── Đồ thị khu Mê cung Hoạ âm: s[9] = id khu → ảnh chụp vị trí 11 (chỉ khi khác hub) ─────
a.ws.send(JSON.stringify({ t: "s", s: [2000.5, 0, 1, 0, "walk", null, null, "", null, "desert"] }));
await sleep(350);
let zr = b.got.filter((m) => m.t === "snap").pop()?.p.find((r) => r[1] === 2000.5);
check(Array.isArray(zr) && zr.length === 12 && zr[11] === "desert", `id khu đi qua ảnh chụp ở vị trí 11: ${JSON.stringify(zr?.[11])}`);
const zb = a.got.filter((m) => m.t === "snap").pop()?.p.find((r) => r[1] === 4);
check(Array.isArray(zb) && zb.length === 11, "người ở hub (gói cũ 9 phần tử) giữ dòng 11 phần tử");
a.ws.send(JSON.stringify({ t: "s", s: [2000.25, 0, 1, 0, "walk", null, null, "", null, "Bad Zone!"] }));
await sleep(350);
zr = b.got.filter((m) => m.t === "snap").pop()?.p.find((r) => r[1] === 2000.25);
check(Array.isArray(zr) && zr.length === 11, "id khu bậy bị lọc (coi như hub)");
a.ws.send(JSON.stringify({ t: "s", s: [3, 0, 1, 0, "walk", null, null, "", null, "keys", "extra"] }));
await sleep(350);
zr = b.got.filter((m) => m.t === "snap").pop()?.p.find((r) => r[1] === 3);
check(!zr, "gói quá 10 phần tử bị bỏ");
// ───── Cờ câu đố dùng chung của đồ thị khu (tin "zf"): đê / vé chốt, mode sa mạc, rác bị bỏ, người vào sau nhận ─────
const zfOf = (c) => c.got.filter((m) => m.t === "zf").pop()?.f;
a.ws.send(JSON.stringify({ t: "zf", k: "dike", v: 1 }));
await sleep(250);
check(zfOf(b)?.dike === 1 && zfOf(a)?.dike === 1, `đê hạ → cả phòng nhận (kể cả người gửi): ${JSON.stringify(zfOf(b))}`);
const nZf = () => b.got.filter((m) => m.t === "zf").length;
let n0 = nZf();
b.ws.send(JSON.stringify({ t: "zf", k: "dike", v: 0 }));
b.ws.send(JSON.stringify({ t: "zf", k: "Bad Key", v: 1 }));
b.ws.send(JSON.stringify({ t: "zf", k: "desert", v: 99 }));
await sleep(300);
check(nZf() === n0 && zfOf(b).dike === 1, "đê đã hạ không dựng lại; khoá rác / giá trị ngoài 0…15 bị bỏ (không phát)");
// gửi dồn dập: chỉ ≤ 4 tin / giây được nhận
await sleep(1100);
n0 = nZf();
for (let i = 0; i < 10; i++) a.ws.send(JSON.stringify({ t: "zf", k: "desert", v: i % 5 }));
await sleep(300);
const burst = nZf() - n0;
check(burst >= 1 && burst <= 5, `gửi dồn 10 tin → bị giới hạn (${burst} tin phát)`);
const lateZ = await client("cccccccc-0000-0000-0000-00000000000c", "Muộn");
await sleep(300);
check(zfOf(lateZ)?.dike === 1 && typeof zfOf(lateZ)?.desert === "number", `người vào sau nhận cờ hiện tại: ${JSON.stringify(zfOf(lateZ))}`);
lateZ.ws.close();
a.ws.close(); b.ws.close();

// ───── Hầm Bổ đề: tổ đội theo mã ─────
function vclient(uid, name, code) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
  const got = [];
  ws.on("message", (raw) => got.push(JSON.parse(raw.toString())));
  return new Promise((res) =>
    ws.on("open", () => {
      ws.send(JSON.stringify({ t: "hello", token: "anon:" + uid }));
      setTimeout(() => {
        ws.send(JSON.stringify({ t: "join", realm: "vault", avatar: "", name, code }));
        setTimeout(() => res({ ws, got, last: (t) => got.filter((m) => m.t === t).pop() }), 250);
      }, 150);
    }),
  );
}
const lastV = (c) => c.got.filter((m) => m.t === "snap" && m.v).map((m) => m.v).pop() ?? c.last("vault")?.s;
const va = (c, a) => c.ws.send(JSON.stringify({ t: "va", a }));
const UA = "cccccccc-0000-0000-0000-00000000000a";
const UB = "dddddddd-0000-0000-0000-00000000000b";
const pa = await vclient(UA, "Lan", "new");
const code = pa.last("vault")?.code;
check(/^[ACDEFHJKMNPRTUVWXY3479]{4}$/.test(code ?? ""), `lập tổ đội → mã ${code}`);
check(pa.last("vault")?.seat === 0, "người lập ngồi ghế 0");
const pb = await vclient(UB, "Minh", code);
check(pb.last("vault")?.seat === 1, "vào bằng mã → ghế 1");
const bad = await vclient("eeeeeeee-0000-0000-0000-00000000000e", "X", "AAAA");
check(bad.last("vault")?.error === "nocode", "mã không tồn tại → báo lỗi");
bad.ws.close();
pa.ws.send(JSON.stringify({ t: "s", s: [0, 0, 6.6, 0, "idle", null, null, "", null] }));
pb.ws.send(JSON.stringify({ t: "s", s: [1, 0, 6.6, 0, "idle", null, null, "", null] }));
va(pa, { k: "start" });
await sleep(300);
check(lastV(pa)?.phase === "lobby", "chưa đủ người sẵn sàng thì chưa bắt đầu");
va(pa, { k: "ready" });
va(pb, { k: "ready" });
await sleep(400);
const v1 = lastV(pa);
check(v1?.phase === "play" && v1?.n === 2 && v1?.ch === 0, `cả hai sẵn sàng → bắt đầu Ngưỡng cửa (N = ${v1?.n})`);
check(!JSON.stringify(v1).includes(UA), "trạng thái gửi đi không chứa uid");
const row = pa.got.filter((m) => m.t === "snap" && m.p.length).pop()?.p.find((r) => r[8] === "Minh");
check(Array.isArray(row) && row.length === 11 && row[1] === 1, "ảnh chụp tổ đội giữ thứ tự [id, …state(7), name, avatar, tilt]");
va(pb, { k: "say", id: "nice" });
va(pb, { k: "say", id: "<script>" });
await sleep(300);
const says = (lastV(pa)?.ev ?? []).filter((e) => e.k === "say");
check(says.length === 1 && says[0].s === "nice" && says[0].by === 1, "nói nhanh: chỉ câu có sẵn được chuyển tiếp");
// máy bắn đá: cú chạm / dời điểm tựa ngoài phòng Cân (hoặc số rác) bị bỏ — không có sự kiện plunge / launch
va(pb, { k: "plunge", vy: 28.3 });
va(pb, { k: "plunge", vy: 1e9 });
va(pa, { k: "socket", i: 2 });
await sleep(300);
check(!(lastV(pa)?.ev ?? []).some((e) => e.k === "plunge" || e.k === "launch"), "máy bắn: cú chạm sai phòng / vy rác bị server bỏ");
pb.ws.close();
await sleep(400);
check(lastV(pa)?.seats?.[1]?.conn === false, "B rời → ghế 1 do Tiếng Vọng giữ");
const pc = await vclient("ffffffff-0000-0000-0000-00000000000f", "C", code);
check(pc.last("vault")?.error === "full", "người lạ vào khi N đã khoá và ghế B còn hạn giữ → đầy");
pc.ws.close();
const pb2 = await vclient(UB, "Minh", code);
check(pb2.last("vault")?.seat === 1, "B kết nối lại (cùng uid) → lấy lại ghế 1");
await sleep(300);
check(lastV(pa)?.seats?.[1]?.conn === true, "ghế 1 trở lại là người");
pa.ws.close(); pb2.ws.close();

// ───── Lò rèn Ma trận: MỘT thông điệp "forge" thay hàng trăm "edit" (Vùng Kỳ quan) ─────
const forge = await import("./forge.mjs");
function eclient(uid, pos) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
  const got = [];
  ws.on("message", (raw) => got.push(JSON.parse(raw.toString())));
  return new Promise((res) =>
    ws.on("open", () => {
      ws.send(JSON.stringify({ t: "hello", token: "anon:" + uid }));
      setTimeout(() => {
        ws.send(JSON.stringify({ t: "join", realm: "expanse", avatar: "", name: "F" }));
        if (pos) ws.send(JSON.stringify({ t: "s", s: [pos[0], pos[1], pos[2], 0, "idle", null, null, "", null] }));
        setTimeout(() => res({ ws, got }), 250);
      }, 150);
    }),
  );
}
const FY = 10;
const FP = forge.forgePivot(FY);
const fa = await eclient("11111111-0000-0000-0000-000000000001", [FP.x, FY, FP.z]);
const fb = await eclient("22222222-0000-0000-0000-000000000002", [FP.x + 3, FY, FP.z]);
const tower = [];
for (let dx = 3; dx < 5; dx++) for (let dz = 3; dz < 5; dz++) for (let dy = 0; dy < 2; dy++) tower.push({ x: forge.FORGE_AT.x + dx, y: FY + dy, z: forge.FORGE_AT.z + dz, id: 7 });
const op = forge.encodeForge(tower, [2, 0, 0, 0, 2, 0, 0, 0, 2], FY);
fa.ws.send(JSON.stringify({ t: "forge", ...op }));
await sleep(400);
const fmsg = fb.got.filter((m) => m.t === "forge");
const want = forge.expandForge(op);
check(fmsg.length === 1 && !fb.got.some((m) => m.t === "edit"), `B nhận đúng MỘT thông điệp forge, không có edit lẻ (${fmsg.length})`);
const gotE = fmsg[0] ? forge.expandForge(forge.validForge(fmsg[0], 16)) : [];
check(JSON.stringify(gotE) === JSON.stringify(want) && want.length === 8 + 64, `B khai triển ra đúng các khối (8 xoá + 64 đặt = ${gotE.length})`);
check(!fa.got.some((m) => m.t === "forge"), "người rèn không nhận lại op của mình");
const late = await eclient("33333333-0000-0000-0000-000000000003", null);
const jn = late.got.find((m) => m.t === "joined");
const expect = new Map();
for (const [x, y, z, id] of want) expect.set(`${x},${y},${z}`, id);
const have = new Map((jn?.edits ?? []).map(([x, y, z, id]) => [`${x},${y},${z}`, id]));
check(have.size === expect.size && [...expect].every(([k, id]) => have.get(k) === id), `người vào sau nhận đủ khối đã rèn trong "joined" (${have.size}/${expect.size})`);
// sai: ma trận ngoài −2…2, quá nhiều khối, đứng xa đế → server bỏ, không phát
const many = [];
for (let i = 0; i <= forge.FORGE_MAX_SRC; i++) many.push(i, 3);
fa.ws.send(JSON.stringify({ t: "forge", ...op, m: [3, 0, 0, 0, 1, 0, 0, 0, 1] }));
fa.ws.send(JSON.stringify({ t: "forge", ...op, c: many }));
const far = await eclient("44444444-0000-0000-0000-000000000004", [FP.x + 60, FY, FP.z]);
far.ws.send(JSON.stringify({ t: "forge", ...op }));
await sleep(400);
check(fb.got.filter((m) => m.t === "forge").length === 1, "ma trận sai / quá nhiều khối / đứng xa đế → bị bỏ");
// giới hạn: mỗi người ≤ 1 lần / 2 s (dồn 2) → gửi dồn 3 lần chỉ qua được 1–2
for (let i = 0; i < 3; i++) fa.ws.send(JSON.stringify({ t: "forge", ...op }));
await sleep(400);
const extra = fb.got.filter((m) => m.t === "forge").length - 1;
check(extra >= 1 && extra < 3, `giới hạn tốc độ rèn (${extra}/3 qua)`);
// ───── G6: đăng ký khối theo cột chunk (client mới gửi sub: true) ─────
function sclient(uid, pos) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
  const got = [];
  ws.on("message", (raw) => got.push(JSON.parse(raw.toString())));
  return new Promise((res) =>
    ws.on("open", () => {
      ws.send(JSON.stringify({ t: "hello", token: "anon:" + uid }));
      setTimeout(() => {
        ws.send(JSON.stringify({ t: "join", realm: "expanse", avatar: "", name: "S", sub: true }));
        ws.send(JSON.stringify({ t: "s", s: [pos[0], pos[1], pos[2], 0, "idle", null, null, "", null] }));
        setTimeout(() => res({ ws, got }), 250);
      }, 150);
    }),
  );
}
const s1 = await sclient("55555555-0000-0000-0000-000000000005", [200, 10, 200]);
const s2 = await sclient("66666666-0000-0000-0000-000000000006", [205, 10, 200]);
const sj = s1.got.find((m) => m.t === "joined");
check(Array.isArray(sj?.edits) && sj.edits.length === 0, `client đăng ký: "joined" không kèm toàn bộ khối (${sj?.edits?.length})`);
// s1 đăng ký cột của khối rèn + cột (6, 6); s2 chỉ đăng ký cột (6, 6)
const fck = [Math.floor(want[0][0] / 32), Math.floor(want[0][2] / 32)];
s1.ws.send(JSON.stringify({ t: "sub", a: [fck, [6, 6]], d: [] }));
s2.ws.send(JSON.stringify({ t: "sub", a: [[6, 6]], d: [] }));
await sleep(300);
const ch = s1.got.find((m) => m.t === "chunks");
// theo ô duy nhất (ô xoá rồi đặt lại trong cùng phép rèn chỉ còn một bản ghi — như "joined")
const inF = [...expect.keys()].map((k) => k.split(",").map(Number)).filter(([x, , z]) => Math.floor(x / 32) === fck[0] && Math.floor(z / 32) === fck[1]);
check(ch && ch.e.length === inF.length * 4, `"chunks": ảnh chụp đúng các khối trong cột đăng ký (${ch?.e?.length / 4}/${inF.length})`);
// s2 sửa khối trong cột (6, 6) → s1 (đăng ký) nhận; người không đăng ký cột đó (fb, client cũ vẫn nhận hết) — late2 đăng ký cột khác thì không
const late2 = await sclient("77777777-0000-0000-0000-000000000007", [205, 10, 205]);
late2.ws.send(JSON.stringify({ t: "sub", a: [[0, 0]], d: [] }));
await sleep(300);
s2.ws.send(JSON.stringify({ t: "edit", e: [205, 12, 200, 3] }));
await sleep(300);
check(s1.got.some((m) => m.t === "edit" && m.e[0] === 205), "người đăng ký cột nhận sửa khối");
check(!late2.got.some((m) => m.t === "edit" && m.e[0] === 205), "người không đăng ký cột đó không nhận");
// bỏ đăng ký rồi đăng ký lại → nhận lại ảnh chụp có khối vừa sửa
late2.ws.send(JSON.stringify({ t: "sub", a: [[6, 6]], d: [[0, 0]] }));
await sleep(300);
const ch2 = late2.got.filter((m) => m.t === "chunks").pop();
check(ch2 && ch2.e.join(",").includes("205,12,200,3"), "đăng ký cột sau → ảnh chụp có khối đã sửa");
s1.ws.close(); s2.ws.close(); late2.ws.close();
fa.ws.close(); fb.ws.close(); late.ws.close(); far.ws.close();

// ───── Boss / sự kiện Vùng Kỳ quan nhiều người: chỗ trận, chủ trận, chuyển tiếp trạng thái / đòn, chọn chủ mới ─────
const BX = 800, BZ = 800;
const h1 = await sclient("88888888-0000-0000-0000-000000000008", [BX, 10, BZ]);
const h2 = await sclient("99999999-0000-0000-0000-000000000009", [BX + 5, 10, BZ]);
const id1 = h1.got.find((m) => m.t === "welcome")?.id;
const id2 = h2.got.find((m) => m.t === "welcome")?.id;
h1.ws.send(JSON.stringify({ t: "bfight", f: { kind: "x", cx: BX, cz: BZ, y: 10, seed: 1, rot: 0 } }));
h1.ws.send(JSON.stringify({ t: "bfight", f: { kind: "surveyor", cx: BX + 100, cz: BZ, y: 10, seed: 1, rot: 0 } }));
await sleep(250);
check(!h2.got.some((m) => m.t === "bfight"), "triệu hồi rác / quá xa chỗ đứng → bị bỏ");
h1.ws.send(JSON.stringify({ t: "bfight", f: { kind: "surveyor", cx: BX + 0.5, cz: BZ + 0.5, y: 10, seed: 42, rot: 0 } }));
await sleep(250);
const bf2 = h2.got.find((m) => m.t === "bfight" && !m.error);
const fid = bf2?.fid;
check(bf2 && bf2.host === id1 && bf2.kind === "surveyor" && bf2.f.seed === 42, "triệu hồi → cả phòng nhận chỗ trận, chủ = người triệu hồi");
check(h1.got.some((m) => m.t === "bfight" && m.fid === fid), "người triệu hồi nhận lại chỗ trận (biết fid)");
h1.ws.send(JSON.stringify({ t: "bstate", fid, s: { hp: 900, md: "fight" } }));
h2.ws.send(JSON.stringify({ t: "bstate", fid, s: { hp: 1, md: "dead" } }));
await sleep(250);
const bs = h2.got.filter((m) => m.t === "bstate");
check(bs.length === 1 && bs[0].s.hp === 900 && typeof bs[0].at === "number", "trạng thái của chủ tới khách (kèm giờ server); khách gửi trạng thái bị bỏ");
h2.ws.send(JSON.stringify({ t: "bhit", fid, k: "b", d: 999 }));
h2.ws.send(JSON.stringify({ t: "bhit", fid, k: "<x>", d: 5 }));
h1.ws.send(JSON.stringify({ t: "bhit", fid, k: "b", d: 5 }));
await sleep(250);
const bh = h1.got.filter((m) => m.t === "bhit");
check(bh.length === 1 && bh[0].d === 150 && bh[0].from === id2, `đòn của khách tới chủ (kẹp 150); mục tiêu rác / chủ tự gửi bị bỏ (${bh.length})`);
h2.ws.send(JSON.stringify({ t: "bfight", f: { kind: "ledger", cx: BX + 5, cz: BZ, y: 10, seed: 7, rot: 1 } }));
await sleep(250);
const again = h2.got.filter((m) => m.t === "bfight" && !m.error);
check(again.length === 2 && again[1].fid === fid && !h1.got.some((m) => m.t === "bfight" && m.f?.seed === 7), "triệu hồi gần trận đang có → nhận lại trận đó (không mở trận mới)");
const h3 = await sclient("aaaaaaaa-1111-0000-0000-00000000000a", [BX + 12, 10, BZ + 2]);
check(h3.got.some((m) => m.t === "bfight" && m.fid === fid) && h3.got.some((m) => m.t === "bstate" && m.fid === fid), "người vào sau nhận chỗ trận + trạng thái gần nhất");
h1.ws.close();
await sleep(300);
const ho = h3.got.find((m) => m.t === "bhost");
check(ho?.fid === fid && ho.host === id2, `chủ rời → người gần tâm nhất làm chủ (${ho?.host === id2})`);
h3.ws.send(JSON.stringify({ t: "bend", fid, r: "win" }));
await sleep(200);
check(!h3.got.some((m) => m.t === "bend"), "khách không kết thúc được trận");
h2.ws.send(JSON.stringify({ t: "bend", fid, r: "win" }));
await sleep(250);
check(h3.got.some((m) => m.t === "bend" && m.fid === fid && m.r === "win"), "chủ kết thúc trận → cả phòng nhận bend");
h2.ws.close(); h3.ws.close();

// ───── Chat an toàn + ping ─────
const sign = (uid, name) => {
  const body = Buffer.from(JSON.stringify({ uid, name, demo: false, exp: Date.now() + 600000 })).toString("base64url");
  return `${body}.${createHmac("sha256", SECRET).update(body).digest("base64url")}`;
};
function cclient(token, realm, pos) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
  const got = [];
  ws.on("message", (raw) => got.push(JSON.parse(raw.toString())));
  return new Promise((res) =>
    ws.on("open", () => {
      ws.send(JSON.stringify({ t: "hello", token }));
      setTimeout(() => {
        ws.send(JSON.stringify({ t: "join", realm, avatar: "", name: "N" + realm }));
        if (pos) ws.send(JSON.stringify({ t: "s", s: [pos[0], pos[1], pos[2], 0, "idle", null, null, "", null] }));
        setTimeout(() => res({ ws, got, say: (o) => ws.send(JSON.stringify({ t: "say", ...o })), of: (t) => got.filter((m) => m.t === t) }), 250);
      }, 150);
    }),
  );
}
const UA1 = "c0000000-0000-0000-0000-0000000000a1";
const ca = await cclient(sign(UA1, "An"), "hub", [0, 0, 0]);
const cb = await cclient(sign("c0000000-0000-0000-0000-0000000000b2", "Bình"), "hub", [5, 0, 0]);
const cf = await cclient(sign("c0000000-0000-0000-0000-0000000000f3", "Xa"), "hub", [80, 0, 0]);
const cg = await cclient("anon:c0000000-0000-0000-0000-0000000000c4", "valley", [0, 0, 0]);
const wel = ca.got.find((m) => m.t === "welcome");
check(Array.isArray(wel?.features) && ["chat", "ping", "report"].every((f) => wel.features.includes(f)), `welcome báo features: ${JSON.stringify(wel?.features)}`);
check(ca.of("chatState").pop()?.text === true && ca.of("chatState").pop()?.enabled === true, "tài khoản đăng nhập: chatState được gõ chữ");
check(cg.of("chatState").pop()?.text === false, "khách ẩn danh: chatState không gõ chữ");
ca.say({ ch: "l", text: "  chào  Zork bạn, vào www.example.com hoặc gọi 0912 345 678\u200b nhé " });
await sleep(250);
const saidB = cb.of("said").pop();
check(saidB?.ch === "l" && saidB.name === "Nhub" && typeof saidB.mid === "string" && typeof saidB.u === "string" && !saidB.u.includes(UA1), `kênh Gần: B (5 m) nhận, có mid + khoá tắt tiếng (không lộ uid)`);
check(saidB?.text === "chào •••• bạn, vào ••• hoặc gọi ••• nhé", `lọc phía server: từ cấm thử / liên kết / số điện thoại / ký tự ẩn: ${JSON.stringify(saidB?.text)}`);
check(ca.of("said").length === 1, "người gửi nhận lại bản đã lọc");
check(!cf.of("said").length && !cg.of("said").length, "kênh Gần: người ở xa 80 m / phòng khác không nhận");
ca.say({ ch: "l", text: "lần hai" });
await sleep(200);
check(ca.of("chatErr").pop()?.why === "rate" && cb.of("said").length === 1, "1 tin / 2 s: tin thứ hai bị chặn (chatErr rate)");
await sleep(2100);
ca.say({ ch: "l", text: "chào zork bạn, vào www.example.com hoặc gọi 0912 345 678 nhé" });
await sleep(200);
check(ca.of("chatErr").pop()?.why === "dup", "cùng nội dung trong 15 s → chatErr dup");
await sleep(2100);
ca.say({ ch: "w", text: "xin chào cả thế giới" });
await sleep(250);
check(cg.of("said").pop()?.text === "xin chào cả thế giới" && cf.of("said").length === 1, "kênh Thế giới: tới mọi phòng, mọi realm (kể cả khách ở thung lũng)");
await sleep(2100);
ca.say({ ch: "w", text: "lần nữa" });
await sleep(200);
check(ca.of("chatErr").pop()?.why === "world", "kênh Thế giới: 1 tin / 8 s");
ca.say({ ch: "l", text: "xxxxxxxxxx " + "abcdefghij ".repeat(30) });
await sleep(200);
const longT = cb.of("said").pop()?.text ?? "";
check(Array.from(longT).length === 120 && longT.startsWith("xxxx abc"), `cắt 120 ký tự, chữ lặp > 4 lần gộp còn 4 (${Array.from(longT).length})`);
await sleep(2100);
ca.say({ ch: "l", text: "ZORK" });
await sleep(200);
check(ca.of("chatErr").pop()?.why === "masked", "tin chỉ toàn từ cấm → không phát (chatErr masked)");
cg.say({ ch: "l", text: "khách gõ chữ" });
await sleep(200);
check(cg.of("chatErr").pop()?.why === "guest", "khách ẩn danh gõ chữ → chatErr guest");
await sleep(2100);
cg.say({ ch: "l", q: "hi" });
await sleep(200);
const gq = cg.of("said").pop();
check(gq?.q === "hi" && !gq.text, "khách dùng chat nhanh được (q = id câu có sẵn)");
await sleep(2100);
cg.say({ ch: "l", q: "<script>" });
cg.say({ ch: "p", q: "hi" });
cg.say({ ch: "x", text: "hi" });
await sleep(200);
check(cg.of("chatErr").pop()?.why === "party" && cg.of("said").length === 2, "chat nhanh rác / kênh lạ bị bỏ; kênh Tổ đội khi không ở tổ → chatErr party");
// ping
ca.ws.send(JSON.stringify({ t: "ping", k: "danger", x: 3, y: 0, z: 4 }));
await sleep(200);
const pg = cb.of("pinged").pop();
check(pg?.k === "danger" && pg.x === 3 && pg.z === 4 && pg.id === wel.id, "ping → cả phòng nhận pinged (loại, vị trí, người ping)");
ca.ws.send(JSON.stringify({ t: "ping", k: "go", x: 3, y: 0, z: 4 }));
await sleep(200);
check(cb.of("pinged").length === 1, "ping 1 / 1,5 s");
await sleep(1600);
ca.ws.send(JSON.stringify({ t: "ping", k: "nuke", x: 3, y: 0, z: 4 }));
ca.ws.send(JSON.stringify({ t: "ping", k: "here", x: 900, y: 0, z: 4 }));
ca.ws.send(JSON.stringify({ t: "ping", k: "here", x: "a", y: 0, z: 4 }));
await sleep(200);
check(cb.of("pinged").length === 1, "ping loại lạ / quá xa người ping / toạ độ rác bị bỏ");
ca.ws.send(JSON.stringify({ t: "ping", k: "help", x: -2, y: 1, z: 2 }));
await sleep(200);
check(cb.of("pinged").length === 2 && !cg.of("pinged").length, "ping hợp lệ sau 1,5 s; phòng khác không nhận");
// báo cáo
cb.ws.send(JSON.stringify({ t: "report", mid: saidB.mid }));
await sleep(200);
check(cb.of("reported").pop()?.ok === true, "báo cáo tin → reported ok");
const repF = join(DATA, "chat-reports.jsonl");
const rep = existsSync(repF) ? readFileSync(repF, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : [];
check(rep.length === 1 && rep[0].senderId === UA1 && rep[0].text === saidB.text && rep[0].room === "hub#1" && !!rep[0].time, `chat-reports.jsonl: thời gian, phòng, id người gửi, nội dung`);
cb.ws.send(JSON.stringify({ t: "report", mid: saidB.mid }));
cb.ws.send(JSON.stringify({ t: "report", mid: "khong-co" }));
await sleep(200);
check(cb.of("reported").filter((m) => m.ok).length === 1 && cb.of("reported").length === 3, "báo cáo lặp / mid lạ → ok false");
// người vào sau nhận lịch sử kênh Thế giới
const cl = await cclient(sign("c0000000-0000-0000-0000-0000000000d5", "Muộn"), "babel", [0, 0, 0]);
const log = cl.of("chatLog").pop()?.list ?? [];
check(log.some((m) => m.ch === "w" && m.text === "xin chào cả thế giới") && !log.some((m) => m.ch === "l"), "người vào sau nhận lịch sử Thế giới (không phát lại kênh Gần)");
// tổ đội (Hầm Bổ đề): kênh Tổ đội
const tp1 = await vclient("c0000000-0000-0000-0000-0000000000e6", "T1", "new");
const tcode = tp1.last("vault")?.code;
const tp2 = await vclient("c0000000-0000-0000-0000-0000000000e7", "T2", tcode);
check(tp1.got.filter((m) => m.t === "chatState").pop()?.party === true, "phòng tổ đội: chatState party = true");
tp1.ws.send(JSON.stringify({ t: "say", ch: "p", q: "ready" }));
await sleep(250);
check(tp2.got.some((m) => m.t === "said" && m.ch === "p" && m.q === "ready") && !ca.of("said").some((m) => m.ch === "p"), "kênh Tổ đội: chỉ người trong tổ nhận");
const tp3 = await vclient("c0000000-0000-0000-0000-0000000000e8", "T3", tcode);
check((tp3.last("chatLog")?.list ?? []).some((m) => m.ch === "p" && m.q === "ready"), "vào tổ sau: nhận lịch sử kênh Tổ đội");
tp1.ws.close(); tp2.ws.close(); tp3.ws.close();
// công tắc tắt chat khi đang chạy
writeFileSync(join(DATA, "chat.off"), "");
await sleep(5600);
check(ca.of("chatState").pop()?.enabled === false, "tạo tệp chat.off → mọi người nhận chatState enabled=false");
ca.say({ ch: "l", q: "hi" });
await sleep(200);
check(ca.of("chatErr").pop()?.why === "off", "chat tắt → chatErr off");
unlinkSync(join(DATA, "chat.off"));
await sleep(5600);
check(ca.of("chatState").pop()?.enabled === true, "xoá chat.off → bật lại");
// an toàn: mất danh sách từ cấm → tắt gõ chữ (chat nhanh vẫn được)
unlinkSync(join(DATA, "chat-words.json"));
await sleep(5600);
check(ca.of("chatState").pop()?.text === false, "không có danh sách từ cấm → chatState text=false");
ca.say({ ch: "l", text: "xin chao" });
await sleep(200);
check(ca.of("chatErr").pop()?.why === "guest", "không có danh sách từ cấm → gõ chữ bị từ chối");
ca.say({ ch: "l", q: "hi" });
await sleep(200);
check(ca.of("said").some((m) => m.q === "hi" && Date.now() - m.at < 1000), "không có danh sách từ cấm → chat nhanh vẫn chạy");
// gói cũ vẫn chạy song song: ảnh chụp vị trí không đổi định dạng
const snapC = cb.got.filter((m) => m.t === "snap").pop();
check(Array.isArray(snapC?.p) && snapC.p.every((r) => r.length === 11), "ảnh chụp vị trí giữ dòng 11 phần tử (tương thích ngược)");
for (const c of [ca, cb, cf, cg, cl]) c.ws.close();

// ───── Tổ đội khám phá cùng nhau ─────
const UP = (n) => `d0000000-0000-0000-0000-0000000000${String(n).padStart(2, "0")}`;
const p1 = await cclient("anon:" + UP(1), "hub", [0, 0, 0]);
const p2 = await cclient("anon:" + UP(2), "hub", [1, 0, 0]);
const p3 = await cclient("anon:" + UP(3), "hub", [2, 0, 0]);
const p4 = await cclient("anon:" + UP(4), "hub", [3, 0, 0]);
const p5 = await cclient("anon:" + UP(5), "hub", [40, 0, 0]);
const idOf = (c) => c.got.find((m) => m.t === "welcome")?.id;
const [i1, i2, i3, i4, i5] = [p1, p2, p3, p4, p5].map(idOf);
const pop = (c, op, id) => c.ws.send(JSON.stringify({ t: "party", op, ...(id ? { id } : {}) }));
const lastParty = (c) => c.of("party").pop();
const lastRes = (c) => c.of("partyRes").pop();
check(p1.got.find((m) => m.t === "welcome")?.features?.includes("party"), "welcome báo features có party");
pop(p1, "invite", i2);
await sleep(200);
check(p2.of("partyInv").pop()?.from === i1 && lastRes(p1)?.ok === true, "mời → người được mời nhận partyInv (from = id người mời)");
pop(p2, "accept", i1);
await sleep(200);
const pa1 = lastParty(p1);
const pa2 = lastParty(p2);
check(pa1?.id && pa1.id === pa2?.id && pa1.members.length === 2 && pa1.leader === i1 && typeof pa1.seed === "number" && pa1.seed === pa2.seed, `nhận → cả hai nhận party (2 người, người mời làm trưởng, cùng seed): ${JSON.stringify(pa1)}`);
check(pa1?.members.every((m) => m.realm === "hub" && m.on && m.rk === "hub#1"), "party báo realm + phòng của từng người");
check(!p5.of("party").length, "người ngoài tổ không nhận tin party");
pop(p1, "invite", i1);
p1.ws.send(JSON.stringify({ t: "party", op: "nuke", id: i2 }));
p1.ws.send(JSON.stringify({ t: "party", op: "invite", id: "<b>" }));
await sleep(200);
check(lastRes(p1)?.why === "self" && p1.of("partyRes").length === 2, "tự mời mình → self; thao tác lạ / id rác bị bỏ");
pop(p2, "invite", i3);
pop(p1, "invite", i4);
await sleep(200);
pop(p3, "accept", i2);
pop(p4, "accept", i1);
await sleep(250);
check(lastParty(p4)?.members.length === 4 && lastParty(p1)?.members.length === 4, "thành viên nào cũng mời được → tổ 4 người");
pop(p1, "invite", i5);
await sleep(200);
check(lastRes(p1)?.why === "full" && !p5.of("partyInv").length, "tổ đủ 4 → mời người thứ 5 bị từ chối (full)");
pop(p2, "kick", i3);
await sleep(200);
check(lastRes(p2)?.why === "notleader", "không phải trưởng tổ → không mời ra được");
pop(p1, "kick", i4);
await sleep(200);
check(lastParty(p4)?.id === null && lastParty(p4)?.kicked === true && lastParty(p1)?.members.length === 3, "trưởng tổ mời ra → người đó nhận party null (kicked), tổ còn 3");
// kênh chat Tổ đội qua mọi realm
p3.ws.send(JSON.stringify({ t: "join", realm: "valley", avatar: "", name: "Ba" }));
await sleep(250);
check(lastParty(p1)?.members.find((m) => m.id === i3)?.realm === "valley", "bạn cùng tổ sang realm khác → tổ thấy realm mới");
check(p3.of("chatState").pop()?.party === true, "ở tổ → chatState party = true");
p1.say({ ch: "p", q: "follow" });
await sleep(200);
check(p3.of("said").some((m) => m.ch === "p" && m.q === "follow") && !p5.of("said").some((m) => m.ch === "p"), "kênh Tổ đội tới bạn ở realm khác, người ngoài không nhận");
p3.ws.send(JSON.stringify({ t: "join", realm: "hub", avatar: "", name: "Ba" }));
p3.ws.send(JSON.stringify({ t: "s", s: [2, 0, 0, 0, "idle", null, null, "", null] }));
await sleep(250);
// gục / kéo dậy
pop(p3, "down");
await sleep(200);
check(lastParty(p2)?.members.find((m) => m.id === i3)?.down === true, "gục khi ở tổ → tổ thấy down");
p2.ws.send(JSON.stringify({ t: "s", s: [30, 0, 0, 0, "idle", null, null, "", null] }));
await sleep(200);
pop(p2, "revive", i3);
await sleep(200);
check(lastRes(p2)?.why === "gone" && !p3.of("revived").length, "đứng xa → không kéo dậy được");
p2.ws.send(JSON.stringify({ t: "s", s: [3, 0, 0, 0, "idle", null, null, "", null] }));
await sleep(200);
pop(p2, "revive", i3);
await sleep(200);
check(p3.of("revived").pop()?.by === i2 && lastParty(p1)?.members.find((m) => m.id === i3)?.down === false, "đứng gần giữ kéo dậy → người gục nhận revived, tổ thấy hết down");
// từ chối
pop(p4, "invite", i5);
await sleep(200);
pop(p5, "decline", i4);
await sleep(200);
check(lastRes(p4)?.op === "declined" && lastRes(p4)?.id === i5, "từ chối → người mời nhận partyRes declined");
pop(p5, "accept", i4);
await sleep(200);
check(lastRes(p5)?.why === "expired" && !p5.of("party").length, "lời mời đã từ chối → không nhận được nữa");
// mời đã ở tổ khác → taken
pop(p4, "invite", i2);
await sleep(200);
check(lastRes(p4)?.why === "taken", "mời người đang ở tổ khác → taken");
// trưởng tổ rời → chuyển trưởng
pop(p1, "leave");
await sleep(200);
check(lastParty(p1)?.id === null && lastParty(p2)?.leader === i2 && lastParty(p2)?.members.length === 2, "trưởng tổ rời → người vào sớm nhất làm trưởng");
// mất kết nối → giữ chỗ; kết nối lại cùng tài khoản → nhận lại chỗ
p3.ws.close();
await sleep(250);
check(lastParty(p2)?.members.find((m) => m.id === i3)?.on === false && lastParty(p2)?.members.length === 2, "mất kết nối → vẫn trong tổ, on = false (giữ chỗ)");
const p3b = await cclient("anon:" + UP(3), "hub", [2, 0, 0]);
await sleep(200);
const i3b = idOf(p3b);
check(lastParty(p2)?.members.some((m) => m.id === i3b && m.on) && !lastParty(p2)?.members.some((m) => m.id === i3) && lastParty(p3b)?.leader === i2, "kết nối lại cùng tài khoản → nhận lại chỗ với id mới");
// trưởng tổ mất kết nối → chuyển trưởng cho người còn kết nối
p2.ws.close();
await sleep(250);
check(lastParty(p3b)?.leader === i3b, "trưởng tổ mất kết nối → người còn kết nối làm trưởng");
// thao tác dồn dập
const before = p5.of("partyRes").length;
for (let i = 0; i < 14; i++) pop(p5, "invite", i1);
await sleep(250);
check(p5.of("partyRes").slice(before).some((m) => m.why === "rate"), "thao tác tổ đội dồn dập bị giới hạn (rate)");
for (const c of [p1, p3b, p4, p5]) c.ws.close();

// ───── Tơ nhện / thẻ mặt / kéo bạn (face-grapple: luật chung realtime/coopnet.mjs) ─────
await sleep(150);
const UG = (n) => `e0000000-0000-0000-0000-0000000000${String(n).padStart(2, "0")}`;
const g1 = await cclient("anon:" + UG(1), "hub", [0, 0, 0]);
const g2 = await cclient("anon:" + UG(2), "hub", [10, 0, 0]);
const g3 = await cclient("anon:" + UG(3), "hub", [5, 0, 0]);
const g4 = await cclient("anon:" + UG(4), "valley", [0, 0, 0]);
const [j1, j2, j3, j4] = [g1, g2, g3, g4].map(idOf);
const gsend = (c, o) => c.ws.send(JSON.stringify(o));
check(["grapple", "face", "yank"].every((f) => g1.got.find((m) => m.t === "welcome")?.features?.includes(f)), "welcome báo features grapple + face + yank");
gsend(g1, { t: "gr", a: [3, 5.123, 0] });
await sleep(200);
const gr2 = g2.of("gr").pop();
check(gr2?.id === j1 && JSON.stringify(gr2?.a) === "[3,5.12,0]" && g3.of("gr").length === 1, `gr: cùng phòng nhận điểm bám (làm tròn 2 số): ${JSON.stringify(gr2)}`);
check(!g4.of("gr").length && !g1.of("gr").length, "gr: phòng khác / chính người bắn không nhận");
for (const bad of [{ t: "gr", a: [200, 5, 0] }, { t: "gr", a: [1, "x", 0] }, { t: "gr", a: [1, 2] }, { t: "gr", a: [1, 9999, 1] }, { t: "gr", a: [1, 2, 3], m: j2 }, { t: "gr", m: "<b>" }, { t: "gr", m: j3 }]) gsend(g1, bad);
await sleep(200);
check(g2.of("gr").length === 1, `gr rác / quá xa (> 60 m) / móc vào người ngoài tổ bị bỏ: ${g2.of("gr").length}`);
gsend(g1, { t: "gr" });
await sleep(150);
const off2 = g2.of("gr").pop();
check(off2?.id === j1 && !("a" in off2) && !("m" in off2), `gr {} = thả dây: ${JSON.stringify(off2)}`);
const grBefore = g2.of("gr").length;
for (let i = 0; i < 30; i++) gsend(g1, { t: "gr", a: [1, 2, i * 0.1] });
await sleep(250);
const grGot = g2.of("gr").length - grBefore;
check(grGot >= 5 && grGot <= 9, `gr dồn dập bị giới hạn (4 / s, dồn 8): nhận ${grGot}/30`);
// thẻ mặt: mã số nhỏ trong hồ sơ
gsend(g1, { t: "face", f: 37 });
await sleep(150);
check(g2.of("peer").pop()?.face === 37 && g2.of("peer").pop()?.id === j1, "face: mã hợp lệ → cả phòng nhận peer {face}");
for (const f of [99999, -1, 1.5, "http://x.example/a.png", { u: 1 }]) gsend(g1, { t: "face", f });
await sleep(150);
check(g2.of("peer").pop()?.face === 37, "face: mã ngoài khoảng / số lẻ / chuỗi / đối tượng bị bỏ (giữ mã cũ)");
const g5 = await cclient("anon:" + UG(5), "hub", [20, 0, 0]);
check(g5.of("joined").pop()?.peers?.find((x) => x.id === j1)?.face === 37, "face: người vào sau nhận mã trong joined.peers");
gsend(g4, { t: "join", realm: "hub", avatar: "", name: "Bốn", face: 12 });
gsend(g4, { t: "s", s: [-50, 0, 0, 0, "idle", null, null, "", null] });
await sleep(200);
check(g1.of("peer").pop()?.face === 12 && g1.of("peer").pop()?.id === j4, "face: gửi kèm join → hồ sơ có mã");
gsend(g5, { t: "join", realm: "hub", avatar: "", name: "Muộn", face: "https://x.example/me.jpg" });
await sleep(200);
check(g1.of("peer").filter((m) => m.id === idOf(g5)).pop()?.face === undefined, "face: rác trong join → không có trường face");
gsend(g1, { t: "face", f: null });
await sleep(150);
check(g2.of("peer").pop()?.id === j1 && !("face" in g2.of("peer").pop()), "face: null = tắt thẻ → peer không có face");
// ───── Ảnh thẻ mặt tự tải: upload.mjs (HTTP, chữ ký HMAC) + claim "fp" trong vé ─────
{
  const fsig = (op, subject, exp, nonce, sha = "") => createHmac("sha256", SECRET).update([op, subject, String(exp), nonce, sha].join("\n")).digest("base64url");
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(80, 7)]);
  const hdr = (uid, body, o = {}) => {
    const exp = o.exp ?? Date.now() + 60000;
    const nonce = o.nonce ?? randomBytes(18).toString("base64url");
    const sh = o.sha ?? createHash("sha256").update(body).digest("hex");
    return { "x-face-uid": uid, "x-face-exp": String(exp), "x-face-nonce": nonce, "x-face-sha256": sh, "x-face-sig": o.sig ?? fsig("face-put", uid, exp, nonce, sh) };
  };
  const put = (body, h) => fetch(`http://127.0.0.1:${PORT}/upload/face`, { method: "PUT", body, headers: h });
  const fixed = hdr("u1", png);
  let r = await put(png, fixed);
  const up = await r.json();
  check(r.status === 200 && /^[A-Za-z0-9_-]{22}\.png$/.test(up.id ?? "") && existsSync(join(DATA, "faces", up.id)), `upload: PUT có chữ ký → ${r.status} ${up.id}`);
  r = await put(png, fixed);
  check(r.status === 401 && (await r.json()).error === "replay", "upload: gửi lại đúng yêu cầu cũ (cùng nonce) → replay");
  r = await put(png, { ...hdr("u1", png), "x-face-sig": fsig("face-put", "u2", Date.now() + 60000, "x".repeat(24)) });
  check(r.status === 401, "upload: chữ ký sai → 401");
  r = await put(png, hdr("u1", png, { exp: Date.now() - 1000 }));
  check(r.status === 401 && (await r.json()).error === "expired", "upload: hết hạn → expired");
  r = await put(png, hdr("u1", png, { exp: Date.now() + 3600000 }));
  check(r.status === 401 && (await r.json()).error === "expired", "upload: hạn quá xa (> 5 phút) → từ chối");
  r = await put(png, hdr("u1", png, { sha: "0".repeat(64) }));
  check(r.status === 400 && (await r.json()).error === "hash", "upload: băm SHA-256 không khớp thân → hash");
  const html = Buffer.from("<html><script>alert(1)</script></html>");
  r = await put(html, hdr("u1", html));
  check(r.status === 415, "upload: không phải ảnh (magic bytes) → 415");
  const big = Buffer.concat([png, Buffer.alloc(600 * 1024)]);
  r = await put(big, hdr("u1", big));
  check(r.status === 413, "upload: > 512 KB → 413");
  const up2 = await (await put(png, hdr("u1", png))).json();
  check(up2.id && up2.id !== up.id, "upload: cùng nội dung → tên mới (không ghi đè)");
  // claim fp trong vé đã ký → hồ sơ peer
  const signFp = (uid, name, fp) => {
    const body = Buffer.from(JSON.stringify({ uid, name, demo: false, fp, exp: Date.now() + 600000 })).toString("base64url");
    return `${body}.${createHmac("sha256", SECRET).update(body).digest("base64url")}`;
  };
  const p1 = await cclient(signFp("d0000000-0000-0000-0000-0000000000f1", "Ảnh", up.id), "valley", [0, 0, 0]);
  const p2 = await cclient("anon:d0000000-0000-0000-0000-0000000000f2", "valley", [3, 0, 0]);
  const p3 = await cclient("anon:d0000000-0000-0000-0000-0000000000f3", "valley", [6, 0, 0]);
  const [i1, i3] = [idOf(p1), idOf(p3)];
  const lastPeer = (c, id) => c.of("peer").filter((m) => m.id === id).pop();
  gsend(p1, { t: "face", f: 37, ph: 1 });
  await sleep(200);
  check(lastPeer(p2, i1)?.fp === up.id && lastPeer(p2, i1)?.face === 37, `fp: vé có ảnh đã duyệt + ph: 1 → peer có fp: ${JSON.stringify(lastPeer(p2, i1))}`);
  gsend(p3, { t: "face", f: 12, ph: 1, fp: up2.id });
  await sleep(200);
  check(lastPeer(p2, i3)?.face === 12 && !("fp" in lastPeer(p2, i3)), "fp: khách không có claim (tự gửi fp / ph) → không có fp");
  gsend(p1, { t: "face", f: 37 });
  await sleep(200);
  check(lastPeer(p2, i1)?.face === 37 && !("fp" in lastPeer(p2, i1)), "fp: thôi xin ảnh (không ph) → peer mất fp, còn mẫu chibi");
  gsend(p1, { t: "face", f: 37, ph: 1 });
  await sleep(200);
  const late = await cclient("anon:d0000000-0000-0000-0000-0000000000f4", "valley", [9, 0, 0]);
  check(late.of("joined").pop()?.peers?.find((x) => x.id === i1)?.fp === up.id, "fp: người vào sau nhận fp trong joined.peers");
  const sigH = (op, id, o = {}) => {
    const exp = Date.now() + 60000;
    const nonce = randomBytes(18).toString("base64url");
    return { "x-face-exp": String(exp), "x-face-nonce": nonce, "x-face-sig": o.sig ?? fsig(op, id, exp, nonce) };
  };
  r = await fetch(`http://127.0.0.1:${PORT}/upload/face/${up.id}/revoke`, { method: "POST", headers: sigH("face-revoke", up.id, { sig: "x" }) });
  check(r.status === 401, "revoke: chữ ký sai → 401");
  r = await fetch(`http://127.0.0.1:${PORT}/upload/face/${up.id}/revoke`, { method: "POST", headers: sigH("face-revoke", up.id) });
  await sleep(200);
  check(r.status === 200 && !("fp" in lastPeer(p2, i1)) && lastPeer(p2, i1)?.face === 37, "revoke: thu hồi → cả phòng nhận peer không còn fp");
  gsend(p1, { t: "face", f: 38, ph: 1 });
  await sleep(200);
  check(lastPeer(p2, i1)?.face === 38 && !("fp" in lastPeer(p2, i1)), "revoke: xin lại ph: 1 sau thu hồi → vẫn không có fp (claim đã xoá)");
  r = await fetch(`http://127.0.0.1:${PORT}/upload/face/${up2.id}`, { method: "DELETE", headers: sigH("face-del", up2.id) });
  check(r.status === 200 && !existsSync(join(DATA, "faces", up2.id)), "DELETE có chữ ký → xoá file");
  r = await fetch(`http://127.0.0.1:${PORT}/upload/face/..%2F..%2Fdata.json`, { method: "DELETE", headers: sigH("face-del", "../../data.json") });
  check(r.status === 404, "DELETE: mã không đúng mẫu (thử thoát thư mục) → 404");
  for (const c of [p1, p2, p3, late]) c.ws.close();
}
// kéo bạn: chỉ bạn cùng tổ
gsend(g1, { t: "yank", id: j2 });
await sleep(150);
check(g1.of("yankRes").pop()?.why === "party" && !g2.of("yanked").length, "yank: chưa cùng tổ → party");
pop(g1, "invite", j2);
await sleep(150);
pop(g2, "accept", j1);
await sleep(200);
pop(g1, "invite", j4);
await sleep(150);
pop(g4, "accept", j1);
await sleep(200);
check(g2.of("party").pop()?.members?.length === 3, "yank: lập tổ 3 người (g1, g2, g4)");
gsend(g1, { t: "yank", id: j3 });
gsend(g1, { t: "yank", id: j1 });
gsend(g1, { t: "yank", id: "<x>" });
await sleep(200);
check(g1.of("yankRes").map((m) => m.why).join(",") === "party,party,self" && !g3.of("yanked").length, `yank: người ngoài tổ → party; chính mình → self; id rác bị bỏ: ${g1.of("yankRes").map((m) => m.why)}`);
gsend(g2, { t: "s", s: [50, 0, 0, 0, "idle", null, null, "", null] });
await sleep(200);
gsend(g1, { t: "yank", id: j2 });
await sleep(150);
check(g1.of("yankRes").pop()?.why === "far" && !g2.of("yanked").length, "yank: bạn ở xa (> 34 m) → far");
gsend(g2, { t: "s", s: [10, 0, 0, 0, "idle", null, null, "", null] });
gsend(g2, { t: "yankPref", on: false });
await sleep(200);
gsend(g1, { t: "yank", id: j2 });
await sleep(150);
check(g1.of("yankRes").pop()?.why === "off" && !g2.of("yanked").length, "yank: bạn tắt 'cho kéo' → off");
gsend(g2, { t: "yankPref", on: true });
await sleep(400);
gsend(g1, { t: "yank", id: j2 });
await sleep(150);
const yk = g2.of("yanked").pop();
check(g1.of("yankRes").pop()?.ok === true && yk?.by === j1 && yk.x === 0 && yk.z === 0 && typeof yk.name === "string", `yank: cùng tổ, cùng phòng, gần → người bị kéo nhận yanked {by, name, x, y, z}: ${JSON.stringify(yk)}`);
await sleep(600);
gsend(g1, { t: "yank", id: j2 });
await sleep(150);
check(g1.of("yankRes").pop()?.why === "cd" && g2.of("yanked").length === 1, `yank: lần 2 ngay sau → cd (hồi 4 s): ${g1.of("yankRes").pop()?.why}`);
gsend(g2, { t: "yank", id: j1 });
await sleep(150);
check(g2.of("yankRes").pop()?.ok === true && g1.of("yanked").length === 1, "yank: bạn kia kéo lại mình được (hồi chiêu theo từng người)");
pop(g4, "down");
await sleep(150);
gsend(g2, { t: "yank", id: j4 });
await sleep(150);
check(g2.of("yankRes").pop()?.why === "down" && !g4.of("yanked").length, `yank: bạn đang gục (chờ kéo dậy) → down: ${g2.of("yankRes").pop()?.why}`);
pop(g4, "up");
gsend(g4, { t: "join", realm: "valley", avatar: "", name: "Bốn" });
gsend(g4, { t: "s", s: [0, 0, 0, 0, "idle", null, null, "", null] });
await sleep(250);
gsend(g1, { t: "yank", id: j4 });
await sleep(150);
check(g1.of("yankRes").pop()?.why === "room" && !g4.of("yanked").length, `yank: bạn cùng tổ ở phòng khác → room: ${g1.of("yankRes").pop()?.why}`);
const ykBefore = g1.of("yankRes").length;
for (let i = 0; i < 8; i++) gsend(g1, { t: "yank", id: j3 });
await sleep(200);
check(g1.of("yankRes").slice(ykBefore).some((m) => m.why === "rate"), "yank: dồn dập bị giới hạn (rate)");
// dây móc vào bạn cùng tổ: chuyển cho cả phòng
gsend(g2, { t: "gr", m: j1 });
await sleep(150);
check(g3.of("gr").pop()?.m === j1 && g3.of("gr").pop()?.id === j2, "gr {m}: móc vào bạn cùng tổ → cả phòng thấy");
for (const c of [g1, g2, g3, g4, g5]) c.ws.close();

// ───────────── Nhà máy co-op (feature "factory": realtime/factoryhost.mjs + factory.mjs sinh từ lib/world/factory) ─────────────
// lập phòng / vào bằng mã, hai người đặt cùng ô, gửi lại trước / sau biên nhận, dup, công cụ ngoài màn, giới hạn tần suất,
// bản sao từ ảnh chụp + lệnh = digest máy chủ, vào giữa chừng, nối lại (chỉ tick đã lỡ), chấm chính thức (phòng + solo), băng thông,
// SẬP (kill -9) giữa phiên → khởi động lại cùng DATA → phục hồi từ nhật ký (epoch + 1, công trình đã báo vẫn còn, gửi lại = biên nhận cũ)
{
const F = await import("./factory.mjs");
const fsock = (uid) =>
  new Promise((res) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
    const got = [];
    let bytes = 0;
    ws.on("message", (raw) => {
      bytes += raw.length;
      got.push(JSON.parse(raw.toString()));
    });
    ws.on("open", () => {
      ws.send(JSON.stringify({ t: "hello", token: "anon:" + uid }));
      setTimeout(() => res({ ws, got, of: (t) => got.filter((m) => m.t === t), bytes: () => bytes }), 200);
    });
  });
const fs1 = (c, m) => c.ws.send(JSON.stringify(m));
const FU = (n) => `f0000000-0000-0000-0000-00000000000${n}`;
/** bản sao phía client: nạp ảnh chụp rồi áp bản ghi đúng tick */
function freplica(st) {
  const sim = F.simFromState(F.stateFromWire(st)).sim;
  const q = new Map();
  return {
    sim,
    feed(msgs) {
      for (const m of msgs) for (const [T, recs] of m.c ?? []) q.set(T, recs.map((r) => r[3]));
    },
    to(T) {
      while (sim.tick < T) {
        for (const c of q.get(sim.tick + 1) ?? []) sim.enqueue(c);
        sim.step();
      }
    },
  };
}
const fa = await fsock(FU(1));
const fb = await fsock(FU(2));
check(fa.of("welcome")[0]?.features?.includes("factory"), "factory: welcome.features có 'factory'");
fs1(fa, { t: "fj", lv: "sandbox", room: "new", name: "Fa" });
await sleep(300);
const ja = fa.of("fjd").pop();
check(!!ja && /^[A-HJ-NP-Z2-9]{4}$/.test(ja.code) && ja.slot === 0 && typeof ja.st === "string", `factory: lập phòng → mã ${ja?.code}, ghế 0, ảnh chụp`);
fs1(fb, { t: "fj", lv: "sandbox", room: ja.code, name: "Fb" });
await sleep(300);
const jb = fb.of("fjd").pop();
check(jb?.slot === 1 && jb.key === ja.key && fa.of("fmem").pop()?.m?.length === 2, "factory: vào bằng mã → ghế 1, cả hai thấy 2 thành viên");
fs1(fb, { t: "fj", lv: "sandbox", room: "ZZZZ", name: "x" });
await sleep(200);
check(fb.of("fer").pop()?.e === "nocode", "factory: mã không có → nocode");
fs1(fb, { t: "fj", lv: "sandbox", room: ja.code, name: "Fb" });
await sleep(300);
const jb2 = fb.of("fjd").pop();
const repB = freplica(jb2.st);
const fbFrom = fb.got.length;
const S = F.KIND.SPLIT;
const B0 = F.KIND.BELT;
fs1(fa, { t: "fc", cs: 1, b: 0, c: { k: "place", x: 5, y: 5, kind: S, dir: 0 } });
fs1(fb, { t: "fc", cs: 1, b: 0, c: { k: "place", x: 5, y: 5, kind: S, dir: 1 } });
fs1(fa, { t: "fc", cs: 2, b: 0, c: { k: "place", x: 6, y: 5, kind: B0, dir: 0 } });
fs1(fa, { t: "fc", cs: 2, b: 0, c: { k: "place", x: 6, y: 5, kind: B0, dir: 0 } });
await sleep(400);
const recs = fb.of("fst").flatMap((m) => (m.c ?? []).flatMap(([, r]) => r));
const same = recs.filter((r) => r[3].x === 5 && r[3].y === 5);
check(same.length === 2 && same.filter((r) => r[4] === 1).length === 1 && same.some((r) => r[7] === "occupied"), `factory: hai người đặt CÙNG ô → một được, một 'occupied': ${JSON.stringify(same.map((r) => [r[1], r[4], r[7]]))}`);
check(recs.filter((r) => r[1] === 0 && r[2] === 2).length === 1, "factory: gửi lại TRƯỚC biên nhận → chỉ áp một lần");
const q2 = recs.find((r) => r[1] === 0 && r[2] === 2)?.[0];
fs1(fa, { t: "fc", cs: 2, b: 0, c: { k: "place", x: 6, y: 5, kind: B0, dir: 0 } });
fs1(fa, { t: "fc", cs: 2, b: 0, c: { k: "place", x: 7, y: 5, kind: B0, dir: 0 } });
fs1(fa, { t: "fc", cs: 3, b: 0, c: { k: "place", x: 7, y: 7, kind: F.KIND.SOURCE, dir: 0 } });
await sleep(300);
const rj = fa.of("frj");
check(rj.some((m) => m.cs === 2 && m.ok === true && m.q === q2), "factory: gửi lại SAU biên nhận → đúng biên nhận cũ (cùng seq)");
check(rj.some((m) => m.cs === 2 && m.e === "dup"), "factory: cùng cs khác nội dung → dup");
check(rj.some((m) => m.cs === 3 && m.e === "tool"), "factory: công trình ngoài màn (nguồn) → tool");
for (let i = 0; i < 70; i++) fs1(fb, { t: "fc", cs: 100 + i, b: 0, c: { k: "place", x: 1 + (i % 20), y: 9 + Math.floor(i / 20), kind: B0, dir: 0 } });
await sleep(400);
check(fb.of("frj").some((m) => m.e === "rate"), "factory: dồn dập → rate");
// digest: bản sao của B (ảnh chụp + lệnh) = máy chủ ở mốc digest
await sleep(2300);
const fstB = fb.got.slice(fbFrom).filter((m) => m.t === "fst");
repB.feed(fstB);
const digs = fstB.flatMap((m) => (m.d ? [[m.d[0], m.d[1]]] : []));
let digOk = digs.length > 0;
for (const [T, d] of digs) {
  repB.to(T);
  if (F.simDigest(repB.sim) !== d) digOk = false;
}
check(digOk, `factory: bản sao (ảnh chụp + lệnh) = digest máy chủ ở ${digs.length} mốc`);
// băng thông lúc yên (2 người, có hàng chạy): ~5 tin / s
const b0 = fb.bytes();
await sleep(3000);
const idleBps = (fb.bytes() - b0) / 3;
check(idleBps < 1500, `factory: băng thông xuống lúc yên ${idleBps.toFixed(0)} B/s / người`);
// vào giữa chừng: C nhận ảnh chụp, bản sao = máy chủ
const fc = await fsock(FU(3));
fs1(fc, { t: "fj", lv: "sandbox", room: ja.code, name: "Fc" });
await sleep(300);
const jc = fc.of("fjd").pop();
const repC = freplica(jc.st);
fs1(fa, { t: "fc", cs: 10, b: 0, c: { k: "place", x: 8, y: 5, kind: B0, dir: 0 } });
await sleep(2400);
const fstC = fc.of("fst");
repC.feed(fstC);
const dC = fstC.filter((m) => m.d).pop()?.d;
if (dC) repC.to(dC[0]);
check(!!dC && F.simDigest(repC.sim) === dC[1], "factory: vào giữa chừng → bản sao trùng digest máy chủ");
// nối lại: B rớt rồi vào lại với mã ghế + epoch + tick cuối → chỉ tick đã lỡ
const lastT = fb.of("fst").pop().T;
fb.ws.close();
await sleep(400);
const fb2 = await fsock(FU(2));
fs1(fb2, { t: "fj", lv: "sandbox", room: ja.code, rk: jb2.rk, ep: jb2.epoch, T: lastT, name: "Fb" });
await sleep(300);
const jr = fb2.of("fjd").pop();
check(jr?.slot === 1 && Array.isArray(jr.since) && !jr.st, `factory: nối lại → cùng ghế, chỉ gửi ${jr?.since?.length} tick đã lỡ (không ảnh chụp)`);
// chấm chính thức: màn 1 (bộ luật 1, đo lạnh) trong phòng + bố cục solo màn 4 (bản thiết kế)
const fd = await fsock(FU(4));
fs1(fd, { t: "fj", lv: "first", room: "new", name: "Fd" });
await sleep(300);
for (const [i, c] of [
  { k: "place", x: 4, y: 3, kind: B0, dir: 0 },
  { k: "place", x: 6, y: 3, kind: B0, dir: 0 },
  { k: "place", x: 7, y: 3, kind: B0, dir: 0 },
].entries())
  fs1(fd, { t: "fc", cs: i + 1, b: 0, c });
await sleep(300);
fs1(fd, { t: "fg", id: 7, mode: "main" });
const L4 = F.LEVELS2[0];
const sim4 = F.buildSim(L4);
for (const c of L4.refs[0].layout) sim4.setup(c);
const bp4 = F.capture(F.entsOfSim(sim4), 0, 0, sim4.W - 1, sim4.H - 1, 2);
fs1(fd, { t: "fgs", id: 8, lv: L4.id, mode: "main", bp: F.encodeBlueprint(bp4), x: bp4.ox, y: bp4.oy });
await sleep(2500);
const g7 = fd.of("fgr").find((m) => m.id === 7);
const g8 = fd.of("fgr").find((m) => m.id === 8);
check(g7?.out?.rs === 1 && g7.out.v.pass === true, `factory: chấm chính thức phòng màn 1 → đạt (${g7?.ms} ms, ${g7?.err ?? ""})`);
const j8 = g8?.out?.res?.g ? L4.judge({ g: g8.out.res.g, layout: g8.out.res.layout, scen: g8.out.res.scen }) : null;
check(!!j8?.pass, `factory: chấm chính thức bố cục solo màn 4 (bản thiết kế) → đạt (${g8?.ms} ms ${g8?.err ?? ""} ${g8?.out?.res?.err ?? ""})`);
const health = await (await fetch(`http://127.0.0.1:${PORT}/health`)).json();
check(health.factory?.rooms >= 2 && health.factory.tickMs >= 0, `factory: /health → ${JSON.stringify(health.factory)}`);
// CHẾ ĐỘ CHIẾU (AOI — B2): không ảnh chụp lõi; chỉ chunk 32² giao khung nhìn, 5 Hz, chỉ phần đổi; tắt khung → huỷ đăng ký
const fe = await fsock(FU(5));
fs1(fe, { t: "fj", lv: "sandbox", room: ja.code, name: "Fe", pm: 1 });
await sleep(300);
const je = fe.of("fjd").pop();
check(je?.pm === 1 && !je.st && !je.since && je.W === 24 && je.chunk === 32, `factory · AOI: vào chế độ chiếu → không gửi ảnh chụp lõi (${je ? Object.keys(je).join(",") : "?"})`);
const eb0 = fe.bytes();
fs1(fe, { t: "fv", x0: 0, y0: 0, x1: 12, y1: 8 });
await sleep(800);
const pcs = fe.of("fpc");
const lay0 = pcs.flatMap((m) => m.a ?? []).find((w) => w[0] === 0 && w[1]);
const dec0 = lay0 ? F.decodeChunkLayout(F.unb64url(lay0[1])) : null;
const entsNow = repC ? (() => {
  let n = 0;
  for (let e = 0; e < repC.sim.maxId; e++) if (repC.sim.kind[e]) n++;
  return n;
})() : -1;
check(!!dec0 && F.aoiHash(F.unb64url(lay0[1])) === lay0[3] && dec0.ents.length / 9 >= entsNow - 2, `factory · AOI: mốc chunk 0 giải mã đúng băm, ${dec0 ? dec0.ents.length / 9 : "?"} công trình (bản sao ~${entsNow})`);
check(pcs.every((m) => m.ep === ja.epoch && Number.isInteger(m.se) && m.se >= 1), "factory · AOI: tin chiếu mang epoch phòng + lượt khung nhìn");
await sleep(2000);
const aoiBps = (fe.bytes() - eb0) / 2.8;
check(aoiBps < 8 * 1024, `factory · AOI: băng thông xuống chế độ chiếu ${aoiBps.toFixed(0)} B/s (ngân sách 8 KB/s)`);
fs1(fe, { t: "fv", v: null });
await sleep(500);
check(fe.of("fpc").some((m) => (m.u ?? []).includes(0)), "factory · AOI: tắt khung nhìn → huỷ đăng ký chunk 0");
const h2 = await (await fetch(`http://127.0.0.1:${PORT}/health`)).json();
check(h2.factory?.aoiSubs >= 1, `factory · AOI: /health aoiSubs ${h2.factory?.aoiSubs}`);
fe.ws.close();
// SẬP: A đặt một công trình, nhận biên nhận, rồi tiến trình bị giết cứng
fs1(fa, { t: "fc", cs: 50, b: 0, c: { k: "place", x: 10, y: 5, kind: S, dir: 0 } });
await sleep(250);
const ack50 = fa.of("fst").flatMap((m) => (m.c ?? []).flatMap(([, r]) => r)).find((r) => r[1] === 0 && r[2] === 50);
check(ack50?.[4] === 1, "factory: lệnh trước khi sập đã có biên nhận");
srv.kill("SIGKILL");
await sleep(500);
for (const c of [fa, fb2, fc, fd]) c.ws.close();
const srv2 = spawn(process.execPath, [join(HERE, "server.mjs")], {
  env: { ...process.env, PORT: String(PORT), ALLOW_ANON: "1", WORLD_RT_SECRET: SECRET, DATA_DIR: DATA },
  stdio: "inherit",
});
await sleep(900);
const fa2 = await fsock(FU(1));
fs1(fa2, { t: "fj", lv: "sandbox", room: ja.code, rk: ja.rk, ep: ja.epoch, T: lastT, name: "Fa" });
await sleep(400);
const jre = fa2.of("fjd").pop();
check(!!jre && jre.epoch === ja.epoch + 1 && typeof jre.st === "string", `factory: sau sập → phòng phục hồi, epoch ${ja.epoch} → ${jre?.epoch}, gửi ảnh chụp mới`);
const rs = jre ? F.simFromState(F.stateFromWire(jre.st)).sim : null;
check(!!rs && rs.cell[rs.idx(10, 5)] >= 0 && rs.kind[rs.cell[rs.idx(10, 5)]] === S && rs.cell[rs.idx(6, 5)] >= 0, "factory: công trình đã báo trước khi sập vẫn còn (nhật ký fsync trước khi phát)");
fs1(fa2, { t: "fc", cs: 50, b: 0, c: { k: "place", x: 10, y: 5, kind: S, dir: 0 } });
await sleep(300);
check(fa2.of("frj").some((m) => m.cs === 50 && m.ok === true && m.q === ack50?.[0]), "factory: gửi lại lệnh đã báo (sau sập) → đúng biên nhận cũ, không áp lại");
fa2.ws.close();
srv2.kill();
}
// Bạn bè · online · nhắn riêng: server riêng (cổng 2597, dữ liệu riêng) — realtime/selftest-friends.mjs
{
  const { spawnSync } = await import("node:child_process");
  const fr = spawnSync(process.execPath, [join(HERE, "selftest-friends.mjs")], { stdio: "inherit" });
  check(fr.status === 0, "bạn bè · online · nhắn riêng (selftest-friends.mjs)");
}
console.log(fails.length ? `${fails.length} FAIL` : "ALL PASS");
process.exit(fails.length ? 1 : 0);
