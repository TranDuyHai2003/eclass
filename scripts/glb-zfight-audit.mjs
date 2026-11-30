#!/usr/bin/env node
// Dò Z-FIGHTING trong GLB: các cặp tam giác gần như đồng phẳng (cùng mặt phẳng ±EPS mét, pháp tuyến lệch < ANG°) và
// CHỒNG LÊN NHAU (diện tích giao > MIN_AREA m²) — hai mặt như vậy tranh nhau độ sâu → nhấp nháy sọc khi camera chuyển động.
// Hỗ trợ EXT_meshopt_compression + KHR_mesh_quantization (số nguyên chuẩn hoá) — đúng định dạng xuất của scripts/glb-meshopt.mjs.
//
// Dùng:  node scripts/glb-zfight-audit.mjs <file.glb | thư mục> [--kit] [--eps 0.002] [--ang 1] [--min 0.0004] [--json out.json]
// In mỗi file: số cặp, và các cặp node (tên) xung đột nhiều nhất kèm diện tích + khoảng cách mặt phẳng.
// Cặp cùng chiều (cùng hướng pháp tuyến) là lỗi chắc chắn; cặp ngược chiều chỉ lỗi khi vật liệu 2 mặt (ghi "2 mặt").
// Cặp cùng chiều mà hai mặt cùng MỘT vật liệu glow_* được đếm riêng (một màu phẳng → khó thấy; glb-zfight-fix.mjs bỏ qua).
// "Đồng phẳng" đo bằng khoảng cách THẬT trên vùng giao (mọi đỉnh của đa giác giao ≤ EPS tới cả hai mặt), không chỉ |d₁ − d₂|
// tại gốc toạ độ (sai với mặt lệch vài phần độ nằm xa gốc — tests/world/zfightAudit.test.ts). Δ in ra = khoảng cách thật.
// Sửa tự động: scripts/glb-zfight-fix.mjs.
import fs from "node:fs";
import path from "node:path";
import { MeshoptDecoder } from "meshoptimizer";

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf(k);
  return i >= 0 ? Number(args[i + 1]) : d;
};
const EPS = opt("--eps", 0.002);
const ANG = opt("--ang", 1);
const MIN_AREA = opt("--min", 0.0004);
// --kit: GLB là "bộ mảnh" (mọi mảnh ở gốc, game đặt từng mảnh riêng) → chỉ so tam giác trong CÙNG mảnh gốc; bỏ cặp LOD
const KIT = args.includes("--kit");
const LOD_RE = /_(l|lod)\d+$|_far$/i;
const lodTag = (owner) => owner.split("/").map((seg) => (LOD_RE.test(seg) ? seg.match(LOD_RE)[0].toLowerCase() : "")).join("");
const jsonOut = args.includes("--json") ? args[args.indexOf("--json") + 1] : null;
const targets = args.filter((a, i) => !a.startsWith("--") && !(i > 0 && ["--eps", "--ang", "--min", "--json"].includes(args[i - 1])));
if (!targets.length) {
  console.error("Dùng: node scripts/glb-zfight-audit.mjs <file.glb|thư mục> [--eps m] [--ang độ] [--min m²]");
  process.exit(2);
}

await MeshoptDecoder.ready;

const COMP = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const NCOMP = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const NORM = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };

