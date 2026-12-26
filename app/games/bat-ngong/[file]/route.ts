import { auth } from "@/auth";
import { prismaBase } from "@/lib/prisma";
import { sendGameFile, type Access } from "@/lib/bat-ngong/media";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function access(): Promise<Access> {
  const user = (await auth())?.user;
  if (!user?.id) return "guest";
  if (user.isDemo) return "denied";
  if (user.role === "TEACHER" || user.role === "ADMIN") return "member";
  if (user.role !== "STUDENT") return "denied";
  // auth() also returns STUDENT with isApproved=false for a removed account.
  if ("isApproved" in user && user.isApproved === true) return "member";
  const account = await prismaBase.user.findUnique({
    where: { id: user.id }, select: { id: true },
  });
  return account ? "member" : "denied";
}

export async function GET(req: Request, context: { params: Promise<{ file: string }> }) {
  const { file } = await context.params;
  return sendGameFile(file, req.headers.get("range"), await access());
}
