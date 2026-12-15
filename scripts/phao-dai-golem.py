"""
Dựng trùm "Golem Dung Nham" cho game Pháo Đài Pha Lê bằng Blender (chạy nền, không mở cửa sổ).
Thiết kế riêng của dự án: người đá bazan nứt dung nham, sừng nâu, vương miện vàng, búa đá (docs/ai-reviews/phao-dai/PLAN-do-hoa-moi.md, mục 7).

  blender -b --python-use-system-env --python scripts/phao-dai-golem.py -- public/games/phao-dai/chars/golem-v2.glb [thư-mục-ảnh]

Toạ độ trong file này theo glTF: x ngang, y lên, z ra trước mặt; hình dựng ở tư thế gốc (dang tay) của khung xương KayKit.
Mỗi khối đá dính cứng vào MỘT khớp. Động tác lấy mẫu sẵn từ KayKit trong scripts/phao-dai-golem-dong-tac.json
(tạo bằng scripts/phao-dai-golem-dong-tac.mjs), khung phẳng: khớp nào cũng là gốc. Ghi cùng dạng với các quái khác (save()).
"""
import json
import math
import os
import sys

from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from phao_dai_blender import add, ball, lin, parts, rock, save, shoot, tree, tube  # noqa: E402
from phao_dai_blender import crack as crack3  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1 :]
OUT = ARGS[0]
SHOTS = ARGS[1] if len(ARGS) > 1 else None


def slim(ps, skip_base=False):
    """
    Bỏ tam giác không bao giờ nhìn thấy, không đổi hình: đỉnh trùng ở cực cầu và đầu nhọn túm lông, mặt lọt hẳn trong một khối lồi cùng khớp.
    skip_base: bỏ cả mặt gốc của túm lông (gốc đã cắm sâu trong thân).
    """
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


def flat_crack(p):
    """Dải vết nứt của crack(): bỏ hàng đỉnh giữa (tự phát sáng nên không thấy gờ) và các hàng gần thẳng với hàng trước sau, miễn dải không chìm vào đá"""
    rows = [(p["v"][i], p["v"][i + 1], p["v"][i + 2]) for i in range(0, len(p["v"]), 3)]

    def skip(a, b):
        for i in range(a + 1, b):
            for e in (0, 2):
                A, B, q = rows[a][e], rows[b][e], rows[i][e]
                d = q - A.lerp(B, max(0, min(1, (q - A).dot(B - A) / (B - A).length_squared)))
                up = (rows[i][1] - (rows[i][0] + rows[i][2]) / 2).normalized()
                h = d.dot(up)
                if h > 0.0025 or h < -0.02 or (d - up * h).length > 0.011:
                    return False
        return True

    keep = [0]
    while keep[-1] < len(rows) - 1:
        a = keep[-1]
        keep.append(next(b for b in range(min(len(rows) - 1, a + 5), a, -1) if b == a + 1 or skip(a, b)))
    p["v"] = [rows[i][e] for i in keep for e in (0, 2)]
    p["f"] = [[i * 2 + 2, i * 2 + 3, i * 2 + 1, i * 2] for i in range(len(keep) - 1)]
    p["c"] = p["c"][:1] * len(p["f"])


STONE, EDGE, DARK = lin("#5b5350"), lin("#7b6f68"), lin("#2a2220")
GOLD, GOLD_HI = lin("#f2ac22"), lin("#ffe48c")
HORN, HORN_TIP = lin("#6b3f2c"), lin("#c99a6a")
TUSK, TUSK_HI = lin("#d9c7a8"), lin("#fff3da")
WOOD, WOOD_HI = lin("#6a4128"), lin("#94633c")
LAVA, LAVA_HOT = lin("#ff5a0c"), lin("#ffd04a")
EYE, EYE_HOT = lin("#ffb31a"), lin("#fff08a")



def crack(*a):
    n = len(parts)
    crack3(*a)
    for p in parts[n:]:
        p["crack"] = True


