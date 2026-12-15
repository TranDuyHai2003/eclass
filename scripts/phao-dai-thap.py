"""
Dựng ba loại tháp, mỗi loại ba cấp, của game Pháo Đài Pha Lê bằng Blender chạy nền (PLAN-do-hoa-moi.md mục 8, đợt 5c). Thiết kế riêng.

  blender -b --python-use-system-env --python scripts/phao-dai-thap.py -- public/games/phao-dai/thap [thư-mục-ảnh] [tên,tên…]

Ra <loại>-<cấp>.glb (thân, gốc ở chân) và phao-dau-<cấp>.glb (nòng pháo, gốc ở trục xoay, hướng +z). extras.top = độ cao mặt sàn đỉnh tháp,
phải khớp TOWER_TOP trong components/phao-dai/Towers.tsx (có test).
"""
import math
import os
import random
import sys

import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from phao_dai_blender import ball, block, column, crystal, lin, loft, lump, mix, paint, parts, plate, ramp, rock, save, shoot, tuft  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1 :]
OUT = ARGS[0]
SHOTS = ARGS[1] if len(ARGS) > 1 else None
ONLY = ARGS[2].split(",") if len(ARGS) > 2 else None
R = "root"
TAU = math.tau
TOP = dict(cannon=(0.95, 1.15, 1.35), tesla=(1.3, 1.55, 1.8), frost=(1.2, 1.45, 1.7))

GOLD, GOLD_HI = lin("#f0a51e"), lin("#ffe27e")
WOOD, WOOD_HI = lin("#80502c"), lin("#b57c44")
IRON, IRON_HI = lin("#3d4254"), lin("#7c86a0")


def polar(a, r, y=0.0):
    return Vector((math.sin(a) * r, y, math.cos(a) * r))


def ring_blocks(n, r, y, size, c0, c1, start=0.0, taper=1.0, bevel=0.02):
    for k in range(n):
        a = start + k / n * TAU
        block(R, polar(a, r, y), size, mix(c0, c1, (k * 3 % 4) / 3), bevel=bevel, rot=(0, a, 0), taper=taper)


def stones(rng, n, r0, r1, y0, y1, c0, c1):
    """Gạch nhô trên thân tháp"""
    for _ in range(n):
        a, t = rng.uniform(0, TAU), rng.random()
        block(R, polar(a, r0 + (r1 - r0) * t, y0 + (y1 - y0) * t), (0.19, 0.10, 0.05), mix(c0, c1, rng.random()), bevel=0, rot=(0, a, 0))


def banner(a, r, y, w, h, c, hi):
    d, t = polar(a, 1), polar(a + math.pi / 2, 1)
    o = d * r + Vector((0, y, 0))
    plate(R, [o + t * w, o - t * w, o - t * w * 0.95 + Vector((0, -h * 0.75, 0)), o + Vector((0, -h, 0)), o + t * w * 0.95 + Vector((0, -h * 0.75, 0))][::-1], 0.03, c)
    block(R, o + Vector((0, 0.02, 0)), (w * 2.3, 0.05, 0.06), GOLD, GOLD_HI, 0, rot=(0, a, 0))
    ball(R, "stone", o + d * 0.02 + Vector((0, -h * 0.42, 0)), (w * 0.45, w * 0.55, w * 0.45), hi, hi, 6, 4)


# ───────────── Pháo: lô cốt đá vàng, nòng sắt ─────────────


