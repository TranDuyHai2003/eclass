/**
 * Câu hỏi "Pháo Đài Pha Lê" (docs/ai-reviews/phao-dai/PLAN.md mục 3): mỗi chủ đề × 300 seed — 4 phương án khác nhau,
 * đúng một đáp án, đáp án kiểm lại bằng cách TÍNH ĐỘC LẬP (không dùng lại công thức của bộ sinh); vé chấm ở máy chủ.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { TOPICS, frac, generateQuestion, poly, publicQuestion } from "@/lib/phao-dai/questions";
import { issueToken, readToken } from "@/lib/phao-dai/token";
import { PhaoDaiError, checkAnswer, nextQuestion, rateLimit } from "@/lib/phao-dai/service";

const SEEDS = Array.from({ length: 300 }, (_, i) => i * 7919 + 13);
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps;

/** Kiểm đáp án bằng cách khác với bộ sinh */
const VERIFY: Record<string, (p: Record<string, unknown>, v: unknown) => boolean> = {
  parabola: ({ a, b, c }, v) => {
    const [h, k] = v as number[];
    const f = (x: number) => (a as number) * x * x + (b as number) * x + (c as number);
    // đỉnh = điểm có f(h±ε) cùng lệch một phía so với f(h)
    return near(f(h), k) && (f(h + 1e-3) - k) * (f(h - 1e-3) - k) > 0;
  },
  dot: ({ u, v: w }, v) => {
    const [a, b] = u as number[];
    const [c, d] = w as number[];
    const cos = Math.cos(Math.atan2(b, a) - Math.atan2(d, c));
    return near(Math.hypot(a, b) * Math.hypot(c, d) * cos, v as number, 1e-6);
  },
  distance2: ({ A, B }, v) => near(Math.hypot((B as number[])[0] - (A as number[])[0], (B as number[])[1] - (A as number[])[1]), v as number),
  counting: ({ n, k, kind }, v) => {
    // Đếm bằng liệt kê
    let cnt = 0;
    const rec = (used: number[], depth: number) => {
      if (depth === k) {
        cnt++;
        return;
      }
      for (let i = 0; i < (n as number); i++) {
        if (used.includes(i)) continue;
        if (kind === "C" && used.length && i < used[used.length - 1]) continue;
        rec([...used, i], depth + 1);
      }
    };
    rec([], 0);
    return cnt === v;
  },
  dice: ({ s }, v) => {
    const [p, q] = v as number[];
    let hit = 0;
    for (let i = 0; i < 36; i++) if ((i % 6) + 1 + Math.floor(i / 6) + 1 === s) hit++;
    return p * 36 === hit * q;
  },
  mean: ({ xs }, v) => near((xs as number[]).reduce((a, b) => a + b, 0) / (xs as number[]).length, v as number),
  trig: ({ fn, deg }, v) => {
    const rad = ((deg as number) * Math.PI) / 180;
    const x = fn === "sin" ? Math.sin(rad) : fn === "cos" ? Math.cos(rad) : Math.tan(rad);
    return near(x, v as number, 1e-9);
  },
  arith: ({ u1, d, n }, v) => {
    let u = u1 as number;
    for (let i = 1; i < (n as number); i++) u += d as number;
    return u === v;
  },
  geom: ({ u1, q, n }, v) => {
    let u = u1 as number;
    for (let i = 1; i < (n as number); i++) u *= q as number;
    return u === v;
  },
  log: ({ a, k }, v) => near(Math.log((a as number) ** (k as number)) / Math.log(a as number), v as number, 1e-9),
  limit: ({ a, b, c, d }, v) => {
    const x = 1e9;
    return near(((a as number) * x + (b as number)) / ((c as number) * x + (d as number)), v as number, 1e-6);
  },
  derivative: ({ a, b, c, d, x0 }, v) => {
    const f = (x: number) => (a as number) * x ** 3 + (b as number) * x * x + (c as number) * x + (d as number);
    const h = 1e-4;
    return near((f((x0 as number) + h) - f((x0 as number) - h)) / (2 * h), v as number, 1e-4);
  },
  extremum: ({ p, q, sign, ask }, v) => {
    const f = (x: number) => (sign as number) * (x ** 3 - 3 * (p as number) ** 2 * x) + (q as number);
    const x = v as number;
    const e = 1e-3;
    const isMax = f(x) > f(x - e) && f(x) > f(x + e);
    const isMin = f(x) < f(x - e) && f(x) < f(x + e);
    return ask === "max" ? isMax : isMin;
  },
  antiderivative: ({ a, n }, v) => {
    // Đạo hàm số của F(x) = k x^m phải bằng a x^n tại vài điểm
    const [k, mm] = v as number[];
    return [0.5, 1.3, 2].every((x) => {
      const h = 1e-5;
      const dF = (k * (x + h) ** mm - k * (x - h) ** mm) / (2 * h);
      return near(dF, (a as number) * x ** (n as number), 1e-3);
    });
  },
  integral: ({ a, b, k }, v) => {
    // Simpson trên hàm bậc nhất: đúng tuyệt đối
    const f = (x: number) => 2 * (a as number) * x + (b as number);
    const K = k as number;
    return near((K / 6) * (f(0) + 4 * f(K / 2) + f(K)), v as number);
  },
  sphere: ({ a, b, c, R2 }, v) => {
    const { center, R2: r2 } = v as { center: number[]; R2: number };
    // điểm (a + √R2, b, c) nằm trên mặt cầu
    const P = [(a as number) + Math.sqrt(R2 as number), b as number, c as number];
    return center.join() === [a, b, c].join() && near((P[0] - center[0]) ** 2 + (P[1] - center[1]) ** 2 + (P[2] - center[2]) ** 2, r2);
  },
  distance3: ({ A, B }, v) => near(Math.hypot(...(A as number[]).map((x, i) => (B as number[])[i] - x)), v as number),
};

