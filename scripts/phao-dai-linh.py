"""
Dựng lính và người đứng tháp của game Pháo Đài Pha Lê bằng Blender chạy nền: dáng chibi, đầu to, tay to, vũ khí to.
Lính: linh-1 "Dân Binh", linh-2 "Kiếm Sĩ", linh-3 "Hiệp Sĩ Pha Lê". Đứng tháp: thu-phao, phap-su-set, phap-su-bang, xa-thu, gia-kim.
Thiết kế riêng của dự án.

  blender -b --python-use-system-env --python scripts/phao-dai-linh.py -- public/games/phao-dai/chars [thư-mục-ảnh] [tên]

Mọi nhân vật dùng chung bộ khớp (JOINTS) và chung hàm động tác; hình dựng sẵn ở tư thế đứng nghỉ nên idle[0] = không xoay khớp nào.
"""
import math
import os
import sys

import numpy as np
from mathutils import Euler, Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from phao_dai_blender import Clay, add, ball, block, closed, crystal, ellipse, lin, loft, mirror, mix, paint, parts, plate, posed, save, shoot, soften, tree, tuft, wash  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1 :]
OUT = ARGS[0]
SHOTS = (ARGS[1] or None) if len(ARGS) > 1 else None
ONLY = ARGS[2].split(",") if len(ARGS) > 2 else None
TAU = math.tau
Z = (0, 0, 1)
LIGHT = Vector((-0.35, 0.75, 0.55)).normalized()
NECK = Vector((0, 0.85, 0.0))
HC = Vector((0, 1.16, 0.0))  # tâm đầu
TILT = -0.30  # đầu ngửa sẵn: nhìn từ trên cao vẫn thấy mặt

WOOD, WOOD_D = lin("#a3693a"), lin("#6b3f22")
LEATHER, LEATHER_D = lin("#8a5230"), lin("#54301e")
STEEL, STEEL_D = lin("#e3ebf5"), lin("#8793ab")
GOLD, GOLD_D = lin("#ffd257"), lin("#c98718")
INK = lin("#2a1a1c")


# ───────────── hình khối ─────────────


def fac(lo, hi, k=1.0):
    """Mỗi mặt một sắc theo hướng sáng: khối nhìn rõ cạnh dù ở cỡ nhỏ"""
    return lambda q, n, c: mix(lo, hi, 0.5 + 0.55 * k * n.dot(LIGHT))


def blob(bone, c, r, color, seg=8, rings=4, smooth=0, glow=0.0, power=1.0):
    """Khối tròn ít mặt, trục đứng"""
    path, rad = [], []
    for i in range(rings):
        a = 0.42 + (math.pi - 0.84) * i / (rings - 1)
        path.append((c[0], c[1] - math.cos(a) * r[1] / math.cos(0.42), c[2]))
        rad.append((math.sin(a) * r[0], math.sin(a) * r[2]))
    return loft(bone, path, rad, seg, color, smooth=smooth, glow=glow, up=Z, power=power)


def rings(bone, at, rs, sides, color, smooth=0, glow=0.0, power=1.0):
    """Khối tròn xoay đứng: rs = [(cao, ngang, dọc, lệch z)…]; các vòng luôn nằm ngang"""
    p = loft(bone, [(at[0], at[1] + r[0], at[2]) for r in rs], [(r[1], r[2]) for r in rs], sides, np.ones(3), smooth=smooth, glow=glow, up=Z, power=power)
    for i, v in enumerate(p["v"]):
        r = rs[i // sides]
        v.z += r[3] if len(r) > 3 else 0
    return paint(p, color if callable(color) else (lambda q, n, c: color))


def band(*a, **k):
    """Đai ôm quanh khối khác: như rings nhưng bỏ hai nắp (nằm trong thân, không thấy)"""
    p = rings(*a, **k)
    p["f"], p["c"] = p["f"][:-2], p["c"][:-2]
    return p


def slab(*a, **k):
    """Tấm ốp phía trước: như plate nhưng bỏ mặt lưng"""
    p = plate(*a, **k)
    v = [p["v"][i] for i in p["f"][0][:3]]
    i = 1 if (v[1] - v[0]).cross(v[2] - v[0]).z > 0 else 0
    del p["f"][i], p["c"][i]
    return p


def turn(ps, at, rot, move=(0, 0, 0)):
    m = Matrix.Translation(Vector(at) + Vector(move)) @ Euler(rot, "XYZ").to_matrix().to_4x4() @ Matrix.Translation(-Vector(at))
    q = m.to_3x3()
    for p in ps:
        p["v"] = [m @ v for v in p["v"]]
        if p.get("vn"):
            p["vn"] = [q @ v for v in p["vn"]]


def since(n):
    return parts[n:]


def hoop(bone, pts, r, color, sides=5, smooth=0, squash=1.0):
    """Vòng ống khép kín qua các điểm (viền lông, viền khiên)"""
    pts = [Vector(p) for p in pts]
    N = len(pts)
    mid = sum(pts, Vector()) / N
    v, f = [], []
    for i, p in enumerate(pts):
        t = (pts[(i + 1) % N] - pts[i - 1]).normalized()
        a = (p - mid)
        a = (a - t * a.dot(t)).normalized()
        b = t.cross(a)
        for k in range(sides):
            w = (k + 0.5) / sides * TAU
            v.append(p + a * math.cos(w) * r + b * math.sin(w) * r * squash)
    for i in range(N):
        for k in range(sides):
            f.append([i * sides + k, i * sides + (k + 1) % sides, (i + 1) % N * sides + (k + 1) % sides, (i + 1) % N * sides + k])
    p = closed(add(bone, "stone", v, f, [np.zeros(3)] * len(f)))
    p.update(smooth=smooth, glow=0.0)
    return paint(p, color if callable(color) else (lambda q, n, c: color))


class Face:
    """Dán mắt, mày, miệng lên mặt: toạ độ (x, y) tính từ tâm đầu, chiếu từ trước vào"""

    def __init__(self, *ps):
        self.t = tree(*ps)

    def at(self, x, y, lift=0.0):
        h, n, _, _ = self.t.ray_cast(Vector((HC.x + x, HC.y + y, 3)), Vector((0, 0, -1)))
        n = (n + Vector((0, 0, 0.8))).normalized()
        return h + n * lift, n

    def decal(self, x, y, pts, color, lift, glow=0.2):
        c, n = self.at(x, y, lift)
        r = Vector((0, 1, 0)).cross(n).normalized()
        u = n.cross(r)
        v = [c + r * a + u * b for a, b in pts]
        p = add("head", "stone", v, [list(range(len(v)))], [color])
        p.update(smooth=0, glow=glow)
        a, b, d = v[0], v[1], v[2]
        if (b - a).cross(d - a).dot(n) < 0:
            p["f"] = [p["f"][0][::-1]]
        return p

    def oval(self, x, y, rx, ry, color, lift, sides=8, glow=0.2, dx=0.0, dy=0.0):
        pts = [(dx + math.cos((k + 0.5) / sides * TAU) * rx, dy + math.sin((k + 0.5) / sides * TAU) * ry) for k in range(sides)]
        return self.decal(x, y, pts, color, lift, glow)

    def brow(self, pts, r, color, depth=0.022):
        ps = [self.at(x, y, 0.016)[0] for x, y in pts]
        return loft("head", ps, [(r * k, depth) for k in ((0.8, 1.0, 0.55) if len(ps) == 3 else (1, 0.6))], 4, color, up=Z)


def eyes(F, iris, x=0.122, y=-0.035, k=1.0, lash=INK):
    """Mắt to kiểu hoạt hình: viền, lòng trắng, tròng màu, con ngươi, đốm sáng"""
    white, dark = lin("#fffaf2"), iris * 0.22
    for s in (1, -1):
        F.decal(s * x, y, [(s * p * k, q * k) for p, q in ((-0.070, 0.030), (-0.050, 0.088), (0.010, 0.112), (0.062, 0.092), (0.092, 0.040), (0.070, -0.02), (-0.060, -0.02))], lash, 0.010)
        F.oval(s * x, y, 0.068 * k, 0.080 * k, white, 0.015)
        F.oval(s * x, y, 0.052 * k, 0.080 * k, iris, 0.020, dx=-s * 0.008, dy=0.006)
        F.oval(s * x, y, 0.032 * k, 0.047 * k, dark, 0.024, 6, dx=-s * 0.008, dy=0.006)
        F.oval(s * x, y, 0.021 * k, 0.025 * k, white, 0.028, 4, 0.6, dx=-0.018, dy=0.034)


# ───────────── thân người dùng chung ─────────────


def joints(b, cape=("chest", (0, 0.80, -0.17))):
    """Bộ khớp chung, thứ tự cố định. hand = từ khuỷu trở xuống, foot = từ gối trở xuống, weapon = cổ tay phải."""
    J = [("root", None, (0, 0.42, 0)), ("hips", "root", (0, 0.42, 0)), ("chest", "hips", (0, 0.50, 0)), ("head", "chest", tuple(NECK))]
    for s, L in ((1, "l"), (-1, "r")):
        J += [("arm." + L, "chest", tuple(b["S" + L])), ("hand." + L, "arm." + L, tuple(b["E" + L]))]
    for s, L in ((1, "l"), (-1, "r")):
        J += [("leg." + L, "root", (s * b["lx"], 0.40, 0)), ("foot." + L, "leg." + L, (s * b["lx"], 0.22, 0.0))]
    return J + [("cape", *cape), ("weapon", "hand.r", tuple(b["Hr"]))]


def body(w=1.0, skin=lin("#f4bd90"), hl=(0.40, 0.56, 0.22), hr=(0.42, 0.56, 0.20), lx=0.125):
    """Các mốc của thân: vai S, khuỷu E, bàn tay H"""
    b = dict(w=w, skin=skin, lx=lx)
    for s, L, h in ((1, "l", hl), (-1, "r", hr)):
        b["S" + L] = Vector((s * 0.255 * w, 0.755, 0))
        b["H" + L] = Vector((s * h[0], h[1], h[2]))
        b["E" + L] = Vector((s * (0.345 * w + 0.01), 0.575, -0.03))
    return b


def legs(b, pants, boot, cuff=None, r=0.095):
    def one(s, L):
        x = s * b["lx"]
        loft("leg." + L, [(x * 0.9, 0.46, 0), (x, 0.19, 0.0)], [r * 1.05, r * 0.86], 6, pants, up=Z)
        loft("foot." + L, [(x, 0.25, 0), (x, 0.06, -0.005)], [r * 0.98, r * 0.82], 6, boot, up=Z)
        if cuff:
            rings("foot." + L, (x, 0.20, 0), [(0, r * 1.22, r * 1.22), (0.065, r * 1.12, r * 1.12)], 7, cuff)
        loft("foot." + L, [(x, 0.06, -0.10), (x * 1.02, 0.075, 0.05), (x * 1.05, 0.05, 0.19)], [(0.076, 0.062), (0.102, 0.078), (0.062, 0.045)], 8, boot)

    mirror(one)


def arms(b, sleeve, fore, hand, r=0.082, fist=0.105, cuff=None, skip=""):
    def one(s, L):
        S, E, H = b["S" + L], b["E" + L], b["H" + L]
        loft("arm." + L, [S + Vector((-s * 0.02, 0.03, 0)), E + (E - S) * 0.12], [r * 1.1, r * 0.98], 7, sleeve)
        d = (H - E).normalized()
        loft("hand." + L, [E - d * 0.05, H - d * 0.05], [r * 0.92, r * 0.92], 7, fore)
        if cuff:
            loft("hand." + L, [H - d * 0.115, H - d * 0.045], [r * 1.28, r * 1.18], 7, cuff)
        if L not in skip:
            blob("hand." + L, H, (fist, fist * 0.92, fist), hand, 7, 4)
            # ngón cái
            loft("hand." + L, [H + Vector((-s * 0.06, 0.02, 0.055)), H + Vector((s * 0.025, 0.07, 0.095))], [0.038, 0.030], 4, hand)

    mirror(one)


def torso(b, color, y0=0.46, chest=0.235, waist=0.195, sides=10):
    w = b["w"]
    return rings("chest", (0, 0, 0), [(y0, waist * w, 0.155 * w), (0.60, waist * 1.10 * w, 0.176 * w, 0.005), (0.72, chest * w, 0.175 * w), (0.80, chest * 0.92 * w, 0.155 * w), (0.87, 0.12 * w, 0.11)], sides, color, power=1.15)


def belt(b, color, buckle=GOLD, y=0.47, r=0.208, h=0.062):
    w = b["w"]
    band("hips", (0, y, 0), [(0, r * w, r * 0.83 * w), (h, r * w, r * 0.83 * w)], 10, color, power=1.1)
    block("hips", (0, y + h / 2, r * 0.83 * w + 0.004), (0.088, h + 0.03, 0.03), buckle, buckle * 1.2, bevel=0.008)


def skirt(b, color, y0=0.26, top=0.5, r0=0.27, r1=0.195, sides=10, bone="hips"):
    w = b["w"]
    return rings(bone, (0, 0, 0), [(y0, r0 * w, r0 * 0.87 * w), (y0 * 0.4 + top * 0.6, (r1 * 0.7 + r0 * 0.3) * w, (r1 * 0.7 + r0 * 0.3) * 0.84 * w), (top, r1 * w, r1 * 0.82 * w)], sides, color)


def skull(b, low=False, ear=True, jaw=1.0):
    """Đầu tròn má phính; low: bỏ phần đỉnh đã bị mũ che"""
    sk = b["skin"]
    rs = [(-0.295, 0.11 * jaw, 0.11, 0.05), (-0.235, 0.205 * jaw, 0.205, 0.03), (-0.10, 0.295 * (0.5 + jaw / 2), 0.275, 0.01), (0.06, 0.312, 0.285), (0.20, 0.265, 0.25)]
    if not low:
        rs.append((0.30, 0.13, 0.13))
    # hơi tự sáng: mặt không bị mũ che tối
    p = rings("head", HC, rs, 11, lambda q, n, c: sk * (0.90 if q.y < HC.y - 0.2 else 1.0), smooth=60, power=1.12, glow=0.15)
    if ear:
        for s in (1, -1):
            blob("head", (HC.x + s * 0.318, HC.y - 0.06, -0.01), (0.045, 0.07, 0.055), sk * 0.94, 5, 3, smooth=70, glow=0.15)
    return p, Face(p)


def nose(F, col, r=0.034, y=-0.10):
    p, n = F.at(0, y)
    blob("head", p + n * 0.012, (r, r * 0.9, r * 1.1), col * 0.95, 6, 3, smooth=70, glow=0.15)


def blush(F, col, y=-0.135):
    for s in (1, -1):
        F.oval(s * 0.195, y, 0.042, 0.026, col, 0.011, 6, 0.0)


def mouth(F, w=0.05, h=0.045, y=-0.175, teeth=True, col=lin("#8c2f2c")):
    """Miệng cười hở răng"""
    F.decal(0, y, [(-w, 0.008), (-w * 0.55, -h * 0.75), (0, -h), (w * 0.55, -h * 0.75), (w, 0.008)], col, 0.013)
    if teeth:
        F.decal(0, y, [(-w * 0.85, 0.008), (-w * 0.7, -h * 0.3), (w * 0.7, -h * 0.3), (w * 0.85, 0.008)], lin("#fff6ea"), 0.017)


def head_done(n, extra=True):
    """Ngửa cả cụm đầu (đầu, mũ, chóp mũ) sau khi dựng xong"""
    turn([p for p in since(n) if p["bone"] == "head" or (extra and p["bone"] == "cape")], NECK, (TILT, 0, 0), (0, 0.0, 0.05))


def head_top(y):
    """Cao đỉnh đầu sau khi ngửa"""
    m = Euler((TILT, 0, 0), "XYZ").to_matrix()
    return round((m @ (Vector((0, HC.y + y, -0.02)) - NECK)).y + NECK.y, 3)


def hair_back(col, lo=-0.2, r=1.08, back=0.055, up=0.02, sides=10):
    """Khối tóc ôm sau gáy và đỉnh đầu, mặt lộ ra phía trước nhờ lùi lại"""
    return rings("head", (HC.x, HC.y + up, -back), [(lo, 0.23 * r, 0.21 * r), (lo + 0.10, 0.30 * r, 0.26 * r), (0.06, 0.315 * r, 0.285 * r), (0.20, 0.27 * r, 0.25 * r), (0.305, 0.13 * r, 0.13 * r)], sides, col)


def lock(x0, y0, z0, x1, y1, z1, w, c0, c1, th=0.04, bend=(0, 0, 0.03), bone="head"):
    return tuft(bone, (x0, HC.y + y0, z0), (x1, HC.y + y1, z1), w, th, c0, c1, bend=bend, normal=Z)


def pauldron(b, s, L, color, trim=None, r=0.135, y=0.02):
    S = b["S" + L]
    n = len(parts)
    rings("arm." + L, S + Vector((s * 0.035, y - 0.05, 0)), [(0, r * 1.0, r * 1.0), (0.055, r * 0.98, r * 0.98), (0.12, r * 0.66, r * 0.66), (0.145, r * 0.25, r * 0.25)], 8, color)
    if trim:
        band("arm." + L, S + Vector((s * 0.035, y - 0.075, 0)), [(0, r * 1.02, r * 1.02), (0.035, r * 1.1, r * 1.1)], 8, trim)
    turn(since(n), S, (0, 0, -s * 0.42))


def cape(top, bottom, w0, w1, lo, hi, trim=None, bone="cape"):
    """Áo choàng: dải vải cong, nếp sáng tối xen kẽ"""
    top, bottom = Vector(top), Vector(bottom)
    mid = top.lerp(bottom, 0.5) + Vector((0, 0.02, 0.02))
    end = bottom.lerp(top, 0.10)
    path = [top, mid, end, bottom] if trim is not None else [top, mid, bottom]
    rad = [(w0, 0.035), ((w0 * 0.42 + w1 * 0.58), 0.045), (w1 * 0.97, 0.045), (w1, 0.04)][: len(path)]
    k = [0]

    def tone(q, n, c):
        k[0] += 1
        base = mix(lo, hi, 0.5 + 0.5 * n.dot(LIGHT)) * (0.88 if k[0] % 2 else 1.1)
        return trim if trim is not None and (q - top).length > (end - top).length * 1.01 else base

    return loft(bone, path, rad, 8, tone, up=Z)


# ───────────── vũ khí: đặt theo trục đứng qua bàn tay rồi nghiêng ─────────────


def blade(H, L, w, lo, hi, glow=0.0, th=0.022):
    """Lưỡi kiếm tiết diện thoi, hai nửa hai sắc"""
    p = loft("weapon", [H + Vector((0, 0.10, 0)), H + Vector((0, 0.16, 0)), H + Vector((0, 0.10 + L * 0.8, 0)), H + Vector((0, 0.10 + L, 0))], [(w * 0.75, th), (w, th), (w * 1.02, th), (0.004, 0.004)], 4, lo, glow=glow, up=Z)
    # xoay 45° để cạnh sắc nằm ngang
    for i, v in enumerate(p["v"]):
        ring, k = divmod(i, 4)
        a = k / 4 * TAU
        ww = [(w * 0.75, th), (w, th), (w * 1.02, th), (0.004, 0.004)][ring]
        p["v"][i] = Vector((H.x + math.cos(a) * ww[0], v.y, H.z + math.sin(a) * ww[1]))
    return paint(p, lambda q, n, c: hi if (n.x < 0) == (n.z > 0) else lo)


def pole(H, y0, y1, r, lo, hi, sides=6, bend=0.0):
    n = 4 if bend else 2
    pts = [H + Vector((bend * math.sin(k / (n - 1) * math.pi * 1.6), y0 + (y1 - y0) * k / (n - 1), 0)) for k in range(n)]
    return loft("weapon", pts, [r * (0.9 + 0.2 * k / (n - 1)) for k in range(n)], sides, fac(lo, hi), up=Z)


# ───────────── bộ đồ nghề mềm cho lính và xạ thủ (16/12): thân nặn liền khối, màu chuyển theo đỉnh ─────────────


def sleek(p, lo=None, hi=None, k=1.0):
    """Bo mịn một khối dựng bằng loft / rings; có lo, hi thì tô lại theo hướng sáng"""
    return soften(p, (lambda v, n, c: mix(lo, hi, 0.5 + 0.55 * k * n.dot(LIGHT))) if lo is not None else None)


def metal_wash(y0, y1, low=0.60, high=1.06):
    """Kim loại vẽ tay: bụng tối, vai sáng, vệt loé ở chỗ hướng sáng"""
    base = wash(y0, y1, low, high, 0.10)
    L = np.array(LIGHT)

    def fn(V, N, col):
        k = N @ L
        shine = np.clip((k - 0.72) * 3.4, 0, 1)[:, None] * 0.55
        under = np.clip(0.15 - k, 0, 1)[:, None] * 0.35
        c = base(V, N, col) * (1 - under)
        return c + (np.ones(3) - c) * shine

    return fn


def cuff_ring(bone, path, radii, lo, hi, sides=8):
    """Cổ tay, cổ ủng: vành phồng tách riêng để ranh giới hai màu sắc gọn"""
    p = loft(bone, path, radii, sides, np.ones(3), up=Z)
    p["f"], p["c"] = p["f"][: -2 or None], p["c"][: -2 or None]
    sleek(p, lo, hi)
    return p


def legs_soft(b, pants, boot, cuff, r=0.095, tris=84, tint=None, knee=None, toe=1.12):
    def one(s, L):
        x = s * b["lx"]
        sleek(loft("leg." + L, [(x * 0.88, 0.48, 0), (x * 0.97, 0.34, 0.006), (x, 0.20, 0.004)], [r * 1.16, r * 1.14, r * 0.92], 7, np.ones(3), up=Z), pants * 0.66, pants * 1.08)
        c = Clay()
        c.limb([(x, 0.22, 0), (x, 0.09, -0.012)], [r * 0.98, r * 0.88], boot, "foot." + L, 0.012)
        c.ball((x * 1.03, 0.062, 0.045), (0.094, 0.070, 0.145), boot, "foot." + L, 0.03)
        c.ball((x * 1.05, 0.072, 0.135), (0.090, 0.070, 0.082), boot * toe, "foot." + L, 0.018)
        c.mesh(tris, 0.016, tint or wash(-0.02, 0.30, 0.62, 1.12), edge=0.25, cavity=0.3)
        cuff_ring("foot." + L, [(x, 0.185, 0.002), (x, 0.222, 0.004), (x, 0.262, 0.004)], [r * 1.10, r * 1.36, r * 1.16], cuff * 0.68, cuff * 1.08)
        if knee is not None:
            p = ball("leg." + L, "stone", (x, 0.325, 0.082), (0.066, 0.060, 0.046), knee, knee, 8, 4)
            sleek(p, knee * 0.6, knee * 1.1)

    mirror(one)


def arms_soft(b, sleeve, cuff, hand, r=0.082, fist=0.100, tris=64, tint=None, puff=1.0, hand_tint=None, hand_tris=84):
    """Tay áo liền qua khuỷu, cổ tay rời, bàn tay nắm có ngón chồng nhau quanh cán"""
    def one(s, L):
        S, E, H = b["S" + L], b["E" + L], b["H" + L]
        A, F = "arm." + L, "hand." + L
        d = (H - E).normalized()
        c = Clay()
        c.limb([S + Vector((-s * 0.03, 0.015, 0)), S.lerp(E, 0.55) + Vector((s * 0.012, 0, 0)), E], [r * 1.22 * puff, r * 1.14 * puff, r * 0.98], sleeve, A, 0.02)
        c.limb([E, H - d * 0.09], [r * 0.98, r * 1.00], sleeve, F, 0.02)
        c.mesh(tris, 0.016, tint or wash(0.40, 0.86, 0.78, 1.12), edge=0.1, cavity=0.3)
        cuff_ring(F, [H - d * 0.150, H - d * 0.100, H - d * 0.050], [r * 1.12, r * 1.32, r * 1.10], cuff * 0.68, cuff * 1.10)
        c = Clay()
        c.ball(H, (fist * 0.95, fist * 0.98, fist * 0.92), hand, F)
        for i in (-1, 0, 1):
            y = i * fist * 0.50
            c.limb([H + Vector((s * fist * 0.66, y, fist * 0.35)), H + Vector((s * fist * 0.10, y, fist * 0.94)), H + Vector((-s * fist * 0.45, y, fist * 0.70))], [fist * 0.30] * 3, hand * 1.04, F, 0.006)
        c.limb([H + Vector((-s * fist * 0.62, fist * 0.10, fist * 0.20)), H + Vector((-s * fist * 0.42, fist * 0.72, fist * 0.62))], [fist * 0.34, fist * 0.27], hand * 1.06, F, 0.008)
        c.mesh(hand_tris, 0.014, hand_tint or wash(H.y - 0.14, H.y + 0.10, 0.80, 1.06), edge=0.20, cavity=0.5)

    mirror(one)


def torso_soft(b, color, tris=96, tint=None, chest=1.0):
    """Ngực và bụng liền khối. Trả về khối để dán yếm, huy hiệu."""
    w = b["w"]
    c = Clay()
    c.ball((0, 0.715, 0), (0.238 * w * chest, 0.150, 0.172 * w * chest), color, "chest", 0.05)
    c.ball((0, 0.555, 0.005), (0.200 * w, 0.150, 0.165 * w), color, "chest", 0.06)
    c.limb([(0, 0.80, 0), (0, 0.88, 0.01)], [0.12, 0.09], color, "chest", 0.04)
    c.mesh(tris, 0.018, tint or wash(0.40, 0.86, 0.80, 1.12), edge=0.1, cavity=0.3)
    return c


def bib(c, pts, color, hem=None, lift=0.012, bone="chest", y0=0.0):
    """Yếm, tấm ốp ngực dán ôm theo thân; hem = màu viền"""
    mid = Vector((sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)))
    grow = lambda k: [(mid.x + (x - mid.x) * k, mid.y + (y - mid.y) * k) for x, y in pts]
    if hem is not None:
        c.patch(bone, (0, 0, 0.2), grow(1.20), (0, 0.1, 1), hem, lift * 0.6, rings=2)
    return c.patch(bone, (0, 0, 0.2), pts, (0, 0.1, 1), color * 0.82, lift * 1.4, c1=color * 1.18, dome=0.008, rings=2)


