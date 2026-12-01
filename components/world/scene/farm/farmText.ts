/**
 * Chữ hiển thị của Làng Bến Mây · F1 (vi / en) — tên cây, mô tả ngắn trên thẻ hạt giống, tên công cụ.
 * Câu thông báo dài nằm cạnh nơi dùng (farmPlay.tsx, FarmUi.tsx).
 */
import type { CropId, Tool } from "@/lib/world/farm/farmSim";

export const CROP_TEXT: Record<CropId, { vi: string; en: string; tipVi: string; tipEn: string }> = {
  radish: { vi: "Củ cải", en: "Radish", tipVi: "Mau chín, hợp người mới", tipEn: "Quick to grow, great for beginners" },
  cabbage: { vi: "Bắp cải", en: "Cabbage", tipVi: "Lâu chín, bán được giá", tipEn: "Slow to grow but sells well" },
  tomato: { vi: "Cà chua", en: "Tomato", tipVi: "Hái xong, cây lại ra quả", tipEn: "Keeps fruiting after each harvest" },
};
export const cropName = (id: CropId) => CROP_TEXT[id];

export const TOOL_TEXT: Record<Tool, { vi: string; en: string }> = {
  hoe: { vi: "Cuốc", en: "Hoe" },
  can: { vi: "Bình tưới", en: "Watering can" },
  seed: { vi: "Hạt giống", en: "Seeds" },
  // G6 (chơi thử mù 1/12): tên + biểu tượng riêng (nhổ củ), không còn ✋ trùng bong bóng tương tác của thế giới
  hand: { vi: "Thu hoạch", en: "Harvest" },
};
