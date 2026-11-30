// AUTO-SINH từ lib/world/social/*.ts bằng scripts/gen-realtime.mjs — ĐỪNG SỬA TAY (sửa file .ts rồi chạy lại script).
// ─────────── lib/world/social/rules.ts ───────────
/**
 * Bạn bè · online · nhắn riêng — LUẬT THUẦN dùng chung client / server (KHÔNG import gì ngoài thư mục này).
 * realtime/social.mjs được SINH từ lib/world/social/*.ts (scripts/gen-realtime.mjs) → server và test dùng cùng một mã.
 * Thiết kế: docs/ai-reviews/coop-chat/PLAN.md mục "Bạn bè · online · nhắn riêng".
 *
 *  • Định danh: server chỉ tin uid trong VÉ đăng nhập (HMAC); người khác chỉ thấy "khoá bạn" k = HMAC(uid) 12 ký tự (không lộ uid).
 *  • Kiểm thông điệp: từng loại tin có schema riêng; khung tin xã hội ≤ 2 KB; trường lạ bị bỏ qua (không bao giờ đọc uid từ tin).
 *  • Hạn mức: thùng token cho nhịp ngắn (nhắn ≤ 1 tin / s dồn 5; "who" ≤ 1 / 3 s; mọi tin xã hội ≤ 10 / s dồn 20 mỗi kết nối) +
 *    cửa sổ trượt cho hạn mức dài (lời mời ≤ 10 / giờ và ≤ 30 / ngày; nhắn ≤ 300 / ngày; huỷ / chặn / bỏ chặn ≤ 30 / giờ).
 *  • Trần: 100 bạn, 50 lời mời chờ (mỗi chiều), 500 người bị chặn; nhắn riêng 300 ký tự (sau lọc), lịch sử 200 tin / cặp, 30 ngày.
 */
