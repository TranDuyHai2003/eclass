"use client";
/**
 * Máy chủ giả cho "Đấu Pha Lê" (?mock=1, chỉ ở bản dev): cùng luật thật, lưu ở localStorage. Dùng để sửa giao diện và chụp ảnh
 * mà không đụng cơ sở dữ liệu. Câu hỏi lấy từ API của chế độ thủ thành.
 */
import type { ActiveMatch, FoeCard, HomeReq, LobbyRes, LogItem, QuestionRes, RoundRes } from "@/lib/phao-dai/duel/api";
import { applyHome, BOTS, botHome, HOME_RULES, homePower, lootOf, newHome, prizeOf, storageCap, type BotLevel } from "@/lib/phao-dai/duel/home";
import { answer, checkOrders, createMatch, matchEnd, playRound } from "@/lib/phao-dai/duel/match";
import { RULES } from "@/lib/phao-dai/duel/rules";
import type { Home, Orders } from "@/lib/phao-dai/duel/types";
import { DuelError, type DuelApi } from "./client-api";

interface Save {
  home: Home;
  stone: number;
  shieldUntil: string | null;
  showName: boolean;
  log: LogItem[];
  unseen: number;
  match: ActiveMatch | null;
}
const KEY = "phao-dai:duel-mock";
const H = 3600_000;
const ago = (h: number) => new Date(Date.now() - h * H).toISOString();

function load(): Save {
  const s = localStorage.getItem(KEY);
  if (s) return JSON.parse(s) as Save;
  return {
    home: newHome(),
    stone: 260,
    shieldUntil: new Date(Date.now() + 5.4 * H).toISOString(),
    showName: true,
    unseen: 2,
    match: null,
    log: [
      { id: "a", attack: false, foe: "Minh Anh", stars: 2, stone: -18, at: ago(2) },
      { id: "b", attack: false, foe: "Lâu đài giấu tên", stars: 0, stone: 20, at: ago(9) },
      { id: "c", attack: true, foe: "Đồn Đá Xám", stars: 3, stone: 80, at: ago(26) },
    ],
  };
}
const save = (s: Save) => localStorage.setItem(KEY, JSON.stringify(s));

const FRIENDS: { id: string; name: string; home: Home; stone: number; blocked: string | null; revenge: boolean }[] = [
  { id: "f1", name: "Minh Anh", home: { castle: 2, army: 1, towers: [{ slot: 0, kind: "tesla", level: 0 }, { slot: 1, kind: "archer", level: 1 }, { slot: 2, kind: "cannon", level: 0 }], defense: ["wolf", "golem", "bat"] }, stone: 640, blocked: null, revenge: true },
  { id: "f2", name: "Nguyễn Hoàng Bảo Long", home: newHome(), stone: 420, blocked: null, revenge: false },
  { id: "f3", name: "Lâu đài giấu tên", home: { castle: 3, army: 2, towers: [{ slot: 0, kind: "frost", level: 1 }, { slot: 1, kind: "alchemy", level: 1 }, { slot: 2, kind: "tesla", level: 0 }], defense: ["guard", "guard", "archer"] }, stone: 900, blocked: "Đang có khiên, còn 3 giờ.", revenge: false },
];

function foeHome(id: string, mine: Home): { home: Home; name: string; bot: BotLevel | null; stone: number } {
  if (id.startsWith("bot:")) {
    const bot = id.slice(4) as BotLevel;
    return { home: botHome(bot, mine, 20261216 + bot.length), name: BOTS[bot].name, bot, stone: 0 };
  }
  const f = FRIENDS.find((x) => x.id === id);
  if (!f) throw new DuelError(404, "Không tìm thấy nhà này.");
  return { home: f.home, name: f.name, bot: null, stone: f.stone };
}

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url, { cache: "no-store" });
  const d = await r.json();
  if (!r.ok) throw new DuelError(r.status, d.error);
  return d as T;
}
/** `window.__duelOffline = true`: giả mất mạng */
const online = async () => {
  await new Promise((r) => setTimeout(r, 120));
  if ((window as unknown as { __duelOffline?: boolean }).__duelOffline) throw new DuelError(0, "Mất kết nối. Kiểm tra mạng rồi thử lại nhé.");
};
const current = (s: Save, id: string) => {
  if (!s.match || s.match.id !== id) throw new DuelError(404, "Trận này đã kết thúc.");
  return s.match;
};

