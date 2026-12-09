import { handle } from "@/lib/parent-api/route";
import { preview } from "@/lib/parent-api/auth";
import { previewRequest } from "@/shared/parent-api";

export const dynamic = "force-dynamic";

/** POST /links/preview { code } — không đăng nhập, giới hạn theo IP; không đánh dấu mã đã dùng */
export function POST(req: Request) {
  return handle(req, { auth: false }, async (c) => {
    const { code } = await c.body(previewRequest);
    return preview(code, { ip: c.ip, now: c.now });
  });
}
