"""
Đạo cụ cảnh quan của Quần đảo Mạch Nguồn (Giai đoạn 1 — cảnh quan; docs/ai-reviews/factory-map/PLAN.md).
Thiết kế gốc, dựng hoàn toàn bằng bpy / bmesh (không asset ngoài, không công cụ sinh 3D), dùng lại bộ dựng của
scripts/factory-models.py (MB, Model, AO đỉnh, pháp tuyến, LOD1, xuất glTF, manifest) — cùng quy ước:
  - 1 ô = 1 đơn vị, pivot gốc = tâm đáy, +X = hướng "trước"; màu đỉnh RGB + alpha = vai trò (đổi đảo theo vai trò);
  - LOD1 = MỘT lưới `<id>_LOD1` tư thế nghỉ; lá alpha-cut dùng tex/leaf_atlas.webp (lá `kind: leaf`);
  - bộ phận lay gió: pivot tên `sway` (lá cây / cờ) — renderer (components/world/factory/dressPlan.ts) uốn theo độ cao.
Chạy:
    blender -b --factory-startup -P scripts/factory-props.py -- --export --meshopt
Kết quả: public/world/factory/factory_props.glb + mục "props" trong models.json (files.props + models.<id>, family "props").
Không đụng factory_machines.glb / factory_infra.glb.
"""
import json
import math
import os
import random
import runpy
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
# nạp bộ dựng (không chạy main của script gốc)
L = runpy.run_path(os.path.join(HERE, "factory-models.py"), run_name="fp1lib")
# run_path trả BẢN SAO globals → gán biến toàn cục (OUT_DIR…) phải qua globals thật của các hàm
G = L["manifest"].__globals__
model, PAL, MODELS = L["model"], L["PAL"], L["MODELS"]
Vector, Euler = L["Vector"], L["Euler"]
xf, colour = L["xf"], L["colour"]
LEAF = L["LEAF_CELLS"]
TAU = math.tau

# màu thêm cho đạo cụ (vai trò "fixed" giữ nguyên ở mọi đảo trừ khi ghi khác)
PAL.update({
    "iron": ("#2F343B", "fixed"),
    "ironLt": ("#4A525B", "fixed"),
    "rope": ("#CDBB93", "fixed"),
    "net": ("#4E5A48", "fixed"),
    "float": ("#E07A3F", "fixed"),
    "tarp": ("#4E8277", "housing"),
    "tarpDk": ("#3B665D", "housing"),
    "slate": ("#4C5560", "fixed"),
    "slateLt": ("#66717C", "fixed"),
    "plank": ("#9C7A5A", "wood"),
    "trunk": ("#6E5442", "fixed"),
    "concrete": ("#B9B2A2", "fixed"),
    "flagA": ("#D2573B", "fixed"),
    "lensDk": ("#1E2A33", "fixed"),
    "yellow": ("#E9B85D", "fixed"),
})

PROPS = []


def prop(mid, size, budget, label):
    PROPS.append(mid)
    return model(mid, size, budget, "infra", label)


def leaf_card(lf, x, y, z, a, w, h, cell, lean=0.0, tilt=0.0):
    """thẻ lá đứng (alpha-cut): gốc tại (x, y, z), rộng w, cao h, quay a quanh trục đứng, ngả lean theo hướng nhìn"""
    ca, sa = math.cos(a) * w / 2, math.sin(a) * w / 2
    nx, ny = -math.sin(a) * tilt, math.cos(a) * tilt
    lf.quad_uv([(x - ca, y - sa, z), (x + ca, y + sa, z), (x + ca + lean + nx, y + sa + ny, z + h),
                (x - ca + lean + nx, y - sa + ny, z + h)], LEAF[cell])


