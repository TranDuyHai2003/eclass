"""
Cổng Mây ở Quảng trường — lối lên Làng Bến Mây (node `hx_farm_gate` trong public/world/props/hub_farm_gate.glb
+ atlas vẽ tay public/world/props/hub_farm_gate.webp).

Hướng mỹ thuật: đồng quê anime nguyên bản (học nguyên tắc Ghibli × Rune Factory: Guardians of Azuma — mảng màu êm, gỗ ấm, ngói chàm,
tre, gió nhìn thấy được; KHÔNG torii, không copy kiến trúc / biểu tượng của hai tác phẩm đó). Bảng màu + hợp đồng asset theo
.claude/skills/farm-ghibli-look/SKILL.md; dùng lại khối cơ bản / mái ngói / đèn lồng của scripts/farm-kit.py.

Khối (gốc = tâm chân cổng trên mặt sân, r 34,6 m; mặt trước = Blender −Y → three +Z, hướng về tâm Quảng trường):
  • Cổng gỗ kiểu làng: hai cột gỗ mật ong trên trụ đá cuội có rêu, xà ngang + xà đầu gỗ sẫm, biển gỗ khắc "Làng Bến Mây",
    mái ngói chàm hai mái cong vút đầu đao, sống mái có cuộn mây hai đầu và vòng Bánh Xe Mùa nhỏ ở giữa, viền vữa dưới hiên;
    dây thừng rơm võng trước xà, chuông gió ống tre (node động `hfm_chime`), hai đèn lồng giấy treo ở góc hiên (`glow_*`).
  • Hai bên: rào tre thấp đan chéo; khóm tre có đốt (lá = thẻ alpha vẽ tay); anh đào trên mỏm đá, tán thành mảng lượn +
    thẻ chùm hoa; khóm hoa dại 2–3 màu.
  • Sau cổng: mỏm núi nổi gắn vào mép đảo (đỉnh cỏ dốc lên, vách đá, chóp đá treo), bậc đá lượn lên núi, cột mốc đá rêu,
    tùng nhỏ trên đỉnh, máng tre dẫn nước xuống bánh xe nước (node động `hfm_wheel`, quay quanh trục WHEEL_AXIS), suối nhỏ
    chảy ra mép trái rồi đổ thành dải thác (`hfm_water`, code cho sọc nước trôi theo COLOR_0.a = toạ độ dọc dòng);
    ba cụm mây thấp lơ lửng (`hfm_cloud`, code cho trôi / nhấp nhô nhẹ) — lối mòn biến vào mây.

Màu / texture:
  • texture nguồn vẽ tay (Codex, tileable 1024²) trong blender-src/farm-gate/tex (đã gitignore) → chiếu theo UV "tile"
    (theo mét, hướng vân theo từng khối) × màu bảng (sRGB → tuyến tính, chia cho màu chuẩn của texture) → NƯỚNG vào MỘT atlas
    theo UV "atlas" (UV riêng, không chồng) → TEXCOORD_0 + hub_farm_gate.webp (alpha = cắt lá / chùm hoa);
  • COLOR_0.rgb = AO nướng Cycles (một kênh, chân tối dần xuống đất), COLOR_0.a = trọng số gió (0 cứng → 1 ngọn tre / tán)
    — riêng `hfm_water`: a = toạ độ dọc dòng 0…1;
  • vật liệu: `fk_paint` (toon, map = atlas) + `glow_fk` (đèn lồng giấy).

Node:
  hx_farm_gate            gốc (empty)
    hfm_static            thân tĩnh (fk_paint + glow_fk)
    hfm_water             nước (fk_paint; code thay vật liệu nước chảy)
    hfm_cloud             mây thấp (fk_paint; code thay vật liệu mây vẽ)
    hfm_wheel → hfm_wheel_m   bánh xe nước (empty ở trục; lưới đã xoay sẵn theo trục WHEEL_AXIS)
    hfm_chime → hfm_chime_m   chuông gió (empty ở điểm treo)

Chạy (server 99): blender -b --factory-startup -P scripts/hub-farm-gate.py -- --out <thư mục> --tex <thư mục texture>
                  [--samples 64] [--render] [--atlas 2048]
Sau đó: node scripts/glb-meshopt.mjs <out>/hub_farm_gate.glb --lit
"""
import json
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

ARGV = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []


def opt(name, default=None):
    if name in ARGV:
        i = ARGV.index(name)
        return ARGV[i + 1] if i + 1 < len(ARGV) and not ARGV[i + 1].startswith("--") else True
    return default


HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.abspath(opt("--out", os.path.join(os.getcwd(), "public", "world", "props")))
TEXDIR = os.path.abspath(opt("--tex", os.path.join(os.getcwd(), "blender-src", "farm-gate", "tex")))
SAMPLES = int(opt("--samples", 64))
RENDER = bool(opt("--render", False))
ATLAS = int(opt("--atlas", 2048))
NO_TEX = bool(opt("--no-tex", False))

# ───────── dùng lại khối cơ bản của farm-kit.py (chạy mã nguồn trừ dòng run() cuối) ─────────
_FK = os.path.join(HERE, "farm-kit.py")
_src = open(_FK, encoding="utf-8").read()
_src = _src[: _src.rstrip().rfind("\nrun()")]
FK = {"__name__": "farm_kit", "__file__": _FK, "FK_ARGS": ["--out", OUT]}
exec(compile(_src, _FK, "exec"), FK)  # noqa: S102 — mã trong repo
P, KEYS, KI, LIN = FK["P"], FK["KEYS"], FK["KI"], FK["LIN"]
lin, clamp, xf, track = FK["lin"], FK["clamp"], FK["xf"], FK["track"]
p_box, p_cyl, p_sphere, p_ico, p_lathe, p_sweep, p_prism, p_puff = (FK[k] for k in ("p_box", "p_cyl", "p_sphere", "p_ico", "p_lathe", "p_sweep", "p_prism", "p_puff"))
circ, rect, gable_roof, lantern = FK["circ"], FK["rect"], FK["gable_roof"], FK["lantern"]

# màu thêm cho cổng (cùng bảng §1 của skill)
for k, v in {
    "cloudTop": "#ffffff", "cloudBelly": "#b9c3e3", "cloudRim": "#fff1c9",
    "water": "#8fd6c8", "waterD": "#3f8fa8", "foam": "#e8f4de",
    "grassTop": "#7fbf4f", "grassTopL": "#a9d86e", "olive": "#8fa34a",
    "gold": "#e8c46a", "white": "#ffffff", "pine": "#3f7a3f", "pineL": "#5e9e45",
}.items():
    if k not in P:
        P[k] = v
        KEYS.append(k)
        KI[k] = len(KEYS) - 1
        LIN[k] = lin(v)
GLOW = {"glow_paper"}

# texture nguồn: tên → (file, màu chuẩn hex, mét / ô, là thẻ alpha)
TEX = {
    "wood": ("wood_honey.png", "#c8955b", 1.1, False),
    "woodd": ("wood_dark.png", "#6b4a33", 1.1, False),
    "roof": ("roof_tile.png", "#4e6a9e", 1.3, False),
    "stone": ("stone_moss.png", "#a9a69e", 1.5, False),
    "plaster": ("plaster.png", "#f3ebdd", 1.2, False),
    "straw": ("straw_rope.png", "#e3c27b", 0.45, False),
    "paper": ("lantern_paper.png", "#fbf5e6", 0.5, False),
    "bamboo": ("bamboo_bark.png", "#9acb5c", 0.55, False),
    "grass": ("grass_ground.png", "#7fbf4f", 2.6, False),
    "blossom": ("blossom_mass.png", "#f59ebf", 1.5, False),
    "bleaf": ("bamboo_leaves.png", "#8fcf5e", 1.0, True),
    "bspray": ("blossom_spray.png", "#f59ebf", 1.0, True),
    "sign": ("sign_benmay.png", "#ffffff", 1.0, False),
}
TEX_NAMES = list(TEX.keys())
TI = {n: i for i, n in enumerate(TEX_NAMES)}
# màu bảng → texture mặc định (khối gọi qua farm-kit không truyền tex)
KEY_TEX = {
    "wood": "wood", "woodL": "wood", "woodM": "wood", "logEnd": "wood",
    "woodD": "woodd", "woodDark": "woodd", "trunk": "woodd", "trunkD": "woodd",
    "tile": "roof", "tileD": "roof", "tileL": "roof",
    "stone": "stone", "stoneL": "stone", "stoneD": "stone",
    "plaster": "plaster", "paper": "paper", "glow_paper": "paper",
    "rope": "straw", "straw": "straw", "strawD": "straw",
    "bamboo": "bamboo", "bambooD": "bamboo", "bambooC": "bamboo", "bambooCD": "bamboo",
    "grassTop": "grass", "pine": "grass", "pineL": "grass",
    "sakura": "blossom", "sakuraL": "blossom", "sakuraD": "blossom",
}

