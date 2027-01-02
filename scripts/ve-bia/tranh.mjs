/**
 * Tranh bìa khoá học (640×360), cùng thế giới với trang đăng nhập (app/login/EveningScene.tsx).
 * Mặt cầu đường sắt luôn ở y = DECK và chạy hết bề ngang: đặt bốn bìa cạnh nhau thì cầu, đồi nối liền
 * thành một toàn cảnh từ bình minh (lớp 10) tới đêm sao (lớp 12 nâng cao).
 */
export const H = 360, DECK = 236;
let W = 640;
const rng = (s) => () => (s = (Math.imul(1664525, s) + 1013904223) >>> 0) / 4294967296;
const f = (n) => +n.toFixed(1), DEG = Math.PI / 180;
const rect = (x, y, w, h, c, a = "") => `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="${c}" ${a}/>`;
const circ = (x, y, r, c, a = "") => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${c}" ${a}/>`;
const path = (d, c = "none", a = "") => `<path d="${d}" fill="${c}" ${a}/>`;
const line = (d, c, w = 1, o = 1, a = "") => path(d, "none", `stroke="${c}" stroke-width="${w}" opacity="${o}" ${a}`);
const g = (x, y, k, body, a = "") => `<g transform="translate(${f(x)} ${f(y)}) scale(${k})" ${a}>${body}</g>`;
const lin = (id, stops, a = 'x2="0" y2="1"') => `<linearGradient id="${id}" ${a}>${stops.map(([c, o, p]) => `<stop offset="${o}" stop-color="${c}"${p != null ? ` stop-opacity="${p}"` : ""}/>`).join("")}</linearGradient>`;
const halo = (id, c) => `<radialGradient id="${id}"><stop stop-color="${c}" stop-opacity=".85"/><stop offset=".35" stop-color="${c}" stop-opacity=".28"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`;
const gleam = (x, y, r, c = "#fff6ce") => circ(x, y, 4 * r, "url(#halo)", 'opacity=".55"') + g(x, y, r / 10, path("M0 -14Q1 -1 10 0Q1 1 0 14Q-1 1 -10 0Q-1 -1 0 -14", c));

function stars(n, hMax, seed) {
  const r = rng(seed);
  let o = "";
  for (let i = 0; i < n; i++) o += circ(r() * W, r() * hMax, 0.45 + r() ** 3 * 1.5, r() < 0.5 ? "#fff4dc" : "#d5e6ff", `opacity="${f(0.3 + r() * 0.7)}"`);
  return o;
}
/** Mây bồng, sáng ở mép về phía nguồn sáng */
function cloud(x, y, k, top, base, rim, o = 1) {
  return g(x, y, k,
    path("M-110 30C-108 8 -84 2 -70 8C-66 -22 -26 -30 -8 -8C6 -22 38 -18 44 4C62 -6 88 2 92 20C104 20 112 25 114 30Z", top) +
    path("M-110 30C-92 18 -76 22 -64 24C-46 12 -30 14 -18 22C2 10 22 16 32 24C52 14 76 18 92 26L114 30Z", base) +
    path("M-70 8C-66 -22 -26 -30 -8 -8C-26 -22 -54 -16 -70 8M-8 -8C6 -22 38 -18 44 4C32 -10 8 -12 -8 -8M44 4C62 -6 88 2 92 20C80 6 62 2 44 4", rim),
    `opacity="${o}"`);
}
const streaks = (n, y0, y1, c, seed) => { const r = rng(seed); let o = ""; for (let i = 0; i < n; i++) { const x = r() * W, y = y0 + r() * (y1 - y0), l = 26 + r() * 90; o += path(`M${f(x)} ${f(y)}l${f(l)} -2l-${f(l * 0.3)} 2.6Z`, c, `opacity="${f(0.15 + r() * 0.4)}"`); } return o; };

function plane() {
  return line("M-330 92C-250 150 -150 116 -168 74C-188 36 -230 92 -172 100Q-100 108 -34 60", "#fffdf0", 3, 0.9, 'stroke-dasharray="7 10" stroke-linecap="round"') +
    path("M-103 -5L110 -78L-15 22Z", "#fffdf0") + path("M-103 -5L110 -78L-15 22Z", "url(#grid)") +
    path("M-15 22L110 -78L-27 71Z", "#82aeff") + path("M-27 71L9 38L110 -78Z", "#4562b4") +
    path("M-6 30L110 -78L54 66Z", "#ffce57") + path("M-6 30L110 -78L54 66Z", "url(#grid)") + path("M-6 30L110 -78L13 41Z", "#e39332", 'opacity=".56"') +
    line("M-6 30L110 -78L-103 -5", "#fff8dc", 2);
}
const moon = () => circ(0, 0, 150, "url(#halo)", 'opacity=".7"') + path("M-10 -52A53 53 0 1 0 51 15A46 46 0 0 1 -10 -52", "#ffebac");

