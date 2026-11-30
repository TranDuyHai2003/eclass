"""
Phòng "Học cùng nhau" — thư viện hai tầng giá + góc thiền + vườn trong nhà, dựng hoàn toàn bằng Blender (chạy nền):

    node scripts/study-layout-json.mjs > blender-src/study/layout.json
    blender -b -P scripts/study-room.py -- blender-src/study/layout.json public/world/study [--samples 48] [--lm 1024]
        [--atlas 2048] [--tmp blender-src/study] [--exposure 0.95] [--ambient 0.75] [--save blender-src/study/study.blend]
        [--preview out.png] [--no-bake]
    node scripts/glb-zfight-fix.mjs public/world/study/study.glb public/world/study/study.glb   (gỡ z-fighting: ZFIGHT.md)
    node scripts/glb-meshopt.mjs public/world/study/study.glb        (nén hình học: meshopt + lượng tử)

Bố cục (bàn, ghế, giá, lò sưởi, góc thiền, tranh…) đọc từ JSON xuất CHÍNH từ lib/world/studyRoom.ts → mô hình luôn khớp
va chạm trong game. Toạ độ game (x, y lên, z nam) ↔ Blender (X = x, Y = −z, Z = y); glTF xuất về lại Y lên.

Cách làm "như tranh vẽ" nhưng rẻ khi chạy (docs/ai-reviews/study-room/PLAN.md §4):
  1. Vật liệu = bảng màu + biến thiên "vết cọ" thủ tục (noise lớn, vân gỗ bản rộng, ván sàn bằng Brick texture).
  2. Bake Cycles (CPU, ít mẫu): albedo (1 mẫu) ở `--atlas`² + ánh sáng diffuse trực tiếp + gián tiếp ở `--lm`² cho hai atlas
     (A: vỏ phòng, B: nội thất) → nhân offline bằng numpy, lọc Kuwahara (vết cọ, đồng thời khử nhiễu) → WebP nhúng trong GLB.
  3. Sách / đồ nhỏ (nhóm "vc"): bake ánh sáng vào màu đỉnh, nhân với màu đỉnh albedo → COLOR_0 (không tốn texture).
  4. Vật phát sáng (đèn lồng, bóng đèn, giếng trời…) xuất riêng tên `glow_*` (màu phẳng) — game đổi sang màu HDR.
Trong game mọi thứ tĩnh dùng MeshBasicMaterial (ánh sáng đã in sẵn) → vài lệnh vẽ cho cả phòng.
"""
import bpy
import bmesh
import json
import math
import os
import random
import sys
import time
from mathutils import Matrix, Vector

import numpy as np

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
LAYOUT_PATH = argv[0]
OUT_DIR = os.path.abspath(argv[1])


def opt(name, default, cast=str):
    if name in argv:
        return cast(argv[argv.index(name) + 1])
    return default


SAMPLES = opt("--samples", 48, int)
LM = opt("--lm", 1024, int)
ATLAS = opt("--atlas", 2048, int)
SAVE = opt("--save", "")
PREVIEW = opt("--preview", "")
NO_BAKE = "--no-bake" in argv
EXPOSURE = opt("--exposure", 0.95, float)
# ánh dội nền ấm cộng thêm (thay cho nhiều lần nảy GI) — tranh vẽ không có bóng đen kịt
AMBIENT = np.array([0.12, 0.092, 0.075], dtype=np.float32) * opt("--ambient", 0.75, float)
# atlas trung gian (đã nhúng vào GLB) — mặc định ghi vào blender-src/study, không vào thư mục phát hành
TMP_DIR = os.path.abspath(opt("--tmp", os.path.join(os.path.dirname(os.path.abspath(LAYOUT_PATH)))))

L = json.load(open(LAYOUT_PATH, encoding="utf8"))
W, D, H = L["SR"]["W"], L["SR"]["D"], L["SR"]["H"]
T0 = time.time()


def log(*a):
    print(f"[study {time.time() - T0:6.1f}s]", *a, flush=True)


# ───────────────────────── cảnh trống ─────────────────────────
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
try:
    scene.render.engine = "CYCLES"
except TypeError as e:
    log("engine", e)
scene.cycles.device = "CPU"
scene.cycles.samples = SAMPLES
scene.cycles.max_bounces = 4
scene.cycles.diffuse_bounces = 3
scene.cycles.glossy_bounces = 0
scene.cycles.transparent_max_bounces = 2
scene.cycles.use_denoising = False
scene.view_settings.view_transform = "Standard"


def srgb2lin(c):
    c = c / 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hexc(h, a=1.0):
    h = h.lstrip("#")
    return (srgb2lin(int(h[0:2], 16)), srgb2lin(int(h[2:4], 16)), srgb2lin(int(h[4:6], 16)), a)


def G(x, y, z):
    """toạ độ game → Blender"""
    return Vector((x, -z, y))


def deselect():
    for o in bpy.data.objects:
        try:
            o.select_set(False)
        except RuntimeError:
            pass


# ───────────────────────── vật liệu ─────────────────────────
MATS = {}


def _sock(node, ident):
    for s in node.inputs:
        if s.identifier == ident:
            return s
    raise KeyError(ident)


def _out(node, ident):
    for s in node.outputs:
        if s.identifier == ident:
            return s
    raise KeyError(ident)


def mat(name, kind="paint", c1="#888888", c2=None, scale=1.0, var=0.1, emit=None, emit_k=1.0):
    """
    kind: paint (mảng màu + noise vết cọ), wood (vân gỗ bản rộng), plank (ván sàn), stone (đá xếp), tatami (sợi cói),
          vc (màu đỉnh "alb"), glow (phát sáng — xuất riêng, không bake vào atlas)
    """
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m["c1"] = c1
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfDiffuse")
    nt.links.new(bsdf.outputs[0], out.inputs[0])
    base = None
    col1 = hexc(c1)
    col2 = hexc(c2) if c2 else tuple([min(1, x * (1 - var * 2.2)) for x in col1[:3]] + [1])
    tc = nt.nodes.new("ShaderNodeTexCoord")
    if kind == "glow":
        em = nt.nodes.new("ShaderNodeEmission")
        em.inputs["Color"].default_value = hexc(emit or c1)
        em.inputs["Strength"].default_value = emit_k
        nt.links.new(em.outputs[0], out.inputs[0])
        m["glow"] = 1
        MATS[name] = m
        return m
    if kind == "vc":
        at = nt.nodes.new("ShaderNodeAttribute")
        at.attribute_name = "alb"
        base = at.outputs["Color"]
    elif kind == "plank":
        br = nt.nodes.new("ShaderNodeTexBrick")
        br.offset = 0.5
        br.offset_frequency = 1
        br.squash = 1.0
        _sock(br, "Color1").default_value = col1
        _sock(br, "Color2").default_value = col2
        _sock(br, "Mortar").default_value = tuple([x * 0.55 for x in col2[:3]] + [1])
        _sock(br, "Scale").default_value = 1.0
        _sock(br, "Mortar Size").default_value = 0.012
        _sock(br, "Bias").default_value = 0.0
        _sock(br, "Brick Width").default_value = 1.6 * scale
        _sock(br, "Row Height").default_value = 0.2 * scale
        mp = nt.nodes.new("ShaderNodeMapping")
        nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
        nt.links.new(mp.outputs[0], _sock(br, "Vector"))
        base = br.outputs["Color"]
    elif kind == "stone":
        br = nt.nodes.new("ShaderNodeTexBrick")
        br.offset = 0.5
        _sock(br, "Color1").default_value = col1
        _sock(br, "Color2").default_value = col2
        _sock(br, "Mortar").default_value = tuple([x * 0.5 for x in col1[:3]] + [1])
        _sock(br, "Scale").default_value = 1.0
        _sock(br, "Mortar Size").default_value = 0.012
        _sock(br, "Brick Width").default_value = 0.42
        _sock(br, "Row Height").default_value = 0.2
        # mặt phẳng nhìn thấy của lò sưởi hướng đông → chiếu (Y, Z)
        sep = nt.nodes.new("ShaderNodeSeparateXYZ")
        cmb = nt.nodes.new("ShaderNodeCombineXYZ")
        nt.links.new(tc.outputs["Object"], sep.inputs[0])
        nt.links.new(sep.outputs["Y"], cmb.inputs["X"])
        nt.links.new(sep.outputs["Z"], cmb.inputs["Y"])
        nt.links.new(cmb.outputs[0], _sock(br, "Vector"))
        base = br.outputs["Color"]
    elif kind == "tatami":
        wv = nt.nodes.new("ShaderNodeTexWave")
        wv.wave_type = "BANDS"
        wv.bands_direction = "X"
        _sock(wv, "Scale").default_value = 60.0
        _sock(wv, "Distortion").default_value = 0.6
        rp = nt.nodes.new("ShaderNodeValToRGB")
        rp.color_ramp.elements[0].color = col2
        rp.color_ramp.elements[1].color = col1
        nt.links.new(tc.outputs["Object"], _sock(wv, "Vector"))
        nt.links.new(wv.outputs["Fac"], rp.inputs[0])
        base = rp.outputs[0]
    elif kind == "wood":
        wv = nt.nodes.new("ShaderNodeTexWave")
        wv.wave_type = "BANDS"
        wv.bands_direction = "Z"
        _sock(wv, "Scale").default_value = 3.0 / scale
        _sock(wv, "Distortion").default_value = 6.0
        _sock(wv, "Detail").default_value = 1.5
        _sock(wv, "Detail Scale").default_value = 1.2
        rp = nt.nodes.new("ShaderNodeValToRGB")
        rp.color_ramp.elements[0].position = 0.25
        rp.color_ramp.elements[0].color = col2
        rp.color_ramp.elements[1].position = 0.9
        rp.color_ramp.elements[1].color = col1
        nt.links.new(tc.outputs["Object"], _sock(wv, "Vector"))
        nt.links.new(wv.outputs["Fac"], rp.inputs[0])
        base = rp.outputs[0]
    else:  # paint
        nz = nt.nodes.new("ShaderNodeTexNoise")
        _sock(nz, "Scale").default_value = 0.9 / scale
        _sock(nz, "Detail").default_value = 2.5
        _sock(nz, "Roughness").default_value = 0.55
        rp = nt.nodes.new("ShaderNodeValToRGB")
        rp.color_ramp.elements[0].position = 0.35
        rp.color_ramp.elements[0].color = col2
        rp.color_ramp.elements[1].position = 0.68
        rp.color_ramp.elements[1].color = col1
        nt.links.new(tc.outputs["Object"], _sock(nz, "Vector"))
        nt.links.new(nz.outputs["Fac"], rp.inputs[0])
        base = rp.outputs[0]
    nt.links.new(base, bsdf.inputs["Color"])
    # ảnh đích bake (gán sau theo nhóm) — node Image Texture đang chọn
    img = nt.nodes.new("ShaderNodeTexImage")
    img.name = "BAKE_TARGET"
    nt.nodes.active = img
    MATS[name] = m
    return m


