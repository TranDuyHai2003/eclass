/**
 * Nghiệp vụ bạn bè / chặn / nhắn riêng (lib/world/social/service.ts) — chạy trên INTERFACE SocialStore: MemorySocialStore và
 * SqliteSocialStore (khi có node:sqlite). Luật: phải gặp trong game, hạn mức, trần 100 bạn / 50 lời mời / 500 chặn, chặn hai chiều,
 * chỉ bạn bè mới nhắn, lọc + chống lặp, DB đầy, báo cáo kèm ngữ cảnh.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { MemorySocialStore, type SocialStore } from "@/lib/world/social/store";
import { SqliteSocialStore, type SqlDb } from "@/lib/world/social/sqlite";
import { SOCIAL } from "@/lib/world/social/rules";
import { acceptOp, blockOp, cancelOp, declineOp, dmOp, historyOp, inviteOp, newActor, removeOp, reportCtx, unblockOp, type Actor, type DmFilter } from "@/lib/world/social/service";
import { compileWords, dupKey, filterChat, MASK } from "@/lib/world/chatRules";

type DbCtor = new (path: string) => SqlDb;
let DatabaseSync: DbCtor | null = null;
try {
  DatabaseSync = (require("node:sqlite") as { DatabaseSync: DbCtor }).DatabaseSync;
} catch {}
const makers: [string, () => SocialStore, false | string][] = [
  ["memory", () => new MemorySocialStore(), false],
  ["sqlite", () => new SqliteSocialStore(new DatabaseSync!(":memory:")), DatabaseSync ? false : "node:sqlite không có"],
];
const W = compileWords({ sub: ["zork"], tok: ["blarg"] });
const filter: DmFilter = (raw) => {
  const text = filterChat(raw, W, SOCIAL.DM_LEN).text;
  return { text, key: dupKey(text), empty: !text.split(MASK).join("").trim() };
};
const H = 3600 * 1000;

function world(make: () => SocialStore, n = 4) {
  const s = make();
  const A: Actor[] = [];
  for (let i = 0; i < n; i++) {
    s.upsertUser(`u${i}`, `k${i}`.padEnd(12, "x"), `P${i}`, 0);
    A.push(newActor(`u${i}`));
  }
  return { s, A };
}
/** a và b thành bạn */
function befriend(s: SocialStore, a: Actor, b: Actor, now = 1000) {
  assert.deepEqual(inviteOp(s, a, b.uid, true, now), { ok: true, auto: false });
  assert.deepEqual(acceptOp(s, b, a.uid, now + 1), { ok: true });
}

