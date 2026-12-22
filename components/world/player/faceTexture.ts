"use client";
/**
 * Vẽ khuôn mặt chibi của học sinh (đúng như AvatarFace ở hồ sơ / Bảng Vàng) ra canvas 256² MỘT lần → texture cho thẻ mặt:
 *  • trùng "mẫu nhân vật" → cắt mặt từ sprite tranh vẽ (studio/items.webp trên kho CDN, cùng công thức faceStyle);
 *  • tự phối → dựng SVG Chibi (React → chuỗi SVG), nhúng các ảnh studio/*.webp (kho CDN, fetch có CORS) thành data URL (SVG-trong-<img> không tải ảnh
 *    ngoài), rồi vẽ ra canvas với cùng độ phóng phần đầu như AvatarFace.
 * Khung: khung đã sở hữu (màu / vàng / cầu vồng) viền quanh ô bo góc. Canvas bị "nhiễm bẩn" (không tải lên WebGL được)
 * hoặc ảnh lỗi → thẻ chữ cái dự phòng.
 */
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Chibi } from "@/components/avatar/Chibi";
import { SPRITE_ITEMS } from "@/components/studio/Sprite";
import { worldAsset } from "@/lib/world/avatars";
import { paintedLook, presetIndexOf } from "@/lib/game/presets";
import { ITEM_BY_ID } from "@/lib/game/items";
import type { AvatarConfig } from "@/lib/game/avatar";

export const FACE_PX = 256;

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((ok, fail) => {
    const im = new Image();
    im.decoding = "async";
    // ảnh từ kho CDN (khác nguồn) vẽ lên canvas → phải xin CORS, không thì canvas bị nhiễm bẩn (WebGL từ chối)
    if (!src.startsWith("data:") && !src.startsWith("blob:")) im.crossOrigin = "anonymous";
    im.onload = () => ok(im);
    im.onerror = () => fail(new Error("img " + src.slice(0, 60)));
    im.src = src;
  });
}

const DATA: Map<string, Promise<string>> = new Map();
function dataUrl(path: string): Promise<string> {
  let p = DATA.get(path);
  if (!p) {
    p = fetch(path)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then(
        (b) =>
          new Promise<string>((ok, fail) => {
            const fr = new FileReader();
            fr.onload = () => ok(String(fr.result));
            fr.onerror = () => fail(fr.error);
            fr.readAsDataURL(b);
          }),
      );
    DATA.set(path, p);
  }
  return p;
}