# ═════════════════════════ Bến Bình Lưu ═════════════════════════
@prop("harbourCrane", (2.6, 2.6, 4.4), (1100, 420), "Cẩu Cổng Bến")
def build_crane(m):
    """cẩu cổng trên bệ cọc (đặt ngoài nước, mép Bắc): bệ đá + 4 cọc, cổng 4 chân thép sơn xanh có giằng chéo, mâm xoay,
    nhà máy kem mái xanh, cabin kính, cần nâng nghiêng có thanh giằng, đối trọng bê tông, móc treo có dải vàng"""
    b = m.part()
    # bệ + cọc (chìm dưới nước)
    b.box((2.5, 2.5, 0.32), (0, 0, -0.16), "concrete", bevel=0.04, bev="upper")
    b.box((2.56, 2.56, 0.06), (0, 0, -0.03), "stoneLt", bevel=0.02, bev="top")
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.cyl(0.13, 0.13, 1.0, (sx * 1.05, sy * 1.05, -0.8), "woodDk", segs=8, bevel=0.0, caps=False)
    # chân cổng (nghiêng vào trong), ray chân
    top = 1.75
    for sx in (-1, 1):
        b.box((0.36, 2.3, 0.14), (sx * 0.85, 0, 0.07), "ironLt", bevel=0.02)
        for sy in (-1, 1):
            p0 = Vector((sx * 0.85, sy * 0.95, 0.12))
            p1 = Vector((sx * 0.5, sy * 0.5, top))
            b.sweep([p0, p1], [(-0.07, -0.07), (0.07, -0.07), (0.07, 0.07), (-0.07, 0.07)], "housing", side=(1, 0, 0))
        # giằng chéo mặt bên
        b.sweep([(sx * 0.8, -0.85, 0.4), (sx * 0.56, 0.5, top - 0.15)], [(-0.03, -0.03), (0.03, -0.03), (0.03, 0.03), (-0.03, 0.03)],
                "housingDk", side=(1, 0, 0), detail=True)
        b.sweep([(sx * 0.8, 0.85, 0.4), (sx * 0.56, -0.5, top - 0.15)], [(-0.03, -0.03), (0.03, -0.03), (0.03, 0.03), (-0.03, 0.03)],
                "housingDk", side=(1, 0, 0), detail=True)
    b.box((1.25, 1.25, 0.2), (0, 0, top + 0.05), "housing", bevel=0.03)
    b.box((1.3, 0.1, 0.05), (0, 0.6, top + 0.17), "stripe", bevel=0.0, bev="none")
    b.box((1.3, 0.1, 0.05), (0, -0.6, top + 0.17), "stripe", bevel=0.0, bev="none")
    # mâm xoay + nhà máy
    b.cyl(0.62, 0.66, 0.14, (0, 0, top + 0.22), "iron", segs=16, bevel=0.02)
    b.box((1.3, 0.95, 0.62), (-0.15, 0, top + 0.6), "cream", bevel=0.04)
    b.box((1.38, 1.03, 0.08), (-0.15, 0, top + 0.95), "housing", bevel=0.03, bev="top")
    b.box((0.02, 0.7, 0.14), (0.505, 0, top + 0.7), "glass", bevel=0.0, bev="none", drop=("-x",))
    b.box((0.9, 0.02, 0.12), (-0.2, -0.48, top + 0.66), "housingDk", bevel=0.0, bev="none", detail=True)
    # cabin kính phía trước
    b.box((0.46, 0.44, 0.46), (0.62, -0.3, top + 0.55), "cream", bevel=0.03)
    b.box((0.02, 0.36, 0.22), (0.855, -0.3, top + 0.62), "glass", bevel=0.0, bev="none", drop=("-x",))
    b.box((0.5, 0.48, 0.05), (0.62, -0.3, top + 0.8), "housingDk", bevel=0.02, bev="top")
    # đối trọng
    b.box((0.55, 0.85, 0.5), (-1.0, 0, top + 0.52), "concrete", bevel=0.04)
    b.box((0.57, 0.87, 0.06), (-1.0, 0, top + 0.6), "stripe", bevel=0.0, bev="none")
    # cột chữ A + cần nâng
    a_top = Vector((-0.35, 0, top + 1.75))
    for sy in (-1, 1):
        b.sweep([(-0.6, sy * 0.32, top + 0.95), a_top], [(-0.04, -0.04), (0.04, -0.04), (0.04, 0.04), (-0.04, 0.04)], "housingDk",
                side=(0, 1, 0))
    root = Vector((0.45, 0, top + 0.9))
    tip = Vector((2.55, 0, top + 2.35))
    for sy in (-1, 1):
        b.sweep([root + Vector((0, sy * 0.13, 0)), tip + Vector((0, sy * 0.03, 0))], [(-0.04, -0.04), (0.04, -0.04), (0.04, 0.04), (-0.04, 0.04)],
                "housing", side=(0, 1, 0))
    # nan giằng của cần (răng cưa)
    n = 5
    for i in range(n):
        t0, t1 = i / n, (i + 0.5) / n
        p0 = root.lerp(tip, t0)
        p1 = root.lerp(tip, t1) + Vector((0, 0, 0.0))
        b.sweep([p0 + Vector((0, 0.1 * (1 - t0) + 0.02, 0)), p1 + Vector((0, -0.1 * (1 - t1) - 0.02, 0))], [(-0.018, -0.018), (0.018, -0.018), (0.018, 0.018), (-0.018, 0.018)],
                "cream", side=(0, 0, 1), detail=True)
    b.box((0.2, 0.16, 0.14), (tip.x + 0.02, 0, tip.z), "cream", bevel=0.02)
    b.box((0.06, 0.18, 0.05), (tip.x + 0.1, 0, tip.z + 0.03), "verm", bevel=0.0, bev="none")
    # dây giằng đỉnh A → mũi cần, dây treo + móc
    b.sweep([a_top, tip + Vector((-0.05, 0, 0.06))], [(-0.012, 0), (0.0, 0.012), (0.012, 0), (0.0, -0.012)], "iron", side=(0, 1, 0), rnd=True)
    hook_top = tip + Vector((0.05, 0, -0.05))
    hook = Vector((tip.x + 0.05, 0, top + 0.55))
    b.sweep([hook_top, hook], [(-0.008, 0), (0.0, 0.008), (0.008, 0), (0.0, -0.008)], "iron", side=(0, 1, 0), rnd=True)
    b.box((0.16, 0.12, 0.16), (hook.x, 0, hook.z - 0.08), "stripe", bevel=0.02)
    b.box((0.17, 0.13, 0.04), (hook.x, 0, hook.z - 0.02), "iron", bevel=0.0, bev="none")
    # đèn đỉnh cần (ấm)
    L["status_lamp"](m, (tip.x - 0.05, 0, tip.z + 0.08), r=0.05, collar="iron")
    m.notes.append("cẩu cổng trên bệ cọc; đặt ngoài nước sát bờ; mặt bệ ở y = 0 (đặt ngang mặt bãi), cọc chìm tới −1,3")


