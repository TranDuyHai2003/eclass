import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { PARTY, newPartyBook, nextLeader, partyAccept, partyDecline, partyDrop, partyInvite, partyKick, partyLeave, partyOf, partyRebind, partySeed, partySweep, partyTake, reviveOk, validPartyMsg, type PartyBook } from "@/lib/world/party";
import { canTravel, followPrompt, inviteLeft, mateColor, needsRegroup, parseParty, realmKey, sameRoomMates, type PartyView } from "@/lib/world/partyView";

const uid = (id: string) => `u-${id}`;
let pidN = 0;
const newPid = () => `p${++pidN}`;
/** a mời b, b nhận */
function pair(book: PartyBook, from: string, to: string, now = 1000) {
  const r1 = partyInvite(book, from, to, now);
  assert.equal(r1.ok, true, JSON.stringify(r1));
  return partyAccept(book, to, from, now + 1, newPid, uid);
}

// ───────────── Thông điệp ─────────────
test("validPartyMsg: thao tác hợp lệ; id bắt buộc khi cần; rác → null", () => {
  assert.deepEqual(validPartyMsg({ op: "invite", id: "ab12cd34" }), { op: "invite", id: "ab12cd34" });
  assert.deepEqual(validPartyMsg({ op: "leave" }), { op: "leave", id: "" });
  assert.deepEqual(validPartyMsg({ op: "down", id: "<x>" }), { op: "down", id: "" });
  for (const bad of [null, 1, "x", {}, { op: "nuke", id: "a" }, { op: "invite" }, { op: "invite", id: "" }, { op: "kick", id: "a b" }, { op: "accept", id: "x".repeat(17) }, { op: "revive", id: 5 }]) assert.equal(validPartyMsg(bad), null, JSON.stringify(bad));
});

test("partySeed: FNV-1a 32 bit, tất định, số nguyên không dấu, khác nhau theo pid", () => {
  assert.equal(partySeed(""), 0x811c9dc5);
  assert.equal(partySeed("a"), 0xe40c292c);
  assert.equal(partySeed("abc"), partySeed("abc"));
  assert.notEqual(partySeed("abc"), partySeed("abd"));
  for (const s of ["x", "d5ff54a8-2bd", "Tổ đội"]) {
    const h = partySeed(s);
    assert.ok(Number.isInteger(h) && h >= 0 && h < 2 ** 32);
  }
});

// ───────────── Mời / nhận ─────────────
test("mời + nhận: lập tổ mới, người mời làm trưởng; người thứ ba vào tổ có sẵn", () => {
  const b = newPartyBook();
  const r = pair(b, "a", "b");
  assert.equal(r.ok, true);
  const p = partyOf(b, "a")!;
  assert.equal(p.leader, "a");
  assert.deepEqual(p.members.map((m) => m.id), ["a", "b"]);
  assert.equal(partyOf(b, "b"), p);
  assert.equal(p.members[1].uid, "u-b");
  // thành viên (không phải trưởng) mời được
  assert.equal(pair(b, "b", "c").ok, true);
  assert.deepEqual(partyOf(b, "c")!.members.map((m) => m.id), ["a", "b", "c"]);
  assert.equal(b.parties.size, 1);
});

