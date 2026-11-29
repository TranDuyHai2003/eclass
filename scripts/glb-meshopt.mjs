// Nén hình học GLB tĩnh: lượng tử hoá (KHR_mesh_quantization) + nén meshopt (EXT_meshopt_compression).
//   node scripts/glb-meshopt.mjs in.glb [out.glb] [--lit]      (mặc định ghi đè in.glb)
//
// --lit (cho model có chiếu sáng, vd. public/world/factory/*.glb từ scripts/factory-models.py): NORMAL được nhân trước với
//   hệ số giải lượng tử từng trục (để normalMatrix của node co giãn không bẻ lệch pháp tuyến) rồi đóng thành BYTE chuẩn hoá
//   (4 byte / đỉnh thay vì 12). Không có cờ: NORMAL giữ nguyên float như trước (phòng Học dùng MeshBasic nên không ảnh hưởng).
//
// Dùng cho mô hình phòng tĩnh (vd. public/world/study/study.glb, xuất từ scripts/study-room.py):
//   - POSITION float → SHORT (không chuẩn hoá) + node.translation / node.scale để giải lượng tử (độ chính xác ≈ kích thước / 65534);
//   - TEXCOORD_0 trong [0, 1] → UNSIGNED_SHORT chuẩn hoá; COLOR_0 giữ nguyên (đã là UNSIGNED_SHORT chuẩn hoá từ Blender);
//   - chỉ số + mọi thuộc tính → bộ mã meshopt (phiên bản vertex codec 0 — bộ giải của three / three-stdlib đọc được);
//   - ảnh (WebP / PNG nhúng) giữ nguyên.
// GLTFLoader cần MeshoptDecoder: drei useGLTF bật sẵn. Chỉ hỗ trợ: mỗi mesh một node, node không quay / co giãn (Blender đã áp
// transform), thuộc tính không xen kẽ — đúng với đầu ra của study-room.py; gặp trường hợp khác thì dừng, không ghi file.
// Phụ thuộc: `meshoptimizer` (có sẵn trong node_modules qua @types/three). Không gọi mạng.
import { readFileSync, writeFileSync } from "node:fs";
import { MeshoptEncoder } from "meshoptimizer";

const LIT = process.argv.includes("--lit");
const [inPath, outPath = inPath] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
if (!inPath) {
  console.error("usage: node scripts/glb-meshopt.mjs in.glb [out.glb]");
  process.exit(1);
}
await MeshoptEncoder.ready;

const glb = readFileSync(inPath);
if (glb.readUInt32LE(0) !== 0x46546c67) throw new Error("không phải GLB");
const jsonLen = glb.readUInt32LE(12);
const json = JSON.parse(glb.subarray(20, 20 + jsonLen).toString("utf8"));
const binStart = 20 + jsonLen + 8;
const bin = glb.subarray(binStart, binStart + glb.readUInt32LE(20 + jsonLen));
if (json.extensionsUsed?.includes("EXT_meshopt_compression")) throw new Error("đã nén rồi");

const CT = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

function viewBytes(bvIndex) {
  const bv = json.bufferViews[bvIndex];
  if (bv.buffer !== 0) throw new Error("nhiều buffer");
  return bin.subarray(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength);
}
function readAccessor(i) {
  const a = json.accessors[i];
  const bv = json.bufferViews[a.bufferView];
  const n = NC[a.type];
  const cs = CT[a.componentType];
  if (bv.byteStride && bv.byteStride !== n * cs) throw new Error("thuộc tính xen kẽ chưa hỗ trợ");
  const raw = viewBytes(a.bufferView).subarray(a.byteOffset ?? 0, (a.byteOffset ?? 0) + a.count * n * cs);
  const copy = new Uint8Array(raw);
  const Arr = { 5126: Float32Array, 5123: Uint16Array, 5125: Uint32Array, 5121: Uint8Array, 5122: Int16Array }[a.componentType];
  return { a, n, data: new Arr(copy.buffer, copy.byteOffset, a.count * n) };
}

// ── dữ liệu mới: từng khối { bytes, count, stride, mode, target } → một bufferView nén
const chunks = [];
const newAccessors = [];
function addChunk(bytes, count, stride, mode, target) {
  chunks.push({ bytes, count, stride, mode, target });
  return chunks.length - 1;
}
function addAccessor(acc) {
  newAccessors.push(acc);
  return newAccessors.length - 1;
}

