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


# ═════════════════════════ A1b · khung cảnh công nghiệp ═════════════════════════
# Thiết kế gốc theo hướng AIC: vỏ kem sạch, khung thép tối, dải xanh ngọc, vàng an toàn CHỈ ở chỗ nguy hiểm, đèn LED.
# Đặt ngoài vùng xây (dressPlan.planProps). Quy ước hướng khi đặt bằng along(): +X chạy DỌC cạnh sân, +Y quay VÀO sân.
PAL.update({
    "panelLt": ("#F1EBDD", "panel"),
    "graphite": ("#3A414A", "fixed"),
    "graphiteLt": ("#56606B", "fixed"),
    "cableDk": ("#262B31", "fixed"),
    "cableTl": ("#2F7F78", "fixed"),
    "cableOr": ("#D9783E", "fixed"),
    "navRed": ("#C9473A", "fixed"),
})


def sq(w, h=None):
    h = w if h is None else h
    return [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)]


def led_strip(m, a, b_, r=0.012, name="led"):
    """dải LED mảnh (vật liệu glow — renderer tô màu HDR)"""
    g = m.glow(name)
    g.sweep([a, b_], sq(r * 2, r), "status", side=(0, 0, 1))
    if g is not m.one:
        g.no_ao = True


@prop("lightMast", (0.9, 0.6, 3.1), (900, 140), "Cột Đèn Pha")
def build_light_mast(m):
    """cột đèn pha công nghiệp: móng bê tông + vòng chắn va vàng / tối, thân thép tối thuôn có hai vòng xanh, hộp đấu điện
    kem, xà ngang mang hai đèn pha LED dẹt chiếu VÀO sân (+Y, chúc xuống), đèn hiệu đỉnh"""
    b = m.part()
    b.box((0.46, 0.46, 0.1), (0, 0, 0.05), "concrete", bevel=0.02)
    b.box((0.36, 0.36, 0.05), (0, 0, 0.125), "graphite", bevel=0.01, bev="top")
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.cyl(0.016, 0.014, 0.03, (sx * 0.12, sy * 0.12, 0.165), "steelLt", segs=6, bevel=0.0, detail=True)
    b.lathe([(0.09, 0.15), (0.09, 0.22), (0.09, 0.29)], (0, 0, 0), "stripe", segs=8, cap_bot=False, cap_top=False,
            row_keys={1: "graphite"})
    b.cyl(0.075, 0.05, 2.62, (0, 0, 1.57), "graphite", segs=8, bevel=0.0)
    for z in (0.9, 2.1):
        b.cyl(0.072, 0.07, 0.06, (0, 0, z), "housingLt", segs=8, bevel=0.0)
    # hộp đấu điện + ống luồn
    b.box((0.14, 0.1, 0.24), (0, 0.11, 0.62), "panelLt", bevel=0.015)
    b.box((0.1, 0.012, 0.16), (0, 0.162, 0.63), "creamDk", bevel=0.0, bev="none", detail=True)
    b.cyl(0.014, 0.014, 0.4, (0, 0.11, 0.3), "graphiteLt", segs=6, bevel=0.0, detail=True)
    # xà + giằng + hai đèn pha (thân kem dẹt, mặt LED quay +Y chúc xuống)
    top = 2.86
    b.box((0.86, 0.08, 0.07), (0, 0, top), "housingDk", bevel=0.015)
    rot = (math.radians(-38), 0, 0)
    for sx in (-1, 1):
        b.sweep([(sx * 0.05, 0, top - 0.34), (sx * 0.3, 0, top - 0.04)], sq(0.025), "graphiteLt", side=(0, 1, 0), detail=True)
        b.box((0.26, 0.1, 0.17), (sx * 0.3, 0.07, top - 0.02), "panelLt", bevel=0.02, rot=rot)
        b.box((0.27, 0.03, 0.18), (sx * 0.3, 0.02, top), "graphite", bevel=0.0, bev="none", rot=rot, detail=True)
        g = m.glow()
        g.box((0.22, 0.012, 0.13), (sx * 0.3, 0.125, top - 0.065), "status", bevel=0.0, bev="none", rot=rot)
        if g is not m.one:
            g.no_ao = True
    b.cyl(0.03, 0.03, 0.12, (0, 0, top + 0.08), "graphite", segs=6, bevel=0.0)
    L["status_lamp"](m, (0, 0, top + 0.14), r=0.045, collar="graphite")
    m.notes.append("cột đèn pha; đặt bằng along(): đèn chiếu vào sân (+Y)")


@prop("cableTray", (2.0, 0.5, 0.5), (700, 170), "Máng Cáp")
def build_cable_tray(m):
    """máng cáp đặt nổi dài 2 ô (+X): chân chữ H mỗi 1 ô trên đế bê tông, lòng máng thép có mép gấp, bó cáp 3 màu
    (tối / xanh / cam) gợn nhẹ, nắp che một nửa có vạch vàng mảnh"""
    b = m.part()
    z = 0.34
    for x in (-0.75, 0.25):
        b.box((0.12, 0.42, 0.05), (x, 0, 0.025), "concrete", bevel=0.01)
        for sy in (-1, 1):
            b.box((0.045, 0.045, z), (x, sy * 0.15, z / 2 + 0.04), "graphite", bevel=0.006)
        b.box((0.06, 0.38, 0.04), (x, 0, z + 0.02), "graphiteLt", bevel=0.006)
    b.box((2.0, 0.3, 0.018), (0, 0, z + 0.05), "steel", bevel=0.0, bev="none")
    for sy in (-1, 1):
        b.box((2.0, 0.018, 0.08), (0, sy * 0.15, z + 0.09), "steel", bevel=0.0)
        b.box((2.0, 0.035, 0.012), (0, sy * 0.135, z + 0.13), "steelLt", bevel=0.0, bev="none", detail=True)
    for k, (yy, rr, key) in enumerate(((-0.08, 0.032, "cableDk"), (-0.01, 0.028, "cableTl"), (0.06, 0.026, "cableOr"),
                                       (0.02, 0.022, "cableDk"))):
        pts = [(-1.0 + 2.0 * i / 6, yy + 0.008 * math.sin(i * 1.7 + k), z + 0.085 + rr + 0.006 * math.sin(i * 2.3 + k * 2))
               for i in range(7)]
        b.sweep(pts, L["circ"](rr, 6), key, side=(0, 0, 1), rnd=True, detail=(k == 3))
    b.box((0.9, 0.32, 0.02), (0.5, 0, z + 0.14), "creamDk", bevel=0.006)
    b.box((0.9, 0.03, 0.021), (0.5, -0.12, z + 0.141), "stripe", bevel=0.0, bev="none", detail=True)
    m.notes.append("máng cáp nối tiếp theo +X mỗi 2 ô; đặt bằng along()")


