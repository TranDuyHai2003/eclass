// SINH TỰ ĐỘNG bởi scripts/siren-cutsheet.py — đừng sửa tay.
/** Khung uv (u0, v0, u1, v1 — v từ dưới lên) + tỉ lệ rộng / cao thật: bộ phận phù thuỷ Khoảng Trừ (dải giấy khắc, gợn mép lật hình, Nêm Biên Độ, Vạch Đảo Pha, đường may)
 * (atlas siren/witches/khoangtru.webp; nguồn Codex: blender-src/siren-src/witches/khoangtru/BRIEF.md) */
export const KTR_CUT_ATLAS = "siren/witches/khoangtru.webp";
export const KTR_CUT = {
  strip_teal: { uv: [0.00391, 0.85449, 0.24609, 0.89551] as const, aspect: 5.9275 },
  strip_rose: { uv: [0.25391, 0.85498, 0.49609, 0.89551] as const, aspect: 5.9708 },
  strip_paper: { uv: [0.50391, 0.85449, 0.74609, 0.89551] as const, aspect: 5.9275 },
  ripple_0: { uv: [0.75391, 0.85449, 0.99609, 0.89551] as const, aspect: 5.9275 },
  ripple_1: { uv: [0.00391, 0.60449, 0.24609, 0.64551] as const, aspect: 5.9275 },
  ripple_2: { uv: [0.25391, 0.60498, 0.49609, 0.64502] as const, aspect: 6.0147 },
  ripple_3: { uv: [0.50391, 0.60498, 0.74609, 0.64551] as const, aspect: 5.9635 },
  wedge_a: { uv: [0.75391, 0.55762, 0.99609, 0.69238] as const, aspect: 1.7952 },
  wedge_b: { uv: [0.00391, 0.30664, 0.24609, 0.44385] as const, aspect: 1.7629 },
  mark_a: { uv: [0.33594, 0.25391, 0.41357, 0.49609] as const, aspect: 0.3200 },
  mark_b: { uv: [0.58594, 0.25391, 0.66357, 0.49609] as const, aspect: 0.3200 },
  seam: { uv: [0.75391, 0.36328, 0.99609, 0.38721] as const, aspect: 10.1358 },
} as const;
export type KtrCutName = keyof typeof KTR_CUT;
