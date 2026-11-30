#!/usr/bin/env node
// Đồng bộ số tam giác trong public/world/factory/models.json (models.<id>.tris.lod0 / lod1) với GLB thật.
// Cần sau khi GLB đổi số tam giác mà không xuất lại từ Blender — vd. scripts/glb-zfight-fix.mjs xoá mặt khuất.
//   node scripts/factory-tris-sync.mjs [thư mục=public/world/factory] [--check]
// lod0 = mọi tam giác trong cây node gốc `root` (trừ nhánh LOD1 nếu nằm trong), lod1 = cây node `lod1`.
// Chỉ ghi mục có file nằm trong man.files (machines / infra / props). --check: chỉ báo lệch, thoát mã 1 nếu có.
// Hỗ trợ GLB nén meshopt (đọc số chỉ mục từ accessor, không cần giải nén).
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const CHECK = args.includes("--check");
const dir = args.find((a) => !a.startsWith("--")) ?? "public/world/factory";
const manPath = path.join(dir, "models.json");
const man = JSON.parse(fs.readFileSync(manPath, "utf8"));

function readJson(file) {
  const b = fs.readFileSync(file);
  if (b.readUInt32LE(0) !== 0x46546c67) throw new Error(`${file}: không phải GLB`);
  return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString("utf8"));
}
const glbs = new Map();
const glb = (f) => glbs.get(f) ?? glbs.set(f, readJson(path.join(dir, f))).get(f);
// số tam giác của cây node (bỏ nhánh có tên trong `skip`)
function subtreeTris(j, name, skip) {
  const ni = j.nodes.findIndex((n) => n.name === name);
  if (ni < 0) return null;
  let t = 0;
  const visit = (i) => {
    const n = j.nodes[i];
    if (i !== ni && skip.has(n.name)) return;
    if (n.mesh !== undefined)
      for (const p of j.meshes[n.mesh].primitives) {
        if ((p.mode ?? 4) !== 4) continue;
        const c = p.indices !== undefined ? j.accessors[p.indices].count : j.accessors[p.attributes.POSITION].count;
        t += c / 3;
      }
    (n.children ?? []).forEach(visit);
  };
  visit(ni);
  return t;
}

const files = new Set(Object.values(man.files ?? {}));
let diff = 0;
for (const [id, m] of Object.entries(man.models ?? {})) {
  if (!m.file || !files.has(m.file) || !m.tris || !fs.existsSync(path.join(dir, m.file))) continue;
  const j = glb(m.file);
  const skip = new Set([m.lod1].filter(Boolean));
  const l0 = subtreeTris(j, m.root ?? id, skip);
  const l1 = m.lod1 ? subtreeTris(j, m.lod1, new Set()) : m.tris.lod1;
  if (l0 === null || l1 === null) {
    console.log(`${id}: không thấy node ${m.root ?? id} / ${m.lod1} trong ${m.file} — bỏ qua`);
    continue;
  }
  if (l0 !== m.tris.lod0 || l1 !== m.tris.lod1) {
    diff++;
    console.log(`${id}: lod0 ${m.tris.lod0} → ${l0}, lod1 ${m.tris.lod1} → ${l1}`);
    m.tris.lod0 = l0;
    m.tris.lod1 = l1;
  }
}
if (CHECK) {
  console.log(diff ? `${diff} mẫu lệch` : "khớp");
  process.exit(diff ? 1 : 0);
}
if (diff) {
  // vá tại chỗ đúng hai con số của từng mẫu (không serialize lại: giữ nguyên định dạng json.dump của Python, vd. "1.0")
  let txt = fs.readFileSync(manPath, "utf8");
  const modelsAt = txt.indexOf('"models": {');
  for (const [id, m] of Object.entries(man.models)) {
    const re = new RegExp(`\\r?\\n  ${JSON.stringify(id).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}: \\{`, "g");
    re.lastIndex = modelsAt;
    const at = re.exec(txt)?.index ?? -1;
    if (at < 0 || !m.tris) continue;
    const ti = txt.indexOf('"tris": {', at);
    const end = txt.indexOf("}", ti);
    const blk = txt.slice(ti, end).replace(/("lod0":\s*)\d+/, `$1${m.tris.lod0}`).replace(/("lod1":\s*)\d+/, `$1${m.tris.lod1}`);
    txt = txt.slice(0, ti) + blk + txt.slice(end);
  }
  fs.writeFileSync(manPath, txt);
  console.log(`models.json: cập nhật ${diff} mẫu`);
} else console.log("models.json: đã khớp");