def pleats(b, y0, y1, r0, r1, lo, hi, trim=None, folds=7, sides=14, bone="hips", deep=0.07, hem=0.16):
    """Vạt áo xếp nếp: gấu lượn sóng, rãnh nếp tối; viền gấu là dải riêng nên ranh giới màu gọn"""
    w = b["w"]
    bands = [(0, 1, False)] if trim is None else [(0, hem, True), (hem, 1, False)]
    for h0, h1, edge in bands:
        v, vc, vn, f = [], [], [], []
        for h in (h0, h1):
            k = (1 - h) ** 1.3
            R = r1 + (r0 - r1) * k + (0.006 if edge else 0)
            for i in range(sides):
                a = i / sides * TAU
                wave = math.cos(folds * a)
                q = R * (1 + deep * k * wave)
                v.append(Vector((math.sin(a) * q * w, y0 + (y1 - y0) * h - 0.012 * k * wave, math.cos(a) * q * 0.86 * w)))
                n = Vector((math.sin(a), 0.25, math.cos(a))).normalized()
                vn.append(n)
                tone = mix(lo, hi, 0.45 + 0.35 * n.dot(LIGHT) + 0.28 * wave * k - 0.22 * h)
                vc.append(np.clip(trim * (0.88 + 0.16 * wave + 0.2 * n.dot(LIGHT)) if edge else tone, 0, 1))
        for i in range(sides):
            i2 = (i + 1) % sides
            f.append([i, i2, sides + i2, sides + i])
        if h0 == 0:
            f.append(list(range(sides))[::-1])
            for i in range(sides):
                v.append(v[i]); vn.append(Vector((0, -1, 0))); vc.append(lo * 0.45)
            f[-1] = [x + 2 * sides for x in f[-1]]
        p = add(bone, "stone", v, f, [np.zeros(3)] * len(f))
        p.update(vn=vn, vc=vc, glow=0.0)


def scarf(b, lo, hi, tris=80, tail=True, y=0.825, r=1.0):
    """Khăn quàng hai vòng phồng, một đuôi khăn vắt trước ngực"""
    c = Clay()
    ring = lambda y, rx, rz, w, n=10: [(math.sin(i / n * TAU) * rx, y + 0.012 * math.sin(i * 2.1), math.cos(i / n * TAU) * rz + 0.012) for i in range(n + 1)]
    c.limb(ring(y, 0.150 * r, 0.125 * r, 0), [0.052] * 11, hi, "chest", 0.01)
    c.limb(ring(y + 0.055, 0.125 * r, 0.105 * r, 0), [0.046] * 11, hi, "chest", 0.008)
    if tail:
        c.limb([(0.055, y - 0.01, 0.165 * r), (0.085, y - 0.10, 0.205), (0.095, y - 0.215, 0.212)], [0.040, 0.048, 0.050], hi, "chest", 0.012, ((0, 0.1, 1), 0.45))
    c.mesh(tris, 0.016, lambda V, N, col: lo + (hi * 1.06 - lo) * np.clip(0.45 + 0.6 * (N @ np.array(LIGHT)), 0, 1)[:, None], edge=0.15, cavity=0.5)


# khuôn mặt


