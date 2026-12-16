/**
 * E2E "Đấu Pha Lê" (docs/ai-reviews/phao-dai-doi-khang/PLAN.md): hai bạn cùng lớp. Bạn thứ nhất vào từ menu, sửa nhà, trả lời câu
 * hỏi, công nhà máy hết một trận (có tải lại trang và rớt mạng giữa chừng), công nhà bạn; bạn thứ hai thấy "Lúc em vắng nhà".
 * Ba cỡ màn không tràn. Cần server dev (móc window.__duel chỉ có ngoài production), cơ sở dữ liệu local; tự dọn tài khoản.
 */
import { createRequire } from "module";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { openBrowser, sleep } from "./cdp.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(path.join(root, "package.json"));
require(path.join(root, "tests/setup/load-env.cjs")).loadEnv(path.join(root, ".env"));
const dbHost = (() => {
  try {
    return new URL(process.env.CUSTOM_DATABASE_URL || "").hostname;
  } catch {
    return "";
  }
})();
if (!["localhost", "127.0.0.1", "::1", "[::1]"].includes(dbHost)) {
  console.error(`Từ chối chạy: DB không phải local (${dbHost || "?"})`);
  process.exit(1);
}
const BASE_URL = process.env.BASE_URL || "http://localhost:3000";
const SHOTS = process.env.E2E_SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), "phao-dai-duel-shots-"));
fs.mkdirSync(SHOTS, { recursive: true });
const { PrismaClient } = require("@prisma/client");
const { encode } = await import(require.resolve("@auth/core/jwt"));
const prisma = new PrismaClient();
const TAG = "e2e-duel-";

let failed = 0;
async function step(name, fn) {
  try {
    await fn();
    console.log(`✔ ${name}`);
  } catch (err) {
    failed++;
    console.log(`✖ ${name}\n    ${err.message}`);
  }
}
const expect = (c, m) => {
  if (!c) throw new Error(m);
};
const cleanup = async () => {
  await prisma.user.deleteMany({ where: { email: { startsWith: TAG } } }); // nhà và trận xoá theo
  await prisma.studyClass.deleteMany({ where: { name: { startsWith: TAG } } });
};

