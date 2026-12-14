#!/usr/bin/env node
/**
 * Đóng gói nhân vật KayKit (CC0, Kay Lousberg) cho game Pháo Đài Pha Lê (docs/ai-reviews/phao-dai/PLAN-do-hoa-moi.md).
 * Bản gốc mỗi nhân vật 3,5–4,7 MB vì kèm 75–95 động tác và nhiều vũ khí. Script chỉ giữ các động tác + vũ khí cần dùng,
 * bỏ dữ liệu thừa, ghi GLB gọn vào public/games/phao-dai/chars/. Không cần thư viện ngoài.
 *
 *   node scripts/phao-dai-pack-characters.mjs <thư mục KayKit-Character-Pack-Adventures-1.0> <thư mục KayKit-Character-Pack-Skeletons-1.0>
 */
import fs from "fs";
import path from "path";

const [advRoot, skelRoot] = process.argv.slice(2);
if (!advRoot || !skelRoot) {
  console.error("Cách dùng: node scripts/phao-dai-pack-characters.mjs <Adventures-1.0> <Skeletons-1.0>");
  process.exit(1);
}
const ADV = path.join(advRoot, "addons/kaykit_character_pack_adventures/Characters/gltf");
const SKEL = path.join(skelRoot, "addons/kaykit_character_pack_skeletons/Characters/gltf");
const OUT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../public/games/phao-dai/chars");

/** out: tên file ra · keep: động tác giữ lại · drop: nút vũ khí / phụ kiện bỏ đi */
const JOBS = [
  // Quân địch (bộ Skeletons)
  { src: path.join(SKEL, "Skeleton_Minion.glb"), out: "minion", keep: ["Running_A", "Death_A"], drop: [] },
  { src: path.join(SKEL, "Skeleton_Warrior.glb"), out: "warrior", keep: ["Walking_D_Skeletons", "Death_A"], drop: [] },
  { src: path.join(SKEL, "Skeleton_Mage.glb"), out: "mage-skel", keep: ["Jump_Idle", "Death_A"], drop: [] },
  // Đội phòng thủ trên tháp (bộ Adventurers)
  { src: path.join(ADV, "Barbarian.glb"), out: "barbarian", keep: ["2H_Melee_Idle", "2H_Melee_Attack_Chop", "Cheer"], drop: ["1H_Axe_Offhand", "Barbarian_Round_Shield", "1H_Axe", "Mug"] },
  { src: path.join(ADV, "Mage.glb"), out: "mage", keep: ["Idle", "Spellcast_Shoot", "Cheer"], drop: ["Spellbook", "Spellbook_open", "1H_Wand"] },
  { src: path.join(ADV, "Rogue_Hooded.glb"), out: "rogue", keep: ["1H_Ranged_Aiming", "1H_Ranged_Shoot", "Cheer"], drop: ["Knife_Offhand", "2H_Crossbow", "Knife", "Throwable"] },
];

function readGlb(file) {
  const b = fs.readFileSync(file);
  if (b.toString("ascii", 0, 4) !== "glTF") throw new Error(`${file}: không phải GLB`);
  let off = 12;
  let json = null;
  let bin = null;
  while (off < b.length) {
    const len = b.readUInt32LE(off);
    const type = b.toString("ascii", off + 4, off + 8);
    const data = b.subarray(off + 8, off + 8 + len);
    if (type === "JSON") json = JSON.parse(data.toString("utf8"));
    else if (type === "BIN\0") bin = data;
    off += 8 + len;
  }
  return { json, bin };
}

function writeGlb(file, json, bin) {
  const pad = (buf, fill) => (buf.length % 4 ? Buffer.concat([buf, Buffer.alloc(4 - (buf.length % 4), fill)]) : buf);
  const j = pad(Buffer.from(JSON.stringify(json), "utf8"), 0x20);
  const bb = pad(bin, 0);
  const head = Buffer.alloc(12);
  head.write("glTF", 0, "ascii");
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + j.length + 8 + bb.length, 8);
  const ch = (len, type) => {
    const h = Buffer.alloc(8);
    h.writeUInt32LE(len, 0);
    h.write(type, 4, "ascii");
    return h;
  };
  fs.writeFileSync(file, Buffer.concat([head, ch(j.length, "JSON"), j, ch(bb.length, "BIN\0"), bb]));
}