const meshNode = new Map();
json.nodes.forEach((nd, i) => {
  if (nd.mesh === undefined) return;
  if (meshNode.has(nd.mesh)) throw new Error("mesh dùng ở nhiều node");
  if (nd.rotation || nd.scale || nd.matrix || nd.children?.length) throw new Error("node có transform / con — chưa hỗ trợ");
  meshNode.set(nd.mesh, i);
});

json.meshes.forEach((mesh, mi) => {
  const node = json.nodes[meshNode.get(mi)];
  // khung bao toàn mesh (mọi primitive) → một phép giải lượng tử chung cho node
  let lo = [Infinity, Infinity, Infinity];
  let hi = [-Infinity, -Infinity, -Infinity];
  for (const p of mesh.primitives) {
    const a = json.accessors[p.attributes.POSITION];
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], a.min[k]);
      hi[k] = Math.max(hi[k], a.max[k]);
    }
  }
  const t0 = node.translation ?? [0, 0, 0];
  const c = lo.map((v, k) => (v + hi[k]) / 2);
  const h = lo.map((v, k) => Math.max((hi[k] - v) / 2, 1e-6));
  node.translation = c.map((v, k) => v + t0[k]);
  node.scale = h.map((v) => v / 32767);
  for (const p of mesh.primitives) {
    const attrs = {};
    for (const [name, ai] of Object.entries(p.attributes)) {
      const { a, n, data } = readAccessor(ai);
      if (name === "POSITION") {
        const q = new Int16Array(a.count * 4);
        const qmin = [32767, 32767, 32767];
        const qmax = [-32767, -32767, -32767];
        for (let i = 0; i < a.count; i++)
          for (let k = 0; k < 3; k++) {
            const v = Math.max(-32767, Math.min(32767, Math.round(((data[i * 3 + k] - c[k]) / h[k]) * 32767)));
            q[i * 4 + k] = v;
            qmin[k] = Math.min(qmin[k], v);
            qmax[k] = Math.max(qmax[k], v);
          }
        const ch = addChunk(new Uint8Array(q.buffer), a.count, 8, "ATTRIBUTES", 34962);
        attrs[name] = addAccessor({ bufferView: ch, componentType: 5122, count: a.count, type: "VEC3", min: qmin, max: qmax });
      } else if (LIT && name === "NORMAL" && a.componentType === 5126) {
        // pháp tuyến đúng sau giải lượng tử: n' ∝ n · h (normalMatrix = S⁻¹ với S = h / 32767) → BYTE chuẩn hoá
        const q = new Int8Array(a.count * 4);
        for (let i = 0; i < a.count; i++) {
          const x = data[i * 3] * h[0];
          const y = data[i * 3 + 1] * h[1];
          const z = data[i * 3 + 2] * h[2];
          const l = Math.hypot(x, y, z) || 1;
          q[i * 4] = Math.round((x / l) * 127);
          q[i * 4 + 1] = Math.round((y / l) * 127);
          q[i * 4 + 2] = Math.round((z / l) * 127);
        }
        const ch = addChunk(new Uint8Array(q.buffer), a.count, 4, "ATTRIBUTES", 34962);
        attrs[name] = addAccessor({ bufferView: ch, componentType: 5120, normalized: true, count: a.count, type: "VEC3" });
      } else if (name.startsWith("TEXCOORD") && a.componentType === 5126) {
        let ok = true;
        for (let i = 0; i < data.length; i++) if (data[i] < -1e-4 || data[i] > 1 + 1e-4) ok = false;
        if (!ok) throw new Error(`${mesh.name}: uv ngoài [0, 1]`);
        const q = new Uint16Array(a.count * 2);
        for (let i = 0; i < data.length; i++) q[i] = Math.round(Math.min(1, Math.max(0, data[i])) * 65535);
        const ch = addChunk(new Uint8Array(q.buffer), a.count, 4, "ATTRIBUTES", 34962);
        attrs[name] = addAccessor({ bufferView: ch, componentType: 5123, normalized: true, count: a.count, type: "VEC2" });
      } else {
        // giữ nguyên kiểu (COLOR_0 ushort chuẩn hoá…); độ dài phần tử phải chia hết cho 4
        const size = n * CT[a.componentType];
        if (size % 4) throw new Error(`${mesh.name}.${name}: phần tử ${size} byte chưa hỗ trợ`);
        const bytes = new Uint8Array(data.buffer, data.byteOffset, a.count * size);
        const ch = addChunk(new Uint8Array(bytes), a.count, size, "ATTRIBUTES", 34962);
        const { bufferView: _bv, byteOffset: _bo, ...rest } = a;
        attrs[name] = addAccessor({ ...rest, bufferView: ch });
      }
    }
    p.attributes = attrs;
    if (p.indices !== undefined) {
      const { a, data } = readAccessor(p.indices);
      let mx = 0;
      for (let i = 0; i < data.length; i++) if (data[i] > mx) mx = data[i];
      const big = mx > 65535;
      const idx = big ? new Uint32Array(data) : Uint16Array.from(data);
      const size = big ? 4 : 2;
      // bộ mã chỉ số yêu cầu danh sách tam giác + dữ liệu dài bội số 4 byte (2 byte mỗi chỉ số → đệm khi lẻ)
      const ch = addChunk(new Uint8Array(idx.buffer, 0, idx.length * size), a.count, size, (p.mode ?? 4) === 4 ? "TRIANGLES" : "INDICES", 34963);
      p.indices = addAccessor({ bufferView: ch, componentType: big ? 5125 : 5123, count: a.count, type: "SCALAR" });
    }
  }
});

