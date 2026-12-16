"""
Dựng công trình và cảnh vật riêng cho từng bản đồ của game Pháo Đài Pha Lê bằng Blender chạy nền
(docs/ai-reviews/phao-dai/PLAN-do-hoa-moi.md, mục 8, đợt 5b). Thiết kế riêng của dự án. Mỗi mô hình một file, gốc ở chân, mặt trước hướng +z.

  blender -b --python-use-system-env --python scripts/phao-dai-canh.py -- public/games/phao-dai/canh [thư-mục-ảnh] [tên,tên…]
"""
import math
import os
import random
import sys

import numpy as np
from mathutils import Euler, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from phao_dai_blender import Clay, add, ball, block, chisel, closed, ellipse, lin, loft, mix, parts, plate, rock, save, shoot, soften, tree, tuft, wash  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1 :]
OUT = ARGS[0]
SHOTS = ARGS[1] if len(ARGS) > 1 else None
ONLY = ARGS[2].split(",") if len(ARGS) > 2 else None
R = "root"
TAU = math.tau


GOLD, GOLD_HI = lin("#f0ab24"), lin("#ffe07a")
WOOD, WOOD_HI = lin("#7a4a28"), lin("#a8703c")
MOSS, MOSS_HI = lin("#5f9e38"), lin("#9ad04c")


# ───────────── Cổng quái ─────────────


# ───────────── Thung lũng ─────────────


# ───────────── Đèo sương ─────────────


# ───────────── Cầu dung nham ─────────────
# Đá nhuốm tím mận, chân ánh than hồng, mặt trên ửng đào: tách hẳn khỏi nền đất nâu và khỏi Golem xám.
LV, LV_HOT, LV_D = lin("#ff5410"), lin("#ffd24a"), lin("#d0240c")
LAVA_PLUM_D, LAVA_PLUM, LAVA_PLUM_HI, LAVA_ROSE, LAVA_PEACH, LAVA_EMBER = lin("#2d1c42"), lin("#5f3d70"), lin("#96678f"), lin("#946a94"), lin("#f6c8b0"), lin("#c4341c")
LIGHT_B = Vector((-0.45, 0.7, 0.55)).normalized()


def ease_b(a, b, v):
    k = max(0.0, min(1.0, (v - a) / (b - a)))
    return k * k * (3 - 2 * k)


def plum_b(y, n, foot=0.3, top=1.4, ember=0.8, sky=0.75):
    """Màu đá ở độ cao y: chân hắt than hồng, lên cao sáng dần, mặt ngửa ửng đào, mặt khuất nắng ngả tối"""
    k = max(0.0, min(1.0, y / top))
    c = mix(LAVA_PLUM_D, LAVA_PLUM, k * 2) if k < 0.5 else mix(LAVA_PLUM, LAVA_PLUM_HI, k * 2 - 1)
    c = c * (0.74 + 0.5 * max(0.0, n.dot(LIGHT_B)))
    c = mix(c, mix(LAVA_ROSE * 0.8, LAVA_PEACH * 0.85, k), ease_b(0.5, 0.98, n.y) * sky)
    return mix(c, LAVA_EMBER, ember * (1 - ease_b(0.0, foot, y)) * (1 - 0.7 * max(0.0, n.y)))


def stone_b(c, rad, n, seed, bevel=0.02, rot=(0, 0, 0), flat_y=None, foot=0.3, top=1.4, ember=0.8, sky=0.55, jitter=0.22):
    """Đá đẽo: mặt lớn sạch, chỉ cạnh ngửa lên trời mới sáng (cạnh nào cũng sáng thì rối như lưới)"""
    p = rock(R, c, rad, n, seed, bevel, rot=rot, base=np.full(3, 0.4), edge=np.full(3, 1.0), flat_y=flat_y, jitter=jitter, vary=0.12)
    if flat_y is not None:
        trim_b(p, lambda q, u: u.y < -0.9 and q.y < flat_y + 0.03)
    chisel(p, lambda v, u, m: np.clip((mix(plum_b(v.y, u, foot, top, ember, sky), mix(LAVA_ROSE, LAVA_PEACH, 0.6), 0.65 * ease_b(0.1, 0.8, u.y)) if m[0] > 0.7 else plum_b(v.y, u, foot, top, ember, sky) * (0.6 + m[0])), 0, 1))
    return p


def trim_b(p, gone):
    """Bỏ mặt không bao giờ thấy: gone(tâm, pháp tuyến)"""
    keep = []
    for i, f in enumerate(p["f"]):
        vs = [p["v"][k] for k in f]
        n = sum(((vs[k] - vs[0]).cross(vs[k + 1] - vs[0]) for k in range(1, len(vs) - 1)), Vector())
        if n.length < 1e-10 or not gone(sum(vs, Vector()) / len(vs), n.normalized()):
            keep.append(i)
    p["f"], p["c"] = [p["f"][i] for i in keep], [p["c"][i] for i in keep]
    return p


def trim_buried_b(ps):
    """Bỏ mặt nằm trọn trong khối kín khác: đỡ một phần tam giác mà nhìn không khác"""
    up = Vector((0.013, 1, 0.017)).normalized()
    solid = [(p, tree(p), [min(v[i] for v in p["v"]) for i in range(3)], [max(v[i] for v in p["v"]) for i in range(3)]) for p in ps]

    def inside(t, q):
        k, o = 0, q
        for _ in range(12):
            h = t.ray_cast(o, up)[0]
            if h is None:
                break
            k, o = k + 1, h + up * 1e-4
        return k % 2 == 1

    for p, _, _, _ in solid:
        def gone(f):
            for q, t, lo, hi in solid:
                if q is not p and all(all(lo[i] < p["v"][k][i] < hi[i] for i in range(3)) for k in f) and all(inside(t, p["v"][k]) for k in f):
                    return True
            return False
        keep = [i for i, f in enumerate(p["f"]) if not gone(f)]
        p["nf"], p["nc"] = [p["f"][i] for i in keep], [p["c"][i] for i in keep]
    for p, *_ in solid:
        p["f"], p["c"] = p.pop("nf"), p.pop("nc")


def ribbon_b(rows, colors, glow=1.0):
    """Dải nhiều cột đỉnh: rows = [[điểm…]…] dọc theo dòng, colors cùng cỡ"""
    m = len(rows[0])
    v = [Vector(q) for r in rows for q in r]
    f = [[i * m + k, i * m + k + 1, (i + 1) * m + k + 1, (i + 1) * m + k] for i in range(len(rows) - 1) for k in range(m - 1)]
    p = add(R, "stone", v, f, [LV] * len(f))
    p.update(glow=glow, vc=[np.clip(c, 0, 1) for r in colors for c in r])
    return p


def vein_b(part, view, org, pts, w, lift=0.012, cuts=2):
    """Khe nứt rực trên mặt đá: ít điểm, ba lớp (viền cháy sẫm, cam, lõi vàng), thon về hai đầu"""
    t, view = tree(part), Vector(view).normalized()
    right = Vector((0, 1, 0)).cross(view).normalized()
    up = view.cross(right)
    fine = [(a[0] + (b[0] - a[0]) * k / cuts, a[1] + (b[1] - a[1]) * k / cuts) for a, b in zip(pts, pts[1:]) for k in range(cuts)] + [pts[-1]]
    hit = [t.ray_cast(Vector(org) + right * a + up * b + view * 4, -view)[:2] for a, b in fine]
    hit = [h for h in hit if h[0] is not None]
    N = len(hit)
    if N < 3:
        return
    for width, up_by, col, glow in ((1.9, 0.0, LAVA_PLUM_D * 0.5, 0.0), (1.0, 0.006, LV, 1.0), (0.42, 0.011, LV_HOT, 1.0)):
        rows = []
        for i, (h, n) in enumerate(hit):
            d = (hit[min(i + 1, N - 1)][0] - hit[max(i - 1, 0)][0]).normalized()
            n = sum((hit[j][1] for j in range(max(0, i - 1), min(N, i + 2))), Vector()).normalized()
            s = n.cross(d).normalized() * w * width * 0.5 * (0.12 + 0.88 * math.sin(math.pi * min(1, 0.12 + i / (N - 1) * 0.88)) ** 0.7)
            rows.append([h + n * (lift + up_by) + s, h + n * (lift + up_by) - s])
        p = ribbon_b(rows, [[col, col]] * N, glow)
        a, b, c = (p["v"][k] for k in p["f"][0][:3])
        if (b - a).cross(c - a).dot(view) < 0:
            p["f"] = [q[::-1] for q in p["f"]]


def spike_b(a, b, r, c0, c1, sides=5, bend=(0, 0, 0), glow=0.0, rings=1, power=1.0):
    """Gai, răng, sừng: nón cong nhọn thật (không tốn nắp), gốc c0 sang ngọn c1"""
    a, b, bend = Vector(a), Vector(b), Vector(bend)
    at = lambda k: a.lerp(b, k) + bend * (4 * k * (1 - k))
    v, f, vc = [], [], []
    side = None
    for i in range(rings):
        k = i / rings
        d = (at(k + 0.02) - at(max(0, k - 0.02))).normalized()
        side = (side - d * side.dot(d)).normalized() if side else d.orthogonal().normalized()
        up = d.cross(side)
        for j in range(sides):
            w = j / sides * TAU
            n = side * math.cos(w) + up * math.sin(w)
            v.append(at(k) + n * r * (1 - k**1.5) ** power)
            vc.append(mix(c0, c1, k) * (1 if glow else 0.78 + 0.42 * max(0, n.dot(LIGHT_B))))
    v.append(b)
    vc.append(np.array(c1))
    for i in range(rings - 1):
        f += [[i * sides + j, i * sides + (j + 1) % sides, (i + 1) * sides + (j + 1) % sides, (i + 1) * sides + j] for j in range(sides)]
    f += [[(rings - 1) * sides + j, (rings - 1) * sides + (j + 1) % sides, rings * sides] for j in range(sides)]
    p = add(R, "stone", v, f, [c0] * len(f))
    p.update(smooth=75, glow=glow, vc=[np.clip(c, 0, 1) for c in vc])
    return p