def head_soft(b, tris=210, ears=True, jaw=1.0, brow=0.0, rosy=lin("#ff8f78")):
    """Đầu tròn, má phính, cằm nhỏ, mũi hếch; má và mũi ửng hồng. Trả về khối để dán mắt, miệng."""
    sk = b["skin"]
    x, y, z = HC
    c = Clay()
    c.ball((x, y + 0.015, z), (0.308, 0.290, 0.282), sk, "head")
    for s in (1, -1):
        c.ball((x + s * 0.135, y - 0.135, z + 0.075), (0.165 * jaw, 0.135, 0.180), sk, "head", 0.07)
        if ears:
            c.ball((x + s * 0.315, y - 0.050, z - 0.005), (0.040, 0.074, 0.056), sk * 0.96, "head", 0.015)
    c.ball((x, y - 0.225, z + 0.115), (0.115 * jaw, 0.080, 0.120), sk, "head", 0.06)
    c.ball((x, y - 0.098, z + 0.288), (0.034, 0.030, 0.034), sk * 0.99, "head", 0.022)

    def tone(V, N, col):
        low = np.clip((HC.y - 0.16 - V[:, 1:2]) * 4.5, 0, 1)
        near = sum(np.exp(-(((V - np.array([s * 0.195, HC.y - 0.135, 0.22])) / 0.085) ** 2).sum(1)) for s in (1, -1)) + 0.7 * np.exp(-(((V - np.array([0, HC.y - 0.10, 0.33])) / 0.045) ** 2).sum(1))
        c1 = col * (1.02 - 0.20 * low + 0.05 * N[:, 1:2])
        return c1 + (rosy * 0.95 - c1) * np.clip(near * 0.42, 0, 1)[:, None]

    p = c.mesh(tris, 0.018, tone, mirrored=True)
    p["glow"] = 0.15
    return c


def stick(c, x, y, pts, color, lift, glow=0.2, c1=None, dome=0.0, tilt=0.0):
    """Dán một miếng lên mặt tại (x, y) tính từ tâm đầu"""
    return c.patch("head", (HC.x + x, HC.y + y, HC.z + 0.2), pts, (x * 1.4, tilt, 1), color, lift, glow, dome=dome, c1=c1)


def eyes_soft(c, iris, x=0.125, y=-0.030, k=1.0, lash=INK, lid=None, look=0.0):
    """Mắt to: mi đậm có đuôi, lòng trắng, tròng trên sẫm dưới sáng, con ngươi, hai đốm sáng. lid = (nghiêng, mức): mí trên che bớt"""
    white, dark = lin("#fffdf8"), iris * 0.16
    for s in (1, -1):
        cut = (s * lid[0], 0.092 * k * lid[1]) if lid else None
        # mi trên dày, đuôi mắt hất lên, không viền dưới: nhìn từ xa vẫn rõ mặt
        arc = [(-0.074, -0.012), (-0.076, 0.040), (-0.052, 0.086), (-0.010, 0.110), (0.040, 0.106), (0.078, 0.078), (0.108, 0.062), (0.088, 0.020), (0.076, -0.020)]
        if cut:
            top = lambda u, q: min(q, math.tan(cut[0] * s) * u + cut[1] / k + 0.030)
            arc = [(u, top(u, q)) for u, q in arc]
        pts = [(s * u * k, q * k) for u, q in arc]
        stick(c, s * x, y, pts if s < 0 else pts[::-1], lash, 0.006)
        stick(c, s * x, y, ellipse(0.066 * k, 0.082 * k, 12, cut=cut), white, 0.011)
        ix = -s * 0.006 + look
        stick(c, s * x, y, ellipse(0.054 * k, 0.078 * k, 12, cut=(cut[0], cut[1] * 0.97) if cut else None, dx=ix, dy=-0.001), iris * 0.55, 0.016, c1=iris * 1.3)
        stick(c, s * x, y, ellipse(0.030 * k, 0.045 * k, 8, dx=ix, dy=0.002), dark, 0.022)
        stick(c, s * x, y, ellipse(0.0195 * k, 0.0230 * k, 6, dx=ix - 0.020 * k, dy=0.030 * k), white, 0.028, 0.7)
        stick(c, s * x, y, ellipse(0.0100 * k, 0.0115 * k, 5, dx=ix + 0.020 * k, dy=-0.034 * k), white, 0.028, 0.5)


def brows_soft(c, pts, r, color):
    """Mày: thon hai đầu, nổi nhẹ trên trán"""
    for s in (1, -1):
        ps = []
        for x, y in pts:
            h = c.hit((HC.x + s * x, HC.y + y, 1.2), (0, 0, -1))
            ps.append(h[0] + h[1] * 0.010)
        p = loft("head", ps, [(r * k, 0.020) for k in ((0.75, 1.0, 0.45) if len(ps) == 3 else (0.7, 1.0, 0.9, 0.35))], 5, color, up=Z)
        sleek(p, color * 0.8, color * 1.15)


def smile(c, w=0.06, h=0.055, y=-0.180, teeth=True, tongue=True, col=lin("#7d2430")):
    """Miệng cười: khoang miệng, răng trên, lưỡi"""
    n = 7
    top = [(w * (1 - 2 * i / (n - 1)), 0.010 * (abs(1 - 2 * i / (n - 1)) ** 2)) for i in range(n)]
    bot = [(-w * math.cos(math.pi * i / 6), -h * math.sin(math.pi * i / 6)) for i in range(1, 6)]
    stick(c, 0, y, top + bot, col, 0.006)
    if tongue:
        stick(c, 0, y, ellipse(w * 0.52, h * 0.30, 8, dy=-h * 0.62), lin("#f0707c"), 0.010)
    if teeth:
        stick(c, 0, y, [(-w * 0.80, 0.004), (w * 0.80, 0.004), (w * 0.62, -h * 0.34), (-w * 0.62, -h * 0.34)][::-1], lin("#fffaf0"), 0.011)


def hair_soft(lo, hi, clumps, tris=170, back=0.045, size=1.0, low=-0.16, cap=True):
    """Tóc nặn từng lọn: clumps = [(gốc, ngọn, bề rộng[, cong])…] tính từ tâm đầu"""
    c = Clay()
    x, y, z = HC
    if cap:
        c.ball((x, y + 0.045, z - back), (0.330 * size, 0.300 * size, 0.290 * size), hi, "head")
    else:
        c.ball((x, y - 0.03, z - back - 0.02), (0.330 * size, 0.215, 0.285 * size), hi, "head")
        c.ball((x, y + low, z - back - 0.07), (0.285 * size, 0.17, 0.215 * size), hi, "head", 0.06)
    for a, e, w, *bend in clumps:
        c.tuft(HC + Vector(a), HC + Vector(e), w, hi, hi * 1.1, "head", bend[0] if bend else (0, 0, 0.03), 0.018)

    def tone(V, N, col):
        k = np.clip(0.42 + 0.55 * (N @ np.array(LIGHT)) + 0.25 * np.clip((V[:, 1] - HC.y) * 2.5, -1, 1), 0, 1)
        return lo + (hi * 1.1 - lo) * k[:, None]

    return c.mesh(tris, 0.018, tone, edge=0.25, cavity=0.55)


def cape_soft(top, bottom, w0, w1, lo, hi, trim=None, folds=3, bone="cape", curve=0.06, hem=0.90):
    """Áo choàng xếp nếp, ôm vai, mép cong; hai mặt, gấu viền là dải riêng"""
    top, bottom = Vector(top), Vector(bottom)
    cols = 6
    n = cols + 1

    def at(t, i):
        u = i / cols * 2 - 1
        w = w0 + (w1 - w0) * t ** 0.8
        wave = math.cos(u * folds * math.pi)
        mid = top.lerp(bottom, t) + Vector((0, 0.02, -0.03)) * math.sin(t * math.pi)
        return mid + Vector((u * w, -0.02 * abs(u) * t, (1 - abs(u) ** 1.5) * -curve + 0.10 * (1 - t) * u * u - 0.028 * wave * t)), wave

    def strip(ts, edge):
        v, vc, f = [], [], []
        for t in ts:
            for i in range(n):
                p, wave = at(t, i)
                v.append(p)
                vc.append(np.clip(trim * (0.95 - 0.15 * wave) if edge else mix(lo, hi, 0.45 - 0.38 * wave * (0.4 + 0.6 * t) + 0.25 * (1 - t)), 0, 1))
        m = len(ts)
        for j in range(m - 1):
            for i in range(cols):
                f.append([j * n + i, (j + 1) * n + i, (j + 1) * n + i + 1, j * n + i + 1])
        q = f[0]
        if (v[q[1]] - v[q[0]]).cross(v[q[3]] - v[q[0]]).z > 0:
            f = [x[::-1] for x in f]
        nn = [Vector() for _ in v]
        for q in f:
            u = (v[q[1]] - v[q[0]]).cross(v[q[3]] - v[q[0]])
            for i in q:
                nn[i] += u
        nn = [x.normalized() for x in nn]
        N, k = len(v), 0.015 if edge else 0.011
        edges = {}
        for q in f:
            for a, b in zip(q, q[1:] + q[:1]):
                edges[(a, b)] = 1
        rim = [[b, a, a + N, b + N] for a, b in edges if (b, a) not in edges]
        faces = f + [[i + N for i in q[::-1]] for q in f] + rim
        p = add(bone, "stone", [a + u * k for a, u in zip(v, nn)] + [a - u * k for a, u in zip(v, nn)], faces, [np.zeros(3)] * len(faces))
        p.update(vn=nn + [-u for u in nn], vc=vc + [x * 0.62 for x in vc], glow=0.0, clay=True)

    if trim is None:
        strip([0, 0.35, 0.70, 1.0], False)
    else:
        strip([0, 0.32, 0.64, hem], False)
        strip([hem, 1.0], True)


# ───────────── động tác dùng chung ─────────────


def tween(keys, n):
    """keys = [(khung, tư thế)…] → n tư thế, vào ra êm"""
    out = []
    for i in range(n):
        a = max((k for k in keys if k[0] <= i), key=lambda k: k[0])
        b = min((k for k in keys if k[0] >= i), key=lambda k: k[0])
        t = 0 if a[0] == b[0] else (i - a[0]) / (b[0] - a[0])
        t = t * t * (3 - 2 * t)
        q = {}
        for j in {**a[1], **b[1]}:
            u, v = ((*k[1].get(j, ()), *(0,) * (6 - len(k[1].get(j, ())))) for k in (a, b))
            q[j] = tuple(x + (y - x) * t for x, y in zip(u, v))
        out.append(q)
    return out


def ground(J, clips, hop):
    """Hạ / nâng gốc để bàn chân (lúc ngã: cả người) chạm đúng mặt đất ở mọi tư thế; hop[clip](t) = độ nảy thêm"""
    names = [j[0] for j in J]
    for name, (_, keys) in clips.items():
        ps = [p for p in parts if name == "death" or p["bone"].startswith("foot")]
        geo = dict(P=[v for p in ps for v in p["v"]], J=[names.index(p["bone"]) for p in ps for _ in p["v"]], joints=J)
        for i, q in enumerate(keys):
            low = min(p.y for p in posed(geo, q))
            r = list((*q.get("root", ()), *(0,) * (6 - len(q.get("root", ())))))
            r[4] += hop.get(name, lambda t: 0)(i / len(keys)) - low
            q["root"] = tuple(r)


def walk(t, shield=True):
    a = t * TAU
    s, c = math.sin(a), math.cos(a)
    q = {"root": (0, 0, 0.075 * c, 0.03 * c, 0, 0), "hips": (0.04, 0.16 * s, 0), "chest": (0.07, -0.32 * s, -0.03 * c), "head": (-0.06 + 0.03 * math.cos(2 * a), 0.16 * s, 0.03 * c),
         "cape": (0.30 + 0.12 * math.sin(2 * a + 0.8), 0, 0.06 * s)}
    for L, k in (("l", 1), ("r", -1)):
        q["leg." + L] = (-0.80 * k * s, 0, 0)
        q["foot." + L] = (0.10 + 0.85 * max(0, k * c), 0, 0)
    sw = 0.22 if shield else 0.65
    q["arm.l"] = (sw * s, 0, 0.06)
    q["hand.l"] = (-0.08 * s, 0, 0)
    q["arm.r"] = (-0.42 * s, 0, -0.06)
    q["hand.r"] = (-0.10 + 0.10 * s, 0, 0)
    q["weapon"] = (0.16 + 0.22 * s, 0, 0)
    return q


def idle(t, k=1.0):
    """Thở, dồn trọng tâm; t = 0 là dáng nghỉ"""
    a = t * TAU
    b, s = (1 - math.cos(a)) / 2, math.sin(a)
    return {"hips": (0, 0.04 * s, 0.03 * s * k, 0.018 * s * k, -0.014 * b, 0), "chest": (-0.045 * b, 0.05 * s * k, -0.02 * s, 0, 0.010 * b, 0), "head": (0.03 * b, -0.05 * s * k, -0.03 * s * k, 0, 0.004 * b, 0),
            "arm.l": (-0.05 * b, 0, 0.07 * b), "arm.r": (-0.05 * b, 0, -0.07 * b), "hand.l": (-0.06 * b, 0, 0), "hand.r": (-0.06 * b, 0, 0), "weapon": (0.08 * b, 0, 0.03 * s), "cape": (0.10 * b, 0, 0.05 * s)}


def lunge(l, r):
    """Chân trước chân sau"""
    return {"leg.l": (-l, 0, 0), "foot.l": (l * 0.75, 0, 0), "leg.r": (r, 0, 0), "foot.r": (0.10, 0, 0)}


def slash():
    """Vung kiếm từ sau vai bổ chéo xuống trước"""
    up = {"root": (0, 0, 0, 0, 0, -0.05), "hips": (-0.05, -0.20, 0), "chest": (-0.16, -0.55, 0.06), "head": (0.05, 0.55, 0), "arm.r": (-2.35, 0, 0.50), "hand.r": (0.25, 0, 0), "weapon": (1.65, 0, -0.2), "arm.l": (-0.45, 0, 0.15), "cape": (0.1, 0, 0), **lunge(0.10, 0.22)}
    hit = {"root": (0, 0, 0, 0, 0, 0.14), "hips": (0.14, 0.22, 0), "chest": (0.26, 0.62, -0.05), "head": (-0.26, -0.55, 0), "arm.r": (-0.95, 0.35, 0.15), "hand.r": (0.55, 0, 0), "weapon": (1.45, 0, 0), "arm.l": (0.45, 0, 0.35), "cape": (0.65, 0, 0), **lunge(0.62, 0.50)}
    low = {**hit, "chest": (0.34, 0.80, -0.08), "head": (-0.30, -0.65, 0), "arm.r": (-0.55, 0.45, 0.10), "weapon": (1.40, 0, 0), "cape": (0.45, 0, 0)}
    return tween([(0, {}), (3, up), (4, hit), (5, low), (9, {})], 10)


