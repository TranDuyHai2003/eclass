"use client";
/**
 * Texture vẽ tay bằng canvas 2D (không tải ảnh, GĐ 2 "tự vẽ asset"): cố định theo seed nên lần nào cũng giống nhau.
 * - groundTexture: cả mặt bản đồ (cỏ + đường đá cuội + sông dung nham) vẽ một lần thành một ảnh.
 * - cliff / brick / plank / lava / soft: lặp lại (RepeatWrapping) trên khối.
 */
import * as THREE from "three";
import type { MapDef } from "@/lib/phao-dai/map";
import { createRng, type Rng } from "@/lib/world/rng";
import { GLOW, homesOf, SHADOW_R, shownDecor } from "./decor";
import { GROUND } from "./terrain";

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return { c, g: c.getContext("2d")! };
}

function toTexture(c: HTMLCanvasElement, repeat = false) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Màu lệch sáng / tối một chút */
function shade(hex: string, k: number) {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + k)));
  return `#${c.getHexString()}`;
}

/** Đa giác méo (viên đá / bụi cỏ) */
function blob(g: CanvasRenderingContext2D, r: Rng, x: number, y: number, rad: number, sides = 7, wobble = 0.3) {
  g.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    const rr = rad * (1 - wobble / 2 + r.next() * wobble);
    const px = x + Math.cos(a) * rr;
    const py = y + Math.sin(a) * rr;
    if (i) g.lineTo(px, py);
    else g.moveTo(px, py);
  }
  g.closePath();
}

const cache = new Map<string, THREE.Texture>();
function cached(key: string, make: () => THREE.Texture) {
  let t = cache.get(key);
  if (!t) {
    t = make();
    cache.set(key, t);
  }
  return t;
}

/** Hướng bóng đổ trên mặt đất (đèn chính ở −x, +z) */
const SUN_DX = 0.64;
const SUN_DZ = -0.64;

/**
 * Mặt đất vùng chơi: ảnh vẽ tay `painted` (terrain.ts: GROUND) cộng quầng tối ở chân mọi vật và quầng sáng của đèn, đá quý.
 * `baked` = vẽ sẵn cả bóng đổ của cây / nhà / lâu đài (máy yếu không tính bóng thật).
 */
export function groundTexture(map: MapDef, baked: boolean, az: number, painted: CanvasImageSource) {
  return cached(`ground:${map.id}:${baked}:${az.toFixed(3)}`, () => {
    const th = map.theme;
    const ppu = baked ? 48 : 60;
    const { c, g } = canvas(Math.round(GROUND.width * ppu), Math.round(GROUND.depth * ppu));
    const X = (x: number) => (x + GROUND.width / 2) * ppu;
    const Y = (z: number) => (z + GROUND.depth / 2) * ppu;
    g.drawImage(painted, 0, 0, c.width, c.height);

    // bóng: chân vật nào cũng có quầng tối nhẹ; máy yếu thì thêm cả bóng đổ theo nắng
    const dark = th.river ? "40,14,30" : "24,52,60";
    const soft = (x: number, z: number, rx: number, rz: number, rot: number, a: number) => {
      g.save();
      g.translate(X(x), Y(z));
      g.rotate(rot);
      g.scale(rx * ppu, rz * ppu);
      const grd = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      grd.addColorStop(0, `rgba(${dark},${a})`);
      grd.addColorStop(0.62, `rgba(${dark},${a * 0.85})`);
      grd.addColorStop(1, `rgba(${dark},0)`);
      g.fillStyle = grd;
      g.fillRect(-1, -1, 2, 2);
      g.restore();
    };
    const dirAngle = Math.atan2(SUN_DZ, SUN_DX);
    for (const [kind, list] of shownDecor(map, az)) {
      const R = SHADOW_R[kind];
      for (const it of list) {
        const rad = R * it.s;
        soft(it.x, it.z, rad * 1.15, rad * 1.05, 0, baked ? 0.2 : 0.26);
        if (baked) soft(it.x + SUN_DX * rad * 1.1, it.z + SUN_DZ * rad * 1.1, rad * 1.75, rad * 1.05, dirAngle, 0.36);
      }
    }
    for (const [kind, list] of shownDecor(map, az)) {
      const glow = GLOW[map.id]?.[kind];
      if (!glow) continue;
      for (const it of list) {
        const rad = glow[0] * it.s * ppu;
        const grd = g.createRadialGradient(X(it.x), Y(it.z), 0, X(it.x), Y(it.z), rad);
        grd.addColorStop(0, `rgba(${glow[1]},${glow[2]})`);
        grd.addColorStop(0.45, `rgba(${glow[1]},${glow[2] * 0.6})`);
        grd.addColorStop(1, `rgba(${glow[1]},0)`);
        g.fillStyle = grd;
        g.fillRect(X(it.x) - rad, Y(it.z) - rad, rad * 2, rad * 2);
      }
    }
    for (const q of map.pads) {
      soft(q.x, q.z, 1.2, 1.2, 0, 0.3);
      if (baked) soft(q.x + 0.18, q.z - 0.18, 1.25, 1.1, dirAngle, 0.25);
    }
    for (const { core, castle } of homesOf(map)) {
      soft(core.x, core.z, 1.35, 1.35, 0, 0.3);
      soft(castle.x, castle.z, 2.3, 2.3, 0, 0.32);
      if (baked) soft(castle.x + 1.1, castle.z - 1.1, 3.1, 2.1, dirAngle, 0.36);
    }
    return toTexture(c);
  });
}