# ── đầu ──
head = rock("head", (0, 1.79, -0.02), (0.62, 0.57, 0.55), 38, 4, 0.016)
jaw = rock("head", (0, 1.44, 0.10), (0.66, 0.235, 0.58), 27, 11, 0.018, base=STONE * 0.94)
for s in (1, -1):
    cheek = rock("head", (s * 0.49, 1.60, 0.24), (0.17, 0.17, 0.24), 13, 21 + s, 0.014, rot=(0, s * 0.5, 0))
    rock("head", (s * 0.245, 2.085, 0.435), (0.215, 0.07, 0.10), 12, 31 + s, 0.012, rot=(0.15, s * 0.22, s * 0.36), base=STONE * 0.82)
    ball("head", "stone", (s * 0.245, 1.89, 0.455), (0.195, 0.19, 0.095), DARK * 0.5, DARK * 0.5, 10, 6)
    ball("head", "lava", (s * 0.245, 1.89, 0.49), (0.155, 0.152, 0.115), EYE, EYE_HOT)
    tube("head", "stone", [(s * 0.40, 1.46, 0.50), (s * 0.42, 1.55, 0.565), (s * 0.425, 1.63, 0.575), (s * 0.415, 1.70, 0.55)], [0.085, 0.078, 0.05, 0.012], 6, TUSK * 0.7, TUSK)
    # sừng: chòm đá ôm gốc, sừng cong ra ngoài rồi vểnh lên
    rock("head", (s * 0.52, 2.02, -0.04), (0.13, 0.19, 0.19), 12, 41 + s, 0, rot=(0, 0, s * 0.5), base=STONE * 0.8)
    tube("head", "stone", [(s * 0.50, 2.00, -0.04), (s * 0.70, 2.06, -0.04), (s * 0.84, 2.17, -0.03), (s * 0.90, 2.33, -0.01), (s * 0.88, 2.48, 0.02), (s * 0.80, 2.61, 0.05)], [0.15, 0.15, 0.132, 0.10, 0.06, 0.008], 7, HORN, HORN_TIP)
rock("head", (0, 1.76, 0.535), (0.085, 0.075, 0.075), 9, 51, 0.01, base=STONE * 1.05)

# vương miện: vành + bảy mũi, có bề dày
def crown(bone, y, r, spikes=7):
    v, f, c = [], [], []
    def quad(ps, col):
        n = len(v)
        v.extend(ps)
        f.append(list(range(n, n + len(ps))))
        c.append(col)
    at = lambda a, rr, yy: Vector((math.sin(a) * rr, yy, math.cos(a) * rr - 0.02))
    for i in range(spikes):
        a0, a2 = i / spikes * math.tau, (i + 1) / spikes * math.tau
        a1 = (a0 + a2) / 2
        for (p, q, hp, hq) in ((a0, a1, 0.10, 0.32), (a1, a2, 0.32, 0.10)):
            o = [at(p, r, y), at(q, r, y), at(q, r + hq * 0.3, y + hq), at(p, r + hp * 0.3, y + hp)]
            k = [at(p, r - 0.05, y), at(q, r - 0.05, y), at(q, r - 0.015 + hq * 0.3, y + hq), at(p, r - 0.05 + hp * 0.3, y + hp)]
            quad(o, GOLD * (1.12 if hp < hq else 0.92))
            quad(k[::-1], GOLD * 0.62)
            quad([o[3], o[2], k[2], k[3]], GOLD_HI)
        # viên đá quý dưới mỗi mũi
        g = at(a1, r + 0.045, y + 0.06)
        t, n = Vector((math.cos(a1), 0, -math.sin(a1))), Vector((math.sin(a1), 0, math.cos(a1)))
        e = [g + t * 0.042, g + Vector((0, 0.05, 0)), g - t * 0.042, g - Vector((0, 0.05, 0))]
        for k2 in range(4):
            quad([e[k2], e[(k2 + 1) % 4], g + n * 0.03], lin("#e8402a") * (1.25 if k2 < 2 else 0.8))
    for i in range(14):
        a0, a1 = i / 14 * math.tau, (i + 1) / 14 * math.tau
        ro, ri = r + 0.035, r - 0.055
        quad([at(a0, ro, y - 0.05), at(a1, ro, y - 0.05), at(a1, ro, y + 0.02), at(a0, ro, y + 0.02)], GOLD * (1.05 if i % 2 else 0.9))
        quad([at(a0, ro, y + 0.02), at(a1, ro, y + 0.02), at(a1, ri, y + 0.035), at(a0, ri, y + 0.035)], GOLD_HI)
        quad([at(a1, ri, y - 0.05), at(a0, ri, y - 0.05), at(a0, ri, y + 0.035), at(a1, ri, y + 0.035)], GOLD * 0.6)
    add(bone, "stone", v, f, c)


