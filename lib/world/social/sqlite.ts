/**
 * SocialStore trên SQLite (node:sqlite `DatabaseSync`, có sẵn trong Node ≥ 22.5 — KHÔNG gói native). Đối tượng DB được TRUYỀN VÀO
 * (realtime/friends.mjs mở tệp ${DATA_DIR}/social.db; test mở ":memory:" / tệp tạm) → file này không import gì, sinh được sang
 * realtime/social.mjs.
 *  • PRAGMA: journal_mode=WAL, synchronous=NORMAL, foreign_keys=ON, journal_size_limit 16 MB, busy_timeout 0 (không bao giờ
 *    chờ khoá trên vòng lặp sự kiện — bận thì ném lỗi, lớp trên tự tắt tính năng).
 *  • Migration theo PRAGMA user_version (MIGRATIONS[i] đưa từ phiên bản i lên i + 1, chạy trong giao dịch).
 *  • CHỈ prepared statement (tham số "?"), không ghép chuỗi SQL từ dữ liệu; mọi truy vấn danh sách có LIMIT và trúng chỉ mục.
 */
import type { DmRow, PeerRow, SocialStore, SocialUser } from "./store";

/** phần tối thiểu của node:sqlite DatabaseSync mà store dùng */
export interface SqlStmt {
  run(...p: (string | number | null)[]): { changes: number | bigint; lastInsertRowid: number | bigint };
  get(...p: (string | number | null)[]): Record<string, unknown> | undefined;
  all(...p: (string | number | null)[]): Record<string, unknown>[];
}
export interface SqlDb {
  exec(sql: string): void;
  prepare(sql: string): SqlStmt;
  close(): void;
}

export const SQLITE_VERSION = 1;
/** MIGRATIONS[i]: phiên bản i → i + 1 (KHÔNG sửa bản đã phát hành — chỉ thêm bản mới cuối mảng) */
// (mỗi câu lệnh một chuỗi rồi nối: chuỗi mẫu nhiều dòng mang theo kiểu xuống dòng của tệp nguồn vào realtime/social.mjs)
export const MIGRATIONS: readonly string[] = [
  [
    "CREATE TABLE users(uid TEXT PRIMARY KEY, pk TEXT NOT NULL UNIQUE, name TEXT NOT NULL DEFAULT '',",
    " hidden_online INTEGER NOT NULL DEFAULT 0 CHECK(hidden_online IN (0, 1)), seen INTEGER NOT NULL DEFAULT 0, updated INTEGER NOT NULL DEFAULT 0) STRICT;",
    "CREATE TABLE friend(a TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE, b TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,",
    " since INTEGER NOT NULL, PRIMARY KEY(a, b), CHECK(a < b)) STRICT, WITHOUT ROWID;",
    "CREATE INDEX friend_b ON friend(b);",
    "CREATE TABLE invite(fr TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE, rc TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,",
    " at INTEGER NOT NULL, PRIMARY KEY(fr, rc), CHECK(fr <> rc)) STRICT, WITHOUT ROWID;",
    "CREATE INDEX invite_rc ON invite(rc, at);",
    "CREATE INDEX invite_at ON invite(at);",
    "CREATE TABLE block(a TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE, b TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,",
    " at INTEGER NOT NULL, PRIMARY KEY(a, b), CHECK(a <> b)) STRICT, WITHOUT ROWID;",
    "CREATE INDEX block_b ON block(b);",
    "CREATE TABLE dm(id INTEGER PRIMARY KEY AUTOINCREMENT, a TEXT NOT NULL, b TEXT NOT NULL, fr TEXT NOT NULL, rc TEXT NOT NULL,",
    " text TEXT, q TEXT, at INTEGER NOT NULL, CHECK(a < b), CHECK((fr = a AND rc = b) OR (fr = b AND rc = a)),",
    " CHECK((text IS NULL) <> (q IS NULL)), CHECK(text IS NULL OR length(text) <= 300)) STRICT;",
    "CREATE INDEX dm_pair ON dm(a, b, id);",
    "CREATE INDEX dm_rc ON dm(rc, at);",
    "CREATE INDEX dm_at ON dm(at);",
    "CREATE TABLE seen(uid TEXT NOT NULL, peer TEXT NOT NULL, last_read INTEGER NOT NULL, PRIMARY KEY(uid, peer)) STRICT, WITHOUT ROWID;",
  ].join(""),
];

