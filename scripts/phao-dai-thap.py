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
from phao_dai_blender import add, ball, column, corners, lin, loft, mix, paint, parts, ramp, save, shoot, tuft  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1 :]
THUMB = ARGS[0] == "thumb"
if THUMB:
    ARGS = ARGS[1:]
OUT = ARGS[0]
SHOTS = ARGS[1] if len(ARGS) > 1 else None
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


def wall(c, n, prof, per, lo, hi, rng, turn=0.0, spread=0.85):
    """Tường xếp đá so le: prof = [(cao, r)…], mỗi đoạn một hàng đá, `per` viên mỗi cạnh; viên ở góc ôm qua hai cạnh"""
    m = Faces()
    y0, y1 = prof[0][0], prof[-1][0]
    for i, ((ya, ra), (yb, rb)) in enumerate(zip(prof, prof[1:])):
        tone = [0.25 + 0.5 * ((ya + yb) / 2 - y0) / (y1 - y0) + (rng.random() - 0.5) * spread for _ in range(n * per)]
        cuts = [j / per for j in range(per + 1)] if i % 2 == 0 else [0, *((j + 0.5) / per for j in range(per)), 1]
        for k in range(n):
            a0, a1 = corner(c, n, k, ra, ya, turn), corner(c, n, k + 1, ra, ya, turn)
            b0, b1 = corner(c, n, k, rb, yb, turn), corner(c, n, k + 1, rb, yb, turn)
            for j, (s, t) in enumerate(zip(cuts, cuts[1:])):
                m.q([a0.lerp(a1, s), a0.lerp(a1, t), b0.lerp(b1, t), b0.lerp(b1, s)], mix(lo, hi, tone[(k * per + j) % (n * per)]), polar(turn + k / n * TAU, 1))
    return m.done()


def facets(c, n, prof, lo, hi, rng, turn=0.0, glow=0.0):
    """Vách băng: mỗi ô chia chéo thành hai mặt khác sắc"""
    m = Faces()
    y0, y1 = prof[0][0], prof[-1][0]
    for i, ((ya, ra), (yb, rb)) in enumerate(zip(prof, prof[1:])):
        for k in range(n):
            a0, a1 = corner(c, n, k, ra, ya, turn), corner(c, n, k + 1, ra, ya, turn)
            b0, b1 = corner(c, n, k, rb, yb, turn), corner(c, n, k + 1, rb, yb, turn)
            to = polar(turn + k / n * TAU, 1)
            y = 0.15 + 0.5 * ((ya + yb) / 2 - y0) / (y1 - y0)
            t = [y + rng.uniform(-0.25, 0.3) for _ in range(2)]
            for tri, w in zip(([a0, a1, b1], [a0, b1, b0]) if (i + k) % 2 else ([a0, a1, b0], [a1, b1, b0]), t):
                m.q(tri, mix(lo, hi, w), to)
    return m.done(glow)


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


def crown4(c, half, y, m, size, side, top, skip=False):
    """Răng thành quanh sân vuông, m chiếc mỗi cạnh kể cả góc; skip: bỏ góc (đã có tháp con)"""
    for s in range(4):
        a = s * TAU / 4
        for k in range(1 if skip else 0, m - 1):
            u = -half + 2 * half * k / (m - 1)
            brick(Vector(c) + polar(a, half, y) + polar(a + TAU / 4, u), size if k else (size[0], size[1] * 1.25, size[0]), side * (1.08 if k % 2 else 0.95), top, a)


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


def cone(c, n, r, h, lo, hi, rows=2, turn=0.0, under=None):
    """Mái chóp nhiều lớp ngói, mỗi lớp chìa ra một chút"""
    c, m = Vector(c), Faces()
    for i in range(rows):
        t0, t1 = i / rows, (i + 1) / rows
        ra, rb = r * (1 - t0) ** 0.85, r * (1 - t1) ** 0.85 * 0.84
        ya, yb = h * t0 ** 1.12 - (0.02 if i else 0), h * t1 ** 1.12
        for k in range(n):
            P = [corner(c, n, k, ra, ya, turn), corner(c, n, k + 1, ra, ya, turn)]
            P += [corner(c, n, k + 1, rb, yb, turn), corner(c, n, k, rb, yb, turn)] if i < rows - 1 else [c + Vector((0, h, 0))]
            m.q(P, mix(lo, hi, 0.2 + 0.5 * t1 + (0.22 if (k + i) % 2 else 0)), polar(turn + k / n * TAU, 1, 0.3))
    m.q([corner(c, n, k, r, 0, turn) for k in range(n)], lo * 0.5 if under is None else under, (0, -1, 0))
    return m.done()


def leaves(c, n, prof, per, lo, hi, rng, turn=0.0, bare=()):
    """Mái lá: mỗi lớp là hàng lá nhọn đầu rủ xuống, lớp trên đè lớp dưới. prof từ dưới lên; bare = cạnh không lợp"""
    m = Faces()
    for i, ((ya, ra), (yb, rb)) in enumerate(zip(prof, prof[1:])):
        for k in range(n):
            if k in bare:
                continue
            to = polar(turn + k / n * TAU, 1)
            a0, a1 = corner(c, n, k, ra, ya, turn), corner(c, n, k + 1, ra, ya, turn)
            b0, b1 = corner(c, n, k, rb, yb, turn), corner(c, n, k + 1, rb, yb, turn)
            q = max(2, per - i)
            for j in range(q):
                s, t = j / q, (j + 1) / q
                g = mix(lo, hi, 0.12 + 0.28 * i + rng.uniform(0, 0.5))
                A, B, C, D = a0.lerp(a1, s), a0.lerp(a1, t), b0.lerp(b1, t), b0.lerp(b1, s)
                low = (A + B) / 2 + to * 0.035 + (A - D) * 0.3
                lift = to * 0.02
                m.q([A + lift, low, B + lift, C, D], g, to + Vector((0, 0.6, 0)))
        # lớp lót để khe giữa các lá không hở
        for k in range(n):
            if k not in bare:
                to = polar(turn + k / n * TAU, 1)
                m.q([corner(c, n, k, ra, ya, turn) - to * 0.012, corner(c, n, k + 1, ra, ya, turn) - to * 0.012, corner(c, n, k + 1, rb, yb + 0.01, turn), corner(c, n, k, rb, yb + 0.01, turn)], lo * 0.55, to + Vector((0, 0.6, 0)))
    # mặt dưới tối
    (ya, ra), (yb, rb) = prof[0], prof[-1]
    for k in range(n):
        if k not in bare:
            m.q([corner(c, n, k, ra, ya, turn), corner(c, n, k + 1, ra, ya, turn), corner(c, n, k + 1, rb, yb - 0.03, turn), corner(c, n, k, rb, yb - 0.03, turn)], lo * 0.4, -polar(turn + k / n * TAU, 1, 0.6))
    return m.done()


def stake(p, r, h, rng, lo=WOOD, hi=WOOD_HI, lean=(0, 0, 0)):
    """Cọc rào vót nhọn"""
    p = Vector(p)
    top = p + Vector((0, h * 0.78, 0)) + Vector(lean)
    k0 = rng.uniform(0.2, 0.8)
    m, n, t = Faces(), 5, rng.uniform(0, 1)
    for k in range(n):
        d, e = polar((k + t) / n * TAU, r), polar((k + 1 + t) / n * TAU, r)
        m.q([p + d, p + e, top + e, top + d], mix(lo, hi, k0 + 0.3 * (d + e).normalized().dot(Vector((-0.5, 0, 0.7)))), d + e)
        m.q([top + d, top + e, p + Vector((0, h, 0)) + Vector(lean)], mix(hi, np.ones(3), 0.18), d + e)
    return m.done()


def spiral(r0, r1, y0, y1, turns, thick, lo=COP, hi=COP_HI, seg=10, c=O, start=0.0):
    """Cuộn dây đồng quấn quanh thân tháp"""
    n = int(turns * seg)
    path = [Vector(c) + polar(start + k / seg * TAU, r0 + (r1 - r0) * k / n, y0 + (y1 - y0) * k / n) for k in range(n + 1)]
    return pipe(path, thick, lo, hi, 4)


def pipe(path, r, lo=COP, hi=COP_HI, sides=6, smooth=60, glow=0.0):
    return loft(R, path, [r] * len(path) if isinstance(r, (int, float)) else r, sides, lambda q, n, c: mix(lo, hi, 0.35 + 0.5 * n.y + 0.2 * n.z), smooth=smooth, glow=glow)


def orb(c, r, lo, hi, seg=7, ring=5, glow=0.0):
    p = ball(R, "stone", c, (r, r, r) if isinstance(r, (int, float)) else r, lo, hi, seg, ring)
    p.update(smooth=80, glow=glow)
    y0 = c[1]
    ry = r if isinstance(r, (int, float)) else r[1]
    return paint(p, lambda q, n, _: mix(lo, hi, 0.5 + 0.5 * (q.y - y0) / ry))


SNOW, SNOW_D = lin("#ffffff"), lin("#98c2ec")


def snow(c, rx, h, rz=None, seed=0, n=7):
    """Ụ tuyết thấp"""
    rng, c = random.Random(seed), Vector(c)
    rz = rx if rz is None else rz
    k = [rng.uniform(0.85, 1.12) for _ in range(n)]
    ring = lambda s, y: [c + Vector((math.sin(i / n * TAU) * rx * s * k[i], y, math.cos(i / n * TAU) * rz * s * k[i])) for i in range(n)]
    v = ring(1, -0.02) + ring(0.72, h * 0.75) + [c + Vector((0, h, 0))]
    f = [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)] + [[n + i, n + (i + 1) % n, 2 * n] for i in range(n)]
    p = add(R, "stone", v, f, [SNOW] * len(f))
    p.update(smooth=75, glow=0.0)
    return paint(p, lambda q, m, _: mix(SNOW_D, SNOW, m.y * 1.1 + 0.15))


def flag(p, h, cloth, hi, way=1, size=0.4):
    """Cờ đuôi nheo bay trên cột"""
    p = Vector(p)
    loft(R, [p, p + Vector((0, h, 0))], [0.022, 0.016], 5, WOOD_HI)
    orb(p + Vector((0, h + 0.02, 0)), 0.04, GOLD, GOLD_HI, 6, 4)
    m = Faces()
    X = [0, 0.36, 0.7, 1.0]
    wave = [0, 0.07, -0.03, 0.05]
    tops = [p + Vector((way * x * size, h - 0.03 - 0.07 * x * size + w * size * 0.3, w * size)) for x, w in zip(X, wave)]
    H = [size * 0.5, size * 0.47, size * 0.42, size * 0.4]
    for i in range(3):
        a, b = tops[i], tops[i + 1]
        c, d = b - Vector((0, H[i + 1], 0)), a - Vector((0, H[i], 0))
        mid = ((b + c) / 2).lerp((a + d) / 2, 0.45)  # khoét đuôi nheo
        # hai mặt cờ tách nhau một chút để không nhấp nháy
        for s in (1, -1):
            g = mix(cloth, hi, 0.75 if i % 2 else 0.2)
            o = Vector((0, 0, 0.006 * s))
            if i == 2:
                for t in ((a, b, mid), (a, mid, d), (d, mid, c)):
                    m.q([x + o for x in t], g, (0, 0, s))
            else:
                m.q([x + o for x in (a, b, c, d)], g, (0, 0, s))
    m.done(0.15)


