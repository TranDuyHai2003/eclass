"use client";
/**
 * Tranh treo tường phòng Học cùng nhau (thay các bảng khẩu hiệu cũ): bốn cuộn thư pháp một chữ (Học · Hỏi · Tĩnh · Tâm) và
 * ba tranh toán / khoa học (bản đồ sao, đẳng thức Euler, đường xoắn vàng). Vị trí + kích thước: ART (lib/world/studyRoom.ts),
 * khung gỗ nằm trong GLB.
 * Ảnh vẽ: public/world/study/art_<id>.webp. Chưa có / tải hỏng → vẽ canvas thay thế ngay (không bao giờ để khung trống).
 */
import { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { worldAsset } from "@/lib/world/avatars";
import { ART, type ArtSlot } from "@/lib/world/studyRoom";
import { CALLIGRAPHY } from "@/lib/world/studyQuotes";

const SERIF = "'Noto Serif', 'Times New Roman', Georgia, serif";

function rand(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
}

/** nền giấy ngà có thớ (thư pháp) / giấy da (tranh toán) */
function paper(g: CanvasRenderingContext2D, W: number, H: number, base: string, fiber: string, seed: number) {
  g.fillStyle = base;
  g.fillRect(0, 0, W, H);
  const r = rand(seed);
  g.strokeStyle = fiber;
  for (let i = 0; i < 260; i++) {
    g.globalAlpha = 0.05 + r() * 0.08;
    g.lineWidth = 0.6 + r();
    const x = r() * W;
    const y = r() * H;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + (r() - 0.5) * 30, y + (r() - 0.5) * 30, x + (r() - 0.5) * 60, y + (r() - 0.5) * 60);
    g.stroke();
  }
  g.globalAlpha = 1;
  // tối nhẹ mép (giấy cũ)
  const v = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, "rgba(60,35,15,0.28)");
  g.fillStyle = v;
  g.fillRect(0, 0, W, H);
}

function drawCalligraphy(g: CanvasRenderingContext2D, W: number, H: number, word: string, seed: number) {
  paper(g, W, H, "#efe4c8", "#b89c6c", seed);
  // chữ "mực" — vẽ nhiều lớp lệch nhẹ để có mép nhoè như bút lông
  let size = W * 0.55;
  g.font = `700 ${size}px ${SERIF}`;
  while (g.measureText(word).width > W * 0.8 && size > 20) {
    size *= 0.94;
    g.font = `700 ${size}px ${SERIF}`;
  }
  g.textAlign = "center";
  g.textBaseline = "middle";
  const r = rand(seed + 3);
  const cy = H * 0.42;
  for (let i = 0; i < 6; i++) {
    g.globalAlpha = i === 5 ? 0.92 : 0.08;
    g.fillStyle = "#1e1410";
    g.fillText(word, W / 2 + (r() - 0.5) * size * 0.04, cy + (r() - 0.5) * size * 0.04);
  }
  g.globalAlpha = 1;
  // lạc khoản nhỏ dọc + triện đỏ
  g.font = `500 ${W * 0.055}px ${SERIF}`;
  g.fillStyle = "rgba(40,28,20,0.7)";
  g.fillText("· thư pháp ·", W / 2, H * 0.72);
  const s = W * 0.13;
  g.fillStyle = "#a8322a";
  g.fillRect(W / 2 - s / 2, H * 0.78, s, s);
  g.fillStyle = "#efe4c8";
  g.font = `700 ${s * 0.5}px ${SERIF}`;
  g.fillText("學", W / 2, H * 0.78 + s / 2);
}

