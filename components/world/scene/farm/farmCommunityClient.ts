"use client";
/**
 * Làng Bến Mây · F2 cộng đồng (1/12) — phía client của ba hoạt động chung (máy chủ: realtime/farm.mjs; luật: lib/world/farm/farmNet.ts
 * + lib/world/farm/farmCommunity.ts). Không có máy chủ (hoặc máy chủ cũ không báo "farm") thì CHƠI MỘT MÌNH được hết:
 *  • Gom gỗ: 5 bó cành khô mỗi ngày game quanh làng ([F] nhặt, 2 sức) → gỗ trong giỏ.
 *  • Cầu Gom Gỗ: [F] ở đầu cầu tây → góp gỗ. Có máy chủ: tổng CHUNG cả làng + bia đá tên người góp; một mình: gỗ mình + Chú Tùng.
 *  • Đèn Trôi Bến (từ 18:00 giờ game, ở đầu cầu tàu ao): mua đèn 5 xu, chọn màu nối tiếp quy luật dòng đèn; đúng → dòng dài thêm,
 *    sai → đèn tắt, dòng tan. Có máy chủ: dòng đèn chung, mọi người thấy đèn của nhau trôi trên ao + bảng "đêm nay".
 *  • Chợ Trải Khăn: trải khăn ở 3 chỗ quanh sân chợ, bày ≤ 3 món tự đặt giá (0,8–1,6 × giá gốc). Khách bến (NPC) ghé 7:00–19:00
 *    giờ game; người chơi khác đứng gần mua được. Ngủ / rời làng = gấp khăn (đồ chưa bán về giỏ).
 */
import { create } from "zustand";
import { useWorld } from "../../store";
import { netFarm, netSelf } from "../../net";
import { COMMUNITY_KEY, marketTick, newCommunity, parseCommunity, pickWood, soloBridgeTotal, soloGive, WOOD_COST } from "@/lib/world/farm/farmCommunity";
import { GB, LAN, bridgeView, lanDrop, lanNew, validChain, validStall, type LanChain, type StallItem } from "@/lib/world/farm/farmNet";
import { GB_OPEN, MAT_SPOTS, farmGround } from "@/lib/world/farm/farmLayout";
import { NPC_IDS } from "@/lib/world/farm/farmNpc";
import { SIM, farmToast, pushFx, saveFarm, syncFarm, useFarm } from "./farmState";
import { NPC_LIVE, sayBubble, villageCount } from "./farmTalk";
import { setCommunityMsg, useFarmNet } from "./farmNetClient";
import { farmSfx } from "./farmAudio";
import { itemLabel } from "./farmTalkUi";

const vi = () => useWorld.getState().lang === "vi";
/** đèn đang trôi: t0 = performance.now() lúc thả (đã trừ tuổi khi nhận từ máy chủ) */
export type LanFloat = { id: number; c: number; ok: boolean; by: string; t0: number; mine: boolean };
export type StallRow = { spot: number; id: string; name: string; items: StallItem[] };
export type MyStall = { spot: number; items: StallItem[]; sold: number; earned: number; last: number };
export const LAN_OPEN = 18 * 60;
export const MARKET_OPEN = [7 * 60, 19 * 60] as const;

export const useCommunity = create<{
  /** có máy chủ farm */
  net: boolean;
  total: number;
  top: { name: string; n: number }[];
  chain: LanChain;
  lanTop: { name: string; n: number }[];
  floats: LanFloat[];
  /** khăn người khác (máy chủ) */
  stalls: StallRow[];
  mine: MyStall | null;
  /** đang xem khăn của ai (chỗ) */
  view: number | null;
  /** chỗ trải khăn đang chọn để mở bảng bày */
  spot: number | null;
  woodRev: number;
  /** vừa lên mốc cầu (hiệu ứng) */
  bump: number;
  /** số lần thả sai liên tiếp (gợi ý công bằng sau 2 lần) */
  miss: number;
}>(() => ({ net: false, total: 0, top: [], chain: lanNew(0), lanTop: [], floats: [], stalls: [], mine: null, view: null, spot: null, woodRev: 0, bump: 0, miss: 0 }));

