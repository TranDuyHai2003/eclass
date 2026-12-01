"use client";
/**
 * Làng Bến Mây · F1 — lớp chơi trong cảnh (vòng: cuốc → gieo → tưới → lớn → héo / chết → thu → bán → ngủ / lưu):
 *  • FarmLoop: cho thời gian trôi KHI ĐANG CHƠI (useFrame; mở bảng / tab ẩn thì dừng), nhìn theo giờ (LOOK), sự kiện cây → hoạt
 *    cảnh + thông báo công bằng (đất khô → sắp héo → héo → sắp chết), nhắc giờ ngủ, ngất lúc 2:00, tự lưu (localStorage);
 *  • doUse: dùng công cụ đang cầm lên ô đang nhắm (quay mặt về ô, động tác UAL, công cụ hiện trong tay, áp kết quả đúng nhịp chạm);
 *  • FarmFxLayer: hạt (bụi đất khi cuốc, tia nước + bọt khi tưới, hạt giống, lấp lánh), nông sản nảy lên rồi bay vào giỏ trên HUD,
 *    cây "pop" khi lên giai đoạn, rủ xuống + đổi màu khi héo, sụp khi chết (1–3 lệnh vẽ);
 *  • TileMarkers: biểu tượng trạng thái nổi trên ô (khát / sắp héo / héo / chín) — 1 lệnh vẽ, nhấp nhô nhẹ;
 *  • HandTool: cuốc / bình tưới / túi hạt hiện trong tay phải lúc làm.
 * Logic thuần: lib/world/farm/farmSim.ts (test: tests/world/farmSim.test.ts).
 */
import { communityNewDay } from "./farmCommunityClient";
import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { useWorld } from "../../store";
import { motion as pmotion, CAM } from "../../combat/combat";
import { sfx } from "@/lib/world/sfx";
import { fxReducedMotion } from "../../fx/fxClock";
import { useTransit, worldVisible } from "../../ui/transit";
import { HOUSE, PLOT_TOP, farmGround, tillable, waterAt, POND } from "@/lib/world/farm/farmLayout";
import { SEASON_LOOK, farmLook } from "@/lib/world/farm/farmSeasons";
import {
  CROP_DEFS,
  CROP_IDS,
  LATE,
  act,
  cellKey,
  clockText,
  daysLeft,
  itemInfo,
  mustFaint,
  planAction,
  seasonOf,
  sleep,
  stageOf,
  thirst,
  tick,
  tileAt,
  COST,
  type CropId,
  type Plan,
  type SimEvent,
  type Why,
} from "@/lib/world/farm/farmSim";
import { mergePlaced, type Kit } from "./farmKit";
import { FX, LOOK, SIM, farmToast, loadFarm, pushFx, resetFarm, saveFarm, syncFarm, useFarm, type FxEvent } from "./farmState";
import { CROP_TEXT, cropName } from "./farmText";
import { farmSfx } from "./farmAudio";
import { VIL, loadVillage, villageCount, villageDay } from "./farmTalk";
import { helpWater, useFarmNet } from "./farmNetClient";
import { helpable } from "@/lib/world/farm/farmNet";
import { tutAct } from "./farmTut";

/** thời điểm tưới từng ô (giây, performance) → shader luống sẫm dần trong ~0,9 s */
export const WET_AT = new Map<string, number>();
/** ô đang diễn hoạt cảnh (luống bỏ qua, lớp FX vẽ riêng) */
export type TileAnim = { kind: "pop" | "wilt" | "die" | "plant"; t0: number; dur: number; model: string; x: number; z: number; r: number };
export const ANIM = new Map<string, TileAnim>();
export const KIT_REF: { kit: Kit | null } = { kit: null };
/** bận làm (khoá thao tác tới mốc này) + công cụ đang hiện trong tay */
export const BUSY = { until: 0, tool: "" as "" | "hoe" | "can" | "seed", toolUntil: 0 };

export const cropYaw = (x: number, z: number, crop: string) => ((x * 13.7 + z * 7.1) % 6.28) * (crop === "tomato" ? 0.15 : 1);
const lang = () => (useWorld.getState().lang === "vi" ? "vi" : "en");

function startAnim(kind: TileAnim["kind"], x: number, z: number, model: string, dur: number) {
  const crop = model.split("_")[1] ?? "";
  ANIM.set(cellKey(x, z), { kind, t0: performance.now(), dur, model, x, z, r: cropYaw(x, z, crop) });
  useFarm.setState((s) => ({ animTick: s.animTick + 1 }));
}

// ───────── sự kiện cây → hoạt cảnh + thông báo ─────────
let lastDryToast = -1e9;
function handleEvents(ev: SimEvent[]) {
  if (!ev.length) return;
  const reduced = fxReducedMotion();
  let ripe: CropId | null = null;
  let wilt: CropId | null = null;
  let die: { id: CropId; cause: string } | null = null;
  let dry = false;
  for (const e of ev) {
    const t = tileAt(SIM.s, e.x, e.z);
    // G5 (chơi thử mù 1/12): cây sẵn của ruộng bỏ hoang mà người chơi chưa từng gieo / tưới → vẫn diễn hoạt cảnh, KHÔNG báo
    const own = !!t?.crop?.mine;
    if (e.k === "stage" && t?.crop) {
      if (!reduced) startAnim("pop", e.x, e.z, `cr_${t.crop.id}_${e.stage}`, 520);
      pushFx({ k: "sparkle", x: e.x, y: farmGround(e.x, e.z) + PLOT_TOP + 0.25, z: e.z, at: performance.now() });
    } else if (e.k === "ripe") ripe = e.id;
    else if (e.k === "wilt") {
      if (own) wilt = e.id;
      if (!reduced) startAnim("wilt", e.x, e.z, `cr_${e.id}_wilt`, 900);
    } else if (e.k === "die") {
      if (own) die = { id: e.id, cause: e.cause };
      if (!reduced) startAnim("die", e.x, e.z, `cr_${e.id}_dead`, 900);
      pushFx({ k: "die", x: e.x, z: e.z, at: performance.now() });
    } else if (e.k === "dry" && own) dry = true;
  }
  if (die) {
    const n = cropName(die.id);
    if (die.cause === "season") farmToast(`${n.vi} chết vì không hợp mùa mới. Em nhổ để ủ phân nhé.`, `The new season was too much for your ${n.en.toLowerCase()}. Pull it up for compost.`, "bad", "skull");
    else farmToast(`Một cây ${n.vi.toLowerCase()} đã chết khô. Nhổ để ủ phân nhé.`, `A ${n.en.toLowerCase()} plant dried out and died. Pull it up for compost.`, "bad", "skull");
    sfx.miss();
  } else if (wilt) {
    const n = cropName(wilt);
    farmToast(`${n.vi} đang héo. Tưới ngay để cứu cây nhé.`, `Your ${n.en.toLowerCase()} is wilting! Water it now to save it.`, "warn", "wilt");
    sfx.ping("warn");
  } else if (ripe) {
    const n = cropName(ripe);
    farmToast(`${n.vi} chín rồi, thu hoạch thôi!`, `Your ${n.en.toLowerCase()} is ripe and ready to harvest!`, "good", "ripe");
    sfx.chime(1);
  } else if (dry && performance.now() - lastDryToast > 40000) {
    lastDryToast = performance.now();
    farmToast("Đất khô, cây ngừng lớn. Em tưới thêm nhé.", "The soil is dry, so your plants stopped growing. Time to water.", "info", "drop");
  }
}