function pack(job) {
  const { json: j, bin } = readGlb(job.src);
  const anims = (j.animations ?? []).filter((a) => job.keep.includes(a.name));
  const missing = job.keep.filter((k) => !anims.some((a) => a.name === k));
  if (missing.length) throw new Error(`${path.basename(job.src)}: không có động tác ${missing.join(", ")}`);
  const dropped = [];
  for (const n of j.nodes) {
    if (job.drop.includes(n.name) && "mesh" in n) {
      delete n.mesh;
      dropped.push(n.name);
    }
  }
  const notFound = job.drop.filter((d) => !dropped.includes(d));
  if (notFound.length) throw new Error(`${path.basename(job.src)}: không thấy nút ${notFound.join(", ")}`);

  // Lưới còn dùng → đánh số lại
  const meshMap = new Map();
  const meshes = [];
  for (const n of j.nodes) {
    if (!("mesh" in n)) continue;
    if (!meshMap.has(n.mesh)) {
      meshMap.set(n.mesh, meshes.length);
      meshes.push(j.meshes[n.mesh]);
    }
    n.mesh = meshMap.get(n.mesh);
  }
  // Accessor còn dùng: thuộc tính / chỉ số của lưới, ma trận khung xương, mẫu động tác
  const accMap = new Map();
  const accessors = [];
  const useAcc = (i) => {
    if (!accMap.has(i)) {
      accMap.set(i, accessors.length);
      accessors.push(j.accessors[i]);
    }
    return accMap.get(i);
  };
  for (const m of meshes) {
    for (const p of m.primitives) {
      for (const k of Object.keys(p.attributes)) p.attributes[k] = useAcc(p.attributes[k]);
      if ("indices" in p) p.indices = useAcc(p.indices);
      if (p.targets) for (const t of p.targets) for (const k of Object.keys(t)) t[k] = useAcc(t[k]);
    }
  }
  for (const s of j.skins ?? []) if ("inverseBindMatrices" in s) s.inverseBindMatrices = useAcc(s.inverseBindMatrices);
  for (const a of anims) for (const s of a.samplers) {
    s.input = useAcc(s.input);
    s.output = useAcc(s.output);
  }
  // Chép lại bufferView: của accessor còn dùng + của ảnh
  const parts = [];
  let size = 0;
  const views = [];
  const viewMap = new Map();
  const useView = (i) => {
    if (viewMap.has(i)) return viewMap.get(i);
    const v = j.bufferViews[i];
    const data = bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength);
    const padN = (4 - (size % 4)) % 4;
    if (padN) {
      parts.push(Buffer.alloc(padN));
      size += padN;
    }
    const nv = { ...v, buffer: 0, byteOffset: size };
    parts.push(data);
    size += data.length;
    viewMap.set(i, views.length);
    views.push(nv);
    return viewMap.get(i);
  };
  for (const a of accessors) {
    if ("bufferView" in a) a.bufferView = useView(a.bufferView);
    if (a.sparse) throw new Error("accessor sparse chưa hỗ trợ");
  }
  for (const img of j.images ?? []) if ("bufferView" in img) img.bufferView = useView(img.bufferView);

  const out = { ...j, meshes, accessors, bufferViews: views, buffers: [{ byteLength: size }], animations: anims };
  if (!anims.length) delete out.animations;
  const file = path.join(OUT, `${job.out}.glb`);
  writeGlb(file, out, Buffer.concat(parts));
  const before = fs.statSync(job.src).size;
  const after = fs.statSync(file).size;
  console.log(`${job.out.padEnd(10)} ${(before / 1024).toFixed(0).padStart(5)} KB → ${(after / 1024).toFixed(0).padStart(4)} KB  (${anims.map((a) => a.name).join(", ")})`);
}

fs.mkdirSync(OUT, { recursive: true });
for (const job of JOBS) pack(job);
fs.copyFileSync(path.join(advRoot, "LICENSE.txt"), path.join(OUT, "LICENSE-adventurers.txt"));
fs.copyFileSync(path.join(skelRoot, "LICENSE.txt"), path.join(OUT, "LICENSE-skeletons.txt"));
console.log(`Xong → ${OUT}`);
