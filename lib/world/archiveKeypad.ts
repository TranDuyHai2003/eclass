/**
 * Thư khố — "Cửa bàn giao" có bàn phím số (thuần + test). Một phần các cửa niêm phong của Phòng Đối soát gắn bàn phím: nhập đúng
 * "mã đối soát" (lời giải một bài toán ngắn in trên phiếu dán cạnh cửa) → khe bàn giao nhả một phiếu, đèn bàn phím chuyển xanh,
 * hồ sơ được đối soát (sự kiện thứ hai sau nhặt trang — Người thủ thư hiện ra chỉ đường).
 *
 * Họ câu đố lấy từ RESEARCH_EXPANSION.md §5 ("Họ câu đố"): dãy cách đều (nêu rõ bước đều), số học mô-đun (vòng pha), nhân đôi /
 * nhân ba (đếm số lần — log), vectơ cộng (mã hai chữ số), tổ hợp chọn 2, BCNN (hai đèn cùng chớp). Tầng sâu khó dần.
 * Công bằng: mỗi bài một đáp số nguyên dương duy nhất ≤ 4 chữ số; sai hai lần → gợi ý 1 ("điều cần so"), sai bốn lần → gợi ý 2
 * (ví dụ số nhỏ hơn). Sai không mất gì ngoài một lần thử (không khoá cửa).
 */
import type { Lang } from "./i18n";
import { CELL, DIR_X, DIR_Z, edgeKind, HALF, hash3, type EpochFn } from "./archiveLayout";

export type KeypadFamily = "arith" | "mod" | "pow" | "vec" | "comb" | "lcm";
export const FAMILIES: readonly KeypadFamily[] = ["arith", "mod", "pow", "vec", "comb", "lcm"];

export type KeypadPuzzle = {
  family: KeypadFamily;
  /** số liệu của bài (để test tính lại độc lập) */
  n: readonly number[];
  answer: number;
  text: Record<Lang, string>;
  hint1: Record<Lang, string>;
  hint2: Record<Lang, string>;
};

/** khoá cạnh cửa (duy nhất cho mỗi cạnh giữa hai ô; trùng cách edgeKind băm cửa) */
export const doorKey = (i: number, j: number, d: number) => [i * 2 + DIR_X[d], j * 2 + DIR_Z[d]] as const;

/** cửa niêm phong (i, j, d) có bàn phím? ~45 % cửa niêm phong; tất định theo cạnh + tầng */
export function isKeypadDoor(i: number, j: number, d: number, floor: number, ep?: EpochFn): boolean {
  if (edgeKind(i, j, d, ep) !== 2) return false;
  const [a, b] = doorKey(i, j, d);
  return hash3(a, b, 131 + floor * 7) < 0.45;
}