// ───────── lưu cục bộ ─────────
export const CM = { c: newCommunity(), loaded: false, lanDay: -1 };
export function loadCommunity() {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(COMMUNITY_KEY);
  } catch {
    /* riêng tư */
  }
  CM.c = parseCommunity(raw) ?? newCommunity();
  CM.loaded = true;
  refreshSolo();
}
export function saveCommunity() {
  if (!CM.loaded) return;
  try {
    localStorage.setItem(COMMUNITY_KEY, JSON.stringify(CM.c));
  } catch {
    /* đầy */
  }
}
function setTotal(total: number) {
  const before = bridgeView(useCommunity.getState().total);
  const after = bridgeView(total);
  GB_OPEN.on = after.stage >= 4;
  const up = after.stage > before.stage || after.planks > before.planks;
  useCommunity.setState((s) => ({ total: after.total, bump: up ? s.bump + 1 : s.bump }));
  return { before, after, up };
}
function refreshSolo() {
  if (useCommunity.getState().net) return;
  setTotal(soloBridgeTotal(CM.c));
  useCommunity.setState({ top: [] });
}

// ───────── tin máy chủ ─────────
function onMsg(m: { t: string; [k: string]: unknown }) {
  switch (m.t) {
    case "net": {
      const on = useFarmNet.getState().on;
      useCommunity.setState({ net: on, ...(on ? {} : { stalls: [] }) });
      if (!on) refreshSolo();
      return;
    }
    case "fmBridge": {
      useCommunity.setState({ net: true, top: (m.top as { name: string; n: number }[]) ?? [] });
      const r = setTotal(Number(m.total) || 0);
      if (m.by && m.by !== useWorld.getState().playerName && r.up) farmToast(`${m.by} vừa góp ${m.n} gỗ: Cầu Gom Gỗ có thêm một đoạn!`, `${m.by} gave ${m.n} wood. The Gathering Bridge grew!`, "good", "wood");
      return;
    }
    case "fmWoodRes": {
      if (!m.ok) {
        const why = String(m.why ?? "");
        if (why === "done") farmToast("Cầu dựng xong rồi, không cần thêm gỗ.", "The bridge is finished. No more wood needed.", "info");
        else if (why === "day") farmToast("Hôm nay em góp đủ 40 thanh gỗ. Mai góp tiếp nhé!", "You've given 40 wood today. Give more tomorrow!", "info");
        else farmToast("Chưa góp được, lát nữa thử lại nhé.", "Couldn't give right now. Try again in a moment.", "warn");
        return;
      }
      const n = Number(m.n) || 0;
      takeWood(n);
      afterGive(n, 0);
      return;
    }
    case "fmLanSt": {
      const chain = validChain(m.chain) ?? lanNew(0);
      const now = performance.now();
      const me = useWorld.getState().playerName;
      const floats = ((m.recent as { id: number; c: number; ok: boolean; by: string; age: number }[]) ?? []).slice(-LAN.KEEP).map((x) => ({ id: x.id, c: x.c, ok: x.ok, by: x.by, t0: now - x.age, mine: x.by === me }));
      useCommunity.setState({ chain, floats, lanTop: (m.top as { name: string; n: number }[]) ?? [] });
      return;
    }
    case "fmLan": {
      const chain = validChain(m.chain);
      const d = m.d as { id: number; c: number; ok: boolean; by: string; complete: boolean };
      if (!chain || !d) return;
      const me = useWorld.getState().playerName;
      const mine = d.by === me;
      useCommunity.setState((s) => ({ chain, lanTop: (m.top as { name: string; n: number }[]) ?? [], floats: [...s.floats, { ...d, t0: performance.now(), mine }].slice(-LAN.KEEP) }));
      lanFeedback(d.ok, d.complete, mine, d.by);
      return;
    }
    case "fmStalls": {
      const rows = ((m.s as StallRow[]) ?? []).filter((r) => Number.isInteger(r.spot) && r.spot >= 0 && r.spot < MAT_SPOTS.length).map((r) => ({ ...r, items: validStall(r.items) ?? [] }));
      const myId = selfId();
      useCommunity.setState({ net: true, stalls: rows.filter((r) => r.id !== myId) });
      return;
    }
    case "fmStallRes": {
      if (m.ok) return;
      // không trải được (chỗ đã có người / dữ liệu lạ): đồ về giỏ
      const mine = useCommunity.getState().mine;
      if (mine) returnItems(mine.items);
      useCommunity.setState({ mine: null });
      farmToast(m.why === "taken" ? "Chỗ này vừa có người trải khăn. Em chọn chỗ khác nhé." : "Chưa trải được khăn. Thử lại nhé.", m.why === "taken" ? "Someone just laid a cloth here. Pick another spot." : "Couldn't lay out the cloth. Try again.", "warn");
      return;
    }
    case "fmSold": {
      const mine = useCommunity.getState().mine;
      if (!mine) return;
      const k = String(m.k);
      const p = Number(m.p) || 0;
      const it = mine.items.find((x) => x.k === k);
      if (it) it.n--;
      const items = mine.items.filter((x) => x.n > 0);
      earn(p);
      useCommunity.setState({ mine: { ...mine, items, sold: mine.sold + 1, earned: mine.earned + p } });
      farmToast(`${m.name} mua ${itemLabel(k, true)} trên khăn em · +${p} xu`, `${m.name} bought ${itemLabel(k, false)} from your cloth · +${p} coins`, "good", "coin");
      if (!items.length) foldStall(true);
      return;
    }
    case "fmBuyRes": {
      const k = String(m.k ?? "");
      if (!m.ok) {
        farmSfx.deny();
        farmToast(m.why === "far" ? "Đến gần khăn để mua nhé." : "Món này vừa hết rồi.", m.why === "far" ? "Get closer to the cloth to buy." : "That item just sold out.", "info");
        return;
      }
      const p = Number(m.p) || 0;
      const s = SIM.s;
      s.coins = Math.max(0, s.coins - p);
      s.bag[k] = (s.bag[k] ?? 0) + 1;
      syncFarm(true);
      saveFarm();
      useFarm.setState((x) => ({ bagBump: x.bagBump + 1 }));
      farmSfx.coin(1);
      farmToast(`Đã mua ${itemLabel(k, true)} của ${m.name} · −${p} xu`, `Bought ${itemLabel(k, false)} from ${m.name} · −${p} coins`, "good");
      return;
    }
    case "fmErr":
      if (String(m.why).startsWith("lan:")) {
        farmSfx.deny();
        refundLantern();
      }
      return;
  }
}
let pendingLan = 0;
function refundLantern() {
  if (pendingLan <= 0) return;
  pendingLan--;
  SIM.s.coins += LAN.COST;
  syncFarm(true);
  farmToast("Chờ một chút nhé, đèn trước vẫn còn trôi.", "Slow down a little. The last lantern is still drifting.", "info");
}
const selfId = () => netSelf() ?? "";

