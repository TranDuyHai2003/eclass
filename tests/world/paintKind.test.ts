import { test } from "node:test";
import assert from "node:assert/strict";
import { paintKindFor } from "@/lib/world/paintKind";

test("tên vật liệu Quảng trường / cổng → đúng loại chi tiết vẽ tay", () => {
  assert.equal(paintKindFor("hm_marble"), "marble");
  assert.equal(paintKindFor("t_stone_d"), "marble");
  assert.equal(paintKindFor("wood_dark"), "wood");
  assert.equal(paintKindFor("h_bark"), "wood");
  assert.equal(paintKindFor("h_rock2"), "rock");
  assert.equal(paintKindFor("k_basalt"), "rock");
  assert.equal(paintKindFor("trim_gold"), "metal");
  assert.equal(paintKindFor("k_brass"), "metal");
  assert.equal(paintKindFor("cloth_red"), "cloth");
  assert.equal(paintKindFor("hm_roof"), "tile");
  assert.equal(paintKindFor("chair"), "wood");
});

test("từ khoá ngắn không bắt nhầm chữ ghép (core, seat, lattice, beam)", () => {
  assert.equal(paintKindFor("hx_core"), null);
  assert.equal(paintKindFor("seat_red"), null);
  assert.equal(paintKindFor("lattice_stone"), "marble");
  assert.equal(paintKindFor("t_beam_a"), null);
});

test("gạch lát sàn không thành ngói mái; gạch nung thành vữa", () => {
  assert.equal(paintKindFor("v_tile"), "marble");
  assert.equal(paintKindFor("floor_tile"), "marble");
  assert.equal(paintKindFor("brick_wall"), "plaster");
});

test("bỏ qua vật liệu phát sáng / kính / nước / lá / da / mắt / tên không rõ", () => {
  for (const n of ["glow_gold", "glow_lantern_orange", "h_glass", "k_glass", "hm_pool", "h_leaf", "h_blossom", "skin", "eye_black", "hair_a", "imp_court", "serpent", "v_floor_a", "t_book1"])
    assert.equal(paintKindFor(n), null, n);
});