def crag_b(prof, seg, amp, seed, top, streams=(), notch=0.0, jag=0.0, foot=0.3, pool=0.45, hot=1.0, steps=2):
    """
    Núi phun: thân liền mịn có sống và rãnh, miệng sứt, hồ lửa trong lòng, dung nham tràn qua chỗ sứt chảy xuống.
    prof = [(bán kính, cao)…] từ chân tới mép trong miệng; streams = [(góc, rộng, dài tới đâu 0…1, uốn)…]; pool = cao của hồ lửa so với `top`.
    """
    rng = random.Random(seed)
    ph = [rng.uniform(0, TAU) for _ in range(3)]
    n = len(prof) - 1
    ridge = lambda a: 0.6 * math.cos(5 * a + ph[0]) + 0.4 * math.cos(8 * a + ph[1]) + 0.25 * math.cos(13 * a + ph[2])
    near = lambda a, w: max([0.0] + [math.exp(-((math.remainder(a - s[0], TAU) / w) ** 2)) for s in streams])

    def spot(a, t):
        """t = 0 chân, 1 mép trong miệng"""
        i = min(n - 1, int(t * n))
        k = t * n - i
        r, y = (prof[i][j] + (prof[i + 1][j] - prof[i][j]) * k for j in (0, 1))
        r *= 1 + amp * (1 - 0.6 * t) * (ridge(a) - 0.9 * near(a, 0.22))
        rim = ease_b(top * 0.72, top, y)
        return Vector((math.sin(a) * r, max(0, y - rim * (notch * near(a, 0.26) - jag * math.cos(7 * a + ph[0]) * math.cos(3 * a))), math.cos(a) * r))

    v = [spot(j / seg * TAU, i / n) for i in range(n + 1) for j in range(seg)]
    f = [[i * seg + j, i * seg + (j + 1) % seg, (i + 1) * seg + (j + 1) % seg, (i + 1) * seg + j] for i in range(n) for j in range(seg)]
    body = add(R, "stone", v, f, [LAVA_PLUM] * len(f))

    def skin(q, u, c):
        a = math.atan2(q.x, q.z)
        c = plum_b(q.y, u, foot, top, 0.7, 0.28) * (1 + 0.22 * max(-1, min(1, ridge(a))))
        c = mix(c, LAVA_EMBER, 0.85 * near(a, 0.20) * ease_b(0, top * 0.4, q.y))
        return mix(c, LV_D, 0.75 * ease_b(top * 0.74, top * 1.02, q.y) * (1 - 0.6 * max(0, u.y)))

    soften(body, skin)
    # hồ lửa
    r0, y0 = prof[-1][0] * 1.12, top * (1 - pool)
    m = max(8, seg // 2)
    ring = lambda k, dy: [Vector((math.sin(j / m * TAU) * r0 * k, y0 + dy, math.cos(j / m * TAU) * r0 * k)) for j in range(m)]
    p = add(R, "stone", ring(1, 0) + ring(0.55, 0.01) + [Vector((0, y0 + 0.02, 0))], [[j, (j + 1) % m, m + (j + 1) % m, m + j] for j in range(m)] + [[m + j, m + (j + 1) % m, 2 * m] for j in range(m)], [LV] * 2 * m)
    p.update(glow=1.0, vc=[LV] * m + [mix(LV, LV_HOT, 0.75)] * m + [mix(LV_HOT, np.ones(3), 0.35)])
    # dòng chảy: mặt phồng, rìa đỏ sẫm, lõi vàng nguội dần khi xuống thấp
    for a0, w, end, sway in streams:
        rows, cols = [], []
        N = max(4, int(n * steps * (1 - end)))
        for i in range(N + 1):
            k = i / N
            t = 1 - (1 - end) * k
            a = a0 + sway * math.sin(k * 5.2) * (0.3 + k)
            ww = w * (0.75 + 0.45 * math.sin(k * 7 + a0 * 3) ** 2) * (1 if i < N else 0.25)
            mid = spot(a, t)
            rad = max(0.12, math.hypot(mid.x, mid.z))
            row = []
            for s, lift in ((-1, 0.0), (-0.5, 0.7), (0, 1.0), (0.5, 0.7), (1, 0.0)):
                q = spot(a + s * ww / rad, t)
                out = Vector((q.x, 0.6 * rad, q.z)).normalized()
                row.append(q + out * (0.012 + lift * ww * 0.32))
            rows.append(row)
            cool = ease_b(0.25, 1.0, k) * hot
            mid_c = mix(mix(LV_HOT, np.ones(3), 0.2), LV, cool * 0.8)
            cols.append([LV_D, mix(LV, LV_D, cool * 0.4), mid_c, mix(LV, LV_D, cool * 0.4), LV_D])
        p = ribbon_b(rows, cols)
        p["f"] = [q[::-1] for q in p["f"]]
        closed_to_b(p, Vector((math.sin(a0), 0.8, math.cos(a0))))
    return spot


def closed_to_b(p, d):
    """Lật cả dải nếu đang quay lưng lại hướng d"""
    n = Vector()
    for f in p["f"]:
        a, b, c = (p["v"][k] for k in f[:3])
        n += (b - a).cross(c - a)
    if n.dot(d) < 0:
        p["f"] = [q[::-1] for q in p["f"]]


def volcano():
    prof = [(2.02, 0), (1.78, 0.16), (1.45, 0.46), (1.18, 0.86), (0.97, 1.30), (0.82, 1.74), (0.73, 2.12), (0.67, 2.36), (0.54, 2.38), (0.45, 2.06)]
    crag_b(prof, 36, 0.10, 8, 2.4, ((0.30, 0.16, 0.06, 0.16), (-0.72, 0.11, 0.30, -0.20), (1.38, 0.12, 0.22, 0.18), (2.75, 0.13, 0.14, 0.2), (-2.1, 0.10, 0.34, 0.2)), 0.26, 0.12, 0.5, 0.10)
    # răng đá quanh miệng, chừa chỗ dung nham tràn
    for a, s, h in ((-0.22, 0.20, 2.40), (0.82, 0.22, 2.42), (2.05, 0.21, 2.40), (-2.75, 0.2, 2.38), (-1.38, 0.23, 2.44)):
        stone_b((math.sin(a) * 0.66, h - 0.16, math.cos(a) * 0.66), (s * 0.95, s * 1.0, s * 0.8), 12, int(a * 10) + 60, 0.024, foot=0.01, top=3.6, ember=0, rot=(0, a, 0))
    for k, (a, r, s) in enumerate(((0.02, 1.86, 0.28), (0.72, 1.84, 0.34), (1.12, 1.98, 0.2), (1.9, 1.85, 0.32), (2.42, 1.9, 0.22), (3.3, 1.86, 0.32), (-2.35, 1.8, 0.24), (-1.5, 1.82, 0.34), (-0.98, 1.95, 0.2), (-0.45, 1.84, 0.3))):
        stone_b((math.sin(a) * r, s * 0.42, math.cos(a) * r), (s, s * 0.95, s * 0.85), 13, 60 + k, 0.022, flat_y=0, foot=0.2, top=0.9, rot=(0, a, 0))


def basalt():
    """Cụm cột đá lục giác: so le, đầu vát nghiêng, mặt trên sáng, chân hắt than hồng, vài khe rực. Lặp nhiều nhất trên bản đồ nên mỗi cột chỉ vài chục tam giác"""
    cols = []
    for x, z, y0, h, r, lean, cut in (
        (-0.04, -0.06, 0.40, 1.36, 0.225, (0.0, 0.0), (0.05, 0.10)),
        (0.33, -0.16, 0.20, 1.03, 0.195, (0.03, -0.01), (0.12, 0.05)),
        (-0.36, -0.20, 0.00, 0.86, 0.185, (-0.04, -0.02), (-0.10, 0.08)),
        (-0.27, 0.22, 0.00, 0.60, 0.200, (-0.03, 0.04), (-0.08, 0.14)),
        (0.17, 0.28, 0.00, 0.80, 0.190, (0.02, 0.04), (0.06, 0.12)),
        (0.47, 0.16, 0.00, 0.42, 0.165, (0.06, 0.03), (0.14, 0.06)),
        (0.02, 0.53, 0.00, 0.27, 0.160, (0.0, 0.06), (-0.04, 0.16)),
        (0.12, -0.38, 0.00, 0.66, 0.170, (0.02, -0.04), (0.04, -0.12)),
    ):
        ys = [y0, h - 0.055, h] if y0 else [0, min(0.24, h * 0.5), h - 0.05, h]
        v = []
        for i, y in enumerate(ys):
            rr = r * (1.07 if i == 0 else 1.0 if i < len(ys) - 1 else 0.80)
            for k in range(6):
                a = k / 6 * TAU + 0.26 + x
                dx, dz = math.sin(a) * rr, math.cos(a) * rr
                s = 1.0 if i >= len(ys) - 2 else 0.0
                v.append(Vector((x + dx + lean[0] * y / h, y + s * (dx * cut[0] + dz * cut[1]) * 2.2, z + dz + lean[1] * y / h)))
        m = len(ys) - 1
        f = [[i * 6 + k, i * 6 + (k + 1) % 6, (i + 1) * 6 + (k + 1) % 6, (i + 1) * 6 + k] for i in range(m) for k in range(6)] + [[m * 6 + k for k in range(6)]]
        p = add(R, "stone", v, f, [np.full(3, 0.5 if i == m - 1 else 0.0) for i in range(m) for _ in range(6)] + [np.ones(3)])
        glow_up = 0.62 + 0.38 * h / 1.36

        def tone(q, n, c, up=glow_up):
            if c[0] > 0.8:
                return mix(LAVA_ROSE, LAVA_PEACH, 0.42) * up
            if c[0] > 0.3:
                return mix(LAVA_ROSE, LAVA_PEACH, 0.9) * (0.75 + 0.3 * max(0, n.dot(LIGHT_B))) * min(1, up * 1.1)
            return plum_b(q.y, n, 0.34, 1.5, 0.95) * (0.9 + 0.2 * n.x * -1)

        p["tone"] = tone
        cols.append(p)
    # khe rực bò dọc mặt cột
    vein_b(cols[4], (0.1, 0, 1), (0.17, 0.36, 0.3), [(-0.02, -0.3), (0.05, -0.12), (-0.03, 0.04), (0.03, 0.2)], 0.075, cuts=1)
    vein_b(cols[0], (-0.15, 0, 1), (-0.10, 0.9, 0), [(0.05, -0.2), (-0.03, -0.04), (0.04, 0.1), (0.0, 0.26)], 0.07, cuts=1)
    vein_b(cols[2], (-1, 0, 0.35), (-0.36, 0.4, -0.2), [(0.0, -0.3), (0.05, -0.1), (-0.03, 0.08), (0.02, 0.22)], 0.07, cuts=1)
    vein_b(cols[1], (1, 0, -0.1), (0.33, 0.6, -0.16), [(0.02, -0.22), (-0.04, -0.02), (0.03, 0.2)], 0.07, cuts=1)
    # than hồng dưới chân: hồ lửa nhỏ loang giữa các cột
    rim = [(0.0, 0.70), (0.7, 0.60), (1.35, 0.63), (2.1, 0.52), (2.9, 0.56), (3.7, 0.50), (4.5, 0.57), (5.3, 0.52), (5.8, 0.56)]
    k = len(rim)
    ring = [Vector((math.sin(a) * r, 0.0, math.cos(a) * r)) for a, r in rim] + [Vector((math.sin(a) * r * 0.82, 0.035, math.cos(a) * r * 0.82)) for a, r in rim]
    p = add(R, "stone", ring, [[i, (i + 1) % k, k + (i + 1) % k, k + i] for i in range(k)] + [[k + i for i in range(k)]], [LV] * (k + 1))
    p.update(glow=0.85, vc=[LV_D * 0.6] * k + [mix(LV, LV_HOT, 0.5)] * k)


def vent():
    """Miệng phun nhỏ: gò đá thấp, hồ lửa to, hai dòng tràn"""
    crag_b([(0.60, 0), (0.50, 0.10), (0.38, 0.25), (0.31, 0.36), (0.24, 0.37), (0.20, 0.28)], 18, 0.10, 5, 0.37, ((0.35, 0.065, 0.0, 0.12), (-1.5, 0.05, 0.1, -0.2), (2.7, 0.05, 0.1, 0.2)), 0.07, 0.03, 0.14, 0.14, 0.7, 1)
    for k, (a, r, s) in enumerate(((-0.35, 0.52, 0.15), (1.1, 0.53, 0.13), (1.85, 0.50, 0.16), (3.5, 0.50, 0.14), (-2.2, 0.52, 0.12))):
        stone_b((math.sin(a) * r, s * 0.45, math.cos(a) * r), (s, s * 0.95, s * 0.85), 10, 15 + k, 0.014, flat_y=0, foot=0.10, top=0.42, rot=(0, a, 0))


LAVA_BONE_D, LAVA_BONE, LAVA_BONE_HI = lin("#8a5a4e"), lin("#e6bd8e"), lin("#fff4da")


def bone_b(path, radii, sides=6, y1=0.8, up=(0, 1, 0)):
    """Xương: chân vùi tro tím nâu, lên cao ngà sáng"""
    return soften(loft(R, path, radii, sides, LAVA_BONE, up=up), lambda q, n, c: mix(mix(LAVA_BONE_D, LAVA_BONE, q.y / (y1 * 0.45)), LAVA_BONE_HI, (q.y / y1 - 0.4) * 1.2) * (0.74 + 0.36 * max(0, n.dot(LIGHT_B))))


def bones():
    """Bộ xương rồng nằm vùi: sọ to có sừng, lồng sườn cong ôm, gai sống lưng"""
    bone_b([(0.10, 0.02, -1.36), (0.08, 0.20, -1.05), (0.03, 0.40, -0.62), (-0.02, 0.46, -0.12), (0, 0.36, 0.36), (0, 0.30, 0.60)], [0.03, 0.075, 0.105, 0.115, 0.10, 0.09], 6)
    for z, w, h in ((-0.72, 0.44, 0.60), (-0.40, 0.56, 0.78), (-0.06, 0.60, 0.84), (0.28, 0.50, 0.70)):
        for s in (1, -1):
            p = bone_b([(s * 0.03, 0.42, z), (s * w * 0.62, h, z - 0.03), (s * w * 1.02, h * 0.62, z + 0.02), (s * w * 0.86, 0.0, z + 0.12)], [(0.075, 0.06), (0.085, 0.06), (0.07, 0.05), (0.035, 0.03)], 5)
        spike_b((0, 0.46, z + 0.02), (0, h + 0.10, z - 0.13), 0.085, LAVA_BONE, LAVA_BONE_HI, 4)
    # sọ
    skull = Clay()
    skull.ball((0, 0.40, 0.72), (0.27, 0.235, 0.26), LAVA_BONE, R, 0.0)
    skull.ball((0, 0.31, 1.06), (0.17, 0.13, 0.30), LAVA_BONE, R, 0.10)
    skull.ball((0, 0.31, 1.33), (0.12, 0.09, 0.09), LAVA_BONE, R, 0.06)
    for s in (1, -1):
        skull.limb([(s * 0.23, 0.55, 0.80), (s * 0.07, 0.43, 1.06)], [0.06, 0.045], LAVA_BONE_HI, R, 0.05)
        skull.ball((s * 0.20, 0.27, 0.80), (0.10, 0.10, 0.14), LAVA_BONE, R, 0.06)
        skull.ball((s * 0.185, 0.44, 0.955), (0.075, 0.062, 0.085), LAVA_BONE_D * 0.3, R, 0.02, cut=True, kc=0.015)
    skull.ball((0, 0.10, 1.12), (0.16, 0.06, 0.28), LAVA_BONE_D, R, 0.02)
    skull.mesh(330, 0.022, lambda V, N, c: c * (0.62 + 0.42 * np.clip((V[:, 1:2] - 0.02) / 0.5, 0, 1)) * (0.80 + 0.34 * np.clip(N @ np.array(LIGHT_B), 0, 1))[:, None], edge=0.25, cavity=0.35)
    for s in (1, -1):
        spike_b((s * 0.18, 0.53, 0.64), (s * 0.44, 0.94, 0.26), 0.10, LAVA_BONE, LAVA_BONE_HI, 6, bend=(s * 0.09, -0.03, -0.05), rings=3)
        b = ball(R, "stone", (s * 0.175, 0.435, 0.935), (0.042, 0.038, 0.042), LV, LV_HOT, 6, 3)
        b["glow"] = 1.0
        for k in range(3):
            spike_b((s * (0.15 - 0.022 * k), 0.23, 1.06 + k * 0.12), (s * (0.15 - 0.022 * k), 0.08, 1.07 + k * 0.12), 0.035, LAVA_BONE_HI, LAVA_BONE_HI, 3)


def ember_tree():
    """Cây cháy: thân xoắn mập, cành vươn, ngọn còn cháy thành búp lửa, vết nứt rực dọc thân"""
    bd, bm, bh = lin("#2c1a36"), lin("#5c384e"), lin("#b07a7c")

    def bark(q, n, c):
        c = mix(mix(bd, bm, q.y / 0.9), bh, (q.y - 0.9) / 1.2) * (0.72 + 0.55 * max(0, n.dot(LIGHT_B)))
        return mix(c, LAVA_EMBER, 0.7 * (1 - ease_b(0, 0.28, q.y)))

    def limb(path, rad, sides):
        """Càng gần ngọn đang cháy càng hồng lên"""
        tip = Vector(path[-1])
        return soften(loft(R, path, rad, sides, bm, up=(0, 0, 1)), lambda q, n, c: mix(bark(q, n, c), LV_D, 0.9 * (1 - ease_b(0.03, 0.34, (q - tip).length)) * (sides < 8)))

    t = limb([(0, -0.02, 0), (0.03, 0.14, 0.01), (0.07, 0.42, 0.02), (-0.04, 0.82, 0.02), (0.07, 1.20, 0), (0.06, 1.46, -0.06)], [0.25, 0.17, 0.135, 0.125, 0.085, 0.05], 8)
    for k, L in enumerate((0.40, 0.36, 0.42, 0.37, 0.38)):
        a = k / 5 * TAU + 0.3
        d = Vector((math.sin(a), 0, math.cos(a)))
        spike_b(d * 0.08 + Vector((0, 0.15, 0)), d * L, 0.095, LAVA_EMBER * 0.6, bd, 5, bend=(0, 0.03, 0))
    tips = []
    for pts, r in (
        (((0.0, 0.76, 0.02), (0.30, 0.98, 0.10), (0.42, 1.26, 0.12), (0.46, 1.46, 0.10)), 0.082),
        (((-0.02, 0.90, 0), (-0.28, 1.10, -0.06), (-0.38, 1.38, -0.10), (-0.36, 1.54, -0.10)), 0.078),
        (((0.06, 1.28, 0), (0.0, 1.50, -0.08), (0.10, 1.72, -0.14), (0.12, 1.80, -0.15)), 0.06),
        (((0.02, 0.60, 0.04), (-0.20, 0.78, 0.20), (-0.32, 0.98, 0.26), (-0.32, 1.06, 0.26)), 0.062),
        (((0.22, 0.94, 0.06), (0.26, 1.10, 0.24), (0.22, 1.28, 0.32), (0.20, 1.36, 0.32)), 0.045),
    ):
        limb(pts, [r, r * 0.8, r * 0.5, r * 0.3], 6)
        tips.append((Vector(pts[-1]), r))
    # búp lửa: giọt nhọn đầu, gốc đỏ ngọn vàng
    for i, (q, r) in enumerate(tips):
        s = 0.045 + r * 0.5
        h = s * 4.2 if i != 2 else 0.24
        rings = [(-0.12, 0.3), (0.10, 0.95), (0.30, 0.92), (0.62, 0.42), (1.0, 0.02)]
        bend = Vector((0.09 * (-1) ** i, 0, 0.02))
        p = loft(R, [q + Vector((0, h * y, 0)) + bend * max(0, y) ** 2 for y, _ in rings], [s * k for _, k in rings], 7, LV, glow=0.9, up=(0, 0, 1))
        soften(p, lambda v, n, c, q=q, h=h: mix(mix(LV_D, LV, (v.y - q.y) / h * 2.4), LV_HOT, (v.y - q.y) / h * 1.7 - 0.6))
    vein_b(t, (0.15, 0.05, 1), (0.02, 0.7, 0), [(0.04, -0.52), (-0.04, -0.28), (0.05, -0.06), (-0.04, 0.18), (0.04, 0.42)], 0.085)
    vein_b(t, (-1, 0.05, -0.6), (0, 0.6, 0), [(0.03, -0.40), (-0.04, -0.16), (0.04, 0.08), (0.0, 0.32)], 0.08)
    vein_b(t, (0.9, 0.05, -0.5), (0, 0.6, 0), [(0.0, -0.40), (0.05, -0.16), (-0.03, 0.08), (0.03, 0.32)], 0.08)


def boulder_b():
    """Tảng đá dung nham: ba hòn đẽo, hòn lớn nứt rực"""
    a = stone_b((0, 0.25, 0), (0.47, 0.44, 0.41), 16, 4, 0.026, flat_y=0, foot=0.22, top=0.85)
    stone_b((0.42, 0.13, 0.15), (0.25, 0.23, 0.23), 11, 5, 0.02, flat_y=0, foot=0.18, top=0.6)
    stone_b((-0.37, 0.10, 0.23), (0.18, 0.17, 0.17), 10, 6, 0.016, flat_y=0, foot=0.16, top=0.5)
    vein_b(a, (0.1, 0.65, 1), (0, 0.3, 0), [(-0.24, 0.26), (-0.10, 0.10), (0.02, 0.12), (0.10, -0.06), (0.20, -0.16)], 0.085)
    vein_b(a, (0.1, 0.65, 1), (0, 0.3, 0), [(-0.07, 0.10), (-0.12, -0.04), (-0.05, -0.20)], 0.06)
    trim_buried_b(parts[:3])


def gem_b(c, r, h, tilt, lo, mid, hi, glow=0.55, sides=6, turn=0.0):
    """Mũi pha lê: chân thon, vai vát lệch, mỗi mặt một sắc, gốc đậm ngọn sáng"""
    up = Vector((tilt[0], 1, tilt[1])).normalized()
    a = up.cross(Vector((0, 0, 1))).normalized()
    b = up.cross(a)
    c = Vector(c)
    v = []
    for k, rr in ((0.0, 0.72), (0.34, 1.0), (0.74, 0.84)):
        for j in range(sides):
            w = j / sides * TAU + turn
            v.append(c + up * h * (k + (0.05 * math.cos(w) if k > 0.5 else 0)) + (a * math.cos(w) + b * math.sin(w)) * r * rr)
    v.append(c + up * h + a * r * 0.18)
    f = [[i * sides + j, i * sides + (j + 1) % sides, (i + 1) * sides + (j + 1) % sides, (i + 1) * sides + j] for i in (0, 1) for j in range(sides)] + [[2 * sides + j, 2 * sides + (j + 1) % sides, 3 * sides] for j in range(sides)]
    p = closed(add(R, "stone", v, f, [lo] * len(f)))
    p["glow"] = glow

    def tone(q, n, _):
        k = (q - c).dot(up) / h
        face = n.dot(Vector((-0.5, 0.45, 0.7)).normalized())
        return np.clip(mix(mix(lo, mid, k * 2.2), hi, k * 1.35 - 0.62 + 0.34 * face) * (0.80 + 0.42 * max(-0.4, face)), 0, 1)

    p["tone"] = tone
    return p


def shard_b(lo, mid, hi):
    """Cụm pha lê lửa mọc từ đá: một mũi lớn dẫn đầu, các mũi nhỏ xoè quanh"""
    stone_b((0, 0.04, 0), (0.36, 0.17, 0.32), 11, 3, 0.02, flat_y=0, foot=0.16, top=0.5, ember=0.9)
    for x, z, h, r, t, w in ((0.0, -0.02, 0.81, 0.15, (0.06, 0.02), 0.2), (0.15, 0.04, 0.60, 0.115, (0.44, 0.10), 0.5), (-0.15, 0.0, 0.66, 0.12, (-0.38, 0.0), 0.0), (0.04, 0.15, 0.50, 0.105, (0.14, 0.52), 0.3), (-0.05, -0.15, 0.54, 0.10, (-0.10, -0.46), 0.7), (-0.15, 0.14, 0.36, 0.08, (-0.50, 0.50), 0.1), (0.17, 0.15, 0.30, 0.07, (0.60, 0.50), 0.4)):
        gem_b((x, 0.02, z), r, h, t, lo, mid, hi, turn=w)


def gate_b():
    """
    Cổng mặt quỷ: cả cổng là một cái đầu đá khổng lồ há miệng, lòng miệng là hồ lửa (xoáy lửa do Scene.tsx vẽ). Lỗ cổng rộng 1,5, cao 1,9.
    Hai hàm ghép bằng tảng đá quanh một lõi dung nham nên khe giữa các tảng tự rực; mặt nặn liền một khối.
    """
    horn0, horn1 = lin("#7e2f26"), lin("#ffc27c")
    for s in (1, -1):
        # lõi dung nham trong hàm
        core = loft(R, [(s * 1.06, 0.05, 0), (s * 1.12, 0.5, 0), (s * 1.12, 1.0, 0), (s * 1.02, 1.5, 0.02), (s * 0.84, 1.8, 0.04)], [0.27, 0.25, 0.235, 0.22, 0.18], 8, LV, glow=1.0, up=(0, 0, 1))
        soften(core, lambda q, n, c: mix(LV, LV_HOT, 0.25 + 0.5 * max(0, n.z)))
        for k, (x, y, rx, ry, n) in enumerate(((1.10, 0.17, 0.40, 0.26, 15), (1.17, 0.64, 0.335, 0.245, 14), (1.15, 1.11, 0.32, 0.24, 14), (1.03, 1.56, 0.315, 0.235, 14))):
            stone_b((s * x, y, 0.03 * (k % 2)), (rx, ry, rx * 0.98), n, 10 * k + s + 5, 0.028, flat_y=0 if k == 0 else None, foot=0.35, top=2.7, rot=(0, 0, -s * 0.10 * k), ember=0.75)
        # gai má chĩa ra ngoài
        for y, L, z in ((0.52, 0.34, 0.05), (0.98, 0.42, 0.0), (1.44, 0.40, 0.0)):
            spike_b((s * 1.36, y, z), (s * (1.30 + L), y + L * 0.95, z), 0.12, horn0, horn1, 5, bend=(s * 0.05, -0.04, 0), rings=2)
        # sừng lớn
        spike_b((s * 0.62, 2.30, 0.02), (s * 1.02, 3.17, 0.24), 0.23, horn0, horn1, 8, bend=(s * 0.36, -0.10, -0.06), rings=6, power=0.9)
        # nanh dưới mọc từ đất ở hai mép miệng
        spike_b((s * 0.80, 0.06, 0.30), (s * 0.70, 0.66, 0.36), 0.125, lin("#c08a5a"), LAVA_BONE_HI, 6, bend=(s * 0.07, 0, 0.03), rings=3)
    # mặt quỷ: trán đá đẽo, mày xếch chụp xuống mắt, gò má nối vào hàm, mép trên hắt đỏ vì lửa dưới miệng
    face = Clay()
    face.stone((0, 2.24, 0.02), (0.84, 0.44, 0.42), LAVA_PLUM, R, 17, 33, 0.04, edge=LAVA_PLUM_HI * 1.1)
    face.limb([(-0.84, 1.94, 0.08), (0, 2.0, 0.24), (0.84, 1.94, 0.08)], [0.20, 0.17, 0.20], LAVA_PLUM, R, 0.04)
    face.ball((0, 2.06, 0.44), (0.15, 0.15, 0.17), LAVA_PLUM, R, 0.05)
    for s in (1, -1):
        face.ball((s * 0.64, 2.00, 0.20), (0.23, 0.16, 0.21), LAVA_PLUM, R, 0.05)
        # hốc mắt ngửa chếch lên để máy quay trên cao vẫn thấy mắt
        face.ball((s * 0.38, 2.19, 0.36), (0.33, 0.16, 0.12), LAVA_PLUM_D, R, 0.04, rot=(-0.5, 0, s * 0.36))
        face.limb([(s * 0.02, 2.30, 0.47), (s * 0.36, 2.44, 0.38), (s * 0.72, 2.60, 0.06)], [0.095, 0.105, 0.07], LAVA_PLUM_HI * 0.75, R, 0.03)

    def skin(V, N, c):
        out = np.array([plum_b(v[1] - 0.6, Vector(n), 0.01, 3.6, 0, 0.35) for v, n in zip(V, N)]) * np.clip(c / LAVA_PLUM, 0.2, 1.7)
        low = np.clip(1 - (V[:, 1:2] - 1.74) / 0.30, 0, 1)
        return out + (LV_D * 0.9 - out) * low * 0.75

    p = face.mesh(1260, 0.022, skin, edge=0.4, cavity=0.5)
    for s in (1, -1):
        eye = [(-0.27, -0.05), (-0.12, -0.105), (0.10, -0.075), (0.27, 0.075), (0.12, 0.10), (-0.10, 0.035)]
        view, u = Vector((s * 0.15, 0.5, 1)), math.sin(0.30) * s
        pts = [(s * a - b * u, b + a * abs(u)) for a, b in eye][::s]
        face.patch(R, (s * 0.38, 2.185, 0.40), [(a * 1.12, b * 1.2) for a, b in pts], view, LV_D * 0.4, 0.015)
        face.patch(R, (s * 0.38, 2.185, 0.40), pts, view, lin("#ff9a1c"), 0.05, 1.0, c1=lin("#fff2a0"))
    vein_b(p, (0, 0.5, 1), (0, 2.5, 0.2), [(0.03, 0.18), (-0.04, 0.06), (0.04, -0.06), (-0.01, -0.20)], 0.085)
    # gai giữa trán
    spike_b((0, 2.58, 0.02), (0, 2.99, 0.10), 0.14, horn0, horn1, 6, bend=(0, 0.02, -0.04), rings=2)
    # hàm răng trên chĩa xuống miệng lửa
    for x, L, r in ((-0.60, 0.26, 0.085), (-0.38, 0.44, 0.11), (-0.13, 0.22, 0.08), (0.13, 0.22, 0.08), (0.38, 0.44, 0.11), (0.60, 0.26, 0.085)):
        spike_b((x, 1.90, 0.27 - abs(x) * 0.12), (x * 0.95, 1.90 - L, 0.33 - abs(x) * 0.12), r, lin("#d8a06a"), LAVA_BONE_HI, 6, rings=2)
    for s in (1, -1):
        stone_b((s * 1.36, 0.10, 0.26), (0.22, 0.19, 0.2), 10, 70 + s, 0.018, flat_y=0, foot=0.2, top=1.2)
    trim_buried_b([p for p in parts if not p.get("glow") and "clay" not in p and len(p["f"]) > 40])


# ───────────── Đồng Cỏ + Sương Tím, bản vẽ lại: khối mập, chuyển màu dọc (chân lạnh, đỉnh ấm), cạnh sáng, một điểm nhấn rực ─────────────
SUN_A = Vector((-0.40, 0.75, 0.52)).normalized()
STRAW = lin("#f2c14e")


def tri_a(lo, mid, hi, k):
    """Ba nấc màu: 0 = lo, 0,5 = mid, 1 = hi"""
    k = max(0.0, min(1.0, k))
    return mix(lo, mid, k * 2) if k < 0.5 else mix(mid, hi, k * 2 - 1)


def rise_a(lo, mid, hi, y0, y1, up=0.3):
    """Tô theo độ cao lẫn hướng nắng (cho soften, turned_a)"""
    return lambda q, n, c: tri_a(lo, mid, hi, (q.y - y0) / (y1 - y0) * (1 - up) + up * (0.5 + 0.5 * n.dot(SUN_A)))


def clay_rise_a(lo, mid, hi, y0, y1, up=0.3):
    """Như rise_a nhưng cho Clay.mesh (mảng numpy)"""

    def fn(V, N, col):
        k = np.clip(np.clip((V[:, 1] - y0) / (y1 - y0), 0, 1) * (1 - up) + up * (0.5 + 0.5 * N @ np.array(SUN_A)), 0, 1)[:, None]
        return np.where(k < 0.5, lo + (mid - lo) * k * 2, mid + (hi - mid) * (k * 2 - 1))

    return fn


def shift_a(n0, rot=(0, 0, 0), to=(0, 0, 0), k=1.0):
    """Xoay rồi dời mọi phần thêm từ parts[n0]"""
    m = Euler(rot, "XYZ").to_matrix()
    for p in parts[n0:]:
        p["v"] = [m @ (q * k) + Vector(to) for q in p["v"]]
        if p.get("vn"):
            p["vn"] = [m @ n for n in p["vn"]]


def turned_a(at, rings, sides, fn, smooth=80, glow=0.0, swell=None, rot=None):
    """Khối tròn xoay gọn mặt: rings = [(cao, bán kính)…], bán kính 0 = chóp một đỉnh; đầu hở không đậy nắp. swell(góc, cao) → hệ số bán kính"""
    at, m = Vector(at), Euler(rot or (0, 0, 0), "XYZ").to_matrix()
    v, f, row = [], [], []
    for y, r in rings:
        if r == 0:
            row.append([len(v)] * sides)
            v.append(Vector((0, y, 0)))
        else:
            row.append(list(range(len(v), len(v) + sides)))
            for k in range(sides):
                a = k / sides * TAU
                q = r * (swell(a, y) if swell else 1)
                v.append(Vector((math.sin(a) * q, y, math.cos(a) * q)))
    for a, b in zip(row, row[1:]):
        for k in range(sides):
            j = (k + 1) % sides
            f.append(list(dict.fromkeys((a[k], a[j], b[j], b[k]))))
    p = add(R, "stone", [at + m @ q for q in v], f, [np.zeros(3)] * len(f))
    p.update(smooth=smooth, glow=glow)
    return soften(p, fn, 0)


def stone_a(c, rad, n, seed, lo, hi, edge, bevel=0.035, rot=(0, 0, 0), flat=None, y=None, jitter=0.25):
    """Đá đẽo mập: mặt lớn, cạnh vát rộng và sáng, chân tối lạnh"""
    p = rock(R, c, rad, n, seed, bevel, rot=rot, base=np.ones(3), edge=np.ones(3) * 1.6, flat_y=flat, jitter=jitter, vary=0.10)
    a, b = y or (c[1] - rad[1], c[1] + rad[1])
    return chisel(p, lambda v, m, k: mix(mix(lo, hi, (v.y - a) / (b - a) * 0.75 + 0.35 * m.dot(SUN_A)) * min(k[0], 1.12), edge, (k[0] - 1.2) * 1.5 * (0.15 + 0.85 * max(0, min(1, (v.y - a) / (b - a) + 0.1)))))


def brick_a(c, size, lo, hi, edge=None, bevel=0.025, rot=(0, 0, 0), taper=1.0, y=None):
    """Khối đẽo vát cạnh (44 tam giác); bevel = 0: hộp trơn 12 tam giác"""
    edge = np.minimum(hi * 1.25, 1) if edge is None else edge
    p = block(R, c, size, np.ones(3), np.ones(3), bevel, rot, taper)
    a, b = y or (c[1] - size[1] / 2, c[1] + size[1] / 2)
    tone = lambda v, m, k: mix(lo, hi, (v.y - a) / max(b - a, 1e-6) * 0.7 + 0.4 * max(0, m.dot(SUN_A)))
    if not bevel:
        p["tone"] = tone
        return p
    # sáu mặt rộng nhất là mặt chính, còn lại là cạnh vát: tô sáng
    def area(f):
        a = p["v"][f[0]]
        return sum(((p["v"][f[i]] - a).cross(p["v"][f[i + 1]] - a) for i in range(1, len(f) - 1)), Vector()).length

    big = sorted(map(area, p["f"]), reverse=True)[5] * 0.999
    p["c"] = [np.ones(3) * (0.0 if area(f) >= big else 1.0) for f in p["f"]]
    return chisel(p, lambda v, m, k: mix(tone(v, m, k), edge, k[0] * 0.55))


def ground_a(clay, y=-0.02):
    """Cắt phẳng chân khối nặn ở mặt đất (gọi sau cùng, trước mesh)"""
    return clay._op(lambda P: (P[:, 1] - y, None), np.zeros(3), R, 0.001, 0.001, True)


def sole_a(p, y=0.0):
    """Bỏ mặt đáy nằm dưới đất, không ai thấy"""
    keep = [i for i, f in enumerate(p["f"]) if any(p["v"][k].y > y for k in f)]
    p["f"], p["c"] = [p["f"][i] for i in keep], [p["c"][i] for i in keep]
    return p


def curve_a(path, radii, n):
    """Đường Catmull-Rom qua các điểm, chia n đoạn đều theo chỉ số"""
    P = [Vector(p) for p in path]
    P = [P[0] * 2 - P[1], *P, P[-1] * 2 - P[-2]]
    out, rad = [], []
    for i in range(n + 1):
        t = i / n * (len(path) - 1)
        k = min(int(t), len(path) - 2)
        t -= k
        a, b, c, d = P[k : k + 4]
        out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t**3))
        rad.append(radii[k] + (radii[k + 1] - radii[k]) * t)
    return out, rad


