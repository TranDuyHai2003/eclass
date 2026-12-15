"""
Dựng bộ quái bản đồ "Rừng Sương" của game Pháo Đài Pha Lê bằng Blender chạy nền:
nam-doc "Nấm Độc", cay-ma "Cây Ma", ma-troi "Ma Trơi", huou-suong "Hươu Sương" (trùm). Thiết kế riêng của dự án.

  blender -b --python-use-system-env --python scripts/phao-dai-quai-suong.py -- public/games/phao-dai/chars [thư-mục-ảnh] [tên]

Cùng cách làm với scripts/phao-dai-quai.py: khối cứng gắn vào khớp, động tác tính sẵn thành vài tư thế.
"""
import math
import os
import random
import sys

import numpy as np
from mathutils import Euler, Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from phao_dai_blender import add, ball, closed, lin, loft, mirror, mix, paint, parts, plate, posed, rock, save, shoot, tree, tuft  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1 :]
OUT = ARGS[0]
SHOTS = ARGS[1] if len(ARGS) > 1 else None
ONLY = ARGS[2] if len(ARGS) > 2 else None
TAU = math.tau


# ───────────── đồ nghề riêng ─────────────


def xf(ps, at, rot=(0, 0, 0), move=(0, 0, 0), k=1.0):
    """Xoay, phóng quanh điểm `at` rồi dời"""
    at = Vector(at)
    m = Euler(rot, "XYZ").to_matrix()
    for p in ps if isinstance(ps, list) else [ps]:
        p["v"] = [at + m @ ((q - at) * k) + Vector(move) for q in p["v"]]
    return ps


def facet(amount=0.1, seed=1, up=0.16):
    """Mỗi mặt một sắc lệch nhẹ, mặt ngửa sáng hơn: nét đẽo gọt"""
    rng = random.Random(seed)
    return lambda q, n, c: c * (1 + up * n.y + rng.uniform(-amount, amount))


def hull(bone, rings, colors, ends=(None, None), smooth=0, glow=0.0):
    """Vỏ nối các vòng điểm cho sẵn; mỗi khoang một màu; ends: màu nắp đầu / cuối (None = để hở)"""
    n = len(rings[0])
    v = [p for r in rings for p in r]
    f, c = [], []
    for i in range(len(rings) - 1):
        for k in range(n):
            k2 = (k + 1) % n
            f.append([i * n + k, i * n + k2, (i + 1) * n + k2, (i + 1) * n + k])
            c.append(colors[i])
    if ends[0] is not None:
        f.append(list(range(n))[::-1])
        c.append(ends[0])
    if ends[1] is not None:
        f.append([len(v) - n + k for k in range(n)])
        c.append(ends[1])
    p = closed(add(bone, "stone", v, f, c))
    p.update(smooth=smooth, glow=glow)
    return p


def ring(c, rx, rz, n, turn=0.5, wave=None):
    """Vòng ngang quanh điểm c; wave(k) → (hệ số bán kính, độ dời cao)"""
    out = []
    for k in range(n):
        a = (k + turn) / n * TAU
        w, dy = wave(k) if wave else (1, 0)
        out.append(Vector((c[0] + math.sin(a) * rx * w, c[1] + dy, c[2] + math.cos(a) * rz * w)))
    return out


def decal(bone, target, polys, lift, color, glow=0.0, view=(0, 0, 1), org=(0, 0, 0), wall=0.04):
    """Miếng dán áp sát mặt khối `target` (mắt, miệng, đốm): mỗi đa giác [(u, v)…] chiếu theo hướng `view`, có thành bên để không hở"""
    bvh = target if hasattr(target, "ray_cast") else tree(*(target if isinstance(target, list) else [target]))
    view = Vector(view).normalized()
    right = Vector((0, 1, 0)).cross(view).normalized()
    up = view.cross(right)
    org = Vector(org)
    out = []
    for poly in polys:
        area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(poly, poly[1:] + poly[:1]))
        poly = poly if area > 0 else poly[::-1]
        mid = (sum(a[0] for a in poly) / len(poly), sum(a[1] for a in poly) / len(poly))
        front = []
        for u, w in poly + [mid]:
            h = bvh.ray_cast(org + right * u + up * w + view * 5, -view)[0]
            assert h is not None, f"decal trượt ra ngoài khối ở {u:.3f}, {w:.3f}"
            front.append(h + view * lift)
        n = len(poly)
        v = front + [q - view * wall for q in front[:n]]
        f = [[i, (i + 1) % n, n] for i in range(n)]
        if wall:
            f += [[i, n + 1 + i, n + 1 + (i + 1) % n, (i + 1) % n] for i in range(n)]
        p = add(bone, "stone", v, f, [color] * len(f))
        p.update(smooth=40 if not glow else 0, glow=glow)
        out.append(p)
    return out


def flip(poly, s):
    return [(s * u, w) for u, w in poly]


def gem(bone, c, r, h, normal, color, sides=6, seed=1):
    """Cục dẹt nhiều cạnh nhô khỏi mặt (đốm nấm, đá gắn)"""
    rng = random.Random(seed)
    no = Vector(normal).normalized()
    a = no.orthogonal().normalized()
    b = no.cross(a)
    c = Vector(c)
    ks = [rng.uniform(0.82, 1.12) for _ in range(sides)]
    rings = [[c + (a * math.cos(k / sides * TAU) + b * math.sin(k / sides * TAU)) * r * ks[k] * w + no * h * y for k in range(sides)] for y, w in ((-0.5, 1.0), (1.0, 0.62))]
    return paint(hull(bone, rings, [color * 0.9], (None, color * 1.05)), facet(0.05, seed, 0.12))


def low(joints, pose):
    """Điểm thấp nhất của cả con vật ở một tư thế"""
    geo = dict(joints=joints, P=[q for p in parts for q in p["v"]], J=[[j[0] for j in joints].index(p["bone"]) for p in parts for _ in p["v"]])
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


# ───────────── Nấm Độc ─────────────


