import { handle } from "@/lib/parent-api/route";
import { unreadCounts } from "@/lib/parent-app/devices";
import { markReadByParent } from "@/lib/parent-app/messages";

export const dynamic = "force-dynamic";

/** POST /messages/read — phụ huynh đã mở khung chat */
export function POST(req: Request) {
  return handle(req, {}, async (c) => {
    await markReadByParent(c.session.parentId, c.now);
    return { ok: true, unread: await unreadCounts(c.session.parentId) };
  });
}
