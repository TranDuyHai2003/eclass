"""
Dựng bộ quái bản đồ "Rừng Sương" của game Pháo Đài Pha Lê bằng Blender chạy nền:
nam-doc "Nấm Độc", cay-ma "Cây Ma", ma-troi "Ma Trơi", huou-suong "Hươu Sương" (trùm). Thiết kế riêng của dự án.

  blender -b --python-use-system-env --python scripts/phao-dai-quai-suong.py -- public/games/phao-dai/chars [thư-mục-ảnh] [tên]

Cùng cách làm với Sói và Golem trong scripts/phao-dai-quai.py: da, vải, gỗ nặn thành khối liền (Clay) tô chuyển sắc theo đỉnh; đá đẽo cạnh (chisel);
mắt dán ôm sát mặt. Động tác tính sẵn thành vài tư thế.
"""
import math
import os
import random
import sys

import numpy as np
from mathutils import Euler, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from phao_dai_blender import Clay, add, ball, chisel, ellipse, lin, loft, mirror, mix, parts, posed, rock, save, shoot, soften, tree, wash  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1 :]
OUT = ARGS[0]
SHOTS = (ARGS[1] or None) if len(ARGS) > 1 else None
ONLY = ARGS[2] if len(ARGS) > 2 else None
TAU = math.tau


# ───────────── đồ nghề riêng ─────────────


class Nan(Clay):
    """Clay thêm khối tròn xoay: mũ nấm, thân cây, mũ trùm"""

    def patch(self, bone, org, pts, *a, **kw):
        p = super().patch(bone, org, pts, *a, **kw)
        if p is None:
            print(f"   miếng dán trượt khỏi khối {bone}: {tuple(round(x, 2) for x in org)}, rộng {max(q[0] for q in pts):.2f}")
        return p

    def lathe(self, prof, color, bone, k=0.0, at=(0, 0, 0), rot=(0, 0, 0), swell=None, bend=None, kc=None, cut=False):
        """prof = [(bán kính, cao)…] từ trục này sang trục kia; swell(góc, cao) → hệ số bán kính; bend(cao) → (dời x, dời z) để trục cong"""
        at, m = np.array(at, float), self._frame(rot)
        A = np.array(prof, float)

        def fn(P):
            q = P - at
            if m is not None:
                q = q @ m
            x, y, z = q[:, 0], q[:, 1], q[:, 2]
            if bend:
                bx, bz = bend(y)
                x, z = x - bx, z - bz
            r = np.hypot(x, z)
            if swell:
                r = r / swell(np.arctan2(x, z), y)
            d = np.full(len(P), 9.0)
            inside = np.zeros(len(P), bool)
            for i in range(len(A)):
                a, b = A[i], A[(i + 1) % len(A)]
                if i < len(A) - 1:
                    ab = b - a
                    t = np.clip(((r - a[0]) * ab[0] + (y - a[1]) * ab[1]) / max(ab @ ab, 1e-12), 0, 1)
                    d = np.minimum(d, np.hypot(r - a[0] - t * ab[0], y - a[1] - t * ab[1]))
                if a[1] != b[1]:
                    inside ^= ((a[1] > y) != (b[1] > y)) & (r < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0])
            return np.where(inside, -d, d) * 0.8, y

        return self._op(fn, (lambda P, t: color(P, t)) if callable(color) else color, bone, k, kc, cut)


def move(ps, at, rot=(0, 0, 0), shift=(0, 0, 0), k=1.0):
    """Xoay, phóng quanh điểm `at` rồi dời, cả pháp tuyến"""
    at = Vector(at)
    m = Euler(rot, "XYZ").to_matrix()
    for p in ps if isinstance(ps, list) else [ps]:
        p["v"] = [at + m @ ((q - at) * k) + Vector(shift) for q in p["v"]]
        if p.get("vn"):
            p["vn"] = [m @ n for n in p["vn"]]
    return ps


def monster_eye(clay, bone, org, view, r, iris, hot, rim, s=1, slant=0.45, lid=0.35, pupil=(0.30, 0.72), look=(0, 0), lift=0.006, glow=0.75, n=12):
    """Mắt to có mí xếch, viền đậm, tròng chuyển sắc, con ngươi đứng, hai đốm sáng (chép từ phao-dai-quai.py)"""
    cut = (s * slant, r[1] * lid)
    dark = rim * 0.35
    clay.patch(bone, org, ellipse(r[0] * 1.24, r[1] * 1.22, n, cut=(cut[0], cut[1] + r[1] * 0.20)), view, dark, lift)
    clay.patch(bone, org, ellipse(r[0], r[1], n, cut=cut), view, iris, lift * 2.0, glow, dome=r[0] * 0.12, c1=hot)
    if pupil:
        clay.patch(bone, org, ellipse(r[0] * pupil[0], r[1] * pupil[1], 8, cut=(cut[0], cut[1] * 0.9), dx=look[0], dy=look[1]), view, dark * 0.5, lift * 3.2 + r[0] * 0.12)
    white = np.ones(3)
    clay.patch(bone, org, ellipse(r[0] * 0.22, r[1] * 0.22, 6, dx=-r[0] * 0.30 + look[0], dy=min(r[1] * 0.30, cut[1] * 0.6)), view, white, lift * 4.2 + r[0] * 0.12, 1.0)
    clay.patch(bone, org, ellipse(r[0] * 0.11, r[1] * 0.11, 5, dx=r[0] * 0.28 + look[0], dy=-r[1] * 0.32), view, white, lift * 4.2 + r[0] * 0.10, 1.0)


def bead(bone, c, r, c0, c1, seg=7, ring=5, glow=0.0):
    """Viên tròn bóng: rìa c0, giữa c1, hai cực gộp còn một đỉnh"""
    p = ball(bone, "stone", c, r if hasattr(r, "__len__") else (r, r, r), c0, c1, seg, ring)
    n = len(p["v"])
    p["f"] = [list(dict.fromkeys(0 if i < seg else n - 1 if i >= n - seg else i for i in f)) for f in p["f"]]
    p["f"], p["c"] = [list(x) for x in zip(*[(f, c) for f, c in zip(p["f"], p["c"]) if len(f) > 2])]
    p["glow"] = glow
    return soften(p)


def low(joints, pose):
    """Điểm thấp nhất của cả con vật ở một tư thế"""
    names = [j[0] for j in joints]
    geo = dict(joints=joints, P=[q for p in parts for q in p["v"]], J=[names.index(b) for p in parts for b in (p.get("vb") or [p["bone"]] * len(p["v"]))])
    return min(q.y for q in posed(geo, pose))


def stand(joints, pose, lift=0.0):
    """Dời khớp gốc để điểm thấp nhất chạm đúng mặt đất (+ lift)"""
    n = joints[0][0]
    r = list(pose.get(n, ())) + [0] * (6 - len(pose.get(n, ())))
    pose = {**pose, n: (*r[:4], 0.0, r[5])}
    return {**pose, n: (*r[:4], lift - low(joints, pose), r[5])}


def ease(t, a=0.0, b=1.0):
    t = min(1, max(0, (t - a) / (b - a)))
    return t * t * (3 - 2 * t)


def track(t, *keys):
    """Giá trị đi qua các mốc (thời điểm, giá trị), vào ra êm"""
    for (a, x), (b, y) in zip(keys, keys[1:]):
        if t <= b:
            return x + (y - x) * ease(t, a, b)
    return keys[-1][1]


def fade(a, b, y0, y1, axis=1):
    """Màu a ở y0 chuyển dần sang b ở y1 (cho các khối Clay)"""
    return lambda P, t: a + (b - a) * np.clip((P[:, axis : axis + 1] - y0) / (y1 - y0), 0, 1)


# ───────────── Nấm Độc ─────────────


