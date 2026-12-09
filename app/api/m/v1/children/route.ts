import { handle } from "@/lib/parent-api/route";
import { listChildren } from "@/lib/parent-api/children";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  return handle(req, {}, async (c) => ({ children: await listChildren(c.session.parentId) }));
}