const num = (v: unknown) => (typeof v === "bigint" ? Number(v) : typeof v === "number" ? v : Number(v) || 0);
const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));
const peer = (r: Record<string, unknown>): PeerRow => ({ uid: str(r.uid), key: str(r.pk), name: str(r.name), hidden: num(r.hidden_online) === 1, seen: num(r.seen), at: num(r.at) });
const dmRow = (r: Record<string, unknown>): DmRow => ({ id: num(r.id), from: str(r.fr), to: str(r.rc), text: r.text == null ? null : str(r.text), q: r.q == null ? null : str(r.q), at: num(r.at) });

/** PRAGMA + migration; trả phiên bản sau khi nâng */
export function migrateSqlite(db: SqlDb): number {
  db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON; PRAGMA journal_size_limit=16777216; PRAGMA busy_timeout=0;");
  let v = num(db.prepare("PRAGMA user_version").get()?.user_version);
  if (v > MIGRATIONS.length) throw new Error(`social.db phiên bản ${v} mới hơn mã (${MIGRATIONS.length}) — không mở`);
  while (v < MIGRATIONS.length) {
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec(MIGRATIONS[v]);
      // user_version không nhận tham số — v là số nguyên do mã đặt, không phải dữ liệu người dùng
      db.exec(`PRAGMA user_version=${v + 1}`);
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
    v++;
  }
  return v;
}