def stab():
    """Kéo giáo về rồi đâm thẳng tới trước"""
    up = {"root": (0, 0, 0, 0, 0, -0.08), "hips": (-0.06, -0.25, 0), "chest": (-0.10, -0.65, 0), "head": (0.02, 0.62, 0), "arm.r": (0.75, 0, -0.25), "hand.r": (-0.85, 0, 0), "weapon": (1.55, 0, 0), "arm.l": (-0.55, 0, 0.1), **lunge(0.12, 0.30)}
    hit = {"root": (0, 0, 0, 0, 0, 0.18), "hips": (0.10, 0.25, 0), "chest": (0.16, 0.50, 0), "head": (-0.16, -0.45, 0), "arm.r": (-1.15, 0.1, 0.05), "hand.r": (0.95, 0, 0), "weapon": (1.50, 0, 0), "arm.l": (0.55, 0, 0.35), **lunge(0.70, 0.50)}
    return tween([(0, {}), (3, up), (4, hit), (5, {**hit, "root": (0, 0, 0, 0, 0, 0.21)}), (9, {})], 10)


def fall():
    """Trúng đòn, ngả người rồi ngã ngửa, vũ khí rơi sang bên"""
    hit = {"root": (-0.28, 0, 0.05, 0, 0, -0.06), "chest": (-0.22, 0.15, 0), "head": (-0.15, 0, 0.1), "arm.l": (-0.9, 0, 0.6), "arm.r": (-0.9, 0, -0.6), "leg.l": (-0.25, 0, 0), "leg.r": (0.1, 0, 0), "weapon": (0, 0, 0.4), "cape": (0.3, 0, 0)}
    mid = {"root": (-0.95, 0.10, 0.10, 0, 0, -0.14), "chest": (-0.05, 0.1, 0), "head": (0.30, 0, 0.1), "arm.l": (-1.0, 0, 0.9), "arm.r": (-0.8, 0, -0.9), "hand.r": (0.6, 0, 0), "leg.l": (-0.75, 0, 0.05), "foot.l": (0.6, 0, 0), "leg.r": (-0.35, 0, 0), "foot.r": (0.5, 0, 0), "weapon": (-0.4, 0, 0.5), "cape": (0.1, 0, 0)}
    lie = {"root": (-1.36, 0.16, 0.12, 0, 0, -0.10), "chest": (0, 0.05, 0), "head": (0.05, 0.22, 0.12), "arm.l": (-0.2, 0, 0.85), "hand.l": (1.1, 0, 0), "arm.r": (0.05, 0, -0.75), "hand.r": (1.35, 0, 0), "leg.l": (-0.22, 0, 0.20), "foot.l": (0.35, 0, 0), "leg.r": (0.05, 0, -0.22), "weapon": (-1.35, 0, 0.15), "cape": (-0.08, 0, 0)}
    bump = {**lie, "leg.l": (-0.50, 0, 0.20), "leg.r": (-0.22, 0, -0.22), "head": (0.28, 0.2, 0.12), "arm.l": (-0.6, 0, 0.85)}
    return tween([(0, {}), (2, hit), (4, mid), (6, bump), (8, lie)], 9)


def cheer(t, both=False, amp=1.0):
    """Nhảy lên giơ cao vũ khí"""
    a = t * TAU
    up = max(0, math.sin(a))
    q = {"hips": (0, 0, 0.03 * math.cos(a)), "chest": (-0.10 - 0.06 * up, 0.12 * math.cos(a), 0), "head": (-0.05 - 0.08 * up, 0, 0.06 * math.cos(a)), "cape": (0.15 + 0.35 * max(0, math.sin(a - 0.8)), 0, 0),
         "arm.r": (-2.45 - 0.12 * math.sin(a), 0, 0.55), "hand.r": (0.80, 0, 0), "weapon": (1.65 + 0.10 * math.sin(a), 0, -0.15), "leg.l": (-0.45 * up, 0, 0.12 * up), "foot.l": (0.75 * up, 0, 0), "leg.r": (-0.25 * up, 0, -0.12 * up), "foot.r": (0.6 * up, 0, 0)}
    q["arm.l"] = (-2.4 * amp, 0, -0.60) if both else (-0.35 - 0.15 * up, 0, 0.25)
    q["hand.l"] = (0.8 + 0.2 * up, 0, 0) if both else (-0.5, 0, 0)
    return q


# bước đi nhún: người cao nhất lúc hai chân ngang nhau
HOP = {"cheer": lambda t: 0.16 * max(0, math.sin(t * TAU)), "walk": lambda t: 0.035 * math.cos(t * TAU) ** 2}


def soldier(attack, shield=True):
    return {"walk": (0.7, [walk(i / 12, shield) for i in range(12)]), "idle": (1.6, [idle(i / 12) for i in range(12)]), "attack": (0.6, attack), "death": (0.8, fall()), "cheer": (0.9, [cheer(i / 12) for i in range(12)])}


def crew(attack, both=False, k=1.0):
    return {"idle": (1.8, [idle(i / 12, k) for i in range(12)]), "attack": (0.6, attack), "cheer": (0.9, [cheer(i / 12, both) for i in range(12)])}


# ───────────── Dân Binh ─────────────


def linh1():
    b = body()
    CLOTH, CLOTH_D = lin("#fff0c8"), lin("#c99f62")
    STRAW, STRAW_D = lin("#ffdc6e"), lin("#c5832a")
    BLUE, BLUE_D = lin("#3f8cf5"), lin("#1f45a8")
    HAIR, HAIR_D = lin("#8a4c28"), lin("#472411")
    PANT, BOOT = lin("#8d6238"), lin("#6d4024")
    legs_soft(b, PANT, BOOT, lin("#d9a565"), tris=72)
    # áo vải nhà quê, yếm da buộc dây
    t = torso_soft(b, CLOTH)
    bib(t, [(-0.150, 0.50), (0.150, 0.50), (0.150, 0.66), (0.105, 0.765), (-0.105, 0.765), (-0.150, 0.66)], LEATHER * 1.15)
    pleats(b, 0.285, 0.50, 0.265, 0.200, CLOTH_D, CLOTH, LEATHER * 1.25)
    sleek(band("hips", (0, 0.465, 0), [(0, 0.215, 0.182), (0.030, 0.224, 0.190), (0.062, 0.214, 0.181)], 12, np.ones(3)), LEATHER_D, LEATHER)
    block("hips", (0, 0.497, 0.190), (0.088, 0.080, 0.030), GOLD, GOLD * 1.2, bevel=0.012)
    arms_soft(b, CLOTH, LEATHER, b["skin"], tris=50, hand_tris=60)
    scarf(b, BLUE_D, BLUE, 66)
    n = len(parts)
    c = head_soft(b, 184)
    eyes_soft(c, lin("#8a5420"))
    brows_soft(c, [(0.048, 0.092), (0.125, 0.118), (0.205, 0.082)], 0.025, HAIR_D)
    smile(c, 0.070, 0.066)
    hair_soft(HAIR_D, HAIR, [
        ((0.18, 0.15, 0.20), (0.290, 0.045, 0.235), 0.070), ((0.07, 0.17, 0.25), (0.135, 0.125, 0.315), 0.065), ((-0.05, 0.17, 0.26), (-0.030, 0.118, 0.330), 0.065), ((-0.16, 0.16, 0.22), (-0.235, 0.070, 0.270), 0.070),
        ((0.28, 0.10, 0.06), (0.322, -0.12, 0.085), 0.080), ((-0.28, 0.10, 0.06), (-0.322, -0.12, 0.085), 0.080),
        ((0.11, -0.12, -0.20), (0.15, -0.29, -0.23), 0.080), ((-0.11, -0.12, -0.20), (-0.15, -0.29, -0.23), 0.080), ((0, -0.12, -0.22), (0.0, -0.32, -0.25), 0.080)], 98, cap=False)
    # nón rơm đội ngửa, vành lượn nhẹ, mép sờn
    m = len(parts)
    rs = [(-0.030, 0.475, 0.415, -0.04), (0.002, 0.492, 0.430, -0.04), (0.040, 0.385, 0.345, -0.02), (0.095, 0.305, 0.285), (0.195, 0.262, 0.245), (0.265, 0.165, 0.155), (0.287, 0.05, 0.05)]
    hat = rings("head", (0, HC.y + 0.135, -0.03), rs, 16, np.ones(3))
    for i, v in enumerate(hat["v"]):
        if i < 32:
            a = (i % 16) / 16 * TAU
            v.y += 0.022 * math.sin(3 * a + 0.6)

    def straw(v, nn, _):
        i = round(math.atan2(v.z + 0.03, v.x) / TAU * 16)
        return mix(STRAW_D, STRAW, 0.45 + 0.55 * nn.dot(LIGHT)) * (0.88 if i % 2 else 1.06) if nn.y > -0.1 else STRAW_D * 0.75

    soften(hat, straw)
    sleek(band("head", (0, HC.y + 0.135, -0.03), [(0.085, 0.322, 0.302), (0.120, 0.318, 0.298), (0.155, 0.292, 0.274)], 16, np.ones(3)), BLUE_D, BLUE)
    sleek(tuft("head", (0.27, HC.y + 0.25, 0.08), (0.43, HC.y + 0.47, -0.04), 0.060, 0.020, np.ones(3), lin("#ff6b4a"), bend=(0.04, 0.02, 0), normal=(0, 0.3, 1)))
    turn(since(m), (0, HC.y + 0.15, 0), (-0.27, 0, 0.05), (0, 0.02, -0.01))
    head_done(n)
    # giáo mũi to, tua đỏ
    H = b["Hr"]
    m = len(parts)
    sleek(pole(H, -0.52, 0.62, 0.032, WOOD_D, WOOD * 1.15), WOOD_D, WOOD * 1.2)
    for y in (0.58, 0.625):
        sleek(loft("weapon", [H + Vector((0, y, 0)), H + Vector((0, y + 0.035, 0))], [0.046, 0.042], 7, GOLD_D, up=Z), GOLD_D, GOLD)
    blade(H + Vector((0, 0.54, 0)), 0.32, 0.098, lin("#9db0d0"), lin("#f8fbff"), 0.2, 0.036)
    for s in (1, -1):
        sleek(tuft("weapon", H + Vector((0, 0.60, 0.02)), H + Vector((s * 0.095, 0.43, 0.05)), 0.045, 0.024, lin("#ff6a52"), lin("#b8242a"), normal=Z))
    turn(since(m), H, (0.10, 0, 0.10))
    # khiên gỗ tròn viền thép, đinh tán
    m = len(parts)
    c = b["Hl"] + Vector((0.06, 0.0, 0.10))
    back = loft("hand.l", [c + Vector((0, 0, -0.02)), c + Vector((0, 0, 0.022))], [0.225, 0.225], 12, WOOD_D, up=(0, 1, 0))
    for i, (x0, x1) in enumerate(((-0.212, -0.107), (-0.104, -0.003), (0.003, 0.104), (0.107, 0.212))):
        hh = lambda x: math.sqrt(0.222**2 - x * x)
        dome = lambda x: 0.040 - abs(x) * 0.06
        p = slab("hand.l", [c + Vector((x0, -hh(x0), dome(x0))), c + Vector((x1, -hh(x1), dome(x1))), c + Vector((x1, hh(x1), dome(x1))), c + Vector((x0, hh(x0), dome(x0)))], 0.018, (WOOD * 1.05 if i % 2 else WOOD * 1.35))
        p["tone"] = lambda v, nn, q: q * (0.80 + 0.9 * max(0, (v.y - c.y + 0.1)))
    sleek(hoop("hand.l", [c + Vector((math.sin(k / 12 * TAU) * 0.228, math.cos(k / 12 * TAU) * 0.228, 0.014)) for k in range(12)], 0.030, np.ones(3), 4), STEEL_D * 0.9, STEEL)
    sleek(loft("hand.l", [c + Vector((0, 0, 0.030)), c + Vector((0, 0, 0.070)), c + Vector((0, 0, 0.100))], [0.090, 0.072, 0.02], 8, np.ones(3), up=(0, 1, 0)), STEEL_D, STEEL)
    turn(since(m), c, (-0.12, 0.42, 0))
    return joints(b), soldier(stab()), head_top(0.40)


# ───────────── Kiếm Sĩ ─────────────


def helm_soft(metal, trim, tris=190, open_=(0.240, 0.232), drop=-0.112, trim_r=0.020, neck=True, visor=False):
    """Mũ sắt ôm đầu nặn liền khối, khoét lỗ mặt, viền kim loại quý quanh lỗ"""
    x, y, z = HC
    c = Clay()
    c.ball((x, y + 0.035, z - 0.015), (0.350, 0.342, 0.322), metal, "head")
    for s in (1, -1):
        c.ball((x + s * 0.205, y - 0.150, z + 0.055), (0.150, 0.155, 0.205), metal, "head", 0.05)
    if visor:
        # lưỡi che nâng lên trán, chìa ra trước
        c.ball((x, y + 0.185, z + 0.075), (0.318, 0.088, 0.292), metal * 1.06, "head", 0.010, (-0.16, 0, 0))
    if neck:
        c.limb([(x, y - 0.12, z - 0.13), (x, y - 0.235, z - 0.150)], [0.225, 0.225], metal, "head", 0.06, ((0, 0, 1), 0.75))
    c.ball((x, y + drop, z + 0.34), (open_[0], open_[1], 0.31), metal * 0.45, "head", 0.012, kc=0.012, cut=True)
    c.ball((x, y - 0.36, z + 0.26), (0.155, 0.19, 0.24), metal * 0.45, "head", 0.02, kc=0.012, cut=True)
    c.mesh(tris, 0.018, metal_wash(HC.y - 0.35, HC.y + 0.36, 0.66, 1.06), edge=0.12, cavity=0.2, mirrored=True)
    path = []
    for k in range(11):
        a = -0.62 + k / 10 * (math.pi + 1.24)
        h = c.hit((x + math.cos(a) * (open_[0] + 0.014), y + drop + math.sin(a) * (open_[1] + 0.016), 1.2), (0, 0, -1))
        if h:
            path.append(h[0] + h[1] * 0.006)
    p = loft("head", path, [(trim_r * 1.25, trim_r)] * len(path), 4, np.ones(3), up=Z)
    sleek(p, trim * 0.62, trim * 1.18)
    return c


def pauldron_soft(b, s, L, metal, trim, r=0.130, tris=52, lift=0.02):
    """Giáp vai tròn hai lớp, viền vàng"""
    S = b["S" + L]
    n = len(parts)
    A = "arm." + L
    o = S + Vector((s * 0.035, lift, 0))
    c = Clay()
    c.ball(o, (r, r * 0.88, r * 1.02), metal, A)
    c.ball(o + Vector((s * 0.02, -0.055, 0)), (r * 0.94, r * 0.62, r * 0.96), metal * 0.9, A, 0.012)
    c.mesh(tris, 0.018, metal_wash(o.y - r * 0.9, o.y + r * 0.8, 0.62, 1.06), cavity=0.4)
    k = 7
    ring = [o + Vector((math.sin(i / k * TAU) * r * 1.00, -0.020, math.cos(i / k * TAU) * r * 1.02)) for i in range(k)]
    sleek(hoop(A, ring, 0.020, np.ones(3), 4), trim * 0.62, trim * 1.18)
    turn(since(n), S, (0, 0, -s * 0.42))


