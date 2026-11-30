#!/usr/bin/env node
// Sửa Z-FIGHTING trong GLB tĩnh — làm thẳng trên dữ liệu GLB (không khứ hồi qua Blender), nên GIỮ NGUYÊN mọi thứ khác:
// tên / cây node, extras, animation, vật liệu + extension, ảnh, UV0 / UV1, COLOR_0, pháp tuyến. Chỉ đổi hai thứ:
//   1. XOÁ tam giác đồng phẳng, cùng chiều, CÙNG vật liệu, nằm trọn dưới tam giác khác (trùng khít / bị phủ kín) — mặt khuất
//      không bao giờ nên thấy; kiểm "phủ kín" bằng lưới điểm mẫu trong tam giác, chỉ tính các mặt phủ chưa bị xoá.
//   2. ĐÙN "mảng phẳng" chi tiết ra khỏi mặt phẳng chung (decal / viền / tấm ốp / khối chồng mép phẳng): mảng = các tam giác
//      liền cạnh, cùng mặt phẳng, sau khi hàn đỉnh trùng 0,1 mm (mọi vật liệu trong mesh). Đỉnh của mảng dời theo pháp tuyến,
//      đỉnh hàn dời chung → mặt kề giãn theo, không nứt mép; mọi mặt khác đứng yên.
//      Mỗi mảng nhận một MỨC dời (bội số của d): mảng lớn nhất giữ 0, mảng nhỏ lấy mức gần 0 nhất thoả mọi cặp — giữ đúng thứ
//      tự trước / sau vốn có (lệch > 0,15 mm), trùng hẳn thì tách ít nhất d (chuỗi mảng bằng nhau xen kẽ 0 / +d / −d…).
//      d = 3–6 mm theo cỡ vật (đường chéo khối gốc × 0,0003), --push <mm> để ép. Lặp tối đa --passes lượt (mặc định 6).
// Phát hiện cặp giống hệt scripts/glb-zfight-audit.mjs --kit (cùng khối gốc, bỏ cặp LOD, EPS 2 mm, lệch < 1°, giao ≥ 4 cm²).
// Cặp NGƯỢC chiều ("2 mặt") chỉ nhấp nháy khi vật liệu lúc chạy là DoubleSide → chỉ xử lý khi có --both.
//
// Dùng:  node scripts/glb-zfight-fix.mjs in.glb out.glb [--both] [--push mm] [--eps m] [--ang độ] [--min m²]
// GLB đã nén meshopt (scripts/glb-meshopt.mjs) được GIẢI NÉN (vị trí → float, dời co giãn node vào đỉnh, pháp tuyến BYTE → float);
// khi đó công cụ in lệnh cần chạy lại:  node scripts/glb-meshopt.mjs out.glb [--lit]   (--lit nếu bản gốc có pháp tuyến BYTE).
// Chạy lại audit sau khi sửa. Cặp nằm trong CÙNG một mảng phẳng (mặt tự gấp chồng lên mình) không tự sửa được → báo "còn: …".
import fs from "node:fs";
import { MeshoptDecoder } from "meshoptimizer";

const args = process.argv.slice(2);
const num = (k, d) => (args.includes(k) ? Number(args[args.indexOf(k) + 1]) : d);
const EPS = num("--eps", 0.002);
const ANG = num("--ang", 1);
const MIN_AREA = num("--min", 0.0004);
const PUSH_MM = num("--push", 0);
const BOTH = args.includes("--both");
const MAX_PASSES = num("--passes", 6);
const VALUED = ["--eps", "--ang", "--min", "--push", "--passes"];
const [inPath, outPath] = args.filter((a, i) => !a.startsWith("--") && !(i > 0 && VALUED.includes(args[i - 1])));
if (!inPath || !outPath) {
  console.error("Dùng: node scripts/glb-zfight-fix.mjs in.glb out.glb [--both] [--push mm]");
  process.exit(2);
}
await MeshoptDecoder.ready;

// ───────────────────────── đọc GLB + giải mọi accessor về mảng chặt (không xen kẽ)
const glb = fs.readFileSync(inPath);
if (glb.readUInt32LE(0) !== 0x46546c67) throw new Error("không phải GLB");
let json = null;
let bin = null;
for (let off = 12; off < glb.length; ) {
  const len = glb.readUInt32LE(off);
  const type = glb.readUInt32LE(off + 4);
  const data = glb.subarray(off + 8, off + 8 + len);
  if (type === 0x4e4f534a) json = JSON.parse(data.toString("utf8"));
  else if (type === 0x004e4942) bin = data;
  off += 8 + len;
}
const COMPRESSED = !!json.extensionsUsed?.includes("EXT_meshopt_compression");
const ARR = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const NORM = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };

