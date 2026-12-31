import { cookies } from "next/headers";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { STUDENT_VIEW_COOKIE, STUDENT_VIEW_HOURS, STUDENT_VIEW_PATH } from "@/lib/student-view";

const go = (path: string) => new Response(null, { status: 303, headers: { Location: path } });

/** Vào (em = mã học sinh), đổi em (doi=1) hoặc thoát chế độ xem như học sinh */
export async function POST(req: Request) {
  const form = await req.formData();
  const jar = await cookies();
  const id = String(form.get("em") ?? "");
  if (!id) {
    jar.delete(STUDENT_VIEW_COOKIE);
    return go(form.get("doi") ? STUDENT_VIEW_PATH : "/");
  }
  const me = (await auth())?.user;
  if (!me || me.isDemo || (me.role !== "TEACHER" && me.role !== "ADMIN")) return go("/");
  const student = await prisma.user.findFirst({ where: { id, role: "STUDENT" }, select: { id: true } });
  if (!student) return go(STUDENT_VIEW_PATH);
  jar.set(STUDENT_VIEW_COOKIE, id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: STUDENT_VIEW_HOURS * 3600 });
  return go("/");
}
