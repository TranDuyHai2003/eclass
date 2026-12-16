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
        vc, vn, vb = p.get("vc"), p.get("vn"), p.get("vb")  # riêng cho từng đỉnh: màu, pháp tuyến, khớp (khối nặn bằng Clay, soften)
        tone, flat = p.get("tone"), p["c"]  # tone(đỉnh, pháp tuyến, màu mặt) → màu: giữ mảng màu theo mặt nhưng có chuyển sắc
        for k, (f, col) in enumerate(zip(p["f"], p["c"])):
            if fn[k].length < 1e-10:
                continue
            u = fn[k].normalized()
            idx = []
            for i in f:
                n = sum((fn[j] for j in at[i] if fn[j].length > 1e-10 and fn[j].normalized().dot(u) > lim), Vector()) if lim < 2 else u
                n = n.normalized() if n.length > 1e-12 else u
                if vn:
                    n = vn[i]
                if vc:
                    col = vc[i]
                if tone:
                    col = tone(p["v"][i], n, flat[k])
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
                    J.append(vb[i] if vb else p["bone"])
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


# ───────── nặn khối mềm (GĐ nâng chất lượng nhân vật): trường khoảng cách, hoà khối, giảm mặt ─────────


def soften(p, fn=None, angle=180):
    """Tô màu theo ĐỈNH thay vì theo mặt: chuyển sắc mịn trên cả khối. fn(đỉnh, pháp tuyến, màu cũ) → màu; bỏ fn thì trung bình màu các mặt quanh đỉnh."""
    n = [Vector() for _ in p["v"]]
    c = [np.zeros(3) for _ in p["v"]]
    k = [0] * len(p["v"])
    for f, col in zip(p["f"], p["c"]):
        vs = [p["v"][i] for i in f]
        u = sum(((vs[i] - vs[0]).cross(vs[i + 1] - vs[0]) for i in range(1, len(vs) - 1)), Vector())
        for i in f:
            n[i] += u
            c[i] = c[i] + col
            k[i] += 1
    n = [x.normalized() if x.length > 1e-12 else Vector((0, 1, 0)) for x in n]
    c = [x / max(1, q) for x, q in zip(c, k)]
    p["vc"] = [np.clip(fn(v, m, q), 0, 1) for v, m, q in zip(p["v"], n, c)] if fn else c
    if angle >= 180:
        p["vn"] = n
    return p


def wash(y0, y1, low=0.62, high=1.12, top=0.14):
    """Bóng tự vẽ: chân khối tối và ngả lạnh, đỉnh sáng và ấm hơn một chút"""
    cool, warm = np.array([0.94, 0.95, 1.10]), np.array([1.05, 1.02, 0.97])

    def fn(V, N, col):
        k = np.clip((V[:, 1] - y0) / (y1 - y0), 0, 1)[:, None]
        k = k * k * (3 - 2 * k)
        up = N[:, 1:2]
        tone = low + (high - low) * k + top * up
        return col * tone * (cool + (warm - cool) * np.clip(0.5 * k + 0.5 * up, 0, 1))

    return fn


def ellipse(rx, ry, n=12, rot=0.0, cut=None, dx=0.0, dy=0.0):
    """Đường viền bầu dục; cut = (góc, mức): xén phẳng phía trên như mí mắt"""
    out = []
    for i in range(n):
        a = (i + 0.5) / n * math.tau
        x, y = math.cos(a) * rx, math.sin(a) * ry
        if cut:
            c, s = math.cos(cut[0]), math.sin(cut[0])
            over = (-x * s + y * c) - cut[1]
            if over > 0:
                x, y = x + s * over, y - c * over
        c, s = math.cos(rot), math.sin(rot)
        out.append((dx + x * c - y * s, dy + x * s + y * c))
    return out


