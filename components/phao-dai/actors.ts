/**
 * Nhân vật cử động vẽ theo đàn (GĐ 6a, PLAN-do-hoa-moi mục 9): mỗi mô hình một InstancedMesh + một lưới viền, dù có bao nhiêu con.
 * Mọi tư thế được tính sẵn một lần thành ma trận khớp, cất trong một texture số thực; card hình tự đọc và pha hai tư thế cho từng con.
 * Máy yếu nhẹ hẳn: không còn khung xương chạy bằng JS, không còn một lệnh vẽ cho mỗi khung hình.
 */
import * as THREE from "three";
import { glowMaterial, jointMatrices, type Model, readModel, samplePose, thinHull, type Rig } from "./creatures";

/** Trạng thái động tác của một con */
export interface Anim {
  clip: string;
  /** 0…1 trong động tác (động tác lặp thì quay vòng, động tác một lần thì dừng ở 1) */
  k: number;
  /** Hàng tư thế trước lúc đổi động tác, và phần đã chuyển xong (0…1) */
  from: number;
  blend: number;
}
export const newAnim = (clip: string, k = 0): Anim => ({ clip, k, from: -1, blend: 1 });

/** Động tác chạy một lần rồi dừng; còn lại là lặp */
const ONCE = new Set(["attack", "death"]);
/** Máy yếu: lưới viền chập các điểm gần nhau hơn chừng này phần chiều cao nhân vật (viền chỉ ló ra ở mép). Thân giữ nguyên: gộp là hỏng mặt */
const THIN_HULL = 0.075;
/** Đối kháng có tới 48 con một lúc: viền máy yếu chập thô hơn */
const THIN_TEAM = 0.1;
/** Giây chuyển từ động tác này sang động tác khác */
const BLEND_SEC = 0.13;

interface Row {
  from: number;
  n: number;
  sec: number;
  once: boolean;
}

/** Bảng tư thế: mỗi hàng một tư thế, mỗi khớp ba điểm ảnh (ba hàng đầu của ma trận) */
export function poseTable(rig: Rig) {
  const rows = new Map<string, Row>();
  const data: number[] = [];
  let at = 0;
  for (const [name, clip] of Object.entries(rig.clips)) {
    const once = ONCE.has(name);
    const n = Math.max(8, Math.min(28, Math.ceil(clip.sec * 14)));
    rows.set(name, { from: at, n, sec: clip.sec, once });
    for (let f = 0; f < n; f++)
      for (const { elements: e } of jointMatrices(rig, samplePose(clip, once ? f / (n - 1) : f / n, !once)))
        data.push(e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]);
    at += n;
  }
  return { rows, data: new Float32Array(data), width: rig.joints.length * 3, height: at };
}

const POSE_HEAD = `#include <common>
uniform highp sampler2D uPose;
attribute float aBone;
attribute vec4 aFrame;
mat4 actorPose() {
  int b = int(aBone + 0.5) * 3;
  int f0 = int(aFrame.x + 0.5);
  int f1 = int(aFrame.y + 0.5);
  vec4 r0 = mix(texelFetch(uPose, ivec2(b, f0), 0), texelFetch(uPose, ivec2(b, f1), 0), aFrame.z);
  vec4 r1 = mix(texelFetch(uPose, ivec2(b + 1, f0), 0), texelFetch(uPose, ivec2(b + 1, f1), 0), aFrame.z);
  vec4 r2 = mix(texelFetch(uPose, ivec2(b + 2, f0), 0), texelFetch(uPose, ivec2(b + 2, f1), 0), aFrame.z);
  return transpose(mat4(r0, r1, r2, vec4(0.0, 0.0, 0.0, 1.0)));
}`;

/** Tinh Anh "Tách Bầy": thân chia ba dải màu theo chiều ngang, đúng ba con sẽ tách ra */
const TRI = `#include <color_fragment>
if (vTri.y > 0.0) {
  vec3 band = mix(mix(vec3(1.0, 0.16, 0.36), vec3(1.0, 0.62, 0.05), smoothstep(-1.12, -0.88, vTri.x)), vec3(0.05, 0.62, 1.0), smoothstep(0.88, 1.12, vTri.x));
  diffuseColor.rgb = mix(diffuseColor.rgb, band * (0.3 + 1.5 * dot(diffuseColor.rgb, vec3(0.35, 0.5, 0.15))), 0.82 * vColor.a);
}`;