/** Phố xa: hai lớp nhà */
function town(colors, win, seed) {
  const r = rng(seed);
  let o = "";
  colors.forEach((c, k) => {
    let x = -6;
    while (x < W) {
      const w = 12 + r() * 24, h = 10 + r() ** 2 * (k ? 34 : 58), y = DECK - 2 - h + k * 6;
      o += rect(x, y, w, h + 12, c) + (r() < 0.3 ? rect(x + w / 2, y - 11, 1, 12, c) : "") + rect(x + w * 0.2, y - 4, w * 0.5, 5, c);
      if (win) for (let a = x + 4; a < x + w - 4; a += 6) for (let b = y + 5; b < DECK - 6; b += 8) if (r() < 0.32) o += rect(a, b, 2.8, 3.4, win, `opacity="${f(0.4 + r() * 0.55)}"`);
      x += w - 1;
    }
  });
  return o;
}
/** Cầu vòm: chu kỳ 80 px, 640 = 8 nhịp nên nối khít hai bên */
function viaduct(c, foot = H) {
  let o = rect(0, DECK + 6, W, foot, c.wall);
  for (let i = 0; i <= W / 80; i++) {
    const x = i * 80 - 40;
    o += path(`M${x + 9} ${foot}V${DECK + 62}a31 31 0 0 1 62 0V${foot}Z`, c.arch) + path(`M${x + 13} ${foot}V${DECK + 65}a27 27 0 0 1 54 0V${foot}Z`, c.deep);
    o += rect(x - 5, DECK + 18, 10, foot, c.pier) + rect(x - 8, DECK + 18, 16, 4, c.edge);
  }
  return o + rect(0, DECK, W, 10, c.deck) + rect(0, DECK + 6, W, 2.5, c.edge);
}
function rail(c) {
  let o = rect(0, DECK - 3, W, 3.5, c) + rect(0, DECK - 13, W, 1.6, c);
  for (let x = 4; x < W; x += 16) o += rect(x, DECK - 13, 1.5, 12, c);
  return o;
}
function poles(c, xs) {
  let o = "";
  for (const x of xs) o += rect(x, DECK - 88, 3.6, 88, c) + line(`M${x - 13} ${DECK - 70}h44m-30 20l18 -20`, c, 2.6);
  for (const d of [-69, -60]) {
    let more = "";
    for (let x = 740; x < W; x += 320) more += `Q${x + 80} ${DECK + d + 14} ${x + 160} ${DECK + d}T${x + 320} ${DECK + d}`;
    o += line(`M-60 ${DECK + d}Q20 ${DECK + d + 14} 100 ${DECK + d}T260 ${DECK + d}Q340 ${DECK + d + 14} 420 ${DECK + d}Q500 ${DECK + d + 14} 580 ${DECK + d}T740 ${DECK + d}${more}`, c, 1.1, 0.75);
  }
  return o;
}
function train(x0, n) {
  const r = rng(77);
  let o = "";
  for (let i = 0; i < n; i++) {
    const x = x0 + i * 122, first = i === 0;
    const body = (y, h, c) => first ? path(`M${x + 24} ${y}H${x + 119}V${y + h}H${x + 2}Q${x + 2} ${y + h * 0.4} ${x + 24} ${y}Z`, c) : rect(x, y, 119, h, c, 'rx="4"');
    o += body(DECK - 47, 45, "#1a2056") + body(DECK - 45, 40, "#dfe2ff");
    o += rect(first ? x + 3 : x, DECK - 19, first ? 116 : 119, 9, "#ee6a5c") + rect(first ? x + 2 : x, DECK - 10, first ? 117 : 119, 4, "#8d3d5c");
    if (first) o += path(`M${x + 9} ${DECK - 24}Q${x + 12} ${DECK - 36} ${x + 25} ${DECK - 39}H${x + 31}V${DECK - 24}Z`, "#314378") + circ(x + 9, DECK - 14, 3, "#fff3bf");
    for (let j = first ? 2 : 0; j < 6; j++) {
      const a = x + 6 + j * 18.6;
      o += rect(a, DECK - 40, 15, 17, "#314378", 'rx="2.5"') + rect(a + 1.6, DECK - 38.4, 11.8, 13.8, "url(#glass)", 'rx="1.6"');
      if (r() < 0.6) o += circ(a + 7.5, DECK - 30, 2.7, "#674365") + rect(a + 3.6, DECK - 27.6, 7.8, 3, "#674365");
    }
    o += rect(x + 14, DECK - 6, 88, 5, "#0a1743");
  }
  return o;
}
/** Bụi cây trước cầu; hai mép cao bằng nhau để nối bìa */
function bushes(c1, c2, seed) {
  const r = rng(seed);
  let o = "";
  [[c1, 20], [c2, 11]].forEach(([c, h0]) => {
    for (let x = -10; x < W + 14; x += 17) {
      const h = h0 * (0.75 + r() * 0.5), y = H - h;
      o += rect(x - 12, y + 5, 30, h, c);
      for (let n = 0; n < 6; n++) o += circ(x + r() * 26 - 13, y + r() * 9, 3 + r() * 7, c);
    }
  });
  return o;
}
function school() {
  const dark = "#0b1945", wall = "#2f4287", r = rng(9);
  let o = rect(-40, 140, 526, 216, wall);
  for (let j = 0; j < 2; j++) {
    const y = 169 + j * 85;
    for (let i = 0; i < 9; i++) {
      const x = i * 56 - 17;
      o += rect(x - 3, y - 4, 42, 55, dark) + rect(x, y, 36, 48, r() < 0.72 ? "url(#glass)" : "#4a62a8") + line(`M${x} ${y + 30}l25 -30h8l-33 41Z`, "#fff2db", 1, 0.26) + rect(x + 16, y, 3, 48, wall) + rect(x, y + 14, 36, 3, wall);
    }
    o += rect(-40, y + 46, 526, 23, "#1c2d68") + rect(-40, y + 44, 526, 3, "#6871af");
  }
  o += path("M-70 128L-35 83H455L511 137L495 145H-70Z", "url(#roof)") + line("M-40 82H455L511 137", "#ffa881", 4) + rect(-40, 132, 540, 13, dark);
  o += rect(82, 52, 108, 305, "#1d3069") + rect(97, 52, 84, 279, "#42579f") + path("M72 58L137 4L201 58Z", "#111e50") + path("M86 54L137 15L191 54Z", "#5167b0") + line("M70 55L137 1L204 55", "#ffb77f", 5) + rect(77, 54, 118, 7, dark);
  o += flag(136, 4, 1.25) + circ(137, 100, 70, "url(#halo)") + circ(137, 100, 34, dark) + circ(137, 100, 29, "#ffe19a");
  for (let a = 0; a < 12; a++) o += circ(137 + 24 * Math.cos((a * Math.PI) / 6), 100 + 24 * Math.sin((a * Math.PI) / 6), 1.8, dark);
  o += line("M137 79V100L124 108", dark, 4, 1, 'stroke-linecap="round"');
  for (let i = 0; i < 3; i++) o += path(`M${105 + i * 24} 228v-61a8 8 0 0 1 16 0v61Z`, "url(#glass)");
  for (const x of [19, 216, 383]) o += circ(x, 148, 40, "url(#halo)") + rect(x - 6, 146, 12, 7, "#ffe599", 'rx="2"');
  return o;
}
const flag = (x, y, k) => g(x, y, k, rect(-1, -44, 2.4, 46, "#e9ecff") + path("M1 -43q22 -11 50 -1l-14 8 11 11q-18 -8 -47 1Z", "#ffbe57") + `<text x="9" y="-29" font-size="16" font-style="italic" font-weight="700" fill="#783c2d" font-family="Georgia,serif">π</text>`);

