import { handle } from "@/lib/parent-api/route";
import { addChild } from "@/lib/parent-api/auth";
import { linkRequest } from "@/shared/parent-api";

export const dynamic = "force-dynamic";

/** POST /links { code, relation } — thêm con khi đã có tài khoản */
export function POST(req: Request) {
  return handle(req, { status: 201 }, async (c) => {
    const b = await c.body(linkRequest);
    return { child: await addChild(c.session.parentId, b.code, b.relation, { ip: c.ip, now: c.now }) };
  });
}
