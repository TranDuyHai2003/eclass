"""Texture CHI TIẾT vẽ tay dùng chung cho mọi map (components/world/fx/paintDetail.ts).

Nguồn: ảnh Codex sinh (màu, 1024²) trong blender-src/tex-detail/{a,b}/ (gitignore; brief: BRIEF.md cùng thư mục):
  a/ marble_paint.png  wood_paint.png  rock_paint.png  metal_paint.png
  b/ plaster_paint.png cloth_paint.png tile_paint.png  panel_paint.png
Kết quả: public/world/fx/tex/paint/<loại>.webp — ảnh XÁM 1024², lặp liền, trung bình 0,5 (= không đổi màu khi nhân),
độ lệch chuẩn chuẩn hoá theo loại (shader nhân biên độ riêng).

Xử lý:
  1. độ sáng (Rec.709) → bỏ dải sáng tối rất thấp tần (ánh sáng lỡ vẽ vào ảnh, lộ ô lặp) bằng trừ mờ Gauss lớn;
  2. nếu mép ảnh nguồn chưa liền: trộn 4 bản dịch nửa ô (mỗi bản có trọng số triệt tiêu đúng trên đường nối của nó),
     trộn giữ phương sai (Heitz–Neyret 2018) → không bạc màu ở vùng trộn;
  3. chuẩn hoá trung bình / độ lệch chuẩn, kẹp 0…1, WebP xám.
Ảnh riêng của Làng Bến Mây (FARM_KINDS) → public/world/farm/tex/<loại>.webp (512², gói vào texture chi tiết farmDetail.ts):
  plank: blender-src/farm-house/plank_paint.png (brief: BRIEF.md cùng thư mục) — ván ghép đinh của Nhà Vá Gió v2.
Dùng: python scripts/world-paint-detail.py [tên ...]   ·   python scripts/world-paint-detail.py plank
"""
import os
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = Path(os.environ.get("PAINT_SRC") or ROOT / "blender-src/tex-detail")  # worktree: PAINT_SRC=<repo chính>/blender-src/tex-detail
OUT = ROOT / "public/world/fx/tex/paint"

# loại → (thư mục nguồn, độ lệch chuẩn đích quanh 0,5, kích thước ra)
KINDS = {
    "marble": ("a", 0.15, 1024),
    "wood": ("a", 0.17, 1024),
    "rock": ("a", 0.17, 1024),
    "metal": ("a", 0.14, 1024),
    "plaster": ("b", 0.14, 1024),
    "cloth": ("b", 0.14, 1024),
    "tile": ("b", 0.17, 1024),
    "panel": ("b", 0.16, 1024),
}
# ảnh riêng của làng: loại → (thư mục nguồn dưới blender-src, độ lệch chuẩn, kích thước ra)
FARM_KINDS = {
    "plank": ("farm-house", 0.17, 512),
}
FARM_SRC = Path(os.environ.get("FARM_PAINT_SRC") or ROOT / "blender-src")
FARM_OUT = ROOT / "public/world/farm/tex"


def lum(path: Path) -> np.ndarray:
    a = np.asarray(Image.open(path).convert("RGB").resize((1024, 1024), Image.LANCZOS), dtype=np.float32) / 255.0
    return a[..., 0] * 0.2126 + a[..., 1] * 0.7152 + a[..., 2] * 0.0722


def blur(a: np.ndarray, r: float) -> np.ndarray:
    """mờ Gauss quấn mép (ảnh lặp) qua FFT"""
    h, w = a.shape
    fy = np.fft.fftfreq(h)[:, None]
    fx = np.fft.fftfreq(w)[None, :]
    g = np.exp(-2.0 * (np.pi * r) ** 2 * (fx * fx + fy * fy))
    return np.real(np.fft.ifft2(np.fft.fft2(a) * g)).astype(np.float32)


def seam_ratio(a: np.ndarray) -> float:
    """độ lệch tại đường nối (cột cuối → cột đầu) so với độ lệch giữa hai cột liền kề bên trong"""
    inner = np.mean(np.abs(np.diff(a, axis=1))) + np.mean(np.abs(np.diff(a, axis=0)))
    seam = np.mean(np.abs(a[:, 0] - a[:, -1])) + np.mean(np.abs(a[0] - a[-1]))
    return float(seam / max(inner, 1e-6))


def make_tileable(a: np.ndarray) -> np.ndarray:
    h, w = a.shape
    x = np.arange(w, dtype=np.float32) / w
    y = np.arange(h, dtype=np.float32) / h
    sx, cx = np.sin(np.pi * x) ** 2, np.cos(np.pi * x) ** 2
    sy, cy = np.sin(np.pi * y) ** 2, np.cos(np.pi * y) ** 2
    m = a.mean()
    copies = [
        (a, np.outer(sy, sx)),
        (np.roll(a, w // 2, 1), np.outer(sy, cx)),
        (np.roll(a, h // 2, 0), np.outer(cy, sx)),
        (np.roll(np.roll(a, w // 2, 1), h // 2, 0), np.outer(cy, cx)),
    ]
    num = sum(wt * (c - m) for c, wt in copies)
    den = np.sqrt(sum(wt * wt for _, wt in copies))
    return m + num / den


def build(kind: str):
    farm = kind in FARM_KINDS
    sub, sd, size = FARM_KINDS[kind] if farm else KINDS[kind]
    src = (FARM_SRC if farm else SRC) / sub / f"{kind}_paint.png"
    if not src.exists():
        print("thiếu", src)
        return
    a = lum(src)
    r0 = seam_ratio(a)
    # bỏ dải sáng tối thấp tần (giữ 25% để còn mảng lớn kiểu vẽ tay)
    a = a - 0.75 * (blur(a, 90) - a.mean())
    if r0 > 1.6:
        a = make_tileable(a)
    a = (a - a.mean()) / max(a.std(), 1e-6) * sd + 0.5
    a = np.clip(a, 0.0, 1.0)
    im = Image.fromarray((a * 255 + 0.5).astype(np.uint8), "L")
    if size != 1024:
        im = im.resize((size, size), Image.LANCZOS)
    out = FARM_OUT if farm else OUT
    out.mkdir(parents=True, exist_ok=True)
    dst = out / f"{kind}.webp"
    im.save(dst, "WEBP", quality=82, method=6)
    print(f"{kind:8s} nối={r0:4.2f}{' → trộn 4 bản' if r0 > 1.6 else ''}  sau={seam_ratio(a):4.2f}  {dst.stat().st_size // 1024} KB")


if __name__ == "__main__":
    for k in sys.argv[1:] or KINDS:
        build(k)
