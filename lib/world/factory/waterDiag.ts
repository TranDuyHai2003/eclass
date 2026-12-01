/**
 * Chẩn đoán "vì sao sà lan đứng yên / chợ nhận 0" của bộ luật 4 (đường thuỷ) — thuần, dùng chung cho thẻ kết quả (bố cục chạy lạnh),
 * thẻ công trình và nhãn trong cảnh (gương bố cục). Chơi thử mù đợt 3 · F19: màn 23 chấm 3 lần đều 0 kiện/phút, sà lan đứng yên mà
 * gợi ý lại nói "đầu ra đâm vào vách bậc" (kho xuất về ô bến) — nguyên nhân thật là BẾN TREO CẠNH LUỒNG MỘT CHIỀU: không ô luồng nào
 * chạy VÀO bến nên sà lan không có đường tới bến (luật đúng — bến là một ô của tuyến, như ga trên đường ray).
 *
 * Cùng luật đi của lõi (`rs4.laneStep`): sà lan chỉ đi trên ô luồng / bến / đèn / ô sà lan; ra khỏi luồng một chiều chỉ theo mũi tên;
 * không vào luồng một chiều ngược đầu. Thứ tự kiểm (lỗi đầu tiên): thiếu sà lan → thiếu bến → bến không quay vào kho / chợ → bến không
 * có luồng chạy vào → sà lan không tới được bến bốc → bến bốc không tới được bến dỡ → bến dỡ không quay về được bến bốc. Động (chạy
 * lạnh): KẸT = vòng chờ của lõi (`x4.stuck`) → tên + ô của các sà lan trên vòng.
 */
import { DX, DY, KIND, isRs4Kind, opposite } from "./defs";
import type { DEnt, DMap } from "./diag";
import type { FactorySim } from "./sim";

type Role = 0 | 1;
export type WaterIssue =
  | { k: "nobarge" }
  | { k: "nodock"; role: Role }
  /** bến không quay vào kho (bốc) / chợ · kho · máy (dỡ) trên bờ */
  | { k: "face"; x: number; y: number; role: Role }
  /** không ô luồng nào đi VÀO được bến (`side` = có luồng một chiều chạy ngang qua bến) */
  | { k: "hang"; x: number; y: number; role: Role; side: boolean }
  /** từ ô (x, y) (sà lan / bến bốc / bến dỡ) không có đường tới bến vai `role` */
  | { k: "noroute"; x: number; y: number; role: Role; from: "barge" | "load" | "unload"; name?: string; dead?: { x: number; y: number } };

export interface JamBarge {
  name: string;
  x: number;
  y: number;
  /** 0 = rỗng đi bốc, 1 = chở hàng đi dỡ */
  phase: number;
  n: number;
}
export interface WaterJam {
  barges: JamBarge[];
  at: { x: number; y: number };
}

const isLane = (e: DEnt | undefined) => !!e && isRs4Kind(e.kind);

/** sà lan đi được từ (x, y) theo hướng d? (ô đích; null = không) — cùng luật `rs4.laneStep` */
export function stepOn(m: DMap, x: number, y: number, d: number): [number, number] | null {
  const nx = x + DX[d];
  const ny = y + DY[d];
  if (nx < 0 || ny < 0 || nx >= m.W || ny >= m.H) return null;
  const v = m.at(nx, ny);
  if (!isLane(v)) return null;
  const u = m.at(x, y);
  if (u && u.kind === KIND.LANE && u.p0 === 1 && u.dir !== d) return null;
  if (v!.kind === KIND.LANE && v!.p0 === 1 && d === opposite(v!.dir)) return null;
  return [nx, ny];
}

/** mọi ô luồng tới được từ (x, y) (khoá y·W + x), theo thứ tự loang (gần trước) */
export function reachFrom(m: DMap, x: number, y: number): Set<number> {
  const seen = new Set<number>([y * m.W + x]);
  const st: [number, number][] = [[x, y]];
  for (let h = 0; h < st.length; h++) {
    const [cx, cy] = st[h];
    for (let d = 0; d < 4; d++) {
      const n = stepOn(m, cx, cy, d);
      if (!n) continue;
      const k = n[1] * m.W + n[0];
      if (seen.has(k)) continue;
      seen.add(k);
      st.push(n);
    }
  }
  return seen;
}

