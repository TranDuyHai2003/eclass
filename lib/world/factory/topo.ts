/**
 * Dựng cấu trúc đoạn vận chuyển TĂNG DẦN (docs/ai-reviews/factory-map/PLAN.md §8.3; RESEARCH_PHASE1_CODEX.md §5 "Rebuild theo vùng").
 *
 * Phân đoạn là hàm thuần của bố cục: mỗi ô kiểu băng có (nối tiếp?, ô trước, ép-đuôi?) — "chuỗi" là đường đi tối đại qua các liên kết
 * ô trước → ô sau. Khoá đoạn = ô đầu (vòng kín: N + ô nhỏ nhất) — trùng thứ tự id của giai đoạn 0 nên pha đoạn chạy theo khoá cho kết
 * quả y hệt. Khi có lệnh, chỉ:
 *   1) phân loại lại ô bẩn + 4 ô kề (và ô lấy / thả của tay gắp, đầu kia của cặp, tay dài có ô trung gian bẩn);
 *   2) gỡ mọi đoạn chứa ô đó, ô trước mới và ô sau của chúng (tập A — đóng: mọi chuỗi mới chạm A nằm trọn trong A ∪ ô mới);
 *   3) thu món của A theo (ô neo, quãng), đi lại các chuỗi trong vùng đó (đầu đoạn theo thứ tự ô, rồi vòng kín), đặt lại món;
 *   4) đánh thức đoạn mới, kẻ chờ ở ô đầu, tay chờ ở ô đuôi và thực thể quanh ô bẩn (đánh thức thừa không đổi luật).
 * Dựng toàn bộ = cùng thuật toán với mọi ô bẩn. Cờ `checkTopo` so hai cách sau mỗi lần dựng (test).
 */
import { GAP, INS, INS_REACH, KIND, SUB, isBeltLike, isPairKind, opposite } from "./defs";
import type { FactorySim } from "./sim";
import { insGeomValid } from "./inserter";

const SLOTS = Math.ceil(SUB / GAP);

type I32 = Int32Array<ArrayBuffer>;
type U8 = Uint8Array<ArrayBuffer>;
function growI(a: I32, n: number): I32 {
  if (a.length >= n) return a;
  const b = new Int32Array(Math.max(n, a.length * 2, 64));
  b.set(a);
  return b;
}
function growU(a: U8, n: number): U8 {
  if (a.length >= n) return a;
  const b = new Uint8Array(Math.max(n, a.length * 2, 64));
  b.set(a);
  return b;
}

/** bảo đảm mảng theo đoạn đủ chỗ cho id < n */
function ensureSeg(sim: FactorySim, n: number) {
  if (sim.segKey.length >= n) return;
  const m = Math.max(n, sim.segKey.length * 2, 64);
  const I = (a: I32): I32 => {
    const b = new Int32Array(m);
    b.set(a);
    return b;
  };
  const U = (a: U8): U8 => {
    const b = new Uint8Array(m);
    b.set(a);
    return b;
  };
  sim.segKey = I(sim.segKey);
  sim.segAlive = U(sim.segAlive);
  sim.segStart = I(sim.segStart);
  sim.segTiles = I(sim.segTiles);
  sim.segOut = I(sim.segOut);
  sim.segLen = I(sim.segLen);
  sim.segSpd = I(sim.segSpd);
  sim.rbOff = I(sim.rbOff);
  sim.rbCap = I(sim.rbCap);
  sim.rbHead = I(sim.rbHead);
  sim.rbCnt = I(sim.rbCnt);
  sim.segSum = I(sim.segSum);
  sim.segPrefix = I(sim.segPrefix);
  sim.segBlocked = U(sim.segBlocked);
  sim.segWalk = I(sim.segWalk);
  sim.segFull = I(sim.segFull);
  sim.segDone = I(sim.segDone);
  sim.segOutCnt = I(sim.segOutCnt);
  sim.segHS = I(sim.segHS);
  sim.segLS = I(sim.segLS);
  sim.segOS = I(sim.segOS);
  sim.segKX = I(sim.segKX);
}
function ensureRing(sim: FactorySim, n: number) {
  if (sim.gap.length >= n) return;
  sim.gap = growI(sim.gap, n);
  sim.born = growI(sim.born, n);
  sim.itm = growU(sim.itm, n);
  sim.mv = growU(sim.mv, n);
}

