"""
Dựng trùm "Golem Dung Nham" cho game Pháo Đài Pha Lê bằng Blender (chạy nền, không mở cửa sổ).
Thiết kế riêng của dự án: người đá bazan nứt dung nham, sừng nâu, vương miện vàng, búa đá (docs/ai-reviews/phao-dai/PLAN-do-hoa-moi.md, mục 7).

  blender -b --python-use-system-env --python scripts/phao-dai-golem.py -- public/games/phao-dai/chars/golem.glb [ảnh-xem-trước.png]

Cần numpy. Toạ độ trong file này theo glTF: x ngang, y lên, z ra trước mặt; khớp với tư thế gốc (dang tay) của khung xương KayKit.
Mỗi khối đá dính cứng vào MỘT xương. File ra không có khung xương: thuộc tính _BONE là số thứ tự trong extras.bones,
phần vẽ (components/phao-dai/Boss.tsx) tự gắn vào khung của warrior.glb. Hai lưới: "stone" (đá, vàng, sừng) và "lava" (phát sáng).
"""
import json
import math
import random
import struct
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

ARGS = sys.argv[sys.argv.index("--") + 1 :]
OUT = ARGS[0]
SHOT = ARGS[1] if len(ARGS) > 1 else None


def lin(h):
    """#rrggbb sRGB → tuyến tính"""
    v = [int(h[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return np.array([c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in v])


STONE, EDGE, DARK = lin("#5b5350"), lin("#7b6f68"), lin("#2a2220")
GOLD, GOLD_HI = lin("#f2ac22"), lin("#ffe48c")
HORN, HORN_TIP = lin("#6b3f2c"), lin("#c99a6a")
TUSK, TUSK_HI = lin("#d9c7a8"), lin("#fff3da")
WOOD, WOOD_HI = lin("#6a4128"), lin("#94633c")
LAVA, LAVA_HOT = lin("#ff5a0c"), lin("#ffd04a")
EYE, EYE_HOT = lin("#ffb31a"), lin("#fff08a")

# mỗi phần: (xương, lưới, đỉnh [n,3], mặt [[i…]], màu từng mặt)
parts = []


def add(bone, mesh, verts, faces, colors):
    parts.append(dict(bone=bone, mesh=mesh, v=[Vector(p) for p in verts], f=[list(f) for f in faces], c=[np.array(c) for c in colors]))
    return parts[-1]


def closed(p):
    """Khối kín: lật mặt cho pháp tuyến hướng ra ngoài"""
    mid = sum(p["v"], Vector()) / len(p["v"])
    vol = 0
    for f in p["f"]:
        for i in range(1, len(f) - 1):
            a, b, c = (p["v"][k] - mid for k in (f[0], f[i], f[i + 1]))
            vol += a.dot(b.cross(c))
    if vol < 0:
        p["f"] = [f[::-1] for f in p["f"]]
    return p


def tree(*ps):
    v, f = [], []
    for p in ps:
        n = len(v)
        v += p["v"]
        f += [[i + n for i in q] for q in p["f"]]
    return BVHTree.FromPolygons(v, f)


def rock(bone, center, radii, n=30, seed=1, bevel=0.014, rot=(0, 0, 0), base=STONE, edge=EDGE, flat_y=None, jitter=0.22, vary=0.16):
    """Khối đá nhiều mặt phẳng: hộp lớn bị cắt bởi các mặt tiếp xúc với một khối bầu dục, rồi vát cạnh (cạnh sáng hơn mặt)."""
    rng = random.Random(seed)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=6)
    for i in range(n):
        y = 1 - 2 * (i + 0.5) / n
        a = i * 2.399963 + rng.uniform(-jitter, jitter)
        y = max(-1, min(1, y + rng.uniform(-jitter, jitter) * 0.5))
        r = math.sqrt(max(0, 1 - y * y))
        d = Vector((math.cos(a) * r, y, math.sin(a) * r))
        p = Vector((d.x * radii[0], d.y * radii[1], d.z * radii[2])) * rng.uniform(0.93, 1.0)
        no = Vector((d.x / radii[0], d.y / radii[1], d.z / radii[2])).normalized()
        cut(bm, p, no)
    m = Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[0], 4, "X")
    bmesh.ops.transform(bm, matrix=Matrix.Translation(center) @ m, verts=bm.verts)
    if flat_y is not None:
        cut(bm, Vector((0, flat_y, 0)), Vector((0, -1, 0)))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=bevel * 0.7)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=0.002)
    big = set()
    if bevel:
        r = bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=1, affect="EDGES", profile=0.5)
        big = set(r["faces"])
    bm.normal_update()
    bm.verts.index_update()
    v = [x.co.copy() for x in bm.verts]
    f, c = [], []
    for q in bm.faces:
        f.append([x.index for x in q.verts])
        c.append(edge * rng.uniform(0.9, 1.1) if q in big else base * rng.uniform(1 - vary, 1 + vary))
    bm.free()
    return add(bone, "stone", v, f, c)