/**
 * ô CỤT gần nhất trong vùng tới được: luồng một chiều mà mũi tên chỉ ra chỗ không đi tiếp được (không có luồng, hoặc luồng một chiều
 * ngược đầu) — chỗ mạng luồng đứt thật (chơi thử đợt 4: vòng một chiều hở ở góc, sà lan đi tới góc là hết đường)
 */
export function deadEnd(m: DMap, reach: Set<number>): { x: number; y: number } | null {
  for (const c of reach) {
    const x = c % m.W;
    const y = (c / m.W) | 0;
    const e = m.at(x, y);
    if (e && e.kind === KIND.LANE && e.p0 === 1 && !stepOn(m, x, y, e.dir)) return { x, y };
  }
  return null;
}

/** bến quay vào đúng thứ trên bờ: bốc ← kho; dỡ → bến nhận / kho / máy */
export function dockFacesOk(m: DMap, e: DEnt): boolean {
  const t = m.at(e.x + DX[e.dir], e.y + DY[e.dir]);
  if (!t) return false;
  return e.p0 === 0 ? t.kind === KIND.CHEST : t.kind === KIND.SINK || t.kind === KIND.CHEST || t.kind === KIND.MACHINE;
}

/** bến có ô luồng đi VÀO được không; `side` = có luồng một chiều kề bên mà không rẽ vào */
export function dockEntry(m: DMap, e: DEnt): { ok: boolean; side: boolean; any: boolean } {
  let ok = false;
  let side = false;
  let any = false;
  for (let d = 0; d < 4; d++) {
    const ux = e.x - DX[d];
    const uy = e.y - DY[d];
    const u = m.at(ux, uy);
    if (!isLane(u)) continue;
    any = true;
    if (stepOn(m, ux, uy, d)) ok = true;
    else if (u!.kind === KIND.LANE && u!.p0 === 1) side = true;
  }
  return { ok, side, any };
}

/** tên sà lan theo thứ tự ô nhà (cùng thứ tự lệnh chấm `layoutCommands` → cảnh và thẻ kết quả gọi cùng một tên) */
export function bargeNames(cells: number[]): Map<number, string> {
  const s = [...cells].sort((a, b) => a - b);
  const out = new Map<number, string>();
  s.forEach((c, i) => out.set(c, i < 26 ? String.fromCharCode(65 + i) : `#${i + 1}`));
  return out;
}