def mushroom():
    RED, RED_D, RED_HI = lin("#e8261f"), lin("#a30f3c"), lin("#f8402c")
    SPOT, GILL = lin("#fff3dc"), lin("#f0c79a")
    SKIN, SKIN_D = lin("#ffedc6"), lin("#a5685c")
    DARK, BROW = lin("#3a1020"), lin("#7c1430")
    EYE, EYE_HOT = lin("#a8f01c"), lin("#efffa0")

    skin = lambda y0, y1, sd: (lambda g: lambda q, n, c: g(q, n, mix(SKIN_D, SKIN, (q.y - y0) / (y1 - y0))))(facet(0.06, sd))
    body = loft("body", [(0, 0.17, 0), (0, 0.27, 0), (0, 0.42, 0.01), (0, 0.60, 0.02), (0, 0.76, 0.0), (0, 0.90, -0.04)], [(0.15, 0.13), (0.255, 0.225), (0.285, 0.26), (0.27, 0.25), (0.25, 0.22), (0.19, 0.17)], 10, skin(0.12, 0.42, 2), smooth=0, up=(0, 0, 1))

    # mũ nấm hất ngược ra sau để nhìn từ trên cao vẫn thấy mắt
    n0 = len(parts)
    rng = random.Random(4)
    wob = [(rng.uniform(0.96, 1.05), rng.uniform(-0.025, 0.02)) for _ in range(12)]
    w = lambda k: wob[k]
    N = 12
    cap = hull("cap", [ring((0, y, 0), r, r, N, wave=w if r > 0.45 else None) for y, r in ((-0.005, 0.18), (-0.06, 0.49), (0.0, 0.555), (0.12, 0.56), (0.28, 0.46), (0.40, 0.27), (0.45, 0.07))], [GILL, RED_D, RED_D * 1.15, RED, RED, RED_HI], (GILL * 0.5, RED_HI))
    g = facet(0.09, 7, 0.2)
    paint(cap, lambda q, n, c: g(q, n, c) if n.y > -0.3 or q.y > -0.02 else c * (0.82 if math.atan2(q.x, q.z) * N / TAU % 1 < 0.5 else 1.1))
    bvh = tree(cap)
    for i, (az, el, r) in enumerate(((0.35, 0.42, 0.125), (-0.62, 0.62, 0.115), (-0.1, 1.15, 0.135), (1.35, 0.5, 0.11), (2.3, 0.62, 0.12), (-1.65, 0.42, 0.115), (-2.5, 0.65, 0.10), (3.05, 0.35, 0.10), (0.95, 0.95, 0.065))):
        d = Vector((math.sin(az) * math.cos(el), math.sin(el), math.cos(az) * math.cos(el)))
        h, no, _, _ = bvh.ray_cast(Vector((0, 0.02, 0)) + d * 3, -d)
        gem("cap", h, r, 0.035, no, SPOT, 6, i)
    AT = (0, 0.90, -0.10)
    xf(parts[n0:], (0, 0, 0), (-0.46, 0, 0), AT)

    def side(s, L):
        # mắt xếch, hốc mắt tối, mày đè xuống
        eye = [(0.030, 0.565), (0.075, 0.525), (0.165, 0.530), (0.212, 0.585), (0.205, 0.685)]
        decal("body", body, [flip([(0.012, 0.60), (0.03, 0.515), (0.085, 0.485), (0.18, 0.49), (0.238, 0.57), (0.232, 0.72)], s)], 0.012, DARK)
        decal("body", body, [flip(eye, s)], 0.026, EYE, 1.0)
        decal("body", body, [flip([(0.075, 0.558), (0.105, 0.545), (0.158, 0.552), (0.182, 0.590), (0.175, 0.635)], s)], 0.034, EYE_HOT, 1.0)
        tuft("body", (s * 0.008, 0.585, 0.285), (s * 0.262, 0.755, 0.15), 0.045, 0.04, BROW, BROW * 0.8, bend=(0, 0, 0.035), normal=(0, 0.6, 0.8))
        # tay ngắn, nắm đấm to
        loft("arm." + L, [(s * 0.23, 0.50, 0.0), (s * 0.37, 0.43, -0.03), (s * 0.43, 0.38, 0.08), (s * 0.42, 0.41, 0.17)], [0.07, 0.066, 0.06, 0.055], 6, skin(0.0, 0.5, 5), smooth=0)
        rock("arm." + L, (s * 0.415, 0.43, 0.23), (0.115, 0.11, 0.115), 9, 11, 0, base=SKIN, vary=0.08)
        # chân
        loft("leg." + L, [(s * 0.12, 0.37, 0), (s * 0.13, 0.24, 0.01), (s * 0.13, 0.10, 0)], [0.12, 0.105, 0.08], 7, skin(-0.05, 0.4, 6), smooth=0, up=(0, 0, 1))
        loft("foot." + L, [(s * 0.13, 0.075, -0.10), (s * 0.13, 0.09, 0.03), (s * 0.135, 0.075, 0.17), (s * 0.135, 0.05, 0.23)], [(0.065, 0.06), (0.105, 0.09), (0.112, 0.075), (0.065, 0.04)], 7, skin(-0.25, 0.2, 8), smooth=0)
        # rễ con quanh hông
        for a, dy in ((0.9, 0.0), (2.1, 0.03)):
            b = Vector((s * math.sin(a) * 0.23, 0.27 + dy, math.cos(a) * 0.2))
            tuft("body", b, b + Vector((s * math.sin(a) * 0.11, -0.09, math.cos(a) * 0.11)), 0.028, 0.028, SKIN_D, SKIN_D * 0.6, bend=(0, 0.02, 0))

    mirror(side)
    # miệng mếu, hai răng nhọn
    decal("body", body, [[(-0.115, 0.365), (-0.085, 0.345), (0, 0.39), (0, 0.455)], [(0, 0.39), (0.085, 0.345), (0.115, 0.365), (0, 0.455)]], 0.012, DARK, wall=0.02)
    for s in (1, -1):
        tuft("body", (s * 0.045, 0.425, 0.268), (s * 0.052, 0.34, 0.285), 0.021, 0.02, SPOT, SPOT, normal=(0, 0, 1))

    for p in parts:
        if p["bone"][:3] not in ("leg", "foo"):
            p["v"] = [q + Vector((0, 0.07, 0)) for q in p["v"]]
    J = [("root", None, (0, 0.33, 0)), ("body", "root", (0, 0.31, 0)), ("cap", "body", (0, 0.95, -0.10))]
    for s, L in ((1, "l"), (-1, "r")):
        J += [("arm." + L, "body", (s * 0.24, 0.57, 0)), ("leg." + L, "root", (s * 0.12, 0.33, 0)), ("foot." + L, "leg." + L, (s * 0.125, 0.14, 0))]

    def run(t):
        a = t * TAU
        sn, hop = math.sin(a), abs(math.cos(a))
        q = {"root": (0, 0.16 * sn, 0.05 * sn), "body": (-0.02 + 0.04 * math.cos(2 * a), -0.34 * sn, 0.03 * sn), "cap": (-0.08 + 0.10 * math.cos(2 * a - 1.2), 0, 0.09 * math.sin(a - 0.8)),
             "arm.l": (0.95 * sn - 0.1, 0, 0.16), "arm.r": (-0.95 * sn - 0.1, 0, -0.16)}
        for L, p in (("l", a), ("r", a + math.pi)):
            q["leg." + L] = (-1.0 * math.sin(p), 0, 0)
            q["foot." + L] = (0.15 + 0.95 * max(0, math.cos(p + 0.5)), 0, 0)
        return stand(J, q, 0.075 * hop)

    def hit(t):
        # ngả ra sau lấy đà rồi húc cả mũ tới trước
        k = track(t, (0, 0), (0.35, -0.42), (0.58, 1.0), (0.70, 0.92), (1, 0))
        z = track(t, (0, 0), (0.35, -0.10), (0.58, 0.26), (0.72, 0.24), (1, 0))
        arm = track(t, (0, 0), (0.35, 0.9), (0.58, -0.7), (1, 0))
        return stand(J, {"root": (0.15 * max(0, k), 0, 0, 0, 0, z), "body": (0.85 * k, 0, 0), "cap": (0.42 * max(0, k) + 0.2 * min(0, k), 0, 0), "arm.l": (arm, 0, 0.5 * abs(arm)), "arm.r": (arm, 0, -0.5 * abs(arm)),
                         "leg.l": (-0.5 * k, 0, 0), "leg.r": (0.45 * k, 0, 0), "foot.l": (0.2 * k, 0, 0), "foot.r": (-0.2 * k, 0, 0)}, 0.10 * max(0, math.sin((t - 0.35) / 0.3 * math.pi)) if 0.35 < t < 0.65 else 0)

    def die(t):
        # bật ngửa ra sau, mũ lệch khỏi đầu
        k, c = ease(t, 0, 0.62), ease(t, 0.3, 0.9)
        b = 0.07 * math.sin(ease(t, 0.62, 1) * math.pi)
        return stand(J, {"root": (-1.45 * k, 0.5 * k, 0.12 * k, 0, 0, -0.1 * k), "body": (-0.05 * k, 0, 0), "cap": (1.75 * c, 0.3 * c, 0.2 * c, 0.1 * c, 0.42 * c, -0.04 * c + 0.3 * math.sin(c * math.pi)),
                         "arm.l": (-0.9 * k, 0, 0.9 * k), "arm.r": (-0.5 * k, 0, -0.9 * k), "leg.l": (-0.7 * k + 0.5 * c, 0, 0.3 * k), "leg.r": (-0.2 * k, 0, -0.35 * k), "foot.l": (0.4 * k, 0, 0), "foot.r": (0.2 * k, 0, 0)}, 0.22 * math.sin(k * math.pi) * (1 - k) + b)

    return J, {"walk": (0.5, [run(i / 12) for i in range(12)]), "attack": (0.6, [hit(i / 9) for i in range(10)]), "death": (0.7, [die(i / 8) for i in range(9)])}, 1.45


# ───────────── Ma Trơi ─────────────


