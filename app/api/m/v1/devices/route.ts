import { handle } from "@/lib/parent-api/route";
import { registerDevice, unregisterDevice } from "@/lib/parent-app/devices";
import { deviceDeleteRequest, deviceRequest } from "@/shared/parent-api";

export const dynamic = "force-dynamic";

/** POST /devices { expoToken, platform, appVersion? } — đăng ký máy nhận push (gọi lại mỗi lần mở app) */
export function POST(req: Request) {
  return handle(req, {}, async (c) => {
    const b = await c.body(deviceRequest);
    await registerDevice(c.session.parentId, b.expoToken, b.platform, b.appVersion ?? c.appVersion);
    return { ok: true };
  });
}

/** DELETE /devices { expoToken } — gọi trước khi đăng xuất */
export function DELETE(req: Request) {
  return handle(req, {}, async (c) => {
    const b = await c.body(deviceDeleteRequest);
    await unregisterDevice(c.session.parentId, b.expoToken);
    return { ok: true };
  });
}