# ───────── số đo (Blender: x ngang, −y = về phía sân, z lên) ─────────
NAME = "hx_farm_gate"
PX = 1.8  # tâm cột
PLINTH_H = 0.95
PILLAR_TOP = 3.58
TIE_Z = 2.6  # tâm xà ngang (mép dưới 2,5 — khe cổng cao 2,5 m)
TOPB_Z = 3.42
SIGN = {"z": 3.03, "w": 1.95, "h": 0.48, "y": -0.02, "d": 0.07}
ROOF = {"L": 5.7, "half": 1.2, "ridge": 4.5, "eave": 3.72, "lift": 0.4}
WHEEL = {"c": Vector((-2.15, 3.7, 1.45)), "r": 0.75, "theta": math.radians(60)}
WHEEL_AXIS = Vector((math.cos(WHEEL["theta"]), math.sin(WHEEL["theta"]), 0.0))
CHIME = Vector((0.0, -0.15, 2.31))
SAKURA_C = Vector((3.95, 1.95, 4.35))
LANTERNS = [Vector((s * 2.3, -0.92, 3.22)) for s in (-1, 1)]
ANCH = {}


def top_z(x, y):
    """mặt cỏ của mỏm núi sau cổng: phẳng sát mép đảo, dốc lên phía sau, thấp dần hai bên"""
    z = 0.14 + 0.36 * clamp(y - 1.3, 0.0, 8.6 - 1.3)
    z -= 0.3 * max(0.0, abs(x) - 4.5) ** 2
    if y > 8.6:
        z -= 0.6 * (y - 8.6) ** 2
    return z


# ───────── bộ dựng lưới có texture ─────────
class GM(FK["M"]):
    """M của farm-kit + texture (tx / hướng vân / mật độ atlas), UV thẻ, trọng số gió theo độ cao trên gốc"""

    def __init__(self, name, seed=1):
        super().__init__(name, seed)
        L = self.bm
        self.Ltx = L.faces.layers.int.new("tx")
        self.Lal = L.faces.layers.float_vector.new("al")
        self.Lds = L.faces.layers.float.new("ds")
        self.Lcu = L.faces.layers.int.new("cu")
        self.Lwa = L.verts.layers.float.new("wa")
        self.Lcard = L.loops.layers.uv.new("card")
        self.along = (0, 0, 1)
        self.dens = 1.0

    def put(self, t, key, M=None, key2=None, sway=0.0, grad=None, nc=None, nk=0.0, light=0.0, closed=True, tex="auto", along=None,
            root=None, href=4.0, dens=None, uvs=None, wa=None):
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
                nv[self.Lg] = FK["sstep"](grad[0], grad[1], v.co.z) if len(grad) > 2 else clamp((v.co.z - grad[0]) / (grad[1] - grad[0]))
            if nc is not None:
                nv[self.Lnc] = Vector(nc)
                nv[self.Lnk] = nk
            if wa is not None:
                nv[self.Lwa] = wa(v)
            elif root is None:
                nv[self.Lwa] = sway
            else:
                nv[self.Lwa] = sway * clamp((v.co.z - root) / href) ** 1.2
            vm[v] = nv
        if tex == "auto":
            tex = KEY_TEX.get(key)
        al = Vector(along or self.along)
        for f in t.faces:
            try:
                nf = self.bm.faces.new([vm[v] for v in f.verts])
            except ValueError:
                continue
            nf[self.Lk] = KI[key]
            nf[self.Lk2] = KI[key2] if key2 else -1
            nf[self.Ls] = sway
            nf[self.Llt] = light
            nf[self.Ltx] = TI[tex] if tex else -1
            nf[self.Lal] = al
            nf[self.Lds] = self.dens if dens is None else dens
            nf.smooth = f.smooth
            if uvs is not None:
                nf[self.Lcu] = 1
                for lo, lsrc in zip(nf.loops, f.loops):
                    lo[self.Lcard].uv = uvs[lsrc.vert]
        t.free()

    def card(self, center, w, h, yaw, pitch, key, tex, roll=0.0, sway=0.0, root=None, href=4.0, nc=None, nk=0.0, key2=None):
        """thẻ alpha hai mặt (4 tam giác): mặt phẳng đứng XZ quay roll → pitch (ngả quanh X) → yaw; UV 0…1"""
        t = bmesh.new()
        q = [t.verts.new((-w / 2, 0, -h / 2)), t.verts.new((w / 2, 0, -h / 2)), t.verts.new((w / 2, 0, h / 2)), t.verts.new((-w / 2, 0, h / 2))]
        b = [t.verts.new(v.co + Vector((0, 0.004, 0))) for v in q]
        t.faces.new(q)
        t.faces.new(list(reversed(b)))
        uvs = {}
        for i, (u, v) in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))):
            uvs[q[i]] = (u, v)
            uvs[b[i]] = (u, v)
        Mx = Matrix.Translation(Vector(center)) @ Matrix.Rotation(yaw, 4, "Z") @ Matrix.Rotation(pitch, 4, "X") @ Matrix.Rotation(roll, 4, "Y")
        bmesh.ops.transform(t, matrix=Mx, verts=list(t.verts))
        self.put(t, key, key2=key2, grad=(Vector(center).z - h / 2, Vector(center).z + h / 2) if key2 else None, closed=False, tex=tex,
                 uvs=uvs, sway=sway, root=root, href=href, nc=nc, nk=nk)


def compute_tile_uvs(m, uvl):
    """UV "tile": chiếu hộp theo pháp tuyến trội, trục v của ảnh = hướng `al` chiếu lên mặt; đơn vị = mét / TEX[tx].scale"""
    for f in m.bm.faces:
        tx = f[m.Ltx]
        if f[m.Lcu]:
            for lo in f.loops:
                lo[uvl].uv = lo[m.Lcard].uv
            continue
        sc = TEX[TEX_NAMES[tx]][2] if tx >= 0 else 1.0
        n = f.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        N = Vector((0, 0, 0))
        N[ax] = 1.0
        V = Vector(f[m.Lal])
        V = V - N * V.dot(N)
        if V.length < 1e-3:
            V = Vector((0, 1, 0)) if ax == 2 else Vector((0, 0, 1))
            V = V - N * V.dot(N)
        V.normalize()
        U = V.cross(N)
        for lo in f.loops:
            p = lo.vert.co
            lo[uvl].uv = (p.dot(U) / sc, p.dot(V) / sc)


