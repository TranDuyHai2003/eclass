"""
Dựng quái bản đồ dung nham và trùm đồng cỏ của game Pháo Đài Pha Lê bằng Blender chạy nền (docs/ai-reviews/phao-dai/PLAN-do-hoa-moi.md):
quy-lua "Quỷ Lửa", bo-giap "Bọ Giáp Dung Nham", qua-lua "Quạ Lửa", heo-chua "Heo Rừng Chúa". Thiết kế riêng của dự án.

  blender -b --python-use-system-env --python scripts/phao-dai-quai-lua.py -- public/games/phao-dai/chars [thư-mục-ảnh] [quy-lua|bo-giap|qua-lua|heo-chua]

Mỗi con là các khối cứng gắn vào khớp; động tác ghi trong extras.clips (xem scripts/phao-dai-quai.py).
Trong các tư thế có `stick`, dy của khớp gốc là độ cao của điểm thấp nhất so với mặt đất (bàn chân không bao giờ lún).
"""
import math
import os
import random
import sys

import bmesh
import numpy as np
from mathutils import Euler, Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from phao_dai_blender import add, ball, closed, lin, loft, mirror, mix, paint, parts, rock, save, shoot, tree, tuft  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1 :]
OUT = ARGS[0]
SHOTS = ARGS[1] if len(ARGS) > 1 else None
ONLY = ARGS[2] if len(ARGS) > 2 else None
TAU = math.tau
SUN = Vector((-0.45, 0.7, 0.55)).normalized()

FIRE, FIRE_MID, FIRE_HOT = lin("#ff4a0a"), lin("#ff8c14"), lin("#ffe45c")


# ───────── đồ nghề riêng ─────────


def spike(bone, base, tip, r, c0, c1=None, sides=3, glow=0.0, squash=1.0, up=(0, 0, 1)):
    """Vuốt, răng, gai: chóp nhọn ít cạnh"""
    base, tip = Vector(base), Vector(tip)
    t = (tip - base).normalized()
    a = t.cross(Vector(up))
    if a.length < 0.1:
        a = t.cross(Vector((1, 0, 0)))
    a.normalize()
    b = t.cross(a)
    v = [base + a * math.cos(k / sides * TAU) * r + b * math.sin(k / sides * TAU) * r * squash for k in range(sides)] + [tip]
    c1 = c0 if c1 is None else c1
    p = closed(add(bone, "stone", v, [[k, (k + 1) % sides, sides] for k in range(sides)] + [list(range(sides))[::-1]], [c1] * sides + [c0]))
    p["glow"] = glow
    return paint(p, lambda q, n, c: c * (0.85 + 0.3 * max(0, n.dot(SUN))))


def drape(bone, t, polys, lift, color, glow=0.0, view=(0, 0, 1), org=(0, 0, 0)):
    """Dán các đa giác phẳng (u ngang, v cao) lên mặt khối `t`, nhìn từ hướng `view`: mắt, miệng, vết nứt"""
    view, org = Vector(view).normalized(), Vector(org)
    right = Vector((0, 1, 0)).cross(view).normalized()
    up = view.cross(right)
    v, f = [], []
    for poly in polys:
        area = sum(poly[i][0] * poly[(i + 1) % len(poly)][1] - poly[(i + 1) % len(poly)][0] * poly[i][1] for i in range(len(poly)))
        f.append([len(v) + i for i in range(len(poly))][:: 1 if area > 0 else -1])
        for u, w in poly:
            o = org + right * u + up * w
            h = t.ray_cast(o + view * 6, -view)[0]
            v.append((h if h is not None else o) + view * lift)
    p = add(bone, "stone", v, f, [color] * len(f))
    p["glow"] = glow
    return p


def ribbon(lo, hi):
    """Dải nối hai đường cùng số điểm → các tứ giác cho drape()"""
    return [[lo[i], lo[i + 1], hi[i + 1], hi[i]] for i in range(len(lo) - 1)]


def flame(bone, path, radii, sides=5, hot=FIRE_HOT, mid=FIRE_MID, end=FIRE, glow=1.0):
    """Ngọn lửa tự sáng: gốc vàng, ngọn đỏ cam, mỗi mặt một sắc"""
    p = loft(bone, path, radii, sides, mid, smooth=0, glow=glow, up=(0.3, 0, 1))
    a, b = Vector(path[0]), Vector(path[-1])
    d = b - a

    def tone(q, n, c):
        k = (q - a).dot(d) / d.length_squared
        k += 0.16 * n.dot(Vector((0.8, -0.3, -0.3)))
        return (mix(hot, mid, k * 2.2) if k < 0.45 else mix(mid, end, (k - 0.45) * 2.4)) * (0.9 + 0.2 * n.dot(SUN))

    return paint(p, tone)


def crust(bone, center, radii, count, seed, gap, rise, base, edge, keep, bump=0.05, squeeze=0.25):
    """Vỏ nứt: ô Voronoi trên khối bầu dục, mỗi ô là một tấm đá vát cạnh nhô lên, khe giữa các tấm lộ lớp dung nham bên dưới"""
    rng = random.Random(seed)
    bm = bmesh.new()
    for i in range(count):
        y = 1 - 2 * (i + 0.5) / count
        a = i * 2.399963 + rng.uniform(-squeeze, squeeze)
        y = max(-0.99, min(0.99, y + rng.uniform(-squeeze, squeeze) * 0.3))
        r = math.sqrt(1 - y * y)
        bm.verts.new((math.cos(a) * r, y, math.sin(a) * r))
    bmesh.ops.convex_hull(bm, input=bm.verts)
    bm.normal_update()
    C, R = Vector(center), Vector(radii)
    at = lambda d, h: C + Vector((d.x * R.x, d.y * R.y, d.z * R.z)) + Vector((d.x / R.x, d.y / R.y, d.z / R.z)).normalized() * h
    v, f, c = [], [], []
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
        m, n0 = len(ring), len(v)
        inset = lambda x, g: (x + (d - x).normalized() * min(g, (d - x).length * 0.6)).normalized()
        tone = rng.uniform(0.85, 1.15)
        v += [at(inset(x, gap), -0.015) for x in ring] + [at(inset(x, gap + 0.10), rise) for x in ring] + [at(d, rise + bump * rng.uniform(0.5, 1.4))]
        for i in range(m):
            j = (i + 1) % m
            f += [[n0 + i, n0 + j, n0 + m + j, n0 + m + i], [n0 + m + i, n0 + m + j, n0 + 2 * m]]
            c += [edge * tone, base * tone]
    bm.free()
    p = closed(add(bone, "stone", v, f, c))
    return paint(p, lambda q, n, col: col * (0.8 + 0.5 * max(0, n.dot(SUN))))


