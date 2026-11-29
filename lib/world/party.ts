/**
 * Tổ đội (coop-chat § 2) — LUẬT DÙNG CHUNG client / server (thuần, KHÔNG import gì). realtime/party.mjs được SINH từ file này
 * (scripts/gen-realtime.mjs) → server và test dùng cùng một mã (đối chiếu: tests/world/party.test.ts).
 *
 *  • Mời / nhận / từ chối / rời / mời ra (chỉ trưởng tổ), tối đa 4 người; tổ còn 1 người thì giải tán.
 *  • Trưởng tổ rời / mất kết nối → người vào sớm nhất còn trực tuyến làm trưởng.
 *  • Lời mời hết hạn sau 30 s; mỗi người nhận ≤ 3 lời mời đang chờ, gửi ≤ 4; mời lại cùng một người cách ≥ 10 s.
 *  • Mất kết nối: giữ chỗ 30 s (kết nối lại cùng tài khoản → nhận lại chỗ, id kết nối mới); quá hạn thì rời tổ.
 *  • Hạt giống bản sao của tổ: partySeed(pid) = FNV-1a 32 bit (giai đoạn 3: bố cục Thư khố chung theo tổ).
 *  • Kéo bạn dậy: reviveOk — cùng tổ, cùng phòng, cùng khu, ≤ 3 m, bạn đang gục.
 * Id ở đây là id KẾT NỐI (ws.id, cũng là id trong ảnh chụp vị trí); uid chỉ dùng để nhận lại chỗ khi kết nối lại.
 */

export const PARTY = {
  /** số người tối đa một tổ */
  MAX: 4,
  /** lời mời sống 30 s */
  INVITE_MS: 30000,
  /** mỗi người nhận tối đa 3 lời mời đang chờ */
  MAX_INBOX: 3,
  /** mỗi người gửi tối đa 4 lời mời đang chờ */
  MAX_OUT: 4,
  /** mời lại cùng một người: cách ≥ 10 s */
  REINVITE_MS: 10000,
  /** mất kết nối: giữ chỗ 30 s */
  GRACE_MS: 30000,
  /** thao tác tổ đội: 3 / giây, dồn 6 */
  OP_RATE: 3,
  OP_BURST: 6,
  /** gục khi có bạn cùng tổ ở gần: chờ được kéo dậy tối đa 10 s (không ai kéo → tự hồi như cũ) */
  DOWN_MS: 10000,
  /** giữ F 2 s để kéo bạn dậy */
  REVIVE_MS: 2000,
  /** khoảng cách kéo dậy (m) — server nới thêm vì vị trí trễ ~100 ms */
  REVIVE_R: 2.5,
  REVIVE_R_SERVER: 4,
} as const;

export const PARTY_OPS = ["invite", "accept", "decline", "leave", "kick", "down", "up", "revive"] as const;
export type PartyOp = (typeof PARTY_OPS)[number];
/** thao tác cần id người kia */
const NEEDS_ID: readonly string[] = ["invite", "accept", "decline", "kick", "revive"];
/** id kết nối (server: randomUUID().slice(0, 8)) */
const PARTY_ID_RE = /^[A-Za-z0-9_-]{1,16}$/;

export type PartyWhy = "self" | "already" | "taken" | "full" | "wait" | "busy" | "many" | "expired" | "gone" | "notleader" | "notmember" | "rate";

export interface PartyMember {
  id: string;
  uid: string;
  joinedAt: number;
  /** 0 = đang kết nối; > 0 = mất kết nối, hết chỗ lúc này */
  off: number;
}
export interface Party {
  pid: string;
  leader: string;
  members: PartyMember[];
}
export interface PartyInvite {
  from: string;
  to: string;
  at: number;
  exp: number;
}
export interface PartyBook {
  parties: Map<string, Party>;
  /** id kết nối → pid */
  of: Map<string, string>;
  invites: PartyInvite[];
  /** "from>to" → lúc mời gần nhất (chống mời dồn) */
  sent: Map<string, number>;
}
/** kết quả: touched = tổ cần phát lại trạng thái; dropped = id bị ra khỏi tổ (gửi "party" rỗng) */
export type PartyRes = { ok: true; touched: string[]; dropped: string[] } | { ok: false; why: PartyWhy };

export const newPartyBook = (): PartyBook => ({ parties: new Map(), of: new Map(), invites: [], sent: new Map() });

