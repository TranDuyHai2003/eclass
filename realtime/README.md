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

## Friends · who's online · direct messages (coop-chat "Bạn bè · online · nhắn riêng")
- `welcome.features` includes `friends`, `dm`, `who`; old servers don't, so the web app hides the Friends button / panel (key N). Right after `welcome` the server sends `socState {on, acct}` (`on: false` = switched off / DB problem → UI hides; `acct: false` = guest or demo account → only "Online" is shown).
- Files: `friends.mjs` (protocol, presence fan-out, limits, maintenance, failure isolation) + `social.mjs` (GENERATED from `lib/world/social/{rules,store,sqlite,service}.ts` by `node scripts/gen-realtime.mjs` — the same code the unit tests run). No new npm packages: storage uses Node's built-in `node:sqlite` (`DatabaseSync`, Node ≥ 22.5; the image is `node:22-alpine`, prints one ExperimentalWarning). On older Node the module is missing → the three features are simply not advertised.
- Messages (client → server, each frame ≤ 2 KB, ≤ 10 social msgs/s per connection, unknown fields ignored — the server NEVER reads a uid or name from a message; identity = uid of the HMAC ticket):
  - `bud {op, id | k}` — `invite` (`id` = connection id of a player you are meeting: same room, same party, or party mates within the last 24 h), `accept` / `decline` / `cancel` / `remove` / `unblock` (`k`), `block` (`id` or `k`) → `budRes {op, ok, why?, name?}` (+ `budInv {k, name}` to the invitee, fresh `budl` to both sides on any change; two mutual invites = friends). `k` = opaque friend key `HMAC(uid)` (12 chars) — uids / emails never leave the server.
  - `budl {}` → `budl {friends: [{k, name, on, realm?, id?, seen?, unread?}], inv, out: [{k, name, at}], blocked: [{k, name}], hidden, max}`.
  - `who {pg}` → `who {n: {realm: count}, tot, pg, pages, list: [{name, realm, fr?}]}` (≤ 30 per page, computed from memory, cached 3 s, ≤ 1 request / 3 s; guests / demo are counted but not listed; blocked / blocking players hidden both ways).
  - `hide {on}` → `hide {on}`; "appear offline" hides the player from EVERY API (friends see `on: false`, no realm / connection id, `seen` frozen at the moment they hid; not counted in `who`).
  - `dm {k, text | q, c}` → `dmAck {c, ok, why?, m?}` and `dm {m: {id, k, o, text | q, at, name}}` to the friend (all tabs). Friends only, not blocked, signed-in non-demo accounts only; text goes through the SAME chat filter (`chat.mjs`: word list, links, phone numbers, hidden / RTL characters) capped at 300 chars; quick-chat ids allowed; typing text needs the same conditions as chat text (word list present, chat on).
  - `dmh {k, b?}` → `dmh {k, list, more}` (30 per page, older than id `b`); `dmrd {k}` marks the conversation read; `dmrep {id}` → `dmrep {id, ok}` (receiver only, once per message, ≤ 5/min) appends `{kind: "dm", senderId, senderName, text, quick, reporterId, dmId, context: [≤ 10 previous messages]}` to `data/chat-reports.jsonl`.
  - Server → client also: `pres {k, name, on, realm?, id?, seen?}` (debounced 1.5 s, only to online friends, skipped for slow sockets with > 256 KB buffered; > 4 MB → connection closed), `socErr {why}` (`big` | `bad` | `acct` | `off` | `rate`; error replies are themselves rate-limited).
  - `join {…, with: id}` (optional): "Go to" a friend lands in the friend's room channel if the server confirms the friendship and the channel has room.
  - `fr` / `frl` from the first draft are NOT used: every message starting with `f` belongs to the factory host.
