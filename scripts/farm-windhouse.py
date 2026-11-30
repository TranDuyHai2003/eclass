# ═════════════════════════ NHÀ VÁ GIÓ v2 (F2 · 1/12, theo yêu cầu "nhà kiểu ghibli như howl moving castel") ═════════════════════════
# Nhà của Bà Gió Ngân trên sườn đồi bắc — điểm nhấn của làng, nhìn thấy từ ruộng. File này KHÔNG chạy riêng: scripts/farm-kit.py
# exec nó trong không gian tên của mình (dùng M, model, lantern, hip_roof, p_*, merge_model, P / KI…), nên `blender -b -P
# scripts/farm-kit.py` vẫn dựng lại được cả bộ kit.
#
# CHỈ học nguyên tắc của "nhà sống" trong phim hoạt hình đồng quê (không chép lâu đài / nhân vật / biểu tượng của tác phẩm nào):
#   • bóng dáng nhận ra ở 64 px: tầng trên PHÌNH to hơn tầng dưới (chìa trên dầm cong), mỗi khối lệch tâm + xoay / nghiêng nhẹ,
#     mỗi mái một kiểu (mái cong võng ngói chàm · mái rơm nhọn gác xép · nón đồng xanh gỉ gác chuông · nón vảy gỗ ô cửa chìa ·
#     mái tôn vá gian guồng · mái hiên vảy gỗ), 3 ống khói khác nhau (đồng cong · chồng đá xiêu · ống tôn gấp khúc có tổ chim),
#     gác chuông cao nghiêng, ô cửa chìa tròn treo góc, ban công đua, cầu thang ngoài uốn quanh gác chuông;
#   • chắp vá: ván nhiều màu bạc nắng (loại 12, texture ván ghép đinh), tôn / đồng đinh tán (9), ngói vảy (10), vải (11), tấm vá;
#   • chi tiết kể chuyện: cửa sổ tròn có rèm vén, cửa chớp mở, hộp hoa, chậu cây, đèn lồng, dây phơi, cờ dây, ống gió (bà đoán gió),
#     chuông đồng, chuông gió tre, chong chóng hướng gió, ống đồng xuống thùng nước, tổ chim có chim trên ống khói cũ, guồng gió.
# Bộ phận chuyển động: guồng = fk_windhouse_wheel (quay quanh trục Blender Y như fk_windmill_rotor), khói = hạt trong game
# (mốc windhouse_smoke / windhouse_smoke2), vải / cờ / ống gió / chuông = lay gió (sway), cửa sổ = vật liệu phát sáng (sáng hơn về đêm).
# Hệ toạ độ "nhà": gốc = tâm đáy (mặt đất), mặt trước = −Y (nhìn về ruộng), sàn cà kheo ở z = 2,0.
# noqa: F821 (tên lấy từ farm-kit.py)

WH_Z = 2.0  # mặt sàn cà kheo (đỉnh ván sàn = WH_Z + 0,08)
WH_FLOOR = WH_Z + 0.08


def RT(loc=(0, 0, 0), rz=0.0, rx=0.0, ry=0.0):
    return Matrix.Translation(Vector(loc)) @ Euler((rx, ry, rz), "XYZ").to_matrix().to_4x4()


def _place(m, Mx, fn, *a, **kw):
    """dựng fn(sub, …) trong hệ cục bộ rồi đặt vào m theo ma trận Mx (xoay / nghiêng / dời) — khối lệch, nghiêng kiểu chắp vá"""
    s = M("tmp")
    s.rnd = m.rnd
    r = fn(s, *a, **kw)
    bmesh.ops.transform(s.bm, matrix=Mx, verts=list(s.bm.verts))
    for v in s.bm.verts:
        if v[s.Lnk] > 0:
            v[s.Lnc] = Mx @ Vector(v[s.Lnc])
    for k, v in s.anchors.items():
        m.anchors[k] = Mx @ Vector(v)
    merge_model(m, s)
    return r


def _wall(W, D, side, off=0.0, z=0.0):
    """hệ VÁCH của một khối W × D: gốc ở chân mặt vách (đẩy ra off), x chạy dọc vách (trái → phải khi đứng ngoài nhìn vào),
    −y hướng ra ngoài, z lên"""
    if side == "front":
        return RT((0, -D / 2 - off, z), 0.0)
    if side == "back":
        return RT((0, D / 2 + off, z), math.pi)
    if side == "west":
        return RT((-W / 2 - off, 0, z), -math.pi / 2)
    return RT((W / 2 + off, 0, z), math.pi / 2)


def _cyl_wall(cx, cy, r, theta, z):
    """hệ vách trên mặt trụ bán kính r, hướng ra theo góc theta (rad, 0 = +X, −π/2 = mặt trước)"""
    return RT((cx + r * math.cos(theta), cy + r * math.sin(theta), z), theta + math.pi / 2)


def p_ring(r0, r1, d, segs=12, base=True):
    """vành khuyên đặc (bán kính trong r0, ngoài r1, dày d theo Z, đáy ở z = 0); base=False bỏ mặt đáy (chìm trong vách)"""
    t = bmesh.new()
    rings = []
    for r, z in ((r0, 0.0), (r1, 0.0), (r1, d), (r0, d)):
        rings.append([t.verts.new((r * math.cos(2 * math.pi * i / segs), r * math.sin(2 * math.pi * i / segs), z)) for i in range(segs)])
    for k in range(0 if base else 1, 4):
        a, b = rings[k], rings[(k + 1) % 4]
        for i in range(segs):
            j = (i + 1) % segs
            f = t.faces.new([a[i], a[j], b[j], b[i]])
            f.smooth = k in (0, 2)
    return t


# ───────── cửa sổ / cửa (dựng trong hệ VÁCH: mặt vách ở y = 0, −y ra ngoài) ─────────
_CURT = [(-0.05, 0.97), (-0.68, 0.7), (-0.97, 0.0), (-0.72, -0.66), (-0.5, -0.2), (-0.28, 0.48)]


def _win_round(s, x, z, r, curtain="curtain", frame="woodD", box=None, segs=None, cross=True):
    """cửa sổ tròn: kính phát sáng thụt sau mặt vách, rèm vén hai bên (vải), vành gỗ dày đặc, song chữ thập, hộp hoa (tuỳ chọn)"""
    segs = segs or (8 if r < 0.3 else 10)
    s.cyl(r, 0.03, (x, 0.02, z), "glow_win", segs=segs, rot=(math.pi / 2, 0, 0))
    if curtain and r >= 0.2:
        for sx in (-1, 1):
            pts = [(x + sx * px * r, z + pz * r) for px, pz in _CURT]
            if sx > 0:
                pts = pts[::-1]
            s.prism(pts, 0.012, curtain, loc=(0, -0.025, 0), sway=0.0)
    s.put(p_ring(r, r + 0.075, 0.14, segs, base=False), frame, M=xf((x, 0.05, z), (math.pi / 2, 0, 0)), closed=False)
    if cross and r >= 0.2:
        s.box((r * 2, 0.025, 0.035), (x, -0.045, z), frame)
        s.box((0.035, 0.025, r * 2), (x, -0.045, z), frame)
    if box:
        _flower_box(s, x, z - r - 0.1, r * 2 + 0.25, box)


def _flower_box(s, x, z, w, key="plkTeal"):
    s.box((w, 0.22, 0.16), (x, -0.13, z), key)
    n = max(2, int(w / 0.22))
    cols = ("pinkF", "nanohana", "whiteF", "curtainR", "blueF")
    for k in range(n):
        px = x - w / 2 + (k + 0.5) * w / n
        s.blob((0.13, 0.11, 0.12), (px, -0.13, z + 0.13), "leaf" if k % 2 else cols[k % 5], subd=0, jitter=0.25, sway=0.5)