def mushroom():
    RED, RED_D, RED_HI = lin("#e8261f"), lin("#8f0f3a"), lin("#ff6a3a")
    SPOT, GILL = lin("#fff6e2"), lin("#b9d977")
    SKIN, SKIN_D, FOOT = lin("#ffeccb"), lin("#c48b86"), lin("#8a5a6e")
    DARK, BROW = lin("#3a1020"), lin("#8c1732")
    EYE, EYE_HOT = lin("#7fd81a"), lin("#f6ff9a")
    GAS, GAS_HOT = lin("#5fd02a"), lin("#e6ff9c")

    c = Nan()
    skin = fade(SKIN_D, SKIN, 0.18, 0.46)
    c.ball((0, 0.43, 0), (0.320, 0.265, 0.285), skin, "body")
    c.limb([(0, 0.48, 0), (0, 0.70, -0.01), (0, 0.98, -0.07)], [0.265, 0.255, 0.20], skin, "body", 0.07)
    for s, L in ((1, "l"), (-1, "r")):
        c.ball((s * 0.130, 0.480, 0.190), (0.130, 0.100, 0.120), SKIN, "body", 0.05)  # má phính
        c.limb([(s * 0.022, 0.668, 0.288), (s * 0.145, 0.742, 0.268), (s * 0.268, 0.815, 0.150)], [0.034, 0.050, 0.020], BROW, "body", 0.018, kc=0.012)
        c.limb([(s * 0.265, 0.56, -0.02), (s * 0.385, 0.475, 0.02), (s * 0.415, 0.425, 0.12)], [0.080, 0.066, 0.076], SKIN, "arm." + L, 0.03)
        c.ball((s * 0.425, 0.405, 0.185), (0.122, 0.112, 0.115), fade(SKIN_D, SKIN, 0.28, 0.42), "arm." + L, 0.02)
        c.ball((s * 0.335, 0.440, 0.250), (0.045, 0.050, 0.045), SKIN, "arm." + L, 0.012)
        c.limb([(s * 0.135, 0.30, 0.0), (s * 0.145, 0.15, 0.005)], [0.112, 0.090], fade(FOOT, SKIN_D, 0.10, 0.30), "leg." + L, 0.03)
        c.ball((s * 0.150, 0.078, 0.055), (0.122, 0.080, 0.165), FOOT, "foot." + L, 0.03)
        for k in (-1, 0, 1):
            c.ball((s * 0.150 + k * 0.066, 0.056, 0.195 - abs(k) * 0.03), (0.046, 0.054, 0.056), FOOT * 1.35, "foot." + L, 0.012)
        # rễ con quanh hông
        for a, L in ((1.95, 0.15), (2.75, 0.17), (1.05, 0.11)):
            x, z = math.sin(a), math.cos(a)
            c.tuft((s * x * 0.22, 0.26, z * 0.20), (s * x * (0.27 + L), 0.15, z * (0.25 + L)), 0.052, SKIN_D, FOOT, "body", (s * x * 0.03, 0.035, z * 0.03), 0.02)
    c.mesh(740, 0.015, wash(0.0, 0.95, 0.86, 1.20), edge=0.12, cavity=0.30, mirrored=True)

    for s in (1, -1):
        monster_eye(c, "body", (s * 0.136, 0.606, 0.2), (s * 0.42, 0.22, 1), (0.116, 0.122), EYE, EYE_HOT, DARK, s, 0.50, 0.34, (0.27, 0.56), (-s * 0.016, -0.008), glow=0.85)
        loft("body", [(s * 0.060, 0.385, 0.285), (s * 0.063, 0.435, 0.318), (s * 0.060, 0.492, 0.322)], [0.027, 0.022, 0.002], 5, SPOT, smooth=80, up=(0, 0, 1))
    # miệng mếu, răng hàm dưới chìa lên
    c.patch("body", (0, 0.43, 0.2), [(-0.135, -0.035), (-0.05, -0.030), (0.05, -0.030), (0.135, -0.035), (0.095, 0.022), (0, 0.048), (-0.095, 0.022)], (0, 0.05, 1), DARK, 0.010)

    # mũ nấm hất ngược ra sau để nhìn từ trên cao vẫn thấy mắt; chóp mũ vẹo, vành lượn
    n0 = len(parts)
    h = Nan()
    prof = [(0, -0.035), (0.20, -0.045), (0.44, -0.105), (0.560, -0.150), (0.615, -0.115), (0.625, -0.030), (0.590, 0.11), (0.505, 0.26), (0.360, 0.39), (0.205, 0.485), (0.09, 0.54), (0, 0.555)]

    def red(P, y):
        u = np.clip((y + 0.12) / 0.20, 0, 1)[:, None]
        w = np.clip((y - 0.18) / 0.36, 0, 1)[:, None]
        under = np.clip((0.515 - np.hypot(P[:, 0], P[:, 2])) / 0.05, 0, 1)[:, None] * (y < -0.02)[:, None]
        col = RED_D + (RED - RED_D) * u * u
        col = col + (RED_HI - col) * w * 0.75
        return col + (GILL - col) * under

    h.lathe(prof, red, "cap", swell=lambda a, y: 1 + 0.035 * np.sin(3 * a + 0.7) * np.clip(1 - y * 2, 0, 1), bend=lambda y: (0.03 * np.sin(y * 6), -0.14 * np.clip(y, 0, 1) ** 1.5))
    h.mesh(340, 0.020, wash(-0.2, 0.52, 0.80, 1.10, 0.20))
    for i, (az, el, r) in enumerate(((0.30, 0.36, 0.125), (-0.66, 0.55, 0.112), (-0.05, 1.05, 0.135), (1.25, 0.45, 0.115), (2.25, 0.60, 0.120), (-1.75, 0.36, 0.120), (-2.65, 0.62, 0.125), (3.0, 0.18, 0.085), (1.02, 1.00, 0.070), (-0.32, 0.10, 0.060))):
        d = Vector((math.sin(az) * math.cos(el), math.sin(el), math.cos(az) * math.cos(el)))
        rr = random.Random(i)
        pts = [(x * rr.uniform(0.88, 1.10), y * rr.uniform(0.88, 1.10)) for x, y in ellipse(r, r * 0.92, 9 if r > 0.09 else 7)]
        h.patch("cap", d * 0.3, pts, d, SPOT * 0.86, 0.012, dome=r * 0.16, c1=SPOT, up=(0, 0, 1) if el > 0.9 else (0, 1, 0))
    for p in parts[n0:]:
        p["shade"] = False  # mũ không phủ bóng xuống mặt
    AT = (0, 0.99, -0.13)
    move(parts[n0:], (0, 0, 0), (-0.56, 0, 0), AT)
    # bong bóng hơi độc: chui ra từ chóp mũ, trôi vòng ra sau rồi lặn lại vào mũ
    for k, r in enumerate((0.088, 0.064, 0.046)):
        bead("gas%d" % k, (0, 1.16, -0.24), r, GAS, GAS_HOT, 7, 5, 0.75)
    # nhớt xanh rỏ dưới vành
    for a, L in ((-0.75, 0.13), (-0.30, 0.09), (0.62, 0.15), (1.5, 0.12), (-1.9, 0.14)):
        b = Vector(AT) + Euler((-0.56, 0, 0)).to_matrix() @ Vector((math.sin(a) * 0.575, -0.12, math.cos(a) * 0.575))
        d = loft("cap", [b + Vector((0, 0.03, 0)), b - Vector((0, L * 0.45, 0)), b - Vector((0, L * 0.8, 0)), b - Vector((0, L, 0))], [0.040, 0.022, 0.033, 0.006], 5, GAS, smooth=80, glow=0.5)
        soften(d, lambda v, n, q: mix(GAS_HOT, GAS, (b.y - v.y) / L * 1.4))

    J = [("root", None, (0, 0.30, 0)), ("body", "root", (0, 0.30, 0)), ("cap", "body", (0, 0.99, -0.13))]
    for s, L in ((1, "l"), (-1, "r")):
        J += [("arm." + L, "body", (s * 0.27, 0.58, 0.01)), ("leg." + L, "root", (s * 0.135, 0.31, 0)), ("foot." + L, "leg." + L, (s * 0.148, 0.13, 0))]
    J += [("gas%d" % k, "cap", (0, 1.16, -0.24)) for k in range(3)]

    def gas(t, k, big=1.0):
        """Một vòng khép kín: lên khỏi chóp mũ, tạt ra sau, về trong mũ"""
        w = (t + k / 3) % 1
        u = math.sin(w * math.pi)
        sway = (k - 1) * 0.16
        return (0, 0, 0, (sway + 0.05 * math.sin(w * TAU)) * u * big, (0.58 * math.sin(min(1, w * 1.25) * math.pi) ** 0.7 if w < 0.8 else 0.0) * big, -0.34 * u * w * big)

    def run(t):
        # nhảy chụm hai chân, mỗi nhịp nghiêng một bên, mũ lắc trễ theo sau
        a = t * TAU
        p = (2 * t) % 1
        air = max(0.0, math.sin((p - 0.18) / 0.70 * math.pi)) if 0.18 < p < 0.88 else 0.0
        sink = 0.055 * (1 - ease(p, 0.0, 0.20) + ease(p, 0.86, 1.0))
        lean = math.sin(a)
        swing = track(p, (0, 0.05), (0.30, 0.75), (0.62, -0.50), (0.88, -0.35), (1, 0.05))
        lag = math.cos((p - 0.22) * TAU)
        q = {"root": (0.10 * math.cos(p * TAU), 0.10 * lean, 0.10 * lean), "body": (0.05 - 0.10 * math.sin(p * TAU), -0.06 * lean, 0.04 * lean), "cap": (-0.05 + 0.15 * lag, 0.05 * lean, -0.17 * math.sin(a - 0.9), 0, 0.035 * max(0, -lag), 0),
             "arm.l": (-0.25 - 0.55 * air, 0, 0.12 + 0.75 * air), "arm.r": (-0.25 - 0.55 * air, 0, -0.12 - 0.75 * air)}
        for L, s in (("l", 1), ("r", -1)):
            q["leg." + L] = (swing + 0.10 * s * lean, 0, 0, 0, sink, 0)
            q["foot." + L] = (0.55 * air - 0.6 * min(0, swing) * air, 0, 0)
        q.update({"gas%d" % k: gas(t, k) for k in range(3)})
        return stand(J, q, 0.17 * air)

    def hit(t):
        # ngửa ra lấy đà rồi húc cả mũ tới trước, bụi độc phụt ra
        k = track(t, (0, 0), (0.35, -0.46), (0.55, 1.0), (0.70, 0.92), (1, 0))
        z = track(t, (0, 0), (0.35, -0.12), (0.55, 0.28), (0.72, 0.26), (1, 0))
        arm = track(t, (0, 0), (0.35, 0.9), (0.55, -0.7), (1, 0))
        sink = track(t, (0, 0), (0.30, 0.06), (0.45, 0), (0.58, 0.05), (1, 0))
        q = {"root": (0.15 * max(0, k), 0, 0, 0, 0, z), "body": (0.80 * k, 0, 0), "cap": (0.46 * max(0, k) + 0.2 * min(0, k), 0, 0.10 * math.sin(ease(t, 0.55, 1) * 9) * (1 - t)), "arm.l": (arm, 0, 0.5 * abs(arm)), "arm.r": (arm, 0, -0.5 * abs(arm)),
             "leg.l": (-0.5 * k, 0, 0, 0, sink, 0), "leg.r": (0.45 * k, 0, 0, 0, sink, 0), "foot.l": (0.2 * k, 0, 0), "foot.r": (-0.2 * k, 0, 0)}
        u = ease(t, 0.50, 0.72) * (1 - ease(t, 0.80, 1.0))
        for g in range(3):
            q["gas%d" % g] = (0, 0, 0, (g - 1) * 0.42 * u, (0.62 - 0.08 * abs(g - 1)) * u, (0.05 + 0.10 * g) * u)
        return stand(J, q, 0.10 * max(0, math.sin((t - 0.35) / 0.3 * math.pi)) if 0.35 < t < 0.65 else 0)

    def die(t):
        # bật ngửa ra sau, mũ văng khỏi đầu
        k, c = ease(t, 0, 0.62), ease(t, 0.3, 0.9)
        b = 0.07 * math.sin(ease(t, 0.62, 1) * math.pi)
        q = {"root": (-1.45 * k, 0.5 * k, 0.12 * k, 0, 0, -0.1 * k), "body": (-0.05 * k, 0, 0), "cap": (1.75 * c, 0.3 * c, 0.2 * c, 0.1 * c, 0.42 * c, -0.04 * c + 0.3 * math.sin(c * math.pi)),
             "arm.l": (0.25 * k, 0, 1.15 * k), "arm.r": (0.15 * k, 0, -0.95 * k), "leg.l": (-0.7 * k + 0.5 * c, 0, 0.3 * k), "leg.r": (-0.2 * k, 0, -0.35 * k), "foot.l": (0.4 * k, 0, 0), "foot.r": (0.2 * k, 0, 0)}
        return stand(J, q, 0.22 * math.sin(k * math.pi) * (1 - k) + b)

    return J, {"walk": (0.72, [run(i / 16) for i in range(16)]), "attack": (0.6, [hit(i / 9) for i in range(10)]), "death": (0.7, [die(i / 8) for i in range(9)])}, 1.45


