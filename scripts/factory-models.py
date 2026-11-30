"""
Quần đảo Mạch Nguồn — bộ model công trình giai đoạn 1 (18 mẫu + tay lọc + lượt 2: máy tách vỏ `cracker`, miệng hầm ra
`tunnelExit`; lượt 3 / A1c: bộ chi tiết kiểu Endfield — bệ thép tối hai tầng, tấm ốp kem có rãnh ghép, khung góc xanh ngọc,
dải LED (lá `<id>_led`, vật liệu glow — đổi màu theo trạng thái), nhãn mã máy, dải cảnh báo miệng băng), dựng hoàn toàn
bằng bpy / bmesh.

Chạy (từ gốc repo, Blender 4.2+ / 5.x):
    python scripts/factory-textures.py                     (texture thủ tục → public/world/factory/tex/*.webp)
    blender -b --factory-startup -P scripts/factory-models.py -- --export --meshopt [--render] [--save]
        [--only press,inserter]
  --export  : GLB (factory_machines.glb + factory_infra.glb) + models.json vào public/world/factory/
  --meshopt : gọi `node scripts/glb-meshopt.mjs <glb> --lit` (lượng tử + meshopt, pháp tuyến BYTE đúng cho model có sáng)
  --render  : tờ mẫu EEVEE → docs/ai-reviews/factory-map/shots/p1-models3-*.jpg (lượt 3; lượt 2 = p1-models2-*, lượt 1 = p1-models-*)
  --save    : nguồn .blend → blender-src/factory/factory_p1.blend (git-ignored)
Hoặc trong Blender đang mở (MCP): đặt FP1_ARGS = ["--root", "<repo>", ...] rồi exec file này — chỉ dùng scene "factory_p1",
không đụng scene / object khác.

Đặc tả: docs/ai-reviews/factory-map/RESEARCH_PHASE1_CODEX.md §3 (Danh mục Blender) + §4 (key pose).
Quy ước (đơn vị 1 ô = 1 m):
  - pivot gốc ở tâm ô trên mặt đặt; local +X = đầu ra (Blender +X → three +X, Blender +Z → three +Y, Blender +Y → three −Z);
  - mỗi mẫu `<id>` là một empty gốc; bộ phận chuyển động là empty pivot `<id>_<node>` (quay / trượt quanh gốc của nó), hình
    của bộ phận là lá `<id>_<node>_m`; thân tĩnh `<id>_body`; đèn trạng thái `<id>_glow` (vật liệu `glow_status`);
    decal `<id>_decal` (vật liệu `decal_atlas`, UV vào tex/decal_atlas.webp); cổng / neo là empty `<id>_port_*`, `<id>_*Anchor`;
    dải LED `<id>_led` (A1c, vật liệu glow — renderer KHÔNG dùng lá này để đặt bát diện đèn xa);
  - LOD1 là MỘT lưới `<id>_LOD1` (mọi bộ phận ở tư thế nghỉ, một vật liệu, đèn = vai trò "status" trong màu đỉnh);
  - màu đỉnh COLOR_0: RGB = màu Bến Bình Lưu (tuyến tính, đã gồm viền sáng mép vát + AO tiếp xúc), A = mã vai trò để đổi
    màu theo đảo (xem ROLE / ISLANDS; ghi vào models.json);
  - lá lưới không quay / co giãn, không có con → scripts/glb-meshopt.mjs lượng tử được.
Kết quả: public/world/factory/factory_machines.glb + factory_infra.glb + models.json; nguồn .blend ở blender-src/factory/;
ảnh tờ mẫu ở docs/ai-reviews/factory-map/shots/p1-models2-*.jpg. Node cho --meshopt: biến môi trường FP1_NODE (mặc định "node").
"""
import bpy
import bmesh
import json
import math
import os
import random
import sys
from mathutils import Euler, Matrix, Vector
from mathutils.bvhtree import BVHTree

ARGV = globals().get("FP1_ARGS") or (sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])


def opt(name, default=None):
    if name in ARGV:
        i = ARGV.index(name)
        return ARGV[i + 1] if i + 1 < len(ARGV) and not ARGV[i + 1].startswith("--") else True
    return default


ROOT = os.path.abspath(opt("--root", os.getcwd()))
OUT_DIR = os.path.join(ROOT, "public", "world", "factory")
SRC_DIR = os.path.join(ROOT, "blender-src", "factory")
SHOT_DIR = os.path.join(ROOT, "docs", "ai-reviews", "factory-map", "shots")
ONLY = [s for s in str(opt("--only", "")).split(",") if s] if opt("--only") else []
SCENE = "factory_p1"
TAU = math.tau

# ───────────────────────── bảng màu ─────────────────────────
# vai trò (alpha của COLOR_0): renderer đổi màu đảo bằng  màu_mới = rgb × ISLANDS[đảo][vai trò] / ISLANDS.binhLuu[vai trò]
ROLE = {"fixed": 1.0, "housing": 0.875, "panel": 0.75, "wood": 0.625, "stone": 0.5, "status": 0.375}
ISLANDS = {
    "binhLuu": {"housing": "#345E58", "panel": "#E8DDC5", "wood": "#80604A", "stone": "#8D99A2", "status": "#7CF0C4"},
    "eoBacDa": {"housing": "#526574", "panel": "#E8E0D2", "wood": "#6E5644", "stone": "#84929E", "status": "#7CF0C4"},
}
PAL = {
    "cream": ("#E8DDC5", "panel"),
    "creamDk": ("#C9BC9E", "panel"),
    "housing": ("#345E58", "housing"),
    "housingLt": ("#4E8277", "housing"),
    "housingDk": ("#24443F", "housing"),
    "dark": ("#2D333B", "fixed"),
    "void": ("#1C2026", "fixed"),  # lòng tối (miệng hầm, phễu nhận) — LOD1 giữ lâu
    "darkLt": ("#48525D", "fixed"),
    "steel": ("#8A979E", "fixed"),
    "steelLt": ("#BAC4C5", "fixed"),
    "stripe": ("#E9B85D", "fixed"),
    "arrow": ("#F4C866", "fixed"),
    "wood": ("#80604A", "wood"),
    "woodLt": ("#A57E5C", "wood"),
    "woodDk": ("#5E4535", "wood"),
    "rubber": ("#30353C", "fixed"),
    "copper": ("#C2804F", "fixed"),
    "ceramic": ("#F2ECDF", "fixed"),
    "stone": ("#8D99A2", "stone"),
    "stoneDk": ("#5D6874", "stone"),
    "stoneLt": ("#B3BDBE", "stone"),
    "sand": ("#DFC898", "fixed"),
    "sandDk": ("#C4A877", "fixed"),
    "moss": ("#6D7B55", "fixed"),
    "leaf": ("#86A862", "fixed"),
    "verm": ("#D2573B", "fixed"),
    "glass": ("#8ECFC8", "fixed"),
    "status": ("#7CF0C4", "status"),
    "white": ("#FFFFFF", "fixed"),
    # A1d (lượt 4): mái phẳng sáng + lõi máy tối + màu chức năng (một dải nhấn / máy — đọc được loại máy ở 25–40 px)
    "roof": ("#F2EEE4", "panel"),
    "roofDk": ("#D6D0C1", "panel"),
    "bay": ("#262B33", "fixed"),
    "bayLt": ("#3A424C", "fixed"),
    "acLime": ("#9DCC55", "fixed"),
    "acAmber": ("#F2A43A", "fixed"),
    "acCyan": ("#39B8CB", "fixed"),
    "acViolet": ("#9884E0", "fixed"),
    "acCoral": ("#E5684C", "fixed"),
    "acHeat": ("#E8583A", "fixed"),
    "acBlue": ("#3D93E0", "fixed"),
    "acSky": ("#86CBEA", "fixed"),
    "acMag": ("#C96CD9", "fixed"),
    "acGreen": ("#55BC6C", "fixed"),
    "brick": ("#B6654A", "fixed"),
    "brickDk": ("#8A4836", "fixed"),
    "clay": ("#D9B08A", "fixed"),
    "fire": ("#FF7A24", "fixed"),
    "fireHi": ("#FFD068", "fixed"),
    "ore": ("#E9C95E", "fixed"),
    # art lượt 2 (kho / bộ chia / bến / tay gắp / băng): màu chức năng nhóm hậu cần
    "acLogi": ("#F2C230", "fixed"),  # vàng tín hiệu: cánh tay robot gắp
    "acTeal": ("#3FC7A6", "fixed"),  # ngọc lục: kho đệm
    "acRose": ("#E8708A", "fixed"),  # hồng san hô nhạt: bến nhận
    "beltFrame": ("#2E343D", "fixed"),
    "beltLip": ("#9AA6AE", "fixed"),
}


def s2l(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgb(h):
    h = h.lstrip("#")
    return [int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)]


def colour(key, light=0.0):
    """màu đỉnh tuyến tính + alpha vai trò; light > 0 pha về trắng (viền sáng mép vát)"""
    hx, role = PAL[key]
    rgb = hex_rgb(hx)
    rgb = [c + (1 - c) * light for c in rgb]
    return (s2l(rgb[0]), s2l(rgb[1]), s2l(rgb[2]), ROLE[role])


HL = 0.2  # độ sáng mép vát (A1c: 0,16 → 0,2 — viền sáng mép vát rõ hơn ở camera xây)


# ───────────────────────── dựng lưới ─────────────────────────
class MB:
    """bmesh tích luỹ cho MỘT lá lưới (toạ độ mẫu); mỗi khối được vát, tô màu, đánh số"""

    def __init__(self, lod, uv=False, sink=False):
        self.lod = lod
        self.sink = sink  # LOD1 bỏ decal
        self.bm = bmesh.new()
        self.col = self.bm.loops.layers.float_color.new("Col")
        self.pid = self.bm.faces.layers.int.new("pid")
        self.sm = self.bm.faces.layers.int.new("sm")  # pháp tuyến: 0 phẳng · 1 tròn (trụ / tiện / ống) · 2 mép vát
        self.uv = self.bm.loops.layers.uv.new("UVMap") if uv else None
        self.k = 0
        self.log = []
        self.keys = {}

    # ── nội bộ
    def _new_faces(self):
        return [f for f in self.bm.faces if f[self.pid] == 0]

    def _finish(self, key, bevel_faces=(), M=None, light=0.0, faces=None, rnd=False):
        faces = faces if faces is not None else self._new_faces()
        if M is not None:
            vs = {v for f in faces for v in f.verts}
            bmesh.ops.transform(self.bm, matrix=M, verts=list(vs))
        base = colour(key, light)
        hl = colour(key, min(1.0, light + HL))
        bf = set(bevel_faces)
        self.k += 1
        self.log.append((key, sum(len(f.verts) - 2 for f in faces)))
        self.keys[self.k] = key
        for f in faces:
            c = hl if f in bf else base
            for lo in f.loops:
                lo[self.col] = c
            f[self.pid] = self.k
            f[self.sm] = 2 if f in bf else (1 if rnd else 0)
        return faces

    def _bevel_edges(self, edges, w):
        if w <= 0 or self.lod > 0 or not edges:
            return []
        r = bmesh.ops.bevel(self.bm, geom=list(edges), offset=w, offset_type="OFFSET", segments=1, profile=0.5,
                            affect="EDGES", clamp_overlap=True)
        return r["faces"]

    # ── khối cơ bản
    def box(self, size, loc, key, bevel=0.015, rot=None, detail=False, light=0.0, taper=None, bev="upper", drop=()):
        """hộp kích thước size=(x,y,z) tâm loc; taper=(sx,sy) co mặt trên;
        bev: all | upper (4 cạnh trên + 4 cạnh đứng) | top (4 cạnh trên) | none;
        drop: bỏ mặt khuất (vd. ("-x",) cho khối ốp vào vách) — tính trước khi quay"""
        if detail and self.lod > 0:
            return
        r = bmesh.ops.create_cube(self.bm, size=1.0)
        vs = r["verts"]
        for v in vs:
            v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
            if taper and v.co.z > 0:
                v.co.x *= taper[0]
                v.co.y *= taper[1]
        if drop:
            faces = {f for v in vs for f in v.link_faces}
            dead = []
            for f in faces:
                c = f.calc_center_median()
                for d in drop:
                    ax = "xyz".index(d[1])
                    if (c[ax] > 1e-6 if d[0] == "+" else c[ax] < -1e-6) and abs(c[ax]) > 0.49 * size[ax]:
                        dead.append(f)
                        break
            bmesh.ops.delete(self.bm, geom=dead, context="FACES_ONLY")
            vs = [v for v in vs if v.is_valid]
        edges = {e for v in vs for e in v.link_edges if len(e.link_faces) == 2}
        if bev == "none":
            edges = set()
        elif bev == "top":
            edges = {e for e in edges if e.verts[0].co.z > 0 and e.verts[1].co.z > 0}
        elif bev == "upper":
            edges = {e for e in edges if e.verts[0].co.z > 0 or e.verts[1].co.z > 0}
        bf = self._bevel_edges(edges, min(bevel, min(size) * 0.3))
        self._finish(key, bf, xf(loc, rot), light)

    def cyl(self, r1, r2, h, loc, key, segs=12, axis="z", bevel=0.012, rot=None, detail=False, light=0.0, caps=True,
            bevel_bottom=False):
        """trụ / nón cụt: đáy bán kính r1 ở −h/2, đỉnh r2 ở +h/2 (theo trục axis)"""
        if detail and self.lod > 0:
            return
        segs = lod_segs(segs, self.lod)
        r = bmesh.ops.create_cone(self.bm, cap_ends=caps, cap_tris=False, segments=segs, radius1=r1, radius2=r2,
                                  depth=h)
        vs = r["verts"]
        bf = []
        if caps:
            edges = set()
            for v in vs:
                for e in v.link_edges:
                    if len(e.link_faces) == 2 and any(len(f.verts) > 4 for f in e.link_faces):
                        if bevel_bottom or e.verts[0].co.z > 0:
                            edges.add(e)
            bf = self._bevel_edges(edges, min(bevel, min(r1 if r1 > 0 else r2, r2 if r2 > 0 else r1, h) * 0.3))
        R = axis_rot(axis)
        M = xf(loc, rot) @ R
        self._finish(key, bf, M, light, rnd=True)

    def lathe(self, prof, loc, key, segs=12, axis="z", rot=None, cap_top=True, cap_bot=True, detail=False, light=0.0,
              light_rows=None, start=0.0, arc=TAU, row_keys=None):
        """vật tròn xoay: prof = [(r, z)…] từ dưới lên; light_rows = {i: độ sáng}, row_keys = {i: khoá màu} cho dải
        giữa hàng i và i+1"""
        if detail and self.lod > 0:
            return
        segs = lod_segs(segs, self.lod)
        full = abs(arc - TAU) < 1e-6
        n = segs if full else segs + 1
        rings = []
        for r, z in prof:
            ring = []
            for i in range(n):
                a = start + arc * i / segs
                ring.append(self.bm.verts.new((r * math.cos(a), r * math.sin(a), z)) if r > 1e-6 or i == 0 else ring[0])
            rings.append(ring)
        faces_by_row = []
        for j in range(len(rings) - 1):
            row = []
            for i in range(segs):
                i2 = (i + 1) % n
                a, b, c, d = rings[j][i], rings[j][i2], rings[j + 1][i2], rings[j + 1][i]
                vs = [a, b, c, d]
                uniq = []
                for v in vs:
                    if v not in uniq:
                        uniq.append(v)
                if len(uniq) >= 3:
                    row.append(self.bm.faces.new(uniq))
            faces_by_row.append(row)
        if cap_bot and prof[0][0] > 1e-6 and full:
            self.bm.faces.new(list(reversed(rings[0])))
        if cap_top and prof[-1][0] > 1e-6 and full:
            self.bm.faces.new(rings[-1])
        faces = self._new_faces()
        M = xf(loc, rot) @ axis_rot(axis)
        self._finish(key, (), M, light, faces=faces, rnd=segs >= 6)
        for j in set(light_rows or {}) | set(row_keys or {}):
            if j < len(faces_by_row):
                c = colour((row_keys or {}).get(j, key), (light_rows or {}).get(j, light))
                for f in faces_by_row[j]:
                    for lo in f.loops:
                        lo[self.col] = c

    def prism(self, pts, z0, z1, key, frame=None, bevel=0.012, detail=False, light=0.0, bevel_top_only=False,
              caps_only=False, side_key=None, inner_key=None):
        """đa giác 2D pts (ngược chiều kim đồng hồ, mặt phẳng XY của frame) đùn từ z0 tới z1"""
        if detail and self.lod > 0:
            return
        area = sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1] for i in range(len(pts)))
        if area < 0:
            pts = list(reversed(pts))
        bot = [self.bm.verts.new((x, y, z0)) for x, y in pts]
        top = [self.bm.verts.new((x, y, z1)) for x, y in pts]
        fb = self.bm.faces.new(list(reversed(bot)))
        ft = self.bm.faces.new(top)
        n = len(pts)
        for i in range(n):
            j = (i + 1) % n
            self.bm.faces.new([bot[i], bot[j], top[j], top[i]])
        self.bm.normal_update()
        if bevel_top_only:
            edges = set(ft.edges)
        else:
            edges = set(ft.edges) | set(fb.edges)
            if not caps_only:
                edges |= {e for v in bot for e in v.link_edges if top[bot.index(v)] in e.verts}
            # cạnh đứng chỉ vát ở góc lồi đủ gắt
            edges = {e for e in edges if e.calc_face_angle(0) > math.radians(25)}
        bf = self._bevel_edges(edges, bevel)
        recol = {}
        if side_key or inner_key:
            cx = sum(p[0] for p in pts) / n
            cy = sum(p[1] for p in pts) / n
            for f in self._new_faces():
                if f in bf or abs(f.normal.z) > 0.5:
                    continue
                c = f.calc_center_median()
                inner = (c.x - cx) * f.normal.x + (c.y - cy) * f.normal.y < 0
                k = (inner_key if inner and inner_key else side_key) or key
                if k != key:
                    recol[f] = k
        self._finish(key, bf, frame, light)
        for f, k in recol.items():
            cc = colour(k, light)
            for lo in f.loops:
                lo[self.col] = cc

    def sweep(self, path, prof, key, side=(0, 1, 0), closed_path=False, caps=True, detail=False, light=0.0, loc=None,
              rot=None, rnd=False):
        """quét tiết diện prof=[(u,v)…] (u theo side, v theo pháp tuyến trong mặt phẳng đường) dọc path (điểm 3D)"""
        if detail and self.lod > 0:
            return
        S = Vector(side).normalized()
        P = [Vector(p) for p in path]
        n = len(P)
        rings = []
        for i in range(n):
            if closed_path:
                t = (P[(i + 1) % n] - P[(i - 1) % n]).normalized()
            else:
                t = (P[min(i + 1, n - 1)] - P[max(i - 1, 0)]).normalized()
            s = (S - t * S.dot(t)).normalized()
            nn = t.cross(s)
            rings.append([self.bm.verts.new(P[i] + s * u + nn * v) for u, v in prof])
        m = len(prof)
        segs = n if closed_path else n - 1
        for i in range(segs):
            a, b = rings[i], rings[(i + 1) % n]
            for k in range(m):
                k2 = (k + 1) % m
                self.bm.faces.new([a[k], a[k2], b[k2], b[k]])
        if caps and not closed_path:
            self.bm.faces.new(list(reversed(rings[0])))
            self.bm.faces.new(rings[-1])
        self._finish(key, (), xf(loc or (0, 0, 0), rot), light, rnd=rnd)

    def quad(self, corners, key, light=0.0):
        """mặt phẳng 4 đỉnh tô một màu (không UV) — mặt cao su băng tải"""
        vs = [self.bm.verts.new(c) for c in corners]
        self.bm.faces.new(vs)
        self._finish(key, (), None, light)

    def quad_uv(self, corners, uvrect, key="white"):
        """mặt phẳng 4 đỉnh (decal / lá) với UV vào ô atlas uvrect=(u0,v0,u1,v1)"""
        vs = [self.bm.verts.new(c) for c in corners]
        f = self.bm.faces.new(vs)
        u0, v0, u1, v1 = uvrect
        for lo, uv in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
            lo[self.uv].uv = uv
        self._finish(key, (), None)

    def tris(self):
        return sum(len(f.verts) - 2 for f in self.bm.faces)


def lod_segs(n, lod):
    return n if lod == 0 else max(5, int(round(n * 0.5)))


def axis_rot(axis):
    if axis == "z":
        return Matrix.Identity(4)
    if axis == "x":
        return Matrix.Rotation(math.pi / 2, 4, "Y")
    if axis == "y":
        return Matrix.Rotation(-math.pi / 2, 4, "X")
    raise ValueError(axis)


def xf(loc, rot=None):
    """ma trận dời loc + quay rot (Matrix hoặc Euler XYZ radian)"""
    M = Matrix.Translation(Vector(loc))
    if rot is not None:
        M = M @ (rot if isinstance(rot, Matrix) else Euler(rot, "XYZ").to_matrix().to_4x4())
    return M


def rect_pts(w, d, cx=0.0, cy=0.0):
    return [(cx - w / 2, cy - d / 2), (cx + w / 2, cy - d / 2), (cx + w / 2, cy + d / 2), (cx - w / 2, cy + d / 2)]


def arc_pts(cx, cy, r, a0, a1, n):
    return [(cx + r * math.cos(a0 + (a1 - a0) * i / n), cy + r * math.sin(a0 + (a1 - a0) * i / n)) for i in range(n + 1)]


def frame_xz(loc=(0, 0, 0)):
    """khung cho prism: đa giác vẽ trong mặt XZ (x→X, y→Z), đùn z0..z1 theo −Y"""
    return Matrix.Translation(Vector(loc)) @ Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))


def frame_yz(loc=(0, 0, 0)):
    """đa giác trong mặt YZ (x→Y, y→Z), đùn z0..z1 theo +X"""
    return Matrix.Translation(Vector(loc)) @ Matrix(((0, 0, 1, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))


# ───────────────────────── mẫu ─────────────────────────
class Model:
    """một mẫu: lá lưới + pivot + neo; ở LOD1 mọi thứ dồn về một MB"""

    def __init__(self, mid, lod, size, budget, family):
        self.mid, self.lod, self.size, self.budget, self.family = mid, lod, size, budget, family
        self.leaves = {}  # tên lá → (MB, pivot | None, kind)
        self.pivots = {}  # tên → (loc, parent)
        self.anchors = {}  # tên → (loc, parent, info)
        self.channels = {}
        self.notes = []
        self.no_cull = set()
        self.one = MB(lod) if lod > 0 else None

    def pivot(self, name, loc, parent=None):
        self.pivots[name] = (Vector(loc), parent)
        return name

    def part(self, leaf="body", pivot=None, kind="paint"):
        if self.lod > 0:
            if kind in ("decal", "tdecal"):
                return MB(1, uv=True, sink=True)
            return self.one
        key = leaf if leaf != "pivot" else pivot
        if key not in self.leaves:
            self.leaves[key] = (MB(0, uv=(kind in ("decal", "leaf", "tdecal"))), pivot, kind)
        return self.leaves[key][0]

    def moving(self, node):
        """lá hình của pivot node"""
        return self.part(f"{node}_m", node)

    def glow(self, name="glow", pivot=None):
        """đèn trạng thái (vật liệu glow_status); luôn tô bằng khoá màu "status" """
        return self.one if self.lod > 0 else self.part(name, pivot, "glow")

    def anchor(self, name, loc, parent=None, **info):
        self.anchors[name] = (Vector(loc), parent, info)

    def port(self, name, loc, direction, **info):
        self.anchor(name, loc, None, dir=direction, **info)

    def channel(self, node, kind, axis, rng, poses, note=""):
        self.channels[node] = {"kind": kind, "axis": axis, "range": rng, "poses": poses, "note": note}


# ───────────────────────── AO đỉnh + chi tiết chung ─────────────────────────
def _hemi(n=20):
    g = math.pi * (3 - math.sqrt(5))
    out = []
    for i in range(n):
        z = 1 - (i + 0.5) / n  # (0,1]
        r = math.sqrt(max(0.0, 1 - z * z))
        out.append(Vector((r * math.cos(g * i), r * math.sin(g * i), max(z, 0.05))).normalized())
    return out


HEMI = _hemi(24)
AO_K, AO_D = 0.5, 0.26  # RESEARCH_RENDER_CODEX §5: bán kính 0,15–0,30 m, sức 0,35–0,5


def bake_ao(mbs, strength=0.5, dist=0.3, occluders=None):
    """AO tiếp xúc vào màu đỉnh (ray cast lên các khối che `occluders` (mặc định = mbs) ở tư thế nghỉ + mặt đất z = 0).
    Bộ phận động nướng riêng (che = thân tĩnh + chính nó) để vùng tối không dính sai ở tư thế khác."""
    verts, polys = [], []
    for mb in (occluders if occluders is not None else mbs):
        mb.bm.verts.index_update()
        base = len(verts)
        verts += [v.co.copy() for v in mb.bm.verts]
        polys += [[base + v.index for v in f.verts] for f in mb.bm.faces]
    g = len(verts)
    verts += [Vector((-4, -4, 0)), Vector((4, -4, 0)), Vector((4, 4, 0)), Vector((-4, 4, 0))]
    polys.append([g, g + 1, g + 2, g + 3])
    tree = BVHTree.FromPolygons(verts, polys, epsilon=0.0)
    for mb in mbs:
        if getattr(mb, "no_ao", False):
            continue
        mb.bm.normal_update()
        cache = {}
        for f in mb.bm.faces:
            n = f.normal
            if n.length < 0.5:
                continue
            t = n.orthogonal().normalized()
            b = n.cross(t)
            B = Matrix((t, b, n)).transposed()
            for lo in f.loops:
                key = (lo.vert.index, round(n.x, 2), round(n.y, 2), round(n.z, 2))
                occ = cache.get(key)
                if occ is None:
                    o = lo.vert.co + n * 0.006
                    occ = 0.0
                    for d in HEMI:
                        hit = tree.ray_cast(o, B @ d, dist)
                        if hit[0] is not None:
                            occ += 1.0 - (hit[3] / dist) * 0.6
                    occ /= len(HEMI)
                    cache[key] = occ
                k = 1.0 - strength * occ
                c = lo[mb.col]
                lo[mb.col] = (c[0] * k, c[1] * k, c[2] * k, c[3])


def out_arrow(b, x, z, key="arrow", s=1.0, y=0.0, h=0.025):
    """mũi tên nổi chỉ đầu ra (+X) nằm trên mặt z"""
    pts = [(0.075 * s, 0), (-0.02 * s, 0.075 * s), (-0.02 * s, 0.032 * s), (-0.075 * s, 0.032 * s), (-0.075 * s, -0.032 * s),
           (-0.02 * s, -0.032 * s), (-0.02 * s, -0.075 * s)]
    b.prism([(x + px, y + py) for px, py in pts], z, z + h, key, bevel=0.006, bevel_top_only=True)


def in_notch(b, x, z, key="arrow", s=1.0, y=0.0, h=0.025):
    """dấu cửa vào: chữ V rỗng (nét) trỏ vào máy — khác mũi tên đặc của cửa ra"""
    w = 0.032 * s
    pts = [(-0.05 * s, -0.08 * s), (0.04 * s, 0.0), (-0.05 * s, 0.08 * s), (-0.05 * s - w, 0.08 * s), (0.04 * s - w, 0.0),
           (-0.05 * s - w, -0.08 * s)]
    b.prism([(x + px, y + py) for px, py in pts], z, z + h, key, bevel=0.005, bevel_top_only=True)


def status_lamp(m, loc, r=0.09, pivot=None, name="glow", collar="dark", pod=None, rim="steelLt"):
    """đèn trạng thái trong vỏ đèn: chân vỏ (collar) + vành thép + chụp phát sáng đường kính 2r (lượt 2: ≥ 0,16 ô, đọc được
    ở camera mặc định). pod = (w, d, h): khối đế dưới vỏ khi đèn nằm trên mép / mặt cong."""
    x, y, z = loc
    body = m.part()
    if pod:
        body.box(pod, (x, y, z - pod[2] / 2), "housingDk", bevel=0.014, bev="upper")
    rc = r * 1.3
    body.lathe([(rc, 0.0), (rc, 0.026), (rc * 0.93, 0.038), (r * 1.02, 0.04)], (x, y, z), collar, segs=10,
               cap_bot=False, cap_top=False, row_keys={1: rim, 2: rim})
    g = m.glow(name, pivot)
    g.lathe([(r, 0.03), (r * 0.93, 0.066), (r * 0.55, 0.094), (0.0, 0.102)], (x, y, z), "status", segs=10, cap_bot=False)
    if g is not m.one:
        g.no_ao = True


def bolts(b, pts, z, key="steelLt", r=0.013, h=0.012, segs=6):
    """đầu bu lông trên mặt ngang z (chi tiết gần, LOD1 bỏ)"""
    for x, y in pts:
        b.cyl(r, r * 0.8, h, (x, y, z + h / 2), key, segs=segs, bevel=0.0, detail=True)


def vent(b, c, w, h, face, n=3, key="dark", slat="steel"):
    """lưới thông gió trên mặt đứng: lòng tối + n nan sáng; face = +x | -x | +y | -y, c = tâm trên mặt"""
    cx, cy, cz = c
    sg = 1 if face[0] == "+" else -1
    if face[1] == "x":
        b.box((0.012, w, h), (cx + sg * 0.004, cy, cz), key, bevel=0.0, bev="none", detail=True, drop=(("-x",) if sg > 0 else ("+x",)))
    else:
        b.box((w, 0.012, h), (cx, cy + sg * 0.004, cz), key, bevel=0.0, bev="none", detail=True, drop=(("-y",) if sg > 0 else ("+y",)))
    for i in range(n):
        zz = cz - h / 2 + h * (i + 0.5) / n
        if face[1] == "x":
            b.box((0.016, w * 0.9, h * 0.14), (cx + sg * 0.01, cy, zz), slat, bevel=0.0, bev="none", detail=True,
                  rot=(0, -sg * 0.5, 0), drop=(("-x",) if sg > 0 else ("+x",)))
        else:
            b.box((w * 0.9, 0.016, h * 0.14), (cx, cy + sg * 0.01, zz), slat, bevel=0.0, bev="none", detail=True,
                  rot=(sg * 0.5, 0, 0), drop=(("-y",) if sg > 0 else ("+y",)))


def plinth(b, w, d, h=0.07, key="dark", inset=0.0):
    """đế chung: tấm tối vát mép"""
    b.box((w, d, h), (0, 0, h / 2), key, bevel=0.022, bev="top")


# ───────────────────────── lượt 3 (A1c): bộ chi tiết kiểu Endfield ─────────────────────────
# Ngôn ngữ chung với cổng hx_factory_gate (scripts/hub-factory-gate.py): bệ thép tối hai tầng, tấm ốp kem có rãnh ghép, khung
# xanh ngọc ở góc, dải LED bạc hà (vật liệu glow → đổi màu theo trạng thái máy), nhãn mã máy (tấm tối + vạch kem kiểu mã
# vạch + mấu vàng), dải cảnh báo ở miệng băng (decal), ống / cáp. Chi tiết nhỏ đều `detail` (LOD1 bỏ), dải LED chỉ ở LOD0.
def decal_uv_sub(cell, aspect, inset=0.1):
    """ô atlas con giữ đúng tỉ lệ dài / rộng `aspect` (≥ 1) lấy giữa ô `cell` (bỏ viền) — dải cảnh báo mảnh không méo vạch"""
    u0, v0, u1, v1 = decal_uv(cell, pad=0.0)
    cu, cv = (u0 + u1) / 2, (v0 + v1) / 2
    du = (u1 - u0) * (1 - 2 * inset)
    dv = du / max(aspect, 1.0)
    return (cu - du / 2, cv - dv / 2, cu + du / 2, cv + dv / 2)


def hazard_strip(m, center, length, width, face="+z", rotz=0.0):
    """dải sọc vàng / đen (2 tam giác) — đánh dấu vùng nguy hiểm: miệng băng, mép tay quét"""
    decal(m, "hazard", center, (length, width), face=face, rotz=rotz, uv=decal_uv_sub("hazard", length / width))


def led(m, a, b_, r=0.008, name="led", pivot=None):
    """dải LED bạc hà mảnh (lá glow — renderer tô màu HDR theo trạng thái, cường độ không đổi theo thời gian); LOD1 bỏ"""
    if m.lod > 0:
        return
    g = m.glow(name, pivot)
    g.sweep([a, b_], rectp(r * 2.2, r), "status", side=(0, 0, 1))
    g.no_ao = True


def led_v(m, x, y, z0, z1, face, r=0.008, name="led", pivot=None):
    """dải LED đứng nằm sát mặt đứng `face` (±x / ±y) tại (x, y)"""
    if m.lod > 0:
        return
    g = m.glow(name, pivot)
    w, t = r * 2.2, r
    if face[1] == "x":
        g.box((t, w, z1 - z0), (x, y, (z0 + z1) / 2), "status", bevel=0.0, bev="none",
              drop=(("-x",) if face[0] == "+" else ("+x",)))
    else:
        g.box((w, t, z1 - z0), (x, y, (z0 + z1) / 2), "status", bevel=0.0, bev="none",
              drop=(("-y",) if face[0] == "+" else ("+y",)))
    g.no_ao = True


def led_h(m, x, y, z, length, face, r=0.008, name="led", pivot=None):
    """dải LED ngang trên mặt đứng `face`, dài `length` dọc mặt"""
    if m.lod > 0:
        return
    g = m.glow(name, pivot)
    w, t = r * 1.8, r
    if face[1] == "x":
        g.box((t, length, w), (x, y, z), "status", bevel=0.0, bev="none", drop=(("-x",) if face[0] == "+" else ("+x",)))
    else:
        g.box((length, t, w), (x, y, z), "status", bevel=0.0, bev="none", drop=(("-y",) if face[0] == "+" else ("+y",)))
    g.no_ao = True


def band(b, w, d, z, key="creamDk", t=0.014, out=0.005, cx=0.0, cy=0.0, rot=None):
    """rãnh ghép ngang quanh một khối hộp w×d (gờ mảnh nhô `out` — đọc như mạch tấm ốp)"""
    b.box((w + 2 * out, d + 2 * out, t), (cx, cy, z), key, bevel=0.0, bev="none", detail=True, rot=rot)


def seam(b, c, length, face, key="creamDk", vertical=True, t=0.01):
    """mạch ghép tấm (đứng / ngang) trên mặt đứng `face` tâm c"""
    cx, cy, cz = c
    sg = 1 if face[0] == "+" else -1
    dr = (("-x",) if sg > 0 else ("+x",)) if face[1] == "x" else (("-y",) if sg > 0 else ("+y",))
    if face[1] == "x":
        size = (0.008, t, length) if vertical else (0.008, length, t)
        b.box(size, (cx + sg * 0.003, cy, cz), key, bevel=0.0, bev="none", detail=True, drop=dr)
    else:
        size = (t, 0.008, length) if vertical else (length, 0.008, t)
        b.box(size, (cx, cy + sg * 0.003, cz), key, bevel=0.0, bev="none", detail=True, drop=dr)


def posts(b, w, d, z0, z1, key="housing", s=0.045, cx=0.0, cy=0.0, rot_z=0.0):
    """khung xanh ngọc: bốn cột góc ôm khối w×d (khung lộ ra ngoài tấm ốp — kiểu AIC)"""
    ca, sa = math.cos(rot_z), math.sin(rot_z)
    for sx in (-1, 1):
        for sy in (-1, 1):
            px, py = sx * (w / 2), sy * (d / 2)
            b.box((s, s, z1 - z0), (cx + px * ca - py * sa, cy + px * sa + py * ca, (z0 + z1) / 2), key, bevel=0.008,
                  bev="top", rot=(0, 0, rot_z))


def code_plate(m, c, face, w=0.13, h=0.075, pivot=None):
    """nhãn mã máy: tấm tối + 4 vạch kem dày mỏng kiểu mã vạch + mấu vàng — chi tiết gần (LOD1 bỏ)"""
    if m.lod > 0:
        return
    b = m.part() if pivot is None else m.moving(pivot)
    cx, cy, cz = c
    sg = 1 if face[0] == "+" else -1
    ax = face[1]
    dr = (("-x",) if sg > 0 else ("+x",)) if ax == "x" else (("-y",) if sg > 0 else ("+y",))

    def put(du, dz, sw, sh, key, off):
        if ax == "x":
            b.box((0.008, sw, sh), (cx + sg * off, cy + du * -sg, cz + dz), key, bevel=0.0, bev="none", drop=dr)
        else:
            b.box((sw, 0.008, sh), (cx + du * sg, cy + sg * off, cz + dz), key, bevel=0.0, bev="none", drop=dr)

    put(0.0, 0.0, w, h, "void", 0.004)
    u = -w / 2 + 0.018
    for k, ww in enumerate((0.012, 0.006, 0.016, 0.006)):
        put(u + ww / 2, 0.006, ww, h * 0.5, "cream", 0.008)
        u += ww + 0.008
    put(w / 2 - 0.026, -h / 2 + 0.016, 0.032, 0.014, "arrow", 0.008)
    put(w / 2 - 0.026, h / 2 - 0.018, 0.032, 0.01, "creamDk", 0.008)


def base_deck(m, w, d, h=0.07, led_sides=("-y", "+y"), hazard=True, mouths=(-1, 1), led_len=0.62):
    """bệ thép tối hai tầng (A1c): khối đế tối + tấm mặt thép sáng hơn lùi vào + dải cảnh báo hai bên miệng băng ở mép ±X
    + dải LED bạc hà trên mặt đứng ±Y của bệ (màu theo trạng thái)"""
    b = m.part()
    h0 = h * 0.6
    b.box((w, d, h0), (0, 0, h0 / 2), "dark", bevel=0.018, bev="top")
    b.box((w - 0.05, d - 0.05, h - h0), (0, 0, h0 + (h - h0) / 2), "darkLt", bevel=0.012, bev="top")
    if hazard:
        for sx in mouths:
            for sy in (-1, 1):
                hazard_strip(m, (sx * (w / 2 - 0.045), sy * min(0.3, d / 2 - 0.13), h), 0.17, 0.045, rotz=math.pi / 2)
    for f in led_sides:
        sg = 1 if f[0] == "+" else -1
        if f[1] == "y":
            led_h(m, 0, sg * (d / 2 + 0.004), h0 * 0.5, w * led_len, f)
            if m.lod == 0:  # vạch LED nằm trên mặt bệ (đọc được từ camera xây nhìn xuống)
                g = m.glow("led")
                g.box((w * led_len * 0.8, 0.016, 0.004), (0, sg * (d / 2 - 0.036), h + 0.002), "status", bevel=0.0, bev="none")
        else:
            led_h(m, sg * (w / 2 + 0.004), 0, h0 * 0.5, d * led_len, f)


# ───────────────────────── danh mục ─────────────────────────
MODELS = {}


def model(mid, size, budget, family, label):
    def deco(fn):
        MODELS[mid] = {"fn": fn, "size": size, "budget": budget, "family": family, "label": label}
        return fn

    return deco


PORT_Z = 0.10  # mặt băng (khớp factoryGeo: mặt cao su y = 0,1)


def circ(r, n=8, a0=0.0):
    return [(r * math.cos(a0 + TAU * i / n), r * math.sin(a0 + TAU * i / n)) for i in range(n)]


def rectp(w, h):
    return [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)]