// ───────── vòng thời gian + nhìn theo giờ + lưu ─────────
const LOOP = { lookAcc: 1, saveAcc: 0, late: -1, season: "" };
export function FarmLoop() {
  useEffect(() => {
    loadFarm();
    loadVillage();
    const s = SIM.s;
    LOOP.late = s.min >= 24 * 60 ? 2 : s.min >= LATE ? 1 : 0;
    LOOK.L = farmLook(SEASON_LOOK[seasonOf(s.day)], s.min);
    LOOK.rev++;
    const hide = () => document.visibilityState === "hidden" && saveFarm();
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", saveFarm);
    if (process.env.NODE_ENV !== "production")
      Object.assign(window, {
        __farmSim: SIM,
        __farmVil: VIL,
        /** bản dev: tua `h` giờ game (cây lớn / héo theo luật thật) */
        __farmSkip: (h: number) => {
          const ev: SimEvent[] = [];
          for (let k = 0; k < Math.round(h * 60 / 7.5); k++) tick(SIM.s, 5, ev);
          handleEvents(ev);
          syncFarm(true);
        },
        __farmSleep: () => sleepNow(),
        __farmSync: () => syncFarm(true),
        __farmReset: () => resetFarm(),
      });
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", saveFarm);
      saveFarm();
      pmotion.wade = 1;
    };
  }, []);
  useFrame((_, rawDt) => {
    if (!SIM.loaded) return;
    const dt = Math.min(0.1, rawDt);
    const st = useFarm.getState();
    const w = useWorld.getState();
    // thời gian chỉ trôi khi ĐANG CHƠI: đã vào game, thế giới hiện rõ (không màn chờ / lỗ sâu), không mở bảng
    const paused = !!st.panel || !!w.overlay || !worldVisible(useTransit.getState());
    const s = SIM.s;
    if (!paused) {
      const ev = tick(s, dt);
      handleEvents(ev);
      // nhắc giờ ngủ (công bằng: báo trước 2 lần rồi mới ngất)
      if (LOOP.late < 1 && s.min >= LATE) {
        LOOP.late = 1;
        farmToast("22 giờ rồi. Về nhà ngủ cho mai đủ sức làm đồng.", "It's 10 PM. Head home and sleep so you'll have energy tomorrow.", "info", "moon");
      }
      if (LOOP.late < 2 && s.min >= 24 * 60) {
        LOOP.late = 2;
        farmToast("Nửa đêm rồi. Còn thức lúc 2 giờ sáng, em sẽ ngất.", "It's midnight! Stay up past 2 AM and you'll pass out.", "warn", "moon");
      }
      if (mustFaint(s)) faint();
      syncFarm(ev.length > 0);
      LOOP.saveAcc += dt;
      if (LOOP.saveAcc > 12) {
        LOOP.saveAcc = 0;
        SIM.dirtyAt ||= performance.now();
      }
    }
    // tự lưu: 1,5 s sau thay đổi
    if (SIM.dirtyAt && performance.now() - SIM.dirtyAt > 1500) saveFarm();
    // nhìn theo giờ: 5 lần / giây (đổi rất chậm — không giật)
    const season = seasonOf(s.day);
    LOOP.lookAcc += rawDt;
    if (LOOP.lookAcc > 0.2 || LOOP.season !== season) {
      LOOP.lookAcc = 0;
      LOOP.season = season;
      LOOK.L = farmLook(SEASON_LOOK[season], s.min);
      LOOK.rev++;
    }
    // kiệt sức: đi chậm
    pmotion.wade = s.stamina <= 0 ? 0.62 : 1;
  });
  return null;
}

/** về trước cửa nhà (ngủ / ngất) */
function toHouse() {
  const w = useWorld.getState();
  w.player.set(HOUSE.x, farmGround(HOUSE.x, HOUSE.z + 4.3), HOUSE.z + 4.3);
  w.playerYaw = 0;
}
export function sleepNow() {
  communityNewDay();
  const ev: SimEvent[] = [];
  const rep = sleep(SIM.s, false, ev);
  handleSleepEvents(ev);
  LOOP.late = 0;
  toHouse();
  syncFarm(true);
  saveFarm();
  useFarm.setState({ panel: "day", report: rep });
  villageDay();
  sfx.chime(2);
}
function faint() {
  communityNewDay();
  const ev: SimEvent[] = [];
  const rep = sleep(SIM.s, true, ev);
  handleSleepEvents(ev);
  LOOP.late = 0;
  toHouse();
  syncFarm(true);
  saveFarm();
  useFarm.setState({ panel: "day", report: rep });
  villageDay();
}
/** sự kiện qua đêm: không diễn hoạt cảnh (đã ngủ), chỉ đổi trạng thái (báo cáo ngày hiện số liệu) */
function handleSleepEvents(ev: SimEvent[]) {
  void ev;
  ANIM.clear();
}

// ───────── dùng công cụ ─────────
const WATER_PROBE = [0.6, 1.1, 1.6];
export function nearWater(p: THREE.Vector3, yaw: number): boolean {
  for (const d of WATER_PROBE) if (waterAt(p.x + Math.sin(yaw) * d, p.z + Math.cos(yaw) * d) !== null) return true;
  // mép ao: quanh người trong 1,4 m
  return Math.hypot((p.x - POND.x) / POND.rx, (p.z - POND.z) / POND.rz) < 1 + 1.4 / POND.rz;
}

