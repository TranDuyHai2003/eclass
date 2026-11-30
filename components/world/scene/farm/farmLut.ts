/**
 * LUT 3D theo mùa của Làng Bến Mây — cùng miền / cùng công thức với LUT đảo nhà máy (factory/factoryLut.ts: log2 HDR trước tone map,
 * 32³ half-float, SceneAtmos tra một lần trong pass gộp sẵn): chỉnh tham số (gradeParam) + chỉnh chọn dải sắc (gradeBands) của mùa.
 * Mùa Xuân là mốc (dải sắc gần trung tính); Hè / Thu / Đông dịch sắc lá + hoa bằng dải → khung đổi mùa không cần nướng lại model.
 */
import * as THREE from "three";
import { LUT_HI, LUT_LO, LUT_N, gradeBands, gradeParam } from "../../factory/factoryLut";
import { SEASON_LOOK, type Season, type SeasonLook } from "@/lib/world/farm/farmSeasons";

type V3 = [number, number, number];

/** biến đổi màu đầy đủ của mùa (miền tuyến tính HDR) */
export function seasonGrade(c: V3, L: SeasonLook): V3 {
  return gradeBands(gradeParam(c, L.grade), L.bands);
}

const enc = (v: number) => (Math.log2(Math.max(v, 2 ** LUT_LO)) - LUT_LO) / (LUT_HI - LUT_LO);
const dec = (t: number) => 2 ** (LUT_LO + t * (LUT_HI - LUT_LO));

export function seasonLutData(L: SeasonLook, n = LUT_N): Float32Array {
  const out = new Float32Array(n * n * n * 4);
  for (let b = 0; b < n; b++)
    for (let g = 0; g < n; g++)
      for (let r = 0; r < n; r++) {
        const c = seasonGrade([dec(r / (n - 1)), dec(g / (n - 1)), dec(b / (n - 1))], L);
        const o = ((b * n + g) * n + r) * 4;
        out[o] = enc(c[0]);
        out[o + 1] = enc(c[1]);
        out[o + 2] = enc(c[2]);
        out[o + 3] = 1;
      }
  return out;
}

const cache = new Map<Season, THREE.Data3DTexture>();
export function seasonLut(s: Season): THREE.Data3DTexture {
  const hit = cache.get(s);
  if (hit) return hit;
  const f = seasonLutData(SEASON_LOOK[s]);
  const h = new Uint16Array(f.length);
  for (let i = 0; i < f.length; i++) h[i] = THREE.DataUtils.toHalfFloat(f[i]);
  const t = new THREE.Data3DTexture(h, LUT_N, LUT_N, LUT_N);
  t.format = THREE.RGBAFormat;
  t.type = THREE.HalfFloatType;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping;
  t.generateMipmaps = false;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  cache.set(s, t);
  return t;
}
