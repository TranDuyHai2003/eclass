/**
 * Thư khố — ký hiệu của cơ quan hư cấu "Phòng Đối soát" (nguyên bản, không dùng tên / biểu tượng của SCP hay tác phẩm khác):
 *  • biển men trên Cửa bàn giao (ngoài sân Bất Khả và các cửa niêm phong trong Thư khố);
 *  • thẻ sổ giấy Người thủ thư cầm (dòng kẻ sổ + dấu đối soát).
 * Biểu tượng: vòng tròn, hai dòng kẻ sổ song song và một dấu tích nối hai dòng — "hai bản ghi khớp nhau".
 * Vẽ canvas một lần (không thêm tài sản public/world).
 */
import * as THREE from "three";

function emblem(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, ink: string) {
  g.save();
  g.strokeStyle = ink;
  g.lineCap = "round";
  g.lineWidth = r * 0.1;
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.stroke();
  g.lineWidth = r * 0.09;
  for (const dy of [-0.3, 0.3]) {
    g.beginPath();
    g.moveTo(cx - r * 0.58, cy + dy * r);
    g.lineTo(cx + r * 0.58, cy + dy * r);
    g.stroke();
  }
  g.lineWidth = r * 0.14;
  g.beginPath();
  g.moveTo(cx - r * 0.32, cy - r * 0.02);
  g.lineTo(cx - r * 0.06, cy + r * 0.3);
  g.lineTo(cx + r * 0.42, cy - r * 0.52);
  g.stroke();
  g.restore();
}

function stains(g: CanvasRenderingContext2D, W: number, H: number, seed: number) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 18; k++) {
    g.fillStyle = `rgba(${70 + rnd() * 40},${55 + rnd() * 25},30,${0.04 + rnd() * 0.08})`;
    const r = 6 + rnd() * 34;
    g.beginPath();
    g.ellipse(rnd() * W, rnd() * H, r, r * (0.3 + rnd()), rnd() * 3, 0, Math.PI * 2);
    g.fill();
  }
}

/** biển men "PHÒNG ĐỐI SOÁT · CỬA BÀN GIAO" (song ngữ, chữ Việt to) */
export function plaqueTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 384;
  const g = c.getContext("2d");
  if (!g) return null;
  const W = c.width;
  const H = c.height;
  g.fillStyle = "#d9d3c2";
  g.fillRect(0, 0, W, H);
  g.strokeStyle = "#1f2c3a";
  g.lineWidth = 14;
  g.strokeRect(12, 12, W - 24, H - 24);
  g.lineWidth = 3;
  g.strokeRect(30, 30, W - 60, H - 60);
  emblem(g, W / 2, 110, 58, "#1f2c3a");
  g.fillStyle = "#1f2c3a";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = "bold 46px Arial, 'Noto Sans', sans-serif";
  g.fillText("PHÒNG ĐỐI SOÁT", W / 2, 210);
  g.font = "bold 30px Arial, 'Noto Sans', sans-serif";
  g.fillText("CỬA BÀN GIAO · BG-07", W / 2, 262);
  g.font = "20px Arial, 'Noto Sans', sans-serif";
  g.globalAlpha = 0.75;
  g.fillText("RECONCILIATION OFFICE · HANDOVER DOOR", W / 2, 306);
  g.globalAlpha = 1;
  stains(g, W, H, 17);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** thẻ sổ giấy (dòng kẻ, cột số, dấu đối soát đỏ son) */
export function ledgerCardTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 352;
  const g = c.getContext("2d");
  if (!g) return null;
  const W = c.width;
  const H = c.height;
  g.fillStyle = "#e8dfc6";
  g.fillRect(0, 0, W, H);
  g.strokeStyle = "rgba(40,60,90,0.55)";
  g.lineWidth = 2;
  for (let y = 70; y < H - 20; y += 26) {
    g.beginPath();
    g.moveTo(16, y);
    g.lineTo(W - 16, y);
    g.stroke();
  }
  g.strokeStyle = "rgba(150,40,30,0.6)";
  g.beginPath();
  g.moveTo(70, 50);
  g.lineTo(70, H - 20);
  g.stroke();
  g.fillStyle = "rgba(30,30,40,0.7)";
  g.font = "16px 'Courier New', monospace";
  let s = 5;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let y = 64; y < H - 30; y += 26) {
    g.fillText(String(100 + Math.floor(rnd() * 900)), 22, y);
    g.fillRect(84, y - 8, 40 + rnd() * 110, 3);
  }
  g.fillStyle = "#1f2c3a";
  g.font = "bold 20px Arial, sans-serif";
  g.fillText("ĐỐI SOÁT", 18, 32);
  emblem(g, W - 52, H - 56, 34, "rgba(160,40,30,0.85)");
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** vị trí biển trên mô-đun cửa (toạ độ cục bộ mô-đun: mặt khung bê tông z = −1,7; lỗ cửa |x| ≤ 0,8; sọc khung |x| ≤ 1,02) */
export const PLAQUE = { x: 1.48, y: 1.62, z: -1.688, w: 0.6, h: 0.45 } as const;

/** hình học biển: mặt phẳng quay về +z (về ô mở), đã dời tới chỗ đặt trong mô-đun */
export function plaqueGeometry(): THREE.PlaneGeometry {
  const g = new THREE.PlaneGeometry(PLAQUE.w, PLAQUE.h);
  g.translate(PLAQUE.x, PLAQUE.y, PLAQUE.z);
  return g;
}
