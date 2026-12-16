import { duelRoute } from "@/lib/phao-dai/duel/server-route";
import { duelQuestion } from "@/lib/phao-dai/duel/service";

export const dynamic = "force-dynamic";

/** QuestionReq → QuestionRes (không có đáp án); câu cũ chưa trả lời thì trả lại câu cũ */
export const POST = duelRoute("question", (c, body) => duelQuestion(c, body));
