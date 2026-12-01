"""
Trạm Kinh Tuyến của Quần đảo Mạch Nguồn (B5 — cửa phóng theo cửa sổ, docs/ai-reviews/factory-map/PLAN.md "B5 — Trạm Kinh Tuyến").
Thiết kế gốc, dựng bằng bpy / bmesh qua bộ dựng của scripts/factory-models.py (MB, Model, AO đỉnh, LOD1, màu đỉnh COLOR_0 RGB +
alpha = vai trò) — cùng quy ước: 1 ô = 1 đơn vị, +X = hướng PHÓNG (mặt xuất hàng của bệ đón), tên node = id mẫu, LOD1 = `<id>_LOD1`,
đèn = lá vật liệu glow_status. Ngôn ngữ A1d / art lượt 2: khối tối làm nền + mảng kem sáng + MỘT màu chức năng (Trạm Kinh Tuyến =
ngọc acCyan cho cuộn từ, tím acViolet cho đường bay), mép vát bắt sáng toon, chi tiết đọc được ở 25–40 px. Texture VẼ TAY (tex/
orbit_plates.webp) do renderer phủ lên theo chiếu hộp — mẫu chỉ mang bảng màu × AO.

  orbitLauncher    — cửa phóng thường: bệ khối tối, phễu kem phía sau (−X), đường ray phóng hai thanh dốc lên về +X qua BA vòng cuộn
                     từ (`orbitLauncher_glow` — renderer sáng dần theo độ đầy phễu, chớp khi phóng), nôi khoang ở chân ray.
  orbitLauncherBig — cửa phóng lớn: cùng ngôn ngữ, ray dài + cao hơn, NĂM vòng cuộn, phễu rộng, hai trụ đỡ (đọc khác cửa thường từ xa).
  orbitCatch       — bệ đón: sàn tròn có vòng đồng tâm + chữ V chỉ hướng xuất (+X), bốn cột dẫn hướng đầu đèn (`orbitCatch_glow` —
                     renderer xanh = sẵn sàng, cam = đang dọn sàn), máng xuất hàng ra +X.
  orbitCapsule     — khoang chở hàng (bay theo cung giữa cửa phóng và bệ đón): thân thoi kem, chóp tối, bốn cánh đuôi, vạch ngọc.

Chạy (laptop, nền — KHÔNG dùng Blender MCP):
    blender -b --factory-startup -P scripts/factory-orbit.py -- --root <repo> --export --meshopt
Kết quả: public/world/factory/factory_orbit.glb (không đụng models.json / GLB khác). Cần tải CDN + dấu lib/world/assetVersions.json.
"""
import math
import os
import runpy
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
L = runpy.run_path(os.path.join(HERE, "factory-models.py"), run_name="fp1lib")
model = L["model"]
circ = L["circ"]
status_lamp = L["status_lamp"]
PAL = L["PAL"]
TAU = math.tau
OUT_NAME = "factory_orbit.glb"
IDS = []

PAL.update({
    "plinth": ("#2B3139", "fixed"),
    "plinthLt": ("#3E4752", "fixed"),
    "rail": ("#9AA6AD", "fixed"),
    "coil": ("#2F7F8C", "fixed"),
    "deck": ("#C9C2B2", "fixed"),
    "deckDk": ("#8E897E", "fixed"),
})


def orbit(mid, size, budget, label):
    IDS.append(mid)
    return model(mid, size, budget, "infra", label)


