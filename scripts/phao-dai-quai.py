"""
Dựng ba con quái thường của game Pháo Đài Pha Lê bằng Blender chạy nền (docs/ai-reviews/phao-dai/PLAN-do-hoa-moi.md, mục 8):
wolf "Sói Bóng Đêm", golem-da "Golem Đá", bat "Dơi Quỷ". Thiết kế riêng của dự án.

  blender -b --python-use-system-env --python scripts/phao-dai-quai.py -- public/games/phao-dai/chars [thư-mục-ảnh] [wolf|golem-da|bat]

Mỗi con là các khối cứng gắn vào khớp. Động tác (đi lặp lại, ngã một lần) tính sẵn thành vài tư thế, ghi trong extras.clips;
components/phao-dai/creatures.ts đọc ra và nướng thành khung hình cho InstancedMesh.
"""
import math
import os
import sys

import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from phao_dai_blender import ball, crack, lin, loft, mirror, paint, parts, plate, rock, save, shoot, tree, tuft  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1 :]
OUT = ARGS[0]
SHOTS = ARGS[1] if len(ARGS) > 1 else None
ONLY = ARGS[2] if len(ARGS) > 2 else None
TAU = math.tau


def mix(a, b, k):
    return a + (b - a) * max(0.0, min(1.0, k))


def top_down(top, side, belly):
    """Lưng đậm, sườn vừa, bụng nhạt"""
    return lambda q, n, c: mix(side, top, n.y * 1.3) if n.y > 0 else mix(side, belly, -n.y * 1.5)


# ───────────── Sói Bóng Đêm ─────────────


