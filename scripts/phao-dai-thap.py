"""
Dựng sáu loại tháp, mỗi loại ba cấp, của game Pháo Đài Pha Lê bằng Blender chạy nền (PLAN-do-hoa-moi.md mục 8). Thiết kế riêng.

  blender -b --python-use-system-env --python scripts/phao-dai-thap.py -- public/games/phao-dai/thap [thư-mục-ảnh] [tên,tên…]
  blender -b --python-use-system-env --python scripts/phao-dai-thap.py -- thumb public/games/phao-dai/art [thư-mục-ảnh] [loại,loại…]

Ra <loại>-<cấp>.glb (thân, gốc ở chân), phao-dau-<cấp>.glb (nòng pháo) và no-dau-<cấp>.glb (nỏ), gốc ở trục xoay trên sàn, hướng +z.
extras.top = độ cao mặt sàn đỉnh tháp (Trại Lính: độ cao mái), phải khớp TOWER_TOP trong components/phao-dai/Towers.tsx (có test).
Cách `thumb` vẽ ảnh thẻ nền trong suốt thap-<loại>.webp 160×160 (cấp 2, có đầu xoay); cần python3 hệ thống có PIL.
Biến môi trường NGUOI=1: ảnh xem trước có thêm người canh giả để xem chỗ đứng.
"""
import math
import os
import random
import subprocess
import sys

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from phao_dai_blender import Clay, add, ball, column, corners, crystal, lin, loft, mix, paint, parts, ramp, save, shoot, tuft  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1 :]
THUMB = ARGS[0] == "thumb"
if THUMB:
    ARGS = ARGS[1:]
OUT = ARGS[0]
SHOTS = (ARGS[1] or None) if len(ARGS) > 1 else None
ONLY = ARGS[2].split(",") if len(ARGS) > 2 else None
R = "root"
TAU = math.tau
O = (0, 0, 0)
TOP = dict(cannon=(0.95, 1.2, 1.5), tesla=(1.3, 1.55, 1.8), frost=(1.2, 1.45, 1.7), archer=(1.2, 1.45, 1.75), alchemy=(0.95, 1.2, 1.45), barracks=(0.8, 1.4, 1.85))

GOLD, GOLD_HI, GOLD_D = lin("#eda21c"), lin("#ffe588"), lin("#a8620f")
WOOD, WOOD_HI, WOOD_D = lin("#8a5530"), lin("#c98d50"), lin("#553119")
IRON, IRON_HI = lin("#3a3f52"), lin("#8791ad")
COP, COP_HI = lin("#b4501f"), lin("#ffb27c")
VOID = lin("#1c1522")


# ───────────── đồ nghề: mặt rời, tường xếp đá, vòm cửa, mái, pha lê ─────────────


class Faces:
    """Gom các mặt rời thành một phần; mỗi mặt tự lật cho pháp tuyến hướng về `to`"""

    def __init__(self):
        self.v, self.f, self.c = [], [], []

    def q(self, pts, col, to):
        pts = [Vector(p) for p in pts]
        n = sum((pts[i].cross(pts[(i + 1) % len(pts)]) for i in range(len(pts))), Vector())
        if n.dot(Vector(to)) < 0:
            pts = pts[::-1]
        k = len(self.v)
        self.v += pts
        self.f.append(list(range(k, k + len(pts))))
        self.c.append(np.clip(col, 0, 1))

    def done(self, glow=0.0):
        if not self.f:
            return None
        p = add(R, "stone", self.v, self.f, self.c)
        p.update(smooth=0, glow=glow)
        return p


def polar(a, r, y=0.0):
    return Vector((math.sin(a) * r, y, math.cos(a) * r))


def corner(c, n, k, r, y, turn=0.0):
    """Góc thứ k của đa giác n cạnh, r = khoảng cách từ tâm tới cạnh; cạnh số 0 quay về +z"""
    a = turn + (k - 0.5) / n * TAU
    return Vector(c) + polar(a, r / math.cos(math.pi / n), y)


def skirt(c, n, prof, cols, turn=0.0, glow=0.0, smooth=0):
    """Gờ, đai, bậc: prof đi từ dưới lên rồi vòng vào trong, mỗi đoạn một màu"""
    v = [corner(c, n, k, r, y, turn) for y, r in prof for k in range(n)]
    f, col = [], []
    for i in range(len(prof) - 1):
        q = cols[min(i, len(cols) - 1)]
        for k in range(n):
            k2 = (k + 1) % n
            f.append([i * n + k, i * n + k2, (i + 1) * n + k2, (i + 1) * n + k])
            col.append(q * (1.06 if k % 2 else 0.95))
    p = add(R, "stone", v, f, col)
    p.update(smooth=smooth, glow=glow)
    return p


def disc(c, n, r, y, col, turn=0.0, glow=0.0):
    p = add(R, "stone", [corner(c, n, k, r, y, turn) for k in range(n)], [list(range(n))], [col])
    p["glow"] = glow
    return p


def planks(c, n, r, y, strips, cols, turn=0.0):
    """Sàn ván: đa giác n cạnh xẻ thành từng thanh dọc"""
    poly = [corner(c, n, k, r, y, turn) for k in range(n)]
    x0, x1 = min(p.x for p in poly), max(p.x for p in poly)

    def half(pts, x, s):
        out = []
        for p, q in zip(pts, pts[1:] + pts[:1]):
            a, b = (p.x - x) * s, (q.x - x) * s
            if a >= 0:
                out.append(p)
            if a * b < 0:
                out.append(p.lerp(q, a / (a - b)))
        return out

    m = Faces()
    for k in range(strips):
        q = half(half(poly, x0 + (x1 - x0) * k / strips, 1), x0 + (x1 - x0) * (k + 1) / strips, -1)
        if len(q) > 2:
            m.q(q, cols[k % len(cols)], (0, 1, 0))
    return m.done()


def brick(c, size, side, top, yaw=0.0, ch=0.028):
    """Khối đá không đáy, vát cạnh trên cho sáng viền (18 tam giác); c = tâm đáy"""
    w, h, d = size[0] / 2, size[1], size[2] / 2
    X, Z, c = polar(yaw + TAU / 4, 1), polar(yaw, 1), Vector(c)
    ring = lambda w, d, y: [c + X * (w * a) + Z * (d * b) + Vector((0, y, 0)) for a, b in ((-1, 1), (1, 1), (1, -1), (-1, -1))]
    v = ring(w, d, 0) + ring(w, d, h - ch) + ring(w - ch, d - ch, h)
    f, col = [], []
    for k in range(4):
        k2 = (k + 1) % 4
        f += [[k, k2, 4 + k2, 4 + k], [4 + k, 4 + k2, 8 + k2, 8 + k]]
        col += [side * (1.0 if k == 0 else 0.9), top * 1.1]
    p = add(R, "stone", v, f + [[8, 9, 10, 11]], [np.clip(q, 0, 1) for q in col + [top]])
    return p


def beam(a, b, w, h, lo=WOOD, hi=WOOD_HI, end=None, up=(0, 1, 0)):
    """Thanh gỗ vuông từ a tới b; mặt ngửa sáng, hai đầu màu thớ gỗ"""
    a, b = Vector(a), Vector(b)
    t = (b - a).normalized()
    s = t.cross(Vector(up))
    s = (s if s.length > 0.05 else t.cross(Vector((0, 0, 1)))).normalized()
    u = s.cross(t).normalized()
    m = Faces()
    P = lambda o, i, j: o + s * (w / 2 * i) + u * (h / 2 * j)
    for (i, j), to in ((((1, 1), (1, -1)), s), (((-1, 1), (-1, -1)), -s), (((1, 1), (-1, 1)), u), (((1, -1), (-1, -1)), -u)):
        m.q([P(a, *i), P(b, *i), P(b, *j), P(a, *j)], mix(lo, hi, 0.45 + 0.55 * to.y + 0.2 * to.z), to)
    for o, to in ((a, -t), (b, t)):
        m.q([P(o, 1, 1), P(o, -1, 1), P(o, -1, -1), P(o, 1, -1)], hi if end is None else end, to)
    return m.done()


def crown(c, n, r, y, size, side, top, start=0.0):
    """Răng thành quanh vành tròn"""
    for k in range(n):
        a = start + k / n * TAU
        brick(Vector(c) + polar(a, r, y), size, side * (1.08 if k % 2 else 0.95), top, a)


def arch(a, r, y, w, h, ring, lo, hi, fill="wood", depth=0.07, c=O, col=None, n=4):
    """Cửa vòm trên mặt tường hướng a, cách tâm r: vòng đá xen màu + cánh gỗ / song sắt / ô tối / ô sáng"""
    d, t, o = polar(a, 1), polar(a + TAU / 4, 1), Vector(c) + polar(a, r, y)
    P = lambda u, v, z: o + t * u + Vector((0, v, 0)) + d * z

    def line(e):
        rr, ys = w / 2 + e, h - w / 2
        return [(-rr, 0), (-rr, ys * 0.5), *((-math.cos(k / n * math.pi) * rr, ys + math.sin(k / n * math.pi) * rr) for k in range(n + 1)), (rr, ys * 0.5), (rr, 0)]

    m, A, B = Faces(), line(0), line(ring)
    for i in range(len(A) - 1):
        q = mix(lo, hi, 0.9 if i % 2 else 0.45)
        m.q([P(*A[i], depth), P(*B[i], depth), P(*B[i + 1], depth), P(*A[i + 1], depth)], q, d)
        out = t * (B[i][0] + B[i + 1][0]) + Vector((0, 1e-3 + (i not in (0, len(A) - 2)) * 0.5, 0))
        m.q([P(*B[i], 0), P(*B[i + 1], 0), P(*B[i + 1], depth), P(*B[i], depth)], q * 0.9, out)
        m.q([P(*A[i], 0), P(*A[i + 1], 0), P(*A[i + 1], depth), P(*A[i], depth)], q * 0.6, -out)
    m.done()
    top = lambda u: h - w / 2 + math.sqrt(max(0, w * w / 4 - u * u))
    m = Faces()
    z = 0.012
    if fill == "wood":
        N = 4
        for k in range(N):
            u0, u1 = -w / 2 + w * k / N, -w / 2 + w * (k + 1) / N
            m.q([P(u0, 0, z), P(u1, 0, z), P(u1, top(u1), z), P((u0 + u1) / 2, top((u0 + u1) / 2), z), P(u0, top(u0), z)], mix(WOOD_D, WOOD, 0.9 if k % 2 else 0.35), d)
        for v in (h * 0.22, h * 0.6):
            m.q([P(-w / 2, v, z * 2), P(w / 2, v, z * 2), P(w / 2, v + 0.035, z * 2), P(-w / 2, v + 0.035, z * 2)], IRON_HI * 0.6, d)
        m.q([P(w * 0.22, h * 0.42, z * 3), P(w * 0.36, h * 0.42, z * 3), P(w * 0.36, h * 0.5, z * 3), P(w * 0.22, h * 0.5, z * 3)], GOLD, d)
    else:
        m.q([P(u, v, z) for u, v in A], VOID if col is None else col, d)
    m.done(0.9 if fill == "glow" else 0.0)
    if fill == "bars":
        m, e = Faces(), 0.016
        for k in range(3):
            u = (k - 1) * w * 0.28
            m.q([P(u - e, 0, z * 3), P(u + e, 0, z * 3), P(u + e, top(u), z * 3), P(u - e, top(u), z * 3)], IRON_HI, d)
        for v in (0.25, 0.55):
            m.q([P(-w / 2, h * v, z * 2.5), P(w / 2, h * v, z * 2.5), P(w / 2, h * v + e * 2, z * 2.5), P(-w / 2, h * v + e * 2, z * 2.5)], IRON_HI * 0.75, d)
        m.done()
    if fill == "glow":
        m = Faces()
        hot = mix(col, np.ones(3), 0.6)
        m.q([P(u * 0.5, v * 0.72 + h * 0.06, z * 2) for u, v in A], hot, d)
        m.done(1.0)


def steps(a, r, w, n, lo, hi, c=O):
    """Bậc thềm trước cửa, thấp hơn vạch cấp vàng trên đế"""
    for k in range(n):
        brick(Vector(c) + polar(a, r + 0.05 * k), (w - 0.03 * k, 0.04 + 0.05 * (n - 1 - k), 0.12), mix(lo, hi, 0.4), hi, a, 0.012)


def banner(a, r, y, w, h, cloth, c=O, hi=None, gem=None):
    """Cờ phướn rủ: viền vàng, hai nửa hai sắc, huy hiệu thoi"""
    d, t, o = polar(a, 1), polar(a + TAU / 4, 1), Vector(c) + polar(a, r, y)
    P = lambda u, v, z: o + t * u + Vector((0, v, 0)) + d * z
    m = Faces()
    S = [(-w, 0), (w, 0), (w, -h * 0.74), (0, -h), (-w, -h * 0.74)]
    m.q([P(u, v, 0.03) for u, v in S], GOLD, d)
    for (u, v), (p, q) in zip(S, S[1:] + S[:1]):
        m.q([P(u, v, 0.03), P(p, q, 0.03), P(p, q, -0.02), P(u, v, -0.02)], GOLD_D, t * (u + p) + Vector((0, v + q + h, 0)))
    e = w * 0.74
    hi = cloth * 1.35 if hi is None else hi
    m.q([P(-e, 0, 0.042), P(0, 0, 0.042), P(0, -h * 0.9, 0.042), P(-e, -h * 0.69, 0.042)], hi, d)
    m.q([P(0, 0, 0.042), P(e, 0, 0.042), P(e, -h * 0.69, 0.042), P(0, -h * 0.9, 0.042)], cloth, d)
    g = w * 0.42
    m.q([P(0, -h * 0.4 + g * 1.3, 0.055), P(g, -h * 0.4, 0.055), P(0, -h * 0.4 - g * 1.3, 0.055), P(-g, -h * 0.4, 0.055)], GOLD_HI if gem is None else gem, d)
    m.done()
    beam(P(-w * 1.25, 0.015, 0.03), P(w * 1.25, 0.015, 0.03), 0.05, 0.045, GOLD_D, GOLD_HI)


def shield(a, r, y, s, cloth, c=O, hi=None, tilt=0.0):
    """Khiên viền vàng, hai nửa, núm giữa"""
    d, t, o = polar(a, 1), polar(a + TAU / 4, 1), Vector(c) + polar(a, r, y)
    up = (Vector((0, 1, 0)) - d * tilt).normalized()
    n = t.cross(up)
    P = lambda u, v, z: o + t * (u * s) + up * (v * s) + n * z
    S = [(-0.5, 0.5), (0, 0.6), (0.5, 0.5), (0.47, -0.1), (0, -0.65), (-0.47, -0.1)]
    m = Faces()
    for (u, v), (p, q) in zip(S, S[1:] + S[:1]):
        m.q([P(u, v, 0), P(p, q, 0), P(p * 0.95, q * 0.95, 0.06), P(u * 0.95, v * 0.95, 0.06)], GOLD, t * (u + p) + up * (v + q + 0.05))
        m.q([P(u * 0.95, v * 0.95, 0.06), P(p * 0.95, q * 0.95, 0.06), P(p * 0.74, q * 0.74, 0.07), P(u * 0.74, v * 0.74, 0.07)], GOLD_HI, n)
    hi = cloth * 1.5 if hi is None else hi
    I = [(u * 0.74, v * 0.74) for u, v in S]
    m.q([P(*q, 0.07) for q in (I[0], I[1], I[4], I[5])], hi, n)
    m.q([P(*q, 0.07) for q in (I[1], I[2], I[3], I[4])], cloth, n)
    for k in range(4):
        a0, a1 = k * TAU / 4, (k + 1) * TAU / 4
        m.q([P(math.sin(a0) * 0.2, math.cos(a0) * 0.2, 0.07), P(math.sin(a1) * 0.2, math.cos(a1) * 0.2, 0.07), P(0, 0, 0.11)], GOLD_HI if k in (0, 3) else GOLD, n)
    m.done()


def shard(base, way, r, h, lo, hi, rng, sides=5, glow=0.3, waist=0.62):
    """Tinh thể mọc từ mặt đất: gốc thon, vai phình, một đầu nhọn lệch"""
    base, up = Vector(base), Vector(way).normalized()
    s = up.cross(Vector((0.3, 0.1, 1))).normalized()
    t = s.cross(up)
    a0 = rng.uniform(0, TAU)
    ring = lambda rr, hh: [base + up * hh + (s * math.cos(a0 + k / sides * TAU) + t * math.sin(a0 + k / sides * TAU)) * rr * (1.14 if k % 2 else 0.92) for k in range(sides)]
    A, B = ring(r * 0.72, 0), ring(r, h * waist)
    tip = base + up * h + s * r * rng.uniform(-0.3, 0.3)
    m = Faces()
    sun = Vector((-0.45, 0.6, 0.66))
    for k in range(sides):
        k2 = (k + 1) % sides
        mid = (A[k] + A[k2] + B[k] + B[k2]) / 4
        to = mid - (base + up * (mid - base).dot(up))
        w = 0.32 + 0.5 * to.normalized().dot(sun) + (0.12 if k % 2 else -0.08)
        m.q([A[k], A[k2], B[k2], B[k]], mix(lo, hi, w), to)
        m.q([B[k], B[k2], tip], mix(lo, hi, w + 0.36), to)
    return m.done(glow)


def pipe(path, r, lo=COP, hi=COP_HI, sides=6, smooth=60, glow=0.0):
    return loft(R, path, [r] * len(path) if isinstance(r, (int, float)) else r, sides, lambda q, n, c: mix(lo, hi, 0.35 + 0.5 * n.y + 0.2 * n.z), smooth=smooth, glow=glow)


def orb(c, r, lo, hi, seg=7, ring=5, glow=0.0):
    p = ball(R, "stone", c, (r, r, r) if isinstance(r, (int, float)) else r, lo, hi, seg, ring)
    p.update(smooth=80, glow=glow)
    y0 = c[1]
    ry = r if isinstance(r, (int, float)) else r[1]
    return paint(p, lambda q, n, _: mix(lo, hi, 0.5 + 0.5 * (q.y - y0) / ry))


SNOW, SNOW_D = lin("#ffffff"), lin("#98c2ec")


def barrel(c, r, h, lo=WOOD, hi=WOOD_HI, lid=None):
    c = Vector(c)
    column(R, c, [(0, r * 0.82), (h * 0.5, r), (h, r * 0.82)], 8, ramp(lo, hi, c.y - h * 0.2, c.y + h), smooth=0)
    for y in (0.2, 0.72):
        skirt(c, 8, [(h * y, r * 0.96), (h * (y + 0.12), r * 0.96)], [IRON_HI * 0.7])
    if lid is not None:
        disc(c, 8, r * 0.66, h + 0.006, lid)


# ───────────── đồ nghề của Pháo, Sét, Băng: mặt cong liền, đá gối bo tròn, chuyển màu theo đỉnh ─────────────


def tone_a(lo, hi, y0, y1, cold=1.0):
    """Chuyển màu dọc: chân tối và lạnh, đỉnh sáng và ấm"""
    cool, warm = 1 + np.array([-0.14, -0.10, 0.12]) * cold, np.array([1.05, 1.02, 0.95])

    def fn(y, k=1.0):
        t = max(0.0, min(1.0, (y - y0) / (y1 - y0)))
        return mix(lo, hi, t) * mix(cool, warm, t) * k

    return fn


def skin_a(v, f, vc, smooth=60, glow=0.0):
    """Mặt liền tô màu theo đỉnh"""
    p = add(R, "stone", v, f, [np.zeros(3)] * len(f))
    p.update(vc=[np.clip(c, 0, 1) for c in vc], smooth=smooth, glow=glow)
    return p


def square_a(a, power):
    """Hệ số bán kính theo góc: power > 2 cho mặt bằng vuông bo góc"""
    return 1.0 if not power else (abs(math.sin(a)) ** power + abs(math.cos(a)) ** power) ** (-1 / power)


def lathe_a(c, n, prof, smooth=50, turn=0.0, glow=0.0, power=0, wob=None, close=False):
    """Khối tròn xoay liền mặt: prof = [(cao, bán kính, màu)…] từ dưới lên, vòng vào trong ở đỉnh. wob(k): dời (cao, bán kính) từng cột; close: bịt đỉnh"""
    c, v, vc, f = Vector(c), [], [], []
    for y, r, col in prof:
        for k in range(n):
            a = turn + k / n * TAU
            dy, dr = wob(k, y) if wob else (0, 0)
            v.append(c + polar(a, r * square_a(a, power) + dr, y + dy))
            vc.append(col)
    for i in range(len(prof) - 1):
        for k in range(n):
            k2 = (k + 1) % n
            if prof[i + 1][1] < 0.004:
                f.append([i * n + k, i * n + k2, (i + 1) * n + k])
            else:
                f.append([i * n + k, i * n + k2, (i + 1) * n + k2, (i + 1) * n + k])
    if close:
        f.append([(len(prof) - 1) * n + k for k in range(n)])
    return skin_a(v, f, vc, smooth, glow)


def stones_a(c, n, rows, tone, edge, rng, turn=0.0, power=0, gap=0.02, depth=0.035, spread=0.3, skip=None):
    """Tường đá gối: mỗi hàng n tảng so le, mặt phồng, kẽ tối, mép trên sáng. rows = [(cao, r)…]; skip(góc, hàng): bỏ tảng khuất sau cửa"""
    c, v, vc, f = Vector(c), [], [], []
    P = lambda a, r, y: c + polar(a, r * square_a(a, power), y)
    for i, ((ya, ra), (yb, rb)) in enumerate(zip(rows, rows[1:])):
        for s in range(n):
            a0 = turn + (2 * s + i % 2) / (2 * n) * TAU
            step = TAU / (2 * n)
            if skip and skip((a0 + step + math.pi) % TAU - math.pi, i):
                continue
            k, t = len(v), 1 + (rng.random() - 0.5) * spread
            for far in (0, 1):
                for top in (0, 1):
                    for j in range(3):
                        r, y = (rb, yb) if top else (ra, ya)
                        a = a0 + step * j
                        if far:
                            a += (1 - j) * gap / r
                            y += -gap if top else gap
                            v.append(P(a, r, y))
                            vc.append(mix(tone(y, t), edge, 0.55) if top else tone(y, t * 0.92))
                        else:
                            v.append(P(a, r - depth, y))
                            vc.append(tone(y, 0.42))
            # 0-2 chân ngoài, 3-5 đỉnh ngoài, 6-8 chân trong, 9-11 đỉnh trong
            for q in ((0, 1, 7, 6), (1, 2, 8, 7), (6, 7, 10, 9), (7, 8, 11, 10), (9, 10, 4, 3), (10, 11, 5, 4), (0, 6, 9, 3), (8, 2, 5, 11)):
                f.append([k + x for x in q])
    return skin_a(v, f, vc, 75)


def chip_a(a, y, w, h, prof, lo, hi, edge, c=O, rise=0.03):
    """Một tảng đá nổi trên tường cong (điểm xuyết thay cho cả bức tường gạch); prof: đường bao của tường, để tảng nằm áp sát"""
    c, v, vc = Vector(c), [], []
    Y, Q = [p[0] for p in prof], [p[1] for p in prof]
    r = float(np.interp(y + h / 2, Y, Q))
    for far in (0, 1):
        for top in (0, 1):
            for s in (-1, 1):
                m = 0.022 * far
                yy = y + (h - m if top else m)
                rr = float(np.interp(yy, Y, Q)) + (rise if far else -0.015)
                v.append(c + polar(a + s * (w / 2 - m) / r, rr, yy))
                vc.append((edge if top else hi) if far else lo)
    return skin_a(v, [[0, 1, 5, 4], [4, 5, 7, 6], [6, 7, 3, 2], [0, 4, 6, 2], [5, 1, 3, 7]], vc, 80)


def cob_a(c, size, lo, hi, edge, yaw=0.0, ch=0.04, taper=0.92, pitch=0.0, peak=0.0):
    """Khối đá bo góc không đáy (38 tam giác): chân tối, thân sáng dần, mép trên viền sáng; pitch: ngả ra ngoài; peak: đỉnh nhọn (24 tam giác)"""
    w, h, d = size[0] / 2, size[1], size[2] / 2
    X, Z, c = polar(yaw + TAU / 4, 1), polar(yaw, 1), Vector(c)
    U = (Vector((0, 1, 0)) + Z * pitch).normalized()

    def ring(k, y, e):
        x, z = w * k, d * k
        return [c + X * p + Z * q + U * y for p, q in ((-x + e, z), (x - e, z), (x, z - e), (x, -z + e), (x - e, -z), (-x + e, -z), (-x, -z + e), (-x, z - e))]

    if peak:
        v = ring(1, 0, ch) + ring(taper, h, ch) + [c + U * (h + peak)]
        f = [[k, (k + 1) % 8, 8 + (k + 1) % 8, 8 + k] for k in range(8)] + [[8 + k, 8 + (k + 1) % 8, 16] for k in range(8)]
        return skin_a(v, f, [lo] * 8 + [hi] * 8 + [edge], 40)
    v = ring(1, 0, ch) + ring(taper, h - ch, ch) + ring(taper - ch / max(w, d), h, ch * 0.8)
    f = [[i * 8 + k, i * 8 + (k + 1) % 8, (i + 1) * 8 + (k + 1) % 8, (i + 1) * 8 + k] for i in range(2) for k in range(8)] + [[16 + k for k in range(8)]]
    return skin_a(v, f, [lo] * 8 + [hi] * 8 + [edge] * 8, 100)


def ring_a(c, n, y, h, r, out, lo, hi, turn=0.0, power=0, smooth=80):
    """Đai kim loại tròn mập: dưới tối, trên sáng"""
    return lathe_a(c, n, [(y, r, lo * 0.6), (y + h * 0.22, r + out, lo), (y + h * 0.72, r + out, hi), (y + h, r, mix(lo, hi, 0.6))], smooth, turn, power=power)


def ball_a(c, r, lo, hi, seg=8, ring=5, glow=0.0):
    """Cầu mịn sáng trên tối dưới"""
    p = ball(R, "stone", c, (r, r, r), lo, hi, seg, ring)
    c = Vector(c)
    k = [max(0.0, min(1.0, 0.5 + 0.5 * ((v - c) / r).dot(Vector((-0.25, 0.88, 0.4))))) for v in p["v"]]
    p.update(smooth=180, glow=glow, vc=[np.clip(mix(lo, hi, t * t * (3 - 2 * t)), 0, 1) for t in k], vn=[(v - c).normalized() for v in p["v"]])
    return p