// ảnh: giữ dữ liệu gốc
const images = (json.images ?? []).map((im) => ({ im, bytes: new Uint8Array(viewBytes(im.bufferView)) }));

// ── dựng lại buffer: buffer 0 = dữ liệu nén + ảnh; buffer 1 = "fallback" rỗng (đúng chuẩn EXT_meshopt_compression)
const parts = [];
let off = 0;
const push = (u8) => {
  const o = off;
  parts.push(u8);
  off += u8.length;
  const pad = (4 - (off % 4)) % 4;
  if (pad) {
    parts.push(new Uint8Array(pad));
    off += pad;
  }
  return o;
};
const bufferViews = [];
let fbOff = 0;
for (const ch of chunks) {
  const enc = MeshoptEncoder.encodeGltfBuffer(ch.bytes, ch.count, ch.stride, ch.mode, 0);
  const o = push(enc);
  const len = ch.count * ch.stride;
  bufferViews.push({
    buffer: 1,
    byteOffset: fbOff,
    byteLength: len,
    ...(ch.mode === "ATTRIBUTES" ? { byteStride: ch.stride } : {}),
    target: ch.target,
    extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: o, byteLength: enc.length, byteStride: ch.stride, mode: ch.mode, count: ch.count } },
  });
  fbOff += Math.ceil(len / 4) * 4;
}
for (const { im, bytes } of images) {
  const o = push(bytes);
  bufferViews.push({ buffer: 0, byteOffset: o, byteLength: bytes.length });
  im.bufferView = bufferViews.length - 1;
}
json.accessors = newAccessors;
json.bufferViews = bufferViews;
json.buffers = [{ byteLength: off }, { byteLength: fbOff, extensions: { EXT_meshopt_compression: { fallback: true } } }];
for (const k of ["extensionsUsed", "extensionsRequired"]) {
  json[k] = [...new Set([...(json[k] ?? []), "EXT_meshopt_compression", "KHR_mesh_quantization"])];
}

const binOut = Buffer.concat(parts.map((p) => Buffer.from(p.buffer, p.byteOffset, p.length)));
let js = Buffer.from(JSON.stringify(json), "utf8");
js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
const total = 12 + 8 + js.length + 8 + binOut.length;
const head = Buffer.alloc(12);
head.writeUInt32LE(0x46546c67, 0);
head.writeUInt32LE(2, 4);
head.writeUInt32LE(total, 8);
const jh = Buffer.alloc(8);
jh.writeUInt32LE(js.length, 0);
jh.writeUInt32LE(0x4e4f534a, 4);
const bh = Buffer.alloc(8);
bh.writeUInt32LE(binOut.length, 0);
bh.writeUInt32LE(0x004e4942, 4);
writeFileSync(outPath, Buffer.concat([head, jh, js, bh, binOut]));
console.log(`${inPath}: ${glb.length} → ${total} byte (${((100 * total) / glb.length).toFixed(0)} %)`);
