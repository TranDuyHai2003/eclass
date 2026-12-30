"use client";

import { useEffect, useRef } from "react";
import styles from "./Login.module.css";

export default function EveningScene() {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const svg = ref.current;
    const panel = svg?.nextElementSibling;
    if (!svg || !(panel instanceof HTMLElement)) return;
    let last = "";
    const resize = () => {
      const key = [
        svg.clientWidth,
        svg.clientHeight,
        panel.offsetTop,
        panel.offsetHeight,
      ].join("/");
      if (key === last) return;
      last = key;
      draw(svg, panel);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(svg);
    observer.observe(panel);
    resize();
    return () => observer.disconnect();
  }, []);
  return (
    <svg
      ref={ref}
      aria-hidden="true"
      className={styles.scene}
      preserveAspectRatio="none"
    />
  );
}

// Only fixed illustration primitives and numeric viewport measurements enter this SVG.
function draw(S: SVGSVGElement, panel: HTMLElement) {
  const W = S.clientWidth,
    H = S.clientHeight,
    m = W < 890;
  if (!W || !H) return;
  S.setAttribute("viewBox", "0 0 " + W + " " + H);
  const room = panel.offsetTop,
    art = Math.min(1, room / 137);
  let seed = 6645;
  const R = () =>
      (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296,
    pick = (a: string[]) => a[Math.floor(R() * a.length)];
  let out = "";
  const add = (t: string) => (out += t),
    rect = (x: number, y: number, w: number, h: number, f: string, a = "") =>
      add(
        `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}" ${a}/>`,
      ),
    circle = (x: number, y: number, r: number, f: string, a = "") =>
      add(`<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" ${a}/>`),
    path = (d: string, f = "none", a = "") =>
      add(`<path d="${d}" fill="${f}" ${a}/>`),
    line = (d: string, c: string, w = 1, op = 1, more = "") =>
      path(
        d,
        "none",
        `stroke="${c}" stroke-width="${w}" opacity="${op}" ${more}`,
      ),
    g = (x: number, y: number, k = 1, a = "") =>
      add(`<g transform="translate(${x} ${y}) scale(${k})" ${a}>`),
    end = () => add("</g>");
  add(`<defs>
<linearGradient id="sky" x2="0" y2="1"><stop stop-color="#0b1548"/><stop offset=".32" stop-color="#1c3792"/><stop offset=".54" stop-color="#6265c1"/><stop offset=".69" stop-color="#f198bf"/><stop offset=".79" stop-color="#ffce92"/><stop offset="1" stop-color="#645691"/></linearGradient>
<linearGradient id="glass" x2="0" y2="1"><stop stop-color="#ffb35e"/><stop offset=".65" stop-color="#ffeb9f"/><stop offset="1" stop-color="#ff9d53"/></linearGradient>
<linearGradient id="roof" x2=".2" y2="1"><stop stop-color="#4d569d"/><stop offset="1" stop-color="#192f6b"/></linearGradient>
<linearGradient id="cloud" x2=".05" y2="1"><stop stop-color="#fda4bb"/><stop offset=".2" stop-color="#c184cf"/><stop offset="1" stop-color="#5051ac"/></linearGradient>
<radialGradient id="halo"><stop stop-color="#ffe2a7" stop-opacity=".7"/><stop offset=".34" stop-color="#ffc77d" stop-opacity=".16"/><stop offset="1" stop-color="#fffcc8" stop-opacity="0"/></radialGradient>
<radialGradient id="mist"><stop stop-color="#638dff" stop-opacity=".68"/><stop offset="1" stop-color="#1f56fc" stop-opacity="0"/></radialGradient>
<pattern id="grid" width="13" height="13" patternUnits="userSpaceOnUse" patternTransform="rotate(-20)"><path d="M0 13V0H13" fill="none" stroke="#699edb" stroke-width=".9" opacity=".5"/></pattern>
</defs>`);
  rect(0, 0, W, H, "url(#sky)");
  circle(W * 0.24, H * 0.35, W * 0.48, "url(#mist)");
  circle(W * 0.87, H * 0.4, W * 0.36, "url(#mist)");
  function gleam(x: number, y: number, r: number, c = "#fff6ce") {
    circle(x, y, 4 * r, "url(#halo)");
    g(x, y, r / 10);
    path("M0 -14Q1 -1 10 0Q1 1 0 14Q-1 1 -10 0Q-1 -1 0 -14", c);
    end();
  }
  if (!m) {
    let stars = 901;
    const rnd = () =>
      (stars = (Math.imul(1664525, stars) + 1013904223) >>> 0) / 4294967296;
    for (let j = 0; j < 970; j++) {
      const px = rnd() * W,
        py =
          H * (0.56 - (0.68 * px) / W + (rnd() + rnd() + rnd() - 1.5) * 0.127);
      circle(
        px,
        py,
        0.22 + 0.6 * rnd(),
        "#d8e8ff",
        `opacity="${0.04 + 0.38 * rnd()}"`,
      );
    }
  }
  for (let i = 0; i < Math.min(1800, (W * H) / 1960); i++)
    circle(
      R() * W,
      R() * H * 0.63,
      0.35 + R() ** 3 * 1.22,
      pick(["#c2e1ff", "#fff4dc", "#ffffff"]),
      `opacity="${0.25 + 0.71 * R()}"`,
    );
  for (let i = 0; i < W / (m ? 150 : 85); i++)
    gleam(R() * W, R() * H * 0.49, 2 + R() * 3.5);
  for (const [x, y, size] of [
    [0.088, 0.185, 0.78],
    [0.266, 0.14, 0.56],
    [0.709, 0.452, 0.74],
    [0.93, 0.12, 0.75],
  ]) {
    if (m) break;
    g(x * W, y * H, size * Math.min(W / 1440, H / 836));
    path("M0 0 L153 -66 L6 -1Z", "#cceaff", 'opacity=".47"');
    gleam(2, 0, 3.4);
    end();
  }
  function cloud(x: number, y: number, k: number, o: number) {
    g(x, y, k, `opacity="${o}"`);
    path(
      "M-240 43Q-237 -29 -181 -28C-166 -55 -105 -56 -99 -8C-71 -17 -47 -6 -39 11Q-3 0 12 23Q39 22 52 35Q96 35 155 42Q-12 59 -240 43",
      "url(#cloud)",
    );
    path(
      "M-240 43Q-203 4 -152 20Q-129 11 -111 21Q-49 15 -38 36L108 43Q-77 62 -240 43Z",
      "#5354ae",
    );
    path(
      "M-165 -39Q-116 -57 -99 -8Q-113 -32 -165 -39M-84 -10Q-51 -10 -39 11Q-50 -3 -84 -10M-20 9Q4 7 12 23Q3 14 -20 9",
      "#ffd2bc",
    );
    end();
  }
  const sy = H / 836,
    s = Math.min(W / 1440, sy),
    u = m ? Math.min(W / 390, 1.25) : s;
  g(0, 0);
  add(`<g transform="scale(${W / 1440} ${sy})">`);
  cloud(24, 397, 1.37, 0.55);
  cloud(207, 520, 0.91, 0.54);
  cloud(1494, 420, 1.21, 0.62);
  cloud(42, 515, 1.7, 0.82);
  cloud(1347, 558, 1.58, 0.68);
  cloud(1500, 510, 1, 0.85);
  if (!m) {
    path(
      "M0 577Q76 562 162 570T362 547T536 554L655 836H0Z",
      "#5a509d",
      'opacity=".49"',
    );
    path(
      "M0 603Q110 604 217 581T396 612T550 570L920 836H0Z",
      "#514890",
      'opacity=".62"',
    );
    path(
      "M600 750Q742 680 1090 574L1142 580L1230 551L1380 593L1440 569V836H600Z",
      "#725ca7",
      'opacity=".46"',
    );
  }

  for (let i = 0; i < 65; i++) {
    const x = R() * 1440,
      y = 392 + R() * 248;
    path(
      `M${x} ${y}l${30 + R() * 152} -4l-34 4Z`,
      "#ffccc6",
      `opacity="${0.05 + 0.28 * R()}"`,
    );
  }
  end();
  end();
  // The paper glider and its looping contrail.
  g(
    m ? W * 0.264 : W * 0.156,
    m ? room * 0.48 : H * 0.325,
    m ? Math.min(0.46 * u, 0.51 * art) : 1.05 * s,
  );
  line(
    "M-373 102C-254 177 -103 126 -137 77C-170 41 -210 110 -142 111Q-93 112 -32 59",
    "#fdf5cf",
    2.5,
    0.9,
    'stroke-dasharray="6 9" stroke-linecap="round"',
  );
  g(0, 0);
  path("M-103 -5L110 -78L-15 22Z", "#fffdf0");
  path("M-103 -5L110 -78L-15 22Z", "url(#grid)");
  path("M-15 22L110 -78L-27 71Z", "#82aeff");
  path("M-27 71L9 38L110 -78Z", "#38539c");
  path("M-6 30L110 -78L54 66Z", "#ffce57");
  path("M-6 30L110 -78L54 66Z", "url(#grid)");
  path("M-6 30L110 -78L13 41Z", "#e39332", 'opacity=".56"');
  line("M-6 30L110 -78L54 66", "#fff0b4", 1.5);
  line("M-15 22L-27 71", "#dae9ff", 1.8);

  line("M-6 30L110 -78L-103 -5", "#fff8dc", 2);
  end();
  gleam(-106, -61, 7);
  gleam(90, 44, 5);
  end();
  // Moonlight
  g(
    m ? W * 0.762 : W * 0.835,
    m ? room * 0.48 : H * 0.264,
    m ? Math.min(0.5 * u, 0.55 * art) : 1.08 * s,
  );
  circle(0, 0, 174, "url(#halo)");
  circle(-9, 7, 98, "url(#halo)");
  path("M-10 -52A53 53 0 1 0 51 15A46 46 0 0 1 -10 -52", "#ffebac");
  gleam(21, -20, 9);
  gleam(48, -47, 4);
  gleam(-80, 31, 4);
  gleam(100, 53, 6);
  end();
  // Distant roofs and windows
  const ground = m ? H - 47 : H * 0.829;
  for (let layer = 0; layer < 3; layer++) {
    let x = -8;
    while (x < W) {
      const w = (13 + R() * 32) * (m ? 0.55 : 1),
        h = (14 + R() ** 1.9 * (layer === 0 ? 110 : 78)) * (m ? 0.62 : sy),
        y = ground - h + layer * (m ? 10 : 26) * sy;
      const c = pick(
        [
          ["#a673ad", "#a97eb9"],
          ["#6360a7", "#6966ae"],
          ["#343f88", "#3c428d"],
        ][layer],
      );
      rect(x, y, w, Math.max(0, H - y + 4), c);
      rect(x + w * 0.17, y - 6, w * 0.54, 6, c);
      if (R() < 0.32) rect(x + w * 0.5, y - 19, 1, 20, c);
      for (let a = x + 4; a < x + w - 5; a += 7)
        for (let b = y + 6; b < ground + layer * 23; b += 10)
          if (R() < 0.32)
            rect(
              a,
              b,
              3.5,
              4,
              pick(["#ffde97", "#ffb880", "#ffc99a", "#a2acff"]),
              `opacity="${0.35 + R() * 0.6}"`,
            );
      x += w - 1;
    }
  }
  function school() {
    const dark = "#0b1945",
      wall = "#293b79";
    rect(-40, 140, 526, 216, wall);
    for (let j = 0; j < 2; j++) {
      const y = 169 + j * 85;
      for (let i = 0; i < 9; i++) {
        const x = i * 56 - 17;
        rect(x - 3, y - 4, 42, 55, dark);
        rect(x, y, 36, 48, R() < 0.68 ? "url(#glass)" : "#435996");
        line(`M${x} ${y + 30}l25 -30h8l-33 41Z`, "#fff2db", 1, 0.26);
        rect(x + 16, y, 3, 48, wall);
        rect(x, y + 14, 36, 3, wall);
        for (let z = 0; z < 4; z++)
          rect(
            x + R() * 28,
            y + 41 - R() * 6,
            7,
            10,
            "#58385c",
            'opacity=".7"',
          );
      }
      rect(-20, y + 46, 510, 23, "#17295e");
      rect(-20, y + 44, 510, 3, "#6871af");
    }
    path("M-70 128L-35 83H455L511 137L495 145H-70Z", "url(#roof)");
    line("M-40 82H455L511 137", "#ffa881", 3);
    rect(-40, 132, 540, 13, dark);
    for (let i = 0; i < 36; i++)
      line("M" + (i * 14 - 20) + " 86l16 44", "#151e56", 1, 0.48);
    rect(82, 52, 108, 305, "#1d3069");
    rect(97, 52, 84, 279, "#384b86");
    path("M72 58L137 4L201 58Z", "#111e50");
    path("M86 54L137 15L191 54Z", "#485a9c");
    line("M70 55L137 1L204 55", "#ffb77f", 4);
    rect(77, 54, 118, 7, dark);
    rect(136, -35, 2, 39, "#1e2c63");
    path("M138 -34q24 -11 53 -1l-15 7 12 10q-19 -8 -50 0", "#ffbe57");
    add(
      '<text x="147" y="-23" font-size="17" font-style="italic" font-weight="700" fill="#783c2d">π</text>',
    );
    circle(137, 100, 66, "url(#halo)");
    circle(137, 100, 33, dark);
    circle(137, 100, 28, "#ffdd8d");
    circle(137, 100, 52, "url(#halo)");
    for (let a = 0; a < 12; a++) {
      const t = (a * Math.PI) / 6;
      circle(137 + 24 * Math.cos(t), 100 + 24 * Math.sin(t), 1.35, dark);
    }
    line("M137 79V100L124 108", dark, 3, 1, 'stroke-linecap="round"');
    circle(137, 100, 3, dark);
    for (let i = 0; i < 3; i++) {
      const x = 105 + i * 24;
      path(`M${x} 228v-61a8 8 0 0 1 16 0v61Z`, "url(#glass)");
      rect(x + 7, 162, 2, 67, wall);
    }
    rect(82, 237, 108, 6, dark);
    line("M83 228v-165M190 228v-165", "#7485b6", 2, 0.5);
    for (const x of [19, 216, 383]) {
      circle(x, 148, 39, "url(#halo)");
      rect(x - 5, 146, 10, 6, "#ffe599", 'rx="2"');
    }
  }

  // Railway on the arched viaduct behind the school
  const clearance = H - room - panel.offsetHeight;
  const trackScale = m ? Math.min(W / 765, 0.71) : s;
  const railY = H - (m ? 67 * u : 222 * s),
    L = W / trackScale;
  g(0, railY, trackScale);
  path("M-20 76H3500V270H-20Z", "#1a2855");
  for (let j = 0; j < Math.ceil((L + 91) / 151); j++) {
    const xx = j * 151 - 58;
    path(`M${xx} 250V172a62 62 0 0 1 124 0v78Z`, "#414887");
    path(`M${xx} 250V180a62 62 0 0 1 124 0v70Z`, "#272f6b");
    line(`M${xx - 4} 226V175a66 66 0 0 1 132 0v51`, "#48538d", 2);
    rect(xx + 129, 99, 16, 155, "#141f4b");
    rect(xx + 125, 101, 24, 6, "#545f9d");
  }
  rect(-30, 77, 3500, 15, "#384f8b");
  rect(-30, 84, 3500, 4, "#816ca4");
  for (let i = 0; i < (m ? 10 : Math.ceil(L / 128) + 1); i++) {
    const x = i * 128 - 61;
    rect(x, 2, 123, 64, "#1a2056", 'rx="13"');
    rect(x, 5, 123, 50, "#f5b981", 'rx="9"');
    rect(x, 9, 123, 43, "#d6d9ff", 'rx="6"');
    rect(x, 38, 123, 13, "#e76257");
    rect(x, 50, 123, 7, "#823958");
    rect(x + 14, 56, 88, 12, "#0a1743");
    for (let j = 0; j < 6; j++) {
      const a = x + 8 + 22 * j;
      rect(a, 14, 18, 22, "#314378", 'rx="3"');
      rect(a + 2, 16, 14, 17, "url(#glass)", 'rx="2"');
      if (R() < 0.54) {
        circle(a + 10, 27, 3.5, "#674365");
        rect(a + 5, 30, 9, 5, "#674365");
      }
    }
  }
  rect(0, 69, 3500, 7, "#081737");
  for (let i = 0; i < (L + 48) / 22; i++) rect(22 * i, 53, 2, 24, "#141d4a");
  rect(0, 53, 3500, 2, "#142154");

  for (const x of [89, 354]) {
    rect(x, -121, 5, 198, "#1c2a5d");
    line(`M${x - 19} -96h71m-49 31l32 -31`, "#1c2a5d", 4);
  }
  for (const ht of [-95, -80]) {
    let wire = `M-182 ${ht}`;
    for (let x = 89; x < L + 280; x += 265)
      wire += `Q${x - 132} ${ht + 26} ${x} ${ht}`;
    line(wire, "#243166", 1.7);
  }
  end();
  if (m) {
    const k = Math.min(u, (clearance - 5) / 121);
    g(W - 124 * k, H - 106 * k, 0.355 * k);
    school();
    end();
  } else {
    g(W - 461 * s, H - 335 * s, s);
    school();
    end();
  }
  // Silhouettes of leafy trees
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < W / 28; i++) {
      const x = i * 28 + R() * 9,
        h =
          (m ? 10 : 51) *
          (1 + Math.cos((x / W) * 6.28) * 0.52) *
          (0.62 + R() * 0.83) *
          (j ? 0.58 : 1),
        y = H - h;
      const color = j ? "#081334" : "#12204c";
      rect(x - 19, y + 6, 42, Math.max(0, h - 6), color);
      for (let n = 0; n < 14; n++)
        circle(x + R() * 52 - 26, y + R() * 18, 4 + R() * 13, color);
    }

  S.innerHTML = out;
}