const viewCache = new Map();
function viewBytes(vi) {
  if (viewCache.has(vi)) return viewCache.get(vi);
  const v = json.bufferViews[vi];
  const ext = v.extensions?.EXT_meshopt_compression;
  let out;
  if (ext) {
    const src = bin.subarray(ext.byteOffset ?? 0, (ext.byteOffset ?? 0) + ext.byteLength);
    out = new Uint8Array(ext.count * ext.byteStride);
    MeshoptDecoder.decodeGltfBuffer(out, ext.count, ext.byteStride, src, ext.mode, ext.filter ?? "NONE");
  } else {
    if ((v.buffer ?? 0) !== 0) throw new Error("bufferView ngoài buffer 0 chưa hỗ trợ");
    out = new Uint8Array(bin.buffer, bin.byteOffset + (v.byteOffset ?? 0), v.byteLength).slice();
  }
  viewCache.set(vi, out);
  return out;
}
// mỗi accessor → { acc (json, không bufferView), n, data: TypedArray chặt }
const accs = json.accessors.map((a) => {
  if (a.sparse) throw new Error("accessor sparse chưa hỗ trợ");
  const n = NC[a.type];
  const C = ARR[a.componentType];
  const data = new C(a.count * n);
  if (a.bufferView !== undefined) {
    const v = json.bufferViews[a.bufferView];
    const bytes = viewBytes(a.bufferView);
    const el = n * C.BYTES_PER_ELEMENT;
    const stride = v.byteStride ?? v.extensions?.EXT_meshopt_compression?.byteStride ?? el;
    const base = a.byteOffset ?? 0;
    if (stride === el && (bytes.byteOffset + base) % C.BYTES_PER_ELEMENT === 0) data.set(new C(bytes.buffer, bytes.byteOffset + base, a.count * n));
    else {
      const u8 = new Uint8Array(data.buffer);
      for (let i = 0; i < a.count; i++) u8.set(bytes.subarray(base + i * stride, base + i * stride + el), i * el);
    }
  }
  const { bufferView: _bv, byteOffset: _bo, ...acc } = a;
  return { acc, n, data };
});

// ───────────────────────── GLB nén: đưa về float để glb-meshopt nén lại được
let hadLit = false;
if (COMPRESSED) {
  const meshNode = new Map();
  json.nodes.forEach((nd) => nd.mesh !== undefined && meshNode.set(nd.mesh, nd));
  const toFloat = (ai, scale, renorm) => {
    const e = accs[ai];
    if (e.acc.componentType === 5126) return;
    const div = e.acc.normalized ? NORM[e.acc.componentType] : 1;
    const f = new Float32Array(e.acc.count * 3);
    for (let i = 0; i < e.acc.count; i++) {
      let x = Math.max(e.data[i * e.n] / div, e.acc.normalized ? -1 : -Infinity);
      let y = Math.max(e.data[i * e.n + 1] / div, e.acc.normalized ? -1 : -Infinity);
      let z = Math.max(e.data[i * e.n + 2] / div, e.acc.normalized ? -1 : -Infinity);
      if (scale) {
        x *= scale[0];
        y *= scale[1];
        z *= scale[2];
      }
      if (renorm) {
        const l = Math.hypot(x, y, z) || 1;
        x /= l;
        y /= l;
        z /= l;
      }
      f[i * 3] = x;
      f[i * 3 + 1] = y;
      f[i * 3 + 2] = z;
    }
    e.data = f;
    e.n = 3;
    e.acc = { ...e.acc, componentType: 5126, type: "VEC3" };
    delete e.acc.normalized;
  };
  const done = new Set();
  json.meshes.forEach((mesh, mi) => {
    const nd = meshNode.get(mi);
    const s = nd?.scale ?? [1, 1, 1];
    if (nd?.rotation) throw new Error("node nén có rotation — chưa hỗ trợ");
    for (const p of mesh.primitives) {
      const pa = p.attributes.POSITION;
      if (pa !== undefined && !done.has(pa)) toFloat(pa, s, false), done.add(pa);
      const na = p.attributes.NORMAL;
      if (na !== undefined && !done.has(na)) {
        if (accs[na].acc.componentType !== 5126) hadLit = true;
        // normalMatrix = S⁻¹ → pháp tuyến thật ∝ n' / s
        toFloat(na, s.map((v) => 1 / v), true);
        done.add(na);
      }
    }
    if (nd) delete nd.scale;
  });
}

// ───────────────────────── tam giác (toạ độ thế giới) theo node
const mul = (a, b) => {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
};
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
const LOD_RE = /_(l|lod)\d+$|_far$/i;
const lodTag = (owner) => owner.split("/").map((seg) => (LOD_RE.test(seg) ? seg.match(LOD_RE)[0].toLowerCase() : "")).join("");
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