def launcher(m, big):
    b = m.part()
    L_ = 1.0 if big else 0.86
    # bệ: khối tối vát mép, mặt trên kem, gờ vàng hậu cần ở mép trước
    b.box((0.94, 0.9, 0.16), (0.0, 0.0, 0.08), "plinth", bevel=0.03)
    b.box((0.86, 0.82, 0.04), (0.0, 0.0, 0.18), "deck", bevel=0.012)
    b.box((0.06, 0.82, 0.03), (0.42, 0.0, 0.2), "stripe", bevel=0.0, bev="none", detail=True)
    # phễu nhận hàng (−X): thân kem hình thang, lòng tối, viền thép
    hw = 0.36 if big else 0.3
    b.box((0.3, hw * 2, 0.26), (-0.27, 0.0, 0.33), "cream", bevel=0.02, taper=(0.82, 0.82))
    b.box((0.22, hw * 1.6, 0.04), (-0.27, 0.0, 0.47), "void", bevel=0.0, bev="none", detail=True)
    b.box((0.3, hw * 2 + 0.02, 0.025), (-0.27, 0.0, 0.46), "steelLt", bevel=0.006)
    # ray phóng: hai thanh dốc lên về +X
    ang = math.radians(24 if big else 20)
    run = L_ * 0.78
    rise = math.tan(ang) * run
    z0 = 0.26
    for y in (-0.11, 0.11):
        b.sweep([(-0.12, y, z0), (-0.12 + run, y, z0 + rise)], circ(0.026, 6), "rail", side=(0, 0, 1), rnd=True)
    # dầm đỡ dưới ray
    b.sweep([(-0.05, 0.0, z0 - 0.04), (-0.12 + run * 0.92, 0.0, z0 + rise * 0.92 - 0.05)], circ(0.04, 6), "plinthLt", side=(0, 0, 1), rnd=True)
    legs = (0.35, 0.75) if big else (0.6,)
    for t in legs:
        x = -0.12 + run * t
        z = z0 + rise * t
        b.cyl(0.035, 0.045, z - 0.18, (x, 0.0, 0.18 + (z - 0.18) / 2), "steel", segs=8, bevel=0.0)
    # vòng cuộn từ (thân ngọc tối) + lá phát sáng mảnh bên trong mỗi vòng
    n = 5 if big else 3
    g = m.glow("glow")
    for i in range(n):
        t = 0.18 + 0.7 * i / max(1, n - 1)
        x = -0.12 + run * t
        z = z0 + rise * t
        rot = (0.0, -ang + math.pi / 2, 0.0)
        b.cyl(0.17, 0.17, 0.05, (x, 0.0, z), "coil", segs=16, axis="z", bevel=0.008, rot=rot)
        g.cyl(0.135, 0.135, 0.056, (x, 0.0, z), "status", segs=16, axis="z", bevel=0.0, rot=rot, caps=False)
    if g is not m.one:
        g.no_ao = True
    # nôi khoang ở chân ray
    b.box((0.16, 0.26, 0.05), (-0.08, 0.0, z0 - 0.01), "acCyan", bevel=0.01, detail=True)
    # tủ tụ điện cạnh bệ (mảng tối + vạch tím = Trạm Kinh Tuyến)
    b.box((0.18, 0.14, 0.22), (0.24, -0.34, 0.31), "housingDk", bevel=0.015)
    b.box((0.02, 0.1, 0.04), (0.33, -0.34, 0.36), "acViolet", bevel=0.0, bev="none", detail=True)
    if big:
        b.box((0.18, 0.14, 0.22), (0.24, 0.34, 0.31), "housingDk", bevel=0.015)
        b.box((0.02, 0.1, 0.04), (0.33, 0.34, 0.36), "acViolet", bevel=0.0, bev="none", detail=True)


@orbit("orbitLauncher", (0.94, 0.9, 0.62), (1600, 320), "Cửa Phóng")
def build_launcher(m):
    launcher(m, False)
    m.notes.append("cửa phóng thường; +X = hướng phóng; glow = vòng cuộn từ (renderer: sáng theo độ đầy phễu)")


@orbit("orbitLauncherBig", (0.94, 0.9, 0.82), (2100, 380), "Cửa Phóng Lớn")
def build_launcher_big(m):
    launcher(m, True)
    m.notes.append("cửa phóng lớn; ray dài, 5 vòng cuộn, phễu rộng, hai tủ tụ điện")


