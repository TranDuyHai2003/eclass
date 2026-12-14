"use client";
/**
 * Texture vẽ tay bằng canvas 2D (không tải ảnh, GĐ 2 "tự vẽ asset"): cố định theo seed nên lần nào cũng giống nhau.
 * - groundTexture: cả mặt bản đồ (cỏ + đường đá cuội + sông dung nham) vẽ một lần thành một ảnh.
 * - cliff / brick / plank / lava / soft: lặp lại (RepeatWrapping) trên khối.
 */
import * as THREE from "three";
import { distanceToPath, type MapDef } from "@/lib/phao-dai/map";
import { createRng, type Rng } from "@/lib/world/rng";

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

/** Mặt bản đồ: cỏ (mảng sáng tối, bụi cỏ, hoa), đường đá cuội có viền, sông dung nham */
/** Nền vẽ rộng hơn vùng chơi mỗi bên GROUND_PAD đơn vị (phủ cả mép đảo bo cong, không bị kéo sọc) */
export const GROUND_PAD = 1.2;

export function groundTexture(map: MapDef, high: boolean) {
  return cached(`ground:${map.id}:${high}`, () => {
    const th = map.theme;
    const ppu = high ? 56 : 30;
    const W = map.width;
    const D = map.depth;
    const P = GROUND_PAD;
    const { c, g } = canvas(Math.round((W + 2 * P) * ppu), Math.round((D + 2 * P) * ppu));
    const r = createRng(9001 + map.id.length * 77);
    const X = (x: number) => (x + W / 2 + P) * ppu;
    const Y = (z: number) => (z + D / 2 + P) * ppu;

    // cỏ nền + mảng sáng tối mềm
    g.fillStyle = th.grass;
    g.fillRect(0, 0, c.width, c.height);
    // mảng màu lớn (đồi nắng ngả vàng / chỗ râm ngả lam) — tránh thảm cỏ một màu
    const warm = new THREE.Color(th.grass).lerp(new THREE.Color("#e2d36a"), 0.35).getHexString();
    const cool = new THREE.Color(th.grassDark).lerp(new THREE.Color("#3f7a6a"), 0.3).getHexString();
    for (let i = 0; i < (W * D) / 14; i++) {
      const x = r.next() * c.width;
      const y = r.next() * c.height;
      const rad = (2.5 + r.next() * 3) * ppu;
      const grd = g.createRadialGradient(x, y, 0, x, y, rad);
      const col = "#" + (i % 2 ? warm : cool);
      grd.addColorStop(0, col + "66");
      grd.addColorStop(1, col + "00");
      g.fillStyle = grd;
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    for (let i = 0; i < W * D * 0.9; i++) {
      const x = r.next() * c.width;
      const y = r.next() * c.height;
      const rad = (0.6 + r.next() * 1.8) * ppu;
      const grd = g.createRadialGradient(x, y, 0, x, y, rad);
      const col = r.next() < 0.5 ? th.grassDark : shade(th.grass, 0.06);
      grd.addColorStop(0, col + "55");
      grd.addColorStop(1, col + "00");
      g.fillStyle = grd;
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    // nét cọ: vệt bầu dục nghiêng một hướng, sáng / tối xen kẽ — mặt cỏ như tô màu bằng cọ thay vì một mảng phẳng
    const dabs = [shade(th.grass, 0.09), shade(th.grass, -0.05), th.grassDark, "#" + warm];
    for (let i = 0; i < W * D * (high ? 5 : 2.5); i++) {
      const x = r.next() * c.width;
      const y = r.next() * c.height;
      const rx = (0.22 + r.next() * 0.4) * ppu;
      g.save();
      g.translate(x, y);
      g.rotate(-0.55 + (r.next() - 0.5) * 0.7);
      g.globalAlpha = 0.14 + r.next() * 0.16;
      g.fillStyle = dabs[i % dabs.length];
      g.beginPath();
      g.ellipse(0, 0, rx, rx * (0.28 + r.next() * 0.15), 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    // nắng chiếu từ phía −x, +z (cùng hướng đèn chính; dưới trái của ảnh): phía nắng ấm sáng, phía kia ngả lam
    const sun = g.createLinearGradient(0, c.height, c.width, 0);
    sun.addColorStop(0, "rgba(255,236,170,0.16)");
    sun.addColorStop(0.55, "rgba(255,236,170,0)");
    sun.addColorStop(1, "rgba(70,110,150,0.12)");
    g.fillStyle = sun;
    g.fillRect(0, 0, c.width, c.height);

    // bụi cỏ: nét ngắn
    g.lineCap = "round";
    for (let i = 0; i < W * D * (high ? 22 : 10); i++) {
      const x = r.next() * c.width;
      const y = r.next() * c.height;
      g.strokeStyle = r.next() < 0.5 ? shade(th.grassDark, -0.04) : shade(th.grass, 0.1);
      g.lineWidth = Math.max(1, ppu * 0.035);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (r.next() - 0.5) * ppu * 0.12, y - ppu * (0.08 + r.next() * 0.1));
      g.stroke();
    }
    // hoa nhỏ (trừ bản đồ dung nham)
    if (!th.river) {
      const petals = th.mist ? ["#e8eef5", "#c9d6e8"] : ["#fff7d1", "#ffd1e3", "#fff", "#ffe066"];
      for (let i = 0; i < W * D * 0.8; i++) {
        const x = r.next() * c.width;
        const y = r.next() * c.height;
        g.fillStyle = r.pick(petals);
        g.beginPath();
        g.arc(x, y, ppu * (0.03 + r.next() * 0.03), 0, Math.PI * 2);
        g.fill();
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
      // đá cháy hai bờ
      for (let y = 0; y < c.height; y += ppu * 0.35) {
        for (const side of [-1, 1]) {
          g.fillStyle = r.pick(["#2b1d1a", "#4a312b", "#5a3a30"]);
          blob(g, r, X(rv.x + side * (rv.width / 2 + 0.2)) + (r.next() - 0.5) * ppu * 0.2, y, ppu * (0.16 + r.next() * 0.12));
          g.fill();
        }
      }
    }

    // đường: viền tối → lòng đường → đá cuội
    const stroke = (w: number, color: string) => {
      g.strokeStyle = color;
      g.lineWidth = w * ppu;
      g.lineJoin = "round";
      g.lineCap = "round";
      g.beginPath();
      map.path.forEach((p, i) => (i ? g.lineTo(X(p.x), Y(p.z)) : g.moveTo(X(p.x), Y(p.z))));
      g.stroke();
    };
    // bóng mềm dọc hai bên đường (đường hơi trũng xuống, cỏ hai bên phủ bóng)
    g.save();
    g.shadowColor = "rgba(30,50,20,0.45)";
    g.shadowBlur = ppu * 0.45;
    stroke(2.1, shade(th.grassDark, -0.1) + "66");
    g.restore();
    stroke(2.05, shade(th.grassDark, -0.08) + "88");
    stroke(1.85, th.pathEdge);
    stroke(1.5, th.path);
    const step = 0.36;
    for (let z = -D / 2; z < D / 2; z += step) {
      for (let x = -W / 2; x < W / 2; x += step) {
        const px = x + (r.next() - 0.5) * step * 0.6;
        const pz = z + (r.next() - 0.5) * step * 0.6;
        if (distanceToPath(map.path, { x: px, z: pz }) > 0.66) continue;
        // viên đá nổi, sáng theo đèn chính (từ phía −x, +z = dưới trái của ảnh): bóng đổ lên phải, vệt sáng dưới trái
        const rad = ppu * step * 0.46;
        g.save();
        g.shadowColor = "rgba(70,45,20,0.38)";
        g.shadowOffsetX = ppu * 0.025;
        g.shadowOffsetY = -ppu * 0.035;
        g.shadowBlur = ppu * 0.04;
        g.fillStyle = shade(th.path, (r.next() - 0.5) * 0.14);
        blob(g, r, X(px), Y(pz), rad, 6, 0.35);
        g.fill();
        g.restore();
        g.strokeStyle = shade(th.pathEdge, -0.12) + "aa";
        g.lineWidth = Math.max(1, ppu * 0.025);
        g.stroke();
        g.fillStyle = "rgba(255,250,232,0.32)";
        g.beginPath();
        g.ellipse(X(px) - rad * 0.25, Y(pz) + rad * 0.3, rad * 0.42, rad * 0.24, 0.5, 0, Math.PI * 2);
        g.fill();
      }
    }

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
      const grd = g.createRadialGradient(32, y, 0, 32, y, 30);
      grd.addColorStop(0, "#ffe08a");
      grd.addColorStop(1, "#ffe08a00");
      g.fillStyle = grd;
      g.fillRect(0, y - 30, 64, 60);
    }
    for (let i = 0; i < 26; i++) {
      g.fillStyle = r.pick(["#7a1f0a", "#9a2c0c", "#5a1508"]);
      blob(g, r, r.next() * 64, r.next() * 256, 3 + r.next() * 7, 6, 0.5);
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

/** Mây / sương: cụm vệt tròn chồng nhau */
export function cloudTexture() {
  return cached("cloud", () => {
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
