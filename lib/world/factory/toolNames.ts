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
  launch: { vi: "Cửa phóng", en: "Launcher" },
  launchBig: { vi: "Cửa phóng lớn", en: "Big launcher" },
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
