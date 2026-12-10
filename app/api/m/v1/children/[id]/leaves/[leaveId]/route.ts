import { handle } from "@/lib/parent-api/route";
import { requireChild } from "@/lib/parent-api/children";
import { cancelLeave } from "@/lib/parent-app/leaves";

export const dynamic = "force-dynamic";

/** DELETE /children/{id}/leaves/{leaveId} — rút đơn đang chờ duyệt */
export function DELETE(req: Request, { params }: { params: Promise<{ id: string; leaveId: string }> }) {
  return handle(req, {}, async (c) => {
    const p = await params;
    const child = await requireChild(c.session.parentId, p.id);
    await cancelLeave(c.session.parentId, child.id, p.leaveId);
    return { ok: true };
  });
}