test("mời: tự mời / đã cùng tổ / đang ở tổ khác / đủ 4 / mời dồn / hộp thư đầy", () => {
  const b = newPartyBook();
  assert.deepEqual(partyInvite(b, "a", "a", 0), { ok: false, why: "self" });
  pair(b, "a", "b");
  assert.deepEqual(partyInvite(b, "a", "b", 5000), { ok: false, why: "already" });
  pair(b, "x", "y");
  assert.deepEqual(partyInvite(b, "a", "x", 5000), { ok: false, why: "taken" });
  pair(b, "a", "c", 20000);
  pair(b, "a", "d", 40000);
  assert.equal(partyOf(b, "a")!.members.length, PARTY.MAX);
  assert.deepEqual(partyInvite(b, "a", "e", 60000), { ok: false, why: "full" });
  // mời lại cùng người trong 10 s
  const c = newPartyBook();
  assert.equal(partyInvite(c, "m", "n", 0).ok, true);
  assert.deepEqual(partyInvite(c, "m", "n", PARTY.REINVITE_MS - 1), { ok: false, why: "wait" });
  assert.equal(partyInvite(c, "m", "n", PARTY.REINVITE_MS).ok, true);
  assert.equal(c.invites.filter((v) => v.to === "n").length, 1, "mời lại thay lời mời cũ");
  // hộp thư người nhận ≤ 3
  for (const f of ["f1", "f2"]) assert.equal(partyInvite(c, f, "n", 20000).ok, true);
  assert.deepEqual(partyInvite(c, "f3", "n", 20000), { ok: false, why: "busy" });
  // người gửi ≤ 4 lời mời đang chờ
  for (const t of ["t1", "t2", "t3", "t4"]) assert.equal(partyInvite(c, "s", t, 20000).ok, true);
  assert.deepEqual(partyInvite(c, "s", "t5", 20000), { ok: false, why: "many" });
});

test("nhận: hết hạn sau 30 s; từ chối xoá lời mời; tổ đầy lúc nhận → full", () => {
  const b = newPartyBook();
  partyInvite(b, "a", "b", 0);
  assert.deepEqual(partyAccept(b, "b", "a", PARTY.INVITE_MS, newPid, uid), { ok: false, why: "expired" });
  partyInvite(b, "a", "c", 0);
  assert.equal(partyDecline(b, "c", "a", 10).ok, true);
  assert.deepEqual(partyAccept(b, "c", "a", 20, newPid, uid), { ok: false, why: "expired" });
  assert.deepEqual(partyDecline(b, "c", "a", 30), { ok: false, why: "expired" });
  // mời 4 người trước khi tổ đầy: người thứ 4 nhận khi tổ đã 4 → full
  const f = newPartyBook();
  for (const t of ["b", "c", "d", "e"]) partyInvite(f, "a", t, 0);
  for (const t of ["b", "c", "d"]) assert.equal(partyAccept(f, t, "a", 1, newPid, uid).ok, true);
  assert.deepEqual(partyAccept(f, "e", "a", 2, newPid, uid), { ok: false, why: "full" });
});

test("nhận khi đang ở tổ khác: rời tổ cũ (tổ cũ còn 1 người → giải tán), lời mời khác tới mình bị huỷ", () => {
  const b = newPartyBook();
  pair(b, "a", "b");
  // lời mời tới trước khi b vào tổ (người đang ở tổ không mời được — "taken") → nhận sau khi đã ở tổ a
  assert.deepEqual(partyInvite(b, "x", "b", 100), { ok: false, why: "taken" });
  b.invites.push({ from: "x", to: "b", at: 100, exp: 100 + PARTY.INVITE_MS }, { from: "y", to: "b", at: 100, exp: 100 + PARTY.INVITE_MS });
  const r = partyAccept(b, "b", "x", 200, newPid, uid);
  assert.equal(r.ok, true);
  assert.equal(partyOf(b, "a"), null, "tổ cũ còn 1 người → giải tán");
  assert.ok(r.ok && r.dropped.includes("a") && !r.dropped.includes("b"));
  assert.equal(partyOf(b, "b")!.leader, "x");
  assert.equal(b.invites.filter((v) => v.to === "b").length, 0);
});

// ───────────── Rời / mời ra / trưởng tổ ─────────────
test("rời: trưởng tổ rời → người vào sớm nhất làm trưởng; còn 1 người → giải tán", () => {
  const b = newPartyBook();
  pair(b, "a", "b", 1000);
  pair(b, "a", "c", 2000);
  const r = partyLeave(b, "a");
  assert.ok(r.ok && r.dropped.length === 1 && r.dropped[0] === "a" && r.touched.length === 1);
  assert.equal(partyOf(b, "b")!.leader, "b");
  const r2 = partyLeave(b, "c");
  assert.ok(r2.ok && r2.dropped.includes("b") && r2.dropped.includes("c") && r2.touched.length === 0);
  assert.equal(b.parties.size, 0);
  assert.equal(b.of.size, 0);
  assert.deepEqual(partyLeave(b, "zz"), { ok: false, why: "notmember" });
});