/** lỗi đường thuỷ TĨNH đầu tiên của bố cục (null = mạng luồng chạy được một vòng bốc → dỡ → bốc) */
export function waterIssue(m: DMap, ents: Iterable<DEnt>): WaterIssue | null {
  const list = [...ents];
  const barges = list.filter((e) => e.kind === KIND.BARGE);
  const docks = list.filter((e) => e.kind === KIND.DOCK);
  if (!barges.length && !docks.length && !list.some((e) => isRs4Kind(e.kind))) return null;
  if (!barges.length) return { k: "nobarge" };
  for (const role of [0, 1] as Role[]) if (!docks.some((d) => d.p0 === role)) return { k: "nodock", role };
  for (const d of docks) if (!dockFacesOk(m, d)) return { k: "face", x: d.x, y: d.y, role: d.p0 as Role };
  const names = bargeNames(barges.map((b) => b.y * m.W + b.x));
  const dead = (r: Set<number>) => {
    const d = deadEnd(m, r);
    return d ? { dead: d } : {};
  };
  const has = (r: Set<number>, role: Role) => docks.filter((d) => d.p0 === role && r.has(d.y * m.W + d.x));
  const hung = (role: Role) => {
    for (const d of docks) {
      if (d.p0 !== role) continue;
      const en = dockEntry(m, d);
      if (!en.ok) return { k: "hang" as const, x: d.x, y: d.y, role, side: en.side };
    }
    return null;
  };
  // 1. sà lan → bến bốc
  const loads = new Map<number, DEnt>();
  let stray: DEnt | null = null;
  let strayReach: Set<number> | null = null;
  for (const b of barges) {
    const r = reachFrom(m, b.x, b.y);
    const got = has(r, 0);
    if (!got.length && !stray) [stray, strayReach] = [b, r];
    for (const d of got) loads.set(d.y * m.W + d.x, d);
  }
  if (!loads.size) return hung(0) ?? { k: "noroute", x: stray!.x, y: stray!.y, role: 0, from: "barge", name: names.get(stray!.y * m.W + stray!.x), ...dead(strayReach!) };
  // 2. bến bốc → bến dỡ
  const unloads = new Map<number, DEnt>();
  let dry: DEnt | null = null;
  let dryReach: Set<number> | null = null;
  for (const l of loads.values()) {
    const r = reachFrom(m, l.x, l.y);
    const got = has(r, 1);
    if (!got.length && !dry) [dry, dryReach] = [l, r];
    for (const d of got) unloads.set(d.y * m.W + d.x, d);
  }
  if (!unloads.size) return hung(1) ?? { k: "noroute", x: dry!.x, y: dry!.y, role: 1, from: "load", ...dead(dryReach!) };
  // 3. bến dỡ → về bến bốc (một chiều không khép vòng: chỉ một chuyến)
  for (const u of unloads.values()) {
    const r = reachFrom(m, u.x, u.y);
    if (!has(r, 0).length) return { k: "noroute", x: u.x, y: u.y, role: 0, from: "unload", ...dead(r) };
  }
  return null;
}

/** gương bố cục từ mô phỏng (lõi) — chẩn đoán trên bố cục đã chạy lạnh */
export function simMap(sim: FactorySim): { m: DMap; ents: DEnt[] } {
  const ents: DEnt[] = [];
  const byCell = new Map<number, DEnt>();
  for (let e = 0; e < sim.maxId; e++) {
    if (!sim.kind[e]) continue;
    const c = sim.cellOf(e);
    const d: DEnt = { kind: sim.kind[e], dir: sim.dir[e], x: c % sim.W, y: (c / sim.W) | 0, p0: sim.p0[e], p1: sim.p1[e], p2: sim.p2[e], locked: !!sim.locked[e] };
    ents.push(d);
    byCell.set(c, d);
  }
  const m: DMap = { W: sim.W, H: sim.H, at: (x, y) => (x < 0 || y < 0 || x >= sim.W || y >= sim.H ? undefined : byCell.get(y * sim.W + x)) };
  return { m, ents };
}

/** KẸT (vòng chờ của lõi) → các sà lan trên vòng (tên theo ô nhà), ô đứng giữa vòng; null = không kẹt */
export function waterJam(sim: FactorySim): WaterJam | null {
  const x = sim.x4;
  if (!x || !x.stuck) return null;
  const byId = new Map(x.barges.map((b) => [b.id, b]));
  const names = bargeNames(x.barges.map((b) => sim.cellOf(b.id)));
  for (const b of x.barges) {
    const seen: number[] = [];
    let c = byId.get(b.id);
    while (c && c.wf >= 0 && !seen.includes(c.id)) {
      seen.push(c.id);
      c = byId.get(c.wf);
    }
    if (!c || !seen.includes(c.id)) continue;
    const cyc = seen.slice(seen.indexOf(c.id)).map((id) => byId.get(id)!);
    cyc.sort((p, q) => sim.cellOf(p.id) - sim.cellOf(q.id));
    const out = cyc.map((s) => ({ name: names.get(sim.cellOf(s.id)) ?? "?", x: s.cur % sim.W, y: (s.cur / sim.W) | 0, phase: s.phase, n: s.n }));
    // ô "giữa vòng": ô của sà lan đang chở hàng (mũi chạm mũi) — không có thì sà lan đầu
    const at = out.find((s) => s.phase === 1) ?? out[0];
    return { barges: out, at: { x: at.x, y: at.y } };
  }
  return null;
}