// mảng đánh dấu dùng lại giữa các lần dựng (tem số → không phải xoá)
let stampA: I32 = new Int32Array(0);
let stampR: I32 = new Int32Array(0);
let stampS: I32 = new Int32Array(0);
let epoch = 0;

/** ô có tay gắp hợp lệ (tầm r, hướng D) lấy từ ô c không → c bị ép làm đuôi đoạn */
function pickedFrom(sim: FactorySim, c: number): boolean {
  for (let D = 0; D < 4; D++)
    for (let r = 1; r <= 2; r++) {
      const h = sim.nbk(c, D, r);
      if (h < 0) continue;
      const f = sim.cell[sim.at(h)];
      if (f >= 0 && sim.kind[f] === KIND.INSERTER && sim.insValid[f] && sim.dir[f] === D && INS_REACH[sim.p0[f]] === r) return true;
    }
  return false;
}

/**
 * Phân loại ô c: mặt nạ cổng vào, nối tiếp (đúng một cổng, là ô kiểu băng cùng tốc độ, không ép đuôi), ô trước, hướng vào (vẽ).
 * Bộ luật 1: đúng quy tắc giai đoạn 0 (cổng = hướng đi của các thực thể kề đẩy vào ô).
 */
function classify(sim: FactorySim, c: number) {
  const ci = sim.at(c);
  const e = sim.cell[ci];
  sim.isCont[ci] = 0;
  sim.pred[ci] = -1;
  sim.headIn[ci] = 0;
  if (e < 0 || !isBeltLike(sim.kind[e])) return;
  const bd = sim.dir[e];
  const k = sim.kind[e];
  const rs2 = sim.ruleset === 2;
  if (isPairKind(k) && sim.p0[e] === 1) {
    // miệng ra: chỉ nhận từ lòng cặp
    sim.isCont[ci] = 1;
    sim.pred[ci] = sim.p1[e];
    sim.entry[ci] = bd;
    return;
  }
  const entryOnly = isPairKind(k);
  let mask = 0;
  let count = 0;
  let onlySrc = -1;
  let onlyTravel = -1;
  let onlyAdj = false;
  let firstTravel = -1;
  let hasBd = false;
  for (let d = 0; d < 4; d++) {
    const n = sim.nb(c, d);
    if (n < 0) continue;
    const f = sim.cell[sim.at(n)];
    if (f < 0) continue;
    const travel = opposite(d); // từ n sang c
    if (travel === opposite(bd)) continue; // vào từ phía trước của băng: không nhận
    // miệng vào: nhận từ sau HOẶC nạp cạnh từ công trình đẩy vào (như ô băng thường — chơi thử C: B3); cổng tay gắp không vào mặt nạ gộp
    let port = -1;
    let adj = false;
    if (sim.pushesInto(f, n, travel)) {
      port = rs2 ? travel * 2 : travel;
      adj = true;
    } else if (rs2 && !entryOnly && sim.kind[f] === KIND.INSERTER && sim.insValid[f] && sim.dir[f] === travel && INS_REACH[sim.p0[f]] === 1) port = travel * 2;
    if (port < 0) continue;
    mask |= 1 << port;
    count++;
    onlySrc = n;
    onlyTravel = travel;
    onlyAdj = adj;
    if (firstTravel < 0) firstTravel = travel;
    if (travel === bd) hasBd = true;
  }
  if (rs2 && !entryOnly)
    for (let travel = 0; travel < 4; travel++) {
      if (travel === opposite(bd)) continue;
      const n2 = sim.nbk(c, opposite(travel), 2);
      if (n2 < 0) continue;
      const f = sim.cell[sim.at(n2)];
      if (f >= 0 && sim.kind[f] === KIND.INSERTER && sim.insValid[f] && sim.dir[f] === travel && sim.p0[f] === INS.LONG) {
        mask |= 1 << (travel * 2 + 1);
        count++;
        onlyAdj = false;
        if (firstTravel < 0) firstTravel = travel;
        if (travel === bd) hasBd = true;
      }
    }
  sim.headIn[ci] = mask;
  if (count === 1 && onlyAdj) {
    const f = sim.cell[sim.at(onlySrc)];
    const cont = rs2 ? isBeltLike(sim.kind[f]) && !sim.tailF[sim.at(onlySrc)] && sim.cellSpeed(f) === sim.cellSpeed(e) : sim.kind[f] === KIND.BELT;
    if (cont) {
      sim.isCont[ci] = 1;
      sim.pred[ci] = onlySrc;
      sim.entry[ci] = onlyTravel;
      return;
    }
  }
  sim.entry[ci] = count && !hasBd ? firstTravel : bd;
}

