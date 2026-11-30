"""
Cổng Nhà máy · Bến Bình Lưu ở Quảng trường (node `hx_factory_gate` trong public/world/props/hub_factory_gate.glb) — giàn cẩu
cảng kiểu anime: hai tháp giàn thép lưới sơn ngọc trên bệ bê tông viền sọc cảnh báo, dầm giàn Warren vàng có băng tải nhỏ
trên đỉnh (kiện hàng chạy do code vẽ), xe con + móc cẩu, huy hiệu bánh răng + mũi tên dòng chảy giữa dầm, đèn hiệu hổ phách
trên hai tháp, ống dẫn dọc tháp trái, thùng gỗ / thùng phuy / công-te-nơ nhỏ dưới chân. Dựng hoàn toàn bằng bmesh.

Chạy:
  • trong Blender đang mở (MCP): exec(open("<đường dẫn>/hub-factory-gate.py").read(), {"HFG_ARGS": ["--out", "<thư mục>"]})
  • hoặc: blender -b --factory-startup -P scripts/hub-factory-gate.py -- --out public/world/props [--render]
Kết quả: <out>/hub_factory_gate.glb (+ hub_factory_gate.png khi --render). Sau đó: node scripts/glb-meshopt.mjs <glb> --lit.

Quy ước (giống hx_coast_gate / hx_torus_gate trong props/hub_gates.glb):
  - gốc ở tâm chân cổng trên mặt đất; mặt trước = Blender −Y (→ three +Z, hướng về tâm Quảng trường);
  - khung chừa ô cửa rộng 3,6 m × cao 3,95 m cho "cửa sổ" shader của FactoryDoor.tsx (mặt phẳng 3,34 × 3,7, tâm cao 2,0);
  - mặt trên băng tải ở cao BELT_TOP (FactoryDoor.tsx đặt kiện hàng theo số này);
  - màu phẳng theo vật liệu (toonize trong game → MeshToonMaterial), bóng / AO nướng vào màu đỉnh COLOR_0;
    vật liệu "glow_*" → MeshBasicMaterial phát sáng (màu đỉnh trắng).
"""
import bpy
import bmesh
import math
import os
import sys
from mathutils import Matrix, Vector

ARGV = globals().get("HFG_ARGS") or (sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])


def opt(name, default=None):
    if name in ARGV:
        i = ARGV.index(name)
        return ARGV[i + 1] if i + 1 < len(ARGV) and not ARGV[i + 1].startswith("--") else True
    return default


OUT = os.path.abspath(opt("--out", os.path.join(os.getcwd(), "public", "world", "props")))
RENDER = bool(opt("--render", False))
NAME = "hx_factory_gate"
BELT_TOP = 5.02

# ───────── bảng màu (sRGB hex → tuyến tính cho Principled / glTF) ─────────
# Cùng bảng màu đảo Bến Bình Lưu của scripts/factory-models.py (hướng mỹ thuật kiểu Endfield — công nghiệp sạch: tấm ốp kem
# ấm có rãnh ghép, khung vỏ xanh ngọc đậm, thép tối, sọc vàng an toàn CHỈ ở chỗ nguy hiểm, đèn trạng thái bạc hà).
PALETTE = {
    "steel_teal": "#4E8277",  # housingLt — khung giàn
    "steel_teal_d": "#345E58",  # housing — đai / dầm
    "beam_yellow": "#F2C14E",  # vàng an toàn (sọc, móc, mũi tên)
    "dark_steel": "#2D333B",
    "concrete": "#8D99A2",  # đá / bê tông bệ
    "hazard_black": "#1C2026",
    "rubber": "#23262f",
    "crate_wood": "#9a6f4e",
    "crate_band": "#5e4433",
    "container_red": "#d9574a",
    "barrel_blue": "#E8DDC5",  # thùng phuy ốp kem
    "pipe_white": "#C9BC9E",  # creamDk — ống
    "navy": "#1C2026",  # lòng huy hiệu (void)
    "trim_gold": "#E8DDC5",  # viền kem
    "cream": "#E8DDC5",  # tấm ốp chính
    "cream_dk": "#C9BC9E",
    "glow_amber": "#ffb347",
    "glow_cyan": "#7CF0C4",  # status bạc hà của đảo
}


