"""
Dựng ba con quái thường của game Pháo Đài Pha Lê bằng Blender chạy nền (docs/ai-reviews/phao-dai/PLAN-do-hoa-moi.md, mục 8):
wolf "Sói Bóng Đêm", golem-da "Golem Đá", bat "Dơi Quỷ". Thiết kế riêng của dự án.

  blender -b --python-use-system-env --python scripts/phao-dai-quai.py -- public/games/phao-dai/chars [thư-mục-ảnh] [wolf|golem-da|bat]

Mỗi con là các khối cứng gắn vào khớp. Động tác (đi lặp lại; ngã, đánh một lần) tính sẵn thành vài tư thế, ghi trong extras.clips;
components/phao-dai/creatures.ts đọc ra và nướng thành khung hình cho InstancedMesh.
"""
import math
import os
import sys

import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from phao_dai_blender import Clay, add, ball, chisel, crack, ellipse, lin, loft, mirror, mix, paint, parts, plate, rock, save, shoot, soften, tree, tuft, wash  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1 :]
OUT = ARGS[0]
SHOTS = (ARGS[1] or None) if len(ARGS) > 1 else None
ONLY = ARGS[2] if len(ARGS) > 2 else None
TAU = math.tau


def top_down(top, side, belly):
    """Lưng đậm, sườn vừa, bụng nhạt"""
    return lambda q, n, c: mix(side, top, n.y * 1.3) if n.y > 0 else mix(side, belly, -n.y * 1.5)


def slim(ps, skip_base=False):
    """
    Bỏ tam giác không bao giờ nhìn thấy, không đổi hình: đỉnh trùng ở cực cầu và đầu nhọn túm lông, mặt lọt hẳn trong một khối lồi cùng khớp.
    skip_base: bỏ cả mặt gốc của túm lông (gốc đã cắm sâu trong thân).
    """
    ps = [p for p in ps if not p.get("clay") and "vc" not in p]
    for p in ps:
        gap = 0.0125 if "smooth" in p else 1e-5
        to = []
        for i, v in enumerate(p["v"]):
            to.append(next((k for k in range(i) if to[k] == k and (p["v"][k] - v).length < gap), i))
        base = len(p["f"]) - 2 if skip_base and p.get("smooth") == 20 else -1
        keep = [(list(dict.fromkeys(to[i] for i in f)), c, k == base) for k, (f, c) in enumerate(zip(p["f"], p["c"]))]
        p["f"], p["c"], p["base"] = [[q[j] for q in keep if len(q[0]) > 2] for j in range(3)]

    def planes(p):
        out, edges = [], {}
        for f in p["f"]:
            for a, b in zip(f, f[1:] + f[:1]):
                edges[min(a, b), max(a, b)] = edges.get((min(a, b), max(a, b)), 0) + 1
            vs = [p["v"][i] for i in f]
            n = sum(((vs[i] - vs[0]).cross(vs[i + 1] - vs[0]) for i in range(1, len(vs) - 1)), Vector())
            if n.length > 1e-7:
                out.append((n.normalized(), vs[0]))
        # chỉ khối kín mới che được (dải vết nứt gần phẳng cũng "lồi")
        ok = all(k == 2 for k in edges.values()) and all(n.dot(q - o) < 0.004 for n, o in out for q in p["v"])
        return out if ok else None

    hull = [(p, planes(p)) for p in ps if not p.get("glow")]
    for p in ps:
        near = [h for q, h in hull if h and q is not p and q["bone"] == p["bone"]]
        inside = lambda x: any(all(n.dot(x - o) < -0.006 for n, o in h) for h in near)
        keep = []
        for f, c, base in zip(p["f"], p["c"], p.pop("base")):
            vs = [p["v"][i] for i in f]
            if not base and not all(inside(x) for x in (*vs, sum(vs, Vector()) / len(vs), *((a + b) / 2 for a, b in zip(vs, vs[1:] + vs[:1])))):
                keep.append((f, c))
        p["f"], p["c"] = [q[0] for q in keep], [q[1] for q in keep]


def flat_crack(p):
    """Dải vết nứt của crack(): bỏ hàng đỉnh giữa, còn một nửa số tam giác"""
    p["f"] = [[a[0], b[1], b[2], a[3]] for a, b in zip(p["f"][::2], p["f"][1::2])]
    p["c"] = p["c"][::2]


def stages(n, marks):
    """Các tư thế mốc [(số thứ tự khung, tư thế)…] → n khung, chuyển êm giữa hai mốc"""
    out = []
    for i in range(n):
        (a, p), (b, q) = next((u, v) for u, v in zip(marks, marks[1:]) if i <= v[0])
        k = (i - a) / (b - a)
        k = k * k * (3 - 2 * k)
        six = lambda d, j: (*d.get(j, ()), *(0,) * (6 - len(d.get(j, ()))))
        out.append({j: tuple(x + (y - x) * k for x, y in zip(six(p, j), six(q, j))) for j in {**p, **q}})
    return out


# ───────────── Sói Bóng Đêm ─────────────


