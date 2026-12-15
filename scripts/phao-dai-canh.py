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
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from phao_dai_blender import ball, block, column, cracked, crystal, lin, loft, lump, mix, paint, parts, plate, ramp, rock, save, shoot, tuft  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1 :]
OUT = ARGS[0]
SHOTS = ARGS[1] if len(ARGS) > 1 else None
ONLY = ARGS[2].split(",") if len(ARGS) > 2 else None
R = "root"
TAU = math.tau


GOLD, GOLD_HI = lin("#f0ab24"), lin("#ffe07a")
WOOD, WOOD_HI = lin("#7a4a28"), lin("#a8703c")
MOSS, MOSS_HI = lin("#5f9e38"), lin("#9ad04c")
WINDOW = lin("#ffd166")


def moss(c, rad, seed, rot=(0, 0, 0), lo=MOSS, hi=MOSS_HI):
    p = rock(R, c, rad, 12, seed, 0.015, rot=rot, base=lo, edge=hi, jitter=0.4, vary=0.2)
    return paint(p, lambda q, n, col: col * (0.75 + 0.4 * max(0, n.y)))


# ───────────── Lâu đài (ba sắc) ─────────────


def castle(wall, wall_hi, dark, roof, roof_hi, gem, gem_hi, flag):
    rng = random.Random(4)

    def bricks(x, z, r, y0, y1, n):
        # vài viên gạch nhô ra cho tường đỡ phẳng
        for _ in range(n):
            a, y = rng.uniform(0, TAU), rng.uniform(y0, y1)
            d = Vector((math.sin(a), 0, math.cos(a)))
            block(R, (x + d.x * r, y, z + d.z * r), (0.17, 0.085, 0.05), mix(wall, dark, rng.uniform(0.1, 0.45)), bevel=0, rot=(0, a, 0))

    def cone_roof(x, y, z, r, h, sides=10):
        rings = [(0, r * 1.18), (h * 0.06, r * 1.16), (h * 0.30, r * 0.80), (h * 0.62, r * 0.40), (h, 0.012)]
        column(R, (x, y, z), rings, sides, lambda q, n, c: mix(roof, roof_hi, (q.y - y) / h * 0.7 + (0.25 if int(math.atan2(q.x - x, q.z - z) / TAU * sides * 1.0 + 50) % 2 else 0)) * (1 if n.y > -0.3 else 0.5))
        column(R, (x, y - 0.02, z), [(0, r * 1.2), (0.045, r * 1.2)], sides, GOLD)
        ball(R, "stone", (x, y + h + 0.02, z), (0.05, 0.05, 0.05), GOLD, GOLD_HI, 7, 5)["smooth"] = 70

    def tower(x, z, r, h, roof_h, base=0.0, windows=(0,), bricks_n=8):
        column(R, (x, base, z), [(0, r * 1.2), (0.22, r * 1.1), (0.26, r), (h - 0.30, r * 0.94), (h - 0.16, r * 1.2), (h, r * 1.2)], 12, ramp(dark, wall_hi, base - 0.3, base + h * 0.75), smooth=40)
        for k in range(8):
            a = (k + 0.5) / 8 * TAU
            block(R, (x + math.sin(a) * r * 1.1, base + h + 0.05, z + math.cos(a) * r * 1.1), (r * 0.46, 0.14, r * 0.26), wall_hi, bevel=0, rot=(0, a, 0))
        column(R, (x, base + h - 0.02, z), [(0, r * 0.9), (0.22, r * 0.9)], 10, wall * 0.8)
        cone_roof(x, base + h + 0.18, z, r, roof_h)
        for a in windows:
            for hh in ((0.45, 0.72) if h > 1.8 else (0.55,)):
                d = Vector((math.sin(a), 0, math.cos(a)))
                y = base + h * hh
                block(R, (x + d.x * r * 0.97, y, z + d.z * r * 0.97), (0.17, 0.30, 0.07), dark * 0.8, bevel=0, rot=(0, a, 0))
                block(R, (x + d.x * (r * 0.97 + 0.03), y, z + d.z * (r * 0.97 + 0.03)), (0.10, 0.21, 0.04), WINDOW, bevel=0, rot=(0, a, 0), glow=1.0)
        bricks(x, z, r * 0.98, base + 0.35, base + h - 0.45, bricks_n)

    # nền đá + bậc thềm
    rock(R, (0, 0.02, -0.02), (1.62, 0.26, 1.5), 26, 3, 0.03, base=dark, edge=mix(dark, wall, 0.6), flat_y=0.0)
    for k in range(3):
        block(R, (0, 0.26 - k * 0.085, 1.18 + k * 0.15), (0.95 + k * 0.1, 0.09, 0.2), wall_hi if k % 2 else wall, bevel=0.015)
    # khối giữa
    block(R, (0, 0.95, -0.02), (1.75, 1.55, 1.55), wall, wall_hi, 0.03, taper=0.96)
    block(R, (0, 1.75, -0.02), (1.84, 0.12, 1.64), GOLD, GOLD_HI, 0.02)
    for i in range(6):
        for (x, z, ry) in ((-0.8 + i * 0.32, 0.76, 0), (-0.8 + i * 0.32, -0.80, 0), (0.86, -0.75 + i * 0.29, math.pi / 2), (-0.86, -0.75 + i * 0.29, math.pi / 2)):
            block(R, (x, 1.88, z), (0.19, 0.17, 0.13), wall_hi, bevel=0, rot=(0, ry, 0))
    for _ in range(22):
        s = rng.choice((0, 1, 2))
        y = rng.uniform(0.45, 1.6)
        t = rng.uniform(-0.75, 0.75)
        c = ((t, y, 0.765) if abs(t) > 0.45 or y > 1.35 else (0.6, y, 0.765)) if s == 0 else ((0.865, y, t * 0.9) if s == 1 else (-0.865, y, t * 0.9))
        block(R, c, (0.2, 0.1, 0.05), mix(wall, dark, rng.uniform(0.1, 0.45)), bevel=0, rot=(0, 0 if s == 0 else math.pi / 2, 0))
    # cổng: vòm, cửa gỗ đai vàng, khiên pha lê
    for a in np.linspace(-1.25, 1.25, 9):
        block(R, (math.sin(a) * 0.43, 0.83 + math.cos(a) * 0.43 - 0.06, 0.80), (0.17, 0.15, 0.16), wall_hi, bevel=0.02, rot=(0, 0, -a))
    for s in (1, -1):
        block(R, (s * 0.42, 0.50, 0.80), (0.16, 0.62, 0.16), wall_hi, bevel=0.02)
        block(R, (s * 0.165, 0.60, 0.765), (0.32, 0.80, 0.07), WOOD, WOOD_HI, 0.015)
        for y in (0.42, 0.78):
            block(R, (s * 0.165, y, 0.81), (0.32, 0.06, 0.03), GOLD, GOLD_HI, 0)
    ball(R, "stone", (0, 0.98, 0.765), (0.32, 0.2, 0.05), WOOD, WOOD_HI, 10, 4)
    for s in (1, -1):
        plate(R, [(s * 0.60, 1.55, 0.82), (s * 0.82, 1.55, 0.82), (s * 0.82, 0.86, 0.82), (s * 0.71, 0.74, 0.82), (s * 0.60, 0.86, 0.82)], 0.03, flag, smooth=0)
        block(R, (s * 0.71, 1.57, 0.82), (0.28, 0.05, 0.06), GOLD, GOLD_HI, 0)
        ball(R, "stone", (s * 0.71, 1.22, 0.845), (0.065, 0.09, 0.03), GOLD, GOLD_HI, 6, 4)
    # bốn tháp góc cao thấp khác nhau
    tower(-0.98, 0.70, 0.34, 1.95, 0.95, windows=(0, -1.2))
    tower(0.98, 0.70, 0.34, 2.15, 1.0, windows=(0, 1.2))
    tower(-0.98, -0.78, 0.36, 2.6, 1.1, windows=(-1.57, 0.5))
    tower(0.98, -0.78, 0.32, 2.35, 1.0, windows=(1.57,))
    # tháp chính, đỉnh là pha lê thay cho mái
    column(R, (0, 1.75, -0.15), [(0, 0.66), (0.12, 0.60), (1.35, 0.54), (1.50, 0.70), (1.64, 0.70)], 12, ramp(dark, wall_hi, 1.3, 2.9), smooth=40)
    bricks(0, -0.15, 0.565, 2.1, 3.0, 10)
    for k in range(8):
        a = (k + 0.5) / 8 * TAU
        block(R, (math.sin(a) * 0.64, 3.46, -0.15 + math.cos(a) * 0.64), (0.25, 0.16, 0.13), wall_hi, bevel=0.02, rot=(0, a, 0))
    for a in (0, 1.3, -1.3):
        d = Vector((math.sin(a), 0, math.cos(a)))
        block(R, (d.x * 0.56, 2.55, -0.15 + d.z * 0.56), (0.26, 0.5, 0.08), dark * 0.8, bevel=0.02, rot=(0, a, 0))
        block(R, (d.x * 0.595, 2.55, -0.15 + d.z * 0.595), (0.16, 0.38, 0.05), WINDOW, bevel=0, rot=(0, a, 0), glow=1.0)
    column(R, (0, 3.36, -0.15), [(0, 0.42), (0.18, 0.36), (0.34, 0.20)], 8, GOLD)
    # bốn càng vàng ôm viên pha lê
    for k in range(4):
        a = (k + 0.5) / 4 * TAU
        d = Vector((math.sin(a), 0, math.cos(a)))
        o = Vector((0, 3.55, -0.15))
        loft(R, [o + d * 0.2, o + d * 0.38 + Vector((0, 0.25, 0)), o + d * 0.36 + Vector((0, 0.60, 0)), o + d * 0.22 + Vector((0, 0.82, 0))], [0.06, 0.055, 0.04, 0.008], 5, ramp(GOLD, GOLD_HI, 3.5, 4.3), smooth=40)
    crystal((0, 4.18, -0.15), 0.27, 0.62, gem, gem_hi, 1.0)
    for (x, y, z) in ((-0.98, 2.6 + 1.28, -0.78), (0.98, 2.15 + 1.18, 0.70)):
        loft(R, [(x, y, z), (x, y + 0.45, z)], [0.015, 0.012], 5, WOOD)
        plate(R, [(x, y + 0.45, z), (x + 0.18, y + 0.42, z + 0.03), (x + 0.36, y + 0.34, z - 0.02), (x + 0.17, y + 0.27, z + 0.02), (x, y + 0.24, z)], 0.02, flag)


