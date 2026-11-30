"use client";
/**
 * Làng Bến Mây · F2 — phía client của cộng đồng (giao thức: realtime/farm.mjs; luật chung: lib/world/farm/farmNet.ts):
 *  • vào cảnh → fmHi; nhận lượt "tưới hộ" khi vắng mặt → áp vào vườn thật (đúng luật farmSim) → xác nhận → đăng ảnh chụp vườn
 *    (đăng lại khi vườn đổi, ≤ 1 lần / 8 s);
 *  • Ghé Vườn: danh sách vườn → ghé (luống vẽ theo ảnh chụp của chủ, chỉ tưới hộ được) → về vườn mình;
 *  • Hộp Thư Lá: hộp thư, viết thư (câu mẫu + chữ ngắn đã lọc ở máy chủ + quà ≤ 5 món), nhận quà (máy chủ giữ cờ đã nhận);
 *  • đổi 1–1 với người chơi đứng gần: mời → nhận → bày đồ → khoá → xem lại → đồng ý (máy chủ chốt luật, client áp kết quả).
 * Máy chủ cũ / không có realtime: feature "farm" vắng → mọi nút ẩn, farm chơi một mình như F1.
 */
import { create } from "zustand";
import { useWorld } from "../../store";
import { netFarm, netFeature, netJoinWith, netRejoin, netSelf, onNet, setNetFarm } from "../../net";
import { CAN_MAX, COST, itemInfo } from "@/lib/world/farm/farmSim";
import { FN, helpable, validGarden, type Garden } from "@/lib/world/farm/farmNet";
import { applyHelpWater, gardenView, packGarden } from "@/lib/world/farm/farmVisit";
import { PLOT_TOP, farmGround, type CropTile } from "@/lib/world/farm/farmLayout";
import { SIM, VISIT, farmToast, pushFx, saveFarm, syncFarm, useFarm } from "./farmState";
import { farmSfx } from "./farmAudio";

export type Mail = { id: string; from: string; name: string; p: number; x: string; g: { k: string; n: number } | null; at: number; read: boolean; got: boolean };
export type GardenRow = { gid: string; name: string; av: string; on: boolean; at: number; crops: number; ripe: number; thirsty: number };
export type TradeView = { id: string; stage: "edit" | "review" | "done" | "cancel"; rev: number; me: { items: Record<string, number>; lock: boolean; ok: boolean }; them: { id: string; items: Record<string, number>; lock: boolean; ok: boolean } };
export type Visit = { gid: string; name: string; av: string; g: Garden; on: boolean; left: number };

export const useFarmNet = create<{
  on: boolean;
  gid: string;
  unread: number;
  box: Mail[] | null;
  gardens: GardenRow[] | null;
  visit: Visit | null;
  trade: TradeView | null;
  tradeName: string;
  ask: { from: string; name: string; at: number } | null;
  /** đang chờ máy chủ trả lời thư (mã c) */
  sending: number;
}>(() => ({ on: false, gid: "", unread: 0, box: null, gardens: null, visit: null, trade: null, tradeName: "", ask: null, sending: 0 }));

const vi = () => useWorld.getState().lang === "vi";
let pubSig = "";
let pubAt = 0;
let mailSeq = 1;
const pendingMail = new Map<number, { k: string; n: number } | null>();

function hello() {
  const w = useWorld.getState();
  netFarm({ t: "fmHi", name: w.playerName || (vi() ? "Bạn" : "Friend"), av: w.avatar });
}
/** đăng ảnh chụp vườn khi đổi (≤ 1 lần / 8 s; force: ngay) */
export function publishGarden(force = false) {
  if (!useFarmNet.getState().on || !SIM.loaded) return;
  const g = packGarden(SIM.s);
  // chữ ký không tính giờ (giờ đổi liên tục) — chỉ đổi khi ô đổi
  const sig = JSON.stringify(g.t) + g.day;
  const now = performance.now();
  if (!force && (sig === pubSig || now - pubAt < 8000)) return;
  pubSig = sig;
  pubAt = now;
  netFarm({ t: "fmPub", g });
}

