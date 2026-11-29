"use client";
/**
 * Nhà máy CO-OP phía client (docs/ai-reviews/factory-map/PLAN.md "Giai đoạn 1 — co-op, lưu, blueprint").
 *
 *  • Phòng authoritative trên máy chủ realtime (feature "factory"); máy chủ chạy lõi 20 tick/s. Worker của client chuyển sang chế độ
 *    BẢN SAO tất định (`replica` trong lib/world/factory/host.ts): nạp ảnh chụp máy chủ, áp đúng các lệnh máy chủ đã chốt ở đúng tick,
 *    không chạy vượt mốc máy chủ → cảnh vẽ đúng trạng thái đã xác nhận (không dự đoán mô phỏng).
 *  • Ý định của CHÍNH mình chỉ hiện dạng BÓNG MA (màu ghế) cho tới khi có biên nhận (CoopLayer.tsx vẽ `coopLive.pend`).
 *  • Lệch: so kết quả lệnh + digest 64 bit mỗi 2 s → khác thì xin ảnh chụp mới ("fr"); lệnh tới muộn → cũng vậy.
 *  • Rớt mạng: giữ hình trạng thái cuối; nối lại → vào lại cùng phòng bằng mã ghế + epoch + tick cuối (máy chủ gửi các tick đã lỡ
 *    hoặc ảnh chụp), gửi lại ý định chưa có biên nhận (cùng cs → máy chủ trả đúng biên nhận cũ, không áp hai lần).
 *  • Không có chữ tự do: chỉ mã phòng 4 ký tự / tổ đội; tên hiển thị là tên đã lọc của thế giới.
 * Không import factoryState (tránh vòng): factoryState đăng ký `coopHooks`.
 */
import { create } from "zustand";
import { DX, DY } from "@/lib/world/factory/defs";
import type { Command } from "@/lib/world/factory/sim";
import type { FromHost, ToHost } from "@/lib/world/factory/host";
import { unb64url } from "@/lib/world/factory/canon";
import { decodeBlueprint, rotateBlueprint } from "@/lib/world/factory/blueprint";
import { netFactory, netFactoryBytes, netFeature, netStatus, setNetFactory } from "../net";
import { useWorld } from "../store";

/** màu theo ghế (0–5) */
export const COOP_COLORS = ["#ff8a5c", "#4fb3ff", "#6fdc8c", "#ffd166", "#c792ea", "#ff8fc7"];

export type CoopStatus = "off" | "joining" | "on" | "reconnecting";
export interface CoopMember {
  slot: number;
  name: string;
  on: boolean;
}
interface CoopStore {
  status: CoopStatus;
  code: string;
  slot: number;
  members: CoopMember[];
  /** lần phát hiện lệch đã tự sửa (ảnh chụp lại) */
  desync: number;
  /** ms từ lúc gửi ý định tới biên nhận (trung bình trượt) */
  rtt: number;
  /** byte / s nhận + gửi (1 s gần nhất) */
  rxBps: number;
  txBps: number;
  /** tick máy chủ / tick bản sao (độ trễ hiển thị) */
  lag: number;
  err: string | null;
}
export const useCoop = create<CoopStore>(() => ({ status: "off", code: "", slot: -1, members: [], desync: 0, rtt: 0, rxBps: 0, txBps: 0, lag: 0, err: null }));

export interface PendCell {
  x: number;
  y: number;
  rm: boolean;
}
interface Pend {
  msg: { t: "fc"; cs: number; b: number; c: unknown; u?: 1 };
  cells: PendCell[];
  at: number;
}
/** dữ liệu tần số cao (đọc trong useFrame) */
export const coopLive = {
  key: "",
  level: "",
  code: "",
  rk: "",
  epoch: 0,
  /** tick máy chủ đã chốt mới nhất đã nhận */
  T: 0,
  rev: 0,
  slot: -1,
  cs: 0,
  pend: new Map<number, Pend>(),
  /** con trỏ bạn cùng phòng: ghế → ô */
  cursors: new Map<number, { x: number; y: number }>(),
  /** ô → ghế người đặt (từ các bản ghi đã nhận — viền màu) */
  owner: new Map<number, number>(),
  /** kết quả máy chủ theo tick (so với bản sao) */
  serverRes: new Map<number, boolean[]>(),
  rejoining: false,
};