def lin(h):
    h = h.lstrip("#")
    c = [int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]


MAT_NAMES = list(PALETTE.keys())
MI = {n: i for i, n in enumerate(MAT_NAMES)}


def get_mat(name):
    m = bpy.data.materials.get("hfg_" + name) or bpy.data.materials.new("hfg_" + name)
    m.use_nodes = True
    bsdf = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    r, g, b = lin(PALETTE[name])
    bsdf.inputs["Base Color"].default_value = (r, g, b, 1)
    bsdf.inputs["Roughness"].default_value = 0.6
    bsdf.inputs["Metallic"].default_value = 0.0
    return m


# ───────── dựng hình vào MỘT bmesh (mỗi bộ phận vát mép riêng rồi gộp) ─────────
BM = bmesh.new()


def _merge(tmp, mat, bevel=0.0, segs=1):
    if bevel > 0:
        bmesh.ops.bevel(tmp, geom=list(tmp.edges), offset=bevel, offset_type="OFFSET", segments=segs, profile=0.5, affect="EDGES", clamp_overlap=True)
    me = bpy.data.meshes.new("_tmp")
    tmp.to_mesh(me)
    tmp.free()
    n0 = len(BM.faces)
    BM.from_mesh(me)
    BM.faces.ensure_lookup_table()
    for f in BM.faces[n0:]:
        f.material_index = MI[mat]
    bpy.data.meshes.remove(me)


def box(size, loc, mat, rot=(0, 0, 0), bevel=0.02):
    tmp = bmesh.new()
    bmesh.ops.create_cube(tmp, size=1.0)
    S = Matrix.Diagonal((size[0], size[1], size[2], 1))
    R = (Matrix.Rotation(rot[0], 4, "X") @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[2], 4, "Z"))
    bmesh.ops.transform(tmp, matrix=Matrix.Translation(loc) @ R @ S, verts=tmp.verts)
    _merge(tmp, mat, bevel=min(bevel, min(size) * 0.3))


def strut(a, b, w, mat, bevel=0.012):
    """thanh hộp vuông cạnh w nối a → b"""
    a, b = Vector(a), Vector(b)
    d = b - a
    L = d.length
    tmp = bmesh.new()
    bmesh.ops.create_cube(tmp, size=1.0)
    q = d.to_track_quat("Z", "Y")
    M = Matrix.Translation((a + b) / 2) @ q.to_matrix().to_4x4() @ Matrix.Diagonal((w, w, L, 1))
    bmesh.ops.transform(tmp, matrix=M, verts=tmp.verts)
    _merge(tmp, mat, bevel=min(bevel, w * 0.3))


def cyl(r, h, loc, mat, axis="Z", segs=16, r2=None, bevel=0.0):
    tmp = bmesh.new()
    bmesh.ops.create_cone(tmp, cap_ends=True, cap_tris=False, segments=segs, radius1=r, radius2=r if r2 is None else r2, depth=h)
    R = {"Z": Matrix.Identity(4), "X": Matrix.Rotation(math.pi / 2, 4, "Y"), "Y": Matrix.Rotation(math.pi / 2, 4, "X")}[axis]
    bmesh.ops.transform(tmp, matrix=Matrix.Translation(loc) @ R, verts=tmp.verts)
    _merge(tmp, mat, bevel=bevel)


def sphere(r, loc, mat, segs=12, rings=8, sz=1.0):
    tmp = bmesh.new()
    bmesh.ops.create_uvsphere(tmp, u_segments=segs, v_segments=rings, radius=r)
    bmesh.ops.transform(tmp, matrix=Matrix.Translation(loc) @ Matrix.Diagonal((1, 1, sz, 1)), verts=tmp.verts)
    _merge(tmp, mat)


def prism(pts2d, depth, M, mat, bevel=0.0):
    """đa giác lồi / lõm (x, z) đùn theo trục y (độ dày depth), rồi biến đổi M"""
    tmp = bmesh.new()
    vs = [tmp.verts.new((x, -depth / 2, z)) for x, z in pts2d]
    f = tmp.faces.new(vs)
    ext = bmesh.ops.extrude_face_region(tmp, geom=[f])
    nv = [g for g in ext["geom"] if isinstance(g, bmesh.types.BMVert)]
    bmesh.ops.translate(tmp, vec=(0, depth, 0), verts=nv)
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    bmesh.ops.triangulate(tmp, faces=[f for f in tmp.faces if len(f.verts) > 4])
    bmesh.ops.transform(tmp, matrix=M, verts=tmp.verts)
    _merge(tmp, mat, bevel=bevel)