# ───────────── Cây Ma ─────────────


def leaf(bone, base, d, L, w, c0, c1, droop=0.25, up=(0, 1, 0)):
    """Lá hình thoi bầu, cong rủ ở ngọn, sáng dần ra đầu lá"""
    base, d = Vector(base), Vector(d).normalized()
    path = [base + d * L * k - Vector((0, L * droop * k * k, 0)) for k in (0, 0.38, 0.72, 1)]
    p = loft(bone, path, [(0.014, 0.012), (w, 0.016), (w * 0.82, 0.014), (0.004, 0.004)], 4, c0, smooth=80, up=up)
    return soften(p, lambda v, n, q: mix(c0, c1, (v - base).length / L * 0.9 + n.y * 0.3))


def moss(bone, tris, *lumps, lo=lin("#37802a"), hi=lin("#b4e04a")):
    """Đệm rêu: các nắm tròn hoà vào nhau, mép dưới sẫm, ngọn sáng vàng"""
    c = Nan()
    for at, r, *more in lumps:
        c.ball(at, r, lo, bone, 0.05, more[0] if more else (0, 0, 0))
    a, b = min(p[1] - r[1] * 0.5 for p, r, *_ in lumps), max(p[1] + r[1] for p, r, *_ in lumps)
    return c.mesh(tris, 0.020, lambda V, N, col: lo + (hi - lo) * np.clip((V[:, 1:2] - a) / (b - a) * 0.5 + N[:, 1:2] * 0.55, 0, 1), edge=0.1, cavity=0.3)