/** Nhân vật phủ tranh: màu lấy từ tranh thay cho màu đỉnh, vẫn nhân với màu riêng từng con (trúng đòn, đóng băng, phe) */
function painted<M extends THREE.Material>(m: M, map: THREE.Texture): M {
  const before = m.onBeforeCompile;
  const key = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r);
    s.uniforms.uArt = { value: map };
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 aArt;\nvarying vec3 vArt;\nvarying vec3 vTint;")
      .replace("#include <color_vertex>", "#include <color_vertex>\nvArt = aArt;\nvTint = vec3(1.0);\n#ifdef USE_INSTANCING_COLOR\nvTint = instanceColor.rgb;\n#endif");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D uArt;\nvarying vec3 vArt;\nvarying vec3 vTint;")
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, texture2D(uArt, vArt.xy, -0.6).rgb * vTint, vArt.z);")
      // tranh đã vẽ sẵn bóng: tự sáng thêm một phần để không bị tối hai lần
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.4;");
  };
  m.customProgramCacheKey = () => `${key}-tranh`;
  return m;
}

/** Lưới viền của nhân vật phủ tranh lùi ra sau một chút: nét bên trong đã có ở tranh, viền chỉ ló ra ở mép ngoài (không lấp các lọn tóc) */
function behind<M extends THREE.Material>(m: M): M {
  const before = m.onBeforeCompile;
  const key = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r);
    s.vertexShader = s.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\nvec4 back = projectionMatrix * (mvPosition - vec4(0.0, 0.0, 0.14, 0.0));\ngl_Position.z = back.z / back.w * gl_Position.w;");
  };
  m.customProgramCacheKey = () => `${key}-sau`;
  return m;
}

/** Gắn bước "đặt đỉnh theo khớp" vào một vật liệu có sẵn; `hull` > 0: lưới viền, phồng ra theo pháp tuyến; `tri` = có dải ba màu */
function posed<M extends THREE.Material>(m: M, pose: THREE.DataTexture, key: string, hull = 0, tri = false): M {
  const before = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r);
    s.uniforms.uPose = { value: pose };
    s.uniforms.uHull = { value: hull };
    s.vertexShader = s.vertexShader
      .replace("#include <common>", hull ? `${POSE_HEAD}\nuniform float uHull;` : POSE_HEAD)
      .replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\n objectNormal = mat3(actorPose()) * objectNormal;")
      .replace("#include <begin_vertex>", tri ? "vec3 transformed = (actorPose() * vec4(position, 1.0)).xyz;\n vTri = vec2(position.x * aFrame.w, aFrame.w);" : hull ? "vec3 transformed = (actorPose() * vec4(position + normal * uHull, 1.0)).xyz;" : "vec3 transformed = (actorPose() * vec4(position, 1.0)).xyz;");
    if (!tri) return;
    s.vertexShader = s.vertexShader.replace("uniform highp sampler2D uPose;", "uniform highp sampler2D uPose;\nvarying vec2 vTri;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vTri;").replace("#include <color_fragment>", TRI);
  };
  m.customProgramCacheKey = () => `phao-dai-actor-${key}`;
  return m;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _e = new THREE.Euler(0, 0, 0, "YXZ");

/** Đỉnh đầu: chỗ cao nhất gần trục giữa của khớp đầu (không có thì mũ nấm, thân) */
function crownSpot(rig: Rig, m: Model) {
  const at = (n: string) => rig.joints.findIndex((j) => j.name === n);
  const bone = [at("head"), at("cap"), at("body"), 0].find((i) => i >= 0)!;
  const near = rig.height * 0.1;
  let y = -1;
  let z = 0;
  for (let i = 0; i < m.bone.length; i++)
    if (m.bone[i] === bone && Math.abs(m.position[i * 3]) < near && m.position[i * 3 + 1] > y) [y, z] = [m.position[i * 3 + 1], m.position[i * 3 + 2]];
  return { bone, y, z };
}

