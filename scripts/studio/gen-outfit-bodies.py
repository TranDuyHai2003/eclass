"""
Thân vẽ tay cho trang phục mới (22/12/2026): mỗi trang phục một file public/outfits/<id>.webp (+ <id>-skin.webp), Heroku phục vụ
— không nằm trong char-bodies.webp của kho CDN (CDN phải tải tay; quên tải là thân trống, đúng lỗi "skin mất hình").

Nguồn: scripts/studio/outfit-src/<id>.png = tranh cả nhân vật ô 0 (đồng phục, tóc ngắn) vẽ lại trang phục bằng Gemini,
đã tách nền và canh đầu trùng ô 0 của characters.webp (khung 332×312). Thân = phần dưới đường cằm của ô 0.
Chạy:  python3 scripts/studio/gen-outfit-bodies.py   (cần numpy, scipy, pillow)  → in mốc thân + đáy chân cho lib/game/outfit-art.ts
"""
import json, os, sys
import numpy as np
import scipy.ndimage as nd
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
SRC = os.path.join(ROOT, "scripts", "studio", "outfit-src")
OUT = os.path.join(ROOT, "public", "outfits")
CELL, H = 332, 312
ANCHOR = (162, 173)  # tâm x, đường cằm của ô 0 (HEAD_ANCHOR[0] trong lib/game/painted-data.ts)


def hsv(img):
    rgb, a = img[..., :3], img[..., 3]
    mx, mn = rgb.max(-1), rgb.min(-1)
    s = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0)
    d = mx - mn + 1e-6
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    return h, s, mx, 0.299 * r + 0.587 * g + 0.114 * b, a


def body(img):
    """phần dưới đường cằm, bỏ mảnh vụn rời"""
    ly = np.mgrid[0:H, 0:CELL][0]
    out = img.copy()
    out[ly < ANCHOR[1] - 1] = 0
    lab, n = nd.label(out[..., 3] > 0.1)
    for i, sz in enumerate(nd.sum(np.ones_like(lab), lab, range(1, n + 1)), 1):
        if sz < 80:
            out[lab == i] = 0
    return out


def skin_shade(img, min_sat=0.07):
    """Như gen-face-assets.py: vùng da (RGB = độ sáng chuẩn hoá, A = mặt nạ) → Chibi tô màu da bằng phép nhân"""
    h, s, v, l, a = hsv(img)
    hs = (h + 30) % 360
    m = (a > 0.3) & (v > 0.72) & (s > 0.05) & (s < 0.45) & (hs > 5) & (hs < 66)
    lab, n = nd.label(m, structure=np.ones((3, 3)))
    if n:
        idx = np.arange(1, n + 1)
        area = nd.sum(m, lab, idx)
        ms, mh = nd.mean(s, lab, idx), nd.mean(hs, lab, idx) - 30
        core = nd.sum(nd.binary_opening(m, iterations=2), lab, idx)
        sl = nd.find_objects(lab)
        hw = np.array([(q[0].stop - q[0].start, q[1].stop - q[1].start) for q in sl])
        flat = (hw[:, 1] > 2.5 * hw[:, 0]) | (hw[:, 0] > 2.5 * hw[:, 1])
        ok = (area >= 40) & (ms >= min_sat) & (mh >= 0) & (mh <= 32) & (core >= 12) & ~flat
        m = ok[np.maximum(lab - 1, 0)] & (lab > 0)
    out = np.zeros(img.shape[:2] + (4,))
    if m.sum() > 20:
        out[m, :3] = np.clip(l[m] / np.percentile(l[m], 75), 0, 1)[:, None]
    soft = nd.gaussian_filter(m.astype(float), 0.6)
    out[..., 3] = np.clip(np.maximum(m * 1.0, soft), 0, 1) * a
    edge = (~m) & (out[..., 3] > 0)
    out[edge, :3] = np.clip(l[edge] / 0.75, 0, 1)[:, None]
    return out


def save(arr, path, q):
    im = Image.fromarray((np.clip(arr, 0, 1) * 255).astype(np.uint8), "RGBA")
    im.save(path, quality=q, method=6, exact=False)


os.makedirs(OUT, exist_ok=True)
done = []
for name in sorted(os.listdir(SRC)):
    if not name.endswith(".png"):
        continue
    oid = name[:-4]
    img = np.array(Image.open(os.path.join(SRC, name)).convert("RGBA")).astype(float) / 255
    assert img.shape[:2] == (H, CELL), f"{name}: cần {CELL}×{H}"
    b = body(img)
    save(b, os.path.join(OUT, f"{oid}.webp"), 90)
    save(skin_shade(b), os.path.join(OUT, f"{oid}-skin.webp"), 90)
    ys = np.where((b[..., 3] > 0.15).any(1))[0]
    done.append((oid, int(ys.max()) + 1))  # đáy bàn chân → Chibi nới khung cho khỏi cắt chân
print(json.dumps({"anchor": ANCHOR, "feet": dict(done)}))