/** ô kế tiếp mà ô kiểu băng c đổ vào (miệng vào → miệng ra) */
function nextOf(sim: FactorySim, c: number): number {
  const e = sim.cell[sim.at(c)];
  if (e < 0 || !isBeltLike(sim.kind[e])) return -1;
  if (isPairKind(sim.kind[e]) && sim.p0[e] === 0) return sim.p1[e];
  return sim.ruleset === 1 ? sim.nb(c, sim.dir[e]) : sim.outCell(c, sim.dir[e]);
}

function allocSeg(sim: FactorySim): number {
  const s = sim.segFree.length ? sim.segFree.pop()! : sim.segN++;
  ensureSeg(sim, s + 1);
  return s;
}

function freeSeg(sim: FactorySim, s: number) {
  const st = sim.segStart[s];
  const n = sim.segTiles[s];
  for (let i = 0; i < n; i++) {
    const c = sim.tileList[st + i];
    if (c >= 0 && sim.segOf[sim.at(c)] === s) sim.segOf[sim.at(c)] = -1;
  }
  const ki = sim.kx(sim.segKey[s]);
  if (sim.segAtKey[ki] === s) sim.segAtKey[ki] = -1;
  sim.segAlive[s] = 0;
  sim.segTiles[s] = 0;
  sim.rbCnt[s] = 0;
  sim.tileGarbage += n;
  sim.rbGarbage += sim.rbCap[s];
  sim.segFree.push(s);
}

function pushTile(sim: FactorySim, v: number) {
  if (sim.tileTop >= sim.tileList.length) sim.tileList = growI(sim.tileList, sim.tileTop + 1);
  sim.tileList[sim.tileTop++] = v;
}

/** đi một chuỗi từ ô đầu h; trả id đoạn mới */
function walk(sim: FactorySim, h: number, loop: boolean): number {
  const s = allocSeg(sim);
  const start = sim.tileTop;
  let cur = h;
  let idx = 0;
  let out = -1;
  for (;;) {
    const ci = sim.at(cur);
    sim.segOf[ci] = s;
    sim.segIdx[ci] = idx++;
    pushTile(sim, cur);
    const e = sim.cell[ci];
    if (isPairKind(sim.kind[e]) && sim.p0[e] === 0) {
      // lòng cặp: d − 1 ô ẩn (không ghi segOf — ô mặt đất phía trên / dưới thuộc công trình khác)
      const d = sim.dir[e];
      const len = sim.p2[e];
      for (let j = 1; j < len; j++) {
        pushTile(sim, -sim.nbk(cur, d, j) - 1);
        idx++;
      }
    }
    const nx = nextOf(sim, cur);
    const ni = nx >= 0 ? sim.at(nx) : -1;
    if (nx >= 0 && sim.isCont[ni] && sim.pred[ni] === cur && !sim.tailF[ci] && sim.segOf[ni] < 0) cur = nx;
    else {
      out = nx;
      break;
    }
  }
  const tiles = sim.tileTop - start;
  const key = loop ? sim.N + h : h;
  sim.segKey[s] = key;
  sim.segAtKey[sim.kx(key)] = s;
  sim.segAlive[s] = 1;
  sim.segStart[s] = start;
  sim.segTiles[s] = tiles;
  sim.segOut[s] = out;
  sim.segLen[s] = tiles * SUB;
  sim.segSpd[s] = sim.cellSpeed(sim.cell[sim.at(h)]);
  const cap = tiles * SLOTS + 2;
  ensureRing(sim, sim.rbTop + cap);
  sim.rbOff[s] = sim.rbTop;
  sim.rbCap[s] = cap;
  sim.rbTop += cap;
  sim.rbHead[s] = 0;
  sim.rbCnt[s] = 0;
  sim.segSum[s] = 0;
  sim.segPrefix[s] = 0;
  sim.segBlocked[s] = 0;
  sim.segWalk[s] = 0;
  sim.segFull[s] = 0;
  sim.segDone[s] = -1;
  sim.segOutCnt[s] = 0;
  // chỉ số lưu tính sẵn cho vòng nóng (runSeg) — trang không bao giờ dời nên ổn định tới lần dựng lại kế
  sim.segHS[s] = sim.at(h);
  const last = sim.tileList[start + tiles - 1];
  sim.segLS[s] = last >= 0 ? sim.at(last) : -1;
  sim.segOS[s] = out >= 0 ? sim.at(out) : -1;
  sim.segKX[s] = sim.kx(key);
  return s;
}

