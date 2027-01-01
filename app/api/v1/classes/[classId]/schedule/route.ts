import { revalidatePath } from "next/cache";
import { handleApi, readJson } from "@/lib/lesson-api-route";
import { replaceSchedule } from "@/lib/schedule-api";

export const dynamic = "force-dynamic";

/** Thay lịch tuần của lớp: { items: [{ weekday 1..7, startTime, endTime, mode }] } */
export async function PUT(req: Request, { params }: { params: Promise<{ classId: string }> }) {
  const { classId } = await params;
  return handleApi(req, async (ctx) => {
    const items = await replaceSchedule(ctx, classId, await readJson(req));
    revalidatePath("/teacher/attendance");
    revalidatePath("/");
    return { items };
  });
}