# Bảng màu (RESEARCH_CODEX §1 "hoàng hôn ấm" + gỗ thư viện)
M = {
    "plaster": mat("plaster", "paint", "#cdb99c", "#b5a083", scale=1.6),
    "plaster_hi": mat("plaster_hi", "paint", "#d5c4a8", "#bfaa8d", scale=1.6),
    "wain": mat("wain", "wood", "#7a4f36", "#5d3a27", scale=0.6),
    "wood": mat("wood", "wood", "#8b5d3d", "#6a432c", scale=0.5),
    "wood_lt": mat("wood_lt", "wood", "#a8774c", "#875a38", scale=0.5),
    "wood_dk": mat("wood_dk", "wood", "#55362a", "#3e2720", scale=0.5),
    "ceil": mat("ceil", "wood", "#5a3c2c", "#45291f", scale=0.8),
    "floor": mat("floor", "plank", "#8a6446", "#664631", scale=1.0),
    "rug": mat("rug", "paint", "#6c3538", "#5a2c31", scale=0.4),
    "rug_edge": mat("rug_edge", "paint", "#b48f5e", "#977548", scale=0.3),
    "rug_blue": mat("rug_blue", "paint", "#46576c", "#3a4a5e", scale=0.4),
    "stone": mat("stone", "stone", "#9a8b7c", "#857565"),
    "soot": mat("soot", "paint", "#241913", "#1a120e", scale=0.3),
    "brass": mat("brass", "paint", "#c99a52", "#a67a3c", scale=0.2),
    "fabric": mat("fabric", "paint", "#6f7c62", "#5b674f", scale=0.25),
    "fabric_red": mat("fabric_red", "paint", "#8a4a3e", "#733b31", scale=0.25),
    "cushion": mat("cushion", "paint", "#3f4a63", "#323b50", scale=0.25),
    "paper": mat("paper", "paint", "#efe3c8", "#ddd0b0", scale=0.3),
    "tatami": mat("tatami", "tatami", "#a89f78", "#8f8862"),
    "tatami_edge": mat("tatami_edge", "paint", "#2f4a3c", "#263d31", scale=0.3),
    "shoji": mat("shoji", "paint", "#e6dcc4", "#d3c7ab", scale=0.4),
    "pot": mat("pot", "paint", "#a5603f", "#8a4d32", scale=0.3),
    "soil": mat("soil", "paint", "#3b2a1e", "#2e2017", scale=0.3),
    "moss": mat("moss", "paint", "#5f7a45", "#4a6237", scale=0.25),
    "leaf": mat("leaf", "paint", "#5d7d4c", "#46643b", scale=0.35),
    "leaf_dk": mat("leaf_dk", "paint", "#3f5a3a", "#33492f", scale=0.35),
    "maple": mat("maple", "paint", "#d0643a", "#b04a2e", scale=0.35),
    "maple_hi": mat("maple_hi", "paint", "#e89448", "#cf7438", scale=0.35),
    "bark": mat("bark", "paint", "#5a4434", "#47362a", scale=0.2),
    "rock": mat("rock", "paint", "#8c8a82", "#73716a", scale=0.2),
    "water": mat("water", "paint", "#2f4c55", "#273f47", scale=0.2),
    "bookrow": None,  # đặt bên dưới (sọc gáy sách)
    "vc": mat("vc", "vc"),
}


def bookrow_mat():
    """Giá tầng trên (xa): một khối / tầng, gáy sách là sọc màu ngẫu nhiên theo chiều dài (Voronoi 1D) — bake vào atlas"""
    m = bpy.data.materials.new("bookrow")
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfDiffuse")
    nt.links.new(bsdf.outputs[0], out.inputs[0])
    tc = nt.nodes.new("ShaderNodeTexCoord")
    vo = nt.nodes.new("ShaderNodeTexVoronoi")
    vo.voronoi_dimensions = "1D"
    _sock(vo, "Scale").default_value = 22.0
    _sock(vo, "Randomness").default_value = 0.6
    # chạy dọc tường: dùng X + Y của Object để giá hướng nào cũng có sọc
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    add = nt.nodes.new("ShaderNodeMath")
    add.operation = "ADD"
    nt.links.new(tc.outputs["Object"], sep.inputs[0])
    nt.links.new(sep.outputs["X"], add.inputs[0])
    nt.links.new(sep.outputs["Y"], add.inputs[1])
    nt.links.new(add.outputs[0], _sock(vo, "W"))
    rp = nt.nodes.new("ShaderNodeValToRGB")
    pal = ["#694936", "#46576c", "#83917d", "#7a3438", "#c49a5a", "#3f4a3c", "#8b5a3c", "#5b4a6e", "#d8c4a0", "#2f3b4a"]
    el = rp.color_ramp.elements
    rp.color_ramp.interpolation = "CONSTANT"
    el[0].color = hexc(pal[0])
    el[1].position = 0.999
    el[1].color = hexc(pal[-1])
    for i, c in enumerate(pal[1:-1]):
        e = el.new((i + 1) / len(pal))
        e.color = hexc(c)
    nt.links.new(_out(vo, "Color"), rp.inputs[0]) if False else nt.links.new(vo.outputs["Distance"], rp.inputs[0])
    # Distance 1D thay đổi mượt → dùng Color (ngẫu nhiên theo ô) qua kênh R
    sepc = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(vo.outputs["Color"], sepc.inputs[0])
    nt.links.new(sepc.outputs[0], rp.inputs[0])
    # tối dần về phía trên / dưới của mỗi tầng (khe giữa sách)
    nt.links.new(rp.outputs[0], bsdf.inputs["Color"])
    img = nt.nodes.new("ShaderNodeTexImage")
    img.name = "BAKE_TARGET"
    nt.nodes.active = img
    MATS["bookrow"] = m
    return m


M["bookrow"] = bookrow_mat()

GLOW = {
    "glow_lantern": mat("glow_lantern", "glow", "#ffcf8f", emit_k=6.0),
    "glow_bulb": mat("glow_bulb", "glow", "#ffd9a0", emit_k=10.0),
    "glow_andon": mat("glow_andon", "glow", "#ffe2b0", emit_k=4.0),
    "glow_sky": mat("glow_sky", "glow", "#bcd2e6", emit_k=2.5),
    "glow_ember": mat("glow_ember", "glow", "#ff8a3d", emit_k=6.0),
    "glow_transom": mat("glow_transom", "glow", "#ffd7a0", emit_k=3.0),
}

# ───────────────────────── bộ dựng hình ─────────────────────────
# nhóm: A = vỏ phòng (atlas A), B = nội thất (atlas B), vc = sách / đồ nhỏ (màu đỉnh), glow = phát sáng
GROUPS = {"A": [], "B": [], "vc": [], "glow": []}


def new_obj(name, bm, mats, group, bevel=0.0):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    if bevel > 0:
        md = ob.modifiers.new("bev", "BEVEL")
        md.width = bevel
        md.segments = 1
        md.limit_method = "ANGLE"
        md.harden_normals = False
    if group == "glow":
        # đèn điểm đặt TRONG đèn lồng → vỏ phát sáng không được chặn tia bóng
        ob.visible_shadow = False
    GROUPS[group].append(ob)
    return ob


class Acc:
    """Gộp nhiều khối (hộp, trụ…) thành một bmesh / nhóm, mỗi khối một vật liệu"""

    def __init__(self, name, group, bevel=0.0):
        self.name, self.group, self.bevel = name, group, bevel
        self.bm = bmesh.new()
        self.mats = []
        self.cols = None

    def mi(self, m):
        if m not in self.mats:
            self.mats.append(m)
        return self.mats.index(m)

    def _finish(self, geom_faces, m, color=None):
        if self.group == "vc" and m is not MATS.get("vc"):
            # nhóm màu đỉnh: màu nền lấy từ vật liệu (biến thiên vết cọ nhỏ theo khối)
            if color is None:
                c = hexc(m.get("c1", "#888888"))
                k = 0.92 + random.random() * 0.14
                color = (c[0] * k, c[1] * k, c[2] * k, 1)
            m = MATS["vc"]
        i = self.mi(m)
        for f in geom_faces:
            f.material_index = i
        if color is not None:
            if self.cols is None:
                self.cols = self.bm.loops.layers.float_color.new("alb")
            for f in geom_faces:
                for lp in f.loops:
                    lp[self.cols] = color

    def box(self, m, cx, cy, cz, sx, sy, sz, ry=0.0, rx=0.0, rz=0.0, color=None, drop=(), drop_back=None):
        """hộp tâm (cx, cy, cz) game, kích thước (sx, sy, sz) game; ry/rx/rz = góc quay như rotation của three.js (thứ tự Y·X·Z). drop: bỏ mặt ('bottom','back',…)"""
        r = bmesh.ops.create_cube(self.bm, size=1.0)
        vs = r["verts"]
        mtx = Matrix.Translation(G(cx, cy, cz)) @ Matrix.Rotation(ry, 4, "Z") @ Matrix.Rotation(rx, 4, "X") @ Matrix.Rotation(-rz, 4, "Y") @ Matrix.Diagonal((sx, sz, sy, 1))
        bmesh.ops.transform(self.bm, matrix=mtx, verts=vs)
        faces = list({f for v in vs for f in v.link_faces})
        if drop:
            kill = []
            for f in faces:
                f.normal_update()
                n = f.normal
                if "bottom" in drop and n.z < -0.9:
                    kill.append(f)
                elif "back" in drop and drop_back is not None and n.dot(drop_back) > 0.9:
                    kill.append(f)
            if kill:
                bmesh.ops.delete(self.bm, geom=kill, context="FACES_ONLY")
                faces = [f for f in faces if f.is_valid]
        self._finish(faces, m, color)
        return faces

    def cyl(self, m, cx, cy, cz, r1, r2, h, seg=12, color=None, rx=0.0, rz=0.0, ry=0.0, cap=True):
        """trụ / nón cụt đứng, đáy ở cy − h/2"""
        res = bmesh.ops.create_cone(self.bm, cap_ends=cap, cap_tris=False, segments=seg, radius1=r2, radius2=r1, depth=h)
        vs = res["verts"]
        mtx = Matrix.Translation(G(cx, cy, cz)) @ Matrix.Rotation(ry, 4, "Z") @ Matrix.Rotation(rx, 4, "X") @ Matrix.Rotation(-rz, 4, "Y")
        bmesh.ops.transform(self.bm, matrix=mtx, verts=vs)
        faces = list({f for v in vs for f in v.link_faces})
        for f in faces:
            f.smooth = len(f.verts) == 4
        self._finish(faces, m, color)
        return faces

    def blob(self, m, cx, cy, cz, r, sy=1.0, seed=0, sub=2, color=None, rough=0.22):
        """tán lá / đá: icosphere méo nhiễu (khối lá kiểu tranh Ghibli)"""
        res = bmesh.ops.create_icosphere(self.bm, subdivisions=sub, radius=r)
        vs = res["verts"]
        rnd = random.Random(seed)
        ph = [rnd.uniform(0, 6.28) for _ in range(6)]
        for v in vs:
            p = v.co.normalized()
            k = 1 + rough * (math.sin(p.x * 3.1 + ph[0]) * math.sin(p.y * 2.7 + ph[1]) + 0.6 * math.sin(p.z * 4.3 + ph[2]) * math.cos(p.x * 5.1 + ph[3]))
            v.co = Vector((v.co.x * k, v.co.y * k, v.co.z * k * sy))
        bmesh.ops.translate(self.bm, vec=G(cx, cy, cz), verts=vs)
        faces = list({f for v in vs for f in v.link_faces})
        for f in faces:
            f.smooth = True
        self._finish(faces, m, color)
        return faces

    def quad(self, m, pts, color=None):
        vs = [self.bm.verts.new(G(*p)) for p in pts]
        f = self.bm.faces.new(vs)
        self._finish([f], m, color)
        return f

    def arch_band(self, m, cx, cy_spring, cz, r_in, r_out, depth, seg=24, a0=0.0, a1=math.pi, axis="z"):
        """dải vòm (nửa vành khuyên dày `depth`) trong mặt phẳng tường bắc/nam (axis z) hoặc đông/tây (axis x)"""
        faces = []
        prev = None
        for i in range(seg + 1):
            a = a0 + (a1 - a0) * i / seg
            ca, sa = math.cos(a), math.sin(a)
            ring = []
            for rr in (r_in, r_out):
                for dd in (-depth / 2, depth / 2):
                    if axis == "z":
                        p = (cx + ca * rr, cy_spring + sa * rr, cz + dd)
                    else:
                        p = (cx + dd, cy_spring + sa * rr, cz + ca * rr)
                    ring.append(self.bm.verts.new(G(*p)))
            if prev:
                # 0: in-front, 1: in-back, 2: out-front, 3: out-back
                for a_, b_ in ((0, 2), (2, 3), (3, 1), (1, 0)):
                    try:
                        faces.append(self.bm.faces.new((prev[a_], ring[a_], ring[b_], prev[b_])))
                    except ValueError:
                        pass
            prev = ring
        bmesh.ops.recalc_face_normals(self.bm, faces=faces)
        self._finish(faces, m)
        return faces

    def done(self):
        if not self.bm.verts:
            self.bm.free()
            return None
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        return new_obj(self.name, self.bm, self.mats, self.group, self.bevel)


