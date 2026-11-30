"use client";
/**
 * Texture CHI TIẾT vẽ tay cho bộ model Làng Bến Mây (art bible "Painted textures, not flat color alone"): 12 ảnh xám vẽ tay
 * (Codex sinh, trung bình 0,5 = không đổi màu) gói vào BA texture RGBA 512² lúc chạy → mỗi kênh một loại bề mặt:
 *   A = (gỗ, ngói, vữa / giấy, đá rêu)    B = (đất ruộng, vỏ cây, lá / tán, rơm / tre / dây)
 *   C = (tôn / đồng đinh tán, ngói vảy, vải, ván ghép đinh) — Nhà Vá Gió v2 + ống khói đồng các nhà chắp vá
 * Loại bề mặt của từng mặt nướng sẵn trong model (scripts/farm-kit.py: TEXCOORD_0.x = (loại + 0,5) / 16 → thuộc tính aKind).
 * Chiếu ba mặt theo toạ độ THẾ GIỚI (model gộp không cần UV), nhân lên màu bảng × AO nướng; sáng → ấm nhẹ, tối → lạnh nhẹ.
 * Ảnh gỗ / đá / vữa dùng lại bộ chung (fx/tex/paint, đã trên CDN); 5 ảnh riêng của làng ở farm/tex/ (scripts/world-paint-detail.py).
 */
import * as THREE from "three";
import { worldAsset } from "@/lib/world/avatars";

/** loại bề mặt (trùng bảng PAINT_KIND trong scripts/farm-kit.py) */
export const DETAIL_KINDS = ["none", "wood", "rooftile", "plaster", "rock", "soil", "bark", "leaf", "thatch", "panel", "shingle", "cloth", "plank"] as const;
const SRC: Record<string, string> = {
  wood: "fx/tex/paint/wood.webp",
  rooftile: "farm/tex/rooftile.webp",
  plaster: "fx/tex/paint/plaster.webp",
  rock: "fx/tex/paint/rock.webp",
  soil: "farm/tex/soil.webp",
  bark: "farm/tex/bark.webp",
  leaf: "farm/tex/leaf.webp",
  thatch: "farm/tex/thatch.webp",
  panel: "fx/tex/paint/panel.webp",
  shingle: "fx/tex/paint/tile.webp",
  cloth: "fx/tex/paint/cloth.webp",
  plank: "farm/tex/plank.webp",
};
/** lặp / m và biên độ theo loại (chỉ số = loại) */
export const DETAIL_SCALE = [1, 1 / 1.3, 1 / 1.7, 1 / 3.0, 1 / 2.6, 1 / 1.4, 1 / 1.5, 1 / 1.3, 1 / 1.2, 1 / 1.35, 1 / 1.5, 1 / 0.9, 1 / 1.2];
export const DETAIL_AMP = [0, 0.3, 0.26, 0.16, 0.3, 0.3, 0.3, 0.26, 0.28, 0.26, 0.26, 0.16, 0.32];

const N = 512;
let packed: { a: THREE.DataTexture; b: THREE.DataTexture; c: THREE.DataTexture; ready: Promise<void> } | null = null;

function blank(): THREE.DataTexture {
  const d = new Uint8Array(N * N * 4).fill(128);
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

function loadGray(url: string): Promise<Uint8ClampedArray | null> {
  return new Promise((res) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = c.height = N;
        const g = c.getContext("2d", { willReadFrequently: true })!;
        g.drawImage(img, 0, 0, N, N);
        res(g.getImageData(0, 0, N, N).data);
      } catch {
        res(null);
      }
    };
    img.onerror = () => res(null);
    img.src = url;
  });
}

/** hai texture chi tiết (dùng ngay — ảnh xám trung tính 0,5 cho tới khi nạp xong rồi tự cập nhật) */
export function farmDetail() {
  if (packed) return packed;
  const a = blank();
  const b = blank();
  const c = blank();
  const kinds = DETAIL_KINDS.slice(1);
  // ảnh riêng của làng chưa có trên CDN → tạm dùng ảnh chung gần nghĩa nhất (vẫn hơn màu phẳng)
  const FALLBACK: Record<string, string> = { rooftile: "fx/tex/paint/tile.webp", soil: "fx/tex/paint/rock.webp", bark: "fx/tex/paint/wood.webp", leaf: "fx/tex/paint/cloth.webp", thatch: "fx/tex/paint/wood.webp", plank: "fx/tex/paint/wood.webp" };
  const load = async (k: string) => (await loadGray(worldAsset(SRC[k]))) ?? (FALLBACK[k] ? await loadGray(worldAsset(FALLBACK[k])) : null);
  const ready = Promise.all(kinds.map((k) => load(k))).then((imgs) => {
    imgs.forEach((px, i) => {
      if (!px) return;
      const tex = i < 4 ? a : i < 8 ? b : c;
      const ch = i % 4;
      const d = tex.image.data as Uint8Array;
      for (let p = 0; p < N * N; p++) d[p * 4 + ch] = px[p * 4];
      tex.needsUpdate = true;
    });
  });
  packed = { a, b, c, ready };
  return packed;
}

/** GLSL (fragment): `float farmDetailK(vec3 wpos, vec3 wnrm, float kind)` → hệ số nhân màu quanh 1 (0 loại = 1) */
export const DETAIL_GLSL = /* glsl */ `
uniform sampler2D uDetA; uniform sampler2D uDetB; uniform sampler2D uDetC; uniform float uDetScale[13]; uniform float uDetAmp[13]; uniform float uDetCheap;
float farmDetailK(vec3 wp, vec3 wn, float kind) {
  int k = int(kind + 0.5);
  float sc = uDetScale[k];
  vec3 p = wp * sc;
  vec2 u1 = p.zy, u2 = p.xz, u3 = p.xy;
  // đạo hàm tính NGOÀI nhánh (lấy mẫu trong nhánh không đồng nhất thì không có đạo hàm ngầm hợp lệ)
  vec2 a1 = dFdx(u1), b1 = dFdy(u1), a2 = dFdx(u2), b2 = dFdy(u2), a3 = dFdx(u3), b3 = dFdy(u3);
  vec3 an = abs(wn);
  vec3 w = an * an; w *= w; w /= (w.x + w.y + w.z + 1e-5);
  if (uDetCheap > 0.5) { float m = max(an.x, max(an.y, an.z)); w = vec3(step(m, an.x), step(m, an.y), step(m, an.z)); w /= max(1.0, w.x + w.y + w.z); }
  vec4 s = vec4(0.5);
  if (k >= 1 && k <= 4) s = textureGrad(uDetA, u1, a1, b1) * w.x + textureGrad(uDetA, u2, a2, b2) * w.y + textureGrad(uDetA, u3, a3, b3) * w.z;
  else if (k >= 9) s = textureGrad(uDetC, u1, a1, b1) * w.x + textureGrad(uDetC, u2, a2, b2) * w.y + textureGrad(uDetC, u3, a3, b3) * w.z;
  else if (k >= 5) s = textureGrad(uDetB, u1, a1, b1) * w.x + textureGrad(uDetB, u2, a2, b2) * w.y + textureGrad(uDetB, u3, a3, b3) * w.z;
  int c = (k - 1) - ((k - 1) / 4) * 4;
  float d = k == 0 ? 0.5 : dot(s, vec4(c == 0, c == 1, c == 2, c == 3));
  return (d - 0.5) * 2.0 * uDetAmp[k];
}`;
