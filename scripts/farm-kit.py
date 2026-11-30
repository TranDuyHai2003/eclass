"""
Bộ model Làng Bến Mây · F0 — cảnh mẫu khoá phong cách (docs/ai-reviews/farm-map/PLAN.md, mục "F0 — cảnh mẫu").
Chuẩn mỹ thuật: anime cel 3D sạch kiểu Rune Factory: Guardians of Azuma — CHỈ học nguyên tắc (mái ngói cong dày, gỗ, ruộng bậc,
tre, đèn lồng giấy, tán cây phân mảng rõ, màu bão hoà vừa); mọi thiết kế ở đây là nguyên bản. Dựng hoàn toàn bằng bmesh.

Chạy (server 99, Blender 5.2.1 nền):
    blender -b --factory-startup -P scripts/farm-kit.py -- --out <thư mục> [--render] [--only fk_house,cr_radish_5] [--samples 64]
Kết quả: <out>/farm_kit.glb (+ farm_kit.json: tam giác / kích thước / mốc), --render: <out>/f0-sheet-*.jpg (Cycles GPU).
Sau đó: node scripts/glb-meshopt.mjs public/world/farm/farm_kit.glb --lit

Quy ước:
  - mỗi model = MỘT node ở gốc toạ độ (glb-meshopt yêu cầu node không quay / co giãn), tên `fk_*` (công trình, đạo cụ, cây cảnh)
    hoặc `cr_<cây>_<trạng thái>` (cây trồng: 1…5 = 5 giai đoạn lớn, wilt = héo, dead = chết khô);
  - gốc = tâm đáy; mặt trước = Blender −Y (→ three +Z); 1 ô ruộng = 1 m; cây trồng đặt gốc ở mặt luống (code cộng PLOT_TOP);
  - màu: COLOR_0.rgb = màu bảng (sRGB → tuyến tính) × AO nướng Cycles (đáy tối dần xuống đất) — MỘT vật liệu `fk_paint` (trắng,
    toon trong game) + `glow_fk` (đèn lồng giấy, phát sáng); COLOR_0.a = trọng số lay gió (0 = cứng, 1 = lá / tán);
  - tán cây / bụi: pháp tuyến kéo về tâm tán (kiểu anime: cả tán đổ bóng như một khối mềm, viền vẫn lởm chởm theo cụm lá);
  - bộ phận quay: `fk_windmill_rotor` dựng quanh gốc, trục quay = Blender Y (three Z); vị trí trục trong farm_kit.json (anchors).
"""
import json
import math
import os
import random
import sys
import time

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

ARGV = globals().get("FK_ARGS") or (sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])


def opt(name, default=None):
    if name in ARGV:
        i = ARGV.index(name)
        return ARGV[i + 1] if i + 1 < len(ARGV) and not ARGV[i + 1].startswith("--") else True
    return default


OUT = os.path.abspath(opt("--out", os.path.join(os.getcwd(), "public", "world", "farm")))
RENDER = bool(opt("--render", False))
ONLY = [s for s in str(opt("--only", "")).split(",") if s] if opt("--only") else None
SAMPLES = int(opt("--samples", 64))
NO_BAKE = bool(opt("--no-bake", False))

# ───────── bảng màu Xuân (sRGB hex). Bão hoà vừa, sáng trong; tối ngả lam / tím thay vì xám bùn ─────────
P = {
    # gỗ (tuyết tùng sáng → gỗ sẫm khung), vữa trắng, giấy
    "woodL": "#d6a56a", "wood": "#c8955b", "woodM": "#a7744a", "woodD": "#6b4a33", "woodDark": "#45302a",
    "plaster": "#f3ebdd", "paper": "#fbf5e6", "logEnd": "#dcb98c",
    # ngói lam chàm (tương phản với lục Xuân), sống mái sáng
    "tile": "#4e6a9e", "tileD": "#3a4f7a", "tileL": "#7d95c4",
    "thatch": "#d9b56b", "thatchL": "#ead08a", "thatchD": "#a9853f",
    # đá / đất
    "stone": "#a9a69e", "stoneL": "#ccc8bc", "stoneD": "#83807c", "moss": "#8fae58",
    "soil": "#9a6a45", "soilD": "#7a5236", "soilL": "#b07c54", "soilWet": "#6e5040", "soilWetD": "#563e33",
    # vải / đồ
    "indigo": "#3e5ea6", "clothW": "#f6f1e6", "verm": "#e2573f", "yellow": "#f2c14e", "cream": "#f1e3c2",
    "rope": "#d8c18f", "metal": "#5b6068", "terracotta": "#c9744f", "orange": "#f39a3a",
    "straw": "#e3c27b", "strawD": "#c49f58", "burlap": "#cfae80", "hat": "#dcbb70", "bamboo": "#d8bb79", "bambooD": "#b39556",
    # lá / tán
    "leafL": "#a9d86e", "leaf": "#7fbf4f", "leafD": "#5e9e45", "leafDeep": "#3f7a3f",
    "sakuraL": "#ffc9dd", "sakura": "#f59ebf", "sakuraD": "#cf6f99",
    "trunk": "#80604a", "trunkD": "#5d4336",
    "bambooC": "#9acb5c", "bambooCD": "#5f9a48", "bambooLeaf": "#8fcf5e", "bambooLeafD": "#4c8f4a",
    "lily": "#73b04c",
    # cây trồng
    "radish": "#f7f4ec", "radishTop": "#cfe3a0", "radishLeaf": "#74c24c", "radishLeafL": "#a9de6c",
    "cabbage": "#c3e48a", "cabbageL": "#e0f2b0", "cabbageD": "#7fb85a",
    "tomato": "#e64838", "tomatoG": "#9cc552", "tomLeaf": "#5daa45", "tomLeafL": "#8fd062", "flowerY": "#f7d64a",
    "seed": "#efdfae", "tagR": "#f4f1e8", "tagC": "#9fd468", "tagT": "#e85a45", "stake": "#cdb27a",
    # héo / chết (đọc được cả khi ảnh xám: héo sáng vàng, chết nâu sẫm)
    "wiltL": "#c9be62", "wilt": "#a99a4a", "wiltD": "#857637",
    "dead": "#8e6c4c", "deadD": "#6a503b", "deadL": "#ab8c67",
    # hoa
    "nanohana": "#f7de7a", "whiteF": "#fffdf4", "blueF": "#a8d4f2", "pinkF": "#f6b8c8",
    # đồng (ống khói / ống nước Nhà Vá Gió)
    "copper": "#c07a4c", "copperD": "#8a5236",
    # phát sáng (đèn lồng giấy · cửa sổ tròn ấm)
    "glow_paper": "#ffcf8a", "glow_win": "#ffd98f",
}
GLOW = {"glow_paper", "glow_win"}
KEYS = list(P.keys())
KI = {k: i for i, k in enumerate(KEYS)}

# ───────── F0.1: loại bề mặt → texture CHI TIẾT vẽ tay trong game (components/world/scene/farm/farmDetail.ts) ─────────
# ghi vào TEXCOORD_0.x = (loại + 0,5) / 16 của từng góc mặt: 0 không · 1 gỗ · 2 ngói · 3 vữa / giấy · 4 đá rêu · 5 đất ruộng ·
# 6 vỏ cây / thân tre · 7 lá / tán · 8 rơm / tre đan / dây
PAINT_KIND = {}
for _k in ("woodL", "wood", "woodM", "woodD", "woodDark", "logEnd", "stake"):
    PAINT_KIND[_k] = 1
for _k in ("tile", "tileD", "tileL"):
    PAINT_KIND[_k] = 2
for _k in ("plaster", "paper", "clothW", "cream"):
    PAINT_KIND[_k] = 3
for _k in ("stone", "stoneL", "stoneD", "moss"):
    PAINT_KIND[_k] = 4
for _k in ("soil", "soilD", "soilL", "soilWet", "soilWetD"):
    PAINT_KIND[_k] = 5
for _k in ("trunk", "trunkD", "bambooC", "bambooCD", "dead"):
    PAINT_KIND[_k] = 6
for _k in ("leafL", "leaf", "leafD", "leafDeep", "sakuraL", "sakura", "sakuraD", "bambooLeaf", "bambooLeafD", "lily", "radishLeaf",
           "radishLeafL", "cabbage", "cabbageL", "cabbageD", "tomLeaf", "tomLeafL", "wiltL", "wilt", "wiltD", "deadD", "deadL"):
    PAINT_KIND[_k] = 7
for _k in ("thatch", "thatchL", "thatchD", "straw", "strawD", "rope", "burlap", "hat", "bamboo", "bambooD"):
    PAINT_KIND[_k] = 8


def lin(h):
    h = h.lstrip("#")
    c = [int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]


LIN = {k: lin(v) for k, v in P.items()}


def clamp(x, a=0.0, b=1.0):
    return a if x < a else b if x > b else x


def sstep(a, b, x):
    t = clamp((x - a) / (b - a))
    return t * t * (3 - 2 * t)


def xf(loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    return Matrix.Translation(Vector(loc)) @ Euler(rot, "XYZ").to_matrix().to_4x4() @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1))


def track(a, b):
    """ma trận: gốc tại a, trục +Z hướng về b (độ dài không đổi)"""
    a, b = Vector(a), Vector(b)
    q = (b - a).to_track_quat("Z", "Y")
    return Matrix.Translation(a) @ q.to_matrix().to_4x4()


# ───────── khối cơ bản (bmesh tạm, gốc toạ độ riêng) ─────────
def p_box(sx, sy, sz, bevel=0.0, segs=1, taper=None):
    t = bmesh.new()
    bmesh.ops.create_cube(t, size=1.0)
    bmesh.ops.scale(t, vec=Vector((sx, sy, sz)), verts=t.verts)
    if taper:
        for v in t.verts:
            if v.co.z > 0:
                v.co.x *= taper[0]
                v.co.y *= taper[1]
    if bevel > 0:
        bmesh.ops.bevel(t, geom=list(t.edges), offset=min(bevel, 0.45 * min(sx, sy, sz)), offset_type="OFFSET", segments=segs, profile=0.5,
                        affect="EDGES", clamp_overlap=True)
    return t


def p_cyl(r1, r2, h, segs=12, caps=True, smooth=True):
    t = bmesh.new()
    bmesh.ops.create_cone(t, cap_ends=caps, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=h)
    bmesh.ops.translate(t, vec=Vector((0, 0, h / 2)), verts=t.verts)
    t.normal_update()
    for f in t.faces:
        f.smooth = smooth and abs(f.normal.z) < 0.97
    return t


def p_sphere(segs=10, rings=7):
    t = bmesh.new()
    bmesh.ops.create_uvsphere(t, u_segments=segs, v_segments=rings, radius=1.0)
    for f in t.faces:
        f.smooth = True
    return t


def p_ico(subd=1, jitter=0.0, rnd=None, flat=None):
    t = bmesh.new()
    bmesh.ops.create_icosphere(t, subdivisions=subd + 1, radius=1.0)  # Blender: 1 = khối 20 mặt
    if jitter:
        rnd = rnd or random.Random(1)
        for v in t.verts:
            v.co *= 1.0 + jitter * (rnd.random() * 2 - 1)
    if flat is not None:
        for v in t.verts:
            v.co.z = max(v.co.z, flat)
    for f in t.faces:
        f.smooth = True
    return t


def p_lathe(prof, segs=12, smooth=True):
    """profile [(r, z)…] quay quanh Z; r ≈ 0 ở đầu / cuối = cực (khép kín)"""
    t = bmesh.new()
    rings = []
    for r, z in prof:
        if r < 1e-5:
            rings.append([t.verts.new((0, 0, z))])
        else:
            rings.append([t.verts.new((r * math.cos(2 * math.pi * i / segs), r * math.sin(2 * math.pi * i / segs), z)) for i in range(segs)])
    for a, b in zip(rings, rings[1:]):
        for i in range(segs):
            j = (i + 1) % segs
            if len(a) == 1 and len(b) == 1:
                continue
            if len(a) == 1:
                vs = [a[0], b[i], b[j]]
            elif len(b) == 1:
                vs = [a[i], a[j], b[0]]
            else:
                vs = [a[i], a[j], b[j], b[i]]
            f = t.faces.new(vs)
            f.smooth = smooth
    if len(rings[0]) > 1:
        t.faces.new(list(reversed(rings[0])))
    if len(rings[-1]) > 1:
        t.faces.new(rings[-1])
    return t


def p_sweep(path, prof, scale=None, caps=True, smooth=True, up=(0, 0, 1)):
    """profile kín [(u, v)…] quét dọc đường path; scale[i] = hệ số profile tại điểm i"""
    t = bmesh.new()
    path = [Vector(p) for p in path]
    n = len(path)
    UP = Vector(up)
    rings = []
    for i, p in enumerate(path):
        tan = (path[min(i + 1, n - 1)] - path[max(i - 1, 0)]).normalized()
        side = tan.cross(UP)
        if side.length < 1e-4:
            side = tan.cross(Vector((1, 0, 0)))
        side.normalize()
        nrm = side.cross(tan).normalized()
        s = scale[i] if scale else 1.0
        rings.append([t.verts.new(p + side * u * s + nrm * v * s) for u, v in prof])
    m = len(prof)
    for a, b in zip(rings, rings[1:]):
        for j in range(m):
            k = (j + 1) % m
            f = t.faces.new([a[j], a[k], b[k], b[j]])
            f.smooth = smooth
    if caps:
        t.faces.new(list(reversed(rings[0])))
        t.faces.new(rings[-1])
    return t


def p_prism(pts, depth):
    """đa giác (x, z) đùn theo trục Y (dày depth, tâm y = 0)"""
    t = bmesh.new()
    a = [t.verts.new((x, -depth / 2, z)) for x, z in pts]
    b = [t.verts.new((x, depth / 2, z)) for x, z in pts]
    t.faces.new(a)
    t.faces.new(list(reversed(b)))
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        t.faces.new([a[i], b[i], b[j], a[j]])
    return t


def p_puff(R, H, lobes=6, teeth=11, jag=0.2, rnd=None, ph=0.0):
    """mảng tán kiểu anime: vòm mềm, viền lượn theo `lobes` múi + răng cưa `teeth` chĩa ra / xuống, đáy lõm thu vào.
    gốc ở tâm đáy vòm (z = 0 ngang rìa); cao H, bán kính R"""
    rnd = rnd or random.Random(3)
    t = bmesh.new()
    n = teeth * 2
    lob = [1.0 + 0.13 * math.sin(lobes * (2 * math.pi * i / n) + ph) + 0.05 * (rnd.random() - 0.5) for i in range(n)]
    top = t.verts.new((0, 0, H))
    rows = []
    for k, (rf, zf) in enumerate(((0.42, 0.9), (0.74, 0.66), (0.93, 0.34))):
        rows.append([t.verts.new((R * rf * lob[i] * math.cos(2 * math.pi * i / n), R * rf * lob[i] * math.sin(2 * math.pi * i / n), H * zf)) for i in range(n)])
    rim = []
    for i in range(n):
        a = 2 * math.pi * i / n
        tooth = i % 2 == 0
        r = R * lob[i] * (1.0 + (jag if tooth else -0.06) * (0.8 + 0.4 * rnd.random()))
        rim.append(t.verts.new((r * math.cos(a), r * math.sin(a), -0.14 * H if tooth else 0.04 * H)))
    rows.append(rim)
    rows.append([t.verts.new((R * 0.62 * lob[i] * math.cos(2 * math.pi * i / n), R * 0.62 * lob[i] * math.sin(2 * math.pi * i / n), -0.24 * H)) for i in range(n)])
    bot = t.verts.new((0, 0, -0.16 * H))
    for i in range(n):
        j = (i + 1) % n
        t.faces.new([top, rows[0][i], rows[0][j]])
    for a, b in zip(rows, rows[1:]):
        for i in range(n):
            j = (i + 1) % n
            t.faces.new([a[i], b[i], b[j], a[j]])
    for i in range(n):
        j = (i + 1) % n
        t.faces.new([rows[-1][j], rows[-1][i], bot])
    for f in t.faces:
        f.smooth = True
    return t


def circ(r, n, a0=0.0):
    return [(r * math.cos(a0 + 2 * math.pi * i / n), r * math.sin(a0 + 2 * math.pi * i / n)) for i in range(n)]


def rect(w, h):
    return [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)]