def slab_a(poly, at, depth, lo, hi, glow=0.0, rot=(0, 0, 0), side=0.7):
    """Miếng phẳng đắp nổi, mặt trước hướng +z, không có mặt sau: cửa, khung, kính, chữ khắc"""
    m = Euler(rot, "XYZ").to_matrix()
    at, n = Vector(at), len(poly)
    ys = [y for _, y in poly]
    y0, y1 = min(ys), max(ys)
    v = [at + m @ Vector((x, y, depth)) for x, y in poly] + [at + m @ Vector((x, y, 0)) for x, y in poly]
    area = sum(poly[i][0] * poly[(i + 1) % n][1] - poly[(i + 1) % n][0] * poly[i][1] for i in range(n))
    f = [list(range(n))] + [[i, i + n, (i + 1) % n + n, (i + 1) % n] for i in range(n)]
    if area < 0:
        f = [q[::-1] for q in f]
    p = add(R, "stone", v, f, [np.ones(3)] + [np.ones(3) * side] * n)
    p.update(glow=glow, smooth=0, tone=lambda q, u, k: mix(lo, hi, ((m.transposed() @ (q - at)).y - y0) / max(1e-6, y1 - y0)) * k)
    return p


def arch_a(w, h, n=5, y0=0.0):
    """Đường viền ô cửa vòm: rộng w, cao h, chân ở y0"""
    r = w / 2
    return [(-r, y0), (r, y0)] + [(math.cos(a) * r, y0 + h - r + math.sin(a) * r) for a in np.linspace(0, math.pi, n)]


def window_a(at, w, h, turn=0.0, frame=None):
    """Cửa sổ vòm sáng đèn: khung gỗ, kính chuyển từ cam ấm lên vàng sáng, song chữ thập"""
    f0, f1 = frame or (WOOD * 0.8, WOOD_HI)
    m = Euler((0, turn, 0), "XYZ").to_matrix()
    at = Vector(at)
    slab_a(arch_a(w * 1.42, h * 1.30, 5, -h * 0.65), at, 0.045, f0, f1, rot=(0, turn, 0))
    slab_a(arch_a(w, h, 5, -h * 0.5), at, 0.055, lin("#ff9a2e"), lin("#fff0a0"), 1.0, (0, turn, 0))
    block(R, at + m @ Vector((0, 0, 0.055)), (w * 0.13, h * 0.96, 0.02), f0, bevel=0, rot=(0, turn, 0))
    block(R, at + m @ Vector((0, -h * 0.02, 0.055)), (w * 0.96, h * 0.11, 0.02), f0, bevel=0, rot=(0, turn, 0))


def roof_a(hw, hl, eave, ridge, lo, mid, hi, courses=3, tiles=7, sag=0.05, thick=0.055, board=None, seed=1, swoop=0.5):
    """Mái cong đầu hồi quay ra ±z, sống mái dọc z võng giữa; ngói to đầu tròn, mép dưới sáng, chỗ bị lớp trên đè tối lại"""
    rng = random.Random(seed)

    def at(t, w, lift=0.0):
        x, y = hw * (1 - t), eave + (ridge - eave) * (swoop * t + (1 - swoop) * t ** 2) + 0.05 * max(0, 0.22 - t) / 0.22
        y += sag * w * w * (0.4 + 0.6 * t)
        s = Vector((ridge - eave, hw, 0)).normalized()
        return Vector((x, y, w * hl * (1 + 0.05 * t))) + s * lift

    for s in (1, -1):
        flip = lambda q: Vector((q.x * s, q.y, q.z))
        v, f, c = [], [], []

        def face(pts, cols):
            n = len(v)
            v.extend(flip(q) for q in pts)
            c.extend(cols)
            f.append(list(range(n, n + len(pts)))[::-1] if s > 0 else list(range(n, n + len(pts))))

        for k in range(courses):
            t0, t1 = k / courses - (0.03 if k else 0.0), (k + 1) / courses
            half = (k % 2) * 0.5
            for j in range(tiles + (1 if half else 0)):
                a, b = max(-1, -1 + 2 * (j - half) / tiles), min(1, -1 + 2 * (j + 1 - half) / tiles)
                d = 0.30 / courses
                low = [at(t0 + d, a, thick), at(t0 + d * 0.12, a + (b - a) * 0.28, thick * 1.1), at(t0 + d * 0.12, a + (b - a) * 0.72, thick * 1.1), at(t0 + d, b, thick)]
                kk = 0.16 + 0.60 * k / max(1, courses - 1) + rng.uniform(-0.10, 0.12)
                base = tri_a(lo, mid, hi, kk)
                face([at(t1, b, 0.008), at(t1, a, 0.008), *low], [base * 0.62, base * 0.62, base, np.minimum(base * 1.18 + 0.03, 1), np.minimum(base * 1.18 + 0.03, 1), base])
                under = [q - Vector((0.02, thick * 1.15, 0)) for q in low]
                for i in range(3):
                    face([low[i], under[i], under[i + 1], low[i + 1]], [np.minimum(base * 1.05, 1), lo * 0.55, lo * 0.55, np.minimum(base * 1.05, 1)])
        for a, b in ((0.02, 0.35), (0.35, 0.68), (0.68, 1.0)):
            for w in (-1, 0):
                face([at(a, w + 1, -0.03), at(b, w + 1, -0.03), at(b, w, -0.03), at(a, w, -0.03)][::-1], [WOOD * 0.55] * 4)
        p = add(R, "stone", v, f, [np.zeros(3)] * len(f))
        p.update(vc=c, smooth=0)
        b0, b1 = board or (WOOD, WOOD_HI)
        for e in (1, -1):
            # ván diềm đầu hồi
            soften(loft(R, [flip(at(t, e, 0.012)) + Vector((0, 0, e * 0.015)) for t in (0.0, 0.3, 0.65, 1.0)], [(0.030, 0.055)] * 4, 4, b0, smooth=30, up=(0, 0, 1)), lambda q, n, k: mix(b0, b1, (q.y - eave) / (ridge - eave) * 0.6 + 0.4 * max(0, n.y)), 0)
    pts = [at(1, w, 0.02) for w in (-1.06, -0.4, 0.4, 1.06)]
    soften(loft(R, [(0, q.y + 0.01, q.z) for q in pts], [(0.085, 0.07)] * 4, 6, mid, smooth=70), lambda q, n, k: mix(mid, hi, 0.5 + 0.6 * n.y), 0)


def tuft_a(c, n, h, spread, lo, hi, w=0.035, seed=1):
    """Bụi cỏ: mấy lá nhọn xoè từ một gốc, mỗi lá 4 tam giác"""
    rng = random.Random(seed)
    c = Vector(c)
    for k in range(n):
        a = k / n * TAU + rng.uniform(-0.3, 0.3)
        d = Vector((math.sin(a), 0, math.cos(a)))
        s = Vector((d.z, 0, -d.x)) * w
        hh = h * rng.uniform(0.75, 1.1)
        tip = c + d * spread + Vector((0, hh, 0))
        v = [c - s, c + s, c + d * w * 1.2, tip]
        p = add(R, "stone", v, [[0, 2, 3], [2, 1, 3], [1, 0, 3]], [lo] * 3)
        closed(p)
        soften(p, lambda q, m, k: mix(lo, hi, (q.y - c.y) / hh), 0)["smooth"] = 80


def moss_a(tris, lo, mid, hi, *lumps, k=0.05, voxel=0.028, drip=()):
    """Thảm rêu, cỏ phủ: các nắm tròn hoà vào nhau, mép rủ; lumps = (tâm, bán kính[, xoay])"""
    c = Clay()
    for at, r, *rot in lumps:
        c.ball(at, r, lo, R, k, rot[0] if rot else (0, 0, 0))
    for a, b, r in drip:
        c.limb([a, b], [r, r * 0.6], lo, R, 0.05)
    y0, y1 = min([p[1] - r[1] for p, r, *_ in lumps] + [b[1] for _, b, _ in drip]), max(p[1] + r[1] for p, r, *_ in lumps)
    return c.mesh(tris, voxel, clay_rise_a(lo, mid, hi, y0, y1, 0.55))


def eye_a(clay, org, view, r, iris, hot, rim, s, slant=0.5, lid=0.35, glow=0.95, lift=0.012, pupil=(0.26, 0.62)):
    """Mắt quái to, mí xếch: viền đậm, tròng sáng, con ngươi dọc, đốm bắt sáng"""
    cut = (s * slant, r[1] * lid)
    clay.patch(R, org, ellipse(r[0] * 1.26, r[1] * 1.24, 12, cut=(cut[0], cut[1] + r[1] * 0.16)), view, rim, lift)
    p = clay.patch(R, org, ellipse(r[0], r[1], 12, cut=cut), view, iris, lift * 2, glow, dome=r[0] * 0.10, c1=hot)
    if not (p and pupil):
        return
    # con ngươi và đốm sáng nằm trên mặt phẳng tiếp xúc giữa tròng: không bị gãy theo mặt cong
    n = (p["vn"][0] + Vector(view).normalized()).normalized()
    u = Vector((0, 1, 0)).cross(n).normalized()
    w = n.cross(u)
    at = sum(p["v"][1:], Vector()) / (len(p["v"]) - 1)
    at += n * ((p["v"][0] - at).dot(n))
    for (dx, dy), (rx, ry), m, up, col, g in (((-s * 0.14, 0.0), pupil, 8, 0.012, rim * 0.5, 0.0), ((-s * 0.14 - 0.20, 0.24), (0.18, 0.18), 6, 0.020, np.ones(3), 1.0)):
        o = at + u * dx * r[0] + w * dy * r[1] + n * up
        v = [o + u * a * r[0] * rx + w * b * r[1] * ry for a, b in ellipse(1, 1, m)]
        add(R, "stone", v, [list(range(m))], [col]).update(glow=g, vn=[n] * m, vc=[col] * m)


def horn_a(path, radii, sides, c0, c1, flat=1.0, glow=0.0, power=0.9):
    """Sừng, nanh: thân tròn mịn, gốc sẫm sang ngọn sáng"""
    path = [Vector(p) for p in path]
    L = [0.0]
    for a, b in zip(path, path[1:]):
        L.append(L[-1] + (b - a).length)
    p = loft(R, path, [(r, r * flat) for r in radii], sides, c0, smooth=80, up=(0, 0, 1), glow=glow)
    near = lambda q: L[min(range(len(path)), key=lambda i: (path[i] - q).length)] / L[-1]
    return soften(p, lambda q, n, k: mix(c0, c1, near(q) ** power) * (0.88 + 0.22 * n.dot(SUN_A)))


# ── Đồng Cỏ ──


def boulder_a(lo, hi, edge, m0, m1, m2, style):
    """Tảng đá mập đội thảm cỏ. valley: cúc trắng và búi cỏ; mist: nấm con phát sáng"""
    c = Clay()
    c.stone((-0.03, 0.25, -0.02), (0.50, 0.43, 0.42), lo, R, 17, 4, 0.026, jitter=0.3)
    c.stone((0.42, 0.13, 0.15), (0.26, 0.22, 0.23), lo, R, 13, 15, 0.020, 0.02, jitter=0.3)
    c.stone((-0.36, 0.08, 0.25), (0.18, 0.15, 0.16), lo, R, 12, 6, 0.03, 0.02, jitter=0.3)
    ground_a(c)

    def skin(V, N, col):
        k = np.clip(V[:, 1] / 0.62 * 0.60 + 0.46 * (N @ np.array(SUN_A)) - 0.06, 0, 1)[:, None]
        return (np.where(k < 0.6, lo + (hi - lo) * k / 0.6, hi + (edge - hi) * (k - 0.6) / 0.4)) * np.clip(col[:, 1:2] / lo[1], 0.5, 1.5)

    sole_a(c.mesh(310, 0.022, skin, edge=0.55, cavity=0.85))
    moss_a(130, m0, m1, m2, ((-0.05, 0.655, -0.05), (0.34, 0.10, 0.29)), ((0.12, 0.62, 0.08), (0.19, 0.09, 0.16)), drip=(((-0.14, 0.62, 0.18), (-0.16, 0.49, 0.32), 0.085), ((0.16, 0.60, 0.16), (0.21, 0.51, 0.29), 0.065), ((-0.32, 0.60, -0.02), (-0.43, 0.47, 0.06), 0.06)))
    if style == "valley":
        tuft_a((0.25, 0.0, 0.36), 4, 0.17, 0.09, m0, m2, 0.032, 2)
        tuft_a((-0.50, 0.0, 0.02), 4, 0.19, 0.09, m0, m2, 0.032, 3)
        for x, y, z in ((-0.19, 0.735, 0.10), (0.06, 0.75, 0.02)):
            turned_a((x, y, z), [(0.0, 0.085), (0.026, 0.040), (0.045, 0)], 6, lambda q, n, c, y=y: mix(lin("#ffffff"), lin("#ffc62e"), (q.y - y) * 60 - 0.6), 0, rot=(0.35, 0, 0))
    else:
        for x, y, z, h, r in ((0.30, 0.36, 0.24, 0.15, 0.085), (0.43, 0.34, 0.16, 0.10, 0.060)):
            turned_a((x, y, z), [(0, r * 0.35), (h, r * 0.30)], 5, lambda q, n, c: lin("#d9f2ee"))
            turned_a((x, y + h * 0.92, z), [(0, r * 0.3), (-0.01, r), (r * 0.5, r * 0.75), (r * 0.85, 0)], 7, lambda q, n, c, y=y + h * 0.92, r=r: mix(lin("#19b8b4"), lin("#d6fff4"), (q.y - y) / r * 1.1), glow=0.7)


def cottage_a(lo, mid, hi, style):
    """Nhà tranh cổ tích: tường loe lên, mái cong ngói tròn. a: đầu hồi quay ra trước; b: mái dốc quay ra trước, có cửa sổ mái và hiên"""
    W0, W1, W2 = lin("#c99a68"), lin("#f7dfb0"), lin("#fff3d2")
    S0, S1, S2 = lin("#6f6a78"), lin("#b5ab9d"), lin("#ded3bf")
    D0, D1 = lin("#5a3220"), lin("#a5683a")
    long = style == "b"
    hx, hz = (0.60, 0.40) if long else (0.48, 0.42)

    def wall(hx, hz, top, peak):
        # thân nhà: loe nhẹ lên trên, hai đầu hồi theo ±z; tối ở chân và sát mái
        rows = [(0.10, 0.96), (0.34, 1.0), (top - 0.02, 1.08)]
        v = [Vector((sx * hx * k, y, sz * hz * (1 + (k - 1) * 0.6))) for y, k in rows for sx, sz in ((-1, 1), (1, 1), (1, -1), (-1, -1))]
        f = [[r * 4 + i, r * 4 + (i + 1) % 4, r * 4 + 4 + (i + 1) % 4, r * 4 + 4 + i] for r in (0, 1) for i in range(4)]
        n = len(v)
        v += [Vector((0, peak, hz * 1.05)), Vector((0, peak, -hz * 1.05))]
        f += [[8, 9, n], [10, 11, n + 1], [9, 10, n + 1, n], [11, 8, n, n + 1]]
        p = add(R, "stone", v, f, [W1] * len(f))
        p.update(smooth=0, glow=0.14)
        soften(p, lambda q, m, c: tri_a(W0, W1, W2, 0.95 - abs((q.y - 0.36) / (top - 0.1)) * 1.3) * (0.82 if abs(m.x) > 0.5 else 1), 0)

    n0 = len(parts)
    if long:
        wall(hz, hx, 0.72, 1.18)
        roof_a(0.70, 0.80, 0.60, 1.42, lo, mid, hi, 3, 7, 0.07, seed=5)
        shift_a(n0, (0, math.pi / 2, 0))
    else:
        wall(hx, hz, 0.78, 1.30)
        roof_a(0.90, 0.66, 0.60, 1.50, lo, mid, hi, 3, 6, 0.07, seed=3)
    # chân đá: viên to mập ở góc, viên nhỏ xen giữa
    brick_a((0, 0.07, 0), (hx * 2 + 0.16, 0.18, hz * 2 + 0.16), S0, S1, S2, 0.04)
    for x, z, s in ((1, 1, 1.0), (-1, 1, 1.15), (1, -1, 1.1)):
        stone_a((x * (hx + 0.04), 0.13, z * (hz + 0.04)), (0.125 * s, 0.14 * s, 0.12 * s), 11, 20 + x + z * 3, S0, S1, S2, 0.028, flat=0)
    # cột góc, xà ngang
    for x in (1, -1):
        for z in (1, -1):
            brick_a((x * (hx * 1.04), 0.48, z * (hz * 1.02)), (0.10, 0.62, 0.10), D0, D1, bevel=0.018 if z > 0 else 0, rot=(0, 0, -x * 0.05))
    zf = hz * 1.0
    if long:
        brick_a((0, 0.725, zf + 0.04), (1.32, 0.08, 0.07), D0, D1, bevel=0.015)
        door, win = -0.22, (0.24,)
    else:
        brick_a((0, 0.78, zf + 0.035), (1.14, 0.085, 0.08), D0, D1, bevel=0.018)
        for s in (1, -1):
            brick_a((s * 0.17, 0.98, zf + 0.03), (0.07, 0.40, 0.05), D0, D1, bevel=0, rot=(0, 0, s * 0.62))
        door, win = -0.19, (0.25,)
        window_a((0, 1.03, zf + 0.03), 0.13, 0.17)
    # cửa vòm, bậc đá
    slab_a(arch_a(0.36, 0.60, 6), (door, 0.10, zf), 0.055, S0, S2)
    slab_a(arch_a(0.26, 0.53, 6), (door, 0.10, zf), 0.075, lin("#7c3f1e"), lin("#d88a3e"))
    block(R, (door, 0.30, zf + 0.078), (0.25, 0.035, 0.012), D0, bevel=0)
    turned_a((door + 0.075, 0.37, zf + 0.085), [(-0.024, 0), (0, 0.024), (0.024, 0)], 5, lambda q, n, c: GOLD_HI, glow=0.4)
    brick_a((door, 0.05, zf + 0.17), (0.46, 0.11, 0.24), S0, S1, S2, 0.03)
    for x in win:
        window_a((x, 0.48, zf + 0.015), 0.22, 0.27)
        # bồn hoa
        brick_a((x, 0.29, zf + 0.09), (0.36, 0.09, 0.12), D0, D1, bevel=0.018)
        for i, c in enumerate(("#ff5f8f", "#ffd23f", "#ff5f8f")):
            turned_a((x - 0.11 + i * 0.11, 0.345, zf + 0.10), [(0, 0.06), (0.045, 0.055), (0.085, 0)], 6, lambda q, n, k, c=c: mix(lin("#3f8f38"), np.minimum(lin(c) * 1.1, 1), (q.y - 0.35) * 60))
    window_a((hx * 1.04, 0.48, -0.02), 0.20, 0.25, math.pi / 2)
    # ống khói vẹo, miệng loe
    cx, cz, cy = (-0.42, -0.18, 1.02) if long else (0.40, -0.20, 0.95)
    soften(loft(R, [(cx, cy, cz), (cx * 1.03, cy + 0.36, cz), (cx * 1.10, cy + 0.60, cz)], [0.125, 0.115, 0.115], 4, S1, smooth=0, up=(0, 0, 1)), rise_a(S0, S1, S2, cy, cy + 0.62), 0)
    brick_a((cx * 1.11, cy + 0.63, cz), (0.27, 0.09, 0.27), S1, S2, np.minimum(S2 * 1.2, 1), 0.025)
    block(R, (cx * 1.11, cy + 0.680, cz), (0.14, 0.01, 0.14), lin("#2e2430"), bevel=0)
    if long:
        # cửa sổ mái
        n1 = len(parts)
        slab_a([(-0.17, 0), (0.17, 0), (0.17, 0.16), (0, 0.33), (-0.17, 0.16)], (0, 0, 0), 0.30, W1, W2, side=0.8)
        window_a((0, 0.13, 0.295), 0.13, 0.16)
        for s in (1, -1):
            p = plate(R, [(0, 0.39, -0.12), (0, 0.39, 0.38), (s * 0.27, 0.10, 0.36), (s * 0.27, 0.10, -0.02)][:: 1 if s > 0 else -1], 0.05, mid)
            p["c"] = [np.ones(3)] * len(p["c"])
            p["tone"] = lambda q, n, k: mix(lo, hi, (q.y - 0.1) * 2.2 + 0.15)
        shift_a(n1, (0, 0, 0), (0.24, 0.83, 0.12))
    tuft_a((hx + 0.12, 0.0, 0.12), 4, 0.18, 0.08, MOSS * 0.7, MOSS_HI, 0.035, 5)
    tuft_a((-hx - 0.13, 0.0, 0.28), 4, 0.20, 0.08, MOSS * 0.7, MOSS_HI, 0.035, 6)