function parseGlb(file) {
  const b = fs.readFileSync(file);
  if (b.readUInt32LE(0) !== 0x46546c67) throw new Error("không phải GLB");
  let off = 12;
  let json = null;
  let bin = null;
  while (off < b.length) {
    const len = b.readUInt32LE(off);
    const type = b.readUInt32LE(off + 4);
    const data = b.subarray(off + 8, off + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(data.toString("utf8"));
    else if (type === 0x004e4942) bin = data;
    off += 8 + len;
  }
  return { json, bin };
}

function viewBytes(g, vi, cache) {
  if (cache.has(vi)) return cache.get(vi);
  const v = g.json.bufferViews[vi];
  const ext = v.extensions?.EXT_meshopt_compression;
  let out;
  if (ext) {
    const src = g.bin.subarray(ext.byteOffset ?? 0, (ext.byteOffset ?? 0) + ext.byteLength);
    out = new Uint8Array(ext.count * ext.byteStride);
    MeshoptDecoder.decodeGltfBuffer(out, ext.count, ext.byteStride, src, ext.mode, ext.filter ?? "NONE");
  } else {
    out = new Uint8Array(g.bin.buffer, g.bin.byteOffset + (v.byteOffset ?? 0), v.byteLength);
    out = out.slice();
  }
  cache.set(vi, out);
  return out;
}

function readAccessor(g, ai, cache) {
  const a = g.json.accessors[ai];
  const n = NCOMP[a.type];
  const C = COMP[a.componentType];
  const out = new Float64Array(a.count * n);
  if (a.bufferView === undefined) return out;
  const v = g.json.bufferViews[a.bufferView];
  const bytes = viewBytes(g, a.bufferView, cache);
  const stride = v.byteStride ?? v.extensions?.EXT_meshopt_compression?.byteStride ?? n * C.BYTES_PER_ELEMENT;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const get = {
    5120: (o) => dv.getInt8(o),
    5121: (o) => dv.getUint8(o),
    5122: (o) => dv.getInt16(o, true),
    5123: (o) => dv.getUint16(o, true),
    5125: (o) => dv.getUint32(o, true),
    5126: (o) => dv.getFloat32(o, true),
  }[a.componentType];
  const base = a.byteOffset ?? 0;
  const div = a.normalized ? NORM[a.componentType] : 1;
  for (let i = 0; i < a.count; i++)
    for (let k = 0; k < n; k++) {
      let x = get(base + i * stride + k * C.BYTES_PER_ELEMENT);
      if (a.normalized) x = Math.max(x / div, -1);
      out[i * n + k] = x;
    }
  return out;
}

// ma trận 4×4 cột-chính
const I4 = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
function local(node) {
  if (node.matrix) return node.matrix.slice();
  const [x, y, z, w] = node.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = node.scale ?? [1, 1, 1];
  const [tx, ty, tz] = node.translation ?? [0, 0, 0];
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ];
}
const xf = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];

function collectTriangles(g) {
  const tris = []; // {a,b,c,n,d,owner,mat2}
  const cache = new Map();
  const meshTris = new Map();
  const scene = g.json.scenes?.[g.json.scene ?? 0];
  const visit = (ni, parent, name) => {
    const node = g.json.nodes[ni];
    const m = mul(parent, local(node));
    const nm = node.name ?? `node${ni}`;
    if (node.mesh !== undefined && !node.extensions?.EXT_mesh_gpu_instancing) {
      const mesh = g.json.meshes[node.mesh];
      mesh.primitives.forEach((p, pi) => {
        if ((p.mode ?? 4) !== 4 || p.attributes.POSITION === undefined) return;
        const key = `${node.mesh}:${pi}`;
        let raw = meshTris.get(key);
        if (!raw) {
          const pos = readAccessor(g, p.attributes.POSITION, cache);
          const idx = p.indices !== undefined ? readAccessor(g, p.indices, cache) : Float64Array.from({ length: pos.length / 3 }, (_, i) => i);
          raw = { pos, idx };
          meshTris.set(key, raw);
        }
        const mat = p.material !== undefined ? g.json.materials?.[p.material] : null;
        const doubleSided = !!mat?.doubleSided;
        const matName = mat?.name ?? "—";
        const blend = mat?.alphaMode === "BLEND";
        for (let t = 0; t < raw.idx.length; t += 3) {
          const P = [0, 1, 2].map((k) => {
            const i = raw.idx[t + k];
            return xf(m, raw.pos[i * 3], raw.pos[i * 3 + 1], raw.pos[i * 3 + 2]);
          });
          const e1 = P[1].map((v, k) => v - P[0][k]);
          const e2 = P[2].map((v, k) => v - P[0][k]);
          const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
          const L = Math.hypot(...cr);
          if (L < 1e-9) continue;
          const n = cr.map((v) => v / L);
          tris.push({ P, n, d: n[0] * P[0][0] + n[1] * P[0][1] + n[2] * P[0][2], area: L / 2, owner: `${name}${nm}`, mat: matName, ds: doubleSided, blend });
        }
      });
    }
    (node.children ?? []).forEach((c) => visit(c, m, `${name}${nm}/`));
  };
  (scene?.nodes ?? g.json.nodes.map((_, i) => i)).forEach((ni) => visit(ni, I4(), ""));
  return tris;
}