# ───────────── Cổng quái ─────────────


def gate(base, hi, dark, spike, spike_hi, eye, eye_hot, style):
    """Miệng quỷ: hai cột cong như nanh, mặt quỷ có sừng phía trên. Lỗ cổng rộng 1,5, cao 1,9"""
    for s in (1, -1):
        for k, (y, r) in enumerate(((0.18, 0.36), (0.56, 0.31), (0.94, 0.29), (1.30, 0.28), (1.62, 0.27))):
            x = 0.98 + 0.13 * math.sin(k / 4 * math.pi)
            p = rock(R, (s * (x - 0.20 * (k == 4)), y + 0.08 * (k == 4), 0.02 * (k % 2)), (r, 0.25 + 0.04 * (k == 4), r * 0.95), 16, 10 * k + s + 5, 0.022, base=base * (0.86 + 0.06 * k), edge=hi, flat_y=0.0 if k == 0 else None)
            if style == "lava" and k in (1, 2, 3):
                cracked(R, p, [((s * 0.3, 0.2, 1), [((s * x, y, 0), [(-0.12, 0.16), (0.02, 0.03), (-0.04, -0.06), (0.10, -0.18)], 1.0)])], 0.06, eye, eye_hot)
        # gai chĩa ra ngoài
        for y, L in ((0.5, 0.42), (0.98, 0.5), (1.42, 0.44)):
            tuft(R, (s * 1.2, y, 0), (s * (1.22 + L), y + L * 0.8, 0.02), 0.10, 0.09, spike, spike_hi, bend=(s * 0.05, -0.05, 0))
        rock(R, (s * 1.28, 0.12, 0.22), (0.22, 0.18, 0.2), 12, 70 + s, 0.018, base=dark, edge=base, flat_y=0.0)
        rock(R, (s * 1.12, 0.1, -0.3), (0.26, 0.2, 0.2), 12, 74 + s, 0.018, base=dark, edge=base, flat_y=0.0)
        # sừng lớn
        loft(R, [(s * 0.62, 2.10, 0), (s * 0.95, 2.28, 0.02), (s * 1.20, 2.58, 0.06), (s * 1.16, 2.95, 0.14), (s * 0.98, 3.18, 0.22)], [0.2, 0.18, 0.14, 0.08, 0.008], 8, lambda q, n, c: mix(spike, spike_hi, (q.y - 2.1) / 1.0) * (0.9 + 0.2 * n.y), smooth=30)
    # mặt quỷ
    face = rock(R, (0, 2.06, 0.06), (0.80, 0.42, 0.40), 24, 33, 0.026, base=base, edge=hi)
    rock(R, (0, 2.30, 0.10), (0.62, 0.2, 0.36), 14, 35, 0.02, base=base * 0.9, edge=hi)
    for s in (1, -1):
        plate(R, [(s * 0.10, 2.02, 0.475), (s * 0.30, 1.99, 0.455), (s * 0.48, 2.14, 0.37), (s * 0.30, 2.13, 0.45)][::s], 0.05, eye_hot, eye, glow=1.0)
        tuft(R, (s * 0.05, 2.12, 0.47), (s * 0.60, 2.34, 0.34), 0.085, 0.07, dark, base, normal=(0, 0.4, 1))
    tuft(R, (0, 2.42, 0.15), (0, 2.88, 0.22), 0.12, 0.10, spike, spike_hi, normal=(0, 0, 1))
    # hàm răng chĩa xuống lỗ cổng
    for i in range(6):
        x = -0.55 + i * 0.22
        tuft(R, (x, 1.80, 0.26), (x * 0.96, 1.80 - (0.34 if i in (1, 4) else 0.22), 0.30), 0.065, 0.06, spike_hi, lin("#fff6e0"), normal=(0, 0, 1))
    if style == "mist":
        moss((-0.35, 2.48, 0.05), (0.36, 0.08, 0.3), 80, (0, 0, 0.12))
        moss((1.05, 1.86, 0.02), (0.26, 0.07, 0.24), 81, (0, 0, -0.3))
        moss((-1.1, 1.1, 0.16), (0.2, 0.07, 0.16), 82, (0, 0, 0.4))
    if style == "valley":
        # dây gai quấn quanh cột
        for s in (1, -1):
            path = [(s * (1.02 + 0.33 * math.cos(t * 1.9 + s)), 0.1 + t * 0.36, 0.34 * math.sin(t * 1.9 + s)) for t in np.linspace(0, 4.6, 14)]
            loft(R, path, [0.07 - 0.003 * i for i in range(14)], 6, ramp(lin("#3f5a2a"), lin("#6f9a3c"), 0, 2), smooth=60)
            for i in (3, 6, 9, 11):
                p = Vector(path[i])
                d = (p - Vector((s * 1.02, p.y, 0))).normalized()
                tuft(R, p, p + d * 0.2 + Vector((0, 0.08, 0)), 0.04, 0.04, lin("#5a7a34"), lin("#d4e08a"))
        for x, z, h, t in ((1.5, 0.3, 0.3, (0.3, 0.1)), (-1.45, 0.34, 0.36, (-0.3, 0.2)), (-1.66, 0.1, 0.22, (-0.5, 0))):
            crystal((x, h * 0.7, z), h * 0.36, h, eye, eye_hot, 0.8, t)
    if style == "lava":
        cracked(R, face, [((0, 0.6, 1), [((0, 2.1, 0), [(-0.03, 0.30), (0.05, 0.18), (-0.02, 0.08)], 1.0)])], 0.07, eye, eye_hot)