def monster_eye(clay, bone, org, view, r, iris, hot, rim, s=1, slant=0.45, lid=0.35, pupil=(0.30, 0.72), look=(0, 0), lift=0.006, glow=0.75, n=12):
    """Mắt to có mí xếch, viền đậm, tròng chuyển sắc, con ngươi đứng, hai đốm sáng"""
    cut = (s * slant, r[1] * lid)
    dark = rim * 0.35
    clay.patch(bone, org, ellipse(r[0] * 1.24, r[1] * 1.22, n, cut=(cut[0], cut[1] + r[1] * 0.20)), view, dark, lift)
    clay.patch(bone, org, ellipse(r[0], r[1], n, cut=cut), view, iris, lift * 2.0, glow, dome=r[0] * 0.12, c1=hot)
    clay.patch(bone, org, ellipse(r[0] * pupil[0], r[1] * pupil[1], 8, cut=(cut[0], cut[1] * 0.9), dx=look[0], dy=look[1]), view, dark * 0.5, lift * 3.2 + r[0] * 0.12)
    white = np.ones(3)
    clay.patch(bone, org, ellipse(r[0] * 0.22, r[1] * 0.22, 6, dx=-r[0] * 0.30 + look[0], dy=min(r[1] * 0.30, cut[1] * 0.6)), view, white, lift * 4.2 + r[0] * 0.12, 1.0)
    clay.patch(bone, org, ellipse(r[0] * 0.11, r[1] * 0.11, 5, dx=r[0] * 0.28 + look[0], dy=-r[1] * 0.32), view, white, lift * 4.2 + r[0] * 0.10, 1.0)