def oak_a():
    """Cổ thụ tán mây nhiều cụm, nhà gỗ nhỏ treo lưng chừng"""
    B0, B1, B2 = lin("#4a2c2c"), lin("#8c5a36"), lin("#c98f55")
    L0, L1, L2 = lin("#1d6b4a"), lin("#5cb83a"), lin("#f0ee62")
    c = Clay()
    c.limb([(0, -0.05, 0), (0, 0.28, 0), (0.05, 0.85, -0.02), (0.0, 1.45, -0.05), (0.0, 1.95, -0.1)], [0.40, 0.31, 0.235, 0.25, 0.22], B1, R, 0.05)
    for k in range(6):
        a = k / 6 * TAU + 0.35
        d = Vector((math.sin(a), 0, math.cos(a)))
        c.limb([d * 0.20 + Vector((0, 0.42, 0)), d * 0.50 + Vector((0, 0.13, 0)), d * (0.86 + 0.14 * (k % 2)) + Vector((0, -0.01, 0))], [0.15, 0.12, 0.05], B1, R, 0.09)
    for a, L in ((1.25, 0.85), (-1.45, 0.9), (2.9, 0.7)):
        d = Vector((math.sin(a), 0, math.cos(a)))
        c.limb([(0, 1.25, -0.03), d * L * 0.55 + Vector((0, 1.62, 0)), d * L + Vector((0, 2.1, 0))], [0.15, 0.12, 0.09], B1, R, 0.08)

    def bark(V, N, col):
        a = np.arctan2(V[:, 0], V[:, 2])
        k = np.clip(V[:, 1] / 1.5 * 0.55 + 0.22 + 0.30 * (N @ np.array(SUN_A)) + 0.16 * np.sin(a * 7 + V[:, 1] * 2), 0, 1)[:, None]
        # sát tán lá thì tối
        dark = 1 - 0.5 * np.clip((V[:, 1:2] - 1.45) / 0.5, 0, 1)
        return np.where(k < 0.5, B0 + (B1 - B0) * k * 2, B1 + (B2 - B1) * (k * 2 - 1)) * dark

    ground_a(c)
    sole_a(c.mesh(460, 0.035, bark, cavity=0.4))

    # tán: dựng thấp xuống 1,6 cho vừa khung dò của Clay rồi nhấc lên
    n0 = len(parts)
    t = Clay()
    puffs = ((0, 1.10, -0.28, 0.80), (-0.02, 1.62, -0.25, 0.54), (0.62, 1.22, -0.10, 0.56), (-0.66, 1.16, -0.12, 0.58), (1.02, 0.66, 0.02, 0.50), (-1.10, 0.66, 0.0, 0.52), (0.15, 0.72, -0.98, 0.58), (0.82, 0.70, -0.68, 0.50), (-0.80, 0.70, -0.70, 0.50), (-0.66, 0.72, 0.56, 0.42), (0.70, 0.76, 0.58, 0.42), (0.02, 1.16, 0.46, 0.46))
    for x, y, z, r in puffs:
        t.ball((x, y, z), (r, r * 0.84, r), L1, R, 0.07)

    def leaf(V, N, col):
        # mỗi cụm một khối sáng tối riêng: đỉnh cụm vàng nắng, đáy cụm xanh lạnh
        P = np.array([p[:3] for p in puffs])
        r = np.array([p[3] for p in puffs])
        i = np.argmin(np.linalg.norm(V[:, None] - P[None], axis=2) / r, axis=1)
        own = (V[:, 1] - P[i, 1]) / r[i]
        k = np.clip(0.26 + 0.34 * own + 0.20 * (V[:, 1] - 0.85) + 0.28 * (N @ np.array(SUN_A)), 0, 1)[:, None]
        crease = np.clip(col[:, 1] / L1[1], 0.4, 1.1)[:, None]
        return np.where(k < 0.5, L0 + (L1 - L0) * k * 2, L1 + (L2 - L1) * (k * 2 - 1)) * crease

    t.mesh(980, 0.045, leaf, cavity=0.9)
    shift_a(n0, to=(0, 1.62, 0))
    # chòi gỗ mái đỏ
    H0, H1 = lin("#a8632f"), lin("#f0bd74")
    brick_a((0, 1.33, 0.52), (1.02, 0.09, 0.74), WOOD * 0.8, WOOD_HI, bevel=0.02)
    brick_a((0, 1.64, 0.46), (0.62, 0.56, 0.48), H0, H1, bevel=0.02)
    slab_a([(-0.31, 0), (0.31, 0), (0, 0.30)], (0, 1.91, 0.66), 0.04, H1, H1)
    for s in (1, -1):
        p = plate(R, [(0, 2.27, 0.02), (0, 2.27, 0.90), (s * 0.50, 1.80, 0.86), (s * 0.50, 1.80, 0.06)][:: 1 if s > 0 else -1], 0.07, H0)
        p["c"] = [np.ones(3)] * len(p["c"])
        p["tone"] = lambda q, n, k: mix(lin("#b0262c"), lin("#ff8a52"), (q.y - 1.78) * 2.0)
    window_a((0.14, 1.64, 0.70), 0.17, 0.22)
    slab_a(arch_a(0.20, 0.42, 5), (-0.15, 1.38, 0.70), 0.03, lin("#6b351c"), lin("#b86a34"))
    for s in (1, -1):
        brick_a((s * 0.47, 1.50, 0.85), (0.06, 0.28, 0.06), WOOD, WOOD_HI, bevel=0)
    brick_a((0.12, 1.60, 0.85), (0.72, 0.05, 0.05), WOOD, STRAW * 0.8, bevel=0)
    for s in (0.10, -0.10):
        brick_a((s - 0.32, 0.66, 0.97), (0.045, 1.36, 0.045), WOOD, WOOD_HI, bevel=0, rot=(-0.1, 0, 0))
    for k in range(5):
        brick_a((-0.32, 0.18 + k * 0.25, 1.015 - k * 0.025), (0.22, 0.045, 0.05), WOOD_HI, STRAW * 0.8, bevel=0)
    for x, y, z in ((0.98, 1.60, 0.42), (-0.98, 1.64, 0.46)):
        block(R, (x, y + 0.22, z), (0.016, 0.30, 0.016), WOOD, bevel=0)
        turned_a((x, y, z), [(-0.11, 0), (-0.05, 0.085), (0.05, 0.085), (0.11, 0)], 7, lambda q, n, k, y=y: mix(lin("#ff9d2c"), lin("#fff2b0"), (q.y - y) * 4 + 0.5), glow=1.0)


def well_a():
    """Giếng đá mập, mái ngói xanh cong, nước sáng"""
    S0, S1, S2 = lin("#69667c"), lin("#b3aca6"), lin("#e6dcc8")
    rng = random.Random(3)
    # thành giếng: hai vòng đá lớn so le, viền miệng sáng
    for j, (n, y, h, r) in enumerate(((7, 0.11, 0.22, 0.355), (7, 0.32, 0.19, 0.335))):
        for k in range(n):
            a = (k + j * 0.5) / n * TAU
            g = rng.uniform(0, 0.35)
            brick_a((math.sin(a) * r, y, math.cos(a) * r), (0.30, h, 0.16), mix(S0, S1, g), mix(S1, S2, g), bevel=0.035, rot=(0, a, 0), y=(0, 0.42))
    turned_a((0, 0.40, 0), [(0.0, 0.43), (0.055, 0.445), (0.085, 0.40), (0.085, 0.29), (0.0, 0.27), (-0.10, 0.265)], 14, lambda q, n, c: mix(S1, S2, 0.4 + 0.6 * n.y) if math.hypot(q.x, q.z) > 0.28 else S0 * 0.6, 40)
    turned_a((0, 0.36, 0), [(0, 0.275), (0.004, 0.15), (0.0, 0)], 12, lambda q, n, c: mix(lin("#c6fbff"), lin("#1c8ee0"), math.hypot(q.x - 0.06, q.z - 0.08) * 4.5), glow=0.55)
    for s in (1, -1):
        brick_a((s * 0.36, 0.69, 0), (0.095, 0.62, 0.095), WOOD * 0.75, WOOD_HI, bevel=0.02, rot=(0, 0, s * 0.04))
        brick_a((s * 0.21, 0.965, 0), (0.06, 0.26, 0.06), WOOD, WOOD_HI, bevel=0, rot=(0, 0, s * 1.0))
    n0 = len(parts)
    roof_a(0.44, 0.40, 0.97, 1.27, lin("#1d4fa8"), lin("#3a8fe6"), lin("#a6e6ff"), 2, 4, 0.04, 0.045, seed=2)
    brick_a((0, 0.84, 0), (0.80, 0.075, 0.075), WOOD, WOOD_HI, bevel=0.015)
    turned_a((0.43, 0.84, 0), [(0, 0.0), (0.0, 0.085), (0.03, 0.085), (0.03, 0)], 8, lambda q, n, c: mix(WOOD, STRAW, 0.6), 0, rot=(0, 0, -math.pi / 2))
    block(R, (0.06, 0.73, 0.0), (0.02, 0.20, 0.02), STRAW, bevel=0)
    turned_a((0.06, 0.48, 0), [(0, 0), (0.0, 0.085), (0.16, 0.115), (0.15, 0.095), (0.11, 0)], 9, lambda q, n, c: mix(lin("#8a4a22"), lin("#f0a850"), (q.y - 0.48) * 6), 30)
    # cây leo một bên, hoa hồng
    moss_a(150, lin("#2d7a34"), lin("#6cc046"), lin("#d2f070"), ((-0.40, 0.45, 0.12), (0.12, 0.09, 0.15)), ((-0.38, 0.27, 0.22), (0.10, 0.14, 0.10)), ((-0.40, 0.07, 0.20), (0.13, 0.09, 0.13)), ((-0.39, 0.66, 0.03), (0.08, 0.13, 0.08)))
    for x, y, z in ((-0.40, 0.50, 0.24), (-0.36, 0.30, 0.325), (-0.47, 0.62, 0.06)):
        turned_a((x, y, z), [(0, 0.05), (0.03, 0.045), (0.055, 0)], 5, lambda q, n, c: lin("#ff6f9c"), rot=(0.8, 0, 0.3 if x < -0.42 else 0))


def farm_a():
    """Vườn rau: luống đất mập, bắp cải và bí ngô to, bù nhìn rơm trông vườn"""
    D0, D1, D2 = lin("#5c3426"), lin("#96603a"), lin("#cf9658")
    for k in range(3):
        x = -0.5 + k * 0.5
        p = loft(R, [(x, 0.015, z) for z in (-0.78, -0.70, 0.0, 0.70, 0.78)], [(0.12, 0.05), (0.205, 0.115), (0.195, 0.12), (0.205, 0.115), (0.12, 0.05)], 8, D1, smooth=70)
        soften(p, lambda q, n, c: tri_a(D0, D1, D2, q.y / 0.13 * 0.7 + 0.2 * n.y + 0.08 * math.sin(q.z * 9)), 0)
    C0, C1, C2 = lin("#1f7a4a"), lin("#6fc84a"), lin("#eafba0")
    P0, P1, P2 = lin("#b23a12"), lin("#ff8a1e"), lin("#ffd05a")
    for k in (0, 2):
        for j in range(4):
            x, z = -0.5 + k * 0.5, -0.56 + j * 0.37
            s = 1.0 + 0.12 * ((j * 3 + k) % 3 - 1)
            # bẹ lá ngoài xoè lượn sóng, lõi tròn sáng
            turned_a((x, 0.09, z), [(0, 0.05 * s), (0.055, 0.165 * s), (0.135, 0.195 * s), (0.07, 0.10 * s)], 10, lambda q, n, c: tri_a(C0, C1, C2, (q.y - 0.09) / 0.17), 60, swell=lambda a, y, j=j: 1 + 0.17 * math.sin(a * 5 + j) * (1 if y > 0.1 else 0.3))
            turned_a((x, 0.13, z), [(0.0, 0.105 * s), (0.07, 0.115 * s), (0.135, 0.07 * s), (0.155, 0)], 7, lambda q, n, c: tri_a(C1 * 0.8, C2 * 0.9, C2, (q.y - 0.13) / 0.15))
    for j in range(4):
        x, z = 0.0, -0.56 + j * 0.37
        s = (1.0, 1.18, 0.9, 1.1)[j]
        turned_a((x, 0.08, z), [(0, 0.06 * s), (0.05 * s, 0.155 * s), (0.12 * s, 0.165 * s), (0.185 * s, 0.10 * s), (0.17 * s, 0)], 12, lambda q, n, c, s=s: tri_a(P0, P1, P2, (q.y - 0.08) / (0.19 * s) * 0.8 + 0.2 * n.dot(SUN_A)), 60, swell=lambda a, y: 1 + 0.045 * math.cos(a * 6))
        p = loft(R, [(x, 0.08 + 0.16 * s, z), (x + 0.035, 0.08 + 0.26 * s, z + 0.01)], [0.030, 0.020], 5, lin("#4f8a34"), smooth=60)
        soften(p, lambda q, n, c: mix(lin("#2f6b34"), lin("#a6d860"), (q.y - 0.25) * 8), 0)
    # hàng rào cọc đầu nhọn
    for s in (1, -1):
        for j in range(5):
            h = 0.36 + 0.04 * (j % 2)
            turned_a((s * 0.86, 0, -0.78 + j * 0.39), [(0, 0.048), (h - 0.07, 0.044), (h, 0)], 5, lambda q, n, c, h=h: mix(WOOD * 0.7, lin("#e0a864"), q.y / h), 30)
        for y in (0.13, 0.25):
            brick_a((s * 0.86, y, 0), (0.035, 0.05, 1.66), WOOD, WOOD_HI, bevel=0)
    # bù nhìn: nón rơm, khăn đỏ, áo xanh
    n0 = len(parts)
    brick_a((0, 0.26, 0), (0.045, 0.52, 0.045), WOOD, WOOD_HI, bevel=0)
    turned_a((0, 0.30, 0), [(0, 0.13), (0.10, 0.11), (0.20, 0.075), (0.23, 0)], 8, lambda q, n, c: mix(lin("#1d5fa8"), lin("#6cc0f4"), (q.y - 0.28) * 4.5))
    for s in (1, -1):
        soften(loft(R, [(s * 0.04, 0.46, 0), (s * 0.17, 0.46, 0.0), (s * 0.23, 0.45, 0)], [0.052, 0.058, 0.065], 5, GOLD, smooth=60), lambda q, n, c: mix(lin("#2f7fd0"), lin("#8ad4ff"), 0.5 + 0.5 * n.y), 0)
        for d in (0.05, -0.02, -0.08):
            tuft(R, (s * 0.21, 0.45, 0), (s * 0.31, 0.45 + d, 0.02), 0.022, 0.018, STRAW * 0.8, lin("#ffe48a"))
    turned_a((0, 0.505, 0), [(-0.02, 0.05), (0.0, 0.095), (0.03, 0.09), (0.05, 0.05)], 7, lambda q, n, c: mix(lin("#b3202c"), lin("#ff5a48"), 0.5 + 0.5 * n.y))
    turned_a((0, 0.62, 0), [(-0.10, 0), (-0.06, 0.085), (0.02, 0.112), (0.09, 0.08), (0.11, 0)], 9, lambda q, n, c: mix(lin("#d9a86a"), lin("#fff0c8"), (q.y - 0.54) * 5))
    for s in (1, -1):
        slab_a(ellipse(0.017, 0.024, 6), (s * 0.042, 0.63, 0.085), 0.025, lin("#2a1a18"), lin("#2a1a18"))
    slab_a([(-0.045, 0.0), (0, -0.018), (0.045, 0.0), (0, -0.032)], (0, 0.585, 0.085), 0.022, lin("#7a2a20"), lin("#7a2a20"))
    turned_a((0, 0.685, -0.01), [(-0.012, 0.0), (-0.005, 0.215), (0.022, 0.205), (0.045, 0.10), (0.15, 0.05), (0.185, 0)], 10, lambda q, n, c: mix(lin("#b8742a"), lin("#ffe27a"), (q.y - 0.67) * 5.5 + 0.2) if n.y > -0.3 else lin("#8a5422"), 50, swell=lambda a, y: 1 + 0.07 * math.sin(a * 5), rot=(-0.12, 0, 0.10))
    shift_a(n0, (0, 0.12, 0), (0.25, 0, -0.42), 1.02)


# ── Đèo Sương ──


def shroom_glow_a(C0, C1, C2, gill, spot, style):
    """Cụm nấm khổng lồ. dome: mũ tròn bóng; bell: mũ chuông nhọn, vành hất"""
    S0, S1, S2 = lin("#6a5c9c"), lin("#cfc4ee"), lin("#fff6ff")
    lift = 0.0 if style == "dome" else -0.14
    specs = ((0, 0, 1.40 + lift, 0.66, 0.08, 18), (0.62, 0.28, 0.80 + lift * 0.6, 0.41, 0.22, 14), (-0.50, 0.36, 0.55 + lift * 0.4, 0.31, -0.2, 12))
    for i, (x, z, h, r, lean, seg) in enumerate(specs):
        top = Vector((x + lean, h, z))
        tilt = (0.16, 0, -lean * 0.8)
        p = loft(R, [(x, -0.02, z), (x + lean * 0.1, h * 0.14, z), (x + lean * 0.45, h * 0.55, z), top + Vector((0, 0.05 * r, 0))], [r * 0.42, r * 0.28, r * 0.19, r * 0.26], 9, S1, smooth=80, up=(0, 0, 1), glow=0.12)
        soften(p, lambda q, n, c: mix(tri_a(S0, S1, S2, q.y / h * 0.8 + 0.22 * n.dot(SUN_A)), gill, (q.y / h - 0.70) * 1.5), 0)
        # vòng váy quanh cổ nấm
        if i == 0:
            turned_a((x + lean * 0.72, h * 0.70, z), [(0.05, r * 0.20), (0.0, r * 0.33), (-0.07, r * 0.40)], 10, lambda q, n, c: mix(S1, S2, (q.y - h * 0.64) * 8), swell=lambda a, y: 1 + 0.10 * math.sin(a * 5))
        if style == "dome":
            under, over = [(0.06, 0.24), (-0.02, 0.62), (-0.10, 0.92)], [(-0.10, 0.92), (-0.09, 1.0), (0.04, 1.02), (0.24, 0.93), (0.42, 0.70), (0.54, 0.38), (0.58, 0)]
        else:
            under, over = [(0.10, 0.24), (0.0, 0.60), (-0.16, 0.95)], [(-0.16, 0.95), (-0.13, 1.04), (0.02, 0.90), (0.22, 0.70), (0.50, 0.50), (0.78, 0.26), (0.90, 0)]
        ymax = over[-1][0] * r
        turned_a(top, [(y * r, k * r) for y, k in under], seg, lambda q, n, c: mix(np.minimum(gill * 1.1, 1), gill * 0.55, math.hypot(q.x - top.x, q.z - top.z) / r * 1.3 - 0.35), 80, glow=0.85, rot=tilt)
        m = Euler(tilt, "XYZ").to_matrix()

        def skin(q, n, c, top=top, r=r, m=m, ymax=ymax):
            y = (m.transposed() @ (q - top)).y / ymax
            col = tri_a(C0, C1, C2, 0.10 + 0.62 * y + 0.22 * n.dot(SUN_A))
            return col

        # vành mũ hắt sáng từ phiến nấm bên dưới
        wave = (lambda a, y: 1) if style == "dome" else (lambda a, y, r=r: 1 + 0.06 * math.sin(a * 4) * (1 if y < 0.0 else 0))
        turned_a(top, [(y * r, k * r) for y, k in over[:2]], seg, lambda q, n, c: gill, 80, glow=0.8, rot=tilt, swell=wave)
        turned_a(top, [(y * r, k * r) for y, k in over[1:]], seg, skin, 80, rot=tilt, swell=wave)

        def on(t):
            # điểm trên mặt mũ theo bán kính tương đối, kèm pháp tuyến
            for (y0, k0), (y1, k1) in zip(over[2:], over[3:]):
                if k1 <= t <= k0:
                    w = (k0 - t) / (k0 - k1)
                    return y0 + (y1 - y0) * w, (y1 - y0), (k0 - k1)
            return over[2][0], 1, 0.2

        rng = random.Random(7 + i)
        spots = ((0.35, 0.62, 0.20), (-0.62, 0.74, 0.16), (1.35, 0.72, 0.17), (-0.15, 0.20, 0.17), (2.5, 0.60, 0.16), (-1.7, 0.60, 0.17), (-2.6, 0.75, 0.13)) if i == 0 else ((0.3, 0.60, 0.19), (-0.8, 0.66, 0.16), (1.5, 0.62, 0.17), (-2.3, 0.55, 0.19))
        for a, t, s in spots:
            a += rng.uniform(-0.15, 0.15)
            t, s = (t, s) if style == "dome" else (t * 0.92, s * 0.8)
            y, dy, dk = on(t)
            n = Vector((math.sin(a) * dy, dk, math.cos(a) * dy)).normalized()
            u = Vector((math.cos(a), 0, -math.sin(a)))
            w = n.cross(u)
            o = Vector((math.sin(a) * t, y, math.cos(a) * t))
            ring = [o + (u * math.cos(b) + w * math.sin(b)) * s + n * 0.005 - n * s * s * 0.45 for b in np.arange(8) / 8 * TAU]
            v = [top + m @ (q * r) for q in ring] + [top + m @ ((o + n * s * 0.30) * r)]
            f = [[k, (k + 1) % 8, 8] for k in range(8)]
            if (v[1] - v[0]).cross(v[8] - v[0]).dot(m @ n) < 0:
                f = [q[::-1] for q in f]
            p = add(R, "stone", v, f, [spot] * 8)
            p.update(glow=0.75, vc=[spot * 0.82] * 8 + [np.minimum(spot * 1.15, 1)], vn=[m @ n] * 9)
    tuft_a((0.22, 0.0, 0.42), 4, 0.22, 0.10, lin("#2b6f78"), lin("#9ff5dc"), 0.035, 2)
    tuft_a((-0.28, 0.0, -0.14), 4, 0.26, 0.11, lin("#2b6f78"), lin("#9ff5dc"), 0.035, 4)


