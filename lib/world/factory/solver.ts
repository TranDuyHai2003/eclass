/**
 * Bộ giải đối chiếu (Giai đoạn 2 · B3 — RESEARCH_CODEX §3 "Chỉ công bố chữ tối ưu khi có căn cứ", §4 bài 12–14): TypeScript thuần,
 * không thư viện. Dùng để tính CẬN TRÊN / TỐI ƯU LÝ THUYẾT của bản đồ rồi hiện cạnh số đo của bố cục người chơi ("đạt x % tối ưu").
 *  • `minCostFlow` — luồng cực đại chi phí nhỏ nhất bằng đường tăng ngắn nhất (Bellman–Ford trên đồ thị dư; chi phí âm được), kèm
 *    LÁT CẮT CỰC TIỂU (tập đỉnh tới được từ nguồn trên đồ thị dư cuối) — chứng chỉ tối ưu: luồng = tổng sức chứa lát cắt.
 *  • `simplex` — quy hoạch tuyến tính max cᵀx, Ax ≤ b, x ≥ 0 (b ≥ 0) bằng bảng đơn hình, quy tắc Bland (không lặp vòng), trả nghiệm,
 *    giá trị và GIÁ BÓNG (biến đối ngẫu y: tăng 1 đơn vị b_i làm tối ưu tăng y_i trong miền giữ cơ sở).
 * Giả định ghi rõ (để giao diện in kèm): mô hình dòng ỔN ĐỊNH — không tính khởi động, đệm, độ trễ; số máy liên tục (không nguyên).
 */

export interface FlowEdge {
  from: number;
  to: number;
  cap: number;
  cost?: number;
  /** nhãn hiển thị (hành lang, khe…) */
  label?: string;
}
export interface FlowResult {
  flow: number;
  cost: number;
  /** luồng trên từng cạnh đầu vào (cùng thứ tự) */
  edgeFlow: number[];
  /** đỉnh phía nguồn của lát cắt cực tiểu */
  sourceSide: boolean[];
  /** chỉ số các cạnh đầu vào thuộc lát cắt cực tiểu (từ phía nguồn sang phía đích) */
  cut: number[];
  cutCap: number;
}

/** luồng cực đại chi phí nhỏ nhất từ s tới t (tối đa `limit` đơn vị) */
export function minCostFlow(n: number, edges: FlowEdge[], s: number, t: number, limit = Infinity): FlowResult {
  // đồ thị dư: cạnh 2i xuôi, 2i + 1 ngược
  const to: number[] = [];
  const cap: number[] = [];
  const cost: number[] = [];
  const adj: number[][] = Array.from({ length: n }, () => []);
  edges.forEach((e) => {
    adj[e.from].push(to.length);
    to.push(e.to);
    cap.push(e.cap);
    cost.push(e.cost ?? 0);
    adj[e.to].push(to.length);
    to.push(e.from);
    cap.push(0);
    cost.push(-(e.cost ?? 0));
  });
  let flow = 0;
  let total = 0;
  const EPS = 1e-9;
  for (let guard = 0; guard < 100000 && flow < limit - EPS; guard++) {
    // Bellman–Ford (thứ tự tất định)
    const dist = new Array(n).fill(Infinity);
    const prev = new Array(n).fill(-1);
    dist[s] = 0;
    for (let it = 0; it < n; it++) {
      let changed = false;
      for (let u = 0; u < n; u++) {
        if (dist[u] === Infinity) continue;
        for (const k of adj[u])
          if (cap[k] > EPS && dist[u] + cost[k] < dist[to[k]] - EPS) {
            dist[to[k]] = dist[u] + cost[k];
            prev[to[k]] = k;
            changed = true;
          }
      }
      if (!changed) break;
    }
    if (dist[t] === Infinity) break;
    let push = limit - flow;
    for (let v = t; v !== s; v = to[prev[v] ^ 1]) push = Math.min(push, cap[prev[v]]);
    for (let v = t; v !== s; v = to[prev[v] ^ 1]) {
      cap[prev[v]] -= push;
      cap[prev[v] ^ 1] += push;
    }
    flow += push;
    total += push * dist[t];
  }
  // lát cắt: đỉnh tới được từ s qua cạnh dư > 0
  const side = new Array(n).fill(false);
  const st = [s];
  side[s] = true;
  while (st.length) {
    const u = st.pop()!;
    for (const k of adj[u])
      if (cap[k] > EPS && !side[to[k]]) {
        side[to[k]] = true;
        st.push(to[k]);
      }
  }
  const cut: number[] = [];
  let cutCap = 0;
  edges.forEach((e, i) => {
    if (side[e.from] && !side[e.to]) {
      cut.push(i);
      cutCap += e.cap;
    }
  });
  return { flow, cost: total, edgeFlow: edges.map((_, i) => cap[2 * i + 1]), sourceSide: side, cut, cutCap };
}

export interface LpResult {
  status: "optimal" | "unbounded";
  x: number[];
  value: number;
  /** giá bóng của từng ràng buộc (đối ngẫu) */
  dual: number[];
}

/** max cᵀx với Ax ≤ b, x ≥ 0, b ≥ 0 — bảng đơn hình, quy tắc Bland */
export function simplex(c: number[], A: number[][], b: number[]): LpResult {
  const m = A.length;
  const n = c.length;
  const EPS = 1e-9;
  // bảng m × (n + m + 1): [A | I | b]; hàng mục tiêu z = −c
  const T: number[][] = A.map((row, i) => [...row, ...Array.from({ length: m }, (_, j) => (i === j ? 1 : 0)), b[i]]);
  const z = [...c.map((v) => -v), ...new Array(m).fill(0), 0];
  const basis = Array.from({ length: m }, (_, i) => n + i);
  for (let guard = 0; guard < 10000; guard++) {
    // cột vào: chỉ số nhỏ nhất có hệ số âm (Bland)
    let col = -1;
    for (let j = 0; j < n + m; j++)
      if (z[j] < -EPS) {
        col = j;
        break;
      }
    if (col < 0) break;
    let row = -1;
    let best = Infinity;
    for (let i = 0; i < m; i++)
      if (T[i][col] > EPS) {
        const r = T[i][n + m] / T[i][col];
        if (r < best - EPS || (Math.abs(r - best) <= EPS && basis[i] < basis[row])) {
          best = r;
          row = i;
        }
      }
    if (row < 0) return { status: "unbounded", x: [], value: Infinity, dual: [] };
    const p = T[row][col];
    for (let j = 0; j <= n + m; j++) T[row][j] /= p;
    for (let i = 0; i < m; i++)
      if (i !== row && Math.abs(T[i][col]) > EPS) {
        const f = T[i][col];
        for (let j = 0; j <= n + m; j++) T[i][j] -= f * T[row][j];
      }
    const f = z[col];
    for (let j = 0; j <= n + m; j++) z[j] -= f * T[row][j];
    basis[row] = col;
  }
  const x = new Array(n).fill(0);
  basis.forEach((v, i) => {
    if (v < n) x[v] = T[i][n + m];
  });
  return { status: "optimal", x, value: z[n + m], dual: Array.from({ length: m }, (_, i) => z[n + i]) };
}

/** trình bày gọn: phần trăm đạt so với tối ưu (0 nếu tối ưu ≤ 0) */
export const pctOf = (measured: number, optimum: number) => (optimum > 0 ? Math.max(0, Math.min(1.5, measured / optimum)) * 100 : 0);
