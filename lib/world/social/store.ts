/**
 * Lớp lưu trữ bạn bè / lời mời / chặn / nhắn riêng / cài đặt ẩn online — MỌI truy cập dữ liệu đi qua interface SocialStore.
 *  • SqliteSocialStore (lib/world/social/sqlite.ts): bản chạy thật trên máy chủ realtime (node:sqlite, tệp ${DATA_DIR}/social.db).
 *  • MemorySocialStore (file này): bản trong RAM — test hợp đồng interface, và mẫu để viết bản khác (PostgresSocialStore: realtime/README.md).
 * Mọi hàm ĐỒNG BỘ (node:sqlite chạy đồng bộ trên vòng lặp sự kiện) → luôn có LIMIT, mọi truy vấn trúng chỉ mục.
 * uid là chuỗi mờ lấy từ vé đăng nhập đã ký; khoá bạn (key) = HMAC(uid) — duy nhất mỗi người.
 */

export interface SocialUser {
  uid: string;
  key: string;
  name: string;
  hidden: boolean;
  /** lần cuối online (ms) */
  seen: number;
}
export interface PeerRow {
  uid: string;
  key: string;
  name: string;
  hidden: boolean;
  seen: number;
  /** lúc kết bạn / lúc mời / lúc chặn */
  at: number;
}
export interface DmRow {
  id: number;
  from: string;
  to: string;
  text: string | null;
  q: string | null;
  at: number;
}

export interface SocialStore {
  readonly kind: string;
  /** thêm / cập nhật người dùng (tên, khoá) */
  upsertUser(uid: string, key: string, name: string, now: number): void;
  user(uid: string): SocialUser | null;
  userByKey(key: string): SocialUser | null;
  setHidden(uid: string, on: boolean): void;
  touchSeen(uid: string, now: number): void;

  isFriend(a: string, b: string): boolean;
  countFriends(uid: string): number;
  listFriends(uid: string, limit: number): PeerRow[];
  removeFriend(a: string, b: string): boolean;

  addInvite(from: string, to: string, now: number): void;
  hasInvite(from: string, to: string): boolean;
  removeInvite(from: string, to: string): boolean;
  countInvitesTo(uid: string): number;
  countInvitesFrom(uid: string): number;
  invitesTo(uid: string, limit: number): PeerRow[];
  invitesFrom(uid: string, limit: number): PeerRow[];
  /** xoá lời mời from → to (và chiều ngược lại nếu có) + thêm bạn — một giao dịch; false nếu không có lời mời from → to */
  acceptInvite(from: string, to: string, now: number): boolean;

  /** a chặn b: xoá tình bạn + lời mời hai chiều — một giao dịch */
  block(a: string, b: string, now: number): void;
  unblock(a: string, b: string): boolean;
  /** a đã chặn b, HOẶC b đã chặn a */
  isBlocked(a: string, b: string): boolean;
  countBlocked(uid: string): number;
  listBlocked(uid: string, limit: number): PeerRow[];
  /** uid những người chặn uid (để ẩn nhau ở "Đang online") */
  blockedBy(uid: string, limit: number): string[];

  /** thêm tin + cắt lịch sử cặp còn `keep` tin mới nhất */
  appendDm(from: string, to: string, text: string | null, q: string | null, now: number, keep: number): DmRow;
  /** tin giữa a và b, id < before (0 = mới nhất), mới nhất trước */
  dmHistory(a: string, b: string, before: number, limit: number): DmRow[];
  dmGet(id: number): DmRow | null;
  setRead(uid: string, peer: string, at: number): void;
  /** số tin chưa đọc theo người gửi */
  unreadBy(uid: string, limit: number): Map<string, number>;

  /** xoá tin cũ hơn dmBefore + lời mời cũ hơn invBefore, tối đa `batch` dòng mỗi lần — trả số dòng đã xoá */
  prune(dmBefore: number, invBefore: number, batch: number): number;
  /** kích thước dữ liệu (byte) */
  sizeBytes(): number;
  /** chốt WAL (SQLite) — bản khác: không làm gì */
  checkpoint(): void;
  close(): void;
}

