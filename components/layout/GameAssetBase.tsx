"use client";
/**
 * Đặt gốc kho tài sản game (CDN 99, env WORLD_HEAVY_ASSET_BASE đọc lúc chạy ở layout gốc) cho MỌI trang, không riêng /world:
 * tranh nhân vật chibi, sprite tiệm / khung / bảng tên (public/world/studio) ở hồ sơ, tiệm, bảng vàng… đều qua worldAsset().
 * Đặt khi render (đứng trước các con theo thứ tự cây) → lần hydrate đầu cùng URL với HTML server. Không có env (dev) → /world của app.
 */
import { useMemo } from "react";
import { setHeavyAssetBase } from "@/lib/game/asset-url";

export function GameAssetBase({ base }: { base: string | null }) {
  useMemo(() => setHeavyAssetBase(base), [base]);
  return null;
}
