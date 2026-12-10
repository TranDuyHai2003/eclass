import { handle } from "@/lib/parent-api/route";
import { listNotifications } from "@/lib/parent-app/devices";

export const dynamic = "force-dynamic";

/** GET /notifications?before=ISO — trung tâm thông báo, mới nhất trước */
export function GET(req: Request) {
  return handle(req, {}, async (c) => {
    const before = c.query("before");
    return listNotifications(c.session.parentId, before && !Number.isNaN(new Date(before).getTime()) ? before : undefined);
  });
}
