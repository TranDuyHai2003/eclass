import { handle } from "@/lib/parent-api/route";
import { markNotificationsRead, unreadCounts } from "@/lib/parent-app/devices";
import { notificationsReadRequest } from "@/shared/parent-api";

export const dynamic = "force-dynamic";

/** POST /notifications/read { ids: [...] | "all" } */
export function POST(req: Request) {
  return handle(req, {}, async (c) => {
    const b = await c.body(notificationsReadRequest);
    await markNotificationsRead(c.session.parentId, b.ids, c.now);
    return { ok: true, unread: await unreadCounts(c.session.parentId) };
  });
}
