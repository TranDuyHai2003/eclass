# ═════════════════════════ F2 CỘNG ĐỒNG (1/12): Cầu Gom Gỗ · Bến Đèn Trôi · Chợ Trải Khăn · bó cành khô ═════════════════════════
# File này KHÔNG chạy riêng: scripts/farm-kit.py exec nó trong không gian tên của mình (M, model, lantern, p_*, P / KI…), nên
# `blender -b -P scripts/farm-kit.py` vẫn dựng cả bộ kit. Xem trước trong Blender MCP: exec farm-kit.py với FK_ARGS=["--lib"].
#
# Thiết kế nguyên bản (chỉ học nguyên tắc đồng quê anime: gỗ mộc dày, dây buộc, rêu, đèn giấy, cờ vải bay, đồ dùng kể chuyện):
#   • Cầu Gom Gỗ (gốc = mép mố phía làng, mặt ván ở z = 0, cầu chạy theo −X qua khe núi 8 m): dựng theo MỐC góp gỗ chung —
#     fk_gb_base (mố đá rêu + cọc cũ gãy + ván gãy treo + biển) → fk_gb_frame (hai vì kèo chân chéo + hai dầm cong) →
#     fk_gb_plank ×20 (code đặt từng thanh theo cung — mỗi lần góp gỗ thấy thêm ván) → fk_gb_rail (cột + tay vịn + dây võng) →
#     fk_gb_roof (cổng đầu cầu mái ngói vảy, chuông gió, cờ dây, 4 đèn lồng) · fk_gb_stele (bia đá khắc tên người góp).
#     Cung mặt cầu: z = GB_H · sin(π t), t ∈ [0, 1] từ x = −1 tới x = −7 (6 m, 20 thanh 30 phân — câu đố của Chú Tùng).
#   • Bến Đèn Trôi fk_jetty (gốc = mép bờ, mặt ván z = 0,16, chìa −X 4,2 m vào ao) + đèn hoa sen thả nước fk_flantern
#     (phần giấy = glow_lan trắng, game nhuộm màu theo từng đèn).
#   • Chợ Trải Khăn fk_mat: khăn chàm viền kem hoạ tiết thoi son, đệm ngồi, 3 khay tre (mốc mat_slot0…2), bảng giá, ô giấy dầu.
#   • fk_twigs: bó cành khô nhặt được (vật liệu gỗ cho cầu).
# noqa: F821 (tên lấy từ farm-kit.py)

GB_H = 0.45
GB_X0, GB_X1 = -1.0, -7.0
GB_PLANKS = 20


def gb_arc(t):
    return GB_H * math.sin(math.pi * t)


def gb_pt(t, y=0.0, dz=0.0):
    return (GB_X0 + (GB_X1 - GB_X0) * t, y, gb_arc(t) + dz)


def _stone_pier(m, x0, x1, top, bottom, rnd, half_y=1.15):
    """mố đá xếp: các tảng lệch nhau, mặt trên phẳng ở `top` (ván đặt lên), rêu + dương xỉ ở mép"""
    rows = 5
    h = (top - bottom) / rows
    for r in range(rows):
        zc = bottom + h * (r + 0.5)
        n = 2 + (r % 2)
        y = -half_y
        w_left = 2 * half_y
        for k in range(n):
            w = w_left / (n - k) * (0.85 + 0.3 * rnd.random()) if k < n - 1 else w_left
            w_left -= w
            key = ("stone", "stoneL", "stoneD")[(r + k) % 3]
            inset = 0.04 * rnd.random()
            m.box((x0 - x1 - inset, w - 0.03, h - 0.025 - 0.04 * rnd.random()), ((x0 + x1) / 2 - inset / 2, y + w / 2, zc), key, bevel=0.07, segs=1,
                  rot=(0.03 * (rnd.random() - 0.5), 0.03 * (rnd.random() - 0.5), 0.03 * (rnd.random() - 0.5)))
            y += w
    # nắp mố (một khối phẳng — mặt ván đặt sát trên, cao hơn 2 cm để không đồng phẳng với ván)
    m.box((x0 - x1 + 0.08, 2 * half_y + 0.08, 0.16), ((x0 + x1) / 2, 0, top - 0.1), "stoneL", bevel=0.04, segs=2)
    for k in range(6):
        a = rnd.uniform(0, 2 * math.pi)
        m.blob((0.24, 0.17, 0.08), ((x0 + x1) / 2 + math.cos(a) * 0.4 * (x0 - x1), math.sin(a) * half_y * 0.98, top - 0.14 - rnd.random() * 0.9),
               "moss", subd=1, jitter=0.25)
    # rèm dây leo rủ xuống hai mặt bên (mảng lá treo, lay gió)
    for s in (-1, 1):
        for k in range(4):
            xx = x1 + (x0 - x1) * (k + 0.5) / 4 + rnd.uniform(-0.08, 0.08)
            ln = 0.6 + rnd.random() * 0.9
            for q in range(int(ln / 0.22)):
                m.blob((0.11, 0.05, 0.1), (xx + rnd.uniform(-0.05, 0.05), s * (half_y + 0.05), top - 0.12 - q * 0.2), ("leaf", "leafD", "leafL")[q % 3],
                       subd=0, jitter=0.3, sway=0.4)
    for s in (-1, 1):
        for k in range(3):
            yaw = rnd.uniform(0, 2 * math.pi)
            m.leaf(((x0 + x1) / 2 + rnd.uniform(-0.3, 0.3), s * (half_y + 0.02), top - 0.35 - k * 0.5), yaw, -0.6, 0.38, 0.12, "leafD", key2="leafL",
                   sway=0.6, segs=4, curl=0.3, droop=0.5)


