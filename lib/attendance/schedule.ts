/**
 * Lịch học cố định theo tuần — phần thuần logic (không DB), dùng cho trang điểm danh của thầy và API phụ huynh.
 * Quy tắc ở docs/ai-reviews/parent-app/PLAN.md mục 5 ("Lịch học", "Buổi tới", "Gợi ý cho thầy").
 */
import { WEEKDAY_LONG, WEEKDAY_SHORT, type Weekday, addDays, daysOfMonth, minutesOf, vnDay, vnMinuteOfDay, weekdayOf } from "@/shared/vn-date";

export type ScheduleMode = "ONLINE" | "OFFLINE";

export interface ScheduleItem {
  weekday: number;
  startTime: string;
  endTime: string;
  mode: ScheduleMode;
}

export const MAX_SCHEDULE_ITEMS = 14;

/** Ngoại lệ lịch (Đợt 3): nghỉ một ngày (CANCELLED) hoặc buổi học bù / thêm (EXTRA, có giờ) */
export interface ScheduleOverride {
  day: string;
  kind: "CANCELLED" | "EXTRA";
  startTime?: string | null;
  endTime?: string | null;
  mode?: ScheduleMode | null;
  note?: string | null;
}

/** Ngày đó có bị nghỉ không (CANCELLED) */
export function isCancelled(overrides: ScheduleOverride[], day: string): ScheduleOverride | undefined {
  return overrides.find((o) => o.day === day && o.kind === "CANCELLED");
}

/** Các buổi học bù / thêm của một ngày */
export function extrasOnDay(overrides: ScheduleOverride[], day: string): ScheduleItem[] {
  return overrides
    .filter((o) => o.day === day && o.kind === "EXTRA" && o.startTime && o.endTime)
    .map((o) => ({ weekday: weekdayOf(day), startTime: o.startTime!, endTime: o.endTime!, mode: o.mode ?? "OFFLINE" }))
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
}

/** Kiểm tra một bộ lịch; trả về danh sách lỗi (rỗng = hợp lệ). Lịch được sắp lại theo thứ rồi giờ. */
export function validateSchedule(input: unknown): { ok: true; items: ScheduleItem[] } | { ok: false; error: string } {
  if (!Array.isArray(input)) return { ok: false, error: "Lịch học không đúng định dạng." };
  if (input.length > MAX_SCHEDULE_ITEMS) return { ok: false, error: `Tối đa ${MAX_SCHEDULE_ITEMS} buổi một tuần.` };
  const items: ScheduleItem[] = [];
  for (const [i, raw] of input.entries()) {
    const r = (raw ?? {}) as Record<string, unknown>;
    const weekday = Number(r.weekday);
    const startTime = String(r.startTime ?? "").trim();
    const endTime = String(r.endTime ?? "").trim();
    const mode = r.mode === "ONLINE" ? "ONLINE" : r.mode === "OFFLINE" ? "OFFLINE" : null;
    const label = `Buổi ${i + 1}`;
    if (!Number.isInteger(weekday) || weekday < 1 || weekday > 7) return { ok: false, error: `${label}: chưa chọn thứ.` };
    const s = minutesOf(startTime);
    const e = minutesOf(endTime);
    if (s === null) return { ok: false, error: `${label}: giờ bắt đầu chưa đúng (dạng 19:00).` };
    if (e === null) return { ok: false, error: `${label}: giờ kết thúc chưa đúng (dạng 21:00).` };
    if (e <= s) return { ok: false, error: `${label}: giờ kết thúc phải sau giờ bắt đầu.` };
    if (!mode) return { ok: false, error: `${label}: chưa chọn Tại lớp / Online.` };
    items.push({ weekday, startTime, endTime, mode });
  }
  items.sort((a, b) => a.weekday - b.weekday || a.startTime.localeCompare(b.startTime));
  for (let i = 1; i < items.length; i++) {
    const p = items[i - 1];
    const c = items[i];
    if (p.weekday === c.weekday && minutesOf(c.startTime)! < minutesOf(p.endTime)!) {
      return { ok: false, error: `${WEEKDAY_LONG[c.weekday as Weekday]}: hai buổi ${p.startTime}–${p.endTime} và ${c.startTime}–${c.endTime} trùng giờ.` };
    }
  }
  return { ok: true, items };
}