# ───────── kích thước ─────────
TX = 2.15  # tâm tháp (±x)
TW = 0.46  # bề ngang tháp (tâm cột góc)
PLINTH_H = 0.55
TOWER_TOP = 4.30
BEAM_BOT, BEAM_TOP = 4.30, 4.80
BEAM_HALF = 2.75
BEAM_D = 0.42


def tower(sx):
    cx = sx * TX
    # bệ bê tông + sọc cảnh báo (vàng / đen chéo) quanh mép trên
    box((0.98, 0.98, PLINTH_H - 0.1), (cx, 0, (PLINTH_H - 0.1) / 2), "concrete", bevel=0.05)
    n = 10
    for side in range(4):
        for k in range(n):
            t = (k + 0.5) / n - 0.5
            w = 0.98 / n
            mat = "beam_yellow" if k % 2 == 0 else "hazard_black"
            if side < 2:
                y = (-1 if side == 0 else 1) * 0.495
                box((w * 1.02, 0.02, 0.1), (cx + t * 0.98, y, PLINTH_H - 0.05), mat, rot=(0, 0.5 if side == 0 else -0.5, 0), bevel=0)
            else:
                x = cx + (-1 if side == 2 else 1) * 0.495
                box((0.02, w * 1.02, 0.1), (x, t * 0.98, PLINTH_H - 0.05), mat, rot=(0.5 if side == 2 else -0.5, 0, 0), bevel=0)
    box((1.0, 1.0, 0.06), (cx, 0, PLINTH_H - 0.1 + 0.005), "dark_steel", bevel=0.01)
    # thân dưới ốp tấm kem (rãnh ghép ngang + dọc, dải đèn bạc hà mặt trước) — phần trên lộ khung giàn
    h0, h1 = PLINTH_H, TOWER_TOP
    CLAD = 2.55
    box((TW + 0.16, TW + 0.16, CLAD - h0), (cx, 0, (h0 + CLAD) / 2), "cream", bevel=0.04)
    for z in (h0 + 0.62, h0 + 1.24, CLAD - 0.08):
        box((TW + 0.18, TW + 0.18, 0.025), (cx, 0, z), "cream_dk", bevel=0.0)
    box((0.07, 0.02, CLAD - h0 - 0.5), (cx - sx * 0.12, -(TW + 0.16) / 2 - 0.006, (h0 + CLAD) / 2 + 0.05), "glow_cyan", bevel=0.0)
    box((0.2, 0.02, 0.2), (cx + sx * 0.1, -(TW + 0.16) / 2 - 0.006, CLAD - 0.35), "dark_steel", bevel=0.0)
    box((0.12, 0.024, 0.04), (cx + sx * 0.1, -(TW + 0.16) / 2 - 0.008, CLAD - 0.35), "beam_yellow", bevel=0.0)
    c = TW / 2
    corners = [(cx - c, -c), (cx + c, -c), (cx + c, c), (cx - c, c)]
    for x, y in corners:
        strut((x, y, h0), (x, y, h1), 0.1, "steel_teal")
        box((0.2, 0.2, 0.05), (x, y, h0 + 0.025), "dark_steel", bevel=0.01)  # bản đế
    # đai ngang + giằng chéo (chữ X) trên cả 4 mặt
    levels = [h0 + 0.05 + i * (h1 - h0 - 0.05) / 5 for i in range(6)]
    for i in range(len(levels)):
        z = levels[i]
        for j in range(4):
            a, b = corners[j], corners[(j + 1) % 4]
            strut((a[0], a[1], z), (b[0], b[1], z), 0.07, "steel_teal_d")
        if i < len(levels) - 1:
            z2 = levels[i + 1]
            for j in range(4):
                a, b = corners[j], corners[(j + 1) % 4]
                if (i + j) % 2 == 0:
                    strut((a[0], a[1], z), (b[0], b[1], z2), 0.05, "steel_teal")
                else:
                    strut((b[0], b[1], z), (a[0], a[1], z2), 0.05, "steel_teal")
    # mũ tháp + đèn hiệu
    box((0.66, 0.66, 0.12), (cx, 0, BEAM_TOP + 0.06), "dark_steel", bevel=0.03)
    cyl(0.12, 0.18, (cx, 0, BEAM_TOP + 0.21), "dark_steel", segs=14)
    sphere(0.13, (cx, 0, BEAM_TOP + 0.33), "glow_amber", sz=1.15)
    cyl(0.16, 0.035, (cx, 0, BEAM_TOP + 0.46), "dark_steel", segs=14)
    # thang dọc mặt ngoài tháp
    ox = cx + sx * (c + 0.12)
    for y in (-0.14, 0.14):
        strut((ox, y, h0), (ox, y, h1 - 0.1), 0.035, "dark_steel", bevel=0.008)
    z = h0 + 0.2
    while z < h1 - 0.15:
        strut((ox, -0.14, z), (ox, 0.14, z), 0.025, "dark_steel", bevel=0.006)
        z += 0.28