def p_leaf(length, width, segs=4, curl=0.25, droop=0.0, thick=0.008, base_w=0.12, tip=1.0, lobes=0.0, single=False):
    """phiến lá hai mặt: gân dọc +X từ gốc (0, 0, 0), ngửa lên +Z; droop = cong rủ xuống theo chiều dài (rad), curl = lòng máng.
    lớp g theo chiều dài (0 gốc → 1 ngọn) để tô màu gốc sẫm → ngọn sáng"""
    t = bmesh.new()
    lg = t.verts.layers.float.new("g")
    pos = Vector((0, 0, 0))
    ang = 0.0
    rows = []
    ds = length / segs
    for i in range(segs + 1):
        s = i / segs
        w = width * (base_w + (1 - base_w) * math.sin(math.pi * min(1.0, s * 0.92 + 0.04)) ** 0.75) * (1 - (1 - tip) * s)
        if lobes:
            w *= 1 + lobes * (0.5 + 0.5 * math.cos(s * math.pi * 6))
        if i == segs:
            w = width * 0.04
        d = Vector((math.cos(ang), 0, math.sin(ang)))
        nrm = Vector((-math.sin(ang), 0, math.cos(ang)))
        c = pos.copy()
        L = c + Vector((0, w / 2, 0)) + nrm * curl * w * 0.5
        R = c + Vector((0, -w / 2, 0)) + nrm * curl * w * 0.5
        rows.append((L, c, R, nrm, s))
        pos = pos + d * ds
        ang -= droop / segs
    top, bot = [], []
    for L, c, R, nrm, s in rows:
        tv = [t.verts.new(L), t.verts.new(c), t.verts.new(R)]
        bv = [t.verts.new(L - nrm * thick), t.verts.new(c - nrm * thick), t.verts.new(R - nrm * thick)]
        for v in tv + bv:
            v[lg] = s
        top.append(tv)
        bot.append(bv)
    for a, b in zip(top, top[1:]):
        for f in (t.faces.new([a[0], a[1], b[1], b[0]]), t.faces.new([a[1], a[2], b[2], b[1]])):
            f.smooth = True
    for a, b in ([] if single else zip(bot, bot[1:])):
        for f in (t.faces.new([b[0], b[1], a[1], a[0]]), t.faces.new([b[1], b[2], a[2], a[1]])):
            f.smooth = True
    if single:
        # F0.1: phiến lá MỘT mặt (game vẽ cây trồng bằng vật liệu hai mặt) — bỏ lớp dưới
        bmesh.ops.delete(t, geom=[v for row in bot for v in row], context="VERTS")
    # lá ngửa: mặt trên hướng +Z — kiểm tra một mặt, lật cả bộ nếu ngược
    t.normal_update()
    t.faces.ensure_lookup_table()
    f0 = t.faces[0]
    if f0.normal.z < 0:
        bmesh.ops.reverse_faces(t, faces=list(t.faces))
    return t


# ───────── model ─────────
MODELS = []


def model(name, ao=0.6, lo=0.5, ground=0.0, group="props"):
    def deco(fn):
        MODELS.append({"name": name, "fn": fn, "ao": ao, "lo": lo, "ground": ground, "group": group})
        return fn

    return deco


class M:
    def __init__(self, name, seed=1):
        self.name = name
        self.bm = bmesh.new()
        L = self.bm
        self.Lk = L.faces.layers.int.new("k")
        self.Lk2 = L.faces.layers.int.new("k2")
        self.Ls = L.faces.layers.float.new("sw")
        self.Llt = L.faces.layers.float.new("lt")
        self.Lg = L.verts.layers.float.new("g")
        self.Lnk = L.verts.layers.float.new("nk")
        self.Lnc = L.verts.layers.float_vector.new("nc")
        self.rnd = random.Random(seed)
        self.anchors = {}

    def put(self, t, key, M=None, key2=None, sway=0.0, grad=None, nc=None, nk=0.0, light=0.0, closed=True):
        if closed:
            bmesh.ops.recalc_face_normals(t, faces=list(t.faces))
        if M is not None:
            bmesh.ops.transform(t, matrix=M, verts=list(t.verts))
            if M.determinant() < 0:
                bmesh.ops.reverse_faces(t, faces=list(t.faces))
        tg = t.verts.layers.float.get("g")
        vm = {}
        for v in t.verts:
            nv = self.bm.verts.new(v.co)
            if tg is not None:
                nv[self.Lg] = v[tg]
            elif grad:
                nv[self.Lg] = sstep(grad[0], grad[1], v.co.z) if len(grad) > 2 else clamp((v.co.z - grad[0]) / (grad[1] - grad[0]))
            if nc is not None:
                nv[self.Lnc] = Vector(nc)
                nv[self.Lnk] = nk
            vm[v] = nv
        for f in t.faces:
            try:
                nf = self.bm.faces.new([vm[v] for v in f.verts])
            except ValueError:
                continue
            nf[self.Lk] = KI[key]
            nf[self.Lk2] = KI[key2] if key2 else -1
            nf[self.Ls] = sway
            nf[self.Llt] = light
            nf.smooth = f.smooth
        t.free()

    # tiện ích
    def box(self, size, loc, key, rot=(0, 0, 0), bevel=0.0, segs=1, taper=None, **kw):
        self.put(p_box(*size, bevel=bevel, segs=segs, taper=taper), key, M=xf(loc, rot), **kw)

    def boxb(self, size, base, key, rot=(0, 0, 0), **kw):
        """hộp đặt theo tâm đáy"""
        self.box(size, (base[0], base[1], base[2] + size[2] / 2), key, rot=rot, **kw)

    def cyl(self, r, h, base, key, r2=None, segs=12, rot=(0, 0, 0), caps=True, smooth=True, **kw):
        self.put(p_cyl(r, r if r2 is None else r2, h, segs, caps, smooth), key, M=xf(base, rot), **kw)

    def rod(self, a, b, r, key, segs=6, r2=None, smooth=True, **kw):
        L = (Vector(b) - Vector(a)).length
        self.put(p_cyl(r, r if r2 is None else r2, L, segs, True, smooth), key, M=track(a, b), **kw)

    def beam(self, a, b, w, key, h=None, **kw):
        """thanh tiết diện chữ nhật w × h nối a → b"""
        a, b = Vector(a), Vector(b)
        L = (b - a).length
        t = p_box(w, h or w, L)
        bmesh.ops.translate(t, vec=Vector((0, 0, L / 2)), verts=t.verts)
        self.put(t, key, M=track(a, b), **kw)

    def ell(self, r, loc, key, rot=(0, 0, 0), segs=10, rings=7, **kw):
        self.put(p_sphere(segs, rings), key, M=xf(loc, rot, r), **kw)

    def blob(self, r, loc, key, subd=1, jitter=0.12, flat=None, rot=(0, 0, 0), **kw):
        self.put(p_ico(subd, jitter, self.rnd, flat), key, M=xf(loc, rot, r), **kw)

    def puff(self, R, H, loc, key, rot=(0, 0, 0), lobes=6, teeth=11, jag=0.2, **kw):
        self.put(p_puff(R, H, lobes, teeth, jag, self.rnd, self.rnd.random() * 6.28), key, M=xf(loc, rot), **kw)

    def lathe(self, prof, base, key, segs=12, rot=(0, 0, 0), scale=(1, 1, 1), smooth=True, **kw):
        self.put(p_lathe(prof, segs, smooth), key, M=xf(base, rot, scale), **kw)

    def sweep(self, path, prof, key, scale=None, up=(0, 0, 1), smooth=True, **kw):
        self.put(p_sweep(path, prof, scale, True, smooth, up), key, **kw)

    def prism(self, pts, depth, key, loc=(0, 0, 0), rot=(0, 0, 0), **kw):
        self.put(p_prism(pts, depth), key, M=xf(loc, rot), **kw)

    def leaf(self, base, yaw, pitch, length, width, key, key2=None, roll=0.0, **kw):
        lk = {k: kw.pop(k) for k in ("segs", "curl", "droop", "thick", "base_w", "tip", "lobes", "single") if k in kw}
        if getattr(self, "single_leaves", False):
            lk.setdefault("single", True)
        t = p_leaf(length, width, **lk)
        # ngả theo pitch quanh trục Y cục bộ rồi quay yaw quanh Z
        M = Matrix.Translation(Vector(base)) @ Matrix.Rotation(yaw, 4, "Z") @ Matrix.Rotation(-pitch, 4, "Y") @ Matrix.Rotation(roll, 4, "X")
        self.put(t, key, M=M, key2=key2, closed=False, **kw)


# ───────── mái ngói cong (hai mái, sống dọc X) ─────────
def gable_roof(m, L, half_d, ridge_z, eave_z, thick, key="tile", rib_key="tileD", ribs=20, rib_r=0.055, sag=0.3, lift=0.12, cy=0.0,
               eave_key="tileD", nx=6, nt=7):
    def z_at(x, t):
        return ridge_z - (ridge_z - eave_z) * (t + sag * t * (1 - t)) + lift * (abs(x) / (L / 2)) ** 3 * t * t

    for s in (-1, 1):
        t_ = bmesh.new()
        top = [[t_.verts.new((-L / 2 + L * i / nx, cy + s * half_d * j / nt, z_at(-L / 2 + L * i / nx, j / nt))) for j in range(nt + 1)] for i in range(nx + 1)]
        bot = [[t_.verts.new(v.co - Vector((0, 0, thick))) for v in col] for col in top]
        for i in range(nx):
            for j in range(nt):
                t_.faces.new([top[i][j], top[i + 1][j], top[i + 1][j + 1], top[i][j + 1]])
                t_.faces.new([bot[i][j + 1], bot[i + 1][j + 1], bot[i + 1][j], bot[i][j]])
        for i in range(nx):  # mép hiên (j = nt) + mép sống (j = 0)
            t_.faces.new([top[i][nt], top[i + 1][nt], bot[i + 1][nt], bot[i][nt]])
            t_.faces.new([top[i][0], bot[i][0], bot[i + 1][0], top[i + 1][0]])
        for j in range(nt):  # hai đầu hồi
            t_.faces.new([top[0][j], bot[0][j], bot[0][j + 1], top[0][j + 1]])
            t_.faces.new([top[nx][j], top[nx][j + 1], bot[nx][j + 1], bot[nx][j]])
        m.put(t_, key, light=0.0)
        # vệt ngói ống (hình bán nguyệt kín) chạy theo dốc
        half = [(-rib_r, 0.0), (-rib_r * 0.6, rib_r * 0.8), (rib_r * 0.6, rib_r * 0.8), (rib_r, 0.0)]
        for k in range(ribs):
            x = -L / 2 + L * (k + 0.5) / ribs
            path = [(x, cy + s * half_d * (q / 4), z_at(x, q / 4) + 0.005) for q in range(5)]
            m.sweep(path, half, rib_key, smooth=True)
            # đầu ngói (noki): đĩa tròn nhô ở mép hiên — đọc được từ góc 2.5D
            ze = z_at(x, 1.0)
            m.cyl(rib_r * 1.35, 0.05, (x, cy + s * (half_d + 0.01), ze + rib_r * 0.2), eave_key if eave_key != "tileD" else "tileL", segs=6,
                  rot=(-s * math.pi / 2, 0, 0))
        # thanh mép hiên (dãy đầu ngói)
        pts = [(-L / 2 + L * i / nx, cy + s * half_d, z_at(-L / 2 + L * i / nx, 1.0) - thick * 0.5) for i in range(nx + 1)]
        m.sweep(pts, rect(0.1, thick * 1.2), eave_key, smooth=False)
        # viền mái sáng (dải vữa dưới mép hiên) — tách mái khỏi tường khi nhìn từ trên
        pts2 = [(p[0], p[1] - s * 0.06, p[2] - thick * 0.75) for p in pts]
        m.sweep(pts2, rect(0.12, 0.05), "plaster", smooth=False)
    return z_at


def hip_roof(m, w, d, ridge_len, z0, z1, skirt, key, key2=None, bevel=0.1, cx=0.0, cy=0.0, grad=None):
    """mái bốn mái (rơm / ngói) dạng khối: chân chữ nhật w × d ở z0 (váy dày skirt xuống dưới), sống dài ridge_len ở z1"""
    t = bmesh.new()
    b = [t.verts.new((cx + x, cy + y, z0 - skirt)) for x, y in ((-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2))]
    e = [t.verts.new((cx + x, cy + y, z0)) for x, y in ((-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2))]
    r0 = t.verts.new((cx - ridge_len / 2, cy, z1))
    r1 = t.verts.new((cx + ridge_len / 2, cy, z1))
    t.faces.new(list(reversed(b)))
    for i in range(4):
        j = (i + 1) % 4
        t.faces.new([b[i], b[j], e[j], e[i]])
    t.faces.new([e[0], e[1], r1, r0])
    t.faces.new([e[1], e[2], r1])
    t.faces.new([e[2], e[3], r0, r1])
    t.faces.new([e[3], e[0], r0])
    bmesh.ops.recalc_face_normals(t, faces=list(t.faces))
    if bevel:
        bmesh.ops.bevel(t, geom=list(t.edges), offset=bevel, offset_type="OFFSET", segments=2, profile=0.6, affect="EDGES", clamp_overlap=True)
    m.put(t, key, key2=key2, grad=grad)


def lantern(m, c, r=0.17, h=0.4, band=True, cord=0.2):
    """đèn lồng giấy treo (thân phát sáng, nắp gỗ sẫm, đai đỏ son)"""
    x, y, z = c
    prof = [(0.0, -h / 2), (r * 0.62, -h / 2), (r * 0.92, -h * 0.32), (r, 0.0), (r * 0.92, h * 0.32), (r * 0.62, h / 2), (0.0, h / 2)]
    m.lathe(prof, (x, y, z), "glow_paper", segs=8)
    m.cyl(r * 0.66, 0.05, (x, y, z + h / 2 - 0.02), "woodDark", segs=8)
    m.cyl(r * 0.66, 0.05, (x, y, z - h / 2 - 0.03), "woodDark", segs=8)
    if band:
        m.cyl(r * 1.015, 0.05, (x, y, z + h * 0.12), "verm", segs=8, caps=False)
        m.cyl(r * 1.015, 0.05, (x, y, z - h * 0.2), "verm", segs=8, caps=False)
    if cord:
        m.rod((x, y, z + h / 2), (x, y, z + h / 2 + cord), 0.012, "woodDark", segs=4)


# ═════════════════════════ CÔNG TRÌNH ═════════════════════════
@model("fk_house", ao=1.0, lo=0.42, group="buildings")
def build_house(m):
    """nhà nông: nền đá, khung gỗ sẫm, vách vữa trắng + ván chân, cửa giấy kéo (một cánh hé), hiên gỗ (engawa), mái ngói lam cong dày,
    sống mái ba lớp, hồi tam giác có giằng, hai đèn lồng giấy, rèm noren chàm, chum nước, củi xếp, chậu cây"""
    rnd = m.rnd
    m.box((7.4, 5.0, 0.5), (0, 0, 0.25), "stone", bevel=0.06)
    for i in range(9):
        w = 0.62 + rnd.random() * 0.2
        m.box((w, 0.08, 0.16 + rnd.random() * 0.1), (-3.3 + i * 0.83 + rnd.random() * 0.06, -2.52, 0.24 + rnd.random() * 0.06), rnd.choice(["stoneL", "stoneD", "stone"]))
    for i in range(7):
        m.blob((0.3 + rnd.random() * 0.15, 0.12, 0.1), (-3.3 + i * 1.1 + rnd.uniform(-0.2, 0.2), -2.5, 0.02), "moss", subd=0, jitter=0.2, flat=-0.3)
    z0, zt = 0.5, 3.0
    m.box((6.6, 4.2, zt - z0), (0, 0, (z0 + zt) / 2), "plaster")
    m.box((6.72, 4.32, 0.85), (0, 0, z0 + 0.425), "woodM")
    for i in range(12):
        x = -3.08 + i * 0.56
        m.box((0.03, 0.012, 0.8), (x, -2.166, z0 + 0.42), "woodD")
    m.box((6.78, 4.38, 0.08), (0, 0, z0 + 0.87), "woodD")
    for y in (-2.15, 2.15):
        for x in (-3.35, -1.7, 0.0, 1.7, 3.35):
            if y < 0 and x == 0.0:
                continue
            m.box((0.2, 0.2, zt - z0 + 0.05), (x, y, (z0 + zt) / 2), "woodD", bevel=0.02)
    for x in (-3.35, 3.35):
        m.box((0.2, 0.2, zt - z0 + 0.05), (x, 0, (z0 + zt) / 2), "woodD", bevel=0.02)
    m.box((6.92, 4.52, 0.2), (0, 0, zt - 0.05), "woodD", bevel=0.02)
    m.box((6.78, 4.38, 0.1), (0, 0, 2.35), "woodD")
    # cửa giấy kéo (4 cánh), cánh 2 hé mở thấy trong nhà tối
    m.box((0.7, 0.02, 1.7), (-0.4, -2.16, z0 + 0.9), "woodDark")
    for i, x in enumerate((-1.2, -0.62, 0.4, 1.2)):
        y = -2.2 if i != 1 else -2.24
        m.box((0.8, 0.05, 1.78), (x, y, z0 + 0.92), "wood")
        m.box((0.66, 0.03, 1.36), (x, y - 0.02, z0 + 1.02), "paper")
        for dx in (-0.22, 0.0, 0.22):
            m.box((0.025, 0.02, 1.36), (x + dx, y - 0.035, z0 + 1.02), "woodL")
        for dz in (0.5, 0.95, 1.4):
            m.box((0.66, 0.02, 0.025), (x, y - 0.035, z0 + 0.34 + dz), "woodL")
        m.box((0.66, 0.035, 0.3), (x, y - 0.01, z0 + 0.19), "woodM")
    # cửa sổ song gỗ hai bên
    for x in (-2.55, 2.55):
        m.box((1.1, 0.02, 0.62), (x, -2.17, 1.85), "woodDark")
        m.box((1.22, 0.06, 0.07), (x, -2.2, 2.19), "woodD")
        m.box((1.22, 0.06, 0.07), (x, -2.2, 1.52), "woodD")
        for k in range(6):
            m.box((0.035, 0.04, 0.6), (x - 0.45 + k * 0.18, -2.2, 1.85), "woodL")
    # hiên gỗ
    m.box((7.0, 1.2, 0.1), (0, -2.8, z0 - 0.03), "woodL", bevel=0.015)
    for i in range(9):
        m.box((0.012, 1.18, 0.012), (-3.1 + i * 0.78, -2.8, z0 + 0.025), "woodM")
    m.box((7.0, 0.06, 0.18), (0, -3.4, z0 - 0.1), "woodM")
    for x in (-3.3, -1.1, 1.1, 3.3):
        m.boxb((0.16, 0.16, zt - z0 + 0.4), (x, -3.3, z0 - 0.4), "woodD", bevel=0.02)
    m.box((7.2, 0.18, 0.2), (0, -3.3, 2.9), "woodD", bevel=0.02)
    m.box((1.1, 0.6, 0.25), (0, -3.78, 0.125), "stoneL", bevel=0.08)
    # mái ngói cong
    R, E = 5.0, 2.85
    gable_roof(m, 8.4, 3.85, R, E, 0.17, ribs=15, rib_r=0.09, sag=0.32, lift=0.16, nt=5)
    m.box((8.5, 0.4, 0.1), (0, 0, R + 0.02), "plaster")
    m.box((8.5, 0.46, 0.2), (0, 0, R + 0.17), "tileD", bevel=0.03)
    m.rod((-4.25, 0, R + 0.32), (4.25, 0, R + 0.32), 0.13, "tileL", segs=8)
    for s in (-1, 1):
        m.box((0.26, 0.56, 0.6), (s * 4.3, 0, R + 0.3), "tileD", rot=(0, s * 0.18, 0), bevel=0.06)
        m.box((0.28, 0.2, 0.2), (s * 4.36, 0, R + 0.62), "tileL", rot=(0, s * 0.3, 0), bevel=0.05)
    # hồi tam giác
    for s in (-1, 1):
        x = s * 3.36
        m.prism([(-2.3, zt), (2.3, zt), (0.0, 4.65)], 0.1, "plaster", loc=(x, 0, 0), rot=(0, 0, math.pi / 2))
        m.beam((x + s * 0.06, -2.3, zt + 0.05), (x + s * 0.06, 0, 4.6), 0.12, "woodD")
        m.beam((x + s * 0.06, 2.3, zt + 0.05), (x + s * 0.06, 0, 4.6), 0.12, "woodD")
        m.box((0.08, 4.4, 0.12), (x + s * 0.06, 0, 3.55), "woodD")
        m.box((0.08, 0.12, 1.4), (x + s * 0.06, 0, 3.95), "woodD")
        m.box((0.06, 0.5, 0.3), (x + s * 0.07, 0.75, 3.85), "woodDark")
        m.box((0.06, 0.5, 0.3), (x + s * 0.07, -0.75, 3.85), "woodDark")
    # đèn lồng + noren
    for x in (-1.75, 1.75):
        lantern(m, (x, -3.32, 2.42), cord=0.28)
    m.rod((-0.95, -2.3, 2.3), (0.95, -2.3, 2.3), 0.02, "woodD", segs=6)
    for i, x in enumerate((-0.6, 0.0, 0.6)):
        m.box((0.56, 0.02, 0.62), (x, -2.31, 1.98), "indigo", rot=(0.04 * (i - 1), 0, 0))
        m.box((0.56, 0.022, 0.06), (x, -2.315, 1.82), "clothW")
    # chum nước, củi, chậu cây
    m.cyl(0.32, 0.72, (3.98, -1.6, 0), "woodM", segs=12)
    for z in (0.12, 0.55):
        m.cyl(0.335, 0.06, (3.98, -1.6, z), "metal", segs=12)
    m.cyl(0.29, 0.02, (3.98, -1.6, 0.71), "indigo", segs=12)
    for row in range(3):
        for k in range(4 - (row == 2)):
            x = -3.95 - k * 0.19 - (0.095 if row % 2 else 0)
            z = 0.09 + row * 0.165
            m.rod((x, -0.35, z), (x, -0.9, z), 0.09, "woodM", segs=5)
            m.cyl(0.08, 0.012, (x, -0.9, z), "logEnd", segs=5, rot=(math.pi / 2, 0, 0))
    for x in (-2.75, 2.75):
        m.cyl(0.15, 0.24, (x, -3.0, z0 + 0.02), "terracotta", r2=0.18, segs=10)
        m.blob((0.22, 0.22, 0.2), (x, -3.0, z0 + 0.38), "leaf", key2="leafL", grad=(z0 + 0.25, z0 + 0.55), nc=(x, -3.0, z0 + 0.36), nk=0.7, sway=0.6)


