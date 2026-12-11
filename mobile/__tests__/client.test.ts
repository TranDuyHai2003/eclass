import { z } from "zod";
import { ApiError, request, setGlobalErrorHandler, setTokenProvider } from "@/api/client";
import { shouldRetry } from "@/api/queries";

const ok = (body: unknown, status = 200) => jest.fn(async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
const schema = z.object({ serverTime: z.string(), value: z.number() });

describe("api client", () => {
  beforeEach(() => setTokenProvider(() => "tdp_abc"));
  it("gửi header phiên bản, nền tảng, Bearer; kiểm zod", async () => {
    const f = ok({ serverTime: "2026-12-09T00:00:00.000Z", value: 1 });
    const r = await request("/x", { schema, fetchImpl: f as unknown as typeof fetch });
    expect(r.value).toBe(1);
    const [url, init] = (f.mock.calls as unknown as [string, RequestInit][])[0];
    expect(url).toMatch(/\/api\/m\/v1\/x$/);
    const h = init.headers as Record<string, string>;
    expect(h.Authorization).toBe("Bearer tdp_abc");
    expect(h["X-App-Version"]).toMatch(/^\d+\.\d+\.\d+$/);
    expect(h["X-Platform"]).toBeTruthy();
  });
  it("mọi header chỉ ASCII kể cả tên máy có dấu (OkHttp Android từ chối gửi → app báo nhầm mất mạng, bản 1.0.0)", async () => {
    const Constants = jest.requireMock("expo-constants").default as { deviceName?: string };
    const saved = Constants.deviceName;
    Constants.deviceName = "Điện thoại của Hải";
    try {
      const f = ok({ serverTime: "2026-12-09T00:00:00.000Z", value: 1 });
      await request("/x", { schema, fetchImpl: f as unknown as typeof fetch });
      const h = (f.mock.calls as unknown as [string, RequestInit][])[0][1].headers as Record<string, string>;
      for (const [k, v] of Object.entries(h)) expect([k, /^[\x20-\x7e]*$/.test(v)]).toEqual([k, true]);
      expect(decodeURIComponent(h["X-Device-Name"])).toMatch(/^Điện thoại của Hải · (Android|iOS) /);
    } finally {
      Constants.deviceName = saved;
    }
  });
  it("lỗi JSON của server → ApiError có code", async () => {
    const f = ok({ error: { code: "CHILD_NOT_FOUND", message: "Không thấy" } }, 404);
    await expect(request("/x", { schema, fetchImpl: f as unknown as typeof fetch })).rejects.toMatchObject({ code: "CHILD_NOT_FOUND", message: "Không thấy", status: 404 });
  });
  it("hết phiên / cần cập nhật / bảo trì → báo cổng toàn cục", async () => {
    const seen: string[] = [];
    setGlobalErrorHandler((e) => seen.push(e.code));
    for (const code of ["SESSION_EXPIRED", "UPDATE_REQUIRED", "MAINTENANCE"]) {
      const f = ok({ error: { code, message: "x" } }, 401);
      await request("/x", { schema, fetchImpl: f as unknown as typeof fetch }).catch(() => {});
    }
    expect(seen).toEqual(["SESSION_EXPIRED", "UPDATE_REQUIRED", "MAINTENANCE"]);
    setGlobalErrorHandler(() => {});
  });
  it("phản hồi sai định dạng → BAD_RESPONSE, không trả dữ liệu hỏng", async () => {
    const f = ok({ serverTime: "x", value: "không phải số" });
    await expect(request("/x", { schema, fetchImpl: f as unknown as typeof fetch })).rejects.toMatchObject({ code: "BAD_RESPONSE" });
  });
  it("5xx không phải JSON → SERVER; mất mạng → NETWORK", async () => {
    const f5 = jest.fn(async () => new Response("<html>", { status: 502 }));
    await expect(request("/x", { schema, fetchImpl: f5 as unknown as typeof fetch })).rejects.toMatchObject({ code: "SERVER", status: 502 });
    const fn = jest.fn(async () => {
      throw new TypeError("Network request failed");
    });
    await expect(request("/x", { schema, fetchImpl: fn as unknown as typeof fetch })).rejects.toMatchObject({ code: "NETWORK" });
  });
  it("auth: false thì không gửi Bearer", async () => {
    const f = ok({ serverTime: "2026-12-09T00:00:00.000Z", value: 1 });
    await request("/config", { schema, auth: false, fetchImpl: f as unknown as typeof fetch });
    expect(((f.mock.calls as unknown as [string, RequestInit][])[0][1].headers as Record<string, string>).Authorization).toBeUndefined();
  });
  it("thử lại 2 lần chỉ với lỗi tạm", () => {
    expect(shouldRetry(0, new ApiError("NETWORK", ""))).toBe(true);
    expect(shouldRetry(1, new ApiError("SERVER", "", 500))).toBe(true);
    expect(shouldRetry(2, new ApiError("SERVER", "", 500))).toBe(false);
    expect(shouldRetry(0, new ApiError("CHILD_NOT_FOUND", "", 404))).toBe(false);
    expect(shouldRetry(0, new ApiError("AUTH_INVALID", "", 401))).toBe(false);
  });
});
