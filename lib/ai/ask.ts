import { prisma } from "@/lib/prisma";
import { normalizeCdnUrl } from "@/lib/cdn-url";
import { readAiConfig } from "./config";
import { getAi, type Problem } from "./provider";
import { aiUsesToday, checkIpRate } from "./quota";
import { examInProgress, inLiveExam } from "./lookup";
import { findCandidates, videoCards, visibleCourseIds, type VideoCard } from "./search";

/**
 * Hỏi AI (docs/ai-reviews/ai-tim-bai/PLAN.md mục 5): quyền & hạn mức → đường tắt map (0 đ) → đọc đề → tìm ứng viên
 * (vector + chữ, lọc khoá) → AI chọn + gợi ý → log. Logic tách khỏi route để test (tests/ai-ask.test.ts).
 */

export type AskErrorCode = "DISABLED" | "QUOTA" | "INPUT" | "FORBIDDEN" | "UPSTREAM" | "RATE";
export class AskError extends Error {
  constructor(public code: AskErrorCode, message: string) {
    super(message);
  }
}
export const ASK_STATUS: Record<AskErrorCode, number> = { DISABLED: 503, QUOTA: 429, INPUT: 400, FORBIDDEN: 403, UPSTREAM: 502, RATE: 429 };

export type AskInput = {
  userId: string;
  source: "button" | "chat";
  questionId?: string | null;
  text?: string | null;
  imageUrl?: string | null;
  /** Có map sẵn nhưng học sinh vẫn muốn AI gợi ý hướng giải */
  wantGuide?: boolean;
  ip?: string;
};

export type AskResult = {
  logId: string;
  /** "map" = đoạn thầy nối sẵn, không gọi AI; "ai" = AI chọn */
  kind: "map" | "ai";
  guide: string | null;
  videos: VideoCard[];
  /** Đề bài AI đã đọc (ảnh → chữ) để học sinh kiểm */
  problem: string | null;
  remaining: number;
  limit: number;
};

const MAX_TEXT = 2000;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

async function fetchImage(url: string): Promise<{ data: string; mimeType: string }> {
  const cdn = normalizeCdnUrl(url);
  let u: URL;
  try {
    u = new URL(cdn ?? "");
  } catch {
    throw new AskError("INPUT", "Ảnh phải là ảnh đã tải lên web.");
  }
  const allowed = new URL(normalizeCdnUrl("https://cdn.teacherduc.me/x")!).hostname;
  if (u.protocol !== "https:" || u.hostname !== allowed) throw new AskError("INPUT", "Ảnh phải là ảnh đã tải lên web.");
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10_000);
  try {
    const res = await fetch(u, { signal: ctrl.signal });
    if (!res.ok) throw new AskError("INPUT", "Không tải được ảnh.");
    const mimeType = (res.headers.get("content-type") || "").split(";")[0].trim();
    if (!/^image\/(jpeg|png|webp)$/.test(mimeType)) throw new AskError("INPUT", "Ảnh phải là JPG, PNG hoặc WEBP.");
    // Biết trước kích thước thì chặn ngay, không tải cả tệp lớn về rồi mới bỏ
    const declared = Number(res.headers.get("content-length") || 0);
    if (declared > MAX_IMAGE_BYTES) throw new AskError("INPUT", "Ảnh quá lớn (tối đa 2 MB).");
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_IMAGE_BYTES) throw new AskError("INPUT", "Ảnh quá lớn (tối đa 2 MB).");
    return { data: buf.toString("base64"), mimeType };
  } catch (e) {
    if (e instanceof AskError) throw e;
    throw new AskError("INPUT", "Không tải được ảnh.");
  } finally {
    clearTimeout(timer);
  }
}