# ───────────── Thung lũng ─────────────


def cottage(roof, roof_hi):
    wall, wall_hi = lin("#f1dcb0"), lin("#fff4d8")
    stone = lin("#9a9388")
    for i, (x, z, sx, sz) in enumerate(((0, 0.5, 1.24, 0.12), (0, -0.5, 1.24, 0.12), (0.58, 0, 0.12, 1.0), (-0.58, 0, 0.12, 1.0))):
        block(R, (x, 0.12, z), (sx, 0.26, sz), stone, bevel=0.03)
    block(R, (0, 0.46, 0), (1.12, 0.62, 0.96), wall, wall_hi, 0.02)
    # đầu hồi
    for z in (0.47, -0.47):
        plate(R, [(-0.54, 0.76, z), (0.54, 0.76, z), (0, 1.28, z)], 0.05, wall_hi)
    for x in (-0.55, 0.55):
        for z in (0.47, -0.47):
            block(R, (x, 0.48, z), (0.11, 0.66, 0.11), WOOD, WOOD_HI, 0.015)
    for a, x in ((0.62, -0.27), (-0.62, 0.27)):
        block(R, (x, 0.98, 0.505), (0.66, 0.07, 0.05), WOOD, WOOD_HI, 0.01, rot=(0, 0, -a if x > 0 else a) if False else (0, 0, math.copysign(0.76, -x)))
    block(R, (0, 0.78, 0.505), (1.18, 0.08, 0.06), WOOD, WOOD_HI, 0.01)
    # mái: ba lớp ngói chồng, hơi cong
    for s in (1, -1):
        for k in range(4):
            t = k / 4
            x, y = s * (0.80 - 0.205 * k), 0.70 + 0.20 * k + 0.02 * k * k * 0.3
            block(R, (x, y, 0), (0.34, 0.075, 1.36 - 0.04 * k), mix(roof, roof_hi, 0.15 + t * 0.6), mix(roof, roof_hi, 0.6 + t * 0.4), 0.02, rot=(0, 0, -s * 0.80))
    block(R, (0, 1.43, 0), (0.16, 0.12, 1.34), mix(roof, roof_hi, 0.8), roof_hi, 0.03)
    block(R, (0.36, 1.32, -0.2), (0.22, 0.56, 0.22), stone, bevel=0.025)
    block(R, (0.36, 1.62, -0.2), (0.29, 0.09, 0.29), stone * 1.2, bevel=0.02)
    # cửa, cửa sổ sáng đèn, bồn hoa
    block(R, (-0.2, 0.42, 0.50), (0.32, 0.54, 0.06), WOOD * 0.8, WOOD, 0.015)
    ball(R, "stone", (-0.10, 0.42, 0.54), (0.025, 0.025, 0.02), GOLD, GOLD_HI, 5, 3)
    block(R, (-0.2, 0.06, 0.64), (0.42, 0.1, 0.22), stone * 1.15, bevel=0.02)
    for c, ry in (((0.27, 0.52, 0.49), 0), ((0.57, 0.52, 0), math.pi / 2), ((-0.57, 0.52, 0), math.pi / 2)):
        block(R, c, (0.30, 0.28, 0.06), WOOD, WOOD_HI, 0.012, rot=(0, ry, 0))
        block(R, c, (0.21, 0.19, 0.09), WINDOW, bevel=0, rot=(0, ry, 0), glow=0.9)
    block(R, (0.27, 0.33, 0.55), (0.34, 0.08, 0.11), WOOD, WOOD_HI, 0.012)
    for i, c in enumerate(("#ff6f91", "#ffd23f", "#ff6f91", "#ffffff")):
        ball(R, "stone", (0.15 + i * 0.08, 0.40, 0.56), (0.045, 0.045, 0.045), lin(c), lin(c), 6, 4)