@prop("powerCabinet", (0.95, 0.6, 1.1), (900, 140), "Tủ Điện")
def build_power_cabinet(m):
    """tủ điện ngoài trời: bệ tối, thân kem hai cánh (+Y) có tay nắm, khe gió hai bên, mái hắt xanh đậm, dải LED dưới mái
    + đèn báo, ống luồn cáp xuống đất phía sau, biển cảnh báo (decal)"""
    b = m.part()
    b.box((0.9, 0.5, 0.08), (0, 0, 0.04), "graphite", bevel=0.015, bev="top")
    b.box((0.82, 0.42, 0.86), (0, 0, 0.51), "panelLt", bevel=0.025)
    b.box((0.92, 0.52, 0.06), (0, 0.01, 0.97), "housingDk", bevel=0.02, taper=(0.97, 0.94))
    b.box((0.84, 0.44, 0.03), (0, 0, 0.93), "housing", bevel=0.0, bev="none")
    for sx in (-1, 1):
        b.box((0.37, 0.012, 0.7), (sx * 0.2, 0.214, 0.5), "panelLt", bevel=0.008, drop=("-y",))
        b.box((0.006, 0.014, 0.7), (sx * 0.003, 0.216, 0.5), "graphite", bevel=0.0, bev="none", detail=True)
        b.box((0.02, 0.03, 0.14), (sx * 0.05, 0.235, 0.56), "steel", bevel=0.006, detail=True)
        L["vent"](b, (sx * 0.41, 0, 0.7), 0.24, 0.16, "+x" if sx > 0 else "-x", n=3, key="graphite", slat="steelLt")
    b.box((0.8, 0.014, 0.06), (0, 0.215, 0.86), "housingLt", bevel=0.0, bev="none")
    led_strip(m, (-0.36, 0.232, 0.905), (0.36, 0.232, 0.905), r=0.008)
    L["status_lamp"](m, (0.3, 0.0, 1.0), r=0.035, collar="graphite")
    L["decal"](m, "warn", (-0.2, 0.226, 0.72), 0.12, face="+y")
    for x in (-0.22, 0.0, 0.22):
        L["tube"](b, [(x, -0.21, 0.25), (x, -0.27, 0.12), (x, -0.27, -0.05)], 0.028, "graphiteLt", n=6)
    m.notes.append("tủ điện; cánh quay +Y (vào sân khi đặt bằng along())")


@prop("pipeRun", (2.0, 0.7, 0.8), (1000, 150), "Tuyến Ống")
def build_pipe_run(m):
    """giá ống dài 2 ô (+X): khung chữ H thép tối trên đế bê tông, ống lớn bọc gốm kem có đai xanh, ống nhỏ xanh ngọc,
    mặt bích thép ở hai đầu, van tay đỏ ở giữa ống lớn"""
    b = m.part()
    zb, zs = 0.46, 0.3
    for x in (-0.6, 0.6):
        b.box((0.16, 0.6, 0.06), (x, 0, 0.03), "concrete", bevel=0.012)
        for sy in (-1, 1):
            b.box((0.05, 0.05, 0.58), (x, sy * 0.24, 0.35), "graphite", bevel=0.006)
        b.box((0.06, 0.56, 0.045), (x, 0, zb - 0.12), "graphiteLt", bevel=0.006)
        b.box((0.06, 0.56, 0.045), (x, 0, zs - 0.07), "graphiteLt", bevel=0.006)
    L["tube"](b, [(-1.0, -0.08, zb), (1.0, -0.08, zb)], 0.1, "ceramic", n=12, side=(0, 1, 0))
    L["tube"](b, [(-1.0, 0.14, zs), (1.0, 0.14, zs)], 0.05, "housingLt", n=8, side=(0, 1, 0))
    for x in (-0.6, 0.6):
        b.cyl(0.106, 0.106, 0.06, (x, -0.08, zb), "housing", segs=12, axis="x", bevel=0.0)
        b.cyl(0.056, 0.056, 0.04, (x, 0.14, zs), "graphite", segs=8, axis="x", bevel=0.0, detail=True)
    for x in (-0.98, 0.98):
        b.cyl(0.13, 0.13, 0.035, (x, -0.08, zb), "steel", segs=12, axis="x", bevel=0.0)
        b.cyl(0.07, 0.07, 0.03, (x, 0.14, zs), "steel", segs=8, axis="x", bevel=0.0)
    b.cyl(0.035, 0.035, 0.14, (0.0, -0.08, zb + 0.15), "graphite", segs=6, bevel=0.0)
    ring = [(0.075 * math.cos(TAU * i / 10), -0.08 + 0.075 * math.sin(TAU * i / 10), zb + 0.23) for i in range(10)]
    b.sweep(ring, L["circ"](0.012, 4), "navRed", side=(0, 0, 1), closed_path=True, rnd=True)
    b.box((0.15, 0.012, 0.012), (0.0, -0.08, zb + 0.23), "navRed", bevel=0.0, bev="none", detail=True)
    b.cyl(0.06, 0.06, 0.08, (0.0, -0.08, zb + 0.09), "graphiteLt", segs=8, bevel=0.0)
    m.notes.append("giá ống nối tiếp theo +X mỗi 2 ô; đặt bằng along()")


@prop("antennaMast", (1.3, 1.3, 4.6), (1700, 320), "Giàn Ăng-ten")
def build_antenna(m):
    """giàn ăng-ten ba chân thép: chân thuôn xanh, giằng chéo kem theo tầng, sàn công tác có lan can vàng, chảo thu quay
    vào sân, panel ăng-ten + cột thu sét + đèn hiệu, hộp thiết bị kem dưới chân"""
    b = m.part()
    b.box((1.2, 1.2, 0.1), (0, 0, 0.05), "concrete", bevel=0.02)
    H = 3.7
    angs = (math.pi / 2, math.pi / 2 + TAU / 3, math.pi / 2 + 2 * TAU / 3)
    base = [Vector((0.5 * math.cos(a), 0.5 * math.sin(a), 0.1)) for a in angs]
    tops = [Vector((0.14 * math.cos(a), 0.14 * math.sin(a), H)) for a in angs]

    def leg(i, t):
        return base[i].lerp(tops[i], t)

    for i in range(3):
        b.sweep([leg(i, 0), leg(i, 1)], sq(0.05), "housing", side=(0, 0, 1))
        b.box((0.12, 0.12, 0.06), (base[i].x, base[i].y, 0.13), "graphite", bevel=0.01)
    tiers = 6
    for k in range(tiers):
        t0, t1 = k / tiers, (k + 1) / tiers
        for i in range(3):
            j = (i + 1) % 3
            b.sweep([leg(i, t0), leg(j, t1)], sq(0.022), "cream", side=(0, 0, 1), detail=(k % 2 == 1))
            b.sweep([leg(j, t0), leg(i, t1)], sq(0.022), "cream", side=(0, 0, 1), detail=True)
            b.sweep([leg(i, t1), leg(j, t1)], sq(0.026), "housingDk", side=(0, 0, 1))
    zp = H * 0.72
    rp = 0.5 * 0.28 + 0.14 * 0.72 + 0.16
    b.cyl(rp, rp, 0.04, (0, 0, zp), "graphite", segs=10, bevel=0.0)
    for i in range(8):
        a = TAU * i / 8
        b.cyl(0.012, 0.012, 0.28, (rp * 0.95 * math.cos(a), rp * 0.95 * math.sin(a), zp + 0.14), "graphiteLt", segs=4,
              bevel=0.0, detail=True)
    rail = [(rp * 0.95 * math.cos(TAU * i / 12), rp * 0.95 * math.sin(TAU * i / 12), zp + 0.28) for i in range(12)]
    b.sweep(rail, L["circ"](0.014, 4), "stripe", side=(0, 0, 1), closed_path=True, rnd=True)
    # chảo thu (mặt lõm quay +Y, ngửa lên)
    b.lathe([(0.0, 0.0), (0.12, 0.012), (0.24, 0.05), (0.32, 0.1), (0.31, 0.11), (0.0, 0.03)],
            (0, rp + 0.08, zp + 0.42), "ceramic", segs=14, rot=(math.radians(-72), 0, 0), cap_bot=False, cap_top=False,
            row_keys={3: "housing"})
    b.box((0.06, 0.2, 0.06), (0, rp - 0.02, zp + 0.4), "graphite", bevel=0.01)
    for i in range(3):
        a = TAU * i / 3 + 0.3
        b.box((0.06, 0.16, 0.5), (0.2 * math.cos(a), 0.2 * math.sin(a), H - 0.1), "panelLt", bevel=0.012, rot=(0, 0, a))
    b.cyl(0.02, 0.012, 0.7, (0, 0, H + 0.35), "graphite", segs=6, bevel=0.0)
    g = m.glow()
    g.cyl(0.04, 0.04, 0.06, (0, 0, H + 0.73), "status", segs=8, bevel=0.0)
    if g is not m.one:
        g.no_ao = True
    b.box((0.36, 0.3, 0.42), (0.0, 0.0, 0.31), "panelLt", bevel=0.02)
    b.box((0.38, 0.32, 0.04), (0.0, 0.0, 0.54), "housingDk", bevel=0.01)
    led_strip(m, (-0.14, 0.155, 0.47), (0.14, 0.155, 0.47), r=0.007)
    m.notes.append("giàn ăng-ten; chảo quay +Y")