def cut(bm, p, no):
    r = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=p, plane_no=no, clear_outer=True)
    e = [x for x in r["geom_cut"] if isinstance(x, bmesh.types.BMEdge)]
    if e:
        bmesh.ops.contextual_create(bm, geom=e)


def tube(bone, mesh, path, radii, sides, c0, c1, squash=1.0, tip=True):
    """Ống nhiều cạnh đi theo đường gấp khúc (sừng, cán búa)"""
    path = [Vector(p) for p in path]
    v, f, c = [], [], []
    up = Vector((0, 0, 1))
    for i, p in enumerate(path):
        t = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        a = t.cross(up)
        if a.length < 0.1:
            a = t.cross(Vector((1, 0, 0)))
        a.normalize()
        b = t.cross(a).normalized()
        for k in range(sides):
            w = k / sides * math.tau
            v.append(p + a * math.cos(w) * radii[i] + b * math.sin(w) * radii[i] * squash)
    for i in range(len(path) - 1):
        for k in range(sides):
            k2 = (k + 1) % sides
            f.append([i * sides + k, i * sides + k2, (i + 1) * sides + k2, (i + 1) * sides + k])
            c.append((c0 + (c1 - c0) * (i / max(1, len(path) - 2))) * (1.12 if k % 2 else 0.92))
    # hai nắp phải cùng chiều với thân ống: vòng đầu đi ngược, vòng cuối đi xuôi
    f += [list(range(sides))[::-1], [len(v) - sides + k for k in range(sides)]]
    c += [c0, c1]
    return closed(add(bone, mesh, v, f, c))


def crack(bone, bvh, view, up, lines, start=2.0):
    """Vết nứt dung nham: dải gấp khúc áp sát mặt đá. lines: các đường [(u, v), …] trên mặt phẳng nhìn từ hướng `view` (gốc = origin)."""
    view = Vector(view).normalized()
    right = Vector(up).cross(view).normalized()
    up = view.cross(right).normalized()
    for org, pts, w in lines:
        org = Vector(org)
        dense = []
        for (a, b) in zip(pts, pts[1:]):
            n = max(2, int(math.hypot(b[0] - a[0], b[1] - a[1]) / 0.03))
            dense += [(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n) for k in range(n)]
        dense.append(pts[-1])
        hit = []
        for (u, q) in dense:
            h, no, _, _ = bvh.ray_cast(org + right * u + up * q + view * start, -view)
            if h is not None:
                hit.append((h, no))
        if len(hit) < 3:
            continue
        N = len(hit)
        for mesh, k, lift, col in (("stone", 1.75, 0.004, DARK * 0.55), ("lava", 1.0, 0.009, LAVA), ("lava", 0.45, 0.013, LAVA_HOT)):
            v, f, c = [], [], []
            for i, (h, no) in enumerate(hit):
                t = (hit[min(i + 1, N - 1)][0] - hit[max(i - 1, 0)][0]).normalized()
                # pháp tuyến làm mượt theo hàng xóm để dải không gãy ở cạnh đá
                nn = sum((hit[j][1] for j in range(max(0, i - 2), min(N, i + 3))), Vector()).normalized()
                s = nn.cross(t).normalized()
                taper = min(1, (N - 1 - i) / (N * 0.45) + 0.12)
                ww = w * k * taper * (0.86 + 0.28 * ((i * 7919) % 5) / 4) * 0.5
                q = h + nn * lift
                v += [q - s * ww, q + nn * lift * 0.5, q + s * ww]
            for i in range(N - 1):
                a = i * 3
                f += [[a + 3, a + 4, a + 1, a], [a + 4, a + 5, a + 2, a + 1]]
                c += [col, col]
            add(bone, mesh, v, f, c)