MIST0, MIST1, MIST2, MISTE = lin("#4c5578"), lin("#8b98b8"), lin("#c8d4ea"), lin("#eaf4ff")
GREEN0, GREEN1, GREEN2 = lin("#1f6b58"), lin("#58b36a"), lin("#cdf08a")
CYAN, CYAN_HOT = lin("#22dcd4"), lin("#e6fffb")


def ruin_a():
    """Cổng đền đổ: hai cột mập đỡ vòm gãy, chữ cổ phát sáng, rêu rủ"""
    brick_a((0, 0.06, 0), (2.1, 0.17, 1.0), MIST0, MIST1, MIST2, 0.04)
    brick_a((0.0, 0.20, 0), (1.84, 0.14, 0.78), MIST0, MIST2, MISTE, 0.035)

    def pillar(x, drums, lean=0.0):
        y = 0.27
        brick_a((x, y + 0.06, 0), (0.50, 0.13, 0.50), MIST0, MIST1, MIST2, 0.03)
        y += 0.12
        for i, h in enumerate(drums):
            r = 0.20 - 0.008 * i
            turned_a((x + lean * i, y, 0), [(0, r * 0.90), (0.035, r * 1.04), (h - 0.04, r), (h, r * 0.88)], 9, lambda q, n, c, y=y, h=h: mix(tri_a(MIST0, MIST1, MIST2, q.y / 2.0 * 0.75 + 0.15 + 0.22 * n.dot(SUN_A)), MISTE, 0.45 if abs(q.y - y - h / 2) < h / 2 - 0.02 and q.y > y + h / 2 else 0) * (0.62 if q.y < y + 0.01 or q.y > y + h - 0.01 else 1), 50, swell=lambda a, y: 1 + 0.04 * math.cos(a * 3))
            y += h
        return y

    yl = pillar(-0.66, (0.40, 0.38, 0.36), 0.006)
    yr = pillar(0.32, (0.40, 0.38, 0.36), -0.006)
    ys = pillar(0.82, (0.30,), 0.0)
    stone_a((0.82, ys + 0.02, 0), (0.22, 0.15, 0.21), 10, 4, MIST1, MIST2, MISTE, 0.025)
    for x, y in ((-0.65, yl), (0.31, yr)):
        brick_a((x, y + 0.06, 0), (0.50, 0.14, 0.50), MIST1, MIST2, MISTE, 0.03)
    # vòm: các viên nêm, viên khoá mang chữ phát sáng; đầu phải gãy dở
    cx, cy, rr = -0.17, yl + 0.12, 0.47
    for i, a in enumerate(np.linspace(-1.32, 1.32, 6)):
        k = 1.0 if i != 2 else 1.1
        brick_a((cx + math.sin(a) * rr, cy + math.cos(a) * rr * 0.86, 0.02 * (i % 2)), (0.285, 0.27 * k, 0.40), MIST0, MIST2, MISTE, 0.032, rot=(0, 0, -a), taper=1.12, y=(1.5, 2.3))
    brick_a((-0.74, cy + 0.12, -0.01), (0.30, 0.24, 0.40), MIST1, MIST2, MISTE, 0.03)
    brick_a((-0.60, cy + 0.36, 0.0), (0.40, 0.20, 0.36), MIST0, MIST1, MIST2, 0.03, rot=(0, 0, 0.10))
    # trục đổ, đá vụn
    p = loft(R, [(0.52, 0.17, 0.74), (0.56, 0.17, 0.73), (1.08, 0.17, 0.60), (1.12, 0.17, 0.59)], [0.15, 0.18, 0.18, 0.15], 9, MIST1, smooth=50)
    soften(p, lambda q, n, c: tri_a(MIST0, MIST1, MISTE, 0.45 + 0.5 * n.dot(SUN_A)), 0)
    stone_a((-0.52, 0.10, 0.68), (0.22, 0.17, 0.19), 8, 5, MIST0, MIST2, MISTE, 0.028, flat=0)
    moss_a(230, GREEN0, GREEN1, GREEN2, ((-0.58, cy + 0.46, 0.0), (0.27, 0.08, 0.21)), ((-0.12, cy + 0.53, 0.02), (0.24, 0.08, 0.22)), ((0.82, ys + 0.14, 0.02), (0.18, 0.08, 0.17)), ((0.62, 0.28, 0.28), (0.26, 0.07, 0.15)), ((-0.95, 0.15, 0.34), (0.20, 0.08, 0.18)),
           drip=(((-0.50, cy + 0.44, 0.17), (-0.48, cy + 0.12, 0.23), 0.075), ((-0.16, cy + 0.50, 0.18), (-0.18, cy + 0.28, 0.24), 0.07), ((-0.72, cy + 0.44, 0.16), (-0.74, cy + 0.22, 0.23), 0.06), ((0.80, ys + 0.12, 0.13), (0.78, ys - 0.08, 0.20), 0.06)))
    for x in (-0.65, 0.31):
        slab_a([(0, -0.17), (0.07, 0), (0, 0.17), (-0.07, 0)], (x, 0.97, 0.185), 0.03, CYAN, CYAN_HOT, 1.0)
    # viên ngọc lơ lửng giữa vòm
    crystal_a((cx, 1.30, 0.02), 0.11, 0.21, lin("#12b4c0"), CYAN, CYAN_HOT, 0.9, (0, 0))


def statue_a():
    """Cú đá canh đèo, nửa chìm trong gò cỏ: mắt tròn to phát sáng, mày trắng, cánh là hai phiến đá, đầu phủ rêu"""
    turned_a((0, 0, 0), [(-0.02, 1.02), (0.10, 0.93), (0.20, 0.70), (0.22, 0.4)], 16, lambda q, n, k: tri_a(GREEN0 * 0.8, GREEN1 * 0.85, GREEN2 * 0.8, q.y * 2.6 + 0.12 * math.sin(q.x * 6 + q.z * 5)), swell=lambda a, y: 1 + 0.05 * math.sin(a * 3 + 1))
    stone_a((0.80, 0.11, 0.40), (0.22, 0.21, 0.19), 13, 2, MIST0, MIST1, MIST2, 0.028, flat=0)
    stone_a((-0.82, 0.09, 0.34), (0.17, 0.17, 0.16), 12, 5, MIST0, MIST1, MIST2, 0.026, flat=0)
    c = Clay()
    c.ball((0, 0.70, -0.06), (0.74, 0.86, 0.60), MIST1, R, 0.05)
    c.ball((0, 1.46, -0.02), (0.76, 0.54, 0.56), MIST1, R, 0.12)
    for s in (1, -1):
        c.limb([(s * 0.44, 1.78, -0.04), (s * 0.66, 2.04, -0.05), (s * 0.80, 2.30, -0.08)], [0.24, 0.16, 0.02], MIST1, R, 0.06, c1=MISTE)
        c.limb([(s * 0.05, 1.55, 0.56), (s * 0.34, 1.80, 0.46), (s * 0.70, 1.98, 0.12)], [0.075, 0.115, 0.06], MISTE, R, 0.03, kc=0.02)
        # cánh khép hai bên
        c.limb([(s * 0.76, 1.10, -0.06), (s * 0.84, 0.72, 0.04), (s * 0.66, 0.24, 0.22)], [0.24, 0.25, 0.10], MIST2, R, 0.03, ((1, 0, 0.25 * s), 0.55), 0.03)
        # hốc mắt
        c.ball((s * 0.31, 1.45, 0.62), (0.29, 0.27, 0.15), MIST2, R, 0.03, (0, s * 0.35, 0), 0.02, cut=True)
    ground_a(c, 0.08)
    sole_a(c.mesh(1060, 0.030, wash(0.1, 1.9, 0.62, 1.08, 0.12), edge=0.28, cavity=0.55, pad=0.1, mirrored=True), 0.12)
    for s in (1, -1):
        eye_a(c, (s * 0.30, 1.45, 0.3), (s * 0.30, 0.10, 1), (0.200, 0.190), CYAN * 0.9, CYAN_HOT, lin("#141c38"), s, 0.0, 1.2, 1.0, pupil=(0.38, 0.46))
    # mỏ khoằm màu hổ phách, điểm ấm giữa vùng sương lạnh
    horn_a([(0, 1.46, 0.48), (0, 1.36, 0.64), (0, 1.16, 0.62)], [0.09, 0.105, 0.006], 6, lin("#ffd27a"), lin("#e07a1e"))
    # lông ngực xếp vảy, dấu khắc phát sáng
    for y, xs, r in ((0.94, (-0.19, 0.19), 0.15), (0.76, (-0.34, 0.0, 0.34), 0.15), (0.57, (-0.19, 0.19), 0.15)):
        for x in xs:
            c.patch(R, (x, y, 0.2), [(-r, 0.05), (-r * 0.75, -0.07), (0, -0.135), (r * 0.75, -0.07), (r, 0.05)], (x * 0.8, 0.0, 1), MIST0 * 1.15, 0.010, c1=MIST2)
    c.patch(R, (0, 0.93, 0.2), [(0, -0.12), (0.075, 0), (0, 0.12), (-0.075, 0)], (0, 0.05, 1), CYAN, 0.030, 1.0, c1=CYAN_HOT)
    moss_a(300, GREEN0, GREEN1, GREEN2, ((0, 1.97, -0.12), (0.44, 0.12, 0.40)), ((0.20, 1.94, 0.12), (0.20, 0.09, 0.18)), ((-0.16, 1.95, 0.14), (0.20, 0.09, 0.16)), ((-0.70, 1.22, -0.02), (0.20, 0.10, 0.24)), k=0.05, voxel=0.033,
           drip=(((-0.12, 1.94, 0.24), (-0.14, 1.76, 0.43), 0.075), ((0.14, 1.94, 0.24), (0.15, 1.82, 0.40), 0.065), ((-0.80, 1.20, 0.10), (-0.88, 0.94, 0.16), 0.08)))
    soften(loft(R, [(0.05, 2.04, -0.05), (0.06, 2.14, -0.05), (0.03, 2.20, -0.05)], [0.028, 0.022, 0.015], 4, GREEN1, smooth=80, up=(0, 0, 1)))
    for s in (1, -1):
        leaf_a((0.03, 2.18, -0.05), (s * 0.9, 0.45, 0.35), 0.24, 0.085, GREEN1, lin("#f0ffb0"))


def leaf_a(base, d, L, w, c0, c1, droop=0.25):
    """Lá bầu cong rủ, khối kín mỏng 8 tam giác"""
    base, d = Vector(base), Vector(d).normalized()
    s = d.cross(Vector((0, 1, 0))).normalized()
    n = s.cross(d).normalized()
    at = lambda k: base + d * L * k - Vector((0, L * droop * k * k, 0))
    v = [at(0), at(0.45) + s * w, at(0.45) + n * w * 0.28, at(0.45) - s * w, at(1), at(0.45) - n * w * 0.28]
    p = closed(add(R, "stone", v, [[0, 1, 2], [0, 2, 3], [2, 1, 4], [3, 2, 4], [1, 0, 5], [0, 3, 5], [1, 5, 4], [5, 3, 4]], [c0] * 8))
    p["smooth"] = 50
    return soften(p, lambda q, m, k: mix(c0, c1, (q - base).length / L) * (1 if m.y > 0 else 0.7), 0)


def lantern_a():
    """Đèn đá: chân cong, lồng kính tròn sáng, mái nón hất góc"""
    turned_a((0, 0, 0), [(0, 0.27), (0.09, 0.26), (0.12, 0.21), (0.12, 0.10)], 8, lambda q, n, c: mix(MIST0, MIST2, q.y * 4 + 0.35 * n.y), 30)
    turned_a((0, 0.12, 0), [(0, 0.17), (0.07, 0.11), (0.28, 0.085), (0.46, 0.10), (0.54, 0.20), (0.60, 0.215), (0.62, 0.15)], 8, rise_a(MIST0, MIST1, MISTE, 0.05, 0.80), 45)
    turned_a((0, 0.90, 0), [(-0.16, 0.12), (-0.09, 0.175), (0.06, 0.185), (0.16, 0.12)], 8, lambda q, n, c: mix(lin("#3fe8dc"), lin("#f2fff4"), 0.5 + (q.y - 0.9) * -2.5), 80, glow=1.0)
    for k in range(4):
        a = (k + 0.5) / 4 * TAU
        brick_a((math.sin(a) * 0.185, 0.90, math.cos(a) * 0.185), (0.045, 0.34, 0.045), MIST0, MIST2, bevel=0, rot=(0, a, 0))
    # mái vuông: bốn góc kéo dài và hất lên
    corner = lambda a, y: 1 + 0.36 * max(0, math.cos(a * 4 + math.pi)) * (1 if y < 0.09 else 0)
    p = turned_a((0, 1.06, 0), [(0.01, 0), (0.015, 0.235), (0.06, 0.25), (0.15, 0.17), (0.27, 0.085), (0.29, 0.0)], 8, rise_a(MIST0, MIST1, MISTE, 1.02, 1.36, 0.45), 40, swell=corner)
    for i, q in enumerate(p["v"]):
        if 0.22 < math.hypot(q.x, q.z) and (i - 1) % 2 == 1:
            q.y += 0.035
    turned_a((0, 1.32, 0), [(0, 0.05), (0.05, 0.075), (0.16, 0)], 6, lambda q, n, c: mix(CYAN, CYAN_HOT, (q.y - 1.32) * 7), glow=0.8)
    moss_a(84, GREEN0, GREEN1, GREEN2, ((0.10, 1.20, 0.08), (0.14, 0.055, 0.13)), ((0.17, 1.14, 0.16), (0.09, 0.05, 0.08)))


def gnarl_a():
    """Cổ thụ vặn mình, tán xanh ngọc thành tầng, dây lá rủ đầu sáng"""
    B0, B1, B2 = lin("#3c2f62"), lin("#7d69ac"), lin("#cdb8ee")
    L0, L1, L2 = lin("#155a7c"), lin("#22b09a"), lin("#eeffac")
    c = Clay()
    c.limb([(0, -0.04, 0), (0.12, 0.35, 0.04), (-0.12, 0.82, 0.02), (0.14, 1.25, -0.05), (0.02, 1.75, -0.05)], [0.24, 0.165, 0.145, 0.125, 0.09], B1, R, 0.05)
    c.limb([(0.16, 0.0, 0.16), (-0.04, 0.40, 0.15), (0.06, 0.85, -0.08), (0.02, 1.20, 0.06)], [0.11, 0.085, 0.075, 0.05], B2, R, 0.03)
    for k in range(4):
        a = k / 4 * TAU + 0.5
        d = Vector((math.sin(a), 0, math.cos(a)))
        c.limb([d * 0.10 + Vector((0, 0.22, 0)), d * 0.34 + Vector((0, 0.06, 0)), d * 0.52 + Vector((0, -0.01, 0))], [0.09, 0.07, 0.035], B1, R, 0.06)
    for x, y, z in ((0.58, 1.62, 0.08), (-0.56, 1.62, -0.04)):
        c.limb([(0.06, 1.12, 0), (x * 0.6, y - 0.26, z), (x, y, z)], [0.09, 0.065, 0.05], B1, R, 0.05)
    ground_a(c)
    sole_a(c.mesh(330, 0.030, clay_rise_a(B0, B1, B2, -0.3, 1.5, 0.45)))
    t = Clay()
    puffs = ((0.0, 2.02, -0.08, 0.50), (0.58, 1.72, 0.08, 0.38), (-0.58, 1.74, -0.04, 0.40), (0.06, 1.72, 0.44, 0.32), (0.05, 1.74, -0.46, 0.30))
    for x, y, z, r in puffs:
        t.ball((x, y, z), (r, r * 0.60, r), L1, R, 0.05)

    def leaf(V, N, col):
        P, r = np.array([p[:3] for p in puffs]), np.array([p[3] for p in puffs])
        i = np.argmin(np.linalg.norm((V[:, None] - P[None]) * np.array([1, 1.6, 1]), axis=2) / r, axis=1)
        k = np.clip(0.30 + 0.62 * (V[:, 1] - P[i, 1]) / r[i] + 0.20 * (V[:, 1] - 1.8) + 0.26 * (N @ np.array(SUN_A)), 0, 1)[:, None]
        return np.where(k < 0.5, L0 + (L1 - L0) * k * 2, L1 + (L2 - L1) * (k * 2 - 1)) * np.clip(col[:, 1:2] / L1[1], 0.5, 1.1)

    t.mesh(520, 0.035, leaf, cavity=0.8)
    for i, (x, y, z, r) in enumerate(puffs[1:]):
        for k in range(5 if i < 2 else 4):
            a = math.atan2(x, z) + (k - 2) * 0.62
            p0 = Vector((x + math.sin(a) * r * 0.78, y - 0.10, z + math.cos(a) * r * 0.78))
            L = 0.34 + 0.12 * ((k * 2 + i) % 3)
            p = loft(R, [p0, p0 + Vector((math.sin(a) * 0.05, -L * 0.6, math.cos(a) * 0.05)), p0 + Vector((math.sin(a) * 0.03, -L, math.cos(a) * 0.03))], [(0.045, 0.02), (0.06, 0.025), (0.004, 0.004)], 4, L1, smooth=80, up=(math.sin(a), 0, math.cos(a)), glow=0.25)
            soften(p, lambda q, n, c, p0=p0, L=L: tri_a(L0, L1, lin("#f0ffd0"), 0.25 + (p0.y - q.y) / L * 0.8), 0)


def crystal_a(c, r, h, lo, mid, hi, glow, tilt, sides=6, low=0.75):
    """Pha lê lục lăng: mỗi mặt phẳng một sắc, gốc đậm, vai sáng, mũi gần trắng"""
    up = Vector((tilt[0], 1, tilt[1])).normalized()
    c = Vector(c)
    p = loft(R, [c - up * h, c - up * h * 0.5, c + up * h * 0.42, c + up * h], [0.008, r * 0.82, r, 0.008], sides, lo, smooth=0, glow=glow, up=(0, 0, 1))
    p["tone"] = lambda q, n, k: np.clip(tri_a(lo, mid, hi, ((q - c).dot(up) / h * 0.5 + 0.5) * 0.72 + 0.34 * n.dot(SUN_A)) * (1.0 + 0.10 * math.sin(math.atan2(n.x, n.z) * 3 + 1)), 0, 1)
    return p


def shard_a(lo, mid, hi, r0, r1, re, spikes, seed):
    """Cụm pha lê: một trụ lớn giữa, các nhánh xoè; mỗi màu một dáng"""
    stone_a((0, 0.04, 0), (0.35, 0.17, 0.31), 13, seed, r0, r1, re, 0.03, flat=0)
    for x, z, h, r, t in spikes:
        u = Vector((t[0], 1, t[1])).normalized()
        crystal_a(Vector((x, 0.0, z)) + u * h * 0.80, r, h, lo, mid, hi, 0.6, t)


# ── Cổng quái ──