def box20(b, cx, cy, cz, key, keyDk, yaw=0.0):
    """container 1,6 × 0,62 × 0,6: gân vách, khung góc tối, cửa + thanh khoá ở đầu +X, sọc nhận diện (A1c: tách ra dùng chung)"""
    Lx, Wy, Hz = 1.6, 0.62, 0.6
    ca, sa = math.cos(yaw), math.sin(yaw)

    def P(x, y):
        return (cx + x * ca - y * sa, cy + x * sa + y * ca)

    R = (0, 0, yaw)
    x0, y0 = P(0, 0)
    b.box((Lx, Wy, Hz), (x0, y0, cz + Hz / 2), key, bevel=0.012, rot=R)
    for sx in (-1, 1):
        for sy in (-1, 1):
            px, py = P(sx * (Lx / 2 - 0.025), sy * (Wy / 2 - 0.025))
            b.box((0.055, 0.055, Hz + 0.01), (px, py, cz + Hz / 2), keyDk, bevel=0.0, rot=R)
    for sz in (0, 1):
        for sy in (-1, 1):
            px, py = P(0, sy * (Wy / 2 - 0.02))
            b.box((Lx, 0.05, 0.05), (px, py, cz + 0.025 + sz * (Hz - 0.05)), keyDk, bevel=0.0, rot=R)
    for i in range(9):
        x = -Lx / 2 + 0.12 + i * (Lx - 0.24) / 8
        for sy in (-1, 1):
            px, py = P(x, sy * (Wy / 2 + 0.006))
            b.box((0.05, 0.014, Hz - 0.1), (px, py, cz + Hz / 2), keyDk if i % 4 == 0 else key, bevel=0.0, bev="none",
                  rot=R, detail=(i % 2 == 1))
    px, py = P(Lx / 2 + 0.006, 0)
    b.box((0.012, Wy - 0.08, Hz - 0.08), (px, py, cz + Hz / 2), keyDk, bevel=0.0, bev="none", rot=R)
    for y in (-0.2, -0.07, 0.07, 0.2):
        px, py = P(Lx / 2 + 0.018, y)
        b.box((0.016, 0.016, Hz - 0.12), (px, py, cz + Hz / 2), "steelLt", bevel=0.0, bev="none", rot=R, detail=True)
    px, py = P(-0.35, Wy / 2 + 0.012)
    b.box((0.5, 0.01, 0.07), (px, py, cz + Hz - 0.14), "housing" if key == "panelLt" else "panelLt", bevel=0.0,
          bev="none", rot=R)


@prop("containerStack", (1.8, 1.4, 1.35), (1500, 260), "Container Xếp Chồng")
def build_containers(m):
    """ba container nhỏ (1,6 × 0,62 × 0,6): hai dưới song song (kem / xanh ngọc), một trên lệch (graphite); gân vách,
    khung góc tối, cửa + thanh khoá ở đầu +X, sọc nhận diện, đế kê"""
    b = m.part()

    for x in (-0.55, 0.55):
        b.box((0.12, 1.3, 0.05), (x, 0, 0.025), "graphite", bevel=0.008)
    box20(b, 0, -0.33, 0.05, "panelLt", "graphite")
    box20(b, 0, 0.33, 0.05, "housing", "housingDk")
    box20(b, 0.08, -0.02, 0.66, "graphiteLt", "graphite", yaw=0.06)
    m.notes.append("chồng container; đặt bằng along() — dài theo cạnh sân")


@prop("lighthouse", (1.5, 1.5, 3.9), (1700, 380), "Hải Đăng Bến")
def build_lighthouse(m):
    """hải đăng công nghiệp: bệ bát giác bậc thềm, thân thuôn bát giác kem có hai dải xanh + một dải đỏ hàng hải, cửa thép
    tối + ô cửa sổ, ban công thép lan can vàng, phòng đèn kính với thấu kính phát sáng, mái vòm xanh đậm, cột thu sét"""
    b = m.part()
    b.lathe([(0.72, 0.0), (0.72, 0.12), (0.62, 0.12), (0.62, 0.22), (0.0, 0.22)], (0, 0, 0), "concrete", segs=8,
            row_keys={2: "stoneLt"})
    H = 2.75
    prof = [(0.5, 0.22), (0.47, 0.6), (0.45, 0.75), (0.43, 1.2), (0.4, 1.4), (0.37, 1.9), (0.35, 2.15), (0.32, H)]
    b.lathe(prof, (0, 0, 0), "panelLt", segs=8, cap_bot=False, row_keys={1: "housing", 3: "navRed", 5: "housing"})
    b.box((0.06, 0.26, 0.42), (-0.47, 0, 0.44), "graphite", bevel=0.015, drop=("+x",))
    b.box((0.08, 0.32, 0.05), (-0.48, 0, 0.67), "housingDk", bevel=0.01)
    for z, r in ((1.62, 0.385), (2.35, 0.335)):
        b.box((0.04, 0.12, 0.18), (-r, 0, z), "void", bevel=0.0, bev="none", drop=("+x",))
        b.box((0.05, 0.15, 0.03), (-r - 0.005, 0, z + 0.105), "graphite", bevel=0.0, bev="none", detail=True)
    b.cyl(0.56, 0.5, 0.07, (0, 0, H + 0.035), "graphite", segs=12, bevel=0.0)
    for i in range(12):
        a = TAU * i / 12
        b.cyl(0.012, 0.012, 0.22, (0.52 * math.cos(a), 0.52 * math.sin(a), H + 0.18), "graphiteLt", segs=4, bevel=0.0, detail=True)
    rail = [(0.52 * math.cos(TAU * i / 16), 0.52 * math.sin(TAU * i / 16), H + 0.29) for i in range(16)]
    b.sweep(rail, L["circ"](0.016, 4), "stripe", side=(0, 0, 1), closed_path=True, rnd=True)
    b.cyl(0.3, 0.3, 0.05, (0, 0, H + 0.095), "housingDk", segs=12, bevel=0.0)
    b.lathe([(0.27, H + 0.12), (0.27, H + 0.5)], (0, 0, 0), "glass", segs=12, cap_bot=False, cap_top=False)
    for i in range(6):
        a = TAU * i / 6
        b.box((0.025, 0.025, 0.38), (0.272 * math.cos(a), 0.272 * math.sin(a), H + 0.31), "graphite", bevel=0.0, bev="none")
    g = m.glow()
    g.lathe([(0.0, H + 0.16), (0.15, H + 0.2), (0.17, H + 0.31), (0.15, H + 0.42), (0.0, H + 0.46)], (0, 0, 0), "status",
            segs=10, cap_bot=False, cap_top=False)
    if g is not m.one:
        g.no_ao = True
    b.lathe([(0.34, H + 0.5), (0.34, H + 0.55), (0.28, H + 0.68), (0.12, H + 0.8), (0.06, H + 0.84), (0.0, H + 0.85)], (0, 0, 0),
            "housingDk", segs=12, cap_bot=True)
    b.lathe([(0.0, H + 0.84), (0.06, H + 0.88), (0.0, H + 0.94)], (0, 0, 0), "graphite", segs=8)
    b.cyl(0.01, 0.006, 0.28, (0, 0, H + 1.06), "graphite", segs=4, bevel=0.0, detail=True)
    m.notes.append("hải đăng; cửa phía −X")