def ball(bone, mesh, center, radii, c0, c1, seg=12, ring=8):
    """Cầu dẹt, màu c1 ở giữa (phía trước) ngả về c0 ở rìa"""
    v, f, c = [], [], []
    for j in range(ring + 1):
        t = j / ring * math.pi
        for i in range(seg):
            a = i / seg * math.tau
            v.append(Vector((center[0] + math.sin(t) * math.cos(a) * radii[0], center[1] + math.sin(t) * math.sin(a) * radii[1], center[2] + math.cos(t) * radii[2])))
    for j in range(ring):
        for i in range(seg):
            i2 = (i + 1) % seg
            f.append([j * seg + i, (j + 1) * seg + i, (j + 1) * seg + i2, j * seg + i2])
            k = min(1, (j + 0.5) / (ring * 0.45))
            c.append(c1 + (c0 - c1) * k)
    return closed(add(bone, mesh, v, f, c))


# ── đầu ──
head = rock("head", (0, 1.79, -0.02), (0.62, 0.57, 0.55), 46, 4, 0.016)
jaw = rock("head", (0, 1.44, 0.10), (0.66, 0.235, 0.58), 34, 11, 0.018, base=STONE * 0.94)
for s in (1, -1):
    cheek = rock("head", (s * 0.49, 1.60, 0.24), (0.17, 0.17, 0.24), 16, 21 + s, 0.014, rot=(0, s * 0.5, 0))
    rock("head", (s * 0.245, 2.085, 0.435), (0.215, 0.07, 0.10), 14, 31 + s, 0.012, rot=(0.15, s * 0.22, s * 0.36), base=STONE * 0.82)
    ball("head", "stone", (s * 0.245, 1.89, 0.455), (0.195, 0.19, 0.095), DARK * 0.5, DARK * 0.5)
    ball("head", "lava", (s * 0.245, 1.89, 0.49), (0.155, 0.152, 0.115), EYE, EYE_HOT)
    tube("head", "stone", [(s * 0.40, 1.46, 0.50), (s * 0.42, 1.55, 0.565), (s * 0.425, 1.63, 0.575), (s * 0.415, 1.70, 0.55)], [0.085, 0.078, 0.05, 0.012], 6, TUSK * 0.7, TUSK)
    # sừng: chòm đá ôm gốc, sừng cong ra ngoài rồi vểnh lên
    rock("head", (s * 0.52, 2.02, -0.04), (0.13, 0.19, 0.19), 14, 41 + s, 0.012, rot=(0, 0, s * 0.5), base=STONE * 0.8)
    tube("head", "stone", [(s * 0.50, 2.00, -0.04), (s * 0.70, 2.06, -0.04), (s * 0.84, 2.17, -0.03), (s * 0.90, 2.33, -0.01), (s * 0.88, 2.48, 0.02), (s * 0.80, 2.61, 0.05)], [0.15, 0.15, 0.132, 0.10, 0.06, 0.008], 7, HORN, HORN_TIP)
rock("head", (0, 1.76, 0.535), (0.085, 0.075, 0.075), 12, 51, 0.01, base=STONE * 1.05)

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
body = rock("chest", (0, 0.82, 0), (0.46, 0.43, 0.41), 34, 8, 0.016)
rock("hips", (0, 0.50, 0), (0.33, 0.17, 0.29), 20, 13, 0.014, base=STONE * 0.85)

