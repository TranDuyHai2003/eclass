/** NPC Lucky Boy (lib/game/npc.ts) — thuần: thứ tự ưu tiên, không nhắc rương, luôn có câu */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { buildNpcLines } from "@/lib/game/npc";
import { POINTS } from "@/lib/points/config";

describe("buildNpcLines", () => {
  test("quá hạn trước sắp hạn trước chuỗi; không bao giờ nhắc rương/bảo hiểm", () => {
    const lines = buildNpcLines({
      name: "Nguyễn Văn An",
      overdue: [{ title: "Bài 3" }],
      dueSoon: [{ title: "Bài 4", dueDate: new Date(Date.now() + 5 * 3600000) }],
      streak: { count: 3, done: 1, total: 2, frozen: false },
      nextLevel: { name: "Phú nông", toNext: 500 },
      gems: 2,
    });
    assert.match(lines[0], /Bài 3.*quá hạn/);
    assert.match(lines[1], /Bài 4.*5 giờ/);
    assert.match(lines[2], /thêm 1 bài.*4 buổi/);
    assert.ok(lines.some((l) => /Phú nông/.test(l)));
    assert.ok(lines.some((l) => /2 ngọc/.test(l)));
    assert.ok(lines.every((l) => !/rương|bảo hiểm|quay/i.test(l)), "không được nhắc rương");
    assert.ok(lines[0].includes("An"), "gọi tên riêng");
  });

  test("không có gì để nhắc → câu động viên + câu giới thiệu; chưa duyệt → câu chờ duyệt đầu tiên", () => {
    const calm = buildNpcLines({ name: "B", lifetimeEarned: 5000 });
    assert.equal(calm.length, 2);
    assert.match(calm[0], /cố lên/);
    assert.match(buildNpcLines({ canEarn: false })[0], /chờ thầy duyệt/);
    assert.match(buildNpcLines({ lifetimeEarned: 0 })[0], new RegExp(`${POINTS.homeworkSubmit.toLocaleString("vi-VN")} xu`));
  });

  test("đủ xu mua quà mục tiêu → nhắc đổi; chưa đủ → không nhắc", () => {
    assert.ok(buildNpcLines({ goal: { title: "Bim bim", price: 100 }, balance: 150 }).some((l) => /Bim bim/.test(l)));
    assert.ok(!buildNpcLines({ goal: { title: "Bim bim", price: 100 }, balance: 50 }).some((l) => /Bim bim/.test(l)));
  });
});
