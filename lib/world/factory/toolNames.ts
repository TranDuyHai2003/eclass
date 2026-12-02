/**
 * MỘT nguồn tên công cụ cho mọi chỗ trên HUD nhà máy: ô hotbar, bánh xe chọn loại, thẻ "Công cụ mới", thẻ công trình, chữ hướng dẫn
 * (chơi thử mù 1/12: hướng dẫn ghi "Bộ chia", hotbar ghi "Chia"; thẻ "Công cụ mới" ghi "Luồng", hotbar ghi tên nhóm "Sà lan").
 *
 * Thuần (không React / biểu tượng) để `tutorial.ts` và test dùng được; biểu tượng ở `components/world/factory/ui/toolMeta.ts`.
 * Tên phải vừa ô hotbar điện thoại ngang (46 px, chữ 10 px, tối đa 2 dòng ngắt theo từ — mỗi từ ≤ ~44 px; từ dài hơn có gạch nối mềm
 * U+00AD: chỉ hiện "-" khi phải ngắt, ở thẻ / chữ hướng dẫn không thấy). Giá (xu) không nằm trong tên: hiện riêng ở bánh xe / title (`cost`).
 */
export type Name2 = { vi: string; en: string };

export const TOOL_NAMES = {
  view: { vi: "Xem", en: "View" },
  belt: { vi: "Băng", en: "Belt" },
  split: { vi: "Bộ chia", en: "Splitter" },
  press: { vi: "Lò ép", en: "Press" },
  assemble: { vi: "Máy lắp", en: "Assem\u00adbler" },
  chest: { vi: "Kho đệm", en: "Buffer" },
  inserter: { vi: "Tay gắp", en: "Inserter" },
  filterInserter: { vi: "Tay lọc", en: "Filter" },
  longInserter: { vi: "Tay xa", en: "Long arm" },
  tunnel: { vi: "Hầm", en: "Tunnel" },
  bridge: { vi: "Cầu", en: "Bridge" },
  pole: { vi: "Cột", en: "Pole" },
  wind: { vi: "Gió 80W", en: "Wind 80W" },
  wheel: { vi: "Guồng 40W", en: "Wheel 40W" },
  seal: { vi: "Máy dán", en: "Sealer" },
  fastBelt: { vi: "Băng nhanh", en: "Fast belt" },
  crack: { vi: "Máy tách", en: "Cracker" },
  drill: { vi: "Khoan", en: "Drill" },
  stab: { vi: "Tháp ổn định", en: "Stabi\u00adlizer" },
  silencer: { vi: "Lọc nhiễu", en: "Silencer" },
  // B3 · bộ luật 3
  pipe: { vi: "Ống", en: "Pipe" },
  pump: { vi: "Bơm", en: "Pump" },
  tank: { vi: "Bể", en: "Tank" },
  valve: { vi: "Van tràn", en: "Valve" },
  sensor: { vi: "Cảm biến", en: "Sensor" },
  gate: { vi: "Cổng logic", en: "Logic gate" },
  kiln: { vi: "Lò nung", en: "Kiln" },
  dryAir: { vi: "Giàn phơi", en: "Air rack" },
  dryHot: { vi: "Buồng sấy", en: "Heat dryer" },
  burner: { vi: "Lò đốt mảnh", en: "Shard burner" },
  recycle: { vi: "Tái chế", en: "Recycler" },
  // B4 · đường thuỷ
  lane: { vi: "Luồng", en: "Lane" },
  oneway: { vi: "Luồng 1 chiều", en: "One-way" },
  dockLoad: { vi: "Bến bốc", en: "Load dock" },
  dockUnload: { vi: "Bến dỡ", en: "Unload dock" },
  signal: { vi: "Đèn khối", en: "Signal" },
  chain: { vi: "Đèn xích", en: "Chain" },
  barge: { vi: "Sà lan", en: "Barge" },
  // B5 · Trạm Kinh Tuyến
  launch: { vi: "Cửa nhỏ", en: "Launch" },
  launchBig: { vi: "Cửa lớn", en: "Big gate" },
  catch: { vi: "Bệ đón", en: "Catch pad" },
  remove: { vi: "Gỡ", en: "Remove" },
} as const satisfies Record<string, Name2>;

export type ToolName = keyof typeof TOOL_NAMES;

/** giá (thế giới mở) — hiện cạnh tên ở bánh xe / title, không nằm trong tên ô hotbar */
export const TOOL_COST: Partial<Record<ToolName, Name2>> = {
  stab: { vi: "30 xu", en: "30 cr" },
  silencer: { vi: "20 xu", en: "20 cr" },
};

/** tên công cụ theo ngôn ngữ (công cụ lạ → chính id) */
export function toolName(t: string, lang: "vi" | "en"): string {
  return (TOOL_NAMES as Record<string, Name2>)[t]?.[lang] ?? t;
}

/**
 * Công cụ đặt MỘT công trình có hướng (máy, kho, bộ chia, tay gắp, bến, đèn, cửa phóng…) — có nút Xoay trước khi đặt trên màn cảm
 * ứng (chơi thử mù đợt 5). Không tính: nét kéo (băng / luồng / ống — hướng theo nét), cặp hầm / cầu (hướng theo hai đầu), công trình
 * không hướng (cột, máy phát, bể, sà lan), Xem / Gỡ.
 */
