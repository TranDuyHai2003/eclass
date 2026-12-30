type Gap = { start: number; end: number };
export type Piece = { x: number; y: number; width: number; height: number; gaps?: Gap[]; basis?: number };

export function printedTopic(text: string) {
  return /^(?:Biết|Hiểu|Vận dụng(?: cao)?)\s*\|\s*(.+)$/iu.exec(text.trim())?.[1];
}

/** Match only explicit, unique printed labels. Some worksheets mark hard items with a star. */
export function paperTopics(pages: string[][]) {
  const titles: Record<string, string> = {};
  const seen = new Set<string>();
  for (const words of pages) words.forEach((word, i) => {
    if (!/^Câu \d+$/.test(word)) return;
    const tag = words[i + 1] === "⋆" ? i + 2 : i + 1;
    let topic = printedTopic(words[tag] ?? "");
    if (topic === "Luyện tập" || topic === "Ví dụ mẫu") {
      const start = tag + (/^(Sở |Cụm trường |Trường )/.test(words[tag + 1]) ? 2 : 1);
      const lead = words.slice(start, start + 5).join(" ").match(/^[\p{L}\p{M}]+(?:\s+[\p{L}\p{M}]+){3,4}(?=\s|$|[,.])/u);
      if (lead) topic = lead[0] + "…";
    }
    if (seen.has(word)) delete titles[word];
    else if (topic) titles[word] = topic;
    seen.add(word);
  });
  return titles;
}

/** Only wrap a tagged, two-line stem above four separate choices. The PDF
 * gives the body start, but accept a cut only in a full-height white gutter. */
export function wrapStem(image: Pick<ImageData, "width" | "data">, pieces: Piece[], bodyX: number) {
  const [stem, answers] = pieces;
  if (!bodyX || pieces.length !== 2 || answers.gaps?.length !== 3) return pieces;
  const { width: w, data } = image;
  const rows = new Uint32Array(stem.height), cols = new Uint32Array(w);
  for (let y = 0; y < stem.height; y++) {
    for (let x = stem.x; x < stem.x + stem.width; x++) {
      const p = ((stem.y + y) * w + x) * 4;
      if (data[p] + data[p+1] + data[p+2] === 765) continue;
      rows[y] = x + 1;
      cols[x]++;
    }
  }
  const lines = runs(rows, w * .003);
  if (lines.length !== 2 || lines.some(l => l.end - l.start > w * .03)) return pieces;
  const words = runs(cols, w * .004);
  const first = words.findIndex(g => Math.abs(g.start - bodyX) < w * .003);
  if (first < 1 || words[first].start - words[first - 1].end < w * .007) return pieces;
  const start = words[first].start, end = stem.x + stem.width;
  const middle = (start + end) / 2;
  // Do not strand a short symbol (in particular a minus sign) on either side.
  const split = words.filter((g, i) => i > first && Math.abs(g.start - middle) < w * .05 &&
    g.end - g.start >= w * .02 && words[i - 1].end - words[i - 1].start >= w * .02)
    .sort((a, b) => Math.abs(a.start - middle) - Math.abs(b.start - middle))[0];
  if (!split) return pieces;
  const top = { y: stem.y, height: lines[0].end };
  const tail = lines[1].start;
  const result: Piece[] = [
    { ...top, x: start, width: split.start - start },
    { ...top, x: split.start, width: end - split.start },
    { x: stem.x, y: stem.y + tail, width: Math.max(...rows.subarray(tail)) - stem.x, height: stem.height - tail },
  ];
  const [a, b, c] = answers.gaps;
  const third = b.end + choicePadding(w);
  result.push({ ...answers, width: b.start - answers.x, gaps: [a] },
    { ...answers, x: third, width: answers.x + answers.width - third, gaps: [c] });
  const basis = Math.max(...result.map(pieceWidth));
  return basis < stem.width * .65 ? result.map(p => ({ ...p, basis })) : pieces;
}

const choicePadding = (width: number) => Math.ceil(width * .055);

export function pieceWidth(piece: Piece) {
  return strips(piece).reduce((sum, span) => sum + span.width, 0);
}

