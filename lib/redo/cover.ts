/** Bìa sổ của em (phần thuần, dùng được ở máy học sinh) */

export interface Cover {
  id: string;
  name: string;
  /** Màu nút và chữ nhấn trên giấy, đủ đậm để đọc */
  ink: string;
  /** Gáy sổ */
  deep: string;
  /** Tên tranh trong public/so-loi */
  art: string;
  /** Màu bìa phía dưới tranh */
  ground: string;
  paper: string;
  rule: string;
  /** Nền trang quanh cuốn sổ */
  bg: string;
  /** Giá xu. Không có = dùng miễn phí */
  price?: number;
}

/** Thầy chốt 30/12/2026: bìa mua bằng xu thì để rẻ */
export const COVER_PRICE = 100;
/** Mã món trong túi đồ (UserItem) */
export const coverItem = (id: string) => `so-bia-${id}`;

const plain = (id: string, name: string, ink: string, deep: string): Cover => ({ id, name, ink, deep, art: "bia-tron", ground: ink, paper: "#fffefa", rule: "#e6eef7", bg: "#e8eff9" });
const skin = (id: string, name: string, ink: string, deep: string, ground: string, paper: string, rule: string, bg: string): Cover => ({ id, name, ink, deep, art: id, ground, paper, rule, bg, price: COVER_PRICE });

export const COVERS: readonly Cover[] = [
  plain("blue", "Xanh dương", "#0a47c2", "#062d80"),
  plain("green", "Xanh lá", "#0b7a5b", "#064c39"),
  plain("plum", "Tím mận", "#6b3fa8", "#43256e"),
  plain("brick", "Đỏ gạch", "#b03a2e", "#71231b"),
  plain("night", "Đen than", "#2b3444", "#141a26"),
  skin("dem-sao", "Đêm sao", "#3a3f9e", "#090d2a", "#0d1338", "#fdfcff", "#e6e4f6", "#dedff2"),
  skin("anh-dao", "Hoa anh đào", "#b32f63", "#8c2450", "#c94f7e", "#fffafb", "#f8e1e9", "#fdeaf0"),
  skin("song-bien", "Sóng biển", "#0b6088", "#073f5b", "#0b5c86", "#fbfeff", "#d9edf4", "#dff1f6"),
  skin("rung-thong", "Rừng thông", "#17694f", "#0b3329", "#12483c", "#fcfef8", "#deecdf", "#e2efe4"),
  skin("bang-phan", "Bảng phấn", "#8a5320", "#152630", "#9a6230", "#fdfdfa", "#e7e6dc", "#e3e9ea"),
  skin("hoang-hon", "Hoàng hôn", "#a83a5e", "#431329", "#5e1f3f", "#fffcf8", "#f7e4da", "#fce9df"),
  skin("meo-luoi", "Mèo lười", "#96530f", "#6d3d10", "#9a5a1e", "#fffdf7", "#f5e8cf", "#fcefd6"),
  skin("pho-dem", "Phố đêm", "#6a35a0", "#0e0722", "#170c33", "#fefcff", "#ebe1f5", "#ebe1f5"),
];
/** Bìa có tranh, bán ở Tiệm bìa */
export const SKINS = COVERS.filter((c) => c.price);
/** Bìa riêng từng cuốn, đọc từ cột JSON */
export const asCovers = (v: unknown): Record<string, string> => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(([, id]) => SKINS.some((c) => c.id === id))) as Record<string, string> : {});
export const coverOf = (id: string | null | undefined): Cover => COVERS.find((c) => c.id === id) ?? COVERS[0];

/** Tài khoản chưa điền họ tên */
export const NO_NAME = "Chưa có tên";

/** Nhãn vở, bìa đã có và số xu của một em */
export interface CoverInfo {
  name: string;
  className: string;
  /** Bìa em đã thay: mã chương → mã bìa. Chương không có ở đây thì dùng bìa gốc */
  covers: Record<string, string>;
  /** Bìa em đã mua */
  owned: string[];
  /** Xu đang có. null = em không dùng xu nên không bày bìa bán */
  xu: number | null;
}