export const SOCIAL = {
    /** khung tin xã hội tối đa (byte JSON) */
    FRAME_MAX: 2048,
    MAX_FRIENDS: 100,
    /** lời mời đang chờ: mỗi người nhận / gửi tối đa */
    MAX_PENDING: 50,
    MAX_BLOCKS: 500,
    /** nhắn riêng: số ký tự tối đa sau khi lọc */
    DM_LEN: 300,
    /** chữ thô tối đa client được gửi (trước lọc) */
    DM_RAW: 1200,
    /** lịch sử nhắn riêng: mỗi cặp giữ tối đa */
    DM_KEEP: 200,
    /** xoá tin cũ hơn (ms) */
    DM_TTL_MS: 30 * 24 * 3600 * 1000,
    /** lời mời cũ hơn (ms) → xoá */
    INVITE_TTL_MS: 30 * 24 * 3600 * 1000,
    /** một trang lịch sử nhắn */
    DM_PAGE: 30,
    /** "Đang online": số người mỗi trang */
    WHO_PAGE: 30,
    /** "Đang online": tính lại tối đa mỗi (ms) */
    WHO_CACHE_MS: 3000,
    /** gộp báo trạng thái online cho bạn bè (ms) */
    PRES_DEBOUNCE_MS: 1500,
    /** "đã gặp" (cùng tổ đội) nhớ trong (ms) — cho phép gửi lời mời sau khi rời tổ */
    MET_MS: 24 * 3600 * 1000,
    /** cùng nội dung nhắn trong (ms) → bỏ */
    DUP_MS: 15000,
    /** DB tối đa (byte) — vượt thì từ chối tin nhắn mới */
    DB_MAX_BYTES: 200 * 1024 * 1024,
    /** truy vấn chậm hơn (ms) → ghi cảnh báo */
    SLOW_MS: 5,
};
/** hạn mức ngắn (thùng token): [tốc độ (token / giây), dồn tối đa] */
export const RATES = {
    /** mọi tin xã hội của một kết nối */
    frame: [10, 20],
    dm: [1, 5],
    who: [1 / 3, 1],
    /** nhận / từ chối lời mời, xem lịch sử, đánh dấu đã đọc, danh sách */
    op: [4, 10],
    /** báo cáo tin nhắn: 5 / phút */
    report: [5 / 60, 5],
    /** báo lỗi trả về client: ≤ 4 / giây (flood không làm server gửi ngược gấp đôi) */
    err: [4, 4],
};
/** hạn mức dài (cửa sổ trượt — đúng nghĩa "≤ N trong mọi khoảng T"): [N, T ms] */
export const QUOTAS = {
    inviteHour: [10, 3600 * 1000],
    inviteDay: [30, 24 * 3600 * 1000],
    dmDay: [300, 24 * 3600 * 1000],
    /** huỷ kết bạn / chặn / bỏ chặn / huỷ lời mời */
    mod: [30, 3600 * 1000],
};
/** lấy 1 token của thùng id (tạo đầy nếu chưa có) — false = vượt hạn mức (không trừ) */
export function takeRate(bs, id, now, n = 1) {
    const [rate, burst] = RATES[id];
    const b = bs[id] ?? (bs[id] = { tokens: burst, at: now });
    b.tokens = Math.min(burst, b.tokens + (Math.max(0, now - b.at) / 1000) * rate);
    b.at = now;
    if (b.tokens < n)
        return false;
    b.tokens -= n;
    return true;
}
/** còn đủ token không (không trừ) */
export function peekRate(bs, id, now, n = 1) {
    const [rate, burst] = RATES[id];
    const b = bs[id];
    if (!b)
        return burst >= n;
    return Math.min(burst, b.tokens + (Math.max(0, now - b.at) / 1000) * rate) >= n;
}
/** còn lượt trong cửa sổ trượt không (bỏ mốc quá hạn; không ghi) */
export function peekQuota(ws, id, now) {
    const [n, span] = QUOTAS[id];
    const log = ws[id];
    if (!log)
        return true;
    while (log.length && log[0] <= now - span)
        log.shift();
    return log.length < n;
}
/** ghi một lượt nếu còn — false = hết lượt (không ghi) */
export function takeQuota(ws, id, now) {
    if (!peekQuota(ws, id, now))
        return false;
    (ws[id] ??= []).push(now);
    return true;
}
// ───────────── Định danh ─────────────
/** khoá bạn (HMAC(uid) base64url 12 ký tự) — thứ duy nhất người khác thấy */
const KEY_RE = /^[A-Za-z0-9_-]{12}$/;
export const isFriendKey = (v) => typeof v === "string" && KEY_RE.test(v);
/** id kết nối (server: randomUUID().slice(0, 8)) */
const CONN_RE = /^[A-Za-z0-9_-]{1,16}$/;
export const isConnId = (v) => typeof v === "string" && CONN_RE.test(v);
/** cặp không thứ tự → [nhỏ, lớn] (khoá bảng friend / dm) */
export const pairOf = (a, b) => (a < b ? [a, b] : [b, a]);
// (dựng bằng RegExp từ chuỗi: trình chuyển mã TypeScript đổi mã \u trong regex viết liền thành ký tự ẩn khi sinh realtime/social.mjs)
const RE_HIDDEN = new RegExp("[\\u0000-\\u001f\\u007f-\\u009f\\u200b-\\u200f\\u202a-\\u202e\\u2066-\\u2069\\ufeff]", "g");
/** tên hiển thị: chuỗi, ≤ 24 ký tự, bỏ ký tự điều khiển (tên đã lọc ở server — đây là lưới an toàn khi hiển thị / lưu) */
export function safeName(v) {
    if (typeof v !== "string")
        return "";
    return Array.from(v.replace(RE_HIDDEN, ""))
        .slice(0, 24)
        .join("")
        .trim();
}
// ───────────── Kiểm thông điệp ─────────────
export const BUD_OPS = ["invite", "accept", "decline", "cancel", "remove", "block", "unblock"];
/** thao tác nhắm người đang chơi bằng id kết nối (gặp trong game) */
const BY_CONN = ["invite", "block"];
/** {t:"bud", op, k | id} — invite: id kết nối; block: id kết nối HOẶC k; còn lại: k */
export function validBud(m) {
    if (!m || typeof m !== "object")
        return null;
    const o = m;
    if (typeof o.op !== "string" || !BUD_OPS.includes(o.op))
        return null;
    const op = o.op;
    if (op === "invite")
        return isConnId(o.id) ? { op, id: o.id } : null;
    if (op === "block" && o.k === undefined)
        return isConnId(o.id) ? { op, id: o.id } : null;
    if (!isFriendKey(o.k))
        return null;
    return BY_CONN.includes(op) && isConnId(o.id) ? null : { op, k: o.k };
}
/** {t:"who", pg} — trang 0…199 */
export function validWho(m) {
    if (!m || typeof m !== "object")
        return null;
    const raw = m.pg;
    const pg = raw === undefined ? 0 : raw;
    return Number.isInteger(pg) && pg >= 0 && pg < 200 ? { pg: pg } : null;
}
/** {t:"hide", on} */
export function validHide(m) {
    if (!m || typeof m !== "object")
        return null;
    const on = m.on;
    return typeof on === "boolean" ? { on } : null;
}
/** {t:"dm", k, text | q, c} — c = mã client (số nguyên ≥ 0) để khớp biên nhận */
export function validDm(m, isQuick) {
    if (!m || typeof m !== "object")
        return null;
    const o = m;
    if (!isFriendKey(o.k))
        return null;
    const c = o.c ?? 0;
    if (!Number.isInteger(c) || c < 0 || c > 1e9)
        return null;
    if (o.q !== undefined)
        return o.text === undefined && isQuick(o.q) ? { k: o.k, c: c, q: o.q } : null;
    if (typeof o.text !== "string" || !o.text.trim() || o.text.length > SOCIAL.DM_RAW)
        return null;
    return { k: o.k, c: c, text: o.text };
}
/** {t:"dmh", k, b?} — b = id tin (lấy tin CŨ HƠN b) */
export function validDmh(m) {
    if (!m || typeof m !== "object")
        return null;
    const o = m;
    if (!isFriendKey(o.k))
        return null;
    const b = o.b ?? 0;
    return Number.isInteger(b) && b >= 0 && b < 2 ** 52 ? { k: o.k, b: b } : null;
}
/** {t:"dmrd", k} — đánh dấu đã đọc hết hội thoại với k */
export function validDmRead(m) {
    if (!m || typeof m !== "object")
        return null;
    const k = m.k;
    return isFriendKey(k) ? { k } : null;
}
/** {t:"dmrep", id} — báo cáo một tin nhắn riêng mình NHẬN */
export function validDmReport(m) {
    if (!m || typeof m !== "object")
        return null;
    const id = m.id;
    return Number.isInteger(id) && id > 0 && id < 2 ** 52 ? { id: id } : null;
}
/** trạng thái người khác được thấy: ẩn online = offline với MỌI người (kể cả bạn bè), không realm / id */
export function presenceView(p) {
    if (p.online && !p.hidden)
        return { on: true, ...(p.realm ? { realm: p.realm } : {}), ...(p.id ? { id: p.id } : {}) };
    return { on: false, ...(p.seen > 0 ? { seen: p.seen } : {}) };
}
/** gom danh sách kết nối (mỗi uid một dòng — kết nối cuối thắng) thành số theo realm + danh sách; người ẩn không xuất hiện ở đâu */
export function whoSnapshot(entries) {
    const by = new Map();
    for (const e of entries)
        if (e.realm)
            by.set(e.uid, e);
    const n = {};
    const list = [];
    let tot = 0;
    for (const e of by.values()) {
        if (e.hidden)
            continue;
        n[e.realm] = (n[e.realm] ?? 0) + 1;
        tot++;
        if (e.listed)
            list.push({ uid: e.uid, name: e.name, realm: e.realm });
    }
    list.sort((a, b) => (a.realm === b.realm ? (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) : a.realm < b.realm ? -1 : 1));
    return { n, tot, list };
}
/** một trang cho người xem `me`: bỏ chính mình + người chặn / bị chặn; đánh dấu bạn bè */
export function whoPage(s, me, hideSet, friends, pg, per = SOCIAL.WHO_PAGE) {
    const vis = s.list.filter((e) => e.uid !== me && !hideSet.has(e.uid));
    const pages = Math.max(1, Math.ceil(vis.length / per));
    const p = Math.min(Math.max(0, pg), pages - 1);
    return { pg: p, pages, list: vis.slice(p * per, p * per + per).map((e) => ({ name: e.name, realm: e.realm, ...(friends.has(e.uid) ? { fr: 1 } : {}) })) };
}