def gate_boar_a():
    """Cổng Đồng Cỏ: thân cây gai tím vặn thành đầu heo rừng, nanh pha lê, bờm gai"""
    B0, B1 = lin("#3a2a5e"), lin("#7c5a9c")
    M, M_HOT = lin("#e24dff"), lin("#fff0ff")
    INK = lin("#1c1030")
    V1, V2 = lin("#4f9a3a"), lin("#e0f57a")
    c = Clay()
    for s in (1, -1):
        c.limb([(s * 1.16, -0.05, 0.02), (s * 1.06, 0.45, 0), (s * 1.07, 1.0, 0), (s * 0.98, 1.5, 0), (s * 0.74, 1.98, 0)], [0.36, 0.28, 0.26, 0.28, 0.34], B1, R, 0.06)
        # rễ bám đất
        c.limb([(s * 1.22, 0.22, 0.1), (s * 1.48, 0.06, 0.20), (s * 1.68, -0.02, 0.22)], [0.15, 0.10, 0.04], B1, R, 0.06)
        c.limb([(s * 1.12, 0.2, -0.1), (s * 1.18, 0.05, -0.36), (s * 1.28, -0.02, -0.5)], [0.15, 0.10, 0.05], B1, R, 0.06)
        # tai, má, mày
        c.limb([(s * 0.66, 2.44, -0.08), (s * 0.98, 2.60, -0.06), (s * 1.28, 2.52, 0.02)], [0.17, 0.17, 0.03], B1, R, 0.05, ((0.2 * s, 0.35, 1), 0.5))
        c.ball((s * 0.50, 1.98, 0.22), (0.30, 0.27, 0.24), B1, R, 0.08)
        c.limb([(s * 0.12, 2.22, 0.45), (s * 0.40, 2.40, 0.40), (s * 0.72, 2.56, 0.18)], [0.085, 0.105, 0.05], B0, R, 0.03, kc=0.02)
    c.ball((0, 2.20, 0.02), (0.80, 0.46, 0.42), B1, R, 0.10)
    c.limb([(0, 2.10, 0.30), (0, 2.00, 0.60)], [0.30, 0.255], lin("#8a63a0"), R, 0.08, kc=0.06)

    def shade(V, N, col):
        k = np.clip(V[:, 1] / 2.6, 0, 1)[:, None]
        sun = (N @ np.array(SUN_A))[:, None]
        cool, warm = np.array([0.80, 0.88, 1.15]), np.array([1.12, 1.02, 0.96])
        return col * (0.62 + 0.46 * k + 0.22 * sun) * (cool + (warm - cool) * np.clip(0.6 * k + 0.4 * sun, 0, 1))

    ground_a(c)
    sole_a(c.mesh(1800, 0.036, shade, edge=0.35, cavity=0.45, pad=0.22, mirrored=True))
    for s in (1, -1):
        eye_a(c, (s * 0.385, 2.20, 0.1), (s * 0.30, 0.22, 1), (0.165, 0.150), M, M_HOT, INK, s, 0.50, 0.30)
        # ruột tai hồng
        c.patch(R, (s * 0.96, 2.565, 0), [(-s * 0.17, -0.055), (-s * 0.12, 0.07), (s * 0.05, 0.06), (s * 0.22, -0.02), (s * 0.06, -0.075)], (0.2 * s, 0.35, 1), lin("#e07ab0"), 0.014, c1=lin("#ff9fc8"))
        # nanh pha lê lớn vểnh lên, răng nhỏ chĩa xuống lỗ cổng
        horn_a(*curve_a([(s * 0.34, 1.84, 0.34), (s * 0.60, 1.66, 0.52), (s * 0.88, 1.80, 0.58), (s * 0.98, 2.12, 0.54), (s * 0.86, 2.46, 0.50)], [0.12, 0.145, 0.12, 0.085, 0.006], 8), 7, lin("#7a2fe0"), lin("#ffe2ff"), glow=0.25)
        for x, L in ((0.12, 0.20), (0.30, 0.17), (0.54, 0.16)):
            horn_a([(s * x, 1.78, 0.26), (s * x, 1.78 - L, 0.29)], [0.062, 0.004], 5, lin("#e8d8c0"), lin("#fffaf0"))
    # mũi: đĩa hồng, hai lỗ
    c.patch(R, (0, 2.00, 0.4), ellipse(0.225, 0.165, 12), (0, 0.10, 1), lin("#d9629c"), 0.030, dome=0.035, c1=lin("#ffb0cf"))
    for s in (1, -1):
        c.patch(R, (s * 0.088, 1.995, 0.4), ellipse(0.036, 0.062, 7, rot=s * 0.2), (0, 0.10, 1), INK, 0.064)
    # bờm gai: giữa cao, hai bên thấp dần
    for x, y, z, L, a in ((0, 2.60, 0.02, 0.58, 0.0), (0.22, 2.60, -0.02, 0.47, 0.30), (-0.22, 2.60, -0.02, 0.47, -0.30), (0.44, 2.54, -0.06, 0.40, 0.55), (-0.44, 2.54, -0.06, 0.40, -0.55), (0.10, 2.52, 0.26, 0.28, 0.12), (-0.12, 2.52, 0.26, 0.26, -0.14)):
        d = Vector((math.sin(a), math.cos(a), 0))
        o = Vector((x, y, z))
        horn_a([o - d * 0.08, o + d * L * 0.45 + Vector((0, 0, 0.03)), o + d * L + Vector((0, 0, -0.05))], [0.11, 0.095, 0.004], 5, lin("#5a2fa8"), lin("#e6a8ff"), 0.8)
    for s in (1, -1):
        # gai thân
        for y, L in ((0.55, 0.30), (1.0, 0.36), (1.42, 0.30)):
            o = Vector((s * 1.26, y, 0.0))
            horn_a([o, o + Vector((s * L * 0.55, L * 0.25, 0.02)), o + Vector((s * L, L * 0.75, 0.02))], [0.085, 0.06, 0.004], 5, B0, lin("#e6a8ff"))
        # hai dây leo quấn quanh thân
        for pts, rr in (([(1.50, 0.0, 0.16), (1.18, 0.34, 0.32), (0.80, 0.70, 0.18), (0.90, 1.0, -0.20)], [0.075, 0.085, 0.075, 0.05]), ([(1.36, 0.62, -0.14), (1.32, 0.94, 0.12), (1.06, 1.22, 0.29), (0.78, 1.50, 0.22)], [0.05, 0.075, 0.08, 0.05])):
            q, w = curve_a([(s * x, y, z) for x, y, z in pts], rr, 7)
            soften(loft(R, q, w, 5, V1, smooth=80), lambda v, n, k: mix(V1 * 0.45, mix(V1, V2, 0.45), 0.35 + 0.6 * n.dot(SUN_A) + v.y * 0.15), 0)
        for o, d, L in (((1.14, 0.40, 0.36), (0.5, 0.1, 0.9), 0.30), ((0.86, 0.68, 0.24), (-0.1, 0.1, 1.0), 0.26), ((1.28, 1.00, 0.22), (0.7, 0.2, 0.8), 0.30), ((1.00, 1.30, 0.34), (0.3, 0.2, 1.0), 0.30), ((1.42, 0.12, 0.26), (0.5, 0.1, 0.9), 0.28)):
            leaf_a((s * o[0], o[1], o[2]), (s * d[0], d[1], d[2]), L, L * 0.40, V1 * 0.8, V2, 0.9)
    # vòng lá quanh chân bờm
    for k in range(9):
        x = -0.60 + k * 0.15
        leaf_a((x, 2.60 - x * x * 0.22, 0.16 - abs(x) * 0.12), (x * 0.9, 0.30, 1.0 - abs(x)), 0.32, 0.125, V1 * 0.75, V2, 0.7)
    for x, z, h, t in ((1.46, 0.28, 0.30, (0.35, 0.15)), (-1.52, -0.06, 0.26, (-0.45, 0))):
        crystal_a((x, h * 0.75, z), h * 0.36, h, lin("#8a2ff0"), lin("#d66bff"), M_HOT, 0.7, t)


def gate_stag_a():
    """Cổng Đèo Sương: cột đá chồng phủ rêu, đầu hươu đá gạc lớn, mắt và đầu gạc phát sáng"""
    INK = lin("#141c34")
    for s in (1, -1):
        for k, (y, r, h, dx) in enumerate(((0.22, 0.40, 0.31, 0.06), (0.70, 0.33, 0.29, 0.0), (1.14, 0.35, 0.27, 0.05), (1.54, 0.33, 0.26, -0.02))):
            stone_a((s * (1.08 + dx), y, 0.02 * (k % 2)), (r, h, r * 0.98), 15, 31 + k * 7 + (s > 0) * 3, MIST0 * (0.8 + 0.1 * k), MIST2, MISTE, 0.04, flat=0 if k == 0 else None, y=(y - h * 1.2, y + h * 1.3))
        stone_a((s * 1.48, 0.12, 0.20), (0.22, 0.18, 0.2), 12, 70 + s, MIST0, MIST1, MIST2, 0.03, flat=0, y=(0, 0.6))
    c = Clay()
    c.limb([(-1.02, 1.80, 0), (-0.50, 2.06, 0.0), (0.50, 2.06, 0.0), (1.02, 1.80, 0)], [0.26, 0.27, 0.27, 0.26], MIST1, R, 0.05)
    c.ball((0, 2.26, 0.04), (0.60, 0.42, 0.40), MIST1, R, 0.10)
    c.limb([(0, 2.20, 0.28), (0, 1.98, 0.52), (0, 1.86, 0.60)], [0.30, 0.235, 0.20], MIST2, R, 0.08, kc=0.08)
    for s in (1, -1):
        c.limb([(s * 0.50, 2.36, 0.0), (s * 0.80, 2.42, 0.04), (s * 1.04, 2.30, 0.10)], [0.13, 0.15, 0.03], MIST1, R, 0.04, ((0, 0.5, 1), 0.5))
        c.ball((s * 0.36, 2.02, 0.26), (0.21, 0.19, 0.19), MIST1, R, 0.07)
        c.limb([(s * 0.07, 2.26, 0.50), (s * 0.30, 2.40, 0.44), (s * 0.54, 2.50, 0.22)], [0.075, 0.095, 0.045], MISTE, R, 0.03, kc=0.02)

    def shade(V, N, col):
        k = np.clip((V[:, 1] - 1.55) / 1.1, 0, 1)[:, None]
        sun = (N @ np.array(SUN_A))[:, None]
        cool, warm = np.array([0.82, 0.90, 1.12]), np.array([1.08, 1.03, 0.98])
        return col * (0.66 + 0.34 * k + 0.22 * sun) * (cool + (warm - cool) * np.clip(0.6 * k + 0.4 * sun, 0, 1))

    c.mesh(960, 0.034, shade, edge=0.30, cavity=0.60, pad=0.2, mirrored=True)
    for s in (1, -1):
        eye_a(c, (s * 0.315, 2.215, 0.1), (s * 0.38, 0.20, 1), (0.145, 0.130), CYAN, CYAN_HOT, INK, s, 0.50, 0.30)
        # gạc: thân cong ra ngoài rồi lên, ba nhánh; ngọn phát sáng
        g0, g1 = lin("#8f7f78"), lin("#fff4d8")
        horn_a(*curve_a([(s * 0.28, 2.50, -0.02), (s * 0.66, 2.66, -0.06), (s * 1.12, 2.66, -0.02), (s * 1.48, 2.84, 0.04), (s * 1.58, 3.26, 0.06)], [0.125, 0.11, 0.095, 0.075, 0.006], 7), 6, g0, g1)
        for o, b, t, r in (((0.62, 2.66, -0.06), (0.58, 2.94, 0.0), (0.74, 3.24, 0.04), 0.085), ((1.08, 2.68, -0.05), (1.08, 2.94, 0.0), (1.20, 3.22, 0.04), 0.078), ((1.34, 2.74, -0.02), (1.56, 2.72, 0.08), (1.72, 2.86, 0.14), 0.062), ((0.40, 2.60, 0.0), (0.36, 2.74, 0.12), (0.42, 2.92, 0.22), 0.06)):
            horn_a([(s * o[0], o[1], o[2]), (s * b[0], b[1], b[2]), (s * t[0], t[1], t[2])], [r, r * 0.8, 0.004], 5, mix(g0, g1, 0.5), lin("#8ffff0"), glow=0.12)
        for x, L in ((0.10, 0.17), (0.60, 0.22), (0.36, 0.20)):
            horn_a([(s * x, 1.80 - 0.02 * (x < 0.2), 0.50 if x < 0.2 else 0.22), (s * x, 1.80 - L, 0.52 if x < 0.2 else 0.24)], [0.06, 0.004], 5, lin("#d8ccb8"), lin("#fffaf0"))
    c.patch(R, (0, 1.925, 0.4), [(-0.135, 0.05), (-0.07, 0.085), (0.07, 0.085), (0.135, 0.05), (0.05, -0.06), (-0.05, -0.06)], (0, 0.15, 1), INK, 0.016, dome=0.02, c1=lin("#3c4a70"))
    c.patch(R, (0, 2.46, 0.2), [(0, -0.10), (0.065, 0), (0, 0.10), (-0.065, 0)], (0, 0.35, 1), CYAN, 0.018, 1.0, c1=CYAN_HOT)
    # rêu: bờm sau gáy, vai cột, chân
    moss_a(460, GREEN0, GREEN1, GREEN2, ((0, 2.57, -0.16), (0.34, 0.13, 0.28)), ((0.98, 2.02, 0.0), (0.30, 0.11, 0.26)), ((-0.98, 2.02, 0.02), (0.32, 0.12, 0.27)), ((-1.28, 0.98, 0.18), (0.18, 0.10, 0.18)), ((1.34, 0.50, 0.20), (0.22, 0.10, 0.18)), k=0.05, voxel=0.038,
           drip=(((0.92, 1.98, 0.20), (0.94, 1.66, 0.30), 0.085), ((1.14, 1.96, 0.18), (1.18, 1.76, 0.28), 0.075), ((-0.90, 1.98, 0.21), (-0.90, 1.74, 0.30), 0.08), ((-1.12, 1.98, 0.20), (-1.14, 1.52, 0.30), 0.085), ((0.0, 2.60, 0.06), (0.02, 2.56, 0.24), 0.08)))


BLUE_A = ((0, 0, 0.465, 0.15, (0.05, 0)), (0.21, 0.07, 0.29, 0.105, (0.50, 0.12)), (-0.21, 0.03, 0.33, 0.11, (-0.42, 0.05)), (0.03, 0.21, 0.22, 0.09, (0.08, 0.62)), (-0.05, -0.18, 0.28, 0.095, (-0.1, -0.5)))
VIOLET_A = ((-0.07, 0, 0.46, 0.14, (0.22, 0.02)), (0.15, -0.05, 0.34, 0.12, (0.16, -0.10)), (-0.24, 0.08, 0.22, 0.10, (-0.65, 0.2)), (0.22, 0.17, 0.20, 0.095, (0.55, 0.45)), (-0.04, 0.22, 0.17, 0.08, (-0.1, 0.7)))


# ───────────── Lâu đài (nhà của người chơi, ba dáng một họ) ─────────────
# Chung: gò chân đế, cổng vòm +z, tháp góc lợp ngói vảy, tháp giữa đội vuốt vàng ôm viên pha lê xanh ở (0; 4,18; −0,15).
# Trong trận, bệ Pha Lê che mất phần cổng: dồn chi tiết cho mái, tháp giữa và hai vai.


class Wall_c:
    """Màu đá một lâu đài: chân tối lạnh, đỉnh sáng ấm, mặt hướng nắng sáng hơn"""

    def __init__(s, lo, mid, hi, top=3.2):
        s.lo, s.mid, s.hi, s.top = lo, mid, hi, top

    def __call__(s, q, n, c=None, k=1.0):
        return tri_a(s.lo, s.mid, s.hi, 0.04 + 0.60 * min(1, max(0, q.y / s.top)) + 0.40 * (0.35 + 0.65 * n.dot(SUN_A)) + 0.10 * max(0, n.y)) * (0.66 + 0.34 * ease_b(0.0, 0.85, q.y)) * k


def dir_c(a):
    return Vector((math.sin(a), 0, math.cos(a)))


def prism_c(poly0, y0, poly1, y1, fn, lid=True):
    """Khối đứng từ đáy poly0 lên đỉnh poly1 (điểm (x, z) đi ngược chiều kim đồng hồ nhìn từ trên), không có đáy"""
    n = len(poly0)
    v = [Vector((x, y0, z)) for x, z in poly0] + [Vector((x, y1, z)) for x, z in poly1]
    f = [[i, (i + 1) % n, (i + 1) % n + n, i + n] for i in range(n)] + ([list(range(n, 2 * n))] if lid else [])
    p = add(R, "stone", v, f, [np.ones(3)] * len(f))
    p.update(smooth=0, tone=fn)
    return p


def rect_c(w, d, x=0.0, z=0.0):
    return [(x - w / 2, z + d / 2), (x + w / 2, z + d / 2), (x + w / 2, z - d / 2), (x - w / 2, z - d / 2)]


def chunk_c(c, size, fn, a=0.0, k=1.0, lean=0.0, taper=1.0, bottom=False):
    """Khối nhỏ 8 đỉnh (lỗ châu mai, đai, bậu cửa): màu mịn theo đỉnh nên trông như bo tròn; bỏ đáy"""
    m = Euler((lean, a, 0), "YXZ").to_matrix()
    v = [Vector(c) + m @ Vector((x * size[0] / 2 * t, y * size[1] / 2, z * size[2] / 2 * t)) for y, t in ((-1, 1), (1, taper)) for x, z in ((-1, 1), (1, 1), (1, -1), (-1, -1))]
    f = [[i, (i + 1) % 4, (i + 1) % 4 + 4, i + 4] for i in range(4)] + [[4, 5, 6, 7]] + ([[3, 2, 1, 0]] if bottom else [])
    return soften(add(R, "stone", v, f, [np.ones(3)] * len(f)), lambda q, n, c_: fn(q, n) * (k * (1.10 if (q - Vector(c)).y > 0 else 0.86)))


