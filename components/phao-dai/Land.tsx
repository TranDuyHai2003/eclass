"use client";
/**
 * Đất và chân trời của một bản đồ (PLAN-do-hoa-moi mục 10): vùng chơi dùng ảnh mặt đất vẽ tay nhìn thẳng từ trên xuống,
 * ngoài vùng đó là ảnh cỏ lặp lại; phía xa là bức tranh núi trời uốn cong. Tất cả chỉ hai lệnh vẽ.
 */
import { useTexture } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { distanceToRoad, type MapDef } from "@/lib/phao-dai/map";
import { castleSpot, pondDistance } from "./decor";
import { GROUND, LAND_R, landBase, landHill } from "./terrain";
import { detailTexture, groundTexture } from "./textures";
import { CLOUD, CLOUD_GLSL, FIELD, LAND_GLSL, TURN, turnUniforms } from "./turn";

export const landArt = (id: string) => ["dat", "co", "troi"].map((k) => `/games/phao-dai/nen/${k}-${id}.webp`);

/** Ô cỏ lặp lại mỗi bấy nhiêu đơn vị */
const TILE = 7;

/** Tranh chân trời quấn trọn một vòng (6 lượt, soi gương xen kẽ nên không lộ mối nối): bán kính, số lượt, đường chân trời nằm ở mấy phần chiều cao tranh (từ dưới lên) */
const SKY_R = 62;
const SKY_TURNS = 6;
const HORIZON_AT = 0.36;

/** Lưới đất: dày ở gần, thưa dần ra xa. Đồi ghi riêng (aHill) vì chỉ dâng ở phía xa máy quay */
function landGeometry(map: MapDef, coarse: boolean) {
  const N = coarse ? 52 : 72;
  const g = new THREE.PlaneGeometry(2, 2, N, N).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  const hill = new Float32Array(p.count);
  const warp = (v: number) => Math.sign(v) * (Math.abs(v) * 0.35 + Math.abs(v) ** 3 * 0.65) * LAND_R;
  for (let i = 0; i < p.count; i++) {
    const x = warp(p.getX(i));
    const z = warp(p.getZ(i));
    hill[i] = landHill(map, x, z);
    // pháp tuyến tính theo lúc đồi dâng hết cỡ
    p.setXYZ(i, x, landBase(map, x, z) + hill[i], z);
  }
  // đất hoang: xa đường, bệ, lâu đài, sông thì vân đất hiện rõ; sát đường thì lặng để quái và bệ nổi lên
  const wild = new Float32Array(p.count);
  const castle = castleSpot(map);
  const rv = map.theme.river;
  for (let i = 0; i < p.count; i++) {
    const [x, z] = [p.getX(i), p.getZ(i)];
    let d = Math.min(distanceToRoad(map, { x, z }) - 1.1, Math.hypot(castle.x - x, castle.z - z) - 1.9, pondDistance(map, x, z));
    for (const q of map.pads) d = Math.min(d, Math.hypot(q.x - x, q.z - z) - 1.2);
    if (rv) d = Math.min(d, Math.abs(x - rv.x) - rv.width / 2 - 0.2);
    wild[i] = Math.min(1, Math.max(0, d / 0.9));
  }
  g.setAttribute("aWild", new THREE.BufferAttribute(wild, 1));
  g.computeVertexNormals();
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) - hill[i]);
  g.setAttribute("aHill", new THREE.BufferAttribute(hill, 1));
  return g;
}

/** Vân đất theo bản đồ: mảng sẫm, mảng nắng (nhân vào màu đất), ba màu đốm, độ dày đốm, đốm có phát sáng, độ rõ kẽ nứt dung nham */
const SOIL: Record<string, { lush: V3; sunny: V3; dots: [string, string, string]; many: number; shine: number; crack: number }> = {
  valley: { lush: [0.74, 0.9, 0.84], sunny: [1.24, 1.14, 0.8], dots: ["#fff6c8", "#ffffff", "#ffb3d1"], many: 0.4, shine: 0, crack: 0 },
  duel: { lush: [0.78, 0.9, 0.8], sunny: [1.2, 1.12, 0.84], dots: ["#fff0c0", "#ffffff", "#ffc07a"], many: 0.35, shine: 0, crack: 0 },
  mist: { lush: [0.66, 0.82, 1.02], sunny: [1.1, 1.28, 0.98], dots: ["#b7fff0", "#d9c8ff", "#8fe6ff"], many: 0.3, shine: 0.9, crack: 0 },
  lava: { lush: [0.6, 0.56, 0.68], sunny: [1.34, 1.14, 1.02], dots: ["#ff9a3c", "#ffcf6a", "#ff6a2a"], many: 0.16, shine: 1.5, crack: 1 },
};
type V3 = [number, number, number];

/** Màu trời phía trên mép tranh */
const ZENITH: Record<string, string> = { valley: "#5fa6da", duel: "#6f93d2", mist: "#a3b4d2", lava: "#6b4762" };

/** Sương mỏng ở chân núi */
const HAZE: Record<string, string> = { valley: "#e4f3f2", duel: "#ffe6cc", mist: "#eaf1fb", lava: "#e08a6a" };

