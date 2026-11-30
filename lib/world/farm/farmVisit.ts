/**
 * Làng Bến Mây · F2 — cầu nối vòng chơi (farmSim) ↔ gói vườn trên dây (farmNet): đóng gói vườn của mình để bạn ghé, dựng lại ô
 * luống từ gói của người khác để vẽ, áp lượt "tưới hộ" của khách vào vườn thật (đúng luật tưới của farmSim, không tốn bình / sức
 * của chủ). Thuần, có test (tests/world/farmNet.test.ts).
 */
import { CROP_IDS, SEASON_DAYS, growHours, tileAt, type CropId, type FarmState, type Stage } from "./farmSim";
import { DEAD, WILT, type Garden, type WireTile } from "./farmNet";

export function packGarden(s: FarmState): Garden {
  const t: WireTile[] = [];
  for (const tile of s.tiles.slice(0, 160)) {
    const c = tile.crop;
    const crop = c ? CROP_IDS.indexOf(c.id) + 1 : 0;
    let stage = 0;
    let flags = tile.fert ? 1 : 0;
    if (c) {
      const f = c.g / growHours(c.id);
      stage = f >= 1 ? 5 : f >= 0.66 ? 4 : f >= 0.36 ? 3 : f >= 0.1 ? 2 : 1;
      if (c.wilt) flags |= WILT;
      if (c.dead) flags |= DEAD;
    }
    t.push([Math.round(tile.x * 2), Math.round(tile.z * 2), Math.round(Math.min(1, Math.max(0, tile.wet)) * 100), crop, stage, c ? c.q : 0, flags]);
  }
  return { day: s.day, min: Math.round(Math.min(26 * 60, s.min)), season: Math.floor(s.day / SEASON_DAYS) % 4, t };
}

/** ô luống để vẽ từ gói vườn của người khác (cùng dạng `CropTile` của farmLayout) */
export type ViewTile = { x: number; z: number; wet: boolean; moist: number; crop: CropId | null; state: Stage | null; fert: boolean; q: number };
export function gardenView(g: Garden): ViewTile[] {
  return g.t.map((r) => {
    const crop = r[3] ? CROP_IDS[r[3] - 1] : null;
    const state: Stage | null = !crop ? null : r[6] & DEAD ? "dead" : r[6] & WILT ? "wilt" : (String(Math.max(1, r[4])) as Stage);
    return { x: r[0] / 2, z: r[1] / 2, wet: r[2] > 0, moist: r[2] / 100, crop, state, fert: !!(r[6] & 1), q: r[5] };
  });
}

/** áp một lượt tưới hộ vào vườn thật: như `act(water)` nhưng không tốn bình / sức; trả "saved" nếu cứu được cây héo */
export function applyHelpWater(s: FarmState, x: number, z: number): { ok: boolean; saved: boolean } {
  const t = tileAt(s, x, z);
  if (!t || !t.crop || t.crop.dead) return { ok: false, saved: false };
  t.wet = 1;
  t.crop.dry = 0;
  let saved = false;
  if (t.crop.wilt) {
    t.crop.wilt = false;
    t.crop.q = Math.max(0, t.crop.q - 1);
    s.today.saved++;
    saved = true;
  }
  return { ok: true, saved };
}