/** kiểm thông điệp {t:"party", op, id} từ client — rác → null */
export function validPartyMsg(m: unknown): { op: PartyOp; id: string } | null {
  if (!m || typeof m !== "object") return null;
  const o = m as { op?: unknown; id?: unknown };
  if (typeof o.op !== "string" || !(PARTY_OPS as readonly string[]).includes(o.op)) return null;
  const op = o.op as PartyOp;
  if (NEEDS_ID.includes(op)) {
    if (typeof o.id !== "string" || !PARTY_ID_RE.test(o.id)) return null;
    return { op, id: o.id };
  }
  return { op, id: "" };
}

/** hạt giống bản sao theo tổ: FNV-1a 32 bit của pid (số nguyên không dấu) */
export function partySeed(pid: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < pid.length; i++) {
    h ^= pid.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function partyOf(book: PartyBook, id: string): Party | null {
  const pid = book.of.get(id);
  return pid ? (book.parties.get(pid) ?? null) : null;
}

/** lời mời còn hạn from → to */
export function findInvite(book: PartyBook, from: string, to: string, now: number): PartyInvite | null {
  return book.invites.find((v) => v.from === from && v.to === to && v.exp > now) ?? null;
}

/** trưởng tổ mới: người vào sớm nhất còn kết nối (không còn ai kết nối → người vào sớm nhất) */
export function nextLeader(members: readonly PartyMember[], except: string): string {
  const rest = members.filter((m) => m.id !== except);
  const on = rest.filter((m) => !m.off);
  const pool = on.length ? on : rest;
  let best: PartyMember | null = null;
  for (const m of pool) if (!best || m.joinedAt < best.joinedAt) best = m;
  return best ? best.id : "";
}

const fail = (why: PartyWhy): PartyRes => ({ ok: false, why });

/** gửi lời mời (server đã kiểm người nhận đang kết nối) */
export function partyInvite(book: PartyBook, from: string, to: string, now: number): PartyRes {
  if (from === to) return fail("self");
  const mine = partyOf(book, from);
  const theirs = partyOf(book, to);
  if (mine && theirs === mine) return fail("already");
  if (theirs) return fail("taken");
  if (mine && mine.members.length >= PARTY.MAX) return fail("full");
  const key = `${from}>${to}`;
  const last = book.sent.get(key);
  if (last != null && now - last < PARTY.REINVITE_MS) return fail("wait");
  book.invites = book.invites.filter((v) => v.exp > now && !(v.from === from && v.to === to));
  if (book.invites.filter((v) => v.to === to).length >= PARTY.MAX_INBOX) return fail("busy");
  if (book.invites.filter((v) => v.from === from).length >= PARTY.MAX_OUT) return fail("many");
  book.invites.push({ from, to, at: now, exp: now + PARTY.INVITE_MS });
  book.sent.set(key, now);
  if (book.sent.size > 2000) for (const [k, t] of book.sent) if (now - t >= PARTY.REINVITE_MS) book.sent.delete(k);
  return { ok: true, touched: [], dropped: [] };
}

/** từ chối lời mời from → to */
export function partyDecline(book: PartyBook, to: string, from: string, now: number): PartyRes {
  const v = findInvite(book, from, to, now);
  book.invites = book.invites.filter((x) => !(x.from === from && x.to === to));
  return v ? { ok: true, touched: [], dropped: [] } : fail("expired");
}

/**
 * nhận lời mời của `from`: vào tổ hiện tại của người mời (chưa có tổ → lập tổ mới, người mời làm trưởng). Đang ở tổ khác →
 * rời tổ đó trước. newPid() chỉ gọi khi lập tổ mới; uidOf(id) = uid của kết nối.
 */
export function partyAccept(book: PartyBook, to: string, from: string, now: number, newPid: () => string, uidOf: (id: string) => string): PartyRes {
  const v = findInvite(book, from, to, now);
  if (!v) return fail("expired");
  const target = partyOf(book, from);
  const old = partyOf(book, to);
  if (target && old === target) {
    book.invites = book.invites.filter((x) => x !== v);
    return fail("already");
  }
  if (target && target.members.length >= PARTY.MAX) return fail("full");
  if (target && target.members.some((m) => m.id === from && m.off)) return fail("gone");
  book.invites = book.invites.filter((x) => x !== v && x.to !== to);
  const touched: string[] = [];
  const dropped: string[] = [];
  if (old) {
    const r = removeMember(book, old, to);
    touched.push(...r.touched);
    dropped.push(...r.dropped.filter((d) => d !== to));
  }
  let p = target;
  if (!p) {
    const pid = newPid();
    p = { pid, leader: from, members: [{ id: from, uid: uidOf(from), joinedAt: now - 1, off: 0 }] };
    book.parties.set(pid, p);
    book.of.set(from, pid);
  }
  p.members.push({ id: to, uid: uidOf(to), joinedAt: now, off: 0 });
  book.of.set(to, p.pid);
  touched.push(p.pid);
  return { ok: true, touched: uniq(touched), dropped };
}

/** rời tổ */
export function partyLeave(book: PartyBook, id: string): PartyRes {
  const p = partyOf(book, id);
  if (!p) return fail("notmember");
  return removeMember(book, p, id);
}

/** trưởng tổ mời một người ra khỏi tổ */
export function partyKick(book: PartyBook, by: string, target: string): PartyRes {
  const p = partyOf(book, by);
  if (!p) return fail("notmember");
  if (p.leader !== by) return fail("notleader");
  if (by === target) return fail("self");
  if (!p.members.some((m) => m.id === target)) return fail("notmember");
  return removeMember(book, p, target);
}

/** mất kết nối: giữ chỗ GRACE_MS, chuyển trưởng tổ nếu cần, huỷ lời mời đi / đến */
export function partyDrop(book: PartyBook, id: string, now: number): PartyRes {
  book.invites = book.invites.filter((v) => v.from !== id && v.to !== id);
  const p = partyOf(book, id);
  if (!p) return { ok: true, touched: [], dropped: [] };
  const m = p.members.find((x) => x.id === id);
  if (m) m.off = now + PARTY.GRACE_MS;
  if (p.leader === id) {
    const nl = nextLeader(p.members, id);
    if (nl && p.members.some((x) => x.id === nl && !x.off)) p.leader = nl;
  }
  return { ok: true, touched: [p.pid], dropped: [] };
}

/** kết nối lại cùng tài khoản trong thời gian giữ chỗ → nhận lại chỗ với id kết nối mới (pid hoặc null) */
export function partyRebind(book: PartyBook, uid: string, newId: string, now: number): string | null {
  if (!uid || book.of.has(newId)) return null;
  for (const p of book.parties.values()) {
    const m = p.members.find((x) => x.uid === uid && x.off > now);
    if (!m) continue;
    book.of.delete(m.id);
    if (p.leader === m.id) p.leader = newId;
    m.id = newId;
    m.off = 0;
    book.of.set(newId, p.pid);
    // trưởng tổ đang là người mất kết nối khác → người vừa về làm trưởng
    if (p.members.some((x) => x.id === p.leader && x.off)) p.leader = newId;
    return p.pid;
  }
  return null;
}

/** dọn: lời mời hết hạn, người mất kết nối quá hạn giữ chỗ */
export function partySweep(book: PartyBook, now: number): { touched: string[]; dropped: string[] } {
  book.invites = book.invites.filter((v) => v.exp > now);
  const touched: string[] = [];
  const dropped: string[] = [];
  for (const p of [...book.parties.values()]) {
    for (const m of [...p.members]) {
      if (!m.off || m.off > now || !book.parties.has(p.pid)) continue;
      const r = removeMember(book, p, m.id);
      touched.push(...r.touched);
      dropped.push(...r.dropped);
    }
  }
  return { touched: uniq(touched).filter((pid) => book.parties.has(pid)), dropped: uniq(dropped) };
}

function removeMember(book: PartyBook, p: Party, id: string): { ok: true; touched: string[]; dropped: string[] } {
  p.members = p.members.filter((m) => m.id !== id);
  book.of.delete(id);
  const dropped = [id];
  if (p.members.length < 2) {
    for (const m of p.members) {
      book.of.delete(m.id);
      dropped.push(m.id);
    }
    book.parties.delete(p.pid);
    return { ok: true, touched: [], dropped };
  }
  if (p.leader === id) p.leader = nextLeader(p.members, id);
  return { ok: true, touched: [p.pid], dropped };
}

function uniq(a: string[]): string[] {
  return [...new Set(a)];
}

/** kéo bạn dậy hợp lệ? (server: vị trí từ ảnh chụp; client: hiện nút giữ khi đứng gần) */
export function reviveOk(o: { sameParty: boolean; sameRoom: boolean; sameZone: boolean; dist: number; downUntil: number; now: number; r?: number }): boolean {
  return o.sameParty && o.sameRoom && o.sameZone && o.downUntil > o.now && Number.isFinite(o.dist) && o.dist <= (o.r ?? PARTY.REVIVE_R_SERVER);
}

/** giới hạn thao tác tổ đội (thùng token) */
export function partyTake(b: { tokens: number; at: number }, now: number): boolean {
  b.tokens = Math.min(PARTY.OP_BURST, b.tokens + ((now - b.at) / 1000) * PARTY.OP_RATE);
  b.at = now;
  if (b.tokens < 1) return false;
  b.tokens -= 1;
  return true;
}