@model("fk_gb_base", ao=1.0, lo=0.45, ground=None, group="community")
def build_gb_base(m):
    """Cầu Gom Gỗ — phần luôn có: hai mố đá + cọc cầu cũ gãy dưới khe + một thanh ván gãy treo lủng lẳng + dây đứt + biển gỗ"""
    rnd = m.rnd
    _stone_pier(m, 0.35, GB_X0, -0.02, -3.0, rnd)
    _stone_pier(m, GB_X1, GB_X1 - 1.3, -0.02, -3.0, rnd)
    # cọc cũ gãy (đầu gãy lởm chởm)
    for x, y, h, tilt in ((-2.9, -0.6, 1.5, 0.12), (-3.1, 0.7, 1.1, -0.18), (-5.2, -0.55, 0.8, 0.22), (-4.9, 0.75, 1.7, -0.08)):
        m.box((0.18, 0.18, h), (x, y, -3.0 + h / 2), "woodDark", rot=(tilt, 0.06, 0.3), bevel=0.02)
        for k in range(3):
            m.box((0.06, 0.07, 0.18 + 0.1 * k), (x + 0.05 * (k - 1), y, -3.0 + h + 0.05), "woodM", rot=(tilt + 0.3 * (k - 1), 0.2, 0.3))
    # thanh ván gãy treo ở mố làng + đoạn dây đứt
    m.box((0.28, 1.5, 0.06), (-1.15, 0.1, -0.55), "woodM", rot=(0.35, 1.15, 0.05), bevel=0.01)
    m.sweep([(-1.0, 1.0, -0.03), (-1.08, 1.02, -0.4), (-1.05, 1.06, -0.8), (-1.12, 1.03, -1.05)], circ(0.022, 5), "rope", smooth=True)
    m.sweep([(-7.0, -1.0, -0.03), (-6.92, -1.0, -0.5), (-6.96, -0.97, -0.75)], circ(0.022, 5), "rope", smooth=True)
    # biển gỗ đầu cầu (bên bắc mố làng): cột + bảng + mái nhỏ
    m.box((0.12, 0.12, 1.5), (0.05, 1.55, 0.75), "woodD", bevel=0.015)
    m.box((0.75, 0.07, 0.42), (0.05, 1.5, 1.22), "woodL", bevel=0.02, rot=(0, 0.04, 0))
    m.box((0.62, 0.075, 0.06), (0.05, 1.5, 1.33), "woodD")
    m.box((0.62, 0.075, 0.06), (0.05, 1.5, 1.12), "woodD")
    m.box((0.9, 0.3, 0.05), (0.05, 1.52, 1.5), "shingle", rot=(0.25, 0, 0), bevel=0.015)
    # đống ván gom sẵn của Chú Tùng (bên nam mố) — gợi ý "góp gỗ ở đây"
    for k in range(5):
        m.box((1.2, 0.22, 0.07), (0.6, -1.5 + (k % 2) * 0.05, 0.04 + k * 0.075), ("woodL", "wood", "woodM")[k % 3], rot=(0, 0, 0.06 * (k - 2)), bevel=0.01)
    m.rod((0.05, -1.62, 0.0), (1.15, -1.62, 0.0), 0.06, "woodM", segs=6)
    m.sweep([(0.6, -1.36, 0.0), (0.6, -1.36, 0.42), (0.6, -1.66, 0.42), (0.6, -1.66, 0.0)], circ(0.018, 4), "rope", smooth=False, up=(1, 0, 0))


