import { handle } from "@/lib/parent-api/route";
import { deleteMe, me } from "@/lib/parent-api/auth";
import { listChildren } from "@/lib/parent-api/children";
import { unreadCounts } from "@/lib/parent-app/devices";
import { deleteMeRequest } from "@/shared/parent-api";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  return handle(req, {}, async (c) => ({ parent: await me(c.session.parentId), children: await listChildren(c.session.parentId), unread: await unreadCounts(c.session.parentId) }));
}

/** DELETE /me — xoá hẳn tài khoản phụ huynh (Apple bắt buộc); từ 13/12/2026 không cần mật khẩu */
export function DELETE(req: Request) {
  return handle(req, {}, async (c) => {
    await c.body(deleteMeRequest).catch(() => null); // app cũ gửi { password }: bỏ qua
    await deleteMe(c.session.parentId);
    return { ok: true };
  });
}
