"""
Quần đảo Mạch Nguồn — texture nhỏ cho bộ model giai đoạn 1 (tạo thủ tục, tất định, liền biên).

    python scripts/factory-textures.py [public/world/factory/tex]

Cần numpy + Pillow (có WebP). Mọi ảnh là sản phẩm gốc của script này (không dùng ảnh ngoài).
Liền biên: nhiễu lọc trong miền tần số (FFT) nên tự tuần hoàn; vật rời (sỏi, vệt) vẽ cả bản dịch ±kích thước.
Kết quả (xem docs/ai-reviews/factory-map/PLAN.md §Giai đoạn 1 — model):
  paint_grain.webp    256²  sần sơn lì (xám quanh 0,5 → nhân vào màu đỉnh)
  belt_rubber.webp    256²  cao su băng: sọc đúc dọc U, gợn nhẹ
  terrace_basalt.webp 512²  đá tầng basalt hai tần số, khe nứt đứng
  sand_gravel.webp    256²  cát sáng + sỏi rời thưa
  factory_floor.webp  256²  sàn xưởng: mảng vá tần thấp, khe tấm mờ
  water_foam.webp     256²  R = gợn, G = vệt bọt, B = gợn thứ hai (dịch pha)
  leaf_atlas.webp     256²  2×2: ba cụm lá bản rộng + một túm cỏ, alpha cắt
  decal_atlas.webp    512²  4×4: ký hiệu công nghiệp gốc (thứ tự = DECAL trong scripts/factory-models.py)
  fx_steam_dust.webp  256²  4×4: 8 mảng hơi + 8 mảng bụi (alpha mềm)
"""
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join("public", "world", "factory", "tex")
os.makedirs(OUT, exist_ok=True)
RNG = np.random.default_rng(20261129)


def save(img, name, q=88, lossless=False):
    p = os.path.join(OUT, name)
    img.save(p, "WEBP", quality=q, method=6, lossless=lossless, exact=True)
    print(f"{name:22s} {img.size[0]}×{img.size[1]}  {os.path.getsize(p) / 1024:6.1f} KiB")


def fnoise(n, f0, f1, seed=None, aniso=(1.0, 1.0)):
    """nhiễu tuần hoàn dải tần [f0, f1] (chu kỳ / ảnh), chuẩn hoá về [-1, 1]"""
    r = np.random.default_rng(seed) if seed is not None else RNG
    w = r.standard_normal((n, n))
    F = np.fft.fft2(w)
    fy = np.fft.fftfreq(n)[:, None] * n * aniso[1]
    fx = np.fft.fftfreq(n)[None, :] * n * aniso[0]
    rr = np.sqrt(fx * fx + fy * fy)
    band = np.exp(-((np.log(rr + 1e-6) - math.log(math.sqrt(f0 * f1))) ** 2) / (2 * (math.log(f1 / f0) / 2 + 0.3) ** 2))
    band[0, 0] = 0
    out = np.real(np.fft.ifft2(F * band))
    out /= np.abs(out).max() + 1e-9
    return out


def bleed(a, iters=12):
    """loang màu điểm đặc ra vùng trong suốt (giữ alpha) → lọc tuyến tính / mipmap không kéo viền đen"""
    rgb_ = a[..., :3].astype(np.float32)
    have = a[..., 3] > 0
    for _ in range(iters):
        acc = np.zeros_like(rgb_)
        cnt = np.zeros(have.shape, np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            h = np.roll(np.roll(have, dy, 0), dx, 1)
            acc += np.roll(np.roll(rgb_, dy, 0), dx, 1) * h[..., None]
            cnt += h
        new = (~have) & (cnt > 0)
        rgb_[new] = acc[new] / cnt[new][:, None]
        have = have | new
    out = a.copy()
    out[..., :3] = np.clip(rgb_, 0, 255).astype(np.uint8)
    return out


def to_img(a, mode="L"):
    return Image.fromarray(np.clip(a * 255 + 0.5, 0, 255).astype(np.uint8), mode)


def rgb(h):
    h = h.lstrip("#")
    return np.array([int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)])


# ───────── sơn kim loại ─────────
def paint_grain(n=256):
    a = 0.5 + 0.06 * fnoise(n, 30, 90, 1) + 0.035 * fnoise(n, 3, 8, 2) + 0.02 * fnoise(n, 90, 128, 3)
    save(to_img(a).convert("RGB"), "paint_grain.webp")


