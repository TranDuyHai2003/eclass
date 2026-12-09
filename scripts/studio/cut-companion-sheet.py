"""
Tách 11 thú cưng từ bảng tranh "Bộ sưu tập bạn đồng hành" (thầy gửi 09/12/2026) → WebP nền trong suốt ở public/pets/.

Vì sao script riêng (khác cut-item-art.py): tranh mới vẽ trên NỀN CẢNH (rèm, cỏ, nước, tuyết), không phải nền pastel
nhạt → không loang nền được; dùng GrabCut (OpenCV) với gợi ý vùng nền / vùng con vật riêng từng con.
Ảnh lưu ở public/pets/ (Heroku phục vụ) chứ không ở public/world (chỉ có trên CDN của nhóm game) → ghi
lib/game/pet-art.ts để web lấy đúng chỗ (components/studio/CutArt.tsx).

Kiểm tra: in "chạm mép" cho từng con — phải là "không" (thầy báo 09/12: tranh cụt chân / cụt đáy như mèo Bi, Shiba).

Thêm: Mèo Mướp Bi và Shiba hạt dẻ — tranh gốc cụt chân ngay trong sprite (thầy báo 09/12) → ghép đầu gốc với thân
đủ chân, xem scripts/studio/compose-pets.py.

Chạy: python scripts/studio/cut-companion-sheet.py   (cần numpy, scipy, pillow, opencv-python-headless)
"""

import importlib.util
import json
import os

import cv2
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, "scripts", "studio", "src", "ban-dong-hanh.png")
OUT_DIR = os.path.join(ROOT, "public", "pets")
TS_OUT = os.path.join(ROOT, "lib", "game", "pet-art.ts")
SIZE = 360

# Ô tranh trong bảng 2336×1752: 4 cột × 3 hàng (ô cuối là logo tiệm)
COLS = [(164, 615), (683, 1135), (1202, 1654), (1721, 2173)]
ROWS = [(343, 671), (803, 1128), (1262, 1587)]
GRID = [
    ["pet-moka", "pet-peanut", "pet-shadow", "pet-snow"],
    ["pet-redpanda", "pet-corgi", "pet-hamster", "pet-penguin"],
    ["pet-fox", "pet-duck", "pet-otter", None],
]

# Gợi ý theo tỉ lệ ô tranh (x0, y0, x1, y1): bg = chắc chắn nền, fg = chắc chắn con vật.
# green: bỏ điểm màu cỏ còn sót; wide: giữ cả nệm (Snow); crown: tách vương miện theo màu (tường tối sau vương miện).
CFG = {
    "pet-moka": dict(bg=[(0, .94, 1, 1)], green=True),
    "pet-peanut": dict(bg=[(0, .97, 1, 1)]),
    "pet-shadow": dict(bg=[(.70, 0, 1, .62)]),  # bỏ con bướm
    "pet-snow": dict(
        fg=[(.21, .34, .27, .43), (.40, .22, .62, .60), (.30, .80, .70, .88)],
        bg=[(0, 0, .11, .72), (.90, 0, 1, .74), (.28, 0, .41, .12), (.55, 0, .75, .10), (.60, .10, .68, .34), (.12, 0, .20, .30), (.86, 0, .90, .30)],
        wide=True, crown=(.40, .01, .56, .165), wallref=(.33, .02, .40, .10),
    ),
    "pet-redpanda": dict(bg=[(0, 0, .30, .35), (.68, 0, 1, .40), (0, .87, 1, 1), (0, .80, .10, 1), (.80, .6, 1, 1)], green=True),
    "pet-corgi": dict(bg=[(0, .93, 1, 1)], green=True),
    "pet-hamster": dict(bg=[(0, .96, 1, 1)]),
    "pet-penguin": dict(bg=[(0, .83, 1, 1)]),
    "pet-fox": dict(bg=[(0, .91, 1, 1)]),
    "pet-duck": dict(bg=[(0, .90, 1, 1), (0, 0, 1, .08)]),
    "pet-otter": dict(bg=[(0, .90, 1, 1)]),
}


def cells():
    sheet = Image.open(SRC).convert("RGB")
    for r, (y0, y1) in enumerate(ROWS):
        for c, (x0, x1) in enumerate(COLS):
            pid = GRID[r][c]
            if pid:
                yield pid, cv2.cvtColor(np.asarray(sheet.crop((x0 + 6, y0 + 6, x1 - 6, y1 - 6))), cv2.COLOR_RGB2BGR)


