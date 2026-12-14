/** Phát câu hỏi / chấm cho "Pháo Đài Pha Lê" (gọi từ app/api/phao-dai/*; test: tests/phao-dai-questions.test.ts) */
import { randomInt } from "crypto";
import { TOPICS, generateQuestion, isTopic, publicQuestion } from "./questions";
import { issueToken, readToken } from "./token";

export class PhaoDaiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

// 90 câu / phút / người (trong bộ nhớ mỗi dyno) — đủ chơi nhanh, chặn gửi dồn
const hits = new Map<string, number[]>();
export function rateLimit(userId: string, now = Date.now(), limit = 90) {
  const recent = (hits.get(userId) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= limit) throw new PhaoDaiError(429, "Hỏi nhanh quá — nghỉ một chút nhé.");
  recent.push(now);
  hits.set(userId, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < 60_000)) hits.delete(k);
}

// Câu vừa hỏi mỗi người (để ngân hàng câu viết sẵn — ít câu — không lặp liền); trong bộ nhớ như rateLimit
const RECENT = 12;
const recentAsked = new Map<string, string[]>();

export function nextQuestion(userId: string, topics: unknown, now = Date.now()) {
  const list = Array.isArray(topics) ? topics.filter((t): t is string => typeof t === "string" && isTopic(t)) : [];
  const pool = list.length ? list : TOPICS.map((t) => t.id);
  rateLimit(userId, now);
  const seen = recentAsked.get(userId) ?? [];
  // bốc lại tối đa vài lần nếu trùng câu vừa hỏi (câu sinh bằng code gần như không trùng; câu ngân hàng thì có)
  let topic = "";
  let seed = 0;
  let q = null as ReturnType<typeof generateQuestion> | null;
  for (let tries = 0; tries < 40; tries++) {
    topic = pool[randomInt(pool.length)];
    seed = randomInt(1, 2 ** 31 - 1);
    q = generateQuestion(topic, seed);
    if (!seen.includes(`${topic}:${q.stem}`)) break;
  }
  seen.push(`${topic}:${q!.stem}`);
  recentAsked.set(userId, seen.slice(-RECENT));
  if (recentAsked.size > 5000) recentAsked.delete(recentAsked.keys().next().value!);
  return { token: issueToken(topic, seed, userId, now), ...publicQuestion(q!) };
}

/** choice = chỉ số phương án; -1 = hết giờ */
export function checkAnswer(userId: string, token: unknown, choice: unknown, now = Date.now()) {
  const t = readToken(token, userId, now);
  if (!t.ok) throw new PhaoDaiError(400, t.error);
  if (!isTopic(t.topic)) throw new PhaoDaiError(400, "Chủ đề không còn.");
  const c = typeof choice === "number" && Number.isInteger(choice) ? choice : -1;
  if (c < -1 || c > 3) throw new PhaoDaiError(400, "Phương án không hợp lệ.");
  const q = generateQuestion(t.topic, t.seed);
  return { correct: c === q.correct, correctIndex: q.correct, explain: q.explain };
}