@prop("waterTower", (1.5, 1.5, 3.3), (1600, 420), "Tháp Nước")
def build_water_tower(m):
    """tháp nước: bốn chân thép xanh trên móng, giằng chéo kem hai tầng, sàn vòng tối + lan can vàng, bồn gốm men đáy cầu
    hai đai xanh, mái nón xanh đậm, thang ở chân −X, ống xuống giữa, đèn báo đỉnh"""
    b = m.part()
    zt = 1.85
    legs = [(sx * 0.42, sy * 0.42) for sx in (-1, 1) for sy in (-1, 1)]
    for x, y in legs:
        b.box((0.2, 0.2, 0.1), (x * 1.08, y * 1.08, 0.05), "concrete", bevel=0.015)
        b.sweep([(x * 1.08, y * 1.08, 0.1), (x * 0.82, y * 0.82, zt)], sq(0.06), "housing", side=(0, 0, 1))
    order = [legs[0], legs[1], legs[3], legs[2]]
    for k, (z0, z1) in enumerate(((0.15, 0.95), (0.95, zt - 0.05))):
        for i in range(4):
            a = order[i]
            c = order[(i + 1) % 4]
            s0 = 1.08 - 0.26 * (z0 - 0.1) / (zt - 0.1)
            s1 = 1.08 - 0.26 * (z1 - 0.1) / (zt - 0.1)
            b.sweep([(a[0] * s0, a[1] * s0, z0), (c[0] * s1, c[1] * s1, z1)], sq(0.024), "cream", side=(0, 0, 1),
                    detail=(k == 0 and i % 2 == 1))
            b.sweep([(a[0] * s1, a[1] * s1, z1), (c[0] * s1, c[1] * s1, z1)], sq(0.03), "housingDk", side=(0, 0, 1))
    for sy in (-1, 1):
        b.box((0.02, 0.02, zt + 0.1), (-0.5, sy * 0.1, zt / 2 + 0.05), "graphiteLt", bevel=0.0, bev="none")
    for i in range(9):
        b.box((0.02, 0.2, 0.018), (-0.5, 0, 0.2 + i * 0.2), "graphiteLt", bevel=0.0, bev="none", detail=True)
    L["tube"](b, [(0, 0, 0.1), (0, 0, zt)], 0.06, "steel", n=8)
    b.cyl(0.72, 0.72, 0.05, (0, 0, zt + 0.02), "graphite", segs=12, bevel=0.0)
    for i in range(12):
        a = TAU * i / 12
        b.cyl(0.011, 0.011, 0.2, (0.7 * math.cos(a), 0.7 * math.sin(a), zt + 0.14), "graphiteLt", segs=4, bevel=0.0, detail=True)
    rail = [(0.7 * math.cos(TAU * i / 16), 0.7 * math.sin(TAU * i / 16), zt + 0.24) for i in range(16)]
    b.sweep(rail, L["circ"](0.014, 4), "stripe", side=(0, 0, 1), closed_path=True, rnd=True)
    prof = [(0.0, zt + 0.05), (0.28, zt + 0.1), (0.48, zt + 0.22), (0.56, zt + 0.38), (0.56, zt + 0.62), (0.56, zt + 0.9),
            (0.56, zt + 1.06)]
    b.lathe(prof, (0, 0, 0), "ceramic", segs=16, cap_top=False, row_keys={3: "housing", 5: "housing"})
    b.lathe([(0.6, zt + 1.04), (0.6, zt + 1.08), (0.3, zt + 1.3), (0.1, zt + 1.38), (0.0, zt + 1.39)], (0, 0, 0), "housingDk",
            segs=16, cap_bot=True)
    b.cyl(0.09, 0.09, 0.1, (0, 0, zt + 1.43), "graphite", segs=8, bevel=0.0)
    L["status_lamp"](m, (0, 0, zt + 1.48), r=0.045, collar="graphite")
    m.notes.append("tháp nước; thang phía −X")


@prop("navBuoy", (0.7, 0.7, 1.3), (700, 110), "Phao Tiêu")
def build_buoy(m):
    """phao tiêu hàng hải: thân nổi vàng (đáy tối), lồng bốn thanh tối, mặt tiêu chữ thập xanh, đèn hiệu trên đỉnh;
    gốc tại mặt nước (thân chìm 0,22)"""
    b = m.part()
    b.lathe([(0.0, -0.22), (0.26, -0.2), (0.33, -0.05), (0.34, 0.08), (0.3, 0.14), (0.12, 0.18), (0.0, 0.18)], (0, 0, 0),
            "stripe", segs=14, row_keys={0: "graphite", 1: "graphite"})
    b.cyl(0.35, 0.35, 0.05, (0, 0, 0.1), "graphite", segs=14, bevel=0.0)
    for i in range(4):
        a = TAU * i / 4 + TAU / 8
        b.sweep([(0.22 * math.cos(a), 0.22 * math.sin(a), 0.16), (0.07 * math.cos(a), 0.07 * math.sin(a), 0.9)], sq(0.03),
                "graphite", side=(0, 0, 1))
    for z, r in ((0.45, 0.16), (0.78, 0.09)):
        b.cyl(r, r, 0.03, (0, 0, z), "graphite", segs=8, bevel=0.0)
    b.box((0.02, 0.24, 0.2), (0, 0, 0.6), "housingLt", bevel=0.0, bev="none")
    b.box((0.24, 0.02, 0.2), (0, 0, 0.6), "housingLt", bevel=0.0, bev="none")
    L["status_lamp"](m, (0, 0, 0.92), r=0.05, collar="graphite")
    m.notes.append("phao tiêu; gốc tại mặt nước")