export interface NextSession {
  /** "YYYY-MM-DD" giờ VN */
  date: string;
  weekday: number;
  startTime: string;
  endTime: string;
  mode: ScheduleMode;
  /** Đang trong giờ học */
  ongoing: boolean;
}

/**
 * Buổi gần nhất theo lịch tính từ `now` (giờ VN), gồm cả hôm nay nếu chưa tới giờ kết thúc.
 * Lịch rỗng → null. Tìm trong 14 ngày (lịch tuần luôn lặp lại trong 7 ngày).
 */
export function nextSession(items: ScheduleItem[], now: Date | number = Date.now(), overrides: ScheduleOverride[] = []): NextSession | null {
  if (items.length === 0 && overrides.length === 0) return null;
  const today = vnDay(now);
  const nowMin = vnMinuteOfDay(now);
  // Ngoại lệ xa hơn 14 ngày (học bù) vẫn phải thấy → quét tới ngày ngoại lệ xa nhất
  const farthest = overrides.reduce((m, o) => (o.day > m ? o.day : m), addDays(today, 13));
  for (let offset = 0; ; offset++) {
    const date = addDays(today, offset);
    if (date > farthest) break;
    const wd = weekdayOf(date);
    for (const it of sessionsOnDay(items, date, overrides)) {
      const s = minutesOf(it.startTime) ?? 0;
      const e = minutesOf(it.endTime) ?? 0;
      if (offset === 0 && e <= nowMin) continue;
      return { date, weekday: wd, startTime: it.startTime, endTime: it.endTime, mode: it.mode, ongoing: offset === 0 && s <= nowMin };
    }
  }
  return null;
}

/** Các buổi của một ngày theo lịch (sắp theo giờ); ngày nghỉ → [] ; ngày học bù → thêm buổi bù */
export function sessionsOnDay(items: ScheduleItem[], day: string, overrides: ScheduleOverride[] = []): ScheduleItem[] {
  if (isCancelled(overrides, day)) return [];
  const wd = weekdayOf(day);
  return [...items.filter((it) => it.weekday === wd), ...extrasOnDay(overrides, day)].sort((a, b) => a.startTime.localeCompare(b.startTime));
}

/**
 * Gợi ý cho thầy: ngày trong tháng, ≤ hôm nay, có buổi OFFLINE theo lịch, mà chưa có buổi điểm danh.
 * Chỉ thầy thấy; phụ huynh không bao giờ thấy.
 */
export function unmarkedScheduledDays(items: ScheduleItem[], markedDays: Iterable<string>, month: string, today: string, overrides: ScheduleOverride[] = []): string[] {
  const marked = new Set(markedDays);
  return daysOfMonth(month).filter((d) => d <= today && !marked.has(d) && sessionsOnDay(items, d, overrides).some((s) => s.mode === "OFFLINE"));
}

/**
 * Lịch gọn để hiển thị: gom các thứ cùng giờ và cùng hình thức.
 * [{ days: "T2 · T4 · T6", daysLong: "Thứ 2, Thứ 4, Thứ 6", time: "19:00–21:00", mode }]
 */
export function groupSchedule(items: ScheduleItem[]): { days: string; daysLong: string; startTime: string; endTime: string; mode: ScheduleMode }[] {
  const groups = new Map<string, { weekdays: number[]; startTime: string; endTime: string; mode: ScheduleMode }>();
  for (const it of [...items].sort((a, b) => a.weekday - b.weekday || a.startTime.localeCompare(b.startTime))) {
    const key = `${it.startTime}-${it.endTime}-${it.mode}`;
    const g = groups.get(key) ?? { weekdays: [], startTime: it.startTime, endTime: it.endTime, mode: it.mode };
    g.weekdays.push(it.weekday);
    groups.set(key, g);
  }
  return [...groups.values()]
    .sort((a, b) => a.weekdays[0] - b.weekdays[0] || a.startTime.localeCompare(b.startTime))
    .map((g) => ({
      days: g.weekdays.map((w) => WEEKDAY_SHORT[w as Weekday]).join(" · "),
      daysLong: g.weekdays.map((w) => WEEKDAY_LONG[w as Weekday]).join(", "),
      startTime: g.startTime,
      endTime: g.endTime,
      mode: g.mode,
    }));
}