def cannon(lv):
    rng = random.Random(lv + 1)
    T = TOP["cannon"][lv]
    S, SH, SD = lin("#d9b27a"), lin("#fbe3b4"), lin("#a07a50")
    RED, RED_HI = lin("#c93a26"), lin("#ff8a5c")
    r = 0.60 + 0.04 * lv
    column(R, (0, 0, 0), [(0, r * 1.28), (0.14, r * 1.22), (0.16, r * 1.10), (T - 0.30, r * 0.98), (T - 0.20, r * 1.20), (T, r * 1.20)], 12, ramp(SD, SH, -0.1, T), smooth=35)
    stones(rng, 12 + 5 * lv, r * 1.09, r * 1.0, 0.26, T - 0.36, SD, SH)
    ring_blocks(8, r * 1.13, T + 0.08, (0.27, 0.2, 0.15), S, SH, start=TAU / 16)
    column(R, (0, T - 0.02, 0), [(0, r * 1.05), (0.04, r * 1.05)], 12, WOOD)
    for k in (-1, 0, 1):
        block(R, (k * 0.3, T + 0.03, 0), (0.27, 0.03, r * 1.9 * (0.88 if k else 1)), WOOD_HI, bevel=0)
    # cửa gỗ
    block(R, (0, 0.30, r * 1.10), (0.34, 0.50, 0.10), SH, bevel=0.02)
    block(R, (0, 0.27, r * 1.14), (0.24, 0.40, 0.08), WOOD, WOOD_HI, 0.015)
    # đống đạn
    for x, y, z in ((-0.13, 0.09, 0.0), (0.06, 0.09, 0.07), (0.02, 0.09, -0.12), (-0.02, 0.23, -0.01)):
        q = polar(-0.85, r * 1.28 + 0.08)
        ball(R, "stone", (q.x + x, y, q.z + z), (0.095, 0.095, 0.095), IRON, IRON_HI, 8, 5)["smooth"] = 80
    if lv >= 1:
        column(R, (0, T - 0.36, 0), [(0, r * 1.06), (0.09, r * 1.12)], 12, GOLD)
        column(R, (0, 0.15, 0), [(0, r * 1.18), (0.07, r * 1.16)], 12, GOLD)
        for a in (1.25, -1.25, math.pi):
            banner(a, r * 1.24, T - 0.04, 0.17, 0.55, RED, GOLD_HI)
        # mái che bên hông
        for a in (2.2, -2.2):
            q = polar(a, r * 1.15)
            column(R, (q.x, 0, q.z), [(0, 0.2), (T * 0.75, 0.17), (T * 0.8, 0.22), (T * 0.92, 0.22)], 8, ramp(SD, SH, 0, T))
            column(R, (q.x, T * 0.92, q.z), [(0, 0.28), (0.14, 0.18), (0.36, 0.01)], 8, ramp(RED, RED_HI, T * 0.9, T * 0.92 + 0.36))
    if lv >= 2:
        for a in (0.72, -0.72):
            q = polar(a, r * 1.15)
            column(R, (q.x, 0, q.z), [(0, 0.24), (T * 0.85, 0.19), (T * 0.9, 0.25), (T * 1.02, 0.25)], 8, ramp(SD, SH, 0, T))
            column(R, (q.x, T * 1.02, q.z), [(0, 0.31), (0.16, 0.2), (0.44, 0.01)], 8, ramp(RED, RED_HI, T, T + 0.44))
            ball(R, "stone", (q.x, T * 1.02 + 0.46, q.z), (0.05, 0.05, 0.05), GOLD, GOLD_HI, 6, 4)
        # khiên đầu thú trên cửa
        block(R, (0, 0.80, r * 1.10), (0.36, 0.36, 0.10), GOLD, GOLD_HI, 0.03, rot=(0, 0, math.pi / 4))
        crystal((0, 0.80, r * 1.18), 0.09, 0.14, lin("#ff6a1a"), lin("#ffe9a0"), 1.0)
        for a in (0.36, -0.36, 2.75, -2.75, 1.7, -1.7):
            tuft(R, polar(a, r * 1.2, 0.0), polar(a, r * 1.45, 0.24), 0.07, 0.07, lin("#ff8a1a"), lin("#ffe07a"), glow=0.6)


