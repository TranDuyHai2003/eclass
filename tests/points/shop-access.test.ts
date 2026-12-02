/** Tiệm quà tạm thời chỉ mở cho học sinh offline (thầy quyết 24/11/2026); thầy / admin luôn vào được trang quản lý */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { SHOP_OFFLINE_ONLY, canUseShop, hasXu } from "@/lib/points/shop-access";

describe("Ai được vào Tiệm quà", () => {
  test("chỉ học sinh offline; học sinh online / khách thì không", () => {
    assert.equal(SHOP_OFFLINE_ONLY, true);
    assert.equal(canUseShop({ role: "STUDENT", studentType: "OFFLINE" }), true);
    assert.equal(canUseShop({ role: "STUDENT", studentType: "ONLINE" }), false);
    assert.equal(canUseShop({ role: "STUDENT", studentType: "ONLINE", xuEnabled: false }), false);
    assert.equal(canUseShop({ role: "STUDENT", studentType: null }), false);
    assert.equal(canUseShop(null), false);
  });
  test("02/12: học sinh online được admin bật 'Nhận xu' dùng tiệm / nhiệm vụ như offline; chưa bật thì không thấy phần xu", () => {
    assert.equal(canUseShop({ role: "STUDENT", studentType: "ONLINE", xuEnabled: true }), true);
    assert.equal(hasXu({ role: "STUDENT", studentType: "ONLINE", xuEnabled: true }), true);
    assert.equal(hasXu({ role: "STUDENT", studentType: "ONLINE", xuEnabled: false }), false);
    assert.equal(hasXu({ role: "STUDENT", studentType: "OFFLINE" }), true);
    assert.equal(hasXu({ role: "TEACHER" }), false, "giáo viên không có ví xu");
  });
  test("thầy và admin không bị chặn", () => {
    assert.equal(canUseShop({ role: "TEACHER" }), true);
    assert.equal(canUseShop({ role: "ADMIN" }), true);
  });
});