def oak():
    """Cổ thụ có nhà trên cây"""
    bark, bark_hi = lin("#6a432a"), lin("#a06f42")
    L0, L1, L2 = lin("#2c8436"), lin("#6cc046"), lin("#c6ea5c")
    loft(R, [(0, 0, 0), (0, 0.2, 0), (0.03, 0.7, 0), (-0.02, 1.25, 0), (0, 1.75, 0)], [0.46, 0.34, 0.27, 0.28, 0.34], 10, ramp(bark, bark_hi, 0, 1.8), smooth=60, up=(0, 0, 1))
    for k in range(6):
        a = k / 6 * TAU + 0.3
        d = Vector((math.sin(a), 0, math.cos(a)))
        loft(R, [d * 0.22 + Vector((0, 0.32, 0)), d * 0.48 + Vector((0, 0.12, 0)), d * 0.80 + Vector((0, 0.0, 0))], [0.13, 0.11, 0.03], 6, ramp(bark, bark_hi, 0, 0.5), smooth=60)
    for a, L in ((1.2, 0.8), (-1.5, 0.85), (2.9, 0.7)):
        d = Vector((math.sin(a), 0, math.cos(a)))
        loft(R, [Vector((0, 1.35, 0)), d * L * 0.6 + Vector((0, 1.62, 0)), d * L + Vector((0, 2.0, 0))], [0.15, 0.11, 0.07], 6, ramp(bark, bark_hi, 1, 2), smooth=60)
    for i, (x, y, z, r) in enumerate(((0.95, 2.25, 0.15, 0.62), (-1.0, 2.3, 0.0, 0.66), (0.15, 2.3, -0.9, 0.70), (-0.45, 2.75, -0.45, 0.72), (0.55, 2.85, -0.35, 0.74), (0.0, 3.25, -0.2, 0.66), (-0.62, 2.45, 0.62, 0.46), (0.68, 2.5, 0.72, 0.44))):
        lump(R, (x, y, z), (r, r * 0.78, r), mix(L0, L1, (y - 2.2) * 0.8), mix(L1, L2, (y - 2.1) * 0.9), 40 + i, 11, 7)
    # chòi gỗ
    block(R, (0, 1.36, 0.52), (1.0, 0.08, 0.72), WOOD, WOOD_HI, 0.015)
    block(R, (0, 1.68, 0.46), (0.66, 0.56, 0.48), lin("#c98f52"), lin("#e6b878"), 0.02)
    for s in (1, -1):
        block(R, (s * 0.2, 2.07, 0.46), (0.60, 0.07, 0.72), lin("#c8452f"), lin("#f57d5c"), 0.015, rot=(0, 0, -s * 0.62))
        block(R, (s * 0.46, 1.53, 0.84), (0.05, 0.28, 0.05), WOOD, WOOD_HI, 0.01)
    block(R, (0, 1.62, 0.84), (0.96, 0.05, 0.05), WOOD, WOOD_HI, 0.01)
    block(R, (0.12, 1.70, 0.70), (0.22, 0.22, 0.04), WINDOW, bevel=0, glow=1.0)
    block(R, (-0.17, 1.64, 0.70), (0.2, 0.42, 0.04), WOOD * 0.7, WOOD, 0.01)
    for s in (0.09, -0.09):
        block(R, (s - 0.3, 0.68, 0.95), (0.04, 1.38, 0.04), WOOD, WOOD_HI, 0.008, rot=(-0.1, 0, 0))
    for k in range(6):
        block(R, (-0.3, 0.16 + k * 0.22, 1.0 - k * 0.022), (0.22, 0.035, 0.05), WOOD_HI, bevel=0.008)
    for x, y, z in ((0.95, 1.55, 0.3), (-0.92, 1.6, 0.35)):
        loft(R, [(x, y + 0.45, z), (x, y + 0.08, z)], [0.008, 0.008], 4, WOOD)
        ball(R, "stone", (x, y, z), (0.085, 0.1, 0.085), WINDOW, lin("#fff3c0"), 8, 5)["glow"] = 1.0


def well():
    st, sh = lin("#a39c92"), lin("#cfc8bc")
    for k in range(12):
        for j in range(3):
            a = (k + j * 0.5) / 12 * TAU
            block(R, (math.sin(a) * 0.36, 0.09 + j * 0.15, math.cos(a) * 0.36), (0.2, 0.145, 0.15), mix(st, sh, ((k * 7 + j * 3) % 5) / 5), bevel=0.02, rot=(0, a, 0))
    column(R, (0, 0.2, 0), [(0, 0.3), (0.1, 0.3)], 12, lin("#2f9fd8"))
    for s in (1, -1):
        block(R, (s * 0.36, 0.78, 0), (0.07, 0.85, 0.07), WOOD, WOOD_HI, 0.012)
        for k in range(2):
            block(R, (s * (0.30 - 0.22 * k), 1.16 + 0.14 * k, 0), (0.32, 0.055, 0.74), mix(lin("#2f6fb8"), lin("#6cc0f4"), k * 0.5), bevel=0.015, rot=(0, 0, -s * 0.6))
    loft(R, [(-0.4, 0.86, 0), (0.46, 0.86, 0)], [0.045, 0.045], 6, WOOD_HI)
    loft(R, [(0.05, 0.86, 0), (0.05, 0.6, 0)], [0.012, 0.012], 4, WOOD_HI)
    column(R, (0.05, 0.46, 0), [(0, 0.075), (0.15, 0.095)], 8, WOOD)