export function planFor(): { plan: Plan; x: number; z: number; canTill: boolean; refill: boolean; visit?: boolean } | null {
  const s = SIM.s;
  const w = useWorld.getState();
  const c = useFarm.getState().cell;
  const nw = nearWater(w.player, w.playerYaw);
  // F2 Ghé Vườn: ở vườn bạn chỉ TƯỚI HỘ được (ô có cây sống đang khô); múc nước vẫn được
  const v = useFarmNet.getState().visit;
  if (v && !(s.tool === "can" && nw && (!c || !c.tile))) {
    if (!c || !c.tile) return null;
    const ok = helpable(v.g, Math.round(c.x * 2), Math.round(c.z * 2)) >= 0;
    const why = (s.tool !== "can" ? "visit" : !ok ? "visit-wet" : s.can <= 0 ? "empty-can" : s.stamina < COST.water ? "stamina" : null) as Why;
    return { plan: { kind: "water", ok: !why, why, cost: COST.water }, x: c.x, z: c.z, canTill: false, refill: false, visit: true };
  }
  const refill = s.tool === "can" && nw && (!c || !tileAt(s, c.x, c.z));
  if (!c && !refill) return null;
  const x = c?.x ?? w.player.x;
  const z = c?.z ?? w.player.z;
  const canTill = c ? tillable(c.x, c.z) : false;
  return { plan: planAction(s, s.tool, x, z, canTill, refill), x, z, canTill, refill };
}

/** nhãn hành động (gợi ý nổi "[F] …" + nút dùng trên điện thoại) */
export function actionLabel(p: Plan, vi: boolean): string {
  const s = SIM.s;
  const seed = cropName(s.seed);
  switch (p.kind) {
    case "till":
      return vi ? "Cuốc đất" : "Till soil";
    case "water":
      return useFarmNet.getState().visit ? (vi ? "Tưới hộ" : "Help water") : vi ? "Tưới nước" : "Water";
    case "plant":
      return vi ? `Gieo hạt ${seed.vi.toLowerCase()}` : `Plant ${seed.en.toLowerCase()}`;
    case "harvest":
      return vi ? "Thu hoạch" : "Harvest";
    case "pull":
      return vi ? "Nhổ cây chết" : "Pull dead plant";
    case "fert":
      return vi ? "Bón phân ủ" : "Add compost";
    case "refill":
      return vi ? "Múc đầy bình" : "Fill the can";
    default:
      return vi ? "Xem ô" : "Inspect";
  }
}
/** vì sao không làm được (thông báo + rung đúng chỗ trên HUD) */
export function whyText(p: Plan): [string, string, "stamina" | "can" | "seed" | "other"] {
  const w = p.why as string | null;
  if (w === "visit") return ["Vườn của bạn: em chỉ tưới hộ được thôi. Cầm bình tưới (phím 2).", "This is a friend's garden: you can only help water. Hold the watering can (key 2).", "can"];
  if (w === "visit-wet") return ["Ô này không cần tưới (đất còn ẩm hoặc không có cây sống).", "This plot doesn't need water (still moist, or nothing alive).", "other"];
  switch (p.why) {
    case "stamina":
      return ["Hết sức rồi. Ăn rau củ trong giỏ hoặc về nhà ngủ nhé.", "You're out of energy. Eat something from your basket or go to sleep.", "stamina"];
    case "empty-can":
      return ["Bình hết nước rồi. Ra ao hay kênh múc thêm.", "Your watering can is empty. Refill it at the pond or the stream.", "can"];
    case "full-can":
      return ["Bình tưới đầy rồi.", "Your watering can is already full.", "can"];
    case "no-seed":
      return ["Hết loại hạt này. Mua thêm ở Sạp Cô Lam.", "You're out of these seeds. Buy more at Lam's stall.", "seed"];
    case "tilled":
      return ["Ô này xới rồi. Chọn túi hạt để gieo nhé.", "This plot is already tilled. Switch to seeds to plant.", "other"];
    case "planted":
      return ["Ô này có cây rồi.", "Something is already growing here.", "other"];
    case "untilled":
      return ["Em cuốc đất trước nhé.", "Till the soil first.", "other"];
    case "not-ready":
      return ["Cây chưa chín. Nhớ tưới mỗi ngày nhé.", "Not ripe yet. Keep watering it every day.", "other"];
    case "wilted-wait":
      return ["Cây đang héo. Tưới ngay nhé.", "This plant is wilting and needs water now.", "can"];
    case "no-compost":
      return ["Chưa có phân ủ. Nhổ cây chết để ủ phân.", "No compost yet. Pull up dead plants to make some.", "other"];
    default:
      return ["Không làm được ở đây.", "Nothing to do here.", "other"];
  }
}

const IMPACT: Record<string, { anim: () => void; at: number; dur: number; tool: "" | "hoe" | "can" | "seed" }> = {
  till: { anim: () => useWorld.getState().act("slash", 620, { name: "Sword_Attack", from: 0.12, speed: 1.35 }), at: 300, dur: 560, tool: "hoe" },
  water: { anim: () => useWorld.getState().act("cast", 760, { name: "Spell_Simple_Shoot", from: 0.0, speed: 0.9 }), at: 380, dur: 700, tool: "can" },
  plant: { anim: () => useWorld.getState().act("cast", 640, { name: "Interact", from: 0.05, speed: 1.3 }), at: 260, dur: 520, tool: "seed" },
  harvest: { anim: () => useWorld.getState().act("cast", 620, { name: "PickUp_Table", from: 0.15, speed: 1.6 }), at: 220, dur: 480, tool: "" },
  pull: { anim: () => useWorld.getState().act("cast", 620, { name: "PickUp_Table", from: 0.15, speed: 1.5 }), at: 260, dur: 540, tool: "" },
  fert: { anim: () => useWorld.getState().act("cast", 560, { name: "Interact", from: 0.05, speed: 1.3 }), at: 220, dur: 480, tool: "" },
  refill: { anim: () => useWorld.getState().act("cast", 640, { name: "PickUp_Table", from: 0.1, speed: 1.4 }), at: 300, dur: 560, tool: "can" },
};

export function denyMsg(vi: string, en: string, what: "stamina" | "can" | "seed" | "other") {
  farmToast(vi, en, "warn");
  useFarm.setState({ deny: { what, at: performance.now() } });
  sfx.miss();
}

