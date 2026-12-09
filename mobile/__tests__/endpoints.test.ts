import { request } from "@/api/client";
import { api } from "@/api/endpoints";

jest.mock("@/api/client", () => ({ request: jest.fn().mockResolvedValue({}) }));

const req = request as jest.Mock;

describe("endpoints: đường dẫn + query", () => {
  beforeEach(() => req.mockClear());
  it("attendance: month null → không gửi ?month= (server lấy tháng hiện tại); có tháng → ?month=YYYY-MM", async () => {
    await api.attendance("c1", null);
    expect(req.mock.calls[0][0]).toBe("/children/c1/attendance");
    await api.attendance("c1", "2026-11");
    expect(req.mock.calls[1][0]).toBe("/children/c1/attendance?month=2026-11");
  });
  it("activity: before null → không query; có before → mã hoá URL; id con được mã hoá", async () => {
    await api.activity("a b", null);
    expect(req.mock.calls[0][0]).toBe("/children/a%20b/activity");
    await api.activity("c1", "2026-12-01T00:00:00.000Z");
    expect(req.mock.calls[1][0]).toBe("/children/c1/activity?before=2026-12-01T00%3A00%3A00.000Z");
  });
});