def feather(bone, a, e, w, c0, c1, bend, normal=Z, th=0.022):
    """Lông vũ / lông chim: bản dẹt thuôn, sống giữa gồ"""
    p = tuft(bone, a, e, w, th, np.ones(3), np.ones(3), bend=bend, normal=normal)
    a, e = Vector(a), Vector(e)
    L = (e - a).length
    return soften(p, lambda v, n, c: mix(c0, c1, (v - a).length / L * 1.3 - 0.1) * (0.86 + 0.2 * n.dot(LIGHT)))


def linh2():
    b = body(1.02, hl=(0.41, 0.54, 0.22))
    ST, STD = lin("#bccbe2"), lin("#6f7f9d")
    BLUE, BLUE_D = lin("#3f8cff"), lin("#1a3f9e")
    steel = metal_wash(0.40, 0.90)
    legs_soft(b, lin("#5a6784"), ST * 0.95, GOLD, tint=metal_wash(-0.02, 0.30, 0.62, 1.05), toe=1.05, tris=62)
    t = torso_soft(b, ST, 72, steel, 1.05)
    pleats(b, 0.275, 0.50, 0.268, 0.203, BLUE_D, BLUE, GOLD, sides=14, hem=0.13)
    # dải áo trước
    for pts, z, col in (([(-0.082, 0.235), (0.0, 0.205), (0.082, 0.235), (0.088, 0.49), (-0.088, 0.49)], 0.0, GOLD), ([(-0.058, 0.258), (0.0, 0.236), (0.058, 0.258), (0.064, 0.49), (-0.064, 0.49)], 0.010, BLUE * 1.1)):
        p = slab("hips", [(x, y, 0.262 - (y - 0.2) * 0.17 + z) for x, y in pts], 0.018, col)
        p["tone"] = lambda v, n, q: q * (0.70 + 1.1 * max(0, v.y - 0.22))
    sleek(band("hips", (0, 0.465, 0), [(0, 0.220, 0.186), (0.030, 0.230, 0.194), (0.062, 0.219, 0.185)], 11, np.ones(3)), LEATHER_D, LEATHER)
    block("hips", (0, 0.497, 0.205), (0.094, 0.084, 0.030), GOLD, GOLD * 1.2, bevel=0.012)
    # huy hiệu ngực: khiên xanh viền vàng, ngôi sao
    bib(t, [(-0.095, 0.755), (-0.085, 0.63), (0, 0.565), (0.085, 0.63), (0.095, 0.755)], BLUE, GOLD)
    t.patch("chest", (0, 0.675, 0.2), [(0, 0.058), (0.015, 0.016), (0.052, 0), (0.015, -0.016), (0, -0.058), (-0.015, -0.016), (-0.052, 0), (-0.015, 0.016)], (0, 0.1, 1), GOLD, 0.034, c1=GOLD * 1.3, dome=0.008)
    arms_soft(b, ST, GOLD, lin("#8b98b4"), tint=steel, tris=46, hand_tris=56, hand_tint=metal_wash(0.40, 0.66, 0.66, 1.05))
    mirror(lambda s, L: pauldron_soft(b, s, L, ST, GOLD, tris=46))
    scarf(b, BLUE_D, BLUE, 52, tail=False)
    n = len(parts)
    c = head_soft(b, 150, ears=False)
    eyes_soft(c, lin("#2a78ea"), y=-0.066, k=0.96, lid=(0.26, 0.76))
    brows_soft(c, [(0.036, 0.018), (0.120, 0.060), (0.208, 0.074)], 0.027, lin("#5a2f18"))
    # nhếch mép tự tin
    stick(c, 0.008, -0.197, [(-0.052, 0.002), (-0.02, -0.010), (0.025, -0.008), (0.062, 0.014), (0.058, 0.022), (0.022, 0.004), (-0.02, 0.002), (-0.050, 0.010)], lin("#7c3226"), 0.007)
    h = helm_soft(ST, GOLD, 176, visor=True)
    for x in (-0.165, -0.095, 0.095, 0.165):
        h.patch("head", (x, HC.y + 0.195, 0.2), [(-0.013, -0.034), (0.013, -0.034), (0.013, 0.034), (-0.013, 0.034)], (x * 2, 0.1, 1), STD * 0.22, 0.006)
    # sống mũ và mào lông xanh
    ridge = [h.hit((0, HC.y + y, z), d) for y, z, d in ((0.135, 1.2, (0, 0, -1)), (0.235, 1.2, (0, 0, -1)), (1.0, 0.12, (0, -1, 0)), (1.0, -0.10, (0, -1, 0)))]
    sleek(loft("head", [q[0] + q[1] * 0.004 for q in ridge], [(0.024, 0.020), (0.030, 0.026), (0.030, 0.026), (0.024, 0.02)], 4, np.ones(3), up=(1, 0, 0)), GOLD * 0.65, GOLD * 1.15)
    for s in (1, -1):
        sleek(ball("head", "stone", (s * 0.342, HC.y + 0.010, 0.035), (0.026, 0.052, 0.052), GOLD, GOLD, 7, 3), GOLD * 0.65, GOLD * 1.15)
    at = Vector((0, HC.y + 0.35, 0.02))
    c = Clay()
    up = lambda P, t: BLUE_D + (BLUE * 1.3 - BLUE_D) * np.clip(t * 1.2, 0, 1)[:, None]
    c.limb([at + Vector((0, y, z)) for y, z in ((0, 0.03), (0.12, 0.05), (0.21, -0.06), (0.18, -0.23), (0.04, -0.37), (-0.13, -0.43))], [0.050, 0.085, 0.100, 0.092, 0.066, 0.008], BLUE, "cape", 0.02, ((1, 0, 0), 0.72))
    for (y, z), (y1, z1), w in (((0.20, 0.03), (0.335, 0.02), 0.062), ((0.25, -0.10), (0.365, -0.20), 0.065), ((0.18, -0.24), (0.215, -0.42), 0.062), ((0.03, -0.35), (-0.02, -0.53), 0.055)):
        c.tuft(at + Vector((0, y, z)), at + Vector((0, y1, z1)), w, BLUE, BLUE * 1.35, "cape", k=0.02)
    c.mesh(84, 0.018, lambda V, N, col: BLUE_D + (BLUE * 1.3 - BLUE_D) * np.clip(0.42 + 0.55 * (N @ np.array(LIGHT)), 0, 1)[:, None], edge=0.3, cavity=0.5)
    head_done(n)
    H = b["Hr"]
    m = len(parts)
    sword(H, 0.74, 0.098, lin("#98abcd"), lin("#f8fbff"), fac(GOLD_D, GOLD), LEATHER, 0.2)
    turn(since(m), H, (0.22, 0.3, 0.30))
    # khiên diều xanh viền vàng
    m = len(parts)
    c = b["Hl"] + Vector((0.06, 0.02, 0.11))
    out = [(0, 0.28), (0.12, 0.245), (0.222, 0.250), (0.225, 0.02), (0.140, -0.19), (0, -0.33), (-0.140, -0.19), (-0.225, 0.02), (-0.222, 0.250), (-0.12, 0.245)][::-1]
    kite(c, out, 1.0, 0.05, 0.0, fac(GOLD_D, GOLD * 1.05))
    p = kite(c, out, 0.82, 0.03, 0.030, None, (BLUE_D * 1.3, BLUE * 1.1))
    p["tone"] = lambda v, n_, q: q * (0.72 + 1.0 * max(0, v.y - c.y + 0.25))
    star = [(0, 0.16), (0.045, 0.045), (0.12, 0.02), (0.045, -0.02), (0, -0.17), (-0.045, -0.02), (-0.12, 0.02), (-0.045, 0.045)][::-1]
    kite(c, star, 1.0, 0.02, 0.060, None, (GOLD, GOLD * 1.2))
    turn(since(m), c, (-0.14, 0.42, 0))
    return joints(b, ("head", tuple(turned(at)))), soldier(slash()), head_top(0.345)


def turned(v):
    """Vị trí một điểm trên đầu sau head_done()"""
    return Euler((TILT, 0, 0), "XYZ").to_matrix() @ (Vector(v) - NECK) + NECK + Vector((0, 0, 0.05))


def kite(c, pts, k, th, z, edge, half=None, bone="hand.l"):
    """Tấm khiên gồ giữa: hai nửa hai sắc"""
    bow = lambda x: -abs(x) * 0.28
    N = len(pts)
    v = [c + Vector((x * k, y * k, z + bow(x * k))) for x, y in pts] + [c + Vector((x * k, y * k, z - th + bow(x * k))) for x, y in pts]
    v += [c + Vector((0, 0, z + 0.015)), c + Vector((0, 0, z - th))]
    f = [[i, (i + 1) % N, 2 * N] for i in range(N)] + [[(i + 1) % N + N, i + N, 2 * N + 1] for i in range(N)] + [[i + N, (i + 1) % N + N, (i + 1) % N, i] for i in range(N)]
    p = closed(add(bone, "stone", v, f, [np.zeros(3)] * len(f)))
    p.update(smooth=0, glow=0.0)
    if half:
        return paint(p, lambda q, n, _: half[0] if q.x > c.x else half[1])
    return paint(p, edge)


def sword(H, L, w, lo, hi, guard, grip, glow=0.0):
    loft("weapon", [H + Vector((0, -0.12, 0)), H + Vector((0, 0.10, 0))], [0.032, 0.032], 6, grip, up=Z)
    blob("weapon", H + Vector((0, -0.145, 0)), (0.048, 0.045, 0.048), guard, 6, 3)
    loft("weapon", [H + Vector((-0.15, 0.145, 0)), H + Vector((-0.06, 0.105, 0)), H + Vector((0.06, 0.105, 0)), H + Vector((0.15, 0.145, 0))], [(0.022, 0.026), (0.036, 0.036), (0.036, 0.036), (0.022, 0.026)], 5, guard)
    return blade(H, L, w, lo, hi, glow)


def helm(metal, trim):
    """Mũ sắt hở mặt: chỏm, vành trán, hai má che, gáy"""
    dome = rings("head", (0, HC.y, -0.015), [(0.075, 0.338, 0.315), (0.19, 0.325, 0.30), (0.285, 0.235, 0.22), (0.345, 0.09, 0.085)], 10, metal, power=1.08)
    band("head", (0, HC.y, -0.012), [(0.07, 0.35, 0.326), (0.125, 0.355, 0.332)], 10, trim, power=1.08)
    # gáy
    rings("head", (0, HC.y, -0.085), [(-0.25, 0.27, 0.235), (-0.12, 0.335, 0.255), (0.08, 0.335, 0.25)], 8, metal)
    for s in (1, -1):
        q = [(0.335, 0.08, 0.10), (0.262, 0.08, 0.205), (0.245, -0.12, 0.20), (0.205, -0.255, 0.17), (0.28, -0.22, 0.05), (0.345, -0.05, 0.02)]
        plate("head", [(s * x, HC.y + y, z) for x, y, z in (q if s < 0 else q[::-1])], 0.045, ST_MIX(metal, s), None)
    return Face(dome)


def ST_MIX(metal, s):
    return np.array(metal(Vector(), Vector((s * 0.6, 0.1, 0.75)).normalized(), None))


# ───────────── Hiệp Sĩ Pha Lê ─────────────


def linh3():
    b = body(1.06, skin=lin("#fbcda4"))
    W, WD = lin("#f6f4f2"), lin("#8f97b8")
    CY, CY_D, HOT = lin("#2fd6ee"), lin("#0a6a94"), lin("#d6feff")
    TEAL, TEAL_D = lin("#22b0b4"), lin("#0b5468")
    steel = metal_wash(0.40, 0.90, 0.66, 1.04)
    legs_soft(b, lin("#6a5648"), W, GOLD, r=0.098, tint=metal_wash(-0.02, 0.30, 0.64, 1.04), toe=1.04, tris=66)
    for s in (1, -1):
        crystal((s * b["lx"], 0.262, 0.135), 0.036, 0.055, CY, HOT, 0.75, (0, 0.2), 4, "foot." + ("l" if s > 0 else "r"))
    t = torso_soft(b, W, 76, steel, 1.06)
    pleats(b, 0.285, 0.50, 0.268, 0.205, WD, W, GOLD, sides=14, hem=0.15)
    for pts, z, col in (([(-0.088, 0.240), (0.0, 0.175), (0.088, 0.240), (0.094, 0.49), (-0.094, 0.49)], 0.0, GOLD), ([(-0.062, 0.262), (0.0, 0.212), (0.062, 0.262), (0.068, 0.49), (-0.068, 0.49)], 0.010, TEAL * 1.15)):
        p = slab("hips", [(x, y, 0.270 - (y - 0.2) * 0.17 + z) for x, y in pts], 0.018, col)
        p["tone"] = lambda v, n, q: q * (0.70 + 1.1 * max(0, v.y - 0.20))
    sleek(band("hips", (0, 0.465, 0), [(0, 0.228, 0.192), (0.030, 0.238, 0.201), (0.062, 0.227, 0.191)], 11, np.ones(3)), GOLD_D * 0.8, GOLD)
    # ngực: đôi cánh vàng ôm viên pha lê
    for s in (1, -1):
        for pts in ([(0.0, 0.600), (0.075, 0.655), (0.150, 0.765), (0.085, 0.735), (0.0, 0.665)], [(0.05, 0.70), (0.12, 0.765), (0.175, 0.815), (0.10, 0.80), (0.045, 0.755)]):
            t.patch("chest", (0, 0, 0.2), [(s * x, y) for x, y in pts], (0, 0.1, 1), GOLD * 0.80, 0.016, c1=GOLD * 1.2, dome=0.016)
    crystal((0, 0.715, 0.225), 0.050, 0.075, CY, HOT, 0.85, (0, -0.2), 6, "chest")
    scarf(b, TEAL_D, TEAL * 1.1, 54, tail=False, r=1.08)
    arms_soft(b, W, GOLD, W, tint=steel, tris=46, hand_tris=56, fist=0.104, hand_tint=metal_wash(0.40, 0.66, 0.68, 1.04))

    def shoulder(s, L):
        pauldron_soft(b, s, L, W, GOLD, r=0.152, tris=52, lift=0.035)
        S = b["S" + L]
        tuft("arm." + L, S + Vector((s * 0.085, 0.120, 0.0)), S + Vector((s * 0.215, 0.225, -0.03)), 0.046, 0.046, GOLD_D, GOLD * 1.1, normal=Z)

    mirror(shoulder)
    n = len(parts)
    c = head_soft(b, 154, ears=False)
    eyes_soft(c, lin("#1ba2e6"), y=-0.058, lid=(0.10, 0.94))
    HAIR = lin("#f8cf68")
    brows_soft(c, [(0.042, 0.046), (0.125, 0.082), (0.208, 0.070)], 0.022, lin("#a86c22"))
    smile(c, 0.052, 0.036, -0.186, tongue=False, col=lin("#8a3a34"))
    for s in (1, -1):
        sleek(lock(s * 0.205, 0.095, 0.235, s * 0.232, -0.130, 0.245, 0.052, HAIR * 0.7, HAIR * 1.05, bend=(s * 0.02, 0, 0.02)))
    sleek(lock(-0.06, 0.12, 0.27, 0.075, 0.045, 0.318, 0.045, HAIR * 0.75, HAIR * 1.05))
    h = helm_soft(W, GOLD, 172, trim_r=0.023)
    # chóp mũ vàng tam giác ôm ngọc trán, sống mũ chạy dọc đầu
    pk = [(-0.150, 0.115), (0.150, 0.115), (0.075, 0.215), (0.0, 0.285), (-0.075, 0.215)]
    h.patch("head", (0, HC.y, 0.2), pk, (0, 0.35, 1), GOLD * 0.82, 0.016, c1=GOLD * 1.25, dome=0.024)
    ridge = [h.hit((0, 2.2, z), (0, -1, 0)) for z in (0.17, 0.0, -0.17)]
    sleek(loft("head", [q[0] + q[1] * 0.006 for q in ridge], [(0.030, 0.026), (0.034, 0.030), (0.026, 0.02)], 4, np.ones(3), up=(1, 0, 0)), GOLD * 0.65, GOLD * 1.15)
    crystal((0, HC.y + 0.175, 0.345), 0.060, 0.098, CY, HOT, 0.90, (0, -0.35), 6, "head")
    # đôi cánh ba lớp lông
    for s in (1, -1):
        for i, (x, y, z, w) in enumerate(((0.500, 0.620, -0.06, 0.092), (0.600, 0.470, -0.12, 0.088), (0.600, 0.285, -0.16, 0.078))):
            feather("head", (s * 0.325, HC.y + 0.115 - 0.035 * i, 0.04 - 0.035 * i), (s * x, HC.y + y, z), w, W * 0.86, np.ones(3) if i % 2 == 0 else lin("#cdf3ff"), (s * 0.065, -0.035, 0.01), (s * 0.35, 0.3, 1), 0.028)
        sleek(ball("head", "stone", (s * 0.345, HC.y + 0.070, 0.03), (0.034, 0.062, 0.062), GOLD, GOLD, 8, 4), GOLD * 0.62, GOLD * 1.18)
    head_done(n)
    cape_soft((0, 0.83, -0.15), (0, 0.13, -0.40), 0.20, 0.36, TEAL_D, TEAL * 1.15, GOLD)
    H = b["Hr"]
    m = len(parts)
    sword(H, 0.84, 0.112, CY, HOT, fac(GOLD_D, GOLD), GOLD_D, 0.75)
    crystal(H + Vector((0, 0.115, 0.045)), 0.034, 0.054, CY, HOT, 0.9, bone="weapon", sides=4)
    turn(since(m), H, (0.22, 0.3, 0.30))
    return joints(b), soldier(slash(), False), head_top(0.345)


