#!/usr/bin/env node
/**
 * Dò chữ / khung TRÀN VIỀN và CHỒNG LẤN của giao diện game (dùng lại được cho mọi map) — Chrome headless qua CDP.
 *
 * Mỗi (ngôn ngữ × khổ màn × trạng thái): duyệt DOM trong vùng gốc (--root), báo:
 *   clip-x / clip-y  phần tử overflow hidden|clip có nội dung lớn hơn khung (chữ bị cắt mất)
 *   ellipsis         như clip-x nhưng có text-overflow: ellipsis (cắt có chủ ý — vẫn liệt kê để soát)
 *   clamp            như clip-y nhưng có line-clamp (rút gọn có chủ ý)
 *   scroll-x/y       khung cuộn (overflow auto|scroll) đang phải cuộn — được phép chỉ khi có [data-scroll-ok]
 *                    (tức là đã có dấu hiệu nhìn thấy được là cuộn được); khi đó in là "scroll-ok", không tính lỗi
 *   spill            chữ tràn RA NGOÀI hộp chứa (overflow visible) — vd. nhãn nowrap dài hơn nút
 *   offscreen        phần nhìn thấy được của phần tử vượt ra ngoài viewport
 *   overlap          (UI lượt 3) hai "lớp" HUD hiển thị (có nền / chữ / là nút) đè lên nhau. Lớp = tổ tiên gần nhất (kể cả chính nó)
 *                    có position absolute|fixed; hai lớp lồng nhau (huy hiệu trong thẻ) không tính. Bỏ qua phần tử trong
 *                    [data-overlay-ok] (tấm phủ có nền mờ — cố ý che cảnh / HUD phía sau). Nhãn trong cảnh (.w-labels) chỉ so với nhau.
 *   clip-cut         (lượt 3) dòng chữ bị clip-path (polygon / inset) của chính nó hoặc tổ tiên cắt (góc vát cắt mất chữ)
 *   mask-cut         (lượt 3) dòng chữ nằm ở vùng mask (linear-gradient) trong suốt < 50 %
 *   notch            (lượt 3) chữ / nút lấn vào vùng an toàn (tai thỏ / thanh home) — điện thoại được giả lập
 *                    env(safe-area-inset-*) bằng CDP Emulation.setSafeAreaInsetsOverride (ngang: trái / phải 47, đáy 21;
 *                    dọc: trên 47, đáy 34). Chrome cũ không có lệnh này → bỏ kiểm notch (in cảnh báo).
 * Bỏ qua: phần tử ẩn (checkVisibility), [data-audit-skip] và con của nó, nội dung SVG / canvas.
 *
 * Chạy (Node ≥ 22, cần dev server đang chạy):
 *   node scripts/ui-overflow-audit.mjs --base http://localhost:3150 --preset factory \
 *     [--sizes 1366x768,1920x1080,390x844,844x390,667x375] [--langs vi,en] [--states l1,l8,picker] [--skip-states a,b] \
 *     [--shots docs/ai-reviews/factory-map/shots --prefix ui2-after] [--shot-states l8,picker] [--json out.json] [--port 9561] \
 *     [--no-safe] [--headful]
 * Map khác: --preset none --url "http://localhost:3150/world/preview#go-farm" --root ".w-farm" (một trạng thái "base").
 * Thoát mã 1 nếu còn lỗi (mọi loại trừ ellipsis / clamp / scroll-ok).
 * Trạng thái có thể trả về chuỗi (lỗi → SKIP) hoặc { err?, note? } (note in kèm — vd. kết quả kiểm tay cầm).
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const argv = process.argv.slice(2);
const arg = (k, d) => {
  const i = argv.indexOf(`--${k}`);
  return i >= 0 ? (argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : true) : d;
};
const BASE = arg("base", process.env.BASE_URL ?? "http://localhost:3150");
const PRESET = arg("preset", "factory");
const SIZES = String(arg("sizes", "1366x768,1920x1080,390x844,844x390,667x375"))
  .split(",")
  .map((s) => s.split("x").map(Number));
const LANGS = String(arg("langs", "vi,en")).split(",");
const ONLY = arg("states", "") ? String(arg("states")).split(",") : null;
const SKIP = arg("skip-states", "") ? String(arg("skip-states")).split(",") : [];
const SHOTS = arg("shots", "");
const SHOT_ONLY = arg("shot-states", "") ? String(arg("shot-states")).split(",") : null;
const PREFIX = arg("prefix", "ui-audit");
const JSON_OUT = arg("json", "");
const PORT = Number(arg("port", 9561));
const SAFE = !arg("no-safe", false);
const CHROME = process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ───────────── hàm dò chạy TRONG trang ─────────────
/* eslint-disable no-undef */
function auditInPage(rootSel, opt) {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const ins = opt?.insets ?? { l: 0, t: 0, r: 0, b: 0 };
  const out = [];
  const roots = [...document.querySelectorAll(rootSel)];
  const name = (el) => {
    const cls = typeof el.className === "string" ? el.className.trim().split(/\s+/).filter((c) => c && !c.startsWith("is-")).slice(0, 2).join(".") : "";
    const t = (el.innerText ?? el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
    return `${el.tagName.toLowerCase()}${cls ? "." + cls : ""}${t ? ` "${t}"` : ""}`;
  };
  const shown = (el) => el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) ?? el.getClientRects().length > 0;
  const clipping = (cs) => cs.overflowX !== "visible" || cs.overflowY !== "visible";
  /** phần nhìn thấy của el sau khi bị các tổ tiên overflow ≠ visible cắt */
  // chỉ xét tổ tiên TRONG vùng gốc: khung ngoài (vd. .w-root overflow hidden = cỡ viewport) cắt mọi thứ nên sẽ che mất lỗi "ra ngoài màn"
  const visRect = (el, root) => {
    const r = el.getBoundingClientRect();
    let L = r.left, T = r.top, R = r.right, B = r.bottom;
    for (let p = el.parentElement; p && p !== root.parentElement && p !== document.documentElement; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (clipping(cs)) {
        const q = p.getBoundingClientRect();
        if (cs.overflowX !== "visible") {
          L = Math.max(L, q.left);
          R = Math.min(R, q.right);
        }
        if (cs.overflowY !== "visible") {
          T = Math.max(T, q.top);
          B = Math.min(B, q.bottom);
        }
      }
    }
    return { L, T, R, B, empty: R - L < 1 || B - T < 1 };
  };
  const blockOf = (el) => {
    for (let p = el; p; p = p.parentElement) {
      const d = getComputedStyle(p).display;
      if (d !== "inline" && d !== "contents") return p;
    }
    return el;
  };
  const push = (el, kind, extra) => out.push({ kind, el: typeof el === "string" ? el : name(el), ...extra });

  // ── clip-path / mask ──
  const splitTop = (s, sep) => {
    const parts = [];
    let d = 0, cur = "";
    for (const ch of s) {
      if (ch === "(") d++;
      if (ch === ")") d--;
      if (d === 0 && (sep === " " ? /\s/.test(ch) : ch === sep)) {
        if (cur.trim()) parts.push(cur.trim());
        cur = "";
      } else cur += ch;
    }
    if (cur.trim()) parts.push(cur.trim());
    return parts;
  };
  const len = (tok, size) => {
    const e = tok.replace(/^calc/, "").replace(/(-?[\d.]+)%/g, (_, v) => `(${size}*${v}/100)`).replace(/(-?[\d.]+)px/g, "$1");
    if (!/^[\d\s.+\-*/()]+$/.test(e)) return NaN;
    try {
      return Function(`return (${e})`)();
    } catch {
      return NaN;
    }
  };
  /** đa giác cắt (toạ độ trang) của phần tử p; null = không đo được */
  const clipPoly = (p, cp) => {
    const r = p.getBoundingClientRect();
    const m = cp.match(/^(polygon|inset)\((.*)\)$/s);
    if (!m) return null;
    if (m[1] === "inset") {
      const v = splitTop(m[2].split(/\bround\b/)[0], " ").map((t, i) => len(t, i % 2 ? r.width : r.height));
      const [t = 0, rr = t, b = t, l = rr] = v;
      if ([t, rr, b, l].some((x) => !Number.isFinite(x))) return null;
      return [
        [r.left + l, r.top + t],
        [r.right - rr, r.top + t],
        [r.right - rr, r.bottom - b],
        [r.left + l, r.bottom - b],
      ];
    }
    const pts = splitTop(m[2], ",").filter((x) => !/^(nonzero|evenodd)$/.test(x));
    const poly = pts.map((pt) => {
      const [a, b] = splitTop(pt, " ");
      return [r.left + len(a, r.width), r.top + len(b, r.height)];
    });
    return poly.length >= 3 && poly.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)) ? poly : null;
  };
  const inPoly = (x, y, poly) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  const segDist = (x, y, [x1, y1], [x2, y2]) => {
    const dx = x2 - x1, dy = y2 - y1;
    const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(x - x1 - t * dx, y - y1 - t * dy);
  };
  const polyDist = (x, y, poly) => Math.min(...poly.map((p, i) => segDist(x, y, p, poly[(i + 1) % poly.length])));
  const alphaOf = (c) => (/transparent/.test(c) ? 0 : (c.match(/rgba?\([^)]*[,/]\s*([\d.]+%?)\s*\)/)?.[1] ?? "1")).toString();
  /** độ trong suốt của mask linear-gradient tại điểm (x, y); null = không đo được */
  const maskAlpha = (p, mi, x, y) => {
    const m = mi.match(/^linear-gradient\((.*)\)$/s);
    if (!m) return null;
    const r = p.getBoundingClientRect();
    let parts = splitTop(m[1], ",");
    let ang = 180;
    if (/^(to |-?[\d.]+deg)/.test(parts[0])) {
      const d = parts.shift();
      ang = { "to top": 0, "to right": 90, "to bottom": 180, "to left": 270 }[d] ?? parseFloat(d);
    }
    if (![0, 90, 180, 270].includes(((ang % 360) + 360) % 360)) return null;
    ang = ((ang % 360) + 360) % 360;
    const horiz = ang === 90 || ang === 270;
    const size = horiz ? r.width : r.height;
    let t = horiz ? x - r.left : y - r.top;
    if (ang === 270 || ang === 0) t = size - t;
    const stops = parts.map((s, i) => {
      const toks = splitTop(s, " ");
      const col = toks[0];
      const a = alphaOf(col);
      const av = a.endsWith("%") ? parseFloat(a) / 100 : parseFloat(a);
      const pos = toks[1] !== undefined ? len(toks[1], size) : (i / Math.max(1, parts.length - 1)) * size;
      return { a: av, pos };
    });
    if (stops.some((s) => !Number.isFinite(s.a) || !Number.isFinite(s.pos))) return null;
    if (t <= stops[0].pos) return stops[0].a;
    for (let i = 1; i < stops.length; i++)
      if (t <= stops[i].pos) {
        const k = (t - stops[i - 1].pos) / Math.max(1e-6, stops[i].pos - stops[i - 1].pos);
        return stops[i - 1].a + (stops[i].a - stops[i - 1].a) * k;
      }
    return stops[stops.length - 1].a;
  };
  const clipAnc = (el) => {
    const list = [];
    for (let p = el; p && p !== document.documentElement; p = p.parentElement) {
      const c = getComputedStyle(p);
      if (c.clipPath && c.clipPath !== "none") list.push({ p, clip: c.clipPath });
      const mi = c.maskImage && c.maskImage !== "none" ? c.maskImage : c.webkitMaskImage && c.webkitMaskImage !== "none" ? c.webkitMaskImage : null;
      if (mi) list.push({ p, mask: mi });
    }
    return list;
  };
  const textCut = (el, node, root) => {
    const anc = clipAnc(el);
    if (!anc.length) return;
    // chỉ xét phần chữ còn THẤY sau khi khung cuộn / overflow cắt (chữ cuộn khuất trong dải cuộn không tính là bị góc vát cắt)
    const vr = visRect(el, root);
    if (vr.empty) return;
    const vis = (x, y) => x >= vr.L && x <= vr.R && y >= vr.T && y <= vr.B;
    const rg = document.createRange();
    rg.selectNodeContents(node);
    let cut = 0, mcut = 0, by = null;
    for (const lr of rg.getClientRects()) {
      if (lr.width < 2 || lr.height < 2) continue;
      // hộp dòng gồm cả phần trống trên / dưới chữ → thu 18 % chiều cao, 1 px chiều ngang
      const dy = lr.height * 0.18;
      const pts = [
        [lr.left + 1, lr.top + dy],
        [lr.right - 1, lr.top + dy],
        [lr.right - 1, lr.bottom - dy],
        [lr.left + 1, lr.bottom - dy],
        [lr.left + 1, (lr.top + lr.bottom) / 2],
        [lr.right - 1, (lr.top + lr.bottom) / 2],
      ];
      for (const a of anc) {
        if (a.clip) {
          const poly = clipPoly(a.p, a.clip);
          if (!poly) continue;
          for (const [x, y] of pts)
            if (vis(x, y) && !inPoly(x, y, poly)) {
              const d = polyDist(x, y, poly);
              if (d > cut) {
                cut = d;
                by = a.p;
              }
            }
        } else {
          for (const [x, y] of pts) {
            if (!vis(x, y)) continue;
            const al = maskAlpha(a.p, a.mask, x, y);
            if (al !== null && al < 0.5) mcut = Math.max(mcut, 1 - al);
          }
        }
      }
    }
    if (cut > 1) push(el, "clip-cut", { by: Math.round(cut), at: by ? name(by).slice(0, 40) : "" });
    if (mcut > 0) push(el, "mask-cut", { by: Math.round(mcut * 100) });
  };

  // ── chồng lấn ──
  const widgetOf = (el, root) => {
    for (let p = el; p && p !== root; p = p.parentElement) {
      const pos = getComputedStyle(p).position;
      if (pos === "absolute" || pos === "fixed") return p;
    }
    return root;
  };
  const bgPainted = (cs) => {
    if (cs.backgroundImage && cs.backgroundImage !== "none") return true;
    const a = alphaOf(cs.backgroundColor);
    const av = a.endsWith("%") ? parseFloat(a) / 100 : parseFloat(a);
    return /rgba?\(/.test(cs.backgroundColor) && av > 0.05;
  };
  const painted = [];

  const seen = new Set();
  for (const root of roots) {
    for (const el of [root, ...root.querySelectorAll("*")]) {
      if (seen.has(el)) continue;
      seen.add(el);
      if (el instanceof SVGElement || el.tagName === "CANVAS" || el.closest("[data-audit-skip]")) continue;
      if (!shown(el)) continue;
      const cs = getComputedStyle(el);
      const dw = el.scrollWidth - el.clientWidth;
      const dh = el.scrollHeight - el.clientHeight;
      const hidX = cs.overflowX === "hidden" || cs.overflowX === "clip";
      const hidY = cs.overflowY === "hidden" || cs.overflowY === "clip";
      const scrX = cs.overflowX === "auto" || cs.overflowX === "scroll";
      const scrY = cs.overflowY === "auto" || cs.overflowY === "scroll";
      // ô nhập nhiều dòng tự cuộn là hành vi chuẩn của ô nhập (không phải khung giao diện)
      const ok = el.hasAttribute("data-scroll-ok") || el.matches("textarea, select");
      if (el.clientWidth > 0 && hidX && dw > 1) push(el, cs.textOverflow === "ellipsis" ? "ellipsis" : "clip-x", { by: dw });
      if (el.clientHeight > 0 && hidY && dh > 1) push(el, cs.webkitLineClamp && cs.webkitLineClamp !== "none" ? "clamp" : "clip-y", { by: dh });
      if (el.clientWidth > 0 && scrX && dw > 1) push(el, ok ? "scroll-ok" : "scroll-x", { by: dw });
      if (el.clientHeight > 0 && scrY && dh > 1) push(el, ok ? "scroll-ok" : "scroll-y", { by: dh });
      // chữ tràn ra ngoài hộp (overflow visible) + chữ bị clip-path / mask cắt
      let txt = false;
      for (const n of el.childNodes) {
        if (n.nodeType !== 3 || !n.textContent.trim()) continue;
        if (!txt) {
          const rg = document.createRange();
          rg.selectNodeContents(n);
          const tr = rg.getBoundingClientRect();
          const box = blockOf(el);
          const br = box.getBoundingClientRect();
          const over = Math.max(br.left - tr.left, tr.right - br.right, br.top - tr.top - 1, tr.bottom - br.bottom - 1);
          if (over > 2 && !clipping(getComputedStyle(box))) push(box, "spill", { by: Math.round(over) });
        }
        txt = true;
        textCut(el, n, root);
      }
      // ra ngoài viewport (chỉ phần còn nhìn thấy sau khi tổ tiên cắt) + lấn vùng an toàn
      const ctl = el.matches("button, input, img, [role=button], [role=tab]");
      if (txt || ctl) {
        const v = visRect(el, root);
        if (!v.empty) {
          const o = Math.max(-v.L, -v.T, v.R - W, v.B - H);
          if (o > 1) push(el, "offscreen", { by: Math.round(o) });
          else if (ins.l + ins.t + ins.r + ins.b > 0) {
            const n = Math.max(ins.l - v.L, ins.t - v.T, v.R - (W - ins.r), v.B - (H - ins.b));
            if (n > 1) push(el, "notch", { by: Math.round(n) });
          }
        }
      }
      if (txt || ctl || bgPainted(cs)) {
        const v = visRect(el, root);
        // khung nền phủ gần hết màn (tấm phủ / lớp gốc) không phải "thẻ HUD"
        if (!v.empty && !((v.R - v.L) * (v.B - v.T) > W * H * 0.85 && !txt && !ctl)) painted.push({ el, w: widgetOf(el, root), v, scene: !!el.closest(".w-labels"), ok: !!el.closest("[data-overlay-ok]") });
      }
    }
  }
  // chồng lấn giữa các lớp (gộp theo cặp lớp)
  const pairs = new Map();
  // tấm phủ [data-overlay-ok] che HUD phía sau là cố ý — nhưng phần tử HUD nằm TRÊN tấm phủ (nút thế giới đè nút đóng của tấm)
  // vẫn là lỗi: xét điểm giữa vùng chồng, phần tử trên cùng thuộc tấm phủ → ổn. Toast (lớp thông báo) được phép nổi trên tấm phủ.
  const overlayCovers = (ov, other, cx, cy) => {
    if (other.el.closest(".w-qtoasts")) return true;
    const top = document.elementFromPoint(cx, cy);
    return !top || !!top.closest("[data-overlay-ok]") || !other.el.contains(top);
  };
  for (let i = 0; i < painted.length; i++) {
    const a = painted[i];
    for (let j = i + 1; j < painted.length; j++) {
      const b = painted[j];
      if ((a.ok && b.ok) || a.w === b.w || a.scene !== b.scene) continue;
      if (a.w.contains(b.w) || b.w.contains(a.w)) continue;
      const iw = Math.min(a.v.R, b.v.R) - Math.max(a.v.L, b.v.L);
      const ih = Math.min(a.v.B, b.v.B) - Math.max(a.v.T, b.v.T);
      if (iw < 4 || ih < 4) continue;
      if (a.ok || b.ok) {
        const cx = (Math.max(a.v.L, b.v.L) + Math.min(a.v.R, b.v.R)) / 2;
        const cy = (Math.max(a.v.T, b.v.T) + Math.min(a.v.B, b.v.B)) / 2;
        if (overlayCovers(a.ok ? a : b, a.ok ? b : a, cx, cy)) continue;
      }
      const k = a.w.compareDocumentPosition(b.w) & 4 ? [a.w, b.w] : [b.w, a.w];
      const key = k;
      let rec = null;
      for (const [kk, vv] of pairs) if (kk[0] === key[0] && kk[1] === key[1]) rec = vv;
      const by = Math.round(Math.min(iw, ih));
      if (!rec) pairs.set(key, { by, a: a.el, b: b.el });
      else if (by > rec.by) Object.assign(rec, { by, a: a.el, b: b.el });
    }
  }
  for (const [, r] of pairs) push(`${name(r.a).slice(0, 48)}  ⟂  ${name(r.b).slice(0, 48)}`, "overlap", { by: r.by });
  // (chơi thử mù đợt 3) hai NÚT trong CÙNG một lớp đè nhau — vd. ✕ của thẻ kết quả nằm trên tab "Tiếp" khi hàng tab tràn sang phải.
  // Phép so lớp-với-lớp ở trên bỏ qua trường hợp này (cùng lớp).
  const ctls = painted.filter((p) => !p.scene && p.el.matches("button, [role=button], [role=tab], a[href]"));
  for (let i = 0; i < ctls.length; i++)
    for (let j = i + 1; j < ctls.length; j++) {
      const a = ctls[i];
      const b = ctls[j];
      if (a.w !== b.w || a.el.contains(b.el) || b.el.contains(a.el)) continue;
      const iw = Math.min(a.v.R, b.v.R) - Math.max(a.v.L, b.v.L);
      const ih = Math.min(a.v.B, b.v.B) - Math.max(a.v.T, b.v.T);
      if (iw >= 4 && ih >= 4) push(`${name(a.el).slice(0, 48)}  ⟂  ${name(b.el).slice(0, 48)}`, "overlap", { by: Math.round(Math.min(iw, ih)) });
    }
  // gộp trùng (spill có thể báo nhiều lần cho cùng hộp)
  const key = (x) => x.kind + "|" + x.el;
  const m = new Map();
  for (const x of out) if (!m.has(key(x)) || m.get(key(x)).by < x.by) m.set(key(x), x);
  return [...m.values()];
}
/* eslint-enable no-undef */