def stump():
    BARK, BARK_D, BARK_HI = lin("#8f5632"), lin("#43261f"), lin("#cf8d4e")
    WOOD, WOOD_D = lin("#f7d596"), lin("#b87a42")
    VOID, GLOW, GLOW_HOT = lin("#160b12"), lin("#18cfe8"), lin("#e6fffb")
    LEAF, LEAF_HI = lin("#3f9430"), lin("#c6ec4e")

    BARK_WASH = wash(0.0, 1.45, 0.68, 1.12)
    c = Nan()
    # thân gốc cây: loe chân, loe miệng, lòng rỗng; rãnh vỏ dọc hơi xoắn, phía mặt để trơn
    front = lambda a: np.clip((np.abs(a) - 0.80) / 0.35, 0, 1)
    groove = lambda a, y: 1 + (0.20 * np.abs(np.sin(4.0 * a + 1.0 * y)) ** 0.6 - 0.13) * (0.12 + 0.88 * front(a))

    def bark(P, y):
        a = np.arctan2(P[:, 0], P[:, 2])
        k = np.abs(np.sin(4.0 * a + 1.0 * y)) ** 0.8 * front(a) + (0.66 + 0.22 * np.sin(13 * a + 2 * y)) * (1 - front(a))
        col = BARK_D + (BARK_HI * 0.92 - BARK_D) * np.clip(k * 1.1 - 0.12, 0, 1)[:, None]
        r = np.hypot(P[:, 0], P[:, 2])
        inner = np.clip((y - 1.385) / 0.03, 0, 1) * np.clip((0.44 - r) / 0.03, 0, 1)
        col = col + (WOOD - col) * inner[:, None]
        hole = np.clip((0.335 - r) / 0.02, 0, 1) * (y > 1.1)
        return col + (VOID - col) * hole[:, None]

    c.lathe([(0, 0.35), (0.28, 0.35), (0.405, 0.43), (0.390, 0.60), (0.365, 0.82), (0.375, 1.06), (0.425, 1.28), (0.455, 1.40), (0.36, 1.425), (0.315, 1.30), (0.27, 1.19), (0, 1.17)], bark, "body", swell=groove)
    # mép gãy lởm chởm quanh miệng, sau cao trước thấp
    for a, h, w in ((2.75, 0.34, 0.135), (-2.35, 0.25, 0.120), (1.75, 0.22, 0.115), (-1.45, 0.17, 0.11), (0.85, 0.11, 0.10), (-0.65, 0.13, 0.10)):
        x, z = math.sin(a), math.cos(a)
        c.tuft((x * 0.395, 1.33, z * 0.395), (x * 0.44, 1.42 + h, z * 0.44), w, BARK, BARK_HI, "body", (x * 0.02, 0, z * 0.02), 0.03, ((x, 0, z), 0.55), 0.03)

    # vạt vỏ rách dưới gấu
    for a, L, w in ((0.30, 0.17, 0.12), (-0.42, 0.13, 0.11), (1.20, 0.16, 0.12), (-1.35, 0.18, 0.12), (2.5, 0.16, 0.12), (-2.4, 0.14, 0.12)):
        x, z = math.sin(a), math.cos(a)
        c.tuft((x * 0.36, 0.46, z * 0.36), (x * 0.43, 0.42 - L, z * 0.43), w, BARK * 0.9, BARK_HI * 0.85, "body", (x * 0.03, 0, z * 0.03), 0.03, ((x, 0, z), 0.5), 0.03)

    def face(s, L):
        # hốc mắt sâu, mày gỗ đè xuống
        c.ball((s * 0.180, 0.975, 0.385), (0.168, 0.135, 0.085), VOID, "body", 0.02, (0, s * 0.35, s * 0.35), 0.012, cut=True)
        c.limb([(s * 0.00, 1.040, 0.405), (s * 0.18, 1.135, 0.405), (s * 0.400, 1.310, 0.245)], [0.050, 0.060, 0.030], BARK_HI * 0.9, "body", 0.03, kc=0.015)

    mirror(face)
    c.ball((0, 0.655, 0.405), (0.275, 0.108, 0.120), VOID, "body", 0.02, kc=0.012, cut=True)
    c.limb([(0, 0.885, 0.37), (0.012, 0.85, 0.47), (0.035, 0.865, 0.57)], [0.062, 0.050, 0.030], BARK_HI * 0.85, "body", 0.03, c1=WOOD, kc=0.02)  # mũi là mấu cành gãy

    def braid(c, path, r, w, bone, turn, c0, c1, k=0.018, n=3):
        """Bó rễ bện: n sợi quấn quanh đường đi"""
        path = [Vector(p) for p in path]
        for i in range(n):
            pts = []
            for j, p in enumerate(path):
                t = (path[min(j + 1, len(path) - 1)] - path[max(j - 1, 0)]).normalized()
                a = t.cross(Vector((0, 0, 1))).normalized()
                b = t.cross(a)
                o = i / n * TAU + turn * j / (len(path) - 1)
                pts.append(p + (a * math.cos(o) + b * math.sin(o)) * r[j])
            c.limb(pts, w, c0 * (1.12, 0.62, 0.88)[i], bone, k, c1=c1 * (1.0, 0.72, 0.9)[i], kc=0.010)

    c.mesh(620, 0.018, BARK_WASH, edge=0.30, cavity=0.45)

    def limbs(s, L):
        c = Nan()
        c.ball((s * 0.47, 1.10, -0.11), (0.175, 0.165, 0.175), BARK, "arm." + L, 0.04)
        c.limb([(s * 0.48, 1.08, -0.11), (s * 0.67, 0.92, -0.05), (s * 0.775, 0.75, 0.03)], [0.118, 0.092, 0.088], BARK * 0.85, "arm." + L, 0.04)
        braid(c, [(s * 0.765, 0.79, 0.02), (s * 0.81, 0.62, 0.09), (s * 0.815, 0.46, 0.17), (s * 0.80, 0.33, 0.22)], (0.030, 0.085, 0.090, 0.060), [0.070, 0.102, 0.104, 0.070], "fore." + L, s * 1.9, BARK, BARK_HI * 0.9)
        c.tuft((s * 0.84, 0.64, 0.02), (s * 1.00, 0.90, -0.14), 0.070, BARK, BARK_HI, "fore." + L, (s * 0.04, 0, -0.02), 0.02)  # gai khuỷu
        for x, y, z in ((0.965, 0.17, 0.30), (0.875, 0.105, 0.415), (0.735, 0.105, 0.415), (0.625, 0.21, 0.31)):
            c.tuft((s * (0.80 + (x - 0.80) * 0.55), 0.335, 0.235), (s * x, y, z), 0.062, BARK_HI * 0.75, WOOD * 0.9, "fore." + L, (s * (x - 0.8) * 0.35, 0.03, 0.05), 0.012)
        c.mesh(184, 0.018, BARK_WASH, edge=0.30, cavity=0.45)
        c = Nan()
        c.limb([(s * 0.20, 0.52, 0.0), (s * 0.225, 0.28, 0.01), (s * 0.23, 0.12, 0.015)], [0.140, 0.122, 0.135], BARK * 0.8, "leg." + L, 0.03)
        for a, l in ((0.10, 0.32), (1.05, 0.25), (-0.85, 0.25), (2.7, 0.25)):
            x, z = s * math.sin(a), math.cos(a)
            c.limb([(s * 0.215 + x * 0.09, 0.40, z * 0.09), (s * 0.23 + x * 0.135, 0.13, 0.015 + z * 0.135), (s * 0.23 + x * l, 0.040, 0.015 + z * l)], [0.050, 0.070, 0.030], BARK_D * 1.5, "leg." + L, 0.020, c1=BARK_HI * 0.9, kc=0.016)

        c.mesh(124, 0.018, BARK_WASH, edge=0.30, cavity=0.45)

    mirror(limbs)

    for s in (1, -1):
        monster_eye(c, "body", (s * 0.182, 0.955, 0.30), (s * 0.38, 0.16, 1), (0.128, 0.118), GLOW, GLOW_HOT, VOID, s, 0.52, 0.34, (0.22, 0.60), (-s * 0.014, -0.004), lift=0.012, glow=1.0)
    for x, y, L, w in ((-0.200, 0.725, -0.090, 0.042), (-0.070, 0.752, -0.075, 0.038), (0.070, 0.752, -0.100, 0.044), (0.200, 0.725, -0.080, 0.040), (-0.135, 0.575, 0.100, 0.044), (0.005, 0.556, 0.075, 0.038), (0.140, 0.575, 0.092, 0.042)):
        z = 0.375 - x * x * 1.3
        soften(loft("body", [(x, y - L * 0.25, z - 0.02), (x, y + L * 0.4, z + 0.015), (x * 0.98, y + L, z + 0.018)], [w, w * 0.75, 0.003], 4, WOOD, smooth=80, up=(0, 0, 1)), lambda v, n, q: mix(WOOD_D, WOOD, 0.35 + abs(v.y - y) / abs(L)))
    # nét nứt vỏ khắc vài đường trên trán, cằm, sườn
    for az, y, L, w, lean in ((-0.13, 1.30, 0.085, 0.016, 0.02), (0.22, 1.325, 0.070, 0.015, -0.02), (-0.40, 0.50, 0.085, 0.017, -0.02), (0.26, 0.475, 0.075, 0.016, 0.015), (0.83, 0.72, 0.17, 0.020, 0.02), (-0.83, 0.78, 0.15, 0.020, -0.02)):
        c.patch("body", (0, y, 0), [(-lean, L), (w, L * 0.15), (lean, -L), (-w, -L * 0.2)], (math.sin(az), 0, math.cos(az)), BARK_D * 0.6, 0.010)
    # đốm ma quái cháy trong lòng gốc
    g = soften(loft("body", [(0, 1.20, 0), (0, 1.235, 0)], [0.265, 0.250], 10, GLOW, glow=0.9, up=(0, 0, 1)), lambda v, n, q: VOID * 0.7)
    top = len(g["v"])
    g["v"].append(Vector((0, 1.250, 0.02)))
    g["vc"].append(GLOW * 0.55)
    g["vn"].append(Vector((0, 1, 0)))
    g["f"] = [[10 + i, 10 + (i + 1) % 10, top] for i in range(10)]
    g["c"] = [GLOW] * 10

    moss("body", 84, ((-0.27, 1.445, 0.17), (0.13, 0.050, 0.11), (0.2, 0, 0.1)), ((-0.385, 1.40, 0.02), (0.085, 0.080, 0.13)), ((-0.41, 1.30, 0.10), (0.055, 0.090, 0.065)), ((-0.37, 1.45, -0.14), (0.10, 0.050, 0.10)))
    # cành khô còn sót lá
    soften(loft("body", [(0.30, 1.36, -0.30), (0.40, 1.58, -0.33), (0.36, 1.76, -0.34), (0.47, 1.93, -0.32)], [0.062, 0.046, 0.034, 0.014], 5, BARK, smooth=80), lambda v, n, q: mix(BARK_D, BARK_HI, (v.y - 1.35) * 1.5 + n.y * 0.3))
    soften(loft("body", [(0.385, 1.63, -0.33), (0.56, 1.72, -0.28)], [0.030, 0.012], 4, BARK, smooth=80))
    for b, d, L, w in (((0.465, 1.92, -0.32), (0.5, 0.75, 0.25), 0.30, 0.095), ((0.44, 1.87, -0.32), (-0.65, 0.55, 0.45), 0.28, 0.090), ((0.55, 1.715, -0.28), (0.9, 0.25, 0.5), 0.28, 0.090), ((0.37, 1.76, -0.34), (-0.7, 0.2, -0.5), 0.22, 0.075)):
        leaf("body", b, d, L, w, LEAF, LEAF_HI, up=(0, 1, 0) if abs(d[1]) < 0.7 else (0, 0.3, 1))
    # nghiêng thân ra sau cho mặt ngửa lên phía máy quay
    for p in parts:
        bones = p.get("vb") or [p["bone"]] * len(p["v"])
        m, at = Euler((-0.20, 0, 0), "XYZ").to_matrix(), Vector((0, 0.45, 0))
        for i, b in enumerate(bones):
            if b == "body":
                k = min(1, max(0, (p["v"][i].y - 0.45) / 0.2))
                p["v"][i] = p["v"][i].lerp(at + m @ (p["v"][i] - at), k)
                if p.get("vn"):
                    p["vn"][i] = p["vn"][i].lerp(m @ p["vn"][i], k).normalized()

    moss("arm.l", 64, ((0.49, 1.255, -0.12), (0.150, 0.052, 0.150), (0, 0, -0.35)), ((0.590, 1.175, 0.01), (0.075, 0.075, 0.070)), ((0.42, 1.255, -0.20), (0.10, 0.050, 0.09)))
    moss("fore.r", 48, ((-0.895, 0.600, 0.11), (0.070, 0.120, 0.110), (0.4, 0, 0.1)), ((-0.91, 0.475, 0.19), (0.055, 0.070, 0.060)))
    for d, L in (((-0.8, 0.8, 0.5), 0.26), ((-0.2, 1.0, -0.4), 0.22)):
        leaf("arm.r", (-0.50, 1.24, -0.11), d, L, 0.080, LEAF, LEAF_HI, up=(0, 0.3, 1))

    J = [("root", None, (0, 0.48, 0)), ("body", "root", (0, 0.48, 0))]
    for s, L in ((1, "l"), (-1, "r")):
        J += [("arm." + L, "body", (s * 0.44, 1.08, -0.11)), ("fore." + L, "arm." + L, (s * 0.765, 0.76, 0.03)), ("leg." + L, "root", (s * 0.20, 0.48, 0))]

    def walk(t):
        # lê bước: chân trái nhấc nặng, chân phải kéo lết; thân đổ theo, tay đung đưa trễ
        a = t * TAU
        sn, cs = math.sin(a), math.cos(a)
        late = math.sin(a - 0.8)
        thud = max(0, math.sin(a + 0.35)) ** 6
        q = {"root": (0, 0.16 * sn, -0.07 * cs - 0.02, 0.06 * cs, 0, 0), "body": (0.05 + 0.07 * math.cos(2 * a + 0.5) + 0.05 * thud, -0.30 * late, -0.10 * math.cos(a - 0.5)),
             "leg.l": (-0.44 * sn - 0.20 * max(0, cs), 0, 0.05 * cs, 0, 0.17 * max(0, cs), 0), "leg.r": (0.40 * sn, 0.12, 0.04 * cs, 0, 0.045 * max(0, -cs), 0),
             "arm.l": (0.46 * late - 0.15, 0, 0.10 - 0.07 * cs), "arm.r": (-0.46 * late - 0.15, 0, -0.10 - 0.07 * cs), "fore.l": (-0.30 - 0.28 * math.sin(a - 1.5), 0, 0), "fore.r": (-0.30 + 0.28 * math.sin(a - 1.5), 0, 0)}
        return stand(J, q)

    def slam(t):
        # giơ hai tay lên rồi nện xuống trước mặt
        up = track(t, (0, 0), (0.42, 1), (0.56, 0), (1, 0))
        dn = track(t, (0, 0), (0.42, 0), (0.56, 1), (0.64, 0.88), (0.76, 0.96), (1, 0))
        q = {"root": (0, 0, 0, 0, 0, -0.06 * up + 0.10 * dn), "body": (-0.26 * up + 0.48 * dn, 0, 0), "leg.l": (0.12 * up - 0.30 * dn, 0, 0), "leg.r": (0.12 * up + 0.24 * dn, 0, 0)}
        for s, L in ((1, "l"), (-1, "r")):
            q["arm." + L] = (-2.45 * up - 1.15 * dn, -0.35 * s * dn, s * (0.25 * up - 0.10 * dn))
            q["fore." + L] = (-0.55 * up - 0.10 * dn, 0, 0)
        return stand(J, q)

    def die(t):
        # lảo đảo, hai tay gãy rời, thân đổ ngửa
        k, c, w = ease(t, 0.15, 0.72), ease(t, 0.1, 0.75), 0.12 * math.sin(min(1, t / 0.3) * TAU)
        b = math.sin(ease(t, 0.72, 1) * math.pi)
        q = {"root": (0, 0, w * (1 - k)), "body": (-1.42 * k + 0.07 * b, 0.22 * k, w, 0, -0.06 * k, -0.22 * k), "leg.l": (-0.5 * k, 0, 1.15 * k, 0.08 * k, -0.28 * k, 0.12 * k), "leg.r": (-0.3 * k, 0, -1.25 * k, -0.10 * k, -0.30 * k, 0.08 * k)}
        hop = 0.22 * math.sin(c * math.pi)
        q["arm.l"] = (0.15 * c, 0.5 * c, 0.75 * c, 0.26 * c, 0.05 * c, 0.02 * c + hop)
        q["arm.r"] = (0.30 * c, -0.3 * c, -0.55 * c, -0.30 * c, -0.22 * c, -0.02 * c + hop)
        q["fore.l"] = (0.1 * c, 0, 0.5 * c, 0.10 * c, -0.06 * c, 0)
        q["fore.r"] = (0.2 * c, 0, -0.9 * c, -0.10 * c, -0.10 * c, 0)
        return stand(J, q)

    return J, {"walk": (1.2, [walk(i / 14) for i in range(14)]), "attack": (0.8, [slam(i / 10) for i in range(11)]), "death": (0.9, [die(i / 9) for i in range(10)])}, 1.6