def blade(bone, base, tip, width, c0, c1=None, normal=(0, 1, 0), fat=0.45, thick=0.008, split=0.5, glow=(0.0, 1.0), ridge=0.0):
    """Lông vũ / lá: hai mặt mỏng, gốc màu c0, ngọn màu c1 (ngọn có thể tự sáng)"""
    base, tip = Vector(base), Vector(tip)
    t = (tip - base).normalized()
    s = t.cross(Vector(normal)).normalized()
    n = s.cross(t).normalized()
    cut = max(split, 0.05)
    w_at = lambda k: (0.5 + 0.5 * k / fat if k < fat else (1 - k) / (1 - fat)) * width / 2

    def half(ks, col, g):
        v, f, c = [], [], []
        for side in (1, -1):
            n0 = len(v)
            for k in ks:
                m = base.lerp(tip, k) + n * side * thick
                w = w_at(k)
                v += [m - s * w, m + s * w] if w > 1e-6 else [m]
            for i in range(len(ks) - 1):
                a = n0 + i * 2
                q = [a, a + 1, a + 3, a + 2] if w_at(ks[i + 1]) > 1e-6 else [a, a + 1, a + 2]
                nn = (v[q[1]] - v[q[0]]).cross(v[q[2]] - v[q[0]])
                f.append(q if nn.dot(n) * side > 0 else q[::-1])
                kk = (ks[i] + ks[i + 1]) / 2
                c.append(col(kk) * (1 if side > 0 else 0.82))
        p = add(bone, "stone", v, f, c)
        p["glow"] = g
        return p

    if c1 is None:
        return half([0, fat, 1], lambda k: c0 * (0.85 + 0.4 * k), glow[0])
    ks = sorted({0.0, cut} | ({fat} if fat < cut else set()))
    half(ks, lambda k: c0, glow[0])
    ks = sorted({cut, 1.0} | ({fat} if fat > cut else set()) | {cut + (1 - cut) * 0.5})
    return half(ks, lambda k: mix(c1[0], c1[1], (k - cut) / (1 - cut)), glow[1])


def mats(J, q):
    """Ma trận từng khớp ở tư thế q"""
    ms = {}
    for n, up, at in J:
        r = (*q.get(n, ()), *(0,) * (6 - len(q.get(n, ()))))
        at = Vector(at)
        m = Matrix.Translation(at + Vector(r[3:])) @ Euler(r[:3], "XYZ").to_matrix().to_4x4() @ Matrix.Translation(-at)
        ms[n] = m if up is None else ms[up] @ m
    return ms


def soft(n0, bones=()):
    """Phần nhô ra (sừng, ngà, bờm, đuôi): lúc nằm chết được cắm xuống đất, không đội cả thân lên"""
    for i, p in enumerate(parts):
        if i >= n0 or p["bone"] in bones:
            p["soft"] = True


