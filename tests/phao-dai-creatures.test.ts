/** Quái dựng bằng Blender (scripts/phao-dai-quai.py) và phần nội suy tư thế (PLAN-do-hoa-moi mục 8) */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { jointMatrices, poseGeometry, readModel, samplePose, type Rig } from "@/components/phao-dai/creatures";
import { smoothNormals } from "@/components/phao-dai/outline";

function load(name: string) {
  const b = fs.readFileSync(path.join(process.cwd(), `public/games/phao-dai/chars/${name}.glb`));
  const n = b.readUInt32LE(12);
  const json = JSON.parse(b.toString("utf8", 20, 20 + n));
  const bin = b.subarray(28 + n);
  const acc = json.accessors.map((a: { bufferView: number; count: number; componentType: number; type: string; normalized?: boolean }) => {
    const v = json.bufferViews[a.bufferView];
    const T = { 5120: Int8Array, 5122: Int16Array, 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[a.componentType as 5120]!;
    const raw = Uint8Array.from(bin.subarray(v.byteOffset, v.byteOffset + v.byteLength));
    return new THREE.BufferAttribute(new T(raw.buffer), { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type]!, a.normalized);
  });
  const g = new THREE.BufferGeometry();
  const p = json.meshes[0].primitives[0];
  g.setAttribute("position", acc[p.attributes.POSITION]);
  g.setAttribute("_nrm", acc[p.attributes._NRM]);
  g.setAttribute("color", acc[p.attributes.COLOR_0]);
  g.setAttribute("_bone", acc[p.attributes._BONE]);
  g.setIndex(acc[p.indices]);
  return { size: b.length, rig: json.scenes[0].extras as Rig, g };
}

const box = (g: THREE.BufferGeometry) => new THREE.Box3().setFromBufferAttribute(g.attributes.position as THREE.BufferAttribute);

describe("Pháo Đài Pha Lê: quái dựng riêng", () => {
  for (const [name, maxTris, joints] of [["wolf", 2200, ["head", "jaw", "tail2", "fl.l", "bl.r"]], ["golem-da", 3600, ["head", "fist.l", "leg.r"]], ["bat", 1800, ["wing.l", "tip.r"]]] as const) {
    test(`${name}: gọn, khớp đúng thứ tự, tư thế hợp lệ, không chui đất`, () => {
      const { size, rig, g } = load(name);
      assert.ok(size < 260_000, `${size} byte`);
      assert.ok(g.index!.count / 3 <= maxTris, `${g.index!.count / 3} tam giác`);
      for (const j of joints) assert.ok(rig.joints.some((x) => x.name === j), `thiếu khớp ${j}`);
      rig.joints.forEach((j, i) => assert.ok(j.parent < i));
      const m = readModel(g, rig.scale);
      assert.ok(m.bone.every((b) => b < rig.joints.length));
      for (const clip of ["walk", "death"]) {
        for (let k = 0; k <= 8; k++) {
          const b = box(poseGeometry(m, jointMatrices(rig, samplePose(rig.clips[clip], k / 8, clip === "walk"))));
          assert.ok(b.min.y > -0.3 && b.max.y < rig.height * 1.7, `${clip} ${k}: ${b.min.y}..${b.max.y}`);
        }
      }
    });
  }

  test("động tác đi nối vòng liền mạch, động tác ngã dừng ở tư thế cuối", () => {
    const { rig } = load("wolf");
    assert.deepEqual(samplePose(rig.clips.walk, 1, true), samplePose(rig.clips.walk, 0, true));
    assert.deepEqual(samplePose(rig.clips.death, 2, false), rig.clips.death.keys.at(-1));
  });

  test("tư thế 0 giữ nguyên hình gốc; lưới có nhóm vật liệu (thiếu nhóm thì InstancedMesh không vẽ) và viền tính sẵn", () => {
    const { rig, g } = load("bat");
    const m = readModel(g, rig.scale);
    const still = poseGeometry(m, jointMatrices(rig, rig.joints.map(() => [0, 0, 0, 0, 0, 0])));
    const p = still.attributes.position.array;
    for (let i = 0; i < p.length; i += 97) assert.ok(Math.abs(p[i] - m.position[i]) < 1e-4);
    assert.equal(still.groups.length, 1);
    assert.equal(still.groups[0].count, g.index!.count);
    assert.equal(smoothNormals(still).attributes.position, still.attributes.position);
  });
});
