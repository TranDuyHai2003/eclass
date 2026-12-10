import { handle } from "@/lib/parent-api/route";
import { requireChild } from "@/lib/parent-api/children";
import { LIMITS, hit } from "@/lib/parent-api/rate-limit";
import { claimFee } from "@/lib/parent-app/fees";
import { ParentError } from "@/lib/parent/errors";
import { me } from "@/lib/parent-api/auth";

export const dynamic = "force-dynamic";

/** POST /children/{id}/fees/{feeId}/claim — "Tôi vừa chuyển khoản" (Đợt 4): ghi mốc, khoá 24 giờ, chuông cho thầy */
export function POST(req: Request, { params }: { params: Promise<{ id: string; feeId: string }> }) {
  return handle(req, {}, async (c) => {
    const p = await params;
    const child = await requireChild(c.session.parentId, p.id);
    if (!child.canViewBilling) throw new ParentError("NOT_FOUND", "Tài khoản này không xem học phí.");
    hit(`message:${c.session.parentId}`, LIMITS.message, c.now.getTime());
    const parent = await me(c.session.parentId);
    const fee = await claimFee({ parentId: parent.id, parentName: parent.name, studentId: child.id, childName: child.name, feeId: p.feeId }, c.now);
    return { fee };
  });
}
