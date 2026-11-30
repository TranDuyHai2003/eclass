// AUTO-SINH từ lib/world/farm/farmNet.ts bằng scripts/gen-realtime.mjs — ĐỪNG SỬA TAY (sửa file .ts rồi chạy lại script).
// ─────────── lib/world/farm/farmNet.ts ───────────
/**
 * Làng Bến Mây · F2 — luật cộng đồng dùng CHUNG cho client và máy chủ realtime (thuần, KHÔNG import gì — sinh sang
 * realtime/farmnet.mjs bằng scripts/gen-realtime.mjs; test: tests/world/farmNet.test.ts).
 *
 *  • Ghé Vườn: ảnh chụp vườn gọn (≤ 160 ô) chủ vườn gửi lên; khách xem, TƯỚI HỘ được ô có cây sống đang khô (không phá được:
 *    không cuốc / gieo / thu / nhổ), mỗi khách ≤ HELP_DAY lần / vườn / ngày thật, mỗi ô 1 lần / khách / ngày.
 *  • Hộp Thư Lá: lá thư = câu mẫu (id) + dòng chữ tự do ngắn (lọc bằng bộ lọc chat ở máy chủ) + quà nhỏ (≤ GIFT_MAX món cùng loại).
 *  • Đổi 1–1: phiên đổi hai người, mỗi bên bày ≤ TRADE_SLOTS loại; sửa đồ thì cả hai mất "khoá"; cả hai khoá → xem lại →
 *    cả hai "đồng ý" mới xong. Chỉ đồ trong game; không xu, không tiền thật, không may rủi.
 * Mọi hàm kiểm trả null / { ok: false } với dữ liệu lạ — KHÔNG ném lỗi (máy chủ không sập vì gói hỏng).
 */
export const FN = {
    /** ô tối đa trong ảnh chụp vườn */
    TILES: 160,
    /** byte JSON tối đa của một gói vườn */
    GARDEN_BYTES: 9000,
    /** lượt tưới hộ / khách / vườn / ngày */
    HELP_DAY: 12,
    /** thư tối đa trong một hộp (cũ nhất bị đẩy ra) */
    MAILBOX: 30,
    /** thư gửi / người / ngày */
    MAIL_DAY: 12,
    /** chữ tự do trong thư */
    MAIL_TEXT: 120,
    GIFT_MAX: 5,
    TRADE_SLOTS: 4,
    TRADE_N: 20,
    /** khoảng cách tối đa (m) để mời đổi đồ */
    TRADE_R: 8,
    /** phiên đổi bỏ trống quá lâu (ms) thì huỷ */
    TRADE_IDLE: 180000,
    /** số câu mẫu của thư (khớp LEAF_PHRASES ở client) */
    PHRASES: 12,
    NAME: 24,
};
const CROPS = ["radish", "cabbage", "tomato"];
/** khoá món hợp lệ trong giỏ: "radish:0…2" | "seed:radish" | "compost" | "wood" (gỗ cành khô — vật liệu Cầu Gom Gỗ) */
export function validItem(k) {
    if (typeof k !== "string" || k.length > 16)
        return false;
    if (k === "compost" || k === "wood")
        return true;
    const [a, b] = k.split(":");
    if (a === "seed")
        return CROPS.includes(b);
    return CROPS.includes(a) && (b === "0" || b === "1" || b === "2");
}
const int = (v, a, b) => (typeof v === "number" && Number.isInteger(v) && v >= a && v <= b ? v : null);
export const WILT = 2;
export const DEAD = 4;
export function validGarden(o) {
    if (!o || typeof o !== "object")
        return null;
    const g = o;
    const day = int(g.day, 0, 1e6);
    const min = int(g.min, 0, 26 * 60);
    const season = int(g.season, 0, 3);
    if (day === null || min === null || season === null || !Array.isArray(g.t) || g.t.length > FN.TILES)
        return null;
    const t = [];
    const seen = new Set();
    for (const r of g.t) {
        if (!Array.isArray(r) || r.length !== 7)
            return null;
        const x = int(r[0], -120, 120);
        const z = int(r[1], -120, 120);
        const wet = int(r[2], 0, 100);
        const crop = int(r[3], 0, 3);
        const st = int(r[4], 0, 5);
        const q = int(r[5], 0, 2);
        const fert = int(r[6], 0, 7);
        if (x === null || z === null || wet === null || crop === null || st === null || q === null || fert === null)
            return null;
        if ((crop === 0) !== (st === 0))
            return null;
        const k = `${x},${z}`;
        if (seen.has(k))
            return null;
        seen.add(k);
        t.push([x, z, wet, crop, st, q, fert]);
    }
    return { day, min, season, t };
}
/** ô tưới hộ được: có cây còn sống (không chết), đất đang khô (ẩm ≤ 20 %) */
export function helpable(g, x2, z2) {
    const i = g.t.findIndex((r) => r[0] === x2 && r[1] === z2);
    if (i < 0)
        return -1;
    const r = g.t[i];
    return r[3] > 0 && !(r[6] & DEAD) && r[2] <= 20 ? i : -1;
}
/**
 * Khách tưới hộ ô (x2, z2): kiểm luật + hạn mức (`log`: khoá "khách|ngày" → danh sách ô đã tưới hôm nay). Thành công: sửa ảnh chụp
 * (ẩm 100, cây héo hồi lại như khi chủ tưới — chủ áp đúng luật farmSim khi nhận) và ghi sổ.
 */
