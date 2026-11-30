"""
Đường thuỷ của Quần đảo Mạch Nguồn (B4 — sà lan + tín hiệu, docs/ai-reviews/factory-map/PLAN.md "B4 — sà lan + tín hiệu + bài 22–24").
Thiết kế gốc, dựng bằng bpy / bmesh qua bộ dựng của scripts/factory-models.py (MB, Model, AO đỉnh, LOD1, màu đỉnh COLOR_0 RGB +
alpha = vai trò) — cùng quy ước: 1 ô = 1 đơn vị, +X = hướng "trước" (mũi sà lan / mặt bến quay vào bờ), tên node = id mẫu,
LOD1 = `<id>_LOD1`, đèn = lá vật liệu glow_status. Ngôn ngữ A1d / art lượt 2: khối tối làm nền + mảng kem sáng + MỘT màu chức
năng (hậu cần = vàng tín hiệu acLogi; nước = ngọc acCyan), mép vát bắt sáng toon, chi tiết đọc được ở 25–40 px.

  waterBarge   — sà lan chở kiện: thân thép tối đáy bằng mũi vát, mạn kem có dải vàng hậu cần, khoang hàng hở (kiện do renderer xếp
                 theo số món), ca-bin lái phía đuôi (−X) kính ngọc + cột đèn + đèn trạng thái (`waterBarge_glow`), lốp chắn va
                 hai mạn. Gốc = mặt nước (mạn nổi ~0,16).
  waterCrate   — kiện hàng trên sà lan (renderer xếp 3 × 4 theo số món đang chở).
  waterDock    — bến CẬP MẠN (lượt 5): cầu tàu thép lưới dọc mép bờ (+X), khoang nước trống cho sà lan đậu ngang, lốp chắn va,
                 trụ neo ngoài khoang, cần cẩu vươn ra trên khoang; bảng vai (`waterDock_glow` — renderer tô vàng = bốc, ngọc = dỡ).
  waterSignal  — đèn khối: phao trụ + cột + đầu đèn HAI mặt (`waterSignal_lampA` nhìn về +X, `waterSignal_lampB` về −X — renderer
                 tô đỏ / xanh theo khối phía bên kia).
  waterChain   — đèn xích (đặt chỗ nguyên tuyến): như đèn khối + vành tím ba tầng + chóp mũi tên (đọc khác đèn khối từ xa).
  waterBuoy    — phao luồng nhỏ (viền luồng, renderer rải theo mép ô luồng).
  waterMoor    — ô sà lan (bến đậu): cụm cọc gỗ + bảng số, mặt nước có vòng phao.

Chạy (laptop, nền — KHÔNG dùng Blender MCP):
    blender -b --factory-startup -P scripts/factory-water.py -- --root <repo> --export --meshopt [--render <thư mục ảnh>]
Kết quả: public/world/factory/factory_water.glb (không đụng models.json / GLB khác). Cần tải CDN + dấu lib/world/assetVersions.json.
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
OUT_NAME = "factory_water.glb"
IDS = []

PAL.update({
    "hull": ("#2A3138", "fixed"),
    "hullLt": ("#3C4651", "fixed"),
    "conc": ("#C2BDB0", "fixed"),
    "concDk": ("#8F8B82", "fixed"),
    "grate": ("#59636C", "fixed"),
    "float": ("#E5684C", "fixed"),
})


def water(mid, size, budget, label):
    IDS.append(mid)
    return model(mid, size, budget, "infra", label)


def fenders(b, xs, y, z, r=0.045):
    """lốp chắn va treo mạn (trụ nằm, cao su tối)"""
    for x in xs:
        b.cyl(r, r, 0.05, (x, y, z), "rubber", segs=8, axis="y", bevel=0.0, detail=True)


@water("waterBarge", (0.92, 0.56, 0.5), (1700, 320), "Sà Lan Chở Kiện")
def build_barge(m):
    b = m.part()
    bm = b.bm
    Vector = L["Vector"]
    # thân: mặt cắt đáy bằng, mũi (+X) vát lên, đuôi vuông — 6 mặt cắt × 5 đỉnh
    xs = [-0.44, -0.4, -0.1, 0.2, 0.36, 0.46]
    half = [0.25, 0.27, 0.28, 0.28, 0.25, 0.17]
    keel = [-0.05, -0.07, -0.08, -0.08, -0.05, 0.05]
    deck = 0.13
    secs = []
    for x, w, k in zip(xs, half, keel):
        secs.append([bm.verts.new((x, -w, deck)), bm.verts.new((x, -w * 0.9, k + 0.02)), bm.verts.new((x, 0.0, k)),
                     bm.verts.new((x, w * 0.9, k + 0.02)), bm.verts.new((x, w, deck))])
    for i in range(len(secs) - 1):
        a, c = secs[i], secs[i + 1]
        for k in range(4):
            bm.faces.new([a[k], a[k + 1], c[k + 1], c[k]])
    bm.faces.new([secs[0][4], secs[0][3], secs[0][2], secs[0][1], secs[0][0]])
    bm.faces.new(list(secs[-1]))
    b._finish("hull", (), None)
    # mạn kem + dải vàng hậu cần (đọc "chở hàng" từ xa)
    for i in range(len(xs) - 1):
        for s in (-1, 1):
            p0 = Vector((xs[i], s * half[i], deck))
            p1 = Vector((xs[i + 1], s * half[i + 1], deck))
            b.sweep([p0, p1], [(-0.016, -0.035), (0.016, -0.035), (0.016, 0.03), (-0.016, 0.03)], "roof", side=(0, 0, 1))
            b.sweep([p0 + Vector((0, 0, -0.05)), p1 + Vector((0, 0, -0.05))], [(-0.004, -0.012), (0.004, -0.012), (0.004, 0.012), (-0.004, 0.012)],
                    "acLogi", side=(0, 0, 1))
    # boong + khoang hàng (lòng tối, kiện đặt vào đây — mặt khoang z = 0,1)
    b.prism([(x, -w * 0.95) for x, w in zip(xs, half)] + [(x, w * 0.95) for x, w in reversed(list(zip(xs, half)))][1:], deck - 0.03, deck,
            "grate", bevel=0.0)
    b.box((0.5, 0.42, 0.03), (0.05, 0, deck - 0.012), "void", bevel=0.0, bev="none")
    for x in (-0.2, 0.3):
        b.box((0.03, 0.44, 0.05), (x, 0, deck + 0.015), "hullLt", bevel=0.006)
    # ca-bin lái ở đuôi
    b.box((0.18, 0.34, 0.17), (-0.33, 0, deck + 0.09), "roof", bevel=0.02)
    b.box((0.22, 0.38, 0.03), (-0.33, 0, deck + 0.19), "hullLt", bevel=0.01, bev="top")
    b.box((0.012, 0.26, 0.06), (-0.236, 0, deck + 0.12), "glass", bevel=0.0, bev="none", drop=("-x",))
    for s in (-1, 1):
        b.box((0.1, 0.012, 0.05), (-0.33, s * 0.171, deck + 0.12), "glass", bevel=0.0, bev="none", detail=True)
    b.cyl(0.012, 0.012, 0.16, (-0.38, 0.1, deck + 0.28), "steel", segs=6, bevel=0.0)
    status_lamp(m, (-0.38, 0.1, deck + 0.36), r=0.05, collar="hull")
    # mũi: cột buộc + đèn đỏ / xanh mạn (sơn — không phát sáng)
    b.cyl(0.02, 0.02, 0.05, (0.4, 0, deck + 0.02), "steelLt", segs=8, bevel=0.0, detail=True)
    b.box((0.03, 0.02, 0.02), (0.3, -0.27, deck + 0.04), "acCoral", bevel=0.0, bev="none", detail=True)
    b.box((0.03, 0.02, 0.02), (0.3, 0.27, deck + 0.04), "acGreen", bevel=0.0, bev="none", detail=True)
    fenders(b, (-0.25, 0.0, 0.22), 0.29, deck - 0.05)
    fenders(b, (-0.25, 0.0, 0.22), -0.29, deck - 0.05)
    m.notes.append("sà lan; gốc tại mặt nước, mũi +X; khoang hàng mặt z = 0,1 (three y), 3 × 4 ô kiện tâm x ∈ {−0,1; 0,04; 0,18; 0,32}, z ∈ {−0,13; 0; 0,13}")


@water("waterCrate", (0.13, 0.12, 0.1), (120, 24), "Kiện Trên Sà Lan")
def build_crate(m):
    b = m.part()
    b.box((0.13, 0.115, 0.1), (0, 0, 0.05), "wood", bevel=0.012, bev="all")
    for z in (0.025, 0.075):
        b.box((0.134, 0.119, 0.012), (0, 0, z), "woodLt", bevel=0.0, bev="none", detail=True)
    b.box((0.04, 0.12, 0.03), (0.02, 0, 0.05), "acLogi", bevel=0.0, bev="none", detail=True)


@water("waterDock", (1.0, 1.0, 1.1), (1900, 360), "Bến Sà Lan")
def build_dock(m):
    """lượt 5: BẾN CẬP MẠN — cầu tàu là dải sàn dọc mép +X (phía bờ), khoang nước giữa ô để trống cho sà lan đậu ngang (trước: sàn lưới
    phủ kín ô → sà lan đậu bị sàn che mất, chỉ thấy kiện lòi lên)."""
    b = m.part()
    top = 0.16
    px0, px1 = 0.2, 0.47           # cầu tàu: x ∈ [0,2; 0,47]
    pc = (px0 + px1) / 2
    # cọc bê tông dưới cầu tàu + giằng
    for y in (-0.38, 0.0, 0.38):
        b.cyl(0.06, 0.07, 0.5, (pc, y, top - 0.27), "conc", segs=10, bevel=0.01)
        b.cyl(0.075, 0.075, 0.04, (pc, y, -0.03), "concDk", segs=10, bevel=0.0, detail=True)
    b.box((0.04, 0.8, 0.05), (pc, 0, -0.06), "concDk", bevel=0.008)
    # sàn lưới thép + viền vàng mép nước + mép gỗ chắn va
    b.box((px1 - px0, 0.94, 0.05), (pc, 0, top - 0.025), "grate", bevel=0.012)
    b.box((0.035, 0.94, 0.035), (px0 + 0.018, 0, top + 0.012), "stripe", bevel=0.006)
    for s in (-1, 1):
        b.box((px1 - px0, 0.035, 0.035), (pc, s * 0.452, top + 0.012), "stripe", bevel=0.006)
    b.box((0.05, 0.9, 0.09), (px0 - 0.02, 0, top - 0.07), "woodDk", bevel=0.01)
    # lốp chắn va treo mặt nước của cầu tàu (sà lan tì vào đây)
    for y in (-0.3, 0.0, 0.3):
        b.cyl(0.042, 0.042, 0.05, (px0 - 0.055, y, top - 0.09), "rubber", segs=8, axis="x", bevel=0.0, detail=True)
    # trụ neo ngoài khoang (hai đầu phía biển) — đọc thành "ô đậu" kể cả khi chưa có sà lan
    for y in (-0.41, 0.41):
        b.cyl(0.05, 0.06, 0.36, (-0.41, y, top - 0.2), "conc", segs=10, bevel=0.008)
        b.cyl(0.03, 0.035, 0.05, (-0.41, y, top + 0.0), "hull", segs=8, bevel=0.006)
        b.cyl(0.042, 0.042, 0.012, (-0.41, y, top + 0.03), "steelLt", segs=8, bevel=0.0, detail=True)
    # bảng vai (glow — renderer tô vàng bốc / ngọc dỡ) trên trụ thấp cạnh bờ
    b.box((0.05, 0.05, 0.22), (0.41, -0.36, top + 0.11), "hull", bevel=0.01)
    g = m.glow()
    g.box((0.03, 0.16, 0.1), (0.41, -0.36, top + 0.27), "status", bevel=0.008)
    # cần cẩu nhỏ trên cầu tàu: chân + tháp + cần VƯƠN RA khoang nước (−X, trên sà lan) + móc
    cx, cy = 0.36, 0.3
    b.cyl(0.08, 0.09, 0.06, (cx, cy, top + 0.03), "hull", segs=10, bevel=0.01)
    b.box((0.09, 0.09, 0.5), (cx, cy, top + 0.3), "acLogi", bevel=0.014)
    b.box((0.12, 0.12, 0.08), (cx, cy, top + 0.56), "roof", bevel=0.014)
    b.box((0.6, 0.06, 0.05), (cx - 0.24, cy, top + 0.62), "acLogi", bevel=0.01)
    b.box((0.12, 0.07, 0.07), (cx + 0.09, cy, top + 0.62), "hull", bevel=0.01)
    b.cyl(0.006, 0.006, 0.24, (-0.13, cy, top + 0.48), "dark", segs=4, bevel=0.0)
    b.box((0.06, 0.06, 0.04), (-0.13, cy, top + 0.35), "steelLt", bevel=0.006)
    # cọc buộc trên mép cầu tàu
    for y in (-0.2, 0.1):
        b.cyl(0.028, 0.032, 0.07, (px0 + 0.06, y, top + 0.035), "hull", segs=8, bevel=0.006)
        b.cyl(0.042, 0.042, 0.015, (px0 + 0.06, y, top + 0.075), "steelLt", segs=8, bevel=0.0, detail=True)
    m.notes.append("bến cập mạn (lượt 5): mặt +X quay vào bờ; cầu tàu x ∈ [0,2; 0,47], sàn z = 0,16; khoang nước x ∈ [−0,47; 0,2] — "
                   "sà lan đậu NGANG ở tâm khoang (x ≈ −0,13, mũi theo trục y)")


def signal_head(m, b, z, chain):
    """đầu đèn hai mặt: hộp tối + chụp che + hai đèn (lampA nhìn +X, lampB nhìn −X)"""
    b.box((0.12, 0.16, 0.2), (0, 0, z), "hull", bevel=0.016)
    for s in (-1, 1):
        b.box((0.05, 0.17, 0.03), (s * 0.07, 0, z + 0.085), "hull", bevel=0.006, detail=True)
        b.cyl(0.058, 0.058, 0.012, (s * 0.062, 0, z), "steelLt", segs=12, axis="x", bevel=0.0)
        g = m.glow("lampA" if s > 0 else "lampB")
        g.cyl(0.048, 0.048, 0.016, (s * 0.066, 0, z), "status", segs=12, axis="x", bevel=0.0)
        if g is not m.one:
            g.no_ao = True
    if chain:
        b.lathe([(0.0, 0.0), (0.07, 0.0), (0.0, 0.1)], (0, 0, z + 0.12), "acViolet", segs=8, cap_bot=True)


def build_signal_common(m, chain):
    b = m.part()
    # phao trụ + ống ngấn nước
    b.lathe([(0.0, -0.12), (0.2, -0.1), (0.24, 0.0), (0.24, 0.07), (0.16, 0.1), (0.0, 0.1)], (0, 0, 0), "hull", segs=14,
            row_keys={2: "stripe", 3: "stripe"})
    b.cyl(0.03, 0.026, 0.62, (0, 0, 0.41), "steel", segs=8, bevel=0.0)
    for z in (0.22, 0.42) if not chain else (0.2, 0.32, 0.44):
        b.cyl(0.05, 0.05, 0.04, (0, 0, z), "acViolet" if chain else "roof", segs=8, bevel=0.0, detail=True)
    signal_head(m, b, 0.78, chain)


@water("waterSignal", (0.5, 0.5, 1.0), (900, 180), "Đèn Khối")
def build_signal(m):
    build_signal_common(m, False)
    m.notes.append("đèn khối; lampA nhìn +X, lampB nhìn −X — renderer xoay theo trục luồng")


@water("waterChain", (0.5, 0.5, 1.1), (1000, 190), "Đèn Xích")
def build_chain(m):
    build_signal_common(m, True)
    m.notes.append("đèn xích (đặt chỗ nguyên tuyến); vành tím + chóp tím")


@water("waterBuoy", (0.16, 0.16, 0.3), (180, 40), "Phao Luồng")
def build_buoy(m):
    b = m.part()
    b.lathe([(0.0, -0.06), (0.07, -0.05), (0.08, 0.02), (0.05, 0.08), (0.0, 0.1)], (0, 0, 0), "float", segs=10,
            row_keys={0: "hull", 1: "hull"})
    b.cyl(0.012, 0.012, 0.16, (0, 0, 0.17), "hull", segs=5, bevel=0.0)
    b.box((0.05, 0.01, 0.04), (0, 0, 0.24), "roof", bevel=0.0, bev="none", detail=True)


@water("waterMoor", (0.9, 0.9, 0.5), (700, 150), "Bến Đậu Sà Lan")
def build_moor(m):
    b = m.part()
    # cụm ba cọc gỗ buộc dây + bảng số
    for (x, y) in ((-0.4, -0.38), (-0.4, 0.38), (0.4, 0.38)):
        b.cyl(0.05, 0.055, 0.5, (x, y, 0.1), "woodDk", segs=8, bevel=0.008)
        b.cyl(0.058, 0.058, 0.03, (x, y, 0.3), "acLogi", segs=8, bevel=0.0, detail=True)
    b.sweep([(-0.4, -0.38, 0.26), (-0.4, 0.0, 0.2), (-0.4, 0.38, 0.26)], circ(0.01, 4), "rubber", side=(0, 0, 1), rnd=True)
    b.box((0.03, 0.18, 0.12), (0.4, 0.38, 0.4), "roof", bevel=0.008)
    b.box((0.032, 0.08, 0.05), (0.4, 0.38, 0.4), "acLogi", bevel=0.0, bev="none", detail=True)


def export_water(res):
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
    print(f"[water] xuất {OUT_NAME}: {os.path.getsize(path) / 1024:.1f} KiB")
    return path


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    sc, res = L["build_all"](IDS)
    if "--export" in argv:
        f = export_water(res)
        import subprocess
        # gỡ z-fighting (mặt khuất / decal sát thân) trước khi nén — docs/ai-reviews/scenes-beauty/ZFIGHT.md
        subprocess.run([os.environ.get("FP1_NODE", "node"), os.path.join("scripts", "glb-zfight-fix.mjs"), f, f], cwd=L["ROOT"], check=True)
        if "--meshopt" in argv:
            node = os.environ.get("FP1_NODE", "node")
            subprocess.run([node, os.path.join("scripts", "glb-meshopt.mjs"), f, "--lit"], cwd=L["ROOT"], check=True)
            # lượt 5: lượng tử hoá của meshopt làm lộ lại cặp mặt đồng phẳng (~2 mm: đèn khối / đèn xích LOD1, kiện) → gỡ lần hai trên
            # GLB đã nén (script tự giải nén) rồi nén lại; tests/world/factoryZfight.test.ts đo trên GLB cuối
            subprocess.run([node, os.path.join("scripts", "glb-zfight-fix.mjs"), f, f], cwd=L["ROOT"], check=True)
            subprocess.run([node, os.path.join("scripts", "glb-meshopt.mjs"), f, "--lit"], cwd=L["ROOT"], check=True)
    if "--render" in argv:
        i = argv.index("--render")
        shots = argv[i + 1] if len(argv) > i + 1 and not argv[i + 1].startswith("--") else None
        if shots:
            L["render_sheets"](res, shots, os.path.join(shots, "tiles"))


main()
