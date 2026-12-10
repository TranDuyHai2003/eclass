/** Lịch học theo tuần — logic thuần (lib/attendance/schedule.ts), PLAN mục 5 và 11.1 "Lịch học" */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { groupSchedule, nextSession, sessionsOnDay, unmarkedScheduledDays, validateSchedule, type ScheduleItem, type ScheduleOverride } from "@/lib/attendance/schedule";

// 2026-12-09 là Thứ 4. Lịch T2 · T4 · T6 19:00–21:00 tại lớp, CN 08:00–10:00 online
const SCHED: ScheduleItem[] = [
  { weekday: 3, startTime: "19:00", endTime: "21:00", mode: "OFFLINE" },
  { weekday: 1, startTime: "19:00", endTime: "21:00", mode: "OFFLINE" },
  { weekday: 5, startTime: "19:00", endTime: "21:00", mode: "OFFLINE" },
  { weekday: 7, startTime: "08:00", endTime: "10:00", mode: "ONLINE" },
];
const vn = (s: string) => new Date(`${s}+07:00`);

describe("validateSchedule", () => {
  test("sai thứ / giờ / kết thúc trước bắt đầu / trùng giờ → từ chối; hợp lệ → sắp theo thứ rồi giờ", () => {
    const bad = (items: unknown, re: RegExp) => {
      const r = validateSchedule(items);
      assert.ok(!r.ok && re.test(r.error), `${JSON.stringify(items)} → ${r.ok ? "ok" : r.error}`);
    };
    bad([{ weekday: 0, startTime: "19:00", endTime: "21:00", mode: "OFFLINE" }], /thứ/);
    bad([{ weekday: 8, startTime: "19:00", endTime: "21:00", mode: "OFFLINE" }], /thứ/);
    bad([{ weekday: 1, startTime: "7:00", endTime: "21:00", mode: "OFFLINE" }], /bắt đầu/);
    bad([{ weekday: 1, startTime: "19:00", endTime: "25:00", mode: "OFFLINE" }], /kết thúc/);
    bad([{ weekday: 1, startTime: "19:00", endTime: "19:00", mode: "OFFLINE" }], /sau giờ bắt đầu/);
    bad([{ weekday: 1, startTime: "19:00", endTime: "21:00", mode: "HYBRID" }], /Tại lớp/);
    bad(
      [
        { weekday: 1, startTime: "19:00", endTime: "21:00", mode: "OFFLINE" },
        { weekday: 1, startTime: "20:00", endTime: "22:00", mode: "ONLINE" },
      ],
      /trùng giờ/,
    );
    bad("x", /định dạng/);
    const ok = validateSchedule(SCHED);
    assert.ok(ok.ok);
    assert.deepEqual(ok.items.map((i) => i.weekday), [1, 3, 5, 7]);
    // Hai buổi cùng thứ nối tiếp nhau (kết thúc = bắt đầu) thì được
    assert.ok(validateSchedule([{ weekday: 2, startTime: "17:00", endTime: "19:00", mode: "OFFLINE" }, { weekday: 2, startTime: "19:00", endTime: "21:00", mode: "OFFLINE" }]).ok);
    assert.deepEqual(validateSchedule([]), { ok: true, items: [] });
  });
});

describe("nextSession — buổi tới theo giờ VN", () => {
  test("trước giờ học hôm nay → hôm nay, chưa diễn ra", () => {
    const n = nextSession(SCHED, vn("2026-12-09T18:00:00"));
    assert.deepEqual(n, { date: "2026-12-09", weekday: 3, startTime: "19:00", endTime: "21:00", mode: "OFFLINE", ongoing: false });
  });
  test("đang học → hôm nay, ongoing", () => {
    assert.equal(nextSession(SCHED, vn("2026-12-09T20:00:00"))?.ongoing, true);
    assert.equal(nextSession(SCHED, vn("2026-12-09T19:00:00"))?.ongoing, true); // đúng giờ bắt đầu
  });
  test("sau giờ kết thúc → buổi kế tiếp (Thứ 6)", () => {
    const n = nextSession(SCHED, vn("2026-12-09T21:00:00"));
    assert.equal(n?.date, "2026-12-11");
    assert.equal(n?.ongoing, false);
  });
  test("tối Chủ nhật → Thứ 2 tuần sau; cuối tháng / cuối năm", () => {
    assert.equal(nextSession(SCHED, vn("2026-12-13T22:00:00"))?.date, "2026-12-14");
    // 31/12/2026 là Thứ 5 → buổi tới Thứ 6 01/01/2027
    assert.equal(nextSession(SCHED, vn("2026-12-31T23:00:00"))?.date, "2027-01-01");
  });
  test("lịch rỗng → null; buổi online cũng được tính là buổi tới", () => {
    assert.equal(nextSession([], vn("2026-12-09T18:00:00")), null);
    const n = nextSession(SCHED, vn("2026-12-12T12:00:00")); // Thứ 7 trưa → CN 08:00 online
    assert.equal(n?.date, "2026-12-13");
    assert.equal(n?.mode, "ONLINE");
  });
});