# ═════════════════════════ CỔNG ═════════════════════════
def build_gate(m):
    rnd = m.rnd
    for s in (-1, 1):
        x = s * PX
        # chân đá: đế vuông + trụ tròn đá cuội (lathe thắt nhẹ) + vài viên cuội nhô, rêu ở chân (texture)
        m.box((0.82, 0.82, 0.14), (x, 0, 0.07), "stoneD", bevel=0.04)
        prof = [(0.0, 0.13), (0.36, 0.13), (0.4, 0.32), (0.38, 0.62), (0.33, 0.86), (0.26, PLINTH_H), (0.0, PLINTH_H)]
        m.lathe(prof, (x, 0, 0), "stone", segs=9, key2="stoneL", grad=(0.1, PLINTH_H))
        # cột gỗ mật ong + đai gỗ sẫm ở chân / đầu
        m.cyl(0.168, PILLAR_TOP - PLINTH_H + 0.02, (x, 0, PLINTH_H - 0.02), "wood", r2=0.152, segs=10)
        m.cyl(0.2, 0.08, (x, 0, PLINTH_H - 0.03), "woodD", segs=10)
        m.cyl(0.18, 0.06, (x, 0, 2.05), "woodD", segs=10)
        # đầu cột: khối đấu đỡ xà đầu
        m.box((0.42, 0.36, 0.18), (x, 0, PILLAR_TOP - 0.06), "woodD", bevel=0.02, along=(1, 0, 0))
        # thanh chống chéo cột → xà ngang
        m.beam((x, 0, 2.02), (x - s * 0.5, 0, TIE_Z - 0.09), 0.085, "woodD")
    m.along = (1, 0, 0)
    # xà ngang (đầu xà vát) + xà đầu
    m.box((4.5, 0.18, 0.2), (0, 0, TIE_Z), "woodD", bevel=0.025)
    for s in (-1, 1):
        m.prism([(0, -0.1), (0.16, -0.1), (0.1, 0.1), (0, 0.1)], 0.18, "woodD", loc=(s * 2.25, 0, TIE_Z), rot=(0, 0, 0 if s > 0 else math.pi))
    m.box((5.0, 0.24, 0.26), (0, 0, TOPB_Z), "woodD", bevel=0.03)
    # biển gỗ: khung gỗ sẫm + mặt biển (thẻ UV → texture biển khắc chữ "Làng Bến Mây")
    S = SIGN
    m.box((S["w"] + 0.1, S["d"], S["h"] + 0.1), (0, S["y"], S["z"]), "woodD", bevel=0.02)
    for s in (-1, 1):
        m.box((0.07, 0.1, TOPB_Z - TIE_Z - 0.2), (s * (S["w"] / 2 + 0.12), 0, (TIE_Z + TOPB_Z) / 2), "woodD")
    t = bmesh.new()
    y0 = S["y"] - S["d"] / 2 - 0.004
    w, h = S["w"] - 0.06, S["h"] - 0.04
    vs = [t.verts.new((-w / 2, y0, S["z"] - h / 2)), t.verts.new((w / 2, y0, S["z"] - h / 2)), t.verts.new((w / 2, y0, S["z"] + h / 2)), t.verts.new((-w / 2, y0, S["z"] + h / 2))]
    t.faces.new(vs)
    uvs = {vs[0]: (0, 0), vs[1]: (1, 0), vs[2]: (1, 1), vs[3]: (0, 1)}
    m.put(t, "white", closed=False, tex="sign", uvs=uvs, dens=3.2)
    ANCH["sign"] = (0.0, y0, S["z"], w, h)
    m.along = (0, 0, 1)
    # giàn đỡ sống mái (thấy từ dưới hiên)
    for s in (-1, 1):
        m.box((0.1, 0.12, ROOF["ridge"] - TOPB_Z - 0.2), (s * 0.95, 0, (TOPB_Z + ROOF["ridge"]) / 2 - 0.05), "woodD")
    m.box((5.2, 0.14, 0.14), (0, 0, ROOF["ridge"] - 0.3), "woodD", along=(1, 0, 0))
    # mái ngói chàm cong (farm-kit), đầu đao cong vút ở 4 góc
    gable_roof(m, ROOF["L"], ROOF["half"], ROOF["ridge"], ROOF["eave"], 0.12, ribs=7, rib_r=0.06, sag=0.32, lift=ROOF["lift"], nx=8, nt=5)
    L2 = ROOF["L"] / 2
    ze = ROOF["eave"] + ROOF["lift"]
    for sx in (-1, 1):
        for sy in (-1, 1):
            p0 = Vector((sx * (L2 - 0.08), sy * ROOF["half"], ze - 0.04))
            pts = [p0, p0 + Vector((sx * 0.2, sy * 0.1, 0.06)), p0 + Vector((sx * 0.34, sy * 0.17, 0.24)), p0 + Vector((sx * 0.36, sy * 0.18, 0.42))]
            m.sweep(pts, rect(0.12, 0.1), "tileD", scale=[1.0, 0.85, 0.6, 0.3], smooth=False)
    # sống mái + cuộn mây hai đầu + vòng Bánh Xe Mùa giữa sống
    rz = ROOF["ridge"]
    m.box((ROOF["L"] + 0.1, 0.3, 0.16), (0, 0, rz + 0.06), "tileD", bevel=0.03, along=(1, 0, 0))
    m.rod((-L2 - 0.05, 0, rz + 0.17), (L2 + 0.05, 0, rz + 0.17), 0.09, "tileL", segs=7)
    for s in (-1, 1):
        pts = []
        for i in range(8):
            a = i / 7 * 1.6 * math.pi
            r = 0.3 * (1 - 0.62 * i / 7)
            pts.append((s * (L2 + 0.05 - r * math.sin(a) * 0.9), 0, rz + 0.17 + 0.3 - r * math.cos(a)))
        m.sweep(pts, circ(0.055, 6), "tileD", scale=[1.0, 1.0, 0.95, 0.9, 0.8, 0.7, 0.6, 0.5], up=(0, 1, 0))
    c = Vector((0, -0.02, rz + 0.52))
    m.cyl(0.24, 0.05, c, "gold", r2=0.24, segs=12, rot=(math.pi / 2, 0, 0), caps=True)
    m.cyl(0.17, 0.07, c + Vector((0, -0.01, 0)), "woodD", segs=12, rot=(math.pi / 2, 0, 0))
    for k in range(4):
        a = k * math.pi / 4
        d = Vector((math.cos(a), 0, math.sin(a))) * 0.2
        m.beam(c - d + Vector((0, -0.04, 0)), c + d + Vector((0, -0.04, 0)), 0.035, "gold")
    m.box((0.06, 0.06, 0.2), (0, 0, rz + 0.3), "woodD")
    ANCH["top"] = rz + 0.78
    # đèn lồng giấy treo ở góc hiên trước
    for p in LANTERNS:
        lantern(m, tuple(p), r=0.15, h=0.36, cord=0.0)
        m.rod((p.x, p.y, p.z + 0.18), (p.x, p.y, ROOF["eave"] + 0.08), 0.012, "woodDark", segs=4)
    # dây thừng rơm võng trước xà ngang + tua rơm
    pts = []
    for i in range(13):
        x = -1.62 + 3.24 * i / 12
        pts.append((x, -0.14, TIE_Z - 0.11 - 0.17 * (1 - (x / 1.62) ** 2)))
    m.sweep(pts, circ(0.045, 6), "straw", along=(1, 0, 0))
    for x in (-0.95, 0.95):
        z = TIE_Z - 0.11 - 0.17 * (1 - (x / 1.62) ** 2)
        m.cyl(0.05, 0.3, (x, -0.14, z - 0.02), "straw", r2=0.012, segs=5, rot=(math.pi, 0, 0), root=z, href=0.4, sway=0.5)
        m.cyl(0.06, 0.06, (x, -0.14, z - 0.06), "verm", segs=5)
    for x in (-1.6, 1.6):
        m.box((0.12, 0.24, 0.12), (x, -0.06, TIE_Z - 0.06), "straw")


def build_fences(m):
    """rào tre thấp đan chéo hai bên cổng, xoè nhẹ ra sau theo mép đảo"""
    for s in (-1, 1):
        xs = [s * 2.4, s * 3.6, s * 4.8]
        ys = [0.06 + 0.13 * (abs(x) - 2.4) for x in xs]
        for x, y in zip(xs, ys):
            m.cyl(0.048, 0.92, (x, y, 0.0), "bamboo", segs=5)
            m.cyl(0.056, 0.03, (x, y, 0.92), "bambooD", segs=5)
        for z in (0.34, 0.74):
            m.rod((xs[0], ys[0], z), (xs[2], ys[2], z), 0.03, "bamboo", segs=5, along=(1, 0, 0))
        for i in range(2):
            a, b = (xs[i], ys[i]), (xs[i + 1], ys[i + 1])
            m.rod((a[0], a[1] - 0.04, 0.12), (b[0], b[1] - 0.04, 0.84), 0.017, "bambooD", segs=4)
            m.rod((a[0], a[1] - 0.04, 0.84), (b[0], b[1] - 0.04, 0.12), 0.017, "bambooD", segs=4)
        for x, y in zip(xs, ys):
            m.box((0.12, 0.12, 0.06), (x, y - 0.01, 0.74), "rope")