type L2 = { vi: string; en: string };
const L = (vi: string, en: string): L2 => ({ vi, en });

/** chỗ của ô nói bằng mốc đường thuỷ (không in toạ độ lưới): ở bến / ngay trước bến / trong eo hẹp / cách bến N ô */
export function waterPlace(m: DMap, ents: Iterable<DEnt>, x: number, y: number, open?: (x: number, y: number) => boolean): L2 {
  const docks = [...ents].filter((e) => e.kind === KIND.DOCK);
  const dn = (d: DEnt) => (d.p0 === 0 ? L("bến bốc", "the loading dock") : L("bến dỡ", "the unloading dock"));
  const here = docks.find((d) => d.x === x && d.y === y);
  if (here) return L(`ở ${dn(here).vi}`, `at ${dn(here).en}`);
  const near = docks.find((d) => Math.abs(d.x - x) + Math.abs(d.y - y) === 1);
  if (near) return L(`ngay trước ${dn(near).vi}`, `right in front of ${dn(near).en}`);
  if (open) {
    const wet = (a: number, b: number) => a >= 0 && b >= 0 && a < m.W && b < m.H && open(a, b);
    if ((!wet(x, y - 1) && !wet(x, y + 1)) || (!wet(x - 1, y) && !wet(x + 1, y))) return L("trong eo hẹp", "inside the narrow strait");
  }
  let best: DEnt | null = null;
  let bd = Infinity;
  for (const d of docks) {
    const k = Math.abs(d.x - x) + Math.abs(d.y - y);
    if (k < bd) {
      bd = k;
      best = d;
    }
  }
  return best ? L(`cách ${dn(best).vi} ${bd} ô`, `${bd} tiles from ${dn(best).en}`) : L("", "");
}

/**
 * `short`: câu NGẮN (≤ ~55 ký tự) nói ý chính — dòng mục tiêu một hàng của điện thoại ngang hiện câu này thay vì cắt "…" giữa lời dài
 * (chơi thử mù đợt 4, ảnh f4-m-40: "Sà lan A không có đường tới bến bốc: luồng một chiều CỤT …"); mở ▾ / thẻ kết quả mới hiện đủ lời.
 */
export type WaterHint = L2 & { at?: { x: number; y: number }; short?: L2 };
/** gắn câu ngắn vào lời đầy đủ */
const withShort = (full: L2, short: L2): L2 & { short: L2 } => ({ ...full, short });