export class SqliteSocialStore implements SocialStore {
  readonly kind = "sqlite";
  private db: SqlDb;
  private s: Record<string, SqlStmt> = {};
  constructor(db: SqlDb) {
    this.db = db;
    migrateSqlite(db);
    const P = (k: string, sql: string) => void (this.s[k] = db.prepare(sql));
    const U = "u.uid AS uid, u.pk AS pk, u.name AS name, u.hidden_online AS hidden_online, u.seen AS seen";
    P("upUser", "INSERT INTO users(uid, pk, name, updated) VALUES(?, ?, ?, ?) ON CONFLICT(uid) DO UPDATE SET pk = excluded.pk, name = excluded.name, updated = excluded.updated");
    P("user", "SELECT uid, pk, name, hidden_online, seen FROM users WHERE uid = ?");
    P("userByKey", "SELECT uid, pk, name, hidden_online, seen FROM users WHERE pk = ?");
    P("hide", "UPDATE users SET hidden_online = ? WHERE uid = ?");
    P("seen", "UPDATE users SET seen = ? WHERE uid = ?");
    P("isFriend", "SELECT 1 AS x FROM friend WHERE a = ? AND b = ?");
    P("cntFriends", "SELECT (SELECT COUNT(*) FROM friend WHERE a = ?) + (SELECT COUNT(*) FROM friend WHERE b = ?) AS n");
    P("listFriends", `SELECT ${U}, f.since AS at FROM (SELECT b AS o, since FROM friend WHERE a = ? UNION ALL SELECT a AS o, since FROM friend WHERE b = ?) f JOIN users u ON u.uid = f.o ORDER BY f.since LIMIT ?`);
    P("addFriend", "INSERT INTO friend(a, b, since) VALUES(?, ?, ?) ON CONFLICT(a, b) DO NOTHING");
    P("delFriend", "DELETE FROM friend WHERE a = ? AND b = ?");
    P("addInv", "INSERT INTO invite(fr, rc, at) VALUES(?, ?, ?) ON CONFLICT(fr, rc) DO UPDATE SET at = excluded.at");
    P("hasInv", "SELECT 1 AS x FROM invite WHERE fr = ? AND rc = ?");
    P("delInv", "DELETE FROM invite WHERE fr = ? AND rc = ?");
    P("cntInvTo", "SELECT COUNT(*) AS n FROM invite WHERE rc = ?");
    P("cntInvFrom", "SELECT COUNT(*) AS n FROM invite WHERE fr = ?");
    P("invTo", `SELECT ${U}, i.at AS at FROM invite i JOIN users u ON u.uid = i.fr WHERE i.rc = ? ORDER BY i.at DESC LIMIT ?`);
    P("invFrom", `SELECT ${U}, i.at AS at FROM invite i JOIN users u ON u.uid = i.rc WHERE i.fr = ? ORDER BY i.at DESC LIMIT ?`);
    P("addBlock", "INSERT INTO block(a, b, at) VALUES(?, ?, ?) ON CONFLICT(a, b) DO NOTHING");
    P("delBlock", "DELETE FROM block WHERE a = ? AND b = ?");
    P("isBlocked", "SELECT 1 AS x FROM block WHERE (a = ? AND b = ?) OR (a = ? AND b = ?) LIMIT 1");
    P("cntBlocked", "SELECT COUNT(*) AS n FROM block WHERE a = ?");
    P("listBlocked", `SELECT ${U}, k.at AS at FROM block k JOIN users u ON u.uid = k.b WHERE k.a = ? ORDER BY k.at DESC LIMIT ?`);
    P("blockedBy", "SELECT a FROM block WHERE b = ? LIMIT ?");
    P("addDm", "INSERT INTO dm(a, b, fr, rc, text, q, at) VALUES(?, ?, ?, ?, ?, ?, ?)");
    P("trimDm", "DELETE FROM dm WHERE a = ? AND b = ? AND id <= (SELECT id FROM dm WHERE a = ? AND b = ? ORDER BY id DESC LIMIT 1 OFFSET ?)");
    P("dmHist", "SELECT id, fr, rc, text, q, at FROM dm WHERE a = ? AND b = ? AND id < ? ORDER BY id DESC LIMIT ?");
    P("dmGet", "SELECT id, fr, rc, text, q, at FROM dm WHERE id = ?");
    P("setRead", "INSERT INTO seen(uid, peer, last_read) VALUES(?, ?, ?) ON CONFLICT(uid, peer) DO UPDATE SET last_read = max(last_read, excluded.last_read)");
    P("unread", "SELECT d.fr AS fr, COUNT(*) AS n FROM dm d LEFT JOIN seen s ON s.uid = d.rc AND s.peer = d.fr WHERE d.rc = ? AND d.at > COALESCE(s.last_read, 0) GROUP BY d.fr LIMIT ?");
    P("pruneDm", "DELETE FROM dm WHERE id IN (SELECT id FROM dm WHERE at < ? ORDER BY at LIMIT ?)");
    P("pruneInv", "DELETE FROM invite WHERE (fr, rc) IN (SELECT fr, rc FROM invite WHERE at < ? ORDER BY at LIMIT ?)");
    P("pages", "SELECT (SELECT page_count FROM pragma_page_count()) * (SELECT page_size FROM pragma_page_size()) AS n");
  }
  /** chạy f trong một giao dịch ghi */
  private tx<T>(f: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const r = f();
      this.db.exec("COMMIT");
      return r;
    } catch (e) {
      try {
        this.db.exec("ROLLBACK");
      } catch {}
      throw e;
    }
  }
  private user0(r: Record<string, unknown> | undefined): SocialUser | null {
    return r ? { uid: str(r.uid), key: str(r.pk), name: str(r.name), hidden: num(r.hidden_online) === 1, seen: num(r.seen) } : null;
  }

  upsertUser(uid: string, key: string, name: string, now: number): void {
    this.s.upUser.run(uid, key, name, now);
  }
  user(uid: string): SocialUser | null {
    return this.user0(this.s.user.get(uid));
  }
  userByKey(key: string): SocialUser | null {
    return this.user0(this.s.userByKey.get(key));
  }
  setHidden(uid: string, on: boolean): void {
    this.s.hide.run(on ? 1 : 0, uid);
  }
  touchSeen(uid: string, now: number): void {
    this.s.seen.run(now, uid);
  }

  isFriend(a: string, b: string): boolean {
    const [x, y] = a < b ? [a, b] : [b, a];
    return !!this.s.isFriend.get(x, y);
  }
  countFriends(uid: string): number {
    return num(this.s.cntFriends.get(uid, uid)?.n);
  }
  listFriends(uid: string, limit: number): PeerRow[] {
    return this.s.listFriends.all(uid, uid, limit).map(peer);
  }
  removeFriend(a: string, b: string): boolean {
    const [x, y] = a < b ? [a, b] : [b, a];
    return num(this.s.delFriend.run(x, y).changes) > 0;
  }

  addInvite(from: string, to: string, now: number): void {
    this.s.addInv.run(from, to, now);
  }
  hasInvite(from: string, to: string): boolean {
    return !!this.s.hasInv.get(from, to);
  }
  removeInvite(from: string, to: string): boolean {
    return num(this.s.delInv.run(from, to).changes) > 0;
  }
  countInvitesTo(uid: string): number {
    return num(this.s.cntInvTo.get(uid)?.n);
  }
  countInvitesFrom(uid: string): number {
    return num(this.s.cntInvFrom.get(uid)?.n);
  }
  invitesTo(uid: string, limit: number): PeerRow[] {
    return this.s.invTo.all(uid, limit).map(peer);
  }
  invitesFrom(uid: string, limit: number): PeerRow[] {
    return this.s.invFrom.all(uid, limit).map(peer);
  }
  acceptInvite(from: string, to: string, now: number): boolean {
    return this.tx(() => {
      if (num(this.s.delInv.run(from, to).changes) === 0) return false;
      this.s.delInv.run(to, from);
      const [x, y] = from < to ? [from, to] : [to, from];
      this.s.addFriend.run(x, y, now);
      return true;
    });
  }

  block(a: string, b: string, now: number): void {
    this.tx(() => {
      const [x, y] = a < b ? [a, b] : [b, a];
      this.s.delFriend.run(x, y);
      this.s.delInv.run(a, b);
      this.s.delInv.run(b, a);
      this.s.addBlock.run(a, b, now);
    });
  }
  unblock(a: string, b: string): boolean {
    return num(this.s.delBlock.run(a, b).changes) > 0;
  }
  isBlocked(a: string, b: string): boolean {
    return !!this.s.isBlocked.get(a, b, b, a);
  }
  countBlocked(uid: string): number {
    return num(this.s.cntBlocked.get(uid)?.n);
  }
  listBlocked(uid: string, limit: number): PeerRow[] {
    return this.s.listBlocked.all(uid, limit).map(peer);
  }
  blockedBy(uid: string, limit: number): string[] {
    return this.s.blockedBy.all(uid, limit).map((r) => str(r.a));
  }

  appendDm(from: string, to: string, text: string | null, q: string | null, now: number, keep: number): DmRow {
    const [a, b] = from < to ? [from, to] : [to, from];
    return this.tx(() => {
      const r = this.s.addDm.run(a, b, from, to, text, q, now);
      this.s.trimDm.run(a, b, a, b, keep);
      return { id: num(r.lastInsertRowid), from, to, text, q, at: now };
    });
  }
  dmHistory(a: string, b: string, before: number, limit: number): DmRow[] {
    const [x, y] = a < b ? [a, b] : [b, a];
    return this.s.dmHist.all(x, y, before > 0 ? before : Number.MAX_SAFE_INTEGER, limit).map(dmRow);
  }
  dmGet(id: number): DmRow | null {
    const r = this.s.dmGet.get(id);
    return r ? dmRow(r) : null;
  }
  setRead(uid: string, peerUid: string, at: number): void {
    this.s.setRead.run(uid, peerUid, at);
  }
  unreadBy(uid: string, limit: number): Map<string, number> {
    const out = new Map<string, number>();
    for (const r of this.s.unread.all(uid, limit)) out.set(str(r.fr), num(r.n));
    return out;
  }

  prune(dmBefore: number, invBefore: number, batch: number): number {
    const n = num(this.s.pruneDm.run(dmBefore, batch).changes);
    return n + num(this.s.pruneInv.run(invBefore, Math.max(0, batch - n)).changes);
  }
  sizeBytes(): number {
    return num(this.s.pages.get()?.n);
  }
  checkpoint(): void {
    this.db.exec("PRAGMA wal_checkpoint(PASSIVE)");
  }
  close(): void {
    this.db.close();
  }
}