// ───────── gỗ ─────────
function takeWood(n: number) {
  const s = SIM.s;
  s.bag.wood = Math.max(0, (s.bag.wood ?? 0) - n);
  if (!s.bag.wood) delete s.bag.wood;
  syncFarm(true);
  saveFarm();
}
export function pickWoodAt(i: number, x: number, z: number): boolean {
  const s = SIM.s;
  if (s.stamina < WOOD_COST) {
    farmSfx.deny();
    useFarm.setState({ deny: { what: "stamina", at: performance.now() } });
    farmToast("Em mệt quá rồi, ăn chút gì hoặc đi ngủ đã.", "Too tired. Eat something or get some sleep.", "warn");
    return false;
  }
  const n = pickWood(CM.c, s.day, i);
  if (!n) return false;
  s.stamina -= WOOD_COST;
  s.bag.wood = (s.bag.wood ?? 0) + n;
  saveCommunity();
  syncFarm(true);
  saveFarm();
  const y = farmGround(x, z) + 0.2;
  pushFx({ k: "fly", x, y, z, item: "wood", n, at: performance.now() });
  pushFx({ k: "dust", x, y: y - 0.15, z, at: performance.now() });
  farmSfx.pull();
  useCommunity.setState((st) => ({ woodRev: st.woodRev + 1 }));
  farmToast(`Nhặt được ${n} thanh gỗ khô. Mang ra Cầu Gom Gỗ góp nhé!`, `Picked up ${n} dry wood. Take it to the Gathering Bridge!`, "good", "wood");
  return true;
}
/** góp n gỗ cho cầu */
export function giveWood(n: number) {
  const have = SIM.s.bag.wood ?? 0;
  const k = Math.min(n, have, GB.MSG_MAX);
  if (k <= 0) return;
  if (useCommunity.getState().net && netFarm({ t: "fmWood", n: k })) return;
  // một mình
  const r = soloGive(CM.c, SIM.s.day, k);
  if (!r.taken) {
    farmToast("Cầu dựng xong rồi!", "The bridge is already finished!", "info");
    return;
  }
  takeWood(r.taken);
  saveCommunity();
  setTotal(soloBridgeTotal(CM.c));
  afterGive(r.taken, r.tung);
}
function afterGive(n: number, tung: number) {
  const v = bridgeView(useCommunity.getState().total);
  farmSfx.questDone();
  pushFx({ k: "sparkle", x: -26.6, y: 0.8, z: 1.4, at: performance.now() });
  const msg =
    v.stage >= 4
      ? ["Cầu Gom Gỗ đã dựng xong! Đèn sẽ sáng mỗi tối.", "The Gathering Bridge is finished! Its lanterns will glow every evening."]
      : v.stage === 3
        ? ["Lan can đã lắp xong. Chỉ còn cổng đầu cầu và đèn!", "The railings are up. Just the gate and lanterns left!"]
        : v.stage === 2
          ? ["Đã lát đủ 20 tấm ván! Giờ đến lan can.", "All 20 planks are down! Railings next."]
          : v.stage === 1
            ? [`Góp ${n} gỗ · đã lát ${v.planks}/20 tấm ván.`, `Gave ${n} wood · ${v.planks}/20 planks laid.`]
            : [`Góp ${n} gỗ · còn thiếu ${(v.next ?? 0) - v.total} gỗ để dựng khung cầu.`, `Gave ${n} wood · ${(v.next ?? 0) - v.total} more to raise the frame.`];
  farmToast(msg[0], msg[1], "good", "wood");
  if (tung > 0) {
    window.setTimeout(() => farmToast(`Chú Tùng góp thêm ${tung} gỗ: "Cháu góp, chú góp."`, `Uncle Tung added ${tung} wood: "You give, I give."`, "good", "wood"), 1400);
    sayBubble("tung", { vi: "Gỗ tốt! Chú góp thêm mấy thanh.", en: "Good wood! I'll add a few planks." });
  }
}