/**
 * Vân đất lặp lại (tự tính, không tải ảnh). Đỏ: xa kẽ nứt bao nhiêu (0 = giữa kẽ); lục: mảng đậm nhạt; lam: đốm hoa / đốm sáng (1 = tâm đốm);
 * alpha: mỗi đốm một số riêng để đổi màu.
 */
export function detailTexture() {
  return cached("detail", () => {
    const S = 256;
    const r = createRng(90210);
    const grid = (n: number) => Array.from({ length: n * n }, () => [r.next(), r.next(), r.next()]);
    /** Hai khoảng cách gần nhất tới các điểm gieo trên lưới n × n (ghép mép liền), số riêng của điểm gần nhất */
    const near = (pts: number[][], n: number, u: number, v: number) => {
      const [gx, gy] = [Math.floor(u * n), Math.floor(v * n)];
      let [a, b, id] = [9, 9, 0];
      for (let j = -1; j <= 1; j++)
        for (let i = -1; i <= 1; i++) {
          const p = pts[((gy + j + n) % n) * n + ((gx + i + n) % n)];
          const d = Math.hypot(gx + i + 0.12 + p[0] * 0.76 - u * n, gy + j + 0.12 + p[1] * 0.76 - v * n);
          if (d < a) [b, a, id] = [a, d, p[2]];
          else if (d < b) b = d;
        }
      return [a, b, id];
    };
    const [big, mid, dots] = [grid(5), grid(9), grid(22)];
    const waves = Array.from({ length: 9 }, (_, i) => ({ x: Math.round(r.next() * 6 - 3) || 1, y: Math.round(r.next() * 6 - 3) || 2, p: r.next() * 6.3, k: 1 / (1 + i * 0.22) }));
    const d = new Uint8Array(S * S * 4);
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        // bẻ cong toạ độ cho kẽ nứt, mảng cỏ không thẳng băng
        const u = (((x / S + 0.02 * Math.sin((y / S) * 12.566) + 0.012 * Math.sin((y / S) * 31.416 + 1)) % 1) + 1) % 1;
        const v = (((y / S + 0.02 * Math.sin((x / S) * 12.566 + 2) + 0.012 * Math.sin((x / S) * 37.7)) % 1) + 1) % 1;
        const [a, b] = near(big, 5, u, v);
        const [c, e] = near(mid, 9, u, v);
        let w = 0;
        for (const q of waves) w += Math.sin((u * q.x + v * q.y) * 6.2832 + q.p) * q.k;
        const [f, , id] = near(dots, 22, u, v);
        const i = (y * S + x) * 4;
        d[i] = Math.min(1, Math.min((b - a) * 1.1, (e - c) * 0.75 + 0.16)) * 255;
        d[i + 1] = Math.min(1, Math.max(0, 0.5 + w * 0.13 + (0.5 - c) * 0.22)) * 255;
        d[i + 2] = Math.max(0, 1 - f * 2.6) * 255;
        d[i + 3] = 20 + id * 235;
      }
    const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    return t;
  });
}