def farm():
    """Luống rau: bắp cải, bí ngô, hàng rào thấp"""
    soil, soil_hi = lin("#8a5a34"), lin("#b37c4a")
    for k in range(3):
        block(R, (-0.5 + k * 0.5, 0.05, 0), (0.36, 0.12, 1.5), soil, soil_hi, 0.045)
        for j in range(4):
            x, z = -0.5 + k * 0.5, -0.56 + j * 0.37
            if k == 1:
                p = lump(R, (x, 0.19, z), (0.14, 0.11, 0.14), lin("#d9641c"), lin("#ffab45"), j, 9, 5, 0.1)
                loft(R, [(x, 0.26, z), (x + 0.02, 0.36, z)], [0.022, 0.015], 4, lin("#5a8a34"))
            else:
                for q in range(5):
                    a = q / 5 * TAU + j
                    tuft(R, (x, 0.1, z), (x + math.sin(a) * 0.19, 0.26, z + math.cos(a) * 0.19), 0.085, 0.02, lin("#3f9a3c"), lin("#a8e060"), normal=(0, 1, 0))
                lump(R, (x, 0.2, z), (0.10, 0.095, 0.10), lin("#7fca4e"), lin("#d8f59a"), j + 9, 8, 5, 0.08)
    for s in (1, -1):
        for j in range(5):
            block(R, (s * 0.86, 0.17, -0.8 + j * 0.4), (0.07, 0.36, 0.07), WOOD_HI, bevel=0.015)
        block(R, (s * 0.86, 0.24, 0), (0.04, 0.06, 1.7), WOOD, WOOD_HI, 0.01)


# ───────────── Đèo sương ─────────────


def shroom(cap, cap_hi, spot, stem=lin("#d8d4ee")):
    """Cụm nấm khổng lồ phát sáng"""
    for x, z, h, r, lean in ((0, 0, 1.45, 0.66, 0.08), (0.62, 0.28, 0.80, 0.40, 0.22), (-0.50, 0.36, 0.55, 0.30, -0.2)):
        top = Vector((x + lean, h, z))
        loft(R, [(x, 0, z), (x + lean * 0.2, h * 0.3, z), (x + lean * 0.7, h * 0.7, z), top], [r * 0.34, r * 0.24, r * 0.2, r * 0.24], 8, ramp(stem * 0.65, stem, 0, h), smooth=60, up=(0, 0, 1))
        prof = [(-0.10, 0.96), (-0.02, 1.0), (0.16, 0.95), (0.36, 0.76), (0.50, 0.46), (0.57, 0.05)]
        column(R, top, [(y * r, k * r) for y, k in prof], 12, lambda q, n, c: mix(cap, cap_hi, (q.y - top.y) / (r * 0.55)) if n.y > -0.2 else spot * 0.8, smooth=60)
        column(R, top - Vector((0, 0.1 * r, 0)), [(-0.02, 0.88 * r), (0.01, 0.90 * r)], 12, spot, glow=0.8)
        rng = random.Random(int(h * 100))
        for k in range(7 if r > 0.5 else 4):
            a = k / (7 if r > 0.5 else 4) * TAU + rng.random()
            t = rng.uniform(0.35, 0.8)
            y = r * (0.57 - 0.5 * t ** 2.2)
            c = top + Vector((math.sin(a) * t * r, y, math.cos(a) * t * r))
            s = r * rng.uniform(0.09, 0.15)
            ball(R, "stone", c, (s, s * 0.6, s), spot, lin("#ffffff"), 7, 4)["glow"] = 1.0


def ruin():
    """Cột đền cổ đổ nát"""
    st, sh, dk = lin("#8d97ab"), lin("#c3ccdb"), lin("#667086")
    block(R, (0, 0.07, 0), (2.1, 0.16, 1.0), dk, st, 0.03)
    block(R, (0.05, 0.20, 0), (1.85, 0.12, 0.8), st, sh, 0.03)
    for i, (x, h) in enumerate(((-0.65, 1.75), (0.1, 1.75), (0.75, 0.85))):
        block(R, (x, 0.32, 0), (0.46, 0.13, 0.46), st, sh, 0.02)
        n = int(h / 0.36)
        for k in range(n):
            column(R, (x + 0.012 * ((k * 5) % 3 - 1), 0.38 + k * 0.36, 0), [(0, 0.175), (0.03, 0.19), (0.32, 0.18), (0.35, 0.165)], 9, mix(st, sh, (k % 3) * 0.3), turn=k * 0.2)
        if h > 1:
            block(R, (x, 0.38 + n * 0.36 + 0.06, 0), (0.5, 0.14, 0.5), st, sh, 0.025)
    block(R, (-0.28, 2.0, 0), (1.35, 0.22, 0.46), st, sh, 0.03, rot=(0, 0, 0.02))
    block(R, (-0.6, 2.2, 0), (0.55, 0.18, 0.4), dk, st, 0.03, rot=(0, 0, -0.06))
    # mảnh cột đổ
    loft(R, [(0.55, 0.16, 0.75), (1.15, 0.16, 0.62)], [0.17, 0.17], 9, mix(st, sh, 0.4))
    rock(R, (-0.5, 0.1, 0.72), (0.2, 0.14, 0.17), 12, 5, 0.015, base=st, edge=sh, flat_y=0)
    moss((-0.35, 2.13, 0.02), (0.42, 0.05, 0.24), 3, (0, 0, 0.02))
    moss((0.75, 1.13, 0.0), (0.2, 0.06, 0.2), 4)
    moss((0.5, 0.27, 0.22), (0.3, 0.04, 0.16), 6)
    for x, y in ((-0.1, 1.9), (-0.62, 1.88), (0.28, 1.9)):
        loft(R, [(x, y, 0.24), (x + 0.03, y - 0.25, 0.27), (x - 0.02, y - 0.5, 0.25)], [0.03, 0.035, 0.008], 4, MOSS)
    # chữ cổ phát sáng
    for x in (-0.65, 0.1):
        block(R, (x, 0.95, 0.185), (0.05, 0.2, 0.02), lin("#5ff0e0"), bevel=0, glow=1.0)
        block(R, (x, 0.95, 0.185), (0.13, 0.045, 0.02), lin("#5ff0e0"), bevel=0, glow=1.0)