# ───────────── người đứng tháp ─────────────


def ram():
    """Pháo thủ: rút gậy về, thúc mạnh tới, rồi chống chân đỡ giật"""
    up = {"root": (0, 0, 0, 0, 0, -0.06), "hips": (-0.05, -0.2, 0), "chest": (-0.14, -0.45, 0), "head": (0.06, 0.42, 0), "arm.r": (0.55, 0, -0.2), "hand.r": (-0.75, 0, 0), "weapon": (1.35, 0, 0), "arm.l": (-0.5, 0, 0.1), **lunge(0.1, 0.25)}
    hit = {"root": (0, 0, 0, 0, 0, 0.12), "hips": (0.10, 0.2, 0), "chest": (0.22, 0.40, 0), "head": (-0.2, -0.36, 0), "arm.r": (-1.05, 0.1, 0.05), "hand.r": (0.85, 0, 0), "weapon": (1.30, 0, 0), "arm.l": (-0.9, 0, 0.1), **lunge(0.45, 0.4)}
    back = {"root": (0, 0, 0, 0, 0, -0.10), "chest": (-0.22, 0.1, 0), "head": (0.16, 0, 0), "arm.r": (-0.35, 0, -0.1), "hand.r": (0.2, 0, 0), "weapon": (0.6, 0, 0), "arm.l": (-0.6, 0, 0.3), **lunge(0.35, 0.35)}
    return tween([(0, {}), (3, up), (4, hit), (6, back), (9, {})], 10)


def cast():
    """Pháp sư: nhấc gậy ra sau rồi chĩa mạnh tới trước"""
    up = {"root": (0, 0, 0, 0, 0, -0.04), "hips": (-0.04, -0.15, 0), "chest": (-0.20, -0.40, 0), "head": (0.05, 0.38, 0), "arm.r": (-0.9, 0, -0.35), "hand.r": (-0.35, 0, 0), "weapon": (0.75, 0, 0.15), "arm.l": (-0.3, 0, 0.3), "cape": (-0.15, 0, 0)}
    hit = {"root": (0, 0, 0, 0, 0, 0.08), "hips": (0.10, 0.18, 0), "chest": (0.20, 0.42, 0), "head": (-0.20, -0.40, 0), "arm.r": (-1.30, 0.15, 0.05), "hand.r": (0.75, 0, 0), "weapon": (0.95, 0, 0), "arm.l": (0.5, 0, 0.7), "hand.l": (0.3, 0, 0), "cape": (0.45, 0, 0), "leg.l": (-0.3, 0, 0), "leg.r": (0.3, 0, 0)}
    return tween([(0, {}), (3, up), (4, hit), (5, {**hit, "weapon": (0.85, 0, 0)}), (9, {})], 10)


def crank():
    """Nữ cung thủ đứng nỏ: kéo cần về sau, bóp cò, giật lùi"""
    up = {"root": (0, 0, 0, 0, 0, -0.03), "chest": (-0.24, 0, 0), "head": (0.18, 0, 0), "arm.l": (0.80, 0, 0.22), "arm.r": (0.80, 0, -0.22), "hand.l": (-0.75, 0, 0), "hand.r": (-0.75, 0, 0), "leg.r": (0.25, 0, 0), "leg.l": (-0.2, 0, 0)}
    fire = {"root": (0, 0, 0, 0, 0, 0.06), "chest": (0.22, 0, 0), "head": (-0.22, 0, 0), "arm.l": (-0.65, 0, 0), "arm.r": (-0.65, 0, 0), "hand.l": (0.50, 0, 0), "hand.r": (0.50, 0, 0), "cape": (0.35, 0, 0), "leg.l": (-0.3, 0, 0), "leg.r": (0.25, 0, 0)}
    kick = {"root": (0, 0, 0, 0, 0, -0.15), "chest": (-0.32, 0, 0.04), "head": (0.10, 0, 0.05), "arm.l": (-0.10, 0, 0.15), "arm.r": (-0.10, 0, -0.15), "hand.l": (-0.15, 0, 0), "hand.r": (-0.15, 0, 0), "cape": (0.15, 0, 0), "leg.r": (0.35, 0, 0), "leg.l": (-0.15, 0, 0)}
    return tween([(0, {}), (3, up), (4, fire), (5, kick), (9, {})], 10)


def toss():
    """Nhà giả kim: vung bình ra sau vai rồi hắt tới trước"""
    up = {"root": (0, 0, 0, 0, 0, -0.06), "hips": (-0.05, -0.2, 0), "chest": (-0.20, -0.55, 0), "head": (0.06, 0.50, 0), "arm.r": (-2.2, 0, 0.45), "hand.r": (0.3, 0, 0), "weapon": (0.9, 0, 0), "arm.l": (-0.7, 0, 0.2), **lunge(0.15, 0.2)}
    hit = {"root": (0, 0, 0, 0, 0, 0.10), "hips": (0.10, 0.2, 0), "chest": (0.26, 0.50, 0), "head": (-0.24, -0.45, 0), "arm.r": (-1.05, 0.2, 0.05), "hand.r": (0.65, 0, 0), "weapon": (1.5, 0, 0), "arm.l": (0.55, 0, 0.45), **lunge(0.40, 0.4)}
    return tween([(0, {}), (3, up), (4, hit), (5, {**hit, "arm.r": (-0.8, 0.2, 0.05), "weapon": (1.9, 0, 0)}), (9, {})], 10)


def goggles(y, z, r=0.085, glass=lin("#7fe6ff"), strap=LEATHER_D, tilt=-0.35, x=0.10):
    """Kính thợ đẩy lên trán: vành đồng, mắt kính sáng"""
    BR, BRD = lin("#ffc04a"), lin("#a9661a")
    m = len(parts)
    for s in (1, -1):
        c = Vector((s * x, HC.y + y, z))
        loft("head", [c, c + Vector((0, 0, 0.065)), c + Vector((0, 0, 0.075))], [r * 1.05, r * 1.05, r * 0.82], 8, fac(BRD, BR), up=(0, 1, 0))
        g = loft("head", [c + Vector((0, 0, 0.06)), c + Vector((0, 0, 0.083))], [r * 0.80, r * 0.62], 8, glass, up=(0, 1, 0), glow=0.45)
        paint(g, lambda q, n, _: mix(glass * 0.6, lin("#e8fdff"), 0.4 + (q.y - c.y) / r + 0.3 * n.y))
    block("head", (0, HC.y + y, z + 0.045), (0.06, 0.04, 0.04), BRD, bevel=0)
    turn(since(m), (0, HC.y + y, z), (tilt, 0, 0))


def thu_phao():
    b = body(1.28, skin=lin("#f0ae80"), hl=(0.50, 0.53, 0.20), hr=(0.50, 0.54, 0.20), lx=0.15)
    SK = b["skin"]
    BEARD, BEARD_D = lin("#ff8a35"), lin("#b8481a")
    AP, AP_D = lin("#a5673a"), lin("#6d3f24")
    legs(b, fac(lin("#4b4038"), lin("#6f6154")), fac(lin("#3c2a22"), lin("#6b4a36")), fac(AP_D, AP), r=0.108)
    torso(b, fac(lin("#d8cbb0"), lin("#fff6df")), chest=0.232, waist=0.212)
    skirt(b, fac(AP_D, AP), 0.24, r0=0.245, r1=0.205)
    # tạp dề da có đinh đồng
    slab("chest", [(-0.17, 0.48, 0.225), (0.17, 0.48, 0.225), (0.145, 0.70, 0.222), (-0.145, 0.70, 0.222)], 0.04, AP)
    for s in (1, -1):
        loft("chest", [(s * 0.135, 0.69, 0.215), (s * 0.15, 0.83, 0.14), (s * 0.15, 0.86, -0.02)], [(0.034, 0.02)] * 3, 4, AP_D, up=Z)
        block("chest", (s * 0.125, 0.665, 0.245), (0.04, 0.04, 0.03), GOLD, bevel=0)
    belt(b, LEATHER_D, GOLD, r=0.222, h=0.07)
    arms(b, fac(SK * 0.78, SK * 1.06), fac(SK * 0.78, SK * 1.06), fac(LEATHER_D, LEATHER * 1.15), r=0.10, fist=0.125, cuff=fac(lin("#c98a4c"), lin("#eeb676")))
    n = len(parts)
    _, F = skull(b, low=True, jaw=1.15)
    eyes(F, lin("#5a7a2a"), y=-0.015, k=0.86)
    for s in (1, -1):
        F.brow([(s * 0.03, 0.055), (s * 0.12, 0.095), (s * 0.225, 0.07)], 0.036, BEARD_D, 0.035)
    nose(F, lin("#f39a72"), 0.056, -0.095)
    # râu to: khối râu, ria vểnh, tóc mai
    rings("head", (0, HC.y, 0.06), [(-0.50, 0.05, 0.04, 0.10), (-0.40, 0.16, 0.10, 0.07), (-0.27, 0.275, 0.20, 0.03), (-0.155, 0.305, 0.215, 0.0), (-0.10, 0.29, 0.19, -0.02)], 10, fac(BEARD_D, BEARD))
    for s in (1, -1):
        tuft("head", (s * 0.015, HC.y - 0.145, 0.325), (s * 0.22, HC.y - 0.15, 0.27), 0.062, 0.05, BEARD, BEARD * 1.15, bend=(0, -0.05, 0.02), normal=Z)
    F.oval(0, -0.20, 0.04, 0.018, lin("#7a2a22"), 0.075, 6, 0.0)
    # khăn đỏ chụp đầu, nút buộc sau gáy
    RED, RED_D = lin("#ee4b3c"), lin("#9f2026")
    rings("head", (0, HC.y, -0.025), [(0.085, 0.34, 0.315), (0.16, 0.338, 0.312), (0.26, 0.265, 0.245), (0.32, 0.12, 0.11)], 10, fac(RED_D, RED))
    rings("head", (0, HC.y, -0.09), [(-0.12, 0.31, 0.22), (0.10, 0.325, 0.25)], 10, fac(BEARD_D, BEARD))
    for s in (1, -1):
        tuft("head", (0, HC.y + 0.10, -0.33), (s * 0.12, HC.y - 0.08, -0.43), 0.05, 0.025, RED, RED_D, normal=Z)
    band("head", (0, HC.y, -0.018), [(0.115, 0.352, 0.326), (0.165, 0.35, 0.324)], 10, LEATHER_D)
    goggles(0.165, 0.265)
    head_done(n)
    # gậy thông nòng
    H = b["Hr"]
    m = len(parts)
    pole(H, -0.51, 0.50, 0.036, WOOD_D, WOOD * 1.2)
    rings("weapon", H, [(0.46, 0.06, 0.06), (0.49, 0.10, 0.10), (0.68, 0.10, 0.10), (0.70, 0.075, 0.075)], 8, fac(lin("#4a3a33"), lin("#8b7466")))
    band("weapon", H, [(0.535, 0.107, 0.107), (0.575, 0.107, 0.107)], 8, GOLD_D)
    rings("weapon", H, [(-0.53, 0.04, 0.04), (-0.45, 0.04, 0.04)], 6, fac(STEEL_D, STEEL))
    turn(since(m), H, (0.10, 0, 0.12))
    return joints(b), crew(ram()), head_top(0.32)


def robe(b, lo, hi, trim, y0=0.10, r0=0.30, sides=12):
    """Áo chùng dài, viền gấu, đường nẹp giữa"""
    w = b["w"]
    rings("hips", (0, 0, 0), [(y0 + 0.03, r0 * 0.985 * w, r0 * 0.86 * w), (0.30, r0 * 0.83 * w, r0 * 0.73 * w), (0.50, 0.195 * w, 0.16 * w)], sides, fac(lo, hi))
    band("hips", (0, 0, 0), [(y0 + 0.012, r0 * 1.05 * w, r0 * 0.92 * w), (y0 + 0.07, r0 * 1.02 * w, r0 * 0.89 * w)], sides, trim)


