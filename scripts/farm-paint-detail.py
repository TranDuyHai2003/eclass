"""Texture CHI TIẾT vẽ tay riêng của Làng Bến Mây (components/world/scene/farm/farmDetail.ts).

Nguồn: ảnh Codex sinh (màu, 1024²) trong blender-src/farm-detail/ (gitignore; brief: BRIEF.md cùng thư mục):
  soil_paint.png  bark_paint.png  leaf_paint.png  thatch_paint.png  rooftile_paint.png
Kết quả: public/world/farm/tex/<loại>.webp — ảnh XÁM 512², lặp liền, trung bình 0,5 (cùng cách xử lý với scripts/world-paint-detail.py:
bỏ dải sáng tối thấp tần, trộn 4 bản nếu mép chưa liền, chuẩn hoá độ lệch chuẩn).
Dùng: python scripts/farm-paint-detail.py   (FARM_PAINT_SRC=<thư mục nguồn> nếu chạy từ worktree khác)
"""
import os
import runpy
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = Path(os.environ.get("FARM_PAINT_SRC") or ROOT / "blender-src/farm-detail")
OUT = ROOT / "public/world/farm/tex"
LIB = runpy.run_path(str(ROOT / "scripts/world-paint-detail.py"), run_name="lib")

# loại → độ lệch chuẩn đích quanh 0,5
KINDS = {"soil": 0.16, "bark": 0.17, "leaf": 0.16, "thatch": 0.15, "rooftile": 0.17}


def build(kind: str, sd: float):
    src = SRC / f"{kind}_paint.png"
    if not src.exists():
        print("thiếu", src)
        return
    a = LIB["lum"](src)
    r0 = LIB["seam_ratio"](a)
    a = a - 0.75 * (LIB["blur"](a, 90) - a.mean())
    if r0 > 1.6:
        a = LIB["make_tileable"](a)
    a = (a - a.mean()) / max(a.std(), 1e-6) * sd + 0.5
    a = np.clip(a, 0.0, 1.0)
    im = Image.fromarray((a * 255 + 0.5).astype(np.uint8), "L").resize((512, 512), Image.LANCZOS)
    OUT.mkdir(parents=True, exist_ok=True)
    dst = OUT / f"{kind}.webp"
    im.save(dst, "WEBP", quality=84, method=6)
    print(f"{kind:9s} nối={r0:4.2f}  {dst.stat().st_size // 1024} KB")


if __name__ == "__main__":
    for k, sd in KINDS.items():
        build(k, sd)