def low(J, q, hard=False):
    ms = mats(J, q)
    return min((ms[p["bone"]] @ v).y for p in parts if not (hard and p.get("soft")) for v in p["v"])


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
    SKIN, HI, DK = lin("#fb5426"), lin("#ff9a48"), lin("#b8242a")
    HORN, HORN_HI = lin("#4a2434"), lin("#e9b48a")
    MOUTH, TEETH = lin("#3a0a10"), lin("#fff3d8")
    skin = lambda q, n, c: mix(SKIN, HI, n.y * 0.75) if n.y > 0 else mix(SKIN, DK, -n.y * 1.2)

    # đầu to, cằm nhọn, gò má rộng
    head = loft("head", [(0, 0.72, 0.07), (0, 0.79, 0.05), (0, 0.91, 0.03), (0, 1.05, 0.02), (0, 1.19, 0.0), (0, 1.29, -0.02), (0, 1.32, -0.03)], [(0.09, 0.08), (0.20, 0.19), (0.315, 0.275), (0.35, 0.30), (0.30, 0.27), (0.18, 0.17), 0.05], 10, skin, smooth=40, up=(0, 0, 1))
    t = tree(head)
    us = [-0.22, -0.13, 0, 0.13, 0.22]
    hi, lo = [0.955, 0.905, 0.89, 0.905, 0.955], [0.935, 0.825, 0.79, 0.825, 0.935]
    drape("head", t, ribbon(list(zip(us, lo)), list(zip(us, hi))), 0.02, MOUTH)
    drape("head", t, [[(x - 0.035, 0.905 + abs(x) * 0.15), (x + 0.035, 0.905 + abs(x) * 0.15), (x * 1.03, 0.845 + abs(x) * 0.25)] for x in (-0.145, -0.075, 0, 0.075, 0.145)], 0.035, TEETH)
    drape("head", t, [[(x - 0.03, 0.797 + abs(x) * 0.3), (x + 0.03, 0.797 + abs(x) * 0.3), (x, 0.845 + abs(x) * 0.25)] for x in (-0.11, -0.037, 0.037, 0.11)], 0.034, TEETH * 0.9)
    spike("head", (0, 0.965, 0.28), (0, 0.975, 0.375), 0.04, HI, HI, 4)

    def face(s, _):
        m = lambda ps: [[(s * u, w) for u, w in ps]]
        drape("head", t, m([(0.035, 1.02), (0.11, 0.95), (0.24, 0.975), (0.285, 1.11), (0.16, 1.11)]), 0.018, DK * 0.45)
        drape("head", t, m([(0.06, 1.025), (0.12, 0.97), (0.225, 0.99), (0.26, 1.09), (0.16, 1.085)]), 0.030, lin("#ffc01e"), 1.0)
        drape("head", t, m([(0.11, 1.02), (0.15, 0.99), (0.20, 1.005), (0.205, 1.055), (0.15, 1.055)]), 0.038, lin("#fffbd0"), 1.0)
        tuft("head", (s * 0.02, 1.055, 0.325), (s * 0.31, 1.185, 0.20), 0.05, 0.05, DK, SKIN, normal=(0, 0.6, 1))
        n0 = len(parts)
        # tai nhọn
        loft("head", [(s * 0.29, 1.00, -0.02), (s * 0.42, 1.06, -0.06), (s * 0.60, 1.17, -0.14)], [(0.05, 0.085), (0.045, 0.085), 0.004], 4, skin, smooth=0)
        # sừng cong khoằm
        loft("head", [(s * 0.17, 1.22, 0.10), (s * 0.31, 1.33, 0.13), (s * 0.405, 1.47, 0.12), (s * 0.40, 1.60, 0.10), (s * 0.33, 1.70, 0.10)], [0.085, 0.08, 0.063, 0.042, 0.004], 6, lambda q, n, c: mix(HORN, HORN_HI, (q.y - 1.36) * 2.6) * (0.85 + 0.35 * max(0, n.dot(SUN))), smooth=0, up=(0, 0, 1))
        soft(n0)

    mirror(face)

    # tóc lửa: hai khớp để lập loè
    for path, r, bone in (
        ([(0, 1.20, 0.10), (0.02, 1.33, 0.17), (0.0, 1.45, 0.14), (-0.05, 1.55, 0.06), (-0.02, 1.67, 0.03)], [0.10, 0.125, 0.095, 0.05, 0.004], "hair"),
        ([(0.09, 1.20, 0.02), (0.17, 1.32, 0.05), (0.17, 1.45, 0.0), (0.12, 1.55, -0.05), (0.17, 1.70, -0.08)], [0.10, 0.115, 0.09, 0.05, 0.004], "hair"),
        ([(-0.09, 1.20, 0.02), (-0.18, 1.31, 0.04), (-0.20, 1.42, -0.02), (-0.15, 1.50, -0.08), (-0.20, 1.62, -0.12)], [0.10, 0.115, 0.09, 0.05, 0.004], "hair"),
        ([(0, 1.16, -0.08), (0, 1.36, -0.12), (0.03, 1.56, -0.16), (-0.04, 1.74, -0.24), (0.04, 1.96, -0.28)], [0.14, 0.18, 0.135, 0.07, 0.004], "hair2"),
        ([(0.10, 1.10, -0.18), (0.16, 1.22, -0.29), (0.15, 1.35, -0.37), (0.08, 1.45, -0.47), (0.12, 1.60, -0.56)], [0.11, 0.135, 0.10, 0.055, 0.004], "hair2"),
        ([(-0.10, 1.08, -0.18), (-0.17, 1.18, -0.28), (-0.17, 1.28, -0.38), (-0.10, 1.37, -0.46), (-0.15, 1.48, -0.58)], [0.11, 0.135, 0.10, 0.055, 0.004], "hair2"),
    ):
        flame(bone, path, r, 4 if len(path) > 4 and bone == "hair" else 5)

    # thân nhỏ, bụng sáng
    belly = lambda q, n, c: mix(skin(q, n, c), lin("#ffb05a"), (n.z - 0.45) * 1.6) if q.y < 0.70 else skin(q, n, c)
    loft("chest", [(0, 0.33, 0), (0, 0.39, 0), (0, 0.50, 0.015), (0, 0.62, 0.01), (0, 0.71, 0), (0, 0.79, 0.01)], [0.09, (0.15, 0.13), (0.155, 0.145), (0.19, 0.15), (0.16, 0.12), 0.075], 8, belly, smooth=40, up=(0, 0, 1))

    def limbs(s, L):
        loft("arm." + L, [(s * 0.15, 0.69, 0), (s * 0.23, 0.655, 0), (s * 0.33, 0.52, 0.0)], [0.06, 0.068, 0.048], 5, skin, smooth=30)
        loft("fore." + L, [(s * 0.315, 0.54, 0.0), (s * 0.36, 0.45, 0.05), (s * 0.375, 0.36, 0.11)], [0.046, 0.062, 0.05], 5, lambda q, n, c: mix(SKIN, DK, (0.50 - q.y) * 5) * (1 + 0.3 * n.y), smooth=30)
        # bàn tay to, vuốt sáng
        ball("fore." + L, "stone", (s * 0.375, 0.31, 0.14), (0.10, 0.10, 0.09), DK * 1.2, DK * 1.2, 6, 4)
        for k in (-1, 0, 1):
            spike("fore." + L, (s * 0.375 + k * 0.065, 0.26, 0.18), (s * 0.375 + k * 0.09, 0.135, 0.27), 0.042, HORN_HI, TEETH)
        loft("leg." + L, [(s * 0.085, 0.43, 0), (s * 0.115, 0.36, 0.015), (s * 0.12, 0.22, 0.03)], [0.085, 0.09, 0.055], 5, skin, smooth=30, up=(0, 0, 1))
        loft("shin." + L, [(s * 0.12, 0.25, 0.03), (s * 0.12, 0.15, 0.0), (s * 0.12, 0.05, -0.01)], [0.052, 0.054, 0.048], 5, lambda q, n, c: mix(DK, SKIN, (q.y - 0.05) * 5), smooth=30, up=(0, 0, 1))
        loft("shin." + L, [(s * 0.12, 0.045, -0.07), (s * 0.12, 0.055, 0.03), (s * 0.125, 0.04, 0.12)], [(0.05, 0.045), (0.075, 0.055), (0.07, 0.035)], 6, DK * 1.15)
        for k in (-1, 1):
            spike("shin." + L, (s * 0.125 + k * 0.037, 0.035, 0.11), (s * 0.125 + k * 0.045, 0.01, 0.20), 0.032, HORN_HI, TEETH)

    mirror(limbs)
    # đuôi mũi tên
    loft("tail", [(0, 0.40, -0.10), (0, 0.36, -0.22), (0, 0.40, -0.34)], [0.05, 0.036, 0.032], 5, skin, smooth=30)
    loft("tail2", [(0, 0.39, -0.32), (0, 0.50, -0.44), (0, 0.66, -0.47)], [0.034, 0.030, 0.026], 5, skin, smooth=30)
    closed(add("tail2", "stone", [(0, 0.64, -0.47), (0.12, 0.64, -0.49), (0, 0.90, -0.50), (-0.12, 0.64, -0.49), (0, 0.70, -0.435), (0, 0.70, -0.53)], [[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4], [1, 0, 5], [2, 1, 5], [3, 2, 5], [0, 3, 5]], [FIRE, FIRE_MID, FIRE_HOT, FIRE, FIRE, FIRE_MID, FIRE_MID, FIRE]))["glow"] = 1.0
    soft(len(parts), ("hair", "hair2", "tail", "tail2"))

    J = [("root", None, (0, 0.40, 0)), ("chest", "root", (0, 0.42, 0)), ("head", "chest", (0, 0.76, 0.0)), ("hair", "head", (0, 1.22, 0.04)), ("hair2", "head", (0, 1.16, -0.12)), ("tail", "root", (0, 0.40, -0.10)), ("tail2", "tail", (0, 0.39, -0.33))]
    for s, L in ((1, "l"), (-1, "r")):
        J += [("arm." + L, "chest", (s * 0.19, 0.68, 0)), ("fore." + L, "arm." + L, (s * 0.32, 0.53, 0)), ("leg." + L, "root", (s * 0.10, 0.40, 0)), ("shin." + L, "leg." + L, (s * 0.12, 0.235, 0.03))]

    def fire(a, k=1.0):
        return {"hair": (-0.16 * k + 0.13 * math.sin(2 * a), 0.10 * math.sin(a), 0.13 * math.sin(a + 0.5), 0, 0.03 * math.sin(2 * a + 1), 0),
                "hair2": (-0.30 * k + 0.16 * math.sin(2 * a + 2.0), 0, 0.16 * math.sin(a + 2.2), 0, 0.04 * math.sin(2 * a + 2.5), 0)}

    def run(t):
        a = t * TAU
        sn = math.sin(a)
        q = {"root": (0.16, 0.12 * sn, 0.05 * math.cos(a), 0, 0.075 * abs(math.cos(a)), 0), "chest": (0.14, -0.26 * sn, 0), "head": (-0.62 + 0.06 * math.sin(2 * a), 0.14 * sn, 0.06 * math.cos(a)),
             "tail": (-0.1 + 0.15 * math.sin(2 * a), 0.35 * sn, 0), "tail2": (0.2 * math.sin(2 * a - 1), 0.35 * math.sin(a - 0.8), 0), **fire(a)}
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
        return {"root": (0.10 + 0.22 * lunge, 0, 0, 0, 0.05 * u, 0.14 * lunge), "chest": (0.06 + 0.20 * d - 0.15 * u, -0.55 * u + 0.75 * d, 0), "head": (-0.40 - 0.25 * d + 0.1 * u, 0.40 * u - 0.45 * d, 0.14 * w),
                "arm.r": (-0.55 + 0.45 * u - 0.75 * d, 0, -0.30 - 1.35 * u + 0.35 * d), "fore.r": (-0.75 + 0.25 * u + 0.45 * d, 0, 0), "arm.l": (-0.55 - 0.5 * u + 1.2 * d, 0, 0.30 + 0.45 * d), "fore.l": (-0.75, 0, 0),
                "leg.l": (-0.15 - 0.5 * lunge, 0, 0.10), "shin.l": (0.25 + 0.2 * d, 0, 0), "leg.r": (-0.05 + 0.45 * lunge, 0, -0.10), "shin.r": (0.25, 0, 0),
                "tail": (0.1, 0.5 * w, 0), "tail2": (0, 0.5 * w, 0), **fire(t * TAU, 1 + lunge)}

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
    OB, ED, DK = lin("#4b465a"), lin("#a79db8"), lin("#2d2937")
    stone = lambda q, n, c: mix(OB * 0.75, ED, 0.15 + 0.75 * max(0, n.dot(SUN)))

    # lớp dung nham sáng bên dưới, mai nứt thành tấm bên trên
    C, R = (0, 0.46, -0.16), (0.58, 0.52, 0.64)
    rng = random.Random(4)
    core = loft("shell", [(0, C[1] + R[1] * y, C[2]) for y in (0.0, 0.30, 0.66, 0.96)], [(R[0] * k, R[2] * k) for k in (0.975, 0.935, 0.735, 0.22)], 12, FIRE, smooth=0, glow=1.0, up=(0, 0, 1))
    paint(core, lambda q, n, c: mix(FIRE, lin("#ffb52a"), rng.uniform(0.0, 1.0) * (0.35 + n.y)))
    crust("shell", C, R, 36, 11, 0.05, 0.04, OB, ED, lambda d: d.y > -0.05 and d.z < 0.86)
    # viền mai và bụng
    loft("shell", [(0, 0.33, C[2]), (0, 0.39, C[2]), (0, 0.485, C[2])], [(0.50, 0.55), (0.615, 0.675), (0.585, 0.645)], 12, stone, smooth=0, up=(0, 0, 1))
    belly = rock("root", (0, 0.33, -0.14), (0.46, 0.15, 0.54), 11, 5, 0, base=DK, edge=DK)
    paint(belly, lambda q, n, c: mix(DK, OB, 0.3 - n.y * 0.7))
    us = [-0.40, -0.26, -0.12, 0.02, 0.16, 0.30]
    drape("root", tree(belly), ribbon([(0.03 * (-1) ** i - 0.022, u) for i, u in enumerate(us)], [(0.03 * (-1) ** i + 0.022, u) for i, u in enumerate(us)]), 0.012, FIRE_MID, 1.0, view=(0, -1, -0.02), org=(0, 0.3, 0))

    # ngực trước và đầu
    collar = rock("head", (0, 0.50, 0.46), (0.40, 0.31, 0.24), 12, 21, 0.018, base=OB, edge=ED)
    skull = rock("head", (0, 0.41, 0.70), (0.30, 0.24, 0.24), 11, 24, 0.016, base=OB * 1.1, edge=ED)
    t = tree(collar, skull)
    # vết nứt chạy ngang ngực trước
    for s in (1, -1):
        us = [(0.0, 0.12), (0.07, 0.06), (0.15, 0.10), (0.24, 0.02), (0.31, 0.04)]
        for lift, k, col in ((0.014, 1.0, FIRE), (0.022, 0.45, FIRE_HOT)):
            w = [0.030, 0.032, 0.028, 0.024, 0.004]
            drape("head", t, ribbon([(s * u, v - b * k) for (u, v), b in zip(us, w)], [(s * u, v + b * k) for (u, v), b in zip(us, w)]), lift, col, 1.0, view=(0, 0.8, 0.6), org=(0, 0.62, 0.50))
    n0 = len(parts)
    # sừng lớn cong lên, sống sừng rực lửa
    horn = [(0, 0.46, 0.80), (0, 0.56, 1.02), (0, 0.76, 1.15), (0, 1.00, 1.17), (0, 1.26, 1.08)]
    loft("head", horn, [(0.13, 0.12), (0.105, 0.10), (0.085, 0.08), (0.058, 0.055), 0.004], 6, lambda q, n, c: mix(stone(q, n, c), FIRE, (q.y - 0.86) * 2.5), smooth=0)
    flame("head", [(0, 0.93, 1.175), (0, 1.12, 1.16), (0, 1.36, 1.05)], [0.066, 0.052, 0.004], 5, FIRE, FIRE_MID, FIRE_HOT)
    flame("head", [(0, 0.60, 0.97), (0, 0.80, 1.07), (0, 1.00, 1.12)], [(0.028, 0.05), (0.034, 0.05), (0.02, 0.03)], 4, FIRE, FIRE_MID, FIRE_MID)
    # sừng phụ trên vai
    spike("head", (0, 0.70, 0.50), (0, 0.98, 0.66), 0.10, OB, ED, 5)
    soft(n0)

    def face(s, _):
        drape("head", t, [[(s * u, w) for u, w in ((0.07, 0.46), (0.12, 0.37), (0.25, 0.37), (0.32, 0.47), (0.22, 0.56), (0.11, 0.55))]], 0.012, DK * 0.35)
        ball("head", "stone", (s * 0.19, 0.46, 0.885), (0.085, 0.068, 0.065), FIRE_MID, FIRE_HOT, 7, 4)["glow"] = 1.0
        tuft("head", (s * 0.07, 0.52, 0.93), (s * 0.34, 0.63, 0.80), 0.05, 0.05, OB, ED, normal=(0, 0.5, 1))
        # càng hàm
        loft("head", [(s * 0.10, 0.29, 0.82), (s * 0.17, 0.25, 0.98), (s * 0.06, 0.24, 1.08)], [0.05, 0.042, 0.004], 5, stone, smooth=0)

    mirror(face)

    J = [("root", None, (0, 0.36, 0)), ("shell", "root", (0, 0.36, -0.1)), ("head", "root", (0, 0.44, 0.36))]
    legs = []
    for s, L in ((1, "l"), (-1, "r")):
        for i, (z, yaw) in enumerate(((0.30, 0.62), (-0.08, 0.0), (-0.46, -0.65))):
            n = f"{L}{i}"
            d = Vector((s * math.cos(yaw), 0, math.sin(yaw)))
            at = Vector((s * 0.34, 0.33, z))
            knee, foot = at + d * 0.35 + Vector((0, 0.12, 0)), at + d * 0.47 - Vector((0, 0.33, 0))
            loft("u" + n, [at, at.lerp(knee, 0.55) + Vector((0, 0.015, 0)), knee], [0.085, 0.10, 0.085], 5, stone, smooth=0)
            ball("f" + n, "stone", knee + d * 0.005, (0.082, 0.082, 0.082), FIRE, FIRE_MID, 6, 4)["glow"] = 1.0
            loft("f" + n, [knee + d * 0.03 + Vector((0, 0.05, 0)), knee.lerp(foot, 0.35) + d * 0.05, knee.lerp(foot, 0.72) + d * 0.02, foot], [0.07, 0.105, 0.085, 0.03], 5, stone, smooth=0, up=tuple(d))
            spike("f" + n, foot + d * 0.0 + Vector((0, 0.07, 0)), foot + d * 0.15, 0.05, DK, ED, 4)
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


