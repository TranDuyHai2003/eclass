"""
"Thế giới sống" của Quần đảo Mạch Nguồn (Lượt Vui — docs/ai-reviews/factory-map/PLAN.md "Lượt Vui — cảm giác chơi + VFX").
Thiết kế gốc, dựng bằng bpy / bmesh qua bộ dựng của scripts/factory-models.py (MB, Model, AO đỉnh, LOD1, màu đỉnh COLOR_0 RGB +
alpha = vai trò) — cùng quy ước: 1 ô = 1 đơn vị, +X = hướng "trước", tên node = id mẫu, LOD1 = `<id>_LOD1`.

  lifeDrone  — drone chở kiện: thân lõi tối + mái kem, dải ngọc, 4 tay + bầu mô-tơ + vòng bảo vệ vàng, kiện gỗ treo bằng 2 dây.
               Gốc = tâm thân. Cánh quạt KHÔNG gắn ở đây (renderer quay riêng `lifeRotor` ở 4 đầu tay, xem ROTOR_AT).
  lifeRotor  — cánh quạt hai lá (gốc = trục), quay quanh trục đứng.
  lifeGull   — chim biển: thân trắng, cánh xám đầu cánh than; sải cánh theo trục Y (Blender) — renderer vỗ cánh trong vertex
               shader theo khoảng cách tới trục thân (|z| sau khi xuất Y-up).

Chạy (laptop, nền):
    blender -b --factory-startup -P scripts/factory-life.py -- --root <repo> --export --meshopt
Kết quả: public/world/factory/factory_life.glb (không đụng models.json / GLB khác). Cần tải CDN + dấu lib/world/assetVersions.json.
"""
import math
import os
import runpy
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
L = runpy.run_path(os.path.join(HERE, "factory-models.py"), run_name="fp1lib")
model = L["model"]
circ = L["circ"]
TAU = math.tau
OUT_NAME = "factory_life.glb"
IDS = []

# đầu tay drone (toạ độ mẫu, Blender) — FactoryLife.tsx dùng cùng số (đổi trục: x, z, −y)
ROTOR_AT = [(0.2, 0.2, 0.075), (0.2, -0.2, 0.075), (-0.2, 0.2, 0.075), (-0.2, -0.2, 0.075)]


def life(mid, size, budget, label):
    IDS.append(mid)
    return model(mid, size, budget, "infra", label)


@life("lifeDrone", (0.62, 0.62, 0.5), (1200, 260), "Drone Chở Kiện")
def build_drone(m):
    b = m.part()
    # thân: lõi tối + vỏ kem mái phẳng (cùng ngôn ngữ khối A1d: mảng sáng trên nền tối + một màu chức năng)
    b.box((0.26, 0.19, 0.09), (0, 0, 0.0), "bay", bevel=0.02, bev="all")
    b.box((0.3, 0.22, 0.05), (0, 0, 0.065), "roof", bevel=0.02, taper=(0.86, 0.84))
    b.box((0.31, 0.035, 0.012), (0, 0, 0.092), "acCyan", bevel=0.0, bev="none")
    # mắt cảm biến phía trước + đèn ngọc
    b.cyl(0.03, 0.03, 0.03, (0.14, 0, 0.0), "glass", segs=10, axis="x", bevel=0.005)
    b.box((0.012, 0.09, 0.016), (0.147, 0, 0.04), "acCyan", bevel=0.0, bev="none", detail=True)
    # tay + bầu mô-tơ + vòng bảo vệ
    for (x, y, z) in ROTOR_AT:
        a = math.atan2(y, x)
        b.box((0.24, 0.032, 0.026), (x * 0.52, y * 0.52, 0.03), "darkLt", bevel=0.006, rot=(0, 0, a))
        b.cyl(0.034, 0.03, 0.06, (x, y, 0.04), "steel", segs=10, bevel=0.006)
        b.cyl(0.036, 0.036, 0.012, (x, y, 0.012), "acCyan", segs=10, bevel=0.0, detail=True)
        ring = [(x + 0.12 * math.cos(TAU * i / 14), y + 0.12 * math.sin(TAU * i / 14), 0.07) for i in range(14)]
        b.sweep(ring, circ(0.011, 4), "stripe", side=(0, 0, 1), closed_path=True, rnd=True)
    # chân đáp
    for s in (-1, 1):
        b.box((0.22, 0.016, 0.016), (0, s * 0.085, -0.075), "dark", bevel=0.0, bev="none")
        b.box((0.016, 0.016, 0.05), (0.07, s * 0.085, -0.05), "dark", bevel=0.0, bev="none", detail=True)
        b.box((0.016, 0.016, 0.05), (-0.07, s * 0.085, -0.05), "dark", bevel=0.0, bev="none", detail=True)
    # kiện treo
    for s in (-1, 1):
        b.cyl(0.005, 0.005, 0.16, (0, s * 0.05, -0.13), "rubber", segs=4, bevel=0.0)
    b.box((0.2, 0.17, 0.15), (0, 0, -0.285), "wood", bevel=0.015, bev="all")
    for dz in (-0.33, -0.24):
        b.box((0.205, 0.175, 0.022), (0, 0, dz), "woodLt", bevel=0.0, bev="none", detail=True)
    b.box((0.08, 0.176, 0.05), (0.03, 0, -0.285), "acAmber", bevel=0.0, bev="none", detail=True)