/** Intervals are half-open. Only bridge small gaps, never discard short runs. */
function runs(counts: Uint32Array, bridge = 0) {
  const ranges: { start: number; end: number }[] = [];
  for (let i = 0; i < counts.length; i++) {
    if (!counts[i]) continue;
    const last = ranges[ranges.length - 1];
    if (last && i - last.end <= bridge) last.end = i + 1;
    else ranges.push({ start: i, end: i + 1 });
  }
  return ranges;
}

/** White PDF background. Even a single off-white pixel belongs to one piece. */
export function questionPieces({ data, width: w, height: h }: Pick<ImageData, "data" | "width" | "height">, trimmedWorkspace = false): Piece[] {
  const rows = new Uint32Array(h);
  const ink = (i: number) => data[i] !== 255 || data[i + 1] !== 255 || data[i + 2] !== 255;
  for (let i = 0, y = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) if (ink(i)) rows[y]++;
  }
  const bands = runs(rows, w * 0.016);
  if (!bands.length || bands.length > 12) return [];
  const pieces: Piece[] = [];
  for (const { start: y, end } of bands) {
    const cols = new Uint32Array(w);
    for (let r = y; r < end; r++) {
      for (let x = 0; x < w; x++) if (ink(4 * (r * w + x))) cols[x]++;
    }
    const groups = runs(cols, w * 0.018);
    const x = groups[0].start, right = groups[groups.length - 1].end;
    const whole: Piece = { x, y, width: right - x, height: end - y };
    // The blue left border of “Bài làm” can start just above its text cut.
    // Ignore only its clipped tip below four choices in the mobile preview.
    if (trimmedWorkspace && h - end <= 1 && whole.height <= 3 && whole.width >= 2 * whole.height && whole.width <= w * 0.008 &&
        pieces.at(-1)?.gaps?.length === 3 && Math.abs(x - pieces[0].x) <= 2) {
      // Rasterizers round the two edges independently. Keep any mixed or dark ink.
      let blue = false, other = false;
      for (let r = y; r < end; r++) {
        for (let c = x; c < right; c++) {
          const p = 4 * (r * w + c);
          if (!ink(p)) continue;
          const red = data[p], green = data[p + 1], b = data[p + 2];
          if (b < 200 || b < green || green < red) other = true;
          if (red < 80 && green < 140 && b > 200) blue = true;
        }
      }
      if (blue && !other) continue;
    }
    // Keep four evenly spaced choices on one baseline. Shorten only empty gutters.
    if (groups.length === 4 && whole.height < w * 0.04 && whole.width > w * 0.6) {
      const step = (groups[3].start - x) / 3;
      const keep = choicePadding(w);
      if (groups.every((g, i) => Math.abs(g.start - x - i * step) < w * 0.015 &&
          (!i || g.start - groups[i - 1].end > keep))) {
        whole.gaps = groups.slice(1).map((g, i) => ({ start: groups[i].end, end: g.start - keep }));
      }
    }
    // A gutter alone is common in answer rows, tables and equations.
    if (groups.length !== 2 || whole.height < w * 0.09 ||
        groups[0].end - x < w * 0.36 || right - groups[1].start < w * 0.13 ||
        right - groups[1].start > w * 0.42) {
      pieces.push(whole);
      continue;
    }
    const left = new Uint32Array(whole.height), figure = new Uint32Array(whole.height);
    for (let r = 0; r < whole.height; r++) {
      for (let c = groups[1].start; c < right; c++) {
        if (ink(4 * ((y + r) * w + c))) figure[r]++;
      }
      left[r] = rows[y + r] - figure[r];
    }
    // Several lines of prose beside a tall uninterrupted drawing.
    const lines = runs(left, w * 0.002);
    const drawing = runs(figure).some((a) => a.end - a.start >= w * 0.08);
    if (!drawing || lines.filter((a) => a.end - a.start >= w * 0.008).length < 3) {
      pieces.push(whole);
      continue;
    }
    for (const [i, profile] of [left, figure].entries()) {
      const [span] = runs(profile, whole.height);
      const group = groups[i];
      pieces.push({ x: group.start, y: y + span.start, width: group.end - group.start, height: span.end - span.start });
    }
  }
  return pieces;
}

/** Source rectangles, copied side by side without resampling. */
export function strips({ x, width, gaps = [] }: Piece) {
  const result = [];
  let start = x;
  for (const gap of gaps) {
    result.push({ x: start, width: gap.start - start });
    start = gap.end;
  }
  result.push({ x: start, width: x + width - start });
  return result;
}