/** dồn bể ô / bể hàng đợi khi rác vượt phần đang dùng (thuần bộ nhớ — không đổi luật) */
function compact(sim: FactorySim) {
  const liveTiles = sim.tileTop - sim.tileGarbage;
  const liveRing = sim.rbTop - sim.rbGarbage;
  if (sim.tileGarbage < 4096 && sim.rbGarbage < 16384) return;
  if (sim.tileGarbage < liveTiles && sim.rbGarbage < liveRing) return;
  const tl = new Int32Array(Math.max(64, liveTiles * 2));
  const ring = Math.max(64, liveRing * 2);
  const gap = new Int32Array(ring);
  const born = new Int32Array(ring);
  const itm = new Uint8Array(ring);
  const mv = new Uint8Array(ring);
  let tt = 0;
  let rt = 0;
  for (let s = 0; s < sim.segN; s++) {
    if (!sim.segAlive[s]) continue;
    const n = sim.segTiles[s];
    tl.set(sim.tileList.subarray(sim.segStart[s], sim.segStart[s] + n), tt);
    sim.segStart[s] = tt;
    tt += n;
    const off = sim.rbOff[s];
    const cap = sim.rbCap[s];
    const head = sim.rbHead[s];
    for (let i = 0; i < sim.rbCnt[s]; i++) {
      const j = off + ((head + i) % cap);
      gap[rt + i] = sim.gap[j];
      born[rt + i] = sim.born[j];
      itm[rt + i] = sim.itm[j];
      mv[rt + i] = sim.mv[j];
    }
    sim.rbOff[s] = rt;
    sim.rbHead[s] = 0;
    rt += cap;
  }
  sim.tileList = tl;
  sim.tileTop = tt;
  sim.tileGarbage = 0;
  sim.gap = gap;
  sim.born = born;
  sim.itm = itm;
  sim.mv = mv;
  sim.rbTop = rt;
  sim.rbGarbage = 0;
}