def _win_sq(s, x, z, w, h, shutter="plkTeal", frame="woodD", curtain="curtain", box=None, open_=1.2):
    """cửa sổ vuông: kính phát sáng, nửa rèm, khung + bậu, hai cánh chớp ván mở chéo"""
    s.box((w, 0.05, h), (x, 0.015, z), "glow_win")
    if curtain:
        s.box((w * 0.42, 0.012, h * 0.86), (x - w * 0.27, -0.022, z + 0.02), curtain)
    for sx in (-1, 1):
        s.box((0.07, 0.1, h + 0.1), (x + sx * (w / 2 + 0.035), -0.035, z - 0.01), frame)
    s.box((w + 0.1, 0.12, 0.07), (x, -0.045, z + h / 2 + 0.035), frame)  # đầu thanh lọt trong khung đứng (không trùng mặt)
    s.box((w + 0.26, 0.17, 0.06), (x, -0.07, z - h / 2 - 0.03), frame)
    s.box((0.03, 0.03, h), (x, -0.05, z), frame)
    if shutter:
        for sx in (-1, 1):
            hx = x + sx * (w / 2 + 0.075)
            ang = open_
            d = Vector((sx * math.sin(ang), -math.cos(ang), 0))
            sw = w / 2 + 0.02
            c = Vector((hx, -0.09, z)) + d * (sw / 2)
            s.box((sw, 0.035, h * 0.98), tuple(c), shutter, rot=(0, 0, math.atan2(d.y, d.x)))
    if box:
        _flower_box(s, x, z - h / 2 - 0.15, w + 0.2, box)


def _door(s, x, w, h, key="plkBrown", frame="woodD"):
    """cửa vòm ván (một khối đặc, không đè mặt), khung vòm, bản lề sắt, ô kính tròn nhỏ sáng, nắm cửa"""
    hh = h - w / 2
    pts = [(x - w / 2, 0.0), (x + w / 2, 0.0)] + [(x + w / 2 * math.cos(a), hh + w / 2 * math.sin(a)) for a in [i * math.pi / 8 for i in range(9)]] + [(x - w / 2, 0.0)]
    s.prism(pts[:-1], 0.06, key, loc=(0, -0.03, 0))
    arch = [(x + w / 2 + 0.05, -0.08, 0.0), (x + w / 2 + 0.05, -0.08, hh)] + \
           [(x + (w / 2 + 0.05) * math.cos(a), -0.08, hh + (w / 2 + 0.05) * math.sin(a)) for a in [i * math.pi / 6 for i in range(1, 6)]] + \
           [(x - w / 2 - 0.05, -0.08, hh), (x - w / 2 - 0.05, -0.08, 0.0)]
    s.sweep(arch, rect(0.1, 0.12), frame, smooth=False, up=(0, -1, 0))
    for zz in (0.35, hh - 0.1):
        s.box((w * 0.7, 0.02, 0.06), (x - w * 0.12, -0.07, zz), "metal")
    s.cyl(0.09, 0.04, (x, -0.04, hh + 0.05), "glow_win", segs=8, rot=(math.pi / 2, 0, 0))
    s.put(p_ring(0.09, 0.13, 0.06, 8), frame, M=xf((x, -0.04, hh + 0.05), (math.pi / 2, 0, 0)))
    s.ell((0.04, 0.04, 0.04), (x + w * 0.32, -0.09, hh * 0.55), "copper", segs=6, rings=4)


def _cladding(s, W, H, zones, z0=0.0, t=0.05, batten="woodD"):
    """ốp ván / vữa theo vùng dọc trên MỘT vách (hệ vách): zones = [(x0, x1, key)…]; nẹp gỗ che mối nối; vùng vữa có dầm chéo"""
    for x0, x1, key in zones:
        s.box((x1 - x0, t, H), ((x0 + x1) / 2, -t / 2, z0 + H / 2), key)
        if key == "plaster":
            s.beam((x0 + 0.08, -t - 0.012, z0 + 0.1), (x1 - 0.08, -t - 0.012, z0 + H - 0.1), 0.07, "woodD", h=0.03)
    for x0, _x1, _k in zones[1:]:
        s.box((0.08, 0.04, H), (x0, -t - 0.02, z0 + H / 2), batten)


def _patch(s, x, z, w, h, key="tin", nails="metal", rot=0.0):
    """tấm vá (tôn / ván) đóng đinh 4 góc, xoay lệch"""
    s.box((w, 0.025, h), (x, -0.0125, z), key, rot=(0, rot, 0))
    R = Matrix.Rotation(rot, 4, "Y")
    for dx, dz in ((-1, 1), (1, 1)):
        p = R @ Vector((dx * (w / 2 - 0.05), 0, dz * (h / 2 - 0.05)))
        s.box((0.035, 0.02, 0.035), (x + p.x, -0.03, z + p.z), nails)


def _curve_gable(s, L, hd, zr, ze, thick, key="tile", key2="tileL", sag=0.35, lift=0.28, rsag=0.16, nx=8, nt=5, ridge_key="tileD",
                 eave_key="tileD", barge="woodDark", curl=True):
    """mái hai dốc VÕNG kiểu truyện tranh: sống võng giữa (rsag), dốc lõm (sag), bốn góc hiên cong vểnh (lift); sống mái tròn có
    đuôi cuộn, diềm hiên, ván gió hai đầu hồi. Sống dọc X, tâm (0, 0); trả hàm z_at(x, t) (t = 0 sống → 1 hiên, mặt TRÊN)"""
    def z_at(x, t):
        u = abs(2 * x / L)
        return zr - rsag * (1 - u * u) - (zr - ze) * (t + sag * t * (1 - t)) + lift * u ** 3 * t ** 1.5

    for sd in (-1, 1):
        t_ = bmesh.new()
        top = [[t_.verts.new((-L / 2 + L * i / nx, sd * hd * j / nt, z_at(-L / 2 + L * i / nx, j / nt))) for j in range(nt + 1)] for i in range(nx + 1)]
        bot = [[t_.verts.new(v.co - Vector((0, 0, thick))) for v in col] for col in top]
        for i in range(nx):
            for j in range(nt):
                t_.faces.new([top[i][j], top[i + 1][j], top[i + 1][j + 1], top[i][j + 1]])
                t_.faces.new([bot[i][j + 1], bot[i + 1][j + 1], bot[i + 1][j], bot[i][j]])
        for i in range(nx):  # mép hiên + mép sống (khép kín vỏ → tính lại pháp tuyến chắc chắn)
            t_.faces.new([top[i][nt], bot[i][nt], bot[i + 1][nt], top[i + 1][nt]])
            t_.faces.new([top[i][0], top[i + 1][0], bot[i + 1][0], bot[i][0]])
        for j in range(nt):
            t_.faces.new([top[0][j], top[0][j + 1], bot[0][j + 1], bot[0][j]])
            t_.faces.new([top[nx][j], bot[nx][j], bot[nx][j + 1], top[nx][j + 1]])
        for f in t_.faces:
            f.smooth = True
        s.put(t_, key, key2=key2, grad=(ze - 0.2, zr))
        # diềm hiên + ván gió đầu hồi
        s.sweep([(-L / 2 + L * i / nx, sd * (hd + 0.01), z_at(-L / 2 + L * i / nx, 1.0) - thick * 0.45) for i in range(nx + 1)], rect(0.07, thick * 1.25),
                eave_key, smooth=False)
        for ex in (-1, 1):
            s.sweep([(ex * (L / 2 + 0.03 + 0.005 * (sd > 0)), sd * hd * j / nt, z_at(ex * L / 2, j / nt) - thick * 0.4) for j in range(nt + 1)], rect(thick * 1.5, 0.06), barge,
                    smooth=False, up=(1, 0, 0))
    # sống mái tròn, hai đầu cuộn vểnh
    path = [(-L / 2 + L * i / nx, 0.0, z_at(-L / 2 + L * i / nx, 0.0) + 0.04) for i in range(nx + 1)]
    if curl:
        e0, e1 = Vector(path[0]), Vector(path[-1])
        path = [tuple(e0 + Vector((-0.2, 0, 0.42))), tuple(e0 + Vector((-0.16, 0, 0.16)))] + path + [tuple(e1 + Vector((0.16, 0, 0.16))), tuple(e1 + Vector((0.2, 0, 0.42)))]
    s.sweep(path, circ(0.1, 6), ridge_key, smooth=True)
    return z_at


