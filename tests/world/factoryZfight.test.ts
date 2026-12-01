// Z-fighting GLB nhà máy (docs/ai-reviews/scenes-beauty/ZFIGHT.md): sau khi scripts/glb-zfight-fix.mjs xoá mặt khuất,
// số tam giác trong models.json phải khớp GLB thật (scripts/factory-tris-sync.mjs --check) và GLB không còn cặp mặt
// đồng phẳng cùng chiều (trừ cặp cùng một vật liệu glow_*) — đo bằng scripts/glb-zfight-audit.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const DIR = "public/world/factory";
const FILES = ["factory_machines.glb", "factory_infra.glb", "factory_props.glb", "factory_life.glb", "factory_water.glb", "factory_orbit.glb"];

test("models.json: tris.lod0 / lod1 khớp số tam giác của GLB nhà máy", (t) => {
  if (!existsSync(join(DIR, "models.json"))) return t.skip("chưa có models.json");
  const out = execFileSync(process.execPath, ["scripts/factory-tris-sync.mjs", DIR, "--check"], { encoding: "utf8" });
  assert.match(out, /khớp/);
});

test("GLB nhà máy: không còn cặp mặt đồng phẳng cùng chiều (z-fighting chắc chắn), máy dưới 3 cặp sót", (t) => {
  const files = FILES.filter((f) => existsSync(join(DIR, f)));
  if (!files.length) return t.skip("chưa có GLB");
  const tmp = mkdtempSync(join(tmpdir(), "zf-"));
  try {
    const json = join(tmp, "zf.json");
    execFileSync(process.execPath, ["scripts/glb-zfight-audit.mjs", ...files.map((f) => join(DIR, f)), "--kit", "--json", json], { encoding: "utf8" });
    const rep = JSON.parse(readFileSync(json, "utf8")) as Record<string, { same: number; sameGlow?: number }>;
    for (const [f, r] of Object.entries(rep)) {
      const real = r.same - (r.sameGlow ?? 0);
      assert.ok(real <= 2, `${f}: ${real} cặp cùng chiều`);
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