# ───────────── Ma Trơi ─────────────


def wisp():
    TEAL, DEEP, PALE, TIP = lin("#1f9aa0"), lin("#0c3f58"), lin("#55d6c2"), lin("#dcfff2")
    MIST = lin("#8ff7e2")
    VOID, HAND = lin("#03131c"), lin("#bff5e4")
    WOOD, IRON, GOLD, GOLD_HI = lin("#8a5a3a"), lin("#2a3042"), lin("#d99a34"), lin("#ffe08a")
    GLOW, GLOW_HOT, FIRE, FIRE_HOT = lin("#22d8e8"), lin("#f2fffb"), lin("#ffb52e"), lin("#fff6c2")

    # ── mũ trùm: chóp nhọn vắt ra sau, miệng mũ khoét sâu ──
    n0 = len(parts)
    h = Nan()
    h.ball((0, 0.02, -0.02), (0.385, 0.395, 0.370), fade(DEEP, TEAL, -0.50, 0.25), "head")
    h.limb([(0, 0.26, -0.10), (0, 0.42, -0.30), (0, 0.46, -0.50)], [0.235, 0.135, 0.070], TEAL, "head", 0.09, c1=mix(TEAL, PALE, 0.5))
    h.limb([(0, 0.46, -0.50), (0, 0.42, -0.64), (0, 0.30, -0.74)], [0.072, 0.052, 0.012], PALE, "tip", 0.02, c1=TIP)
    # vành mũ dày, nhọn ở đỉnh
    n = 14
    rim = []
    for i in range(n + 1):
        a = i / n * TAU
        x, y = math.sin(a), math.cos(a)
        rim.append((x * 0.285, y * 0.300 + 0.02 + (0.075 * max(0, y) ** 6), 0.235 - 0.05 * y - 0.03 * x * x))
    h.limb(rim, [0.052] * (n + 1), PALE, "head", 0.03, kc=0.02)
    h.ball((0, 0.015, 0.30), (0.255, 0.275, 0.235), VOID, "head", 0.030, kc=0.010, cut=True)
    h.mesh(470, 0.017, wash(-0.42, 0.48, 0.72, 1.14, 0.18), edge=0.18, cavity=0.25, mirrored=True)
    for s in (1, -1):
        # mắt sáng xếch, con ngươi khe dọc, một đốm sáng
        org = (s * 0.112, 0.040, 0.0)
        h.patch("head", org, ellipse(0.094, 0.106, 12, cut=(s * 0.55, 0.046)), (s * 0.12, 0.05, 1), GLOW, 0.026, 1.0, dome=0.012, c1=GLOW_HOT)
        h.patch("head", org, ellipse(0.021, 0.056, 8, cut=(s * 0.5, 0.040), dx=-s * 0.012, dy=-0.010), (s * 0.12, 0.05, 1), VOID, 0.048)
        h.patch("head", org, ellipse(0.018, 0.018, 5, dx=-0.034, dy=0.014), (s * 0.12, 0.05, 1), np.ones(3), 0.052, 1.0)
    # miệng cười răng cưa phát sáng mờ trong bóng tối
    xs = [-0.125, -0.085, -0.045, 0.0, 0.045, 0.085, 0.125]
    for i in range(6):
        a, b = xs[i], xs[i + 1]
        y = lambda x: -0.135 + x * x * 2.6
        h.patch("head", (0, 0, 0), [(a, y(a) + 0.016), ((a + b) / 2, y((a + b) / 2) - 0.040), (b, y(b) + 0.016)], (0, 0.02, 1), GLOW * 0.85, 0.016, 1.0)
    AT = (0, 0.93, 0.0)
    move(parts[n0:], (0, 0, 0), (-0.36, 0, 0), AT)

    # ── thân áo choàng: một dải vải liền, đuôi lượn ra sau rồi tan thành khói ──
    c = Nan()
    cloth = fade(DEEP, TEAL, 0.30, 0.78)
    folds = lambda a, y: 1 + 0.055 * np.sin(6 * a + 3 * y) * np.clip((0.72 - y) / 0.15, 0, 1)
    c.lathe([(0, 0.86), (0.13, 0.84), (0.235, 0.76), (0.285, 0.64), (0.300, 0.50), (0.255, 0.38), (0, 0.33)], cloth, "body", swell=folds)
    tail = lambda v: "tail1" if v.z > -0.20 else "tail2" if v.z > -0.43 else "tail3"
    smoke = lambda P, t: DEEP * 1.25 + (TEAL - DEEP * 1.25) * np.clip(t * 2.2, 0, 1)[:, None] + (MIST - TEAL) * np.clip(t * 2.2 - 1.15, 0, 1)[:, None]
    c.limb([(0, 0.46, -0.02), (0, 0.30, -0.14), (0, 0.205, -0.32), (0, 0.185, -0.52), (0, 0.26, -0.70), (0, 0.38, -0.80)], [0.240, 0.200, 0.140, 0.095, 0.050, 0.010], smoke, tail, 0.06)
    for (x, y, z), (x1, y1, z1), w, b in (((0.17, 0.40, 0.06), (0.27, 0.16, 0.00), 0.095, "tail1"), ((0.0, 0.40, 0.14), (0.03, 0.12, 0.08), 0.100, "tail1"), ((-0.17, 0.40, 0.06), (-0.29, 0.19, 0.00), 0.095, "tail1"),
                                          ((0.13, 0.27, -0.22), (0.31, 0.15, -0.46), 0.080, "tail1"), ((-0.13, 0.27, -0.22), (-0.32, 0.17, -0.43), 0.080, "tail1"), ((0.07, 0.20, -0.46), (0.22, 0.17, -0.72), 0.062, "tail2"), ((-0.07, 0.20, -0.46), (-0.20, 0.13, -0.76), 0.062, "tail2")):
        c.tuft((x, y, z), (x1, y1, z1), w, mix(DEEP, TEAL, 0.7), MIST, b, (0, -0.02, 0), 0.03)
    c.mesh(410, 0.017, wash(0.10, 0.90, 0.84, 1.14), edge=0.18, cavity=0.30)
    for s, L in ((1, "l"), (-1, "r")):
        # tay áo loe rộng, bàn tay ma ba ngón
        c = Nan()
        c.limb([(s * 0.15, 0.735, 0.01), (s * 0.315, 0.650, 0.13), (s * 0.395, 0.585, 0.260)], [0.080, 0.088, 0.125], TEAL, "arm." + L, 0.035, c1=PALE)
        c.tuft((s * 0.395, 0.55, 0.20), (s * 0.45, 0.33, 0.10), 0.095, TEAL, PALE, "arm." + L, (0, 0, 0.02), 0.04)
        c.ball((s * 0.425, 0.565, 0.400), (0.095, 0.092, 0.095), VOID * 2, "arm." + L, 0.012, kc=0.01, cut=True)
        c.mesh(130, 0.017, wash(0.35, 0.80, 0.80, 1.12), edge=0.15, cavity=0.2)
        bead("arm." + L, (s * 0.425, 0.565, 0.355), (0.062, 0.056, 0.066), HAND * 0.8, HAND, 6, 4)
        if s < 0:
            for k in (-1, 0, 1):
                f = loft("arm.r", [(-0.425 + k * 0.034, 0.570, 0.385), (-0.440 + k * 0.066, 0.600, 0.450), (-0.450 + k * 0.090, 0.565 + 0.015 * (1 - abs(k)), 0.535)], [0.024, 0.022, 0.003], 4, HAND, smooth=80)
                soften(f, lambda v, n, q: mix(HAND * 0.9, TIP, (v.z - 0.38) * 6))
    # khăn choàng vai răng cưa
    n = 16
    rings = []
    for y, rr, zig in ((0.900, 0.16, 0), (0.785, 0.275, 0), (0.660, 0.365, 1)):
        rings += [Vector((math.sin(i / n * TAU) * rr * (1 + zig * (0.10 if i % 2 else -0.06)), y - zig * (0.075 if i % 2 else -0.025) - 0.03 * max(0, math.cos(i / n * TAU)), math.cos(i / n * TAU) * rr * 0.98)) for i in range(n)]
    cape = add("body", "stone", rings, [[j * n + i, (j + 1) * n + i, (j + 1) * n + (i + 1) % n, j * n + (i + 1) % n] for j in range(2) for i in range(n)], [TEAL] * (2 * n))
    soften(cape, lambda v, n, q: mix(PALE, TEAL * 0.85, (v.y - 0.60) * 5.5) * (0.92 + 0.2 * n.y))

    # ── gậy móc và đèn lồng lửa vàng ──
    wood = lambda v, n, q: WOOD * (0.75 + 0.5 * max(0, n.y * 0.5 + 0.5))
    soften(loft("arm.l", [(0.425, 0.26, 0.30), (0.440, 0.58, 0.355), (0.470, 0.90, 0.365), (0.490, 1.03, 0.415), (0.505, 1.03, 0.525), (0.510, 0.965, 0.565)], [0.022, 0.030, 0.031, 0.034, 0.028, 0.012], 5, WOOD, smooth=80, up=(1, 0, 0)), wood)
    H = Vector((0.510, 0.955, 0.540))
    K = 0.86
    tint = lambda a, b: lambda v, n, q: mix(a, b, 0.45 + 0.55 * n.y)
    at = lambda rows: [(H.x, H.y + y * K, H.z) for y, _ in rows]
    for rows, a, b in (([(0.015, 0.020), (-0.05, 0.034), (-0.085, 0.100), (-0.150, 0.158), (-0.175, 0.150)], GOLD * 0.7, GOLD_HI), ([(-0.375, 0.122), (-0.400, 0.140), (-0.440, 0.105), (-0.490, 0.015)], GOLD * 0.55, GOLD)):
        p = loft("lamp", at(rows), [r * K for _, r in rows], 6, GOLD, smooth=0, up=(0, 0, 1))
        p["tone"] = tint(a, b)
    rows = [(-0.165, 0.112), (-0.270, 0.134), (-0.385, 0.106)]
    f = loft("lamp", at(rows), [r * K for _, r in rows], 6, FIRE, smooth=0, glow=1.0, up=(0, 0, 1))
    f["f"], f["c"] = f["f"][:-2], f["c"][:-2]
    f["tone"] = lambda v, n, q: FIRE_HOT if abs(v.y - H.y + 0.27 * K) < 0.02 else FIRE
    for k in range(6):
        a = (k + 0.5) / 6 * TAU
        loft("lamp", [H + Vector((math.cos(a) * r, y, math.sin(a) * r)) * K for y, r in ((-0.165, 0.122), (-0.270, 0.143), (-0.385, 0.114))], [0.013] * 3, 3, IRON, smooth=0)

    J = [("body", None, (0, 0.60, 0)), ("head", "body", (0, 0.80, -0.02)), ("tip", "head", (0, 1.19, -0.60)), ("tail1", "body", (0, 0.44, -0.03)), ("tail2", "tail1", (0, 0.25, -0.22)), ("tail3", "tail2", (0, 0.19, -0.47)),
         ("arm.l", "body", (0.18, 0.72, 0.02)), ("lamp", "arm.l", tuple(H)), ("arm.r", "body", (-0.18, 0.72, 0.02))]

    def fly(t):
        # lượn hình số tám: nghiêng theo đà, đầu nhìn thẳng đường, đuôi quật trễ dần, đèn đung đưa, tay vờn
        a = t * TAU
        wv = lambda ph, k, f=1: k * math.sin(f * a - ph)
        return {"body": (0.10 + wv(0.9, 0.07, 2), wv(0.2, 0.14), wv(0, -0.15), wv(0, 0.075), 0.075 * math.sin(2 * a + 0.4), 0), "head": (-0.10 + wv(1.6, 0.06, 2), wv(0.5, -0.16), wv(0.4, 0.12)), "tip": (wv(1.9, 0.26, 2), wv(1.2, 0.40), 0),
                "tail1": (wv(1.2, 0.10, 2), wv(0.8, 0.26), 0), "tail2": (wv(1.9, 0.14, 2), wv(1.6, 0.42), 0), "tail3": (wv(2.6, 0.18, 2), wv(2.4, 0.55), 0),
                "arm.l": (wv(0.9, 0.10, 2) - 0.06, wv(0.5, 0.08), 0), "lamp": (wv(2.2, 0.22, 2), 0, wv(0.9, 0.30)), "arm.r": (wv(2.0, 0.26) - 0.12, 0.12, wv(1.0, 0.18) - 0.12)}

    def die(t):
        # xoay tròn chúi xuống, áo xẹp dần, đèn rơi lăn ra
        k, c = ease(t, 0, 0.8), ease(t, 0.4, 1)
        q = {"body": (1.28 * c, TAU * k, 0.35 * math.sin(k * math.pi), 0, 0, -0.2 * c), "head": (0.22 * c, 0, 0.2 * c), "tip": (-0.9 * c, 0.5 * c, 0), "tail1": (-0.55 * c, 0.5 * k - 0.3 * c, 0), "tail2": (-0.45 * c, 0.7 * k - 0.4 * c, 0), "tail3": (0.1 * c, 0.8 * k - 0.4 * c, 0),
             "arm.l": (-0.5 * c, 0.5 * c, 0.7 * k - 0.4 * c), "lamp": (0.2 * c, 0, 0.8 * k - 0.1 * c), "arm.r": (-0.5 * c, 0, -0.9 * k + 0.5 * c)}
        return stand(J, q, 0.12 * (1 - k))

    return J, {"walk": (1.5, [fly(i / 16) for i in range(16)]), "death": (0.8, [die(i / 9) for i in range(10)])}, 1.38


