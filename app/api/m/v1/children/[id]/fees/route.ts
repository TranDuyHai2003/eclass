import { handle } from "@/lib/parent-api/route";
import { requireChild } from "@/lib/parent-api/children";
import { listFeesForChild } from "@/lib/parent-app/fees";

export const dynamic = "force-dynamic";

/** GET /children/{id}/fees — học phí theo tháng (mới nhất trước) + tổng còn thiếu */
export function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(req, {}, async (c) => {
    const child = await requireChild(c.session.parentId, (await params).id);
    const items = await listFeesForChild(child.id, c.now);
    return { items, unpaidTotal: items.reduce((s, f) => s + Math.max(0, f.amount - f.paidAmount), 0) };
  });
}