# ô atlas decal 4×4 (tex/decal_atlas.webp, 512²) — thứ tự cũng ghi vào models.json
DECAL = {"arrow": 0, "inlet": 1, "hazard": 2, "plug": 3, "plugOff": 4, "laneL": 5, "laneF": 6, "laneR": 7, "counter": 8,
         "funnel": 9, "bore": 10, "warn": 11, "bolt": 12, "n1": 13, "n2": 14, "n3": 15}


def decal_uv(cell, pad=0.006):
    i = DECAL[cell]
    c, r = i % 4, i // 4
    return (c / 4 + pad, 1 - (r + 1) / 4 + pad, (c + 1) / 4 - pad, 1 - r / 4 - pad)


def decal(m, cell, center, size, face="+z", rotz=0.0, pivot=None, name="decal", uv=None, kind="decal"):
    """decal phẳng (UV vào atlas) dán sát mặt; face = +z | +x | -x | +y | -y"""
    if m.lod > 0:
        return
    b = m.part(name if pivot is None else f"{pivot}_{name}", pivot, kind)
    w, h = (size, size) if not isinstance(size, (tuple, list)) else size
    cx, cy, cz = center
    q = [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)]
    ca, sa = math.cos(rotz), math.sin(rotz)
    q = [(x * ca - y * sa, x * sa + y * ca) for x, y in q]
    e = 0.004
    if face == "+z":
        pts = [(cx + x, cy + y, cz + e) for x, y in q]
    elif face == "+x":
        pts = [(cx + e, cy + x, cz + y) for x, y in q]
    elif face == "-x":
        pts = [(cx - e, cy - x, cz + y) for x, y in q]
    elif face == "-y":
        pts = [(cx + x, cy - e, cz + y) for x, y in q]
    else:  # +y
        pts = [(cx - x, cy + e, cz + y) for x, y in q]
    b.quad_uv(pts, uv or decal_uv(cell))


# art lượt 2: atlas trim vẽ tay (tex/trim_atlas.webp, 1024², 4×4 ô 256²) — hàng 0–1: vân lát liền (renderer chiếu theo pháp
# tuyến lên mặt lớn, chọn ô theo vai trò / màu đỉnh); hàng 2–3: decal số hiệu / ký hiệu NGUYÊN BẢN (alpha) dùng qua UV như decal_atlas.
TRIM = {"metalPaint": 0, "metalBare": 1, "grating": 2, "tread": 3, "rubber": 4, "hazard": 5, "grime": 6, "spare": 7,
        "n01": 8, "n02": 9, "n03": 10, "n04": 11, "symStore": 12, "symSplit": 13, "symGrab": 14, "symDock": 15}


def trim_uv(cell, pad=0.01):
    i = TRIM[cell]
    c, r = i % 4, i // 4
    return (c / 4 + pad, 1 - (r + 1) / 4 + pad, (c + 1) / 4 - pad, 1 - r / 4 - pad)


def tdecal(m, cell, center, size, face="+z", rotz=0.0, pivot=None):
    """decal số hiệu / ký hiệu từ atlas trim (lá `<id>_tdecal`, vật liệu decal_trim → cờ TRIM của renderer)"""
    decal(m, cell, center, size, face=face, rotz=rotz, pivot=pivot, name="tdecal", uv=trim_uv(cell), kind="tdecal")


def mouth(b, x, w=0.32, h=0.17, z0=0.06, frame="cream", depth=0.05, sign=1):
    """cửa băng ở mặt ±X: lòng tối + khung trên"""
    b.box((depth, w, h), (x, 0, z0 + h / 2), "dark", bevel=0.008, bev="top")
    b.box((depth + 0.02, w + 0.06, 0.035), (x + sign * 0.005, 0, z0 + h + 0.0175), frame, bevel=0.01, bev="top")


def tube(b, path, r, key, n=6, side=(0, 0, 1), detail=False, caps=True):
    b.sweep(path, circ(r, n), key, side=side, detail=detail, caps=caps, rnd=True)


# ═════════════════════════ 1 · Kho phát Kiện Mộc ═════════════════════════
@model("crateSrc", (0.90, 0.86, 1.05), (1300, 260), "machines", "Kho phát Kiện Mộc")
def build_crate_src(m):
    """A1d: lõi kho tối + mái phẳng sáng (dải lục chanh) + cẩu dầm trên mái vươn ra bãi kiện (+Y) có kiện treo — đọc là
    "bãi xuất kiện"; cửa cuốn ra ở +X trong khung kem"""
    b = m.part()
    base_deck(m, 0.88, 0.84, mouths=(1,))
    bolts(b, [(0.395, sy * 0.375) for sy in (-1, 1)], 0.07)
    CX, CY = -0.03, -0.07
    b.box((0.62, 0.58, 0.4), (CX, CY, 0.27), "bay", bevel=0.024)
    posts(b, 0.62, 0.58, 0.07, 0.47, key="roof", s=0.05, cx=CX, cy=CY)
    band(b, 0.62, 0.58, 0.2, key="bayLt", cx=CX, cy=CY)
    # ô cửa sổ mặt trước: lòng tối có kiện xếp bên trong (lộ hàng)
    b.box((0.36, 0.02, 0.17), (CX - 0.04, CY - 0.29, 0.33), "roof", bevel=0.006, drop=("+y",))
    b.box((0.32, 0.02, 0.13), (CX - 0.04, CY - 0.296, 0.33), "void", bevel=0.0, bev="none", drop=("+y",))
    for x in (-0.15, -0.02):
        b.box((0.1, 0.05, 0.09), (CX + x, CY - 0.29, 0.31), "woodLt", bevel=0.008)
    code_plate(m, (CX + 0.21, CY - 0.291, 0.36), "-y", w=0.08, h=0.06)
    led_v(m, CX - 0.27, CY - 0.292, 0.14, 0.44, "-y")
    # khung cửa ra kem + trống cuộn
    for yy in (-0.2, 0.2):
        b.box((0.07, 0.07, 0.46), (0.3, yy, 0.3), "roof", bevel=0.012, bev="top")
    b.cyl(0.05, 0.05, 0.44, (0.32, 0, 0.5), "bayLt", segs=8, axis="y", bevel=0.008)
    mouth(b, 0.335, w=0.38, h=0.03, z0=0.05, frame="roof")
    out_arrow(b, 0.405, 0.07, s=0.85)
    top = roof_slab(m, 0.72, 0.66, 0.47, cx=CX, cy=CY, accent="acLime", edge="-y", seams=1)
    # cẩu dầm: hai cột kem ngắn trên mái + dầm tối vươn qua bãi kiện + xe con + móc + kiện treo
    for sx in (-1, 1):
        b.box((0.05, 0.05, 0.16), (CX + sx * 0.2, -0.14, top + 0.08), "roofDk", bevel=0.008, bev="top")
        b.box((0.04, 0.68, 0.045), (CX + sx * 0.2, 0.09, top + 0.18), "bay", bevel=0.008)
    b.box((0.46, 0.05, 0.05), (CX, -0.14, top + 0.18), "bay", bevel=0.008)
    b.box((0.46, 0.04, 0.04), (CX, 0.42, top + 0.18), "acLime", bevel=0.006)
    b.box((0.18, 0.12, 0.07), (CX, 0.3, top + 0.2), "stripe", bevel=0.01)
    b.cyl(0.006, 0.006, 0.36, (CX, 0.3, top - 0.02), "dark", segs=4, bevel=0.0, detail=True)
    b.box((0.15, 0.15, 0.13), (CX, 0.3, top - 0.26), "woodLt", bevel=0.012)
    b.box((0.05, 0.155, 0.131), (CX, 0.3, top - 0.26), "woodDk", bevel=0.0, bev="none", detail=True)
    # bãi kiện (+Y): hai chồng kiện trên pallet
    for (x, y, z, s, k) in ((-0.25, 0.33, 0.07, 0.15, "woodLt"), (0.17, 0.33, 0.07, 0.15, "wood"), (0.17, 0.33, 0.22, 0.13, "woodLt")):
        b.box((s, s, s * 0.9), (x, y, z + s * 0.45), k, bevel=0.012)
        b.box((s * 0.3, s + 0.006, s * 0.91), (x, y, z + s * 0.455), "woodDk", bevel=0.0, bev="none", detail=True)
    b.box((0.6, 0.18, 0.025), (-0.04, 0.33, 0.0825), "woodDk", bevel=0.0, bev="top")
    status_lamp(m, (CX - 0.25, CY - 0.2, top), r=0.085)
    # doorRoll: cửa cuốn co giãn từ mép trên (scale z)
    m.pivot("doorRoll", (0.335, 0, 0.48))
    d = m.moving("doorRoll")
    d.box((0.025, 0.36, 0.39), (0.335, 0, 0.285), "steelLt", bevel=0.006, bev="top")
    for z in (0.17, 0.27, 0.37):
        d.box((0.03, 0.36, 0.012), (0.337, 0, z), "steel", bevel=0.0, bev="none", detail=True)
    d.box((0.035, 0.37, 0.03), (0.336, 0, 0.105), "stripe", bevel=0.006, bev="top")
    # feedPusher: tấm đẩy trong cửa
    m.pivot("feedPusher", (0.22, 0, 0.18))
    f = m.moving("feedPusher")
    f.box((0.04, 0.30, 0.16), (0.22, 0, 0.16), "darkLt", bevel=0.008, bev="top")
    f.box((0.12, 0.05, 0.05), (0.15, 0, 0.16), "steel", bevel=0.0, bev="none")
    m.port("port_out", (0.5, 0, PORT_Z), "+x")
    m.channel("doorRoll", "scale", "z", [0.12, 1.0], {"idle": 1.0, "working": [[0.0, 1.0], [0.25, 0.12], [0.85, 0.12],
                                                                             [1.0, 1.0]], "blocked": 0.55},
              "cửa cuốn: co theo trục đứng quanh mép trên; bị chặn = mở nửa hành trình")
    m.channel("feedPusher", "pos", "x", [0.0, 0.08], {"idle": 0.0, "working": [[0.3, 0.0], [0.5, 0.08], [0.8, 0.0]]},
              "đẩy 0,08 ô theo nhịp nhả")


# ═════════════════════════ 2 · Miệng mỏ Rây Cát ═════════════════════════
@model("sandSrc", (0.90, 0.90, 1.20), (1250, 260), "machines", "Miệng mỏ Rây Cát")
def build_sand_src(m):
    b = m.part()
    base_deck(m, 0.88, 0.88, mouths=(1,))
    bolts(b, [(sx * 0.405, sy * 0.405) for sx in (-1, 1) for sy in (-1, 1)], 0.07)
    # khối đá cắt phẳng (đa giác lệch), thấp để lộ phần thuôn của phễu
    rock = [(0.36, -0.06), (0.27, 0.27), (-0.05, 0.37), (-0.33, 0.25), (-0.38, -0.07), (-0.18, -0.35), (0.16, -0.33)]
    b.prism(rock, 0.06, 0.20, "stone", bevel=0.025, side_key="stoneDk")
    b.prism([(x * 0.7 - 0.03, y * 0.7 + 0.02) for x, y in rock], 0.20, 0.24, "stoneLt", bevel=0.016, bevel_top_only=True)
    # ba chân đỡ phễu
    for a in (math.radians(90), math.radians(210), math.radians(330)):
        x, y = 0.25 * math.cos(a) - 0.04, 0.25 * math.sin(a)
        b.cyl(0.026, 0.02, 0.56, (x, y, 0.50), "dark", segs=6, bevel=0.0, caps=False)
    # phễu giọt nước (ngược): bầu tròn kem trên, thân xanh thuôn xuống miệng
    prof = [(0.045, 0.36), (0.10, 0.45), (0.20, 0.58), (0.30, 0.71), (0.365, 0.83), (0.37, 0.93), (0.335, 1.0),
            (0.37, 1.0), (0.37, 1.045), (0.33, 1.045)]
    b.lathe(prof, (-0.04, 0, 0), "bayLt", segs=12, cap_bot=True, cap_top=True,
            row_keys={2: "bay", 3: "bay", 4: "roof", 5: "roof", 6: "acLime", 7: "roofDk", 8: "roofDk"})
    # máng xả về +X
    b.box((0.38, 0.13, 0.07), (0.15, 0, 0.27), "darkLt", bevel=0.012, rot=(0, math.radians(34), 0))
    mouth(b, 0.36, w=0.24, h=0.08, z0=0.06)
    out_arrow(b, 0.41, 0.07, s=0.75, y=0.27)
    # tủ điều khiển + đèn trạng thái ở góc trước phải (ngoài khối đá, không vướng chân phễu)
    # A1d: cabin điều khiển mái phẳng sáng (dải lục chanh) thay hộp đèn
    b.box((0.22, 0.22, 0.28), (0.28, -0.28, 0.21), "bay", bevel=0.016)
    b.box((0.14, 0.012, 0.08), (0.28, -0.391, 0.27), "void", bevel=0.0, bev="none")
    ctop = roof_slab(m, 0.26, 0.26, 0.35, cx=0.28, cy=-0.28, t=0.035, accent="acLime", edge="-y", tab=False, seams=0)
    status_lamp(m, (0.28, -0.28, ctop), r=0.085)
    vent(b, (0.28, -0.39, 0.15), 0.12, 0.06, "-y", n=2)
    # A1c: vòng LED quanh cổ phễu (đọc trạng thái từ trên cao), nhãn mã ở tủ, rãnh ghép tủ
    if m.lod == 0:
        g = m.glow("led")
        g.lathe([(0.333, 0.745), (0.352, 0.772), (0.352, 0.79)], (-0.04, 0, 0), "status", segs=12, cap_bot=False,
                cap_top=False)
        g.no_ao = True
    code_plate(m, (0.38, -0.28, 0.20), "+x", w=0.11, h=0.07)
    seam(b, (0.28, -0.38, 0.265), 0.2, "-y", vertical=False)
    tube(b, [(-0.40, 0.0, 1.03), (-0.42, 0.05, 0.86), (-0.31, 0.16, 0.56), (-0.25, 0.22, 0.30)], 0.014, "dark", n=6,
         side=(0, 0, 1), detail=True)
    # sieve: mặt rây trên miệng phễu (lắc ±0,04)
    m.pivot("sieve", (-0.04, 0, 1.045))
    sv = m.moving("sieve")
    sv.cyl(0.33, 0.33, 0.028, (-0.04, 0, 1.06), "steelLt", segs=12, bevel=0.008)
    sv.cyl(0.29, 0.29, 0.01, (-0.04, 0, 1.078), "sand", segs=12, bevel=0.0)
    for i in (-1.5, -0.5, 0.5, 1.5):
        L = 0.58 - abs(i) * 0.12
        sv.box((L, 0.016, 0.016), (-0.04, i * 0.12, 1.088), "dark", bevel=0.0, bev="none")
        sv.box((0.016, L, 0.016), (-0.04 + i * 0.12, 0, 1.088), "dark", bevel=0.0, bev="none")
    sv.box((0.08, 0.07, 0.07), (-0.40, 0, 1.06), "housingDk", bevel=0.012)  # khối rung
    # spoutGate: lá chắn ở đầu máng
    m.pivot("spoutGate", (0.32, 0, 0.22))
    g = m.moving("spoutGate")
    g.box((0.025, 0.15, 0.11), (0.32, 0, 0.17), "stripe", bevel=0.006)
    m.port("port_out", (0.5, 0, PORT_Z), "+x")
    m.channel("sieve", "pos", "x", [-0.04, 0.04], {"idle": 0.0, "working": [[0.0, 0.0], [0.2, 0.04], [0.4, -0.04],
                                                                         [0.6, 0.04], [0.8, 0.0]]},
              "lắc 0,08 ô theo nhịp nhả")
    m.channel("spoutGate", "rot", "y", [-1.1, 0.0], {"idle": 0.0, "working": [[0.7, 0.0], [0.8, -1.1], [1.0, 0.0]],
                                                     "blocked": -0.55}, "mở khi nhả; bị chặn = mở nửa")


# ═════════════════════════ 3 · Lò ép Vòm U ═════════════════════════
@model("press", (0.90, 0.82, 1.38), (2000, 340), "machines", "Lò ép Khung Bốn Cột")
def build_press(m):
    """A1d: khung ép bốn cột kem đỡ xà đầu = MÁI PHẲNG SÁNG (dải hổ phách), lõi bàn ép tối; mặt trước (−Y) HỞ — thấy búa ép
    + khuôn từ camera xây; xi-lanh thủy lực thép xuyên mái + hai bình tích áp; băng đi qua theo X"""
    b = m.part()
    base_deck(m, 0.88, 0.80)
    bolts(b, [(sx * 0.395, sy * 0.355) for sx in (-1, 1) for sy in (-1, 1)], 0.07)
    # bàn ép (lõi tối) + tấm khuôn thép
    b.box((0.64, 0.56, 0.17), (0, 0.0, 0.155), "bay", bevel=0.024)
    b.box((0.66, 0.58, 0.03), (0, 0.0, 0.245), "bayLt", bevel=0.01, bev="top")
    mouth(b, -0.33, w=0.30, h=0.12, z0=0.07, sign=-1, frame="roof")
    mouth(b, 0.33, w=0.30, h=0.12, z0=0.07, frame="roof")
    in_notch(b, -0.405, 0.07, s=0.85)
    out_arrow(b, 0.405, 0.07, s=0.85)
    gear(b, (-0.16, -0.28, 0.15), 0.07, 9, 0.018, face="-y", key="steelLt")
    gear(b, (-0.04, -0.28, 0.17), 0.05, 7, 0.018, face="-y", key="acAmber")
    # bốn cột kem (khung) + thanh giằng sau tối, mặt trước hở
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box((0.11, 0.11, 0.76), (sx * 0.27, sy * 0.22, 0.64), "roof", bevel=0.016, bev="top")
            b.box((0.115, 0.115, 0.03), (sx * 0.27, sy * 0.22, 0.31), "bayLt", bevel=0.0, bev="none", detail=True)
    b.box((0.44, 0.04, 0.6), (0.0, 0.245, 0.62), "bay", bevel=0.01)  # vách sau (tối) — búa nổi trên nền tối
    vent(b, (0.0, 0.265, 0.72), 0.2, 0.14, "+y")
    for sx in (-1, 1):
        b.box((0.02, 0.32, 0.5), (sx * 0.33, 0.0, 0.62), "bayLt", bevel=0.006, detail=True)  # má bên mỏng
        led_v(m, sx * 0.327, -0.222, 0.3, 0.92, "-y")
    # rèm an toàn: hai cột vàng mảnh ở mép trước
    for sx in (-1, 1):
        b.box((0.025, 0.025, 0.5), (sx * 0.2, -0.29, 0.52), "stripe", bevel=0.0, bev="none", detail=True)
    code_plate(m, (0.27, -0.276, 0.5), "-y", w=0.08, h=0.06)
    # xà đầu = mái phẳng sáng
    top = roof_slab(m, 0.72, 0.62, 1.0, accent="acAmber", edge="-y", seams=1)
    # xi-lanh thủy lực + hai bình tích áp trên mái
    b.cyl(0.15, 0.15, 0.04, (0, 0, top + 0.02), "bayLt", segs=12, bevel=0.0)
    b.cyl(0.125, 0.12, 0.18, (0, 0, top + 0.13), "steelLt", segs=12, bevel=0.014)
    b.cyl(0.13, 0.13, 0.025, (0, 0, top + 0.1), "acAmber", segs=12, bevel=0.0, detail=True)
    for sx in (-1, 1):
        b.cyl(0.05, 0.05, 0.14, (sx * 0.24, 0.17, top + 0.07), "roofDk", segs=8, bevel=0.012)
        tube(b, [(sx * 0.24, 0.17, top + 0.12), (sx * 0.14, 0.1, top + 0.16), (sx * 0.1, 0.06, top + 0.17)], 0.012, "copper",
             n=5, side=(0, 0, 1), detail=True)
    status_lamp(m, (0, 0, top + 0.22), r=0.09)
    # diePlate
    m.pivot("diePlate", (0, 0, 0.26))
    d = m.moving("diePlate")
    d.box((0.36, 0.34, 0.04), (0, 0, 0.28), "steel", bevel=0.01, bev="top")
    d.box((0.22, 0.22, 0.012), (0, 0, 0.305), "darkLt", bevel=0.0, bev="none")
    # ram (búa ép) treo dưới xà đầu
    m.pivot("ram", (0, 0, 0.62))
    r = m.moving("ram")
    r.cyl(0.05, 0.05, 0.36, (0, 0, 0.86), "steelLt", segs=8, bevel=0.0)
    r.box((0.36, 0.34, 0.09), (0, 0, 0.665), "bay", bevel=0.016)
    r.box((0.37, 0.35, 0.03), (0, 0, 0.605), "stripe", bevel=0.006, bev="top")
    r.box((0.22, 0.24, 0.05), (0, 0, 0.73), "acAmber", bevel=0.01, bev="top")
    # outShutter
    m.pivot("outShutter", (0.33, 0, 0.07))
    s = m.moving("outShutter")
    s.box((0.03, 0.30, 0.13), (0.335, 0, 0.135), "darkLt", bevel=0.008, bev="top")
    s.box((0.035, 0.31, 0.02), (0.335, 0, 0.19), "stripe", bevel=0.0, bev="none", detail=True)
    m.port("port_in", (-0.5, 0, PORT_Z), "-x", accepts="back+sides")
    m.port("port_out", (0.5, 0, PORT_Z), "+x")
    m.channel("ram", "pos", "z", [-0.30, 0.03],
              {"idle": 0.0, "working": [[0.0, 0.0], [0.12, -0.04], [0.5, -0.30], [0.62, -0.30], [0.9, 0.03], [1.0, 0.0]],
               "blocked": 0.0, "noPower": "freeze"},
              "khung theo tiến độ mẻ (0..1): hạ dự ứng 12 %, ép giữa mẻ, giữ ngắn, hồi + overshoot 0,03 ô")
    m.channel("diePlate", "pos", "z", [-0.025, 0.0], {"idle": 0.0, "working": [[0.5, 0.0], [0.56, -0.025], [0.7, 0.0]]},
              "nảy nhẹ khi ram chạm")
    m.channel("outShutter", "pos", "z", [0.0, 0.14], {"idle": 0.0, "working": [[0.92, 0.0], [0.96, 0.14], [1.0, 0.0]],
                                                      "blocked": 0.0}, "mở khi chốt mẻ; bị chặn: đóng + hiện vạch tồn")


# ═════════════════════════ 4 · Máy lắp Kẹp Đôi ═════════════════════════
@model("assembler", (0.88, 0.88, 1.05), (2300, 340), "machines", "Máy lắp Kẹp Đôi")
def build_assembler(m):
    b = m.part()
    base_deck(m, 0.86, 0.86)
    bolts(b, [(0.395, 0.395), (0.395, -0.395), (-0.395, 0.395)], 0.07)
    # A1c: thân tấm ốp kem có rãnh ghép + khung góc xanh ngọc; gờ mái xanh ngọc tách thân kem với hai nắp kẹp kem
    b.box((0.72, 0.72, 0.30), (0, 0, 0.21), "bay", bevel=0.03)
    posts(b, 0.72, 0.72, 0.07, 0.36, key="roof", s=0.05)
    band(b, 0.72, 0.72, 0.255, key="bayLt")
    b.box((0.76, 0.76, 0.05), (0, 0, 0.385), "roof", bevel=0.015, bev="top")
    b.box((0.72, 0.05, 0.012), (0, -0.355, 0.416), "acCyan", bevel=0.003, bev="top")
    gear(b, (0.1, -0.362, 0.2), 0.085, 10, 0.02, face="-y", key="steelLt")
    gear(b, (0.24, -0.362, 0.18), 0.06, 8, 0.02, face="-y", key="acCyan")
    for sy in (-1, 1):
        led_h(m, -0.06, sy * 0.364, 0.315, 0.40, "+y" if sy > 0 else "-y")
    code_plate(m, (-0.16, 0.362, 0.20), "+y", w=0.12, h=0.07)
    b.box((0.745, 0.745, 0.05), (0, 0, 0.10), "bayLt", bevel=0.0, bev="none", detail=True)
    # rãnh đầu ra chạy dọc X trên nóc + cửa ra
    b.box((0.80, 0.15, 0.03), (0.03, 0, 0.42), "dark", bevel=0.006, bev="top")
    mouth(b, 0.37, w=0.30, h=0.13, z0=0.07)
    mouth(b, -0.37, w=0.30, h=0.13, z0=0.07, sign=-1)
    out_arrow(b, 0.405, 0.07, s=0.8)
    in_notch(b, -0.405, 0.07, s=0.8)
    # bản lề hai bên
    for sy in (-1, 1):
        b.cyl(0.045, 0.045, 0.70, (0, sy * 0.33, 0.44), "darkLt", segs=8, axis="x", bevel=0.008)
        b.box((0.08, 0.04, 0.10), (-0.30, sy * 0.39, 0.30), "steel", bevel=0.008, detail=True)
        b.box((0.08, 0.04, 0.10), (0.30, sy * 0.39, 0.30), "steel", bevel=0.008, detail=True)
    decal(m, "plug", (-0.16, -0.371, 0.22), 0.10, face="-y")
    vent(b, (0.12, 0.371, 0.21), 0.22, 0.10, "+y")
    # cột đèn tín hiệu ở góc sau phải: đèn cao hơn mái kẹp, không vướng kẹp khi mở
    b.box((0.10, 0.10, 0.05), (-0.40, -0.40, 0.095), "dark", bevel=0.012)
    b.cyl(0.024, 0.02, 0.74, (-0.40, -0.40, 0.49), "steel", segs=8, bevel=0.0)
    tube(b, [(-0.37, -0.37, 0.12), (-0.345, -0.345, 0.16), (-0.33, -0.30, 0.22)], 0.012, "dark", n=6, side=(1, -1, 0),
         detail=True)
    status_lamp(m, (-0.40, -0.40, 0.86), r=0.09)
    # hai nắp mái cong (kẹp) — mặt cắt YZ đùn theo X; mô hình ở tư thế ĐÓNG
    shell = [(0.335, 0.44)] + arc_pts(0.0, 0.40, 0.40, 0.58, 1.50, 5) +         list(reversed(arc_pts(0.0, 0.40, 0.35, 0.64, 1.50, 5))) + [(0.285, 0.47)]
    for nm, sy in (("clampL", 1), ("clampR", -1)):
        m.pivot(nm, (0, sy * 0.33, 0.44))
        c = m.moving(nm)
        pts = [(y * sy, z) for y, z in shell]
        c.prism(pts, -0.33, 0.33, "roof", frame=frame_yz(), bevel=0.016, caps_only=True, inner_key="bay")
        # gân theo cung (giữa lam ngọc = màu chức năng) + dải an toàn ở mép kẹp
        for x in (-0.22, 0.0, 0.22):
            rib = [(x, sy * yy, zz) for yy, zz in arc_pts(0.0, 0.40, 0.41, 0.66, 1.46, 4)]
            c.sweep(rib, rectp(0.05 if x == 0.0 else 0.04, 0.022), "acCyan" if x == 0.0 else "roofDk", side=(1, 0, 0))
        c.box((0.66, 0.04, 0.03), (0, sy * 0.045, 0.79), "stripe", bevel=0.0, bev="none")
    # carriage: xe trượt trong rãnh
    m.pivot("carriage", (-0.22, 0, 0.43))
    k = m.moving("carriage")
    k.box((0.14, 0.13, 0.05), (-0.22, 0, 0.455), "steelLt", bevel=0.01)
    k.box((0.05, 0.10, 0.07), (-0.22, 0, 0.51), "copper", bevel=0.01, detail=True)
    m.port("port_in", (-0.5, 0, PORT_Z), "-x", accepts="back+sides")
    m.port("port_out", (0.5, 0, PORT_Z), "+x")
    m.channel("clampL", "rot", "x", [-0.75, 0.0], {"idle": -0.75, "working": [[0.0, -0.75], [0.18, 0.0], [0.8, 0.0],
                                                                            [1.0, -0.75]], "blocked": -0.75},
              "tư thế mô hình = khép; mở = −0,75 rad; khép lệch nhau nhẹ so với clampR (+0,04 tiến độ)")
    m.channel("clampR", "rot", "x", [0.0, 0.75], {"idle": 0.75, "working": [[0.04, 0.75], [0.22, 0.0], [0.82, 0.0],
                                                                          [1.0, 0.75]], "blocked": 0.75})
    m.channel("carriage", "pos", "x", [0.0, 0.50], {"idle": 0.0, "working": [[0.3, 0.0], [0.75, 0.5], [1.0, 0.0]],
                                                    "blocked": 0.0}, "chạy một lần mỗi mẻ")


# ═════════════════════════ 5 · Máy ghép Màng Hai Cổ ═════════════════════════
@model("fuser", (0.94, 0.94, 1.34), (1700, 360), "machines", "Máy ghép Màng Hai Cổ")
def build_fuser(m):
    b = m.part()
    base_deck(m, 0.92, 0.92)
    bolts(b, [(sx * 0.43, sy * 0.43) for sx in (-1, 1) for sy in (-1, 1)], 0.07)
    for k in range(3):  # khe gió trên thân tròn (phía trước, phải)
        a = -math.radians(35) - k * math.radians(28)
        b.box((0.014, 0.12, 0.07), (0.442 * math.cos(a), 0.442 * math.sin(a), 0.15), "dark", bevel=0.0, bev="none",
              rot=(0, 0, a), detail=True, drop=("-x",))
    # A1c: vách trụ ốp kem + gờ xanh ngọc, rãnh ghép vòng, vòng LED chân thân, mặt mâm xanh đậm
    b.lathe([(0.44, 0.06), (0.44, 0.22), (0.41, 0.26)], (0, 0, 0), "bay", segs=16, cap_bot=False, row_keys={1: "bayLt"})
    b.cyl(0.40, 0.40, 0.035, (0, 0, 0.2775), "roof", segs=16, bevel=0.01)
    b.lathe([(0.402, 0.27), (0.402, 0.29)], (0, 0, 0), "acViolet", segs=16, cap_bot=False, cap_top=False)
    if m.lod == 0:
        b.lathe([(0.446, 0.165), (0.446, 0.18)], (0, 0, 0), "bayLt", segs=16, cap_bot=False, cap_top=False)
        g = m.glow("led")
        g.lathe([(0.447, 0.092), (0.447, 0.108)], (0, 0, 0), "status", segs=16, cap_bot=False, cap_top=False)
        g.no_ao = True
    # bàn tròn
    b.cyl(0.27, 0.25, 0.07, (0.02, 0, 0.33), "steel", segs=14, bevel=0.012)
    b.cyl(0.17, 0.17, 0.01, (0.02, 0, 0.37), "darkLt", segs=14, bevel=0.0)
    mouth(b, 0.40, w=0.28, h=0.12, z0=0.07)
    out_arrow(b, 0.43, 0.07, s=0.75)
    decal(m, "plug", (0.31, -0.31, 0.30), 0.09, face="+z", rotz=math.radians(45))
    # hai cổ vào (thiên nga) từ góc sau ôm lên đỉnh, gặp nhau ở mũ trung tâm
    for sy, key in ((1, "cream"), (-1, "cream")):
        path = [(-0.30, sy * 0.30, 0.20), (-0.32, sy * 0.31, 0.55), (-0.29, sy * 0.27, 0.86), (-0.20, sy * 0.18, 1.06),
                (-0.07, sy * 0.07, 1.13), (0.0, sy * 0.0, 1.13)]
        b.sweep(path, circ(0.062, 8), "roof", side=(0.7, sy * 0.7, 0))
        b.cyl(0.085, 0.085, 0.05, (-0.30, sy * 0.30, 0.42), "bay", segs=10, bevel=0.01)
        b.cyl(0.08, 0.08, 0.04, (-0.315, sy * 0.30, 0.70), "acViolet", segs=10, bevel=0.0)
        # thân van ở chân cổ
        b.box((0.17, 0.17, 0.16), (-0.30, sy * 0.30, 0.16), "bayLt", bevel=0.02)
    code_plate(m, (-0.386, -0.30, 0.17), "-x", w=0.1, h=0.07)
    # mũ trung tâm + trụ dẫn
    b.lathe([(0.13, 1.06), (0.15, 1.10), (0.15, 1.17), (0.10, 1.22), (0.0, 1.235)], (0, 0, 0), "roof", segs=12,
            row_keys={0: "bay", 1: "acViolet"})
    b.cyl(0.035, 0.035, 0.30, (0, 0, 0.92), "steelLt", segs=8, bevel=0.0)
    status_lamp(m, (0, 0, 1.225), r=0.092)
    for sy in (1, -1):  # ống dầu từ thân van xuống đế
        tube(b, [(-0.20, sy * 0.30, 0.13), (-0.14, sy * 0.34, 0.12), (-0.05, sy * 0.40, 0.08)], 0.013, "dark", n=6,
             side=(0, 0, 1), detail=True)
    # pressDisc
    m.pivot("pressDisc", (0, 0, 0.62))
    p = m.moving("pressDisc")
    p.cyl(0.225, 0.215, 0.06, (0.02, 0, 0.60), "cream", segs=14, bevel=0.012)
    p.cyl(0.20, 0.20, 0.02, (0.02, 0, 0.56), "stripe", segs=14, bevel=0.0)
    p.cyl(0.07, 0.07, 0.12, (0.02, 0, 0.68), "steel", segs=8, bevel=0.0)
    # hai van: tay quay trên thân van (quay trục đứng)
    for nm, sy, key in (("inValveCore", 1, "copper"), ("inValveShell", -1, "steelLt")):
        m.pivot(nm, (-0.30, sy * 0.30, 0.24))
        v = m.moving(nm)
        v.cyl(0.03, 0.03, 0.06, (-0.30, sy * 0.30, 0.27), "dark", segs=6, bevel=0.0)
        v.cyl(0.075, 0.075, 0.02, (-0.30, sy * 0.30, 0.30), key, segs=10, bevel=0.0)
        v.box((0.17, 0.025, 0.02), (-0.30, sy * 0.30, 0.31), "dark", bevel=0.0, bev="none")
    m.port("port_in_core", (-0.5, 0.30, PORT_Z), "-x", item="CORE", node="inValveCore")
    m.port("port_in_shell", (-0.5, -0.30, PORT_Z), "-x", item="SHELL", node="inValveShell")
    m.port("port_out", (0.5, 0, PORT_Z), "+x")
    m.channel("pressDisc", "pos", "z", [-0.22, 0.0], {"idle": 0.0, "working": [[0.15, 0.0], [0.45, -0.22], [0.7, -0.22],
                                                                             [0.9, 0.0]], "blocked": 0.0,
                                                    "noPower": "freeze"}, "hạ ép màng lên bàn tròn")
    m.channel("inValveCore", "rot", "z", [0.0, 1.57], {"idle": 0.0, "working": [[0.0, 0.0], [0.12, 1.57], [0.9, 1.57],
                                                                              [1.0, 0.0]]}, "khép van khi bắt đầu mẻ")
    m.channel("inValveShell", "rot", "z", [0.0, 1.57], {"idle": 0.0, "working": [[0.04, 0.0], [0.16, 1.57], [0.9, 1.57],
                                                                               [1.0, 0.0]]})