# ───────────────────────── VỎ PHÒNG (atlas A) ─────────────────────────
log("shell")
TW = 0.4  # bề dày tường
shell = Acc("shell", "A")
# chi tiết mảnh / lặp nhiều (vách ngăn giá, con tiện lan can, ghế, chân bàn, song cửa, nan shoji, khung tranh…) → màu đỉnh:
# đỡ hàng nghìn đảo UV nhỏ trong atlas (lề đảo ăn hết chỗ)
thin = Acc("thin", "vc")
WAIN = 1.05
# sàn
shell.box(M["floor"], 0, -0.05, 0, W * 2, 0.1, D * 2)
# tường: đông / tây / nam (cửa) / bắc (cửa sổ vòm) — khoét lỗ bằng boolean sau
# mỗi tường / trần là MỘT khối kín riêng → boolean EXACT khoét lỗ sạch
wall_objs = {}
for key, args in (
    ("w", (M["plaster"], -W - TW / 2, H / 2, 0, TW, H, D * 2 + TW * 2)),
    ("e", (M["plaster"], W + TW / 2, H / 2, 0, TW, H, D * 2 + TW * 2)),
    ("s", (M["plaster"], 0, H / 2, D + TW / 2, W * 2, H, TW)),
    ("n", (M["plaster_hi"], 0, H / 2, -D - TW / 2, W * 2, H, TW)),
    ("c", (M["ceil"], 0, H + 0.1, 0, W * 2 + TW * 2, 0.2, D * 2 + TW * 2)),
):
    a = Acc("wall_" + key, "A")
    a.box(*args)
    wall_objs[key] = a.done()
def cutter(name, verts_fn):
    bm = bmesh.new()
    verts_fn(bm)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    ob.display_type = "WIRE"
    ob.hide_render = True
    return ob


def bool_cut(target, cut):
    md = target.modifiers.new("cut_" + cut.name, "BOOLEAN")
    md.operation = "DIFFERENCE"
    md.object = cut
    md.solver = "EXACT"


win = L["WINDOWS"][0]