const SOFT = new Set(["ellipsis", "clamp", "scroll-ok"]);

// ───────────── trạng thái theo map ─────────────
// mỗi trạng thái: thân hàm async chạy trong trang (trả chuỗi lỗi nếu không vào được); "reset" chạy trước mỗi trạng thái
const wait = (ms) => `await new Promise(r => setTimeout(r, ${ms}));`;
// tay cầm giả qua navigator.getGamepads (bố cục standard) — `pad(i)` bấm + nhả nút i, mỗi nhịp ≥ 2 khung
const PAD = `const pad = window.__fakePad ??= { id: 'Fake Pad (STANDARD GAMEPAD)', index: 0, connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })), vibrationActuator: null };
  if (!window.__origPads) { window.__origPads = navigator.getGamepads.bind(navigator); navigator.getGamepads = () => [window.__fakePad, null, null, null]; window.dispatchEvent(new Event('gamepadconnected')); ${wait(120)} }
  const tap = async (i) => { pad.buttons[i].pressed = true; pad.buttons[i].value = 1; pad.timestamp++; ${wait(90)} pad.buttons[i].pressed = false; pad.buttons[i].value = 0; pad.timestamp++; ${wait(110)} };
  const B = { A: 0, B: 1, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
  const act = () => document.activeElement;
  const dbg = () => ' [in=' + document.documentElement.dataset.input + ' fv=' + !!act()?.matches?.(':focus-visible') + ' ol=' + (act() && act() !== document.body ? getComputedStyle(act()).outlineStyle : '-') + ']';
  const desc = (e) => e && e !== document.body ? (e.className?.toString().split(' ')[0] ?? e.tagName) + (e.textContent ? ':' + e.textContent.trim().slice(0, 14) : '') : 'body';
  const ring = (e) => { if (!e || e === document.body) return false; if (!e.matches(':focus-visible') && !(document.documentElement.dataset.input === 'pad' && e.matches(':focus'))) return false; const s = getComputedStyle(e), a = getComputedStyle(e, '::after'); return (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2) || a.content !== 'none' || /inset/.test(s.boxShadow) || e.closest('.has-pad, li')?.matches(':has(:focus-visible)'); };`;
