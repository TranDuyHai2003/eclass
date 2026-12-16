"""
Dựng lâu đài hai phe cho chế độ đối kháng Đấu Pha Lê bằng Blender chạy nền (docs/ai-reviews/phao-dai-doi-khang/PLAN.md). Thiết kế riêng của dự án.
Nhà Xanh: đá trắng ngà, tháp TRÒN mái nón lam viền vàng, dáng vươn cao. Nhà Đỏ: đá nâu sẫm, khối VUÔNG thót dần, mái cong đỏ son vểnh góc, sừng sắt đen.
Mỗi phe ba bậc theo cấp lâu đài (1–2, 3–4, 5). Gốc toạ độ ở giữa chân đế, mặt trước hướng +z như canh/castle-*, chân đế vừa hình tròn bán kính 1,6.

  blender -b --python-use-system-env --python scripts/phao-dai-nha.py -- public/games/phao-dai/canh [tên,tên…]
"""
import math
import os
import random
import sys

import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from phao_dai_blender import Clay, add, ball, block, chisel, closed, column, crystal, lin, loft, mix, parts, plate, rock, save, soften, tuft  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1 :]
OUT = ARGS[0]
ONLY = ARGS[1].split(",") if len(ARGS) > 1 else None
R = "root"
TAU = math.tau
LIGHT = Vector((-0.35, 0.75, 0.55)).normalized()

GOLD, GOLD_D = lin("#ffcf4d"), lin("#b8741a")
WOOD, WOOD_D = lin("#b5793f"), lin("#5e371d")
WARM = lin("#ffd873")


class Style:
    """Bảng màu một phe"""

    def __init__(s, wall, wall_hi, wall_lo, roof, roof_hi, roof_lo, trim, trim_lo, flag, flag_lo, gem, gem_hi, window):
        s.wall, s.hi, s.lo, s.roof, s.roof_hi, s.roof_lo = wall, wall_hi, wall_lo, roof, roof_hi, roof_lo
        s.trim, s.trim_lo, s.flag, s.flag_lo, s.gem, s.gem_hi, s.window = trim, trim_lo, flag, flag_lo, gem, gem_hi, window
        s.top = 3.0  # độ cao coi là sáng hết cỡ, đặt lại theo từng bậc

    def stone(s, v, n, q):
        """Bóng tự vẽ trên đá: chân tối và lạnh, trên sáng và ấm, mặt hướng nắng sáng hơn"""
        k = min(1, max(0, v.y / s.top))
        k = 0.74 + 0.38 * (k * (2 - k)) + 0.17 * n.dot(LIGHT)
        return q * k * (np.array([0.96, 0.97, 1.06]) + np.array([0.07, 0.04, -0.07]) * min(1, v.y / s.top + 0.3 * n.y))


BLUE = Style(lin("#efe3c9"), lin("#fffaf0"), lin("#a99b8c"), lin("#2d6fd6"), lin("#7cc4ff"), lin("#173a8c"), GOLD, GOLD_D, lin("#2f7bf0"), lin("#173f9e"), lin("#2fc3ff"), lin("#e2fbff"), WARM)
RED = Style(lin("#83604f"), lin("#b98c70"), lin("#49342f"), lin("#c8301f"), lin("#ff7a45"), lin("#6e1418"), lin("#4a4650"), lin("#1d1a22"), lin("#e0291f"), lin("#7d1016"), lin("#e81c24"), lin("#ff9a86"), lin("#ff9a2e"))


# ───────────── khối dùng chung ─────────────


def sleek(p, lo, hi):
    return soften(p, lambda v, n, c: mix(lo, hi, 0.5 + 0.55 * n.dot(LIGHT)))


def stone(st, c, size, col=None, bevel=0.022, rot=(0, 0, 0), taper=1.0, edge=0.55):
    """Khối đá đẽo vát cạnh mềm"""
    col = st.wall if col is None else col
    p = block(R, c, size, col, mix(col, st.hi, edge), bevel, rot, taper)
    p["tone"] = st.stone
    return chisel(p) if bevel else p


def chunk(st, c, size, col=None, rot=(0, 0, 0), out=None):
    """Khối nhỏ (lỗ châu mai, gạch vòm): không vát, bỏ mặt khuất, mặt ngửa sáng như cạnh bo. out = hướng nhìn thấy (bỏ mặt đối diện thay cho mặt đáy)"""
    p = block(R, c, size, st.hi if col is None else col, bevel=0, rot=rot)
    hide = Vector(out) * -1 if out is not None else Vector((0, -1, 0))
    keep = []
    for f, k in zip(p["f"], p["c"]):
        n = (p["v"][f[1]] - p["v"][f[0]]).cross(p["v"][f[2]] - p["v"][f[0]]).normalized()
        if n.dot(hide) < 0.7:
            keep.append((f, np.clip(k * (1.10 if n.y > 0.5 else 0.94), 0, 1)))
    p["f"], p["c"] = [f for f, _ in keep], [k for _, k in keep]
    # dùng chung đỉnh cho các mặt: nhẹ file, khối nhỏ trông như bo tròn
    return soften(p, st.stone)


def shrink(n0, k):
    """Thu phần công trình (không thu nền) để mái đua không vượt quá sân nhà"""
    for p in parts[n0:]:
        for v in p["v"]:
            v.x *= k
            v.z *= k