@prop("bollard", (0.36, 0.36, 0.42), (360, 100), "Cọc Bích Neo")
def build_bollard(m):
    b = m.part()
    b.box((0.36, 0.36, 0.05), (0, 0, 0.025), "concrete", bevel=0.015)
    b.lathe([(0.15, 0.05), (0.15, 0.08), (0.095, 0.11), (0.085, 0.26), (0.13, 0.31), (0.13, 0.36), (0.09, 0.4), (0.0, 0.41)],
            (0, 0, 0), "iron", segs=12, cap_bot=False, row_keys={4: "ironLt", 5: "ironLt"})
    b.lathe([(0.088, 0.335), (0.132, 0.34), (0.132, 0.355), (0.088, 0.36)], (0, 0, 0), "yellow", segs=12, cap_bot=False, cap_top=False, detail=True)
    ring = [(0.115 * math.cos(TAU * i / 8), 0.115 * math.sin(TAU * i / 8), 0.2 + 0.02 * math.sin(TAU * i / 4)) for i in range(8)]
    b.sweep(ring, L["circ"](0.022, 4), "rope", side=(0, 0, 1), closed_path=True, rnd=True)
    b.sweep([(0.1, 0.0, 0.19), (0.18, 0.06, 0.06), (0.21, 0.1, 0.02)], L["circ"](0.02, 4), "rope", side=(0, 0, 1), rnd=True, detail=True)


@prop("crateStack", (1.3, 1.0, 1.0), (760, 190), "Chồng Kiện Bến")
def build_crates(m):
    """pallet + kiện gỗ ngấm nước (nẹp sáng), két gốm kem đai xanh, một khối hàng phủ bạt buộc dây"""
    b = m.part()
    rnd = random.Random(5)
    b.box((1.2, 0.9, 0.08), (0, 0, 0.04), "woodDk", bevel=0.01)
    for i, (x, y, z, s, k) in enumerate(((-0.3, -0.2, 0.08, 0.42, "wood"), (0.14, -0.22, 0.08, 0.4, "cream"), (-0.3, 0.22, 0.08, 0.4, "wood"),
                                         (-0.28, -0.0, 0.5, 0.4, "cream"))):
        r = rnd.uniform(-0.08, 0.08)
        b.box((s, s, s * 0.92), (x, y, z + s * 0.46), k, bevel=0.02, rot=(0, 0, r))
        if k == "wood":
            for dz in (0.1, 0.28):
                b.box((s + 0.01, s + 0.01, 0.035), (x, y, z + dz), "woodLt", bevel=0.0, bev="none", rot=(0, 0, r), detail=True)
        else:
            b.box((s + 0.012, s + 0.012, 0.05), (x, y, z + s * 0.6), "housing", bevel=0.0, bev="none", rot=(0, 0, r))
    # khối phủ bạt
    b.box((0.46, 0.44, 0.38), (0.3, 0.22, 0.27), "tarp", bevel=0.06, taper=(0.9, 0.9))
    b.box((0.47, 0.03, 0.39), (0.3, 0.22, 0.272), "rope", bevel=0.0, bev="none", detail=True)
    b.box((0.03, 0.45, 0.39), (0.3, 0.22, 0.272), "rope", bevel=0.0, bev="none", detail=True)


@prop("netRack", (1.7, 0.6, 1.2), (620, 150), "Giàn Phơi Lưới")
def build_net(m):
    """hai cọc gỗ + xà, lưới chùng bằng sợi dọc / ngang thưa (nhìn xuyên được), phao cam dọc mép dưới, một cuộn lưới dưới chân"""
    b = m.part()
    for x in (-0.75, 0.75):
        b.cyl(0.05, 0.045, 1.15, (x, 0, 0.575), "wood", segs=6, bevel=0.01)
    b.cyl(0.035, 0.035, 1.62, (0, 0, 1.08), "woodLt", segs=6, axis="x", bevel=0.0)
    # lưới chùng: các sợi dọc / ngang mảnh (nhìn xuyên qua được — không thành "tấm bảng"), sợi ngang võng giữa hai cọc
    def sag(u, j):
        return 1.02 - 0.26 * j - 0.12 * math.sin(math.pi * u) * (0.4 + 0.3 * j)
    prof = L["circ"](0.018, 3)
    for j in range(4):
        pts = [(-0.72 + 1.44 * i / 6, 0.03 * math.sin(i * 1.3 + j), sag(i / 6, j)) for i in range(7)]
        b.sweep(pts, prof, "net", side=(0, 0, 1), rnd=True, detail=(j % 2 == 1))
    for i in range(7):
        u = i / 6
        x = -0.72 + 1.44 * u
        b.sweep([(x, 0.03 * math.sin(i * 1.3), sag(u, 0)), (x, 0.03 * math.sin(i * 1.3 + 3), sag(u, 3) - 0.04)], prof, "net",
                side=(1, 0, 0), rnd=True, detail=(i % 2 == 1))
    for i in range(1, 6, 2):
        u = i / 6
        b.cyl(0.045, 0.045, 0.07, (-0.72 + 1.44 * u, 0.0, sag(u, 3) - 0.06), "float", segs=6, bevel=0.0)
    b.cyl(0.16, 0.16, 0.22, (0.35, 0.18, 0.08), "net", segs=8, axis="x", bevel=0.03)


