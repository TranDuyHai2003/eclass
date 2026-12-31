"""Cắt các tấm tranh lớn thành từng ô nhỏ ở public/o-tranh (app phục vụ) để trang chỉ tải đúng ô cần dùng.
Trước đây một hộp bút ở Tiệm quà kéo theo cả tấm 343 KB. Chạy lại khi các tấm gốc ở public/world/studio đổi:
    python scripts/studio/cut-cells.py
"""
from pathlib import Path

from PIL import Image

root = Path(__file__).resolve().parents[2] / "public"
src, out = root / "world/studio", root / "o-tranh"
out.mkdir(exist_ok=True)


def save(im, name, q=86):
    im.save(out / f"{name}.webp", quality=q, method=6)


# Quà, vé (0-16) và nền bảng tên (26-32) của tấm Tiệm quà v2: 8 cột x 5 hàng, ô 400px
v2 = Image.open(src / "shop-v2.webp")
for i in [*range(17), *range(26, 33)]:
    x, y = i % 8 * 400, i // 8 * 400
    save(v2.crop((x, y, x + 400, y + 400)).resize((280, 280), Image.LANCZOS), f"qua-{i}")

# Đầu nhân vật: ô 332 x 272, giữ nguyên cỡ để khớp mặt nạ tóc, mắt
heads = Image.open(src / "char-heads.webp")
for i in range(heads.width // 332):
    save(heads.crop((i * 332, 0, i * 332 + 332, 272)), f"dau-{i}", 90)

# Mặt tròn của nhân vật mẫu: cùng công thức faceStyle (components/studio/Sprite.tsx)
items = Image.open(src / "items.webp")
w, h = items.width / 12, items.height / 4.916
for row in range(2):
    for i in range(8):
        x = (1.5 * i + 0.25) / 11 * (items.width - w)
        y = (row * 1.229 + 0.02) / 3.916 * (items.height - h)
        save(items.crop((round(x), round(y), round(x + w), round(y + h))), f"mat-{row}-{i}")