export interface CoopHooks {
  link(): { send(m: ToHost): void } | null;
  level(): string;
  W(): number;
  /** biên nhận ý định của mình (ok = lõi áp được, n = số thao tác) */
  onAck(cs: number, ok: boolean, n: number, rev: number, err?: string): void;
  onGrade(m: { id: number; mode?: string; out?: unknown; err?: string; ms?: number }): void;
  /** vào phòng lần đầu (dựng lại giao diện cho chế độ co-op) */
  onJoined(level: string): void;
  /** rời phòng / mất phòng → trở về chơi một mình */
  onLeft(why: string): void;
  toast(vi: string, en: string, kind?: "warn" | "info"): void;
}
let hooks: CoopHooks | null = null;
export function setCoopHooks(h: CoopHooks | null) {
  hooks = h;
}

export const coopOn = () => useCoop.getState().status !== "off";
export const coopCaps = () => netFeature("factory");

/** các ô một lệnh chạm (bóng ma chờ biên nhận) */
export function cellsOfCmd(c: Command, out: PendCell[] = []): PendCell[] {
  if (c.k === "batch") {
    for (const x of c.cmds) cellsOfCmd(x, out);
    return out;
  }
  if (c.k === "pair") {
    out.push({ x: c.x, y: c.y, rm: false }, { x: c.x + DX[c.dir] * c.len, y: c.y + DY[c.dir] * c.len, rm: false });
    return out;
  }
  out.push({ x: c.x, y: c.y, rm: c.k === "remove" });
  return out;
}

// ───────────── vào / rời ─────────────

/** vào phòng: "new" = lập phòng mới (mã 4 ký tự), "party" = phòng của tổ đội, hoặc mã */
export function coopJoin(room: string) {
  if (!coopCaps()) {
    hooks?.toast("Máy chủ chưa hỗ trợ xây cùng nhau — đang chơi một mình", "The server doesn't support co-op yet — playing solo", "warn");
    return false;
  }
  const level = hooks?.level() ?? "";
  useCoop.setState({ status: "joining", err: null });
  coopLive.rejoining = false;
  return netFactory({ t: "fj", lv: level, room, name: useWorld.getState().playerName ?? "" });
}
export function coopLeave(why = "leave") {
  if (useCoop.getState().status === "off") return;
  netFactory({ t: "fl" });
  reset();
  useCoop.setState({ status: "off", code: "", slot: -1, members: [], lag: 0 });
  hooks?.onLeft(why);
}
function reset() {
  coopLive.key = coopLive.code = coopLive.rk = "";
  coopLive.slot = -1;
  coopLive.pend.clear();
  coopLive.cursors.clear();
  coopLive.owner.clear();
  coopLive.serverRes.clear();
}

/** gửi ý định (lệnh hoặc dán bản thiết kế); trả cs (0 = không gửi được) */
export function coopSend(c: Command | { k: "bp"; s: string; x: number; y: number; r: number }, o: { strict?: boolean; base?: number } = {}): number {
  if (useCoop.getState().status === "off") return 0;
  const cs = ++coopLive.cs;
  const msg: Pend["msg"] = { t: "fc", cs, b: o.base ?? coopLive.rev, c };
  if (o.strict) msg.u = 1;
  let cells: PendCell[] = [];
  if (c.k === "bp") {
    const d = decodeBlueprint(c.s);
    if (d.ok) cells = rotateBlueprint(d.bp, c.r).recs.map((r) => ({ x: c.x + r.x, y: c.y + r.y, rm: false }));
  } else cells = cellsOfCmd(c);
  coopLive.pend.set(cs, { msg, cells, at: performance.now() });
  netFactory(msg);
  return cs;
}

/** con trỏ của mình (ô đang trỏ) — tối đa 5 lần / s, chỉ khi đổi */
let curKey = "";
let curAt = 0;
export function coopCursor(x: number | null, y: number | null) {
  if (useCoop.getState().status !== "on") return;
  const k = x === null ? "" : `${x},${y}`;
  const now = performance.now();
  if (k === curKey || now - curAt < 200) return;
  curKey = k;
  curAt = now;
  netFactory(x === null ? { t: "fp" } : { t: "fp", x, y });
}