@life("lifeRotor", (0.26, 0.26, 0.03), (90, 24), "Cánh Quạt Drone")
def build_rotor(m):
    b = m.part()
    b.cyl(0.022, 0.016, 0.022, (0, 0, 0.0), "steelLt", segs=8, bevel=0.0)
    for k in range(2):
        a = k * math.pi
        b.box((0.1, 0.026, 0.006), (0.06 * math.cos(a), 0.06 * math.sin(a), 0.004), "rubber", bevel=0.0, bev="none", rot=(0.18, 0, a))
        b.box((0.022, 0.028, 0.0065), (0.104 * math.cos(a), 0.104 * math.sin(a), 0.004), "stripe", bevel=0.0, bev="none", rot=(0.18, 0, a))


@life("lifeGull", (0.32, 0.62, 0.12), (420, 110), "Chim Biển")
def build_gull(m):
    b = m.part()
    # thân (tròn xoay dọc trục x), đầu, mỏ vàng, đuôi
    b.lathe([(0.0, -0.13), (0.03, -0.1), (0.045, -0.03), (0.042, 0.04), (0.03, 0.09), (0.0, 0.11)], (0, 0, 0), "ceramic", segs=8, axis="x")
    b.cyl(0.03, 0.026, 0.05, (0.11, 0, 0.02), "ceramic", segs=8, axis="x", bevel=0.0)
    b.cyl(0.012, 0.0, 0.05, (0.155, 0, 0.018), "stripe", segs=6, axis="x", bevel=0.0)
    b.prism([(-0.1, -0.045), (-0.17, -0.06), (-0.17, 0.06), (-0.1, 0.045)], -0.006, 0.006, "steelLt", bevel=0.0)
    # cánh: trong (xám nhạt) + ngoài (đầu cánh than), mỗi bên — phẳng trong mặt XY, sải theo Y
    for s in (-1, 1):
        inner = [(0.05, s * 0.035), (0.03, s * 0.17), (-0.05, s * 0.17), (-0.06, s * 0.035)]
        outer = [(0.03, s * 0.17), (-0.02, s * 0.3), (-0.05, s * 0.3), (-0.05, s * 0.17)]
        b.prism(inner, 0.0, 0.012, "steelLt", bevel=0.0)
        b.prism(outer, 0.0, 0.01, "dark", bevel=0.0)


def export_life(res):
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
    print(f"[life] xuất {OUT_NAME}: {os.path.getsize(path) / 1024:.1f} KiB")
    return path


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    sc, res = L["build_all"](IDS)
    if "--export" in argv:
        f = export_life(res)
        if "--meshopt" in argv:
            import subprocess
            subprocess.run([os.environ.get("FP1_NODE", "node"), os.path.join("scripts", "glb-meshopt.mjs"), f, "--lit"], cwd=L["ROOT"], check=True)
    if "--render" in argv:
        i = argv.index("--render")
        shots = argv[i + 1] if len(argv) > i + 1 and not argv[i + 1].startswith("--") else None
        if shots:
            L["render_sheets"](res, shots, os.path.join(shots, "tiles"))


main()