/** lời giải thích + chỗ tô vòng vàng cho một lỗi tĩnh */
export function issueText(i: WaterIssue): WaterHint {
  const dock = (r: Role) => (r === 0 ? L("bến bốc", "loading dock") : L("bến dỡ", "unloading dock"));
  switch (i.k) {
    case "nobarge":
      return withShort(
        L("Chưa có sà lan nào. Chọn Sà lan rồi chạm một ô nước sát luồng.", "No barge yet. Pick Barge and tap a water tile next to your lane."),
        L("Chưa có sà lan: đặt Sà lan cạnh luồng.", "No barge yet: put one next to the lane."),
      );
    case "nodock":
      return i.role === 0
        ? withShort(
            L("Chưa có bến bốc. Đặt Bến bốc trên ô nước sát kho đệm ở bờ, mặt quay vào kho.", "No loading dock yet. Put one on the water tile next to a shore buffer, facing it."),
            L("Chưa có bến bốc: đặt sát kho đệm ở bờ.", "No loading dock: put one by a shore buffer."),
          )
        : withShort(
            L("Chưa có bến dỡ. Đặt Bến dỡ trên ô nước sát chợ, mặt quay vào chợ.", "No unloading dock yet. Put one on the water tile next to the market, facing it."),
            L("Chưa có bến dỡ: đặt sát chợ.", "No unloading dock: put one by the market."),
          );
    case "face":
      return {
        short: i.role === 0 ? L("Bến bốc (vòng vàng) không quay vào kho đệm.", "Loading dock (ring) doesn't face a buffer.") : L("Bến dỡ (vòng vàng) không quay vào chợ.", "Unloading dock (ring) doesn't face the market."),
        ...(i.role === 0
          ? L(
              "Bến bốc (vòng vàng) không quay vào kho đệm nào, nên sà lan cập bến mà không có hàng để bốc. Bến chỉ bốc từ KHO ĐỆM ở ô bờ ngay trước mặt: đặt kho ở đó cho băng đổ vào, hoặc Xoay bến về phía kho.",
              "The loading dock (amber ring) doesn't face a buffer, so barges berth with nothing to load. A dock loads only from the BUFFER on the shore tile it faces: put one there (belt into it) or rotate the dock toward it.",
            )
          : L(
              "Bến dỡ (vòng vàng) không quay vào chợ hay kho nào, nên sà lan không dỡ được hàng. Xoay bến về phía chợ.",
              "The unloading dock (amber ring) doesn't face the market or a buffer, so barges can't unload. Rotate it toward the market.",
            )),
        at: { x: i.x, y: i.y },
      };
    case "hang":
      return {
        short: i.side
          ? L(`Không luồng nào chạy VÀO ${dock(i.role).vi} (vòng vàng).`, `No lane runs INTO the ${dock(i.role).en} (ring).`)
          : L(`${dock(i.role).vi[0].toUpperCase()}${dock(i.role).vi.slice(1)} (vòng vàng) chưa nối luồng.`, `The ${dock(i.role).en} (ring) isn't on a lane.`),
        ...(i.side
          ? L(
              `Không có luồng nào chạy VÀO ${dock(i.role).vi} (vòng vàng): luồng một chiều bên cạnh chỉ chạy ngang qua, không rẽ vào bến. Sà lan không tới được bến nên đứng yên. Bến là một ô của tuyến: cho luồng đi xuyên qua ô bến (vào một phía, ra phía kia), hoặc nối bến bằng luồng hai chiều.`,
              `No lane leads INTO the ${dock(i.role).en} (amber ring): the one-way lane beside it only runs past, never turns in. Barges can't reach it, so they sit still. A dock is a tile ON the route: run the lane through the dock (in one side, out the other), or link it with a two-way lane.`,
            )
          : L(
              `${dock(i.role).vi[0].toUpperCase()}${dock(i.role).vi.slice(1)} (vòng vàng) chưa nối với luồng nào. Kéo luồng tới sát ô bến.`,
              `The ${dock(i.role).en} (amber ring) isn't connected to any lane. Drag a lane up to it.`,
            )),
        at: { x: i.x, y: i.y },
      };
    case "noroute":
      if (i.dead)
        return {
          short: L("Luồng một chiều CỤT ở vòng vàng: nối tiếp hoặc xoay ô.", "One-way lane dead-ends at the ring: extend or rotate it."),
          ...L(
            `${i.from === "barge" ? `Sà lan ${i.name ?? ""}`.trim() : i.from === "load" ? "Sà lan rời bến bốc" : "Sà lan rời bến dỡ"} không có đường tới ${dock(i.role).vi}: luồng một chiều CỤT ở ô vòng vàng (mũi tên chỉ ra chỗ không có luồng đi tiếp, hoặc đâm vào luồng ngược chiều), đi tới đó là hết đường. Nối tiếp luồng ở đó hoặc xoay ô đó cho vòng khép kín về ${dock(i.role).vi}.`,
            `${i.from === "barge" ? `Barge ${i.name ?? ""}`.trim() : i.from === "load" ? "A barge leaving the loading dock" : "A barge leaving the unloading dock"} has no route to the ${dock(i.role).en}: a one-way lane DEAD-ENDS at the amber ring (its arrow points where no lane continues, or into an opposing lane). Extend the lane there, or rotate that tile so the loop closes back to the ${dock(i.role).en}.`,
          ),
          at: i.dead,
        };
      return {
        short:
          i.from === "barge"
            ? L(`Sà lan ${i.name ?? ""} (vòng vàng) không có luồng tới bến bốc.`.replace("  ", " "), `Barge ${i.name ?? ""} (ring) has no lane to a loading dock.`.replace("  ", " "))
            : i.from === "load"
              ? L("Không có luồng từ bến bốc (vòng vàng) tới bến dỡ.", "No lane from the loading dock (ring) to unloading.")
              : L("Không có lối từ bến dỡ (vòng vàng) về bến bốc.", "No way back from the unloading dock (ring)."),
        ...(i.from === "barge"
          ? L(
              `Sà lan ${i.name ?? ""} (vòng vàng) không có đường luồng tới bến bốc, nên đứng yên. Sà lan chỉ đi trên ô luồng và theo mũi tên của luồng một chiều. Nối ô sà lan vào luồng dẫn tới bến bốc.`,
              `Barge ${i.name ?? ""} (amber ring) has no lane route to a loading dock, so it sits still. Barges only sail on lane tiles and follow one-way arrows. Connect its tile to a lane that reaches the loading dock.`,
            )
          : i.from === "load"
            ? L(
                "Từ bến bốc (vòng vàng) không có đường luồng tới bến dỡ: sà lan bốc đầy rồi đứng yên. Tìm chỗ luồng đứt, hoặc mũi tên một chiều chạy ngược.",
                "There's no lane route from the loading dock (amber ring) to the unloading dock: barges load up, then sit. Look for a gap or a one-way arrow pointing the wrong way.",
              )
            : L(
                "Từ bến dỡ (vòng vàng) không có đường quay về bến bốc: mỗi sà lan chỉ chạy được một chuyến. Luồng một chiều phải khép vòng, từ bến dỡ có lối quay về bến bốc.",
                "There's no way back from the unloading dock (amber ring) to the loading dock: each barge makes one trip only. A one-way lane must close the loop back to the loading dock.",
              )),
        at: { x: i.x, y: i.y },
      };
  }
}