def wolf():
    BACK, SIDE, BELLY = lin("#5551c0"), lin("#7a76e0"), lin("#cfccff")
    MANE, TIP = lin("#7d5ce6"), lin("#ecd0ff")
    PAW, NOSE = lin("#34326e"), lin("#17152e")
    EYE, EYE_HOT, TEETH = lin("#ffc21a"), lin("#fff38a"), lin("#fff6e0")
    fur = top_down(BACK, SIDE, BELLY)

    loft("hips", [(0, 0.66, -0.56), (0, 0.69, -0.46), (0, 0.70, -0.26), (0, 0.69, -0.04), (0, 0.69, 0.10)], [0.07, (0.18, 0.19), (0.215, 0.225), (0.185, 0.19), (0.19, 0.2)], 10, fur)
    loft("chest", [(0, 0.69, -0.12), (0, 0.70, 0.04), (0, 0.72, 0.24), (0, 0.74, 0.42), (0, 0.76, 0.52)], [(0.17, 0.18), (0.235, 0.25), (0.275, 0.295), (0.23, 0.25), 0.12], 10, fur)
    loft("head", [(0, 0.80, 0.36), (0, 0.92, 0.50), (0, 1.00, 0.62)], [(0.2, 0.2), (0.2, 0.2), (0.16, 0.16)], 9, fur)
    # đầu to, mõm ngắn
    loft("head", [(0, 1.06, 0.44), (0, 1.07, 0.52), (0, 1.065, 0.66), (0, 1.045, 0.80), (0, 1.02, 0.88)], [(0.13, 0.12), (0.235, 0.205), (0.262, 0.222), (0.20, 0.17), (0.10, 0.10)], 10, fur)
    loft("head", [(0, 1.005, 0.80), (0, 1.00, 0.94), (0, 0.995, 1.06), (0, 0.99, 1.11)], [(0.125, 0.10), (0.105, 0.082), (0.085, 0.068), (0.045, 0.04)], 8, top_down(SIDE, mix(SIDE, BELLY, 0.5), BELLY))
    ball("head", "stone", (0, 1.04, 1.10), (0.052, 0.04, 0.04), NOSE, NOSE, 7, 4)["smooth"] = 70
    loft("jaw", [(0, 0.93, 0.74), (0, 0.905, 0.90), (0, 0.905, 1.02)], [(0.10, 0.045), (0.082, 0.036), (0.045, 0.025)], 7, BELLY * 0.8)

    def head(s, _):
        # mắt xếch rực vàng, lông mày đè xuống
        plate("head", [(s * 0.065, 1.085, 0.872), (s * 0.12, 1.06, 0.865), (s * 0.20, 1.10, 0.80), (s * 0.215, 1.165, 0.765), (s * 0.12, 1.14, 0.835)][:: s], 0.03, EYE_HOT, EYE, glow=1.0)
        tuft("head", (s * 0.04, 1.15, 0.86), (s * 0.27, 1.235, 0.70), 0.05, 0.04, PAW, BACK)
        # tai
        loft("head", [(s * 0.15, 1.20, 0.60), (s * 0.185, 1.33, 0.585), (s * 0.215, 1.50, 0.55)], [(0.088, 0.05), (0.07, 0.04), (0.005, 0.005)], 5, lambda q, n, c: mix(BACK, TIP, (q.y - 1.28) * 4) if n.z < 0.6 else lin("#e08bd0"), smooth=0)
        # túm lông má, nanh
        for y, z, L in ((1.04, 0.64, 0.20), (0.96, 0.66, 0.18), (0.90, 0.60, 0.15)):
            tuft("head", (s * 0.17, y, z), (s * (0.22 + L * 0.6), y - 0.05, z - L), 0.065, 0.035, SIDE, BELLY, normal=(0, 1, 0))
        tuft("head", (s * 0.06, 0.965, 1.02), (s * 0.06, 0.885, 1.03), 0.018, 0.018, TEETH, TEETH, normal=(0, 0, 1))

    mirror(head)
    # bờm: ba hàng gai lông dựng dọc gáy
    for i in range(6):
        k = i / 5
        y, z = 1.22 - 0.36 * k, 0.48 - 0.50 * k
        L = 0.34 - 0.07 * abs(k - 0.35) * 2
        bone = "head" if i < 2 else "chest"
        tuft(bone, (0, y - 0.06, z), (0, y + L * 0.66, z - L * 0.75), 0.085, 0.06, MANE, TIP, bend=(0, 0.04, 0), normal=(0, 0.6, 0.8))
        for s in (1, -1):
            tuft(bone, (s * 0.11, y - 0.09, z - 0.02), (s * (0.11 + L * 0.42), y + L * 0.34, z - L * 0.75), 0.08, 0.055, MANE, TIP, bend=(s * 0.03, 0.03, 0), normal=(s * 0.7, 0.6, 0.4))
            if i > 1:
                tuft("chest", (s * 0.2, y - 0.15, z + 0.05), (s * (0.22 + L * 0.35), y - 0.16, z - L * 0.8), 0.075, 0.05, SIDE, mix(MANE, TIP, 0.6), normal=(s * 0.9, 0.3, 0))
    for s in (0.09, -0.09, 0):
        tuft("chest", (s, 0.72, 0.50), (s * 1.3, 0.50, 0.54 - abs(s)), 0.07, 0.045, BELLY, TIP, normal=(0, 0, 1))

    def legs(s, L):
        dark = lambda a, b: lambda q, n, c: mix(b, a, (q.y - 0.08) * 2.4) * (0.9 + 0.2 * n.y)
        loft("fu." + L, [(s * 0.17, 0.74, 0.30), (s * 0.185, 0.58, 0.31), (s * 0.175, 0.36, 0.29)], [(0.085, 0.12), (0.085, 0.10), (0.058, 0.066)], 7, dark(SIDE, PAW), up=(0, 0, 1))
        loft("fl." + L, [(s * 0.175, 0.40, 0.29), (s * 0.175, 0.20, 0.30), (s * 0.175, 0.07, 0.31)], [(0.054, 0.062), (0.046, 0.05), (0.055, 0.06)], 7, dark(SIDE, PAW), up=(0, 0, 1))
        loft("fl." + L, [(s * 0.175, 0.055, 0.25), (s * 0.175, 0.06, 0.33), (s * 0.175, 0.045, 0.42)], [(0.06, 0.055), (0.082, 0.06), (0.055, 0.035)], 7, PAW)
        loft("bu." + L, [(s * 0.14, 0.74, -0.38), (s * 0.165, 0.58, -0.36), (s * 0.165, 0.38, -0.30)], [(0.10, 0.17), (0.10, 0.145), (0.06, 0.075)], 7, dark(SIDE, PAW), up=(0, 0, 1))
        loft("bl." + L, [(s * 0.165, 0.42, -0.30), (s * 0.165, 0.28, -0.42), (s * 0.165, 0.07, -0.40)], [(0.055, 0.062), (0.05, 0.055), (0.052, 0.055)], 7, dark(SIDE, PAW), up=(0, 0, 1))
        loft("bl." + L, [(s * 0.165, 0.055, -0.46), (s * 0.165, 0.06, -0.37), (s * 0.165, 0.045, -0.28)], [(0.06, 0.055), (0.08, 0.06), (0.055, 0.035)], 7, PAW)

    mirror(legs)
    shade = lambda q, n, c: mix(mix(BACK, SIDE, 0.5 - n.y * 0.5), TIP, (-q.z - 0.80) * 2.0)
    loft("tail", [(0, 0.74, -0.50), (0, 0.82, -0.66), (0, 0.88, -0.82)], [0.06, 0.11, 0.135], 8, shade)
    loft("tail2", [(0, 0.86, -0.76), (0, 0.92, -0.92), (0, 1.02, -1.10), (0, 1.18, -1.22)], [0.12, 0.14, 0.10, 0.006], 8, shade)
    for s in (1, -1, 0):
        tuft("tail2", (s * 0.08, 0.95, -0.92), (s * 0.17, 1.10 - abs(s) * 0.05, -1.16), 0.07, 0.045, MANE, TIP, normal=(s, 0.5, 0))

    # đầu to hơn tỉ lệ thật để nhìn rõ mặt từ máy quay trên cao
    at = Vector((0, 0.86, 0.46))
    for p in parts:
        if p["bone"] in ("head", "jaw"):
            p["v"] = [at + (q - at) * 1.22 if q.z > 0.40 or q.y > 1 else q for q in p["v"]]

    # thân ngắn kiểu hoạt hình: đợt đông các con không dính vào nhau
    Z = 0.74
    for p in parts:
        p["v"] = [Vector((q.x * 1.08, q.y, q.z * Z)) for q in p["v"]]

    J = [("root", None, (0, 0.6, 0)), ("hips", "root", (0, 0.68, -0.02)), ("chest", "root", (0, 0.68, 0.0)), ("head", "chest", (0, 0.84, 0.42)), ("jaw", "head", (0, 0.97, 0.80)), ("tail", "hips", (0, 0.74, -0.50)), ("tail2", "tail", (0, 0.87, -0.80))]
    for s, L in ((1, "l"), (-1, "r")):
        J += [("fu." + L, "chest", (s * 0.17, 0.68, 0.30)), ("fl." + L, "fu." + L, (s * 0.175, 0.38, 0.29)), ("bu." + L, "hips", (s * 0.15, 0.66, -0.36)), ("bl." + L, "bu." + L, (s * 0.165, 0.40, -0.30))]

    J = [(n, q, (x * 1.08, y, z * Z)) for n, q, (x, y, z) in J]

    def run(t):
        a = t * TAU
        q = {"root": (0.07 * math.sin(a + 0.6), 0, 0, 0, 0.075 * math.sin(a - 0.7) + 0.03, 0), "hips": (-0.20 * math.sin(a + 2.6), 0, 0), "chest": (0.10 * math.sin(a + 2.6), 0, 0),
             "head": (-0.20 - 0.10 * math.sin(a + 2.2), 0, 0.03 * math.sin(a)), "jaw": (0.22 + 0.10 * math.sin(a), 0, 0), "tail": (0.12 + 0.22 * math.sin(a + 1.2), 0.14 * math.sin(a), 0), "tail2": (0.1 + 0.26 * math.sin(a + 0.3), 0.16 * math.sin(a - 0.6), 0)}
        for u, l, ph, amp in (("fu.l", "fl.l", 0.0, 0.85), ("fu.r", "fl.r", 0.85, 0.85), ("bu.l", "bl.l", 3.0, 0.8), ("bu.r", "bl.r", 3.7, 0.8)):
            p = a + ph
            q[u] = (-amp * math.sin(p) - 0.05, 0, 0)
            q[l] = (0.1 + 1.15 * max(0, math.cos(p)), 0, 0)
        return q

    def die(t):
        # khuỵu chân trước, rồi lăn nghiêng xuống đất
        k = min(1, t / 0.35)
        r = min(1, max(0, (t - 0.2) / 0.5))
        r = r * r * (3 - 2 * r)
        bounce = 0.05 * math.sin(min(1, max(0, (t - 0.7) / 0.3)) * math.pi)
        q = {"root": (0.35 * k * (1 - r), 0.25 * r, 1.5 * r, -0.05 * r, -0.42 * r - 0.12 * k * (1 - r) + bounce, 0), "head": (0.35 * k - 0.5 * r, 0, -0.25 * r), "jaw": (0.5 * r, 0, 0), "tail": (-0.5 * r, 0, 0), "tail2": (-0.4 * r, 0, 0)}
        for u, l, d in (("fu.l", "fl.l", -0.5), ("fu.r", "fl.r", -0.2), ("bu.l", "bl.l", 0.5), ("bu.r", "bl.r", 0.25)):
            q[u] = (d * r - 0.5 * k * (1 - r), 0, 0)
            q[l] = (0.9 * k * (1 - r) + 0.35 * r, 0, 0)
        return q

    return J, {"walk": (0.52, [run(i / 12) for i in range(12)]), "death": (0.75, [die(i / 8) for i in range(9)])}, 1.5


