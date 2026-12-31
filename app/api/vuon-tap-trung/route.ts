import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { loadGameConfig } from "@/lib/game/game-config";
import { POINTS, focusXuFor, isPointsEnabled } from "@/lib/points/config";
import { isEligibleStudent } from "@/lib/points/engine";
import { claimFocusInTx, focusMinutesToday, focusXuToday, issueFocusToken } from "@/lib/points/focus-garden";

export const dynamic = "force-dynamic";

const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });

/** GET → các mức xu + xu đã nhận và số phút đã học hôm nay. Chưa đăng nhập / không tính xu: { on: false }, trang vẫn dùng được như thường */
export async function GET() {
  const userId = (await auth())?.user?.id;
  if (!userId) return json({ login: false, on: false });
  try {
    await loadGameConfig();
    const on = isPointsEnabled() && focusXuFor(Infinity) > 0 && (await isEligibleStudent(prisma as never, userId));
    return json({
      login: true,
      on,
      tiers: POINTS.focusGarden.tiers,
      today: on ? await focusXuToday(prisma as never, userId) : 0,
      minutes: on ? await focusMinutesToday(prisma as never, userId) : 0,
    });
  } catch (e) {
    console.error("[vuon-tap-trung]", e);
    return json({ error: "Lỗi máy chủ." }, 500);
  }
}

/** POST { action: "start" } → { token }; POST { action: "claim", token, minutes } → { ok, earned, today, minutes } */
export async function POST(req: Request) {
  const user = (await auth())?.user;
  if (!user?.id) return json({ error: "Chưa đăng nhập." }, 401);
  if (user.isDemo) return json({ error: "Tài khoản demo không tính xu." }, 403);
  if (!isPointsEnabled()) return json({ error: "Tính năng Xu đang tạm tắt." }, 403);
  const userId = user.id;
  const body = (await req.json().catch(() => null)) as { action?: unknown; token?: unknown; minutes?: unknown } | null;
  try {
    if (body?.action === "start") return json({ token: issueFocusToken(userId) });
    if (body?.action === "claim") {
      await loadGameConfig();
      const r = await prisma.$transaction((tx) => claimFocusInTx(tx, { userId, token: body.token, minutes: body.minutes }), { timeout: 15000 });
      return json(r, r.ok ? 200 : 400);
    }
    return json({ error: "Yêu cầu không hợp lệ." }, 400);
  } catch (e) {
    console.error("[vuon-tap-trung]", e);
    return json({ error: "Lỗi máy chủ." }, 500);
  }
}