def beam():
    # dầm giàn Warren: thanh biên trên / dưới (mặt trước + sau), thanh xiên, bản sàn trên đỡ băng tải
    for y in (-BEAM_D / 2, BEAM_D / 2):
        box((BEAM_HALF * 2, 0.12, 0.12), (0, y, BEAM_BOT + 0.06), "steel_teal_d", bevel=0.025)
        box((BEAM_HALF * 2, 0.12, 0.12), (0, y, BEAM_TOP - 0.06), "steel_teal_d", bevel=0.025)
        n = 10
        for i in range(n):
            x0 = -BEAM_HALF + 0.1 + i * (2 * BEAM_HALF - 0.2) / n
            x1 = -BEAM_HALF + 0.1 + (i + 1) * (2 * BEAM_HALF - 0.2) / n
            if i % 2 == 0:
                strut((x0, y, BEAM_BOT + 0.1), (x1, y, BEAM_TOP - 0.1), 0.07, "steel_teal")
            else:
                strut((x0, y, BEAM_TOP - 0.1), (x1, y, BEAM_BOT + 0.1), 0.07, "steel_teal")
    for i in range(7):
        x = -BEAM_HALF + 0.12 + i * (2 * BEAM_HALF - 0.24) / 6
        box((0.08, BEAM_D, 0.08), (x, 0, BEAM_BOT + 0.06), "steel_teal_d", bevel=0.015)
    box((BEAM_HALF * 2 + 0.1, BEAM_D + 0.16, 0.07), (0, 0, BEAM_TOP + 0.035), "dark_steel", bevel=0.02)
    # đầu dầm: mũ tối + sọc vàng / đen chéo (vùng xe con dừng)
    for sx in (-1, 1):
        box((0.12, BEAM_D + 0.12, BEAM_TOP - BEAM_BOT + 0.05), (sx * (BEAM_HALF + 0.02), 0, (BEAM_BOT + BEAM_TOP) / 2), "dark_steel", bevel=0.03)
        for k in range(4):
            x = sx * (BEAM_HALF - 0.12 - k * 0.12)
            box((0.06, 0.02, 0.36), (x, -BEAM_D / 2 - 0.07, (BEAM_BOT + BEAM_TOP) / 2), "beam_yellow" if k % 2 == 0 else "hazard_black", rot=(0, 0.6 * sx, 0), bevel=0)
    # tấm ốp kem che dầm ở mặt trước hai bên huy hiệu (mặt dựng sạch kiểu công nghiệp)
    for sx in (-1, 1):
        box((1.55, 0.03, 0.3), (sx * 1.35, -BEAM_D / 2 - 0.05, (BEAM_BOT + BEAM_TOP) / 2), "cream", bevel=0.012)
        box((1.2, 0.034, 0.03), (sx * 1.35, -BEAM_D / 2 - 0.052, (BEAM_BOT + BEAM_TOP) / 2 - 0.08), "glow_cyan", bevel=0)


