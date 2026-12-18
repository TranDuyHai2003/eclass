"""
Phủ tranh vẽ tay lên nhân vật của game Pháo Đài Pha Lê (PLAN-do-hoa-moi mục 15).
Mô hình dựng bằng phao-dai-linh.py / phao-dai-quai*.py chỉ có màu theo đỉnh; ở đây xuất tấm mẫu nhìn trước / nhìn sau, nhờ Gemini vẽ đè đúng khuôn,
rồi chiếu tranh ngược lại lên từng mặt và ghi vào chính file glb.

  python scripts/phao-dai-ve-tay.py mau <thư-mục-glb> ra.png tên,tên          # tấm mẫu: mỗi nhân vật hai ô trước, sau
  python scripts/phao-dai-ve-tay.py phu <thư-mục-glb> tranh.png tên,tên <thư-mục-ra> [ảnh-kiểm]

Cần numpy + PIL (không cần Blender). Mặt nào không hiện trong hai góc nhìn, hoặc nằm quá nghiêng, thì giữ màu theo đỉnh (đã chỉnh cho khớp tông tranh).
"""
import io
import json
import math
import struct
import sys

import numpy as np
from PIL import Image, ImageFilter

BG = np.array([255, 79, 216.0])
# mỗi nhân vật hai ô tranh, mỗi ô (xoay ngang, ngẩng): máy quay trong game luôn nhìn từ trên xuống
UPRIGHT = ((0.0, 0.30), (math.pi, 0.42))
# thú bốn chân, chim: một ô nhìn ngang (bên kia lấy tranh lật gương), một ô nhìn trước mặt
BEAST = ((math.pi / 2, 0.34), (0.0, 0.42))
BEASTS = {"wolf", "heo-chua", "huou-suong", "bo-giap"}
# tháp, công trình: đứng yên, máy quay nhìn từ mọi hướng, chếch cao
TOWER = ((0.0, 0.62), (math.pi, 0.62))
# chim xoè cánh ngang: phải nhìn từ cao xuống mới thấy mặt cánh
BIRD = ((0.0, 0.85), (math.pi, 1.0))
CELL = (1.46, 2.20)  # khung một ô theo đơn vị mô hình cao 1.6
PX = 236  # điểm ảnh cho một đơn vị trên ảnh trong game
MIN_FACE = 0.04  # mặt nghiêng hơn mức này thì không lấy tranh


def at_count(js, at):
    return js["accessors"][at["POSITION"]]["count"]


def read(path):
    b = open(path, "rb").read()
    n = struct.unpack("<I", b[12:16])[0]
    js, blob = json.loads(b[20 : 20 + n]), b[28 + n :]
    pr = js["meshes"][0]["primitives"][0]

    def acc(i):
        a = js["accessors"][i]
        v = js["bufferViews"][a["bufferView"]]
        t = {5120: "i1", 5121: "u1", 5122: "<i2", 5123: "<u2", 5125: "<u4"}[a["componentType"]]
        k = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
        return np.frombuffer(blob[v["byteOffset"] : v["byteOffset"] + v["byteLength"]], t).reshape(-1, k).copy()

    at, ex = pr["attributes"], js["scenes"][0]["extras"]
    g = dict(name=js["nodes"][0]["name"], raw=acc(at["POSITION"]), nrm=acc(at["_NRM"]), col=acc(at["COLOR_0"]), bone=acc(at["_BONE"]) if "_BONE" in at else np.zeros((at_count(js, at), 4), "u1"), I=acc(pr["indices"]).reshape(-1, 3).astype(int), ex=ex)
    g["beast"] = g["name"] in BEASTS
    g["views"] = TOWER if "/thap/" in path or "/goc-thap/" in path else BEAST if g["beast"] else BIRD if g["name"] == "qua-lua" else UPRIGHT
    g["P"] = g["raw"][:, :3] / 32767 * ex["scale"]
    g["N"] = g["nrm"][:, :3] / np.maximum(np.linalg.norm(g["nrm"][:, :3].astype(float), axis=1, keepdims=True), 1e-6)
    return g


