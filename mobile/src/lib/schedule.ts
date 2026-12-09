/** Gom các buổi cùng giờ + hình thức thành một dòng: "Thứ 2, Thứ 4, Thứ 6 · 19:00 đến 21:00 · học tại lớp" */
import type { Schedule } from "@/shared/parent-api";
import type { Weekday } from "@/shared/vn-date";

export interface ScheduleGroup {
  weekdays: Weekday[];
  startTime: string;
  endTime: string;
  mode: "ONLINE" | "OFFLINE";
}

export function groupSchedule(items: Schedule["items"]): ScheduleGroup[] {
  const map = new Map<string, ScheduleGroup>();
  for (const it of [...items].sort((a, b) => a.weekday - b.weekday || a.startTime.localeCompare(b.startTime))) {
    const key = `${it.startTime}|${it.endTime}|${it.mode}`;
    const g = map.get(key);
    if (g) g.weekdays.push(it.weekday as Weekday);
    else map.set(key, { weekdays: [it.weekday as Weekday], startTime: it.startTime, endTime: it.endTime, mode: it.mode });
  }
  return [...map.values()].sort((a, b) => a.weekdays[0] - b.weekdays[0] || a.startTime.localeCompare(b.startTime));
}