# ═════════════════════════ 5b · Máy Tách Vỏ Bánh Đà (CRACK: 2 vỏ → tấm trước + mảnh phải) ═════════════════════════
@model("cracker", (0.92, 0.92, 0.92), (2000, 340), "machines", "Máy Tách Vỏ Bánh Đà")
def build_cracker(m):
    """máy nghiền hàm: phễu chữ V mở trên nóc (hàm động bên phải, hàm tĩnh bên trái), bánh đà lớn bên trái (+Y) nối
    mô-tơ bằng dây đai; đầu ra chính phía trước (+X, mũi tên vàng + số 1), đầu ra phụ bên phải (−Y, máng dốc + mũi tên
    nhỏ + số 2); vào ở sau (−X)."""
    b = m.part()
    base_deck(m, 0.90, 0.90)
    bolts(b, [(sx * 0.405, sy * 0.405) for sx in (-1, 1) for sy in (-1, 1)], 0.07)
    # A1c: thân ốp kem + khung góc xanh ngọc + rãnh ghép, gờ trên xanh ngọc, LED mặt ra, nhãn mã mặt vào
    b.box((0.66, 0.58, 0.27), (-0.02, 0.03, 0.205), "bay", bevel=0.03)
    posts(b, 0.66, 0.58, 0.07, 0.34, key="roof", s=0.045, cx=-0.02, cy=0.03)
    band(b, 0.66, 0.58, 0.24, key="bayLt", cx=-0.02, cy=0.03)
    b.box((0.68, 0.60, 0.035), (-0.02, 0.03, 0.3575), "roof", bevel=0.012, bev="top")
    gear(b, (-0.2, -0.26, 0.19), 0.075, 9, 0.02, face="-y", key="steelLt")
    led_h(m, 0.314, 0.235, 0.29, 0.14, "+x")
    code_plate(m, (-0.354, 0.22, 0.25), "-x", w=0.1, h=0.065)
    mouth(b, -0.36, w=0.30, h=0.12, z0=0.07, sign=-1)
    in_notch(b, -0.405, 0.07, s=0.85)
    mouth(b, 0.32, w=0.28, h=0.12, z0=0.07)
    out_arrow(b, 0.405, 0.07, s=0.85)
    decal(m, "n1", (0.40, 0.25, 0.07), 0.085, face="+z", rotz=-math.pi / 2)
    # đầu ra phụ (−Y): máng dốc từ đáy phễu ra mép phải + cửa + mũi tên nhỏ + số 2
    ang = math.atan2(0.16, 0.20)
    b.box((0.26, 0.24, 0.035), (0.06, -0.24, 0.27), "darkLt", bevel=0.01, rot=(-ang, 0, 0))
    for sx in (-1, 1):
        b.box((0.025, 0.24, 0.07), (0.06 + sx * 0.135, -0.24, 0.30), "housingDk", bevel=0.008, bev="top", rot=(-ang, 0, 0))
    b.box((0.26, 0.05, 0.11), (0.06, -0.335, 0.125), "dark", bevel=0.008, bev="top")
    b.box((0.30, 0.07, 0.035), (0.06, -0.34, 0.1975), "cream", bevel=0.01, bev="top")
    arrow_rot(b, 0.06, -0.405, 0.07, -math.pi / 2, s=0.62)
    decal(m, "n2", (-0.10, -0.41, 0.07), 0.085, face="+z", rotz=-math.pi / 2)
    # phễu chữ V (mặt cắt YZ đùn theo X): thành kem, lòng xanh đậm, mở trên nóc
    outer = [(-0.34, 0.80), (-0.12, 0.375), (0.12, 0.375), (0.34, 0.80)]
    inner = [(0.27, 0.80), (0.065, 0.45), (-0.065, 0.45), (-0.27, 0.80)]
    b.prism(outer + inner, -0.31, 0.13, "roof", frame=frame_yz(), bevel=0.026, caps_only=True, inner_key="bay")
    b.box((0.44, 0.05, 0.012), (-0.09, -0.32, 0.806), "acCoral", bevel=0.003, bev="top")
    decal(m, "hazard", (-0.09, -0.305, 0.80), (0.36, 0.06), face="+z")
    k = 0.205 / 0.35
    tilt = math.atan(k)

    def wy(z):
        return 0.065 + (z - 0.45) * k

    # hàm tĩnh (bên +Y): gân răng dọc theo thành trong (lòng phễu vẫn đọc là phễu, không thành "tấm màn")
    for xx in (-0.25, -0.15, -0.05, 0.05):
        b.box((0.03, 0.03, 0.30), (xx, wy(0.61) - 0.012, 0.61), "steel", bevel=0.0, bev="none", rot=(-tilt, 0, 0))
    # vỏ đang chờ nghiền ở đáy chữ V
    for (x, y, z, r) in ((-0.20, 0.0, 0.48, 0.4), (-0.04, 0.01, 0.475, -0.6), (-0.12, -0.01, 0.53, 1.1)):
        b.box((0.075, 0.06, 0.05), (x, y, z), "ceramic", bevel=0.0, bev="none", rot=(r * 0.3, 0.2, r))
    # jaw: hàm động (bên −Y) treo trên trục ở mép phễu, lắc vào tâm
    m.pivot("jaw", (-0.09, -0.245, 0.78))
    j = m.moving("jaw")
    j.cyl(0.03, 0.03, 0.46, (-0.09, -0.245, 0.78), "steel", segs=8, axis="x", bevel=0.006)
    j.box((0.38, 0.04, 0.30), (-0.09, -(wy(0.60) - 0.025), 0.60), "darkLt", bevel=0.01, rot=(tilt, 0, 0))
    for xx in (-0.20, -0.09, 0.02):
        j.box((0.03, 0.03, 0.28), (xx, -(wy(0.60) - 0.045), 0.60), "dark", bevel=0.0, bev="none", rot=(tilt, 0, 0))
    j.box((0.38, 0.03, 0.028), (-0.09, -(wy(0.47) - 0.03), 0.47), "stripe", bevel=0.0, bev="none", rot=(tilt, 0, 0))
    # bánh đà bên +Y + gối trục + mô-tơ sau-trái + dây đai
    FX, FY, FZ, FR = 0.02, 0.395, 0.53, 0.29
    b.box((0.14, 0.07, 0.16), (FX, 0.335, FZ - 0.02), "housingDk", bevel=0.014)
    b.box((0.10, 0.06, FZ - 0.07), (FX, 0.335, (FZ - 0.07) / 2 + 0.07), "housingDk", bevel=0.012, bev="top")
    MX, MZ = -0.33, 0.20
    b.box((0.17, 0.12, 0.04), (MX, 0.38, 0.09), "dark", bevel=0.01)
    b.cyl(0.085, 0.085, 0.10, (MX, 0.38, MZ), "housing", segs=8, axis="y", bevel=0.014)
    b.cyl(0.05, 0.05, 0.03, (MX, 0.445, MZ), "steel", segs=8, axis="y", bevel=0.006)
    for zo in (-1, 1):
        b.sweep([(MX, 0.445, MZ + zo * 0.045), (FX, 0.445, FZ + zo * 0.07)], rectp(0.022, 0.012), "dark", side=(0, 1, 0))
    status_lamp(m, (0.33, -0.33, 0.36), r=0.09, pod=(0.18, 0.18, 0.29))
    m.pivot("flywheel", (FX, FY, FZ))
    w = m.moving("flywheel")
    ring = [(FX + FR * math.cos(TAU * i / 12), FY, FZ + FR * math.sin(TAU * i / 12)) for i in range(12)]
    w.sweep(ring, rectp(0.06, 0.05), "darkLt", side=(0, 1, 0), closed_path=True)
    w.sweep([(FX + (FR + 0.002) * math.cos(TAU * i / 12), FY, FZ + (FR + 0.002) * math.sin(TAU * i / 12))
             for i in range(3, 7)], rectp(0.064, 0.03), "acCoral", side=(0, 1, 0))
    for i in range(3):
        w.box((FR * 1.9, 0.03, 0.04), (FX, FY, FZ), "dark", bevel=0.0, bev="none", rot=(0, TAU * i / 6 + 0.3, 0))
    w.cyl(0.06, 0.06, 0.08, (FX, FY, FZ), "steel", segs=8, axis="y", bevel=0.01)
    w.cyl(0.035, 0.035, 0.11, (FX, FY + 0.01, FZ), "cream", segs=8, axis="y", bevel=0.0)
    m.no_cull.add("flywheel")
    # sideGate: cánh cửa đầu ra phụ (bản lề trên, mở ra ngoài)
    m.pivot("sideGate", (0.06, -0.365, 0.18))
    g = m.moving("sideGate")
    g.box((0.25, 0.02, 0.11), (0.06, -0.365, 0.125), "steel", bevel=0.006, bev="top")
    g.box((0.255, 0.025, 0.02), (0.06, -0.365, 0.08), "stripe", bevel=0.0, bev="none", detail=True)
    m.port("port_in", (-0.5, 0, PORT_Z), "-x", accepts="back+sides", item="SHELL")
    m.port("port_out", (0.5, 0, PORT_Z), "+x", item="PLATE", note="đầu ra chính (tấm)")
    m.port("port_out2", (0, -0.5, PORT_Z), "-y", item="SHARD", note="đầu ra phụ (mảnh) — mặt phải, không nhận nhập")
    m.channel("jaw", "rot", "x", [0.0, 0.16],
              {"idle": 0.0, "working": [[0.0, 0.0], [0.14, 0.16], [0.28, 0.0], [0.42, 0.16], [0.56, 0.0], [0.7, 0.16],
                                        [0.84, 0.0], [1.0, 0.0]], "blocked": 0.0, "noPower": "freeze"},
              "ba nhịp nghiền mỗi mẻ (80 tick); dương = đáy hàm khép vào tâm")
    m.channel("flywheel", "rot", "y", [0.0, TAU], {"idle": 0.0, "working": "spin 1,2 vòng/s", "blocked": "stop",
                                                   "noPower": "freeze"}, "bánh đà quay khi máy chạy, đứng khi tắc / mất điện")
    m.channel("sideGate", "rot", "x", [-1.0, 0.0], {"idle": 0.0, "working": [[0.0, 0.0], [0.86, 0.0], [0.92, -1.0],
                                                                          [0.98, -1.0], [1.0, 0.0]], "blocked": 0.0},
              "mở ra ngoài khi nhả mảnh (cuối mẻ)")
    m.notes.append("CRACK (defs.ts RECIPE.CRACK): 2 SHELL → PLATE ở port_out (+X) + SHARD ở port_out2 (mặt phải −Y → three +Z)")


# ═════════════════════════ 6 · Tay Gắp Bản Lề ═════════════════════════
# art lượt 2: robot gắp công nghiệp — đế tròn tối + mâm xoay KEM (mái phẳng nhỏ) + vành vàng; cẳng tay hộp VÀNG TÍN HIỆU (màu chức
# năng nhóm hậu cần) trên khớp tối, xi-lanh thủy lực thép lộ ở mặt trước (phía máy quay), cổ tay mô-tơ tối, kẹp hai ngón to có đệm
# cao su → đọc được mở / đóng ở camera xây. Kênh / pivot / neo tay giữ nguyên lượt trước.
INS_HAND = (0.68, 0.0, 0.25)


def inserter_base(b, r=0.36, m=None):
    b.cyl(r, r, 0.06, (0, 0, 0.03), "dark", segs=8, bevel=0.022, rot=(0, 0, math.pi / 8))
    b.cyl(r - 0.035, r - 0.035, 0.012, (0, 0, 0.066), "darkLt", segs=8, bevel=0.0, rot=(0, 0, math.pi / 8))
    ri = r * 0.8
    bolts(b, [(ri * math.cos(a), ri * math.sin(a)) for a in (math.radians(45), math.radians(-45), math.radians(135))], 0.072)
    # cột chân: lõi tối, vành kem giữa (đọc như khối "mái" nhỏ của chân), cổ thép trên
    b.lathe([(0.19, 0.06), (0.19, 0.13), (0.2, 0.13), (0.2, 0.165), (0.16, 0.18), (0.148, 0.28)], (0, 0, 0), "bay", segs=12,
            cap_bot=False, row_keys={1: "roof", 2: "roof", 3: "roofDk", 4: "bayLt"})
    if m is not None:
        # A1c: vòng LED chân cột + hai dải cảnh báo vùng tay quét (phía lấy / phía thả)
        if m.lod == 0:
            g = m.glow("led")
            g.lathe([(0.193, 0.075), (0.193, 0.09)], (0, 0, 0), "status", segs=10, cap_bot=False, cap_top=False)
            g.no_ao = True
        for sx in (-1, 1):
            hazard_strip(m, (sx * (r - 0.075), 0.0, 0.073), 0.16, 0.04, rotz=math.pi / 2)


def gripper(m, pivot, x, z_pivot, finger_h=0.12):
    """kẹp hai ngón (pivot jawL / jawR trượt theo ±Y): ngón thép sáng dày + đệm cao su mặt trong + mũi vát"""
    for nm, sy in (("jawL", 1), ("jawR", -1)):
        m.pivot(nm, (x, sy * 0.035, z_pivot), pivot)
        j = m.moving(nm)
        j.box((0.055, 0.024, finger_h), (x, sy * 0.042, z_pivot - finger_h / 2 + 0.01), "steelLt", bevel=0.007)
        j.box((0.045, 0.01, 0.055), (x, sy * 0.027, z_pivot - finger_h + 0.04), "rubber", bevel=0.0, bev="none", detail=True)
        j.box((0.058, 0.03, 0.016), (x, sy * 0.044, z_pivot + 0.005), "acLogi", bevel=0.004, bev="top", detail=True)


@model("inserter", (0.72, 0.72, 0.86), (1250, 220), "machines", "Tay Gắp Bản Lề")
def build_inserter(m):
    b = m.part()
    inserter_base(b, m=m)
    a = math.radians(-145)
    status_lamp(m, (0.235 * math.cos(a), 0.235 * math.sin(a), 0.072), r=0.082)
    tdecal(m, "symGrab", (0.0, -0.255, 0.073), 0.11)
    m.pivot("yawPivot", (0, 0, 0.28))
    y = m.moving("yawPivot")
    # mâm xoay kem + vành vàng
    y.cyl(0.175, 0.17, 0.05, (0, 0, 0.305), "roof", segs=12, bevel=0.014)
    y.cyl(0.179, 0.179, 0.014, (0, 0, 0.287), "acLogi", segs=12, bevel=0.0, detail=True)
    # vai: hai má tối + trục vai thép, nắp vàng
    for sy in (-1, 1):
        y.box((0.15, 0.034, 0.17), (0.0, sy * 0.071, 0.405), "bay", bevel=0.014)
        y.cyl(0.042, 0.042, 0.012, (0.0, sy * 0.094, 0.42), "acLogi", segs=10, axis="y", bevel=0.0, detail=True)
    y.cyl(0.05, 0.05, 0.2, (0, 0, 0.42), "steelLt", segs=10, axis="y", bevel=0.008)
    # đối trọng: khối tối + tấm kem trên (đỉnh 0,43 — tay lọc đặt phễu đỏ lên đây)
    y.box((0.12, 0.13, 0.08), (-0.12, 0, 0.385), "bay", bevel=0.014)
    y.box((0.13, 0.14, 0.012), (-0.12, 0, 0.43), "roof", bevel=0.004, bev="top")
    # cẳng trên: dầm hộp vàng + gân tối hai bên
    y.sweep([(0.0, 0, 0.42), (0.28, 0, 0.72)], rectp(0.09, 0.075), "acLogi", side=(0, 1, 0))
    y.sweep([(0.035, 0, 0.462), (0.245, 0, 0.687)], rectp(0.094, 0.022), "bay", side=(0, 1, 0), detail=True)
    # xi-lanh thủy lực mặt trước (−Y, phía máy quay): ống tối + cần thép sáng
    tube(y, [(-0.05, -0.062, 0.36), (0.07, -0.062, 0.5)], 0.02, "darkLt", n=8, side=(0, 1, 0))
    tube(y, [(0.07, -0.062, 0.5), (0.17, -0.062, 0.615)], 0.011, "steelLt", n=6, side=(0, 1, 0), detail=True)
    tube(y, [(-0.05, 0.055, 0.40), (0.06, 0.055, 0.52), (0.24, 0.052, 0.72)], 0.011, "dark", n=6, side=(0, 1, 0), detail=True)
    m.pivot("elbow", (0.28, 0, 0.72), "yawPivot")
    e = m.moving("elbow")
    e.cyl(0.064, 0.064, 0.135, (0.28, 0, 0.72), "bay", segs=10, axis="y", bevel=0.01)
    for sy in (-1, 1):
        e.cyl(0.046, 0.046, 0.012, (0.28, sy * 0.07, 0.72), "steelLt", segs=10, axis="y", bevel=0.0, detail=True)
    e.sweep([(0.28, 0, 0.72), (0.66, 0, 0.43)], rectp(0.07, 0.056), "acLogi", side=(0, 1, 0))
    e.sweep([(0.52, 0, 0.534), (0.6, 0, 0.473)], rectp(0.076, 0.062), "bay", side=(0, 1, 0))
    # cổ tay: mô-tơ tối + nắp thép + bàn kẹp
    e.cyl(0.05, 0.05, 0.06, (0.68, 0, 0.405), "bay", segs=10, bevel=0.01)
    e.cyl(0.054, 0.054, 0.012, (0.68, 0, 0.44), "steelLt", segs=10, bevel=0.0, detail=True)
    e.box((0.09, 0.13, 0.035), (0.68, 0, 0.36), "darkLt", bevel=0.01)
    gripper(m, "elbow", 0.68, 0.34)
    m.anchor("handAnchor", INS_HAND, "elbow")
    m.channel("yawPivot", "rot", "z", [0.0, math.pi], {"idle": math.pi, "working": [[0.0, math.pi], [0.5, 0.0], [1.0, math.pi]],
                                                       "blocked": 0.0},
              "0 = phía thả (+X), π = phía lấy (−X); đi 10 tick + về 10 tick; bị chặn: giữ món ở đầu thả")
    m.channel("elbow", "rot", "y", [-0.45, 0.08], {"idle": 0.0, "working": [[0.0, 0.08], [0.1, -0.35], [0.4, -0.35],
                                                                          [0.5, 0.08], [0.6, -0.35], [0.9, -0.35],
                                                                          [1.0, 0.08]]},
              "âm = nâng cẳng tay khi quay; +0,08 = hạ chạm món")
    m.channel("jawL", "pos", "y", [0.0, 0.025], {"idle": 0.025, "working": [[0.0, 0.025], [0.04, 0.0], [0.5, 0.0],
                                                                         [0.54, 0.025]], "blocked": 0.0})
    m.channel("jawR", "pos", "y", [-0.025, 0.0], {"idle": -0.025, "working": [[0.0, -0.025], [0.04, 0.0], [0.5, 0.0],
                                                                           [0.54, -0.025]], "blocked": 0.0})
    m.notes.append("tầm với: tay ở x = 0,68 khi yaw 0 (vào 0,18 ô của ô kề); chu kỳ working = một lần lấy → thả → về; "
                   "art lượt 2: kẹp mở 0,025 / đóng 0 theo kênh jawL / jawR (idle mở, đang mang món đóng, bị chặn giữ đóng)")


# ═════════════════════════ 6b · Tay lọc (lớp phủ lên tay gắp) ═════════════════════════
@model("filterInserter", (0.72, 0.72, 0.86), (80, 30), "machines", "Tay gắp lọc (phủ lên mẫu 6)")
def build_filter_inserter(m):
    decal(m, "funnel", (-0.215, 0.0, 0.074), 0.14, face="+z", rotz=math.pi / 2)
    m.pivot("yawPivot", (0, 0, 0.28))
    f = m.moving("yawPivot")
    if m.lod == 0:
        f.lathe([(0.012, 0.436), (0.025, 0.456), (0.065, 0.506), (0.065, 0.521)], (-0.12, 0, 0), "verm", segs=8,
                cap_bot=True, cap_top=True)
    else:
        f.cyl(0.02, 0.065, 0.08, (-0.12, 0, 0.48), "verm", segs=5, bevel=0.0)
    m.notes.append("lớp phủ: gắn filterInserter_decal vào gốc và filterInserter_yawPivot_m vào inserter_yawPivot")


# ═════════════════════════ 7 · Tay Tầm Xa ═════════════════════════
@model("longInserter", (0.76, 0.76, 0.94), (1250, 240), "machines", "Tay Tầm Xa")
def build_long_inserter(m):
    b = m.part()
    inserter_base(b, r=0.38, m=m)
    a = math.radians(-145)
    status_lamp(m, (0.25 * math.cos(a), 0.25 * math.sin(a), 0.072), r=0.085)
    tdecal(m, "symGrab", (0.02, -0.27, 0.073), 0.11)
    m.pivot("yawPivot", (0, 0, 0.28))
    y = m.moving("yawPivot")
    y.cyl(0.18, 0.175, 0.05, (0, 0, 0.305), "roof", segs=12, bevel=0.012)
    y.cyl(0.184, 0.184, 0.014, (0, 0, 0.287), "acLogi", segs=12, bevel=0.0, detail=True)
    # tháp cần: lõi tối + khung kem góc + mái kem (mảng sáng trên nền tối)
    y.box((0.15, 0.14, 0.38), (0.02, 0, 0.52), "bay", bevel=0.02)
    posts(y, 0.16, 0.15, 0.34, 0.70, key="roof", s=0.034, cx=0.02)
    y.box((0.19, 0.18, 0.03), (0.02, 0, 0.71), "roof", bevel=0.01, bev="top")
    vent(y, (0.098, 0.0, 0.56), 0.09, 0.12, "+x")
    # bình đối trọng chữ D (mặt phẳng hướng +X) — tối, nắp kem
    dpts = [(-0.08, -0.13)] + arc_pts(-0.08, 0.0, 0.13, -math.pi / 2, -3 * math.pi / 2, 7)[1:-1] + [(-0.08, 0.13)]
    dpts = [(x - 0.04, yy) for x, yy in dpts]
    y.prism(dpts, 0.36, 0.6, "bay", bevel=0.02)
    y.prism([(x * 0.98 - 0.002, yy * 0.98) for x, yy in dpts], 0.6, 0.625, "roof", bevel=0.008, bevel_top_only=True)
    y.box((0.03, 0.27, 0.05), (-0.125, 0, 0.49), "acLogi", bevel=0.0, bev="none", detail=True)
    # ống bao cần: hộp vàng tín hiệu, gờ tối trên
    y.box((0.72, 0.11, 0.10), (0.28, 0, 0.76), "acLogi", bevel=0.022)
    y.box((0.66, 0.05, 0.012), (0.27, 0, 0.814), "bay", bevel=0.0, bev="none", detail=True)
    bolts(y, [(x, sy * 0.04) for x in (0.0, 0.48) for sy in (-1, 1)], 0.81, r=0.011)
    y.box((0.06, 0.12, 0.11), (0.61, 0, 0.76), "bay", bevel=0.01)
    m.pivot("boomSlide", (0.62, 0, 0.76), "yawPivot")
    s = m.moving("boomSlide")
    s.box((1.02, 0.07, 0.065), (0.15, 0, 0.76), "steelLt", bevel=0.01)
    s.box((0.08, 0.09, 0.08), (0.66, 0, 0.76), "bay", bevel=0.012)
    s.cyl(0.022, 0.022, 0.30, (0.66, 0, 0.59), "steelLt", segs=6, bevel=0.0)
    s.cyl(0.045, 0.045, 0.05, (0.66, 0, 0.42), "bay", segs=10, bevel=0.008)
    s.box((0.09, 0.13, 0.035), (0.66, 0, 0.36), "darkLt", bevel=0.01)
    gripper(m, "boomSlide", 0.66, 0.33)
    m.anchor("handAnchor", (0.66, 0, 0.24), "boomSlide")
    m.channel("yawPivot", "rot", "z", [0.0, math.pi], {"idle": math.pi, "working": [[0.0, math.pi], [0.5, 0.0], [1.0, math.pi]],
                                                       "blocked": 0.0}, "đi 12 tick + về 12 tick")
    m.channel("boomSlide", "pos", "x", [0.0, 0.98], {"idle": 0.98, "working": [[0.0, 0.98], [0.2, 0.3], [0.3, 0.3],
                                                                             [0.5, 0.98], [0.7, 0.3], [0.8, 0.3],
                                                                             [1.0, 0.98]], "blocked": 0.98},
              "0,98 → tay ở 1,64 ô (ô c±2); thu cần khi quay để không quét ô bên")
    m.channel("jawL", "pos", "y", [0.0, 0.025], {"idle": 0.025, "working": [[0.0, 0.025], [0.04, 0.0], [0.5, 0.0],
                                                                         [0.54, 0.025]], "blocked": 0.0})
    m.channel("jawR", "pos", "y", [-0.025, 0.0], {"idle": -0.025, "working": [[0.0, -0.025], [0.04, 0.0], [0.5, 0.0],
                                                                           [0.54, -0.025]], "blocked": 0.0})


# ═════════════════════════ 8 · Chia Ba Guồng ═════════════════════════
# art lượt 2: lõi bát giác đều TỐI thấp + MÁI VÀNH KEM (vành bát giác, lỗ giữa lộ MÂM GẠT xoay có lá gạt vàng) + dải lam trời (màu
# chức năng) ở ba mép ra; mỗi cửa ra có GUỒNG con lăn thép lộ dưới nắp kem (quay khi chia); cửa vào sau có chữ V.
SPL_R = 0.43  # bán kính đỉnh bát giác đều (mặt phẳng cách tâm 0,397)


def oct_reg(r, z=None):
    return circ(r, 8, math.pi / 8)


@model("splitter", (0.95, 0.92, 0.52), (1350, 240), "machines", "Chia Ba Guồng")
def build_splitter(m):
    b = m.part()
    base_deck(m, 0.92, 0.90, h=0.06, led_sides=())
    bolts(b, [(sx * 0.42, sy * 0.41) for sx in (-1, 1) for sy in (-1, 1)], 0.06)
    ap = SPL_R * math.cos(math.pi / 8)
    b.prism(oct_reg(SPL_R), 0.06, 0.22, "bay", bevel=0.02, bevel_top_only=True)
    if m.lod == 0:
        # mái vành kem: bát giác ngoài 0,44 / lỗ trong 0,19 (lathe 8 cạnh) + lòng tối sâu
        b.lathe([(0.445, 0.22), (0.445, 0.27), (0.435, 0.285), (0.205, 0.285), (0.19, 0.27), (0.19, 0.235)], (0, 0, 0), "roof",
                segs=8, start=math.pi / 8, cap_bot=False, cap_top=False, row_keys={4: "roofDk", 5: "bay"})
        b.cyl(0.19, 0.19, 0.01, (0, 0, 0.232), "void", segs=16, bevel=0.0)
        for i in range(8):  # mạch tấm mái (8 tấm)
            a = math.pi / 8 + TAU * i / 8
            b.box((0.24, 0.008, 0.004), (0.315 * math.cos(a), 0.315 * math.sin(a), 0.287), "roofDk", bevel=0.0, bev="none",
                  rot=(0, 0, a), detail=True)
    else:
        b.prism(oct_reg(0.445), 0.22, 0.285, "roof", bevel=0.0)
        b.cyl(0.19, 0.19, 0.01, (0, 0, 0.29), "void", segs=8, bevel=0.0)
    # LED trên bốn mặt vát góc của lõi
    for i in range(4):
        a = math.pi / 4 + i * math.pi / 2
        ca, sa = math.cos(a), math.sin(a)
        tx, ty = -sa, ca
        half = 0.11
        p0 = ((ap + 0.006) * ca - tx * half, (ap + 0.006) * sa - ty * half, 0.15)
        p1 = ((ap + 0.006) * ca + tx * half, (ap + 0.006) * sa + ty * half, 0.15)
        led(m, p0, p1)
    # ba cửa ra (trái / trước / phải): miệng tối + GUỒNG con lăn lộ + nắp kem nghiêng + dải lam trời trên mái
    rolls = (("rollF", 0.0, "y"), ("rollL", math.pi / 2, "x"), ("rollR", -math.pi / 2, "x"))
    for nm, ang, ax in rolls:
        ca, sa = math.cos(ang), math.sin(ang)
        b.box((0.06, 0.30, 0.15), (0.40 * ca, 0.40 * sa, 0.135), "void", bevel=0.0, bev="none", rot=(0, 0, ang))
        for s_ in (-1, 1):  # má bên miệng
            px, py = 0.415, s_ * 0.165
            b.box((0.07, 0.03, 0.19), (px * ca - py * sa, px * sa + py * ca, 0.155), "bayLt", bevel=0.006, rot=(0, 0, ang))
        px = 0.425
        b.box((0.1, 0.36, 0.03), (px * ca, px * sa, 0.262), "roof", bevel=0.01, bev="top", rot=(0, 0.25, ang))
        b.box((0.035, 0.3, 0.012), (0.388 * ca, 0.388 * sa, 0.292), "acSky", bevel=0.003, bev="top", rot=(0, 0, ang))
        m.pivot(nm, (0.43 * ca, 0.43 * sa, 0.15))
        r = m.moving(nm)
        r.cyl(0.048, 0.048, 0.27, (0.43 * ca, 0.43 * sa, 0.15), "steelLt", segs=10, axis="y", bevel=0.006, rot=(0, 0, ang))
        for k in range(3):  # gân trống (đọc được chuyển động quay)
            aa = TAU * k / 3
            r.box((0.012, 0.262, 0.012), (0.43 * ca + 0.05 * math.cos(aa) * ca, 0.43 * sa + 0.05 * math.cos(aa) * sa,
                                          0.15 + 0.05 * math.sin(aa)), "bay", bevel=0.0, bev="none", rot=(0, 0, ang),
                  detail=True)
        m.no_cull.add(nm)
        m.channel(nm, "rot", ax, [0.0, TAU], {"idle": "hold", "working": "spin 1,2 vòng/s", "blocked": "hold"},
                  "guồng con lăn cửa ra: quay khi bộ chia đang chuyển món")
    b.box((0.05, 0.28, 0.12), (-0.40, 0, 0.12), "void", bevel=0.0, bev="none")
    in_notch(b, -0.43, 0.06, s=0.75)
    for cell, ang in (("laneL", math.pi / 2), ("laneF", 0.0), ("laneR", -math.pi / 2)):
        ca, sa = math.cos(ang), math.sin(ang)
        decal(m, cell, (0.31 * ca - 0.12 * sa, 0.31 * sa + 0.12 * ca, 0.286), 0.07, face="+z", rotz=-math.pi / 2 + ang * 0)
    tdecal(m, "symSplit", (-0.31, 0.0, 0.286), 0.1, rotz=0.0)
    status_lamp(m, (-0.25, 0.17, 0.285), r=0.085)
    m.pivot("selector", (0, 0, 0.33))
    s = m.moving("selector")
    s.cyl(0.165, 0.165, 0.022, (0, 0, 0.25), "steel", segs=14, bevel=0.006)
    s.cyl(0.07, 0.065, 0.05, (0, 0, 0.285), "bay", segs=10, bevel=0.01)
    vane = [(0.2, 0.0), (0.1, 0.06), (0.1, 0.028), (-0.05, 0.034), (-0.05, -0.034), (0.1, -0.028), (0.1, -0.06)]
    s.prism(vane, 0.262, 0.33, "acLogi", bevel=0.01, bevel_top_only=True)
    s.cyl(0.03, 0.03, 0.03, (0, 0, 0.345), "steelLt", segs=8, bevel=0.006)
    m.port("port_in", (-0.5, 0, PORT_Z), "-x")
    m.port("port_L", (0, 0.5, PORT_Z), "+y", lane="L")
    m.port("port_F", (0.5, 0, PORT_Z), "+x", lane="F")
    m.port("port_R", (0, -0.5, PORT_Z), "-y", lane="R")
    m.channel("selector", "rot", "z", [-math.pi / 2, math.pi / 2],
              {"idle": "hold", "L": math.pi / 2, "F": 0.0, "R": -math.pi / 2, "working": "lane"},
              "gạt về ngả đã nhận (L = +π/2, F = 0, R = −π/2), nội suy 4 tick")


