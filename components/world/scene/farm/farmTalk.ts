"use client";
/**
 * Làng Bến Mây · F1.5 — trạng thái làng ở client: tình bạn + Bảng Việc Làng (lib/world/farm/farmVillage.ts, lưu riêng
 * `world.farm.village.v1`), vị trí NPC mỗi khung (NPC_LIVE, ngoài React), và kịch bản hộp thoại (useTalk): câu NPC chạy chữ →
 * lựa chọn (trò chuyện / tặng quà / giao việc / mua bán / tạm biệt) → hỏi đáp có lựa chọn → phản ứng quà.
 * Thời gian game dừng khi đang nói chuyện (panel "talk" — farmPlay FarmLoop).
 */
import { create } from "zustand";
import { useWorld } from "../../store";
import { NPCS, NPC_IDS, hearts, type NpcId, type NpcPose } from "@/lib/world/farm/farmNpc";
import { LINES, CHOICE, type Line } from "@/lib/world/farm/farmLines";
import { VILLAGE_KEY, completeQuest, countAct, ensureDay, giveGift, newVillage, parseVillage, questsFor, talkTo, type Quest, type VillageState } from "@/lib/world/farm/farmVillage";
import { CROP_TEXT } from "./farmText";
import { SIM, farmToast, syncFarm, useFarm } from "./farmState";
import { farmSfx } from "./farmAudio";
import { seasonOf } from "@/lib/world/farm/farmSim";

// ───────── trạng thái làng (lưu) ─────────
export const VIL: { v: VillageState; loaded: boolean } = { v: newVillage(), loaded: false };
export function loadVillage() {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(VILLAGE_KEY);
  } catch {
    /* riêng tư */
  }
  VIL.v = parseVillage(raw) ?? newVillage();
  VIL.loaded = true;
  villageDay();
}
export function saveVillage() {
  if (!VIL.loaded) return;
  try {
    localStorage.setItem(VILLAGE_KEY, JSON.stringify(VIL.v));
  } catch {
    /* đầy */
  }
}
/** gọi khi sang ngày / lúc nạp: bảng việc mới; báo việc hết hạn */
export function villageDay() {
  const s = SIM.s;
  const expired = ensureDay(VIL.v, s.day, seasonOf(s.day));
  if (expired) farmToast(`${expired} việc làng hôm qua chưa xong đã hết hạn.`, `${expired} village job${expired > 1 ? "s" : ""} from yesterday expired.`, "warn", "calendar");
  saveVillage();
  useVillage.setState((x) => ({ rev: x.rev + 1 }));
}
/** đếm việc vừa làm (tưới / thu / bán) cho Bảng Việc Làng */
export function villageCount(kind: "water" | "harvest" | "sold", n = 1) {
  if (!VIL.loaded) return;
  countAct(VIL.v, kind, n);
  saveVillage();
  useVillage.setState((x) => ({ rev: x.rev + 1 }));
}

/** vị trí NPC mỗi khung (farmNpcs ghi, farmNearby đọc) */
export const NPC_LIVE = new Map<NpcId, NpcPose & { y: number; shown: boolean }>();

// ───────── hộp thoại ─────────
export type Choice = { id: string; label: Line; tone?: "gold" | "soft" | "quest"; run: () => void };
export type TalkState = {
  npc: NpcId;
  /** câu đang hiện */
  line: Line;
  /** câu còn chờ (bấm Tiếp) */
  queue: Line[];
  choices: Choice[] | null;
  /** đang chọn quà */
  gift: boolean;
  /** nét mặt chân dung: 0 thường · 1 vui · 2 buồn */
  mood: 0 | 1 | 2;
  /** hiệu ứng tim (+điểm) */
  pop: { n: number; up: boolean; at: number } | null;
  seq: number;
};
export const useVillage = create<{ talk: TalkState | null; rev: number; bubble: Partial<Record<NpcId, { text: Line; at: number }>> }>(() => ({ talk: null, rev: 0, bubble: {} }));