@model("fk_gb_frame", ao=0.9, lo=0.45, ground=None, group="community")
def build_gb_frame(m):
    """khung: hai vì kèo chân chéo trong khe + hai dầm cong đỡ ván + dây buộc ở mối"""
    for t in (0.27, 0.73):
        x = gb_pt(t)[0]
        ztop = gb_arc(t) - 0.2
        for s in (-1, 1):
            m.beam((x + 0.04, s * 1.05, -3.0), (x, s * 0.72, ztop), 0.16, "woodM", h=0.16)
        m.beam((x, -0.9, ztop - 0.02), (x, 0.9, ztop - 0.02), 0.16, "woodD", h=0.18)
        # giằng chéo chữ X
        m.beam((x - 0.1, -0.95, -2.6), (x - 0.1, 0.85, ztop - 0.25), 0.09, "wood", h=0.07)
        m.beam((x + 0.1, 0.95, -2.6), (x + 0.1, -0.85, ztop - 0.25), 0.09, "wood", h=0.07)
        for s in (-1, 1):
            m.cyl(0.1, 0.16, (x, s * 0.75, ztop - 0.2), "rope", segs=8, caps=False, rot=(0, 0, 0))
    # dầm cong (theo cung mặt cầu, dưới ván 7 cm)
    for s in (-1, 1):
        path = [(0.25 - 0.0, s * 0.62, -0.13)] + [gb_pt(i / 12, s * 0.62, -0.13) for i in range(13)] + [(GB_X1 - 0.9, s * 0.62, -0.13)]
        m.sweep(path, rect(0.14, 0.14), "woodD", smooth=False)


@model("fk_gb_plank", ao=0.4, lo=0.55, ground=None, group="community")
def build_gb_plank(m):
    """MỘT thanh ván sàn (gốc = tâm mặt trên, dài theo Y): code đặt 20 thanh theo cung, thanh thứ i hiện khi đủ gỗ"""
    m.box((0.27, 1.6, 0.06), (0, 0, -0.03), "woodL", bevel=0.012, segs=1)
    for s in (-1, 1):
        m.cyl(0.022, 0.012, (0, s * 0.62, -0.002), "woodDark", segs=6)


@model("fk_gb_rail", ao=0.8, lo=0.48, ground=None, group="community")
def build_gb_rail(m):
    """lan can: cột mỗi 1/6 nhịp (đầu cột vát), tay vịn quét theo cung, dây thừng võng giữa các cột"""
    ts = [i / 6 for i in range(7)]
    for s in (-1, 1):
        tops = []
        for t in ts:
            x, _, z = gb_pt(t)
            h = 0.95 if t in (0, 1) else 0.82
            m.box((0.1, 0.1, h + 0.05), (x, s * 0.84, z + h / 2 - 0.05), "woodD", bevel=0.012)
            m.box((0.13, 0.13, 0.08), (x, s * 0.84, z + h + 0.02), "woodM", taper=(0.55, 0.55))
            tops.append((x, s * 0.84, z + h - 0.06))
        # tay vịn (cung song song mặt cầu, cao 0,78)
        rail = [gb_pt(i / 18, s * 0.84, 0.76) for i in range(19)]
        m.sweep(rail, rect(0.08, 0.06), "woodL", smooth=False)
        # dây võng giữa hai cột (rủ 9 cm)
        for a, b in zip(ts, ts[1:]):
            pa, pb = gb_pt(a, s * 0.85, 0.42), gb_pt(b, s * 0.85, 0.42)
            path = []
            for q in range(6):
                u = q / 5
                path.append((pa[0] + (pb[0] - pa[0]) * u, s * 0.85, pa[2] + (pb[2] - pa[2]) * u - 0.09 * math.sin(math.pi * u)))
            m.sweep(path, circ(0.016, 4), "rope", smooth=True)