// ───────── Đèn Trôi Bến ─────────
export function lanternOpen(): boolean {
  return SIM.s.min >= LAN_OPEN;
}
function soloChain(): LanChain {
  if (CM.lanDay !== SIM.s.day) {
    CM.lanDay = SIM.s.day;
    useCommunity.setState({ chain: lanNew(0), floats: [], lanTop: [] });
  }
  return useCommunity.getState().chain;
}
export function dropLantern(c: number): boolean {
  const s = SIM.s;
  if (!lanternOpen()) {
    farmToast("Trời tối mới thả đèn (từ 18:00).", "Lanterns are floated after dark (from 18:00).", "info");
    return false;
  }
  if (s.coins < LAN.COST) {
    farmSfx.deny();
    farmToast(`Cần ${LAN.COST} xu để mua một chiếc đèn.`, `You need ${LAN.COST} coins for a lantern.`, "warn");
    return false;
  }
  s.coins -= LAN.COST;
  syncFarm(true);
  saveFarm();
  farmSfx.coin(1);
  if (useCommunity.getState().net && netFarm({ t: "fmLan", c })) {
    pendingLan = 1;
    window.setTimeout(() => (pendingLan = 0), 1500);
    return true;
  }
  const chain = { ...soloChain() };
  const r = lanDrop(chain, c);
  const me = useWorld.getState().playerName || (vi() ? "Em" : "You");
  useCommunity.setState((st) => ({
    chain,
    floats: [...st.floats, { id: Date.now(), c, ok: r.ok, by: me, t0: performance.now(), mine: true }].slice(-LAN.KEEP),
    lanTop: r.ok ? bump(st.lanTop, me) : st.lanTop,
  }));
  lanFeedback(r.ok, r.complete, true, me);
  return true;
}
function bump(top: { name: string; n: number }[], name: string) {
  const out = top.map((x) => ({ ...x }));
  const row = out.find((x) => x.name === name);
  if (row) row.n++;
  else out.push({ name, n: 1 });
  return out.sort((a, b) => b.n - a.n).slice(0, LAN.TOP);
}
function lanFeedback(ok: boolean, complete: boolean, mine: boolean, by: string) {
  if (mine) {
    useCommunity.setState((s) => ({ miss: ok ? 0 : s.miss + 1 }));
    if (complete) {
      CM.c.lanDone++;
      saveCommunity();
      farmSfx.questDone();
      farmToast("Trọn dòng đèn rồi! Bà Gió đổi quy luật.", "The lantern line is complete! Granny Wind starts a new pattern.", "good", "lantern");
      sayBubble("gio", { vi: "Đẹp quá! Cháu thử nhịp khó hơn nhé.", en: "How lovely, dear! Now try a harder rhythm." });
    } else if (ok) farmSfx.chime();
    else {
      farmSfx.deny();
      farmToast("Lệch nhịp màu: đèn tắt, dòng đèn tan. Xem kỹ quy luật rồi thả lại nhé.", "Wrong color in the pattern: the lantern goes dark and the line breaks. Look again and retry.", "bad", "lantern");
    }
  } else if (complete) farmToast(`${by} vừa nối trọn dòng đèn!`, `${by} completed the lantern line!`, "good", "lantern");
}