def bricks_c(W, spots, w=0.17, h=0.085, out=0.022, k=(0.86, 1.14), seed=1):
    """Gạch nổi: spots = [(điểm, hướng)…]; mỗi viên một sắc hơi khác để mảng tường không phẳng lì"""
    rng = random.Random(seed)
    for c, a in spots:
        c, d, s, u = Vector(c), dir_c(a), Vector((math.cos(a), 0, -math.sin(a))), Vector((0, 1, 0))
        ww, t = w * rng.uniform(0.8, 1.15), rng.uniform(*k)
        ring = lambda e, z: [c + s * x * (ww / 2 - e) + u * y * (h / 2 - e) + d * z for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        v = ring(0, -0.012) + ring(0.014, out)
        f = [[4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]
        soften(add(R, "stone", v, f, [np.ones(3)] * 5), lambda q, n, c_: W(q, (n + d).normalized(), k=t * (1.06 if (q - c).y > 0 else 0.86)))


def tiles_c(at, prof, n, rows, lo, mid, hi, seed=1, thick=0.035, tip=0.21, vary=0.10):
    """
    Mái ngói vảy: prof(t) → (bán kính, cao), t = 0 mép mái, 1 = đỉnh. Mỗi hàng n viên mũi nhọn so le, hàng trên phủ bóng lên hàng dưới.
    """
    at, rng = Vector(at), random.Random(seed)

    def pt(t, a, lift=0.0):
        r, y = prof(min(1, max(0, t)))
        return at + dir_c(a) * (r + lift) + Vector((0, y, 0))

    v, vn, vc, f = [], [], [], []
    for k in range(rows):
        t0, t1 = k / rows, (k + 1) / rows
        drop = tip / rows
        for j in range(n):
            a0, a1 = ((j + (k % 2) * 0.5 + e) / n * TAU for e in (0, 1))
            am, i = (a0 + a1) / 2, len(v)
            base = tri_a(lo, mid, hi, 0.14 + 0.78 * k / max(1, rows - 1) + rng.uniform(-vary, vary))
            side = 0.80 + 0.34 * max(0, dir_c(am).dot(SUN_A) + 0.35)
            base = base * side
            low = [pt(t0 + drop, a0, thick), pt(t0, am, thick * 1.15), pt(t0 + drop, a1, thick)]
            v += [pt(t1 + drop * 0.6, a1, 0.004), pt(t1 + drop * 0.6, a0, 0.004), *low]
            vc += [base * 0.58, base * 0.58, base, np.minimum(base * 1.22 + 0.02, 1), base]
            v += [pt(t0 + drop, a0, -0.01), pt(t0, am, -0.01) - Vector((0, 0.012, 0)), pt(t0 + drop, a1, -0.01)]
            vc += [lo * 0.45] * 3
            up = Vector((0, 0.75, 0))
            vn += [(dir_c(a) + up).normalized() for a in (a1, a0, a0, am, a1)] + [(dir_c(a) - up * 0.6).normalized() for a in (a0, am, a1)]
            f += [[i, i + 1, i + 2, i + 3, i + 4], [i + 2, i + 5, i + 6, i + 3], [i + 3, i + 6, i + 7, i + 4]]
    i = len(v)
    v += [pt(0.02, j / n * TAU, -0.005) for j in range(n)]
    vn += [Vector((0, -1, 0))] * n
    vc += [lo * 0.30] * n
    f.append(list(range(i, i + n))[::-1])
    p = add(R, "stone", v, f, [np.zeros(3)] * len(f))
    p.update(vc=[np.clip(c, 0, 1) for c in vc], vn=vn)
    return p


def facet_c(at, prof, sides, rows, lo, mid, hi, rib0, rib1, thick=0.03, rib=0.022, k=(0.16, 0.86)):
    """Mái nhiều mặt phẳng: mỗi bậc chờm lên bậc dưới, gờ kim loại chạy dọc các cạnh"""
    at, turn = Vector(at), math.pi / sides
    v, vn, vc, f = [], [], [], []

    def put(pts, n, cols):
        f.append(list(range(len(v), len(v) + len(pts))))
        v.extend(pts)
        vn.extend([n] * len(pts) if isinstance(n, Vector) else n)
        vc.extend(np.clip(c, 0, 1) for c in cols)

    for i in range(rows):
        (r0, y0), (r1, y1) = prof(i / rows), prof((i + 1) / rows)
        c0, c1 = (tri_a(lo, mid, hi, k[0] + (k[1] - k[0]) * (i + e) / rows) for e in (0.35, 0.95))
        pt = lambda r, y, a: at + Vector((math.sin(a) * r, y, math.cos(a) * r))
        for j in range(sides):
            a0, a1 = turn + j / sides * TAU, turn + (j + 1) / sides * TAU
            n = (dir_c((a0 + a1) / 2) * (y1 - y0) + Vector((0, r0 - r1, 0))).normalized()
            sun = 0.84 + 0.36 * max(0, n.dot(SUN_A))
            R_, Y_ = r0 + thick, y0 - thick * 0.5
            put([pt(R_, Y_, a0), pt(R_, Y_, a1), pt(r1, y1, a1), pt(r1, y1, a0)], n, [np.minimum(c0 * 1.15, 1) * sun] * 2 + [c1 * 0.78 * sun] * 2)
            put([pt(r0 * 0.9, Y_ - 0.015, a0), pt(r0 * 0.9, Y_ - 0.015, a1), pt(R_, Y_, a1), pt(R_, Y_, a0)], dir_c((a0 + a1) / 2), [lo * 0.4] * 2 + [c0 * 0.8] * 2)
            # gờ: hai mặt hẹp gặp nhau trên cạnh
            u, e = dir_c(a0), Vector((math.cos(a0), 0, -math.sin(a0)))
            w0, w1 = rib, rib * max(0.35, r1 / max(r0, 1e-6))
            A, B = pt(R_ + rib * 0.8, Y_ + 0.004, a0), pt(r1 + rib * 0.8, y1 + 0.004, a0)
            i0, g = len(v), [(u + e * q * 0.9 + Vector((0, 0.5, 0))).normalized() for q in (1, 0, -1)]
            v += [A + e * w0 - u * rib, A, A - e * w0 - u * rib, B + e * w1 - u * rib, B, B - e * w1 - u * rib]
            vn += g * 2
            vc += [np.clip(mix(rib0, rib1, 0.35 + 0.7 * q.dot(SUN_A)), 0, 1) for q in g] * 2
            f += [[i0 + 1, i0, i0 + 3, i0 + 4], [i0 + 2, i0 + 1, i0 + 4, i0 + 5]]
    r0, y0 = prof(0)
    put([at + dir_c(turn + j / sides * TAU) * r0 + Vector((0, y0 - thick * 0.5, 0)) for j in range(sides)][::-1], Vector((0, -1, 0)), [lo * 0.3] * sides)
    p = add(R, "stone", v, f, [np.zeros(3)] * len(f))
    p.update(vc=vc, vn=vn)
    return p


def bell_c(r, h, flare=0.45, top=0.03):
    """Mái chuông: xoè ở mép, phình nhẹ giữa, thon về đỉnh"""
    return lambda t: (top + (r - top) * ((1 - flare) * (1 - t) ** 0.9 + flare * (1 - t) ** 3.2), h * t)


def finial_c(at, s=1.0, lo=GOLD, hi=GOLD_HI):
    turned_a(at, [(-0.03, 0.045 * s), (0.02 * s, 0.032 * s), (0.07 * s, 0.062 * s), (0.12 * s, 0.028 * s), (0.30 * s, 0)], 6, lambda q, n, c: mix(lo * 0.8, hi, 0.45 + 0.6 * n.dot(SUN_A)))


def hoop_c(at, r, h, sides, lo, hi, out=0.03):
    """Đai kim loại quanh tháp"""
    turned_a(at, [(-h / 2, r), (-h * 0.2, r + out), (h * 0.2, r + out), (h / 2, r)], sides, lambda q, n, c: mix(lo, hi, 0.45 + 0.55 * n.dot(SUN_A) + 0.15 * n.y))


def pane_c(at, w, h, turn, f0, f1, g0, g1, kind="round", cross=None, depth=0.04, rim=1.45):
    """Cửa sổ sáng: khung dày, kính chuyển màu, song chữ thập. round = vòm tròn, point = vòm nhọn"""
    def form(w, h):
        r = w / 2
        if kind == "round":
            return arch_a(w, h, 5, -h / 2)
        return [(-r, -h / 2), (r, -h / 2), (r, h / 2 - w * 0.80), (r * 0.62, h / 2 - w * 0.34), (0, h / 2), (-r * 0.62, h / 2 - w * 0.34), (-r, h / 2 - w * 0.80)]

    d = dir_c(turn)
    at, m = Vector(at), Euler((0, turn, 0), "XYZ").to_matrix()
    out = form(w * rim, h * (1 + (rim - 1) * 0.62))
    n = len(out)
    side = [(m @ Vector((x / w, y / h, 0.15))).normalized() for x, y in out]
    v = [at + m @ Vector((x, y, z)) for z in (depth, depth, -0.01) for x, y in out]
    p = add(R, "stone", v, [list(range(n))] + [[i + n, i + 2 * n, (i + 1) % n + 2 * n, (i + 1) % n + n] for i in range(n)], [f0] * (n + 1))
    p.update(vn=[d] * n + side * 2, vc=[mix(f0, f1, 0.45 + y / h * 0.8) for _, y in out] + [mix(f0, f1, 0.7 + y / h * 0.8) for _, y in out] + [f0 * 0.7] * n)

    def face(pts, z, c0, c1, glow):
        v = [at + m @ Vector((x, y, z)) for x, y in pts]
        p = add(R, "stone", v, [list(range(len(v)))], [c0])
        p.update(glow=glow, vn=[d] * len(v), vc=[np.clip(mix(c0, c1, 0.5 + (y / h)), 0, 1) for _, y in pts])

    face(form(w, h), depth + 0.006, g0, g1, 1.0)
    if cross is not None:
        b = w * 0.075
        face([(-b, -h / 2), (b, -h / 2), (b, h / 2 - 0.01), (-b, h / 2 - 0.01)], depth + 0.013, cross, cross, 0)
        face([(-w / 2, -b), (w / 2, -b), (w / 2, b), (-w / 2, b)], depth + 0.013, cross, cross, 0)


def flag_c(foot, h, lo, hi, a=0.0, w=0.42, tall=0.24, pole=(WOOD, WOOD_HI)):
    """Cờ đuôi nheo uốn sóng trên cột"""
    foot = Vector(foot)
    top = foot + Vector((0, h, 0))
    turned_a(foot, [(0, 0.020), (h, 0.015)], 4, lambda q, n, c: mix(*pole, 0.5 + 0.6 * n.dot(SUN_A)))
    turned_a(top, [(-0.035, 0), (0, 0.035), (0.04, 0)], 5, lambda q, n, c: GOLD_HI)
    s, d = Vector((math.cos(a), 0, -math.sin(a))), dir_c(a)
    v, c = [], []
    for x in (0, 0.33, 0.66, 1.0):
        o = top - Vector((0, tall * 0.60, 0)) + s * x * w + d * 0.045 * math.sin(x * 5.2) + Vector((0, 0.03 * math.sin(x * 4 + 0.6), 0))
        e = tall * (1 - 0.30 * x) / 2
        v += [o + Vector((0, e, 0)), o - Vector((0, e, 0))]
        c += [mix(lo, hi, 0.62 + 0.38 * math.cos(x * 5.2))] * 2
    v.append(top - Vector((0, tall * 0.58, 0)) + s * w * 0.74)
    c.append(mix(lo, hi, 0.4))
    f = [[0, 1, 3, 2], [2, 3, 5, 4], [4, 5, 8], [4, 8, 6], [8, 5, 7]]
    for e in (1, -1):
        p = add(R, "stone", [q + d * 0.006 * e for q in v], [q if e > 0 else q[::-1] for q in f], [lo] * 5)
        p.update(vc=c, vn=[(d * e + Vector((0, 0.4, 0))).normalized()] * 9)


def crown_c(y, r, n=4, lo=GOLD * 0.75, hi=GOLD_HI, turn=0.5, wide=1.0):
    """Đài vàng và vuốt ôm viên pha lê; viên pha lê giữ đúng chỗ, đúng cỡ như bản đầu"""
    z = -0.15
    turned_a((0, y, z), [(0, r), (0.05, r * 1.02), (0.13, r * 0.66), (3.72 - y, 0.20), (3.75 - y, 0.0)], 10, lambda q, k, c: mix(lo, hi, 0.35 + 0.6 * k.dot(SUN_A)), 40)
    for k in range(n):
        d = dir_c((k + turn) / n * TAU)
        o = Vector((0, 3.58, z))
        pts = [o + d * 0.15, o + d * 0.40 * wide + Vector((0, 0.20, 0)), o + d * 0.385 * wide + Vector((0, 0.56, 0)), o + d * 0.22 + Vector((0, 0.86, 0))]
        soften(loft(R, pts, [0.070, 0.066, 0.048, 0.006], 5, lo, smooth=80), lambda q, m, c: mix(lo, hi, 0.30 + 0.45 * m.dot(SUN_A) + 0.5 * (q.y - 3.6)), 0)
    crystal_a((0, 4.18, z), 0.275, 0.62, lin("#1488e4"), lin("#4fd0ff"), lin("#efffff"), 0.92, (0, 0), 6, 0.8)


def gate_c(W, z, w, h, d0, d1, n=7, size=0.13, y=0.12, kind="round", band=GOLD):
    """Cổng: cánh gỗ, đai kim loại, vòm đá nhiều viên"""
    form = arch_a(w, h, 6) if kind == "round" else [(-w / 2, 0), (w / 2, 0), (w / 2, h * 0.52), (w * 0.34, h * 0.78), (0, h), (-w * 0.34, h * 0.78), (-w / 2, h * 0.52)]
    if kind != "round":
        for e, dd, k in ((1.62, 0.05, 1.0), (1.30, 0.085, 1.22)):
            p = slab_a([(a * e, b * (1 + (e - 1) * 0.42)) for a, b in form], (0, y - 0.02, z), dd, d0, d1)
            p["tone"] = lambda q, n, c, k=k: W(q + Vector((0, 1.1, 0)), n, k=k * (1 if n.z > 0.5 else 0.8))
        z += 0.07
    slab_a(form, (0, y, z), 0.03, d0, d1)
    for yy in (0.24, 0.58):
        chunk_c((0, y + h * yy, z + 0.035), (w * 0.96, 0.055, 0.03), lambda q, n: mix(band * 0.8, np.minimum(band * 1.3, 1), n.y + 0.3))
    chunk_c((0, y + h * 0.45, z + 0.03), (0.022, h * 0.86, 0.02), lambda q, n: d0 * 0.6)
    if kind != "round":
        return
    pts = [(math.sin(a) * (w / 2 + size * 0.42), h - w / 2 + math.cos(a) * (w / 2 + size * 0.42), -a) for a in np.linspace(-1.45, 1.45, n)]
    side = h - w / 2 - size * 0.4
    for i, (x, yy, a) in enumerate(pts):
        big = i == n // 2
        p = chunk_c((0, 0, 0), (size * (1.35 if big else 1.16), size * (1.6 if big else 1.15), 0.16 if big else 0.13), lambda q, m: np.ones(3), taper=1.1)
        m = Euler((0, 0, a), "XYZ").to_matrix()
        p["v"], p["vn"] = [m @ q + Vector((x, y + yy, z + 0.02)) for q in p["v"]], [m @ q for q in p["vn"]]
        c = GOLD_HI
        p["vc"] = [np.clip(c * (0.75 + 0.35 * q.y) if big else W(q + Vector((0, 1.2, 0)), k, k=1.06 if i % 2 else 0.90), 0, 1) for q, k in zip(p["v"], p["vn"])]
    for s in (1, -1):
        chunk_c((s * (w / 2 + size * 0.42), y + side / 2, z + 0.02), (size * 1.25, side, 0.15), lambda q, n: W(q + Vector((0, 0.9, 0)), n))


def mound_c(r, h, lo, mid, hi, seed=1, n=20, squash=1.0):
    """Gò chân đế: mép lượn, sườn tối, mặt trên loang sắc"""
    turned_a((0, 0, 0), [(-0.02, r), (h * 0.55, r * 0.975), (h * 0.95, r * 0.90), (h, r * 0.60), (h, 0)], n, lambda q, k, c: tri_a(lo, mid, hi, q.y / h * 0.62 + 0.16 * math.sin(q.x * 5 + seed) * math.cos(q.z * 4)), 80,
             swell=lambda a, y: 1 - 0.035 * (1 + math.sin(a * 5 + seed)) * 0.5 - 0.03 * (1 + math.sin(a * 3 + seed * 2)) * 0.5)


def tower_c(W, x, z, r, h, sides=12, base=0.06, foot=1.22, head=1.22, smooth=50, waist=0.92, bricks=6, seed=1):
    """Thân tháp: chân loe, thân thon, đầu đua ra đỡ mái"""
    turned_a((x, base, z), [(0, r * foot), (h * 0.10, r * (foot * 0.92)), (h * 0.22, r), (h - r * 0.95 - 0.22, r * (waist + 0.02)), (h - r * 0.95, r * waist), (h - r * 0.45, r * head), (h, r * head)], sides,
             lambda q, n, c: W(q, n, k=0.72 if abs(q.y - base - h + r * 0.95) < 0.01 else 1), smooth)
    rng = random.Random(seed)
    spots = []
    for i in range(bricks):
        a = i / bricks * TAU * 1.0 + rng.uniform(-0.3, 0.3)
        y = h * (0.28 + 0.16 * (i % 3)) + rng.uniform(-0.04, 0.04)
        spots.append((Vector((x, base + y, z)) + dir_c(a) * r * (0.965 - 0.03 * (i % 3)), a))
        spots.append((Vector((x, base + y + 0.10, z)) + dir_c(a + 0.30) * r * (0.96 - 0.03 * (i % 3)), a + 0.30))
    bricks_c(W, spots, r * 0.50, 0.085, seed=seed)


def stairs_c(W, z0, z1, w, y, n=3):
    for k in range(n):
        t = (k + 0.5) / n
        chunk_c((0, y * (1 - 0.22 * k) / 2, z0 + (z1 - z0) * t), (w * (1 + 0.10 * k), y * (1 - 0.22 * k), (z1 - z0) / n), lambda q, n_: W(q + Vector((0, 1.0, 0)), n_, k=1.05 if n_.y > 0 else 0.8), taper=0.96)


def merlons_c(W, pts, size, k=1.12):
    for (x, y, z), a in pts:
        chunk_c((x, y, z), size, W, a, k, taper=0.90)


def bloom_c(c, d, r, petal, heart):
    """Bông hoa: nón dẹt 5 cạnh úp ra ngoài"""
    c, d = Vector(c), Vector(d).normalized()
    u = Vector((0, 1, 0)).cross(d).normalized()
    w = d.cross(u)
    v = [c + (u * math.cos(b) + w * math.sin(b)) * r for b in np.arange(5) / 5 * TAU] + [c + d * r * 0.55]
    add(R, "stone", v, [[k, (k + 1) % 5, 5] for k in range(5)], [petal] * 5).update(vn=[d] * 6, vc=[petal * 0.85, petal, np.minimum(petal * 1.15, 1), petal, petal * 0.9, heart])


def castle_valley_c():
    """Đồng Cỏ: lâu đài cổ tích ấm, tháp tròn mập, mái chuông ngói đỏ, đầu hồi gỗ, dây hoa leo"""
    W = Wall_c(lin("#b87c6a"), lin("#ffdca8"), lin("#fffbe6"))
    R0, R1, R2 = lin("#9c1f2c"), lin("#e8472f"), lin("#ffb064")
    F0, F1 = lin("#1c4fb8"), lin("#58b4ff")
    G0, G1, G2 = lin("#2f7d34"), lin("#74bf3e"), lin("#e2f078")
    D0, D1 = lin("#6b3a20"), lin("#c98444")
    glass = (D0, D1, lin("#ff9a2e"), lin("#fff2a8"))
    mound_c(1.62, 0.14, G0 * 0.8, G1 * 0.9, G2 * 0.8, 1)
    stairs_c(W, 1.02, 1.56, 0.74, 0.27)
    # thân chính, đầu hồi quay ra trước
    prism_c(rect_c(1.62, 1.50, 0, -0.06), 0.05, rect_c(1.54, 1.42, 0, -0.06), 1.50, W, False)
    prism_c([(-0.56, 0.86), (0.56, 0.86), (0.56, 0.1), (-0.56, 0.1)], 0.05, [(-0.54, 0.84), (0.54, 0.84), (0.54, 0.1), (-0.54, 0.1)], 1.46, W, False)
    p = add(R, "stone", [Vector(q) for q in ((-0.54, 1.46, 0.84), (0.54, 1.46, 0.84), (0, 2.26, 0.84))], [[0, 1, 2]], [np.ones(3)])
    p.update(smooth=0, tone=W)
    n0 = len(parts)
    roof_a(0.76, 0.50, 1.32, 2.38, R0, R1, R2, 3, 4, 0.05, seed=3, thick=0.05, board=(D0, D1))
    shift_a(n0, (0, 0, 0), (0, 0, 0.46))
    for s in (1, -1):
        chunk_c((s * 0.20, 1.72, 0.855), (0.065, 0.46, 0.04), lambda q, n: mix(D0, D1, 0.5 + n.y))
    chunk_c((0, 1.48, 0.86), (1.12, 0.085, 0.07), lambda q, n: mix(D0, D1, 0.5 + n.y))
    pane_c((0, 1.78, 0.845), 0.20, 0.30, 0, *glass, cross=D0)
    gate_c(W, 0.85, 0.46, 0.80, D0, D1, y=0.20)
    # tường và lỗ châu mai hai bên
    prism_c(rect_c(1.74, 1.62, 0, -0.06), 1.44, rect_c(1.74, 1.62, 0, -0.06), 1.56, W)
    merlons_c(W, [((s * 0.82, 1.64, z), math.pi / 2) for s in (1, -1) for z in (-0.36, -0.06)] + [((x, 1.64, -0.82), 0) for x in (-0.36, 0, 0.36)], (0.18, 0.17, 0.13))
    bricks_c(W, [((s * 0.80, y, z), s * math.pi / 2) for s in (1, -1) for y, z in ((1.12, 0.10), (1.02, -0.08), (0.62, -0.14), (0.72, 0.16))] + [((x, y, 0.86), 0) for x, y in ((-0.43, 1.22), (0.43, 1.10), (0.40, 1.21))] + [((x, y, -0.80), math.pi) for x, y in ((0.20, 1.08), (0.0, 0.97), (-0.25, 0.50))], seed=2)
    # bốn tháp tròn, mập thấp trước trái, cao dần về sau
    for x, z, r, h, rh, n, rows, wins in ((-0.98, 0.66, 0.37, 1.60, 0.98, 11, 3, (0.0, -1.35)), (0.99, 0.68, 0.31, 1.98, 0.98, 10, 3, (0.0, 1.35)), (-0.98, -0.78, 0.31, 2.50, 1.05, 10, 3, (-1.4, 0.2)), (0.98, -0.80, 0.34, 2.14, 1.02, 10, 3, (1.4,))):
        tower_c(W, x, z, r, h, 11, seed=int(x * 10 + z * 7 + 40), bricks=4)
        hoop_c((x, 0.06 + h - r * 0.98, z), r * 0.92, 0.07, 11, D0, D1, 0.03)
        tiles_c((x, 0.06 + h - 0.03, z), bell_c(r * 1.50, rh), n, rows, R0, R1, R2, seed=int(x * 5 + z * 9 + 30), thick=0.04)
        finial_c((x, 0.06 + h + rh - 0.05, z))
        for a in wins:
            pane_c(Vector((x, 0.06 + h * 0.60, z)) + dir_c(a) * r * 0.90, 0.15, 0.28, a, *glass, cross=D0)
    # tháp giữa: thân tròn, ban công, mái xoè đội đài vàng
    z = -0.15
    turned_a((0, 1.5, z), [(0, 0.60), (0.12, 0.54), (1.12, 0.49), (1.30, 0.62), (1.46, 0.62)], 14, W, 50)
    hoop_c((0, 2.60, z), 0.49, 0.08, 14, D0, D1, 0.035)
    bricks_c(W, [(Vector((0, y, z)) + dir_c(a) * 0.515, a) for y, a in ((2.40, 0.75), (2.30, 1.05), (2.45, -0.75), (2.35, -1.05), (2.42, 2.3), (2.32, 2.6), (2.42, -2.4), (1.95, -0.9), (1.95, 1.0))], seed=5)
    for a in (0, 1.55, -1.55, math.pi):
        pane_c(Vector((0, 2.28 if a else 2.50, z)) + dir_c(a) * 0.485, 0.20, 0.40 if a else 0.30, a, *glass, cross=D0)
    tiles_c((0, 2.93, z), lambda t: (0.36 + 0.42 * (1 - t) ** 1.5, 0.52 * t), 14, 3, R0, R1, R2, seed=8, thick=0.045)
    crown_c(3.40, 0.40)
    # cờ
    flag_c((-0.98, 3.75, -0.78), 0.48, F0, F1, 0.35, 0.46, 0.27)
    flag_c((0.99, 3.14, 0.68), 0.42, F0, F1, 0.35, 0.40, 0.24)
    # dây hoa leo từ bụi gốc lên tháp trái rồi vắt qua đầu hồi
    c = Clay()
    tx, tz = -0.98, 0.66
    on = lambda a, y, r: Vector((tx, y, tz)) + dir_c(a) * r
    path = [on(0.95, 0.12, 0.46), on(0.75, 0.50, 0.39), on(0.35, 0.82, 0.37), on(-0.25, 1.02, 0.36), on(-0.85, 1.22, 0.36)]
    c.limb(path, [0.085, 0.07, 0.065, 0.055, 0.04], G1, R, 0.04)
    for a, y, q in ((0.85, 0.30, 0.13), (0.50, 0.66, 0.12), (0.05, 0.95, 0.115), (-0.62, 1.14, 0.11), (0.95, 0.12, 0.17)):
        c.ball(on(a, y, 0.40), (q, q * 0.85, q), G1, R, 0.05)
    c.mesh(170, 0.030, clay_rise_a(G0, G1, G2, 0.0, 1.35, 0.5), cavity=0.5)
    pink, white, heart = lin("#ff6fa5"), lin("#fff4f8"), lin("#ffd23f")
    for i, (a, y, q) in enumerate(((0.80, 0.34, 0.54), (0.45, 0.72, 0.525), (0.00, 1.00, 0.52), (-0.62, 1.18, 0.515), (0.30, 0.55, 0.45), (-0.30, 1.14, 0.46), (1.10, 0.16, 0.58))):
        bloom_c(on(a, y, q), dir_c(a) + Vector((0, 0.35, 0)), 0.075, pink if i % 3 != 2 else white, heart)
    for x, z, q in ((1.36, 0.10, 0.17), (-1.36, -0.12, 0.19)):
        turned_a((x, 0.08, z), [(0, q * 0.8), (q * 0.5, q * 1.1), (q * 1.25, q * 0.75), (q * 1.6, 0)], 8, rise_a(G0, G1, G2, 0.02, 0.40, 0.45))


def castle_mist_c():
    """Sương Tím: lâu đài nhọn kiểu thánh đường, tháp tám cạnh mảnh, chóp xanh ngọc cao vút, vòm nhọn, trụ chống bay, rêu rủ, đèn lam"""
    W = Wall_c(lin("#4a5490"), lin("#a9b9e6"), lin("#f2f8ff"), 4.0)
    R0, R1, R2 = lin("#0f5a8c"), lin("#1cc0bd"), lin("#c8ffe8")
    F0, F1 = lin("#5a2fc0"), lin("#b48cff")
    S0, S1 = lin("#56618f"), lin("#dfe9ff")
    glass = (S0 * 0.75, S1 * 0.9, lin("#ffae3a"), lin("#fff6b8"))
    cyan = (lin("#14c4d0"), lin("#e0fffa"))
    D0, D1 = lin("#3a2f5e"), lin("#7c68ac")
    mound_c(1.60, 0.12, GREEN0 * 0.75, GREEN1 * 0.8, GREEN2 * 0.75, 4)
    for x, z, s, k in ((1.30, 0.62, 0.20, 3), (-1.34, 0.40, 0.17, 5), (-1.1, -1.02, 0.19, 8)):
        stone_a((x, 0.10, z), (s, s * 0.9, s * 0.9), 10, k, MIST0, MIST1, MISTE, 0.026, flat=0)
    stairs_c(W, 1.10, 1.56, 0.66, 0.27)
    # bệ hai bậc tám cạnh
    for y0, y1, r in ((0.06, 0.24, 1.36), (0.24, 0.36, 1.22)):
        turned_a((0, 0, -0.05), [(y0, r), (y1 - 0.03, r * 0.985), (y1, r * 0.96), (y1, 0)], 8, W, 20, rot=(0, math.pi / 8, 0))
    # thân giữa: ba tầng thót dần
    z = -0.15
    ring = lambda y0, y1, r0, r1: turned_a((0, 0, z), [(y0, r0), (y1 - 0.16, r1), (y1 - 0.05, r1 * 1.12), (y1, r1 * 1.12), (y1 + 0.04, r1 * 0.9)], 8, lambda q, n, c: W(q, n, k=0.74 if abs(q.y - y1 + 0.16) < 0.01 else 1), 20, rot=(0, math.pi / 8, 0))
    ring(0.34, 1.70, 0.90, 0.80)
    ring(1.72, 2.62, 0.62, 0.55)
    ring(2.60, 3.34, 0.46, 0.43)
    facet_c((0, 1.66, z), lambda t: (0.58 + 0.42 * (1 - t) ** 1.4, 0.36 * t), 8, 2, R0, R1, R2, S0, S1, k=(0.2, 0.7))
    facet_c((0, 2.58, z), lambda t: (0.42 + 0.31 * (1 - t) ** 1.4, 0.28 * t), 8, 2, R0, R1, R2, S0, S1, k=(0.2, 0.75))
    for a in (0, math.pi / 4, -math.pi / 4, math.pi / 2, -math.pi / 2, math.pi):
        if a:
            pane_c(Vector((0, 1.22, z)) + dir_c(a) * 0.79, 0.20, 0.52, a, *glass, kind="point", cross=S0 * 0.6)
        pane_c(Vector((0, 2.26, z)) + dir_c(a) * 0.535, 0.15, 0.36, a, *glass, kind="point")
    for a in (0, math.pi / 2, -math.pi / 2, math.pi):
        pane_c(Vector((0, 3.02, z)) + dir_c(a) * 0.405, 0.13, 0.30, a, *glass, kind="point")
    crown_c(3.36, 0.40, 4, lin("#8f9cc8"), lin("#ffffff"))
    # mặt tiền: đầu hồi nhọn, cửa sổ hoa hồng phát sáng
    zf = 0.94
    prism_c([(-0.46, zf), (0.46, zf), (0.46, 0.3), (-0.46, 0.3)], 0.30, [(-0.44, zf - 0.02), (0.44, zf - 0.02), (0.44, 0.3), (-0.44, 0.3)], 1.42, W, False)
    add(R, "stone", [Vector(q) for q in ((-0.44, 1.42, zf - 0.02), (0.44, 1.42, zf - 0.02), (0, 2.36, zf - 0.02))], [[0, 1, 2]], [np.ones(3)]).update(smooth=0, tone=W)
    n0 = len(parts)
    roof_a(0.58, 0.38, 1.28, 2.50, R0, R1, R2, 4, 3, 0.0, seed=4, thick=0.045, board=(S1 * 0.6, S1), swoop=0.8)
    shift_a(n0, (0, 0, 0), (0, 0, 0.62))
    finial_c((0, 2.52, 0.98), 1.0, lin("#7c8cc0"), lin("#ffffff"))
    for q, dz, c0, c1, g in ((0.25, 0.0, S0, S1, 0), (0.185, 0.035, *cyan, 1.0)):
        v = [Vector((math.cos(b) * q, 1.60 + math.sin(b) * q, zf + 0.0 + dz)) for b in np.arange(10) / 10 * TAU]
        if not g:
            slab_a([(p.x, p.y - 1.60) for p in v], (0, 1.60, zf - 0.02), 0.045, c0, c1)
        else:
            add(R, "stone", v + [Vector((0, 1.60, zf + dz))], [[k, (k + 1) % 10, 10] for k in range(10)], [c0] * 10).update(glow=1.0, vn=[Vector((0, 0, 1))] * 11, vc=[c0] * 10 + [c1])
    for k in range(5):
        b = k / 5 * math.pi + 0.3
        u, w_ = Vector((math.cos(b), math.sin(b), 0)), Vector((-math.sin(b), math.cos(b), 0)) * 0.012
        o = Vector((0, 1.60, zf + 0.042))
        add(R, "stone", [o - u * 0.185 - w_, o + u * 0.185 - w_, o + u * 0.185 + w_, o - u * 0.185 + w_], [[0, 1, 2, 3]], [S0]).update(vn=[Vector((0, 0, 1))] * 4, vc=[S0 * 0.7] * 4)
    gate_c(W, zf, 0.44, 0.86, D0, D1, y=0.30, kind="point", band=lin("#9db0e0"))
    # tháp mảnh: hai trước, hai sau cao hơn; trụ chống bay nối vào thân
    for x, zz, r, h, rh, wins in ((-0.88, 0.74, 0.25, 1.86, 1.30, (0.0, -1.57)), (0.88, 0.74, 0.25, 1.62, 1.20, (0.0, 1.57)), (-0.96, -0.80, 0.25, 2.10, 1.40, (-1.57, 0)), (0.96, -0.80, 0.27, 2.44, 1.50, (1.57, 0))):
        tower_c(W, x, zz, r, h, 8, 0.10, 1.35, 1.20, 20, 0.90, 3, int(x * 10 + zz * 7 + 60))
        facet_c((x, 0.08 + h, zz), lambda t, r=r, rh=rh: (0.012 + r * 1.46 * (0.70 * (1 - t) ** 1.1 + 0.30 * (1 - t) ** 4), rh * t), 8, 4, R0, R1, R2, S0, S1)
        finial_c((x, 0.08 + h + rh - 0.06, zz), 0.9, lin("#7c8cc0"), lin("#ffffff"))
        for a in wins:
            pane_c(Vector((x, 0.10 + h * 0.62, zz)) + dir_c(a) * r * 0.845, 0.115, 0.34, a, *glass, kind="point")
        # trụ chống bay
        b = math.atan2(x, zz - z)
        p0, p1 = Vector((x, h * 0.74, zz)), Vector((0, min(h * 0.74 + 0.55, 2.30), z)) + dir_c(b) * 0.54
        m = p0.lerp(p1, 0.5) + Vector((0, 0.10, 0))
        soften(loft(R, [p0, m, p1], [(0.055, 0.085)] * 3, 4, W.mid, smooth=0), lambda q, n, c: W(q, n), 0)
    # rêu rủ trên bệ, vai thân, mái đầu hồi
    moss_a(190, GREEN0, GREEN1, GREEN2, ((0.62, 0.36, 0.80), (0.30, 0.09, 0.22)), ((-1.12, 0.30, 0.10), (0.22, 0.10, 0.34)), ((1.12, 0.32, -0.12), (0.20, 0.10, 0.30)), ((-0.64, 1.80, 0.34), (0.22, 0.09, 0.20)), ((0.70, 1.80, -0.02), (0.18, 0.09, 0.26)), k=0.05, voxel=0.036,
           drip=(((0.60, 0.34, 0.92), (0.58, 0.12, 1.06), 0.085), ((-1.20, 0.28, 0.22), (-1.32, 0.04, 0.26), 0.085), ((-0.66, 1.76, 0.46), (-0.68, 1.36, 0.50), 0.08), ((-0.82, 1.76, 0.26), (-0.86, 1.46, 0.28), 0.07), ((0.82, 1.76, 0.08), (0.86, 1.40, 0.10), 0.08)))
    # đèn lam hai bên cổng
    for s in (1, -1):
        o = Vector((s * 0.50, 0.96, zf + 0.12))
        chunk_c(o + Vector((0, 0.17, -0.05)), (0.05, 0.05, 0.20), lambda q, n: S0)
        turned_a(o, [(-0.12, 0), (-0.06, 0.065), (0.06, 0.075), (0.09, 0.0)], 6, lambda q, n, c: mix(*cyan, 0.5 + (q.y - o.y) * -4), 80, 1.0)
        turned_a(o, [(0.06, 0.10), (0.16, 0)], 6, lambda q, n, c: mix(S0 * 0.8, S1, 0.4 + 0.5 * n.dot(SUN_A)))
    flag_c((0.96, 3.98, -0.80), 0.40, F0, F1, 0.35, 0.42, 0.25, (S0, S1))
    flag_c((-0.88, 3.20, 0.74), 0.36, F0, F1, 0.35, 0.38, 0.23, (S0, S1))


def castle_lava_c():
    """Dung Nham: pháo đài lùn vững, tường thót dần, lô cốt sáu cạnh đai đồng, mái thấp cam than, lò lửa trong cửa"""
    W = Wall_c(lin("#a0608e"), lin("#ffc8b4"), lin("#fff6e4"), 3.0)
    R0, R1, R2 = lin("#8c1f22"), lin("#ff6e14"), lin("#ffb545")
    B0, B1 = lin("#9a4a1c"), lin("#ffd98a")
    F0, F1 = lin("#1650b0"), lin("#4cc4ff")
    C0, C1, C2 = lin("#2a1a30"), lin("#5c3a58"), lin("#b0708c")
    glass = (B0, B1 * 0.9, lin("#ff5a14"), lin("#ffe27a"))
    bronze = lambda q, n, c=None: mix(B0, B1, 0.40 + 0.55 * n.dot(SUN_A) + 0.12 * n.y)
    mound_c(1.62, 0.16, lin("#3a1c3a"), lin("#8a5068"), lin("#d89a88"), 6)
    stairs_c(W, 1.14, 1.58, 0.80, 0.29)
    # thành dưới: khối vuông thót, vạt góc
    def cham(w, d, c, zc=-0.05):
        x, zz = w / 2, d / 2
        return [(-x + c, zc + zz), (x - c, zc + zz), (x, zc + zz - c), (x, zc - zz + c), (x - c, zc - zz), (-x + c, zc - zz), (-x, zc - zz + c), (-x, zc + zz - c)]
    prism_c(cham(2.30, 2.10, 0.30), 0.06, cham(1.86, 1.70, 0.26), 1.22, W, False)
    prism_c(cham(1.98, 1.82, 0.28), 1.18, cham(1.98, 1.82, 0.28), 1.32, W)
    prism_c(cham(1.96, 1.80, 0.27), 1.07, cham(1.96, 1.80, 0.27), 1.18, bronze, False)
    merlons_c(W, [((x, 1.43, 0.79), 0) for x in (-0.52, 0.52)] + [((x, 1.43, -0.90), 0) for x in (-0.45, 0, 0.45)] + [((s * 0.92, 1.43, zz), math.pi / 2) for s in (1, -1) for zz in (-0.38, 0.0, 0.34)], (0.28, 0.24, 0.16))
    bricks_c(W, [((s * (1.13 - 0.19 * y), y, zz), s * math.pi / 2) for s in (1, -1) for y, zz in ((0.80, 0.16), (0.68, -0.02), (0.44, -0.28), (0.36, 0.22))] + [((x, y, -1.085 + 0.172 * y), math.pi) for x, y in ((0.3, 0.8), (0.1, 0.68), (-0.3, 0.5), (-0.1, 0.36))], 0.24, 0.12, 0.03, seed=3)
    # cổng lò: vòm đồng, song sắt, lửa bên trong
    prism_c(rect_c(1.04, 0.5, 0, 0.86), 0.08, rect_c(0.86, 0.36, 0, 0.82), 1.30, W, False)
    prism_c(rect_c(0.98, 0.50, 0, 0.82), 1.28, rect_c(0.98, 0.50, 0, 0.82), 1.40, bronze)
    merlons_c(W, [((x, 1.50, 0.96), 0) for x in (-0.36, 0, 0.36)], (0.22, 0.22, 0.17))
    zf = 1.06
    slab_a(arch_a(0.52, 0.80, 6), (0, 0.22, zf), 0.02, lin("#ffe070"), lin("#ff4a10"), 1.0)
    for i in range(3):
        chunk_c(((i - 1) * 0.14, 0.60, zf + 0.05), (0.045, 0.74 if i == 1 else 0.66, 0.03), lambda q, n: lin("#2c1a2a"))
    for y in (0.44, 0.74):
        chunk_c((0, y, zf + 0.055), (0.48, 0.045, 0.03), lambda q, n: lin("#3a2434"))
    for i, a in enumerate(np.linspace(-1.5, 1.5, 7)):
        p = chunk_c((0, 0, 0), (0.17, 0.16, 0.18), lambda q, n: np.ones(3), taper=1.15)
        m = Euler((0, 0, -a), "XYZ").to_matrix()
        p["v"], p["vn"] = [m @ q + Vector((math.sin(a) * 0.33, 0.76 + math.cos(a) * 0.33, zf + 0.0)) for q in p["v"]], [m @ q for q in p["vn"]]
        p["vc"] = [np.clip(bronze(q, n) if i % 2 else W(q + Vector((0, 1, 0)), n), 0, 1) for q, n in zip(p["v"], p["vn"])]
    for s in (1, -1):
        chunk_c((s * 0.34, 0.46, zf + 0.0), (0.18, 0.52, 0.18), lambda q, n: W(q + Vector((0, 0.8, 0)), n))
    # bốn lô cốt sáu cạnh
    for x, zz, r, h, rh, wins in ((-0.98, 0.64, 0.43, 1.42, 0.66, (0.0, -1.05)), (0.98, 0.64, 0.43, 1.42, 0.66, (0.0, 1.05)), (-0.96, -0.76, 0.42, 1.95, 0.72, (-1.05, 0)), (0.96, -0.76, 0.42, 1.95, 0.72, (1.05, 0))):
        rot = (0, math.pi / 6, 0)
        turned_a((x, 0.06, zz), [(0, r * 1.30), (h * 0.62, r * 0.98), (h - 0.26, r * 0.92)], 6, W, 20, rot=rot)
        turned_a((x, 0.06, zz), [(h - 0.30, r * 0.95), (h - 0.12, r * 1.16), (h + 0.04, r * 1.16), (h + 0.04, r * 0.5)], 6, W, 20, rot=rot)
        turned_a((x, 0.06, zz), [(h * 0.40, r * 1.10), (h * 0.42, r * 1.16), (h * 0.50, r * 1.13), (h * 0.52, r * 1.03)], 6, bronze, 20, rot=rot)
        merlons_c(W, [(tuple(Vector((x, h + 0.16, zz)) + dir_c(k / 6 * TAU) * r * 0.90), k / 6 * TAU) for k in range(6)], (r * 0.56, 0.20, 0.13))
        turned_a((x, h + 0.08, zz), [(0, r * 0.72), (0.24, r * 0.72)], 6, lambda q, n, c: W.lo * 0.7, 20, rot=rot)
        facet_c((x, h + 0.28, zz), lambda t, r=r, rh=rh: (0.03 + r * 1.16 * (0.80 * (1 - t) + 0.20 * (1 - t) ** 3), rh * t), 6, 3, R0, R1, R2, B0, B1, thick=0.05, rib=0.030, k=(0.36, 0.92))
        horn_a([(x, h + 0.26 + rh, zz), (x, h + 0.42 + rh, zz), (x, h + 0.62 + rh, zz)], [0.07, 0.06, 0.004], 5, B0, B1)
        bricks_c(W, [(Vector((x, 0.06 + h * t, zz)) + dir_c(a) * r * (1.125 - 0.45 * t) + Vector((math.cos(a), 0, -math.sin(a))) * e, a) for a in (0, math.pi / 3, -math.pi / 3, math.pi) for t, e in ((0.13, 0.08), (0.24, -0.09))], 0.20, 0.11, 0.03, seed=int(x * 9 + zz * 5 + 30))
        for a in wins:
            pane_c(Vector((x, 0.06 + h * 0.70, zz)) + dir_c(a) * r * 0.80, 0.15, 0.26, a, *glass, depth=0.05)
    # tháp giữa sáu cạnh hai tầng, bụng lò đỏ rực
    z, rot = -0.15, (0, math.pi / 6, 0)
    turned_a((0, 0, z), [(1.28, 0.86), (2.02, 0.70), (2.14, 0.80), (2.26, 0.80)], 6, W, 20, rot=rot)
    turned_a((0, 0, z), [(1.30, 0.90), (1.40, 0.90), (1.44, 0.82)], 6, bronze, 20, rot=rot)
    facet_c((0, 2.22, z), lambda t: (0.52 + 0.50 * (1 - t) ** 1.2, 0.42 * t), 6, 2, C0, C1, C2, B0, B1, thick=0.05, rib=0.036, k=(0.3, 0.85))
    turned_a((0, 0, z), [(2.56, 0.56), (3.06, 0.47), (3.22, 0.60), (3.36, 0.60), (3.36, 0.3)], 6, W, 20, rot=rot)
    turned_a((0, 0, z), [(2.98, 0.475), (3.00, 0.54), (3.10, 0.54), (3.12, 0.50)], 6, bronze, 20, rot=rot)
    merlons_c(W, [(tuple(Vector((0, 3.46, z)) + dir_c(k / 6 * TAU) * 0.48), k / 6 * TAU) for k in range(6)], (0.28, 0.20, 0.13))
    for k in range(6):
        a = k / 6 * TAU
        pane_c(Vector((0, 1.78, z)) + dir_c(a) * 0.645, 0.24, 0.40, a, *glass, depth=0.05, cross=lin("#4a2030"))
        pane_c(Vector((0, 2.80, z)) + dir_c(a) * 0.435, 0.16, 0.26, a, *glass, depth=0.05)
    crown_c(3.34, 0.36, 4, B0, B1, wide=1.05)
    for k in range(4):
        # gai đồng ở vuốt
        d = dir_c((k + 0.5) / 4 * TAU)
        o = Vector((0, 3.80, z)) + d * 0.42
        horn_a([o, o + d * 0.14 + Vector((0, 0.05, 0)), o + d * 0.24 + Vector((0, 0.20, 0))], [0.045, 0.036, 0.004], 4, B0, B1)
    flag_c((-0.96, 2.90, -0.76), 0.66, F0, F1, 0.35, 0.50, 0.32, (B0, B1))
    flag_c((0.96, 2.90, -0.76), 0.66, F0, F1, 0.35, 0.50, 0.32, (B0, B1))
    # vũng dung nham giữa các lô cốt: nền dưới chân rực lên
    for a, q, sx, sz in ((math.pi / 2, 1.40, 0.16, 0.30), (-math.pi / 2, 1.40, 0.16, 0.30), (math.pi, 1.36, 0.42, 0.18)):
        o = dir_c(a) * q
        v = [o + Vector((math.sin(b) * sx * k, 0.17 + (0.012 if k < 1 else 0), math.cos(b) * sz * k)) for k in (1.22, 1.0, 0.55) for b in np.arange(9) / 9 * TAU] + [o + Vector((0, 0.185, 0))]
        f = [[r_ * 9 + i, r_ * 9 + (i + 1) % 9, r_ * 9 + 9 + (i + 1) % 9, r_ * 9 + 9 + i] for r_ in (0, 1) for i in range(9)] + [[18 + i, 18 + (i + 1) % 9, 27] for i in range(9)]
        add(R, "stone", v, f, [LV] * len(f)).update(glow=1.0, vn=[Vector((0, 1, 0))] * 28, vc=[LV_D * 0.35] * 9 + [LV] * 9 + [LV_HOT] * 10)
    # chậu lửa hai bên cổng
    for s in (1, -1):
        o = Vector((s * 0.66, 0.14, 1.22))
        turned_a(o, [(0, 0.09), (0.05, 0.05), (0.20, 0.05), (0.32, 0.13), (0.32, 0)], 6, bronze, 40)
        turned_a(o + Vector((0, 0.30, 0)), [(0, 0.10), (0.10, 0.115), (0.22, 0.06), (0.36, 0)], 6, lambda q, n, c: tri_a(lin("#fff2a0"), lin("#ffb02e"), lin("#ff4a10"), (q.y - 0.44) / 0.36), 80, 1.0)


MODELS = {
    "castle-valley": (castle_valley_c, 4.8),
    "castle-mist": (castle_mist_c, 4.8),
    "castle-lava": (castle_lava_c, 4.8),
    "gate-valley": (gate_boar_a, 3.3),
    "gate-mist": (gate_stag_a, 3.3),
    "gate-lava": (gate_b, 3.3),
    "cottage-a": (lambda: cottage_a(lin("#a3242a"), lin("#e8503a"), lin("#ffb07a"), "a"), 1.8),
    "cottage-b": (lambda: cottage_a(lin("#1d4fa8"), lin("#3a8fe6"), lin("#a6e6ff"), "b"), 1.8),
    "oak": (oak_a, 3.9),
    "well": (well_a, 1.4),
    "farm": (farm_a, 1.0),
    "shroom-a": (lambda: shroom_glow_a(lin("#4a22b0"), lin("#9a5cf0"), lin("#f0b8ff"), lin("#7ff0ff"), lin("#e8fbff"), "dome"), 1.9),
    "shroom-b": (lambda: shroom_glow_a(lin("#0b6c90"), lin("#1fc0b4"), lin("#d0ffc4"), lin("#f2ff8a"), lin("#fbffd8"), "bell"), 1.9),
    "ruin": (ruin_a, 2.3),
    "statue": (statue_a, 2.4),
    "lantern": (lantern_a, 1.5),
    "gnarl": (gnarl_a, 2.5),
    "boulder-valley": (lambda: boulder_a(lin("#5d6184"), lin("#a4acbc"), lin("#f0efe6"), lin("#2f7d34"), lin("#74bf3e"), lin("#def070"), "valley"), 0.8),
    "boulder-mist": (lambda: boulder_a(lin("#444c72"), lin("#8797bb"), lin("#dbe8fa"), GREEN0, GREEN1, GREEN2, "mist"), 0.8),
    "boulder-lava": (boulder_b, 0.8),
    "volcano": (volcano, 2.7),
    "basalt": (basalt, 1.4),
    "vent": (vent, 0.6),
    "bones": (bones, 1.0),
    "ember-tree": (ember_tree, 2.0),
    "shard-blue": (lambda: shard_a(lin("#1272d8"), lin("#3cc4f8"), lin("#eaffff"), lin("#62698a"), lin("#a9b2c6"), lin("#e8eef8"), BLUE_A, 3), 1.1),
    "shard-violet": (lambda: shard_a(lin("#5a22c8"), lin("#a865ff"), lin("#ffe6ff"), lin("#4c5578"), lin("#93a0c0"), lin("#dce6f8"), VIOLET_A, 8), 1.1),
    "shard-red": (lambda: shard_b(lin("#7d0c34"), lin("#f5263a"), lin("#ffa05e")), 1.1),
}

os.makedirs(OUT, exist_ok=True)
for name, (make, height) in MODELS.items():
    if ONLY and not any(name == o or (o.endswith("*") and name.startswith(o[:-1])) for o in ONLY):
        continue
    parts.clear()
    make()
    geo = save(os.path.join(OUT, name + ".glb"), name, parts, None, None, dict(height=height), reach=0.5, floor=0.42)
    if SHOTS:
        shoot(os.path.join(SHOTS, name), [(geo, {})], [("a", 0.5, 0.75), ("b", 0.2, 0.2)], 420, height * 1.5, (0, height * 0.42, 0))