def _gable_end(s, x, half_w, z0, z_at, hd, thick, key, vent=True):
    """tường hồi khép khoảng giữa đỉnh vách và mặt dưới mái tại x (vách trong ±half_w theo Y)"""
    n = 6
    top = []
    for k in range(n + 1):
        y = -half_w + 2 * half_w * k / n
        top.append((y, z_at(x, abs(y) / hd) - thick - 0.01))
    pts = [(-half_w, z0), (half_w, z0)] + top[::-1]
    t = p_prism(pts, 0.06)
    s.put(t, key, M=RT((x, 0, 0), math.pi / 2 if x > 0 else -math.pi / 2) @ RT((0, 0, 0)))
    if vent:
        zc = (z0 + z_at(x, 0.0)) / 2 + 0.05
        sx = 1 if x > 0 else -1
        _place(s, RT((x + sx * 0.03, 0, 0), sx * math.pi / 2), lambda w: _win_round(w, 0.0, zc, 0.17, curtain=None, segs=10))


# ───────── các khối nhà (hệ cục bộ: gốc = tâm đáy, mặt trước −Y) ─────────
def _floor1(s):
    """tầng dưới: vữa trắng khung gỗ + ván chân, cửa vòm, cửa sổ tròn rèm vén, cửa sổ chớp xanh bên hông"""
    W, D, H = 3.0, 2.5, 1.9
    s.box((W, D, H), (0, 0, H / 2), "plaster")
    s.box((W + 0.07, D + 0.07, 0.5), (0, 0, 0.25), "woodM")
    for dx, dy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        s.box((0.14, 0.14, H - 0.01), (dx * W / 2, dy * D / 2, (H - 0.01) / 2), "woodD")
    for side, L in (("front", W), ("back", W), ("west", D), ("east", D)):
        _place(s, _wall(W, D, side), lambda w, L=L: w.box((L + 0.12, 0.1, 0.12), (0, -0.02, H - 0.06), "woodD"))
    # dầm chéo kiểu nhà khung trên vữa
    _place(s, _wall(W, D, "front"), lambda w: (w.beam((0.05, -0.012, 0.55), (0.32, -0.012, H - 0.12), 0.07, "woodD", h=0.03),
                                               w.box((0.1, 0.05, H - 0.5), (0.05, -0.01, 0.5 + (H - 0.5) / 2), "woodD")))
    _place(s, _wall(W, D, "front", off=0.04), lambda w: _door(w, -0.72, 0.82, 1.62, key="plkBrown"))
    _place(s, _wall(W, D, "front"), lambda w: _win_round(w, 0.78, 1.18, 0.33, curtain="curtainR", box="plkTeal"))
    _place(s, _wall(W, D, "east"), lambda w: _win_sq(w, 0.35, 1.15, 0.5, 0.55, shutter="plkTeal", box="plkOchre"))
    _place(s, _wall(W, D, "back"), lambda w: _win_sq(w, 0.6, 1.2, 0.42, 0.45, shutter="plkRose"))
    _place(s, _wall(W, D, "west"), lambda w: _patch(w, 0.7, 1.35, 0.55, 0.42, key="plkOchre", rot=0.08))


def _floor2(s):
    """tầng trên PHÌNH: ván vá ba màu mặt trước, xanh lam hông tây, kem hông đông, hồng / nâu mặt sau; dầm sàn chìa đầu gỗ;
    cửa sổ tròn lớn rèm đỏ, cửa sổ tròn nhỏ, cửa chớp hồng; tấm tôn vá; mái cong võng ngói chàm + tường hồi có lỗ thông gió tròn"""
    W, D, H = 4.3, 3.3, 1.75
    s.box((W + 0.14, D + 0.14, 0.2), (0, 0, 0.1), "woodD")
    for k in range(10):  # đầu dầm sàn chìa ra mặt trước / sau
        x = -W / 2 + 0.2 + k * (W - 0.4) / 9
        s.box((0.12, 0.16, 0.12), (x, -(D / 2 + 0.1), 0.06), "logEnd")
    s.box((W, D, H - 0.2), (0, 0, 0.2 + (H - 0.2) / 2), "woodM")
    s.box((W + 0.12, D + 0.12, 0.14), (0, 0, H - 0.07), "woodD")
    for dx, dy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        s.box((0.15, 0.15, H - 0.01), (dx * W / 2, dy * D / 2, (H - 0.01) / 2), "woodD")
    hz, z0 = H - 0.34, 0.2
    _place(s, _wall(W, D, "front"), _cladding, W, hz, [(-W / 2 + 0.07, -0.55, "plkTeal"), (-0.55, 0.85, "plaster"), (0.85, W / 2 - 0.07, "plkOchre")], z0)
    _place(s, _wall(W, D, "back"), _cladding, W, hz, [(-W / 2 + 0.07, 0.3, "plkRose"), (0.3, W / 2 - 0.07, "plkBrown")], z0)
    _place(s, _wall(W, D, "west"), _cladding, D, hz, [(-D / 2 + 0.07, D / 2 - 0.07, "plkBlue")], z0)
    _place(s, _wall(W, D, "east"), _cladding, D, hz, [(-D / 2 + 0.07, D / 2 - 0.07, "plkCream")], z0)
    wf = _wall(W, D, "front", off=0.05)
    _place(s, wf, lambda w: _win_round(w, -1.3, 1.0, 0.27, curtain="curtain", box="plkRose"))
    _place(s, wf, lambda w: _win_round(w, 0.15, 0.98, 0.42, curtain="curtainR"))
    _place(s, wf, lambda w: _win_sq(w, 1.45, 0.95, 0.46, 0.56, shutter="plkRose"))
    _place(s, _wall(W, D, "west", off=0.05), lambda w: (_win_sq(w, -0.5, 1.0, 0.44, 0.5, shutter="plkOchre", box="plkTeal"),
                                                        _patch(w, 0.75, 0.75, 0.75, 0.62, key="tin", rot=-0.06)))
    _place(s, _wall(W, D, "east", off=0.05), lambda w: _win_round(w, 0.6, 1.0, 0.25, curtain="curtain"))
    _place(s, _wall(W, D, "back", off=0.05), lambda w: (_win_round(w, -0.9, 1.0, 0.3, curtain="curtainR"), _patch(w, 1.2, 0.8, 0.6, 0.5, key="rust", rot=0.1)))
    # mái cong võng
    L, hd, ze, zr, th = W + 1.15, D / 2 + 0.62, H - 0.05, H + 1.85, 0.17
    z_at = _curve_gable(s, L, hd, zr, ze, th, lift=0.42, rsag=0.2)
    for ex, key in ((-1, "plkRose"), (1, "plkCream")):
        _gable_end(s, ex * (W / 2 + 0.02), D / 2 + 0.02, H - 0.02, z_at, hd, th, key)
    return z_at