test("mời ra: chỉ trưởng tổ, không tự mời ra, người phải trong tổ", () => {
  const b = newPartyBook();
  pair(b, "a", "b");
  pair(b, "a", "c", 2000);
  assert.deepEqual(partyKick(b, "b", "c"), { ok: false, why: "notleader" });
  assert.deepEqual(partyKick(b, "a", "a"), { ok: false, why: "self" });
  assert.deepEqual(partyKick(b, "a", "q"), { ok: false, why: "notmember" });
  assert.deepEqual(partyKick(b, "q", "a"), { ok: false, why: "notmember" });
  const r = partyKick(b, "a", "c");
  assert.ok(r.ok && r.dropped[0] === "c");
  assert.equal(partyOf(b, "c"), null);
  assert.deepEqual(partyOf(b, "a")!.members.map((m) => m.id), ["a", "b"]);
});

test("nextLeader: người vào sớm nhất còn kết nối; không ai kết nối → người vào sớm nhất", () => {
  const ms = [
    { id: "a", uid: "", joinedAt: 1, off: 0 },
    { id: "b", uid: "", joinedAt: 2, off: 99 },
    { id: "c", uid: "", joinedAt: 3, off: 0 },
  ];
  assert.equal(nextLeader(ms, "a"), "c");
  assert.equal(nextLeader(ms.map((m) => ({ ...m, off: 5 })), "a"), "b");
  assert.equal(nextLeader([ms[0]], "a"), "");
});

// ───────────── Mất kết nối ─────────────
test("mất kết nối: giữ chỗ, chuyển trưởng, huỷ lời mời; kết nối lại cùng uid trong hạn → nhận lại chỗ id mới", () => {
  const b = newPartyBook();
  pair(b, "a", "b", 1000);
  pair(b, "a", "c", 2000);
  partyInvite(b, "a", "z", 3000);
  const r = partyDrop(b, "a", 5000);
  assert.ok(r.ok && r.touched.length === 1);
  const p = partyOf(b, "b")!;
  assert.equal(p.members.length, 3);
  assert.equal(p.members.find((m) => m.id === "a")!.off, 5000 + PARTY.GRACE_MS);
  assert.equal(p.leader, "b", "trưởng tổ mất kết nối → người còn kết nối vào sớm nhất");
  assert.equal(b.invites.length, 0);
  // kết nối lại
  assert.equal(partyRebind(b, "u-a", "a2", 5000 + PARTY.GRACE_MS - 1), p.pid);
  assert.equal(partyOf(b, "a2"), p);
  assert.equal(partyOf(b, "a"), null);
  assert.equal(p.members.find((m) => m.id === "a2")!.off, 0);
  assert.equal(p.leader, "b", "người về không giành lại trưởng tổ");
  // uid không có / hết hạn → null
  assert.equal(partyRebind(b, "u-q", "q2", 6000), null);
  partyDrop(b, "c", 7000);
  assert.equal(partyRebind(b, "u-c", "c2", 7000 + PARTY.GRACE_MS + 1), null);
});

test("partyRebind: cả tổ mất kết nối → người về làm trưởng", () => {
  const b = newPartyBook();
  pair(b, "a", "b");
  partyDrop(b, "a", 2000);
  partyDrop(b, "b", 2000);
  assert.equal(partyOf(b, "a")!.leader, "b", "không còn ai kết nối → giữ trưởng tổ");
  partyRebind(b, "u-a", "a2", 3000);
  assert.equal(partyOf(b, "a2")!.leader, "a2");
});

