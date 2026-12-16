import { duelRoute } from "@/lib/phao-dai/duel/server-route";
import { updateHome } from "@/lib/phao-dai/duel/service";

export const dynamic = "force-dynamic";

/** HomeReq → HomeRes: nâng cấp nhà, bật tắt hiện tên, đánh dấu đã xem nhật ký */
export const POST = duelRoute("home", (c, body) => updateHome(c, body));