# ── tay ──
for s, L in ((1, "l"), (-1, "r")):
    rock("upperarm." + L, (s * 0.35, 1.10, 0), (0.20, 0.145, 0.15), 18, 61 + s, 0.012)
    fore = rock("lowerarm." + L, (s * 0.60, 1.10, 0), (0.19, 0.165, 0.17), 20, 71 + s, 0.013)
    fist = rock("hand." + L, (s * 0.88, 1.07, 0.0), (0.20, 0.185, 0.205), 24, 81 + s, 0.014)
    rock("hand." + L, (s * 0.80, 1.00, 0.17), (0.085, 0.075, 0.10), 12, 91 + s, 0.01, rot=(0, s * -0.5, 0))
    crack("hand." + L, tree(fist), (0, 1, 0.15), (0, 0, 1), [((s * 0.88, 1.07, 0), [(0.0, 0.19), (0.03, 0.06), (-0.04, -0.02), (0.01, -0.15)], 0.05), ((s * 0.88, 1.07, 0), [(-0.03, -0.01), (-0.13, 0.04)], 0.035)])
    crack("lowerarm." + L, tree(fore), (0, 1, 0.3), (0, 0, 1), [((s * 0.60, 1.10, 0), [(s * 0.13, 0.10), (s * 0.02, 0.03), (s * -0.03, -0.09)], 0.04)])
    # ── chân ──
    rock("upperleg." + L, (s * 0.175, 0.40, 0), (0.15, 0.16, 0.155), 16, 101 + s, 0.012)
    rock("lowerleg." + L, (s * 0.175, 0.23, 0.0), (0.145, 0.15, 0.15), 16, 111 + s, 0.012)
    rock("foot." + L, (s * 0.185, 0.07, 0.06), (0.175, 0.10, 0.235), 20, 121 + s, 0.013, flat_y=0.0, base=STONE * 0.92)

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
ham = rock(H, (hx, hy, 1.00), (0.43, 0.25, 0.26), 30, 201, 0.018)
for s in (1, -1):
    tube(H, "stone", [(hx + s * 0.20, hy, 1.0), (hx + s * 0.28, hy, 1.0)], [0.265, 0.265], 10, GOLD * 0.95, GOLD, squash=1.0)
for d in ((0, 1, 0), (0, -1, 0), (0, 0, 1)):
    crack(H, tree(ham), d, (0, 0, 1) if d[1] else (0, 1, 0), [((hx, hy, 1.0), [(-0.15, 0.10), (-0.04, 0.03), (0.02, -0.08), (0.14, -0.10)], 0.06), ((hx, hy, 1.0), [(-0.04, 0.03), (0.06, 0.14)], 0.045)])

# ── bóng khuất (AO) theo đỉnh: chỉ tính trên phần đá, không kể búa ──
solid = [p for p in parts if p["mesh"] == "stone" and p["bone"] != H]
world = tree(*solid)
rays = []
for i in range(40):
    y = (i + 0.5) / 40
    a = i * 2.399963
    r = math.sqrt(1 - y * y)
    rays.append(Vector((math.cos(a) * r, math.sin(a) * r, y)))


def ao(p, n):
    q = n.to_track_quat("Z", "Y")
    s = p + n * 0.012
    miss = sum(1 for d in rays if world.ray_cast(s, q @ d, 0.5)[0] is None)
    return 0.42 + 0.58 * (miss / len(rays))


# ── gộp theo lưới, ghi GLB gọn (vị trí float32, màu 8 bit, số xương 8 bit) ──
bones = sorted({p["bone"] for p in parts})
geo = {}
tris = 0
for name in ("stone", "lava"):
    P, C, J, I = [], [], [], []
    for p in (x for x in parts if x["mesh"] == name):
        for f, col in zip(p["f"], p["c"]):
            vs = [p["v"][i] for i in f]
            n = Vector()
            for i in range(1, len(vs) - 1):
                n += (vs[i] - vs[0]).cross(vs[i + 1] - vs[0])
            if n.length < 1e-9:
                continue
            n.normalize()
            base = len(P)
            for q in vs:
                k = 1.0
                if name == "stone":
                    k = ao(q, n) if p["bone"] != H else 0.95
                P.append(tuple(q))
                C.append(tuple(np.clip(col * k, 0, 1)))
                J.append(bones.index(p["bone"]))
            for i in range(1, len(vs) - 1):
                I += [base, base + i, base + i + 1]
    geo[name] = (np.array(P, "<f4"), np.array(C), np.array(J, "u1"), np.array(I, "<u2" if len(P) < 65536 else "<u4"))
    tris += len(I) // 3

blob = b""
views, acc, meshes, nodes = [], [], [], []


