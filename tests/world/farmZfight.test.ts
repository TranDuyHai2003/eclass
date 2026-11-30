// Z-fighting bộ kit Làng Bến Mây (docs/ai-reviews/scenes-beauty/ZFIGHT.md, PLAN farm mục "Z-fighting"): dựng bằng
// scripts/farm-kit.py (zfight_clean + sửa nguồn ở fk_cottage / fk_lily), GLB không được còn cặp mặt đồng phẳng CÙNG CHIỀU
// (chắc chắn nhấp nháy) — đo bằng scripts/glb-zfight-audit.mjs --kit. farm_kit.json phải khớp số tam giác của GLB.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const GLB = "public/world/farm/farm_kit.glb";

test("farm_kit.glb: 0 cặp mặt đồng phẳng cùng chiều (z-fighting)", (t) => {
  if (!existsSync(GLB)) return t.skip("chưa có farm_kit.glb");
  const tmp = mkdtempSync(join(tmpdir(), "zf-farm-"));
  try {
    const json = join(tmp, "zf.json");
    execFileSync(process.execPath, ["scripts/glb-zfight-audit.mjs", GLB, "--kit", "--json", json], { encoding: "utf8" });
    const rep = JSON.parse(readFileSync(json, "utf8")) as Record<string, { same: number; sameGlow?: number; top: { k: string }[]; tris: number }>;
    const r = rep[GLB] ?? Object.values(rep)[0];
    assert.equal(r.same, 0, `còn ${r.same} cặp cùng chiều: ${r.top.map((x) => x.k).join("; ")}`);
    // farm_kit.json khớp GLB (dựng lại kit thì phải dựng cả json). Audit bỏ tam giác suy biến (diện tích ≈ 0) nên cho lệch ≤ 0,05 %
    const kit = JSON.parse(readFileSync("public/world/farm/farm_kit.json", "utf8")) as { tris: number };
    assert.ok(Math.abs(kit.tris - r.tris) <= Math.max(3, kit.tris * 0.0005), `farm_kit.json (${kit.tris}) lệch số tam giác của farm_kit.glb (${r.tris})`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
