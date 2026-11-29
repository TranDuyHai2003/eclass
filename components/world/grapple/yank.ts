"use client";
/**
 * Kéo bạn cùng tổ bằng tơ nhện (docs/ai-reviews/face-grapple/PLAN.md § B "Co-op"; luật chung lib/world/coopNet.ts):
 *  • Người kéo: ngắm vào bạn cùng tổ (cùng phòng, cùng khu, ≤ 30 m, không bị che) → giữ V / nút → rope.ts gửi `yank {id}`.
 *    Bạn cùng tổ ở đây = điểm bám đặc biệt (mateTargets) — người lạ không bao giờ là điểm bám.
 *  • Server kiểm (cùng tổ, tầm, cho phép, hồi chiêu) rồi báo người bị kéo `yanked {by, name, x, y, z}`.
 *  • Người bị kéo: tự áp chuyển động êm tới cạnh người kéo (yankDrive — Player gọi mỗi khung), giảm chuyển động → nảy thấp;
 *    đi / nhảy sau 0,2 s đầu = thoát; không sát thương. Tắt "Cho bạn cùng tổ kéo em" (Cài đặt › Xã hội) → server từ chối.
 * Không import rope.ts (rope.ts import file này): rope.ts đăng ký điều kiện "đang rảnh" và bộ nhận kết quả qua YANK.
 */
import * as THREE from "three";
import { netFeature, netPeers, netRoom, netSelf, netYankPref, netZone, samplePeerPos, setNetYank } from "../net";
import { useParty } from "../party/party";
import { usePrefs } from "../ui/prefs";
import { useWorld } from "../store";
import { motion } from "../combat/combat";
import { fxReducedMotion } from "../fx/fxClock";
import { buzz } from "../fx/feelFx";
import { qolToast } from "../ui/Qol";
import { sfx } from "@/lib/world/sfx";
import { VIB } from "@/lib/world/feel";
import { COOP, newYank, yankAt, yankCancel, yankPlan, type YankWhy } from "@/lib/world/coopNet";
import { sameZone } from "@/lib/world/zoneId";
import { fillKeys } from "@/lib/world/prefs";

const vi = () => useWorld.getState().lang === "vi";
const T = (v: string, e: string) => (vi() ? v : e);
const nameOf = (v: unknown) => (typeof v === "string" ? Array.from(v).slice(0, 24).join("") : "") || T("Bạn", "Friend");

/** cầu nối với rope.ts: điều kiện bị kéo được (dây rảnh, không mở bảng / bơi / gục), kết quả yêu cầu kéo của mình */
export const YANK = {
  guard: (() => true) as () => boolean,
  onRes: null as null | ((ok: boolean, id: string, why: string) => void),
};

// ───────────── Bạn cùng tổ làm điểm ngắm ─────────────
const MAX_MATES = 3;
/** ngực các bạn cùng tổ ngắm được: [x, y, z]… + id tương ứng */
export const MATES = { pts: new Float32Array(MAX_MATES * 3), ids: [] as string[], count: 0 };
const TMP = { x: 0, y: 0, z: 0, zone: "" };
const CHEST = 1.1;

/** kéo bạn khả dụng (server có "yank" + "party") */
export const yankAvailable = () => netFeature("yank") && netFeature("party");

/** cập nhật MATES: bạn cùng tổ cùng phòng, cùng khu, đang kết nối, không gục; trả số lượng */
export function mateTargets(): number {
  MATES.count = 0;
  MATES.ids.length = 0;
  if (!yankAvailable()) return 0;
  const v = useParty.getState().view;
  const self = netSelf();
  const rk = netRoom();
  if (!v || !self || !rk) return 0;
  const now = performance.now();
  const myZone = netZone();
  for (const m of v.members) {
    if (MATES.count >= MAX_MATES) break;
    if (m.id === self || !m.on || m.down || m.rk !== rk) continue;
    const p = netPeers().get(m.id);
    if (!p || !samplePeerPos(p, now, TMP) || !sameZone(myZone, TMP.zone)) continue;
    const i = MATES.count++;
    MATES.pts[i * 3] = TMP.x;
    MATES.pts[i * 3 + 1] = TMP.y + CHEST;
    MATES.pts[i * 3 + 2] = TMP.z;
    MATES.ids.push(m.id);
  }
  return MATES.count;
}

/** vị trí ngực hiện tại (nội suy) của bạn cùng tổ; false = không còn thấy */
export function matePos(id: string, out: THREE.Vector3): boolean {
  const p = netPeers().get(id);
  if (!p || !samplePeerPos(p, performance.now(), TMP) || !sameZone(netZone(), TMP.zone)) return false;
  out.set(TMP.x, TMP.y + CHEST, TMP.z);
  return true;
}
export const mateName = (id: string) => netPeers().get(id)?.name || useParty.getState().view?.members.find((m) => m.id === id)?.name || T("bạn", "friend");

// ───────────── Bị kéo ─────────────
const Y = { on: false, t: 0, plan: newYank(), by: "", pressAt: 0 };
const P = { x: 0, y: 0, z: 0 };
const FROM = { x: 0, y: 0, z: 0 };
const TO = { x: 0, y: 0, z: 0 };
/** đang bị kéo (Player / HUD đọc) */
export const yanking = () => Y.on;