def conveyor():
    # khung băng tải trên dầm: hai thành bên, con lăn hai đầu, mặt băng cao su; trụ đỡ
    z0 = BEAM_TOP + 0.07
    L = 4.3
    box((L, 0.07, 0.16), (0, -0.2, z0 + 0.13), "dark_steel", bevel=0.02)
    box((L, 0.07, 0.16), (0, 0.2, z0 + 0.13), "dark_steel", bevel=0.02)
    for x in (-L / 2 + 0.05, L / 2 - 0.05):
        cyl(0.085, 0.36, (x, 0, BELT_TOP - 0.085), "pipe_white", axis="Y", segs=14)
    box((L - 0.1, 0.34, 0.04), (0, 0, BELT_TOP - 0.02), "rubber", bevel=0.01)
    # mũi tên sơn trên mặt băng (chiều chạy +x)
    for i in range(5):
        x = -1.6 + i * 0.8
        tri = [(x - 0.08, -0.11), (x + 0.1, 0.0), (x - 0.08, 0.11), (x - 0.02, 0.0)]
        prism([(p[0], p[1]) for p in tri], 0.012, Matrix.Translation((0, 0, BELT_TOP + 0.002)) @ Matrix.Rotation(math.pi / 2, 4, "X") @ Matrix.Rotation(0, 4, "Z"), "beam_yellow")
    for x in (-1.6, 0, 1.6):
        box((0.1, 0.36, 0.08), (x, 0, z0 + 0.04), "dark_steel", bevel=0.015)
    # hộp động cơ ở đầu phải
    box((0.32, 0.26, 0.26), (L / 2 + 0.12, 0.3, z0 + 0.13), "steel_teal_d", bevel=0.04)
    cyl(0.07, 0.1, (L / 2 + 0.12, 0.47, z0 + 0.13), "dark_steel", axis="Y", segs=12)


def crane_trolley():
    # xe con chạy dưới dầm (phía trước) + cáp + móc cẩu ngắn (đỉnh ô cửa ở 3,95)
    x = 1.05
    box((0.46, 0.36, 0.2), (x, -0.02, BEAM_BOT - 0.12), "steel_teal_d", bevel=0.04)
    for dx in (-0.14, 0.14):
        cyl(0.06, 0.06, (x + dx, -0.22, BEAM_BOT - 0.05), "dark_steel", axis="Y", segs=10)
    cyl(0.012, 0.22, (x - 0.05, -0.02, BEAM_BOT - 0.33), "dark_steel", segs=6)
    cyl(0.012, 0.22, (x + 0.05, -0.02, BEAM_BOT - 0.33), "dark_steel", segs=6)
    box((0.2, 0.12, 0.08), (x, -0.02, BEAM_BOT - 0.47), "beam_yellow", bevel=0.02)
    # móc: nửa vòng (đoạn thẳng nối nhau)
    cx, cz, r = x, BEAM_BOT - 0.6, 0.07
    pts = [(cx + r * math.cos(-math.pi / 2 + (k - 3) * 0.55), cz + r * math.sin(-math.pi / 2 + (k - 3) * 0.55)) for k in range(7)]
    for (x0, z0), (x1, z1) in zip(pts, pts[1:]):
        strut((x0, -0.02, z0), (x1, -0.02, z1), 0.03, "dark_steel", bevel=0.006)
    strut((cx, -0.02, BEAM_BOT - 0.51), (pts[-1][0], -0.02, pts[-1][1]), 0.03, "dark_steel", bevel=0.006)


def gear_pts(R, r, teeth, tooth_frac=0.42):
    pts = []
    for i in range(teeth):
        a0 = i * math.tau / teeth
        w = math.tau / teeth
        for a, rad in ((a0, r), (a0 + w * (0.5 - tooth_frac / 2), r), (a0 + w * (0.5 - tooth_frac / 2) + 0.04, R), (a0 + w * (0.5 + tooth_frac / 2) - 0.04, R), (a0 + w * (0.5 + tooth_frac / 2), r)):
            pts.append((rad * math.cos(a), rad * math.sin(a)))
    return pts