const I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const scene = json.scenes?.[json.scene ?? 0];
// tam giác hiện tại (đọc lại sau mỗi lượt): { mi, pi, k (thứ tự trong mảng chỉ số), v, P, n, d, area, mat, root, lod, owner }
function collect() {
  const tris = [];
  const meshSeen = new Map(); // mi → ma trận thế giới (mesh dùng ở nhiều node: chỉ xét lần đầu)
  const rootBox = new Map();
  const visit = (ni, parent, path, root) => {
    const node = json.nodes[ni];
    const m = mul(parent, local(node));
    const nm = node.name ?? `node${ni}`;
    if (node.mesh !== undefined && !node.extensions?.EXT_mesh_gpu_instancing && !meshSeen.has(node.mesh)) {
      meshSeen.set(node.mesh, m);
      const owner = `${path}${nm}`;
      json.meshes[node.mesh].primitives.forEach((p, pi) => {
        if ((p.mode ?? 4) !== 4 || p.attributes.POSITION === undefined || p.indices === undefined) return;
        const pos = accs[p.attributes.POSITION].data;
        const idx = accs[p.indices].data;
        const box = rootBox.get(root) ?? [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
        rootBox.set(root, box);
        for (let t = 0; t < idx.length; t += 3) {
          const v = [idx[t], idx[t + 1], idx[t + 2]];
          const P = v.map((i) => xf(m, pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]));
          for (const q of P) for (let k = 0; k < 3; k++) (box[0][k] = Math.min(box[0][k], q[k])), (box[1][k] = Math.max(box[1][k], q[k]));
          const cr = cross(sub(P[1], P[0]), sub(P[2], P[0]));
          const L = Math.hypot(...cr);
          if (L < 1e-9) continue;
          const n = cr.map((x) => x / L);
          tris.push({ mi: node.mesh, pi, k: t / 3, v, P, n, d: dot(n, P[0]), area: L / 2, mat: p.material ?? -1, root, lod: lodTag(owner), owner });
        }
      });
    }
    (node.children ?? []).forEach((c) => visit(c, m, `${path}${nm}/`, root));
  };
  (scene?.nodes ?? json.nodes.map((_, i) => i)).forEach((ni) => visit(ni, I4, "", ni));
  return { tris, meshSeen, rootBox };
}

// ───────────────────────── cặp đồng phẳng chồng nhau (giống audit --kit)
function basis(n) {
  const a = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u = cross(n, a);
  const ul = Math.hypot(...u);
  const uu = u.map((x) => x / ul);
  return [uu, cross(n, uu)];
}
const polyArea = (p) => p.reduce((s, [x1, y1], i) => s + x1 * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * y1, 0) / 2;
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
// khoảng cách THẬT trên vùng giao (giống glb-zfight-audit.mjs): đỉnh đa giác giao (trên mặt phẳng t) → mặt phẳng s
function realGap(t, s, u, v, poly) {
  let g = 0;
  for (const [x, y] of poly) {
    const P = [0, 1, 2].map((k) => u[k] * x + v[k] * y + t.cn[k] * t.cd);
    g = Math.max(g, Math.abs(dot(s.cn, P) - s.cd));
  }
  return g;
}
function findPairs(tris) {
  const cosA = Math.cos((ANG * Math.PI) / 180);
  const NQ = 24;
  const DQ = Math.max(EPS * 4, 0.01);
  const buckets = new Map();
  tris.forEach((t, i) => {
    let n = t.n;
    let d = t.d;
    if (n[0] < -1e-6 || (Math.abs(n[0]) <= 1e-6 && (n[1] < -1e-6 || (Math.abs(n[1]) <= 1e-6 && n[2] < 0)))) (n = n.map((x) => -x)), (d = -d);
    t.cn = n;
    t.cd = d;
    const key = `${Math.round(n[0] * NQ)},${Math.round(n[1] * NQ)},${Math.round(n[2] * NQ)},${Math.round(d / DQ)}`;
    (buckets.get(key) ?? buckets.set(key, []).get(key)).push(i);
  });
  const pairs = [];
  const seen = new Set();
  tris.forEach((t, i) => {
    const base = [Math.round(t.cn[0] * NQ), Math.round(t.cn[1] * NQ), Math.round(t.cn[2] * NQ)];
    const dk = Math.round(t.cd / DQ);
    for (const dd of [-1, 0, 1]) {
      const arr = buckets.get(`${base[0]},${base[1]},${base[2]},${dk + dd}`);
      if (!arr) continue;
      for (const j of arr) {
        if (j <= i) continue;
        const s = tris[j];
        if (t.root !== s.root || t.lod !== s.lod) continue;
        if (dot(t.cn, s.cn) < cosA || Math.abs(t.cd - s.cd) > EPS) continue;
        let sep = false;
        for (let k = 0; k < 3 && !sep; k++) {
          const tmin = Math.min(t.P[0][k], t.P[1][k], t.P[2][k]);
          const tmax = Math.max(t.P[0][k], t.P[1][k], t.P[2][k]);
          const smin = Math.min(s.P[0][k], s.P[1][k], s.P[2][k]);
          const smax = Math.max(s.P[0][k], s.P[1][k], s.P[2][k]);
          if (tmax < smin - EPS || smax < tmin - EPS) sep = true;
        }
        if (sep || seen.has(`${i}:${j}`)) continue;
        seen.add(`${i}:${j}`);
        const [u, v] = basis(t.cn);
        const pr = (P) => P.map((p) => [dot(p, u), dot(p, v)]);
        const { area, poly } = clip(pr(t.P), pr(s.P));
        if (area < MIN_AREA || realGap(t, s, u, v, poly) > EPS) continue;
        pairs.push({ i, j, same: dot(t.n, s.n) > 0, area });
      }
    }
  });
  return pairs;
}