/** dựng lại cấu trúc (tăng dần theo ô bẩn; toàn bộ nếu `topoFull`) */
export function rebuildTopo(sim: FactorySim) {
  const t0 = typeof performance !== "undefined" ? performance.now() : 0;
  const N = sim.N;
  const full = sim.topoFull;
  // tem theo chỉ số LƯU (lưới theo trang: số ô đã cấp)
  const cap = sim.cell.length;
  if (stampA.length < cap) {
    stampA = new Int32Array(cap);
    stampR = new Int32Array(cap);
    // (giữ epoch: tem đoạn stampS còn giá trị cũ)
  }
  epoch++;
  if (epoch > 2e9) {
    stampA.fill(0);
    stampR.fill(0);
    stampS.fill(0);
    epoch = 1;
  }
  const ep = epoch;
  const cand: number[] = [];
  const addCand = (c: number) => {
    if (c < 0) return;
    const i = sim.at(c);
    if (stampA[i] !== ep) {
      stampA[i] = ep;
      cand.push(c);
    }
  };
  const dirty = sim.dirtyList;
  if (full) {
    if (sim.pg) for (const c of sim.pg.order()) addCand(c);
    else for (let c = 0; c < N; c++) addCand(c);
  } else {
    // tay dài có ô trung gian bẩn → hợp lệ có thể đổi → bẩn cả ô lấy / thả
    for (let i = 0; i < dirty.length; i++) {
      const c = dirty[i];
      if (sim.ruleset === 2)
        for (let d = 0; d < 4; d++) {
          const n = sim.nb(c, d);
          if (n < 0) continue;
          const f = sim.cell[sim.at(n)];
          if (f >= 0 && sim.kind[f] === KIND.INSERTER && sim.p0[f] === INS.LONG && (sim.dir[f] & 1) === (d & 1)) {
            const was = sim.insValid[f];
            if (insGeomValid(sim, f) !== !!was) sim.touchEnt(f);
          }
        }
    }
    for (let i = 0; i < dirty.length; i++) {
      const c = dirty[i];
      addCand(c);
      for (let d = 0; d < 4; d++) addCand(sim.nb(c, d));
    }
  }
  for (const c of dirty) sim.dirtyMark[sim.at(c)] = 0;
  dirty.length = 0;
  // 1) hợp lệ của tay gắp trên ô ứng viên, rồi ép đuôi, rồi phân loại
  if (sim.ruleset === 2) {
    for (const c of cand) {
      const f = sim.cell[sim.at(c)];
      if (f >= 0 && sim.kind[f] === KIND.INSERTER) sim.insValid[f] = insGeomValid(sim, f) ? 1 : 0;
    }
    for (const c of cand) {
      const f = sim.cell[sim.at(c)];
      sim.tailF[sim.at(c)] = f >= 0 && sim.kind[f] === KIND.BELT && pickedFrom(sim, c) ? 1 : 0;
    }
  }
  for (const c of cand) classify(sim, c);
  // 2) tập đoạn bị ảnh hưởng
  if (stampS.length < sim.segN) {
    const b = new Int32Array(Math.max(64, sim.segN * 2));
    b.set(stampS);
    stampS = b;
  }
  const A: number[] = [];
  const addSeg = (c: number) => {
    if (c < 0) return;
    const s = sim.segOf[sim.at(c)];
    if (s >= 0 && stampS[s] !== ep) {
      stampS[s] = ep;
      A.push(s);
    }
  };
  if (full) {
    for (let s = 0; s < sim.segN; s++) if (sim.segAlive[s] && stampS[s] !== ep) {
      stampS[s] = ep;
      A.push(s);
    }
  } else
    for (const c of cand) {
      addSeg(c);
      addSeg(sim.pred[sim.at(c)]);
      addSeg(nextOf(sim, c));
    }
  // 3) thu món, gỡ đoạn cũ, gom vùng đi lại
  const saved: number[] = sim.pendingItems ?? [];
  sim.pendingItems = null;
  const R: number[] = [];
  const addR = (c: number) => {
    const i = sim.at(c);
    if (stampR[i] !== ep) {
      stampR[i] = ep;
      R.push(c);
    }
  };
  for (const s of A) {
    sim.collectSegItems(s, saved);
    const st = sim.segStart[s];
    const n = sim.segTiles[s];
    for (let i = 0; i < n; i++) {
      const c = sim.tileList[st + i];
      if (c >= 0) addR(c);
    }
    freeSeg(sim, s);
  }
  for (const c of cand) {
    const e = sim.cell[sim.at(c)];
    if (e >= 0 && isBeltLike(sim.kind[e]) && sim.segOf[sim.at(c)] < 0) addR(c);
  }
  const Rs = new Int32Array(R).sort();
  // 4) đi chuỗi: đầu đoạn theo thứ tự ô, rồi vòng kín còn lại (khoá = ô nhỏ nhất)
  const fresh: number[] = [];
  for (let i = 0; i < Rs.length; i++) {
    const c = Rs[i];
    const e = sim.cell[sim.at(c)];
    if (e >= 0 && isBeltLike(sim.kind[e]) && !sim.isCont[sim.at(c)] && sim.segOf[sim.at(c)] < 0) fresh.push(walk(sim, c, false));
  }
  for (let i = 0; i < Rs.length; i++) {
    const c = Rs[i];
    const e = sim.cell[sim.at(c)];
    if (e >= 0 && isBeltLike(sim.kind[e]) && sim.segOf[sim.at(c)] < 0) fresh.push(walk(sim, c, true));
  }
  // 5) đặt lại món
  sim.placeItems(saved);
  compact(sim);
  // 6) đánh thức: đoạn mới, kẻ chờ ở ô đầu / tay chờ ở ô đuôi của chúng, thực thể quanh ô bẩn
  for (const s of fresh) {
    sim.wakeSeg(s);
    const st = sim.segStart[s];
    sim.wakeCell(sim.tileList[st]);
    if (sim.ruleset === 2) {
      const tail = sim.tileList[st + sim.segTiles[s] - 1];
      if (tail >= 0) sim.notifyPick(tail);
    }
  }
  for (const c of cand) {
    const e = sim.cell[sim.at(c)];
    if (e >= 0 && sim.kind[e] !== KIND.BELT) sim.wakeEnt(e);
    // tay dài cách 2 ô: ô lấy / thả của nó vừa đổi → thử lại
    if (sim.ruleset === 2)
      for (let d = 0; d < 4; d++) {
        const h = sim.nbk(c, d, 2);
        const f = h >= 0 ? sim.cell[sim.at(h)] : -1;
        if (f >= 0 && sim.kind[f] === KIND.INSERTER && sim.p0[f] === INS.LONG) sim.wakeEnt(f);
      }
  }
  sim.topoDirty = false;
  sim.topoFull = false;
  sim.rebuilds++;
  sim.topoCells = R.length;
  sim.topoSegs = fresh.length;
  sim.topoMs = typeof performance !== "undefined" ? performance.now() - t0 : 0;
  if (sim.checkTopo && !full) sim.verifyTopo();
}