def barrel(c, r, h, lo=WOOD, hi=WOOD_HI, lid=None):
    c = Vector(c)
    column(R, c, [(0, r * 0.82), (h * 0.5, r), (h, r * 0.82)], 8, ramp(lo, hi, c.y - h * 0.2, c.y + h), smooth=0)
    for y in (0.2, 0.72):
        skirt(c, 8, [(h * y, r * 0.96), (h * (y + 0.12), r * 0.96)], [IRON_HI * 0.7])
    if lid is not None:
        disc(c, 8, r * 0.66, h + 0.006, lid)


def lantern(p, col=lin("#ffb52e"), hi=lin("#fff0b0")):
    p = Vector(p)
    column(R, p, [(-0.05, 0.035), (0.05, 0.045)], 5, mix(col, hi, 0.5), glow=1.0)
    column(R, p, [(0.05, 0.06), (0.11, 0.01)], 5, IRON)


# ───────────── Pháo: lô cốt đá vàng, nòng sắt ─────────────

SAND, SAND_HI, SAND_E = lin("#b06f2a"), lin("#f8cd7c"), lin("#ffe9b4")
RED, RED_HI = lin("#b5271c"), lin("#ff6a45")


def drum(c, n, y0, y1, r0, r1, courses, lip, T, lo, hi, edge, rng, per=1, turn=0.0):
    """Thân trống xếp đá, gờ loe đỡ sàn, vành trên"""
    wall(c, n, [(y0 + (y1 - y0) * k / courses, r0 + (r1 - r0) * k / courses) for k in range(courses + 1)], per, lo, hi, rng, turn)
    skirt(c, n, [(y1, r1), (y1 + 0.07, lip)], [lo * 0.75], turn)
    wall(c, n, [(y1 + 0.07, lip), (T - 0.045, lip)], per, mix(lo, hi, 0.35), hi, rng, turn)
    skirt(c, n, [(T - 0.045, lip + 0.02), (T, lip + 0.02), (T, lip - 0.16)], [edge, edge], turn)


def turret(x, z, r, h, rng, lo, hi, edge, top="crown", roof=None, n=8, band=None):
    """Tháp con ở góc: răng thành hoặc mái chóp"""
    c = (x, 0, z)
    skirt(c, n, [(0, r * 1.2), (0.09, r * 1.12), (0.12, r)], [mix(lo, hi, 0.2), edge * 0.9])
    lip = r * 1.2
    drum(c, n, 0.1, h - 0.2, r, r * 0.9, 3, lip, h, lo, hi, edge, rng)
    if band is not None:
        skirt(c, n, [(h * 0.42, r * 0.98), (h * 0.42, r * 1.05), (h * 0.42 + 0.05, r * 1.04), (h * 0.42 + 0.05, r * 0.9)], [band])
    if top == "crown":
        disc(c, n, lip, h - 0.01, mix(lo, hi, 0.3))
        crown(c, 5, lip * 0.86, h, (r * 0.62, 0.11, r * 0.4), mix(lo, hi, 0.7), edge, 0.3)
    else:
        cone((x, h, z), n, r * 1.5, roof[2], roof[0], roof[1], 3)
        orb((x, h + roof[2] + 0.02, z), 0.045, GOLD, GOLD_HI, 6, 4)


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


def cannonballs(a, r, s=0.08):
    q = polar(a, r)
    for x, y, z in ((-1.1, 1, 0), (1.0, 1, 0.3), (0, 1, -1.5), (0, 2.5, -0.3)):
        orb((q.x + x * s, y * s, q.z + z * s), s, IRON, IRON_HI, 7, 5)


def cannon(lv):
    rng = random.Random(lv + 1)
    T = TOP["cannon"][lv]
    S, SH, SE = SAND, SAND_HI, SAND_E
    deck = [WOOD_HI, WOOD_HI * 0.78, WOOD_HI * 0.9, WOOD_HI * 0.7]
    merlon = mix(S, SH, 0.75)
    if lv == 0:
        skirt(O, 12, [(0, 0.90), (0.11, 0.87), (0.14, 0.80)], [S * 0.9, SE * 0.85])
        drum(O, 12, 0.13, 0.64, 0.79, 0.69, 4, 0.82, T, S, SH, SE, rng)
        planks(O, 12, 0.68, T + 0.006, 7, deck)
        crown(O, 8, 0.755, T, (0.31, 0.2, 0.17), merlon, SE, TAU / 16)
        # đầu dầm gỗ dưới gờ
        for k in range(8):
            a = TAU / 16 + k / 8 * TAU
            beam(polar(a, 0.6, 0.62), polar(a, 0.86, 0.62), 0.07, 0.07)
        arch(0, 0.76, 0.02, 0.30, 0.46, 0.075, S, SE, depth=0.1)
        steps(0, 0.88, 0.42, 1, S, SE)
        for a in (0.95, -0.95, 2.3, -2.3):
            arch(a, 0.725, 0.34, 0.09, 0.22, 0.04, S, SE, "void", 0.05, n=2)
        cannonballs(-0.72, 0.86, 0.085)
        barrel(polar(0.78, 0.87), 0.11, 0.22, RED * 0.9, RED_HI * 0.9, WOOD_HI)
        return
    h, H = ((0.71, 0.50), (0.77, 0.62))[lv - 1]
    skirt(O, 4, [(0, h + 0.07), (0.09, h + 0.05), (0.12, h)], [S * 0.9, SE * 0.85])
    wall(O, 4, [(0.11 + (H - 0.11) * k / 4, h - 0.04 * k / 4) for k in range(5)], 4, S, SH, rng)
    skirt(O, 4, [(H, h - 0.04), (H + 0.05, h + 0.02), (H + 0.11, h + 0.02), (H + 0.11, 0.3)], [S * 0.7, SE * 0.95, mix(S, SH, 0.5)])
    crown4(O, h - 0.05, H + 0.10, 6, (0.16, 0.14, 0.13), merlon, SE, True)
    e, tr, th = ((0.60, 0.175, 0.84), (0.65, 0.195, 1.0))[lv - 1]
    for x in (1, -1):
        for z in (1, -1):
            turret(x * e, z * e, tr, th, rng, S, SH, SE, "crown" if lv == 1 else "roof", (RED, RED_HI, 0.36), band=None if lv == 1 else IRON_HI * 0.75)
    if lv == 1:
        drum(O, 10, H + 0.1, 0.92, 0.56, 0.52, 2, 0.70, T, S, SH, SE, rng)
    else:
        drum(O, 10, H + 0.1, 1.16, 0.60, 0.53, 3, 0.74, T, S, SH, SE, rng)
        skirt(O, 10, [(0.82, 0.57), (0.82, 0.63), (0.88, 0.62), (0.88, 0.5)], [IRON_HI * 0.75, IRON_HI])
    lip = 0.70 if lv == 1 else 0.74
    skirt(O, 10, [(T - 0.17, lip), (T - 0.17, lip + 0.025), (T - 0.11, lip + 0.025), (T - 0.11, lip)], [GOLD if lv > 1 else IRON_HI * 0.75])
    planks(O, 10, lip - 0.12, T + 0.006, 7, deck)
    crown(O, 10, lip - 0.06, T, (0.24, 0.19, 0.15), merlon, SE, TAU / 20)
    gz = h - 0.01
    if lv == 2:
        # nhà cổng nhô ra trước
        gz = h + 0.13
        wall((0, 0, 0.55), 4, [(0, 0.32), (0.2, 0.32), (0.4, 0.32), (0.6, 0.32), (0.80, 0.32)], 2, S, SH, rng)
        skirt((0, 0, 0.55), 4, [(0.80, 0.32), (0.83, 0.35), (0.88, 0.35), (0.88, 0.01)], [SE, SE, mix(S, SH, 0.5)])
        for x in (-0.28, 0, 0.28):
            brick((x, 0.88, 0.83), (0.15, 0.13, 0.12), merlon, SE)
        gz = 0.87
    w, gh = (0.32, 0.40) if lv == 1 else (0.36, 0.46)
    arch(0, gz, 0.0, w, gh, 0.08, S, SE, "bars", 0.08)
    shield(0, gz + 0.02, gh + 0.2 if lv == 2 else gh + 0.17, 0.2 if lv == 1 else 0.26, RED)
    for s in (1, -1):
        if lv == 1:
            banner(s * 0.62, 0.71, T - 0.02, 0.12, 0.46, RED, hi=RED_HI)
            arch(s * TAU / 4, h - 0.02, 0.2, 0.1, 0.24, 0.04, S, SE, "void", 0.05, n=2)
        else:
            banner(s * 0.63, 0.75, T - 0.02, 0.14, 0.56, RED, hi=RED_HI)
            banner(s * TAU / 4, h - 0.02, 0.58, 0.14, 0.42, RED, hi=RED_HI)
            # chậu lửa hai bên cổng
            q = Vector((s * 0.42, 0, 0.90))
            column(R, q, [(0, 0.05), (0.2, 0.035), (0.26, 0.09), (0.3, 0.09)], 6, IRON_HI * 0.8)
            shard(q + Vector((0, 0.28, 0)), (0, 1, 0), 0.07, 0.22, lin("#ff5a10"), lin("#ffe27a"), rng, 5, 1.0, 0.3)
    arch(math.pi, h - 0.02, 0.16, 0.12, 0.26, 0.04, S, SE, "void", 0.05, n=2)
    for a in (0, TAU / 4 + 0.3, -TAU / 4 - 0.3) if lv == 1 else (0,):
        arch(a, 0.54, 0.70 if lv == 1 else 0.96, 0.1, 0.2, 0.035, S, SE, "glow", 0.05, n=2, col=lin("#ff9a2a"))