const PRESETS = {
  none: { url: "/", root: "body", prep: "", enter: "return true", ready: "return true", reset: "", states: { base: "" } },
  factory: {
    url: "/world/preview",
    root: ".w-fc, .w-qtoasts, .w-labels, .w-hud",
    // trước khi trang chạy: cảnh cuối = nhà máy, bỏ hướng dẫn chung của thế giới
    prep: `const k = 'world.prefs'; const v = JSON.parse(localStorage.getItem(k) || '{}'); v.lastScene = 'factory'; v.tutDone = true; v.guide = false; localStorage.setItem(k, JSON.stringify(v)); if (!localStorage.getItem('world.name')) localStorage.setItem('world.name', 'Thu'); document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = 'nextjs-portal{display:none!important}'; document.head.appendChild(st); });`,
    // màn mở đầu: bấm "Tiếp tục ở Bến B…" (true khi đã bấm)
    enter: `const b = [...document.querySelectorAll('button')].find((b) => /Bến B|Continue in|Tiếp tục/.test(b.textContent)); if (!b) return false; b.click(); return true;`,
    ready: "return !!window.__factory && !!window.__factory.live.layout && !!document.querySelector('.w-fc__acts')",
    order: ["l1", "picker", "pad-picker", "pad-picker-b", "glass", "res1", "res3-quiz", "coach", "coach-chip", "drag", "l8", "info", "build", "unlock", "milestone", "cine", "coop", "toasts", "lane-toast", "pad-quest", "pad-quest-a",
      "l22", "dock", "water", "barge-hint", "l23", "hint-short", "signal", "unlock4", "l24", "barge", "l25", "launch", "catch", "orbit", "l26", "unlock5", "l27", "storm", "term-sci", "term-coop", "term-bp", "term-keys", "term-tut", "term-class", "teach-class", "teach-plan", "res8", "l13", "l19", "deep-quiz", "pad-deep", "deep-bests",
      "world", "wheel", "b1", "b1-mkt", "world-long", "world-board", "lane-q", "lane-pin", "term-map", "term-board", "term-b1"],
    reset: `const F = window.__factory; F.closeTerm(); F.sci.setState({ glass: null, hub: null });
      if (window.__origPads) { navigator.getGamepads = window.__origPads; window.__origPads = null; window.__fakePad = null; window.dispatchEvent(new Event('gamepaddisconnected')); }
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
      if (window.__dragId) { const cv = document.querySelector('canvas'); const o = { bubbles: true, clientX: 5, clientY: 5, pointerType: 'mouse' }; cv?.dispatchEvent(new PointerEvent('pointerdown', { ...o, pointerId: 77, isPrimary: false })); window.dispatchEvent(new PointerEvent('pointerup', { ...o, pointerId: 77 })); window.dispatchEvent(new PointerEvent('pointerup', { ...o, pointerId: window.__dragId })); window.__dragId = 0; }
      window.__sbInj?.(); window.__sbInj = null;
      if (F.useCoop.getState().status !== 'off') { F.useCoop.setState({ status: 'off', code: '', slot: -1, members: [] }); F.coopLive.cursors?.clear?.(); }
      F.notes?.setState({ shown: [], queue: [], seq: 0 });
      document.querySelector('.w-fc__unlx')?.click();
      if (document.querySelector('.w-hb__wheel')) { document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 5 })); ${wait(100)} }
      for (let i = 0; i < 50 && document.querySelector('.w-fc__ms'); i++) ${wait(100)}
      if (F.useFactory.getState().mode !== 'main') F.setMode('main');
      if (document.querySelector('.w-fc__pick, .w-lm')) document.querySelector('.w-fc__lvl')?.click(); F.useSandbox?.setState({ panel: null });
      F.useFactory.setState({ selected: null, phase: 'build', result: null, res2: null, tool: 'view', hint: false, hintText: null });
      for (let i = 0; i < 20 && document.querySelector('.w-lm, .w-term.is-out'); i++) ${wait(50)}`,
    states: (() => {
      // băng rôn chương của thế giới (.w-chap) hiện khi sang đảo mới — đợi tắt (UI lượt 4: thẻ dự đoán đợi băng rôn tắt mới vào)
      const chap = `for (let i = 0; i < 40 && document.querySelector('.w-chap'); i++) ${wait(200)}`;
      const lvl = (n) => `const F = window.__factory; if (F.useFactory.getState().level !== F.ORDER[${n - 1}]) { F.loadLevel(F.ORDER[${n - 1}]); ${wait(2500)} }
        ${chap} F.useFactory.setState({ predictOpen: true }); ${wait(150)}`;
      const world = `const F = window.__factory; if (F.useFactory.getState().level !== F.WORLD_ID) { F.loadLevel(F.WORLD_ID); ${wait(4000)} } ${chap}`;
      // giữ số liệu thế giới mở đã tiêm (Worker ghi đè mỗi lần gửi số liệu) — reset gỡ
      const inject = (fn) => `const S = F.useSandbox; const inj = () => { const st = S.getState().stats; if (!st || st.__inj) return; S.setState({ stats: Object.assign((${fn})(st), { __inj: 1 }) }); };
        window.__sbInj?.(); window.__sbInj = S.subscribe(inj); inj(); ${wait(300)} if (!S.getState().stats?.__inj) return 'no world stats';`;
      const st = {
        l1: lvl(1),
        l8: lvl(8),
        l13: lvl(13),
        l19: lvl(19),
        picker: lvl(1) + ` F.useFactory.setState({ predictOpen: false }); document.querySelector('.w-fc__lvl')?.click();`,
        // thẻ công trình nổi: chọn máy (không khoá) đầu tiên
        info: lvl(8) + ` F.useFactory.setState({ predictOpen: false }); const e = [...F.live.byId.values()].find(e => e.kind === 4) ?? [...F.live.byId.values()][0]; if (!e) return 'no ent'; F.useFactory.setState({ selected: e.id });`,
        // hộp kính: thử lần lượt công trình tới khi thẻ có nút mở hộp kính
        glass: lvl(1) + ` F.useFactory.setState({ predictOpen: false }); let b = null; for (const e of F.live.byId.values()) { F.useFactory.setState({ selected: e.id }); ${wait(150)} b = document.querySelector('.w-sci__open button'); if (b) break; } if (!b) return 'no glass btn'; b.click();`,
        res1: lvl(1) + ` F.useFactory.setState({ phase: 'result', predict: '12', result: { v: { pass: true, star3: false, lines: [{ vi: 'Bến nhận 12 kiện/phút — đúng nhịp nguồn', en: 'The dock got 12 crates/min — matching the source' }, { vi: 'Băng thông suốt, không ô nào tắc', en: 'The belt flows, no jammed tiles' }] }, m: {}, stars: 2, predictedRight: true } });`,
        res8: lvl(8) + ` const s = F.specOf(F.ORDER[7]); F.useFactory.setState({ predictOpen: false, predict: s.predict.answer }); F.issue(s.refs[0].layout, { atomic: true }); ${wait(800)} F.startMeasure();
          for (let i = 0; i < 120 && F.useFactory.getState().phase !== 'result'; i++) ${wait(250)}
          if (F.useFactory.getState().phase !== 'result') return 'no result';
          for (let i = 0; i < 40 && F.out.getState().cine; i++) ${wait(200)}`,
        // trong lúc cinematic hoàn thành màn: dải ĐẠT + sao
        cine: lvl(8) + ` F.useFactory.setState({ predictOpen: false }); F.out.setState({ cine: true }); F.emit({ k: 'cine-start', stars: 3, dur: 2.8, level: F.ORDER[7] }); F.emit({ k: 'cine-star', i: 0, of: 3 }); F.emit({ k: 'cine-star', i: 1, of: 3 }); F.useFactory.setState({ phase: 'result' });`,
        // đang cầm công cụ: chip hướng + dải cấu hình bộ chia
        build: lvl(8) + ` F.useFactory.setState({ predictOpen: false, tool: 'split' });`,
        world,
      };
      // móc Lượt Vui: công cụ mới, danh hiệu xưởng (+ bộ đếm), dải cinematic
      st.unlock = lvl(8) + ` F.useFactory.setState({ predictOpen: false }); F.emit({ k: 'unlock', tools: ['tunnel', 'bridge'], level: F.ORDER[7] });`;
      st.milestone = lvl(8) + ` F.useFactory.setState({ predictOpen: false }); F.out.setState({ total: 1000 }); F.emit({ k: 'milestone', m: { at: 1000, vi: 'Nghìn kiện xuôi dòng', en: 'A thousand, smooth', tier: 2 }, total: 1000 }); ${wait(600)}`;
      // bánh xe chọn loại: giữ ô nhóm nhiều loại ở thế giới mở
      st.wheel = world + ` const b = [...document.querySelectorAll('.w-hb__slot.has-sub')].pop(); if (!b) return 'no multi slot'; b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 1 })); ${wait(500)}`;
      // B4 · đường thuỷ: màn 22–24 (thẻ dự đoán), thẻ bến / đèn / sà lan, cầm công cụ bến, công cụ mới
      st.l22 = lvl(22);
      st.l23 = lvl(23);
      st.l24 = lvl(24);
      const pick4 = (n, ref, kind) =>
        lvl(n) +
        ` F.useFactory.setState({ predictOpen: false }); const s = F.specOf(F.ORDER[${n - 1}]); const rm = [...F.live.byId.values()].filter((e) => !e.locked).map((e) => ({ k: 'remove', x: e.x, y: e.y })); if (rm.length) F.issue(rm); await new Promise(r => setTimeout(r, 400));
          F.issue(s.refs.find((r) => r.id === '${ref}').layout); await new Promise(r => setTimeout(r, 1500)); const e = [...F.live.byId.values()].find((e) => e.kind === ${kind}); if (!e) return 'no ent'; F.useFactory.setState({ selected: e.id }); await new Promise(r => setTimeout(r, 400));`;
      st.dock = pick4(22, "straight", 19);
      st.signal = pick4(23, "signals", 20);
      st.barge = pick4(24, "loop2", 21);
      st.water = lvl(22) + ` F.useFactory.setState({ predictOpen: false, tool: 'dockLoad' });`;
      st.unlock4 = lvl(23) + ` F.useFactory.setState({ predictOpen: false }); F.emit({ k: 'unlock', tools: ['lane', 'oneway', 'dockLoad', 'dockUnload', 'signal', 'chain', 'barge'], level: F.ORDER[22] });`;
      // B5 · Trạm Kinh Tuyến: màn 25–27 (thẻ dự đoán), thẻ cửa phóng / bệ đón (+ lúc bão), cầm công cụ cửa phóng, công cụ mới
      st.l25 = lvl(25);
      st.l26 = lvl(26);
      st.l27 = lvl(27);
      st.launch = pick4(26, "odd", 22);
      st.catch = pick4(26, "odd", 23);
      st.storm = pick4(27, "twobig", 22);
      st.orbit = lvl(25) + ` F.useFactory.setState({ predictOpen: false, tool: 'launchBig' });`;
      st.unlock5 = lvl(26) + ` F.useFactory.setState({ predictOpen: false }); F.emit({ k: 'unlock', tools: ['launch', 'launchBig', 'catch'], level: F.ORDER[25] });`;
      for (const t of ["sci", "coop", "bp", "keys", "tut", "class"]) st[`term-${t}`] = lvl(8) + ` F.useFactory.setState({ predictOpen: false }); F.openTerm('${t}');`;
      for (const t of ["map", "board", "b1"]) st[`term-${t}`] = world + ` F.openTerm('${t}');`;

      // ── UI lượt 3: trạng thái mới ──
      // đang kéo băng: nhấn trên canvas ở tâm một ô trống rồi kéo 4 ô (không thả — reset huỷ bằng cú chạm 2 ngón)
      st.drag =
        lvl(1) +
        ` F.useFactory.setState({ predictOpen: false, tool: 'belt' }); ${wait(200)} const cv = document.querySelector('canvas'); let a = null, b = null;
        for (let y = 1; y < F.live.H - 1 && !b; y++) for (let x = 1; x < F.live.W - 5 && !b; x++) {
          let free = true; for (let k = 0; k <= 4; k++) if (F.live.grid.get(y * F.live.W + x + k) || !F.live.land[y * F.live.W + x + k]) free = false;
          if (!free) continue; const p = F.tileCenter(x, y), q = F.tileCenter(x + 4, y);
          if (p?.vis && q?.vis && document.elementFromPoint(p.x, p.y) === cv && document.elementFromPoint(q.x, q.y) === cv) { a = p; b = q; } }
        if (!a) return 'no free run';
        window.__dragId = 31; const o = { bubbles: true, pointerId: 31, isPrimary: true, button: 0, buttons: 1, pointerType: 'mouse' };
        cv.dispatchEvent(new PointerEvent('pointerdown', { ...o, clientX: a.x, clientY: a.y }));
        for (let k = 1; k <= 8; k++) { window.dispatchEvent(new PointerEvent('pointermove', { ...o, clientX: a.x + (b.x - a.x) * k / 8, clientY: a.y + (b.y - a.y) * k / 8 })); ${wait(30)} }`;
      // co-op: 3 bạn, con trỏ trên bản đồ (nhãn tên dài), chấm "đang nối"
      st.coop =
        lvl(8) +
        ` F.useFactory.setState({ predictOpen: false }); F.useCoop.setState({ status: 'on', code: 'K7Q2', slot: 0, members: [{ slot: 0, name: 'Thu' }, { slot: 1, name: 'Nguyễn Hoàng Bảo Ngọc' }, { slot: 2, name: 'Trần Minh Khang' }] });
        F.coopLive.cursors?.set?.(1, { x: F.live.W - 1, y: 2 }); F.coopLive.cursors?.set?.(2, { x: 3, y: Math.max(0, F.live.H - 2) }); ${wait(600)}`;
      // bảng giáo viên: tab Lớp có 3 mã học sinh (bảng theo màn) / tab Giao màn
      st["teach-class"] =
        lvl(8) +
        ` F.useFactory.setState({ predictOpen: false }); F.openTerm('class'); ${wait(200)}
        const tabs = [...document.querySelectorAll('.w-fc__teacher [role=tab]')]; if (tabs.length < 3) return 'no teacher tabs'; tabs[1].click(); ${wait(150)}
        const codes = ['Nguyễn Hoàng Bảo Ngọc', 'Lê Văn Tám', 'Phạm Thị Thanh Hương'].map((n, i) => F.teacher.encodeReport(F.teacher.makeReport(n, Object.fromEntries(F.ORDER.slice(0, 6 + i * 3).map((id, j) => [id, (j + i) % 4])), Object.fromEntries(F.ORDER.slice(0, 5).map(id => [id, { pass: true, opt: i > 0, insight: i > 1, deep: false, runs: 3 + i, best: { rate: 12.5 + i } }])))));
        const ta = document.querySelector('.w-fc__teacher textarea'); if (!ta) return 'no textarea'; Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(ta, codes.join('\\n')); ta.dispatchEvent(new Event('input', { bubbles: true })); ${wait(300)}`;
      st["teach-plan"] = lvl(8) + ` F.useFactory.setState({ predictOpen: false }); F.openTerm('class'); ${wait(200)} const tabs = [...document.querySelectorAll('.w-fc__teacher [role=tab]')]; if (tabs.length < 3) return 'no teacher tabs'; tabs[2].click();`;
      // sandbox B1: thời tiết bão + bầy + lũ (cảnh báo trên HUD) / bảng Tình hình tab Thị trường
      const b1 = inject(`(st) => ({ ...st, b1: { ...st.b1, swarmOn: true, wx: { ...st.b1.wx, state: 2, wl: 7 }, alerts: [...st.b1.alerts,
          { id: 9001, kind: 'wave', at: st.b1.t, eta: st.b1.t + 1800, x: 0, y: 0, r: 0, dock: 0, seat: 1, obs: false, msg: { vi: 'Bầy Vân Rỗng đang kéo về Bến A từ phía đông — dựng tường chắn và tháp phun sương', en: 'A Hollow Cloud swarm is heading for Dock A from the east — raise walls and mist towers' } },
          { id: 9002, kind: 'flood', at: st.b1.t, eta: st.b1.t + 2400, x: 0, y: 0, r: 0, dock: 1, seat: 1, obs: false, msg: { vi: 'Triều cường dâng — ô thấp ven bờ sẽ ngập, băng chuyền ở đó ngừng chạy', en: 'Spring tide rising — low shore tiles will flood and stop their belts' } },
          { id: 9003, kind: 'storm', at: st.b1.t, eta: st.b1.t + 600, x: 0, y: 0, r: 0, dock: -1, seat: 1, obs: false, msg: { vi: 'Bão giật cấp 8 — tua-bin gió tự khoá, điện toàn căn cứ giảm', en: 'Gale force 8 — wind turbines lock, base power drops' } }] } })`);
      st.b1 = world + b1;
      st["b1-mkt"] = world + b1 + ` F.openTerm('b1'); ${wait(200)} const t = [...document.querySelectorAll('.w-b1__tabs button, .w-b1__tab')].find(b => /Thị trường|Market/.test(b.textContent)); t?.click();`;
      // thế giới mở có 3 hợp đồng đang chạy (tên dài) — HUD + bảng Hợp đồng
      const longC = inject(`(st) => { const src = st.offers.length ? st.offers : st.active; if (!src.length) return st; const t = st.tick;
          const act = src.slice(0, 3).map((o, i) => ({ ...o, id: 8800 + i, at: t, due: t + 20 * 60 * 60 * (i + 1), base: 0, winAt: t, wins: [], got: 7 + i * 5, state: 'open' })); return { ...st, active: [...act, ...st.active] }; }`);
      st["world-long"] = world + longC;
      st["world-board"] = world + longC + ` F.openTerm('board');`;
      // UI lượt 4 — khe thông tin (điện thoại ngang): cảnh báo B1 + thẻ hướng dẫn + thẻ công trình cùng lúc → chỉ thẻ công trình hiện,
      // hai lớp kia thành tab chờ; "lane-pin": bấm tab Cảnh báo → cảnh báo lên khe, thẻ công trình thành tab
      const laneQ = world + b1 + ` const e = [...F.live.byId.values()].find((e) => !e.locked) ?? [...F.live.byId.values()][0]; if (!e) return 'no ent'; F.useFactory.setState({ selected: e.id }); ${wait(400)}`;
      st["lane-q"] = laneQ;
      st["lane-pin"] = laneQ + ` const t = document.querySelector('.w-lane__tab.k-alert'); if (!t) return { note: 'khe tắt (không phải điện thoại ngang)' }; t.click(); ${wait(400)}
        if (!document.querySelector('.w-b1__alerts.is-lane[data-lane="on"]')) return { err: 'bấm tab Cảnh báo: cảnh báo không lên khe', note: 'lane' }; return { note: 'khe: tab Cảnh báo → cảnh báo lên khe' };`;
      // UI lượt 5 — khe có thẻ (công cụ mới) + 2 toast dài cùng lúc: toast ở cột giữa phải đọc được (trước: ~170 px, 3 dòng ở 667)
      st["lane-toast"] =
        lvl(8) +
        ` F.useFactory.setState({ predictOpen: false }); F.emit({ k: 'unlock', tools: ['tunnel', 'bridge'], level: F.ORDER[7] }); ${wait(300)}
        for (const [i, t] of ['Đã cất công cụ — kéo để di chuyển bản đồ', 'Đang chấm — bố cục đang khoá. Đợi kết quả (vài giây) rồi sửa.'].entries()) F.toast(t, { key: 'lt-' + i, ms: 9000, kind: i ? 'warn' : undefined });
        ${wait(400)}`;
      // nhiều toast chồng nhau (5 cái, có cái dài) trên màn có thẻ dự đoán
      st.toasts =
        lvl(8) +
        ` F.useFactory.setState({ predictOpen: false }); const L = F.useWorld?.getState?.().lang ?? 'vi';
        for (const [i, t] of ['Đã cất công cụ — kéo để di chuyển bản đồ', 'Màn khoá: 9. Lò nung đôi — Qua màn 8 · Ba nhánh một băng để mở', 'Đang chấm — bố cục đang khoá. Đợi kết quả (vài giây) rồi sửa.', 'Đã lưu bản thiết kế "Nhánh chia ba có hầm vượt"', 'Bến A nhận kiện đầu tiên!'].entries()) F.toast(t, { key: 'audit-' + i, ms: 9000, kind: i === 2 ? 'warn' : undefined });
        ${wait(400)}`;
      // thẻ "Sâu" (câu hỏi / kỷ lục): màn đầu tiên có bài Sâu dạng quiz, dạng bests
      const deep = (kind) => `const F = window.__factory; const id = F.ORDER.find(id => F.specOf(id)?.deep?.kind === '${kind}'); if (!id) return 'no ${kind} deep';
        if (F.useFactory.getState().level !== id) { F.loadLevel(id); ${wait(2500)} } F.useFactory.setState({ predictOpen: false }); F.setMode('deep'); ${wait(500)}
        if (!document.querySelector('.w-dq, .w-fc__card--q')) return 'no deep card';`;
      st["deep-quiz"] = deep("quiz");
      st["deep-bests"] = deep("bests");
      // tay cầm: bản đồ chọn màn — D→ ×3 đổi chặng (vòng sáng thấy được), D↓ tới nút VÀO, Ⓑ đóng
      st["pad-picker"] =
        lvl(1) +
        ` F.useFactory.setState({ predictOpen: false }); ${PAD} document.querySelector('.w-fc__lvl')?.click(); ${wait(400)}
        if (!document.querySelector('.w-lm')) return 'no picker'; const log = [];
        await tap(B.RIGHT); log.push(desc(act())); const f0 = act(); await tap(B.RIGHT); await tap(B.RIGHT); log.push(desc(act()));
        if (act() === f0 || !act()?.closest('.w-lm')) return { err: 'D→ không đổi tiêu điểm: ' + log.join(' > ') };
        const ringOk = ring(act()); /* chặng khoá → nút VÀO tắt (đúng luật) → quay về chặng đang chơi rồi mới xuống */ await tap(B.LEFT); await tap(B.LEFT); await tap(B.LEFT); for (let k = 0; k < 6 && !act()?.classList.contains('w-lm__go'); k++) await tap(B.DOWN); log.push(desc(act())); const go = act()?.classList.contains('w-lm__go');
        await tap(B.UP); log.push(desc(act()));
        ${wait(300)}
        return { note: 'pad: ' + log.join(' > ') + ' · vòng=' + ringOk + ' · tới VÀO=' + go + dbg(), err: ringOk && go ? null : 'tay cầm: vòng=' + ringOk + ' VÀO=' + go };`;
      // Ⓑ đóng bản đồ
      st["pad-picker-b"] = lvl(1) + ` F.useFactory.setState({ predictOpen: false }); ${PAD} document.querySelector('.w-fc__lvl')?.click(); ${wait(400)} await tap(B.RIGHT); await tap(B.B); ${wait(300)} if (document.querySelector('.w-lm')) return { err: 'Ⓑ không đóng bản đồ' }; return { note: 'pad: Ⓑ đóng bản đồ' };`;
      // tay cầm: thẻ dự đoán — D↓ vào thẻ, D→ đổi đáp án, Ⓐ chốt
      st["pad-quest"] =
        lvl(8) +
        ` ${PAD} ${wait(500)} if (!document.querySelector('.w-qc')) return 'no quest card'; const log = [];
        await tap(B.DOWN); log.push(desc(act())); if (!act()?.closest('.w-qc')) return { err: 'D↓ không vào thẻ: ' + desc(act()) };
        const f0 = act(); await tap(B.RIGHT); log.push(desc(act())); const moved = act() !== f0 && act()?.classList.contains('w-qc__opt');
        const ringOk = ring(act()); await tap(B.DOWN); log.push(desc(act()));
        return { note: 'pad: ' + log.join(' > ') + ' · vòng=' + ringOk + dbg(), err: moved && ringOk ? null : 'tay cầm: đổi=' + moved + ' vòng=' + ringOk };`;
      st["pad-quest-a"] =
        lvl(8) +
        ` ${PAD} ${wait(500)} const before = F.useFactory.getState().predict; await tap(B.DOWN); await tap(B.RIGHT); const want = act()?.textContent; await tap(B.A); ${wait(900)}
        const p = F.useFactory.getState().predict; if (document.querySelector('.w-qc') || !p || p === before && !want?.includes(p)) return { err: 'Ⓐ không chốt: ' + p };
        return { note: 'pad: Ⓐ chốt ' + p };`;
      // tay cầm: thẻ Sâu — D↓ vào, D-pad qua đáp án / câu, Ⓐ chọn
      st["pad-deep"] =
        deep("quiz") +
        ` ${PAD} const log = []; await tap(B.DOWN); log.push(desc(act())); if (!act()?.closest('.w-dq')) return { err: 'D↓ không vào thẻ Sâu: ' + desc(act()) };
        await tap(B.RIGHT); log.push(desc(act())); const ringOk = ring(act()); await tap(B.A); ${wait(500)} log.push(desc(act()));
        return { note: 'pad: ' + log.join(' > ') + ' · vòng=' + ringOk, err: ringOk && act()?.closest('.w-dq') ? null : 'tay cầm Sâu: vòng=' + ringOk + ' tiêu điểm=' + desc(act()) };`;
      // chơi thử mù 1/12 (F7 / F8 / F11): thẻ hướng dẫn mở / thu thành chip (màn 2 — bài Bộ chia), cầm Sà lan (gợi ý chỗ đặt + nhắc kéo
      // luồng), thẻ kết quả màn 3 có bài áp dụng đã trả lời (lời giải + "Màn tiếp" phải thấy mà không cuộn)
      const coach = lvl(2) + ` F.useFactory.setState({ predictOpen: false }); document.querySelector('.w-fc__unlx')?.click();
        const cs = F.coach.getState(); F.coach.setState({ save: { ...cs.save, seen: cs.save.seen.filter((x) => x !== 't-split'), off: false }, force: 't-split', pace: { until: 0, calm: null } });
        for (let i = 0; i < 20 && !document.querySelector('.w-coach'); i++) ${wait(150)} ${wait(500)} if (!document.querySelector('.w-coach')) return 'no coach';`;
      st.coach = coach;
      st["coach-chip"] = coach + ` const m = document.querySelector('.w-coach__min'); if (!m) return { note: 'không có nút thu (khe tắt)' }; m.click(); ${wait(400)}
        if (!document.querySelector('.w-coach.is-chip')) return { err: 'bấm thu: thẻ hướng dẫn không thành chip' }; return { note: 'chip' };`;
      st["res3-quiz"] =
        lvl(3) +
        ` F.useFactory.setState({ predictOpen: false }); const s = F.specOf(F.ORDER[2]); if (!s.quiz) return 'no quiz';
        F.useFactory.setState({ phase: 'result', predict: s.predict?.answer ?? null, quiz: s.quiz.answer, result: { v: { pass: true, star3: true, lines: [{ vi: 'Bến nhận 30 bộ lọc/phút (cần 30)', en: 'The dock got 30 filters/min (needs 30)' }, { vi: 'Lõi: lò ép làm 30/phút · máy lắp dùng 30/phút', en: 'Cores: presses make 30/min · assemblers use 30/min' }, { vi: '3 máy lắp · độ bận thấp nhất 100%', en: '3 assemblers · lowest utilisation 100%' }] }, m: {}, stars: 3, predictedRight: true } });
        for (let i = 0; i < 40 && !document.querySelector('.w-fc__card--res'); i++) ${wait(200)} ${wait(500)}
        const c = document.querySelector('.w-fc__card--res'); const go = [...document.querySelectorAll('.w-fc__card--res .w-fc__btn--go')].pop(); if (!c || !go) return 'no result';
        const cr = c.getBoundingClientRect(); const g = go.getBoundingClientRect(); const seen = g.bottom <= cr.bottom + 1 && g.top >= cr.top;
        return { note: 'Màn tiếp ' + (seen ? 'thấy' : 'KHUẤT') + ' · cuộn ' + (c.scrollHeight > c.clientHeight + 2 ? 'có' : 'không'), err: seen || document.querySelector('.w-fc__more.is-on') ? null : '"Màn tiếp" khuất mà không có dấu còn nữa' };`;
      st["barge-hint"] = lvl(22) + ` F.useFactory.setState({ predictOpen: false, tool: 'barge' }); ${wait(600)}`;
      // chơi thử mù đợt 5: lời chẩn đoán đường thuỷ dài ở dòng mục tiêu THU một hàng (đang cầm công cụ) → phải hiện câu NGẮN, đọc hết
      // được không cắt "…" ở điện thoại ngang (trước: "Sà lan A không có đường tới bến bốc: luồng một chiều CỤT …" — ảnh f4-m-40)
      st["hint-short"] =
        lvl(23) +
        ` F.useFactory.setState({ predictOpen: false, tool: 'lane', phase: 'build', hint: true, hintText: { vi: 'Sà lan A không có đường tới bến bốc: luồng một chiều CỤT ở ô vòng vàng (mũi tên chỉ ra chỗ không có luồng đi tiếp, hoặc đâm vào luồng ngược chiều), đi tới đó là hết đường. Nối tiếp luồng ở đó hoặc xoay ô đó cho vòng khép kín về bến bốc.', en: 'Barge A has no route to the loading dock: a one-way lane DEAD-ENDS at the amber ring (its arrow points where no lane continues, or into an opposing lane). Extend the lane there, or rotate that tile so the loop closes back to the loading dock.', short: { vi: 'Luồng một chiều CỤT ở vòng vàng: nối tiếp hoặc xoay ô.', en: 'One-way lane dead-ends at the ring: extend or rotate it.' } } }); ${wait(700)}
        const g = document.querySelector('.w-fc__goal'); const t = g?.querySelector('.w-fc__goaltxt'); if (!g || !t) return 'no goal';
        const min = g.classList.contains('is-min'); const cut = t.scrollWidth - t.clientWidth; const land = innerHeight <= 500;
        const shown = (t.textContent || '').includes('CỤT ở vòng') || (t.textContent || '').includes('dead-ends at the ring') ? 'ngắn' : 'đầy đủ';
        return { note: 'dòng mục tiêu ' + (min ? 'thu' : 'mở') + ' · câu ' + shown + (cut > 1 ? ' · cắt ' + cut + 'px' : ' · vừa'), err: min && land && (shown !== 'ngắn' || cut > 1) ? 'dòng thu một hàng không hiện trọn câu ngắn' : null };`;
      return st;
    })(),
  },
  // Làng Bến Mây (chơi thử mù · đợt sửa 2): HUD farm + HUD chung + các bảng farm
  farm: {
    url: "/world/preview",
    root: ".fm-root, .w-hud",
    prep: `const k = 'world.prefs'; const v = JSON.parse(localStorage.getItem(k) || '{}'); v.lastScene = 'farm'; v.tutDone = true; v.guide = ${arg("guide") ? "true" : "false"}; localStorage.setItem(k, JSON.stringify(v)); localStorage.setItem('world.farm.tut', 'done'); if (!localStorage.getItem('world.name')) localStorage.setItem('world.name', 'Thu'); document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = 'nextjs-portal{display:none!important}'; document.head.appendChild(st); });`,
    enter: `const b = [...document.querySelectorAll('button')].find((b) => /Continue|Tiếp tục|Vào thế giới|Enter the world/.test(b.textContent)); if (!b) return false; b.click(); return true;`,
    ready: `const w = window.__world?.getState(); if (!w) return false;
      if (w.scene !== 'farm') { if (!window.__goOnce) { window.__goOnce = 1; window.__go?.('farm'); } return false; }
      [...document.querySelectorAll('button')].filter((b) => /^(Enter now|Vào ngay|Skip|Bỏ qua)$/.test(b.textContent.trim())).forEach((b) => b.click());
      return !!(window.__farmSim?.loaded && document.querySelector('[data-farm-ui]') && window.__farmTut && !document.querySelector('.w-load'));`,
    order: ["base", "quest", "thirst", "thirst3", "tut", "tut2", "board", "shop", "bag", "bridge", "lantern", "sleep"],
    reset: `window.__thInj?.(); window.__thInj = null; window.__farm.setState({ panel: null }); window.__farmTut?.setState({ step: -1, target: null }); window.__farmCm?.setState({ view: null });
      if (document.querySelector('.w-quest.is-open')) document.querySelector('.w-quest.is-open').click();
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); ${wait(300)}`,
    states: {
      base: "",
      quest: `const q = document.querySelector('.w-hud .w-quest'); if (!q) return 'no quest'; q.click(); ${wait(400)}`,
      // dải "cần tưới" (G5) — giữ mức khát đã tiêm (vòng farm ghi lại hud mỗi nhịp); reset gỡ
      thirst: `const F = window.__farm; const inj = () => { const h = F.getState().hud; if (h.thirst !== 1) F.setState({ hud: { ...h, thirst: 1, thirstN: 2 } }); }; window.__thInj = F.subscribe(inj); inj(); ${wait(500)}`,
      thirst3: `const F = window.__farm; const inj = () => { const h = F.getState().hud; if (h.thirst !== 3) F.setState({ hud: { ...h, thirst: 3, thirstN: 12 } }); }; window.__thInj = F.subscribe(inj); inj(); ${wait(500)}`,
      tut: `window.__farmTut.setState({ step: 0, target: null }); ${wait(700)}`,
      tut2: `window.__farmTut.setState({ step: 1, target: null }); ${wait(700)}`,
      board: `window.__farm.setState({ panel: 'board' }); ${wait(600)}`,
      shop: `window.__farm.setState({ panel: 'shop', ship: false }); ${wait(600)}`,
      bag: `window.__farm.setState({ panel: 'bag' }); ${wait(600)}`,
      bridge: `window.__farm.setState({ panel: 'bridge' }); ${wait(600)}`,
      lantern: `window.__farm.setState({ panel: 'lantern' }); ${wait(600)}`,
      sleep: `window.__farm.setState({ panel: 'sleep' }); ${wait(600)}`,
    },
  },
  // HUD chung ở một cảnh bất kỳ (--scene hub | study | babel …): bản đồ nhỏ, nhiệm vụ ghim, thanh nút góc phải
  hud: {
    url: "/world/preview",
    root: ".w-hud",
    prep: `const k = 'world.prefs'; const v = JSON.parse(localStorage.getItem(k) || '{}'); v.lastScene = ${JSON.stringify(String(arg("scene", "hub")))}; v.tutDone = true; v.guide = ${arg("guide") ? "true" : "false"}; localStorage.setItem(k, JSON.stringify(v)); if (!localStorage.getItem('world.name')) localStorage.setItem('world.name', 'Thu'); document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = 'nextjs-portal{display:none!important}'; document.head.appendChild(st); });`,
    enter: `const b = [...document.querySelectorAll('button')].find((b) => /Continue|Tiếp tục|Vào thế giới|Enter the world/.test(b.textContent)); if (!b) return false; b.click(); return true;`,
    ready: `const want = ${JSON.stringify(String(arg("scene", "hub")))}; const w = window.__world?.getState(); if (!w) return false;
      if (w.scene !== want) { if (!window.__goOnce) { window.__goOnce = 1; window.__go?.(want); } return false; }
      [...document.querySelectorAll('button')].filter((b) => /^(Enter now|Vào ngay|Skip|Bỏ qua)$/.test(b.textContent.trim())).forEach((b) => b.click());
      // màn tải (.w-load) phải tắt hẳn và yên ≥ 2,5 s — màn tải của Quảng trường hiện SAU khi cảnh đã là 'hub' (ảnh chụp ra màn tải)
      if (document.querySelector('.w-load')) { window.__noLoad = 0; return false; }
      window.__noLoad = window.__noLoad || Date.now();
      return Date.now() - window.__noLoad > 2500 && !!document.querySelector('.w-hud .w-topbar');`,
    order: ["base", "quest", "more"],
    reset: `if (document.querySelector('.w-quest.is-open')) document.querySelector('.w-quest.is-open').click();
      if (document.querySelector('.w-topbar__more')) document.querySelector('.w-topbar [aria-pressed], .w-topbar button:last-of-type')?.click(); ${wait(300)}`,
    states: {
      base: "",
      quest: `const q = document.querySelector('.w-hud .w-quest'); if (!q) return 'no quest'; q.click(); ${wait(400)}`,
      more: `const b = [...document.querySelectorAll('.w-topbar button')].find((b) => /More|Thêm/.test(b.getAttribute('aria-label') || '')); if (!b) return 'no more (desktop)'; b.click(); ${wait(400)}`,
    },
  },
};

