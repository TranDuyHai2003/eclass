type Gap = { start: number; end: number };
export type Piece = { x: number; y: number; width: number; height: number; gaps?: Gap[] };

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
      const keep = Math.ceil(w * 0.055);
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
