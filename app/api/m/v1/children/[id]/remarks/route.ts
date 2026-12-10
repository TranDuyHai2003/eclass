import { handle } from "@/lib/parent-api/route";
import { requireChild } from "@/lib/parent-api/children";
import { listRemarksForChild } from "@/lib/parent-app/remarks";

export const dynamic = "force-dynamic";

/** GET /children/{id}/remarks — nhận xét theo tháng, mới nhất trước */
export function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(req, {}, async (c) => {
    const child = await requireChild(c.session.parentId, (await params).id);
    return { items: await listRemarksForChild(child.id) };
  });
}