# ───────────── Golem Đá ─────────────


def stone_golem():
    ST, ED, DK = lin("#8490a0"), lin("#9eaaba"), lin("#626c7c")
    MOSS, MOSS_HI = lin("#69a832"), lin("#8cc43e")
    CY, CY_HOT = lin("#25c9f2"), lin("#d2fbff")

    def r(bone, c, rad, n, seed, base=ST, **kw):
        p = rock(bone, c, rad, n, seed, kw.pop("bevel", 0.02), base=base, edge=ED, **kw)
        return p

    def moss(bone, c, rad, seed, rot=(0, 0, 0)):
        p = rock(bone, c, rad, 11, seed, 0.02, rot=rot, base=MOSS, edge=MOSS_HI, jitter=0.4, vary=0.2)
        return paint(p, lambda q, n, col: col * (0.75 + 0.45 * max(0, n.y)))

    body = r("chest", (0, 0.86, -0.02), (0.50, 0.42, 0.38), 22, 5)
    r("root", (0, 0.50, 0), (0.30, 0.18, 0.25), 10, 9, DK, bevel=0)
    # đầu thấp, nhô ra trước ngực, hàm bạnh
    head = r("head", (0, 1.22, 0.22), (0.30, 0.26, 0.28), 18, 14)
    r("head", (0, 1.07, 0.30), (0.27, 0.12, 0.24), 16, 15, ST * 0.9)
    brow = r("head", (0, 1.335, 0.40), (0.30, 0.065, 0.12), 14, 16, DK, rot=(0.25, 0, 0))
    ball("head", "stone", (0, 1.22, 0.42), (0.23, 0.075, 0.07), DK * 0.18, DK * 0.18, 10, 5)
    for s in (1, -1):
        ball("head", "stone", (s * 0.115, 1.22, 0.465), (0.065, 0.058, 0.045), CY, CY_HOT, 9, 5)["glow"] = 1.0
    moss("head", (0.02, 1.46, 0.16), (0.27, 0.075, 0.24), 31, (0.12, 0, 0.05))
    # mầm cây hai lá trên đầu: dễ nhận ra từ xa
    loft("head", [(0.03, 1.48, 0.15), (0.045, 1.57, 0.14), (0.03, 1.65, 0.15)], [0.022, 0.018, 0.012], 5, MOSS * 0.8)
    for s in (1, -1):
        tuft("head", (0.03, 1.64, 0.15), (0.03 + s * 0.23, 1.74, 0.17), 0.075, 0.018, MOSS, MOSS_HI * 1.1, bend=(0, 0.05, 0), normal=(0, 1, 0))
    # cột đá lởm chởm sau lưng
    for x, y, z, h, sd in ((-0.2, 1.16, -0.2, 0.26, 41), (0.12, 1.2, -0.25, 0.32, 42), (0.34, 1.08, -0.16, 0.2, 43)):
        r("chest", (x, y, z), (0.115, h, 0.11), 9, sd, DK if sd != 42 else ST, rot=(-0.45, 0, -x * 0.9))
    moss("chest", (-0.36, 1.17, -0.02), (0.22, 0.07, 0.22), 33, (0, 0, 0.45))

    def limbs(s, L):
        arm = r("arm." + L, (s * 0.60, 1.02, 0.02), (0.20, 0.185, 0.19), 12, 60 + s)
        r("arm." + L, (s * 0.66, 0.80, 0.04), (0.125, 0.17, 0.125), 9, 63 + s, DK, bevel=0)
        fist = r("fist." + L, (s * 0.69, 0.50, 0.08), (0.225, 0.25, 0.225), 16, 66 + s)
        r("fist." + L, (s * 0.53, 0.50, 0.25), (0.08, 0.10, 0.09), 8, 69 + s, ST * 0.9, bevel=0)
        for k in (-1, 0, 1):
            r("fist." + L, (s * 0.70 + k * 0.125, 0.335, 0.24), (0.07, 0.08, 0.075), 8, 72 + k + s * 4, ST * 1.05, bevel=0)
        r("leg." + L, (s * 0.20, 0.34, 0), (0.15, 0.20, 0.155), 10, 80 + s, DK, bevel=0)
        r("leg." + L, (s * 0.21, 0.10, 0.05), (0.19, 0.13, 0.235), 14, 83 + s, flat_y=0.0)
        if s > 0:
            moss("arm.l", (0.63, 1.19, 0.02), (0.17, 0.05, 0.16), 35, (0, 0, -0.35))
        else:
            moss("fist.r", (-0.71, 0.72, 0.06), (0.14, 0.04, 0.14), 36)

    mirror(limbs)
    n0 = len(parts)
    O = (0, 0.86, 0)
    crack("chest", tree(body), (0, 0.15, 1), (0, 1, 0), [(O, [(-0.14, 0.10), (-0.06, -0.06), (0.05, 0.02), (0.13, -0.14)], 0.055), (O, [(-0.06, -0.06), (-0.10, -0.20)], 0.045), (O, [(0.05, 0.02), (0.15, 0.12)], 0.045)])
    for p in parts[n0:]:
        if p["mesh"] == "lava":
            p["glow"] = 1.0
            hot = p["c"][0][1] > 0.4
            p["c"] = [CY_HOT if hot else CY] * len(p["c"])
            p["mesh"] = "stone"

    J = [("root", None, (0, 0.5, 0)), ("chest", "root", (0, 0.55, 0)), ("head", "chest", (0, 1.10, 0.08))]
    for s, L in ((1, "l"), (-1, "r")):
        J += [("arm." + L, "chest", (s * 0.52, 1.06, 0)), ("fist." + L, "arm." + L, (s * 0.66, 0.74, 0.04)), ("leg." + L, "root", (s * 0.19, 0.48, 0))]

    def walk(t):
        a = t * TAU
        sn = math.sin(a)
        return {"root": (0.03, 0.10 * sn, -0.09 * math.cos(a), 0.05 * math.cos(a), 0.045 * abs(sn) - 0.02, 0), "chest": (0.10 + 0.04 * math.cos(2 * a), -0.22 * sn, 0.05 * math.cos(a)), "head": (-0.62, 0.12 * sn, 0.04 * math.cos(a)),
                "leg.l": (-0.55 * sn, 0, 0, 0, 0.10 * max(0, math.cos(a)), 0), "leg.r": (0.55 * sn, 0, 0, 0, 0.10 * max(0, -math.cos(a)), 0),
                "arm.l": (0.50 * sn - 0.1, 0, 0.10), "arm.r": (-0.50 * sn - 0.1, 0, -0.10), "fist.l": (-0.30 - 0.15 * sn, 0, 0), "fist.r": (-0.30 + 0.15 * sn, 0, 0)}

    def die(t):
        # vỡ ra từng khối: mỗi khối rơi, văng ra và xoay
        q = {}
        for n, at, out, rx, rz, d in (("root", 0.5, (0, 0, 0), 0.2, 0, 0.1), ("chest", 0.5, (0, -0.05), -0.5, 0.25, 0.15), ("head", 0.75, (0.12, 0.62), 1.3, 0.5, 0.0), ("arm.l", 0.62, (0.42, 0.1), 0.6, -1.1, 0.05), ("arm.r", 0.62, (-0.45, 0.2), 0.9, 1.2, 0.12),
                                      ("fist.l", 0.05, (0.2, 0.25), 1.2, 0.4, 0.1), ("fist.r", 0.05, (-0.1, 0.3), 0.8, -0.6, 0.0), ("leg.l", 0.02, (0.28, 0.05), 0.5, -0.7, 0.2), ("leg.r", 0.02, (-0.25, -0.1), -0.6, 0.6, 0.15)):
            k = min(1, max(0, (t - d) / 0.55))
            hop = 0.16 * math.sin(min(1, k * 1.4) * math.pi)
            fall = k * k
            drop = {"root": 0.24, "chest": -0.04, "head": 0.24, "arm.l": 0.08, "arm.r": 0.08, "fist.l": -0.08, "fist.r": -0.08}.get(n, -0.22)
            q[n] = (rx * k, 0, rz * k, out[0] * k, hop * (n != "root") - drop * fall, out[1] * k)
        return q

    return J, {"walk": (1.1, [walk(i / 12) for i in range(12)]), "death": (0.8, [die(i / 8) for i in range(9)])}, 1.55