def wisp():
    TEAL, DEEP, PALE, TIP = lin("#167a84"), lin("#0d4a5e"), lin("#3fc0b4"), lin("#d4fff2")
    VOID, WOOD, IRON, GOLD = lin("#04181f"), lin("#9a6236"), lin("#27303f"), lin("#e3b552")
    GLOW, GLOW_HOT = lin("#35e6e0"), lin("#f0fff6")
    g = facet(0.1, 3, 0.2)
    cloth = lambda y0, y1: lambda q, n, c: g(q, n, mix(DEEP, TEAL, (q.y - y0) / (y1 - y0)))

    # mũ trùm: miệng mũ ngửa lên để thấy mắt từ trên cao
    n0 = len(parts)
    N = 10

    def hood(z, r, cy, peak=1.16):
        out = []
        for k in range(N):
            a = k / N * TAU
            w = peak if k == 0 else 0.98 if k in (1, N - 1) else 1.0
            out.append(Vector((math.sin(a) * r * 0.98, cy + math.cos(a) * r * w, z)))
        return out

    rim = [hood(0.15, 0.20, -0.01, 1.05), hood(0.31, 0.262, 0), hood(0.285, 0.325, 0.01), hood(0.10, 0.385, 0.02), hood(-0.12, 0.365, 0.04)]
    back = [hood(-0.10, 0.36, 0.04), hood(-0.27, 0.26, 0.10), hood(-0.39, 0.15, 0.20, 1.0)]
    tail = [hood(-0.36, 0.165, 0.18, 1.0), hood(-0.46, 0.10, 0.31, 1.0), hood(-0.60, 0.045, 0.38, 1.0), hood(-0.74, 0.006, 0.35, 1.0)]
    face = hull("head", rim, [VOID * 1.6, PALE, TEAL, TEAL], (VOID, DEEP))
    for p, skip in ((face, 2 * N), (hull("head", back, [TEAL, TEAL], (None, DEEP)), 0), (hull("tip", tail, [TEAL, mix(TEAL, PALE, 0.8), TIP], (DEEP, TIP)), 0)):
        old = [c.copy() for c in p["c"]]
        paint(p, g)
        p["c"][: N if skip else 0] = old[: N if skip else 0]
    for s in (1, -1):
        # mắt bầu dục, mí trên vát xếch
        oval = [(s * (0.092 + u), v) for u, v in ((-0.066, -0.03), (-0.045, -0.085), (0.005, -0.105), (0.055, -0.075), (0.076, -0.01), (0.072, 0.075), (0.035, 0.085), (-0.05, 0.03))]
        decal("head", face, [oval], 0.03, GLOW, 1.0, wall=0.03)
        decal("head", face, [[(s * 0.094 + (u - s * 0.094) * 0.6, w * 0.6 - 0.006) for u, w in oval]], 0.036, GLOW_HOT, 1.0, wall=0)
    AT = (0, 0.92, 0.0)
    xf(parts[n0:], (0, 0, 0), (-0.42, 0, 0), AT)

    # áo choàng vai viền răng cưa, thân áo, đuôi áo rách ba đốt
    M = 12
    zig = lambda k: (1.10, -0.075) if k % 2 else (0.98, 0.03)
    paint(hull("body", [ring((0, 0.83, -0.02), 0.15, 0.14, M), ring((0, 0.72, 0), 0.265, 0.235, M), ring((0, 0.60, 0), 0.325, 0.29, M, wave=zig)], [PALE, mix(TEAL, PALE, 0.75)], (PALE, DEEP)), g)
    loft("body", [(0, 0.72, 0), (0, 0.58, 0), (0, 0.42, -0.03)], [(0.22, 0.20), (0.245, 0.22), (0.225, 0.20)], 9, cloth(0.25, 0.75), smooth=0, up=(0, 0, 1))
    loft("tail1", [(0, 0.50, -0.01), (0, 0.35, -0.10), (0, 0.23, -0.24)], [(0.225, 0.20), (0.205, 0.17), (0.165, 0.125)], 8, cloth(0.0, 0.6), smooth=0, up=(0, 0, 1))
    loft("tail2", [(0, 0.27, -0.19), (0, 0.18, -0.36), (0, 0.15, -0.52)], [(0.165, 0.12), (0.13, 0.085), (0.095, 0.06)], 7, cloth(-0.2, 0.4), smooth=0, up=(0, 0, 1))
    for bone, b, t, wd in (("tail1", (0.17, 0.36, -0.10), (0.34, 0.20, -0.36), 0.085), ("tail1", (-0.17, 0.36, -0.10), (-0.36, 0.22, -0.33), 0.085), ("tail1", (0, 0.27, -0.06), (0.03, 0.06, -0.22), 0.09),
                           ("tail2", (0.10, 0.20, -0.34), (0.25, 0.12, -0.62), 0.07), ("tail2", (-0.10, 0.20, -0.34), (-0.23, 0.13, -0.66), 0.07),
                           ("tail3", (0, 0.16, -0.46), (0.02, 0.24, -0.92), 0.095), ("tail3", (0.04, 0.15, -0.48), (0.13, 0.18, -0.80), 0.055), ("tail3", (-0.04, 0.15, -0.48), (-0.13, 0.17, -0.82), 0.055)):
        tuft(bone, b, t, wd, 0.035, mix(TEAL, PALE, 0.4), TIP, bend=(0, -0.02, 0), glow=0.4)

    def arm(s, L):
        # tay áo loe, bàn tay nhạt màu
        loft("arm." + L, [(s * 0.19, 0.71, 0.02), (s * 0.32, 0.64, 0.12), (s * 0.40, 0.58, 0.25)], [0.075, 0.09, 0.125], 7, lambda q, n, c: g(q, n, VOID * 2 if n.z > 0.75 else mix(TEAL, PALE, (q.z - 0.02) * 3)), smooth=0)
        rock("arm." + L, (s * 0.42, 0.565, 0.31), (0.075, 0.07, 0.08), 8, 5, 0, base=TIP * 0.8, vary=0.08)

    mirror(arm)
    for k in (-1, 0, 1):
        tuft("arm.r", (-0.43 + k * 0.045, 0.57, 0.35), (-0.46 + k * 0.075, 0.53, 0.47), 0.024, 0.022, TIP * 0.8, TIP)

    # gậy móc và đèn lồng
    stick = [(0.40, 0.34, 0.24), (0.43, 0.58, 0.32), (0.45, 0.86, 0.36), (0.46, 0.98, 0.44), (0.46, 0.97, 0.56), (0.46, 0.91, 0.60)]
    loft("arm.l", stick, [0.022, 0.028, 0.03, 0.032, 0.028, 0.014], 5, lambda q, n, c: g(q, n, WOOD), smooth=0, up=(1, 0, 0))
    tuft("arm.l", (0.455, 0.93, 0.39), (0.47, 1.10, 0.33), 0.024, 0.024, WOOD, WOOD * 1.2, normal=(0, 0, 1))
    H = Vector((0.46, 0.93, 0.555))
    hexa = lambda y, r: ring(H + Vector((0, y, 0)), r, r, 6)
    paint(hull("lamp", [hexa(0.02, 0.02), hexa(-0.06, 0.03), hexa(-0.09, 0.075), hexa(-0.16, 0.15), hexa(-0.185, 0.14)], [GOLD, GOLD, IRON * 1.3, GOLD], (GOLD, IRON)), facet(0.06, 2, 0.3))
    lit = hull("lamp", [hexa(-0.17, 0.10), hexa(-0.27, 0.125), hexa(-0.39, 0.095)], [GLOW_HOT, GLOW_HOT], (None, None), glow=1.0)
    lit["c"] = [c if i % 2 else mix(GLOW, GLOW_HOT, 0.45) for i, c in enumerate(lit["c"])]
    paint(hull("lamp", [hexa(-0.375, 0.115), hexa(-0.40, 0.135), hexa(-0.44, 0.10), hexa(-0.49, 0.02)], [GOLD, GOLD, IRON * 1.3], (GOLD, GOLD)), facet(0.06, 3, 0.3))
    for k in range(6):
        a = (k + 0.5) / 6 * TAU
        e = lambda y, r: H + Vector((math.sin(a) * r, y, math.cos(a) * r))
        loft("lamp", [e(-0.17, 0.112), e(-0.27, 0.135), e(-0.39, 0.105)], [0.013] * 3, 3, IRON, smooth=0)

    J = [("body", None, (0, 0.60, 0)), ("head", "body", (0, 0.80, -0.02)), ("tip", "head", (0, 1.16, -0.22)), ("tail1", "body", (0, 0.46, -0.03)), ("tail2", "tail1", (0, 0.26, -0.21)), ("tail3", "tail2", (0, 0.16, -0.47)),
         ("arm.l", "body", (0.20, 0.70, 0.02)), ("lamp", "arm.l", tuple(H)), ("arm.r", "body", (-0.20, 0.70, 0.02))]

    def fly(t):
        a = t * TAU
        wv = lambda ph, k: k * math.sin(a - ph)
        return {"body": (0.05 + wv(0.4, 0.05), wv(0, 0.06), wv(0.2, 0.06), 0.02 * math.sin(a), 0.06 * math.sin(a + 0.6), 0), "head": (-0.06 + wv(1.2, 0.06), wv(0.8, -0.07), wv(0.5, 0.04)), "tip": (wv(1.6, 0.22), wv(1.4, 0.30), 0),
                "tail1": (wv(0.9, 0.12), wv(0.9, 0.20), 0), "tail2": (wv(1.8, 0.20), wv(1.8, 0.34), 0), "tail3": (wv(2.7, 0.30), wv(2.7, 0.46), 0),
                "arm.l": (wv(0.7, 0.10), wv(0.3, 0.08), 0), "lamp": (wv(1.9, 0.24), 0, wv(1.2, 0.26)), "arm.r": (wv(2.2, 0.22) - 0.1, 0.1, wv(1.0, 0.16) - 0.1)}

    def die(t):
        # xoay tròn chúi xuống, áo xẹp dần, đèn rơi lăn ra
        k, c = ease(t, 0, 0.8), ease(t, 0.4, 1)
        q = {"body": (1.28 * c, TAU * k, 0.35 * math.sin(k * math.pi), 0, 0, -0.2 * c), "head": (0.22 * c, 0, 0.2 * c), "tip": (-1.15 * c, 0.5 * c, 0), "tail1": (-0.55 * c, 0.5 * k - 0.3 * c, 0), "tail2": (-0.45 * c, 0.7 * k - 0.4 * c, 0), "tail3": (0.1 * c, 0.8 * k - 0.4 * c, 0),
             "arm.l": (-0.5 * c, 0.5 * c, 0.7 * k - 0.4 * c), "lamp": (0.2 * c, 0, 0.8 * k - 0.1 * c), "arm.r": (-0.5 * c, 0, -0.9 * k + 0.5 * c)}
        return stand(J, q, 0.12 * (1 - k))

    return J, {"walk": (1.2, [fly(i / 12) for i in range(12)]), "death": (0.8, [die(i / 9) for i in range(10)])}, 1.38