# ═════════════════════════ 9 · Kho Đệm Vành Thấp ═════════════════════════
# art lượt 2: lõi tối vuông + MÁI PHẲNG KEM (dải ngọc lục mép trước + vấu) nổi trên khe bóng; mặt trước (−Y, phía máy quay) là
# KHOANG KỆ mở: hai cột kem ôm giá thép hai tầng chất kiện gỗ — lộ "kho" ngay từ camera xây; cột thước tồn ở góc trước trái (con
# trượt vàng leo theo tồn); miệng vào −X / ra +X có khung kem + nắp lật; mái có nắp hầm + quạt gió; số hiệu stencil trên cột.
@model("chest", (0.90, 0.90, 0.80), (1350, 260), "machines", "Kho Đệm Vành Thấp")
def build_chest(m):
    b = m.part()
    base_deck(m, 0.88, 0.88, h=0.06, led_sides=("-y",), led_len=0.5)
    bolts(b, [(sx * 0.41, sy * 0.41) for sx in (-1, 1) for sy in (-1, 1)], 0.06)
    # lõi tối (phía sau khoang kệ)
    b.box((0.74, 0.56, 0.44), (0, 0.09, 0.28), "bay", bevel=0.024)
    band(b, 0.74, 0.56, 0.2, key="bayLt", cy=0.09)
    # khoang kệ trước: hai cột kem + bậu + giá giữa + xà trên
    for sx in (-1, 1):
        b.box((0.1, 0.18, 0.44), (sx * 0.32, -0.28, 0.28), "roof", bevel=0.016)
        b.box((0.104, 0.184, 0.02), (sx * 0.32, -0.28, 0.2), "roofDk", bevel=0.0, bev="none", detail=True)
    b.box((0.56, 0.18, 0.05), (0, -0.28, 0.085), "bayLt", bevel=0.008, bev="top")
    b.box((0.55, 0.16, 0.018), (0, -0.28, 0.272), "steel", bevel=0.004, bev="top")
    b.box((0.74, 0.18, 0.055), (0, -0.28, 0.472), "bayLt", bevel=0.01)
    led_h(m, 0, -0.372, 0.472, 0.46, "-y")
    # kiện trong kệ (tầng dưới đủ, tầng trên còn chỗ trống)
    for (x, z, w, k) in ((-0.17, 0.11, 0.15, "woodLt"), (0.0, 0.11, 0.14, "wood"), (0.165, 0.11, 0.14, "woodLt"),
                         (-0.16, 0.281, 0.14, "wood"), (0.0, 0.281, 0.13, "woodLt")):
        h = 0.13 if z < 0.2 else 0.12
        b.box((w, 0.13, h), (x, -0.265, z + h / 2), k, bevel=0.012, bev="all")
        b.box((w + 0.004, 0.134, 0.016), (x, -0.265, z + h * 0.55), "woodDk", bevel=0.0, bev="none", detail=True)
    # miệng băng (−X vào, +X ra) — ốp vào hông lõi
    mouth(b, -0.395, w=0.26, h=0.12, z0=0.06, sign=-1, frame="roof")
    mouth(b, 0.395, w=0.26, h=0.12, z0=0.06, frame="roof")
    in_notch(b, -0.43, 0.06, s=0.7)
    out_arrow(b, 0.43, 0.06, s=0.7, y=0.0)
    vent(b, (0.0, 0.372, 0.3), 0.3, 0.14, "+y")
    code_plate(m, (0.371, 0.2, 0.3), "+x", w=0.1, h=0.06)
    # mái phẳng kem
    top = roof_slab(m, 0.82, 0.82, 0.5, accent="acTeal", edge="-y", seams=1)
    # nắp hầm + quạt gió trên mái
    b.box((0.26, 0.22, 0.02), (-0.1, 0.12, top + 0.01), "bay", bevel=0.006, bev="top")
    b.box((0.27, 0.23, 0.008), (-0.1, 0.12, top + 0.02), "steel", bevel=0.0, bev="none", detail=True)
    b.box((0.2, 0.012, 0.012), (-0.1, 0.06, top + 0.026), "acLogi", bevel=0.0, bev="none", detail=True)
    b.cyl(0.075, 0.075, 0.04, (0.2, 0.18, top + 0.02), "steel", segs=10, bevel=0.008)
    b.cyl(0.055, 0.055, 0.006, (0.2, 0.18, top + 0.043), "void", segs=10, bevel=0.0, detail=True)
    status_lamp(m, (0.25, -0.12, top), r=0.08)
    # số hiệu + ký hiệu kho (atlas trim)
    tdecal(m, "n02", (0.32, -0.3705, 0.36), 0.085, face="-y")
    tdecal(m, "symStore", (-0.32, -0.3705, 0.36), 0.085, face="-y")
    # cột thước tồn (góc trước trái, ngoài mái): trụ thép tối + kính + vạch chia
    b.box((0.05, 0.05, 0.74), (-0.445, -0.445, 0.43), "dark", bevel=0.01, rot=(0, 0, math.pi / 4))
    b.box((0.054, 0.054, 0.03), (-0.445, -0.445, 0.81), "acTeal", bevel=0.006, bev="top", rot=(0, 0, math.pi / 4))
    for z in (0.30, 0.50, 0.70):
        b.box((0.06, 0.06, 0.012), (-0.445, -0.445, z), "steelLt", bevel=0.0, bev="none", rot=(0, 0, math.pi / 4),
              detail=True)
    m.pivot("fillGauge", (-0.445, -0.445, 0.12))
    g = m.moving("fillGauge")
    g.box((0.085, 0.085, 0.04), (-0.445, -0.445, 0.13), "arrow", bevel=0.01, rot=(0, 0, math.pi / 4))
    m.pivot("outFlap", (0.425, 0, 0.19))
    f = m.moving("outFlap")
    f.box((0.02, 0.27, 0.13), (0.43, 0, 0.125), "steel", bevel=0.006, bev="top")
    f.box((0.022, 0.272, 0.02), (0.43, 0, 0.17), "acLogi", bevel=0.0, bev="none", detail=True)
    m.no_cull.add("outFlap")
    m.port("port_in", (-0.5, 0, PORT_Z), "-x", accepts="back+sides")
    m.port("port_out", (0.5, 0, PORT_Z), "+x")
    m.channel("fillGauge", "pos", "z", [0.0, 0.62], {"idle": "fill", "working": "fill"},
              "trượt theo tồn: z = 0,62 × tồn / 24; đầy = vạch ngang")
    m.channel("outFlap", "rot", "y", [-1.0, 0.0], {"idle": 0.0, "working": [[0.0, 0.0], [0.2, -1.0], [0.6, -1.0],
                                                                           [1.0, 0.0]]}, "mở khi nhả một món")


# ═════════════════════════ 10 · Bến Nhận Cổng Cẩu ═════════════════════════
def notch_rot(b, cx, cy, z, ang, key="arrow", s=1.0, h=0.02):
    """chữ V vào (như in_notch) xoay ang quanh trục đứng, tâm (cx, cy) — trỏ theo hướng ang"""
    w = 0.032 * s
    pts = [(-0.05 * s, -0.08 * s), (0.04 * s, 0.0), (-0.05 * s, 0.08 * s), (-0.05 * s - w, 0.08 * s), (0.04 * s - w, 0.0),
           (-0.05 * s - w, -0.08 * s)]
    ca, sa = math.cos(ang), math.sin(ang)
    b.prism([(cx + x * ca - y * sa, cy + x * sa + y * ca) for x, y in pts], z, z + h, key, bevel=0.0)


def arrow_rot(b, cx, cy, z, ang, key="arrow", s=1.0, h=0.025):
    """mũi tên đặc (như out_arrow) xoay ang"""
    pts = [(0.075 * s, 0), (-0.02 * s, 0.075 * s), (-0.02 * s, 0.032 * s), (-0.075 * s, 0.032 * s), (-0.075 * s, -0.032 * s),
           (-0.02 * s, -0.032 * s), (-0.02 * s, -0.075 * s)]
    ca, sa = math.cos(ang), math.sin(ang)
    b.prism([(cx + x * ca - y * sa, cy + x * sa + y * ca) for x, y in pts], z, z + h, key, bevel=0.006,
            bevel_top_only=True)


# vị trí đèn hiệu + cột cờ gió trên đỉnh chân cổng (+,+) — FactoryLife.tsx đặt cờ vải + đèn hiệu ở đây (Blender x, y, z)
SINK_BEACON = (0.37, 0.37, 1.26)


@model("sink", (0.94, 0.94, 1.50), (1500, 300), "machines", "Bến Nhận Cổng Cẩu")
def build_sink(m):
    """art lượt 2: bệ tối viền vàng + PHỄU NHẬN lòng tối lộ BÀN CON LĂN thép (lộ cơ cấu) dưới vành kem; cổng cẩu chéo hai chân KEM
    (khung kem, má trong tối, LED đứng) đỡ DẦM MÁI PHẲNG kem có dải hồng san hô (màu chức năng của bến); đầu đếm trên dầm (vòng đèn
    nhận + mặt số); tay quét dưới đầu đếm; cột cờ góc (−,+); chụp đèn hiệu trên chân (+,+) (FactoryLife gắn cờ gió + đèn hiệu)."""
    b = m.part()
    b.box((0.94, 0.94, 0.06), (0, 0, 0.03), "dark", bevel=0.02, bev="top")
    for sy in (-1, 1):  # viền vàng bệ
        b.box((0.90, 0.045, 0.012), (0, sy * 0.428, 0.066), "stripe", bevel=0.0, bev="none")
        b.box((0.045, 0.81, 0.012), (sy * 0.428, 0, 0.066), "stripe", bevel=0.0, bev="none")
        led_h(m, 0, sy * 0.474, 0.03, 0.6, "+y" if sy > 0 else "-y")  # A1c: LED mép bệ
    for sy in (-1, 1):  # sàn kem quanh phễu (khung — để lòng phễu lộ)
        b.box((0.80, 0.075, 0.045), (0, sy * 0.3625, 0.0825), "roof", bevel=0.014, bev="upper")
        b.box((0.075, 0.65, 0.045), (sy * 0.3625, 0, 0.0825), "roof", bevel=0.014, bev="upper")
    # phễu nhận vuông (tiện 4 cạnh xoay 45°): thành ngoài tối, miệng kem, lòng tối + bàn con lăn thép ở đáy
    k = 1 / math.cos(math.pi / 4)
    if m.lod == 0:
        b.lathe([(0.33 * k, 0.06), (0.33 * k, 0.17), (0.26 * k, 0.17), (0.12 * k, 0.07), (0.0, 0.07)], (0, 0, 0),
                "bay", segs=4, start=math.pi / 4, cap_bot=False, row_keys={1: "roofDk", 2: "bayLt", 3: "void"})
        bolts(b, [(sx * 0.30, sy * 0.30) for sx in (-1, 1) for sy in (-1, 1)], 0.17, key="steel", r=0.011)
        for i in range(4):  # bàn con lăn
            yy = -0.09 + i * 0.06
            b.cyl(0.022, 0.022, 0.2, (0.0, yy, 0.085), "steelLt", segs=8, axis="x", bevel=0.0)
        for sx in (-1, 1):
            b.box((0.02, 0.24, 0.03), (sx * 0.11, 0.0, 0.085), "bayLt", bevel=0.0, bev="none")
    else:
        b.box((0.66, 0.66, 0.07), (0, 0, 0.135), "bay", bevel=0.0, bev="none")
        b.box((0.46, 0.46, 0.01), (0, 0, 0.175), "void", bevel=0.0, bev="none")
    for i in range(4):  # chữ V trỏ vào từ bốn mặt
        a = math.pi / 2 * i
        notch_rot(b, -0.38 * math.cos(a), -0.38 * math.sin(a), 0.105, a, s=0.8)
    # cổng cẩu chéo: hai chân KEM ở góc (+,+) và (−,−), dầm chéo qua tâm
    R, ZB = 0.37, 1.08
    for s_ in (-1, 1):
        b.box((0.14, 0.14, 0.05), (s_ * R, s_ * R, 0.13), "bay", bevel=0.014, rot=(0, 0, math.pi / 4))
        b.box((0.095, 0.095, ZB - 0.15), (s_ * R, s_ * R, (ZB + 0.15) / 2), "roof", bevel=0.02, rot=(0, 0, math.pi / 4))
        b.box((0.012, 0.07, ZB - 0.32), (s_ * (R - 0.0364), s_ * (R - 0.0364), (ZB + 0.15) / 2), "bay", bevel=0.0,
              bev="none", rot=(0, 0, math.pi / 4))
        # thanh chống góc chân–dầm (tối)
        p0 = Vector((s_ * R * 0.92, s_ * R * 0.92, ZB - 0.26))
        p1 = Vector((s_ * R * 0.55, s_ * R * 0.55, ZB - 0.04))
        b.sweep([p0, p1], rectp(0.035, 0.035), "bay", side=(1, -1, 0))
    L = 2 * R * math.sqrt(2) + 0.08
    # dầm mái phẳng: lõi tối + tấm kem trên + dải hồng san hô hai mép
    b.box((L, 0.12, 0.08), (0, 0, ZB - 0.005), "bay", bevel=0.016, rot=(0, 0, math.pi / 4))
    b.box((L + 0.02, 0.16, 0.035), (0, 0, ZB + 0.05), "roof", bevel=0.01, bev="top", rot=(0, 0, math.pi / 4))
    for s_ in (-1, 1):
        o = 0.062
        b.box((L - 0.06, 0.022, 0.012), (-s_ * o * math.sin(math.pi / 4), s_ * o * math.cos(math.pi / 4), ZB + 0.072),
              "acRose", bevel=0.003, bev="top", rot=(0, 0, math.pi / 4))
    # chụp đèn hiệu + đế cột cờ gió trên đỉnh chân (+,+)
    bx, by, bz = SINK_BEACON
    b.box((0.13, 0.13, 0.05), (bx, by, ZB + 0.07), "bay", bevel=0.01, rot=(0, 0, math.pi / 4))
    b.cyl(0.035, 0.035, 0.07, (bx, by, ZB + 0.13), "steel", segs=8, bevel=0.006)
    b.cyl(0.05, 0.05, 0.02, (bx, by, bz - 0.04), "steelLt", segs=10, bevel=0.0)
    # đầu đếm: trống trên dầm, vòng đèn nhận quanh thân, mặt số trên nóc
    b.cyl(0.16, 0.16, 0.05, (0, 0, ZB + 0.095), "bay", segs=12, bevel=0.012)
    b.cyl(0.15, 0.14, 0.10, (0, 0, ZB + 0.215), "roof", segs=12, bevel=0.018)
    b.cyl(0.152, 0.152, 0.014, (0, 0, ZB + 0.25), "acRose", segs=12, bevel=0.0, detail=True)
    m.pivot("acceptLamp", (0, 0, ZB + 0.145))
    gl = m.glow("acceptLamp_m", "acceptLamp")
    gl.lathe([(0.152, ZB + 0.12), (0.162, ZB + 0.135), (0.162, ZB + 0.16), (0.152, ZB + 0.17)], (0, 0, 0), "status",
             segs=12, cap_bot=False, cap_top=False)
    if gl is not m.one:
        gl.no_ao = True
    decal(m, "counter", (0, 0, ZB + 0.268), 0.22, face="+z")
    tdecal(m, "symDock", (0.0, -0.405, 0.105), 0.09, face="+z")
    # cột cờ ở góc (−,+)
    b.box((0.10, 0.10, 0.04), (-0.40, 0.40, 0.08), "dark", bevel=0.012)
    b.cyl(0.02, 0.016, 1.34, (-0.40, 0.40, 0.77), "steel", segs=6, bevel=0.0)
    b.cyl(0.032, 0.032, 0.03, (-0.40, 0.40, 1.455), "acRose", segs=6, bevel=0.0)
    m.pivot("flag", (-0.40, 0.40, 1.02))
    f = m.moving("flag")
    f.prism([(0.0, 0.0), (0.26, 0.075), (0.0, 0.16)], -0.006, 0.006, "acRose", frame=frame_xz((-0.385, 0.40, 0.97)),
            bevel=0.0)
    m.no_cull.add("flag")
    # scanBlade: tay quét ngang dưới đầu đếm (quay quanh trục đứng, lướt qua miệng phễu)
    m.pivot("scanBlade", (0, 0, ZB - 0.05))
    s = m.moving("scanBlade")
    s.cyl(0.03, 0.03, 0.12, (0, 0, ZB - 0.10), "bay", segs=8, bevel=0.0)
    s.box((0.56, 0.045, 0.03), (0, 0, ZB - 0.17), "steelLt", bevel=0.008)
    for sx in (-1, 1):
        s.box((0.03, 0.05, 0.16), (sx * 0.265, 0, ZB - 0.26), "glass", bevel=0.006, bev="all")
    for nm, loc, d in (("port_in_w", (-0.5, 0, PORT_Z), "-x"), ("port_in_e", (0.5, 0, PORT_Z), "+x"),
                       ("port_in_n", (0, 0.5, PORT_Z), "+y"), ("port_in_s", (0, -0.5, PORT_Z), "-y")):
        m.port(nm, loc, d, accepts="in")
    m.anchor("beaconAnchor", SINK_BEACON)
    m.channel("scanBlade", "rot", "z", [-0.6, 0.6], {"idle": 0.0, "working": [[0.0, 0.0], [0.25, 0.6], [0.75, -0.6],
                                                                            [1.0, 0.0]]},
              "lướt ngang một lần khi nhận đúng món (lượt 2: quay quanh trục đứng)")
    m.channel("flag", "pos", "z", [0.0, 0.36], {"idle": 0.0, "working": [[0.0, 0.0], [0.3, 0.36], [0.7, 0.36],
                                                                       [1.0, 0.0]], "blocked": 0.0},
              "nâng cờ theo lô giao; khi qua hợp đồng giữ 0,36")



# ═════════════════════════ 19 · Băng tải (art lượt 2) ═════════════════════════
# Trước: hình thủ tục trong factoryGeo (hộp khung + 2 ray). Nay: khung thép chữ C hai bên (vách tối + mép trùm thép sáng phủ mép cao su),
# nắp trục con lăn trên vách, con lăn hồi lộ dưới khung, chân đỡ giữa ô; mặt cao su là lá `<id>_belt` màu TRẮNG (shader băng tự vẽ
# cao su + gân + chữ V cuộn theo đồng hồ mô phỏng; renderer tính aBelt từ vị trí như factoryGeo). Mặt cao su ở z = 0,1, rộng 0,76
# (khớp RUBBER_W) — món trên băng không đổi chỗ. Chỉ LOD0 được dùng (LOD xa giữ dải phẳng của factoryGeo).
BELT_W = 0.76
BELT_Z = PORT_Z


def belt_rubber(m):
    r = m.part("belt")
    r.no_ao = True
    return r


@model("beltStraight", (1.0, 0.9, 0.19), (300, 60), "infra", "Băng Tải Thẳng")
def build_belt_straight(m):
    r = belt_rubber(m)
    r.quad([(-0.5, -BELT_W / 2, BELT_Z), (0.5, -BELT_W / 2, BELT_Z), (0.5, BELT_W / 2, BELT_Z), (-0.5, BELT_W / 2, BELT_Z)], "white")
    b = m.part()
    for sy in (-1, 1):
        b.box((1.0, 0.03, 0.12), (0, sy * 0.418, 0.115), "beltFrame", bevel=0.0, bev="none", drop=("-x", "+x"))
        b.box((1.0, 0.075, 0.022), (0, sy * 0.405, 0.176), "beltLip", bevel=0.007, bev="top", drop=("-x", "+x"))
        b.box((1.0, 0.06, 0.014), (0, sy * 0.405, 0.06), "beltFrame", bevel=0.0, bev="none", drop=("-x", "+x"), detail=True)
        for x in (-0.25, 0.25):  # nắp trục con lăn
            b.cyl(0.03, 0.03, 0.014, (x, sy * 0.437, 0.11), "steelLt", segs=6, axis="y", bevel=0.0, detail=True)
        b.box((0.06, 0.05, 0.06), (0.0, sy * 0.405, 0.03), "beltFrame", bevel=0.0, bev="none")  # chân đỡ
    b.box((0.05, 0.8, 0.03), (0.0, 0.0, 0.03), "beltFrame", bevel=0.0, bev="none", detail=True)  # xà ngang chân
    b.cyl(0.028, 0.028, 0.8, (-0.3, 0.0, 0.05), "steel", segs=8, axis="y", bevel=0.0)  # con lăn hồi
    b.cyl(0.028, 0.028, 0.8, (0.3, 0.0, 0.05), "steel", segs=8, axis="y", bevel=0.0, detail=True)


def arc_path(r, z, n):
    """cung phần tư quanh Q = (−0,5; −0,5) (Blender), từ mép Tây (θ = 0) tới mép Nam (θ = π/2)"""
    return [(-0.5 + r * math.sin(TAU / 4 * i / n), -0.5 + r * math.cos(TAU / 4 * i / n), z) for i in range(n + 1)]


@model("beltCurve", (1.0, 1.0, 0.19), (520, 90), "infra", "Băng Tải Cua (rẽ phải)")
def build_belt_curve(m):
    """vào từ mép −X đi +X, rẽ phải ra mép −Y Blender (= +Z three) — như beltCurveGeo(false) của factoryGeo"""
    r = belt_rubber(m)
    r0, r1 = 0.5 - BELT_W / 2, 0.5 + BELT_W / 2
    n = 12
    a = arc_path(r0, BELT_Z, n)
    c = arc_path(r1, BELT_Z, n)
    for i in range(n):
        r.quad([a[i], a[i + 1], c[i + 1], c[i]], "white")
    b = m.part()
    # vách + mép trùm ngoài (bán kính lớn) và trong (bán kính nhỏ)
    b.sweep(arc_path(0.918, 0.115, n), rectp(0.12, 0.03), "beltFrame", side=(0, 0, 1), caps=False)
    b.sweep(arc_path(0.905, 0.176, n), rectp(0.022, 0.075), "beltLip", side=(0, 0, 1), caps=False)
    b.sweep(arc_path(0.082, 0.115, 4), rectp(0.12, 0.03), "beltFrame", side=(0, 0, 1), caps=False)
    b.sweep(arc_path(0.095, 0.176, 4), rectp(0.022, 0.075), "beltLip", side=(0, 0, 1), caps=False)
    for th in (math.pi / 8, 3 * math.pi / 8):  # nắp trục trên vách ngoài
        x, y = -0.5 + 0.937 * math.sin(th), -0.5 + 0.937 * math.cos(th)
        b.cyl(0.03, 0.03, 0.014, (x, y, 0.11), "steelLt", segs=6, axis="x", bevel=0.0, rot=(0, 0, math.pi / 2 - th),
              detail=True)
    th = math.pi / 4
    for rr in (0.905, 0.1):  # chân đỡ
        b.box((0.06, 0.05, 0.06), (-0.5 + rr * math.sin(th), -0.5 + rr * math.cos(th), 0.03), "beltFrame", bevel=0.0,
              bev="none", rot=(0, 0, -th))
    # con lăn hồi hướng tâm
    b.cyl(0.028, 0.028, 0.7, (-0.5 + 0.5 * math.sin(th), -0.5 + 0.5 * math.cos(th), 0.05), "steel", segs=8, axis="x",
          bevel=0.0, rot=(0, 0, math.pi / 2 - th))