# ═════════════════════════ CÂY / HOA ═════════════════════════
def build_bamboo(m, base=(-4.05, 1.95)):
    rnd = m.rnd
    bz = top_z(*base) - 0.05
    tip_c = (base[0], base[1], bz + 5.0)
    heights = [7.4, 6.3, 8.1, 5.6, 6.9]
    for i, H in enumerate(heights):
        a = i * 2.39 + 0.3
        r = 0.1 + 0.36 * math.sqrt((i + 0.5) / len(heights))
        bx, by = base[0] + r * math.cos(a), base[1] + r * math.sin(a)
        lean = 0.05 + 0.05 * rnd.random()
        dx, dy = math.cos(a) * 0.6 - 0.4, math.sin(a) * 0.6 + 0.25  # nghiêng ra ngoài + hơi về phía cổng

        def at(t, bx=bx, by=by, H=H, lean=lean, dx=dx, dy=dy):
            k = lean * H * t ** 1.7
            return Vector((bx + dx * k, by + dy * k, bz + t * H))

        ts = [0, 0.3, 0.6, 0.85, 1.0]
        m.sweep([at(t) for t in ts], circ(0.052, 6), "bambooCD", scale=[1.0, 0.92, 0.8, 0.6, 0.3], key2="bambooC", grad=(bz, bz + H * 0.8),
                sway=0.55, root=bz, href=H)
        nodes = int(H / 1.05)
        for k in range(1, nodes):
            t = k / nodes
            if t > 0.84:
                break
            p = at(t)
            rr = 0.052 * (1.0 - 0.3 * t)
            m.cyl(rr * 1.22, 0.04, (p.x, p.y, p.z - 0.02), "bambooD", r2=rr * 1.05, segs=6, caps=False, sway=0.55, root=bz, href=H)
        # chùm lá: thẻ alpha vẽ tay, rủ ra ngoài
        for k in range(3):
            t = 0.62 + 0.13 * k
            p = at(t)
            ya = a + rnd.uniform(-1.1, 1.1) + k * 2.1
            off = Vector((math.cos(ya), math.sin(ya), 0)) * 0.38
            m.card(p + off + Vector((0, 0, -0.1)), 0.95, 0.85, ya + math.pi / 2, rnd.uniform(-0.35, 0.25), "bambooLeaf", "bleaf", roll=rnd.uniform(-0.5, 0.5),
                   sway=1.0, root=bz, href=H, nc=tip_c, nk=0.4)
        top = at(1.0)
        m.card(top + Vector((0, 0, -0.25)), 0.8, 0.75, a, 0.2, "bambooLeaf", "bleaf", sway=1.0, root=bz, href=H, nc=tip_c, nk=0.4)
    ANCH["bamboo"] = [base[0], base[1], bz]


def build_sakura(m):
    """anh đào trên mỏm đá phải: thân cong ngả về cổng, tán = 4 mảng lượn (texture chùm hoa) + thẻ chùm hoa ở rìa cho thoáng"""
    rnd = m.rnd
    bx, by = 4.15, 2.15
    m.blob((1.25, 1.05, 0.75), (bx, by - 0.1, 0.2), "stone", key2="stoneL", grad=(0.0, 0.9), subd=1, jitter=0.12, flat=-0.6, dens=0.7)
    bz = 0.68
    pts = [(bx, by, bz - 0.1), (bx - 0.08, by - 0.05, bz + 1.0), (bx - 0.35, by - 0.2, bz + 2.0), (bx - 0.4, by - 0.22, bz + 2.9)]
    m.sweep(pts, circ(1.0, 7), "trunk", scale=[0.21, 0.16, 0.13, 0.1])
    C = SAKURA_C
    pieces = [((0.05, 0.05, -0.35), 1.25, 0.85), ((-0.75, -0.4, 0.45), 0.95, 0.7), ((0.75, 0.45, 0.25), 0.9, 0.7), ((0.1, 0.55, 0.95), 0.78, 0.6)]
    for off, R, H in pieces:
        p = C + Vector(off)
        m.sweep([Vector(pts[-1]), (Vector(pts[-1]) + p) / 2 + Vector((0, 0, 0.1)), p - Vector((0, 0, 0.15))], circ(1.0, 5), "trunk", scale=[0.08, 0.06, 0.035])
        m.puff(R, H, p, "sakuraD", key2="sakuraL", grad=(C.z - 1.1, C.z + 1.3), nc=tuple(C), nk=0.65, sway=0.6, root=bz, href=4.5,
               rot=(0, 0, rnd.random() * 6.28), lobes=5, teeth=8, jag=0.24)
    for k in range(9):
        a = k * 2.39
        el = -0.2 + 0.5 * ((k * 5) % 7) / 7
        d = Vector((math.cos(a) * math.cos(el), math.sin(a) * math.cos(el), math.sin(el)))
        p = C + Vector((d.x * 1.45, d.y * 1.2, d.z * 0.9 + 0.1))
        m.card(p, 0.75, 0.62, a + math.pi / 2, rnd.uniform(-0.4, 0.4), "sakura", "bspray", roll=rnd.uniform(-0.6, 0.6), sway=0.9, root=bz, href=4.5,
               nc=tuple(C), nk=0.55)
    ANCH["sakura"] = [C.x, C.y, C.z]


CRAG = Vector((-2.3, 10.6, 0.0))


def build_crag(m):
    """núi đá dựng sau lối mòn (Y 8–12): khối lăng trụ thon nhiều mặt, đỉnh lệch, gờ cỏ — hình bóng "lối lên núi" nhìn từ giữa
    sân, cao hơn mái cổng"""
    rnd = random.Random(21)
    prof = [(0.0, -3.0), (2.6, -3.0), (2.9, 0.0), (2.5, 2.9), (2.0, 5.2), (1.45, 7.4), (0.95, 9.1), (0.45, 10.3), (0.0, 10.8)]
    t = p_lathe(prof, segs=9, smooth=True)
    for v in t.verts:
        h = (v.co.z + 3.0) / 13.8
        v.co.x *= 1.0 + 0.18 * math.sin(3 * math.atan2(v.co.y, v.co.x) + 1.3) * (1 - h)
        v.co.y *= 0.85
        v.co.x += 0.6 * h * h
        v.co += Vector((rnd.uniform(-0.12, 0.12), rnd.uniform(-0.12, 0.12), 0))
    f0 = len(m.bm.faces)
    m.put(t, "stone", M=xf(tuple(CRAG), (0, 0, 0.4)), key2="stoneL", grad=(-1.0, 8.0), dens=0.45)
    m.bm.faces.ensure_lookup_table()
    m.bm.normal_update()
    for f in m.bm.faces[f0:]:
        if f.normal.z > 0.5:
            f[m.Lk], f[m.Lk2], f[m.Ltx] = KI["grassTop"], KI["olive"], TI["grass"]
    # gờ cỏ quanh lưng chừng núi (đỡ cây tùng) + vạt cỏ đỉnh
    ANCH["crag"] = [CRAG.x, CRAG.y, 10.8]


def build_pine(m, base=(0.9, 8.3)):
    """tùng nhỏ cuối lối mòn (nền đồi): tán nhiều tầng răng cưa lục sẫm, một khối lathe rẻ"""
    bz = top_z(*base) - 0.05
    m.cyl(0.13, 1.0, (base[0], base[1], bz), "trunkD", r2=0.08, segs=6)
    prof = [(0.0, 0.7), (1.0, 0.95), (0.58, 1.3), (0.85, 1.65), (0.42, 2.05), (0.62, 2.4), (0.24, 2.8), (0.36, 3.05), (0.0, 3.6)]
    m.lathe(prof, (base[0], base[1], bz), "pine", segs=8, key2="pineL", grad=(bz + 0.7, bz + 3.6), nc=(base[0], base[1], bz + 1.9), nk=0.55,
            sway=0.3, root=bz, href=3.6)


def build_flowers(m, c, n=6, keys=("nanohana", "whiteF", "pinkF"), z0=0.0):
    rnd = m.rnd
    m.puff(0.3, 0.3, (c[0], c[1], z0 + 0.04), "leafD", key2="leaf", grad=(z0, z0 + 0.34), sway=0.4, root=z0, href=0.4, lobes=3, teeth=5, jag=0.08, tex=None)
    for i in range(n):
        a = i * 2.4 + rnd.random()
        r = 0.1 + 0.22 * math.sqrt(rnd.random())
        x, y = c[0] + r * math.cos(a), c[1] + r * math.sin(a)
        h = z0 + 0.26 + rnd.random() * 0.16
        k = keys[i % len(keys)] if i % 3 else keys[0]
        m.ell((0.06, 0.06, 0.04), (x, y, h), k, segs=5, rings=3, sway=0.8, root=z0, href=0.45, tex=None)