# ═════════════════════════ A1c · biến thể đạo cụ + khối chắn sóng + kiến trúc hậu cảnh ═════════════════════════
# Thiết kế gốc theo hướng AIC (vỏ kem sạch có mạch ghép, khung xanh ngọc, mái / bệ thép tối, vàng an toàn ở chỗ nguy hiểm, LED).
# Kiến trúc hậu cảnh đứng trên trụ bê tông nổi ngoài nước, xa sân (dressPlan.planSkyline); đèn (lá glow) ở đạo cụ = màu đèn ấm.
PAL.update({
    "conc": ("#C2BDB0", "fixed"),
    "concDk": ("#8F8B82", "fixed"),
    "glassDk": ("#24323D", "fixed"),
    "orange": ("#D9783E", "fixed"),
})


def led_box(m, size, loc, rot=None):
    """mảng đèn phẳng (cửa sổ sáng / dải LED to) — lá glow `led` (không tính vào chỗ đặt đèn xa)"""
    g = m.glow("led")
    g.box(size, loc, "status", bevel=0.0, bev="none", rot=rot)
    if g is not m.one:
        g.no_ao = True


def pier(b, w, d, top=0.05, depth=1.3, fenders=("+y",)):
    """trụ bê tông nổi (mặt trên = top, chân chìm sâu `depth`), gờ mép sáng, đệm cao su ở mặt cập"""
    b.box((w, d, depth), (0, 0, top - depth / 2), "concDk", bevel=0.06, bev="top")
    b.box((w - 0.12, d - 0.12, 0.04), (0, 0, top + 0.02), "concDk", bevel=0.02, bev="top")
    b.box((w - 0.3, d - 0.3, 0.012), (0, 0, top + 0.046), "conc", bevel=0.0, bev="none")
    for f in fenders:
        sg = 1 if f[0] == "+" else -1
        n = max(2, int((w if f[1] == "y" else d) / 1.6))
        for i in range(n):
            u = ((i + 0.5) / n - 0.5) * ((w if f[1] == "y" else d) - 0.6)
            if f[1] == "y":
                b.box((0.22, 0.12, 0.42), (u, sg * (d / 2 + 0.05), top - 0.3), "rubber", bevel=0.03, detail=True)
            else:
                b.box((0.12, 0.22, 0.42), (sg * (w / 2 + 0.05), u, top - 0.3), "rubber", bevel=0.03, detail=True)


def clad_wall(b, x0, x1, y, z0, z1, face, pitch=0.9, key="panelLt", seam="creamDk"):
    """mặt tường ốp tấm (mạch dọc theo bước `pitch`, mạch ngang giữa) trên mặt ±y"""
    sg = 1 if face[0] == "+" else -1
    n = int(round((x1 - x0) / pitch))
    for i in range(1, n):
        x = x0 + (x1 - x0) * i / n
        b.box((0.03, 0.02, z1 - z0 - 0.06), (x, y + sg * 0.008, (z0 + z1) / 2), seam, bevel=0.0, bev="none", detail=True,
              drop=(("-y",) if sg > 0 else ("+y",)))
    b.box((x1 - x0, 0.02, 0.035), ((x0 + x1) / 2, y + sg * 0.008, z0 + (z1 - z0) * 0.48), seam, bevel=0.0, bev="none",
          detail=True, drop=(("-y",) if sg > 0 else ("+y",)))


@prop("containerStackB", (1.8, 1.4, 1.35), (1500, 260), "Container Xếp Chồng · B")
def build_containers_b(m):
    """biến thể B: hai container chồng thẳng (xanh ngọc / kem) + một container cam nằm cạnh, xoay lệch; đế kê"""
    b = m.part()
    for x in (-0.55, 0.55):
        b.box((0.12, 1.3, 0.05), (x, 0, 0.025), "graphite", bevel=0.008)
    box20(b, 0.0, -0.33, 0.05, "housing", "housingDk")
    box20(b, -0.02, -0.33, 0.66, "panelLt", "graphite", yaw=-0.02)
    box20(b, 0.05, 0.36, 0.05, "orange", "graphite", yaw=0.1)
    m.notes.append("biến thể B của containerStack; đặt bằng along()")


@prop("powerCabinetB", (1.1, 0.8, 1.3), (1000, 160), "Trạm Biến Áp Nhỏ")
def build_power_b(m):
    """biến thể B của tủ điện: máy biến áp hộp — bệ tối, thân xanh ngọc có cánh tản nhiệt hai bên, nắp kem, ba sứ xuyên
    trên nóc, cửa tủ kem phía +Y, dải LED, biển cảnh báo, rào chắn vàng thấp phía trước"""
    b = m.part()
    b.box((1.0, 0.7, 0.08), (0, 0, 0.04), "graphite", bevel=0.015, bev="top")
    b.box((0.62, 0.46, 0.72), (0, -0.02, 0.44), "housing", bevel=0.03)
    b.box((0.66, 0.5, 0.06), (0, -0.02, 0.83), "panelLt", bevel=0.02)
    for sx in (-1, 1):
        for k in range(6):
            b.box((0.1, 0.025, 0.56), (sx * 0.36, -0.2 + k * 0.07, 0.42), "housingDk", bevel=0.0, bev="none",
                  detail=(k % 2 == 1))
    for x in (-0.18, 0.0, 0.18):
        b.lathe([(0.04, 0.86), (0.055, 0.89), (0.035, 0.92), (0.05, 0.95), (0.03, 0.98), (0.04, 1.01), (0.0, 1.04)], (x, -0.02, 0),
                "ceramic", segs=8)
    b.box((0.4, 0.02, 0.5), (0, 0.215, 0.43), "panelLt", bevel=0.008, drop=("-y",))
    b.box((0.012, 0.024, 0.5), (0, 0.218, 0.43), "graphite", bevel=0.0, bev="none", detail=True)
    led_strip(m, (-0.26, 0.226, 0.74), (0.26, 0.226, 0.74), r=0.008)
    L["decal"](m, "warn", (0.18, 0.228, 0.55), 0.1, face="+y")
    for x in (-0.42, 0.42):
        b.box((0.05, 0.05, 0.4), (x, 0.33, 0.24), "graphite", bevel=0.008)
    b.box((0.9, 0.035, 0.06), (0, 0.33, 0.38), "stripe", bevel=0.01)
    b.box((0.9, 0.03, 0.05), (0, 0.33, 0.22), "graphite", bevel=0.0, bev="none", detail=True)
    L["status_lamp"](m, (0.26, -0.15, 0.86), r=0.035, collar="graphite")
    m.notes.append("biến thể B của powerCabinet; cửa +Y (vào sân khi đặt bằng along())")


@prop("tetrapod", (0.7, 0.7, 0.6), (140, 44), "Khối Chắn Sóng Bốn Chân")
def build_tetrapod(m):
    """khối bê tông chắn sóng bốn chân (bốn nón cụt toả theo hướng tứ diện) — rải dọc chân kè khối đá, chìm nửa trong nước"""
    b = m.part()
    dirs = [Vector((0, 0, 1))]
    for k in range(3):
        a = TAU * k / 3
        dirs.append(Vector((0.943 * math.cos(a), 0.943 * math.sin(a), -0.333)))
    c = Vector((0, 0, 0.16))
    for i, dv in enumerate(dirs):
        rot = dv.to_track_quat("Z", "Y").to_euler()
        L_ = 0.3
        b.cyl(0.11, 0.065, L_, c + dv * (L_ / 2), "conc" if i % 2 == 0 else "concDk", segs=7, bevel=0.0, rot=rot)
    m.notes.append("khối chắn sóng; gốc ở tâm, đặt chìm nửa trong nước")