@model("fk_barn", ao=0.9, lo=0.45, group="buildings")
def build_barn(m):
    """kho thóc mái rơm: nền đá, ván sẫm dưới + vữa trên, khung gỗ, cửa đôi có giằng chữ Z, cửa sổ song tre, mái rơm bốn mái dày bo
    tròn, sống mái có nẹp tre; bó rơm + bao tải"""
    m.box((4.5, 3.7, 0.3), (0, 0, 0.15), "stone", bevel=0.05)
    m.box((4.2, 3.4, 1.2), (0, 0, 0.9), "woodD")
    m.box((4.1, 3.3, 1.0), (0, 0, 2.0), "plaster")
    for x, y in ((-2.1, -1.7), (2.1, -1.7), (2.1, 1.7), (-2.1, 1.7), (0, 1.7)):
        m.boxb((0.18, 0.18, 2.25), (x, y, 0.3), "woodDark", bevel=0.02)
    m.box((4.36, 3.56, 0.16), (0, 0, 2.5), "woodDark", bevel=0.02)
    m.box((4.3, 3.5, 0.08), (0, 0, 1.5), "woodDark")
    for i in range(10):
        m.box((0.025, 0.012, 1.15), (-1.9 + i * 0.42, -1.706, 0.9), "woodDark")
    for s in (-1, 1):
        x = s * 0.53
        m.box((1.0, 0.08, 1.75), (x, -1.75, 1.18), "woodM", bevel=0.015)
        for z in (0.55, 1.18, 1.8):
            m.box((0.96, 0.03, 0.1), (x, -1.8, z), "woodD")
        m.beam((x - s * 0.42, -1.8, 0.6), (x + s * 0.42, -1.8, 1.75), 0.09, "woodD", h=0.03)
        for z in (0.7, 1.65):
            m.box((0.22, 0.035, 0.06), (x + s * 0.42, -1.82, z), "metal")
    m.box((0.06, 0.02, 1.72), (0, -1.79, 1.18), "woodDark")
    m.box((0.66, 0.02, 0.52), (1.45, -1.71, 2.0), "woodDark")
    for k in range(5):
        m.cyl(0.022, 0.52, (1.21 + k * 0.12, -1.74, 1.74), "bamboo", segs=6)
    hip_roof(m, 5.3, 4.5, 1.4, 2.5, 4.55, 0.34, "thatchD", key2="thatchL", bevel=0.13, grad=(2.1, 4.6))
    m.box((1.9, 0.6, 0.3), (0, 0, 4.58), "thatchD", bevel=0.1)
    for k in range(5):
        m.box((0.08, 0.72, 0.08), (-0.72 + k * 0.36, 0, 4.7), "bambooD", bevel=0.02)
    m.rod((2.55, -1.2, 0.36), (2.55, -0.6, 0.36), 0.36, "straw", segs=12)
    m.cyl(0.365, 0.05, (2.55, -0.98, 0.36), "rope", rot=(math.pi / 2, 0, 0), segs=12)
    m.cyl(0.365, 0.05, (2.55, -0.72, 0.36), "rope", rot=(math.pi / 2, 0, 0), segs=12)
    for x, y, s in ((-2.55, -1.2, 0.3), (-2.75, -0.7, 0.26)):
        m.blob((s, s * 0.9, s * 1.2), (x, y, s * 1.0), "burlap", jitter=0.06, flat=-0.8)
        m.cyl(0.07, 0.08, (x, y, s * 2.1), "rope", segs=8)


@model("fk_windmill", ao=0.9, lo=0.45, group="buildings")
def build_windmill(m):
    """cối gió làng Á Đông: bốn chân gỗ choãi trên đế đá, đà ngang ba tầng + giằng chéo, sàn gỗ, chòi vữa trắng khung sẫm có mái ngói
    cong nhỏ, trục cánh nhô ra trước ở mốc `hub`; dưới chân: cối đá + bao thóc (cối xay thóc)"""
    rnd = m.rnd
    B, T, H = 1.2, 0.78, 3.0
    for sx in (-1, 1):
        for sy in (-1, 1):
            m.box((0.42, 0.42, 0.3), (sx * B, sy * B, 0.15), "stone", bevel=0.05)
            m.beam((sx * B, sy * B, 0.28), (sx * T, sy * T, H), 0.17, "woodD")
    for z in (0.95, 2.0):
        k = (z - 0.28) / (H - 0.28)
        w = B + (T - B) * k
        for sx in (-1, 1):
            m.box((0.12, 2 * w + 0.3, 0.13), (sx * w, 0, z), "woodM", bevel=0.01)
            m.box((2 * w + 0.3, 0.12, 0.13), (0, sx * w, z), "woodM", bevel=0.01)
    for sy in (-1, 1):
        m.beam((-B * 0.98, sy * B * 0.98, 0.35), (T * 1.02, sy * T * 1.02, H - 0.15), 0.07, "woodD", h=0.05)
        m.beam((sy * B * 0.98, B * 0.98, 0.35), (sy * T * 1.02, -T * 1.02, H - 0.15), 0.07, "woodD", h=0.05)
    m.box((2 * T + 0.5, 2 * T + 0.5, 0.12), (0, 0, H), "woodL", bevel=0.02)
    m.box((2 * T + 0.56, 2 * T + 0.56, 0.06), (0, 0, H - 0.08), "woodD")
    # chòi
    m.box((1.5, 1.3, 1.25), (0, 0.05, H + 0.68), "plaster")
    for sx in (-1, 1):
        for sy in (-1, 1):
            m.box((0.13, 0.13, 1.3), (sx * 0.74, 0.05 + sy * 0.64, H + 0.68), "woodD")
    m.box((1.58, 1.38, 0.1), (0, 0.05, H + 1.28), "woodD")
    m.box((1.58, 1.38, 0.08), (0, 0.05, H + 0.48), "woodD")
    m.box((0.5, 0.03, 0.4), (0.4, -0.61, H + 0.85), "woodDark")
    for k in range(4):
        m.box((0.03, 0.035, 0.4), (0.25 + k * 0.1, -0.63, H + 0.85), "woodL")
    gable_roof(m, 2.2, 1.15, H + 2.12, H + 1.3, 0.1, ribs=9, rib_r=0.045, sag=0.3, lift=0.22, cy=0.05, nx=4, nt=5)
    m.box((2.25, 0.24, 0.12), (0, 0.05, H + 2.17), "tileD", bevel=0.02)
    m.rod((-1.12, 0.05, H + 2.25), (1.12, 0.05, H + 2.25), 0.075, "tileL", segs=7)
    for sx in (-1, 1):
        m.box((0.16, 0.26, 0.26), (sx * 1.14, 0.05, H + 2.27), "tileD", rot=(0, sx * 0.3, 0), bevel=0.03)
    hub = (0.0, -1.02, H + 0.95)
    m.rod((0, -0.55, hub[2]), (0, hub[1] + 0.06, hub[2]), 0.085, "woodDark", segs=8)
    m.box((0.34, 0.14, 0.34), (0, -0.62, hub[2]), "woodD", bevel=0.03)
    # cối đá + bao thóc dưới chân
    m.cyl(0.42, 0.22, (0.2, -0.1, 0.0), "stoneL", segs=12)
    m.cyl(0.38, 0.16, (0.2, -0.1, 0.22), "stone", segs=12)
    m.rod((0.2, -0.1, 0.38), (0.2, -0.1, 0.62), 0.05, "woodD", segs=6)
    for x, y in ((-0.75, 0.55), (-0.55, 0.85)):
        m.blob((0.24, 0.22, 0.28), (x, y, 0.24), "burlap", jitter=0.06, flat=-0.85)
    m.anchors["windmill_hub"] = hub


@model("fk_windmill_rotor", ao=0.4, lo=0.55, ground=None, group="buildings")
def build_rotor(m):
    """6 phên tre đan (sọc tre sáng / sẫm xen kẽ) trên tay gỗ, quay quanh trục Blender Y (gốc = tâm trục)"""
    m.cyl(0.22, 0.3, (0, 0.15, 0), "woodD", rot=(math.pi / 2, 0, 0), segs=10)
    m.cyl(0.26, 0.06, (0, -0.15, 0), "woodDark", rot=(math.pi / 2, 0, 0), segs=10)
    m.ell((0.1, 0.1, 0.1), (0, -0.2, 0), "woodDark")
    for a in range(6):
        R = Matrix.Rotation(a * math.pi / 3 + 0.15, 4, "Y")
        sub = M("tmp")
        sub.box((0.08, 0.07, 1.95), (0, 0, 1.05), "woodD", bevel=0.012)
        for k in range(5):
            sub.box((0.5, 0.025, 0.24), (0.27, -0.02, 0.62 + k * 0.29), "bamboo" if k % 2 == 0 else "bambooD")
        for dz in (0.5, 1.92):
            sub.box((0.56, 0.04, 0.04), (0.27, -0.035, dz), "woodM")
        sub.box((0.035, 0.04, 1.45), (0.53, -0.035, 1.21), "woodM")
        bmesh.ops.transform(sub.bm, matrix=R, verts=list(sub.bm.verts))
        merge_model(m, sub)


def merge_model(dst, src):
    """chép toàn bộ hình học + lớp của src.bm vào dst.bm"""
    vm = {}
    for v in src.bm.verts:
        nv = dst.bm.verts.new(v.co)
        nv[dst.Lg] = v[src.Lg]
        nv[dst.Lnk] = v[src.Lnk]
        nv[dst.Lnc] = v[src.Lnc]
        vm[v] = nv
    for f in src.bm.faces:
        try:
            nf = dst.bm.faces.new([vm[v] for v in f.verts])
        except ValueError:
            continue
        nf[dst.Lk] = f[src.Lk]
        nf[dst.Lk2] = f[src.Lk2]
        nf[dst.Ls] = f[src.Ls]
        nf[dst.Llt] = f[src.Llt]
        nf.smooth = f.smooth
    src.bm.free()