/** cửa niêm phong gần (x, z) nhất (trong ô đang đứng, bán kính r tới tâm mặt cửa), hoặc null */
export function nearSealedDoor(x: number, z: number, ep?: EpochFn, r = 1.6): { i: number; j: number; d: number; x: number; z: number } | null {
  const ci = Math.round(x / CELL);
  const cj = Math.round(z / CELL);
  let best: { i: number; j: number; d: number; x: number; z: number } | null = null;
  let bd = r;
  for (let d = 0; d < 4; d++) {
    if (edgeKind(ci, cj, d, ep) !== 2) continue;
    const ex = ci * CELL + DIR_X[d] * HALF;
    const ez = cj * CELL + DIR_Z[d] * HALF;
    const dd = Math.hypot(x - ex, z - ez);
    if (dd < bd) {
      bd = dd;
      best = { i: ci, j: cj, d, x: ex, z: ez };
    }
  }
  return best;
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
const lcm = (a: number, b: number) => (a / gcd(a, b)) * b;
/** số nguyên trong [lo, hi] từ băm (tất định) */
const pick = (a: number, b: number, salt: number, lo: number, hi: number) => lo + Math.floor(hash3(a, b, salt) * (hi - lo + 1));
const PHASES = ["A", "B", "C", "D", "E", "F", "G"];

/** bài toán của cửa (ex, ez = doorKey) ở tầng `floor` — tất định */
export function keypadPuzzle(ex: number, ez: number, floor: number): KeypadPuzzle {
  // tầng 0–1: 4 họ dễ; sâu hơn: thêm tổ hợp + BCNN
  const pool = floor <= 1 ? FAMILIES.slice(0, 4) : FAMILIES;
  const family = pool[Math.floor(hash3(ex, ez, 211 + floor) * pool.length)];
  const hard = Math.min(1, floor / 6);
  const s = 300 + floor * 17;
  switch (family) {
    case "arith": {
      const a = pick(ex, ez, s + 1, 3, 40);
      const d = pick(ex, ez, s + 2, 2, 9 + Math.round(hard * 8));
      const k = pick(ex, ez, s + 3, 8, 15 + Math.round(hard * 20));
      const ans = a + (k - 1) * d;
      const seq = [0, 1, 2, 3].map((t) => a + t * d).join(", ");
      return {
        family,
        n: [a, d, k],
        answer: ans,
        text: {
          vi: `Lịch vận hành ghi các mốc giờ cách đều nhau: ${seq}, … Mốc thứ ${k} là bao nhiêu?`,
          en: `The duty log lists evenly spaced checkpoints: ${seq}, … What is checkpoint number ${k}?`,
        },
        hint1: { vi: "So hai mốc liền nhau: mỗi lần tăng thêm bao nhiêu?", en: "Compare two neighbouring checkpoints: how much is added each time?" },
        hint2: {
          vi: `Mốc thứ 1 là ${a}; từ mốc 1 tới mốc ${k} phải cộng thêm ${k - 1} lần bước tăng.`,
          en: `Checkpoint 1 is ${a}; to get from checkpoint 1 to checkpoint ${k} you add the step ${k - 1} times.`,
        },
      };
    }
    case "mod": {
      const p = pick(ex, ez, s + 1, 3, 4 + Math.round(hard * 3));
      const N = pick(ex, ez, s + 2, 17, 60 + Math.round(hard * 300));
      const ph = PHASES.slice(0, p).join(" → ");
      return {
        family,
        n: [p, N],
        answer: (N % p) + 1,
        text: {
          vi: `Đèn hành lang lặp ${p} pha: ${ph} → ${PHASES[0]} → … Tiếng chuông số 0 rơi vào pha ${PHASES[0]}. Chuông số ${N} rơi vào pha thứ mấy? (nhập 1 cho ${PHASES[0]}, 2 cho ${PHASES[1]}…)`,
          en: `The corridor lamps cycle through ${p} phases: ${ph} → ${PHASES[0]} → … Bell number 0 falls on phase ${PHASES[0]}. Which phase does bell number ${N} fall on? (enter 1 for ${PHASES[0]}, 2 for ${PHASES[1]}…)`,
        },
        hint1: { vi: `Cứ ${p} chuông thì quay lại pha ${PHASES[0]}. Chỉ phần dư mới quan trọng.`, en: `Every ${p} bells the cycle returns to ${PHASES[0]}. Only the remainder matters.` },
        hint2: {
          vi: `${N} chia ${p} được ${Math.floor(N / p)}, dư ${N % p}. Dư 0 là pha ${PHASES[0]}, dư 1 là pha ${PHASES[1]}…`,
          en: `${N} ÷ ${p} = ${Math.floor(N / p)} remainder ${N % p}. Remainder 0 is ${PHASES[0]}, remainder 1 is ${PHASES[1]}…`,
        },
      };
    }
    case "pow": {
      const b = hash3(ex, ez, s + 1) < 0.6 - hard * 0.3 ? 2 : 3;
      const k = pick(ex, ez, s + 2, 4, b === 2 ? 8 + Math.round(hard * 4) : 6);
      const c = pick(ex, ez, s + 3, 1, 3);
      const v = c * b ** k;
      const seq = [0, 1, 2, 3].map((t) => c * b ** t).join(", ");
      return {
        family,
        n: [b, k, c],
        answer: k,
        text: {
          vi: `Máy đo ghi cường độ tín hiệu, mỗi bước nhân ${b}: ${seq}, … Sau bao nhiêu bước thì đạt ${v}?`,
          en: `A meter logs the signal strength, multiplied by ${b} each step: ${seq}, … After how many steps does it reach ${v}?`,
        },
        hint1: { vi: `Đếm số lần nhân ${b} để đi từ ${c} tới ${v}.`, en: `Count how many times you multiply by ${b} to get from ${c} to ${v}.` },
        hint2: {
          vi: `Ví dụ nhỏ: ${c} → ${c * b} → ${c * b * b} là 2 bước. Cứ nhân tiếp cho tới ${v} và đếm.`,
          en: `Small example: ${c} → ${c * b} → ${c * b * b} is 2 steps. Keep multiplying up to ${v} and count.`,
        },
      };
    }
    case "vec": {
      // tổng hai vectơ có hai thành phần 1…9 → mã hai chữ số (hoành độ, tung độ)
      const x = pick(ex, ez, s + 1, 1, 9);
      const y = pick(ex, ez, s + 2, 1, 9);
      const a = pick(ex, ez, s + 3, -4, 9);
      const b = pick(ex, ez, s + 4, -4, 9);
      const fmt = (u: number, v: number) => `(${u}; ${v})`;
      return {
        family,
        n: [a, b, x - a, y - b],
        answer: x * 10 + y,
        text: {
          vi: `Sơ đồ bàn giao: từ mốc sảnh tới bệ là vectơ ${fmt(a, b)}, từ bệ tới cửa là ${fmt(x - a, y - b)}. Mã = hoành độ rồi tung độ của vectơ từ mốc sảnh tới cửa (hai chữ số).`,
          en: `Handover chart: from the hall marker to the plinth is the vector ${fmt(a, b)}, from the plinth to the door is ${fmt(x - a, y - b)}. Code = the x then y component of the vector from the hall marker to the door (two digits).`,
        },
        hint1: { vi: "Đi liền hai chặng thì cộng hai vectơ: cộng riêng hoành độ, cộng riêng tung độ.", en: "Two legs in a row means adding the vectors: add the x parts, then the y parts." },
        hint2: { vi: `Hoành độ: ${a} + (${x - a}) = ?  Tung độ: ${b} + (${y - b}) = ?  Viết liền hai số.`, en: `x: ${a} + (${x - a}) = ?  y: ${b} + (${y - b}) = ?  Write the two digits together.` },
      };
    }
    case "comb": {
      const n = pick(ex, ez, s + 1, 5, 9 + Math.round(hard * 11));
      return {
        family,
        n: [n],
        answer: (n * (n - 1)) / 2,
        text: {
          vi: `Phải chọn 2 trong ${n} trạm kiểm tra để đối soát (không kể thứ tự: chọn trạm 1 với 3 cũng như 3 với 1). Có bao nhiêu cách chọn?`,
          en: `You must pick 2 of ${n} checkpoints to reconcile (order does not matter: 1 with 3 is the same as 3 with 1). How many ways are there?`,
        },
        hint1: { vi: "Mỗi cặp trạm chỉ đếm một lần. Thử liệt kê với số trạm nhỏ.", en: "Count each pair of checkpoints once. Try listing them for a small number of checkpoints." },
        hint2: { vi: "Với 4 trạm: 12, 13, 14, 23, 24, 34 — 6 cách = 4 · 3 : 2. Làm tương tự.", en: "With 4 checkpoints: 12, 13, 14, 23, 24, 34 — 6 ways = 4 · 3 ÷ 2. Do the same." },
      };
    }
    case "lcm":
    default: {
      let a = pick(ex, ez, s + 1, 4, 12 + Math.round(hard * 6));
      let b = pick(ex, ez, s + 2, 5, 15 + Math.round(hard * 6));
      if (a === b) b += 1;
      if (a > b) [a, b] = [b, a];
      // tránh trường hợp một số là bội của số kia (quá dễ)
      if (b % a === 0) b += 1;
      return {
        family: "lcm",
        n: [a, b],
        answer: lcm(a, b),
        text: {
          vi: `Hai bóng đèn hỏng cùng loé lúc 0 giây; một bóng loé lại sau mỗi ${a} giây, bóng kia sau mỗi ${b} giây. Sau bao nhiêu giây chúng lại cùng loé lần đầu tiên?`,
          en: `Two faulty lamps flare together at 0 seconds; one flares every ${a} seconds, the other every ${b} seconds. After how many seconds do they first flare together again?`,
        },
        hint1: { vi: `Cần một số vừa chia hết cho ${a} vừa chia hết cho ${b}, nhỏ nhất có thể.`, en: `You need the smallest number divisible by both ${a} and ${b}.` },
        hint2: {
          vi: `Liệt kê bội của ${b}: ${b}, ${2 * b}, ${3 * b}, … dừng ở số đầu tiên chia hết cho ${a}.`,
          en: `List the multiples of ${b}: ${b}, ${2 * b}, ${3 * b}, … stop at the first one divisible by ${a}.`,
        },
      };
    }
  }
}

/** kiểm mã nhập: chỉ chữ số (bỏ khoảng trắng, số 0 đầu), so với đáp số */
export function checkKeypad(p: KeypadPuzzle, input: string): boolean {
  const s = input.replace(/\s+/g, "");
  if (!/^\d{1,6}$/.test(s)) return false;
  return Number(s) === p.answer;
}

/** gợi ý theo số lần sai: 0–1 → không, 2–3 → gợi ý 1, ≥ 4 → gợi ý 2 */
export function keypadHint(p: KeypadPuzzle, wrong: number, lang: Lang): string | null {
  if (wrong >= 4) return p.hint2[lang];
  if (wrong >= 2) return p.hint1[lang];
  return null;
}

// ───────────── cửa đã đối soát (localStorage; khoá "tầng:ex:ez") ─────────────
const LS = "world.archive.keypads.v1";
export const solvedKey = (floor: number, ex: number, ez: number) => `${floor}:${ex}:${ez}`;
export function loadSolved(): Set<string> {
  try {
    const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(LS);
    const a = raw ? (JSON.parse(raw) as unknown) : [];
    return new Set(Array.isArray(a) ? a.filter((x): x is string => typeof x === "string").slice(-500) : []);
  } catch {
    return new Set();
  }
}
export function saveSolved(s: Set<string>) {
  try {
    localStorage.setItem(LS, JSON.stringify([...s].slice(-500)));
  } catch {
    /* chế độ riêng tư: chỉ nhớ trong phiên */
  }
}
