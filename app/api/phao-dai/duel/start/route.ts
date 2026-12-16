import { duelRoute } from "@/lib/phao-dai/duel/server-route";
import { startMatch } from "@/lib/phao-dai/duel/service";

export const dynamic = "force-dynamic";

/** StartReq → StartRes */
export const POST = duelRoute("start", (c, body) => startMatch(c, body.foe));