export async function ask(input: AskInput, now = new Date()): Promise<AskResult> {
  const questionId = input.questionId?.trim() || null;
  const text = (input.text ?? "").trim().slice(0, MAX_TEXT);
  // Các truy vấn không phụ thuộc nhau → chạy song song (đường tắt map là lượt nhiều nhất, cần nhanh)
  const [user, config, liveExam, q] = await Promise.all([
    prisma.user.findUnique({ where: { id: input.userId }, select: { id: true, role: true, isApproved: true, classId: true, level: true } }),
    readAiConfig(),
    inLiveExam(input.userId, now),
    questionId
      ? prisma.question.findUnique({
          where: { id: questionId },
          select: {
            section: { select: { test: { select: { id: true, type: true, lesson: { select: { chapter: { select: { courseId: true } } } }, course: { select: { id: true } } } } } },
            videoMaps: { select: { segmentId: true, segment: { select: { position: true, videoSource: true, title: true, exampleLatex: true, summary: true, tags: true, lesson: { select: { title: true } } } } } },
          },
        })
      : null,
  ]);
  if (!user) throw new AskError("FORBIDDEN", "Chưa đăng nhập.");
  const isTeacher = user.role === "TEACHER" || user.role === "ADMIN";
  if (!user.isApproved && !isTeacher) throw new AskError("FORBIDDEN", "Tài khoản chưa được duyệt.");
  // Đang trong giờ làm một bài kiểm tra → không hỏi gì cả (ô chat tự do, câu của đề khác cũng là đường lách)
  if (!isTeacher && liveExam) throw new AskError("FORBIDDEN", "Đang trong giờ làm bài kiểm tra — nộp bài xong rồi hỏi nhé.");
  const courseIds = await visibleCourseIds(user);

  // Câu trong đề → kiểm câu thuộc khoá được xem, lấy đoạn thầy đã nối (bài giảng trước, chữa BTVN sau; trong mỗi video theo thứ tự đoạn)
  let mapped: string[] = [];
  let mappedProblem: Problem | null = null;
  if (questionId) {
    if (!q) throw new AskError("INPUT", "Không tìm thấy câu hỏi.");
    const test = q.section.test;
    const courseId = test.lesson?.chapter.courseId ?? test.course?.id ?? null;
    if (courseIds !== null && (!courseId || !courseIds.includes(courseId))) throw new AskError("FORBIDDEN", "Câu này không thuộc khoá học của bạn.");
    // Đang làm bài kiểm tra (EXAM chưa nộp) → không gợi ý, không chỉ video; nộp bài xong xem ở màn kết quả
    if (!isTeacher && test.type === "EXAM" && (await examInProgress(user.id, test.id))) throw new AskError("FORBIDDEN", "Đang làm bài kiểm tra — nộp bài xong rồi hỏi nhé.");
    const maps = [...q.videoMaps].sort((a, b) => (a.segment.videoSource === b.segment.videoSource ? a.segment.position - b.segment.position : a.segment.videoSource === "LECTURE" ? -1 : 1));
    mapped = maps.map((m) => m.segmentId);
    const first = maps[0]?.segment;
    // Học sinh bấm "Gợi ý hướng giải" ở câu đã nối mà không gõ đề → lấy đề ví dụ thầy giảng trong đoạn làm đề bài
    if (first) mappedProblem = { latex: first.exampleLatex || first.title, topic: first.lesson.title, keywords: first.tags.slice(0, 10) };
  }

  // Đường tắt 0 đ: câu đã nối sẵn và không đòi gợi ý
  if (mapped.length && !input.wantGuide) {
    const videos = await videoCards(mapped);
    const log = await prisma.aiChatLog.create({ data: { userId: user.id, source: input.source, questionId, usedAi: false, segmentIds: mapped, ok: true, createdAt: now } });
    const used = await aiUsesToday(user.id, now);
    return { logId: log.id, kind: "map", guide: null, videos, problem: null, remaining: Math.max(0, config.dailyLimit - used), limit: config.dailyLimit };
  }

  const ai = getAi();
  if (!config.enabled || !ai) throw new AskError("DISABLED", "Trợ lý AI chưa bật.");
  const fromMapped = !text && !input.imageUrl && !!input.wantGuide && !!mappedProblem;
  if (!text && !input.imageUrl && !fromMapped) throw new AskError("INPUT", "Gõ đề bài hoặc gửi ảnh chụp đề.");
  const used = await aiUsesToday(user.id, now);
  if (used >= config.dailyLimit) throw new AskError("QUOTA", `Hôm nay bạn đã dùng hết ${config.dailyLimit} lượt hỏi AI. Mai hỏi tiếp nhé!`);
  // Chặn gửi dồn theo IP chỉ với lượt gọi AI (tốn tiền); lượt map / lỗi đầu vào không tính — cả lớp chung Wi-Fi vẫn đủ
  if (input.ip && !checkIpRate(input.ip, now.getTime())) throw new AskError("RATE", "Gửi quá nhanh, đợi một lát rồi thử lại.");

  const log = await prisma.aiChatLog.create({ data: { userId: user.id, source: input.source, questionId, inputText: text || null, imageUrl: input.imageUrl || null, usedAi: true, ok: false, createdAt: now } });
  try {
    let tokens = 0;
    let problem: Problem;
    if (input.imageUrl) {
      const image = await fetchImage(input.imageUrl);
      const r = await ai.readProblem({ text, image });
      tokens += r.tokens;
      problem = { latex: r.latex, topic: r.topic, keywords: r.keywords };
      if (!problem.latex) throw new AskError("INPUT", "AI không đọc được đề trong ảnh — chụp rõ hơn hoặc gõ đề giúp mình.");
    } else if (fromMapped) {
      problem = mappedProblem!;
    } else {
      problem = { latex: text, topic: "", keywords: [] };
    }
    const queryText = [problem.latex, problem.topic, problem.keywords.join(" ")].filter(Boolean).join("\n");
    const [vector] = await ai.embed([queryText], "query");
    const candidates = await findCandidates({ vector, embedModel: ai.embedModel, text: queryText, courseIds, limit: 12 });
    const r = await ai.answer(problem, candidates.map((c) => ({ id: c.id, lessonTitle: c.lessonTitle, title: c.title, exampleLatex: c.exampleLatex, summary: c.summary, tags: c.tags })));
    tokens += r.tokens;
    // Đoạn thầy nối sẵn (nếu có) đứng trước, rồi tới đoạn AI chọn
    const ids = [...new Set([...mapped, ...r.picks.map((p) => p.segmentId)])];
    const whyBy = new Map(r.picks.map((p) => [p.segmentId, p.why]));
    const videos = (await videoCards(ids)).map((v) => ({ ...v, why: whyBy.get(v.segmentId) }));
    await prisma.aiChatLog.update({ where: { id: log.id }, data: { inputText: fromMapped ? null : problem.latex || text || null, answer: r.guide, segmentIds: ids, tokens, ok: true } });
    return { logId: log.id, kind: "ai", guide: r.guide, videos, problem: input.imageUrl ? problem.latex : null, remaining: Math.max(0, config.dailyLimit - used - 1), limit: config.dailyLimit };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await prisma.aiChatLog.update({ where: { id: log.id }, data: { ok: false, error: msg.slice(0, 300) } }).catch(() => undefined);
    if (e instanceof AskError) throw e;
    console.error("[ai-ask]", e);
    throw new AskError("UPSTREAM", "AI đang bận, thử lại sau một lát (lượt này không bị trừ).");
  }
}

