import { handle } from "@/lib/parent-api/route";
import { ParentError } from "@/lib/parent/errors";
import { isExpoPushToken } from "@/lib/parent-app/push";
import { registerStudentDevice, removeStudentDevice } from "@/lib/student-app/auth";
import { deviceDeleteRequest, studentDeviceRequest } from "@/shared/parent-api";

export const dynamic = "force-dynamic";

/** Máy ở chế độ học sinh đăng ký nhận thông báo (khoá máy từ web-login) */
export function POST(req: Request) {
  return handle(req, { auth: false }, async (c) => {
    const b = await c.body(studentDeviceRequest);
    if (!isExpoPushToken(b.expoToken)) throw new ParentError("VALIDATION", "Mã nhận thông báo không hợp lệ.");
    await registerStudentDevice(b, c.now);
    return { ok: true };
  });
}

/** Về màn Đăng nhập (đăng xuất / hết phiên web) → thôi nhận thông báo trên máy này */
export function DELETE(req: Request) {
  return handle(req, { auth: false }, async (c) => {
    await removeStudentDevice((await c.body(deviceDeleteRequest)).expoToken);
    return { ok: true };
  });
}