# ═════════════════════════ MỎM NÚI + LỐI LÊN ═════════════════════════
def classify_outcrop(m, f0):
    """mặt ngửa (n.z > 0,55) = cỏ; còn lại = đá (sẫm dần xuống dưới)"""
    m.bm.faces.ensure_lookup_table()
    m.bm.normal_update()
    for f in m.bm.faces[f0:]:
        if f.normal.z > 0.55:
            f[m.Lk], f[m.Lk2], f[m.Ltx] = KI["grassTop"], KI["olive"], TI["grass"]
        else:
            f[m.Lk], f[m.Lk2], f[m.Ltx] = KI["stoneD"], KI["stone"], TI["stone"]
        f[m.Lds] = 0.55


def clamp_top(t):
    for v in t.verts:
        v.co.z = min(v.co.z, top_z(v.co.x, v.co.y))


def build_outcrop(m):
    rnd = random.Random(7)
    f0 = len(m.bm.faces)
    for c, r, subd in (((0.0, 4.8, -1.6), (5.2, 4.6, 4.4), 2), ((-4.2, 1.7, -0.9), (2.3, 2.1, 1.8), 1), ((4.2, 1.7, -0.9), (2.3, 2.1, 1.8), 1)):
        t = p_ico(subd, 0.07, rnd)
        bmesh.ops.transform(t, matrix=xf(c, (0, 0, rnd.random()), r), verts=list(t.verts))
        clamp_top(t)
        m.put(t, "stone", grad=(-1.0, 2.8))
    classify_outcrop(m, f0)
    # khối đá treo + chóp nhọn dưới mỏm (bóng dáng "đảo nổi" nhìn từ xa)
    m.blob((3.0, 2.6, 2.4), (0.6, 4.4, -5.6), "stoneD", key2="stone", grad=(-8.0, -3.5), subd=1, jitter=0.14, dens=0.4)
    m.cyl(1.3, 3.2, (0.8, 4.3, -6.6), "stoneD", r2=0.1, segs=6, rot=(math.pi + 0.12, -0.08, 0), dens=0.4)
    m.cyl(0.8, 2.0, (-2.4, 2.6, -2.8), "stoneD", r2=0.05, segs=5, rot=(math.pi, 0.2, 0), dens=0.4)


def build_path(m):
    rnd = m.rnd
    # bậc thềm sau cổng: phủ mép đảo trong khung cổng
    m.box((2.7, 0.75, 0.16), (0, 0.62, 0.08), "stoneL", bevel=0.03)
    pts = []
    for k in range(12):
        y = 1.15 + 0.5 * k
        x = 0.32 * math.sin(k * 0.3)
        zt = top_z(x, y) + 0.18
        w = 1.35 + 0.12 * rnd.random()
        m.box((w, 0.56, 0.34), (x, y, zt - 0.17), "stoneL" if k % 3 else "stone", rot=(0, 0, rnd.uniform(-0.05, 0.05)))
        pts.append((x, y, zt))
    ANCH["pathTop"] = list(pts[-1])
    # đá ven lối (rêu)
    for x, y, s in ((1.35, 2.0, 0.42), (-1.25, 3.3, 0.36), (1.25, 5.7, 0.4), (-1.15, 6.4, 0.34)):
        m.blob((s * 1.2, s, s * 0.75), (x, y, top_z(x, y)), "stone", key2="stoneL", grad=(top_z(x, y) - 0.2, top_z(x, y) + s), subd=1, jitter=0.18, flat=-0.4)
    # cột mốc đá rêu
    x, y = 1.55, 4.1
    z = top_z(x, y)
    m.box((0.34, 0.24, 0.82), (x, y, z + 0.34), "stoneL", rot=(0.03, 0.06, -0.25), bevel=0.05, along=(0, 0, 1))
    m.blob((0.22, 0.16, 0.08), (x - 0.02, y, z + 0.76), "moss", subd=0, jitter=0.1, tex=None)
    ANCH["marker"] = [x, y, z]


def build_waterwheel(m_static, m_wheel):
    """bánh xe nước nhỏ (quay quanh WHEEL_AXIS) + giá đỡ + máng tre dẫn nước từ hòn đá suối phía sau trái"""
    c, R = WHEEL["c"], WHEEL["r"]
    A = WHEEL_AXIS
    rot = Matrix.Rotation(WHEEL["theta"], 4, "Z")  # dựng quanh trục X cục bộ rồi xoay trục X → A
    w = m_wheel
    # vành (quét tròn trong mặt YZ)
    ring = [(0, R * math.cos(2 * math.pi * i / 12), R * math.sin(2 * math.pi * i / 12)) for i in range(13)]
    t = p_sweep(ring, rect(0.08, 0.3), None, False, False, up=(1, 0, 0))
    w.put(t, "woodM", M=rot, along=(0, 0, 1))
    w.put(p_cyl(0.11, 0.11, 0.4, 8), "woodD", M=rot @ Matrix.Translation((-0.2, 0, 0)) @ Matrix.Rotation(math.pi / 2, 4, "Y"))
    for k in range(6):
        a = 2 * math.pi * k / 6
        t = p_box(0.06, 0.06, R)
        bmesh.ops.translate(t, vec=Vector((0, 0, R / 2)), verts=t.verts)
        w.put(t, "woodD", M=rot @ Matrix.Rotation(a, 4, "X"))
    for k in range(7):
        a = 2 * math.pi * k / 7 + 0.2
        t = p_box(0.34, 0.04, 0.24)
        bmesh.ops.translate(t, vec=Vector((0, 0, R + 0.08)), verts=t.verts)
        w.put(t, "wood", M=rot @ Matrix.Rotation(a, 4, "X"))
    # giá đỡ trục hai bên + đá kê (tĩnh, toạ độ cổng)
    m = m_static
    for s in (-1, 1):
        p = c + A * (s * 0.32)
        g = top_z(p.x, p.y) - 0.1
        m.beam((p.x, p.y, g), (p.x, p.y, c.z + 0.08), 0.1, "woodD")
        m.blob((0.22, 0.2, 0.14), (p.x, p.y, g + 0.05), "stoneL", subd=0, jitter=0.12)
    m.rod(c - A * 0.42, c + A * 0.42, 0.04, "woodDark", segs=6)
    # máng tre: từ hòn đá suối (sau trái) tới trên đỉnh bánh
    D = Vector((-math.sin(WHEEL["theta"]), math.cos(WHEEL["theta"]), 0))  # hướng ngược dòng
    a = c + D * 0.36 + Vector((0, 0, R + 0.14))
    b = c + D * 2.6 + Vector((0, 0, R + 0.24))
    m.rod(a, b, 0.07, "bamboo", segs=6)
    for t_ in (0.45, 0.9):
        p = a.lerp(b, t_)
        g = top_z(p.x, p.y) - 0.05
        side = A * 0.28
        m.rod((p.x - side.x, p.y - side.y, g), (p.x + side.x * 0.2, p.y + side.y * 0.2, p.z - 0.05), 0.026, "bambooD", segs=4)
        m.rod((p.x + side.x, p.y + side.y, g), (p.x - side.x * 0.2, p.y - side.y * 0.2, p.z - 0.05), 0.026, "bambooD", segs=4)
    src = c + D * 2.9
    m.blob((0.55, 0.5, 0.5), (src.x, src.y, top_z(src.x, src.y) + 0.2), "stone", key2="stoneL", grad=(0.8, 2.6), subd=1, jitter=0.15)
    ANCH["flume"] = [list(a), list(b)]
    return a, b


def ribbon(m, path, width, key, key2, s0, s1, along_up=(0, 0, 1)):
    """dải nước phẳng theo đường path; COLOR_0.a = toạ độ dọc dòng (s0 → s1)"""
    path = [Vector(p) for p in path]
    L = [0.0]
    for p, q in zip(path, path[1:]):
        L.append(L[-1] + (q - p).length)
    t = bmesh.new()
    sl = t.verts.layers.float.new("g")
    rows = []
    for i, p in enumerate(path):
        tan = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        side = tan.cross(Vector(along_up))
        if side.length < 1e-3:
            side = tan.cross(Vector((1, 0, 0)))
        side.normalize()
        s = s0 + (s1 - s0) * L[i] / L[-1]
        r = [t.verts.new(p - side * width / 2), t.verts.new(p + side * width / 2)]
        for v in r:
            v[sl] = s
        rows.append(r)
    for a, b in zip(rows, rows[1:]):
        t.faces.new([a[0], a[1], b[1], b[0]])
    t.normal_update()
    if sum(f.normal.z for f in t.faces) < 0:
        bmesh.ops.reverse_faces(t, faces=list(t.faces))
    m.put(t, key, key2=key2, closed=False, tex=None, wa=lambda v, sl=sl: v[sl])