crown("head", 2.27, 0.37)

# ── thân ──
body = rock("chest", (0, 0.82, 0), (0.46, 0.43, 0.41), 28, 8, 0.016)
rock("hips", (0, 0.50, 0), (0.33, 0.17, 0.29), 18, 13, 0, base=STONE * 0.85)

# ── tay ──
for s, L in ((1, "l"), (-1, "r")):
    rock("upperarm." + L, (s * 0.35, 1.10, 0), (0.20, 0.145, 0.15), 14, 61 + s, 0.012)
    fore = rock("lowerarm." + L, (s * 0.60, 1.10, 0), (0.19, 0.165, 0.17), 16, 71 + s, 0.013)
    fist = rock("hand." + L, (s * 0.88, 1.07, 0.0), (0.20, 0.185, 0.205), 19, 81 + s, 0.014)
    rock("hand." + L, (s * 0.80, 1.00, 0.17), (0.085, 0.075, 0.10), 10, 91 + s, 0, rot=(0, s * -0.5, 0))
    crack("hand." + L, tree(fist), (0, 1, 0.15), (0, 0, 1), [((s * 0.88, 1.07, 0), [(0.0, 0.19), (0.03, 0.06), (-0.04, -0.02), (0.01, -0.15)], 0.05), ((s * 0.88, 1.07, 0), [(-0.03, -0.01), (-0.13, 0.04)], 0.035)])
    crack("lowerarm." + L, tree(fore), (0, 1, 0.3), (0, 0, 1), [((s * 0.60, 1.10, 0), [(s * 0.13, 0.10), (s * 0.02, 0.03), (s * -0.03, -0.09)], 0.04)])
    # ── chân ──
    rock("upperleg." + L, (s * 0.175, 0.40, 0), (0.15, 0.16, 0.155), 16, 101 + s, 0)
    rock("lowerleg." + L, (s * 0.175, 0.23, 0.0), (0.145, 0.15, 0.15), 13, 111 + s, 0.012)
    rock("foot." + L, (s * 0.185, 0.07, 0.06), (0.175, 0.10, 0.235), 15, 121 + s, 0.013, flat_y=0.0, base=STONE * 0.92)

# ── vết nứt ở đầu và thân ──
ht, bt, jt = tree(head), tree(body), tree(jaw)
O = (0, 1.79, 0)
crack("head", ht, (0, 0.55, 1), (0, 1, 0), [(O, [(0.05, 0.44), (-0.03, 0.31), (0.04, 0.22), (-0.01, 0.10)], 0.07), (O, [(-0.17, 0.52), (-0.10, 0.60), (0.05, 0.62)], 0.05)])
crack("head", ht, (0, 0.5, -1), (0, 1, 0), [(O, [(0.12, 0.40), (0.15, 0.22), (0.04, 0.06), (0.13, -0.10), (0.09, -0.27)], 0.065), (O, [(0.04, 0.06), (-0.13, 0.02), (-0.24, -0.12)], 0.05), (O, [(0.13, -0.10), (0.28, -0.16)], 0.045)])
for s in (1, -1):
    crack("head", ht, (s, 0.45, -0.1), (0, 1, 0), [(O, [(0.0, 0.10), (0.07, -0.02), (0.0, -0.14), (0.05, -0.26)], 0.05), (O, [(0.07, -0.02), (0.19, -0.05)], 0.04)])
