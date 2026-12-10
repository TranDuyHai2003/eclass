import { handle } from "@/lib/parent-api/route";
import { markAnnouncementRead } from "@/lib/parent-app/announcements";

export const dynamic = "force-dynamic";

/** POST /announcements/{id}/read */
export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(req, {}, async (c) => {
    await markAnnouncementRead(c.session.parentId, (await params).id, c.now);
    return { ok: true };
  });
}