// ─────────── lib/world/social/store.ts ───────────
/**
 * Lớp lưu trữ bạn bè / lời mời / chặn / nhắn riêng / cài đặt ẩn online — MỌI truy cập dữ liệu đi qua interface SocialStore.
 *  • SqliteSocialStore (lib/world/social/sqlite.ts): bản chạy thật trên máy chủ realtime (node:sqlite, tệp ${DATA_DIR}/social.db).
 *  • MemorySocialStore (file này): bản trong RAM — test hợp đồng interface, và mẫu để viết bản khác (PostgresSocialStore: realtime/README.md).
 * Mọi hàm ĐỒNG BỘ (node:sqlite chạy đồng bộ trên vòng lặp sự kiện) → luôn có LIMIT, mọi truy vấn trúng chỉ mục.
 * uid là chuỗi mờ lấy từ vé đăng nhập đã ký; khoá bạn (key) = HMAC(uid) — duy nhất mỗi người.
 */
const pairKey = (a, b) => (a < b ? `${a}\n${b}` : `${b}\n${a}`);
/** bản trong RAM — cùng hợp đồng với SqliteSocialStore (tests/world/socialStore.test.ts chạy chung một bộ test cho cả hai) */
export class MemorySocialStore {
    kind = "memory";
    users = new Map();
    byKey = new Map();
    friends = new Map();
    /** "from\nto" → at */
    invites = new Map();
    /** "a\nb" (a chặn b) → at */
    blocks = new Map();
    dms = [];
    seq = 0;
    reads = new Map();
    upsertUser(uid, key, name, now) {
        const u = this.users.get(uid);
        if (u) {
            if (u.key !== key)
                this.byKey.delete(u.key);
            u.key = key;
            u.name = name;
        }
        else
            this.users.set(uid, { uid, key, name, hidden: false, seen: 0 });
        void now;
        this.byKey.set(key, uid);
    }
    user(uid) {
        const u = this.users.get(uid);
        return u ? { ...u } : null;
    }
    userByKey(key) {
        const uid = this.byKey.get(key);
        return uid ? this.user(uid) : null;
    }
    setHidden(uid, on) {
        const u = this.users.get(uid);
        if (u)
            u.hidden = on;
    }
    touchSeen(uid, now) {
        const u = this.users.get(uid);
        if (u)
            u.seen = now;
    }
    row(uid, at) {
        const u = this.users.get(uid);
        return { uid, key: u?.key ?? "", name: u?.name ?? "", hidden: !!u?.hidden, seen: u?.seen ?? 0, at };
    }
    isFriend(a, b) {
        return this.friends.has(pairKey(a, b));
    }
    countFriends(uid) {
        let n = 0;
        for (const k of this.friends.keys())
            if (k.split("\n").includes(uid))
                n++;
        return n;
    }
    listFriends(uid, limit) {
        const out = [];
        for (const [k, at] of this.friends) {
            const [a, b] = k.split("\n");
            if (a === uid || b === uid)
                out.push(this.row(a === uid ? b : a, at));
        }
        return out.sort((x, y) => x.at - y.at).slice(0, limit);
    }
    removeFriend(a, b) {
        return this.friends.delete(pairKey(a, b));
    }
    addInvite(from, to, now) {
        this.invites.set(`${from}\n${to}`, now);
    }
    hasInvite(from, to) {
        return this.invites.has(`${from}\n${to}`);
    }
    removeInvite(from, to) {
        return this.invites.delete(`${from}\n${to}`);
    }
    countInvitesTo(uid) {
        let n = 0;
        for (const k of this.invites.keys())
            if (k.split("\n")[1] === uid)
                n++;
        return n;
    }
    countInvitesFrom(uid) {
        let n = 0;
        for (const k of this.invites.keys())
            if (k.split("\n")[0] === uid)
                n++;
        return n;
    }
    invitesTo(uid, limit) {
        const out = [];
        for (const [k, at] of this.invites) {
            const [f, t] = k.split("\n");
            if (t === uid)
                out.push(this.row(f, at));
        }
        return out.sort((x, y) => y.at - x.at).slice(0, limit);
    }
    invitesFrom(uid, limit) {
        const out = [];
        for (const [k, at] of this.invites) {
            const [f, t] = k.split("\n");
            if (f === uid)
                out.push(this.row(t, at));
        }
        return out.sort((x, y) => y.at - x.at).slice(0, limit);
    }
    acceptInvite(from, to, now) {
        if (!this.invites.delete(`${from}\n${to}`))
            return false;
        this.invites.delete(`${to}\n${from}`);
        if (!this.friends.has(pairKey(from, to)))
            this.friends.set(pairKey(from, to), now);
        return true;
    }
    block(a, b, now) {
        this.friends.delete(pairKey(a, b));
        this.invites.delete(`${a}\n${b}`);
        this.invites.delete(`${b}\n${a}`);
        if (!this.blocks.has(`${a}\n${b}`))
            this.blocks.set(`${a}\n${b}`, now);
    }
    unblock(a, b) {
        return this.blocks.delete(`${a}\n${b}`);
    }
    isBlocked(a, b) {
        return this.blocks.has(`${a}\n${b}`) || this.blocks.has(`${b}\n${a}`);
    }
    countBlocked(uid) {
        let n = 0;
        for (const k of this.blocks.keys())
            if (k.split("\n")[0] === uid)
                n++;
        return n;
    }
    listBlocked(uid, limit) {
        const out = [];
        for (const [k, at] of this.blocks) {
            const [a, b] = k.split("\n");
            if (a === uid)
                out.push(this.row(b, at));
        }
        return out.sort((x, y) => y.at - x.at).slice(0, limit);
    }
    blockedBy(uid, limit) {
        const out = [];
        for (const k of this.blocks.keys()) {
            const [a, b] = k.split("\n");
            if (b === uid)
                out.push(a);
        }
        return out.slice(0, limit);
    }
    appendDm(from, to, text, q, now, keep) {
        const r = { id: ++this.seq, from, to, text, q, at: now };
        this.dms.push(r);
        const k = pairKey(from, to);
        const mine = this.dms.filter((d) => pairKey(d.from, d.to) === k);
        if (mine.length > keep) {
            const drop = new Set(mine.slice(0, mine.length - keep));
            this.dms = this.dms.filter((d) => !drop.has(d));
        }
        return { ...r };
    }
    dmHistory(a, b, before, limit) {
        const k = pairKey(a, b);
        return this.dms
            .filter((d) => pairKey(d.from, d.to) === k && (!before || d.id < before))
            .sort((x, y) => y.id - x.id)
            .slice(0, limit)
            .map((d) => ({ ...d }));
    }
    dmGet(id) {
        const d = this.dms.find((x) => x.id === id);
        return d ? { ...d } : null;
    }
    setRead(uid, peer, at) {
        const k = `${uid}\n${peer}`;
        this.reads.set(k, Math.max(this.reads.get(k) ?? 0, at));
    }
    unreadBy(uid, limit) {
        const out = new Map();
        for (const d of this.dms) {
            if (d.to !== uid || d.at <= (this.reads.get(`${uid}\n${d.from}`) ?? 0))
                continue;
            if (!out.has(d.from) && out.size >= limit)
                continue;
            out.set(d.from, (out.get(d.from) ?? 0) + 1);
        }
        return out;
    }
    prune(dmBefore, invBefore, batch) {
        let n = 0;
        const keep = [];
        for (const d of this.dms) {
            if (d.at < dmBefore && n < batch)
                n++;
            else
                keep.push(d);
        }
        this.dms = keep;
        for (const [k, at] of [...this.invites])
            if (at < invBefore && n < batch) {
                this.invites.delete(k);
                n++;
            }
        return n;
    }
    sizeBytes() {
        let n = 0;
        for (const d of this.dms)
            n += 64 + (d.text?.length ?? 0) * 2;
        return n + this.users.size * 128;
    }
    checkpoint() { }
    close() { }
}

