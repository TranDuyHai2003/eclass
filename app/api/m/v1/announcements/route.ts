import { handle } from "@/lib/parent-api/route";
import { listAnnouncementsForParent } from "@/lib/parent-app/announcements";

export const dynamic = "force-dynamic";

/** GET /announcements — thông báo chung + của lớp các con, ghim trước */
export function GET(req: Request) {
  return handle(req, {}, async (c) => ({ items: await listAnnouncementsForParent(c.session.parentId) }));
}