def cannon_head(lv):
    """Nòng pháo trên giá gỗ; gốc ở trục xoay. Cấp 3: đầu rồng đồng ngậm lửa"""
    k = 1 + 0.15 * lv
    metal, metal_hi = (IRON, IRON_HI) if lv < 2 else (lin("#9c4a16"), lin("#ffbb5c"))
    for s in (1, -1):
        m = Faces()
        S = [(-0.36, 0.02), (0.26, 0.02), (0.26, 0.14), (0.02, 0.32), (-0.12, 0.32), (-0.36, 0.12)]
        for (z, y), (z2, y2) in zip(S, S[1:] + S[:1]):
            m.q([(s * 0.17 * k, y * k, z * k), (s * 0.17 * k, y2 * k, z2 * k), (s * 0.25 * k, y2 * k, z2 * k), (s * 0.25 * k, y * k, z * k)], WOOD_HI, (0, y + y2 - 0.3, z + z2 + 0.1))
        for q in (0.17, 0.25):
            m.q([(s * q * k, y * k, z * k) for z, y in S], mix(WOOD, WOOD_HI, 0.35), (s * (q - 0.2), 0, 0))
        m.done()
        loft(R, [(s * 0.25 * k, 0.14 * k, -0.17 * k), (s * 0.31 * k, 0.14 * k, -0.17 * k)], [0.15 * k, 0.14 * k], 8, WOOD_HI * 0.85 if lv < 2 else IRON_HI * 0.7)
        loft(R, [(s * 0.30 * k, 0.14 * k, -0.17 * k), (s * 0.335 * k, 0.14 * k, -0.17 * k)], [0.065, 0.05], 6, GOLD)
    up = Vector((0, 0.22, 1)).normalized()
    side = Vector((0, up.z, -up.y))
    o = Vector((0, 0.32 * k, -0.12))
    at = lambda z, x=0.0, y=0.0: o + up * z * k + side * y * k + Vector((x * k, 0, 0))
    tone = lambda q, n, c: mix(metal, metal_hi, n.y * 0.6 + 0.3 + 0.15 * n.z)
    if lv < 2:
        prof = [(-0.34, 0.07), (-0.26, 0.19), (-0.02, 0.205), (0.30, 0.165), (0.54, 0.15), (0.57, 0.20), (0.70, 0.215), (0.73, 0.19)]
        loft(R, [at(z) for z, _ in prof], [q * k for _, q in prof], 10, tone, smooth=40)
        loft(R, [at(0.725), at(0.74)], [0.135 * k, 0.13 * k], 10, lin("#0f0b12"))
        for z, q in ((-0.04, 0.225), (0.30, 0.19)) if lv else ((-0.04, 0.222),):
            loft(R, [at(z), at(z + 0.08)], [q * k, q * k], 10, lambda p, n, c: mix(GOLD_D, GOLD_HI, n.y * 0.6 + 0.4) if lv else mix(WOOD_D, GOLD, n.y * 0.5 + 0.5), smooth=40)
        orb(at(-0.39), 0.075 * k, GOLD, GOLD_HI, 6, 5)
        if lv:
            # sừng ngắm và đinh vàng quanh miệng nòng
            tuft(R, at(0.62, 0, 0.18), at(0.56, 0, 0.36), 0.05, 0.03, GOLD, GOLD_HI, normal=(1, 0, 0))
            for s in (1, -1):
                orb(at(0.13, s * 0.185, 0), 0.06, GOLD, GOLD_HI, 6, 4)
        return
    # thân nòng thắt cổ
    prof = [(-0.34, 0.08), (-0.25, 0.20), (0.0, 0.205), (0.28, 0.17), (0.40, 0.19)]
    loft(R, [at(z) for z, _ in prof], [q * k for _, q in prof], 8, tone, smooth=40)
    for z, q in ((-0.14, 0.225), (0.12, 0.205)):
        loft(R, [at(z), at(z + 0.08)], [q * k, q * k], 8, lambda p, n, c: mix(IRON, IRON_HI, n.y * 0.6 + 0.4), smooth=40)
    orb(at(-0.39), 0.07 * k, IRON, IRON_HI, 6, 4)
    BR, BH, BD = lin("#c8641a"), lin("#ffd07a"), lin("#7c3410")
    skin = lambda q, n, c: mix(BD, BH, 0.42 + 0.5 * n.y + 0.1 * n.z)
    # sọ, hàm trên hếch, hàm dưới há
    loft(R, [at(0.30, 0, 0.02), at(0.44, 0, 0.07), at(0.60, 0, 0.09), at(0.80, 0, 0.085), at(0.90, 0, 0.09)], [(0.15 * k, 0.15 * k), (0.215 * k, 0.17 * k), (0.175 * k, 0.12 * k), (0.135 * k, 0.085 * k), (0.085 * k, 0.05 * k)], 7, skin, smooth=15)
    loft(R, [at(0.36, 0, -0.08), at(0.58, 0, -0.15), at(0.78, 0, -0.17), at(0.84, 0, -0.14)], [(0.15 * k, 0.07 * k), (0.135 * k, 0.05 * k), (0.095 * k, 0.04 * k), (0.05 * k, 0.025 * k)], 6, skin, smooth=15)
    ball(R, "stone", at(0.52, 0, -0.04), (0.12 * k, 0.085 * k, 0.16 * k), lin("#ff5a10"), lin("#ffe680"), 6, 4)["glow"] = 1.0
    for s in (1, -1):
        orb(at(0.60, s * 0.142, 0.145), 0.05 * k, lin("#ff9d00"), lin("#ffe23a"), 6, 4, glow=1.0)
        # con ngươi dọc, nhìn chếch ra trước
        e, d = Faces(), Vector((s * 0.72, 0.25, 0.65)).normalized()
        c, t = at(0.60, s * 0.142, 0.145) + d * 0.053 * k, d.cross(Vector((0, 1, 0))).normalized()
        e.q([c + t * 0.016, c + Vector((0, 0.05, 0)), c - t * 0.016, c - Vector((0, 0.05, 0))], VOID, d)
        e.done()
        # gờ mày, sừng cong, mào má, lỗ mũi, răng
        spike(at(0.46, s * 0.15, 0.17), at(0.70, s * 0.10, 0.20), 0.065, BR, BH)
        loft(R, [at(0.42, s * 0.12, 0.17), at(0.24, s * 0.21, 0.29), at(0.04, s * 0.23, 0.33), at(-0.12, s * 0.18, 0.44)], [0.065 * k, 0.055 * k, 0.035 * k, 0.004], 4, lambda q, n, c: mix(lin("#8c7a5e"), lin("#fff3d2"), 0.5 + 0.5 * n.y), smooth=30)
        spike(at(0.40, s * 0.15, 0.02), at(0.18, s * 0.40, 0.07), 0.075, RED, RED_HI)
        spike(at(0.42, s * 0.14, -0.08), at(0.24, s * 0.33, -0.11), 0.055, RED, RED_HI)
        spike(at(0.80, s * 0.05, 0.11), at(0.87, s * 0.055, 0.165), 0.04, BR, BH)
        for z, x, y, L in ((0.86, 0.065, 0.06, -0.12), (0.73, 0.115, 0.05, -0.09), (0.79, 0.07, -0.145, 0.10)):
            spike(at(z, s * x, y), at(z + 0.01, s * x, y + L), 0.026, lin("#ffe9b8"), lin("#ffffff"))
    for z, L in ((0.36, 0.20), (0.18, 0.17), (0.0, 0.14)):
        spike(at(z, 0, 0.15), at(z - 0.14, 0, 0.17 + L), 0.06, RED, RED_HI)


# ───────────── Sét: tháp đá tím, càng đồng cuộn dây ─────────────

PUR, PUR_HI, PUR_E = lin("#4a3684"), lin("#9a82d8"), lin("#c9b6fa")
VIO, VIO_HI = lin("#9a3cff"), lin("#f7e4ff")


def tesla(lv):
    rng = random.Random(lv + 5)
    T = TOP["tesla"][lv]
    S, SH, SE = PUR, PUR_HI, PUR_E
    merlon = mix(S, SH, 0.8)
    top = (0.70, 0.70, 0.72)[lv]
    if lv == 0:
        skirt(O, 10, [(0, 0.88), (0.10, 0.85), (0.14, 0.72)], [S * 0.9, SE * 0.8])
        drum(O, 10, 0.12, T - 0.32, 0.70, 0.52, 5, top, T, S, SH, SE, rng)
        spiral(0.68, 0.57, 0.46, 0.96, 2.5, 0.045, start=0.6)
        arch(0, 0.67, 0.02, 0.28, 0.44, 0.07, S, SE, depth=0.12)
        steps(0, 0.85, 0.40, 1, S, SE)
        y0 = 0.5
    else:
        b, H = ((0.94, 0.48), (0.98, 0.52))[lv - 1]
        skirt(O, 10, [(0, b + 0.05), (0.09, b + 0.03), (0.12, b - 0.03)], [S * 0.9, SE * 0.8])
        drum(O, 10, 0.11, H - 0.12, b - 0.03, b - 0.10, 3, b - 0.02, H + 0.08, S, SH, SE, rng)
        disc(O, 10, b - 0.1, H + 0.07, S * 0.8)
        crown(O, 10, b - 0.09, H + 0.08, (0.22, 0.13, 0.13), merlon, SE, TAU / 20)
        if lv == 1:
            drum(O, 10, H, T - 0.32, 0.60, 0.50, 4, top, T, S, SH, SE, rng)
            spiral(0.66, 0.56, 0.68, T - 0.36, 3, 0.048, start=0.6)
        else:
            drum(O, 10, H, 0.84, 0.74, 0.68, 2, 0.76, 1.02, S, SH, SE, rng, turn=TAU / 20)
            disc(O, 10, 0.7, 1.01, S * 0.8, TAU / 20)
            drum(O, 10, 1.0, T - 0.30, 0.54, 0.48, 3, top, T, S, SH, SE, rng)
            spiral(0.63, 0.57, 1.07, T - 0.33, 3, 0.05, start=0.6)
            skirt(O, 10, [(0.95, 0.76), (0.95, 0.79), (1.0, 0.79), (1.02, 0.76)], [GOLD, GOLD_HI], TAU / 20)
        arch(0, b - 0.07, 0.0, 0.30, 0.40, 0.075, S, SE, depth=0.09)
        steps(0, b + 0.02, 0.4, 1, S, SE)
        # ống đồng khuỷu cắm vào chân tháp
        for a in ((0.85, -0.85, 2.1, -2.1) if lv == 1 else (0.5, -0.5, 1.25, -1.25, 2.4, -2.4)):
            q = b - 0.14
            pipe([polar(a, b + 0.06, 0.0), polar(a, b + 0.06, 0.20), polar(a, b + 0.02, 0.29), polar(a, q, 0.32)], 0.06, sides=5)
            skirt(polar(a, b + 0.06), 5, [(0.05, 0.06), (0.05, 0.085), (0.11, 0.085), (0.11, 0.05)], [GOLD, GOLD_HI])
    planks(O, 10, top - 0.12, T + 0.006, 5, [S * 1.1, mix(S, SH, 0.35), mix(S, SH, 0.2)])
    # vòng phép sáng trên sàn, quanh chân người canh
    skirt(O, 10, [(T + 0.012, 0.46), (T + 0.012, 0.40)], [VIO], glow=0.9)
    skirt(O, 10, [(T - 0.15, top), (T - 0.15, top + 0.025), (T - 0.09, top + 0.025), (T - 0.09, top)], [COP if lv == 0 else GOLD, COP_HI])
    crown(O, 10, top - 0.07, T, (0.21, 0.16, 0.14), merlon, SE, TAU / 20)
    # càng thu lôi ôm quả cầu phía trên người canh
    for a in ((TAU / 4, -TAU / 4, math.pi), (TAU / 4, -TAU / 4, math.pi), (1.4, -1.4, 2.55, -2.55))[lv]:
        H = (0.80, 0.98, 1.18)[lv]
        P = [polar(a, top - 0.02, T - 0.20), polar(a, top + 0.17, T + 0.02), polar(a, top + 0.24, T + H * 0.45), polar(a, top + 0.12, T + H * 0.8), polar(a, top - 0.12, T + H)]
        pipe(P, [0.075, 0.07, 0.06, 0.05, 0.04], sides=5)
        for i, w in ((1, 0.115), (2, 0.10)):
            t = (P[i + 1] - P[i - 1]).normalized() * 0.035
            loft(R, [P[i] - t, P[i] + t], [w, w], 6, lambda q, n, c: mix(GOLD, GOLD_HI, 0.4 + 0.6 * n.y))
        orb(P[4], 0.085 + 0.013 * lv, VIO, VIO_HI, 6, 4, glow=1.0)
    if lv:
        for a in (0.63, -0.63) if lv == 1 else (TAU / 20, -TAU / 20):
            arch(a, 0.57 if lv == 1 else 0.70, 0.62 if lv == 1 else 0.60, 0.11, 0.21, 0.035, S, SE, "glow", 0.05, n=2, col=VIO)
    else:
        arch(0.63 * 2, 0.64, 0.3, 0.1, 0.2, 0.035, S, SE, "glow", 0.05, n=2, col=VIO)
        arch(-0.63 * 2, 0.64, 0.3, 0.1, 0.2, 0.035, S, SE, "glow", 0.05, n=2, col=VIO)
    for a in ((0.75, -0.8), (1.45, -1.45, math.pi), (math.pi, 1.75, -1.75))[lv]:
        q = (0.86, 0.96, 1.04)[lv]
        shard(polar(a, q), polar(a, 0.35, 1), 0.085, 0.34 + 0.05 * lv, VIO, VIO_HI, rng, 5, 0.85)
        shard(polar(a + 0.17, q), polar(a + 0.5, 0.6, 1), 0.055, 0.2, VIO, VIO_HI, rng, 4, 0.85)
    if lv == 2:
        # bốn trụ cuộn dây ở góc
        for a in (TAU / 8, -TAU / 8, 3 * TAU / 8, -3 * TAU / 8):
            q = polar(a, 0.96)
            wall(q, 6, [(0, 0.16), (0.25, 0.15), (0.5, 0.135), (0.72, 0.125)], 1, S, SH, rng)
            skirt(q, 6, [(0.72, 0.125), (0.76, 0.18), (0.82, 0.18), (0.82, 0.02)], [S, SE, SE])
            for y, w in ((0.86, 0.12), (0.95, 0.10), (1.04, 0.08)):
                skirt(q, 6, [(y - 0.035, w * 0.7), (y, w), (y + 0.035, w * 0.7)], [COP, COP_HI], smooth=50)
            column(R, q, [(0.80, 0.055), (1.10, 0.045)], 5, COP)
            orb(q + Vector((0, 1.16, 0)), 0.10, VIO, VIO_HI, 6, 4, glow=1.0)