@prop("harbourLamp", (0.4, 0.4, 1.75), (320, 80), "Đèn Bến")
def build_lamp(m):
    b = m.part()
    b.box((0.26, 0.26, 0.08), (0, 0, 0.04), "concrete", bevel=0.015)
    b.cyl(0.045, 0.035, 1.45, (0, 0, 0.8), "housingDk", segs=8, bevel=0.0)
    b.sweep([(0, 0, 1.45), (0.12, 0, 1.6), (0.24, 0, 1.6)], L["circ"](0.022, 4), "housingDk", side=(0, 1, 0), rnd=True)
    b.cyl(0.09, 0.06, 0.08, (0.24, 0, 1.58), "housing", segs=8, bevel=0.01)
    L["status_lamp"](m, (0.24, 0, 1.47), r=0.06, collar="cream")


@prop("fishBoat", (2.0, 0.8, 1.0), (900, 220), "Thuyền Đánh Cá")
def build_boat(m):
    """thuyền gỗ đáy bằng: thân gỗ ngấm nước sơn viền xanh, mạn kem, ca-bin nhỏ mái xanh, cột đèn, chồng lưới + phao"""
    b = m.part()
    bm = b.bm
    xs = [-0.92, -0.7, -0.3, 0.2, 0.6, 0.86, 1.0]
    half = [0.26, 0.34, 0.38, 0.37, 0.28, 0.13, 0.025]
    deck = 0.34
    keel = [0.06, 0.0, -0.04, -0.04, 0.0, 0.08, 0.2]
    secs = []
    for x, w, k in zip(xs, half, keel):
        secs.append([bm.verts.new((x, -w, deck)), bm.verts.new((x, -w * 0.72, k + 0.06)), bm.verts.new((x, 0.0, k)),
                     bm.verts.new((x, w * 0.72, k + 0.06)), bm.verts.new((x, w, deck))])
    for i in range(len(secs) - 1):
        a, c = secs[i], secs[i + 1]
        for k in range(4):
            bm.faces.new([a[k], a[k + 1], c[k + 1], c[k]])
    bm.faces.new([secs[0][4], secs[0][3], secs[0][2], secs[0][1], secs[0][0]])
    b._finish("woodDk", (), None)
    # mạn (dải kem) + boong
    for i in range(len(xs) - 1):
        for sgn in (-1, 1):
            p0 = Vector((xs[i], sgn * half[i], deck))
            p1 = Vector((xs[i + 1], sgn * half[i + 1], deck))
            b.sweep([p0, p1], [(-0.02, -0.04), (0.02, -0.04), (0.02, 0.03), (-0.02, 0.03)], "housing", side=(0, 0, 1))
    b.prism([(x, -w * 0.97) for x, w in zip(xs, half)] + [(x, w * 0.97) for x, w in reversed(list(zip(xs, half)))][1:], deck - 0.04, deck - 0.01,
            "plank", bevel=0.0)
    # ca-bin
    b.box((0.5, 0.46, 0.4), (-0.4, 0, deck + 0.2), "cream", bevel=0.03)
    b.box((0.58, 0.54, 0.06), (-0.4, 0, deck + 0.43), "housing", bevel=0.02, bev="top")
    b.box((0.02, 0.32, 0.12), (-0.145, 0, deck + 0.28), "glass", bevel=0.0, bev="none", drop=("-x",))
    b.cyl(0.018, 0.018, 0.55, (-0.55, 0.12, deck + 0.7), "iron", segs=5, bevel=0.0)
    L["status_lamp"](m, (-0.55, 0.12, deck + 0.98), r=0.035, collar="iron")
    # lưới + phao trên boong
    b.box((0.34, 0.3, 0.12), (0.35, 0.02, deck + 0.05), "net", bevel=0.05)
    for (x, y) in ((0.25, -0.16), (0.45, 0.16), (0.55, -0.1)):
        b.cyl(0.04, 0.04, 0.06, (x, y, deck + 0.08), "float", segs=6, bevel=0.0)


# ═════════════════════════ Eo Bậc Đá ═════════════════════════
@prop("cableReel", (0.85, 0.6, 0.85), (520, 130), "Ru-lô Cáp")
def build_reel(m):
    """ru-lô gỗ đứng cạnh: hai đĩa gỗ nẹp sắt, trống quấn cáp tối (gờ vòng), đầu cáp thả xuống đất, chèn gỗ"""
    b = m.part()
    R, w = 0.4, 0.42
    for sy in (-1, 1):
        b.cyl(R, R, 0.05, (0, sy * w / 2, R), "plank", segs=14, axis="y", bevel=0.012)
        b.cyl(R * 0.55, R * 0.55, 0.055, (0, sy * w / 2, R), "woodDk", segs=10, axis="y", bevel=0.0, detail=True)
    prof = []
    for i in range(7):
        prof.append((0.27 + (0.012 if i % 2 else 0.0), -w / 2 + 0.03 + (w - 0.06) * i / 6))
    b.lathe([(r, z) for r, z in prof], (0, 0, R), "rubber", segs=14, axis="y", cap_top=False, cap_bot=False)
    b.sweep([(0.2, -0.05, R - 0.18), (0.32, -0.08, 0.1), (0.5, -0.02, 0.02), (0.62, 0.1, 0.02)], L["circ"](0.022, 4), "rubber",
            side=(0, 0, 1), rnd=True)
    for sx in (-1, 1):
        b.box((0.12, 0.5, 0.08), (sx * 0.3, 0, 0.04), "woodDk", bevel=0.01, taper=(0.6, 1.0))