def emblem():
    # huy hiệu giữa dầm, mặt trước: đĩa xanh đậm viền vàng, bánh răng sáng ngọc, mũi tên dòng chảy vàng
    zc = (BEAM_BOT + BEAM_TOP) / 2 + 0.02
    y = -BEAM_D / 2 - 0.1
    cyl(0.5, 0.08, (0, y + 0.02, zc), "trim_gold", axis="Y", segs=32, bevel=0.015)
    cyl(0.44, 0.1, (0, y, zc), "navy", axis="Y", segs=32)
    M = Matrix.Translation((0, y - 0.06, zc))
    prism(gear_pts(0.34, 0.27, 10), 0.04, M, "glow_cyan")
    cyl(0.13, 0.06, (0, y - 0.09, zc), "navy", axis="Y", segs=20)
    arrow = [(-0.3, -0.05), (0.08, -0.05), (0.08, -0.13), (0.3, 0.0), (0.08, 0.13), (0.08, 0.05), (-0.3, 0.05)]
    prism(arrow, 0.03, Matrix.Translation((0, y - 0.12, zc)), "trim_gold")
    # giá đỡ huy hiệu nối vào dầm
    for sx in (-1, 1):
        box((0.06, 0.12, 0.5), (sx * 0.3, y + 0.08, zc), "dark_steel", bevel=0.01)


def pipes():
    # ống dọc mặt sau tháp trái, vòng lên dọc dầm (mặt sau), bích nối từng đoạn
    x = -TX - 0.05
    y = 0.36
    cyl(0.07, BEAM_BOT - 0.4, (x, y, 0.2 + (BEAM_BOT - 0.4) / 2), "pipe_white", segs=14)
    for z in (0.6, 1.6, 2.6, 3.6):
        cyl(0.1, 0.05, (x, y, z), "dark_steel", segs=14)
    # khuỷu vào thân tháp (không chắn ô cửa)
    sphere(0.085, (x, y, BEAM_BOT - 0.2), "pipe_white", segs=12, rings=8)
    cyl(0.07, 0.32, (x, y - 0.16, BEAM_BOT - 0.2), "pipe_white", axis="Y", segs=14)
    # van đỏ
    cyl(0.11, 0.03, (x + 0.12, y, 1.25), "container_red", axis="X", segs=16)
    box((0.03, 0.03, 0.24), (x + 0.12, y, 1.25), "container_red", bevel=0)
    # tủ điều khiển chân tháp phải (mặt trước): đèn xanh / vàng
    cx = TX + 0.62
    box((0.36, 0.3, 0.7), (cx, -0.1, PLINTH_H - 0.1 + 0.35 - 0.45 + 0.45), "steel_teal_d", bevel=0.04)
    for i, m in enumerate(("glow_cyan", "glow_amber")):
        cyl(0.035, 0.03, (cx - 0.07 + i * 0.14, -0.26, 0.75), m, axis="Y", segs=10)


def props():
    # thùng gỗ chồng (trái), thùng phuy + công-te-nơ nhỏ (phải) — dưới chân, hơi lùi sau
    def crate(s, loc, rot=0.0):
        box((s, s, s), loc, "crate_wood", rot=(0, 0, rot), bevel=0.03)
        for dz in (-s * 0.32, s * 0.32):
            box((s * 1.02, s * 1.02, s * 0.1), (loc[0], loc[1], loc[2] + dz), "crate_band", rot=(0, 0, rot), bevel=0.01)

    crate(0.62, (-3.05, 0.1, 0.31), 0.12)
    crate(0.5, (-3.0, 0.65, 0.25), -0.2)
    crate(0.46, (-3.02, 0.25, 0.62 + 0.23), 0.35)
    for x, y in ((3.0, 0.05), (3.42, 0.3)):
        cyl(0.26, 0.82, (x, y, 0.41), "barrel_blue", segs=18, bevel=0.0)
        for z in (0.18, 0.64):
            cyl(0.272, 0.05, (x, y, z), "dark_steel", segs=18)
        cyl(0.24, 0.02, (x, y, 0.825), "dark_steel", segs=18)
    # công-te-nơ nhỏ (gân dọc)
    box((1.3, 0.8, 0.85), (3.2, 0.95, 0.425), "container_red", rot=(0, 0, 0.08), bevel=0.04)
    for i in range(7):
        box((0.05, 0.82, 0.8), (3.2 - 0.55 + i * 0.183, 0.95, 0.425), "container_red", rot=(0, 0, 0.08), bevel=0.01)


