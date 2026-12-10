/**
 * Cấu hình app phụ huynh (PLAN mục 4, L8, L11): một dòng GameConfig khoá "parentApp", kiểm bằng zod khi lưu.
 * Không có dòng / dòng hỏng → giá trị mặc định (app vẫn chạy). Phần thuần ở app-config-shared.ts.
 */
import { unstable_rethrow } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { DEFAULT_PARENT_APP_CONFIG, PARENT_APP_CONFIG_KEY, normalizeParentAppConfig, parentAppConfigSchema, type ParentAppConfig } from "./app-config-shared";

export * from "./app-config-shared";

const CACHE_MS = 15_000;
let cache: { at: number; value: ParentAppConfig } | null = null;

/** Gọi sau khi sửa GameConfig ngoài writeParentAppConfig (test) */
export function invalidateParentAppConfigCache() {
  cache = null;
}

/** Mỗi yêu cầu API đều đọc cấu hình → cache 15 giây trong tiến trình (một dyno; ghi qua writeParentAppConfig thì xoá ngay) */
export async function readParentAppConfig(): Promise<ParentAppConfig> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  try {
    const row = await prisma.gameConfig.findUnique({ where: { key: PARENT_APP_CONFIG_KEY } });
    const parsed = parentAppConfigSchema.safeParse(row?.value);
    const value = parsed.success ? parsed.data : parentAppConfigSchema.safeParse({ ...DEFAULT_PARENT_APP_CONFIG, ...((row?.value as object) ?? {}) }).data ?? DEFAULT_PARENT_APP_CONFIG;
    cache = { at: Date.now(), value };
    return value;
  } catch (err) {
    // Lỗi nội bộ của Next (vd đánh dấu trang phải dựng động khi build) phải ném lại, không được nuốt
    unstable_rethrow(err);
    console.error("[parent-app-config] read failed:", err);
    return DEFAULT_PARENT_APP_CONFIG;
  }
}

export async function writeParentAppConfig(input: unknown, userId: string): Promise<ParentAppConfig> {
  const n = normalizeParentAppConfig(input);
  if (!n.ok) throw new Error(n.error);
  await prisma.gameConfig.upsert({
    where: { key: PARENT_APP_CONFIG_KEY },
    create: { key: PARENT_APP_CONFIG_KEY, value: n.data, updatedById: userId },
    update: { value: n.data, updatedById: userId },
  });
  cache = null;
  return n.data;
}