function applyHelps(help: { id: string; x: number; z: number; by: string }[]) {
  if (!help.length || !SIM.loaded) return;
  let n = 0;
  let saved = 0;
  const by = new Set<string>();
  for (const h of help) {
    const r = applyHelpWater(SIM.s, h.x / 2, h.z / 2);
    if (r.ok) {
      n++;
      by.add(h.by);
      if (r.saved) saved++;
      const y = farmGround(h.x / 2, h.z / 2) + PLOT_TOP;
      pushFx({ k: "splash", x: h.x / 2, y, z: h.z / 2, at: performance.now() + n * 120 });
      pushFx({ k: "sparkle", x: h.x / 2, y: y + 0.2, z: h.z / 2, at: performance.now() + n * 120 + 200 });
    }
  }
  netFarm({ t: "fmHelpAck", ids: help.map((h) => h.id) });
  if (!n) return;
  syncFarm(true);
  saveFarm();
  const who = [...by].join(", ");
  farmToast(
    `${who} đã tưới hộ ${n} ô${saved ? `, cứu ${saved} cây đang héo` : ""}!`,
    `${who} watered ${n} plot${n > 1 ? "s" : ""} for you${saved ? ` and saved ${saved} wilting plant${saved > 1 ? "s" : ""}` : ""}!`,
    "good",
    "drop",
  );
  farmSfx.chime();
}

function setVisitTiles(v: Visit | null) {
  VISIT.tiles = v ? (gardenView(v.g) as unknown as CropTile[]) : null;
  VISIT.rev++;
  syncFarm();
}