/** việc "gặp người": người được gặp nhận lời nhắn */
const RELAY: Record<NpcId, Line> = {
  lam: { vi: "Ủa, {who} nhờ em sang hỏi thăm cô à? Cô cảm ơn em!", en: "Oh, {who} asked you to check on me? Thank you!" },
  thoc: { vi: "À, {who} nhờ cháu sang à? Ta hiểu rồi. Cảm ơn cháu.", en: "{who} sent you? Mm, I understand. Thanks." },
  gao: { vi: "{who} nhờ anh chị đi tìm em hả? Em ở đây nè!", en: "{who} asked you to find me? Here I am!" },
  tung: { vi: "{who} nhắn chú à? Chú nghe rồi. Cảm ơn cháu!", en: "A message from {who}? Got it. Thanks, kid." },
  gio: { vi: "{who} nhờ cháu sang thăm bà à? Gió đưa tin vui về rồi.", en: "{who} asked you to visit me? The wind brings good news." },
};
const pick = <T>(a: T[], k: number) => a[((k % a.length) + a.length) % a.length];
const vi = () => useWorld.getState().lang === "vi";
/** lượt chuyện hằng ngày: đổi theo ngày + số lần đã nói */
const turn = new Map<NpcId, number>();

function setTalk(p: Partial<TalkState>) {
  // seq chỉ tăng khi đổi CÂU (chữ chạy lại từ đầu); mở / đóng lựa chọn hay bảng quà không làm chữ chạy lại
  useVillage.setState((s) => (s.talk ? { talk: { ...s.talk, ...p, seq: s.talk.seq + (p.line ? 1 : 0) } } : s));
}
export function openTalk(id: NpcId) {
  if (!VIL.loaded) loadVillage();
  const s = SIM.s;
  villageDay();
  const L = LINES[id];
  const r = talkTo(VIL.v, id, s.day);
  const tier = Math.min(2, Math.floor(hearts(VIL.v.fr[id].p) / 2));
  const k = (turn.get(id) ?? s.day) + 1;
  turn.set(id, k);
  const first = r.met ? pick(L.talk[tier], k) : L.intro;
  const queue: Line[] = [];
  // việc "gặp người" hoàn thành ngay khi nói chuyện với người cần gặp
  for (const { q } of questsFor(VIL.v, s, id)) {
    if (q.kind !== "talk") continue;
    const d = completeQuest(VIL.v, s, q.id, id);
    if (d.ok) {
      const rl = RELAY[id];
      queue.push({ vi: rl.vi.replace("{who}", NPCS[q.npc].name.vi), en: rl.en.replace("{who}", NPCS[q.npc].name.en) });
      rewardToast(q, d.coins ?? 0, d.seeds);
    }
  }
  saveVillage();
  syncFarm(true);
  useFarm.setState({ panel: "talk" });
  useVillage.setState({ talk: { npc: id, line: first, queue, choices: null, gift: false, mood: r.met ? 0 : 1, pop: r.gain ? { n: r.gain, up: false, at: performance.now() } : null, seq: 0 } });
  farmSfx.talkOpen(NPCS[id].voice);
}
/** bấm "Tiếp": hết câu → hiện lựa chọn */
export function talkNext() {
  const t = useVillage.getState().talk;
  if (!t) return;
  if (t.queue.length) {
    const [line, ...rest] = t.queue;
    setTalk({ line, queue: rest, choices: null });
    return;
  }
  if (!t.choices) setTalk({ choices: menu(t.npc) });
}
export function closeTalk() {
  const t = useVillage.getState().talk;
  if (t) {
    const b = LINES[t.npc].bye;
    useVillage.setState((s) => ({ talk: null, bubble: { ...s.bubble, [t.npc]: { text: b, at: performance.now() } } }));
  }
  if (useFarm.getState().panel === "talk") useFarm.setState({ panel: null });
}

function rewardToast(q: Quest, coins: number, seeds?: { crop: string; n: number }) {
  const sv = seeds ? CROP_TEXT[seeds.crop as keyof typeof CROP_TEXT] : null;
  farmToast(
    `Xong việc của ${NPCS[q.npc].name.vi}! +${coins} xu${seeds && sv ? `, +${seeds.n} hạt ${sv.vi.toLowerCase()}` : ""}`,
    `Job done for ${NPCS[q.npc].name.en}! +${coins} coins${seeds && sv ? `, +${seeds.n} ${sv.en.toLowerCase()} seeds` : ""}`,
    "good",
    "ripe",
  );
  farmSfx.questDone();
}