/** Học sinh bấm thẻ video → ghi lại để thống kê */
export async function recordClick(userId: string, logId: string, segmentId: string) {
  const r = await prisma.aiChatLog.updateMany({ where: { id: logId, userId, segmentIds: { has: segmentId } }, data: { clickedId: segmentId } });
  return r.count > 0;
}

/** Trạng thái cho ô Hỏi AI: bật chưa, còn mấy lượt, 20 lượt gần nhất */
export async function askStatus(userId: string, now = new Date()) {
  const [config, used, logs] = await Promise.all([
    readAiConfig(),
    aiUsesToday(userId, now),
    prisma.aiChatLog.findMany({ where: { userId, ok: true }, orderBy: { createdAt: "desc" }, take: 20, select: { id: true, inputText: true, answer: true, segmentIds: true, usedAi: true, createdAt: true } }),
  ]);
  const enabled = config.enabled && !!getAi();
  const cards = await videoCards([...new Set(logs.flatMap((l) => l.segmentIds))]);
  const by = new Map(cards.map((c) => [c.segmentId, c]));
  return {
    enabled,
    limit: config.dailyLimit,
    remaining: Math.max(0, config.dailyLimit - used),
    history: logs.map((l) => ({ id: l.id, inputText: l.inputText, answer: l.answer, usedAi: l.usedAi, createdAt: l.createdAt.toISOString(), videos: l.segmentIds.map((id) => by.get(id)).filter((c): c is VideoCard => !!c) })),
  };
}