# ───────── cao su băng ─────────
def belt_rubber(n=256):
    u = np.arange(n)[None, :].repeat(n, 0)
    v = np.arange(n)[:, None].repeat(n, 1)
    # sọc đúc chạy dọc U (hướng băng) — 16 sọc, có rãnh tối
    ribs = 0.5 + 0.5 * np.cos(v / n * TAU * 16)
    ribs = np.clip((ribs - 0.15) * 1.6, 0, 1) ** 0.6
    base = 0.20 + 0.05 * ribs + 0.025 * fnoise(n, 8, 40, 4, aniso=(0.3, 1.0)) + 0.012 * fnoise(n, 60, 128, 5)
    wear = 0.03 * np.clip(fnoise(n, 2, 5, 6), 0, 1)
    a = base + wear
    col = np.stack([a * 0.92, a * 0.96, a * 1.06], -1)
    save(Image.fromarray(np.clip(col * 255, 0, 255).astype(np.uint8), "RGB"), "belt_rubber.webp")


TAU = math.tau


# ───────── đá tầng basalt ─────────
def terrace_basalt(n=512):
    y = np.arange(n)[:, None].repeat(n, 1) / n
    x = np.arange(n)[None, :].repeat(n, 0) / n
    warp = 0.018 * fnoise(n, 2, 5, 7)
    r = np.random.default_rng(8)
    nb = 7  # tầng lớn (tần số 1)
    yy = (y + warp) % 1.0
    band = np.floor(yy * nb).astype(int) % nb
    fy = (yy * nb) % 1.0
    lv = r.uniform(-0.12, 0.12, nb)
    a = 0.55 + lv[band]
    a -= 0.20 * np.clip(1 - fy / 0.07, 0, 1) ** 2  # khe tầng tối ở mép dưới mỗi tầng
    a += 0.08 * np.clip(1 - np.abs(fy - 0.14) / 0.06, 0, 1)  # gờ sáng ngay trên khe
    # khớp cột đứng, lệch theo từng tầng
    joints = np.zeros_like(a)
    for k in range(nb):
        for j in range(r.integers(3, 6)):
            xc = r.uniform(0, 1)
            dx = np.abs(((x - xc + 0.5) % 1.0) - 0.5)
            joints = np.maximum(joints, np.where(band == k, np.clip(1 - dx / 0.004, 0, 1), 0))
    a -= 0.16 * joints
    a += 0.05 * (0.5 + 0.5 * np.sin((yy * 23 + 0.02 * fnoise(n, 6, 14, 9)) * TAU))  # vân mảnh (tần số 2)
    a += 0.05 * fnoise(n, 40, 160, 10) + 0.06 * np.clip(fnoise(n, 3, 7, 11), 0, 1)
    c0, c1 = rgb("#414957"), rgb("#ABB5B6")
    col = c0[None, None, :] + (c1 - c0)[None, None, :] * np.clip(a, 0, 1)[..., None]
    save(Image.fromarray(np.clip(col * 255, 0, 255).astype(np.uint8), "RGB"), "terrace_basalt.webp", q=85)


def blobs(img_arr, pts, n, draw_fn):
    """vẽ vật rời tuần hoàn (vẽ ở cả 9 bản dịch)"""
    im = Image.fromarray(img_arr)
    d = ImageDraw.Draw(im)
    for p in pts:
        for dx in (-n, 0, n):
            for dy in (-n, 0, n):
                draw_fn(d, p, dx, dy)
    return np.asarray(im)