def statue():
    """Đầu tượng đá canh đèo, nửa chìm trong đất"""
    st, sh, dk = lin("#8791a6"), lin("#b9c3d4"), lin("#5d667b")
    rock(R, (0, 0.05, 0), (1.0, 0.22, 0.85), 18, 2, 0.02, base=dk, edge=st, flat_y=0)
    rock(R, (0, 1.05, -0.05), (0.72, 1.05, 0.62), 26, 7, 0.03, base=st, edge=sh)
    rock(R, (0, 1.58, 0.40), (0.66, 0.17, 0.28), 14, 8, 0.025, rot=(0.15, 0, 0), base=st * 0.92, edge=sh)
    block(R, (0, 1.16, 0.60), (0.22, 0.62, 0.26), st, sh, 0.04, taper=0.7)
    rock(R, (0, 0.66, 0.42), (0.42, 0.10, 0.2), 14, 9, 0.02, base=st, edge=sh)
    rock(R, (0, 0.46, 0.40), (0.40, 0.11, 0.2), 14, 10, 0.02, base=st * 0.95, edge=sh)
    for s in (1, -1):
        block(R, (s * 0.29, 1.34, 0.50), (0.3, 0.2, 0.08), dk * 0.35, dk * 0.35, 0.02)
        ball(R, "stone", (s * 0.29, 1.33, 0.53), (0.10, 0.065, 0.05), lin("#42e6dc"), lin("#e2fffb"), 8, 5)["glow"] = 1.0
        rock(R, (s * 0.74, 1.15, 0.02), (0.13, 0.36, 0.2), 12, 11 + s, 0.02, base=st * 0.95, edge=sh)
        block(R, (s * 0.46, 1.0, 0.42), (0.12, 0.05, 0.12), dk, bevel=0.01)
    # mũ miện đá + rêu
    for k in range(5):
        a = (k - 2) * 0.5
        block(R, (math.sin(a) * 0.5, 2.08 - abs(k - 2) * 0.05, math.cos(a) * 0.3 - 0.05), (0.2, 0.42 - abs(k - 2) * 0.06, 0.14), st, sh, 0.03, rot=(0, a, 0), taper=0.75)
    moss((0.05, 1.98, -0.28), (0.52, 0.17, 0.34), 12)
    moss((0.5, 1.72, 0.36), (0.2, 0.06, 0.2), 13, (0.2, 0, -0.3))
    moss((-0.72, 1.5, 0.05), (0.16, 0.06, 0.2), 14, (0, 0, 0.4))


def lantern():
    st, sh = lin("#8d97ab"), lin("#c3ccdb")
    block(R, (0, 0.07, 0), (0.5, 0.15, 0.5), st * 0.8, st, 0.025)
    column(R, (0, 0.14, 0), [(0, 0.14), (0.1, 0.095), (0.5, 0.095), (0.58, 0.2), (0.64, 0.2)], 6, ramp(st, sh, 0, 0.8))
    block(R, (0, 0.92, 0), (0.24, 0.27, 0.24), lin("#7df7e6"), bevel=0, glow=1.0)
    for x in (0.14, -0.14):
        for z in (0.14, -0.14):
            block(R, (x, 0.92, z), (0.06, 0.3, 0.06), st, sh, 0.01)
    column(R, (0, 1.06, 0), [(0, 0.36), (0.05, 0.36), (0.14, 0.2), (0.26, 0.07), (0.34, 0.07), (0.42, 0.01)], 4, lambda q, n, c: mix(st, sh, n.y + 0.2), turn=0)
    moss((0.06, 1.2, 0.06), (0.16, 0.04, 0.16), 3)


def gnarl():
    """Cây cổ thụ khẳng khiu, lá xanh ngọc rủ"""
    bk, bh = lin("#4b4560"), lin("#7c7398")
    L0, L1 = lin("#2f8f8c"), lin("#9ff0cf")
    trunk = [(0, 0, 0), (0.1, 0.35, 0.03), (-0.08, 0.8, 0), (0.12, 1.25, -0.04), (0.02, 1.6, 0)]
    loft(R, trunk, [0.25, 0.16, 0.14, 0.12, 0.09], 8, ramp(bk, bh, 0, 1.6), smooth=60, up=(0, 0, 1))
    for k in range(4):
        a = k / 4 * TAU + 0.5
        d = Vector((math.sin(a), 0, math.cos(a)))
        loft(R, [d * 0.12 + Vector((0, 0.2, 0)), d * 0.32 + Vector((0, 0.06, 0)), d * 0.5], [0.08, 0.06, 0.02], 5, bk, smooth=60)
    for i, (x, y, z, r) in enumerate(((0.55, 1.65, 0.1, 0.40), (-0.52, 1.75, -0.05, 0.44), (0.05, 2.05, -0.1, 0.48), (0.1, 1.7, 0.45, 0.32))):
        loft(R, [(0.06, 1.2, 0), (x * 0.6, y - 0.2, z * 0.6), (x, y, z)], [0.08, 0.055, 0.03], 5, bh, smooth=60)
        lump(R, (x, y, z), (r, r * 0.6, r), L0, L1, 20 + i, 10, 6)
        for k in range(5):
            a = k / 5 * TAU + i
            p = Vector((x + math.sin(a) * r * 0.8, y - 0.1, z + math.cos(a) * r * 0.8))
            tuft(R, p, p + Vector((math.sin(a) * 0.05, -0.36 - 0.06 * (k % 3), math.cos(a) * 0.05)), 0.055, 0.03, mix(L0, L1, 0.3), L1, normal=(math.sin(a), 0, math.cos(a)))


def boulder(base, edge, dark, top=None, glow=None):
    a = rock(R, (0, 0.24, 0), (0.46, 0.40, 0.40), 20, 4, 0.02, base=base, edge=edge, flat_y=0)
    rock(R, (0.42, 0.13, 0.16), (0.24, 0.22, 0.22), 14, 5, 0.016, base=mix(base, dark, 0.4), edge=edge, flat_y=0)
    rock(R, (-0.36, 0.10, 0.24), (0.17, 0.15, 0.16), 12, 6, 0.014, base=base, edge=edge, flat_y=0)
    if top is not None:
        moss((-0.02, 0.57, -0.02), (0.32, 0.13, 0.28), 7, (0, 0, 0.1), top, top * 1.35)
    if glow is not None:
        cracked(R, a, [((0.2, 0.8, 1), [((0, 0.3, 0), [(-0.2, 0.2), (-0.05, 0.05), (0.04, 0.1), (0.14, -0.15)], 1.0), ((0, 0.3, 0), [(-0.05, 0.05), (-0.1, -0.14)], 0.8)])], 0.05, *glow)


# ───────────── Cầu dung nham ─────────────
BAS, BAS_HI, BAS_D = lin("#57495a"), lin("#8b7688"), lin("#352b3a")
LV, LV_HOT = lin("#ff5410"), lin("#ffd24a")


