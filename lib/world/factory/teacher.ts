/**
 * Bảng giáo viên tối thiểu (Giai đoạn 2 · B3) — KHÔNG cần cơ sở dữ liệu mới: mọi thứ đi bằng MÃ CHUỖI (base64url của JSON có phiên bản,
 * kiểm hợp lệ, giới hạn kích thước) mà học sinh / giáo viên dán qua lại (tin nhắn lớp, tệp). Thuần TypeScript, test được.
 *  • Học sinh: `makeReport` từ tiến độ cục bộ (sao, cờ đạt / tối ưu / hiểu / sâu, kỷ lục từng trục) → `encodeReport` → gửi giáo viên.
 *  • Giáo viên: dán nhiều mã → `classSummary` theo màn: số em đã thử / đạt, phân bố sao, số em đạt ★3 / bài Sâu, SỐ LỜI GIẢI KHÁC NHAU
 *    (theo cặp kỷ lục vật tư C · mặt bằng F — hai bố cục khác cấu trúc gần như luôn khác cặp này), kỷ lục tốt nhất của lớp.
 *  • Giáo viên: `TeacherPlan` (màn GIAO + màn KHOÁ) → `encodePlan` → học sinh áp dụng; `levelGate` quyết định mở / khoá / được giao.
 * Đề xuất có DB (khi cần đồng bộ tự động): bảng `factory_progress(user_id, level_id, stars, flags, best jsonb, updated_at)` + `class_plan
 * (class_id, assigned text[], locked text[])`, đọc qua API lớp học sẵn có — xem PLAN.md "Giai đoạn 2 — B3".
 */

export interface ProgLite {
  pass?: boolean;
  opt?: boolean;
  insight?: boolean;
  deep?: boolean;
  runs?: number;
  best?: Record<string, number>;
}
export interface StudentReport {
  v: 1;
  name: string;
  /** thời điểm tạo (ms) */
  at: number;
  stars: Record<string, number>;
  prog: Record<string, ProgLite>;
}
export interface TeacherPlan {
  v: 1;
  title: string;
  /** màn được giao (hiện nhãn "Giao", lên đầu) */
  assigned: string[];
  /** màn khoá (không vào được dù đã mở theo thứ tự) */
  locked: string[];
  /** mở mọi màn không cần làm theo thứ tự (trừ màn khoá) */
  openAll?: boolean;
}

const MAX_CODE = 60000;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const idOk = (s: unknown): s is string => typeof s === "string" && /^[a-z0-9-]{1,24}$/i.test(s);

