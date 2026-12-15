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
import { GROUND, LAND_R, landHeight, rimOf, toView } from "./terrain";
import { groundTexture } from "./textures";

const art = (id: string) => ["dat", "co", "troi"].map((k) => `/games/phao-dai/nen/${k}-${id}.webp`);

/** Ô cỏ lặp lại mỗi bấy nhiêu đơn vị */
const TILE = 7;

/** Tranh chân trời: bán kính, góc quấn, đường chân trời nằm ở mấy phần chiều cao tranh (từ dưới lên) */
const SKY_R = 62;
const SKY_ARC = 2.4;
const HORIZON_AT = 0.36;

/** Lưới đất: dày ở gần, thưa dần ra xa */
function landGeometry(map: MapDef, az: number) {
  const N = 72;
  const g = new THREE.PlaneGeometry(2, 2, N, N).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  const warp = (v: number) => Math.sign(v) * (Math.abs(v) * 0.35 + Math.abs(v) ** 3 * 0.65) * LAND_R;
  for (let i = 0; i < p.count; i++) {
    const x = warp(p.getX(i));
    const z = warp(p.getZ(i));
    const y = landHeight(map, az, x, z);
    p.setXYZ(i, x, y, z);
    // đồi cao hơi ngả lam cho tách lớp
    const k = Math.min(1, y / 9);
    col.set([1 - 0.22 * k, 1 - 0.08 * k, 1 + 0.06 * k], i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

export function Land({ map, high, az }: { map: MapDef; high: boolean; az: number }) {
  const [painted, grass, sky] = useTexture(art(map.id));
  const geo = useMemo(() => landGeometry(map, az), [map, az]);
  const mat = useMemo(() => {
    const ground = groundTexture(map, !high, az, painted.image as CanvasImageSource);
    const tile = grass.clone();
    tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
    tile.colorSpace = THREE.SRGBColorSpace;
    tile.anisotropy = 4;
    const m = new THREE.MeshLambertMaterial({ vertexColors: true });
    m.onBeforeCompile = (s) => {
      s.uniforms.uGround = { value: ground };
      s.uniforms.uTile = { value: tile };
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vLand;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvLand = position.xz;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D uGround;\nuniform sampler2D uTile;\nvarying vec2 vLand;").replace(
        "#include <map_fragment>",
        `vec2 half_ = vec2(${(GROUND.width / 2).toFixed(4)}, ${(GROUND.depth / 2).toFixed(4)});
        vec3 land = texture2D(uTile, vLand / ${TILE.toFixed(1)}).rgb;
        vec2 gap = half_ - abs(vLand);
        float inside = smoothstep(0.1, 1.5, min(gap.x, gap.y));
        land = mix(land, texture2D(uGround, vec2(vLand.x, -vLand.y) / (half_ * 2.0) + 0.5).rgb, inside);
        diffuseColor.rgb *= land;`,
      );
    };
    m.customProgramCacheKey = () => "phao-dai-land";
    return m;
  }, [map, high, az, painted, grass]);
  // tranh chân trời: hai bản soi gương đặt cạnh nhau, phía trên kéo dài màu trời
  const dome = useMemo(() => {
    const img = sky.image as { width: number; height: number };
    const h = ((SKY_R * SKY_ARC) / 2) * (img.height / img.width);
    const g = new THREE.CylinderGeometry(SKY_R, SKY_R, h * 2, 24, 2, true, az + Math.PI - SKY_ARC / 2, SKY_ARC);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2 + 0.5, uv.getY(i) * 2);
    // gốc toạ độ = đường chân trời trong tranh
    return g.translate(0, h - h * HORIZON_AT, 0);
  }, [sky, az]);
  const skyMat = useMemo(() => {
    const t = sky.clone();
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.MirroredRepeatWrapping;
    return new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, fog: false, toneMapped: false });
  }, [sky]);
  const back = useRef<THREE.Mesh>(null);
  // chân trời luôn ló ra ngay trên bìa rừng, dù máy quay cao hay thấp
  useFrame(({ camera }) => {
    if (!back.current) return;
    const e = camera.position;
    const run = toView(az, e.x, e.z).far;
    const slope = (e.y - 1) / Math.max(1, rimOf(az) - run);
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
      <mesh ref={back} geometry={dome} material={skyMat} renderOrder={2} raycast={() => null} />
    </group>
  );
}