# ───────────── Dơi Quỷ ─────────────


def bat():
    FUR, FUR_D, BELLY = lin("#b03fb4"), lin("#7c2c96"), lin("#f7a8de")
    WING, WING_HI, BONE = lin("#f0446e"), lin("#ff9a6a"), lin("#4a1a5c")
    EYE, EYE_HOT, TEETH = lin("#ffe02a"), lin("#fffbc0"), lin("#fff6e0")

    b = ball("body", "stone", (0, 0.62, 0), (0.36, 0.34, 0.33), FUR, FUR, 12, 8)
    b["smooth"] = 70
    paint(b, lambda q, n, c: mix(FUR, BELLY, 1.6 - (Vector((q.x, q.y - 0.50, q.z - 0.33)).length) * 5.5) if n.z > 0.1 else mix(FUR, FUR_D, n.y * 0.8 + 0.1))
    # chỏm lông trên đầu
    for i, (x, L) in enumerate(((0, 0.26), (0.09, 0.2), (-0.09, 0.2))):
        tuft("body", (x, 0.90, 0.04), (x * 2.1, 0.92 + L, -0.10), 0.075, 0.05, FUR_D, BELLY, bend=(0, 0.03, 0.02), normal=(0, 0.3, 1))
    for s in (1, -1):
        for k in range(3):
            tuft("body", (s * (0.10 + 0.09 * k), 0.40 + 0.07 * k, -0.12), (s * (0.16 + 0.13 * k), 0.24 + 0.08 * k, -0.30), 0.075, 0.05, FUR, FUR_D, normal=(s, 0, -0.6))

    def face(s, _):
        # tai to
        loft("body", [(s * 0.19, 0.84, 0.02), (s * 0.27, 1.02, 0.02), (s * 0.36, 1.28, -0.02)], [(0.11, 0.055), (0.10, 0.045), (0.005, 0.005)], 6, lambda q, n, c: BELLY if n.z > 0.55 else mix(FUR, FUR_D, (q.y - 0.8) * 2), smooth=0, up=(0, 0, 1) if False else (0, 1, 0))
        # mắt to rực sáng, mí xếch giận dữ
        ball("body", "stone", (s * 0.135, 0.70, 0.255), (0.118, 0.115, 0.075), FUR_D * 0.35, FUR_D * 0.35, 10, 6)["smooth"] = 70
        e = ball("body", "stone", (s * 0.135, 0.695, 0.285), (0.098, 0.095, 0.072), EYE, EYE_HOT, 10, 6)
        e["glow"] = 1.0
        ball("body", "stone", (s * 0.12, 0.69, 0.352), (0.026, 0.045, 0.014), FUR_D * 0.15, FUR_D * 0.15, 7, 4)
        tuft("body", (s * 0.02, 0.765, 0.345), (s * 0.29, 0.885, 0.22), 0.055, 0.045, FUR_D, FUR_D * 0.8)
        tuft("body", (s * 0.055, 0.535, 0.315), (s * 0.06, 0.42, 0.335), 0.024, 0.024, TEETH, TEETH, normal=(0, 0, 1))
        loft("foot." + _, [(s * 0.12, 0.34, 0.06), (s * 0.13, 0.24, 0.08), (s * 0.13, 0.20, 0.16)], [0.035, 0.032, 0.012], 5, BONE)

        # cánh: hai đốt, màng giữa các ngón có viền lượn
        def w(x, y, z=0.0):
            return Vector((s * x, y, z))

        sh, el = w(0.28, 0.74, -0.06), w(0.66, 0.98, -0.10)
        A, B = w(0.30, 0.42, -0.08), w(0.62, 0.50, -0.12)
        mem = lambda ps, bone, k: plate(bone, (ps if s > 0 else ps[::-1]), 0.018, mix(WING, WING_HI, k), mix(WING, WING_HI, k) * 0.8)
        mem([sh, A, w(0.45, 0.53, -0.10), B, el], "wing." + _, 0.1)
        tips = [w(1.36, 1.10, -0.06), w(1.28, 0.66, -0.10), w(0.98, 0.40, -0.12)]
        mid = [w(1.20, 0.84, -0.09), w(1.05, 0.60, -0.11), w(0.80, 0.53, -0.12)]
        mem([el, mid[0], tips[0]], "tip." + _, 0.75)
        mem([el, tips[1], mid[0]], "tip." + _, 0.45)
        mem([el, mid[1], tips[1]], "tip." + _, 0.6)
        mem([el, tips[2], mid[1]], "tip." + _, 0.3)
        mem([el, mid[2], tips[2]], "tip." + _, 0.4)
        mem([el, B, mid[2]], "tip." + _, 0.15)
        loft("wing." + _, [sh, el], [0.045, 0.036], 6, BONE)
        for t in tips:
            loft("tip." + _, [el, el.lerp(t, 0.5) + Vector((0, 0.02, 0.01)), t], [0.034, 0.024, 0.008], 5, BONE)
        tuft("tip." + _, el, el + Vector((s * -0.02, 0.17, 0.05)), 0.028, 0.028, TEETH * 0.9, TEETH, normal=(0, 0, 1))

    mirror(face)
    ball("body", "stone", (0, 0.61, 0.335), (0.035, 0.028, 0.03), FUR_D * 0.5, FUR_D * 0.5, 6, 4)

    J = [("body", None, (0, 0.62, 0))]
    for s, L in ((1, "l"), (-1, "r")):
        J += [("wing." + L, "body", (s * 0.27, 0.74, -0.06)), ("tip." + L, "wing." + L, (s * 0.66, 0.98, -0.10)), ("foot." + L, "body", (s * 0.12, 0.34, 0.06))]

    def fly(t):
        a = t * TAU
        up = math.sin(a)
        lag = math.sin(a - 0.9)
        q = {"body": (-0.12 + 0.07 * math.cos(a), 0, 0, 0, -0.09 * math.sin(a - 0.3), 0)}
        for s, L in ((1, "l"), (-1, "r")):
            q["wing." + L] = (0, s * -0.18, s * (0.62 * up + 0.02))
            q["tip." + L] = (0, s * 0.12, s * (0.55 * lag - 0.12))
            q["foot." + L] = (0.35 + 0.2 * math.cos(a), 0, 0)
        return q

    def die(t):
        k = t * t * (3 - 2 * t)
        q = {"body": (-1.45 * k, 2.6 * k, 0.4 * math.sin(t * math.pi), 0, -0.36 * k, 0)}
        for s, L in ((1, "l"), (-1, "r")):
            q["wing." + L] = (0, s * -0.3 * k, s * (0.9 * math.sin(t * 9) * (1 - k) - 0.35 * k))
            q["tip." + L] = (0, 0, s * (0.9 * math.sin(t * 9 - 1) * (1 - k) - 0.1 * k))
            q["foot." + L] = (-0.5 * k, 0, 0)
        return q

    return J, {"walk": (0.5, [fly(i / 12) for i in range(12)]), "death": (0.7, [die(i / 8) for i in range(9)])}, 1.28


for name, make in (("wolf", wolf), ("golem-da", stone_golem), ("bat", bat)):
    if ONLY and ONLY != name:
        continue
    parts.clear()
    joints, clips, height = make()
    geo = save(os.path.join(OUT, name + ".glb"), name, parts, joints, clips, dict(height=height), reach=0.35, floor=0.5)
    if SHOTS:
        walk, death = clips["walk"][1], clips["death"][1]
        c = (0, height * 0.5, 0)
        shoot(os.path.join(SHOTS, name + "-a"), [(geo, walk[0])], [("truoc", 0, 0.1), ("cheo", 0.7, 0.35), ("ben", 1.57, 0.1), ("sau", 2.6, 0.7), ("game", 0.4, 0.85)], 420, height * 1.9, c)
        shoot(os.path.join(SHOTS, name + "-w"), [(geo, walk[i]) for i in (2, 4, 6, 8, 10)], [("g", 0.9, 0.4)], 300, height * 1.9, c)
        shoot(os.path.join(SHOTS, name + "-d"), [(geo, death[i]) for i in (1, 3, 5, 6, 8)], [("g", 0.6, 0.6)], 300, height * 1.9, c)
