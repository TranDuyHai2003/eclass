"""
Cổng Nhà máy · Bến Bình Lưu ở Quảng trường — lượt 2 (node `hx_factory_gate` trong public/world/props/hub_factory_gate.glb).

Hướng mỹ thuật: công nghiệp sạch kiểu anime (học tinh thần Arknights: Endfield, thiết kế gốc — không dùng hình / logo / tên của
Endfield hay Factorio). Cùng bảng màu đảo Bến Bình Lưu của scripts/factory-models.py: tấm ốp kem có rãnh ghép, khung xanh ngọc,
bệ thép tối, dải LED bạc hà, sọc vàng / đen CHỈ ở chỗ cơ khí nguy hiểm (mép cửa cuốn, búa dập, cẩu), mã khoang dạng chữ stencil.

Khối (gốc = tâm chân cổng trên mặt sân, mặt trước = Blender −Y → three +Z, hướng về tâm Quảng trường):
  • Lầu cổng 6,9 × 8,4 m: hai trụ ốp kem trên bệ thép, đầu cổng có hộp đèn huy hiệu (bánh răng + mũi tên dòng chảy) và
    CỤM BÁNH RĂNG THẬT ăn khớp (20 / 10 / 8 răng, cùng mô-đun) — bánh lớn quay tay quay kéo thanh truyền + pít-tông dọc trụ phải
    (cơ cấu tay quay – con trượt); quạt thông gió tròn ở trụ trái; đèn xoay hổ phách trên nóc; đèn pha chiếu xuống sân trước.
  • Cửa cuốn 3,6 × 3,95 m (mép dưới sọc vàng / đen) — kéo lên khi người chơi lại gần (code), lộ XƯỞNG BÊN TRONG.
  • Sau cổng: nhà xưởng 6,6 × 6,4 m trên sàn công-xôn thò ra ngoài mép đảo (dầm chéo cắm vào vách đá), cửa sổ mái sáng;
    ống khói 15 m (vòng đèn, sàn thao tác, đèn báo hàng không) và cẩu tháp 12 m (cần ngang quay chậm, xe con + móc chạy qua lại)
    nối với nhau bằng cầu băng tải trên cao (kiện hàng do code chạy) → hình bóng "cổng chữ H" đọc được từ giữa Quảng trường.
  • Xưởng bên trong (chỉ thấy qua ô cửa — code vẽ bằng stencil): sàn kẻ làn, băng tải chạy sâu vào trong, máy dập có búa
    (pít-tông) dập theo nhịp băng, tay gắp quay, cẩu trục chạy dọc xưởng, máy lắp / bồn, đèn trần, cửa cuối xưởng sáng trời.

Node (tên cố định — components/world/factory/FactoryDoor.tsx tra theo tên):
  hx_factory_gate            gốc (empty)
    hfg_static               thân tĩnh ngoài (vật liệu hfg_paint + glow_hfg)
    hfg_inside               xưởng trong (bake_hfg = ánh sáng nướng Cycles + glow_hfg_in)
    hfg_blink                đèn chớp (glow_blink; code đổi độ sáng ≤ 1 lần / giây)
    hfg_lod1                 bản xa (> 40 m) gộp một lưới
    hfg_crate                kiện hàng mẫu (code dùng làm InstancedMesh)
    hfg_<pivot> → hfg_<pivot>_m   bộ phận động (empty chỉ có dời, lưới con không quay / co giãn — hợp scripts/glb-meshopt.mjs)
      gearA / gearB / gearC  bánh răng (quay quanh trục Y three-local = trục Z three; tỉ số theo số răng)
      rod                    thanh truyền (gốc ở chốt con trượt, dài ROD_L, quay quanh Z)
      slide                  con trượt + cần pít-tông (dời theo Y three)
      fan, beacon, rfan      quạt mặt trụ, chao đèn xoay, quạt mái
      shutter                cửa cuốn (dời lên)
      slew → trolley         cần cẩu quay quanh trục đứng; xe con dời dọc cần (trục X three)
      radar                  ra-đa trên mái
      iram, iarm, icrane     búa dập / tay gắp / cẩu trục trong xưởng (vật liệu bake_hfg)
  Số đo dùng ở code: xuất ra <out>/hub_factory_gate.json (pivot, bán kính tay quay, số răng…) để test đối chiếu.

Màu: mỗi mặt mang màu bảng màu × AO nướng (Cycles GPU) trong COLOR_0; vật liệu chung trắng → toonize nhân màu đỉnh.
Xưởng trong: Cycles nướng ánh sáng (đèn trần, cửa sổ mái, cửa cuối xưởng, trời lọt qua cửa) vào COLOR_0 (÷ BAKE_GAIN).

Chạy (server 99): blender -b --factory-startup -P scripts/hub-factory-gate.py -- --out <thư mục> [--samples 160]
Sau đó (gỡ z-fighting rồi mới nén — mặt chồng phẳng của khối ghép, xem docs/ai-reviews/scenes-beauty/ZFIGHT.md):
  node scripts/glb-zfight-fix.mjs <out>/hub_factory_gate.glb <out>/hub_factory_gate.glb
  node scripts/glb-meshopt.mjs <out>/hub_factory_gate.glb --lit
"""
import bpy
import bmesh
import json
import math
import os
import sys
from mathutils import Matrix, Vector

ARGV = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []


def opt(name, default=None):
    if name in ARGV:
        i = ARGV.index(name)
        return ARGV[i + 1] if i + 1 < len(ARGV) and not ARGV[i + 1].startswith("--") else True
    return default


OUT = os.path.abspath(opt("--out", os.path.join(os.getcwd(), "public", "world", "props")))
SAMPLES = int(opt("--samples", 160))
NAME = "hx_factory_gate"
BAKE_GAIN = 2.0  # màu nướng lưu ÷ 2 (dư chỗ cho vùng sáng > 1), code nhân lại

# ───────── bảng màu (sRGB hex) ─────────
PAL = {
    "cream": "#E8DDC5",
    "cream_dk": "#C9BC9E",
    "cream_lt": "#F3ECDC",
    "teal": "#345E58",  # khung vỏ
    "teal_lt": "#4E8277",
    "teal_dk": "#22413D",
    "steel": "#2D333B",  # thép tối
    "steel_lt": "#59626C",
    "chrome": "#B9C2C8",  # cần pít-tông
    "rubber": "#23262F",
    "yellow": "#F2C14E",  # vàng an toàn
    "black": "#1C2026",
    "concrete": "#8D99A2",
    "floor": "#A9A79D",  # sàn xưởng
    "floor_dk": "#8C8A82",
    "navy": "#1A2A3A",
    "wood": "#9A6F4E",
    "wood_dk": "#5E4433",
    "red": "#D9574A",
    "orange": "#E08A3C",
    "glass": "#2B4552",
    # phát sáng (glow_*)
    "g_mint": "#7CF0C4",
    "g_amber": "#FFB347",
    "g_warm": "#FFE2A8",
    "g_white": "#EAF8F4",
    "g_sky": "#BFE3FF",
    "g_red": "#FF4A3D",
    "g_screen": "#5FD6C8",
}
GLOW = {k for k in PAL if k.startswith("g_")}
MATS = list(PAL.keys())
MI = {n: i for i, n in enumerate(MATS)}


def lin(h):
    h = h.lstrip("#")
    c = [int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]


# ───────── bộ dựng lưới (nhiều đích) ─────────
class MB:
    def __init__(self, name, origin=(0, 0, 0)):
        self.name = name
        self.bm = bmesh.new()
        self.origin = Vector(origin)


CUR = [None]
LOD = [0]


def use(mb):
    CUR[0] = mb
    return mb


def _merge(tmp, mat, bevel=0.0, segs=1):
    if bevel > 0 and LOD[0] == 0:
        bmesh.ops.bevel(tmp, geom=list(tmp.edges), offset=bevel, offset_type="OFFSET", segments=segs, profile=0.5, affect="EDGES", clamp_overlap=True)
    mb = CUR[0]
    if mb.origin.length > 0:
        bmesh.ops.translate(tmp, vec=-mb.origin, verts=tmp.verts)
    me = bpy.data.meshes.new("_tmp")
    tmp.to_mesh(me)
    tmp.free()
    n0 = len(mb.bm.faces)
    mb.bm.from_mesh(me)
    mb.bm.faces.ensure_lookup_table()
    for f in mb.bm.faces[n0:]:
        f.material_index = MI[mat]
    bpy.data.meshes.remove(me)


def rot(r):
    return Matrix.Rotation(r[0], 4, "X") @ Matrix.Rotation(r[1], 4, "Y") @ Matrix.Rotation(r[2], 4, "Z")


def box(size, loc, mat, r=(0, 0, 0), bevel=0.0):
    tmp = bmesh.new()
    bmesh.ops.create_cube(tmp, size=1.0)
    bmesh.ops.transform(tmp, matrix=Matrix.Translation(loc) @ rot(r) @ Matrix.Diagonal((size[0], size[1], size[2], 1)), verts=tmp.verts)
    _merge(tmp, mat, bevel=min(bevel, min(size) * 0.3))


def boxr(x0, x1, y0, y1, z0, z1, mat, bevel=0.0):
    box((x1 - x0, y1 - y0, z1 - z0), ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), mat, bevel=bevel)


def frame_along(d, up=(0, 0, 1)):
    """ma trận quay: trục Z cục bộ dọc d, trục Y cục bộ gần hướng `up` nhất"""
    z = d.normalized()
    u = Vector(up).normalized()
    if abs(z.dot(u)) > 0.98:
        u = Vector((1, 0, 0)) if abs(z.x) < 0.9 else Vector((0, 1, 0))
    x = u.cross(z).normalized()
    y = z.cross(x)
    return Matrix((x, y, z)).transposed().to_4x4()


def strut(a, b, w, mat, h=None, bevel=0.0, up=(0, 0, 1)):
    """thanh hộp nối a → b; w = bề ngang, h = bề dày theo hướng `up`"""
    a, b = Vector(a), Vector(b)
    d = b - a
    tmp = bmesh.new()
    bmesh.ops.create_cube(tmp, size=1.0)
    M = Matrix.Translation((a + b) / 2) @ frame_along(d, up) @ Matrix.Diagonal((w, h or w, d.length, 1))
    bmesh.ops.transform(tmp, matrix=M, verts=tmp.verts)
    _merge(tmp, mat, bevel=min(bevel, w * 0.3))


