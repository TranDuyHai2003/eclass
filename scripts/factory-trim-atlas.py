"""
Quần đảo Mạch Nguồn — ghép ATLAS TRIM vẽ tay (art lượt 2, docs/ai-reviews/factory-map/PLAN.md "Art lượt 2").

Nguồn: ảnh Codex vẽ tay (painted, không ảnh chụp, thiết kế gốc) trong blender-src/factory/tex_src/trim/ (git-ignored; brief ở BRIEF.md
cùng thư mục):  t_metal_paint, t_metal_bare, t_grating, t_tread, t_rubber, t_hazard (lát liền), t_decals (4 × 2 ký hiệu, nền trong
suốt hoặc #FF00FF).

    python scripts/factory-trim-atlas.py [thư_mục_nguồn] [public/world/factory/tex]

Kết quả: tex/trim_atlas.webp 1024² RGBA, 4×4 ô 256² (thứ tự = TRIM trong scripts/factory-models.py):
  hàng 0: sơn mòn mép · thép chải · lưới thép sàn · thép chống trượt     (ô ĐIỀU BIẾN: xám, trung bình TUYẾN TÍNH 0,5)
  hàng 1: cao su băng (điều biến) · sọc cảnh báo (màu) · vết bẩn (điều biến) · dự phòng
  hàng 2: số hiệu stencil 01–04 (alpha)   hàng 3: ký hiệu kho · chia luồng · tay gắp · bến nhận (alpha)
Atlas nạp với SRGBColorSpace (vì decal có màu) → ô điều biến được MÃ HOÁ sRGB sao cho sau giải mã trung bình đúng 0,5 tuyến tính.
Lát liền: nếu mép trái / phải hoặc trên / dưới lệch nhiều, trộn với bản dịch nửa ảnh qua mặt nạ chữ thập (giữ giữa ảnh gốc).
"""
import os
import sys

import numpy as np
from PIL import Image

SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.join("blender-src", "factory", "tex_src", "trim")
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join("public", "world", "factory", "tex")
CELL = 256


def load(name):
    for ext in (".png", ".jpg", ".webp"):
        p = os.path.join(SRC, name + ext)
        if os.path.exists(p):
            return Image.open(p)
    raise FileNotFoundError(os.path.join(SRC, name))


def seam_err(a):
    return float(np.mean(np.abs(a[:, 0] - a[:, -1])) + np.mean(np.abs(a[0, :] - a[-1, :])))


def make_tileable(a):
    """trộn với bản dịch nửa ảnh: giữa = ảnh gốc, mép = bản dịch (liền qua biên)"""
    if seam_err(a) < 0.04:
        return a
    h, w = a.shape[:2]
    off = np.roll(np.roll(a, h // 2, 0), w // 2, 1)
    yy, xx = np.mgrid[0:h, 0:w]
    dx = np.minimum(xx, w - 1 - xx) / (w / 2)
    dy = np.minimum(yy, h - 1 - yy) / (h / 2)
    m = np.clip(np.minimum(dx, dy) * 3.0, 0, 1)
    m = m * m * (3 - 2 * m)
    if a.ndim == 3:
        m = m[..., None]
    return a * m + off * (1 - m)


def lin2srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, 12.92 * x, 1.055 * np.power(x, 1 / 2.4) - 0.055)


def srgb2lin(x):
    return np.where(x <= 0.04045, x / 12.92, np.power((x + 0.055) / 1.055, 2.4))


def mod_cell(name, contrast=0.16, gamma=1.0):
    """ô điều biến: xám tuyến tính, trung bình 0,5, độ lệch chuẩn ≈ contrast → mã hoá sRGB"""
    im = load(name).convert("RGB").resize((CELL, CELL), Image.LANCZOS)
    a = srgb2lin(np.asarray(im, dtype=np.float64) / 255.0)
    g = a @ np.array([0.2126, 0.7152, 0.0722])
    g = make_tileable(g)
    g = np.power(np.clip(g, 1e-4, 1), gamma)
    sd = float(np.std(g)) or 1.0
    g = 0.5 + (g - float(np.mean(g))) * (contrast / sd)
    g = np.clip(g, 0.02, 0.98)
    s = lin2srgb(g)
    rgb = np.repeat((s * 255 + 0.5).astype(np.uint8)[..., None], 3, axis=2)
    return np.dstack([rgb, np.full((CELL, CELL), 255, np.uint8)])


def color_cell(name):
    im = load(name).convert("RGB").resize((CELL, CELL), Image.LANCZOS)
    a = np.asarray(im, dtype=np.float64) / 255.0
    a = make_tileable(a)
    return np.dstack([(a * 255 + 0.5).astype(np.uint8), np.full((CELL, CELL), 255, np.uint8)])


def decal_cells(name, cols=4, rows=2, margin=22):
    im = load(name).convert("RGBA")
    a = np.asarray(im).astype(np.float64)
    if a[..., 3].min() > 250:
        # nền #FF00FF: alpha theo khoảng cách màu tới magenta
        d = np.sqrt((a[..., 0] - 255) ** 2 + a[..., 1] ** 2 + (a[..., 2] - 255) ** 2)
        a[..., 3] = np.clip((d - 60) / 60, 0, 1) * 255
    H, W = a.shape[:2]
    out = []
    for r in range(rows):
        for c in range(cols):
            sub = a[r * H // rows:(r + 1) * H // rows, c * W // cols:(c + 1) * W // cols]
            al = sub[..., 3] > 40
            if not al.any():
                out.append(np.zeros((CELL, CELL, 4), np.uint8))
                continue
            ys, xs = np.where(al)
            sub = sub[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
            h, w = sub.shape[:2]
            k = (CELL - 2 * margin) / max(h, w)
            img = Image.fromarray(sub.astype(np.uint8), "RGBA").resize((max(1, round(w * k)), max(1, round(h * k))), Image.LANCZOS)
            cell = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
            cell.paste(img, ((CELL - img.width) // 2, (CELL - img.height) // 2))
            arr = np.asarray(cell).copy()
            # mép trong suốt mang màu của nét gần nhất (tránh viền đen khi lọc tuyến tính / mipmap)
            m = arr[..., 3] > 0
            if m.any():
                mean = arr[m][:, :3].mean(0)
                arr[~m, :3] = mean.astype(np.uint8)
            out.append(arr)
    return out


def main():
    os.makedirs(OUT, exist_ok=True)
    cells = [
        mod_cell("t_metal_paint", 0.15),
        mod_cell("t_metal_bare", 0.11),
        mod_cell("t_grating", 0.3, gamma=1.3),
        mod_cell("t_tread", 0.14),
        mod_cell("t_rubber", 0.16),
        color_cell("t_hazard"),
        mod_cell("t_metal_paint", 0.08),
        mod_cell("t_metal_bare", 0.08),
    ] + decal_cells("t_decals")
    atlas = np.zeros((CELL * 4, CELL * 4, 4), np.uint8)
    for i, c in enumerate(cells[:16]):
        r, k = divmod(i, 4)
        atlas[r * CELL:(r + 1) * CELL, k * CELL:(k + 1) * CELL] = c
    p = os.path.join(OUT, "trim_atlas.webp")
    Image.fromarray(atlas, "RGBA").save(p, "WEBP", quality=88, method=6, exact=True)
    print(f"trim_atlas.webp 1024×1024  {os.path.getsize(p) / 1024:.1f} KiB")


if __name__ == "__main__":
    main()
