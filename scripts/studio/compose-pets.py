"""
Ghép lại 2 thú cưng có tranh gốc bị cụt ngay trong sprite (thầy báo 09/12/2026) — gọi từ cut-companion-sheet.py.

- Mèo Mướp Bi: đầu Bi gốc (ô tiệm 31: tai hồng, mắt nâu, má hồng — nhưng cụt chân) + thân mèo mướp đứng đủ chân
  (ô tiệm 37, mèo mặc định của Tiệm quà; lông kéo về tông của đầu).
- Shiba hạt dẻ: đầu Shiba ô tiệm 27 (cụt thân) + thân, chân, đuôi của Shiba đội mũ phù thuỷ (sprite đồ vật cột 2 hàng 1;
  bỏ mũ và vòng cổ tím, phóng 1,3× cho vừa đầu).
Chỗ nối (cằm ↔ cổ) che bằng vòng cổ đỏ + chuông vàng vẽ lại; lỗ hở kẹt giữa đầu và thân tô bằng màu kề bên.
Cần numpy, scipy, pillow, opencv-python-headless.
"""
import cv2
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

INK = (58, 36, 30)
RED = (214, 58, 50)
GOLD = (246, 200, 72)


def scale(a: np.ndarray, s: float) -> np.ndarray:
    im = Image.fromarray(a)
    return np.array(im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS))


def collar_top(mask: np.ndarray) -> np.ndarray:
    """Mép trên vòng cổ cũ theo từng cột (nội suy chỗ không có)"""
    h, w = mask.shape
    ys, xs = np.nonzero(mask)
    top = np.full(w, np.nan)
    for x in range(w):
        c = ys[xs == x]
        if len(c):
            top[x] = c.min()
    have = ~np.isnan(top)
    return np.interp(np.arange(w), np.nonzero(have)[0], top[have])


def head_layer(head: np.ndarray, y_cut: int, right_edge) -> np.ndarray:
    """Phần đầu: trên cằm (mờ dần 8px), bỏ phần bên phải đường right_edge(y) (lưng / đuôi)"""
    h, w, _ = head.shape
    Y, X = np.mgrid[:h, :w]
    keep = np.clip((y_cut - Y) / 8, 0, 1)
    keep[X > right_edge(Y)] = 0
    out = head.copy()
    out[..., 3] = (out[..., 3] * keep).astype(np.uint8)
    return out


def match_fur(body: np.ndarray, bmask: np.ndarray, head: np.ndarray, hmask: np.ndarray) -> np.ndarray:
    """Kéo màu lông thân về tông của đầu (nhân từng kênh), không đổi viền mực và mảng kem sáng"""
    b = body[..., :3].astype(float)
    h = head[..., :3].astype(float)

    def fur(a, m):
        lum = a.mean(-1)
        return m & (lum > 90) & (lum < 200)

    gain = h[fur(h, hmask)].mean(0) / b[fur(b, bmask)].mean(0)
    lum = b.mean(-1)
    wgt = (np.clip((lum - 40) / 60, 0, 1) * np.clip((212 - lum) / 25, 0, 1))[..., None]
    out = body.copy()
    out[..., :3] = np.clip(b * (1 + (gain - 1) * wgt), 0, 255).astype(np.uint8)
    return out


def inpaint(rgba: np.ndarray, mask: np.ndarray, r: int) -> np.ndarray:
    out = rgba.copy()
    out[..., :3] = cv2.inpaint(np.ascontiguousarray(rgba[..., :3]), mask.astype(np.uint8) * 255, r, cv2.INPAINT_TELEA)
    return out


def silhouette(a: np.ndarray) -> np.ndarray:
    return nd.binary_fill_holes(nd.binary_closing(a > 60, iterations=6))


def fill_gaps(cv: Image.Image, box) -> Image.Image:
    """Lỗ trong suốt kẹt giữa đầu và thân (chỉ trong vùng cổ box = x0, y0, x1, y1) → tô màu kề bên, đục hẳn"""
    arr = np.array(cv)
    a = arr[..., 3]
    sil = silhouette(a)
    Y, X = np.mgrid[:a.shape[0], :a.shape[1]]
    near = (X >= box[0]) & (X <= box[2]) & (Y >= box[1]) & (Y <= box[3])
    holes = sil & (a < 235) & nd.binary_erosion(sil, iterations=2) & near
    arr = inpaint(arr, holes, 5)
    arr[..., 3] = np.where(holes, 255, a)
    return Image.fromarray(arr)


