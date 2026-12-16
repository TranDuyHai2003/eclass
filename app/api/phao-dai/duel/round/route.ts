import { duelRoute } from "@/lib/phao-dai/duel/server-route";
import { duelRound } from "@/lib/phao-dai/duel/service";

export const dynamic = "force-dynamic";

/** RoundReq → RoundRes: máy chủ đánh hiệp này, hết trận thì chia Tinh Thạch */
export const POST = duelRoute("round", (c, body) => duelRound(c, body));