function onMsg(m: { t: string; [k: string]: unknown }) {
  const st = useFarmNet.getState();
  switch (m.t) {
    case "net": {
      const on = netFeature("farm");
      useFarmNet.setState({ on, ...(on ? {} : { trade: null, ask: null }) });
      if (on && useWorld.getState().scene === "farm") hello();
      if (!on && st.visit) leaveVisit(true);
      communityFn?.(m);
      return;
    }
    case "fmMe":
      useFarmNet.setState({ gid: String(m.gid ?? ""), unread: Number(m.unread) || 0 });
      applyHelps((m.help as { id: string; x: number; z: number; by: string }[]) ?? []);
      publishGarden(true);
      return;
    case "fmList":
      useFarmNet.setState({ gardens: (m.gs as GardenRow[]) ?? [] });
      return;
    case "fmGarden": {
      const g = validGarden(m.g);
      if (!g) return;
      const prev = st.visit;
      // chỉ nhận ảnh chụp của vườn đang ghé (hoặc vừa xin ghé)
      if (prev && prev.gid !== m.gid) return;
      const v: Visit = { gid: String(m.gid), name: String(m.name ?? ""), av: String(m.av ?? ""), g, on: !!m.on, left: typeof m.left === "number" ? m.left : (prev?.left ?? FN.HELP_DAY) };
      useFarmNet.setState({ visit: v });
      setVisitTiles(v);
      if (!prev) {
        enterFx();
        farmToast(`Đang ở vườn của ${v.name}. Ô khô có giọt nước: tưới hộ được.`, `You're visiting ${v.name}'s garden. Plots with a water drop can be watered.`, "info", "drop");
        // chủ vườn đang online trong làng → vào chung kênh để thấy nhau
        if (typeof m.conn === "string") {
          netJoinWith(m.conn, "farm");
          netRejoin();
        }
      }
      return;
    }
    case "fmTile": {
      const v = st.visit;
      if (!v || v.gid !== m.gid || !Array.isArray(m.r)) return;
      const r = m.r as Garden["t"][number];
      const i = v.g.t.findIndex((t) => t[0] === r[0] && t[1] === r[1]);
      if (i >= 0) v.g.t[i] = r;
      setVisitTiles(v);
      return;
    }
    case "fmWaterRes": {
      const v = st.visit;
      if (v && typeof m.left === "number") useFarmNet.setState({ visit: { ...v, left: m.left } });
      if (m.ok) {
        farmSfx.chime();
        return;
      }
      // máy chủ từ chối: trả lại nước / sức đã dùng
      SIM.s.can = Math.min(CAN_MAX, SIM.s.can + 1);
      SIM.s.stamina += COST.water;
      syncFarm(true);
      const why = String(m.why ?? "");
      if (why === "limit") farmToast(`Hôm nay em đã tưới hộ đủ ${FN.HELP_DAY} ô cho vườn này rồi.`, `You've already helped water ${FN.HELP_DAY} plots here today.`, "warn");
      else if (why === "again") farmToast("Ô này em vừa tưới hộ rồi.", "You already watered this plot.", "info");
      else farmToast("Ô này không cần tưới nữa.", "This plot doesn't need water.", "info");
      return;
    }
    case "fmHelp":
      applyHelps((m.help as { id: string; x: number; z: number; by: string }[]) ?? []);
      return;
    case "fmGuest":
      if (m.on) {
        farmToast(`${m.name} đang ghé thăm vườn của em.`, `${m.name} is visiting your garden.`, "info");
        farmSfx.chime();
      }
      return;
    case "fmMailNew":
      useFarmNet.setState({ unread: Number(m.unread) || 0 });
      farmToast(`Có thư lá mới từ ${m.name}!`, `New leaf letter from ${m.name}!`, "good");
      farmSfx.chime();
      return;
    case "fmMailRes": {
      const c = Number(m.c);
      const gift = pendingMail.get(c);
      pendingMail.delete(c);
      useFarmNet.setState({ sending: 0 });
      if (!m.ok) {
        const why = String(m.why ?? "");
        farmToast(
          why === "day" ? `Hôm nay em đã gửi đủ ${FN.MAIL_DAY} thư.` : why === "rate" ? "Gửi chậm lại một chút nhé." : "Thư chưa gửi được.",
          why === "day" ? `You've sent ${FN.MAIL_DAY} letters today.` : why === "rate" ? "Slow down a little." : "The letter couldn't be sent.",
          "warn",
        );
        return;
      }
      if (gift) {
        const s = SIM.s;
        s.bag[gift.k] = Math.max(0, (s.bag[gift.k] ?? 0) - gift.n);
        if (!s.bag[gift.k]) delete s.bag[gift.k];
        syncFarm(true);
        saveFarm();
      }
      farmToast("Đã gửi thư lá!", "Leaf letter sent!", "good");
      farmSfx.chime();
      return;
    }
    case "fmBox": {
      const box = (m.mail as Mail[]) ?? [];
      useFarmNet.setState({ box, unread: box.filter((x) => !x.read).length });
      return;
    }
    case "fmClaim": {
      if (!m.ok) return;
      const g = m.g as { k: string; n: number };
      if (!itemInfo(g.k)) return;
      const s = SIM.s;
      s.bag[g.k] = (s.bag[g.k] ?? 0) + g.n;
      syncFarm(true);
      saveFarm();
      useFarm.setState((x) => ({ bagBump: x.bagBump + 1 }));
      farmSfx.harvest(g.n);
      useFarmNet.setState((x) => ({ box: x.box?.map((L) => (L.id === m.id ? { ...L, got: true, read: true } : L)) ?? null }));
      return;
    }
    case "fmTrAsk":
      useFarmNet.setState({ ask: { from: String(m.from), name: String(m.name ?? ""), at: performance.now() } });
      farmSfx.chime();
      return;
    case "fmTrNo":
      farmToast(`${m.name} chưa muốn đổi lúc này.`, `${m.name} doesn't want to trade right now.`, "info");
      return;
    case "fmTr":
      useFarmNet.setState({ trade: m.v as TradeView, tradeName: String(m.name ?? "") });
      if (useFarm.getState().panel !== "trade") useFarm.setState({ panel: "trade" });
      return;
    case "fmTrDone": {
      const s = SIM.s;
      const give = (m.give as Record<string, number>) ?? {};
      const get = (m.get as Record<string, number>) ?? {};
      for (const [k, n] of Object.entries(give)) {
        if (!itemInfo(k)) continue;
        s.bag[k] = Math.max(0, (s.bag[k] ?? 0) - n);
        if (!s.bag[k]) delete s.bag[k];
      }
      for (const [k, n] of Object.entries(get)) if (itemInfo(k) && Number.isInteger(n) && n > 0 && n <= FN.TRADE_N) s.bag[k] = (s.bag[k] ?? 0) + n;
      syncFarm(true);
      saveFarm();
      useFarmNet.setState({ trade: null });
      if (useFarm.getState().panel === "trade") useFarm.setState({ panel: null });
      useFarm.setState((x) => ({ bagBump: x.bagBump + 1 }));
      farmToast(`Đổi đồ với ${m.name} xong rồi!`, `Trade with ${m.name} complete!`, "good");
      farmSfx.questDone();
      return;
    }
    case "fmTrEnd": {
      const why = String(m.why ?? "");
      const had = !!st.trade;
      useFarmNet.setState({ trade: null });
      if (useFarm.getState().panel === "trade") useFarm.setState({ panel: null });
      if (why === "far") farmToast("Đứng gần bạn hơn (≤ 8 m) rồi mời đổi đồ.", "Stand closer (within 8 m) to trade.", "info");
      else if (why === "busy") farmToast("Bạn ấy đang đổi đồ với người khác.", "They're trading with someone else.", "info");
      else if (why === "away") farmToast("Bạn ấy không còn ở làng nữa.", "They're not in the village anymore.", "info");
      else if (why === "rate") farmToast("Mời chậm lại một chút nhé.", "Wait a moment before asking again.", "info");
      else if (why === "expired") farmToast("Lời mời đã hết hạn.", "The invitation expired.", "info");
      else if (had && why !== "self") farmToast("Phiên đổi đồ đã dừng.", "The trade was cancelled.", "info");
      return;
    }
    case "fmErr":
      if (String(m.why).startsWith("trade:")) farmSfx.deny();
      communityFn?.(m);
      return;
    default:
      // F2 cộng đồng (Cầu Gom Gỗ, Đèn Trôi Bến, Chợ Trải Khăn): farmCommunityClient.ts
      communityFn?.(m);
  }
}
let communityFn: ((m: { t: string; [k: string]: unknown }) => void) | null = null;
export function setCommunityMsg(fn: typeof communityFn) {
  communityFn = fn;
}