def cannon_head(lv):
    """Nòng pháo trên giá gỗ; gốc ở trục xoay"""
    k = 1 + 0.16 * lv
    metal, metal_hi = (IRON, IRON_HI) if lv < 2 else (lin("#8a3a2a"), lin("#e8855a"))
    for s in (1, -1):
        block(R, (s * 0.2 * k, 0.13, -0.04), (0.08, 0.26, 0.62 * k), WOOD, WOOD_HI, 0.02)
        loft(R, [(s * 0.25 * k, 0.13, -0.16), (s * 0.31 * k, 0.13, -0.16)], [0.16 * k, 0.16 * k], 10, WOOD_HI * 0.9)
        loft(R, [(s * 0.30 * k, 0.13, -0.16), (s * 0.335 * k, 0.13, -0.16)], [0.06, 0.05], 8, GOLD)
    up = Vector((0, 0.24, 1)).normalized()
    o = Vector((0, 0.30 * k, -0.12))
    at = lambda z: o + up * z * k
    prof = [(-0.36, 0.02), (-0.34, 0.10), (-0.26, 0.19), (0.0, 0.20), (0.35, 0.165), (0.60, 0.15), (0.62, 0.20), (0.74, 0.215), (0.76, 0.14)]
    loft(R, [at(z) for z, _ in prof], [q * k for _, q in prof], 12, lambda q, n, c: mix(metal, metal_hi, n.y * 0.7 + 0.25), smooth=40)
    loft(R, [at(0.755), at(0.77)], [0.125 * k, 0.12 * k], 10, lin("#140f16") if lv < 2 else lin("#ff7a1a"), glow=0 if lv < 2 else 1.0)
    ball(R, "stone", at(-0.40), (0.07 * k, 0.07 * k, 0.07 * k), GOLD, GOLD_HI, 7, 5)
    for z, q in ((-0.02, 0.215), (0.34, 0.182)) if lv else ((-0.02, 0.212),):
        loft(R, [at(z), at(z + 0.07)], [q * k, q * k], 12, GOLD if lv else metal_hi)
    if lv >= 2:
        # đầu rồng ngậm miệng nòng
        for s in (1, -1):
            p = at(0.52) + Vector((s * 0.12 * k, 0.16 * k, 0))
            ball(R, "stone", p, (0.055, 0.055, 0.06), lin("#ffd23a"), lin("#fff6c0"), 7, 5)["glow"] = 1.0
            loft(R, [p + Vector((0, 0.03, -0.06)), p + Vector((s * 0.09, 0.17, -0.2)), p + Vector((s * 0.08, 0.24, -0.4))], [0.06, 0.045, 0.006], 6, ramp(GOLD, GOLD_HI, 0.4, 0.8))
            tuft(R, at(0.45) + Vector((s * 0.17 * k, 0, 0)), at(0.2) + Vector((s * 0.42 * k, 0.08, 0)), 0.08, 0.03, metal, metal_hi)
            for z in (0.0, 0.1):
                tuft(R, at(0.76) + Vector((s * (0.08 + z) * k, 0.10 * k - z, 0)), at(0.88) + Vector((s * (0.07 + z) * k, 0.03 * k - z * 0.6, 0)), 0.03, 0.03, GOLD_HI, lin("#fffaf0"))
        for z in (-0.15, 0.1, 0.3):
            tuft(R, at(z) + Vector((0, 0.17 * k, 0)), at(z - 0.1) + Vector((0, 0.36 * k, 0)), 0.07, 0.03, GOLD, GOLD_HI, normal=(1, 0, 0))


# ───────────── Sét: tháp đá tím, càng đồng cuộn dây ─────────────