def put(arr, target, ctype, kind, norm=False, mm=False):
    global blob
    blob += b"\0" * (-len(blob) % 4)
    views.append(dict(buffer=0, byteOffset=len(blob), byteLength=arr.nbytes, target=target))
    a = dict(bufferView=len(views) - 1, componentType=ctype, count=len(arr), type=kind)
    if norm:
        a["normalized"] = True
    if mm:
        a["min"], a["max"] = arr.min(0).tolist(), arr.max(0).tolist()
    acc.append(a)
    blob += arr.tobytes()
    return len(acc) - 1


for k, (name, (P, C, J, I)) in enumerate(geo.items()):
    # màu lưu căn bậc hai để 8 bit đủ mịn ở vùng tối; phần vẽ bình phương lại
    c8 = np.concatenate([np.round(np.sqrt(C) * 255), np.full((len(C), 1), 255)], 1).astype("u1")
    j8 = np.zeros((len(J), 4), "u1")
    j8[:, 0] = J
    at = dict(POSITION=put(P, 34962, 5126, "VEC3", mm=True), COLOR_0=put(c8, 34962, 5121, "VEC4", norm=True), _BONE=put(j8, 34962, 5121, "VEC4"))
    ix = put(I, 34963, 5123 if I.dtype == np.dtype("<u2") else 5125, "SCALAR")
    meshes.append(dict(name=name, primitives=[dict(attributes=at, indices=ix, material=k)]))
    nodes.append(dict(name=name, mesh=k))
blob += b"\0" * (-len(blob) % 4)
doc = dict(asset=dict(version="2.0", generator="scripts/phao-dai-golem.py"), scene=0, scenes=[dict(nodes=[0, 1], extras=dict(bones=bones))], nodes=nodes, meshes=meshes,
           materials=[dict(name="stone"), dict(name="lava")], accessors=acc, bufferViews=views, buffers=[dict(byteLength=len(blob))])
js = json.dumps(doc, separators=(",", ":")).encode()
js += b" " * (-len(js) % 4)
with open(OUT, "wb") as fh:
    fh.write(struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(js) + 8 + len(blob)))
    fh.write(struct.pack("<I4s", len(js), b"JSON") + js + struct.pack("<I4s", len(blob), b"BIN\0") + blob)
print(f"GOLEM {tris} tam giác, {sum(len(g[0]) for g in geo.values())} đỉnh, {(28 + len(js) + len(blob)) / 1024:.0f} KB, xương: {bones}")

# ── ảnh xem trước (tư thế gốc) ──
if SHOT:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    for name, (P, C, J, I) in geo.items():
        me = bpy.data.meshes.new(name)
        me.from_pydata([(p[0], -p[2], p[1]) for p in P], [], I.reshape(-1, 3).tolist())
        at = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        for i, c in enumerate(C):
            at.data[i].color = (*c, 1)
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        nt = m.node_tree
        vc = nt.nodes.new("ShaderNodeVertexColor")
        vc.layer_name = "Col"
        bs = nt.nodes["Principled BSDF"]
        if name == "lava":
            em = nt.nodes.new("ShaderNodeEmission")
            em.inputs[1].default_value = 1.3
            nt.links.new(vc.outputs[0], em.inputs[0])
            nt.links.new(em.outputs[0], nt.nodes["Material Output"].inputs[0])
        else:
            nt.links.new(vc.outputs[0], bs.inputs["Base Color"])
            bs.inputs["Roughness"].default_value = 0.8
        me.materials.append(m)
        sc.collection.objects.link(bpy.data.objects.new(name, me))
    w = bpy.data.worlds.new("w")
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.75, 0.78, 0.85, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.8
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 3
    sun.rotation_euler = (0.7, 0.25, 0.5)
    sc.collection.objects.link(sun)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 3.1
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.engine = "CYCLES"
    sc.cycles.samples = 24
    sc.cycles.use_denoising = False
    sc.view_settings.view_transform = "Standard"
    sc.render.resolution_x = sc.render.resolution_y = 640
    for tag, az, el in (("truoc", 0, 0.05), ("cheo", 0.6, 0.35), ("sau", math.pi, 0.2), ("game", 0.35, 0.84)):
        d = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
        cam.location = Vector((0, -0.1, 1.3)) + d * 8
        cam.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
        sc.render.filepath = SHOT.replace(".png", f"-{tag}.png")
        bpy.ops.render.render(write_still=True)