# ───────────── Hươu Sương (trùm) ─────────────


def rune(bone, target, view, org, lines, w, color, dark, up=(0, 1, 0)):
    """Chữ khắc phát sáng trên đá: mỗi nét một dải áp mặt, nằm trong rãnh tối"""
    bvh = tree(target)
    view = Vector(view).normalized()
    right = Vector(up).cross(view).normalized()
    top = view.cross(right)
    for ln in lines:
        for a, b in zip(ln, ln[1:]):
            a, b = Vector(a), Vector(b)
            d = (b - a).normalized()
            n = max(2, round((b - a).length / 0.05))
            for k, lift, col, glow in ((2.1, 0.008, dark, 0.0), (1.0, 0.017, color, 1.0)):
                o = Vector((-d.y, d.x)) * w * k / 2
                v = []
                for i in range(n + 1):
                    q = (a - d * w * k / 2).lerp(b + d * w * k / 2, i / n)
                    for e in (q + o, q - o):
                        h = bvh.ray_cast(Vector(org) + right * e.x + top * e.y + view * 5, -view)[0]
                        if h is not None:
                            v.append(h + view * lift)
                if len(v) == 2 * n + 2:
                    p = add(bone, "stone", v, [[2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2] for i in range(n)], [col] * n)
                    p["glow"] = glow