@orbit("orbitCatch", (0.94, 0.94, 0.46), (1500, 300), "Bệ Đón")
def build_catch(m):
    b = m.part()
    # đế vuông tối + sàn tròn kem, vòng đồng tâm thép / vàng
    b.box((0.94, 0.94, 0.12), (0.0, 0.0, 0.06), "plinth", bevel=0.03)
    b.lathe([(0.0, 0.0), (0.42, 0.0), (0.42, 0.04), (0.4, 0.05), (0.0, 0.05)], (0, 0, 0.12), "deck", segs=24,
            row_keys={2: "deckDk", 3: "deckDk"})
    for r, k in ((0.3, "steelLt"), (0.18, "stripe")):
        b.lathe([(r, 0.0), (r + 0.025, 0.0), (r + 0.025, 0.012), (r, 0.012)], (0, 0, 0.17), k, segs=24, cap_bot=False, cap_top=False,
                detail=True)
    # chữ V chỉ hướng xuất (+X)
    for s in (-1, 1):
        b.box((0.16, 0.035, 0.012), (0.1, s * 0.05, 0.176), "arrow", bevel=0.0, bev="none", detail=True, rot=(0, 0, s * -0.6))
    # máng xuất hàng (+X)
    b.box((0.16, 0.3, 0.06), (0.42, 0.0, 0.15), "steel", bevel=0.01)
    b.box((0.14, 0.22, 0.02), (0.43, 0.0, 0.185), "void", bevel=0.0, bev="none", detail=True)
    # bốn cột dẫn hướng + đầu đèn
    for (x, y) in ((-0.36, -0.36), (-0.36, 0.36), (0.3, -0.36), (0.3, 0.36)):
        b.cyl(0.03, 0.036, 0.26, (x, y, 0.25), "steel", segs=8, bevel=0.0)
        b.cyl(0.05, 0.05, 0.03, (x, y, 0.15), "acViolet", segs=8, bevel=0.0, detail=True)
        status_lamp(m, (x, y, 0.38), r=0.045, collar="plinthLt")


@orbit("orbitCapsule", (0.36, 0.2, 0.2), (500, 120), "Khoang Chở Hàng")
def build_capsule(m):
    b = m.part()
    # thân thoi nằm dọc X: lathe quanh trục x
    prof = [(0.0, -0.17), (0.05, -0.15), (0.085, -0.08), (0.09, 0.04), (0.07, 0.12), (0.035, 0.17), (0.0, 0.18)]
    b.lathe(prof, (0, 0, 0.1), "ceramic", segs=12, axis="x", row_keys={0: "dark", 1: "dark", 5: "dark", 6: "dark"})
    b.lathe([(0.091, -0.01), (0.091, 0.02)], (0, 0, 0.1), "acCyan", segs=12, axis="x", cap_bot=False, cap_top=False, detail=True)
    for a in range(4):
        r = a * TAU / 4
        b.box((0.07, 0.012, 0.06), (-0.13, math.cos(r) * 0.09, 0.1 + math.sin(r) * 0.09), "acViolet", bevel=0.0, bev="none",
              rot=(r, 0, 0))


def export_orbit(res):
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
    print(f"[orbit] xuất {OUT_NAME}: {os.path.getsize(path) / 1024:.1f} KiB")
    return path


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    sc, res = L["build_all"](IDS)
    if "--export" in argv:
        f = export_orbit(res)
        import subprocess
        node = os.environ.get("FP1_NODE", "node")
        # cùng pipeline với factory-water.py: gỡ z-fighting → nén meshopt → gỡ lần hai (lượng tử hoá làm lộ cặp mặt đồng phẳng) → nén lại
        subprocess.run([node, os.path.join("scripts", "glb-zfight-fix.mjs"), f, f], cwd=L["ROOT"], check=True)
        if "--meshopt" in argv:
            subprocess.run([node, os.path.join("scripts", "glb-meshopt.mjs"), f, "--lit"], cwd=L["ROOT"], check=True)
            subprocess.run([node, os.path.join("scripts", "glb-zfight-fix.mjs"), f, f], cwd=L["ROOT"], check=True)
            subprocess.run([node, os.path.join("scripts", "glb-meshopt.mjs"), f, "--lit"], cwd=L["ROOT"], check=True)


main()
