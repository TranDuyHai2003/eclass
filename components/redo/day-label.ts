import { WEEKDAY_LONG, vnDay, weekdayOf } from "@/shared/vn-date";

/** "Thứ 5 31/12" theo giờ Việt Nam */
export const dayLabel = (d: Date | string) => {
  const day = vnDay(new Date(d));
  const [, m, dd] = day.split("-");
  return `${WEEKDAY_LONG[weekdayOf(day)]} ${dd}/${m}`;
};

/** "25/12" */
export const shortDay = (d: Date | string) => { const [, m, dd] = vnDay(new Date(d)).split("-"); return `${dd}/${m}`; };

/** Hẹn còn ở phía trước */
export const isAhead = (d: Date | string) => new Date(d).getTime() > Date.now();