export function applyHelp(g, x2, z2, log) {
    if (log.length >= FN.HELP_DAY)
        return { ok: false, why: "limit" };
    const k = `${x2},${z2}`;
    if (log.includes(k))
        return { ok: false, why: "again" };
    const i = helpable(g, x2, z2);
    if (i < 0)
        return { ok: false, why: "tile" };
    g.t[i][2] = 100;
    if (g.t[i][6] & WILT) {
        g.t[i][6] &= ~WILT;
        g.t[i][5] = Math.max(0, g.t[i][5] - 1);
    }
    log.push(k);
    return { ok: true };
}
/** số ô chín / số ô có cây (thẻ trong danh sách Ghé Vườn) */
export function gardenStats(g) {
    let crops = 0;
    let ripe = 0;
    let thirsty = 0;
    for (const r of g.t) {
        if (!r[3] || r[6] & DEAD)
            continue;
        crops++;
        if (r[4] === 5 && !(r[6] & WILT))
            ripe++;
        if (r[2] <= 20)
            thirsty++;
    }
    return { crops, ripe, thirsty };
}
/** thư từ client (chữ CHƯA lọc — máy chủ lọc bằng bộ lọc chat rồi mới lưu) */
export function validLetter(o) {
    if (!o || typeof o !== "object")
        return null;
    const m = o;
    const p = int(m.p, 0, FN.PHRASES - 1);
    if (p === null)
        return null;
    const x = typeof m.x === "string" ? m.x.normalize("NFC").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, FN.MAIL_TEXT) : "";
    let g = null;
    if (m.g != null) {
        const gg = m.g;
        const n = int(gg?.n, 1, FN.GIFT_MAX);
        if (!validItem(gg?.k) || n === null)
            return null;
        g = { k: gg.k, n };
    }
    return { p, x, g };
}
export function newTrade(id, a, b, now) {
    return { id, a: { id: a, items: {}, lock: false, ok: false }, b: { id: b, items: {}, lock: false, ok: false }, stage: "edit", at: now, rev: 0 };
}
const sideOf = (t, who) => (t.a.id === who ? t.a : t.b.id === who ? t.b : null);
/** đồ bày (thay toàn bộ): ≤ TRADE_SLOTS loại, mỗi loại 1…TRADE_N; sai → null */
export function validOffer(o) {
    if (!o || typeof o !== "object" || Array.isArray(o))
        return null;
    const out = {};
    const ent = Object.entries(o);
    if (ent.length > FN.TRADE_SLOTS)
        return null;
    for (const [k, v] of ent) {
        const n = int(v, 1, FN.TRADE_N);
        if (!validItem(k) || n === null)
            return null;
        out[k] = n;
    }
    return out;
}
/**
 * Một thao tác của `who`. Đổi đồ → mọi khoá / đồng ý về 0 (chống tráo đồ phút chót). Hai bên khoá → "review".
 * Ở "review", hai bên "ok" → "done". Huỷ lúc nào cũng được.
 */
