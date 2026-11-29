/**
 * Tổ đội phía client (thuần — test ở tests/world/party.test.ts): đọc tin "party" của server (lọc rác), màu thành viên,
 * realm đi tới được, nhắc "Đi theo?" khi trưởng tổ qua cổng, đếm ngược lời mời. Luật tổ đội: lib/world/party.ts.
 */
import { PARTY } from "./party";

export interface PartyMate {
  id: string;
  name: string;
  /** realm / cảnh người đó đang ở ("" = chưa vào) */
  realm: string;
  /** khoá phòng (realm#kênh) — cùng realm khác kênh thì không thấy nhau */
  rk: string;
  /** đang kết nối */
  on: boolean;
  /** đang gục, chờ kéo dậy */
  down: boolean;
}
export interface PartyView {
  pid: string;
  seed: number;
  leader: string;
  members: PartyMate[];
}

/** màu thành viên theo thứ tự trong tổ (bảng tên dùng màu chung PARTY_TINT, mũi tên / chấm bản đồ dùng màu riêng) */
export const MATE_COLORS = ["#5eead4", "#fbbf24", "#f472b6", "#a78bfa"] as const;
export const PARTY_TINT = "#5eead4";
export const mateColor = (i: number) => MATE_COLORS[((i % MATE_COLORS.length) + MATE_COLORS.length) % MATE_COLORS.length];

/** cảnh "Đi tới bạn" / "Đi theo" được (Hầm Bổ đề vào bằng mã → không) */
export const TRAVEL_REALMS = ["hub", "valley", "expanse", "impossible", "siren", "babel", "paradox", "study", "torus", "bazaar", "coast", "archive", "factory"] as const;
export type TravelRealm = (typeof TRAVEL_REALMS)[number];
export const canTravel = (r: unknown): r is TravelRealm => typeof r === "string" && (TRAVEL_REALMS as readonly string[]).includes(r);
/** khoá i18n tên realm (Quảng trường dùng plazaName) */
export const realmKey = (r: string) => (r === "hub" ? "plazaName" : `${r}Name`);

const ID_RE = /^[A-Za-z0-9_-]{1,16}$/;
const REALM_RE = /^[a-z]{2,12}$/;

/** tin {t:"party", id, seed, leader, members} → PartyView (id null / rác → null = không ở tổ) */
export function parseParty(m: Record<string, unknown>): PartyView | null {
  if (typeof m.id !== "string" || !m.id || m.id.length > 24 || !Array.isArray(m.members)) return null;
  const members: PartyMate[] = [];
  for (const raw of m.members.slice(0, PARTY.MAX)) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    if (typeof r.id !== "string" || !ID_RE.test(r.id) || members.some((x) => x.id === r.id)) continue;
    members.push({
      id: r.id,
      name: typeof r.name === "string" ? Array.from(r.name).slice(0, 24).join("") : "",
      realm: typeof r.realm === "string" && REALM_RE.test(r.realm) ? r.realm : "",
      rk: typeof r.rk === "string" ? r.rk.slice(0, 40) : "",
      on: r.on !== false,
      down: r.down === true,
    });
  }
  if (members.length < 2) return null;
  const leader = typeof m.leader === "string" && members.some((x) => x.id === m.leader) ? m.leader : members[0].id;
  const seed = typeof m.seed === "number" && Number.isFinite(m.seed) ? m.seed >>> 0 : 0;
  return { pid: m.id, seed, leader, members };
}

/**
 * Trưởng tổ vừa qua cổng: trước đó cùng realm với mình, giờ sang realm khác (đi được) → trả realm để hỏi "Đi theo?".
 * Mình là trưởng tổ / đổi tổ / trưởng tổ khác người → null.
 */
export function followPrompt(prev: PartyView | null, next: PartyView | null, self: string, myRealm: string): TravelRealm | null {
  if (!prev || !next || prev.pid !== next.pid || next.leader === self || prev.leader !== next.leader) return null;
  const a = prev.members.find((x) => x.id === prev.leader);
  const b = next.members.find((x) => x.id === next.leader);
  if (!a || !b || !b.on || a.realm === b.realm || a.realm !== myRealm || b.realm === myRealm) return null;
  return canTravel(b.realm) ? b.realm : null;
}

/** phần còn lại của lời mời (1 → 0) */
export const inviteLeft = (at: number, now: number, ms: number = PARTY.INVITE_MS) => Math.max(0, Math.min(1, 1 - (now - at) / ms));

/** thành viên khác cùng phòng (thấy nhau qua ảnh chụp vị trí) */
export const sameRoomMates = (p: PartyView | null, self: string, myRk: string) => (p && myRk ? p.members.filter((m) => m.id !== self && m.rk === myRk && m.on) : []);

/**
 * Cùng realm với trưởng tổ nhưng khác kênh phòng (≤ 40 người / kênh) → thành viên (không phải trưởng tổ) vào lại để server
 * xếp chung kênh với trưởng tổ. Chỉ đi về phía trưởng tổ → hai người không đổi chỗ cho nhau mãi.
 */
export function needsRegroup(p: PartyView | null, self: string, myRealm: string, myRk: string): boolean {
  if (!p || !myRk || p.leader === self) return false;
  const l = p.members.find((m) => m.id === p.leader);
  return !!l && l.on && l.realm === myRealm && !!l.rk && l.rk !== myRk && l.rk.startsWith(`${myRealm}#`);
}
