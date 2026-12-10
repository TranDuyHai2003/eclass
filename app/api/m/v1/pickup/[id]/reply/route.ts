import { handle } from "@/lib/parent-api/route";
import { LIMITS, hit } from "@/lib/parent-api/rate-limit";
import { pickupForParent, replyPickup } from "@/lib/parent-app/pickup";
import { pickupReplyRequest } from "@/shared/parent-api";

export const dynamic = "force-dynamic";

/** POST /pickup/{id}/reply { reply: "OK" | "WAITING" } — trả lời một chạm (bấm lại thì đổi) */
export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(req, {}, async (c) => {
    const id = (await params).id;
    const b = await c.body(pickupReplyRequest);
    hit(`message:${c.session.parentId}`, LIMITS.message, c.now.getTime());
    await replyPickup(c.session.parentId, id, b.reply, c.now);
    return { pickup: await pickupForParent(c.session.parentId, id) };
  });
}
