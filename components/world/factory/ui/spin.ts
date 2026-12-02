/** góc cộng dồn của mũi tên nút Xoay (độ, ui/TurnButton): quay theo chiều ngắn nhất, không xoay ngược cả vòng khi 270° → 0°. Thuần. */
export function spinDeg(prevDeg: number, prevSd: number, sd: number): number {
  const step = (sd - prevSd + 4) & 3;
  return prevDeg + (step === 3 ? -90 : step * 90);
}