const NOT_TURNABLE = new Set(["view", "remove", "belt", "fastBelt", "lane", "oneway", "pipe", "tunnel", "bridge", "pole", "wind", "wheel", "stab", "silencer", "tank", "barge"]);
export const turnable = (t: string) => !NOT_TURNABLE.has(t);

// ───────────── công trình CỐ ĐỊNH của màn (không có trên hotbar) ─────────────

/**
 * Tên nơi nhận hàng / nguồn hàng của màn — MỘT tên cho mỗi loại, cùng chữ với đề (chơi thử mù đợt 5: thẻ mỏ ghi "Kho hàng", trùng
 * với "Kho đệm" trên hotbar; nhãn trong cảnh gọi chợ / cảng là "Bến A", trùng với "Bến bốc / Bến dỡ" của màn đường thuỷ).
 * Màn 1–21: nơi nhận hàng "Bến A / B…", nguồn "Nguồn". Đường thuỷ (22–24): "Chợ" + "Mỏ". Trạm Kinh Tuyến (25–27): "Cảng" + "Mỏ".
 */
export const SITE_NAMES = {
  dock: { vi: "Bến", en: "Dock" },
  market: { vi: "Chợ", en: "Market" },
  port: { vi: "Cảng", en: "Port" },
  source: { vi: "Nguồn", en: "Source" },
  quarry: { vi: "Mỏ", en: "Quarry" },
} as const satisfies Record<string, Name2>;
export type SinkSite = "dock" | "market" | "port";
export type SrcSite = "source" | "quarry";
/** loại nơi nhận / nguồn của một màn */
export interface Sites {
  sink: SinkSite;
  src: SrcSite;
}
export const DEFAULT_SITES: Sites = { sink: "dock", src: "source" };
/** loại nơi nhận / nguồn theo đảo của màn (levels2 `Island`): đường thuỷ = chợ + mỏ, Trạm Kinh Tuyến = cảng + mỏ */
export function sitesOf(island: string | undefined): Sites {
  if (island === "thuylo") return { sink: "market", src: "quarry" };
  if (island === "kinhphong") return { sink: "port", src: "quarry" };
  return DEFAULT_SITES;
}

/** tên nơi nhận hàng nhãn `label` (0 = A…) khi màn có `count` nơi nhận: bến luôn kèm chữ cái (đề gọi "bến A / bến B"); chợ / cảng duy nhất thì không */
export function sinkName(site: SinkSite, label: number, count: number, lang: "vi" | "en"): string {
  const base = SITE_NAMES[site][lang];
  return site === "dock" || count > 1 ? `${base} ${"ABCD"[label] ?? ""}`.trim() : base;
}

/** viết thường chữ cái đầu (tên nằm giữa câu: "cạnh chợ") */
export const lowerFirst = (s: string) => (s ? s[0].toLowerCase() + s.slice(1) : s);

// ───────────── chữ theo thiết bị trỏ ─────────────

/** sau "chạm" là các từ này → nghĩa TIẾP XÚC (hai tuyến chạm nhau, mũi chạm mũi, ống chạm cạnh lò…), không phải thao tác trỏ */
const VI_CONTACT = new Set(["nhau", "mũi", "cạnh", "lạch", "trần", "đất", "đáy", "đỉnh", "tới", "mặt"]);
/** sau "chạm" là các từ này → không thêm "vào" ("nhấp để mở", "nhấp lại ô đó", "nhấp / bấm") */
const VI_BARE = new Set(["để", "lại", "rồi", "và", "hoặc", "lần", "/", "=", "·", "—", "vào", "thử", "giữ"]);

/**
 * "Chạm" / "Tap" (màn cảm ứng) ↔ "Nhấp" / "Click" (chuột, `pointer: fine`): MỘT chỗ chọn từ cho mọi chữ hướng dẫn / gợi ý / thẻ
 * (chơi thử mù đợt 5: máy tính vẫn ghi "Chạm" / "Tap"). Chữ nguồn viết theo cảm ứng; `fine` thì đổi động từ trỏ, giữ "chạm" nghĩa
 * tiếp xúc (VI_CONTACT). Động từ đứng trước tân ngữ thì thêm "vào": "Chạm bến bốc" → "Nhấp vào bến bốc".
 */
export function byPointer(text: string, fine: boolean): string {
  if (!fine || !text) return text;
  const vi = text.replace(/(^|[^\p{L}])([Cc])hạm(?![\p{L}])/gu, (m: string, pre: string, c: string, off: number, src: string) => {
    const rest = src.slice(off + m.length);
    const words = rest.trimStart().split(/\s+/);
    const next = (words[0] ?? "").replace(/[,.;:!?)]+$/, "").toLowerCase();
    if (VI_CONTACT.has(next)) return m;
    const verb = c === "C" ? "Nhấp" : "nhấp";
    // hết câu / dấu câu ngay sau, từ không cần "vào", hoặc "vào" đã có trong 3 từ tới ("chạm miệng vào nơi…")
    const bare = !/^\s/.test(rest) || !next || VI_BARE.has(next) || words.slice(0, 3).includes("vào");
    return `${pre}${verb}${bare ? "" : " vào"}`;
  });
  return vi.replace(/\b([Tt])ap(s|ped|ping)?\b/g, (_m: string, t: string, suf?: string) => `${t === "T" ? "C" : "c"}lick${suf === "ped" ? "ed" : suf === "ping" ? "ing" : (suf ?? "")}`);
}