@prop("warehouseHall", (9.6, 5.6, 3.6), (1900, 420), "Nhà Xưởng Cảng")
def build_hall(m):
    """nhà xưởng cảng lớn trên trụ bê tông: tường ốp tấm kem mạch dọc, cột khung xanh ngọc, mái dốc thấp thép tối có dải
    giếng trời, hai cửa cuốn thép (khung tối, dải cảnh báo chân cửa), dải cửa sổ tối + đèn, quạt hút / khối điều hoà trên mái,
    biển mã lớn. Mặt chính +Y (quay về sân)."""
    b = m.part()
    pier(b, 9.6, 5.6, fenders=("+y", "-y"))
    W, D, H = 8.6, 4.4, 2.55
    b.box((W, D, H), (0, 0, 0.05 + H / 2), "panelLt", bevel=0.05)
    b.box((W + 0.04, D + 0.04, 0.22), (0, 0, 0.16), "graphite", bevel=0.02, bev="top")
    for sy in (-1, 1):
        clad_wall(b, -W / 2, W / 2, sy * D / 2, 0.27, H, "+y" if sy > 0 else "-y")
        for i in range(5):
            x = -W / 2 + 0.06 + i * (W - 0.12) / 4
            b.box((0.2, 0.14, H + 0.06), (x, sy * (D / 2 + 0.03), 0.05 + H / 2), "housing", bevel=0.02, bev="top")
    for sx in (-1, 1):
        b.box((0.14, D + 0.06, H + 0.06), (sx * (W / 2 + 0.03), 0, 0.05 + H / 2), "housing", bevel=0.02, bev="top")
    # mái dốc thấp (mặt cắt YZ đùn theo X), giếng trời hai dốc
    z0 = 0.05 + H
    roof = [(-D / 2 - 0.15, z0), (D / 2 + 0.15, z0), (D / 2 + 0.15, z0 + 0.12), (0, z0 + 0.62), (-D / 2 - 0.15, z0 + 0.12)]
    b.prism(roof, -W / 2 - 0.15, W / 2 + 0.15, "graphite", frame=L["frame_yz"](), bevel=0.03)
    sl = math.atan2(0.5, D / 2 + 0.15)
    for sy in (-1, 1):
        b.box((W - 0.8, 0.55, 0.05), (0, sy * 0.85, z0 + 0.62 - 0.85 * math.tan(sl) + 0.02), "glassDk", bevel=0.0,
              bev="none", rot=(-sy * sl, 0, 0))
        b.box((W - 0.6, 0.06, 0.05), (0, sy * 0.52, z0 + 0.62 - 0.52 * math.tan(sl) + 0.03), "housingLt", bevel=0.0,
              bev="none", rot=(-sy * sl, 0, 0), detail=True)
    b.box((W + 0.3, 0.12, 0.08), (0, 0, z0 + 0.64), "housing", bevel=0.02)
    # cửa cuốn + khung + dải cảnh báo + đèn trên cửa (mặt +Y)
    for x in (-2.2, 1.0):
        b.box((1.7, 0.08, 1.95), (x, D / 2 + 0.02, 0.27 + 0.975), "graphite", bevel=0.02)
        b.box((1.5, 0.06, 1.8), (x, D / 2 + 0.06, 0.27 + 0.9), "steelLt", bevel=0.0, bev="none")
        for k in range(6):
            b.box((1.5, 0.03, 0.025), (x, D / 2 + 0.095, 0.4 + k * 0.28), "steel", bevel=0.0, bev="none", detail=True)
        L["hazard_strip"](m, (x, D / 2 + 0.1, 0.33), 1.5, 0.12, face="+y")
        led_box(m, (1.3, 0.03, 0.07), (x, D / 2 + 0.08, 0.27 + 2.06))
    # dải cửa sổ tối + đèn (mặt +Y, phía Đông)
    b.box((2.4, 0.05, 0.42), (3.0, D / 2 + 0.03, 1.95), "glassDk", bevel=0.0, bev="none")
    led_box(m, (2.3, 0.02, 0.05), (3.0, D / 2 + 0.06, 1.7))
    # biển mã lớn: tấm tối + vạch kem kiểu mã vạch + mấu vàng
    b.box((1.3, 0.04, 0.5), (3.0, D / 2 + 0.03, 1.1), "void", bevel=0.0, bev="none")
    for k, ww in enumerate((0.1, 0.05, 0.14, 0.05, 0.08)):
        b.box((ww, 0.02, 0.26), (2.55 + k * 0.17, D / 2 + 0.055, 1.14), "panelLt", bevel=0.0, bev="none")
    b.box((0.25, 0.02, 0.08), (3.48, D / 2 + 0.055, 0.93), "stripe", bevel=0.0, bev="none")
    # trên mái: quạt hút + khối điều hoà + ống
    for x in (-3.0, -1.0, 1.5):
        b.cyl(0.32, 0.28, 0.32, (x, -0.9, z0 + 0.55), "steel", segs=10, bevel=0.02)
        b.cyl(0.3, 0.3, 0.03, (x, -0.9, z0 + 0.73), "graphite", segs=10, bevel=0.0, detail=True)
    b.box((1.1, 0.8, 0.5), (3.2, -1.0, z0 + 0.6), "panelLt", bevel=0.03)
    L["vent"](b, (3.2, -1.41, z0 + 0.6), 0.8, 0.3, "-y", n=3, key="graphite", slat="steelLt")
    L["tube"](b, [(3.2, -0.6, z0 + 0.7), (3.2, 0.2, z0 + 0.5), (2.2, 0.3, z0 + 0.45)], 0.07, "graphiteLt", n=6)
    L["status_lamp"](m, (-W / 2 + 0.2, D / 2 - 0.2, z0 + 0.2), r=0.08, collar="graphite")
    m.notes.append("nhà xưởng hậu cảnh; mặt chính +Y")


