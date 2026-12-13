import { handle } from "@/lib/parent-api/route";
import { login } from "@/lib/parent-api/auth";
import { loginRequest } from "@/shared/parent-api";

export const dynamic = "force-dynamic";

export function POST(req: Request) {
  return handle(req, { auth: false }, async (c) => {
    const b = await c.body(loginRequest);
    return login(b, { ip: c.ip, now: c.now, deviceName: b.deviceName ?? c.deviceName, appVersion: c.appVersion, deviceHash: c.deviceHash });
  });
}
