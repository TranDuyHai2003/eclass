// scripts/glb-zfight-audit.mjs: hai mặt gần song song (lệch < 1°) nằm xa gốc toạ độ có |d₁ − d₂| nhỏ (cùng đi qua gần gốc)
// nhưng thực tế cách nhau nhiều cm → KHÔNG được tính là z-fight (báo nhầm cũ ở fk_windhouse của farm_kit.glb).
// Hai mặt song song cách 1 mm vẫn phải bị bắt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** GLB tối thiểu: một node, một mesh, một primitive gồm các tam giác cho sẵn (không chỉ mục) */
function glb(tris: number[][][]): Buffer {
  const pos = new Float32Array(tris.flat(2));
  const lo = [0, 1, 2].map((k) => Math.min(...tris.flat().map((p) => p[k])));
  const hi = [0, 1, 2].map((k) => Math.max(...tris.flat().map((p) => p[k])));
  const json = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: "probe", mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
    materials: [{ name: "m" }],
    accessors: [{ bufferView: 0, componentType: 5126, count: pos.length / 3, type: "VEC3", min: lo, max: hi }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: pos.byteLength }],
    buffers: [{ byteLength: pos.byteLength }],
  };
  let js = Buffer.from(JSON.stringify(json));
  js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
  const bin = Buffer.from(pos.buffer);
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8);
  const ch = (len: number, type: number) => {
    const b = Buffer.alloc(8);
    b.writeUInt32LE(len, 0);
    b.writeUInt32LE(type, 4);
    return b;
  };
  return Buffer.concat([head, ch(js.length, 0x4e4f534a), js, ch(bin.length, 0x004e4942), bin]);
}

function audit(tris: number[][][]): { pairs: number; same: number } {
  const dir = mkdtempSync(join(tmpdir(), "zfa-"));
  try {
    writeFileSync(join(dir, "probe.glb"), glb(tris));
    execFileSync(process.execPath, ["scripts/glb-zfight-audit.mjs", join(dir, "probe.glb"), "--kit", "--json", join(dir, "r.json")], { encoding: "utf8" });
    return Object.values(JSON.parse(readFileSync(join(dir, "r.json"), "utf8")))[0] as { pairs: number; same: number };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// tam giác nằm ngang (pháp tuyến +y) phủ x ∈ [5, 6], z ∈ [0, 1], độ cao y = f(x)
const quadTri = (f: (x: number) => number) => [
  [5, f(5), 0],
  [6, f(6), 1],
  [6, f(6), 0],
];

test("audit: hai mặt song song cách 1 mm, xa gốc → vẫn là cặp cùng chiều", () => {
  const r = audit([quadTri(() => 0), quadTri(() => 0.001)]);
  assert.equal(r.same, 1);
});

test("audit: hai mặt lệch 0,5° qua gần gốc, xa gốc 5–6 m (cách nhau 4–5 cm thật) → không báo z-fight", () => {
  const k = Math.tan((0.5 * Math.PI) / 180);
  const r = audit([quadTri(() => 0), quadTri((x) => x * k)]);
  assert.equal(r.pairs, 0);
});