// diện tích giao của hai tam giác đồng phẳng: chiếu lên mặt phẳng, cắt đa giác (Sutherland–Hodgman)
function basis(n) {
  const a = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]];
  const ul = Math.hypot(...u);
  const uu = u.map((v) => v / ul);
  const vv = [n[1] * uu[2] - n[2] * uu[1], n[2] * uu[0] - n[0] * uu[2], n[0] * uu[1] - n[1] * uu[0]];
  return [uu, vv];
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function polyArea(p) {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i];
    const [x2, y2] = p[(i + 1) % p.length];
    s += x1 * y2 - x2 * y1;
  }
  return s / 2;
}
function clip(subject, clipPoly) {
  let out = subject;
  const ccw = polyArea(clipPoly) > 0;
  for (let i = 0; i < clipPoly.length && out.length; i++) {
    const A = clipPoly[i];
    const B = clipPoly[(i + 1) % clipPoly.length];
    const side = (p) => ((B[0] - A[0]) * (p[1] - A[1]) - (B[1] - A[1]) * (p[0] - A[0])) * (ccw ? 1 : -1);
    const inp = out;
    out = [];
    for (let j = 0; j < inp.length; j++) {
      const P = inp[j];
      const Q = inp[(j + 1) % inp.length];
      const sp = side(P);
      const sq = side(Q);
      if (sp >= 0) out.push(P);
      if ((sp >= 0) !== (sq >= 0)) {
        const t = sp / (sp - sq);
        out.push([P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t]);
      }
    }
  }
  return out.length >= 3 ? { area: Math.abs(polyArea(out)), poly: out } : { area: 0, poly: [] };
}
// khoảng cách THẬT giữa hai mặt trên vùng giao: đưa từng đỉnh của đa giác giao (2D, trên mặt phẳng của t) về 3D rồi đo tới
// mặt phẳng của s. So |d_t − d_s| (khoảng cách tại gốc toạ độ) là sai với hai mặt lệch vài phần độ nằm xa gốc → báo nhầm.
function realGap(t, s, u, v, poly) {
  let g = 0;
  for (const [x, y] of poly) {
    const P = [0, 1, 2].map((k) => u[k] * x + v[k] * y + t.cn[k] * t.cd);
    g = Math.max(g, Math.abs(dot(s.cn, P) - s.cd));
  }
  return g;
}