@model("fk_gb_roof", ao=1.0, lo=0.45, ground=None, group="community")
def build_gb_roof(m):
    """trọn cầu: cổng đầu cầu (hai cột, xà cong, mái ngói vảy hai dốc, bảng gỗ, chuông gió), cổng nhỏ đầu kia, 4 đèn lồng trên cột
    lan can, cờ dây vải nhiều màu chạy dọc tay vịn"""
    for xg, hh, w in ((0.15, 2.75, 1.12), (GB_X1 - 0.55, 2.3, 1.02)):
        for s in (-1, 1):
            m.box((0.2, 0.2, hh + 0.2), (xg, s * w, hh / 2 - 0.1), "woodD", bevel=0.02)
            m.cyl(0.16, 0.12, (xg, s * w, -0.04), "stoneD", segs=8)
        # xà cong (vểnh hai đầu)
        path = [(xg, -w - 0.45, hh + 0.08), (xg, -w * 0.5, hh - 0.02), (xg, 0, hh - 0.05), (xg, w * 0.5, hh - 0.02), (xg, w + 0.45, hh + 0.08)]
        m.sweep(path, rect(0.2, 0.18), "woodDark", smooth=False, up=(1, 0, 0))
        m.box((0.16, 2 * w + 0.1, 0.12), (xg, 0, hh - 0.42), "woodD")
        # mái ngói vảy hai dốc võng, đầu hồi vểnh (dựng như mái nhà rồi xoay 90° cho sống mái chạy ngang cầu)
        _place(m, RT((xg, 0, hh + 0.1), rz=math.pi / 2), lambda sub, L=2 * w + 1.1: gable_roof(
            sub, L, 0.62, 0.5, 0.02, 0.07, key="shingle", rib_key="shingleD", ribs=9, rib_r=0.034, sag=0.35, lift=0.22, eave_key="shingleD", nx=6, nt=4))
        m.cyl(0.075, 2 * w + 1.2, (xg, -(w + 0.6), hh + 0.6), "shingleD", segs=6, rot=(-math.pi / 2, 0, 0))
        for s in (-1, 1):
            m.ell((0.1, 0.1, 0.1), (xg, s * (w + 0.62), hh + 0.62), "shingleD", segs=8, rings=5)
        # bảng gỗ treo giữa cổng
        m.box((0.06, 0.62, 0.32), (xg - 0.12, 0, hh - 0.25), "woodL", bevel=0.015)
    # chuông gió ống tre dưới xà cổng làng
    for k in range(5):
        y = -0.3 + k * 0.15
        m.rod((0.02, y, 2.25), (0.02, y, 2.05 - 0.05 * (k % 3)), 0.006, "rope", segs=3, sway=1.0)
        m.cyl(0.028, 0.22 + 0.04 * (k % 2), (0.02, y, 1.82 - 0.05 * (k % 3)), "bamboo", segs=6, sway=1.0)
    # 4 đèn lồng trên cột lan can (t = 1/6, 2/6, 4/6, 5/6, xen hai bên)
    for t, s in ((1 / 6, 1), (2 / 6, -1), (4 / 6, 1), (5 / 6, -1)):
        x, _, z = gb_pt(t)
        m.rod((x, s * 0.84, z + 0.9), (x, s * 0.84, z + 1.35), 0.025, "woodDark", segs=5)
        m.rod((x, s * 0.84, z + 1.33), (x, s * 0.55, z + 1.33), 0.02, "woodDark", segs=5)
        lantern(m, (x, s * 0.55, z + 1.08), r=0.13, h=0.3, cord=0.12)
    # cờ dây (bunting) dọc hai tay vịn — tam giác vải nhiều màu lay gió
    cols = ("verm", "yellow", "fabB", "clothW", "fabG")
    for s in (-1, 1):
        for i in range(16):
            t = (i + 0.5) / 16
            x, _, z = gb_pt(t, 0, 0.78)
            sag = -0.06 * math.sin(math.pi * ((i % 4) + 0.5) / 4)
            m.prism([(-0.07, 0.0), (0.07, 0.0), (0.0, -0.17)], 0.01, cols[i % 5], loc=(x, s * 0.88, z + 0.02 + sag), sway=1.0)