# ───────────── Cây Ma ─────────────


def stump():
    BARK, BARK_D, BARK_HI = lin("#9a5a2c"), lin("#4d2a18"), lin("#c9803f")
    WOOD, WOOD_D = lin("#f2c987"), lin("#c98d4c")
    MOSS, MOSS_HI = lin("#6fb81e"), lin("#b9ec4a")
    VOID, GLOW, GLOW_HOT = lin("#170c0c"), lin("#2fe8d8"), lin("#eafff6")
    rng = random.Random(12)
    g = facet(0.07, 5, 0.2)

    def stripes(p, sides, seed, lo=0.0, hi=1.0):
        """Vỏ cây: mỗi dải dọc một sắc nâu"""
        r = random.Random(seed)
        ks = [(0.75 if k % 2 else 0.2) + r.uniform(-0.2, 0.2) for k in range(sides)]
        p["c"] = [mix(BARK_D, BARK_HI, lo + (hi - lo) * ks[i % sides]) if i < len(p["f"]) - 2 else BARK_D for i in range(len(p["f"]))]
        return paint(p, g)

    def moss(bone, c, rad, seed, rot=(0, 0, 0), n=10):
        p = rock(bone, c, rad, n, seed, 0, rot=rot, base=MOSS, jitter=0.4, vary=0.12)
        return paint(p, lambda q, no, col: mix(col * 0.8, MOSS_HI, no.y * 0.9) if no.y > 0 else col * 0.7)

    def leaf(bone, base, d, L, w, col=None):
        base, d = Vector(base), Vector(d).normalized()
        side = d.cross(Vector((0, 1, 0))).normalized() * w
        m = base + d * L * 0.45
        c = MOSS_HI if col is None else col
        # hai nửa lá gập theo gân giữa, hai mặt
        v = [base, m + side, base + d * L, m - side]
        v += [q - Vector((0, 0.012, 0)) for q in v]
        v[1].y += w * 0.45
        v[3].y += w * 0.45
        add(bone, "stone", v, [[0, 1, 2], [0, 2, 3], [6, 5, 4], [7, 6, 4]], [c, c * 0.78, c * 0.7, c * 0.6])

    # thân: lõi + các mảng vỏ so le, mặt cắt sáng màu
    prof = ((0.36, 0.30), (0.46, 0.40), (0.70, 0.385), (1.00, 0.37), (1.26, 0.40), (1.36, 0.41))

    def R(y):
        for (a, p), (b, q) in zip(prof, prof[1:]):
            if y <= b:
                return p + (q - p) * max(0, (y - a) / (b - a))
        return prof[-1][1]

    n0 = len(parts)
    core = loft("body", [(0, y, 0) for y, _ in prof], [r for _, r in prof], 12, BARK, smooth=0, up=(0, 0, 1))
    paint(core, lambda q, n, c: g(q, n, mix(BARK_D, BARK, 0.35 + 0.5 * (q.y - 0.4))))

    def slab(az, w, y0, y1, d, seed, tone):
        r = random.Random(seed)
        rad, tan = Vector((math.sin(az), 0, math.cos(az))), Vector((math.cos(az), 0, -math.sin(az)))
        pts = [(-w * r.uniform(0.25, 0.6), y0), (w * r.uniform(0.3, 0.8), y0 + r.uniform(0.02, 0.10)), (w * r.uniform(0.85, 1.05), (y0 + y1) / 2 + r.uniform(-0.1, 0.1)), (w * r.uniform(0.6, 0.9), y1 - r.uniform(0.05, 0.14)), (-w * r.uniform(0.0, 0.4), y1), (-w * 0.95, y1 - r.uniform(0.06, 0.16))]
        p = plate("body", [rad * (R(y) * math.cos(math.atan(abs(u) / 0.4)) + d + 0.02) + tan * u + Vector((0, y, 0)) for u, y in pts], 0.085, tone, BARK_D)
        p["c"][2:] = [mix(tone, BARK_HI, 0.75) * (1.15 if k in (3, 4) else 0.9) for k in range(6)]
        return paint(p, facet(0.05, seed, 0.15))

    for i in range(9):
        # chừa khoảng trống phía trước cho khuôn mặt
        az = 0.98 + i * (TAU - 1.96) / 8
        back = 0.5 - 0.5 * math.cos(az)
        slab(az, 0.155, 0.38 + rng.uniform(0, 0.12), 1.40 + 0.20 * back + rng.uniform(-0.04, 0.09), 0.03 if i % 2 else 0.055, 30 + i, mix(BARK_D, BARK, 0.95 if i % 2 else 0.7))
    # mép vỏ trước trán, cằm
    for az, w, y0, y1, sd in ((0.34, 0.13, 1.21, 1.44, 51), (-0.30, 0.14, 1.23, 1.42, 52)):
        slab(az, w, y0, y1, 0.01, sd, BARK)
    for az, w, y0, y1, sd in ((0.40, 0.13, 0.37, 0.64, 53), (-0.02, 0.11, 0.40, 0.60, 54), (-0.44, 0.13, 0.36, 0.66, 55)):
        slab(az, w, y0, y1, 0.03, sd, mix(BARK_D, BARK, 0.8))
    top = hull("body", [ring((0, 1.366, 0), 0.40, 0.40, 12), ring((0, 1.378, 0), 0.30, 0.30, 12), ring((0.02, 1.384, 0.01), 0.20, 0.20, 12), ring((0.03, 1.39, 0.01), 0.10, 0.10, 12)], [WOOD, WOOD_D, WOOD], (None, WOOD_D))
    paint(top, facet(0.05, 9, 0.05))

    # mặt: hốc tối, mắt rực, miệng răng gỗ
    def eyes(s, _):
        decal("body", core, [flip([(0.0, 0.95), (0.05, 0.85), (0.17, 0.82), (0.295, 0.91), (0.305, 1.16), (0.15, 1.10), (0.0, 1.02)], s)], 0.012, VOID)
        decal("body", core, [flip([(0.035, 0.955), (0.085, 0.872), (0.19, 0.865), (0.270, 0.945), (0.275, 1.115), (0.13, 1.035)], s)], 0.030, GLOW, 1.0)
        decal("body", core, [flip([(0.090, 0.952), (0.122, 0.903), (0.185, 0.900), (0.232, 0.955), (0.230, 1.045), (0.14, 0.995)], s)], 0.038, GLOW_HOT, 1.0, wall=0)
        # mày gỗ xếch đè lên mắt
        b = loft("body", [(s * -0.01, 1.045, 0.385), (s * 0.15, 1.125, 0.385), (s * 0.33, 1.25, 0.28)], [(0.05, 0.05), (0.058, 0.055), (0.03, 0.03)], 5, BARK_HI, smooth=0)
        paint(b, lambda q, n, c: g(q, n, mix(BARK, BARK_HI, n.y * 0.8 + 0.2)))

    mirror(eyes)
    decal("body", core, [[(0.0, 0.64), (0.10, 0.635), (0.22, 0.70), (0.24, 0.80), (0.11, 0.765), (0.0, 0.775)], [(0.0, 0.64), (0.0, 0.775), (-0.11, 0.765), (-0.24, 0.80), (-0.22, 0.70), (-0.10, 0.635)]], 0.012, VOID)
    for x, y, L, w in ((-0.16, 0.785, -0.085, 0.036), (-0.055, 0.78, -0.07, 0.034), (0.06, 0.78, -0.08, 0.036), (0.165, 0.785, -0.075, 0.034), (-0.11, 0.64, 0.08, 0.036), (0.01, 0.63, 0.07, 0.034), (0.12, 0.64, 0.085, 0.036)):
        z = math.sqrt(0.385**2 - x * x) - 0.005
        hull("body", [[Vector((x + a * w, y, z + b)) for a, b in ((-1, 0), (0.1, 0.045), (1, 0))], [Vector((x * 0.97 + a * 0.004, y + L, z + 0.03 + b)) for a, b in ((-1, 0), (0.1, 0.004), (1, 0))]], [WOOD], (WOOD, WOOD))
    # nghiêng thân ra sau cho mặt ngửa lên phía máy quay
    xf(parts[n0:], (0, 0.45, 0), (-0.24, 0, 0))
    moss("body", (0.25, 1.44, -0.18), (0.18, 0.085, 0.17), 21, (-0.2, 0, -0.1))
    moss("body", (0.375, 1.28, 0.0), (0.085, 0.16, 0.11), 22, (0, 0, 0.1))
    moss("body", (-0.30, 0.58, 0.24), (0.11, 0.12, 0.08), 23, (0, -0.7, 0))
    moss("body", (-0.12, 1.46, -0.56), (0.20, 0.11, 0.10), 24, (-0.2, 0.3, 0))

    def twig(bone, a, b, sc=1.0):
        a, b = Vector(a), Vector(b)
        paint(loft(bone, [a, a.lerp(b, 0.5) + Vector((0, 0.03, 0)), b], [0.030 * sc, 0.024 * sc, 0.012 * sc], 4, BARK, smooth=0), g)
        d = (b - a).normalized()
        leaf(bone, b, d + Vector((0, 0.35, 0)), 0.20 * sc, 0.07 * sc)
        leaf(bone, a.lerp(b, 0.65), d + Vector((-d.z, 0.3, d.x)) * 1.1, 0.17 * sc, 0.06 * sc, MOSS_HI * 0.85)

    twig("body", (-0.30, 1.40, -0.34), (-0.46, 1.70, -0.32), 1.1)

    def limbs(s, L):
        paint(rock("arm." + L, (s * 0.47, 1.08, -0.12), (0.19, 0.18, 0.19), 10, 60 + s, 0, base=BARK, vary=0.18), g)
        stripes(loft("arm." + L, [(s * 0.46, 1.08, -0.12), (s * 0.66, 0.92, -0.06), (s * 0.77, 0.72, 0.04)], [0.14, 0.125, 0.105], 7, BARK, smooth=0), 7, 61 + s)
        stripes(loft("fore." + L, [(s * 0.765, 0.80, 0.02), (s * 0.80, 0.64, 0.09), (s * 0.81, 0.46, 0.18), (s * 0.80, 0.34, 0.23)], [0.10, 0.165, 0.175, 0.125], 8, BARK, smooth=0), 8, 63 + s)
        # mảnh vỏ chĩa ở khuỷu, ngón rễ
        for b, t, w in (((0.84, 0.66, 0.02), (1.00, 0.92, -0.10), 0.065), ((0.74, 0.60, 0.0), (0.74, 0.80, -0.20), 0.055)):
            tuft("fore." + L, (s * b[0], b[1], b[2]), (s * t[0], t[1], t[2]), w, 0.05, BARK_D, BARK_HI)
        for k, (x, y, z) in enumerate(((0.95, 0.20, 0.34), (0.86, 0.12, 0.42), (0.75, 0.12, 0.42), (0.64, 0.24, 0.34))):
            b = Vector((s * (0.80 + (x - 0.80) * 0.45), 0.36, 0.24))
            tuft("fore." + L, b, (s * x, y, z), 0.062, 0.055, BARK, BARK_HI * 0.9 if k else BARK_HI, bend=((x - 0.8) * 0.25 * s, 0.02, 0.05), normal=(0, 0, 1))
        stripes(loft("leg." + L, [(s * 0.20, 0.54, 0), (s * 0.22, 0.32, 0.01), (s * 0.23, 0.14, 0.02), (s * 0.23, 0.0, 0.02)], [0.16, 0.145, 0.15, 0.185], 8, BARK, smooth=0, up=(0, 0, 1)), 8, 70 + s, 0.0, 0.85)
        for a, l in ((0.1, 0.30), (0.95, 0.25), (-0.75, 0.25), (2.6, 0.22)):
            d = Vector((s * math.sin(a), 0, math.cos(a)))
            b = Vector((s * 0.23, 0.075, 0.02)) + d * 0.08
            tuft("leg." + L, b, b + d * l + Vector((0, -0.06, 0)), 0.07, 0.06, BARK * 0.8, BARK_HI * 0.8, bend=(0, 0.015, 0))

    mirror(limbs)
    moss("arm.l", (0.47, 1.245, -0.13), (0.18, 0.065, 0.17), 31, (0, 0, -0.35))
    moss("arm.r", (-0.52, 1.23, -0.13), (0.15, 0.06, 0.16), 32, (0, 0, 0.45))
    moss("fore.r", (-0.90, 0.60, 0.14), (0.085, 0.14, 0.12), 33, (0.4, 0, 0.1))
    moss("fore.l", (0.88, 0.50, 0.24), (0.09, 0.10, 0.10), 35, (0.4, 0, -0.1))
    twig("arm.l", (0.52, 1.22, -0.16), (0.72, 1.46, -0.20))

    J = [("root", None, (0, 0.48, 0)), ("body", "root", (0, 0.48, 0))]
    for s, L in ((1, "l"), (-1, "r")):
        J += [("arm." + L, "body", (s * 0.44, 1.08, -0.11)), ("fore." + L, "arm." + L, (s * 0.765, 0.76, 0.03)), ("leg." + L, "root", (s * 0.20, 0.48, 0))]

    def walk(t):
        a = t * TAU
        sn, cs = math.sin(a), math.cos(a)
        q = {"root": (0, 0.14 * sn, -0.05 * cs, 0.05 * cs, 0, 0), "body": (0.04 + 0.05 * math.cos(2 * a + 0.5), -0.26 * sn, -0.09 * cs), "leg.l": (-0.52 * sn, 0, 0.05 * cs, 0, 0.13 * max(0, cs), 0), "leg.r": (0.52 * sn, 0, 0.05 * cs, 0, 0.13 * max(0, -cs), 0),
             "arm.l": (0.50 * sn - 0.15, 0, 0.08 - 0.06 * cs), "arm.r": (-0.50 * sn - 0.15, 0, -0.08 - 0.06 * cs), "fore.l": (-0.25 - 0.22 * math.sin(a - 0.6), 0, 0), "fore.r": (-0.25 + 0.22 * math.sin(a - 0.6), 0, 0)}
        return stand(J, q)

    def slam(t):
        # giơ hai tay lên rồi nện xuống trước mặt
        up = track(t, (0, 0), (0.42, 1), (0.60, 0), (1, 0))
        dn = track(t, (0, 0), (0.42, 0), (0.60, 1), (0.76, 0.94), (1, 0))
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

    return J, {"walk": (1.1, [walk(i / 12) for i in range(12)]), "attack": (0.8, [slam(i / 10) for i in range(11)]), "death": (0.9, [die(i / 9) for i in range(10)])}, 1.6


