# Math World — realtime server

WebSocket server (Node 22 + `ws`, ~16 MB RAM idle) for presence (10 Hz snapshots, rooms of 40 per realm) and voxel edits (persisted in `data/edits-expanse.jsonl`). It never grants rewards — those only go through the web app's server actions + DB.

## Deploy (`<user>@<host>`, folder `<install-dir>` — real values are kept outside the repo)
```bash
scp package.json server.mjs Dockerfile docker-compose.yml .dockerignore <user>@<host>:<install-dir>/
ssh <user>@<host> 'cd <install-dir> && docker compose --profile tunnel up -d --build'
```
`.env` on the server (created once, never committed): `WORLD_RT_SECRET=<random>` · `ALLOW_ANON=1` (LAN/dev only — set to 0 for production).

## Production: Cloudflare named tunnel (stable hostnames)
- `docker compose --profile named up -d` starts `realtime`, `assets` (nginx serving `./assets/world` = a copy of the whole `public/world`: VRM/GLB, KTX2, textures, audio, Basis decoder) and `tunnel-named`.
- `TUNNEL_TOKEN=<token>` lives only in the server's `.env` (copied by the account owner from the dashboard; never committed).
- Routing is local (`cloudflared.yml`): `eclass-rt.<domain>` → `realtime:2567`, `eclass-cdn.<domain>` → `assets:80`; DNS = proxied CNAMEs to `<tunnel-id>.cfargotunnel.com`.
- A Cache Rule (`https://eclass-cdn.<domain>/world/*` → eligible for cache) keeps the server sending each model once per edge location.
- After any change under `public/world`: run `node scripts/world-asset-versions.mjs` (content hashes → `?v=` on CDN URLs, so the 7-day Cloudflare cache never serves a stale file), commit `lib/world/assetVersions.json`, then upload assets BEFORE pushing master (push = deploy).
- Upload assets (after every change under `public/world`, including the git-ignored VRM/KTX2 files): `cd public && tar cf - world | ssh <user>@<host> 'tar xf - -C <install-dir>/assets'`.
- Web app (Heroku, read at runtime — no rebuild when it changes): `WORLD_RT_URL=wss://eclass-rt.<domain>`, `WORLD_HEAVY_ASSET_BASE=https://eclass-cdn.<domain>/world`. With it set, ALL world assets load from the CDN (`worldAsset()` in `lib/world/avatars.ts`); without it (dev) they load from the app's own `/world`.

## Without opening ports
- LAN: `ws://<host-lan-ip>:2567`.
- Internet: Cloudflare **quick tunnel** (profile `tunnel`) → `./tunnel-url.sh` prints the current `wss://…trycloudflare.com` (changes on every restart).
- Stable subdomain: needs the Cloudflare account owner to grant the logged-in user the "Cloudflare One Connector: cloudflared Write" permission (or run `cloudflared tunnel login` themselves), then switch the tunnel service to a named tunnel.

## Web app env
- Production `/world`: `WORLD_RT_URL=wss://…` and `WORLD_RT_SECRET=<same as server>` (Next signs 10-minute HMAC tokens).
- Dev preview: `NEXT_PUBLIC_WORLD_RT_URL=wss://…` (uses anonymous tokens; requires `ALLOW_ANON=1`).

## Health
`curl https://<tunnel>/health` → `{"ok":true,"rooms":N,"players":M}`

## Chat & ping (coop-chat phase 1)
- Clients learn support from `welcome.features` (`chat`, `ping`, `report`); old servers send none, so the web app shows "not available".
- Text chat only for signed-in tokens; anonymous / demo players get quick chat + pings. LAN testing: `ALLOW_ANON=1 ALLOW_ANON_CHAT=1`.
- Kill switch: `CHAT_ENABLED=0` in `.env`, or create `data/chat.off` while running (checked every 5 s; delete it to turn chat back on).
- Banned-word list is **data, not code**: `data/chat-words.json` (or `CHAT_WORDS_FILE`), reloaded when the file changes:
  `{"sub": [...], "tok": [...], "plain": [...], "acc": [...], "join": [...], "phrase": [...], "unit": [...]}` — see `WordList` in
  `lib/world/chatRules.ts` for what each key means. Without it the server still strips links / emails / phone numbers / hidden characters.
- Reports: `data/chat-reports.jsonl` (time, room, sender id + name, text, reporter id). Chat history stays in RAM only (30 per channel).
- `realtime/chat.mjs` is generated from `lib/world/chatRules.ts` (`node scripts/gen-realtime.mjs`); `node selftest.mjs` covers all of it.

## Party (coop-chat phase 2)
- `welcome.features` includes `party`; old servers don't, so the web app hides all party UI.
- Client → server: `party {op: "invite"|"accept"|"decline"|"leave"|"kick"|"down"|"up"|"revive", id?}` (≤ 3 ops/s, burst 6).
- Server → client: `partyInv {from, name, ms}`, `partyRes {op, ok, why?, id?}`, `revived {by, name}` and, after every change, `party {id, seed, leader, members: [{id, name, realm, rk, on, down}]}` to each member (`id: null` = not in a party).
- Max 4, invites expire after 30 s, a dropped connection keeps its seat for 30 s (same account reconnecting takes it back), joining a realm prefers the leader's room channel. Party chat channel `p` outside the Vault goes to this party (text rules unchanged).
- `realtime/party.mjs` is generated from `lib/world/party.ts`; `node selftest.mjs` covers invite / accept / decline / leave / kick / max 4 / disconnect / revive.

## Web line, face card, party pull (face-grapple)
- `welcome.features` includes `grapple`, `face`, `yank`; old servers don't, so the web app sends none of these and nobody sees remote lines / face cards.
- Web line — client → server: `gr {a: [x, y, z]}` (fired / attached to a point), `gr {m: id}` (attached to a party mate being pulled), `gr {}` (released); the sender repeats an attached line every 2 s.
  Server checks finite numbers inside map bounds, anchor ≤ 60 m from the sender, `m` = same party + same room, ≤ 4 msgs/s (burst 8), then relays `gr {id, a?|m?}` to the **same room only** (not the sender). Viewers drop a line not repeated for 3.5 s.
- Face card — a **small integer code** only (attach spot × pre-drawn character preset × owned frame, `faceCode` in `lib/world/coopNet.ts`); never an image, URL or free text.
  Sent as `join {…, face}` and `face {f: code | null}` (≤ 1/s, burst 3); anything not an integer in `[0, FACE_CODES)` is dropped. It lives in the profile, so `peer {id, name, avatar, face?}` and `joined.peers[].face` carry it.
- Party pull — `yankPref {on}` (default on; "Let party mates pull me" in Settings › Social), `yank {id}` → server checks same party, same room + zone, ≤ 34 m, target allows it, target not downed, 4 s cooldown per puller, 3 s rest per target, ≤ 2 msgs/s (burst 3).
  OK → target gets `yanked {by, name, x, y, z}` (puller's position; the target's client applies a gentle pull and can break free by moving / jumping), puller gets `yankRes {ok: true, id}`; otherwise `yankRes {ok: false, id, why: "party"|"self"|"gone"|"room"|"off"|"down"|"far"|"cd"|"busy"|"rate"}`.
- `realtime/coopnet.mjs` is generated from `lib/world/coopNet.ts`; `node selftest.mjs` covers relay, validation, rate limits, face codes and the pull rules.