/** menu lựa chọn sau câu chuyện */
function menu(id: NpcId): Choice[] {
  const s = SIM.s;
  const out: Choice[] = [];
  for (const { q, ready } of questsFor(VIL.v, s, id)) {
    if (q.kind === "talk") continue;
    out.push({
      id: `q:${q.id}`,
      tone: "quest",
      label: questVerb(q, ready),
      run: () => {
        if (!ready) {
          setTalk({ line: notYet(id, q), choices: null, mood: 0 });
          return;
        }
        const d = completeQuest(VIL.v, s, q.id, id);
        if (!d.ok) return;
        saveVillage();
        syncFarm(true);
        rewardToast(q, d.coins ?? 0, d.seeds);
        setTalk({ line: LINES[id].thanks, choices: null, mood: 1, pop: { n: d.points ?? 0, up: false, at: performance.now() } });
        useVillage.setState((x) => ({ rev: x.rev + 1 }));
      },
    });
  }
  const tier = hearts(VIL.v.fr[id].p);
  const topics = LINES[id].topics.filter((t) => t.min <= tier);
  out.push({
    id: "chat",
    label: CHOICE.chat,
    run: () => {
      const k = (turn.get(id) ?? 0) + 1;
      turn.set(id, k);
      const topic = topics.length && k % 2 === 1 ? pick(topics, Math.floor(k / 2)) : null;
      if (!topic) {
        const t = Math.min(2, Math.floor(tier / 2));
        setTalk({ line: pick(LINES[id].talk[t], k + 1), choices: null, mood: 0 });
        return;
      }
      setTalk({
        line: topic.ask,
        mood: 0,
        choices: topic.replies.map((r, i) => ({
          id: `r${i}`,
          label: r.you,
          tone: "soft" as const,
          run: () => setTalk({ line: r.react, choices: null, mood: 1 }),
        })),
      });
    },
  });
  out.push({ id: "gift", label: CHOICE.gift, run: () => setTalk({ gift: true, choices: null }) });
  if (id === "lam")
    out.push({
      id: "shop",
      label: CHOICE.shop,
      tone: "gold",
      run: () => {
        useVillage.setState({ talk: null });
        useFarm.setState({ panel: "shop" });
      },
    });
  out.push({ id: "bye", label: CHOICE.bye, run: closeTalk });
  return out;
}
function questVerb(q: Quest, ready: boolean): Line {
  if (q.kind === "deliver") {
    const c = CROP_TEXT[q.crop!];
    return ready ? { vi: `Giao ${q.n} ${c.vi.toLowerCase()}`, en: `Hand over ${q.n} ${c.en.toLowerCase()}` } : { vi: `Việc ${c.vi.toLowerCase()} (chưa đủ)`, en: `${c.en} job (not enough yet)` };
  }
  return ready ? { vi: "Báo xong việc", en: "Report the job done" } : { vi: "Việc nhờ (chưa xong)", en: "The job (not done yet)" };
}
function notYet(id: NpcId, q: Quest): Line {
  void id;
  if (q.kind === "deliver") {
    const c = CROP_TEXT[q.crop!];
    return { vi: `Chưa đủ đâu. Cần ${q.n} ${c.vi.toLowerCase()}${q.q ? ` từ ${q.q + 1} sao` : ""} cơ.`, en: `Not enough yet. I need ${q.n} ${c.en.toLowerCase()}${q.q ? ` of ${q.q + 1} stars or better` : ""}.` };
  }
  return { vi: "Việc chưa xong mà. Làm tiếp đi nhé.", en: "That's not finished yet. Keep at it." };
}

/** tặng món `item` (từ bảng chọn quà trong hộp thoại) */
export function talkGift(item: string) {
  const t = useVillage.getState().talk;
  if (!t) return;
  const s = SIM.s;
  const r = giveGift(VIL.v, s, t.npc, item, s.day);
  if (!r.ok) {
    if (r.why === "already") setTalk({ line: LINES[t.npc].giftAgain, gift: false, mood: 0 });
    return;
  }
  saveVillage();
  syncFarm(true);
  const line = LINES[t.npc].gift[r.taste!];
  setTalk({ line, gift: false, choices: null, mood: r.taste === "dislike" ? 2 : 1, pop: { n: r.gain ?? 0, up: !!r.heartUp, at: performance.now() } });
  if (r.taste === "love" || r.heartUp) farmSfx.friendUp();
  else if (r.taste === "dislike") farmSfx.deny();
  else farmSfx.coin(1);
}
export function cancelGift() {
  setTalk({ gift: false });
}

/** bong bóng chào (khi đi ngang) — theo buổi */
export function greetLine(id: NpcId, min: number, k: number): Line {
  const g = LINES[id].greet;
  return pick(min < 11 * 60 ? g.morning : min < 17 * 60 ? g.day : g.evening, k);
}
export function sayBubble(id: NpcId, text: Line) {
  useVillage.setState((s) => ({ bubble: { ...s.bubble, [id]: { text, at: performance.now() } } }));
}
export const npcName = (id: NpcId) => NPCS[id].name[vi() ? "vi" : "en"];
export { NPC_IDS };