def stag():
    COAT, COAT_D, BELLY = lin("#a56a45"), lin("#4e2f2c"), lin("#e6bd92")
    MANE_D, MANE, MANE_HI = lin("#6f9bb8"), lin("#c6e2ec"), lin("#ffffff")
    ST, ED, DK = lin("#7d8c99"), lin("#cfe0e2"), lin("#4d5b6b")
    HOOF, NOSE, VOID = lin("#2b2630"), lin("#1c161d"), lin("#1a1420")
    ICE_D, ICE, ICE_HI = lin("#0b6f9c"), lin("#1fd3e6"), lin("#e2fffb")

    # ── thân + chân: một khối liền, ngực nở, hông gọn ──
    c = Nan()
    trunk = lambda v: "hips" if v.z < -0.06 else "chest"
    c.ball((0, 0.99, -0.40), (0.285, 0.290, 0.285), COAT, "hips")
    c.limb([(0, 0.99, -0.32), (0, 0.97, 0.06)], [0.255, 0.275], COAT, trunk, 0.06)
    c.ball((0, 1.03, 0.20), (0.350, 0.390, 0.320), COAT, "chest", 0.07)
    c.limb([(0, 1.205, -0.50), (0, 1.195, -0.10), (0, 1.300, 0.16)], [0.085, 0.090, 0.13], COAT_D, trunk, 0.08, kc=0.10)
    c.ball((0, 0.80, -0.05), (0.200, 0.100, 0.300), BELLY, trunk, 0.06, kc=0.06)

    def legs(s, L):
        sock = lambda P, t: COAT + (COAT_D - COAT) * np.clip((0.60 - P[:, 1:2]) * 3.6, 0, 1)
        c.limb([(s * 0.225, 1.00, 0.23), (s * 0.255, 0.76, 0.255), (s * 0.255, 0.54, 0.245)], [0.175, 0.132, 0.086], sock, "fu." + L, 0.05)
        c.limb([(s * 0.255, 0.54, 0.245), (s * 0.255, 0.33, 0.250), (s * 0.255, 0.16, 0.265)], [0.086, 0.066, 0.078], sock, "fl." + L, 0.03)
        c.ball((s * 0.205, 0.93, -0.385), (0.165, 0.265, 0.220), COAT, "bu." + L, 0.05)
        c.limb([(s * 0.225, 0.78, -0.355), (s * 0.225, 0.59, -0.300)], [0.135, 0.092], sock, "bu." + L, 0.05)
        c.limb([(s * 0.225, 0.59, -0.305), (s * 0.225, 0.42, -0.420), (s * 0.225, 0.16, -0.395)], [0.088, 0.066, 0.078], sock, "bl." + L, 0.03)
        for bone, z in (("fl." + L, 0.262), ("bl." + L, -0.398)):
            x = s * (0.255 if bone[0] == "f" else 0.225)
            for a in (0.0, 1.25, -1.25, 2.6, -2.6):  # lông cổ chân xoè trên móng
                dx, dz = math.sin(a), math.cos(a)
                c.tuft((x + dx * 0.035, 0.235, z + dz * 0.035), (x + dx * 0.145, 0.075, z + dz * 0.160), 0.062, MANE, MANE_HI, bone, (dx * 0.030, 0.015, dz * 0.030), 0.015)
        # lông đùi sau
        c.tuft((s * 0.22, 0.70, -0.46), (s * 0.25, 0.56, -0.62), 0.065, COAT, COAT_D, "bu." + L, (0, -0.02, -0.02), 0.03)

    mirror(legs)
    for x, y, z, w in ((0, 1.42, -0.86, 0.085), (0.09, 1.30, -0.84, 0.070), (-0.09, 1.30, -0.84, 0.070)):
        c.tuft((x * 0.4, 1.13, -0.60), (x, y, z), w, COAT_D if not x else COAT, MANE_HI, "tail", (0, 0.02, -0.06), 0.03)
    c.mesh(1040, 0.020, wash(0.0, 1.40, 0.70, 1.12), edge=0.16, cavity=0.30, mirrored=True)
    for L, s in (("l", 1), ("r", -1)):
        for bone, x, z in (("fl." + L, 0.255, 0.275), ("bl." + L, 0.225, -0.385)):
            for k in (1, -1):  # móng chẻ
                h = loft(bone, [(s * x + k * 0.040, 0.135, z - 0.015), (s * x + k * 0.047, 0.055, z + 0.030), (s * x + k * 0.047, 0.0, z + 0.045)], [(0.046, 0.085), (0.054, 0.120), (0.058, 0.135)], 5, HOOF, smooth=60, up=(0, 0, 1))
                soften(h, lambda v, n, q: HOOF * (1.0 + 2.2 * max(0, n.y * 0.5 + n.z * 0.4)))

    # ── cổ và bờm sương: ít chùm, to, rủ xuống ngực ──
    m = Nan()
    m.limb([(0, 1.10, 0.20), (0, 1.36, 0.36), (0, 1.66, 0.46)], [0.27, 0.225, 0.185], fade(MANE, COAT, 1.46, 1.66), "neck", 0.05)
    for (x, y, z), (x1, y1, z1), w in (((0, 1.50, 0.62), (0, 1.17, 0.80), 0.125), ((0.15, 1.50, 0.58), (0.26, 1.20, 0.73), 0.115), ((0.23, 1.50, 0.44), (0.43, 1.28, 0.50), 0.110),
                                       ((0, 1.26, 0.56), (0, 0.80, 0.68), 0.140), ((0.17, 1.28, 0.52), (0.25, 0.88, 0.64), 0.130), ((0.27, 1.30, 0.38), (0.44, 1.00, 0.52), 0.120),
                                       ((0.22, 1.56, 0.32), (0.40, 1.46, 0.18), 0.105), ((0.25, 1.36, 0.22), (0.46, 1.24, 0.12), 0.105), ((0, 1.72, 0.30), (0, 1.72, 0.02), 0.110), ((0, 1.54, 0.18), (0, 1.48, -0.12), 0.110), ((0.12, 1.64, 0.26), (0.22, 1.64, 0.02), 0.095), ((0.13, 1.42, 0.14), (0.22, 1.36, -0.12), 0.095)):
        for s in (1, -1) if x else (1,):
            m.tuft((s * x, y, z), (s * x1, y1, z1), w, mix(MANE_D, MANE, 0.45), MANE_HI, "neck", (s * 0.03 if x else 0, 0.03, 0.04 if z > 0.3 else 0), 0.022, kc=0.02)
    m.mesh(640, 0.020, wash(0.75, 1.75, 0.80, 1.08), edge=0.25, cavity=0.42, mirrored=True)

    # ── đầu: trán rộng, mõm thuôn, mày sẫm ──
    h = Nan()
    h.ball((0, 1.815, 0.50), (0.262, 0.228, 0.258), COAT, "head")
    h.limb([(0, 1.96, 0.42), (0, 1.90, 0.66), (0, 1.770, 0.92)], [0.12, 0.085, 0.060], COAT_D, "head", 0.06, kc=0.07)
    h.limb([(0, 1.765, 0.66), (0, 1.700, 0.88), (0, 1.680, 1.00)], [0.170, 0.125, 0.108], mix(COAT, BELLY, 0.55), "head", 0.06, kc=0.06, c1=BELLY)
    h.ball((0, 1.590, 0.86), (0.105, 0.045, 0.200), lin("#6e2436"), "head", 0.02, kc=0.01, cut=True)
    for s in (1, -1):
        h.ball((s * 0.150, 1.720, 0.56), (0.130, 0.115, 0.150), BELLY, "head", 0.06, kc=0.05)
        h.limb([(s * 0.035, 1.868, 0.800), (s * 0.155, 1.968, 0.735), (s * 0.315, 2.065, 0.520)], [0.042, 0.060, 0.024], COAT_D * 0.62, "head", 0.018, kc=0.012)
        ear = ((s * 0.10, 0.35, 1), 0.5)
        h.limb([(s * 0.205, 1.900, 0.42), (s * 0.400, 1.985, 0.385), (s * 0.620, 1.955, 0.320)], [0.070, 0.105, 0.010], mix(COAT, COAT_D, 0.5), "head", 0.03, ear, c1=COAT_D)
        h.limb([(s * 0.290, 1.930, 0.475), (s * 0.410, 1.975, 0.455), (s * 0.545, 1.960, 0.395)], [0.035, 0.056, 0.008], lin("#f0b9a0"), "head", 0.012, kc=0.012, cut=True)
        for a, b, w in (((s * 0.205, 1.700, 0.44), (s * 0.400, 1.630, 0.32), 0.085), ((s * 0.180, 1.660, 0.54), (s * 0.315, 1.500, 0.46), 0.080)):
            h.tuft(a, b, w, MANE, MANE_HI, "head", (s * 0.03, 0.01, 0.02), 0.025)
    for x, b, w in ((0, (0, 2.050, 0.800), 0.075), (0.09, (0.130, 2.120, 0.660), 0.070), (-0.09, (-0.130, 2.120, 0.660), 0.070), (0, (0, 2.270, 0.340), 0.085)):
        h.tuft((x, 1.985, 0.50), b, w, MANE, MANE_HI, "head", (0, 0.05, 0), 0.022)
    h.mesh(720, 0.018, wash(1.50, 2.10, 0.80, 1.14), edge=0.18, cavity=0.30, mirrored=True)
    for s in (1, -1):
        monster_eye(h, "head", (s * 0.150, 1.838, 0.50), (s * 0.60, 0.20, 1), (0.108, 0.108), ICE, ICE_HI, VOID, s, 0.52, 0.30, (0.24, 0.58), (-s * 0.016, -0.006), glow=1.0)
    nose = bead("head", (0, 1.735, 1.040), (0.092, 0.062, 0.062), NOSE, NOSE, 9, 5)
    soften(nose, lambda v, n, q: NOSE + np.ones(3) * 0.9 * max(0, n.y * 0.7 + n.z * 0.4 - 0.72))
    j = Nan()
    j.limb([(0, 1.590, 0.60), (0, 1.548, 0.80), (0, 1.560, 0.955)], [0.105, 0.082, 0.052], BELLY * 0.9, "jaw", 0.03, ((0, 1, 0), 0.6))
    j.tuft((0, 1.540, 0.78), (0, 1.300, 0.72), 0.080, MANE, MANE_HI, "jaw", (0, 0, 0.03), 0.02)
    j.mesh(110, 0.017, wash(1.40, 1.62, 0.8, 1.02), mirrored=True)

    # ── gạc pha lê: mặt phẳng lớn, gốc xanh sâu, ngọn trắng sáng ──
    lit = Vector((-0.35, 0.65, 0.65)).normalized()

    def beam(path, radii, sides, s, seed):
        rng = random.Random(seed)
        p = loft("head", [(s * x, y, z) for x, y, z in path], radii, sides, ICE, smooth=0, glow=0.65, up=(0, 0, 1))
        f = []  # mỗi mặt một sắc, trong mặt vẫn chuyển dần từ gốc ra ngọn
        for i in range(len(p["f"])):
            f.append(np.array([rng.uniform(0.80, 1.12)] * 3))
        p["c"] = f
        a, b = Vector((s * path[0][0], *path[0][1:])), Vector((s * path[-1][0], *path[-1][1:]))
        L = (b - a).length
        h0 = min(1, max(0, (path[0][1] - 2.0) / 0.9))

        def tone(v, n, q):
            k = min(1, (v - a).length / L)
            g = max(0, n.dot(lit))
            c = mix(ICE_D, ICE, 0.10 + h0 * 0.6 + k * 0.9 + g * 0.25)
            return mix(c, ICE_HI, max(0, k - 0.45) * 1.1 + g * g * 0.55) * q[0]

        p["tone"] = tone

    def antler(s, _):
        beam([(0.115, 1.98, 0.44), (0.270, 2.150, 0.380), (0.480, 2.270, 0.300), (0.660, 2.440, 0.250), (0.700, 2.640, 0.250), (0.600, 2.820, 0.310)], [0.075, 0.084, 0.092, 0.080, 0.062, 0.004], 6, s, 5)
        for i, (path, rr) in enumerate((([(0.225, 2.100, 0.40), (0.270, 2.190, 0.600), (0.250, 2.400, 0.760)], (0.052, 0.058)), ([(0.430, 2.240, 0.32), (0.430, 2.420, 0.370), (0.360, 2.660, 0.450)], (0.056, 0.062)),
                                        ([(0.580, 2.340, 0.27), (0.780, 2.390, 0.300), (0.990, 2.560, 0.380)], (0.056, 0.060)), ([(0.680, 2.540, 0.25), (0.850, 2.620, 0.200), (0.940, 2.810, 0.200)], (0.048, 0.052)),
                                        ([(0.560, 2.330, 0.27), (0.560, 2.420, 0.080), (0.500, 2.600, -0.040)], (0.050, 0.052)))):
            beam(path, [*rr, 0.004], 5, s, 10 + i)

    mirror(antler)
    crown = loft("head", [(0, 1.935, 0.715), (0, 1.975, 0.740), (0, 2.045, 0.735), (0, 2.130, 0.700)], [0.006, 0.050, 0.044, 0.004], 4, ICE, smooth=0, glow=0.8, up=(0, 0, 1))  # ngọc giữa trán
    crown["tone"] = lambda v, n, q: mix(ICE, ICE_HI, n.dot(lit) * 0.9 + 0.1)

    # ── giáp đá khắc chữ, phủ rêu ──
    tint = wash(0.3, 1.6, 0.72, 1.12, 0.16)
    ray = lambda v, n, q: tint(np.array(v)[None], np.array(n)[None], np.array(q)[None])[0]

    def slab(bone, at, r, n, seed, base=ST, bevel=0.020, **kw):
        kw.setdefault("jitter", 0.3)
        p = rock(bone, at, r, n, seed, bevel, base=base, edge=mix(base, ED, 0.65), vary=0.10, **kw)
        p["tone"] = ray
        return chisel(p) if bevel else p

    G1 = [[(-0.090, 0.050), (0.0, 0.120), (0.090, 0.050)], [(0.0, 0.085), (0.0, -0.130)], [(-0.075, -0.075), (0.0, -0.020), (0.075, -0.075)]]
    G2 = [[(-0.065, 0.090), (0.055, 0.045), (-0.050, -0.015), (0.060, -0.080)]]

    def armour(s, L):
        for sh in (slab("chest", (s * 0.385, 1.130, 0.185), (0.165, 0.280, 0.270), 12, 21 + s, rot=(0, 0, s * 0.28), bevel=0.022),):
            rune("chest", sh, (s, 0.30, 0.30), (s * 0.40, 1.075, 0.20), [[(x * s, y) for x, y in ln] for ln in G1], 0.034, mix(ICE, ICE_HI, 0.3), DK * 0.35)
        for y, z, q, sd in ((1.400, 0.060, 0.190, 41), (1.370, 0.260, 0.150, 43)):
            slab("chest", (s * 0.395, y, z), (0.080, q, 0.090), 9, sd, DK if sd == 41 else ST, 0.0, rot=(-0.35, 0, -s * 0.40))
        hip = slab("hips", (s * 0.285, 1.080, -0.400), (0.120, 0.200, 0.225), 11, 31 + s, rot=(0, 0, s * 0.42), bevel=0.018)
        rune("hips", hip, (s, 0.45, 0), (s * 0.29, 1.080, -0.400), [[(x * s, y) for x, y in ln] for ln in G2], 0.032, mix(ICE, ICE_HI, 0.3), DK * 0.35)
        slab("fl." + L, (s * 0.258, 0.500, 0.300), (0.112, 0.130, 0.098), 9, 51 + s, bevel=0.014)
        moss("chest", 60, ((s * 0.400, 1.395, 0.180), (0.140, 0.075, 0.180), (0, 0, -s * 0.4)), ((s * 0.490, 1.335, 0.235), (0.065, 0.085, 0.085)), ((s * 0.300, 1.420, 0.090), (0.09, 0.05, 0.09)))

    mirror(armour)
    moss("hips", 84, ((0.06, 1.290, -0.36), (0.150, 0.050, 0.170)), ((-0.10, 1.285, -0.24), (0.130, 0.050, 0.130)), ((0.205, 1.235, -0.33), (0.07, 0.06, 0.09)), ((-0.14, 1.265, -0.46), (0.10, 0.05, 0.09)))
    for d, q in (((0.5, 0.9, 0.2), 0.20), ((-0.6, 0.8, -0.1), 0.18)):
        leaf("hips", (-0.02, 1.320, -0.30), d, q, 0.060, lin("#3f9430"), lin("#c6ec4e"), up=(0, 0.3, 1))

    J = [("root", None, (0, 0.92, 0)), ("hips", "root", (0, 0.95, -0.08)), ("chest", "root", (0, 0.95, -0.04)), ("neck", "chest", (0, 1.16, 0.22)), ("head", "neck", (0, 1.64, 0.42)), ("jaw", "head", (0, 1.63, 0.62)), ("tail", "hips", (0, 1.13, -0.60))]
    for s, L in ((1, "l"), (-1, "r")):
        J += [("fu." + L, "chest", (s * 0.24, 0.96, 0.24)), ("fl." + L, "fu." + L, (s * 0.255, 0.54, 0.245)), ("bu." + L, "hips", (s * 0.21, 0.94, -0.37)), ("bl." + L, "bu." + L, (s * 0.225, 0.59, -0.305))]

    def walk(t):
        # bước bốn nhịp oai vệ: gối trước nhấc cao rồi đặt chậm, vai lên xuống, đầu ngẩng giữ thăng bằng cặp gạc
        a = t * TAU
        q = {"root": (0.025 * math.sin(2 * a), 0, 0.045 * math.sin(a), 0.03 * math.sin(a), 0, 0), "hips": (0, 0.08 * math.sin(a), 0.05 * math.sin(a + 1)), "chest": (0.03 * math.sin(2 * a + 1), -0.07 * math.sin(a), 0.02 * math.sin(a)), "neck": (-0.08 + 0.08 * math.sin(2 * a + 0.4), 0.05 * math.sin(a), -0.03 * math.sin(a)),
             "head": (0.02 - 0.07 * math.sin(2 * a - 0.2), 0.05 * math.sin(a - 0.5), -0.03 * math.sin(a)), "jaw": (0.06 + 0.03 * math.sin(a), 0, 0), "tail": (0.15 + 0.16 * math.sin(2 * a), 0.30 * math.sin(a), 0)}
        for L, ph, front in (("l", 0.0, 1), ("r", math.pi, 1), ("l", -math.pi / 2, 0), ("r", math.pi / 2, 0)):
            p = a + ph
            lift = max(0, math.cos(p))
            if front:
                q["fu." + L] = (-0.29 * math.sin(p) - 0.46 * lift**1.5, 0, 0)
                q["fl." + L] = (1.45 * lift**1.2, 0, 0)
            else:
                q["bu." + L] = (-0.27 * math.sin(p) - 0.16 * lift, 0, 0)
                q["bl." + L] = (0.70 * lift, 0, 0)
        return stand(J, q)

    def gore(t):
        # chồm lên khoe gạc, rồi bổ cả cặp gạc xuống
        up = track(t, (0, 0), (0.42, 1), (0.58, 0), (1, 0))
        dn = track(t, (0, 0), (0.42, 0), (0.58, 1), (0.66, 0.86), (0.76, 0.95), (1, 0))
        q = {"root": (-0.46 * up + 0.12 * dn, 0, 0, 0, 0, -0.08 * up + 0.22 * dn), "neck": (-0.22 * up + 0.66 * dn, 0, 0), "head": (-0.12 * up + 0.46 * dn, 0, 0), "jaw": (0.40 * up + 0.1 * dn, 0, 0), "tail": (0.5 * up, 0, 0),
             "fu.l": (-0.85 * up - 0.42 * dn, 0, 0), "fl.l": (1.35 * up + 0.18 * dn, 0, 0), "fu.r": (-0.50 * up - 0.16 * dn, 0, 0), "fl.r": (1.05 * up + 0.10 * dn, 0, 0)}
        for L in "lr":
            q["bu." + L] = (0.40 * up + 0.10 * dn, 0, 0)
            q["bl." + L] = (0.10 * up - 0.05 * dn, 0, 0)
        return stand(J, q)

    def roar(t):
        # ngẩng đầu, gạc ngả ra sau, rống rung đầu
        k = track(t, (0, 0), (0.18, -0.35), (0.40, 1), (0.78, 1), (1, 0))
        sh = math.sin(t * 46) * 0.035 * ease(t, 0.35, 0.45) * (1 - ease(t, 0.72, 0.82))
        hi, lo = max(0, k), max(0, -k)
        q = {"root": (-0.10 * hi + 0.06 * lo, 0, 0, 0, 0, -0.03 * hi), "chest": (-0.05 * hi, 0, 0), "neck": (-0.28 * hi + 0.5 * lo, sh, 0), "head": (-0.48 * hi + 0.35 * lo, sh * 1.6, sh), "jaw": (0.66 * hi, 0, 0), "tail": (0.6 * hi, 0, 0),
             "fu.l": (-0.14 * hi, 0, 0.05 * hi), "fu.r": (0.16 * hi, 0, -0.05 * hi), "bu.l": (0.16 * hi, 0, 0), "bu.r": (0.04 * hi, 0, 0)}
        return stand(J, q)

    def die(t):
        # khuỵu hai gối trước, rồi đổ nghiêng
        k = ease(t, 0, 0.38)
        r = ease(t, 0.36, 0.85)
        b = 0.05 * math.sin(ease(t, 0.85, 1) * math.pi)
        f = k * (1 - r)
        q = {"root": (0.40 * f, 0.15 * r, 1.42 * r - b, 0, 0, 0.05 * k), "neck": (0.30 * k - 0.20 * r, 0.35 * r, 0.22 * r), "head": (0.10 * f - 0.10 * r, 0.85 * r, 0.10 * r + b), "jaw": (0.35 * r, 0, 0), "tail": (-0.4 * r, 0, 0)}
        for L, d in (("l", 0.15), ("r", -0.15)):
            q["fu." + L] = (-0.95 * f + (-0.55 + d) * r, 0, 0)
            q["fl." + L] = (2.0 * f + (0.9 + d) * r, 0, 0)
            q["bu." + L] = (-0.15 * f + (0.35 + d) * r, 0, 0)
            q["bl." + L] = (0.25 * f + 0.30 * r, 0, 0)
        return stand(J, q)

    return J, {"walk": (1.3, [walk(i / 16) for i in range(16)]), "attack": (0.9, [gore(i / 11) for i in range(12)]), "roar": (1.6, [roar(i / 11) for i in range(12)]), "death": (1.3, [die(i / 10) for i in range(11)])}, 1.98


