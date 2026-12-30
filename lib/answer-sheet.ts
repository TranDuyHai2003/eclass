/** Phần tính toán của phiếu trả lời ở trang làm bài (không đụng trình duyệt → có test riêng). */

export type AnswerValue = string | Record<string, string> | undefined;
type Q = { id: string; type: string; subQuestions: { id: string }[] };
export type QuestionKind = "choice" | "trueFalse" | "short" | "essay" | "group" | "unknown";

export function kindOf(q: { type?: string | null }): QuestionKind {
  switch ((q.type ?? "MULTIPLE_CHOICE").trim().toUpperCase()) {
    case "MULTIPLE_CHOICE":
    case "MCQ":
    case "MULTIPLE_CHOICE_SINGLE":
      return "choice";
    case "TRUE_FALSE":
      return "trueFalse";
    case "SHORT_ANSWER":
      return "short";
    case "ESSAY":
      return "essay";
    case "MULTIPLE_CHOICE_GROUP":
      return "group";
    default:
      return "unknown";
  }
}

export const partLetter = (i: number) => String.fromCharCode(97 + i);

/** Câu đúng sai làm dở: các ý còn trống ("a", "d"). Chưa làm ý nào thì trả rỗng (đó là câu chưa làm). */
export function missingParts(q: Q, v: AnswerValue): string[] {
  if (kindOf(q) !== "group" || !v || typeof v === "string") return [];
  const empty = q.subQuestions.flatMap((s, i) => (v[s.id] ? [] : [partLetter(i)]));
  return empty.length === q.subQuestions.length ? [] : empty;
}

export function isAnswered(q: Q, v: AnswerValue): boolean {
  if (kindOf(q) === "group") return !!v && typeof v === "object" && q.subQuestions.length > 0 && q.subQuestions.every((s) => !!v[s.id]);
  return typeof v === "string" && v.trim() !== "";
}

const KIND_TITLE: Partial<Record<QuestionKind, string>> = { choice: "Trắc nghiệm", trueFalse: "Đúng sai", group: "Đúng sai", short: "Trả lời ngắn", essay: "Tự luận" };

/** "Dạng 2: Mặt phẳng và mặt cầu" → { short: "Dạng 2", title: "Mặt phẳng và mặt cầu" }; phần không có tên thì gọi theo loại câu */
export function partTitle(name: string, index: number, questions: { type: string }[]): { short: string; title: string } {
  const m = /^\s*(dạng|phần|kiểu)\s+(\d+|[ivx]+)(?![\p{L}\d])\s*[:.)–-]*\s*(.*)$/iu.exec(name ?? "");
  const word = m ? m[1][0].toUpperCase() + m[1].slice(1).toLowerCase() : "Phần";
  const kinds = [...new Set(questions.map(kindOf))];
  const byKind = kinds.length === 1 ? (KIND_TITLE[kinds[0]] ?? "") : "";
  return { short: `${word} ${m ? m[2].toUpperCase() : index + 1}`, title: (m ? m[3] : (name ?? "")).trim() || byKind || "Bài tập" };
}

/**
 * Đề đánh số liền mạch qua các phần (Dạng 2 bắt đầu từ Câu 6) hay đánh lại từ 1? `labels` là nhãn dò được trong PDF
 * ("Câu 6") theo id câu. Chưa dò được: phần tên "Dạng …" thường đánh liền, còn lại đánh lại từ 1 như phiếu cũ.
 */
export function isContinuous(sections: { name: string; questions: { id: string }[] }[], labels: Record<string, string | undefined>): boolean {
  let before = sections[0]?.questions.length ?? 0;
  let run = 0;
  let restart = 0;
  for (const s of sections.slice(1)) {
    s.questions.forEach((q, i) => {
      const n = Number(/\d+/.exec(labels[q.id] ?? "")?.[0]);
      if (n === before + i + 1) run++;
      else if (n === i + 1) restart++;
    });
    before += s.questions.length;
  }
  if (run !== restart) return run > restart;
  return sections.length > 1 && sections.every((s) => /^\s*dạng\s/iu.test(s.name));
}