const pairKey = (a: string, b: string) => (a < b ? `${a}\n${b}` : `${b}\n${a}`);

/** bản trong RAM — cùng hợp đồng với SqliteSocialStore (tests/world/socialStore.test.ts chạy chung một bộ test cho cả hai) */
export class MemorySocialStore implements SocialStore {
  readonly kind = "memory";
  private users = new Map<string, SocialUser>();
  private byKey = new Map<string, string>();
  private friends = new Map<string, number>();
  /** "from\nto" → at */
  private invites = new Map<string, number>();
  /** "a\nb" (a chặn b) → at */
  private blocks = new Map<string, number>();
  private dms: DmRow[] = [];
  private seq = 0;
  private reads = new Map<string, number>();

  upsertUser(uid: string, key: string, name: string, now: number): void {
    const u = this.users.get(uid);
    if (u) {
      if (u.key !== key) this.byKey.delete(u.key);
      u.key = key;
      u.name = name;
    } else this.users.set(uid, { uid, key, name, hidden: false, seen: 0 });
    void now;
    this.byKey.set(key, uid);
  }
  user(uid: string): SocialUser | null {
    const u = this.users.get(uid);
    return u ? { ...u } : null;
  }
  userByKey(key: string): SocialUser | null {
    const uid = this.byKey.get(key);
    return uid ? this.user(uid) : null;
  }
  setHidden(uid: string, on: boolean): void {
    const u = this.users.get(uid);
    if (u) u.hidden = on;
  }
  touchSeen(uid: string, now: number): void {
    const u = this.users.get(uid);
    if (u) u.seen = now;
  }
  private row(uid: string, at: number): PeerRow {
    const u = this.users.get(uid);
    return { uid, key: u?.key ?? "", name: u?.name ?? "", hidden: !!u?.hidden, seen: u?.seen ?? 0, at };
  }

  isFriend(a: string, b: string): boolean {
    return this.friends.has(pairKey(a, b));
  }
  countFriends(uid: string): number {
    let n = 0;
    for (const k of this.friends.keys()) if (k.split("\n").includes(uid)) n++;
    return n;
  }
  listFriends(uid: string, limit: number): PeerRow[] {
    const out: PeerRow[] = [];
    for (const [k, at] of this.friends) {
      const [a, b] = k.split("\n");
      if (a === uid || b === uid) out.push(this.row(a === uid ? b : a, at));
    }
    return out.sort((x, y) => x.at - y.at).slice(0, limit);
  }
  removeFriend(a: string, b: string): boolean {
    return this.friends.delete(pairKey(a, b));
  }

  addInvite(from: string, to: string, now: number): void {
    this.invites.set(`${from}\n${to}`, now);
  }
  hasInvite(from: string, to: string): boolean {
    return this.invites.has(`${from}\n${to}`);
  }
  removeInvite(from: string, to: string): boolean {
    return this.invites.delete(`${from}\n${to}`);
  }
  countInvitesTo(uid: string): number {
    let n = 0;
    for (const k of this.invites.keys()) if (k.split("\n")[1] === uid) n++;
    return n;
  }
  countInvitesFrom(uid: string): number {
    let n = 0;
    for (const k of this.invites.keys()) if (k.split("\n")[0] === uid) n++;
    return n;
  }
  invitesTo(uid: string, limit: number): PeerRow[] {
    const out: PeerRow[] = [];
    for (const [k, at] of this.invites) {
      const [f, t] = k.split("\n");
      if (t === uid) out.push(this.row(f, at));
    }
    return out.sort((x, y) => y.at - x.at).slice(0, limit);
  }
  invitesFrom(uid: string, limit: number): PeerRow[] {
    const out: PeerRow[] = [];
    for (const [k, at] of this.invites) {
      const [f, t] = k.split("\n");
      if (f === uid) out.push(this.row(t, at));
    }
    return out.sort((x, y) => y.at - x.at).slice(0, limit);
  }
  acceptInvite(from: string, to: string, now: number): boolean {
    if (!this.invites.delete(`${from}\n${to}`)) return false;
    this.invites.delete(`${to}\n${from}`);
    if (!this.friends.has(pairKey(from, to))) this.friends.set(pairKey(from, to), now);
    return true;
  }