// ─────────── lib/world/social/sqlite.ts ───────────
export const SQLITE_VERSION = 1;
/** MIGRATIONS[i]: phiên bản i → i + 1 (KHÔNG sửa bản đã phát hành — chỉ thêm bản mới cuối mảng) */
// (mỗi câu lệnh một chuỗi rồi nối: chuỗi mẫu nhiều dòng mang theo kiểu xuống dòng của tệp nguồn vào realtime/social.mjs)
export const MIGRATIONS = [
    [
        "CREATE TABLE users(uid TEXT PRIMARY KEY, pk TEXT NOT NULL UNIQUE, name TEXT NOT NULL DEFAULT '',",
        " hidden_online INTEGER NOT NULL DEFAULT 0 CHECK(hidden_online IN (0, 1)), seen INTEGER NOT NULL DEFAULT 0, updated INTEGER NOT NULL DEFAULT 0) STRICT;",
        "CREATE TABLE friend(a TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE, b TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,",
        " since INTEGER NOT NULL, PRIMARY KEY(a, b), CHECK(a < b)) STRICT, WITHOUT ROWID;",
        "CREATE INDEX friend_b ON friend(b);",
        "CREATE TABLE invite(fr TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE, rc TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,",
        " at INTEGER NOT NULL, PRIMARY KEY(fr, rc), CHECK(fr <> rc)) STRICT, WITHOUT ROWID;",
        "CREATE INDEX invite_rc ON invite(rc, at);",
        "CREATE INDEX invite_at ON invite(at);",
        "CREATE TABLE block(a TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE, b TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,",
        " at INTEGER NOT NULL, PRIMARY KEY(a, b), CHECK(a <> b)) STRICT, WITHOUT ROWID;",
        "CREATE INDEX block_b ON block(b);",
        "CREATE TABLE dm(id INTEGER PRIMARY KEY AUTOINCREMENT, a TEXT NOT NULL, b TEXT NOT NULL, fr TEXT NOT NULL, rc TEXT NOT NULL,",
        " text TEXT, q TEXT, at INTEGER NOT NULL, CHECK(a < b), CHECK((fr = a AND rc = b) OR (fr = b AND rc = a)),",
        " CHECK((text IS NULL) <> (q IS NULL)), CHECK(text IS NULL OR length(text) <= 300)) STRICT;",
        "CREATE INDEX dm_pair ON dm(a, b, id);",
        "CREATE INDEX dm_rc ON dm(rc, at);",
        "CREATE INDEX dm_at ON dm(at);",
        "CREATE TABLE seen(uid TEXT NOT NULL, peer TEXT NOT NULL, last_read INTEGER NOT NULL, PRIMARY KEY(uid, peer)) STRICT, WITHOUT ROWID;",
    ].join(""),
];
const num = (v) => (typeof v === "bigint" ? Number(v) : typeof v === "number" ? v : Number(v) || 0);
const str = (v) => (typeof v === "string" ? v : v == null ? "" : String(v));
const peer = (r) => ({ uid: str(r.uid), key: str(r.pk), name: str(r.name), hidden: num(r.hidden_online) === 1, seen: num(r.seen), at: num(r.at) });
const dmRow = (r) => ({ id: num(r.id), from: str(r.fr), to: str(r.rc), text: r.text == null ? null : str(r.text), q: r.q == null ? null : str(r.q), at: num(r.at) });
/** PRAGMA + migration; trả phiên bản sau khi nâng */
export function migrateSqlite(db) {
    db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON; PRAGMA journal_size_limit=16777216; PRAGMA busy_timeout=0;");
    let v = num(db.prepare("PRAGMA user_version").get()?.user_version);
    if (v > MIGRATIONS.length)
        throw new Error(`social.db phiên bản ${v} mới hơn mã (${MIGRATIONS.length}) — không mở`);
    while (v < MIGRATIONS.length) {
        db.exec("BEGIN IMMEDIATE");
        try {
            db.exec(MIGRATIONS[v]);
            // user_version không nhận tham số — v là số nguyên do mã đặt, không phải dữ liệu người dùng
            db.exec(`PRAGMA user_version=${v + 1}`);
            db.exec("COMMIT");
        }
        catch (e) {
            db.exec("ROLLBACK");
            throw e;
        }
        v++;
    }
    return v;
}
export class SqliteSocialStore {
    kind = "sqlite";
    db;
    s = {};
    constructor(db) {
        this.db = db;
        migrateSqlite(db);
        const P = (k, sql) => void (this.s[k] = db.prepare(sql));
        const U = "u.uid AS uid, u.pk AS pk, u.name AS name, u.hidden_online AS hidden_online, u.seen AS seen";
        P("upUser", "INSERT INTO users(uid, pk, name, updated) VALUES(?, ?, ?, ?) ON CONFLICT(uid) DO UPDATE SET pk = excluded.pk, name = excluded.name, updated = excluded.updated");
        P("user", "SELECT uid, pk, name, hidden_online, seen FROM users WHERE uid = ?");
        P("userByKey", "SELECT uid, pk, name, hidden_online, seen FROM users WHERE pk = ?");
        P("hide", "UPDATE users SET hidden_online = ? WHERE uid = ?");
        P("seen", "UPDATE users SET seen = ? WHERE uid = ?");
        P("isFriend", "SELECT 1 AS x FROM friend WHERE a = ? AND b = ?");
        P("cntFriends", "SELECT (SELECT COUNT(*) FROM friend WHERE a = ?) + (SELECT COUNT(*) FROM friend WHERE b = ?) AS n");
        P("listFriends", `SELECT ${U}, f.since AS at FROM (SELECT b AS o, since FROM friend WHERE a = ? UNION ALL SELECT a AS o, since FROM friend WHERE b = ?) f JOIN users u ON u.uid = f.o ORDER BY f.since LIMIT ?`);
        P("addFriend", "INSERT INTO friend(a, b, since) VALUES(?, ?, ?) ON CONFLICT(a, b) DO NOTHING");
        P("delFriend", "DELETE FROM friend WHERE a = ? AND b = ?");
        P("addInv", "INSERT INTO invite(fr, rc, at) VALUES(?, ?, ?) ON CONFLICT(fr, rc) DO UPDATE SET at = excluded.at");
        P("hasInv", "SELECT 1 AS x FROM invite WHERE fr = ? AND rc = ?");
        P("delInv", "DELETE FROM invite WHERE fr = ? AND rc = ?");
        P("cntInvTo", "SELECT COUNT(*) AS n FROM invite WHERE rc = ?");
        P("cntInvFrom", "SELECT COUNT(*) AS n FROM invite WHERE fr = ?");
        P("invTo", `SELECT ${U}, i.at AS at FROM invite i JOIN users u ON u.uid = i.fr WHERE i.rc = ? ORDER BY i.at DESC LIMIT ?`);
        P("invFrom", `SELECT ${U}, i.at AS at FROM invite i JOIN users u ON u.uid = i.rc WHERE i.fr = ? ORDER BY i.at DESC LIMIT ?`);
        P("addBlock", "INSERT INTO block(a, b, at) VALUES(?, ?, ?) ON CONFLICT(a, b) DO NOTHING");
        P("delBlock", "DELETE FROM block WHERE a = ? AND b = ?");
        P("isBlocked", "SELECT 1 AS x FROM block WHERE (a = ? AND b = ?) OR (a = ? AND b = ?) LIMIT 1");
        P("cntBlocked", "SELECT COUNT(*) AS n FROM block WHERE a = ?");
        P("listBlocked", `SELECT ${U}, k.at AS at FROM block k JOIN users u ON u.uid = k.b WHERE k.a = ? ORDER BY k.at DESC LIMIT ?`);
        P("blockedBy", "SELECT a FROM block WHERE b = ? LIMIT ?");
        P("addDm", "INSERT INTO dm(a, b, fr, rc, text, q, at) VALUES(?, ?, ?, ?, ?, ?, ?)");
        P("trimDm", "DELETE FROM dm WHERE a = ? AND b = ? AND id <= (SELECT id FROM dm WHERE a = ? AND b = ? ORDER BY id DESC LIMIT 1 OFFSET ?)");
        P("dmHist", "SELECT id, fr, rc, text, q, at FROM dm WHERE a = ? AND b = ? AND id < ? ORDER BY id DESC LIMIT ?");
        P("dmGet", "SELECT id, fr, rc, text, q, at FROM dm WHERE id = ?");
        P("setRead", "INSERT INTO seen(uid, peer, last_read) VALUES(?, ?, ?) ON CONFLICT(uid, peer) DO UPDATE SET last_read = max(last_read, excluded.last_read)");
        P("unread", "SELECT d.fr AS fr, COUNT(*) AS n FROM dm d LEFT JOIN seen s ON s.uid = d.rc AND s.peer = d.fr WHERE d.rc = ? AND d.at > COALESCE(s.last_read, 0) GROUP BY d.fr LIMIT ?");
        P("pruneDm", "DELETE FROM dm WHERE id IN (SELECT id FROM dm WHERE at < ? ORDER BY at LIMIT ?)");
        P("pruneInv", "DELETE FROM invite WHERE (fr, rc) IN (SELECT fr, rc FROM invite WHERE at < ? ORDER BY at LIMIT ?)");
        P("pages", "SELECT (SELECT page_count FROM pragma_page_count()) * (SELECT page_size FROM pragma_page_size()) AS n");
    }
    /** chạy f trong một giao dịch ghi */
    tx(f) {
        this.db.exec("BEGIN IMMEDIATE");
        try {
            const r = f();
            this.db.exec("COMMIT");
            return r;
        }
        catch (e) {
            try {
                this.db.exec("ROLLBACK");
            }
            catch { }
            throw e;
        }
    }
    user0(r) {
        return r ? { uid: str(r.uid), key: str(r.pk), name: str(r.name), hidden: num(r.hidden_online) === 1, seen: num(r.seen) } : null;
    }
    upsertUser(uid, key, name, now) {
        this.s.upUser.run(uid, key, name, now);
    }
    user(uid) {
        return this.user0(this.s.user.get(uid));
    }
    userByKey(key) {
        return this.user0(this.s.userByKey.get(key));
    }
    setHidden(uid, on) {
        this.s.hide.run(on ? 1 : 0, uid);
    }
    touchSeen(uid, now) {
        this.s.seen.run(now, uid);
    }
    isFriend(a, b) {
        const [x, y] = a < b ? [a, b] : [b, a];
        return !!this.s.isFriend.get(x, y);
    }
    countFriends(uid) {
        return num(this.s.cntFriends.get(uid, uid)?.n);
    }
    listFriends(uid, limit) {
        return this.s.listFriends.all(uid, uid, limit).map(peer);
    }
    removeFriend(a, b) {
        const [x, y] = a < b ? [a, b] : [b, a];
        return num(this.s.delFriend.run(x, y).changes) > 0;
    }
    addInvite(from, to, now) {
        this.s.addInv.run(from, to, now);
    }
    hasInvite(from, to) {
        return !!this.s.hasInv.get(from, to);
    }
    removeInvite(from, to) {
        return num(this.s.delInv.run(from, to).changes) > 0;
    }
    countInvitesTo(uid) {
        return num(this.s.cntInvTo.get(uid)?.n);
    }
    countInvitesFrom(uid) {
        return num(this.s.cntInvFrom.get(uid)?.n);
    }
    invitesTo(uid, limit) {
        return this.s.invTo.all(uid, limit).map(peer);
    }
    invitesFrom(uid, limit) {
        return this.s.invFrom.all(uid, limit).map(peer);
    }
    acceptInvite(from, to, now) {
        return this.tx(() => {
            if (num(this.s.delInv.run(from, to).changes) === 0)
                return false;
            this.s.delInv.run(to, from);
            const [x, y] = from < to ? [from, to] : [to, from];
            this.s.addFriend.run(x, y, now);
            return true;
        });
    }
    block(a, b, now) {
        this.tx(() => {
            const [x, y] = a < b ? [a, b] : [b, a];
            this.s.delFriend.run(x, y);
            this.s.delInv.run(a, b);
            this.s.delInv.run(b, a);
            this.s.addBlock.run(a, b, now);
        });
    }
    unblock(a, b) {
        return num(this.s.delBlock.run(a, b).changes) > 0;
    }
    isBlocked(a, b) {
        return !!this.s.isBlocked.get(a, b, b, a);
    }
    countBlocked(uid) {
        return num(this.s.cntBlocked.get(uid)?.n);
    }
    listBlocked(uid, limit) {
        return this.s.listBlocked.all(uid, limit).map(peer);
    }
    blockedBy(uid, limit) {
        return this.s.blockedBy.all(uid, limit).map((r) => str(r.a));
    }
    appendDm(from, to, text, q, now, keep) {
        const [a, b] = from < to ? [from, to] : [to, from];
        return this.tx(() => {
            const r = this.s.addDm.run(a, b, from, to, text, q, now);
            this.s.trimDm.run(a, b, a, b, keep);
            return { id: num(r.lastInsertRowid), from, to, text, q, at: now };
        });
    }
    dmHistory(a, b, before, limit) {
        const [x, y] = a < b ? [a, b] : [b, a];
        return this.s.dmHist.all(x, y, before > 0 ? before : Number.MAX_SAFE_INTEGER, limit).map(dmRow);
    }
    dmGet(id) {
        const r = this.s.dmGet.get(id);
        return r ? dmRow(r) : null;
    }
    setRead(uid, peerUid, at) {
        this.s.setRead.run(uid, peerUid, at);
    }
    unreadBy(uid, limit) {
        const out = new Map();
        for (const r of this.s.unread.all(uid, limit))
            out.set(str(r.fr), num(r.n));
        return out;
    }
    prune(dmBefore, invBefore, batch) {
        const n = num(this.s.pruneDm.run(dmBefore, batch).changes);
        return n + num(this.s.pruneInv.run(invBefore, Math.max(0, batch - n)).changes);
    }
    sizeBytes() {
        return num(this.s.pages.get()?.n);
    }
    checkpoint() {
        this.db.exec("PRAGMA wal_checkpoint(PASSIVE)");
    }
    close() {
        this.db.close();
    }
}