function audit(file) {
  const g = parseGlb(file);
  const tris = collectTriangles(g);
  const cosA = Math.cos((ANG * Math.PI) / 180);
  // băm theo hướng pháp tuyến (bỏ dấu) + khoảng cách mặt phẳng
  const buckets = new Map();
  const NQ = 24;
  const DQ = Math.max(EPS * 4, 0.01);
  tris.forEach((t, i) => {
    let n = t.n;
    let d = t.d;
    const flip = n[0] < -1e-6 || (Math.abs(n[0]) <= 1e-6 && (n[1] < -1e-6 || (Math.abs(n[1]) <= 1e-6 && n[2] < 0)));
    if (flip) {
      n = n.map((v) => -v);
      d = -d;
    }
    t.cn = n;
    t.cd = d;
    const k = `${Math.round(n[0] * NQ)},${Math.round(n[1] * NQ)},${Math.round(n[2] * NQ)},${Math.round(d / DQ)}`;
    let arr = buckets.get(k);
    if (!arr) buckets.set(k, (arr = []));
    arr.push(i);
  });
  const pairs = new Map();
  let total = 0;
  let sameFacing = 0;
  // cùng chiều nhưng cùng MỘT vật liệu glow_* (game đổi thành MeshBasic một màu): tranh độ sâu vẫn ra cùng màu → khó thấy
  let sameGlow = 0;
  const seen = new Set();
  const neighbourKeys = (t) => {
    const keys = [];
    const base = [Math.round(t.cn[0] * NQ), Math.round(t.cn[1] * NQ), Math.round(t.cn[2] * NQ)];
    const dk = Math.round(t.cd / DQ);
    for (const dd of [-1, 0, 1]) keys.push(`${base[0]},${base[1]},${base[2]},${dk + dd}`);
    return keys;
  };
  tris.forEach((t, i) => {
    for (const key of neighbourKeys(t)) {
      const arr = buckets.get(key);
      if (!arr) continue;
      for (const j of arr) {
        if (j <= i) continue;
        const s = tris[j];
        const c = dot(t.cn, s.cn);
        if (c < cosA) continue;
        if (Math.abs(t.cd - s.cd) > EPS) continue;
        if (KIT && t.owner.split("/")[0].replace(LOD_RE, "") !== s.owner.split("/")[0].replace(LOD_RE, "")) continue;
        // hai bậc LOD không bao giờ hiện cùng lúc (tên có _l1 / _lod1 / _far ở BẤT KỲ cấp nào)
        if (lodTag(t.owner) !== lodTag(s.owner)) continue;
        // AABB nhanh
        let sep = false;
        for (let k = 0; k < 3 && !sep; k++) {
          const tmin = Math.min(t.P[0][k], t.P[1][k], t.P[2][k]);
          const tmax = Math.max(t.P[0][k], t.P[1][k], t.P[2][k]);
          const smin = Math.min(s.P[0][k], s.P[1][k], s.P[2][k]);
          const smax = Math.max(s.P[0][k], s.P[1][k], s.P[2][k]);
          if (tmax < smin - EPS || smax < tmin - EPS) sep = true;
        }
        if (sep) continue;
        const pk = `${i}:${j}`;
        if (seen.has(pk)) continue;
        seen.add(pk);
        const [u, v] = basis(t.cn);
        const pr = (P) => P.map((p) => [dot(p, u), dot(p, v)]);
        const { area, poly } = clip(pr(t.P), pr(s.P));
        if (area < MIN_AREA) continue;
        const gap = realGap(t, s, u, v, poly);
        if (gap > EPS) continue;
        const same = dot(t.n, s.n) > 0;
        if (!same && !t.ds && !s.ds) continue; // ngược chiều, cả hai 1 mặt → không thấy cùng lúc
        total++;
        if (same) sameFacing++;
        if (same && t.mat === s.mat && /^glow/i.test(t.mat)) sameGlow++;
        const a = t.owner < s.owner ? t : s;
        const b = a === t ? s : t;
        const key2 = `${a.owner} [${a.mat}] ⟷ ${b.owner} [${b.mat}]${same ? "" : " (2 mặt)"}`;
        const e = pairs.get(key2) ?? { n: 0, area: 0, gap: 0, at: null };
        e.n++;
        e.area += area;
        e.gap = Math.max(e.gap, gap);
        e.at ??= t.P[0].map((x) => +x.toFixed(2));
        pairs.set(key2, e);
      }
    }
  });
  return { tris: tris.length, total, sameFacing, sameGlow, pairs: [...pairs.entries()].sort((a, b) => b[1].area - a[1].area) };
}

const files = [];
for (const t of targets) {
  const st = fs.statSync(t);
  if (st.isDirectory()) {
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith(".glb") && files.push(path.join(d, e.name))));
    walk(t);
  } else files.push(t);
}
const report = {};
for (const f of files) {
  try {
    const r = audit(f);
    report[f] = { tris: r.tris, pairs: r.total, same: r.sameFacing, sameGlow: r.sameGlow, top: r.pairs.slice(0, 12).map(([k, e]) => ({ k, ...e, area: +e.area.toFixed(4), gap: +e.gap.toFixed(4) })) };
    if (!r.total) continue;
    console.log(`\n${f}  — ${r.total} cặp tam giác z-fight, ${r.sameFacing} cùng chiều = chắc chắn${r.sameGlow ? ` (${r.sameGlow} trong số đó cùng một vật liệu glow_*)` : ""} (${r.tris} tam giác)`);
    for (const [k, e] of r.pairs.slice(0, 12)) console.log(`  ${e.n}× ${e.area.toFixed(3)} m² Δ${(e.gap * 1000).toFixed(1)} mm @${e.at.join(",")}  ${k}`);
  } catch (err) {
    console.log(`\n${f}  — LỖI: ${err.message}`);
  }
}
const bad = Object.values(report).filter((r) => r.pairs > 0).length;
console.log(`\n${files.length} file, ${bad} file có z-fight (EPS ${EPS} m, ${ANG}°, giao ≥ ${MIN_AREA} m²)`);
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(report, null, 1));