def _attic(s):
    """gác xép trên mái: vách hồng + vữa, cửa sổ tròn, mái rơm nhọn, ống tôn gấp khúc có nón + tổ chim + chim, cờ đuôi nheo"""
    W, D, H = 1.8, 1.5, 1.7
    s.box((W, D, H), (0, 0, H / 2), "plaster")
    for dx, dy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        s.box((0.12, 0.12, H), (dx * W / 2, dy * D / 2, H / 2), "woodD")
    _place(s, _wall(W, D, "front"), _cladding, W, H - 0.1, [(-W / 2 + 0.06, W / 2 - 0.06, "plkRose")], 0.0)
    _place(s, _wall(W, D, "front", off=0.05), lambda w: _win_round(w, 0.1, H - 0.62, 0.3, curtain="curtain", box="plkTeal"))
    _place(s, _wall(W, D, "east"), lambda w: _win_sq(w, 0.0, H - 0.6, 0.36, 0.4, shutter="plkBlue", curtain=None))
    hip_roof(s, W + 0.75, D + 0.7, 0.2, H + 0.02, H + 1.75, 0.32, "thatch", key2="thatchL", bevel=0.12, grad=(H - 0.2, H + 1.8))
    # cờ đuôi nheo trên chóp
    s.rod((0.0, 0.0, H + 1.6), (0.0, 0.0, H + 2.35), 0.025, "woodDark", segs=5)
    s.prism([(0, 0), (0.62, -0.1), (0, -0.22)], 0.02, "curtainR", loc=(0.02, 0, H + 2.3), sway=1.0)
    # ống tôn gấp khúc (ống khói cũ, giờ là nhà của chim)
    x0 = -W / 2
    pipe = [(x0 + 0.1, 0.1, H - 0.5), (x0 - 0.35, 0.1, H - 0.5), (x0 - 0.4, 0.1, H - 0.3), (x0 - 0.4, 0.1, H + 0.9), (x0 - 0.2, 0.12, H + 1.25),
            (x0 - 0.2, 0.12, H + 1.9)]
    s.sweep(pipe, circ(0.075, 8), "tin", smooth=True, up=(0, 1, 0))
    for q in (2, 4):
        s.cyl(0.095, 0.06, (pipe[q][0], pipe[q][1], pipe[q][2] - 0.03), "tinD", segs=8)
    top = Vector(pipe[-1])
    s.lathe([(0.0, 0.0), (0.3, 0.0), (0.22, 0.08), (0.0, 0.3)], (top.x, top.y, top.z + 0.12), "rust", segs=8)
    for k in range(3):
        a = k * 2.1
        s.rod((top.x + 0.07 * math.cos(a), top.y + 0.07 * math.sin(a), top.z), (top.x + 0.2 * math.cos(a), top.y + 0.2 * math.sin(a), top.z + 0.13), 0.012, "tinD", segs=4)
    # tổ chim trên nón + chim nhỏ
    nz = top.z + 0.37
    s.put(p_ring(0.1, 0.24, 0.12, 9), "nest", M=xf((top.x, top.y, nz - 0.07)))
    for k in range(6):
        a = k * 1.05
        s.rod((top.x + 0.22 * math.cos(a), top.y + 0.22 * math.sin(a), nz - 0.02), (top.x + 0.28 * math.cos(a + 0.6), top.y + 0.28 * math.sin(a + 0.6), nz + 0.06),
              0.012, "strawD", segs=3)
    s.ell((0.11, 0.075, 0.075), (top.x + 0.02, top.y, nz + 0.07), "bird", segs=8, rings=5)
    s.ell((0.055, 0.055, 0.055), (top.x + 0.11, top.y, nz + 0.15), "bird", segs=6, rings=4)
    s.cyl(0.018, 0.06, (top.x + 0.16, top.y, nz + 0.15), "orange", r2=0.002, segs=4, rot=(0, math.pi / 2, 0))
    s.prism([(-0.08, 0.0), (-0.22, 0.06), (-0.2, -0.02)], 0.05, "tileD", loc=(top.x, top.y, nz + 0.08))


def _annex(s):
    """gian guồng gió treo hẫng bên tây: ván hồng, tôn vá đinh, mái tôn một dốc có mảng gỉ, trục guồng, đèn lồng"""
    W, D, H = 1.3, 1.45, 1.4
    s.box((W + 0.1, D + 0.1, 0.12), (0, 0, 0.06), "woodD")
    s.box((W, D, H), (0, 0, 0.12 + H / 2), "woodM")
    for side, L, key in (("front", W, "plkRose"), ("west", D, "plkRose"), ("back", W, "plkBrown")):
        _place(s, _wall(W, D, side), _cladding, L, H - 0.05, [(-L / 2 + 0.05, L / 2 - 0.05, key)], 0.12)
    _place(s, _wall(W, D, "front", off=0.05), lambda w: _patch(w, 0.3, 0.55, 0.5, 0.42, key="tin", rot=0.12))
    _place(s, _wall(W, D, "west", off=0.05), lambda w: _win_sq(w, 0.1, 0.9, 0.38, 0.4, shutter="plkTeal", curtain="curtain"))
    # mái tôn một dốc (xuống phía tây), lượn sóng = các gân, mảng gỉ
    rr = 0.3
    rm = RT((-0.12, 0, H + 0.36), 0.0, 0.0, rr)
    s.put(p_box(W + 0.6, D + 0.4, 0.06), "tin", M=rm)
    for k in range(7):
        s.put(p_box(W + 0.6, 0.04, 0.04), "tinD", M=rm @ RT((0, -D / 2 - 0.1 + k * (D + 0.2) / 6, 0.045)))
    s.put(p_box(0.55, 0.5, 0.02), "rust", M=rm @ RT((0.25, 0.2, 0.04)))
    s.put(p_box(0.35, 0.3, 0.02), "rust", M=rm @ RT((-0.5, -0.4, 0.04)))
    lantern(s, (W / 2 - 0.05, -D / 2 - 0.3, H - 0.1), r=0.11, h=0.26, cord=0.14, band=False)
    s.rod((W / 2 - 0.05, -D / 2, H + 0.04), (W / 2 - 0.05, -D / 2 - 0.3, H + 0.04), 0.02, "woodDark", segs=4)


WH_WHEEL_R = 0.86