def build_water(m, flume):
    a, b = flume
    c, R = WHEEL["c"], WHEEL["r"]
    # máng: từ đá suối tới đầu máng, rơi xuống cánh bánh
    ribbon(m, [b + Vector((0, 0, 0.06)), a + Vector((0, 0, 0.06)), a + Vector((0, 0, -0.2)), a + Vector((0, 0, -0.55))], 0.1, "water", "foam", 0.0, 0.35)
    # suối: chân bánh → ra mép trái → đổ dải thác xuống vách mỏm
    pts = []
    for i in range(7):
        t = i / 6
        x = c.x - 0.1 + (-5.55 - c.x) * t
        y = c.y - 0.2 + (2.1 - c.y) * t + 0.3 * math.sin(t * 3.1)
        pts.append((x, y, max(top_z(x, y), -0.6) + 0.035))
    ribbon(m, pts, 0.42, "water", "waterD", 0.35, 0.7)
    e = Vector(pts[-1])
    fall = [e, e + Vector((-0.25, 0, -0.15)), e + Vector((-0.45, 0, -1.2)), e + Vector((-0.6, 0, -2.8)), e + Vector((-0.7, 0, -4.4))]
    ribbon(m, fall, 0.36, "foam", "water", 0.7, 1.0, along_up=(0, 1, 0))
    ANCH["fallTop"] = list(e)


def build_clouds(m):
    rnd = random.Random(11)
    for c, blobs in (
        ((-4.9, 2.3, -1.5), (((0, 0, 0), (1.5, 1.1, 0.62)), ((1.1, 0.35, 0.22), (1.0, 0.8, 0.52)), ((-1.05, -0.2, 0.1), (0.95, 0.75, 0.48)))),
        ((0.9, 9.0, 2.55), (((0, 0, 0), (2.1, 1.4, 0.78)), ((1.5, 0.4, 0.32), (1.25, 1.0, 0.66)), ((-1.6, 0.25, 0.2), (1.25, 0.9, 0.58)))),
        ((5.8, 3.5, -0.55), (((0, 0, 0), (1.3, 1.0, 0.52)),)),
    ):
        C = Vector(c)
        for off, r in blobs:
            p = C + Vector(off)
            m.blob(r, tuple(p), "cloudBelly", key2="cloudTop", grad=(p.z - r[2] * 0.4, p.z + r[2] * 0.7), subd=1, jitter=0.08, flat=-0.3,
                   nc=tuple(C + Vector((0, 0, -0.3))), nk=0.5, tex=None)
    del rnd


def build_chime(m):
    """chuông gió ống tre (toạ độ quanh điểm treo; trục treo = −Z)"""
    m.rod((0, 0, 0), (0, 0, -0.12), 0.008, "woodDark", segs=3)
    m.cyl(0.085, 0.035, (0, 0, -0.15), "woodD", segs=8)
    for i in range(5):
        a = i * 2 * math.pi / 5
        L = 0.16 + 0.025 * i
        x, y = math.cos(a) * 0.055, math.sin(a) * 0.055
        m.rod((x, y, -0.15), (x, y, -0.19), 0.004, "woodDark", segs=3)
        m.cyl(0.016, L, (x, y, -0.19 - L), "bambooC", segs=4, caps=False)
    m.rod((0, 0, -0.15), (0, 0, -0.42), 0.004, "woodDark", segs=3)
    m.cyl(0.03, 0.02, (0, 0, -0.33), "woodD", segs=6)
    # thẻ hứng gió hình mây nhỏ
    cl = [(-0.07, 0.0), (0.07, 0.0), (0.075, 0.05), (0.04, 0.09), (0.0, 0.075), (-0.04, 0.095), (-0.08, 0.05)]
    m.prism(cl, 0.012, "paper", loc=(0, 0, -0.52), tex="paper")


# ═════════════════════════ NƯỚNG + XUẤT ═════════════════════════
def gpu(sc):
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


def to_object(m, name, coll, parent=None, loc=(0, 0, 0)):
    uvl = m.bm.loops.layers.uv.new("tile")
    m.bm.normal_update()
    compute_tile_uvs(m, uvl)
    me = bpy.data.meshes.new(name + "_mesh")
    m.bm.to_mesh(me)
    m.bm.free()
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    if parent:
        ob.parent = parent
    ob.location = loc
    return ob


def canopy_normals(me):
    A = me.attributes
    nk = [d.value for d in A["nk"].data]
    if not any(x > 0 for x in nk):
        return
    nc = [Vector(d.vector) for d in A["nc"].data]
    cn = [Vector(c.vector) for c in me.corner_normals]
    out = []
    for p in me.polygons:
        for li in p.loop_indices:
            vi = me.loops[li].vertex_index
            n = cn[li]
            if nk[vi] > 0:
                d = me.vertices[vi].co - nc[vi]
                if d.length > 1e-5:
                    n = n.lerp(d.normalized(), nk[vi]).normalized()
            out.append(n)
    for p in me.polygons:
        if nk[me.loops[p.loop_indices[0]].vertex_index] > 0:
            p.use_smooth = True
    me.normals_split_custom_set(out)


def load_tex():
    imgs = {}
    for n, (fn, _ref, _s, _a) in TEX.items():
        path = os.path.join(TEXDIR, fn)
        if NO_TEX or not os.path.exists(path):
            if n == "sign" and not NO_TEX and os.path.exists(os.path.join(TEXDIR, "sign_blank.png")):
                path = os.path.join(TEXDIR, "sign_blank.png")
            else:
                print("thiếu texture:", fn)
                continue
        im = bpy.data.images.load(path, check_existing=True)
        im.colorspace_settings.name = "sRGB"
        imgs[n] = im
    return imgs


def bake_materials(imgs, atlas, mode):
    """vật liệu nướng theo tx: mode "rgb" = tint × texture (emission), "a" = alpha texture (emission xám)"""
    mats = {}
    for n in [None] + TEX_NAMES:
        mt = bpy.data.materials.new(f"bk_{mode}_{n}")
        mt.use_nodes = True
        nt = mt.node_tree
        for nd in list(nt.nodes):
            nt.nodes.remove(nd)
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        em = nt.nodes.new("ShaderNodeEmission")
        nt.links.new(em.outputs[0], out.inputs["Surface"])
        tint = nt.nodes.new("ShaderNodeAttribute")
        tint.attribute_name = "tint"
        im = imgs.get(n) if n else None
        if im is not None:
            uv = nt.nodes.new("ShaderNodeUVMap")
            uv.uv_map = "tile"
            tx = nt.nodes.new("ShaderNodeTexImage")
            tx.image = im
            tx.interpolation = "Cubic"
            tx.extension = "CLIP" if TEX[n][3] or n == "sign" else "REPEAT"
            nt.links.new(uv.outputs[0], tx.inputs[0])
            if mode == "rgb":
                mul = nt.nodes.new("ShaderNodeMix")
                mul.data_type = "RGBA"
                mul.blend_type = "MULTIPLY"
                mul.inputs[0].default_value = 1.0
                nt.links.new(tx.outputs["Color"], mul.inputs[6])
                nt.links.new(tint.outputs["Color"], mul.inputs[7])
                nt.links.new(mul.outputs[2], em.inputs["Color"])
            else:
                nt.links.new(tx.outputs["Alpha"], em.inputs["Color"])
        else:
            if mode == "rgb" and n:
                # texture thiếu: tint × màu chuẩn = màu bảng phẳng
                mul = nt.nodes.new("ShaderNodeMix")
                mul.data_type = "RGBA"
                mul.blend_type = "MULTIPLY"
                mul.inputs[0].default_value = 1.0
                mul.inputs[6].default_value = (*lin(TEX[n][1]), 1)
                nt.links.new(tint.outputs["Color"], mul.inputs[7])
                nt.links.new(mul.outputs[2], em.inputs["Color"])
            elif mode == "rgb":
                nt.links.new(tint.outputs["Color"], em.inputs["Color"])
            else:
                em.inputs["Color"].default_value = (1, 1, 1, 1)
        tgt = nt.nodes.new("ShaderNodeTexImage")
        tgt.image = atlas
        nt.nodes.active = tgt
        tgt.select = True
        mats[n] = mt
    return mats