  block(a: string, b: string, now: number): void {
    this.friends.delete(pairKey(a, b));
    this.invites.delete(`${a}\n${b}`);
    this.invites.delete(`${b}\n${a}`);
    if (!this.blocks.has(`${a}\n${b}`)) this.blocks.set(`${a}\n${b}`, now);
  }
  unblock(a: string, b: string): boolean {
    return this.blocks.delete(`${a}\n${b}`);
  }
  isBlocked(a: string, b: string): boolean {
    return this.blocks.has(`${a}\n${b}`) || this.blocks.has(`${b}\n${a}`);
  }
  countBlocked(uid: string): number {
    let n = 0;
    for (const k of this.blocks.keys()) if (k.split("\n")[0] === uid) n++;
    return n;
  }
  listBlocked(uid: string, limit: number): PeerRow[] {
    const out: PeerRow[] = [];
    for (const [k, at] of this.blocks) {
      const [a, b] = k.split("\n");
      if (a === uid) out.push(this.row(b, at));
    }
    return out.sort((x, y) => y.at - x.at).slice(0, limit);
  }
  blockedBy(uid: string, limit: number): string[] {
    const out: string[] = [];
    for (const k of this.blocks.keys()) {
      const [a, b] = k.split("\n");
      if (b === uid) out.push(a);
    }
    return out.slice(0, limit);
  }

  appendDm(from: string, to: string, text: string | null, q: string | null, now: number, keep: number): DmRow {
    const r: DmRow = { id: ++this.seq, from, to, text, q, at: now };
    this.dms.push(r);
    const k = pairKey(from, to);
    const mine = this.dms.filter((d) => pairKey(d.from, d.to) === k);
    if (mine.length > keep) {
      const drop = new Set(mine.slice(0, mine.length - keep));
      this.dms = this.dms.filter((d) => !drop.has(d));
    }
    return { ...r };
  }
  dmHistory(a: string, b: string, before: number, limit: number): DmRow[] {
    const k = pairKey(a, b);
    return this.dms
      .filter((d) => pairKey(d.from, d.to) === k && (!before || d.id < before))
      .sort((x, y) => y.id - x.id)
      .slice(0, limit)
      .map((d) => ({ ...d }));
  }
  dmGet(id: number): DmRow | null {
    const d = this.dms.find((x) => x.id === id);
    return d ? { ...d } : null;
  }
  setRead(uid: string, peer: string, at: number): void {
    const k = `${uid}\n${peer}`;
    this.reads.set(k, Math.max(this.reads.get(k) ?? 0, at));
  }
  unreadBy(uid: string, limit: number): Map<string, number> {
    const out = new Map<string, number>();
    for (const d of this.dms) {
      if (d.to !== uid || d.at <= (this.reads.get(`${uid}\n${d.from}`) ?? 0)) continue;
      if (!out.has(d.from) && out.size >= limit) continue;
      out.set(d.from, (out.get(d.from) ?? 0) + 1);
    }
    return out;
  }

  prune(dmBefore: number, invBefore: number, batch: number): number {
    let n = 0;
    const keep: DmRow[] = [];
    for (const d of this.dms) {
      if (d.at < dmBefore && n < batch) n++;
      else keep.push(d);
    }
    this.dms = keep;
    for (const [k, at] of [...this.invites])
      if (at < invBefore && n < batch) {
        this.invites.delete(k);
        n++;
      }
    return n;
  }
  sizeBytes(): number {
    let n = 0;
    for (const d of this.dms) n += 64 + (d.text?.length ?? 0) * 2;
    return n + this.users.size * 128;
  }
  checkpoint(): void {}
  close(): void {}
}
