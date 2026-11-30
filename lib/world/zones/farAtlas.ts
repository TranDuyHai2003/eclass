// SINH TỰ ĐỘNG bởi scripts/siren-cutsheet.py — đừng sửa tay.
/** Khung uv (u0, v0, u1, v1 — v từ dưới lên) + tỉ lệ rộng / cao thật: mốc xa (ba lớp chân trời) + cây vĩ + chim giấy + mây giấy của các khu
 * (atlas siren/zones_far.webp; nguồn Codex: blender-src/siren-src/zones_far/BRIEF.md) */
export const FAR_ATLAS = "siren/zones_far.webp";
export const FAR = {
  lidsail: { uv: [0.02588, 0.75391, 0.22412, 0.99609] as const, aspect: 0.8183 },
  lighthouse: { uv: [0.33740, 0.75391, 0.41211, 0.99609] as const, aspect: 0.3094 },
  whale: { uv: [0.50391, 0.82666, 0.74609, 0.92334] as const, aspect: 2.5030 },
  standisland: { uv: [0.78125, 0.75391, 0.96826, 0.99609] as const, aspect: 0.7720 },
  chairstack: { uv: [0.09961, 0.50391, 0.14990, 0.74609] as const, aspect: 0.2071 },
  vending: { uv: [0.33545, 0.50391, 0.41406, 0.74609] as const, aspect: 0.3240 },
  clockstair: { uv: [0.57910, 0.50391, 0.67090, 0.74609] as const, aspect: 0.3780 },
  speaker: { uv: [0.81836, 0.50391, 0.93115, 0.74609] as const, aspect: 0.4659 },
  forkobelisk: { uv: [0.07373, 0.25391, 0.17627, 0.49609] as const, aspect: 0.4234 },
  gramophone: { uv: [0.25391, 0.29053, 0.49609, 0.45996] as const, aspect: 1.4296 },
  hourglass: { uv: [0.55371, 0.25391, 0.69580, 0.49609] as const, aspect: 0.5866 },
  mesa: { uv: [0.75391, 0.33105, 0.99609, 0.41895] as const, aspect: 2.7550 },
  bow: { uv: [0.00391, 0.10889, 0.24609, 0.14111] as const, aspect: 7.5321 },
  bird_a: { uv: [0.25391, 0.03613, 0.49609, 0.21387] as const, aspect: 1.3643 },
  bird_b: { uv: [0.50391, 0.02832, 0.74609, 0.22217] as const, aspect: 1.2504 },
  cloud: { uv: [0.75391, 0.07861, 0.99609, 0.17188] as const, aspect: 2.5981 },
} as const;
export type FarName = keyof typeof FAR;
