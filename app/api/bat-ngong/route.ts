import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { loadGameConfig } from "@/lib/game/game-config";
import {
  finishBatNgongInTx,
  getBatNgongLeaderboard,
  issueBatNgongToken,
  parseGrade,
  parseHard,
  parseHardQuery,
  parseStage,
} from "@/lib/points/bat-ngong";

export const dynamic = "force-dynamic";

const json = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });

/**
 * GET /api/bat-ngong?stage=1&hard=0
 * Chỉ cho người đã đăng nhập (401 nếu chưa). Không trả email / mã tài khoản.
 * Khối lấy từ lớp của tài khoản (ADMIN/TEACHER không có lớp có thể truyền thêm &grade=10|11|12).
 */
export async function GET(req: Request) {
  const userId = (await auth())?.user?.id;
  if (!userId) return json({ login: false, grade: null, top: [], me: null, error: "Chưa đăng nhập." }, 401);

  const url = new URL(req.url);
  const stage = parseStage(url.searchParams.get("stage"));
  const hard = parseHardQuery(url.searchParams.get("hard"));
  const gradeParam = url.searchParams.get("grade");
  const fallbackGrade = gradeParam ? parseGrade(gradeParam) : null;
  if (!stage || hard === null || (gradeParam !== null && gradeParam !== "" && !fallbackGrade)) {
    return json({ error: "Tham số bảng xếp hạng không hợp lệ." }, 400);
  }

  try {
    const board = await getBatNgongLeaderboard(prisma, { userId, stage, hard, fallbackGrade });
    return json(board, 200);
  } catch (e) {
    console.error("[bat-ngong]", e);
    return json({ error: "Lỗi máy chủ." }, 500);
  }
}

/**
 * POST /api/bat-ngong
 * - { action: "start", stage: 1|2, grade: 10|11|12, hard: true|false } → { token }
 * - { action: "finish", token, stage, heartsLost, timeMs } → { ok, ranked, reason?, rank, best, earned }
 */
export async function POST(req: Request) {
  const userId = (await auth())?.user?.id;
  if (!userId) return json({ error: "Chưa đăng nhập." }, 401);

  const body = (await req.json().catch(() => null)) as {
    action?: unknown;
    token?: unknown;
    stage?: unknown;
    grade?: unknown;
    hard?: unknown;
    heartsLost?: unknown;
    timeMs?: unknown;
  } | null;

  if (!body || typeof body !== "object") {
    return json({ error: "Dữ liệu gửi lên không hợp lệ." }, 400);
  }

  try {
    if (body.action === "start") {
      const stage = parseStage(body.stage);
      const grade = parseGrade(body.grade);
      const hard = parseHard(body.hard);
      if (!stage || !grade || hard === null) {
        return json({ error: "Thiếu hoặc sai ải, khối hoặc chế độ chơi." }, 400);
      }
      return json({ token: issueBatNgongToken({ userId, stage, grade, hard }) }, 200);
    }

    if (body.action === "finish") {
      await loadGameConfig();
      const r = await prisma.$transaction(
        (tx) =>
          finishBatNgongInTx(tx, {
            userId,
            token: body.token,
            stage: body.stage,
            heartsLost: body.heartsLost,
            timeMs: body.timeMs,
          }),
        { timeout: 15000 },
      );
      return json(r, r.ok ? 200 : 400);
    }

    return json({ error: "Yêu cầu không hợp lệ." }, 400);
  } catch (e) {
    console.error("[bat-ngong]", e);
    return json({ error: "Lỗi máy chủ." }, 500);
  }
}
