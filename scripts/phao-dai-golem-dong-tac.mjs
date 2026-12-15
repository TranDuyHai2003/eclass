/**
 * Lấy mẫu động tác KayKit (CC0) cho trùm Golem Dung Nham, ghi ra scripts/phao-dai-golem-dong-tac.json để scripts/phao-dai-golem.py
 * xuất golem-v2.glb mà không cần khung xương KayKit lúc chơi. Chỉ chạy lại khi muốn đổi động tác:
 *
 *   node scripts/phao-dai-golem-dong-tac.mjs <thư mục có warrior.glb, barbarian.glb> [golem.glb cũ để đối chiếu]
 *
 * Khung mới "phẳng": mọi khớp đều là gốc, đặt tại vị trí xương ở tư thế gốc. Mỗi khung hình ghi phép dời cứng
 * D = xương(t) · nghịch đảo(xương gốc), đúng bằng phép SkinnedMesh áp lên đỉnh, dưới dạng [xoay x, y, z ("ZYX"), dời x, y, z].
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";

const BONES = ["hips", "chest", "head", "upperarm.l", "lowerarm.l", "hand.l", "upperarm.r", "lowerarm.r", "hand.r", "handslot.r", "upperleg.l", "lowerleg.l", "foot.l", "upperleg.r", "lowerleg.r", "foot.r"];
// sec: thời lượng trong game (bỏ trống = như gốc); tilt: ngửa đầu thêm để máy quay trên cao thấy mặt;
// even: 0 = khung cách đều theo thời gian, gần 1 = dồn khung vào lúc vung nhanh (khớp rời nội suy thẳng giữa hai khung nên xoay ít mới không rời tay);
// lean: [giây gốc, góc] ngả thân quanh khớp sống lưng: lấy đà sâu hơn, búa dừng ở mặt đất thay vì lún xuống
const CLIPS = {
  walk: { file: "warrior", anim: "Walking_D_Skeletons", keys: 16, loop: true, tilt: -0.26 },
  attack: { file: "barbarian", anim: "2H_Melee_Attack_Chop", keys: 14, tilt: -0.26, sec: 0.9, even: 0.6, lean: [[0, 0], [0.45, -0.24], [0.64, -0.24], [0.88, -0.13], [1.05, -0.13], [1.5, 0]] },
  roar: { file: "barbarian", anim: "Cheer", keys: 16, loop: true, tilt: -0.42, even: 0.45 },
  death: { file: "warrior", anim: "Death_A", keys: 14, tilt: 0 },
};

const [dir, oldGolem] = process.argv.slice(2);
if (!dir) throw new Error("Thiếu thư mục chứa warrior.glb, barbarian.glb");

/** Đọc GLB: phần JSON và hàm lấy mảng của một accessor */
function glb(file) {
  const b = fs.readFileSync(file);
  const len = b.readUInt32LE(12);
  const doc = JSON.parse(b.subarray(20, 20 + len));
  const bin = b.subarray(28 + len);
  const arr = (i) => {
    const a = doc.accessors[i];
    const size = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type];
    const T = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[a.componentType];
    const at = (doc.bufferViews[a.bufferView].byteOffset ?? 0) + (a.byteOffset ?? 0);
    return new T(new Uint8Array(bin.subarray(at, at + a.count * size * T.BYTES_PER_ELEMENT)).buffer);
  };
  return { doc, arr };
}

/** Khung xương + động tác của một nhân vật KayKit; tên nút bỏ dấu chấm vì three dùng dấu chấm để tách tên thuộc tính */
function rig(name) {
  const { doc, arr } = glb(path.join(dir, `${name}.glb`));
  const key = (i) => doc.nodes[i].name.replace(/\./g, "_");
  const nodes = doc.nodes.map((n, i) => {
    const o = new THREE.Object3D();
    o.name = key(i);
    if (n.translation) o.position.fromArray(n.translation);
    if (n.rotation) o.quaternion.fromArray(n.rotation);
    if (n.scale) o.scale.fromArray(n.scale);
    return o;
  });
  doc.nodes.forEach((n, i) => n.children?.forEach((c) => nodes[i].add(nodes[c])));
  const root = new THREE.Group().add(...doc.scenes[0].nodes.map((i) => nodes[i]));
  const skin = doc.skins[0];
  const ibm = arr(skin.inverseBindMatrices);
  const inv = Object.fromEntries(skin.joints.map((j, k) => [doc.nodes[j].name, new THREE.Matrix4().fromArray(ibm, k * 16)]));
  const clips = doc.animations.map((a) => {
    const tracks = a.channels.map((c) => {
      const s = a.samplers[c.sampler];
      if (s.interpolation && s.interpolation !== "LINEAR") throw new Error(`${a.name}: nội suy ${s.interpolation}`);
      const T = c.target.path === "rotation" ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack;
      return new T(`${key(c.target.node)}.${{ rotation: "quaternion", translation: "position", scale: "scale" }[c.target.path]}`, arr(s.input), arr(s.output));
    });
    return new THREE.AnimationClip(a.name, -1, tracks);
  });
  return { root, inv, clips, bone: (n) => root.getObjectByName(n.replace(/\./g, "_")) };
}