test("partySweep: lời mời hết hạn, người mất kết nối quá hạn rời tổ (tổ còn 1 → giải tán)", () => {
  const b = newPartyBook();
  pair(b, "a", "b", 0);
  pair(b, "a", "c", 100);
  partyInvite(b, "c", "z", 1000);
  partyDrop(b, "b", 1000);
  let s = partySweep(b, 1000 + PARTY.GRACE_MS - 1);
  assert.deepEqual(s, { touched: [], dropped: [] });
  assert.equal(b.invites.length, 1);
  s = partySweep(b, 1000 + PARTY.GRACE_MS + 1);
  assert.deepEqual(s.dropped, ["b"]);
  assert.equal(s.touched.length, 1);
  assert.equal(b.invites.length, 0, "lời mời 30 s đã hết hạn");
  assert.deepEqual(partyOf(b, "a")!.members.map((m) => m.id), ["a", "c"]);
  partyDrop(b, "c", 50000);
  s = partySweep(b, 50000 + PARTY.GRACE_MS + 1);
  assert.deepEqual(new Set(s.dropped), new Set(["a", "c"]));
  assert.equal(b.parties.size, 0);
});

// ───────────── Kéo dậy / giới hạn ─────────────
test("reviveOk: cùng tổ, cùng phòng, cùng khu, đang gục, đủ gần", () => {
  const base = { sameParty: true, sameRoom: true, sameZone: true, dist: 2, downUntil: 2000, now: 1000 };
  assert.equal(reviveOk(base), true);
  assert.equal(reviveOk({ ...base, sameParty: false }), false);
  assert.equal(reviveOk({ ...base, sameRoom: false }), false);
  assert.equal(reviveOk({ ...base, sameZone: false }), false);
  assert.equal(reviveOk({ ...base, downUntil: 1000 }), false);
  assert.equal(reviveOk({ ...base, dist: PARTY.REVIVE_R_SERVER + 0.1 }), false);
  assert.equal(reviveOk({ ...base, dist: NaN }), false);
  assert.equal(reviveOk({ ...base, dist: 2.4, r: PARTY.REVIVE_R }), true);
});

test("partyTake: 3 / giây, dồn 6", () => {
  const b = { tokens: PARTY.OP_BURST, at: 0 };
  let n = 0;
  for (let i = 0; i < 20; i++) if (partyTake(b, 0)) n++;
  assert.equal(n, 6);
  assert.equal(partyTake(b, 300), false);
  assert.equal(partyTake(b, 400), true);
});

// ───────────── Phía client ─────────────
const view = (leaderRealm: string, leader = "L"): PartyView => ({
  pid: "p",
  seed: 1,
  leader,
  members: [
    { id: "L", name: "Lan", realm: leaderRealm, rk: `${leaderRealm}#1`, on: true, down: false },
    { id: "me", name: "Em", realm: "hub", rk: "hub#1", on: true, down: false },
  ],
});
test("parseParty: lọc rác, ≥ 2 người, trưởng tổ hợp lệ; id null → không ở tổ", () => {
  assert.equal(parseParty({ id: null }), null);
  assert.equal(parseParty({ id: "p", members: [{ id: "a" }] }), null);
  const v = parseParty({ id: "p", seed: -1, leader: "zz", members: [{ id: "a", name: "A".repeat(40), realm: "hub", rk: "hub#1" }, { id: "a" }, { id: "<b>" }, { id: "b", realm: "BAD!", on: false, down: true }, 5] })!;
  assert.equal(v.members.length, 2);
  assert.equal(v.leader, "a");
  assert.equal(v.seed, 4294967295);
  assert.equal(v.members[0].name.length, 24);
  assert.deepEqual(v.members[1], { id: "b", name: "", realm: "", rk: "", on: false, down: true });
});