// ───────────────────────── 1. mặt cùng vật liệu bị phủ kín → xoá
const SAMPLES = [];
for (let a = 0; a <= 6; a++) for (let b = 0; a + b <= 6; b++) SAMPLES.push([a / 6, b / 6, (6 - a - b) / 6]);
function inside2(q, T, tol) {
  const s = Math.sign(polyArea(T)) || 1;
  for (let e = 0; e < 3; e++) {
    const A = T[e];
    const B = T[(e + 1) % 3];
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
    if ((s * ((B[0] - A[0]) * (q[1] - A[1]) - (B[1] - A[1]) * (q[0] - A[0]))) / L < -tol) return false;
  }
  return true;
}
function coveredDeletes(tris, pairs) {
  const partners = new Map();
  for (const p of pairs) {
    if (!p.same || tris[p.i].mat !== tris[p.j].mat) continue;
    (partners.get(p.i) ?? partners.set(p.i, []).get(p.i)).push(p.j);
    (partners.get(p.j) ?? partners.set(p.j, []).get(p.j)).push(p.i);
  }
  const dead = new Set();
  for (const i of [...partners.keys()].sort((a, b) => tris[a].area - tris[b].area)) {
    const t = tris[i];
    const ps = partners.get(i).filter((j) => !dead.has(j));
    if (!ps.length) continue;
    const [u, v] = basis(t.n);
    const pr = (P) => P.map((p) => [dot(p, u), dot(p, v)]);
    const T = pr(t.P);
    const others = ps.map((j) => pr(tris[j].P));
    const c = [(T[0][0] + T[1][0] + T[2][0]) / 3, (T[0][1] + T[1][1] + T[2][1]) / 3];
    const ok = SAMPLES.every(([a, b, g]) => {
      const q = [a * T[0][0] + b * T[1][0] + g * T[2][0], a * T[0][1] + b * T[1][1] + g * T[2][1]];
      const qi = [q[0] + (c[0] - q[0]) * 0.02, q[1] + (c[1] - q[1]) * 0.02];
      return others.some((O) => inside2(qi, O, 1e-5));
    });
    if (ok) dead.add(i);
  }
  return dead;
}

// ───────────────────────── 2. hàn đỉnh 0,1 mm (mọi primitive của mesh) → đảo + mảng phẳng → gán mức → đùn
const WELD = 1e-4;
function weldMesh(mi) {
  const byPos = new Map();
  const vid = json.meshes[mi].primitives.map(() => null);
  let nw = 0;
  json.meshes[mi].primitives.forEach((p, pi) => {
    if (p.attributes.POSITION === undefined) return;
    const pos = accs[p.attributes.POSITION].data;
    const arr = new Int32Array(pos.length / 3);
    for (let i = 0; i < arr.length; i++) {
      const key = `${Math.round(pos[i * 3] / WELD)},${Math.round(pos[i * 3 + 1] / WELD)},${Math.round(pos[i * 3 + 2] / WELD)}`;
      let w = byPos.get(key);
      if (w === undefined) byPos.set(key, (w = nw++));
      arr[i] = w;
    }
    vid[pi] = arr;
  });
  return vid;
}
function makeUF() {
  const parent = new Map();
  const find = (x) => {
    if (!parent.has(x)) parent.set(x, x);
    while (parent.get(x) !== x) {
      parent.set(x, parent.get(parent.get(x)));
      x = parent.get(x);
    }
    return x;
  };
  const union = (a, b) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };
  return { find, union };
}
// đảo (khối liền, để biết độ dày) + MẢNG PHẲNG = tam giác liền cạnh (cạnh hàn), cùng mặt phẳng (mọi vật liệu) — đơn vị được dời
function groups(tris, dead) {
  const welds = new Map();
  const W = (mi) => welds.get(mi) ?? welds.set(mi, weldMesh(mi)).get(mi);
  const ufI = makeUF();
  const ufP = makeUF();
  const edges = new Map();
  const tw = tris.map((t, i) => {
    if (dead.has(i)) return null;
    const vid = W(t.mi)[t.pi];
    const w = t.v.map((vi) => vid[vi]);
    ufI.union(`${t.mi}#${w[0]}`, `${t.mi}#${w[1]}`);
    ufI.union(`${t.mi}#${w[1]}`, `${t.mi}#${w[2]}`);
    ufP.find(i);
    for (let e = 0; e < 3; e++) {
      const a = w[e];
      const b = w[(e + 1) % 3];
      const key = `${t.mi}#${Math.min(a, b)}_${Math.max(a, b)}`;
      const arr = edges.get(key) ?? edges.set(key, []).get(key);
      for (const j of arr) {
        const s = tris[j];
        if (dot(s.n, t.n) > 0.9998 && Math.abs(dot(t.n, s.P[0]) - t.d) < 2e-4) ufP.union(i, j);
      }
      arr.push(i);
    }
    return w;
  });
  const box = () => ({ area: 0, tris: [], lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] });
  const isl = tris.map((t, i) => (tw[i] ? ufI.find(`${t.mi}#${tw[i][0]}`) : null));
  const patch = tris.map((_, i) => (tw[i] ? ufP.find(i) : null));
  const islInfo = new Map();
  const patchInfo = new Map();
  tris.forEach((t, i) => {
    if (!tw[i]) return;
    for (const [m, id] of [[islInfo, isl[i]], [patchInfo, patch[i]]]) {
      const e = m.get(id) ?? m.set(id, box()).get(id);
      e.area += t.area;
      e.tris.push(i);
      for (const q of t.P) for (let k = 0; k < 3; k++) (e.lo[k] = Math.min(e.lo[k], q[k])), (e.hi[k] = Math.max(e.hi[k], q[k]));
    }
  });
  return { isl, islInfo, patch, patchInfo, welds: W };
}

