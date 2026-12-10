import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAi } from "./provider";

/**
 * Tính embedding cho các đoạn video chưa có (embedding IS NULL) — chạy nền sau khi API v1 nhận đoạn,
 * và cron dự phòng /api/cron/embed-segments. Không có khoá Gemini → bỏ qua, đoạn vẫn lưu, tính sau.
 */

const SWEEP_EVERY_MS = 60_000;
let lastSweep = 0;
let running: Promise<EmbedResult> | null = null;
let autoSweep = true;

export type EmbedResult = { embedded: number; pending: number; skipped?: string };

/** Chữ đưa vào embedding: tên + ví dụ + tóm tắt + từ khoá (cùng công thức với textHash để giữ embedding khi không đổi) */
export function segmentText(s: { title: string; exampleLatex?: string | null; summary?: string | null; tags?: string[] }) {
  return [s.title, s.exampleLatex ?? "", s.summary ?? "", (s.tags ?? []).join(", ")].map((x) => x.trim()).filter(Boolean).join("\n");
}

export const toVectorLiteral = (v: number[]) => `[${v.map((x) => (Number.isFinite(x) ? x.toFixed(7) : 0)).join(",")}]`;

export function configureEmbedQueue(opts: { autoSweep?: boolean; resetThrottle?: boolean }) {
  if (opts.autoSweep !== undefined) autoSweep = opts.autoSweep;
  if (opts.resetThrottle) lastSweep = 0;
}

export function embedPending(limit = 200): Promise<EmbedResult> {
  if (running) return running;
  running = doEmbed(limit).finally(() => {
    running = null;
  });
  return running;
}

async function doEmbed(limit: number): Promise<EmbedResult> {
  const ai = getAi();
  const pendingCount = async () => Number((await prisma.$queryRaw<{ n: bigint }[]>`SELECT count(*)::bigint AS n FROM "VideoSegment" WHERE embedding IS NULL`)[0]?.n ?? 0);
  if (!ai) return { embedded: 0, pending: await pendingCount(), skipped: "no-key" };
  const rows = await prisma.$queryRaw<{ id: string; title: string; exampleLatex: string | null; summary: string | null; tags: string[] }[]>`
    SELECT id, title, "exampleLatex", summary, tags FROM "VideoSegment" WHERE embedding IS NULL ORDER BY "createdAt" ASC LIMIT ${limit}`;
  let embedded = 0;
  for (let i = 0; i < rows.length; i += 50) {
    const chunk = rows.slice(i, i + 50);
    const vecs = await ai.embed(chunk.map(segmentText), "document");
    await prisma.$transaction(
      chunk.map((r, j) =>
        prisma.$executeRaw`UPDATE "VideoSegment" SET embedding = ${toVectorLiteral(vecs[j])}::vector, "embedModel" = ${ai.embedModel} WHERE id = ${r.id} AND embedding IS NULL`,
      ),
    );
    embedded += chunk.length;
  }
  return { embedded, pending: await pendingCount() };
}

/** Gọi sau khi nhận đoạn mới (không chờ kết quả) */
export function embedSoon() {
  if (!autoSweep) return;
  lastSweep = Date.now();
  embedPending().catch((e) => console.error("[embed-segments]", e));
}

/** Gọi ở request bất kỳ: tự chạy tối đa 1 lần / phút */
export function maybeEmbed(now = Date.now()) {
  if (!autoSweep || now - lastSweep < SWEEP_EVERY_MS) return;
  lastSweep = now;
  embedPending().catch((e) => console.error("[embed-segments]", e));
}

/** Đọc embedding một đoạn (test / kiểm tra) */
export async function readEmbedding(id: string): Promise<number[] | null> {
  const r = await prisma.$queryRaw<{ v: string | null }[]>`SELECT embedding::text AS v FROM "VideoSegment" WHERE id = ${id}`;
  const v = r[0]?.v;
  return v ? (JSON.parse(v) as number[]) : null;
}

export { Prisma };