crack("head", jt, (0, 0.1, 1), (0, 1, 0), [((0, 1.44, 0), [(0.02, -0.18), (-0.02, -0.07), (0.05, 0.03)], 0.04)])
B = (0, 0.83, 0)
for z in (1, -1):
    crack("chest", bt, (0, 0.1, z), (0, 1, 0), [(B, [(0.12, 0.36), (0.14, 0.20), (0.05, 0.10), (-0.10, 0.02), (-0.13, -0.12), (-0.07, -0.26)], 0.075), (B, [(0.05, 0.10), (0.17, 0.02), (0.15, -0.12)], 0.055), (B, [(-0.10, 0.02), (-0.25, 0.05)], 0.05), (B, [(-0.13, -0.12), (-0.24, -0.17)], 0.045)])

# ── búa đá: cán theo trục z (hướng của khe cầm vũ khí khi dang tay) ──
H = "handslot.r"
hx, hy = -0.88, 1.05
tube(H, "stone", [(hx, hy, -0.50), (hx, hy, 0.2), (hx, hy, 1.22)], [0.058, 0.052, 0.058], 8, WOOD, WOOD_HI)
for z in (-0.46, 0.70):
    tube(H, "stone", [(hx, hy, z), (hx, hy, z + 0.09)], [0.085, 0.085], 8, GOLD * 0.95, GOLD_HI)
ham = rock(H, (hx, hy, 1.00), (0.43, 0.25, 0.26), 24, 201, 0.018)
for s in (1, -1):
    tube(H, "stone", [(hx + s * 0.20, hy, 1.0), (hx + s * 0.28, hy, 1.0)], [0.265, 0.265], 10, GOLD * 0.95, GOLD, squash=1.0)
for d in ((0, 1, 0), (0, -1, 0), (0, 0, 1)):
    crack(H, tree(ham), d, (0, 0, 1) if d[1] else (0, 1, 0), [((hx, hy, 1.0), [(-0.15, 0.10), (-0.04, 0.03), (0.02, -0.08), (0.14, -0.10)], 0.06), ((hx, hy, 1.0), [(-0.04, 0.03), (0.06, 0.14)], 0.045)])

# ── dung nham phát sáng, bỏ mặt thừa, gắn động tác, ghi GLB ──
for p in parts:
    if p["mesh"] == "lava":
        p["glow"] = 1.0
    if p.get("crack"):
        flat_crack(p)
# bóng khuất tính trên phần đá đầy đủ, không kể búa
solid = [dict(p) for p in parts if p["mesh"] == "stone" and p["bone"] != H]
slim(parts)
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "phao-dai-golem-dong-tac.json")) as fh:
    data = json.load(fh)
names = [n for n, _ in data["joints"]]
joints = [(n, None, at) for n, at in data["joints"]]
clips = {k: (c["sec"], [dict(zip(names, q)) for q in c["keys"]]) for k, c in data["clips"].items()}
HEIGHT = 2.36  # bàn chân tới đỉnh đầu, không kể sừng và vương miện
geo = save(OUT, "golem", parts, joints, clips, dict(height=HEIGHT), occlude=solid, reach=0.5, floor=0.42, n_rays=40)

if SHOTS:
    c = (0, 1.2, 0)
    shoot(os.path.join(SHOTS, "golem-a"), [(geo, {})], [("truoc", 0, 0.05), ("cheo", 0.6, 0.35), ("sau", math.pi, 0.2), ("game", 0.35, 0.84)], 480, 3.4, (0, 1.3, 0))
    for k, (_, keys) in clips.items():
        shoot(os.path.join(SHOTS, "golem-" + k), [(geo, q) for q in keys[:: 2 if k in ("walk", "roar") else 1]], [("g", 0.9, 0.35), ("game", 0.4, 0.85)], 260, 5.0, c)