/** Vòm đài thiên văn: khe mở xoay góc al, ống kính ngẩng góc phi; len = 0 thì không có ống kính */
function dome(R, al, w, phi, len) {
  const ro = Math.sqrt(R * R - w * w), id = `dm${R}`, left = [], right = [];
  const at = (u, a) => `${f(u * Math.cos(al) + ro * Math.cos(a) * Math.sin(al))} ${f(-ro * Math.sin(a))}`;
  for (let d = 3; d <= 96; d += 3) { left.push(at(-w, d * DEG)); right.push(at(w, d * DEG)); }
  const slit = `M${[...left, ...right.reverse()].join("L")}Z`, half = `M${-R} 0A${R} ${R} 0 0 1 ${R} 0Z`;
  const ribs = [-62, -36, -8, 20, 46, 70].map((d) => line(`M0 ${-R}A${f(R * Math.abs(Math.sin(d * DEG)))} ${R} 0 0 ${d < 0 ? 0 : 1} ${f(R * Math.sin(d * DEG))} 0`, "#6a5cc0", f(R / 60), 0.45)).join("");
  let o = `<clipPath id="${id}"><path d="${half}"/></clipPath>` + path(half, "url(#dome)") +
    `<g clip-path="url(#${id})">${ribs}${path(`M${f(R * 0.35)} ${-R}A${f(R * 0.9)} ${R} 0 0 1 ${f(R * 0.62)} 2H${R}V${-R}Z`, "#3c2f92", 'opacity=".38"')}</g>` +
    path(slit, "url(#slit)", `stroke="#f4efff" stroke-width="${f(R / 22)}" stroke-linejoin="round"`);
  if (!len) return o;
  // Ống kính chỉ hiện trong khe và phía ngoài vòm
  const sx = Math.sin(al) * Math.cos(phi), sy = -Math.sin(phi), L = Math.hypot(sx, sy), t0 = R * 0.55 * L, t1 = R * len * L, h = R * 0.13;
  const tube = (c, k0, k1) => path(`M${f(t0)} ${f(-h * 0.8 * k0)}L${f(t1)} ${f(-h * 1.15 * k0)}V${f(h * 1.15 * k1)}L${f(t0)} ${f(h * 0.8 * k1)}Z`, c);
  return o + `<clipPath id="${id}t"><path d="${slit}"/><path clip-rule="evenodd" d="M${-3 * R} ${-3 * R}H${3 * R}V${R}H${-3 * R}Z${half}"/></clipPath><g clip-path="url(#${id}t)"><g transform="rotate(${f(Math.atan2(sy, sx) / DEG)})">` +
    tube("#5b49b0", 1, 1) + tube("#352a80", 1, -0.13) + rect(t1 - h * 0.5, -h * 1.5, h * 1.3, h * 3, "#ffce57", `rx="${f(h * 0.35)}"`) + "</g></g>";
}
/** Đài thiên văn: thân giữa có vòm lớn, cánh nhà bên trái, tháp nhỏ bên phải; y = 0 là mặt đất */
function observatory() {
  const win = (x, y, w, h) => path(`M${f(x - 1.6)} ${y + h + 1}V${y + w / 2}a${w / 2 + 1.6} ${w / 2 + 1.6} 0 0 1 ${w + 3.2} 0V${y + h + 1}Z`, "#2a2070") + path(`M${x} ${y + h}V${y + w / 2}a${w / 2} ${w / 2} 0 0 1 ${w} 0V${y + h}Z`, "url(#glass)");
  return rect(-142, -46, 92, 60, "#4a3b9c") + rect(-148, -52, 100, 8, "#8f7edb") + rect(-148, -45, 100, 3, "#2d2376") + [-135, -116, -97, -78].map((x) => win(x, -34, 9, 18)).join("") +
    rect(64, -50, 62, 64, "#3d3089") + rect(60, -56, 70, 7, "#8f7edb") + rect(60, -49.5, 70, 3, "#2d2376") + g(95, -56, 1, dome(27, 0.1, 4, 0, 0)) + [77, 98].map((x) => win(x, -36, 10, 18)).join("") +
    rect(-62, -78, 124, 92, "url(#drum)") + rect(-62, -78, 124, 5, "#2d2376", 'opacity=".6"') + [-46, -21, 11, 36].map((x) => win(x, -58, 11, 26)).join("") +
    rect(-72, -86, 144, 9, "#a695ea") + rect(-72, -79, 144, 3, "#2d2376") + rect(-60, -93, 120, 8, "#5f50b4") + g(0, -93, 1, dome(60, -44 * DEG, 13, 42 * DEG, 1.62));
}
const cypress = (x, y, k, c) => path(`M${x} ${f(y - 44 * k)}C${f(x + 9 * k)} ${f(y - 26 * k)} ${f(x + 9 * k)} ${f(y - 6 * k)} ${f(x + 5 * k)} ${y + 4}H${f(x - 5 * k)}C${f(x - 9 * k)} ${f(y - 6 * k)} ${f(x - 9 * k)} ${f(y - 26 * k)} ${x} ${f(y - 44 * k)}Z`, c);
const fullMoon = (x, y, r) => circ(x, y, r * 2.3, "url(#halo)", 'opacity=".6"') + circ(x, y, r, "url(#moon)") + [[-0.52, -0.12, 0.13], [-0.3, -0.52, 0.08], [-0.66, 0.24, 0.07], [0.1, -0.72, 0.1]].map(([a, b, c]) => circ(x + a * r, y + b * r, c * r, "#f2cf9a", 'opacity=".5"')).join("");
/** Màu riêng của bìa nâng cao */
const obsDefs = `<defs>${lin("dome", [["#f3efff", 0], ["#c5b9f6", 0.45], ["#8f80dc", 1]], 'x1="0" y1="0" x2="1" y2=".9"')}${lin("drum", [["#7c6bd0", 0], ["#54449f", 0.55], ["#3a2d86", 1]], 'x2="1" y2="0"')}${lin("slit", [["#20175f", 0], ["#4a2f86", 0.55], ["#ffb35e", 1]])}${lin("moon", [["#fff8dc", 0], ["#ffe2ab", 1]], 'x2=".5" y2="1"')}</defs>`;
const comet = (x, y, k) => g(x, y, k, path("M0 0L150 -62L5 -2Z", "#e4ddff", 'opacity=".7"') + gleam(2, 0, 4));