/** mô tả cấu trúc + món theo khoá chính tắc (không phụ thuộc id đoạn / vị trí trong bể) — so tăng dần với toàn bộ */
export function canonTopo(sim: FactorySim): string {
  const parts: string[] = [];
  for (const key of sim.liveKeys()) {
    const s = sim.segAtKey[sim.kx(key)];
    const st = sim.segStart[s];
    const tiles = Array.from(sim.tileList.subarray(st, st + sim.segTiles[s])).join(",");
    const items: number[] = [];
    for (let i = 0; i < sim.rbCnt[s]; i++) {
      const j = sim.rbOff[s] + ((sim.rbHead[s] + i) % sim.rbCap[s]);
      items.push(sim.gap[j], sim.itm[j], sim.born[j]);
    }
    parts.push(`${key}|${tiles}|${sim.segOut[s]}|${sim.segLen[s]}|${sim.segSpd[s]}|${items.join(",")}`);
  }
  const cells: string[] = [];
  for (const c of sim.pg ? sim.pg.order() : Array.from({ length: sim.N }, (_, i) => i)) {
    const e = sim.cell[sim.at(c)];
    if (e < 0 || !isBeltLike(sim.kind[e])) continue;
    const s = sim.segOf[sim.at(c)];
    cells.push(`${c}:${s >= 0 ? sim.segKey[s] : -1}:${sim.segIdx[sim.at(c)]}:${sim.entry[sim.at(c)]}:${sim.headIn[sim.at(c)]}:${sim.isCont[sim.at(c)]}:${sim.pred[sim.at(c)]}:${sim.tailF[sim.at(c)]}`);
  }
  const ins: string[] = [];
  for (let e = 0; e < sim.maxId; e++) if (sim.kind[e] === KIND.INSERTER) ins.push(`${e}:${sim.insValid[e]}`);
  return parts.join("\n") + "\n#\n" + cells.join(" ") + "\n#\n" + ins.join(" ");
}