/** Một đàn cùng mô hình. Mỗi khung hình: begin() → put() từng con → end() */
export class ActorSet {
  readonly group = new THREE.Group();
  private readonly mesh: THREE.InstancedMesh;
  private readonly hull: THREE.InstancedMesh;
  private readonly frame: THREE.InstancedBufferAttribute;
  private readonly pose: THREE.DataTexture;
  private readonly rows: Map<string, Row>;
  /** Tỉ lệ để mô hình cao đúng `height` */
  private readonly unit: number;
  /** Bảng tư thế gốc và chỗ đội vương miện trên khớp đầu (để vật gắn theo đầu nhấp nhô cùng) */
  private readonly table: Float32Array;
  private readonly width: number;
  private readonly top: { bone: number; y: number; z: number };
  /** 1 / nửa bề rộng dải màu giữa (Tách Bầy) */
  private readonly band: number;
  private n = 0;

  constructor(scene: THREE.Object3D, height: number, private readonly cap: number, high: boolean, outline = 0.022, /** Viền có màu riêng từng con (hai phe đối kháng), đưa vào ở put() */ private readonly teams = false) {
    const rig = scene.userData as Rig;
    let src: THREE.BufferGeometry | null = null;
    let map: THREE.Texture | null = null;
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) [src, map] = [m.geometry, (m.material as THREE.MeshStandardMaterial).map ?? null];
    });
    if (!src || !rig.clips) throw new Error("Mô hình nhân vật thiếu lưới hoặc động tác");
    const model = readModel(src, rig.scale);
    const edge = high ? model : thinHull(model, rig.height * (teams ? THIN_TEAM : THIN_HULL));
    const t = poseTable(rig);
    this.rows = t.rows;
    this.unit = height / rig.height;
    this.pose = new THREE.DataTexture(t.data, t.width, t.height, THREE.RGBAFormat, THREE.FloatType);
    this.pose.needsUpdate = true;
    this.table = t.data;
    this.width = t.width;
    this.band = 1 / (rig.height * 0.13);
    this.top = crownSpot(rig, model);

    this.frame = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    this.frame.setUsage(THREE.DynamicDrawUsage);
    const make = (m: Pick<Model, "index" | "position" | "bone">, normal: Float32Array) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(m.position, 3));
      g.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
      g.setAttribute("aBone", new THREE.BufferAttribute(m.bone, 1));
      g.setAttribute("aFrame", this.frame);
      g.setIndex(m.index);
      return g;
    };
    const body = make(model, model.normal);
    body.setAttribute("color", model.color);
    const skin = posed(glowMaterial(high).clone(), this.pose, high ? "std" : "lam", 0, true);
    if (map && model.art) {
      body.setAttribute("aArt", new THREE.BufferAttribute(model.art, 3));
      (map as THREE.Texture).anisotropy = high ? 8 : 2;
    }
    this.mesh = new THREE.InstancedMesh(body, map && model.art ? painted(skin, map) : skin, cap);
    this.mesh.setColorAt(0, new THREE.Color());
    this.mesh.castShadow = high;
    if (high) this.mesh.customDepthMaterial = posed(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), this.pose, "depth");
    const art = !!map && !!model.art;
    const ink = posed(new THREE.MeshBasicMaterial({ color: teams ? "#ffffff" : "#2b1a38", side: THREE.BackSide, toneMapped: false }), this.pose, "hull", (art ? outline * 0.85 : outline) / this.unit);
    this.hull = new THREE.InstancedMesh(make(edge, edge.hull), art ? behind(ink) : ink, cap);
    this.hull.instanceMatrix = this.mesh.instanceMatrix;
    if (teams) this.hull.setColorAt(0, new THREE.Color());
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.mesh, this.hull);
    for (const m of [this.mesh, this.hull]) {
      m.frustumCulled = false;
      m.raycast = () => {};
    }
    this.group.visible = false;
  }

  has(clip: string) {
    return this.rows.has(clip);
  }

  sec(clip: string) {
    return this.rows.get(clip)?.sec ?? 1;
  }

  private at(a: Anim): [number, number, number] {
    const r = this.rows.get(a.clip) ?? this.rows.values().next().value!;
    const x = r.once ? Math.min(1, Math.max(0, a.k)) * (r.n - 1) : (((a.k % 1) + 1) % 1) * r.n;
    const i = Math.min(r.n - 1, Math.floor(x));
    return [r.from + i, r.from + (r.once ? Math.min(r.n - 1, i + 1) : (i + 1) % r.n), x - i];
  }

  /** Đổi động tác (mềm); `restart` = chạy lại từ đầu dù đang ở đúng động tác đó */
  play(a: Anim, clip: string, restart = false) {
    if ((a.clip === clip && !restart) || !this.rows.has(clip)) return;
    const [i, j, k] = this.at(a);
    a.from = k < 0.5 ? i : j;
    a.blend = 0;
    a.clip = clip;
    a.k = 0;
  }

  /** Chạy động tác thêm `dt` giây */
  advance(a: Anim, dt: number, rate = 1) {
    a.k += (dt * rate) / this.sec(a.clip);
    if (a.blend < 1) a.blend = Math.min(1, a.blend + dt / BLEND_SEC);
  }

  begin() {
    this.n = 0;
  }

  /** Chỗ trên đỉnh đầu ở tư thế hiện tại (toạ độ thế giới) */
  crown(a: Anim, x: number, y: number, z: number, yaw: number, scale: number, out: THREE.Vector3) {
    const [r0, r1, k] = this.at(a);
    const row = (k < 0.5 ? r0 : r1) * this.width * 4 + this.top.bone * 12;
    const d = this.table;
    const s = this.unit * scale;
    const of = (c: number) => (d[row + c + 1] * this.top.y + d[row + c + 2] * this.top.z + d[row + c + 3]) * s;
    const [px, py, pz] = [of(0), of(4), of(8)];
    return out.set(x + px * Math.cos(yaw) + pz * Math.sin(yaw), y + py, z - px * Math.sin(yaw) + pz * Math.cos(yaw));
  }

  /** `squash` > 0: bẹp xuống, phình ra (lúc trúng đòn); `pitch` > 0: chúi tới trước; `tri` = thân ba màu; `edge` = màu viền theo phe */
  put(a: Anim, x: number, y: number, z: number, yaw: number, color: THREE.Color, scale = 1, squash = 0, pitch = 0, roll = 0, tri = false, edge?: THREE.Color) {
    if (this.n >= this.cap) return;
    const i = this.n++;
    const s = this.unit * scale;
    this.mesh.setMatrixAt(i, _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(pitch, yaw, roll)), _s.set(s * (1 + squash * 0.1), s * (1 - squash * 0.14), s * (1 + squash * 0.1))));
    this.mesh.setColorAt(i, color);
    if (edge && this.teams) this.hull.setColorAt(i, edge);
    const [r0, r1, k] = this.at(a);
    if (a.blend < 1 && a.from >= 0) this.frame.setXYZW(i, a.from, k < 0.5 ? r0 : r1, a.blend, tri ? this.band : 0);
    else this.frame.setXYZW(i, r0, r1, k, tri ? this.band : 0);
  }

  end() {
    this.group.visible = this.n > 0;
    if (!this.n) return;
    this.mesh.count = this.n;
    this.hull.count = this.n;
    for (const [b, size] of [[this.mesh.instanceMatrix, 16], [this.mesh.instanceColor!, 3], [this.frame, 4]] as const) {
      b.clearUpdateRanges();
      b.addUpdateRange(0, this.n * size);
      b.needsUpdate = true;
    }
    if (this.teams) this.hull.instanceColor!.needsUpdate = true;
  }

  dispose() {
    this.group.removeFromParent();
    this.pose.dispose();
    for (const m of [this.mesh, this.hull]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
      m.dispose();
    }
    (this.mesh.customDepthMaterial as THREE.Material | undefined)?.dispose();
  }
}