// ─────────── lib/world/social/service.ts ───────────
/**
 * Luật nghiệp vụ bạn bè / chặn / nhắn riêng — CHỈ gọi interface SocialStore (đổi SQLite → Postgres không phải sửa file này).
 * Hạn mức theo người (Actor.b — giữ theo uid, kết nối lại không làm đầy lại); kiểm hạn mức TRƯỚC mọi truy cập DB, vượt → từ chối,
 * không ghi gì. Lý do từ chối không tiết lộ chuyện bị chặn (người bị chặn chỉ nhận "cant").
 * realtime/friends.mjs gọi các hàm này; tests/world/socialService.test.ts chạy trên MemorySocialStore + SqliteSocialStore.
 */

export const newActor = (uid) => ({ uid, b: {}, w: {} });
const no = (why) => ({ ok: false, why });
/**
 * me mời `to`. met = đã gặp trong game (cùng phòng / cùng tổ / vừa cùng tổ) — server quyết, không tin client.
 * Hai người mời nhau → thành bạn luôn (auto).
 */
export function inviteOp(st, me, to, met, now) {
    if (to === me.uid)
        return no("self");
    if (!met)
        return no("notmet");
    if (!peekQuota(me.w, "inviteHour", now) || !peekQuota(me.w, "inviteDay", now))
        return no("quota");
    takeQuota(me.w, "inviteHour", now);
    takeQuota(me.w, "inviteDay", now);
    if (st.isBlocked(me.uid, to))
        return no("cant");
    if (st.isFriend(me.uid, to))
        return no("already");
    if (st.hasInvite(me.uid, to))
        return no("pending");
    if (st.hasInvite(to, me.uid)) {
        const r = acceptOp(st, me, to, now);
        return r.ok ? { ok: true, auto: true } : r;
    }
    if (st.countFriends(me.uid) >= SOCIAL.MAX_FRIENDS)
        return no("full");
    if (st.countFriends(to) >= SOCIAL.MAX_FRIENDS)
        return no("theirfull");
    if (st.countInvitesFrom(me.uid) >= SOCIAL.MAX_PENDING)
        return no("many");
    if (st.countInvitesTo(to) >= SOCIAL.MAX_PENDING)
        return no("busy");
    st.addInvite(me.uid, to, now);
    return { ok: true, auto: false };
}
/** me nhận lời mời của `from` */
export function acceptOp(st, me, from, now) {
    if (!st.hasInvite(from, me.uid))
        return no("none");
    if (st.isBlocked(me.uid, from)) {
        st.removeInvite(from, me.uid);
        return no("none");
    }
    if (st.countFriends(me.uid) >= SOCIAL.MAX_FRIENDS)
        return no("full");
    if (st.countFriends(from) >= SOCIAL.MAX_FRIENDS)
        return no("theirfull");
    return st.acceptInvite(from, me.uid, now) ? { ok: true } : no("none");
}
/** me từ chối lời mời của `from` (người mời không được báo) */
export function declineOp(st, me, from) {
    return st.removeInvite(from, me.uid) ? { ok: true } : no("none");
}
/** me huỷ lời mời đã gửi cho `to` */
export function cancelOp(st, me, to, now) {
    if (!takeQuota(me.w, "mod", now))
        return no("quota");
    return st.removeInvite(me.uid, to) ? { ok: true } : no("none");
}
/** me huỷ kết bạn với `other` */
export function removeOp(st, me, other, now) {
    if (!takeQuota(me.w, "mod", now))
        return no("quota");
    return st.removeFriend(me.uid, other) ? { ok: true } : no("nofriend");
}
/** me chặn `other`: mất tình bạn + lời mời hai chiều; từ đó không nhận lời mời / tin nhắn / không thấy nhau ở "Đang online" */
export function blockOp(st, me, other, now) {
    if (other === me.uid)
        return no("self");
    if (!takeQuota(me.w, "mod", now))
        return no("quota");
    if (st.countBlocked(me.uid) >= SOCIAL.MAX_BLOCKS)
        return no("full");
    st.block(me.uid, other, now);
    return { ok: true };
}
export function unblockOp(st, me, other, now) {
    if (!takeQuota(me.w, "mod", now))
        return no("quota");
    return st.unblock(me.uid, other) ? { ok: true } : no("none");
}
/**
 * me nhắn cho `to` (chỉ khi là bạn, không ai chặn ai). Thứ tự: hạn mức → quan hệ → dung lượng DB → lọc chữ → chống lặp → ghi.
 * text đã qua lọc; q = câu chat nhanh (đã kiểm ở validDm).
 */