@prop("surveyTripod", (0.6, 0.6, 1.05), (300, 80), "Chân Máy Trắc Địa")
def build_tripod(m):
    b = m.part()
    head = Vector((0, 0, 0.78))
    for i in range(3):
        a = TAU * i / 3 + 0.3
        foot = Vector((0.28 * math.cos(a), 0.28 * math.sin(a), 0.0))
        b.sweep([foot, head], [(-0.018, -0.018), (0.018, -0.018), (0.018, 0.018), (-0.018, 0.018)], "yellow" if i == 0 else "woodLt",
                side=(0, 0, 1))
    b.cyl(0.07, 0.08, 0.05, (0, 0, 0.8), "iron", segs=8, bevel=0.01)
    b.box((0.16, 0.12, 0.14), (0, 0, 0.9), "yellow", bevel=0.02)
    b.cyl(0.035, 0.03, 0.16, (0.12, 0, 0.92), "lensDk", segs=8, axis="x", bevel=0.005)
    b.box((0.04, 0.1, 0.03), (-0.06, 0, 0.985), "iron", bevel=0.0, bev="none", detail=True)


@prop("windFlag", (0.4, 0.4, 1.9), (220, 60), "Cờ Đo Gió")
def build_flag(m):
    """cột thép mảnh trên đế đá + cờ đuôi nheo hai màu (bộ phận `sway` — renderer cho lay theo gió)"""
    b = m.part()
    b.box((0.24, 0.24, 0.12), (0, 0, 0.06), "stoneDk", bevel=0.02)
    b.cyl(0.025, 0.02, 1.75, (0, 0, 0.98), "steelLt", segs=6, bevel=0.0)
    b.cyl(0.04, 0.04, 0.04, (0, 0, 1.86), "verm", segs=6, bevel=0.0)
    m.pivot("sway", (0.02, 0, 1.6))
    f = m.part("sway_m", "sway")
    if m.lod > 0:
        f.prism([(0.02, 0.0), (0.62, 0.1), (0.02, 0.24)], -0.006, 0.006, "flagA", frame=L["frame_xz"]((0, 0, 1.5)), bevel=0.0)
    else:
        f.prism([(0.02, 0.0), (0.34, 0.06), (0.34, 0.18), (0.02, 0.24)], -0.006, 0.006, "flagA", frame=L["frame_xz"]((0, 0, 1.5)), bevel=0.0)
        f.prism([(0.34, 0.06), (0.64, 0.115), (0.34, 0.18)], -0.006, 0.006, "cream", frame=L["frame_xz"]((0, 0, 1.5)), bevel=0.0)


@prop("insulatorStack", (0.95, 0.75, 0.75), (1000, 200), "Kiện Sứ Cách Điện")
def build_insulators(m):
    """pallet gỗ + 2 × 3 chồng bát sứ cách điện (gờ tròn bóng) + một bát nằm nghiêng + khung chèn"""
    b = m.part()
    b.box((0.9, 0.68, 0.08), (0, 0, 0.04), "woodDk", bevel=0.01)
    prof = []
    z = 0.0
    for k in range(3):
        prof += [(0.04, z), (0.11, z + 0.02), (0.11, z + 0.045), (0.05, z + 0.07)]
        z += 0.09
    prof.append((0.0, z))
    for ix in range(2):
        for iy in range(2):
            b.lathe(prof, (-0.2 + ix * 0.27 + iy * 0.05, -0.15 + iy * 0.3, 0.08), "ceramic", segs=8, cap_bot=False)
    b.lathe(prof[:8] + [(0.0, 0.18)], (0.3, -0.05, 0.19), "ceramic", segs=8, cap_bot=False, rot=(math.pi / 2, 0, 1.2))
    for sx in (-1, 1):
        b.box((0.03, 0.7, 0.42), (sx * 0.44, 0, 0.29), "plank", bevel=0.005, detail=True)


@prop("hut", (1.7, 1.4, 1.6), (900, 220), "Lán Trực Trạm")
def build_hut(m):
    """lán trực: chân đá basalt, vách ván kem, mái dốc hai phía lợp đá phiến, cửa tối + bậc, cửa sổ kính, ống khói đá,
    đèn cửa ấm, thùng nước"""
    b = m.part()
    b.box((1.5, 1.15, 0.22), (0, 0, 0.11), "stoneDk", bevel=0.03)
    b.box((1.4, 1.05, 0.72), (0, 0, 0.58), "cream", bevel=0.02)
    for dz in (0.38, 0.58, 0.78):
        b.box((1.41, 1.06, 0.012), (0, 0, dz), "creamDk", bevel=0.0, bev="none", detail=True)
    # đầu hồi tam giác (hai phía ±X)
    gable = [(-0.55, 0.0), (0.55, 0.0), (0.0, 0.42)]
    for sx in (-1, 1):
        b.prism(gable, -0.01, 0.01, "cream", frame=L["frame_yz"]((sx * 0.69, 0, 0.94)), bevel=0.0)
    # mái
    for sy in (-1, 1):
        b.box((1.62, 0.72, 0.06), (0, sy * 0.3, 1.16), "slate", bevel=0.015, rot=(sy * -0.63, 0, 0))
    b.box((1.66, 0.08, 0.08), (0, 0, 1.38), "slateLt", bevel=0.02)
    # cửa + bậc, cửa sổ
    b.box((0.02, 0.32, 0.52), (0.705, -0.2, 0.48), "woodDk", bevel=0.0, bev="none", drop=("-x",))
    b.box((0.18, 0.4, 0.08), (0.8, -0.2, 0.04), "stone", bevel=0.01)
    b.box((0.02, 0.26, 0.2), (0.705, 0.27, 0.62), "glass", bevel=0.0, bev="none", drop=("-x",))
    b.box((0.03, 0.3, 0.03), (0.715, 0.27, 0.51), "woodDk", bevel=0.0, bev="none", detail=True)
    # ống khói
    b.box((0.18, 0.18, 0.5), (-0.45, 0.28, 1.35), "stone", bevel=0.02)
    b.box((0.22, 0.22, 0.04), (-0.45, 0.28, 1.61), "stoneDk", bevel=0.0, bev="none")
    L["status_lamp"](m, (0.74, 0.05, 0.86), r=0.035, collar="iron")
    b.cyl(0.13, 0.12, 0.26, (0.55, 0.62, 0.13), "plank", segs=8, bevel=0.01)


