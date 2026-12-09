/**
 * Cấu hình app phụ huynh (PLAN mục 4, L8, L11): một dòng GameConfig khoá "parentApp", kiểm bằng zod khi lưu.
 * Không có dòng / dòng hỏng → giá trị mặc định (app vẫn chạy). Phần thuần ở app-config-shared.ts.
 */
import { unstable_rethrow } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { DEFAULT_PARENT_APP_CONFIG, PARENT_APP_CONFIG_KEY, normalizeParentAppConfig, parentAppConfigSchema, type ParentAppConfig } from "./app-config-shared";

export * from "./app-config-shared";

export async function readParentAppConfig(): Promise<ParentAppConfig> {
  try {
    const row = await prisma.gameConfig.findUnique({ where: { key: PARENT_APP_CONFIG_KEY } });
    const parsed = parentAppConfigSchema.safeParse(row?.value);
    return parsed.success ? parsed.data : DEFAULT_PARENT_APP_CONFIG;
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
  return n.data;
}