describe("Bộ sinh câu hỏi", () => {
  test("đủ 17 chủ đề, đủ 3 lớp, mỗi chủ đề có bộ kiểm độc lập", () => {
    assert.equal(TOPICS.length, 17);
    assert.deepEqual([...new Set(TOPICS.map((t) => t.grade))].sort(), [10, 11, 12]);
    for (const t of TOPICS) assert.ok(VERIFY[t.id], `thiếu bộ kiểm cho ${t.id}`);
  });

  for (const t of TOPICS) {
    test(`${t.id}: 300 seed — 4 phương án khác nhau, một đáp án, đáp án đúng khi tính độc lập`, () => {
      for (const seed of SEEDS) {
        const q = generateQuestion(t.id, seed);
        assert.equal(q.options.length, 4, `${t.id}#${seed}`);
        assert.equal(new Set(q.options).size, 4, `${t.id}#${seed} trùng phương án: ${q.options.join(" | ")}`);
        assert.ok(q.correct >= 0 && q.correct < 4);
        assert.ok(VERIFY[t.id](q.params, q.value), `${t.id}#${seed} đáp án sai: ${JSON.stringify(q.params)} → ${JSON.stringify(q.value)}`);
        assert.ok(!/NaN|undefined|Infinity(?!\})/.test(q.stem + q.options.join("")), `${t.id}#${seed} chữ hỏng: ${q.stem} ${q.options}`);
        assert.equal((q.stem.match(/\$/g) ?? []).length % 2, 0, `${t.id}#${seed} lệch dấu $`);
      }
    });
  }

  test("cùng chủ đề + seed ⇒ cùng câu (máy chủ chấm bằng cách sinh lại)", () => {
    for (const t of TOPICS) assert.deepEqual(generateQuestion(t.id, 42), generateQuestion(t.id, 42));
  });

  test("phần gửi xuống máy học sinh không có đáp án / lời giải / tham số", () => {
    const p = publicQuestion(generateQuestion("derivative", 7)) as Record<string, unknown>;
    assert.deepEqual(Object.keys(p).sort(), ["options", "stem", "topic", "topicName"]);
  });

  test("định dạng: phân số tối giản, dấu; đa thức bỏ hệ số 0 / 1", () => {
    assert.equal(frac(6, 36), "\\frac{1}{6}");
    assert.equal(frac(-4, 6), "-\\frac{2}{3}");
    assert.equal(frac(3, -6), "-\\frac{1}{2}");
    assert.equal(frac(8, 4), "2");
    assert.equal(frac(0, 5), "0");
    assert.equal(poly([1, -3, 0, 2]), "x^{3} - 3x^{2} + 2");
    assert.equal(poly([-1, 0, 1]), "-x^{2} + 1");
    assert.equal(poly([0, 0]), "0");
  });
});

describe("Vé + chấm ở máy chủ", () => {
  test("phát câu → chấm đúng / sai / hết giờ; trả đáp án + lời giải sau khi nộp", () => {
    const q = nextQuestion("u1", ["dot"], 1_000);
    assert.equal(q.topic, "dot");
    assert.ok(!("correct" in q) && !("explain" in q));
    const t = readToken(q.token, "u1", 2_000);
    assert.ok(t.ok);
    const right = t.ok ? generateQuestion(t.topic, t.seed).correct : -1;
    const ok = checkAnswer("u1", q.token, right, 2_000);
    assert.equal(ok.correct, true);
    assert.equal(ok.correctIndex, right);
    assert.match(ok.explain, /\$/);
    assert.equal(checkAnswer("u1", q.token, (right + 1) % 4, 2_000).correct, false);
    assert.equal(checkAnswer("u1", q.token, -1, 2_000).correct, false);
  });

  test("chủ đề lạ bị bỏ; không chọn gì = mọi chủ đề", () => {
    assert.equal(nextQuestion("u2", ["khong-co", "log"], 1_000).topic, "log");
    const any = nextQuestion("u2", [], 1_000).topic;
    assert.ok(TOPICS.some((t) => t.id === any));
  });

  test("vé của người khác / hết hạn / bị sửa / rác → từ chối", () => {
    const tok = issueToken("dot", 5, "u3", 1_000);
    assert.equal(readToken(tok, "u4", 2_000).ok, false);
    assert.equal(readToken(tok, "u3", 1_000 + 11 * 60_000).ok, false);
    const [body, sig] = tok.split(".");
    const forged = Buffer.from(JSON.stringify({ t: "dot", s: 6, u: "u3", e: 9e15 })).toString("base64url");
    assert.equal(readToken(`${forged}.${sig}`, "u3", 2_000).ok, false);
    assert.equal(readToken(`${body}.x${sig.slice(1)}`, "u3", 2_000).ok, false);
    assert.equal(readToken("rac", "u3", 2_000).ok, false);
    assert.equal(readToken(12, "u3", 2_000).ok, false);
    assert.throws(() => checkAnswer("u3", tok, 9, 2_000), (e: unknown) => e instanceof PhaoDaiError && e.status === 400);
  });

  test("giới hạn 90 câu / phút / người", () => {
    for (let i = 0; i < 90; i++) rateLimit("rl-user", 5_000);
    assert.throws(() => rateLimit("rl-user", 5_000), (e: unknown) => e instanceof PhaoDaiError && e.status === 429);
    rateLimit("rl-user", 5_000 + 61_000);
  });
});