# ═════════════════════════ chung: cây / bụi ═════════════════════════
# ═════════════════════════ cây / bụi / đá / lan can (A1 · mỹ thuật Endfield) ═════════════════════════
# Tán LƯỚI kiểu anime (cụm "bông" icosphere dẹt đáy, lồi lõm nhẹ, màu đỉnh chuyển tối dưới → sáng trên theo độ cao + hướng mặt
# lên, AO đỉnh làm tối khe giữa các bông) — thay thẻ lá alpha-cut cỡ lớn (nhìn từ trên thành "lá khổng lồ") và khối thủ tục.
PAL.update({
    # tán lá dùng vai trò "stone" (renderer: nhám 0,92, gần như không bóng → không loé dải specular trên tán; tỉ lệ màu đảo
    # của "stone" ≈ 0,95 → gần như giữ nguyên màu)
    "leafDk": ("#3E6340", "stone"),
    "leafLt": ("#B4CF78", "stone"),
    "pineDk": ("#27413A", "stone"),
    "pineLt": ("#6F9466", "stone"),
    "bushDk": ("#476B3E", "stone"),
    "bushLt": ("#A9C56B", "stone"),
    "mossTop": ("#7F9459", "stone"),
})


def _mix(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(4))


def puff(mb, c, r, k_dark, k_light, seed, flat=0.78, sx=1.0, jit=0.1, under=0.55, lean=0.0):
    """một "bông" tán: icosphere (LOD0 80 tam giác, LOD1 20) dẹt đáy, lồi lõm theo hạt giống, kéo sx theo +X (gió);
    màu đỉnh: tối ở đáy → sáng ở đỉnh + mặt hướng lên sáng thêm"""
    import bmesh as _bm
    rnd = random.Random(seed)
    r_ = _bm.ops.create_icosphere(mb.bm, subdivisions=2 if mb.lod == 0 else 1, radius=1.0)
    for v in r_["verts"]:
        d = v.co.normalized()
        k = 1 + jit * (math.sin(d.x * 3.1 + seed) * math.sin(d.y * 2.7 + seed * 1.7) + rnd.uniform(-0.35, 0.35))
        co = d * k
        if co.z < 0:
            co.z *= under
        co.x += lean * max(co.z, 0)
        v.co = Vector((co.x * r * sx, co.y * r, co.z * r * flat))
    faces = mb._finish(k_dark, (), xf(c), rnd=True)
    mb.bm.normal_update()
    dk, lt = colour(k_dark), colour(k_light)
    z0 = c[2] - r * flat * under
    z1 = c[2] + r * flat
    for f in faces:
        for lo in f.loops:
            t = (lo.vert.co.z - z0) / max(z1 - z0, 1e-4)
            t = 0.62 * t + 0.38 * max(lo.vert.normal.z, 0.0)
            t = max(0.0, min(1.0, t))
            lo[mb.col] = _mix(dk, lt, t * t)
    return faces


def trunk(b, path, r0, r1, key="trunk"):
    """thân thuôn: quét bát giác, bán kính r0 → r1 (nhiều đoạn)"""
    n = len(path)
    for i in range(n - 1):
        ra = r0 + (r1 - r0) * i / (n - 1)
        rb = r0 + (r1 - r0) * (i + 1) / (n - 1)
        rr = (ra + rb) / 2
        prof = [(math.cos(TAU * k / 6) * rr, math.sin(TAU * k / 6) * rr) for k in range(6)]
        b.sweep([path[i], path[i + 1]], prof, key, side=(1, 0, 0), rnd=True)


@prop("treeA", (1.7, 1.7, 2.4), (900, 140), "Cây Tán Gió")
def build_tree(m):
    """Bến Bình Lưu: cây lá rộng ven biển — thân cong ngả gió + rễ loe + 2 cành, tán 6 bông lưới (tối dưới / sáng trên),
    bộ phận `sway` (renderer uốn theo độ cao); LOD1: 2 bông thô"""
    b = m.part()
    trunk(b, [(0.0, 0.0, 0.0), (0.05, 0.02, 0.5), (0.14, 0.04, 1.0), (0.22, 0.06, 1.4)], 0.085, 0.05)
    b.lathe([(0.17, 0.0), (0.1, 0.07), (0.0, 0.1)], (0, 0, 0), "trunk", segs=6, cap_bot=False)
    if m.lod == 0:
        trunk(b, [(0.12, 0.03, 0.95), (-0.18, 0.1, 1.25)], 0.035, 0.022)
        trunk(b, [(0.18, 0.05, 1.15), (0.45, -0.18, 1.42)], 0.03, 0.02)
    m.pivot("sway", (0.2, 0.05, 1.3))
    lf = m.part("sway_m", "sway", "paint")
    P = ((0.2, 0.05, 1.62, 0.56), (-0.22, 0.14, 1.42, 0.42), (0.55, -0.14, 1.46, 0.4), (0.1, -0.3, 1.82, 0.38),
         (0.04, 0.34, 1.78, 0.36), (0.36, 0.1, 2.02, 0.32))
    for i, (x, y, z, r) in enumerate(P if m.lod == 0 else P[:2]):
        puff(lf, (x, y, z), r * (1.0 if m.lod == 0 else 1.25), "leafDk", "leafLt", 11 + i * 7)


