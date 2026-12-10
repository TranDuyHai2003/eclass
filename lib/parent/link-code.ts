/**
 * Mã liên kết phụ huynh ↔ con (PLAN L4): 8 ký tự bảng 31 chữ (bỏ 0/O, 1/I/L), hết hạn sau 7 ngày, dùng một lần,
 * chỉ lưu SHA-256. Tạo mã mới → mọi mã cũ chưa dùng của học sinh đó bị thu hồi.
 */
import { createHash, randomInt } from "crypto";
import { prisma } from "@/lib/prisma";
import { LINK_CODE_INVALID_MESSAGE, ParentError } from "./errors";
import { LINK_CODE_ALPHABET, LINK_CODE_LENGTH, LINK_CODE_TTL_DAYS, isLinkCodeShape, normalizeLinkCode } from "./shared";

import type { Tx } from "@/lib/points/engine";

export function generateLinkCode(): string {
  let s = "";
  for (let i = 0; i < LINK_CODE_LENGTH; i++) s += LINK_CODE_ALPHABET[randomInt(LINK_CODE_ALPHABET.length)];
  return s;
}
export const hashLinkCode = (code: string) => createHash("sha256").update(normalizeLinkCode(code)).digest("hex");

/** Học sinh được tạo mã / liên kết: đã duyệt, không demo, đúng vai học sinh */
/** Chốt 10/12: app chỉ cho học sinh học tại lớp (OFFLINE); online không tạo được mã */
const linkableWhere = { role: "STUDENT" as const, isApproved: true, isDemo: false, studentType: "OFFLINE" as const };

export interface CreatedCode {
  studentId: string;
  code: string;
  expiresAt: Date;
}

/** Tạo mã cho một học sinh (thầy hoặc chính học sinh). Học sinh chưa duyệt / demo → từ chối. */
export async function createLinkCode(studentId: string, createdById: string, now: Date = new Date()): Promise<CreatedCode> {
  const student = await prisma.user.findFirst({ where: { id: studentId, ...linkableWhere }, select: { id: true } });
  if (!student) throw new ParentError("VALIDATION", "Chỉ tạo được mã cho học sinh đã duyệt (không phải tài khoản demo).");
  const code = generateLinkCode();
  const expiresAt = new Date(now.getTime() + LINK_CODE_TTL_DAYS * 86_400_000);
  await prisma.$transaction([
    // Dọn mã chưa dùng đã hết hạn / bị thu hồi quá 30 ngày của học sinh này (không có cron riêng)
    prisma.parentLinkCode.deleteMany({ where: { studentId, usedAt: null, OR: [{ expiresAt: { lt: new Date(now.getTime() - 30 * 86_400_000) } }, { revokedAt: { lt: new Date(now.getTime() - 30 * 86_400_000) } }] } }),
    prisma.parentLinkCode.updateMany({ where: { studentId, usedAt: null, revokedAt: null }, data: { revokedAt: now } }),
    prisma.parentLinkCode.create({ data: { studentId, codeHash: hashLinkCode(code), createdById, expiresAt } }),
  ]);
  return { studentId, code, expiresAt };
}

/** Tạo mã cho nhiều học sinh một lượt (in phiếu cả lớp) — bỏ qua bạn không đủ điều kiện */
export async function createLinkCodes(studentIds: string[], createdById: string, now: Date = new Date()): Promise<CreatedCode[]> {
  const out: CreatedCode[] = [];
  for (const id of studentIds) {
    try {
      out.push(await createLinkCode(id, createdById, now));
    } catch (e) {
      if (!(e instanceof ParentError)) throw e;
    }
  }
  return out;
}

export interface CodePreview {
  studentId: string;
  childFirstName: string;
  childName: string;
  className: string | null;
  studentType: "ONLINE" | "OFFLINE";
}

/** Tên gọi (từ cuối của họ tên): "Nguyễn Văn An" → "An" */
export const firstNameOf = (name: string | null | undefined) => (name || "").trim().split(/\s+/).pop() || "con";

/**
 * Mã còn hiệu lực → thông tin vừa đủ để phụ huynh nhận ra con (không có id). Không đánh dấu đã dùng.
 * Mã sai / hết hạn / đã dùng / thu hồi / học sinh không còn đủ điều kiện → LINK_CODE_INVALID (một câu chung).
 */
export async function previewLinkCode(input: string, now: Date = new Date()): Promise<CodePreview> {
  const code = normalizeLinkCode(input);
  if (!isLinkCodeShape(code)) throw new ParentError("LINK_CODE_INVALID", LINK_CODE_INVALID_MESSAGE);
  const row = await prisma.parentLinkCode.findUnique({
    where: { codeHash: hashLinkCode(code) },
    select: { usedAt: true, revokedAt: true, expiresAt: true, student: { select: { id: true, name: true, studentType: true, role: true, isApproved: true, isDemo: true, studyClass: { select: { name: true } } } } },
  });
  const s = row?.student;
  if (!row || !s || row.usedAt || row.revokedAt || row.expiresAt <= now || s.role !== "STUDENT" || !s.isApproved || s.isDemo) {
    throw new ParentError("LINK_CODE_INVALID", LINK_CODE_INVALID_MESSAGE);
  }
  return { studentId: s.id, childFirstName: firstNameOf(s.name), childName: s.name || "Học sinh", className: s.studyClass?.name ?? null, studentType: s.studentType };
}

/**
 * Đánh dấu mã đã dùng TRONG giao dịch của người gọi. updateMany có điều kiện → hai người nhập cùng một mã cùng lúc
 * thì chỉ một người được (người kia thấy count = 0 → LINK_CODE_INVALID). Trả về studentId.
 */
export async function consumeLinkCode(tx: Tx, input: string, now: Date = new Date()): Promise<string> {
  const preview = await previewLinkCode(input, now);
  const r = await tx.parentLinkCode.updateMany({
    where: { codeHash: hashLinkCode(input), usedAt: null, revokedAt: null, expiresAt: { gt: now } },
    data: { usedAt: now },
  });
  if (r.count !== 1) throw new ParentError("LINK_CODE_INVALID", LINK_CODE_INVALID_MESSAGE);
  return preview.studentId;
}

/** Mã còn hiệu lực của học sinh (để web hiện "có mã còn hạn tới …"; không hiện lại mã vì chỉ lưu băm) */
export async function activeCodeOf(studentId: string, now: Date = new Date()) {
  return prisma.parentLinkCode.findFirst({
    where: { studentId, usedAt: null, revokedAt: null, expiresAt: { gt: now } },
    orderBy: { createdAt: "desc" },
    select: { expiresAt: true, createdAt: true },
  });
}