def volcano():
    rng = random.Random(8)
    seg = 14
    prof = [(0, 1.95), (0.35, 1.62), (0.95, 1.18), (1.6, 0.86), (2.15, 0.68), (2.3, 0.60)]
    cone = column(R, (0, 0, 0), prof, seg, BAS)
    jig = {}
    for i, q in enumerate(cone["v"]):
        k = jig.setdefault(i, rng.uniform(0.88, 1.12))
        up = rng.uniform(-0.1, 0.12) if q.y > 0.1 else 0
        cone["v"][i] = Vector((q.x * k, max(0, q.y + up), q.z * k))
    paint(cone, lambda q, n, c: mix(BAS_D, BAS_HI, q.y / 2.6 + 0.15 * n.y) * rng.uniform(0.88, 1.12))
    column(R, (0, 2.12, 0), [(0, 0.5), (0.06, 0.56)], 12, LV_HOT, glow=1.0)
    for k in range(9):
        a = k / 9 * TAU
        rock(R, (math.sin(a) * 0.62, 2.28 + 0.05 * math.sin(k * 2.1), math.cos(a) * 0.62), (0.2, 0.17, 0.17), 11, 40 + k, 0.018, base=BAS, edge=BAS_HI)
    # dòng dung nham chảy ba phía
    for a, w in ((0.35, 1.2), (-0.75, 1.0), (1.45, 0.9), (2.9, 1.0)):
        d = Vector((math.sin(a), 0.75, math.cos(a)))
        t = 0.10 * (1 if a > 0 else -1)
        cracked(R, cone, [(d, [((0, 1.0, 0), [(0.0, 1.25), (t, 0.85), (-t * 0.6, 0.45), (t * 1.3, 0.05), (0.0, -0.35), (t * 2, -0.75)], w), ((0, 1.0, 0), [(-t * 0.6, 0.45), (-t * 3.2, 0.1), (-t * 3.6, -0.25)], w * 0.7)])], 0.24, LV, LV_HOT)
    for k in range(9):
        a = k / 9 * TAU + 0.2
        r = rng.uniform(1.65, 1.95)
        rock(R, (math.sin(a) * r, 0.12, math.cos(a) * r), (rng.uniform(0.2, 0.34), rng.uniform(0.18, 0.34), 0.24), 12, 60 + k, 0.018, base=BAS_D, edge=BAS, flat_y=0)


def basalt():
    """Cụm cột đá lục giác"""
    rng = random.Random(3)
    for i, (x, z, h, r) in enumerate(((0, 0, 1.35, 0.2), (0.34, 0.06, 0.95, 0.19), (-0.33, -0.04, 1.05, 0.18), (0.16, 0.32, 0.62, 0.18), (-0.18, 0.31, 0.5, 0.17), (0.17, -0.3, 1.15, 0.18), (-0.17, -0.32, 0.8, 0.18), (0.5, -0.24, 0.55, 0.16), (-0.48, 0.24, 0.3, 0.16))):
        column(R, (x, 0, z), [(0, r * 1.04), (h - 0.04, r), (h, r * 0.86)], 6, lambda q, n, c: mix(BAS_D, BAS_HI, q.y / 1.5 + (0.45 if n.y > 0.8 else 0)), turn=rng.uniform(0, 0.15))
    for a in (0.2, 2.2, 4.1):
        tuft(R, (math.sin(a) * 0.42, 0.02, math.cos(a) * 0.42), (math.sin(a) * 0.72, 0.03, math.cos(a) * 0.72), 0.09, 0.02, LV_HOT, LV, glow=1.0)


def vent():
    """Miệng phun nhỏ"""
    p = column(R, (0, 0, 0), [(0, 0.5), (0.16, 0.4), (0.34, 0.27), (0.38, 0.22)], 9, BAS)
    paint(p, lambda q, n, c: mix(BAS_D, BAS_HI, q.y / 0.5))
    column(R, (0, 0.33, 0), [(0, 0.17), (0.065, 0.19)], 9, LV_HOT, glow=1.0)
    cracked(R, p, [((math.sin(a), 0.7, math.cos(a)), [((0, 0.15, 0), [(0.0, 0.3), (0.05, 0.12), (-0.03, -0.05), (0.04, -0.2)], 1.0)]) for a in (0.2, 2.2, 4.3)], 0.09, LV, LV_HOT)
    for k in range(5):
        a = k / 5 * TAU
        rock(R, (math.sin(a) * 0.5, 0.06, math.cos(a) * 0.5), (0.15, 0.12, 0.13), 10, 5 + k, 0.012, base=BAS_D, edge=BAS, flat_y=0)


def bones():
    """Bộ xương rồng nằm vùi"""
    b0, b1 = lin("#b59f86"), lin("#f4e6c8")
    bone_c = ramp(b0, b1, 0, 0.9)
    spine = [(0, 0.12, -1.35), (0.06, 0.28, -0.9), (0.02, 0.36, -0.4), (-0.02, 0.34, 0.1), (0, 0.26, 0.5)]
    loft(R, spine, [0.04, 0.085, 0.10, 0.10, 0.08], 6, bone_c)
    for i, z in enumerate((-0.85, -0.5, -0.15, 0.2)):
        h = (0.55, 0.78, 0.82, 0.66)[i]
        for s in (1, -1):
            loft(R, [(0, 0.34, z), (s * 0.34, h, z + 0.02), (s * 0.56, h * 0.62, z + 0.05), (s * 0.52, 0.0, z + 0.08)], [0.06, 0.062, 0.05, 0.02], 6, bone_c, smooth=40)
        tuft(R, (0, 0.4, z), (0, 0.66, z - 0.1), 0.05, 0.05, b0, b1, normal=(0, 0, 1))
    # sọ
    loft(R, [(0, 0.30, 0.55), (0, 0.36, 0.72), (0, 0.33, 0.98), (0, 0.24, 1.28), (0, 0.2, 1.42)], [(0.15, 0.14), (0.27, 0.22), (0.23, 0.18), (0.15, 0.11), (0.07, 0.06)], 9, bone_c, smooth=40)
    loft(R, [(0, 0.10, 0.72), (0, 0.07, 1.0), (0, 0.06, 1.34)], [(0.2, 0.05), (0.16, 0.045), (0.07, 0.03)], 7, bone_c)
    for s in (1, -1):
        ball(R, "stone", (s * 0.175, 0.41, 0.86), (0.07, 0.07, 0.08), LV, LV_HOT, 8, 5)["glow"] = 1.0
        loft(R, [(s * 0.17, 0.48, 0.66), (s * 0.34, 0.66, 0.5), (s * 0.40, 0.92, 0.30)], [0.08, 0.06, 0.008], 6, bone_c, smooth=40)
        for k in range(4):
            tuft(R, (s * (0.16 - 0.025 * k), 0.2, 1.02 + k * 0.1), (s * (0.16 - 0.025 * k), 0.08, 1.03 + k * 0.1), 0.025, 0.025, b1, b1, normal=(0, 0, 1))