const rigs = { warrior: rig("warrior"), barbarian: rig("barbarian") };
for (const b of BONES) {
  const d = Math.max(...rigs.warrior.inv[b].elements.map((v, i) => Math.abs(v - rigs.barbarian.inv[b].elements[i])));
  if (d > 1e-4) throw new Error(`Tư thế gốc của ${b} khác nhau giữa hai nhân vật: ${d}`);
}
const at = Object.fromEntries(BONES.map((b) => [b, new THREE.Vector3().setFromMatrixPosition(rigs.warrior.inv[b].clone().invert())]));

/** Phép dời cứng của từng xương tại giây t của động tác (giống Boss.tsx cũ: đặt tư thế rồi ngửa đầu) */
function sampler({ file, anim, tilt, lean }) {
  const { root, inv, clips, bone } = rigs[file];
  const clip = clips.find((c) => c.name === anim);
  const at = (t) => {
    const mixer = new THREE.AnimationMixer(root);
    const act = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1);
    act.clampWhenFinished = true;
    act.play();
    mixer.setTime(Math.min(t, clip.duration));
    if (tilt) bone("head").rotateX(tilt);
    if (lean) {
      const k = Math.max(0, lean.findIndex(([s], i) => i && t <= s) - 1);
      const [[a, u], [b, v]] = t >= lean.at(-1)[0] ? [lean.at(-1), [Infinity, lean.at(-1)[1]]] : [lean[k], lean[k + 1]];
      bone("spine").rotateX(u + (v - u) * THREE.MathUtils.smoothstep(t, a, b));
    }
    root.updateMatrixWorld(true);
    const out = BONES.map((b) => bone(b).matrixWorld.clone().multiply(inv[b]));
    mixer.stopAllAction();
    mixer.uncacheRoot(root);
    return out;
  };
  return { clip, at };
}

const TAU = Math.PI * 2;
let worstScale = 0;
/** Ma trận → [xoay, dời], chọn bộ góc gần `prev` nhất để nội suy tuyến tính không quay vòng */
function flat(m, p, prev) {
  const pos = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  m.decompose(pos, q, s);
  worstScale = Math.max(worstScale, ...s.toArray().map((v) => Math.abs(v - 1)));
  const { x, y, z } = new THREE.Euler().setFromQuaternion(q, "ZYX");
  const near = (v, w) => v - TAU * Math.round((v - w) / TAU);
  const ref = prev ?? [0, 0, 0];
  const pick = [[x, y, z], [x + Math.PI, Math.PI - y, z + Math.PI]]
    .map((e) => e.map((v, i) => near(v, ref[i])))
    .sort((a, b) => Math.hypot(...a.map((v, i) => v - ref[i])) - Math.hypot(...b.map((v, i) => v - ref[i])))[0];
  const d = p.clone().applyMatrix4(m).sub(p);
  return [...pick, d.x, d.y, d.z];
}

const old = oldGolem ? glb(oldGolem) : null;
const verts = [];
if (old) {
  const names = old.doc.scenes[0].extras.bones;
  for (const m of old.doc.meshes) {
    const a = m.primitives[0].attributes;
    const pos = old.arr(a.POSITION);
    const bone = old.arr(a._BONE);
    for (let i = 0; i < pos.length / 3; i++) verts.push([BONES.indexOf(names[bone[i * 4]]), new THREE.Vector3().fromArray(pos, i * 3)]);
  }
}
const pose2mat = (r, p) =>
  new THREE.Matrix4()
    .makeRotationFromEuler(new THREE.Euler(r[0], r[1], r[2], "ZYX"))
    .setPosition(p.x + r[3], p.y + r[4], p.z + r[5])
    .multiply(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));

