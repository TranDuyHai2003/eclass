import { prisma } from "@/lib/prisma";
import { consumeHandoff, mintWebSession } from "@/lib/student-app/session";

export const dynamic = "force-dynamic";

const go = (location: string, cookie?: string) => {
  const headers = new Headers({ Location: location, "Cache-Control": "no-store" });
  if (cookie) headers.append("Set-Cookie", cookie);
  return new Response(null, { status: 303, headers });
};

/**
 * WebView của app POST vé (thân `t=<vé>`, không để vé trong địa chỉ) ngay sau khi đăng nhập ở màn Đăng nhập chung
 * (PLAN-dang-nhap-chung mục 1) → đặt cookie phiên NextAuth như đăng nhập trên web → về trang chủ.
 * Vé sai / hết hạn / đã dùng → trang đăng nhập web; app thấy /login thì đưa về màn Đăng nhập của app.
 */
export async function POST(req: Request) {
  let token: string | null = null;
  try {
    token = (await req.formData()).get("t")?.toString() ?? null;
  } catch {
    token = null;
  }
  const userId = consumeHandoff(token);
  const user = userId
    ? await prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true, email: true, image: true, role: true, studentType: true, level: true, isApproved: true, isDemo: true } })
    : null;
  if (!user) return go("/login");
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || new URL(req.url).protocol.replace(":", "");
  const secure = proto === "https";
  const c = await mintWebSession(user, secure);
  const expires = new Date(Date.now() + c.maxAge * 1000).toUTCString();
  return go("/", `${c.name}=${c.value}; Path=/; Expires=${expires}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`);
}