/** Dung nham chảy: vệt sáng ngoằn ngoèo, lặp theo chiều dọc (Scene dịch offset để chảy) */
export function lavaTexture() {
  return cached("lava", () => {
    const { c, g } = canvas(64, 256);
    const r = createRng(13);
    g.fillStyle = "#ff5a0a";
    g.fillRect(0, 0, 64, 256);
    for (let i = 0; i < 40; i++) {
      const y = r.next() * 256;
      // vẽ lặp qua mép trên / dưới để ghép nối không lộ vạch
      for (const yy of [y - 256, y, y + 256]) {
        const grd = g.createRadialGradient(32, yy, 0, 32, yy, 30);
        grd.addColorStop(0, "#ffe08a");
        grd.addColorStop(1, "#ffe08a00");
        g.fillStyle = grd;
        g.fillRect(0, yy - 30, 64, 60);
      }
    }
    for (let i = 0; i < 26; i++) {
      g.fillStyle = r.pick(["#7a1f0a", "#9a2c0c", "#5a1508"]);
      blob(g, r, r.next() * 64, 12 + r.next() * 232, 3 + r.next() * 7, 6, 0.5);
      g.fill();
    }
    return toTexture(c, true);
  });
}

/** Vệt tròn mờ trắng → trong (bóng dưới chân, quầng sáng, sương) */
export function softTexture() {
  return cached("soft", () => {
    const { c, g } = canvas(64, 64);
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, "#ffffffff");
    grd.addColorStop(0.5, "#ffffff88");
    grd.addColorStop(1, "#ffffff00");
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    const t = toTexture(c);
    t.colorSpace = THREE.NoColorSpace;
    return t;
  });
}

/** Sương: cụm vệt tròn mờ chồng nhau */
export function mistTexture() {
  return cached("mist", () => {
    const { c, g } = canvas(256, 128);
    const r = createRng(404);
    for (let i = 0; i < 14; i++) {
      const x = 40 + r.next() * 176;
      const y = 50 + r.next() * 40;
      const rad = 22 + r.next() * 28;
      const grd = g.createRadialGradient(x, y, 0, x, y, rad);
      grd.addColorStop(0, "#ffffffdd");
      grd.addColorStop(1, "#ffffff00");
      g.fillStyle = grd;
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    return toTexture(c);
  });
}

/** Dấu "chạm vào đây" trên tháp đang cháy: bong bóng xanh có giọt nước, bàn tay chỉ, vòng gợn ở đầu ngón */
export function tapTexture() {
  return cached("tap", () => {
    const S = 192;
    const { c, g } = canvas(S, S);
    const ink = "#1a1530";
    g.lineJoin = g.lineCap = "round";
    const bubble = () => {
      g.beginPath();
      g.roundRect(20, 12, 152, 132, 44);
      g.moveTo(74, 140);
      g.lineTo(96, 180);
      g.lineTo(118, 140);
    };
    bubble();
    g.lineWidth = 18;
    g.strokeStyle = ink;
    g.stroke();
    const sky = g.createLinearGradient(0, 12, 0, 150);
    sky.addColorStop(0, "#7fe3ff");
    sky.addColorStop(1, "#1f86ee");
    g.fillStyle = sky;
    bubble();
    g.fill();
    g.fillStyle = "#ffffff66";
    g.beginPath();
    g.ellipse(72, 30, 34, 8, -0.1, 0, Math.PI * 2);
    g.fill();
    // giọt nước
    g.beginPath();
    g.moveTo(138, 40);
    g.bezierCurveTo(164, 74, 158, 96, 138, 96);
    g.bezierCurveTo(118, 96, 112, 74, 138, 40);
    g.lineWidth = 7;
    g.strokeStyle = ink;
    g.stroke();
    g.fillStyle = "#e9fbff";
    g.fill();
    // vòng gợn và bàn tay chỉ
    g.lineWidth = 7;
    g.strokeStyle = "#fff3a0";
    g.beginPath();
    g.arc(78, 48, 24, Math.PI * 0.95, Math.PI * 2.05);
    g.stroke();
    const hand = () => {
      g.beginPath();
      g.roundRect(68, 42, 20, 64, 10);
      g.roundRect(68, 80, 60, 52, 18);
      g.roundRect(48, 84, 30, 18, 9);
    };
    g.lineWidth = 12;
    g.strokeStyle = ink;
    hand();
    g.stroke();
    g.fillStyle = "#fff4e2";
    hand();
    g.fill();
    g.lineWidth = 4;
    g.beginPath();
    for (const x of [93, 106, 118]) {
      g.moveTo(x, 84);
      g.lineTo(x, 98);
    }
    g.stroke();
    return toTexture(c);
  });
}