function b64urlEncode(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function b64urlDecode(s: string): string {
  const t = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(t + "===".slice((t.length + 3) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

/** báo cáo của học sinh từ tiến độ cục bộ (chỉ giữ trường cần cho bảng lớp) */
export function makeReport(name: string, stars: Record<string, number>, prog: Record<string, ProgLite>, at = Date.now()): StudentReport {
  const p: Record<string, ProgLite> = {};
  for (const [id, v] of Object.entries(prog)) {
    if (!idOk(id)) continue;
    const best: Record<string, number> = {};
    for (const [k, x] of Object.entries(v.best ?? {})) if (typeof x === "number" && Number.isFinite(x)) best[k] = Math.round(x * 100) / 100;
    p[id] = { pass: !!v.pass, opt: !!v.opt, insight: !!v.insight, deep: !!v.deep, runs: Math.max(0, Math.min(9999, v.runs ?? 0)), best };
  }
  const s: Record<string, number> = {};
  for (const [id, n] of Object.entries(stars)) if (idOk(id) && Number.isInteger(n)) s[id] = Math.max(0, Math.min(3, n));
  return { v: 1, name: name.trim().slice(0, 40) || "?", at, stars: s, prog: p };
}
export const encodeReport = (r: StudentReport) => "MNR1." + b64urlEncode(JSON.stringify(r));
export const encodePlan = (p: TeacherPlan) => "MNP1." + b64urlEncode(JSON.stringify(p));

/** giải mã + kiểm hợp lệ (mã lạ / sửa tay / quá lớn → null) */
export function decodeReport(code: string): StudentReport | null {
  const c = code.trim();
  if (!c.startsWith("MNR1.") || c.length > MAX_CODE) return null;
  try {
    const v = JSON.parse(b64urlDecode(c.slice(5)));
    if (!isObj(v) || v.v !== 1 || typeof v.name !== "string" || !isObj(v.stars) || !isObj(v.prog)) return null;
    return makeReport(v.name, v.stars as Record<string, number>, v.prog as Record<string, ProgLite>, typeof v.at === "number" ? v.at : 0);
  } catch {
    return null;
  }
}
export function decodePlan(code: string): TeacherPlan | null {
  const c = code.trim();
  if (!c.startsWith("MNP1.") || c.length > MAX_CODE) return null;
  try {
    const v = JSON.parse(b64urlDecode(c.slice(5)));
    if (!isObj(v) || v.v !== 1 || !Array.isArray(v.assigned) || !Array.isArray(v.locked)) return null;
    return { v: 1, title: typeof v.title === "string" ? v.title.slice(0, 60) : "", assigned: v.assigned.filter(idOk).slice(0, 64), locked: v.locked.filter(idOk).slice(0, 64), openAll: !!v.openAll };
  } catch {
    return null;
  }
}

export interface LevelRow {
  id: string;
  /** số em có dữ liệu màn này (đã chấm ≥ 1 lượt) / đạt hợp đồng / tối ưu / ★3 hiểu cơ chế / bài Sâu */
  tried: number;
  passed: number;
  opt: number;
  insight: number;
  deep: number;
  /** số em theo số sao 0..3 */
  starHist: [number, number, number, number];
  /** số lời giải khác nhau (cặp kỷ lục C · F) */
  structures: number;
  /** kỷ lục tốt nhất của lớp theo trục (nhỏ hơn = tốt hơn cho C / F; lớn hơn cho rate) */
  bestCost: number | null;
  bestFoot: number | null;
  bestRate: number | null;
  /** tổng số lượt chấm (độ bền thử nghiệm) */
  runs: number;
}

/** tổng hợp lớp theo thứ tự màn; một em gửi nhiều lần → giữ báo cáo MỚI NHẤT theo tên */
export function classSummary(reports: StudentReport[], order: string[]): { students: number; rows: LevelRow[] } {
  const latest = new Map<string, StudentReport>();
  for (const r of reports) {
    const k = r.name.toLowerCase();
    const o = latest.get(k);
    if (!o || r.at >= o.at) latest.set(k, r);
  }
  const rs = [...latest.values()];
  const rows = order.map((id) => {
    const row: LevelRow = { id, tried: 0, passed: 0, opt: 0, insight: 0, deep: 0, starHist: [0, 0, 0, 0], structures: 0, bestCost: null, bestFoot: null, bestRate: null, runs: 0 };
    const sigs = new Set<string>();
    for (const r of rs) {
      const p = r.prog[id];
      const st = r.stars[id] ?? 0;
      row.starHist[st]++;
      if (!p) continue;
      if ((p.runs ?? 0) > 0 || p.pass) row.tried++;
      if (p.pass) row.passed++;
      if (p.opt) row.opt++;
      if (p.insight) row.insight++;
      if (p.deep) row.deep++;
      row.runs += p.runs ?? 0;
      const b = p.best ?? {};
      if (p.pass && b.cost !== undefined && b.foot !== undefined) sigs.add(`${b.cost}|${b.foot}`);
      if (b.cost !== undefined) row.bestCost = row.bestCost === null ? b.cost : Math.min(row.bestCost, b.cost);
      if (b.foot !== undefined) row.bestFoot = row.bestFoot === null ? b.foot : Math.min(row.bestFoot, b.foot);
      if (b.rate !== undefined) row.bestRate = row.bestRate === null ? b.rate : Math.max(row.bestRate, b.rate);
    }
    row.structures = sigs.size;
    return row;
  });
  return { students: rs.length, rows };
}

/** cổng mở màn: khoá của giáo viên thắng mọi thứ; `openAll` bỏ ràng buộc thứ tự; mặc định mở khi màn trước có sao */
export function levelGate(id: string, order: string[], stars: Record<string, number>, plan: TeacherPlan | null): { open: boolean; reason: "teacher" | "prev" | null; assigned: boolean } {
  const assigned = !!plan?.assigned.includes(id);
  if (plan?.locked.includes(id)) return { open: false, reason: "teacher", assigned };
  const i = order.indexOf(id);
  if (plan?.openAll || assigned || i <= 0 || !!stars[order[i - 1]] || !!stars[id]) return { open: true, reason: null, assigned };
  return { open: false, reason: "prev", assigned };
}

/** bảng CSV (giáo viên mở bằng bảng tính) */
export function summaryCsv(sum: ReturnType<typeof classSummary>, names: Record<string, string>): string {
  const head = ["level", "name", "tried", "passed", "opt", "insight", "deep", "stars0", "stars1", "stars2", "stars3", "structures", "bestC", "bestF", "bestRate", "runs"];
  const esc = (v: unknown) => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [head.join(","), ...sum.rows.map((r) => [r.id, names[r.id] ?? "", r.tried, r.passed, r.opt, r.insight, r.deep, ...r.starHist, r.structures, r.bestCost ?? "", r.bestFoot ?? "", r.bestRate ?? "", r.runs].map(esc).join(","))].join("\n");
}