const WHY: Partial<Record<YankWhy, [string, string]>> = {
  party: ["Chỉ kéo được bạn cùng tổ", "You can only pull party mates"],
  room: ["Bạn ấy không ở cùng chỗ với em", "They're not here with you"],
  off: ["Bạn ấy đã tắt cho kéo", "They turned off pulling"],
  down: ["Bạn ấy đang gục — giữ {key:interact} để kéo dậy", "They're down — hold {key:interact} to revive"],
  far: ["Bạn ấy ở xa quá", "Too far away"],
  cd: ["Tơ đang hồi — chờ chút nhé", "Web line recharging — wait a bit"],
  busy: ["Bạn ấy vừa bị kéo — chờ chút nhé", "They were just pulled — wait a bit"],
  rate: ["Chậm lại chút nhé", "Slow down a little"],
};

function onMsg(m: { t: string; [k: string]: unknown }) {
  if (m.t === "yankRes") {
    const id = typeof m.id === "string" ? m.id.slice(0, 16) : "";
    const ok = m.ok === true;
    const why = typeof m.why === "string" ? m.why : "";
    YANK.onRes?.(ok, id, why);
    if (!ok) {
      const w = WHY[why as YankWhy];
      if (w) qolToast(fillKeys(vi() ? w[0] : w[1]));
    }
    return;
  }
  if (m.t === "yanked") {
    const x = Number(m.x);
    const y = Number(m.y);
    const z = Number(m.z);
    if (![x, y, z].every(Number.isFinite) || !usePrefs.getState().yankMe || !YANK.guard()) return;
    const w = useWorld.getState();
    FROM.x = w.player.x;
    FROM.y = w.player.y;
    FROM.z = w.player.z;
    TO.x = x;
    TO.y = y;
    TO.z = z;
    if (!yankPlan(FROM, TO, fxReducedMotion(), Y.plan)) return;
    Y.on = true;
    Y.t = 0;
    Y.by = typeof m.by === "string" ? m.by.slice(0, 16) : "";
    Y.pressAt = motion.jumpPressAt;
    motion.gliding = false;
    qolToast(T(`${nameOf(m.name)} đang kéo em — đi hoặc nhảy để thoát`, `${nameOf(m.name)} is pulling you — move or jump to break free`));
    sfx.chatIn();
    buzz(VIB.ui);
  }
}
setNetYank(onMsg, () => usePrefs.getState().yankMe);
// đổi "Cho bạn cùng tổ kéo em" → báo server ngay (server kiểm khi có yêu cầu kéo)
if (typeof window !== "undefined") {
  usePrefs.subscribe((s, prev) => {
    if (s.yankMe !== prev.yankMe) {
      netYankPref(s.yankMe);
      if (!s.yankMe) yankStop();
    }
  });
}

export function yankStop() {
  Y.on = false;
}

/**
 * Player gọi mỗi khung (sau tơ nhện của mình). true = đang bị kéo, vị trí khung này đã đặt (Player bỏ qua đi / rơi).
 * Thoát: đi / nhảy (sau ân hạn), mở bảng / bơi / gục / tự bắn dây (guard), va vật cản giữa đường.
 */
export function yankDrive(
  dt: number,
  s: { player: THREE.Vector3; playerYaw: number; input: { x: number; y: number } },
  blk: ((x: number, z: number, y: number) => boolean) | undefined,
  ground: ((x: number, z: number, y?: number) => number) | undefined,
): boolean {
  if (!Y.on) return false;
  Y.t += dt;
  const p = s.player;
  const mag = Math.hypot(s.input.x, s.input.y);
  if (yankCancel(Y.t, mag, motion.jumpPressAt > Y.pressAt) || !YANK.guard()) {
    // thoát: giữ một chút đà rơi (nhảy giữa đường → tàu lượn như thường)
    Y.on = false;
    return false;
  }
  const u = yankAt(Y.plan, Y.t, P);
  const g = ground ? ground(P.x, P.z, P.y + 1) : -Infinity;
  if (P.y < g) P.y = g;
  if (u < 0.9 && blk && blk(P.x, P.z, P.y)) {
    Y.on = false;
    motion.vy = 0;
    return false;
  }
  const vy = (P.y - p.y) / Math.max(1e-3, dt);
  const vx = P.x - p.x;
  const vz = P.z - p.z;
  p.set(P.x, P.y, P.z);
  motion.vy = Math.max(-12, Math.min(12, vy));
  motion.grounded = false;
  motion.gliding = false;
  // quay theo hướng bị kéo
  if (vx * vx + vz * vz > 1e-6) {
    let d = Math.atan2(vx, vz) - s.playerYaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    s.playerYaw += d * Math.min(1, dt * 8);
  }
  if (u >= 1) {
    Y.on = false;
    motion.vy = 0;
    sfx.step();
  }
  return true;
}

// DEV: script kiểm thử trình duyệt
if (typeof window !== "undefined" && process.env.NODE_ENV !== "production") (window as unknown as { __yank: unknown }).__yank = { Y, MATES, mateTargets, onMsg };