def cut(pid: str, img: np.ndarray) -> np.ndarray:
    c = CFG[pid]
    h, w = img.shape[:2]
    up = cv2.resize(img, (w * 2, h * 2), interpolation=cv2.INTER_CUBIC)
    H, W = up.shape[:2]

    def R(r):
        return slice(int(r[1] * H), int(r[3] * H)), slice(int(r[0] * W), int(r[2] * W))

    mask = np.full((H, W), cv2.GC_PR_BGD, np.uint8)
    mask[int(.15 * H):int(.95 * H), int(.10 * W):int(.90 * W)] = cv2.GC_PR_FGD
    if c.get("wide"):
        mask[int(.62 * H):int(.985 * H), int(.04 * W):int(.96 * W)] = cv2.GC_PR_FGD
    m = int(0.04 * W)
    mask[:, :m] = 0
    mask[:, -m:] = 0
    mask[:int(0.015 * H)] = 0
    mask[-int(0.015 * H):] = 0
    mask[:int(0.13 * H), int(0.72 * W):] = 0  # nhãn độ hiếm góc phải trên
    for r in c.get("bg", []):
        mask[R(r)] = cv2.GC_BGD
    mask[int(0.42 * H):int(0.60 * H), int(0.40 * W):int(0.60 * W)] = cv2.GC_FGD
    for r in c.get("fg", []):
        mask[R(r)] = cv2.GC_FGD
    cv2.grabCut(up, mask, None, np.zeros((1, 65)), np.zeros((1, 65)), 8, cv2.GC_INIT_WITH_MASK)
    fgm = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
    fgm = cv2.morphologyEx(fgm, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))

    # giữ khối chính + mẩu lớn + mọi khối chạm vùng fg chắc chắn
    n, lab, st, _ = cv2.connectedComponentsWithStats(fgm)
    big = st[1:, 4].max()
    keep = [i for i in range(1, n) if st[i, 4] >= big * 0.04]
    for r in c.get("fg", []):
        keep += [int(v) for v in np.unique(lab[R(r)]) if v > 0]
    fgm = np.where(np.isin(lab, keep), 255, 0).astype(np.uint8)

    # lấp lỗ nhỏ bên trong
    inv = 255 - fgm
    n2, lab2, st2, _ = cv2.connectedComponentsWithStats(inv)
    for i in range(1, n2):
        x, y, ww, hh, a = st2[i]
        if a < 0.01 * H * W and x > 0 and y > 0 and x + ww < W and y + hh < H:
            fgm[lab2 == i] = 255

    if c.get("green"):
        b, g, r_ = [up[..., i].astype(int) for i in range(3)]
        fgm[((g > r_ + 15) & (g > b + 15)) | ((g > r_ + 5) & (g > b + 25))] = 0
        fgm = cv2.morphologyEx(fgm, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))

    if c.get("crown"):
        sl = R(c["crown"])
        box = up[sl].astype(int)
        wall = np.median(up[R(c["wallref"])].reshape(-1, 3), axis=0)
        far = np.sqrt(((box - wall) ** 2).sum(-1)) > 70
        cm = cv2.morphologyEx(far.astype(np.uint8) * 255, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
        n3, l3, s3, _ = cv2.connectedComponentsWithStats(cm)
        if n3 > 1:
            cm = np.where(l3 == 1 + np.argmax(s3[1:, 4]), 255, 0).astype(np.uint8)
        ff = cm.copy()
        cv2.floodFill(ff, np.zeros((ff.shape[0] + 2, ff.shape[1] + 2), np.uint8), (0, 0), 255)
        cm = cm | (255 - ff)
        fgm[sl] = np.maximum(np.where(far | (cm > 0), fgm[sl], 0), cm)
        sl2 = R((.55, .05, .75, .45))  # vệt tường cạnh tai
        d2 = np.sqrt(((up[sl2].astype(int) - wall) ** 2).sum(-1))
        sub = fgm[sl2]
        sub[d2 < 40] = 0
        fgm[sl2] = cv2.morphologyEx(sub, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))

    alpha = cv2.GaussianBlur(fgm, (5, 5), 0)
    ys, xs = np.nonzero(alpha > 8)
    touch = [s for s, v in [("trái", xs.min() < 3), ("phải", xs.max() > W - 4), ("trên", ys.min() < 3), ("đáy", ys.max() > H - 4)] if v]
    print(pid, "chạm mép:", ", ".join(touch) or "không")
    rgba = cv2.cvtColor(up, cv2.COLOR_BGR2RGBA)
    rgba[..., 3] = alpha
    return rgba


def square(rgba: np.ndarray) -> Image.Image:
    im = Image.fromarray(rgba, "RGBA")
    im = im.crop(im.getbbox())
    side = int(max(im.size) * 1.08)
    sq = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    sq.alpha_composite(im, ((side - im.width) // 2, (side - im.height) // 2))
    return sq.resize((SIZE, SIZE), Image.LANCZOS)


def load(name: str, fname: str):
    spec = importlib.util.spec_from_file_location(name, os.path.join(ROOT, "scripts", "studio", fname))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def extra_cuts():
    """Mèo Mướp Bi + Shiba hạt dẻ: tranh gốc cụt trong sprite → ghép đầu gốc với thân đủ chân (compose-pets.py)"""
    m = load("cut_item_art", "cut-item-art.py")
    for pid, rgba in load("compose_pets", "compose-pets.py").composites(m):
        print(pid, "ghép xong", rgba.shape[1], "×", rgba.shape[0])
        yield pid, rgba


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    ids = []
    for pid, rgba in extra_cuts():
        square(rgba).save(os.path.join(OUT_DIR, f"{pid}.webp"), "WEBP", quality=88, method=6)
        ids.append(pid)
    for pid, img in cells():
        square(cut(pid, img)).save(os.path.join(OUT_DIR, f"{pid}.webp"), "WEBP", quality=88, method=6)
        ids.append(pid)
    with open(TS_OUT, "w", encoding="utf-8") as f:
        f.write("// TỰ SINH bởi scripts/studio/cut-companion-sheet.py — không sửa tay.\n")
        f.write("/** Thú cưng có tranh tách nền ở public/pets/<id>.webp (Heroku phục vụ) — ưu tiên hơn tranh cũ trên CDN */\n")
        f.write(f"export const PET_ART_LOCAL = new Set<string>({json.dumps(sorted(ids))});\n")


if __name__ == "__main__":
    main()