@prop("pineB", (1.6, 1.4, 2.7), (900, 140), "Thông Gió Đá")
def build_pine(m):
    """Eo Bậc Đá: thông dáng gió — thân ngả về +X, 4 tầng tán dẹt kéo dài theo gió (lục tối ánh lam), rễ bám đá"""
    b = m.part()
    trunk(b, [(0.0, 0.0, 0.0), (0.08, 0.0, 0.7), (0.24, 0.02, 1.45), (0.42, 0.03, 2.2)], 0.08, 0.035)
    b.lathe([(0.16, 0.0), (0.09, 0.06), (0.0, 0.09)], (0, 0, 0), "trunk", segs=6, cap_bot=False)
    m.pivot("sway", (0.24, 0.0, 1.4))
    lf = m.part("sway_m", "sway", "paint")
    # tầng tán so le: mỗi tầng 2–3 cụm lệch nhau, rủ đáy, kéo theo gió (+X) — tránh dáng "chồng bánh" đều tăm tắp
    rnd = random.Random(77)
    T = ((0.28, 0.95, 0.6, 3), (0.38, 1.38, 0.48, 3), (0.46, 1.76, 0.38, 2), (0.5, 2.12, 0.26, 1))
    k = 0
    for i, (x, z, r, n) in enumerate(T if m.lod == 0 else T[:3]):
        for j in range(n if m.lod == 0 else 1):
            a = rnd.uniform(0, TAU)
            o = 0.0 if j == 0 else r * 0.45
            puff(lf, (x + math.cos(a) * o + (0.12 if j else 0), math.sin(a) * o, z + rnd.uniform(-0.08, 0.06) - (0.05 if j else 0)),
                 r * (1.0 if j == 0 else 0.7), "pineDk", "pineLt", 31 + k * 5, flat=0.5, sx=1.3, jit=0.2, under=0.35, lean=0.2)
            k += 1


@prop("shrub", (0.9, 0.8, 0.55), (420, 60), "Bụi Tròn")
def build_shrub(m):
    """bụi tròn 3 bông lưới trên gò đất; lay gió nhẹ"""
    b = m.part()
    b.lathe([(0.3, 0.0), (0.2, 0.04), (0.0, 0.06)], (0, 0, 0), "sandDk", segs=7, cap_bot=False)
    m.pivot("sway", (0, 0, 0.05))
    lf = m.part("sway_m", "sway", "paint")
    P = ((0.0, 0.0, 0.24, 0.3), (0.24, 0.1, 0.18, 0.22), (-0.18, -0.13, 0.17, 0.21))
    for i, (x, y, z, r) in enumerate(P if m.lod == 0 else P[:2]):
        puff(lf, (x, y, z), r, "bushDk", "bushLt", 51 + i * 3, flat=0.8)


def boulder(b, c, size, rotz, seed, lod):
    """đá tảng mặt vát (hộp vát cạnh + xô lệch đỉnh): mặt trên sáng (stoneLt / rêu), vách trung, đáy tối — vai trò "stone"
    (đổi màu theo đảo)"""
    import bmesh as _bm
    rnd = random.Random(seed)
    r_ = _bm.ops.create_cube(b.bm, size=1.0)
    vs = r_["verts"]
    for v in vs:
        v.co = Vector((v.co.x * size[0] * (1 + rnd.uniform(-0.2, 0.2)), v.co.y * size[1] * (1 + rnd.uniform(-0.2, 0.2)),
                       v.co.z * size[2]))
        if v.co.z > 0:
            v.co.x = v.co.x * rnd.uniform(0.55, 0.85) + rnd.uniform(-0.08, 0.08) * size[0]
            v.co.y = v.co.y * rnd.uniform(0.6, 0.88) + rnd.uniform(-0.08, 0.08) * size[1]
            v.co.z *= 1 + rnd.uniform(-0.3, 0.15)
    edges = {e for v in vs for e in v.link_edges}
    bf = b._bevel_edges(edges, min(size) * 0.28) if lod == 0 else []
    faces = b._finish("stone", bf, xf(c, (rnd.uniform(-0.12, 0.12), rnd.uniform(-0.12, 0.12), rotz)))
    b.bm.normal_update()
    top, mid, low = colour("stoneLt"), colour("stone"), colour("stoneDk")
    for f in faces:
        nz = f.normal.z
        col = top if nz > 0.6 else (_mix(top, mid, 0.5) if nz > 0.25 else (low if nz < -0.1 else _mix(mid, low, 0.35)))
        for lo in f.loops:
            lo[b.col] = col


