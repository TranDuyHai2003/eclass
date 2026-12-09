import { dueLabel, fmtDateTime, fmtNextDay, fmtRelativeDay, fmtScore, fmtTime, fmtUpdatedAt, fmtWeekdays, initialOf, maskPhone } from "@/lib/format";

describe("fmtScore", () => {
  it("viết dấu phẩy, bỏ số 0 thừa", () => {
    expect(fmtScore(8.5)).toBe("8,5");
    expect(fmtScore(10)).toBe("10");
    expect(fmtScore(7.256)).toBe("7,26");
    expect(fmtScore(null)).toBe("—");
  });
});

describe("giờ VN", () => {
  it("fmtTime theo Asia/Ho_Chi_Minh bất kể múi giờ máy", () => {
    expect(fmtTime("2026-12-09T10:32:00.000Z")).toBe("17:32");
    expect(fmtTime("2026-12-09T17:30:00.000Z")).toBe("00:30");
  });
  it("fmtDateTime", () => {
    expect(fmtDateTime("2026-12-09T10:32:00.000Z")).toBe("17:32 Thứ 4, 09/12");
  });
  it("fmtUpdatedAt: hôm nay chỉ giờ, hôm khác kèm ngày", () => {
    const now = new Date("2026-12-09T12:00:00.000Z");
    expect(fmtUpdatedAt("2026-12-09T10:30:00.000Z", now)).toBe("Mới nhất lúc 17:30");
    expect(fmtUpdatedAt("2026-12-08T10:30:00.000Z", now)).toBe("Mới nhất lúc 17:30 Thứ 3, 08/12");
  });
});

describe("ngày tương đối", () => {
  it("fmtRelativeDay", () => {
    expect(fmtRelativeDay("2026-12-09", "2026-12-09")).toBe("Hôm nay");
    expect(fmtRelativeDay("2026-12-10", "2026-12-09")).toBe("Ngày mai");
    expect(fmtRelativeDay("2026-12-08", "2026-12-09")).toBe("Hôm qua");
    expect(fmtRelativeDay("2026-12-11", "2026-12-09")).toBe("Thứ 6, 11/12");
  });
  it("fmtNextDay", () => {
    expect(fmtNextDay("2026-12-10", "2026-12-09")).toBe("Ngày mai (T5 10/12)");
    expect(fmtNextDay("2026-12-13", "2026-12-09")).toBe("Chủ nhật, 13/12");
  });
});

describe("dueLabel theo serverTime", () => {
  const server = "2026-12-09T10:30:00.000Z"; // 17:30 VN 09/12
  it("quá hạn chưa nộp → đỏ", () => {
    expect(dueLabel("2026-12-05T14:00:00.000Z", server, false)).toEqual({ text: "Đã quá hạn từ 05/12", tone: "red" });
  });
  it("hôm nay / ngày mai → vàng kèm giờ", () => {
    expect(dueLabel("2026-12-09T14:00:00.000Z", server, false)).toEqual({ text: "Hạn nộp: hôm nay, trước 21:00", tone: "amber" });
    expect(dueLabel("2026-12-10T14:00:00.000Z", server, false)).toEqual({ text: "Hạn nộp: ngày mai, trước 21:00", tone: "amber" });
  });
  it("còn 3 ngày → vàng, xa hơn → trung tính", () => {
    expect(dueLabel("2026-12-12T14:00:00.000Z", server, false)).toEqual({ text: "Hạn nộp: còn 3 ngày (đến 12/12)", tone: "amber" });
    expect(dueLabel("2026-12-20T14:00:00.000Z", server, false)).toEqual({ text: "Hạn nộp: còn 11 ngày (đến 20/12)", tone: "muted" });
  });
  it("đã nộp thì chỉ nói hạn, không giục; không hạn → null", () => {
    expect(dueLabel("2026-12-05T14:00:00.000Z", server, true)).toEqual({ text: "Hạn nộp: 05/12", tone: "muted" });
    expect(dueLabel(null, server, false)).toBeNull();
  });
  it("hạn 23:59 VN (16:59Z) vẫn tính đúng ngày", () => {
    expect(dueLabel("2026-12-09T16:59:00.000Z", server, false)?.text).toBe("Hạn nộp: hôm nay, trước 23:59");
  });
});

describe("linh tinh", () => {
  it("fmtWeekdays sắp xếp và bỏ trùng", () => {
    expect(fmtWeekdays([5, 1, 3, 1])).toBe("Thứ 2, Thứ 4, Thứ 6");
  });
  it("maskPhone", () => {
    expect(maskPhone("0912345678")).toBe("091***678");
  });
  it("initialOf lấy chữ đầu của tên gọi", () => {
    expect(initialOf("Nguyễn Văn An")).toBe("A");
    expect(initialOf("")).toBe("?");
  });
});