for (const [kind, make, skip] of makers) {
  test(`[${kind}] mời: phải gặp trong game; tự mời; mời trùng; mời nhau → bạn luôn; nhận / từ chối / huỷ`, { skip }, () => {
    const { s, A } = world(make);
    const [a, b, c] = A;
    assert.deepEqual(inviteOp(s, a, a.uid, true, 0), { ok: false, why: "self" });
    assert.deepEqual(inviteOp(s, a, b.uid, false, 0), { ok: false, why: "notmet" }, "người lạ chưa gặp → không mời được");
    assert.ok(!s.hasInvite(a.uid, b.uid), "từ chối thì không ghi DB");
    assert.deepEqual(inviteOp(s, a, b.uid, true, 0), { ok: true, auto: false });
    assert.deepEqual(inviteOp(s, a, b.uid, true, 1), { ok: false, why: "pending" });
    assert.deepEqual(inviteOp(s, b, a.uid, true, 2), { ok: true, auto: true }, "mời ngược → thành bạn");
    assert.ok(s.isFriend(a.uid, b.uid));
    assert.deepEqual(inviteOp(s, a, b.uid, true, 3), { ok: false, why: "already" });
    // từ chối: người mời không được báo; huỷ lời mời đã gửi
    assert.ok(inviteOp(s, c, a.uid, true, 4).ok);
    assert.deepEqual(declineOp(s, a, c.uid), { ok: true });
    assert.deepEqual(acceptOp(s, a, c.uid, 5), { ok: false, why: "none" });
    assert.ok(inviteOp(s, c, b.uid, true, 6).ok);
    assert.deepEqual(cancelOp(s, c, b.uid, 7), { ok: true });
    assert.deepEqual(acceptOp(s, b, c.uid, 8), { ok: false, why: "none" });
  });

  test(`[${kind}] hạn mức lời mời: ≤ 10 / giờ, ≤ 30 / ngày — vượt thì từ chối, không ghi DB`, { skip }, () => {
    const { s, A } = world(make, 45);
    const me = A[0];
    let t = 0;
    for (let i = 1; i <= 10; i++) assert.ok(inviteOp(s, me, A[i].uid, true, t).ok, `lời mời ${i}`);
    assert.deepEqual(inviteOp(s, me, A[11].uid, true, t), { ok: false, why: "quota" });
    assert.ok(!s.hasInvite(me.uid, A[11].uid));
    // rải trong ngày: tối đa 30
    let sent = 10;
    for (let i = 11; i < 45; i++) {
      t += H / 2;
      if (inviteOp(s, me, A[i].uid, true, t).ok) sent++;
    }
    assert.equal(sent, 30, `trong một ngày gửi ${sent}`);
  });

  test(`[${kind}] trần: 100 bạn (cả hai phía), 50 lời mời chờ mỗi chiều, 500 chặn`, { skip }, () => {
    const { s, A } = world(make, 3);
    const [a, b, c] = A;
    for (let i = 0; i < SOCIAL.MAX_FRIENDS; i++) {
      const u = `f${i}`;
      s.upsertUser(u, `f${i}`.padEnd(12, "y"), u, 0);
      s.addInvite(u, a.uid, 0);
      s.acceptInvite(u, a.uid, 0);
    }
    assert.equal(s.countFriends(a.uid), 100);
    assert.deepEqual(inviteOp(s, a, b.uid, true, 0), { ok: false, why: "full" });
    assert.deepEqual(inviteOp(s, b, a.uid, true, 0), { ok: false, why: "theirfull" });
    // lời mời đến c: ≤ 50 đang chờ
    for (let i = 0; i < SOCIAL.MAX_PENDING; i++) s.addInvite(`f${i}`, c.uid, 0);
    assert.deepEqual(inviteOp(s, b, c.uid, true, 0), { ok: false, why: "busy" });
    // chặn ≤ 500
    const d = newActor("d");
    s.upsertUser("d", "dddddddddddd", "d", 0);
    for (let i = 0; i < SOCIAL.MAX_BLOCKS; i++) {
      s.upsertUser(`x${i}`, `x${i}`.padEnd(12, "z"), "x", 0);
      s.block("d", `x${i}`, 0);
    }
    assert.deepEqual(blockOp(s, d, a.uid, 0), { ok: false, why: "full" });
  });

  test(`[${kind}] chặn: mất bạn, không mời / nhận / nhắn được (hai chiều), lý do không lộ; bỏ chặn`, { skip }, () => {
    const { s, A } = world(make);
    const [a, b] = A;
    befriend(s, a, b);
    assert.ok(dmOp(s, a, b.uid, { text: "chào" }, 2000, { filter, dbFull: false }).ok);
    assert.deepEqual(blockOp(s, b, b.uid, 3000), { ok: false, why: "self" });
    assert.deepEqual(blockOp(s, b, a.uid, 3000), { ok: true });
    assert.ok(!s.isFriend(a.uid, b.uid));
    assert.deepEqual(inviteOp(s, a, b.uid, true, 4000), { ok: false, why: "cant" }, "người bị chặn không biết mình bị chặn");
    assert.deepEqual(inviteOp(s, b, a.uid, true, 4000), { ok: false, why: "cant" });
    assert.deepEqual(dmOp(s, a, b.uid, { text: "ê" }, 5000, { filter, dbFull: false }), { ok: false, why: "nofriend" });
    assert.deepEqual(historyOp(s, a, b.uid, 0), { ok: false, why: "nofriend" }, "hết bạn → không xem lịch sử");
    // bị chặn khi đang có lời mời chờ: nhận không được
    const c = A[2];
    assert.ok(inviteOp(s, c, a.uid, true, 6000).ok);
    s.block(a.uid, c.uid, 6001);
    assert.deepEqual(acceptOp(s, a, c.uid, 6002), { ok: false, why: "none" });
    assert.deepEqual(unblockOp(s, b, a.uid, 7000), { ok: true });
    assert.deepEqual(unblockOp(s, b, a.uid, 7001), { ok: false, why: "none" });
    assert.ok(inviteOp(s, a, b.uid, true, 8000).ok, "bỏ chặn → mời lại được");
  });

  test(`[${kind}] huỷ kết bạn / chặn: ≤ 30 / giờ`, { skip }, () => {
    const { s, A } = world(make, 40);
    const me = A[0];
    let ok = 0;
    for (let i = 1; i < 40; i++) if (blockOp(s, me, A[i].uid, 0).ok) ok++;
    assert.equal(ok, 30);
    assert.deepEqual(removeOp(s, me, A[1].uid, 0), { ok: false, why: "quota" });
  });

  test(`[${kind}] nhắn riêng: chỉ bạn bè, lọc chung với chat, ≤ 300 ký tự, chat nhanh, chống lặp, hạn mức, DB đầy`, { skip }, () => {
    const { s, A } = world(make);
    const [a, b, c] = A;
    const o = { filter, dbFull: false };
    assert.deepEqual(dmOp(s, a, c.uid, { text: "hi" }, 0, o), { ok: false, why: "nofriend" }, "người lạ không nhắn được");
    befriend(s, a, b);
    let t = 10000;
    const r = dmOp(s, a, b.uid, { text: "zork ơi vào abc.com 0912345678 nhé" }, t, o);
    assert.ok(r.ok);
    if (r.ok) {
      assert.ok(!/zork|abc\.com|0912/.test(r.row.text!), r.row.text!);
      assert.equal(r.row.from, a.uid);
    }
    t += 2000;
    assert.deepEqual(dmOp(s, a, b.uid, { text: "zork blarg" }, t, o), { ok: false, why: "masked" });
    t += 2000;
    const long = dmOp(s, a, b.uid, { text: "ab ".repeat(300) }, t, o);
    assert.ok(long.ok && Array.from(long.row.text!).length <= SOCIAL.DM_LEN);
    t += 2000;
    assert.ok(dmOp(s, a, b.uid, { q: "thanks" }, t, o).ok);
    t += 2000;
    assert.deepEqual(dmOp(s, a, b.uid, { q: "thanks" }, t, o), { ok: false, why: "dup" });
    t += 20000;
    assert.ok(dmOp(s, a, b.uid, { q: "thanks" }, t, o).ok, "hết 15 s → gửi lại được");
    // 1 tin / s, dồn 5
    t += 60000;
    let n = 0;
    for (let i = 0; i < 20; i++) if (dmOp(s, b, a.uid, { text: `tin ${i}` }, t, o).ok) n++;
    assert.equal(n, 5);
    assert.deepEqual(dmOp(s, b, a.uid, { text: "nữa" }, t, o), { ok: false, why: "rate" });
    t += 60000;
    assert.deepEqual(dmOp(s, b, a.uid, { text: "đầy" }, t, { filter, dbFull: true }), { ok: false, why: "dbfull" });
    // ≤ 300 / ngày
    const d = newActor(b.uid);
    let sent = 0;
    for (let i = 0; i < 400; i++) if (dmOp(s, d, a.uid, { text: `x${i}` }, t + i * 1000, o).ok) sent++;
    assert.equal(sent, 300, `trong ngày: ${sent}`);
    assert.ok(s.dmHistory(a.uid, b.uid, 0, 1000).length <= SOCIAL.DM_KEEP, "lịch sử cặp ≤ 200");
  });

  test(`[${kind}] lịch sử theo trang + báo cáo (chỉ người nhận, kèm ≤ 10 tin ngữ cảnh)`, { skip }, () => {
    const { s, A } = world(make);
    const [a, b] = A;
    befriend(s, a, b);
    const ids: number[] = [];
    for (let i = 0; i < 40; i++) {
      const r = dmOp(s, i % 2 ? b : a, i % 2 ? a.uid : b.uid, { text: `m${i}` }, 100000 + i * 20000, { filter, dbFull: false });
      assert.ok(r.ok, `m${i}`);
      if (r.ok) ids.push(r.row.id);
    }
    const p1 = historyOp(s, a, b.uid, 0);
    assert.ok(p1.ok && p1.list.length === SOCIAL.DM_PAGE && p1.more);
    if (p1.ok) {
      assert.equal(p1.list[0].text, "m39");
      const p2 = historyOp(s, b, a.uid, p1.list[p1.list.length - 1].id);
      assert.ok(p2.ok && p2.list.length === 10 && !p2.more);
    }
    // m39 do b gửi → a nhận → a báo cáo được, b thì không
    assert.deepEqual(reportCtx(s, b, ids[39]), { ok: false, why: "none" });
    const rep = reportCtx(s, a, ids[39]);
    assert.ok(rep.ok);
    if (rep.ok) {
      assert.equal(rep.row.text, "m39");
      assert.deepEqual(rep.ctx.map((d) => d.text), ["m29", "m30", "m31", "m32", "m33", "m34", "m35", "m36", "m37", "m38"]);
    }
    assert.deepEqual(reportCtx(s, a, 999999), { ok: false, why: "none" });
  });
}