@model("fk_gb_stele", ao=1.0, lo=0.45, group="community")
def build_gb_stele(m):
    """bia đá khắc tên người góp: phiến đá tròn đầu trên đế, khung gỗ có mái nhỏ che, bó hoa dại, rêu"""
    m.box((0.95, 0.6, 0.22), (0, 0, 0.11), "stoneD", bevel=0.05, segs=2)
    prof = [(0.0, 0.0), (0.36, 0.0), (0.38, 0.6), (0.34, 0.95), (0.22, 1.12), (0.0, 1.17)]
    t = p_lathe(prof, segs=12)
    bmesh.ops.scale(t, vec=Vector((1.0, 0.32, 1.0)), verts=t.verts)
    m.put(t, "stoneL", M=xf((0, 0, 0.2)))
    # khắc tên: ba rãnh ngang lõm (khối tối nổi 6 mm trên mặt trước)
    for k in range(4):
        m.box((0.42 - 0.06 * k, 0.03, 0.04), (0, -0.115 - 0.0, 1.05 - k * 0.17), "stoneD")
    m.blob((0.2, 0.12, 0.1), (0.25, 0.05, 1.18), "moss", subd=1, jitter=0.25)
    m.blob((0.3, 0.2, 0.08), (-0.3, 0.1, 0.24), "moss", subd=1, jitter=0.3)
    # mái gỗ nhỏ che bia (hai cột sau)
    for s in (-1, 1):
        m.box((0.07, 0.07, 1.5), (s * 0.5, 0.22, 0.95), "woodD", bevel=0.01)
    for s in (-1, 1):
        m.box((1.25, 0.42, 0.05), (0, 0.05 + s * 0.16, 1.73), "shingle", rot=(s * 0.5, 0, 0), bevel=0.015)
    # bó hoa dại trong ống tre
    m.cyl(0.05, 0.22, (0.3, -0.22, 0.22), "bamboo", segs=6)
    for k, c in enumerate(("whiteF", "nanohana", "pinkF", "blueF")):
        a = k * 1.6
        m.rod((0.3, -0.22, 0.4), (0.3 + 0.08 * math.cos(a), -0.22 + 0.08 * math.sin(a), 0.62), 0.006, "leafD", segs=3, sway=0.6)
        m.blob((0.045, 0.045, 0.035), (0.3 + 0.08 * math.cos(a), -0.22 + 0.08 * math.sin(a), 0.64), c, subd=0, jitter=0.15, sway=0.6)


