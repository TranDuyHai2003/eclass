import { handle } from "@/lib/parent-api/route";
import { deleteMe, me } from "@/lib/parent-api/auth";
import { listChildren } from "@/lib/parent-api/children";
import { unreadCounts } from "@/lib/parent-app/devices";
import { deleteMeRequest } from "@/shared/parent-api";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  return handle(req, {}, async (c) => ({ parent: await me(c.session.parentId), children: await listChildren(c.session.parentId), unread: await unreadCounts(c.session.parentId) }));
}

/** DELETE /me { password } — xoá hẳn tài khoản phụ huynh (Apple bắt buộc) */
export function DELETE(req: Request) {
  return handle(req, {}, async (c) => {
    const b = await c.body(deleteMeRequest);
    await deleteMe(c.session.parentId, b.password);
    return { ok: true };
  });
}