# ═════════════════════════ 11 · Miệng Hầm Đá (vào / ra) ═════════════════════════
def tunnel_portal(m, exit_=False):
    """cổng vòm đá xếp (đá đỉnh vòm + đá chân) mở về −X, lòng tối sâu, viền an toàn vàng quanh miệng; lưng là khối đá xếp
    thấp dần về +X. Vào: chữ V vàng chỉ VÀO miệng; ra: chữ V sáng chỉ RA (mẫu ra dựng cùng khung, renderer quay 180° như cũ)."""
    b = m.part()
    rI, rO, zs = 0.235, 0.375, 0.22  # bán kính trong / ngoài của vòm, cao chân vòm
    x0, x1 = -0.235, -0.04  # bề dày vòm theo X (vòm sâu: đọc rõ là cổng đá)
    b.box((0.92, 0.92, 0.05), (0, 0, 0.025), "stoneDk", bevel=0.018, bev="top")
    # lưng: ba tầng đá xếp lùi bậc về +X, mạch đứng so le, rêu mỏng trên mặt bậc (lượt 1 là gò rêu xanh khó đọc)
    xb0 = x1 + 0.11
    for (xa, xb, za, zb, ys, keys) in ((xb0, 0.44, 0.05, 0.21, (-0.40, 0.06, 0.40), ("stoneDk", "stone")),
                                       (xb0, 0.27, 0.21, 0.36, (-0.40, -0.10, 0.40), ("stone", "stoneDk")),
                                       (x1, 0.12, 0.36, 0.49, (-0.36, 0.36), ("stoneDk",))):
        if m.lod > 0:  # LOD1: mỗi tầng một khối
            ys = (ys[0], ys[-1])
        for k in range(len(ys) - 1):
            y0, y1 = ys[k] + (0.006 if k else 0.0), ys[k + 1] - (0.006 if k < len(ys) - 2 else 0.0)
            b.box((xb - xa, y1 - y0, zb - za), ((xa + xb) / 2, (y0 + y1) / 2, (za + zb) / 2), keys[k % len(keys)],
                  bevel=0.022, bev="upper")
    b.box((0.15, 0.62, 0.012), (0.355, 0.0, 0.216), "moss", bevel=0.0, bev="none", detail=True)
    b.box((0.13, 0.50, 0.012), (0.19, 0.04, 0.366), "moss", bevel=0.0, bev="none", detail=True)
    # lòng hầm tối: khối tối sau vòm (mặt trước = miệng) + nền dốc xuống
    b.box((0.13, 2 * rI + 0.02, rI + zs), (x1 + 0.06, 0, (rI + zs) / 2 + 0.03), "void", bevel=0.0, bev="none")
    # chân vòm: hai cột đá xếp hai tầng mỗi bên
    for sy in (-1, 1):
        b.box((x1 - x0, rO - rI, zs - 0.05), ((x0 + x1) / 2, sy * (rI + rO) / 2, (zs + 0.05) / 2), "stoneLt",
              bevel=0.018, bev="upper", drop=("+x",))
    # đá vòm: 5 viên nêm + đá khoá cao hơn
    n = 5
    gap = 0.018
    if m.lod > 0:  # LOD1: cả vòng đá là một khối (giữ silhouette cổng vòm khi bỏ khối nhỏ)
        for ks in ((0, 1, 2, 3), (3, 4, 5, 6)):  # hai nửa (đa giác nửa vòng — tránh tam giác hoá lấp miệng)
            ring = [(-rO * math.cos(math.pi * k / 6), zs + rO * math.sin(math.pi * k / 6)) for k in ks]
            ring += [(-rI * math.cos(math.pi * k / 6), zs + rI * math.sin(math.pi * k / 6)) for k in reversed(ks)]
            b.prism(ring, x0, x1, "stoneLt", frame=frame_yz(), bevel=0.0, inner_key="dark")
        n = 0
    for i in range(n):
        a0 = math.pi * i / n + (gap if i else 0.0)
        a1 = math.pi * (i + 1) / n - (gap if i < n - 1 else 0.0)
        ro = rO + (0.045 if i == n // 2 else 0.0)
        pts = [(rI * math.cos(a0), zs + rI * math.sin(a0)), (ro * math.cos(a0), zs + ro * math.sin(a0)),
               (ro * math.cos(a1), zs + ro * math.sin(a1)), (rI * math.cos(a1), zs + rI * math.sin(a1))]
        key = "stoneLt"
        if i == n // 2:
            key = "cream"
        b.prism([(-y, z) for y, z in pts], x0 - (0.012 if i == n // 2 else 0.0), x1, key, frame=frame_yz(), bevel=0.016,
                caps_only=True, inner_key="dark")
    # viền an toàn quanh miệng (mặt trước của vòm): dải vàng chạy theo cung + hai chân
    arc = [(x0 - 0.006, -rI - 0.004, 0.05)] + [(x0 - 0.006, -(rI + 0.004) * math.cos(math.pi * k / 6),
                                               zs + (rI + 0.004) * math.sin(math.pi * k / 6)) for k in range(7)] +           [(x0 - 0.006, rI + 0.004, 0.05)]
    b.sweep(arc, rectp(0.016, 0.022), "stripe", side=(1, 0, 0), detail=True)
    # tường cánh loe về −X, mũ sơn vàng + dải cảnh báo
    for sy in (-1, 1):
        wing = [(x0, 0.05), (-0.47, 0.05), (-0.47, 0.13), (x0, 0.21)]
        b.prism(wing, sy * (rI + 0.02) - 0.035, sy * (rI + 0.02) + 0.035, "stone", frame=frame_xz(), bevel=0.014,
                caps_only=True)
        b.sweep([(-0.47, sy * (rI + 0.02), 0.142), (x0, sy * (rI + 0.02), 0.222)], rectp(0.08, 0.02), "stripe",
                side=(0, 1, 0), caps=False)
    decal(m, "hazard", (-0.473, rI + 0.02, 0.09), (0.065, 0.07), face="-x")
    decal(m, "hazard", (-0.473, -rI - 0.02, 0.09), (0.065, 0.07), face="-x")
    # băng dốc xuống miệng + gờ thép hai bên
    L = 0.40
    ang = math.atan2(0.08, L)
    b.box((L, 0.40, 0.03), (-0.29, 0, 0.045), "rubber", bevel=0.0, bev="none", rot=(0, ang, 0))
    # chữ V chỉ hướng (vào: vàng, chỉ vào miệng · ra: sáng, chỉ ra ngoài)
    key = "steelLt" if exit_ else "arrow"
    sgn = -1 if exit_ else 1
    for k, xc in enumerate((-0.41, -0.29)):
        w = 0.038
        pts = [(-0.05 * sgn, -0.13), (0.045 * sgn, 0.0), (-0.05 * sgn, 0.13), (-0.05 * sgn - w * sgn, 0.13),
               (0.045 * sgn - w * sgn, 0.0), (-0.05 * sgn - w * sgn, -0.13)]
        z = 0.10 - (xc + 0.49) * math.tan(ang)
        b.prism([(xc + px, py) for px, py in pts], z, z + 0.02, key, bevel=0.0)
    status_lamp(m, (x0 + 0.06, 0.0, zs + rO + 0.045), r=0.06, collar="stoneDk")
    for sy in (-1, 1):  # A1c: LED đứng ở mặt trước hai chân vòm (đọc trạng thái cặp hầm)
        led_v(m, x0 - 0.004, sy * 0.335, 0.07, zs - 0.01, "-x")
    # shutter: rèm cuộn trong lòng vòm (co theo z quanh mép trên)
    m.pivot("shutter", (x1 - 0.012, 0, zs + rI - 0.01))
    s_ = m.moving("shutter") if m.lod == 0 else MB(1)  # LOD1 = tư thế rảnh (rèm cuộn hết) → không vẽ rèm
    s_.box((0.022, 2 * rI - 0.02, zs + rI - 0.06), (x1 - 0.012, 0, (zs + rI - 0.01 + 0.05) / 2), "steel", bevel=0.005,
           bev="top")
    s_.box((0.026, 2 * rI - 0.01, 0.03), (x1 - 0.012, 0, 0.065), "stripe", bevel=0.0, bev="none")
    m.channel("shutter", "scale", "z", [0.12, 1.0], {"idle": 0.12, "working": 0.12, "blocked": 0.12, "closed": 1.0},
              "rèm cuộn; 1,0 = đóng (cặp bị huỷ / lỗi)")


@model("tunnel", (0.92, 0.92, 0.72), (730, 180), "infra", "Miệng Hầm Đá · vào")
def build_tunnel(m):
    tunnel_portal(m, exit_=False)
    m.port("port_in", (-0.5, 0, PORT_Z), "-x")
    m.port("port_out", (0.5, 0, -0.35), "+x", kind="bore", note="cổng ngầm (logic); miệng ra dùng mẫu tunnelExit")


@model("tunnelExit", (0.92, 0.92, 0.72), (730, 180), "infra", "Miệng Hầm Đá · ra")
def build_tunnel_exit(m):
    tunnel_portal(m, exit_=True)
    m.port("port_out", (-0.5, 0, PORT_Z), "-x", note="dựng cùng khung với tunnel (miệng ở −X); renderer quay 180° như "
                                                       "miệng ra cũ → cửa xuất nhìn theo hướng đi")
    m.port("port_in", (0.5, 0, -0.35), "+x", kind="bore", note="cổng ngầm (logic)")


# ═════════════════════════ 12 · Đầu Cầu Guồng ═════════════════════════
DECK_Z = 0.74


@model("bridgeHead", (0.92, 0.92, 1.02), (920, 200), "infra", "Đầu Cầu Guồng")
def build_bridge_head(m):
    b = m.part()
    base_deck(m, 0.90, 0.90, h=0.06, mouths=(-1,), led_sides=())
    # hai má bệ quặp
    # má giàn hở: đế quặp thấp + dầm dốc theo mặt cầu + cột cuối + thanh chống chéo
    base = [(-0.46, 0.06), (0.46, 0.06), (0.46, 0.26), (-0.30, 0.26), (-0.46, 0.15)]
    chord = [(-0.40, 0.20), (-0.27, 0.20), (0.14, 0.59), (0.34, 0.59), (0.34, 0.26), (0.46, 0.26), (0.46, 0.66),
             (0.40, 0.72), (0.12, 0.72), (-0.40, 0.235)]
    for sy in (-1, 1):
        b.prism(base, -0.045, 0.045, "housingDk", frame=frame_xz((0, sy * 0.385, 0)), bevel=0.02, caps_only=True)
        b.prism(chord, -0.035, 0.035, "housing", frame=frame_xz((0, sy * 0.385, 0)), bevel=0.0)
        b.box((0.46, 0.035, 0.04), (0.14, sy * 0.385, 0.43), "cream", bevel=0.0, bev="none",
              rot=(0, -math.atan2(0.31, 0.36), 0))
        led(m, (-0.33, sy * 0.4215, 0.225), (0.13, sy * 0.4215, 0.655))  # A1c: LED dọc dầm dốc
    # dầm ngang + móng vuốt quặp bờ ở đầu +X
    b.box((0.10, 0.84, 0.12), (0.41, 0, 0.62), "cream", bevel=0.02)
    for sy in (-1, 1):
        b.prism([(0.36, 0.56), (0.46, 0.56), (0.46, 0.40), (0.42, 0.36)], -0.05, 0.05, "dark",
                frame=frame_xz((0, sy * 0.22, 0)), bevel=0.01, caps_only=True)
    # mặt băng dốc
    deck = [(-0.44, 0, 0.115), (0.10, 0, DECK_Z - 0.02), (0.46, 0, DECK_Z - 0.02)]
    b.sweep(deck, [(-0.33, -0.03), (0.33, -0.03), (0.33, 0.0), (-0.33, 0.0)], "rubber", side=(0, 1, 0))
    for sy in (-1, 1):
        b.sweep([(x, sy * 0.335, z + 0.01) for x, _, z in deck], rectp(0.03, 0.05), "steel", side=(0, 1, 0))
    # con lăn ngang (guồng) trên mặt dốc
    for t in (0.12, 0.30, 0.48, 0.66, 0.84):
        if t < 0.6:
            x = -0.44 + (0.10 + 0.44) * t / 0.6
            z = 0.115 + (DECK_Z - 0.02 - 0.115) * t / 0.6
        else:
            x, z = 0.10 + (0.46 - 0.10) * (t - 0.6) / 0.4, DECK_Z - 0.02
        b.cyl(0.018, 0.018, 0.62, (x, 0, z + 0.008), "steelLt", segs=5, axis="y", bevel=0.0, caps=False)
    # lan can: trụ đầu cầu vuông (đèn trên trụ phải), cột hộp, tay vịn ống vàng + thanh giữa
    posts = [(-0.38, 0.18), (0.05, 0.66), (0.42, 0.72)]
    for sy in (-1, 1):
        b.box((0.075, 0.075, 0.30), (-0.38, sy * 0.37, 0.18 + 0.15), "housingDk", bevel=0.016)
        b.box((0.085, 0.085, 0.025), (-0.38, sy * 0.37, 0.4925), "cream", bevel=0.008, bev="top")
        for (x, z) in posts[1:]:
            b.box((0.036, 0.036, 0.26), (x, sy * 0.37, z + 0.13), "steelLt", bevel=0.008, bev="top")
        rail = [(-0.38, sy * 0.37, 0.18 + 0.28)] + [(x, sy * 0.37, z + 0.25) for x, z in posts[1:]]
        tube(b, rail, 0.019, "stripe", n=6, side=(0, 1, 0))
        b.sweep([(-0.38, sy * 0.37, 0.18 + 0.15)] + [(x, sy * 0.37, z + 0.12) for x, z in posts[1:]], rectp(0.016, 0.02),
                "steel", side=(0, 1, 0), detail=True)
    decal(m, "hazard", (-0.385, 0.42, 0.11), (0.12, 0.08), face="+y")
    decal(m, "hazard", (-0.385, -0.42, 0.11), (0.12, 0.08), face="-y")
    status_lamp(m, (-0.38, -0.37, 0.505), r=0.055, collar="housingDk")
    # entryRoller
    m.pivot("entryRoller", (-0.42, 0, 0.13))
    r = m.moving("entryRoller")
    r.cyl(0.045, 0.045, 0.64, (-0.42, 0, 0.13), "steelLt", segs=8, axis="y", bevel=0.008)
    m.no_cull.add("entryRoller")
    m.port("port_in", (-0.5, 0, PORT_Z), "-x")
    m.port("port_out", (0.5, 0, DECK_Z), "+x", note="đầu cầu ra: xoay 180°, đổi vai cổng")
    m.anchor("deckAnchor", (0.5, 0, DECK_Z), None, note="mép nối nhịp cầu (deckTop 0,74)")
    m.channel("entryRoller", "rot", "y", [0.0, TAU], {"idle": "stop", "working": "spin 1 vòng / 0,29 s (= tốc băng)",
                                                      "blocked": "stop"}, "quay theo tốc băng (chu vi 0,28 ô)")


# ═════════════════════════ 13 · Nhịp Cầu Guồng ═════════════════════════
@model("bridgeSpan", (1.00, 0.84, 0.48), (360, 80), "infra", "Nhịp Cầu Guồng")
def build_bridge_span(m):
    """nhịp lặp: hai dầm hộp xanh có mũ kem + giằng chéo sơn, sàn cao su, con lăn, lan can cột hộp + tay vịn ống vàng
    liền mạch qua mép ±0,5 (bỏ mặt đầu để ghép nhịp không lộ mạch)"""
    b = m.part()
    D = DECK_Z
    ends = ("-x", "+x")
    b.box((1.0, 0.66, 0.05), (0, 0, D - 0.055), "housingDk", bevel=0.0, bev="none", drop=ends)
    b.box((1.0, 0.60, 0.012), (0, 0, D - 0.024), "rubber", bevel=0.0, bev="none", drop=ends)
    for sy in (-1, 1):
        b.box((1.0, 0.06, 0.17), (0, sy * 0.36, D - 0.075), "housing", bevel=0.016, bev="top", drop=ends)
        b.box((1.0, 0.085, 0.024), (0, sy * 0.36, D + 0.022), "cream", bevel=0.01, bev="top", drop=ends)
        ang = math.atan2(0.11, 0.9)
        b.box((0.92, 0.008, 0.026), (0, sy * 0.393, D - 0.08), "creamDk", bevel=0.0, bev="none", rot=(0, sy * ang, 0),
              detail=True, drop=(("-y",) if sy > 0 else ("+y",)))
        b.box((1.0, 0.008, 0.018), (0, sy * 0.393, D - 0.145), "stripe", bevel=0.0, bev="none", detail=True,
              drop=("-x", "+x", ("-y" if sy > 0 else "+y")))
        for x in (-0.25, 0.25):
            b.box((0.036, 0.036, 0.22), (x, sy * 0.37, D + 0.144), "steelLt", bevel=0.008, bev="upper")
            bolts(b, [(x, sy * 0.33)], D + 0.034, r=0.011)
        tube(b, [(-0.5, sy * 0.37, D + 0.255), (0.5, sy * 0.37, D + 0.255)], 0.019, "stripe", n=6, side=(0, 1, 0),
             caps=False)
        b.box((1.0, 0.016, 0.02), (0, sy * 0.37, D + 0.14), "steel", bevel=0.0, bev="none", detail=True, drop=ends)
        led_h(m, 0, sy * 0.3925, D - 0.03, 1.0, "+y" if sy > 0 else "-y")  # A1c: LED liền nhịp dọc dầm
        if m.lod > 0:  # LOD1: một tấm lan can thay cột
            b.box((1.0, 0.02, 0.22), (0, sy * 0.37, D + 0.14), "steelLt", bevel=0.0, bev="none", drop=ends)
    for x in (-0.33, 0.0, 0.33):
        b.cyl(0.018, 0.018, 0.58, (x, 0, D - 0.01), "steelLt", segs=5, axis="y", bevel=0.0, caps=False)
    m.notes.append("mesh tĩnh lặp theo nhịp, nối mép ±0,5; mặt cầu 0,74 = deckAnchor của đầu cầu")


# ═════════════════════════ 14 · Trạm Gió Vòm ═════════════════════════
@model("windStation", (0.94, 0.94, 2.20), (1600, 400), "infra", "Trạm Gió Vòm")
def build_wind_station(m):
    b = m.part()
    base_deck(m, 0.92, 0.92, h=0.06, hazard=False)
    if m.lod == 0:  # A1c: vòng LED thân đế
        g = m.glow("led")
        g.lathe([(0.423, 0.205), (0.423, 0.22)], (0, 0, 0), "status", segs=12, cap_bot=False, cap_top=False,
                rot=(0, 0, math.pi / 12))
        g.no_ao = True
    b.lathe([(0.42, 0.06), (0.42, 0.26), (0.36, 0.34), (0.22, 0.40), (0.10, 0.44)], (0, 0, 0), "housing", segs=12,
            cap_bot=False, cap_top=True, rot=(0, 0, math.pi / 12), row_keys={0: "housing", 1: "stripe", 2: "cream"})
    b.cyl(0.06, 0.06, 1.62, (0, 0, 1.25), "steel", segs=8, bevel=0.0)
    for k in range(4):  # khe thông gió trên thân đế
        a = TAU * k / 4 + math.pi / 4
        b.box((0.012, 0.16, 0.035), (0.42 * math.cos(a), 0.42 * math.sin(a), 0.17), "dark", bevel=0.0, bev="none",
              rot=(0, 0, a), detail=True)
    tube(b, [(-0.28, -0.28, 0.33), (-0.36, -0.36, 0.30), (-0.40, -0.40, 0.10)], 0.012, "copper", n=4,
         side=(0.7, -0.7, 0), detail=True)
    # vòng hở cao (vòm) mặt XZ
    path = []
    for i in range(15):
        t = math.pi * i / 14
        c, s = math.cos(t), math.sin(t)
        path.append((0.43 * math.copysign(abs(c) ** 0.6, c), 0.0, 0.30 + 1.80 * abs(s) ** 0.6))
    b.sweep(path, rectp(0.09, 0.065), "housing", side=(0, 1, 0))
    b.sweep([(x * 0.86, 0, 0.30 + (z - 0.30) * 0.955) for x, _, z in path[2:-2]], rectp(0.04, 0.015), "cream",
            side=(0, 1, 0), detail=True)
    for sx in (-1, 1):
        b.box((0.14, 0.14, 0.12), (sx * 0.42, 0, 0.32), "housingDk", bevel=0.02)
    b.cyl(0.09, 0.08, 0.10, (0, 0, 2.08), "darkLt", segs=10, bevel=0.012)
    # cách điện + neo điện
    b.lathe([(0.02, 0.0), (0.045, 0.02), (0.02, 0.04), (0.04, 0.06), (0.0, 0.085)], (-0.28, -0.28, 0.27), "ceramic",
            segs=6)
    m.anchor("powerAnchor", (-0.28, -0.28, 0.355))
    decal(m, "bolt", (0.0, -0.42, 0.17), 0.12, face="-y")
    status_lamp(m, (0.30, -0.30, 0.31), r=0.09, pod=(0.2, 0.2, 0.12))
    bolts(b, [(sx * 0.42, sy * 0.42) for sx in (-1, 1) for sy in (-1, 1)], 0.06)
    # rotor: ba bản cong trục đứng
    m.pivot("rotor", (0, 0, 0.66))
    r = m.moving("rotor")
    for k in range(3):
        a0 = TAU * k / 3
        cl = []
        for i in range(6):
            t = i / 5
            rr = 0.09 + 0.29 * t
            a = a0 + 1.0 * t * t
            cl.append((rr * math.cos(a), rr * math.sin(a), a))
        thick = 0.03
        side1, side2 = [], []
        for i, (x, y, a) in enumerate(cl):
            # pháp tuyến 2D của đường tâm
            if i < len(cl) - 1:
                dx, dy = cl[i + 1][0] - x, cl[i + 1][1] - y
            else:
                dx, dy = x - cl[i - 1][0], y - cl[i - 1][1]
            ln = math.hypot(dx, dy)
            nx, ny = -dy / ln, dx / ln
            side1.append((x + nx * thick / 2, y + ny * thick / 2))
            side2.append((x - nx * thick / 2, y - ny * thick / 2))
        r.prism(side1 + list(reversed(side2)), 0.70, 1.78, "cream", bevel=0.01, caps_only=True, inner_key="creamDk",
                side_key="cream")
        # mép ngoài bản (màu vỏ)
        x, y, _ = cl[-1]
        r.box((0.045, 0.045, 1.08), (x, y, 1.24), "housing", bevel=0.01, bev="none", rot=(0, 0, cl[-1][2]))
        for z in (0.69, 1.79):
            mx, my = x / 2, y / 2
            r.box((math.hypot(x, y), 0.04, 0.03), (mx, my, z), "darkLt", bevel=0.0, bev="none",
                  rot=(0, 0, math.atan2(y, x)))
    r.cyl(0.13, 0.13, 0.05, (0, 0, 0.69), "dark", segs=10, bevel=0.01)
    r.cyl(0.11, 0.11, 0.05, (0, 0, 1.79), "dark", segs=10, bevel=0.01)
    # governor: con lắc ly tâm trên đỉnh
    m.pivot("governor", (0, 0, 2.13))
    g = m.moving("governor")
    g.cyl(0.014, 0.014, 0.12, (0, 0, 2.19), "steelLt", segs=6, bevel=0.0)
    for sx in (-1, 1):
        g.box((0.11, 0.012, 0.012), (sx * 0.05, 0, 2.19), "steel", bevel=0.0, bev="none", rot=(0, sx * 0.6, 0))
        g.lathe([(0.0, -0.03), (0.03, -0.015), (0.03, 0.015), (0.0, 0.03)], (sx * 0.10, 0, 2.155), "copper", segs=6)
    g.cyl(0.025, 0.0, 0.03, (0, 0, 2.265), "copper", segs=6, bevel=0.0)
    m.channel("rotor", "rot", "z", [0.0, TAU], {"idle": "spin 0,15 vòng/s", "working": "spin 0,15–0,8 vòng/s theo mức tải",
                                                "noPower": "giảm dần về 0 trong 2 s"},
              "tốc độ quay ∝ mức hoạt động; không dùng rotor để báo lỗi")
    m.channel("governor", "rot", "z", [0.0, TAU], {"idle": "spin = rotor × 1,5", "working": "spin = rotor × 1,5"})


# ═════════════════════════ 15 · Guồng Máng ═════════════════════════
@model("waterWheel", (0.92, 0.92, 1.20), (1080, 270), "infra", "Guồng Máng")
def build_water_wheel(m):
    b = m.part()
    base_deck(m, 0.90, 0.90, h=0.06, hazard=False, led_sides=("+x", "-x"))
    code_plate(m, (0.26, -0.334, 0.22), "-y", w=0.1, h=0.06)
    b.box((0.70, 0.46, 0.02), (0.02, 0, 0.07), "glass", bevel=0.0, bev="none")
    # hai má dẫn cong
    cx, cz, R = 0.0, 0.58, 0.50
    cradle = [(-0.46, 0.06), (0.46, 0.06), (0.46, 0.36)] +         arc_pts(cx, cz, 0.47, math.radians(-28), math.radians(-152), 6) + [(-0.46, 0.36)]
    for sy in (-1, 1):
        b.prism(cradle, -0.03, 0.03, "cream", frame=frame_xz((0, sy * 0.30, 0)), bevel=0.0, side_key="housing")
        # khung chữ A đỡ ổ trục
        for sx in (-1, 1):
            ang = math.atan2(0.30, cz - 0.06)
            b.box((0.05, 0.05, 0.60), (sx * 0.15, sy * 0.36, (0.06 + cz) / 2), "woodDk", bevel=0.01, bev="top",
                  rot=(0, -sx * ang, 0))
        b.box((0.10, 0.07, 0.09), (0, sy * 0.36, cz), "dark", bevel=0.015, bev="top")
    # máng nước phía sau trên đỉnh
    b.box((0.44, 0.30, 0.03), (-0.26, 0, 1.08), "wood", bevel=0.008, bev="top")
    for sy in (-1, 1):
        b.box((0.44, 0.03, 0.09), (-0.26, sy * 0.15, 1.11), "woodDk", bevel=0.008, bev="top")
    b.box((0.42, 0.24, 0.01), (-0.26, 0, 1.10), "glass", bevel=0.0, bev="none")
    b.box((0.06, 0.06, 1.02), (-0.44, 0, 0.57), "woodDk", bevel=0.01, bev="top")
    # máy phát trên trục + neo điện
    b.cyl(0.11, 0.11, 0.12, (0, -0.39, cz), "housing", segs=8, axis="y", bevel=0.015)
    b.cyl(0.09, 0.09, 0.03, (0, -0.465, cz), "cream", segs=8, axis="y", bevel=0.0)
    b.lathe([(0.018, 0.0), (0.04, 0.02), (0.018, 0.035), (0.0, 0.06)], (0, -0.39, cz + 0.11), "ceramic", segs=6)
    m.anchor("powerAnchor", (0, -0.39, cz + 0.17))
    status_lamp(m, (0.33, -0.385, 0.32), r=0.08, pod=(0.17, 0.16, 0.26))
    decal(m, "bolt", (0.0, -0.47, cz), 0.10, face="-y")
    # wheel: vành sắt + nan gỗ, trục Y
    m.pivot("wheel", (0, 0, cz))
    w = m.moving("wheel")
    if m.lod > 0:  # LOD1: trống gỗ + hai vành tối
        w.cyl(0.43, 0.43, 0.36, (0, 0, cz), "wood", segs=10, axis="y", bevel=0.0)
        for sy in (-1, 1):
            w.cyl(0.45, 0.45, 0.03, (0, sy * 0.19, cz), "darkLt", segs=10, axis="y", bevel=0.0)
    else:
        for sy in (-1, 1):
            ring = [(0.44 * math.cos(TAU * i / 10), sy * 0.19, cz + 0.44 * math.sin(TAU * i / 10)) for i in range(10)]
            w.sweep(ring, rectp(0.035, 0.05), "darkLt", side=(0, 1, 0), closed_path=True)
            for i in range(3):
                a = TAU * i / 6 + math.pi / 6
                w.box((0.80, 0.025, 0.03), (0, sy * 0.19, cz), "dark", bevel=0.0, bev="none", rot=(0, a, 0))
        w.cyl(0.08, 0.08, 0.46, (0, 0, cz), "housing", segs=8, axis="y", bevel=0.0)
        for i in range(10):
            a = TAU * i / 10
            w.box((0.13, 0.36, 0.022), (0.40 * math.cos(a), 0, cz + 0.40 * math.sin(a)), "woodLt" if i % 2 else "wood",
                  bevel=0.0, bev="none", rot=(0, -a + math.pi / 2 + 0.25, 0))
    m.no_cull.add("wheel")
    # sluiceGate
    m.pivot("sluiceGate", (-0.05, 0, 1.08))
    s = m.moving("sluiceGate")
    s.box((0.025, 0.30, 0.15), (-0.05, 0, 1.15), "steel", bevel=0.006, bev="top")
    s.box((0.03, 0.31, 0.025), (-0.05, 0, 1.22), "stripe", bevel=0.0, bev="none")
    m.channel("wheel", "rot", "y", [0.0, TAU], {"idle": "spin 0,1 vòng/s", "working": "spin 0,1–0,4 vòng/s theo tải",
                                                "noPower": "giảm dần về 0"}, "quay chiều nước chảy (+Y quay = đỉnh về +X)")
    m.channel("sluiceGate", "pos", "z", [0.0, 0.12], {"idle": 0.06, "working": 0.12, "noPower": 0.0},
              "mở cửa máng theo nguồn kịch bản")


# ═════════════════════════ 16 · Cột Sứ ═════════════════════════
@model("pole", (0.52, 0.52, 1.84), (445, 100), "infra", "Cột Sứ")
def build_pole(m):
    b = m.part()
    b.box((0.30, 0.30, 0.12), (0, 0, 0.06), "stoneDk", bevel=0.02)
    b.cyl(0.058, 0.046, 1.52, (0, 0, 0.88), "housing", segs=6, bevel=0.0)
    b.cyl(0.064, 0.064, 0.12, (0, 0, 0.22), "stripe", segs=6, bevel=0.0)
    b.box((0.06, 0.46, 0.05), (0, 0, 1.47), "steel", bevel=0.012)
    for sy in (-1, 1):
        b.box((0.03, 0.03, 0.16), (0, sy * 0.10, 1.40), "steel", bevel=0.0, bev="none", rot=(sy * 0.75, 0, 0),
              detail=True)
        b.lathe([(0.02, 0.0), (0.05, 0.02), (0.02, 0.045), (0.044, 0.065), (0.02, 0.09), (0.03, 0.11), (0.0, 0.125)],
                (0, sy * 0.19, 1.495), "ceramic", segs=6, cap_bot=False)
    b.lathe([(0.05, 1.60), (0.14, 1.64), (0.135, 1.665), (0.09, 1.72), (0.0, 1.75)], (0, 0, 0), "cream", segs=8,
            row_keys={0: "housing"})
    status_lamp(m, (0, 0, 1.735), r=0.05, collar="housing")
    if m.lod == 0:  # A1c: vòng LED dưới mũ cột
        g = m.glow("led")
        g.lathe([(0.062, 1.56), (0.062, 1.58)], (0, 0, 0), "status", segs=6, cap_bot=False, cap_top=False)
        g.no_ao = True
    m.anchor("wireAnchorA", (0, 0.19, 1.62))
    m.anchor("wireAnchorB", (0, -0.19, 1.62))


# ═════════════════════════ 17 · Kè Vai Đá (thẳng / góc lồi / góc lõm) ═════════════════════════
TIER = 0.65
STRATA = ((0.0, 0.165, "stoneDk", 0.012), (0.165, 0.295, "stone", -0.006), (0.295, 0.445, "stoneDk", 0.016),
          (0.445, TIER - 0.07, "stone", 0.0))  # (z0, z1, màu, độ lồi so với mặt kè) — vỉa basalt dày mỏng xen kẽ


def strata_face(b, rng, axis, sign, rnd, at=0.5, joints=(2, 1, 2, 1)):
    """mặt kè basalt: 4 vỉa ngang dày mỏng khác nhau, lồi lõm so le, mạch đứng thưa (khe để lộ lõi tối);
    axis 'x' = mặt hướng ±X chạy dọc Y trong rng; mặt khuất của từng khối bị bỏ"""
    a0, a1 = rng
    L = a1 - a0
    for bi, (z0, z1, key, out) in enumerate(STRATA):
        n = joints[bi] + 1
        cuts = [a0] + sorted(a0 + L * (i + rnd.uniform(-0.22, 0.22)) / n for i in range(1, n)) + [a1]
        d = 0.06 + out
        for i in range(n):
            u0 = cuts[i] + (0.007 if i else 0.0)
            u1 = cuts[i + 1] - (0.007 if i < n - 1 else 0.0)
            h0, h1 = z0 + 0.004, z1 - 0.004
            lt = rnd.uniform(0.0, 0.07)
            if axis == "x":
                b.box((d, u1 - u0, h1 - h0), (sign * (at + out - d / 2), (u0 + u1) / 2, (h0 + h1) / 2), key, bevel=0.013,
                      bev="top", light=lt, drop=(("-x",) if sign > 0 else ("+x",)))
            else:
                b.box((u1 - u0, d, h1 - h0), ((u0 + u1) / 2, sign * (at + out - d / 2), (h0 + h1) / 2), key, bevel=0.013,
                      bev="top", light=lt, drop=(("-y",) if sign > 0 else ("+y",)))


def coping(b, rng, axis, sign, at=0.5):
    """đá mũ vát mép (bắt highlight ở mép bậc) + dải sơn vàng ở mặt trước — mốc đổi bậc"""
    a0, a1 = rng
    L, c = a1 - a0, (a0 + a1) / 2
    if axis == "x":
        b.box((0.13, L, 0.075), (sign * (at - 0.045), c, TIER - 0.0375), "stoneLt", bevel=0.034, bev="top")
        b.box((0.008, L, 0.02), (sign * (at + 0.021), c, TIER - 0.052), "stripe", bevel=0.0, bev="none",
              drop=(("-x",) if sign > 0 else ("+x",)))
    else:
        b.box((L, 0.13, 0.075), (c, sign * (at - 0.045), TIER - 0.0375), "stoneLt", bevel=0.034, bev="top")
        b.box((L, 0.008, 0.02), (c, sign * (at + 0.021), TIER - 0.052), "stripe", bevel=0.0, bev="none",
              drop=(("-y",) if sign > 0 else ("+y",)))


def level_staff(b, y, at=0.5):
    """thước mực sơn trên mặt kè hướng +X: tấm thép bắt vít, 4 khoang vàng / tối xen kẽ"""
    for k in range(4):
        z0 = 0.13 + k * 0.095
        b.box((0.012, 0.055, 0.093), (at + 0.026, y, z0 + 0.0465), "stripe" if k % 2 == 0 else "dark", bevel=0.0,
              bev="none", drop=("-x",))
    b.box((0.016, 0.07, 0.016), (at + 0.026, y, 0.51), "steel", bevel=0.0, bev="none", drop=("-x",), detail=True)


@model("terraceWall", (1.00, 1.00, 0.65), (300, 72), "infra", "Kè Vai Đá · thẳng")
def build_terrace_straight(m):
    b = m.part()
    rnd = random.Random(17)
    b.box((0.92, 1.0, TIER - 0.05), (-0.04, 0, (TIER - 0.05) / 2), "stoneDk", bevel=0.0, bev="none")
    b.box((0.86, 1.0, 0.02), (-0.07, 0, TIER - 0.01), "moss", bevel=0.0, bev="none")
    strata_face(b, (-0.5, 0.5), "x", 1, rnd)
    coping(b, (-0.5, 0.5), "x", 1)
    level_staff(b, 0.30)
    m.notes.append("mặt kè hướng +X; mặt trên 0,65 = cao độ bậc trên; vỉa basalt + mũ vát + thước mực")


@model("terraceWallOuter", (1.00, 1.00, 0.65), (300, 72), "infra", "Kè Vai Đá · góc lồi")
def build_terrace_outer(m):
    b = m.part()
    rnd = random.Random(23)
    b.box((0.92, 0.92, TIER - 0.05), (-0.04, 0.04, (TIER - 0.05) / 2), "stoneDk", bevel=0.0, bev="none")
    b.box((0.86, 0.86, 0.02), (-0.07, 0.07, TIER - 0.01), "moss", bevel=0.0, bev="none")
    strata_face(b, (-0.5, 0.5), "x", 1, rnd, joints=(1, 0, 1, 0))
    strata_face(b, (-0.5, 0.44), "y", -1, rnd, joints=(1, 0, 1, 0))
    coping(b, (-0.5, 0.5), "x", 1)
    coping(b, (-0.5, 0.39), "y", -1)
    m.notes.append("góc lồi: hai mặt kè +X và −Y")


@model("terraceWallInner", (1.00, 1.00, 0.65), (300, 72), "infra", "Kè Vai Đá · góc lõm")
def build_terrace_inner(m):
    b = m.part()
    rnd = random.Random(31)
    L = [(-0.5, -0.5), (-0.04, -0.5), (-0.04, 0.04), (0.5, 0.04), (0.5, 0.5), (-0.5, 0.5)]
    b.prism(L, 0.0, TIER - 0.05, "stoneDk", bevel=0.0)
    b.prism([(-0.5, -0.5), (-0.10, -0.5), (-0.10, 0.10), (0.5, 0.10), (0.5, 0.5), (-0.5, 0.5)], TIER - 0.03, TIER - 0.01,
            "moss", bevel=0.0)
    # mặt lõm: x = 0 (hướng +X, y∈[−0,5;0]) và y = 0 (hướng −Y, x∈[0;0,5])
    strata_face(b, (-0.5, -0.0), "x", 1, rnd, at=0.0, joints=(0, 0, 1, 0))
    strata_face(b, (0.06, 0.5), "y", -1, rnd, at=0.0, joints=(0, 1, 0, 0))
    coping(b, (-0.5, 0.0), "x", 1, at=0.0)
    coping(b, (0.065, 0.5), "y", -1, at=0.0)
    m.notes.append("góc lõm: bậc dưới chiếm góc phần tư (+X, −Y)")


# ═════════════════════════ 18 · Cọc Neo và Cỏ Mép Nước ═════════════════════════
LEAF_CELLS = {"leafA": (0.004, 0.504, 0.496, 0.996), "leafB": (0.504, 0.504, 0.996, 0.996),
              "leafC": (0.004, 0.004, 0.496, 0.496), "grass": (0.504, 0.004, 0.996, 0.496)}


@model("mooringReeds", (0.80, 0.70, 1.10), (325, 70), "infra", "Cọc Neo và Cỏ Mép Nước")
def build_mooring(m):
    """gò cát, hai cọc gỗ có cuộn thừng + dây chùng nối nhau, sỏi, cụm sậy lá rộng (6 thẻ lá, gió lay) + bông hương bồ
    (lõi nâu trên cuống mảnh) + vài đốm hoa — lượt 2: tươi tốt hơn, đỡ trơ"""
    b = m.part()
    b.lathe([(0.36, 0.0), (0.32, 0.03), (0.20, 0.058), (0.0, 0.064)], (-0.02, 0, 0), "sand", segs=8, cap_bot=False,
            row_keys={0: "sandDk"})
    posts = ((-0.17, 0.10, 0.065, 0.68, 0.06), (0.12, -0.16, 0.055, 0.46, -0.08))
    tops = []
    for (x, y, r, h, tilt) in posts:
        R = Euler((tilt, tilt * 0.5, 0), "XYZ").to_matrix()
        c0 = Vector((x, y, h / 2))
        b.cyl(r * 0.92, r, h, tuple(c0), "wood", segs=6, bevel=0.014, rot=(tilt, tilt * 0.5, 0))
        c = c0 + R @ Vector((0, 0, h * 0.12))
        if not tops:  # cuộn thừng trên cọc cao
            ring = [tuple(c + R @ Vector((r * 1.12 * math.cos(TAU * i / 6), r * 1.12 * math.sin(TAU * i / 6), 0)))
                    for i in range(6)]
            b.sweep(ring, circ(0.016, 3), "creamDk", side=tuple(R @ Vector((0, 0, 1))), closed_path=True, rnd=True)
        tops.append(c)
    # dây chùng nối hai cọc
    p0, p1 = tops[0], tops[1]
    mid = (p0 + p1) / 2 + Vector((0, 0, -0.10))
    b.sweep([p0, (p0 + mid) / 2 + Vector((0, 0, -0.03)), mid, (p1 + mid) / 2 + Vector((0, 0, -0.03)), p1],
            circ(0.008, 4), "creamDk", side=(0, 0, 1), rnd=True, detail=True)
    for (x, y, s) in ((0.24, 0.12, 0.075), (0.29, -0.02, 0.05), (-0.29, -0.13, 0.065)):
        b.box((s, s * 0.8, s * 0.55), (x, y, s * 0.25 + 0.035), "stoneLt", bevel=0.016, bev="top", rot=(0, 0, x * 9))
    # hương bồ: cuống mảnh + bông nâu
    for (x, y, h, lx, ly) in ((0.02, 0.24, 0.92, -0.05, 0.03), (0.20, 0.25, 0.80, 0.06, 0.04),
                              (0.24, 0.05, 0.70, 0.08, -0.02), (-0.06, 0.06, 0.62, -0.03, -0.05)):
        top = Vector((x + lx, y + ly, h))
        b.sweep([(x, y, 0.05), top], [(0.006, 0), (-0.004, 0.005), (-0.004, -0.005)], "moss", side=(1, 0, 0),
                caps=False)
        b.cyl(0.021, 0.018, 0.11, tuple(top + Vector((0, 0, -0.06))), "woodDk", segs=5, bevel=0.0,
              rot=(-ly * 1.2, lx * 1.2, 0))
    for (x, y, k) in ((-0.27, 0.22, "verm"), (0.30, -0.26, "cream")):
        b.cyl(0.024, 0.018, 0.03, (x, y, 0.20 if k == "verm" else 0.16), k, segs=5, bevel=0.0)
    m.pivot("leafCluster", (0.10, 0.13, 0.04))
    lf = m.part("leafCluster_m", "leafCluster", "leaf") if m.lod == 0 else None
    if lf is not None:
        cards = [(0.10, 0.16, 0.25, 0.56, 1.05, "leafA", 0.07), (0.12, 0.12, 1.30, 0.50, 0.94, "leafB", -0.05),
                 (0.06, 0.12, 2.35, 0.52, 0.98, "leafC", 0.06), (-0.25, 0.20, 0.5, 0.36, 0.40, "grass", 0.04),
                 (0.27, -0.22, 1.9, 0.34, 0.36, "grass", -0.04), (-0.12, -0.27, 0.2, 0.32, 0.30, "grass", 0.03)]
        for (x, y, a, w, h, cell, lean) in cards:
            ca, sa = math.cos(a) * w / 2, math.sin(a) * w / 2
            lf.quad_uv([(x - ca, y - sa, 0.03), (x + ca, y + sa, 0.03), (x + ca + lean, y + sa, h),
                        (x - ca + lean, y - sa, h)], LEAF_CELLS[cell])
    else:
        # LOD1: cụm lá thành nêm màu
        m.one.cyl(0.18, 0.02, 0.90, (0.10, 0.13, 0.48), "leaf", segs=5, bevel=0.0)
    m.notes.append("leafCluster: lá thẻ alpha-cut (tex/leaf_atlas.webp, 2×2), uốn gió bằng vertex shader theo độ cao")


# ───────────────────────── lượt 4 (A1d): mái phẳng sáng + lõi tối lộ cơ cấu + màu chức năng ─────────────────────────
# Ở camera xây (máy ~25–40 px) chỉ đọc được MẢNG: mái phẳng sáng (kem trắng) nổi trên lõi máy tối, trong khoảng hở lộ cơ cấu
# (bánh răng, piston, phễu, con lăn) bằng thép sáng / màu nhấn; mỗi loại máy MỘT màu chức năng (dải mép mái + vấu góc) — nguồn lục
# chanh, ép hổ phách, lắp lam ngọc, ghép tím, tách san hô, nhiệt đỏ cam, lưu chất lam, mạch tím hồng, tái chế lục, khoan vàng.
def roof_slab(m, w, d, z, cx=0.0, cy=0.0, t=0.05, accent=None, edge="-y", tab=True, key="roof", seams=1):
    """mái phẳng sáng (đặt mặt dưới ở z): khe bóng tối dưới mái + tấm mái vát + dải màu chức năng dọc mép `edge` + vấu góc"""
    b = m.part()
    b.box((w - 0.04, d - 0.04, 0.02), (cx, cy, z + 0.005), "bay", bevel=0.0, bev="none")
    b.box((w, d, t), (cx, cy, z + 0.015 + t / 2), key, bevel=0.014, bev="top")
    top = z + 0.015 + t
    for i in range(seams):  # mạch tấm mái (chi tiết gần)
        xx = cx - w / 2 + w * (i + 1) / (seams + 1)
        b.box((0.008, d - 0.06, 0.004), (xx, cy, top + 0.001), "roofDk", bevel=0.0, bev="none", detail=True)
    if accent:
        sg = 1 if edge[0] == "+" else -1
        if edge[1] == "y":
            b.box((w - 0.03, 0.075, 0.012), (cx, cy + sg * (d / 2 - 0.05), top + 0.004), accent, bevel=0.004, bev="top")
        else:
            b.box((0.075, d - 0.03, 0.012), (cx + sg * (w / 2 - 0.05), cy, top + 0.004), accent, bevel=0.004, bev="top")
        if tab:  # vấu góc (+X trước) cùng màu — đọc được cả khi mép kia bị che
            b.box((0.13, 0.13, 0.016), (cx + w / 2 - 0.085, cy - d / 2 + 0.085, top + 0.006), accent, bevel=0.005, bev="top")
    return top


def gear_pts(r, teeth, depth=0.03, cx=0.0, cy=0.0, a0=0.0):
    out = []
    st = TAU / teeth
    for i in range(teeth):
        a = a0 + i * st
        for f, rr in ((0.0, r - depth), (0.18, r), (0.5, r), (0.68, r - depth)):
            out.append((cx + rr * math.cos(a + f * st), cy + rr * math.sin(a + f * st)))
    return out


def gear(b, c, r, teeth, th, face="-y", key="steelLt", hub="dark", spokes=True):
    """bánh răng dẹt dán trên mặt đứng ±y (c = tâm trên mặt), đùn ra ngoài th; lỗ moay-ơ tối + nan"""
    cx, cy, cz = c
    sg = 1 if face[0] == "+" else -1
    # frame_xz: đa giác (x→X, y→Z) đùn theo −Y; mặt +y: lật bằng quay 180° quanh Z (x đổi dấu → đa giác phản chiếu, vẫn tròn)
    M = Matrix.Translation(Vector((cx, cy, 0))) @ (Matrix.Rotation(math.pi, 4, "Z") if sg > 0 else Matrix.Identity(4)) @ \
        Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
    b.prism(gear_pts(r, teeth, depth=min(0.035, r * 0.22), cy=cz), 0.0, th, key, frame=M, bevel=0.0, caps_only=True)
    b.prism([(x, y + cz) for x, y in circ(r * 0.32, 8)], th * 0.5, th * 1.6, hub, frame=M, bevel=0.003, caps_only=True)
    if spokes and r > 0.06 and b.lod == 0:
        for i in range(3):
            a = TAU * i / 3 + 0.4
            pts = [(r * 0.3 * math.cos(a) + u * math.cos(a) - v * math.sin(a), cz + r * 0.3 * math.sin(a) + u * math.sin(a) + v * math.cos(a))
                   for u, v in ((0, -0.012), (r * 0.42, -0.012), (r * 0.42, 0.012), (0, 0.012))]
            b.prism(pts, th, th * 1.25, hub, frame=M, bevel=0.0, caps_only=True)


def port_flange(b, x, y, z, axis="x", r=0.1, key="steel"):
    """mặt bích ống ở mép ô (nối lưu chất / cổng xả): vành thép + lòng tối"""
    b.cyl(r, r, 0.035, (x, y, z), key, segs=10, axis=axis, bevel=0.006)
    b.cyl(r * 0.62, r * 0.62, 0.04, (x, y, z), "void", segs=8, axis=axis, bevel=0.0, detail=True)


PIPE_Z = 0.27  # tâm ống lưu chất (trên băng 0,1 + món 0,12 — ống luôn ở trên món, nhưng KHÔNG chồng ô băng: ống có ô riêng)
PIPE_R = 0.085


def pipe_arm(m, ang, glow=True, end=0.5, flange=True):
    """một nhánh ống từ tâm ô ra mép theo góc ang (0 = +X): thân ống thép sáng + dải chỉ thị lưu chất (glow) trên đỉnh + mặt bích"""
    b = m.part()
    ca, sa = math.cos(ang), math.sin(ang)
    p0 = (ca * 0.1, sa * 0.1, PIPE_Z)
    p1 = (ca * end, sa * end, PIPE_Z)
    b.sweep([p0, p1], circ(PIPE_R, 10), "steelLt", side=(0, 0, 1), caps=False, rnd=True)
    if flange:
        b.cyl(PIPE_R + 0.022, PIPE_R + 0.022, 0.04, (ca * (end - 0.03), sa * (end - 0.03), PIPE_Z), "darkLt", segs=10,
              axis="x", bevel=0.005, rot=(0, 0, ang))
        bolts(b, [(ca * (end - 0.03) - sa * (PIPE_R + 0.012) * s, sa * (end - 0.03) + ca * (PIPE_R + 0.012) * s) for s in (-1, 1)],
              PIPE_Z + PIPE_R * 0.5, key="steel", r=0.01, h=0.01)
    if glow and m.lod == 0:
        g = m.glow("led")  # lá *_led: không dùng để đặt bát diện đèn xa (chỉ ô kính giữa)
        g.sweep([(ca * 0.13, sa * 0.13, PIPE_Z + PIPE_R + 0.003), (ca * (end - 0.06), sa * (end - 0.06), PIPE_Z + PIPE_R + 0.003)],
                rectp(0.034, 0.012), "status", side=(0, 0, 1))
        g.no_ao = True


def pipe_hub(m, arms):
    """khớp giữa ô: hộp nối tròn + cửa kính (glow) + chân đỡ chữ U"""
    b = m.part()
    b.cyl(0.125, 0.125, 0.2, (0, 0, PIPE_Z), "steel", segs=12, bevel=0.012)
    b.cyl(0.135, 0.135, 0.025, (0, 0, PIPE_Z + 0.1), "darkLt", segs=12, bevel=0.004)
    if m.lod == 0:
        g = m.glow("glow")
        g.cyl(0.075, 0.075, 0.016, (0, 0, PIPE_Z + 0.115), "status", segs=10, bevel=0.0)
        g.no_ao = True
    # chân đỡ (khung chữ U thấp + đế) — đọc là ống đặt trên giá, không trôi
    b.box((0.08, 0.26, 0.04), (0, 0, 0.02), "dark", bevel=0.008, bev="top")
    for sy in (-1, 1):
        b.box((0.05, 0.03, PIPE_Z - 0.04), (0, sy * 0.105, (PIPE_Z - 0.04) / 2 + 0.02), "housingDk", bevel=0.005, bev="top")


PIPE_SHAPES = {"pipeO": (0,), "pipeI": (0, 2), "pipeL": (0, 1), "pipeT": (0, 1, 2), "pipeX": (0, 1, 2, 3)}
# d = 0 (+X), 1 (Blender −Y = three +Z = hướng d+1 sau khi quay), 2 (−X), 3 (+Y)
ARM_ANG = {0: 0.0, 1: -math.pi / 2, 2: math.pi, 3: math.pi / 2}


def build_pipe_shape(m, shape):
    arms = PIPE_SHAPES[shape]
    pipe_hub(m, arms)
    for d in arms:
        pipe_arm(m, ARM_ANG[d])
    if shape == "pipeO":  # đầu bịt phía ngược nhánh
        b = m.part()
        b.cyl(0.11, 0.11, 0.05, (-0.13, 0, PIPE_Z), "darkLt", segs=10, axis="x", bevel=0.01)
    m.notes.append(f"ống A1d: nhánh theo hướng {list(arms)} (0 = +X, 1 = three +Z, 2 = −X, 3 = three −Z); renderer chọn hình + "
                   "quay theo mặt nạ hàng xóm (factoryRender.pipeShape); dải glow = màu lưu chất × mức mạng")


for _shape in PIPE_SHAPES:
    model(_shape, (1.0, 0.3, 0.4), (700, 130), "infra", f"Ống lưu chất ({_shape[-1]})")(
        (lambda s: (lambda m: build_pipe_shape(m, s)))(_shape))


# ═════════════════════════ Bể chứa ═════════════════════════
@model("tank", (0.9, 0.9, 1.12), (1700, 330), "infra", "Bể chứa Trụ Kính")
def build_tank(m):
    b = m.part()
    base_deck(m, 0.88, 0.88, hazard=False, led_len=0.5)
    R = 0.36
    gap = math.radians(44)  # khe kính phía trước (−Y) — nhìn thấy cột lưu chất
    a0 = -math.pi / 2 + gap / 2
    # vỏ trụ kem chừa khe: lathe một cung
    b.lathe([(R, 0.1), (R, 0.92)], (0, 0, 0), "roof", segs=14, cap_bot=False, cap_top=False, start=a0, arc=TAU - gap)
    b.cyl(R - 0.075, R - 0.075, 0.8, (0, 0, 0.51), "void", segs=10, bevel=0.0)  # lõi tối: thấy phía trên mực lưu chất
    for z, k in ((0.13, "bayLt"), (0.5, "acBlue"), (0.89, "bayLt")):  # đai
        b.lathe([(R + 0.012, z - 0.02), (R + 0.012, z + 0.02)], (0, 0, 0), k, segs=14, cap_bot=False, cap_top=False,
                start=a0 - 0.08, arc=TAU - gap + 0.16)
    # mép khe (khung thép) + vạch mực 25 / 50 / 75 %
    for s in (-1, 1):
        a = -math.pi / 2 + s * gap / 2
        b.box((0.03, 0.03, 0.8), ((R + 0.004) * math.cos(a), (R + 0.004) * math.sin(a), 0.51), "dark", bevel=0.006,
              rot=(0, 0, a))
    for z in (0.3, 0.5, 0.7):
        b.box((0.05, 0.012, 0.012), (0.1, -R + 0.03, z), "arrow" if z == 0.5 else "cream", bevel=0.0, bev="none", detail=True)
    # mái vòm thấp sáng + nắp + ống thở
    b.lathe([(R + 0.02, 0.92), (R + 0.02, 0.95), (R * 0.8, 1.0), (R * 0.35, 1.03), (0.0, 1.035)], (0, 0, 0), "roof", segs=14,
            row_keys={0: "bayLt"})
    b.cyl(0.08, 0.08, 0.05, (0.12, 0.1, 1.04), "dark", segs=8, bevel=0.01)
    b.cyl(0.03, 0.03, 0.1, (-0.15, 0.12, 1.06), "steel", segs=6, bevel=0.0, detail=True)
    # thang + lan can nóc phía +X sau
    for sy in (-1, 1):
        b.box((0.015, 0.015, 0.9), (R + 0.05, 0.2 + sy * 0.06, 0.52), "steel", bevel=0.0, bev="none", detail=True)
    for z in (0.25, 0.4, 0.55, 0.7, 0.85):
        b.box((0.015, 0.13, 0.012), (R + 0.05, 0.2, z), "steel", bevel=0.0, bev="none", detail=True)
    # 4 cổng ống ở mép ô (bể nối 4 phía)
    for d, ang in ARM_ANG.items():
        ca, sa = math.cos(ang), math.sin(ang)
        b.sweep([(ca * (R - 0.02), sa * (R - 0.02), PIPE_Z), (ca * 0.5, sa * 0.5, PIPE_Z)], circ(PIPE_R * 0.85, 8), "steel",
                side=(0, 0, 1), caps=False, rnd=True)
        b.cyl(PIPE_R + 0.02, PIPE_R + 0.02, 0.035, (ca * 0.47, sa * 0.47, PIPE_Z), "darkLt", segs=10, axis="x", bevel=0.004,
              rot=(0, 0, ang))
    status_lamp(m, (-0.3, -0.3, 0.07), r=0.07, pod=None)
    # cột lưu chất (glow — màu = loại lưu chất, độ sáng theo mức) co theo trục đứng quanh đáy
    m.pivot("level", (0, 0, 0.12))
    g = m.glow("level_m", "level")
    g.cyl(R - 0.05, R - 0.05, 0.78, (0, 0, 0.12 + 0.39), "status", segs=12, bevel=0.0)
    g.no_ao = True
    m.channel("level", "scale", "z", [0.02, 1.0], {"idle": "fill", "working": "fill", "blocked": "fill", "noPower": "fill"},
              "mức mạng (V / Σ): tiến độ = mức; renderer tô màu theo lưu chất (nước lam, khí nóng cam)")


# ═════════════════════════ Bơm + cửa lấy nước ═════════════════════════
def build_pump_body(m, intake=False):
    b = m.part()
    base_deck(m, 0.86, 0.7, hazard=False, mouths=(), led_len=0.45)
    # ống xuyên (−X vào → +X ra)
    x0 = -0.5 if not intake else -0.3
    b.sweep([(x0, 0, PIPE_Z), (0.5, 0, PIPE_Z)], circ(PIPE_R, 10), "steelLt", side=(0, 0, 1), caps=False, rnd=True)
    b.cyl(PIPE_R + 0.022, PIPE_R + 0.022, 0.04, (0.47, 0, PIPE_Z), "darkLt", segs=10, axis="x", bevel=0.005)
    if not intake:
        b.cyl(PIPE_R + 0.022, PIPE_R + 0.022, 0.04, (-0.47, 0, PIPE_Z), "darkLt", segs=10, axis="x", bevel=0.005)
    # buồng xoắn (thân bơm) tối + mô-tơ kem có cánh tản nhiệt phía sau (+Y)
    b.cyl(0.19, 0.19, 0.2, (0.0, -0.02, 0.3), "bay", segs=14, axis="y", bevel=0.02)
    b.cyl(0.2, 0.2, 0.03, (0.0, -0.13, 0.3), "bayLt", segs=14, axis="y", bevel=0.006)
    b.box((0.3, 0.2, 0.24), (-0.02, 0.2, 0.26), "roof", bevel=0.02)
    for x in (-0.12, -0.06, 0.0, 0.06):
        b.box((0.02, 0.21, 0.2), (x, 0.205, 0.26), "roofDk", bevel=0.0, bev="none", detail=True)
    roof_slab(m, 0.34, 0.24, 0.38, cx=-0.02, cy=0.2, t=0.035, accent="acBlue", edge="-y", tab=False, seams=0)
    # buồng piston đứng trên thân bơm (lộ cơ cấu, nhìn từ trên)
    b.cyl(0.085, 0.085, 0.26, (0.12, -0.02, 0.56), "roof", segs=10, bevel=0.012)
    b.cyl(0.092, 0.092, 0.03, (0.12, -0.02, 0.5), "acBlue", segs=10, bevel=0.0)
    b.cyl(0.092, 0.092, 0.02, (0.12, -0.02, 0.69), "bayLt", segs=10, bevel=0.0)
    out_arrow(b, 0.32, 0.07, s=0.8, y=-0.24)
    in_notch(b, -0.32, 0.07, s=0.7, y=-0.24)
    status_lamp(m, (-0.3, -0.22, 0.07), r=0.075)
    code_plate(m, (-0.02, 0.301, 0.26), "+y", w=0.1, h=0.06)
    m.pivot("piston", (0.12, -0.02, 0.7))
    p = m.moving("piston")
    p.cyl(0.025, 0.025, 0.2, (0.12, -0.02, 0.78), "steelLt", segs=8, bevel=0.0)
    p.box((0.12, 0.05, 0.04), (0.12, -0.02, 0.88), "dark", bevel=0.01)
    p.box((0.13, 0.055, 0.012), (0.12, -0.02, 0.905), "stripe", bevel=0.0, bev="none")
    # bánh đà mặt trước (−Y) — quay khi bơm chạy
    m.pivot("crank", (-0.02, -0.15, 0.3))
    k = m.moving("crank")
    gear(k, (-0.02, -0.15, 0.3), 0.13, 12, 0.025, face="-y", key="steelLt", hub="dark")
    k.box((0.2, 0.03, 0.025), (-0.02, -0.19, 0.3), "stripe", bevel=0.0, bev="none", detail=True)
    m.no_cull.add("crank")
    if intake:
        # ống hút cong xuống nước ở ô sau (−X) + rọ lọc; chỉ LOD0 (nhô khỏi ô)
        tube(b, [(-0.3, 0, PIPE_Z), (-0.5, 0, PIPE_Z), (-0.6, 0, 0.12), (-0.62, 0, -0.2), (-0.62, 0, -0.42)], PIPE_R * 0.9,
             "steelLt", n=10, side=(0, 1, 0), detail=True)
        if m.lod == 0:
            b.cyl(0.12, 0.12, 0.16, (-0.62, 0, -0.48), "dark", segs=10, bevel=0.01)
            for i in range(5):
                b.box((0.26, 0.012, 0.13), (-0.62, -0.08 + i * 0.04, -0.48), "steel", bevel=0.0, bev="none")
        b.box((0.16, 0.5, 0.05), (-0.38, 0, 0.09), "darkLt", bevel=0.01, bev="top")  # bệ mép nước
        hazard_strip(m, (-0.44, 0.0, 0.115), 0.4, 0.05, rotz=math.pi / 2)
        m.port("port_in", (-0.5, 0, PIPE_Z), "-x", fluid=True, note="ô sau là NƯỚC: hút khi mực triều > đáy ô")
    else:
        m.port("port_in", (-0.5, 0, PIPE_Z), "-x", fluid=True)
    m.port("port_out", (0.5, 0, PORT_Z), "+x", fluid=True)
    m.channel("piston", "pos", "z", [-0.1, 0.0], {"idle": 0.0, "working": [[0.0, 0.0], [0.45, -0.1], [0.55, -0.1], [1.0, 0.0]],
                                                  "blocked": 0.0, "noPower": "freeze"},
              "piston nén theo nhịp bơm (renderer: chu kỳ ~1,2 Hz khi đã chuyển lưu chất tick vừa rồi)")
    m.channel("crank", "rot", "y", [0.0, TAU], {"idle": "stop", "working": "spin 1,2 vòng/s", "blocked": "stop", "noPower": "stop"},
              "bánh đà quay khi bơm chạy")


@model("pump", (0.86, 0.7, 0.95), (1500, 300), "infra", "Bơm Piston Đứng")
def build_pump(m):
    build_pump_body(m, intake=False)


@model("intake", (1.2, 0.7, 0.95), (1750, 300), "infra", "Cửa Lấy Nước")
def build_intake(m):
    build_pump_body(m, intake=True)


# ═════════════════════════ Van tràn ═════════════════════════
@model("valve", (0.9, 0.5, 0.9), (1300, 260), "infra", "Van Tràn Vô Lăng")
def build_valve(m):
    b = m.part()
    b.box((0.5, 0.42, 0.05), (0, 0, 0.025), "dark", bevel=0.012, bev="top")
    b.sweep([(-0.5, 0, PIPE_Z), (0.5, 0, PIPE_Z)], circ(PIPE_R, 10), "steelLt", side=(0, 0, 1), caps=False, rnd=True)
    for sx in (-1, 1):
        b.cyl(PIPE_R + 0.022, PIPE_R + 0.022, 0.04, (sx * 0.47, 0, PIPE_Z), "darkLt", segs=10, axis="x", bevel=0.005)
        b.cyl(PIPE_R + 0.035, PIPE_R + 0.035, 0.04, (sx * 0.16, 0, PIPE_Z), "bayLt", segs=10, axis="x", bevel=0.005)
    # thân van cầu tối + cổ + mũ
    b.lathe([(0.0, PIPE_Z - 0.15), (0.12, PIPE_Z - 0.12), (0.16, PIPE_Z), (0.12, PIPE_Z + 0.12), (0.06, PIPE_Z + 0.15),
             (0.06, PIPE_Z + 0.3), (0.08, PIPE_Z + 0.32), (0.0, PIPE_Z + 0.33)], (0, 0, 0), "bay", segs=12,
            row_keys={2: "bayLt", 5: "roof", 6: "roof"})
    b.cyl(0.04, 0.04, 0.08, (0, 0, 0.04 + 0.03), "dark", segs=6, bevel=0.0)  # chân
    # mặt đồng hồ ngưỡng (−Y): đĩa kem + vạch + kim (kênh needle)
    gx, gz = 0.17, 0.5
    b.cyl(0.03, 0.03, 0.18, (gx, -0.02, 0.38), "dark", segs=6, bevel=0.0)
    b.cyl(0.11, 0.11, 0.03, (gx, -0.05, gz), "bayLt", segs=14, axis="y", bevel=0.006)
    b.cyl(0.095, 0.095, 0.012, (gx, -0.067, gz), "roof", segs=14, axis="y", bevel=0.0)
    for i in range(5):
        a = math.pi * (1.0 - i / 4)
        b.box((0.012, 0.006, 0.03), (gx + 0.075 * math.cos(a), -0.075, gz + 0.075 * math.sin(a)), "dark" if i % 2 else "acBlue",
              bevel=0.0, bev="none", rot=(0, -(a - math.pi / 2), 0), detail=True)
    m.pivot("needle", (gx, -0.078, gz))
    nd = m.moving("needle")
    nd.box((0.075, 0.008, 0.016), (gx + 0.035, -0.078, gz), "verm", bevel=0.0, bev="none")
    nd.cyl(0.016, 0.016, 0.012, (gx, -0.078, gz), "dark", segs=6, axis="y", bevel=0.0)
    out_arrow(b, 0.32, 0.05, s=0.75, y=-0.15)
    status_lamp(m, (-0.17, -0.15, 0.05), r=0.06)
    # vô lăng đỏ (quay khi mở / đóng)
    m.pivot("wheel", (0, 0, PIPE_Z + 0.34))
    w = m.moving("wheel")
    ring = [(0.13 * math.cos(TAU * i / 14), 0.13 * math.sin(TAU * i / 14), PIPE_Z + 0.36) for i in range(14)]
    w.sweep(ring, circ(0.018, 6), "verm", side=(0, 0, 1), closed_path=True, rnd=True)
    for i in range(3):
        a = TAU * i / 3
        w.box((0.13, 0.022, 0.018), (0.065 * math.cos(a), 0.065 * math.sin(a), PIPE_Z + 0.36), "verm", bevel=0.0, bev="none",
              rot=(0, 0, a))
    w.cyl(0.03, 0.03, 0.04, (0, 0, PIPE_Z + 0.36), "dark", segs=8, bevel=0.0)
    m.port("port_in", (-0.5, 0, PIPE_Z), "-x", fluid=True)
    m.port("port_out", (0.5, 0, PORT_Z), "+x", fluid=True)
    m.channel("wheel", "rot", "z", [0.0, 2.4], {"idle": 0.0, "working": 2.4, "blocked": 0.0, "noPower": 0.0},
              "đóng = 0; tràn (đang chuyển) = vặn mở 2,4 rad — renderer làm mềm chuyển đổi")
    m.channel("needle", "rot", "y", [-math.pi, 0.0], {"idle": -1.57},
              "kim ngưỡng: −π·(1 − p1/100) — renderer đặt theo tham số p1 của van")


# ═════════════════════════ Cảm biến ═════════════════════════
@model("sensor", (0.7, 0.6, 1.0), (900, 220), "infra", "Cảm Biến Cột Cờ")
def build_sensor(m):
    b = m.part()
    b.box((0.62, 0.5, 0.05), (0, 0, 0.025), "bay", bevel=0.012, bev="top")
    b.box((0.56, 0.44, 0.012), (0, 0, 0.056), "bayLt", bevel=0.0, bev="none")
    # đầu dò hướng về ô SAU (−X): hộp tối + ống kính glow (đọc ô sau)
    b.box((0.14, 0.18, 0.16), (-0.2, 0, 0.15), "roof", bevel=0.015)
    b.box((0.03, 0.12, 0.09), (-0.28, 0, 0.16), "void", bevel=0.006)
    if m.lod == 0:
        g = m.glow("glow")
        g.cyl(0.035, 0.035, 0.02, (-0.297, 0, 0.16), "status", segs=10, axis="x", bevel=0.0)
        g.no_ao = True
    in_notch(b, -0.29, 0.062, s=0.6, y=0.15)
    # cột + đèn tín hiệu trên đỉnh
    b.cyl(0.03, 0.026, 0.72, (0.02, 0.0, 0.42), "steel", segs=8, bevel=0.0)
    b.box((0.1, 0.1, 0.05), (0.02, 0.0, 0.085), "dark", bevel=0.01)
    status_lamp(m, (0.02, 0.0, 0.78), r=0.07)
    roof_slab(m, 0.2, 0.2, 0.9, cx=0.02, cy=0.0, t=0.03, accent="acMag", edge="-y", tab=False, seams=0)
    # dây tín hiệu sáng trên nền tới mép ra (+X) + mũi tên
    if m.lod == 0:
        g = m.glow("glow")
        g.box((0.26, 0.03, 0.01), (0.19, -0.12, 0.067), "status", bevel=0.0, bev="none")
        g.box((0.03, 0.12, 0.01), (0.06, -0.07, 0.067), "status", bevel=0.0, bev="none")
        g.no_ao = True
    out_arrow(b, 0.25, 0.062, s=0.7, y=0.12)
    code_plate(m, (0.0, -0.251, 0.03), "-y", w=0.1, h=0.03)
    # cờ hiệu (semaphore): ngang = 0, giơ lên = 1
    m.pivot("flag", (0.02, -0.04, 0.6))
    f = m.moving("flag")
    f.box((0.3, 0.02, 0.05), (0.17, -0.04, 0.6), "acMag", bevel=0.006)
    f.box((0.1, 0.022, 0.1), (0.29, -0.04, 0.6), "roof", bevel=0.008)
    f.cyl(0.025, 0.025, 0.04, (0.02, -0.04, 0.6), "dark", segs=6, axis="y", bevel=0.0)
    m.port("port_in", (-0.5, 0, PORT_Z), "-x", signal=True, note="đọc ô SAU")
    m.port("port_out", (0.5, 0, PORT_Z), "+x", signal=True, note="xuất 0/1 sang ô TRƯỚC")
    m.channel("flag", "rot", "y", [-1.2, 0.0], {"idle": 0.0, "working": -1.2},
              "tín hiệu 1 = cờ giơ (−1,2 rad quanh trục ngang), 0 = cờ ngang")


# ═════════════════════════ Cổng logic (trống 6 mặt: AND / OR / NOT / XOR / CHỐT / ĐẾM) ═════════════════════════
def gate_symbol(b, k, apo, cz):
    """biểu tượng phép k trên mặt k của trống (dựng như mặt trên rồi quay −k·60° quanh trục X qua tâm trống z = cz)"""
    M = Matrix.Translation(Vector((0, 0, cz))) @ Matrix.Rotation(-k * math.pi / 3, 4, "X")
    z0, z1 = apo, apo + 0.012
    key = "fireHi"
    if k == 0:  # AND: chữ D
        pts = [(-0.06, -0.055), (0.0, -0.055)] + arc_pts(0.0, 0.0, 0.055, -math.pi / 2, math.pi / 2, 6)[1:-1] + [(0.0, 0.055), (-0.06, 0.055)]
        b.prism(pts, z0, z1, key, frame=M, bevel=0.0, caps_only=True)
    elif k in (1, 3):  # OR / XOR: hình khiên (lưng lõm)
        pts = [(-0.06, -0.055), (0.0, -0.045), (0.06, 0.0), (0.0, 0.045), (-0.06, 0.055), (-0.035, 0.0)]
        b.prism(pts, z0, z1, key, frame=M, bevel=0.0, caps_only=True)
        if k == 3:
            b.prism([(-0.09, -0.055), (-0.075, -0.055), (-0.055, 0.0), (-0.075, 0.055), (-0.09, 0.055), (-0.07, 0.0)], z0, z1, key,
                    frame=M, bevel=0.0, caps_only=True)
    elif k == 2:  # NOT: tam giác + vòng
        b.prism([(-0.055, -0.05), (0.035, 0.0), (-0.055, 0.05)], z0, z1, key, frame=M, bevel=0.0, caps_only=True)
        b.prism([(x + 0.055, y) for x, y in circ(0.017, 8)], z0, z1, key, frame=M, bevel=0.0, caps_only=True)
    elif k == 4:  # CHỐT SR: khung + vạch giữa
        for (w, h, x, y) in ((0.12, 0.014, 0, -0.05), (0.12, 0.014, 0, 0.05), (0.014, 0.1, -0.053, 0), (0.014, 0.1, 0.053, 0),
                             (0.09, 0.012, 0, 0)):
            b.prism(rect_pts(w, h, x, y), z0, z1, key, frame=M, bevel=0.0, caps_only=True)
    else:  # ĐẾM: ÷
        b.prism(rect_pts(0.11, 0.016, 0, 0), z0, z1, key, frame=M, bevel=0.0, caps_only=True)
        for y in (-0.04, 0.04):
            b.prism(rect_pts(0.024, 0.024, 0, y), z0, z1, key, frame=M, bevel=0.0, caps_only=True)


@model("gate", (0.7, 0.7, 0.6), (1100, 240), "infra", "Cổng Logic Trống Sáu Mặt")
def build_gate(m):
    b = m.part()
    b.box((0.64, 0.62, 0.05), (0, 0, 0.025), "bay", bevel=0.012, bev="top")
    # bàn điều khiển: lõi tối + khung kem + giá trống
    b.box((0.46, 0.44, 0.16), (0, 0, 0.13), "bay", bevel=0.02)
    posts(b, 0.46, 0.44, 0.05, 0.21, key="roof", s=0.05)
    b.box((0.5, 0.48, 0.025), (0, 0, 0.222), "roof", bevel=0.008, bev="top")
    b.box((0.47, 0.05, 0.012), (0, -0.215, 0.24), "acMag", bevel=0.003, bev="top")
    for sx in (-1, 1):
        b.box((0.05, 0.08, 0.2), (sx * 0.215, 0, 0.32), "bayLt", bevel=0.01, bev="top")
    # ổ vào (sau + hai bên) + mũi tên ra
    for (x, y, rz) in ((-0.28, 0.0, 0.0), (0.0, 0.27, -math.pi / 2), (0.0, -0.27, math.pi / 2)):
        b.box((0.06, 0.1, 0.07), (x, y, 0.085), "dark", bevel=0.008, rot=(0, 0, rz))
    in_notch(b, -0.29, 0.05, s=0.55)
    out_arrow(b, 0.27, 0.05, s=0.7)
    if m.lod == 0:
        g = m.glow("glow")
        for (a, b2) in (((-0.25, 0.2, 0.236), (0.25, 0.2, 0.236)), ((0.24, -0.2, 0.236), (0.24, 0.2, 0.236))):
            g.sweep([a, b2], rectp(0.02, 0.008), "status", side=(0, 0, 1))
        g.box((0.12, 0.03, 0.01), (0.27, -0.12, 0.057), "status", bevel=0.0, bev="none")
        g.no_ao = True
    status_lamp(m, (-0.21, -0.19, 0.235), r=0.055)
    # trống sáu mặt (quay quanh X, mặt k lên trên khi góc = k·60°)
    apo = 0.11
    cz = 0.36
    m.pivot("drum", (0, 0, cz))
    d = m.moving("drum")
    hexp = [(apo / math.cos(math.pi / 6) * math.cos(TAU * i / 6), cz + apo / math.cos(math.pi / 6) * math.sin(TAU * i / 6))
            for i in range(6)]
    d.prism(hexp, -0.17, 0.17, "bayLt", frame=frame_yz(), bevel=0.012, caps_only=True)
    for sx in (-1, 1):
        d.cyl(0.1, 0.1, 0.02, (sx * 0.18, 0, cz), "acMag", segs=6, axis="x", bevel=0.0)
    if m.lod == 0:
        for k in range(6):
            gate_symbol(d, k, apo + 0.001, cz)
    m.port("port_in", (-0.5, 0, PORT_Z), "-x", signal=True, note="nhận từ ô logic kề trỏ vào (sau / hai bên)")
    m.port("port_out", (0.5, 0, PORT_Z), "+x", signal=True)
    m.channel("drum", "rot", "x", [0.0, 5 * math.pi / 3], {"idle": 0.0},
              "góc = phép · 60° (AND 0, OR 1, NOT 2, XOR 3, CHỐT 4, ĐẾM 5) — renderer đặt theo p0")


# ═════════════════════════ Lò nung mẻ (KILN) ═════════════════════════
def fire_leaf(m, pivot, boxes):
    """lửa (lá emit trên pivot co theo trục đứng): boxes = [(size, loc, key)]"""
    f = m.part(f"{pivot}_fx", pivot, "emit")
    for size, loc, key in boxes:
        f.box(size, loc, key, bevel=0.0, bev="none")
    return f


@model("kiln", (0.92, 0.92, 1.3), (1900, 360), "machines", "Lò Nung Mẻ Ống Khói")
def build_kiln(m):
    b = m.part()
    base_deck(m, 0.9, 0.9)
    bolts(b, [(sx * 0.405, sy * 0.405) for sx in (-1, 1) for sy in (-1, 1)], 0.07)
    # buồng nung gạch + đai gạch sẫm + khung góc thép
    b.box((0.62, 0.56, 0.4), (0.0, -0.03, 0.27), "brick", bevel=0.025)
    for z in (0.14, 0.3, 0.44):
        band(b, 0.62, 0.56, z, key="brickDk", cy=-0.03, t=0.012)
    posts(b, 0.62, 0.56, 0.07, 0.47, key="bayLt", s=0.05, cy=-0.03)
    # mặt trước (−Y): cửa buồng đốt vòm + hai lỗ nhìn lửa (lòng tối, lửa emit phía sau)
    arch = [(-0.13, 0.08), (0.13, 0.08), (0.13, 0.17)] + arc_pts(0.0, 0.17, 0.13, 0.0, math.pi, 6)[1:-1] + [(-0.13, 0.17)]
    b.prism(arch, 0.0, 0.03, "void", frame=frame_xz((0.0, -0.31, 0.0)), bevel=0.0, caps_only=True)
    b.prism([(x * 1.18, (z - 0.08) * 1.18 + 0.07) for x, z in arch], -0.005, 0.02, "bay", frame=frame_xz((0.0, -0.305, 0.0)),
            bevel=0.006, caps_only=True)
    for x in (-0.2, 0.2):
        b.cyl(0.04, 0.04, 0.03, (x, -0.316, 0.36), "void", segs=8, axis="y", bevel=0.0)
        b.cyl(0.055, 0.055, 0.02, (x, -0.312, 0.36), "bay", segs=8, axis="y", bevel=0.004)
    # mái phẳng sáng + màu nhiệt
    top = roof_slab(m, 0.72, 0.66, 0.47, cx=0.0, cy=-0.02, accent="acHeat", edge="-y", seams=2)
    # ống khói gạch cao ở góc sau trái (+Y, −X): hình bóng nhận diện; ống dẫn khói thải ra cổng xả mặt trái (+Y)
    SX, SY = -0.2, 0.22
    b.lathe([(0.12, top), (0.12, top + 0.06), (0.1, top + 0.1), (0.085, 1.12), (0.1, 1.14), (0.1, 1.2), (0.075, 1.2)],
            (SX, SY, 0), "brick", segs=10, row_keys={0: "bay", 1: "bayLt", 4: "bay", 5: "bay"})
    b.cyl(0.07, 0.07, 0.02, (SX, SY, 1.19), "void", segs=8, bevel=0.0)
    for z in (0.8, 0.95):
        b.lathe([(0.094, z), (0.094, z + 0.03)], (SX, SY, 0), "acHeat" if z == 0.8 else "bayLt", segs=10, cap_bot=False,
                cap_top=False)
    tube(b, [(0.15, 0.25, 0.3), (0.15, 0.4, 0.3), (0.15, 0.47, PIPE_Z)], 0.06, "bayLt", n=8, side=(1, 0, 0))
    port_flange(b, 0.15, 0.47, PIPE_Z, axis="y")
    b.box((0.16, 0.05, 0.03), (0.15, 0.47, PIPE_Z + 0.1), "acHeat", bevel=0.004, detail=True)
    # cấp khí nóng: ống đồng ở mặt trước phải → vòi đốt
    tube(b, [(0.38, -0.2, PIPE_Z), (0.33, -0.2, PIPE_Z), (0.33, -0.2, 0.12)], 0.035, "copper", n=8, side=(0, 1, 0))
    b.box((0.08, 0.1, 0.1), (0.36, -0.2, 0.12), "bay", bevel=0.01)
    mouth(b, 0.33, w=0.3, h=0.12, z0=0.07)
    mouth(b, -0.33, w=0.3, h=0.12, z0=0.07, sign=-1, frame="roof")
    out_arrow(b, 0.405, 0.07, s=0.85)
    in_notch(b, -0.405, 0.07, s=0.85)
    status_lamp(m, (0.3, 0.3, top), r=0.08)
    code_plate(m, (0.311, 0.12, 0.3), "+x", w=0.1, h=0.06)
    led_v(m, -0.311, -0.25, 0.12, 0.42, "-x")
    m.anchor("smokeAnchor", (SX, SY, 1.22))
    # cửa lò phía vào (nâng lên khi chờ nạp, hạ khi nung)
    m.pivot("door", (-0.32, 0.0, 0.07))
    d = m.moving("door")
    d.box((0.03, 0.32, 0.26), (-0.325, 0.0, 0.2), "roof", bevel=0.008, bev="top")
    d.box((0.035, 0.33, 0.03), (-0.326, 0.0, 0.08), "stripe", bevel=0.0, bev="none")
    for z in (0.15, 0.24):
        d.box((0.034, 0.3, 0.01), (-0.327, 0.0, z), "roofDk", bevel=0.0, bev="none", detail=True)
    # lửa trong buồng (emit): sau cửa vòm + sau hai lỗ nhìn
    # (đặt TRƯỚC mặt lòng tối của cửa vòm / lỗ nhìn — sau khung)
    m.pivot("fire", (0.0, -0.35, 0.08))
    fire_leaf(m, "fire", [((0.22, 0.01, 0.19), (0.0, -0.347, 0.175), "fire"), ((0.13, 0.01, 0.11), (0.0, -0.353, 0.15), "fireHi"),
                          ((0.07, 0.01, 0.06), (-0.2, -0.336, 0.36), "fire"), ((0.07, 0.01, 0.06), (0.2, -0.336, 0.36), "fire")])
    m.port("port_in", (-0.5, 0, PORT_Z), "-x", accepts="back+sides", item="BLANK")
    m.port("port_out", (0.5, 0, PORT_Z), "+x", item="SHELL")
    m.port("port_vent", (0.15, 0.5, PIPE_Z), "+y", fluid=True, note="cổng xả khói (mặt trái) — nối ống để thu hồi khí nóng")
    m.channel("door", "pos", "z", [0.0, 0.24], {"idle": 0.24, "working": [[0.0, 0.24], [0.08, 0.0], [0.92, 0.0], [1.0, 0.24]],
                                                "blocked": 0.0, "noPower": "freeze"}, "mở khi chờ nạp, đóng khi nung")
    m.channel("fire", "scale", "z", [0.05, 1.0], {"idle": 0.05, "working": [[0.0, 0.3], [0.1, 1.0], [0.3, 0.85], [0.5, 1.0],
                                                                          [0.7, 0.85], [0.9, 1.0], [1.0, 0.4]],
                                                  "blocked": 0.35, "noPower": 0.05},
              "ánh lửa: rảnh = than (co gần hết); nung = cháy, thở chậm theo mẻ (≪ 1 Hz)")


# ═════════════════════════ Giàn phơi gió (DRY_AIR) ═════════════════════════
@model("dryRack", (0.92, 0.9, 1.25), (1700, 320), "machines", "Giàn Phơi Gió")
def build_dry_rack(m):
    b = m.part()
    base_deck(m, 0.9, 0.86)
    # khung thép hở + 2 tầng giá nan tĩnh
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box((0.045, 0.045, 0.74), (sx * 0.32, sy * 0.3, 0.44), "bayLt", bevel=0.008, bev="top")
    for sy in (-1, 1):
        b.sweep([(-0.32, sy * 0.3, 0.12), (0.32, sy * 0.3, 0.74)], rectp(0.02, 0.02), "bay", side=(0, 1, 0), detail=True)
    for z in (0.26, 0.48):
        for i in range(5):
            b.box((0.66, 0.04, 0.018), (0.0, -0.24 + i * 0.12, z), "woodLt", bevel=0.0, bev="none")
        for x in (-0.22, 0.0, 0.22):  # phôi đang phơi
            for y in (-0.15, 0.13):
                b.box((0.1, 0.1, 0.06), (x, y, z + 0.04), "clay", bevel=0.012)
    # mái che nửa sau (+Y) sáng — nửa trước hở để thấy giá
    top = roof_slab(m, 0.76, 0.4, 0.78, cx=0.0, cy=0.21, accent="acSky", edge="+y", tab=False)
    b.box((0.76, 0.04, 0.05), (0.0, 0.0, 0.8), "bayLt", bevel=0.008)
    b.cyl(0.025, 0.025, 0.28, (0.0, 0.21, top + 0.14), "steel", segs=6, bevel=0.0)
    status_lamp(m, (0.32, -0.3, 0.81), r=0.07)
    mouth(b, 0.33, w=0.3, h=0.12, z0=0.07)
    mouth(b, -0.33, w=0.3, h=0.12, z0=0.07, sign=-1, frame="roof")
    out_arrow(b, 0.405, 0.07, s=0.85)
    in_notch(b, -0.405, 0.07, s=0.85)
    code_plate(m, (0.0, -0.431, 0.035), "-y", w=0.1, h=0.03)
    # tua-bin gió trục đứng trên mái
    m.pivot("fan", (0.0, 0.21, top + 0.28))
    f = m.moving("fan")
    for i in range(3):
        a = TAU * i / 3
        f.box((0.22, 0.02, 0.16), (0.11 * math.cos(a), 0.21 + 0.11 * math.sin(a), top + 0.28), "roof", bevel=0.006,
              rot=(0, 0, a))
        f.box((0.02, 0.06, 0.16), (0.22 * math.cos(a) - 0.02 * math.sin(a), 0.21 + 0.22 * math.sin(a) + 0.02 * math.cos(a),
                                   top + 0.28), "acSky", bevel=0.004, rot=(0, 0, a))
    f.cyl(0.04, 0.04, 0.2, (0.0, 0.21, top + 0.28), "bay", segs=8, bevel=0.0)
    m.no_cull.add("fan")
    # khay trên cùng trượt theo mẻ (phôi tiến dần ra cửa)
    m.pivot("tray", (0.0, 0.0, 0.66))
    t = m.moving("tray")
    for i in range(5):
        t.box((0.62, 0.04, 0.018), (-0.02, -0.24 + i * 0.12, 0.66), "wood", bevel=0.0, bev="none")
    for x in (-0.2, 0.05):
        t.box((0.1, 0.1, 0.06), (x, -0.02, 0.7), "clay", bevel=0.012)
    m.port("port_in", (-0.5, 0, PORT_Z), "-x", accepts="back+sides", item="CLAY")
    m.port("port_out", (0.5, 0, PORT_Z), "+x", item="BLANK")
    m.channel("fan", "rot", "z", [0.0, TAU], {"idle": "spin 0,15 vòng/s", "working": "spin 0,6 vòng/s", "blocked": "spin 0,15 vòng/s",
                                             "noPower": "spin 0,15 vòng/s"}, "tua-bin gió luôn quay (gió), nhanh hơn khi phơi")
    m.channel("tray", "pos", "x", [0.0, 0.08], {"idle": 0.0, "working": [[0.0, 0.0], [1.0, 0.08]], "blocked": 0.08},
              "khay trượt dần theo tiến độ phơi")


# ═════════════════════════ Buồng sấy nhiệt (DRY_HOT) ═════════════════════════
@model("dryer", (0.92, 0.9, 1.05), (1700, 330), "machines", "Buồng Sấy Nhiệt")
def build_dryer(m):
    b = m.part()
    base_deck(m, 0.9, 0.86)
    # buồng cách nhiệt: chân tối + tấm ốp kem có mạch chần
    b.box((0.64, 0.6, 0.1), (0.0, 0.0, 0.12), "bay", bevel=0.012, bev="top")
    b.box((0.62, 0.58, 0.32), (0.0, 0.0, 0.33), "roof", bevel=0.03)
    for x in (-0.15, 0.06):
        seam(b, (x, -0.293, 0.33), 0.3, "-y", key="roofDk")
    for z in (0.26, 0.4):
        band(b, 0.62, 0.58, z, key="roofDk", t=0.01, out=0.003)
    # cửa kính nóng (emit sau khung tối)
    b.box((0.2, 0.02, 0.16), (0.17, -0.295, 0.34), "bay", bevel=0.006)
    b.box((0.16, 0.02, 0.12), (0.17, -0.3, 0.34), "void", bevel=0.0, bev="none")
    top = roof_slab(m, 0.7, 0.66, 0.49, accent="acHeat", edge="-y")
    # cuộn ống đồng trên mái (lộ bộ trao nhiệt) + hộp quạt tuần hoàn
    path = []
    for i in range(5):
        y = -0.2 + i * 0.09
        xs = (-0.28, -0.02) if i % 2 == 0 else (-0.02, -0.28)
        path += [(xs[0], y, top + 0.04), (xs[1], y, top + 0.04)]
    tube(b, path, 0.022, "copper", n=6, side=(0, 0, 1))
    b.cyl(0.15, 0.15, 0.08, (0.17, 0.05, top + 0.04), "bay", segs=12, bevel=0.012)
    b.cyl(0.155, 0.155, 0.02, (0.17, 0.05, top + 0.085), "bayLt", segs=12, bevel=0.0)
    # ống khí nóng vào (+Y)
    tube(b, [(0.17, 0.2, top + 0.02), (0.17, 0.4, top + 0.02), (0.17, 0.47, PIPE_Z)], 0.04, "copper", n=8, side=(1, 0, 0))
    port_flange(b, 0.17, 0.47, PIPE_Z, axis="y")
    mouth(b, 0.33, w=0.3, h=0.12, z0=0.07)
    mouth(b, -0.33, w=0.3, h=0.12, z0=0.07, sign=-1, frame="roof")
    out_arrow(b, 0.405, 0.07, s=0.85)
    in_notch(b, -0.405, 0.07, s=0.85)
    status_lamp(m, (-0.27, -0.27, top), r=0.075)
    code_plate(m, (-0.15, -0.296, 0.17), "-y", w=0.1, h=0.05)
    m.anchor("smokeAnchor", (0.17, 0.05, top + 0.12))
    m.pivot("fan", (0.17, 0.05, top + 0.1))
    f = m.moving("fan")
    for i in range(4):
        a = TAU * i / 4 + 0.3
        f.box((0.12, 0.035, 0.012), (0.17 + 0.065 * math.cos(a), 0.05 + 0.065 * math.sin(a), top + 0.1), "steelLt", bevel=0.0,
              bev="none", rot=(0.3, 0, a))
    f.cyl(0.025, 0.025, 0.03, (0.17, 0.05, top + 0.1), "acHeat", segs=8, bevel=0.0)
    m.pivot("heat", (0.17, -0.31, 0.28))
    fire_leaf(m, "heat", [((0.15, 0.012, 0.11), (0.17, -0.311, 0.34), "fire")])
    m.port("port_in", (-0.5, 0, PORT_Z), "-x", accepts="back+sides", item="CLAY")
    m.port("port_out", (0.5, 0, PORT_Z), "+x", item="BLANK")
    m.port("port_heat", (0.17, 0.5, PIPE_Z), "+y", fluid=True, note="khí nóng vào (ống kề bất kỳ phía)")
    m.channel("fan", "rot", "z", [0.0, TAU], {"idle": "stop", "working": "spin 1,5 vòng/s", "blocked": "stop", "noPower": "stop"},
              "quạt tuần hoàn khí nóng")
    m.channel("heat", "scale", "z", [0.05, 1.0], {"idle": 0.05, "working": [[0.0, 0.6], [0.5, 1.0], [1.0, 0.6]], "blocked": 0.5,
                                                  "noPower": 0.05}, "cửa kính đỏ nóng khi sấy")


# ═════════════════════════ Lò đốt mảnh (BURNER) ═════════════════════════
@model("burner", (0.9, 0.9, 1.3), (1600, 330), "machines", "Lò Đốt Mảnh")
def build_burner(m):
    b = m.part()
    base_deck(m, 0.88, 0.88, mouths=(-1,))
    # buồng đốt trụ tối + đai + vành mái sáng
    b.lathe([(0.3, 0.07), (0.3, 0.42), (0.27, 0.46)], (0.02, 0.0, 0), "bay", segs=14, cap_bot=False, row_keys={1: "bayLt"})
    for z in (0.16, 0.32):
        b.lathe([(0.308, z - 0.015), (0.308, z + 0.015)], (0.02, 0.0, 0), "bayLt", segs=14, cap_bot=False, cap_top=False)
    b.lathe([(0.34, 0.45), (0.34, 0.5), (0.2, 0.56), (0.12, 0.6)], (0.02, 0.0, 0), "roof", segs=14, row_keys={0: "acHeat"})
    # cửa lửa mặt trước (−Y) — lòng tối + lửa emit
    b.box((0.2, 0.06, 0.16), (0.02, -0.28, 0.2), "void", bevel=0.01)
    b.box((0.26, 0.04, 0.03), (0.02, -0.3, 0.3), "bayLt", bevel=0.006)
    b.box((0.26, 0.04, 0.03), (0.02, -0.3, 0.1), "stripe", bevel=0.0, bev="none")
    # phễu nạp mảnh trên cửa vào (−X)
    hop = [(-0.13, 0.0), (0.13, 0.0), (0.2, 0.16), (-0.2, 0.16)]
    b.prism([(x, z + 0.32) for x, z in hop], -0.42, -0.3, "roof", frame=frame_yz(), bevel=0.012, caps_only=True)
    b.box((0.1, 0.24, 0.03), (-0.36, 0.0, 0.47), "void", bevel=0.0, bev="none")
    b.box((0.08, 0.16, 0.24), (-0.33, 0.0, 0.2), "bayLt", bevel=0.01)
    # ống khói thép mảnh + chụp + ống dẫn khí nóng ra cổng xả mặt trái (+Y)
    b.cyl(0.07, 0.06, 0.62, (0.02, 0.0, 0.9), "steel", segs=10, bevel=0.0)
    b.cyl(0.085, 0.085, 0.04, (0.02, 0.0, 0.75), "acHeat", segs=10, bevel=0.0)
    b.cyl(0.1, 0.07, 0.06, (0.02, 0.0, 1.22), "bay", segs=10, bevel=0.008)
    tube(b, [(0.02, 0.16, 0.5), (0.02, 0.4, 0.42), (0.02, 0.47, PIPE_Z)], 0.055, "bayLt", n=8, side=(1, 0, 0))
    port_flange(b, 0.02, 0.47, PIPE_Z, axis="y")
    b.box((0.16, 0.05, 0.03), (0.02, 0.47, PIPE_Z + 0.1), "acHeat", bevel=0.004, detail=True)
    in_notch(b, -0.405, 0.07, s=0.85)
    mouth(b, -0.36, w=0.3, h=0.1, z0=0.07, sign=-1, frame="roof")
    status_lamp(m, (0.32, -0.3, 0.19), r=0.075, pod=(0.15, 0.15, 0.12))
    code_plate(m, (0.33, 0.25, 0.2), "+x", w=0.1, h=0.06)
    m.anchor("smokeAnchor", (0.02, 0.0, 1.27))
    m.pivot("fire", (0.02, -0.31, 0.12))
    fire_leaf(m, "fire", [((0.17, 0.01, 0.14), (0.02, -0.315, 0.2), "fire"), ((0.1, 0.01, 0.09), (0.02, -0.322, 0.18), "fireHi")])
    m.port("port_in", (-0.5, 0, PORT_Z), "-x", accepts="back+sides", item="SHARD")
    m.port("port_vent", (0.02, 0.5, PIPE_Z), "+y", fluid=True, note="khí nóng ra (mặt trái), 120 / mảnh")
    m.channel("fire", "scale", "z", [0.05, 1.0], {"idle": 0.05, "working": [[0.0, 0.5], [0.25, 1.0], [0.5, 0.75], [0.75, 1.0],
                                                                          [1.0, 0.5]],
                                                  "blocked": 0.3, "noPower": 0.05}, "lửa theo mẻ 2 s (thở ≤ 1 Hz)")


# ═════════════════════════ Máy tái chế (RECYCLE) ═════════════════════════
@model("recycler", (0.92, 0.92, 1.0), (2100, 360), "machines", "Máy Tái Chế Con Lăn")
def build_recycler(m):
    b = m.part()
    base_deck(m, 0.9, 0.9)
    bolts(b, [(sx * 0.405, sy * 0.405) for sx in (-1, 1) for sy in (-1, 1)], 0.07)
    # lõi tối + mái sáng quanh miệng phễu lớn — nhìn từ trên thấy hai con lăn nghiền
    b.box((0.66, 0.6, 0.3), (0.0, 0.0, 0.22), "bay", bevel=0.025)
    posts(b, 0.66, 0.6, 0.07, 0.37, key="roof", s=0.05)
    gear(b, (-0.12, -0.3, 0.22), 0.09, 10, 0.02, face="-y", key="steelLt")
    gear(b, (0.04, -0.3, 0.2), 0.06, 8, 0.02, face="-y", key="acGreen")
    top = 0.39
    b.box((0.72, 0.16, 0.05), (0.0, 0.25, top + 0.04), "roof", bevel=0.012, bev="top")
    b.box((0.72, 0.16, 0.05), (0.0, -0.25, top + 0.04), "roof", bevel=0.012, bev="top")
    b.box((0.16, 0.34, 0.05), (0.28, 0.0, top + 0.04), "roof", bevel=0.012, bev="top")
    b.box((0.7, 0.055, 0.012), (0.0, -0.305, top + 0.07), "acGreen", bevel=0.003, bev="top")
    # phễu (thành nghiêng vào trong, lòng tối)
    outer = [(-0.2, top + 0.2), (-0.12, top - 0.02), (0.12, top - 0.02), (0.2, top + 0.2)]
    inner = [(0.16, top + 0.2), (0.09, top + 0.02), (-0.09, top + 0.02), (-0.16, top + 0.2)]
    b.prism(outer + inner, -0.32, 0.2, "roofDk", frame=frame_yz(), bevel=0.012, caps_only=True, inner_key="bay")
    b.box((0.5, 0.2, 0.02), (-0.06, 0.0, top - 0.03), "void", bevel=0.0, bev="none")
    # nước rửa: bình lam + ống vào từ +Y
    b.cyl(0.08, 0.08, 0.22, (0.3, 0.3, 0.2), "acBlue", segs=10, bevel=0.012)
    tube(b, [(0.3, 0.3, 0.3), (0.3, 0.42, 0.3), (0.3, 0.47, PIPE_Z)], 0.035, "steelLt", n=8, side=(1, 0, 0))
    port_flange(b, 0.3, 0.47, PIPE_Z, axis="y")
    mouth(b, 0.34, w=0.3, h=0.12, z0=0.07)
    mouth(b, -0.34, w=0.3, h=0.12, z0=0.07, sign=-1, frame="roof")
    out_arrow(b, 0.405, 0.07, s=0.85)
    in_notch(b, -0.405, 0.07, s=0.85)
    status_lamp(m, (0.3, -0.25, top + 0.07), r=0.075)
    code_plate(m, (0.331, 0.0, 0.2), "+x", w=0.1, h=0.06)
    m.anchor("dustAnchor", (-0.06, 0.0, top + 0.12))
    for nm, sy in (("rollA", 0.06), ("rollB", -0.06)):
        m.pivot(nm, (-0.06, sy, top + 0.04))
        r = m.moving(nm)
        r.cyl(0.055, 0.055, 0.46, (-0.06, sy, top + 0.04), "bayLt", segs=10, axis="x", bevel=0.0)
        for x in (-0.2, -0.08, 0.04, 0.16):
            r.cyl(0.068, 0.068, 0.03, (-0.06 + x, sy, top + 0.04), "steelLt", segs=8, axis="x", bevel=0.0)
        m.no_cull.add(nm)
    m.port("port_in", (-0.5, 0, PORT_Z), "-x", accepts="back+sides", item="SHARD")
    m.port("port_out", (0.5, 0, PORT_Z), "+x", item="SHELL")
    m.port("port_water", (0.3, 0.5, PIPE_Z), "+y", fluid=True, note="nước 40 / vỏ (ống kề bất kỳ phía)")
    m.channel("rollA", "rot", "x", [0.0, TAU], {"idle": "stop", "working": "spin 0,8 vòng/s", "blocked": "stop", "noPower": "stop"},
              "hai con lăn quay ngược chiều nhau (nghiền)")
    m.channel("rollB", "rot", "x", [-TAU, 0.0], {"idle": "stop", "working": "spin 0,8 vòng/s", "blocked": "stop", "noPower": "stop"})


# ═════════════════════════ Máy khoan (SOURCE đặt trên ô quặng — sandbox) ═════════════════════════
@model("drill", (0.92, 0.92, 1.35), (1800, 340), "machines", "Máy Khoan Tháp Giàn")
def build_drill(m):
    b = m.part()
    base_deck(m, 0.9, 0.9, mouths=(1,))
    # miệng giếng: vành thép + lòng tối có vụn quặng
    b.cyl(0.2, 0.2, 0.04, (-0.06, 0.0, 0.085), "bayLt", segs=12, bevel=0.008)
    b.cyl(0.14, 0.14, 0.045, (-0.06, 0.0, 0.088), "void", segs=10, bevel=0.0)
    for (x, y) in ((-0.2, 0.12), (0.06, -0.14), (-0.22, -0.1)):
        b.box((0.05, 0.05, 0.03), (x, y, 0.1), "ore", bevel=0.008, rot=(0.3, 0.2, x * 9))
    # tháp giàn 4 chân thuôn (vàng an toàn ở chân) + giằng chéo
    H = 1.12
    for sx in (-1, 1):
        for sy in (-1, 1):
            p0 = (-0.06 + sx * 0.3, sy * 0.3, 0.07)
            p1 = (-0.06 + sx * 0.1, sy * 0.1, H)
            b.sweep([p0, p1], rectp(0.04, 0.04), "bayLt", side=(0, 0, 1))
            b.sweep([p0, (p0[0] + (p1[0] - p0[0]) * 0.15, p0[1] + (p1[1] - p0[1]) * 0.15, 0.07 + (H - 0.07) * 0.15)],
                    rectp(0.05, 0.05), "stripe", side=(0, 0, 1))
    for sx in (-1, 1):  # giằng chéo ở hai mặt bên (±X) — mặt trước hở, thấy đầu + mũi khoan
        for (z0, z1, k0, k1) in ((0.2, 0.62, -1, 1), (0.62, 0.95, 1, -1)):
            f0 = (z0 - 0.07) / (H - 0.07)
            f1 = (z1 - 0.07) / (H - 0.07)
            w0 = 0.3 - 0.2 * f0
            w1 = 0.3 - 0.2 * f1
            b.sweep([(-0.06 + sx * w0, k0 * w0, z0), (-0.06 + sx * w1, k1 * w1, z1)], rectp(0.02, 0.02), "bay", side=(0, 0, 1),
                    detail=True)
    roof_slab(m, 0.3, 0.3, H, cx=-0.06, accent="stripe", edge="-y", tab=False, seams=0, t=0.04)
    # băng xả ngắn từ giếng ra cửa (+X)
    b.box((0.26, 0.16, 0.05), (0.22, 0.0, 0.1), "rubber", bevel=0.008)
    for sy in (-1, 1):
        b.box((0.26, 0.025, 0.06), (0.22, sy * 0.09, 0.12), "roof", bevel=0.006, bev="top")
    mouth(b, 0.34, w=0.3, h=0.1, z0=0.07, frame="roof")
    out_arrow(b, 0.405, 0.07, s=0.85)
    status_lamp(m, (0.3, -0.3, 0.2), r=0.08, pod=(0.16, 0.16, 0.13))
    code_plate(m, (0.381, -0.3, 0.13), "+x", w=0.1, h=0.05)
    m.anchor("dustAnchor", (-0.06, 0.0, 0.14))
    # đầu khoan (nhún theo nhịp) mang mô-tơ + cần; mũi khoan xoắn quay (con của đầu khoan)
    m.pivot("head", (-0.06, 0.0, 0.72))
    h = m.moving("head")
    h.box((0.24, 0.2, 0.15), (-0.06, 0.0, 0.795), "roof", bevel=0.02)
    h.box((0.25, 0.21, 0.035), (-0.06, 0.0, 0.73), "stripe", bevel=0.0, bev="none")
    h.box((0.12, 0.08, 0.1), (-0.06, 0.12, 0.8), "bay", bevel=0.012)
    h.cyl(0.03, 0.03, 0.22, (-0.06, 0.0, 0.97), "steel", segs=8, bevel=0.0)
    m.pivot("bit", (-0.06, 0.0, 0.72), "head")
    t = m.moving("bit")
    t.cyl(0.035, 0.035, 0.6, (-0.06, 0.0, 0.42), "steelLt", segs=8, bevel=0.0)
    for i in range(7):  # cánh xoắn
        z = 0.16 + i * 0.075
        a = i * 1.1
        t.box((0.17, 0.03, 0.02), (-0.06, 0.0, z), "steel", bevel=0.0, bev="none", rot=(0.35, 0, a))
    m.no_cull.add("bit")
    m.port("port_out", (0.5, 0, PORT_Z), "+x")
    m.channel("head", "pos", "z", [-0.06, 0.0], {"idle": 0.0, "working": [[0.0, 0.0], [0.5, -0.06], [1.0, 0.0]], "blocked": 0.0,
                                                 "noPower": "freeze"}, "nhún theo nhịp nhả món")
    m.channel("bit", "rot", "z", [0.0, TAU], {"idle": "stop", "working": "spin 1,6 vòng/s", "blocked": "stop", "noPower": "stop"},
              "mũi khoan xoắn quay khi khoan")


# ═════════════════════════ Vệt quặng (sandbox: ô mang cờ ORE — renderer vẽ như "thực thể ảo") ═════════════════════════
def ore_cluster(m, crystal, crystal_hi, rock="stone", seed=3):
    """cụm đá vát mặt thấp trên nền đất tối + tinh thể quặng nhô lên (màu quặng) — đọc được "mỏ" từ camera xây"""
    rnd = random.Random(seed)
    b = m.part()
    disc = [(0.4 * math.cos(TAU * i / 9) * (0.85 + 0.15 * rnd.random()), 0.4 * math.sin(TAU * i / 9) * (0.85 + 0.15 * rnd.random()))
            for i in range(9)]
    b.prism(disc, 0.0, 0.025, "stoneDk", bevel=0.01, bevel_top_only=True)
    rocks = ((-0.18, 0.12, 0.17, 0.16), (0.16, 0.16, 0.13, 0.11), (0.1, -0.17, 0.15, 0.13), (-0.2, -0.16, 0.1, 0.08), (0.27, -0.02, 0.08, 0.07))
    for (x, y, r, h) in rocks:
        n = 6
        pts = [(x + r * math.cos(TAU * i / n + rnd.random() * 0.5) * (0.75 + 0.25 * rnd.random()),
                y + r * math.sin(TAU * i / n + rnd.random() * 0.5) * (0.75 + 0.25 * rnd.random())) for i in range(n)]
        b.prism(pts, 0.02, 0.02 + h, rock, bevel=0.025, side_key="stoneDk")
    # tinh thể: lăng trụ 5 cạnh nghiêng, đầu nhọn sáng
    for (x, y, h, a, k) in ((-0.06, 0.02, 0.3, 0.25, crystal), (0.03, 0.06, 0.22, -0.3, crystal_hi), (-0.12, -0.04, 0.18, 0.5, crystal),
                            (0.2, 0.08, 0.16, -0.2, crystal), (0.04, -0.12, 0.2, 0.15, crystal_hi), (-0.22, 0.2, 0.13, -0.4, crystal_hi)):
        h *= 1.3
        b.lathe([(0.065, 0.0), (0.065, h * 0.7), (0.0, h)], (x, y, 0.02), k, segs=5, rot=(a, a * 0.6, 0), cap_top=False,
                row_keys={1: crystal_hi})
    m.notes.append("vệt quặng A1d: một ô quặng không có công trình → một bản sao (renderer quay theo băm ô)")


@model("oreSand", (0.9, 0.9, 0.45), (520, 80), "infra", "Vệt quặng cát thạch anh")
def build_ore_sand(m):
    ore_cluster(m, "ore", "fireHi", seed=3)


@model("oreShell", (0.9, 0.9, 0.45), (520, 80), "infra", "Vệt quặng vỏ gốm")
def build_ore_shell(m):
    ore_cluster(m, "acCoral", "clay", seed=5)


# ───────────────────────── Blender: cảnh, vật liệu, object ─────────────────────────
def scene_setup():
    if bpy.app.background and not bpy.data.filepath:
        bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.data.scenes.get(SCENE) or bpy.data.scenes.new(SCENE)
    win = getattr(bpy.context, "window", None)
    if win is not None:
        win.scene = sc
    for ob in list(sc.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    for coll in list(sc.collection.children):
        if coll.name.startswith("fp1_"):
            bpy.data.collections.remove(coll)
    for me in list(bpy.data.meshes):
        if me.users == 0 and me.name.startswith("fp1_"):
            bpy.data.meshes.remove(me)
    sc.unit_settings.system = "METRIC"
    return sc


def get_coll(sc, name):
    c = bpy.data.collections.get(name)
    if c is None:
        c = bpy.data.collections.new(name)
    if c.name not in sc.collection.children:
        sc.collection.children.link(c)
    return c


def _nodes(mat):
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    return nt


def mat_paint():
    """vật liệu chung: màu đỉnh → Principled (xuất) — game đổi sang toon"""
    m = bpy.data.materials.get("fac_paint") or bpy.data.materials.new("fac_paint")
    nt = _nodes(m)
    ca = nt.nodes.new("ShaderNodeVertexColor")
    ca.layer_name = "Col"
    bs = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bs.inputs["Roughness"].default_value = 0.75
    nt.links.new(ca.outputs["Color"], bs.inputs["Base Color"])
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(bs.outputs[0], out.inputs["Surface"])
    return m


def mat_glow():
    m = bpy.data.materials.get("glow_status") or bpy.data.materials.new("glow_status")
    nt = _nodes(m)
    bs = nt.nodes.new("ShaderNodeBsdfPrincipled")
    c = colour("status")
    bs.inputs["Base Color"].default_value = c
    bs.inputs["Emission Color"].default_value = c
    bs.inputs["Emission Strength"].default_value = 3.0
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(bs.outputs[0], out.inputs["Surface"])
    return m


def mat_emit():
    """A1d: phát sáng theo màu đỉnh (lửa trong lò, ô kính nóng) — game: cờ EMIT, không chiếu sáng lại, không theo trạng thái"""
    m = bpy.data.materials.get("emit_fire") or bpy.data.materials.new("emit_fire")
    nt = _nodes(m)
    ca = nt.nodes.new("ShaderNodeVertexColor")
    ca.layer_name = "Col"
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Strength"].default_value = 2.5
    nt.links.new(ca.outputs["Color"], em.inputs["Color"])
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(em.outputs[0], out.inputs["Surface"])
    return m


def mat_atlas(name, tex):
    """decal / lá: atlas có alpha cắt (ảnh ngoài GLB — xuất với export_image_format = NONE)"""
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    nt = _nodes(m)
    im = nt.nodes.new("ShaderNodeTexImage")
    path = os.path.join(OUT_DIR, "tex", tex)
    if os.path.exists(path):
        im.image = bpy.data.images.load(path, check_existing=True)
        im.image.reload()
    im.interpolation = "Linear"
    bs = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bs.inputs["Roughness"].default_value = 0.8
    nt.links.new(im.outputs["Color"], bs.inputs["Base Color"])
    nt.links.new(im.outputs["Alpha"], bs.inputs["Alpha"])
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(bs.outputs[0], out.inputs["Surface"])
    for k, v in (("surface_render_method", "DITHERED"), ("blend_method", "CLIP")):
        try:
            setattr(m, k, v)
        except Exception:
            pass
    m.use_backface_culling = False
    return m


MATS = {}


SMOOTH_BEVEL = math.radians(65)  # mép vát ↔ mặt kề: luôn liền (bắt highlight toon)
SMOOTH_ROUND = math.radians(62)  # trụ / tiện / ống ≥ 6 cạnh: liền
SMOOTH_FLAT = math.radians(31)  # khối phẳng: chỉ cung tròn chia nhỏ mới liền


def _edge_smooth(e, sm, pid):
    if len(e.link_faces) != 2:
        return False
    a, b = e.link_faces
    if a.normal.length < 0.5 or b.normal.length < 0.5:
        return False
    ang = a.normal.angle(b.normal, 0.0)
    ta, tb = a[sm], b[sm]
    if ta == 2 or tb == 2:
        return ang < SMOOTH_BEVEL
    if ta == 1 and tb == 1 and a[pid] == b[pid]:
        return ang < SMOOTH_ROUND
    return ang < SMOOTH_FLAT


def weighted_normals(bm, sm, pid):
    """pháp tuyến theo "mặt mạnh" (RESEARCH_RENDER_CODEX §5 · Weighted Normal + Face Strength): mặt vát (yếu) không góp, mặt
    lớn giữ phẳng, mép vát nội suy giữa hai mặt kề → toon bắt một vệt sáng mềm ở cạnh. Trả pháp tuyến theo loop (thứ tự to_mesh)."""
    bm.normal_update()
    smooth = {}
    for e in bm.edges:
        smooth[e] = _edge_smooth(e, sm, pid)
        e.smooth = smooth[e]
    out = []
    for f in bm.faces:
        f.smooth = True
        for lo in f.loops:
            v = lo.vert
            fan = {f}
            stack = [f]
            while stack:
                g = stack.pop()
                for e in g.edges:
                    if smooth[e] and v in e.verts:
                        for h in e.link_faces:
                            if h not in fan:
                                fan.add(h)
                                stack.append(h)
            strong = [h for h in fan if h[sm] != 2] or list(fan)
            acc = Vector((0.0, 0.0, 0.0))
            for h in strong:
                acc += h.normal * max(h.calc_area(), 1e-9)
            out.append(acc.normalized() if acc.length > 1e-12 else f.normal.copy())
    return out


def mb_to_object(mb, name, coll, offset=None, kind="paint"):
    bm = mb.bm
    if offset is not None and offset.length > 0:
        bmesh.ops.translate(bm, vec=-offset, verts=list(bm.verts))
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-5)
    nors = weighted_normals(bm, mb.sm, mb.pid) if kind in ("paint", "glow") else None
    me = bpy.data.meshes.new("fp1_" + name)
    bm.to_mesh(me)
    bm.free()
    for an in ("pid", "sm"):
        a = me.attributes.get(an)
        if a is not None:
            me.attributes.remove(a)
    if me.color_attributes.get("Col") is not None:
        me.color_attributes.active_color = me.color_attributes["Col"]
        me.color_attributes.render_color_index = me.color_attributes.find("Col")
    if nors is not None:
        me.normals_split_custom_set(nors)
    else:
        me.shade_flat()
    me.materials.append(MATS[kind])
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    return ob


def new_empty(name, coll, size=0.08, kind="PLAIN_AXES"):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = kind
    e.empty_display_size = size
    coll.objects.link(e)
    return e


def parent_to(ob, par, world_loc, par_loc):
    ob.parent = par
    ob.matrix_parent_inverse = Matrix.Identity(4)
    ob.location = Vector(world_loc) - Vector(par_loc)


def tri_count(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


def cull_down(mb):
    """bỏ mặt úp thẳng xuống (camera xây luôn nhìn từ trên: 56°–85°) — chỉ cho lá tĩnh / trượt / quay quanh trục đứng"""
    mb.bm.normal_update()
    dead = [f for f in mb.bm.faces if f.normal.z < -0.95]
    if dead:
        bmesh.ops.delete(mb.bm, geom=dead, context="FACES_ONLY")


IMPORTANT = {"arrow": 6.0, "status": 4.0, "void": 4.0, "stripe": 1.6}


def trim_to_budget(mb, budget):
    """LOD1: bỏ dần khối nhỏ nhất (theo diện tích bao × độ quan trọng màu) tới khi vừa ngân sách — giữ silhouette,
    không làm hỏng pháp tuyến như decimate"""
    groups = {}
    for f in mb.bm.faces:
        groups.setdefault(f[mb.pid], []).append(f)

    def tri(fs):
        return sum(len(f.verts) - 2 for f in fs)

    total = sum(tri(fs) for fs in groups.values())
    if total <= budget:
        return total

    def score(item):
        pid, fs = item
        vs = {v for f in fs for v in f.verts}
        lo = [min(v.co[i] for v in vs) for i in range(3)]
        hi = [max(v.co[i] for v in vs) for i in range(3)]
        dx, dy, dz = (hi[i] - lo[i] for i in range(3))
        return (dx * dy + 0.5 * (dx * dz + dy * dz)) * IMPORTANT.get(mb.keys.get(pid, ""), 1.0)

    dead = []
    for pid, fs in sorted(groups.items(), key=score):
        if total <= budget:
            break
        dead += fs
        total -= tri(fs)
    if dead:
        bmesh.ops.delete(mb.bm, geom=dead, context="FACES")
    return total


def can_cull(m, pivot):
    while pivot:
        ch = m.channels.get(pivot)
        if ch and ch["kind"] == "rot" and ch["axis"] != "z":
            return False
        if pivot in m.no_cull:
            return False
        pivot = m.pivots[pivot][1]
    return True


def build_model(mid, lod, coll):
    spec = MODELS[mid]
    m = Model(mid, lod, spec["size"], spec["budget"], spec["family"])
    spec["fn"](m)
    info = {"model": m, "objects": []}
    if lod > 0:
        cull_down(m.one)
        trim_to_budget(m.one, spec["budget"][1])
    else:
        for leaf, (mb, piv, kind) in m.leaves.items():
            if kind in ("paint", "glow") and can_cull(m, piv):
                cull_down(mb)
    if lod > 0:
        bake_ao([m.one], strength=AO_K * 0.9, dist=AO_D)
        ob = mb_to_object(m.one, f"{mid}_LOD1", coll)
        info["root"] = ob
        info["tris"] = tri_count(ob)
        budget = spec["budget"][1]
        if info["tris"] > budget:
            mod = ob.modifiers.new("dec", "DECIMATE")
            mod.ratio = budget / info["tris"] * 0.96
            dg = bpy.context.evaluated_depsgraph_get()
            me2 = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
            old = ob.data
            ob.modifiers.clear()
            ob.data = me2
            bpy.data.meshes.remove(old)
            me2.name = "fp1_" + ob.name
            info["tris"] = tri_count(ob)
            info["decimated"] = True
        return info
    def moves(piv):
        while piv:
            if piv in m.channels:
                return True
            piv = m.pivots[piv][1]
        return False

    solid = [(mb, piv) for mb, piv, kind in m.leaves.values() if kind in ("paint", "glow")]
    static = [mb for mb, piv in solid if not moves(piv)]
    bake_ao(static, strength=AO_K, dist=AO_D)
    for mb, piv in solid:
        if moves(piv):
            bake_ao([mb], strength=AO_K, dist=AO_D, occluders=static + [mb])
    root = new_empty(mid, coll, 0.25, "ARROWS")
    info["root"] = root
    piv_obs = {}

    def piv_obj(name):
        if name is None:
            return root, Vector((0, 0, 0))
        if name in piv_obs:
            return piv_obs[name], m.pivots[name][0]
        loc, par = m.pivots[name]
        pob, ploc = piv_obj(par)
        e = new_empty(f"{mid}_{name}", coll, 0.1, "SPHERE")
        parent_to(e, pob, loc, ploc)
        piv_obs[name] = e
        return e, loc

    for pname in m.pivots:
        piv_obj(pname)
    tris = 0
    for leaf, (mb, piv, kind) in m.leaves.items():
        if not mb.bm.faces:
            continue
        pob, ploc = piv_obj(piv)
        ob = mb_to_object(mb, f"{mid}_{leaf}", coll, offset=ploc, kind=kind)
        parent_to(ob, pob, ploc, ploc)
        tris += tri_count(ob)
        info["objects"].append(ob)
    for aname, (loc, par, _) in m.anchors.items():
        pob, ploc = piv_obj(par)
        e = new_empty(f"{mid}_{aname}", coll, 0.06, "CUBE" if aname.startswith("port") else "PLAIN_AXES")
        parent_to(e, pob, loc, ploc)
    info["tris"] = tris
    info["pivots"] = piv_obs
    return info


def build_all(ids):
    sc = scene_setup()
    MATS["paint"] = mat_paint()
    MATS["glow"] = mat_glow()
    MATS["emit"] = mat_emit()
    MATS["decal"] = mat_atlas("decal_atlas", "decal_atlas.webp")
    MATS["leaf"] = mat_atlas("leaf_atlas", "leaf_atlas.webp")
    MATS["tdecal"] = mat_atlas("decal_trim", "trim_atlas.webp")
    colls = {f: get_coll(sc, f"fp1_{f}") for f in ("machines", "infra")}
    res = {}
    for mid in ids:
        fam = MODELS[mid]["family"]
        r0 = build_model(mid, 0, colls[fam])
        r1 = build_model(mid, 1, colls[fam])
        res[mid] = (r0, r1)
        b = MODELS[mid]["budget"]
        print(f"[fp1] {mid:16s} LOD0 {r0['tris']:5d}/{b[0]:5d}  LOD1 {r1['tris']:4d}/{b[1]:4d}"
              + ("  (decimate)" if r1.get("decimated") else ""))
    return sc, res


# ───────────────────────── xem trước / tờ mẫu (EEVEE, toon + viền mực) ─────────────────────────
def paint_toon(on=True):
    """fac_paint: bật nhánh toon (Shader to RGB → 3 nấc × màu đỉnh → Emission) cho ảnh; tắt trước khi xuất GLB"""
    m = MATS.get("paint") or bpy.data.materials["fac_paint"]
    nt = m.node_tree
    out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
    bs = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    em = next((n for n in nt.nodes if n.type == "EMISSION"), None)
    if em is None:
        ca = next(n for n in nt.nodes if n.type == "VERTEX_COLOR")
        df = nt.nodes.new("ShaderNodeBsdfDiffuse")
        s2r = nt.nodes.new("ShaderNodeShaderToRGB")
        nt.links.new(df.outputs[0], s2r.inputs[0])
        bw = nt.nodes.new("ShaderNodeRGBToBW")
        nt.links.new(s2r.outputs["Color"], bw.inputs[0])
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.interpolation = "CONSTANT"
        els = ramp.color_ramp.elements
        els[0].position, els[0].color = 0.0, (0.60, 0.62, 0.72, 1)
        els[1].position, els[1].color = 0.16, (0.83, 0.83, 0.86, 1)
        e3 = els.new(0.42)
        e3.color = (1.0, 0.985, 0.95, 1)
        nt.links.new(bw.outputs[0], ramp.inputs[0])
        mul = nt.nodes.new("ShaderNodeMix")
        mul.data_type = "RGBA"
        mul.blend_type = "MULTIPLY"
        mul.inputs[0].default_value = 1.0
        nt.links.new(ramp.outputs["Color"], mul.inputs[6])
        nt.links.new(ca.outputs["Color"], mul.inputs[7])
        # viền sáng mép nhìn nghiêng (fresnel nhẹ) — kiểu anime
        lw = nt.nodes.new("ShaderNodeLayerWeight")
        lw.inputs[0].default_value = 0.18
        rim = nt.nodes.new("ShaderNodeMath")
        rim.operation = "GREATER_THAN"
        rim.inputs[1].default_value = 0.72
        nt.links.new(lw.outputs["Facing"], rim.inputs[0])
        add = nt.nodes.new("ShaderNodeMix")
        add.data_type = "RGBA"
        add.blend_type = "SCREEN"
        nt.links.new(rim.outputs[0], add.inputs[0])
        add.inputs[0].default_value = 0.0
        rimk = nt.nodes.new("ShaderNodeMath")
        rimk.operation = "MULTIPLY"
        rimk.inputs[1].default_value = 0.10
        nt.links.new(rim.outputs[0], rimk.inputs[0])
        nt.links.new(rimk.outputs[0], add.inputs[0])
        nt.links.new(mul.outputs[2], add.inputs[6])
        add.inputs[7].default_value = (1, 1, 1, 1)
        em = nt.nodes.new("ShaderNodeEmission")
        nt.links.new(add.outputs[2], em.inputs["Color"])
    nt.links.new((em if on else bs).outputs[0], out.inputs["Surface"])


def ink_material():
    m = bpy.data.materials.get("fp1_ink") or bpy.data.materials.new("fp1_ink")
    nt = _nodes(m)
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (0.018, 0.022, 0.035, 1)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(em.outputs[0], out.inputs["Surface"])
    m.use_backface_culling = True
    return m


def outlines(on=True, width=0.009):
    ink = ink_material()
    sc = bpy.data.scenes[SCENE]
    for ob in sc.objects:
        if ob.type != "MESH" or ob.name.startswith("fp1r_"):
            continue
        mod = ob.modifiers.get("ink")
        if not on:
            if mod:
                ob.modifiers.remove(mod)
            if len(ob.data.materials) > 1:
                ob.data.materials.pop(index=1)
            continue
        if ob.data.materials[0].name in ("glow_status", "decal_atlas", "leaf_atlas"):
            continue
        if len(ob.data.materials) < 2:
            ob.data.materials.append(ink)
        if mod is None:
            mod = ob.modifiers.new("ink", "SOLIDIFY")
        mod.thickness = width
        mod.offset = 1.0
        mod.use_flip_normals = True
        mod.use_rim = False
        mod.material_offset = 1
        mod.use_quality_normals = True


def render_env(sc, res=(1600, 1000), samples=16):
    for eng in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
        try:
            sc.render.engine = eng
            break
        except TypeError:
            pass
    try:
        sc.eevee.taa_render_samples = samples
        sc.eevee.use_shadows = True
    except Exception:
        pass
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = False
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.look = "None"
    sc.render.image_settings.file_format = "JPEG"
    sc.render.image_settings.quality = 90
    w = bpy.data.worlds.get("fp1_world") or bpy.data.worlds.new("fp1_world")
    w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (0.55, 0.68, 0.70, 1)
    bg.inputs["Strength"].default_value = 0.12
    sc.world = w
    coll = get_coll(sc, "fp1_render")
    sun = bpy.data.objects.get("fp1r_sun")
    if sun is None:
        sun = bpy.data.objects.new("fp1r_sun", bpy.data.lights.new("fp1r_sun", "SUN"))
        coll.objects.link(sun)
    sun.data.energy = 1.0
    sun.data.angle = math.radians(3)
    sun.data.color = (1.0, 0.97, 0.9)
    sun.rotation_euler = (math.radians(48), 0, math.radians(-38))
    ground = bpy.data.objects.get("fp1r_ground")
    if ground is None:
        me = bpy.data.meshes.new("fp1r_ground")
        bm = bmesh.new()
        bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=60)
        bm.to_mesh(me)
        bm.free()
        ground = bpy.data.objects.new("fp1r_ground", me)
        coll.objects.link(ground)
        gm = bpy.data.materials.new("fp1r_groundmat")
        nt = _nodes(gm)
        df = nt.nodes.new("ShaderNodeBsdfDiffuse")
        s2r = nt.nodes.new("ShaderNodeShaderToRGB")
        nt.links.new(df.outputs[0], s2r.inputs[0])
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.interpolation = "CONSTANT"
        c = [s2l(v) for v in hex_rgb("#B4BEA4")]
        ramp.color_ramp.elements[0].color = (c[0] * 0.70, c[1] * 0.72, c[2] * 0.82, 1)
        ramp.color_ramp.elements[1].position = 0.2
        ramp.color_ramp.elements[1].color = (c[0], c[1], c[2], 1)
        bw = nt.nodes.new("ShaderNodeRGBToBW")
        nt.links.new(s2r.outputs[0], bw.inputs[0])
        nt.links.new(bw.outputs[0], ramp.inputs[0])
        em = nt.nodes.new("ShaderNodeEmission")
        nt.links.new(ramp.outputs[0], em.inputs[0])
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        nt.links.new(em.outputs[0], out.inputs[0])
        me.materials.append(gm)
    return coll


ORDER = ["crateSrc", "sandSrc", "press", "assembler", "fuser", "cracker", "inserter", "longInserter", "filterInserter",
         "splitter", "chest", "sink", "tunnel", "tunnelExit", "bridgeHead", "bridgeSpan", "windStation", "waterWheel", "pole",
         "terraceWall", "terraceWallOuter", "terraceWallInner", "mooringReeds",
         # A1d: lưu chất / mạch / lò mẻ / tái chế / máy khoan
         "pipeO", "pipeI", "pipeL", "pipeT", "pipeX", "tank", "pump", "intake", "valve", "sensor", "gate",
         "kiln", "dryRack", "dryer", "burner", "recycler", "drill", "oreSand", "oreShell",
         # art lượt 2: băng tải Blender (thay hình thủ tục bản gần)
         "beltStraight", "beltCurve"]


def layout(res, lod, cols=7, sp=1.75, labels=True, yaw=-0.6, row_sp=2.5):
    """xếp mẫu thành lưới để chụp; trả về tâm lưới. filterInserter đặt chồng lên một bản tay gắp"""
    ids = [i for i in ORDER if i in res]
    cells = {}
    k = 0
    for mid in ids:
        if mid == "filterInserter":
            continue
        cells[mid] = (k % cols, k // cols)
        k += 1
    rows = (k + cols - 1) // cols
    for mid in ids:
        r0, r1 = res[mid]
        for i, r in enumerate((r0, r1)):
            ob = r["root"]
            show = i == lod
            for o in [ob] + list(ob.children_recursive):
                o.hide_render = not show
                o.hide_viewport = not show
        c, r = cells.get(mid, (None, None))
        if mid == "filterInserter":
            continue
        pos = Vector(((c - (cols - 1) / 2) * sp, -(r - (rows - 1) / 2) * row_sp, 0))
        for rr in (r0, r1):
            rr["root"].location = pos
            rr["root"].rotation_euler = (0, 0, yaw)
    if "filterInserter" in res and "inserter" in res:
        # tay lọc: bản thứ hai của tay gắp không có — chồng lớp phủ lên ô riêng cạnh tay gắp
        f0, f1 = res["filterInserter"]
        base = res["inserter"][0]["root"].location
        for rr in (f0, f1):
            rr["root"].location = base
            rr["root"].rotation_euler = (0, 0, yaw)
    sc = bpy.data.scenes[SCENE]
    for ob in list(sc.objects):
        if ob.name.startswith("fp1r_lbl"):
            bpy.data.objects.remove(ob, do_unlink=True)
    if labels:
        coll = get_coll(sc, "fp1_render")
        lm = bpy.data.materials.get("fp1_ink") or ink_material()
        for mid in ids:
            if mid == "filterInserter":
                continue
            r = res[mid][lod]
            txt = f"{mid}  {r['tris']}"
            if mid == "inserter" and "filterInserter" in res:
                txt += f" (+lọc {res['filterInserter'][lod]['tris']})"
            cu = bpy.data.curves.new(f"fp1r_lbl_{mid}", "FONT")
            cu.body = txt
            cu.size = 0.15
            cu.align_x = "CENTER"
            ob = bpy.data.objects.new(f"fp1r_lbl_{mid}", cu)
            ob.location = res[mid][0]["root"].location + Vector((0, -0.86, 0.005))
            ob.data.materials.append(lm)
            coll.objects.link(ob)
    pose_all(res, "idle")
    return rows, cols, sp


def pose_value(ch, state="idle", t=None):
    """giá trị kênh ở trạng thái state (hoặc working tại tiến độ t ∈ [0, 1])"""
    poses = ch["poses"]
    v = poses.get("working") if t is not None else poses.get(state)
    if v is None:
        v = poses.get("idle", 0.0)
    if isinstance(v, list):
        tt = t if t is not None else 0.0
        val = v[0][1]
        for (t0, a), (t1, bb) in zip(v, v[1:]):
            if tt > t1:
                val = bb
            elif t0 <= tt <= t1:
                val = a + (bb - a) * ((tt - t0) / max(1e-6, t1 - t0))
                break
        return val
    if isinstance(v, str):
        if t is not None and ch["kind"] == "rot" and ch["range"][1] >= TAU - 1e-3:
            return TAU * t * 0.37
        if v == "fill":
            return ch["range"][1] * 0.55
        if v == "lane":
            return [0.0, math.pi / 2, -math.pi / 2][int((t or 0) * 3) % 3]
        return 0.0
    return float(v)


def apply_pose(res, mid, state="idle", t=None):
    """đặt các pivot theo key pose (để chụp ảnh / kiểm tra)"""
    m = res[mid][0]["model"]
    piv = res[mid][0].get("pivots", {})
    for node, ob in piv.items():
        par = m.pivots[node][1]
        ob.location = m.pivots[node][0] - (m.pivots[par][0] if par else Vector((0, 0, 0)))
        ob.rotation_euler = (0, 0, 0)
        ob.scale = (1, 1, 1)
        ch = m.channels.get(node)
        if ch is None:
            continue
        v = pose_value(ch, state, t)
        ax = "xyz".index(ch["axis"])
        if ch["kind"] == "pos":
            loc = ob.location.copy()
            loc[ax] += v
            ob.location = loc
        elif ch["kind"] == "rot":
            r = [0.0, 0.0, 0.0]
            r[ax] = v
            ob.rotation_euler = r
        elif ch["kind"] == "scale":
            sc_ = [1.0, 1.0, 1.0]
            sc_[ax] = v
            ob.scale = sc_
    if mid == "inserter" and "filterInserter" in res:
        fp = res["filterInserter"][0].get("pivots", {}).get("yawPivot")
        if fp is not None:
            fp.rotation_euler = piv["yawPivot"].rotation_euler.copy()


def pose_all(res, state="idle", t=None):
    for mid in res:
        apply_pose(res, mid, state, t)


def camera(sc, target, pitch=56.0, yaw=0.0, ortho=None, dist=30.0, fov=45.0, name="fp1r_cam"):
    cam = bpy.data.objects.get(name)
    if cam is None:
        cam = bpy.data.objects.new(name, bpy.data.cameras.new(name))
        get_coll(sc, "fp1_render").objects.link(cam)
    p, y = math.radians(pitch), math.radians(yaw)
    d = Vector((math.sin(y) * math.cos(p), -math.cos(y) * math.cos(p), math.sin(p)))
    cam.location = Vector(target) + d * dist
    cam.rotation_euler = (math.pi / 2 - p, 0, y)
    if ortho:
        cam.data.type = "ORTHO"
        cam.data.ortho_scale = ortho
    else:
        cam.data.type = "PERSP"
        cam.data.sensor_fit = "VERTICAL"
        cam.data.angle = math.radians(fov)
    cam.data.clip_end = 300
    sc.camera = cam
    return cam


# ───────────────────────── xuất GLB + models.json ─────────────────────────
def pose_rest(res):
    """đưa mọi mẫu về gốc toạ độ + tư thế nghỉ (trạng thái xuất)"""
    for mid, (r0, r1) in res.items():
        for r in (r0, r1):
            r["root"].location = (0, 0, 0)
            r["root"].rotation_euler = (0, 0, 0)
        m = r0["model"]
        for node, ob in r0.get("pivots", {}).items():
            par = m.pivots[node][1]
            ob.location = m.pivots[node][0] - (m.pivots[par][0] if par else Vector((0, 0, 0)))
            ob.rotation_euler = (0, 0, 0)
            ob.scale = (1, 1, 1)


FILES = {"machines": "factory_machines.glb", "infra": "factory_infra.glb"}


def export_glb(res):
    paint_toon(False)
    outlines(False)
    pose_rest(res)
    sc = bpy.data.scenes[SCENE]
    os.makedirs(OUT_DIR, exist_ok=True)
    props = bpy.ops.export_scene.gltf.get_rna_type().properties.keys()
    out = {}
    for fam, fname in FILES.items():
        objs = []
        for mid, (r0, r1) in res.items():
            if MODELS[mid]["family"] != fam:
                continue
            objs += [r0["root"]] + list(r0["root"].children_recursive) + [r1["root"]]
        if not objs:
            continue
        for ob in sc.objects:
            ob.select_set(False)
        for ob in objs:
            ob.hide_viewport = False
            ob.hide_set(False)
            ob.select_set(True)
        kw = dict(filepath=os.path.join(OUT_DIR, fname), export_format="GLB", use_selection=True, export_apply=False,
                  export_yup=True, export_texcoords=True, export_normals=True, export_tangents=False,
                  export_materials="EXPORT", export_image_format="NONE", export_vertex_color="ACTIVE",
                  export_all_vertex_colors=False, export_animations=False, export_cameras=False, export_lights=False,
                  export_extras=False, export_attributes=False)
        kw = {k: v for k, v in kw.items() if k in props or k == "filepath"}
        bpy.ops.export_scene.gltf(**kw)
        out[fam] = kw["filepath"]
        print(f"[fp1] xuất {fname}: {os.path.getsize(kw['filepath']) / 1024:.1f} KiB")
    return out


B2T_AXIS = {"x": ("x", 1), "y": ("z", -1), "z": ("y", 1)}
B2T_DIR = {"+x": "+x", "-x": "-x", "+y": "-z", "-y": "+z"}


def b2t(v):
    """toạ độ Blender (x, y, z) → three (x, y = z, z = −y), làm tròn 4 chữ số"""
    return [round(v[0], 4), round(v[2], 4), round(-v[1] + 0.0, 4)]


def conv_val(v, sign):
    if isinstance(v, (int, float)):
        return round(v * sign, 4)
    if isinstance(v, list):
        return [[round(t, 3), round(x * sign, 4)] for t, x in v]
    return v


def manifest(res):
    models = {}
    for mid in ORDER:
        if mid not in res:
            continue
        r0, r1 = res[mid]
        m = r0["model"]
        spec = MODELS[mid]
        leaves = {}
        for leaf, (mb, piv, kind) in m.leaves.items():
            nm = f"{mid}_{leaf}"
            if bpy.data.objects.get(nm) is None:
                continue
            leaves[nm] = {"kind": kind, "parent": f"{mid}_{piv}" if piv else mid,
                          "material": {"paint": "fac_paint", "glow": "glow_status", "decal": "decal_atlas",
                                       "leaf": "leaf_atlas", "emit": "emit_fire", "tdecal": "decal_trim"}[kind]}
        pivots = {}
        for node, (loc, par) in m.pivots.items():
            ploc = m.pivots[par][0] if par else Vector((0, 0, 0))
            mesh = f"{mid}_{node}_m"
            pivots[node] = {"node": f"{mid}_{node}", "parent": f"{mid}_{par}" if par else mid,
                            "pos": b2t(loc), "local": b2t(loc - ploc), "mesh": mesh if mesh in leaves else None}
        ports, anchors = {}, {}
        for an, (loc, par, info) in m.anchors.items():
            d = {"node": f"{mid}_{an}", "parent": f"{mid}_{par}" if par else mid, "pos": b2t(loc)}
            for k, v in info.items():
                d[k] = B2T_DIR.get(v, v) if k == "dir" else v
            (ports if an.startswith("port") else anchors)[an] = d
        chans = {}
        for node, ch in m.channels.items():
            ax, sign = B2T_AXIS[ch["axis"]]
            if ch["kind"] == "scale":
                sign = 1
            rng = sorted([conv_val(ch["range"][0], sign), conv_val(ch["range"][1], sign)])
            chans[node] = {"node": f"{mid}_{node}", "kind": ch["kind"], "axis": ax, "range": rng,
                           "poses": {k: conv_val(v, sign) for k, v in ch["poses"].items()}}
            if ch["note"]:
                chans[node]["note"] = ch["note"]
        models[mid] = {
            "label": spec["label"], "file": FILES[spec["family"]], "family": spec["family"],
            "sizeCells": {"w": spec["size"][0], "d": spec["size"][1], "h": spec["size"][2]},
            "root": mid, "lod1": f"{mid}_LOD1",
            "tris": {"lod0": r0["tris"], "lod1": r1["tris"]},
            "budget": {"lod0": spec["budget"][0], "lod1": spec["budget"][1]},
            "lod1Decimated": bool(r1.get("decimated")),
            "leaves": leaves, "pivots": pivots, "ports": ports, "anchors": anchors, "channels": chans,
        }
        if m.notes:
            models[mid]["notes"] = m.notes
    tex = ["paint_grain", "belt_rubber", "terrace_basalt", "sand_gravel", "factory_floor", "water_foam", "leaf_atlas",
           "decal_atlas", "fx_steam_dust", "panel_detail", "trim_atlas"]
    doc = {
        "version": 1,
        "revision": 3,
        "generator": "scripts/factory-models.py (Blender bpy/bmesh, không dùng model tạo sẵn)",
        "units": "1 ô = 1 đơn vị; toạ độ three.js (Y lên); pivot gốc = tâm ô trên mặt đặt; +X = đầu ra",
        "files": dict(FILES),
        "conventions": {
            "leafTransform": "lá lưới mang translation + scale giải lượng tử (glb-meshopt --lit) → khi trích geometry: "
                             "đổi POSITION (SHORT) / NORMAL (BYTE chuẩn hoá) sang Float32BufferAttribute TRƯỚC rồi mới "
                             "applyMatrix4(leaf.matrix) để về toạ độ pivot (applyMatrix4 trên mảng nguyên sẽ làm tròn về 0); "
                             "hoặc giữ nguyên lượng tử và dùng leaf.matrix làm ma trận con của instance",
            "color0": "RGB = màu Bến Bình Lưu (tuyến tính, đã gồm viền sáng mép vát + AO); A = mã vai trò (roles), "
                      "không phải độ trong — giữ material.transparent = false",
            "islandTint": "rgb_mới = rgb × islands[đảo][vai trò] / islands.binhLuu[vai trò] (vai trò fixed giữ nguyên)",
            "glow": "lá *_glow / *_acceptLamp_m / *_lamp_m dùng vật liệu glow_status → thay màu HDR theo trạng thái",
            "decal": "lá *_decal: UV vào tex/decal_atlas.webp (4×4, alpha), alphaTest 0,5, polygonOffset",
            "leaf": "lá leaf_atlas: alpha cắt, DoubleSide, uốn gió theo độ cao đỉnh",
            "lod1": "một lưới tĩnh tư thế nghỉ, một vật liệu (đèn = vai trò status)",
            "tdecal": "lá *_tdecal / vật liệu decal_trim (art lượt 2): UV vào tex/trim_atlas.webp (4×4 ô 256²; hàng 2–3 = số hiệu / "
                      "ký hiệu nguyên bản, alpha cắt) — renderer cờ TRIM; hàng 0–1 là vân lát liền chiếu theo pháp tuyến",
            "belt": "beltStraight / beltCurve (art lượt 2): lá *_belt = mặt cao su (màu trắng — shader băng tự vẽ), còn lại là khung; "
                    "renderer tính aBelt từ vị trí như factoryGeo; cua trái = lật trục z của beltCurve",
            "emit": "lá *_fx / vật liệu emit_fire (A1d): tự phát sáng theo màu đỉnh (lửa, kính nóng), không theo trạng thái; "
                    "ẩn / hiện bằng kênh scale của pivot",
            "normals": "pháp tuyến tuỳ chỉnh kiểu Weighted Normal + Face Strength: mặt lớn phẳng, mép vát nội suy giữa hai "
                       "mặt kề (vệt sáng toon ở cạnh); trụ / tiện / ống ≥ 6 cạnh liền — giữ nguyên NORMAL khi trích",
            "statusLamp": "lượt 2: đèn trạng thái là chụp tròn Ø ≥ 0,15–0,18 ô trong vỏ đèn (chân + vành thép), đặt ở điểm cao "
                          "/ góc trước để đọc được ở camera mặc định",
            "portZ": PORT_Z, "deckTop": DECK_Z, "tierHeight": TIER,
            "channels": "kind pos = cộng vào vị trí nghỉ của pivot (ô); rot = radian quanh trục local của pivot; "
                        "scale = hệ số trục. poses: số = giá trị tĩnh, [[t, v]…] = theo tiến độ chu kỳ t ∈ [0, 1], "
                        "chuỗi = mô tả hành vi (spin / hold / fill / lane)",
        },
        "roles": dict(ROLE),
        "islands": ISLANDS,
        "decalCells": DECAL,
        "trimCells": TRIM,
        "leafCells": LEAF_CELLS,
        "textures": {t: f"tex/{t}.webp" for t in tex},
        "models": models,
    }
    path = os.path.join(OUT_DIR, "models.json")
    # art lượt 2: giữ mục đạo cụ (factory-props.py gộp vào sau) của models.json cũ — không phải chạy lại factory-props.py
    if os.path.exists(path):
        with open(path, encoding="utf8") as f:
            old = json.load(f)
        if old.get("files", {}).get("props"):
            doc["files"]["props"] = old["files"]["props"]
            if old.get("propsGenerator"):
                doc["propsGenerator"] = old["propsGenerator"]
            kept = 0
            for k, v in old.get("models", {}).items():
                if v.get("family") == "props" and k not in models:
                    models[k] = v
                    kept += 1
            print(f"[fp1] giữ {kept} đạo cụ từ models.json cũ")
    with open(path, "w", encoding="utf8") as f:
        json.dump(doc, f, ensure_ascii=False, indent=1)
    print(f"[fp1] models.json: {len(models)} mẫu")
    return path


# ───────────────────────── tờ mẫu ─────────────────────────
def render_still(sc, path, res_xy):
    sc.render.resolution_x, sc.render.resolution_y = res_xy
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True, scene=sc.name)


def tile_compose(paths, cols, out, tile):
    """ghép ảnh ô (numpy có sẵn trong Blender, không cần PIL)"""
    import numpy as np
    rows = (len(paths) + cols - 1) // cols
    W, H = tile
    canvas = np.ones((rows * H, cols * W, 4), dtype=np.float32)
    for i, p in enumerate(paths):
        img = bpy.data.images.load(p)
        a = np.array(img.pixels[:], dtype=np.float32).reshape(img.size[1], img.size[0], 4)
        bpy.data.images.remove(img)
        r, c = i // cols, i % cols
        y0 = (rows - 1 - r) * H
        canvas[y0 : y0 + H, c * W : (c + 1) * W] = a[:H, :W]
    im = bpy.data.images.new("fp1_sheet", cols * W, rows * H)
    im.pixels[:] = canvas.ravel()
    im.filepath_raw = out
    im.file_format = "JPEG"
    im.save()
    bpy.data.images.remove(im)


POSE_SHOTS = [
    ("press", [("nghỉ", "idle", None), ("ép 50 %", None, 0.5), ("hồi 90 %", None, 0.9), ("bị chặn", "blocked", None)]),
    ("assembler", [("rảnh: kẹp mở", "idle", None), ("kẹp khép 20 %", None, 0.2), ("xe chạy 75 %", None, 0.75),
                   ("bị chặn", "blocked", None)]),
    ("inserter", [("đậu phía lấy", "idle", None), ("đang quay 25 %", None, 0.25), ("thả 50 %", None, 0.5),
                  ("giữ món (chặn)", "blocked", None)]),
    ("windStation", [("rotor 0°", None, 0.0), ("rotor 40°", None, 0.3), ("rotor 80°", None, 0.6),
                     ("rotor 120°", None, 0.9)]),
    ("cracker", [("nghỉ", "idle", None), ("hàm khép 14 %", None, 0.14), ("nhả mảnh 92 %", None, 0.92),
                 ("bị chặn", "blocked", None)]),
    ("sink", [("nghỉ", "idle", None), ("quét 25 %", None, 0.25), ("quét 75 %", None, 0.75), ("cờ nâng 50 %", None, 0.5)]),
    # A1d
    ("kiln", [("rảnh: cửa mở, than", "idle", None), ("nung 30 %", None, 0.3), ("nung 90 %", None, 0.9), ("bị chặn", "blocked", None)]),
    ("pump", [("nghỉ", "idle", None), ("nén 45 %", None, 0.45), ("hồi 80 %", None, 0.8), ("bị mạch tắt", "blocked", None)]),
    ("drill", [("nghỉ", "idle", None), ("khoan 30 %", None, 0.3), ("khoan 50 %", None, 0.5), ("khoan 80 %", None, 0.8)]),
    ("burner", [("nghỉ", "idle", None), ("đốt 25 %", None, 0.25), ("đốt 60 %", None, 0.6), ("bị chặn", "blocked", None)]),
]


def render_sheets(res, shot_dir, tmp_dir):
    sc = bpy.data.scenes[SCENE]
    render_env(sc)
    paint_toon(True)
    outlines(True)
    os.makedirs(shot_dir, exist_ok=True)
    os.makedirs(tmp_dir, exist_ok=True)
    out = []
    # 1–2: toàn bộ LOD0 / LOD1 ở góc 56°
    for lod, name in ((0, f"{SHEET}-lod0.jpg"), (1, f"{SHEET}-lod1.jpg")):
        rows, cols, sp = layout(res, lod, cols=8)
        w = cols * sp + 0.5
        h = rows * 2.5 * 0.83 + 1.7
        camera(sc, (0, 0.05, 0.5), pitch=56, yaw=0, ortho=w)
        p = os.path.join(shot_dir, name)
        render_still(sc, p, (1600, int(1600 * h / w)))
        out.append(p)
    # 3: key pose (ô 400², ghép 4 cột) — chỉ hiện mẫu đang chụp, xoay cho thấy bộ phận công tác
    layout(res, 0, labels=True)
    tiles = []
    for mid, poses in POSE_SHOTS:
        if mid not in res:
            continue
        root = res[mid][0]["root"]
        root.rotation_euler = (0, 0, POSE_YAW.get(mid, -0.6))
        for m2, (r0, r1) in res.items():
            show = m2 == mid or (mid == "inserter" and m2 == "filterInserter")
            for o in [r0["root"]] + list(r0["root"].children_recursive):
                o.hide_render = not show
            r1["root"].hide_render = True
        for o in sc.objects:
            if o.name.startswith("fp1r_lbl"):
                o.hide_render = o.name != f"fp1r_lbl_{mid}"
        lbl = bpy.data.objects.get(f"fp1r_lbl_{mid}")
        h = MODELS[mid]["size"][2]
        for i, (txt, state, t) in enumerate(poses):
            pose_all(res, "idle")
            apply_pose(res, mid, state or "idle", t)
            if lbl:
                lbl.data.body = f"{mid} · {txt}"
                lbl.data.size = 0.11
                lbl.location = root.location + Vector((0, -0.62, 0.005))
            camera(sc, root.location + Vector((0.05, -0.15, h * (0.48 if mid == "sink" else 0.40))), pitch=50, yaw=0,
                   ortho=max(1.9, h * (1.45 if mid == "sink" else 1.1)))
            p = os.path.join(tmp_dir, f"pose_{mid}_{i}.png")
            sc.render.image_settings.file_format = "PNG"
            render_still(sc, p, (400, 400))
            sc.render.image_settings.file_format = "JPEG"
            tiles.append(p)
    p = os.path.join(shot_dir, f"{SHEET}-poses.jpg")
    tile_compose(tiles, 4, p, (400, 400))
    out.append(p)
    for m2, (r0, r1) in res.items():
        for o in [r0["root"]] + list(r0["root"].children_recursive) + [r1["root"]]:
            o.hide_render = False
    for o in sc.objects:
        if o.name.startswith("fp1r_lbl"):
            o.hide_render = False
    # 4: đúng camera game: phối cảnh FOV 45°, chúc 56°, cách 30 m (xếp sát như trên lưới) + ô phóng ×3 không nội suy
    layout(res, 0, labels=False, yaw=0.0, sp=1.25, row_sp=1.6)
    camera(sc, (0, 0, 0.4), pitch=56, yaw=0, dist=30.0, fov=45.0)
    tmp = os.path.join(tmp_dir, "cam30.png")
    sc.render.image_settings.file_format = "PNG"
    render_still(sc, tmp, (1280, 720))
    sc.render.image_settings.file_format = "JPEG"
    p = os.path.join(shot_dir, f"{SHEET}-30m.jpg")
    zoom_compose(tmp, p, (1280, 720), (1280 // 3, 200), 3)
    out.append(p)
    pose_all(res, "idle")
    return out


POSE_YAW = {"press": -0.5, "assembler": -0.45, "inserter": -0.5, "windStation": -0.6, "cracker": -0.45, "sink": -0.6, "kiln": -0.4,
            "pump": -0.4, "drill": -0.5, "burner": -0.4}
SHEET = "p1-models4"


def zoom_compose(src, out, full, crop, k):
    """ảnh gốc ở trên, vùng giữa phóng ×k (lân cận gần nhất) ở dưới — kiểm số điểm ảnh thật của silhouette"""
    import numpy as np
    img = bpy.data.images.load(src)
    W, H = img.size
    a = np.array(img.pixels[:], dtype=np.float32).reshape(H, W, 4)
    bpy.data.images.remove(img)
    cw, ch = crop
    x0, y0 = (W - cw) // 2, (H - ch) // 2
    z = a[y0 : y0 + ch, x0 : x0 + cw]
    z = np.repeat(np.repeat(z, k, 0), k, 1)
    zh, zw = z.shape[:2]
    canvas = np.ones((H + zh + 8, W, 4), dtype=np.float32) * 0.15
    canvas[zh + 8 :, :W] = a
    canvas[:zh, (W - zw) // 2 : (W - zw) // 2 + zw] = z
    im = bpy.data.images.new("fp1_zoom", W, H + zh + 8)
    im.pixels[:] = canvas.ravel()
    im.filepath_raw = out
    im.file_format = "JPEG"
    im.save()
    bpy.data.images.remove(im)


def save_blend():
    os.makedirs(SRC_DIR, exist_ok=True)
    p = os.path.join(SRC_DIR, "factory_p1.blend")
    bpy.ops.wm.save_as_mainfile(filepath=p, copy=True, compress=True)
    print(f"[fp1] lưu {p}")
    return p


def main():
    ids = ONLY or list(MODELS.keys())
    sc, res = build_all(ids)
    globals()["FP1_RESULT"] = res
    if opt("--export"):
        files = export_glb(res)
        manifest(res)
        import subprocess
        node = os.environ.get("FP1_NODE", "node")
        # gỡ z-fighting rồi đồng bộ tris.lod0 / lod1 của models.json với GLB (fix xoá mặt khuất) — ZFIGHT.md
        for f in files.values():
            subprocess.run([node, os.path.join("scripts", "glb-zfight-fix.mjs"), f, f], cwd=ROOT, check=True)
        subprocess.run([node, os.path.join("scripts", "factory-tris-sync.mjs"), OUT_DIR], cwd=ROOT, check=True)
        if opt("--meshopt"):
            for f in files.values():
                subprocess.run([os.environ.get("FP1_NODE", "node"), os.path.join("scripts", "glb-meshopt.mjs"), f, "--lit"],
                               cwd=ROOT, check=True)
    if opt("--render"):
        render_sheets(res, SHOT_DIR, os.path.join(SRC_DIR, "tiles"))
    if opt("--save"):
        render_env(sc)
        paint_toon(True)
        layout(res, 0)
        save_blend()
    return sc, res


if __name__ == "__main__":
    main()