// ───────── Chợ Trải Khăn ─────────
function returnItems(items: StallItem[]) {
  const s = SIM.s;
  for (const it of items) if (it.n > 0) s.bag[it.k] = (s.bag[it.k] ?? 0) + it.n;
  syncFarm(true);
  saveFarm();
}
function earn(p: number) {
  const s = SIM.s;
  s.coins += p;
  s.today.earned += p;
  s.total.earned += p;
  syncFarm(true);
  saveFarm();
  farmSfx.coin(1);
}
const absMin = () => SIM.s.day * 1440 + SIM.s.min;
/** trải khăn ở chỗ `spot` với các món (đã kiểm dải giá) — đồ rời giỏ lên khăn */
export function layStall(spot: number, items: StallItem[]): boolean {
  const ok = validStall(items);
  if (!ok || !ok.length) return false;
  const s = SIM.s;
  for (const it of ok) if ((s.bag[it.k] ?? 0) < it.n) return false;
  for (const it of ok) {
    s.bag[it.k] -= it.n;
    if (s.bag[it.k] <= 0) delete s.bag[it.k];
  }
  syncFarm(true);
  saveFarm();
  useCommunity.setState({ mine: { spot, items: ok.map((x) => ({ ...x })), sold: 0, earned: 0, last: absMin() } });
  if (useCommunity.getState().net) netFarm({ t: "fmStall", op: "open", spot, items: ok });
  farmSfx.plant();
  return true;
}
/** gấp khăn: đồ chưa bán về giỏ */
export function foldStall(auto = false) {
  const mine = useCommunity.getState().mine;
  if (!mine) return;
  returnItems(mine.items);
  useCommunity.setState({ mine: null });
  if (useCommunity.getState().net) netFarm({ t: "fmStall", op: "close" });
  if (mine.sold && !auto) farmToast(`Gấp khăn: đã bán ${mine.sold} món, +${mine.earned} xu.`, `Packed up: sold ${mine.sold} item${mine.sold > 1 ? "s" : ""}, +${mine.earned} coins.`, "good", "coin");
  else if (auto && mine.sold) farmToast(`Bán hết hàng rồi! +${mine.earned} xu.`, `Sold out! +${mine.earned} coins.`, "good", "coin");
}
export function buyFrom(spot: number, k: string, p: number) {
  if (SIM.s.coins < p) {
    farmSfx.deny();
    farmToast("Chưa đủ xu để mua món này.", "Not enough coins for this.", "warn");
    return;
  }
  netFarm({ t: "fmStall", op: "buy", spot, k });
}
/** mỗi khung: khách bến ghé khăn mình (chỉ 7:00–19:00 giờ game, theo thời gian game) */
export function marketStep() {
  const st = useCommunity.getState();
  const mine = st.mine;
  if (!mine) return;
  const now = absMin();
  if (now - mine.last < 1) return;
  const day = SIM.s.day;
  const from = Math.max(mine.last - day * 1440, MARKET_OPEN[0]);
  const to = Math.min(now - day * 1440, MARKET_OPEN[1]);
  mine.last = now;
  if (to <= from) return;
  const items = mine.items.map((x) => ({ ...x }));
  const rivals = (k: string) => st.stalls.filter((r) => r.items.some((x) => x.k.split(":")[0] === k.split(":")[0])).length;
  const sold = marketTick(items, day, from, to, rivals);
  if (!sold.length) return;
  let earned = 0;
  for (const x of sold) earned += x.p;
  earn(earned);
  for (const x of sold) if (x.k.includes(":") && !x.k.startsWith("seed:")) villageCount("sold", 1);
  useCommunity.setState({ mine: { ...mine, items, sold: mine.sold + sold.length, earned: mine.earned + earned } });
  const k = sold[0].k;
  farmToast(`Khách bến mua ${itemLabel(k, true)}${sold.length > 1 ? ` và ${sold.length - 1} món nữa` : ""} · +${earned} xu`, `A traveler bought ${itemLabel(k, false)}${sold.length > 1 ? ` and ${sold.length - 1} more` : ""} · +${earned} coins`, "good", "coin");
  // người làng đứng gần khăn nói một câu (khách quen)
  const sp = MAT_SPOTS[mine.spot];
  for (const id of NPC_IDS) {
    const l = NPC_LIVE.get(id);
    if (l?.shown && Math.hypot(l.x - sp.x, l.z - sp.z) < 7) {
      sayBubble(id, { vi: "Món này tươi quá, cho một phần nhé!", en: "This looks so fresh. I'll take one!" });
      break;
    }
  }
  if (st.net) netFarm({ t: "fmStall", op: "set", items });
  if (!items.length) {
    useCommunity.setState({ mine: { ...mine, items: [], sold: mine.sold + sold.length, earned: mine.earned + earned } });
    foldStall(true);
  }
}

let installed = false;
/** cảnh farm gắn: nạp lưu cục bộ, nghe tin máy chủ; gỡ: gấp khăn */
export function communityMount(): () => void {
  if (!installed) {
    installed = true;
    setCommunityMsg(onMsg);
  }
  loadCommunity();
  useCommunity.setState({ net: useFarmNet.getState().on, view: null, spot: null });
  refreshSolo();
  return () => {
    foldStall(true);
    useCommunity.setState({ view: null, spot: null });
  };
}
/** sang ngày (ngủ / ngất): gấp khăn, dòng đèn một mình tan */
export function communityNewDay() {
  foldStall();
  if (!useCommunity.getState().net) useCommunity.setState({ chain: lanNew(0), floats: [], lanTop: [] });
}