// Gán mức dời cho từng MẢNG PHẲNG (đơn vị = d): mảng LỚN giữ 0, mảng nhỏ lấy mức gần 0 nhất thoả mọi cặp đã gán.
//   cùng chiều, biết trước / sau (lệch > 0,15 mm): o_trước − o_sau ≥ 1;  trùng hẳn: |o_a − o_b| ≥ 1;
//   ngược chiều (--both): o_a + o_b ≥ 1 (mỗi mặt lùi về phía lưng mặt kia).
// Mức âm (lún vào trong) chỉ cho mảng thuộc khối dày > 2,5·d·|o| để không lộn mặt.
const LEVELS = [0, 1, -1, 2, -2];
function assignLevels(tris, pairs, dead, g, dOf) {
  const cons = new Map(); // mảng → [{ other, kind }]
  const add = (a, c) => (cons.get(a) ?? cons.set(a, []).get(a)).push(c);
  let unresolved = 0;
  const unresolvedOwners = new Map();
  for (const p of pairs) {
    if (dead.has(p.i) || dead.has(p.j)) continue;
    if (!p.same && !BOTH) continue;
    const t = tris[p.i];
    const s = tris[p.j];
    // hai mảng CÙNG vật liệu phát sáng (glow_* → MeshBasic một màu, không bóng) chồng nhau: tranh độ sâu cũng ra cùng một
    // màu → không thấy nhấp nháy; bỏ qua để khỏi xếp tầng vô ích (chùm tia / vạch sáng xếp chồng)
    if (t.mat === s.mat && /^glow/i.test(json.materials?.[t.mat]?.name ?? "")) continue;
    const A = g.patch[p.i];
    const B = g.patch[p.j];
    if (A === B) {
      unresolved++;
      const k = `${t.owner} [${t.mat}] ⟷ [${s.mat}]${p.same ? "" : " (2 mặt)"}`;
      unresolvedOwners.set(k, (unresolvedOwners.get(k) ?? 0) + 1);
      continue;
    }
    if (!p.same) {
      add(A, { other: B, kind: "sum" });
      add(B, { other: A, kind: "sum" });
      continue;
    }
    const gap = dot(t.n, s.P[0]) - t.d; // s nằm trước t bao nhiêu
    if (Math.abs(gap) <= 0.00015) {
      add(A, { other: B, kind: "diff" });
      add(B, { other: A, kind: "diff" });
    } else {
      const F = gap > 0 ? B : A;
      const K = gap > 0 ? A : B;
      add(F, { other: K, kind: "ahead" }); // o_F − o_K ≥ 1
      add(K, { other: F, kind: "behind" }); // o_K − o_F ≤ −1
    }
  }
  const level = new Map();
  const order = [...cons.keys()].sort((a, b) => g.patchInfo.get(b).area - g.patchInfo.get(a).area);
  const ok = (o, c) => {
    const q = level.get(c.other);
    if (q === undefined) return true;
    if (c.kind === "sum") return o + q >= 1;
    if (c.kind === "diff") return Math.abs(o - q) >= 1;
    if (c.kind === "ahead") return o - q >= 1;
    return q - o >= 1;
  };
  for (const a of order) {
    const e = g.patchInfo.get(a);
    const ie = g.islInfo.get(g.isl[e.tris[0]]);
    const thick = Math.min(...ie.hi.map((h, k) => h - ie.lo[k]));
    const d = dOf(tris[e.tris[0]].root);
    const cs = cons.get(a);
    let best = 0;
    let bestBad = Infinity;
    for (const o of LEVELS) {
      if (o < 0 && thick <= 2.5 * d * -o) continue;
      const bad = cs.filter((c) => !ok(o, c)).length;
      if (bad < bestBad) (best = o), (bestBad = bad);
      if (!bad) break;
    }
    level.set(a, best);
    if (bestBad && process.env.ZF_DEBUG)
      console.log(`  ! mảng ${a} (${e.area.toFixed(3)} m², khối dày ${(thick * 1000).toFixed(1)} mm, ${tris[e.tris[0]].owner}) mức ${best}`);
  }
  return { level, unresolved, unresolvedOwners };
}

