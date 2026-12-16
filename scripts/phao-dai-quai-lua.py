"""
Dựng quái bản đồ dung nham và trùm đồng cỏ của game Pháo Đài Pha Lê bằng Blender chạy nền (docs/ai-reviews/phao-dai/PLAN-do-hoa-moi.md):
quy-lua "Quỷ Lửa", bo-giap "Bọ Giáp Dung Nham", qua-lua "Quạ Lửa", heo-chua "Heo Rừng Chúa". Thiết kế riêng của dự án.

  blender -b --python-use-system-env --python scripts/phao-dai-quai-lua.py -- public/games/phao-dai/chars [thư-mục-ảnh] [quy-lua|bo-giap|qua-lua|heo-chua]

Da, lông nặn bằng Clay thành khối liền, màu chuyển theo đỉnh; đá đục cạnh có chủ ý. Mỗi đỉnh dính cứng vào một khớp; động tác ghi trong extras.clips (xem scripts/phao-dai-quai.py).
Trong các tư thế có `stick`, dy của khớp gốc là độ cao của điểm thấp nhất so với mặt đất (bàn chân không bao giờ lún).
"""
import math
import os
import sys

import bmesh
import numpy as np
from mathutils import Euler, Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from phao_dai_blender import Clay, add, ball, chisel, closed, ellipse, lin, loft, mirror, mix, paint, parts, rock, save, shoot, soften, tuft, wash  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1 :]
OUT = ARGS[0]
SHOTS = (ARGS[1] or None) if len(ARGS) > 1 else None
ONLY = ARGS[2] if len(ARGS) > 2 else None
TAU = math.tau
SUN = Vector((-0.45, 0.7, 0.55)).normalized()

FIRE, FIRE_MID, FIRE_HOT = lin("#ff4a0a"), lin("#ff8c14"), lin("#ffe45c")


# ───────── đồ nghề riêng ─────────


def monster_eye(clay, bone, org, view, r, iris, hot, rim, s=1, slant=0.45, lid=0.35, pupil=(0.30, 0.72), look=(0, 0), lift=0.006, glow=0.75, n=12):
    """Mắt to có mí xếch, viền đậm, tròng chuyển sắc, con ngươi đứng, hai đốm sáng (cùng kiểu với scripts/phao-dai-quai.py)"""
    cut = (s * slant, r[1] * lid)
    dark = rim * 0.35
    clay.patch(bone, org, ellipse(r[0] * 1.24, r[1] * 1.22, n, cut=(cut[0], cut[1] + r[1] * 0.20)), view, dark, lift)
    clay.patch(bone, org, ellipse(r[0], r[1], n, cut=cut), view, iris, lift * 2.0, glow, dome=r[0] * 0.12, c1=hot)
    clay.patch(bone, org, ellipse(r[0] * pupil[0], r[1] * pupil[1], 8, cut=(cut[0], cut[1] * 0.9), dx=look[0], dy=look[1]), view, dark * 0.5, lift * 3.2 + r[0] * 0.12)
    white = np.ones(3)
    clay.patch(bone, org, ellipse(r[0] * 0.22, r[1] * 0.22, 6, dx=-r[0] * 0.30 + look[0], dy=min(r[1] * 0.30, cut[1] * 0.6)), view, white, lift * 4.2 + r[0] * 0.12, 1.0)
    clay.patch(bone, org, ellipse(r[0] * 0.11, r[1] * 0.11, 5, dx=r[0] * 0.28 + look[0], dy=-r[1] * 0.32), view, white, lift * 4.2 + r[0] * 0.10, 1.0)