test("followPrompt: trưởng tổ rời realm mình đang ở → hỏi đi theo; còn lại → không", () => {
  assert.equal(followPrompt(view("hub"), view("siren"), "me", "hub"), "siren");
  assert.equal(followPrompt(view("hub"), view("hub"), "me", "hub"), null);
  assert.equal(followPrompt(view("valley"), view("siren"), "me", "hub"), null, "trước đó không cùng realm");
  assert.equal(followPrompt(view("hub", "me"), view("siren", "me"), "me", "hub"), null, "mình là trưởng tổ");
  assert.equal(followPrompt(view("hub"), view("vault"), "me", "hub"), null, "Hầm Bổ đề vào bằng mã");
  assert.equal(followPrompt(null, view("siren"), "me", "hub"), null);
  assert.equal(followPrompt(view("hub"), { ...view("siren"), pid: "q" }, "me", "hub"), null, "đổi tổ");
  const off = view("siren");
  off.members[0].on = false;
  assert.equal(followPrompt(view("hub"), off, "me", "hub"), null, "trưởng tổ mất kết nối");
});

test("needsRegroup: cùng realm với trưởng tổ, khác kênh → vào lại (chỉ thành viên)", () => {
  const v = view("hub");
  assert.equal(needsRegroup(v, "me", "hub", "hub#1"), false);
  assert.equal(needsRegroup(v, "me", "hub", "hub#2"), true);
  assert.equal(needsRegroup(v, "L", "hub", "hub#2"), false, "trưởng tổ không đi");
  assert.equal(needsRegroup(view("siren"), "me", "hub", "hub#2"), false, "khác realm");
  assert.equal(needsRegroup(null, "me", "hub", "hub#2"), false);
});

test("tiện ích: sameRoomMates, canTravel, realmKey, mateColor, inviteLeft", () => {
  assert.deepEqual(sameRoomMates(view("hub"), "me", "hub#1").map((m) => m.id), ["L"]);
  assert.deepEqual(sameRoomMates(view("siren"), "me", "hub#1"), []);
  assert.equal(canTravel("archive"), true);
  assert.equal(canTravel("vault"), false);
  assert.equal(canTravel(5), false);
  assert.equal(realmKey("hub"), "plazaName");
  assert.equal(realmKey("siren"), "sirenName");
  assert.equal(mateColor(4), mateColor(0));
  assert.equal(mateColor(-1), mateColor(3));
  assert.equal(inviteLeft(0, 0), 1);
  assert.equal(inviteLeft(0, PARTY.INVITE_MS / 2), 0.5);
  assert.equal(inviteLeft(0, PARTY.INVITE_MS * 2), 0);
});

// ───────────── Server dùng cùng mã ─────────────
test("realtime/party.mjs (server, sinh từ party.ts) cho cùng kết quả", async () => {
  const url = "file://" + join(__dirname, "..", "..", "realtime", "party.mjs").replace(/\\/g, "/");
  const mod = (await (new Function("u", "return import(u)") as (u: string) => Promise<Record<string, (...a: unknown[]) => unknown>>)(url)) as Record<string, (...a: unknown[]) => unknown>;
  for (const s of ["", "a", "d5ff54a8-2bd"]) assert.equal(mod.partySeed(s), partySeed(s));
  const sb = mod.newPartyBook() as PartyBook;
  const lb = newPartyBook();
  let n1 = 0;
  let n2 = 0;
  const steps: [string, unknown[]][] = [
    ["partyInvite", ["a", "b", 0]],
    ["partyAccept", ["b", "a", 1]],
    ["partyInvite", ["b", "c", 2]],
    ["partyAccept", ["c", "b", 3]],
    ["partyKick", ["b", "c"]],
    ["partyDrop", ["a", 5]],
    ["partyLeave", ["b"]],
  ];
  for (const [fn, args] of steps) {
    const a = fn === "partyAccept" ? mod[fn](sb, ...args, () => `s${++n1}`, uid) : mod[fn](sb, ...args);
    const fns: Record<string, (...x: never[]) => unknown> = { partyInvite, partyAccept, partyKick, partyDrop, partyLeave };
    const b = fn === "partyAccept" ? partyAccept(lb, ...(args as [string, string, number]), () => `s${++n2}`, uid) : (fns[fn] as (...x: unknown[]) => unknown)(lb, ...args);
    assert.deepEqual(a, b, fn);
  }
});
