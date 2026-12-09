import { handle } from "@/lib/parent-api/route";
import { requireChild } from "@/lib/parent-api/children";
import { childActivity, parseCursor } from "@/lib/parent-api/summary";

export const dynamic = "force-dynamic";

/** GET /children/{id}/activity?before=ISO */
export function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(req, {}, async (c) => {
    const child = await requireChild(c.session.parentId, (await params).id);
    return { ...(await childActivity(child, c.now, parseCursor(c.query("before")))) };
  });
}