def wolf():
    BACK, SIDE, BELLY = lin("#4b46bd"), lin("#7772ea"), lin("#dcd8ff")
    MANE, TIP = lin("#6d47dc"), lin("#f0c8ff")
    PAW, NOSE = lin("#2f2c6b"), lin("#17152e")
    EYE, EYE_HOT, TEETH = lin("#ffae12"), lin("#fff59a"), lin("#fff6e0")
    MOUTH, PINK = lin("#7d1f3f"), lin("#f08fd0")
    X, Zz = 1.0, 1.0

    # ── thân + chân: một khối liền ──
    c = Clay()
    trunk = lambda v: "hips" if v.z < -0.04 else "chest"
    c.ball((0, 0.70, -0.26), (0.205, 0.205, 0.20), SIDE, "hips")
    c.limb([(0, 0.70, -0.22), (0, 0.69, 0.06)], [0.175, 0.19], SIDE, trunk, 0.06)
    c.ball((0, 0.71, 0.15), (0.265, 0.275, 0.24), SIDE, "chest", 0.06)
    c.limb([(0, 0.84, -0.40), (0, 0.885, -0.10), (0, 0.95, 0.16)], [0.06, 0.075, 0.09], BACK, trunk, 0.07, kc=0.09)
    c.ball((0, 0.60, 0.22), (0.19, 0.20, 0.175), BELLY, "chest", 0.05, kc=0.06)
    c.ball((0, 0.56, -0.02), (0.15, 0.08, 0.22), BELLY, trunk, 0.05, kc=0.06)

    def legs(s, L):
        c.limb([(s * 0.17, 0.68, 0.16), (s * 0.185, 0.50, 0.19), (s * 0.185, 0.37, 0.205)], [0.125, 0.098, 0.074], SIDE, "fu." + L, 0.04)
        sock = lambda P, t: mix(0, 1, 0) + SIDE + (PAW - SIDE) * np.clip((0.36 - P[:, 1:2]) * 5.5, 0, 1)
        c.limb([(s * 0.185, 0.38, 0.205), (s * 0.185, 0.22, 0.215), (s * 0.188, 0.10, 0.23)], [0.074, 0.060, 0.066], sock, "fl." + L, 0.03)
        c.ball((s * 0.19, 0.072, 0.268), (0.098, 0.074, 0.122), PAW, "fl." + L, 0.03)
        for k in (-1, 0, 1):
            c.ball((s * 0.19 + k * 0.052, 0.052, 0.362 - abs(k) * 0.02), (0.036, 0.046, 0.044), PAW * 1.25, "fl." + L, 0.010)
        c.ball((s * 0.155, 0.62, -0.27), (0.125, 0.185, 0.155), SIDE, "bu." + L, 0.04)
        c.limb([(s * 0.17, 0.52, -0.22), (s * 0.178, 0.39, -0.205)], [0.095, 0.072], SIDE, "bu." + L, 0.04)
        c.limb([(s * 0.178, 0.40, -0.21), (s * 0.18, 0.27, -0.30), (s * 0.18, 0.10, -0.29)], [0.070, 0.056, 0.062], sock, "bl." + L, 0.03)
        c.ball((s * 0.182, 0.068, -0.25), (0.092, 0.070, 0.115), PAW, "bl." + L, 0.03)
        for k in (-1, 0, 1):
            c.ball((s * 0.182 + k * 0.048, 0.050, -0.162 - abs(k) * 0.02), (0.034, 0.044, 0.04), PAW * 1.25, "bl." + L, 0.010)
        # lông đùi
        c.tuft((s * 0.20, 0.62, -0.34), (s * 0.25, 0.50, -0.50), 0.055, SIDE, BELLY, "bu." + L, (s * 0.02, -0.02, 0))

    mirror(legs)
    # đuôi xù cong lên
    up = lambda P, t: mix(BACK, SIDE, 0.5) + (TIP - mix(BACK, SIDE, 0.5)) * np.clip(t * 2.0 - 0.95, 0, 1)[:, None]
    c.limb([(0, 0.76, -0.40), (0, 0.84, -0.54), (0, 0.97, -0.70), (0, 1.13, -0.82), (0, 1.30, -0.86), (0, 1.36, -0.85)], [0.065, 0.11, 0.145, 0.130, 0.060, 0.02], up, lambda v: "tail" if v.z > -0.585 else "tail2", 0.04)
    for s in (1, -1):
        c.tuft((s * 0.07, 0.92, -0.70), (s * 0.20, 1.13, -0.90), 0.065, SIDE, TIP, "tail2", (s * 0.05, 0, -0.02))
        c.tuft((s * 0.06, 1.08, -0.82), (s * 0.15, 1.33, -0.93), 0.06, MANE, TIP, "tail2", (s * 0.04, 0, -0.02))
    c.tuft((0, 1.18, -0.84), (0, 1.50, -0.80), 0.085, mix(SIDE, TIP, 0.5), TIP, "tail2", (0, 0.02, -0.06))
    c.tuft((0, 0.90, -0.74), (0, 1.12, -1.02), 0.07, SIDE, TIP, "tail2", (0, -0.03, -0.04))
    # bờm: vòng lông quanh cổ và dải dọc lưng
    for (x, y, z), (x1, y1, z1), w in (
        ((0.00, 1.02, 0.12), (0.00, 1.27, -0.12), 0.085), ((0.00, 0.96, -0.06), (0.00, 1.14, -0.30), 0.075), ((0.00, 0.89, -0.22), (0.00, 1.01, -0.44), 0.06),
        ((0.14, 0.97, 0.14), (0.25, 1.19, -0.08), 0.082), ((0.12, 0.90, -0.03), (0.21, 1.06, -0.26), 0.07),
        ((0.22, 0.86, 0.17), (0.385, 0.98, -0.02), 0.082), ((0.19, 0.80, 0.02), (0.31, 0.86, -0.20), 0.068),
        ((0.24, 0.72, 0.20), (0.395, 0.72, 0.03), 0.075), ((0.20, 0.60, 0.22), (0.33, 0.51, 0.09), 0.062)):
        for s in (1, -1) if x else (1,):
            top = np.clip((y - 0.6) * 2.2, 0, 1)
            c.tuft((s * x, y, z), (s * x1, y1, z1), w, mix(SIDE, MANE, top), mix(BELLY, TIP, top), "chest", (s * 0.04 if x else 0, 0.05, 0.02), 0.025)
    # yếm lông trước ngực
    for x, y, y1, z in ((0, 0.72, 0.46, 0.40), (0.10, 0.74, 0.52, 0.37), (-0.10, 0.74, 0.52, 0.37)):
        c.tuft((x, y, 0.33), (x * 1.5, y1, z), 0.075, BELLY, np.ones(3) * 0.95, "chest", (0, 0, 0.05), 0.025)
    c.mesh(1080, 0.018, wash(0.0, 1.05), edge=0.22, cavity=0.35, mirrored=True)

    # ── đầu ──
    h = Clay()
    h.limb([(0, 0.86, 0.22), (0, 1.02, 0.36)], [0.21, 0.22], SIDE, "head", 0.05)
    h.ball((0, 1.12, 0.44), (0.315, 0.265, 0.265), SIDE, "head", 0.05)
    h.ball((0, 1.25, 0.38), (0.20, 0.14, 0.20), BACK, "head", 0.06, kc=0.12)
    for s in (1, -1):
        h.ball((s * 0.17, 1.02, 0.50), (0.165, 0.135, 0.17), mix(SIDE, BELLY, 0.75), "head", 0.06, kc=0.05)
    # mõm ngắn, sống mũi sẫm
    h.limb([(0, 1.02, 0.62), (0, 1.005, 0.80)], [0.135, 0.098], BELLY, "head", 0.05, kc=0.04)
    h.limb([(0, 1.19, 0.62), (0, 1.095, 0.78)], [0.075, 0.055], mix(BACK, SIDE, 0.4), "head", 0.045, kc=0.03)
    h.ball((0, 0.90, 0.70), (0.085, 0.05, 0.16), MOUTH, "head", 0.02, kc=0.01, cut=True)
    for s in (1, -1):
        # mày rậm chúi vào giữa
        h.limb([(s * 0.055, 1.175, 0.695), (s * 0.145, 1.232, 0.700), (s * 0.252, 1.300, 0.585)], [0.040, 0.052, 0.020], PAW * 1.1, "head", 0.018, kc=0.012)
        # tai to, lòng tai hồng
        h.limb([(s * 0.185, 1.28, 0.40), (s * 0.235, 1.44, 0.375), (s * 0.275, 1.64, 0.33)], [0.112, 0.082, 0.008], mix(BACK, SIDE, 0.3), "head", 0.035, ((s * 0.25, 0.05, 1), 0.5), c1=PAW)
        h.limb([(s * 0.200, 1.325, 0.475), (s * 0.240, 1.43, 0.437), (s * 0.268, 1.55, 0.385)], [0.052, 0.042, 0.006], PINK, "head", 0.012, kc=0.012, cut=True)
        # lông má ba chùm
        for (x, y, z), (x1, y1, z1), w in (((0.25, 1.10, 0.42), (0.455, 1.13, 0.27), 0.075), ((0.25, 1.01, 0.44), (0.44, 0.96, 0.30), 0.075), ((0.20, 0.93, 0.46), (0.33, 0.80, 0.36), 0.068)):
            h.tuft((s * x, y, z), (s * x1, y1, z1), w, mix(SIDE, BELLY, 0.35), BELLY, "head", (s * 0.03, 0.02, 0.02), 0.025)
    # chỏm lông trán
    for s, y, w in ((0, 1.60, 0.075), (0.09, 1.52, 0.06), (-0.09, 1.52, 0.06)):
        h.tuft((s, 1.33, 0.38), (s * 2.0, y, 0.20), w, MANE, TIP, "head", (0, 0.06, 0.04), 0.025)
    h.mesh(700, 0.016, wash(0.72, 1.45, 0.72, 1.12), edge=0.20, cavity=0.30, mirrored=True)
    for s in (1, -1):
        monster_eye(h, "head", (s * 0.158, 1.135, 0.6), (s * 0.42, 0.12, 1), (0.094, 0.096), EYE, EYE_HOT, PAW, s, 0.42, 0.32, (0.30, 0.62), (-s * 0.014, -0.004))
        loft("head", [(s * 0.066, 0.955, 0.80), (s * 0.068, 0.905, 0.815), (s * 0.066, 0.85, 0.815)], [0.024, 0.020, 0.002], 5, TEETH, smooth=80, up=(0, 0, 1))
    nose = ball("head", "stone", (0, 1.055, 0.885), (0.062, 0.046, 0.042), NOSE, NOSE, 9, 5)
    soften(nose, lambda v, n, q: NOSE + np.ones(3) * 0.35 * max(0, n.y * 0.6 + n.z * 0.5 - 0.72) * 3)
    # hàm dưới, lưỡi
    j = Clay()
    j.limb([(0, 0.885, 0.56), (0, 0.865, 0.72), (0, 0.872, 0.83)], [0.085, 0.066, 0.040], BELLY * 0.92, "jaw", 0.03, ((0, 1, 0), 0.6))
    j.mesh(90, 0.016, wash(0.80, 0.95, 0.75, 1.0), mirrored=True)
    t = loft("jaw", [(0, 0.922, 0.60), (0, 0.918, 0.74), (0, 0.905, 0.86)], [(0.05, 0.016), (0.05, 0.016), (0.022, 0.012)], 6, lin("#ff7f96"), smooth=80)
    soften(t)

    J = [("root", None, (0, 0.6, 0)), ("hips", "root", (0, 0.68, -0.015)), ("chest", "root", (0, 0.68, 0.0)), ("head", "chest", (0, 0.88, 0.28)), ("jaw", "head", (0, 0.93, 0.56)), ("tail", "hips", (0, 0.76, -0.40)), ("tail2", "tail", (0, 0.89, -0.60))]
    for s, L in ((1, "l"), (-1, "r")):
        J += [("fu." + L, "chest", (s * 0.18, 0.64, 0.17)), ("fl." + L, "fu." + L, (s * 0.185, 0.38, 0.205)), ("bu." + L, "hips", (s * 0.165, 0.62, -0.25)), ("bl." + L, "bu." + L, (s * 0.178, 0.40, -0.21))]

    def run(t):
        a = t * TAU
        q = {"root": (0.07 * math.sin(a + 0.6), 0, 0, 0, 0.075 * math.sin(a - 0.7) + 0.03, 0), "hips": (-0.20 * math.sin(a + 2.6), 0, 0), "chest": (0.10 * math.sin(a + 2.6), 0, 0),
             "head": (-0.20 - 0.10 * math.sin(a + 2.2), 0, 0.03 * math.sin(a)), "jaw": (0.22 + 0.10 * math.sin(a), 0, 0), "tail": (0.12 + 0.22 * math.sin(a + 1.2), 0.14 * math.sin(a), 0), "tail2": (0.1 + 0.26 * math.sin(a + 0.3), 0.16 * math.sin(a - 0.6), 0)}
        for u, l, ph, amp in (("fu.l", "fl.l", 0.0, 0.74), ("fu.r", "fl.r", 0.85, 0.74), ("bu.l", "bl.l", 3.0, 0.70), ("bu.r", "bl.r", 3.7, 0.70)):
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

    # cắn: thu mình lấy đà, chồm tới há mõm, ngoạm xuống rồi lùi về
    def legs4(fu, fl, bu, bl):
        return {k + L: (v, 0, 0) for L in (".l", ".r") for k, v in (("fu", fu), ("fl", fl), ("bu", bu), ("bl", bl))}

    stand = {"root": (0, 0, 0, 0, 0.01, 0), "head": (-0.2, 0, 0), "jaw": (0.18, 0, 0), "tail": (0.12, 0, 0), "tail2": (0.1, 0, 0), **legs4(-0.05, 0.1, -0.05, 0.1)}
    crouch = {"root": (-0.02, 0, 0, 0, -0.115, -0.13), "chest": (0.06, 0, 0), "head": (-0.12, 0, 0), "jaw": (0.3, 0, 0), "tail": (-0.35, 0, 0), "tail2": (-0.2, 0, 0), **legs4(-0.62, 1.25, -0.62, 1.15)}
    leap = {"root": (-0.34, 0, 0, 0, 0.14, 0.24), "chest": (-0.10, 0, 0), "head": (-0.10, 0, 0), "jaw": (0.9, 0, 0), "tail": (0.45, 0, 0), "tail2": (0.4, 0, 0), **legs4(-0.85, 0.75, 0.75, 0.1)}
    bite = {"root": (0.10, 0, 0.05, 0, 0.0, 0.34), "chest": (0.12, 0, 0), "head": (0.14, 0, 0.12), "jaw": (-0.08, 0, 0), "tail": (0.6, 0, 0), "tail2": (0.5, 0, 0), **legs4(-0.40, 0.45, 0.35, 0.05)}
    shake = {**bite, "root": (0.06, 0, -0.05, 0, 0.0, 0.28), "head": (0.02, 0.1, -0.22), "jaw": (0.0, 0, 0)}
    attack = stages(9, [(0, stand), (2, crouch), (4, leap), (5, bite), (6, shake), (8, stand)])

    return J, {"walk": (0.52, [run(i / 12) for i in range(12)]), "death": (0.75, [die(i / 8) for i in range(9)]), "attack": (0.5, attack)}, 1.5