const defs = (sky, glow) => `<defs>${lin("sky", sky)}${lin("glass", [["#ffb35e", 0], ["#ffeb9f", 0.65], ["#ff9d53", 1]])}${lin("roof", [["#5a64b0", 0], ["#223a7c", 1]], 'x2=".2" y2="1"')}${halo("halo", "#ffdf9e")}${halo("glow", glow)}${lin("che", [["#0b1445", 0, 0], ["#0b1445", 1, 0.55]])}<pattern id="grid" width="13" height="13" patternUnits="userSpaceOnUse" patternTransform="rotate(-20)"><path d="M0 13V0H13" fill="none" stroke="#699edb" stroke-width=".9" opacity=".5"/></pattern></defs>`;
/** Đồi hai mép đều ở y = 206 và 220 để bìa kế bên khớp vào */
const hills = (a, b) => path(`M0 206C90 178 170 190 260 200S470 168 560 190Q610 200 640 206V${H}H0Z`, a) + path(`M0 220C110 200 210 226 330 212S540 196 640 220V${H}H0Z`, b);
const frame = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${body}${rect(0, 200, W, 160, "url(#che)")}</svg>`;

export const scenes = {
  "hanh-trinh": () => frame(
    defs([["#0b1954", 0], ["#3657bf", 0.32], ["#9475ce", 0.5], ["#ffb690", 0.68]], "#ffdbac") +
    rect(0, 0, W, H, "url(#sky)") + stars(190, 170, 31) +
    circ(436, 85, 121, "url(#glow)", 'opacity=".35"') + g(436, 85, 0.72, moon()) +
    comet(295, 62, 0.55) + gleam(60, 56, 4) + gleam(543, 44, 4) + gleam(346, 124, 3) +
    cloud(76, 166, 0.92, "#bd8cd8", "#625bb2", "#ffe0bf") +
    cloud(577, 152, 1, "#bc8cd9", "#6657ad", "#ffd7ae") +
    hills("#8766ae", "#594d99") + town(["#645498", "#3c407e"], "#ffd995", 46) +
    g(467, 97, 0.45, school()) +
    viaduct({ wall: "#1c2a64", arch: "#3d4a92", deep: "#18235a", pier: "#141d4c", edge: "#5a69b4", deck: "#334184" }) +
    train(30, 3) + rail("#101944") + poles("#162250", [121, 381]) +
    bushes("#111d50", "#081134", 3) + g(187, 100, 0.64, plane())
  ),
  "lop-10": () => frame(defs([["#3f7bf0", 0], ["#86b2ff", 0.3], ["#ffe1c4", 0.56], ["#ffd08f", 0.68]], "#fff0b8") + rect(0, 0, W, H, "url(#sky)") +
    circ(520, 196, 230, "url(#glow)") + circ(520, 188, 40, "#fff3c4") +
    cloud(120, 66, 0.72, "#ffffff", "#d3e2ff", "#fff5e2", 0.92) + cloud(566, 62, 0.62, "#ffffff", "#ffe2cf", "#fffaf0", 0.9) + cloud(292, 156, 0.5, "#fff1e4", "#ffd5c0", "#fff", 0.85) + streaks(12, 150, 196, "#fff6dd", 4) +
    hills("#a9b9f0", "#7f9ae6") + town(["#8ea6ea", "#6d8bdc"], null, 21) + viaduct({ wall: "#4366c4", arch: "#6f90e6", deep: "#3658b5", pier: "#3a5cba", edge: "#a9bffa", deck: "#5f82dd" }) + rail("#3a5cba") +
    g(420, 122, 0.92, plane()) + bushes("#2b4da6", "#1e3a88", 5)),
  "lop-11": () => frame(defs([["#2f3f9f", 0], ["#6a62c4", 0.26], ["#ee8fb4", 0.5], ["#ffc48c", 0.66]], "#ffe0a0") + rect(0, 0, W, H, "url(#sky)") + stars(40, 90, 11) +
    circ(452, 196, 210, "url(#glow)") + circ(452, 184, 46, "#ffe9b0") +
    cloud(110, 74, 0.85, "#c98ad4", "#7a62bd", "#ffc6c0", 0.9) + cloud(560, 78, 0.95, "#d58fcf", "#8065bd", "#ffd0bd", 0.95) + cloud(318, 46, 0.5, "#a883d6", "#6f5fba", "#f5b3c8", 0.8) + streaks(26, 104, 190, "#ffe0c8", 14) + gleam(250, 78, 3.4) +
    hills("#a070b8", "#6f5cae") + town(["#8d68b4", "#54509f"], "#ffd79a", 33) + viaduct({ wall: "#2a3478", arch: "#5058a4", deep: "#242c6c", pier: "#1c2560", edge: "#8d7cc4", deck: "#44519c" }) +
    train(292, 3) + rail("#161e52") + poles("#1f2a63", [240, 505]) + bushes("#182257", "#0e1642", 9)),
  "lop-12": () => frame(defs([["#0b1548", 0], ["#1f3f9f", 0.36], ["#6468c8", 0.58], ["#c98ac6", 0.7]], "#7d9dff") + rect(0, 0, W, H, "url(#sky)") + circ(300, 130, 260, "url(#glow)", 'opacity=".45"') + stars(170, 190, 23) +
    gleam(70, 118, 3) + gleam(205, 52, 4.4) + gleam(360, 126, 2.6) + gleam(612, 44, 3.4) + g(300, 88, 0.74, moon()) +
    cloud(90, 172, 0.8, "#7c74c8", "#4c56ac", "#b9a2e2", 0.75) + cloud(585, 116, 0.8, "#6f6cc2", "#424ea6", "#a99be0", 0.7) +
    hills("#4a529f", "#38458f") + town(["#4b559f", "#33417f"], "#ffd995", 45) + g(410, 58, 0.58, school()) + viaduct({ wall: "#1c2a64", arch: "#3d4a92", deep: "#18235a", pier: "#141d4c", edge: "#5a69b4", deck: "#334184" }) + rail("#101944") +
    bushes("#111d50", "#081134", 3)),
  "lop-12-nang-cao": () => frame(defs([["#120e48", 0], ["#38289a", 0.24], ["#7a4cc2", 0.4], ["#e07fb8", 0.51], ["#ffb99a", 0.58]], "#c9a2ff") + obsDefs + rect(0, 0, W, H, "url(#sky)") + stars(150, 150, 41) +
    gleam(74, 66, 4.4) + gleam(196, 104, 3) + gleam(604, 70, 3.6) + gleam(292, 48, 2.8) + fullMoon(432, 112, 84) +
    cloud(120, 150, 0.72, "#a67bd6", "#6a52b8", "#ffc9c4", 0.9) + cloud(600, 140, 0.62, "#a67bd6", "#6a52b8", "#ffc9c4", 0.85) + streaks(14, 150, 196, "#ffe0d0", 9) +
    hills("#8f5cb4", "#64479f") + town(["#7350ae", "#4d3a93"], "#ffd79a", 57) +
    path("M270 246C330 238 350 218 400 214H560C600 216 620 226 660 232V250H270Z", "#33277c") +
    cypress(322, 234, 0.7, "#261c66") + cypress(338, 228, 0.95, "#2c2172") + cypress(610, 222, 1, "#2c2172") + cypress(626, 226, 0.72, "#261c66") + g(478, 218, 0.98, observatory()) +
    viaduct({ wall: "#241b60", arch: "#4b3c9a", deep: "#1d1752", pier: "#181147", edge: "#8a70cf", deck: "#43358f" }) + rail("#150e3e") + bushes("#170f44", "#0c0830", 17)),
  "luyen-thi": () => frame(defs([["#2456d8", 0], ["#5f8df6", 0.3], ["#ffd9a0", 0.56], ["#ffb765", 0.72]], "#fff0b0") + rect(0, 0, W, H, "url(#sky)") + circ(470, 170, 260, "url(#glow)") + circ(470, 128, 50, "#fff3c0") +
    cloud(120, 80, 0.8, "#fff", "#ffe0c4", "#fff", 0.9) + cloud(300, 130, 0.5, "#fff1dc", "#ffd3a8", "#fff", 0.85) + cloud(598, 80, 0.7, "#fff", "#ffe0c4", "#fff", 0.9) + streaks(16, 140, 196, "#fff6dd", 8) +
    hills("#c39ac0", "#8f80c8") + path(`M280 ${DECK + 8}L400 160L430 166L480 96L528 150L552 146L640 206V${DECK + 8}Z`, "#4a5cba") + path("M480 96L528 150L510 156L492 142L478 158L462 144L446 146Z", "#fff6ea") + path(`M480 96L640 206V${DECK + 8}H540Z`, "#3346a0", 'opacity=".55"') +
    line(`M330 ${DECK}Q380 206 420 200T452 176T470 150T479 108`, "#ffe9a8", 3.6, 1, 'stroke-dasharray=".1 9" stroke-linecap="round"') + flag(480, 98, 1.15) +
    town(["#7f86d4", "#5b6cc4"], null, 63) + viaduct({ wall: "#3a55b4", arch: "#6480da", deep: "#3049a4", pier: "#334daa", edge: "#a5b6f4", deck: "#5470cc" }) + rail("#2f479f") + bushes("#26418f", "#1a3176", 27)),
};

/** Phong cảnh xa ở chân trang Khóa học: 1920×360, một màu xanh nhạt, nền trong suốt */
export function landscape() {
  W = 1920;
  const c = { a: "#dfe6fb", b: "#cfdaf8", c: "#bccbf3", d: "#a9bbec", e: "#8fa5e2" };
  const r = rng(5);
  let trees = "";
  for (let x = -10; x < W + 20; x += 17) {
    const h = 26 + 14 * Math.sin(x / 210) + r() * 12;
    trees += rect(x - 12, H - h + 5, 32, h, c.d);
    for (let n = 0; n < 6; n++) trees += circ(x + r() * 26 - 13, H - h + r() * 9, 3 + r() * 8, c.d);
  }
  let cars = "";
  for (let i = 0; i < 5; i++) {
    const x = 560 + i * 122;
    cars += i ? rect(x, DECK - 45, 119, 42, "#f7f9ff", 'rx="4"') : path(`M${x + 24} ${DECK - 45}H${x + 119}V${DECK - 3}H${x + 2}Q${x + 2} ${DECK - 28} ${x + 24} ${DECK - 45}Z`, "#f7f9ff");
    cars += rect(x + (i ? 0 : 3), DECK - 17, i ? 119 : 116, 6, "#f3b6b0");
    for (let j = i ? 0 : 2; j < 6; j++) cars += rect(x + 6 + j * 18.6, DECK - 38, 15, 15, j % 3 ? "#ffe6ad" : c.c, 'rx="2.5"');
  }
  let bridge = rect(0, DECK, W, 10, c.c) + rect(0, DECK + 10, W, 14, c.b);
  for (let i = 0; i <= W / 80; i++) {
    const x = i * 80 - 40;
    bridge += path(`M${x - 5} ${DECK + 20}H${x + 85}V${H}H${x + 71}V${DECK + 62}a31 31 0 0 0 -62 0V${H}H${x - 5}Z`, c.b) + rect(x - 8, DECK + 18, 16, 4, c.d);
  }
  const hill = path(`M0 214C260 150 520 190 800 200S1400 130 1920 190V${H}H0Z`, c.a) + path(`M0 236C300 200 620 236 980 214S1600 190 1920 230V${H}H0Z`, "#d6dffa");
  const sch = `<g opacity="1">${rect(-40, 140, 526, 154, c.c)}${path("M-70 134L-35 83H455L511 134Z", c.d)}${rect(82, 52, 108, 242, c.d)}${path("M66 56L137 2L206 56Z", c.e)}${circ(137, 100, 30, "#fff1c9")}${line("M137 80V100L124 108", c.e, 5)}${[0, 1].map((j) => [...Array(9)].map((_, i) => (i === 2 || i === 3 ? "" : rect(i * 56 - 17, 169 + j * 85, 34, j ? 40 : 46, (i + j) % 3 ? "#ffecbf" : c.b))).join("")).join("")}${[0, 1, 2].map((i) => path(`M${105 + i * 24} 228v-61a8 8 0 0 1 16 0v61Z`, "#ffecbf")).join("")}${rect(135.5, -40, 3, 44, c.e)}${path("M138 -39q22 -11 50 -1l-14 8 11 11q-18 -8 -47 1Z", "#ffd68c")}</g>`;
  const t = town([c.a, c.b], null, 71);
  const body = hill + t + g(1480, 60, 0.6, sch) + bridge + cars + rect(0, DECK - 12, W, 1.6, c.d) + trees;
  W = 640;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 ${H}" width="1920" height="${H}">${body}</svg>`;
}
/** Máy bay giấy có vệt bay, đặt ở góc phải đầu trang */
export const glider = () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-345 -90 470 220" width="470" height="220"><defs><pattern id="grid" width="13" height="13" patternUnits="userSpaceOnUse" patternTransform="rotate(-20)"><path d="M0 13V0H13" fill="none" stroke="#699edb" stroke-width=".9" opacity=".5"/></pattern></defs>${plane().replaceAll('stroke="#fffdf0"', 'stroke="#8fa5e2"')}${line("M-103 -5L-15 22L110 -78Z", "#b9c8f3", 1.4)}</svg>`;

