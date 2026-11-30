/**
 * Thoát kẹt: người chơi nằm TRONG vật cản (rơi / bay từ trên cao xuống lòng công trình, bị dịch chuyển vào tường…)
 * → điểm trống gần nhất: quét các vòng tròn đồng tâm bước 0,35 m (24 hướng, lệch pha mỗi vòng) tới maxR.
 */
export function nearestFree(blocked: (x: number, z: number, y: number) => boolean, x: number, z: number, y: number, maxR = 8): [number, number] | null {
  for (let r = 0.35; r <= maxR; r += 0.35)
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2 + r;
      const px = x + Math.cos(a) * r;
      const pz = z + Math.sin(a) * r;
      if (!blocked(px, pz, y)) return [px, pz];
    }
  return null;
}

/**
 * Một bước đi có va chạm: cả bước → trượt theo trục (dọc tường) → lệch hướng ±45° (70 % tốc độ). Bước lệch là phần mới (chơi thử mù
 * 1/12, farm): đứng trong hốc giữa tảng đá và bờ ao chỉ còn MỘT hướng chéo thoát được — đẩy cần thẳng xuống / sang ngang đều bị chặn
 * cả bước lẫn từng trục, nhân vật đứng im như kẹt cứng. Không lệch ±90° để tì thẳng vào tường phẳng vẫn đứng yên (không trôi ngang).
 * Trục có vận tốc 0 không tính là "trượt được" (trước: nhánh trục X "thành công" mà không đi đâu, chặn luôn nhánh khác).
 */
export function slideStep(
  blocked: ((x: number, z: number, y: number) => boolean) | undefined,
  x: number,
  z: number,
  y: number,
  vx: number,
  vz: number,
  dt: number,
): { x: number; z: number; vx: number; vz: number } {
  const free = (px: number, pz: number) => !blocked || !blocked(px, pz, y);
  if (free(x + vx * dt, z + vz * dt)) return { x: x + vx * dt, z: z + vz * dt, vx, vz };
  if (Math.abs(vx) > 1e-6 && free(x + vx * dt, z)) return { x: x + vx * dt, z, vx, vz: 0 };
  if (Math.abs(vz) > 1e-6 && free(x, z + vz * dt)) return { x, z: z + vz * dt, vx: 0, vz };
  for (const a of [Math.PI / 4, -Math.PI / 4]) {
    const c = Math.cos(a) * 0.7;
    const s = Math.sin(a) * 0.7;
    const rx = vx * c - vz * s;
    const rz = vx * s + vz * c;
    if (free(x + rx * dt, z + rz * dt)) return { x: x + rx * dt, z: z + rz * dt, vx: rx, vz: rz };
  }
  return { x, z, vx: 0, vz: 0 };
}