def crow():
    CH, HI, DK = lin("#454052"), lin("#8d84a0"), lin("#29253a")
    BEAK, BEAK_HI = lin("#6a5a62"), lin("#c9a78c")
    EMBER = (lin("#f0360c"), lin("#ffc233"))
    feather = lambda q, n, c: mix(CH * 0.8, HI, max(0, n.dot(SUN)) * 0.75)

    loft("body", [(0, 0.60, -0.40), (0, 0.61, -0.28), (0, 0.61, -0.08), (0, 0.63, 0.12), (0, 0.70, 0.27), (0, 0.76, 0.36)], [0.07, (0.16, 0.13), (0.245, 0.225), (0.25, 0.245), (0.20, 0.20), 0.14], 9, feather, smooth=0)
    # đầu to, lông cổ xù
    head = loft("head", [(0, 0.84, 0.20), (0, 0.86, 0.27), (0, 0.86, 0.42), (0, 0.84, 0.56), (0, 0.82, 0.63)], [0.12, (0.205, 0.19), (0.235, 0.21), (0.185, 0.16), (0.09, 0.08)], 9, feather, smooth=0)
    for i in range(7):
        a = (i - 3) / 3 * 2.2
        d = Vector((math.sin(a), math.cos(a) * 0.95, 0))
        o = Vector((0, 0.80, 0.22))
        tuft("head", o + d * 0.14, o + d * 0.31 + Vector((0, -0.02, -0.16)), 0.085, 0.04, CH, HI, normal=tuple(d))
    # mào than hồng
    for x, L in ((0, 0.26), (0.085, 0.17), (-0.085, 0.17)):
        flame("head", [(x * 0.7, 0.98, 0.42), (x * 1.4, 1.06, 0.32), (x * 1.7, 1.08, 0.18), (x * 2.2, 1.06 + L * 0.35, 0.10 - L)], [(0.03, 0.035), (0.055, 0.055), (0.048, 0.045), 0.004], 4, lin("#ffc233"), FIRE_MID, lin("#f0360c"))
    # mỏ lớn khoằm
    beak = lambda q, n, c: mix(BEAK, BEAK_HI, max(0, n.dot(SUN)))
    loft("head", [(0, 0.835, 0.52), (0, 0.84, 0.63), (0, 0.81, 0.75), (0, 0.73, 0.83)], [(0.12, 0.095), (0.105, 0.085), (0.066, 0.06), 0.004], 6, beak, smooth=0)
    loft("jaw", [(0, 0.755, 0.52), (0, 0.735, 0.63), (0, 0.715, 0.72)], [(0.085, 0.035), (0.065, 0.03), 0.004], 5, lambda q, n, c: BEAK * (0.75 + 0.3 * n.y), smooth=0)
    t = tree(head)

    def side(s, L):
        # mắt rực lửa
        drape("head", t, [[(s * u, w) for u, w in ((-0.10, -0.005), (-0.02, -0.065), (0.08, -0.05), (0.11, 0.035), (0.0, 0.035))]], 0.012, DK * 0.4, view=(s * 0.62, 0.30, 0.72), org=(s * 0.135, 0.885, 0.50))
        drape("head", t, [[(s * u, w) for u, w in ((-0.075, -0.005), (-0.015, -0.048), (0.065, -0.035), (0.085, 0.022), (0.0, 0.022))]], 0.022, lin("#ffcf3a"), 1.0, view=(s * 0.62, 0.30, 0.72), org=(s * 0.135, 0.885, 0.50))
        tuft("head", (s * 0.05, 0.935, 0.60), (s * 0.27, 1.00, 0.40), 0.045, 0.04, DK, HI, normal=(0, 1, 0.3))
        w = lambda x, y, z: Vector((s * x, y, z))
        sh, el, wr = w(0.17, 0.74, 0.08), w(0.54, 0.84, 0.16), w(0.86, 0.86, 0.10)
        # xương cánh có lông ngắn phủ
        loft("wing." + L, [sh, sh.lerp(el, 0.5) + w(0, 0.02, 0.0), el], [(0.085, 0.10), (0.085, 0.075), (0.07, 0.06)], 5, feather, smooth=0)
        loft("tip." + L, [el, el.lerp(wr, 0.6) + w(0, 0.01, 0.02), wr + w(0.08, 0, -0.04)], [(0.072, 0.06), (0.06, 0.045), 0.006], 5, feather, smooth=0)
        # lông cánh trong
        for i in range(5):
            k = i / 4
            b = sh.lerp(el, 0.10 + 0.86 * k) + w(0, -0.012 * (i % 2), -0.03)
            blade("wing." + L, b, b + w(0.03 + 0.12 * k, -0.06, -0.52 - 0.06 * (i % 2)), 0.20, CH * (1.15 if i % 2 else 0.9), EMBER, split=0.70, fat=0.6)
        # lông cánh ngoài xoè như ngón tay, đầu cháy rực
        for i in range(6):
            k = i / 5
            b = el.lerp(wr, 0.08 + 0.92 * k) + w(0, -0.012 * (i % 2), -0.01)
            a = 1.45 - 1.30 * k
            R = 0.58 + 0.20 * k - 0.04 * (i % 2)
            blade("tip." + L, b, b + w(math.cos(a) * R, 0.02 + 0.06 * k, -math.sin(a) * R), 0.145, CH * (1.15 if i % 2 else 0.9), EMBER, split=0.36, fat=0.42)
        # hàng lông phủ sáng hơn
        for i in range(4):
            b = sh.lerp(el, 0.12 + 0.28 * i) + w(0, 0.045, 0.01)
            blade("wing." + L, b, b + w(0.05, -0.035, -0.25), 0.18, HI * 0.8, None)
        for i in range(3):
            b = el.lerp(wr, 0.12 + 0.32 * i) + w(0, 0.04, 0.01)
            a = 1.25 - 0.4 * i
            blade("tip." + L, b, b + w(math.cos(a) * 0.25, -0.02, -math.sin(a) * 0.25), 0.16, HI * 0.8, None)
        # chân co
        loft("foot", [(s * 0.10, 0.45, -0.02), (s * 0.11, 0.35, -0.02)], [0.05, 0.03], 5, DK)
        for k in (-1, 0, 1):
            spike("foot", (s * 0.11 + k * 0.02, 0.35, 0.0), (s * 0.11 + k * 0.055, 0.26, 0.08), 0.024, BEAK_HI, BEAK_HI)

    mirror(side)
    # đuôi xoè rực lửa
    for i in range(5):
        a = (i - 2) * 0.30
        blade("tail", (0, 0.60 - 0.01 * (i % 2), -0.32), (math.sin(a) * 0.62, 0.56, -0.32 - math.cos(a) * (0.62 - 0.03 * abs(i - 2))), 0.19, CH * (1.15 if i % 2 else 0.9), EMBER, split=0.40, fat=0.65)

    # đầu to kiểu hoạt hình
    at = Vector((0, 0.76, 0.24))
    for p in parts:
        if p["bone"] in ("head", "jaw"):
            p["v"] = [at + (q - at) * 1.22 for q in p["v"]]

    soft(len(parts), ("tail", "jaw", "tip.l", "tip.r"))

    J = [("body", None, (0, 0.62, 0)), ("head", "body", (0, 0.76, 0.24)), ("jaw", "head", (0, 0.766, 0.58)), ("tail", "body", (0, 0.60, -0.32)), ("foot", "body", (0, 0.44, -0.02))]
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
    FUR, HI, DK = lin("#8a4f3c"), lin("#c07a56"), lin("#4b2a30")
    PINK, PINK_HI = lin("#e88d86"), lin("#ffc0ae")
    ST, ST_HI, ST_D = lin("#8f8f9a"), lin("#d5d3d6"), lin("#5d5c69")
    MANE, MANE_HI = lin("#2b2438"), lin("#5d4d78")
    LEAF, LEAF_HI = lin("#4fae2c"), lin("#a4e04a")
    VIO, VIO_MID, VIO_HOT = lin("#7a22e0"), lin("#a846ff"), lin("#e2b0ff")
    HOOF, TEETH = lin("#33262c"), lin("#fff0d2")
    fur = lambda q, n, c: mix(FUR, HI, n.y * 0.8) if n.y > 0 else mix(FUR, DK, -n.y * 1.1)
    # lưng phủ lông tối dưới bờm
    back = lambda q, n, c: MANE * 1.15 if n.y > 0.45 else fur(q, n, c)
    CROWN, CROWN_HI = lin("#b9a583"), lin("#fff0cf")
    pale = lambda q, n, c: mix(CROWN * 0.7, CROWN_HI, 0.12 + 0.9 * max(0, n.dot(SUN)))
    stone = lambda q, n, c: mix(ST_D, ST_HI, 0.12 + 0.85 * max(0, n.dot(SUN)))

    def crystal(bone, path, radii, sides=6):
        p = loft(bone, path, radii, sides, VIO, smooth=0, glow=0.85, up=(0, 0, 1))
        a, b = Vector(path[0]), Vector(path[-1])
        L = (b - a).length
        return paint(p, lambda q, n, c: mix(mix(VIO, VIO_MID, (q - a).length / L * 1.2), VIO_HOT, max(0, n.dot(SUN)) ** 1.5 * 0.75))

    def leaf(bone, at, to, w=0.15, normal=(0, 0.6, 0.8), k=0.5):
        blade(bone, at, to, w, mix(LEAF, LEAF_HI, k), None, normal=normal, fat=0.45, thick=0.012)

    # ── thân: vai gù cao, mông thấp ──
    loft("body", [(0, 0.80, -0.98), (0, 0.80, -0.90), (0, 0.83, -0.66), (0, 0.90, -0.30), (0, 0.98, 0.08), (0, 1.00, 0.36), (0, 0.98, 0.56)], [0.18, (0.36, 0.34), (0.49, 0.46), (0.55, 0.53), (0.62, 0.62), (0.56, 0.56), 0.36], 12, back, smooth=35)

    # ── đầu khổng lồ ──
    head = loft("head", [(0, 1.02, 0.40), (0, 1.03, 0.52), (0, 1.03, 0.74), (0, 1.00, 0.96), (0, 0.93, 1.14), (0, 0.87, 1.26)], [0.36, (0.52, 0.49), (0.60, 0.54), (0.54, 0.46), (0.40, 0.335), (0.30, 0.25)], 12, fur, smooth=30)
    snout = loft("head", [(0, 0.87, 1.20), (0, 0.85, 1.38), (0, 0.85, 1.46)], [(0.31, 0.25), (0.265, 0.205), (0.27, 0.21)], 10, lambda q, n, c: mix(HI, PINK, (q.z - 1.2) * 5) * (1 + 0.2 * n.y), smooth=30)
    disc = loft("head", [(0, 0.855, 1.44), (0, 0.855, 1.48), (0, 0.855, 1.555), (0, 0.855, 1.575)], [(0.285, 0.225), (0.335, 0.27), (0.325, 0.26), (0.255, 0.20)], 10, lambda q, n, c: mix(PINK, PINK_HI, n.y * 0.8 + 0.25) if n.y > -0.4 else PINK * 0.75, smooth=0)
    dt = tree(disc)
    ht = tree(head)
    # hàm dưới, răng
    loft("jaw", [(0, 0.60, 0.72), (0, 0.565, 0.95), (0, 0.57, 1.20), (0, 0.60, 1.38)], [(0.32, 0.12), (0.34, 0.12), (0.27, 0.095), (0.15, 0.06)], 8, lambda q, n, c: lin("#8c2a3c") if n.y > 0.6 else mix(DK, FUR, 0.6 + 0.5 * n.y), smooth=30)
    for x in (-0.10, 0, 0.10):
        tuft("jaw", (x, 0.55, 1.16 - abs(x)), (x * 1.5, 0.33, 1.14 - abs(x)), 0.085, 0.06, DK, MANE_HI * 0.8, normal=(0, 0, 1))
    for x in (-0.16, -0.055, 0.055, 0.16):
        spike("jaw", (x, 0.63, 1.335 - abs(x) * 0.35), (x, 0.745, 1.375 - abs(x) * 0.35), 0.042, TEETH, TEETH, 4)

    def face(s, L):
        m = lambda ps: [[(s * u, w) for u, w in ps]]
        drape("head", dt, m([(0.07, 0.80), (0.13, 0.78), (0.175, 0.85), (0.15, 0.93), (0.085, 0.91)]), 0.012, DK * 0.45)
        # hốc mắt sâu, mắt tím rực, mày đá đè xuống
        E = dict(view=(s * 0.35, 0.42, 1), org=(0, 1.16, 0.95))
        drape("head", ht, m([(0.07, -0.02), (0.19, -0.135), (0.40, -0.075), (0.44, 0.12), (0.22, 0.10)]), 0.015, DK * 0.35, **E)
        drape("head", ht, m([(0.11, -0.015), (0.205, -0.10), (0.365, -0.05), (0.395, 0.085), (0.22, 0.07)]), 0.030, lin("#b03cff"), 1.0, **E)
        drape("head", ht, m([(0.18, -0.015), (0.23, -0.06), (0.31, -0.03), (0.305, 0.03), (0.225, 0.033)]), 0.042, lin("#fbe6ff"), 1.0, **E)
        loft("head", [(s * 0.05, 1.27, 1.09), (s * 0.25, 1.36, 1.02), (s * 0.47, 1.44, 0.82)], [(0.05, 0.06), (0.085, 0.085), 0.02], 5, stone, smooth=0)
        # tai
        loft("ear." + L, [(s * 0.40, 1.36, 0.60), (s * 0.56, 1.50, 0.58), (s * 0.76, 1.62, 0.52)], [(0.07, 0.12), (0.065, 0.15), 0.005], 5, lambda q, n, c: PINK * 0.9 if n.z > 0.55 else fur(q, n, c), smooth=0, up=(0, 0, 1))
        # lông má
        for y, z, k in ((1.12, 0.66, 0.30), (0.96, 0.70, 0.34), (0.80, 0.72, 0.30)):
            tuft("head", (s * 0.50, y, z), (s * (0.56 + k * 0.45), y - 0.10, z - k), 0.11, 0.06, FUR, HI, normal=(s * 0.4, 1, 0))
        n0 = len(parts)
        # ngà pha lê khổng lồ, gốc bọc đá
        path = [(s * 0.26, 0.74, 1.16), (s * 0.50, 0.68, 1.30), (s * 0.74, 0.80, 1.40), (s * 0.84, 1.08, 1.42), (s * 0.72, 1.46, 1.36)]
        crystal("head", path, [0.10, 0.15, 0.155, 0.115, 0.004])
        loft("head", [(s * 0.28, 0.735, 1.175), (s * 0.43, 0.695, 1.265)], [0.155, 0.175], 7, stone, smooth=0)
        soft(n0)

    mirror(face)

    # ── vương miện đá: hơi ngả ra sau để nhìn rõ mũi nhọn từ máy quay trên cao ──
    n0 = len(parts)
    cr = Vector((0, 1.50, 0.70))
    tilt = Euler((-0.16, 0, 0)).to_matrix()
    at = lambda a, r, y: cr + tilt @ Vector((math.sin(a) * r, y, math.cos(a) * r * 0.86))
    v, f = [], []
    N = 10
    for r, y in ((0.35, -0.12), (0.385, -0.08), (0.385, 0.08), (0.345, 0.11), (0.28, 0.06)):
        v += [at((i + 0.5) / N * TAU, r, y) for i in range(N)]
    for j in range(4):
        f += [[j * N + i, j * N + (i + 1) % N, (j + 1) * N + (i + 1) % N, (j + 1) * N + i] for i in range(N)]
    paint(add("head", "stone", v, f, [CROWN] * len(f)), pale)
    for i in range(5):
        a = (i - 2) / 5 * TAU
        h = 0.42 if i == 2 else 0.33
        b, m_, e = at(a, 0.335, 0.02), at(a, 0.365, 0.10 + h * 0.3), at(a, 0.43, 0.10 + h)
        loft("head", [b, m_, e], [(0.155, 0.055), (0.125, 0.06), 0.010], 4, pale, smooth=0, up=tuple(tilt @ Vector((math.sin(a), 0, math.cos(a)))))
    g = at(0, 0.415, 0.06)
    crystal("head", [g - tilt @ Vector((0, 0.13, 0)), g, g + tilt @ Vector((0, 0.17, 0))], [0.004, 0.088, 0.004], 4)

    # ── bờm gai tối màu mọc từ giữa vương miện xuống hết lưng, lá rừng vướng vào ──
    rng = random.Random(12)
    for x, z, L in ((0, 0.74, 0.34), (0.13, 0.66, 0.30), (-0.13, 0.66, 0.30), (0.05, 0.54, 0.38), (-0.08, 0.50, 0.38)):
        tuft("head", (x, 1.46, z), (x * 2.0, 1.52 + L * 0.9, z - L * 0.55), 0.13, 0.10, MANE, MANE_HI, normal=(0, 0.4, 0.9))
    for i in range(7):
        k = i / 6
        z = 0.40 - 1.22 * k
        y = 1.52 - 0.06 * k - 0.40 * k * k
        for x in (-0.36, -0.18, 0, 0.18, 0.36) if i < 6 else (-0.2, 0, 0.2):
            zz = z + (0.08 if abs(x) in (0.18,) else 0) + rng.uniform(-0.03, 0.03)
            L = (0.60 - 0.24 * k) * rng.uniform(0.85, 1.15) * (1 - abs(x) * 0.45)
            side = x / 0.36
            o = Vector((x, y - 0.12 - 0.17 * side * side, zz))
            tuft("body", o, o + Vector((side * L * 0.55, L * (0.95 - 0.45 * abs(side)), -L * 0.75)), 0.165, 0.10, MANE, mix(MANE_HI, lin("#8a76a6"), rng.random() * 0.6), bend=(side * 0.04, 0.05, 0), normal=(side * 0.7, 0.6, 0.5))
    for x, y, z, dx, dy, dz, k in ((0.24, 1.66, 0.26, 0.24, 0.12, 0.12, 0.9), (0.22, 1.66, 0.22, 0.06, 0.26, 0.04, 0.4), (-0.28, 1.60, 0.14, -0.26, 0.12, 0.08, 0.8), (-0.12, 1.76, -0.10, -0.20, 0.20, 0.10, 0.9),
                                   (0.30, 1.46, -0.34, 0.26, 0.12, 0.04, 0.7), (-0.32, 1.40, -0.42, -0.26, 0.12, 0.02, 0.9), (0.10, 1.42, -0.74, 0.16, 0.22, 0.0, 0.9)):
        leaf("body", (x, y, z), (x + dx, y + dy, z + dz), 0.20, (0, 0.7, 0.7), k)
    soft(n0)

    # ── giáp vai, giáp hông: đĩa đá nhiều lớp có gai ──
    def shield(bone, c, n, R, seed, spikes=True):
        c, n = Vector(c), Vector(n).normalized()
        rng = random.Random(seed)
        a = Vector((0, 1, 0)).cross(n).normalized()
        b = n.cross(a)
        S = 8
        ks = [rng.uniform(0.90, 1.08) for _ in range(S)]
        v, f, col = [], [], []
        rings = ((1.0, -0.10), (1.02, 0.03), (0.86, 0.10), (0.80, 0.075), (0.50, 0.13), (0.42, 0.11))
        for r, h in rings:
            v += [c + (a * math.cos(i / S * TAU + 0.2) + b * math.sin(i / S * TAU + 0.2)) * R * r * ks[i] + n * h * R * 1.6 for i in range(S)]
        for j in range(len(rings) - 1):
            for i in range(S):
                f.append([j * S + i, j * S + (i + 1) % S, (j + 1) * S + (i + 1) % S, (j + 1) * S + i])
                col.append(ST)
        f.append([(len(rings) - 1) * S + i for i in range(S)])
        col.append(ST)
        n0 = len(parts)
        p = add(bone, "stone", v, f, col)
        k = [0]

        def tone(q, n_, _):
            k[0] += 1
            return stone(q, n_, _) * (0.62 if S * 3 < k[0] <= S * 3 else 1) * (0.94 + 0.12 * (k[0] % 2))

        paint(p, tone)
        if spikes:
            loft(bone, [c + n * R * 0.12, c + n * R * 0.30, c + n * R * 0.78], [R * 0.34, R * 0.27, 0.01], 6, stone, smooth=0)
            for i in range(4):
                w = i / 4 * TAU + 0.6
                o = c + (a * math.cos(w) + b * math.sin(w)) * R * 0.70 + n * R * 0.13
                spike(bone, o, o + n * R * 0.20, R * 0.11, ST_HI, ST_HI, 4)
        soft(n0)

    for s in (1, -1):
        shield("body", (s * 0.55, 1.20, 0.10), (s * 1, 0.55, 0.15), 0.40, 3 + s)
        shield("body", (s * 0.46, 1.02, -0.62), (s * 1, 0.65, -0.25), 0.27, 8 + s, False)
        leaf("body", (s * 0.62, 0.88, 0.32), (s * 0.70, 0.66, 0.40), 0.16, (s, 0, 0.3), 0.8)
        leaf("body", (s * 0.64, 0.88, 0.22), (s * 0.74, 0.70, 0.16), 0.15, (s, 0, 0.1), 0.4)

    # ── chân ngắn, giáp ống, móng chẻ ──
    J = [("root", None, (0, 0.62, -0.1)), ("body", "root", (0, 0.75, -0.2)), ("head", "body", (0, 1.00, 0.46)), ("jaw", "head", (0, 0.68, 0.74)), ("ear.l", "head", (0.42, 1.38, 0.60)), ("ear.r", "head", (-0.42, 1.38, 0.60)), ("tail", "body", (0, 0.92, -0.94)), ("tail2", "tail", (0, 1.02, -1.16))]

    def legs(s, L):
        for a, z, x in (("f", 0.30, 0.34), ("b", -0.66, 0.31)):
            X = s * x
            loft(a + "u." + L, [(X * 0.95, 0.82, z), (X, 0.62, z), (X * 1.03, 0.36, z + 0.01)], [(0.20, 0.23), (0.205, 0.23), (0.145, 0.155)], 8, fur, smooth=35, up=(0, 0, 1))
            loft(a + "l." + L, [(X * 1.03, 0.42, z), (X * 1.03, 0.12, z)], [0.125, 0.125], 7, DK * 1.2, up=(0, 0, 1))
            # ống giáp loe trên dưới
            loft(a + "l." + L, [(X * 1.03, 0.44, z), (X * 1.03, 0.385, z), (X * 1.03, 0.22, z), (X * 1.03, 0.17, z)], [0.175, 0.20, 0.165, 0.185], 7, stone, smooth=0, up=(0, 0, 1))
            for k in (-1, 1):
                loft(a + "l." + L, [(X * 1.03 + k * 0.075, 0.0, z + 0.02), (X * 1.03 + k * 0.072, 0.09, z + 0.03), (X * 1.03 + k * 0.055, 0.19, z)], [(0.085, 0.16), (0.078, 0.145), (0.06, 0.10)], 6, lambda q, n, c: mix(HOOF, HI, 0.1 + n.y * 0.6), smooth=0, up=(0, 0, 1))
            J.extend([(a + "u." + L, "root", (X, 0.66, z)), (a + "l." + L, a + "u." + L, (X * 1.03, 0.39, z))])

    mirror(legs)
    loft("tail", [(0, 0.90, -0.90), (0, 0.98, -1.06), (0, 1.04, -1.18)], [0.07, 0.05, 0.042], 5, fur)
    loft("tail2", [(0, 1.02, -1.15), (0, 1.16, -1.26), (0, 1.28, -1.24)], [0.044, 0.038, 0.034], 5, fur)
    for s in (0, 1, -1):
        tuft("tail2", (s * 0.02, 1.24, -1.25), (s * 0.13, 1.50 - abs(s) * 0.08, -1.26), 0.065, 0.05, MANE, MANE_HI, normal=(0, 0, 1))

    # thân ngắn kiểu hoạt hình
    short = lambda z: 0.3 + (z - 0.3) * 0.84 if z < 0.3 else z
    for p in parts:
        if p["bone"] not in ("head", "jaw", "ear.l", "ear.r"):
            # chân giữ nguyên bề dày, chỉ dời cả khối
            d = None if p["bone"] in ("body", "tail", "tail2") or p["bone"][0] == "f" else short(-0.66) + 0.66
            if p["bone"][0] != "f":
                p["v"] = [Vector((q.x, q.y, short(q.z) if d is None else q.z + d)) for q in p["v"]]
    J[:] = [(n, u, (x, y, z if n[0] in "fhje" else short(z))) for n, u, (x, y, z) in J]
    soft(len(parts), ("tail", "tail2", "ear.l", "ear.r"))

    def trot(t):
        a = t * TAU
        q = {"root": (0.035 * math.sin(2 * a + 0.4), 0, 0.05 * math.sin(a), 0, 0.045 * abs(math.sin(a)), 0), "body": (0.03 * math.sin(2 * a + 1.2), 0.05 * math.sin(a), 0), "head": (-0.10 + 0.08 * math.sin(2 * a + 2.2), -0.06 * math.sin(a), -0.05 * math.sin(a)), "jaw": (0.10 + 0.08 * math.sin(2 * a + 2.6), 0, 0),
             "ear.l": (0, 0, 0.22 * math.sin(2 * a + 3.4)), "ear.r": (0, 0, -0.22 * math.sin(2 * a + 3.4)), "tail": (0.2 * math.sin(2 * a), 0.35 * math.sin(a), 0), "tail2": (0.2 * math.sin(2 * a - 1), 0.35 * math.sin(a - 0.9), 0)}
        for n, ph in (("f.l", 0), ("b.r", 0.12), ("f.r", math.pi), ("b.l", math.pi + 0.12)):
            p = a + ph
            q[n[0] + "u" + n[1:]] = (-0.50 * math.sin(p), 0, 0)
            q[n[0] + "l" + n[1:]] = (0.95 * max(0, math.cos(p)), 0, 0)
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