function drawStars(g: CanvasRenderingContext2D, W: number, H: number) {
  const bg = g.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W * 0.7);
  bg.addColorStop(0, "#263a5c");
  bg.addColorStop(1, "#131d33");
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  const cx = W / 2;
  const cy = H / 2;
  const R = Math.min(W, H) * 0.44;
  g.strokeStyle = "rgba(220,200,150,0.35)";
  g.lineWidth = 1.2;
  for (const k of [0.33, 0.66, 1]) {
    g.beginPath();
    g.arc(cx, cy, R * k, 0, Math.PI * 2);
    g.stroke();
  }
  for (let a = 0; a < 12; a++) {
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + Math.cos((a * Math.PI) / 6) * R, cy + Math.sin((a * Math.PI) / 6) * R);
    g.stroke();
  }
  const r = rand(77);
  for (let i = 0; i < 220; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * R;
    g.fillStyle = `rgba(255,${235 + r() * 20},${200 + r() * 40},${0.4 + r() * 0.6})`;
    g.beginPath();
    g.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 0.6 + r() * 1.4, 0, Math.PI * 2);
    g.fill();
  }
  // Bắc Đẩu (Đại Hùng) + Thiên Hậu (Cassiopeia) quanh sao Bắc Cực
  const dipper: [number, number][] = [
    [-0.55, 0.05],
    [-0.42, 0.12],
    [-0.3, 0.1],
    [-0.2, 0.02],
    [-0.18, -0.12],
    [-0.04, -0.14],
    [-0.02, 0.0],
  ];
  const cas: [number, number][] = [
    [0.22, -0.35],
    [0.32, -0.25],
    [0.42, -0.33],
    [0.52, -0.22],
    [0.62, -0.3],
  ];
  g.strokeStyle = "rgba(240,210,140,0.85)";
  g.lineWidth = 2;
  for (const set of [dipper, cas]) {
    g.beginPath();
    set.forEach(([x, y], i) => (i ? g.lineTo(cx + x * R, cy + y * R) : g.moveTo(cx + x * R, cy + y * R)));
    g.stroke();
    for (const [x, y] of set) {
      g.fillStyle = "#fff3d0";
      g.beginPath();
      g.arc(cx + x * R, cy + y * R, 4, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.fillStyle = "#ffe9a8";
  g.beginPath();
  g.arc(cx, cy, 6, 0, Math.PI * 2);
  g.fill();
}

function drawEuler(g: CanvasRenderingContext2D, W: number, H: number) {
  paper(g, W, H, "#ece0c2", "#a88d5c", 31);
  // vòng tròn đơn vị mờ phía sau
  g.strokeStyle = "rgba(120,80,40,0.35)";
  g.lineWidth = 2;
  const R = H * 0.36;
  g.beginPath();
  g.arc(W * 0.82, H / 2, R, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.moveTo(W * 0.82 - R * 1.2, H / 2);
  g.lineTo(W * 0.82 + R * 1.2, H / 2);
  g.moveTo(W * 0.82, H / 2 - R * 1.2);
  g.lineTo(W * 0.82, H / 2 + R * 1.2);
  g.stroke();
  g.fillStyle = "#8a2f2a";
  g.beginPath();
  g.arc(W * 0.82 - R, H / 2, 6, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#2a1c14";
  g.textBaseline = "alphabetic";
  g.textAlign = "left";
  const s = H * 0.42;
  const y = H * 0.64;
  let x = W * 0.08;
  g.font = `italic 600 ${s}px ${SERIF}`;
  g.fillText("e", x, y);
  x += g.measureText("e").width + 2;
  g.font = `italic 600 ${s * 0.55}px ${SERIF}`;
  g.fillText("iπ", x, y - s * 0.42);
  x += g.measureText("iπ").width + s * 0.15;
  g.font = `500 ${s}px ${SERIF}`;
  g.fillText("+ 1 = 0", x, y);
}

function drawSpiral(g: CanvasRenderingContext2D, W: number, H: number) {
  paper(g, W, H, "#ece0c2", "#a88d5c", 53);
  const phi = (1 + Math.sqrt(5)) / 2;
  // hình chữ nhật vàng đặt vừa khung vuông
  const w = W * 0.86;
  const h = w / phi;
  let x = (W - w) / 2;
  let y = (H - h) / 2;
  let a = h; // cạnh hình vuông hiện tại
  let rw = w;
  let rh = h;
  g.lineWidth = 2;
  const fib = [1, 1, 2, 3, 5, 8, 13, 21];
  for (let i = 0; i < 9; i++) {
    const dir = i % 4;
    let sx = x;
    let sy = y;
    let cx = 0;
    let cy = 0;
    let a0 = 0;
    if (dir === 0) {
      sx = x;
      sy = y;
      cx = x + a;
      cy = y + a;
      a0 = Math.PI;
      x += a;
      rw -= a;
    } else if (dir === 1) {
      sx = x + rw - a;
      sy = y;
      cx = sx;
      cy = y + a;
      a0 = -Math.PI / 2;
      y += a;
      rh -= a;
    } else if (dir === 2) {
      sx = x + rw - a;
      sy = y + rh - a;
      cx = sx;
      cy = sy;
      a0 = 0;
      rw -= a;
    } else {
      sx = x;
      sy = y + rh - a;
      cx = x + a;
      cy = sy;
      a0 = Math.PI / 2;
      rh -= a;
    }
    g.strokeStyle = "rgba(90,60,35,0.55)";
    g.strokeRect(sx, sy, a, a);
    if (i < fib.length && a > 26) {
      g.fillStyle = "rgba(90,60,35,0.6)";
      g.font = `500 ${Math.max(12, a * 0.18)}px ${SERIF}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(String(fib[fib.length - 1 - i] ?? ""), sx + a / 2, sy + a / 2);
    }
    g.strokeStyle = "#8a2f2a";
    g.lineWidth = 3;
    g.beginPath();
    g.arc(cx, cy, a, a0, a0 + Math.PI / 2);
    g.stroke();
    g.lineWidth = 2;
    a = Math.min(rw, rh);
  }
}

function canvasArt(slot: ArtSlot): THREE.CanvasTexture {
  const PX = 512;
  const W = slot.w >= slot.h ? PX : Math.round((PX * slot.w) / slot.h);
  const H = slot.w >= slot.h ? Math.round((PX * slot.h) / slot.w) : PX;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  if (slot.id === "stars") drawStars(g, W, H);
  else if (slot.id === "euler") drawEuler(g, W, H);
  else if (slot.id === "spiral") drawSpiral(g, W, H);
  else drawCalligraphy(g, W, H, CALLIGRAPHY[slot.id].word, slot.id.length * 13 + slot.id.charCodeAt(0));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function ArtPiece({ slot }: { slot: ArtSlot }) {
  const fallback = useMemo(() => canvasArt(slot), [slot]);
  const [img, setImg] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    let alive = true;
    const l = new THREE.TextureLoader();
    l.setCrossOrigin("anonymous");
    l.load(
      worldAsset(`study/art_${slot.id}.webp`),
      (t) => {
        if (!alive) return t.dispose();
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 4;
        setImg(t);
      },
      undefined,
      () => {}, // chưa có ảnh vẽ → giữ bản canvas
    );
    return () => {
      alive = false;
    };
  }, [slot.id]);
  const tex = img ?? fallback;
  // ánh sáng phòng đã bake vào tường → tranh hơi dịu cho khớp (không "phát sáng" như màn hình)
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(0.86, 0.82, 0.76) }), [tex]);
  useEffect(() => () => mat.dispose(), [mat]);
  useEffect(() => () => fallback.dispose(), [fallback]);
  useEffect(() => () => img?.dispose(), [img]);
  const nx = Math.sin(slot.rotY) * 0.035;
  const nz = Math.cos(slot.rotY) * 0.035;
  return (
    <mesh position={[slot.x + nx, slot.y, slot.z + nz]} rotation-y={slot.rotY} material={mat}>
      <planeGeometry args={[slot.w, slot.h]} />
    </mesh>
  );
}

export function StudyArt() {
  return (
    <group>
      {ART.map((s) => (
        <ArtPiece key={s.id} slot={s} />
      ))}
    </group>
  );
}
