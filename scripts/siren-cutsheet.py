"""Atlas hình cắt giấy nền XANH LÁ (#00FF00) cho Mê cung Hoạ âm — giai đoạn 3 (docs/ai-reviews/siren-witch/PHASE2_PLAN.md §12).

Nguồn sinh bằng Codex (tranh khắc + giấy cắt dán, nguyên bản), gitignored:
  far → blender-src/siren-src/zones_far/   (BRIEF.md: mốc xa ba lớp chân trời + cây vĩ + chim giấy + mây giấy)
  ktr → blender-src/siren-src/witches/khoangtru/ (BRIEF.md: dải giấy khắc, gợn mép, Nêm Biên Độ, Vạch Đảo Pha, đường may)
Dùng: python scripts/siren-cutsheet.py far|ktr [thư-mục-nguồn]
  - mỗi <tên>.png: tách nền xanh theo SẮC ĐỘ (g trội hẳn r, b) → trong suốt, khử viền xanh, mép mềm 1 px, cắt sát khung;
  - xếp vào atlas 4 × 4 (ô 512 px, lề 8 px) → public/world/siren/<…>.webp;
  - sinh bảng khung uv + tỉ lệ thật → lib/world/<…>.ts (đừng sửa tay).
"""
import sys
from pathlib import Path

from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
PRESETS = {
    "far": {
        "src": "blender-src/siren-src/zones_far",
        "out": "public/world/siren/zones_far.webp",
        "ts": "lib/world/zones/farAtlas.ts",
        "const": "FAR",
        "doc": "mốc xa (ba lớp chân trời) + cây vĩ + chim giấy + mây giấy của các khu",
        "names": ["lidsail", "lighthouse", "whale", "standisland", "chairstack", "vending", "clockstair", "speaker",
                  "forkobelisk", "gramophone", "hourglass", "mesa", "bow", "bird_a", "bird_b", "cloud"],
    },
    "ktr": {
        "src": "blender-src/siren-src/witches/khoangtru",
        "out": "public/world/siren/witches/khoangtru.webp",
        "ts": "lib/world/witchKhoangTruAtlas.ts",
        "const": "KTR_CUT",
        "doc": "bộ phận phù thuỷ Khoảng Trừ (dải giấy khắc, gợn mép lật hình, Nêm Biên Độ, Vạch Đảo Pha, đường may)",
        "names": ["strip_teal", "strip_rose", "strip_paper", "ripple_0", "ripple_1", "ripple_2", "ripple_3",
                  "wedge_a", "wedge_b", "mark_a", "mark_b", "seam"],
    },
}
CELL = 512
PAD = 8
GRID = 4
S = CELL * GRID


def key(path: Path) -> Image.Image:
    im = Image.open(path).convert("RGBA")
    px = im.load()
    W, H = im.size
    for y in range(H):
        for x in range(W):
            r, g, b, _ = px[x, y]
            m = max(r, b)
            k = (g - m - 40) / 90.0
            if k >= 1:
                px[x, y] = (0, 0, 0, 0)
            elif k > 0:
                px[x, y] = (r, min(g, m), b, int(255 * (1 - k)))
            elif g > m:
                px[x, y] = (r, m + (g - m) // 3, b, 255)
    a = im.getchannel("A").filter(ImageFilter.GaussianBlur(0.7))
    im.putalpha(a)
    bbox = a.point(lambda v: 255 if v > 24 else 0).getbbox()
    return im.crop(bbox)


def main() -> None:
    preset = PRESETS[sys.argv[1] if len(sys.argv) > 1 else "far"]
    src = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / preset["src"]
    atlas = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    rects = []
    for i, name in enumerate(preset["names"]):
        part = key(src / f"{name}.png")
        w, h = part.size
        k = min((CELL - 2 * PAD) / w, (CELL - 2 * PAD) / h)
        nw, nh = max(1, round(w * k)), max(1, round(h * k))
        part = part.resize((nw, nh), Image.LANCZOS)
        cx, cy = (i % GRID) * CELL, (i // GRID) * CELL
        ox, oy = cx + (CELL - nw) // 2, cy + (CELL - nh) // 2
        atlas.alpha_composite(part, (ox, oy))
        rects.append((name, ox / S, 1 - (oy + nh) / S, (ox + nw) / S, 1 - oy / S, w / h))
        print(f"{i:2d} {name:14s} {w}x{h} -> {nw}x{nh}")
    out = ROOT / preset["out"]
    out.parent.mkdir(parents=True, exist_ok=True)
    # màu nền dưới alpha = xám ấm (mip xa không ám đen / xanh)
    bg = Image.new("RGBA", (S, S), (190, 170, 150, 0))
    bg.alpha_composite(atlas)
    bg.save(out, "WEBP", quality=84, method=6, exact=True)
    print(out, out.stat().st_size // 1024, "KB")
    ts = ROOT / preset["ts"]
    C = preset["const"]
    lines = [
        "// SINH TỰ ĐỘNG bởi scripts/siren-cutsheet.py — đừng sửa tay.",
        f"/** Khung uv (u0, v0, u1, v1 — v từ dưới lên) + tỉ lệ rộng / cao thật: {preset['doc']}",
        f" * (atlas {preset['out'].replace('public/world/', '')}; nguồn Codex: {preset['src']}/BRIEF.md) */",
        f"export const {C}_ATLAS = \"{preset['out'].replace('public/world/', '')}\";",
        f"export const {C} = {{",
    ]
    for name, u0, v0, u1, v1, asp in rects:
        lines.append(f"  {name}: {{ uv: [{u0:.5f}, {v0:.5f}, {u1:.5f}, {v1:.5f}] as const, aspect: {asp:.4f} }},")
    lines.append("} as const;")
    lines.append(f"export type {C.title().replace('_', '')}Name = keyof typeof {C};")
    ts.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(ts)


if __name__ == "__main__":
    main()