export function doUse() {
  const now = performance.now();
  if (now < BUSY.until || useFarm.getState().panel) return;
  const f = planFor();
  const vi = lang() === "vi";
  if (!f) {
    const s = SIM.s;
    if (s.tool === "can") denyMsg("Đứng trước ô ruộng để tưới hoặc ra mép nước để múc.", "Stand facing a plot to water it, or at the water's edge to refill.", "other");
    else denyMsg("Đứng trước ô trong ruộng có rào để làm đất.", "Stand facing a plot inside the fenced field.", "other");
    return;
  }
  const { plan, x, z, canTill, refill } = f;
  if (!plan.ok) {
    const [a, b, what] = whyText(plan);
    denyMsg(a, b, what);
    return;
  }
  const w = useWorld.getState();
  if (!refill) w.playerYaw = Math.atan2(x - w.player.x, z - w.player.z);
  const im = IMPACT[plan.kind];
  if (!im) return;
  im.anim();
  BUSY.until = now + im.dur;
  BUSY.tool = im.tool;
  BUSY.toolUntil = now + im.dur + 80;
  const tool = SIM.s.tool;
  const y = farmGround(x, z) + PLOT_TOP;
  if (plan.kind === "water") {
    // tia nước bắt đầu trước khi chạm đất
    const p = w.player;
    const yaw = w.playerYaw;
    pushFx({ k: "water", x: p.x + Math.sin(yaw) * 0.5, y: p.y + 0.95, z: p.z + Math.cos(yaw) * 0.5, fx: x, fy: y, fz: z, at: now + 120 });
    window.setTimeout(() => farmSfx.water(0.7), 120);
  } else if (plan.kind === "till") farmSfx.lift();
  if (f.visit) {
    window.setTimeout(() => {
      const res = helpWater(x, z);
      if (res !== "ok") return;
      const t = performance.now();
      WET_AT.set(cellKey(x, z), t / 1000);
      pushFx({ k: "splash", x, y, z, at: t });
      pushFx({ k: "sparkle", x, y: y + 0.2, z, at: t + 250 });
    }, im.at);
    return;
  }
  window.setTimeout(() => {
    const r = act(SIM.s, tool, x, z, canTill, refill);
    if (!r.ok) return;
    tutAct(r.kind, x, z);
    const t = performance.now();
    switch (r.kind) {
      case "till":
        pushFx({ k: "dust", x, y: y - 0.05, z, at: t });
        farmSfx.hoe();
        break;
      case "water":
        WET_AT.set(cellKey(x, z), t / 1000);
        pushFx({ k: "splash", x, y, z, at: t });
        villageCount("water");
        if (r.saved) {
          farmToast("Cứu kịp rồi! Cây tươi lại, chỉ mất 1 sao.", "Saved just in time! It perked up, but lost one quality star.", "good", "drop");
          pushFx({ k: "sparkle", x, y: y + 0.2, z, at: t + 300 });
        }
        break;
      case "plant": {
        const id = SIM.s.tiles.find((tt) => Math.abs(tt.x - x) < 0.01 && Math.abs(tt.z - z) < 0.01)?.crop?.id ?? SIM.s.seed;
        startAnim("plant", x, z, `cr_${id}_1`, 420);
        pushFx({ k: "seed", x, y: y + 0.05, z, at: t });
        farmSfx.plant();
        if (r.warn === "late-season") {
          const n = cropName(id);
          const left = daysLeft(SIM.s.day);
          farmToast(
            `Cây ${n.vi.toLowerCase()} cần ${CROP_DEFS[id].days} ngày mới chín, mà mùa này chỉ còn ${left} ngày. Cây sẽ chết khi sang mùa.`,
            `Careful: ${n.en.toLowerCase()} needs ${CROP_DEFS[id].days} days to ripen, but only ${left} day${left === 1 ? "" : "s"} are left this season. It will die when the season changes.`,
            "bad",
            "calendar",
          );
        }
        break;
      }
      case "harvest":
      case "pull":
        if (r.gained) pushFx({ k: "fly", x, y: y + 0.15, z, item: r.gained.item, n: r.gained.n, at: t });
        if (r.kind === "harvest") {
          farmSfx.harvest(r.gained?.n ?? 1);
          villageCount("harvest", r.gained?.n ?? 1);
        } else farmSfx.pull();
        if (r.kind === "pull") pushFx({ k: "dust", x, y: y - 0.05, z, at: t });
        break;
      case "fert":
        pushFx({ k: "seed", x, y: y + 0.05, z, at: t });
        pushFx({ k: "sparkle", x, y: y + 0.15, z, at: t + 120 });
        sfx.rustle(0.5);
        break;
      case "refill": {
        const p = useWorld.getState().player;
        const yaw = useWorld.getState().playerYaw;
        pushFx({ k: "splash", x: p.x + Math.sin(yaw) * 1.0, y: p.y + 0.05, z: p.z + Math.cos(yaw) * 1.0, at: t });
        farmSfx.refill();
        farmToast("Múc đầy bình tưới rồi.", "Watering can filled.", "good", "drop");
        break;
      }
    }
    syncFarm(true);
  }, im.at);
}

/** nhãn ô nhắm (thẻ trạng thái trên HUD) */
export function tileInfo(x: number, z: number) {
  const t = tileAt(SIM.s, x, z);
  if (!t) return null;
  return { t, stage: t.crop ? stageOf(t.crop) : null, thirst: thirst(t) };
}

// ───────── lớp hiệu ứng ─────────
type P = { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; age: number; size: number; r: number; g: number; b: number; grav: number; floor: number };
const MAXP = 420;
const PARTS: P[] = [];
function emit(n: number, f: (i: number) => Partial<P> & { x: number; y: number; z: number }) {
  for (let i = 0; i < n; i++) {
    if (PARTS.length >= MAXP) PARTS.shift();
    const o = f(i);
    PARTS.push({ vx: 0, vy: 0, vz: 0, life: 0.8, age: 0, size: 0.06, r: 1, g: 1, b: 1, grav: 9.8, floor: -99, ...o });
  }
}
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const C = (h: string) => new THREE.Color(h);
const DUST = [C("#9a6a45"), C("#b07c54"), C("#c8a070")];
const WATER = [C("#cfeeff"), C("#8fd6f0"), C("#ffffff")];
const SPARK = [C("#fff6c8"), C("#ffe08a"), C("#e8ffd0")];

type Flyer = { item: string; t0: number; from: THREE.Vector3; mesh: THREE.Object3D };
function produceMesh(item: string): THREE.Object3D {
  const info = itemInfo(item);
  const g = new THREE.Group();
  const toon = (c: string) => new THREE.MeshToonMaterial({ color: c });
  const crop = info?.crop;
  if (info?.kind === "compost") {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.09, 0), toon("#6a503b"));
    g.add(m);
  } else if (info?.kind === "wood") {
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.32, 6), toon(i === 1 ? "#80604a" : "#a7744a"));
      b.rotation.z = Math.PI / 2;
      b.position.set(0, i * 0.045, (i - 1) * 0.04);
      g.add(b);
    }
  } else if (crop === "tomato") {
    g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.075, 1), toon("#e64838")));
    const k = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.03, 5), toon("#5daa45"));
    k.position.y = 0.075;
    g.add(k);
  } else if (crop === "cabbage") {
    g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.12, 1), toon("#c3e48a")));
  } else {
    const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.06, 1), toon("#f7f4ec"));
    b.scale.set(1, 1.7, 1);
    g.add(b);
    for (let i = 0; i < 3; i++) {
      const l = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.16, 4), toon("#74c24c"));
      l.position.set(Math.cos(i * 2.1) * 0.02, 0.15, Math.sin(i * 2.1) * 0.02);
      l.rotation.set(Math.cos(i * 2.1) * 0.4, 0, Math.sin(i * 2.1) * 0.4);
      g.add(l);
    }
  }
  return g;
}

