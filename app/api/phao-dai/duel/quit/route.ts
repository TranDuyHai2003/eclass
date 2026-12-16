import { duelRoute } from "@/lib/phao-dai/duel/server-route";
import { quitMatch } from "@/lib/phao-dai/duel/service";

export const dynamic = "force-dynamic";

/** QuitReq → { ok: true } */
export const POST = duelRoute("quit", (c, body) => quitMatch(c, body.match));
