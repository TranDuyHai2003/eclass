import { z } from "zod";
import { unstable_rethrow } from "next/navigation";
import { prisma } from "@/lib/prisma";

/** Cấu hình Trợ lý AI admin sửa ở /admin/settings: một dòng GameConfig khoá "aiAssistant" (mẫu app phụ huynh). */
// Test: mỗi tiến trình test dùng một khoá riêng (tests/setup/register.cjs) để các file chạy song song không ghi đè cấu hình của nhau
export const AI_CONFIG_KEY = process.env.AI_CONFIG_KEY_OVERRIDE || "aiAssistant";

export const aiConfigSchema = z.object({
  /** Tắt → nút Hỏi AI ẩn, API trả 503 (đoạn video / map vẫn dùng được cho nút "Xem thầy giảng") */
  enabled: z.boolean(),
  /** Lượt gọi AI mỗi học sinh mỗi ngày (giờ VN); lượt mở video đã nối sẵn không tính */
  dailyLimit: z.number().int().min(1).max(200),
});
export type AiConfig = z.infer<typeof aiConfigSchema>;
export const DEFAULT_AI_CONFIG: AiConfig = { enabled: true, dailyLimit: 15 };

const CACHE_MS = 15_000;
let cache: { at: number; value: AiConfig } | null = null;

export function invalidateAiConfigCache() {
  cache = null;
}

export async function readAiConfig(): Promise<AiConfig> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  try {
    const row = await prisma.gameConfig.findUnique({ where: { key: AI_CONFIG_KEY } });
    const parsed = aiConfigSchema.safeParse({ ...DEFAULT_AI_CONFIG, ...((row?.value as object) ?? {}) });
    const value = parsed.success ? parsed.data : DEFAULT_AI_CONFIG;
    cache = { at: Date.now(), value };
    return value;
  } catch (err) {
    unstable_rethrow(err);
    console.error("[ai-config] read failed:", err);
    return DEFAULT_AI_CONFIG;
  }
}

export function normalizeAiConfig(input: unknown): { ok: true; data: AiConfig } | { ok: false; error: string } {
  const r = aiConfigSchema.safeParse(input);
  if (!r.success) return { ok: false, error: r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
  return { ok: true, data: r.data };
}

export async function writeAiConfig(input: unknown, userId: string): Promise<AiConfig> {
  const n = normalizeAiConfig(input);
  if (!n.ok) throw new Error(n.error);
  await prisma.gameConfig.upsert({
    where: { key: AI_CONFIG_KEY },
    create: { key: AI_CONFIG_KEY, value: n.data, updatedById: userId },
    update: { value: n.data, updatedById: userId },
  });
  cache = null;
  return n.data;
}
