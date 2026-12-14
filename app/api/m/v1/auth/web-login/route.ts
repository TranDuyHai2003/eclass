import { handle } from "@/lib/parent-api/route";
import { webLogin } from "@/lib/student-app/auth";
import { webLoginRequest } from "@/shared/parent-api";

export const dynamic = "force-dynamic";

/** Màn Đăng nhập chung của app: tài khoản web (email) → vé chuyển phiên cho WebView + khoá máy (PLAN-dang-nhap-chung) */
export function POST(req: Request) {
  return handle(req, { auth: false }, async (c) => ({ ...(await webLogin(await c.body(webLoginRequest), { ip: c.ip, now: c.now, deviceHash: c.deviceHash, deviceName: c.deviceName })) }));
}