def strip(clay, bone, org, view, lo, hi, color, lift=0.006, glow=0.0, c1=None, up=(0, 1, 0)):
    """Dải ôm sát khối đất nặn giữa hai đường lo, hi cùng số điểm (miệng, răng, vết nứt): hình lưỡi liềm mà patch() không làm được"""
    view = Vector(view).normalized()
    right = Vector(up).cross(view).normalized()
    top, org = view.cross(right), Vector(org)
    v, vn = [], []
    for line in (lo, hi):
        for a, b in line:
            h = clay.hit(org + right * a + top * b + view * 1.2, -view)
            if h is None:
                return None
            n = (h[1] + view * 0.35).normalized()
            v.append(h[0] + n * lift)
            vn.append(n)
    m = len(lo)
    f = [[i, i + 1, m + i + 1, m + i] for i in range(m - 1)]
    a, b, c = (v[i] for i in f[len(f) // 2][:3])
    if (b - a).cross(c - a).dot(view) < 0:
        f = [q[::-1] for q in f]
    p = add(bone, "stone", v, f, [color] * len(f))
    p.update(glow=glow, vn=vn, vc=[np.array(color)] * m + [np.array(color if c1 is None else c1)] * m)
    return p


def open_ends(p):
    """Bỏ hai nắp của ống loft(): gốc cắm trong thân, ngọn nhỏ như đầu kim nên không nhìn thấy"""
    p["f"], p["c"] = p["f"][:-2], p["c"][:-2]
    return p


def fang(bone, pts, r, c0, c1=None, sides=5, glow=0.0):
    """Nanh, vuốt, gai nhẵn: ống thon dần về ngọn"""
    n = len(pts) - 1
    p = loft(bone, pts, [r * (1 - 0.35 * i / n) if i < n else 0.002 for i in range(n + 1)], sides, c0, smooth=80, glow=glow, up=(0, 0, 1))
    open_ends(p)
    a, b = Vector(pts[0]), Vector(pts[-1])
    c1 = c0 if c1 is None else c1
    return soften(p, lambda v, m, q: mix(c0, c1, (v - a).length / (b - a).length) * (0.86 + 0.22 * max(0, m.y)))


def fire(tris, flames, bone, hot=FIRE_HOT, mid=FIRE_MID, end=FIRE, voxel=0.02, k=0.035, glow=1.0, core=()):
    """Lửa tự sáng liền một khối: flames = [(gốc, ngọn, độ rộng, cong)…]; gốc vàng, ngọn đỏ cam, mép uốn mềm. bone: tên khớp hoặc hàm(điểm)"""
    c = Clay()
    for at, r in core:
        c.ball(at, r, np.zeros(3), bone, k)
    for a, b, w, bend in flames:
        # màu tạm = độ xa gốc lửa, đổi ra màu thật lúc tô; thân uốn chữ S: bụng phình một bên, ngọn vắt sang bên kia
        a, b, bend = Vector(a), Vector(b), Vector(bend)
        m, e = a.lerp(b, 0.42) + bend, a.lerp(b, 0.74) - bend * 0.25
        c.limb([a, m, e, b], [w, w * 0.84, w * 0.40, 0.005], lambda P, t: np.repeat(t[:, None], 3, 1), bone, k)
        c.tips.append((b, (b - e).normalized(), w))

    def tone(V, N, col):
        t = np.clip(col[:, :1] * 1.15 - 0.10 * N[:, 2:3] - 0.06, 0, 1)
        a, b = np.clip(t * 2.1, 0, 1), np.clip(t * 2.1 - 1.05, 0, 1)
        return hot + (mid - hot) * a + (end - mid) * b

    p = c.mesh(tris, voxel, tone)
    p["glow"] = glow
    return p


def crust(bone, center, radii, seeds, gap, rise, base, edge, keep):
    """Vỏ nứt: ô Voronoi quanh các hướng `seeds` trên khối bầu dục, mỗi ô một phiến đá vát cạnh hai nấc nhô lên, khe giữa các phiến lộ lớp dung nham bên dưới"""
    bm = bmesh.new()
    for d in seeds:
        bm.verts.new(Vector(d).normalized())
    bmesh.ops.convex_hull(bm, input=bm.verts)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.normal_update()
    C, R = Vector(center), Vector(radii)
    at = lambda d, h: C + Vector((d.x * R.x, d.y * R.y, d.z * R.z)) + Vector((d.x / R.x, d.y / R.y, d.z / R.z)).normalized() * h
    out = []
    for q in bm.verts:
        d = q.co.normalized()
        if not keep(d):
            continue
        # đỉnh ô = tâm đường tròn ngoại tiếp của các tam giác quanh điểm gốc
        ring = [x.normal.normalized() for x in q.link_faces]
        a = d.orthogonal().normalized()
        b = d.cross(a)
        ring.sort(key=lambda x: math.atan2(x.dot(b), x.dot(a)))
        ring = [x for i, x in enumerate(ring) if (x - ring[i - 1]).length > 0.07]
        m = len(ring)
        mid = sum(ring, Vector()).normalized()
        inset = lambda x, g: (x + (mid - x).normalized() * min(g, (mid - x).length * 0.6)).normalized()
        v = [at(inset(x, gap), -0.02) for x in ring] + [at(inset(x, gap + 0.035), rise) for x in ring] + [at(inset(x, gap + 0.11), rise + 0.035) for x in ring] + [at(mid, rise + 0.055)]
        f, c = [], []
        for i in range(m):
            j = (i + 1) % m
            f += [[i, j, m + j, m + i], [m + i, m + j, 2 * m + j, 2 * m + i], [2 * m + i, 2 * m + j, 3 * m]]
            c += [base * 0.55, edge, base]
        out.append(closed(add(bone, "stone", v, f, c)))
    bm.free()
    return out


def mats(J, q):
    """Ma trận từng khớp ở tư thế q"""
    ms = {}
    for n, up, at in J:
        r = (*q.get(n, ()), *(0,) * (6 - len(q.get(n, ()))))
        at = Vector(at)
        m = Matrix.Translation(at + Vector(r[3:])) @ Euler(r[:3], "XYZ").to_matrix().to_4x4() @ Matrix.Translation(-at)
        ms[n] = m if up is None else ms[up] @ m
    return ms


SOFT = set()  # các khớp mềm của con đang dựng


def soft(n0, bones=()):
    """Phần nhô ra (sừng, ngà, bờm, đuôi): lúc nằm chết được cắm xuống đất, không đội cả thân lên"""
    SOFT.update(bones)
    for p in parts[n0:]:
        p["soft"] = True


def low(J, q, hard=False):
    ms = mats(J, q)
    best = 9.0
    for p in parts:
        if hard and p.get("soft"):
            continue
        for v, b in zip(p["v"], p.get("vb") or [p["bone"]] * len(p["v"])):
            if not (hard and b in SOFT):
                best = min(best, (ms[b] @ v).y)
    return best


def stick(J, keys, hard=False):
    """Đặt cả con chạm đất: dy của khớp gốc trong tư thế = khoảng hở so với đất"""
    root = J[0][0]
    for q in keys:
        r = [*q.get(root, ()), *(0,) * (6 - len(q.get(root, ())))]
        gap = r[4]
        r[4] = 0
        q[root] = tuple(r)
        r[4] = gap - low(J, q, hard)
        q[root] = tuple(r)
    return keys


def ease(a, b, t):
    k = min(1, max(0, (t - a) / (b - a)))
    return k * k * (3 - 2 * k)


def track(t, *pts):
    """Giá trị nội suy mượt qua các mốc (thời điểm, giá trị)"""
    if t <= pts[0][0]:
        return pts[0][1]
    for (a, x), (b, y) in zip(pts, pts[1:]):
        if t <= b:
            return x + (y - x) * ease(a, b, t)
    return pts[-1][1]


# ───────────── Quỷ Lửa ─────────────


def imp():
    SKIN, HI, DK = lin("#ff7232"), lin("#ffb654"), lin("#d42a48")
    BELLY, HORN, HORN_HI = lin("#ffdc8a"), lin("#74283a"), lin("#ffe6b4")
    MOUTH, TEETH = lin("#3a0714"), lin("#fff8e6")
    mitt = lambda y0, k: (lambda P, t: SKIN + (DK - SKIN) * np.clip((y0 - P[:, 1:2]) * k, 0, 1))

    # ── thân + tay chân: một khối liền, bụng phệ ──
    c = Clay()
    c.ball((0, 0.51, 0.015), (0.185, 0.185, 0.165), SKIN, lambda v: "chest" if v.y > 0.47 else "root")
    c.ball((0, 0.655, -0.005), (0.165, 0.125, 0.125), SKIN, "chest", 0.05)
    c.ball((0, 0.50, 0.085), (0.135, 0.165, 0.115), BELLY, lambda v: "chest" if v.y > 0.47 else "root", 0.03, kc=0.04)

    def limbs(s, L):
        c.limb([(s * 0.13, 0.675, 0), (s * 0.235, 0.64, 0.0), (s * 0.325, 0.53, 0.0)], [0.066, 0.064, 0.052], SKIN, "arm." + L, 0.035)
        c.limb([(s * 0.325, 0.53, 0.0), (s * 0.372, 0.43, 0.05), (s * 0.385, 0.34, 0.11)], [0.052, 0.058, 0.060], mitt(0.52, 5.5), "fore." + L, 0.03)
        c.ball((s * 0.385, 0.305, 0.135), (0.098, 0.088, 0.088), DK, "fore." + L, 0.03)
        c.limb([(s * 0.095, 0.42, 0.0), (s * 0.135, 0.33, 0.03), (s * 0.13, 0.22, 0.03)], [0.095, 0.088, 0.060], SKIN, "leg." + L, 0.04)
        c.limb([(s * 0.13, 0.22, 0.03), (s * 0.128, 0.13, -0.01), (s * 0.13, 0.07, 0.0)], [0.058, 0.050, 0.056], mitt(0.24, 7), "shin." + L, 0.025)
        c.ball((s * 0.135, 0.052, 0.045), (0.082, 0.054, 0.112), DK, "shin." + L, 0.03)

    mirror(limbs)
    c.limb([(0, 0.42, -0.11), (0, 0.36, -0.23), (0, 0.38, -0.34)], [0.060, 0.042, 0.034], SKIN, "tail", 0.04)
    c.limb([(0, 0.38, -0.34), (0, 0.48, -0.44), (0, 0.64, -0.47)], [0.034, 0.032, 0.030], SKIN, "tail2", 0.02)
    c.mesh(540, 0.017, wash(0.0, 0.78, 0.84, 1.12), edge=0.18, cavity=0.30, mirrored=True)

    # ── đầu to, gò má cao, cằm nhọn ──
    h = Clay()
    h.ball((0, 1.07, 0.015), (0.345, 0.275, 0.295), SKIN, "head")
    h.ball((0, 0.885, 0.075), (0.225, 0.135, 0.205), mix(SKIN, HI, 0.45), "head", 0.09)
    h.ball((0, 1.22, -0.02), (0.22, 0.12, 0.21), mix(SKIN, DK, 0.30), "head", 0.07, kc=0.12)
    h.ball((0, 0.985, 0.315), (0.042, 0.034, 0.055), HI, "head", 0.025)
    for s in (1, -1):
        h.ball((s * 0.205, 0.935, 0.165), (0.115, 0.085, 0.105), mix(SKIN, HI, 0.75), "head", 0.05, kc=0.06)
        # mày rậm chúi vào giữa, đuôi vểnh
        h.limb([(s * 0.040, 1.095, 0.318), (s * 0.150, 1.155, 0.305), (s * 0.290, 1.262, 0.170)], [0.036, 0.050, 0.016], DK * 0.85, "head", 0.018, kc=0.012)
        # tai nhọn dài, lòng tai sẫm
        h.limb([(s * 0.29, 1.03, -0.02), (s * 0.44, 1.09, -0.05), (s * 0.63, 1.215, -0.13)], [0.088, 0.078, 0.008], SKIN, "head", 0.035, ((s * 0.35, 0, 1), 0.50), c1=DK)
        h.limb([(s * 0.37, 1.055, 0.030), (s * 0.45, 1.095, 0.012), (s * 0.55, 1.158, -0.045)], [0.038, 0.034, 0.006], DK * 0.9, "head", 0.010, kc=0.012, cut=True)
    h.mesh(450, 0.016, wash(0.76, 1.30, 0.78, 1.12), edge=0.16, cavity=0.30, mirrored=True)

    # miệng cười nhếch một bên, răng nhọn khít hàm
    Y = 0.885
    us = [-0.225, -0.15, -0.07, 0.01, 0.09, 0.17, 0.245]
    hi = [0.060, 0.018, -0.004, -0.010, 0.004, 0.036, 0.092]
    lo = [0.045, -0.045, -0.088, -0.098, -0.080, -0.028, 0.076]
    W = dict(org=(0, Y, 0), view=(0, 0.02, 1))
    strip(h, "head", lo=list(zip(us, lo)), hi=list(zip(us, hi)), color=MOUTH, lift=0.010, **W)
    at = lambda line, u: np.interp(u, us, line)
    for i in range(6):
        u0, u1 = -0.185 + i * 0.066, -0.185 + (i + 1) * 0.066 - 0.008
        m = (u0 + u1) / 2
        deep = 0.82 if i in (0, 5) else 0.62
        strip(h, "head", lo=[(m - 0.008, at(hi, m) + (at(lo, m) - at(hi, m)) * deep), (m + 0.008, at(hi, m) + (at(lo, m) - at(hi, m)) * deep)], hi=[(u0, at(hi, u0) - 0.004), (u1, at(hi, u1) - 0.004)], color=TEETH, lift=0.020, glow=0.35, **W)
    for i in range(5):
        u0, u1 = -0.148 + i * 0.066, -0.148 + (i + 1) * 0.066 - 0.018
        m = (u0 + u1) / 2
        strip(h, "head", hi=[(m - 0.006, at(lo, m) + (at(hi, m) - at(lo, m)) * 0.50), (m + 0.006, at(lo, m) + (at(hi, m) - at(lo, m)) * 0.50)], lo=[(u0, at(lo, u0) + 0.006), (u1, at(lo, u1) + 0.006)], color=TEETH * 0.88, lift=0.018, glow=0.2, **W)

    def face(s, L):
        monster_eye(h, "head", (s * 0.148, 1.050, 0.2), (s * 0.40, 0.10, 1), (0.092, 0.082), lin("#ffc21c"), lin("#fffbb8"), DK * 0.7, s, 0.50, 0.30, (0.26, 0.66), (-s * 0.012, -0.004), glow=0.95)
        n0 = len(parts)
        # sừng cong khoằm, ngọn sáng
        horn = loft("head", [(s * 0.165, 1.20, 0.085), (s * 0.275, 1.315, 0.115), (s * 0.375, 1.44, 0.115), (s * 0.385, 1.575, 0.095), (s * 0.315, 1.69, 0.085)], [0.092, 0.086, 0.066, 0.042, 0.004], 7, HORN, smooth=80, up=(0, 0, 1))
        soften(open_ends(horn), lambda v, n, q: mix(HORN, HORN_HI, (v.y - 1.34) * 3.4) * (0.82 + 0.34 * max(0, n.dot(SUN))))
        soft(n0)
        for k in (-1, 0, 1):
            fang("fore." + L, [(s * 0.385 + k * 0.058, 0.265, 0.185), (s * 0.385 + k * 0.074, 0.20, 0.235), (s * 0.385 + k * 0.080, 0.135, 0.245)], 0.032, HORN_HI, TEETH, 4)
        for k in (-1, 1):
            fang("shin." + L, [(s * 0.137 + k * 0.040, 0.038, 0.125), (s * 0.140 + k * 0.046, 0.020, 0.205)], 0.032, HORN_HI, TEETH, 4)

    mirror(face)

    # ── tóc lửa: hai khớp để lập loè ──
    fire(270, [
        ((0.00, 1.24, 0.10), (-0.09, 1.64, 0.07), 0.110, (0.060, 0, 0.06)),
        ((0.12, 1.22, 0.03), (0.17, 1.60, -0.03), 0.095, (0.085, -0.02, 0.03)),
        ((-0.12, 1.22, 0.03), (-0.26, 1.52, -0.03), 0.095, (-0.035, -0.01, 0.03)),
        ((0.00, 1.24, -0.10), (0.10, 1.99, -0.24), 0.170, (-0.100, 0.0, -0.04)),
        ((0.12, 1.16, -0.16), (0.17, 1.68, -0.46), 0.125, (0.090, -0.04, -0.06)),
        ((-0.12, 1.14, -0.16), (-0.28, 1.56, -0.46), 0.125, (-0.040, -0.04, -0.08)),
        ((0.00, 1.02, -0.22), (0.04, 1.28, -0.64), 0.135, (-0.03, -0.07, -0.04)),
    ], lambda v: "hair" if v.z > -0.035 else "hair2", glow=0.9)
    # chót đuôi bốc lửa
    fire(64, [((0, 0.66, -0.47), (0, 0.96, -0.50), 0.085, (0, 0, -0.02)), ((0, 0.66, -0.47), (0.12, 0.74, -0.49), 0.045, (0, -0.01, 0)), ((0, 0.66, -0.47), (-0.12, 0.74, -0.49), 0.045, (0, -0.01, 0))], "tail2", glow=0.9)
    soft(len(parts), ("hair", "hair2", "tail", "tail2"))

    J = [("root", None, (0, 0.40, 0)), ("chest", "root", (0, 0.42, 0)), ("head", "chest", (0, 0.76, 0.0)), ("hair", "head", (0, 1.22, 0.04)), ("hair2", "head", (0, 1.16, -0.12)), ("tail", "root", (0, 0.40, -0.10)), ("tail2", "tail", (0, 0.39, -0.33))]
    for s, L in ((1, "l"), (-1, "r")):
        J += [("arm." + L, "chest", (s * 0.19, 0.68, 0)), ("fore." + L, "arm." + L, (s * 0.32, 0.53, 0)), ("leg." + L, "root", (s * 0.10, 0.40, 0)), ("shin." + L, "leg." + L, (s * 0.12, 0.235, 0.03))]

    def blaze(a, k=1.0):
        return {"hair": (-0.16 * k + 0.13 * math.sin(2 * a), 0.10 * math.sin(a), 0.13 * math.sin(a + 0.5), 0, 0.03 * math.sin(2 * a + 1), 0),
                "hair2": (-0.30 * k + 0.16 * math.sin(2 * a + 2.0), 0, 0.16 * math.sin(a + 2.2), 0, 0.04 * math.sin(2 * a + 2.5), 0)}

    def run(t):
        a = t * TAU
        sn = math.sin(a)
        q = {"root": (0.16, 0.12 * sn, 0.05 * math.cos(a), 0, 0.075 * abs(math.cos(a)), 0), "chest": (0.14, -0.26 * sn, 0), "head": (-0.62 + 0.06 * math.sin(2 * a), 0.14 * sn, 0.06 * math.cos(a)),
             "tail": (-0.1 + 0.15 * math.sin(2 * a), 0.35 * sn, 0), "tail2": (0.2 * math.sin(2 * a - 1), 0.35 * math.sin(a - 0.8), 0), **blaze(a)}
        for L, p in (("l", a), ("r", a + math.pi)):
            s = 1 if L == "l" else -1
            q["leg." + L] = (-0.95 * math.sin(p) - 0.20, 0, 0)
            q["shin." + L] = (0.25 + 1.15 * max(0, math.cos(p)), 0, 0)
            q["arm." + L] = (0.85 * math.sin(p) - 0.45, 0, s * 0.25)
            q["fore." + L] = (-0.75 - 0.25 * math.sin(p), 0, 0)
        return q

    def claw(t):
        # giơ tay phải ngang tai rồi cào chéo xuống trước mặt
        w = track(t, (0, 0), (0.36, 1), (0.60, -1), (0.75, -1), (1, 0))
        u, d = max(0, w), max(0, -w)
        lunge = d - 0.5 * u
        return {"root": (0.06 + 0.26 * lunge, 0, 0, 0, 0.07 * u, 0.20 * lunge), "chest": (0.04 + 0.26 * d - 0.22 * u, -0.60 * u + 0.80 * d, 0), "head": (-0.36 - 0.28 * d + 0.12 * u, 0.50 * u - 0.60 * d, 0.16 * w),
                "arm.r": (-0.45 - 2.05 * u - 0.70 * d, 0, -0.35 - 0.75 * u + 0.55 * d), "fore.r": (-0.75 - 0.10 * u + 0.50 * d, 0, 0), "arm.l": (-0.45 - 0.5 * u + 1.2 * d, 0, 0.30 + 0.45 * d), "fore.l": (-0.75, 0, 0),
                "leg.l": (-0.15 - 0.5 * lunge, 0, 0.10), "shin.l": (0.25 + 0.2 * d, 0, 0), "leg.r": (-0.05 + 0.45 * lunge, 0, -0.10), "shin.r": (0.25, 0, 0),
                "tail": (0.1, 0.5 * w, 0), "tail2": (0, 0.5 * w, 0), **blaze(t * TAU, 1 + lunge)}

    def die(t):
        # bật ngửa, lộn ra sau, lửa trên đầu xẹp xuống
        k, out = ease(0.08, 0.68, t), ease(0.35, 1, t)
        hop = 0.28 * math.sin(min(1, t / 0.65) * math.pi) + 0.04 * math.sin(min(1, max(0, (t - 0.68) / 0.25)) * math.pi)
        q = {"root": (-1.45 * k, 0.5 * k, 0, 0, hop, -0.10 * k), "chest": (0.15 * math.sin(t * math.pi), 0, 0), "head": (0.35 * math.sin(t * math.pi) + 0.22 * k, 0.30 * k, 0),
             "hair": (-0.5 * out, 0, 0, 0, -0.20 * out, 0.02), "hair2": (0.5 * out, 0, 0, 0, -0.20 * out, 0.10 * out), "tail": (0.9 * k, 0.5 * k, 0), "tail2": (0.6 * k, 0.4 * k, 0)}
        for s, L in ((1, "l"), (-1, "r")):
            q["arm." + L] = (-0.9 * math.sin(t * math.pi) + 0.2 * k, 0, s * (0.5 * math.sin(t * math.pi) + 1.15 * k))
            q["fore." + L] = (-0.5 + 0.3 * k, 0, 0)
            q["leg." + L] = (-1.1 * math.sin(t * math.pi) - 0.15 * k, 0, s * 0.30 * k)
            q["shin." + L] = (0.9 * math.sin(t * math.pi) + 0.2 * k, 0, 0)
        return q

    return J, {"walk": (0.5, stick(J, [run(i / 12) for i in range(12)])), "attack": (0.5, stick(J, [claw(i / 8) for i in range(9)])), "death": (0.7, stick(J, [die(i / 9) for i in range(10)], True))}, 1.32


# ───────────── Bọ Giáp Dung Nham ─────────────


def beetle():
    OB, ED, DK = lin("#6f64a0"), lin("#dccff8"), lin("#3a3158")
    HORN = lin("#3f3560")
    tint = wash(0.0, 1.0, 0.66, 1.14, 0.18)
    ray = lambda v, n, c: tint(np.array(v)[None], np.array(n)[None], np.array(c)[None])[0]

    # ── mai: vòm dung nham sáng bên dưới, bên trên là vài phiến bazan lớn xếp đối xứng hai bên sống lưng ──
    C, Rr = (0, 0.46, -0.16), (0.60, 0.55, 0.66)
    core = loft("shell", [(0, C[1] + Rr[1] * y, C[2]) for y in (-0.05, 0.30, 0.66, 0.96)], [(Rr[0] * k, Rr[2] * k) for k in (0.975, 0.935, 0.735, 0.22)], 12, FIRE, glow=1.0, up=(0, 0, 1))
    soften(core, lambda v, n, q: mix(FIRE, lin("#ffd23c"), (v.y - 0.45) * 2.2))
    seeds = [(0, 0.78, 0.62), (0, 1, -0.08), (0, 0.66, -0.78), (0, 0.10, -1)]
    for s in (1, -1):
        seeds += [(s * 0.62, 0.72, 0.36), (s * 0.66, 0.66, -0.34), (s * 0.92, 0.12, 0.42), (s * 1.0, 0.16, -0.22), (s * 0.66, 0.16, -0.78), (s * 0.42, 0.30, 0.95), (s * 0.4, -1, 0.5), (s * 0.4, -1, -0.5)]
    # mỗi phiến một sắc hơi khác, giữa phiến sáng dần lên
    for i, p in enumerate(crust("shell", C, Rr, seeds, 0.055, 0.045, OB, mix(OB, ED, 0.85), lambda d: d.y > -0.05 and d.z < 0.80)):
        for v in p["v"]:
            v.y = max(v.y, 0.37)
        top, k = p["v"][-1], 0.94 + 0.12 * (i % 3) / 2
        p["tone"] = lambda v, n, c, top=top, k=k: ray(v, n, mix(c * k, ED, 0.16 * n.y + (0.16 if v is top else 0)))
        chisel(p)
    # vành mai: bờ đá liền bo tròn
    rim = loft("shell", [(0, y, C[2]) for y in (0.29, 0.34, 0.415, 0.46)], [(0.52, 0.57), (0.695, 0.765), (0.715, 0.785), (0.62, 0.68)], 14, OB, up=(0, 0, 1))
    soften(open_ends(rim), lambda v, n, q: mix(DK, mix(OB, ED, 0.40), 0.45 + 0.75 * n.y))
    belly = loft("root", [(0, 0.19, -0.14), (0, 0.25, -0.14), (0, 0.36, -0.14)], [(0.28, 0.34), (0.46, 0.53), (0.62, 0.68)], 10, DK, up=(0, 0, 1))
    soften(belly, lambda v, n, q: mix(DK * 0.8, OB, 0.35 - 0.6 * n.y))

    # ── ngực trước và đầu: vỏ nhẵn liền khối ──
    h = Clay()
    h.ball((0, 0.52, 0.42), (0.43, 0.30, 0.22), OB, "head")
    h.ball((0, 0.42, 0.69), (0.315, 0.235, 0.235), mix(OB, ED, 0.12), "head", 0.045)
    h.ball((0, 0.34, 0.83), (0.19, 0.12, 0.12), mix(OB, ED, 0.30), "head", 0.05)
    h.ball((0, 0.56, 0.80), (0.125, 0.11, 0.11), OB, "head", 0.06)
    for s in (1, -1):
        # mày vỏ đè xuống, gai vai
        h.limb([(s * 0.055, 0.535, 0.915), (s * 0.17, 0.585, 0.885), (s * 0.345, 0.690, 0.720)], [0.048, 0.062, 0.018], HORN * 0.8, "head", 0.02, kc=0.014)
        h.limb([(s * 0.30, 0.64, 0.42), (s * 0.43, 0.76, 0.44), (s * 0.55, 0.90, 0.50)], [0.10, 0.066, 0.008], OB, "head", 0.05, c1=ED)
        # càng hàm
        h.limb([(s * 0.12, 0.28, 0.86), (s * 0.205, 0.245, 1.00), (s * 0.075, 0.225, 1.115)], [0.056, 0.048, 0.010], HORN, "head", 0.02, c1=ED)
    h.mesh(430, 0.02, wash(0.18, 0.86, 0.80, 1.26), edge=0.30, cavity=0.35, mirrored=True)
    # đường nứt sáng vắt ngang ngực trước
    for s in (1, -1):
        us = [(0.04, 0.135), (0.12, 0.075), (0.21, 0.105), (0.30, 0.035)]
        wd = [0.020, 0.024, 0.018, 0.003]
        strip(h, "head", (0, 0.60, 0.46), (0, 0.80, 0.60), [(s * u, v - b) for (u, v), b in zip(us, wd)], [(s * u, v + b) for (u, v), b in zip(us, wd)], lin("#ff7a14"), 0.008, 1.0, lin("#ffd23c"), up=(0, 0, -1))
        monster_eye(h, "head", (s * 0.175, 0.462, 0.7), (s * 0.48, 0.16, 1), (0.094, 0.080), lin("#ff9d12"), lin("#fff3a0"), DK, s, 0.50, 0.26, (0.24, 0.70), (-s * 0.012, 0), 0.007, 0.95, 10)
    n0 = len(parts)
    # sừng lớn cong lên, ngọn nung đỏ
    heat = lambda v, n, q: mix(mix(HORN, ED, 0.10 + 0.35 * max(0, n.dot(SUN))), FIRE, (v.y - 0.74) * 3.6)
    horn = [(0, 0.52, 0.84), (0, 0.58, 1.02), (0, 0.75, 1.15), (0, 0.95, 1.175)]
    soften(open_ends(loft("head", horn, [(0.135, 0.125), (0.115, 0.105), (0.090, 0.085), (0.068, 0.064)], 7, HORN)), heat)
    tip = loft("head", [(0, 0.935, 1.176), (0, 1.10, 1.165), (0, 1.33, 1.06)], [0.070, 0.054, 0.004], 7, FIRE, glow=1.0)
    soften(open_ends(tip), lambda v, n, q: mix(FIRE, lin("#ffe45c"), (v.y - 0.95) * 3.2))
    soft(n0)

    J = [("root", None, (0, 0.36, 0)), ("shell", "root", (0, 0.36, -0.1)), ("head", "root", (0, 0.44, 0.36))]
    legs = []
    for s, L in ((1, "l"), (-1, "r")):
        for i, (z, yaw) in enumerate(((0.30, 0.62), (-0.08, 0.0), (-0.46, -0.65))):
            n = f"{L}{i}"
            d = Vector((s * math.cos(yaw), 0, math.sin(yaw)))
            at = Vector((s * 0.34, 0.33, z))
            knee, foot = at + d * 0.35 + Vector((0, 0.12, 0)), at + d * 0.47 - Vector((0, 0.33, 0))
            shell = lambda v, m, q: mix(mix(DK, OB, 0.55 + v.y * 1.7), ED, 0.15 + 0.55 * max(0, m.dot(SUN)))
            soften(open_ends(loft("u" + n, [at, at.lerp(knee, 0.55) + Vector((0, 0.02, 0)), knee], [0.085, 0.108, 0.080], 6, OB)), shell)
            soften(ball("f" + n, "stone", knee + d * 0.005 + Vector((0, 0.012, 0)), (0.084, 0.084, 0.084), FIRE, FIRE_MID, 6, 4), lambda v, m, q: mix(FIRE, FIRE_HOT, 0.2 + 0.6 * m.y))["glow"] = 1.0
            soften(open_ends(loft("f" + n, [knee + d * 0.035 + Vector((0, 0.045, 0)), knee.lerp(foot, 0.35) + d * 0.06, knee.lerp(foot, 0.75) + d * 0.02, foot], [0.066, 0.110, 0.090, 0.045], 6, OB, up=tuple(d))), shell)
            fang("f" + n, [foot + Vector((0, 0.065, 0)) - d * 0.02, foot + d * 0.15 + Vector((0, 0.006, 0))], 0.058, mix(OB, ED, 0.4), ED, 5)
            J += [("u" + n, "root", tuple(at)), ("f" + n, "u" + n, tuple(knee))]
            legs.append((n, s, (i + (s < 0)) % 2 * 0.5))

    def walk(t):
        a = t * TAU
        q = {"root": (0.03 * math.sin(2 * a), 0.05 * math.sin(a), 0.045 * math.sin(a), 0, 0, 0), "shell": (0.02 * math.sin(2 * a + 1), 0, -0.02 * math.sin(a), 0, 0.012 * math.sin(2 * a), 0), "head": (-0.26 + 0.06 * math.sin(2 * a + 0.8), -0.09 * math.sin(a), 0)}
        for n, s, ph in legs:
            p = (t + ph) % 1
            x, up = (1 - 4 * p, 0) if p < 0.5 else (-1 + 4 * (p - 0.5), math.sin((p - 0.5) * TAU))
            q["u" + n] = (0, -s * 0.36 * x, s * 0.42 * up)
            q["f" + n] = (0, 0, -s * 0.22 * up)
        return q

    def toss(t):
        # cúi sừng xuống, lao tới rồi hất ngược lên
        h = track(t, (0, 0), (0.35, 1), (0.6, -1), (0.75, -0.85), (1, 0))
        z = track(t, (0, 0), (0.35, -0.5), (0.6, 1), (0.75, 0.9), (1, 0))
        q = {"root": (0.12 * h, 0, 0, 0, 0, 0.16 * z), "shell": (0.03 * h, 0, 0), "head": ((0.60 * h if h > 0 else 0.45 * h) - 0.26, 0, 0, 0, 0, 0.03 * z)}
        for n, s, _ in legs:
            q["u" + n] = (0, s * 0.30 * z, 0)
            q["f" + n] = (0, 0, 0)
        return q

    def die(t):
        # bị hất tung, lật ngửa, chân co quắp
        k, c = ease(0.10, 0.60, t), ease(0.45, 0.95, t)
        hop = 0.42 * math.sin(min(1, t / 0.6) * math.pi)
        rock_ = 0.16 * math.sin((t - 0.6) * 18) * (1 - t) * (t > 0.6)
        q = {"root": (0.10 * math.sin(t * math.pi), 0.35 * k, math.pi * k + rock_, 0.0, hop, 0), "head": (-0.26 * (1 - k) - 0.30 * math.sin(t * math.pi) + 0.55 * c, 0, 0)}
        for i, (n, s, _) in enumerate(legs):
            wig = 0.25 * math.sin(t * 22 + i * 2) * (1 - c)
            q["u" + n] = (0, 0, s * (0.35 * math.sin(t * math.pi) + 0.55 * c + wig))
            q["f" + n] = (0, 0, -s * (1.35 * c + wig))
        return q

    return J, {"walk": (0.9, stick(J, [walk(i / 12) for i in range(12)])), "attack": (0.7, stick(J, [toss(i / 8) for i in range(9)])), "death": (0.9, stick(J, [die(i / 10) for i in range(11)], True))}, 1.03


# ───────────── Quạ Lửa ─────────────


def feather(bone, base, tip, width, hue, normal=(0, 1, 0), bow=0.0, fat=0.55, thick=0.012, glow=0.45, point=0.0):
    """Lông vũ to hai mặt, gốc hẹp, bụng rộng, ngọn nhọn: hue(0 gốc … 1 ngọn) → màu; bow: vồng lên giữa; point: ngọn lệch sang bên"""
    base, tip = Vector(base), Vector(tip)
    t = (tip - base).normalized()
    s = t.cross(Vector(normal)).normalized()
    n = s.cross(t).normalized()
    if n.dot(Vector(normal)) < 0:
        n = -n
    rows = ((0.0, 0.50), (fat, 1.0), (fat + (1 - fat) * 0.55, 0.62))
    v, c, vn = [], [], []
    for side in (1, -1):
        for k, w in rows:
            m = base.lerp(tip, k) + n * (side * thick + bow * 4 * k * (1 - k)) + s * point * max(0, k - 0.5) * width
            for e in (-1, 1):
                v.append(m + s * e * w * width / 2)
                vn.append((n * side + s * e * 0.45).normalized())
                c.append(hue(k) * (1.0 if side > 0 else 0.80))
        v.append(tip + s * point * width * 0.5 + n * side * 0.002)
        vn.append(n * side)
        c.append(hue(1.0) * (1.0 if side > 0 else 0.85))
    f = []
    for o in (0, 7):
        q = [[o, o + 1, o + 3, o + 2], [o + 2, o + 3, o + 5, o + 4], [o + 4, o + 5, o + 6]]
        x = (v[o + 1] - v[o]).cross(v[o + 3] - v[o])
        f += q if x.dot(vn[o]) > 0 else [i[::-1] for i in q]
    p = add(bone, "stone", v, f, [np.zeros(3)] * len(f))
    p.update(vc=[np.clip(x, 0, 1) for x in c], vn=vn, glow=glow)
    return p


def crow():
    CH, HI, DK = lin("#7a64b8"), lin("#c8b2f4"), lin("#3d2c70")
    PALE, COAL, COAL_HI = lin("#ffd9cc"), lin("#ff6a42"), lin("#ffc46a")
    BEAK, BEAK_HI = lin("#e8862a"), lin("#ffd98a")
    RED, MID, HOT = lin("#e8281c"), lin("#ff8a1c"), lin("#ffe45c")
    # lông cháy dần: gốc tím than, giữa đỏ rực, ngọn vàng
    burn = lambda a, b, lo=CH: (lambda k: mix(lo, RED, (k - a) / (b - a)) if k < b else mix(mix(RED, MID, (k - b) / (1 - b) * 2.2), HOT, (k - b) / (1 - b) * 2 - 0.9))

    # ── mình tròn mập liền đuôi, ức nhạt ──
    c = Clay()
    c.ball((0, 0.64, 0.00), (0.275, 0.265, 0.315), CH, "body")
    c.ball((0, 0.585, 0.10), (0.205, 0.205, 0.215), COAL, "body", 0.04, kc=0.07)
    c.limb([(0, 0.64, -0.18), (0, 0.63, -0.40)], [0.19, 0.085], CH, lambda v: "body" if v.z > -0.30 else "tail", 0.06)
    for x in (-1, 0, 1):
        c.tuft((x * 0.10, 0.60 - abs(x) * -0.02, 0.24), (x * 0.15, 0.41 + abs(x) * 0.03, 0.22), 0.078, COAL, COAL_HI, "body", (0, 0, 0.05), 0.02)
    for s in (1, -1):
        c.limb([(s * 0.11, 0.47, 0.00), (s * 0.125, 0.37, 0.03)], [0.070, 0.036], CH, lambda v: "foot" if v.y < 0.43 else "body", 0.03)
    c.mesh(330, 0.019, wash(0.36, 0.92, 0.80, 1.14), edge=0.18, cavity=0.30, mirrored=True)

    # ── đầu to, cổ xù ──
    h = Clay()
    h.ball((0, 0.93, 0.36), (0.300, 0.275, 0.285), CH, "head")
    h.ball((0, 1.06, 0.28), (0.20, 0.15, 0.20), DK, "head", 0.07, kc=0.14)
    h.ball((0, 0.84, 0.50), (0.170, 0.120, 0.140), PALE, "head", 0.05, kc=0.05)
    for s in (1, -1):
        h.ball((s * 0.155, 0.90, 0.515), (0.125, 0.110, 0.085), PALE, "head", 0.04, kc=0.05)
        # mày lông chúi vào giữa, vểnh ra sau
        h.limb([(s * 0.040, 1.005, 0.635), (s * 0.145, 1.060, 0.585), (s * 0.300, 1.150, 0.400)], [0.036, 0.052, 0.012], DK, "head", 0.018, kc=0.012)
        for (x, y, z), (x1, y1, z1), w in (((0.24, 0.98, 0.26), (0.425, 1.02, 0.06), 0.080), ((0.24, 0.86, 0.28), (0.420, 0.80, 0.10), 0.080), ((0.15, 0.75, 0.32), (0.265, 0.60, 0.18), 0.078)):
            h.tuft((s * x, y, z), (s * x1, y1, z1), w, CH, mix(HI, PALE, 0.5), "head", (s * 0.03, 0.02, 0.02), 0.025)
    light = wash(0.66, 1.18, 0.74, 1.14)

    def mask(V, N, col):
        # mặt nạ lông sáng quanh mắt và dưới mỏ, để mặt không chìm vào nền đất sẫm
        k = np.clip((V[:, 2:3] - 0.50) * 9, 0, 1) * np.clip((1.015 - V[:, 1:2]) * 14, 0, 1)
        return light(V, N, col + (PALE - col) * k * 0.85)

    h.mesh(470, 0.018, mask, edge=0.22, cavity=0.30, mirrored=True)
    for s in (1, -1):
        monster_eye(h, "head", (s * 0.150, 0.950, 0.4), (s * 0.50, 0.18, 1), (0.092, 0.088), lin("#ffb414"), lin("#fff6a0"), DK, s, 0.46, 0.30, (0.30, 0.64), (-s * 0.012, -0.004), 0.006, 0.92, 10)
    # mỏ lớn khoằm, sáng như đồng nung
    beak = lambda v, n, q: mix(BEAK * 0.86, BEAK_HI, 0.25 + 0.75 * max(0, n.y)) * (1 - 0.55 * max(0, min(1, (v.z - 0.80) * 6)))
    soften(open_ends(loft("head", [(0, 0.885, 0.58), (0, 0.895, 0.70), (0, 0.865, 0.83), (0, 0.765, 0.915)], [(0.125, 0.085), (0.108, 0.078), (0.070, 0.062), 0.004], 8, BEAK)), beak)
    soften(loft("jaw", [(0, 0.795, 0.57), (0, 0.785, 0.69), (0, 0.775, 0.80)], [(0.090, 0.030), (0.068, 0.028), 0.004], 6, BEAK), lambda v, n, q: BEAK * (0.62 + 0.25 * n.y))
    # mào lửa vắt ra sau
    fire(150, [((0, 1.10, 0.36), (0.03, 1.48, 0.02), 0.090, (-0.02, 0.06, 0.05)), ((0.08, 1.08, 0.30), (0.20, 1.34, -0.06), 0.075, (0.03, 0.05, 0.02)), ((-0.08, 1.08, 0.30), (-0.18, 1.32, -0.08), 0.075, (-0.03, 0.05, 0.02)), ((0, 1.04, 0.18), (-0.02, 1.16, -0.22), 0.085, (0.02, 0.03, 0))], "head", glow=0.9)

    def side(s, L):
        w = lambda x, y, z: Vector((s * x, y, z))
        sh, el, wr = w(0.17, 0.74, 0.06), w(0.54, 0.86, 0.15), w(0.88, 0.88, 0.08)
        # lông cánh trong: bốn chiếc to
        for i in range(4):
            k = i / 3
            b = sh.lerp(el, 0.12 + 0.82 * k) + w(0, -0.014 * (i % 2), -0.02)
            feather("wing." + L, b, b + w(0.05 + 0.13 * k, -0.06, -0.55 - 0.05 * (i % 2)), 0.215, burn(0.42, 0.72), point=0.25 * s)
        # lông cánh ngoài xoè như ngón tay, ngọn rực lửa
        for i in range(5):
            k = i / 4
            b = el.lerp(wr, 0.06 + 0.92 * k) + w(0, -0.014 * (i % 2), -0.01)
            a = 1.40 - 1.22 * k
            R = 0.64 + 0.20 * k - 0.04 * (i % 2)
            feather("tip." + L, b, b + w(math.cos(a) * R, 0.02 + 0.06 * k, -math.sin(a) * R), 0.175, burn(0.22, 0.52), bow=0.02, point=0.3 * s)
        # hàng lông phủ ngắn, sáng tím
        for i in range(3):
            b = sh.lerp(el, 0.14 + 0.36 * i) + w(0, 0.040, 0.02)
            feather("wing." + L, b, b + w(0.06, -0.035, -0.27), 0.205, lambda k: mix(CH, HI, k * 1.1), glow=0.0, bow=0.02)
        for i in range(2):
            b = el.lerp(wr, 0.12 + 0.42 * i) + w(0, 0.036, 0.02)
            a = 1.20 - 0.5 * i
            feather("tip." + L, b, b + w(math.cos(a) * 0.28, -0.02, -math.sin(a) * 0.28), 0.185, lambda k: mix(CH, HI, k * 1.1), glow=0.0, bow=0.02)
        bone = lambda v, n, q: mix(DK, HI, 0.25 + 0.6 * max(0, n.y))
        soften(open_ends(loft("wing." + L, [sh - w(0.05, 0.02, 0), sh.lerp(el, 0.5) + w(0, 0.02, 0.0), el], [(0.10, 0.10), (0.085, 0.070), (0.072, 0.060)], 6, CH)), bone)
        soften(open_ends(loft("tip." + L, [el - w(0.02, 0, 0), el.lerp(wr, 0.6) + w(0, 0.01, 0.02), wr + w(0.09, 0, -0.05)], [(0.074, 0.062), (0.060, 0.046), 0.006], 6, CH)), bone)
        for k in (-1, 0, 1):
            fang("foot", [(s * 0.125 + k * 0.014, 0.385, 0.03), (s * 0.127 + k * 0.045, 0.335, 0.085), (s * 0.127 + k * 0.058, 0.285, 0.10)], 0.026, BEAK, BEAK_HI, 4)

    mirror(side)
    # đuôi xoè rực lửa
    for i in range(5):
        a = (i - 2) * 0.32
        feather("tail", (math.sin(a) * 0.05, 0.63 - 0.012 * (i % 2), -0.34), (math.sin(a) * 0.66, 0.60, -0.34 - math.cos(a) * (0.66 - 0.05 * abs(i - 2))), 0.20, burn(0.22, 0.55), bow=0.02)

    soft(len(parts), ("tail", "jaw", "tip.l", "tip.r"))

    J = [("body", None, (0, 0.62, 0)), ("head", "body", (0, 0.78, 0.20)), ("jaw", "head", (0, 0.800, 0.56)), ("tail", "body", (0, 0.60, -0.32)), ("foot", "body", (0, 0.44, -0.02))]
    for s, L in ((1, "l"), (-1, "r")):
        J += [("wing." + L, "body", (s * 0.17, 0.74, 0.04)), ("tip." + L, "wing." + L, (s * 0.54, 0.84, 0.10))]

    def fly(t):
        a = t * TAU
        up, lag = math.sin(a), math.sin(a - 0.95)
        q = {"body": (-0.10 + 0.06 * math.cos(a), 0, 0, 0, -0.08 * math.sin(a - 0.3), 0), "head": (0.12 - 0.07 * math.cos(a), 0, 0, 0, 0.02 * math.sin(a), 0), "jaw": (0.16 + 0.10 * math.sin(a), 0, 0), "tail": (0.14 * math.cos(a - 0.5) + 0.05, 0, 0.06 * math.sin(a)), "foot": (0.3 + 0.15 * math.cos(a), 0, 0)}
        for s, L in ((1, "l"), (-1, "r")):
            # đập xuống thì cánh duỗi, nâng lên thì cánh hơi gập
            q["wing." + L] = (0.14 * math.cos(a), 0, s * (0.58 * up + 0.16))
            q["tip." + L] = (0.10 * math.cos(a - 0.9), s * 0.10 * max(0, math.cos(a)), s * (0.50 * lag + 0.02))
        return q

    def die(t):
        # chao đảo, xoáy tròn rơi xuống, nằm ngửa xoải cánh
        k, f = ease(0, 0.9, t), ease(0.35, 0.95, t)
        q = {"body": (0.7 * math.sin(t * math.pi), 5.2 * k, math.pi * f, 0, 0.45 * max(0, 1 - t * 1.1) ** 1.4, 0), "head": (-0.25 * f, 0.5 * f, 0), "jaw": (0.5 * math.sin(t * math.pi) + 0.35 * f, 0, 0), "tail": (0.1 * f, 0, 0), "foot": (0.9 * k, 0, 0)}
        for s, L in ((1, "l"), (-1, "r")):
            q["wing." + L] = (0, s * 0.30 * f, s * (1.0 * math.sin(t * math.pi) - 0.06 * f))
            q["tip." + L] = (0, s * 0.35 * f, s * (0.5 * math.sin(t * math.pi) - 0.04 * f))
        return q

    return J, {"walk": (0.6, [fly(i / 12) for i in range(12)]), "death": (0.7, stick(J, [die(i / 9) for i in range(10)], True))}, 1.15


# ───────────── Heo Rừng Chúa ─────────────


def boar():
    FUR, HI, DK = lin("#a65f40"), lin("#e6a066"), lin("#59303a")
    PINK, PINK_HI, MOUTH = lin("#f08f8c"), lin("#ffcab8"), lin("#6e1c38")
    ST, ST_HI, ST_D = lin("#8d93a8"), lin("#d4dbe8"), lin("#646a82")
    MANE, MANE_HI = lin("#3d2f66"), lin("#a58be0")
    MOSS, MOSS_HI = lin("#4f9a2c"), lin("#b4e04a")
    VIO, VIO_MID, VIO_HOT = lin("#6a1fd0"), lin("#a648ff"), lin("#f0c8ff")
    HOOF, TEETH = lin("#4c3a58"), lin("#fff3dc")
    BONE, BONE_HI = lin("#c7a67c"), lin("#fff2d4")
    tint = wash(0.0, 1.7, 0.66, 1.12, 0.18)
    ray = lambda v, n, c: tint(np.array(v)[None], np.array(n)[None], np.array(c)[None])[0]

    def slab(bone, at, rad, n, seed, base=ST, bevel=0.024, edge=0.75, **kw):
        """Phiến giáp đá đục cạnh, cạnh vát sáng"""
        p = rock(bone, at, rad, n, seed, bevel, base=base, edge=mix(base, ST_HI, edge), vary=0.08, jitter=0.28, **kw)
        p["tone"] = ray
        return chisel(p)

    def crystal(bone, path, radii, sides=6):
        """Pha lê giữ mặt phẳng: mỗi mặt một sắc, gốc tím đậm, ngọn hồng sáng"""
        p = loft(bone, path, radii, sides, VIO, smooth=0, glow=0.8, up=(0, 0, 1))
        L = [0.0]
        for a, b in zip(path, path[1:]):
            L.append(L[-1] + (Vector(b) - Vector(a)).length)
        near = lambda q: min(range(len(path)), key=lambda i: (q - Vector(path[i])).length)
        return paint(p, lambda q, n, c: mix(mix(VIO, VIO_MID, L[near(q)] / L[-1] * 1.5), VIO_HOT, 0.10 + 0.62 * max(0, n.dot(SUN)) ** 1.4 + 0.30 * (L[near(q)] / L[-1]) ** 3))

    def moss(bone, tris, *lumps):
        """Đệm rêu: các nắm tròn hoà vào nhau, mép dưới sẫm, ngọn sáng vàng"""
        c = Clay()
        for at, r, *more in lumps:
            c.ball(at, r, MOSS, bone, 0.05, more[0] if more else (0, 0, 0))
        lo, hi = min(a[1] - r[1] * 0.5 for a, r, *_ in lumps), max(a[1] + r[1] for a, r, *_ in lumps)

        def green(V, N, col):
            k = np.clip((V[:, 1:2] - lo) / (hi - lo) * 0.5 + N[:, 1:2] * 0.55, 0, 1)
            return MOSS * 0.62 + (MOSS_HI - MOSS * 0.62) * k

        return c.mesh(tris, 0.024, green, edge=0.1, cavity=0.3)

    # ── thân vai gù cao, mông thấp, bốn chân ngắn: một khối liền ──
    J = [("root", None, (0, 0.62, -0.04)), ("body", "root", (0, 0.75, -0.12)), ("head", "body", (0, 1.00, 0.46)), ("jaw", "head", (0, 0.68, 0.74)), ("ear.l", "head", (0.42, 1.38, 0.60)), ("ear.r", "head", (-0.42, 1.38, 0.60)), ("tail", "body", (0, 0.92, -0.74)), ("tail2", "tail", (0, 1.02, -0.92))]
    c = Clay()
    c.ball((0, 1.00, 0.18), (0.60, 0.60, 0.50), FUR, "body")
    c.ball((0, 0.86, -0.34), (0.51, 0.47, 0.46), FUR, "body", 0.10)
    c.ball((0, 0.60, -0.06), (0.36, 0.22, 0.52), mix(FUR, DK, 0.6), "body", 0.08, kc=0.12)
    c.limb([(0, 1.12, -0.62), (0, 1.36, -0.22), (0, 1.50, 0.16)], [0.16, 0.22, 0.22], MANE, "body", 0.10, kc=0.14)

    def legs(s, L):
        for a, z, x in (("f", 0.30, 0.345), ("b", -0.506, 0.320)):
            X = s * x
            c.limb([(X * 0.92, 0.84, z - 0.02), (X, 0.58, z), (X * 1.03, 0.38, z + 0.01)], [0.225, 0.205, 0.155], FUR, a + "u." + L, 0.06)
            sock = lambda P, t: FUR + (DK - FUR) * np.clip((0.42 - P[:, 1:2]) * 5, 0, 1)
            c.limb([(X * 1.03, 0.38, z + 0.01), (X * 1.03, 0.15, z + 0.01)], [0.150, 0.140], sock, a + "l." + L, 0.04)
            for k in (-1, 1):
                c.ball((X * 1.03 + k * 0.078, 0.082, z + 0.07), (0.090, 0.082, 0.140), HOOF, a + "l." + L, 0.014, kc=0.012)
            J.extend([(a + "u." + L, "root", (X, 0.66, z)), (a + "l." + L, a + "u." + L, (X * 1.03, 0.39, z))])
            # giáp gối: một phiến đá ốp trước ống chân
            slab(a + "l." + L, (X * 1.06, 0.335, z + 0.085), (0.165, 0.135, 0.115), 9, 90 + s + (a == "b") * 5, bevel=0.018, rot=(-0.15, 0, 0))

    mirror(legs)
    c.limb([(0, 0.92, -0.72), (0, 1.00, -0.85), (0, 1.04, -0.94)], [0.085, 0.055, 0.046], FUR, "tail", 0.05)
    c.limb([(0, 1.04, -0.94), (0, 1.16, -1.01), (0, 1.26, -0.99)], [0.046, 0.042, 0.040], FUR, "tail2", 0.02)
    for x in (-1, 0, 1):
        c.tuft((x * 0.02, 1.24, -0.99), (x * 0.14, 1.54 - abs(x) * 0.10, -1.00), 0.075, MANE, MANE_HI, "tail2", (x * 0.03, 0, -0.02))
    # lông xù dưới vai và sau đùi
    for x, y, z, x1, y1, z1 in ((0.50, 0.78, 0.02, 0.66, 0.58, -0.06), (0.46, 0.74, -0.16, 0.58, 0.55, -0.26), (0.36, 0.80, -0.66, 0.46, 0.60, -0.86)):
        for s in (1, -1):
            c.tuft((s * x, y, z), (s * x1, y1, z1), 0.12, FUR, HI, "body", (s * 0.04, 0.02, 0), 0.04)
    c.mesh(790, 0.030, wash(0.0, 1.45, 0.70, 1.12), edge=0.18, cavity=0.35, mirrored=True)

    # ── đầu khổng lồ, má xệ ──
    h = Clay()
    h.ball((0, 1.05, 0.72), (0.585, 0.520, 0.440), FUR, "head")
    h.ball((0, 1.32, 0.62), (0.40, 0.25, 0.30), mix(FUR, DK, 0.45), "head", 0.10, kc=0.22)
    h.limb([(0, 1.06, 1.02), (0, 0.92, 1.20), (0, 0.87, 1.38)], [0.345, 0.300, 0.255], mix(FUR, HI, 0.40), "head", 0.10, kc=0.14)
    h.ball((0, 0.865, 1.475), (0.325, 0.262, 0.105), PINK, "head", 0.025, kc=0.03)
    h.ball((0, 0.600, 1.16), (0.30, 0.115, 0.34), MOUTH, "head", 0.02, kc=0.012, cut=True)
    for s in (1, -1):
        h.ball((s * 0.350, 0.880, 0.860), (0.240, 0.240, 0.240), mix(FUR, HI, 0.70), "head", 0.09, kc=0.10)
        # mày rậm màu bờm, chúi vào giữa
        h.limb([(s * 0.070, 1.270, 1.075), (s * 0.250, 1.350, 1.030), (s * 0.500, 1.470, 0.800)], [0.066, 0.092, 0.026], MANE, "head", 0.03, kc=0.02)
        # tai to, lòng tai hồng
        ear = lambda v, s=s: ("ear.l" if s > 0 else "ear.r") if abs(v.x) > 0.43 and v.y > 1.30 else "head"
        h.limb([(s * 0.38, 1.33, 0.58), (s * 0.58, 1.50, 0.56), (s * 0.84, 1.66, 0.48)], [0.155, 0.150, 0.012], FUR, ear, 0.05, ((s * 0.25, -0.1, 1), 0.45), c1=DK)
        h.limb([(s * 0.46, 1.40, 0.665), (s * 0.59, 1.51, 0.640), (s * 0.74, 1.61, 0.565)], [0.080, 0.082, 0.010], PINK, ear, 0.015, kc=0.016, cut=True)
        # râu má ba chùm
        for (y, z), (x1, y1, z1), w in (((1.10, 0.62), (0.80, 1.07, 0.34), 0.130), ((0.93, 0.66), (0.79, 0.82, 0.40), 0.130), ((0.78, 0.70), (0.64, 0.58, 0.50), 0.115)):
            h.tuft((s * 0.46, y, z), (s * x1, y1, z1), w, FUR, HI, "head", (s * 0.04, 0.03, 0.02), 0.04)
    h.mesh(930, 0.026, wash(0.55, 1.55, 0.72, 1.12), edge=0.18, cavity=0.35, mirrored=True)
    for s in (1, -1):
        h.patch("head", (s * 0.125, 0.880, 1.3), ellipse(0.052, 0.078, 8, rot=s * 0.20), (0, 0.05, 1), DK * 0.45, 0.010)
        monster_eye(h, "head", (s * 0.262, 1.190, 0.8), (s * 0.40, 0.20, 1), (0.134, 0.120), lin("#b23cff"), lin("#ffd6ff"), DK, s, 0.44, 0.30, (0.26, 0.66), (-s * 0.018, -0.004), 0.009, 0.95, 14)
        n0 = len(parts)
        # ngà pha lê khổng lồ, gốc kẹp đá
        crystal("head", [(s * 0.28, 0.735, 1.17), (s * 0.50, 0.685, 1.31), (s * 0.745, 0.800, 1.41), (s * 0.845, 1.090, 1.43), (s * 0.725, 1.480, 1.37)], [0.11, 0.150, 0.150, 0.108, 0.004])
        slab("head", (s * 0.385, 0.715, 1.235), (0.165, 0.165, 0.150), 10, 60 + s, bevel=0.018, rot=(0, s * 0.5, 0))
        soft(n0)
    # hàm dưới trễ, răng cụt chìa lên
    j = Clay()
    j.limb([(0, 0.60, 0.74), (0, 0.565, 0.98), (0, 0.585, 1.28)], [0.285, 0.275, 0.190], mix(FUR, HI, 0.35), "jaw", 0.04, ((0, 1, 0), 0.42))
    for x in (-1, 0, 1):
        j.tuft((x * 0.11, 0.55, 1.10), (x * 0.17, 0.33 + abs(x) * 0.05, 1.12), 0.095, MANE, MANE_HI, "jaw", (0, 0, 0.04), 0.03)
    j.mesh(190, 0.026, wash(0.30, 0.75, 0.72, 1.05), cavity=0.25, mirrored=True)
    for x in (-0.145, -0.05, 0.05, 0.145):
        fang("jaw", [(x, 0.630, 1.385 - abs(x) * 0.5), (x, 0.755, 1.415 - abs(x) * 0.5)], 0.046, TEETH, None, 5)

    # ── vương miện xương: vành tròn mọc năm mũi cong, ngả ra sau để nhìn rõ từ trên cao ──
    n0 = len(parts)
    cr, tilt = Vector((0, 1.515, 0.70)), Euler((-0.16, 0, 0)).to_matrix()
    at = lambda a, r, y: cr + tilt @ Vector((math.sin(a) * r, y, math.cos(a) * r * 0.86))
    w = Clay()
    for y, r, t in ((-0.03, 0.350, 0.072), (0.06, 0.360, 0.058)):
        w.limb([at(i / 14 * TAU, r, y) for i in range(15)], [t] * 15, BONE, "head", 0.05)
    for i in range(5):
        a = (i - 2) / 5 * TAU
        top = 0.50 if i == 2 else 0.41
        w.limb([at(a, 0.350, 0.02), at(a, 0.395, 0.12 + top * 0.35), at(a, 0.400, 0.06 + top)], [0.120, 0.080, 0.008], BONE, "head", 0.05)
        w.tips.append((at(a, 0.400, 0.06 + top), tilt @ Vector((0, 1, 0)), 0.1))
    horny = lambda V, N, col: BONE * 0.80 + (BONE_HI - BONE * 0.80) * np.clip((V[:, 1:2] - 1.46) * 1.9 + 0.22 * N[:, 1:2], 0, 1)
    w.mesh(350, 0.022, horny, edge=0.15, cavity=0.40, mirrored=True)
    g = at(0, 0.430, 0.04)
    crystal("head", [g - tilt @ Vector((0, 0.14, 0)), g, g + tilt @ Vector((0, 0.17, 0))], [0.004, 0.092, 0.004], 6)

    # ── bờm: ít chùm nhưng to, dựng dọc sống lưng và xoè hai bên ──
    m = Clay()
    for x, z, y1, z1, wd in ((0, 0.62, 1.96, 0.36, 0.130), (0.15, 0.58, 1.84, 0.34, 0.115), (-0.15, 0.58, 1.84, 0.34, 0.115)):
        m.tuft((x, 1.48, z), (x * 1.9, y1, z1), wd, MANE, MANE_HI, "head", (0, 0.03, 0.05), 0.04)
    for (x, y, z), (x1, y1, z1), wd in (
        ((0, 1.46, 0.26), (0, 2.08, -0.06), 0.175), ((0, 1.40, 0.00), (0, 1.94, -0.36), 0.170), ((0, 1.28, -0.24), (0, 1.72, -0.62), 0.155), ((0, 1.14, -0.46), (0, 1.44, -0.86), 0.130),
        ((0.22, 1.40, 0.24), (0.42, 1.86, -0.02), 0.155), ((0.22, 1.30, -0.02), (0.44, 1.70, -0.32), 0.150), ((0.19, 1.18, -0.28), (0.37, 1.48, -0.60), 0.135)):
        for s in (1, -1) if x else (1,):
            m.tuft((s * x, y, z), (s * x1, y1, z1), wd, MANE, MANE_HI, "body", (s * 0.05 if x else 0, 0.06, 0.04), 0.04)
    m.mesh(500, 0.030, wash(1.0, 1.9, 0.80, 1.12), edge=0.20, cavity=0.35, mirrored=True)
    soft(n0)

    # ── giáp vai, giáp hông, rêu phủ ──
    n0 = len(parts)
    for s in (1, -1):
        slab("body", (s * 0.530, 1.150, 0.08), (0.190, 0.370, 0.340), 12, 30 + s, rot=(0, 0, s * 0.45))
        slab("body", (s * 0.640, 1.060, 0.10), (0.130, 0.235, 0.215), 10, 34 + s, mix(ST, ST_HI, 0.18), rot=(0, 0, s * 0.35))
        fang("body", [(s * 0.690, 1.150, 0.10), (s * 0.860, 1.270, 0.09), (s * 0.960, 1.420, 0.06)], 0.110, ST_D, ST_HI, 6)
        slab("body", (s * 0.440, 0.990, -0.47), (0.160, 0.260, 0.230), 10, 38 + s, rot=(0, 0, s * 0.50))
        moss("body", 70, ((s * 0.455, 1.440, 0.08), (0.175, 0.070, 0.220), (0, 0, -s * 0.50)), ((s * 0.600, 1.330, 0.18), (0.085, 0.100, 0.090)), ((s * 0.585, 1.350, -0.06), (0.080, 0.080, 0.090)))
    moss("body", 56, ((-0.400, 1.200, -0.46), (0.130, 0.055, 0.170), (0, 0, 0.55)), ((-0.500, 1.110, -0.38), (0.065, 0.085, 0.070)))
    soft(n0)
    soft(len(parts), ("tail", "tail2", "ear.l", "ear.r"))

    def trot(t):
        a = t * TAU
        q = {"root": (0.035 * math.sin(2 * a + 0.4), 0, 0.05 * math.sin(a), 0, 0.045 * abs(math.sin(a)), 0), "body": (0.03 * math.sin(2 * a + 1.2), 0.05 * math.sin(a), 0), "head": (-0.10 + 0.08 * math.sin(2 * a + 2.2), -0.06 * math.sin(a), -0.05 * math.sin(a)), "jaw": (0.10 + 0.08 * math.sin(2 * a + 2.6), 0, 0),
             "ear.l": (0, 0, 0.22 * math.sin(2 * a + 3.4)), "ear.r": (0, 0, -0.22 * math.sin(2 * a + 3.4)), "tail": (0.2 * math.sin(2 * a), 0.35 * math.sin(a), 0), "tail2": (0.2 * math.sin(2 * a - 1), 0.35 * math.sin(a - 0.9), 0)}
        for n, ph in (("f.l", 0), ("b.r", 0.12), ("f.r", math.pi), ("b.l", math.pi + 0.12)):
            p = a + ph
            q[n[0] + "u" + n[1:]] = (-0.29 * math.sin(p) - 0.18 * max(0, math.cos(p)), 0, 0)
            q[n[0] + "l" + n[1:]] = (0.90 * max(0, math.cos(p)), 0, 0)
        return q

    def stand(q, pitch):
        """Thân chúi / ngửa `pitch` mà bốn chân vẫn thẳng đứng"""
        for n in ("fu.l", "fu.r", "bu.l", "bu.r"):
            r = q.get(n, (0, 0, 0))
            q[n] = (r[0] - pitch, *r[1:])
        return q

    def toss(t):
        # gằm đầu xuống, húc tới và hất ngà ngược lên trời
        h = track(t, (0, 0), (0.35, 1), (0.6, -1), (0.75, -0.85), (1, 0))
        z = track(t, (0, 0), (0.35, -0.6), (0.6, 1), (0.75, 0.9), (1, 0))
        up = max(0, -h)
        pitch = 0.10 * max(0, h) - 0.30 * up
        q = {"root": (pitch, 0, 0, 0, 0, 0.24 * z), "body": (0.06 * h, 0, 0), "head": (-0.10 + 0.55 * max(0, h) - 0.52 * up, 0, 0.06 * h), "jaw": (0.10 + 0.42 * up, 0, 0), "ear.l": (0, 0, -0.35 * h), "ear.r": (0, 0, 0.35 * h), "tail": (-0.5 * up, 0, 0), "tail2": (-0.4 * up, 0, 0),
             "fu.l": (-0.65 * up, 0, 0), "fu.r": (-0.45 * up, 0, 0), "fl.l": (0.95 * up, 0, 0), "fl.r": (0.75 * up, 0, 0), "bu.l": (0.22 * z, 0, 0), "bu.r": (0.22 * z, 0, 0)}
        return stand(q, pitch)

    def roar(t):
        # cào đất hai nhịp, ngửa đầu rống, rồi về thế đứng
        paw = math.sin(min(1, t / 0.36) * TAU * 2) if t < 0.36 else 0
        dig = max(0, math.sin(min(1, t / 0.36) * math.pi)) if t < 0.36 else 0
        up = track(t, (0.36, 0), (0.50, 1), (0.82, 1), (1, 0))
        shake = math.sin(t * 60) * (0.46 < t < 0.84)
        pitch = 0.08 * dig - 0.16 * up
        q = {"root": (pitch, 0, 0.02 * shake, 0, 0, -0.06 * up), "body": (-0.05 * up, 0, 0), "head": (-0.10 + 0.30 * dig - 0.52 * up, 0.05 * shake, 0.06 * shake), "jaw": (0.08 + 0.62 * up, 0, 0), "ear.l": (0, 0, -0.45 * up), "ear.r": (0, 0, 0.45 * up), "tail": (-0.6 * up, 0.1 * shake, 0), "tail2": (-0.4 * up, 0, 0),
             "fu.r": (-0.95 * dig * max(0, paw) + 0.55 * dig * max(0, -paw), 0, 0), "fl.r": (0.95 * dig * max(0, paw) + 0.2 * dig, 0, 0)}
        return stand(q, pitch)

    def die(t):
        # khuỵu gối trước, khuỵu gối sau rồi đổ nghiêng
        a, b, r = ease(0.02, 0.26, t), ease(0.16, 0.42, t), ease(0.40, 0.80, t)
        bump = 0.06 * math.sin(min(1, max(0, (t - 0.80) / 0.2)) * math.pi)
        q = {"root": (0.30 * (a - b) * (1 - r), 0.20 * r, 1.42 * r, 0, bump, 0), "head": (-0.10 + 0.40 * a * (1 - r) - 0.10 * r, 0, -0.16 * r), "jaw": (0.12 + 0.35 * r, 0, 0), "ear.l": (0, 0, -0.4 * a), "ear.r": (0, 0, 0.4 * a), "tail": (0.5 * a, 0, 0.3 * r), "tail2": (0.4 * a, 0, 0)}
        for s, L in ((1, "l"), (-1, "r")):
            fold = a * (1 - r)
            q["fu." + L] = (-1.05 * fold - 0.35 * r, 0, (0.26 if s < 0 else -0.14) * r)
            q["fl." + L] = (1.95 * fold + 0.30 * r, 0, 0)
            fold = b * (1 - r)
            q["bu." + L] = (-1.00 * fold + 0.30 * r, 0, (0.26 if s < 0 else -0.14) * r)
            q["bl." + L] = (1.90 * fold + 0.25 * r, 0, 0)
        return q

    return J, {"walk": (1.0, stick(J, [trot(i / 12) for i in range(12)])), "attack": (0.8, stick(J, [toss(i / 9) for i in range(10)])), "roar": (1.6, stick(J, [roar(i / 16) for i in range(17)])), "death": (1.3, stick(J, [die(i / 10) for i in range(11)], True))}, 1.62


def on_ground(geo, color, y):
    """Bản xem trước có mặt đất đúng màu bản đồ (không ghi vào GLB)"""
    g = {k: list(v) for k, v in geo.items()}
    n = len(g["P"])
    g["P"] += [(-9, y, -9), (9, y, -9), (9, y, 9), (-9, y, 9)]
    g["C"] += [tuple(int(math.sqrt(x) * 255) for x in lin(color))] * 4
    g["G"] += [0.0] * 4
    g["J"] += [len(g["joints"])] * 4
    g["joints"].append(("dat", None, (0, 0, 0)))
    g["I"] += [n, n + 2, n + 1, n, n + 3, n + 2]
    return g


LAVA_BG, GRASS = "#8f6a72", "#9bd84e"

for name, make, wide, bg in (("quy-lua", imp, 1.75, LAVA_BG), ("bo-giap", beetle, 2.3, LAVA_BG), ("qua-lua", crow, 2.5, LAVA_BG), ("heo-chua", boar, 2.0, GRASS)):
    if ONLY and ONLY != name:
        continue
    parts.clear()
    SOFT.clear()
    joints, clips, height = make()
    assert len(joints) <= 20
    geo = save(os.path.join(OUT, name + ".glb"), name, parts, joints, clips, dict(height=height), reach=0.35, floor=0.5)
    print("  ", len(joints), "khớp;", "; ".join(f"{k} {sec}s thấp nhất {min(low(joints, q) for q in keys):.3f}…{max(low(joints, q) for q in keys):.3f}" for k, (sec, keys) in clips.items()))
    if SHOTS:
        geo = on_ground(geo, bg, -0.45 if name == "qua-lua" else -0.004)
        c = (0, height * 0.55, 0.05)
        rest = {} if name == "qua-lua" else clips["walk"][1][1]
        look = lambda tag, items, views, size: shoot(os.path.join(SHOTS, f"{name}-{tag}"), items, views, size, height * wide, c, bg=(0.62, 0.66, 0.74))
        look("a", [(geo, rest)], [("truoc", 0, 0.2), ("cheo", 0.7, 0.35), ("ben", 1.57, 0.15), ("sau", 2.6, 0.7), ("game", 0.4, 0.85)], 640)
        for k, (sec, keys) in clips.items():
            n = len(keys)
            at = [round(i * n / 6) for i in range(6)] if k == "walk" else [round(i * (n - 1) / 5) for i in range(6)]
            look(k, [(geo, keys[i]) for i in at], [("ben", 1.2, 0.18), ("game", 0.4, 0.85)], 300)