def phap_su_set():
    b = body(0.98, skin=lin("#f6c8a4"), hr=(0.44, 0.60, 0.18))
    V, VD = lin("#9a5cf2"), lin("#4f249e")
    GL, HOT = lin("#a032ff"), lin("#f0c8ff")
    gold = fac(GOLD_D, GOLD)
    legs(b, VD, fac(lin("#3a2250"), lin("#65438a")))
    torso(b, fac(VD, V))
    robe(b, VD, V, gold, 0.13)
    for s in (1, -1):
        slab("hips", [(s * 0.012, 0.15, 0.285), (s * 0.06, 0.15, 0.283), (s * 0.05, 0.50, 0.170), (s * 0.012, 0.50, 0.175)][:: s], 0.025, GOLD)
    belt(b, lin("#3d1d74"), GOLD, r=0.206)
    # cổ áo choàng vai
    rings("chest", (0, 0.70, 0), [(0.0, 0.295, 0.225), (0.02, 0.315, 0.24), (0.10, 0.22, 0.185), (0.17, 0.15, 0.14)], 10, lambda q, n, c: gold(q, n, c) if q.y < 0.721 else fac(VD, V * 1.1)(q, n, c))
    slab("chest", [(0, 0.68, 0.245), (0.05, 0.745, 0.225), (0, 0.81, 0.20), (-0.05, 0.745, 0.225)], 0.035, HOT, GL, glow=0.8)
    arms(b, fac(VD, V), fac(VD, V), fac(b["skin"] * 0.8, b["skin"] * 1.05), r=0.078, cuff=gold)
    n = len(parts)
    _, F = skull(b, low=True)
    eyes(F, lin("#9c3df0"), y=-0.04)
    HAIR, HAIR_D = lin("#fbf4ff"), lin("#bfaee6")
    for s in (1, -1):
        F.brow([(s * 0.04, 0.045), (s * 0.12, 0.085), (s * 0.20, 0.075)], 0.022, HAIR_D * 0.7)
        lock(s * 0.24, 0.12, 0.18, s * 0.30, -0.19, 0.17, 0.065, HAIR_D, HAIR)
        lock(s * 0.12, 0.22, 0.20, s * 0.205, 0.04, 0.265, 0.06, HAIR_D, HAIR, bend=(0, 0, 0.02))
    lock(0.02, 0.225, 0.235, -0.05, 0.07, 0.31, 0.06, HAIR_D, HAIR, bend=(0, 0, 0.02))
    nose(F, b["skin"] * 1.02)
    F.decal(0, -0.185, [(-0.045, 0.004), (-0.01, -0.008), (0.05, 0.018), (0.0, 0.006)], lin("#7c3a3c"), 0.013)
    hair_back(fac(HAIR_D, HAIR), -0.27, 1.07)
    # mũ chóp nhọn, vành trước ngắn, ngọn gãy ra sau
    m = len(parts)
    c = Vector((0, HC.y + 0.165, -0.04))
    rings("head", c, [(-0.02, 0.44, 0.36, -0.06), (0.0, 0.485, 0.40, -0.06), (0.045, 0.31, 0.29), (0.20, 0.215, 0.205, -0.01), (0.36, 0.125, 0.12, -0.04)], 12, fac(VD, V))
    band("head", c, [(0.035, 0.322, 0.302), (0.105, 0.283, 0.265)], 12, gold)
    slab("head", [c + Vector((-0.045, 0.03, 0.325)), c + Vector((0.045, 0.03, 0.325)), c + Vector((0.045, 0.125, 0.295)), c + Vector((-0.045, 0.125, 0.295))], 0.03, HOT, GL, glow=0.7)
    tip = c + Vector((0, 0.34, -0.04))
    loft("cape", [tip, tip + Vector((0.02, 0.13, -0.05)), tip + Vector((0.07, 0.17, -0.17)), tip + Vector((0.11, 0.10, -0.27))], [0.135, 0.10, 0.062, 0.008], 7, fac(VD, V * 1.1), up=(1, 0, 0))
    turn(since(m), c, (-0.27, 0, 0.04), (0, 0.015, 0))
    head_done(n)
    J = joints(b, ("head", tuple(turned(tip))))
    # gậy sét: vuốt gỗ ôm quả cầu tím, tia sét
    H = b["Hr"]
    m = len(parts)
    pole(H, -0.56, 0.46, 0.034, lin("#4a2a5c"), lin("#8a5aa0"), bend=0.02)
    o = H + Vector((0, 0.62, 0))
    blob("weapon", o, (0.13, 0.13, 0.13), lambda q, nn, _: mix(GL, HOT, 0.15 + 0.75 * nn.dot(LIGHT)), 8, 5, glow=0.85)
    for a in (0.2, 2.3, 4.4):
        d = Vector((math.cos(a), 0, math.sin(a)))
        loft("weapon", [H + Vector((0, 0.42, 0)), o + d * 0.14 + Vector((0, -0.06, 0)), o + d * 0.13 + Vector((0, 0.09, 0))], [0.035, 0.03, 0.006], 4, gold, up=Z)
    for s, a in ((1, 0.5), (-1, 0.1), (1, 1.35)):
        p0 = o + Vector((s * math.cos(a) * 0.10, math.sin(a) * 0.10, 0.02))
        p1 = p0 + Vector((s * math.cos(a) * 0.07 - s * 0.02, math.sin(a) * 0.07 + 0.05, 0.02))
        p2 = p0 + Vector((s * math.cos(a) * 0.15, math.sin(a) * 0.15 + 0.02, 0))
        loft("weapon", [p0, p1, p2], [0.016, 0.018, 0.003], 4, HOT, glow=1.0)
    turn(since(m), H, (0.06, 0, 0.10))
    return J, crew(cast()), head_top(0.36)


def phap_su_bang():
    b = body(0.96, skin=lin("#ffd6bd"), hr=(0.44, 0.60, 0.18))
    BL, BLD = lin("#57b4ff"), lin("#1e5fc0")
    FUR, FUR_D = lin("#ffffff"), lin("#b9d2ec")
    ICE, ICE_D = lin("#e4fcff"), lin("#18aef0")
    fur = fac(FUR_D, FUR)
    legs(b, BLD, fac(lin("#2a4d92"), lin("#4f86d6")))
    torso(b, fac(BLD, BL))
    robe(b, BLD, BL, fur, 0.13, 0.295)
    slab("hips", [(-0.045, 0.19, 0.27), (0.045, 0.19, 0.27), (0.03, 0.50, 0.178), (-0.03, 0.50, 0.178)], 0.025, FUR)
    belt(b, lin("#7b4a2e"), GOLD, r=0.204)
    rings("chest", (0, 0.73, 0), [(0.0, 0.29, 0.225), (0.055, 0.28, 0.22), (0.11, 0.17, 0.16)], 10, fur)
    slab("chest", [(0, 0.665, 0.235), (0.045, 0.735, 0.246), (0, 0.80, 0.215), (-0.045, 0.735, 0.246)], 0.035, ICE, ICE_D, glow=0.7)
    arms(b, fac(BLD, BL), fac(BLD, BL), fac(lin("#2f6ac0"), lin("#7cc4ff")), r=0.078, fist=0.10, cuff=fur)
    n = len(parts)
    _, F = skull(b, low=True, ear=False)
    HAIR, HAIR_D = lin("#f2fbff"), lin("#8fc4ea")
    eyes(F, lin("#1e8fe8"), y=-0.055, k=1.12)
    for s in (1, -1):
        F.brow([(s * 0.07, 0.085), (s * 0.13, 0.10), (s * 0.19, 0.08)], 0.014, HAIR_D * 0.7)
        lock(s * 0.10, 0.20, 0.235, s * 0.20, 0.04, 0.27, 0.07, HAIR_D, HAIR)
        lock(s * 0.23, 0.13, 0.18, s * 0.245, -0.23, 0.22, 0.06, HAIR_D, HAIR)
    lock(0.0, 0.20, 0.25, 0.03, 0.06, 0.305, 0.055, HAIR_D, HAIR)
    nose(F, lin("#ffc7a8"), 0.022, -0.125)
    F.decal(0, -0.185, [(-0.035, 0.010), (-0.015, -0.010), (0.015, -0.010), (0.035, 0.010), (0.0, 0.002)], lin("#b5404a"), 0.013)
    blush(F, lin("#ff9d9a"), -0.15)
    hood(fac(BLD, BL), fur, 0.052)
    head_done(n)
    H = b["Hr"]
    m = len(parts)
    pole(H, -0.56, 0.44, 0.033, lin("#4f9fd8"), lin("#c9efff"), bend=0.015)
    crystal(H + Vector((0, 0.65, 0)), 0.115, 0.24, ICE_D, ICE, 0.75, bone="weapon")
    for a, h in ((0.5, 0.13), (2.6, 0.15), (4.7, 0.12)):
        d = Vector((math.cos(a), 0, math.sin(a)))
        crystal(H + Vector((0, 0.46, 0)) + d * 0.08, 0.042, h, ICE_D, ICE, 0.6, (d.x * 0.7, d.z * 0.7), 4, "weapon")
    turn(since(m), H, (0.06, 0, 0.10))
    return joints(b), crew(cast()), head_top(0.36)


def hood(cloth, trim, r, point=False):
    """Mũ trùm: vỏ to hơn đầu, lùi ra sau để hở mặt, viền quanh mặt"""
    rs = [(-0.30, 0.21, 0.20, 0.02), (-0.17, 0.325, 0.27), (0.04, 0.365, 0.315), (0.22, 0.31, 0.28), (0.34, 0.16, 0.155, -0.02)]
    if point:
        rs[-1] = (0.335, 0.19, 0.175, -0.04)
        rs.append((0.42, 0.06, 0.055, -0.12))
    rings("head", (0, HC.y + 0.015, -0.085), rs, 10, cloth)
    pts = []
    for k in range(12):
        a = (k + 0.5) / 12 * TAU
        x, y = math.sin(a) * 0.315, math.cos(a) * 0.305 - 0.01
        pts.append((x, HC.y + y, 0.10 + 0.055 * math.cos(a) + 0.02 * math.cos(a * 2)))
    hoop("head", pts, r, trim)


def xa_thu():
    b = body(0.95, skin=lin("#fdcfa8"), hl=(0.25, 0.60, 0.33), hr=(0.25, 0.60, 0.33))
    GR, GRD = lin("#5fbf48"), lin("#1f6a30")
    HAIR, HAIR_D = lin("#ff8f36"), lin("#a5420f")
    CREAM, CREAM_D = lin("#f6ead0"), lin("#b79b6e")
    LEA = LEATHER * 1.15
    legs_soft(b, lin("#7d6446"), LEA, lin("#c98d52"), r=0.090, tris=74)
    t = torso_soft(b, CREAM, 80)
    pleats(b, 0.265, 0.50, 0.268, 0.196, GRD, GR * 1.08, lin("#2f8a3a"), folds=6, sides=14)
    sleek(band("hips", (0, 0.465, 0), [(0, 0.206, 0.174), (0.030, 0.215, 0.182), (0.062, 0.205, 0.173)], 11, np.ones(3)), LEATHER_D, LEATHER)
    block("hips", (0, 0.497, 0.184), (0.088, 0.080, 0.030), GOLD, GOLD * 1.2, bevel=0.012)
    # áo da chẽn, dây đeo chéo có khoá
    bib(t, [(-0.150, 0.505), (0.150, 0.505), (0.160, 0.66), (0.100, 0.775), (0.0, 0.730), (-0.100, 0.775), (-0.160, 0.66)], LEA)
    sleek(loft("chest", [(-0.19, 0.81, 0.085), (-0.04, 0.68, 0.212), (0.10, 0.575, 0.190), (0.185, 0.51, 0.105)], [(0.026, 0.014)] * 4, 4, np.ones(3), up=Z), LEATHER_D * 0.9, LEATHER * 0.9)
    block("chest", (-0.02, 0.665, 0.222), (0.055, 0.055, 0.018), GOLD, GOLD * 1.2, bevel=0.008, rot=(0, 0, -0.7))
    arms_soft(b, CREAM, LEA, b["skin"], r=0.076, fist=0.090, puff=1.12, tris=52, hand_tris=66)
    n = len(parts)
    c = head_soft(b, 170, ears=False)
    eyes_soft(c, lin("#38b050"), y=-0.046, k=1.08)
    brows_soft(c, [(0.060, 0.088), (0.128, 0.112), (0.200, 0.084)], 0.017, HAIR_D)
    smile(c, 0.060, 0.058, -0.178)
    for x, y in ((0.155, -0.112), (0.190, -0.128), (0.222, -0.108)):
        for s in (1, -1):
            stick(c, s * x, y, ellipse(0.008, 0.008, 4), HAIR_D * 1.3, 0.006)
    for x0, y0, x1, y1, w in ((0.050, 0.225, 0.222, 0.070, 0.074), (-0.030, 0.225, -0.228, 0.060, 0.080), (0.020, 0.225, 0.080, 0.112, 0.055), (0.225, 0.120, 0.262, -0.095, 0.048), (-0.225, 0.120, -0.262, -0.095, 0.048)):
        p = lock(x0, y0, 0.190 - abs(x0) * 0.30, x1, y1, 0.308 - abs(x1) * 0.28, w, HAIR_D, HAIR, th=0.038, bend=(x1 * 0.16, 0.0, 0.030))
        sleek(p, HAIR_D, HAIR * 1.1)
        p["glow"] = 0.12  # nằm trong bóng mũ trùm: tự sáng nhẹ để vẫn thấy màu tóc
    # hai bím tóc tết: các nắm chồng nhau
    for s in (1, -1):
        p = Clay()
        for i, r in enumerate((0.052, 0.054, 0.050, 0.044)):
            p.ball((s * (0.262 + 0.012 * (i % 2)), HC.y - 0.135 - 0.066 * i, 0.205 + 0.008 * (i % 2)), (r, r * 0.86, r * 0.95), HAIR, "head", 0.008)
        p.tuft((s * 0.262, HC.y - 0.385, 0.212), (s * 0.275, HC.y - 0.475, 0.222), 0.040, HAIR, HAIR * 1.1, "head", k=0.01)
        p.mesh(74, 0.015, lambda V, N, col: HAIR_D + (HAIR * 1.1 - HAIR_D) * np.clip(0.5 + 0.5 * (N @ np.array(LIGHT)), 0, 1)[:, None], edge=0.2, cavity=0.7)
        sleek(band("head", (s * 0.264, HC.y - 0.378, 0.212), [(0, 0.046, 0.044), (0.026, 0.046, 0.044)], 6, np.ones(3)), GRD, GR)
    # mũ trùm: vỏ phồng, chóp nhọn rủ sau, viền cuộn
    h = Clay()
    x, y, z = HC
    h.ball((x, y + 0.045, z - 0.070), (0.365, 0.345, 0.335), GR, "head")
    h.ball((x, y - 0.20, z - 0.13), (0.30, 0.16, 0.235), GR, "head", 0.08)
    h.limb([(x, y + 0.26, z - 0.14), (x, y + 0.41, z - 0.26), (x, y + 0.40, z - 0.43)], [0.20, 0.100, 0.018], GR, "head", 0.08)
    h.ball((x, y - 0.055, z + 0.30), (0.285, 0.300, 0.30), GRD * 0.5, "head", 0.014, kc=0.014, cut=True)
    h.mesh(170, 0.020, lambda V, N, col: np.where((np.abs(col - GR).sum(1) > 0.25)[:, None], GRD * 0.6, GRD + (GR * 1.12 - GRD) * np.clip(0.46 + 0.55 * (N @ np.array(LIGHT)), 0, 1)[:, None]), edge=0.15, cavity=0.35, mirrored=True)
    pts = []
    for k in range(12):
        a = (k + 0.5) / 12 * TAU
        q = h.hit((x + math.sin(a) * 0.300, y - 0.055 + math.cos(a) * 0.312, 1.2), (0, 0, -1))
        pts.append(q[0] if q else (x + math.sin(a) * 0.300, y - 0.055 + math.cos(a) * 0.312, 0.10))
    sleek(hoop("head", pts, 0.030, np.ones(3), 5), CREAM_D, CREAM * 1.04)
    feather("head", (0.285, HC.y + 0.16, 0.08), (0.500, HC.y + 0.500, -0.14), 0.078, lin("#ff5136"), lin("#ffb45e"), (0.065, 0.02, 0), (0, 0.3, 1), 0.026)
    head_done(n)
    cape_soft((0, 0.82, -0.14), (0, 0.20, -0.36), 0.19, 0.30, GRD * 0.9, GR, CREAM)
    # ống tên chéo sau lưng
    m = len(parts)
    q = Vector((0.02, 0.62, -0.33))
    sleek(rings("chest", q, [(-0.20, 0.062, 0.058), (-0.17, 0.076, 0.070), (0.20, 0.092, 0.085)], 8, np.ones(3)), LEATHER_D, LEA)
    sleek(band("chest", q, [(0.14, 0.098, 0.091), (0.17, 0.106, 0.098), (0.205, 0.100, 0.093)], 8, np.ones(3)), GOLD_D, GOLD)
    for x, z, h in ((-0.04, 0.02, 0.36), (0.04, 0.03, 0.39), (0.0, -0.04, 0.35)):
        loft("chest", [q + Vector((x, 0.15, z)), q + Vector((x * 1.4, h, z * 1.4))], [0.012, 0.012], 4, WOOD, up=Z)
        plate("chest", [q + Vector((x * 1.4 - 0.045, h - 0.08, z)), q + Vector((x * 1.4 + 0.045, h - 0.08, z)), q + Vector((x * 1.4 + 0.045, h + 0.03, z)), q + Vector((x * 1.4 - 0.045, h + 0.03, z))], 0.026, lin("#ff6b4a"))
    turn(since(m), q, (0.10, 0, -0.62), (0.06, 0.03, 0))
    return joints(b), crew(crank(), both=True), head_top(0.35)


