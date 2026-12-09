import { handle } from "@/lib/parent-api/route";
import { requireChild } from "@/lib/parent-api/children";
import { childActivity } from "@/lib/parent-api/summary";

export const dynamic = "force-dynamic";

/** GET /children/{id}/activity?before=ISO */
export function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(req, {}, async (c) => {
    const child = await requireChild(c.session.parentId, (await params).id);
    const before = c.query("before");
    return { ...(await childActivity(child, c.now, before && !Number.isNaN(new Date(before).getTime()) ? new Date(before).toISOString() : undefined)) };
  });
}