@model("fk_jetty", ao=1.0, lo=0.45, ground=None, group="community")
def build_jetty(m):
    """Bến Đèn Trôi: cầu tàu gỗ chìa vào ao (gốc = mép bờ, mặt ván z = 0,16), cột buộc thuyền có cuộn dây, sào tre treo đèn ở đầu
    bến, bàn gấp đèn (chồng đèn hoa sen giấy nhiều màu chưa thắp), chuông nhỏ, thuyền gỗ con buộc bên cạnh, cỏ lau ven bờ"""
    rnd = m.rnd
    L, W, top = 4.2, 1.4, 0.16
    # cọc
    for x in (-0.3, -1.6, -2.9, -4.0):
        for s in (-1, 1):
            m.cyl(0.08, 1.35 + (0.2 if x < -3.5 else 0), (x, s * (W / 2 - 0.02), -1.2), "woodM", segs=7)
            m.cyl(0.095, 0.06, (x, s * (W / 2 - 0.02), -0.3), "copperD", segs=7, caps=False)
    for s in (-1, 1):
        m.box((L + 0.1, 0.12, 0.14), (-L / 2 + 0.1, s * (W / 2 - 0.02), top - 0.14), "woodD")
    # ván sàn (màu lệch nhẹ, khe 1,5 cm)
    n = 14
    for i in range(n):
        x = 0.1 - (i + 0.5) * (L / n)
        m.box((L / n - 0.015, W + rnd.uniform(-0.05, 0.08), 0.05), (x, rnd.uniform(-0.03, 0.03), top - 0.025), ("woodL", "wood", "woodL", "woodM")[i % 4],
              bevel=0.008)
    # cột buộc thuyền + cuộn dây
    for x, s in ((-1.6, -1), (-3.9, 1)):
        m.cyl(0.075, 0.75, (x, s * (W / 2 + 0.06), top - 0.2), "woodDark", segs=7)
        m.cyl(0.085, 0.06, (x, s * (W / 2 + 0.06), top + 0.52), "woodM", segs=7)
    m.lathe([(0.0, 0.0), (0.16, 0.0), (0.2, 0.04), (0.16, 0.08), (0.07, 0.08), (0.0, 0.06)], (-2.2, 0.3, top + 0.001), "rope", segs=10)
    # sào tre treo đèn ở đầu bến (cong ra phía nước)
    path = [(-4.05, 0.55, top), (-4.08, 0.55, 1.4), (-4.2, 0.5, 2.2), (-4.55, 0.42, 2.55), (-4.85, 0.36, 2.6)]
    m.sweep(path, circ(0.045, 6), "bamboo", smooth=True)
    for k in range(4):
        p = Vector(path[1]).lerp(Vector(path[2]), k / 3)
        m.cyl(0.055, 0.03, tuple(p), "bambooD", segs=6, caps=False)
    m.rod((-4.85, 0.36, 2.6), (-4.85, 0.36, 2.35), 0.01, "rope", segs=3)
    lantern(m, (-4.85, 0.36, 2.15), r=0.15, h=0.34, cord=0.0)
    m.anchors["jetty_release"] = Vector((-4.4, 0.0, -0.32))
    # bàn gấp đèn (gần bờ, bên bắc): mặt bàn + chân + chồng đèn hoa sen giấy chưa thắp
    tx, ty = -0.75, 0.38
    m.box((0.7, 0.42, 0.05), (tx, ty, top + 0.55), "woodM", bevel=0.01)
    for dx in (-0.3, 0.3):
        for dy in (-0.17, 0.17):
            m.box((0.05, 0.05, 0.55), (tx + dx, ty + dy, top + 0.27), "woodD")
    for k, c in enumerate(("verm", "yellow", "fabB", "clothW", "pinkF")):
        x = tx - 0.24 + (k % 3) * 0.24
        y = ty - 0.08 + (k // 3) * 0.16
        z = top + 0.58 + (0.07 if k >= 3 else 0)
        m.lathe([(0.0, 0.0), (0.08, 0.0), (0.1, 0.035), (0.06, 0.07), (0.0, 0.075)], (x, y, z), c, segs=8)
    # chuông đồng nhỏ treo trên cột cạnh bàn
    m.box((0.06, 0.06, 1.1), (-0.15, 0.68, top + 0.55), "woodD")
    m.rod((-0.15, 0.68, top + 1.08), (-0.15, 0.48, top + 1.08), 0.015, "woodD", segs=4)
    m.lathe([(0.0, 0.0), (0.06, 0.0), (0.055, 0.04), (0.035, 0.1), (0.0, 0.11)], (-0.15, 0.48, top + 0.88), "bronze", segs=8)
    # thuyền gỗ con buộc phía nam bến
    bx, by, bz = -2.5, -1.25, -0.22
    hull = [(0.0, 0.0), (0.45, 0.08), (0.75, 0.25), (0.82, 0.36), (0.0, 0.36)]
    for s in (-1, 1):
        pts = [(-1.1, bz + 0.38), (-0.8, bz + 0.12), (0.8, bz + 0.12), (1.15, bz + 0.42), (1.05, bz + 0.38), (0.75, bz + 0.2), (-0.75, bz + 0.2), (-1.0, bz + 0.34)]
        m.prism(pts, 0.05, "woodM", loc=(bx, by + s * 0.33, 0), rot=(0, 0, 0))
    m.box((1.75, 0.62, 0.05), (bx, by, bz + 0.14), "woodD")
    m.box((0.3, 0.66, 0.05), (bx - 0.2, by, bz + 0.3), "woodL")
    m.rod((bx + 1.0, by + 0.1, bz + 0.3), (-2.4, -W / 2 - 0.02, top - 0.08), 0.012, "rope", segs=3)
    del hull
    # cỏ lau ven bờ hai bên chân bến
    for k in range(10):
        s = 1 if k % 2 else -1
        x = rnd.uniform(-0.6, 0.5)
        y = s * rnd.uniform(0.95, 1.6)
        h = rnd.uniform(0.6, 1.0)
        m.leaf((x, y, -0.15), rnd.uniform(0, 6.28), 1.25, h, 0.05, "leafD", key2="leafL", sway=1.0, segs=4, curl=0.2, droop=0.25)
        if k % 3 == 0:
            m.ell((0.035, 0.035, 0.11), (x, y, -0.15 + h * 0.95), "strawD", sway=1.0, segs=6, rings=4)


@model("fk_flantern", ao=0.2, lo=0.7, ground=None, group="community")
def build_flantern(m):
    """đèn hoa sen thả nước (gốc = mặt nước): đế gỗ tròn nổi, 8 cánh sen giấy (glow_lan — game nhuộm màu từng đèn), lồng giấy giữa"""
    m.cyl(0.15, 0.05, (0, 0, -0.02), "woodM", segs=10)
    for k in range(8):
        a = k * math.pi / 4
        m.leaf((0.05 * math.cos(a), 0.05 * math.sin(a), 0.03), a, -0.75, 0.17, 0.1, "glow_lan", segs=3, curl=0.35, droop=-0.3, thick=0.006)
    for k in range(8):
        a = k * math.pi / 4 + math.pi / 8
        m.leaf((0.03 * math.cos(a), 0.03 * math.sin(a), 0.04), a, -1.1, 0.12, 0.08, "glow_lan", segs=3, curl=0.4, droop=-0.2, thick=0.006)
    m.lathe([(0.0, 0.04), (0.055, 0.04), (0.065, 0.1), (0.055, 0.17), (0.0, 0.17)], (0, 0, 0), "glow_lan", segs=8)
    m.cyl(0.04, 0.02, (0, 0, 0.17), "woodDark", segs=8)


@model("fk_mat", ao=0.9, lo=0.5, group="community")
def build_mat(m):
    """Chợ Trải Khăn: khăn chàm 1,8 × 1,2 viền kem + hoạ tiết thoi son, hai đệm ngồi phía sau, 3 khay tre đan (mốc mat_slot0…2 =
    tâm mặt khay), bảng giá gỗ có giấy ghim, ô giấy dầu cắm sau, bọc vải buộc nút, chuông nhỏ. Mặt trước (−Y) quay về khách."""
    rnd = m.rnd
    W, D = 1.8, 1.2
    # khăn (dày 1 cm, mép rủ nhẹ — các lớp hoạ tiết nổi ≥ 6 mm)
    m.box((W, D, 0.012), (0, 0, 0.006), "indigo", bevel=0.004)
    for s in (-1, 1):
        m.box((W + 0.04, 0.09, 0.012), (0, s * (D / 2 - 0.02), 0.012), "clothW")
        m.box((0.09, D - 0.13, 0.012), (s * (W / 2 - 0.02), 0, 0.0085), "clothW")
    for i in range(7):
        x = -0.75 + i * 0.25
        for s in (-1, 1):
            m.prism([(-0.045, 0.0), (0.0, 0.03), (0.045, 0.0), (0.0, -0.03)], 0.006, "verm", loc=(x, s * (D / 2 - 0.02), 0.021), rot=(math.pi / 2, 0, 0))
    # tua vải ở bốn góc
    for sx in (-1, 1):
        for sy in (-1, 1):
            m.ell((0.035, 0.035, 0.03), (sx * (W / 2 + 0.02), sy * (D / 2 + 0.02), 0.02), "verm", segs=6, rings=4)
    # đệm ngồi phía sau (+Y)
    for x in (-0.45, 0.45):
        m.box((0.48, 0.42, 0.09), (x, D / 2 + 0.3, 0.045), "curtainR" if x < 0 else "fabG", bevel=0.035, segs=2)
    # 3 khay tre đan (mặt khay ở z = 0,09)
    for k, x in enumerate((-0.55, 0.0, 0.55)):
        y = -0.05
        m.lathe([(0.0, 0.03), (0.2, 0.03), (0.24, 0.09), (0.225, 0.1), (0.185, 0.045), (0.0, 0.045)], (x, y, 0.0), "bamboo", segs=12)
        m.cyl(0.245, 0.018, (x, y, 0.085), "bambooD", segs=12, caps=False)
        m.anchors[f"mat_slot{k}"] = Vector((x, y, 0.05))
    # bảng giá gỗ nhỏ (dựng nghiêng ở góc trái trước) + 3 tờ giấy ghim
    m.box((0.36, 0.035, 0.3), (-0.98, -0.62, 0.22), "woodL", rot=(-0.28, 0, 0.2), bevel=0.01)
    m.rod((-0.98, -0.5, 0.0), (-0.98, -0.6, 0.36), 0.015, "woodD", segs=4)
    for k in range(3):
        m.box((0.08, 0.008, 0.11), (-1.08 + k * 0.1, -0.648 + 0.002 * k, 0.23 - 0.01 * k), "paper", rot=(-0.28, 0, 0.2))
    # ô giấy dầu cắm sau bên phải: cán tre + tán 16 nan giấy xen màu + nan tre
    ux, uy = 0.75, D / 2 + 0.15
    m.rod((ux, uy, 0.0), (ux - 0.12, uy + 0.05, 2.0), 0.022, "bamboo", segs=6)
    tilt = (0.12, -0.06, 0)
    segs, R, H = 16, 0.95, 0.42
    prof = [(0.0, H), (0.28 * R, 0.86 * H), (0.62 * R, 0.52 * H), (0.88 * R, 0.16 * H), (R, 0.0)]
    UM = xf((ux - 0.12, uy + 0.05, 1.62), tilt)

    def dome(off, keys, flip):
        for par in (0, 1):
            t = bmesh.new()
            rings = []
            for r, z in prof:
                rr = max(r, 1e-4) * (1 - 0.01 * off)
                rings.append([t.verts.new((rr * math.cos(2 * math.pi * i / segs), rr * math.sin(2 * math.pi * i / segs),
                                           z - off * 0.015 + (0.035 if (i % 2 and r > 0.9 * R) else 0.0))) for i in range(segs + 1)])
            for a, b in zip(rings, rings[1:]):
                for i in range(par, segs, 2):
                    vs = [a[i], b[i], b[i + 1], a[i + 1]]
                    t.faces.new(list(reversed(vs)) if flip else vs)
            m.put(t, keys[par], M=UM, closed=False)

    dome(0, ("curtainR", "cream"), False)
    dome(1, ("cream", "cream"), True)
    for i in range(0, segs, 2):
        a = 2 * math.pi * i / segs
        m.rod(tuple(UM @ Vector((0, 0, 0.0))), tuple(UM @ Vector((0.82 * R * math.cos(a), 0.82 * R * math.sin(a), 0.24 * H))), 0.008, "bambooD", segs=3)
    m.cyl(0.06, 0.05, tuple(UM @ Vector((0, 0, -0.02))), "woodDark", segs=6)
    m.cyl(0.05, 0.1, tuple(UM @ Vector((0, 0, H - 0.04))), "woodDark", segs=6)
    # bọc vải buộc nút (furoshiki) + chuông nhỏ trên cọc
    m.blob((0.22, 0.18, 0.15), (-0.95, D / 2 + 0.25, 0.14), "fabB", subd=1, jitter=0.08)
    for s in (-1, 1):
        m.ell((0.06, 0.04, 0.07), (-0.95 + s * 0.06, D / 2 + 0.25, 0.3), "fabB", rot=(0, s * 0.6, 0), segs=6, rings=4)
    m.box((0.04, 0.04, 0.55), (1.0, -0.6, 0.27), "woodD")
    m.lathe([(0.0, 0.0), (0.045, 0.0), (0.04, 0.03), (0.025, 0.075), (0.0, 0.08)], (1.0, -0.66, 0.42), "bronze", segs=8)
    m.rod((1.0, -0.6, 0.54), (1.0, -0.66, 0.54), 0.01, "rope", segs=3)


@model("fk_twigs", ao=0.6, lo=0.5, group="community")
def build_twigs(m):
    """bó cành khô nhặt được (gỗ cho cầu): 5 cành buộc dây + nhánh con + vài lá khô + nấm nhỏ"""
    rnd = m.rnd
    for k in range(5):
        y = -0.12 + k * 0.06
        z = 0.05 + (0.05 if k in (1, 3) else 0)
        a = (-0.42 + rnd.uniform(-0.05, 0.05), y + rnd.uniform(-0.03, 0.03), z)
        b = (0.42 + rnd.uniform(-0.05, 0.05), y + rnd.uniform(-0.03, 0.03), z + rnd.uniform(-0.02, 0.03))
        m.rod(a, b, 0.035 - 0.004 * (k % 2), ("trunk", "trunkD", "dead")[k % 3], segs=6, r2=0.025)
        mid = Vector(a).lerp(Vector(b), 0.3 + 0.1 * k)
        m.rod(tuple(mid), tuple(mid + Vector((0.12, (0.1 if k % 2 else -0.1), 0.08))), 0.012, "trunkD", segs=4)
    for x in (-0.18, 0.2):
        m.cyl(0.075, 0.06, (x, 0.0, 0.0), "rope", segs=8, caps=False, rot=(0, math.pi / 2, 0))
    for k in range(4):
        m.leaf((rnd.uniform(-0.3, 0.3), rnd.uniform(-0.2, 0.2), 0.12), rnd.uniform(0, 6.28), -0.2, 0.12, 0.06, ("deadL", "wiltL")[k % 2], segs=3, droop=0.3)
    m.cyl(0.015, 0.06, (0.3, 0.16, 0.0), "clothW", segs=6)
    m.ell((0.05, 0.05, 0.025), (0.3, 0.16, 0.07), "verm", segs=8, rings=4)
