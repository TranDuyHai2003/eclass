import { handle } from "@/lib/parent-api/route";
import { removeChild } from "@/lib/parent-api/auth";

export const dynamic = "force-dynamic";

/** DELETE /links/{childId} — phụ huynh bỏ theo dõi */
export function DELETE(req: Request, { params }: { params: Promise<{ childId: string }> }) {
  return handle(req, {}, async (c) => {
    await removeChild(c.session.parentId, (await params).childId);
    return { ok: true };
  });
}