def _tower(s, stair_to):
    """gác chuông: chân đá trên mỏm, thân ván kem có đai, 3 cửa sổ tròn, lầu chuông mở 4 cột + chuông đồng, nón đồng xanh gỉ loe,
    chong chóng hướng gió, ống gió vải sọc (bà đoán gió); cầu thang ngoài uốn 225° quanh thân từ sàn lên ban công tầng trên"""
    r0, r1, top = 0.62, 0.56, 5.3  # thân từ sàn (z 0) lên top
    s.cyl(0.74, 1.9, (0, 0, -1.85), "stoneL", r2=0.68, segs=10)
    for k in range(5):
        a = k * 1.3
        s.blob((0.28, 0.22, 0.2), (0.72 * math.cos(a), 0.72 * math.sin(a), -1.6 + (k % 3) * 0.5), "stone", subd=0, jitter=0.2)
    s.cyl(r0, top, (0, 0, 0.0), "plkCream", r2=r1, segs=12)
    rad = lambda z: r0 + (r1 - r0) * z / top  # noqa: E731
    for z in (0.08, 1.9, 3.6, top - 0.08):  # đai: cùng độ thuôn với thân (song song, cách 4,5 cm)
        s.cyl(rad(z - 0.06) + 0.045, 0.12, (0, 0, z - 0.06), "woodD", r2=rad(z + 0.06) + 0.045, segs=12, caps=False)
    for th, z, r in ((-1.15, 0.95, 0.2), (-1.9, 2.75, 0.2), (-0.6, 4.4, 0.17), (0.9, 3.0, 0.17)):
        rr = r0 + (r1 - r0) * z / top
        _place(s, _cyl_wall(0, 0, rr - 0.02, th, 0.0), lambda w, z=z, r=r: _win_round(w, 0.0, z, r, curtain="curtain" if z < 3 else "curtainR"))
    # lầu chuông
    bz = top
    s.cyl(0.7, 0.1, (0, 0, bz), "woodD", segs=12)
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        s.box((0.09, 0.09, 1.0), (0.5 * math.cos(a), 0.5 * math.sin(a), bz + 0.6), "woodD", rot=(0, 0, a))
    for k in range(4):  # lan can thấp giữa các cột
        a0 = math.pi / 4 + k * math.pi / 2
        a1 = a0 + math.pi / 2
        s.beam((0.5 * math.cos(a0), 0.5 * math.sin(a0), bz + 0.42), (0.5 * math.cos(a1), 0.5 * math.sin(a1), bz + 0.42), 0.05, "woodM")
    s.put(p_ring(0.45, 0.72, 0.14, 12), "woodD", M=xf((0, 0, bz + 1.05)))
    s.box((0.9, 0.08, 0.08), (0, 0, bz + 1.0), "woodDark", rot=(0, 0, 0.6))
    s.lathe([(0.0, 0.5), (0.12, 0.49), (0.16, 0.36), (0.19, 0.14), (0.27, 0.02), (0.25, 0.0), (0.0, 0.06)], (0, 0, bz + 0.42), "bronze", segs=10)
    # nón đồng xanh gỉ loe + vành đồng
    rb = bz + 1.17
    s.lathe([(0.0, 0.04), (1.0, 0.0), (0.88, 0.14), (0.66, 0.46), (0.44, 0.86), (0.25, 1.32), (0.1, 1.75), (0.0, 1.95)], (0, 0, rb), "patina", segs=12)
    s.put(p_ring(0.92, 1.03, 0.08, 12), "copper", M=xf((0, 0, rb - 0.02)))
    for k in range(3):  # gân đồng chạy dọc nón
        a = 0.3 + k * 2.1
        s.sweep([(0.97 * math.cos(a), 0.97 * math.sin(a), rb + 0.02), (0.66 * math.cos(a), 0.66 * math.sin(a), rb + 0.47), (0.25 * math.cos(a), 0.25 * math.sin(a), rb + 1.32),
                 (0.05 * math.cos(a), 0.05 * math.sin(a), rb + 1.85)], circ(0.025, 4), "copperD", up=(-math.sin(a), math.cos(a), 0))
    # chóp + chong chóng hướng gió
    tz = rb + 1.95
    s.rod((0, 0, tz - 0.1), (0, 0, tz + 0.75), 0.03, "copperD", segs=5)
    s.ell((0.08, 0.08, 0.08), (0, 0, tz + 0.05), "copper", segs=8, rings=5)
    s.box((0.8, 0.025, 0.025), (0.05, 0, tz + 0.55), "copperD", rot=(0, 0, 0.5))
    R = Matrix.Rotation(0.5, 4, "Z")
    hd_ = R @ Vector((0.45, 0, 0))
    tl = R @ Vector((-0.38, 0, 0))
    s.prism([(0.0, 0.0), (0.16, 0.08), (0.16, -0.08)], 0.02, "copper", loc=(0.05 + hd_.x, hd_.y, tz + 0.55), rot=(0, 0, 0.5 + math.pi))
    s.prism([(0.0, 0.0), (-0.12, 0.2), (-0.28, 0.2), (-0.2, 0.0), (-0.28, -0.12), (-0.12, -0.12)], 0.02, "copper", loc=(0.05 + tl.x, tl.y, tz + 0.55), rot=(0, 0, 0.5))
    # ống gió vải sọc trên cần sắt (bà nhìn ống gió đoán mùa)
    a = 0.35
    arm0 = Vector((0.7 * math.cos(a), 0.7 * math.sin(a), bz + 0.95))
    arm1 = Vector((1.45 * math.cos(a), 1.45 * math.sin(a), bz + 1.05))
    s.rod(tuple(arm0), tuple(arm1), 0.025, "metal", segs=4)
    s.put(p_ring(0.13, 0.16, 0.04, 8), "metal", M=track(arm1, arm1 + Vector((0.0, -1.0, -0.25))))
    dirv = Vector((0.0, -1.0, -0.25)).normalized()
    segs = 4
    for k in range(segs):
        p0 = arm1 + dirv * (0.02 + 0.22 * k)
        p1 = arm1 + dirv * (0.02 + 0.22 * (k + 1)) - Vector((0, 0, 0.03 * k))
        s.put(p_cyl(0.15 - 0.022 * k, 0.15 - 0.022 * (k + 1), (p1 - p0).length, 8, True, True), "curtainR" if k % 2 == 0 else "curtain", M=track(p0, p1), sway=0.9)
    # cầu thang ngoài uốn quanh thân (từ phía bắc, theo chiều kim đồng hồ, qua đông → nam → lên ban công)
    a0, sweep_, rise, n = math.radians(85), math.radians(222), stair_to, 12
    rin, rout = r0 + 0.02, 1.3
    rail = []
    for i in range(n):
        a_ = a0 - (i + 0.5) * sweep_ / n
        z = (i + 1) * rise / n
        rm_ = (rin + rout) / 2
        s.box((rout - rin, 0.3, 0.06), (rm_ * math.cos(a_), rm_ * math.sin(a_), z - 0.03), "woodL" if i % 2 else "woodM", rot=(0, 0, a_))
        if i % 2 == 0:
            s.rod((rin * math.cos(a_), rin * math.sin(a_), z - 0.45), ((rout - 0.1) * math.cos(a_), (rout - 0.1) * math.sin(a_), z - 0.08), 0.03, "woodD", segs=4)
        s.box((0.05, 0.05, 0.85), ((rout - 0.04) * math.cos(a_), (rout - 0.04) * math.sin(a_), z + 0.42), "woodD")
        if i in (3, 7, 11):  # đèn đầu cột lan can (đêm: chuỗi đèn uốn quanh gác chuông)
            c_ = ((rout - 0.04) * math.cos(a_), (rout - 0.04) * math.sin(a_), z + 0.87)
            s.cyl(0.07, 0.14, c_, "glow_paper", segs=6)
            s.box((0.15, 0.15, 0.03), (c_[0], c_[1], c_[2] + 0.155), "woodDark", rot=(0, 0, a_))
        rail.append(((rout - 0.04) * math.cos(a_), (rout - 0.04) * math.sin(a_), z + 0.85))
    s.sweep(rail, rect(0.06, 0.05), "woodM", smooth=True)
    st = [((rout - 0.02) * math.cos(a0 - k * sweep_ / 10), (rout - 0.02) * math.sin(a0 - k * sweep_ / 10), k * rise / 10 - 0.05) for k in range(11)]
    s.sweep(st, rect(0.05, 0.14), "woodD", smooth=True)
    lantern(s, (rout * math.cos(a0 - 0.1), rout * math.sin(a0 - 0.1), 1.35), r=0.11, h=0.26, cord=0.0, band=False)
    s.box((0.06, 0.06, 1.25), ((rout + 0.02) * math.cos(a0 - 0.1), (rout + 0.02) * math.sin(a0 - 0.1), 0.62), "woodD")


def _oriel(s):
    """ô cửa chìa tròn treo góc tây trước tầng trên: chân côn gỗ, thân vữa đai gỗ, 2 cửa sổ tròn, nón vảy gỗ, chóp + cờ"""
    r, h = 0.55, 1.95
    s.lathe([(0.0, -0.75), (0.12, -0.7), (0.3, -0.42), (0.5, -0.1), (r + 0.04, 0.0), (0.0, 0.0)], (0, 0, 0), "woodD", segs=10)
    s.cyl(r, h, (0, 0, 0), "plaster", segs=12)
    for z in (0.0, h - 0.1):
        s.cyl(r + 0.045, 0.12, (0, 0, z), "woodD", segs=12, caps=False)
    for th in (-1.35, -2.4):
        _place(s, _cyl_wall(0, 0, r - 0.02, th, 0.0), lambda w: _win_round(w, 0.0, 0.95, 0.21, curtain="curtain"))
    s.lathe([(0.0, 0.04), (0.78, 0.0), (0.66, 0.16), (0.45, 0.5), (0.22, 0.95), (0.06, 1.3), (0.0, 1.38)], (0, 0, h), "shingle", segs=12)
    s.cyl(0.8, 0.07, (0, 0, h - 0.02), "shingleD", segs=12, caps=False)
    s.rod((0, 0, h + 1.3), (0, 0, h + 1.85), 0.022, "copperD", segs=5)
    s.ell((0.06, 0.06, 0.06), (0, 0, h + 1.36), "copper", segs=6, rings=4)
    s.prism([(0, 0), (0.48, -0.08), (0, -0.18)], 0.02, "fabB", loc=(0.02, 0, h + 1.82), sway=1.0)


def _stone_stack(s, h=8.6):
    """ống khói chồng đá xiêu (sau lưng nhà, từ chân đồi lên quá mái): tảng to nhỏ lệch, uốn chữ S, đai sắt níu giữa thân,
    chụp đá + mũ ngói nhỏ; mốc khói 2"""
    rnd = random.Random(7)
    z = 0.0
    k = 0
    p = Vector((0, 0, 0))
    cols = ("stone", "stoneL", "stoneD", "stone", "stoneL", "moss")
    while z < h - 0.6:
        hh = 0.42 + rnd.random() * 0.22
        t = z / h
        w = 0.95 - 0.38 * t
        lean = Vector((0.2 * math.sin(t * 3.6), 0.08 * math.sin(t * 2.7 + 1.0), 0))
        p = lean + Vector((rnd.uniform(-0.06, 0.06), rnd.uniform(-0.05, 0.05), 0))
        key = cols[rnd.randrange(5)] if t > 0.12 else ("stoneD", "moss")[k % 2]
        s.box((w * rnd.uniform(0.88, 1.12), w * 0.86 * rnd.uniform(0.88, 1.1), hh + 0.05), (p.x, p.y, z + hh / 2), key,
              rot=(rnd.uniform(-0.06, 0.06), rnd.uniform(-0.06, 0.06), rnd.uniform(-0.3, 0.3)))
        if k in (4, 9):  # đai sắt níu thân
            s.cyl(w * 0.66, 0.08, (p.x, p.y, z + hh * 0.5), "tinD", segs=8, caps=False)
        z += hh
        k += 1
    off = p
    s.box((0.72, 0.62, 0.08), (off.x, off.y, z + 0.04), "stoneD", rot=(0, 0, 0.12))
    for dx, dy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        s.box((0.05, 0.05, 0.36), (off.x + dx * 0.22, off.y + dy * 0.18, z + 0.26), "woodDark")
    s.put(p_box(0.78, 0.66, 0.05), "tileD", M=RT((off.x, off.y, z + 0.47), 0.12))
    s.put(p_cyl(0.48, 0.02, 0.32, 4, True, False), "tile", M=RT((off.x, off.y, z + 0.49), 0.12 + math.pi / 4))
    s.anchors["windhouse_smoke2"] = Vector((off.x, off.y, z + 0.2))
    # rêu bám chân
    for i in range(3):
        s.blob((0.3, 0.25, 0.14), (off.x * 0.2 + 0.25 * math.cos(i * 2.1), 0.25 * math.sin(i * 2.1), 0.15 + i * 0.35), "moss", subd=0, jitter=0.25)