@prop("rockSet", (1.8, 1.3, 0.9), (500, 80), "Cụm Đá Chắn Sóng")
def build_rocks(m):
    """cụm 3 tảng đá vát mặt (đặt chìm nửa trong nước ở mép đảo) — thay đá đa diện thủ tục"""
    b = m.part()
    boulder(b, (0.0, 0.0, 0.32), (0.95, 0.75, 0.62), 0.3, 3, m.lod)
    boulder(b, (0.62, 0.28, 0.22), (0.6, 0.55, 0.45), 1.1, 7, m.lod)
    boulder(b, (-0.55, -0.25, 0.18), (0.55, 0.48, 0.38), 2.0, 9, m.lod)
    if m.lod == 0:
        boulder(b, (0.3, -0.45, 0.1), (0.3, 0.26, 0.22), 0.7, 13, m.lod)


@prop("railing", (1.0, 1.0, 0.5), (220, 60), "Lan Can Mép Bậc")
def build_railing(m):
    """lan can mép bậc (một ô, chạy dọc cạnh +X ở x = 0,43): cột hộp thép tối mỗi 0,5 ô (ghép liền ô kề), tay vịn ống vàng
    an toàn, thanh giữa thép, tấm chắn chân tối — cùng ngôn ngữ với lan can cầu (PLAN "model lượt 2")"""
    b = m.part()
    x = 0.43
    for y in (-0.25, 0.25):
        b.box((0.05, 0.05, 0.44), (x, y, 0.22), "dark", bevel=0.008)
        b.box((0.09, 0.09, 0.02), (x, y, 0.01), "darkLt", bevel=0.004, detail=True)
    oct_ = [(math.cos(TAU * k / 8) * 0.024, math.sin(TAU * k / 8) * 0.024) for k in range(8)]
    b.sweep([(x, -0.5, 0.45), (x, 0.5, 0.45)], oct_, "stripe", side=(1, 0, 0), rnd=True)
    b.box((0.022, 1.0, 0.022), (x, 0.0, 0.25), "steel", bevel=0.0)
    b.box((0.018, 1.0, 0.06), (x, 0.0, 0.05), "dark", bevel=0.0, detail=True)


# ───────────────────────── xuất ─────────────────────────
OUT_NAME = "factory_props.glb"


def export_props(res):
    """xuất CHỈ các đạo cụ ra factory_props.glb (theo cùng tuỳ chọn glTF với script gốc)"""
    import bpy
    L["paint_toon"](False)
    L["outlines"](False)
    L["pose_rest"](res)
    sc = bpy.data.scenes[L["SCENE"]]
    objs = []
    for mid, (r0, r1) in res.items():
        objs += [r0["root"]] + list(r0["root"].children_recursive) + [r1["root"]]
    for ob in sc.objects:
        ob.select_set(False)
    for ob in objs:
        ob.hide_viewport = False
        ob.hide_set(False)
        ob.select_set(True)
    props = bpy.ops.export_scene.gltf.get_rna_type().properties.keys()
    path = os.path.join(L["OUT_DIR"], OUT_NAME)
    kw = dict(filepath=path, export_format="GLB", use_selection=True, export_apply=False, export_yup=True, export_texcoords=True,
              export_normals=True, export_tangents=False, export_materials="EXPORT", export_image_format="NONE",
              export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_animations=False, export_cameras=False,
              export_lights=False, export_extras=False, export_attributes=False)
    kw = {k: v for k, v in kw.items() if k in props or k == "filepath"}
    bpy.ops.export_scene.gltf(**kw)
    print(f"[props] xuất {OUT_NAME}: {os.path.getsize(path) / 1024:.1f} KiB")
    return path


def merge_manifest(res):
    """dựng mục manifest bằng hàm của script gốc (vào thư mục tạm) rồi GỘP vào models.json thật: files.props + models.<id>"""
    real_out = G["OUT_DIR"]
    tmp = tempfile.mkdtemp(prefix="fprops_")
    G["OUT_DIR"] = tmp
    G["ORDER"] = [p for p in PROPS if p in res]
    try:
        G["manifest"](res)
    finally:
        G["OUT_DIR"] = real_out
    with open(os.path.join(tmp, "models.json"), encoding="utf8") as f:
        part = json.load(f)["models"]
    path = os.path.join(real_out, "models.json")
    with open(path, encoding="utf8") as f:
        doc = json.load(f)
    doc["files"]["props"] = OUT_NAME
    doc.setdefault("propsGenerator", "scripts/factory-props.py (Blender bpy/bmesh, thiết kế gốc)")
    for mid, ent in part.items():
        ent["file"] = OUT_NAME
        ent["family"] = "props"
        doc["models"][mid] = ent
    with open(path, "w", encoding="utf8") as f:
        json.dump(doc, f, ensure_ascii=False, indent=1)
    print(f"[props] models.json: +{len(part)} đạo cụ")


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    only = None
    if "--only" in argv:
        only = argv[argv.index("--only") + 1].split(",")
    ids = only or PROPS
    sc, res = L["build_all"](ids)
    if "--export" in argv:
        f = export_props(res)
        merge_manifest(res)
        if "--meshopt" in argv:
            import subprocess
            subprocess.run([os.environ.get("FP1_NODE", "node"), os.path.join("scripts", "glb-meshopt.mjs"), f, "--lit"],
                           cwd=L["ROOT"], check=True)
    if "--render" in argv:
        shots = argv[argv.index("--render") + 1] if len(argv) > argv.index("--render") + 1 and not argv[argv.index("--render") + 1].startswith("--") else None
        if shots:
            L["render_sheets"](res, shots, os.path.join(shots, "tiles"))


main()
