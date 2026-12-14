/** Mã máy gửi kèm mọi yêu cầu (header X-Device-Id, PLAN-dang-nhap-sdt): ổn định, lưu lại, lỗi vẫn có mã */
import { z } from "zod";
import { Platform } from "react-native";
import { request, setTokenProvider } from "@/api/client";
import { deviceId, resetDeviceIdForTests } from "@/lib/device-id";
import { getSecret, setSecret } from "@/lib/storage";

jest.mock("expo-application", () => ({ getAndroidId: jest.fn(() => "a1b2c3d4e5f60718"), getIosIdForVendorAsync: jest.fn(async () => "6F9619FF-8B86-D011-B42D-00C04FC964FF") }));
const App = jest.requireMock("expo-application") as { getAndroidId: jest.Mock; getIosIdForVendorAsync: jest.Mock };

const schema = z.object({ serverTime: z.string() });
const ok = () => jest.fn(async () => new Response(JSON.stringify({ serverTime: "2026-12-13T00:00:00.000Z" }), { status: 200, headers: { "Content-Type": "application/json" } }));
const headersOf = (f: jest.Mock) => (f.mock.calls as unknown as [string, RequestInit][]).map((c) => c[1].headers as Record<string, string>);

beforeEach(async () => {
  resetDeviceIdForTests();
  await setSecret("tdp.deviceId", null);
  setTokenProvider(() => null);
  jest.clearAllMocks();
});

describe("mã máy", () => {
  it("iOS: identifierForVendor, có tiền tố nền tảng, lưu vào kho an toàn; mọi yêu cầu gửi cùng một mã", async () => {
    const f = ok();
    await request("/x", { schema, fetchImpl: f as unknown as typeof fetch, auth: false });
    await request("/y", { schema, fetchImpl: f as unknown as typeof fetch, auth: false });
    const [h1, h2] = headersOf(f);
    expect(h1["X-Device-Id"]).toBe(`${Platform.OS}-${Platform.OS === "ios" ? "6F9619FF-8B86-D011-B42D-00C04FC964FF" : "a1b2c3d4e5f60718"}`);
    expect(h2["X-Device-Id"]).toBe(h1["X-Device-Id"]);
    expect(await getSecret("tdp.deviceId")).toBe(h1["X-Device-Id"]);
  });

  it("đã lưu từ trước (vd iOS đổi identifierForVendor sau khi cài lại) → dùng mã đã lưu", async () => {
    await setSecret("tdp.deviceId", "ios-MA-CU-DA-LUU");
    expect(await deviceId()).toBe("ios-MA-CU-DA-LUU");
    expect(App.getIosIdForVendorAsync).not.toHaveBeenCalled();
  });

  it("hệ điều hành không cho mã → sinh chuỗi ngẫu nhiên và giữ lại", async () => {
    App.getIosIdForVendorAsync.mockResolvedValueOnce(null);
    App.getAndroidId.mockReturnValueOnce(null);
    const a = await deviceId();
    expect(a).toMatch(/^r-/);
    resetDeviceIdForTests();
    expect(await deviceId()).toBe(a);
  });

  it("đọc mã máy lỗi → vẫn gửi mã (chuỗi ngẫu nhiên), không để trống header — máy chủ bắt cập nhật app nếu thiếu", async () => {
    App.getIosIdForVendorAsync.mockRejectedValueOnce(new Error("native"));
    App.getAndroidId.mockImplementationOnce(() => {
      throw new Error("native");
    });
    const f = ok();
    await request("/x", { schema, fetchImpl: f as unknown as typeof fetch, auth: false });
    expect(headersOf(f)[0]["X-Device-Id"]).toMatch(/^r-/);
  });

  it("kho an toàn lỗi cả đọc lẫn ghi → vẫn trả mã máy gốc", async () => {
    const storage = jest.requireActual("@/lib/storage") as typeof import("@/lib/storage");
    const g = jest.spyOn(storage, "getSecret").mockRejectedValueOnce(new Error("keystore"));
    const w = jest.spyOn(storage, "setSecret").mockRejectedValueOnce(new Error("keystore"));
    expect(await deviceId()).toBe(`${Platform.OS}-${Platform.OS === "ios" ? "6F9619FF-8B86-D011-B42D-00C04FC964FF" : "a1b2c3d4e5f60718"}`);
    expect(g).toHaveBeenCalled();
    expect(w).toHaveBeenCalled();
    g.mockRestore();
    w.mockRestore();
  });
});