# ───────────── Băng: tháp băng phủ tuyết ─────────────

BLU, BLU_HI = lin("#1a5cb8"), lin("#a4e0fb")
ICE, ICE_HI = lin("#0a6fd2"), lin("#c9f4ff")


def icicles(c, n, r, y, size, rng, turn=0.0, per=2, skip=()):
    for k in range(n):
        if k in skip:
            continue
        a0, a1, to = corner(c, n, k, r, y, turn), corner(c, n, k + 1, r, y, turn), polar(turn + k / n * TAU, 1)
        m = Faces()
        for j in range(per):
            s, t = a0.lerp(a1, j / per), a0.lerp(a1, (j + 1) / per)
            mid = (s + t) / 2 + to * 0.05
            tip = (s + t) / 2 + to * 0.015 - Vector((0, size * rng.uniform(0.55, 1.15), 0))
            m.q([s, mid, tip], mix(ICE_HI, SNOW, 0.6), to - (t - s))
            m.q([mid, t, tip], ICE * 1.1, to + (t - s))
        m.done(0.35)


def frost(lv):
    rng = random.Random(lv + 9)
    T = TOP["frost"][lv]
    S, SH = BLU, BLU_HI
    n = 8
    top = (0.70, 0.70, 0.72)[lv]
    white = lin("#f2fbff")

    def collar(r, y, h, width, seed):
        """Vành tuyết dày đọng trên gờ"""
        skirt(O, n, [(y - 0.02, r), (y + h * 0.5, r + 0.035), (y + h, r - 0.02), (y + h, r - width)], [SNOW_D, SNOW, SNOW], smooth=50)

    # nền tuyết
    out = (0.95, 1.03, 1.12)[lv]
    skirt(O, 11, [(0, out), (0.05, out - 0.04), (0.10, out - 0.16), (0.15, 0.5)], [SNOW_D, SNOW, SNOW], smooth=60)
    if lv == 0:
        facets(O, n, [(0.05, 0.76), (0.4, 0.68), (T - 0.32, 0.54)], S, SH, rng)
        y = T - 0.32
        low, door = 0.54, 0.70
    else:
        b, H = ((0.84, 0.50), (0.90, 0.56))[lv - 1]
        facets(O, n, [(0.04, b), (0.28, b - 0.04), (H, b - 0.10)], S, SH, rng)
        facets(O, n, [(H, b - 0.10), (H + 0.07, b)], S, SH, rng)
        collar(b, H + 0.07, 0.07, 0.5, 1)
        icicles(O, n, b, H + 0.07, 0.22, rng, per=3)
        if lv == 1:
            facets(O, n, [(H + 0.1, 0.60), (0.86, 0.56), (T - 0.30, 0.52)], S, SH, rng)
        else:
            facets(O, n, [(H + 0.1, 0.72), (0.98, 0.66)], S, SH, rng, TAU / 16)
            skirt(O, n, [(0.98, 0.66), (1.02, 0.72), (1.06, 0.72), (1.10, 0.68), (1.10, 0.4)], [S, SNOW_D, SNOW, SNOW], TAU / 16, smooth=50)
            icicles(O, n, 0.72, 1.02, 0.18, rng, TAU / 16)
            facets(O, n, [(1.06, 0.56), (T - 0.30, 0.52)], S, SH, rng)
        y = T - 0.30
        door = b - 0.05
    facets(O, n, [(y, 0.53), (y + 0.09, top), (T - 0.06, top)], mix(S, SH, 0.2), SH, rng)
    icicles(O, n, top, T - 0.10, 0.30, rng, per=3)
    collar(top, T - 0.06, 0.07, 0.16, 2)
    disc(O, n, top - 0.1, T, lin("#9fd2f2"))
    # bông tuyết khắc trên sàn
    m = Faces()
    for k in range(6):
        a = k / 6 * TAU
        s = polar(a + TAU / 4, 0.025)
        m.q([polar(a, 0.08, T + 0.012) + s, polar(a, 0.46, T + 0.012) + s * 0.6, polar(a, 0.46, T + 0.012) - s * 0.6, polar(a, 0.08, T + 0.012) - s], SNOW, (0, 1, 0))
        for w in (1, -1):
            e = polar(a + w * 0.45, 0.42, T + 0.012)
            m.q([polar(a, 0.25, T + 0.012), polar(a, 0.31, T + 0.012), e], SNOW, (0, 1, 0))
    m.done(0.5)
    # cửa băng phát sáng dưới mái vòm tuyết
    arch(0, door, 0.04, 0.28, 0.42 if lv else 0.46, 0.085, lin("#8fcdf2"), white, "glow", 0.13, col=lin("#1a8be0"))
    snow((0, 0.50 if lv else 0.54, door + 0.06), 0.24, 0.08, 0.13, 3)
    steps(0, door + 0.16, 0.36, 1, SNOW_D, SNOW)
    # răng thành bằng tinh thể: trước thấp, sau cao
    for k in range(n):
        a = (k + 0.5) / n * TAU
        back = 0.5 - 0.5 * math.cos(a)
        h = 0.24 + back * (0.42, 0.62, 0.85)[lv]
        shard(polar(a, top - 0.02, T - 0.05), polar(a, 0.20, 1), 0.10 + 0.03 * back, h, ICE, ICE_HI, rng, 5, 0.16)
        if lv and k not in (0, n - 1):
            shard(polar(a + 0.22, top + 0.03, T - 0.07), polar(a + 0.3, 0.6, 1), 0.065, h * 0.5, ICE, ICE_HI, rng, 4, 0.16)
    # cụm tinh thể quanh chân, cấp càng cao càng lớn
    # pha lê mọc trên bậc giữa
    for a in (0.95, -0.95, 1.75, -1.75) if lv == 2 else ():
        shard(polar(a, 0.72, 1.04), polar(a, 0.3, 1), 0.085, 0.42, ICE, ICE_HI, rng, 5, 0.16)
    big = ([(0.72, 0.44), (-0.75, 0.58), (2.3, 0.6), (-2.2, 0.5)], [(0.62, 0.62), (-0.66, 0.78), (1.45, 0.72), (-1.5, 0.62), (2.4, 0.95), (-2.4, 0.9)], [(0.52, 0.72), (-0.54, 0.86), (1.1, 1.12), (-1.12, 1.22), (1.9, 0.9), (-1.9, 1.0), (2.7, 1.4), (-2.65, 1.3)])[lv]
    q = (0.79, 0.86, 0.92)[lv]
    for a, h in big:
        shard(polar(a, q, 0.02), polar(a, 0.16, 1), 0.10 + h * 0.055, h, ICE, ICE_HI, rng, 6, 0.14)
        shard(polar(a + 0.2, q + 0.04, 0.02), polar(a + 0.4, 0.42, 1), 0.07 + h * 0.02, h * 0.52, ICE, ICE_HI, rng, 5, 0.14)
        if lv:
            shard(polar(a - 0.18, q + 0.03, 0.02), polar(a - 0.5, 0.7, 1), 0.06, h * 0.36, ICE, ICE_HI, rng, 4, 0.14)
        snow(polar(a + 0.02, q + 0.05, 0.02), 0.14, 0.08, 0.12, int(a * 10), 6)
    if lv:
        arch(0, 0.55 if lv == 1 else 0.70 / math.cos(math.pi / 8) - 0.04, 0.66 if lv == 1 else 0.68, 0.12, 0.24, 0.04, lin("#8fcdf2"), white, "glow", 0.06, n=2, col=lin("#1a8be0"))


# ───────────── Nỏ: chòi gỗ mái lá, hàng rào cọc ─────────────

LEAF, LEAF_HI = lin("#33701c"), lin("#a6d93c")
GRN, GRN_HI = lin("#2f8a2a"), lin("#93e04a")