const r3 = (v) => Math.round(v * 1000) / 1000 || 0;
const out = { joints: BONES.map((b) => [b, at[b].toArray().map((v) => Math.round(v * 1e4) / 1e4 || 0)]), clips: {} };
for (const [name, c] of Object.entries(CLIPS)) {
  const { clip, at: mats } = sampler(c);
  // đường "thời gian trong game" w(t): trộn thời gian gốc với quãng xoay của khớp quay nhiều nhất
  const N = 400;
  const way = [0];
  for (let i = 1, a = mats(0); i <= N; i++) {
    const b = mats((clip.duration * i) / N);
    const turn = (m, k) => new THREE.Quaternion().setFromRotationMatrix(a[k]).angleTo(new THREE.Quaternion().setFromRotationMatrix(m));
    way.push(way[i - 1] + Math.max(...b.map(turn)));
    a = b;
  }
  const even = c.even ?? 0;
  const w = way.map((v, i) => (1 - even) * (i / N) + (even * v) / way[N]);
  const time = (k) => {
    const x = k / (c.loop ? c.keys : c.keys - 1);
    const i = Math.max(1, w.findIndex((v) => v >= x - 1e-9));
    return (clip.duration * (i - 1 + Math.min(1, (x - w[i - 1]) / (w[i] - w[i - 1])))) / N;
  };
  const keys = [];
  for (let k = 0; k < c.keys; k++) keys.push(mats(time(k)).map((m, i) => flat(m, at[BONES[i]], keys[k - 1]?.[i])));
  const round = keys.map((p) => p.map((r) => r.map(r3)));
  out.clips[name] = { sec: Math.round((c.sec ?? clip.duration) * 1e4) / 1e4, keys: round };
  let line = `${name}: ${c.anim} ${clip.duration.toFixed(3)} s → ${out.clips[name].sec} s, ${c.keys} khung`;
  if (c.loop) {
    const turn = Math.max(...keys[0].flatMap((r, i) => r.slice(0, 3).map((v, j) => Math.abs(v - keys[c.keys - 1][i][j]))));
    line += `, góc lệch lớn nhất chỗ nối vòng ${turn.toFixed(2)} rad`;
  }
  if (verts.length) {
    // sai số đỉnh lớn nhất so với cách gắn da cũ: tại khung, và giữa hai khung (nội suy tuyến tính)
    const err = (p, t) => {
      const want = mats(t);
      const got = p.map((r, i) => pose2mat(r, new THREE.Vector3(...out.joints[i][1])));
      let e = [0, 0];
      const a = new THREE.Vector3();
      const b = new THREE.Vector3();
      for (const [i, v] of verts) {
        const d = a.copy(v).applyMatrix4(want[i]).distanceTo(b.copy(v).applyMatrix4(got[i]));
        if (d > e[0]) e = [d, i];
      }
      return e;
    };
    let atKey = 0;
    let mid = [0, 0, 0];
    round.forEach((p, k) => {
      atKey = Math.max(atKey, err(p, time(k))[0]);
      const q = round[k + 1] ?? (c.loop ? round[0] : null);
      if (!q) return;
      const e = err(p.map((r, i) => r.map((v, j) => (v + q[i][j]) / 2)), time(k + 0.5));
      if (e[0] > mid[0]) mid = [...e, k + 0.5];
    });
    line += `; sai số đỉnh: tại khung ${atKey.toFixed(4)}, giữa khung ${mid[0].toFixed(3)} (${BONES[mid[1]]}, khung ${mid[2]})`;
  }
  if (even) line += `; giây gốc từng khung ${round.map((_, k) => time(k).toFixed(2)).join(" ")}`;
  console.log(line);
}
console.log(`Tỉ lệ xương lệch 1 nhiều nhất ${worstScale.toExponential(1)}`);
const file = path.join(path.dirname(fileURLToPath(import.meta.url)), "phao-dai-golem-dong-tac.json");
fs.writeFileSync(file, JSON.stringify(out) + "\n");
console.log(`${file}: ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