// ───────────── CDP ─────────────
async function main() {
  const P = PRESETS[PRESET];
  if (!P) throw new Error(`preset? ${PRESET}`);
  const url = String(arg("url", BASE + P.url));
  const root = String(arg("root", P.root));
  const states = Object.entries(P.states).filter(([k]) => (!ONLY || ONLY.includes(k)) && !SKIP.includes(k));
  // gom trạng thái cùng màn (đỡ nạp lại màn giữa các trạng thái)
  if (P.order) states.sort(([a], [b]) => (P.order.indexOf(a) + 1 || 999) - (P.order.indexOf(b) + 1 || 999));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ui-audit-"));
  const chrome = spawn(CHROME, [...(arg("headful") ? [] : ["--headless=new"]), `--remote-debugging-port=${PORT}`, "--no-first-run", "--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--mute-audio", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--window-size=1366,768", `--user-data-dir=${dir}`, "about:blank"], { stdio: "ignore" });
  const cleanup = () => {
    try {
      chrome.kill();
    } catch {}
    setTimeout(() => {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {}
    }, 800);
  };
  process.on("exit", cleanup);
  let target;
  for (let i = 0; i < 75 && !target; i++) {
    try {
      target = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === "page");
    } catch {}
    if (!target) await sleep(200);
  }
  if (!target) throw new Error("Chrome không mở được cổng CDP");
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const pend = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) {
      pend.get(m.id)(m);
      pend.delete(m.id);
    }
  };
  const send = (method, params = {}) =>
    new Promise((r) => {
      pend.set(++id, r);
      ws.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async (body) => {
    const r = await send("Runtime.evaluate", { expression: `(async()=>{${body}})()`, awaitPromise: true, returnByValue: true, timeout: 60000 });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description?.slice(0, 300) ?? "eval");
    return r.result?.result?.value;
  };
  let safeOk = SAFE;
  let insets = { l: 0, t: 0, r: 0, b: 0 };
  const size = async (w, h) => {
    const mobile = Math.min(w, h) < 500;
    await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile, screenOrientation: { type: w > h ? "landscapePrimary" : "portraitPrimary", angle: w > h ? 90 : 0 } });
    await send("Emulation.setTouchEmulationEnabled", { enabled: mobile, maxTouchPoints: mobile ? 5 : 0 });
    // vùng an toàn kiểu iPhone có tai thỏ: ngang = hai bên 47 + đáy 21; dọc = trên 47 + đáy 34
    insets = !mobile ? { l: 0, t: 0, r: 0, b: 0 } : w > h ? { l: 47, t: 0, r: 47, b: 21 } : { l: 0, t: 47, r: 0, b: 34 };
    if (safeOk) {
      const r = await send("Emulation.setSafeAreaInsetsOverride", { insets: { top: insets.t, left: insets.l, bottom: insets.b, right: insets.r } });
      if (r.error) {
        console.log(`(không giả lập được safe-area: ${r.error.message} — bỏ kiểm notch)`);
        safeOk = false;
      }
    }
    if (!safeOk) insets = { l: 0, t: 0, r: 0, b: 0 };
  };
  const settle = () => evaluate(`await new Promise(r => setTimeout(r, 700)); for (const a of document.getAnimations()) { try { const tm = a.effect?.getTiming(); if (tm && tm.iterations !== Infinity && Number(tm.delay) < 1000) a.finish(); } catch {} } await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));`);
  await send("Page.enable");
  await send("Runtime.enable");
  // headless: trang không có tiêu điểm cửa sổ → :focus / :focus-visible không bao giờ khớp (vòng tiêu điểm "không hiện" giả)
  await send("Emulation.setFocusEmulationEnabled", { enabled: true });
  const report = [];
  let langScript = null;
  for (const lang of LANGS) {
    await size(SIZES[0][0], SIZES[0][1]);
    // ngôn ngữ: ghi localStorage trước khi trang chạy (mỗi tài liệu mới), gỡ khi đổi ngôn ngữ
    if (langScript) await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: langScript });
    langScript = (await send("Page.addScriptToEvaluateOnNewDocument", { source: `try { localStorage.setItem('world.lang', ${JSON.stringify(lang)}); ${P.prep ?? ""} } catch {}` })).result?.identifier;
    await send("Page.navigate", { url: "about:blank" });
    await sleep(300);
    await send("Page.navigate", { url });
    let ok = false;
    for (let i = 0; i < 240 && !ok; i++) {
      await sleep(500);
      ok = await evaluate(P.enter).catch(() => false);
    }
    if (!ok) throw new Error("không qua được màn mở đầu: " + url);
    ok = false;
    for (let i = 0; i < 240 && !ok; i++) {
      await sleep(500);
      ok = await evaluate(P.ready).catch(() => false);
    }
    if (!ok) throw new Error("trang chưa sẵn sàng: " + url);
    // chờ băng rôn tên vùng tự tắt
    await sleep(6000);
    for (const [w, h] of SIZES) {
      await size(w, h);
      for (const [sname, body] of states) {
        let err = null;
        let note = null;
        try {
          if (P.reset) await evaluate(P.reset);
          const r = await evaluate(body);
          if (r && typeof r === "object") {
            err = r.err || null;
            note = r.note || null;
          } else err = r || null;
        } catch (e) {
          err = String(e.message ?? e);
        }
        await settle();
        const issues = err && !note ? [] : await evaluate(`return (${auditInPage.toString()})(${JSON.stringify(root)}, ${JSON.stringify({ insets })})`);
        if (err && note) issues.push({ kind: "pad", by: 0, el: err });
        const hard = issues.filter((x) => !SOFT.has(x.kind));
        report.push({ lang, size: `${w}x${h}`, state: sname, err: note ? null : err, note, hard: hard.length, soft: issues.length - hard.length, issues });
        console.log(`${lang} ${w}x${h} ${sname.padEnd(12)} ${err && !note ? "SKIP " + err : `lỗi ${hard.length} · có chủ ý ${issues.length - hard.length}`}${note ? "  · " + note : ""}`);
        for (const x of issues) console.log(`    ${SOFT.has(x.kind) ? " " : "!"} ${x.kind.padEnd(9)} ${String(x.by).padStart(4)}px  ${x.el}${x.at ? "  (cắt bởi " + x.at + ")" : ""}`);
        if (SHOTS && !(err && !note) && (!SHOT_ONLY || SHOT_ONLY.includes(sname))) {
          const r = await send("Page.captureScreenshot", { format: "jpeg", quality: 78 });
          fs.mkdirSync(SHOTS, { recursive: true });
          fs.writeFileSync(path.join(SHOTS, `${PREFIX}-${lang}-${w}x${h}-${sname}.jpg`), Buffer.from(r.result.data, "base64"));
        }
      }
    }
  }
  // bảng tóm tắt theo khổ màn (tách tràn / chồng lấn)
  const by = {};
  const OVL = new Set(["overlap", "clip-cut", "mask-cut", "notch"]);
  for (const r of report) {
    by[r.size] ??= { hard: 0, ovl: 0, soft: 0, skip: 0 };
    if (r.err) by[r.size].skip++;
    else {
      for (const x of r.issues) {
        if (SOFT.has(x.kind)) by[r.size].soft++;
        else if (OVL.has(x.kind)) by[r.size].ovl++;
        else by[r.size].hard++;
      }
    }
  }
  console.log("\nkhổ màn      tràn  chồng/cắt/notch  có-chủ-ý  bỏ-qua");
  for (const [k, v] of Object.entries(by)) console.log(`${k.padEnd(11)} ${String(v.hard).padStart(5)} ${String(v.ovl).padStart(16)} ${String(v.soft).padStart(9)} ${String(v.skip).padStart(7)}`);
  if (JSON_OUT) fs.writeFileSync(String(JSON_OUT), JSON.stringify(report, null, 1));
  ws.close();
  cleanup();
  process.exitCode = report.some((r) => r.hard > 0) ? 1 : 0;
  setTimeout(() => process.exit(), 1200);
}
main().catch((e) => {
  console.error(e);
  process.exit(2);
});