let installed = false;
/** cảnh farm gắn: đăng ký nhận tin + chào máy chủ; trả hàm gỡ */
export function farmNetMount(): () => void {
  if (!installed) {
    installed = true;
    setNetFarm(onMsg);
  }
  const on = netFeature("farm");
  useFarmNet.setState({ on });
  if (on) hello();
  const off = onNet(() => {
    const now = netFeature("farm");
    if (now !== useFarmNet.getState().on) onMsg({ t: "net" });
  });
  const id = window.setInterval(() => publishGarden(false), 4000);
  return () => {
    off();
    window.clearInterval(id);
    if (useFarmNet.getState().visit) leaveVisit(true);
    if (useFarmNet.getState().trade) netFarm({ t: "fmTr", op: "cancel" });
    useFarmNet.setState({ trade: null, ask: null, gardens: null });
  };
}

// ───────── thao tác ─────────
export const listGardens = () => netFarm({ t: "fmList" });
export function visitGarden(gid: string) {
  if (!netFarm({ t: "fmVisit", gid })) return;
  useFarmNet.setState({ visit: null });
  // tới đầu ruộng (cổng rào phía đông)
  const w = useWorld.getState();
  w.player.set(-3.2, farmGround(-3.2, -5.5), -5.5);
  w.playerYaw = -Math.PI / 2;
  useFarm.setState({ panel: null });
}
export function leaveVisit(silent = false) {
  netFarm({ t: "fmBack" });
  useFarmNet.setState({ visit: null });
  setVisitTiles(null);
  if (!silent) {
    enterFx();
    farmToast("Về lại vườn của em.", "Back to your own garden.", "info");
  }
}
/** hiệu ứng chuyển vườn: màn lá xoay (farmui.css .fm-swap) */
function enterFx() {
  document.querySelector(".fm-swap")?.remove();
  const d = document.createElement("div");
  d.className = "fm-swap";
  document.querySelector("[data-farm-ui]")?.appendChild(d);
  window.setTimeout(() => d.remove(), 900);
}
/** khách tưới hộ ô (x, z): kiểm như máy chủ, tốn 1 nước + 1 sức của khách */
export function helpWater(x: number, z: number): "ok" | "tile" | "can" | "stamina" | "none" {
  const v = useFarmNet.getState().visit;
  if (!v) return "none";
  if (helpable(v.g, Math.round(x * 2), Math.round(z * 2)) < 0) return "tile";
  const s = SIM.s;
  if (s.can <= 0) return "can";
  if (s.stamina < COST.water) return "stamina";
  s.can -= 1;
  s.stamina -= COST.water;
  syncFarm(true);
  netFarm({ t: "fmWater", gid: v.gid, x: Math.round(x * 2), z: Math.round(z * 2) });
  // hiện ngay (máy chủ xác nhận sau)
  const i = helpable(v.g, Math.round(x * 2), Math.round(z * 2));
  if (i >= 0) {
    v.g.t[i][2] = 100;
    if (v.g.t[i][6] & 2) {
      v.g.t[i][6] &= ~2;
      v.g.t[i][5] = Math.max(0, v.g.t[i][5] - 1);
    }
    setVisitTiles(v);
  }
  return "ok";
}
export function openBox() {
  netFarm({ t: "fmBox" });
}
export const readMail = (id: string) => netFarm({ t: "fmRead", id });
export const delMail = (id: string) => netFarm({ t: "fmDel", id });
export const claimMail = (id: string) => netFarm({ t: "fmClaim", id });
export function sendMail(to: string, p: number, x: string, gift: { k: string; n: number } | null): boolean {
  if (gift && (SIM.s.bag[gift.k] ?? 0) < gift.n) return false;
  const c = mailSeq++;
  pendingMail.set(c, gift);
  useFarmNet.setState({ sending: c });
  return netFarm({ t: "fmMail", to, p, x: x.trim(), ...(gift ? { g: gift } : {}), c });
}
export const tradeAsk = (id: string) => netFarm({ t: "fmTr", op: "ask", to: id });
export function tradeAnswer(yes: boolean) {
  const a = useFarmNet.getState().ask;
  if (!a) return;
  useFarmNet.setState({ ask: null });
  netFarm({ t: "fmTr", op: yes ? "yes" : "no", from: a.from });
}
/** bày đồ: chỉ món đang có trong giỏ, ≤ 4 loại, ≤ 20 mỗi loại */
export function tradeSet(items: Record<string, number>) {
  const s = SIM.s;
  const out: Record<string, number> = {};
  for (const [k, n] of Object.entries(items)) {
    const m = Math.min(n, s.bag[k] ?? 0, FN.TRADE_N);
    if (m > 0 && itemInfo(k)) out[k] = m;
  }
  netFarm({ t: "fmTr", op: "set", items: out });
}
export const tradeOp = (op: "lock" | "unlock" | "ok" | "cancel") => netFarm({ t: "fmTr", op });
export const selfConn = () => netSelf();