def stall(m, awn=("clothW", "indigo"), skirt="indigo", banner="verm", goods="veg"):
    m.box((2.3, 0.85, 0.8), (0, 0.05, 0.4), "woodM", bevel=0.02)
    m.box((2.46, 1.0, 0.07), (0, 0.05, 0.835), "woodL", bevel=0.015)
    m.box((2.3, 0.02, 0.55), (0, -0.385, 0.46), skirt)
    m.box((2.3, 0.025, 0.08), (0, -0.39, 0.62), "clothW")
    for x in (-1.1, 1.1):
        m.boxb((0.1, 0.1, 2.25), (x, -0.55, 0), "woodD", bevel=0.015)
        m.boxb((0.1, 0.1, 2.6), (x, 0.5, 0), "woodD", bevel=0.015)
        m.beam((x, -0.55, 2.13), (x, 0.5, 2.46), 0.07, "woodD")
    phi = math.atan2(0.5, 1.6)
    Ln = math.hypot(1.6, 0.5)
    n = 6
    for i in range(n):
        x = -1.3 + (i + 0.5) * 2.6 / n
        k = awn[i % 2]
        m.box((2.6 / n + 0.002, Ln, 0.035), (x, -0.2, 2.33), k, rot=(phi, 0, 0))
        m.box((2.6 / n + 0.002, 0.025, 0.2), (x, -1.0, 1.98), k, bevel=0.008)
    if goods == "veg":
        for i, x in enumerate((-0.75, 0.0, 0.75)):
            m.box((0.6, 0.42, 0.2), (x, -0.05, 0.97), "woodL", bevel=0.02)
            m.box((0.56, 0.38, 0.02), (x, -0.05, 1.06), "woodDark")
            for j in range(6 if i != 1 else 3):
                px = x - 0.2 + (j % 3) * 0.2 + m.rnd.uniform(-0.03, 0.03)
                py = -0.12 + (j // 3) * 0.16
                if i == 0:
                    m.ell((0.05, 0.05, 0.1), (px, py, 1.1), "radish", rot=(1.2, 0, m.rnd.random() * 3))
                    m.blob((0.06, 0.06, 0.05), (px + 0.06, py, 1.12), "radishLeaf", subd=1)
                elif i == 1:
                    m.ell((0.11, 0.11, 0.1), (px, py + 0.03, 1.13), "cabbage", key2="cabbageL", grad=(1.05, 1.22))
                else:
                    m.ell((0.055, 0.055, 0.05), (px, py, 1.1), "tomato", segs=8, rings=6)
                    m.ell((0.055, 0.055, 0.05), (px + 0.1, py + 0.05, 1.12), "tomato", segs=8, rings=6)
    else:
        for i, (x, fk) in enumerate(((-0.8, "pinkF"), (-0.3, "nanohana"), (0.2, "whiteF"))):
            m.cyl(0.14, 0.26, (x, 0.0, 0.87), "woodM", r2=0.16, segs=10)
            for j in range(5):
                a = j * 1.3
                m.rod((x, 0.0, 1.0), (x + 0.12 * math.cos(a), 0.12 * math.sin(a), 1.32 + 0.06 * (j % 2)), 0.01, "leaf", segs=4)
                m.blob((0.07, 0.07, 0.06), (x + 0.12 * math.cos(a), 0.12 * math.sin(a), 1.34 + 0.06 * (j % 2)), fk, subd=1)
        for lvl, cnt in ((0, 3), (1, 2), (2, 1)):
            for j in range(cnt):
                m.ell((0.075, 0.075, 0.07), (0.62 + (j - (cnt - 1) / 2) * 0.15, -0.05, 0.94 + lvl * 0.12), "orange", segs=8, rings=6)
        lantern(m, (1.0, -0.98, 1.72), r=0.11, h=0.26, cord=0.12)
    m.rod((1.42, -0.7, 0), (1.42, -0.7, 2.7), 0.025, "woodD", segs=6)
    m.box((0.34, 0.02, 1.25), (1.6, -0.7, 1.95), banner)
    m.box((0.34, 0.022, 0.12), (1.6, -0.7, 2.5), "clothW")
    m.rod((1.42, -0.7, 2.57), (1.79, -0.7, 2.57), 0.015, "woodD", segs=4)


@model("fk_stall_a", ao=0.6, lo=0.48, group="buildings")
def build_stall_a(m):
    """sạp rau: mái vải sọc trắng–chàm có diềm, ba khay gỗ (củ cải, bắp cải, cà chua), cờ dọc đỏ son"""
    stall(m)


@model("fk_stall_b", ao=0.6, lo=0.48, group="buildings")
def build_stall_b(m):
    """sạp hoa / quả: mái vải sọc trắng–đỏ son, xô hoa ba màu, tháp cam, đèn lồng nhỏ, cờ dọc chàm"""
    stall(m, awn=("clothW", "verm"), skirt="verm", banner="indigo", goods="flower")


@model("fk_gate", ao=0.8, lo=0.45, group="buildings")
def build_gate(m):
    """cổng làng gỗ có mái ngói nhỏ (không phải torii): hai cột tròn trên chân đá, hai xà, giằng chéo, biển gỗ, đèn lồng hai bên"""
    for s in (-1, 1):
        m.box((0.6, 0.6, 0.32), (s * 1.9, 0, 0.16), "stone", bevel=0.05)
        m.cyl(0.18, 3.3, (s * 1.9, 0, 0.3), "woodD", segs=10)
        m.beam((s * 1.9, 0, 2.0), (s * 1.38, 0, 2.5), 0.12, "woodD")
        lantern(m, (s * 1.45, -0.32, 2.12), r=0.13, h=0.3, cord=0.18)
        m.box((0.06, 0.4, 0.06), (s * 1.45, -0.12, 2.5), "woodD")
    m.box((4.7, 0.28, 0.28), (0, 0, 3.08), "woodD", bevel=0.03)
    m.box((4.1, 0.2, 0.2), (0, 0, 2.52), "woodM", bevel=0.02)
    m.box((1.4, 0.08, 0.42), (0, -0.04, 2.8), "woodL", bevel=0.02)
    for dz in (-0.2, 0.2):
        m.box((1.46, 0.1, 0.04), (0, -0.05, 2.8 + dz), "woodD")
    for dx in (-0.72, 0.72):
        m.box((0.04, 0.1, 0.44), (dx, -0.05, 2.8), "woodD")
    for s in (-1, 1):
        m.box((0.06, 0.4, 0.62), (s * 0.95, 0, 3.52), "woodD")
    gable_roof(m, 5.3, 1.05, 4.05, 3.3, 0.13, ribs=16, rib_r=0.05, sag=0.3, lift=0.2, nx=6, nt=5)
    m.box((5.35, 0.3, 0.16), (0, 0, 4.12), "tileD", bevel=0.03)
    m.rod((-2.7, 0, 4.24), (2.7, 0, 4.24), 0.1, "tileL", segs=8)
    for s in (-1, 1):
        m.box((0.2, 0.36, 0.36), (s * 2.72, 0, 4.24), "tileD", rot=(0, s * 0.25, 0), bevel=0.05)


@model("fk_lamp", ao=0.5, lo=0.5, group="props")
def build_lamp(m):
    """cột đèn gỗ: chân đá, cột vuông, tay vươn, đèn hộp giấy bốn mặt có mái chóp"""
    m.box((0.42, 0.42, 0.26), (0, 0, 0.13), "stone", bevel=0.05)
    m.boxb((0.14, 0.14, 2.15), (0, 0, 0.26), "woodD", bevel=0.02)
    m.box((0.08, 0.55, 0.08), (0, -0.22, 2.3), "woodD")
    m.beam((0, 0.0, 1.95), (0, -0.3, 2.27), 0.06, "woodD")
    c = (0, -0.42, 1.98)
    m.box((0.24, 0.24, 0.3), c, "glow_paper")
    for dx in (-0.13, 0.13):
        for dy in (-0.13, 0.13):
            m.box((0.035, 0.035, 0.36), (c[0] + dx, c[1] + dy, c[2]), "woodDark")
    m.box((0.3, 0.3, 0.035), (c[0], c[1], c[2] - 0.17), "woodDark")
    m.cyl(0.25, 0.16, (c[0], c[1], c[2] + 0.17), "tile", r2=0.0, segs=4, rot=(0, 0, math.pi / 4), smooth=False)
    m.rod((c[0], c[1], c[2] + 0.3), (0, -0.42, 2.26), 0.01, "woodDark", segs=4)


@model("fk_fence", ao=0.3, lo=0.5, group="props")
def build_fence(m):
    """rào gỗ 2 m dọc X: một cột ở x = −1 (nối chuỗi; đầu kia dùng fk_post), hai thanh ngang, buộc dây"""
    m.boxb((0.12, 0.12, 0.95), (-1.0, 0, 0), "woodM", bevel=0.02)
    m.box((0.14, 0.14, 0.04), (-1.0, 0, 0.96), "woodD", bevel=0.01)
    for z in (0.42, 0.76):
        m.box((2.0, 0.05, 0.1), (0, 0.065, z), "woodL", bevel=0.012, rot=(0, 0.01 * (z - 0.6), 0))
        m.box((0.14, 0.13, 0.05), (-1.0, 0.0, z + 0.07), "rope", bevel=0.01)


@model("fk_post", ao=0.3, lo=0.5, group="props")
def build_post(m):
    m.boxb((0.12, 0.12, 0.95), (0, 0, 0), "woodM", bevel=0.02)
    m.box((0.14, 0.14, 0.04), (0, 0, 0.96), "woodD", bevel=0.01)


@model("fk_scarecrow", ao=0.4, lo=0.5, group="props")
def build_scarecrow(m):
    """bù nhìn: cột + xà, thân rơm, áo gi-lê chàm có miếng vá, tay áo, túm rơm, đầu bao bố mặt khâu, nón lá rộng"""
    m.rod((0, 0, 0), (0, 0, 1.9), 0.045, "woodD", segs=6)
    m.box((1.3, 0.07, 0.07), (0, 0, 1.45), "woodD")
    m.lathe([(0.0, 0.62), (0.27, 0.64), (0.2, 0.9), (0.0, 0.92)], (0, 0, 0), "straw", segs=10)
    m.lathe([(0.0, 0.85), (0.2, 0.9), (0.24, 1.1), (0.21, 1.36), (0.12, 1.52), (0.0, 1.55)], (0, 0, 0), "straw", segs=10)
    m.lathe([(0.0, 0.93), (0.215, 0.96), (0.255, 1.12), (0.225, 1.36), (0.14, 1.48), (0.0, 1.5)], (0, 0, 0), "indigo", segs=10)
    m.box((0.11, 0.03, 0.11), (0.08, -0.235, 1.12), "verm", rot=(0, 0.2, 0))
    for s in (-1, 1):
        m.rod((s * 0.14, 0, 1.45), (s * 0.55, 0, 1.43), 0.075, "indigo", segs=8)
        m.rod((s * 0.55, 0, 1.43), (s * 0.7, 0, 1.42), 0.03, "straw", r2=0.09, segs=8)
    m.cyl(0.065, 0.06, (0, 0, 1.52), "rope", segs=8)
    m.ell((0.2, 0.19, 0.2), (0, 0, 1.75), "burlap")
    for s in (-1, 1):
        m.ell((0.028, 0.02, 0.028), (s * 0.07, -0.175, 1.78), "woodDark", segs=6, rings=4)
    m.box((0.12, 0.02, 0.016), (0, -0.19, 1.68), "woodDark", rot=(0, 0, 0.0))
    m.cyl(0.44, 0.22, (0, 0, 1.86), "hat", r2=0.02, segs=16)
    m.cyl(0.445, 0.025, (0, 0, 1.855), "strawD", segs=16)


@model("fk_basket", ao=0.25, lo=0.5, group="props")
def build_basket(m):
    """giỏ tre đầy củ cải (quai cong)"""
    m.lathe([(0.0, 0.0), (0.17, 0.0), (0.22, 0.08), (0.25, 0.27), (0.225, 0.27), (0.2, 0.1), (0.0, 0.08)], (0, 0, 0), "bamboo", segs=12)
    for k in range(10):
        a = 2 * math.pi * k / 10
        m.beam((0.2 * math.cos(a), 0.2 * math.sin(a), 0.03), (0.252 * math.cos(a), 0.252 * math.sin(a), 0.26), 0.02, "bambooD", h=0.012)
    m.cyl(0.258, 0.03, (0, 0, 0.255), "bambooD", segs=14)
    m.sweep([(-0.24 * math.cos(t), 0, 0.27 + 0.32 * math.sin(t)) for t in [i * math.pi / 8 for i in range(9)]], circ(0.016, 5), "bambooD")
    for k, (x, y) in enumerate(((-0.08, -0.05), (0.07, 0.04), (0.02, -0.1), (-0.05, 0.09))):
        m.ell((0.045, 0.045, 0.12), (x, y, 0.3), "radish", rot=(0.5, 0.2 * k, k * 1.6), segs=7, rings=5)
        for j in range(2):
            m.leaf((x + 0.02, y, 0.36), j * 2.1 + k, 1.0, 0.14, 0.05, "radishLeaf", key2="radishLeafL", droop=0.6, segs=3)


@model("fk_shipbox", ao=0.35, lo=0.5, group="props")
def build_shipbox(m):
    """thùng giao hàng: thùng gỗ nắp dày, nẹp góc, huy hiệu tròn vàng, cờ đuôi nheo đỏ son"""
    m.box((1.0, 0.7, 0.62), (0, 0, 0.31), "woodM", bevel=0.03)
    for z in (0.2, 0.41):
        m.box((1.01, 0.71, 0.025), (0, 0, z), "woodD")
    for x in (-0.5, 0.5):
        for y in (-0.35, 0.35):
            m.box((0.07, 0.07, 0.64), (x, y, 0.32), "woodDark", bevel=0.01)
    m.box((1.08, 0.78, 0.08), (0, 0, 0.66), "woodL", bevel=0.02)
    m.box((0.32, 0.07, 0.05), (0, -0.3, 0.72), "woodDark", bevel=0.01)
    m.cyl(0.13, 0.025, (0, -0.355, 0.33), "yellow", rot=(math.pi / 2, 0, 0), segs=14)
    m.cyl(0.06, 0.03, (0, -0.362, 0.33), "verm", rot=(math.pi / 2, 0, 0), segs=10)
    m.rod((0.56, 0.3, 0), (0.56, 0.3, 1.45), 0.025, "woodD", segs=6)
    m.prism([(0.0, 1.42), (0.48, 1.29), (0.0, 1.14)], 0.02, "verm", loc=(0.57, 0.3, 0))


@model("fk_bridge", ao=0.5, lo=0.5, ground=-0.4, group="props")
def build_bridge(m):
    """cầu gỗ vòm nhỏ dọc X (dài 3,2 m): ván cong, hai dầm, lan can"""
    def z(x):
        return 0.16 + 0.32 * (1 - (x / 1.6) ** 2)

    n = 12
    for i in range(n):
        x = -1.55 + 3.1 * (i + 0.5) / n
        s = -2 * 0.32 * x / 1.6 ** 2
        m.box((3.1 / n - 0.02, 1.1, 0.06), (x, 0, z(x)), "woodL" if i % 2 else "wood", rot=(0, -math.atan(s), 0), bevel=0.01)
    for y in (-0.42, 0.42):
        m.sweep([(x / 10 * 1.7, y, z(x / 10 * 1.7) - 0.08) for x in range(-10, 11, 2)], rect(0.1, 0.14), "woodD", smooth=False, up=(0, 1, 0))
    for y in (-0.56, 0.56):
        for x in (-1.5, -0.5, 0.5, 1.5):
            m.boxb((0.08, 0.08, 0.62), (x, y, z(x) - 0.05), "woodD", bevel=0.01)
        m.sweep([(x / 10 * 1.55, y, z(x / 10 * 1.55) + 0.55) for x in range(-10, 11, 2)], rect(0.07, 0.07), "woodM", smooth=False, up=(0, 1, 0))


@model("fk_stairs", ao=0.5, lo=0.48, group="props")
def build_stairs(m):
    """bậc đá: rộng 2,2 m (X), lên 0,9 m về phía +Y (Blender) trên 2 m; má bậc đá sẫm hai bên"""
    for i in range(5):
        m.box((2.2, 0.42, (i + 1) * 0.18), (0, i * 0.4 + 0.2, (i + 1) * 0.09), "stoneL" if i % 2 else "stone", bevel=0.03)
    for s in (-1, 1):
        m.prism([(0.0, 0.0), (2.05, 0.0), (2.05, 1.0), (0.0, 0.32)], 0.3, "stoneD", loc=(s * 1.25, 0, 0), rot=(0, 0, math.pi / 2))


@model("fk_wall", ao=0.35, lo=0.42, group="props")
def build_wall(m):
    """mô-đun tường đá xếp (ruộng bậc): dài 2 m (X), cao ~1 m, mặt đá hướng −Y; nối liền theo X; đỉnh rêu"""
    rnd = m.rnd
    z = -0.12
    for row in range(3):
        h = 0.34
        x = -1.0 - (row % 2) * 0.28
        while x < 1.0:
            w = 0.42 + rnd.random() * 0.3
            x0, x1 = max(x, -1.0), min(x + w, 1.0)
            if x1 - x0 > 0.08:
                k = rnd.choices(["stone", "stoneL", "stoneD"], weights=[5, 3, 2])[0]
                m.box((x1 - x0 - 0.035, 0.48, h - 0.035), ((x0 + x1) / 2, rnd.uniform(-0.015, 0.02), z + h / 2), k, rot=(0, rnd.uniform(-0.03, 0.03), 0), bevel=0.055)
            x += w
        z += h
    m.box((2.0, 0.52, 0.07), (0, 0.02, z + 0.02), "moss", bevel=0.03)
    for i in range(4):
        x = -0.8 + i * 0.52 + rnd.uniform(-0.1, 0.1)
        m.blob((0.22 + rnd.random() * 0.12, 0.1, 0.09), (x, -0.26, -0.06), "moss", subd=1, jitter=0.2, flat=-0.3)
    for i in range(5):
        x = -0.85 + i * 0.42 + rnd.uniform(-0.08, 0.08)
        for j in range(3):
            m.leaf((x, -0.2, z + 0.04), -math.pi / 2 + (j - 1) * 0.5, 0.9, 0.2, 0.035, "leafD", key2="leafL", droop=1.0, segs=2, sway=0.6, base_w=0.5, tip=0.3)


@model("fk_plot", ao=0.12, lo=0.6, group="crops")
def build_plot(m):
    """ô luống đất khô 1 × 1 m (mặt luống ở z = 0,12)"""
    m.box((0.94, 0.94, 0.15), (0, 0, 0.045), "soil", bevel=0.05, segs=2)
    for y in (-0.26, 0.0, 0.26):
        m.box((0.78, 0.04, 0.02), (0, y, 0.118), "soilD", bevel=0.008)


@model("fk_plot_wet", ao=0.12, lo=0.6, group="crops")
def build_plot_wet(m):
    """ô luống đã tưới (đất ẩm sẫm)"""
    m.box((0.94, 0.94, 0.15), (0, 0, 0.045), "soilWet", bevel=0.05, segs=2)
    for y in (-0.26, 0.0, 0.26):
        m.box((0.78, 0.04, 0.02), (0, y, 0.118), "soilWetD", bevel=0.008)


@model("fk_lily", ao=0.1, lo=0.7, ground=None, group="nature")
def build_lily(m):
    for k, (x, y, r) in enumerate(((0, 0, 0.26), (0.38, 0.12, 0.2), (-0.2, 0.32, 0.17))):
        m.cyl(r, 0.025, (x, y, 0), "lily", segs=12, smooth=False, light=0.06 * k)
    for j in range(6):
        a = j * math.pi / 3
        m.ell((0.07, 0.035, 0.03), (0.07 * math.cos(a), 0.07 * math.sin(a), 0.06), "pinkF", rot=(0, -0.5, a), segs=6, rings=4)
    m.ell((0.035, 0.035, 0.03), (0, 0, 0.07), "flowerY", segs=6, rings=4)


# ═════════════════════════ CÂY TRỒNG (5 giai đoạn + héo + chết) ═════════════════════════
def seed_mound(m, tag):
    """giai đoạn 1 (hạt vừa gieo): ụ đất nhỏ, ba hạt, que đánh dấu có thẻ màu theo loại cây"""
    m.ell((0.16, 0.16, 0.05), (0, 0, 0.0), "soilL", segs=8, rings=4)
    for a in (0.3, 2.4, 4.4):
        m.blob((0.022, 0.022, 0.016), (0.06 * math.cos(a), 0.06 * math.sin(a), 0.045), "seed", subd=0, jitter=0.0)
    m.rod((0.22, 0.18, 0.0), (0.22, 0.18, 0.34), 0.012, "stake", segs=4)
    m.box((0.1, 0.012, 0.07), (0.22, 0.17, 0.3), tag)


def rosette(m, n, length, width, pitch, key, key2, droop=0.4, z=0.0, curl=0.3, yaw0=0.0, sway=1.0, lobes=0.0, jit=0.15):
    for i in range(n):
        a = yaw0 + 2 * math.pi * i / n + m.rnd.uniform(-jit, jit)
        L = length * m.rnd.uniform(0.85, 1.1)
        m.leaf((0.01 * math.cos(a), 0.01 * math.sin(a), z), a, pitch + m.rnd.uniform(-0.1, 0.1), L, width, key, key2=key2, droop=droop, curl=curl,
               segs=4, sway=sway, lobes=lobes)


def crop_model(name, fn):
    def wrapped(m):
        # F0.1: lá một mặt (game vẽ luống bằng vật liệu hai mặt) — ngân sách 300 tam giác / giai đoạn
        m.single_leaves = True
        fn(m)

    MODELS.append({"name": name, "fn": wrapped, "ao": 0.14, "lo": 0.62, "ground": 0.0, "group": "crops"})


def radish(stage):
    def fn(m):
        if stage == 1:
            seed_mound(m, "tagR")
        elif stage == 2:
            m.rod((0, 0, 0), (0, 0, 0.05), 0.008, "radishLeaf", segs=4, sway=0.5)
            for a in (0.0, math.pi):
                m.leaf((0, 0, 0.05), a, 0.35, 0.09, 0.07, "radishLeaf", key2="radishLeafL", droop=0.2, curl=0.4, segs=3, sway=1, tip=0.6)
        elif stage == 3:
            rosette(m, 5, 0.2, 0.07, 0.85, "radishLeaf", "radishLeafL", droop=0.5, lobes=0.15)
        elif stage == 4:
            m.ell((0.055, 0.055, 0.05), (0, 0, 0.0), "radishTop", segs=8, rings=5)
            rosette(m, 7, 0.32, 0.085, 0.95, "radishLeaf", "radishLeafL", droop=0.7, lobes=0.18)
        elif stage == 5:
            m.ell((0.085, 0.085, 0.15), (0, 0, 0.02), "radish", key2="radishTop", grad=(0.05, 0.17), segs=9, rings=6)
            rosette(m, 8, 0.38, 0.095, 1.0, "radishLeaf", "radishLeafL", droop=0.75, z=0.15, lobes=0.18)
        elif stage == "wilt":
            m.ell((0.05, 0.05, 0.04), (0, 0, 0.0), "radishTop", segs=8, rings=5)
            rosette(m, 7, 0.3, 0.08, 0.25, "wiltD", "wiltL", droop=1.5, curl=0.6, lobes=0.12)
        else:
            m.ell((0.1, 0.1, 0.03), (0, 0, 0), "soilD", segs=8, rings=4)
            rosette(m, 5, 0.22, 0.06, -0.05, "deadD", "deadL", droop=0.3, curl=0.9, sway=0.2, jit=0.5)
            m.rod((0, 0, 0), (0.03, 0.02, 0.1), 0.012, "dead", segs=4)
    return fn


def cabbage(stage):
    def fn(m):
        if stage == 1:
            seed_mound(m, "tagC")
        elif stage == 2:
            m.rod((0, 0, 0), (0, 0, 0.04), 0.009, "cabbageD", segs=4, sway=0.5)
            for a in (0.5, 0.5 + math.pi):
                m.leaf((0, 0, 0.04), a, 0.3, 0.08, 0.08, "cabbageD", key2="cabbage", droop=0.1, curl=0.5, segs=3, sway=1, base_w=0.3)
        elif stage == 3:
            rosette(m, 5, 0.17, 0.14, 0.55, "cabbageD", "cabbage", droop=0.4, curl=0.55)
        elif stage == 4:
            m.ell((0.08, 0.08, 0.07), (0, 0, 0.06), "cabbage", key2="cabbageL", grad=(0.0, 0.13), segs=8, rings=6)
            rosette(m, 7, 0.27, 0.2, 0.5, "cabbageD", "cabbage", droop=0.55, curl=0.55)
        elif stage == 5:
            m.ell((0.17, 0.17, 0.15), (0, 0, 0.13), "cabbage", key2="cabbageL", grad=(0.0, 0.28), segs=10, rings=7)
            for i in range(4):
                a = i * math.pi / 2 + 0.4
                m.leaf((0.06 * math.cos(a), 0.06 * math.sin(a), 0.07), a, 1.15, 0.2, 0.2, "cabbageD", key2="cabbage", droop=0.5, curl=0.5,
                       segs=3, sway=0.4, roll=0.0)
            rosette(m, 7, 0.3, 0.22, 0.32, "cabbageD", "cabbage", droop=0.5, curl=0.5, yaw0=0.2)
        elif stage == "wilt":
            m.ell((0.08, 0.08, 0.06), (0, 0, 0.04), "wiltL", key2="wilt", grad=(0.0, 0.1), segs=8, rings=6)
            rosette(m, 7, 0.27, 0.19, 0.0, "wiltD", "wiltL", droop=0.7, curl=0.8)
        else:
            m.ell((0.06, 0.06, 0.035), (0, 0, 0.02), "deadD", segs=8, rings=4)
            rosette(m, 6, 0.2, 0.13, -0.1, "deadD", "deadL", droop=0.2, curl=1.0, sway=0.2, jit=0.5)
    return fn


def tomato(stage):
    def fn(m):
        if stage == 1:
            seed_mound(m, "tagT")
            return
        if stage == 2:
            m.rod((0, 0, 0), (0, 0, 0.07), 0.009, "tomLeaf", segs=4, sway=0.5)
            for a in (0.3, 0.3 + math.pi):
                m.leaf((0, 0, 0.07), a, 0.4, 0.08, 0.04, "tomLeaf", key2="tomLeafL", droop=0.3, segs=3, sway=1)
            return
        dead = stage == "dead"
        wilt = stage == "wilt"
        H = {3: 0.28, 4: 0.62, 5: 0.66, "wilt": 0.55, "dead": 0.5}[stage]
        stake_h = 0.4 if stage == 3 else 0.85
        m.rod((0.06, 0.04, -0.05), (0.06, 0.04, stake_h), 0.014, "bamboo", segs=4)
        m.cyl(0.019, 0.02, (0.06, 0.04, stake_h * 0.6), "rope", segs=4, caps=False)
        lk, lk2 = ("deadD", "deadL") if dead else ("wiltD", "wiltL") if wilt else ("tomLeaf", "tomLeafL")
        lean = 0.12 if wilt else 0.2 if dead else 0.0
        pts = [(0.0, 0.0, 0.0), (0.02 + lean * 0.3, -0.01, H * 0.35), (-0.01 + lean * 0.7, 0.01, H * 0.7), (0.02 + lean, 0.0, H)]
        m.sweep(pts, circ(0.016, 4), "dead" if dead else "tomLeaf", scale=[1.0, 0.9, 0.75, 0.55], sway=0.5)
        nleaf = 3 if stage == 3 else 5
        for i in range(nleaf):
            t = (i + 1) / (nleaf + 0.5)
            z = H * t
            a = i * 2.4
            base = (lean * t + 0.01 * math.cos(a), 0.01 * math.sin(a), z)
            if dead:
                if i % 2 == 0:
                    m.leaf(base, a, -0.6, 0.1, 0.05, lk, key2=lk2, droop=0.6, curl=0.9, segs=3, sway=0.3)
                continue
            pitch = -0.5 if wilt else 0.35
            droop = 1.2 if wilt else 0.5
            for j, da in enumerate((-0.5, 0.5) if stage != 3 else (-0.45, 0.0, 0.45)):
                L = (0.11 if stage == 3 else 0.17) * (1.0 if j == 1 else 0.85)
                m.leaf(base, a + da, pitch, L, 0.075 if stage != 3 else 0.06, lk, key2=lk2, droop=droop, curl=0.35, segs=3, sway=1, lobes=0.12)
        if stage in (4, 5):
            for i in range(3 if stage == 4 else 1):
                a = i * 1.7 + 0.5
                c = (0.09 * math.cos(a), 0.09 * math.sin(a), H * (0.45 + 0.12 * i))
                m.cyl(0.035, 0.012, c, "flowerY", segs=5, sway=1)
        if stage == 5:
            for i, (a, z, ripe) in enumerate(((0.2, 0.3, 1), (2.3, 0.42, 1), (4.1, 0.52, 1), (1.2, 0.6, 0), (5.2, 0.24, 1))):
                c = (0.1 * math.cos(a), 0.1 * math.sin(a), H * z)
                m.blob((0.056, 0.056, 0.05), c, "tomato" if ripe else "tomatoG", subd=0, jitter=0.0, sway=0.8)
        if wilt:
            m.blob((0.045, 0.045, 0.04), (0.16, -0.08, 0.035), "wilt", subd=0, jitter=0.0)
        if dead:
            for k in range(3):
                a = k * 2.1 + 0.4
                m.leaf((0.16 * math.cos(a), 0.16 * math.sin(a), 0.005), a, -0.05, 0.1, 0.05, "deadD", key2="deadL", droop=0.1, curl=1.0, segs=3)
    return fn


for _crop, _f in (("radish", radish), ("cabbage", cabbage), ("tomato", tomato)):
    for _s in (1, 2, 3, 4, 5, "wilt", "dead"):
        crop_model(f"cr_{_crop}_{_s}", _f(_s))


@model("fk_rice", ao=0.1, lo=0.7, group="crops")
def build_rice(m):
    """khóm mạ (ruộng nước bậc trên)"""
    for i in range(8):
        a = i * 0.8 + m.rnd.random()
        m.leaf((0.02 * math.cos(a), 0.02 * math.sin(a), -0.04), a, 1.25 + m.rnd.uniform(-0.12, 0.08), 0.42 + m.rnd.random() * 0.12, 0.028,
               "leaf", key2="leafL", droop=0.5, curl=0.2, segs=3, sway=1, base_w=0.6, tip=0.3)


# ═════════════════════════ CÂY CẢNH (Xuân) ═════════════════════════
def tree(m, canopy, top, bottom, trunk_h=2.2, spread=1.0, seed_off=0.0, light=(0.0, 0.0)):
    """thân cong thon + cành; tán = các MẢNG lượn có rìa răng cưa xếp ba tầng (dưới rộng, giữa, chóp), pháp tuyến kéo về tâm tán
    (nk 0,65: cả tán đổ bóng thành khối mềm, rìa vẫn lởm chởm); vài mảng sáng / tối hơn (light) cho nhịp sáng tối rõ"""
    rnd = m.rnd
    pts = [(0, 0, 0), (0.07, 0.02, trunk_h * 0.35), (-0.09, 0.05, trunk_h * 0.7), (0.04, 0.0, trunk_h)]
    m.sweep(pts, circ(1.0, 6 if getattr(m, "lod1", False) else 8), "trunk", scale=[0.25, 0.2, 0.16, 0.13], sway=0.0)
    m.cyl(0.38, 0.32, (0, 0, -0.05), "trunkD", r2=0.18, segs=8)
    c = Vector((0.0, 0.0, trunk_h + 0.9 * spread))
    S = spread
    pieces = [((0, 0, -0.35), 1.75, 0.95, 0.0)]
    for i in range(5):
        a = i * 2 * math.pi / 5 + seed_off
        pieces.append(((math.cos(a) * 1.0, math.sin(a) * 1.0, -0.2 + 0.12 * (i % 2)), 1.0, 0.75, light[0] if i in (0, 3) else light[1] if i == 2 else 0.0))
    for i in range(3):
        a = i * 2 * math.pi / 3 + 0.7 + seed_off
        pieces.append(((math.cos(a) * 0.55, math.sin(a) * 0.55, 0.42), 0.95, 0.72, light[0] if i == 0 else 0.0))
    pieces.append(((0.05, -0.05, 0.98), 0.75, 0.62, light[0]))
    for k in range(4):
        a = k * math.pi / 2 + 0.4 + seed_off
        q = c + Vector((math.cos(a) * 0.95, math.sin(a) * 0.95, -0.35)) * S
        m.sweep([(0.03, 0.0, trunk_h * 0.85), (q.x * 0.5, q.y * 0.5, (trunk_h * 0.85 + q.z) / 2), (q.x, q.y, q.z)], circ(1.0, 5), "trunk",
                scale=[0.075, 0.055, 0.035], sway=0.15)
    # tâm + bán kính elip của cả tán (art bible §6: proxy = (P − tâm) / bán kính², trộn 0,85) — mảng tán đổ bóng như MỘT khối mềm
    cc = c + Vector((0, 0, 0.25 * S))
    key = tuple(round(x, 3) for x in cc)
    if not hasattr(m, "radii"):
        m.radii = {}
    m.radii[key] = (2.0 * S, 2.0 * S, 1.45 * S)
    lod1 = getattr(m, "lod1", False)
    for off, R, H, lt in (pieces[:1] + pieces[1:6:2] + pieces[-1:] if lod1 else pieces):
        p = c + Vector(off) * S
        k = 1.25 if lod1 and R < 1.5 else 1.0
        m.puff(R * S * k, H * S * k, p, canopy, key2=top, grad=(c.z - 1.1 * S, c.z + 1.4 * S), nc=tuple(cc), nk=0.85, sway=1.0, light=lt,
               rot=(0, 0, rnd.random() * 6.28), lobes=5 + rnd.randrange(3), teeth=(7 if lod1 else 10 + rnd.randrange(3)), jag=0.22)
    del bottom


@model("fk_tree_sakura", ao=0.9, lo=0.55, group="nature")
def build_sakura(m):
    """anh đào Xuân: thân xoắn nâu ấm, tán hồng phân mảng (lớn + cụm viền), sáng ngọn sẫm gốc"""
    tree(m, "sakuraD", "sakuraL", "sakuraD", trunk_h=2.0, spread=1.0, light=(0.08, -0.1))


@model("fk_tree_round", ao=0.9, lo=0.55, group="nature")
def build_round(m):
    """cây tán tròn lục Xuân"""
    tree(m, "leafD", "leafL", "leafD", trunk_h=2.3, spread=1.08, seed_off=0.7, light=(0.1, -0.12))


@model("fk_tree_sakura_l1", ao=0.9, lo=0.55, group="nature")
def build_sakura_l1(m):
    """LOD1 anh đào (≤ 1 000 tam giác): 5 mảng tán, ít răng cưa — cây trên đồi / xa"""
    m.lod1 = True
    tree(m, "sakuraD", "sakuraL", "sakuraD", trunk_h=2.0, spread=1.0, light=(0.08, -0.1))


@model("fk_tree_round_l1", ao=0.9, lo=0.55, group="nature")
def build_round_l1(m):
    """LOD1 cây tán tròn"""
    m.lod1 = True
    tree(m, "leafD", "leafL", "leafD", trunk_h=2.3, spread=1.08, seed_off=0.7, light=(0.1, -0.12))


@model("fk_tree_cone", ao=0.8, lo=0.55, group="nature")
def build_cone(m):
    """tùng tầng (nền đồi): tán nhiều tầng răng cưa lục sẫm"""
    m.cyl(0.16, 1.3, (0, 0, -0.1), "trunkD", r2=0.1, segs=6)
    prof = [(0.0, 0.85), (1.15, 1.15), (0.68, 1.55), (0.98, 1.95), (0.5, 2.4), (0.76, 2.8), (0.3, 3.25), (0.46, 3.55), (0.0, 4.25)]
    m.lathe(prof, (0, 0, 0), "leafDeep", segs=9, key2="leaf", grad=(0.9, 4.2), nc=(0, 0, 2.3), nk=0.55, sway=1.0)


@model("fk_bamboo", ao=0.7, lo=0.55, group="nature")
def build_bamboo(m):
    """khóm tre: 8 cây nghiêng nhẹ ra ngoài, thân có đốt (khoanh sáng + gờ sẫm), ngọn cong; lá mảnh nhọn mọc thành chùm rủ ở 35 %
    trên (tán thưa, thấy trời xuyên qua)"""
    rnd = m.rnd
    for i in range(6):
        a = i * 2.4 + rnd.random() * 0.5
        r = 0.12 + 0.42 * math.sqrt((i + 0.5) / 6)
        bx, by = r * math.cos(a), r * math.sin(a)
        H = 4.2 + rnd.random() * 1.6
        lean = 0.06 + 0.07 * rnd.random()

        def at(t):
            return Vector((bx + math.cos(a) * lean * H * (t ** 1.8), by + math.sin(a) * lean * H * (t ** 1.8), t * H))

        ts = [0, 0.2, 0.4, 0.6, 0.8, 0.92, 1.0]
        m.sweep([at(t) for t in ts], circ(0.055, 7), "bambooCD", scale=[1.0, 0.96, 0.9, 0.82, 0.7, 0.55, 0.3], key2="bambooC", grad=(0, H * 0.8), sway=0.4)
        nodes = int(H / 0.7)
        for k in range(1, nodes):
            t = k / nodes
            if t > 0.86:
                break
            p = at(t)
            rr = 0.055 * (1.0 - 0.3 * t)
            m.cyl(rr * 1.2, 0.045, (p.x, p.y, p.z - 0.02), "bambooCD", r2=rr * 1.05, segs=5, caps=False, sway=0.4 * t)
        for k in range(4):
            t = 0.66 + 0.09 * k
            p = at(t)
            ya = a + rnd.uniform(-1.6, 1.6)
            tw = p + Vector((math.cos(ya) * 0.22, math.sin(ya) * 0.22, 0.12))
            m.rod(p, tw, 0.01, "bambooCD", segs=3, sway=0.8)
            for j in range(4):
                ly = ya + (j - 1.5) * 0.45 + rnd.uniform(-0.12, 0.12)
                m.leaf(tw, ly, 0.15 + rnd.uniform(-0.25, 0.2), 0.32 + rnd.random() * 0.1, 0.05, "bambooLeafD", key2="bambooLeaf", droop=1.0,
                       curl=0.25, segs=2, sway=1.0, base_w=0.3, tip=0.15, nc=(0, 0, H * 0.8), nk=0.35)
        top = at(1.0)
        for j in range(3):
            m.leaf(top, a + j * 2.1, 0.6, 0.3, 0.045, "bambooLeafD", key2="bambooLeaf", droop=1.1, segs=2, sway=1.0, base_w=0.3, tip=0.15)


@model("fk_bush", ao=0.45, lo=0.55, group="nature")
def build_bush(m):
    """bụi đỗ quyên: bốn cụm lá + chấm hoa hồng"""
    c = Vector((0, 0, 0.35))
    for off, r in (((0, 0, 0.1), 0.48), ((0.38, 0.1, -0.05), 0.36), ((-0.36, 0.12, -0.05), 0.38), ((0.05, -0.3, -0.08), 0.34)):
        p = c + Vector(off)
        m.puff(r * 1.05, r * 0.95, p - Vector((0, 0, r * 0.25)), "leafD", key2="leafL", grad=(0.0, 0.9), nc=tuple(c), nk=0.7, sway=0.7, lobes=4, teeth=8, jag=0.18)
    for i in range(12):
        a = i * 2.4
        el = 0.35 + 0.5 * ((i * 7) % 5) / 5
        d = Vector((math.cos(a) * math.cos(el), math.sin(a) * math.cos(el), math.sin(el)))
        m.ell((0.055, 0.055, 0.045), c + d * 0.5 + Vector((0, 0, 0.05)), "pinkF" if i % 3 else "whiteF", segs=6, rings=4, sway=0.7)


@model("fk_flowers", ao=0.2, lo=0.6, group="nature")
def build_flowers(m):
    """khóm hoa cải vàng xen hoa trắng / lam"""
    rnd = m.rnd
    for i in range(6):
        a = i * 1.05
        m.leaf((0, 0, 0), a, 0.3, 0.22, 0.07, "leafD", key2="leaf", droop=0.4, segs=2, sway=0.5)
    for i in range(13):
        a = i * 2.4 + rnd.random()
        r = 0.08 + 0.28 * math.sqrt(rnd.random())
        x, y = r * math.cos(a), r * math.sin(a)
        h = 0.26 + rnd.random() * 0.2
        m.rod((x * 0.3, y * 0.3, 0), (x, y, h), 0.011, "leaf", segs=3, sway=0.7)
        k = "nanohana" if i % 4 else rnd.choice(["whiteF", "pinkF"])
        m.ell((0.055, 0.055, 0.035), (x, y, h + 0.02), k, segs=7, rings=4, sway=1.0)
        m.ell((0.018, 0.018, 0.012), (x, y, h + 0.05), "flowerY" if k != "nanohana" else "whiteF", segs=5, rings=3, sway=1.0)


@model("fk_rock_a", ao=0.4, lo=0.5, group="nature")
def build_rock_a(m):
    m.blob((0.8, 0.62, 0.52), (0, 0, 0.32), "stone", key2="moss", grad=(0.45, 0.75, "s"), subd=2, jitter=0.16, flat=-0.62, nc=(0, 0, 0.2), nk=0.3)


@model("fk_rock_b", ao=0.3, lo=0.5, group="nature")
def build_rock_b(m):
    m.blob((0.42, 0.36, 0.28), (0, 0, 0.16), "stoneL", key2="moss", grad=(0.26, 0.42, "s"), subd=1, jitter=0.2, flat=-0.55)


# ═════════════════════════ NƯỚNG AO + MÀU + XUẤT ═════════════════════════
# ═════════════════════════ NHÀ VÁ GIÓ (F2 · 30/11, theo yêu cầu "nhà kiểu Ghibli") ═════════════════════════
# Nhà của Bà Gió Ngân trên sườn đồi bắc, nhìn thấy từ ruộng. CHỈ học nguyên tắc nhà "sống" của phim hoạt hình đồng quê: chắp vá,
# bất đối xứng, tầng chồng lệch, mái mỗi tầng một kiểu (ngói chàm · rơm · ngói nón), ống khói đồng cong, cửa sổ tròn sáng ấm,
# ban công treo, cà kheo + giằng, ống đồng, guồng gió phên tre, vải phơi, cờ đuôi nheo, cây leo, chuông gió ống tre.
# Hoàn toàn nguyên bản (không chân đi, không mặt / biểu tượng của tác phẩm nào). Bộ phận chuyển động: guồng = model riêng
# fk_windhouse_wheel (quay quanh trục Blender Y như fk_windmill_rotor), khói = hạt trong game (mốc windhouse_smoke), vải / cờ = lay gió
# (sway), cửa sổ = vật liệu phát sáng (sáng hơn về đêm).
def _post_frame(m, cx, cy, sx, sy, z0, h, key="woodD", w=0.12, rotz=0.0):
    """khung cột 4 góc + dầm đỉnh cho một khối tường sx × sy (xoay rotz quanh tâm)"""
    R = Matrix.Rotation(rotz, 4, "Z")
    for dx, dy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        p = R @ Vector((dx * sx / 2, dy * sy / 2, 0))
        m.box((w, w, h), (cx + p.x, cy + p.y, z0 + h / 2), key, rot=(0, 0, rotz), bevel=0.015)
    for s in (-1, 1):
        p = R @ Vector((0, s * (sy / 2 + 0.005), 0))
        m.box((sx + w, w * 0.9, w * 0.9), (cx + p.x, cy + p.y, z0 + h - w * 0.45), key, rot=(0, 0, rotz))


def _round_window(m, c, r, normal_rot, frame="woodD", lit=True):
    """cửa sổ tròn: đĩa kính sáng ấm (glow) + vành gỗ ống (không nắp → không đè mặt kính) + song chữ thập"""
    rx, rz = normal_rot
    m.cyl(r, 0.05, c, "glow_win" if lit else "paper", segs=12, rot=(rx, 0, rz))
    m.cyl(r + 0.06, 0.12, c, frame, segs=12, rot=(rx, 0, rz), caps=False)
    Rm = Matrix.Rotation(rz, 4, "Z") @ Matrix.Rotation(rx, 4, "X")
    off = Rm @ Vector((0, 0, 0.065))
    cc = Vector(c) + off
    m.box((r * 2, 0.03, 0.035), tuple(cc), frame, rot=(0, 0, rz))
    m.box((0.035, 0.03, r * 2), tuple(cc), frame, rot=(0, 0, rz))


@model("fk_windhouse", ao=1.0, lo=0.42, group="buildings")
def build_windhouse(m):
    rnd = m.rnd
    Z = 2.1  # sàn trên cà kheo
    # ── mỏm đá + rêu ──
    m.blob((2.7, 2.3, 1.15), (0.2, 0.25, 0.25), "stone", subd=2, jitter=0.16, flat=-0.45)
    m.blob((1.5, 1.2, 0.85), (-2.0, -0.7, 0.1), "stoneD", subd=1, jitter=0.2)
    m.blob((1.2, 1.0, 0.7), (2.2, -1.1, 0.05), "stoneL", subd=1, jitter=0.2)
    for i in range(6):
        a = i * 1.05 + 0.3
        m.blob((0.55, 0.45, 0.18), (math.cos(a) * 1.9, math.sin(a) * 1.5, 0.95 + rnd.random() * 0.2), "moss", subd=0, jitter=0.25, flat=-0.3)
    # ── cà kheo nghiêng + giằng chéo ──
    legs = [(-1.95, -1.5), (0.05, -1.75), (1.95, -1.45), (-1.9, 1.45), (1.9, 1.4), (0.0, 1.6)]
    for x, y in legs:
        m.rod((x * 1.12, y * 1.12, 0.35), (x, y, Z - 0.05), 0.095, "woodD", segs=6)
    for (a, b) in ((0, 1), (1, 2), (3, 5), (5, 4), (0, 3), (2, 4)):
        (x0, y0), (x1, y1) = legs[a], legs[b]
        m.rod((x0 * 1.08, y0 * 1.08, 0.75), (x1, y1, Z - 0.25), 0.045, "woodM", segs=5)
    # ── sàn + lan can ──
    m.box((4.5, 3.7, 0.16), (0, 0, Z), "woodL", bevel=0.02)
    for i in range(10):
        m.box((0.012, 3.66, 0.012), (-2.0 + i * 0.44, 0, Z + 0.082), "woodM")
    rail = [(-2.2, -1.82), (2.2, -1.82), (2.2, 1.82)]
    for (xa, ya), (xb, yb) in zip(rail, rail[1:]):
        n = 6
        for k in range(n + 1):
            x, y = xa + (xb - xa) * k / n, ya + (yb - ya) * k / n
            m.box((0.06, 0.06, 0.7), (x, y, Z + 0.43), "woodD")
        m.beam((xa, ya, Z + 0.8), (xb, yb, Z + 0.8), 0.07, "woodM")
    # thang gỗ lên sàn (bên trái)
    m.beam((-2.75, -1.4, 0.15), (-2.25, -1.4, Z), 0.07, "woodD")
    m.beam((-2.75, -0.9, 0.15), (-2.25, -0.9, Z), 0.07, "woodD")
    for k in range(7):
        t = (k + 0.5) / 7
        m.box((0.05, 0.56, 0.045), (-2.75 + 0.5 * t, -1.15, 0.15 + (Z - 0.15) * t), "woodL")
    # ── tầng trệt: khối vữa khung gỗ ──
    gx, gy, gw, gd, gh = -0.3, 0.25, 3.0, 2.4, 2.0
    m.box((gw, gd, gh), (gx, gy, Z + 0.08 + gh / 2), "plaster")
    m.box((gw + 0.08, gd + 0.08, 0.5), (gx, gy, Z + 0.33), "woodM")
    _post_frame(m, gx, gy, gw, gd, Z + 0.08, gh)
    m.box((0.12, 0.1, gh), (gx + 0.35, gy - gd / 2 - 0.04, Z + 0.08 + gh / 2), "woodD")
    # cửa gỗ cong + bậc
    m.box((0.85, 0.06, 1.55), (gx - 0.65, gy - gd / 2 - 0.035, Z + 0.86), "woodM")
    m.cyl(0.43, 0.06, (gx - 0.65, gy - gd / 2 - 0.035, Z + 1.62), "woodM", segs=10, rot=(math.pi / 2, 0, 0))
    m.box((0.1, 0.07, 0.1), (gx - 0.4, gy - gd / 2 - 0.08, Z + 0.9), "metal")
    lantern(m, (gx - 1.3, gy - gd / 2 - 0.35, Z + 1.85), r=0.14, h=0.32, cord=0.18)
    m.rod((gx - 1.3, gy - gd / 2 - 0.05, Z + 2.2), (gx - 1.3, gy - gd / 2 - 0.35, Z + 2.2), 0.02, "woodDark", segs=4)
    _round_window(m, (gx + 0.85, gy - gd / 2 - 0.02, Z + 1.3), 0.34, (math.pi / 2, 0))
    # ô cửa vuông nhỏ bên hông (đông)
    m.box((0.05, 0.6, 0.5), (gx + gw / 2 + 0.02, gy + 0.3, Z + 1.35), "glow_win")
    m.box((0.08, 0.72, 0.08), (gx + gw / 2 + 0.04, gy + 0.3, Z + 1.64), "woodD")
    # ── gian phụ lệch bên đông, thấp, mái một dốc ──
    ax, ay = 1.85, -0.35
    m.box((1.5, 1.6, 1.45), (ax, ay, Z + 0.08 + 0.725), "wood", rot=(0, 0, 0.07))
    for k in range(5):
        m.box((0.03, 1.62, 0.04), (ax - 0.6 + k * 0.3, ay, Z + 0.35 + 0.25 * (k % 2)), "woodM", rot=(0, 0, 0.07))
    m.box((1.95, 2.0, 0.12), (ax + 0.05, ay, Z + 1.72), "tile", rot=(0, -0.38, 0.07), bevel=0.03)
    m.box((1.95, 0.14, 0.16), (ax + 0.05, ay - 1.0, Z + 1.7), "tileD", rot=(0, -0.38, 0.07))
    # ── mái ngói tầng trệt (bốn mái, chân cong ra) ──
    hip_roof(m, 3.7, 3.1, 1.5, Z + 2.12, Z + 2.95, 0.16, "tile", key2="tileL", bevel=0.07, cx=gx, cy=gy, grad=(Z + 2.0, Z + 3.0))
    # ── tầng trên chồng lệch, xoay −6° ──
    ux, uy, uw, ud, uh, ur = -0.75, 0.45, 2.2, 1.9, 1.45, -0.1
    uz = Z + 2.55
    m.box((uw, ud, uh), (ux, uy, uz + uh / 2), "plaster", rot=(0, 0, ur))
    _post_frame(m, ux, uy, uw, ud, uz, uh, rotz=ur)
    R = Matrix.Rotation(ur, 4, "Z")
    fw = R @ Vector((0.35, -ud / 2 - 0.02, 0))
    _round_window(m, (ux + fw.x, uy + fw.y, uz + 0.8), 0.3, (math.pi / 2, ur))
    # ban công treo + giá đỡ
    bc = R @ Vector((-0.45, -ud / 2 - 0.42, 0))
    m.box((1.1, 0.75, 0.08), (ux + bc.x, uy + bc.y, uz + 0.02), "woodL", rot=(0, 0, ur))
    for sx in (-0.45, 0.45):
        p = R @ Vector((-0.45 + sx, -ud / 2 - 0.05, 0))
        q = R @ Vector((-0.45 + sx, -ud / 2 - 0.7, 0))
        m.rod((ux + p.x, uy + p.y, uz - 0.6), (ux + q.x, uy + q.y, uz - 0.02), 0.035, "woodD", segs=5)
        m.box((0.05, 0.05, 0.55), (ux + q.x, uy + q.y, uz + 0.3), "woodD")
    p0 = R @ Vector((-1.0, -ud / 2 - 0.78, 0))
    p1 = R @ Vector((0.1, -ud / 2 - 0.78, 0))
    m.beam((ux + p0.x, uy + p0.y, uz + 0.56), (ux + p1.x, uy + p1.y, uz + 0.56), 0.05, "woodM")
    for k in range(3):  # chậu hoa trên ban công
        p = R @ Vector((-0.85 + k * 0.4, -ud / 2 - 0.72, 0))
        m.cyl(0.1, 0.14, (ux + p.x, uy + p.y, uz + 0.06), "terracotta", segs=8)
        m.blob((0.14, 0.14, 0.12), (ux + p.x, uy + p.y, uz + 0.26), ("pinkF", "nanohana", "whiteF")[k], subd=1, jitter=0.2, sway=0.5)
    # mái rơm tầng trên, lệch, dày
    hip_roof(m, 3.0, 2.7, 0.7, uz + uh + 0.05, uz + uh + 1.55, 0.3, "thatch", key2="thatchL", bevel=0.12, cx=ux - 0.05, cy=uy + 0.05,
             grad=(uz + uh, uz + uh + 1.6))
    # ô cửa chìa (bay window) vá thêm bên tây tầng trên, mái ngói con
    bw = R @ Vector((-uw / 2 - 0.35, -0.1, 0))
    m.box((0.75, 1.0, 0.85), (ux + bw.x, uy + bw.y, uz + 0.75), "woodL", rot=(0, 0, ur))
    m.box((0.06, 0.6, 0.45), (ux + bw.x - 0.36, uy + bw.y, uz + 0.8), "glow_win", rot=(0, 0, ur))
    m.box((0.95, 1.2, 0.08), (ux + bw.x - 0.05, uy + bw.y, uz + 1.3), "tile", rot=(0, 0.42, ur), bevel=0.02)
    for k in range(2):
        m.rod((ux + bw.x, uy + bw.y - 0.35 + k * 0.7, uz + 0.33), (ux + bw.x + 0.3, uy + bw.y - 0.35 + k * 0.7, uz - 0.25), 0.035, "woodD", segs=5)
    # tấm vá: ván gỗ khác màu ốp lệch trên vách vữa (dấu "chắp vá")
    for (px, pz, w_, h_, kk) in ((gx - 1.05, Z + 0.95, 0.55, 0.62, "woodL"), (gx + 0.2, Z + 1.85, 0.42, 0.34, "wood")):
        m.box((w_, 0.03, h_), (px, gy - gd / 2 - 0.025, pz), kk, rot=(0, 0.06, 0))
        for k in range(3):
            m.box((0.025, 0.035, h_ - 0.04), (px - w_ / 3 + k * w_ / 3, gy - gd / 2 - 0.045, pz), "woodD", rot=(0, 0.06, 0))
    # đèn lồng dưới hiên tầng trên + dưới mái gian phụ
    lantern(m, (ux + fw.x - 0.9, uy + fw.y - 0.25, uz + 1.2), r=0.11, h=0.26, cord=0.12)
    lantern(m, (ax + 0.75, ay - 0.95, Z + 1.45), r=0.11, h=0.26, cord=0.12)
    # ── tháp ngắm tròn + mái nón cong nghiêng ──
    tx, ty, tz = 0.75, 0.75, Z + 2.75
    m.cyl(0.6, 1.35, (tx, ty, tz), "woodL", segs=12)
    for k in range(4):
        m.cyl(0.615, 0.06, (tx, ty, tz + 0.2 + k * 0.33), "woodD", segs=12, caps=False)
    _round_window(m, (tx + 0.18, ty - 0.585, tz + 0.82), 0.2, (math.pi / 2, 0.3))
    cone = [(0.0, 0.0), (0.92, 0.0), (0.78, 0.22), (0.5, 0.6), (0.24, 1.05), (0.06, 1.45), (0.0, 1.55)]
    m.lathe(cone, (tx, ty, tz + 1.33), "tileD", segs=12, rot=(0.14, -0.12, 0))
    m.rod((tx - 0.22, ty + 0.2, tz + 2.75), (tx - 0.3, ty + 0.27, tz + 3.4), 0.025, "copper", segs=5)
    m.ell((0.07, 0.07, 0.07), (tx - 0.3, ty + 0.27, tz + 3.42), "copper")
    # cờ đuôi nheo trên đỉnh tháp (lay gió)
    m.prism([(0, 0), (0.75, -0.11), (0, -0.24)], 0.02, "verm", loc=(tx - 0.28, ty + 0.27, tz + 3.38), sway=1.0)
    # ── ống khói đồng cong ──
    path = [(-1.35, 1.0, uz + uh + 0.6), (-1.55, 1.05, uz + uh + 1.45), (-1.45, 1.0, uz + uh + 2.05), (-1.15, 0.95, uz + uh + 2.4), (-0.85, 0.9, uz + uh + 2.55)]
    m.sweep(path, circ(0.17, 8), "copper", smooth=True)
    for q in (1, 2):  # đai đồng sẫm
        m.sweep([path[q], tuple(Vector(path[q]).lerp(Vector(path[q + 1]), 0.12))], circ(0.2, 8), "copperD", smooth=True)
    end = Vector(path[-1])
    m.cyl(0.24, 0.14, (end.x + 0.04, end.y, end.z - 0.06), "copperD", segs=8, rot=(0, math.pi / 2 - 0.25, 0))
    m.anchors["windhouse_smoke"] = Vector((end.x + 0.12, end.y, end.z + 0.05))
    # ── ống đồng chạy dọc tường xuống chum ──
    pipe = [(gx + gw / 2 + 0.08, gy + 1.0, Z + 2.2), (gx + gw / 2 + 0.12, gy + 1.0, Z + 1.2), (gx + gw / 2 + 0.25, gy + 0.95, Z + 0.4),
            (gx + gw / 2 + 0.55, gy + 0.95, Z + 0.35)]
    m.sweep(pipe, circ(0.045, 6), "copper", smooth=True)
    m.cyl(0.26, 0.5, (gx + gw / 2 + 0.75, gy + 0.95, Z + 0.08), "woodM", segs=10)
    m.cyl(0.27, 0.05, (gx + gw / 2 + 0.75, gy + 0.95, Z + 0.45), "copperD", segs=10, caps=False)
    # ── trục guồng gió (cánh = fk_windhouse_wheel) ──
    hub = Vector((ax + 0.35, ay - 0.86, Z + 1.95))
    m.rod((ax + 0.35, ay - 0.5, Z + 1.95), tuple(hub), 0.05, "copper", segs=6)
    m.anchors["windhouse_wheel"] = hub
    # ── dây phơi + vải (lay gió) từ tháp sang cột ở góc sàn ──
    pole = (2.15, -1.75)
    m.rod((pole[0], pole[1], Z), (pole[0], pole[1], Z + 2.6), 0.05, "woodD", segs=6)
    a = Vector((tx + 0.45, ty - 0.35, tz + 0.9))
    b = Vector((pole[0], pole[1], Z + 2.5))
    rope = [a.lerp(b, k / 6) - Vector((0, 0, 0.18 * math.sin(math.pi * k / 6))) for k in range(7)]
    m.sweep([tuple(p) for p in rope], circ(0.015, 4), "rope", smooth=True)
    cloth = ("clothW", "indigo", "yellow", "verm", "clothW")
    for k in range(5):
        p = a.lerp(b, (k + 0.7) / 6.2) - Vector((0, 0, 0.18 * math.sin(math.pi * (k + 0.7) / 6.2)))
        d = (b - a).normalized()
        yaw = math.atan2(d.y, d.x)
        h = 0.45 + 0.1 * (k % 2)
        m.box((0.32, 0.02, h), (p.x, p.y, p.z - h / 2 - 0.02), cloth[k], rot=(0, 0, yaw), sway=1.0)
    # ── chuông gió ống tre dưới hiên ──
    for k in range(4):
        x = gx - 1.55 + k * 0.08
        m.rod((x, gy - 1.55, Z + 2.0), (x, gy - 1.55, Z + 1.7 - 0.06 * k), 0.022, "bamboo", segs=5, sway=0.8)
    # ── cây leo: vệt dây + chùm lá ở hai góc, hoa trên sàn ──
    for cx_, cy_ in ((gx - gw / 2 - 0.08, gy - gd / 2 - 0.05), (gx + gw / 2 + 0.05, gy + gd / 2 + 0.05)):
        pts = [(cx_, cy_, Z + 0.1 + k * 0.45) for k in range(5)]
        pts = [(p[0] + 0.06 * math.sin(k * 1.7), p[1], p[2]) for k, p in enumerate(pts)]
        m.sweep(pts, circ(0.03, 4), "leafDeep", smooth=True)
        for k in range(5):
            m.blob((0.26, 0.2, 0.22), (pts[k][0] + rnd.uniform(-0.12, 0.12), cy_ + rnd.uniform(-0.12, 0.12), pts[k][2] + 0.1), "leaf", key2="leafL",
                   subd=1, jitter=0.22, grad=(Z, Z + 2.5), nc=(cx_, cy_, Z + 1.0), nk=0.5, sway=0.5)
    for k in range(4):
        m.blob((0.3, 0.25, 0.22), (-1.9 + k * 0.5, -1.6, Z + 0.2), ("leaf", "pinkF", "leafD", "nanohana")[k], subd=1, jitter=0.2, sway=0.6)


@model("fk_windhouse_l1", ao=0.8, lo=0.45, group="buildings")
def build_windhouse_l1(m):
    """LOD1 (xa > 45 m): khối chính, mái, tháp, ống khói, cửa sổ sáng — ~1 k tam giác"""
    Z = 2.1
    m.blob((2.7, 2.3, 1.15), (0.2, 0.25, 0.25), "stone", subd=1, jitter=0.16, flat=-0.45)
    for x, y in ((-1.95, -1.5), (1.95, -1.45), (-1.9, 1.45), (1.9, 1.4)):
        m.rod((x * 1.12, y * 1.12, 0.35), (x, y, Z - 0.05), 0.1, "woodD", segs=4)
    m.box((4.5, 3.7, 0.16), (0, 0, Z), "woodL")
    gx, gy, gw, gd, gh = -0.3, 0.25, 3.0, 2.4, 2.0
    m.box((gw, gd, gh), (gx, gy, Z + 0.08 + gh / 2), "plaster")
    m.box((1.5, 1.6, 1.45), (1.85, -0.35, Z + 0.8), "wood", rot=(0, 0, 0.07))
    m.box((1.95, 2.0, 0.12), (1.9, -0.35, Z + 1.72), "tile", rot=(0, -0.38, 0.07))
    hip_roof(m, 3.7, 3.1, 1.5, Z + 2.12, Z + 2.95, 0.16, "tile", key2="tileL", bevel=0.0, cx=gx, cy=gy, grad=(Z + 2.0, Z + 3.0))
    uz = Z + 2.55
    m.box((2.2, 1.9, 1.45), (-0.75, 0.45, uz + 0.725), "plaster", rot=(0, 0, -0.1))
    hip_roof(m, 2.9, 2.6, 0.9, uz + 1.5, uz + 2.6, 0.28, "thatch", key2="thatchL", bevel=0.0, cx=-0.8, cy=0.5, grad=(uz + 1.45, uz + 2.65))
    tx, ty, tz = 0.75, 0.75, Z + 2.75
    m.cyl(0.6, 1.35, (tx, ty, tz), "woodL", segs=8)
    m.lathe([(0.0, 0.0), (0.92, 0.0), (0.5, 0.6), (0.0, 1.55)], (tx, ty, tz + 1.33), "tileD", segs=8, rot=(0.14, -0.12, 0))
    m.sweep([(-1.35, 1.0, uz + 2.05), (-1.48, 1.03, uz + 3.2), (-0.85, 0.9, uz + 3.73)], circ(0.14, 6), "copper")
    m.cyl(0.34, 0.05, (0.55, -0.97, Z + 1.3), "glow_win", segs=8, rot=(math.pi / 2, 0, 0))
    m.cyl(0.3, 0.05, (-0.4, -0.52, uz + 0.8), "glow_win", segs=8, rot=(math.pi / 2, 0, -0.1))


@model("fk_windhouse_wheel", ao=0.5, lo=0.6, group="buildings")
def build_windhouse_wheel(m):
    """guồng gió nhỏ: 8 nan tre + cánh vải hai màu xen kẽ, quay quanh trục Blender Y (gốc = tâm trục, mặt trước −Y)"""
    m.cyl(0.13, 0.16, (0, 0.06, 0), "copperD", rot=(math.pi / 2, 0, 0), segs=8)
    m.ell((0.08, 0.08, 0.08), (0, -0.12, 0), "copper")
    for a in range(8):
        R = Matrix.Rotation(a * math.pi / 4, 4, "Y")
        sub = M("tmp")
        sub.box((0.04, 0.04, 1.0), (0, 0, 0.55), "bambooD")
        sub.box((0.3, 0.015, 0.55), (0.16, -0.03, 0.72), "clothW" if a % 2 else "verm", sway=0.0)
        bmesh.ops.transform(sub.bm, matrix=R, verts=list(sub.bm.verts))
        merge_model(m, sub)
    # vành tre
    ring = [(math.cos(i * math.pi / 8) * 1.02, 0.0, math.sin(i * math.pi / 8) * 1.02) for i in range(17)]
    m.sweep(ring, circ(0.025, 4), "bamboo", up=(0, 1, 0))


@model("fk_cottage", ao=1.0, lo=0.42, group="buildings")
def build_cottage(m):
    """nhà nhỏ cùng ngôn ngữ chắp vá cho làng: nền đá, tầng dưới vữa, tầng trên gỗ chìa ra lệch, hai mái hai kiểu, cửa sổ tròn sáng,
    ống khói đồng cong (mốc cottage_smoke), dây phơi, bồn hoa, cây leo — ~3 k tam giác"""
    rnd = m.rnd
    m.box((3.4, 2.8, 0.4), (0, 0, 0.2), "stone", bevel=0.05)
    m.box((2.8, 2.3, 1.9), (0, 0.05, 0.4 + 0.95), "plaster")
    m.box((2.88, 2.38, 0.45), (0, 0.05, 0.62), "woodM")
    _post_frame(m, 0, 0.05, 2.8, 2.3, 0.4, 1.9)
    # cửa + mái hiên nhỏ
    m.box((0.8, 0.06, 1.45), (-0.55, -1.13, 1.12), "woodM")
    m.cyl(0.4, 0.06, (-0.55, -1.13, 1.85), "woodM", segs=10, rot=(math.pi / 2, 0, 0))
    m.box((1.2, 0.7, 0.08), (-0.55, -1.45, 2.25), "tile", rot=(0.3, 0, 0), bevel=0.02)
    lantern(m, (0.05, -1.4, 2.05), r=0.12, h=0.28, cord=0.14)
    _round_window(m, (0.75, -1.12, 1.45), 0.3, (math.pi / 2, 0))
    # tầng trên gỗ chìa lệch + xoay
    uz = 2.3
    m.box((2.3, 2.1, 1.25), (0.25, -0.1, uz + 0.62), "wood", rot=(0, 0, 0.09))
    for k in range(6):
        m.box((2.32, 0.02, 0.03), (0.25, -0.1, uz + 0.15 + k * 0.2), "woodM", rot=(0, 0, 0.09))
    m.box((0.05, 2.12, 1.25), (0.25 - 1.15, -0.1, uz + 0.62), "woodD", rot=(0, 0, 0.09))
    m.box((0.05, 2.12, 1.25), (0.25 + 1.15, -0.1, uz + 0.62), "woodD", rot=(0, 0, 0.09))
    R = Matrix.Rotation(0.09, 4, "Z")
    w = R @ Vector((-0.35, -1.06, 0))
    _round_window(m, (0.25 + w.x, -0.1 + w.y, uz + 0.7), 0.25, (math.pi / 2, 0.09))
    # mái ngói tầng dưới (bốn mái thấp) + mái rơm tầng trên (dốc, lệch)
    hip_roof(m, 3.4, 2.9, 1.6, 2.3, 2.75, 0.14, "tile", key2="tileL", bevel=0.06, grad=(2.2, 2.8))
    hip_roof(m, 2.8, 2.6, 0.7, uz + 1.3, uz + 2.3, 0.26, "thatch", key2="thatchL", bevel=0.1, cx=0.2, cy=-0.05, grad=(uz + 1.2, uz + 2.3))
    # ống khói đồng cong
    path = [(1.05, 0.7, uz + 1.2), (1.15, 0.75, uz + 2.0), (1.0, 0.7, uz + 2.5), (0.75, 0.65, uz + 2.7)]
    m.sweep(path, circ(0.1, 8), "copper", smooth=True)
    end = Vector(path[-1])
    m.cyl(0.15, 0.1, (end.x - 0.03, end.y, end.z - 0.05), "copperD", segs=8, rot=(0, -math.pi / 2 + 0.3, 0))
    m.anchors["cottage_smoke"] = Vector((end.x - 0.1, end.y, end.z + 0.05))
    # hiên chái mái nghiêng trên hai cột (bên trái cửa) + tấm vá ván
    for x in (-1.35, -0.05):
        m.box((0.1, 0.1, 1.75), (x, -1.62, 1.27), "woodD", bevel=0.01)
    m.box((1.6, 0.9, 0.09), (-0.7, -1.45, 2.22), "thatch", rot=(0.32, 0, 0), bevel=0.03)
    m.box((0.5, 0.03, 0.55), (1.0, -1.115, 0.85), "woodL", rot=(0, -0.08, 0))
    # cửa sổ mái tròn trên mái rơm
    m.box((0.5, 0.45, 0.42), (0.25, -0.95, uz + 1.55), "wood", rot=(0, 0, 0.09))
    _round_window(m, (0.25, -1.18, uz + 1.56), 0.15, (math.pi / 2, 0.09))
    m.box((0.66, 0.62, 0.07), (0.25, -0.97, uz + 1.8), "thatchD", rot=(0.25, 0, 0.09))
    # bồn hoa dưới cửa sổ + cây leo góc
    m.box((0.8, 0.22, 0.18), (0.75, -1.27, 0.95), "woodM")
    for k in range(3):
        m.blob((0.16, 0.12, 0.13), (0.5 + k * 0.25, -1.28, 1.12), ("pinkF", "nanohana", "blueF")[k], subd=1, jitter=0.2, sway=0.5)
    for k in range(5):
        m.blob((0.24, 0.2, 0.22), (1.45 + rnd.uniform(-0.05, 0.08), -1.1 + rnd.uniform(-0.1, 0.1), 0.5 + k * 0.42), "leaf", key2="leafL", subd=1,
               jitter=0.22, grad=(0.3, 2.5), nc=(1.45, -1.1, 1.4), nk=0.5, sway=0.5)
    # dây phơi sang cột bên tây
    m.rod((-2.1, -0.9, 0.0), (-2.1, -0.9, 2.0), 0.045, "woodD", segs=6)
    a = Vector((-1.42, -0.9, 1.95))
    b = Vector((-2.1, -0.9, 1.95))
    m.rod(tuple(a), tuple(b), 0.012, "rope", segs=4)
    for k, ck in enumerate(("clothW", "indigo")):
        p = a.lerp(b, 0.3 + 0.4 * k)
        m.box((0.22, 0.02, 0.4), (p.x, p.y, p.z - 0.22), ck, sway=1.0)
    # củi xếp + chum
    for k in range(3):
        m.rod((1.6, 0.4 + k * 0.17, 0.5), (2.05, 0.4 + k * 0.17, 0.5), 0.08, "woodM", segs=5)
    m.cyl(0.24, 0.55, (-1.5, 0.9, 0.4), "terracotta", r2=0.2, segs=10)


def setup_scene():
    sc = bpy.context.scene
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for me_ in list(bpy.data.meshes):
        bpy.data.meshes.remove(me_)
    sc.render.engine = "CYCLES"
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "CUDA"
        prefs.get_devices()
        for d in prefs.devices:
            d.use = d.type == "CUDA"
        sc.cycles.device = "GPU"
    except Exception as e:  # noqa: BLE001
        print("GPU?", e)
    sc.world = sc.world or bpy.data.worlds.new("World")
    return sc


def get_mat(name):
    mt = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mt.use_nodes = True
    bsdf = next(n for n in mt.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (1, 1, 1, 1)
    bsdf.inputs["Roughness"].default_value = 0.7
    # một mặt (glTF doubleSided = false) — khớp game (farmToon: FrontSide); vách mỏng hai lớp ngược chiều không tranh độ sâu
    mt.use_backface_culling = True
    return mt



# ───────── chống z-fighting (30/11, scripts/glb-zfight-audit.mjs) ─────────
def _poly2d(f, o, u, v):
    return [((x.co - o).dot(u), (x.co - o).dot(v)) for x in f.verts]


def _clip(subj, clip):
    """Sutherland–Hodgman: giao hai đa giác lồi 2D (thứ tự đỉnh bất kỳ chiều)"""
    def area(P):
        return 0.5 * sum(P[i][0] * P[(i + 1) % len(P)][1] - P[(i + 1) % len(P)][0] * P[i][1] for i in range(len(P)))
    if area(clip) < 0:
        clip = clip[::-1]
    out = subj
    for i in range(len(clip)):
        a, b = clip[i], clip[(i + 1) % len(clip)]
        inp, out = out, []
        if not inp:
            break
        def inside(p):
            return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= -1e-9
        def inter(p, q):
            x1, y1, x2, y2 = a[0], a[1], b[0], b[1]
            x3, y3, x4, y4 = p[0], p[1], q[0], q[1]
            den = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4)
            if abs(den) < 1e-12:
                return q
            t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / den
            return (x1 + t * (x2 - x1), y1 + t * (y2 - y1))
        for j in range(len(inp)):
            p, q = inp[j], inp[(j + 1) % len(inp)]
            if inside(q):
                if not inside(p):
                    out.append(inter(p, q))
                out.append(q)
            elif inside(p):
                out.append(inter(p, q))
    return abs(area(out)) if len(out) >= 3 else 0.0


def zfight_clean(bm, eps=0.003, min_area=0.0004, push=0.004, name="", qoff=0.0):
    """Gỡ các cặp mặt ĐỒNG PHẲNG CHỒNG NHAU trong một model (nguồn sọc nhấp nháy khi máy quay chạy):
      • cùng chiều: mặt nhỏ nằm gọn trong mặt lớn → xoá mặt nhỏ (trùng hẳn) · chồng một phần → tách mặt nhỏ, đẩy ra ngoài `push` m;
      • ngược chiều, mặt nhỏ chìm hẳn trong mặt lớn (hai khối áp mặt vào nhau, Δ ≈ 0) → xoá mặt nhỏ (mặt khuất, bớt tam giác).
    Vách mỏng hai lớp ngược chiều (cả hai mặt nhìn thấy) giữ nguyên: vật liệu một mặt (get_mat bật backface culling, game dùng
    FrontSide) nên không tranh độ sâu. Trả (xoá, đẩy)."""
    bm.faces.ensure_lookup_table()
    info = []
    for f in bm.faces:
        if len(f.verts) < 3:
            continue
        a = f.calc_area()
        if a < 1e-7:
            continue
        n = f.normal.copy()
        if n.length < 0.5:
            continue
        c = f.calc_center_median()
        info.append((f, n, n.dot(c), a, c))
    # gom theo hướng pháp tuyến (gộp n và −n) + khoảng cách mặt phẳng
    buckets = {}
    for it in info:
        f, n, d, a, c = it
        s = 1 if (n.x, n.y, n.z) > (0, 0, 0) else -1
        key = (round(n.x * s * 20 + qoff), round(n.y * s * 20 + qoff), round(n.z * s * 20 + qoff))
        buckets.setdefault(key, []).append((it, s))
    dead, pushed = set(), 0
    for lst in buckets.values():
        if len(lst) < 2:
            continue
        lst.sort(key=lambda t: t[0][2] * t[1])
        for i in range(len(lst)):
            (fa, na, da, aa, ca), sa = lst[i]
            if fa in dead or not fa.is_valid:
                continue
            for j in range(i + 1, len(lst)):
                (fb, nb, db, ab, cb), sb = lst[j]
                if db * sb - da * sa > eps:
                    break
                if fb in dead or fa in dead or not fa.is_valid or not fb.is_valid:
                    continue
                dot = na.dot(nb)
                if abs(dot) < 0.9998 or abs(nb.dot(ca) - db) > eps:
                    continue
                # chiếu hai mặt lên mặt phẳng của mặt lớn
                big, small, nbig = (fa, fb, na) if aa >= ab else (fb, fa, nb)
                u = (big.verts[1].co - big.verts[0].co)
                if u.length < 1e-9:
                    continue
                u.normalize()
                v = nbig.cross(u)
                o = big.verts[0].co
                ov = _clip(_poly2d(small, o, u, v), _poly2d(big, o, u, v))
                if ov < min_area:
                    continue
                sa_ = min(aa, ab)
                contained = ov > 0.97 * sa_
                if dot > 0:
                    if contained:
                        dead.add(small)
                    else:
                        nn = small.normal.copy()
                        r = bmesh.ops.split(bm, geom=[small])
                        vs = [g for g in r["geom"] if isinstance(g, bmesh.types.BMVert)]
                        for vv in vs:
                            vv.co += nn * push
                        pushed += 1
                elif contained and abs(nb.dot(ca) - db) < 0.0006 and sa_ < 0.9 * max(aa, ab):
                    dead.add(small)
    dead = {f for f in dead if f.is_valid}
    if dead:
        bmesh.ops.delete(bm, geom=list(dead), context="FACES_ONLY")
    # đỉnh mồ côi sau khi xoá mặt
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    if dead or pushed:
        print(f"    zfight {name}: xoá {len(dead)} mặt, đẩy {pushed} mặt")
    return len(dead), pushed

def finish(sc, spec, mm):
    name = spec["name"]
    me = bpy.data.meshes.new(name)
    mm.bm.normal_update()
    if not opt("--no-zclean"):
        # hai lượt lệch lưới lượng tử pháp tuyến (cặp nằm sát ranh giới ô của lượt đầu vẫn được bắt)
        zfight_clean(mm.bm, name=name)
        mm.bm.normal_update()
        zfight_clean(mm.bm, name=name, qoff=0.5)
        mm.bm.normal_update()
    mm.bm.to_mesh(me)
    mm.bm.free()
    obj = bpy.data.objects.new(name, me)
    sc.collection.objects.link(obj)
    me.materials.append(get_mat("fk_paint"))
    me.materials.append(get_mat("glow_fk"))
    A = me.attributes
    kk = [d.value for d in A["k"].data]
    k2 = [d.value for d in A["k2"].data]
    sw = [d.value for d in A["sw"].data]
    lt = [d.value for d in A["lt"].data]
    gv = [d.value for d in A["g"].data]
    nk = [d.value for d in A["nk"].data]
    nc = [Vector(d.vector) for d in A["nc"].data]
    glow_i = {KI[k] for k in GLOW}
    for p in me.polygons:
        p.material_index = 1 if kk[p.index] in glow_i else 0
    # pháp tuyến tán cây: kéo về tâm tán (bóng mềm cả khối)
    if any(x > 0 for x in nk):
        cn = [Vector(c.vector) for c in me.corner_normals]
        out = []
        for p in me.polygons:
            for li in p.loop_indices:
                vi = me.loops[li].vertex_index
                n = cn[li]
                if nk[vi] > 0:
                    d = (me.vertices[vi].co - nc[vi])
                    rad = getattr(mm, "radii", {}).get(tuple(round(x, 3) for x in nc[vi]))
                    if rad:
                        d = Vector((d.x / (rad[0] * rad[0]), d.y / (rad[1] * rad[1]), d.z / (rad[2] * rad[2])))
                    if d.length > 1e-5:
                        n = n.lerp(d.normalized(), nk[vi]).normalized()
                out.append(n)
        for p in me.polygons:
            if nk[me.loops[p.loop_indices[0]].vertex_index] > 0:
                p.use_smooth = True
        me.normals_split_custom_set(out)
    ca = me.color_attributes.new("Col", "FLOAT_COLOR", "CORNER")
    me.color_attributes.active_color = ca
    me.color_attributes.render_color_index = 0
    ao = [1.0] * len(me.loops)
    if not NO_BAKE:
        gobj = None
        if spec["ground"] is not None:
            gm = bpy.data.meshes.new("_gnd")
            bmg = bmesh.new()
            bmesh.ops.create_grid(bmg, x_segments=1, y_segments=1, size=25)
            bmesh.ops.translate(bmg, vec=Vector((0, 0, spec["ground"])), verts=bmg.verts)
            bmg.to_mesh(gm)
            bmg.free()
            gobj = bpy.data.objects.new("_gnd", gm)
            sc.collection.objects.link(gobj)
        sc.world.light_settings.distance = spec["ao"]
        sc.cycles.samples = SAMPLES
        for o in list(sc.objects):
            o.select_set(False)
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        hidden = [o for o in sc.objects if o not in (obj, gobj) and not o.hide_render]
        for o in hidden:
            o.hide_render = True
        bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
        for o in hidden:
            o.hide_render = False
        ao = [d.color[0] for d in ca.data]
        if gobj:
            bpy.data.objects.remove(gobj, do_unlink=True)
            bpy.data.meshes.remove(gm)
    lo = spec["lo"]
    for p in me.polygons:
        k = kk[p.index]
        glow = k in glow_i
        base = LIN[KEYS[k]]
        for li in p.loop_indices:
            vi = me.loops[li].vertex_index
            c = base
            if k2[p.index] >= 0:
                c2 = LIN[KEYS[k2[p.index]]]
                g = gv[vi]
                c = [c[i] + (c2[i] - c[i]) * g for i in range(3)]
            if glow:
                ca.data[li].color = (c[0], c[1], c[2], 0.0)
                continue
            a = lo + (1 - lo) * min(1.0, ao[li] * 1.08)
            f = a * (1.0 + lt[p.index])
            ca.data[li].color = (c[0] * f, c[1] * f, c[2] * f, sw[p.index])
    uvl = me.uv_layers.new(name="kind")
    for p in me.polygons:
        kind = PAINT_KIND.get(KEYS[kk[p.index]], 0)
        u = (kind + 0.5) / 16.0
        for li in p.loop_indices:
            uvl.data[li].uv = (u, 0.5)
    for nm in ("k", "k2", "sw", "lt", "g", "nk", "nc"):
        if nm in me.attributes:
            me.attributes.remove(me.attributes[nm])
    tris = sum(len(p.vertices) - 2 for p in me.polygons)
    return obj, tris


def to_three(v):
    return [round(v[0], 4), round(v[2], 4), round(-v[1], 4)]


def run():
    sc = setup_scene()
    t0 = time.time()
    built = []
    for spec in MODELS:
        if ONLY and spec["name"] not in ONLY:
            continue
        mm = M(spec["name"], seed=sum(map(ord, spec["name"])))
        spec["fn"](mm)
        obj, tris = finish(sc, spec, mm)
        bb = [Vector(c) for c in obj.bound_box]
        mn = Vector((min(c.x for c in bb), min(c.y for c in bb), min(c.z for c in bb)))
        mx = Vector((max(c.x for c in bb), max(c.y for c in bb), max(c.z for c in bb)))
        built.append({"name": spec["name"], "obj": obj, "tris": tris, "group": spec["group"], "min": mn, "max": mx, "anchors": mm.anchors})
        print(f"  {spec['name']}: {tris} tam giác ({time.time() - t0:.1f}s)")
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, "farm_kit.glb" if not ONLY else "farm_kit_partial.glb")
    for o in list(sc.objects):
        o.select_set(False)
    for b in built:
        b["obj"].select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_apply=True, export_vertex_color="ACTIVE",
                              export_all_vertex_colors=False, export_materials="EXPORT", export_yup=True)
    manifest = {
        "models": {b["name"]: {"tris": b["tris"], "group": b["group"], "size": [round(b["max"].x - b["min"].x, 3), round(b["max"].z - b["min"].z, 3), round(b["max"].y - b["min"].y, 3)]} for b in built},
        "anchors": {k: to_three(v) for b in built for k, v in b["anchors"].items()},
        "plotTop": 0.12,
        "tris": sum(b["tris"] for b in built),
    }
    if not ONLY:
        with open(os.path.join(OUT, "farm_kit.json"), "w", encoding="utf-8") as f:
            json.dump(manifest, f, ensure_ascii=False, indent=1)
    print(f"farm_kit: {len(built)} model, {manifest['tris']} tam giác → {path} ({os.path.getsize(path)} B) trong {time.time() - t0:.0f}s")
    if RENDER:
        render_sheets(sc, built)