def rod_a(path, radii, cols, sides=6, up=(0, 1, 0), smooth=80, glow=0.0, power=1.0):
    """Ống cong mịn, mỗi điểm một màu"""
    n, at = len(path), [Vector(p) for p in path]
    p = loft(R, at, radii, sides, cols[0], smooth=smooth, glow=glow, up=up, power=power)
    p["vc"] = [np.clip(cols[min(i // sides, n - 1)] * (0.9 + 0.16 * (v - at[min(i // sides, n - 1)]).normalized().y), 0, 1) for i, v in enumerate(p["v"])]
    return p


def gem_a(base, way, r, h, lo, mid, hi, rng, sides=5, glow=0.2, waist=0.6, foot=0.7):
    """Tinh thể mặt phẳng, mỗi mặt chuyển màu từ gốc đậm lên ngọn sáng"""
    base, up = Vector(base), Vector(way).normalized()
    s = up.cross(Vector((0.3, 0.1, 1))).normalized()
    t, a0 = s.cross(up), rng.uniform(0, TAU)
    ring = lambda rr, hh: [base + up * hh + (s * math.cos(a0 + k / sides * TAU) + t * math.sin(a0 + k / sides * TAU)) * rr * (1.15 if k % 2 else 0.9) for k in range(sides)]
    A, B, tip = ring(r * foot, 0), ring(r, h * waist), base + up * h + s * r * rng.uniform(-0.3, 0.3)
    v, f, vc, sun = [], [], [], Vector((-0.45, 0.55, 0.7))
    for k in range(sides):
        k2 = (k + 1) % sides
        n = (A[k] + A[k2] + B[k] + B[k2]) / 4 - (base + up * h * waist / 2)
        g = 0.78 + 0.34 * n.normalized().dot(sun) + (0.12 if k % 2 else 0)
        for pts, cols in (([A[k], A[k2], B[k2], B[k]], [lo, lo, mid, mid]), ([B[k], B[k2], tip], [mix(mid, hi, 0.35), mix(mid, hi, 0.35), hi])):
            q = len(v)
            if sum((pts[i].cross(pts[(i + 1) % len(pts)]) for i in range(len(pts))), Vector()).dot(n) < 0:
                pts, cols = pts[::-1], cols[::-1]
            v += pts
            vc += [x * g for x in cols]
            f.append(list(range(q, q + len(pts))))
    return skin_a(v, f, vc, 0, glow)


def bolt_a(p, q, w, amp, rng, n=5, lo=None, hi=None):
    """Tia hồ quang gấp khúc, phát sáng"""
    p, q = Vector(p), Vector(q)
    d = (q - p).normalized()
    s = d.cross(Vector((0.2, 1, 0.3))).normalized()
    t = d.cross(s)
    pts = [p.lerp(q, i / n) + (s * (1 if i % 2 else -1) * rng.uniform(0.6, 1) + t * rng.uniform(-0.6, 0.6)) * (amp if 0 < i < n else 0) for i in range(n + 1)]
    return rod_a(pts, [w * 0.6] + [w] * (n - 1) + [w * 0.35], [mix(VIO_HI, np.ones(3), 0.5) if hi is None else hi] * (n + 1), 3, smooth=0, glow=1.0)


def dome_a(c, n, r, h, lo, hi, knob=None, flare=1.0):
    """Mái cong: flare > 1 thì võng vào như nón, = 1 thì tròn như chuông"""
    prof = [(0, r, lo)]
    if flare > 1:
        prof += [(h * t, r * (1 - t) ** flare, mix(lo, hi, 0.25 + 0.75 * t)) for t in (0.2, 0.55)]
    else:
        prof += [(h * math.sin(t), r * math.cos(t), mix(lo, hi, 0.2 + 0.8 * t)) for t in (0.45, 0.95)]
    lathe_a(c, n, prof + [(h, 0.002, hi)], 60 if flare > 1 else 80)
    if knob:
        ball_a(Vector(c) + Vector((0, h + knob * 0.5, 0)), knob, GOLD_D, GOLD_HI, 5, 3)


# ───────────── Pháo: lô cốt đá vàng, nòng sắt ─────────────

SAND, SAND_E = lin("#b06f2a"), lin("#ffe9b4")
RED, RED_HI = lin("#b5271c"), lin("#ff6a45")


def spike(a, b, r, c0, c1):
    """Gai chóp bốn cạnh, không đáy"""
    a, b = Vector(a), Vector(b)
    t = (b - a).normalized()
    s = t.cross(Vector((0, 1, 0)) if abs(t.y) < 0.8 else Vector((0, 0, 1))).normalized() * r
    u = t.cross(s)
    m, P = Faces(), (a + s, a + u, a - s, a - u)
    for k in range(4):
        to = P[k] + P[(k + 1) % 4] - a * 2
        m.q([P[k], P[(k + 1) % 4], b], mix(c0, c1, 0.5 + 0.5 * to.normalized().y), to)
    return m.done()


def deck_a(n, r, T, turn=0.0):
    planks(O, n, r, T + 0.006, 7, [WOOD_HI, WOOD_HI * 0.80, WOOD_HI * 0.92, WOOD_HI * 0.74], turn)


def bore_a(c, way, r, n=9):
    """Miệng nòng: đĩa đen dán trước mặt nòng"""
    c, d = Vector(c), Vector(way).normalized()
    s = d.cross(Vector((0, 1, 0))).normalized()
    u, m = s.cross(d), Faces()
    m.q([c + (s * math.cos(k / n * TAU) + u * math.sin(k / n * TAU)) * r for k in range(n)], VOID * 0.6, d)
    m.done()


def port_a(a, r, y, s=1.0):
    """Nòng đồng ngắn thò ra từ lỗ châu mai"""
    d = polar(a, 1)
    p = Vector((0, y, 0)) + d * (r - 0.05)
    at = lambda z: p + d * (z * s) + Vector((0, 0.12 * z * s, 0))
    rod_a([at(0), at(0.05), at(0.19), at(0.21), at(0.28)], [0.115 * s, 0.09 * s, 0.075 * s, 0.112 * s, 0.11 * s], [BRZ, IRON, IRON_HI, GOLD, GOLD_HI], 8, smooth=50)
    bore_a(at(0.287), d + Vector((0, 0.12, 0)), 0.072 * s, 8)


BRZ, BRZ_HI = lin("#8f4214"), lin("#f7a544")


def cannon(lv):
    """Cấp 1: ụ đá tròn đai đồng. Cấp 2: pháo đài vuông bo góc, bốn chòi mái đồng, hai nòng hông. Cấp 3: lâu đài mái đỏ, cổng lớn, cờ và lửa"""
    rng = random.Random(lv + 1)
    T = TOP["cannon"][lv]
    lo, hi, E, S = lin("#a85c26"), lin("#ffc75c"), lin("#fff0c0"), lin("#ffe09a")
    mer = (lin("#c98a45"), lin("#f6cd80"), lin("#fff3cc"))
    if lv == 0:
        t = tone_a(lo, hi, 0.0, 0.75, 0.4)
        lathe_a(O, 18, [(0, 0.90, lo * 0.7), (0.07, 0.90, t(0.35)), (0.11, 0.865, E * 0.9), (0.125, 0.78, lo * 0.6)], 50)
        stones_a(O, 9, [(0.11, 0.83), (0.38, 0.765), (0.66, 0.72)], t, S, rng)
        ring_a(O, 18, T - 0.21, 0.12, 0.825, 0.05, BRZ, BRZ_HI)
        lathe_a(O, 18, [(0.64, 0.70, lo * 0.5), (0.735, 0.83, t(0.5)), (T - 0.05, 0.845, t(0.75)), (T, 0.82, E), (T, 0.66, hi)], 50)
        for k in range(8):
            orb(polar(k / 8 * TAU, 0.875, T - 0.15), 0.034, GOLD, GOLD_HI, 4, 3)
        deck_a(12, 0.70, T)
        for k in range(8):
            a = TAU / 16 + k / 8 * TAU
            cob_a(polar(a, 0.755, T - 0.01), (0.34, 0.22, 0.19), *mer, a, 0.045, 0.9, 0.1)
        arch(0, 0.78, 0.02, 0.32, 0.50, 0.085, lin("#c98a45"), E, depth=0.10)
        steps(0, 0.88, 0.42, 1, SAND, SAND_E)
        for x, y, z in ((-1.1, 1, 0), (1.0, 1, 0.3), (0, 1, -1.5), (0, 2.5, -0.3)):
            ball_a(polar(-0.72, 0.86) + Vector((x * 0.09, y * 0.09, z * 0.09)), 0.09, IRON * 0.8, IRON_HI * 1.25, 6, 4)
        return

    h, H = ((0.73, 0.56), (0.77, 0.62))[lv - 1]
    t = tone_a(lo, hi, 0.0, H + 0.1, 0.4)
    sq = 5
    lathe_a(O, 24, [(0, h + 0.065, lo * 0.7), (0.10, h + 0.04, E * 0.85), (0.12, h - 0.04, lo * 0.6)], 50, power=sq)
    # tường chân đế: ba hàng đá, bỏ tảng nằm sau cổng và sau chòi góc
    hide = lambda a, i: abs(a) < 0.1 or (lv == 2 and abs(a) < 0.3) or abs(abs(a) - TAU / 8) < 0.1 or abs(abs(a) - 3 * TAU / 8) < 0.1
    lathe_a(O, 24, [(0.1, h - 0.04, lo * 0.5), (H, h - 0.08, lo * 0.7)], 60, power=sq)
    stones_a(O, 12, [(0.11, h), (0.11 + (H - 0.11) / 3, h - 0.02), (0.11 + (H - 0.11) / 1.5, h - 0.035), (H, h - 0.045)], t, S, rng, 0, sq, skip=hide)
    lathe_a(O, 24, [(H - 0.02, h - 0.06, lo * 0.5), (H + 0.05, h + 0.025, t(H * 0.9)), (H + 0.12, h, E), (H + 0.12, 0.45, lo * 0.9)], 50, power=sq)
    e, tr, th = ((0.60, 0.185, 0.80), (0.655, 0.205, 1.0))[lv - 1]
    for x in (1, -1):
        for z in (1, -1):
            q, u = (x * e, 0, z * e), tone_a(lo, hi, 0, th, 0.4)
            lathe_a(q, 9, [(0, tr * 1.28, lo * 0.7), (0.10, tr * 1.2, E * 0.8), (0.12, tr * 1.02, u(0.2)), (th - 0.2, tr * 0.92, u(th * 0.75)), (th - 0.09, tr * 1.2, hi), (th, tr * 1.2, E)], 55)
            if lv == 1:
                dome_a((q[0], th, q[2]), 9, tr * 1.3, 0.21, BRZ, BRZ_HI, 0.05)
            else:
                lathe_a(q, 9, [(0.49, tr * 0.97, GOLD_D), (0.53, tr * 1.10, GOLD), (0.58, tr * 0.95, GOLD_HI)], 120)
                dome_a((q[0], th, q[2]), 9, tr * 1.62, 0.50, lin("#a81d22"), lin("#ff7a45"), 0.055, 1.35)
    for s in (1, -1):
        cob_a(polar(s * TAU / 4, h - 0.055, H + 0.11), (0.26, 0.13, 0.15), *mer, s * TAU / 4)
        cob_a(polar(s * (TAU / 4 - 0.34 if lv == 1 else TAU / 4), h - 0.05, H + 0.11) if lv == 2 else (s * 0.2, H + 0.11, h - 0.055), (0.22, 0.13, 0.15), *mer, 0)
    r0, lip, y0 = ((0.555, 0.71, H + 0.1), (0.60, 0.75, H + 0.1))[lv - 1]
    u = tone_a(lo, hi, y0 - 0.2, T, 0.4)
    yb = T - 0.30
    n = 18 - 2 * lv
    stones_a(O, 9 - lv, [(y0, r0 + 0.02), (yb + 0.04, r0 - 0.02)], u, S, rng, TAU / 32)
    ring_a(O, n, T - 0.18, 0.11, lip - 0.005, 0.045, BRZ if lv == 1 else GOLD_D, BRZ_HI if lv == 1 else GOLD_HI)
    lathe_a(O, n, [(yb + 0.02, r0 - 0.01, lo * 0.55), (yb + 0.14, lip, u(T - 0.25)), (T - 0.05, lip + 0.015, u(T - 0.1)), (T, lip - 0.01, E), (T, lip - 0.17, hi)], 50)
    deck_a(12, lip - 0.12, T)
    for k in range(8):
        a = TAU / 16 + k / 8 * TAU
        cob_a(polar(a, lip - 0.07, T - 0.01), (0.29, 0.20 + 0.02 * lv, 0.17), *mer, a, 0.04, 0.9, 0.1)
    for s in (1, -1):
        port_a(s * TAU / 4, h - 0.02, 0.34, 1.0 if lv == 1 else 1.1)
    if lv == 1:
        arch(0, h + 0.01, 0.0, 0.34, 0.46, 0.09, lin("#c98a45"), E, "bars", 0.09)
        shield(0, lip + 0.02, T - 0.13, 0.27, RED, hi=RED_HI)
        return
    # nhà cổng nhô ra trước
    z = h + 0.14
    lathe_a((0, 0, 0.56), 14, [(0, 0.36, lo * 0.7), (0.11, 0.34, E * 0.85), (0.12, 0.325, t(0.3)), (0.74, 0.315, hi), (0.80, 0.355, t(0.55)), (0.89, 0.345, E), (0.89, 0.05, hi * 0.8)], 45, power=7)
    for x in (-0.25, 0, 0.25):
        cob_a((x, 0.88, 0.83), (0.17, 0.13, 0.14), *mer, 0)
    arch(0, z - 0.02, 0.0, 0.38, 0.50, 0.095, lin("#c98a45"), E, "bars", 0.09)
    shield(0, z + 0.015, 0.72, 0.27, RED, hi=RED_HI)
    for s in (1, -1):
        banner(s * 0.66, lip + 0.025, T - 0.04, 0.14, 0.50, RED, hi=RED_HI)
        # chậu lửa hai bên cổng
        q = Vector((s * 0.43, 0, 0.93))
        lathe_a(q, 5, [(0, 0.06, IRON * 0.7), (0.20, 0.035, IRON_HI * 0.8), (0.29, 0.095, GOLD), (0.32, 0.09, GOLD_HI), (0.30, 0.03, lin("#ff7a1a"))], 60)
        gem_a(q + Vector((0, 0.28, 0)), (0, 1, 0), 0.075, 0.25, lin("#ff4a08"), lin("#ff9a1c"), lin("#fff0a0"), rng, 5, 1.0, 0.3)


def cannon_head(lv):
    """Nòng pháo trên giá gỗ; gốc ở trục xoay. Cấp 1: nòng sắt bụng tròn. Cấp 2: nòng đôi đai vàng, sừng ngắm. Cấp 3: thần công đồng miệng loe, hai nòng phụ"""
    k = 1 + 0.15 * lv
    up = Vector((0, 0.22, 1)).normalized()
    side = Vector((0, up.z, -up.y))
    o = Vector((0, 0.32 * k, -0.12))
    at = lambda z, x=0.0, y=0.0: o + up * z * k + side * y * k + Vector((x * k, 0, 0))
    W, WH = lin("#6e3d1f"), lin("#d89a58")
    for s in (1, -1):
        # má giá gỗ: tấm dày vát mép
        S = [(-0.38, 0.0), (0.28, 0.0), (0.28, 0.13), (0.05, 0.31), (-0.12, 0.31), (-0.38, 0.13)]
        v = [Vector((s * x * k, (y + (0.155 - y) * m) * k, (z + (-0.05 - z) * m) * k)) for x, m in ((0.15, 0), (0.235, 0), (0.26, 0.12)) for z, y in S]
        f = [[i * 6 + j, i * 6 + (j + 1) % 6, (i + 1) * 6 + (j + 1) % 6, (i + 1) * 6 + j] for i in range(2) for j in range(6)] + [[12 + j for j in range(6)]]
        f = [q[::-1] if s > 0 else q for q in f]
        skin_a(v, f, [mix(W, WH, 0.2 + 2.2 * p.y / k + 0.25 * (i // 6 == 1)) for i, p in enumerate(v)], 70)
        # bánh xe: vành sắt, lòng gỗ, trục vàng
        x = [0.255, 0.325, 0.335, 0.32, 0.37]
        rr = [0.165, 0.165, 0.135, 0.10, 0.03]
        c = [IRON, IRON_HI, IRON_HI * 1.1, W, GOLD_HI] if lv < 2 else [GOLD_D, GOLD, GOLD_HI, RED, GOLD_HI]
        rod_a([(s * q * k, 0.165 * k, -0.16 * k) for q in x], [q * k for q in rr], c, 8, smooth=50)
    D, M, L = lin("#232838"), lin("#4d556e"), lin("#a9b4cf")

    def barrel(prof, n, cols, x=0.0, y=0.0):
        p = rod_a([at(z, x, y) for z, _ in prof], [q * k for _, q in prof], cols, n, smooth=48)
        # lưng nòng sáng, bụng tối
        p["vc"] = [np.clip(c * (0.62 + 0.75 * max(0.0, min(1.0, 0.5 + 0.5 * ((v - at(0, x, y)) - up * (v - at(0, x, y)).dot(up)).normalized().dot(Vector((-0.2, 0.95, 0.1)))))), 0, 1) for v, c in zip(p["v"], p["vc"])]
        return p

    if lv == 0:
        barrel([(-0.38, 0.06), (-0.28, 0.195), (-0.05, 0.225), (0.16, 0.185), (0.48, 0.155), (0.53, 0.165), (0.57, 0.215), (0.69, 0.225), (0.73, 0.205)], 12, [D, M, M * 1.1, M * 1.2, M * 1.3, L, L, L * 1.1, L * 1.2])
        bore_a(at(0.738), up, 0.15, 12)
        barrel([(-0.10, 0.22), (-0.085, 0.25), (-0.015, 0.25), (0.0, 0.22)], 12, [COP, COP, COP_HI, COP])
        barrel([(0.25, 0.17), (0.265, 0.20), (0.325, 0.20), (0.34, 0.165)], 12, [COP, COP, COP_HI, COP])
        ball_a(at(-0.41), 0.075, GOLD_D, GOLD_HI, 5, 4)
        return
    if lv == 1:
        for s in (1, -1):
            x = s * 0.135
            barrel([(-0.34, 0.07), (-0.26, 0.15), (-0.04, 0.16), (0.50, 0.12), (0.53, 0.165), (0.66, 0.17), (0.69, 0.16)], 10, [D, M, M * 1.1, M * 1.35, GOLD, GOLD_HI, GOLD_HI], x)
            bore_a(at(0.698, x), up, 0.12 * k, 10)
            ball_a(at(-0.365, x), 0.06, GOLD_D, GOLD_HI, 6, 4)
        # đai vàng ôm cả hai nòng
        for z in (-0.06, 0.26):
            p = rod_a([at(z), at(z + 0.015), at(z + 0.085), at(z + 0.10)], [(q + 0.135 * k, q) for q in (0.15 * k, 0.185 * k, 0.185 * k, 0.15 * k)], [GOLD_D, GOLD, GOLD_HI, GOLD], 10, smooth=60, power=1.25)
        spike(at(0.31, 0, 0.16), at(0.24, 0, 0.36), 0.05, GOLD, GOLD_HI)
        gem_a(at(0.0, 0, 0.15), side, 0.06, 0.13, RED, RED_HI, lin("#ffd0a0"), random.Random(2), 5, 0.4, 0.4)
        return
    # ── súng thần công hoàng gia: nòng đồng lớn miệng loe, đai vàng, hai nòng phụ ──
    A, B, C = lin("#7d3411"), lin("#d97f2a"), lin("#ffd08a")
    barrel([(-0.40, 0.07), (-0.31, 0.20), (-0.06, 0.245), (0.14, 0.215), (0.50, 0.17), (0.56, 0.18), (0.70, 0.265), (0.78, 0.27), (0.80, 0.235)], 14, [A, A, B, B, B * 1.1, GOLD, GOLD_HI, GOLD_HI, GOLD], 0, 0.02)
    bore_a(at(0.805, 0, 0.02), up, 0.195 * k, 14)
    for z, r in ((-0.10, 0.255), (0.16, 0.225), (0.42, 0.19)):
        barrel([(z, r - 0.03), (z + 0.015, r + 0.03), (z + 0.085, r + 0.03), (z + 0.10, r - 0.04)], 14, [GOLD_D, GOLD, GOLD_HI, GOLD], 0, 0.02)
    ball_a(at(-0.44, 0, 0.02), 0.085 * k, GOLD_D, GOLD_HI, 6, 4)
    for s in (1, -1):
        barrel([(-0.16, 0.05), (-0.10, 0.085), (0.34, 0.07), (0.37, 0.10), (0.47, 0.105), (0.49, 0.09)], 8, [D, M, M * 1.3, GOLD, GOLD_HI, GOLD_HI], s * 0.30, -0.05)
        bore_a(at(0.494, s * 0.30, -0.05), up, 0.07 * k, 8)
        # quai cầm cong trên lưng nòng
        rod_a([at(0.02, s * 0.06, 0.22), at(0.05, s * 0.09, 0.34), at(0.19, s * 0.09, 0.33), at(0.22, s * 0.06, 0.21)], [0.026 * k] * 4, [GOLD_D, GOLD_HI, GOLD_HI, GOLD_D], 4)
    for q in range(8):
        a = (q + 0.5) / 8 * TAU
        e = lambda r, z: at(z, math.cos(a) * r, 0.02 + math.sin(a) * r)
        spike(e(0.262, 0.73), e(0.315, 0.88), 0.055, GOLD, GOLD_HI)
    gem_a(at(0.29, 0, 0.20), side, 0.065, 0.14, RED, RED_HI, lin("#ffd0a0"), random.Random(2), 6, 0.4, 0.4)
    for z, l in ((-0.02, 0.13),):
        spike(at(z, 0, 0.24), at(z - 0.14, 0, 0.26 + l), 0.06, RED, RED_HI)


# ───────────── Sét: tháp đá tím, càng đồng cuộn dây ─────────────

PUR, PUR_E = lin("#4a3684"), lin("#c9b6fa")
VIO, VIO_HI = lin("#9a3cff"), lin("#f7e4ff")


COPR, COPR_HI = lin("#b8481a"), lin("#ffb070")


def prong_a(a, r, T, H, bulge, s=1.0):
    """Càng thu lôi: gốc đồng mập bám ngoài vành sàn, cong vào, kẹp viên pha lê ở ngọn"""
    P = [polar(a, r - 0.06, T - 0.24), polar(a, r + bulge * 0.7, T - 0.10), polar(a, r + bulge, T + H * 0.25), polar(a, r + bulge * 0.85, T + H * 0.55), polar(a, r + bulge * 0.2, T + H * 0.82), polar(a, r - 0.13, T + H)]
    C = [COPR * 0.6, COPR, mix(COPR, COPR_HI, 0.35), mix(COPR, COPR_HI, 0.7), COPR_HI, GOLD_HI]
    rod_a(P, [0.085 * s, 0.10 * s, 0.085 * s, 0.068 * s, 0.052 * s, 0.035 * s], C, 5)
    for i, w in ((1, 0.135), (3, 0.10)):
        t = (P[i + 1] - P[i - 1]).normalized() * 0.04
        rod_a([P[i] - t * 1.1, P[i] + t * 0.3, P[i] + t * 1.2], [w * 0.85 * s, w * 1.05 * s, w * 0.6 * s], [GOLD_D, GOLD, GOLD_HI], 6)
    crystal(P[5] + Vector((0, 0.06 * s, 0)), 0.078 * s, 0.17 * s, VIO, VIO_HI, 0.95, sides=5)
    return P[5] + Vector((0, 0.06 * s, 0))


def coils_a(c, n, y0, y1, r0, r1, count, out):
    """Chồng vòng đồng quanh thân tháp, khe giữa tối"""
    prof, d = [(y0, r0, COPR * 0.25)], (y1 - y0) / count
    for i in range(count):
        t = i / max(1, count - 1)
        r, y = r0 + (r1 - r0) * t, y0 + d * i
        prof += [(y + d * 0.30, r + out, COPR * (0.95 + 0.25 * t)), (y + d * 0.74, r + out * 0.92, mix(COPR_HI, lin("#ffd9a8"), t)), (y + d, r, COPR * 0.25)]
    lathe_a(c, n, prof, 100)


def tesla(lv):
    """Cấp 1: tháp thắt eo quấn ba vòng đồng. Cấp 2: bốn vây đá gắn pha lê, vòng đồng dày. Cấp 3: bốn trụ cuộn dây nối hồ quang, bậc viền vàng"""
    rng = random.Random(lv + 5)
    T = TOP["tesla"][lv]
    lo, hi, E = lin("#35246e"), lin("#a68ae6"), lin("#e2d2ff")
    top = (0.70, 0.71, 0.73)[lv]
    vio = (lin("#7a1fe0"), lin("#c069ff"), lin("#fbeaff"))
    n = 16
    b = (0.80, 0.90, 0.93)[lv]
    t = tone_a(lo, hi, 0, T)
    lathe_a(O, n, [(0, b + 0.09, lo * 0.6), (0.11, b + 0.065, E * 0.7), (0.13, b - 0.02, lo * 0.6)], 50)
    if lv == 0:
        y0, y1, r0, r1 = 0.50, T - 0.36, 0.56, 0.52
        W = [(0.11, 0.80, t(0.1)), (0.28, 0.70, t(0.45)), (0.50, 0.60, t(0.85)), (0.505, 0.50, lo * 0.4)]
        lathe_a(O, n, W, 60)
        for a, y, w in ((0.62, 0.27, 0.27), (-0.70, 0.18, 0.28), (1.25, 0.16, 0.30), (-1.5, 0.29, 0.28), (2.2, 0.28, 0.28), (-2.5, 0.2, 0.28)):
            chip_a(a, y, w, 0.15, W, lo, t(0.9), hi)
        coils_a(O, n, y0, y1, 0.53, 0.50, 3, 0.085)
    else:
        H = (0.46, 0.50)[lv - 1]
        stones_a(O, 7, [(0.12, b), (0.12 + (H - 0.12) / 2, b - 0.05), (H, b - 0.09)], tone_a(lo, hi, 0, H * 1.5), E, rng, TAU / 32)
        lathe_a(O, n, [(H - 0.02, b - 0.12, lo * 0.5), (H + 0.06, b - 0.03, t(0.9)), (H + 0.13, b - 0.05, E), (H + 0.13, 0.5, lo * 0.9)], 50)
        if lv == 1:
            y0, y1 = H + 0.30, T - 0.34
            lathe_a(O, n, [(H + 0.1, 0.66, lo * 0.55), (H + 0.2, 0.60, t(0.8)), (y0, 0.565, t(1.0)), (y0 + 0.005, 0.50, lo * 0.4)], 60)
            coils_a(O, n, y0, y1, 0.53, 0.50, 3, 0.10)
        else:
            lathe_a(O, n, [(H + 0.1, 0.74, lo * 0.55), (H + 0.2, 0.70, t(0.8)), (0.88, 0.66, t(1.1)), (0.94, 0.73, t(1.1)), (1.01, 0.71, E), (1.01, 0.45, lo * 0.8)], 50)
            ring_a(O, n, 0.86, 0.07, 0.69, 0.045, GOLD, GOLD_HI)
            y0, y1 = 1.03, T - 0.32
            coils_a(O, n, y0, y1, 0.55, 0.50, 3, 0.105)
    # gờ loe đỡ sàn
    lathe_a(O, n, [(y1 - 0.01, 0.50, lo * 0.5), (T - 0.17, top, t(T * 0.6)), (T - 0.05, top + 0.015, t(T * 0.9)), (T, top - 0.01, E), (T, top - 0.16, hi * 0.8)], 50)
    if lv:
        ring_a(O, n, T - 0.17, 0.07, top - 0.01, 0.04, GOLD, GOLD_HI)
    lathe_a(O, 16, [(T, top - 0.15, lin("#4a3296")), (T + 0.004, 0.40, lin("#3a2482")), (T + 0.005, 0.002, lin("#8a5cf0"))], 60)
    # vòng phép sáng trên sàn, quanh chân người canh
    lathe_a(O, 16, [(T + 0.012, 0.50, lin("#b04cff")), (T + 0.012, 0.42, lin("#f3d4ff"))], 0, glow=0.9)
    m = (lin("#6a4fb4"), lin("#b59cf0"), lin("#eadfff"))
    for k in range(8):
        a = TAU / 16 + k / 8 * TAU
        cob_a(polar(a, top - 0.065, T - 0.01), (0.25, 0.10 + 0.015 * lv, 0.17), *m, a, 0.045, 0.88, 0.1, 0.12 + 0.02 * lv)
    A = ((TAU / 4, -TAU / 4, math.pi), (TAU / 4, -TAU / 4, math.pi), (1.25, -1.25, 2.5, -2.5))[lv]
    tips = [prong_a(a, top, T, (1.14, 1.34, 1.54)[lv], (0.22, 0.25, 0.27)[lv], (0.95, 1.1, 1.12)[lv]) for a in A]
    door = b + (0.0 if lv else -0.04)
    arch(0, door, 0.0, 0.32, 0.46, 0.085, lin("#7a5fc4"), E, depth=0.10)
    steps(0, b + 0.07, 0.42, 1, PUR, PUR_E)
    if lv:
        gem_a((0, 0.50, door + 0.07), (0, 1, 0.15), 0.07, 0.22, *vio, rng, 5, 0.9)
    if lv == 0:
        for a, h in ((0.72, 0.34), (-0.78, 0.40), (2.2, 0.36)):
            gem_a(polar(a, 0.83, 0.02), polar(a, 0.35, 1), 0.095, h, *vio, rng, 5, 0.85)
            gem_a(polar(a + 0.19, 0.84, 0.02), polar(a + 0.5, 0.7, 1), 0.06, h * 0.6, *vio, rng, 4, 0.85)
    if lv == 1:
        # vây đá cong, ngọn gắn pha lê
        for a in (TAU / 8, -TAU / 8, 3 * TAU / 8, -3 * TAU / 8):
            rod_a([polar(a, 1.0, 0.0), polar(a, 0.98, 0.25), polar(a, 0.90, 0.55), polar(a, 0.90, 0.74)], [0.15, 0.135, 0.11, 0.09], [lo * 0.7, t(0.5), t(1.1), E], 5, up=(0, 0, 1))
            rod_a([polar(a, 0.90, 0.70), polar(a, 0.90, 0.76), polar(a, 0.90, 0.81)], [0.10, 0.13, 0.07], [GOLD_D, GOLD, GOLD_HI], 5, up=(0, 0, 1))
            gem_a(polar(a, 0.90, 0.78), (0, 1, 0), 0.09, 0.30, *vio, rng, 5, 0.9, 0.45)
        for a in (0.5, -0.5):
            arch(a, 0.60, H + 0.12, 0.1, 0.2, 0.04, lin("#7a5fc4"), E, "glow", 0.06, n=2, col=VIO)
    if lv == 2:
        orbs = []
        for a in (TAU / 8, -TAU / 8, 3 * TAU / 8, -3 * TAU / 8):
            q = polar(a, 0.98)
            u = tone_a(lo, hi, 0, 0.8)
            lathe_a(q, 8, [(0, 0.20, lo * 0.6), (0.11, 0.18, E * 0.7), (0.13, 0.15, u(0.2)), (0.62, 0.125, u(0.7)), (0.70, 0.185, u(0.7)), (0.77, 0.18, E), (0.77, 0.04, hi)], 55)
            for y, w in ((0.79, 0.135), (0.90, 0.115), (1.01, 0.095)):
                lathe_a(q, 6, [(y - 0.01, w * 0.6, COPR * 0.5), (y + 0.045, w * 1.04, mix(COPR, COPR_HI, 0.55)), (y + 0.10, w * 0.55, COPR_HI)], 120)
            orbs.append(q + Vector((0, 1.21, 0)))
            ball_a(orbs[-1], 0.115, lin("#a23cff"), lin("#ffffff"), 6, 4, glow=1.0)
        # hồ quang bắc từ trụ lên thân tháp
        for p, a in zip(orbs, (TAU / 8, -TAU / 8, 3 * TAU / 8, -3 * TAU / 8)):
            bolt_a(p, polar(a, top, T - 0.12), 0.03, 0.06, rng, 4)
        for a in (0.42, -0.42):
            arch(a, 0.70, 0.64, 0.11, 0.2, 0.04, lin("#7a5fc4"), E, "glow", 0.06, n=2, col=VIO)
        for s in (1, -1):
            gem_a(polar(s * TAU / 4, 0.94, 0.02), polar(s * TAU / 4, 0.3, 1), 0.12, 0.52, *vio, rng, 5, 0.85)
            gem_a(polar(s * TAU / 4 + 0.16, 0.97, 0.02), polar(s * TAU / 4 + 0.4, 0.6, 1), 0.07, 0.3, *vio, rng, 4, 0.85)
    elif lv == 1:
        bolt_a(tips[0], tips[2], 0.028, 0.07, rng, 5)
        bolt_a(tips[1], tips[2], 0.028, 0.07, rng, 5)


# ───────────── Băng: tháp băng phủ tuyết ─────────────

ICE, ICE_HI = lin("#0a6fd2"), lin("#c9f4ff")


def drip_a(c, n, r, y, h, size, width, rng, turn=0.0):
    """Vành tuyết dày phủ trên gờ, mép dưới chảy thành lưỡi dài ngắn"""
    d = []
    for k in range(n // 3):
        # mỗi lưỡi tuyết hai đỉnh, rồi một khe ngắn
        q = rng.uniform(0.6, 1.1)
        d += [size * q, size * q * rng.uniform(0.75, 1), size * 0.08]
    low, mid, hi = lin("#6fb2ea"), lin("#d3ecff"), lin("#ffffff")
    ring = [(lambda k: (y - d[k], r + 0.012), low), (lambda k: (y - d[k] * 0.55, r + 0.05), mid), (lambda k: (y + h * 0.45, r + 0.06), hi), (lambda k: (y + h, r + 0.005), hi), (lambda k: (y + h, r - width), mid)]
    v, vc = [], []
    for fn, col in ring:
        for k in range(n):
            yy, rr = fn(k)
            v.append(Vector(c) + polar(turn + k / n * TAU, rr, yy))
            vc.append(col)
    f = [[i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k] for i in range(4) for k in range(n)]
    return skin_a(v, f, vc, 180)


def heap_a(c, rx, h, rz, seed=0, n=8, yaw=0.0):
    """Ụ tuyết tròn mềm"""
    rng, c = random.Random(seed), Vector(c)
    k = [rng.uniform(0.88, 1.1) for _ in range(n)]
    X, Z = polar(yaw + TAU / 4, 1), polar(yaw, 1)
    v = [c + X * (math.sin(i / n * TAU) * rx * s * k[i]) + Z * (math.cos(i / n * TAU) * rz * s * k[i]) + Vector((0, y, 0)) for s, y in ((1, -0.02), (0.88, h * 0.5), (0.5, h * 0.92)) for i in range(n)] + [c + Vector((0, h, 0))]
    f = [[j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i] for j in range(2) for i in range(n)] + [[2 * n + i, 2 * n + (i + 1) % n, 3 * n] for i in range(n)]
    return skin_a(v, f, [lin("#9ccbf2")] * n + [lin("#eaf6ff")] * n + [lin("#ffffff")] * (n + 1), 180)


def frost(lv):
    """Cấp 1: ụ tháp tuyết phủ tròn. Cấp 2: hai tầng, vương miện pha lê sau lưng. Cấp 3: lâu đài băng hai cánh pha lê xoè rộng"""
    rng = random.Random(lv + 9)
    T = TOP["frost"][lv]
    lo, hi, E = lin("#3f86e0"), lin("#bfe8ff"), lin("#ffffff")
    ice = (lin("#0b62cf"), lin("#4fbcf5"), lin("#f2fdff"))
    top = (0.70, 0.70, 0.72)[lv]
    n = 16
    t = tone_a(lo, hi, 0, T)
    # nền tuyết mép lượn
    out = (0.93, 1.0, 1.08)[lv]
    w = [rng.uniform(-0.06, 0.05) for _ in range(14)]
    lathe_a(O, 14, [(0, out, lin("#8fc0ee")), (0.07, out - 0.03, lin("#e8f5ff")), (0.13, out - 0.16, E), (0.15, 0.5, E)], 180, wob=lambda k, y: (0, w[k] if y < 0.1 else 0))
    if lv == 0:
        door = 0.74
        W = [(0.05, 0.80, lo * 0.8), (0.25, 0.74, t(0.3)), (0.60, 0.62, t(0.75)), (T - 0.34, 0.56, t(0.95)), (T - 0.22, 0.60, lo)]
        lathe_a(O, n, W, 70)
        for a, y, q in ((0.85, 0.32, 0.30), (0.50, 0.54, 0.26), (-0.75, 0.46, 0.30), (-1.45, 0.28, 0.30), (1.6, 0.5, 0.28), (2.4, 0.3, 0.3)):
            chip_a(a, y, q, 0.17, W, lo, t(y + 0.25), hi)
    else:
        b, H = ((0.84, 0.50), (0.88, 0.52))[lv - 1]
        door = b - 0.02
        stones_a(O, 7, [(0.06, b), (H / 2 + 0.02, b - 0.04), (H, b - 0.08)], tone_a(lo, hi, 0, H * 1.3), E, rng, TAU / 32)
        lathe_a(O, n, [(H - 0.02, b - 0.1, lo * 0.7), (H + 0.06, b - 0.02, t(0.6)), (H + 0.08, 0.5, E)], 60)
        drip_a(O, 21, b - 0.03, H + 0.05, 0.10, 0.20, 0.35, rng)
        if lv == 1:
            W = [(H + 0.1, 0.62, lo), (H + 0.25, 0.585, t(0.85)), (T - 0.32, 0.55, t(1.1)), (T - 0.2, 0.60, lo)]
            lathe_a(O, n, W, 70)
            for a, y in ((0.60, 0.76), (-0.62, 0.84), (1.5, 0.82), (-1.6, 0.76), (2.6, 0.82)):
                chip_a(a, y, 0.26, 0.16, W, lo, t(1.2), hi)
        else:
            W = [(H + 0.1, 0.72, lo), (H + 0.22, 0.69, t(0.85)), (0.98, 0.64, t(1.2)), (1.04, 0.66, t(1.0))]
            lathe_a(O, n, W, 70)
            for a, y in ((0.62, 0.70), (-0.64, 0.76), (2.6, 0.76)):
                chip_a(a, y, 0.28, 0.17, W, lo, t(1.2), hi)
            drip_a(O, 18, 0.66, 1.03, 0.08, 0.16, 0.2, rng)
            lathe_a(O, n, [(1.08, 0.54, lo), (T - 0.34, 0.53, t(1.5)), (T - 0.2, 0.60, lo * 0.9)], 70)
    lathe_a(O, n, [(T - 0.28, 0.54, lo * 0.8), (T - 0.15, top - 0.02, t(T * 0.6)), (T - 0.05, top - 0.01, hi)], 60)
    drip_a(O, 24, top - 0.01, T - 0.08, 0.10, 0.27, 0.17, rng)
    # sàn băng và bông tuyết sáng
    lathe_a(O, 16, [(T, top - 0.16, lin("#5fb4ea")), (T + 0.004, 0.30, lin("#a8dcf8"))], 60, close=True)
    m = Faces()
    for k in range(6):
        a = k / 6 * TAU
        s = polar(a + TAU / 4, 0.028)
        m.q([polar(a, 0.05, T + 0.014) + s, polar(a, 0.47, T + 0.014) + s * 0.6, polar(a, 0.47, T + 0.014) - s * 0.6, polar(a, 0.05, T + 0.014) - s], SNOW, (0, 1, 0))
        for q in (1, -1):
            m.q([polar(a, 0.25, T + 0.014), polar(a, 0.32, T + 0.014), polar(a + q * 0.45, 0.42, T + 0.014)], SNOW, (0, 1, 0))
    m.done(0.5)
    # cửa băng phát sáng dưới mái vòm tuyết
    arch(0, door, 0.04, 0.32, 0.48, 0.09, lin("#7fc4f0"), E, "glow", 0.13, col=lin("#1a8be0"))
    heap_a((0, 0.54, door + 0.06), 0.27, 0.10, 0.14, 3)
    steps(0, door + 0.17, 0.38, 1, SNOW_D, SNOW)

    def spire(a, r, y, rr, h, lean, sides=5, glow=0.16):
        gem_a(polar(a, r, y), polar(a, lean, 1), rr, h, *ice, rng, sides, glow)

    # răng thành: ụ tuyết phía trước, tinh thể phía sau, cấp càng cao càng lớn
    for k in range(8):
        a = (k + 0.5) / 8 * TAU
        back = 0.5 - 0.5 * math.cos(a)
        if back < 0.2:
            spire(a, top - 0.03, T - 0.04, 0.095, 0.25, 0.15)
        else:
            spire(a, top - 0.01, T - 0.06, (0.10, 0.115, 0.12)[lv] + 0.03 * back, (0.30 + 0.16 * back, 0.36 + 0.5 * back, 0.38 + 0.52 * back)[lv], 0.22)
        heap_a(polar(a + TAU / 16, top - 0.02, T), 0.13, 0.10, 0.10, k, 5, a + TAU / 16)
    if lv:
        spire(math.pi, top + 0.04, T - 0.12, (0, 0.17, 0.21)[lv], (0, 1.05, 1.48)[lv], 0.16, 6)
    # cụm tinh thể quanh chân
    big = ([(0.75, 0.46), (-0.80, 0.60), (2.2, 0.62), (-2.3, 0.5)], [(0.68, 0.56), (-0.72, 0.72), (1.5, 0.78), (-1.5, 0.66), (2.5, 0.95), (-2.5, 0.85)], [(0.62, 0.60), (-0.64, 0.70), (2.2, 0.9), (-2.2, 0.95), (2.85, 1.1), (-2.85, 1.1)])[lv]
    q = (0.78, 0.86, 0.92)[lv]
    for a, h in big:
        spire(a, q, 0.02, 0.10 + h * 0.06, h, 0.18, 6)
        spire(a + 0.22 * (1 if a > 0 else -1), q + 0.04, 0.02, 0.075 + h * 0.02, h * 0.55, 0.45)
        heap_a(polar(a - 0.12 * (1 if a > 0 else -1), q + 0.07, 0.04), 0.14, 0.11, 0.10, int(a * 10), 6, a)
    if lv == 2:
        # hai cánh pha lê xoè hai bên
        for s in (1, -1):
            for a, h, lean, rr in ((1.22, 0.95, 0.34, 0.15), (1.52, 1.55, 0.30, 0.19), (1.84, 1.2, 0.36, 0.16)):
                spire(s * a, 0.86, 0.05, rr, h, lean, 6)
            heap_a(polar(s * 1.5, 1.0, 0.04), 0.3, 0.14, 0.13, 5, 8, s * 1.5)
    if lv:
        arch(0, 0.585 if lv == 1 else 0.685, 0.68, 0.13, 0.24, 0.045, lin("#7fc4f0"), E, "glow", 0.06, n=2, col=lin("#1a8be0"))


# ───────────── đồ nghề riêng của Xạ Thủ, Giả Kim, Trại Lính: mặt cong tô theo đỉnh ─────────────

import bmesh  # noqa: E402
from mathutils import Euler, Matrix  # noqa: E402
from phao_dai_blender import chisel, lump, soften  # noqa: E402

OAK_D, OAK, OAK_HI, CUT = lin("#4b2717"), lin("#94572b"), lin("#dc9c58"), lin("#f3cf94")
LEAF_D, LEAF, LEAF_HI = lin("#1c5a2c"), lin("#4da02c"), lin("#c4ea4c")
GRN, GRN_HI = lin("#23903a"), lin("#8fe650")
ROCK_D, ROCK, ROCK_HI = lin("#5f5a66"), lin("#a59a92"), lin("#eadfcb")


def sheet_b(rows, cols, glow=0.0, wrap=True, to=None):
    """Mặt lưới rows × n điểm, pháp tuyến và màu theo đỉnh (chuyển màu mịn, ít đỉnh). to: hướng phải quay về, dùng cho mặt hở"""
    n = len(rows[0])
    v = [Vector(p) for r in rows for p in r]
    f = []
    for i in range(len(rows) - 1):
        for k in range(n if wrap else n - 1):
            a, b = i * n + k, i * n + (k + 1) % n
            q = [a, b, b + n, a + n]
            if (v[a] - v[b]).length < 1e-5:
                q = [a, b + n, a + n]
            elif (v[a + n] - v[b + n]).length < 1e-5:
                q = [a, b, a + n]
            f.append(q)
    norm = lambda q: sum(((v[q[i]] - v[q[0]]).cross(v[q[i + 1]] - v[q[0]]) for i in range(1, len(q) - 1)), Vector())
    if to is not None and sum((norm(q) for q in f), Vector()).dot(Vector(to)) < 0:
        f = [q[::-1] for q in f]
    key = [(round(p.x, 4), round(p.y, 4), round(p.z, 4)) for p in v]
    acc = {}
    for q in f:
        u = norm(q)
        for i in {key[i] for i in q}:
            acc[i] = acc.get(i, Vector()) + u
    vn = [acc.get(k, Vector((0, 1, 0))) for k in key]
    p = add(R, "stone", v, f, [cols[0][0]] * len(f))
    p.update(smooth=0, glow=glow, vn=[u.normalized() if u.length > 1e-9 else Vector((0, 1, 0)) for u in vn], vc=[np.clip(c, 0, 1) for r in cols for c in r])
    return p


def round_b(n, turn=0.0):
    """Tiết diện tròn n cạnh, điểm đầu quay về +z"""
    return [(math.sin(turn + k / n * TAU), math.cos(turn + k / n * TAU)) for k in range(n)]


def square_b(c=0.2, m=1, x=1.0, z=1.0):
    """Tiết diện vuông bo góc: nửa cạnh x, z, bán kính góc c, mỗi góc m đoạn"""
    out = []
    for q, (sx, sz) in enumerate(((1, 1), (1, -1), (-1, -1), (-1, 1))):
        for i in range(m + 1):
            a = (q + i / m) * TAU / 4
            out.append((sx * (x - c) + c * math.sin(a), sz * (z - c) + c * math.cos(a)))
    return out


def even_b(n, c=1.0, x=1.0, z=1.0):
    """n điểm cách đều trên đường vuông bo góc c (c = 1: tròn), điểm đầu ở giữa mặt trước"""
    p = [Vector((*q, 0)) for q in square_b(c, 8, x, z)]
    p = [Vector((0, z, 0))] + p + [Vector((0, z, 0))]
    L = [0.0]
    for a, b in zip(p, p[1:]):
        L.append(L[-1] + (b - a).length)
    out = []
    for k in range(n):
        s = L[-1] * k / n
        i = max(j for j in range(len(L) - 1) if L[j] <= s + 1e-9)
        q = p[i].lerp(p[i + 1], (s - L[i]) / max(1e-9, L[i + 1] - L[i]))
        out.append((q.x, q.y))
    return out


def turn_b(c, sec, prof, glow=0.0, fn=None):
    """Khối xoay theo tiết diện sec: prof = [(r, cao, màu)…] đi từ dưới lên; None = cạnh gãy, bắt đầu mảng màu mới. fn(màu, k, i): loang màu từng cột"""
    c, rows, cols = Vector(c), [], []
    for i, q in enumerate([*prof, None]):
        if q is None:
            if len(rows) > 1:
                sheet_b(rows, cols, glow)
            rows, cols = [], []
            continue
        rows.append([c + Vector((x * q[0], q[1], z * q[0])) for x, z in sec])
        cols.append([q[2] if fn is None else fn(q[2], k, i) for k in range(len(sec))])


def tube_b(path, radii, sides, lo, hi, end=None, glow=0.0, caps=(True, True), sun=0.45):
    """Khúc gỗ, ống đồng: thân tô mịn, hai đầu phẳng màu `end`"""
    path = [Vector(p) for p in path]
    n = len(path)
    radii = [radii] * n if isinstance(radii, (int, float)) else radii
    rows, cols, s = [], [], None
    for i, p in enumerate(path):
        t = (path[min(i + 1, n - 1)] - path[max(i - 1, 0)]).normalized()
        if s is None:
            s = t.cross(Vector((0, 1, 0)) if abs(t.y) < 0.9 else Vector((0, 0, 1)))
        s = (s - t * s.dot(t)).normalized()
        u = t.cross(s)
        ring = [(s * math.cos((k + 0.5) / sides * TAU) + u * math.sin((k + 0.5) / sides * TAU)) for k in range(sides)]
        rows.append([p + d * radii[i] for d in ring])
        cols.append([mix(lo, hi, sun + 0.45 * d.y + 0.2 * d.z - 0.1 * d.x) for d in ring])
    sheet_b(rows, cols, glow)
    end = hi if end is None else end
    m = Faces()
    for on, row, a, b in ((caps[0], rows[0], path[0], path[1]), (caps[1], rows[-1], path[-1], path[-2])):
        if on:
            m.q(row, end, a - b)
    m.done(glow)


def box_b(c, size, col, edge=None, bevel=0.025, rot=(0, 0, 0), taper=1.0, sit=True, glow=0.0):
    """Khối vát cạnh sáng mềm, c = tâm đáy; sit: bỏ mặt đáy"""
    edge = np.clip(col * 1.5 + 0.03, 0, 1) if edge is None else edge
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        k = taper if v.co.y > 0 else 1
        v.co = Vector((v.co.x * size[0] * k, (v.co.y + 0.5) * size[1], v.co.z * size[2] * k))
    big = set(bmesh.ops.bevel(bm, geom=[e for e in bm.edges if not sit or max(v.co.y for v in e.verts) > 1e-6], offset=min(bevel, min(size) * 0.3), segments=1, affect="EDGES", profile=0.5)["faces"])
    bm.normal_update()
    if sit:
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.y < -0.9], context="FACES_ONLY")
    m = Matrix.Translation(c) @ Euler(rot, "XYZ").to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    bm.verts.index_update()
    bm.normal_update()
    v = [x.co.copy() for x in bm.verts]
    f = [[x.index for x in q.verts] for q in bm.faces]
    cs = [np.clip((edge if q in big else col) * (1 + 0.16 * q.normal.y), 0, 1) for q in bm.faces]
    bm.free()
    p = chisel(add(R, "stone", v, f, cs))
    p["glow"] = glow
    return p


def ball_b(c, r, lo, hi, seg=9, ring=6, glow=0.0, half=False):
    """Cầu tô mịn, dưới tối trên sáng; half: chỉ nửa trên"""
    r = (r, r, r) if isinstance(r, (int, float)) else r
    c, rows, cols = Vector(c), [], []
    for j in range(ring + 1):
        a = (math.pi / 2 if half else math.pi) * (1 - j / ring)
        rows.append([c + Vector((math.sin(a) * x * r[0], math.cos(a) * r[1], math.sin(a) * z * r[2])) for x, z in round_b(seg)])
        cols.append([mix(lo, hi, 0.5 + 0.42 * math.cos(a) + 0.18 * math.sin(a) * (z * 0.7 - x * 0.5)) for x, z in round_b(seg)])
    return sheet_b(rows, cols, glow)


def leaf_b(c, n, sq, rows, rng, lo=LEAF_D, mid=LEAF, hi=LEAF_HI, tip=0.08, fat=0.045, up=0.0, x=1.0, z=1.0):
    """Mái lá to bản: mỗi lớp là vòng lá phồng, đầu nhọn rủ và sáng, kẽ lá tối. rows = [(r mép, cao mép, r trên, cao trên)…] từ dưới lên; up: góc mái hếch lên"""
    sec = even_b(n, sq, x, z)
    c = Vector(c)
    far = [max(0.0, math.hypot(a / x, b / z) - 1.12) * 3.4 for a, b in sec]  # 0 giữa cạnh, 1 ở góc mái
    for i, (ra, ya, rb, yb) in enumerate(rows):
        g = [rng.uniform(-0.12, 0.3) for _ in range(n)]
        odd = i % 2
        q = 0.86 + 0.26 * (i + 1) / len(rows)  # lớp dưới trầm, lớp trên tươi
        P = lambda k, r, y: c + Vector((sec[k][0] * r, y, sec[k][1] * r))
        is_tip = [(k + odd) % 2 == 0 for k in range(n)]
        lip = [P(k, ra + (tip * 0.45 if t else -0.02), ya + (-tip if t else 0.02) + up * far[k]) for k, t in enumerate(is_tip)]
        rm, ym = ra + (rb - ra) * 0.42, ya + (yb - ya) * 0.42
        body = [P(k, rm + (fat if t else 0.0), ym + (fat if t else -0.01) + up * far[k] * 0.5) for k, t in enumerate(is_tip)]
        top = [P(k, rb, yb) for k in range(n)]
        sheet_b([lip, body, top], [[mix(mid, hi, 0.75 + g[k]) * q if t else mix(lo, mid, 0.35) * q for k, t in enumerate(is_tip)],
                                   [mix(mid, hi, 0.1 + g[k]) * q if t else mix(lo, mid, 0.1) * q for k, t in enumerate(is_tip)], [lo * 0.8 * q] * n])
        if i == 0:
            sheet_b([[P(k, rb * 0.62, yb - 0.06) for k in range(n)], lip], [[lo * 0.35] * n, [lo * 0.8] * n])


def tile_b(c, sec, rows, rng, lo, mid, hi, under=True, dip=0.03):
    """Mái ngói: mỗi hàng dày mép, mép lượn và sáng, sát hàng trên thì tối"""
    c, n = Vector(c), len(sec)
    for i, (ra, ya, rb, yb) in enumerate(rows):
        g = [rng.uniform(-0.1, 0.14) for _ in range(n)]
        P = lambda k, r, y: c + Vector((sec[k][0] * r, y, sec[k][1] * r))
        wave = [dip if (k + i) % 2 else 0.0 for k in range(n)]
        low = [P(k, ra - 0.02, ya - 0.045 - wave[k]) for k in range(n)]
        lip = [P(k, ra, ya - wave[k]) for k in range(n)]
        sheet_b([low, lip], [[lo * 0.8] * n, [mid] * n])
        sheet_b([lip, [P(k, rb, yb) for k in range(n)]], [[mix(mid, hi, (0.75 if wave[k] else 0.4) + g[k]) for k in range(n)], [mix(lo, mid, 0.15 + w + (0.3 if wave[k] else 0)) for k, w in enumerate(g)]])
        if i == 0 and under:
            sheet_b([[P(k, ra * 0.55, ya + 0.02) for k in range(n)], low], [[lo * 0.4] * n] * 2)


def grade_b(n0, y0, y1, low=0.6, high=1.12):
    """Bóng tự vẽ cho mọi phần thêm từ n0: chân tối và lạnh, đỉnh sáng và ấm"""
    cool, warm = np.array([0.90, 0.94, 1.14]), np.array([1.06, 1.02, 0.95])

    def fn(v, n, col):
        k = max(0.0, min(1.0, (v.y - y0) / (y1 - y0)))
        k = k * k * (3 - 2 * k)
        return np.clip(col * (low + (high - low) * k) * (cool + (warm - cool) * k), 0, 1)

    for p in parts[n0:]:
        if p.get("glow", 0) > 0.5:
            continue
        if p.get("vc"):
            p["vc"] = [fn(v, None, c) for v, c in zip(p["v"], p["vc"])]
        else:
            p["tone"] = fn


def plane_b(a, r, y, c=O, tilt=0.0):
    """Hệ toạ độ trên mặt tường hướng a: P(ngang, lên, ra ngoài); tilt > 0: ngả mặt lên trời"""
    d, t = polar(a, 1), polar(a + TAU / 4, 1)
    up = (Vector((0, 1, 0)) - d * tilt).normalized()
    n, o = t.cross(up), Vector(c) + polar(a, r, y)
    return lambda u, v, z=0.0: o + t * u + up * v + n * z


SHAPE_B = [(0, 0.56), (0.26, 0.5), (0.5, 0.56), (0.5, 0.06), (0.33, -0.36), (0, -0.66), (-0.33, -0.36), (-0.5, 0.06), (-0.5, 0.56), (-0.26, 0.5)]


def shield_b(P, s, lo, hi, gem=GOLD_HI, rim=(GOLD_D, GOLD, GOLD_HI)):
    """Khiên phồng: vành vàng dày, mặt chia hai nửa sáng tối, viên ngọc giữa"""
    n = Vector(P(0, 0, 1)) - Vector(P(0, 0, 0))
    ring = lambda k, z: [P(u * k * s, v * k * s, z * s) for u, v in SHAPE_B]
    N = len(SHAPE_B)
    sheet_b([ring(1.0, 0.0), ring(1.02, 0.14), ring(0.84, 0.24)], [[rim[0]] * N, [rim[2] if v > 0 else rim[1] for _, v in SHAPE_B], [rim[1]] * N], to=n)
    side = lambda q: [mix(lo, hi, q + (0.35 if u < -0.01 else 0.0) + 0.2 * v) for u, v in SHAPE_B]
    sheet_b([ring(0.84, 0.21), ring(0.42, 0.33), ring(0.0, 0.37)], [side(0.1), side(0.4), side(0.55)], to=n)
    m = Faces()
    for a, b in zip(range(4), (1, 2, 3, 0)):
        q = [(0, 0.24), (0.17, 0), (0, -0.28), (-0.17, 0)]
        m.q([P(q[a][0] * s, q[a][1] * s, 0.35 * s), P(q[b][0] * s, q[b][1] * s, 0.35 * s), P(0, 0, 0.5 * s)], gem * (1.0, 0.72, 0.85, 1.15)[a], n + (P(q[a][0] + q[b][0], q[a][1] + q[b][1]) - P(0, 0)))
    m.done(0.25)


def flag_b(p, h, lo, hi, way=1, size=0.4, pole=0.024):
    """Cờ đuôi nheo bay phồng: sóng vải sáng tối, hai mặt"""
    p = Vector(p)
    tube_b([p, p + Vector((0, h, 0))], [pole * 1.15, pole * 0.8], 5, OAK_D, OAK_HI, caps=(False, False))
    ball_b(p + Vector((0, h + 0.015, 0)), 0.045, GOLD, GOLD_HI, 6, 4)
    X = (0.0, 0.28, 0.56, 0.8, 1.0)
    W = (0.0, 0.09, -0.05, 0.05, -0.02)
    H = (0.56, 0.54, 0.5, 0.47, 0.45)
    top = [p + Vector((way * x * size, h - 0.03 - 0.1 * x * size + abs(w) * size * 0.5, w * size)) for x, w in zip(X, W)]
    low = [a - Vector((0, b * size, 0)) for a, b in zip(top, H)]
    mid = [a.lerp(b, 0.5) for a, b in zip(top, low)]
    mid[-1] = mid[-1] - Vector((way * 0.2 * size, 0, 0))  # khoét đuôi nheo
    k = (0.5, 0.95, 0.3, 0.85, 0.6)
    for s in (1, -1):
        o = Vector((0, 0, 0.007 * s))
        sheet_b([[q + o for q in r] for r in (top, mid, low)], [[mix(lo, hi, x + e) for x in k] for e in (0.15, 0.0, -0.3)], 0.12, False, (0, 0, s))


def pebble_b(c, r, h, rng, lo=ROCK_D, mid=ROCK, hi=ROCK_HI, n=7):
    """Tảng đá tròn lùn kê chân"""
    k = [rng.uniform(0.86, 1.12) for _ in range(n)]
    c, sec = Vector(c), round_b(n, rng.uniform(0, 1))
    ring = lambda q, y: [c + Vector((x * r * q * k[i], y, z * r * q * k[i])) for i, (x, z) in enumerate(sec)]
    sheet_b([ring(1, 0), ring(1.04, h * 0.5), ring(0.72, h * 0.95), ring(0, h)], [[lo] * n, [mid] * n, [hi] * n, [mix(mid, hi, 0.7)] * n])


def lamp_b(p, s=1.0, col=lin("#ffa52a"), hi=lin("#fff3b8")):
    """Đèn lồng treo: ruột sáng, nắp sắt"""
    p = Vector(p)
    turn_b(p, round_b(6), [(0.03 * s, -0.08 * s, col), (0.062 * s, -0.02 * s, hi), (0.04 * s, 0.06 * s, col)], 1.0)
    turn_b(p, round_b(6), [(0.078 * s, 0.045 * s, IRON), (0.012 * s, 0.12 * s, IRON_HI)])
    turn_b(p, round_b(6), [(0.03 * s, -0.1 * s, IRON), (0.05 * s, -0.07 * s, IRON_HI)])


def deck_b(hx, hz, y, n, cols, rng, dark=0.5):
    """Sàn ván: giữa sàn sáng, mép tối, mỗi thanh một sắc"""
    Z = (-hz, -hz * 0.55, hz * 0.55, hz)
    for k in range(n):
        x0, x1 = -hx + 2 * hx * k / n , -hx + 2 * hx * (k + 1) / n
        q = cols[k % len(cols)] * rng.uniform(0.92, 1.06)
        e = min(1.0, dark + (1 - dark) * 1.6 * (1 - abs((x0 + x1) / 2) / hx))
        sheet_b([[(x0, y, z) for z in Z], [(x1, y, z) for z in Z]], [[q * e * w for w in (dark, 1.0, 1.0, dark + 0.15)]] * 2, to=(0, 1, 0), wrap=False)


def door_b(P, w, h, ring=0.09, lo=ROCK_D, hi=ROCK_HI, fill="wood", depth=0.1, hot=lin("#ff9a2a")):
    """Cửa vòm: đá cuốn dày xen sắc, cánh gỗ đai sắt / song sắt / ô sáng"""
    n = Vector(P(0, 0, 1)) - Vector(P(0, 0, 0))
    ys = h - w / 2
    N = 4 if w > 0.2 else 2

    def line(e):
        r = w / 2 + e
        return [(-r, 0), *((-math.cos(k / N * math.pi) * r, ys + math.sin(k / N * math.pi) * r) for k in range(N + 1)), (r, 0)]

    A, B, M = line(0), line(ring), line(ring * 0.5)
    for i in range(len(A) - 1):
        q = mix(lo, hi, 0.95 if i % 2 else 0.55)
        rows = [[P(*X[i], z), P(*X[i + 1], z)] for X, z in ((B, 0.0), (B, depth * 0.75), (M, depth), (A, depth * 0.85), (A, 0.0))[: 5 if w > 0.2 else 4]]
        sheet_b(rows, [[q * 0.6] * 2, [q * 0.95] * 2, [q * 1.15] * 2, [q * 0.8] * 2, [q * 0.35] * 2][: len(rows)], wrap=False, to=n)
    top = lambda u: ys + math.sqrt(max(0, w * w / 4 - u * u))
    if fill == "wood":
        m = Faces()
        for k in range(4):
            u0, u1 = -w / 2 + w * k / 4, -w / 2 + w * (k + 1) / 4
            m.q([P(u0, 0, 0.012), P(u1, 0, 0.012), P(u1, top(u1), 0.012), P((u0 + u1) / 2, top((u0 + u1) / 2), 0.012), P(u0, top(u0), 0.012)], mix(OAK_D, OAK_HI, 0.62 if k % 2 else 0.35), n)
        for v in (h * 0.2, h * 0.56):
            m.q([P(-w / 2, v, 0.026), P(w / 2, v, 0.026), P(w / 2, v + 0.045, 0.026), P(-w / 2, v + 0.045, 0.026)], IRON_HI * 0.65, n)
        m.q([P(w * 0.2, h * 0.38, 0.034), P(w * 0.36, h * 0.38, 0.034), P(w * 0.36, h * 0.5, 0.034), P(w * 0.2, h * 0.5, 0.034)], GOLD_HI, n)
        m.done()
        return
    glow = fill == "glow"
    dim = hot * 0.8 if glow else VOID
    sheet_b([[P(u, v, 0.012) for u, v in A[: len(A) // 2 + 1]], [P(u, v, 0.012) for u, v in A[::-1][: len(A) // 2 + 1]]],
            [[mix(dim, mix(hot, lin("#fff3a0"), 0.8) if glow else lin("#4a3450"), 0.95 * (1 - v / h)) for _, v in A[: len(A) // 2 + 1]]] * 2, 1.0 if glow else 0.0, False, n)
    if fill == "bars":
        m, e = Faces(), w * 0.05
        for k in range(3):
            u = (k - 1) * w * 0.29
            m.q([P(u - e, 0.02, 0.05), P(u + e, 0.02, 0.05), P(u + e, top(u), 0.05), P(u - e, top(u), 0.05)], IRON_HI, n)
        for v in (0.28, 0.6):
            m.q([P(-w / 2, h * v, 0.04), P(w / 2, h * v, 0.04), P(w / 2, h * v + e * 2, 0.04), P(-w / 2, h * v + e * 2, 0.04)], IRON_HI * 0.7, n)
        m.done()


# ───────────── Xạ Thủ: chòi gỗ mái lá → nhà gỗ tròn có rào → pháo đài trên cây cổ thụ ─────────────


def ladder_b(a, b, w, n, r=0.03):
    """Thang gỗ tròn từ chân a lên đỉnh b"""
    a, b = Vector(a), Vector(b)
    t = (b - a).cross(Vector((0, 1, 0))).normalized()
    for s in (1, -1):
        tube_b([a + t * s * w, b + t * s * w], r, 5, OAK_D, OAK_HI, CUT)
    for k in range(n):
        q = a.lerp(b, (k + 0.7) / n)
        tube_b([q - t * w * 1.25, q + t * w * 1.25], r * 0.85, 4, OAK, CUT, CUT)


def perch_b(T, d, rng, gold=False):
    """Sàn gác: khúc gỗ bắt chéo lòi đầu ở góc, ván sàn, lan can dây thấp"""
    r = 0.065
    for s in range(4):
        a = s * TAU / 4
        y = T - 0.055 - (0.03 if s % 2 else 0)
        tube_b([polar(a, d, y) + polar(a + TAU / 4, -d - 0.13), polar(a, d, y) + polar(a + TAU / 4, d + 0.13)], r, 7, OAK_D, OAK_HI, CUT)
    deck_b(d - 0.01, d - 0.01, T + 0.004, 7, [lin("#e9bd7e"), lin("#c08a50"), lin("#d9a768"), lin("#b27c46")], rng)
    top = T + 0.2
    for x in (1, -1):
        for z in (1, -1):
            tube_b([(x * d, T - 0.02, z * d), (x * d, T + 0.27, z * d)], [0.06, 0.05], 6, OAK_D, OAK_HI, CUT, caps=(False, True))
            if gold:
                # đai vàng ở đầu dầm
                tube_b([(x * (d + 0.03), T - 0.055, z * d), (x * (d + 0.09), T - 0.055, z * d)], 0.08, 7, GOLD_D, GOLD_HI)
                turn_b((x * d, 0, z * d), round_b(6), [(0.072, T + 0.2, GOLD_D), (0.076, T + 0.26, GOLD_HI), (0.0, T + 0.34, GOLD_HI)])
    for s in range(4):
        a = s * TAU / 4
        q = lambda u, y: polar(a, d, y) + polar(a + TAU / 4, u * d)
        tube_b([q(-1, top), q(0, top - 0.05), q(1, top)], 0.03, 5, OAK, CUT, caps=(False, False))
        tube_b([q(0, T), q(0, top - 0.04)], 0.036, 5, OAK_D, OAK_HI, caps=(False, False))


def archer(lv):
    rng = random.Random(lv + 21)
    T = TOP["archer"][lv]
    d = (0.58, 0.60, 0.62)[lv]  # nửa cạnh sàn
    n0 = len(parts)
    if lv == 0:
        # bốn cột choãi, giằng chéo, thang
        foot, neck = 0.64, 0.45
        X = lambda t: foot + (neck - foot) * t / T
        for x in (1, -1):
            for z in (1, -1):
                pebble_b((x * (foot - 0.03), 0, z * (foot - 0.03)), 0.16, 0.15, rng)
                tube_b([(x * X(0.06), 0.06, z * X(0.06)), (x * X(T - 0.06), T - 0.06, z * X(T - 0.06))], [0.092, 0.072], 7, OAK_D, OAK_HI, CUT)
        side = lambda s, u, t, o=0.0: polar(s * TAU / 4, X(t) + o, t) + polar((s + 1) * TAU / 4, u * X(t))
        for s in range(4):
            tube_b([side(s, -1.2, 0.46, 0.05), side(s, 1.2, 0.46, 0.05)], 0.05, 6, OAK_D, OAK_HI, CUT)
            if s:
                tube_b([side(s, -0.95, 0.12, 0.0), side(s, 0.95, 0.80, 0.0)], 0.042, 5, OAK, OAK_HI, CUT)
                tube_b([side(s, 0.95, 0.12, -0.03), side(s, -0.95, 0.80, -0.03)], 0.042, 5, OAK_D, OAK, CUT)
        ladder_b((0.02, 0, 0.95), (0.02, T - 0.22, 0.62), 0.13, 5)
        leaf_b(O, 24, 0.35, [(0.90, T - 0.42, 0.66, T - 0.16), (0.80, T - 0.21, 0.55, T - 0.03)], rng, lin("#3f6a1c"), lin("#7fae2c"), lin("#e2ee5c"), up=0.07, tip=0.1, fat=0.05)
        barrel((0.80, 0, 0.18), 0.13, 0.27, OAK, OAK_HI, lid=OAK_D)
        for k in range(3):
            q = Vector((0.77 + 0.05 * k, 0.24, 0.17 + 0.05 * (k % 2)))
            tube_b([q, q + Vector((0.05 * (k - 1), 0.2, 0))], 0.014, 4, CUT, CUT, caps=(False, False))
            tuft(R, q + Vector((0.04 * (k - 1), 0.15, 0)), q + Vector((0.08 * (k - 1), 0.33, 0)), 0.04, 0.02, GRN, GRN_HI, normal=(0, 0, 1))
        lamp_b((-0.58, 0.36, 0.72), 1.15)
    if lv == 1:
        # nhà gỗ tròn khoá góc trên móng đá
        h, r = 0.50, 0.072
        turn_b(O, square_b(0.12, 1), [(h + 0.11, 0.0, ROCK_D), (h + 0.09, 0.12, ROCK), (h + 0.03, 0.16, ROCK_HI), (h - 0.05, 0.17, ROCK)])
        turn_b(O, square_b(0.05, 1), [(h - 0.02, 0.15, OAK_D * 0.6), (h - 0.02, T - 0.1, OAK_D * 0.6)])
        for j in range(6):
            for s in range(4):
                y = 0.22 + j * 0.135 + (0.066 if s % 2 else 0)
                if y > T - 0.50:
                    continue
                e = h + 0.14 + rng.uniform(-0.03, 0.03)
                w = rng.uniform(0.85, 1.12)
                a = s * TAU / 4
                tube_b([polar(a, h, y) + polar(a + TAU / 4, -e), polar(a, h, y) + polar(a + TAU / 4, e)], r, 6, OAK_D * w, OAK_HI * w, CUT)
        door_b(plane_b(0, h + 0.055, 0.0, (-0.17, 0, 0)), 0.28, 0.50, 0.08, ROCK_D, ROCK_HI)
        for s in (1, 3):
            door_b(plane_b(s * TAU / 4, h + 0.05, 0.36), 0.16, 0.28, 0.05, OAK_D, CUT, "glow", 0.07)
        ladder_b((0.22, 0, 0.94), (0.22, T - 0.34, 0.70), 0.105, 4, 0.032)
        leaf_b(O, 24, 0.35, [(0.95, T - 0.47, 0.70, T - 0.22), (0.86, T - 0.29, 0.62, T - 0.10), (0.75, T - 0.15, 0.56, T - 0.02)], rng, up=0.10, tip=0.1, fat=0.05)
        # rào cọc mập, chừa lối trước
        N = 22
        for k in range(N):
            a = (k + 0.5) / N * TAU
            if min(a, TAU - a) < 0.56:
                continue
            q, hh = polar(a, 0.955), (0.38 if k % 3 else 0.48) + rng.uniform(-0.03, 0.03)
            tip = q + polar(a, 0.04, hh)
            tube_b([q, q + polar(a, 0.03, hh * 0.72), tip], [0.125, 0.118, 0.006], 5, lin("#7a4222"), lin("#eeb069"), caps=(False, False))
        for s in (1, -1):
            pipe([polar(s * (0.56 + 2.55 * k / 6), 1.085, 0.2) for k in range(7)], 0.026, lin("#b08d58"), lin("#f6e2b0"), 4)
            q = polar(s * 0.43, 0.98)
            tube_b([q, q + Vector((0, 0.52, 0))], [0.085, 0.07], 6, OAK_D, OAK_HI, CUT, caps=(False, True))
            lamp_b(q + Vector((0, 0.64, 0)), 1.25)
            flag_b(corner(O, 4, 2 if s > 0 else 3, 0.80, T - 0.36), 0.74, GRN, GRN_HI, s, 0.40)
    if lv == 2:
        # thân cổ thụ bạnh rễ
        BARK_D, BARK_HI = lin("#4f2e27"), lin("#dfa76e")
        n, rows, cols = 30, [], []
        for y, r0, lobe in ((0, 0.80, 0.30), (0.10, 0.70, 0.27), (0.26, 0.56, 0.17), (0.46, 0.48, 0.09), (0.80, 0.45, 0.05), (T - 0.3, 0.60, 0.03)):
            row, col = [], []
            for k in range(n):
                a = k / n * TAU
                w = math.cos(a * 5 + math.pi + 0.5 * y)  # năm rễ, khe trước chừa cửa
                rr = r0 + lobe * w
                row.append(polar(a, rr, y))
                col.append(mix(BARK_D, BARK_HI, 0.3 + 0.34 * w + 0.12 * y + 0.08 * (k % 2)))
            rows.append(row)
            cols.append(col)
        sheet_b(rows, cols)
        for a, q in ((1.35, 0.26), (-1.2, 0.28), (2.6, 0.3), (-2.5, 0.26)):
            leaf_b(polar(a, 0.86, 0.0), 10, 1.0, [(q * 0.75, 0.08, 0.0, 0.30)], rng, LEAF, LEAF_HI * 0.8, LEAF_HI, tip=0.05)
        door_b(plane_b(0, 0.60, 0.0, tilt=0.10), 0.32, 0.50, 0.09, OAK_D, CUT, "wood", 0.1)
        for a, y, w in ((0.0, 0.76, 0.17), (1.5, 0.66, 0.16), (-1.5, 0.80, 0.16)):
            door_b(plane_b(a, 0.49, y), w, 0.26, 0.05, GOLD_D, GOLD_HI, "glow", 0.08)
        # cầu thang ván vòng quanh thân cây
        for k in range(9):
            a = 0.62 + k * 0.30
            q = 0.74 - 0.02 * k
            box_b(polar(a, q, 0.08 + 0.095 * k), (0.2, 0.055, 0.44), mix(OAK, OAK_HI, 0.35 + 0.3 * (k % 2)), CUT, 0.016, (0, a, 0))
        # xà đỡ sàn
        for k in range(4):
            a = (k + 0.5) / 4 * TAU
            tube_b([polar(a, 0.40, 0.86), polar(a, 0.60, 1.12), polar(a, 0.86, T - 0.34)], [0.1, 0.075, 0.06], 6, BARK_D, BARK_HI, caps=(False, False))
        leaf_b(O, 28, 0.4, [(1.06, T - 0.52, 0.76, T - 0.26), (0.95, T - 0.33, 0.67, T - 0.13), (0.82, T - 0.17, 0.58, T - 0.02)], rng, lin("#0f4f36"), lin("#2c9a3c"), lin("#c8f25a"), up=0.16, tip=0.11, fat=0.06)
        for k in range(4):
            a = (k + 0.5) / 4 * TAU
            # xà vàng cong ở góc mái, đèn treo
            pts = [polar(a, q, y) for q, y in ((0.84, T - 0.05), (1.08, T - 0.14), (1.27, T - 0.16), (1.38, T - 0.02))]
            tube_b(pts, [0.055, 0.055, 0.045, 0.012], 6, GOLD_D, GOLD_HI, caps=(False, False))
            if k in (0, 3):
                lamp_b(polar(a, 1.26, T - 0.34), 1.5)
        for s in (1, -1):
            flag_b(corner(O, 4, 2 if s > 0 else 3, 0.84, T - 0.30), 0.80, GRN, GRN_HI, s, 0.44, 0.03)
            lamp_b((s * 0.30, 0.56, 0.66), 1.1)
    grade_b(n0, 0.0, T * 0.8, 0.84, 1.1)
    n0 = len(parts)
    perch_b(T, d, rng, lv == 2)
    if lv == 2:
        for s in (0, 1, 3):
            shield_b(plane_b(s * TAU / 4, d + 0.07, T - 0.06, tilt=0.35), 0.36 if s == 0 else 0.26, GRN, GRN_HI)
    else:
        shield_b(plane_b(0, d + 0.07, T - 0.06, tilt=0.35), (0.28, 0.32)[lv], GRN, GRN_HI)
    grade_b(n0, T - 0.5, T + 0.2, 0.8, 1.08)


def crossbow(lv):
    """Nỏ lớn trên bệ xoay; gốc ở trục xoay trên sàn, hướng +z. Cấp 2 hai lớp cánh bọc thép, cấp 3 cánh lá vàng, mũi tên phép"""
    k = (1.0, 1.12, 1.22)[lv]
    oak, oak_hi = lin("#6b3116"), lin("#c9743a")
    trim, trim_hi = ((lin("#454a60"), lin("#a5afca")), (lin("#66728f"), lin("#eaf1ff")), (GOLD, GOLD_HI))[lv]
    P = lambda x, y, z: Vector((x * k, y * k, z * k))
    turn_b(O, round_b(9), [(0.21 * k, 0, trim * 0.6), (0.21 * k, 0.045, trim), (0.17 * k, 0.07, trim_hi), (0.085 * k, 0.085, trim), (0.07 * k, 0.24 * k, trim * 0.7)])
    for s in (1, -1):
        brick(P(s * 0.095, 0.15, -0.03), (0.05 * k, 0.21 * k, 0.17 * k), oak, oak_hi, 0.0, 0.012 * k)
    up = Vector((0, 0.10, 1)).normalized()
    o = P(0, 0.33, 0)
    at = lambda x, y, z: o + up * z * k + P(x, y, 0)
    # báng gỗ thuôn, rãnh tên, tay cầm
    loft(R, [at(0, -0.02, -0.46), at(0, 0, -0.26), at(0, 0.0, 0.1), at(0, 0.01, 0.50)], [(0.055 * k, 0.075 * k), (0.075 * k, 0.07 * k), (0.07 * k, 0.06 * k), (0.06 * k, 0.055 * k)], 6, lambda q, n, c: mix(oak, oak_hi, 0.4 + 0.55 * n.y), smooth=50)
    beam(at(0, 0.066, -0.2), at(0, 0.076, 0.50), 0.05 * k, 0.03 * k, trim, trim_hi)
    tube_b([at(0, -0.04, -0.32), at(0, -0.17, -0.40)], [0.035 * k, 0.028 * k], 5, oak, oak_hi)
    box_b(at(0, -0.085, 0.43), (0.19 * k, 0.17 * k, 0.13 * k), trim, trim_hi, 0.03 * k, (-0.1, 0, 0), sit=False)
    w = (0.56, 0.60, 0.62)[lv]
    tone = lambda lo, hi: (lambda q, n, c: mix(lo, hi, 0.45 + 0.5 * n.y))
    for s in (1, -1):
        for j in range(2 if lv else 1):
            zz, yy, ww = 0.46 - 0.13 * j, 0.0 - 0.015 * j, w * (1 - 0.22 * j)
            path = [at(s * 0.04, yy, zz), at(s * ww * 0.34, yy + 0.02, zz + 0.075), at(s * ww * 0.68, yy + 0.02, zz + 0.02), at(s * ww * 0.9, yy + 0.02, zz - 0.12), at(s * ww, yy + 0.02, zz - 0.25)]
            lo, hi = (oak, oak_hi) if lv < 2 and j == 0 else (trim, trim_hi) if lv < 2 else (GRN, GRN_HI) if j == 0 else (GOLD_D, GOLD_HI)
            f = 1.0 if j == 0 else 0.72
            loft(R, path, [(0.062 * k * f, 0.055 * k * f), (0.072 * k * f, 0.05 * k * f), (0.056 * k * f, 0.042 * k * f), (0.038 * k * f, 0.032 * k * f), (0.02 * k, 0.02 * k)], 6 if j == 0 else 5, tone(lo, hi), smooth=60)
        tip = at(s * w, 0.02, 0.21)
        b = at(s * w * 0.36, 0.02, 0.535)
        tube_b([b - Vector((s * 0.045 * k, 0, 0)), b + Vector((s * 0.045 * k, 0, 0))], 0.074 * k, 6, trim, trim_hi)
        if lv < 2:
            ball_b(tip, 0.045 * k, trim, trim_hi, 5, 4)
        else:
            # lá vàng ở đầu và lưng cánh
            for a, e, g in ((tip - P(0, 0, 0.0), tip + P(s * 0.19, 0.07, -0.15), 0.075), (at(s * w * 0.55, 0.05, 0.50), at(s * w * 0.95, 0.16, 0.56), 0.07)):
                tuft(R, a, e, g, 0.03, GOLD, GOLD_HI, bend=(0, 0.02, 0.03))
        tube_b([tip, at(s * 0.02, 0.11, -0.16)], 0.013, 4, lin("#efe3c6"), SNOW, caps=(False, False))
        tube_b([at(s * 0.05, 0, -0.28), at(s * 0.14, 0, -0.28)], 0.08 * k, 6, trim * 0.7, trim_hi, trim_hi)
    g = 0.02 if lv < 2 else 0.026
    tube_b([at(0, 0.125, -0.16), at(0, 0.125, 0.64)], g, 5, OAK_HI, CUT) if lv < 2 else tube_b([at(0, 0.13, -0.16), at(0, 0.13, 0.62)], g, 5, GOLD, GOLD_HI)
    if lv < 2:
        loft(R, [at(0, 0.125, 0.58), at(0, 0.125, 0.66), at(0, 0.125, 0.88)], [(0.03, 0.02), (0.085, 0.045), (0.004, 0.004)], 4, lambda q, n, c: mix(lin("#8d97ad"), SNOW, 0.5 + 0.5 * n.y))
    else:
        loft(R, [at(0, 0.13, 0.54), at(0, 0.13, 0.68), at(0, 0.13, 0.96)], [(0.03, 0.03), (0.115, 0.06), (0.004, 0.004)], 4, lambda q, n, c: mix(lin("#25c41a"), lin("#dcff7a"), 0.5 + 0.5 * n.y), glow=1.0)
        shield_b(plane_b(0, 0.53 * k, 0.375 * k, tilt=0.2), 0.2, GRN, GRN_HI)
    for s in (1, -1):
        tuft(R, at(s * 0.01, 0.13, 0.02), at(s * (0.1 + 0.015 * lv), 0.18, -0.22), 0.06, 0.02, GRN, GRN_HI)
    if lv:
        tuft(R, at(0, 0.05, -0.38), at(0, 0.22, -0.54), 0.06, 0.035, trim, trim_hi, normal=(1, 0, 0))


# ───────────── Giả Kim: lò và vạc gang khổng lồ, người canh đứng trên nắp gỗ giữa vạc ─────────────

TOX_D, TOX, TOX_HI = lin("#0d7a2a"), lin("#2fc81e"), lin("#c2ff4e")
GLASS, GLASS_HI = lin("#4fb487"), lin("#d6ffe8")
PATINA_D, PATINA, PATINA_HI = lin("#155055"), lin("#2d9a8c"), lin("#a6f0cf")
PLAS_D, PLAS = lin("#dba35e"), lin("#fff3d0")


def drip_b(a, r, y, L, w):
    """Vệt nước độc tràn mép rồi đọng giọt, ôm theo bụng vạc"""
    tube_b([polar(a, r - 0.06, y - 0.01), polar(a, r + 0.015, y + 0.005), polar(a, r + 0.02, y - L * 0.5), polar(a, r - 0.005, y - L * 0.85), polar(a, r - 0.02, y - L * 1.06)],
           [w * 0.9, w * 1.05, w * 0.62, w * 0.95, 0.005], 5, TOX, TOX_HI, glow=0.9, caps=(False, False))


def shine_b(c, r, a, b, s):
    """Vệt sáng trắng trên mặt kính cầu"""
    c, n = Vector(c), []
    for u, v in ((-0.5, -1), (0.35, -0.9), (0.5, 0.2), (0.1, 1.1), (-0.45, 0.6)):
        n.append(c + Vector((math.sin(a + u * s) * math.cos(b + v * s), math.sin(b + v * s), math.cos(a + u * s) * math.cos(b + v * s))) * r)
    m = Faces()
    m.q(n, SNOW, sum((p - c for p in n), Vector()))
    m.done(1.0)


def flask_b(c, r, neck=0.14, cork=True, seg=10):
    """Bình cầu to: nước độc sáng dần lên mặt, cổ thuỷ tinh, miệng vàng hoặc nút bần"""
    c, sec = Vector(c), round_b(seg)
    turn_b(c, sec, [(r * 0.5, 0.0, TOX_D), (r * 0.9, r * 0.36, mix(TOX_D, TOX, 0.6)), (r * 1.03, r * 0.9, TOX), (r * 0.9, r * 1.38, TOX_HI), None,
                    (r * 0.9, r * 1.38, GLASS), (r * 0.58, r * 1.74, GLASS_HI), (r * 0.31, r * 1.92, GLASS), (r * 0.28, r * 1.92 + neck, GLASS_HI)], 0.82)
    y = r * 1.92 + neck
    turn_b(c, round_b(7), [(r * 0.3, y - 0.035, GOLD_D), (r * 0.43, y - 0.01, GOLD_HI), (r * 0.3, y + 0.03, GOLD)])
    if cork:
        turn_b(c, round_b(6), [(r * 0.28, y, OAK), (r * 0.34, y + 0.085, OAK_HI), (0, y + 0.1, CUT)])
    shine_b(c + Vector((0, r * 0.9, 0)), r * 1.06, -0.45, 0.38, 0.26)


def tank_b(c, r, h, level=0.7, dome=False):
    """Ống nghiệm lớn: đế và nắp đồng, nước độc sáng dần lên, bọt nổi"""
    c, sec = Vector(c), round_b(9)
    turn_b(c, sec, [(r * 1.42, 0, COP * 0.6), (r * 1.42, 0.07, COP), (r * 1.25, 0.11, COP_HI), (r, 0.15, COP)])
    turn_b(c, sec, [(r, 0.11, TOX_D), (r * 1.02, h * level * 0.6, TOX), (r, h * level, TOX_HI), None, (r, h * level, GLASS), (r, h - 0.08, GLASS_HI)], 0.82)
    if dome:
        turn_b(c, sec, [(r * 1.1, h - 0.14, COP * 0.7), (r * 1.36, h - 0.08, COP_HI), (r * 1.3, h - 0.02, COP), (r * 0.95, h + 0.09, mix(COP, COP_HI, 0.5)), (r * 0.35, h + 0.17, COP_HI)])
        turn_b(c, round_b(6), [(r * 0.4, h + 0.16, GOLD_D), (r * 0.5, h + 0.2, GOLD_HI), (0.0, h + 0.3, GOLD_HI)])
    else:
        turn_b(c, sec, [(r * 1.1, h - 0.12, COP * 0.7), (r * 1.34, h - 0.07, COP_HI), (r * 1.3, h - 0.01, COP), (r * 0.5, h + 0.02, COP_HI), (0, h + 0.02, COP_HI)])
    for a, y, s in ((0.2, 0.36, 0.2), (-0.3, 0.66, 0.16)):
        ball_b(c + polar(a, r * 0.95, h * level * y + 0.04), r * s, TOX_HI, mix(TOX_HI, SNOW, 0.6), 5, 3, glow=1.0)


def bend_b(path, r, bands=(), lo=COP * 0.75, hi=COP_HI, sides=6):
    """Ống đồng uốn mềm (nội suy cong qua các điểm), cổ nối vàng ở các điểm `bands`"""
    p = [Vector(q) for q in path]
    out = []
    for i in range(len(p) - 1):
        a, b, c, d = p[max(i - 1, 0)], p[i], p[i + 1], p[min(i + 2, len(p) - 1)]
        for t in (0.0, 0.5):
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    out.append(p[-1])
    tube_b(out, r, sides, lo, hi, caps=(False, False))
    for i in bands:
        q, t = out[i * 2], (out[min(i * 2 + 1, len(out) - 1)] - out[max(i * 2 - 1, 0)]).normalized()
        tube_b([q - t * r * 0.9, q + t * r * 0.9], r * 1.5, 7, GOLD_D, GOLD_HI)


def vat_b(T, prof, rim, rng, metal, trim, drips):
    """Vạc gang khổng lồ: bụng phồng, vành dày, nước độc quanh nắp gỗ tròn. rim = bán kính ngoài của vành"""
    sec = round_b(15)
    lo, mid, hi = metal
    turn_b(O, sec, [(r, y, mix(lo, mid, k * 2) if k < 0.5 else mix(mid, hi, k * 2 - 1)) for r, y, k in prof], fn=lambda c, k, i: c * (1.12 if k % 4 == 0 else 1.0))
    r0 = rim - 0.11
    turn_b(O, sec, [(prof[-1][0], T - 0.1, trim[0] * 0.6), (rim - 0.02, T - 0.075, trim[0]), (rim, T - 0.005, trim[1]), (rim - 0.035, T + 0.04, trim[2]), (r0 + 0.02, T + 0.035, trim[1]), (r0, T - 0.05, trim[0] * 0.5)])
    turn_b(O, sec, [(r0 + 0.01, T - 0.03, TOX), (0.5, T - 0.015, TOX_HI)], 0.95, fn=lambda c, k, i: mix(c, TOX_HI, 0.5) if (k * 5 + i) % 3 == 0 else c)
    # nắp gỗ tròn: chỗ đứng trống, đủ rộng cho người canh xoay đủ vòng
    R0 = 0.545
    turn_b(O, sec, [(R0, T - 0.05, OAK_D), (R0 + 0.01, T - 0.01, OAK_HI), (R0 - 0.02, T + 0.004, CUT)])
    wood = [lin("#dfae6c"), lin("#b98248"), lin("#cf9c5c"), lin("#a9733e")]
    planks(O, 15, (R0 - 0.02) * math.cos(math.pi / 15), T + 0.004, 7, [w * rng.uniform(0.95, 1.05) for w in wood], math.pi / 15)
    for k in range(6):
        a = 0.5 + k / 6 * TAU + rng.uniform(-0.15, 0.15)
        ball_b(polar(a, (r0 + R0) / 2 + 0.01, T - 0.03), rng.uniform(0.045, 0.085), TOX, TOX_HI, 7, 3, glow=0.95, half=True)
    for a, L, w in drips:
        drip_b(a, rim, T + 0.035, L, w)


def alchemy(lv):
    rng = random.Random(lv + 31)
    T = TOP["alchemy"][lv]
    GANG = (lin("#20222f"), lin("#4a5068"), lin("#8f9dbe"))
    n0 = len(parts)
    if lv == 0:
        # lò đá thấp, cửa lò đỏ lửa
        sec = round_b(14)
        turn_b(O, sec, [(0.71, 0.0, ROCK_D), (0.70, 0.07, ROCK), (0.65, 0.11, ROCK_HI), None, (0.64, 0.09, ROCK_D), (0.60, 0.32, ROCK), None, (0.60, 0.30, ROCK_D), (0.66, 0.33, ROCK), (0.65, 0.39, ROCK_HI), (0.45, 0.42, ROCK)])
        for a, y, w in ((0.62, 0.11, 0.2), (1.2, 0.2, 0.17), (2.3, 0.12, 0.2), (3.3, 0.18, 0.2), (4.2, 0.11, 0.2), (5.2, 0.2, 0.17), (5.75, 0.11, 0.18)):
            box_b(polar(a, 0.61, y), (w, 0.12, 0.1), mix(ROCK_D, ROCK_HI, rng.uniform(0.35, 0.7)), ROCK_HI, 0.03, (0, a, 0))
        door_b(plane_b(0, 0.66, 0.0), 0.34, 0.33, 0.085, ROCK_D, ROCK_HI, "glow", 0.09)
        for k in range(3):
            tube_b([(-0.14 + 0.13 * k, 0.04 + 0.04 * (k % 2), 0.70), (-0.1 + 0.11 * k, 0.05 + 0.02 * k, 0.92)], 0.04, 5, OAK_D, OAK_HI, CUT)
        prof = [(0.42, 0.36, 0.0), (0.62, 0.44, 0.15), (0.735, 0.58, 0.42), (0.745, 0.70, 0.75), (0.69, T - 0.1, 0.5)]
        for k in range(8):
            ball_b(polar((k + 0.5) / 8 * TAU + 0.15, 0.735, 0.62), 0.04, GANG[1], lin("#c9d4ee"), 5, 2)
        trim = GANG
    if lv == 1:
        # nhà thuốc tròn khung gỗ, mái ngói xanh đồng
        sec = round_b(14)
        turn_b(O, sec, [(0.74, 0.0, ROCK_D), (0.72, 0.12, ROCK), (0.68, 0.17, ROCK_HI), (0.58, 0.18, ROCK), None, (0.60, 0.17, PLAS_D), (0.635, 0.34, mix(PLAS_D, PLAS, 0.75)), (0.62, 0.56, PLAS)])
        for k in range(8):
            a = k / 8 * TAU + TAU / 16
            tube_b([polar(a, 0.63, 0.15), polar(a, 0.665, 0.34), polar(a, 0.63, 0.60)], 0.052, 5, OAK_D, OAK_HI, caps=(False, False))
        for a, w in ((0.85, 0.22), (2.2, 0.2), (3.6, 0.22), (5.4, 0.22)):
            box_b(polar(a, 0.67, 0.0), (w, 0.17, 0.14), mix(ROCK_D, ROCK_HI, rng.uniform(0.4, 0.7)), ROCK_HI, 0.035, (0, a, 0))
        tile_b(O, round_b(18), [(0.87, 0.57, 0.70, 0.74), (0.77, 0.69, 0.60, 0.88)], rng, PATINA_D, PATINA, PATINA_HI, dip=0.05)
        for k in range(9):
            # gân đồng trên mái
            a = (k + 0.5) / 9 * TAU
            tube_b([polar(a, 0.89, 0.575), polar(a, 0.77, 0.73), polar(a, 0.60, 0.90)], 0.028, 4, COP, COP_HI, caps=(False, False))
        door_b(plane_b(0, 0.67, 0.0), 0.3, 0.46, 0.085, ROCK_D, ROCK_HI)
        for s in (1, 3):
            door_b(plane_b(s * TAU / 4, 0.63, 0.24), 0.19, 0.25, 0.045, OAK_D, CUT, "glow", 0.07, TOX)
        prof = [(0.56, 0.78, 0.0), (0.72, 0.84, 0.15), (0.775, 0.93, 0.45), (0.77, 1.02, 0.75), (0.72, T - 0.1, 0.5)]
        trim = (COP * 0.7, COP, COP_HI)
    if lv == 2:
        # bầu thuỷ tinh khổng lồ trong lồng đồng, đế đá
        sec = round_b(16)
        turn_b(O, sec, [(0.84, 0.0, ROCK_D), (0.82, 0.10, ROCK), (0.77, 0.15, ROCK_HI), None, (0.75, 0.13, ROCK_D), (0.68, 0.32, ROCK), None, (0.66, 0.30, GOLD_D), (0.72, 0.32, GOLD), (0.71, 0.39, GOLD_HI), (0.50, 0.42, GOLD_D)])
        for a, y, w in ((0.62, 0.0, 0.24), (1.2, 0.14, 0.2), (2.4, 0.0, 0.24), (3.14, 0.14, 0.22), (3.9, 0.0, 0.24), (5.1, 0.14, 0.2), (5.66, 0.0, 0.24)):
            box_b(polar(a, 0.78 if y == 0 else 0.70, y), (w, 0.14, 0.12), mix(ROCK_D, ROCK_HI, rng.uniform(0.35, 0.7)), ROCK_HI, 0.035, (0, a, 0))
        door_b(plane_b(0, 0.74, 0.0), 0.3, 0.40, 0.085, GOLD_D, GOLD_HI)
        cy, cr = 0.78, 0.71
        ball = lambda b, col: (math.cos(b) * cr, cy + math.sin(b) * cr, col)
        turn_b(O, round_b(16), [ball(-0.60, TOX_D), ball(-0.3, mix(TOX_D, TOX, 0.6)), ball(0.0, TOX), ball(0.28, TOX_HI), None, ball(0.28, GLASS), ball(0.5, GLASS_HI), ball(0.9, GLASS_HI)], 0.85)
        for k in range(6):
            a = (k + 0.5) / 6 * TAU
            tube_b([Vector((0, cy, 0)) + polar(a, math.cos(b) * (cr + 0.02), math.sin(b) * (cr + 0.02)) for b in (-0.60, -0.2, 0.2, 0.55, 0.9)], 0.045, 5, COP * 0.75, COP_HI, caps=(False, False))
        for a, b, s in ((0.25, -0.25, 0.07), (-0.2, -0.4, 0.05), (0.1, 0.12, 0.055), (1.35, -0.2, 0.07), (-1.3, 0.1, 0.06)):
            ball_b(Vector((0, cy, 0)) + polar(a, math.cos(b) * cr, math.sin(b) * cr), s, TOX_HI, mix(TOX_HI, SNOW, 0.45), 7, 3, glow=1.0)
        for a in (-0.28, TAU / 4 + 0.3, -TAU / 4 - 0.3):
            shine_b((0, cy, 0), cr + 0.012, a, 0.5, 0.2)
        prof = [(0.44, 1.18, 0.0), (0.58, 1.22, 0.25), (0.68, 1.29, 0.6), (0.71, T - 0.1, 0.7)]
        trim = (GOLD_D, GOLD, GOLD_HI)
    drips = (((0.42, 0.30, 0.055), (-0.75, 0.2, 0.045), (2.5, 0.26, 0.05)), ((0.30, 0.28, 0.055), (-0.55, 0.36, 0.05), (2.6, 0.26, 0.05)), ((0.22, 0.2, 0.05), (-0.42, 0.3, 0.055), (2.0, 0.26, 0.05), (-2.2, 0.22, 0.05)))[lv]
    vat_b(T, prof, (0.79, 0.82, 0.81)[lv], rng, GANG, trim, drips)
    if lv < 2:
        # quai vạc hai bên
        q, y = (0.76, T - 0.2) if lv == 0 else (0.81, T - 0.2)
        for s in (1, -1):
            bend_b([(s * q, y + 0.06, -0.14), (s * (q + 0.12), y, -0.13), (s * (q + 0.13), y - 0.03, 0), (s * (q + 0.12), y, 0.13), (s * q, y + 0.06, 0.14)], 0.032, (2,), trim[0], trim[2], 4)
    if lv == 1:
        turn_b(O, round_b(16), [(0.77, 0.94, COP * 0.6), (0.81, 0.95, COP), (0.81, 1.0, COP_HI), (0.77, 1.01, COP)])
    # bình thuốc, ống đồng
    fr, fx, fz = ((0.195, 0.48, 0.66), (0.205, 0.50, 0.75), (0.215, 0.54, 0.82))[lv]
    turn_b((fx, 0, fz), round_b(8), [(fr * 0.95, 0, OAK_D), (fr * 0.9, 0.05, OAK_HI), (fr * 0.5, 0.06, OAK)])
    flask_b((fx, 0.05, fz), fr, 0.1, False)
    ty = 0.05 + fr * 1.92 + 0.1
    k = (0.79, 0.82, 0.81)[lv] - 0.1
    a = math.atan2(fx, fz)
    bend_b([(fx, ty, fz), (fx, T - 0.02, fz), tuple(polar(a, k + 0.14, T + 0.15)), tuple(polar(a, k, T + 0.02))], 0.05, (1,))
    if lv == 0:
        barrel((-0.66, 0, 0.56), 0.15, 0.31, OAK, OAK_HI, lid=TOX)
    if lv == 1:
        tank_b((-0.90, 0, 0.22), 0.13, 0.98)
        bend_b([(-0.92, 0.96, 0.26), (-0.92, T + 0.06, 0.26), (-0.86, T + 0.17, 0.22), (-0.73, T + 0.02, 0.18)], 0.048, (1,))
        flask_b((0.90, 0.0, 0.06), 0.16, 0.07, seg=8)
        barrel((-0.55, 0, 0.82), 0.115, 0.25, OAK, OAK_HI, lid=TOX)
    if lv == 2:
        for s in (1, -1):
            tank_b((s * 1.0, 0, -0.02), 0.145, 1.12, 0.72, True)
            bend_b([(s * 1.0, 0.22, -0.14), (s * 1.0, 0.36, -0.36), (s * 0.94, 0.8, -0.42), (s * 0.84, T + 0.12, -0.34), (s * 0.72, T + 0.02, -0.30)], 0.046, (1, 3))
        flask_b((-0.62, 0.0, 0.84), 0.16, 0.07, seg=8)
    grade_b(n0, 0.0, T * 0.85, 0.76, 1.1)


# ───────────── Trại Lính: nhà lính mái xanh → đồn có tháp canh → thành nhỏ hai tháp đôi ─────────────

NAVY_D, NAVY, NAVY_HI = lin("#142f7c"), lin("#2a68dc"), lin("#93ccff")
WALL_D, WALL, WALL_HI = lin("#7d6d70"), lin("#c9b69f"), lin("#fdf0d6")
PANE = lin("#ffae3c")


def target_b(c, r, yaw):
    """Bia tập bắn phồng ba vòng trên giá gỗ"""
    c, d, t = Vector(c), polar(yaw, 1), polar(yaw + TAU / 4, 1)
    o = c + Vector((0, 0.14 + r, 0)) + d * 0.03
    for s in (1, -1):
        tube_b([c + t * s * r * 0.75, o - d * 0.05 + t * s * r * 0.2 + Vector((0, r * 0.8, 0))], 0.026, 5, OAK_D, OAK_HI, CUT)
    tube_b([c - d * 0.26, o - d * 0.03 + Vector((0, r * 0.5, 0))], 0.026, 4, OAK_D, OAK_HI)
    N = 12
    ring = lambda q, z: [o + (t * x + Vector((0, y, 0))) * r * q + d * z for x, y in round_b(N)]
    tint = lambda g: [g * (0.85 + 0.2 * y) for _, y in round_b(N)]
    red, white = lin("#e8382c"), lin("#fff6e2")
    sheet_b([ring(1, -0.05), ring(1.04, 0.0), ring(0.9, 0.035)], [tint(OAK), tint(CUT), tint(CUT)], to=d)
    for a, b, g in ((0.9, 0.62, red), (0.62, 0.34, white), (0.34, 0.0, red)):
        sheet_b([ring(a, 0.035 + 0.02 * (1 - a)), ring(b, 0.035 + 0.02 * (1 - b))], [tint(g), tint(g * 1.1)], to=d)


def rack_b(c, yaw, n=3, s=1.0):
    """Giá vũ khí: giáo và kiếm to bản"""
    c, d, t = Vector(c), polar(yaw, 1), polar(yaw + TAU / 4, 1)
    w = 0.085 * n * s
    steel, up = lin("#8793ad"), Vector((0, 1, 0))
    for q in (1, -1):
        tube_b([c + t * q * w, c + t * q * w + up * 0.36 * s], 0.032, 5, OAK_D, OAK_HI, CUT, caps=(False, True))
    tube_b([c - t * w * 1.25 + up * 0.29 * s, c + t * w * 1.25 + up * 0.29 * s], 0.028, 5, OAK, CUT, CUT)
    for k in range(n):
        u = (k - (n - 1) / 2) * 0.16 * s
        a, b = c + t * u + d * 0.13, c + t * u * 1.1 + d * 0.02 + up * 0.56 * s
        tone = lambda q, n, c: mix(steel, SNOW, 0.45 + 0.4 * n.dot(d) - 0.35 * n.dot(t))
        if k % 2:
            tube_b([a, a.lerp(b, 0.28)], 0.02, 5, OAK_D, OAK)
            tube_b([a.lerp(b, 0.3) - t * 0.075, a.lerp(b, 0.3) + t * 0.075], 0.022, 5, GOLD_D, GOLD_HI)
            loft(R, [a.lerp(b, 0.3), a.lerp(b, 0.82), b], [(0.04, 0.014), (0.038, 0.014), (0.003, 0.003)], 4, tone, up=tuple(d))
        else:
            tube_b([a, b], 0.015, 4, OAK, CUT, caps=(False, False))
            loft(R, [b.lerp(a, 0.06), b.lerp(a, -0.08), b.lerp(a, -0.36)], [(0.014, 0.01), (0.052, 0.018), (0.003, 0.003)], 4, tone, up=tuple(d))


def dummy_b(c, yaw):
    """Người rơm tập đánh đội mũ sắt"""
    c, t, d = Vector(c), polar(yaw + TAU / 4, 1), polar(yaw, 1)
    lo, hi = lin("#b97b2c"), lin("#ffe092")
    tube_b([c, c + Vector((0, 0.3, 0))], 0.032, 5, OAK_D, OAK_HI)
    turn_b(c, round_b(8), [(0.05, 0.17, lo * 0.7), (0.12, 0.24, lo), (0.115, 0.36, hi), (0.05, 0.45, hi)])
    tube_b([c - t * 0.22 + Vector((0, 0.38, 0)), c + t * 0.22 + Vector((0, 0.38, 0))], 0.038, 5, lo, hi, hi)
    ball_b(c + Vector((0, 0.53, 0)), 0.095, lo, hi, 7, 4)
    ball_b(c + Vector((0, 0.545, 0)), 0.112, IRON, IRON_HI, 8, 3, half=True)


def gable_b(hx, y0, y1, z0, z1, rows, cols, rng, sag=0.05, flare=1.25, lo=NAVY_D, mid=NAVY, hi=NAVY_HI, trim=(OAK_D, OAK_HI)):
    """Mái hai dốc: ngói dày mép lượn, nóc võng, mái hếch ở chân; nẹp gỗ hai đầu hồi. Trả về hàm cao(x, t)"""
    n = cols * 2 + 1
    H = lambda s, t: y0 + (y1 - y0) * s ** flare - sag * (1 - (2 * t - 1) ** 2) * (0.35 + 0.65 * s)  # s: 0 chân mái, 1 nóc; t dọc nhà
    for w in (1, -1):
        for i in range(rows):
            s0, s1 = i / rows, (i + 1) / rows
            g = [rng.uniform(-0.1, 0.14) for _ in range(n)]
            wave = [0.028 if (k + i) % 2 else 0.0 for k in range(n)]
            lift = 0.035
            at = lambda s, k, dy, e=0.0: Vector((w * (hx * (1 - s) + e), H(s, k / (n - 1)) + dy, z0 + (z1 - z0) * k / (n - 1)))
            lip = [at(s0, k, lift - wave[k], 0.02) for k in range(n)]
            low = [at(s0, k, -0.03 - wave[k], 0.0) for k in range(n)]
            to = (w, 0.5, 0)
            sheet_b([low, lip], [[lo * 0.8] * n, [mid] * n], to=to, wrap=False)
            sheet_b([lip, [at(s1, k, 0.0) for k in range(n)]], [[mix(mid, hi, 0.45 + g[k] + (0.25 if wave[k] else 0)) for k in range(n)], [mix(lo, mid, 0.5 + q) for q in g]], to=to, wrap=False)
        K = (0, n // 2, n - 1)
        sheet_b([[at(q, k, -0.07) for k in K] for q in (0, 0.5, 1)], [[lo * 0.35] * 3] * 3, to=(-w, -1, 0), wrap=False)
        for t, z in ((0, z0), (1, z1)):
            o = 0.02 if t else -0.02
            path = [Vector((w * (hx * (1 - s) + 0.03 * (1 - s)), H(s, t) + 0.015, z + o)) for s in (0.0, 0.45, 1.0)]
            tube_b(path, [0.062, 0.055, 0.06], 5, *trim, CUT)
    ridge = [Vector((0, H(1, t) + 0.035, z0 - 0.07 + (z1 - z0 + 0.14) * t)) for t in (0, 0.5, 1)]
    tube_b(ridge, 0.06, 6, GOLD_D, GOLD_HI, GOLD_HI)
    return H


def tower_b(x, z, r, h, roof, rng, n=12, gold=False, slit=(0,), stones=((0.4, 0.2), (-0.7, 0.42))):
    """Tháp tròn: chân loe, cổ thắt, đai đỡ, mái chóp xanh cong (roof = (bán kính, cao)) hoặc răng thành (None)"""
    c, sec = (x, 0, z), round_b(n)
    turn_b(c, sec, [(r * 1.24, 0.0, WALL_D), (r * 1.2, 0.09, WALL), (r * 1.08, 0.13, WALL_HI), None, (r * 1.06, 0.11, WALL_D), (r * 0.94, h * 0.55, WALL), (r * 0.95, h - 0.17, mix(WALL, WALL_HI, 0.4)), None,
                    (r * 0.95, h - 0.18, WALL_D), (r * 1.2, h - 0.10, WALL), (r * 1.22, h - 0.01, WALL_HI), (r * 1.0, h, WALL)])
    if gold:
        turn_b(c, sec, [(r * 0.95, h * 0.5, GOLD_D), (r * 1.06, h * 0.5 + 0.01, GOLD), (r * 1.05, h * 0.5 + 0.055, GOLD_HI), (r * 0.94, h * 0.5 + 0.065, GOLD)])
    for da, y in stones:
        a = math.atan2(x, z) + da
        brick(Vector(c) + polar(a, r * 0.93, y), (0.15, 0.1, 0.09), mix(WALL_D, WALL_HI, rng.uniform(0.35, 0.7)), WALL_HI, a, 0.026)
    for a in slit:
        door_b(plane_b(a, r * 0.95, h - 0.43, c), 0.1, 0.21, 0.035, WALL_D, WALL_HI, "glow", 0.05, PANE)
    if roof:
        R0, H = roof
        rows = [(R0, h - 0.02, R0 * 0.70, h + H * 0.27), (R0 * 0.76, h + H * 0.22, R0 * 0.40, h + H * 0.58), (R0 * 0.46, h + H * 0.52, 0.02, h + H)]
        tile_b(c, sec, rows, rng, NAVY_D, NAVY, NAVY_HI)
        turn_b(c, round_b(6), [(0.03, h + H - 0.07, GOLD_D), (0.06, h + H - 0.01, GOLD_HI), (0.035, h + H + 0.03, GOLD), (0.0, h + H + 0.16, GOLD_HI)])
    else:
        turn_b(c, sec, [(r * 1.08, h, WALL * 0.8), (0, h + 0.01, WALL * 0.9)])
        crown(c, 5, r * 1.1, h - 0.01, (r * 0.62, 0.13, r * 0.36), mix(WALL, WALL_HI, 0.3), WALL_HI, 0.3)


def stones_b(hx, hz, spots, rng, z0=0.0):
    """Đá nổi lác đác trên tường: spots = [(cạnh, lệch, cao, rộng)…]"""
    for s, u, y, w in spots:
        a = s * TAU / 4
        r = hz if s % 2 == 0 else hx
        p = polar(a, r, y) + polar(a + TAU / 4, u) + Vector((0, 0, z0))
        brick(p, (w, 0.11, 0.09), mix(WALL_D, WALL_HI, rng.uniform(0.35, 0.7)), WALL_HI, a, 0.028)


def fire_b(p, s=1.0):
    """Chậu lửa: chậu sắt và ngọn lửa hai lớp"""
    p = Vector(p)
    turn_b(p, round_b(7), [(0.03 * s, 0, IRON), (0.035 * s, 0.1 * s, IRON), (0.1 * s, 0.17 * s, IRON_HI), (0.06 * s, 0.17 * s, IRON)])
    turn_b(p, round_b(6, 0.4), [(0.075 * s, 0.15 * s, lin("#ff5a14")), (0.085 * s, 0.22 * s, lin("#ff9a20")), (0.0, 0.42 * s, lin("#ffe070"))], 1.0)


def merlons_b(pts, size, yaw=0.0):
    for x, y, z in pts:
        brick((x, y, z), size, mix(WALL, WALL_HI, 0.35), WALL_HI, yaw, 0.03)


def barracks(lv):
    rng = random.Random(lv + 41)
    T = TOP["barracks"][lv]
    n0 = len(parts)
    P0 = lambda z, y=0.0, x=0.0, tilt=0.0: plane_b(0, z, y, (x, 0, 0), tilt)
    if lv == 0:
        # nhà lính: tường đá thấp, hồi trát vữa khung gỗ, mái ngói xanh lớn
        hx, hz, zc = 0.56, 0.55, -0.07
        c = (0, 0, zc)
        turn_b(c, square_b(0.1, 1, hx, hz), [(1.14, 0.0, WALL_D), (1.11, 0.09, WALL), (1.03, 0.13, WALL_HI), None, (1.02, 0.11, WALL_D), (0.98, 0.50, WALL), None, (0.97, 0.48, OAK_D), (1.04, 0.49, OAK), (1.03, 0.56, OAK_HI), (0.9, 0.57, OAK)])
        y1, ez = 1.18, hz + 0.16
        for w in (1, -1):
            z = zc + w * (hz - 0.06)
            tri = [[(-hx + 0.02, 0.54, z), (0, 0.54, z), (hx - 0.02, 0.54, z)], [(-0.24, 0.86, z), (0, 0.86, z), (0.24, 0.86, z)], [(0, y1 - 0.04, z)] * 3]
            sheet_b(tri, [[PLAS_D] * 3, [mix(PLAS_D, PLAS, 0.7)] * 3, [PLAS] * 3], wrap=False, to=(0, 0, w))
            for s in (1, -1):
                tube_b([(s * 0.40, 0.56, z + w * 0.03), (s * 0.03, 0.80, z + w * 0.03)], 0.034, 4, OAK_D, OAK_HI, caps=(False, False))
            tube_b([(0, 0.54, z + w * 0.03), (0, y1 - 0.06, z + w * 0.03)], 0.04, 5, OAK_D, OAK_HI, caps=(False, False))
        gable_b(0.73, 0.50, y1, -0.74, zc + ez - 0.06, 4, 4, rng)
        stones_b(hx * 0.98, hz * 0.98, ((0, -0.42, 0.30, 0.18), (1, -0.35, 0.14, 0.2), (1, 0.1, 0.28, 0.2), (1, 0.38, 0.14, 0.17), (3, -0.3, 0.26, 0.2), (3, 0.3, 0.14, 0.2), (2, 0.3, 0.16, 0.2), (2, -0.2, 0.3, 0.2)), rng, zc)
        for s in (1, 3):
            door_b(plane_b(s * TAU / 4, hx * 0.98, 0.22, (0, 0, zc - 0.12)), 0.15, 0.22, 0.04, OAK_D, CUT, "glow", 0.06, PANE)
        # cổng đá nhô ra, hai trụ răng thành, khiên lớn
        for s in (1, -1):
            box_b((s * 0.35, 0, 0.60), (0.26, 0.66, 0.28), WALL, WALL_HI, 0.035, taper=0.9)
            turn_b((s * 0.35, 0, 0.60), square_b(0.12, 1), [(0.11, 0.63, WALL_D), (0.155, 0.68, WALL), (0.15, 0.74, WALL_HI), (0.0, 0.75, WALL)])
            merlons_b([(s * 0.35 + i * 0.095, 0.73, 0.60 + j * 0.095) for i in (1, -1) for j in (1, -1)], (0.1, 0.1, 0.1))
            banner(0, 0.745, 0.58, 0.08, 0.36, NAVY, (s * 0.35, 0, 0), NAVY_HI)
        box_b((0, 0.46, 0.60), (0.5, 0.13, 0.22), WALL, WALL_HI, 0.03)
        door_b(P0(0.69), 0.32, 0.46, 0.08, WALL_D, WALL_HI)
        shield_b(P0(0.74, 0.70, 0, 0.25), 0.34, NAVY_D, NAVY_HI)
        box_b((0, 0, 0.90), (0.5, 0.05, 0.22), WALL, WALL_HI, 0.018)
        # ống khói sau, cờ trên nóc
        box_b((0.40, 0.62, -0.42), (0.17, 0.5, 0.17), mix(WALL_D, WALL, 0.7), WALL_HI, 0.028, taper=0.92)
        box_b((0.40, 1.10, -0.42), (0.22, 0.07, 0.22), WALL_HI, None, 0.02)
        flag_b((0, y1, -0.70), 0.58, NAVY, NAVY_HI, 1, 0.46, 0.028)
        target_b((0.64, 0, 0.60), 0.14, 0.7)
        rack_b((-0.62, 0, 0.56), -0.8, 3, 0.75)
    if lv == 1:
        # đồn đá: sảnh mái xanh trong vòng thành, tháp canh sau, cổng song sắt
        h, H = 0.65, 0.56
        sec = square_b(0.16, 1)
        turn_b(O, sec, [(h + 0.07, 0.0, WALL_D), (h + 0.05, 0.10, WALL), (h, 0.14, WALL_HI), None, (h - 0.01, 0.12, WALL_D), (h - 0.04, H - 0.04, WALL), None, (h - 0.04, H - 0.05, WALL_D), (h + 0.02, H + 0.01, WALL), (h + 0.01, H + 0.07, WALL_HI), (h - 0.14, H + 0.07, WALL), (h - 0.14, H - 0.02, WALL_D)])
        deck_b(h - 0.12, h - 0.12, H - 0.01, 6, [OAK_HI, OAK, OAK_HI * 0.85], rng)
        e = h - 0.055
        merlons_b([(s * e, H + 0.06, z) for s in (1, -1) for z in (-0.28, 0.02, 0.32)], (0.15, 0.14, 0.18))
        merlons_b([(x, H + 0.06, -e) for x in (-0.05, 0.25, 0.55)], (0.18, 0.14, 0.15))
        merlons_b([(s * e, H + 0.06, e) for s in (1, -1)], (0.2, 0.17, 0.2))
        stones_b(h - 0.03, h - 0.03, ((1, -0.45, 0.16, 0.2), (1, -0.25, 0.34, 0.2), (1, 0.42, 0.2, 0.2), (3, -0.4, 0.2, 0.2), (3, 0.15, 0.34, 0.2), (3, 0.35, 0.16, 0.2), (2, 0.3, 0.2, 0.22), (2, -0.1, 0.36, 0.2), (0, -0.56, 0.16, 0.15), (0, 0.56, 0.32, 0.15)), rng)
        # sảnh mái hai dốc
        box_b((0.10, H - 0.02, -0.08), (0.74, 0.28, 0.78), PLAS_D, PLAS, 0.03)
        m0 = len(parts)
        gable_b(0.50, 0.0, 0.46, -0.50, 0.46, 3, 4, rng, 0.035, trim=(OAK_D, OAK_HI))
        moved_b(m0, (0.10, H + 0.18, -0.06))
        sheet_b([[(-0.28, H + 0.2, 0.31), (0.10, H + 0.2, 0.31), (0.48, H + 0.2, 0.31)], [(0.10, H + 0.60, 0.31)] * 3], [[PLAS_D] * 3, [PLAS] * 3], wrap=False, to=(0, 0, 1))
        door_b(plane_b(0, 0.33, H + 0.17, (0.10, 0, 0)), 0.17, 0.25, 0.04, OAK_D, CUT, "glow", 0.06, PANE)
        # tháp canh tròn góc sau
        tower_b(-0.45, -0.45, 0.27, T, (0.43, 0.62), rng, slit=(0.1, TAU * 0.75), stones=((1.9, 0.7), (2.9, 0.9), (-0.2, 0.25), (0.6, 0.45)))
        flag_b((-0.45, T + 0.56, -0.45), 0.52, NAVY, NAVY_HI, 1, 0.46, 0.026)
        # nhà cổng
        box_b((0, 0, 0.66), (0.68, 0.72, 0.36), WALL, WALL_HI, 0.04, taper=0.95)
        turn_b((0, 0, 0.66), square_b(0.06, 1, 0.34, 0.18), [(0.96, 0.69, WALL_D), (1.12, 0.74, WALL), (1.10, 0.80, WALL_HI), (0.0, 0.80, WALL)])
        merlons_b([(x, 0.79, 0.79) for x in (-0.29, 0, 0.29)] + [(x, 0.79, 0.53) for x in (-0.29, 0.29)], (0.17, 0.13, 0.13))
        door_b(P0(0.835), 0.34, 0.46, 0.085, WALL_D, WALL_HI, "bars")
        shield_b(P0(0.86, 0.67, 0, 0.2), 0.31, NAVY_D, NAVY_HI)
        box_b((0, 0, 0.96), (0.52, 0.05, 0.2), WALL, WALL_HI, 0.018)
        for s in (1, -1):
            banner(0, h - 0.01, 0.58, 0.095, 0.38, NAVY, (s * 0.46, 0, 0), NAVY_HI)
            banner(s * TAU / 4, h + 0.0, 0.58, 0.14, 0.40, NAVY, (0, 0, 0.05), NAVY_HI)
        target_b((0.55, 0, 0.80), 0.15, 0.4)
        rack_b((-0.55, 0, 0.75), -0.45, 3, 0.75)
    if lv == 2:
        # thành nhỏ: hai tháp đôi giữ cổng, pháo đài giữa mái cao, góc sau răng thành
        h, H = 0.70, 0.62
        turn_b(O, square_b(0.1, 1), [(h + 0.07, 0.0, WALL_D), (h + 0.05, 0.10, WALL), (h, 0.14, WALL_HI), None, (h - 0.01, 0.12, WALL_D), (h - 0.05, H - 0.04, WALL), None, (h - 0.05, H - 0.05, WALL_D), (h + 0.01, H + 0.01, WALL), (h, H + 0.07, WALL_HI), (h - 0.14, H + 0.07, WALL), (h - 0.14, H - 0.02, WALL_D)])
        deck_b(h - 0.12, h - 0.12, H - 0.01, 6, [OAK_HI, OAK, OAK_HI * 0.85], rng)
        e = h - 0.065
        merlons_b([(s * e, H + 0.06, z) for s in (1, -1) for z in (-0.20, 0.06, 0.32)], (0.14, 0.14, 0.17))
        merlons_b([(x, H + 0.06, -e) for x in (-0.22, 0.0, 0.22)], (0.15, 0.14, 0.14))
        stones_b(h - 0.03, h - 0.03, ((1, -0.12, 0.17, 0.2), (1, 0.3, 0.36, 0.18), (3, 0.1, 0.17, 0.2), (3, -0.28, 0.36, 0.18), (2, 0.2, 0.2, 0.22), (2, -0.15, 0.38, 0.2)), rng)
        for s in (1, -1):
            tower_b(s * 0.60, 0.60, 0.245, 1.12, (0.40, 0.72), rng, n=10, gold=True, slit=(s * 0.5,))
            tower_b(s * 0.62, -0.60, 0.215, 0.98, None, rng, n=8, slit=(), stones=())
            banner(s * TAU / 4, h + 0.0, 0.64, 0.14, 0.42, NAVY, (0, 0, 0.06), NAVY_HI)
        # pháo đài giữa
        C, k = (0, 0, -0.14), 0.37
        turn_b(C, square_b(0.07, 1), [(k + 0.03, H - 0.02, WALL_D), (k, 1.1, WALL), (k, T - 0.24, mix(WALL, WALL_HI, 0.5)), None, (k, T - 0.52, GOLD_D), (k + 0.035, T - 0.515, GOLD), (k + 0.03, T - 0.455, GOLD_HI), (k, T - 0.45, GOLD), None,
                                      (k, T - 0.25, WALL_D), (k + 0.09, T - 0.16, WALL), (k + 0.085, T - 0.07, WALL_HI), (k - 0.02, T - 0.06, WALL)])
        for x in (1, -1):
            for z in (1, -1):
                brick((x * (k + 0.035), T - 0.07, C[2] + z * (k + 0.035)), (0.15, 0.15, 0.15), WALL, WALL_HI)
        tile_b(C, even_b(16, 0.18), [(0.42, T - 0.04, 0.31, T + 0.20), (0.335, T + 0.16, 0.19, T + 0.46), (0.215, T + 0.40, 0.03, T + 0.74)], rng, NAVY_D, NAVY, NAVY_HI)
        turn_b(C, round_b(7), [(0.05, T + 0.66, GOLD_D), (0.085, T + 0.73, GOLD_HI), (0.03, T + 0.78, GOLD)])
        flag_b((0, T + 0.74, C[2]), 0.54, NAVY, NAVY_HI, 1, 0.62, 0.03)
        for s in (1, -1):
            door_b(plane_b(s * TAU / 4, k + 0.005, H + 0.34, C), 0.14, 0.28, 0.04, WALL_D, WALL_HI, "glow", 0.06, PANE)
        for x in (-0.17, 0.17):
            door_b(plane_b(0, k + 0.005, H + 0.36, (x, 0, C[2])), 0.12, 0.26, 0.04, WALL_D, WALL_HI, "glow", 0.06, PANE)
        # cổng giữa hai tháp: khiên vàng lớn
        box_b((0, 0, 0.64), (0.74, 0.80, 0.36), WALL, WALL_HI, 0.03)
        turn_b((0, 0, 0.64), square_b(0.06, 1, 0.37, 0.18), [(0.96, 0.78, WALL_D), (1.1, 0.83, WALL), (1.08, 0.89, WALL_HI), (0.0, 0.89, WALL)])
        merlons_b([(x, 0.88, 0.77) for x in (-0.22, 0, 0.22)], (0.15, 0.13, 0.13))
        door_b(P0(0.82), 0.40, 0.50, 0.095, GOLD_D, GOLD_HI, "bars", 0.11)
        shield_b(P0(0.86, 0.76, 0, 0.22), 0.40, NAVY_D, NAVY_HI)
        for j in range(2):
            box_b((0, 0, 0.90 + 0.11 * j), (0.62 - 0.06 * j, 0.10 - 0.05 * j, 0.2), WALL, WALL_HI, 0.018)
        for s in (1, -1):
            banner(0, 0.245 * 0.97, 0.80, 0.10, 0.42, NAVY, (s * 0.60, 0, 0.60), NAVY_HI)
            fire_b((s * 0.36, 0, 1.0), 1.15)
        target_b((0.98, 0, 0.18), 0.16, 1.0)
        rack_b((-0.94, 0, 0.14), -1.1, 3, 0.85)
        dummy_b((0.98, 0, -0.26), 1.2)
    grade_b(n0, 0.0, max(T * 0.8, 0.8), 0.74, 1.1)


def moved_b(n0, at):
    for p in parts[n0:]:
        p["v"] = [v + Vector(at) for v in p["v"]]


# ───────────── CẤP 4: mỗi tháp hai hướng (a = hướng 0, b = hướng 1), PLAN-gameplay mục 2 ─────────────
# Dáng phải nói ngay được hướng; phần tự quay (nòng xoay, vòng sét, gió tuyết, trái tim) xuất thành tệp xoay-* riêng.

TOP4 = dict(cannon=(1.3, 1.45), tesla=(1.7, 1.8), frost=(1.5, 1.55), archer=(1.4, 1.75), alchemy=(1.5, 1.35), barracks=(1.75, 1.5))


def prism_c(P, pts, z, lo, hi, inset=0.72, glow=0.0, rim=None):
    """Tấm dày vát hai mặt từ đa giác lồi trong mặt phẳng P(u, v, ra ngoài): rìu, tia sét, huy hiệu; mép mỏng, giữa phồng"""
    m, n = Faces(), len(pts)
    cu, cv = sum(p[0] for p in pts) / n, sum(p[1] for p in pts) / n
    inner = [(cu + (u - cu) * inset, cv + (v - cv) * inset) for u, v in pts]
    ax = Vector(P(0, 0, 1)) - Vector(P(0, 0, 0))
    mid = Vector(P(cu, cv, 0))
    for s in (1, -1):
        for i in range(n):
            j = (i + 1) % n
            q = [P(*pts[i], 0), P(*pts[j], 0), P(*inner[j], z * s), P(*inner[i], z * s)]
            to = (Vector(q[0]) + Vector(q[1])) / 2 - mid + ax * s * 0.02
            k = 0.5 + 0.5 * to.normalized().dot(Vector((-0.4, 0.8, 0.3)))
            m.q(q, mix(lo, hi, k) if rim is None else rim * (0.75 + 0.45 * k), to)
        m.q([P(*q, z * s) for q in inner], mix(lo, hi, 0.62 if s > 0 else 0.4), ax * s)
    return m.done(glow)


def spiral_c(a0, turns, n, y, r):
    """Đường xoắn quanh trục tháp; y(t), r(t) với t từ 0 tới 1"""
    return [polar(a0 + turns * TAU * i / n, r(i / n), y(i / n)) for i in range(n + 1)]


def lava_wall_c(c, n, rows, lo, hi, edge, rng, hot=(lin("#ff3c00"), lin("#ffb02a")), skip=None):
    """Tường đá đen, dung nham sáng rực trong kẽ"""
    r = [(y, q - 0.022) for y, q in rows]
    lathe_a(c, n * 2, [(y, q, mix(*hot, (i + 0.5) / len(r))) for i, (y, q) in enumerate(r)], 80, glow=1.0)
    stones_a(c, n, rows, tone_a(lo, hi, rows[0][0], rows[-1][0], 0.3), edge, rng, gap=0.026, depth=0.05, skip=skip)


CRIM_D, CRIM, CRIM_HI = lin("#5c0c18"), lin("#b81f22"), lin("#ff6a3a")
BASA_D, BASA, BASA_HI = lin("#1a1424"), lin("#4a3c56"), lin("#a68ba8")
EMB, EMB_HI = lin("#ff5a0a"), lin("#ffe07a")


def wing_c(s, root, wrist, tips, lo, hi, arm):
    """Cánh rồng: tay cánh, các ngón, màng khoét mép; nhìn được cả hai mặt"""
    M = lambda p: Vector((p[0] * s, p[1], p[2]))
    root, wrist, tips = M(root), M(wrist), [M(p) for p in tips]
    edge = []
    for a, b in zip(tips, tips[1:] + [root]):
        edge += [a, a.lerp(b, 0.5).lerp(wrist, 0.26)]
    edge.append(root)
    mid = [wrist.lerp(p, 0.55) for p in edge]
    face = (edge[0] - wrist).cross(edge[4] - wrist).normalized()
    for q in (1, -1):
        o = face * 0.008 * q
        cols = [[lo] * len(edge), [mix(lo, hi, 0.45 + (0.25 if i % 2 else 0)) for i in range(len(edge))], [mix(lo, hi, 1.0 if i % 2 else 0.7) for i in range(len(edge))]]
        sheet_b([[wrist + o] * len(edge), [p + o for p in mid], [p + o for p in edge]], cols, 0.12, False, face * q)
    rod_a([root, root.lerp(wrist, 0.5) + Vector((s * 0.10, 0.02, 0)), wrist], [0.085, 0.065, 0.06], [arm[0], arm[1], arm[1]], 5)
    for p in tips:
        rod_a([wrist, wrist.lerp(p, 0.5) + Vector((0, 0.04, 0)), p], [0.045, 0.032, 0.006], [arm[1], arm[1], arm[0]], 4)
    spike(wrist, wrist + Vector((s * 0.04, 0.24, 0.10)), 0.045, lin("#d8b98a"), SNOW)


def cannon_a():
    """Hoả Long: tháp đá đen kẽ dung nham, rồng đỏ quấn quanh, hai cánh xoè sau lưng; đầu rồng là nòng pháo"""
    rng = random.Random(71)
    T = TOP4["cannon"][0]
    lathe_a(O, 16, [(0, 1.04, BASA_D), (0.10, 1.02, BASA), (0.13, 0.97, BASA_HI), (0.14, 0.8, BASA_D)], 50)
    lava_wall_c(O, 9, [(0.13, 0.90), (0.42, 0.80), (0.70, 0.71), (T - 0.30, 0.66)], BASA_D, lin("#6b566f"), BASA_HI, rng, skip=lambda a, i: abs(a) < 0.2 and i < 2)
    ring_a(O, 16, T - 0.33, 0.10, 0.66, 0.06, GOLD_D, GOLD_HI)
    lathe_a(O, 16, [(T - 0.25, 0.66, BASA_D), (T - 0.12, 0.80, BASA), (T - 0.03, 0.82, BASA_HI), (T, 0.79, BASA_HI), (T, 0.60, BASA)], 50)
    # sàn: đá đen quanh hồ lửa
    lathe_a(O, 12, [(T + 0.004, 0.66, BASA * 0.8), (T + 0.006, 0.50, BASA * 0.6)], 60)
    lathe_a(O, 12, [(T + 0.007, 0.50, EMB), (T + 0.008, 0.002, EMB_HI)], 60, glow=1.0)
    # gai đá đen ngọn cháy quanh vành
    for k in range(9):
        a = (k + 0.5) / 9 * TAU
        h = 0.26 + 0.12 * (0.5 - 0.5 * math.cos(a))
        gem_a(polar(a, 0.76, T - 0.05), polar(a, 0.42, 1), 0.10, h, BASA_D, BASA, lin("#ff9a3a"), rng, 4, 0.0, 0.45, 1.0)
    # thân rồng quấn từ chân lên, gai lưng vàng
    n = 30
    P = spiral_c(0.62, 1.42, n, lambda t: 0.10 + (T - 0.10) * t ** 1.1, lambda t: 1.0 - 0.20 * t)
    fat = [0.03 + 0.135 * min(1, i / n * 2.6) for i in range(n + 1)]
    p = rod_a(P, fat, [CRIM] * (n + 1), 7, smooth=90)
    out = [Vector((q.x, 0, q.z)).normalized() for q in P]
    p["vc"] = []
    for i, v in enumerate(p["v"]):
        d = (v - P[min(i // 7, n)]).normalized()
        p["vc"].append(mix(mix(CRIM_D, lin("#e8382a"), 0.35 + 0.62 * d.y + 0.2 * d.dot(out[min(i // 7, n)])), CRIM_D, 0.3 if (i // 7) % 2 else 0))
    for i in range(5, n, 2):
        u = (Vector((0, 0.75, 0)) + out[i] * 0.62).normalized()
        spike(P[i] + u * fat[i] * 0.7, P[i] + u * (fat[i] + 0.15) + (P[i - 1] - P[i]) * 0.5, 0.065, GOLD, GOLD_HI)
    tuft(R, P[1], P[0] + (P[0] - P[1]) * 0.9, 0.10, 0.04, GOLD, GOLD_HI)
    for s in (1, -1):
        wing_c(s, (0.46, T - 0.10, -0.46), (0.86, T + 1.22, -0.74), [(1.50, T + 1.02, -0.62), (1.56, T + 0.34, -0.74), (1.20, T - 0.16, -0.88), (0.78, T - 0.22, -0.92)], CRIM_D, lin("#ff7a2e"), (CRIM_D * 0.8, CRIM))
        # vuốt bấu vành trước
        for k in range(3):
            a = s * (0.46 + 0.13 * k)
            rod_a([polar(a, 0.70, T + 0.03), polar(a, 0.84, T + 0.05), polar(a, 0.90, T - 0.08), polar(a, 0.86, T - 0.20)], [0.06, 0.062, 0.045, 0.004], [CRIM, CRIM_HI, GOLD, SNOW], 5)
    # cửa hang lửa
    arch(0, 0.87, 0.0, 0.36, 0.50, 0.10, BASA, BASA_HI, "glow", 0.12, col=lin("#ff5a0a"))
    for s in (1, -1):
        gem_a(polar(s * 0.36, 0.98, 0.0), polar(s * 0.6, 0.3, 1), 0.10, 0.42, BASA_D, BASA, lin("#ff9a3a"), rng, 5, 0.0)
        gem_a(polar(s * 2.0, 1.0, 0.0), polar(s * 2.0, 0.35, 1), 0.12, 0.5, BASA_D, BASA, lin("#ff9a3a"), rng, 5, 0.0)


def dragon_head():
    """Đầu Hoả Long ngậm lửa; gốc ở trục xoay. Người canh ngồi trên gáy"""
    k = 1.72
    up = Vector((0, 0.10, 1)).normalized()
    side = Vector((0, up.z, -up.y))
    o = Vector((0, 0.26 * k, -0.16))
    at = lambda z, x=0.0, y=0.0: o + up * z * k + side * y * k + Vector((x * k, 0, 0))
    q = lambda z, x=0.0, y=0.0: tuple(at(z, x, y))
    A, B, C = CRIM_D * 1.2, lin("#c92a24"), lin("#ff8a48")
    cl = Clay()
    cl.limb([q(-0.34, 0, -0.16), q(-0.10, 0, -0.04), q(0.26, 0, 0.02)], [0.19 * k, 0.185 * k, 0.17 * k], A, R, 0.05, c1=B)
    cl.ball(q(0.42, 0, 0.07), (0.225 * k, 0.175 * k, 0.20 * k), B, R, 0.06)
    cl.limb([q(0.50, 0, 0.10), q(0.72, 0, 0.10), q(0.90, 0, 0.11)], [0.15 * k, 0.115 * k, 0.10 * k], B, R, 0.07, c1=C)
    cl.limb([q(0.38, 0, -0.11), q(0.60, 0, -0.22), q(0.80, 0, -0.25)], [0.13 * k, 0.09 * k, 0.07 * k], A * 1.1, R, 0.04, c1=B)
    for s in (1, -1):
        cl.limb([q(0.42, s * 0.16, 0.20), q(0.60, s * 0.14, 0.225), q(0.73, s * 0.07, 0.18)], [0.05 * k, 0.055 * k, 0.025 * k], A, R, 0.025, c1=B)
        cl.ball(q(0.91, s * 0.055, 0.165), 0.048 * k, C, R, 0.03)
        cl.ball(q(0.40, s * 0.20, -0.03), (0.06 * k, 0.09 * k, 0.10 * k), A, R, 0.05)
    cl.mesh(360, 0.026, lambda V, N, col: col * (0.80 + 0.40 * np.clip(N[:, 1:2], -0.6, 1)), 0.35, 0.45)
    # lửa ngậm trong họng
    ball_a(at(0.62, 0, -0.075), 0.115 * k, EMB, lin("#fff6b0"), 7, 5, glow=1.0)
    gem_a(at(0.66, 0, -0.08), up, 0.085 * k, 0.40 * k, EMB, lin("#ffb02a"), lin("#fff2a0"), random.Random(3), 6, 1.0, 0.25)
    for s in (1, -1):
        c, d = at(0.60, s * 0.14, 0.14), Vector((s * 0.70, 0.34, 0.63)).normalized()
        orb(c, 0.060 * k, lin("#ffc400"), lin("#fff6a0"), 6, 4, glow=1.0)
        w = d.cross(Vector((0, 1, 0))).normalized()
        e, c = Faces(), c + d * 0.064 * k
        e.q([c + w * 0.02, c + Vector((0, 0.07, 0)), c - w * 0.02, c - Vector((0, 0.07, 0))], VOID, d)
        e.done()
        bone = [lin("#7a5236"), lin("#d8b98a"), lin("#fff0cc"), lin("#ffffff")]
        rod_a([at(0.36, s * 0.13, 0.19), at(0.18, s * 0.24, 0.32), at(-0.04, s * 0.27, 0.38), at(-0.20, s * 0.19, 0.54)], [0.075 * k, 0.062 * k, 0.04 * k, 0.004], bone, 5)
        rod_a([at(0.36, s * 0.20, 0.04), at(0.22, s * 0.33, 0.05), at(0.10, s * 0.36, 0.14)], [0.05 * k, 0.036 * k, 0.004], bone[:2] + bone[3:], 4)
        # vây má như lửa
        spike(at(0.34, s * 0.17, 0.00), at(0.06, s * 0.45, 0.0), 0.10, CRIM_HI, GOLD_HI)
        spike(at(0.38, s * 0.16, -0.10), at(0.12, s * 0.38, -0.16), 0.08, CRIM_HI, GOLD_HI)
        for z, x, y, l in ((0.92, 0.06, 0.035, -0.13), (0.78, 0.095, 0.02, -0.10), (0.66, 0.11, 0.01, -0.07), (0.80, 0.055, -0.19, 0.10)):
            spike(at(z, s * x, y), at(z + 0.01, s * x, y + l), 0.036, lin("#ffe9b8"), lin("#ffffff"))
    spike(at(0.80, 0, -0.28), at(0.74, 0, -0.42), 0.07, GOLD, GOLD_HI)
    for z, l in ((0.40, 0.20), (0.26, 0.24)):
        spike(at(z, 0, 0.17), at(z - 0.16, 0, 0.19 + l), 0.085, GOLD, GOLD_HI)
    # yên cho người canh
    skin_a([at(z, x, y) for z, y in ((-0.28, 0.10), (-0.17, 0.135), (0.02, 0.18), (0.08, 0.24)) for x in (-0.15, 0, 0.15)], [[i * 3 + j + e for e in (0, 3, 4, 1)] for i in range(3) for j in range(2)], [GOLD_D] * 3 + [lin("#7a2a1a")] * 6 + [GOLD_HI] * 3, 60)


STEEL_D, STEEL, STEEL_HI = lin("#2c4270"), lin("#5f8ac6"), lin("#d3e8ff")


def shell_c(c, r, h, way=(0, 1, 0)):
    """Viên đạn đại bác: vỏ đồng, đầu đỏ"""
    c, w = Vector(c), Vector(way).normalized()
    rod_a([c, c + w * h * 0.06, c + w * h * 0.62, c + w * h * 0.64, c + w * h * 0.84, c + w * h], [r * 1.08, r, r, r * 0.92, r * 0.62, 0.004], [GOLD_D, GOLD, GOLD_HI, RED, RED_HI, lin("#ffc0a0")], 8, smooth=60)


def gear_c(P, r, n=8):
    """Bánh răng đồng"""
    ring = lambda q, z: [P(math.sin(i / (n * 2) * TAU) * r * q * (1.0 if i % 2 else 1.22), math.cos(i / (n * 2) * TAU) * r * q * (1.0 if i % 2 else 1.22), z) for i in range(n * 2)]
    to = Vector(P(0, 0, 1)) - Vector(P(0, 0, 0))
    N = n * 2
    sheet_b([ring(1.0, 0.0), ring(1.0, 0.07), ring(0.62, 0.085), ring(0.56, 0.04), ring(0.26, 0.045), ring(0.22, 0.11), ring(0, 0.12)], [[GOLD_D * 0.8] * N, [GOLD_HI] * N, [GOLD] * N, [GOLD_D * 0.5] * N, [COP] * N, [GOLD_HI] * N, [GOLD_HI] * N], to=to)


def cannon_b():
    """Liên Thanh: lô cốt bọc thép, bốn viên đạn khổng lồ ở góc, bánh răng, băng đạn; nòng xoay ở đầu"""
    rng = random.Random(72)
    T = TOP4["cannon"][1]
    lo, hi, E = lin("#a85c26"), lin("#ffc75c"), lin("#fff0c0")
    t = tone_a(lo, hi, 0, 0.9, 0.4)
    lathe_a(O, 16, [(0, 0.98, lo * 0.7), (0.10, 0.96, E * 0.85), (0.12, 0.88, lo * 0.6)], 50)
    stones_a(O, 8, [(0.11, 0.86), (0.36, 0.83), (0.60, 0.80)], t, lin("#ffe09a"), rng, skip=lambda a, i: abs(a) < 0.12)
    lathe_a(O, 12, [(0.12, 0.80, lo * 0.6), (0.62, 0.76, lo * 0.8)], 60)
    # giáp thép tám tấm, đinh vàng
    sk = lambda prof, cols: skirt(O, 8, prof, cols)
    sk([(0.58, 0.78), (0.62, 0.86), (0.70, 0.865)], [GOLD_D, GOLD_HI])
    sk([(0.70, 0.83), (T - 0.36, 0.72), (T - 0.34, 0.60)], [STEEL, STEEL_D])
    for k in range(8):
        a = k / 8 * TAU
        P = plane_b(a, 0.80, 0.72, tilt=0.22)
        w = 0.27
        m = Faces()
        m.q([P(-w, 0.02, 0.05), P(w, 0.02, 0.05), P(w * 0.86, 0.33, 0.05), P(-w * 0.86, 0.33, 0.05)], mix(STEEL, STEEL_HI, 0.15 + 0.2 * (k % 2)), P(0, 0, 1) - P(0, 0, 0))
        m.q([P(-w, 0.02, 0.05), P(w, 0.02, 0.05), P(w * 0.86, 0.33, 0.05), P(-w * 0.86, 0.33, 0.05)][:2] + [P(w * 1.04, -0.02, 0.0), P(-w * 1.04, -0.02, 0.0)], STEEL_D, (0, -1, 0))
        m.q([P(-w * 0.86, 0.33, 0.05), P(w * 0.86, 0.33, 0.05), P(w * 0.86, 0.36, 0.0), P(-w * 0.86, 0.36, 0.0)], STEEL_HI, (0, 1, 0))
        m.done()
        if k % 2 == 0:
            m = Faces()
            for x in (-1, 1):
                c, e = (x * w * 0.74, 0.09), 0.035
                m.q([P(c[0] - e, c[1], 0.056), P(c[0], c[1] - e, 0.056), P(c[0] + e, c[1], 0.056), P(c[0], c[1] + e, 0.056)], GOLD_HI, P(0, 0, 1) - P(0, 0, 0))
            m.done()
    sk([(T - 0.36, 0.66), (T - 0.20, 0.82), (T - 0.04, 0.83), (T, 0.80), (T, 0.60)], [STEEL_D * 1.2, STEEL, STEEL_HI, STEEL])
    sk([(T - 0.19, 0.825), (T - 0.17, 0.865), (T - 0.10, 0.865), (T - 0.08, 0.83)], [GOLD_D, GOLD, GOLD_HI])
    disc(O, 8, 0.66, T + 0.005, STEEL * 0.8)
    disc(O, 8, 0.50, T + 0.010, STEEL_HI * 0.75)
    for k in range(8):
        a = (k + 0.5) / 8 * TAU
        cob_a(polar(a, 0.80, T - 0.02), (0.34, 0.19, 0.15), STEEL_D, STEEL, STEEL_HI, a, 0.04, 0.9, 0.1)
        if k % 2 == 0:
            cob_a(polar(a, 0.81, T + 0.165), (0.2, 0.05, 0.12), RED, RED_HI, RED_HI, a, 0.02, 0.9, 0.1)
    for x in (1, -1):
        for z in (1, -1):
            a = math.atan2(x, z * 0.92)
            q = polar(a, 1.0)
            lathe_a(q, 8, [(0, 0.22, lo * 0.7), (0.12, 0.21, E * 0.8), (0.14, 0.12, lo)], 50)
            shell_c(q + Vector((0, 0.10, 0)), 0.155, 1.06)
            rod_a([q + Vector((0, y, 0)) for y in (0.40, 0.42, 0.48, 0.50)], [0.15, 0.185, 0.185, 0.15], [IRON, IRON_HI, IRON_HI, IRON], 8, smooth=60)
    for s in (1, -1):
        gear_c(plane_b(s * TAU / 4, 0.86, 0.46), 0.27)
        # băng đạn vắt từ sàn xuống thùng
        pts = [polar(s * 0.52, r, y) for r, y in ((0.86, T + 0.03), (0.955, T - 0.14), (0.94, T - 0.33), (0.94, T - 0.52), (0.98, T - 0.71), (1.02, T - 0.90))]
        for i, q in enumerate(pts):
            d = polar(s * 0.52 + TAU / 4, 1)
            rod_a([q - d * 0.11, q + d * 0.05, q + d * 0.11], [0.062, 0.062, 0.008], [GOLD_D, GOLD_HI, RED_HI], 4, smooth=60)
        box_b(polar(s * 0.52, 1.02), (0.30, 0.30, 0.24), lin("#7c2018"), RED_HI, 0.03, (0, s * 0.52, 0))
    arch(0, 0.88, 0.0, 0.34, 0.46, 0.09, lin("#c98a45"), E, "bars", 0.09)
    shield(0, 0.90, T - 0.14, 0.30, RED, hi=RED_HI)


GAT = (1.3, 0.22)  # cỡ, độ ngẩng của nòng xoay


def gatling(spin=False):
    """Liên Thanh: giá thép, hộp khoá nòng, trống đạn (spin: sáu nòng xoay, gốc ở trục nòng, hướng +z)"""
    k, tilt = GAT
    if spin:
        n = 6
        rod_a([(0, 0, z * k) for z in (-0.06, 0.0, 0.78)], [0.05 * k] * 3, [IRON, IRON_HI, GOLD_HI], 5)
        for i in range(n):
            a = i / n * TAU
            c = Vector((math.cos(a), math.sin(a), 0)) * 0.155 * k
            rod_a([c + Vector((0, 0, z * k)) for z in (-0.04, 0.70, 0.715, 0.83, 0.85)], [0.068 * k, 0.062 * k, 0.085 * k, 0.085 * k, 0.07 * k], [STEEL_D, STEEL, GOLD, GOLD_HI, GOLD_HI], 7, smooth=50)
            bore_a(c + Vector((0, 0, 0.855 * k)), (0, 0, 1), 0.05 * k, 6)
        for z in (0.10, 0.50):
            rod_a([(0, 0, (z + e) * k) for e in (0, 0.015, 0.075, 0.09)], [0.19 * k, 0.25 * k, 0.25 * k, 0.19 * k], [GOLD_D, GOLD, GOLD_HI, GOLD], 12, smooth=60)
        return
    up = Vector((0, tilt, 1)).normalized()
    side = Vector((0, up.z, -up.y))
    o = Vector((0, 0.36 * k, -0.12))
    at = lambda z, x=0.0, y=0.0: o + up * z * k + side * y * k + Vector((x * k, 0, 0))
    lathe_a(O, 10, [(0, 0.34 * k, STEEL_D), (0.06, 0.33 * k, STEEL_HI), (0.08, 0.2 * k, STEEL), (0.16 * k, 0.16 * k, STEEL_D)], 50)
    for s in (1, -1):
        S = [(-0.30, 0.04), (0.16, 0.04), (0.10, 0.36), (-0.16, 0.42)]
        P = lambda u, v, w, s=s: Vector((s * (0.28 + w) * k, v * k, u * k - 0.05))
        prism_c(P, S, 0.045, STEEL_D, STEEL_HI, 0.8)
        rod_a([at(0, s * x) for x in (0.24, 0.35, 0.37)], [0.09 * k, 0.09 * k, 0.03 * k], [GOLD_D, GOLD_HI, GOLD_HI], 7, smooth=60)
    # hộp khoá nòng đỏ viền vàng
    p = rod_a([at(z) for z in (-0.44, -0.40, -0.12, -0.10, -0.03, -0.01)], [0.14 * k, 0.21 * k, 0.235 * k, 0.27 * k, 0.27 * k, 0.2 * k], [IRON, RED * 0.8, RED_HI, GOLD, GOLD_HI, GOLD_D], 12, smooth=50)
    ball_a(at(-0.47), 0.09 * k, GOLD_D, GOLD_HI, 6, 4)
    # trống đạn hai bên lưng
    for s in (1, -1):
        c = at(-0.24, s * 0.20, 0.23)
        rod_a([c + Vector((0, 0, z * k)) for z in (-0.13, -0.11, 0.09, 0.11)], [0.10 * k, 0.135 * k, 0.135 * k, 0.10 * k], [GOLD_D, STEEL, STEEL_HI, GOLD_HI], 9, smooth=50)
        bore_a(c + Vector((0, 0, 0.112 * k)), (0, 0, 1), 0.05 * k, 7)
    spike(at(-0.06, 0, 0.27), at(-0.12, 0, 0.45), 0.05, GOLD, GOLD_HI)


# ── Sét: Bão Sấm (vòng dây khổng lồ, sáu cột phóng), Thiên Lôi (một trụ nhọn trong mây sét) ──


def donut_c(y, r, w, n=18, sides=7, lo=lin("#8e2f0c"), hi=lin("#ffb25e"), c=O, glow=0.0, wrap=3):
    """Vòng đồng to như bánh phao, quấn dây: đốt sáng đốt tối"""
    rows, cols = [], []
    for j in range(sides + 1):
        b = j / sides * TAU + 2.4
        rows.append([Vector(c) + polar(i / n * TAU, r + math.cos(b) * w, y + math.sin(b) * w) for i in range(n)])
        cols.append([mix(lo, hi, 0.42 + 0.5 * math.sin(b) + 0.1 * math.cos(b)) * (0.5 if wrap and i % wrap == 0 else 1.1) for i in range(n)])
    return sheet_b(rows, cols, glow, to=None)


def tesla_a():
    """Bão Sấm: hai vòng cuộn dây khổng lồ, sáu cột phóng nối hồ quang; vòng sấm xoay trên đầu (xoay-tesla-4a)"""
    rng = random.Random(81)
    T = TOP4["tesla"][0]
    lo, hi, E = lin("#2c1a66"), lin("#9a7cf0"), lin("#e2d2ff")
    t = tone_a(lo, hi, 0, T)
    lathe_a(O, 18, [(0, 1.10, lo * 0.6), (0.10, 1.08, E * 0.7), (0.12, 0.98, lo * 0.6)], 50)
    stones_a(O, 8, [(0.11, 0.96), (0.30, 0.92)], tone_a(lo, hi, 0, 0.6), E, rng, TAU / 32)
    lathe_a(O, 16, [(0.28, 0.90, lo * 0.5), (0.34, 0.95, t(0.8)), (0.39, 0.93, E), (0.40, 0.60, lo)], 50)
    lathe_a(O, 14, [(0.38, 0.66, lo * 0.5), (T - 0.3, 0.50, lo)], 60)
    donut_c(0.58, 0.72, 0.18, 24, 8)
    donut_c(1.02, 0.61, 0.16, 24, 8)
    # vòng sét tím kẹp giữa các cuộn dây
    for y, q in ((0.80, 0.70), (1.22, 0.60)):
        lathe_a(O, 16, [(y - 0.05, q - 0.06, lin("#7a1fe0")), (y - 0.02, q + 0.05, lin("#d98aff")), (y + 0.03, q + 0.05, lin("#fbeaff")), (y + 0.06, q - 0.06, lin("#b04cff"))], 60, glow=1.0)
    lathe_a(O, 16, [(T - 0.46, 0.50, lo * 0.5), (T - 0.17, 0.76, t(T * 0.6)), (T - 0.05, 0.78, t(T * 0.9)), (T, 0.76, E), (T, 0.60, hi * 0.8)], 50)
    ring_a(O, 16, T - 0.17, 0.08, 0.755, 0.05, GOLD_D, GOLD_HI)
    lathe_a(O, 16, [(T + 0.002, 0.64, lin("#3a2482")), (T + 0.005, 0.002, lin("#a070ff"))], 60)
    lathe_a(O, 16, [(T + 0.012, 0.54, lin("#b04cff")), (T + 0.012, 0.45, lin("#f3d4ff"))], 0, glow=0.9)
    arch(0, 0.98, 0.0, 0.32, 0.42, 0.085, lin("#7a5fc4"), E, depth=0.12)
    # sáu cột phóng: trụ đá, ống đồng, quả cầu sét
    tips = []
    for k in range(6):
        a = (k + 0.5) / 6 * TAU
        q = polar(a, 1.0)
        lathe_a(q, 7, [(0, 0.19, lo * 0.6), (0.14, 0.17, E * 0.75), (0.16, 0.11, lo)], 50)
        h = T + 0.06
        top = polar(a, 1.04)
        rod_a([q + Vector((0, 0.12, 0)), q + Vector((0, h * 0.5, 0)), top + Vector((0, h, 0))], [0.085, 0.07, 0.055], [COPR * 0.7, COPR, COPR_HI], 6)
        for y in (0.42, 0.80, 1.18):
            w = 0.155 - 0.02 * y
            lathe_a(q.lerp(top, y / h), 7, [(y - 0.01, w * 0.5, GOLD_D), (y + 0.05, w, GOLD), (y + 0.11, w * 0.5, GOLD_HI)], 120)
        tips.append(top + Vector((0, h + 0.13, 0)))
        ball_a(tips[-1], 0.155, lin("#a23cff"), lin("#ffffff"), 7, 5, glow=1.0)
    for i in (0, 1, 2, 3, 4):
        bolt_a(tips[i], tips[i + 1], 0.032, 0.10, rng, 5)
    bolt_a(tips[2] * 1.0, polar(2.5 / 6 * TAU, 0.80, 1.06), 0.03, 0.06, rng, 4)
    bolt_a(tips[5], polar(5.5 / 6 * TAU, 0.80, 1.06), 0.03, 0.06, rng, 4)
    bolt_a(tips[0], polar(0.5 / 6 * TAU, 0.80, 1.06), 0.03, 0.06, rng, 4)


def storm_ring():
    """Vòng sấm bay trên đầu Pháp Sư: vòng đồng sáu mấu, lõi sét ở giữa (gốc ở tâm vòng)"""
    rng = random.Random(82)
    donut_c(0, 0.56, 0.09, 18, 6, wrap=3)
    for k in range(6):
        a = k / 6 * TAU
        rod_a([polar(a, 0.64), polar(a, 0.76, 0.05), polar(a, 0.80, 0.20)], [0.055, 0.05, 0.02], [GOLD_D, GOLD, GOLD_HI], 5)
        ball_a(polar(a, 0.80, 0.25), 0.075, lin("#a23cff"), SNOW, 5, 4, glow=1.0)
    p = orb((0, 0.04, 0), 0.25, lin("#a03cff"), lin("#ffffff"), 7, 5, 1.0)
    p["smooth"] = 0
    for k in range(3):
        a = k / 3 * TAU + 0.3
        bolt_a(polar(a, 0.18, 0.06), polar(a, 0.58, 0.02), 0.032, 0.07, rng, 4)


YEL_D, YEL, YEL_HI = lin("#f09a00"), lin("#ffd21f"), lin("#fffbd0")
BOLT = [[(-0.02, 1.0), (0.42, 1.0), (0.17, 0.30), (-0.30, 0.10)], [(-0.30, 0.10), (0.17, 0.30), (0.40, 0.34), (-0.02, -0.16)], [(0.10, 0.28), (0.40, 0.34), (-0.16, -1.0), (-0.04, -0.14)]]


def zap_c(P, s, z, glow=1.0, lo=YEL_D, hi=YEL_HI):
    """Tia sét to bản kiểu biểu tượng"""
    for poly in BOLT:
        prism_c(P, [(u * s, v * s) for u, v in poly], z, lo, hi, 0.6, glow)


def tesla_b():
    """Thiên Lôi: trụ chàm nhọn vút có tia sét vàng nổi trên thân, kim thu lôi vàng cao nhất trận; mây sét xoay quanh ngọn (xoay-tesla-4b)"""
    rng = random.Random(83)
    T = TOP4["tesla"][1]
    lo, hi, E = lin("#141a4e"), lin("#5a6ce0"), lin("#cfd8ff")
    t = tone_a(lo, hi, 0, T)
    lathe_a(O, 16, [(0, 1.02, lo * 0.7), (0.11, 1.0, E * 0.75), (0.13, 0.9, lo * 0.6)], 50)
    stones_a(O, 7, [(0.12, 0.88), (0.36, 0.78)], tone_a(lo, hi, 0, 0.7), E, rng, TAU / 28)
    lathe_a(O, 16, [(0.34, 0.76, lo * 0.5), (0.41, 0.82, t(0.9)), (0.46, 0.79, E), (0.46, 0.5, lo)], 50)
    # thân tám cạnh thắt lại
    lathe_a(O, 8, [(0.44, 0.66, lo), (0.95, 0.50, t(0.9)), (T - 0.36, 0.46, t(1.3)), (T - 0.34, 0.40, lo * 0.5)], 20, TAU / 16)
    ring_a(O, 16, 0.98, 0.09, 0.47, 0.07, GOLD_D, GOLD_HI)
    lathe_a(O, 16, [(T - 0.36, 0.44, lo * 0.6), (T - 0.15, 0.70, t(T * 0.7)), (T - 0.04, 0.72, t(T)), (T, 0.70, E), (T, 0.52, hi * 0.8)], 50)
    ring_a(O, 16, T - 0.17, 0.09, 0.69, 0.055, GOLD_D, GOLD_HI)
    lathe_a(O, 16, [(T + 0.002, 0.58, lin("#1a2270")), (T + 0.005, 0.002, lin("#6a7cff"))], 60)
    # tám ngạnh vàng chĩa lên quanh sàn
    for k in range(8):
        a = (k + 0.5) / 8 * TAU
        rod_a([polar(a, 0.66, T - 0.06), polar(a, 0.80, T + 0.06), polar(a, 0.80, T + 0.34)], [0.07, 0.06, 0.004], [GOLD_D, GOLD, GOLD_HI], 4)
    # bốn trụ chống nhọn có tia sét nổi
    for k in range(4):
        a = (k + 0.5) / 4 * TAU
        rod_a([polar(a, 1.02, 0), polar(a, 0.98, 0.36), polar(a, 0.80, 0.82), polar(a, 0.60, 1.18)], [0.17, 0.145, 0.10, 0.05], [lo * 0.8, t(0.7), t(1.2), E], 5, up=(0, 0, 1))
        ring_a(polar(a, 0.98), 7, 0.30, 0.08, 0.13, 0.05, GOLD_D, GOLD_HI)
        gem_a(polar(a, 1.02, 0.36), polar(a, 0.25, 1), 0.085, 0.42, YEL_D, YEL, YEL_HI, rng, 5, 0.9, 0.4)
    for a, s, y, r in ((0, 0.36, 0.86, 0.60), (TAU / 4, 0.30, 0.82, 0.58), (-TAU / 4, 0.30, 0.82, 0.58)):
        zap_c(plane_b(a, r, y, tilt=0.16), s, 0.06)
    arch(0, 0.90, 0.0, 0.30, 0.40, 0.085, lin("#4a58b8"), E, depth=0.12)
    # kim thu lôi giữa sàn: Pháp Sư đứng trước nó
    rod_a([(0, T, 0), (0, T + 0.25, 0), (0, T + 1.0, 0), (0, T + 1.05, 0), (0, T + 1.30, 0), (0, T + 2.30, 0)], [0.22, 0.14, 0.10, 0.18, 0.10, 0.004], [lo, GOLD_D, GOLD, GOLD_HI, GOLD_HI, YEL_HI], 8)
    for y in (0.42, 0.70):
        donut_c(T + y, 0.13, 0.05, 10, 5, GOLD_D, GOLD_HI, wrap=0)


def storm_cloud():
    """Mây sét cuộn quanh ngọn Thiên Lôi (gốc ở tâm mây)"""
    rng = random.Random(84)
    lo, hi = lin("#1d2050"), lin("#aab6f2")
    for k in range(7):
        a = k / 7 * TAU
        r = 0.26 + 0.05 * (k % 3)
        p = lump(R, polar(a, 0.48 + 0.05 * (k % 2), 0.06 * (k % 2)), (r, r * 0.78, r), lo, hi, k, 8, 5, 0.1)
        soften(p, lambda q, n, c: mix(lo, hi, 0.36 + 0.66 * n.y))
    for k in range(3):
        a = k / 3 * TAU + 0.4
        zap_c(plane_b(a, 0.56, -0.42), 0.36, 0.06)


# ── Băng: Bão Tuyết (tinh thể toả tia giữa vòi tuyết xoáy), Tim Băng (trái tim pha lê trên đài hoa băng) ──


def frost_base_c(rng, out, rows, T, top, lo, hi, snow_hi=lin("#ffffff")):
    n, t = 16, tone_a(lo, hi, 0, T)
    w = [rng.uniform(-0.06, 0.05) for _ in range(14)]
    lathe_a(O, 14, [(0, out, lin("#8fc0ee")), (0.07, out - 0.03, lin("#e8f5ff")), (0.13, out - 0.16, snow_hi), (0.15, 0.5, snow_hi)], 180, wob=lambda k, y: (0, w[k] if y < 0.1 else 0))
    lathe_a(O, n, [(y, r, t(y + 0.3)) for y, r in rows], 70)
    lathe_a(O, n, [(T - 0.30, rows[-1][1] - 0.02, lo * 0.8), (T - 0.15, top - 0.02, t(T * 0.6)), (T - 0.05, top - 0.01, hi)], 60)
    drip_a(O, 24, top - 0.01, T - 0.08, 0.10, 0.27, 0.17, rng)
    lathe_a(O, 16, [(T, top - 0.16, lin("#5fb4ea")), (T + 0.004, 0.30, lin("#a8dcf8"))], 60, close=True)
    door = rows[0][1]
    arch(0, door, 0.04, 0.32, 0.48, 0.09, lin("#7fc4f0"), SNOW, "glow", 0.13, col=lin("#1a8be0"))
    heap_a((0, 0.54, door + 0.06), 0.27, 0.10, 0.14, 3)


def frost_a():
    """Bão Tuyết: ụ tuyết tròn, tinh thể toả tia ba tầng như bông tuyết nổ; gió tuyết xoáy quanh tháp (xoay-frost-4a)"""
    rng = random.Random(91)
    T = TOP4["frost"][0]
    lo, hi = lin("#2277d8"), lin("#b4e6ff")
    frost_base_c(rng, 1.10, [(0.08, 0.84), (0.40, 0.76), (0.80, 0.60), (T - 0.28, 0.56)], T, 0.74, lo, hi)
    ice = (lin("#0a5fd0"), lin("#4fc4fa"), lin("#ffffff"))
    drip_a(O, 21, 0.70, 0.52, 0.10, 0.18, 0.2, rng)
    for tier, (y, r, n, h, rr, lean) in enumerate(((0.04, 0.78, 9, 0.74, 0.17, 0.95), (0.60, 0.58, 7, 0.66, 0.15, 1.1), (T - 0.12, 0.64, 9, 0.70, 0.13, 0.80))):
        for k in range(n):
            a = (k + (0.5 if tier != 1 else 0.0)) / n * TAU
            if tier == 0 and min(a, TAU - a) < 0.5:
                continue
            if tier == 1 and min(a, TAU - a) < 0.2:
                continue
            back = 0.5 - 0.5 * math.cos(a)
            gem_a(polar(a, r, y), polar(a, lean, 1 - 0.25 * (tier == 0)), rr, h * (0.82 + 0.4 * back) * (1.0 if k % 2 else 0.8), *ice, rng, 5, 0.18)
    for k in range(10):
        heap_a(polar(k / 10 * TAU, 0.70, T), 0.13, 0.10, 0.10, k, 5, k / 10 * TAU)
    m = Faces()
    for k in range(6):
        a = k / 6 * TAU
        s = polar(a + TAU / 4, 0.03)
        m.q([polar(a, 0.05, T + 0.014) + s, polar(a, 0.49, T + 0.014) + s * 0.6, polar(a, 0.49, T + 0.014) - s * 0.6, polar(a, 0.05, T + 0.014) - s], SNOW, (0, 1, 0))
    m.done(0.7)


def flake_c(P, r, z, lo, hi, glow=0.5):
    """Bông tuyết sáu nhánh, mỗi nhánh hai cặp gai"""
    for k in range(6):
        a = k / 6 * TAU
        M = lambda u, v, w, a=a: P(math.cos(a) * u - math.sin(a) * v, math.sin(a) * u + math.cos(a) * v, w)
        prism_c(M, [(0.0, -0.035 * r / 0.4), (r * 0.94, -0.03 * r / 0.4), (r * 1.06, 0), (r * 0.94, 0.03 * r / 0.4), (0.0, 0.035 * r / 0.4)], z, lo, hi, 0.5, glow)
        for s in (1, -1):
            prism_c(M, [(r * 0.50, 0), (r * 0.78, s * r * 0.30), (r * 0.86, s * r * 0.26), (r * 0.64, 0)], z * 0.8, lo, hi, 0.5, glow)


def blizzard():
    """Gió tuyết: ba dải xoắn bốc lên toả rộng dần, cục tuyết cuốn theo, bông tuyết lớn trên cùng (gốc ở chân tháp)"""
    rng = random.Random(92)
    T = TOP4["frost"][0]
    for j in range(3):
        n = 15
        a0 = j / 3 * TAU
        top, low, ct, cl = [], [], [], []
        for i in range(n + 1):
            t = i / n
            a = a0 + t * TAU * 0.62
            r = 1.12 + 0.16 * t
            y = 0.30 + 1.05 * t + 0.05 * math.sin(t * 9 + j)
            w = 0.19 * math.sin(math.pi * min(1, t * 1.05 + 0.02)) ** 0.7
            top.append(polar(a, r + 0.05, y + w))
            low.append(polar(a, r - 0.03, y - w))
            ct.append(mix(lin("#8fdcff"), SNOW, 0.6 + 0.4 * t))
            cl.append(mix(lin("#2a9bf0"), lin("#c9f1ff"), t))
        mid = [a.lerp(b, 0.5) + Vector((a.x, 0, a.z)).normalized() * 0.05 for a, b in zip(top, low)]
        cm = [mix(a, b, 0.5) * 1.05 for a, b in zip(ct, cl)]
        for s in (1, -1):
            e = [Vector((q.x, 0, q.z)).normalized() * 0.006 * s for q in mid]
            sheet_b([[q + o for q, o in zip(r, e)] for r in (top, mid, low)], [ct, cm, cl], 0.35, False, polar(a0 + TAU * 0.31, s))
        for i in (4, 9, 14):
            r = rng.uniform(0.06, 0.10)
            ball_a(mid[i] + Vector((0, rng.uniform(-0.2, 0.22), 0)), r, lin("#a8dcff"), SNOW, 6, 4, glow=0.3)
    flake_c(lambda u, v, w: Vector((u, T + 1.62 + v, w)), 0.54, 0.075, lin("#38b4ff"), lin("#ffffff"), 0.6)


HEART = [(math.sin(a) ** 3 * 16 / 17, (13 * math.cos(a) - 5 * math.cos(2 * a) - 2 * math.cos(3 * a) - math.cos(4 * a) + 2.5) / 17) for a in (i / 14 * TAU for i in range(14))]


def heart_c():
    """Trái tim pha lê băng (gốc ở tâm): mặt cắt phẳng, lõi hồng, viền băng trắng"""
    s = 0.68
    P = lambda k, z, dy=0.0: [Vector((u * s * k, (v * s - dy) * k + dy, z)) for u, v in HEART]
    for q in (1, -1):
        rows = [P(1.0, 0), P(0.80, 0.17 * q, 0.04), P(0.45, 0.26 * q, 0.06)]
        pal = [(lin("#1f8df0"), lin("#c9f4ff")), (lin("#a03cf0"), lin("#b8d0ff")), (lin("#ff4fb0"), lin("#ffd0f0"))]
        m = Faces()
        N = len(HEART)
        sun = Vector((-0.45, 0.65, 0.6 * q))
        for j in range(2):
            for i in range(N):
                i2 = (i + 1) % N
                pts = [rows[j][i], rows[j][i2], rows[j + 1][i2], rows[j + 1][i]]
                to = sum(pts, Vector()) / 4 - Vector((0, 0.04, 0))
                k = 0.45 + 0.5 * to.normalized().dot(sun) + (0.16 if (i + j) % 2 else -0.06)
                for tri in ((0, 1, 2), (0, 2, 3)):
                    m.q([pts[x] for x in tri], mix(*pal[j], k + (0.12 if tri[1] == 2 else 0)), to + Vector((0, 0, 0.1 * q)))
        c = Vector((0, 0.05, 0.31 * q))
        for i in range(N):
            m.q([rows[2][i], rows[2][(i + 1) % N], c], mix(*pal[2], 0.35 + (0.4 if i % 2 else 0) + 0.3 * rows[2][i].y), (0, 0, q))
        m.done(0.55)
    # vành băng ôm ngoài
    for i in range(len(HEART)):
        a, b = Vector((HEART[i][0] * s, HEART[i][1] * s, 0)), Vector((HEART[(i + 1) % 14][0] * s, HEART[(i + 1) % 14][1] * s, 0))
        rod_a([a, b], [0.045, 0.045], [lin("#8fd8ff"), lin("#ffffff")], 4, up=(0, 0, 1), glow=0.2)


def frost_b():
    """Tim Băng: đài hoa băng, cánh pha lê tím xanh ôm lên quanh sàn, gai lớn sau lưng; trái tim bay phía trên (xoay-frost-4b)"""
    rng = random.Random(93)
    T = TOP4["frost"][1]
    lo, hi = lin("#5a6be8"), lin("#d6e6ff")
    frost_base_c(rng, 1.04, [(0.08, 0.82), (0.34, 0.72), (0.70, 0.54), (T - 0.30, 0.50)], T, 0.72, lo, hi)
    drip_a(O, 21, 0.74, 0.36, 0.10, 0.16, 0.2, rng)
    W = [(0.34, 0.72), (0.70, 0.54), (T - 0.30, 0.50)]
    for a, y in ((0.75, 0.52), (-0.80, 0.60), (1.7, 0.62), (-1.8, 0.52), (2.7, 0.56), (0.35, 0.88), (-0.45, 0.94), (2.2, 0.92), (-2.4, 0.90)):
        chip_a(a, y, 0.27, 0.17, W, lo, lin("#9db4ff"), hi)
    # tim hồng sáng trên cửa
    P, m = plane_b(0, 0.60, 0.80, tilt=0.18), Faces()
    H = [P(u * 0.17, v * 0.17, 0.05) for u, v in HEART]
    for i in range(len(H)):
        m.q([H[i], H[(i + 1) % len(H)], P(0, 0.01, 0.11)], lin("#ff6cc4") if i % 2 else lin("#ffb0e2"), P(0, 0, 1) - P(0, 0, 0))
    m.done(0.9)
    blue, pink = (lin("#2a5ce8"), lin("#7fd0ff"), lin("#ffffff")), (lin("#a03cf0"), lin("#f07ae8"), lin("#ffe6fb"))

    def petal(a, r, y, L, w, col, curl=0.30):
        """Cánh băng cong: dày, gân giữa sáng"""
        path = [(0, 0), (0.30, 0.32), (0.36, 0.70), (0.36 - curl, 1.0)]
        wd = (0.45, 1.0, 0.78, 0.02)
        t = polar(a + TAU / 4, 1)
        for q in (1, -1):
            rows, cols = [], []
            for (o, h), k in zip(path, wd):
                c = polar(a, r + o * L * 0.8 + (0.035 if q > 0 else -0.035) * (k > 0.1), y + h * L)
                ridge = polar(a, 0.05 * k * q)
                rows.append([c - t * w * k, c + ridge, c + t * w * k])
                cols.append([mix(col[0], col[1], h), mix(col[1], col[2], 0.35 + 0.65 * h), mix(col[0], col[1], h * 0.8)])
            sheet_b(rows, cols, 0.2, False, polar(a, q))

    for k in range(8):
        a = (k + 0.5) / 8 * TAU
        back = 0.5 - 0.5 * math.cos(a)
        petal(a, 0.60, T - 0.22, 0.62 + 0.42 * back, 0.22, pink if k % 2 else blue)
    for k in range(7):
        a = (k + 1) / 8 * TAU
        petal(a, 0.72, 0.10, 0.72, 0.24, blue if k % 2 else pink, 0.10)
    for s in (1, -1):
        gem_a(polar(s * 2.62, 0.64, T - 0.3), polar(s * 2.62, 0.34, 1), 0.17, 1.15, *blue, rng, 6, 0.16)
        gem_a(polar(s * 0.52, 0.88, 0.02), polar(s * 0.6, 0.35, 1), 0.11, 0.48, *pink, rng, 5, 0.3)
        gem_a(polar(s * 0.75, 0.94, 0.02), polar(s * 1.0, 0.8, 1), 0.08, 0.32, *blue, rng, 5, 0.3)
    gem_a(polar(math.pi, 0.66, T - 0.3), polar(math.pi, 0.26, 1), 0.20, 1.30, *pink, rng, 6, 0.2)
    # vòng tim hồng sáng trên sàn
    lathe_a(O, 16, [(T + 0.012, 0.50, lin("#ff5cc0")), (T + 0.012, 0.42, lin("#ffd6f2"))], 0, glow=0.9)


# ── Nỏ: Nỏ Công Thành (pháo đài đá, nỏ khổng lồ), Mưa Tên (cây lá vàng, ba cánh nỏ xoè quạt) ──

MOSS_D, MOSS, MOSS_HI = lin("#57606e"), lin("#9aa6ae"), lin("#e6ece4")


def archer_a():
    """Nỏ Công Thành: đồn đá vuông ốp gỗ bọc sắt, bốn trụ góc nhọn, giá tên khổng lồ hai bên"""
    rng = random.Random(101)
    T, n0 = TOP4["archer"][0], len(parts)
    h = 0.74
    turn_b(O, square_b(0.22, 1), [(h + 0.16, 0.0, MOSS_D), (h + 0.14, 0.10, MOSS), (h + 0.07, 0.15, MOSS_HI), None, (h + 0.06, 0.13, MOSS_D), (h - 0.06, 0.62, MOSS), None, (h - 0.06, 0.60, GOLD_D), (h + 0.0, 0.62, GOLD), (h - 0.01, 0.69, GOLD_HI), (h - 0.2, 0.70, GOLD_D)])
    for s, u, y, w in ((0, -0.5, 0.18, 0.28), (0, 0.5, 0.36, 0.28), (1, -0.4, 0.18, 0.3), (1, 0.1, 0.38, 0.3), (1, 0.5, 0.18, 0.26), (3, -0.5, 0.36, 0.28), (3, 0.0, 0.18, 0.3), (3, 0.45, 0.38, 0.28), (2, -0.3, 0.2, 0.3), (2, 0.35, 0.38, 0.3)):
        a = s * TAU / 4
        brick(polar(a, h - 0.03 - y * 0.12, y) + polar(a + TAU / 4, u), (w, 0.15, 0.12), mix(MOSS_D, MOSS_HI, rng.uniform(0.35, 0.65)), MOSS_HI, a, 0.035)
    # thân gỗ ốp dọc, đai sắt
    for s in range(4):
        a = s * TAU / 4
        for k in range(5):
            u = (k - 2) * 0.26
            w = rng.uniform(0.85, 1.1)
            tube_b([polar(a, 0.60, 0.62) + polar(a + TAU / 4, u), polar(a, 0.64, T - 0.06) + polar(a + TAU / 4, u * 1.06)], 0.135, 5, OAK_D * w, OAK_HI * w, caps=(False, False))
    for y in (0.80, T - 0.22):
        turn_b(O, square_b(0.12, 1), [(0.72, y, IRON), (0.79, y + 0.015, IRON_HI), (0.79, y + 0.085, IRON_HI * 1.15), (0.72, y + 0.10, IRON)])
    # bốn trụ góc bọc vàng, đầu nhọn
    for x in (1, -1):
        for z in (1, -1):
            q = (x * 0.76, 0, z * 0.76)
            turn_b(q, round_b(7), [(0.23, 0, MOSS_D), (0.21, 0.14, MOSS_HI), None, (0.15, 0.12, OAK_D), (0.14, T + 0.12, OAK_HI), None, (0.15, 0.62, GOLD_D), (0.19, 0.64, GOLD_HI), (0.18, 0.74, GOLD), None, (0.15, T - 0.02, GOLD_D), (0.20, T, GOLD_HI), (0.18, T + 0.12, GOLD), (0.13, T + 0.15, GOLD_D), None, (0.14, T + 0.13, GRN), (0.0, T + 0.46, GRN_HI)])
    door_b(plane_b(0, h + 0.05, 0.0), 0.36, 0.52, 0.10, MOSS_D, MOSS_HI)
    grade_b(n0, 0.0, T * 0.8, 0.84, 1.1)
    n0 = len(parts)
    d = 0.76
    for s in range(4):
        a = s * TAU / 4
        tube_b([polar(a, d, T - 0.05) + polar(a + TAU / 4, -d), polar(a, d, T - 0.05) + polar(a + TAU / 4, d)], 0.085, 6, OAK_D, OAK_HI, CUT)
    deck_b(d, d, T + 0.004, 7, [lin("#e9bd7e"), lin("#c08a50"), lin("#d9a768"), lin("#b27c46")], rng)
    # vòng ray sắt cho bệ nỏ quay
    turn_b(O, round_b(16), [(0.62, T + 0.006, IRON), (0.60, T + 0.035, IRON_HI), (0.53, T + 0.035, IRON_HI), (0.51, T + 0.006, IRON)])
    shield_b(plane_b(0, 0.78, T - 0.14, tilt=0.25), 0.46, GRN, GRN_HI)
    # giá tên khổng lồ hai bên, sau lưng có cờ
    for s in (1, -1):
        for k in range(3):
            z = (k - 1) * 0.27
            a, b = Vector((s * 1.02, 0.02, z)), Vector((s * 0.95, 1.22, z * 0.9))
            tube_b([a, b], 0.045, 5, OAK, CUT, caps=(False, False))
            loft(R, [b.lerp(a, 0.04), b.lerp(a, -0.04), b.lerp(a, -0.30)], [(0.05, 0.05), (0.105, 0.06), (0.004, 0.004)], 4, lambda q, n, c: mix(STEEL_D, SNOW, 0.5 + 0.5 * n.y + 0.2 * n.z), up=(0, 0, 1))
            for w in (1, -1):
                tuft(R, a.lerp(b, 0.10), a.lerp(b, 0.30) + Vector((0, 0, w * 0.10)), 0.07, 0.02, GRN, GRN_HI)
        tube_b([(s * 0.93, 0.66, -0.44), (s * 0.93, 0.66, 0.44)], 0.05, 5, IRON, IRON_HI, GOLD_HI)
        flag_b((s * 0.72, T, -0.80), 1.05, GRN, GRN_HI, s, 0.52, 0.032)
    grade_b(n0, T - 0.9, T + 0.2, 0.82, 1.08)


def siege_bow():
    """Nỏ công thành: cánh nỏ rộng gấp đôi nỏ thường, gỗ bọc thép ba đai vàng, mũi tên như cột buồm; gốc ở trục xoay"""
    wood, wood_hi = lin("#5e2a14"), lin("#cf7c3e")
    S = lambda lo, hi: (lambda q, n, c: mix(lo, hi, 0.45 + 0.5 * n.y + 0.1 * n.z))
    turn_b(O, round_b(10), [(0.40, 0, IRON), (0.40, 0.07, IRON_HI), (0.30, 0.11, GOLD_HI), (0.16, 0.13, IRON), (0.14, 0.34, IRON)])
    up = Vector((0, 0.11, 1)).normalized()
    o = Vector((0, 0.52, 0))
    at = lambda x, y, z: o + up * z + Vector((x, y, 0))
    for s in (1, -1):
        prism_c(lambda u, v, w, s=s: Vector((s * (0.17 + w), v, u)), [(-0.24, 0.08), (0.24, 0.08), (0.13, 0.58), (-0.13, 0.58)], 0.04, wood, wood_hi, 0.8)
        tube_b([at(s * 0.12, 0, 0), at(s * 0.27, 0, 0)], 0.085, 7, GOLD_D, GOLD_HI)
    # báng kép, rãnh tên sắt
    for s in (1, -1):
        loft(R, [at(s * 0.09, 0, -0.52), at(s * 0.09, 0, 0.2), at(s * 0.085, 0.01, 0.92)], [(0.06, 0.10), (0.065, 0.10), (0.055, 0.085)], 5, S(wood, wood_hi))
    beam(at(0, 0.085, -0.46), at(0, 0.085, 0.94), 0.12, 0.05, IRON, IRON_HI)
    box_b(at(0, -0.14, 0.74), (0.36, 0.28, 0.24), IRON, IRON_HI, 0.05, (-0.11, 0, 0), sit=False)
    shield_b(lambda u, v, w=0.0: at(u, v, 0.87 + w), 0.30, GRN, GRN_HI)
    # trục tời phía sau, hai tay quay
    tube_b([at(-0.34, 0.02, -0.40), at(0.34, 0.02, -0.40)], 0.065, 6, IRON, IRON_HI)
    for s in (1, -1):
        tube_b([at(s * 0.15, 0.02, -0.40), at(s * 0.21, 0.02, -0.40)], 0.15, 8, GOLD_D, GOLD_HI)
        for k in range(4):
            a = k / 4 * TAU + 0.4
            c = at(s * 0.32, 0.02, -0.40)
            tube_b([c, c + Vector((0, math.sin(a) * 0.20, math.cos(a) * 0.20))], 0.024, 4, OAK_HI, CUT, caps=(False, True))
        W = 1.12
        path = [at(s * 0.05, 0.02, 0.76), at(s * W * 0.32, 0.05, 0.90), at(s * W * 0.66, 0.06, 0.80), at(s * W * 0.90, 0.06, 0.52), at(s * W, 0.06, 0.24)]
        loft(R, path, [(0.10, 0.105), (0.115, 0.10), (0.095, 0.085), (0.065, 0.06), (0.035, 0.035)], 7, S(wood, wood_hi), smooth=60)
        # lớp thép ốp mặt trước
        loft(R, [p + up * 0.075 + Vector((0, 0.01, 0)) for p in path[:4]], [(0.05, 0.125), (0.05, 0.12), (0.045, 0.10), (0.02, 0.05)], 5, S(STEEL, STEEL_HI), smooth=50)
        for t, g in ((0.20, 0.15), (0.50, 0.135), (0.80, 0.105)):
            i = min(3, int(t * 4))
            a, b = path[i], path[i + 1]
            q, e = a.lerp(b, t * 4 - i), (b - a).normalized() * 0.04
            tube_b([q - e, q + e], g, 7, GOLD_D, GOLD_HI)
        tip = path[-1]
        tuft(R, tip + Vector((-s * 0.05, 0, 0.05)), tip + Vector((s * 0.20, 0.10, -0.26)), 0.10, 0.05, GOLD, GOLD_HI)
        tube_b([tip, at(s * 0.03, 0.16, -0.22)], 0.020, 4, lin("#efe3c6"), SNOW, caps=(False, False))
    # mũi tên khổng lồ
    tube_b([at(0, 0.185, -0.24), at(0, 0.185, 1.02)], 0.052, 6, OAK_HI, CUT)
    for z in (0.12, 0.60):
        tube_b([at(0, 0.185, z), at(0, 0.185, z + 0.07)], 0.07, 6, GOLD_D, GOLD_HI)
    loft(R, [at(0, 0.185, 0.96), at(0, 0.185, 1.10), at(0, 0.185, 1.20), at(0, 0.185, 1.58)], [(0.06, 0.06), (0.19, 0.075), (0.15, 0.075), (0.004, 0.004)], 4, S(STEEL, SNOW), glow=0.15)
    for k in range(3):
        a = TAU / 4 + k / 3 * TAU
        tuft(R, at(0, 0.185, -0.02), at(math.cos(a) * 0.17, 0.185 + math.sin(a) * 0.17, -0.34), 0.09, 0.025, GRN, GRN_HI, normal=(math.sin(a), math.cos(a), 0.01))


AUT_D, AUT, AUT_HI = lin("#a3631c"), lin("#f4dfae"), lin("#fffdf2")


def archer_b():
    """Mưa Tên: tháp lông vũ: ba lớp lông trắng ngà, ba ống tên lớn đầy tên xanh quanh thân, sàn viền vàng"""
    rng = random.Random(102)
    T, n0 = TOP4["archer"][1], len(parts)
    d = 0.66
    BARK_D, BARK_HI = lin("#6b5348"), lin("#f6e6cf")
    n, rows, cols = 28, [], []
    for y, r0, lobe in ((0, 0.84, 0.28), (0.10, 0.72, 0.25), (0.28, 0.54, 0.16), (0.55, 0.43, 0.08), (0.95, 0.42, 0.05), (T - 0.3, 0.60, 0.03)):
        row, col = [], []
        for k in range(n):
            a = k / n * TAU
            w = math.cos(a * 5 + math.pi + 0.9 * y)
            row.append(polar(a, r0 + lobe * w, y))
            col.append(mix(BARK_D, BARK_HI, 0.36 + 0.34 * w + 0.12 * y + 0.08 * (k % 2)))
        rows.append(row)
        cols.append(col)
    sheet_b(rows, cols)
    door_b(plane_b(0, 0.60, 0.0, tilt=0.10), 0.32, 0.48, 0.09, GOLD_D, GOLD_HI, "glow", 0.1, lin("#58e03a"))
    for a, y in ((0.0, 0.74), (1.3, 0.62), (-1.3, 0.70)):
        door_b(plane_b(a, 0.45, y), 0.15, 0.26, 0.045, GOLD_D, GOLD_HI, "glow", 0.08, lin("#58e03a"))
    for k in range(4):
        a = (k + 0.5) / 4 * TAU
        tube_b([polar(a, 0.36, 0.84), polar(a, 0.60, 1.12), polar(a, 0.90, T - 0.32)], [0.1, 0.075, 0.06], 6, BARK_D, BARK_HI, caps=(False, False))
    leaf_b(O, 28, 0.5, [(1.14, T - 0.56, 0.80, T - 0.28), (1.00, T - 0.34, 0.70, T - 0.13), (0.86, T - 0.17, 0.60, T - 0.02)], rng, AUT_D, AUT, AUT_HI, up=0.14, tip=0.13, fat=0.07)
    for a, q in ((1.35, 0.26), (-1.2, 0.28), (2.6, 0.3), (-2.5, 0.26)):
        leaf_b(polar(a, 0.90, 0.0), 10, 1.0, [(q * 0.75, 0.08, 0.0, 0.30)], rng, tip=0.05)
    # ống tên lớn: hai bên cửa và sau lưng
    for a in (0.66, -0.66, 2.35, -2.35):
        c = polar(a, 0.98)
        lean = polar(a, 0.10, 1).normalized()
        tube_b([c, c + lean * 0.52], [0.14, 0.175], 8, lin("#15602c"), GRN_HI, lin("#0c3018"))
        for y in (0.06, 0.44):
            tube_b([c + lean * y, c + lean * (y + 0.07)], 0.195 if y > 0.2 else 0.17, 8, GOLD_D, GOLD_HI)
        for k in range(5):
            b = k / 5 * TAU
            q = c + lean * 0.46 + polar(b, 0.085)
            e = q + lean * 0.36 + polar(b, 0.04)
            tube_b([q, e], 0.018, 4, OAK, CUT, caps=(False, False))
            tuft(R, e - lean * 0.10, e + lean * 0.14, 0.065, 0.05, GRN if k % 2 else GOLD, GRN_HI if k % 2 else GOLD_HI, normal=polar(b + 0.8, 1))
    grade_b(n0, 0.0, T * 0.8, 0.86, 1.1)
    n0 = len(parts)
    perch_b(T, d, rng, True)
    for k in range(4):
        a = (k + 0.5) / 4 * TAU
        pts = [polar(a, q, y) for q, y in ((0.90, T - 0.05), (1.14, T - 0.14), (1.32, T - 0.10), (1.40, T + 0.12))]
        tube_b(pts, [0.06, 0.06, 0.045, 0.008], 6, GOLD_D, GOLD_HI, caps=(False, False))
    for s in range(4):
        shield_b(plane_b(s * TAU / 4, d + 0.07, T - 0.06, tilt=0.35), 0.40 if s == 0 else 0.26, GRN, GRN_HI)
    grade_b(n0, T - 0.5, T + 0.2, 0.8, 1.08)


def triple_bow():
    """Mưa Tên: ba cánh nỏ xoè quạt trên một bệ, mỗi cánh một mũi tên phép; gốc ở trục xoay"""
    turn_b(O, round_b(10), [(0.30, 0, GOLD_D), (0.30, 0.06, GOLD_HI), (0.20, 0.10, GOLD), (0.11, 0.12, GOLD_D), (0.10, 0.32, GOLD)])
    S = lambda lo, hi: (lambda q, n, c: mix(lo, hi, 0.45 + 0.5 * n.y + 0.1 * n.z))
    ball_b((0, 0.38, -0.02), 0.19, GRN, GRN_HI, 8, 5)
    for j, (yaw, lift, k) in enumerate(((0.0, 0.26, 1.22), (0.72, 0.02, 1.05), (-0.72, 0.02, 1.05))):
        f = polar(yaw, 1)
        r = polar(yaw + TAU / 4, 1)
        up = (f + Vector((0, 0.12, 0))).normalized()
        o = Vector((0, 0.40 + lift, 0)) + f * (0.02 if j == 0 else 0.08)
        at = lambda x, y, z: o + up * z * k + r * x * k + Vector((0, y * k, 0))
        loft(R, [at(0, 0, -0.34), at(0, 0, 0.1), at(0, 0.01, 0.60)], [(0.06, 0.07), (0.065, 0.065), (0.05, 0.05)], 5, S(lin("#8a5a3a"), lin("#fff0d8")), smooth=50)
        W = 0.56
        for s in (1, -1):
            path = [at(s * 0.03, 0.01, 0.52), at(s * W * 0.40, 0.03, 0.62), at(s * W * 0.80, 0.03, 0.46), at(s * W, 0.03, 0.22)]
            loft(R, path, [(0.075, 0.07), (0.085, 0.065), (0.06, 0.05), (0.02, 0.02)], 5, S(GRN, GRN_HI), smooth=60)
            tuft(R, path[2], at(s * W * 1.22, 0.10, 0.20), 0.085, 0.04, GOLD, GOLD_HI)
            q = at(s * W * 0.40, 0.03, 0.60)
            tube_b([q - r * 0.045, q + r * 0.045], 0.085 * k, 6, GOLD_D, GOLD_HI)
            tube_b([path[-1], at(s * 0.02, 0.10, -0.16)], 0.013, 4, lin("#efe3c6"), SNOW, caps=(False, False))
        tube_b([at(0, 0.115, -0.18), at(0, 0.115, 0.70)], 0.028, 5, GOLD, GOLD_HI, caps=(False, False))
        loft(R, [at(0, 0.115, 0.62), at(0, 0.115, 0.78), at(0, 0.115, 1.12)], [(0.04, 0.04), (0.16, 0.085), (0.004, 0.004)], 4, lambda q, n, c: mix(lin("#25c41a"), lin("#e6ff8a"), 0.5 + 0.5 * n.y), glow=1.0)
        tuft(R, at(0, 0.12, -0.02), at(0, 0.24, -0.26), 0.06, 0.03, GRN, GRN_HI, normal=tuple(r))


# ── Vạc: Axit (lò phản ứng thép, ba cột thuỷ tinh, vòi xả), Vạc Vàng (vạc vàng ròng ngập xu) ──

JUICE = dict(tox=(TOX_D, TOX, TOX_HI), acid=(lin("#6f8a00"), lin("#c6f000"), lin("#fbff9a")), gold=(lin("#c86a00"), lin("#ffb300"), lin("#fff3a0")))


def juice(name):
    """Đổi màu nước cho các hàm bình, vạc, giọt"""
    global TOX_D, TOX, TOX_HI
    TOX_D, TOX, TOX_HI = JUICE[name]


def alchemy_a():
    """Axit: lồng thép đen quanh bầu axit vàng chanh, ba cột thuỷ tinh cao thấp sau lưng, ống uốn và vòi xả nhỏ giọt"""
    rng = random.Random(111)
    T, n0 = TOP4["alchemy"][0], len(parts)
    juice("acid")
    D, M, H = lin("#1f2430"), lin("#465064"), lin("#a9b8d2")
    sec = round_b(16)
    turn_b(O, sec, [(1.02, 0.0, D), (1.0, 0.09, M), (0.93, 0.13, H), (0.86, 0.14, M), None, (0.86, 0.12, D), (0.80, 0.32, M), None, (0.78, 0.30, lin("#d08a00")), (0.84, 0.32, lin("#ffc61a")), (0.83, 0.40, lin("#fff07a")), (0.50, 0.42, D)])
    # viền cảnh báo đen vàng quanh chân
    m = Faces()
    for k in range(20):
        a0, a1 = (k + 0.5) / 20 * TAU, (k + 1.5) / 20 * TAU
        m.q([polar(a0, 0.872, 0.15), polar(a1, 0.872, 0.15), polar(a1 + 0.1, 0.84, 0.28), polar(a0 + 0.1, 0.84, 0.28)], lin("#ffc61a") if k % 2 else D, polar((a0 + a1) / 2, 1))
    m.done()
    cy, cr = 0.82, 0.74
    ball = lambda b, col: (math.cos(b) * cr, cy + math.sin(b) * cr, col)
    turn_b(O, sec, [ball(-0.60, TOX_D), ball(-0.25, mix(TOX_D, TOX, 0.7)), ball(0.08, TOX), ball(0.36, TOX_HI), None, ball(0.36, GLASS), ball(0.6, GLASS_HI), ball(0.95, GLASS_HI)], 0.9)
    for k in range(6):
        a = (k + 0.5) / 6 * TAU
        tube_b([Vector((0, cy, 0)) + polar(a, math.cos(b) * (cr + 0.03), math.sin(b) * (cr + 0.03)) for b in (-0.60, -0.1, 0.4, 0.9)], 0.055, 5, D, H, caps=(False, False))
    turn_b(O, sec, [(cr + 0.00, cy - 0.06, D), (cr + 0.07, cy - 0.04, M), (cr + 0.07, cy + 0.04, H), (cr + 0.0, cy + 0.06, M)])
    for a, b, s in ((0.28, -0.30, 0.10), (-0.22, -0.42, 0.07), (0.02, 0.22, 0.085), (-0.32, 0.26, 0.06), (1.35, -0.25, 0.10), (-1.3, 0.2, 0.09), (2.9, 0.2, 0.1)):
        ball_b(Vector((0, cy, 0)) + polar(a, math.cos(b) * cr, math.sin(b) * cr), s, TOX_HI, mix(TOX_HI, SNOW, 0.5), 7, 3, glow=1.0)
    for a in (-0.28, TAU / 4 + 0.3, -TAU / 4 - 0.3):
        shine_b((0, cy, 0), cr + 0.012, a, 0.5, 0.2)
    door_b(plane_b(0, 0.86, 0.0), 0.30, 0.38, 0.085, D, H, "glow", 0.1, TOX)
    prof = [(0.46, 1.23, 0.0), (0.60, 1.27, 0.25), (0.70, 1.34, 0.6), (0.73, T - 0.1, 0.7)]
    vat_b(T, prof, 0.84, rng, (D, M, H), (lin("#d08a00"), lin("#ffc61a"), lin("#fff07a")), ((0.24, 0.34, 0.065), (-0.46, 0.44, 0.07), (1.9, 0.3, 0.06), (-2.2, 0.26, 0.06)))
    # ba cột thuỷ tinh sau lưng, cột giữa cao nhất; ống nối vào vạc
    for a, r, h, q in ((2.35, 1.0, 1.75, 0.17), (math.pi, 1.02, 2.15, 0.19), (-2.35, 1.0, 1.55, 0.17)):
        c = polar(a, r)
        turn_b(c, round_b(9), [(q * 1.5, 0, D), (q * 1.45, 0.10, H), (q * 1.1, 0.14, M)])
        turn_b(c, round_b(9), [(q, 0.12, TOX_D), (q * 1.04, h * 0.45, TOX), (q, h * 0.78, TOX_HI), None, (q, h * 0.78, GLASS), (q, h - 0.08, GLASS_HI)], 0.9)
        turn_b(c, round_b(9), [(q * 1.1, h - 0.14, D), (q * 1.38, h - 0.08, H), (q * 1.3, h, M), (q * 0.8, h + 0.12, H), (q * 0.35, h + 0.17, lin("#ffc61a")), (0, h + 0.30, lin("#fff07a"))])
        for y in (0.36, 0.66):
            turn_b(c, round_b(9), [(q, h * y, D), (q * 1.22, h * y + 0.03, H), (q, h * y + 0.09, D)])
        bend_b([c + Vector((0, h * 0.52, 0)) + polar(a, -0.1), polar(a, r - 0.22, T + 0.30), polar(a, 0.82, T + 0.22), polar(a, 0.72, T + 0.02)], 0.055, (2,), D, H)
    # hai vòi xả lớn hai bên, axit chảy xuống vũng
    for s in (1, -1):
        bend_b([polar(s * 1.45, 0.72, 0.56), polar(s * 1.45, 1.02, 0.70), polar(s * 1.45, 1.16, 0.56), polar(s * 1.45, 1.16, 0.40)], 0.095, (0, 3), D, H, 7)
        q = polar(s * 1.45, 1.16)
        tube_b([q + Vector((0, y, 0)) for y in (0.42, 0.2, 0.03)], [0.07, 0.05, 0.09], 6, TOX, TOX_HI, glow=1.0, caps=(False, False))
        turn_b(q, round_b(9), [(0.20, 0.005, TOX), (0.16, 0.045, TOX_HI), (0, 0.05, TOX_HI)], 1.0)
        turn_b(polar(s * 0.66, 1.02), round_b(8), [(0.2, 0, D), (0.19, 0.05, H), (0.1, 0.06, M)])
        flask_b(polar(s * 0.66, 1.02, 0.05), 0.175, 0.09, False, seg=7)
    juice("tox")
    grade_b(n0, 0.0, T * 0.85, 0.78, 1.1)


def coin_c(c, r, way):
    """Đồng xu dày: cạnh sậm, mặt sáng có hình thoi nổi"""
    c, w = Vector(c), Vector(way).normalized()
    s = w.cross(Vector((0.2, 0.3, 1))).normalized()
    u, N, m = s.cross(w), 7, Faces()
    e = [(s * math.cos(i / N * TAU) + u * math.sin(i / N * TAU)) * r for i in range(N)]
    for i in range(N):
        p, q = e[i], e[(i + 1) % N]
        m.q([c + p - w * r * 0.1, c + q - w * r * 0.1, c + q + w * r * 0.16, c + p + w * r * 0.16], GOLD, p + q)
    m.q([c + p + w * r * 0.16 for p in e], GOLD_HI, w)
    m.q([c + w * r * 0.2 + p * 0.55 for p in (s * r, u * r * 0.8, -s * r, -u * r * 0.8)], GOLD, w)
    m.done(0.15)


def heap_c(c, rx, h, rz, rng, k=6):
    """Đống vàng: ụ vàng và vài đồng xu nổi rõ"""
    c = Vector(c)
    p = heap_a(c, rx, h, rz, rng.randint(0, 99), 8)
    p["vc"] = [mix(GOLD, GOLD_HI, 0.1 + 0.9 * (v.y - c.y) / h) * (1.0 if i % 2 else 0.8) for i, v in enumerate(p["v"])]
    p.update(smooth=0, glow=0.12)
    for i in range(k):
        a = i / k * TAU + rng.uniform(-0.3, 0.3)
        q = rng.uniform(0.45, 0.8)
        coin_c(c + Vector((math.sin(a) * rx * q, h * (1 - q * q) + 0.04, math.cos(a) * rz * q)), 0.10, (math.sin(a) * q, rng.uniform(0.5, 1.1), math.cos(a) * q))


def jewel_c(c, r, col, hi):
    """Viên ngọc mài"""
    crystal(c, r, r * 1.15, col, hi, 0.5, sides=6)


def alchemy_b():
    """Vạc Vàng: vạc vàng ròng bụng phình ba chân sư tử trên bệ nhung đỏ, đai ngọc, xu tràn miệng và chất đống quanh chân"""
    rng = random.Random(112)
    T, n0 = TOP4["alchemy"][1], len(parts)
    juice("gold")
    sec = round_b(16)
    VEL_D, VEL, VEL_HI = lin("#6a0f26"), lin("#b81f3c"), lin("#f0607a")
    turn_b(O, sec, [(1.06, 0.0, WALL_D), (1.04, 0.08, WALL_HI), (0.98, 0.11, GOLD_HI), (0.94, 0.12, GOLD), None, (0.92, 0.10, VEL_D), (0.88, 0.20, VEL_HI), (0.78, 0.24, VEL), (0.3, 0.25, VEL_D)])
    for k in range(3):
        # ba chân vạc cong, móng tròn
        a = k / 3 * TAU + TAU / 6
        tube_b([polar(a, 0.62, 0.50), polar(a, 0.86, 0.36), polar(a, 0.78, 0.24)], [0.14, 0.11, 0.09], 6, GOLD_D, GOLD_HI, caps=(False, False))
        ball_b(polar(a, 0.84, 0.24), 0.11, GOLD_D, GOLD_HI, 6, 4)
    # bụng vạc: múi sáng tối
    prof = [(0.40, 0.28, GOLD_D * 0.6), (0.72, 0.38, GOLD_D), (0.90, 0.58, GOLD), (0.93, 0.76, lin("#ffcf3a")), (0.88, 0.94, GOLD_HI), (0.78, 1.08, GOLD), (0.76, T - 0.10, GOLD_D)]
    turn_b(O, round_b(20), prof, fn=lambda c, k, i: c * (1.2 if k % 4 == 0 else 0.94))
    turn_b(O, sec, [(0.91, 0.66, GOLD_D), (0.97, 0.68, GOLD_HI), (0.97, 0.80, GOLD_HI), (0.92, 0.82, GOLD_D)])
    J = ((lin("#c4122f"), lin("#ff9aa8")), (lin("#1566d8"), lin("#a8e0ff")), (lin("#0f9a4a"), lin("#a8ffc0")))
    for k in range(8):
        a = k / 8 * TAU
        jewel_c(polar(a, 0.975, 0.74), 0.095 if k else 0.13, *J[k % 3])
    rim = 0.90
    vat_b(T, [(0.74, T - 0.14, 0.4), (0.78, T - 0.1, 0.6)], rim, rng, (GOLD_D, GOLD, GOLD_HI), (GOLD_D, GOLD, GOLD_HI), ((0.36, 0.40, 0.075), (-0.62, 0.52, 0.08), (2.3, 0.4, 0.07), (-2.0, 0.34, 0.07)))
    # nắp nhung đỏ viền vàng cho người canh đứng
    turn_b(O, round_b(15), [(0.545, T + 0.005, GOLD_D), (0.55, T + 0.035, GOLD_HI), (0.49, T + 0.04, GOLD), None, (0.49, T + 0.036, VEL_D), (0.30, T + 0.04, VEL_HI), (0.0, T + 0.04, VEL)])
    # xu trôi quanh miệng vạc
    for k in range(9):
        a = (k + 0.5) / 9 * TAU
        coin_c(polar(a, 0.68, T + 0.02), 0.10, (math.sin(a * 3) * 0.5, 1, math.cos(a * 5) * 0.5))
    for s in (1, -1):
        bend_b([(s * 0.86, T - 0.12, -0.18), (s * 1.08, T - 0.14, -0.15), (s * 1.12, T - 0.22, 0), (s * 1.08, T - 0.14, 0.15), (s * 0.86, T - 0.12, 0.18)], 0.048, (2,), GOLD_D, GOLD_HI, 5)
        heap_c(polar(s * 0.52, 1.0), 0.28, 0.26, 0.22, rng, 3)
        heap_c(polar(s * 2.5, 1.0), 0.30, 0.30, 0.24, rng, 2)
    # rương mở bên phải, chồng xu bên trái
    c = polar(1.15, 1.02)
    box_b(c, (0.34, 0.20, 0.26), OAK, OAK_HI, 0.02, (0, 1.15, 0))
    for e in (-0.12, 0.12):
        box_b(c + polar(1.15 + TAU / 4, e), (0.05, 0.21, 0.28), GOLD, GOLD_HI, 0.012, (0, 1.15, 0))
    heap_c(c + Vector((0, 0.18, 0)), 0.15, 0.14, 0.12, rng, 3)
    for j, h in ((0, 5), (1, 3)):
        q = polar(-1.1 - 0.22 * j, 1.04 + 0.02 * j)
        for k in range(h):
            turn_b(q + Vector((0.01 * (k % 2), 0.06 * k, 0)), round_b(6), [(0.105, 0, GOLD_D), (0.11, 0.045, GOLD_HI), (0.10, 0.06, GOLD), (0, 0.06, GOLD)])
    juice("tox")
    grade_b(n0, 0.0, T * 0.85, 0.80, 1.1)


# ── Trại: Thánh Kỵ (đền cẩm thạch mái xanh vòm vàng), Cuồng Chiến (lều da đỏ, ngà, rìu chéo, trống trận) ──

MAR_D, MAR, MAR_HI = lin("#9c93a8"), lin("#e8e2e6"), lin("#ffffff")
AZU_D, AZU, AZU_HI = lin("#2f58c8"), lin("#6aa4ff"), lin("#d4ecff")


def column_c(x, z, y0, h, r=0.085, n=8):
    """Cột đền: bệ vàng, thân cẩm thạch, đầu cột vàng"""
    turn_b((x, y0, z), round_b(n), [(r * 1.5, 0, GOLD_D), (r * 1.5, 0.05, GOLD_HI), (r * 1.05, 0.08, GOLD), None, (r, 0.07, MAR_D), (r * 0.92, h * 0.5, MAR), (r * 0.86, h - 0.10, MAR_HI), None, (r * 0.9, h - 0.12, GOLD_D), (r * 1.55, h - 0.03, GOLD_HI), (r * 1.5, h, GOLD)], fn=lambda c, k, i: c * (1.0 if k % 2 else 0.86))


def sun_c(P, r, n=10, z=0.05):
    """Huy hiệu mặt trời: tia vàng, lòng sáng"""
    to = Vector(P(0, 0, 1)) - Vector(P(0, 0, 0))
    for k in range(n):
        a = k / n * TAU
        e = lambda q, b: P(math.sin(a + b) * r * q, math.cos(a + b) * r * q, 0.01)
        m = Faces()
        tip = P(math.sin(a) * r * (1.0 if k % 2 else 0.8), math.cos(a) * r * (1.0 if k % 2 else 0.8), 0.01)
        top = P(math.sin(a) * r * 0.5, math.cos(a) * r * 0.5, z)
        m.q([e(0.45, -0.25), tip, top], GOLD, to)
        m.q([top, tip, e(0.45, 0.25)], GOLD_HI, to)
        m.done(0.3)
    ring = lambda q, w: [P(math.sin(i / 10 * TAU) * r * q, math.cos(i / 10 * TAU) * r * q, w) for i in range(10)]
    sheet_b([ring(0.52, 0.01), ring(0.46, z * 1.4), ring(0, z * 2)], [[GOLD_D] * 10, [GOLD_HI] * 10, [SNOW] * 10], 0.6, to=to)


def barracks_a():
    """Thánh Kỵ: đền cẩm thạch bậc thềm, hàng cột, trán tường mặt trời, vòm vàng; hai cánh trắng vàng sau vòm, cờ trắng vàng"""
    rng = random.Random(121)
    T, n0 = TOP4["barracks"][0], len(parts)
    turn_b(O, square_b(0.06, 1), [(1.06, 0.0, MAR_D), (1.05, 0.07, MAR_HI), (0.98, 0.075, MAR), None, (0.97, 0.06, MAR_D), (0.96, 0.15, MAR_HI), (0.88, 0.155, MAR), None, (0.87, 0.14, GOLD_D), (0.86, 0.20, GOLD_HI), (0.2, 0.205, MAR)])
    y0, H = 0.20, 0.66
    # gian thờ
    box_b((0, y0, -0.12), (1.22, H, 1.12), MAR, MAR_HI, 0.03)
    for s in (1, -1):
        for z in (-0.52, -0.12, 0.28):
            door_b(plane_b(s * TAU / 4, 0.61, y0 + 0.16, (0, 0, z)), 0.17, 0.36, 0.045, GOLD_D, GOLD_HI, "glow", 0.06, lin("#59a8ff"))
        for z in (-0.72, -0.32, 0.08, 0.48):
            column_c(s * 0.72, z, y0, H, 0.075, 6)
    for x in (0.72, 0.31, -0.31, -0.72):
        column_c(x, 0.74, y0, H, 0.09)
    door_b(plane_b(0, 0.45, y0), 0.36, 0.52, 0.08, GOLD_D, GOLD_HI, "glow", 0.12, lin("#ffcf5a"))
    # diềm mái, trán tường
    turn_b((0, 0, 0), square_b(0.05, 1), [(0.84, y0 + H - 0.01, MAR_D), (0.88, y0 + H + 0.02, MAR_HI), (0.88, y0 + H + 0.09, MAR), None, (0.88, y0 + H + 0.08, GOLD_D), (0.94, y0 + H + 0.11, GOLD_HI), (0.92, y0 + H + 0.15, GOLD), (0.2, y0 + H + 0.16, MAR)])
    yr = y0 + H + 0.15
    for z, w in ((0.90, 1), (-0.86, -1)):
        sheet_b([[(-0.80, yr, z), (0, yr, z), (0.80, yr, z)], [(0, yr + 0.44, z)] * 3], [[MAR] * 3, [MAR_HI] * 3], wrap=False, to=(0, 0, w))
    m0 = len(parts)
    gable_b(0.92, 0.0, 0.46, -0.90, 0.96, 3, 5, rng, 0.0, 1.0, lin("#143a92"), lin("#3f80f2"), lin("#b4dcff"), trim=(GOLD, GOLD_HI))
    moved_b(m0, (0, yr, 0))
    sun_c(plane_b(0, 0.92, yr + 0.18), 0.21)
    # tang trống và vòm vàng
    C = (0, 0, -0.06)
    sec = round_b(14)
    turn_b(C, sec, [(0.50, yr + 0.10, MAR_D), (0.47, yr + 0.44, MAR), (0.54, yr + 0.47, GOLD_HI), (0.53, yr + 0.53, GOLD)])
    for k in range(5):
        a = k / 5 * TAU
        door_b(plane_b(a, 0.485, yr + 0.24, C), 0.11, 0.20, 0.03, GOLD_D, GOLD_HI, "glow", 0.04, lin("#59a8ff"))
    b0 = yr + 0.52
    R0 = 0.56
    turn_b(C, sec, [(R0 * math.cos(b), b0 + R0 * 1.05 * math.sin(b), mix(GOLD_D, GOLD_HI, 0.35 + 0.6 * q)) for b, q in ((0, 0), (0.42, 0.35), (0.85, 0.7), (1.25, 1.0), (1.5, 1.0))], fn=lambda c, k, i: c * (1.15 if k % 2 else 0.85))
    top = b0 + R0 * 1.02
    turn_b(C, round_b(7), [(0.10, top, GOLD_D), (0.12, top + 0.05, GOLD_HI), (0.04, top + 0.10, GOLD), (0.035, top + 0.24, GOLD_HI)])
    sun_c(lambda u, v, w: Vector((u, top + 0.42 + v, C[2] + w)), 0.23)
    sun_c(lambda u, v, w: Vector((-u, top + 0.42 + v, C[2] - w)), 0.23)
    # đôi cánh xoè sau vòm
    for s in (1, -1):
        root = Vector((s * 0.42, yr + 0.46, -0.50))
        for k, (dx, dy, w) in enumerate(((0.50, 1.18, 0.15), (0.76, 0.98, 0.16), (0.94, 0.70, 0.16), (0.98, 0.40, 0.14), (0.86, 0.14, 0.12))):
            # lông cánh: dài trắng phía sau, ngắn vàng phía trước
            e = root + Vector((s * dx, dy, -0.03 * k))
            tuft(R, root, e, w, 0.045, MAR, MAR_HI, bend=(s * 0.13, 0.02 - 0.03 * k, 0), normal=(0, 0, 1), glow=0.2)
            tuft(R, root + Vector((0, 0, 0.05)), root.lerp(e, 0.52) + Vector((0, 0, 0.05)), w * 0.8, 0.05, GOLD, GOLD_HI, bend=(s * 0.06, 0.0, 0), normal=(0, 0, 1))
        banner(0, 0.865, y0 + H - 0.03, 0.10, 0.52, lin("#f4ead6"), (s * 0.515, 0, 0), SNOW, AZU)
        # cờ trắng vàng cao ở góc trước
        flag_b((s * 0.97, 0, 0.94), 1.18, lin("#f2d890"), SNOW, s, 0.46, 0.034)
        fire_b((s * 0.40, 0.0, 1.06), 1.15)
    for p in parts[n0:]:
        p["v"] = [Vector((v.x * 0.86, v.y, v.z * 0.86)) for v in p["v"]]
    grade_b(n0, 0.0, T * 0.8, 0.90, 1.12)


HIDE_D, HIDE, HIDE_HI = lin("#6a1a12"), lin("#c2391f"), lin("#ff8a4a")
TAN_D, TAN, TAN_HI = lin("#7a4a28"), lin("#d09a5c"), lin("#ffe0a8")
IVO_D, IVO, IVO_HI = lin("#a88456"), lin("#f0dcb0"), lin("#ffffff")


def tusk_c(path, r):
    """Ngà voi cong: gốc sậm, ngọn trắng, hai vòng vàng"""
    n = len(path)
    rod_a(path, [r * (1 - (i / (n - 1)) ** 1.6) + 0.004 for i in range(n)], [mix(IVO_D, IVO_HI, 0.15 + 1.1 * i / (n - 1)) for i in range(n)], 6)
    a, b = Vector(path[0]), Vector(path[1])
    tube_b([a.lerp(b, 0.25), a.lerp(b, 0.45)], r * 1.25, 7, GOLD_D, GOLD_HI)


def axe_c(o, way, side, L, s=1.0):
    """Rìu hai lưỡi: cán gỗ quấn da, lưỡi thép to bản viền đỏ"""
    o, w, t = Vector(o), Vector(way).normalized(), Vector(side).normalized()
    n = t.cross(w)
    tube_b([o, o + w * L], 0.04 * s, 5, OAK_D, OAK_HI, GOLD_HI)
    for y in (0.12, 0.3):
        tube_b([o + w * L * y, o + w * L * (y + 0.08)], 0.052 * s, 5, HIDE_D, HIDE_HI)
    c = o + w * L * 0.84
    for q in (1, -1):
        P = lambda u, v, z: c + t * u * q * s + w * v * s + n * z
        prism_c(P, [(0.03, -0.09), (0.22, -0.27), (0.34, -0.13), (0.37, 0.0), (0.34, 0.13), (0.22, 0.27), (0.03, 0.09)], 0.05 * s, lin("#8793ad"), SNOW, 0.62, rim=lin("#e6eefc"))
    ball_b(c, 0.085 * s, GOLD_D, GOLD_HI, 6, 4)
    spike(c + w * 0.10 * s, c + w * 0.30 * s, 0.05 * s, IRON_HI, SNOW)


def barracks_b():
    """Cuồng Chiến: lều da đỏ chóp cao, cọc chụm ló ngọn, ngà cong giữ cửa, hai rìu khổng lồ bắt chéo, trống trận, hàng cọc nhọn"""
    rng = random.Random(122)
    T, n0 = TOP4["barracks"][1], len(parts)
    # nền đất nện viền đá
    turn_b(O, round_b(14), [(1.08, 0, ROCK_D), (1.05, 0.09, ROCK), (0.96, 0.12, TAN_D), (0.3, 0.13, TAN)])
    # lều: mười hai múi da, mép uốn, múi đỏ xen múi sậm
    N, c = 24, Vector((0, 0.10, -0.10))
    prof = [(0.0, 0.94), (0.16, 0.90), (0.50, 0.72), (0.92, 0.42), (1.32, 0.17), (1.50, 0.11)]
    rows, cols = [], []
    for i, (y, r) in enumerate(prof):
        row, col = [], []
        for k in range(N):
            a = k / N * TAU
            fold = 0.045 * r * math.cos(k * math.pi)
            row.append(c + polar(a, r + fold, y))
            base = (lin("#d42a1c"), lin("#8a1a16"))[(k // 3) % 2]
            col.append(mix(HIDE_D, base, 0.5) * 0.8 if i == 0 else mix(base, HIDE_HI, (0.45 if k % 2 == 0 else 0.0) + 0.12 * i))
        rows.append(row)
        cols.append(col)
    sheet_b(rows, cols)
    # diềm da vàng ở chân và giữa, khâu chỉ
    for y, r, h in ((0.12, 0.955, 0.13), (0.86, 0.50, 0.12)):
        m, M = 16, []
        v = [[c + polar(i / m * TAU, r + 0.02 * (j == 1), y + (h * (0.5 - j) if j < 1 else -h * (0.9 if i % 2 else 0.35))) for i in range(m)] for j in range(2)]
        sheet_b([v[1], v[0]], [[TAN_HI if i % 2 else TAN for i in range(m)], [TAN_D] * m])
    # cọc lều chụm đầu
    for k in range(6):
        a = (k + 0.5) / 6 * TAU
        tube_b([c + polar(a, 0.10, 1.38), c + polar(a + 2.8, 0.20, 1.86 + 0.06 * (k % 2))], [0.045, 0.03], 5, OAK_D, OAK_HI, CUT)
    tube_b([c + Vector((0, 1.40, 0)), c + Vector((0, 1.54, 0))], 0.155, 8, GOLD_D, GOLD_HI, caps=(False, False))
    flag_b(c + Vector((0, 1.50, 0)), 0.86, HIDE_D, lin("#ff5a36"), 1, 0.62, 0.032)
    # cửa lều vén, trong rực lửa; đôi ngà khổng lồ ôm cửa
    m = Faces()
    P = plane_b(0, 0.86, 0.12, tilt=0.30)
    m.q([P(-0.24, 0, 0.0), P(0.24, 0, 0.0), P(0.0, 0.62, 0.02)], lin("#ff7a1a"), P(0, 0, 1) - P(0, 0, 0))
    m.q([P(-0.13, 0, 0.01), P(0.13, 0, 0.01), P(0.0, 0.42, 0.03)], lin("#ffe27a"), P(0, 0, 1) - P(0, 0, 0))
    m.done(1.0)
    for s in (1, -1):
        sheet_b([[P(0, 0.70, 0.05), P(s * 0.12, 0.34, 0.07), P(s * 0.25, 0.0, 0.10)], [P(s * 0.05, 0.72, 0.05), P(s * 0.25, 0.36, 0.10), P(s * 0.42, 0.02, 0.08)]], [[TAN_HI] * 3, [TAN] * 3], wrap=False, to=(0, 0, 1))
        tusk_c([(s * 0.40, 0.04, 0.96), (s * 0.60, 0.34, 1.04), (s * 0.58, 0.70, 1.06), (s * 0.34, 0.98, 1.04)], 0.115)
        tusk_c([polar(s * 1.75, 0.84, 0.06), polar(s * 1.75, 1.08, 0.36), polar(s * 1.75, 1.12, 0.74), polar(s * 1.75, 0.96, 1.06)], 0.10)
        # hai rìu bắt chéo trên cửa
        axe_c((-s * 0.42, 0.50, 0.80 - 0.02 * s), (s * 0.95, 1.0, -0.46), (1.0, -0.9 * s, 0.0), 1.18, 1.0)
    # khiên đỏ giữa hai rìu
    turn = plane_b(0, 0.62, 0.92, tilt=0.5)
    ring = lambda q, z: [turn(math.sin(i / 12 * TAU) * 0.20 * q, math.cos(i / 12 * TAU) * 0.20 * q, z) for i in range(12)]
    sheet_b([ring(1, 0.0), ring(1.0, 0.06), ring(0.80, 0.08), ring(0.3, 0.12), ring(0, 0.17)], [[IRON] * 12, [IRON_HI] * 12, [lin("#e8382c")] * 12, [lin("#ff7a50") if i % 3 == 0 else lin("#b8201c") for i in range(12)], [GOLD_HI] * 12], to=(0, 0.4, 1))
    # trống trận bên phải, bếp lửa bên trái
    q, w = Vector((0.90, 0.12, 0.62)), Vector((0.45, 0.62, 0.65)).normalized()
    o = q + Vector((0, 0.16, 0))
    tube_b([o - w * 0.14, o, o + w * 0.16], [0.17, 0.235, 0.21], 10, lin("#7a1512"), lin("#ff5a3a"), caps=(False, False))
    tube_b([o + w * 0.12, o + w * 0.175], 0.235, 10, GOLD_D, GOLD_HI, TAN_HI)
    sheet_b([[o + w * 0.18 + (w.cross(Vector((0, 1, 0))).normalized() * math.cos(i / 8 * TAU) + w.cross(w.cross(Vector((0, 1, 0)))).normalized() * math.sin(i / 8 * TAU)) * r for i in range(8)] for r in (0.09, 0.0)], [[HIDE] * 8, [HIDE_HI] * 8], to=w)
    fire_b((-0.92, 0.10, 0.60), 1.7)
    for k in range(5):
        a = k / 5 * TAU
        pebble_b((-0.92 + math.sin(a) * 0.17, 0.08, 0.60 + math.cos(a) * 0.17), 0.08, 0.09, rng, n=5)
    # hàng cọc nhọn phía sau
    for k in range(11):
        a = math.pi + (k - 5) * 0.27
        q, hh = polar(a, 1.02), 0.52 + 0.12 * (k % 2) + rng.uniform(-0.03, 0.03)
        tube_b([q, q + polar(a, 0.06, hh * 0.72), q + polar(a, 0.09, hh)], [0.115, 0.105, 0.005], 5, lin("#5e2c18"), lin("#e09a5a"), caps=(False, False))
    grade_b(n0, 0.0, T * 0.8, 0.80, 1.1)


# ───────────── xuất tệp, ảnh xem trước, ảnh thẻ ─────────────

KINDS = dict(cannon=cannon, tesla=tesla, frost=frost, archer=archer, alchemy=alchemy, barracks=barracks)
KINDS4 = dict(cannon=(cannon_a, cannon_b), tesla=(tesla_a, tesla_b), frost=(frost_a, frost_b), archer=(archer_a, archer_b), alchemy=(alchemy_a, alchemy_b), barracks=(barracks_a, barracks_b))
TIERS = ("1", "2", "3", "4a", "4b")
# đầu quay về mục tiêu: tên tệp, hàm dựng theo bậc
HEADS = dict(cannon=("phao-dau", (*(lambda i=i: cannon_head(i) for i in range(3)), dragon_head, gatling)), archer=("no-dau", (*(lambda i=i: crossbow(i) for i in range(3)), siege_bow, triple_bow)))
# phần tự quay: (tháp, bậc) → (hàm dựng, chỗ đặt, độ ngẩng); phải khớp SPIN trong tower-spec.ts
SPINS = {("cannon", 4): (lambda: gatling(True), (0, TOP4["cannon"][1] + 0.03 + 0.36 * GAT[0], 0.12), -math.atan(GAT[1])),
         ("tesla", 3): (storm_ring, (0, TOP4["tesla"][0] + 1.66, 0), 0), ("tesla", 4): (storm_cloud, (0, TOP4["tesla"][1] + 1.75, 0), 0),
         ("frost", 3): (blizzard, O, 0), ("frost", 4): (heart_c, (0, TOP4["frost"][1] + 1.75, 0), 0)}
top_of = lambda kind, i: TOP[kind][i] if i < 3 else TOP4[kind][i - 3]
make_of = lambda kind, i: KINDS[kind](i) if i < 3 else KINDS4[kind][i - 3]()


def moved(ps, at):
    for p in ps:
        p["v"] = [v + Vector(at) for v in p["v"]]


CREW4 = {("cannon", 3): (-0.48, 0.60), ("cannon", 4): (-0.62, 0), ("tesla", 4): (0.36, 0), ("archer", 3): (-0.66, 0)}  # chỗ đứng người canh cấp 4: (z, nhích lên), khớp tower-spec.ts


def person(kind, T, lv):
    """Người canh giả cao 1,1 để xem chỗ đứng (chỉ có trong ảnh xem trước)"""
    if kind == "barracks":
        return
    z, y = CREW4.get((kind, lv), (dict(cannon=-0.46, archer=-0.46, alchemy=-0.35).get(kind, 0), 0))
    T += y
    g = lin("#b9b2c4")
    column(R, (0, T, z), [(0, 0.15), (0.45, 0.2), (0.55, 0.12)], 8, g)
    orb((0, T + 0.8, z), 0.29, g, g * 1.2, 10, 7)


def charm(kind, T):
    """Quả cầu sét / pha lê bay mà game tự vẽ; ảnh thẻ không có người canh nên đặt thấp hơn"""
    if kind == "tesla":
        orb((0, T + 0.80, 0), 0.29, VIO, lin("#e9c2ff"), 9, 7, glow=1.0)
        for a in (TAU / 4, -TAU / 4, math.pi):
            p, q = Vector((0, T + 0.80, 0)), polar(a, 0.60, T + 1.36)
            pipe([p, p.lerp(q, 0.4) + Vector((0, 0.09, 0)), p.lerp(q, 0.65) - Vector((0, 0.05, 0)), q], [0.04, 0.035, 0.03, 0.012], VIO_HI, SNOW, 4, 0, 1.0)
    if kind == "frost":
        shard((0, T + 0.55, 0), (0, -1, 0), 0.17, 0.34, ICE, ICE_HI, random.Random(1), 6, 0.6, 0.02)
        shard((0, T + 0.55, 0), (0, 1, 0), 0.17, 0.5, lin("#39b6f6"), SNOW, random.Random(1), 6, 0.6, 0.02)


def spun(n, at, tilt):
    """Đặt phần tự quay (từ parts[n:]) vào chỗ của nó trong ảnh"""
    m = Matrix.Translation(at) @ Matrix.Rotation(tilt, 4, "X")
    for p in parts[n:]:
        p["v"] = [m @ v for v in p["v"]]
        if p.get("vn"):
            p["vn"] = [m.to_3x3() @ v for v in p["vn"]]


def whole(kind, lv, crew=False, card=False):
    """Tháp + đầu xoay + phần tự quay đặt đúng chỗ như trong game; lv 3, 4 = cấp 4 hướng 0, 1"""
    parts.clear()
    T = top_of(kind, lv)
    make_of(kind, lv)
    if kind in HEADS:
        n = len(parts)
        HEADS[kind][1][lv]()
        moved(parts[n:], (0, T + 0.03, 0.24))
    if (kind, lv) in SPINS:
        n = len(parts)
        make, at, tilt = SPINS[kind, lv]
        make()
        spun(n, at, tilt)
    if crew:
        person(kind, T, lv)
    if card and lv < 3:
        charm(kind, T)
    P, N, C, G, J, I = corners(parts, reach=0.4, floor=0.45, n_rays=24)
    return dict(P=P, N=N, C=C, G=G, J=[0] * len(P), I=I, joints=[("root", None, O)])


def photo(path, geo, views, size, scale, center, clear=False):
    """Như shoot() nhưng ẩn mặt sau (giống game), có nền trong suốt và thêm đèn cho ảnh thẻ"""
    shoot(path, [(geo, {})], [], size, scale, center)
    sc = bpy.context.scene
    me = bpy.data.objects["x"].data
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.use_auto_smooth = True
    me.normals_split_custom_set_from_vertices([(n[0], -n[2], n[1]) for n in geo["N"]])
    nt = bpy.data.materials["m"].node_tree
    out = nt.nodes["Material Output"]
    src = out.inputs[0].links[0].from_socket
    mx, tr, gm = nt.nodes.new("ShaderNodeMixShader"), nt.nodes.new("ShaderNodeBsdfTransparent"), nt.nodes.new("ShaderNodeNewGeometry")
    nt.links.new(gm.outputs["Backfacing"], mx.inputs[0])
    nt.links.new(src, mx.inputs[1])
    nt.links.new(tr.outputs[0], mx.inputs[2])
    nt.links.new(mx.outputs[0], out.inputs[0])
    if clear:
        sc.render.film_transparent = True
        sc.cycles.samples = 64
        bpy.data.lights["sun"].energy = 3.6
        sc.world.node_tree.nodes["Background"].inputs[0].default_value = (0.75, 0.82, 1.0, 1)
        sc.world.node_tree.nodes["Background"].inputs[1].default_value = 0.95
    for tag, az, el in views:
        d = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
        q = d.to_track_quat("Z", "Y")
        if clear:
            # khung vừa khít mô hình
            X, Y = q @ Vector((1, 0, 0)), q @ Vector((0, 1, 0))
            pts = [Vector((p[0], -p[2], p[1])) for p in geo["P"]]
            xs, ys = [p.dot(X) for p in pts], [p.dot(Y) for p in pts]
            sc.camera.data.ortho_scale = max(max(xs) - min(xs), max(ys) - min(ys)) * 1.07
            at = X * (max(xs) + min(xs)) / 2 + Y * (max(ys) + min(ys)) / 2
        else:
            at = Vector((center[0], -center[2], center[1]))
        sc.camera.location = at + d * 12
        sc.camera.rotation_euler = q.to_euler()
        sc.render.filepath = f"{path}-{tag}.png"
        bpy.ops.render.render(write_still=True)


# viền tối mảnh như nét viền trong game, rồi thu nhỏ
WEBP = """
import sys
from PIL import Image, ImageFilter
a = Image.open(sys.argv[1]).convert("RGBA")
m = a.getchannel("A")
k = a.width // 160 * 2 + 1
edge = m.filter(ImageFilter.MaxFilter(k)).filter(ImageFilter.GaussianBlur(1))
b = Image.new("RGBA", a.size, (38, 26, 44, 0))
b.putalpha(edge)
b.alpha_composite(a)
b = b.resize((160, 160), Image.LANCZOS)
for q in (90, 84, 78, 70, 60):
    b.save(sys.argv[2], "WEBP", quality=q, method=6)
    import os
    if os.path.getsize(sys.argv[2]) <= 12 * 1024:
        break
print(sys.argv[2], os.path.getsize(sys.argv[2]), "byte, chất lượng", q)
"""

want = lambda name: not ONLY or any(name == o or (o.endswith("*") and name.startswith(o[:-1])) for o in ONLY)
os.makedirs(OUT, exist_ok=True)
if SHOTS:
    os.makedirs(SHOTS, exist_ok=True)
if THUMB:
    env = {k: v for k, v in os.environ.items() if not k.startswith("PYTHON")}
    for kind in KINDS:
        for i, name in ((1, f"thap-{kind}"), (3, f"thap-{kind}-4a"), (4, f"thap-{kind}-4b")):
            if not want(name[5:]):
                continue
            tmp = os.path.join(SHOTS or OUT, name)
            photo(tmp, whole(kind, i, card=True), [("the", 0.45, 0.6)], 640, 3, O, True)
            subprocess.run(["python3", "-I", "-c", WEBP, f"{tmp}-the.png", os.path.join(OUT, f"{name}.webp")], check=True, env=env)
            if not SHOTS:
                os.remove(f"{tmp}-the.png")
else:
    JOBS = [(f"{k}-{TIERS[i]}", k, i, lambda k=k, i=i: make_of(k, i), dict(height=2.6, top=top_of(k, i))) for k in KINDS for i in range(5) if i < 3 or k in KINDS4]
    JOBS += [(f"{n}-{TIERS[i]}", None, i, f, dict(height=1.1)) for n, fs in HEADS.values() for i, f in enumerate(fs)]
    JOBS += [(f"xoay-{k}-{TIERS[i]}", None, i, v[0], dict(height=1.1)) for (k, i), v in SPINS.items()]
    for name, kind, i, make, extra in JOBS:
        if not want(name):
            continue
        parts.clear()
        make()
        pts = [v for p in parts for v in p["v"]]
        geo = save(os.path.join(OUT, name + ".glb"), name, parts, None, None, extra, reach=0.4, floor=0.45)
        low = [math.hypot(v.x, v.z) for v in pts if v.y < 0.5]
        print(f"  cao {max(v.y for v in pts):.2f}, đáy {min(v.y for v in pts):.2f}, bán kính chân {max(low):.2f}, bán kính lớn nhất {max(math.hypot(v.x, v.z) for v in pts):.2f}")
        if SHOTS:
            crew = os.environ.get("NGUOI") == "1"
            if kind:
                photo(os.path.join(SHOTS, name), whole(kind, i, crew), [("a", 0.4, 0.62), ("g", 0.4, 0.85), ("s", 2.5, 0.62)][: 2 if i < 3 else 3], 420, 4.0, (0, 1.4, 0))
            else:
                photo(os.path.join(SHOTS, name), geo, [("a", 0.6, 0.6), ("g", 0.4, 0.85)], 420, 2.4, (0, 0.3, 0.15))