def cyl(r, h, loc, mat, axis="Z", segs=16, r2=None, bevel=0.0, cap=True):
    if LOD[0] > 0:
        segs = max(6, segs // 2)
    tmp = bmesh.new()
    bmesh.ops.create_cone(tmp, cap_ends=cap, cap_tris=False, segments=segs, radius1=r, radius2=r if r2 is None else r2, depth=h)
    R = {"Z": Matrix.Identity(4), "X": Matrix.Rotation(math.pi / 2, 4, "Y"), "Y": Matrix.Rotation(math.pi / 2, 4, "X")}[axis]
    bmesh.ops.transform(tmp, matrix=Matrix.Translation(loc) @ R, verts=tmp.verts)
    _merge(tmp, mat, bevel=bevel)


def tube(a, b, r, mat, segs=10):
    a, b = Vector(a), Vector(b)
    d = b - a
    tmp = bmesh.new()
    bmesh.ops.create_cone(tmp, cap_ends=True, cap_tris=False, segments=max(6, segs if LOD[0] == 0 else segs // 2), radius1=r, radius2=r, depth=d.length)
    bmesh.ops.transform(tmp, matrix=Matrix.Translation((a + b) / 2) @ frame_along(d), verts=tmp.verts)
    _merge(tmp, mat)


def sphere(r, loc, mat, segs=12, rings=8, sz=1.0):
    tmp = bmesh.new()
    bmesh.ops.create_uvsphere(tmp, u_segments=segs, v_segments=rings, radius=r)
    bmesh.ops.transform(tmp, matrix=Matrix.Translation(loc) @ Matrix.Diagonal((1, 1, sz, 1)), verts=tmp.verts)
    _merge(tmp, mat)


def prism_xz(pts, y0, y1, mat, bevel=0.0):
    """đa giác (x, z) trong mặt đứng, đùn theo Y từ y0 tới y1"""
    tmp = bmesh.new()
    vs = [tmp.verts.new((x, y0, z)) for x, z in pts]
    f = tmp.faces.new(vs)
    ext = bmesh.ops.extrude_face_region(tmp, geom=[f])
    nv = [g for g in ext["geom"] if isinstance(g, bmesh.types.BMVert)]
    bmesh.ops.translate(tmp, vec=(0, y1 - y0, 0), verts=nv)
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    bmesh.ops.triangulate(tmp, faces=[f for f in tmp.faces if len(f.verts) > 4])
    _merge(tmp, mat, bevel=bevel)


def prism_xy(pts, z0, z1, mat):
    """đa giác (x, y) trên mặt bằng, đùn theo Z"""
    tmp = bmesh.new()
    vs = [tmp.verts.new((x, y, z0)) for x, y in pts]
    f = tmp.faces.new(vs)
    ext = bmesh.ops.extrude_face_region(tmp, geom=[f])
    nv = [g for g in ext["geom"] if isinstance(g, bmesh.types.BMVert)]
    bmesh.ops.translate(tmp, vec=(0, 0, z1 - z0), verts=nv)
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    bmesh.ops.triangulate(tmp, faces=[f for f in tmp.faces if len(f.verts) > 4])
    _merge(tmp, mat)


def grid_plane(x0, x1, y0, y1, z, mat, step=0.5, normal_up=True):
    """mặt phẳng ngang chia ô (đủ đỉnh để nướng ánh sáng vào màu đỉnh)"""
    nx = max(1, round((x1 - x0) / step))
    ny = max(1, round((y1 - y0) / step))
    tmp = bmesh.new()
    vs = [[tmp.verts.new((x0 + (x1 - x0) * i / nx, y0 + (y1 - y0) * j / ny, z)) for j in range(ny + 1)] for i in range(nx + 1)]
    for i in range(nx):
        for j in range(ny):
            q = [vs[i][j], vs[i + 1][j], vs[i + 1][j + 1], vs[i][j + 1]]
            tmp.faces.new(q if normal_up else q[::-1])
    _merge(tmp, mat)


def grid_wall_x(x, y0, y1, z0, z1, mat, step=0.6, facing=1):
    """tường đứng ở hoành độ x (mặt quay về +X nếu facing = 1), chia ô"""
    ny = max(1, round((y1 - y0) / step))
    nz = max(1, round((z1 - z0) / step))
    tmp = bmesh.new()
    vs = [[tmp.verts.new((x, y0 + (y1 - y0) * j / ny, z0 + (z1 - z0) * k / nz)) for k in range(nz + 1)] for j in range(ny + 1)]
    for j in range(ny):
        for k in range(nz):
            q = [vs[j][k], vs[j + 1][k], vs[j + 1][k + 1], vs[j][k + 1]]
            tmp.faces.new(q if facing > 0 else q[::-1])
    _merge(tmp, mat)


def grid_wall_y(y, x0, x1, z0, z1, mat, step=0.6, facing=-1):
    nx = max(1, round((x1 - x0) / step))
    nz = max(1, round((z1 - z0) / step))
    tmp = bmesh.new()
    vs = [[tmp.verts.new((x0 + (x1 - x0) * i / nx, y, z0 + (z1 - z0) * k / nz)) for k in range(nz + 1)] for i in range(nx + 1)]
    for i in range(nx):
        for k in range(nz):
            q = [vs[i][k], vs[i + 1][k], vs[i + 1][k + 1], vs[i][k + 1]]
            tmp.faces.new(q if facing < 0 else q[::-1])
    _merge(tmp, mat)


def hazard_x(x0, x1, y, z0, z1, n=None, flip=False):
    """dải sọc vàng / đen chéo trên mặt đứng quay −Y (mép cơ khí nguy hiểm): nền vàng + vạch đen nghiêng"""
    w = x1 - x0
    n = n or max(4, round(w / 0.16))
    box((w, 0.012, z1 - z0), ((x0 + x1) / 2, y, (z0 + z1) / 2), "yellow")
    if LOD[0] > 0:
        return
    sw = w / n
    sl = (z1 - z0) * 0.8
    for k in range(1 if flip else 0, n + 1, 2):
        xa = x0 + sw * k - sl / 2
        q = [(xa, z0), (xa + sw, z0), (xa + sw + sl, z1), (xa + sl, z1)]
        q = [(min(max(x, x0), x1), z) for x, z in q]
        if q[1][0] - q[0][0] < 0.005 and q[2][0] - q[3][0] < 0.005:
            continue
        prism_xz(q, y - 0.008, y - 0.005, "black")


def hazard_floor(x0, x1, y0, y1, z, n=None):
    """sọc vàng / đen chéo trên sàn (dải dọc X)"""
    w = x1 - x0
    n = n or max(4, round(w / 0.2))
    box((w, y1 - y0, 0.004), ((x0 + x1) / 2, (y0 + y1) / 2, z + 0.002), "yellow")
    sw = w / n
    sl = (y1 - y0) * 0.8
    for k in range(0, n + 1, 2):
        xa = x0 + sw * k - sl / 2
        q = [(xa, y0), (xa + sw, y0), (xa + sw + sl, y1), (xa + sl, y1)]
        q = [(min(max(x, x0), x1), yy) for x, yy in q]
        if q[1][0] - q[0][0] < 0.005 and q[2][0] - q[3][0] < 0.005:
            continue
        prism_xy(q, z + 0.004, z + 0.006, "black")


def seg7(text, x0, z0, h, y, mat, depth=0.02, gap=0.06):
    """chữ stencil 7 đoạn trên mặt đứng quay −Y (mã khoang: số + A–F + "-")"""
    G = {"0": "abcdef", "1": "bc", "2": "abged", "3": "abgcd", "4": "fgbc", "5": "afgcd", "6": "afgedc", "7": "abc", "8": "abcdefg", "9": "abcdfg", "A": "abcefg", "B": "fgcde", "C": "afed", "D": "bcdeg", "E": "afged", "F": "afge", "M": "", "N": "", "-": "g"}
    w = h * 0.52
    t = h * 0.14
    x = x0
    for ch in text:
        if ch == "M":
            # M: hai cột + hai vạch chéo
            box((t, depth, h), (x + t / 2, y, z0 + h / 2), mat)
            box((t, depth, h), (x + w * 1.2 - t / 2, y, z0 + h / 2), mat)
            strut((x + t, y, z0 + h), (x + w * 0.6, y, z0 + h * 0.45), t * 0.9, mat, h=depth, up=(0, 1, 0))
            strut((x + w * 1.2 - t, y, z0 + h), (x + w * 0.6, y, z0 + h * 0.45), t * 0.9, mat, h=depth, up=(0, 1, 0))
            x += w * 1.2 + gap
            continue
        if ch == "N":
            box((t, depth, h), (x + t / 2, y, z0 + h / 2), mat)
            box((t, depth, h), (x + w - t / 2, y, z0 + h / 2), mat)
            strut((x + t * 0.6, y, z0 + h), (x + w - t * 0.6, y, z0), t * 0.9, mat, h=depth, up=(0, 1, 0))
            x += w + gap
            continue
        if ch == " ":
            x += w * 0.6
            continue
        if ch == "1":
            box((t, depth, h), (x + t / 2, y, z0 + h / 2), mat)
            x += t + gap
            continue
        segs = G[ch]
        S = {
            "a": ((x + w / 2, z0 + h - t / 2), (w, t)),
            "g": ((x + w / 2, z0 + h / 2), (w, t)),
            "d": ((x + w / 2, z0 + t / 2), (w, t)),
            "f": ((x + t / 2, z0 + h * 0.75), (t, h / 2)),
            "b": ((x + w - t / 2, z0 + h * 0.75), (t, h / 2)),
            "e": ((x + t / 2, z0 + h * 0.25), (t, h / 2)),
            "c": ((x + w - t / 2, z0 + h * 0.25), (t, h / 2)),
        }
        for s in segs:
            (cx, cz), (sw, sh) = S[s]
            box((sw, depth, sh), (cx, y, cz), mat)
        x += w + gap
    return x


# ───────── bánh răng ─────────
MOD = 0.13  # mô-đun (m) — mọi bánh cùng mô-đun → ăn khớp


def gear_profile(z, phase):
    rp = MOD * z / 2
    ra = rp + MOD
    rf = rp - 1.2 * MOD
    p = 2 * math.pi / z
    out = []
    for k in range(z):
        a0 = phase + k * p
        for da, rr in ((-p / 2, rf), (-p * 0.27, rf), (-p * 0.15, ra), (p * 0.15, ra), (p * 0.27, rf)):
            out.append((a0 + da, rr))
    return out, rp, ra, rf


def gear(z, center, y0, thick, phase, mat="teal_lt", rim=0.14, spokes=5, hub_mat="steel"):
    """bánh răng mặt đứng (trục Y), răng thang; vành + nan + moay-ơ. center = (x, z) ; y0 = mặt trước"""
    prof, rp, ra, rf = gear_profile(z, phase)
    cx, cz = center
    ri = rf - rim
    tmp = bmesh.new()
    fo, fi, bo, bi = [], [], [], []
    for a, rr in prof:
        fo.append(tmp.verts.new((cx + rr * math.cos(a), y0, cz + rr * math.sin(a))))
        fi.append(tmp.verts.new((cx + ri * math.cos(a), y0, cz + ri * math.sin(a))))
        bo.append(tmp.verts.new((cx + rr * math.cos(a), y0 + thick, cz + rr * math.sin(a))))
        bi.append(tmp.verts.new((cx + ri * math.cos(a), y0 + thick, cz + ri * math.sin(a))))
    n = len(prof)
    for i in range(n):
        j = (i + 1) % n
        tmp.faces.new((fo[i], fi[i], fi[j], fo[j]))  # mặt trước (pháp tuyến −Y)
        tmp.faces.new((bo[j], bi[j], bi[i], bo[i]))
        tmp.faces.new((fo[j], bo[j], bo[i], fo[i]))  # sườn ngoài
        tmp.faces.new((fi[i], bi[i], bi[j], fi[j]))  # sườn trong
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    _merge(tmp, mat)
    # nan hoa + moay-ơ
    hub_r = max(0.12, rp * 0.22)
    for k in range(spokes):
        a = phase + k * 2 * math.pi / spokes + math.pi / spokes
        strut((cx + hub_r * 0.8 * math.cos(a), y0 + thick / 2, cz + hub_r * 0.8 * math.sin(a)), (cx + (ri + 0.02) * math.cos(a), y0 + thick / 2, cz + (ri + 0.02) * math.sin(a)), rim * 0.75, mat, h=thick * 0.8, up=(0, 1, 0))
    cyl(hub_r, thick + 0.06, (cx, y0 + thick / 2, cz), hub_mat, axis="Y", segs=16)
    cyl(hub_r * 0.45, thick + 0.12, (cx, y0 + thick / 2, cz), "yellow", axis="Y", segs=10)
    return rp


def mesh_phase(z1, ph1, z2, phi):
    """pha bánh 2 để ăn khớp với bánh 1 (răng pha ph1) theo hướng phi (tâm 1 → tâm 2)"""
    p1 = 2 * math.pi / z1
    d = ((ph1 - phi + p1 / 2) % p1) - p1 / 2
    return phi + math.pi - (z1 / z2) * d - math.pi / z2


# ───────── kích thước chính ─────────
OPEN_W, OPEN_H = 3.6, 3.95  # ô cửa
PY_X0, PY_X1 = 1.95, 3.45  # trụ (|x|)
FRONT = -0.32  # mặt trước trụ / đầu cổng
HEAD_Z0, HEAD_Z1 = 4.35, 8.4
HALL_X, HALL_Y0, HALL_Y1, HALL_Z = 3.3, 1.0, 7.4, 6.0
G1 = dict(z=20, c=(2.6, 6.75))
ROD_L = 2.3
CRANK_R = 0.85
SLIDE_X = 2.6
STACK = (-4.45, 4.2)  # ống khói (x, y)
STACK_TOP = 18.0
MAST = (4.7, 4.2)  # cẩu tháp
MAST_TOP = 13.4
BRIDGE_Z = 9.55  # đáy cầu băng tải
BELT_Z = BRIDGE_Z + 0.32  # mặt băng trên cầu
IN_BELT_Z = 0.74  # mặt băng trong xưởng
PRESS_Y = 3.4
ARM = (1.25, 4.95)

PIV = {}  # tên → (x, y, z) Blender
META = {}


# ════════════════════════ NGOÀI: lầu cổng ════════════════════════
def portal(EX):
    use(EX)
    for s in (-1, 1):
        x0, x1 = sorted((s * PY_X0, s * PY_X1))
        xo = s * PY_X1  # mép ngoài
        # bệ thép tối (vát mép) + nẹp bạc hà trên mép trước
        boxr(min(x0, x1) - 0.1 * (s < 0), max(x0, x1) + 0.1 * (s > 0), FRONT - 0.18, 1.1, 0, 0.5, "steel", bevel=0.05)
        box((PY_X1 - PY_X0 - 0.3, 0.02, 0.05), (s * (PY_X0 + PY_X1) / 2, FRONT - 0.19, 0.4), "g_mint")
        # thân trụ: khối kem, mép ngoài – trước vát lớn (prism mặt bằng)
        c = 0.28
        pts = [(s * PY_X0, FRONT), (xo - s * c, FRONT), (xo, FRONT + c), (xo, 1.0), (s * PY_X0, 1.0)]
        if s < 0:
            pts = pts[::-1]
        prism_xy(pts, 0.5, HEAD_Z0, "cream")
        # rãnh ghép ngang / dọc (thép tối mảnh, nổi 3 mm)
        for z in (1.55, 2.7, 3.55):
            boxr(min(x0, x1) + 0.02, max(x0, x1) - c, FRONT - 0.006, FRONT + 0.002, z, z + 0.025, "cream_dk")
        boxr(s * 2.95 - 0.012, s * 2.95 + 0.012, FRONT - 0.006, FRONT + 0.002, 0.5, 1.55, "cream_dk")
        # khung cửa xanh ngọc (má trong) + ray dẫn cửa cuốn (thép tối)
        boxr(min(s * PY_X0, s * (PY_X0 + 0.2)), max(s * PY_X0, s * (PY_X0 + 0.2)), FRONT - 0.05, 1.0, 0.5, HEAD_Z0, "teal", bevel=0.03)
        boxr(min(s * 1.8, s * PY_X0), max(s * 1.8, s * PY_X0), -0.14, 0.1, 0.0, HEAD_Z0, "steel")
        # đai xanh ngọc trên đỉnh trụ
        boxr(min(x0, x1) - 0.02, max(x0, x1) + 0.02, FRONT - 0.04, 1.02, HEAD_Z0 - 0.22, HEAD_Z0, "teal")
        # ống dọc mặt ngoài trụ + bích
        px = s * (PY_X1 + 0.16)
        cyl(0.09, HEAD_Z1 - 0.3, (px, 0.45, (HEAD_Z1 - 0.3) / 2), "cream_dk", segs=12)
        if LOD[0] == 0:
            for z in (0.9, 2.6, 4.3, 6.0, 7.6):
                cyl(0.125, 0.06, (px, 0.45, z), "steel", segs=12)
            for z in (1.4, 3.4, 5.4, 7.2):
                box((0.24, 0.06, 0.05), (s * (PY_X1 + 0.08), 0.45, z), "steel")
        # đèn pha dưới mái hắt, chúc xuống sân trước
        if LOD[0] == 0:
            fx = s * 1.75
            box((0.42, 0.28, 0.18), (fx, FRONT - 0.5, 4.27), "steel", r=(0.5, 0, 0), bevel=0.03)
            box((0.34, 0.02, 0.12), (fx, FRONT - 0.62, 4.2), "g_warm", r=(0.5, 0, 0))
    # ngưỡng cửa: ray dưới (thép tối) + sọc vàng / đen ở mép ray (cửa cuốn đè xuống — chỗ nguy hiểm)
    boxr(-1.8, 1.8, -0.3, 0.1, 0.0, 0.06, "steel")
    hazard_x(-1.8, 1.8, -0.306, 0.0, 0.06)
    # đầu cổng: khối kem vát hai góc trên + gờ thép tối trên đỉnh + đai xanh ngọc dưới
    cz = HEAD_Z1 - 0.25
    ch = 0.45
    prism_xz([(-PY_X1, HEAD_Z0), (PY_X1, HEAD_Z0), (PY_X1, cz - ch), (PY_X1 - ch, cz), (-PY_X1 + ch, cz), (-PY_X1, cz - ch)], FRONT, 1.0, "cream")
    boxr(-PY_X1 + ch - 0.06, PY_X1 - ch + 0.06, FRONT - 0.1, 1.08, cz, HEAD_Z1, "steel", bevel=0.05)
    for s in (-1, 1):
        strut((s * (PY_X1 + 0.02), FRONT - 0.05, cz - ch - 0.04), (s * (PY_X1 - ch + 0.04), FRONT - 0.05, cz + 0.02), 0.14, "steel", h=0.12)
        strut((s * (PY_X1 + 0.02), 1.02, cz - ch - 0.04), (s * (PY_X1 - ch + 0.04), 1.02, cz + 0.02), 0.14, "steel", h=0.12)
        boxr(min(s * (PY_X1 + 0.06), s * (PY_X1 - 0.02)), max(s * (PY_X1 + 0.06), s * (PY_X1 - 0.02)), FRONT - 0.06, 1.04, HEAD_Z0 + 0.3, cz - ch, "teal")
    # mái hắt trên cửa (thép tối, viền xanh ngọc, dải LED bạc hà dưới mép) + hai thanh treo xiên
    boxr(-2.15, 2.15, FRONT - 0.78, FRONT, 4.4, 4.56, "steel", bevel=0.03)
    boxr(-2.17, 2.17, FRONT - 0.82, FRONT - 0.72, 4.36, 4.62, "teal", bevel=0.02)
    box((3.9, 0.03, 0.03), (0, FRONT - 0.7, 4.38), "g_mint")
    for s in (-1, 1):
        strut((s * 1.95, FRONT - 0.03, 5.05), (s * 1.95, FRONT - 0.72, 4.58), 0.06, "steel_lt")
    boxr(-PY_X1 - 0.02, PY_X1 + 0.02, FRONT - 0.05, 1.02, HEAD_Z0, HEAD_Z0 + 0.32, "teal", bevel=0.02)
    for z in (5.6, 6.85):
        boxr(-PY_X1 + 0.02, PY_X1 - 0.02, FRONT - 0.006, FRONT + 0.002, z, z + 0.025, "cream_dk")
    # dầm lanh tô trên ô cửa (hộp cuốn) — sọc an toàn ở mép dưới (mép cửa cuốn ra vào)
    boxr(-1.95, 1.95, FRONT - 0.12, 0.1, OPEN_H, HEAD_Z0 + 0.02, "steel", bevel=0.03)
    hazard_x(-1.8, 1.8, FRONT - 0.127, OPEN_H + 0.02, OPEN_H + 0.12)
    # hộp đèn huy hiệu (trái): khung xanh ngọc đậm, lòng xanh đen, bánh răng + mũi tên dòng chảy phát sáng bạc hà
    sx0, sx1, sz0, sz1 = -3.15, -0.1, 4.95, 7.85
    boxr(sx0, sx1, FRONT - 0.16, FRONT, sz0, sz1, "teal_dk", bevel=0.04)
    boxr(sx0 + 0.1, sx1 - 0.1, FRONT - 0.2, FRONT - 0.15, sz0 + 0.1, sz1 - 0.1, "navy")
    ec = ((sx0 + sx1) / 2 - 0.55, (sz0 + sz1) / 2 + 0.12)
    prof, rp, ra, rf = gear_profile(12, 0.0)
    scale = 1.0 / ra * 0.95
    prism_xz([(ec[0] + rr * scale * math.cos(a), ec[1] + rr * scale * math.sin(a)) for a, rr in prof], FRONT - 0.24, FRONT - 0.2, "g_mint")
    cyl(0.5, 0.06, (ec[0], FRONT - 0.24, ec[1]), "navy", axis="Y", segs=24)
    cyl(0.2, 0.08, (ec[0], FRONT - 0.25, ec[1]), "g_mint", axis="Y", segs=16)
    # mũi tên dòng chảy (ba chữ V) bên phải bánh răng
    for k in range(3):
        x = ec[0] + 1.25 + k * 0.42
        pts = [(x - 0.14, ec[1] + 0.34), (x + 0.06, ec[1]), (x - 0.14, ec[1] - 0.34), (x - 0.02, ec[1] - 0.34), (x + 0.18, ec[1]), (x - 0.02, ec[1] + 0.34)]
        prism_xz(pts[::-1], FRONT - 0.24, FRONT - 0.2, "g_mint" if k < 2 else "g_amber")
    # mã khoang "MN-01" dưới huy hiệu (chữ stencil kem trên nền xanh đen) + vạch đèn
    seg7("MN-01", sx0 + 0.32, sz0 + 0.24, 0.42, FRONT - 0.215, "cream")
    box((sx1 - sx0 - 0.4, 0.02, 0.04), ((sx0 + sx1) / 2, FRONT - 0.215, sz1 - 0.24), "g_mint")
    # biển phụ: chữ nhỏ (khối mảnh tối) trên tấm kem đầu cổng dưới hộp đèn — "chữ in nhỏ" kiểu nhãn kỹ thuật
    if LOD[0] == 0:
        for i in range(5):
            box((0.32 + 0.25 * (i % 3), 0.01, 0.035), (-2.6 + i * 0.5, FRONT - 0.006, 4.75), "steel_lt")
    # giá đỡ cụm bánh răng: tấm thép tối sau bánh lớn + bu lông
    cyl(1.0, 0.1, (G1["c"][0], FRONT - 0.04, G1["c"][1]), "steel", axis="Y", segs=24)
    # đèn xoay hổ phách trên nóc (trái): đế + bóng phát sáng (chao xoay là bộ phận động)
    bx, bz = -2.75, HEAD_Z1
    cyl(0.2, 0.16, (bx, 0.3, bz + 0.08), "steel", segs=14)
    cyl(0.14, 0.3, (bx, 0.3, bz + 0.31), "g_amber", segs=12)
    cyl(0.17, 0.05, (bx, 0.3, bz + 0.49), "steel", segs=14)
    # cột ăng-ten + lan can thao tác trên nóc đầu cổng
    if LOD[0] == 0:
        tube((-1.6, 0.6, HEAD_Z1), (-1.6, 0.6, HEAD_Z1 + 1.4), 0.025, "steel_lt", segs=6)
        sphere(0.05, (-1.6, 0.6, HEAD_Z1 + 1.42), "g_red", segs=8, rings=6)
        for x in (-3.3, -2.2, -1.1, 0.0, 1.1):
            tube((x, 0.95, HEAD_Z1), (x, 0.95, HEAD_Z1 + 0.85), 0.025, "teal_lt", segs=6)
        box((4.5, 0.05, 0.05), (-1.1, 0.95, HEAD_Z1 + 0.85), "yellow")
        box((4.5, 0.04, 0.04), (-1.1, 0.95, HEAD_Z1 + 0.45), "teal_lt")


def portal_left_details(EX):
    use(EX)
    # quạt thông gió tròn ở trụ trái: vỏ vành xanh ngọc + lưới tối (cánh quạt là bộ phận động)
    fx, fz = -2.62, 3.05
    cyl(0.56, 0.1, (fx, FRONT - 0.05, fz), "teal", axis="Y", segs=24, bevel=0.02)
    cyl(0.47, 0.06, (fx, FRONT - 0.08, fz), "black", axis="Y", segs=24)
    if LOD[0] == 0:
        for k in range(4):
            a = k * math.pi / 4
            strut((fx - 0.47 * math.cos(a), FRONT - 0.17, fz - 0.47 * math.sin(a)), (fx + 0.47 * math.cos(a), FRONT - 0.17, fz + 0.47 * math.sin(a)), 0.02, "steel_lt")
    # mã số lớn "01" (stencil xanh ngọc) dưới quạt
    seg7("01", -3.12, 1.0, 0.7, FRONT - 0.006, "teal", depth=0.015, gap=0.08)
    # bảng nhãn cảnh báo nhỏ
    if LOD[0] == 0:
        box((0.36, 0.015, 0.22), (-2.25, FRONT - 0.008, 2.05), "yellow")
        prism_xz([(-2.25, 2.13), (-2.36, 1.97), (-2.14, 1.97)], FRONT - 0.02, FRONT - 0.014, "black")


def portal_right_details(EX):
    use(EX)
    # xi-lanh pít-tông dọc trụ phải (cơ cấu tay quay – con trượt nối bánh răng lớn)
    cyl(0.17, 1.95, (SLIDE_X, FRONT - 0.2, 2.55), "teal", segs=16, bevel=0.015)
    for z in (1.6, 3.5):
        cyl(0.21, 0.1, (SLIDE_X, FRONT - 0.2, z), "steel", segs=16)
    box((0.5, 0.18, 0.08), (SLIDE_X, FRONT - 0.09, 1.62), "steel")
    box((0.5, 0.18, 0.08), (SLIDE_X, FRONT - 0.09, 3.48), "steel")
    # ray dẫn con trượt (hai thanh đứng thép tối) z 3.55 … 5.55
    for dx in (-0.2, 0.2):
        boxr(SLIDE_X + dx - 0.035, SLIDE_X + dx + 0.035, FRONT - 0.36, FRONT, 3.55, 5.6, "steel")
    # ống dầu thuỷ lực từ xi-lanh xuống bệ
    if LOD[0] == 0:
        tube((SLIDE_X + 0.18, FRONT - 0.2, 1.7), (SLIDE_X + 0.55, FRONT - 0.2, 1.2), 0.03, "black", segs=6)
        tube((SLIDE_X + 0.55, FRONT - 0.2, 1.2), (SLIDE_X + 0.55, FRONT - 0.2, 0.5), 0.03, "black", segs=6)
    # bảng điều khiển nhỏ: màn hình bạc hà + nút
    boxr(2.05, 2.5, FRONT - 0.08, FRONT, 1.05, 1.45, "steel", bevel=0.015)
    boxr(2.1, 2.45, FRONT - 0.09, FRONT - 0.07, 1.2, 1.4, "g_screen")
    if LOD[0] == 0:
        cyl(0.03, 0.03, (2.17, FRONT - 0.095, 1.11), "g_amber", axis="Y", segs=8)
        cyl(0.03, 0.03, (2.27, FRONT - 0.095, 1.11), "g_mint", axis="Y", segs=8)
    # dải đèn bạc hà dọc
    box((0.05, 0.02, 1.9), (3.18, FRONT - 0.006, 2.5), "g_mint")


def crank_parts():
    """bánh răng + tay quay + thanh truyền + con trượt (động)"""
    zA = G1["z"]
    cA = G1["c"]
    yF = FRONT - 0.2  # mặt trước bánh răng
    phA = 0.0
    # bánh B (10 răng) phía trên – trái, nhô khỏi nóc (hình bóng răng)
    zB, zC = 10, 8
    dirB = math.radians(122)
    dirC = math.radians(214)
    rpA = MOD * zA / 2
    cB = (cA[0] + (rpA + MOD * zB / 2) * math.cos(dirB), cA[1] + (rpA + MOD * zB / 2) * math.sin(dirB))
    cC = (cA[0] + (rpA + MOD * zC / 2) * math.cos(dirC), cA[1] + (rpA + MOD * zC / 2) * math.sin(dirC))
    phB = mesh_phase(zA, phA, zB, dirB)
    phC = mesh_phase(zA, phA, zC, dirC)
    pivot("gearA", (cA[0], yF, cA[1]))
    gear(zA, cA, yF, 0.14, phA, mat="teal_lt", rim=0.16, spokes=6)
    # chốt tay quay (vàng) ở bán kính CRANK_R, góc 0
    cyl(0.1, 0.2, (cA[0] + CRANK_R, yF - 0.1, cA[1]), "yellow", axis="Y", segs=12)
    pivot("gearB", (cB[0], yF + 0.03, cB[1]))
    gear(zB, cB, yF + 0.03, 0.12, phB, mat="teal", rim=0.1, spokes=4)
    pivot("gearC", (cC[0], yF + 0.03, cC[1]))
    gear(zC, cC, yF + 0.03, 0.12, phC, mat="cream_dk", rim=0.09, spokes=4)
    # trục / ổ bánh (tĩnh) phía sau mỗi bánh
    use(L1 if LOD[0] else EXT)
    for c in (cA, cB, cC):
        cyl(0.18, 0.3, (c[0], FRONT - 0.12, c[1]), "steel", axis="Y", segs=14)
    # con trượt: khối dẫn + cần pít-tông dài xuống xi-lanh. Vị trí nghỉ: góc tay quay 0
    zs = slide_z(0.0)
    pivot("slide", (SLIDE_X, FRONT - 0.42, zs))
    boxr(SLIDE_X - 0.26, SLIDE_X + 0.26, FRONT - 0.5, FRONT - 0.3, zs - 0.16, zs + 0.16, "steel_lt", bevel=0.02)
    cyl(0.07, 0.16, (SLIDE_X, FRONT - 0.52, zs), "yellow", axis="Y", segs=10)
    cyl(0.075, 1.95, (SLIDE_X, FRONT - 0.2, zs - 0.16 - 0.95), "chrome", segs=12)
    # thanh truyền: gốc ở chốt con trượt, dựng dọc +Z dài ROD_L (code quay quanh trục Z three)
    pivot("rod", (SLIDE_X, FRONT - 0.6, zs))
    boxr(SLIDE_X - 0.07, SLIDE_X + 0.07, FRONT - 0.64, FRONT - 0.56, zs, zs + ROD_L, "cream", bevel=0.02)
    cyl(0.12, 0.1, (SLIDE_X, FRONT - 0.6, zs), "steel", axis="Y", segs=12)
    cyl(0.12, 0.1, (SLIDE_X, FRONT - 0.6, zs + ROD_L), "steel", axis="Y", segs=12)
    META.update(
        gearA=dict(z=zA, c=cA), gearB=dict(z=zB, c=cB), gearC=dict(z=zC, c=cC), crankR=CRANK_R, rodL=ROD_L, slideX=SLIDE_X, module=MOD
    )


def slide_z(theta):
    px = G1["c"][0] + CRANK_R * math.cos(theta)
    pz = G1["c"][1] + CRANK_R * math.sin(theta)
    return pz - math.sqrt(ROD_L**2 - (px - SLIDE_X) ** 2)


def fan_part():
    fx, fz = -2.62, 3.05
    pivot("fan", (fx, FRONT - 0.12, fz))
    cyl(0.1, 0.1, (fx, FRONT - 0.12, fz), "steel_lt", axis="Y", segs=12)
    for k in range(5):
        a = k * 2 * math.pi / 5
        pts = []
        for t in range(5):
            r = 0.1 + 0.34 * t / 4
            aa = a + 0.55 * t / 4
            pts.append((fx + r * math.cos(aa - 0.22), fz + r * math.sin(aa - 0.22)))
        for t in range(4, -1, -1):
            r = 0.1 + 0.34 * t / 4
            aa = a + 0.55 * t / 4
            pts.append((fx + r * math.cos(aa + 0.18), fz + r * math.sin(aa + 0.18)))
        prism_xz(pts, FRONT - 0.15, FRONT - 0.11, "cream_lt")


def beacon_part():
    bx, bz = -2.75, HEAD_Z1
    pivot("beacon", (bx, 0.3, bz + 0.31))
    # chao phản xạ nửa trụ tối quanh bóng (quay → tia sáng quét)
    tmp_pts = []
    n = 8
    for k in range(n + 1):
        a = math.pi * k / n
        tmp_pts.append((0.175 * math.cos(a), 0.175 * math.sin(a)))
    for k in range(n):
        a0, a1 = math.pi * k / n, math.pi * (k + 1) / n
        x0, y0 = bx + 0.175 * math.cos(a0), 0.3 + 0.175 * math.sin(a0)
        x1, y1 = bx + 0.175 * math.cos(a1), 0.3 + 0.175 * math.sin(a1)
        strut((x0, y0, bz + 0.31), (x1, y1, bz + 0.31), 0.02, "steel", h=0.3)


def shutter_part():
    """cửa cuốn đóng: nan ngang kem, thanh đáy xanh ngọc + sọc an toàn, chữ V dòng chảy lớn sơn giữa"""
    pivot("shutter", (0, -0.03, 0))
    x0, x1 = -1.82, 1.82
    z0, z1 = 0.06, OPEN_H + 0.1
    n = 22
    for k in range(n):
        za = z0 + 0.22 + (z1 - z0 - 0.22) * k / n
        zb = z0 + 0.22 + (z1 - z0 - 0.22) * (k + 1) / n
        # nan có gờ (hai mặt nghiêng nhẹ tạo rãnh ngang)
        boxr(x0, x1, -0.06, 0.0, za + 0.008, zb - 0.008, "cream_lt" if k % 2 == 0 else "cream")
    # thanh đáy
    boxr(x0, x1, -0.1, 0.02, z0, z0 + 0.22, "teal", bevel=0.02)
    hazard_x(x0 + 0.02, x1 - 0.02, -0.106, z0 + 0.02, z0 + 0.12)
    # chữ V dòng chảy lớn (xanh ngọc đậm) — hướng vào trong
    for k, zc in enumerate((1.55, 2.2)):
        pts = [(-0.75, zc - 0.4), (0.0, zc + 0.05), (0.75, zc - 0.4), (0.75, zc - 0.15), (0.0, zc + 0.3), (-0.75, zc - 0.15)]
        prism_xz(pts, -0.075, -0.06, "teal" if k == 0 else "teal_lt")
    # tay nắm + mã cửa
    boxr(-0.25, 0.25, -0.12, -0.06, 0.45, 0.55, "steel")
    seg7("A1", 0.95, 3.25, 0.34, -0.066, "teal", depth=0.008)


# ════════════════════════ NGOÀI: nhà xưởng + sàn công-xôn + ống khói + cẩu + cầu ════════════════════════
def hall_shell(EX):
    use(EX)
    x = HALL_X
    y0, y1 = HALL_Y0, HALL_Y1
    # sàn công-xôn (bê tông viền thép) thò ra ngoài mép đảo
    boxr(-5.5, 6.4, 0.55, 8.3, -0.5, -0.02, "concrete", bevel=0.04)
    boxr(-5.55, 6.45, 0.5, 8.35, -0.62, -0.45, "steel")
    # dầm chéo đỡ sàn cắm vào vách đá dưới mép đảo
    for xx in (-4.6, -1.5, 1.5, 4.6):
        strut((xx, 8.0, -0.55), (xx, 1.2, -5.6), 0.32, "steel", h=0.22)
        strut((xx, 4.6, -0.55), (xx, 1.0, -3.4), 0.24, "teal_dk", h=0.18)
    for yy in (8.0, 4.6):
        boxr(-4.7, 4.7, yy - 0.12, yy + 0.12, -0.75, -0.55, "steel")
    # lan can mép sàn (sau + hai bên)
    if LOD[0] == 0:
        for xx in [(-5.4 + i * 1.18) for i in range(11)]:
            tube((xx, 8.2, 0.0), (xx, 8.2, 1.05), 0.03, "teal_lt", segs=6)
        box((11.8, 0.05, 0.05), (0.45, 8.2, 1.05), "yellow")
        box((11.8, 0.04, 0.04), (0.45, 8.2, 0.55), "teal_lt")
        for sx in (-5.45, 6.35):
            for yy in (2.2, 3.8, 5.4, 7.0):
                tube((sx, yy, 0.0), (sx, yy, 1.05), 0.03, "teal_lt", segs=6)
            box((0.05, 6.2, 0.05), (sx, 5.1, 1.05), "yellow")
    # tường: chân thép tối, tấm kem, cột xanh ngọc mỗi 1,6 m, dải cửa sổ mái sáng ấm
    for s in (-1, 1):
        boxr(min(s * x, s * (x - 0.2)), max(s * x, s * (x - 0.2)), y0, y1, -0.5, 0.7, "steel")
        boxr(min(s * x, s * (x - 0.2)), max(s * x, s * (x - 0.2)), y0, y1, 0.7, 4.3, "cream")
        boxr(min(s * x, s * (x - 0.2)), max(s * x, s * (x - 0.2)), y0, y1, 4.9, HALL_Z, "cream")
        boxr(min(s * x, s * (x - 0.16)), max(s * x, s * (x - 0.16)), y0, y1, 4.3, 4.9, "g_warm")
        for yy in (y0 + 0.15, 2.6, 4.2, 5.8, y1 - 0.15):
            boxr(min(s * (x + 0.1), s * (x - 0.1)), max(s * (x + 0.1), s * (x - 0.1)), yy - 0.15, yy + 0.15, -0.5, HALL_Z + 0.1, "teal", bevel=0.02)
        for z in (2.5,):
            boxr(min(s * (x + 0.006), s * x), max(s * (x + 0.006), s * x), y0, y1, z, z + 0.025, "cream_dk")
    # tường sau: kem + cửa cuối xưởng (nhìn từ ngoài: cửa cuốn đóng)
    boxr(-x, x, y1 - 0.2, y1, -0.5, HALL_Z, "cream")
    boxr(-x, x, y1 - 0.2, y1 + 0.02, -0.5, 0.7, "steel")
    boxr(-1.7, 1.7, y1, y1 + 0.08, 0.0, 3.7, "cream_dk")
    # mái dốc nhẹ + mái chồng thông gió dọc nóc
    rz = HALL_Z
    pts = [(-x - 0.25, rz), (x + 0.25, rz), (x + 0.25, rz + 0.12), (0, rz + 0.62), (-x - 0.25, rz + 0.12)]
    prism_xz(pts, y0 - 0.1, y1 + 0.15, "teal_dk")
    boxr(-0.7, 0.7, y0 + 0.6, y1 - 0.6, rz + 0.5, rz + 0.95, "steel")
    boxr(-0.72, 0.72, y0 + 0.58, y1 - 0.58, rz + 0.95, rz + 1.02, "teal_dk")
    if LOD[0] == 0:
        for yy in [y0 + 0.9 + i * 0.5 for i in range(11)]:
            boxr(-0.71, 0.71, yy, yy + 0.06, rz + 0.6, rz + 0.9, "black")
    # máy thông gió trên mái (vỏ tròn, cánh quạt là bộ phận động)
    cyl(0.62, 0.5, (-1.9, 5.6, rz + 0.55), "cream", segs=20, bevel=0.02)
    cyl(0.52, 0.06, (-1.9, 5.6, rz + 0.82), "black", segs=20)
    # cột ra-đa ở góc sau phải mái
    cyl(0.12, 1.6, (2.4, 6.6, rz + 0.8 + 0.3), "steel", segs=10)
    box((0.5, 0.5, 0.2), (2.4, 6.6, rz + 0.45), "steel")


def radar_parts():
    rz = HALL_Z + 1.9
    pivot("radar", (2.4, 6.6, rz))
    cyl(0.16, 0.18, (2.4, 6.6, rz + 0.05), "teal", segs=12)
    # đĩa: chảo nông nghiêng (nón cụt) + cần thu
    tmp = bmesh.new()
    bmesh.ops.create_cone(tmp, cap_ends=True, cap_tris=False, segments=16 if LOD[0] == 0 else 8, radius1=0.12, radius2=0.62, depth=0.22)
    bmesh.ops.transform(tmp, matrix=Matrix.Translation((2.4, 6.6 - 0.18, rz + 0.45)) @ Matrix.Rotation(math.radians(70), 4, "X"), verts=tmp.verts)
    _merge(tmp, "cream_lt")
    tube((2.4, 6.6 - 0.2, rz + 0.45), (2.4, 6.6 - 0.7, rz + 0.62), 0.02, "steel", segs=6)
    sphere(0.05, (2.4, 6.6 - 0.72, rz + 0.63), "g_mint", segs=8, rings=6)


def roof_fan_part():
    rz = HALL_Z
    pivot("rfan", (-1.9, 5.6, rz + 0.86))
    for k in range(4):
        a = k * math.pi / 2
        strut((-1.9, 5.6, rz + 0.86), (-1.9 + 0.48 * math.cos(a), 5.6 + 0.48 * math.sin(a), rz + 0.86), 0.16, "steel_lt", h=0.03)


def stack(EX):
    use(EX)
    sx, sy = STACK
    # nhà chân ống khói (thép tối) + cửa
    boxr(sx - 0.95, sx + 0.95, sy - 0.95, sy + 0.95, -0.5, 2.0, "steel", bevel=0.05)
    boxr(sx - 1.0, sx + 1.0, sy - 1.0, sy + 1.0, 2.0, 2.2, "teal", bevel=0.03)
    boxr(sx - 0.4, sx + 0.4, sy - 0.97, sy - 0.94, 0.0, 1.5, "teal_dk")
    # thân ống thon dần, ốp kem, đai xanh ngọc, vòng đèn bạc hà
    cyl(0.62, STACK_TOP - 2.2, (sx, sy, 2.2 + (STACK_TOP - 2.2) / 2), "cream", segs=20, r2=0.48)
    for z in (4.5, 7.6, 10.7, 13.4, 16.2):
        r = 0.62 - (0.62 - 0.48) * (z - 2.2) / (STACK_TOP - 2.2)
        cyl(r + 0.05, 0.32, (sx, sy, z), "teal", segs=20)
        if z in (7.6, 16.2):
            cyl(r + 0.055, 0.06, (sx, sy, z), "g_mint", segs=20)
    # sọc an toàn ở đỉnh (vùng nóng / cao — chỉ dải đỏ trắng? dùng đai vàng / đen cho đồng bộ bảng màu)
    for k in range(4):
        cyl(0.5, 0.12, (sx, sy, STACK_TOP - 0.55 + k * 0.12), "yellow" if k % 2 == 0 else "black", segs=20)
    cyl(0.56, 0.18, (sx, sy, STACK_TOP + 0.05), "steel", segs=20)
    cyl(0.4, 0.2, (sx, sy, STACK_TOP + 0.1), "black", segs=16)
    # sàn thao tác vòng + lan can
    pz = 14.6
    cyl(1.05, 0.1, (sx, sy, pz), "steel", segs=20)
    if LOD[0] == 0:
        for k in range(10):
            a = k * 2 * math.pi / 10
            tube((sx + 1.0 * math.cos(a), sy + 1.0 * math.sin(a), pz), (sx + 1.0 * math.cos(a), sy + 1.0 * math.sin(a), pz + 0.9), 0.025, "teal_lt", segs=5)
        for k in range(10):
            a0, a1 = k * 2 * math.pi / 10, (k + 1) * 2 * math.pi / 10
            strut((sx + math.cos(a0), sy + math.sin(a0), pz + 0.9), (sx + math.cos(a1), sy + math.sin(a1), pz + 0.9), 0.04, "yellow")
        # thang dọc mặt trước ống
        for dx in (-0.16, 0.16):
            tube((sx + dx, sy - 0.66, 2.2), (sx + dx, sy - 0.56, pz), 0.022, "steel", segs=5)
        z = 2.5
        while z < pz:
            r = 0.62 - (0.62 - 0.48) * (z - 2.2) / (STACK_TOP - 2.2)
            box((0.34, 0.03, 0.03), (sx, sy - r - 0.08, z), "steel")
            z += 0.55
    # công-xôn đỡ cầu băng tải
    boxr(sx + 0.4, sx + 0.95, sy - 0.6, sy + 0.6, BRIDGE_Z - 0.35, BRIDGE_Z, "steel", bevel=0.03)
    strut((sx + 0.5, sy, BRIDGE_Z - 0.3), (sx + 0.5, sy, BRIDGE_Z - 1.4), 0.12, "steel")


def stack_blink():
    use(BLINK)
    sx, sy = STACK
    sphere(0.14, (sx, sy, STACK_TOP + 0.32), "g_red", segs=10, rings=6)
    # đèn đỏ đỉnh cẩu (cũng chớp)
    sphere(0.12, (MAST[0], MAST[1], MAST_TOP + 2.75), "g_red", segs=10, rings=6)


def crane(EX):
    use(EX)
    mx, my = MAST
    w = 0.95
    # bệ móng
    boxr(mx - 1.0, mx + 1.0, my - 1.0, my + 1.0, -0.5, 0.35, "concrete", bevel=0.05)
    hazard_bands = LOD[0] == 0
    if hazard_bands:
        for k in range(10):
            xx = mx - 1.0 + 0.2 * k + 0.1
            box((0.2, 0.012, 0.12), (xx, my - 1.006, 0.25), "yellow" if k % 2 == 0 else "black")
    # thân cột giàn
    c = w / 2
    cs = [(mx - c, my - c), (mx + c, my - c), (mx + c, my + c), (mx - c, my + c)]
    z0, z1 = 0.35, MAST_TOP
    if LOD[0] == 0:
        for x, y in cs:
            strut((x, y, z0), (x, y, z1), 0.11, "teal")
        n = 11
        lv = [z0 + (z1 - z0) * i / n for i in range(n + 1)]
        for i in range(n):
            for j in range(4):
                a, b = cs[j], cs[(j + 1) % 4]
                strut((a[0], a[1], lv[i]), (b[0], b[1], lv[i]), 0.06, "teal_dk")
                if (i + j) % 2 == 0:
                    strut((a[0], a[1], lv[i]), (b[0], b[1], lv[i + 1]), 0.05, "teal_lt")
                else:
                    strut((b[0], b[1], lv[i]), (a[0], a[1], lv[i + 1]), 0.05, "teal_lt")
    else:
        boxr(mx - c, mx + c, my - c, my + c, z0, z1, "teal")
    # mâm quay
    cyl(0.75, 0.25, (mx, my, MAST_TOP + 0.12), "steel", segs=20)
    # giá đỡ cầu băng tải trên thân cột
    boxr(mx - c - 0.6, mx - c, my - 0.6, my + 0.6, BRIDGE_Z - 0.35, BRIDGE_Z, "steel", bevel=0.03)


def crane_top():
    """phần quay (cần + đối trọng + cabin) và xe con (con của slew)"""
    mx, my = MAST
    zt = MAST_TOP + 0.25
    pivot("slew", (mx, my, zt))
    # cabin
    boxr(mx - 0.7, mx + 0.2, my - 1.35, my - 0.45, zt, zt + 1.0, "cream", bevel=0.05)
    boxr(mx - 0.66, mx + 0.16, my - 1.37, my - 1.3, zt + 0.45, zt + 0.88, "glass")
    boxr(mx - 0.72, mx + 0.22, my - 1.37, my - 0.43, zt + 0.95, zt + 1.05, "teal_dk")
    # khung chóp (chữ A)
    apex = (mx, my, zt + 2.5)
    for dx, dy in ((-0.45, -0.45), (0.45, -0.45), (0.45, 0.45), (-0.45, 0.45)):
        strut((mx + dx, my + dy, zt), apex, 0.1, "teal")
    # cần ngang (+X): giàn tam giác — hai biên dưới + một biên trên
    L = 7.8
    jz = zt + 0.35
    if LOD[0] == 0:
        for dy in (-0.32, 0.32):
            strut((mx, my + dy, jz), (mx + L, my + dy, jz), 0.09, "yellow")
        strut((mx, my, jz + 0.65), (mx + L - 0.3, my, jz + 0.1), 0.08, "yellow")
        n = 10
        for i in range(n):
            xa = mx + L * i / n
            xb = mx + L * (i + 1) / n
            ta = jz + 0.65 - 0.55 * i / n
            tb = jz + 0.65 - 0.55 * (i + 1) / n
            for dy in (-0.32, 0.32):
                strut((xa, my + dy, jz), (xb, my, tb), 0.04, "yellow")
            strut((xb, my - 0.32, jz), (xb, my + 0.32, jz), 0.04, "steel")
    else:
        boxr(mx, mx + L, my - 0.32, my + 0.32, jz - 0.05, jz + 0.4, "yellow")
    # đối trọng (−X)
    Lc = 3.0
    boxr(mx - Lc, mx - 0.4, my - 0.4, my + 0.4, jz - 0.08, jz + 0.12, "steel")
    for k in range(3):
        boxr(mx - Lc + k * 0.55, mx - Lc + k * 0.55 + 0.5, my - 0.42, my + 0.42, jz + 0.12, jz + 0.95, "concrete", bevel=0.03)
    # dây néo chóp → mút cần, chóp → đuôi đối trọng
    strut(apex, (mx + L * 0.62, my, jz + 0.35), 0.035, "steel")
    strut(apex, (mx + L - 0.3, my, jz + 0.12), 0.035, "steel")
    strut(apex, (mx - Lc + 0.3, my, jz + 0.12), 0.035, "steel")
    # xe con + móc + kiện treo
    tx = mx + 4.2
    pivot("trolley", (tx, my, jz))
    boxr(tx - 0.3, tx + 0.3, my - 0.38, my + 0.38, jz - 0.22, jz - 0.04, "steel_lt", bevel=0.03)
    for dx in (-0.06, 0.06):
        tube((tx + dx, my, jz - 0.22), (tx + dx, my, jz - 2.85), 0.012, "black", segs=4)
    boxr(tx - 0.16, tx + 0.16, my - 0.1, my + 0.1, jz - 3.05, jz - 2.85, "yellow", bevel=0.02)
    # kiện treo (công-te-nơ nhỏ cam) + dây treo
    for dx in (-0.35, 0.35):
        strut((tx, my, jz - 3.05), (tx + dx, my, jz - 3.55), 0.02, "black")
    boxr(tx - 0.55, tx + 0.55, my - 0.38, my + 0.38, jz - 4.3, jz - 3.55, "orange", bevel=0.03)
    if LOD[0] == 0:
        for k in range(5):
            boxr(tx - 0.45 + k * 0.22, tx - 0.42 + k * 0.22, my - 0.39, my + 0.39, jz - 4.25, jz - 3.6, "wood_dk")
    META.update(jibL=L, trolleyX0=tx - mx, jibZ=jz)


def bridge(EX):
    """cầu băng tải trên cao nối ống khói ↔ cột cẩu (kiện hàng do code chạy trên BELT_Z)"""
    use(EX)
    x0 = STACK[0] + 0.95
    x1 = MAST[0] - 0.95 / 2 - 0.6
    y = STACK[1]
    z0 = BRIDGE_Z
    h = 0.95
    d = 0.5
    # biên dưới / trên (hai mặt), thanh xiên Warren, sàn
    for dy in (-d, d):
        strut((x0, y + dy, z0), (x1, y + dy, z0), 0.12, "teal_dk")
        strut((x0, y + dy, z0 + h), (x1, y + dy, z0 + h), 0.1, "teal_dk")
        if LOD[0] == 0:
            n = 12
            for i in range(n):
                xa = x0 + (x1 - x0) * i / n
                xb = x0 + (x1 - x0) * (i + 1) / n
                if i % 2 == 0:
                    strut((xa, y + dy, z0), (xb, y + dy, z0 + h), 0.06, "teal_lt")
                else:
                    strut((xa, y + dy, z0 + h), (xb, y + dy, z0), 0.06, "teal_lt")
    boxr(x0, x1, y - d, y + d, z0 - 0.04, z0 + 0.06, "steel")
    # khung băng + mặt băng
    boxr(x0, x1, y - 0.3, y - 0.24, z0 + 0.06, BELT_Z + 0.06, "steel")
    boxr(x0, x1, y + 0.24, y + 0.3, z0 + 0.06, BELT_Z + 0.06, "steel")
    boxr(x0, x1, y - 0.24, y + 0.24, BELT_Z - 0.04, BELT_Z, "rubber")
    # mái che mảnh (tấm kem trên đỉnh) + dải đèn bạc hà dưới mép trước
    boxr(x0 - 0.1, x1 + 0.1, y - d - 0.08, y + d + 0.08, z0 + h + 0.05, z0 + h + 0.12, "cream", bevel=0.02)
    box((x1 - x0 - 0.4, 0.02, 0.04), ((x0 + x1) / 2, y - d - 0.08, z0 + h + 0.02), "g_mint")
    # nhãn mã tuyến trên mặt trước giữa cầu
    boxr(0.2, 1.8, y - d - 0.1, y - d - 0.06, z0 + 0.25, z0 + 0.7, "teal_dk")
    seg7("B-2", 0.35, z0 + 0.32, 0.3, y - d - 0.105, "cream", depth=0.01)
    META.update(bridge=dict(x0=x0, x1=x1, y=y, beltZ=BELT_Z))


def props(EX):
    use(EX)

    def crate(s, loc, r=0.0, mat="wood"):
        box((s, s, s * 0.9), loc, mat, r=(0, 0, r), bevel=0.03)
        if LOD[0] == 0:
            for dz in (-s * 0.28, s * 0.28):
                box((s * 1.02, s * 1.02, s * 0.08), (loc[0], loc[1], loc[2] + dz), "wood_dk", r=(0, 0, r))

    # trái: kiện gỗ chồng + pallet
    boxr(-4.85, -3.75, -0.5, 0.25, 0.0, 0.08, "wood_dk")
    crate(0.62, (-4.25, -0.12, 0.08 + 0.28), 0.1)
    crate(0.5, (-4.7, 0.0, 0.08 + 0.23), -0.2)
    crate(0.46, (-4.3, -0.1, 0.08 + 0.56 + 0.2), 0.35, "orange")
    # phải: phuy kem + tủ điện xanh ngọc có đèn
    for x, y in ((4.8, -0.12), (5.25, 0.2)):
        cyl(0.26, 0.82, (x, y, 0.41), "cream", segs=16)
        if LOD[0] == 0:
            for z in (0.18, 0.64):
                cyl(0.272, 0.05, (x, y, z), "steel", segs=16)
    boxr(3.7, 4.4, -0.3, 0.2, 0.0, 1.5, "teal", bevel=0.04)
    boxr(3.8, 4.3, -0.32, -0.29, 0.9, 1.3, "g_screen")
    if LOD[0] == 0:
        for i, m in enumerate(("g_mint", "g_amber", "g_mint")):
            cyl(0.035, 0.03, (3.9 + i * 0.15, -0.32, 0.75), m, axis="Y", segs=8)
    # sân trước: tấm thép tối mỏng + vệt đèn dẫn bạc hà hai bên + chữ V sơn vàng chỉ vào cửa
    boxr(-2.5, 2.5, -3.4, FRONT - 0.18, 0.0, 0.02, "steel")
    for s in (-1, 1):
        boxr(s * 2.38 - 0.04, s * 2.38 + 0.04, -3.3, FRONT - 0.2, 0.02, 0.03, "g_mint")
    for k in range(3):
        yc = -2.7 + k * 0.7
        pts = [(-0.8, yc - 0.3), (0.0, yc + 0.2), (0.8, yc - 0.3), (0.8, yc - 0.08), (0.0, yc + 0.42), (-0.8, yc - 0.08)]
        prism_xy(pts[::-1], 0.02, 0.026, "yellow" if k < 2 else "cream")


# ════════════════════════ TRONG: xưởng (chỉ thấy qua ô cửa) ════════════════════════
IX = 3.08  # mặt trong tường
IY0, IY1 = 0.1, 6.95
IZ = 5.75


def inside(IN):
    use(IN)
    # khe tường cổng (má trong ô cửa) + trần khe + sàn khe có sọc ray cửa
    for s in (-1, 1):
        # má ô cửa sáng (kem nhạt) + gờ xanh ngọc ở mép trong + vạch LED bạc hà dọc — nhìn chéo vẫn thấy "lối vào sáng"
        grid_wall_x(s * 1.8, IY0, HALL_Y0 - 0.12, 0.0, OPEN_H, "cream_lt", step=0.45, facing=-s)
        grid_wall_x(s * 1.8, HALL_Y0 - 0.12, HALL_Y0, 0.0, OPEN_H, "teal", step=1.0, facing=-s)
        grid_wall_x(s * 1.79, 0.42, 0.47, 0.25, OPEN_H - 0.25, "g_mint", step=1.0, facing=-s)
    grid_plane(-1.8, 1.8, IY0, HALL_Y0, OPEN_H, "steel", step=0.6, normal_up=False)
    grid_plane(-1.8, 1.8, IY0, HALL_Y0, 0.0, "floor_dk", step=0.45)
    hazard_floor(-1.8, 1.8, 0.15, 0.33, 0.0)
    # mặt trong tường trước (quanh ô cửa)
    grid_wall_y(HALL_Y0, -IX, -1.8, 0.0, IZ, "cream", step=0.7, facing=1)
    grid_wall_y(HALL_Y0, 1.8, IX, 0.0, IZ, "cream", step=0.7, facing=1)
    grid_wall_y(HALL_Y0, -1.8, 1.8, OPEN_H, IZ, "cream", step=0.7, facing=1)
    # sàn xưởng + nền ô kẻ
    grid_plane(-IX, IX, HALL_Y0, IY1, 0.0, "floor", step=0.6)
    # đường kẻ làn vàng song song băng + vạch ngang ô sàn sẫm
    for s in (-1, 1):
        boxr(s * 1.05 - 0.04, s * 1.05 + 0.04, HALL_Y0 + 0.1, IY1 - 0.1, 0.0, 0.006, "yellow")
    for yy in (2.6, 4.2, 5.8):
        boxr(-IX, -1.15, yy - 0.015, yy + 0.015, 0.0, 0.005, "floor_dk")
        boxr(1.15, IX, yy - 0.015, yy + 0.015, 0.0, 0.005, "floor_dk")
    # vùng nguy hiểm quanh máy dập: sọc chéo vàng / đen trên sàn hai bên băng
    for s in (-1, 1):
        hazard_floor(min(s * 0.44, s * 0.95), max(s * 0.44, s * 0.95), PRESS_Y - 0.45, PRESS_Y + 0.45, 0.0, n=4)
    # tường hai bên: chân xanh ngọc đậm, tấm kem, cột xanh ngọc, dải LED bạc hà, cửa sổ mái sáng trời
    for s in (-1, 1):
        f = -s
        grid_wall_x(s * IX, HALL_Y0, IY1, 0.0, 1.0, "teal_dk", step=0.75, facing=f)
        grid_wall_x(s * IX, HALL_Y0, IY1, 1.0, 4.3, "cream", step=0.75, facing=f)
        grid_wall_x(s * (IX - 0.02), HALL_Y0, IY1, 4.3, 4.9, "g_sky", step=1.2, facing=f)
        grid_wall_x(s * IX, HALL_Y0, IY1, 4.9, IZ, "cream", step=0.75, facing=f)
        boxr(min(s * IX, s * (IX - 0.04)), max(s * IX, s * (IX - 0.04)), HALL_Y0, IY1, 2.55, 2.6, "g_mint")
        for yy in (2.6, 4.2, 5.8):
            boxr(min(s * IX, s * (IX - 0.16)), max(s * IX, s * (IX - 0.16)), yy - 0.15, yy + 0.15, 0.0, IZ, "teal")
        # ray cẩu trục dọc tường
        boxr(min(s * (IX - 0.16), s * (IX - 0.42)), max(s * (IX - 0.16), s * (IX - 0.42)), HALL_Y0, IY1, 4.5, 4.7, "steel")
        # ống dọc tường
        tube((s * (IX - 0.12), HALL_Y0, 3.6), (s * (IX - 0.12), IY1, 3.6), 0.08, "cream_dk", segs=8)
        tube((s * (IX - 0.12), HALL_Y0, 3.85), (s * (IX - 0.12), IY1, 3.85), 0.05, "teal_lt", segs=8)
    # tường cuối + cửa lớn sáng trời (biển, mây) + khung xanh ngọc + biển "MN" phía trên
    grid_wall_y(IY1, -IX, -1.65, 0.0, IZ, "cream", step=0.7)
    grid_wall_y(IY1, 1.65, IX, 0.0, IZ, "cream", step=0.7)
    grid_wall_y(IY1, -1.65, 1.65, 3.6, IZ, "cream", step=0.7)
    grid_wall_y(IY1 + 0.2, -1.65, 1.65, 0.0, 1.18, "g_sky", step=0.6)
    grid_wall_y(IY1 + 0.2, -1.65, 1.65, 1.18, 1.3, "g_sky", step=0.6)
    grid_wall_y(IY1 + 0.2, -1.65, 1.65, 1.3, 3.6, "g_sky", step=0.6)
    grid_plane(-1.65, 1.65, IY1, IY1 + 0.2, 0.0, "floor_dk", step=0.6)
    for s in (-1, 1):
        boxr(min(s * 1.65, s * 1.85), max(s * 1.65, s * 1.85), IY1 - 0.1, IY1 + 0.25, 0.0, 3.8, "teal")
    boxr(-1.85, 1.85, IY1 - 0.1, IY1 + 0.25, 3.6, 3.8, "teal")
    hazard_x(-1.65, 1.65, IY1 - 0.105, 3.6, 3.7)
    boxr(-1.1, 1.1, IY1 - 0.08, IY1, 4.2, 5.1, "navy")
    seg7("MN", -0.85, 4.38, 0.55, IY1 - 0.09, "g_mint", depth=0.01)
    seg7("02", 0.25, 4.38, 0.55, IY1 - 0.09, "g_amber", depth=0.01)
    # trần + giàn mái + tấm đèn
    grid_plane(-IX, IX, HALL_Y0, IY1, IZ, "steel", step=0.8, normal_up=False)
    for yy in (2.6, 4.2, 5.8):
        boxr(-IX, IX, yy - 0.06, yy + 0.06, IZ - 0.8, IZ - 0.68, "teal_dk")
        for k in range(8):
            xa = -IX + 2 * IX * k / 8
            xb = -IX + 2 * IX * (k + 1) / 8
            strut((xa, yy, IZ - 0.7 if k % 2 == 0 else IZ), (xb, yy, IZ if k % 2 == 0 else IZ - 0.7), 0.05, "teal")
    for s in (-1, 1):
        for y0, y1 in ((1.3, 2.4), (2.8, 4.0), (4.4, 5.6), (6.0, 7.0)):
            boxr(s * 1.6 - 0.18, s * 1.6 + 0.18, y0, y1, IZ - 0.62, IZ - 0.58, "g_white")
            boxr(s * 1.6 - 0.22, s * 1.6 + 0.22, y0 - 0.04, y1 + 0.04, IZ - 0.58, IZ - 0.5, "steel")


def inside_line(IN):
    """băng tải chạy sâu vào xưởng + máy dập (khung) + máy lắp + bồn + bàn điều khiển"""
    use(IN)
    y0, y1 = 0.35, IY1 + 0.15
    bw = 0.36
    # khung băng
    for s in (-1, 1):
        boxr(s * bw - 0.05 * (s < 0), s * bw + 0.05 * (s > 0), y0, y1, IN_BELT_Z - 0.16, IN_BELT_Z + 0.05, "steel")
        boxr(s * (bw + 0.05) - 0.025, s * (bw + 0.05) + 0.025, y0, y1, IN_BELT_Z + 0.05, IN_BELT_Z + 0.14, "teal_lt")
    boxr(-bw, bw, y0, y1, IN_BELT_Z - 0.04, IN_BELT_Z, "rubber")
    yy = y0 + 0.3
    while yy < y1:
        for s in (-1, 1):
            boxr(s * bw - 0.04, s * bw + 0.04, yy - 0.04, yy + 0.04, 0.0, IN_BELT_Z - 0.16, "steel")
        yy += 1.1
    # mũi tên sơn trên mặt băng (chạy vào trong)
    for k in range(6):
        yc = 0.8 + k * 1.1
        pts = [(-0.14, yc - 0.08), (0.0, yc + 0.08), (0.14, yc - 0.08), (0.14, yc - 0.02), (0.0, yc + 0.14), (-0.14, yc - 0.02)]
        prism_xy(pts[::-1], IN_BELT_Z, IN_BELT_Z + 0.004, "yellow")
    # máy dập: hai cột kem + đầu xanh ngọc + xi-lanh; búa là bộ phận động "iram"
    for s in (-1, 1):
        boxr(s * 0.56 - 0.12, s * 0.56 + 0.12, PRESS_Y - 0.3, PRESS_Y + 0.3, 0.0, 2.5, "cream")
        boxr(s * 0.56 - 0.13, s * 0.56 + 0.13, PRESS_Y - 0.31, PRESS_Y + 0.31, 0.0, 0.3, "teal_dk")
        box((0.02, 0.05, 1.3), (s * 0.56 - s * 0.13, PRESS_Y - 0.2, 1.4), "g_mint")
    boxr(-0.72, 0.72, PRESS_Y - 0.36, PRESS_Y + 0.36, 2.35, 2.85, "teal")
    cyl(0.2, 0.35, (0, PRESS_Y, 3.0), "teal_dk", segs=14)
    boxr(-0.73, 0.73, PRESS_Y - 0.37, PRESS_Y + 0.37, 2.35, 2.43, "yellow")
    cyl(0.05, 0.05, (-0.5, PRESS_Y - 0.37, 2.65), "g_amber", axis="Y", segs=8)
    # máy lắp (trái sau): vỏ kem, khung xanh ngọc, màn hình, cửa nạp
    boxr(-2.95, -1.35, 4.3, 6.3, 0.0, 2.3, "cream", bevel=0.04)
    boxr(-2.97, -1.33, 4.28, 6.32, 0.0, 0.35, "teal_dk")
    boxr(-2.97, -1.33, 4.28, 6.32, 2.3, 2.5, "teal", bevel=0.03)
    boxr(-1.34, -1.31, 4.6, 5.3, 1.2, 1.8, "g_screen")
    boxr(-1.34, -1.31, 5.5, 6.1, 0.4, 1.4, "steel")
    cyl(0.28, 0.6, (-2.2, 5.3, 2.8), "cream_dk", segs=14)
    cyl(0.32, 0.08, (-2.2, 5.3, 3.1), "g_mint", segs=14)
    # bồn (phải sau) + ống
    cyl(0.75, 3.0, (2.1, 6.2, 1.6), "teal", segs=18)
    for z in (0.6, 1.6, 2.6):
        cyl(0.78, 0.12, (2.1, 6.2, z), "cream", segs=18)
    cyl(0.8, 0.15, (2.1, 6.2, 3.15), "steel", segs=18)
    tube((2.1, 6.2, 3.2), (2.1, 6.2, 4.4), 0.1, "cream_dk", segs=8)
    tube((2.1, 6.2, 4.4), (IX - 0.12, 6.2, 4.4), 0.1, "cream_dk", segs=8)
    box((0.05, 0.02, 1.6), (1.35, 5.6, 1.6), "g_mint")
    # bàn điều khiển (trái trước) + màn hình sáng
    boxr(-2.9, -1.9, 1.4, 1.9, 0.0, 0.95, "teal_dk", bevel=0.03)
    boxr(-2.85, -1.95, 1.35, 1.6, 0.95, 1.45, "steel", bevel=0.02)
    boxr(-2.8, -2.0, 1.33, 1.36, 1.0, 1.4, "g_screen")
    # pallet kiện hàng tĩnh (phải trước)
    boxr(1.4, 2.6, 1.4, 2.4, 0.0, 0.12, "wood_dk")
    for dx, dy, h, m in ((1.7, 1.7, 0.5, "orange"), (2.25, 1.7, 0.5, "cream"), (1.7, 2.15, 0.5, "cream"), (2.0, 1.95, 0.45, "orange")):
        z0 = 0.12 if h == 0.5 else 0.62
        boxr(dx - 0.24, dx + 0.24, dy - 0.2, dy + 0.2, z0, z0 + h - 0.02, m, bevel=0.02)
    # bệ tay gắp
    cyl(0.32, 0.32, (ARM[0], ARM[1], 0.16), "steel", segs=14)
    cyl(0.36, 0.04, (ARM[0], ARM[1], 0.02), "yellow", segs=14)


def inside_moving():
    # búa dập (động): cần chrome + khối búa thép tối viền sọc
    pivot("iram", (0, PRESS_Y, 2.35))
    cyl(0.08, 0.85, (0, PRESS_Y, 1.95), "chrome", segs=10)
    boxr(-0.38, 0.38, PRESS_Y - 0.28, PRESS_Y + 0.28, 1.3, 1.56, "steel", bevel=0.02)
    hazard_x(-0.38, 0.38, PRESS_Y - 0.286, 1.3, 1.4)
    # tay gắp (động): cột + cánh tay chỉ về −X (băng) ở tư thế nghỉ
    ax, ay = ARM
    pivot("iarm", (ax, ay, 0.3))
    cyl(0.16, 0.7, (ax, ay, 0.65), "teal", segs=12)
    cyl(0.13, 0.22, (ax, ay, 1.0), "yellow", axis="Y", segs=12)
    strut((ax, ay, 1.0), (ax - 0.8, ay, 1.25), 0.14, "cream")
    cyl(0.1, 0.2, (ax - 0.8, ay, 1.25), "yellow", axis="Y", segs=10)
    strut((ax - 0.8, ay, 1.25), (ax - 1.05, ay, 1.0), 0.1, "cream")
    boxr(ax - 1.15, ax - 0.95, ay - 0.12, ay + 0.12, 0.88, 1.0, "steel")
    # cẩu trục (động, dời dọc Y): dầm cầu vàng + palăng + móc
    pivot("icrane", (0, 4.8, 4.6))
    boxr(-IX + 0.2, IX - 0.2, 4.65, 4.95, 4.7, 4.95, "yellow")
    boxr(-IX + 0.2, -IX + 0.55, 4.55, 5.05, 4.62, 5.0, "steel")
    boxr(IX - 0.55, IX - 0.2, 4.55, 5.05, 4.62, 5.0, "steel")
    boxr(-0.3, 0.3, 4.6, 5.0, 4.4, 4.7, "steel_lt")
    tube((0, 4.8, 4.4), (0, 4.8, 3.6), 0.015, "black", segs=4)
    boxr(-0.12, 0.12, 4.72, 4.88, 3.42, 3.62, "yellow")


# ════════════════════════ kiện hàng mẫu + LOD1 ════════════════════════
def crate_template():
    use(CRATE)
    box((0.3, 0.3, 0.26), (0, 0, 0.13), "orange", bevel=0.02)
    box((0.31, 0.31, 0.04), (0, 0, 0.05), "cream", bevel=0.005)
    box((0.31, 0.31, 0.04), (0, 0, 0.21), "cream", bevel=0.005)
    box((0.08, 0.312, 0.1), (0, 0, 0.13), "teal_dk")


def build_lod1():
    """bản xa (> 40 m): khối lớn + hình bóng (ống khói, cẩu, cầu, bánh răng) — ~2–3 nghìn tam giác"""
    LOD[0] = 1
    use(L1)
    for s in (-1, 1):
        boxr(min(s * PY_X0, s * (PY_X1 + 0.1)), max(s * PY_X0, s * (PY_X1 + 0.1)), FRONT - 0.18, 1.1, 0, 0.5, "steel")
        boxr(min(s * PY_X0, s * PY_X1), max(s * PY_X0, s * PY_X1), FRONT, 1.0, 0.5, HEAD_Z0, "cream")
        boxr(min(s * PY_X0, s * (PY_X0 + 0.2)), max(s * PY_X0, s * (PY_X0 + 0.2)), FRONT - 0.05, 1.0, 0.5, HEAD_Z0, "teal")
        box((0.05, 0.02, 1.9), (s * 3.18, FRONT - 0.006, 2.5), "g_mint")
    cz = HEAD_Z1 - 0.25
    ch = 0.45
    prism_xz([(-PY_X1, HEAD_Z0), (PY_X1, HEAD_Z0), (PY_X1, cz - ch), (PY_X1 - ch, cz), (-PY_X1 + ch, cz), (-PY_X1, cz - ch)], FRONT, 1.0, "cream")
    boxr(-PY_X1 + ch, PY_X1 - ch, FRONT - 0.1, 1.08, cz, HEAD_Z1, "steel")
    boxr(-PY_X1, PY_X1, FRONT - 0.05, 1.0, HEAD_Z0, HEAD_Z0 + 0.32, "teal")
    boxr(-2.15, 2.15, FRONT - 0.78, FRONT, 4.4, 4.56, "steel")
    boxr(-3.15, -0.1, FRONT - 0.16, FRONT, 4.95, 7.85, "teal_dk")
    boxr(-2.9, -1.6, FRONT - 0.2, FRONT - 0.15, 5.6, 7.3, "g_mint")
    boxr(-1.82, 1.82, -0.06, 0.0, 0.06, OPEN_H + 0.1, "cream")
    boxr(-1.82, 1.82, -0.1, 0.02, 0.06, 0.28, "teal")
    # bánh răng (chỉ hình bóng)
    for z, c, y in ((20, G1["c"], FRONT - 0.2), (10, META["gearB"]["c"], FRONT - 0.17), (8, META["gearC"]["c"], FRONT - 0.17)):
        prof, rp, ra, rf = gear_profile(z, 0.0)
        prism_xz([(c[0] + rr * math.cos(a), c[1] + rr * math.sin(a)) for a, rr in prof[::-1]], y, y + 0.12, "teal_lt")
    # nhà xưởng + sàn
    boxr(-HALL_X, HALL_X, HALL_Y0, HALL_Y1, -0.5, HALL_Z, "cream")
    for s in (-1, 1):
        boxr(min(s * HALL_X, s * (HALL_X + 0.02)), max(s * HALL_X, s * (HALL_X + 0.02)), HALL_Y0, HALL_Y1, 4.3, 4.9, "g_warm")
    prism_xz([(-HALL_X - 0.25, HALL_Z), (HALL_X + 0.25, HALL_Z), (HALL_X + 0.25, HALL_Z + 0.12), (0, HALL_Z + 0.62), (-HALL_X - 0.25, HALL_Z + 0.12)], HALL_Y0 - 0.1, HALL_Y1 + 0.15, "teal_dk")
    boxr(-5.5, 6.4, 0.55, 8.3, -0.62, -0.02, "concrete")
    for xx in (-4.6, 4.6):
        strut((xx, 8.0, -0.55), (xx, 1.2, -5.6), 0.32, "steel", h=0.22)
    # ống khói
    sx, sy = STACK
    boxr(sx - 0.95, sx + 0.95, sy - 0.95, sy + 0.95, -0.5, 2.2, "steel")
    cyl(0.62, STACK_TOP - 2.2, (sx, sy, 2.2 + (STACK_TOP - 2.2) / 2), "cream", segs=16, r2=0.48)
    for z in (7.6, 16.2):
        cyl(0.56, 0.3, (sx, sy, z), "teal", segs=16)
    cyl(1.05, 0.1, (sx, sy, 14.6), "steel", segs=16)
    cyl(0.52, 0.5, (sx, sy, STACK_TOP - 0.25), "yellow", segs=16)
    sphere(0.14, (sx, sy, STACK_TOP + 0.32), "g_red", segs=6, rings=4)
    # cẩu
    mx, my = MAST
    boxr(mx - 0.48, mx + 0.48, my - 0.48, my + 0.48, -0.5, MAST_TOP, "teal")
    zt = MAST_TOP + 0.25
    jz = zt + 0.35
    boxr(mx - 0.7, mx + 0.2, my - 1.35, my - 0.45, zt, zt + 1.0, "cream")
    boxr(mx, mx + 7.8, my - 0.32, my + 0.32, jz - 0.05, jz + 0.35, "yellow")
    boxr(mx - 3.0, mx - 0.4, my - 0.42, my + 0.42, jz - 0.08, jz + 0.95, "concrete")
    strut((mx, my, zt), (mx, my, zt + 2.5), 0.3, "teal")
    strut((mx, my, zt + 2.5), (mx + 7.5, my, jz + 0.12), 0.05, "steel")
    tx = mx + 4.2
    tube((tx, my, jz - 0.2), (tx, my, jz - 3.0), 0.03, "black", segs=4)
    boxr(tx - 0.55, tx + 0.55, my - 0.38, my + 0.38, jz - 4.3, jz - 3.55, "orange")
    # cầu băng tải
    x0 = STACK[0] + 0.95
    x1 = MAST[0] - 0.95 / 2 - 0.6
    boxr(x0, x1, sy - 0.5, sy + 0.5, BRIDGE_Z, BRIDGE_Z + 0.95, "teal_dk")
    boxr(x0 - 0.1, x1 + 0.1, sy - 0.58, sy + 0.58, BRIDGE_Z + 1.0, BRIDGE_Z + 1.07, "cream")
    # sân trước + đồ đạc
    boxr(-2.5, 2.5, -3.4, FRONT - 0.18, 0.0, 0.02, "steel")
    boxr(-4.85, -3.75, -0.5, 0.25, 0.0, 0.9, "wood")
    boxr(3.7, 4.4, -0.3, 0.2, 0.0, 1.5, "teal")
    LOD[0] = 0


# ════════════════════════ dựng + nướng + xuất ════════════════════════
MOVING = []  # MB của bộ phận động (theo thứ tự tạo)


def pivot(name, loc):  # noqa: F811 — bản ghi nhận MB khi dựng LOD0
    PIV[name] = Vector(loc)
    if LOD[0] > 0:
        # LOD1: dựng thẳng vào L1 (không pivot)
        return use(L1)
    mb = MB("hfg_" + name, loc)
    MOVING.append((name, mb))
    return use(mb)


def to_object(mb, parent, coll):
    bmesh.ops.remove_doubles(mb.bm, verts=mb.bm.verts, dist=1e-5)
    if mb.name in ("hfg_static", "hfg_lod1", "hfg_inside"):
        mb.bm.normal_update()
        dead = [f for f in mb.bm.faces if f.normal.z < -0.99 and all(-0.03 < v.co.z < 0.03 for v in f.verts)]
        bmesh.ops.delete(mb.bm, geom=dead, context="FACES_ONLY")
    if mb.name in ("hfg_static", "hfg_lod1"):
        # mặt nằm trong vỏ nhà xưởng kín: chỉ thấy được từ trong xưởng — mà trong xưởng là lớp stencil riêng (hfg_inside)
        mb.bm.normal_update()
        dead = []
        for f in mb.bm.faces:
            c = f.calc_center_median()
            if abs(c.x) < HALL_X - 0.19 and HALL_Y0 - 0.01 < c.y < HALL_Y1 - 0.19 and -0.4 < c.z < HALL_Z - 0.01:
                dead.append(f)
        bmesh.ops.delete(mb.bm, geom=dead, context="FACES_ONLY")
    if mb.name in ("hfg_inside", "hfg_iram", "hfg_iarm", "hfg_icrane"):
        # xưởng chỉ nhìn qua ô cửa (người xem luôn ở y < 0) → mặt quay về +Y không bao giờ thấy
        mb.bm.normal_update()
        dead = [f for f in mb.bm.faces if f.normal.y > 0.3]
        bmesh.ops.delete(mb.bm, geom=dead, context="FACES_ONLY")
        # ánh sáng nướng vào màu ĐỈNH: mặt lớn (cột máy dập, thân máy, bồn) cần thêm đỉnh để vệt sáng / tối không loang cả mặt
        for _ in range(2):
            long = [e for e in mb.bm.edges if e.calc_length() > 0.95]
            if not long:
                break
            bmesh.ops.subdivide_edges(mb.bm, edges=long, cuts=1, use_grid_fill=True)
        bmesh.ops.triangulate(mb.bm, faces=[f for f in mb.bm.faces if len(f.verts) > 4])
    me = bpy.data.meshes.new(mb.name + "_mesh")
    mb.bm.to_mesh(me)
    for n in MATS:
        me.materials.append(MATOBJ[n])
    for p in me.polygons:
        p.use_smooth = False
    ob = bpy.data.objects.new(mb.name, me)
    coll.objects.link(ob)
    ob.parent = parent
    return ob


def make_mats():
    out = {}
    for n in MATS:
        m = bpy.data.materials.get("hfgsrc_" + n) or bpy.data.materials.new("hfgsrc_" + n)
        m.use_nodes = True
        bsdf = next(nd for nd in m.node_tree.nodes if nd.type == "BSDF_PRINCIPLED")
        r, g, b = lin(PAL[n])
        bsdf.inputs["Base Color"].default_value = (r, g, b, 1)
        bsdf.inputs["Roughness"].default_value = 0.7
        if n in GLOW:
            bsdf.inputs["Emission Color"].default_value = (r, g, b, 1)
            bsdf.inputs["Emission Strength"].default_value = {"g_white": 10.0, "g_sky": 3.0, "g_warm": 4.0, "g_screen": 2.5}.get(n, 3.0)
        out[n] = m
    return out


def final_mat(name, color=(1, 1, 1)):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = next(nd for nd in m.node_tree.nodes if nd.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Roughness"].default_value = 0.7
    return m


def bake(objs, kind):
    sc = bpy.context.scene
    for o in sc.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    for o in objs:
        me = o.data
        ca = me.color_attributes.get("Col") or me.color_attributes.new("Col", "FLOAT_COLOR" if kind == "COMBINED" else "BYTE_COLOR", "CORNER")
        me.color_attributes.active_color = ca
    sc.render.bake.target = "VERTEX_COLORS"
    if kind == "AO":
        bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    else:
        sc.render.bake.use_pass_direct = True
        sc.render.bake.use_pass_indirect = True
        bpy.ops.object.bake(type="COMBINED", pass_filter={"EMIT", "DIRECT", "INDIRECT", "DIFFUSE"}, target="VERTEX_COLORS")


def finalize_colors(ob, kind, ao_floor=0.42):
    """AO → màu bảng màu × AO (đóng vào COLOR_0); vật liệu cuối: paint / glow (hoặc bake / glow)"""
    me = ob.data
    ca = me.color_attributes["Col"]
    loop_poly = [0] * len(me.loops)
    for p in me.polygons:
        for li in p.loop_indices:
            loop_poly[li] = p.index
    pm = [MATS[p.material_index] for p in me.polygons]
    if kind == "AO":
        new = me.color_attributes.new("C2", "BYTE_COLOR", "CORNER")
    else:
        new = me.color_attributes.new("C2", "BYTE_COLOR", "CORNER")
    for li, d in enumerate(ca.data):
        n = pm[loop_poly[li]]
        if n in GLOW:
            c = lin(PAL[n])
            if ob.name == "hfg_inside" and n == "g_sky":
                co = me.vertices[me.loops[li].vertex_index].co
                if co.y > IY1 + 0.1:
                    # cửa cuối xưởng: biển xanh dưới đường chân trời, trời sáng nhạt phía trên (không cháy trắng trong game: ×2,2)
                    z = co.z
                    fz = me.polygons[loop_poly[li]].center.z
                    sea, hor, sky0, sky1 = lin("#2E8FB8"), lin("#F4F1E4"), lin("#D7F0FF"), lin("#86C3EE")
                    if fz < 1.18:
                        c = [a + (b - a) * (z / 1.15) * 0.5 for a, b in zip(sea, lin("#5CC2DA"))]
                    elif fz < 1.3:
                        c = hor
                    else:
                        t = min(1.0, (z - 1.3) / 2.3)
                        c = [a + (b - a) * t for a, b in zip(sky0, sky1)]
                    c = [v * 0.42 for v in c]
            new.data[li].color = (c[0], c[1], c[2], 1)
            continue
        if kind == "AO":
            a = d.color[0]
            v = ao_floor + (1 - ao_floor) * min(1.0, a * 1.06)
            c = lin(PAL[n])
            new.data[li].color = (c[0] * v, c[1] * v, c[2] * v, 1)
        else:
            c = d.color
            new.data[li].color = (min(1, c[0] / BAKE_GAIN), min(1, c[1] / BAKE_GAIN), min(1, c[2] / BAKE_GAIN), 1)
    me.color_attributes.remove(ca)
    new = me.color_attributes["C2"]
    new.name = "Col"
    me.color_attributes.active_color = me.color_attributes["Col"]
    # vật liệu cuối
    base = "bake_hfg" if kind == "COMBINED" else "hfg_paint"
    glow = "glow_hfg_in" if kind == "COMBINED" else ("glow_blink" if ob.name.startswith("hfg_blink") else "glow_hfg")
    mats = [final_mat(base), final_mat(glow)]
    gi = {MI[n] for n in GLOW}
    idx = [1 if p.material_index in gi else 0 for p in me.polygons]
    me.materials.clear()
    for m in mats:
        me.materials.append(m)
    for p, i in zip(me.polygons, idx):
        p.material_index = i
    # bỏ khe vật liệu trống
    if not any(idx):
        me.materials.pop(index=1)
    elif all(idx):
        me.materials.pop(index=0)
        for p in me.polygons:
            p.material_index = 0


def tri_count(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


def run():
    global EX, EXT, IN, BLINK, CRATE, L1, MATOBJ
    sc = bpy.context.scene
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    MATOBJ = make_mats()
    EX = MB("hfg_static")
    EXT = EX
    IN = MB("hfg_inside")
    BLINK = MB("hfg_blink")
    CRATE = MB("hfg_crate")
    L1 = MB("hfg_lod1")
    LOD[0] = 0
    portal(EX)
    portal_left_details(EX)
    portal_right_details(EX)
    hall_shell(EX)
    stack(EX)
    crane(EX)
    bridge(EX)
    props(EX)
    crank_parts()
    fan_part()
    beacon_part()
    shutter_part()
    radar_parts()
    roof_fan_part()
    crane_top()
    stack_blink()
    inside(IN)
    inside_line(IN)
    inside_moving()
    crate_template()
    moving_lod0 = list(MOVING)
    build_lod1()

    coll = sc.collection
    root = bpy.data.objects.new(NAME, None)
    coll.objects.link(root)
    objs = {}
    for mb in (EX, IN, BLINK, L1, CRATE):
        ob = to_object(mb, root, coll)
        ob.name = mb.name
        ob.data.name = mb.name + "_mesh"
        objs[mb.name] = ob
    empties = {}
    for name, mb in moving_lod0:
        parent_name = {"trolley": "slew"}.get(name)
        e = bpy.data.objects.new("hfg_" + name, None)
        coll.objects.link(e)
        if parent_name:
            e.parent = empties[parent_name]
            e.location = PIV[name] - PIV[parent_name]
        else:
            e.parent = root
            e.location = PIV[name]
        empties[name] = e
        ob = to_object(mb, e, coll)
        ob.name = "hfg_" + name + "_m"
        ob.data.name = "hfg_" + name + "_mesh"
        objs[ob.name] = ob
    bpy.context.view_layer.update()

    # ── nướng: Cycles GPU
    sc.render.engine = "CYCLES"
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "CUDA"
        prefs.get_devices()
        for d in prefs.devices:
            d.use = d.type != "CPU"
        sc.cycles.device = "GPU"
    except Exception as e:
        print("GPU?", e)
    sc.world = sc.world or bpy.data.worlds.new("World")
    sc.world.use_nodes = True
    bg = next(n for n in sc.world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs[0].default_value = (0.55, 0.72, 0.95, 1)
    bg.inputs[1].default_value = 1.0
    sc.world.light_settings.distance = 1.2  # AO tầm ngắn (bóng tiếp xúc rõ, không tối cả khối)
    # mặt đất sân (cho AO chân cổng): chỉ phần trong mép đảo
    gnd = bpy.data.meshes.new("hfg_ground")
    bmg = bmesh.new()
    for v in ((-14, -14, 0), (14, -14, 0), (14, 1.4, 0), (-14, 1.4, 0)):
        bmg.verts.new(v)
    bmg.faces.new(bmg.verts)
    bmg.to_mesh(gnd)
    bmg.free()
    gob = bpy.data.objects.new("hfg_ground", gnd)
    coll.objects.link(gob)
    # LOD0 ngoài: tĩnh + động + đèn chớp + kiện mẫu (LOD1 ẩn để không che)
    objs["hfg_lod1"].hide_render = True
    objs["hfg_crate"].location = (0, -30, 0)
    sc.cycles.samples = 64
    ao_set = [o for k, o in objs.items() if k not in ("hfg_inside", "hfg_lod1") and not k.startswith("hfg_i")]
    # cửa cuốn ở tư thế mở khi nướng xưởng; khi nướng AO ngoài thì đóng (tư thế xa hay gặp)
    bake(ao_set, "AO")
    # LOD1 riêng
    for o in objs.values():
        o.hide_render = True
    objs["hfg_lod1"].hide_render = False
    bake([objs["hfg_lod1"]], "AO")
    for o in objs.values():
        o.hide_render = False
    objs["hfg_lod1"].hide_render = True
    # xưởng trong: ánh sáng toàn phần (đèn trần, cửa sổ, cửa cuối, trời qua cửa) — cửa cuốn kéo lên
    empties["shutter"].location.z += OPEN_H - 0.05
    gob.hide_render = True
    # đèn vùng mềm dưới trần (chiếu sáng nền kiểu xưởng sạch, sáng) — chỉ dùng khi nướng
    lights = []
    for i, (lx, ly, pw) in enumerate(((-1.6, 2.4, 120), (1.6, 2.4, 120), (-1.6, 5.2, 120), (1.6, 5.2, 120), (0.0, 0.9, 60))):
        ld = bpy.data.lights.new(f"hfg_area{i}", "AREA")
        ld.shape = "RECTANGLE"
        ld.size, ld.size_y = 1.4, 2.2
        ld.energy = pw
        ld.color = (0.95, 1.0, 0.98)
        lo = bpy.data.objects.new(f"hfg_area{i}", ld)
        lo.location = (lx, ly, IZ - 0.7)
        coll.objects.link(lo)
        lights.append(lo)
    bpy.context.view_layer.update()
    sc.cycles.samples = SAMPLES
    in_objs = [objs["hfg_inside"]] + [objs[f"hfg_{n}_m"] for n in ("iram", "iarm", "icrane")]
    bake(in_objs, "COMBINED")
    empties["shutter"].location.z -= OPEN_H - 0.05
    objs["hfg_crate"].location = (0, 0, 0)
    for lo in lights:
        bpy.data.objects.remove(lo, do_unlink=True)
    bpy.data.objects.remove(gob, do_unlink=True)
    for k, o in objs.items():
        finalize_colors(o, "COMBINED" if o in in_objs else "AO")
    bpy.context.view_layer.update()

    tris = {k: tri_count(o) for k, o in objs.items()}
    lod0 = sum(v for k, v in tris.items() if k not in ("hfg_lod1", "hfg_crate"))
    print("TRIS", json.dumps(tris), "LOD0", lod0)
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, "hub_factory_gate.glb")
    for o in sc.objects:
        o.select_set(False)
    for o in [root] + list(objs.values()) + list(empties.values()):
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_apply=True, export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_materials="EXPORT", export_yup=True)
    # số đo cho code / test (toạ độ Blender — code đổi sang three: (x, z, −y))
    meta = dict(META)
    meta.update(
        pivots={k: [round(v.x, 4), round(v.y, 4), round(v.z, 4)] for k, v in PIV.items()},
        tris=tris,
        lod0=lod0,
        openH=OPEN_H,
        openW=OPEN_W,
        front=FRONT,
        headTop=HEAD_Z1,
        stackTop=STACK_TOP,
        stack=list(STACK),
        mast=list(MAST),
        mastTop=MAST_TOP,
        inBeltZ=IN_BELT_Z,
        pressY=PRESS_Y,
        arm=list(ARM),
        hallY1=IY1,
        bakeGain=BAKE_GAIN,
    )
    with open(os.path.join(OUT, "hub_factory_gate.json"), "w") as f:
        json.dump(meta, f, indent=1)
    print("WROTE", path, os.path.getsize(path))
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "hub_factory_gate.blend"))


run()