/** lời giải thích KẸT (tên + chỗ + cách sửa) */
export function jamText(j: WaterJam, place: L2): WaterHint {
  const names = j.barges.map((b) => b.name);
  const two = names.length === 2;
  const who = two ? `${names[0]} và ${names[1]}` : names.join(", ");
  const whoEn = two ? `${names[0]} and ${names[1]}` : names.join(", ");
  const role = (b: JamBarge) => (b.phase === 1 ? L(`${b.name} chở hàng muốn đi tiếp`, `${b.name} is loaded and wants to go on`) : L(`${b.name} rỗng muốn vào bốc`, `${b.name} is empty and wants to load`));
  const roles = j.barges.slice(0, 2).map(role);
  return {
    short: L(`Kẹt: sà lan ${who} mũi chạm mũi (vòng vàng).`, `Jam: barges ${whoEn} nose to nose (ring).`),
    ...L(
      `Sà lan ${who} mũi chạm mũi ${place.vi} (vòng vàng): ${roles.map((r) => r.vi).join(", ")}, chiếc nào cũng chờ ô của chiếc kia. Không ai lùi được nên kẹt mãi, chợ nhận 0 kiện. Sửa: tách lối vào và lối ra bằng luồng một chiều khép vòng, hoặc đặt đèn khối ở miệng đoạn hẹp (mũi tên chỉ vào đoạn đó) và chừa chỗ chờ ngoài lối ra.`,
      `Barges ${whoEn} are nose to nose ${place.en} (amber ring): ${roles.map((r) => r.en).join("; ")} — each waits for the other's tile. Neither can back up, so they're jammed for good and the market gets 0. Fix: split the way in and the way out with a closed one-way loop, or put block signals at the mouth of the narrow part (arrow pointing in) with a waiting spot off the exit path.`,
    ),
    at: j.at,
  };
}
