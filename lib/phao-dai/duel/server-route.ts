/** Phần chung của app/api/phao-dai/duel/*: phiên đăng nhập, đọc thân yêu cầu, đổi lỗi thành { error } */
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { PhaoDaiError } from "@/lib/phao-dai/service";
import type { Caller } from "./service";

type Body = Record<string, unknown>;

export function duelRoute(name: string, fn: (caller: Caller, body: Body) => Promise<unknown>) {
  return async (req: Request) => {
    const session = await auth();
    if (!session?.user?.id) return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
    try {
      const body: unknown = req.method === "GET" ? {} : await req.json().catch(() => null);
      if (!body || typeof body !== "object" || Array.isArray(body)) throw new PhaoDaiError(400, "Yêu cầu không hợp lệ.");
      const res = await fn({ userId: session.user.id, demo: !!session.user.isDemo }, body as Body);
      return NextResponse.json(res, { headers: { "Cache-Control": "no-store" } });
    } catch (e) {
      if (e instanceof PhaoDaiError) return NextResponse.json({ error: e.message }, { status: e.status });
      console.error(`[phao-dai duel ${name}]`, e);
      return NextResponse.json({ error: "Lỗi máy chủ." }, { status: 500 });
    }
  };
}