@prop("gantryCraneXL", (11.5, 5.2, 9.6), (2400, 520), "Cẩu Giàn Cảng Lớn")
def build_gantry(m):
    """cẩu giàn bờ (kiểu STS) trên trụ bê tông: bốn chân xanh ngọc trên xe ray tối (dải cảnh báo), dầm cổng, khung chữ A,
    cần kem dạng hộp vươn +X ra biển (đuôi −X ngắn), dây giằng thép tối, buồng máy kem có LED + biển mã, xe con + cabin kính
    + móc, đèn hiệu đỉnh."""
    b = m.part()
    pier(b, 5.0, 5.4, fenders=("+x",))
    lx, ly = 1.7, 2.0
    zp = 5.2
    for sx in (-1, 1):
        b.box((0.7, 4.6, 0.12), (sx * lx, 0, 0.11), "graphite", bevel=0.0, bev="none", detail=True)  # ray
        for sy in (-1, 1):
            b.box((0.8, 0.9, 0.45), (sx * lx, sy * ly, 0.3), "graphite", bevel=0.04)
            L["hazard_strip"](m, (sx * lx, sy * ly + sy * 0.452, 0.3), 0.7, 0.18, face="+y" if sy > 0 else "-y")
            b.sweep([(sx * lx, sy * ly, 0.5), (sx * lx * 0.9, sy * ly, zp)], L["rectp"](0.42, 0.42), "housing", side=(0, 1, 0))
        b.box((0.36, 2 * ly + 0.4, 0.5), (sx * lx * 0.9, 0, zp + 0.25), "housing", bevel=0.04)  # dầm ngang dọc ray
        b.sweep([(sx * lx * 0.9, -ly, 1.6), (sx * lx * 0.9, ly, 1.6)], L["rectp"](0.18, 0.22), "housingDk", side=(1, 0, 0))
    for sy in (-1, 1):
        b.box((2 * lx + 0.4, 0.4, 0.45), (0, sy * ly, zp + 0.25), "housing", bevel=0.04)
    # cần (hộp kem) dọc X, ngay trên dầm
    zb = zp + 0.95
    b.box((10.8, 0.9, 0.55), (0.9, 0, zb), "panelLt", bevel=0.04)
    b.box((10.8, 0.95, 0.06), (0.9, 0, zb - 0.27), "graphite", bevel=0.0, bev="none")
    for sy in (-1, 1):
        for k in range(10):
            b.box((0.05, 0.02, 0.4), (-4.0 + k * 1.05, sy * 0.46, zb), "creamDk", bevel=0.0, bev="none", detail=True,
                  drop=(("-y",) if sy > 0 else ("+y",)))
        led_box(m, (9.5, 0.02, 0.05), (1.0, sy * 0.465, zb - 0.2))
    for sx in (-1, 1):
        for sy in (-1, 1):
            L["hazard_strip"](m, (0.9 + sx * 5.2, sy * 0.47, zb), 0.36, 0.18, face="+y" if sy > 0 else "-y")
    # khung chữ A + dây giằng
    za = zp + 3.9
    for sy in (-1, 1):
        b.sweep([(-lx * 0.9, sy * ly * 0.6, zp + 0.5), (-0.2, sy * 0.35, za)], L["rectp"](0.24, 0.24), "housing", side=(0, 1, 0))
        b.sweep([(lx * 0.9, sy * ly * 0.6, zp + 0.5), (-0.2, sy * 0.35, za)], L["rectp"](0.24, 0.24), "housing", side=(0, 1, 0))
        L["tube"](b, [(-0.2, sy * 0.3, za), (6.0, sy * 0.4, zb + 0.28)], 0.045, "graphite", n=5)
        L["tube"](b, [(-0.2, sy * 0.3, za - 0.2), (3.0, sy * 0.4, zb + 0.28)], 0.04, "graphite", n=5)
        L["tube"](b, [(-0.2, sy * 0.3, za), (-4.2, sy * 0.4, zb + 0.28)], 0.045, "graphite", n=5)
    b.box((0.5, 1.0, 0.3), (-0.2, 0, za + 0.1), "graphite", bevel=0.03)
    L["status_lamp"](m, (-0.2, 0, za + 0.28), r=0.1, collar="graphite")
    # buồng máy (đuôi cần) + LED + biển mã
    b.box((2.2, 1.6, 1.0), (-3.2, 0, zb + 0.75), "panelLt", bevel=0.05)
    b.box((2.3, 1.7, 0.1), (-3.2, 0, zb + 1.3), "housingDk", bevel=0.03)
    led_box(m, (1.8, 0.02, 0.06), (-3.2, -0.81, zb + 1.05))
    b.box((0.7, 0.03, 0.4), (-2.6, -0.81, zb + 0.6), "void", bevel=0.0, bev="none")
    for k, ww in enumerate((0.06, 0.03, 0.09, 0.03)):
        b.box((ww, 0.02, 0.22), (-2.85 + k * 0.13, -0.83, zb + 0.62), "panelLt", bevel=0.0, bev="none")
    L["vent"](b, (-4.31, 0, zb + 0.75), 0.8, 0.5, "-x", n=3, key="graphite", slat="steelLt")
    # xe con + cabin + móc
    b.box((1.0, 1.1, 0.35), (4.2, 0, zb - 0.45), "housingDk", bevel=0.04)
    b.box((0.7, 0.7, 0.55), (4.0, -0.25, zb - 0.95), "panelLt", bevel=0.04)
    b.box((0.72, 0.5, 0.25), (4.0, -0.3, zb - 0.9), "glassDk", bevel=0.0, bev="none")
    for sy in (-0.2, 0.2):
        b.cyl(0.02, 0.02, 2.2, (4.45, sy, zb - 1.75), "graphite", segs=4, bevel=0.0)
    b.box((0.9, 0.45, 0.18), (4.45, 0, zb - 2.9), "stripe", bevel=0.03)
    m.notes.append("cẩu giàn hậu cảnh; cần vươn +X (ra biển)")


@prop("siloCluster", (4.6, 4.6, 8.2), (2000, 420), "Cụm Si-lô")
def build_silos(m):
    """cụm 4 si-lô vỏ kem đai xanh ngọc trên trụ bê tông, chóp nón thép tối, hành lang băng tải trên đỉnh nối nhà tháp đầu kem
    (dải đèn), băng tải xiên xuống bến, thang lồng, biển mã"""
    b = m.part()
    pier(b, 4.6, 4.6, fenders=("+y",))
    H = 5.4
    for sx in (-1, 1):
        for sy in (-1, 1):
            x, y = sx * 1.02, sy * 1.02
            b.lathe([(0.92, 0.05), (0.92, 0.6), (0.95, 0.66), (0.95, 1.9), (0.95, 3.4), (0.95, H - 0.1), (0.92, H)], (x, y, 0),
                    "panelLt", segs=16, cap_bot=False, cap_top=False, row_keys={0: "graphite", 1: "housing", 3: "housing"})
            b.lathe([(0.94, H), (0.4, H + 0.55), (0.18, H + 0.62), (0.0, H + 0.62)], (x, y, 0), "graphite", segs=16, cap_bot=False)
            led_box(m, (0.2, 0.02, 0.6), (x, y - sy * 0.0 + (0.955 if sy > 0 else -0.955), 2.7))
    # hành lang trên đỉnh + nhà tháp đầu
    zg = H + 0.8
    b.box((4.0, 0.6, 0.5), (0, 0, zg), "housing", bevel=0.04)
    b.box((4.0, 0.62, 0.06), (0, 0, zg + 0.28), "graphite", bevel=0.0, bev="none")
    led_box(m, (3.6, 0.02, 0.06), (0, -0.315, zg - 0.05))
    b.box((1.3, 1.3, 1.6), (2.4, 0, zg + 0.3), "panelLt", bevel=0.05)
    b.box((1.4, 1.4, 0.1), (2.4, 0, zg + 1.15), "housingDk", bevel=0.03)
    b.box((1.1, 0.03, 0.35), (2.4, -0.66, zg + 0.6), "glassDk", bevel=0.0, bev="none")
    L["status_lamp"](m, (2.4, 0, zg + 1.2), r=0.09, collar="graphite")
    # băng tải xiên từ nhà tháp xuống mặt trụ
    b.sweep([(2.4, 0.0, zg - 0.4), (2.4, 2.1, 0.5)], L["rectp"](0.5, 0.35), "housing", side=(1, 0, 0))
    b.sweep([(2.4, 0.0, zg - 0.2), (2.4, 2.1, 0.7)], L["rectp"](0.52, 0.05), "graphite", side=(1, 0, 0))
    for t in (0.3, 0.65):
        b.box((0.16, 0.16, (zg - 0.4) * (1 - t) + 0.5 * t), (2.4, 2.1 * t, ((zg - 0.4) * (1 - t) + 0.5 * t) / 2), "graphite",
              bevel=0.0, bev="none")
    # thang lồng ở si-lô trước trái
    for k in range(2):
        b.box((0.04, 0.04, H), (-1.02 - 0.18 + k * 0.36, -2.0, H / 2), "graphite", bevel=0.0, bev="none")
    for k in range(9):
        b.box((0.4, 0.03, 0.03), (-1.02, -2.0, 0.4 + k * 0.6), "graphite", bevel=0.0, bev="none", detail=True)
    b.box((0.9, 0.03, 0.5), (1.02, -1.98, 1.2), "void", bevel=0.0, bev="none")
    for k, ww in enumerate((0.07, 0.03, 0.1, 0.03)):
        b.box((ww, 0.02, 0.26), (0.75 + k * 0.15, -2.0, 1.24), "panelLt", bevel=0.0, bev="none")
    m.notes.append("cụm si-lô hậu cảnh")


