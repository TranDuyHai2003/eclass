import { handle } from "@/lib/parent-api/route";

export const dynamic = "force-dynamic";

/** GET /api/m/v1/config — không cần đăng nhập, vẫn trả khi bảo trì (PLAN L8) */
export function GET(req: Request) {
  return handle(req, { auth: false, ignoreMaintenance: true }, async ({ config }) => ({
    minVersion: config.minVersion,
    latestVersion: config.latestVersion,
    maintenance: config.maintenance,
    maintenanceMessage: config.maintenanceMessage,
    contact: { phone: config.contactPhone, zalo: config.contactZalo },
    scheduleNotice: config.scheduleNotice,
  }));
}