/** chuỗi SVG của Chibi (cỡ 480 × 560), ảnh studio/* đã nhúng */
async function chibiSvg(config: AvatarConfig): Promise<string> {
  const host = document.createElement("div");
  const root = createRoot(host);
  flushSync(() => root.render(createElement(Chibi, { config: { ...config, background: null, frame: null, effect: null }, size: 480, fullBody: false })));
  let svg = host.innerHTML;
  root.unmount();
  if (!svg.includes("xmlns=")) svg = svg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
  // ảnh studio/* (kho CDN có ?v=, hoặc /world/studio/* khi dev) — fetch qua CORS rồi nhúng data URL
  const paths = [...new Set([...svg.matchAll(/href="([^"]*\/studio\/[^"]+)"/g)].map((m) => m[1]))];
  const urls = await Promise.all(paths.map((p) => dataUrl(p.replace(/&amp;/g, "&"))));
  paths.forEach((p, i) => (svg = svg.split(`href="${p}"`).join(`href="${urls[i]}"`)));
  return svg;
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function frameStroke(g: CanvasRenderingContext2D, v: string | undefined, S: number): string | CanvasGradient {
  if (v === "gold") {
    const gr = g.createLinearGradient(0, 0, S, S);
    gr.addColorStop(0, "#fde68a");
    gr.addColorStop(0.5, "#f59e0b");
    gr.addColorStop(1, "#fde68a");
    return gr;
  }
  if (v === "rainbow") {
    const gr = g.createLinearGradient(0, 0, S, S);
    gr.addColorStop(0, "#f472b6");
    gr.addColorStop(0.5, "#fbbf24");
    gr.addColorStop(1, "#60a5fa");
    return gr;
  }
  return v && /^#[0-9a-f]{3,8}$/i.test(v) ? v : "#ffffff";
}

/**
 * vẽ thẻ mặt; luôn trả về canvas dùng được (lỗi → thẻ dự phòng). photo = URL ảnh tự tải trên CDN 99 (đã ghép từ mã mờ hợp lệ):
 * cắt vuông giữa ảnh, cùng khung; ảnh lỗi / bị chặn CORS → vẽ nhân vật chibi như thường.
 */
export async function renderFaceCanvas(config: AvatarConfig, initial = "?", photo?: string | null): Promise<HTMLCanvasElement> {
  const S = FACE_PX;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d")!;
  const pad = 12;
  const R = S * 0.22;
  const frame = config.frame ? ITEM_BY_ID[config.frame]?.v : undefined;
  const paintBase = () => {
    g.clearRect(0, 0, S, S);
    g.save();
    roundRect(g, pad, pad, S - pad * 2, S - pad * 2, R);
    g.fillStyle = "#fffdf8";
    g.fill();
    g.clip();
  };
  const paintFrame = () => {
    g.restore();
    roundRect(g, pad, pad, S - pad * 2, S - pad * 2, R);
    g.lineWidth = frame ? 14 : 10;
    g.strokeStyle = frameStroke(g, frame, S);
    g.stroke();
    // viền mực mảnh ngoài cùng cho dễ đọc trên nền sáng
    roundRect(g, pad - 7, pad - 7, S - (pad - 7) * 2, S - (pad - 7) * 2, R + 7);
    g.lineWidth = 3;
    g.strokeStyle = "rgba(30,27,60,0.85)";
    g.stroke();
  };
  // ra khỏi chu trình React hiện tại (flushSync trong effect bị cảnh báo)
  await new Promise((r) => setTimeout(r, 0));
  try {
    paintBase();
    const inner = S - pad * 2;
    const idx = presetIndexOf(config);
    const ph = photo ? await loadImg(photo).catch(() => null) : null;
    if (ph) {
      const side = Math.min(ph.naturalWidth, ph.naturalHeight);
      g.drawImage(ph, (ph.naturalWidth - side) / 2, (ph.naturalHeight - side) / 2, side, side, pad, pad, inner, inner);
    } else if (idx >= 0) {
      // mặt mẫu cắt từ sprite (faceStyle: bg 1200% × 491,6%, vị trí ((1,5·i + 0,25)/11, 0,02/3,916))
      const im = await loadImg(worldAsset(SPRITE_ITEMS));
      const sw = im.naturalWidth / 12;
      const sh = im.naturalHeight / 4.916;
      g.drawImage(im, (1.5 * idx + 0.25) * sw, 0.02 * sh, sw, sh, pad, pad, inner, inner);
    } else {
      const svg = await chibiSvg(config);
      const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
      try {
        const im = await loadImg(url);
        // như AvatarFace: phóng phần đầu (tranh: ×1,75 dịch 13%; SVG: ×1,9 dịch 18%)
        const [z, ty] = paintedLook(config) ? [1.75, 0.13] : [1.9, 0.18];
        g.translate(pad + inner / 2, pad + inner / 2);
        g.scale(z, z);
        g.translate(-inner / 2, -inner / 2 + ty * inner);
        const w = (inner * 120) / 140;
        g.drawImage(im, (inner - w) / 2, 0, w, inner);
      } finally {
        URL.revokeObjectURL(url);
      }
    }
    paintFrame();
    // canvas nhiễm bẩn → không tải lên WebGL được: thử đọc một điểm ảnh
    g.getImageData(S / 2, S / 2, 1, 1);
    return c;
  } catch (e) {
    console.warn("[world] thẻ mặt: dùng thẻ dự phòng", e);
    const f = document.createElement("canvas");
    f.width = f.height = S;
    const h = f.getContext("2d")!;
    roundRect(h, pad, pad, S - pad * 2, S - pad * 2, R);
    h.fillStyle = "#c7d2fe";
    h.fill();
    h.lineWidth = 12;
    h.strokeStyle = frameStroke(h, frame, S);
    h.stroke();
    h.fillStyle = "#1e1b4b";
    h.font = "bold 120px system-ui, sans-serif";
    h.textAlign = "center";
    h.textBaseline = "middle";
    h.fillText(initial.slice(0, 1).toUpperCase() || "?", S / 2, S / 2 + 6);
    return f;
  }
}