await cleanup();
const cls = await prisma.studyClass.create({ data: { name: `${TAG}lớp` } });
const player = async (key, name) => {
  const u = await prisma.user.create({ data: { email: `${TAG}${key}@test.local`, name, role: "STUDENT", isApproved: true, classId: cls.id } });
  const token = await encode({ salt: "authjs.session-token", secret: process.env.AUTH_SECRET, token: { sub: u.id, role: u.role, isApproved: true }, maxAge: 3600 });
  // vào sảnh một lần để có nhà
  const r = await fetch(`${BASE_URL}/api/phao-dai/duel`, { headers: { cookie: `authjs.session-token=${token}` } });
  if (r.status !== 200) throw new Error(`Sảnh trả ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return { id: u.id, name, token };
};

async function until(b, expr, timeout = 20000, what = expr) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const v = await b.ev(`try { const v = (${expr}); return v instanceof Element ? true : v; } catch { return null; }`);
    if (v) return v;
    await sleep(150);
  }
  throw new Error(`Hết giờ chờ: ${what}`);
}
const has = (id) => `document.querySelector('[data-testid="${id}"]')`;
async function tap(b, id, timeout = 15000) {
  await until(b, `${has(id)} && !${has(id)}.disabled`, timeout, `nút ${id}`);
  await b.ev(`${has(id)}.click(); return 1`);
  await sleep(250);
}
const tapOn = (b, sel) => b.ev(`const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error("không thấy ${sel.replace(/"/g, "'")}"); e.click(); return 1`).then(() => sleep(250));
const duel = (b, k) => b.ev(`return window.__duel.${k}`);
const phase = (b, p, timeout = 30000) => until(b, `window.__duel?.phase === "${p}"`, timeout, `màn ${p}`);
const home = (userId) => prisma.duelHome.findUnique({ where: { userId } });
const shot = (b, name) => b.screenshot(path.join(SHOTS, `${name}.png`));

/** Phần tử có chữ nằm ngoài màn hình (trừ trong khung cuộn), và hai nút chồng lên nhau */
const clipped = (b) =>
  b.ev(`
    const out = [];
    const boxes = [...document.querySelectorAll('[data-testid="duel"] button')].filter((e) => !e.closest(".pd-scroll") && !document.querySelector('[role="dialog"]'));
    for (const e of document.querySelectorAll('[data-testid="duel"] button, [data-testid="duel"] p, [data-testid="duel"] h1, [data-testid="duel"] h2')) {
      const r = e.getBoundingClientRect();
      if (!r.width || e.closest(".pd-scroll") || getComputedStyle(e).clipPath !== "none" || getComputedStyle(e).position === "absolute" && r.width <= 2) continue;
      if (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1) out.push("ngoài màn: " + (e.getAttribute("aria-label") || e.innerText).slice(0, 30) + " " + [r.left, r.top, r.right, r.bottom].map(Math.round));
    }
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i].getBoundingClientRect(), c = boxes[j].getBoundingClientRect();
      const w = Math.min(a.right, c.right) - Math.max(a.left, c.left), h = Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top);
      if (w > 4 && h > 4 && !boxes[i].contains(boxes[j])) out.push("chồng nút: " + (boxes[i].getAttribute("aria-label") || boxes[i].innerText).slice(0, 20) + " / " + (boxes[j].getAttribute("aria-label") || boxes[j].innerText).slice(0, 20));
    }
    return out.slice(0, 6);`);
async function fits(b, what) {
  await sleep(400);
  const bad = [...(await b.layoutProblems()), ...(await clipped(b))];
  expect(!bad.length, `${what}: ${bad.join("; ")}`);
}

/** Bỏ qua màn giới thiệu và báo "lúc vắng nhà" nếu có */
async function openLobby(b) {
  await b.goto("/games/phao-dai?dau=1", /Đấu Pha Lê/);
  await until(b, `window.__duel?.home`, 60000, "sảnh");
  if (await b.ev(`return !!${has("duel-intro-ok")}`)) await tap(b, "duel-intro-ok");
  if (await b.ev(`return !!${has("duel-away-ok")}`)) await tap(b, "duel-away-ok");
}
/** Đánh tới hết trận bằng nút Gợi ý, bỏ qua phần diễn */
async function finish(b) {
  for (let i = 0; i < 7; i++) {
    if ((await duel(b, "phase")) === "prep") {
      await tap(b, "duel-hint");
      await tap(b, "duel-send");
    }
    await phase(b, "fight");
    await tap(b, "duel-skip");
    await until(b, `${has("duel-next")} || ${has("duel-end")}`, 15000, "kết quả hiệp");
    if (await b.ev(`return !!${has("duel-end")}`)) return;
    await tap(b, "duel-next");
  }
  throw new Error("quá 6 hiệp mà trận chưa xong");
}

try {
  const lan = await player("lan", "Trần Thị Lan");
  const nam = await player("nam", "Nguyễn Văn Nam");
  const b = await openBrowser({ baseUrl: BASE_URL, token: lan.token, width: 1366, height: 768 });
  try {
    await step("Từ menu bấm Đấu Pha Lê → giới thiệu 3 bước → sảnh: nhà của em, bạn cùng lớp, ba nhà máy; không có bảng xếp hạng", async () => {
      await b.goto("/games/phao-dai", /Vào trận/);
      await b.ev(`localStorage.setItem("phao-dai:settings", JSON.stringify({ muted: true, quality: "low", tutorialDone: true })); return 1`);
      await b.goto("/games/phao-dai", /Vào trận/);
      await tap(b, "phao-dai-duel");
      await until(b, has("duel-intro"), 60000, "giới thiệu");
      const t = await b.text();
      for (const s of ["Trả lời câu Toán", "Chọn quân khắc chế", "không bao giờ mất nhà"]) expect(t.includes(s), `giới thiệu thiếu "${s}"`);
      await fits(b, "giới thiệu");
      await tap(b, "duel-intro-ok");
      const foes = await b.ev(`return [...document.querySelectorAll("[data-foe]")].map((x) => x.innerText)`);
      expect(foes.length === 4 && foes.some((x) => x.includes(nam.name)), `đối thủ: ${JSON.stringify(foes)}`);
      for (const s of ["Nhà của em", "Trại Rừng Xanh", "vừa sức"]) expect((await b.text()).includes(s), `sảnh thiếu "${s}"`);
      expect(!/xếp hạng/i.test(await b.text()), "có bảng xếp hạng");
      expect((await b.ev("return location.search")).includes("dau=1"), "địa chỉ không nhớ chế độ");
      await until(b, "window.__duel.ready", 60000, "cảnh 3D");
      await fits(b, "sảnh");
      await shot(b, "1-sanh");
    });

    await step("Sửa nhà: phá rồi xây Tháp Sét, nâng lâu đài, đổi quân giữ nhà; máy chủ lưu đúng; thiếu Tinh Thạch thì nói rõ còn thiếu bao nhiêu", async () => {
      await prisma.duelHome.update({ where: { userId: lan.id }, data: { stone: 300 } });
      await openLobby(b);
      await tap(b, "duel-edit");
      await tap(b, "duel-remove");
      await tap(b, "duel-remove-yes");
      await until(b, `document.querySelector('[data-build="tesla"]')`, 10000, "thẻ xây tháp");
      await shot(b, "2-xay");
      await tapOn(b, '[data-build="tesla"]');
      await until(b, `window.__duel.home.towers.some((t) => t.slot === 0 && t.kind === "tesla")`, 10000, "Tháp Sét ở ô 1");
      await tapOn(b, '[data-tab="levels"]');
      await tap(b, "duel-castle");
      await until(b, "window.__duel.home.castle === 2", 10000, "lâu đài cấp 2");
      expect(/còn thiếu \d+ Tinh Thạch/.test(await b.text()), "không nói còn thiếu bao nhiêu");
      await fits(b, "nâng cấp");
      await tapOn(b, '[data-tab="guard"]');
      await tapOn(b, '[data-guard="0-golem"]');
      await sleep(800);
      const h = await home(lan.id);
      // 300 + 30 (hoàn nửa giá Pháo Đá) − 60 − 150
      expect(h.castle === 2 && h.stone === 120 && h.defense[0] === "golem" && h.towers.some((t) => t.slot === 0 && t.kind === "tesla"), JSON.stringify(h));
      await tap(b, "duel-home-back");
    });

    await step("Công nhà máy: trinh sát, câu hỏi KaTeX chấm ở máy chủ, thêm bớt quân, gợi ý", async () => {
      await tapOn(b, '[data-attack="bot:easy"]');
      await phase(b, "prep");
      await tap(b, "duel-ask");
      await until(b, has("phao-dai-stem"), 15000, "câu hỏi");
      expect(await b.ev(`return !!document.querySelector('[data-testid="phao-dai-question"] .katex')`), "công thức không hiện bằng KaTeX");
      await shot(b, "3-cau-hoi");
      await tapOn(b, '[data-option="0"]');
      await until(b, has("phao-dai-verdict"), 15000, "kết quả câu hỏi");
      const ok = /Chính xác/.test(await b.ev(`return ${has("phao-dai-verdict")}.innerText`));
      await b.click(/^Về trận$/);
      const s = await duel(b, "state");
      expect(s.asked === 1 && s.sides[0].crystals === (ok ? 1 : 0), JSON.stringify([ok, s.asked, s.sides[0].crystals]));
      await tapOn(b, '[data-add="guard"]');
      await tapOn(b, '[data-add="guard"]');
      await tapOn(b, '[data-sub="guard"]');
      expect((await duel(b, "orders")).squads.guard === 1 && /60/.test(await b.ev(`return ${has("duel-gold")}.innerText`)), "thêm bớt quân sai");
      await tap(b, "duel-hint");
      const pick = await b.ev(`return ${has("duel-scout")}.dataset.pick`);
      expect((await duel(b, "orders")).squads[pick] >= 1, "gợi ý không có quân khắc chế");
      await fits(b, "chuẩn bị");
      await shot(b, "4-chuan-bi");
    });

    await step("Rớt mạng lúc ra quân (máy chủ đã nhận, câu trả lời mất): lệnh còn nguyên, Gửi lại thì đánh đúng hiệp đó một lần; hô Hiệu Lệnh; mất mạng lúc chốt hiệp cũng gửi lại được", async () => {
      const before = await duel(b, "orders");
      await b.ev(`const f = window.fetch; window.fetch = async (u, o) => { if (String(u).endsWith("/round")) { await f(u, o); window.fetch = f; throw new TypeError("mất mạng"); } return f(u, o); }; return 1`);
      await tap(b, "duel-send");
      await until(b, has("duel-failed"), 15000, "báo mất mạng");
      expect(JSON.stringify(await duel(b, "orders")) === JSON.stringify(before), "lệnh ra quân bị mất");
      await fits(b, "mất mạng");
      await tap(b, "duel-send");
      await phase(b, "fight");
      await sleep(1500);
      await shot(b, "5-giao-tranh");
      await b.press("p");
      const t1 = await b.ev("return window.__duel.tick()?.t");
      await sleep(900);
      expect((await b.ev("return window.__duel.tick()?.t")) === t1 && /Tạm dừng/.test(await b.text()), "tạm dừng mà trận vẫn chạy");
      await b.press("p");
      // giáp mặt rồi thì hô Xung Phong: nút đổi, mất một lượt; câu trả lời của máy chủ lúc chốt hiệp bị mất thì gửi lại được
      await until(b, "window.__duel.tick()?.call.met && window.__duel.tick().call.ready", 40000, "giáp mặt");
      const calls = await b.ev("return window.__duel.tick().call.left");
      await tap(b, "duel-charge");
      await until(b, `window.__duel.tick()?.call.left === ${calls - 1}`, 5000, "mất một lượt Hiệu Lệnh");
      await shot(b, "5b-xung-phong");
      await b.ev(`const f = window.fetch; window.fetch = async (u, o) => { if (String(u).endsWith("/round")) { await f(u, o); window.fetch = f; throw new TypeError("mất mạng"); } return f(u, o); }; return 1`);
      await tap(b, "duel-skip");
      await until(b, has("duel-resend"), 15000, "báo mất mạng lúc chốt hiệp");
      await tap(b, "duel-resend");
      await until(b, has("duel-next"), 10000, "kết quả hiệp 1");
      expect((await b.ev(`return ${has("duel-tale")}.innerText`)).length > 20, "kết quả hiệp không nói vì sao");
      await shot(b, "6-ket-qua-hiep");
      await tap(b, "duel-next");
      expect((await duel(b, "state")).round === 2, "không sang hiệp 2");
      const m = await prisma.duelMatch.findUnique({ where: { id: await duel(b, "match") } });
      expect(m.round === 2, `máy chủ ở hiệp ${m.round}`);
    });

    await step("Mở câu hỏi rồi tải lại trang: vào thẳng trận, đúng hiệp; ra quân thì được nhắc còn câu chưa trả lời", async () => {
      const id = await duel(b, "match");
      await tap(b, "duel-ask");
      await until(b, has("phao-dai-stem"), 15000, "câu hỏi");
      const stem = await b.ev(`return ${has("phao-dai-stem")}.innerText`);
      await b.goto("/games/phao-dai?dau=1", /Hiệp/);
      await phase(b, "prep", 60000);
      expect((await duel(b, "match")) === id && (await duel(b, "state")).round === 2, "không vào lại đúng trận");
      await tap(b, "duel-hint");
      await tap(b, "duel-send");
      await until(b, has("duel-ask-sure"), 5000, "hỏi lại trước khi ra quân");
      await b.press("Escape");
      await tap(b, "duel-ask");
      await until(b, has("phao-dai-stem"), 15000, "câu hỏi làm tiếp");
      expect((await b.ev(`return ${has("phao-dai-stem")}.innerText`)) === stem, "tải lại trang thì đổi câu khác");
      await tapOn(b, '[data-option="1"]');
      await until(b, has("phao-dai-verdict"), 15000, "kết quả câu hỏi");
      await b.click(/^Về trận$/);
    });

    await step("Tải lại trang giữa lúc giao tranh: hiệp được chốt luôn, không đánh lại được; máy chủ sang hiệp 3", async () => {
      await tap(b, "duel-hint");
      await tap(b, "duel-send");
      await phase(b, "fight");
      const id = await duel(b, "match");
      expect((await prisma.duelMatch.findUnique({ where: { id } })).round === 2, "chưa diễn xong mà máy chủ đã sang hiệp");
      await b.goto("/games/phao-dai?dau=1", /Hiệp/);
      await until(b, has("duel-next"), 60000, "kết quả hiệp vừa khoá");
      expect((await prisma.duelMatch.findUnique({ where: { id } })).round === 3, "máy chủ chưa sang hiệp 3");
      await tap(b, "duel-next");
      expect((await duel(b, "state")).round === 3 && (await duel(b, "phase")) === "prep", "không chơi tiếp được");
    });

    await step("Đánh hết trận với nhà máy → tổng kết: sao, Tinh Thạch tách ba phần khớp với kho, câu khen", async () => {
      const before = (await home(lan.id)).stone;
      await finish(b);
      await sleep(1200);
      const t = await b.ev(`return ${has("duel-end")}.innerText`);
      for (const s of ["Lấy từ kho đối phương", "câu trả lời đúng", "Câu đúng:", "Về sảnh", "Đánh tiếp"]) expect(t.includes(s), `tổng kết thiếu "${s}"`);
      const got = Number((await b.ev(`return ${has("duel-reward")}.innerText`)).replace(/\D/g, ""));
      expect((await home(lan.id)).stone - before === got, `kho tăng ${(await home(lan.id)).stone - before}, màn báo ${got}`);
      expect((await b.ev(`return ${has("duel-praise")}.innerText`)).length > 20, "thiếu câu khen");
      await fits(b, "tổng kết");
      await shot(b, "7-tong-ket");
      await tap(b, "duel-to-lobby");
      await until(b, `${has("duel-lobby")} && /Trại Rừng Xanh/.test(${has("duel-lobby")}.innerText)`, 10000, "về sảnh");
    });

    await step("Công nhà bạn khi đang có khiên: hỏi lại; diễn trọn một hiệp ×4, máu cuối khớp máy chủ; thắng thì lấy được Tinh Thạch", async () => {
      await prisma.duelHome.update({ where: { userId: lan.id }, data: { castle: 5, army: 5, shieldUntil: new Date(Date.now() + 3600_000) } });
      await prisma.duelHome.update({ where: { userId: nam.id }, data: { stone: 600, defense: ["wolf", "wolf", "wolf"], towers: [] } });
      await openLobby(b);
      const foe = (await home(nam.id)).id;
      await tapOn(b, `[data-attack="${foe}"]`);
      await until(b, has("duel-ask-sure"), 5000, "hỏi lại vì đang có khiên");
      await tap(b, "duel-sure-yes");
      await phase(b, "prep");
      expect((await home(lan.id)).shieldUntil === null, "đi công bạn mà khiên vẫn còn");
      await tap(b, "duel-hint");
      await tap(b, "duel-send");
      await phase(b, "fight");
      await tap(b, "duel-speed");
      await tap(b, "duel-speed");
      let last = null;
      for (const t0 = Date.now(); Date.now() - t0 < 90000 && (await duel(b, "phase")) === "fight"; await sleep(60)) last = (await b.ev("return window.__duel.tick()")) ?? last;
      const s = await duel(b, "state");
      expect((await duel(b, "phase")) === "round", "diễn xong mà không sang kết quả hiệp");
      // lần đọc cuối có thể sớm hơn lúc hết hiệp một nhịp: chỉ cần không lệch quá vài đòn
      expect(last && Math.abs(last.core[1] - s.sides[1].core) < 25 && Math.abs(last.core[0] - s.sides[0].core) < 25, `cảnh ${JSON.stringify(last?.core)}, máy chủ ${s.sides.map((x) => x.core)}`);
      await tap(b, "duel-next");
      await finish(b);
      await sleep(1200);
      await shot(b, "8-cong-ban");
      const m = await prisma.duelMatch.findFirst({ where: { attacker: { userId: lan.id }, defender: { userId: nam.id }, status: "DONE" } });
      expect(m && m.stars >= 1 && m.loot > 0, JSON.stringify(m && { stars: m.stars, loot: m.loot }));
      expect((await home(nam.id)).stone === 600 - m.loot, "kho bạn không khớp");
      await tap(b, "duel-to-lobby");
      await until(b, `document.querySelector('[data-foe="${foe}"]')?.dataset.blocked === "true"`, 10000, "nhà vừa công bị chặn công lại");
    });

    await step("Không lỗi JS trên trang", async () => expect(!b.errors.length, b.errors.join(" | ")));
  } finally {
    await b.close();
  }

  await step("Bạn bị công: menu có chấm báo; vào sảnh thấy Lúc em vắng nhà, Phục thù; tắt hiện tên thì bạn thấy Lâu đài giấu tên", async () => {
    const n = await openBrowser({ baseUrl: BASE_URL, token: nam.token, width: 390, height: 844 });
    try {
      await n.goto("/games/phao-dai", /Vào trận/);
      await n.ev(`localStorage.setItem("phao-dai:duel-intro", "1"); localStorage.setItem("phao-dai:settings", JSON.stringify({ muted: true, quality: "low" })); return 1`);
      await n.goto("/games/phao-dai", /Vào trận/);
      await until(n, has("phao-dai-duel-news"), 15000, "chấm báo ở menu");
      await tap(n, "phao-dai-duel");
      await until(n, has("duel-away"), 60000, "Lúc em vắng nhà");
      const t = await n.ev(`return ${has("duel-away")}.innerText`);
      expect(t.includes(lan.name), `không thấy tên người công: ${t}`);
      expect(!/thua|kém|yếu|thất bại/i.test(t), `lời lẽ chê: ${t}`);
      await sleep(1500);
      await shot(n, "9-vang-nha");
      await tap(n, "duel-away-ok");
      expect(/Phục thù/.test(await n.text()), "không có nút Phục thù");
      await tap(n, "duel-diary");
      await tap(n, "duel-show-name");
      await sleep(800);
      expect((await home(nam.id)).showName === false, "máy chủ chưa tắt hiện tên");
      await n.press("Escape");
      await n.goto("/games/phao-dai", /Vào trận/);
      await sleep(1500);
      expect(!(await n.ev(`return !!${has("phao-dai-duel-news")}`)), "đã xem mà chấm báo vẫn còn");
      expect(!n.errors.length, n.errors.join(" | "));
    } finally {
      await n.close();
    }
  });

  await prisma.duelHome.update({ where: { userId: lan.id }, data: { castle: 2, army: 1, seenAt: new Date() } });
  for (const [w, h] of [[390, 844], [844, 390], [1366, 768]])
    await step(`Cỡ ${w}×${h}: menu, sảnh, nhà (ba thẻ), chuẩn bị, kết quả hiệp không tràn, không chồng nút; Xuất quân thấy ngay`, async () => {
      const m = await openBrowser({ baseUrl: BASE_URL, token: lan.token, width: w, height: h });
      try {
        await m.goto("/games/phao-dai", /Vào trận/);
        await m.ev(`localStorage.setItem("phao-dai:duel-intro", "1"); localStorage.setItem("phao-dai:settings", JSON.stringify({ muted: true, quality: "low" })); return 1`);
        const go = await m.ev(`return [${has("phao-dai-duel")}, [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === "Vào trận")].map((x) => x.getBoundingClientRect().bottom)`);
        expect(go.every((y) => y <= h), `nút ở menu phải cuộn mới thấy: ${go}`);
        await openLobby(m);
        await fits(m, "sảnh");
        await tap(m, "duel-edit");
        for (const tab of ["towers", "levels", "guard"]) {
          await tapOn(m, `[data-tab="${tab}"]`);
          await fits(m, `nhà, thẻ ${tab}`);
        }
        await tap(m, "duel-home-back");
        await tapOn(m, '[data-attack="bot:normal"]');
        await phase(m, "prep");
        await tap(m, "duel-hint");
        await fits(m, "chuẩn bị");
        await shot(m, `10-chuan-bi-${w}`);
        await tap(m, "duel-send");
        await phase(m, "fight");
        await fits(m, "giao tranh");
        await tap(m, "duel-skip");
        await until(m, has("duel-next"), 10000, "kết quả hiệp");
        await fits(m, "kết quả hiệp");
        await tap(m, "duel-next");
        await tap(m, "duel-quit");
        await tap(m, "duel-quit-yes");
        await phase(m, "lobby");
        expect(!m.errors.length, m.errors.join(" | "));
      } finally {
        await m.close();
      }
    });

  await step("Chưa đăng nhập → API đối kháng trả 401", async () => {
    expect((await fetch(`${BASE_URL}/api/phao-dai/duel`)).status === 401, "GET không phải 401");
    expect((await fetch(`${BASE_URL}/api/phao-dai/duel/start`, { method: "POST", body: "{}" })).status === 401, "POST không phải 401");
  });
} finally {
  await cleanup();
  await prisma.$disconnect();
}
console.log(`\nẢnh: ${SHOTS}`);
if (failed) {
  console.log(`\n${failed} bước lỗi`);
  process.exit(1);
}
