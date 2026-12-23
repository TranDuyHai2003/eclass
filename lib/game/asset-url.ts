import ASSET_VERSIONS from "./assetVersions.json";

/**
 * Đường dẫn ảnh game dùng chung (tiệm quà, nhân vật chibi, khung, bảng tên…): public/world/studio.
 * Thư mục vẫn tên "world" (di sản game Thế giới Toán đã gỡ 23/12/2026) vì URL /world/studio/... đã nằm trên kho CDN.
 */

/** Gốc tải asset: dev dùng /world, production có thể trỏ CDN (NEXT_PUBLIC_WORLD_ASSET_BASE) */
export const WORLD_ASSET_BASE = (process.env.NEXT_PUBLIC_WORLD_ASSET_BASE || "/world").replace(/\/$/, "");
/**
 * Kho CDN riêng (Cloudflare tunnel eclass-cdn). Gốc đặt LÚC CHẠY: layout gốc đọc env WORLD_HEAVY_ASSET_BASE và truyền xuống
 * GameAssetBase (đổi địa chỉ không phải build lại).
 */
let heavyBase: string | null = null;
export function setHeavyAssetBase(base: string | null | undefined) {
  heavyBase = base ? base.replace(/\/$/, "") : null;
}
/**
 * Gốc kho CDN đang dùng. Trình duyệt: giá trị đã đặt (GameAssetBase ở layout gốc). Server (SSR hồ sơ, tiệm, bảng vàng…):
 * đọc thẳng env lúc chạy → HTML server và lần hydrate đầu cùng URL.
 */
export function heavyAssetBase(): string | null {
  if (heavyBase) return heavyBase;
  if (typeof window === "undefined") {
    const env = process.env.WORLD_HEAVY_ASSET_BASE;
    return env ? env.replace(/\/$/, "") : null;
  }
  return null;
}
/**
 * URL một ảnh game. Có WORLD_HEAVY_ASSET_BASE (production) thì tải từ kho CDN; không có (dev / preview) thì dùng /world của app.
 * Gọi LÚC DÙNG (không lưu vào hằng số cấp module) vì gốc chỉ được đặt sau khi layout nạp.
 */
export const worldAsset = (path: string) => {
  const p = path.replace(/^\/?(world\/)?/, "");
  const base = heavyAssetBase();
  if (!base) return `${WORLD_ASSET_BASE}/${p}`;
  // kho CDN cache 7 ngày theo URL → gắn dấu nội dung (scripts/world-asset-versions.mjs) để file đổi là tải bản mới
  const v = (ASSET_VERSIONS as Record<string, string>)[p];
  return `${base}/${p}${v ? `?v=${v}` : ""}`;
};