# ───────────── Hươu Sương (trùm) ─────────────


def stag():
    COAT, COAT_D, BELLY = lin("#a8734c"), lin("#5f3f30"), lin("#dcb68c")
    MANE, MANE_HI = lin("#d3e2e6"), lin("#ffffff")
    ROCK, ROCK_HI, ROCK_D = lin("#98a3a0"), lin("#cdd6cc"), lin("#5d6a6c")
    MOSS, MOSS_HI = lin("#6fae22"), lin("#b4e548")
    HOOF, NOSE, VOID = lin("#39332f"), lin("#231c1e"), lin("#1b1718")
    ICE_D, ICE, ICE_HI = lin("#0a7894"), lin("#17d2d2"), lin("#d2fff8")
    g = facet(0.07, 5, 0.16)
    fur = lambda q, n, c: g(q, n, mix(COAT, COAT_D, n.y * 0.7) if n.y > 0 else mix(COAT, BELLY, -n.y * 1.5))

    # thân ngắn, ngực nở
    loft("hips", [(0, 0.92, -0.66), (0, 0.95, -0.56), (0, 0.96, -0.34), (0, 0.93, -0.10), (0, 0.92, 0.06)], [0.10, (0.23, 0.25), (0.30, 0.31), (0.27, 0.28), (0.27, 0.28)], 11, fur, smooth=0)
    chest = loft("chest", [(0, 0.92, -0.14), (0, 0.94, 0.04), (0, 0.97, 0.26), (0, 0.99, 0.44), (0, 1.00, 0.55)], [(0.25, 0.26), (0.32, 0.34), (0.36, 0.38), (0.30, 0.33), 0.16], 11, fur, smooth=0)
    loft("neck", [(0, 1.02, 0.28), (0, 1.22, 0.42), (0, 1.42, 0.52), (0, 1.58, 0.58)], [(0.27, 0.27), (0.235, 0.23), (0.195, 0.19), (0.17, 0.16)], 9, lambda q, n, c: g(q, n, mix(COAT, MANE, 0.55)), smooth=0)

    # đầu to
    n0 = len(parts)
    skull = loft("head", [(0, 1.66, 0.36), (0, 1.69, 0.46), (0, 1.685, 0.62), (0, 1.645, 0.78), (0, 1.60, 0.88)], [(0.11, 0.10), (0.20, 0.18), (0.225, 0.20), (0.175, 0.155), (0.12, 0.115)], 10, fur, smooth=0)
    loft("head", [(0, 1.605, 0.78), (0, 1.580, 0.90), (0, 1.565, 1.00), (0, 1.56, 1.06)], [(0.145, 0.125), (0.125, 0.105), (0.13, 0.10), (0.075, 0.06)], 9, lambda q, n, c: g(q, n, mix(COAT, BELLY, 0.25 + (q.z - 0.80) * 2.6)), smooth=0)
    paint(ball("head", "stone", (0, 1.612, 1.035), (0.092, 0.06, 0.06), NOSE, NOSE, 8, 5), facet(0.1, 2, 0.6))
    loft("jaw", [(0, 1.50, 0.74), (0, 1.475, 0.89), (0, 1.475, 1.00)], [(0.11, 0.05), (0.09, 0.04), (0.055, 0.03)], 7, lambda q, n, c: g(q, n, BELLY * 0.85), smooth=0)

    def head(s, _):
        v = Vector((s * 0.55, 0.45, 0.75))
        o = Vector((s * 0.13, 1.71, 0.74))
        decal("head", skull, [flip([(-0.105, -0.045), (-0.02, -0.062), (0.080, 0.010), (0.105, 0.075), (0.0, 0.055), (-0.10, 0.0)], s)], 0.014, VOID, view=v, org=o)
        decal("head", skull, [flip([(-0.082, -0.030), (-0.015, -0.043), (0.060, 0.010), (0.085, 0.055), (0.0, 0.034)], s)], 0.030, ICE, 1.0, view=v, org=o)
        decal("head", skull, [flip([(-0.045, -0.018), (-0.005, -0.024), (0.040, 0.010), (0.045, 0.028), (0.0, 0.016)], s)], 0.038, ICE_HI, 1.0, view=v, org=o, wall=0)
        tuft("head", (s * 0.03, 1.745, 0.86), (s * 0.275, 1.875, 0.62), 0.05, 0.045, COAT_D, COAT_D * 1.2, bend=(0, 0.01, 0.03), normal=(0, 0.7, 0.6))
        # tai ngang, lòng tai nhạt
        loft("head", [(s * 0.17, 1.75, 0.52), (s * 0.31, 1.80, 0.50), (s * 0.49, 1.80, 0.45)], [(0.05, 0.045), (0.085, 0.035), (0.005, 0.005)], 6, lambda q, n, c: BELLY if n.z > 0.3 else g(q, n, COAT_D), smooth=0)
        # râu má
        for y, z, L in ((1.62, 0.60, 0.20), (1.54, 0.64, 0.18)):
            tuft("head", (s * 0.15, y, z), (s * (0.17 + L * 0.55), y - 0.10, z - L * 0.8), 0.07, 0.04, MANE, MANE_HI, normal=(s, 0.5, 0))

    mirror(head)
    for x, L in ((0, 0.24), (0.075, 0.18), (-0.075, 0.18)):
        tuft("head", (x, 1.82, 0.62), (x * 1.6, 1.88, 0.62 + L), 0.06, 0.045, MANE, MANE_HI, bend=(0, 0.05, 0))
        tuft("head", (x, 1.80, 0.56), (x * 2.2, 1.98 - abs(x), 0.56 - L * 0.8), 0.065, 0.05, MANE, MANE_HI, bend=(0, 0.04, 0))
    for x in (0.035, -0.035):
        tuft("jaw", (x, 1.48, 0.80), (x * 2, 1.36, 0.70), 0.06, 0.045, MANE, MANE_HI, normal=(0, 0, 1))

    # gạc pha lê: thân cong ra ngoài rồi vươn lên, năm nhánh
    def antler(s, _):
        def beam(path, radii, n, y0=1.82, y1=2.46):
            k = [0]

            def tone(q, no, c):
                k[0] += 1
                h = (q.y - y0) / (y1 - y0)
                lit = 0.5 + 0.5 * no.dot(Vector((-0.4, 0.65, 0.6)))
                return mix(mix(ICE_D, ICE, h * 1.2 + 0.25 * lit), ICE_HI, h * h * 0.55 + max(0, lit - 0.55) * 0.9) * (0.82 if k[0] % 2 else 1.08)

            return loft("head", [(s * (0.11 + (x - 0.11) * 0.72), 1.80 + (y - 1.80) * 0.74, z) for x, y, z in path], [q * 1.12 for q in radii], n, tone, smooth=0, glow=0.6, up=(0, 0, 1))

        beam([(0.11, 1.80, 0.56), (0.24, 1.97, 0.52), (0.45, 2.10, 0.44), (0.63, 2.28, 0.38), (0.69, 2.50, 0.38), (0.62, 2.74, 0.44)], [0.068, 0.072, 0.074, 0.064, 0.048, 0.004], 6)
        for path, rr in (([(0.20, 1.92, 0.54), (0.23, 2.02, 0.72), (0.22, 2.18, 0.84)], (0.05, 0.045)), ([(0.36, 2.05, 0.47), (0.36, 2.22, 0.50), (0.31, 2.42, 0.56)], (0.052, 0.046)), ([(0.52, 2.16, 0.42), (0.68, 2.20, 0.44), (0.84, 2.32, 0.50)], (0.052, 0.044)),
                         ([(0.66, 2.36, 0.38), (0.80, 2.46, 0.34), (0.88, 2.62, 0.34)], (0.048, 0.04)), ([(0.67, 2.42, 0.38), (0.58, 2.52, 0.30), (0.50, 2.66, 0.24)], (0.042, 0.034))):
            beam(path, [*rr, 0.004], 5)
        # vòng đá ở gốc gạc
        rock("head", (s * 0.115, 1.83, 0.55), (0.10, 0.06, 0.10), 8, 8, 0, rot=(0, 0, -0.6 * s), base=ROCK, vary=0.15)

    mirror(antler)
    xf(parts[n0:], (0, 1.60, 0.50), (-0.14, 0, 0), k=1.34)

    # bờm: nhiều lớp lông nhọn rủ xuống ngực và dọc gáy
    rng = random.Random(8)
    for row, (y, z, r, L, n, bone) in enumerate(((1.52, 0.52, 0.19, 0.26, 7, "neck"), (1.36, 0.47, 0.235, 0.30, 8, "neck"), (1.20, 0.40, 0.28, 0.27, 8, "neck"))):
        for i in range(n):
            a = (i + (0.5 if row % 2 else 0)) / n * TAU
            x, w = math.sin(a), math.cos(a)
            b = Vector((x * r * 0.9, y + 0.02 - w * 0.06, z + w * r * 0.85))
            t = b + Vector((x * 0.13, -L * (0.75 + 0.25 * w) + rng.uniform(-0.03, 0.03), w * 0.10 - (0.10 if w < 0 else 0)))
            tuft(bone, b, t, 0.10, 0.05, MANE, MANE_HI, bend=(x * 0.05, 0.03, w * 0.06), normal=(x, 0.3, w))
    for i in range(4):
        k = i / 3
        b = Vector((0, 1.66 - 0.42 * k, 0.38 - 0.18 * k))
        tuft("neck", b, b + Vector((0, 0.13, -0.27)), 0.085, 0.06, MANE, MANE_HI, bend=(0, 0.04, 0), normal=(0, 0.7, 0.7))

    # giáp vai đá phủ rêu, chữ cổ phát sáng
    def rune(bone, target, view, org, lines, w=0.034, s=1):
        for ln in lines:
            for a, b in zip(ln, ln[1:]):
                d = Vector((b[0] - a[0], b[1] - a[1])).normalized()
                o = Vector((-d.y, d.x)) * w / 2
                e = d * w / 2
                q = [(a[0] - e.x + o.x, a[1] - e.y + o.y), (a[0] - e.x - o.x, a[1] - e.y - o.y), (b[0] + e.x - o.x, b[1] + e.y - o.y), (b[0] + e.x + o.x, b[1] + e.y + o.y)]
                decal(bone, target, [flip(q, s)], 0.014, mix(ICE, ICE_HI, 0.35), 1.0, view=view, org=org, wall=0.03)

    def armour(s, L):
        pad = rock("chest", (s * 0.40, 1.10, 0.26), (0.155, 0.27, 0.28), 13, 21 + s, 0.022, rot=(0, 0, s * 0.30), base=ROCK, edge=ROCK_HI, vary=0.12)
        rune("chest", pad, (s, 0.25, 0.25), (s * 0.40, 1.10, 0.26), [[(-0.10, 0.05), (-0.03, 0.12), (0.07, 0.08), (0.07, -0.05), (-0.02, -0.09), (-0.02, 0.01)]], s=-s)
        for y, z, h, sd in ((1.36, 0.14, 0.17, 41), (1.33, 0.36, 0.13, 43)):
            rock("chest", (s * 0.40, y, z), (0.085, h, 0.095), 9, sd, 0, rot=(-0.25, 0, -s * 0.35), base=ROCK_D if sd == 41 else ROCK, vary=0.16)
        m = rock("chest", (s * 0.36, 1.33, 0.25), (0.15, 0.09, 0.22), 11, 25 + s, 0, rot=(0, 0, -s * 0.4), base=MOSS, jitter=0.4, vary=0.12)
        paint(m, lambda q, n, c: mix(c * 0.8, MOSS_HI, n.y) if n.y > 0 else c * 0.7)
        # tấm chắn ngực hai bên
        col = rock("chest", (s * 0.17, 0.87, 0.60), (0.18, 0.185, 0.12), 11, 31 + s, 0.018, rot=(-0.25, s * 0.5, s * 0.2), base=ROCK, edge=ROCK_HI, vary=0.12)
        rune("chest", col, (s * 0.45, 0.35, 1), (s * 0.18, 0.87, 0.60), [[(-0.07, 0.08), (-0.06, -0.05), (0.05, -0.06), (0.055, 0.03), (0.0, 0.03)]], 0.034, s)
        # vân sáng trên đùi sau
        rune("bu." + L, parts_of["thigh" + L], (s, 0.1, 0.0), (s * 0.2, 0.90, -0.42), [[(-0.07, 0.10), (0.06, 0.06), (-0.04, -0.02), (0.07, -0.08)]], 0.030, -s)

    parts_of = {}

    def legs(s, L):
        dark = lambda a, b: lambda q, n, c: g(q, n, mix(b, a, (q.y - 0.15) * 2.2))
        loft("fu." + L, [(s * 0.21, 1.00, 0.30), (s * 0.23, 0.80, 0.31), (s * 0.225, 0.50, 0.29)], [(0.13, 0.20), (0.125, 0.18), (0.085, 0.11)], 8, dark(COAT, COAT_D), smooth=0, up=(0, 0, 1))
        loft("fl." + L, [(s * 0.225, 0.54, 0.29), (s * 0.225, 0.30, 0.30), (s * 0.225, 0.12, 0.31)], [(0.080, 0.098), (0.070, 0.086), (0.082, 0.100)], 7, dark(COAT, COAT_D), smooth=0, up=(0, 0, 1))
        knee = rock("fl." + L, (s * 0.225, 0.47, 0.345), (0.115, 0.125, 0.105), 10, 51 + s, 0.014, base=ROCK, edge=ROCK_HI, vary=0.12)
        parts_of["thigh" + L] = loft("bu." + L, [(s * 0.19, 1.02, -0.42), (s * 0.22, 0.82, -0.41), (s * 0.21, 0.56, -0.35)], [(0.14, 0.26), (0.14, 0.23), (0.088, 0.125)], 8, dark(COAT, COAT_D), smooth=0, up=(0, 0, 1))
        loft("bl." + L, [(s * 0.21, 0.60, -0.36), (s * 0.21, 0.42, -0.50), (s * 0.21, 0.13, -0.47)], [(0.084, 0.11), (0.074, 0.092), (0.082, 0.10)], 7, dark(COAT, COAT_D), smooth=0, up=(0, 0, 1))
        for bone, z in (("fl." + L, 0.31), ("bl." + L, -0.47)):
            # móng chẻ + túm lông cổ chân
            for k in (1, -1):
                loft(bone, [(s * 0.222 + k * 0.042, 0.13, z - 0.01), (s * 0.222 + k * 0.046, 0.06, z + 0.03), (s * 0.222 + k * 0.048, 0.0, z + 0.04)], [(0.050, 0.095), (0.058, 0.125), (0.062, 0.14)], 5, lambda q, n, c: g(q, n, HOOF), smooth=0, up=(0, 0, 1))
            for a in (0.9, 2.4, 3.9, 5.4):
                d = Vector((math.sin(a), 0, math.cos(a)))
                b = Vector((s * 0.222, 0.20, z)) + d * 0.045
                tuft(bone, b, b + d * 0.085 + Vector((0, -0.13, 0)), 0.045, 0.028, MANE * 0.9, MANE_HI, bend=d * 0.03, normal=d)

    mirror(legs)
    mirror(armour)
    for c, rad, sd in (((0.09, 1.215, -0.44), (0.19, 0.065, 0.20), 61), ((-0.14, 1.19, -0.16), (0.15, 0.06, 0.14), 62)):
        m = rock("hips", c, rad, 11, sd, 0, rot=(0, 0, 0.1), base=MOSS, jitter=0.4, vary=0.12)
        paint(m, lambda q, n, c: mix(c * 0.8, MOSS_HI, n.y) if n.y > 0 else c * 0.7)
    for x, L in ((0, 0.34), (0.06, 0.26), (-0.06, 0.26)):
        tuft("tail", (x, 1.04, -0.60), (x * 2.4, 1.14 + L * 0.2, -0.64 - L), 0.085, 0.055, mix(COAT, MANE, 0.5) if x else COAT_D, MANE_HI, bend=(0, 0.05, 0))

    # thân bè ngang và ngắn lại kiểu hoạt hình, đầu giữ nguyên tỉ lệ
    X, Z = 1.16, 0.84
    for p in parts:
        if p["bone"] in ("head", "jaw"):
            p["v"] = [q + Vector((0, 0, 0.52 * (Z - 1))) for q in p["v"]]
        else:
            p["v"] = [Vector((q.x * X, q.y, q.z * Z)) for q in p["v"]]

    J = [("root", None, (0, 0.92, 0)), ("hips", "root", (0, 0.92, -0.05)), ("chest", "root", (0, 0.92, -0.02)), ("neck", "chest", (0, 1.06, 0.30)), ("head", "neck", (0, 1.56, 0.52)), ("jaw", "head", (0, 1.53, 0.80)), ("tail", "hips", (0, 1.04, -0.60))]
    for s, L in ((1, "l"), (-1, "r")):
        J += [("fu." + L, "chest", (s * 0.21, 0.92, 0.30)), ("fl." + L, "fu." + L, (s * 0.225, 0.52, 0.29)), ("bu." + L, "hips", (s * 0.19, 0.92, -0.40)), ("bl." + L, "bu." + L, (s * 0.21, 0.58, -0.36))]
    J = [(n, q, (x * X, y, z * Z if n != "jaw" else z - 0.52 * (1 - Z))) for n, q, (x, y, z) in J]

    def walk(t):
        # bước bốn nhịp, đầu ngẩng cao
        a = t * TAU
        q = {"root": (0.02 * math.sin(2 * a), 0, 0.03 * math.sin(a), 0, 0, 0), "hips": (0, 0.06 * math.sin(a), 0.03 * math.sin(a + 1)), "chest": (0.02 * math.sin(2 * a + 1), -0.05 * math.sin(a), 0), "neck": (-0.10 + 0.06 * math.sin(2 * a + 0.4), 0.04 * math.sin(a), 0),
             "head": (-0.02 - 0.05 * math.sin(2 * a - 0.2), 0.04 * math.sin(a - 0.5), 0.02 * math.sin(a)), "jaw": (0.04, 0, 0), "tail": (0.15 + 0.12 * math.sin(2 * a), 0.25 * math.sin(a), 0)}
        for L, ph, front in (("l", 0.0, 1), ("r", math.pi, 1), ("l", -math.pi / 2, 0), ("r", math.pi / 2, 0)):
            p = a + ph
            lift = max(0, math.cos(p))
            if front:
                q["fu." + L] = (-0.48 * math.sin(p) - 0.38 * lift, 0, 0)
                q["fl." + L] = (1.20 * lift**1.2, 0, 0)
            else:
                q["bu." + L] = (-0.42 * math.sin(p) - 0.12 * lift, 0, 0)
                q["bl." + L] = (0.60 * lift, 0, 0)
        return stand(J, q)

    def gore(t):
        # chồm nhẹ lên, bổ cặp gạc xuống
        up = track(t, (0, 0), (0.42, 1), (0.60, 0), (1, 0))
        dn = track(t, (0, 0), (0.42, 0), (0.60, 1), (0.74, 0.95), (1, 0))
        q = {"root": (-0.42 * up + 0.12 * dn, 0, 0, 0, 0, -0.08 * up + 0.20 * dn), "neck": (-0.22 * up + 0.72 * dn, 0, 0), "head": (-0.12 * up + 0.50 * dn, 0, 0), "jaw": (0.30 * up + 0.1 * dn, 0, 0), "tail": (0.5 * up, 0, 0),
             "fu.l": (-0.75 * up - 0.42 * dn, 0, 0), "fl.l": (1.25 * up + 0.18 * dn, 0, 0), "fu.r": (-0.45 * up - 0.16 * dn, 0, 0), "fl.r": (1.0 * up + 0.10 * dn, 0, 0)}
        for L in "lr":
            q["bu." + L] = (0.36 * up + 0.10 * dn, 0, 0)
            q["bl." + L] = (0.10 * up - 0.05 * dn, 0, 0)
        return stand(J, q)

    def roar(t):
        # ngẩng đầu, gạc ngả ra sau, rống rung đầu
        k = track(t, (0, 0), (0.18, -0.35), (0.40, 1), (0.78, 1), (1, 0))
        sh = math.sin(t * 46) * 0.035 * ease(t, 0.35, 0.45) * (1 - ease(t, 0.72, 0.82))
        hi, lo = max(0, k), max(0, -k)
        q = {"root": (-0.10 * hi + 0.06 * lo, 0, 0, 0, 0, -0.03 * hi), "chest": (-0.05 * hi, 0, 0), "neck": (-0.28 * hi + 0.5 * lo, sh, 0), "head": (-0.52 * hi + 0.35 * lo, sh * 1.6, sh), "jaw": (0.72 * hi, 0, 0), "tail": (0.6 * hi, 0, 0),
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

    return J, {"walk": (1.2, [walk(i / 12) for i in range(12)]), "attack": (0.9, [gore(i / 10) for i in range(11)]), "roar": (1.6, [roar(i / 11) for i in range(12)]), "death": (1.3, [die(i / 10) for i in range(11)])}, 1.98


# ───────────── dựng, kiểm tra, chụp ─────────────

GRASS, ROAD = lin("#63c79a"), lin("#e9dcc0")
SKY = (0.62, 0.68, 0.74)


def on(geo, color):
    """Thêm mặt đất màu `color` vào ảnh xem trước, ánh sáng vẫn trung tính"""
    n = len(geo["P"])
    c = tuple(int(round(math.sqrt(x / 1.2) * 255)) for x in color)
    return dict(P=geo["P"] + [(x, -0.02, z) for x, z in ((-9, -9), (-9, 9), (9, 9), (9, -9))], C=geo["C"] + [c] * 4, G=geo["G"] + [1.0] * 4, J=geo["J"] + [len(geo["joints"])] * 4,
                I=geo["I"] + [n, n + 1, n + 2, n, n + 2, n + 3], joints=geo["joints"] + [("đất", None, (0, 0, 0))])


def check(geo, clips):
    """In điểm thấp nhất của từng động tác, kể cả giữa hai tư thế"""
    n = [j[0] for j in geo["joints"]]
    for c, (_, keys) in clips.items():
        lo = []
        for i, a in enumerate(keys):
            b = keys[(i + 1) % len(keys)] if c == "walk" else keys[min(i + 1, len(keys) - 1)]
            for f in (0, 0.5):
                pose = {k: [x + (y - x) * f for x, y in zip((*a.get(k, ()), *(0,) * (6 - len(a.get(k, ())))), (*b.get(k, ()), *(0,) * (6 - len(b.get(k, ())))))] for k in n}
                ys = [q.y for q in posed(geo, pose)]
                lo.append(min(ys))
        print(f"  {c}: thấp nhất {min(lo):.3f} … {max(lo):.3f}, tư thế cuối cao {max(ys):.2f}")


for name, make in (("nam-doc", mushroom), ("cay-ma", stump), ("ma-troi", wisp), ("huou-suong", stag)):
    if ONLY and ONLY != name:
        continue
    parts.clear()
    joints, clips, height = make()
    geo = save(os.path.join(OUT, name + ".glb"), name, parts, joints, clips, dict(height=height), reach=0.35, floor=0.5)
    check(geo, clips)
    if SHOTS:
        top = max(p[1] for p in geo["P"])
        span = max(top, 2 * max(abs(p[0]) for p in geo["P"])) * 1.28
        c = (0, top * 0.5, 0)
        s = os.path.join(SHOTS, name)
        sky = SKY
        grass, road = on(geo, GRASS), on(geo, ROAD)
        rest = clips["walk"][1][0]
        shoot(s + "-a", [(grass, {})], [("truoc", 0, 0.1), ("cheo", 0.7, 0.35), ("ben", 1.57, 0.1), ("sau", 2.6, 0.7)], 420, span, c, sky)
        shoot(s + "-g", [(grass, rest)], [("game", 0.4, 0.85), ("game2", -0.9, 0.85), ("game3", 1.6, 0.85)], 420, span, c, sky)
        shoot(s + "-r", [(road, rest)], [("game", 0.0, 0.85)], 420, span, c, sky)
        for tag, (_, keys) in clips.items():
            shoot(f"{s}-{tag}", [(grass, k) for k in keys], [("g", 1.2, 0.2)] if tag == "walk" else [("g", 0.9, 0.45)], 220, span * 1.2, c, sky)
