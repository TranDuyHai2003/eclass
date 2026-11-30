import { test } from "node:test";
import assert from "node:assert/strict";
import { applyPres, mergeDms, pageOf, parseBudList, parseDm, parseFriend, parseWho, seenAgo, sortFriends, type FriendView } from "@/lib/world/social/view";

const K1 = "AAAAAAAAAAA1";
const K2 = "AAAAAAAAAAA2";
const K3 = "AAAAAAAAAAA3";

test("parseBudList: lọc rác, khoá trùng, tên có ký tự ẩn; offline không giữ realm / id", () => {
  const l = parseBudList({
    friends: [
      { k: K1, name: "An‮", on: true, realm: "hub", id: "c1", unread: 3 },
      { k: K1, name: "trùng" },
      { k: "bad", name: "x" },
      { k: K2, name: "Bình", on: false, realm: "coast", id: "c2", seen: 1000 },
      null,
      "rác",
    ],
    inv: [{ k: K3, name: "Chi", at: 5 }, { k: 1 }],
    out: [],
    blocked: [{ k: K2, name: "Bình" }],
    hidden: true,
    max: 100,
  });
  assert.ok(l);
  assert.deepEqual(
    l!.friends.map((f) => [f.k, f.name, f.on, f.realm, f.id, f.unread]),
    [
      [K1, "An", true, "hub", "c1", 3],
      [K2, "Bình", false, "", "", 0],
    ],
  );
  assert.equal(l!.inv.length, 1);
  assert.equal(l!.hidden, true);
  assert.equal(parseBudList({}), null);
});

test("applyPres: cập nhật đúng người, giữ chưa đọc; ẩn = offline; khoá lạ bỏ qua", () => {
  const base: FriendView[] = [{ k: K1, name: "An", on: false, realm: "", id: "", seen: 5, unread: 2 }];
  const on = applyPres(base, { k: K1, name: "An", on: true, realm: "siren", id: "c9" });
  assert.deepEqual(on[0], { k: K1, name: "An", on: true, realm: "siren", id: "c9", seen: 5, unread: 2 });
  const off = applyPres(on, { k: K1, on: false });
  assert.equal(off[0].on, false);
  assert.equal(off[0].realm, "");
  assert.equal(applyPres(base, { k: "zz" }), base);
  assert.equal(parseFriend({ k: K1, on: true, realm: "<script>", id: "../x" })?.realm, "");
});

test("sortFriends: online trước → có tin chưa đọc → tên", () => {
  const f = (k: string, name: string, on: boolean, unread = 0): FriendView => ({ k, name, on, realm: "", id: "", seen: 0, unread });
  const s = sortFriends([f(K1, "Bình", false), f(K2, "An", false, 1), f(K3, "Chi", true)]);
  assert.deepEqual(s.map((x) => x.name), ["Chi", "An", "Bình"]);
});

test("parseWho: số theo realm hợp lệ, danh sách ≤ 50, trang kẹp", () => {
  const w = parseWho({ n: { hub: 3, "bad realm": 2, coast: -1 }, tot: 3, pg: 9, pages: 2, list: [{ name: "An", realm: "hub", fr: 1 }, { name: "", realm: "hub" }, { name: "B", realm: "x y" }] });
  assert.deepEqual(w?.n, { hub: 3 });
  assert.equal(w?.pg, 1);
  assert.deepEqual(w?.list, [{ name: "An", realm: "hub", fr: true }]);
  assert.equal(parseWho({ list: [] }), null);
});

test("parseDm / mergeDms: chữ ≤ 300, chat nhanh, rác; gộp theo id không trùng, giữ ≤ cap", () => {
  assert.deepEqual(parseDm({ id: 1, k: K1, o: 1, text: "chào", at: 5 }), { id: 1, k: K1, o: true, text: "chào", q: null, at: 5 });
  assert.deepEqual(parseDm({ id: 2, k: K1, q: "hi", at: 6 }), { id: 2, k: K1, o: false, text: null, q: "hi", at: 6 });
  assert.equal(Array.from(parseDm({ id: 3, k: K1, text: "x".repeat(900) })!.text!).length, 300);
  for (const bad of [null, { id: 0, k: K1, text: "a" }, { id: 1, k: "x", text: "a" }, { id: 1, k: K1 }, { id: 1, k: K1, q: "<b>" }]) assert.equal(parseDm(bad), null, JSON.stringify(bad));
  const a = parseDm({ id: 1, k: K1, text: "a" })!;
  const b = parseDm({ id: 2, k: K1, text: "b" })!;
  const c = parseDm({ id: 3, k: K1, text: "c" })!;
  assert.deepEqual(mergeDms([c, a], [b, a]).map((d) => d.id), [1, 2, 3]);
  assert.deepEqual(mergeDms([a, b], [c], 2).map((d) => d.id), [2, 3]);
});

test("seenAgo / pageOf", () => {
  const now = 10 * 86400000;
  assert.equal(seenAgo(0, now, true), "Ngoại tuyến");
  assert.equal(seenAgo(now - 30000, now, true), "Vừa online");
  assert.equal(seenAgo(now - 5 * 60000, now, true), "5 phút trước");
  assert.equal(seenAgo(now - 3 * 3600000, now, false), "3 h ago");
  assert.equal(seenAgo(now - 2 * 86400000, now, true), "2 ngày trước");
  const p = pageOf([1, 2, 3, 4, 5, 6, 7], 5, 3);
  assert.deepEqual(p, { items: [7], page: 2, pages: 3 });
  assert.deepEqual(pageOf([], 0, 3), { items: [], page: 0, pages: 1 });
});