describe("unmarkedScheduledDays — gợi ý cho thầy", () => {
  test("chỉ ngày ≤ hôm nay, đúng thứ có buổi OFFLINE, chưa có buổi điểm danh", () => {
    const days = unmarkedScheduledDays(SCHED, ["2026-12-02", "2026-12-07"], "2026-12", "2026-12-09");
    // T4 02 (đã), T6 04, T2 07 (đã), T4 09 → còn 04 và 09; CN 06 là online nên không tính
    assert.deepEqual(days, ["2026-12-04", "2026-12-09"]);
    assert.deepEqual(unmarkedScheduledDays([{ weekday: 7, startTime: "08:00", endTime: "10:00", mode: "ONLINE" }], [], "2026-12", "2026-12-31"), []);
    assert.deepEqual(unmarkedScheduledDays(SCHED, [], "2027-01", "2026-12-09"), []); // tháng tương lai
  });
});

describe("groupSchedule", () => {
  test("gom các thứ cùng giờ và hình thức", () => {
    const g = groupSchedule(SCHED);
    assert.deepEqual(
      g.map((x) => [x.days, x.startTime, x.mode]),
      [
        ["T2 · T4 · T6", "19:00", "OFFLINE"],
        ["CN", "08:00", "ONLINE"],
      ],
    );
    assert.equal(g[0].daysLong, "Thứ 2, Thứ 4, Thứ 6");
  });
});

describe("ngoại lệ lịch (đợt 2): nghỉ một ngày / học bù", () => {
  const OV: ScheduleOverride[] = [
    { day: "2026-12-11", kind: "CANCELLED", note: "Thầy bận" }, // Thứ 6 nghỉ
    { day: "2026-12-12", kind: "EXTRA", startTime: "14:00", endTime: "16:00", mode: "OFFLINE" }, // Thứ 7 học bù
    { day: "2027-01-09", kind: "EXTRA", startTime: "09:00", endTime: "11:00", mode: "OFFLINE" }, // xa hơn 14 ngày
  ];
  test("sessionsOnDay: ngày nghỉ → rỗng; ngày học bù → thêm buổi bù (sắp theo giờ)", () => {
    assert.deepEqual(sessionsOnDay(SCHED, "2026-12-11", OV), []);
    assert.deepEqual(sessionsOnDay(SCHED, "2026-12-12", OV), [{ weekday: 6, startTime: "14:00", endTime: "16:00", mode: "OFFLINE" }]);
    assert.equal(sessionsOnDay(SCHED, "2026-12-09", OV).length, 1); // ngày thường không đổi
  });
  test("nextSession bỏ qua ngày nghỉ, lấy buổi bù; buổi bù xa hơn 14 ngày vẫn thấy khi lịch tuần rỗng", () => {
    // Tối T4 09/12 sau giờ học → T6 11 nghỉ → T7 12 học bù 14:00
    assert.deepEqual(nextSession(SCHED, vn("2026-12-09T21:30:00"), OV), { date: "2026-12-12", weekday: 6, startTime: "14:00", endTime: "16:00", mode: "OFFLINE", ongoing: false });
    assert.equal(nextSession([], vn("2026-12-20T10:00:00"), OV)?.date, "2027-01-09");
    assert.equal(nextSession([], vn("2026-12-20T10:00:00"), [OV[0]]), null); // chỉ có ngày nghỉ → không có buổi tới
  });
  test("unmarkedScheduledDays không gợi ý ngày nghỉ, có gợi ý ngày học bù", () => {
    assert.deepEqual(unmarkedScheduledDays(SCHED, ["2026-12-02", "2026-12-04", "2026-12-07", "2026-12-09"], "2026-12", "2026-12-13", OV), ["2026-12-12"]);
  });
});