- Limits (refused with a code, nothing written): invites ≤ 10/h and ≤ 30/24 h (sliding windows per account — reconnecting does not refill), DMs ≤ 1/s (burst 5) and ≤ 300/24 h, `who` ≤ 1/3 s, remove / block / unblock / cancel ≤ 30/h, ≤ 100 friends, ≤ 50 pending invites each way, ≤ 500 blocks, same DM text within 15 s dropped.
- Storage: `<DATA>/social.db` (override `SOCIAL_DB_FILE`) — `PRAGMA journal_mode=WAL; synchronous=NORMAL; foreign_keys=ON; journal_size_limit=16 MB; busy_timeout=0`, migrations by `PRAGMA user_version` (`MIGRATIONS` in `lib/world/social/sqlite.ts`, append-only). Tables (STRICT): `users(uid PK, pk UNIQUE, name, hidden_online, seen, updated)`, `friend(a<b, since)`, `invite(fr, rc, at)`, `block(a, b, at)` (a blocks b), `dm(id, a<b, fr, rc, text|q, at)` + indexes `(a,b,id)`, `(rc,at)`, `(at)`, `seen(uid, peer, last_read)`. Prepared statements only. History ≤ 200 messages per pair (trimmed on insert); messages / invites older than 30 days pruned in batches of ≤ 500 per minute; `PRAGMA wal_checkpoint(PASSIVE)` every 5 min; DB + WAL > 200 MB (`SOCIAL_DB_MAX_MB`) → new DMs refused (`dbfull`) and logged.
- Never blocks the event loop for long: synchronous queries are indexed and `LIMIT`ed; each call is timed (> 5 ms logged, logs rate-limited); presence / `who` come from memory.
- Failure isolation: any SQLite error (locked, corrupt, file deleted — checked every 5 s) → social turns itself off (`socState {on: false}` to everyone), realtime keeps running, re-open is tried after `SOCIAL_RETRY_MS` (default 60 s). Kill switches: `SOCIAL_ENABLED=0` (not advertised at all) or create `data/social.off` while running (delete it to turn back on).
- LAN testing with preview tokens: `ALLOW_ANON=1 ALLOW_ANON_SOCIAL=1` (anonymous players act as accounts — never in production).
- Backup (hot, consistent while running): `docker compose exec realtime node -e "new (require('node:sqlite').DatabaseSync)('/app/data/social.db').exec(\"VACUUM INTO '/app/data/social-backup.db'\")"` then copy `data/social-backup.db` off the box (daily cron, keep 7). Restore = stop the container, replace `data/social.db` (delete `-wal` / `-shm`), start.
- Suggested limits for the `realtime` service in `docker-compose.yml` (NOT applied automatically — tune on the box first): `mem_limit: 512m`, `cpus: "1.5"`, `pids_limit: 256`, and log rotation `logging: {driver: json-file, options: {max-size: "10m", max-file: "3"}}`.
- Moving to Postgres later: write `PostgresSocialStore implements SocialStore` (same methods as `lib/world/social/store.ts`; the contract tests in `tests/world/socialStore.test.ts` / `socialService.test.ts` run against every implementation — add it to `makers`). `node:sqlite` is synchronous and `pg` is async, so either keep an in-memory cache + write-behind queue in `friends.mjs`, or make the interface async (`Promise` returns) and `await` in the handlers — `service.ts` is the only caller and stays storage-agnostic. A one-off copy script would read each SQLite table in key order in `LIMIT/OFFSET` batches and `INSERT … ON CONFLICT DO NOTHING` into the same table names (uids, keys and timestamps are portable; `dm.id` → `BIGSERIAL` + `setval` to the max id).
- Deploy: copy `friends.mjs`, `social.mjs`, `chat.mjs`, `server.mjs` (all `*.mjs`) and `docker compose up -d --build realtime`; the DB file is created on first start in the existing `./data` volume.
- `node selftest.mjs` runs `selftest-friends.mjs` (own server, port 2597): request only after meeting, accept, presence + realm change, DM through the filter, quick chat, history, read marks, report with context, `who` counts / paging / rate, appear offline, oversize / bad schema / spoofed uid / demo / guest refused, DM rate limit, 1 000-message flood vs. another client's ping, block, restart keeps friends, DB locked / deleted / `social.off` → off while realtime stays up → back on.
