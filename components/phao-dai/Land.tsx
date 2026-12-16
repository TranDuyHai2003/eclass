"use client";
/**
 * Đất và chân trời của một bản đồ (PLAN-do-hoa-moi mục 10): vùng chơi dùng ảnh mặt đất vẽ tay nhìn thẳng từ trên xuống,
 * ngoài vùng đó là ảnh cỏ lặp lại; phía xa là bức tranh núi trời uốn cong. Tất cả chỉ hai lệnh vẽ.
 */
import { useTexture } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { MapDef } from "@/lib/phao-dai/map";
import { GROUND, LAND_R, landBase, landHill } from "./terrain";
import { groundTexture } from "./textures";
import { CLOUD, CLOUD_GLSL, FIELD, LAND_GLSL, TURN, turnUniforms } from "./turn";

export const landArt = (id: string) => ["dat", "co", "troi"].map((k) => `/games/phao-dai/nen/${k}-${id}.webp`);

/** Ô cỏ lặp lại mỗi bấy nhiêu đơn vị */
const TILE = 7;

/** Tranh chân trời quấn trọn một vòng (6 lượt, soi gương xen kẽ nên không lộ mối nối): bán kính, số lượt, đường chân trời nằm ở mấy phần chiều cao tranh (từ dưới lên) */
const SKY_R = 62;
const SKY_TURNS = 6;
const HORIZON_AT = 0.36;

/** Lưới đất: dày ở gần, thưa dần ra xa. Đồi ghi riêng (aHill) vì chỉ dâng ở phía xa máy quay */
function landGeometry(map: MapDef) {
  const N = 72;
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
  g.computeVertexNormals();
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) - hill[i]);
  g.setAttribute("aHill", new THREE.BufferAttribute(hill, 1));
  return g;
}

/** Màu trời phía trên mép tranh */
const ZENITH: Record<string, string> = { valley: "#5fa6da", duel: "#6f93d2", mist: "#a3b4d2", lava: "#6b4762" };

/** `face` = hướng máy quay mà giữa một lượt tranh nằm ngay sau lưng cảnh (chỗ soi gương lệch sang bên) */
export function Land({ map, high, az, face = az }: { map: MapDef; high: boolean; az: number; face?: number }) {
  const [painted, grass, sky] = useTexture(landArt(map.id));
  const geo = useMemo(() => landGeometry(map), [map]);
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
      Object.assign(s.uniforms, turnUniforms());
      s.uniforms.uCloud = CLOUD;
      s.vertexShader = s.vertexShader
        .replace("#include <common>", `#include <common>\nvarying vec2 vLand;\nattribute float aHill;\n${LAND_GLSL}`)
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLand = position.xz;\ntransformed.y += aHill * landLift(vLand) - landDrop(vLand);");
      // đấu trường hai nhà: nửa sân mỗi bên ngả nhẹ theo màu phe
      // hai lớp cỏ khác cỡ, khác hướng trộn theo mảng: không còn thấy ô lặp; mảng nắng vàng xen mảng cỏ sẫm
      s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nuniform sampler2D uGround;\nuniform sampler2D uTile;\nvarying vec2 vLand;\n${CLOUD_GLSL}`).replace(
        "#include <map_fragment>",
        `vec2 half_ = vec2(${(GROUND.width / 2).toFixed(4)}, ${(GROUND.depth / 2).toFixed(4)});
        float patch_ = sin(vLand.x * 0.31 + sin(vLand.y * 0.23) * 1.6) * sin(vLand.y * 0.37 + sin(vLand.x * 0.19) * 1.4);
        vec3 land = mix(texture2D(uTile, vLand / ${TILE.toFixed(1)}).rgb, texture2D(uTile, mat2(0.8, 0.6, -0.6, 0.8) * vLand / ${(TILE * 1.7).toFixed(1)}).rgb, smoothstep(-0.35, 0.35, patch_));
        land *= mix(vec3(0.86, 0.93, 0.95), vec3(1.1, 1.06, 0.94), smoothstep(-0.7, 0.7, patch_));
        vec2 gap = half_ - abs(vLand);
        float inside = smoothstep(0.1, 2.2, min(gap.x, gap.y) + patch_ * 0.5);
        land = mix(land, texture2D(uGround, vec2(vLand.x, -vLand.y) / (half_ * 2.0) + 0.5).rgb, inside);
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
      s.uniforms.uZenith = { value: new THREE.Color(ZENITH[map.id] ?? ZENITH.valley) };
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec3 uZenith;").replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, uZenith, smoothstep(0.72, 1.0, vMapUv.y));");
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
