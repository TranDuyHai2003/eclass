"""
Đồ nghề dựng mô hình cho game Pháo Đài Pha Lê bằng Blender chạy nền: khối đá, ống, vết nứt, thân trơn, túm lông, tô màu theo đỉnh,
bóng khuất, ghi GLB gọn, ảnh xem trước. Dùng trong scripts/phao-dai-golem.py và scripts/phao-dai-quai.py.

Toạ độ theo glTF: x ngang, y lên, z ra trước mặt. Cần numpy.
"""
import json
import math
import random
import struct

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector
from mathutils.bvhtree import BVHTree


def lin(h):
    """#rrggbb sRGB → tuyến tính"""
    v = [int(h[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return np.array([c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in v])


STONE, EDGE, DARK = lin("#5b5350"), lin("#7b6f68"), lin("#2a2220")
LAVA, LAVA_HOT = lin("#ff5a0c"), lin("#ffd04a")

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


# ───────── thân trơn, túm lông, tấm mỏng (quái, công trình) ─────────


def mix(a, b, k):
    return a + (b - a) * max(0.0, min(1.0, k))


def ramp(c0, c1, y0, y1, shade=0.18):
    """Chuyển màu theo độ cao, mặt ngửa sáng hơn"""
    return lambda q, n, c: mix(c0, c1, (q.y - y0) / (y1 - y0)) * (1 + shade * n.y)


def paint(p, fn):
    """Tô lại từng mặt theo tâm và pháp tuyến: fn(tâm, pháp tuyến, màu cũ) → màu"""
    for i, f in enumerate(p["f"]):
        vs = [p["v"][k] for k in f]
        n = sum(((vs[k] - vs[0]).cross(vs[k + 1] - vs[0]) for k in range(1, len(vs) - 1)), Vector())
        if n.length > 1e-9:
            p["c"][i] = np.clip(fn(sum(vs, Vector()) / len(vs), n.normalized(), p["c"][i]), 0, 1)
    return p


def loft(bone, path, radii, sides, color, smooth=70, glow=0.0, mesh="stone", up=(0, 1, 0), power=1.0):
    """Thân trơn chạy theo đường `path`, mỗi điểm một cặp bán kính (ngang, dọc). power > 1: tiết diện vuông vắn hơn. color: màu hoặc hàm paint."""
    path = [Vector(p) for p in path]
    radii = [(r, r) if isinstance(r, (int, float)) else r for r in radii]
    v, f = [], []
    n = len(path)
    steep = any(abs((path[min(i + 1, n - 1)] - path[max(i - 1, 0)]).normalized().dot(Vector(up).normalized())) > 0.9 for i in range(n))
    last = None
    for i, p in enumerate(path):
        t = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        a = Vector(up).cross(t)
        if steep and i:
            # đường đi gần dựng đứng: giữ hướng vòng trước để ống không bị xoắn
            a = last - t * last.dot(t)
        elif a.length < 0.05:
            a = Vector((1, 0, 0)) - t * t.x
        a.normalize()
        last = a
        b = t.cross(a).normalized()
        for k in range(sides):
            w = (k + 0.5) / sides * math.tau
            c, s = math.cos(w), math.sin(w)
            c, s = math.copysign(abs(c) ** (1 / power), c), math.copysign(abs(s) ** (1 / power), s)
            v.append(p + a * c * radii[i][0] + b * s * radii[i][1])
    n = len(path)
    for i in range(n - 1):
        for k in range(sides):
            k2 = (k + 1) % sides
            f.append([i * sides + k, i * sides + k2, (i + 1) * sides + k2, (i + 1) * sides + k])
    f += [list(range(sides))[::-1], [(n - 1) * sides + k for k in range(sides)]]
    p = closed(add(bone, mesh, v, f, [color if not callable(color) else np.zeros(3)] * len(f)))
    p.update(smooth=smooth, glow=glow)
    if callable(color):
        paint(p, color)
    return p


def tuft(bone, base, tip, width, thick, c0, c1, bend=(0, 0, 0), normal=(0, 1, 0), glow=0.0):
    """Túm lông / gai: hình thoi nhọn đầu, cong theo `bend`, màu gốc c0 sang ngọn c1"""
    base, tip, bend = Vector(base), Vector(tip), Vector(bend)
    path = [base, base.lerp(tip, 0.45) + bend, tip]
    p = loft(bone, path, [(width * 0.8, thick * 0.8), (width, thick), (0.004, 0.004)], 4, c0, smooth=20, up=normal, glow=glow)
    L = (tip - base).length
    return paint(p, lambda q, n, c: (c0 + (c1 - c0) * min(1, max(0, (q - base).length / L * 1.25 - 0.15))) * (0.82 + 0.3 * max(0, n.y)))


def plate(bone, poly, thick, front, back=None, smooth=0, glow=0.0, mesh="stone"):
    """Tấm mỏng từ đa giác 3D (đỉnh theo thứ tự), dày `thick`: màng cánh, tai, lá, cờ"""
    poly = [Vector(p) for p in poly]
    n = sum((poly[i].cross(poly[(i + 1) % len(poly)]) for i in range(len(poly))), Vector()).normalized() * thick / 2
    N = len(poly)
    v = [p + n for p in poly] + [p - n for p in poly]
    f = [list(range(N)), list(range(N, 2 * N))[::-1]] + [[i, i + N, (i + 1) % N + N, (i + 1) % N] for i in range(N)]
    back = front if back is None else back
    p = add(bone, mesh, v, f, [front, back] + [front * 1.15] * N)
    p.update(smooth=smooth, glow=glow)
    return p


def mirror(fn):
    """Gọi fn(1, 'l') và fn(-1, 'r')"""
    fn(1, "l")
    fn(-1, "r")


# ───────── xuất mô hình có khớp + động tác ─────────


def corners(ps, occlude=None, reach=0.5, floor=0.45, n_rays=32):
    """Các phần → mảng (vị trí, pháp tuyến, màu, độ phát sáng, tên khớp, chỉ số). Làm mịn theo góc gãy riêng của từng phần; bóng khuất nhân vào màu."""
    world = tree(*[p for p in (occlude or ps) if not p.get("glow")])
    rays = []
    for i in range(n_rays):
        y = (i + 0.5) / n_rays
        r = math.sqrt(1 - y * y)
        rays.append(Vector((math.cos(i * 2.399963) * r, math.sin(i * 2.399963) * r, y)))
    P, N, C, G, J, I = [], [], [], [], [], []
    for p in ps:
        glow = p.get("glow", 0.0)
        lim = math.cos(math.radians(p.get("smooth", 0))) if p.get("smooth", 0) else 2
        fn, at = [], {}
        for k, f in enumerate(p["f"]):
            vs = [p["v"][i] for i in f]
            n = sum(((vs[i] - vs[0]).cross(vs[i + 1] - vs[0]) for i in range(1, len(vs) - 1)), Vector())
            fn.append(n)
            for i in f:
                at.setdefault(i, []).append(k)
        seen, cache = {}, {}
        for k, (f, col) in enumerate(zip(p["f"], p["c"])):
            if fn[k].length < 1e-10:
                continue
            u = fn[k].normalized()
            idx = []
            for i in f:
                n = sum((fn[j] for j in at[i] if fn[j].length > 1e-10 and fn[j].normalized().dot(u) > lim), Vector()) if lim < 2 else u
                n = n.normalized() if n.length > 1e-12 else u
                ck = (i, round(n.x, 2), round(n.y, 2), round(n.z, 2))
                if ck not in cache:
                    if glow:
                        cache[ck] = 1.0
                    else:
                        q = n.to_track_quat("Z", "Y")
                        s = p["v"][i] + n * 0.012
                        cache[ck] = floor + (1 - floor) * sum(1 for d in rays if world.ray_cast(s, q @ d, reach)[0] is None) / n_rays
                # đỉnh trùng vị trí, pháp tuyến và màu thì dùng chung
                c8 = tuple(int(round(math.sqrt(x) * 255)) for x in np.clip(col * cache[ck], 0, 1))
                key = (*ck, c8)
                if key not in seen:
                    seen[key] = len(P)
                    P.append(tuple(p["v"][i]))
                    N.append(tuple(n))
                    C.append(c8)
                    G.append(glow)
                    J.append(p["bone"])
                idx.append(seen[key])
            for i in range(1, len(idx) - 1):
                I += [idx[0], idx[i], idx[i + 1]]
    return P, N, C, G, J, I


def save(out, name, ps, joints=None, clips=None, extras=None, **kw):
    """
    Ghi một lưới: POSITION (i16, nhân với extras.scale), _NRM (i8), COLOR_0 (u8, căn bậc hai; alpha = 1 − độ phát sáng), _BONE (số khớp, bỏ khi chỉ có một khớp).
    joints: [(tên, cha, (x, y, z))…]; clips: {tên: (số giây, [tư thế…])}, tư thế = {khớp: (xoay x, y, z, dời x, y, z)}.
    """
    joints = joints or [("root", None, (0, 0, 0))]
    names = [j[0] for j in joints]
    P, N, C, G, J, I = corners(ps, **kw)
    raw = np.array(P)
    scale = float(np.abs(raw).max())
    pos = np.zeros((len(P), 4), "<i2")
    pos[:, :3] = np.round(raw / scale * 32767)
    nrm = np.zeros((len(N), 4), "i1")
    nrm[:, :3] = np.round(np.array(N) * 127)
    col = np.concatenate([np.array(C), np.round(255 * (1 - np.array(G)[:, None]))], 1).astype("u1")
    bone = np.zeros((len(J), 4), "u1")
    bone[:, 0] = [names.index(j) for j in J]
    ind = np.array(I, "<u2" if len(P) < 65536 else "<u4")
    blob, views, acc = b"", [], []
    for arr, target, ctype, kind, norm in ((pos, 34962, 5122, "VEC4", 1), (nrm, 34962, 5120, "VEC4", 1), (col, 34962, 5121, "VEC4", 1), *([(bone, 34962, 5121, "VEC4", 0)] if len(joints) > 1 else []), (ind, 34963, 5123 if ind.dtype == np.dtype("<u2") else 5125, "SCALAR", 0)):
        blob += b"\0" * (-len(blob) % 4)
        views.append(dict(buffer=0, byteOffset=len(blob), byteLength=arr.nbytes, target=target))
        a = dict(bufferView=len(views) - 1, componentType=ctype, count=len(arr), type=kind)
        if norm:
            a["normalized"] = True
        acc.append(a)
        blob += arr.tobytes()
    blob += b"\0" * (-len(blob) % 4)
    ex = dict(extras or {}, scale=round(scale, 6))
    attrs = dict(POSITION=0, _NRM=1, COLOR_0=2, **({"_BONE": 3} if len(joints) > 1 else {}))
    ex["joints"] = [dict(name=n, parent=-1 if q is None else names.index(q), at=[round(x, 4) for x in a]) for n, q, a in joints]
    if clips:
        ex["clips"] = {k: dict(sec=sec, keys=[[[round(x, 3) for x in (*q.get(n, ()), *(0,) * (6 - len(q.get(n, ()))))] for n in names] for q in keys]) for k, (sec, keys) in clips.items()}
    doc = dict(asset=dict(version="2.0", generator="scripts/phao_dai_blender.py"), scene=0, scenes=[dict(nodes=[0], extras=ex)], nodes=[dict(name=name, mesh=0)],
               meshes=[dict(name=name, primitives=[dict(attributes=attrs, indices=len(attrs))])], accessors=acc, bufferViews=views, buffers=[dict(byteLength=len(blob))])
    js = json.dumps(doc, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    with open(out, "wb") as fh:
        fh.write(struct.pack("<4sII", b"glTF", 2, 28 + len(js) + len(blob)) + struct.pack("<I4s", len(js), b"JSON") + js + struct.pack("<I4s", len(blob), b"BIN\0") + blob)
    print(f"{name}: {len(I) // 3} tam giác, {len(P)} đỉnh, {(28 + len(js) + len(blob)) / 1024:.0f} KB")
    return dict(P=P, N=N, C=C, G=G, J=[names.index(j) for j in J], I=I, joints=joints)


def posed(geo, pose):
    """Toạ độ đỉnh khi các khớp ở tư thế `pose` (giống cách components/phao-dai/creatures.ts tính)"""
    ms = []
    idx = {j[0]: k for k, j in enumerate(geo["joints"])}
    for n, q, at in geo["joints"]:
        r = (*pose.get(n, ()), *(0,) * (6 - len(pose.get(n, ()))))
        at = Vector(at)
        m = Matrix.Translation(at + Vector(r[3:])) @ Euler(r[:3], "XYZ").to_matrix().to_4x4() @ Matrix.Translation(-at)
        ms.append(m if q is None else ms[idx[q]] @ m)
    return [ms[j] @ Vector(p) for p, j in zip(geo["P"], geo["J"])]


def shoot(path, items, views, size=420, scale=2.0, center=(0, 0.7, 0), bg=(0.45, 0.62, 0.36)):
    """Ảnh xem trước: items = [(geo, tư thế)…]; mỗi (item, góc nhìn) một ảnh path-<i>-<góc>.png"""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    m = bpy.data.materials.new("m")
    m.use_nodes = True
    nt = m.node_tree
    vc = nt.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Col"
    bs = nt.nodes["Principled BSDF"]
    bs.inputs["Roughness"].default_value = 0.8
    nt.links.new(vc.outputs[0], bs.inputs["Base Color"])
    em = nt.nodes.new("ShaderNodeEmission")
    nt.links.new(vc.outputs[0], em.inputs[0])
    em.inputs[1].default_value = 1.2
    mx = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(vc.outputs[1], mx.inputs[0])
    nt.links.new(em.outputs[0], mx.inputs[1])
    nt.links.new(bs.outputs[0], mx.inputs[2])
    nt.links.new(mx.outputs[0], nt.nodes["Material Output"].inputs[0])
    w = bpy.data.worlds.new("w")
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (*bg, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.9
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 3
    sun.rotation_euler = (0.7, -0.35, -0.5)
    sc.collection.objects.link(sun)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = scale
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.engine = "CYCLES"
    sc.cycles.samples = 16
    sc.cycles.use_denoising = False
    sc.view_settings.view_transform = "Standard"
    sc.render.resolution_x = sc.render.resolution_y = size
    obj = None
    for i, (geo, pose) in enumerate(items):
        if obj:
            bpy.data.objects.remove(obj)
        me = bpy.data.meshes.new("x")
        me.from_pydata([(p[0], -p[2], p[1]) for p in posed(geo, pose)], [], np.array(geo["I"]).reshape(-1, 3).tolist())
        at = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        for k, (c, g) in enumerate(zip(geo["C"], geo["G"])):
            at.data[k].color = ((c[0] / 255) ** 2, (c[1] / 255) ** 2, (c[2] / 255) ** 2, 1 - g)
        me.materials.append(m)
        obj = bpy.data.objects.new("x", me)
        sc.collection.objects.link(obj)
        for tag, az, el in views:
            d = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
            cam.location = Vector((center[0], -center[2], center[1])) + d * 12
            cam.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
            sc.render.filepath = f"{path}-{i}-{tag}.png"
            bpy.ops.render.render(write_still=True)


# ───────── khối công trình ─────────


def block(bone, c, size, base, edge=None, bevel=0.02, rot=(0, 0, 0), taper=1.0, glow=0.0):
    """Hộp vát cạnh; taper < 1: đỉnh nhỏ hơn đáy"""
    edge = base * 1.22 if edge is None else edge
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        k = taper if v.co.y > 0 else 1
        v.co = Vector((v.co.x * size[0] * k, v.co.y * size[1], v.co.z * size[2] * k))
    big = set()
    if bevel:
        big = set(bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(bevel, min(size) * 0.3), segments=1, affect="EDGES", profile=0.5)["faces"])
    m = Matrix.Translation(c) @ Euler(rot, "XYZ").to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    bm.verts.index_update()
    v = [x.co.copy() for x in bm.verts]
    f = [[x.index for x in q.verts] for q in bm.faces]
    col = [np.clip(edge if q in big else base, 0, 1) for q in bm.faces]
    bm.free()
    p = closed(add(bone, "stone", v, f, col))
    p["glow"] = glow
    return p


def column(bone, at, rings, sides, color, smooth=0, glow=0.0, turn=0.0):
    """Khối tròn xoay đứng: rings = [(cao, bán kính)…]"""
    p = loft(bone, [(at[0], at[1] + y, at[2]) for y, _ in rings], [r for _, r in rings], sides, color, smooth=smooth, glow=glow, up=(math.sin(turn), 0, math.cos(turn)))
    return p


def lump(bone, c, radii, c0, c1, seed=1, seg=12, ring=8, amount=0.12):
    """Cụm lá / khói: cầu sần, chân tối c0, ngọn sáng c1"""
    rng = random.Random(seed)
    p = ball(bone, "stone", c, radii, c0, c0, seg, ring)
    mid = Vector(c)
    # hai cực là nhiều đỉnh trùng nhau: cùng một độ sần để không rách
    ks = {}
    for i, q in enumerate(p["v"]):
        key = (round(q.x, 4), round(q.y, 4), round(q.z, 4))
        k = ks.setdefault(key, 1 - amount / 2 + rng.random() * amount)
        p["v"][i] = mid + (q - mid) * k
    p["smooth"] = 80
    return paint(p, lambda q, n, _: c0 + (c1 - c0) * min(1, max(0, (q.y - c[1]) / radii[1] * 0.5 + 0.5)))


def cracked(bone, part, views, w, color, hot, up=(0, 1, 0)):
    """Vết nứt phát sáng trên một khối, đặt sẵn độ phát sáng cho save()"""
    n0 = len(parts)
    t = tree(part)
    for view, lines in views:
        u = up if abs(Vector(view).normalized().dot(Vector(up))) < 0.95 else (0, 0, 1)
        crack(bone, t, view, u, [(org, pts, w * k) for org, pts, k in lines], start=6.0)
    for p in parts[n0:]:
        if p["mesh"] == "lava":
            p["glow"] = 1.0
            p["c"] = [np.array(hot if p["c"][0][1] > 0.4 else color)] * len(p["c"])
            p["mesh"] = "stone"


def crystal(c, r, h, lo, hi, glow=0.75, tilt=(0, 0), sides=6, bone="root"):
    """Pha lê lục giác hai đầu nhọn, mỗi mặt một sắc"""
    up = Vector((tilt[0], 1, tilt[1])).normalized()
    c = Vector(c)
    p = loft(bone, [c - up * h, c - up * h * 0.45, c + up * h * 0.35, c + up * h], [0.01, r, r * 0.92, 0.01], sides, lo, smooth=0, glow=glow, up=(0, 0, 1))
    k = [0]

    def tone(q, n, _):
        k[0] += 1
        return mix(lo, hi, 0.5 + 0.5 * n.dot(Vector((-0.5, 0.6, 0.6)))) * (0.92 if k[0] % 2 else 1.08)

    return paint(p, tone)
