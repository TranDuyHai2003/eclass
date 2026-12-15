"use client";
/**
 * Texture vẽ tay bằng canvas 2D (không tải ảnh, GĐ 2 "tự vẽ asset"): cố định theo seed nên lần nào cũng giống nhau.
 * - groundTexture: cả mặt bản đồ (cỏ + đường đá cuội + sông dung nham) vẽ một lần thành một ảnh.
 * - cliff / brick / plank / lava / soft: lặp lại (RepeatWrapping) trên khối.
 */
import * as THREE from "three";
import { distanceToRoad, type MapDef } from "@/lib/phao-dai/map";
import { createRng, type Rng } from "@/lib/world/rng";
import { castleSpot, decorPlacements, PONDS, GLOW, SHADOW_R } from "./decor";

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

/** Nền vẽ rộng hơn vùng chơi mỗi bên GROUND_PAD đơn vị (phủ cả mép đảo bo cong, không bị kéo sọc) */
export const GROUND_PAD = 1.2;

/** Hướng bóng đổ trên mặt đất (đèn chính ở −x, +z) */
const SUN_DX = 0.64;
const SUN_DZ = -0.64;

/**
 * Mặt bản đồ: cỏ (mảng màu lớn mềm, ít chi tiết vụn), đường đất lát phiến đá, bờ ao, sông dung nham.
 * `baked` = vẽ sẵn bóng đổ của cây / nhà / lâu đài (máy yếu không tính bóng thật).
 */
