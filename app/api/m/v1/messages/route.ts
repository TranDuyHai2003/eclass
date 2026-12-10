import { handle } from "@/lib/parent-api/route";
import { me } from "@/lib/parent-api/auth";
import { LIMITS, hit } from "@/lib/parent-api/rate-limit";
import { ensureThread, listMessages, sendFromParent } from "@/lib/parent-app/messages";
import { messageSendRequest } from "@/shared/parent-api";

export const dynamic = "force-dynamic";

/** GET /messages?before=ISO — tin nhắn với thầy, mới nhất trước */
export function GET(req: Request) {
  return handle(req, {}, async (c) => {
    const thread = await ensureThread(c.session.parentId);
    const before = c.query("before");
    return listMessages(thread.id, before && !Number.isNaN(new Date(before).getTime()) ? before : undefined);
  });
}

/** POST /messages { text } — tối đa 30 tin / 15 phút */
export function POST(req: Request) {
  return handle(req, { status: 201 }, async (c) => {
    const b = await c.body(messageSendRequest);
    hit(`message:${c.session.parentId}`, LIMITS.message, c.now.getTime(), "Bạn gửi hơi nhiều tin, hãy đợi ít phút rồi gửi tiếp.");
    const parent = await me(c.session.parentId);
    return { message: await sendFromParent(c.session.parentId, parent.name, b.text, c.now) };
  });
}