def floodlights():
    # hai đèn pha dưới dầm, chúc xuống ô cửa (vỏ tối, mặt kính phát sáng ấm)
    for sx in (-1, 1):
        x = sx * 1.55
        box((0.08, 0.08, 0.14), (x, -0.12, BEAM_BOT - 0.07), "dark_steel", bevel=0.01)
        box((0.36, 0.22, 0.14), (x, -0.16, BEAM_BOT - 0.2), "dark_steel", rot=(0.45, 0, 0), bevel=0.03)
        box((0.3, 0.02, 0.1), (x, -0.235, BEAM_BOT - 0.245), "glow_amber", rot=(0.45, 0, 0), bevel=0)


def cables():
    # bó cáp võng giữa hai tháp (sau dầm) — dây xích đoạn thẳng theo đường dây xích cosh
    for k, (y, sag, w) in enumerate(((0.32, 0.42, 0.045), (0.4, 0.58, 0.035))):
        n = 14
        a = TX - 0.25
        pts = []
        for i in range(n + 1):
            x = -a + 2 * a * i / n
            z = BEAM_BOT - 0.05 - sag * (1 - (x / a) ** 2)
            pts.append((x, y, z))
        for p0, p1 in zip(pts, pts[1:]):
            strut(p0, p1, w, "hazard_black" if k == 0 else "steel_teal_d", bevel=0.0)


def build():
    floodlights()
    cables()
    tower(-1)
    tower(1)
    beam()
    conveyor()
    crane_trolley()
    emblem()
    pipes()
    props()


# ───────── scene ─────────
def run():
    sc = bpy.context.scene
    for o in [o for o in bpy.data.objects if o.name.startswith(NAME) or o.name.startswith("hfg_") or o.name == "Cube"]:
        bpy.data.objects.remove(o, do_unlink=True)
    # dọn dữ liệu mồ côi của lần chạy trước (tên lưới / vật liệu không bị đuôi .001)
    for me_old in [m for m in bpy.data.meshes if m.users == 0 and (m.name.startswith(NAME) or m.name.startswith("hfg_"))]:
        bpy.data.meshes.remove(me_old)
    global BM
    BM = bmesh.new()
    build()
    bmesh.ops.remove_doubles(BM, verts=BM.verts, dist=1e-5)
    me = bpy.data.meshes.new(NAME + "_mesh")
    BM.to_mesh(me)
    BM.free()
    for n in MAT_NAMES:
        me.materials.append(get_mat(n))
    obj = bpy.data.objects.new(NAME + "_mesh", me)
    root = bpy.data.objects.new(NAME, None)
    sc.collection.objects.link(root)
    sc.collection.objects.link(obj)
    obj.parent = root
    for p in me.polygons:
        p.use_smooth = False

    # AO nướng vào màu đỉnh (Cycles GPU) — có mặt đất để chân tháp / thùng tối dần xuống đất
    ca = me.color_attributes.new("Col", "BYTE_COLOR", "CORNER")
    me.color_attributes.active_color = ca
    gnd = bpy.data.meshes.new("hfg_ground")
    bmg = bmesh.new()
    bmesh.ops.create_grid(bmg, x_segments=1, y_segments=1, size=12)
    bmg.to_mesh(gnd)
    bmg.free()
    gobj = bpy.data.objects.new("hfg_ground", gnd)
    sc.collection.objects.link(gobj)
    sc.render.engine = "CYCLES"
    try:
        sc.cycles.device = "GPU"
    except Exception:
        pass
    sc.cycles.samples = 128
    for o in list(sc.objects):
        o.select_set(False)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    sc.render.bake.target = "VERTEX_COLORS"
    sc.world = sc.world or bpy.data.worlds.new("World")
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    # AO → bóng toon dịu: 0,45 … 1; vật liệu phát sáng giữ trắng
    glow = {MI["glow_amber"], MI["glow_cyan"]}
    poly_mat = [p.material_index for p in me.polygons]
    loop_poly = [0] * len(me.loops)
    for p in me.polygons:
        for li in p.loop_indices:
            loop_poly[li] = p.index
    for li, d in enumerate(ca.data):
        if poly_mat[loop_poly[li]] in glow:
            d.color = (1, 1, 1, 1)
            continue
        a = d.color[0]
        v = 0.45 + 0.55 * min(1.0, a * 1.08)
        d.color = (v, v, v, 1)
    bpy.data.objects.remove(gobj, do_unlink=True)
    bpy.data.meshes.remove(gnd)

    tris = sum(len(p.vertices) - 2 for p in me.polygons)
    if RENDER:
        preview(obj)
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, "hub_factory_gate.glb")
    for o in list(sc.objects):
        o.select_set(False)
    root.select_set(True)
    obj.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_apply=True, export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_materials="EXPORT", export_yup=True)
    print(f"hub_factory_gate: {tris} tam giác, {len(me.materials)} vật liệu → {path} ({os.path.getsize(path)} B)")
    return path