def tesla(lv):
    rng = random.Random(lv + 5)
    T = TOP["tesla"][lv]
    S, SH, SD = lin("#8a74c8"), lin("#d3c2ff"), lin("#54428e")
    COP, COP_HI = lin("#c8642c"), lin("#ffb878")
    V, VH = lin("#a24cff"), lin("#f6dcff")
    r = 0.50 + 0.03 * lv
    column(R, (0, 0, 0), [(0, r * 1.55), (0.10, r * 1.5), (0.16, r * 1.22), (0.30, r * 1.08), (T - 0.36, r * 0.84), (T - 0.18, r * 1.2), (T, r * 1.24)], 8, ramp(SD, SH, -0.1, T), smooth=0)
    stones(rng, 8 + 4 * lv, r * 1.02, r * 0.86, 0.4, T - 0.45, SD, SH)
    ring_blocks(8, r * 1.19, T + 0.06, (0.21, 0.15, 0.12), S, SH, start=TAU / 16)
    column(R, (0, T - 0.02, 0), [(0, r * 1.08), (0.035, r * 1.08)], 8, SD)
    # cuộn dây đồng quanh thân
    for k in range(3 + lv):
        y = 0.46 + k * (T - 0.95) / (2 + lv)
        q = r * (1.10 - 0.22 * (y - 0.3) / (T - 0.6))
        column(R, (0, y, 0), [(-0.045, q * 0.98), (-0.02, q * 1.10), (0.02, q * 1.10), (0.045, q * 0.98)], 12, ramp(COP, COP_HI, y - 0.05, y + 0.05), smooth=40)
    # cửa phát sáng
    block(R, (0, 0.36, r * 1.05), (0.32, 0.52, 0.12), SH, bevel=0.02)
    block(R, (0, 0.33, r * 1.09), (0.19, 0.38, 0.09), V, bevel=0, glow=0.85)
    # càng thu lôi ôm quả cầu phía trên người canh
    n = 2 + lv
    for k in range(n):
        a = TAU / 4 + k / n * TAU if n != 3 else math.pi + k / 3 * TAU
        path = [polar(a, r * 1.15, T - 0.14), polar(a, r * 1.42, T + 0.28), polar(a, r * 1.40, T + 0.82), polar(a, r * 1.02, T + 1.24), polar(a, r * 0.62, T + 1.42)]
        loft(R, path, [0.095, 0.08, 0.065, 0.05, 0.02], 7, lambda q, _n, c: mix(COP, COP_HI, _n.y * 0.5 + 0.4), smooth=40)
        for q, w in ((path[1], 0.125), (path[2], 0.105)):
            ball(R, "stone", q, (w, w * 0.55, w), GOLD, GOLD_HI, 8, 5)
        ball(R, "stone", path[4], (0.06, 0.06, 0.06), V, VH, 7, 5)["glow"] = 1.0
    if lv >= 1:
        column(R, (0, T - 0.20, 0), [(0, r * 1.24), (0.07, r * 1.27)], 8, GOLD)
        column(R, (0, 0.10, 0), [(0, r * 1.53), (0.05, r * 1.50)], 8, GOLD)
        for a in (0.8, -0.8, 2.4, -2.4):
            crystal(polar(a, r * 1.42, 0.22), 0.09, 0.27, V, VH, 0.8, (math.sin(a) * 0.35, math.cos(a) * 0.35))
    if lv >= 2:
        for a in (TAU / 8, -TAU / 8, 3 * TAU / 8, -3 * TAU / 8):
            q = polar(a, r * 1.28)
            column(R, (q.x, 0, q.z), [(0, 0.17), (T * 0.62, 0.12), (T * 0.66, 0.18), (T * 0.74, 0.18)], 6, ramp(SD, SH, 0, T * 0.8))
            column(R, (q.x, T * 0.74, q.z), [(0, 0.22), (0.1, 0.15), (0.34, 0.01)], 6, ramp(lin("#5a24c0"), lin("#b88aff"), T * 0.74, T * 0.74 + 0.34))
            crystal((q.x, T * 0.74 + 0.42, q.z), 0.05, 0.11, V, VH, 1.0)
        block(R, (0, 0.86, r * 1.0), (0.30, 0.30, 0.10), GOLD, GOLD_HI, 0.025, rot=(0, 0, math.pi / 4))
        crystal((0, 0.86, r * 1.10), 0.075, 0.13, V, VH, 1.0)


# ───────────── Băng: tháp băng phủ tuyết ─────────────