/**
 * Tranh đầu trang chủ học sinh: phần trời thêm phía trên (top âm) để đặt chữ, sao chỉ rải ở chỗ không có chữ.
 * Ảnh rộng neo góc phải dưới nên khung hẹp vẫn thấy trường và trăng.
 */
function homeScene(w, top, o) {
  W = w;
  const h = 290 - top;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 ${top} ${w} ${h}" width="${w}" height="${h}">` +
    defs([["#0d1a57", 0], ["#2c4db8", 0.34], ["#7b6fcf", 0.52], ["#f3a69c", 0.66]], "#ffdbac") +
    rect(0, top, w, 1 - top, "#0d1a57") + rect(0, 0, w, H, "url(#sky)") +
    `<g transform="translate(${o.star[0]} ${o.star[1]}) scale(${o.star[2]} 1)">${stars(o.star[3], o.star[4], 31)}</g>` +
    g(o.moon[0], o.moon[1], o.moon[2], moon()) + o.gleam.map(([x, y, r]) => gleam(x, y, r)).join("") +
    o.cloud.map(([x, y, k]) => cloud(x, y, k, "#a583d6", "#5c59b2", "#ffd9c0", 0.9)).join("") +
    `<g transform="scale(${w / 640} 1)">${hills("#7b63ad", "#4f4a96")}</g>` + town(["#5a5099", "#39407f"], "#ffd995", 46) +
    g(o.school[0], DECK - 197 * o.school[1], o.school[1], school()) +
    viaduct({ wall: "#1c2a64", arch: "#3d4a92", deep: "#18235a", pier: "#141d4c", edge: "#5a69b4", deck: "#334184" }) +
    train(o.train[0], o.train[1]) + rail("#101944") + poles("#162250", o.poles) + "</svg>";
  W = 640;
  return svg;
}
export const homeScenes = {
  "trang-chu": () => homeScene(1280, -64, { star: [1010, -60, 0.34, 95, 220], moon: [1152, 28, 0.8], school: [1070, 0.62], train: [90, 6], poles: [190, 430, 670, 950], gleam: [[1045, -20, 4], [1025, 72, 3], [1245, 100, 3]], cloud: [[1000, 150, 0.7], [1250, 120, 0.7], [330, 140, 0.75]] }),
  "trang-chu-doc": () => homeScene(370, -200, { star: [0, 85, 0.58, 40, 70], moon: [62, 122, 0.42], school: [238, 0.5], train: [-160, 3], poles: [60, 215], gleam: [[150, 106, 3], [345, 96, 3]], cloud: [[70, 150, 0.6], [330, 120, 0.55]] }),
};