def draw_collar(cv: Image.Image, y: int, dip: float, thick: float, bell_r: float, xc: int, xr=None, K: int = 4) -> Image.Image:
    """Vòng cổ đỏ viền mực + vệt sáng + chuông vàng (vẽ to K lần rồi thu nhỏ); chỉ vẽ trong dáng con vật"""
    W, H = cv.size
    a = np.array(cv)[..., 3]
    sil = silhouette(a)
    row = sil[min(H - 1, int(y + thick / 2))]
    x0 = x1 = xc
    while x0 > 0 and row[x0 - 1]:
        x0 -= 1
    while x1 < W - 1 and row[x1 + 1]:
        x1 += 1
    if xr:
        x0, x1 = max(x0, xr[0]), min(x1, xr[1])
    big = Image.new("RGBA", (W * K, H * K), (0, 0, 0, 0))
    d = ImageDraw.Draw(big)
    ts = np.linspace(0, 1, 120)
    px = x0 + (x1 - x0) * ts
    py = y + dip * 4 * ts * (1 - ts)
    dx, dy = np.gradient(px), np.gradient(py)
    n = np.hypot(dx, dy)
    nx, ny = -dy / n, dx / n

    def band(hw):
        top = [((x - nx_ * hw) * K, (yy - ny_ * hw) * K) for x, yy, nx_, ny_ in zip(px, py, nx, ny)]
        bot = [((x + nx_ * hw) * K, (yy + ny_ * hw) * K) for x, yy, nx_, ny_ in zip(px, py, nx, ny)]
        return top + bot[::-1]

    d.polygon(band(thick / 2 + 2.2), fill=INK + (255,))
    d.polygon(band(thick / 2), fill=RED + (255,))
    s = slice(10, -10)
    d.polygon(
        [(x * K, (yy - thick * 0.28) * K) for x, yy in zip(px[s], py[s])]
        + [(x * K, (yy - thick * 0.12) * K) for x, yy in zip(px[s][::-1], py[s][::-1])],
        fill=(244, 120, 104, 255),
    )
    cx = (x0 + x1) / 2 * K
    cy = (y + dip + thick * 0.5 + bell_r * 0.8) * K
    r = bell_r * K
    d.ellipse([cx - r - 2.5 * K, cy - r - 2.5 * K, cx + r + 2.5 * K, cy + r + 2.5 * K], fill=INK + (255,))
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=GOLD + (255,))
    d.ellipse([cx - r * 0.55, cy - r * 0.7, cx - r * 0.05, cy - r * 0.25], fill=(255, 240, 180, 255))
    d.line([(cx, cy + r * 0.15), (cx, cy + r)], fill=INK + (255,), width=int(2 * K))
    d.ellipse([cx - r * 0.22, cy + r * 0.05, cx + r * 0.22, cy + r * 0.45], fill=INK + (255,))
    layer = np.array(big.resize((W, H), Image.LANCZOS))
    Y, X = np.mgrid[:H, :W]
    bell = ((X - cx / K) ** 2 + (Y - cy / K) ** 2) < (bell_r + 4) ** 2
    layer[..., 3] = (layer[..., 3] * np.where(bell, 1.0, sil)).astype(np.uint8)
    cv.alpha_composite(Image.fromarray(layer))
    return cv