// "Đùn" mảng theo pháp tuyến: mỗi đỉnh hàn của các mảng được dời → nghiệm bình phương tối thiểu n_i·v = o_i·d cho mọi mảng
// dời chạm đỉnh đó (góc hai mảng cùng dời → chéo góc). Mặt kề không dời chỉ giãn theo, không nứt.
function solve3(M, b) {
  const det = (m) => m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);
  const D = det(M);
  if (Math.abs(D) < 1e-18) return null;
  const col = (k) => {
    const m = M.slice();
    for (let r = 0; r < 3; r++) m[r * 3 + k] = b[r];
    return det(m) / D;
  };
  return [col(0), col(1), col(2)];
}
function applyLevels(tris, level, g, meshSeen, dOf) {
  const perVert = new Map(); // `${mi}#${w}` → { mi, w, cons: [[n, off]] }
  let moved = 0;
  for (const [a, o] of level) {
    if (!o) continue;
    moved++;
    const e = g.patchInfo.get(a);
    const t0 = tris[e.tris[0]];
    const mi = t0.mi;
    const m = meshSeen.get(mi);
    const det3 = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]);
    const off = (o * dOf(t0.root)) / Math.cbrt(Math.abs(det3) || 1);
    const pos = accs[json.meshes[mi].primitives[t0.pi].attributes.POSITION].data;
    const L = t0.v.map((vi) => [pos[vi * 3], pos[vi * 3 + 1], pos[vi * 3 + 2]]);
    const cr = cross(sub(L[1], L[0]), sub(L[2], L[0]));
    const n = cr.map((x) => x / (Math.hypot(...cr) || 1)); // pháp tuyến local của mảng
    const vid = g.welds(mi);
    for (const i of e.tris) {
      const t = tris[i];
      for (const vi of t.v) {
        const w = vid[t.pi][vi];
        const key = `${mi}#${w}`;
        const pv = perVert.get(key) ?? perVert.set(key, { mi, w, cons: [] }).get(key);
        if (!pv.cons.some(([q]) => dot(q, n) > 0.9998)) pv.cons.push([n, off]);
      }
    }
  }
  const offByMesh = new Map();
  for (const { mi, w, cons } of perVert.values()) {
    const M = [1e-6, 0, 0, 0, 1e-6, 0, 0, 0, 1e-6];
    const b = [0, 0, 0];
    let mx = 0;
    for (const [n, off] of cons) {
      mx = Math.max(mx, Math.abs(off));
      for (let r = 0; r < 3; r++) {
        b[r] += n[r] * off;
        for (let c = 0; c < 3; c++) M[r * 3 + c] += n[r] * n[c];
      }
    }
    let v = solve3(M, b) ?? [0, 0, 0];
    const len = Math.hypot(...v);
    if (len > 1.8 * mx) v = v.map((x) => (x * 1.8 * mx) / len);
    (offByMesh.get(mi) ?? offByMesh.set(mi, new Map()).get(mi)).set(w, v);
  }
  for (const [mi, offs] of offByMesh) {
    const vid = g.welds(mi);
    const done = new Set(); // accessor POSITION dùng chung giữa các primitive → chỉ dời một lần
    json.meshes[mi].primitives.forEach((p, pi) => {
      if (p.attributes.POSITION === undefined || !vid[pi] || done.has(p.attributes.POSITION)) return;
      done.add(p.attributes.POSITION);
      const pos = accs[p.attributes.POSITION].data;
      for (let i = 0; i < pos.length / 3; i++) {
        const v = offs.get(vid[pi][i]);
        if (!v) continue;
        pos[i * 3] += v[0];
        pos[i * 3 + 1] += v[1];
        pos[i * 3 + 2] += v[2];
      }
    });
  }
  return moved;
}

function dropTris(tris, dead) {
  const byPrim = new Map();
  for (const i of dead) {
    const t = tris[i];
    const key = `${t.mi}:${t.pi}`;
    (byPrim.get(key) ?? byPrim.set(key, new Set()).get(key)).add(t.k);
  }
  for (const [key, drop] of byPrim) {
    const [mi, pi] = key.split(":").map(Number);
    const p = json.meshes[mi].primitives[pi];
    const e = accs[p.indices];
    const out = new e.data.constructor(e.data.length - drop.size * 3);
    let o = 0;
    for (let t = 0; t < e.data.length / 3; t++) {
      if (drop.has(t)) continue;
      out[o++] = e.data[t * 3];
      out[o++] = e.data[t * 3 + 1];
      out[o++] = e.data[t * 3 + 2];
    }
    // accessor chỉ số có thể dùng chung → accessor mới cho riêng primitive này
    accs.push({ acc: { ...e.acc, count: out.length }, n: 1, data: out });
    p.indices = accs.length - 1;
  }
}