def frost(lv):
    rng = random.Random(lv + 9)
    T = TOP["frost"][lv]
    S, SH, SD = lin("#4f93d0"), lin("#b9e4fb"), lin("#2a5a9c")
    ICE, ICE_HI = lin("#1fa8ee"), lin("#c9f5ff")
    SNOW, SNOW_D = lin("#ffffff"), lin("#c3dcf2")
    r = 0.54 + 0.03 * lv
    column(R, (0, 0, 0), [(0, r * 1.40), (0.16, r * 1.30), (0.20, r * 1.10), (T - 0.34, r * 0.90), (T - 0.18, r * 1.18), (T, r * 1.20)], 10, ramp(SD, SH, -0.1, T), smooth=0)
    stones(rng, 10 + 4 * lv, r * 1.07, r * 0.92, 0.3, T - 0.42, SD, SH)
    snow = lambda q, n, c: mix(SNOW_D, SNOW, n.y + 0.4)
    # tuyết đọng: vành đỉnh, chân tháp
    ring_blocks(10, r * 1.13, T + 0.05, (0.25, 0.14, 0.14), S, SH, start=TAU / 20)
    for k in range(10):
        a = TAU / 20 + k / 10 * TAU
        q = polar(a, r * 1.14, T + 0.13)
        paint(ball(R, "stone", q, (0.14, 0.055, 0.14), SNOW, SNOW, 8, 4), snow)
    column(R, (0, T - 0.02, 0), [(0, r * 1.04), (0.035, r * 1.04)], 10, lin("#8fb9de"))
    for k in range(7):
        a = k / 7 * TAU + 0.3
        q = polar(a, r * 1.32, 0.03)
        paint(ball(R, "stone", q, (rng.uniform(0.16, 0.25), 0.11, rng.uniform(0.16, 0.22)), SNOW, SNOW, 8, 5), snow)
    # nhũ băng rủ dưới vành
    for k in range(12 + 2 * lv):
        a = k / (12 + 2 * lv) * TAU
        q = polar(a, r * 1.15, T - 0.15)
        tuft(R, q, q + Vector((0, -rng.uniform(0.2, 0.36) * (1 + 0.15 * lv), 0)), 0.055, 0.05, ICE_HI, ICE, normal=tuple(polar(a, 1)), glow=0.35)
    # cửa băng
    block(R, (0, 0.36, r * 1.06), (0.34, 0.54, 0.12), SH, bevel=0.02)
    block(R, (0, 0.32, r * 1.10), (0.2, 0.38, 0.09), ICE, bevel=0, glow=0.8)
    paint(ball(R, "stone", (0, 0.65, r * 1.08), (0.22, 0.06, 0.12), SNOW, SNOW, 8, 4), snow)
    # tinh thể băng mọc quanh chân, cấp càng cao càng lớn
    spikes = [(0.95, 0.34), (-1.05, 0.42), (2.6, 0.38)]
    if lv >= 1:
        spikes = [(0.85, 0.50), (-0.95, 0.60), (2.4, 0.62), (-2.5, 0.52), (math.pi, 0.4)]
        column(R, (0, T - 0.20, 0), [(0, r * 1.20), (0.06, r * 1.22)], 10, lin("#e9eef8"))
        column(R, (0, 0.55, 0), [(0, r * 1.06), (0.06, r * 1.05)], 10, lin("#b9c8e6"))
    if lv >= 2:
        spikes = [(0.75, 0.78), (-0.8, 0.92), (2.25, 1.0), (-2.3, 0.86), (math.pi, 0.7), (1.55, 0.6), (-1.6, 0.66)]
    for i, (a, h) in enumerate(spikes):
        lean = 0.22
        crystal(polar(a, r * 1.22, h * 0.72), 0.10 + h * 0.085, h, ICE, ICE_HI, 0.42, (math.sin(a) * lean, math.cos(a) * lean))
        crystal(polar(a + 0.28, r * 1.36, h * 0.3), 0.07 + h * 0.03, h * 0.5, ICE, ICE_HI, 0.42, (math.sin(a + 0.3) * 0.5, math.cos(a + 0.3) * 0.5))
    if lv >= 2:
        # vương miện băng trên vành
        for k in range(6):
            a = TAU / 12 + k / 6 * TAU
            h = 0.34 if k not in (0, 5) else 0.2
            crystal(polar(a, r * 1.20, T + h * 0.8), 0.085, h, ICE, ICE_HI, 0.45, (math.sin(a) * 0.3, math.cos(a) * 0.3))
        block(R, (0, 0.92, r * 1.02), (0.28, 0.28, 0.10), lin("#e9eef8"), SNOW, 0.025, rot=(0, 0, math.pi / 4))
        crystal((0, 0.92, r * 1.12), 0.075, 0.13, ICE, ICE_HI, 1.0)


os.makedirs(OUT, exist_ok=True)
JOBS = [(f"{k}-{i + 1}", lambda f=f, i=i: f(i), dict(height=2.6, top=TOP[k][i])) for k, f in (("cannon", cannon), ("tesla", tesla), ("frost", frost)) for i in range(3)]
JOBS += [(f"phao-dau-{i + 1}", lambda i=i: cannon_head(i), dict(height=1.1)) for i in range(3)]
for name, make, extra in JOBS:
    if ONLY and not any(name == o or (o.endswith("*") and name.startswith(o[:-1])) for o in ONLY):
        continue
    parts.clear()
    make()
    geo = save(os.path.join(OUT, name + ".glb"), name, parts, None, None, extra, reach=0.4, floor=0.45)
    if SHOTS:
        h = extra["height"]
        shoot(os.path.join(SHOTS, name), [(geo, {})], [("a", 0.45, 0.75)], 420, h * 1.3, (0, h * 0.42, 0))