export function FarmFxLayer({ bedMat }: { bedMat: THREE.Material | null }) {
  const { camera, size } = useThree();
  const pts = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MAXP * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aCol", new THREE.BufferAttribute(new Float32Array(MAXP * 4), 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aSize", new THREE.BufferAttribute(new Float32Array(MAXP), 1).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    const m = new THREE.ShaderMaterial({
      uniforms: { uPx: { value: 800 } },
      vertexShader: /* glsl */ `attribute vec4 aCol; attribute float aSize; uniform float uPx; varying vec4 vC;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = uPx * aSize / -mv.z; vC = aCol; }`,
      fragmentShader: /* glsl */ `varying vec4 vC; void main(){ vec2 q = gl_PointCoord - 0.5; float d = length(q); if (d > 0.5) discard;
        gl_FragColor = vec4(vC.rgb, vC.a * (1.0 - smoothstep(0.28, 0.5, d))); }`,
      transparent: true,
      depthWrite: false,
    });
    return { g, m };
  }, []);
  useEffect(
    () => () => {
      pts.g.dispose();
      pts.m.dispose();
    },
    [pts],
  );
  const animGroup = useRef<THREE.Group>(null);
  const flyGroup = useRef<THREE.Group>(null);
  const flyers = useRef<Flyer[]>([]);
  const animMeshes = useRef(new Map<string, THREE.Mesh>());
  const reduced = useMemo(() => fxReducedMotion(), []);
  const pending = useRef<FxEvent[]>([]);
  useEffect(
    () => () => {
      animMeshes.current.forEach((m) => m.geometry.dispose());
      animMeshes.current.clear();
      flyers.current = [];
      PARTS.length = 0;
      FX.length = 0;
    },
    [],
  );
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, rawDt) => {
    const dt = Math.min(0.05, rawDt);
    const now = performance.now();
    // nhận sự kiện (có thể hẹn giờ)
    while (FX.length) pending.current.push(FX.shift()!);
    const keep: FxEvent[] = [];
    for (const e of pending.current) {
      if (e.at > now) {
        keep.push(e);
        continue;
      }
      spawn(e);
    }
    pending.current = keep;
    // hạt
    const P = pts.g.getAttribute("position") as THREE.BufferAttribute;
    const A = pts.g.getAttribute("aCol") as THREE.BufferAttribute;
    const S = pts.g.getAttribute("aSize") as THREE.BufferAttribute;
    let n = 0;
    for (let i = PARTS.length - 1; i >= 0; i--) {
      const p = PARTS[i];
      p.age += dt;
      if (p.age >= p.life) {
        PARTS.splice(i, 1);
        continue;
      }
      p.vy -= p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < p.floor) {
        p.y = p.floor;
        p.vy *= -0.25;
        p.vx *= 0.6;
        p.vz *= 0.6;
      }
    }
    for (const p of PARTS) {
      const k = p.age / p.life;
      P.setXYZ(n, p.x, p.y, p.z);
      A.setXYZW(n, p.r, p.g, p.b, Math.min(1, (1 - k) * 1.6));
      S.setX(n, p.size * (1 - 0.4 * k));
      n++;
    }
    pts.g.setDrawRange(0, n);
    P.needsUpdate = A.needsUpdate = S.needsUpdate = true;
    pts.m.uniforms.uPx.value = size.height * 1.2;
    // cây diễn hoạt cảnh
    const kit = KIT_REF.kit;
    const ag = animGroup.current;
    if (ag && kit && bedMat) {
      let changed = false;
      for (const [key, a] of ANIM) {
        const k = (now - a.t0) / a.dur;
        let m = animMeshes.current.get(key);
        if (k >= 1) {
          ANIM.delete(key);
          if (m) {
            ag.remove(m);
            m.geometry.dispose();
            animMeshes.current.delete(key);
          }
          changed = true;
          continue;
        }
        if (!m) {
          const geo = mergePlaced(kit, [{ m: a.model, x: 0, y: 0, z: 0, r: a.r }], false);
          if (!geo) {
            ANIM.delete(key);
            changed = true;
            continue;
          }
          m = new THREE.Mesh(geo, bedMat);
          m.position.set(a.x, farmGround(a.x, a.z) + PLOT_TOP, a.z);
          ag.add(m);
          animMeshes.current.set(key, m);
        }
        const e = k;
        if (a.kind === "pop" || a.kind === "plant") {
          // 0,6 → 1,12 → 1 (lò xo tắt dần)
          const s = 1 + Math.sin(e * Math.PI * 1.5) * 0.18 * (1 - e) - (1 - Math.min(1, e * 4)) * 0.4;
          m.scale.set(s, s * (1 + 0.08 * Math.sin(e * 9) * (1 - e)), s);
          m.rotation.set(0, 0, 0);
        } else if (a.kind === "wilt") {
          // cây rủ xuống dần: dựng cao → gục, nghiêng nhẹ
          const d = 1 - Math.pow(1 - e, 3);
          m.scale.set(1, 1.3 - 0.3 * d + 0.06 * Math.sin(e * 12) * (1 - e), 1);
          m.rotation.set(0.22 * d, 0, 0.1 * d);
        } else {
          const d = 1 - Math.pow(1 - e, 2);
          m.scale.set(1 + 0.1 * d, 1.25 - 0.25 * d, 1 + 0.1 * d);
          m.rotation.set(0.3 * d, 0, -0.15 * d);
        }
      }
      if (changed) useFarm.setState((s) => ({ animTick: s.animTick + 1 }));
    }
    // nông sản bay vào giỏ
    const fg = flyGroup.current;
    if (fg) {
      for (let i = flyers.current.length - 1; i >= 0; i--) {
        const f = flyers.current[i];
        const t = (now - f.t0) / 1000;
        const T1 = reduced ? 0.15 : 0.42;
        const T2 = 0.5;
        if (t < T1) {
          // nảy lên + xoay
          const k = t / T1;
          f.mesh.position.set(f.from.x, f.from.y + Math.sin(k * Math.PI * 0.9) * 0.85 + k * 0.25, f.from.z);
          f.mesh.rotation.y += dt * 9;
          const s = 0.4 + 0.75 * Math.min(1, k * 3);
          f.mesh.scale.setScalar(s);
        } else if (t < T1 + T2) {
          // bay tới biểu tượng giỏ trên HUD (chiếu ngược toạ độ màn hình → điểm trước máy quay)
          const k = (t - T1) / T2;
          const ease = k * k * (3 - 2 * k);
          const el = document.querySelector("[data-farm-bag]");
          let tx = 0.85;
          let ty = 0.85;
          if (el) {
            const r = el.getBoundingClientRect();
            tx = ((r.left + r.width / 2) / size.width) * 2 - 1;
            ty = -(((r.top + r.height / 2) / size.height) * 2 - 1);
          }
          v.set(tx, ty, 0.2).unproject(camera);
          const dir = v.sub(camera.position).normalize();
          const target = camera.position.clone().addScaledVector(dir, 1.6);
          const start = new THREE.Vector3(f.from.x, f.from.y + 1.1, f.from.z);
          f.mesh.position.lerpVectors(start, target, ease);
          f.mesh.position.y += Math.sin(ease * Math.PI) * 0.4;
          f.mesh.scale.setScalar(1.15 * (1 - 0.75 * ease));
          f.mesh.rotation.y += dt * 12;
        } else {
          fg.remove(f.mesh);
          f.mesh.traverse((o) => {
            const mm = o as THREE.Mesh;
            if (mm.isMesh) {
              mm.geometry.dispose();
              (mm.material as THREE.Material).dispose();
            }
          });
          flyers.current.splice(i, 1);
          useFarm.setState({ bagBump: performance.now() });
        }
      }
    }
  });
  function spawn(e: FxEvent) {
    const red = reduced ? 0.4 : 1;
    switch (e.k) {
      case "dust":
        emit(Math.round(18 * red), () => {
          const c = DUST[Math.floor(Math.random() * 3)];
          const a = Math.random() * Math.PI * 2;
          const sp = rand(0.6, 1.8);
          return { x: e.x + rand(-0.2, 0.2), y: e.y + 0.12, z: e.z + rand(-0.2, 0.2), vx: Math.cos(a) * sp, vy: rand(1.4, 3.2), vz: Math.sin(a) * sp, life: rand(0.45, 0.8), size: rand(0.07, 0.13), r: c.r, g: c.g, b: c.b, floor: e.y + 0.08 };
        });
        break;
      case "water": {
        // tia nước: 26 giọt theo cung parabol từ vòi bình tới ô
        const T = 0.42;
        const vx = (e.fx - e.x) / T;
        const vz = (e.fz - e.z) / T;
        const vy = (e.fy - e.y + 0.5 * 9.8 * T * T) / T;
        for (let i = 0; i < Math.round(26 * red); i++) {
          const delay = i * 0.016;
          window.setTimeout(() => {
            const c = WATER[i % 3];
            emit(1, () => ({ x: e.x + rand(-0.03, 0.03), y: e.y, z: e.z + rand(-0.03, 0.03), vx: vx * rand(0.92, 1.06), vy: vy * rand(0.95, 1.04), vz: vz * rand(0.92, 1.06), life: T + 0.05, size: rand(0.045, 0.07), r: c.r, g: c.g, b: c.b, floor: e.fy }));
          }, delay * 1000);
        }
        break;
      }
      case "splash":
        emit(Math.round(16 * red), () => {
          const c = WATER[Math.floor(Math.random() * 3)];
          const a = Math.random() * Math.PI * 2;
          return { x: e.x, y: e.y + 0.05, z: e.z, vx: Math.cos(a) * rand(0.5, 1.4), vy: rand(1.2, 2.4), vz: Math.sin(a) * rand(0.5, 1.4), life: rand(0.35, 0.6), size: rand(0.05, 0.08), r: c.r, g: c.g, b: c.b, floor: e.y };
        });
        break;
      case "seed":
        emit(Math.round(10 * red), () => {
          const a = Math.random() * Math.PI * 2;
          return { x: e.x, y: e.y + 0.35, z: e.z, vx: Math.cos(a) * 0.4, vy: rand(-0.4, 0.6), vz: Math.sin(a) * 0.4, life: 0.5, size: 0.05, r: 0.94, g: 0.87, b: 0.62, floor: e.y };
        });
        break;
      case "sparkle":
        emit(Math.round(12 * red), () => {
          const c = SPARK[Math.floor(Math.random() * 3)];
          const a = Math.random() * Math.PI * 2;
          return { x: e.x + Math.cos(a) * 0.25, y: e.y, z: e.z + Math.sin(a) * 0.25, vx: Math.cos(a) * 0.3, vy: rand(0.6, 1.4), vz: Math.sin(a) * 0.3, life: rand(0.6, 0.9), size: rand(0.06, 0.1), r: c.r, g: c.g, b: c.b, grav: 0.6 };
        });
        break;
      case "die":
        emit(Math.round(10 * red), () => {
          const a = Math.random() * Math.PI * 2;
          return { x: e.x, y: farmGround(e.x, e.z) + PLOT_TOP + 0.3, z: e.z, vx: Math.cos(a) * 0.5, vy: rand(0.2, 0.9), vz: Math.sin(a) * 0.5, life: 0.9, size: 0.07, r: 0.42, g: 0.31, b: 0.22, grav: 2.5, floor: farmGround(e.x, e.z) + PLOT_TOP };
        });
        break;
      case "fly": {
        const fg = flyGroup.current;
        if (!fg) break;
        for (let i = 0; i < Math.min(3, e.n); i++) {
          const mesh = produceMesh(e.item);
          const from = new THREE.Vector3(e.x + (i - (e.n - 1) / 2) * 0.12, e.y, e.z);
          mesh.position.copy(from);
          fg.add(mesh);
          flyers.current.push({ item: e.item, t0: performance.now() + i * 90, from, mesh });
        }
        break;
      }
      default:
        break;
    }
  }
  return (
    <>
      <points name="perf:farmfx" geometry={pts.g} material={pts.m} frustumCulled={false} renderOrder={8} />
      <group ref={animGroup} />
      <group ref={flyGroup} />
    </>
  );
}

