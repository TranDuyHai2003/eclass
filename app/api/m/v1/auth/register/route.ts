import { handle } from "@/lib/parent-api/route";
import { register } from "@/lib/parent-api/auth";
import { registerRequest } from "@/shared/parent-api";

export const dynamic = "force-dynamic";

/** POST /auth/register — tạo tài khoản + liên kết con trong một giao dịch, trả token */
export function POST(req: Request) {
  return handle(req, { auth: false, status: 201 }, async (c) => {
    const b = await c.body(registerRequest);
    return register(b, { ip: c.ip, now: c.now, deviceName: b.deviceName ?? c.deviceName, appVersion: c.appVersion });
  });
}