# ───────────── dựng, kiểm tra, chụp ─────────────


def check(geo, clips):
    """In điểm thấp nhất của từng động tác, kể cả giữa hai tư thế"""
    n = [j[0] for j in geo["joints"]]
    six = lambda q, k: (*q.get(k, ()), *(0,) * (6 - len(q.get(k, ()))))
    for c, (_, keys) in clips.items():
        lo = []
        for i, a in enumerate(keys):
            b = keys[(i + 1) % len(keys)] if c == "walk" else keys[min(i + 1, len(keys) - 1)]
            for f in (0, 0.5):
                ys = [q.y for q in posed(geo, {k: [x + (y - x) * f for x, y in zip(six(a, k), six(b, k))] for k in n})]
                lo.append(min(ys))
        print(f"  {c}: thấp nhất {min(lo):.3f} … {max(lo):.3f}, tư thế cuối cao {max(ys):.2f}")


for name, make in (("nam-doc", mushroom), ("cay-ma", stump), ("ma-troi", wisp), ("huou-suong", stag)):
    if ONLY and ONLY != name:
        continue
    parts.clear()
    joints, clips, height = make()
    geo = save(os.path.join(OUT, name + ".glb"), name, parts, joints, clips, dict(height=height), occlude=[p for p in parts if p.get("shade", True)], reach=0.35, floor=0.5)
    check(geo, clips)
    if SHOTS:
        c, s = (0, height * 0.5, 0), os.path.join(SHOTS, name)
        shoot(s + "-a", [(geo, clips["walk"][1][0])], [("truoc", 0, 0.1), ("cheo", 0.7, 0.35), ("ben", 1.57, 0.1), ("sau", 2.6, 0.7), ("game", 0.4, 0.85)], 420, height * 1.9, c)
        for tag, (_, keys) in clips.items():
            shoot(f"{s}-{tag}", [(geo, k) for k in keys], [("g", 0.9, 0.4)], 260, height * 2.1, c)
