#!/usr/bin/env node
/**
 * Dò chữ / khung TRÀN VIỀN của giao diện game (dùng lại được cho mọi map) — Chrome headless qua CDP.
 *
 * Mỗi (ngôn ngữ × khổ màn × trạng thái): duyệt DOM trong vùng gốc (--root), báo:
 *   clip-x / clip-y  phần tử overflow hidden|clip có nội dung lớn hơn khung (chữ bị cắt mất)
 *   ellipsis         như clip-x nhưng có text-overflow: ellipsis (cắt có chủ ý — vẫn liệt kê để soát)
 *   clamp            như clip-y nhưng có line-clamp (rút gọn có chủ ý)
 *   scroll-x/y       khung cuộn (overflow auto|scroll) đang phải cuộn — được phép chỉ khi có [data-scroll-ok]
 *                    (tức là đã có dấu hiệu nhìn thấy được là cuộn được); khi đó in là "scroll-ok", không tính lỗi
 *   spill            chữ tràn RA NGOÀI hộp chứa (overflow visible) — vd. nhãn nowrap dài hơn nút
 *   offscreen        phần nhìn thấy được của phần tử vượt ra ngoài viewport
 * Bỏ qua: phần tử ẩn (checkVisibility), [data-audit-skip] và con của nó, nội dung SVG / canvas.
 *
 * Chạy (Node ≥ 22, cần dev server đang chạy):
 *   node scripts/ui-overflow-audit.mjs --base http://localhost:3150 --preset factory \
 *     [--sizes 1366x768,1920x1080,390x844,844x390,667x375] [--langs vi,en] [--states l1,l8,picker] \
 *     [--shots docs/ai-reviews/factory-map/shots --prefix ui2-after] [--json out.json] [--port 9561] [--headful]
 * Map khác: --preset none --url "http://localhost:3150/world/preview#go-farm" --root ".w-farm" (một trạng thái "base").
 * Thoát mã 1 nếu còn lỗi (mọi loại trừ ellipsis / clamp / scroll-ok).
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
const SHOTS = arg("shots", "");
const PREFIX = arg("prefix", "ui-audit");
const JSON_OUT = arg("json", "");
const PORT = Number(arg("port", 9561));
const CHROME = process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ───────────── hàm dò chạy TRONG trang ─────────────
/* eslint-disable no-undef */
function auditInPage(rootSel) {
  const W = window.innerWidth;
  const H = window.innerHeight;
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
  const push = (el, kind, extra) => out.push({ kind, el: name(el), ...extra });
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
      const ok = el.hasAttribute("data-scroll-ok");
      if (el.clientWidth > 0 && hidX && dw > 1) push(el, cs.textOverflow === "ellipsis" ? "ellipsis" : "clip-x", { by: dw });
      if (el.clientHeight > 0 && hidY && dh > 1) push(el, cs.webkitLineClamp && cs.webkitLineClamp !== "none" ? "clamp" : "clip-y", { by: dh });
      if (el.clientWidth > 0 && scrX && dw > 1) push(el, ok ? "scroll-ok" : "scroll-x", { by: dw });
      if (el.clientHeight > 0 && scrY && dh > 1) push(el, ok ? "scroll-ok" : "scroll-y", { by: dh });
      // chữ tràn ra ngoài hộp (overflow visible)
      for (const n of el.childNodes) {
        if (n.nodeType !== 3 || !n.textContent.trim()) continue;
        const rg = document.createRange();
        rg.selectNodeContents(n);
        const tr = rg.getBoundingClientRect();
        const box = blockOf(el);
        const br = box.getBoundingClientRect();
        const over = Math.max(br.left - tr.left, tr.right - br.right, br.top - tr.top - 1, tr.bottom - br.bottom - 1);
        if (over > 2 && !clipping(getComputedStyle(box))) push(box, "spill", { by: Math.round(over) });
        break;
      }
      // ra ngoài viewport (chỉ phần còn nhìn thấy sau khi tổ tiên cắt)
      const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (hasText || el.matches("button, input, img, [role=button], [role=tab]")) {
        const v = visRect(el, root);
        if (!v.empty) {
          const o = Math.max(-v.L, -v.T, v.R - W, v.B - H);
          if (o > 1) push(el, "offscreen", { by: Math.round(o) });
        }
      }
    }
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
const PRESETS = {
  none: { url: "/", root: "body", prep: "", enter: "return true", ready: "return true", reset: "", states: { base: "" } },
  factory: {
    url: "/world/preview",
    root: ".w-fc, .w-qtoasts",
    // trước khi trang chạy: cảnh cuối = nhà máy, bỏ hướng dẫn chung của thế giới
    prep: `const k = 'world.prefs'; const v = JSON.parse(localStorage.getItem(k) || '{}'); v.lastScene = 'factory'; v.tutDone = true; v.guide = false; localStorage.setItem(k, JSON.stringify(v)); if (!localStorage.getItem('world.name')) localStorage.setItem('world.name', 'Thu'); document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = 'nextjs-portal{display:none!important}'; document.head.appendChild(st); });`,
    // màn mở đầu: bấm "Tiếp tục ở Bến B…" (true khi đã bấm)
    enter: `const b = [...document.querySelectorAll('button')].find((b) => /Bến B|Continue in|Tiếp tục/.test(b.textContent)); if (!b) return false; b.click(); return true;`,
    ready: "return !!window.__factory && !!window.__factory.live.layout && !!document.querySelector('.w-fc__acts')",
    reset: `const F = window.__factory; F.closeTerm(); F.sci.setState({ glass: null, hub: null });
      if (document.querySelector('.w-fc__pick, .w-lm')) document.querySelector('.w-fc__lvl')?.click(); F.useSandbox?.setState({ panel: null });
      F.useFactory.setState({ selected: null, phase: 'build', result: null, res2: null, tool: 'view' });`,
    states: (() => {
      const lvl = (n) => `const F = window.__factory; if (F.useFactory.getState().level !== F.ORDER[${n - 1}]) { F.loadLevel(F.ORDER[${n - 1}]); await new Promise(r => setTimeout(r, 2500)); }
        F.useFactory.setState({ predictOpen: true });`;
      const st = {
        l1: lvl(1),
        l8: lvl(8),
        l13: lvl(13),
        l19: lvl(19),
        picker: lvl(1) + ` F.useFactory.setState({ predictOpen: false }); document.querySelector('.w-fc__lvl')?.click();`,
        // thẻ công trình nổi: chọn máy (không khoá) đầu tiên
        info: lvl(8) + ` F.useFactory.setState({ predictOpen: false }); const e = [...F.live.byId.values()].find(e => e.kind === 4) ?? [...F.live.byId.values()][0]; if (!e) return 'no ent'; F.useFactory.setState({ selected: e.id });`,
        // hộp kính: thử lần lượt công trình tới khi thẻ có nút mở hộp kính
        glass: lvl(1) + ` F.useFactory.setState({ predictOpen: false }); let b = null; for (const e of F.live.byId.values()) { F.useFactory.setState({ selected: e.id }); await new Promise(r => setTimeout(r, 150)); b = document.querySelector('.w-sci__open button'); if (b) break; } if (!b) return 'no glass btn'; b.click();`,
        res1: lvl(1) + ` F.useFactory.setState({ phase: 'result', predict: '12', result: { v: { pass: true, star3: false, lines: [{ vi: 'Bến nhận 12 kiện/phút — đúng nhịp nguồn', en: 'The dock got 12 crates/min — matching the source' }, { vi: 'Băng thông suốt, không ô nào tắc', en: 'The belt flows, no jammed tiles' }] }, m: {}, stars: 2, predictedRight: true } });`,
        res8: lvl(8) + ` const s = F.specOf(F.ORDER[7]); F.useFactory.setState({ predictOpen: false, predict: s.predict.answer }); F.issue(s.refs[0].layout, { atomic: true }); await new Promise(r => setTimeout(r, 800)); F.startMeasure();
          for (let i = 0; i < 120 && F.useFactory.getState().phase !== 'result'; i++) await new Promise(r => setTimeout(r, 250));
          if (F.useFactory.getState().phase !== 'result') return 'no result';
          for (let i = 0; i < 40 && F.out.getState().cine; i++) await new Promise(r => setTimeout(r, 200));`,
        // trong lúc cinematic hoàn thành màn: dải ĐẠT + sao
        cine: lvl(8) + ` F.useFactory.setState({ predictOpen: false }); F.out.setState({ cine: true }); F.emit({ k: 'cine-start', stars: 3, dur: 2.8, level: F.ORDER[7] }); F.emit({ k: 'cine-star', i: 0, of: 3 }); F.emit({ k: 'cine-star', i: 1, of: 3 }); F.useFactory.setState({ phase: 'result' });`,
        // đang cầm công cụ: chip hướng + dải cấu hình bộ chia
        build: lvl(8) + ` F.useFactory.setState({ predictOpen: false, tool: 'split' });`,
        world: `const F = window.__factory; if (F.useFactory.getState().level !== F.WORLD_ID) { F.loadLevel(F.WORLD_ID); await new Promise(r => setTimeout(r, 4000)); }`,
      };
      // móc Lượt Vui: công cụ mới, danh hiệu xưởng (+ bộ đếm), dải cinematic
      st.unlock = lvl(8) + ` F.useFactory.setState({ predictOpen: false }); F.emit({ k: 'unlock', tools: ['tunnel', 'bridge'], level: F.ORDER[7] });`;
      st.milestone = lvl(8) + ` F.useFactory.setState({ predictOpen: false }); F.out.setState({ total: 1000 }); F.emit({ k: 'milestone', m: { at: 1000, vi: 'Nghìn kiện xuôi dòng', en: 'A thousand, smooth', tier: 2 }, total: 1000 }); await new Promise(r => setTimeout(r, 600));`;
      // bánh xe chọn loại: giữ ô nhóm nhiều loại ở thế giới mở
      st.wheel = st.world + ` const b = [...document.querySelectorAll('.w-hb__slot.has-sub')].pop(); if (!b) return 'no multi slot'; b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 1 })); await new Promise(r => setTimeout(r, 500));`;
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
      for (const t of ["sci", "coop", "bp", "keys", "tut", "class"]) st[`term-${t}`] = lvl(8) + ` F.useFactory.setState({ predictOpen: false }); F.openTerm('${t}');`;
      for (const t of ["map", "board", "b1"]) st[`term-${t}`] = st.world + ` F.openTerm('${t}');`;
      return st;
    })(),
  },
};