def trim(cv: Image.Image) -> np.ndarray:
    a = np.array(cv)
    ys, xs = np.nonzero(a[..., 3] > 8)
    return a[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def compose_bi(bi31: np.ndarray, cat37: np.ndarray) -> np.ndarray:
    body, head = cat37, bi31
    H, W = body.shape[:2]
    Y, X = np.mgrid[:H, :W]
    rgb = body[..., :3].astype(int)
    a = body[..., 3]
    red = (rgb[..., 0] > 120) & (rgb[..., 1] < 90) & (rgb[..., 2] < 90)
    yel = (rgb[..., 0] > 200) & (rgb[..., 1] > 180) & (rgb[..., 2] < 140)
    old = (red | yel) & (Y > 150) & (Y < 215) & (a > 100)
    body = match_fur(body, (a > 200) & (Y > 200), head, (head[..., 3] > 200) & (np.mgrid[:head.shape[0], :head.shape[1]][0] < 240))
    # vòng + chuông cũ → lông kề bên; bỏ đầu cũ (trên mép vòng)
    body = inpaint(body, nd.binary_dilation(old, iterations=4) & (a > 0) & (Y > 165), 6)
    top = collar_top(old)
    body[..., 3] = np.where((Y < top[None, :] + 2) & (X >= 40) & (X <= 250), 0, body[..., 3])
    hs, ox, oy, y_cut = 1.06, -6, -78, 258
    hd = scale(head_layer(head, y_cut, lambda y: 248), hs)
    cv = Image.new("RGBA", (420, 420), (0, 0, 0, 0))
    B = (50, 60)
    cv.alpha_composite(Image.fromarray(body), B)
    cv.alpha_composite(Image.fromarray(hd), (B[0] + ox, B[1] + oy))
    seam = B[1] + oy + int(y_cut * hs) - 6
    cv = fill_gaps(cv, (B[0] + 80, seam - 16, B[0] + 222, seam + 16))
    cv = draw_collar(cv, seam, dip=12, thick=12, bell_r=10, xc=200, xr=(B[0] + 78, B[0] + 224))
    return trim(cv)


def compose_shiba(shiba27: np.ndarray, wizard: np.ndarray) -> np.ndarray:
    bs = 1.3
    body, head = scale(wizard, bs), shiba27
    H, W = body.shape[:2]
    Y, X = np.mgrid[:H, :W]
    rgb = body[..., :3].astype(int)
    a = body[..., 3]
    purple = (rgb[..., 2] > rgb[..., 1] + 25) & (rgb[..., 0] > rgb[..., 1] + 5) & (a > 80)
    yel = (rgb[..., 0] > 200) & (rgb[..., 1] > 150) & (rgb[..., 2] < 120) & (a > 80)
    band = (Y > 150 * bs) & (Y < 205 * bs)
    old = (purple | yel) & band
    top = collar_top(old & purple)
    hat = nd.binary_dilation(purple & ~band, iterations=int(4 * bs))
    erase = ((Y < top[None, :] + 2) & (X >= 55 * bs) & (X <= 220 * bs)) | (Y < 140 * bs) | hat
    tag = ((X - 131 * bs) / (16 * bs)) ** 2 + ((Y - 198 * bs) / (17 * bs)) ** 2 < 1
    body = inpaint(body, (nd.binary_dilation(old, iterations=int(5 * bs)) | tag) & (a > 0) & ~erase, 7)
    body[..., 3] = np.where(erase, 0, body[..., 3])
    # mép phải của đầu Shiba 27: má → vai (bỏ lưng / đuôi phía sau)
    edge = lambda y: np.interp(y, [170, 230, 240, 250, 400], [240, 238, 228, 214, 214])
    hd = head_layer(head, 250, edge)
    cv = Image.new("RGBA", (560, 520), (0, 0, 0, 0))
    B = (40, 90)
    cv.alpha_composite(Image.fromarray(body), B)
    cv.alpha_composite(Image.fromarray(hd), (B[0] + 58, B[1] - 14))
    seam = B[1] + int(180 * bs)
    cv = fill_gaps(cv, (B[0] + int(90 * bs), seam - 24, B[0] + int(234 * bs), seam + 24))
    cv = draw_collar(cv, seam, dip=12, thick=20, bell_r=12, xc=B[0] + int(150 * bs),
                     xr=(B[0] + int(92 * bs), B[0] + int(232 * bs)))
    return trim(cv)


def composites(m):
    """m = module cut-item-art.py (đã nạp): cắt nền các ô nguồn rồi ghép → [(id, RGBA)]"""
    def shop(i):
        return m.SHOP.crop(((i % 8) * m.SW, (i // 8) * m.SW, (i % 8 + 1) * m.SW, (i // 8 + 1) * m.SW))

    cut = lambda cell, step=m.STEP: m.cutout(cell, frame=False, step=step)[0]
    bi31, cat37 = cut(shop(31), 4.0), cut(shop(37))
    shiba27 = cut(shop(27), 3.0)
    wizard = cut(m.ITEMS.crop((2 * m.IW, 1 * m.IH, 3 * m.IW, 2 * m.IH)))
    return [("pet-bi", compose_bi(bi31, cat37)), ("pet-shiba", compose_shiba(shiba27, wizard))]
