import { handle } from "@/lib/parent-api/route";
import { requireChild } from "@/lib/parent-api/children";
import { LIMITS, hit } from "@/lib/parent-api/rate-limit";
import { LEAVE_REASONS, allowedLeaveDays, createLeave, listLeavesForChild } from "@/lib/parent-app/leaves";
import { addDays, vnDay } from "@/shared/vn-date";
import { leaveCreateRequest } from "@/shared/parent-api";

export const dynamic = "force-dynamic";

/** GET /children/{id}/leaves — đơn 60 ngày gần đây + ngày được xin + lý do gợi ý */
export function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(req, {}, async (c) => {
    const child = await requireChild(c.session.parentId, (await params).id);
    const [items, allowedDays] = await Promise.all([listLeavesForChild(child.id, addDays(vnDay(c.now), -60)), allowedLeaveDays(child.classId, c.now)]);
    return { items, allowedDays, reasons: [...LEAVE_REASONS] };
  });
}

/** POST /children/{id}/leaves { day, reason, note? } */
export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(req, { status: 201 }, async (c) => {
    const child = await requireChild(c.session.parentId, (await params).id);
    const b = await c.body(leaveCreateRequest);
    hit(`message:${c.session.parentId}`, LIMITS.message, c.now.getTime());
    const leave = await createLeave({ parentId: c.session.parentId, studentId: child.id, classId: child.classId, childName: child.name, day: b.day, reason: b.reason, note: b.note ?? null }, c.now);
    return { leave };
  });
}