def arch_cutter(bm, cx, y0, y1, hw, z, depth=2.0, seg=28):
    # lăng trụ: chữ nhật y0..y1 + nửa tròn bán kính hw
    pts = [(cx - hw, y0), (cx + hw, y0)]
    for i in range(seg + 1):
        a = math.pi * i / seg
        pts.append((cx + hw * math.cos(a), y1 + hw * math.sin(a)))
    front = [bm.verts.new(G(px, py, z - depth / 2)) for px, py in pts]
    back = [bm.verts.new(G(px, py, z + depth / 2)) for px, py in pts]
    bm.faces.new(front)
    bm.faces.new(list(reversed(back)))
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((front[i], front[j], back[j], back[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)


bool_cut(wall_objs["n"], cutter("cut_win", lambda bm: arch_cutter(bm, win["x"], win["y0"], win["y1"], win["hw"], -D - TW / 2)))
mw = L["MOON_WINDOW"]


def moon_cutter(bm):
    r = bmesh.ops.create_cone(bm, cap_ends=True, segments=40, radius1=mw["r"], radius2=mw["r"], depth=2.0)
    bmesh.ops.transform(bm, matrix=Matrix.Translation(G(W + TW / 2, mw["y"], mw["z"])) @ Matrix.Rotation(math.pi / 2, 4, "Y"), verts=r["verts"])


bool_cut(wall_objs["e"], cutter("cut_moon", moon_cutter))
door = L["DOOR"]
DOOR_H = 2.9


def door_cutter(bm):
    arch_cutter(bm, door["x"], -0.5, DOOR_H - door["hw"], door["hw"], D + TW / 2)


bool_cut(wall_objs["s"], cutter("cut_door", door_cutter))
sk = L["SKYLIGHT"]


def sky_cutter(bm):
    r = bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.transform(bm, matrix=Matrix.Translation(G(sk["x"], H + 0.1, sk["z"])) @ Matrix.Diagonal((sk["hw"] * 2, sk["hw"] * 2, 1.0, 1)), verts=r["verts"])


bool_cut(wall_objs["c"], cutter("cut_sky", sky_cutter))

# ốp gỗ chân tường + nẹp + phào
for (sx, sz, x, z) in ((0.06, D * 2, -W + 0.03, 0), (0.06, D * 2, W - 0.03, 0), (W * 2, 0.06, 0, D - 0.03), (W * 2, 0.06, 0, -D + 0.03)):
    shell.box(M["wain"], x, WAIN / 2, z, sx, WAIN, sz)
    shell.box(M["wood_dk"], x, WAIN + 0.03, z, sx + 0.04, 0.07, sz + (0.04 if sz < 1 else 0))
    shell.box(M["wood_dk"], x, H - 0.12, z, sx + 0.1, 0.24, sz + (0.1 if sz < 1 else 0))
# cột ốp hai bên cửa sổ vòm (nơi treo thư pháp)
for s in (-1, 1):
    shell.box(M["wood"], s * (win["hw"] + 0.42), (win["y1"] + win["hw"]) / 2, -D + 0.08, 0.84, win["y1"] + win["hw"], 0.16)
# dầm trần ngang + dọc (ô trần kiểu thư viện cổ)
for z in np.arange(-D + 1.5, D, 3.0):
    shell.box(M["wood_dk"], 0, H - 0.25, float(z), W * 2, 0.5, 0.32)
for x in (-7.3, -3.65, 0, 3.65, 7.3):
    shell.box(M["wood_dk"], x, H - 0.17, 0, 0.26, 0.34, D * 2)
# khung giếng trời
for s in (-1, 1):
    shell.box(M["wood_dk"], sk["x"] + s * sk["hw"], H - 0.2, sk["z"], 0.16, 0.4, sk["hw"] * 2 + 0.16)
    shell.box(M["wood_dk"], sk["x"], H - 0.2, sk["z"] + s * sk["hw"], sk["hw"] * 2 + 0.16, 0.4, 0.16)
# thảm lối giữa (từ cửa tới cửa sổ) + thảm góc đọc
shell.box(M["rug_edge"], 0, 0.006, -0.6, 2.5, 0.012, 15.0, drop=("bottom",))
shell.box(M["rug"], 0, 0.013, -0.6, 2.2, 0.012, 14.7, drop=("bottom",))
shell.cyl(M["rug_blue"], -8.6, 0.008, L["FIREPLACE"]["z"], 1.9, 1.9, 0.016, seg=40)
shell.cyl(M["rug_edge"], -8.6, 0.004, L["FIREPLACE"]["z"], 2.05, 2.05, 0.008, seg=40)

# ── cửa sổ vòm: khung, song, bậu + ghế bậu cửa
fr = Acc("winframe", "B", bevel=0.012)
zc = -D - 0.05
fr.arch_band(M["wood_dk"], win["x"], win["y1"], zc, win["hw"], win["hw"] + 0.18, 0.5)
for s in (-1, 1):
    fr.box(M["wood_dk"], win["x"] + s * (win["hw"] + 0.09), (win["y0"] + win["y1"]) / 2, zc, 0.18, win["y1"] - win["y0"], 0.5)
fr.box(M["wood_dk"], win["x"], win["y0"] - 0.05, zc + 0.1, win["hw"] * 2 + 0.5, 0.1, 0.7)
# song cửa: 3 đứng + 4 ngang + nan quạt trong vòm
for k in (-0.5, 0, 0.5):
    thin.box(M["wood_dk"], win["x"] + k * win["hw"], (win["y0"] + win["y1"]) / 2, -D - 0.2, 0.06, win["y1"] - win["y0"], 0.07)
for k in range(1, 5):
    thin.box(M["wood_dk"], win["x"], win["y0"] + (win["y1"] - win["y0"]) * k / 5, -D - 0.2, win["hw"] * 2, 0.05, 0.07)
fr.arch_band(M["wood_dk"], win["x"], win["y1"], -D - 0.2, win["hw"] * 0.42, win["hw"] * 0.42 + 0.06, 0.07, seg=14)
for k in range(1, 6):
    a = math.pi * k / 6
    r0 = win["hw"] * 0.45
    L_ = win["hw"] - r0
    cxk = win["x"] + math.cos(a) * (r0 + L_ / 2)
    cyk = win["y1"] + math.sin(a) * (r0 + L_ / 2)
    # nan quạt hướng tâm (quay trong mặt phẳng tường)
    thin.box(M["wood_dk"], cxk, cyk, -D - 0.2, L_, 0.05, 0.07, rz=a)
ws = L["WINDOW_SEAT"]
fr.box(M["wood"], 0, 0.22, (ws["z0"] + ws["z1"]) / 2, ws["x1"] - ws["x0"], 0.44, ws["z1"] - ws["z0"])
fr.box(M["fabric_red"], 0, 0.49, (ws["z0"] + ws["z1"]) / 2 + 0.02, ws["x1"] - ws["x0"] - 0.1, 0.1, ws["z1"] - ws["z0"] - 0.06)
for k, x in enumerate((-1.7, -0.4, 1.3)):
    fr.box(M["fabric"] if k % 2 else M["cushion"], x, 0.72, -D + 0.18, 0.5, 0.4, 0.14, ry=0.1 * (k - 1), rx=-0.25)

# ── cửa sổ tròn (đông) — vành + song mắt cáo
moonA = Acc("moonframe", "B", bevel=0.01)
cxw = W - 0.05
moonA.arch_band(M["wood_dk"], cxw, mw["y"], mw["z"], mw["r"], mw["r"] + 0.14, 0.5, seg=32, a0=0, a1=math.pi * 2, axis="x")
for k in (-0.5, 0, 0.5):
    hh = 2 * math.sqrt(max(0.0, mw["r"] ** 2 - (k * mw["r"]) ** 2))
    thin.box(M["wood_dk"], cxw + 0.12, mw["y"], mw["z"] + k * mw["r"], 0.05, hh, 0.05)
    thin.box(M["wood_dk"], cxw + 0.12, mw["y"] + k * mw["r"], mw["z"], 0.05, 0.05, hh)
moonA.box(M["wood"], cxw - 0.12, mw["y"] - mw["r"] - 0.08, mw["z"], 0.4, 0.08, 1.4)

# ── cửa ra (nam): khung vòm, hai cánh, ô kính vòm phía trên (sáng ấm)
dr = Acc("door", "B", bevel=0.01)
dz = D - 0.06
dr.arch_band(M["wood_dk"], door["x"], DOOR_H - door["hw"], dz, door["hw"], door["hw"] + 0.16, 0.5)
for s in (-1, 1):
    dr.box(M["wood_dk"], s * (door["hw"] + 0.08), (DOOR_H - door["hw"]) / 2, dz, 0.16, DOOR_H - door["hw"], 0.5)
    dr.box(M["wood"], s * door["hw"] / 2, (DOOR_H - door["hw"]) / 2 + 0.0, D + 0.05, door["hw"] - 0.02, DOOR_H - door["hw"], 0.08)
    for y in (0.55, 1.4):
        dr.box(M["wood_lt"], s * door["hw"] / 2, y, D - 0.0, door["hw"] - 0.3, 0.6, 0.04)
    dr.cyl(M["brass"], s * 0.14, 1.05, D - 0.03, 0.035, 0.035, 0.06, seg=10, rx=math.pi / 2)

# ───────────────────────── GIÁ SÁCH ─────────────────────────
log("shelves")
SD = L["SHELF_DEPTH"]
GAL = L["GALLERY"]
LOW_TOP = GAL["y"] - 0.2
UP_TOP = H - 0.6
sh = Acc("shelves", "B", bevel=0.008)
books_vc = Acc("books", "vc")
rows = Acc("bookrows", "B")
rnd = random.Random(2026)
BOOK_PAL = ["#7a4a35", "#46576c", "#83917d", "#8a3a3c", "#c49a5a", "#4a5a46", "#9a6440", "#5f4e78", "#e0cfa8", "#33465a", "#a8744e", "#6c7f8f"]


def run_frame(wall, a0, a1):
    """trả về hàm đổi toạ độ (t dọc tường, d vào trong phòng) → (x, z), và hướng quay ry"""
    if wall == "w":
        return (lambda t, d: (-W + d, t)), math.pi / 2
    if wall == "e":
        return (lambda t, d: (W - d, t)), -math.pi / 2
    if wall == "n":
        return (lambda t, d: (t, -D + d)), 0.0
    return (lambda t, d: (t, D - d)), math.pi


def shelf_unit(wall, a0, a1, y0, y1, levels, real_books, depth=SD):
    P, ry = run_frame(wall, a0, a1)
    alongx = wall in ("n", "s")
    ln = a1 - a0
    mid = (a0 + a1) / 2

    # mặt sau sách (áp vào lưng giá) — hướng ra tường, trong hệ Blender
    bx_, bz_ = P(0, -1)
    bx0, bz0 = P(0, 0)
    back = G(bx_ - bx0, 0, bz_ - bz0).normalized()

    def B(m, t, d, y, sl, sd, sy, acc=sh, color=None, rx=0.0, books=False):
        x, z = P(t, d)
        kw = dict(drop=("bottom", "back"), drop_back=back) if books else {}
        if alongx:
            acc.box(m, x, y, z, sl, sy, sd, color=color, rx=rx, **kw)
        else:
            acc.box(m, x, y, z, sd, sy, sl, color=color, rz=rx, **kw)

    bays = max(1, round(ln / 1.0))
    for i in range(bays + 1):
        B(M["wood_dk"], a0 + ln * i / bays, depth / 2, (y0 + y1) / 2, 0.06, depth, y1 - y0, acc=thin)
    lv = (y1 - y0 - 0.12) / levels
    for i in range(levels + 1):
        B(M["wood"], mid, depth / 2, y0 + 0.06 + i * lv, ln, depth, 0.04)
    B(M["wood_dk"], mid, depth / 2 + 0.03, y1 + 0.05, ln + 0.08, depth + 0.06, 0.12)
    B(M["wood_dk"], mid, 0.02, (y0 + y1) / 2, ln, 0.03, y1 - y0)
    # sách
    for i in range(levels):
        yb = y0 + 0.08 + i * lv
        if not real_books:
            B(M["bookrow"], mid, depth * 0.55, yb + lv * 0.36, ln - 0.06, depth * 0.62, lv * 0.72, acc=rows)
            continue
        t = a0 + 0.06
        while t < a1 - 0.08:
            if rnd.random() < 0.07:
                t += 0.1 + rnd.random() * 0.3
                continue
            th = 0.028 + rnd.random() * 0.035
            hh = lv * (0.6 + rnd.random() * 0.3)
            dd = depth * (0.62 + rnd.random() * 0.22)
            c = hexc(BOOK_PAL[rnd.randrange(len(BOOK_PAL))])
            k = 0.82 + rnd.random() * 0.3
            col = (c[0] * k, c[1] * k, c[2] * k, 1)
            lean = (rnd.random() - 0.5) * 0.5 if rnd.random() < 0.05 else 0.0
            B(M["vc"], t + th / 2, depth - dd / 2 - 0.03, yb + hh / 2, th, dd, hh, acc=books_vc, color=col, rx=lean, books=not lean)
            t += th + 0.004
            # thỉnh thoảng một chồng sách nằm
            if rnd.random() < 0.015 and t < a1 - 0.4:
                for q in range(3 + rnd.randrange(3)):
                    c = hexc(BOOK_PAL[rnd.randrange(len(BOOK_PAL))])
                    B(M["vc"], t + 0.14, depth - 0.2, yb + 0.02 + q * 0.04, 0.26, 0.2, 0.038, acc=books_vc, color=c)
                t += 0.32


for r in L["SHELF_RUNS"]:
    wall, a0, a1 = r["wall"], r["a0"], r["a1"]
    two_tier = wall in ("w", "s") or (wall == "n" and a1 < 0)
    shelf_unit(wall, a0, a1, 0.0, LOW_TOP if two_tier else 2.6, 6 if two_tier else 5, True)
    if two_tier:
        shelf_unit(wall, a0, a1, GAL["y"] + 0.12, UP_TOP, 5, False)
# giá đứng hai mặt
for st in L["STACKS"]:
    cz = (st["z0"] + st["z1"]) / 2
    hz = (st["z1"] - st["z0"]) / 2
    for side in (-1, 1):
        # mỗi mặt là một "giá tường" ảo hướng nam / bắc
        wall = "s" if side < 0 else "n"
        # dựng bằng hệ trục cục bộ: đặt tạm D' để P(t, d) rơi đúng mặt
        P = (lambda t, d, s=side: (t, cz + s * (hz - d)))
        ln = st["x1"] - st["x0"]
        levels, y0, y1 = 5, 0.0, 2.3
        lv = (y1 - y0 - 0.12) / levels
        for i in range(levels + 1):
            x, z = P((st["x0"] + st["x1"]) / 2, hz / 2)
            sh.box(M["wood"], x, y0 + 0.06 + i * lv, z, ln, 0.04, hz)
        for i in range(levels):
            yb = y0 + 0.08 + i * lv
            t = st["x0"] + 0.06
            while t < st["x1"] - 0.08:
                if rnd.random() < 0.08:
                    t += 0.12 + rnd.random() * 0.3
                    continue
                th = 0.028 + rnd.random() * 0.035
                hh = lv * (0.6 + rnd.random() * 0.3)
                dd = hz * (0.7 + rnd.random() * 0.2)
                c = hexc(BOOK_PAL[rnd.randrange(len(BOOK_PAL))])
                k = 0.82 + rnd.random() * 0.3
                x, z = P(t + th / 2, hz - dd / 2 - 0.01)
                books_vc.box(M["vc"], x, yb + hh / 2, z, th, hh, dd, color=(c[0] * k, c[1] * k, c[2] * k, 1))
                t += th + 0.004
    sh.box(M["wood_dk"], (st["x0"] + st["x1"]) / 2, 0.0 + 2.3 + 0.05, cz, st["x1"] - st["x0"] + 0.08, 0.12, st["z1"] - st["z0"] + 0.06)
    sh.box(M["wood_dk"], (st["x0"] + st["x1"]) / 2, 1.15, cz, st["x1"] - st["x0"], 2.3, 0.03)
    for x in (st["x0"], (st["x0"] + st["x1"]) / 2, st["x1"]):
        thin.box(M["wood_dk"], x, 1.15, cz, 0.06, 2.3, st["z1"] - st["z0"])

# ── ban công tầng trên: sàn, lan can, con-xon đỡ (tường tây + nam + nửa tây tường bắc)
gal = Acc("gallery", "B", bevel=0.008)
gy, gd = GAL["y"], GAL["d"]
runs = [("w", -D + 0.0, D - 0.0), ("s", -W + gd, -1.6), ("s", 1.6, 5.6), ("n", -W + gd, -2.9)]
for wall, a0, a1 in runs:
    P, _ = run_frame(wall, a0, a1)
    alongx = wall in ("n", "s")
    ln = a1 - a0
    mid = (a0 + a1) / 2

    def GB(m, t, d, y, sl, sd, sy, acc=gal):
        x, z = P(t, d)
        if alongx:
            acc.box(m, x, y, z, sl, sy, sd)
        else:
            acc.box(m, x, y, z, sd, sy, sl)

    GB(M["wood"], mid, gd / 2, gy, ln, gd, 0.14)
    GB(M["wood_dk"], mid, gd - 0.04, gy + 0.95, ln, 0.08, 0.07)
    GB(M["wood_dk"], mid, gd - 0.04, gy + 0.12, ln, 0.06, 0.06)
    n = int(ln / 0.16)
    for i in range(n + 1):
        GB(M["wood_dk"], a0 + ln * i / max(1, n), gd - 0.04, gy + 0.52, 0.035, 0.035, 0.8, acc=thin)
    nb = int(ln / 1.6)
    for i in range(nb + 1):
        t = a0 + ln * i / max(1, nb)
        GB(M["wood_dk"], t, gd / 2, gy - 0.3, 0.1, gd - 0.1, 0.42, acc=thin)
        GB(M["wood_dk"], t, gd - 0.04, gy + 0.5, 0.09, 0.09, 1.05, acc=thin)
# thang lăn tựa giá tây
for z in (-4.7, 5.6):
    for s in (-1, 1):
        thin.box(M["wood_lt"], -W + 0.95, 1.75, z + s * 0.25, 0.06, 3.7, 0.06, rz=-0.2)
    for k in range(10):
        y = 0.3 + k * 0.33
        thin.box(M["wood_lt"], -W + 1.3 - y * 0.2, y, z, 0.05, 0.04, 0.5)

# ───────────────────────── NỘI THẤT ─────────────────────────
log("furniture")
fu = Acc("furniture", "B", bevel=0.012)
small = Acc("props", "vc")
TB = L["TABLE"]
CH = L["CHAIR"]
for t in L["TABLES"]:
    fu.box(M["wood_lt"], t["x"], TB["h"] - 0.035, t["z"], TB["hx"] * 2, 0.07, TB["hz"] * 2)
    fu.box(M["wood_dk"], t["x"], TB["h"] - 0.12, t["z"], TB["hx"] * 2 - 0.12, 0.1, TB["hz"] * 2 - 0.12)
    for sx in (-1, 1):
        for sz in (-1, 1):
            thin.box(M["wood_dk"], t["x"] + sx * (TB["hx"] - 0.1), (TB["h"] - 0.07) / 2, t["z"] + sz * (TB["hz"] - 0.1), 0.08, TB["h"] - 0.07, 0.08)
    # giá nhỏ phía trước + vách thấp giữa hai chỗ
    fu.box(M["wood"], t["x"], TB["h"] + 0.09, t["z"] - TB["hz"] + 0.09, TB["hx"] * 2 - 0.1, 0.18, 0.14)
    fu.box(M["wood_dk"], t["x"], TB["h"] + 0.15, t["z"] - 0.05, 0.03, 0.3, TB["hz"] * 2 - 0.2)
    # đèn bàn: đế đồng + cần + chao xanh (bóng đèn phát sáng xuất riêng)
    lx, lz = t["x"], t["z"] - TB["hz"] + 0.3
    small.cyl(M["vc"], lx, TB["h"] + 0.015, lz, 0.1, 0.11, 0.03, seg=14, color=hexc("#c99a52"))
    small.cyl(M["vc"], lx, TB["h"] + 0.2, lz, 0.012, 0.012, 0.36, seg=6, color=hexc("#c99a52"))
    small.cyl(M["vc"], lx, TB["h"] + 0.42, lz + 0.03, 0.05, 0.05, 0.34, seg=12, color=hexc("#24503c"), rz=math.pi / 2)
    # sách mở + vở + cốc trà mỗi chỗ
    for s in (-1, 1):
        bx, bz = t["x"] + s * CH["dx"], t["z"] + 0.1
        a = (rnd.random() - 0.5) * 0.3
        small.box(M["vc"], bx - 0.115, TB["h"] + 0.012, bz, 0.22, 0.02, 0.3, ry=a, rz=0.05, color=hexc("#f2e8d2"))
        small.box(M["vc"], bx + 0.115, TB["h"] + 0.012, bz, 0.22, 0.02, 0.3, ry=a, rz=-0.05, color=hexc("#efe3c8"))
        if rnd.random() < 0.5:
            small.cyl(M["vc"], bx + s * 0.42, TB["h"] + 0.045, bz - 0.06, 0.04, 0.035, 0.09, seg=10, color=hexc("#e9e2d6"))
        else:
            small.box(M["vc"], bx + s * 0.42, TB["h"] + 0.02, bz + 0.04, 0.2, 0.03, 0.27, ry=0.4 * s, color=hexc(BOOK_PAL[rnd.randrange(len(BOOK_PAL))]))
for s in L["SEATS"]:
    y = CH["seat"]
    thin.box(M["wood"], s["x"], y, s["z"], CH["hx"] * 2, 0.05, CH["hz"] * 2)
    thin.box(M["fabric"], s["x"], y + 0.045, s["z"] - 0.01, CH["hx"] * 1.8, 0.05, CH["hz"] * 1.7)
    for sx in (-1, 1):
        for sz in (-1, 1):
            thin.box(M["wood_dk"], s["x"] + sx * (CH["hx"] - 0.04), y / 2, s["z"] + sz * (CH["hz"] - 0.04), 0.045, y, 0.045)
        thin.box(M["wood_dk"], s["x"] + sx * (CH["hx"] - 0.04), y + (CH["back"] - y) / 2, s["z"] + CH["hz"] - 0.04, 0.045, CH["back"] - y, 0.045)
    thin.box(M["wood"], s["x"], CH["back"] - 0.1, s["z"] + CH["hz"] - 0.04, CH["hx"] * 2, 0.18, 0.04)
    thin.box(M["wood"], s["x"], y + 0.28, s["z"] + CH["hz"] - 0.04, CH["hx"] * 2, 0.06, 0.04)

# ── lò sưởi đá + bệ gỗ + ống khói; góc đọc: ghế bành, bàn trà
FP = L["FIREPLACE"]
fx = -W + FP["depth"] / 2
fu.box(M["stone"], fx, 0.7, FP["z"], FP["depth"], 1.4, FP["hw"] * 2)
fu.box(M["soot"], fx + FP["depth"] / 2 - 0.02, 0.45, FP["z"], 0.06, 0.78, FP["hw"] * 1.25)
fu.box(M["wood_dk"], fx + 0.1, 1.45, FP["z"], FP["depth"] + 0.3, 0.12, FP["hw"] * 2 + 0.35)
fu.box(M["stone"], -W + 0.4, 1.5 + (H - 1.5) / 2, FP["z"], 0.8, H - 1.5, FP["hw"] * 1.7)
fu.box(M["stone"], fx + 0.35, 0.03, FP["z"], 1.1, 0.06, FP["hw"] * 2 + 0.5)
for k, (dx, dz, rz) in enumerate(((0.12, -0.1, 0.2), (0.2, 0.12, -0.35), (0.05, 0.02, 0.0))):
    fu.cyl(M["bark"], fx + dx + 0.15, 0.12 + k * 0.05, FP["z"] + dz, 0.065, 0.065, 0.7, seg=8, rx=math.pi / 2, rz=rz)
for a in L["ARMCHAIRS"]:
    c, s_ = math.cos(a["yaw"]), math.sin(a["yaw"])

    def AB(m, lx, ly, lz, sx, sy, sz):
        # (lx, lz) cục bộ: +z = phía trước ghế
        x = a["x"] + lx * c + lz * s_
        z = a["z"] - lx * s_ + lz * c
        fu.box(m, x, ly, z, sx, sy, sz, ry=a["yaw"])

    AB(M["fabric_red"], 0, 0.22, 0, 0.8, 0.3, 0.75)
    AB(M["fabric_red"], 0, 0.42, 0.03, 0.62, 0.12, 0.62)
    AB(M["fabric_red"], 0, 0.65, -0.32, 0.8, 0.85, 0.16)
    for sx in (-1, 1):
        AB(M["fabric_red"], sx * 0.36, 0.5, 0.0, 0.14, 0.32, 0.72)
    AB(M["cushion"], 0.05, 0.6, -0.18, 0.4, 0.3, 0.12)
TT = L["TEA_TABLE"]
fu.cyl(M["wood"], TT["x"], 0.5, TT["z"], TT["r"], TT["r"], 0.05, seg=24)
fu.cyl(M["wood_dk"], TT["x"], 0.25, TT["z"], 0.05, 0.07, 0.5, seg=10)
small.cyl(M["vc"], TT["x"] + 0.1, 0.58, TT["z"] - 0.05, 0.06, 0.05, 0.1, seg=10, color=hexc("#d9d2c0"))
small.box(M["vc"], TT["x"] - 0.1, 0.54, TT["z"] + 0.08, 0.22, 0.04, 0.3, ry=0.5, color=hexc("#46576c"))

# ── giá vẽ (bảng đồng hồ) + bục đọc
E = L["EASEL"]
for s in (-1, 1):
    thin.box(M["wood"], E["x"] + s * (E["w"] / 2 + 0.06), 1.1, E["z"] + 0.05, 0.07, 2.25, 0.07, rx=0.1)
fu.box(M["wood"], E["x"], E["y"] - E["h"] / 2 - 0.08, E["z"] + 0.02, E["w"] + 0.3, 0.06, 0.18)
fu.box(M["wood_dk"], E["x"], E["y"], E["z"] - 0.03, E["w"] + 0.12, E["h"] + 0.12, 0.05)
thin.box(M["wood"], E["x"], 1.0, E["z"] - 0.45, 0.07, 2.0, 0.07, rx=-0.35)
LC = L["LECTERN"]
fu.cyl(M["wood_dk"], LC["x"], 0.04, LC["z"], 0.26, 0.3, 0.08, seg=12)
fu.cyl(M["wood"], LC["x"], 0.55, LC["z"], 0.06, 0.08, 1.0, seg=10)
fu.box(M["wood"], LC["x"], 1.08, LC["z"], 0.62, 0.06, 0.45, ry=LC["yaw"], rx=0.35)

# ── khung tranh / cuộn thư pháp
for a in L["ART"]:
    c, s_ = math.cos(a["rotY"]), math.sin(a["rotY"])

    def FB(m, lx, ly, ld, sx, sy, sd):
        x = a["x"] + lx * c + ld * s_
        z = a["z"] - lx * s_ + ld * c
        thin.box(m, x, a["y"] + ly, z, sx, sy, sd, ry=a["rotY"])

    if a["id"] in ("hoc", "hoi", "tinh", "tam"):
        # cuộn treo: thanh gỗ trên / dưới, nền lụa rộng hơn giấy
        FB(M["fabric"] if a["id"] in ("tinh", "tam") else M["cushion"], 0, 0, -0.01, a["w"] + 0.12, a["h"] + 0.3, 0.01)
        FB(M["wood_dk"], 0, a["h"] / 2 + 0.17, 0.0, a["w"] + 0.22, 0.035, 0.035)
        FB(M["wood_dk"], 0, -a["h"] / 2 - 0.17, 0.0, a["w"] + 0.26, 0.045, 0.045)
    else:
        for sy in (-1, 1):
            FB(M["wood_dk"], 0, sy * (a["h"] / 2 + 0.05), 0.0, a["w"] + 0.2, 0.1, 0.06)
        for sx in (-1, 1):
            FB(M["wood_dk"], sx * (a["w"] / 2 + 0.05), 0, 0.0, 0.1, a["h"], 0.06)

# ───────────────────────── GÓC THIỀN ─────────────────────────
log("zen")
Z = L["ZEN"]
zen = Acc("zen", "B", bevel=0.006)
zen.box(M["wood"], (Z["x0"] + Z["x1"]) / 2, Z["h"] / 2 - 0.01, (Z["z0"] + Z["z1"]) / 2, Z["x1"] - Z["x0"], Z["h"], Z["z1"] - Z["z0"], drop=("bottom",))
# chiếu tatami 0,9 × 1,8 (viền xanh)
tx0, tz0 = Z["x0"] + 0.15, Z["z0"] + 0.15
for i in range(5):
    for j in range(4):
        x = tx0 + 0.45 + i * 0.93
        z = tz0 + 0.95 + j * 1.86
        if x + 0.45 > Z["x1"] - 0.05 or z + 0.93 > Z["z1"] - 0.05:
            continue
        zen.box(M["tatami_edge"], x, Z["h"] + 0.004, z, 0.9, 0.012, 1.84, drop=("bottom",))
        zen.box(M["tatami"], x, Z["h"] + 0.01, z, 0.84, 0.012, 1.8, drop=("bottom",))
# shoji: khung gỗ + giấy + nan
for r in L["SHOJI"]:
    cx, cz = (r["x0"] + r["x1"]) / 2, (r["z0"] + r["z1"]) / 2
    lx, lz = r["x1"] - r["x0"], r["z1"] - r["z0"]
    alongz = lz > lx
    ln = lz if alongz else lx
    hgt = 2.4
    zen.box(M["shoji"], cx, hgt / 2 + 0.05, cz, 0.02 if alongz else ln, hgt - 0.1, ln if alongz else 0.02)
    zen.box(M["wood_lt"], cx, hgt, cz, 0.08 if alongz else ln + 0.08, 0.08, ln + 0.08 if alongz else 0.08)
    zen.box(M["wood_lt"], cx, 0.06, cz, 0.08 if alongz else ln, 0.08, ln if alongz else 0.08)
    nb = max(2, round(ln / 0.45))
    for k in range(nb + 1):
        t = -ln / 2 + ln * k / nb
        thin.box(M["wood_lt"], cx + (0 if alongz else t), hgt / 2, cz + (t if alongz else 0), 0.045, hgt, 0.045)
    for k in range(1, 6):
        thin.box(M["wood_lt"], cx, hgt * k / 6, cz, 0.04 if alongz else ln, 0.03, ln if alongz else 0.04)
# hốc tokonoma: sàn gỗ nâng, cột tokobashira, mặt sau
TK = L["TOKONOMA"]
zen.box(M["wood_lt"], (TK["x0"] + TK["x1"]) / 2, Z["h"] + 0.12, (TK["z0"] + TK["z1"]) / 2, TK["x1"] - TK["x0"], 0.12, TK["z1"] - TK["z0"])
zen.cyl(M["bark"], TK["x0"] - 0.05, 1.3, TK["z1"] - 0.05, 0.07, 0.08, 2.6, seg=10)
zen.box(M["wood_dk"], (TK["x0"] + TK["x1"]) / 2, 2.65, TK["z1"] - 0.03, TK["x1"] - TK["x0"] + 0.2, 0.14, 0.08)
zen.box(M["plaster_hi"], (TK["x0"] + TK["x1"]) / 2, 1.4, -D + 0.02, TK["x1"] - TK["x0"], 2.5, 0.03)
# bình hoa + cành
zen.cyl(M["pot"], TK["x0"] + 0.45, Z["h"] + 0.3, -D + 0.35, 0.07, 0.11, 0.24, seg=12)
for k in range(5):
    a = -0.5 + k * 0.25
    zen.cyl(M["bark"], TK["x0"] + 0.45 + math.sin(a) * 0.18, Z["h"] + 0.62, -D + 0.35, 0.008, 0.012, 0.55, seg=5, rz=a)
    zen.blob(M["maple_hi"], TK["x0"] + 0.45 + math.sin(a) * 0.38, Z["h"] + 0.88 + k * 0.03, -D + 0.35, 0.07, seed=k + 40, sub=1)
# bồ đoàn
for c in L["CUSHIONS"]:
    zen.cyl(M["cushion"], c["x"], Z["h"] + 0.08, c["z"], 0.27, 0.28, 0.14, seg=18)
    zen.box(M["tatami_edge"], c["x"], Z["h"] + 0.013, c["z"], 0.75, 0.01, 0.75)
LT = L["LOW_TABLE"]
zen.box(M["wood_dk"], (LT["x0"] + LT["x1"]) / 2, Z["h"] + 0.3, (LT["z0"] + LT["z1"]) / 2, LT["x1"] - LT["x0"], 0.05, LT["z1"] - LT["z0"])
for sx in (-1, 1):
    zen.box(M["wood_dk"], (LT["x0"] + LT["x1"]) / 2 + sx * ((LT["x1"] - LT["x0"]) / 2 - 0.06), Z["h"] + 0.14, (LT["z0"] + LT["z1"]) / 2, 0.06, 0.28, LT["z1"] - LT["z0"] - 0.06)
# bonsai trên bàn thấp
bx, bz = (LT["x0"] + LT["x1"]) / 2 + 0.15, (LT["z0"] + LT["z1"]) / 2
zen.box(M["pot"], bx, Z["h"] + 0.37, bz, 0.3, 0.08, 0.18)
zen.cyl(M["bark"], bx, Z["h"] + 0.5, bz, 0.02, 0.035, 0.22, seg=6, rz=0.3)
zen.blob(M["leaf_dk"], bx + 0.05, Z["h"] + 0.62, bz, 0.13, sy=0.55, seed=7, sub=1)
zen.blob(M["leaf"], bx - 0.07, Z["h"] + 0.58, bz + 0.03, 0.09, sy=0.6, seed=8, sub=1)
# bình trà
zen.cyl(M["soot"], bx - 0.3, Z["h"] + 0.38, bz, 0.06, 0.07, 0.1, seg=12)
for p in L["ROUND_PROPS"]:
    if p["kind"] == "basin":
        zen.cyl(M["rock"], p["x"], Z["h"] + 0.22, p["z"], p["r"] * 0.95, p["r"], 0.44, seg=20)
        zen.cyl(M["water"], p["x"], Z["h"] + 0.43, p["z"], p["r"] * 0.72, p["r"] * 0.72, 0.02, seg=20)
        zen.cyl(M["wood_lt"], p["x"] - p["r"] * 0.2, Z["h"] + 0.62, p["z"] - p["r"] - 0.1, 0.035, 0.035, 0.6, seg=8, rx=1.1)
        for k in range(5):
            a = k * 1.3
            zen.blob(M["rock"], p["x"] + math.cos(a) * (p["r"] + 0.18), Z["h"] + 0.06, p["z"] + math.sin(a) * (p["r"] + 0.18), 0.1 + 0.03 * (k % 2), sy=0.5, seed=k + 60, sub=1)
            zen.blob(M["moss"], p["x"] + math.cos(a + 0.6) * (p["r"] + 0.15), Z["h"] + 0.02, p["z"] + math.sin(a + 0.6) * (p["r"] + 0.15), 0.12, sy=0.25, seed=k + 70, sub=1)
    elif p["kind"] == "andon":
        y0 = Z["h"]
        for sx in (-1, 1):
            for sz in (-1, 1):
                thin.box(M["wood_dk"], p["x"] + sx * 0.16, y0 + 0.4, p["z"] + sz * 0.16, 0.03, 0.8, 0.03)
        thin.box(M["wood_dk"], p["x"], y0 + 0.8, p["z"], 0.36, 0.03, 0.36)

# ───────────────────────── VƯỜN TRONG NHÀ + CÂY ─────────────────────────
log("garden")
gn = Acc("garden", "B", bevel=0.0)
for p in L["ROUND_PROPS"]:
    if p["kind"] == "garden":
        gn.cyl(M["stone"], p["x"], 0.22, p["z"], p["r"], p["r"] + 0.05, 0.44, seg=36)
        gn.cyl(M["soil"], p["x"], 0.45, p["z"], p["r"] - 0.12, p["r"] - 0.12, 0.02, seg=36)
        rg = random.Random(5)
        for k in range(9):
            a = k * 0.7 + rg.random()
            rr = p["r"] * (0.35 + rg.random() * 0.45)
            gn.blob(M["moss"], p["x"] + math.cos(a) * rr, 0.47, p["z"] + math.sin(a) * rr, 0.25 + rg.random() * 0.12, sy=0.3, seed=k + 90, sub=1)
        for k in range(3):
            a = k * 2.1 + 0.4
            gn.blob(M["rock"], p["x"] + math.cos(a) * p["r"] * 0.55, 0.52, p["z"] + math.sin(a) * p["r"] * 0.55, 0.16 + 0.05 * k, sy=0.7, seed=k + 100, sub=1)
        # cây phong: thân cong + cành + tán cụm (đỏ cam dưới giếng trời)
        tx, tz = p["x"] + 0.1, p["z"] - 0.1
        gn.cyl(M["bark"], tx, 1.4, tz, 0.09, 0.15, 1.9, seg=10, rz=0.08)
        rg = random.Random(11)
        for k in range(6):
            a = k * 1.05 + rg.random() * 0.4
            ln = 1.0 + rg.random() * 0.6
            ex, ez = tx + math.cos(a) * ln * 0.55, tz + math.sin(a) * ln * 0.55
            ey = 2.3 + rg.random() * 0.9
            gn.cyl(M["bark"], (tx + ex) / 2, (2.0 + ey) / 2, (tz + ez) / 2, 0.03, 0.06, ln, seg=6, rx=-math.sin(a) * 0.9, rz=math.cos(a) * 0.9)
            for q in range(3):
                gn.blob(M["maple"] if (k + q) % 3 else M["maple_hi"], ex + rg.uniform(-0.35, 0.35), ey + rg.uniform(-0.1, 0.45), ez + rg.uniform(-0.35, 0.35), 0.42 + rg.random() * 0.25, sy=0.7, seed=k * 7 + q, sub=3, rough=0.16)
        gn.blob(M["maple_hi"], tx, 3.7, tz, 0.75, sy=0.65, seed=3, sub=3, rough=0.16)
    elif p["kind"] == "plant":
        gn.cyl(M["pot"], p["x"], 0.25, p["z"], p["r"] * 0.85, p["r"] * 0.65, 0.5, seg=14)
        rg = random.Random(int(p["x"] * 10 + p["z"]))
        for k in range(5):
            a = k * 1.25 + rg.random()
            gn.blob(M["leaf"] if k % 2 else M["leaf_dk"], p["x"] + math.cos(a) * 0.22, 0.85 + rg.random() * 0.5, p["z"] + math.sin(a) * 0.22, 0.28 + rg.random() * 0.1, sy=1.2, seed=k + int(p["x"] * 7), sub=1)
# chậu cây trên bậu cửa sổ + ban công
for x in (-1.9, 1.9):
    gn.cyl(M["pot"], x, win["y0"] + 0.1, -D + 0.2, 0.1, 0.08, 0.16, seg=10)
    gn.blob(M["leaf"], x, win["y0"] + 0.32, -D + 0.2, 0.17, seed=int(x * 10) + 200, sub=1)
for k, z in enumerate((-6.5, -1.0, 3.2, 7.0)):
    gn.cyl(M["pot"], -W + gd - 0.25, GAL["y"] + 0.17, z, 0.12, 0.1, 0.2, seg=10)
    for q in range(3):
        gn.blob(M["leaf"], -W + gd - 0.25 + (q - 1) * 0.08, GAL["y"] + 0.1 - q * 0.25, z + (q - 1) * 0.1, 0.16, sy=1.4, seed=k * 3 + q + 300, sub=1)

# ───────────────────────── VẬT PHÁT SÁNG (xuất riêng) ─────────────────────────
log("glow")
glow = Acc("glow", "glow")
lan = Acc("lanterns_frame", "vc")
for l in L["LANTERNS"]:
    # đèn lồng giấy tròn dẹt + nắp gỗ + dây treo
    glow.blob(GLOW["glow_lantern"], l["x"], l["y"], l["z"], 0.3, sy=1.15, seed=1, sub=2, rough=0.0)
    lan.cyl(M["vc"], l["x"], l["y"] + 0.36, l["z"], 0.1, 0.12, 0.06, seg=10, color=hexc("#3e2720"))
    lan.cyl(M["vc"], l["x"], l["y"] - 0.36, l["z"], 0.12, 0.1, 0.05, seg=10, color=hexc("#3e2720"))
    lan.cyl(M["vc"], l["x"], (l["y"] + H) / 2, l["z"], 0.008, 0.008, H - l["y"] - 0.3, seg=4, color=hexc("#2a1d16"))
for t in L["TABLES"]:
    glow.cyl(GLOW["glow_bulb"], t["x"], TB["h"] + 0.39, t["z"] - TB["hz"] + 0.33, 0.025, 0.025, 0.28, seg=8, rz=math.pi / 2)
for p in L["ROUND_PROPS"]:
    if p["kind"] == "andon":
        glow.box(GLOW["glow_andon"], p["x"], Z["h"] + 0.48, p["z"], 0.3, 0.56, 0.3)
glow.box(GLOW["glow_sky"], sk["x"], H + 0.18, sk["z"], sk["hw"] * 2, 0.02, sk["hw"] * 2)
glow.box(GLOW["glow_ember"], -W + FP["depth"] - 0.08, 0.16, FP["z"], 0.3, 0.08, FP["hw"] * 1.0)
# ô kính vòm trên cửa ra (ánh hành lang ấm)
glow.cyl(GLOW["glow_transom"], 0, DOOR_H - door["hw"], D + 0.12, door["hw"] - 0.05, door["hw"] - 0.05, 0.02, seg=24, rx=math.pi / 2)

for a in (shell, fr, moonA, dr, sh, thin, books_vc, rows, gal, fu, small, zen, gn, glow, lan):
    a.done()

# ───────────────────────── ÁNH SÁNG (cho bake) ─────────────────────────
log("lights")
world = bpy.data.worlds.new("sky")
scene.world = world
world.use_nodes = True
bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs[0].default_value = hexc("#8fa3c4")
bg.inputs[1].default_value = 2.4
sun_d = Vector(L["SUN_DIR"])  # hướng TỚI mặt trời (game)
sun_b = Vector((sun_d.x, -sun_d.z, sun_d.y))
sun = bpy.data.lights.new("sun", "SUN")
sun.energy = 10.0
sun.color = hexc("#ffc98a")[:3]
sun.angle = math.radians(2.5)
so = bpy.data.objects.new("sun", sun)
scene.collection.objects.link(so)
so.rotation_euler = sun_b.to_track_quat("Z", "Y").to_euler()


def point(name, x, y, z, color, power, radius=0.15):
    li = bpy.data.lights.new(name, "POINT")
    li.energy = power
    li.color = hexc(color)[:3]
    li.shadow_soft_size = radius
    o = bpy.data.objects.new(name, li)
    o.location = G(x, y, z)
    scene.collection.objects.link(o)


for i, l in enumerate(L["LANTERNS"]):
    point(f"lan{i}", l["x"], l["y"], l["z"], "#ffc27a", 160, 0.3)
for i, t in enumerate(L["TABLES"]):
    point(f"desk{i}", t["x"], TB["h"] + 0.33, t["z"] - TB["hz"] + 0.36, "#ffd59a", 9, 0.05)
point("fire", -W + FP["depth"] + 0.25, 0.5, FP["z"], "#ff8a3d", 160, 0.4)
for p in L["ROUND_PROPS"]:
    if p["kind"] == "andon":
        point("andon", p["x"], Z["h"] + 0.5, p["z"], "#ffe0b0", 25, 0.15)
point("hall", 0, 2.4, D + 0.8, "#ffd7a0", 60, 0.5)
# ánh dội tổng thể (thay cho nhiều lần nảy GI): đèn vùng ấm rất rộng sát trần, hướng xuống
fill = bpy.data.lights.new("fill", "AREA")
fill.energy = 2600
fill.shape = "RECTANGLE"
fill.size, fill.size_y = W * 1.6, D * 1.6
fill.color = hexc("#ffeedd")[:3]
fo = bpy.data.objects.new("fill", fill)
fo.location = G(0, H - 0.6, 0)
scene.collection.objects.link(fo)
# giếng trời: đèn vùng hướng xuống (mát)
sky_l = bpy.data.lights.new("skylight", "AREA")
sky_l.energy = 260
sky_l.size = sk["hw"] * 2
sky_l.color = hexc("#cfe0f0")[:3]
skl = bpy.data.objects.new("skylight", sky_l)
skl.location = G(sk["x"], H + 0.3, sk["z"])
scene.collection.objects.link(skl)

# ───────────────────────── áp dụng modifier, dọn mặt khuất ─────────────────────────
log("apply")
depsgraph = bpy.context.evaluated_depsgraph_get()


def apply_all(ob):
    bpy.context.view_layer.objects.active = ob
    deselect()
    ob.select_set(True)
    for md in list(ob.modifiers):
        try:
            bpy.ops.object.modifier_apply(modifier=md.name)
        except Exception as e:  # noqa
            log("modifier", ob.name, md.name, e)


for grp in ("A", "B", "vc", "glow"):
    for ob in GROUPS[grp]:
        apply_all(ob)
for ob in list(bpy.data.objects):
    if ob.name.startswith("cut_"):
        bpy.data.objects.remove(ob)
bpy.context.view_layer.update()


def cull_hidden(ob):
    """bỏ mặt nằm ngoài lòng phòng (mặt ngoài tường, mái) và mặt đáy úp sát sàn"""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    kill = []
    for f in bm.faces:
        c = f.calc_center_median()
        n = f.normal
        gx, gy, gz = c.x, c.z, -c.y
        # chỉ bỏ mặt NGOÀI CÙNG của tường / mái (mặt hông lỗ cửa sổ, cửa, giếng trời nằm trong lòng tường → giữ)
        outside = abs(gx) > W + TW - 0.03 or abs(gz) > D + TW - 0.03 or gy > H + 0.17
        if outside:
            kill.append(f)
        elif n.z < -0.95 and gy < 0.02:
            kill.append(f)
    bmesh.ops.delete(bm, geom=kill, context="FACES_ONLY")
    bm.to_mesh(ob.data)
    bm.free()
    return len(kill)


for grp in ("A", "B", "vc"):
    for ob in GROUPS[grp]:
        log("cull", ob.name, cull_hidden(ob))


def join(objs, name):
    objs = [o for o in objs if o and o.name in bpy.data.objects]
    if not objs:
        return None
    deselect()
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.data.name = name
    return ob


obA = join(GROUPS["A"], "study_a")
obB = join(GROUPS["B"], "study_b")
obV = join(GROUPS["vc"], "study_vc")
glow_objs = GROUPS["glow"]
for ob in (obA, obB, obV):
    log(ob.name, "tris", sum(len(p.vertices) - 2 for p in ob.data.polygons))

# ───────────────────────── UV atlas ─────────────────────────


def lightmap_uv(ob, low_mats=()):
    deselect()
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    while ob.data.uv_layers:
        ob.data.uv_layers.remove(ob.data.uv_layers[0])
    ob.data.uv_layers.new(name="atlas")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    # mật độ thấp hơn cho mặt ít nhìn gần (trần, dầm, đỉnh giá cao) → dành điểm ảnh cho sàn / tường thấp
    me = ob.data
    uv = me.uv_layers["atlas"].data
    low_idx = {i for i, m in enumerate(me.materials) if m and m.name in low_mats}
    for p in me.polygons:
        c = sum((ob.data.vertices[v].co for v in p.vertices), Vector()) / len(p.vertices)
        k = 1.0
        if p.material_index in low_idx or c.z > 4.6:
            k = 0.5
        if k != 1.0:
            cu = sum((uv[li].uv for li in p.loop_indices), Vector((0, 0))) / len(p.loop_indices)
            for li in p.loop_indices:
                uv[li].uv = cu + (uv[li].uv - cu) * k
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    try:
        bpy.ops.uv.pack_islands(udim_source="CLOSEST_UDIM", rotate=True, margin_method="FRACTION", margin=0.0025)
    except TypeError:
        bpy.ops.uv.pack_islands(rotate=True, margin=0.004)
    bpy.ops.object.mode_set(mode="OBJECT")


log("uv A")
lightmap_uv(obA, low_mats=("ceil",))
log("uv B")
lightmap_uv(obB)


# ───────────────────────── BAKE ─────────────────────────
def set_bake_target(ob, img):
    empty = [i for i, m in enumerate(ob.data.materials) if m is None]
    if empty:
        # ô vật liệu trống (sinh khi gộp) → gán vật liệu thạch cao để baker có ảnh đích
        log("empty slots", ob.name, empty)
        for i in empty:
            ob.data.materials[i] = M["plaster"]
    for m in ob.data.materials:
        n = m.node_tree.nodes.get("BAKE_TARGET")
        if n is None:
            n = m.node_tree.nodes.new("ShaderNodeTexImage")
            n.name = "BAKE_TARGET"
        n.image = img
        m.node_tree.nodes.active = n


def bake(ob, kind, size, samples, filt):
    img = bpy.data.images.new(f"{ob.name}_{kind}", size, size, alpha=False, float_buffer=True)
    set_bake_target(ob, img)
    deselect()
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    scene.cycles.samples = samples
    scene.render.bake.margin = 6
    scene.render.bake.use_clear = True
    t = time.time()
    bpy.ops.object.bake(type="DIFFUSE", pass_filter=filt, margin=6, use_clear=True, target="IMAGE_TEXTURES")
    log("baked", ob.name, kind, size, samples, f"{time.time() - t:.1f}s")
    a = np.empty(size * size * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(size, size, 4)[:, :, :3].copy()


def box_mean(a, r):
    """trung bình hộp (2r+1)² theo từng kênh bằng ảnh tích luỹ (biên: kẹp)"""
    p = np.pad(a, ((r + 1, r), (r + 1, r), (0, 0)), mode="edge")
    c = p.cumsum(0).cumsum(1)
    k = 2 * r + 1
    s = c[k:, k:] - c[:-k, k:] - c[k:, :-k] + c[:-k, :-k]
    return s / (k * k)


def kuwahara(img, r):
    """Kuwahara 4 góc phần tư (vết cọ phẳng, giữ cạnh) — vector hoá bằng box_mean dịch chuyển"""
    h, w, _ = img.shape
    lum = (img * np.array([0.3, 0.59, 0.11], dtype=np.float32)).sum(2, keepdims=True)
    m = box_mean(img, r // 2)
    m2 = box_mean(lum * lum, r // 2)
    ml = box_mean(lum, r // 2)
    var = (m2 - ml * ml)[:, :, 0]
    o = r // 2 + (r % 2)
    best = None
    bestv = None
    for dy in (-o, o):
        for dx in (-o, o):
            mv = np.roll(np.roll(var, dy, 0), dx, 1)
            mm = np.roll(np.roll(m, dy, 0), dx, 1)
            if best is None:
                best, bestv = mm.copy(), mv.copy()
            else:
                sel = mv < bestv
                best[sel] = mm[sel]
                bestv[sel] = mv[sel]
    return best


def up2(a, size):
    """phóng lightmap lên cỡ atlas (song tuyến)"""
    h = a.shape[0]
    if h == size:
        return a
    f = size // h
    a = np.repeat(np.repeat(a, f, 0), f, 1)
    return box_mean(a, f // 2)


def save_webp(arr, path, q=82):
    size = arr.shape[0]
    img = bpy.data.images.new(os.path.basename(path), size, size, alpha=False)
    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[:, :, :3] = np.clip(arr, 0, 1)
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = path
    img.file_format = "WEBP"
    scene.render.image_settings.quality = q
    img.save(filepath=path, quality=q) if "quality" in img.save.__doc__ else img.save()
    return img


def lin2srgb(a):
    a = np.clip(a, 0, None)
    return np.where(a <= 0.0031308, a * 12.92, 1.055 * np.power(a, 1 / 2.4) - 0.055)


def tonemap(x):
    """nén sáng mềm kiểu phim (giữ màu ấm) — ánh sáng đã bake nằm trong texture nên phải nén trước khi lưu 8 bit"""
    a, b = 2.51, 0.03
    c, d, e = 2.43, 0.59, 0.14
    x = x * 0.9
    return np.clip((x * (a * x + b)) / (x * (c * x + d) + e), 0, 1)


os.makedirs(OUT_DIR, exist_ok=True)
atlas_imgs = {}
if not NO_BAKE:
    for ob, tag in ((obA, "a"), (obB, "b")):
        alb = bake(ob, "alb", ATLAS, 1, {"COLOR"})
        lit = bake(ob, "lit", LM, SAMPLES, {"DIRECT", "INDIRECT"})
        # khử nhiễu ánh sáng (Kuwahara + làm mềm) rồi phóng lên
        lit = kuwahara(lit, 6)
        lit = box_mean(lit, 1)
        lit = up2(lit, ATLAS)
        lin = alb * (lit * EXPOSURE + AMBIENT)
        cov = alb.sum(2) > 0
        log("stats", tag, "lit p50/p90", float(np.percentile(lit[cov], 50)), float(np.percentile(lit[cov], 90)), "col p50", float(np.percentile(lin[cov], 50)))
        col = tonemap(lin)
        col = lin2srgb(col)
        # vết cọ: Kuwahara nhỏ trên ảnh cuối (giữ cạnh, mảng màu phẳng như tranh)
        col = kuwahara(col.astype(np.float32), 3)
        # lưu: ảnh Blender đọc pixels theo hàng từ DƯỚI lên — giữ nguyên (UV cũng theo quy ước đó)
        p = os.path.join(TMP_DIR, f"study_{tag}.webp")
        # pixels đã là sRGB → ảnh lưu không chuyển màu nữa
        img = bpy.data.images.new(f"study_{tag}", ATLAS, ATLAS, alpha=False)
        img.colorspace_settings.name = "Non-Color"
        rgba = np.ones((ATLAS, ATLAS, 4), dtype=np.float32)
        rgba[:, :, :3] = np.clip(col, 0, 1)
        img.pixels.foreach_set(rgba.ravel())
        img.filepath_raw = p
        img.file_format = "WEBP"
        try:
            img.save(filepath=p, quality=84)
        except TypeError:
            img.save()
        atlas_imgs[tag] = p
        log("saved", p, os.path.getsize(p))
    # sách / đồ nhỏ: bake ánh sáng vào màu đỉnh
    me = obV.data
    if "lit" not in me.color_attributes:
        me.color_attributes.new("lit", "FLOAT_COLOR", "CORNER")
    me.color_attributes.active_color = me.color_attributes["lit"]
    deselect()
    obV.select_set(True)
    bpy.context.view_layer.objects.active = obV
    scene.cycles.samples = max(16, SAMPLES // 2)
    t = time.time()
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, target="VERTEX_COLORS")
    log("baked vc", f"{time.time() - t:.1f}s")
    n = len(me.loops)
    alb = np.empty(n * 4, dtype=np.float32)
    lit = np.empty(n * 4, dtype=np.float32)
    me.color_attributes["alb"].data.foreach_get("color", alb)
    me.color_attributes["lit"].data.foreach_get("color", lit)
    alb = alb.reshape(n, 4)
    lit = lit.reshape(n, 4)
    fin = np.ones((n, 4), dtype=np.float32)
    # COLOR_0 trong glTF là tuyến tính → giữ tuyến tính, chỉ nén sáng
    fin[:, :3] = tonemap(alb[:, :3] * (lit[:, :3] * EXPOSURE + AMBIENT))
    if "Col" in me.color_attributes:
        me.color_attributes.remove(me.color_attributes["Col"])
    ca = me.color_attributes.new("Col", "FLOAT_COLOR", "CORNER")
    ca.data.foreach_set("color", fin.ravel())
    for nm in ("alb", "lit"):
        me.color_attributes.remove(me.color_attributes[nm])
    me.color_attributes.active_color = me.color_attributes["Col"]
    me.color_attributes.render_color_index = 0

# ───────────────────────── VẬT LIỆU XUẤT ─────────────────────────


def export_mat(name, image_path=None, color=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    p.inputs["Roughness"].default_value = 1.0
    if image_path:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(image_path)
        tex.image.colorspace_settings.name = "sRGB"
        nt.links.new(tex.outputs["Color"], p.inputs["Base Color"])
    if color:
        p.inputs["Base Color"].default_value = color
    return m


def set_single_mat(ob, m):
    ob.data.materials.clear()
    ob.data.materials.append(m)
    for poly in ob.data.polygons:
        poly.material_index = 0


if not NO_BAKE:
    set_single_mat(obA, export_mat("bake_a", atlas_imgs["a"]))
    set_single_mat(obB, export_mat("bake_b", atlas_imgs["b"]))
    set_single_mat(obV, export_mat("bake_vc"))
    for ob in (obA, obB, obV):
        for at in list(ob.data.attributes):
            pass
# vật phát sáng: tách theo vật liệu thành các mesh glow_* (một màu mỗi mesh)
gob = join(glow_objs, "glow")
if gob:
    deselect()
    gob.select_set(True)
    bpy.context.view_layer.objects.active = gob
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.separate(type="MATERIAL")
    bpy.ops.object.mode_set(mode="OBJECT")
    for o in list(bpy.context.selected_objects):
        if o.data.materials:
            o.name = o.data.materials[0].name
            o.data.name = o.name

if PREVIEW:
    # ảnh xem nhanh từ cửa vào (Cycles ít mẫu + khử nhiễu) — để chỉnh bố cục / ánh sáng trước khi bake
    cam = bpy.data.cameras.new("cam")
    cam.lens = 20
    co = bpy.data.objects.new("cam", cam)
    scene.collection.objects.link(co)
    views = [("door", (0, 1.7, 8.4), (0, 2.6, -9)), ("zen", (2.5, 1.6, 0.5), (10, 1.6, -6)), ("west", (3.5, 1.7, 3.5), (-11, 2.4, -2)), ("garden", (0.5, 1.7, -3), (9, 1.8, 6))]
    scene.render.resolution_x, scene.render.resolution_y = 640, 360
    scene.cycles.samples = 24
    scene.cycles.use_denoising = True
    scene.camera = co
    for nm, eye, at in views:
        co.location = G(*eye)
        co.rotation_euler = (G(*at) - G(*eye)).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.abspath(PREVIEW.replace(".png", f"_{nm}.png"))
        t = time.time()
        bpy.ops.render.render(write_still=True)
        log("preview", nm, f"{time.time() - t:.1f}s")
    scene.cycles.use_denoising = False

if SAVE:
    os.makedirs(os.path.dirname(SAVE), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(SAVE))

# ───────────────────────── XUẤT GLB ─────────────────────────
for o in list(bpy.data.objects):
    if o.type != "MESH":
        bpy.data.objects.remove(o)
glb = os.path.join(OUT_DIR, "study.glb")
kw = dict(filepath=os.path.abspath(glb), export_format="GLB", use_selection=False, export_apply=True, export_texcoords=True, export_normals=False, export_materials="EXPORT", export_yup=True, export_image_format="WEBP", export_image_quality=84)
for k, v in (("export_vertex_color", "ACTIVE"), ("export_all_vertex_colors", False), ("export_draco_mesh_compression_enable", False), ("export_extras", False)):
    kw[k] = v
for k in list(kw):
    pass
try:
    bpy.ops.export_scene.gltf(**kw)
except TypeError as e:
    log("export retry", e)
    for k in ("export_vertex_color", "export_all_vertex_colors", "export_image_quality"):
        kw.pop(k, None)
    bpy.ops.export_scene.gltf(**kw)
log("glb", glb, os.path.getsize(glb))