# ───────── cát và sỏi ─────────
def sand_gravel(n=256):
    s = 4
    N = n * s
    base = 0.5 + 0.18 * fnoise(N, 60, 300, 11) + 0.08 * fnoise(N, 4, 12, 12)
    c0, c1 = rgb("#C4A877"), rgb("#EBDDB4")
    col = c0[None, None, :] + (c1 - c0)[None, None, :] * np.clip(base, 0, 1)[..., None]
    arr = np.clip(col * 255, 0, 255).astype(np.uint8)
    r = np.random.default_rng(13)
    pts = [(r.uniform(0, N), r.uniform(0, N), r.uniform(5, 14) * s, r.uniform(0, 1)) for _ in range(26)]

    def peb(d, p, dx, dy):
        x, y, rad, t = p
        x += dx
        y += dy
        shade = tuple(int(v * 255) for v in (rgb("#8D99A2") * (0.75 + 0.35 * t)))
        lit = tuple(int(min(255, v * 1.18)) for v in shade)
        d.ellipse([x - rad, y - rad * 0.8, x + rad, y + rad * 0.8], fill=(70, 66, 58))
        d.ellipse([x - rad * 0.92, y - rad * 0.86, x + rad * 0.88, y + rad * 0.62], fill=shade)
        d.ellipse([x - rad * 0.6, y - rad * 0.7, x + rad * 0.2, y - rad * 0.05], fill=lit)

    arr = blobs(arr, pts, N, peb)
    im = Image.fromarray(arr).resize((n, n), Image.LANCZOS)
    save(im, "sand_gravel.webp")