export function coopGrade(id: number, mode: string) {
  return netFactory({ t: "fg", id, mode });
}
/** chấm chính thức cho người chơi SOLO: bố cục gửi dạng bản thiết kế + gốc */
export function officialGrade(id: number, lv: string, mode: string, bp: string, x: number, y: number) {
  return coopCaps() && netFactory({ t: "fgs", id, lv, mode, bp, x, y });
}

// ───────────── tin máy chủ ─────────────

type Wire = [number, number, number, Command, number, number, number, (string | null)?, number?];

function replicaFrom(st: string, level: string) {
  const b = unb64url(st);
  if (!b) return;
  coopLive.owner.clear();
  coopLive.serverRes.clear();
  hooks?.link()?.send({ t: "replica", state: b, level });
}

/** áp các bản ghi tick: chuyển lệnh cho bản sao, biên nhận của mình, chủ ô */
function takeTicks(ticks: [number, Wire[]][]): [number, Command[]][] {
  const out: [number, Command[]][] = [];
  const W = hooks?.W() ?? 1;
  for (const [T, recs] of ticks) {
    out.push([T, recs.map((r) => r[3])]);
    coopLive.serverRes.set(
      T,
      recs.map((r) => !!r[4]),
    );
    for (const r of recs) {
      const [, slot, cs, cmd, ok, n, rev, err] = r;
      if (ok && n > 0)
        for (const p of cellsOfCmd(cmd)) {
          if (p.rm) coopLive.owner.delete(p.y * W + p.x);
          else coopLive.owner.set(p.y * W + p.x, slot);
        }
      if (slot === coopLive.slot) {
        const p = coopLive.pend.get(cs);
        if (p) {
          coopLive.pend.delete(cs);
          const rtt = performance.now() - p.at;
          const s = useCoop.getState();
          useCoop.setState({ rtt: s.rtt ? s.rtt * 0.8 + rtt * 0.2 : rtt });
          hooks?.onAck(cs, !!ok, n, rev, err ?? undefined);
        }
      }
    }
  }
  // bộ nhớ có hạn: chỉ giữ kết quả 400 tick gần nhất
  if (coopLive.serverRes.size > 400) for (const k of [...coopLive.serverRes.keys()].slice(0, coopLive.serverRes.size - 400)) coopLive.serverRes.delete(k);
  return out;
}