def chisel(p, tone=None):
    """Đá đẽo: mặt lớn phẳng, cạnh vát bo sáng mềm. Pháp tuyến mỗi đỉnh lấy theo mặt rộng nhất quanh nó nên dải vát chuyển mượt giữa hai mặt."""
    best = [(0.0, Vector((0, 1, 0)))] * len(p["v"])
    for f in p["f"]:
        vs = [p["v"][i] for i in f]
        n = sum(((vs[i] - vs[0]).cross(vs[i + 1] - vs[0]) for i in range(1, len(vs) - 1)), Vector())
        for i in f:
            if n.length > best[i][0]:
                best[i] = (n.length, n.normalized())
    p["vn"] = [n for _, n in best]
    if tone:
        p["tone"] = tone
    return p


class Clay:
    """
    Đất nặn: cộng dồn các khối cơ bản thành MỘT bề mặt liền, chỗ giáp nhau tự bo tròn (k = độ hoà khối). Mỗi khối mang màu và khớp riêng; màu hoà theo,
    khớp lấy theo khối gần nhất nên da nối liền qua các khớp. mesh() dựng lưới, giảm còn đúng số tam giác rồi kéo đỉnh về sát bề mặt thật.
    """

    def __init__(self):
        self.ops = []
        self.tips = []  # ngọn chùm lông: giảm mặt hay làm cùn, dựng lưới xong kéo đỉnh gần nhất ra đúng ngọn

    def _op(self, fn, color, bone, k, kc, cut=False):
        self.ops.append((fn, color, bone, k, kc if kc is not None else max(k, 0.02), cut))
        return self

    @staticmethod
    def _frame(rot):
        return np.array(Euler(rot, "XYZ").to_matrix()) if any(rot) else None

    def ball(self, c, r, color, bone, k=0.05, rot=(0, 0, 0), kc=None, cut=False):
        """Khối bầu dục"""
        c, r, m = np.array(c, float), np.array(r if hasattr(r, "__len__") else (r, r, r), float), self._frame(rot)

        def fn(P):
            q = P - c
            if m is not None:
                q = q @ m
            a = np.linalg.norm(q / r, axis=1)
            b = np.linalg.norm(q / (r * r), axis=1)
            return np.where(b < 1e-9, -r.min(), a * (a - 1) / np.maximum(b, 1e-9)), None

        return self._op(fn, color, bone, k, kc, cut)

    def limb(self, path, radii, color, bone, k=0.05, flat=None, kc=None, c1=None, cut=False):
        """Ống nón bo tròn qua các điểm; flat = (hướng, hệ số < 1): dẹt theo hướng đó; c1: màu ở ngọn"""
        A = np.array([tuple(p) for p in path], float)
        R = np.array(radii, float)
        if flat:
            ax = np.array(Vector(flat[0]).normalized())
            o = A[0]
            stretch = lambda P: P + np.outer((P - o) @ ax, ax) * (1 / flat[1] - 1)
            A = stretch(A)
        L = np.concatenate([[0], np.cumsum(np.linalg.norm(A[1:] - A[:-1], axis=1))])

        def fn(P):
            Q = stretch(P) if flat else P
            best, at = None, None
            for i in range(len(A) - 1):
                ab = A[i + 1] - A[i]
                t = np.clip(((Q - A[i]) @ ab) / max(ab @ ab, 1e-12), 0, 1)
                d = np.linalg.norm(Q - A[i] - t[:, None] * ab, axis=1) - (R[i] + (R[i + 1] - R[i]) * t)
                w = (L[i] + t * (L[i + 1] - L[i])) / max(L[-1], 1e-9)
                if best is None:
                    best, at = d, w
                else:
                    at = np.where(d < best, w, at)
                    best = np.minimum(best, d)
            return best * (flat[1] if flat else 1), at

        col = color if c1 is None else (lambda P, t: color + (c1 - color) * t[:, None])
        return self._op(fn, col, bone, k, kc, cut)

    def tuft(self, a, b, w, c0, c1, bone, bend=(0, 0, 0), k=0.03, flat=None, kc=0.02):
        """Chùm lông to: gốc mập, thân cong, ngọn nhọn"""
        a, b = Vector(a), Vector(b)
        ramp = lambda P, t: c0 + (c1 - c0) * np.clip(t * 1.35 - 0.25, 0, 1)[:, None]
        self.limb([a, a.lerp(b, 0.5) + Vector(bend), b], [w, w * 0.72, 0.006], ramp, bone, k, flat, kc)
        self.tips.append((b, (b - a.lerp(b, 0.5) - Vector(bend)).normalized(), w))
        return self

    def stone(self, c, r, color, bone, n=16, seed=1, round=0.03, k=0.0, rot=(0, 0, 0), edge=None, jitter=0.25, floor=None, kc=None):
        """Tảng đá: giao của nhiều mặt phẳng, cạnh bo tròn `round`; edge = màu ở cạnh"""
        rng = random.Random(seed)
        c, r, m = np.array(c, float), np.array(r, float), self._frame(rot)
        N, D = [], []
        for i in range(n):
            y = max(-1, min(1, 1 - 2 * (i + 0.5) / n + rng.uniform(-jitter, jitter) * 0.5))
            a = i * 2.399963 + rng.uniform(-jitter, jitter)
            q = math.sqrt(max(0, 1 - y * y))
            d = np.array([math.cos(a) * q, y, math.sin(a) * q])
            no = d / r
            no = no / np.linalg.norm(no)
            N.append(no)
            D.append(float(no @ (d * r)) * rng.uniform(0.92, 1.0))
        N, D = np.array(N), np.array(D)

        def fn(P):
            q = P - c
            if m is not None:
                q = q @ m
            f = q @ N.T - D
            top = f.max(1)
            if floor is not None:
                f = np.concatenate([f, (floor - P[:, 1])[:, None]], 1)
                top = f.max(1)
            soft = top + round * np.log(np.exp((f - top[:, None]) / round).sum(1))
            # 1 ở cạnh (hai mặt gần bằng nhau), 0 giữa mặt
            s = np.sort(f, 1)
            return soft, np.clip(1 - (s[:, -1] - s[:, -2]) / (round * 2.2), 0, 1)

        col = color if edge is None else (lambda P, t: color + (edge - color) * t[:, None])
        return self._op(fn, col, bone, k, kc)

    def field(self, P, full=False):
        """Khoảng cách (âm = trong khối); full: kèm màu và chỉ số khối gần nhất"""
        P = np.asarray(P, float)
        d = col = own = None
        for j, (fn, color, bone, k, kc, cut) in enumerate(self.ops):
            e, t = fn(P)
            if full:
                c = color(P, t if t is not None else np.zeros(len(P))) if callable(color) else np.broadcast_to(color, (len(P), 3))
            if d is None:
                d = e
                if full:
                    col, own = np.array(c, float), np.zeros(len(P), int)
                continue
            if cut:
                # khoét: lấy phần không nằm trong khối này
                e = -e
                h = np.clip(0.5 - 0.5 * (d - e) / max(k, 1e-6), 0, 1)
                nd = d + (e - d) * h + k * h * (1 - h)
                if full:
                    h2 = np.clip(0.5 - 0.5 * (d - e) / kc, 0, 1)[:, None]
                    col = col + (c - col) * h2
                d = nd
                continue
            h = np.clip(0.5 + 0.5 * (d - e) / max(k, 1e-6), 0, 1)
            nd = d + (e - d) * h - k * h * (1 - h)
            if full:
                h2 = np.clip(0.5 + 0.5 * (d - e) / kc, 0, 1)[:, None]
                col = col + (c - col) * h2
                own = np.where(e < d, j, own)
            d = nd
        return (d, col, own) if full else d

    def grad(self, P, h=0.006):
        P = np.asarray(P, float)
        g = np.stack([self.field(P + h * np.eye(3)[i]) - self.field(P - h * np.eye(3)[i]) for i in range(3)], 1)
        return g / np.maximum(np.linalg.norm(g, axis=1), 1e-9)[:, None]

    def hit(self, o, d, far=3.0):
        """Điểm đầu tiên tia (o, d) chạm bề mặt, kèm pháp tuyến; None nếu trượt"""
        o, d, t = np.array(o, float), np.array(Vector(d).normalized()), 0.0
        for _ in range(160):
            e = float(self.field((o + d * t)[None])[0])
            if e < 0.0008:
                p = o + d * t
                return Vector(p), Vector(self.grad(p[None], 0.012)[0])
            t += max(e * 0.7, 0.0006)
            if t > far:
                return None
        return None

    def patch(self, bone, org, pts, view, color, lift=0.006, glow=0.0, up=(0, 1, 0), dome=0.0, c1=None, rings=1):
        """Miếng dán ôm sát bề mặt (mắt, mũi, vết nứt): pts = [(u, v)…] quanh org, nhìn từ hướng `view`; dome = phồng giữa; c1: màu ở tâm"""
        view = Vector(view).normalized()
        right = Vector(up).cross(view).normalized()
        top = view.cross(right)
        org = Vector(org)
        mu, mv = sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)
        v, vn, vc, f = [], [], [], []

        def put(u, w, k):
            h = self.hit(org + right * u + top * w + view * 1.2, -view)
            if h is None:
                return False
            n = (h[1] + view * 0.35).normalized()
            v.append(h[0] + n * (lift + dome * (1 - k * k)))
            vn.append(n)
            vc.append(np.array(color if c1 is None else color + (c1 - color) * (1 - k)))
            return True

        n = len(pts)
        if not put(mu, mv, 0):
            return None
        for r in range(1, rings + 1):
            k = r / rings
            for (a, b) in pts:
                if not put(mu + (a - mu) * k, mv + (b - mv) * k, k):
                    return None
        for i in range(n):
            j = (i + 1) % n
            f.append([0, 1 + i, 1 + j])
            for r in range(rings - 1):
                a = 1 + r * n
                f.append([a + i, a + n + i, a + n + j, a + j])
        a, b, c = (v[i] for i in f[0])
        if (b - a).cross(c - a).dot(view) < 0:
            f = [q[::-1] for q in f]
        p = add(bone, "stone", v, f, [color] * len(f))
        p.update(glow=glow, vn=vn, vc=vc, clay=True)
        return p

    def mesh(self, tris, voxel=0.016, shade=None, edge=0.0, cavity=0.0, pad=0.05, mirrored=False):
        """Dựng lưới. shade(đỉnh [n,3], pháp tuyến [n,3], màu) → màu; edge / cavity: sáng thêm ở chỗ lồi, tối thêm ở kẽ lõm"""
        # khung bao: dò thô trước cho nhanh
        G = np.stack(np.meshgrid(*[np.arange(-1.9, 1.9, 0.06), np.arange(-0.1, 2.6, 0.06), np.arange(-1.9, 1.9, 0.06)], indexing="ij"), -1).reshape(-1, 3)
        near = G[self.field(G) < 0.07]
        lo, hi = near.min(0) - 0.06 - pad, near.max(0) + 0.06 + pad
        ax = [np.arange(lo[i], hi[i] + voxel, voxel) for i in range(3)]
        if mirrored:
            m = int(np.ceil(max(abs(lo[0]), abs(hi[0])) / voxel))
            ax[0] = (np.arange(-m, m + 1)) * voxel
        n = [len(a) for a in ax]
        P = np.stack(np.meshgrid(*ax, indexing="ij"), -1).reshape(-1, 3)
        F = np.concatenate([self.field(P[i : i + 200000]) for i in range(0, len(P), 200000)]).reshape(n)
        S = F < 0
        # lưới bề mặt (surface nets): mỗi ô có đổi dấu một đỉnh, mỗi cạnh đổi dấu một mặt tứ giác
        C = np.zeros([x - 1 for x in n], int)
        corner = [S[i : n[0] - 1 + i, j : n[1] - 1 + j, k : n[2] - 1 + k] for i in (0, 1) for j in (0, 1) for k in (0, 1)]
        cnt = sum(c.astype(int) for c in corner)
        live = (cnt > 0) & (cnt < 8)
        C[live] = np.arange(live.sum()) + 1
        at = np.argwhere(live)
        V = np.array([ax[i][at[:, i]] + voxel / 2 for i in range(3)]).T
        quads = []
        for i in range(3):
            j, k = (i + 1) % 3, (i + 2) % 3
            s0 = np.take(S, range(n[i] - 1), i)
            s1 = np.take(S, range(1, n[i]), i)
            e = np.argwhere(s0 != s1)
            e = e[(e[:, j] > 0) & (e[:, k] > 0) & (e[:, j] < n[j] - 1) & (e[:, k] < n[k] - 1)]
            inside = s0[tuple(e.T)]
            uj, uk = np.eye(3, dtype=int)[j], np.eye(3, dtype=int)[k]
            q = np.stack([C[tuple((e - a * uj - b * uk).T)] - 1 for a, b in ((1, 1), (0, 1), (0, 0), (1, 0))], 1)
            q[~inside] = q[~inside][:, ::-1]
            quads.append(q)
        Q = np.concatenate(quads)

        def settle(V, steps, cap):
            for _ in range(steps):
                d = self.field(V)
                V = V - self.grad(V) * np.clip(d, -cap, cap)[:, None]
            return V

        V = settle(V, 4, voxel)
        me = bpy.data.meshes.new("clay")
        me.from_pydata(V.tolist(), [], Q.tolist())
        me.validate()

        def thin(sym):
            ob = bpy.data.objects.new("clay", me)
            bpy.context.scene.collection.objects.link(ob)
            mod = ob.modifiers.new("d", "DECIMATE")
            mod.ratio = min(1.0, tris / (2 * len(Q)))
            mod.use_collapse_triangulate = True
            if sym:
                mod.use_symmetry = True
                mod.symmetry_axis = "X"
            got = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
            V0 = np.array([v.co[:] for v in got.vertices])
            T = np.array([list(p.vertices) for p in got.polygons])
            bpy.data.objects.remove(ob)
            V = settle(V0, 2, voxel * 0.6)
            # kéo về bề mặt có thể làm vài mặt gấp ngược (viền đen trong game): trả các đỉnh đó về chỗ cũ, không hết thì dời về giữa các đỉnh kề
            best = None
            for k in range(10):
                N = self.grad(V, 0.010)
                n = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
                bad = T[np.einsum("ij,ij->i", n, N[T].sum(1)) < 0]
                if best is None or len(bad) < best[3]:
                    best = (V.copy(), T, N, len(bad))
                if not len(bad):
                    break
                for i in np.unique(bad):
                    if k < 2:
                        V[i] = V0[i]
                    else:
                        ring = np.unique(T[(T == i).any(1)])
                        V[i] = V[i] * 0.5 + V[ring].mean(0) * 0.5
            return best

        V, T, N, bad = thin(mirrored)
        if bad and mirrored:
            alt = thin(False)
            if alt[3] < bad:
                V, T, N, bad = alt
        if bad:
            print(f"   còn {bad} mặt gấp ngược")
        faces = T.tolist()
        bpy.data.meshes.remove(me)
        taken = set()
        for tip, d, w in self.tips:
            gap = np.linalg.norm(V - np.array(tip), axis=1)
            for i in np.argsort(gap)[:6]:
                if gap[i] < w * 1.3 and i not in taken and N[i] @ np.array(d) > -0.2:
                    V[i] = tip
                    N[i] = np.array((Vector(N[i]) * 0.6 + d).normalized())
                    taken.add(i)
                    break
        _, col, own = self.field(V, True)
        if edge or cavity:
            # độ lồi: mặt cong ra thì khoảng cách quanh đó dương
            a = np.cross(N, np.where(np.abs(N[:, 1:2]) < 0.9, [[0.0, 1.0, 0.0]], [[1.0, 0.0, 0.0]]))
            a /= np.linalg.norm(a, axis=1)[:, None]
            b = np.cross(N, a)
            h = 0.035
            bend = sum(self.field(V + h * (a * math.cos(w) + b * math.sin(w))) for w in np.arange(6) / 6 * math.tau) / 6 / h
            col = col * (1 + edge * np.clip(bend * 2.2, 0, 1) - cavity * np.clip(-bend * 2.2, 0, 1))[:, None]
        if shade:
            col = shade(V, N, col)
        bones = [self.ops[j][2] for j in own]
        bones = [b(Vector(v)) if callable(b) else b for b, v in zip(bones, V)]
        p = add(bones[0], "stone", V.tolist(), faces, [np.zeros(3)] * len(faces))
        p.update(vc=list(np.clip(col, 0, 1)), vn=[Vector(x) for x in N], vb=bones, glow=0.0, clay=True)
        return p
