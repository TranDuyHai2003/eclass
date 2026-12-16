import { duelRoute } from "@/lib/phao-dai/duel/server-route";
import { getLobby } from "@/lib/phao-dai/duel/service";

export const dynamic = "force-dynamic";

/** Sảnh Đấu Pha Lê: nhà mình, kho, đối thủ, nhật ký, trận đang dở → LobbyRes (lib/phao-dai/duel/api.ts) */
export const GET = duelRoute("lobby", (c) => getLobby(c));