function onNet(m: { t: string; [k: string]: unknown }) {
  const s = useCoop.getState();
  switch (m.t) {
    case "net": {
      if (s.status === "off") return;
      if (netStatus() !== "online") {
        if (s.status === "on") useCoop.setState({ status: "reconnecting" });
        return;
      }
      if (!netFeature("factory")) {
        // máy chủ mới khởi động lại bản không có co-op → về chơi một mình
        coopLeave("nofeature");
        return;
      }
      // nối lại: cùng phòng, mã ghế, epoch, tick cuối → máy chủ gửi tick đã lỡ (hoặc ảnh chụp)
      coopLive.rejoining = true;
      netFactory({ t: "fj", lv: coopLive.level || hooks?.level(), room: coopLive.code || "new", rk: coopLive.rk, ep: coopLive.epoch, T: coopLive.T, name: useWorld.getState().playerName ?? "" });
      return;
    }
    case "fjd": {
      if (s.status === "off") return;
      const first = !coopLive.rejoining || coopLive.key !== m.key;
      coopLive.key = String(m.key);
      coopLive.level = String(m.level);
      coopLive.code = String(m.code);
      coopLive.slot = Number(m.slot);
      coopLive.rk = String(m.rk);
      coopLive.epoch = Number(m.epoch);
      coopLive.rev = Number(m.rev);
      if (first) hooks?.onJoined(coopLive.level);
      if (typeof m.st === "string") replicaFrom(m.st, coopLive.level);
      else if (Array.isArray(m.since)) hooks?.link()?.send({ t: "rstep", T: Number(m.T), cmds: takeTicks(m.since as [number, Wire[]][]) });
      coopLive.T = Number(m.T);
      // ý định chưa có biên nhận (gửi trước khi rớt): gửi lại cùng cs — máy chủ khử trùng lặp
      for (const p of coopLive.pend.values()) netFactory(p.msg);
      coopLive.rejoining = false;
      useCoop.setState({ status: "on", code: coopLive.code, slot: coopLive.slot, err: null });
      return;
    }
    case "fst": {
      if (s.status === "off") return;
      const T = Number(m.T);
      coopLive.T = Math.max(coopLive.T, T);
      coopLive.rev = Math.max(coopLive.rev, Number(m.r) || 0);
      const cmds = Array.isArray(m.c) ? takeTicks(m.c as [number, Wire[]][]) : undefined;
      const d = m.d as (number | string)[] | undefined;
      const dig: [number, string][] = [];
      for (let i = 0; d && i + 1 < d.length; i += 2) dig.push([d[i] as number, d[i + 1] as string]);
      for (const [slot, x, y] of (m.p as [number, number, number][]) ?? []) {
        if (slot === coopLive.slot) continue;
        if (x < 0) coopLive.cursors.delete(slot);
        else coopLive.cursors.set(slot, { x, y });
      }
      hooks?.link()?.send({ t: "rstep", T, cmds, dig: dig.length ? dig : undefined });
      return;
    }
    case "frj": {
      const cs = Number(m.cs);
      if (coopLive.pend.delete(cs)) hooks?.onAck(cs, false, 0, coopLive.rev, String(m.e ?? ""));
      return;
    }
    case "fsn":
      if (s.status === "off") return;
      coopLive.epoch = Number(m.epoch);
      coopLive.T = Number(m.T);
      coopLive.rev = Number(m.rev);
      replicaFrom(String(m.st), coopLive.level);
      return;
    case "fmem": {
      const members = ((m.m as [number, string, number][]) ?? []).map(([slot, name, on]) => ({ slot, name, on: !!on }));
      for (const x of members) if (!x.on) coopLive.cursors.delete(x.slot);
      useCoop.setState({ members });
      return;
    }
    case "fgr":
      hooks?.onGrade(m as unknown as { id: number; mode?: string; out?: unknown; err?: string; ms?: number });
      return;
    case "fer": {
      const e = String(m.e ?? "");
      const was = s.status;
      reset();
      useCoop.setState({ status: "off", err: e, code: "", slot: -1, members: [] });
      const txt: Record<string, [string, string]> = {
        nocode: ["Không có phòng với mã này", "No room with that code"],
        full: ["Phòng đã đủ 6 người", "The room is full (6 players)"],
        noparty: ["Bạn chưa ở tổ đội nào", "You're not in a party"],
        level: ["Màn này chưa chơi chung được", "This level can't be played together"],
        busy: ["Máy chủ đang bận — thử lại sau", "Server is busy — try again later"],
      };
      const t = txt[e] ?? ["Không vào được phòng", "Couldn't join the room"];
      hooks?.toast(t[0], t[1], "warn");
      if (was !== "joining") hooks?.onLeft(e);
      return;
    }
  }
}
setNetFactory(onNet);

/** tin từ Worker khi đang là bản sao */
export function coopOnHost(m: FromHost) {
  if (useCoop.getState().status === "off") return;
  if (m.t === "rres") {
    const want = coopLive.serverRes.get(m.T);
    if (want && (want.length !== m.res.length || want.some((ok, i) => ok !== m.res[i].ok))) resync();
  } else if (m.t === "rdig") {
    if (!m.ok) resync();
  } else if (m.t === "rdesync") resync();
  else if (m.t === "frame" && m.wm !== undefined) {
    const lag = Math.max(0, coopLive.T - m.tick);
    if (lag !== useCoop.getState().lag) useCoop.setState({ lag });
  }
}
let lastResync = 0;
function resync() {
  const now = performance.now();
  if (now - lastResync < 2000) return;
  lastResync = now;
  useCoop.setState((s) => ({ desync: s.desync + 1 }));
  netFactory({ t: "fr" });
}

// băng thông (đo mỗi giây khi đang trong phòng)
let bw = { rx: 0, tx: 0 };
if (typeof window !== "undefined")
  window.setInterval(() => {
    const rx = netFactoryBytes.rx - bw.rx;
    const tx = netFactoryBytes.tx - bw.tx;
    bw = { rx: netFactoryBytes.rx, tx: netFactoryBytes.tx };
    if (useCoop.getState().status !== "off") useCoop.setState({ rxBps: rx, txBps: tx });
  }, 1000);

/** các ô bóng ma của MỌI ý định đang chờ (cho lớp vẽ) */
export function pendingCells(): PendCell[] {
  const out: PendCell[] = [];
  for (const p of coopLive.pend.values()) out.push(...p.cells);
  return out;
}
