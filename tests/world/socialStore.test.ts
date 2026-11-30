/**
 * Hợp đồng SocialStore: CÙNG một bộ test chạy trên MemorySocialStore và SqliteSocialStore (node:sqlite — Node ≥ 22.5; máy
 * Node cũ hơn thì phần SQLite tự bỏ qua) + test riêng SQLite: migration, ràng buộc, dọn tin, mở lại vẫn còn dữ liệu.
 * Nghiệp vụ (luật kết bạn, chặn, nhắn) trên interface: socialService.test.ts.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MemorySocialStore, type SocialStore } from "@/lib/world/social/store";
import { MIGRATIONS, SQLITE_VERSION, SqliteSocialStore, migrateSqlite, type SqlDb } from "@/lib/world/social/sqlite";

type DbCtor = new (path: string) => SqlDb;
let DatabaseSync: DbCtor | null = null;
try {
  DatabaseSync = (require("node:sqlite") as { DatabaseSync: DbCtor }).DatabaseSync;
} catch {
  DatabaseSync = null;
}
const noSqlite = DatabaseSync ? false : "node:sqlite không có (Node < 22.5)";

const makers: [string, () => SocialStore, false | string][] = [
  ["memory", () => new MemorySocialStore(), false],
  ["sqlite", () => new SqliteSocialStore(new DatabaseSync!(":memory:")), noSqlite],
];
const seed = (s: SocialStore, ...uids: string[]) => uids.forEach((u, i) => s.upsertUser(u, `key${u}`.padEnd(12, "0").slice(0, 12), `Tên ${u}`, 1000 + i));

for (const [kind, make, skip] of makers) {
  test(`[${kind}] người dùng: upsert, tra theo khoá, ẩn online, lần cuối`, { skip }, () => {
    const s = make();
    seed(s, "u1", "u2");
    assert.equal(s.user("u1")?.name, "Tên u1");
    assert.equal(s.userByKey("keyu10000000")?.uid, "u1");
    s.upsertUser("u1", s.user("u1")!.key, "Tên mới", 2000);
    assert.equal(s.user("u1")?.name, "Tên mới");
    assert.equal(s.user("u1")?.hidden, false);
    s.setHidden("u1", true);
    assert.equal(s.user("u1")?.hidden, true);
    s.touchSeen("u2", 5000);
    assert.equal(s.user("u2")?.seen, 5000);
    assert.equal(s.user("nope"), null);
    assert.equal(s.userByKey("zzzzzzzzzzzz"), null);
    s.close();
  });

  test(`[${kind}] lời mời → bạn: một chiều, đếm, nhận (xoá cả lời mời ngược), huỷ kết bạn`, { skip }, () => {
    const s = make();
    seed(s, "a", "b", "c");
    s.addInvite("a", "b", 10);
    s.addInvite("b", "a", 11);
    s.addInvite("c", "b", 12);
    assert.ok(s.hasInvite("a", "b"));
    assert.equal(s.countInvitesTo("b"), 2);
    assert.equal(s.countInvitesFrom("a"), 1);
    assert.deepEqual(s.invitesTo("b", 10).map((r) => r.uid), ["c", "a"], "mới nhất trước");
    assert.deepEqual(s.invitesFrom("a", 10).map((r) => [r.uid, r.name]), [["b", "Tên b"]]);
    assert.equal(s.acceptInvite("c", "a", 20), false, "không có lời mời c → a");
    assert.ok(s.acceptInvite("a", "b", 20));
    assert.ok(!s.hasInvite("a", "b") && !s.hasInvite("b", "a"), "nhận → xoá cả lời mời ngược");
    assert.ok(s.isFriend("a", "b") && s.isFriend("b", "a"));
    assert.equal(s.countFriends("a"), 1);
    assert.equal(s.countFriends("b"), 1);
    assert.deepEqual(s.listFriends("b", 10).map((r) => [r.uid, r.at]), [["a", 20]]);
    assert.ok(s.removeInvite("c", "b"));
    assert.ok(!s.removeInvite("c", "b"));
    assert.ok(s.removeFriend("b", "a"));
    assert.ok(!s.isFriend("a", "b"));
    assert.ok(!s.removeFriend("a", "b"));
    s.close();
  });

  test(`[${kind}] chặn: xoá bạn + lời mời hai chiều, hai chiều đều "bị chặn", bỏ chặn, chặn bởi`, { skip }, () => {
    const s = make();
    seed(s, "a", "b", "c");
    s.addInvite("a", "b", 1);
    assert.ok(s.acceptInvite("a", "b", 2));
    s.addInvite("b", "a", 3);
    s.block("a", "b", 4);
    assert.ok(!s.isFriend("a", "b"));
    assert.ok(!s.hasInvite("b", "a"));
    assert.ok(s.isBlocked("a", "b") && s.isBlocked("b", "a"));
    assert.ok(!s.isBlocked("a", "c"));
    assert.equal(s.countBlocked("a"), 1);
    assert.equal(s.countBlocked("b"), 0);
    assert.deepEqual(s.listBlocked("a", 10).map((r) => r.uid), ["b"]);
    assert.deepEqual(s.blockedBy("b", 10), ["a"]);
    s.block("a", "b", 9);
    assert.equal(s.countBlocked("a"), 1, "chặn lại không nhân đôi");
    assert.ok(s.unblock("a", "b"));
    assert.ok(!s.isBlocked("b", "a"));
    assert.ok(!s.unblock("a", "b"));
    s.close();
  });

  test(`[${kind}] nhắn riêng: thêm, lịch sử theo trang (mới trước), giữ ≤ keep tin / cặp, chưa đọc, đã đọc`, { skip }, () => {
    const s = make();
    seed(s, "a", "b", "c");
    const ids: number[] = [];
    for (let i = 0; i < 12; i++) ids.push(s.appendDm(i % 2 ? "b" : "a", i % 2 ? "a" : "b", `m${i}`, null, 100 + i, 10).id);
    s.appendDm("c", "a", null, "hi", 500, 10);
    const h = s.dmHistory("b", "a", 0, 100);
    assert.equal(h.length, 10, "cặp a-b chỉ giữ 10 tin mới nhất");
    assert.deepEqual(h.map((d) => d.text), ["m11", "m10", "m9", "m8", "m7", "m6", "m5", "m4", "m3", "m2"]);
    assert.deepEqual(s.dmHistory("a", "b", h[2].id, 3).map((d) => d.text), ["m8", "m7", "m6"], "trang cũ hơn");
    assert.equal(s.dmHistory("a", "c", 0, 10)[0].q, "hi");
    assert.equal(s.dmGet(ids[11])?.from, "b");
    assert.equal(s.dmGet(ids[0]), null, "tin bị cắt khỏi lịch sử");
    // chưa đọc: a nhận tin lẻ (m1, m3 … m11 còn lại: m3, m5, m7, m9, m11) + 1 tin từ c
    assert.deepEqual([...s.unreadBy("a", 10)].sort(), [["b", 5], ["c", 1]]);
    s.setRead("a", "b", 107);
    assert.deepEqual([...s.unreadBy("a", 10)].sort(), [["b", 2], ["c", 1]]);
    s.setRead("a", "b", 50);
    assert.equal(s.unreadBy("a", 10).get("b"), 2, "đánh dấu đã đọc không lùi");
    s.close();
  });

  test(`[${kind}] dọn: tin + lời mời quá hạn theo lô`, { skip }, () => {
    const s = make();
    seed(s, "a", "b");
    for (let i = 0; i < 5; i++) s.appendDm("a", "b", `old${i}`, null, 10 + i, 200);
    s.appendDm("a", "b", "new", null, 1000, 200);
    s.addInvite("a", "b", 5);
    assert.equal(s.prune(500, 0, 3), 3, "≤ lô");
    assert.equal(s.prune(500, 100, 10), 3, "2 tin cũ còn lại + 1 lời mời cũ");
    assert.deepEqual(s.dmHistory("a", "b", 0, 10).map((d) => d.text), ["new"]);
    assert.ok(!s.hasInvite("a", "b"));
    assert.ok(s.sizeBytes() > 0);
    s.checkpoint();
    s.close();
  });
}

// ───────────── Riêng SQLite ─────────────
test("[sqlite] migration theo user_version: tạo bảng, chạy lại không đổi, phiên bản mới hơn mã → từ chối", { skip: noSqlite }, () => {
  const db = new DatabaseSync!(":memory:");
  assert.equal(migrateSqlite(db), SQLITE_VERSION);
  assert.equal(MIGRATIONS.length, SQLITE_VERSION);
  assert.equal(migrateSqlite(db), SQLITE_VERSION, "chạy lại: không làm gì");
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all().map((r) => r.name);
  for (const t of ["users", "friend", "invite", "block", "dm", "seen"]) assert.ok(tables.includes(t), t);
  const idx = db.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all().map((r) => r.name);
  for (const i of ["dm_pair", "dm_rc", "dm_at", "invite_rc", "friend_b", "block_b"]) assert.ok(idx.includes(i), i);
  assert.equal(db.prepare("PRAGMA foreign_keys").get()?.foreign_keys, 1);
  db.exec(`PRAGMA user_version=${SQLITE_VERSION + 5}`);
  assert.throws(() => migrateSqlite(db), /mới hơn/);
  db.close();
});

test("[sqlite] ràng buộc: khoá ngoài (người lạ), tự kết bạn, tin rỗng / quá 300 ký tự bị DB từ chối", { skip: noSqlite }, () => {
  const s = new SqliteSocialStore(new DatabaseSync!(":memory:"));
  seed(s, "a", "b");
  assert.throws(() => s.addInvite("a", "ghost", 1), /FOREIGN KEY|constraint/i);
  assert.throws(() => s.addInvite("a", "a", 1), /CHECK|constraint/i);
  assert.throws(() => s.appendDm("a", "b", null, null, 1, 200), /CHECK|constraint/i);
  assert.throws(() => s.appendDm("a", "b", "x".repeat(301), null, 1, 200), /CHECK|constraint/i);
  assert.throws(() => s.block("a", "a", 1), /CHECK|constraint/i);
  assert.equal(s.dmHistory("a", "b", 0, 10).length, 0, "giao dịch hỏng không để lại dòng nào");
  s.close();
});

test("[sqlite] chuỗi có ký tự SQL được lưu nguyên văn (prepared statement — không tiêm SQL)", { skip: noSqlite }, () => {
  const s = new SqliteSocialStore(new DatabaseSync!(":memory:"));
  const evil = "x'); DROP TABLE users; --";
  s.upsertUser("a", "keyA00000000", evil, 1);
  s.upsertUser("b", "keyB00000000", "b", 1);
  s.appendDm("a", "b", evil, null, 2, 200);
  assert.equal(s.user("a")?.name, evil);
  assert.equal(s.dmHistory("a", "b", 0, 1)[0].text, evil);
  assert.equal(s.userByKey("' OR 1=1 --"), null);
  s.close();
});

test("[sqlite] tệp thật: WAL, đóng rồi mở lại vẫn còn bạn bè / chặn / tin nhắn / ẩn online", { skip: noSqlite }, () => {
  const dir = mkdtempSync(join(tmpdir(), "social-"));
  const file = join(dir, "social.db");
  try {
    let s = new SqliteSocialStore(new DatabaseSync!(file));
    seed(s, "a", "b", "c");
    s.addInvite("a", "b", 1);
    s.acceptInvite("a", "b", 2);
    s.block("c", "a", 3);
    s.setHidden("b", true);
    s.appendDm("a", "b", "xin chào", null, 4, 200);
    s.close();
    const db = new DatabaseSync!(file);
    assert.equal(String(db.prepare("PRAGMA journal_mode").get()?.journal_mode).toLowerCase(), "wal");
    s = new SqliteSocialStore(db);
    assert.ok(s.isFriend("b", "a"));
    assert.ok(s.isBlocked("a", "c"));
    assert.equal(s.user("b")?.hidden, true);
    assert.equal(s.dmHistory("b", "a", 0, 5)[0].text, "xin chào");
    s.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("[sqlite] truy vấn dùng chỉ mục (không quét cả bảng) cho các đường nóng", { skip: noSqlite }, () => {
  const db = new DatabaseSync!(":memory:");
  migrateSqlite(db);
  const plan = (sql: string, ...p: (string | number)[]) =>
    db
      .prepare(`EXPLAIN QUERY PLAN ${sql}`)
      .all(...p)
      .map((r) => String(r.detail))
      .join(" | ");
  for (const [sql, p] of [
    ["SELECT id FROM dm WHERE a = ? AND b = ? AND id < ? ORDER BY id DESC LIMIT 30", ["a", "b", 9]],
    ["SELECT fr, COUNT(*) FROM dm WHERE rc = ? AND at > 0 GROUP BY fr", ["a"]],
    ["SELECT id FROM dm WHERE at < ? ORDER BY at LIMIT 500", [5]],
    ["SELECT fr FROM invite WHERE rc = ? ORDER BY at DESC LIMIT 50", ["a"]],
    ["SELECT a FROM block WHERE b = ? LIMIT 500", ["a"]],
    ["SELECT a FROM friend WHERE b = ?", ["a"]],
  ] as [string, (string | number)[]][]) {
    const pl = plan(sql, ...p);
    assert.ok(!/SCAN (dm|invite|block|friend)\b(?! USING)/.test(pl), `${sql}\n→ ${pl}`);
  }
  db.close();
});