// ───────── biểu tượng trạng thái nổi trên ô ─────────
/** atlas 4 ô (canvas, vẽ một lần): 0 giọt nước · 1 giọt cam có "!" · 2 lá héo đỏ · 3 giỏ chín vàng */
function markerAtlas(): THREE.CanvasTexture {
  const S = 128;
  const c = document.createElement("canvas");
  c.width = S * 4;
  c.height = S;
  const g = c.getContext("2d")!;
  const bubble = (i: number, fill: string, ring: string) => {
    const cx = i * S + S / 2;
    g.beginPath();
    g.arc(cx, S / 2 - 6, 46, 0, Math.PI * 2);
    g.fillStyle = ring;
    g.fill();
    g.beginPath();
    g.arc(cx, S / 2 - 6, 39, 0, Math.PI * 2);
    g.fillStyle = fill;
    g.fill();
    // đuôi bong bóng
    g.beginPath();
    g.moveTo(cx - 12, S / 2 + 34);
    g.lineTo(cx, S - 6);
    g.lineTo(cx + 12, S / 2 + 34);
    g.fillStyle = ring;
    g.fill();
  };
  const drop = (cx: number, cy: number, r: number, col: string) => {
    g.beginPath();
    g.moveTo(cx, cy - r * 1.6);
    g.bezierCurveTo(cx + r * 1.1, cy - r * 0.3, cx + r, cy + r, cx, cy + r);
    g.bezierCurveTo(cx - r, cy + r, cx - r * 1.1, cy - r * 0.3, cx, cy - r * 1.6);
    g.fillStyle = col;
    g.fill();
  };
  bubble(0, "#eaf7ff", "#2f6fae");
  drop(S * 0.5, S / 2 - 2, 18, "#3d9be0");
  bubble(1, "#fff1dc", "#c8641e");
  drop(S * 1.5 - 8, S / 2 - 2, 16, "#3d9be0");
  g.fillStyle = "#e0571c";
  g.fillRect(S * 1.5 + 14, S / 2 - 30, 9, 26);
  g.fillRect(S * 1.5 + 14, S / 2 + 2, 9, 9);
  bubble(2, "#ffe4de", "#b3261e");
  g.strokeStyle = "#a99a4a";
  g.lineWidth = 9;
  g.lineCap = "round";
  g.beginPath();
  g.moveTo(S * 2.5 - 18, S / 2 + 18);
  g.quadraticCurveTo(S * 2.5, S / 2 - 30, S * 2.5 + 20, S / 2 + 6);
  g.stroke();
  drop(S * 2.5 + 22, S / 2 + 18, 7, "#3d9be0");
  bubble(3, "#fff8d8", "#c99a12");
  g.fillStyle = "#f2c14e";
  g.beginPath();
  for (let k = 0; k < 10; k++) {
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    const r = k % 2 ? 12 : 27;
    g.lineTo(S * 3.5 + Math.cos(a) * r, S / 2 - 6 + Math.sin(a) * r);
  }
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function TileMarkers() {
  const tiles = useFarm((s) => s.tiles);
  const ver = useFarm((s) => s.ver);
  const plan = useFarm((s) => s.plan);
  const { geo, mat } = useMemo(() => {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute("aP", new THREE.InstancedBufferAttribute(new Float32Array(256 * 4), 4));
    g.instanceCount = 0;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    const m = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: markerAtlas() }, uT: { value: 0 }, uScale: { value: 0.42 }, uPl: { value: new THREE.Vector3() }, uFar: { value: 14 } },
      vertexShader: /* glsl */ `attribute vec4 aP; uniform float uT; uniform float uScale; uniform vec3 uPl; uniform float uFar; varying vec2 vUv; varying float vA;
        void main(){
          vec3 c = aP.xyz;
          float d = length(c.xz - uPl.xz);
          vA = 1.0 - smoothstep(uFar - 3.0, uFar, d);
          float pulse = aP.w >= 1.0 && aP.w < 3.0 ? 0.12 * sin(uT * 5.0) : 0.0;
          c.y += 0.06 * sin(uT * 2.2 + c.x * 1.3 + c.z);
          vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          float s = uScale * (1.0 + pulse);
          vec3 p = c + right * position.x * s + up * position.y * s;
          vUv = vec2((uv.x + aP.w) / 4.0, uv.y);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `uniform sampler2D uTex; varying vec2 vUv; varying float vA;
        void main(){ vec4 t = texture2D(uTex, vUv); if (t.a * vA < 0.02) discard; gl_FragColor = vec4(t.rgb, t.a * vA); }`,
      transparent: true,
      depthWrite: false,
      depthTest: false,
    });
    return { geo: g, mat: m };
  }, []);
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
      (mat.uniforms.uTex.value as THREE.Texture).dispose();
    },
    [geo, mat],
  );
  useEffect(() => {
    const A = geo.getAttribute("aP") as THREE.InstancedBufferAttribute;
    let n = 0;
    const v = useFarmNet.getState().visit;
    // F2: ở vườn bạn — giọt nước trên ô tưới hộ được, lá đỏ trên cây đang héo, sao trên cây chín
    const list = v
      ? v.g.t.filter((r) => r[3] && !(r[6] & 4)).map((r) => ({ x: r[0] / 2, z: r[1] / 2, crop: CROP_IDS[r[3] - 1], st: r[6] & 2 ? "wilt" : String(r[4]), icon: r[2] <= 20 ? (r[6] & 2 ? 2 : 0) : r[4] === 5 && !(r[6] & 2) ? 3 : -1 }))
      : SIM.s.tiles.flatMap((t) => {
          const c = t.crop;
          if (!c || c.dead) return [];
          const th = thirst(t);
          const st = stageOf(c);
          return [{ x: t.x, z: t.z, crop: c.id, st: st as string, icon: th >= 3 ? 2 : th === 2 ? 1 : th === 1 ? 0 : st === "5" ? 3 : -1 }];
        });
    for (const t of list) {
      if (n >= 256) break;
      if (t.icon < 0) continue;
      const h = t.st === "1" || t.st === "2" ? 0.55 : t.crop === "tomato" ? 1.15 : 0.85;
      A.setXYZW(n++, t.x, farmGround(t.x, t.z) + PLOT_TOP + h, t.z, t.icon);
    }
    A.needsUpdate = true;
    geo.instanceCount = n;
  }, [geo, tiles, ver]);
  const reduced = useMemo(() => fxReducedMotion(), []);
  useFrame((_, dt) => {
    if (!reduced) mat.uniforms.uT.value += dt;
    mat.uniforms.uPl.value.copy(useWorld.getState().player);
    mat.uniforms.uFar.value = plan ? 60 : 14;
    mat.uniforms.uScale.value = plan ? 0.6 : 0.42;
  });
  return <mesh name="perf:markers" geometry={geo} material={mat} frustumCulled={false} renderOrder={9} />;
}

// ───────── công cụ trong tay ─────────
/**
 * Mô hình công cụ theo hệ trục NẮM TAY (như vũ khí ở player/Avatar.tsx placeHeld): +Y = trục cán đi ra từ phía ngón cái,
 * +Z = hướng các ngón (cổ tay → gốc ngón giữa), gốc = lòng bàn tay. Cuốc: cán xuyên nắm tay, lưỡi ở đầu trên chĩa về phía mu
 * bàn tay (−Z) → khi bổ xuống lưỡi cắm vào đất; bình tưới: quai trong lòng bàn tay, thân treo dưới, vòi theo hướng ngón;
 * túi hạt: trong lòng bàn tay.
 */
function toolModel(kind: "hoe" | "can" | "seed"): THREE.Group {
  const g = new THREE.Group();
  const toon = (c: string) => new THREE.MeshToonMaterial({ color: c });
  if (kind === "hoe") {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.021, 1.0, 6), toon("#c8955b"));
    h.position.y = 0.26;
    g.add(h);
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, 0.08), toon("#6b4a33"));
    neck.position.set(0, 0.74, -0.03);
    g.add(neck);
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.2, 0.018), toon("#8a929c"));
    b.position.set(0, 0.66, -0.085);
    b.rotation.x = 0.18;
    g.add(b);
  } else if (kind === "can") {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 0.17, 12), toon("#5b8fb8"));
    body.position.y = -0.16;
    g.add(body);
    const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.02, 0.26, 6), toon("#4a7aa0"));
    sp.position.set(0, -0.12, 0.17);
    sp.rotation.x = 1.05;
    g.add(sp);
    const rose = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.012, 0.03, 8), toon("#3e6a8e"));
    rose.position.set(0, -0.06, 0.28);
    rose.rotation.x = 1.05;
    g.add(rose);
    const hd = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.011, 5, 12, Math.PI), toon("#3e6a8e"));
    hd.rotation.y = Math.PI / 2;
    hd.position.y = -0.075;
    g.add(hd);
  } else {
    const bag = new THREE.Mesh(new THREE.IcosahedronGeometry(0.065, 1), toon("#cfae80"));
    bag.scale.set(1, 1.15, 0.9);
    bag.position.z = 0.02;
    g.add(bag);
    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.008, 4, 10), toon("#8a5a3a"));
    tie.rotation.x = Math.PI / 2;
    tie.position.set(0, 0.07, 0.02);
    g.add(tie);
  }
  g.matrixAutoUpdate = false;
  return g;
}
/** vị trí cầm (m dọc cán, tính từ lòng bàn tay về phía gốc cán) */
const GRIP: Record<"hoe" | "can" | "seed", number> = { hoe: 0.0, can: 0, seed: 0 };
const H = { P: new THREE.Vector3(), F: new THREE.Vector3(), T: new THREE.Vector3(), X: new THREE.Vector3(), Z: new THREE.Vector3(), M: new THREE.Matrix4(), R: new THREE.Matrix4() };
type HandBones = { self: THREE.Object3D; hand: THREE.Object3D; mid: THREE.Object3D | null; thumb: THREE.Object3D | null };
/** tay cầm theo động tác (UAL): bổ cuốc = tay phải; rót nước (Spell_Simple_Shoot) / gieo (Interact) vươn TAY TRÁI → bình, túi hạt ở tay trái */
const TOOL_HAND: Record<"hoe" | "can" | "seed", "R" | "L"> = { hoe: "R", can: "L", seed: "L" };
function findHand(self: THREE.Object3D, side: "R" | "L" = "R"): HandBones | null {
  let hand: THREE.Object3D | null = null;
  const re = side === "R" ? /(^|_|\.|:)(r(ight)?_?hand|hand_?r|righthand|J_Bip_R_Hand)$/i : /(^|_|\.|:)(l(eft)?_?hand|hand_?l|lefthand|J_Bip_L_Hand)$/i;
  self.traverse((o) => {
    if (!hand && re.test(o.name)) hand = o;
  });
  if (!hand) return null;
  let mid: THREE.Object3D | null = null;
  let thumb: THREE.Object3D | null = null;
  (hand as THREE.Object3D).traverse((o) => {
    if (!mid && /middle.*(1|proximal)$/i.test(o.name)) mid = o;
    if (!thumb && /thumb.*(2|proximal)$/i.test(o.name)) thumb = o;
  });
  if (!thumb)
    (hand as THREE.Object3D).traverse((o) => {
      if (!thumb && /thumb/i.test(o.name)) thumb = o;
    });
  return { self, hand, mid, thumb };
}
export function HandTool() {
  const models = useMemo(() => ({ hoe: toolModel("hoe"), can: toolModel("can"), seed: toolModel("seed") }), []);
  const root = useRef<THREE.Group>(null);
  const bones = useRef<Record<"R" | "L", HandBones | null>>({ R: null, L: null });
  useEffect(
    () => () => {
      Object.values(models).forEach((g) => {
        g.removeFromParent();
        g.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) {
            m.geometry.dispose();
            (m.material as THREE.Material).dispose();
          }
        });
      });
    },
    [models],
  );
  useFrame(() => {
    const self = CAM.self as THREE.Object3D | null;
    const r = root.current;
    if (!r) return;
    if (r.children.length === 0) for (const g of Object.values(models)) r.add(g);
    const now = performance.now();
    const on = now < BUSY.toolUntil ? BUSY.tool : "";
    if (!on || !self) {
      for (const g of Object.values(models)) g.visible = false;
      return;
    }
    const side = TOOL_HAND[on];
    const cur = bones.current[side];
    if (!cur || cur.self !== self || !cur.hand.parent) bones.current[side] = findHand(self, side);
    const b = bones.current[side];
    for (const [k, g] of Object.entries(models)) g.visible = k === on && !!b;
    if (!b) return;
    self.updateWorldMatrix(true, true);
    const { P, F, T, X, Z, M } = H;
    b.hand.getWorldPosition(P);
    if (b.mid) F.copy(b.mid.getWorldPosition(X)).sub(P).normalize();
    else F.set(0, -1, 0);
    if (b.thumb) T.copy(b.thumb.getWorldPosition(X)).sub(P);
    else T.set(0, 1, 0);
    T.addScaledVector(F, -T.dot(F));
    if (T.lengthSq() < 1e-6) T.set(0, 1, 0).addScaledVector(F, -F.y);
    T.normalize();
    X.crossVectors(T, F).normalize();
    Z.crossVectors(X, T).normalize();
    M.makeBasis(X, T, Z);
    // lòng bàn tay ≈ cổ tay + 4,5 cm theo hướng ngón
    const g = models[on];
    const grip = GRIP[on];
    M.setPosition(P.x + F.x * 0.045 - T.x * grip, P.y + F.y * 0.045 - T.y * grip, P.z + F.z * 0.045 - T.z * grip);
    // bình tưới: nghiêng vòi xuống khi đang rót (nửa sau động tác)
    if (on === "can") {
      const t = 1 - Math.max(0, (BUSY.toolUntil - now) / 780);
      H.R.makeRotationX(0.55 * Math.sin(Math.min(1, t * 1.6) * Math.PI));
      M.multiply(H.R);
    }
    g.matrix.copy(M);
    g.matrixWorldNeedsUpdate = true;
  });
  return <group ref={root} name="perf:handtool" />;
}

export function dayText(day: number, min: number, vi: boolean) {
  const s = seasonOf(day);
  const name = SEASON_LOOK[s].name[vi ? "vi" : "en"];
  return { season: s, name, dayN: (day % 7) + 1, clock: clockText(min) };
}
export { CROP_TEXT };