# ───────── sàn xưởng ─────────
def factory_floor(n=256):
    a = 0.5 + 0.10 * fnoise(n, 2, 5, 14) + 0.04 * fnoise(n, 20, 60, 15) + 0.02 * fnoise(n, 80, 128, 16)
    u = np.arange(n)
    seam = np.zeros((n, n))
    for k in (0, n // 2):
        seam[:, k] = 1
        seam[k, :] = 1
    seam = np.asarray(Image.fromarray((seam * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8))) / 255
    a -= 0.10 * seam
    c0, c1 = rgb("#8E9A80"), rgb("#BCC6AA")
    col = c0[None, None, :] + (c1 - c0)[None, None, :] * np.clip(a, 0, 1)[..., None]
    save(Image.fromarray(np.clip(col * 255, 0, 255).astype(np.uint8), "RGB"), "factory_floor.webp")


# ───────── nước và bọt ─────────
def water_foam(n=256):
    r1 = 0.5 + 0.5 * fnoise(n, 4, 12, 17)
    r1 = 1 - np.abs(r1 * 2 - 1)  # gợn sắc ở đỉnh
    r2 = 0.5 + 0.5 * fnoise(n, 5, 14, 18)
    r2 = 1 - np.abs(r2 * 2 - 1)
    foam = np.clip((fnoise(n, 6, 20, 19, aniso=(0.4, 1.0)) - 0.35) * 3.0, 0, 1) * np.clip(0.5 + fnoise(n, 2, 4, 20), 0, 1)
    img = np.stack([r1 ** 3, foam, r2 ** 3], -1)
    save(Image.fromarray(np.clip(img * 255, 0, 255).astype(np.uint8), "RGB"), "water_foam.webp")


# ───────── lá bản rộng (atlas 2×2) ─────────
def leaf_poly(cx, cy, ang, L, W, n=14):
    pts = []
    for i in range(n + 1):
        t = i / n
        w = W * math.sin(math.pi * t) ** 0.8 * (1 - 0.25 * t)
        pts.append((t * L, w))
    pts += [(t * L, -w) for (t, w) in [(p[0] / L, p[1]) for p in reversed(pts[1:-1])]]
    ca, sa = math.cos(ang), math.sin(ang)
    return [(cx + x * ca - y * sa, cy + x * sa + y * ca) for x, y in pts]


def leaf_atlas(n=256):
    s = 4
    C = n // 2 * s
    im = Image.new("RGBA", (n * s, n * s), (0, 0, 0, 0))
    greens = [rgb("#5E7F45"), rgb("#86A862"), rgb("#A9C77E"), rgb("#6D7B55")]
    r = np.random.default_rng(21)

    def cell_origin(i):
        return (i % 2) * C, (i // 2) * C

    for ci in range(3):
        ox, oy = cell_origin(ci)
        lay = Image.new("RGBA", (C, C), (0, 0, 0, 0))
        d = ImageDraw.Draw(lay)
        stems = []
        nleaf = (7, 6, 8)[ci]
        for k in range(nleaf):
            base = (C * (0.5 + r.uniform(-0.08, 0.08)), C * 0.98)
            ang = -math.pi / 2 + r.uniform(-0.85, 0.85) * (0.6 + 0.4 * (k % 3) / 2)
            L = C * r.uniform(0.45, 0.8) * (1.0 if ci != 1 else 0.85)
            W = L * (0.20 if ci == 0 else 0.30 if ci == 1 else 0.14)
            stem_len = C * r.uniform(0.08, 0.2)
            sx, sy = base[0] + math.cos(ang) * stem_len, base[1] + math.sin(ang) * stem_len
            stems.append((base, (sx, sy)))
            depth = r.uniform(0, 1)
            g = greens[1] * (0.7 + 0.45 * depth)
            dark = greens[0] * (0.75 + 0.3 * depth)
            poly = leaf_poly(sx, sy, ang, L, W)
            d.polygon(poly, fill=tuple(int(v * 255) for v in dark) + (255,))
            inner = leaf_poly(sx, sy, ang, L * 0.97, W * 0.86)
            d.polygon(inner, fill=tuple(int(min(1, v) * 255) for v in g) + (255,))
            # nửa sáng (mặt hướng nắng) + gân giữa
            half = [p for p in inner[: len(inner) // 2 + 1]] + [(sx + math.cos(ang) * L * 0.97, sy + math.sin(ang) * L * 0.97)]
            lit = tuple(int(min(1, v * 1.16) * 255) for v in g) + (255,)
            d.polygon(half + [(sx, sy)], fill=lit)
            d.line([(sx, sy), (sx + math.cos(ang) * L * 0.9, sy + math.sin(ang) * L * 0.9)],
                   fill=tuple(int(v * 255) for v in greens[2]) + (255,), width=max(2, int(W * 0.08)))
        for (b0, b1) in stems:
            d.line([b0, b1], fill=tuple(int(v * 255) for v in greens[3]) + (255,), width=int(C * 0.025))
        im.alpha_composite(lay, (ox, oy))
    # túm cỏ
    ox, oy = cell_origin(3)
    lay = Image.new("RGBA", (C, C), (0, 0, 0, 0))
    d = ImageDraw.Draw(lay)
    for k in range(26):
        x0 = C * (0.2 + 0.6 * r.uniform())
        h = C * r.uniform(0.45, 0.95)
        lean = C * r.uniform(-0.25, 0.25)
        w = C * r.uniform(0.018, 0.035)
        g = greens[1] * r.uniform(0.75, 1.2)
        d.polygon([(x0 - w, C), (x0 + w, C), (x0 + lean + w * 0.1, C - h)], fill=tuple(int(min(1, v) * 255) for v in g) + (255,))
    im.alpha_composite(lay, (ox, oy))
    im = im.resize((n, n), Image.LANCZOS)
    a = np.asarray(im).copy()
    a[..., 3] = np.where(a[..., 3] > 110, 255, 0)  # alpha cắt gọn
    a = bleed(a)
    save(Image.fromarray(a, "RGBA"), "leaf_atlas.webp", q=90, lossless=True)


# ───────── decal công nghiệp (atlas 4×4) ─────────
CREAM = (242, 232, 205, 255)
YEL = (236, 186, 88, 255)
INK = (28, 32, 40, 255)
RED = (205, 84, 62, 255)


def decal_atlas(n=512):
    s = 4
    C = n // 4 * s
    im = Image.new("RGBA", (n * s, n * s), (0, 0, 0, 0))
    m = C * 0.12  # lề

    def cell(i):
        return (i % 4) * C, (i // 4) * C

    def P(i, pts):
        ox, oy = cell(i)
        return [(ox + x * C, oy + y * C) for x, y in pts]

    def poly_outline(d, pts, fill, w=0.035):
        d.polygon(pts, fill=fill, outline=INK, width=int(C * w))

    d = ImageDraw.Draw(im)
    arrow = [(0.12, 0.38), (0.55, 0.38), (0.55, 0.18), (0.88, 0.5), (0.55, 0.82), (0.55, 0.62), (0.12, 0.62)]
    poly_outline(d, P(0, arrow), YEL)
    chev = [(0.18, 0.15), (0.40, 0.15), (0.78, 0.5), (0.40, 0.85), (0.18, 0.85), (0.56, 0.5)]
    poly_outline(d, P(1, chev), CREAM)
    # dải cảnh báo (vẽ riêng rồi dán để không tràn ô)
    hz = Image.new("RGBA", (C, C), INK)
    hd = ImageDraw.Draw(hz)
    for k in range(-5, 6):
        x = k * C * 0.28
        hd.polygon([(x, C), (x + C * 0.14, C), (x + C * 0.14 + C, 0), (x + C, 0)], fill=YEL)
    hd.rectangle([0, 0, C - 1, C - 1], outline=INK, width=int(C * 0.04))
    im.paste(hz, cell(2))
    # phích cắm (thân tròn vát + hai chân + dây)
    def plug(i, off=False):
        ox, oy = cell(i)
        d.rounded_rectangle([ox + C * 0.30, oy + C * 0.34, ox + C * 0.70, oy + C * 0.70], radius=C * 0.08, fill=CREAM,
                            outline=INK, width=int(C * 0.035))
        for x in (0.40, 0.56):
            d.rectangle([ox + C * x, oy + C * 0.16, ox + C * (x + 0.05), oy + C * 0.34], fill=INK)
        d.line([(ox + C * 0.5, oy + C * 0.70), (ox + C * 0.5, oy + C * 0.80), (ox + C * 0.7, oy + C * 0.88)], fill=INK,
               width=int(C * 0.05))
        if off:
            d.line([(ox + C * 0.18, oy + C * 0.82), (ox + C * 0.82, oy + C * 0.18)], fill=RED, width=int(C * 0.09))
    plug(3)
    plug(4, True)
    # ngả trái / trước / phải: mũi tên cong từ đế chung
    def lane(i, turn):
        ox, oy = cell(i)
        d.ellipse([ox + C * 0.40, oy + C * 0.72, ox + C * 0.60, oy + C * 0.92], fill=CREAM, outline=INK, width=int(C * 0.03))
        if turn == 0:
            pts = [(0.43, 0.75), (0.43, 0.38), (0.30, 0.38), (0.5, 0.12), (0.70, 0.38), (0.57, 0.38), (0.57, 0.75)]
        else:
            pts = [(0.43, 0.75), (0.43, 0.48), (0.50, 0.38), (0.62, 0.36), (0.62, 0.22), (0.88, 0.43), (0.62, 0.64),
                   (0.62, 0.50), (0.57, 0.52), (0.57, 0.75)]
            if turn < 0:
                pts = [(1 - x, y) for x, y in pts]
        poly_outline(d, P(i, pts), YEL, 0.03)
    lane(5, -1)
    lane(6, 0)
    lane(7, 1)
    # vòng đếm
    ox, oy = cell(8)
    cx, cy, R = ox + C / 2, oy + C / 2, C * 0.40
    d.ellipse([cx - R, cy - R, cx + R, cy + R], outline=CREAM, width=int(C * 0.05))
    for k in range(12):
        a = TAU * k / 12
        r0, r1 = R * 0.62, R * (0.86 if k % 3 else 0.80)
        d.line([(cx + r0 * math.cos(a), cy + r0 * math.sin(a)), (cx + r1 * math.cos(a), cy + r1 * math.sin(a))],
               fill=YEL if k % 3 == 0 else CREAM, width=int(C * (0.05 if k % 3 == 0 else 0.03)))
    d.ellipse([cx - R * 0.18, cy - R * 0.18, cx + R * 0.18, cy + R * 0.18], fill=YEL, outline=INK, width=int(C * 0.02))
    # phễu lọc
    poly_outline(d, P(9, [(0.14, 0.18), (0.86, 0.18), (0.58, 0.52), (0.58, 0.84), (0.42, 0.76), (0.42, 0.52)]), CREAM)
    d.rectangle(P(9, [(0.20, 0.25), (0.80, 0.31)])[0] + P(9, [(0.20, 0.25), (0.80, 0.31)])[1], fill=YEL)
    # dấu hầm: vòm + mũi tên xuống
    ox, oy = cell(10)
    d.pieslice([ox + C * 0.14, oy + C * 0.16, ox + C * 0.86, oy + C * 0.88], 180, 360, fill=CREAM, outline=INK,
               width=int(C * 0.035))
    d.rectangle([ox + C * 0.14, oy + C * 0.52, ox + C * 0.86, oy + C * 0.62], fill=CREAM, outline=INK, width=int(C * 0.035))
    d.pieslice([ox + C * 0.30, oy + C * 0.34, ox + C * 0.70, oy + C * 0.74], 180, 360, fill=INK)
    poly_outline(d, P(10, [(0.44, 0.66), (0.56, 0.66), (0.56, 0.76), (0.66, 0.76), (0.5, 0.92), (0.34, 0.76),
                           (0.44, 0.76)]), YEL, 0.02)
    # tam giác cảnh báo
    poly_outline(d, P(11, [(0.5, 0.12), (0.90, 0.84), (0.10, 0.84)]), YEL, 0.04)
    d.rectangle(P(11, [(0.46, 0.36)])[0] + P(11, [(0.54, 0.62)])[0], fill=INK)
    d.ellipse(P(11, [(0.455, 0.67)])[0] + P(11, [(0.545, 0.76)])[0], fill=INK)
    # tia điện trong vòng tròn
    ox, oy = cell(12)
    d.ellipse([ox + C * 0.10, oy + C * 0.10, ox + C * 0.90, oy + C * 0.90], fill=INK)
    d.ellipse([ox + C * 0.16, oy + C * 0.16, ox + C * 0.84, oy + C * 0.84], outline=YEL, width=int(C * 0.04))
    poly_outline(d, P(12, [(0.56, 0.20), (0.32, 0.54), (0.48, 0.54), (0.42, 0.80), (0.68, 0.44), (0.52, 0.44)]), YEL, 0.0)
    # số 1–3 kiểu 7 vạch (không cần phông)
    SEG = {"a": [(0.30, 0.14), (0.70, 0.14), (0.64, 0.22), (0.36, 0.22)], "b": [(0.72, 0.16), (0.72, 0.48), (0.64, 0.44),
           (0.64, 0.24)], "c": [(0.72, 0.52), (0.72, 0.84), (0.64, 0.76), (0.64, 0.56)],
           "d": [(0.30, 0.86), (0.70, 0.86), (0.64, 0.78), (0.36, 0.78)], "e": [(0.28, 0.52), (0.28, 0.84), (0.36, 0.76),
           (0.36, 0.56)], "f": [(0.28, 0.16), (0.28, 0.48), (0.36, 0.44), (0.36, 0.24)],
           "g": [(0.32, 0.50), (0.38, 0.46), (0.62, 0.46), (0.68, 0.50), (0.62, 0.54), (0.38, 0.54)]}
    for i, segs in ((13, "bc"), (14, "abged"), (15, "abgcd")):
        ox, oy = cell(i)
        d.rounded_rectangle([ox + C * 0.14, oy + C * 0.06, ox + C * 0.86, oy + C * 0.94], radius=C * 0.1, fill=INK)
        for sg in segs:
            d.polygon(P(i, SEG[sg]), fill=YEL)
    im = im.resize((n, n), Image.LANCZOS)
    save(Image.fromarray(bleed(np.asarray(im).copy(), 6), "RGBA"), "decal_atlas.webp", q=92)


# ───────── hơi và bụi (atlas 4×4) ─────────
def fx_atlas(n=256):
    C = n // 4
    out = np.zeros((n, n, 4))
    yy, xx = np.mgrid[0:C, 0:C] / C - 0.5
    rr = np.sqrt(xx * xx + yy * yy) * 2
    for i in range(16):
        seed = 100 + i
        big = fnoise(C, 1.5, 4, seed)
        small = fnoise(C, 4, 10, seed + 50)
        steam = i < 8
        edge = 0.9 + 0.25 * big + 0.1 * small
        a = np.clip((edge - rr) / (0.55 if steam else 0.35), 0, 1) ** (1.6 if steam else 2.2)
        if not steam:
            a *= np.clip(0.6 + 0.8 * small, 0, 1)
        col = np.array([1.0, 1.0, 1.0]) if steam else rgb("#D8C49A")
        cx, cy = (i % 4) * C, (i // 4) * C
        out[cy : cy + C, cx : cx + C, :3] = col
        out[cy : cy + C, cx : cx + C, 3] = a
    save(Image.fromarray(np.clip(out * 255, 0, 255).astype(np.uint8), "RGBA"), "fx_steam_dust.webp", q=88)


if __name__ == "__main__":
    paint_grain()
    belt_rubber()
    terrace_basalt()
    sand_gravel()
    factory_floor()
    water_foam()
    leaf_atlas()
    decal_atlas()
    fx_atlas()