def brick(st, c, w, h, a, rng, out=0.022):
    """Viên gạch nhô khỏi tường: chỉ giữ mặt trước và bốn cạnh, quay theo hướng a"""
    d, s = Vector((math.sin(a), 0, math.cos(a))), Vector((math.cos(a), 0, -math.sin(a)))
    c = Vector(c)
    b = 0.012
    up = Vector((0, 1, 0))
    v = [c + s * x * w / 2 + up * y * h / 2 - d * 0.01 for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    v += [c + s * x * (w / 2 - b) + up * y * (h / 2 - b) + d * out for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    f = [[4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]
    col = mix(mix(st.wall, st.lo, 0.35), st.hi, rng.uniform(0.0, 0.75))
    soften(add(R, "stone", v, f, [col, col * 0.75, col, col * 1.1, col]), st.stone)


def mound(st, r, h, grass, grass_hi, tris=260, seed=3, front=True):
    """Nền: gò đất cỏ thấp, mép lượn, ốp vài phiến đá"""
    rng = random.Random(seed)
    v, f, vc = [], [], []
    N = 22
    rings = [(0.0, 1.0), (0.45, 0.985), (0.85, 0.93), (1.0, 0.84)]
    wob = [1 - 0.055 * (0.5 + 0.5 * math.sin(i * 1.9 + seed)) - 0.03 * rng.random() for i in range(N)]
    for y, k in rings:
        for i in range(N):
            a = i / N * TAU
            q = r * k * wob[i]
            v.append(Vector((math.sin(a) * q, h * y, math.cos(a) * q)))
    v.append(Vector((0, h, 0)))
    for j in range(3):
        for i in range(N):
            i2 = (i + 1) % N
            f.append([j * N + i, j * N + i2, (j + 1) * N + i2, (j + 1) * N + i])
    for i in range(N):
        f.append([3 * N + i, 3 * N + (i + 1) % N, 4 * N])
    p = add(R, "stone", v, f, [grass] * len(f))
    soften(p, lambda q, n, c: mix(grass * 0.55, mix(grass, grass_hi, 0.5 + 0.5 * math.sin(q.x * 5 + q.z * 4)), q.y / h * 0.9 + 0.1))
    for i in range(5):
        a = 0.62 + i / 5 * (TAU - 0.6)
        if math.cos(a) > 0.86:
            continue
        k = rng.uniform(0.80, 0.90)
        q = rock(R, (math.sin(a) * r * k, h * 0.55, math.cos(a) * r * k), (rng.uniform(0.13, 0.2), rng.uniform(0.10, 0.15), rng.uniform(0.11, 0.16)), 9, seed * 10 + i, 0.014, rot=(0, a, 0), base=mix(st.wall, st.lo, 0.5), edge=mix(st.wall, st.hi, 0.4), flat_y=0.0)
        q["tone"] = st.stone
        chisel(q)


def path(st, z0, z1, w, y, n=3):
    """Bậc thềm và lối đi trước cổng"""
    for k in range(n):
        t = k / max(1, n - 1)
        stone(st, (0.02 * (-1) ** k, y * (1 - t * 0.72), z0 + (z1 - z0) * t), (w * (0.86 + 0.16 * t), 0.085, (z1 - z0) / max(1, n - 1) * 0.95), st.wall if k % 2 else mix(st.wall, st.hi, 0.5), 0.02)


def roof(st, at, h, ring, layers=3, trim=True, stripes=2):
    """
    Mái lợp nhiều lớp ngói chồng mí: ring(t) → vòng điểm (t = 0 mép mái, 1 = đỉnh), tương đối với `at`.
    Mỗi lớp loe ra một chút so với lớp trên nên mép ngói in bóng thành từng hàng.
    """
    at = Vector(at)
    n = len(ring(0))
    for j in range(layers):
        t0, t1 = j / layers, (j + 1) / layers
        lo = [at + Vector((p.x * 1.05, p.y - 0.018, p.z * 1.05)) for p in ring(t0)]
        hi = [at + p for p in ring(t1)]
        inner = [at + Vector((p.x * 0.93, p.y - 0.005, p.z * 0.93)) for p in ring(t0)]
        v = inner + lo + hi
        f, c = [], []
        for i in range(n):
            i2 = (i + 1) % n
            stripe = 0.94 if (i // stripes) % 2 else 1.05
            for b in range(2):
                f.append([b * n + i, b * n + i2, (b + 1) * n + i2, (b + 1) * n + i])
                c.append(st.roof_lo * 0.7 if b == 0 else mix(st.roof, st.roof_hi, j / layers * 0.55) * stripe)
        p = add(R, "stone", v, f, c)
        p["vn"] = soften(dict(v=v, f=f, c=c))["vn"]
        # từng hàng ngói: mép sáng, chân hàng trên tối lại
        y0, y1 = (sum(q.y for q in k) / n for k in (lo, hi))
        p["tone"] = lambda q, m, col, y0=y0, y1=y1: col * (0.92 + 0.26 * m.dot(LIGHT) - 0.30 * min(1, max(0, (q.y - y0) / (y1 - y0))))
    if (ring(1)[0] - ring(1)[n // 2]).length > 0.05:
        add(R, "stone", [at + p for p in ring(1)], [list(range(n))], [st.roof_hi * 0.9])
    if trim:
        # nắp đáy mái
        base = [at + Vector((p.x * 0.96, p.y - 0.010, p.z * 0.96)) for p in ring(0)]
        add(R, "stone", base, [list(range(n))[::-1]], [st.roof_lo * 0.45])
    if trim:
        band([at + Vector((p.x * 1.06, p.y - 0.026, p.z * 1.06)) for p in ring(0)], 0.026, st.trim_lo, st.trim)


def band(pts, r, lo, hi, sides=3):
    """Nẹp tròn khép kín chạy qua các điểm"""
    N = len(pts)
    mid = sum(pts, Vector()) / N
    v, f = [], []
    for i, p in enumerate(pts):
        t = (pts[(i + 1) % N] - pts[i - 1]).normalized()
        a = p - mid
        a = (a - t * a.dot(t)).normalized()
        b = t.cross(a)
        for k in range(sides):
            w = (k + 0.5) / sides * TAU
            v.append(p + a * math.cos(w) * r + b * math.sin(w) * r)
    for i in range(N):
        for k in range(sides):
            f.append([i * sides + k, i * sides + (k + 1) % sides, (i + 1) % N * sides + (k + 1) % sides, (i + 1) % N * sides + k])
    sleek(closed(add(R, "stone", v, f, [np.zeros(3)] * len(f))), lo, hi)


def cone(r, h, n=12, flare=1.55):
    """Vòng mái nón cong loe"""
    def ring(t):
        q = r * (1 - t) ** flare * 0.78 + r * (1 - t) * 0.22 + 0.012
        return [Vector((math.sin(i / n * TAU) * q, h * t, math.cos(i / n * TAU) * q)) for i in range(n)]

    return ring


def hip(w, d, h, lift=0.16, flare=1.7, top=0.10, turn=0.0):
    """Vòng mái vuông, mặt mái võng xuống, bốn góc vểnh"""
    def ring(t):
        k = (1 - t) ** flare * 0.72 + (1 - t) * 0.28
        k = top + (1 - top) * k
        out = []
        for x, z in ((-1, 1), (0, 1), (1, 1), (1, 0), (1, -1), (0, -1), (-1, -1), (-1, 0)):
            corner = abs(x) == 1 and abs(z) == 1
            ext = 1 + (0.10 * (1 - t) ** 2 if corner else 0)
            p = Vector((x * w / 2 * k * ext, h * t + (lift * (1 - t) ** 3 if corner else 0), z * d / 2 * k * ext))
            out.append(Vector((p.x * math.cos(turn) + p.z * math.sin(turn), p.y, -p.x * math.sin(turn) + p.z * math.cos(turn))))
        return out

    return ring


def arch(c, a, w, h, col, depth=0.03, glow=0.0, n=5, hi=None):
    """Tấm hình vòm (cửa, cửa sổ) đặt ở c, quay mặt theo hướng a"""
    d, s = Vector((math.sin(a), 0, math.cos(a))), Vector((math.cos(a), 0, -math.sin(a)))
    c = Vector(c)
    pts = [(-w / 2, -h / 2), (w / 2, -h / 2)] + [(math.cos(k / (n - 1) * math.pi) * w / 2, h / 2 - w / 2 + math.sin(k / (n - 1) * math.pi) * w / 2) for k in range(n)]
    N = len(pts)
    v = [c + s * x + Vector((0, y, 0)) + d * depth for x, y in pts] + [c + s * x + Vector((0, y, 0)) - d * 0.02 for x, y in pts]
    f = [list(range(N))] + [[i + N, (i + 1) % N + N, (i + 1) % N, i] for i in range(N)]
    p = add(R, "stone", v, f, [col] + [col * 0.8] * N)
    p["glow"] = glow
    p["tone"] = lambda q, n_, k: mix(k, hi if hi is not None else k * 1.15, (q.y - c.y) / h + 0.5)
    return p


def window(st, c, a, w=0.13, h=0.26, sill=True):
    """Cửa sổ vòm sáng đèn, khung đá, bậu cửa"""
    d = Vector((math.sin(a), 0, math.cos(a)))
    c = Vector(c)
    arch(c, a, w * 1.65, h * 1.32, mix(st.lo, st.trim_lo, 0.25) * 0.85, 0.028)
    arch(c - Vector((0, 0.005, 0)), a, w, h, st.window * 0.85, 0.040, 1.0, hi=mix(st.window, np.ones(3), 0.55))
    if sill:
        chunk(st, c + d * 0.035 - Vector((0, h * 0.72, 0)), (w * 2.0, 0.045, 0.075), rot=(0, a, 0))


def banner(st, c, a, w, h, emblem=True):
    """Cờ rủ treo tường, đuôi én, huy hiệu"""
    d, s = Vector((math.sin(a), 0, math.cos(a))), Vector((math.cos(a), 0, -math.sin(a)))
    c = Vector(c)
    at = lambda x, y, z: c + s * x + Vector((0, y, 0)) + d * z
    grid = [(y, z) for y, z in ((0, 0.02), (-0.35, 0.045), (-0.7, 0.025), (-0.86, 0.04))]
    v = [at(x * w / 2, y * h, z + (0.012 if x == 0 else 0)) for y, z in grid for x in (-1, 0, 1)] + [at(-w / 2, -h, 0.035), at(w / 2, -h, 0.035)]
    f = [[i * 3 + k, i * 3 + 3 + k, i * 3 + 4 + k, i * 3 + 1 + k] for i in range(3) for k in (0, 1)] + [[9, 12, 10], [10, 13, 11]]
    p = add(R, "stone", v, f, [st.flag] * len(f))
    soften(p, lambda q, n, k: mix(st.flag_lo, st.flag * 1.12, 1.05 + (q.y - c.y) / h * 0.75))
    sleek(loft(R, [at(-w * 0.64, 0.012, 0.035), at(w * 0.64, 0.012, 0.035)], [0.022, 0.022], 5, GOLD), st.trim_lo, st.trim if st is BLUE else GOLD)
    if emblem:
        m = at(0, -0.42 * h, 0.066)
        q = w * 0.26
        plate(R, [m + s * x * q + Vector((0, y * q, 0)) for x, y in ((0, 1.5), (-0.8, 0), (0, -1.5), (0.8, 0))], 0.012, GOLD, GOLD)


def flag(st, foot, h, a=0.6, w=0.42, tall=0.24, pole=0.014):
    """Cờ đuôi nheo phất trên cột"""
    foot = Vector(foot)
    top = foot + Vector((0, h, 0))
    sleek(loft(R, [foot, top], [pole * 1.2, pole], 5, WOOD), st.trim_lo, mix(st.trim, np.ones(3), 0.1))
    ball(R, "stone", top, (pole * 2.2,) * 3, GOLD_D, GOLD, 6, 4)["smooth"] = 80
    s, d = Vector((math.cos(a), 0, math.sin(a))), Vector((-math.sin(a), 0, math.cos(a)))
    v = []
    for i, x in enumerate((0, 0.33, 0.66, 1.0)):
        k = tall * (1 - 0.42 * x) / 2
        o = top - Vector((0, tall * 0.62, 0)) + s * x * w + d * 0.035 * math.sin(x * 5.2) + Vector((0, 0.03 * math.sin(x * 4 + 0.6), 0))
        v += [o + Vector((0, k, 0)), o - Vector((0, k, 0))]
    v.append(top - Vector((0, tall * 0.60, 0)) + s * w * 0.80)
    f = [[0, 1, 3, 2], [2, 3, 5, 4], [4, 5, 8], [4, 8, 6], [8, 5, 7]]
    n = len(v)
    t = d * 0.006
    f2 = f + [[i + n for i in q[::-1]] for q in f]
    p = add(R, "stone", [x + t for x in v] + [x - t for x in v], f2, [st.flag] * len(f2))
    if (p["v"][1] - p["v"][0]).cross(p["v"][3] - p["v"][0]).dot(d) < 0:
        p["f"] = [q[::-1] for q in p["f"]]
    p["tone"] = lambda q, m, c: mix(st.flag * 1.15, st.flag_lo, 0.5 + 0.5 * math.sin((q - top).dot(s) / w * 5.2 + 0.8)) if (q - top).dot(s) < w * 0.95 else st.flag
    return top


def door(st, c, w, h, iron=False):
    """Cổng gỗ hai cánh vòm, đai kim loại"""
    c = Vector(c)
    arch(c, 0, w, h, WOOD_D, 0.02, hi=WOOD)
    for i in range(4):
        x = (i - 1.5) * w / 4
        hh = h * (0.90 if i in (1, 2) else 0.74)
        p = block(R, c + Vector((x, (hh - h) / 2, 0.035)), (w / 4 - 0.012, hh, 0.03), mix(WOOD_D, WOOD, 0.55 + 0.2 * (i % 2)), bevel=0)
        p["tone"] = lambda q, n, k: k * (0.72 + 0.5 * (q.y - c.y + h / 2) / h)
    for y in (-0.26, 0.12):
        q = block(R, c + Vector((0, y * h, 0.055)), (w * 0.98, 0.045, 0.025), st.trim if iron else GOLD, bevel=0)
    for s in (1, -1):
        ball(R, "stone", c + Vector((s * 0.035, -0.06 * h, 0.065)), (0.018, 0.026, 0.016), GOLD_D, GOLD, 6, 3)


def voussoirs(st, c, w, h, depth=0.12, n=9, size=0.12, col=None):
    """Vòm đá quanh cổng"""
    c = Vector(c)
    for i in range(n):
        a = -math.pi / 2 + i / (n - 1) * math.pi
        x, y = math.sin(a) * (w / 2 + size * 0.42), h / 2 - w / 2 + math.cos(a) * (w / 2 + size * 0.42)
        big = i == n // 2
        key = (st.trim if st is BLUE else st.hi) if big else mix(st.wall, st.hi, 0.9 if i % 2 else 0.35)
        chunk(st, c + Vector((x, y, 0.03)), (size * 1.25 * (1.2 if big else 1), size * (1.5 if big else 1.0), depth * (1.25 if big else 1)), key if col is None else col, (0, 0, -a), (0, 0, 1))
    for s in (1, -1):
        for k in range(2):
            hh = (h - w / 2) / 2
            chunk(st, c + Vector((s * (w / 2 + size * 0.42), -h / 2 + hh * (k + 0.5), 0.03)), (size * (1.15 if k else 1.35), hh * 0.96, depth * (1.0 if k else 1.15)), st.wall if k else mix(st.wall, st.hi, 0.6), out=(0, 0, 1))


# ───────────── nhà Xanh ─────────────


def round_tower(st, x, z, r, h, roof_h, base=0.0, windows=(), bricks=10, rng=None, layers=3, crenel=True, sides=10, foot=True, gem=False):
    """Tháp tròn: chân loe, thân thon, vành đỡ, lỗ châu mai, mái nón lam"""
    rng = rng or random.Random(int(x * 100 + z * 10))
    prof = ([(0, r * 1.26), (0.10, r * 1.24), (0.20, r * 1.06)] if foot else [(0, r * 0.98)]) + [(h * 0.55, r * 0.95), (h - 0.24, r * 0.92), (h - 0.10, r * 1.20), (h, r * 1.22)]
    p = column(R, (x, base, z), prof, sides, st.wall)
    p["f"], p["c"] = p["f"][:-2], p["c"][:-2]
    soften(p, lambda v, n, c: st.stone(v, n, mix(mix(st.wall, st.lo, 0.25), st.hi, (v.y - base) / h * 0.9)))
    chunk_top = column(R, (x, base + h - 0.01, z), [(0, r * 1.2), (0.01, r * 1.2)], sides, st.wall)
    chunk_top["f"], chunk_top["c"] = chunk_top["f"][-1:], chunk_top["c"][-1:]
    band([Vector((x + math.sin(i / sides * TAU) * r * 0.965, base + h - 0.27, z + math.cos(i / sides * TAU) * r * 0.965)) for i in range(sides)], 0.024, st.trim_lo, st.trim)
    if crenel:
        n = 8
        for k in range(n):
            a = (k + 0.5) / n * TAU
            chunk(st, (x + math.sin(a) * r * 1.10, base + h + 0.055, z + math.cos(a) * r * 1.10), (r * 0.50, 0.13, r * 0.26), rot=(0, a, 0))
    neck = column(R, (x, base + h - 0.02, z), [(0, r * 0.88), (0.20, r * 0.88)], sides, st.wall)
    soften(neck, lambda v, n, c: mix(st.lo, st.wall, 0.4) * 0.8)
    y = base + h + (0.16 if crenel else 0.02)
    roof(st, (x, y, z), roof_h, cone(r * (1.22 if crenel else 1.34), roof_h, sides), layers)
    if not gem:
        sleek(loft(R, [(x, y + roof_h - 0.05, z), (x, y + roof_h + 0.14, z)], [0.028, 0.006], 5, GOLD), GOLD_D, GOLD)
        ball(R, "stone", (x, y + roof_h + 0.015, z), (0.044, 0.044, 0.044), GOLD_D, GOLD, 7, 4)["smooth"] = 80
    for a, yy in windows:
        d = Vector((math.sin(a), 0, math.cos(a)))
        window(st, Vector((x, base + h * yy, z)) + d * r * 0.93, a, r * 0.36, r * 0.78)
    for _ in range(bricks):
        a, yy = rng.uniform(0, TAU), rng.uniform(0.18, 0.80)
        if any(abs(math.remainder(a - b, TAU)) < 0.45 and abs(yy - c) < 0.22 for b, c in windows):
            continue
        d = Vector((math.sin(a), 0, math.cos(a)))
        brick(st, Vector((x, base + h * yy, z)) + d * r * 0.935, 0.15, 0.072, a, rng)
    return y + roof_h


def curtain(st, a, b, h, thick, rng, bricks=8, n=None, y=0.0):
    """Tường thành giữa hai điểm, lỗ châu mai, nẹp màu phe"""
    a, b = Vector(a), Vector(b)
    L = (b - a).length
    ang = math.atan2(-(b - a).z, (b - a).x)
    mid = (a + b) / 2
    out = Vector((math.sin(ang), 0, math.cos(ang)))
    if out.dot(mid) < 0:
        ang, out = ang + math.pi, -out
    stone(st, (mid.x, y + h / 2, mid.z), (L, h, thick), rot=(0, ang, 0), taper=0.97)
    stone(st, (mid.x, y + h - 0.02, mid.z), (L * 1.0, 0.07, thick * 1.28), st.hi, 0.016, (0, ang, 0))
    n = n or max(2, round(L / 0.24))
    s = Vector((math.cos(ang), 0, -math.sin(ang)))
    for k in range(n):
        x = (k + 0.5) / n - 0.5
        stone(st, Vector((mid.x, y + h + 0.075, mid.z)) + s * x * L + out * thick * 0.35, (L / n * 0.56, 0.14, thick * 0.42), rot=(0, ang, 0))
    for _ in range(bricks):
        brick(st, Vector((mid.x, y + rng.uniform(0.16, h - 0.14), mid.z)) + s * rng.uniform(-0.42, 0.42) * L + out * thick * 0.488, 0.17, 0.08, ang, rng)


def fence(st, r, gap, n, kind, h=0.34):
    """Hàng rào vòng quanh sân, chừa lối trước"""
    ring = [gap + i / (n - 1) * (TAU - 2 * gap) for i in range(n)]
    for i, a in enumerate(ring):
        c = Vector((math.sin(a) * r, 0, math.cos(a) * r))
        if kind == "picket":
            post = i % 3 == 0
            hh = h * (1.22 if post else 1.0)
            stake(c + Vector((0, 0.04, 0)), hh, 0.040 if post else 0.030, a, lin("#c99a5e"), lin("#fff0cf"))
            if post:
                ball(R, "stone", c + Vector((0, hh + 0.085, 0)), (0.040, 0.040, 0.040), st.roof_lo, st.roof_hi, 6, 3)["smooth"] = 80
        else:
            stake(c + Vector((0, 0.02, 0)), h * (1.0 + 0.16 * math.sin(i * 2.3)), 0.058, a, WOOD_D, lin("#a06a3c"), lean=0.10)
    for y in (0.16, 0.30) if kind == "picket" else (0.24,):
        for i in range(n - 1):
            a, b = (Vector((math.sin(t) * (r - 0.03), y, math.cos(t) * (r - 0.03))) for t in (ring[i], ring[i + 1]))
            q = loft(R, [a, b], [0.024 if kind == "picket" else 0.030] * 2, 3, WOOD)
            q["f"], q["c"] = q["f"][:-2], q["c"][:-2]
            sleek(q, WOOD_D if kind != "picket" else lin("#a87a44"), WOOD if kind != "picket" else lin("#f1d9a8"))


def stake(c, h, r, a, lo, hi, lean=0.0, sides=4):
    """Cọc gỗ đầu nhọn"""
    d = Vector((math.sin(a), 0, math.cos(a))) * lean * h
    p = loft(R, [c, c + Vector((0, h * 0.80, 0)) + d * 0.8, c + Vector((0, h, 0)) + d], [r, r * 0.94, 0.004], sides, lo, up=(0, 0, 1))
    soften(p, lambda v, n, k: mix(lo, hi, (v.y - c.y) / h * 0.85 + 0.25 * n.dot(LIGHT)))


def shrub(c, r, lo, hi, tris=70):
    """Bụi cây tròn: ba nắm lá hoà nhau"""
    k = Clay()
    c = Vector(c)
    for d, q in (((0, 0.8, 0), 1.0), ((0.75, 0.5, 0.2), 0.72), ((-0.7, 0.5, 0.3), 0.74)):
        k.ball(c + Vector(d) * r, (r * q,) * 3, lo, R, 0.04)
    k.mesh(tris, 0.03, lambda V, N, col: lo + (hi - lo) * np.clip((V[:, 1:2] - c.y) / (r * 1.8) * 0.6 + N[:, 1:2] * 0.4, 0, 1), edge=0.1, cavity=0.3)


GRASS, GRASS_HI = lin("#6fae3c"), lin("#a9d957")
EARTH, EARTH_HI = lin("#8a6a3e"), lin("#b89a55")


def xanh1():
    st, rng = BLUE, random.Random(11)
    st.top = 1.9
    mound(st, 1.58, 0.10, GRASS, GRASS_HI, seed=3)
    path(st, 0.72, 1.40, 0.50, 0.15, 3)
    # tháp canh tròn, ban công gỗ, mái nón
    stone(st, (0, 0.14, 0), (1.22, 0.14, 1.22), mix(st.wall, st.lo, 0.4), 0.03)
    round_tower(st, 0, 0, 0.46, 1.36, 0.0001 + 0.86, 0.14, windows=((0.75, 0.60), (-0.75, 0.60), (2.4, 0.5), (-2.4, 0.5)), bricks=26, rng=rng, sides=14)
    door(st, (0, 0.46, 0.475), 0.34, 0.54)
    voussoirs(st, (0, 0.46, 0.475), 0.34, 0.54, 0.11, 7, 0.095)
    banner(st, (0, 1.15, 0.425), 0, 0.22, 0.30)
    # nhà kho nhỏ tựa bên tháp, mái lam
    stone(st, (-0.66, 0.36, -0.16), (0.52, 0.48, 0.54), bevel=0.025)
    window(st, (-0.66, 0.40, 0.115), 0, 0.12, 0.20)
    roof(st, (-0.66, 0.60, -0.16), 0.36, hip(0.74, 0.76, 0.36, 0.0, 1.2, 0.16), 2)
    fence(st, 1.44, 0.36, 22, "picket", 0.32)
    shrub((0.82, 0.08, 0.52), 0.17, lin("#3f8a34"), lin("#a6dc52"))
    shrub((-0.95, 0.08, 0.60), 0.13, lin("#3f8a34"), lin("#a6dc52"), 54)
    # thùng gỗ và đống rơm
    for x, z, s in ((0.74, -0.30, 0.16), (0.90, -0.10, 0.13)):
        q = column(R, (x, 0.09, z), [(0, s * 0.72), (s * 0.9, s * 0.9), (s * 1.8, s * 0.72)], 8, WOOD)
        sleek(q, WOOD_D, WOOD * 1.1)
        for y in (0.45, 1.35):
            band([Vector((x + math.sin(i / 8 * TAU) * s * 0.84, 0.09 + s * y, z + math.cos(i / 8 * TAU) * s * 0.84)) for i in range(8)], 0.014, st.trim_lo, st.trim, 4)
    flag(st, (0, 2.50, 0), 0.0 + 0.36, 0.35, 0.40, 0.22)
    return 2.6


def xanh2():
    st, rng = BLUE, random.Random(12)
    st.top = 2.5
    mound(st, 1.60, 0.12, GRASS, GRASS_HI, seed=5)
    path(st, 1.06, 1.46, 0.62, 0.17, 3)
    stone(st, (0, 0.15, -0.06), (2.16, 0.14, 1.96), mix(st.wall, st.lo, 0.45), 0.035)
    F, B, W = 0.78, -0.82, 0.92
    for a, b, k in (((-W, 0, F), (-0.34, 0, F), 4), ((0.34, 0, F), (W, 0, F), 4), ((-W, 0, B), (W, 0, B), 8), ((-W, 0, B), (-W, 0, F), 9), ((W, 0, B), (W, 0, F), 9)):
        curtain(st, a, b, 0.86, 0.20, rng, k, y=0.16)
    # cổng thành nhô ra
    stone(st, (0, 0.74, F + 0.03), (0.78, 1.16, 0.36), bevel=0.028, taper=0.98)
    stone(st, (0, 1.33, F + 0.03), (0.88, 0.08, 0.46), st.hi, 0.018)
    for x in (-0.33, -0.11, 0.11, 0.33):
        chunk(st, (x, 1.43, F + 0.18), (0.13, 0.15, 0.11))
    door(st, (0, 0.50, F + 0.205), 0.42, 0.66)
    voussoirs(st, (0, 0.50, F + 0.205), 0.42, 0.66, 0.12, 9, 0.105)
    for s in (1, -1):
        banner(st, (s * 0.655, 0.93, F + 0.105), 0, 0.20, 0.46)
    # hai tháp trước, một tháp nhỏ sau
    round_tower(st, -1.0, F - 0.02, 0.30, 1.50, 0.82, 0.14, ((0.0, 0.62), (-1.2, 0.5)), 12, rng)
    round_tower(st, 1.0, F - 0.02, 0.30, 1.66, 0.86, 0.14, ((0.0, 0.62), (1.2, 0.5)), 12, rng)
    # nhà chính
    stone(st, (0, 1.00, -0.28), (1.06, 1.72, 0.96), bevel=0.035, taper=0.95)
    stone(st, (0, 1.86, -0.28), (1.14, 0.09, 1.04), st.hi, 0.02)
    for _ in range(16):
        side = rng.choice((0, 1, 2, 3))
        a = side * math.pi / 2
        d = Vector((math.sin(a), 0, math.cos(a)))
        s = Vector((math.cos(a), 0, -math.sin(a)))
        y = rng.uniform(1.0, 1.75)
        half = (0.48 if side % 2 == 0 else 0.53) * (1 - 0.05 * y / 1.86) - 0.004
        t = rng.uniform(-0.38, 0.38)
        if side == 0 and abs(t) < 0.34 and 1.15 < y < 1.7:
            continue
        brick(st, Vector((0, y, -0.28)) + d * half + s * t, 0.17, 0.08, a, rng)
    for x in (-0.24, 0.24):
        window(st, (x, 1.45, 0.180), 0, 0.15, 0.30)
    roof(st, (0, 1.92, -0.28), 0.80, hip(1.32, 1.22, 0.80, 0.0, 1.35, 0.14), 4)
    # tháp vọng giữa mái
    top = round_tower(st, 0, -0.28, 0.20, 0.52, 0.62, 2.30, ((0.0, 0.50), (2.1, 0.5), (-2.1, 0.5)), 0, rng, 2, False, 8, False)
    flag(st, (0, 3.28, -0.28), 0.36, 0.5, 0.44, 0.25)
    round_tower(st, -0.86, -0.80, 0.26, 1.80, 0.76, 0.14, ((-1.57, 0.6), (3.14, 0.5)), 8, rng)
    shrub((1.28, 0.08, 0.12), 0.14, lin("#3f8a34"), lin("#a6dc52"), 54)
    shrub((-1.30, 0.08, 0.10), 0.16, lin("#3f8a34"), lin("#a6dc52"), 60)
    return 3.4


def xanh3():
    st, rng = BLUE, random.Random(13)
    st.top = 3.0
    mound(st, 1.60, 0.12, GRASS, GRASS_HI, seed=7)
    path(st, 1.14, 1.50, 0.66, 0.20, 3)
    c = column(R, (0, 0.06, -0.05), [(0, 1.42), (0.12, 1.40), (0.16, 1.34)], 16, st.wall)
    soften(c, lambda v, n, k: st.stone(v, n, mix(st.lo, st.wall, 0.4 + 0.5 * max(0, n.y))))
    F, B, W = 0.84, -0.86, 0.94
    for a, b, k in (((-W, 0, F), (-0.36, 0, F), 4), ((0.36, 0, F), (W, 0, F), 4), ((-W, 0, B), (W, 0, B), 7), ((-W, 0, B), (-W, 0, F), 8), ((W, 0, B), (W, 0, F), 8)):
        curtain(st, a, b, 0.94, 0.20, rng, k, y=0.18)
    # cổng lớn có mái
    stone(st, (0, 0.82, F + 0.03), (0.84, 1.28, 0.40), bevel=0.028, taper=0.98)
    stone(st, (0, 1.47, F + 0.03), (0.94, 0.08, 0.50), st.hi, 0.018)
    roof(st, (0, 1.52, F + 0.03), 0.44, hip(1.04, 0.62, 0.44, 0.0, 1.2, 0.2), 2)
    door(st, (0, 0.54, F + 0.225), 0.44, 0.72)
    voussoirs(st, (0, 0.54, F + 0.225), 0.44, 0.72, 0.12, 9, 0.11)
    crystal((0, 1.22, F + 0.27), 0.055, 0.10, st.gem, st.gem_hi, 0.9, (0, 0.0), 6)
    for s in (1, -1):
        banner(st, (s * 0.665, 1.02, F + 0.105), 0, 0.21, 0.54)
    # bốn tháp góc cao thấp khác nhau
    round_tower(st, -1.02, F - 0.02, 0.29, 1.62, 0.84, 0.16, ((0.0, 0.64), (-1.2, 0.5)), 8, rng)
    round_tower(st, 1.02, F - 0.02, 0.29, 1.62, 0.84, 0.16, ((0.0, 0.64), (1.2, 0.5)), 8, rng)
    round_tower(st, -0.98, B + 0.02, 0.30, 2.02, 0.92, 0.16, ((-1.57, 0.66), (0.2, 0.76)), 8, rng)
    round_tower(st, 0.98, B + 0.02, 0.30, 2.24, 0.96, 0.16, ((1.57, 0.66), (-0.2, 0.78)), 8, rng)
    # lâu đài chính hai tầng
    stone(st, (0, 1.06, -0.24), (1.16, 1.80, 1.00), bevel=0.035, taper=0.95)
    stone(st, (0, 1.97, -0.24), (1.26, 0.10, 1.10), st.hi, 0.022)
    for x, z in [(x, 0.30) for x in (-0.48, -0.24, 0, 0.24, 0.48)] + [(x, -0.78) for x in (-0.48, -0.16, 0.16, 0.48)]:
        chunk(st, (x, 2.08, z - 0.03), (0.14, 0.15, 0.11))
    for x in (-0.28, 0.28):
        window(st, (x, 1.60, 0.235), 0, 0.17, 0.36)
    for _ in range(14):
        a = rng.choice((1, 2, 3)) * math.pi / 2
        d, s = Vector((math.sin(a), 0, math.cos(a))), Vector((math.cos(a), 0, -math.sin(a)))
        brick(st, Vector((0, rng.uniform(1.2, 1.85), -0.24)) + d * (0.485 if abs(d.z) > 0.5 else 0.565) + s * rng.uniform(-0.4, 0.4), 0.17, 0.08, a, rng)
    # hai tháp con treo hai bên vai
    for s in (1, -1):
        sleek(loft(R, [(s * 0.50, 1.62, 0.16), (s * 0.60, 1.90, 0.22)], [0.03, 0.145], 10, st.wall, up=(0, 0, 1)), st.lo, st.wall)
        round_tower(st, s * 0.60, 0.22, 0.155, 0.56, 0.52, 1.88, ((0.0, 0.42),), 0, rng, 2, False, 8, False)
    # tháp chính vươn cao, vương miện vàng ôm tinh thể
    z = -0.28
    p = column(R, (0, 1.98, z), [(0, 0.44), (0.12, 0.40), (0.80, 0.355), (0.96, 0.49), (1.08, 0.50)], 14, st.wall)
    soften(p, lambda v, n, k: st.stone(v, n, mix(st.wall, st.hi, (v.y - 1.9) / 1.1)))
    band([Vector((math.sin(i / 14 * TAU) * 0.385, 2.76, z + math.cos(i / 14 * TAU) * 0.385)) for i in range(14)], 0.026, GOLD_D, GOLD)
    for k in range(8):
        a = (k + 0.5) / 8 * TAU
        chunk(st, (math.sin(a) * 0.455, 3.12, z + math.cos(a) * 0.455), (0.20, 0.14, 0.11), rot=(0, a, 0))
    for a in (0, 1.5, -1.5, math.pi):
        d = Vector((math.sin(a), 0, math.cos(a)))
        window(st, Vector((0, 2.42, z)) + d * 0.365, a, 0.16, 0.36)
    roof(st, (0, 3.10, z), 0.40, lambda t: [Vector((math.sin(i / 12 * TAU), 0, math.cos(i / 12 * TAU))) * (0.42 - 0.22 * t) + Vector((0, 0.40 * t, 0)) for i in range(12)], 2)
    for k in range(5):
        a = k / 5 * TAU + 0.63
        d = Vector((math.sin(a), 0, math.cos(a)))
        o = Vector((0, 3.46, z))
        sleek(loft(R, [o + d * 0.17, o + d * 0.27 + Vector((0, 0.13, 0)), o + d * 0.245 + Vector((0, 0.32, 0)), o + d * 0.15 + Vector((0, 0.44, 0))], [0.042, 0.040, 0.028, 0.005], 5, GOLD), GOLD_D, GOLD)
    crystal((0, 3.82, z), 0.165, 0.40, st.gem, st.gem_hi, 0.95)
    for s in (1, -1):
        crystal((s * 0.10, 3.64, z + 0.10), 0.055, 0.16, st.gem, st.gem_hi, 0.9, (s * 0.4, 0.4), 5)
    flag(st, (-0.98, 3.06, B + 0.02), 0.42, 0.5, 0.42, 0.24)
    flag(st, (0.98, 3.30, B + 0.02), 0.42, 0.5, 0.42, 0.24)
    shrub((1.36, 0.08, 0.02), 0.13, lin("#3f8a34"), lin("#a6dc52"), 50)
    shrub((-1.36, 0.08, -0.02), 0.14, lin("#3f8a34"), lin("#a6dc52"), 54)
    return 4.2


# ───────────── nhà Đỏ ─────────────


IRON, IRON_HI = lin("#26232c"), lin("#8d8996")


def horn(a, b, r, bend=(0, 0, 0), lo=IRON, hi=IRON_HI, sides=5):
    """Sừng / gai sắt cong"""
    a, b = Vector(a), Vector(b)
    m = a.lerp(b, 0.5) + Vector(bend)
    p = loft(R, [a, a.lerp(m, 0.9), m.lerp(b, 0.5) + Vector(bend) * 0.25, b], [r, r * 0.86, r * 0.5, 0.004], sides, lo, up=(0, 0.3, 1))
    L = (b - a).length
    soften(p, lambda v, n, c: mix(lo, hi, (v - a).length / L * 0.7 + 0.3 * n.dot(LIGHT)))


def keep(st, x, z, w, d, h, base=0.0, taper=0.82, rng=None, bricks=12, strap=True, skip_front=0.0):
    """Khối vuông thót dần, đai sắt đóng đinh, gạch sần"""
    rng = rng or random.Random(5)
    stone(st, (x, base + h / 2, z), (w, h, d), bevel=0.04, taper=taper, edge=0.75)
    size = lambda y, s: s * (1 - (1 - taper) * y / h)
    for _ in range(bricks):
        side = rng.choice((0, 0, 1, 2, 3))
        a = side * math.pi / 2
        y = rng.uniform(0.12, h - 0.16)
        half, span = (size(y, d) / 2, size(y, w)) if side % 2 == 0 else (size(y, w) / 2, size(y, d))
        t = rng.uniform(-0.40, 0.40) * span
        if side == 0 and abs(t) < skip_front:
            continue
        u, s = Vector((math.sin(a), 0, math.cos(a))), Vector((math.cos(a), 0, -math.sin(a)))
        brick(st, Vector((x, base + y, z)) + u * (half - 0.004) + s * t, 0.19, 0.095, a, rng, 0.03)
    if strap:
        for k in (0.97,):
            y = h * k
            p = block(R, (x, base + y, z), (size(y, w) + 0.07, 0.085, size(y, d) + 0.07), mix(IRON, IRON_HI, 0.25), IRON_HI, 0.014)
            chisel(p)
    return size(h, w), size(h, d)


def red_roof(st, at, w, d, h, layers=3, lift=0.17, horns=0.22, top=0.10):
    """Mái cong đỏ son: bốn góc vểnh có sừng sắt, gờ sống mái"""
    at = Vector(at)
    ring = hip(w, d, h, lift, 1.75, top)
    roof(st, at, h, ring, layers, stripes=1)
    for i in (0, 2, 4, 6):
        pts = [at + ring(t)[i] + Vector((0, 0.022, 0)) for t in (0, 0.30, 0.62, 1.0)]
        sleek(loft(R, pts, [0.032, 0.030, 0.028, 0.026], 3, IRON), IRON, IRON_HI)
        c = pts[0]
        out = Vector((ring(0)[i].x, 0, ring(0)[i].z)).normalized()
        if horns:
            horn(c - out * 0.02, c + out * horns * 0.75 + Vector((0, horns, 0)), 0.036, out * horns * 0.30 + Vector((0, -0.02, 0)))


def brazier(st, c, r=0.10, tall=0.22):
    """Chậu lửa sắt"""
    c = Vector(c)
    sleek(loft(R, [c, c + Vector((0, tall, 0))], [0.030, 0.024], 5, IRON, up=(0, 0, 1)), IRON, IRON_HI)
    sleek(column(R, c + Vector((0, tall, 0)), [(0, r * 0.45), (r * 0.75, r)], 8, IRON), IRON, IRON_HI)
    for x, z, h, w in ((0, 0, 2.5, 0.62), (0.45, 0.2, 1.7, 0.42), (-0.4, 0.28, 1.5, 0.40)):
        o = c + Vector((x * r, tall + r * 0.6, z * r))
        f = loft(R, [o, o + Vector((0, h * r * 0.4, 0)), o + Vector((x * r * 0.4 + 0.01, h * r, 0))], [w * r, w * r * 0.85, 0.004], 5, WARM, glow=0.95, up=(0, 0, 1))
        soften(f, lambda v, n, k, o=o, h=h: mix(lin("#fff0a0"), lin("#ff5a14"), (v.y - o.y) / (h * r)))
        f["glow"] = 0.95


def spikes(st, pts, h, r=0.034, out=0.0):
    for p in pts:
        p = Vector(p)
        d = Vector((p.x, 0, p.z)).normalized() * out
        q = loft(R, [p, p + Vector((0, h * 0.55, 0)) + d * 0.5, p + Vector((0, h, 0)) + d], [r, r * 0.8, 0.003], 4, IRON, up=(0, 0, 1))
        sleek(q, IRON, IRON_HI)


def portcullis(c, w, h):
    """Cổng sắt chấn song, sau lưng đỏ rực"""
    c = Vector(c)
    arch(c, 0, w, h, lin("#8f1d12"), 0.012, 0.75, hi=lin("#ff8a2a"))
    for i in range(4):
        x = (i - 1.5) * w / 4.2
        hh = h * (0.94 if i in (1, 2) else 0.80)
        sleek(loft(R, [c + Vector((x, -h / 2, 0.04)), c + Vector((x, -h / 2 + hh, 0.04))], [0.020, 0.020], 4, IRON, up=(0, 0, 1)), IRON, IRON_HI)
    for y in (-0.22, 0.08):
        sleek(loft(R, [c + Vector((-w * 0.48, y * h, 0.052)), c + Vector((w * 0.48, y * h, 0.052))], [0.020, 0.020], 4, IRON), IRON, IRON_HI)


def do1():
    st, rng = RED, random.Random(21)
    st.top = 1.9
    mound(st, 1.58, 0.10, EARTH, EARTH_HI, seed=4)
    path(st, 0.74, 1.40, 0.52, 0.15, 3)
    # chòi canh vuông: chân đá thót, sàn gỗ đua ra, mái cong
    stone(st, (0, 0.14, 0), (1.18, 0.14, 1.18), st.lo, 0.03)
    keep(st, 0, 0, 0.98, 0.98, 1.02, 0.16, 0.76, rng, 26, False, 0.26)
    portcullis((0, 0.46, 0.452), 0.34, 0.54)
    voussoirs(st, (0, 0.46, 0.45), 0.34, 0.54, 0.12, 7, 0.10)
    for s in (1, -1):
        horn((s * 0.27, 0.66, 0.46), (s * 0.34, 1.02, 0.66), 0.045, (s * 0.10, 0.02, 0.06), lin("#b9a284"), lin("#fff4da"))
    p = block(R, (0, 1.22, 0), (1.14, 0.09, 1.14), WOOD_D, WOOD, 0.018)
    chisel(p)
    for k in range(4):
        a = k * math.pi / 2
        d, s = Vector((math.sin(a), 0, math.cos(a))), Vector((math.cos(a), 0, -math.sin(a)))
        for x in (-0.36, 0.36):
            sleek(loft(R, [d * 0.40 + s * x + Vector((0, 0.94, 0)), d * 0.53 + s * x + Vector((0, 1.18, 0))], [0.032, 0.032], 4, WOOD), WOOD_D, WOOD)
        # lan can tấm khiên đỏ đóng đinh
        for x in (-0.36, 0.0, 0.36):
            q = block(R, d * 0.54 + s * x + Vector((0, 1.37, 0)), (0.32, 0.22, 0.045), st.flag if x == 0 else WOOD, GOLD if x == 0 else WOOD * 1.2, 0.012, (0, a, 0))
            q["tone"] = lambda v, n, c: c * (0.72 + 0.9 * max(0, v.y - 1.25))
        c = d * 0.50 + s * 0.50
        sleek(loft(R, [c + Vector((0, 1.22, 0)), c + Vector((0, 1.84, 0))], [0.042, 0.036], 5, WOOD, up=(0, 0, 1)), WOOD_D, WOOD)
    stone(st, (0, 1.50, 0), (0.56, 0.60, 0.56), mix(st.wall, st.lo, 0.3), 0.02)
    for a in (0, math.pi / 2, math.pi, -math.pi / 2):
        window(st, Vector((math.sin(a), 0, math.cos(a))) * 0.275 + Vector((0, 1.62, 0)), a, 0.15, 0.24, False)
    red_roof(st, (0, 1.80, 0), 1.34, 1.34, 0.62, 3, 0.15, 0.20)
    horn((0, 2.36, 0), (0, 2.66, 0), 0.05)
    fence(st, 1.42, 0.38, 25, "log", 0.46)
    brazier(st, (0.60, 0.10, 0.92))
    brazier(st, (-0.60, 0.10, 0.92))
    # lều nhỏ và giá giáo
    q = loft(R, [(-0.88, 0.08, -0.35), (-0.88, 0.34, -0.35), (-0.88, 0.58, -0.35)], [0.30, 0.19, 0.01], 6, st.flag, up=(0, 0, 1))
    q["smooth"] = 0
    q["c"] = [st.flag * 1.1 if i % 2 else lin("#ffe9c4") for i in range(len(q["f"]))]
    q["tone"] = lambda v, n, c: c * (0.62 + 0.8 * v.y)
    for s in (-0.10, 0.02, 0.14):
        sleek(loft(R, [(0.92 + s, 0.08, -0.30), (0.86 + s, 0.78, -0.44)], [0.016, 0.014], 4, WOOD, up=(0, 0, 1)), WOOD_D, WOOD)
        horn((0.86 + s, 0.76, -0.436), (0.846 + s, 0.94, -0.472), 0.034, lo=IRON_HI, hi=lin("#f0f0f6"), sides=4)
    flag(st, (0.50, 1.30, -0.50), 1.10, -0.4, 0.42, 0.26)
    return 2.6


def do2():
    st, rng = RED, random.Random(22)
    st.top = 2.5
    mound(st, 1.60, 0.12, EARTH, EARTH_HI, seed=6)
    n0 = len(parts)
    path(st, 1.10, 1.46, 0.62, 0.17, 3)
    stone(st, (0, 0.15, -0.06), (2.14, 0.14, 2.02), st.lo, 0.035)
    F, B, W = 0.80, -0.86, 0.92
    for a, b, k in (((-W, 0, F), (-0.36, 0, F), 4), ((0.36, 0, F), (W, 0, F), 4), ((-W, 0, B), (W, 0, B), 7), ((-W, 0, B), (-W, 0, F), 8), ((W, 0, B), (W, 0, F), 8)):
        curtain(st, a, b, 0.78, 0.24, rng, k, n=2 if abs(a[0] - b[0]) < 0.7 and a[2] == b[2] else 5, y=0.16)
    # cổng hàm thú: khung đá thót, ngà, song sắt đỏ rực
    stone(st, (0, 0.74, F + 0.05), (0.88, 1.18, 0.44), bevel=0.035, taper=0.88, edge=0.75)
    portcullis((0, 0.48, F + 0.262), 0.44, 0.64)
    voussoirs(st, (0, 0.48, F + 0.255), 0.44, 0.64, 0.13, 7, 0.125)
    for s in (1, -1):
        horn((s * 0.36, 0.72, F + 0.22), (s * 0.40, 1.24, F + 0.52), 0.065, (s * 0.15, 0.0, 0.08), lin("#b9a284"), lin("#fff4da"), 6)
        banner(st, (s * 0.655, 0.86, F + 0.125), 0, 0.20, 0.44)
    red_roof(st, (0, 1.34, F + 0.05), 1.12, 0.74, 0.42, 2, 0.12, 0.16, 0.16)
    # hai tháp vuông trước
    for s, h in ((-1, 1.34), (1, 1.52)):
        x = s * 0.98
        w, _ = keep(st, x, F - 0.06, 0.62, 0.62, h, 0.16, 0.80, rng, 12, True, 0.12)
        window(st, (x, 0.16 + h * 0.60, F - 0.06 + 0.275), 0, 0.12, 0.25, False)
        window(st, (x + s * 0.275, 0.16 + h * 0.60, F - 0.06), s * math.pi / 2, 0.12, 0.25, False)
        stone(st, (x, 0.16 + h + 0.10, F - 0.06), (w * 0.86, 0.20, w * 0.86), st.lo, 0.015)
        red_roof(st, (x, 0.16 + h + 0.18, F - 0.06), 0.86, 0.86, 0.56, 3, 0.12, 0.17)
        horn((x, 0.16 + h + 0.70, F - 0.06), (x, 0.16 + h + 0.94, F - 0.06), 0.04)
    # thành chính hai tầng mái
    w, d = keep(st, 0, -0.26, 1.24, 1.10, 1.46, 0.16, 0.82, rng, 26, True, 0.0)
    for x in (-0.27, 0.27):
        window(st, (x, 1.36, 0.228), 0, 0.15, 0.28)
    red_roof(st, (0, 1.60, -0.26), 1.52, 1.40, 0.40, 2, 0.16, 0.20, 0.52)
    stone(st, (0, 2.08, -0.26), (0.72, 0.44, 0.66), mix(st.wall, st.lo, 0.15), 0.025, taper=0.94)
    for a, r in ((0, 0.325), (math.pi / 2, 0.355), (-math.pi / 2, 0.355), (math.pi, 0.325)):
        window(st, Vector((math.sin(a) * r, 2.12, -0.26 + math.cos(a) * r)), a, 0.15, 0.22, False)
    red_roof(st, (0, 2.28, -0.26), 1.06, 1.00, 0.66, 3, 0.17, 0.22)
    horn((0, 2.88, -0.26), (0, 3.20, -0.26), 0.055)
    spikes(st, [(x, 0.94, B) for x in (-0.6, -0.2, 0.2, 0.6)] + [(s * W, 0.94, z) for s in (1, -1) for z in (-0.45, -0.1, 0.25)], 0.30)
    flag(st, (-0.60, 1.66, -0.74), 1.46, 0.5, 0.46, 0.28)
    brazier(st, (0.62, 0.12, 1.22), 0.10, 0.20)
    brazier(st, (-0.62, 0.12, 1.22), 0.10, 0.20)
    shrink(n0, 0.90)
    return 3.4


def do3():
    st, rng = RED, random.Random(23)
    st.top = 3.0
    mound(st, 1.60, 0.12, EARTH, EARTH_HI, seed=8)
    n0 = len(parts)
    path(st, 1.16, 1.50, 0.66, 0.20, 3)
    stone(st, (0, 0.14, -0.04), (2.20, 0.14, 2.14), st.lo, 0.04)
    F, B, W = 0.86, -0.90, 0.94
    for a, b, k in (((-W, 0, F), (-0.38, 0, F), 3), ((0.38, 0, F), (W, 0, F), 3), ((-W, 0, B), (W, 0, B), 6), ((-W, 0, B), (-W, 0, F), 7), ((W, 0, B), (W, 0, F), 7)):
        curtain(st, a, b, 0.84, 0.24, rng, k, n=2 if abs(a[0] - b[0]) < 0.7 and a[2] == b[2] else 5, y=0.16)
    stone(st, (0, 0.80, F + 0.05), (0.94, 1.30, 0.46), bevel=0.035, taper=0.88, edge=0.75)
    portcullis((0, 0.52, F + 0.272), 0.46, 0.70)
    voussoirs(st, (0, 0.52, F + 0.265), 0.46, 0.70, 0.13, 7, 0.13)
    crystal((0, 1.15, F + 0.27), 0.06, 0.10, st.gem, st.gem_hi, 0.9)
    for s in (1, -1):
        horn((s * 0.38, 0.76, F + 0.22), (s * 0.44, 1.36, F + 0.54), 0.070, (s * 0.17, 0.0, 0.09), lin("#b9a284"), lin("#fff4da"), 6)
        banner(st, (s * 0.675, 0.92, F + 0.125), 0, 0.20, 0.50)
    red_roof(st, (0, 1.46, F + 0.05), 1.20, 0.78, 0.44, 2, 0.12, 0.17, 0.16)
    # bốn tháp góc
    for x, z, h in ((-1.0, F - 0.08, 1.44), (1.0, F - 0.08, 1.44), (-0.98, B + 0.06, 1.86), (0.98, B + 0.06, 1.86)):
        w, _ = keep(st, x, z, 0.60, 0.60, h, 0.16, 0.80, rng, 8, True, 0.12)
        s = 1 if x > 0 else -1
        if z > 0:
            window(st, (x, 0.16 + h * 0.62, z + 0.265), 0, 0.12, 0.25, False)
        window(st, (x + s * 0.265, 0.16 + h * 0.62, z), s * math.pi / 2, 0.12, 0.25, False)
        stone(st, (x, 0.16 + h + 0.10, z), (w * 0.86, 0.20, w * 0.86), st.lo, 0.015)
        red_roof(st, (x, 0.16 + h + 0.18, z), 0.84, 0.84, 0.56, 2, 0.12, 0.17)
        horn((x, 0.16 + h + 0.70, z), (x, 0.16 + h + 0.96, z), 0.04)
    # thành chính ba tầng mái chồng
    keep(st, 0, -0.26, 1.28, 1.14, 1.62, 0.16, 0.84, rng, 22, True, 0.0)
    for x in (-0.29, 0.29):
        window(st, (x, 1.50, 0.242), 0, 0.16, 0.30)
    red_roof(st, (0, 1.76, -0.26), 1.58, 1.46, 0.38, 2, 0.17, 0.21, 0.54)
    stone(st, (0, 2.22, -0.26), (0.86, 0.46, 0.80), mix(st.wall, st.lo, 0.1), 0.028, taper=0.94)
    for a, r in ((0, 0.392), (math.pi / 2, 0.422), (-math.pi / 2, 0.422), (math.pi, 0.392)):
        for t in (-0.18, 0.18):
            s = Vector((math.cos(a), 0, -math.sin(a)))
            window(st, Vector((math.sin(a) * r, 2.24, -0.26 + math.cos(a) * r)) + s * t, a, 0.13, 0.22, False)
    red_roof(st, (0, 2.43, -0.26), 1.20, 1.14, 0.36, 2, 0.16, 0.20, 0.52)
    stone(st, (0, 2.88, -0.26), (0.54, 0.40, 0.52), mix(st.wall, st.lo, 0.1), 0.024, taper=0.92)
    for a in (0, math.pi / 2, math.pi, -math.pi / 2):
        window(st, Vector((math.sin(a) * 0.25, 2.90, -0.26 + math.cos(a) * 0.25)), a, 0.15, 0.22, False)
    p = block(R, (0, 3.10, -0.26), (0.66, 0.09, 0.64), mix(IRON, IRON_HI, 0.25), IRON_HI, 0.016)
    chisel(p)
    # vuốt sắt ôm tinh thể đỏ
    o = Vector((0, 3.13, -0.26))
    for k in range(4):
        a = k / 4 * TAU + math.pi / 4
        d = Vector((math.sin(a), 0, math.cos(a)))
        p = loft(R, [o + d * 0.26, o + d * 0.42 + Vector((0, 0.24, 0)), o + d * 0.39 + Vector((0, 0.56, 0)), o + d * 0.20 + Vector((0, 0.82, 0))], [0.070, 0.062, 0.044, 0.005], 5, IRON)
        soften(p, lambda v, n, c: mix(IRON, IRON_HI, 0.35 + 0.4 * n.dot(LIGHT) + 0.5 * (v.y - 3.2)))
        horn(o + d * 0.40 + Vector((0, 0.24, 0)), o + d * 0.66 + Vector((0, 0.40, 0)), 0.034, (0, -0.03, 0))
    crystal((0, 3.66, -0.26), 0.205, 0.54, st.gem, st.gem_hi, 0.95)
    for x, z, t in ((0.15, 0.06, (0.5, 0.2)), (-0.14, 0.08, (-0.5, 0.3)), (0.02, -0.15, (0.1, -0.5))):
        crystal((x, 3.32, -0.26 + z), 0.065, 0.19, st.gem, st.gem_hi, 0.9, t, 5)
    spikes(st, [(x, 1.02, B) for x in (-0.5, -0.17, 0.17, 0.5)] + [(s * W, 1.02, z) for s in (1, -1) for z in (-0.35, 0.0, 0.35)], 0.30)
    brazier(st, (0.64, 0.12, 1.28), 0.10, 0.20)
    brazier(st, (-0.64, 0.12, 1.28), 0.10, 0.20)
    shrink(n0, 0.90)
    return 4.2


# ───────────── đồ lẻ ─────────────


def cot_co():
    """Cột cờ cắm đất, màu trung tính ngà để mã nhuộm theo phe"""
    q = rock(R, (0, 0.04, 0), (0.15, 0.09, 0.15), 10, 3, 0.012, base=lin("#8d8f98"), edge=lin("#cfd2da"), flat_y=0.0)
    chisel(q)
    sleek(loft(R, [(0, 0.05, 0), (0, 1.28, 0)], [0.028, 0.022], 6, WOOD, up=(0, 0, 1)), WOOD_D, WOOD * 1.1)
    for y in (0.16, 1.16):
        band([Vector((math.sin(i / 6 * TAU) * 0.030, y, math.cos(i / 6 * TAU) * 0.030)) for i in range(6)], 0.012, GOLD_D, GOLD)
    horn((0, 1.26, 0), (0, 1.42, 0), 0.034, lo=GOLD_D, hi=GOLD)
    W, WD = lin("#ffffff"), lin("#b9bccb")
    v, n = [], 5
    for i in range(n):
        x = i / (n - 1)
        o = Vector((0.026 + x * 0.52, 1.00 + 0.03 * math.sin(x * 5 + 0.5), 0.045 * math.sin(x * 6)))
        k = 0.17 * (1 - 0.30 * x)
        v += [o + Vector((0, k, 0)), o - Vector((0, k, 0))]
    v.append(Vector((0.026 + 0.40, 1.0, 0.03)))
    N = len(v)
    f = [[i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2] for i in range(n - 2)] + [[6, 7, N - 1], [6, N - 1, 8], [N - 1, 7, 9]]
    t = Vector((0, 0, 0.007))
    p = add(R, "stone", [q + t for q in v] + [q - t for q in v], f + [[i + N for i in q[::-1]] for q in f], [W] * (2 * len(f)))
    p["tone"] = lambda q, m, c: mix(WD, W, 0.5 + 0.5 * math.cos(q.x * 12 - 0.6))
    return 1.4


def hang_rao():
    """Một đoạn rào dài 1,2 dọc trục x: ba cọc, hai thanh ngang, năm nan; hai đầu nối khít với đoạn kế"""
    L, D = lin("#fff0cf"), lin("#b98a50")
    for x in (-0.6, 0.0):
        stake(Vector((x, 0, 0)), 0.50, 0.050, 0, D, L, sides=6)
    for i in range(4):
        x = -0.6 + (i + 1) * 0.2 + (0.2 if i > 1 else 0)
        q = block(R, (x, 0.22 + 0.006 * (i % 2), 0.030), (0.115, 0.36, 0.030), mix(D, L, 0.75), L, 0.010, (0, 0, 0.03 * (-1) ** i))
        chisel(q)["tone"] = lambda v, n, c: c * (0.66 + 0.9 * max(0, v.y))
        tip = plate(R, [(x - 0.057, 0.395, 0.030), (x + 0.057, 0.395, 0.030), (x, 0.455, 0.030)], 0.028, L, L)
    for y in (0.13, 0.31):
        sleek(block(R, (0, y, -0.004), (1.2, 0.050, 0.034), L, L, 0.0), D * 0.9, L * 0.95)
    return 0.5


MODELS = {"nha-xanh-1": xanh1, "nha-xanh-2": xanh2, "nha-xanh-3": xanh3, "nha-do-1": do1, "nha-do-2": do2, "nha-do-3": do3, "nha-cot-co": cot_co, "nha-hang-rao": hang_rao}

os.makedirs(OUT, exist_ok=True)
for name, make in MODELS.items():
    if ONLY and name not in ONLY:
        continue
    parts.clear()
    height = make()
    r = max(math.hypot(v.x, v.z) for p in parts for v in p["v"])
    top = max(v.y for p in parts for v in p["v"])
    save(os.path.join(OUT, name + ".glb"), name, parts, None, None, dict(height=height), reach=0.42, floor=0.54)
    print(f"   bán kính {r:.2f}, đỉnh cao {top:.2f}, {os.path.getsize(os.path.join(OUT, name + '.glb')) / 1024:.0f} KB", flush=True)