// ───────────────────────── các lượt: xoá → gán mức → dời; tối đa 4 lượt hoặc tới khi hết cặp cùng chiều xử lý được
const posIds = [...new Set(json.meshes.flatMap((m) => m.primitives.map((p) => p.attributes.POSITION)).filter((x) => x !== undefined))];
const pos0 = new Map(posIds.map((ai) => [ai, Float64Array.from(accs[ai].data)]));
const stats = { pairs0: 0, same0: 0, tris0: 0, deleted: 0, moved: 0, unresolved: 0, owners: new Map(), passes: 0, left: 0 };
// cặp cùng chiều còn phải xử lý (bỏ cặp cùng vật liệu glow_* — xem assignLevels)
const isGlowSame = (tris, p) => tris[p.i].mat === tris[p.j].mat && /^glow/i.test(json.materials?.[tris[p.i].mat]?.name ?? "");
const actionable = (tris, pairs) => pairs.filter((p) => p.same && !isGlowSame(tris, p)).length;
// mỗi lượt có thể sinh cặp mới (mặt kề giãn ra chạm mặt khác) → giữ lại TRẠNG THÁI TỐT NHẤT (ít cặp nhất, hoà thì lượt sớm hơn = dời ít hơn)
const snapshot = () => ({
  pos: new Map(posIds.map((ai) => [ai, Float32Array.from(accs[ai].data)])),
  idx: json.meshes.map((m) => m.primitives.map((p) => p.indices)),
  moved: stats.moved,
  passes: stats.passes,
});
const restore = (s) => {
  for (const [ai, d] of s.pos) accs[ai].data.set(d);
  json.meshes.forEach((m, mi) => m.primitives.forEach((p, pi) => (p.indices = s.idx[mi][pi])));
  stats.moved = s.moved;
  stats.passes = s.passes;
};
let best = null;
for (let pass = 0; ; pass++) {
  const { tris, meshSeen, rootBox } = collect();
  const dOf = (root) => {
    if (PUSH_MM > 0) return PUSH_MM / 1000;
    const [lo, hi] = rootBox.get(root);
    return Math.min(0.006, Math.max(0.003, Math.hypot(...hi.map((h, k) => h - lo[k])) * 0.0003));
  };
  const pairs = findPairs(tris);
  const left = actionable(tris, pairs);
  if (process.env.ZF_DEBUG) console.log(`  lượt ${pass + 1}: ${pairs.length} cặp, ${pairs.filter((p) => p.same).length} cùng chiều, ${left} cần xử lý`);
  if (pass === 0) {
    stats.pairs0 = pairs.length;
    stats.same0 = pairs.filter((p) => p.same).length;
    stats.tris0 = tris.length;
  }
  if (!best || left < best.left) best = { ...snapshot(), left };
  if (!left || pass >= MAX_PASSES) break;
  const dead = coveredDeletes(tris, pairs);
  const g = groups(tris, dead);
  const { level, unresolved, unresolvedOwners } = assignLevels(tris, pairs, dead, g, dOf);
  const moved = applyLevels(tris, level, g, meshSeen, dOf);
  dropTris(tris, dead);
  stats.moved += moved;
  stats.unresolved = unresolved;
  stats.owners = unresolvedOwners;
  stats.passes = pass + 1;
  if (!dead.size && !moved) break;
}
restore(best);
stats.left = best.left;
stats.deleted = stats.tris0 - collect().tris.length;

let maxMove = 0;
for (const [ai, p0] of pos0) {
  const p = accs[ai].data;
  for (let i = 0; i < p0.length; i += 3) maxMove = Math.max(maxMove, Math.hypot(p[i] - p0[i], p[i + 1] - p0[i + 1], p[i + 2] - p0[i + 2]));
}

// ───────────────────────── ghi lại GLB: mỗi accessor một bufferView chặt; ảnh giữ nguyên byte
for (const ai of new Set([...json.meshes.flatMap((m) => m.primitives.map((p) => p.attributes.POSITION))])) {
  if (ai === undefined) continue;
  const e = accs[ai];
  if (e.acc.componentType !== 5126) continue;
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < e.acc.count; i++) for (let k = 0; k < 3; k++) (lo[k] = Math.min(lo[k], e.data[i * 3 + k])), (hi[k] = Math.max(hi[k], e.data[i * 3 + k]));
  e.acc.min = lo;
  e.acc.max = hi;
}
const used = new Set();
const target = new Map();
const mark = (ai, tg) => {
  if (ai === undefined) return;
  used.add(ai);
  if (tg) target.set(ai, tg);
};
for (const m of json.meshes)
  for (const p of m.primitives) {
    for (const ai of Object.values(p.attributes)) mark(ai, 34962);
    mark(p.indices, 34963);
    for (const tg of p.targets ?? []) for (const ai of Object.values(tg)) mark(ai, 34962);
  }