def finalize(objs, imgs):
    """AO → COLOR_0; tint (màu bảng ÷ màu chuẩn texture) → nướng atlas RGB + alpha; vật liệu cuối fk_paint / glow_fk"""
    sc = bpy.context.scene
    glow_i = {KI[k] for k in GLOW}
    paint = bpy.data.materials.new("fk_paint")
    glowm = bpy.data.materials.new("glow_fk")
    # ── AO (cả cụm cùng lúc + mặt sân) → thuộc tính tạm
    gm = bpy.data.meshes.new("_gnd")
    bmg = bmesh.new()
    for v in ((-16, -16, 0), (16, -16, 0), (16, 0.55, 0), (-16, 0.55, 0)):
        bmg.verts.new(v)
    bmg.faces.new(bmg.verts)
    bmg.to_mesh(gm)
    bmg.free()
    gob = bpy.data.objects.new("_gnd", gm)
    sc.collection.objects.link(gob)
    sc.world = sc.world or bpy.data.worlds.new("World")
    sc.world.light_settings.distance = 1.4
    sc.cycles.samples = SAMPLES
    for o in sc.objects:
        o.select_set(False)
    for o in objs.values():
        me = o.data
        me.materials.append(paint)
        ca = me.color_attributes.new("Col", "FLOAT_COLOR", "CORNER")
        me.color_attributes.active_color = ca
        o.select_set(True)
    bpy.context.view_layer.objects.active = next(iter(objs.values()))
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    bpy.data.objects.remove(gob, do_unlink=True)
    # ── màu đỉnh cuối + tint
    for name, o in objs.items():
        me = o.data
        A = me.attributes
        kk = [d.value for d in A["k"].data]
        k2 = [d.value for d in A["k2"].data]
        lt = [d.value for d in A["lt"].data]
        tx = [d.value for d in A["tx"].data]
        gv = [d.value for d in A["g"].data]
        wa = [d.value for d in A["wa"].data]
        canopy_normals(me)
        ca = me.color_attributes["Col"]
        ao = [d.color[0] for d in ca.data]
        tint = me.color_attributes.new("tint", "FLOAT_COLOR", "CORNER")
        lo = 0.5 if name != "hfm_cloud" else 0.82
        for p in me.polygons:
            k = kk[p.index]
            base = LIN[KEYS[k]]
            ref = lin(TEX[TEX_NAMES[tx[p.index]]][1]) if tx[p.index] >= 0 else (1, 1, 1)
            glow = k in glow_i
            for li in p.loop_indices:
                vi = me.loops[li].vertex_index
                c = base
                if k2[p.index] >= 0:
                    c2 = LIN[KEYS[k2[p.index]]]
                    g = gv[vi]
                    c = [c[i] + (c2[i] - c[i]) * g for i in range(3)]
                tint.data[li].color = (*[min(2.0, c[i] / max(ref[i], 1e-3)) for i in range(3)], 1.0)
                if glow:
                    ca.data[li].color = (1.0, 1.0, 1.0, 0.0)
                    continue
                a = (lo + (1 - lo) * min(1.0, ao[li] * 1.08)) * (1.0 + lt[p.index])
                ca.data[li].color = (a, a, a, wa[vi] if name != "hfm_water" else wa[vi])
            p.material_index = 0
        me.color_attributes.active_color = ca
    # ── UV atlas: chiếu thông minh từng vật, nhân mật độ theo khối (cổng nét hơn vách đá), xếp chung
    for o in sc.objects:
        o.select_set(False)
    for o in objs.values():
        me = o.data
        at = me.uv_layers.new(name="atlas")
        me.uv_layers.active = at
        o.select_set(True)
    bpy.context.view_layer.objects.active = next(iter(objs.values()))
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    for o in objs.values():
        me = o.data
        ds = [d.value for d in me.attributes["ds"].data]
        cu = [d.value for d in me.attributes["cu"].data]
        at = me.uv_layers["atlas"]
        tile = me.uv_layers["tile"]
        for p in me.polygons:
            if cu[p.index]:
                # thẻ: UV atlas = khung chữ nhật đúng tỉ lệ thật (mét × mật độ) — ảnh thẻ / biển không bị chiếu cắt mảnh
                pos = {}
                for li in p.loop_indices:
                    u, v = tile.data[li].uv
                    pos[(round(u), round(v))] = me.vertices[me.loops[li].vertex_index].co
                su = (pos[(1, 0)] - pos[(0, 0)]).length if (1, 0) in pos and (0, 0) in pos else 0.5
                sv = (pos[(0, 1)] - pos[(0, 0)]).length if (0, 1) in pos and (0, 0) in pos else 0.5
                for li in p.loop_indices:
                    u, v = tile.data[li].uv
                    at.data[li].uv = (u * su * ds[p.index], v * sv * ds[p.index])
                continue
            s = ds[p.index]
            for li in p.loop_indices:
                at.data[li].uv = at.data[li].uv * s
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, margin=0.004)
    bpy.ops.object.mode_set(mode="OBJECT")
    # ── nướng atlas (RGB rồi alpha)
    atlas = bpy.data.images.new("hub_farm_gate_atlas", ATLAS, ATLAS, alpha=True)
    atlas_a = bpy.data.images.new("hub_farm_gate_alpha", ATLAS, ATLAS, alpha=False)
    atlas_a.colorspace_settings.name = "Non-Color"
    sc.render.bake.margin = 8
    sc.render.bake.target = "IMAGE_TEXTURES"
    sc.cycles.samples = 4
    for mode, img in (("rgb", atlas), ("a", atlas_a)):
        mats = bake_materials(imgs, img, mode)
        for o in objs.values():
            me = o.data
            txs = [d.value for d in me.attributes["tx"].data]
            me.materials.clear()
            order = [None] + TEX_NAMES
            for n in order:
                me.materials.append(mats[n])
            for p in me.polygons:
                p.material_index = txs[p.index] + 1
        for o in sc.objects:
            o.select_set(False)
        for o in objs.values():
            o.select_set(True)
        bpy.context.view_layer.objects.active = next(iter(objs.values()))
        bpy.ops.object.bake(type="EMIT", target="IMAGE_TEXTURES", margin=8)
    # alpha: kênh R của ảnh alpha → A của atlas
    import numpy as np  # noqa: PLC0415

    rgba = np.array(atlas.pixels[:], dtype=np.float32).reshape(-1, 4)
    aa = np.array(atlas_a.pixels[:], dtype=np.float32).reshape(-1, 4)
    # viền thẻ Codex có lốm đốm bán trong suốt (tách nền) → cắt cứng quanh 0,5 (game dùng alphaTest 0,5)
    rgba[:, 3] = np.clip((aa[:, 0] - 0.42) / 0.16, 0, 1)
    atlas.pixels.foreach_set(rgba.ravel())
    atlas.update()
    # ── vật liệu cuối
    for o in objs.values():
        me = o.data
        kk = [d.value for d in me.attributes["k"].data]
        me.materials.clear()
        me.materials.append(paint)
        me.materials.append(glowm)
        for p in me.polygons:
            p.material_index = 1 if kk[p.index] in glow_i else 0
        for nm in ("k", "k2", "sw", "lt", "g", "nk", "nc", "tx", "al", "ds", "cu", "wa"):
            if nm in me.attributes:
                me.attributes.remove(me.attributes[nm])
        me.color_attributes.remove(me.color_attributes["tint"])
        me.uv_layers.remove(me.uv_layers["tile"])
        for nm in [u.name for u in me.uv_layers if u.name != "atlas"]:
            me.uv_layers.remove(me.uv_layers[nm])
        me.color_attributes.active_color = me.color_attributes["Col"]
        me.color_attributes.render_color_index = 0
    return atlas, paint, glowm


def save_atlas(atlas):
    os.makedirs(OUT, exist_ok=True)
    png = os.path.join(OUT, "hub_farm_gate_atlas.png")
    atlas.filepath_raw = png
    atlas.file_format = "PNG"
    atlas.save()
    sc = bpy.context.scene
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.look = "None"
    st = sc.render.image_settings
    st.file_format = "WEBP"
    st.color_mode = "RGBA"
    st.quality = 88
    webp = os.path.join(OUT, "hub_farm_gate.webp")
    atlas.save_render(webp, scene=sc)
    return png, webp