/**
 * Con phố chạng vạng quanh Tiệm quà ở đầu trang chủ học sinh. Cửa tiệm (public/shop-art/tiem-qua.svg) là lớp riêng đứng lên vỉa hè,
 * nên ở đây chỉ vẽ trời, nhà xa, cây, đèn; tàu và trường nhỏ, nằm phía xa. 1 đơn vị = 1px, ground: mép vỉa hè.
 */
/** Dải mây mỏng trên trời chạng vạng: [x, y, dài, độ rõ] */
const wisp = ([x, y, l, a]) => `<g fill="#b79be8" opacity="${a}">` + rect(x, y, l, 7, "#b79be8", 'rx="3.5"') + rect(x + l * 0.2, y - 8, l * 0.5, 9, "#b79be8", 'rx="4.5"') + rect(x + l * 0.34, y + 6, l * 0.52, 6, "#b79be8", 'rx="3"') + "</g>";
/** Vỉa hè: bó vỉa, gạch lát phối cảnh, vệt đèn hắt xuống từ cửa tiệm và cột đèn */
function street(w, h, G, o) {
  const H = h - G;
  let s = rect(0, G, w, H, "#4a4193") + `<clipPath id="via"><rect x="0" y="${G}" width="${w}" height="${H}"/></clipPath><g clip-path="url(#via)">`;
  for (const y of [15, 34]) s += rect(0, G + y, w, 1.6, "#5f55ae");
  for (let i = -30; i <= 30; i++) { const x = o.shop + i * 74; if (x < -200 || x > w + 200) continue; const d = (x - o.shop) * 0.16; s += `<path d="M${f(x)} ${G}L${f(x + d)} ${h}" stroke="#5f55ae" stroke-width="1.6"/>`; }
  s += `<ellipse cx="${o.shop}" cy="${G + 4}" rx="215" ry="50" fill="url(#warm)"/>` + o.lamp.map((x) => `<ellipse cx="${x}" cy="${G + 4}" rx="58" ry="15" fill="url(#warm)" opacity=".7"/>`).join("");
  return s + "</g>" + rect(0, G, w, 4, "#8d7ed2");
}
function streetScene(w, h, o) {
  W = w;
  const G = o.ground, r = rng(o.seed);
  let sky = "", town = "";
  for (let i = 0; i < o.star[3]; i++) { const x = o.star[0] + r() * (w - o.star[0]), y = o.star[1] + r() * o.star[2]; sky += circ(x, y, [0.8, 1, 1.4][Math.floor(r() * 3)], "#fff", 'opacity=".7"'); } // sao chỉ rải ở chỗ không có chữ
  for (let x = -10; x < w; ) {
    const a = 34 + r() * 28, b = 44 + r() * 62;
    town += rect(x, G - b, a, b, "#5a54a8");
    for (let i = 0; i < Math.floor(a / 14); i++) for (let j = 0; j < Math.floor(b / 20); j++) if (r() < 0.36) town += rect(x + 7 + i * 13, G - b + 10 + j * 18, 5, 8, "#ffd98a", 'rx="1" opacity=".7"');
    x += a - 4 + r() * 12;
  }
  const tree = ([x, k]) => rect(x - 3 * k, G - 40 * k, 6 * k, 40 * k, "#6b3f4f") + circ(x, G - 58 * k, 24 * k, "#2f7f78") + circ(x - 15 * k, G - 44 * k, 17 * k, "#2a716f") + circ(x + 16 * k, G - 45 * k, 18 * k, "#38918a");
  // Bóng đổ dưới gốc cây, xe đạp dựng cạnh cột đèn, ghế đá: phố có người ở và có chiều sâu
  const shade = (x, rx) => `<ellipse cx="${x}" cy="${G + 5}" rx="${rx}" ry="5" fill="#2f2870" opacity=".5"/>`;
  const wheel = (x) => `<circle cx="${x}" cy="${G - 11}" r="11" fill="none" stroke="#2a2558" stroke-width="2.4"/>` + circ(x, G - 11, 2, "#2a2558");
  const bike = (x) => shade(x + 16, 30) + wheel(x) + wheel(x + 33) + `<path d="M${x} ${G - 11}L${x + 9} ${G - 29}H${x + 26}L${x + 14} ${G - 11}ZM${x + 14} ${G - 11}L${x + 8} ${G - 33}M${x + 33} ${G - 11}L${x + 25} ${G - 36}h-6" fill="none" stroke="#ef6a5a" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>` + rect(x + 2, G - 36, 12, 3.6, "#2a2558", 'rx="1.8"') + rect(x + 27, G - 35, 13, 10, "#d9a25a", 'rx="2"');
  const bench = (x) => shade(x + 27, 34) + rect(x + 6, G - 14, 4, 14, "#2a2558") + rect(x + 44, G - 14, 4, 14, "#2a2558") + rect(x, G - 17, 54, 5, "#b9742f", 'rx="2"') + rect(x, G - 31, 54, 5, "#b9742f", 'rx="2"') + rect(x, G - 24, 54, 4, "#9c5f25", 'rx="2"');
  const lamp = (x) => circ(x, G - 94, 26, "url(#warm)") + rect(x - 2, G - 92, 4, 92, "#2a2558") + rect(x - 8, G - 104, 16, 18, "#ffe7a8", 'rx="5"') + rect(x - 10, G - 108, 20, 5, "#2a2558", 'rx="2"');
  // Tàu xa: cầu và đoàn tàu thu nhỏ, chân cầu chạm mặt phố
  const k = 0.42;
  W = 860 / k; // cầu chạy tới sau trường
  const far = o.train && `<g transform="translate(0 ${f(G - 52 - DECK * k)}) scale(${k})" filter="url(#haze)">` + viaduct({ wall: "#4d479d", arch: "#6a62bb", deep: "#433d8d", pier: "#443e90", edge: "#7d74cc", deck: "#5f57b1" }, DECK + 52 / k) + train(o.train / k, 5) + rail("#38337c") + "</g>";
  W = w;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">` +
    defs([["#2b2a78", 0], ["#6a55b8", 0.55], ["#f0a08c", 1]], "#ffdbac") + `<defs><filter id="haze"><feFlood flood-color="#6a5cc0" flood-opacity=".22"/><feComposite in2="SourceAlpha" operator="in" result="m"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="m"/></feMerge></filter><radialGradient id="warm"><stop stop-color="#ffdf94" stop-opacity=".75"/><stop offset="1" stop-color="#ffdf94" stop-opacity="0"/></radialGradient></defs>` +
    rect(0, 0, w, G, "url(#sky)") + sky + (o.cloud || []).map(wisp).join("") + g(o.moon[0], o.moon[1], o.moon[2], moon()) + town + (far || "") +
    (o.school ? g(o.school[0], G - 357 * o.school[1], o.school[1], school(), 'filter="url(#haze)"') : "") +
    `<ellipse cx="${o.shop}" cy="${G - 60}" rx="260" ry="130" fill="url(#warm)"/>` + o.tree.map(tree).join("") + o.lamp.map(lamp).join("") +
    street(w, h, G, o) + o.tree.map(([x, k]) => shade(x, 24 * k)).join("") + (o.bike ? bike(o.bike) : "") + (o.bench ? bench(o.bench) : "") + "</svg>";
  W = 640;
  return svg;
}
export const streetScenes = {
  "pho": () => streetScene(1400, 420, { ground: 360, seed: 12, shop: 1170, cloud: [[800, 172, 130, 0.26], [905, 60, 96, 0.22]], star: [800, 8, 170, 34], moon: [1318, 70, 0.5], train: 400, school: [800, 0.32], tree: [[60, 1.1], [345, 0.95], [748, 0.9], [1372, 1.15]], lamp: [190, 690, 985], bike: 706, bench: 606 }),
  "pho-doc": () => streetScene(800, 760, { ground: 700, seed: 5, shop: 400, star: [0, 440, 80, 16], moon: [529, 482, 0.34], tree: [[90, 1.1], [660, 1], [225, 1], [578, 1.1]], lamp: [160, 720] }),
};