def _copper_chimney(s, base, h):
    """ống khói đồng cong chữ S có đai + miệng loe; mốc khói chính"""
    bx, by, bz = base
    path = [(bx, by, bz), (bx + 0.08, by + 0.02, bz + 0.8), (bx - 0.12, by + 0.08, bz + 1.45), (bx - 0.05, by + 0.2, bz + h - 0.35),
            (bx + 0.25, by + 0.35, bz + h - 0.05), (bx + 0.55, by + 0.45, bz + h + 0.02)]
    s.sweep(path, circ(0.17, 8), "copper", smooth=True, up=(0, 1, 0))
    for q in (1, 2, 3):
        s.sweep([path[q], tuple(Vector(path[q]).lerp(Vector(path[q + 1]), 0.1))], circ(0.2, 8), "copperD", smooth=True, up=(0, 1, 0))
    end = Vector(path[-1])
    d = (end - Vector(path[-2])).normalized()
    s.put(p_cyl(0.2, 0.27, 0.18, 8, True, True), "copperD", M=track(end - d * 0.04, end + d * 0.2))
    s.anchors["windhouse_smoke"] = end + d * 0.22 + Vector((0, 0, 0.06))


def _stilts(s):
    """cà kheo gỗ cong khuỷu trên mỏm đá + đai đồng, giằng chéo, công-xôn dưới sàn; thanh chống gian guồng"""
    Z = WH_Z
    legs = [(-2.25, -1.75), (-0.2, -1.85), (2.15, 1.8), (-2.25, 1.75), (0.0, 1.85), (2.2, -0.05)]
    rnd = random.Random(11)
    tops = []
    for x, y in legs:
        b = Vector((x * 1.12, y * 1.1, 0.15))
        t = Vector((x, y, Z - 0.02))
        k = b.lerp(t, 0.5) + Vector((rnd.uniform(-0.12, 0.12), rnd.uniform(-0.1, 0.1), 0))
        s.sweep([tuple(b), tuple(k), tuple(k.lerp(t, 0.5)), tuple(t)], circ(0.11, 6), "woodD", smooth=True, up=(1, 0, 0))
        s.cyl(0.135, 0.1, tuple(k - Vector((0, 0, 0.05))), "copperD", segs=7, caps=False)
        s.blob((0.26, 0.22, 0.12), (b.x, b.y, 0.1), "stoneD", subd=0, jitter=0.2)
        tops.append((x, y))
        # công-xôn: giằng từ thân cột vào gầm sàn
        cx, cy = (-x * 0.25, 0) if abs(x) > 1 else (0, -y * 0.25)
        s.rod((x + cx * 0.1, y + cy * 0.1, Z - 0.75), (x + cx, y + cy, Z - 0.06), 0.045, "woodM", segs=5)
    for a, b in ((0, 1), (3, 4), (0, 3), (2, 5)):
        (x0, y0), (x1, y1) = legs[a], legs[b]
        s.rod((x0 * 1.06, y0 * 1.05, 0.7), (x1, y1, Z - 0.3), 0.045, "woodM", segs=5)
    for y in (-0.75, 0.25):  # thanh chống gian guồng treo hẫng
        s.rod((-2.0, y, 0.55), (-3.3, y, Z - 0.02), 0.06, "woodD", segs=6)


def _deck(s):
    """sàn ván + lan can (chừa lối cầu thang đá trước, lối cầu thang gác chuông) + cầu thang gỗ từ chân đồi lên sàn"""
    Z = WH_Z
    s.box((4.8, 3.9, 0.16), (-0.05, 0, Z), "woodL", bevel=0.02)
    s.box((4.86, 0.14, 0.14), (-0.05, -1.95, Z - 0.1), "woodD")
    s.box((4.86, 0.14, 0.14), (-0.05, 1.95, Z - 0.1), "woodD")

    def rail(a, b, n):
        for k in range(n + 1):
            p = Vector(a).lerp(Vector(b), k / n)
            s.box((0.06, 0.06, 0.72), (p.x, p.y, Z + 0.44), "woodD")
        s.beam((a[0], a[1], Z + 0.8), (b[0], b[1], Z + 0.8), 0.07, "woodM")

    rail((-2.1, -1.88), (-1.0, -1.88), 2)
    rail((-0.45, -1.88), (1.05, -1.88), 3)
    rail((2.28, 0.3), (2.28, 1.82), 3)
    rail((2.28, 1.88), (-1.1, 1.88), 6)
    # cầu thang gỗ từ chân đồi (trước) lên sàn — cong nhẹ, tay vịn dây thừng
    n = 10
    rope = []
    for k in range(n):
        t = (k + 0.5) / n
        x = -0.72 + 0.25 * math.sin(t * math.pi)
        y = -3.55 + 1.6 * t
        z = 0.12 + (Z - 0.12) * t
        s.box((0.62, 0.26, 0.05), (x, y, z), "woodL" if k % 2 else "woodM", rot=(0, 0, 0.08 * math.sin(t * math.pi)))
        if k % 3 == 0:
            s.box((0.05, 0.05, 0.85), (x + 0.34, y, z + 0.4), "woodD")
            rope.append((x + 0.34, y, z + 0.8))
    rope.append((-0.47, -1.9, Z + 0.8))
    for sx in (-1, 1):
        pts = [(-0.72 + sx * 0.3 + 0.25 * math.sin(t * math.pi), -3.55 + 1.6 * t, 0.06 + (Z - 0.14) * t) for t in (0.0, 0.33, 0.66, 1.0)]
        s.sweep(pts, rect(0.06, 0.16), "woodD", smooth=True)
    s.sweep(rope, circ(0.02, 4), "rope", smooth=True)


def _balcony(s):
    """ban công tầng trên (đua ra trước): sàn, lan can, chậu cây, chuông gió tre treo dưới; cột hiên chạy từ sàn dưới lên"""
    x0, x1, y0, y1, z = -1.15, 1.3, -1.4, -2.05, WH_FLOOR + 1.9
    s.box((x1 - x0, y0 - y1, 0.1), ((x0 + x1) / 2, (y0 + y1) / 2, z - 0.05), "woodL")
    s.box((x1 - x0 + 0.08, 0.12, 0.14), ((x0 + x1) / 2, y1 - 0.02, z - 0.12), "woodD")
    for x in (x0 + 0.1, -0.55, 0.75):  # công-xôn chéo từ vách tầng dưới
        s.beam((x, -0.99, z - 1.05), (x, y1 + 0.12, z - 0.1), 0.09, "woodD")
    for k in range(9):
        x = x0 + 0.05 + k * (x1 - x0 - 0.5) / 8
        s.box((0.05, 0.05, 0.7), (x, y1 + 0.05, z + 0.35), "woodD")
    s.beam((x0, y1 + 0.05, z + 0.72), (x1 - 0.42, y1 + 0.05, z + 0.72), 0.07, "woodM")
    s.beam((x0, y1 + 0.09, z + 0.72), (x0, y0, z + 0.72), 0.07, "woodM")
    for k, (px, col) in enumerate(((-0.85, "pinkF"), (-0.35, "nanohana"), (0.55, "whiteF"))):
        s.cyl(0.12, 0.17, (px, -1.75, z), "terracotta", r2=0.1, segs=8)
        s.blob((0.17, 0.17, 0.15), (px, -1.75, z + 0.27), "leaf", subd=0, jitter=0.25, sway=0.5)
        s.blob((0.09, 0.09, 0.08), (px + 0.05, -1.8, z + 0.38), col, subd=0, jitter=0.2, sway=0.6)
    for k in range(4):
        x = -0.55 + k * 0.08
        s.rod((x, y1 + 0.12, z - 0.18), (x, y1 + 0.12, z - 0.5 - 0.06 * k), 0.022, "bamboo", segs=5, sway=0.8)
    lantern(s, (x0 + 0.08, y1 + 0.2, z - 0.42), r=0.12, h=0.28, cord=0.2)


