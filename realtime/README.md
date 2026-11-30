# Math World — realtime server

WebSocket server (Node 22 + `ws`, ~16 MB RAM idle) for presence (10 Hz snapshots, rooms of 40 per realm) and voxel edits (persisted in `data/edits-expanse.jsonl`). It never grants rewards — those only go through the web app's server actions + DB.

## Deploy (`<user>@<host>`, folder `<install-dir>` — real values are kept outside the repo)
```bash
scp package.json *.mjs Dockerfile docker-compose.yml assets.nginx.conf .dockerignore <user>@<host>:<install-dir>/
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

## Uploaded face-card photos (docs/ai-reviews/cdn-assets/PLAN.md)
Players may upload their own photo for the in-world face card (Settings › Display). Only the uploader sees it until a teacher /
admin approves it at `/teacher/face-photos`; everyone else keeps seeing the chibi preset. This is NOT the profile avatar (that one
still goes to B2 via `/api/upload/proxy`).
- Flow: browser crops + resizes to 256² WebP → `POST /api/world/face-photo` (web app: auth, magic bytes, ≤ 512 KB, ≤ 6 uploads/day
  per user in the DB) → web app signs and `PUT`s to this server's `/upload/face` (`realtime/upload.mjs`) → file
  `assets/u/faces/<22 random base64url chars>.<webp|png|jpg>` → served by nginx at `https://<cdn-host>/u/faces/<id>`.
- Signature: `x-face-sig = base64url(HMAC-SHA256(WORLD_RT_SECRET, op
subject
exp
nonce
sha256))` with `op` =
  `face-put` (subject = user id) | `face-del` | `face-revoke` (subject = file id). The server checks the signature (constant time),
  `now < exp ≤ now + 5 min`, single-use nonce, body SHA-256, magic bytes (WebP / PNG / JPEG only), ≤ 512 KB, ≤ 10 uploads / 24 h
  per user (in memory), total folder ≤ 2 GB; writes with `wx` (never overwrites). `DELETE /upload/face/<id>` removes a file (rejected /
  replaced / removed), `POST /upload/face/<id>/revoke` drops it from players online now (reported → back to the review queue).
- On the wire: the web app adds the approved file id to the realtime ticket (`fp` claim). A client only sends `ph: 1` with
  `join {face}` / `face {f}`; the server then copies `ws.user.fp` into the profile (`peer {…, face, fp}`) — a client can never send
  its own id or a URL. Viewers rebuild the URL from `WORLD_HEAVY_ASSET_BASE`'s origin + `/u/faces/` + an id matching
  `^[A-Za-z0-9_-]{22}\.(webp|png|jpg)$`, can hide all uploaded photos ("Others' uploaded photos"), and can report one
  (hidden for them at once + back to the queue + revoked live).
- Deploy (once): `mkdir -p <install-dir>/assets/u/faces`; copy `upload.mjs`, `server.mjs`, `coopnet.mjs`, `docker-compose.yml`,
  `assets.nginx.conf`; `docker compose up -d --build realtime` and `docker compose up -d --force-recreate assets` (new nginx
  location `/u/faces/`). The `realtime` container mounts only `./assets/u/faces` read-write (`FACE_UPLOAD_DIR=/app/faces`); nginx
  keeps `./assets` read-only. Without `FACE_UPLOAD_DIR` / `WORLD_RT_SECRET` the endpoints answer 503 and the web app hides the feature.
- Optional Cloudflare Cache Rule: `https://<cdn-host>/u/faces/*` eligible for cache (names never change; a rejected file is deleted
  and its name never shared again).
- `node selftest.mjs` covers upload / replay / bad signature / expiry / hash / type / size / no-overwrite / `fp` claim / revoke / delete.

## Factory co-op (factory map phase 1)
- `welcome.features` includes `factory` (set `FACTORY_ENABLED=0` to turn it off); old clients never send `f*` messages, new clients hide co-op on servers without it.
- Files: `factoryhost.mjs` (rooms, 20 TPS tick loop, durable storage, grading worker), `factorygrade.mjs` (worker_threads), `factory.mjs` (GENERATED from `lib/world/factory/*.ts` by `node scripts/gen-realtime.mjs` — same kernel as the browser Worker). Deploy all `*.mjs` together and rebuild the image; no new npm packages.
- Rooms: `(level, 4-char code | party)`, 2–6 players, server-authoritative; clients run a deterministic replica checked by a 64-bit digest every 2 s.
- Storage: `<DATA>/factory/<level>_<code>/` — `snap-<gen>.bin` + `log-<gen>.jsonl` (CRC per line, fsync before broadcast) + `head.json`. Crash → replay on next join (epoch + 1). `docker stop` (SIGTERM) snapshots every room.
- Env (optional): `FACTORY_FSYNC` (default 1; 0 only on test machines), `FACTORY_TTL_DAYS` (14), `FACTORY_MAX_ROOMS` (64). `WORLD_RT_SECRET` also salts the hashed player keys stored in room logs.
- `/health` → `factory: {rooms, players, tickMs, tickMsMax, ticks, sentBytes, recvBytes, grades}`. `node selftest.mjs` covers it (incl. kill -9 + restart recovery).