def frame(g):
    """Tâm và tỉ lệ để mọi nhân vật vừa một ô, tính theo khung bao thật ở cả hai góc"""
    box = []
    for v in g["views"]:
        q = g["P"] @ turn(*v).T
        box.append((q.min(0), q.max(0)))
    wide = max(b[1][0] - b[0][0] for b in box)
    tall = max(b[1][1] - b[0][1] for b in box)
    k = min(CELL[0] / wide, CELL[1] / tall) * 0.94
    return k, [((b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2) for b in box]


def turn(az, el):
    ca, sa, ce, se = math.cos(az), math.sin(az), math.cos(el), math.sin(el)
    return np.array([[1, 0, 0], [0, ce, -se], [0, se, ce]]) @ np.array([[ca, 0, -sa], [0, 1, 0], [sa, 0, ca]])


def project(g, v, w, h):
    """Đỉnh → (cột, hàng, sâu) trong ô w × h; v = 2: nhìn từ bên kia, toạ độ đã lật về đúng tranh ô 0"""
    if v == 2:
        k, mid = frame(g)
        q = (g["P"] * [-1, 1, 1]) @ turn(*g["views"][0]).T
        s = w / CELL[0] * k
        return np.stack([w / 2 + (q[:, 0] - mid[0][0]) * s, h / 2 - (q[:, 1] - mid[0][1]) * s, q[:, 2]], 1)
    k, mid = frame(g)
    q = g["P"] @ turn(*g["views"][v]).T
    s = w / CELL[0] * k
    return np.stack([w / 2 + (q[:, 0] - mid[v][0]) * s, h / 2 - (q[:, 1] - mid[v][1]) * s, q[:, 2]], 1)


def raster(S, I, w, h, keep=None):
    """Bộ đệm sâu: số mặt gần nhất tại mỗi điểm ảnh và toạ độ trọng tâm; keep = chỉ các mặt này"""
    zb = np.full((h, w), -1e9)
    fid = np.full((h, w), -1)
    bar = np.zeros((h, w, 3))
    for t in range(len(I)) if keep is None else np.flatnonzero(keep):
        a, b, c = S[I[t]]
        d = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if d >= -1e-9:  # trục y hướng xuống: mặt quay về phía nhìn có diện tích âm
            continue
        x0, x1 = max(0, int(min(a[0], b[0], c[0]))), min(w - 1, int(max(a[0], b[0], c[0])) + 1)
        y0, y1 = max(0, int(min(a[1], b[1], c[1]))), min(h - 1, int(max(a[1], b[1], c[1])) + 1)
        if x0 > x1 or y0 > y1:
            continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        u = ((b[0] - X) * (c[1] - Y) - (b[1] - Y) * (c[0] - X)) / d
        v = ((c[0] - X) * (a[1] - Y) - (c[1] - Y) * (a[0] - X)) / d
        r = 1 - u - v
        z = u * a[2] + v * b[2] + r * c[2]
        win = (u >= -1e-6) & (v >= -1e-6) & (r >= -1e-6) & (z > zb[y0 : y1 + 1, x0 : x1 + 1])
        zb[y0 : y1 + 1, x0 : x1 + 1][win] = z[win]
        fid[y0 : y1 + 1, x0 : x1 + 1][win] = t
        bar[y0 : y1 + 1, x0 : x1 + 1][win] = np.stack([u, v, r], -1)[win]
    return zb, fid, bar


def shot(g, v, w, h, ss=2):
    """Ảnh mẫu một ô: màu đỉnh, ánh sáng dịu, nét mực ở mép và chỗ gãy sâu"""
    W, H = w * ss, h * ss
    S = project(g, v, W, H)
    zb, fid, bar = raster(S, g["I"], W, H)
    hit = fid >= 0
    tri = g["I"][fid[hit]]
    C = (g["col"][:, :3] / 255.0) ** 2
    col = np.einsum("nk,nkc->nc", bar[hit], C[tri])
    nn = np.einsum("nk,nkc->nc", bar[hit], g["N"][tri]) @ turn(*g["views"][v]).T
    nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-6)
    li = 0.62 + 0.45 * np.clip(nn @ np.array([-0.40, 0.65, 0.65]), 0, 1)
    img = np.tile(BG, (H, W, 1))
    img[hit] = np.clip(col * li[:, None], 0, 1) ** (1 / 2.2) * 255
    # nét mực
    e = np.zeros((H, W), bool)
    z = np.where(hit, zb, -3)
    for ax in (0, 1):
        d = np.abs(np.diff(z, axis=ax)) > 0.06
        e[tuple(slice(0, n) for n in d.shape)] |= d
    m = Image.fromarray((e * 255).astype("u1")).filter(ImageFilter.MaxFilter(2 * ss + 1))
    img[np.array(m) > 0] = (43, 26, 56)
    return Image.fromarray(img.astype("u1")).resize((w, h), Image.LANCZOS)