@model("fk_windhouse", ao=1.0, lo=0.42, group="buildings")
def build_windhouse(m):
    rnd = m.rnd
    # ── mỏm đá + rêu ──
    m.blob((2.8, 2.4, 1.2), (0.2, 0.25, 0.25), "stone", subd=2, jitter=0.16, flat=-0.45)
    m.blob((1.5, 1.2, 0.85), (-2.1, -0.8, 0.1), "stoneD", subd=1, jitter=0.2)
    m.blob((1.3, 1.1, 0.8), (2.3, -1.3, 0.1), "stoneL", subd=1, jitter=0.2)
    m.blob((1.0, 0.9, 0.6), (-1.9, 2.3, 0.05), "stoneD", subd=0, jitter=0.2)
    for i in range(6):
        a = i * 1.05 + 0.3
        m.blob((0.55, 0.45, 0.18), (math.cos(a) * 1.9, math.sin(a) * 1.5, 0.95 + rnd.random() * 0.2), "moss", subd=0, jitter=0.25, flat=-0.3)
    _stilts(m)
    _deck(m)
    # ── tầng dưới (lệch tây-bắc, nghiêng nhẹ) ──
    _place(m, RT((-0.55, 0.3, WH_FLOOR), 0.03, 0.012, -0.015), _floor1)
    # ── tầng trên phình to, xoay −4°, nghiêng đông ──
    F2 = RT((-0.35, 0.25, WH_FLOOR + 1.9), -0.07, 0.0, 0.025)
    _place(m, F2, _floor2)
    # ── gác xép trên mái (xoay ngược, ngả sau) ──
    _place(m, F2 @ RT((-1.0, -0.4, 2.05), 0.14, -0.04, -0.02), _attic)
    # ── gác chuông nghiêng + cầu thang uốn ──
    TW = RT((1.85, -0.95, WH_FLOOR), 0.0, 0.02, 0.04)
    _place(m, TW, _tower, 1.9)
    # ── ô cửa chìa tròn ──
    _place(m, F2 @ RT((-2.2, -1.55, 0.55), 0.0), _oriel)
    # ── gian guồng gió treo hẫng bên tây + trục guồng ──
    AX = RT((-2.75, -0.25, WH_Z + 0.04), 0.05)
    _place(m, AX, _annex)
    hub = Vector((-2.98, -1.16, WH_Z + 1.02))
    m.rod((-2.98, -0.9, WH_Z + 1.02), tuple(hub), 0.05, "copper", segs=6)
    m.anchors["windhouse_wheel"] = hub
    # ── ban công + mái hiên ──
    _balcony(m)
    # ── ống khói: chồng đá (sau, tây) + đồng cong (mái sau) ──
    _place(m, RT((-1.95, 2.3, 0.0), 0.05), _stone_stack, 8.9)
    _place(m, F2, _copper_chimney, (0.45, 1.05, 2.0), 2.3)
    # ── ống đồng: máng mái → thùng nước trên sàn (góc đông bắc) ──
    pipe = [(1.6, 1.62, WH_FLOOR + 3.55), (1.62, 1.68, WH_FLOOR + 2.6), (1.5, 1.6, WH_FLOOR + 1.0), (1.5, 1.55, WH_FLOOR + 0.62)]
    m.sweep(pipe, circ(0.05, 6), "copper", smooth=True, up=(1, 0, 0))
    m.cyl(0.27, 0.55, (1.5, 1.45, WH_FLOOR), "woodM", r2=0.25, segs=10)
    for z in (0.1, 0.42):
        m.cyl(0.285 - 0.03 * z, 0.05, (1.5, 1.45, WH_FLOOR + z), "copperD", segs=10, caps=False)
    # ── dây phơi: gác chuông → cột trên mỏm đá (đông nam) ──
    pole = Vector((3.55, -2.45, 0.0))
    m.rod(tuple(pole), tuple(pole + Vector((0, 0, 4.55))), 0.05, "woodD", segs=6)
    m.blob((0.3, 0.3, 0.16), (pole.x, pole.y, 0.06), "stoneD", subd=0, jitter=0.2)
    a = TW @ Vector((0.6 * math.cos(-0.6), 0.6 * math.sin(-0.6), 2.55))
    b = pole + Vector((0, 0, 4.4))
    sag = lambda t: Vector((0, 0, -0.22 * math.sin(math.pi * t)))  # noqa: E731
    m.sweep([tuple(a.lerp(b, k / 6) + sag(k / 6)) for k in range(7)], circ(0.014, 4), "rope", smooth=True)
    cloth = ("curtain", "fabB", "plkOchre", "curtainR")
    d = (b - a).normalized()
    yaw = math.atan2(d.y, d.x)
    for k in range(4):
        t = (k + 0.8) / 5.2
        p = a.lerp(b, t) + sag(t)
        h = 0.48 + 0.1 * (k % 2)
        m.box((0.34, 0.02, h), (p.x, p.y, p.z - h / 2 - 0.02), cloth[k] if cloth[k] != "plkOchre" else "fabG", rot=(0, 0, yaw), sway=1.0)
    # ── cờ dây: gác chuông → chóp gác xép ──
    a2 = TW @ Vector((-0.36, -0.36, 6.25))
    b2 = F2 @ RT((-1.0, -0.4, 2.05), 0.14, -0.04, -0.02) @ Vector((1.2, -1.05, 1.55))
    m.sweep([tuple(a2.lerp(b2, k / 6) - Vector((0, 0, 0.35 * math.sin(math.pi * k / 6)))) for k in range(7)], circ(0.012, 4), "rope", smooth=True)
    flags = ("curtainR", "plkOchre", "fabB", "curtain", "fabG", "curtainR", "plkOchre")
    d2 = (b2 - a2)
    yaw2 = math.atan2(d2.y, d2.x)
    for k in range(7):
        t = (k + 0.6) / 7.4
        p = a2.lerp(b2, t) - Vector((0, 0, 0.35 * math.sin(math.pi * t)))
        key = flags[k] if not flags[k].startswith("plk") else "fabG" if k % 2 else "curtain"
        m.prism([(-0.11, 0.0), (0.11, 0.0), (0.0, -0.26)], 0.015, key, loc=(p.x, p.y, p.z - 0.01), rot=(0, 0, yaw2), sway=1.0)
    # ── cây leo: cà kheo trước + góc tây tầng dưới; chậu cây trên sàn ──
    for cx_, cy_, z0, n in ((-2.25, -1.75, 0.3, 4), (-2.05, -0.92, WH_FLOOR, 4)):
        pts = [(cx_ + 0.05 * math.sin(k * 1.7), cy_ - 0.06, z0 + k * 0.45) for k in range(n + 1)]
        m.sweep(pts, circ(0.03, 4), "leafDeep", smooth=True, up=(0, 1, 0))
        for k in range(n + 1):
            m.blob((0.24, 0.19, 0.21), (pts[k][0] + rnd.uniform(-0.1, 0.1), cy_ - 0.08 + rnd.uniform(-0.08, 0.08), pts[k][2] + 0.1), "leaf", key2="leafL",
                   subd=0, jitter=0.22, grad=(z0, z0 + 2.2), sway=0.5)
    for k, (px, py, col) in enumerate(((0.35, -1.6, "pinkF"), (-2.05, -1.55, "nanohana"), (1.2, 0.4, "blueF"))):
        m.cyl(0.16, 0.22, (px, py, WH_FLOOR), "terracotta", r2=0.13, segs=8)
        m.blob((0.25, 0.25, 0.22), (px, py, WH_FLOOR + 0.36), "leafD", key2="leaf", subd=0, jitter=0.25, grad=(WH_FLOOR + 0.2, WH_FLOOR + 0.6), sway=0.5)
        m.blob((0.11, 0.11, 0.1), (px + 0.08, py - 0.06, WH_FLOOR + 0.5), col, subd=0, jitter=0.2, sway=0.6)
    lantern(m, (-0.62, -1.22, WH_FLOOR + 1.42), r=0.13, h=0.3, cord=0.2)
    # củi xếp cạnh thùng nước
    for k in range(4):
        z = WH_FLOOR + 0.075 + (k // 3) * 0.13
        y = 0.72 + (k % 3) * 0.155 + (k // 3) * 0.08
        m.rod((1.05, y, z), (1.6, y, z), 0.075, "woodM", segs=5)


@model("fk_windhouse_l1", ao=0.8, lo=0.45, group="buildings")
def build_windhouse_l1(m):
    """LOD1 (xa > 46 m): giữ BÓNG DÁNG — mỏm đá, cà kheo, hai tầng phình, mái cong, gác xép rơm, gác chuông nón đồng, ô cửa chìa,
    ống khói đá + đồng, gian guồng, cửa sổ sáng — ≤ 1,5 k tam giác"""
    Z = WH_Z
    m.blob((2.8, 2.4, 1.2), (0.2, 0.25, 0.25), "stone", subd=1, jitter=0.16, flat=-0.45)
    for x, y in ((-2.25, -1.75), (2.15, 1.8), (-2.25, 1.75), (-0.2, -1.85)):
        m.rod((x * 1.12, y * 1.1, 0.15), (x, y, Z), 0.11, "woodD", segs=4, smooth=False)
    m.box((4.8, 3.9, 0.16), (-0.05, 0, Z), "woodL")

    def f1(s):
        s.box((3.0, 2.5, 1.9), (0, 0, 0.95), "plaster")
        s.box((3.07, 2.57, 0.5), (0, 0, 0.25), "woodM")
        s.cyl(0.33, 0.05, (0.78, -1.25, 1.18), "glow_win", segs=8, rot=(math.pi / 2, 0, 0))
    _place(m, RT((-0.55, 0.3, WH_FLOOR), 0.03, 0.012, -0.015), f1)
    F2 = RT((-0.35, 0.25, WH_FLOOR + 1.9), -0.07, 0.0, 0.025)

    def f2(s):
        W, D, H = 4.3, 3.3, 1.75
        s.box((W, D, H), (0, 0, H / 2), "plkTeal")
        s.box((1.4, 0.04, H - 0.4), (0.15, -D / 2 - 0.02, H / 2), "plaster")
        s.box((1.3, 0.04, H - 0.4), (1.5, -D / 2 - 0.02, H / 2), "plkOchre")
        s.cyl(0.42, 0.05, (0.15, -D / 2 - 0.01, 0.98), "glow_win", segs=8, rot=(math.pi / 2, 0, 0))
        s.cyl(0.27, 0.05, (-1.3, -D / 2 + 0.01, 1.0), "glow_win", segs=6, rot=(math.pi / 2, 0, 0))
        _curve_gable(s, W + 1.15, D / 2 + 0.62, H + 1.85, H - 0.05, 0.17, lift=0.42, rsag=0.2, nx=4, nt=2, curl=False)

        def gable(x):
            t = p_prism([(-D / 2, H), (D / 2, H), (0, H + 1.6)], 0.06)
            s.put(t, "plkRose", M=RT((x, 0, 0), math.pi / 2))
        gable(-W / 2)
        gable(W / 2)
    _place(m, F2, f2)

    def att(s):
        s.box((1.8, 1.5, 1.7), (0, 0, 0.85), "plkRose")
        s.cyl(0.3, 0.05, (0.1, -0.8, 1.08), "glow_win", segs=6, rot=(math.pi / 2, 0, 0))
        hip_roof(s, 2.55, 2.2, 0.2, 1.72, 3.45, 0.32, "thatch", key2="thatchL", bevel=0.0, grad=(1.5, 3.5))
        s.sweep([(-1.0, 0.1, 1.2), (-1.3, 0.1, 1.4), (-1.3, 0.1, 2.6), (-1.1, 0.12, 3.6)], circ(0.08, 5), "tin", up=(0, 1, 0))
    _place(m, F2 @ RT((-1.0, -0.4, 2.05), 0.14, -0.04, -0.02), att)

    def tw(s):
        s.cyl(0.72, 1.9, (0, 0, -1.85), "stoneL", r2=0.68, segs=8, smooth=False)
        s.cyl(0.62, 5.3, (0, 0, 0), "plkCream", r2=0.56, segs=8)
        s.cyl(0.18, 0.05, (0.0, -0.6, 2.75), "glow_win", segs=6, rot=(math.pi / 2, 0, 0))
        s.cyl(0.7, 1.15, (0, 0, 5.3), "woodD", r2=0.66, segs=8)
        s.lathe([(0.0, 0.04), (1.0, 0.0), (0.66, 0.46), (0.25, 1.32), (0.0, 1.95)], (0, 0, 6.47), "patina", segs=8)
        s.rod((0, 0, 8.4), (0, 0, 9.1), 0.04, "copperD", segs=4)
    _place(m, RT((1.85, -0.95, WH_FLOOR), 0.0, 0.02, 0.04), tw)

    def ori(s):
        s.lathe([(0.0, -0.75), (0.55, 0.0), (0.55, 1.95), (0.0, 1.96)], (0, 0, 0), "plaster", segs=8)
        s.lathe([(0.0, 1.97), (0.78, 1.95), (0.0, 3.33)], (0, 0, 0), "shingle", segs=8)
        s.cyl(0.2, 0.05, (0.1, -0.58, 0.85), "glow_win", segs=6, rot=(math.pi / 2, 0, 0))
    _place(m, F2 @ RT((-2.2, -1.55, 0.55), 0.0), ori)
    m.box((0.7, 0.6, 8.9), (-1.95, 2.3, 4.45), "stone")
    m.box((0.8, 0.68, 0.1), (-1.95, 2.3, 9.0), "tileD")

    def chim(s):
        s.sweep([(0.45, 1.05, 2.0), (0.38, 1.2, 4.0), (1.0, 1.5, 4.32)], circ(0.17, 5), "copper", up=(0, 1, 0))
    _place(m, F2, chim)

    def anx(s):
        s.box((1.3, 1.45, 1.52), (0, 0, 0.76), "plkRose")
        s.put(p_box(1.9, 1.85, 0.06), "tin", M=RT((-0.12, 0, 1.76), 0.0, 0.0, 0.3))
    _place(m, RT((-2.75, -0.25, Z + 0.04), 0.05), anx)


@model("fk_windhouse_wheel", ao=0.5, lo=0.6, group="buildings")
def build_windhouse_wheel(m):
    """guồng gió nhỏ: 8 nan tre + cánh vải hai màu xen kẽ, quay quanh trục Blender Y (gốc = tâm trục, mặt trước −Y), bán kính WH_WHEEL_R"""
    k = WH_WHEEL_R / 1.02
    m.cyl(0.13, 0.16, (0, 0.06, 0), "copperD", rot=(math.pi / 2, 0, 0), segs=8)
    m.ell((0.08, 0.08, 0.08), (0, -0.12, 0), "copper")
    for a in range(8):
        R = Matrix.Rotation(a * math.pi / 4, 4, "Y")
        sub = M("tmp")
        sub.box((0.04, 0.04, 1.0 * k), (0, 0, 0.55 * k), "bambooD")
        sub.box((0.3 * k, 0.015, 0.55 * k), (0.16 * k, -0.03, 0.72 * k), ("curtain", "curtainR", "curtain", "fabB")[a % 4], sway=0.0)
        bmesh.ops.transform(sub.bm, matrix=R, verts=list(sub.bm.verts))
        merge_model(m, sub)
    ring = [(math.cos(i * math.pi / 8) * WH_WHEEL_R, 0.0, math.sin(i * math.pi / 8) * WH_WHEEL_R) for i in range(17)]
    m.sweep(ring, circ(0.025, 4), "bamboo", up=(0, 1, 0))
