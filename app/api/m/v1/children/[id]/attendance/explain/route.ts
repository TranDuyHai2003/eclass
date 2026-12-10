import { handle } from "@/lib/parent-api/route";
import { requireChild } from "@/lib/parent-api/children";
import { LIMITS, hit } from "@/lib/parent-api/rate-limit";
import { explainAbsence } from "@/lib/parent-app/leaves";
import { explainRequest } from "@/shared/parent-api";

export const dynamic = "force-dynamic";

/** POST /children/{id}/attendance/explain { day, reason, note? } — Đợt 4 "Luật 3": sau buổi vắng, phụ huynh báo lý do → tự ghi Nghỉ có phép */
export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(req, {}, async (c) => {
    const child = await requireChild(c.session.parentId, (await params).id);
    const b = await c.body(explainRequest);
    hit(`message:${c.session.parentId}`, LIMITS.message, c.now.getTime());
    const leave = await explainAbsence({ parentId: c.session.parentId, studentId: child.id, childName: child.name, day: b.day, reason: b.reason, note: b.note ?? null }, c.now);
    return { leave };
  });
}