def sheet_size(n):
    """Khổ 16:9 như ảnh Gemini trả về; mỗi ô đúng tỉ lệ CELL, canh giữa theo hàng"""
    cols = n * 2
    H = 1536
    W = H * 16 // 9
    w = min(W // cols, int(H * 0.97 * CELL[0] / CELL[1]))
    h = int(w * CELL[1] / CELL[0])
    return W, H, w, h, [(int((i + 0.5) * W / cols - w / 2), (H - h) // 2) for i in range(cols)]


def template(gs):
    W, H, w, h, at = sheet_size(len(gs))
    out = Image.new("RGB", (W, H), tuple(int(x) for x in BG))
    for i, g in enumerate(gs):
        for v in (0, 1):
            out.paste(shot(g, v, w, h), at[i * 2 + v])
    return out


def bgmask(a, bg=None):
    """Nền hồng → True; bg = màu nền thật của tranh (Gemini hay làm lệch đi một chút)"""
    a = a.astype(float)
    bg = BG if bg is None else bg
    d = np.sqrt(((a - bg) ** 2).sum(-1))
    # mép mờ: pha giữa nền và nét mực thì vẫn cùng hướng màu với nền
    lum = a.sum(-1) / bg.sum()
    same = np.sqrt(((a - bg * lum[..., None]) ** 2).sum(-1))
    return (d < 46) | ((same < 26) & (lum > 0.72) & (lum < 1.15))


def ground_of(img):
    """Màu nền của cả tấm: trung vị dải mép trên và dưới"""
    a = np.array(img).astype(float)
    return np.median(np.concatenate([a[8:40].reshape(-1, 3), a[-40:-8].reshape(-1, 3)]), 0)


def fit(art, ref, bg):
    """
    Căn tranh vào mẫu trong một ô: so khung bao để lấy tỉ lệ, rồi dò thêm dời và co giãn nhỏ cho bóng người trùng nhất.
    Trả về ảnh đã căn và tỉ lệ trùng bóng.
    """
    R = ~bgmask(np.array(ref))
    A = np.array(art)
    M = ~bgmask(A, bg)

    def box(m):
        ys, xs = np.flatnonzero(m.sum(1) > 3), np.flatnonzero(m.sum(0) > 3)
        return xs[0], ys[0], xs[-1] + 1, ys[-1] + 1

    rb, ab = box(R), box(M)
    best = None
    small = 4
    Rs = np.array(Image.fromarray(R.astype("u1") * 255).resize((R.shape[1] // small, R.shape[0] // small), Image.BOX)) > 127
    Mi = Image.fromarray(M.astype("u1") * 255)

    def score(p):
        sx, sy, dx, dy = p
        t = Mi.transform((Rs.shape[1], Rs.shape[0]), Image.AFFINE, (sx * small, 0, dx, 0, sy * small, dy), Image.BILINEAR)
        m = np.array(t) > 127
        return (m & Rs).sum() / max(1, (m | Rs).sum())

    sx, sy = (ab[2] - ab[0]) / (rb[2] - rb[0]), (ab[3] - ab[1]) / (rb[3] - rb[1])
    starts = [(1.0, 1.0, 0.0, 0.0), (sx, sy, ab[0] - rb[0] * sx, ab[1] - rb[1] * sy)]
    for p in starts:
        s = score(p)
        step = [0.03, 0.03, 12.0, 12.0]
        while max(step[2:]) > 0.6:
            moved = False
            for i in range(4):
                for d in (1, -1):
                    q = list(p)
                    q[i] += d * step[i]
                    if i < 2:  # co giãn quanh tâm ô
                        q[i + 2] -= d * step[i] * (R.shape[1], R.shape[0])[i] / 2
                    t = score(q)
                    if t > s:
                        p, s, moved = tuple(q), t, True
            if not moved:
                step = [x / 2 for x in step]
        if best is None or s > best[0]:
            best = (s, p)
    s, (sx, sy, dx, dy) = best
    return Image.fromarray(A).transform(ref.size, Image.AFFINE, (sx, 0, dx, 0, sy, dy), Image.BICUBIC, fillcolor=tuple(int(x) for x in bg)), s


def spread(a, m, n):
    """Loang màu từ vùng m ra ngoài n điểm ảnh (mép không dính nền khi thu nhỏ)"""
    a, m = a.astype(float).copy(), m.copy()
    for _ in range(n):
        acc, cnt = np.zeros_like(a), np.zeros(m.shape)
        for dy, dx in ((0, 1), (1, 0), (0, -1), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            k = np.roll(m, (dy, dx), (0, 1))
            acc += np.roll(a, (dy, dx), (0, 1)) * k[..., None]
            cnt += k
        new = ~m & (cnt > 0)
        a[new] = acc[new] / cnt[new][:, None]
        m |= new
    a[~m] = a[m].mean(0)
    return a


def wrap(g, arts, bg):
    """Chiếu hai tranh lên mô hình: chia mặt cho góc nhìn rõ hơn, tách đỉnh, tính độ phủ, chỉnh màu đỉnh theo tranh"""
    px = PX * (0.8 if g["views"] is TOWER else 1)  # tháp đứng yên, nhìn từ xa: tranh nhỏ hơn cho nhẹ
    w, h = int(CELL[0] * px), int(CELL[1] * px)
    I = g["I"]
    face = np.cross(g["P"][I[:, 1]] - g["P"][I[:, 0]], g["P"][I[:, 2]] - g["P"][I[:, 0]])
    face /= np.maximum(np.linalg.norm(face, axis=1, keepdims=True), 1e-9)
    gain, uv, tex = [], [], []
    views = (0, 1, 2) if g["beast"] else (0, 1)

    def aim(n, v):
        """Pháp tuyến theo hướng nhìn v"""
        return (n * [-1, 1, 1]) @ turn(*g["views"][0]).T if v == 2 else n @ turn(*g["views"][v]).T

    for v in views:
        S = project(g, v, w * 2, h * 2)
        _, fid, _ = raster(S, I[:, ::-1] if v == 2 else I, w * 2, h * 2)
        seen = np.bincount(fid[fid >= 0], minlength=len(I)).astype(float)
        T = S[I]
        area = np.abs((T[:, 1, 0] - T[:, 0, 0]) * (T[:, 2, 1] - T[:, 0, 1]) - (T[:, 1, 1] - T[:, 0, 1]) * (T[:, 2, 0] - T[:, 0, 0])) / 2
        see = np.clip(seen / np.maximum(area, 1.0), 0, 1)
        n = aim(face, v)
        gain.append(np.where((see > 0.5) & (n[:, 2] > MIN_FACE), n[:, 2] * see, 0))
        uv.append(np.stack([(S[:, 0] / (w * 2) + v % 2) / 2, S[:, 1] / (h * 2)], 1))
        if v == 2:
            continue
        a = np.array(arts[v].resize((w, h), Image.LANCZOS)).astype(float)
        m = ~bgmask(a, bg)
        m = np.array(Image.fromarray(m.astype("u1") * 255).filter(ImageFilter.MinFilter(5))) > 0
        # sát mép bóng mà còn ửng hồng của nền (Gemini hay tô hắt sáng màu nền lên mép): bỏ, để màu bên trong loang ra
        rim = ~(np.array(Image.fromarray(m.astype("u1") * 255).filter(ImageFilter.MinFilter(41 if g["views"] is TOWER else 15))) > 0) & m
        pink = np.sqrt(((a - bg) ** 2).sum(-1)) < (150 if g["views"] is TOWER else 110)
        m &= ~(rim & pink)
        # màu ám nền hồng: chỗ tranh ngả hồng tím mà mẫu không có màu đó thì lấy màu mẫu, giữ độ sáng của tranh
        ref = np.array(shot(g, v, w, h)).astype(float)
        def magenta(x):
            r, gg, b = x[..., 0], x[..., 1], x[..., 2]
            return (r - gg > 28) & (b - gg > 18) & (np.abs(r - b) < 120)
        bad = m & magenta(a) & ~magenta(ref) & ~bgmask(ref)
        if bad.any():
            lum = lambda x: x.mean(-1, keepdims=True) + 1
            a[bad] = np.clip(ref[bad] * (lum(a[bad]) / lum(ref[bad])) ** 0.8, 0, 255)
        tex.append(spread(a, m, 14))
    atlas = np.concatenate(tex, 1)
    if g["beast"]:
        gain[1] = gain[1] * 0.8  # mặt chéo ưu tiên tranh nhìn ngang: rõ hơn
    pick = np.argmax(gain, 0)
    ok = np.max(gain, 0) > 0
    # mỗi đỉnh tách theo (đỉnh, góc nhìn, có tranh hay không)
    key = I * 8 + (pick * 2 + ok)[:, None]
    uniq, inv = np.unique(key.ravel(), return_inverse=True)
    src, view, has = uniq // 8, (uniq % 8) // 2, uniq % 2
    UV = np.stack(uv)[view, src]
    nz = np.array([aim(g["N"][i], v)[2] for i, v in zip(src, view)])
    cover = has * np.clip((nz + 0.02) / 0.14, 0, 1)
    # mặt không có tranh: mượn màu tranh của những đỉnh gần đó vốn cùng màu gốc (cùng món đồ)
    C = (g["col"][src, :3] / 255.0) ** 2
    px = np.clip((UV * [atlas.shape[1], atlas.shape[0]]).astype(int), 0, [atlas.shape[1] - 1, atlas.shape[0] - 1])
    soft = np.array(Image.fromarray(np.clip(atlas, 0, 255).astype("u1")).filter(ImageFilter.GaussianBlur(2))).astype(float)
    art = (soft[px[:, 1], px[:, 0]] / 255) ** 2.2
    tone = C / np.maximum(C.sum(1, keepdims=True), 1e-3)
    lum = np.sqrt(C.mean(1, keepdims=True))
    key2 = np.concatenate([tone * 3.2, lum * 0.8], 1)
    good = np.flatnonzero(cover > 0.75)
    P = g["P"][src]
    same = g["bone"][src, 0]
    out = C.copy()
    for i in range(len(C)):
        dc = ((key2[good] - key2[i]) ** 2).sum(1)
        dp = ((P[good] - P[i]) ** 2).sum(1) + (same[good] != same[i]) * 0.02
        for near in (0.012, 0.05, 0.4):
            k = np.exp(-dc / 0.012) * np.exp(-dp / near)
            if k.sum() > 0.6:
                break
        if k.sum() > 0.05:
            out[i] = (k[:, None] * art[good]).sum(0) / k.sum()
        dark = np.clip(lum[i, 0] / max(1e-3, (k * lum[good, 0]).sum() / max(k.sum(), 1e-6)), 0.75, 1.1)
        out[i] *= dark
    # đỉnh được tranh phủ kín thì màu riêng không còn nhìn thấy: gộp các đỉnh chỉ khác nhau ở màu (nhẹ file)
    full = cover > 0.97
    rgb = np.where(full[:, None], 0, np.round(np.sqrt(np.clip(out, 0, 1)) * 28)).astype(int)
    nq = np.round(g["nrm"][src, :3] / 127 * 9).astype(int)
    k2 = np.concatenate([g["raw"][src, :3], g["bone"][src, :1], nq, rgb, g["col"][src, 3:4], view[:, None], np.round(cover * 12).astype(int)[:, None]], 1).astype(int)
    _, first, back = np.unique(k2, axis=0, return_index=True, return_inverse=True)
    src, UV, cover, out, inv = src[first], UV[first], cover[first], out[first], back.ravel()[inv.ravel()]
    return dict(src=src, I=inv.reshape(-1, 3), uv=UV, cover=cover, col=out, atlas=Image.fromarray(np.clip(atlas, 0, 255).astype("u1")), ok=ok)


def write(g, k, path):
    """Ghi lại glb: thêm TEXCOORD_0 (u16), độ phủ tranh ở byte thứ hai của _BONE, ảnh webp nhúng trong file"""
    src = k["src"]
    col = np.concatenate([np.round(np.sqrt(np.clip(k["col"], 0, 1)) * 255), g["col"][src, 3:]], 1).astype("u1")
    bone = np.zeros((len(src), 4), "u1")
    bone[:, 0] = g["bone"][src, 0]
    bone[:, 1] = np.round(k["cover"] * 255)
    uv = np.round(np.clip(k["uv"], 0, 1) * 65535).astype("<u2")
    img = io.BytesIO()
    k["atlas"].save(img, "WEBP", quality=74 if g["views"] is TOWER else 80, method=6)
    blob, views, acc = b"", [], []
    for arr, target, ctype, kind, norm in ((g["raw"][src], 34962, 5122, "VEC4", 1), (g["nrm"][src], 34962, 5120, "VEC4", 1), (col, 34962, 5121, "VEC4", 1), (bone, 34962, 5121, "VEC4", 0), (uv, 34962, 5123, "VEC2", 1), (k["I"].astype("<u2"), 34963, 5123, "SCALAR", 0)):
        blob += b"\0" * (-len(blob) % 4)
        views.append(dict(buffer=0, byteOffset=len(blob), byteLength=arr.nbytes, target=target))
        a = dict(bufferView=len(views) - 1, componentType=ctype, count=arr.size if kind == "SCALAR" else len(arr), type=kind)
        if norm:
            a["normalized"] = True
        acc.append(a)
        blob += arr.tobytes()
    blob += b"\0" * (-len(blob) % 4)
    views.append(dict(buffer=0, byteOffset=len(blob), byteLength=len(img.getvalue())))
    blob += img.getvalue()
    blob += b"\0" * (-len(blob) % 4)
    doc = dict(asset=dict(version="2.0", generator="scripts/phao-dai-ve-tay.py"), extensionsUsed=["EXT_texture_webp"], scene=0, scenes=[dict(nodes=[0], extras=g["ex"])], nodes=[dict(name=g["name"], mesh=0)],
               meshes=[dict(name=g["name"], primitives=[dict(attributes=dict(POSITION=0, _NRM=1, COLOR_0=2, _BONE=3, TEXCOORD_0=4), indices=5, material=0)])],
               materials=[dict(name="tranh", pbrMetallicRoughness=dict(baseColorTexture=dict(index=0)))], textures=[dict(extensions=dict(EXT_texture_webp=dict(source=0)))],
               images=[dict(mimeType="image/webp", bufferView=6)], accessors=acc, bufferViews=views, buffers=[dict(byteLength=len(blob))])
    js = json.dumps(doc, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    with open(path, "wb") as fh:
        fh.write(struct.pack("<4sII", b"glTF", 2, 28 + len(js) + len(blob)) + struct.pack("<I4s", len(js), b"JSON") + js + struct.pack("<I4s", len(blob), b"BIN\0") + blob)
    print(f"{g['name']}: {len(k['I'])} tam giác, {len(src)} đỉnh, ảnh {len(img.getvalue()) / 1024:.0f} KB, cả file {(28 + len(js) + len(blob)) / 1024:.0f} KB, {100 * k['ok'].mean():.0f}% mặt có tranh")


def preview(g, k, size=620):
    """Xem lại mô hình đã phủ tranh ở góc máy của game và vài góc khó"""
    P, uv, A = g["P"][k["src"]], k["uv"], np.array(k["atlas"]).astype(float)
    cells = []
    for az, el in ((0.0, 0.3), (0.55, 0.55), (-0.8, 0.75), (1.57, 0.5), (2.6, 0.7)):
        R = turn(az, el)
        q = P @ R.T
        s = size / 2.5
        S = np.stack([size / 2 + q[:, 0] * s, size * 0.5 - (q[:, 1] - g["P"][:, 1].max() / 2 * math.cos(el)) * s, q[:, 2]], 1)
        _, fid, bar = raster(S, k["I"], size, size)
        hit = fid >= 0
        tri = k["I"][fid[hit]]
        b = bar[hit]
        t = np.einsum("nk,nkc->nc", b, uv[tri])
        tx = A[np.clip((t[:, 1] * A.shape[0]).astype(int), 0, A.shape[0] - 1), np.clip((t[:, 0] * A.shape[1]).astype(int), 0, A.shape[1] - 1)]
        cv = np.einsum("nk,nk->n", b, k["cover"][tri])[:, None]
        base = np.clip(np.einsum("nk,nkc->nc", b, k["col"][tri]), 0, 1) ** (1 / 2.2) * 255
        im = np.tile(np.array([186, 206, 178.0]), (size, size, 1))
        im[hit] = tx * cv + base * (1 - cv)
        cells.append(im)
    return np.concatenate(cells, 1)


if __name__ == "__main__":
    mode, folder, sheet, names = sys.argv[1:5]
    gs = [read(f"{folder}/{n}.glb") for n in names.split(",")]
    if mode == "mau":
        template(gs).save(sheet)
    else:
        out = sys.argv[5]
        W, H, w, h, at = sheet_size(len(gs))
        art = Image.open(sheet).convert("RGB").resize((W, H), Image.LANCZOS)
        bg = ground_of(art)
        rows = []
        for i, g in enumerate(gs):
            arts = []
            for v in (0, 1):
                x, y = at[i * 2 + v]
                a, s = fit(art.crop((x, y, x + w, y + h)), shot(g, v, w, h), bg)
                print(f"{g['name']} góc {v}: bóng trùng {100 * s:.1f}%")
                arts.append(a)
            k = wrap(g, arts, bg)
            write(g, k, f"{out}/{names.split(',')[i]}.glb")
            rows.append(preview(g, k))
        if len(sys.argv) > 6:
            Image.fromarray(np.concatenate(rows, 0).astype("u1")).save(sys.argv[6])