for (const a of json.animations ?? []) for (const s of a.samplers) mark(s.input), mark(s.output);
for (const s of json.skins ?? []) mark(s.inverseBindMatrices);
for (const nd of json.nodes) for (const ai of Object.values(nd.extensions?.EXT_mesh_gpu_instancing?.attributes ?? {})) mark(ai);
const images = (json.images ?? []).map((im) => (im.bufferView !== undefined ? new Uint8Array(viewBytes(im.bufferView)) : null));

const parts = [];
let off = 0;
const pushBytes = (u8) => {
  const o = off;
  parts.push(Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength));
  off += u8.byteLength;
  const pad = (4 - (off % 4)) % 4;
  if (pad) parts.push(Buffer.alloc(pad)), (off += pad);
  return o;
};
const remap = new Map();
const newAcc = [];
const newViews = [];
accs.forEach((e, ai) => {
  if (!used.has(ai)) return;
  const C = ARR[e.acc.componentType];
  const el = e.n * C.BYTES_PER_ELEMENT;
  const tg = target.get(ai);
  let bytes = new Uint8Array(e.data.buffer, e.data.byteOffset, e.acc.count * el);
  let stride;
  if (tg === 34962 && el % 4) {
    stride = Math.ceil(el / 4) * 4;
    const pad = new Uint8Array(e.acc.count * stride);
    for (let i = 0; i < e.acc.count; i++) pad.set(bytes.subarray(i * el, i * el + el), i * stride);
    bytes = pad;
  }
  const o = pushBytes(bytes);
  newViews.push({ buffer: 0, byteOffset: o, byteLength: bytes.byteLength, ...(stride ? { byteStride: stride } : {}), ...(tg ? { target: tg } : {}) });
  remap.set(ai, newAcc.length);
  newAcc.push({ ...e.acc, bufferView: newViews.length - 1 });
});
(json.images ?? []).forEach((im, k) => {
  if (!images[k]) return;
  const o = pushBytes(images[k]);
  newViews.push({ buffer: 0, byteOffset: o, byteLength: images[k].byteLength });
  im.bufferView = newViews.length - 1;
});
const R = (ai) => (ai === undefined ? undefined : remap.get(ai));
for (const m of json.meshes)
  for (const p of m.primitives) {
    for (const k of Object.keys(p.attributes)) p.attributes[k] = R(p.attributes[k]);
    if (p.indices !== undefined) p.indices = R(p.indices);
    for (const tg of p.targets ?? []) for (const k of Object.keys(tg)) tg[k] = R(tg[k]);
  }
for (const a of json.animations ?? []) for (const s of a.samplers) (s.input = R(s.input)), (s.output = R(s.output));
for (const s of json.skins ?? []) if (s.inverseBindMatrices !== undefined) s.inverseBindMatrices = R(s.inverseBindMatrices);
for (const nd of json.nodes) {
  const at = nd.extensions?.EXT_mesh_gpu_instancing?.attributes;
  if (at) for (const k of Object.keys(at)) at[k] = R(at[k]);
}
json.accessors = newAcc;
json.bufferViews = newViews;
json.buffers = [{ byteLength: off }];
if (COMPRESSED) {
  for (const k of ["extensionsUsed", "extensionsRequired"]) {
    if (!json[k]) continue;
    json[k] = json[k].filter((x) => x !== "EXT_meshopt_compression" && x !== "KHR_mesh_quantization");
    if (!json[k].length) delete json[k];
  }
}
const binOut = Buffer.concat(parts);
let js = Buffer.from(JSON.stringify(json), "utf8");
js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
const head = Buffer.alloc(12);
head.writeUInt32LE(0x46546c67, 0);
head.writeUInt32LE(2, 4);
head.writeUInt32LE(12 + 8 + js.length + 8 + binOut.length, 8);
const jh = Buffer.alloc(8);
jh.writeUInt32LE(js.length, 0);
jh.writeUInt32LE(0x4e4f534a, 4);
const bh = Buffer.alloc(8);
bh.writeUInt32LE(binOut.length, 0);
bh.writeUInt32LE(0x004e4942, 4);
fs.writeFileSync(outPath, Buffer.concat([head, jh, js, bh, binOut]));

console.log(
  `${inPath}: ${stats.pairs0} cặp (${stats.same0} cùng chiều) · ${stats.passes} lượt · còn ${stats.left} cặp cùng chiều cần xử lý · xoá ${stats.deleted}/${stats.tris0} tam giác phủ kín` +
    ` · dời ${stats.moved} lượt-mảng (đỉnh xa nhất ${(maxMove * 1000).toFixed(1)} mm) · ${stats.unresolved} cặp trong cùng một mảng phẳng chưa xử lý${BOTH ? " · gồm cặp 2 mặt" : ""}`,
);
for (const [k, c] of [...stats.owners.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6)) console.log(`  còn: ${c}× ${k}`);
if (COMPRESSED) console.log(`  GLB gốc đã nén → chạy lại: node scripts/glb-meshopt.mjs ${outPath}${hadLit ? " --lit" : ""}`);
