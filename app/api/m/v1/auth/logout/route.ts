import { handle } from "@/lib/parent-api/route";
import { logout } from "@/lib/parent-api/auth";

export const dynamic = "force-dynamic";

export function POST(req: Request) {
  return handle(req, {}, async (c) => {
    await logout(c.session.sessionId, c.now);
    return { ok: true };
  });
}