def archer(lv):
    rng = random.Random(lv + 21)
    T = TOP["archer"][lv]
    stone, stone_hi = lin("#837a70"), lin("#cfc6b8")
    d = (0.60, 0.62, 0.64)[lv]  # nửa cạnh sàn
    foot, neck = ((0.62, 0.46), (0.58, 0.47), (0.62, 0.50))[lv]
    X = lambda t: foot + (neck - foot) * t / (T - 0.1)  # bề rộng chòi ở độ cao t
    post = 0.11 + 0.01 * lv
    for x in (1, -1):
        for z in (1, -1):
            brick((x * foot, 0, z * foot), (0.22, 0.13, 0.22), stone, stone_hi, 0.2)
            beam((x * foot, 0.05, z * foot), (x * neck, T - 0.08, z * neck), post, post, WOOD_D, WOOD_HI, up=(x, 0, 0))

    def side(s, u, t, off=0.0):
        a = s * TAU / 4
        return polar(a, X(t) + off, t) + polar(a + TAU / 4, u * X(t))

    for s in range(4):
        for y in (0.50,) if lv == 0 else (0.62,):
            beam(side(s, -1.12, y, 0.03), side(s, 1.12, y, 0.03), 0.07, 0.09)
        if lv == 0:
            # giằng chéo
            beam(side(s, -0.95, 0.12, 0.02), side(s, 0.95, 0.46, 0.02), 0.05, 0.07, WOOD, WOOD_HI)
            beam(side(s, 0.95, 0.12), side(s, -0.95, 0.46), 0.05, 0.07, WOOD_D, WOOD)
            beam(side(s, -0.95, 0.54, 0.02), side(s, 0.95, T - 0.2, 0.02), 0.05, 0.07, WOOD, WOOD_HI)
            beam(side(s, 0.95, 0.54), side(s, -0.95, T - 0.2), 0.05, 0.07, WOOD_D, WOOD)
        else:
            # vách ván dọc
            m = Faces()
            lo, N = 0.62 if lv == 1 else 0.04, 6
            for k in range(N):
                u0, u1 = -1 + 2 * k / N, -1 + 2 * (k + 1) / N
                g = mix(WOOD_D, WOOD_HI, rng.uniform(0.2, 0.75))
                if s == 0 and lv == 2 and k in (2, 3):
                    m.q([side(s, u0, 0.5, -0.02), side(s, u1, 0.5, -0.02), side(s, u1, T - 0.12, -0.02), side(s, u0, T - 0.12, -0.02)], g, polar(s * TAU / 4, 1))
                    continue
                m.q([side(s, u0, lo, -0.02), side(s, u1, lo, -0.02), side(s, u1, T - 0.12, -0.02), side(s, u0, T - 0.12, -0.02)], g, polar(s * TAU / 4, 1))
            m.done()
            if lv == 1:
                beam(side(s, -0.95, 0.08, 0.02), side(s, 0.95, 0.58, 0.02), 0.06, 0.08, WOOD, WOOD_HI)
                beam(side(s, 0.95, 0.08), side(s, -0.95, 0.58), 0.06, 0.08, WOOD_D, WOOD)
            else:
                beam(side(s, -0.95, 0.66, 0.02), side(s, 0.95, 1.05, 0.02), 0.06, 0.08, WOOD, WOOD_HI)
                beam(side(s, 0.95, 0.66, 0.0), side(s, -0.95, 1.05, 0.0), 0.06, 0.08, WOOD_D, WOOD)
    # thang phía trước
    if lv < 2:
        e = T - 0.36 if lv == 0 else 0.66
        p = lambda u, t: Vector((u, t, 0.80 - 0.22 * t / e if lv == 0 else 0.74 - 0.1 * t / e))
        for u in (0.12, -0.12):
            beam(p(u, 0), p(u, e), 0.045, 0.05, WOOD, WOOD_HI)
        for k in range(5 if lv == 0 else 4):
            t = 0.1 + k * (e - 0.12) / (5 if lv == 0 else 4)
            beam(p(-0.12, t) + Vector((0, 0, 0.02)), p(0.12, t) + Vector((0, 0, 0.02)), 0.035, 0.04, WOOD_HI, WOOD_HI * 1.15)
    else:
        arch(0, foot - 0.03, 0.0, 0.28, 0.44, 0.06, WOOD, WOOD_HI, depth=0.08)
    # mái lá quanh chòi, dưới sàn
    o = (0.80, 0.86, 0.90)[lv]
    y0 = T - (0.30, 0.38, 0.42)[lv]
    rows = (2, 3, 3)[lv]
    prof = [(y0 + (T - 0.07 - y0) * (k / rows) ** 1.1, o + (d - 0.02 - o) * k / rows) for k in range(rows + 1)]
    leaves(O, 4, prof, (5, 6, 7)[lv], LEAF, LEAF_HI, rng)
    for k in range(4):
        # sống mái ở bốn góc
        beam(corner(O, 4, k, o + 0.03, y0 - 0.02), corner(O, 4, k, d, T - 0.03), 0.07, 0.07, WOOD, WOOD_HI)
    if lv == 2:
        prof = [(0.56, 0.84), (0.66, 0.72), (0.78, 0.58)]
        leaves(O, 4, prof, 6, LEAF, LEAF_HI, rng)
        for k in range(4):
            beam(corner(O, 4, k, 0.86, 0.54), corner(O, 4, k, 0.58, 0.80), 0.06, 0.06, WOOD, WOOD_HI)
    # sàn và lan can thấp
    skirt(O, 4, [(T - 0.10, d), (T - 0.10, d + 0.05), (T, d + 0.05), (T, d - 0.1)], [WOOD_D, WOOD_HI * 0.85, WOOD_HI])
    pale = lin("#e3bd85")  # ván sàn nhạt để nỏ sẫm màu nổi lên
    planks(O, 4, d - 0.02, T + 0.006, 8, [pale, pale * 0.74, pale * 0.88, pale * 0.68])
    for s in range(4):
        a = s * TAU / 4
        for u in (-1, 0) if lv == 0 else (-1, -0.33, 0.33):
            q = polar(a, d, T) + polar(a + TAU / 4, u * d)
            beam(q, q + Vector((0, 0.2 if u > -1 else 0.26, 0)), 0.075, 0.075, WOOD, WOOD_HI, up=(0, 0, 1))
        beam(polar(a, d, T + 0.17) + polar(a + TAU / 4, -d), polar(a, d, T + 0.17) + polar(a + TAU / 4, d), 0.05, 0.05, WOOD, WOOD_HI)
    if lv:
        # hàng rào cọc, chừa cửa trước
        N, rr = (30, 0.98) if lv == 1 else (32, 1.07)
        for k in range(N):
            a = (k + 0.5) / N * TAU
            if min(a, TAU - a) < 0.28:
                continue
            big = k % 4 == 1
            stake(polar(a, rr), 0.098 if lv == 1 else 0.102, (0.44, 0.54)[lv - 1] * (1.22 if big else rng.uniform(0.88, 1.04)), rng, WOOD, WOOD_HI, polar(a, 0.03))
        for s in (1, -1):
            a0 = [s * (0.32 + (math.pi - 0.36) * k / 8) for k in range(9)]
            pipe([polar(a, rr + 0.075, 0.2) for a in a0], 0.026, lin("#a88a5a"), lin("#f0dcae"), 4)
            q = polar(s * 0.27, rr)
            beam(q, q + Vector((0, 0.5 + 0.06 * lv, 0)), 0.11, 0.11, WOOD_D, WOOD_HI, up=(0, 0, 1))
            lantern(q + Vector((0, 0.60 + 0.06 * lv, 0)))
    else:
        barrel((0.78, 0, 0.30), 0.11, 0.24, lid=WOOD_D)
        for k in range(4):
            q = Vector((0.75 + 0.05 * (k % 2), 0.2, 0.26 + 0.07 * (k // 2)))
            beam(q, q + Vector((0.03 * (k - 1.5), 0.24, 0)), 0.018, 0.018, WOOD_HI, WOOD_HI)
            tuft(R, q + Vector((0.03 * (k - 1.5), 0.2, 0)), q + Vector((0.04 * (k - 1.5), 0.34, 0)), 0.03, 0.012, GRN, GRN_HI, normal=(0, 0, 1))
        lantern((-0.52, 0.42, 0.66))
    # khiên lá và cờ đuôi nheo xanh
    shield(0, d + 0.05, T - 0.05, (0.2, 0.24, 0.28)[lv], GRN, hi=GRN_HI, tilt=0.15)
    if lv:
        # cờ cắm ở góc mái phía sau, ngọn thấp hơn đường quay của nỏ
        e = 0.76
        y = y0 + (T - 0.05 - y0) * (o - e) / (o - d)
        for s in (1, -1):
            flag(corner(O, 4, 2 if s > 0 else 3, e, y), T + 0.33 - y, GRN, GRN_HI, s, 0.34 + 0.06 * lv)
    if lv == 2:
        for s in (1, 3):
            arch(s * TAU / 4, X(0.9) - 0.01, 0.80, 0.13, 0.26, 0.04, WOOD, WOOD_HI, "glow", 0.05, n=2, col=lin("#ff9a2a"))


def crossbow(lv):
    """Nỏ lớn trên bệ xoay; gốc ở trục xoay trên sàn, hướng +z. Cấp 2 hai lớp cánh bọc đồng, cấp 3 cánh lá vàng, mũi tên phép"""
    k = (1.0, 1.12, 1.22)[lv]
    oak, oak_hi = lin("#5c2c14"), lin("#a8592a")
    P = lambda x, y, z: Vector((x * k, y * k, z * k))
    trim, trim_hi = ((IRON, IRON_HI), (lin("#5b6680"), lin("#d5deee")), (GOLD, GOLD_HI))[lv]
    column(R, O, [(0, 0.20 * k), (0.06, 0.20 * k), (0.07, 0.10 * k), (0.20 * k, 0.08 * k)], 8, lambda q, n, c: mix(trim, trim_hi, 0.3 + 0.6 * n.y))
    for s in (1, -1):
        beam(P(s * 0.10, 0.14, -0.04), P(s * 0.10, 0.34, -0.04), 0.045 * k, 0.14 * k, oak, oak_hi, up=(0, 0, 1))
    # báng: nghiêng nhẹ lên trước
    up = Vector((0, 0.10, 1)).normalized()
    o = P(0, 0.33, 0)
    at = lambda x, y, z: o + up * z * k + P(x, y, 0)
    beam(at(0, 0, -0.42), at(0, 0, 0.50), 0.12 * k, 0.11 * k, oak, oak_hi, trim)
    beam(at(0, 0.065, -0.2), at(0, 0.065, 0.50), 0.055 * k, 0.03 * k, trim, trim_hi)
    beam(at(0, -0.06, -0.40), at(0, -0.16, -0.30), 0.06 * k, 0.07 * k, WOOD_D, oak_hi)
    # đầu nỏ bọc kim loại
    beam(at(0, 0.0, 0.36), at(0, 0.0, 0.52), 0.18 * k, 0.16 * k, trim, trim_hi)
    w = (0.56, 0.60, 0.62)[lv]
    for s in (1, -1):
        for j in range(2 if lv else 1):
            zz, yy, ww = 0.46 - 0.12 * j, 0.0 - 0.01 * j, w * (1 - 0.2 * j)
            path = [at(s * 0.05, yy, zz), at(s * ww * 0.45, yy + 0.02, zz + 0.05), at(s * ww * 0.82, yy + 0.02, zz - 0.07), at(s * ww, yy + 0.02, zz - 0.24)]
            lo, hi = (oak, oak_hi) if (lv < 2 and j == 0) else (trim, trim_hi) if lv < 2 else ((GRN, GRN_HI) if j == 0 else (GOLD_D, GOLD_HI))
            loft(R, path, [(0.055 * k, 0.05 * k), (0.06 * k, 0.045 * k), (0.045 * k, 0.035 * k), (0.02 * k, 0.02 * k)], 5 if j == 0 else 4, lambda q, n, c, lo=lo, hi=hi: mix(lo, hi, 0.45 + 0.5 * n.y), smooth=20)
        tip = at(s * w, 0.02, 0.22)
        if lv:
            b = at(s * w * 0.47, 0.02, 0.50)
            loft(R, [b - Vector((s * 0.035, 0, 0)), b + Vector((s * 0.035, 0, 0))], [0.075 * k, 0.075 * k], 6, lambda q, n, c: mix(trim, trim_hi, 0.4 + 0.5 * n.y))
        orb(tip, (0.04 + 0.008 * lv) * k, trim, trim_hi, 5, 4)
        if lv == 2:
            # lá vàng ở đầu cánh
            tuft(R, tip, tip + P(s * 0.16, 0.05, -0.16), 0.065, 0.025, GOLD, GOLD_HI)
            tuft(R, at(s * w * 0.6, 0.04, 0.46), at(s * w * 0.86, 0.1, 0.60), 0.06, 0.025, GOLD, GOLD_HI)
        # dây cung kéo căng về chốt
        beam(tip, at(s * 0.02, 0.10, -0.16), 0.022, 0.022, lin("#e8dcc0"), lin("#fffaf0"))
        # tay quay
        loft(R, [at(s * 0.06, 0, -0.30), at(s * 0.13, 0, -0.30)], [0.075 * k, 0.075 * k], 6, trim)
    # mũi tên
    if lv < 2:
        beam(at(0, 0.115, -0.16), at(0, 0.115, 0.62), 0.04, 0.04, WOOD_HI, lin("#f0cf98"))
        loft(R, [at(0, 0.115, 0.58), at(0, 0.115, 0.64), at(0, 0.115, 0.84)], [0.03, 0.075, 0.004], 4, lambda q, n, c: mix(lin("#8d97ad"), lin("#f4f8ff"), 0.5 + 0.5 * n.y))
        for s in (1, -1):
            tuft(R, at(s * 0.01, 0.12, 0.0), at(s * 0.085, 0.16, -0.2), 0.05, 0.015, GRN, GRN_HI)
    else:
        beam(at(0, 0.125, -0.16), at(0, 0.125, 0.62), 0.05, 0.05, GOLD, GOLD_HI)
        loft(R, [at(0, 0.125, 0.56), at(0, 0.125, 0.66), at(0, 0.125, 0.96)], [0.03, 0.105, 0.004], 4, lambda q, n, c: mix(lin("#25c41a"), lin("#c8ff5a"), 0.5 + 0.5 * n.y), glow=1.0)
        for s in (1, -1):
            tuft(R, at(s * 0.03, 0.125, 0.60), at(s * 0.15, 0.125, 0.50), 0.045, 0.02, GOLD, GOLD_HI)
            tuft(R, at(s * 0.01, 0.13, 0.02), at(s * 0.11, 0.19, -0.22), 0.06, 0.018, GRN, GRN_HI)
        shield(0, (0.53) * k, 0.38 * k, 0.17, GRN, hi=GRN_HI)
    if lv:
        tuft(R, at(0, 0.05, -0.38), at(0, 0.20, -0.52), 0.055, 0.03, trim, trim_hi, normal=(1, 0, 0))


# ───────────── Vạc Độc: xưởng thuốc gỗ đá, vạc sôi, bình thuỷ tinh ─────────────

TOX, TOX_HI = lin("#1fb91a"), lin("#a4f63a")
GLASS, GLASS_HI = lin("#4fb487"), lin("#c4f5dc")


def flask(c, r, neck=0.16, lid=True):
    """Bình cầu: nước độc phát sáng, vai thuỷ tinh nhạt, nút bần"""
    c = Vector(c)
    prof = [(0, 0.45), (0.22, 0.88), (0.70, 1.02), (1.28, 0.86), (1.29, 0.80), (1.5, 0.66), (1.78, 0.30), (1.78 + neck / r, 0.27)]
    column(R, c, [(y * r, q * r) for y, q in prof[:4]], 8, ramp(TOX, TOX_HI, c.y - r * 0.2, c.y + r * 1.15, 0.05), smooth=50, glow=0.95)
    column(R, c, [(y * r, q * r) for y, q in prof[4:]], 8, ramp(GLASS, GLASS_HI, c.y + r, c.y + r * 2, 0.1), smooth=50, glow=0.35)
    y = (1.78 * r + neck)
    skirt(c, 8, [(y - 0.03, r * 0.27), (y - 0.03, r * 0.38), (y + 0.01, r * 0.38), (y + 0.01, r * 0.1)], [GOLD if not lid else GLASS_HI, GOLD_HI])
    if lid:
        column(R, c, [(y, r * 0.25), (y + 0.06, r * 0.28)], 6, WOOD_HI)
    # bọt và vệt sáng trên bình
    m = Faces()
    for a, b, s in ((-0.5, 0.75, 0.2), (-0.35, 1.12, 0.1)):
        d, t = polar(a, 1), polar(a + TAU / 4, 1)
        o = c + d * (r * 1.015) + Vector((0, b * r, 0))
        m.q([o - t * s * r * 0.5, o + t * s * r * 0.5, o + t * s * r * 0.5 + Vector((0, s * r * 1.6, 0)) - d * 0.01, o - t * s * r * 0.5 + Vector((0, s * r * 1.6, 0)) - d * 0.01], SNOW, d)
    m.done(1.0)


def tank(c, r, h, level=0.7):
    """Ống nghiệm lớn: đế và nắp đồng, nước độc phát sáng có bọt"""
    c = Vector(c)
    tone = lambda q, n, _: mix(COP, COP_HI, 0.35 + 0.5 * n.y + 0.2 * n.z)
    column(R, c, [(0, r * 1.3), (0.08, r * 1.3), (0.12, r * 1.05)], 8, tone)
    column(R, c, [(0.1, r), (h * level, r)], 8, ramp(TOX, TOX_HI, c.y - 0.1, c.y + h * level), smooth=50, glow=0.95)
    column(R, c, [(h * level, r * 0.96), (h - 0.09, r * 0.96)], 8, GLASS_HI, smooth=50, glow=0.35)
    column(R, c, [(h - 0.1, r * 1.2), (h - 0.03, r * 1.2), (h, r * 0.8)], 8, tone)
    for a, y in ((0.2, 0.35), (-0.35, 0.55), (0.5, 0.72)):
        orb(c + polar(a, r * 0.97, h * level * y), r * 0.2, TOX_HI, SNOW, 5, 3, glow=1.0)


def cauldron(c, r, lv):
    """Vạc gang: chân, bụng tròn, vành dày, nước độc sôi tràn mép"""
    c = Vector(c)
    G, GH = lin("#23262f"), lin("#6f7a8c")
    tone = lambda q, n, _: mix(G, GH, 0.28 + 0.45 * n.y + 0.25 * n.z - 0.2 * n.x)
    prof = [(0.06, 0.45), (0.22, 0.86), (0.55, 1.05), (0.88, 0.98), (1.0, 0.86)]
    column(R, c, [(y * r, q * r) for y, q in prof], 10, tone, smooth=45)
    rim = (GOLD, GOLD_HI) if lv == 2 else (G, GH)
    skirt(c, 10, [(r, r * 0.86), (r, r * 1.04), (r * 1.14, r * 1.04), (r * 1.14, r * 0.84), (r * 1.02, r * 0.82)], [rim[0], mix(*rim, 0.6), rim[1], rim[0]])
    disc(c, 10, r * 0.84, r * 1.07, TOX, glow=1.0)
    disc(c, 10, r * 0.52, r * 1.085, mix(TOX, TOX_HI, 0.6), 0.3, glow=1.0)
    for x, z, s in ((0.3, 0.25, 0.24), (-0.35, 0.1, 0.17), (0.02, -0.38, 0.2), (-0.12, 0.5, 0.13)):
        orb(c + Vector((x * r, r * 1.09, z * r)), s * r, TOX, TOX_HI * 1.0, 6, 4, glow=1.0)
    # nước độc chảy thành vệt ngoài bụng vạc
    m = Faces()
    for a, w, L in ((0.35, 0.16, 0.62), (-0.55, 0.12, 0.42), (1.5, 0.12, 0.5)):
        d, t = polar(a, 1), polar(a + TAU / 4, r * w)
        A = c + d * r * 1.07 + Vector((0, r * 1.16, 0))
        B = c + d * r * 1.12 + Vector((0, r * (1.0 - L * 0.5), 0))
        C = c + d * r * 1.09 + Vector((0, r * (1.0 - L), 0))
        m.q([A - t, A + t, B + t * 0.8, B - t * 0.8], TOX, d)
        m.q([B - t * 0.8, B + t * 0.8, C], mix(TOX, TOX_HI, 0.6), d)
    m.done(1.0)
    for s in (1, -1):
        q = c + Vector((s * r * 1.06, r * 0.72, 0))
        pipe([q + Vector((0, 0.06, 0)), q + Vector((s * 0.07, 0.02, 0)), q + Vector((s * 0.06, -0.08, 0)), q + Vector((-s * 0.02, -0.1, 0))], 0.022, *rim, 4)
    for k in range(3):
        a = k / 3 * TAU + math.pi
        beam(c + polar(a, r * 0.5, r * 0.3), c + polar(a, r * 0.8, -0.0), 0.06, 0.06, G, GH)


def alchemy(lv):
    rng = random.Random(lv + 31)
    T = TOP["alchemy"][lv]
    S, SH, SE = lin("#5f5a5c"), lin("#aaa29a"), lin("#ddd6c8")
    P, PH = lin("#d9a860"), lin("#fff0c0")
    h = (0.57, 0.57, 0.60)[lv]
    base = (0.26, 0.46, 0.60)[lv]
    out = (0.62, 0.71, 0.78)[lv]
    # tầng đá loe chân
    skirt(O, 4, [(0, out + 0.05), (0.07, out + 0.04), (0.10, out)], [S * 0.8, SE * 0.85])
    nc = 2 + lv
    wall(O, 4, [(0.09 + (base - 0.09) * k / nc, out - 0.05 * k / nc) for k in range(nc + 1)], 4, S, SH, rng)
    skirt(O, 4, [(base, out - 0.05), (base, out), (base + 0.05, out), (base + 0.05, h - 0.1)], [S, SE, SE])
    for k in range(4) if lv else ():
        # đá ốp góc
        q = corner(O, 4, k, out - 0.07, 0)
        for y, w in ((0.09, 0.24), (0.09 + (base - 0.09) / 2, 0.2)):
            brick(q + Vector((0, y, 0)), (w, (base - 0.09) / 2 - 0.01, w), mix(S, SH, 0.35), SE, 0)
    # tầng trát vữa khung gỗ
    wall(O, 4, [(base + 0.04, h - 0.03), ((base + T) / 2, h - 0.03), (T - 0.1, h - 0.03)], 2, P, PH, rng, spread=0.35)
    for x in (1, -1):
        for z in (1, -1):
            beam((x * (h - 0.03), base, z * (h - 0.03)), (x * (h - 0.03), T - 0.04, z * (h - 0.03)), 0.13, 0.13, WOOD_D, WOOD_HI, up=(0, 0, 1))
    for s in range(4):
        a = s * TAU / 4
        side = lambda u, y, o=0.0: polar(a, h + o, y) + polar(a + TAU / 4, u)
        beam(side(-h, T - 0.15, 0.0), side(h, T - 0.15, 0.0), 0.09, 0.11, WOOD_D, WOOD_HI)
        for q in (1, -1):
            beam(side(q * (h - 0.06), base + 0.07, -0.015), side(q * 0.17, T - 0.2, -0.015), 0.05, 0.07, WOOD_D, WOOD)
        for u in (-0.3, 0.3):
            beam(side(u, T - 0.06, -0.1), side(u, T - 0.06, 0.13), 0.08, 0.07)
    # sàn lát đá xanh xám, quanh vạc loang màu độc
    slab = [lin("#8f9a86"), lin("#6f7c70"), lin("#a3ab94"), lin("#7d8a7a")]
    skirt(O, 4, [(T - 0.06, h + 0.02), (T - 0.06, h + 0.07), (T + 0.01, h + 0.07), (T + 0.01, h - 0.07)], [WOOD_D, WOOD, WOOD_HI])
    m, N = Faces(), 4
    for i in range(N):
        for j in range(N):
            w = (h - 0.05) * 2 / N
            x, z = -h + 0.05 + w * i, -h + 0.05 + w * j
            m.q([(x, T + 0.006, z), (x + w, T + 0.006, z), (x + w, T + 0.006, z + w), (x, T + 0.006, z + w)], slab[(i * 3 + j * 2 + rng.randrange(2)) % 4], (0, 1, 0))
    m.done()
    for k in range(4):
        brick(corner(O, 4, k, h, T), (0.17, 0.22, 0.17), mix(S, SH, 0.6), SE)
    for s in range(1, 4):
        a = s * TAU / 4
        beam(polar(a, h + 0.01, T + 0.08) + polar(a + TAU / 4, -h), polar(a, h + 0.01, T + 0.08) + polar(a + TAU / 4, h), 0.08, 0.13, WOOD, WOOD_HI)
    # vạc ở phía trước, người canh đứng sau
    cr = (0.30, 0.33, 0.36)[lv]
    cz = 0.27
    disc((0, 0, cz), 9, cr * 1.28, T + 0.014, mix(TOX, slab[1], 0.35), glow=0.4)
    for k in range(7):
        a = k / 7 * TAU + 0.3
        if abs(math.cos(a)) > 0.95 and math.cos(a) < 0:
            continue
        spike((math.sin(a) * cr * 0.8, T + 0.01, cz + math.cos(a) * cr * 0.8), (math.sin(a) * cr * 1.02, T + 0.2 + 0.05 * (k % 2), cz + math.cos(a) * cr * 1.02), 0.065, TOX, TOX_HI)["glow"] = 1.0
    cauldron((0, T + 0.09, cz), cr, lv)
    rim = T + 0.09 + cr
    # cửa gỗ, cửa sổ tròn sáng xanh
    dx = -0.14 if lv == 0 else -0.24
    arch(0, out - 0.02, 0.0, 0.26, (0.40, 0.40, 0.46)[lv], 0.06, S, SE, depth=0.08, c=(dx, 0, 0))
    for s in (1, 3, 2) if lv == 0 else (0, 1, 3, 2):
        arch(s * TAU / 4, h - 0.03, base + (T - base) * (0.22 if lv else 0.26), 0.17, (0.26, 0.28, 0.32)[lv], 0.045, WOOD, WOOD_HI, "glow", 0.05, n=4, col=TOX)
    if lv:
        # mái hiên lá trên cửa
        ay = 0.60 if lv == 1 else 0.68
        A = lambda u, t: Vector((dx + u, ay - 0.17 * t, out - 0.04 + 0.24 * t))
        m = Faces()
        for i in range(2):
            for j in range(4):
                u0, u1 = -0.26 + 0.13 * j, -0.13 + 0.13 * j
                t1, t0 = 1 - i * 0.45, 1 - i * 0.45 - 0.55
                up = Vector((0, 0.03 + 0.02 * i, 0))
                m.q([A(u0, t0) + up, A(u1, t0) + up, A(u1, t1) + up, A((u0 + u1) / 2, t1 + 0.2) + up, A(u0, t1) + up], mix(LEAF, LEAF_HI, rng.uniform(0.2, 0.9)), (0, 1, 1))
        m.q([A(-0.26, 0), A(0.26, 0), A(0.26, 1), A(-0.26, 1)], LEAF * 0.4, (0, -1, 0))
        m.done()
        for u in (-0.24, 0.24):
            beam(A(u, 1), (dx + u, 0.26, out), 0.045, 0.045)
    # bình và ống đồng, mỗi cấp thêm một nhánh
    fr = (0.19, 0.195, 0.205)[lv]
    fx, fz = ((0.44, 0.70), (0.47, 0.78), (0.48, 0.88))[lv]
    column(R, (fx, 0, fz), [(0, fr * 0.8), (0.05, fr * 0.7)], 7, COP_HI * 0.8)
    flask((fx, 0.05, fz), fr, 0.10, lid=False)
    ty = 0.05 + fr * 1.78 + 0.10
    pipe([(cr * 0.9, rim - 0.06, cz + 0.02), (fx - 0.10, rim - 0.02, cz + 0.12), (fx - 0.02, rim - 0.07, fz - 0.12), (fx, rim - 0.2, fz), (fx, ty - 0.02, fz)], 0.048, sides=6)
    for y in (ty + 0.04,) if lv == 0 else (ty + 0.04, rim - 0.28):
        skirt((fx, 0, fz), 7, [(y, 0.045), (y, 0.08), (y + 0.07, 0.08), (y + 0.07, 0.03)], [GOLD, GOLD_HI])
    if lv == 0:
        barrel((-0.46, 0, 0.73), 0.12, 0.26, lid=TOX)
        return
    # ống nghiệm lớn bên trái
    tx, tz, th = (-out - 0.15, 0.20, 1.12) if lv == 1 else (-out - 0.16, 0.26, 1.42)
    tank((tx, 0, tz), 0.135, th)
    y = th - 0.02
    pipe([(tx, y, tz), (tx, y + 0.12, tz), (tx + 0.07, y + 0.2, tz), (tx + 0.24, y + 0.21, tz), (-cr * 0.9, rim, cz)], 0.045, sides=6)
    # ống chạy dọc vách phải
    if lv == 1:
        pipe([(out - 0.02, 0.36, -0.25), (out + 0.06, 0.42, -0.25), (out + 0.06, T - 0.34, -0.25), (h - 0.04, T - 0.26, -0.25)], 0.05, sides=6)
        flask((out + 0.14, 0.02, 0.1), 0.155, 0.08)
        barrel((-0.60, 0, 0.78), 0.1, 0.2, lid=TOX)
        return
    pipe([(out - 0.02, 0.3, -0.3), (out + 0.07, 0.38, -0.3), (out + 0.07, T + 0.22, -0.3), (out - 0.02, T + 0.33, -0.3), (h - 0.02, T + 0.33, -0.3), (h - 0.09, T + 0.24, -0.3), (h - 0.09, T, -0.3)], 0.055, sides=6)
    for y in (0.62, T + 0.04):
        skirt((out + 0.07, 0, -0.3), 7, [(y, 0.05), (y, 0.09), (y + 0.08, 0.09), (y + 0.08, 0.03)], [GOLD, GOLD_HI])
    tank((out + 0.15, 0, 0.20), 0.125, 0.98)
    pipe([(out + 0.15, 0.96, 0.2), (out + 0.15, 1.08, 0.2), (out + 0.07, 1.15, 0.2), (h - 0.05, 1.16, 0.2)], 0.04, sides=6)
    flask((-0.60, 0.02, 0.88), 0.14, 0.07)
    # nồi chưng đồng phía sau
    column(R, (-out - 0.14, 0, -0.38), [(0, 0.14), (0.1, 0.2), (0.3, 0.2), (0.42, 0.12), (0.5, 0.07), (0.6, 0.09), (0.66, 0.03)], 8, lambda q, n, c: mix(COP, COP_HI, 0.35 + 0.5 * n.y + 0.2 * n.z), smooth=45)


# ───────────── Trại Lính: đồn đá xám, cờ xanh ─────────────

GRY, GRY_HI, GRY_E = lin("#646d80"), lin("#b9c2d0"), lin("#e6ebf3")
NAVY, NAVY_HI = lin("#1d4fb4"), lin("#5fa2ff")


def target(c, r, yaw):
    """Bia tập bắn ba vòng trên giá gỗ"""
    c, d, t = Vector(c), polar(yaw, 1), polar(yaw + TAU / 4, 1)
    for s in (1, -1):
        beam(c + t * s * r * 0.5 - d * 0.04 + Vector((0, 0.0, 0)), c - d * 0.03 + t * s * r * 0.2 + Vector((0, 0.12 + r * 1.5, 0)), 0.04, 0.04)
    beam(c - d * 0.22, c - d * 0.03 + Vector((0, 0.12 + r * 1.3, 0)), 0.04, 0.04)
    o = c + Vector((0, 0.12 + r, 0)) + d * 0.02
    loft(R, [o - d * 0.03, o + d * 0.03], [r, r], 10, lin("#e8c88a"))
    for i, (q, g) in enumerate(((0.92, lin("#e23b2e")), (0.66, lin("#fff6e6")), (0.40, lin("#e23b2e")), (0.16, lin("#ffe066")))):
        m = Faces()
        m.q([o + d * (0.036 + 0.006 * i) + t * math.cos(k / 10 * TAU) * r * q + Vector((0, math.sin(k / 10 * TAU) * r * q, 0)) for k in range(10)], g, d)
        m.done()


def rack(c, yaw, n=3):
    """Giá vũ khí: thanh gỗ, giáo và kiếm dựng"""
    c, d, t = Vector(c), polar(yaw, 1), polar(yaw + TAU / 4, 1)
    w = 0.07 * n
    for s in (1, -1):
        beam(c + t * s * w, c + t * s * w + Vector((0, 0.3, 0)), 0.045, 0.045, WOOD, WOOD_HI, up=tuple(d))
    beam(c - t * w * 1.2 + Vector((0, 0.26, 0)), c + t * w * 1.2 + Vector((0, 0.26, 0)), 0.04, 0.045)
    for k in range(n):
        u = (k - (n - 1) / 2) * 0.13
        a, b = c + t * u + d * 0.10, c + t * u * 1.1 + d * 0.01 + Vector((0, 0.44, 0))
        if k % 2:
            beam(a, a.lerp(b, 0.3), 0.03, 0.03, WOOD_D, WOOD)
            beam(a.lerp(b, 0.3) - t * 0.05, a.lerp(b, 0.3) + t * 0.05, 0.03, 0.03, GOLD, GOLD_HI)
            loft(R, [a.lerp(b, 0.3), a.lerp(b, 0.85), b], [(0.03, 0.012), (0.028, 0.012), (0.003, 0.003)], 4, lambda q, n, c: mix(lin("#9aa6bd"), SNOW, 0.5 + 0.5 * n.z), up=tuple(d))
        else:
            beam(a, b, 0.025, 0.025, WOOD, WOOD_HI)
            loft(R, [b, b.lerp(a, -0.06), b.lerp(a, -0.28)], [0.015, 0.042, 0.003], 4, lambda q, n, c: mix(lin("#9aa6bd"), SNOW, 0.5 + 0.5 * n.z))


def dummy(c, yaw):
    """Người rơm tập đánh"""
    c, t = Vector(c), polar(yaw + TAU / 4, 1)
    beam(c, c + Vector((0, 0.3, 0)), 0.05, 0.05)
    STRAW, SH = lin("#c98f3a"), lin("#ffdf8c")
    column(R, c, [(0.16, 0.07), (0.28, 0.095), (0.36, 0.06)], 6, ramp(STRAW, SH, c.y + 0.1, c.y + 0.4))
    beam(c - t * 0.17 + Vector((0, 0.31, 0)), c + t * 0.17 + Vector((0, 0.31, 0)), 0.055, 0.055, STRAW, SH)
    orb(c + Vector((0, 0.44, 0)), 0.075, STRAW, SH, 6, 4)


def barracks(lv):
    rng = random.Random(lv + 41)
    T = TOP["barracks"][lv]
    S, SH, SE = GRY, GRY_HI, GRY_E
    merlon = mix(S, SH, 0.8)
    h, H = ((0.61, 0.66), (0.68, 0.56), (0.74, 0.66))[lv]
    skirt(O, 4, [(0, h + 0.06), (0.09, h + 0.04), (0.12, h)], [S * 0.85, SE * 0.85])
    wall(O, 4, [(0.11 + (H - 0.11) * k / 4, h - 0.03 * k / 4) for k in range(5)], 4, S, SH, rng)
    skirt(O, 4, [(H, h - 0.03), (H + 0.05, h + 0.03), (H + 0.12, h + 0.03), (H + 0.12, h - 0.14), (H - 0.02, h - 0.14)], [S * 0.7, SE, SE, S])
    # sân gỗ bên trong
    planks(O, 4, h - 0.12, H + 0.02, 7, [WOOD_HI, WOOD_HI * 0.75, WOOD_HI * 0.9, WOOD_HI * 0.68])
    crown4(O, h - 0.055, H + 0.11, 5 if lv == 0 else 6, (0.18, 0.16, 0.15) if lv == 0 else (0.15, 0.14, 0.13), merlon, SE, lv > 0)
    if lv == 0:
        # trụ góc vuông nhô lên
        for x in (1, -1):
            for z in (1, -1):
                c = (x * (h - 0.06), 0, z * (h - 0.06))
                wall(c, 4, [(0, 0.15), (0.22, 0.14), (0.44, 0.13), (0.66, 0.13), (0.84, 0.13)], 1, S, SH, rng)
                skirt(c, 4, [(0.84, 0.13), (0.87, 0.165), (0.93, 0.165), (0.93, 0.0)], [S, SE, SE])
                for i in (1, -1):
                    for j in (1, -1):
                        brick((c[0] + i * 0.105, 0.93, c[2] + j * 0.105), (0.10, 0.09, 0.10), merlon, SE, 0, 0.02)
    else:
        e, tr, th = ((0.60, 0.165, 0.86), (0.655, 0.185, 1.08))[lv - 1]
        for x in (1, -1):
            for z in (1, -1):
                if lv == 1:
                    c = (x * e, 0, z * e)
                    wall(c, 4, [(0, 0.17), (0.2, 0.16), (0.4, 0.155), (0.6, 0.15), (0.78, 0.15)], 1, S, SH, rng)
                    skirt(c, 4, [(0.78, 0.15), (0.81, 0.19), (0.87, 0.19), (0.87, 0.0)], [S, SE, mix(S, SH, 0.5)])
                    for i in (1, -1):
                        for j in (1, -1):
                            brick((c[0] + i * 0.125, 0.87, c[2] + j * 0.125), (0.11, 0.1, 0.11), merlon, SE, 0, 0.02)
                else:
                    turret(x * e, z * e, tr, th, rng, S, SH, SE, "crown", n=8, band=GOLD)
        # tháp chính lùi về sau
        k, kz, t0 = ((0.34, -0.16, 0.5), (0.36, -0.16, 0.6))[lv - 1]
        C = (0, 0, kz)
        nc = 4 if lv == 1 else 5
        wall(C, 4, [(t0 + (T - 0.2 - t0) * i / nc, k + 0.03 - 0.03 * i / nc) for i in range(nc + 1)], 2, S, SH, rng)
        skirt(C, 4, [(T - 0.2, k), (T - 0.13, k + 0.08), (T, k + 0.08), (T, k - 0.06), (T - 0.08, k - 0.06)], [S * 0.7, merlon, SE, S])
        planks(C, 4, k - 0.04, T - 0.07, 4, [WOOD_HI, WOOD_HI * 0.75])
        crown4(C, k + 0.015, T - 0.01, 4, (0.15, 0.15, 0.12), merlon, SE)
        arch(0, k + 0.02, H + 0.04, 0.2, 0.34, 0.05, S, SE, c=C, depth=0.06)
        for s in (1, -1):
            arch(s * TAU / 4, k + 0.01, H + 0.22, 0.1, 0.24, 0.035, S, SE, "glow", 0.05, C, lin("#ffb03a"), 2)
        for a in (0,) if lv == 1 else (TAU / 4, -TAU / 4):
            banner(a, k + 0.085, T - 0.02, 0.12, 0.34, NAVY, C, NAVY_HI)
        if lv == 2:
            shield(0, k + 0.085, T - 0.12, 0.28, NAVY, C, NAVY_HI)
            skirt(C, 4, [(T - 0.52, k + 0.01), (T - 0.52, k + 0.04), (T - 0.46, k + 0.04), (T - 0.46, k)], [GOLD, GOLD_HI])
    # cổng vòm có song, huy hiệu
    gz = h - 0.01
    if lv == 2:
        wall((0, 0, 0.58), 4, [(0, 0.30), (0.22, 0.30), (0.44, 0.30), (0.64, 0.30), (0.84, 0.30)], 2, S, SH, rng)
        skirt((0, 0, 0.58), 4, [(0.84, 0.30), (0.88, 0.34), (0.94, 0.34), (0.94, 0.2)], [SE, SE, SE])
        planks((0, 0, 0.58), 4, 0.25, 0.945, 4, [WOOD_HI, WOOD_HI * 0.75])
        for x in (-0.26, 0, 0.26):
            brick((x, 0.94, 0.86), (0.14, 0.13, 0.12), merlon, SE)
        gz = 0.88
    w, gh = ((0.32, 0.46), (0.32, 0.42), (0.34, 0.48))[lv]
    arch(0, gz, 0.0, w, gh, 0.085, S, SE, "wood" if lv == 0 else "bars", 0.09)
    shield(0, gz + 0.03, gh + (0.22, 0.19, 0.24)[lv], (0.24, 0.22, 0.26)[lv], NAVY, hi=NAVY_HI)
    steps(0, gz + 0.1, 0.44, 1, S, SE)
    for s in (1, -1):
        if lv == 0:
            banner(s * TAU / 4, h - 0.01, 0.64, 0.14, 0.42, NAVY, hi=NAVY_HI)
        banner(0, h - 0.01 if lv < 2 else 0.655 + 0.19, (0.64, 0.58, 0.86)[lv], (0.085, 0.085, 0.085)[lv], (0.4, 0.38, 0.5)[lv], NAVY, (s * (0.345, 0.345, 0.655)[lv], 0, 0), NAVY_HI)
        if lv:
            banner(s * TAU / 4, h - 0.01, 0.6 if lv == 1 else 0.68, 0.14, 0.4, NAVY, hi=NAVY_HI)
    # bia tập, giá vũ khí, người rơm quanh đồn
    target(((0.55, 0, 0.75), (0.55, 0, 0.80), (1.0, 0, 0.34))[lv], 0.14, (0.35, 0.35, 0.9)[lv])
    rack(((-0.52, 0, 0.74), (-0.52, 0, 0.80), (-0.98, 0, 0.28))[lv], (-0.25, -0.25, -0.9)[lv], 3)
    if lv == 0:
        # thảm huy hiệu trên mái: nhìn từ trên cao vẫn nhận ra trại lính
        m, y = Faces(), H + 0.03
        for i, (q, g) in enumerate(((0.40, GOLD), (0.345, NAVY), (0.17, GOLD_HI), (0.10, NAVY_HI))):
            m.q([polar(k * TAU / 4, q, y + 0.007 * i) for k in range(4)], g, (0, 1, 0))
        m.done()
        for x, z, q in ((-0.33, -0.33, 0.17), (0.33, -0.35, 0.14)):
            brick((x, H + 0.02, z), (q, q, q), WOOD, WOOD_HI, 0.2)
    if lv == 2:
        dummy((1.05, 0, -0.2), 0.9)
    if lv == 1:
        flag((0, T - 0.08, kz - 0.2), 0.95, NAVY, NAVY_HI, 1, 0.5)
    if lv == 2:
        flag((0, T - 0.08, kz - 0.15), 1.1, NAVY, NAVY_HI, 1, 0.62)
        for s in (1, -1):
            flag((s * e, th - 0.02, e * (1 if s < 0 else -1)), 0.62, NAVY, NAVY_HI, s, 0.36)


# ───────────── xuất tệp, ảnh xem trước, ảnh thẻ ─────────────

KINDS = dict(cannon=cannon, tesla=tesla, frost=frost, archer=archer, alchemy=alchemy, barracks=barracks)
HEADS = dict(cannon=("phao-dau", cannon_head), archer=("no-dau", crossbow))


def moved(ps, at):
    for p in ps:
        p["v"] = [v + Vector(at) for v in p["v"]]


def person(kind, T):
    """Người canh giả cao 1,1 để xem chỗ đứng (chỉ có trong ảnh xem trước)"""
    if kind == "barracks":
        return
    z = dict(cannon=-0.46, archer=-0.46, alchemy=-0.35).get(kind, 0)
    g = lin("#b9b2c4")
    column(R, (0, T, z), [(0, 0.15), (0.45, 0.2), (0.55, 0.12)], 8, g)
    orb((0, T + 0.8, z), 0.29, g, g * 1.2, 10, 7)


def charm(kind, T):
    """Quả cầu sét / pha lê bay mà game tự vẽ; ảnh thẻ không có người canh nên đặt thấp hơn"""
    if kind == "tesla":
        orb((0, T + 0.62, 0), 0.27, VIO, lin("#e9c2ff"), 9, 7, glow=1.0)
        for a in (TAU / 4, -TAU / 4, math.pi):
            p, q = Vector((0, T + 0.62, 0)), polar(a, 0.58, T + 0.98)
            pipe([p, p.lerp(q, 0.4) + Vector((0, 0.09, 0)), p.lerp(q, 0.65) - Vector((0, 0.05, 0)), q], [0.04, 0.035, 0.03, 0.012], VIO_HI, SNOW, 4, 0, 1.0)
    if kind == "frost":
        shard((0, T + 0.55, 0), (0, -1, 0), 0.17, 0.34, ICE, ICE_HI, random.Random(1), 6, 0.6, 0.02)
        shard((0, T + 0.55, 0), (0, 1, 0), 0.17, 0.5, lin("#39b6f6"), SNOW, random.Random(1), 6, 0.6, 0.02)


def whole(kind, lv, crew=False, card=False):
    """Tháp + đầu xoay đặt đúng chỗ như trong game"""
    parts.clear()
    KINDS[kind](lv)
    if kind in HEADS:
        n = len(parts)
        HEADS[kind][1](lv)
        moved(parts[n:], (0, TOP[kind][lv] + 0.03, 0.24))
    if crew:
        person(kind, TOP[kind][lv])
    if card:
        charm(kind, TOP[kind][lv])
    P, N, C, G, J, I = corners(parts, reach=0.4, floor=0.45, n_rays=24)
    return dict(P=P, N=N, C=C, G=G, J=[0] * len(P), I=I, joints=[("root", None, O)])


def photo(path, geo, views, size, scale, center, clear=False):
    """Như shoot() nhưng ẩn mặt sau (giống game), có nền trong suốt và thêm đèn cho ảnh thẻ"""
    shoot(path, [(geo, {})], [], size, scale, center)
    sc = bpy.context.scene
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
        if want(kind):
            tmp = os.path.join(SHOTS or OUT, f"thap-{kind}")
            photo(tmp, whole(kind, 1, card=True), [("the", 0.45, 0.6)], 640, 3, O, True)
            subprocess.run(["python3", "-I", "-c", WEBP, f"{tmp}-the.png", os.path.join(OUT, f"thap-{kind}.webp")], check=True, env=env)
            if not SHOTS:
                os.remove(f"{tmp}-the.png")
else:
    JOBS = [(f"{k}-{i + 1}", k, i, f, dict(height=2.6, top=TOP[k][i])) for k, f in KINDS.items() for i in range(3)]
    JOBS += [(f"{n}-{i + 1}", None, i, f, dict(height=1.1)) for n, f in HEADS.values() for i in range(3)]
    for name, kind, i, make, extra in JOBS:
        if not want(name):
            continue
        parts.clear()
        make(i)
        pts = [v for p in parts for v in p["v"]]
        geo = save(os.path.join(OUT, name + ".glb"), name, parts, None, None, extra, reach=0.4, floor=0.45)
        low = [math.hypot(v.x, v.z) for v in pts if v.y < 0.5]
        print(f"  cao {max(v.y for v in pts):.2f}, đáy {min(v.y for v in pts):.2f}, bán kính chân {max(low):.2f}")
        if SHOTS:
            crew = os.environ.get("NGUOI") == "1"
            if kind:
                photo(os.path.join(SHOTS, name), whole(kind, i, crew), [("a", 0.4, 0.62), ("g", 0.4, 0.85)], 420, 3.7, (0, 1.3, 0))
            else:
                photo(os.path.join(SHOTS, name), geo, [("a", 0.6, 0.6), ("g", 0.4, 0.85)], 420, 1.9, (0, 0.3, 0.15))
