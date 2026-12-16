import { duelRoute } from "@/lib/phao-dai/duel/server-route";
import { duelAnswer } from "@/lib/phao-dai/duel/service";

export const dynamic = "force-dynamic";

/** AnswerReq → AnswerRes; mỗi câu chỉ chấm một lần */
export const POST = duelRoute("answer", (c, body) => duelAnswer(c, body));