def gia_kim():
    b = body(1.06, skin=lin("#f5bd98"), hl=(0.42, 0.52, 0.20), hr=(0.44, 0.62, 0.22))
    GR, GRD = lin("#2fa56a"), lin("#115240")
    WH, WHD = lin("#ffffff"), lin("#b4bccb")
    CAP, CAPD = lin("#a5622f"), lin("#5f3319")
    lea = fac(LEATHER_D, LEATHER * 1.15)
    legs(b, fac(lin("#4a3b33"), lin("#75604e")), lea, r=0.092)
    torso(b, fac(GRD, GR))
    skirt(b, fac(GRD, GR), 0.20, r0=0.275)
    # sơ mi kem, vạt áo khoác mở, ve áo vàng
    slab("chest", [(-0.075, 0.50, 0.19), (0.075, 0.50, 0.19), (0.095, 0.80, 0.168), (-0.095, 0.80, 0.168)], 0.035, lin("#fff0cf"))
    slab("hips", [(-0.06, 0.205, 0.245), (0.06, 0.205, 0.245), (0.07, 0.48, 0.192), (-0.07, 0.48, 0.192)], 0.02, lin("#6b4a33"))
    for s in (1, -1):
        slab("chest", [(s * 0.065, 0.50, 0.205), (s * 0.12, 0.50, 0.19), (s * 0.155, 0.80, 0.155), (s * 0.085, 0.80, 0.185)][:: s], 0.03, GOLD_D * 1.2)
        block("hips", (s * 0.165, 0.395, 0.185), (0.095, 0.10, 0.06), LEATHER * 1.1, bevel=0.015, rot=(0.15, s * 0.5, 0))
    belt(b, LEATHER_D, GOLD, r=0.212)
    arms(b, fac(GRD, GR), fac(GRD, GR), lea, r=0.082, fist=0.11, cuff=fac(GOLD_D, GOLD))
    n = len(parts)
    _, F = skull(b, low=True, jaw=1.06)
    eyes(F, lin("#3a7fa8"), y=-0.02, k=0.88)
    for s in (1, -1):
        F.brow([(s * 0.035, 0.085), (s * 0.12, 0.115), (s * 0.235, 0.055)], 0.038, WH, 0.04)
        # ria trắng rậm: hai lớp
        tuft("head", (s * 0.01, HC.y - 0.15, 0.32), (s * 0.31, HC.y - 0.235, 0.22), 0.085, 0.065, WH, WHD, bend=(0, 0.005, 0.04), normal=Z)
        tuft("head", (s * 0.02, HC.y - 0.185, 0.31), (s * 0.19, HC.y - 0.33, 0.25), 0.07, 0.055, WHD, WH, bend=(s * 0.03, 0, 0.03), normal=Z)
        # tóc mai bạc xù
        tuft("head", (s * 0.27, HC.y + 0.02, 0.06), (s * 0.40, HC.y - 0.15, 0.02), 0.085, 0.06, WHD, WH, bend=(s * 0.03, 0.02, 0), normal=Z)
        tuft("head", (s * 0.25, HC.y - 0.08, -0.08), (s * 0.35, HC.y - 0.26, -0.12), 0.085, 0.06, WHD, WH, normal=Z)
    nose(F, lin("#f29a7c"), 0.058, -0.095)
    rings("head", (0, HC.y, -0.085), [(-0.22, 0.25, 0.21), (0.10, 0.315, 0.25)], 10, fac(WHD, WH))
    # mũ da phi công + kính đồng
    cap = fac(CAPD, CAP)
    rings("head", (0, HC.y, -0.025), [(0.10, 0.338, 0.314), (0.17, 0.338, 0.314), (0.27, 0.25, 0.235), (0.335, 0.10, 0.095)], 10, cap)
    band("head", (0, HC.y, -0.018), [(0.085, 0.352, 0.328), (0.135, 0.352, 0.328)], 10, lin("#e0b070"))
    goggles(0.20, 0.245, 0.092, lin("#8dff9a"))
    head_done(n)
    # bình thuốc phát sáng, đáy tròn, cổ dài
    H = b["Hr"]
    G, GH = lin("#1fd02e"), lin("#d2ff8a")
    o = H + Vector((0, 0.20, 0.0))
    rings("weapon", o, [(-0.13, 0.07, 0.07), (-0.095, 0.135, 0.135), (-0.01, 0.165, 0.165), (0.07, 0.12, 0.12), (0.105, 0.06, 0.06)], 9, lambda q, nn, _: mix(G, GH, 0.05 + 0.75 * nn.dot(LIGHT)), glow=0.8)
    rings("weapon", o, [(0.09, 0.052, 0.052), (0.20, 0.046, 0.046)], 7, lin("#d8fff0"), glow=0.3)
    rings("weapon", o, [(0.185, 0.066, 0.066), (0.215, 0.066, 0.066)], 7, lin("#f2fffb"))
    rings("weapon", o, [(0.20, 0.044, 0.044), (0.255, 0.05, 0.05)], 6, fac(WOOD_D, WOOD * 1.3))
    turn([p for p in parts if p["bone"] == "weapon"], H, (0.0, 0, 0.14))
    return joints(b), crew(toss()), head_top(0.335)


# ───────────── xuất ─────────────


def weld(ps, d=0.021):
    """Vòng đỉnh thu lại gần một điểm (chóp nhọn) gộp thành một đỉnh, bỏ mặt suy biến"""
    for p in ps:
        if len(p["f"]) < 5 or p.get("clay"):
            continue
        at = list(range(len(p["v"])))
        for i, a in enumerate(p["v"]):
            for j in range(i):
                if at[j] == j and (p["v"][j] - a).length < (0.010 if "vc" in p else d):
                    at[i] = j
                    break
        fs, cs = [], []
        for f, c in zip(p["f"], p["c"]):
            g = [at[i] for i in f]
            g = [x for k, x in enumerate(g) if x != g[k - 1]]
            if len(set(g)) > 2 and len(set(g)) == len(g):
                fs.append(g)
                cs.append(c)
        p["f"], p["c"] = fs, cs


def cull(ps):
    """Bỏ các mặt nằm lọt trong khối khác của cùng một khớp (không bao giờ nhìn thấy)"""
    def shut(p):
        edges = {}
        for f in p["f"]:
            for a, b in zip(f, f[1:] + f[:1]):
                edges[min(a, b), max(a, b)] = edges.get((min(a, b), max(a, b)), 0) + 1
        return all(k == 2 for k in edges.values())

    # miếng dán, dải hở của bộ đồ nghề mềm không che được gì: đừng lấy làm khối chứa
    box = [(p, tree(p)) for p in ps if len(p["f"]) > 4 and ("vc" not in p or (len(set(p.get("vb") or [0])) == 1 and shut(p)))]
    dirs = [Vector((0.31, 0.83, 0.46)).normalized(), Vector((-0.62, -0.35, 0.70)).normalized()]

    def inside(t, q):
        for d in dirs:
            n, at = 0, q
            while n < 9:
                h = t.ray_cast(at, d)[0]
                if h is None:
                    break
                n, at = n + 1, h + d * 1e-4
            if n % 2 == 0:
                return False
        return True

    for p in ps:
        if len(set(p.get("vb") or [0])) > 1:
            continue  # da liền qua nhiều khớp: cử động thì lộ ra, không được bỏ mặt
        keep = []
        for i, f in enumerate(p["f"]):
            vs = [p["v"][k] for k in f]
            mid = sum(vs, Vector()) / len(vs)
            n = sum(((vs[k] - vs[0]).cross(vs[k + 1] - vs[0]) for k in range(1, len(vs) - 1)), Vector())
            if n.length < 1e-9:
                continue
            n = n.normalized() * 0.003
            pts = [mid + n] + [v.lerp(mid, 0.02) + n for v in vs]
            if not any(o is not p and o["bone"] == p["bone"] and all(inside(t, q) for q in pts) for o, t in box):
                keep.append(i)
        p["f"], p["c"] = [p["f"][i] for i in keep], [p["c"][i] for i in keep]


def tidy(clips):
    """Góc giữ 2 số lẻ, độ dời 3 số lẻ, số 0 viết gọn: file nhỏ đi nhiều mà mắt không thấy khác"""
    def short(x, k):
        r = round(x, k)
        return 0 if r == 0 else r

    for _, keys in clips.values():
        for q in keys:
            for n, v in q.items():
                q[n] = tuple(short(x, 2 if i < 3 else 3) for i, x in enumerate(v))


def line_up(items, cols, dx=1.25, dz=1.75):
    """Nhiều nhân vật đứng chung một ảnh: gộp các lưới đã tạo dáng"""
    g = dict(P=[], N=[], C=[], G=[], J=[], I=[], joints=[("root", None, (0, 0, 0))])
    rows = math.ceil(len(items) / cols)
    for i, (geo, pose) in enumerate(items):
        r, c = divmod(i, cols)
        off = Vector(((c - (cols - 1) / 2) * dx, 0, (r - (rows - 1) / 2) * dz))
        k = len(g["P"])
        g["P"] += [p + off for p in posed(geo, pose)]
        g["I"] += [x + k for x in geo["I"]]
        g["C"] += geo["C"]
        g["G"] += geo["G"]
        g["J"] += [0] * len(geo["P"])
    return g


ALL = (("linh-1", linh1), ("linh-2", linh2), ("linh-3", linh3), ("thu-phao", thu_phao), ("phap-su-set", phap_su_set), ("phap-su-bang", phap_su_bang), ("xa-thu", xa_thu), ("gia-kim", gia_kim))
done = []
for name, make in ALL:
    if ONLY and name not in ONLY:
        continue
    parts.clear()
    J, clips, height = make()
    ground(J, clips, HOP)
    tidy(clips)
    shade = [{**p, "f": list(p["f"]), "glow": 0 if p.get("glow", 0) < 0.2 and len(p["f"]) > 4 else 1} for p in parts]
    weld(parts)
    cull(parts)
    file = os.path.join(OUT, name + ".glb")
    geo = save(file, name, parts, J, clips, dict(height=height), occlude=shade, reach=0.3, floor=0.62)
    print(f"   cao {height}, {os.path.getsize(file) / 1024:.1f} KB, {len(J)} khớp, động tác {({k: v[0] for k, v in clips.items()})}", flush=True)
    done.append((geo, clips))

if SHOTS:
    rest = [(g, c["idle"][1][0]) for g, c in done]
    one = len(done) == 1
    cols = 2 if one else min(4, len(done))
    if one:
        g, p = rest[0]
        shoot(os.path.join(SHOTS, ONLY[0] + "-a"), [(g, p)], [("truoc", 0, 0.1), ("cheo", 0.7, 0.35), ("sau", 2.6, 0.7), ("game", 0.4, 0.85)], 460, 2.3, (0, 0.8, 0))
        clips = done[0][1]
        if "walk" in clips:
            pick = [("walk", i) for i in (0, 2, 4, 6, 9)] + [("attack", i) for i in (2, 3, 4, 5, 7)] + [("death", i) for i in (2, 4, 5, 6, 8)] + [("idle", 6), ("cheer", 1), ("cheer", 3), ("cheer", 6), ("cheer", 9)]
        else:
            pick = [("attack", i) for i in (1, 2, 3, 4, 5)] + [("attack", 6), ("attack", 8), ("idle", 6), ("cheer", 3), ("cheer", 9)]
        G = line_up([(g, clips[k][1][i]) for k, i in pick], 5, 1.75, 2.1)
        shoot(os.path.join(SHOTS, ONLY[0] + "-dong"), [(G, {})], [("g", 0.35, 0.7)], 1300, 9.0, (0, 0.5, 0))
    else:
        tag = "all" if not ONLY else "nhom"
        G = line_up(rest, cols, 1.3, 1.9)
        shoot(os.path.join(SHOTS, tag), [(G, {})], [("game", 0.4, 0.85), ("truoc", 0.0, 0.6)], 1300, 5.4, (0, 0.7, 0))
        shoot(os.path.join(SHOTS, tag + "-sau"), [(G, {})], [("g", 2.7, 0.6)], 900, 5.4, (0, 0.7, 0))