/** `face` = hướng máy quay mà giữa một lượt tranh nằm ngay sau lưng cảnh (chỗ soi gương lệch sang bên) */
export function Land({ map, high, az, face = az }: { map: MapDef; high: boolean; az: number; face?: number }) {
  const [painted, grass, sky] = useTexture(landArt(map.id));
  const geo = useMemo(() => landGeometry(map, !high), [map, high]);
  const mat = useMemo(() => {
    const ground = groundTexture(map, !high, az, painted.image as CanvasImageSource);
    const tile = grass.clone();
    tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
    tile.colorSpace = THREE.SRGBColorSpace;
    tile.anisotropy = 4;
    const m = new THREE.MeshLambertMaterial();
    m.onBeforeCompile = (s) => {
      s.uniforms.uGround = { value: ground };
      s.uniforms.uTile = { value: tile };
      const soil = SOIL[map.id] ?? SOIL.valley;
      s.uniforms.uDetail = { value: detailTexture() };
      s.uniforms.uLush = { value: new THREE.Vector3(...soil.lush) };
      s.uniforms.uSunny = { value: new THREE.Vector3(...soil.sunny) };
      s.uniforms.uDots = { value: soil.dots.map((c) => new THREE.Color(c)) };
      s.uniforms.uSoil = { value: new THREE.Vector3(soil.many, soil.shine, soil.crack) };
      Object.assign(s.uniforms, turnUniforms());
      s.uniforms.uCloud = CLOUD;
      s.vertexShader = s.vertexShader
        .replace("#include <common>", `#include <common>\nvarying vec2 vLand;\nvarying float vWild;\nattribute float aHill;\nattribute float aWild;\n${LAND_GLSL}`)
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLand = position.xz;\nvWild = aWild;\ntransformed.y += aHill * landLift(vLand) - landDrop(vLand);");
      // đấu trường hai nhà: nửa sân mỗi bên ngả nhẹ theo màu phe
      // hai lớp cỏ khác cỡ, khác hướng trộn theo mảng: không còn thấy ô lặp; mảng nắng vàng xen mảng cỏ sẫm
      s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nuniform sampler2D uGround;\nuniform sampler2D uTile;\nuniform sampler2D uDetail;\nuniform vec3 uLush;\nuniform vec3 uSunny;\nuniform vec3 uDots[3];\nuniform vec3 uSoil;\nvarying vec2 vLand;\nvarying float vWild;\n${CLOUD_GLSL}`).replace(
        "#include <map_fragment>",
        `vec2 half_ = vec2(${(GROUND.width / 2).toFixed(4)}, ${(GROUND.depth / 2).toFixed(4)});
        float patch_ = sin(vLand.x * 0.31 + sin(vLand.y * 0.23) * 1.6) * sin(vLand.y * 0.37 + sin(vLand.x * 0.19) * 1.4);
        vec3 land = mix(texture2D(uTile, vLand / ${TILE.toFixed(1)}).rgb, texture2D(uTile, mat2(0.8, 0.6, -0.6, 0.8) * vLand / ${(TILE * 1.7).toFixed(1)}).rgb, smoothstep(-0.35, 0.35, patch_));
        land *= mix(vec3(0.86, 0.93, 0.95), vec3(1.1, 1.06, 0.94), smoothstep(-0.7, 0.7, patch_));
        vec2 gap = half_ - abs(vLand);
        float inside = smoothstep(0.1, 2.2, min(gap.x, gap.y) + patch_ * 0.5);
        land = mix(land, texture2D(uGround, vec2(vLand.x, -vLand.y) / (half_ * 2.0) + 0.5).rgb, inside);
        // mảng cỏ rậm xen mảng nắng, to nhỏ chồng nhau; rồi đốm hoa (đồng cỏ), bào tử sáng (sương mù) hay kẽ nứt rực lửa (dung nham)
        vec4 wide_ = texture2D(uDetail, vLand / 23.0);
        vec4 fine_ = texture2D(uDetail, mat2(0.8, 0.6, -0.6, 0.8) * vLand / 8.5);
        float tone_ = smoothstep(0.28, 0.72, wide_.g * 0.62 + fine_.g * 0.38);
        land *= mix(vec3(1.0), mix(uLush, uSunny, tone_), vWild);
        // nắng xiên từ trái trước: nửa gần nguồn sáng ấm, nửa kia ngả mát
        land *= mix(vec3(0.9, 0.95, 1.07), vec3(1.07, 1.02, 0.93), smoothstep(-15.0, 13.0, vLand.y - vLand.x));
        if (uSoil.x > 0.0) {
          vec4 dot_ = texture2D(uDetail, vLand / 6.4);
          float on_ = smoothstep(0.80, 0.90, dot_.b) * step(1.0 - uSoil.x, fract(dot_.a * 7.3)) * smoothstep(0.35, 0.6, fine_.g) * vWild;
          vec3 ink_ = dot_.a < 0.4 ? uDots[0] : dot_.a < 0.72 ? uDots[1] : uDots[2];
          land = mix(land, ink_, on_ * 0.85);
          totalEmissiveRadiance += ink_ * on_ * uSoil.y * (0.45 + 0.55 * sin(uCloud * 1.6 + dot_.a * 40.0));
        }
        if (uSoil.z > 0.0) {
          float zone_ = smoothstep(0.46, 0.66, wide_.g + (fine_.g - 0.5) * 0.35) * vWild;
          float heat_ = 0.62 + 0.38 * sin(uCloud * 1.1 - fine_.g * 9.0 + wide_.g * 5.0);
          land *= 1.0 - 0.45 * zone_ * (1.0 - smoothstep(0.06, 0.2, fine_.r));
          float core_ = zone_ * (1.0 - smoothstep(0.015, 0.06, fine_.r));
          totalEmissiveRadiance += (vec3(0.95, 0.24, 0.03) * core_ + vec3(0.25, 0.26, 0.06) * core_ * core_ * core_) * heat_ * 0.95 + vec3(0.24, 0.05, 0.01) * zone_ * (1.0 - smoothstep(0.0, 0.3, fine_.r)) * heat_;
        }
        ${map.core2 ? "land *= mix(vec3(0.88, 0.98, 1.14), vec3(1.14, 0.95, 0.88), smoothstep(-7.0, 7.0, vLand.x));" : ""}
        diffuseColor.rgb *= land * cloudShade(vLand);`,
      );
    };
    m.customProgramCacheKey = () => `phao-dai-land${map.core2 ? "-2" : ""}`;
    return m;
  }, [map, high, az, painted, grass]);
  // phía trên tranh kéo dài màu trời
  const dome = useMemo(() => {
    const img = sky.image as { width: number; height: number };
    const h = ((SKY_R * Math.PI * 2) / SKY_TURNS) * (img.height / img.width);
    const g = new THREE.CylinderGeometry(SKY_R, SKY_R, h * 2, 48, 2, true);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * SKY_TURNS, uv.getY(i) * 2);
    // gốc toạ độ = đường chân trời trong tranh
    return g.translate(0, h - h * HORIZON_AT, 0);
  }, [sky]);
  const skyMat = useMemo(() => {
    const t = sky.clone();
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.MirroredRepeatWrapping;
    const m = new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, fog: false, toneMapped: false });
    // trên đỉnh tranh: hoà vào một màu trời, không kéo hàng điểm ảnh cuối thành sọc dọc
    m.onBeforeCompile = (s) => {
      s.uniforms.uHaze = { value: new THREE.Color(HAZE[map.id] ?? HAZE.valley) };
      s.uniforms.uCloud = CLOUD;
      s.uniforms.uZenith = { value: new THREE.Color(ZENITH[map.id] ?? ZENITH.valley) };
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec3 uZenith;\nuniform vec3 uHaze;\nuniform float uCloud;").replace("#include <map_fragment>", `#include <map_fragment>
diffuseColor.rgb = mix(diffuseColor.rgb, uZenith, smoothstep(0.72, 1.0, vMapUv.y));
// dải sương mỏng vắt ngang chân núi, trôi chậm: tách hẳn lớp núi ra sau bìa rừng
float lie_ = vMapUv.y - ${HORIZON_AT.toFixed(3)} - 0.018 * sin(vMapUv.x * 9.0 + uCloud * 0.05) - 0.010 * sin(vMapUv.x * 23.0 - uCloud * 0.08);
diffuseColor.rgb = mix(diffuseColor.rgb, uHaze, 0.62 * exp(-pow(lie_ / (lie_ > 0.0 ? 0.075 : 0.2), 2.0)));`);
    };
    m.customProgramCacheKey = () => "phao-dai-sky";
    return m;
  }, [sky, map.id]);
  const back = useRef<THREE.Mesh>(null);
  // chân trời luôn ló ra ngay trên bìa rừng, dù máy quay cao hay thấp
  useFrame(({ camera, clock }) => {
    CLOUD.value = clock.elapsedTime;
    if (!back.current) return;
    const e = camera.position;
    const { x: sin, y: cos } = TURN.value;
    const run = -(e.x * sin + e.z * cos);
    const slope = (e.y - 1) / Math.max(1, FIELD.value.z - run);
    back.current.position.y = e.y - slope * (SKY_R - run) - 2.2;
  });
  useEffect(() => () => geo.dispose(), [geo]);
  useEffect(() => () => dome.dispose(), [dome]);
  useEffect(() => () => mat.dispose(), [mat]);
  useEffect(() => () => skyMat.dispose(), [skyMat]);
  // vẽ sau cùng trong nhóm vật đặc: chỗ đã bị tháp, cây che thì khỏi tô
  return (
    <group>
      <mesh geometry={geo} material={mat} renderOrder={1} receiveShadow={high} raycast={() => null} />
      <mesh ref={back} rotation={[0, face + Math.PI + Math.PI / SKY_TURNS, 0]} geometry={dome} material={skyMat} renderOrder={2} raycast={() => null} />
    </group>
  );
}