export function dmOp(st, me, to, msg, now, o) {
    if (to === me.uid)
        return no("self");
    if (!peekRate(me.b, "dm", now))
        return no("rate");
    if (!peekQuota(me.w, "dmDay", now))
        return no("quota");
    takeRate(me.b, "dm", now);
    takeQuota(me.w, "dmDay", now);
    if (!st.isFriend(me.uid, to))
        return no("nofriend");
    if (st.isBlocked(me.uid, to))
        return no("cant");
    if (o.dbFull)
        return no("dbfull");
    let text = null;
    let q = null;
    let key = "";
    if ("text" in msg) {
        const f = o.filter(msg.text);
        if (f.empty)
            return no(f.text ? "masked" : "empty");
        text = f.text;
        key = f.key;
    }
    else {
        q = msg.q;
        key = `q:${msg.q}`;
    }
    if (me.dup && me.dup.key === key && now - me.dup.at < SOCIAL.DUP_MS)
        return no("dup");
    me.dup = { key, at: now };
    return { ok: true, row: st.appendDm(me.uid, to, text, q, now, SOCIAL.DM_KEEP) };
}
/** lịch sử: chỉ khi đang là bạn */
export function historyOp(st, me, other, before) {
    if (!st.isFriend(me.uid, other))
        return no("nofriend");
    const rows = st.dmHistory(me.uid, other, before, SOCIAL.DM_PAGE + 1);
    return { ok: true, list: rows.slice(0, SOCIAL.DM_PAGE), more: rows.length > SOCIAL.DM_PAGE };
}
/**
 * báo cáo tin nhắn riêng: chỉ NGƯỜI NHẬN báo được; kèm ngữ cảnh ≤ 10 tin trước đó của cặp (cho giáo viên xem).
 * Hạn mức + "mỗi tin một lần" do lớp gọi giữ (theo kết nối, như báo cáo chat).
 */
export function reportCtx(st, me, id) {
    const row = st.dmGet(id);
    if (!row || row.to !== me.uid)
        return no("none");
    const ctx = st.dmHistory(row.from, row.to, row.id, 10).reverse();
    return { ok: true, row, ctx };
}
