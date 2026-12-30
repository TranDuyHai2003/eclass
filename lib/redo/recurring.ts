import type { BookItem } from "./book";
import { reasonOf, UNSURE } from "./reasons";
import { reminderSince } from "./config";
import { isOptional } from "./traps";

type Entry = Pick<BookItem, "testId" | "reason" | "level" | "wrongAt" | "notedAt" | "state">;

/** Only student-confirmed reasons. Repeated submissions of one paper count once. */
export function recurringTips(items: readonly Entry[], now = new Date()) {
  const cutoff = +reminderSince(now);
  const patterns = new Map<string, { tests: Set<string>; latest: number }>();
  for (const item of items) {
    const at = +new Date(item.notedAt ?? item.wrongAt);
    if (item.state === "done" || !Number.isFinite(at) || at < cutoff || at > +now) continue;
    const r = reasonOf(item.reason);
    if (!item.testId || isOptional(item.level) || !r?.fix || r.needNote || r.code === UNSURE) continue;
    const row = patterns.get(r.code) ?? { tests: new Set<string>(), latest: 0 };
    row.tests.add(item.testId);
    row.latest = Math.max(row.latest, at);
    patterns.set(r.code, row);
  }
  return [...patterns].filter(([, row]) => row.tests.size >= 2)
    .sort(([, a], [, b]) => b.tests.size - a.tests.size || b.latest - a.latest)
    .slice(0, 3)
    .map(([code, row]) => {
      const { label, fix } = reasonOf(code)!;
      return { code, label, fix, papers: row.tests.size };
    });
}
