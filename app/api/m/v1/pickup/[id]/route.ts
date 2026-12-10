import { handle } from "@/lib/parent-api/route";
import { pickupForParent } from "@/lib/parent-app/pickup";

export const dynamic = "force-dynamic";

/** GET /pickup/{id} — thông báo lớp về muộn (Đợt 4) kèm câu trả lời của phụ huynh này */
export function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(req, {}, async (c) => {
    const pickup = await pickupForParent(c.session.parentId, (await params).id);
    return { pickup };
  });
}