def preview_materials(paint, glowm, atlas):
    for mt, emit in ((paint, 0.0), (glowm, 3.5)):
        mt.use_nodes = True
        nt = mt.node_tree
        bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        tx = nt.nodes.new("ShaderNodeTexImage")
        tx.image = atlas
        uv = nt.nodes.new("ShaderNodeUVMap")
        uv.uv_map = "atlas"
        nt.links.new(uv.outputs[0], tx.inputs[0])
        vc = nt.nodes.new("ShaderNodeVertexColor")
        vc.layer_name = "Col"
        mul = nt.nodes.new("ShaderNodeMix")
        mul.data_type = "RGBA"
        mul.blend_type = "MULTIPLY"
        mul.inputs[0].default_value = 1.0
        nt.links.new(tx.outputs["Color"], mul.inputs[6])
        nt.links.new(vc.outputs["Color"], mul.inputs[7])
        nt.links.new(mul.outputs[2], bsdf.inputs["Base Color"])
        nt.links.new(tx.outputs["Alpha"], bsdf.inputs["Alpha"])
        bsdf.inputs["Roughness"].default_value = 0.8
        if emit:
            nt.links.new(tx.outputs["Color"], bsdf.inputs["Emission Color"])
            bsdf.inputs["Emission Strength"].default_value = emit


def render_views(objs):
    sc = bpy.context.scene
    # sân đá trước cổng + trời
    fm = bpy.data.meshes.new("_floor")
    bmg = bmesh.new()
    for v in ((-40, -60, 0), (40, -60, 0), (40, 0.6, 0), (-40, 0.6, 0)):
        bmg.verts.new(v)
    bmg.faces.new(bmg.verts)
    bmg.to_mesh(fm)
    bmg.free()
    fl = bpy.data.objects.new("_floor", fm)
    mt = bpy.data.materials.new("_floor")
    mt.use_nodes = True
    next(n for n in mt.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value = (*lin("#d8ccb6"), 1)
    fm.materials.append(mt)
    sc.collection.objects.link(fl)
    cd = bpy.data.cameras.new("_cam")
    cd.lens = 24
    cd.clip_end = 400
    cam = bpy.data.objects.new("_cam", cd)
    sc.collection.objects.link(cam)
    sc.camera = cam
    sd = bpy.data.lights.new("_sun", "SUN")
    sun = bpy.data.objects.new("_sun", sd)
    sc.collection.objects.link(sun)
    w = sc.world
    w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
    sc.render.resolution_x, sc.render.resolution_y = 1280, 720
    sc.cycles.samples = 64
    sc.cycles.use_denoising = True
    sc.view_settings.view_transform = "Standard"
    sc.render.image_settings.file_format = "JPEG"
    sc.render.image_settings.quality = 90
    sc.render.film_transparent = False
    views = {
        "eye": ((0.9, -11.5, 1.65), (0.0, 2.0, 2.9), "day"),
        "far": ((-4.0, -25.0, 2.4), (0.0, 2.5, 3.2), "day"),
        "q34": ((-8.0, -7.5, 3.0), (-1.2, 2.6, 2.0), "day"),
        "golden": ((1.5, -10.5, 1.65), (0.0, 2.0, 3.0), "gold"),
    }
    only = [v for v in str(opt("--views", "")).split(",") if v] if opt("--views") else None
    for nm, (pos, look, light) in views.items():
        if only and nm not in only:
            continue
        cam.location = pos
        d = Vector(look) - Vector(pos)
        cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        if light == "day":
            sd.energy, sd.color, sd.angle = 3.4, (1.0, 0.95, 0.86), math.radians(3)
            sun.rotation_euler = (math.radians(48), 0, math.radians(-35))
            bg.inputs[0].default_value = (*lin("#9cc8ea"), 1)
            bg.inputs[1].default_value = 0.9
        else:
            sd.energy, sd.color, sd.angle = 2.8, (1.0, 0.72, 0.45), math.radians(4)
            sun.rotation_euler = (math.radians(76), 0, math.radians(-58))
            bg.inputs[0].default_value = (*lin("#f2c79a"), 1)
            bg.inputs[1].default_value = 0.6
        sc.render.filepath = os.path.join(OUT, f"gate-cycles-{nm}.jpg")
        bpy.ops.render.render(write_still=True)
        print("ảnh:", sc.render.filepath)


def to_three(v):
    return [round(v[0], 4), round(v[2], 4), round(-v[1], 4)]


TRI_LOG = {}


def logged(name, fn, m, *a, **k):
    def tri(mm):
        return sum(len(f.verts) - 2 for f in mm.bm.faces)

    t0 = tri(m)
    r = fn(m, *a, **k)
    TRI_LOG[name] = TRI_LOG.get(name, 0) + tri(m) - t0
    return r


def run():
    sc = bpy.context.scene
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    gpu(sc)
    st = GM("hfm_static", seed=3)
    wh = GM("hfm_wheel", seed=4)
    ch = GM("hfm_chime", seed=5)
    wa = GM("hfm_water", seed=6)
    cl = GM("hfm_cloud", seed=7)
    logged("gate", build_gate, st)
    logged("fences", build_fences, st)
    logged("outcrop", build_outcrop, st)
    logged("crag", build_crag, st)
    logged("path", build_path, st)
    logged("bamboo", build_bamboo, st)
    logged("sakura", build_sakura, st)
    logged("pine", build_pine, st)
    logged("flowers", build_flowers, st, (-2.45, -0.5), n=4)
    logged("flowers", build_flowers, st, (2.5, -0.45), n=4, keys=("whiteF", "blueF", "nanohana"))
    logged("flowers", build_flowers, st, (-1.15, 2.3), n=3, keys=("pinkF", "whiteF"), z0=top_z(-1.15, 2.3) - 0.03)
    flume = logged("wheelStatic", build_waterwheel, st, wh)
    print("TRI_LOG", json.dumps(TRI_LOG))
    # bánh xe dựng quanh gốc → dời về trục
    build_water(wa, flume)
    build_clouds(cl)
    build_chime(ch)

    coll = sc.collection
    root = bpy.data.objects.new(NAME, None)
    coll.objects.link(root)
    objs = {"hfm_static": to_object(st, "hfm_static", coll, root), "hfm_water": to_object(wa, "hfm_water", coll, root), "hfm_cloud": to_object(cl, "hfm_cloud", coll, root)}
    e_wh = bpy.data.objects.new("hfm_wheel", None)
    coll.objects.link(e_wh)
    e_wh.parent = root
    e_wh.location = WHEEL["c"]
    objs["hfm_wheel_m"] = to_object(wh, "hfm_wheel_m", coll, e_wh)
    e_ch = bpy.data.objects.new("hfm_chime", None)
    coll.objects.link(e_ch)
    e_ch.parent = root
    e_ch.location = CHIME
    objs["hfm_chime_m"] = to_object(ch, "hfm_chime_m", coll, e_ch)
    bpy.context.view_layer.update()
    imgs = load_tex()
    atlas, paint, glowm = finalize(objs, imgs)
    png, webp = save_atlas(atlas)
    tris = {k: sum(len(p.vertices) - 2 for p in o.data.polygons) for k, o in objs.items()}
    total = sum(tris.values())
    print("TRIS", json.dumps(tris), "TOTAL", total)
    path = os.path.join(OUT, "hub_farm_gate.glb")
    for o in sc.objects:
        o.select_set(False)
    for o in [root, e_wh, e_ch] + list(objs.values()):
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_apply=True, export_vertex_color="ACTIVE",
                              export_all_vertex_colors=False, export_materials="EXPORT", export_image_format="NONE", export_yup=True)
    meta = {
        "tris": tris,
        "total": total,
        "wheel": {"pivot": to_three(WHEEL["c"]), "axis": to_three(WHEEL_AXIS), "r": WHEEL["r"]},
        "chime": to_three(CHIME),
        "lanterns": [to_three(p) for p in LANTERNS],
        "sakura": to_three(ANCH["sakura"]),
        "top": ANCH["top"],
        "pathTop": to_three(ANCH["pathTop"]),
        "fallTop": to_three(ANCH["fallTop"]),
        "pillars": [[-PX, 0], [PX, 0]],
        "textures": {n: os.path.exists(os.path.join(TEXDIR, TEX[n][0])) for n in TEX},
    }
    with open(os.path.join(OUT, "hub_farm_gate.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    print("WROTE", path, os.path.getsize(path), webp, os.path.getsize(webp))
    if RENDER:
        preview_materials(paint, glowm, atlas)
        render_views(objs)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "hub_farm_gate.blend"))


run()