export function tradeAct(t, who, m, now) {
    const s = sideOf(t, who);
    if (!s)
        return { ok: false, why: "who" };
    if (t.stage === "done" || t.stage === "cancel")
        return { ok: false, why: "closed" };
    t.at = now;
    switch (m.op) {
        case "cancel":
            t.stage = "cancel";
            t.rev++;
            return { ok: true };
        case "set": {
            if (t.stage !== "edit")
                return { ok: false, why: "stage" };
            const items = validOffer(m.items);
            if (!items)
                return { ok: false, why: "bad" };
            s.items = items;
            t.a.lock = t.b.lock = t.a.ok = t.b.ok = false;
            t.rev++;
            return { ok: true };
        }
        case "lock":
            if (t.stage !== "edit")
                return { ok: false, why: "stage" };
            if (!Object.keys(t.a.items).length && !Object.keys(t.b.items).length)
                return { ok: false, why: "empty" };
            s.lock = true;
            if (t.a.lock && t.b.lock)
                t.stage = "review";
            t.rev++;
            return { ok: true };
        case "unlock":
            t.stage = "edit";
            t.a.lock = t.b.lock = t.a.ok = t.b.ok = false;
            t.rev++;
            return { ok: true };
        case "ok":
            if (t.stage !== "review")
                return { ok: false, why: "stage" };
            s.ok = true;
            if (t.a.ok && t.b.ok)
                t.stage = "done";
            t.rev++;
            return { ok: true };
        default:
            return { ok: false, why: "op" };
    }
}
/** gói gửi client: `me` thấy bên mình là "me" */
export function tradeView(t, me) {
    const mine = t.a.id === me ? t.a : t.b;
    const other = t.a.id === me ? t.b : t.a;
    return { id: t.id, stage: t.stage, rev: t.rev, me: { items: mine.items, lock: mine.lock, ok: mine.ok }, them: { id: other.id, items: other.items, lock: other.lock, ok: other.ok } };
}
export function take(b, now, perSec, burst) {
    b.tokens = Math.min(burst, b.tokens + ((now - b.at) / 1000) * perSec);
    b.at = now;
    if (b.tokens < 1)
        return false;
    b.tokens -= 1;
    return true;
}
/** tên hiển thị gọn (cùng quy tắc tên người chơi: chữ, số, dấu cách . _ ' -) */
export function cleanFarmName(raw) {
    if (typeof raw !== "string")
        return "";
    const s = raw.normalize("NFC").replace(/\s+/g, " ").replace(/[^\p{L}\p{M}\p{N} ._'-]/gu, "").replace(/ +/g, " ").trim();
    return Array.from(s).slice(0, FN.NAME).join("").trim();
}
// ═══════════ F2 cộng đồng (1/12): Cầu Gom Gỗ · Đèn Trôi Bến · Chợ Trải Khăn ═══════════
// ───────── Cầu Gom Gỗ: cả làng góp gỗ, cầu hiện dần theo mốc ─────────
/** mốc (gỗ): khung 16 → 20 thanh ván × 2 gỗ → lan can 24 → cổng + đèn 20 = 100 */
export const GB = { FRAME: 16, PLANKS: 20, PER_PLANK: 2, RAIL: 24, ROOF: 20, GOAL: 100, MSG_MAX: 20, DAY_MAX: 40, TOP: 8 };
export function bridgeView(total) {
    const t = Math.max(0, Math.min(GB.GOAL, Math.floor(Number.isFinite(total) ? total : 0)));
    const deckEnd = GB.FRAME + GB.PLANKS * GB.PER_PLANK;
    const railEnd = deckEnd + GB.RAIL;
    const planks = t < GB.FRAME ? 0 : Math.min(GB.PLANKS, Math.floor((t - GB.FRAME) / GB.PER_PLANK));
    const stage = t >= GB.GOAL ? 4 : t >= railEnd ? 3 : t >= deckEnd ? 2 : t >= GB.FRAME ? 1 : 0;
    const next = stage === 0 ? GB.FRAME : stage === 1 ? GB.FRAME + (planks + 1) * GB.PER_PLANK : stage === 2 ? railEnd : stage === 3 ? GB.GOAL : null;
    return { stage, planks, total: t, next };
}
/** góp n gỗ (đã kiểm hạn mức ngày `today` của người góp): trả số gỗ THẬT được nhận (không vượt mục tiêu / hạn mức) */
export function woodAccept(total, today, n) {
    const k = int(n, 1, GB.MSG_MAX);
    if (k === null)
        return 0;
    return Math.max(0, Math.min(k, GB.DAY_MAX - today, GB.GOAL - total));
}
// ───────── Đèn Trôi Bến: thả đèn hoa sen nối dòng theo quy luật màu ─────────
/** 0 son · 1 vàng · 2 lam · 3 trắng */
export const LAN_COLORS = 4;
/** mẫu lặp theo bậc (dễ → khó). Bà Gió thả trước một lượt mẫu; dòng trọn khi đủ LAN_REPS lượt */
export const MOTIFS = [
    [0, 2],
    [1, 1, 2],
    [0, 1, 3],
    [2, 0, 0, 1],
    [3, 1, 2, 1],
    [0, 2, 1, 2, 3],
];
export const LAN_REPS = 4;
/** giá một đèn (xu game) · đèn tối đa hiện trên mặt nước · nghỉ quá lâu (ms) thì dòng đèn tan, bảng đêm nay xoá */
export const LAN = { COST: 5, KEEP: 40, IDLE: 20 * 60 * 1000, TOP: 5 };
export const lanMotif = (c) => MOTIFS[Math.max(0, Math.min(MOTIFS.length - 1, c.lv))];
export const lanGoal = (c) => lanMotif(c).length * LAN_REPS;
/** dòng mới: Bà Gió thả sẵn một lượt mẫu */
export function lanNew(lv = 0) {
    const c = { lv: Math.max(0, Math.min(MOTIFS.length - 1, lv)), n: 0, done: 0, best: 0 };
    c.n = lanMotif(c).length;
    return c;
}
export const lanExpect = (c) => lanMotif(c)[c.n % lanMotif(c).length];
/** màu của đèn thứ i trong dòng hiện tại (để vẽ dòng đèn trên giao diện) */
export const lanColorAt = (c, i) => lanMotif(c)[i % lanMotif(c).length];
/**
 * Thả một đèn màu `color`. Đúng quy luật → dòng dài thêm; đủ LAN_REPS lượt → "dòng trọn": lên bậc mẫu mới (Bà Gió thả lượt mẫu đầu).
 * Sai → đèn vẫn trôi nhưng tắt, dòng TAN (về lại lượt mẫu đầu của bậc này) — hậu quả thật, nhưng không mất bậc.
 */
export function lanDrop(c, color) {
    const k = int(color, 0, LAN_COLORS - 1);
    if (k === null)
        return { ok: false, complete: false, valid: false };
    if (k !== lanExpect(c)) {
        c.n = lanMotif(c).length;
        return { ok: false, complete: false, valid: true };
    }
    c.n++;
    c.best = Math.max(c.best, c.n);
    if (c.n >= lanGoal(c)) {
        c.done++;
        c.lv = Math.min(MOTIFS.length - 1, c.lv + 1);
        c.n = lanMotif(c).length;
        return { ok: true, complete: true, valid: true };
    }
    return { ok: true, complete: false, valid: true };
}
export function validChain(o) {
    if (!o || typeof o !== "object")
        return null;
    const c = o;
    const lv = int(c.lv, 0, MOTIFS.length - 1);
    const n = int(c.n, 0, 999);
    const done = int(c.done, 0, 1e6);
    const best = int(c.best, 0, 1e6);
    return lv === null || n === null || done === null || best === null ? null : { lv, n, done, best };
}
// ───────── Chợ Trải Khăn: trải khăn bày ≤ 3 món, tự đặt giá trong dải ─────────
/** giá gốc (xu game) — PHẢI khớp sellPrice() của farmSim (test farmCommunity so từng món) */
const SELL = { radish: 30, cabbage: 75, tomato: 18 };
const SEED = { radish: 10, cabbage: 22, tomato: 30 };
export function basePrice(k) {
    if (!validItem(k))
        return 0;
    if (k === "compost")
        return 4;
    if (k === "wood")
        return 6;
    const [a, b] = k.split(":");
    if (a === "seed")
        return Math.floor(SEED[b] / 2);
    return Math.round(SELL[a] * [0.8, 1, 1.35][Number(b)]);
}
export const MKT = { SPOTS: 3, SLOTS: 3, N: 5, PMIN: 0.8, PMAX: 1.6 };
/** dải giá được phép của một món */
export function priceBand(k) {
    const b = basePrice(k);
    return [Math.max(1, Math.floor(b * MKT.PMIN)), Math.max(1, Math.ceil(b * MKT.PMAX))];
}
/** khăn bày: ≤ SLOTS món khác nhau, mỗi món 1…N, giá nguyên trong dải; rỗng hợp lệ (gấp khăn) */
export function validStall(o) {
    if (!Array.isArray(o) || o.length > MKT.SLOTS)
        return null;
    const out = [];
    const seen = new Set();
    for (const r of o) {
        if (!r || typeof r !== "object")
            return null;
        const it = r;
        if (!validItem(it.k) || seen.has(it.k))
            return null;
        const n = int(it.n, 1, MKT.N);
        const [lo, hi] = priceBand(it.k);
        const p = int(it.p, lo, hi);
        if (n === null || p === null)
            return null;
        seen.add(it.k);
        out.push({ k: it.k, n, p });
    }
    return out;
}
/** khách mua 1 món `k` ở khăn: trả giá đã bán (0 = không còn) — sửa khăn tại chỗ */
export function stallTake(items, k) {
    const i = items.findIndex((x) => x.k === k);
    if (i < 0)
        return 0;
    const p = items[i].p;
    items[i].n--;
    if (items[i].n <= 0)
        items.splice(i, 1);
    return p;
}
