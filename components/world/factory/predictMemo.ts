/**
 * Chơi thử mù đợt 3 · F27: câu dự đoán đã trả lời được nhớ THEO MÀN (localStorage) — tải lại trang giữa màn không hỏi lại, thẻ kết quả
 * không còn ghi "Chưa dự đoán". Thuần (nhận kho lưu trữ) → test được.
 */
export const PREDICT_KEY = "world.factory.predict.v1";

type Store = Pick<Storage, "getItem" | "setItem">;

export function readPredicts(st: Pick<Storage, "getItem"> | null | undefined): Record<string, string> {
  try {
    const v = JSON.parse(st?.getItem(PREDICT_KEY) || "{}");
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    const out: Record<string, string> = {};
    for (const [k, x] of Object.entries(v)) if (typeof x === "string") out[k] = x;
    return out;
  } catch {
    return {};
  }
}

export function writePredict(st: Store | null | undefined, level: string, id: string) {
  try {
    const all = readPredicts(st);
    all[level] = id;
    st?.setItem(PREDICT_KEY, JSON.stringify(all));
  } catch {}
}

/**
 * Câu dự đoán khôi phục khi vào màn: đáp án đã lưu của màn, không có thì lần dự đoán đầu đã ghi trong tiến độ (lượt chấm trước); chỉ
 * nhận đáp án còn nằm trong các lựa chọn hiện tại (đề đổi → hỏi lại).
 */
export function restoredPredict(level: string, stored: Record<string, string>, firstPredict: string | undefined, options: { id: string }[] | undefined): string | null {
  if (!options?.length) return null;
  for (const v of [stored[level], firstPredict]) if (v && options.some((o) => o.id === v)) return v;
  return null;
}
