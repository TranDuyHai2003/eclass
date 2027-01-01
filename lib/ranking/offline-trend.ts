/** Đo em nào đi lên, đi xuống so với chính em (thầy chốt 01/01/2027). Hàm thuần, chỉ tính trên máy chủ. */

/** Mọi mốc đo nằm ở đây */
export const TREND = {
  /** Chỉ xét bài nộp trong chừng này tuần */
  weeks: 8,
  /** Mức quen: trung bình tối đa `usualMax` bài trước đó, cần ít nhất `usualMin` bài */
  usualMax: 6,
  usualMin: 3,
  /** Dưới chừng này em cùng lớp thì không đo được độ khó, không dùng đề đó */
  minClassmates: 6,
  /** Điểm thô từ mức này thì điểm đã chỉnh không thấp hơn mức quen */
  topScore: 9.5,
  maxScore: 10,
  /** So `recent` bài mới nhất với các bài trước đó; dưới `minTests` bài là chưa đủ bài */
  recent: 3,
  minTests: 6,
  /** Lên / xuống: đổi từ `change` điểm, và ít nhất `agree` bài mới lệch mức quen trên `margin` */
  change: 1,
  agree: 2,
  margin: 0.3,
} as const;

export type Trend = "down" | "flat" | "up" | "few";

/** Một lượt làm đã chấm xong */
export interface TrendAttempt {
  studentId: string;
  testId: string;
  score: number;
  at: Date;
}

export interface TrendPoint {
  testId: string;
  raw: number;
  adjusted: number;
}

export interface StudentTrend {
  trend: Trend;
  /** Trung bình các bài mới trừ trung bình các bài trước đó; null khi chưa đủ bài */
  change: number | null;
  /** Mức quen trước các bài mới; null khi chưa đủ bài */
  usual: number | null;
  /** Các bài dùng để đo, cũ → mới */
  points: TrendPoint[];
}

const EPS = 1e-9;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const usualOf = (before: number[]) => (before.length < TREND.usualMin ? null : mean(before.slice(-TREND.usualMax)));

/** Điểm đã chỉnh; null = không dùng được đề này cho em */
function adjust(raw: number, usual: number | null, difficulty: number | undefined): number | null {
  if (usual === null) return raw; // ba bài đầu
  if (difficulty === undefined) return null;
  const adjusted = raw >= TREND.topScore ? Math.max(raw - difficulty, usual) : raw - difficulty;
  return Math.min(TREND.maxScore, Math.max(0, adjusted)); // vẫn nằm trong thang 10
}

/** Đo cả lớp. `attempts`: lượt đã chấm xong của các em CÙNG MỘT LỚP. */
export function classTrends(studentIds: string[], attempts: TrendAttempt[], now: Date): Map<string, StudentTrend> {
  const since = now.getTime() - TREND.weeks * 7 * 86_400_000;
  const mine = new Map(studentIds.map((id) => [id, new Map<string, TrendAttempt>()]));
  for (const a of attempts) {
    const t = a.at.getTime();
    if (t < since || t > now.getTime()) continue;
    const tests = mine.get(a.studentId);
    const old = tests?.get(a.testId);
    if (tests && (!old || old.at < a.at)) tests.set(a.testId, a);
  }

  const byTest = new Map<string, TrendAttempt[]>();
  for (const tests of mine.values()) for (const a of tests.values()) byTest.set(a.testId, [...(byTest.get(a.testId) ?? []), a]);
  // Đi lần lượt theo lúc cả lớp nộp (trung vị), vì độ khó của đề sau cần điểm đã chỉnh của đề trước
  const order = [...byTest]
    .filter(([, list]) => list.length >= TREND.minClassmates)
    .map(([id, list]) => ({ id, list, at: median(list.map((a) => a.at.getTime())) }))
    .sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));

  const difficulty = new Map<string, number>();
  const done = new Map<string, { at: number; adjusted: number }[]>();
  for (const { id, list } of order) {
    const rows = list.map((a) => {
      const before = (done.get(a.studentId) ?? []).filter((p) => p.at < a.at.getTime()).sort((x, y) => x.at - y.at);
      return { a, usual: usualOf(before.map((p) => p.adjusted)) };
    });
    const gaps = rows.flatMap(({ a, usual }) => (usual === null ? [] : [a.score - usual]));
    if (gaps.length >= TREND.minClassmates) difficulty.set(id, median(gaps));
    for (const { a, usual } of rows) {
      const adjusted = adjust(a.score, usual, difficulty.get(id));
      if (adjusted !== null) done.set(a.studentId, [...(done.get(a.studentId) ?? []), { at: a.at.getTime(), adjusted }]);
    }
  }

  // Có độ khó rồi thì tính lại từng em theo đúng thứ tự em nộp
  const usable = new Set(order.map((t) => t.id));
  const out = new Map<string, StudentTrend>();
  for (const [studentId, tests] of mine) {
    const points: (TrendPoint & { usual: number | null })[] = [];
    for (const a of [...tests.values()].sort((x, y) => x.at.getTime() - y.at.getTime() || x.testId.localeCompare(y.testId))) {
      if (!usable.has(a.testId)) continue;
      const usual = usualOf(points.map((p) => p.adjusted));
      const adjusted = adjust(a.score, usual, difficulty.get(a.testId));
      if (adjusted !== null) points.push({ testId: a.testId, raw: a.score, adjusted, usual });
    }
    out.set(studentId, judge(points));
  }
  return out;
}

function judge(all: (TrendPoint & { usual: number | null })[]): StudentTrend {
  const points = all.map(({ testId, raw, adjusted }) => ({ testId, raw, adjusted }));
  if (all.length < TREND.minTests) return { trend: "few", change: null, usual: null, points };
  const recent = all.slice(-TREND.recent);
  const usual = mean(all.slice(0, -TREND.recent).slice(-TREND.usualMax).map((p) => p.adjusted));
  const change = mean(recent.map((p) => p.adjusted)) - usual;
  const agree = (sign: 1 | -1) => recent.filter((p) => p.usual !== null && sign * (p.adjusted - p.usual) > TREND.margin + EPS).length >= TREND.agree;
  const trend = change <= -TREND.change + EPS && agree(-1) ? "down" : change >= TREND.change - EPS && agree(1) ? "up" : "flat";
  return { trend, change, usual, points };
}
