import { handle } from "@/lib/parent-api/route";
import { changePassword } from "@/lib/parent-api/auth";
import { passwordRequest } from "@/shared/parent-api";

export const dynamic = "force-dynamic";

/** POST /auth/password { oldPassword, newPassword } — máy khác bị đăng xuất, máy này giữ phiên */
export function POST(req: Request) {
  return handle(req, {}, async (c) => {
    const b = await c.body(passwordRequest);
    await changePassword(c.session.parentId, c.session.sessionId, b.oldPassword, b.newPassword);
    return { ok: true };
  });
}