// ───────────── CDP ─────────────
async function main() {
  const P = PRESETS[PRESET];
  if (!P) throw new Error(`preset? ${PRESET}`);
  const url = String(arg("url", BASE + P.url));
  const root = String(arg("root", P.root));
  const states = Object.entries(P.states).filter(([k]) => !ONLY || ONLY.includes(k));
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
  const size = async (w, h) => {
    const mobile = Math.min(w, h) < 500;
    await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile, screenOrientation: { type: w > h ? "landscapePrimary" : "portraitPrimary", angle: w > h ? 90 : 0 } });
    await send("Emulation.setTouchEmulationEnabled", { enabled: mobile, maxTouchPoints: mobile ? 5 : 0 });
  };
  const settle = () => evaluate(`await new Promise(r => setTimeout(r, 700)); for (const a of document.getAnimations()) { try { const tm = a.effect?.getTiming(); if (tm && tm.iterations !== Infinity && Number(tm.delay) < 1000) a.finish(); } catch {} } await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));`);
  await send("Page.enable");
  await send("Runtime.enable");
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
        try {
          if (P.reset) await evaluate(P.reset);
          err = (await evaluate(body)) || null;
        } catch (e) {
          err = String(e.message ?? e);
        }
        await settle();
        const issues = err ? [] : await evaluate(`return (${auditInPage.toString()})(${JSON.stringify(root)})`);
        const hard = issues.filter((x) => !SOFT.has(x.kind));
        report.push({ lang, size: `${w}x${h}`, state: sname, err, hard: hard.length, soft: issues.length - hard.length, issues });
        console.log(`${lang} ${w}x${h} ${sname.padEnd(11)} ${err ? "SKIP " + err : `lỗi ${hard.length} · có chủ ý ${issues.length - hard.length}`}`);
        for (const x of issues) console.log(`    ${SOFT.has(x.kind) ? " " : "!"} ${x.kind.padEnd(9)} ${String(x.by).padStart(4)}px  ${x.el}`);
        if (SHOTS && !err) {
          const r = await send("Page.captureScreenshot", { format: "jpeg", quality: 78 });
          fs.mkdirSync(SHOTS, { recursive: true });
          fs.writeFileSync(path.join(SHOTS, `${PREFIX}-${lang}-${w}x${h}-${sname}.jpg`), Buffer.from(r.result.data, "base64"));
        }
      }
    }
  }
  // bảng tóm tắt theo khổ màn
  const by = {};
  for (const r of report) {
    by[r.size] ??= { hard: 0, soft: 0, skip: 0 };
    if (r.err) by[r.size].skip++;
    else {
      by[r.size].hard += r.hard;
      by[r.size].soft += r.soft;
    }
  }
  console.log("\nkhổ màn      lỗi  có-chủ-ý  bỏ-qua");
  for (const [k, v] of Object.entries(by)) console.log(`${k.padEnd(11)} ${String(v.hard).padStart(5)} ${String(v.soft).padStart(9)} ${String(v.skip).padStart(7)}`);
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