export function groundTexture(map: MapDef, baked: boolean) {
  return cached(`ground:${map.id}:${baked}`, () => {
    const th = map.theme;
    const ppu = baked ? 48 : 60;
    const W = map.width;
    const D = map.depth;
    const P = GROUND_PAD;
    const { c, g } = canvas(Math.round((W + 2 * P) * ppu), Math.round((D + 2 * P) * ppu));
    const r = createRng(9001 + map.id.length * 77);
    const X = (x: number) => (x + W / 2 + P) * ppu;
    const Y = (z: number) => (z + D / 2 + P) * ppu;
    const mix = (a: string, b: string, k: number) => `#${new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString()}`;

    g.fillStyle = th.grass;
    g.fillRect(0, 0, c.width, c.height);
    // đám màu lớn, chuyển mềm
    const warm = mix(th.grass, th.river ? "#b98078" : th.mist ? "#c4efc0" : "#dff06a", 0.55);
    const cool = mix(th.grassDark, th.river ? "#5a3350" : "#2f9a6a", 0.25);
    for (let i = 0; i < (W * D) / 9; i++) {
      const x = r.next() * c.width;
      const y = r.next() * c.height;
      const rad = (1.8 + r.next() * 3) * ppu;
      const grd = g.createRadialGradient(x, y, 0, x, y, rad);
      const col = i % 5 < 3 ? warm : cool;
      grd.addColorStop(0, col + "80");
      grd.addColorStop(1, col + "00");
      g.fillStyle = grd;
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    // mảng cỏ bo tròn mép rõ (kiểu tranh màu phẳng)
    for (let i = 0; i < W * D * 0.22; i++) {
      const x = r.next() * c.width;
      const y = r.next() * c.height;
      g.globalAlpha = 0.16 + r.next() * 0.14;
      g.fillStyle = i % 2 ? warm : th.grassDark;
      const n = 3 + r.int(0, 2);
      const rad = (0.25 + r.next() * 0.4) * ppu;
      g.beginPath();
      for (let k = 0; k < n; k++) {
        const cx = x + (k - n / 2) * rad * 0.95;
        const cy = y + (r.next() - 0.5) * rad * 0.7;
        g.moveTo(cx + rad, cy);
        g.ellipse(cx, cy, rad, rad * 0.62, 0, 0, Math.PI * 2);
      }
      g.fill();
    }
    g.globalAlpha = 1;
    // nắng chiếu từ dưới trái của ảnh
    const sun = g.createLinearGradient(0, c.height, c.width, 0);
    sun.addColorStop(0, "rgba(255,240,150,0.22)");
    sun.addColorStop(0.5, "rgba(255,240,150,0)");
    sun.addColorStop(1, "rgba(40,110,140,0.14)");
    g.fillStyle = sun;
    g.fillRect(0, 0, c.width, c.height);
    // ít nét cỏ chữ "v"
    g.lineCap = "round";
    g.lineWidth = Math.max(1, ppu * 0.045);
    for (let i = 0; i < W * D * 1.6; i++) {
      const x = r.next() * c.width;
      const y = r.next() * c.height;
      g.strokeStyle = (r.next() < 0.6 ? th.grassDark : warm) + "cc";
      const h = ppu * (0.1 + r.next() * 0.06);
      g.beginPath();
      g.moveTo(x - h * 0.6, y - h);
      g.lineTo(x, y);
      g.lineTo(x + h * 0.55, y - h * 1.1);
      g.stroke();
    }

    // đất nứt, lòng khe đỏ rực
    if (th.river) {
      for (let i = 0; i < 42; i++) {
        let x = (r.next() - 0.5) * W;
        let z = (r.next() - 0.5) * D;
        let a = r.next() * Math.PI * 2;
        const pts = [[X(x), Y(z)]];
        for (let k = 0; k < 5 + r.int(0, 4); k++) {
          a += (r.next() - 0.5) * 1.5;
          x += Math.cos(a) * (0.22 + r.next() * 0.2);
          z += Math.sin(a) * (0.22 + r.next() * 0.2);
          pts.push([X(x), Y(z)]);
        }
        for (const [w, col] of [[0.34, "rgba(255,80,20,0.16)"], [0.15, "#2c1c26"], [0.075, "#ff5a1c"], [0.03, "#ffd24a"]] as const) {
          g.strokeStyle = col;
          g.lineWidth = w * ppu;
          g.lineJoin = "round";
          g.beginPath();
          pts.forEach(([px, py], k) => (k ? g.lineTo(px, py) : g.moveTo(px, py)));
          g.stroke();
        }
      }
    }

    // sông dung nham: rãnh tối + lòng sáng (lớp phát sáng động vẽ riêng ở Scene)
    if (th.river) {
      const rv = th.river;
      const x0 = X(rv.x - rv.width / 2 - 0.35);
      const x1 = X(rv.x + rv.width / 2 + 0.35);
      g.fillStyle = "#3a2622";
      g.fillRect(x0, 0, x1 - x0, c.height);
      const grd = g.createLinearGradient(X(rv.x - rv.width / 2), 0, X(rv.x + rv.width / 2), 0);
      grd.addColorStop(0, "#c2410c");
      grd.addColorStop(0.5, rv.glow);
      grd.addColorStop(1, "#c2410c");
      g.fillStyle = grd;
      g.fillRect(X(rv.x - rv.width / 2), 0, rv.width * ppu, c.height);
      for (let y = 0; y < c.height; y += ppu * 0.35) {
        for (const side of [-1, 1]) {
          g.fillStyle = r.pick(["#2b1d1a", "#4a312b", "#5a3a30"]);
          blob(g, r, X(rv.x + side * (rv.width / 2 + 0.2)) + (r.next() - 0.5) * ppu * 0.2, y, ppu * (0.16 + r.next() * 0.12));
          g.fill();
        }
      }
    }

    // bờ cát quanh ao + suối
    const pond = PONDS[map.id];
    if (pond) {
      for (const [grow, col] of [
        [0.34, shade(th.grassDark, -0.05)],
        [0.24, "#f3dfa6"],
        [0.06, "#b98f55"],
      ] as const) {
        g.fillStyle = col;
        g.strokeStyle = col;
        g.beginPath();
        g.ellipse(X(pond.x), Y(pond.z), (pond.rx + grow) * ppu, (pond.rz + grow) * ppu, 0, 0, Math.PI * 2);
        g.fill();
        g.lineWidth = (pond.width + grow * 2) * ppu;
        g.beginPath();
        g.moveTo(X(pond.x), Y(pond.z));
        g.lineTo(X(pond.outX), Y(pond.z + 2.4));
        g.lineTo(X(pond.outX), c.height);
        g.stroke();
      }
    }

    // đường: mép cỏ sẫm → viền đất → lòng đường
    const stroke = (w: number, color: string) => {
      g.strokeStyle = color;
      g.lineWidth = w * ppu;
      g.lineJoin = "round";
      g.lineCap = "round";
      g.beginPath();
      for (const path of map.paths) path.forEach((p, i) => (i ? g.lineTo(X(p.x), Y(p.z)) : g.moveTo(X(p.x), Y(p.z))));
      g.stroke();
    };
    stroke(2.2, shade(th.grassDark, -0.07) + "99");
    stroke(1.98, th.pathEdge);
    stroke(1.68, mix(th.path, th.pathEdge, 0.25));
    stroke(1.42, th.path);
    // phiến đá lát thưa, màu gần lòng đường
    const step = 0.46;
    for (let z = -D / 2; z < D / 2; z += step) {
      for (let x = -W / 2; x < W / 2; x += step) {
        const px = x + (r.next() - 0.5) * step * 0.7;
        const pz = z + (r.next() - 0.5) * step * 0.7;
        const skip = r.next() < 0.42;
        if (skip || distanceToRoad(map, { x: px, z: pz }) > 0.62) continue;
        const rad = ppu * step * (0.3 + r.next() * 0.16);
        const pts = Array.from({ length: 6 }, (_, k) => {
          const a = (k / 6) * Math.PI * 2 + 0.3;
          const q = rad * (0.82 + r.next() * 0.3);
          return [X(px) + Math.cos(a) * q, Y(pz) + Math.sin(a) * q * 0.82];
        });
        const draw = (ox: number, oy: number, col: string) => {
          g.fillStyle = col;
          g.beginPath();
          pts.forEach(([a, b], k) => {
            const [a2, b2] = pts[(k + 1) % 6];
            const mx = (a + a2) / 2 + ox;
            const my = (b + b2) / 2 + oy;
            if (!k) g.moveTo((pts[5][0] + a) / 2 + ox, (pts[5][1] + b) / 2 + oy);
            g.quadraticCurveTo(a + ox, b + oy, mx, my);
          });
          g.fill();
        };
        draw(ppu * 0.02, ppu * 0.045, mix(th.path, th.pathEdge, 0.85));
        draw(0, 0, shade(th.path, 0.03 + (r.next() - 0.5) * 0.06));
      }
    }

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
    for (const [kind, list] of decorPlacements(map)) {
      const R = SHADOW_R[kind];
      for (const it of list) {
        const rad = R * it.s;
        soft(it.x, it.z, rad * 1.15, rad * 1.05, 0, baked ? 0.2 : 0.26);
        if (baked) soft(it.x + SUN_DX * rad * 1.1, it.z + SUN_DZ * rad * 1.1, rad * 1.75, rad * 1.05, dirAngle, 0.36);
      }
    }
    for (const [kind, list] of decorPlacements(map)) {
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
    const keep = castleSpot(map);
    soft(map.core.x, map.core.z, 1.35, 1.35, 0, 0.3);
    soft(keep.x, keep.z, 2.3, 2.3, 0, 0.32);
    if (baked) soft(keep.x + 1.1, keep.z - 1.1, 3.1, 2.1, dirAngle, 0.36);
    return toTexture(c);
  });
}

/** Vách đá: lớp đất đá nằm ngang */
export function cliffTexture(color: string) {
  return cached(`cliff:${color}`, () => {
    const { c, g } = canvas(256, 128);
    const r = createRng(77);
    g.fillStyle = color;
    g.fillRect(0, 0, 256, 128);
    for (let y = 0; y < 128; y += 10 + r.int(0, 8)) {
      g.fillStyle = shade(color, (r.next() - 0.5) * 0.12);
      g.fillRect(0, y, 256, 6 + r.int(0, 6));
    }
    for (let i = 0; i < 60; i++) {
      g.fillStyle = shade(color, (r.next() - 0.6) * 0.2);
      blob(g, r, r.next() * 256, r.next() * 128, 4 + r.next() * 9, 6, 0.4);
      g.fill();
    }
    return toTexture(c, true);
  });
}

/** Gạch đá xếp so le (tháp, lâu đài) — màu trắng xám để nhân với màu vật liệu */
export function brickTexture() {
  return cached("brick", () => {
    const { c, g } = canvas(128, 128);
    const r = createRng(31);
    g.fillStyle = "#9aa3b3";
    g.fillRect(0, 0, 128, 128);
    const rows = 6;
    const h = 128 / rows;
    for (let row = 0; row < rows; row++) {
      const off = row % 2 ? 16 : 0;
      for (let x = -32 + off; x < 128; x += 32) {
        const l = 0.82 + r.next() * 0.18;
        g.fillStyle = `rgb(${Math.round(240 * l)},${Math.round(244 * l)},${Math.round(250 * l)})`;
        g.fillRect(x + 1.5, row * h + 1.5, 29, h - 3);
        g.fillStyle = "#ffffff33";
        g.fillRect(x + 1.5, row * h + 1.5, 29, 2);
      }
    }
    return toTexture(c, true);
  });
}

/** Ván gỗ (cầu) */
export function plankTexture() {
  return cached("plank", () => {
    const { c, g } = canvas(128, 128);
    const r = createRng(5);
    for (let i = 0; i < 8; i++) {
      g.fillStyle = shade("#8a5a34", (r.next() - 0.5) * 0.12);
      g.fillRect(0, i * 16, 128, 15);
      g.fillStyle = "#3b2414";
      g.fillRect(0, i * 16 + 15, 128, 1);
      for (let k = 0; k < 4; k++) {
        g.fillStyle = "#5b3a20";
        g.fillRect(r.next() * 128, i * 16 + 3 + r.next() * 9, 10 + r.next() * 20, 1);
      }
    }
    return toTexture(c, true);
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

/** Mây bông: các múi tròn mép rõ, đỉnh trắng, bụng màu `belly` */
export function cloudTexture(belly: string) {
  return cached(`cloud:${belly}`, () => {
    const { c, g } = canvas(512, 256);
    const puffs = [
      [110, 168, 52],
      [180, 128, 70],
      [268, 104, 84],
      [352, 136, 66],
      [412, 172, 48],
      [240, 176, 66],
      [320, 180, 58],
    ];
    const all = (dx: number, dy: number, k: number, col: string | CanvasGradient) => {
      g.fillStyle = col;
      g.beginPath();
      for (const [x, y, rad] of puffs) {
        g.moveTo(x + dx + rad * k, y + dy);
        g.arc(x + dx, y + dy, rad * k, 0, Math.PI * 2);
      }
      g.fill();
    };
    all(0, 0, 1, belly);
    g.globalCompositeOperation = "source-atop";
    const grd = g.createLinearGradient(0, 30, 0, 235);
    grd.addColorStop(0, "#ffffff");
    grd.addColorStop(0.55, "#ffffffee");
    grd.addColorStop(1, "#ffffff00");
    all(-8, -14, 0.95, grd);
    // đáy tan dần
    g.globalCompositeOperation = "destination-out";
    const fade = g.createLinearGradient(0, 165, 0, 236);
    fade.addColorStop(0, "rgba(0,0,0,0)");
    fade.addColorStop(1, "rgba(0,0,0,1)");
    g.fillStyle = fade;
    g.fillRect(0, 165, 512, 91);
    return toTexture(c);
  });
}