# ───────────── Golem Đá ─────────────


def stone_golem():
    ST, ED, DK = lin("#7f8da3"), lin("#c3cfdf"), lin("#5f6c84")
    MOSS, MOSS_HI = lin("#4f9a2c"), lin("#b4e04a")
    CY, CY_HOT = lin("#1fc4f5"), lin("#dcfdff")
    tint = wash(0.0, 1.45, 0.60, 1.10, 0.16)

    ray = lambda v, n, c: tint(np.array(v)[None], np.array(n)[None], np.array(c)[None])[0]

    def r(bone, c, rad, n, seed, base=ST, bevel=0.022, edge=0.62, **kw):
        kw.setdefault("jitter", 0.3)
        p = rock(bone, c, rad, n, seed, bevel, base=base, edge=mix(base, ED, edge), vary=0.10, **kw)
        p["tone"] = ray
        return chisel(p) if bevel else p

    def moss(bone, tris, *lumps):
        """Đệm rêu: các nắm tròn hoà vào nhau, mép dưới sẫm, ngọn sáng vàng"""
        c = Clay()
        ys = [a[1] + r[1] for a, r, *_ in lumps]
        for at, r, *more in lumps:
            c.ball(at, r, MOSS, bone, 0.05, more[0] if more else (0, 0, 0))
        lo, hi = min(a[1] - r[1] * 0.5 for a, r, *_ in lumps), max(ys)

        def green(V, N, col):
            k = np.clip((V[:, 1:2] - lo) / (hi - lo) * 0.5 + N[:, 1:2] * 0.55, 0, 1)
            return MOSS * 0.62 + (MOSS_HI - MOSS * 0.62) * k

        return c.mesh(tris, 0.022, green, edge=0.1, cavity=0.3)

    body = r("chest", (0, 0.88, -0.03), (0.50, 0.40, 0.38), 17, 5)
    r("chest", (0, 0.615, 0.05), (0.34, 0.14, 0.28), 11, 8, mix(ST, DK, 0.5))
    r("root", (0, 0.49, 0), (0.29, 0.17, 0.24), 10, 9, DK, 0.0)
    # đầu: hàm bạnh trề ra, dải mắt tối, mày đá chúi vào giữa, răng đá chìa lên hai bên mép
    r("head", (0, 1.27, 0.17), (0.31, 0.25, 0.26), 15, 14)
    r("head", (0, 1.055, 0.30), (0.30, 0.125, 0.25), 13, 15, ST * 0.97)
    ball("head", "stone", (0, 1.225, 0.385), (0.262, 0.098, 0.080), DK * 0.14, DK * 0.14, 8, 4)
    for s in (1, -1):
        r("head", (s * 0.150, 1.372, 0.405), (0.180, 0.060, 0.120), 9, 16 + s, mix(ST, DK, 0.25), 0.016, rot=(0.10, 0, s * 0.30))
        tuft("head", (s * 0.195, 1.11, 0.490), (s * 0.205, 1.235, 0.505), 0.042, 0.032, ED, np.ones(3), normal=(0, 0, 1))
    for s in (1, -1):
        e = ball("head", "stone", (s * 0.122, 1.240, 0.440), (0.084, 0.076, 0.046), CY, CY_HOT, 10, 5)
        e["glow"] = 1.0
        soften(e, lambda v, n, q: mix(CY, CY_HOT, 1.25 - ((v.x - s * 0.122) ** 2 + (v.y - 1.240) ** 2) ** 0.5 * 22))
        ball("head", "stone", (s * 0.122 - 0.026, 1.262, 0.480), (0.020, 0.020, 0.010), np.ones(3), np.ones(3), 6, 2)["glow"] = 1.0

    moss("head", 130, ((0.00, 1.475, 0.14), (0.25, 0.075, 0.22)), ((0.15, 1.44, 0.28), (0.12, 0.065, 0.11)), ((-0.13, 1.45, 0.29), (0.11, 0.06, 0.10)), ((-0.23, 1.41, 0.10), (0.095, 0.085, 0.12)), ((0.23, 1.41, 0.06), (0.09, 0.10, 0.12)), ((0.02, 1.465, 0.36), (0.13, 0.055, 0.10)))
    # mầm cây hai lá
    soften(loft("head", [(0.02, 1.50, 0.15), (0.045, 1.60, 0.14), (0.02, 1.69, 0.15)], [0.028, 0.020, 0.016], 5, MOSS, smooth=80))
    for s in (1, -1):
        leaf = loft("head", [(0.02, 1.68, 0.15), (0.02 + s * 0.09, 1.77, 0.17), (0.02 + s * 0.19, 1.785, 0.19), (0.02 + s * 0.285, 1.735, 0.20)], [(0.016, 0.014), (0.068, 0.018), (0.062, 0.016), (0.004, 0.004)], 6, MOSS, smooth=80, up=(0, 1, 0) if False else (0.0, 0.2, 1))
        soften(leaf, lambda v, n, q: mix(MOSS, MOSS_HI * 1.15, abs(v.x - 0.02) * 3.2 + n.y * 0.25))

    # lưng: ba cột đá, rêu vai
    for x, y, z, h, sd in ((-0.2, 1.18, -0.2, 0.26, 41), (0.12, 1.24, -0.25, 0.33, 42), (0.34, 1.10, -0.16, 0.2, 43)):
        r("chest", (x, y, z), (0.12, h, 0.115), 9, sd, mix(DK, ST, 0.35) if sd != 42 else ST, 0.016 if sd == 42 else 0.0, rot=(-0.45, 0, -x * 0.9))
    moss("chest", 64, ((-0.33, 1.235, -0.02), (0.17, 0.055, 0.19), (0, 0, 0.35)), ((-0.40, 1.16, 0.15), (0.08, 0.075, 0.08)), ((-0.22, 1.265, -0.12), (0.12, 0.05, 0.12)))

    def limbs(s, L):
        r("arm." + L, (s * 0.60, 1.02, 0.02), (0.215, 0.20, 0.205), 12, 60 + s)
        r("arm." + L, (s * 0.66, 0.79, 0.04), (0.125, 0.17, 0.125), 9, 63 + s, DK, 0.0)
        r("fist." + L, (s * 0.69, 0.51, 0.05), (0.235, 0.235, 0.215), 13, 66 + s, bevel=0.024)
        for k in (-1, 0, 1):
            r("fist." + L, (s * 0.70 + k * 0.137, 0.345 - abs(k) * -0.012, 0.215), (0.074, 0.092, 0.090), 9, 72 + k + s * 4, ST * 1.12, 0.0)
        r("fist." + L, (s * 0.515, 0.49, 0.215), (0.085, 0.108, 0.10), 9, 69 + s, ST * 1.10, 0.0, rot=(0, 0, s * 0.4))
        r("leg." + L, (s * 0.20, 0.34, 0), (0.15, 0.20, 0.155), 9, 80 + s, DK, 0.0)
        r("leg." + L, (s * 0.21, 0.11, 0.05), (0.195, 0.14, 0.24), 11, 83 + s, flat_y=0.0)
        if s > 0:
            moss("arm.l", 64, ((0.62, 1.195, 0.02), (0.155, 0.05, 0.15), (0, 0, -0.3)), ((0.70, 1.125, 0.13), (0.07, 0.075, 0.065)), ((0.55, 1.20, -0.06), (0.10, 0.05, 0.10)))
        else:
            moss("fist.r", 40, ((-0.71, 0.715, 0.04), (0.14, 0.042, 0.13)), ((-0.79, 0.675, 0.11), (0.065, 0.06, 0.06)))

    mirror(limbs)
    n0 = len(parts)
    O = (0, 0.80, 0)
    crack("chest", tree(body), (0, 0.15, 1), (0, 1, 0), [(O, [(-0.24, 0.14), (-0.11, -0.02), (0.05, 0.05), (0.17, -0.13)], 0.075), (O, [(-0.11, -0.02), (-0.15, -0.15)], 0.055), (O, [(0.05, 0.05), (0.23, 0.15)], 0.06)])
    for p in parts[n0:]:
        if p["mesh"] == "lava":
            p["glow"] = 1.0
            hot = p["c"][0][1] > 0.4
            p["c"] = [CY_HOT if hot else CY] * len(p["c"])
            p["mesh"] = "stone"
            if not hot:
                continue
        # nền tối và lõi sáng không cần gờ giữa
        flat_crack(p)

    J = [("root", None, (0, 0.5, 0)), ("chest", "root", (0, 0.55, 0)), ("head", "chest", (0, 1.10, 0.08))]
    for s, L in ((1, "l"), (-1, "r")):
        J += [("arm." + L, "chest", (s * 0.52, 1.06, 0)), ("fist." + L, "arm." + L, (s * 0.66, 0.74, 0.04)), ("leg." + L, "root", (s * 0.19, 0.48, 0))]

    def walk(t):
        a = t * TAU
        sn = math.sin(a)
        return {"root": (0.03, 0.10 * sn, -0.09 * math.cos(a), 0.05 * math.cos(a), 0.045 * abs(sn) - 0.02, 0), "chest": (0.10 + 0.04 * math.cos(2 * a), -0.22 * sn, 0.05 * math.cos(a)), "head": (-0.62, 0.12 * sn, 0.04 * math.cos(a)),
                "leg.l": (-0.42 * sn, 0, 0, 0, 0.13 * max(0, math.cos(a)), 0), "leg.r": (0.42 * sn, 0, 0, 0, 0.13 * max(0, -math.cos(a)), 0),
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

    # nện hai nắm đấm: vươn người giơ tay quá đầu, khuỵu xuống đập mạnh, nảy nhẹ rồi đứng dậy
    def hit(root, chest, head, arm, fist, spread, down, ahead=0.0):
        q = {"root": (root, 0, 0, 0, -down, ahead), "chest": (chest, 0, 0), "head": (head, 0, 0)}
        for s, L in ((1, ".l"), (-1, ".r")):
            q["arm" + L] = (arm, 0, s * spread)
            q["fist" + L] = (fist, 0, 0)
            q["leg" + L] = (-root, 0, 0, 0, down, -ahead)
        return q

    stand = hit(0.03, 0.10, -0.62, -0.1, -0.30, 0.10, 0.01)
    lift = hit(-0.10, -0.22, -0.30, -2.75, -0.35, -0.12, -0.03, -0.04)
    slam = hit(0.10, 0.74, -1.10, -1.18, -0.10, -0.22, 0.13, 0.08)
    bounce = hit(0.08, 0.66, -1.05, -1.16, -0.16, -0.20, 0.10, 0.07)
    attack = stages(9, [(0, stand), (3, lift), (4, {**lift, "chest": (-0.28, 0, 0)}), (5, slam), (6, bounce), (8, stand)])

    return J, {"walk": (1.1, [walk(i / 12) for i in range(12)]), "death": (0.8, [die(i / 8) for i in range(9)]), "attack": (0.8, attack)}, 1.55


# ───────────── Dơi Quỷ ─────────────


def membrane(tris, thick, bone, color):
    """Màng cánh liền tấm, hai mặt: tris = danh sách tam giác điểm 3D; bone(điểm) → khớp, color(điểm, mặt trước?) → màu"""
    pts, f = [], []
    for t in tris:
        q = []
        for p in t:
            i = next((k for k, o in enumerate(pts) if (o - p).length < 1e-5), None)
            if i is None:
                i = len(pts)
                pts.append(Vector(p))
            q.append(i)
        f.append(q if (pts[q[1]] - pts[q[0]]).cross(pts[q[2]] - pts[q[0]]).z > 0 else q[::-1])
    n = [Vector() for _ in pts]
    edges = {}
    for q in f:
        u = (pts[q[1]] - pts[q[0]]).cross(pts[q[2]] - pts[q[0]])
        for i in q:
            n[i] += u
        for a, b in zip(q, q[1:] + q[:1]):
            edges[(a, b)] = edges.get((a, b), 0) + 1
    n = [x.normalized() for x in n]
    N = len(pts)
    v = [p + u * thick / 2 for p, u in zip(pts, n)] + [p - u * thick / 2 for p, u in zip(pts, n)]
    faces = f + [[i + N for i in q[::-1]] for q in f] + [[b, a, a + N, b + N] for a, b in edges if (b, a) not in edges]
    p = add("body", "stone", v, faces, [np.zeros(3)] * len(faces))
    p.update(vn=n + [-u for u in n], vc=[np.clip(color(x, True), 0, 1) for x in pts] + [np.clip(color(x, False), 0, 1) for x in pts], vb=[bone(x) for x in pts] * 2, glow=0.0, clay=True)
    return p


def bat():
    FUR, FUR_D, BELLY = lin("#b845c6"), lin("#6f2496"), lin("#ffc2ea")
    WING, WING_HI, BONE = lin("#ea2f6e"), lin("#ff9a5e"), lin("#471a63")
    EYE, EYE_HOT, TEETH = lin("#ffb914"), lin("#fffbb0"), lin("#fff6e0")
    PINK, MOUTH = lin("#ff8fb8"), lin("#5a1038")

    c = Clay()
    c.ball((0, 0.62, 0), (0.365, 0.345, 0.325), FUR, "body")
    c.ball((0, 0.78, -0.08), (0.28, 0.20, 0.25), mix(FUR, FUR_D, 0.55), "body", 0.08, kc=0.14)
    c.ball((0, 0.47, 0.125), (0.225, 0.185, 0.215), BELLY, "body", 0.04, kc=0.05)
    for s in (1, -1):
        # má phính, mõm
        c.ball((s * 0.10, 0.545, 0.265), (0.125, 0.085, 0.085), mix(FUR, BELLY, 0.85), "body", 0.04, kc=0.03)
        # mày đè xuống
        c.limb([(s * 0.030, 0.765, 0.345), (s * 0.15, 0.835, 0.320), (s * 0.275, 0.905, 0.20)], [0.034, 0.048, 0.016], FUR_D * 0.9, "body", 0.018, kc=0.012)
        # tai to, vành mỏng, lòng tai hồng
        c.limb([(s * 0.185, 0.86, 0.00), (s * 0.275, 1.05, 0.00), (s * 0.37, 1.31, -0.05)], [0.115, 0.108, 0.008], FUR, "body", 0.035, ((s * 0.2, 0, 1), 0.42), c1=FUR_D)
        c.limb([(s * 0.215, 0.93, 0.062), (s * 0.278, 1.06, 0.056), (s * 0.345, 1.22, 0.012)], [0.056, 0.060, 0.006], PINK, "body", 0.012, kc=0.012, cut=True)
        for (x, y, z), (x1, y1, z1), w in (((0.30, 0.66, 0.06), (0.475, 0.665, -0.02), 0.070), ((0.295, 0.56, 0.07), (0.455, 0.49, 0.00), 0.070), ((0.235, 0.45, 0.08), (0.345, 0.325, 0.03), 0.065), ((0.17, 0.42, -0.14), (0.24, 0.27, -0.28), 0.070), ((0.27, 0.56, -0.13), (0.40, 0.45, -0.26), 0.070)):
            c.tuft((s * x, y, z), (s * x1, y1, z1), w, FUR, mix(FUR, BELLY, 0.6), "body", (s * 0.02, 0.01, 0), 0.025)
    for x, y1, w in ((0, 1.21, 0.078), (0.095, 1.12, 0.062), (-0.095, 1.12, 0.062)):
        c.tuft((x, 0.90, 0.05), (x * 2.0, y1, -0.09), w, FUR_D, mix(FUR, BELLY, 0.45), "body", (0, 0.03, 0.05), 0.022)
    c.tuft((0, 0.40, -0.18), (0, 0.22, -0.36), 0.08, FUR, FUR_D, "body", (0, 0, 0.02))
    c.ball((0, 0.478, 0.335), (0.088, 0.040, 0.070), MOUTH, "body", 0.012, kc=0.008, cut=True)
    for x in (-1, 0, 1):
        c.tuft((x * 0.075, 0.43 - abs(x) * -0.02, 0.27), (x * 0.095, 0.315 + abs(x) * 0.02, 0.27), 0.055, BELLY, np.ones(3), "body", (0, 0, 0.03), 0.02)
    c.mesh(900, 0.016, wash(0.28, 0.98, 0.70, 1.12), edge=0.20, cavity=0.30, mirrored=True)
    nose = ball("body", "stone", (0, 0.590, 0.350), (0.046, 0.033, 0.032), BONE, BONE, 8, 4)
    soften(nose, lambda v, n, q: BONE * 0.8 + np.ones(3) * 0.5 * max(0, n.y - 0.55))

    def side(s, L):
        monster_eye(c, "body", (s * 0.143, 0.700, 0.3), (s * 0.40, 0.10, 1), (0.104, 0.108), EYE, EYE_HOT, FUR_D, s, 0.42, 0.42, (0.34, 0.58), (-s * 0.016, -0.006), glow=0.85)
        loft("body", [(s * 0.062, 0.515, 0.325), (s * 0.066, 0.46, 0.345), (s * 0.064, 0.395, 0.338)], [0.026, 0.022, 0.002], 5, TEETH, smooth=80, up=(0, 0, 1))
        leg = loft("foot." + L, [(s * 0.12, 0.36, 0.05), (s * 0.13, 0.25, 0.07), (s * 0.13, 0.205, 0.11)], [0.045, 0.034, 0.030], 5, BONE, smooth=80)
        soften(leg)
        for k in (-1, 1):
            tuft("foot." + L, (s * 0.13 + k * 0.018, 0.215, 0.10), (s * 0.13 + k * 0.045, 0.165, 0.175), 0.018, 0.018, BONE, TEETH, normal=(0, 1, 0))

        def w(x, y, z=0.0):
            return Vector((s * x, y, z))

        sh, el, A = w(0.25, 0.77, -0.06), w(0.66, 1.00, -0.10), w(0.25, 0.40, -0.10)
        tips = [w(1.37, 1.13, -0.04), w(1.31, 0.66, -0.08), w(1.00, 0.37, -0.11), w(0.62, 0.36, -0.12)]
        dips = [w(1.22, 0.865, -0.10), w(1.075, 0.585, -0.135), w(0.80, 0.475, -0.15)]
        mids = [el.lerp(t, 0.52) + Vector((0, 0.035 if i < 2 else 0.0, 0.02)) for i, t in enumerate(tips)]
        T = []
        for i in range(3):
            a, b, p, q, m = tips[i], tips[i + 1], mids[i], mids[i + 1], dips[i]
            e = (el + p + q + m) / 4 + Vector((0, -0.01, -0.045))
            # mép lượn: thêm điểm giữa mỗi nửa cung
            ma, mb = a.lerp(m, 0.55) + (p - a) * 0.08, b.lerp(m, 0.55) + (q - b) * 0.08
            T += [(el, p, e), (el, e, q), (p, a, ma), (p, ma, m), (p, m, e), (e, m, q), (m, mb, q), (mb, b, q)]
        hub, low = w(0.46, 0.68, -0.15), w(0.44, 0.50, -0.13)
        T += [(sh, hub, el), (el, hub, mids[3]), (hub, low, mids[3]), (mids[3], low, tips[3]), (sh, A, hub), (A, low, hub)]
        span = lambda p: min(1.0, max(0.0, ((p - el).length - 0.10) / 0.62)) if s * p.x > 0.5 else 0.0

        def hue(p, front):
            k = span(p)
            edge = min((p - q).length for q in tips + dips)
            return mix(WING * (0.62 + 0.38 * min(1, (s * p.x - 0.2) * 2)), WING_HI, k ** 1.3) * (1.0 if front else 0.80) * (0.90 if edge < 0.01 else 1.0)

        membrane(T, 0.016, lambda p: ("wing." if s * p.x < 0.64 else "tip.") + L, hue)
        arm = loft("wing." + L, [w(0.22, 0.75, -0.05), w(0.44, 0.91, -0.06), el], [0.060, 0.052, 0.046], 6, BONE, smooth=80)
        soften(arm, lambda v, n, q: BONE * (1.0 + 0.9 * max(0, n.y)))
        for i, t in enumerate(tips):
            f = loft(("tip." if i < 3 else "wing.") + L, [el, mids[i], t], [0.040 - i * 0.003, 0.027, 0.006], 5, BONE, smooth=80)
            soften(f, lambda v, n, q: mix(BONE, WING_HI * 0.6, span(v) * 0.5) * (1.0 + 0.8 * max(0, n.y)))
        tuft("tip." + L, el + Vector((0, 0.01, 0.02)), el + Vector((s * -0.035, 0.19, 0.06)), 0.032, 0.030, BONE * 1.5, TEETH, normal=(0, 0, 1))

    mirror(side)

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
    full = [dict(p) for p in parts]  # bóng khuất vẫn tính trên hình đầy đủ
    if name != "bat":
        slim(parts, skip_base=name == "wolf")
    geo = save(os.path.join(OUT, name + ".glb"), name, parts, joints, clips, dict(height=height), occlude=full, reach=0.35, floor=0.5)
    if SHOTS:
        walk, death = clips["walk"][1], clips["death"][1]
        hit = clips.get("attack", (0, []))[1]
        c = (0, height * 0.5, 0)
        shoot(os.path.join(SHOTS, name + "-a"), [(geo, walk[0])], [("truoc", 0, 0.1), ("cheo", 0.7, 0.35), ("ben", 1.57, 0.1), ("sau", 2.6, 0.7), ("game", 0.4, 0.85)], 420, height * 1.9, c)
        shoot(os.path.join(SHOTS, name + "-w"), [(geo, walk[i]) for i in (2, 4, 6, 8, 10)], [("g", 0.9, 0.4)], 300, height * 1.9, c)
        shoot(os.path.join(SHOTS, name + "-d"), [(geo, death[i]) for i in (1, 3, 5, 6, 8)], [("g", 0.6, 0.6)], 300, height * 1.9, c)
        shoot(os.path.join(SHOTS, name + "-t"), [(geo, q) for q in hit], [("g", 0.9, 0.4), ("game", 0.4, 0.85)], 300, height * 1.9, c)