@prop("coolingTower", (5.2, 5.2, 6.2), (900, 260), "Tháp Làm Mát")
def build_cooling(m):
    """tháp làm mát hyperboloid bê tông: chân cột xiên tối, thân cong hai đai xanh ngọc, miệng trên có vành thép + lòng tối,
    trụ bê tông dưới"""
    b = m.part()
    pier(b, 5.4, 5.4, fenders=())
    n = 16
    b.lathe([(2.45, 0.05), (2.45, 0.55)], (0, 0, 0), "graphite", segs=n, cap_bot=False, cap_top=False)
    prof = [(2.35, 0.55), (2.15, 1.4), (2.11, 1.62), (1.85, 2.6), (1.62, 3.8), (1.6, 4.6), (1.61, 4.82), (1.7, 5.4), (1.82, 6.0)]
    b.lathe(prof, (0, 0, 0), "conc", segs=n, cap_bot=False, cap_top=False, row_keys={1: "housing", 5: "housing"})
    b.lathe([(1.82, 6.0), (1.92, 6.02), (1.92, 6.1), (1.66, 6.1), (1.66, 5.2)], (0, 0, 0), "graphite", segs=n,
            cap_bot=False, cap_top=False, row_keys={3: "glassDk"})
    b.cyl(1.6, 1.6, 0.02, (0, 0, 5.2), "glassDk", segs=n, bevel=0.0)
    for k in range(12):
        a = TAU * k / 12
        b.sweep([(2.45 * math.cos(a), 2.45 * math.sin(a), 0.05), (2.35 * math.cos(a + 0.2), 2.35 * math.sin(a + 0.2), 0.6)],
                L["rectp"](0.12, 0.12), "concDk", side=(0, 0, 1), detail=True)
    L["status_lamp"](m, (1.86, 0, 6.12), r=0.09, collar="graphite")
    m.notes.append("tháp làm mát hậu cảnh")


@prop("centralTower", (3.4, 3.4, 12.5), (1500, 360), "Tháp Điều Phối")
def build_tower(m):
    """tháp điều phối trung tâm (mốc chân trời): bệ khối kem bậc, thân bát giác khung xanh ngọc ốp kem có dải đèn đứng,
    hai sàn vòng thép tối lan can vàng, buồng quan sát kính tối có vòng đèn, cột ăng-ten + đèn hiệu"""
    b = m.part()
    pier(b, 3.6, 3.6, fenders=())
    b.box((3.0, 3.0, 1.6), (0, 0, 0.85), "panelLt", bevel=0.06)
    b.box((3.06, 3.06, 0.12), (0, 0, 0.3), "graphite", bevel=0.0, bev="none")
    b.box((2.4, 2.4, 0.5), (0, 0, 1.9), "housing", bevel=0.05)
    led_box(m, (2.0, 0.02, 0.06), (0, -1.51, 1.45))
    H = 9.4
    b.lathe([(0.95, 2.15), (0.95, 3.0), (0.85, 6.0), (0.78, H)], (0, 0, 0), "panelLt", segs=8, cap_bot=False, cap_top=False,
            row_keys={1: "panelLt"})
    for k in range(8):
        a = TAU * k / 8
        b.sweep([(0.98 * math.cos(a), 0.98 * math.sin(a), 2.15), (0.81 * math.cos(a), 0.81 * math.sin(a), H)], L["rectp"](0.1, 0.1),
                "housing", side=(0, 0, 1))
    for k in (1, 5):
        a = TAU * k / 8 + TAU / 16
        g = m.glow("led")
        g.sweep([(0.93 * math.cos(a), 0.93 * math.sin(a), 3.0), (0.8 * math.cos(a), 0.8 * math.sin(a), H - 0.6)], L["rectp"](0.08, 0.03),
                "status", side=(0, 0, 1))
        if g is not m.one:
            g.no_ao = True
    for z, r in ((4.6, 1.35), (7.4, 1.25)):
        b.cyl(r, r, 0.12, (0, 0, z), "graphite", segs=12, bevel=0.0)
        rail = [(r * 0.97 * math.cos(TAU * i / 12), r * 0.97 * math.sin(TAU * i / 12), z + 0.4) for i in range(12)]
        b.sweep(rail, L["circ"](0.035, 4), "stripe", side=(0, 0, 1), closed_path=True, rnd=True)
    b.lathe([(0.8, H), (1.25, H + 0.25), (1.3, H + 0.75), (1.1, H + 1.0), (0.4, H + 1.15), (0.0, H + 1.2)], (0, 0, 0), "panelLt",
            segs=12, row_keys={1: "glassDk", 3: "housingDk"})
    g = m.glow("led")
    g.lathe([(1.27, H + 0.42), (1.29, H + 0.52)], (0, 0, 0), "status", segs=12, cap_bot=False, cap_top=False)
    if g is not m.one:
        g.no_ao = True
    b.cyl(0.06, 0.03, 1.6, (0, 0, H + 1.95), "graphite", segs=6, bevel=0.0)
    L["status_lamp"](m, (0, 0, H + 2.75), r=0.1, collar="graphite")
    m.notes.append("tháp điều phối hậu cảnh (mốc chân trời)")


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
        import subprocess
        node = os.environ.get("FP1_NODE", "node")
        # gỡ z-fighting rồi đồng bộ tris.lod0 / lod1 của models.json với GLB (fix xoá mặt khuất) — ZFIGHT.md
        subprocess.run([node, os.path.join("scripts", "glb-zfight-fix.mjs"), f, f], cwd=L["ROOT"], check=True)
        subprocess.run([node, os.path.join("scripts", "factory-tris-sync.mjs"), os.path.dirname(f)], cwd=L["ROOT"], check=True)
        if "--meshopt" in argv:
            subprocess.run([os.environ.get("FP1_NODE", "node"), os.path.join("scripts", "glb-meshopt.mjs"), f, "--lit"],
                           cwd=L["ROOT"], check=True)
    if "--render" in argv:
        shots = argv[argv.index("--render") + 1] if len(argv) > argv.index("--render") + 1 and not argv[argv.index("--render") + 1].startswith("--") else None
        if shots:
            L["render_sheets"](res, shots, os.path.join(shots, "tiles"))


main()