# ═════════════════════════ TỜ MẪU (Cycles) ═════════════════════════
def preview_materials():
    for nm, emit in (("fk_paint", 0.0), ("glow_fk", 3.0)):
        mt = bpy.data.materials[nm]
        nt = mt.node_tree
        bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        at = nt.nodes.new("ShaderNodeVertexColor")
        at.layer_name = "Col"
        nt.links.new(at.outputs["Color"], bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = 0.75
        if emit:
            nt.links.new(at.outputs["Color"], bsdf.inputs["Emission Color"])
            bsdf.inputs["Emission Strength"].default_value = emit


def label(sc, text, loc, size=0.3, rot=(math.radians(60), 0, 0)):
    cu = bpy.data.curves.new("lbl", "FONT")
    cu.body = text
    cu.size = size
    cu.align_x = "CENTER"
    ob = bpy.data.objects.new("lbl", cu)
    ob.location = loc
    ob.rotation_euler = rot
    mt = bpy.data.materials.new("lbl")
    mt.use_nodes = True
    next(n for n in mt.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value = (0.05, 0.05, 0.08, 1)
    cu.materials.append(mt)
    sc.collection.objects.link(ob)
    return ob


def shoot(sc, objs, out, center, extent, res=(1800, 900), el=32, az=-28, floor="#b7d38a"):
    for o in sc.objects:
        o.hide_render = o not in objs
    fm = bpy.data.meshes.new("_floor")
    bmg = bmesh.new()
    bmesh.ops.create_grid(bmg, x_segments=1, y_segments=1, size=80)
    bmg.to_mesh(fm)
    bmg.free()
    fl = bpy.data.objects.new("_floor", fm)
    mt = bpy.data.materials.new("_floor")
    mt.use_nodes = True
    next(n for n in mt.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value = (*lin(floor), 1)
    fm.materials.append(mt)
    fl.location = (center.x, center.y, 0)
    sc.collection.objects.link(fl)
    cd = bpy.data.cameras.new("_cam")
    cd.type = "ORTHO"
    cd.ortho_scale = extent
    cam = bpy.data.objects.new("_cam", cd)
    sc.collection.objects.link(cam)
    d = Vector((math.sin(math.radians(az)) * math.cos(math.radians(el)), -math.cos(math.radians(az)) * math.cos(math.radians(el)), math.sin(math.radians(el))))
    cam.location = center + d * 60
    cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    cd.clip_end = 200
    sd = bpy.data.lights.new("_sun", "SUN")
    sd.energy = 3.6
    sd.angle = math.radians(3)
    sd.color = (1.0, 0.95, 0.86)
    sun = bpy.data.objects.new("_sun", sd)
    sun.rotation_euler = (math.radians(42), math.radians(0), math.radians(-40))
    sc.collection.objects.link(sun)
    w = sc.world
    w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs[0].default_value = (0.58, 0.74, 0.98, 1)
    bg.inputs[1].default_value = 0.85
    sc.camera = cam
    sc.cycles.samples = 96
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.look = "None"
    sc.render.image_settings.file_format = "JPEG"
    sc.render.image_settings.quality = 88
    sc.render.filepath = out
    bpy.ops.render.render(write_still=True)
    for o in (fl, cam, sun):
        bpy.data.objects.remove(o, do_unlink=True)
    print("ảnh:", out)


def render_sheets(sc, built):
    preview_materials()
    by = {b["name"]: b for b in built}

    def lineup(names, gap=0.6, y=0.0):
        objs, x = [], 0.0
        for nm in names:
            b = by.get(nm)
            if not b:
                continue
            w = b["max"].x - b["min"].x
            o = bpy.data.objects.new(nm + "_L", b["obj"].data)
            o.location = (x - b["min"].x, y, 0)
            sc.collection.objects.link(o)
            objs.append(o)
            if nm == "fk_windmill" and "fk_windmill_rotor" in by:
                hub = b["anchors"]["windmill_hub"]
                r = bpy.data.objects.new("rotor_L", by["fk_windmill_rotor"]["obj"].data)
                r.location = (o.location.x + hub[0], hub[1], hub[2])
                sc.collection.objects.link(r)
                objs.append(r)
            x += w + gap
        return objs, x - gap

    def run_group(names, out, el=30, az=-28, gap=0.6, res=(1800, 900), pad=1.15):
        objs, total = lineup(names, gap)
        if not objs:
            return
        hmax = max(by[n]["max"].z for n in names if n in by)
        center = Vector((total / 2, 0, hmax * 0.4))
        extent = max(total, hmax * 2.0 * res[0] / res[1]) * pad
        shoot(sc, objs, out, center, extent, res=res, el=el, az=az)
        for o in objs:
            bpy.data.objects.remove(o, do_unlink=True)

    run_group(["fk_house", "fk_barn", "fk_windmill", "fk_gate"], os.path.join(OUT, "f0-sheet-buildings.jpg"), gap=1.2)
    run_group(["fk_stall_a", "fk_stall_b", "fk_lamp", "fk_scarecrow", "fk_shipbox", "fk_basket", "fk_bridge"], os.path.join(OUT, "f0-sheet-village.jpg"), gap=0.7)
    run_group(["fk_tree_sakura", "fk_tree_round", "fk_tree_cone", "fk_bamboo", "fk_bush", "fk_flowers", "fk_rock_a", "fk_rock_b"], os.path.join(OUT, "f0-sheet-nature.jpg"), gap=0.5)
    run_group(["fk_wall", "fk_wall", "fk_stairs", "fk_fence", "fk_fence", "fk_post", "fk_plot", "fk_plot_wet", "fk_rice", "fk_lily"], os.path.join(OUT, "f0-sheet-terrain.jpg"), gap=0.3, el=34)
    # tờ cây trồng: 3 hàng × 7 trạng thái, mỗi cây trên một ô luống (đã tưới ở giai đoạn 2–5)
    states = ["1", "2", "3", "4", "5", "wilt", "dead"]
    heads = ["1 · Hạt", "2 · Mầm", "3 · Cây non", "4 · Lớn", "5 · Chín", "Héo", "Chết"]
    objs = []
    for r, crop in enumerate(("radish", "cabbage", "tomato")):
        for c, s in enumerate(states):
            nm = f"cr_{crop}_{s}"
            if nm not in by:
                continue
            x, y = c * 1.25, -r * 1.35
            plot = by.get("fk_plot_wet" if s in ("2", "3", "4", "5") else "fk_plot")
            if plot:
                po = bpy.data.objects.new("p", plot["obj"].data)
                po.location = (x, y, 0)
                sc.collection.objects.link(po)
                objs.append(po)
            o = bpy.data.objects.new("c", by[nm]["obj"].data)
            o.location = (x, y, 0.12)
            sc.collection.objects.link(o)
            objs.append(o)
    if objs:
        for c, h in enumerate(heads):
            objs.append(label(sc, h, (c * 1.25, 0.75, 0.02), size=0.2, rot=(0, 0, 0)))
        for r, h in enumerate(("Củ cải", "Bắp cải", "Cà chua")):
            objs.append(label(sc, h, (-1.35, -r * 1.35 - 0.1, 0.02), size=0.22, rot=(0, 0, 0)))
        shoot(sc, objs, os.path.join(OUT, "f0-sheet-crops.jpg"), Vector((3.2, -1.1, 0.3)), 10.4, res=(1800, 1000), el=52, az=0, floor="#c9b48f")
        for o in objs:
            bpy.data.objects.remove(o, do_unlink=True)


if not opt("--lib"):
    run()
