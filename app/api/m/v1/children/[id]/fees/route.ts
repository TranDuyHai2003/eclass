import { handle } from "@/lib/parent-api/route";
import { requireChild } from "@/lib/parent-api/children";
import { listFeesForChild } from "@/lib/parent-app/fees";
import { bankOf } from "@/lib/parent/app-config-shared";

export const dynamic = "force-dynamic";

/** GET /children/{id}/fees — học phí theo tháng (mới nhất trước) + tổng còn thiếu; Đợt 4: tài khoản nhận, QR, nội dung CK; ẩn khi thầy tắt quyền xem */
export function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(req, {}, async (c) => {
    const child = await requireChild(c.session.parentId, (await params).id);
    if (!child.canViewBilling) return { items: [], unpaidTotal: 0, hidden: true, bank: null };
    const bank = bankOf(c.config);
    const items = await listFeesForChild(child.id, c.now, bank);
    return { items, unpaidTotal: items.reduce((s, f) => s + Math.max(0, f.amount - f.paidAmount), 0), hidden: false, bank };
  });
}