def ember_tree():
    """Cây cháy, vết nứt đỏ rực"""
    bk, bh = lin("#33262e"), lin("#6b5058")
    t = loft(R, [(0, 0, 0), (0.05, 0.4, 0), (-0.05, 0.85, 0.02), (0.08, 1.3, 0)], [0.2, 0.135, 0.11, 0.07], 8, ramp(bk, bh, 0, 1.6), smooth=30, up=(0, 0, 1))
    for (p0, p1, p2, r) in (((0.0, 0.8, 0), (0.35, 1.1, 0.1), (0.52, 1.5, 0.12), 0.07), ((-0.03, 0.95, 0), (-0.33, 1.2, -0.06), (-0.45, 1.62, -0.1), 0.065), ((0.08, 1.25, 0), (0.05, 1.6, -0.12), (0.2, 1.95, -0.16), 0.06), ((0.0, 0.6, 0), (-0.25, 0.8, 0.2), (-0.36, 1.05, 0.28), 0.045)):
        loft(R, [p0, p1, p2], [r, r * 0.7, 0.01], 6, ramp(bk, bh, 0.5, 1.8), smooth=30)
        q = Vector(p2)
        tuft(R, q - Vector((0, 0.12, 0)), q + Vector((0.02, 0.06, 0)), 0.03, 0.03, LV, LV_HOT, glow=1.0)
    for k in range(4):
        a = k / 4 * TAU
        loft(R, [(math.sin(a) * 0.1, 0.16, math.cos(a) * 0.1), (math.sin(a) * 0.38, 0.0, math.cos(a) * 0.38)], [0.08, 0.02], 5, bk)
    cracked(R, t, [((math.sin(a), 0.1, math.cos(a)), [((0, 0.6, 0), [(0.02, 0.5), (-0.03, 0.2), (0.03, -0.1), (-0.01, -0.5)], 1.0)]) for a in (0.2, 2.3, 4.4)], 0.06, LV, LV_HOT)


def shard(lo, hi, rocky, rocky_hi):
    """Cụm pha lê lớn mọc từ đá"""
    rock(R, (0, 0.06, 0), (0.36, 0.16, 0.32), 14, 3, 0.015, base=rocky, edge=rocky_hi, flat_y=0)
    for x, z, h, r, t in ((0, 0, 0.46, 0.13, (0.05, 0)), (0.2, 0.06, 0.32, 0.10, (0.45, 0.1)), (-0.2, 0.02, 0.36, 0.105, (-0.4, 0)), (0.02, 0.2, 0.26, 0.085, (0.1, 0.55)), (-0.06, -0.18, 0.3, 0.09, (-0.1, -0.5))):
        u = Vector((t[0], 1, t[1])).normalized()
        crystal(Vector((x, 0.02, z)) + u * h * 0.75, r, h, lo, hi, 0.6, t)


CRY, CRY_HI = lin("#38c6f4"), lin("#d8fbff")
MODELS = {
    "castle-valley": (lambda: castle(lin("#e9dcc2"), lin("#fff6e2"), lin("#a89a86"), lin("#2463c4"), lin("#6db6ff"), CRY, CRY_HI, lin("#e2483c")), 4.8),
    "castle-mist": (lambda: castle(lin("#c3cbe0"), lin("#eef2ff"), lin("#828cab"), lin("#1f8a8c"), lin("#74e0c8"), lin("#4fe0d0"), lin("#e2fffb"), lin("#7a5ae0")), 4.8),
    "castle-lava": (lambda: castle(lin("#a893a0"), lin("#dcc8cc"), lin("#665463"), lin("#b02f24"), lin("#ff8a4a"), CRY, CRY_HI, lin("#f0a020")), 4.8),
    "gate-valley": (lambda: gate(lin("#5c5674"), lin("#8d86ac"), lin("#3f3a54"), lin("#7a3fb8"), lin("#d9a8ff"), lin("#b44cff"), lin("#f3d4ff"), "valley"), 3.3),
    "gate-mist": (lambda: gate(lin("#75809a"), lin("#aab5cc"), lin("#525c74"), lin("#c2b59a"), lin("#f6ecd2"), lin("#2fe0d0"), lin("#dcfffa"), "mist"), 3.3),
    "gate-lava": (lambda: gate(lin("#4d3d4a"), lin("#7d6474"), lin("#2d2330"), lin("#6a3a34"), lin("#f0a468"), LV, LV_HOT, "lava"), 3.3),
    "cottage-a": (lambda: cottage(lin("#c23f2c"), lin("#ff8a66")), 1.8),
    "cottage-b": (lambda: cottage(lin("#2d6cc0"), lin("#74c4ff")), 1.8),
    "oak": (oak, 3.9),
    "well": (well, 1.4),
    "farm": (farm, 1.0),
    "shroom-a": (lambda: shroom(lin("#6a3fd0"), lin("#c59aff"), lin("#8ff5ff")), 1.9),
    "shroom-b": (lambda: shroom(lin("#1496a8"), lin("#7ff0dc"), lin("#e8ffb0")), 1.9),
    "ruin": (ruin, 2.3),
    "statue": (statue, 2.4),
    "lantern": (lantern, 1.5),
    "gnarl": (gnarl, 2.5),
    "boulder-valley": (lambda: boulder(lin("#98a0ae"), lin("#c8ced8"), lin("#727a8a"), MOSS), 0.8),
    "boulder-mist": (lambda: boulder(lin("#8791a8"), lin("#b9c3d6"), lin("#5f6880"), lin("#5aa884")), 0.8),
    "boulder-lava": (lambda: boulder(BAS, BAS_HI, BAS_D, glow=(LV, LV_HOT)), 0.8),
    "volcano": (volcano, 2.7),
    "basalt": (basalt, 1.4),
    "vent": (vent, 0.6),
    "bones": (bones, 1.0),
    "ember-tree": (ember_tree, 2.0),
    "shard-blue": (lambda: shard(lin("#2fb4ee"), lin("#d4f9ff"), lin("#7f8798"), lin("#aab2c2")), 1.1),
    "shard-violet": (lambda: shard(lin("#8a4cf0"), lin("#ecd2ff"), lin("#66708a"), lin("#97a2bc")), 1.1),
    "shard-red": (lambda: shard(lin("#ff3a2a"), lin("#ffd09a"), BAS, BAS_HI), 1.1),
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