def preview(obj):
    """ảnh xem thử: Cycles, màu đỉnh × màu vật liệu (tạm nối nút rồi gỡ trước khi xuất)"""
    sc = bpy.context.scene
    added = []
    for m in obj.data.materials:
        nt = m.node_tree
        bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        at = nt.nodes.new("ShaderNodeVertexColor")
        at.layer_name = "Col"
        mul = nt.nodes.new("ShaderNodeMix")
        mul.data_type = "RGBA"
        mul.blend_type = "MULTIPLY"
        mul.inputs[0].default_value = 1.0
        mul.inputs[6].default_value = bsdf.inputs["Base Color"].default_value
        nt.links.new(at.outputs["Color"], mul.inputs[7])
        nt.links.new(mul.outputs[2], bsdf.inputs["Base Color"])
        if m.name.startswith("hfg_glow"):
            bsdf.inputs["Emission Strength"].default_value = 3.0
            bsdf.inputs["Emission Color"].default_value = mul.inputs[6].default_value
        added.append((m, at, mul, bsdf))
    cam_d = bpy.data.cameras.new("hfg_cam")
    cam = bpy.data.objects.new("hfg_cam", cam_d)
    sc.collection.objects.link(cam)
    cam.location = (-5.2, -8.6, 3.4)
    look = Vector((0.2, 0, 2.6)) - cam.location
    cam.rotation_euler = look.to_track_quat("-Z", "Y").to_euler()
    cam_d.lens = 32
    sun_d = bpy.data.lights.new("hfg_sun", "SUN")
    sun_d.energy = 3.2
    sun_d.angle = 0.2
    sun = bpy.data.objects.new("hfg_sun", sun_d)
    sun.rotation_euler = (math.radians(50), math.radians(10), math.radians(-35))
    sc.collection.objects.link(sun)
    w = sc.world
    w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs[0].default_value = (0.62, 0.78, 1.0, 1)
    bg.inputs[1].default_value = 0.9
    gnd = bpy.data.meshes.new("hfg_floor")
    bmg = bmesh.new()
    bmesh.ops.create_grid(bmg, x_segments=1, y_segments=1, size=20)
    bmg.to_mesh(gnd)
    bmg.free()
    fl = bpy.data.objects.new("hfg_floor", gnd)
    fm = bpy.data.materials.new("hfg_floor_mat")
    fm.use_nodes = True
    next(n for n in fm.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value = (*lin("#e9cfa6"), 1)
    gnd.materials.append(fm)
    sc.collection.objects.link(fl)
    sc.camera = cam
    sc.cycles.samples = 96
    sc.render.resolution_x, sc.render.resolution_y = 1000, 760
    sc.view_settings.view_transform = "Standard"
    sc.render.filepath = os.path.join(OUT, "hub_factory_gate.png")
    bpy.ops.render.render(write_still=True)
    # góc người chơi: đứng trên Quảng trường cách cổng ~9 m, mắt cao 2,4 m (máy quay góc ba sau lưng)
    cam.location = (1.6, -9.0, 2.4)
    look = Vector((0, 0, 2.6)) - cam.location
    cam.rotation_euler = look.to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = os.path.join(OUT, "hub_factory_gate_eye.png")
    bpy.ops.render.render(write_still=True)
    for m, at, mul, bsdf in added:
        nt = m.node_tree
        c = mul.inputs[6].default_value[:]
        nt.nodes.remove(at)
        nt.nodes.remove(mul)
        bsdf.inputs["Base Color"].default_value = c
        bsdf.inputs["Emission Strength"].default_value = 0.0
    for o in (cam, sun, fl):
        bpy.data.objects.remove(o, do_unlink=True)


RESULT = run()
