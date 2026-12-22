/** Quái dựng bằng Blender (scripts/phao-dai-quai.py) và phần nội suy tư thế (PLAN-do-hoa-moi mục 8) */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { jointMatrices, poseGeometry, readModel, samplePose, thinHull, type Rig } from "@/components/phao-dai/creatures";
import { ActorSet, newAnim, poseTable } from "@/components/phao-dai/actors";

function load(name: string) {
  const b = fs.readFileSync(path.join(process.cwd(), `public/games/phao-dai/chars/${name}.glb`));
  const n = b.readUInt32LE(12);
  const json = JSON.parse(b.toString("utf8", 20, 20 + n));
  const bin = b.subarray(28 + n);
  const acc = json.accessors.map((a: { bufferView: number; count: number; componentType: number; type: string; normalized?: boolean }) => {
    const v = json.bufferViews[a.bufferView];
    const T = { 5120: Int8Array, 5122: Int16Array, 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[a.componentType as 5120]!;
    const raw = Uint8Array.from(bin.subarray(v.byteOffset, v.byteOffset + v.byteLength));
    return new THREE.BufferAttribute(new T(raw.buffer), { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type]!, a.normalized);
  });
  const g = new THREE.BufferGeometry();
  const p = json.meshes[0].primitives[0];
  g.setAttribute("position", acc[p.attributes.POSITION]);
  g.setAttribute("_nrm", acc[p.attributes._NRM]);
  g.setAttribute("color", acc[p.attributes.COLOR_0]);
  g.setAttribute("_bone", acc[p.attributes._BONE]);
  if (p.attributes.TEXCOORD_0 !== undefined) g.setAttribute("uv", acc[p.attributes.TEXCOORD_0]);
  g.setIndex(acc[p.indices]);
  return { size: b.length, rig: json.scenes[0].extras as Rig, g };
}

const box = (g: THREE.BufferGeometry) => new THREE.Box3().setFromBufferAttribute(g.attributes.position as THREE.BufferAttribute);

describe("Pháo Đài Pha Lê: quái dựng riêng", () => {
  const BOSS = ["walk", "attack", "roar", "death"];
  const FOE = ["walk", "attack", "death"];
  const CREW_CLIPS = ["idle", "attack", "cheer"];
  const TEAM = [...CREW_CLIPS, "walk", "death"];
  for (const [name, maxTris, clips] of [
    ["wolf", 2200, FOE], ["golem-da", 3600, FOE], ["bat", 1800, ["walk", "death"]], ["heo-chua", 4600, BOSS],
    ["nam-doc", 1800, FOE], ["cay-ma", 2600, FOE], ["ma-troi", 1800, ["walk", "death"]], ["huou-suong", 4600, BOSS],
    ["quy-lua", 1800, FOE], ["bo-giap", 2200, FOE], ["qua-lua", 1800, ["walk", "death"]], ["golem-v2", 7000, BOSS],
    ["linh-1", 1900, TEAM], ["linh-2", 1900, TEAM], ["linh-3", 2200, TEAM],
    ["thu-phao", 2000, CREW_CLIPS], ["phap-su-set", 2000, CREW_CLIPS], ["phap-su-bang", 2000, CREW_CLIPS], ["xa-thu", 2000, CREW_CLIPS], ["gia-kim", 2000, CREW_CLIPS],
  ] as [string, number, string[]][]) {
    test(`${name}: gọn, khớp đúng thứ tự, tư thế hợp lệ, không chui đất`, () => {
      const { size, rig, g } = load(name);
      assert.ok(size < 300_000, `${size} byte`);
      assert.ok(g.index!.count / 3 <= maxTris, `${g.index!.count / 3} tam giác`);
      for (const c of clips) assert.ok(rig.clips[c], `thiếu động tác ${c}`);
      rig.joints.forEach((j, i) => assert.ok(j.parent < i));
      const m = readModel(g, rig.scale);
      assert.ok(m.bone.every((b) => b < rig.joints.length));
      // phủ tranh vẽ tay (scripts/phao-dai-ve-tay.py): mọi nhân vật đều có, và phần lớn đỉnh nhìn thấy dùng tranh
      assert.ok(m.art, "chưa phủ tranh");
      const art = m.art;
      assert.ok(art.every((v) => v >= 0 && v <= 1));
      let on = 0;
      for (let i = 2; i < art.length; i += 3) if (art[i] > 0.5) on++;
      assert.ok(on > m.bone.length * 0.3, `${on}/${m.bone.length} đỉnh có tranh`);
      for (const clip of clips.filter((c) => c !== "death")) {
        for (let k = 0; k <= 8; k++) {
          const b = box(poseGeometry(m, jointMatrices(rig, samplePose(rig.clips[clip], k / 8, clip !== "attack"))));
          assert.ok(b.min.y > -0.3 && b.max.y < rig.height * 2.1, `${clip} ${k}: ${b.min.y}..${b.max.y}`);
        }
      }
    });
  }

  test("động tác đi nối vòng liền mạch, động tác ngã dừng ở tư thế cuối", () => {
    const { rig } = load("wolf");
    assert.deepEqual(samplePose(rig.clips.walk, 1, true), samplePose(rig.clips.walk, 0, true));
    assert.deepEqual(samplePose(rig.clips.death, 2, false), rig.clips.death.keys.at(-1));
  });

  test("bảng tư thế cho card hình: đủ hàng cho mọi động tác, không có số hỏng, khớp với tính bằng JS", () => {
    for (const name of ["wolf", "linh-3", "golem-v2"]) {
      const { rig } = load(name);
      const t = poseTable(rig);
      assert.equal(t.data.length, t.width * t.height * 4);
      assert.ok(t.data.every(Number.isFinite));
      assert.deepEqual([...t.rows.keys()].sort(), Object.keys(rig.clips).sort());
      // hàng đầu của động tác đi = tư thế lúc k = 0 (mỗi khớp ba điểm ảnh = ba hàng đầu ma trận)
      const row = t.rows.get("walk")!;
      const want = jointMatrices(rig, samplePose(rig.clips.walk, 0, true))[1].elements;
      const at = row.from * t.width * 4 + 12;
      [want[0], want[4], want[8], want[12]].forEach((v, i) => assert.ok(Math.abs(t.data[at + i] - v) < 1e-5));
    }
  });

  test("đàn nhân vật: một con hay chín chục con vẫn hai lệnh vẽ; không có con nào thì ẩn", () => {
    const { rig, g } = load("wolf");
    const scene = new THREE.Group();
    scene.userData = rig;
    scene.add(new THREE.Mesh(g));
    const set = new ActorSet(scene, 1.3, 96, false);
    const meshes = set.group.children as THREE.InstancedMesh[];
    assert.equal(meshes.length, 2);
    assert.equal(set.group.visible, false);
    // ba khung đầu vẽ 0 con để card hình dựng sẵn chương trình vẽ, rồi mới ẩn
    for (let k = 0; k < 4; k++) {
      set.begin();
      set.end();
      assert.equal(set.group.visible, k < 3, `khung ${k}`);
      for (const m of meshes) assert.equal(m.count, 0);
    }
    const anim = newAnim("walk");
    for (const n of [1, 90, 200]) {
      set.begin();
      for (let i = 0; i < n; i++) set.put(anim, i, 0, 0, 0, new THREE.Color());
      set.end();
      assert.ok(set.group.visible);
      for (const m of meshes) assert.equal(m.count, Math.min(96, n));
    }
    set.play(anim, "attack", true);
    set.advance(anim, 99);
    assert.equal(anim.clip, "attack");
    assert.ok(anim.k >= 1, "động tác một lần phải báo đã xong");
    set.begin();
    set.end();
    assert.equal(set.group.visible, false);
    set.dispose();
  });

  test("Lưới viền cho máy yếu: ít mặt hơn hẳn, vẫn phủ kín con vật, không trỏ ra ngoài lưới", () => {
    for (const name of ["wolf", "golem-da", "linh-3", "xa-thu", "golem-v2"]) {
      const { rig, g } = load(name);
      const m = readModel(g, rig.scale);
      const t = thinHull(m, rig.height * 0.075);
      const size = t.bone.length;
      assert.ok(t.index.count < m.index.count * 0.65 && t.index.count > 300, `${name}: ${t.index.count / 3} / ${m.index.count / 3}`);
      assert.ok(t.position.length === size * 3 && t.hull.length === size * 3);
      assert.ok(Array.from(t.index.array).every((i) => i < size));
      assert.ok([...t.position, ...t.hull].every(Number.isFinite));
      const [a, b] = [m.position, t.position].map((p) => new THREE.Box3().setFromArray(p));
      assert.ok(a.min.distanceTo(b.min) < rig.height * 0.12 && a.max.distanceTo(b.max) < rig.height * 0.12, name);
    }
  });
});