export const mockApi: DuelApi = {
  async lobby(): Promise<LobbyRes> {
    await online();
    const s = load();
    save(s);
    const card = (id: string, blocked: string | null, revenge: boolean): FoeCard => {
      const f = foeHome(id, s.home);
      return { id, bot: f.bot, name: f.name, castle: f.home.castle, power: homePower(f.home), prize: prizeOf(f.bot, 3) + lootOf(f.stone, f.home.castle, 3), blocked, revenge };
    };
    return {
      home: s.home, stone: s.stone, shieldUntil: s.shieldUntil, showName: s.showName, log: s.log, unseen: s.unseen, match: s.match,
      foes: [...(["easy", "normal", "hard"] as const).map((b) => card(`bot:${b}`, null, false)), ...FRIENDS.map((f) => card(f.id, f.blocked, f.revenge))],
    };
  },
  async home(r: HomeReq) {
    await online();
    const s = load();
    if (r.type === "showName") s.showName = r.on;
    else if (r.type === "seen") s.unseen = 0;
    else {
      const d = applyHome(s.home, s.stone, r);
      if (!d.ok) throw new DuelError(400, d.error);
      s.home = d.home;
      s.stone = d.stone;
    }
    save(s);
    return { home: s.home, stone: s.stone, showName: s.showName };
  },
  async start({ foe }) {
    await online();
    const s = load();
    const f = foeHome(foe, s.home);
    if (!f.bot) s.shieldUntil = null;
    s.match = { id: `m${Date.now()}`, foe: f.name, bot: f.bot, state: createMatch(s.home, f.home, Date.now() % 1e8, f.bot ? BOTS[f.bot].skill : 0.6) };
    save(s);
    return s.match;
  },
  async question({ topics }) {
    await online();
    return { ...(await getJson<Omit<QuestionRes, "left">>(`/api/phao-dai/question?topics=${encodeURIComponent(topics.join(","))}`)), left: RULES.answerTime };
  },
  async answer({ match, token, choice }) {
    await online();
    const r = await getJson<{ correct: boolean; correctIndex: number; explain: string }>(`/api/phao-dai/answer?token=${encodeURIComponent(token)}&choice=${choice}`);
    const s = load();
    const m = current(s, match);
    answer(m.state, r.correct);
    save(s);
    return { ...r, state: m.state };
  },
  async open({ match, orders }) {
    await online();
    const s = load();
    const m = current(s, match);
    const bad = checkOrders(m.state.sides[0], orders);
    if (bad) throw new DuelError(400, bad);
    m.open = orders;
    save(s);
    return { open: true, state: m.state };
  },
  async round({ match, orders, cmds, auto }): Promise<RoundRes> {
    await online();
    const s = load();
    const m = current(s, match);
    const r = playRound(m.state, { ...orders, cmds, auto } as Orders);
    m.open = null;
    m.state = r.state;
    let end: RoundRes["end"] = null;
    if (r.state.winner !== null) {
      const e = matchEnd(r.state);
      const rich = FRIENDS.find((f) => f.name === m.foe);
      const loot = rich ? lootOf(rich.stone, rich.home.castle, e.stars) : 0;
      const prize = prizeOf(m.bot, e.stars);
      const fromAnswers = r.state.totalCorrect * HOME_RULES.perCorrect;
      s.stone = Math.min(storageCap(s.home.castle), s.stone + loot + prize + fromAnswers);
      s.log.unshift({ id: m.id, attack: true, foe: m.foe, stars: e.stars, stone: loot + prize + fromAnswers, at: new Date().toISOString() });
      s.match = null;
      end = { ...e, loot, prize, fromAnswers, stone: s.stone };
    }
    save(s);
    return { ...r, end };
  },
  async quit() {
    await online();
    const s = load();
    s.match = null;
    save(s);
  },
};
