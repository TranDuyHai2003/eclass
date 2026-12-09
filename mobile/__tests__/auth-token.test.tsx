/** Hồi quy: token phải có cho API client NGAY sau `await signIn()` (trước khi React commit), nếu không /me ngay sau đăng nhập bị 401 → tự đăng xuất */
import { useEffect } from "react";
import { z } from "zod";
import { request } from "@/api/client";
import { useAuth, type AuthCtx } from "@/state/auth";
import { renderApp, parent, child } from "./helpers";

function Grab({ onReady }: { onReady: (a: AuthCtx) => void }) {
  const auth = useAuth();
  useEffect(() => {
    onReady(auth);
  }, [auth, onReady]);
  return null;
}

it("signIn → request() gửi Authorization ngay, không chờ render", async () => {
  let ctx: AuthCtx | null = null;
  await renderApp(<Grab onReady={(a) => (ctx = a)} />, { token: null, parent: null, children: [] });
  await ctx!.signIn({ token: "tdp_moi", parent, child, mustChangePassword: false });
  const f = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ x: 1 }) });
  await request("/x", { schema: z.object({ x: z.number() }), fetchImpl: f as unknown as typeof fetch });
  expect(f.mock.calls[0][1].headers.Authorization).toBe("Bearer tdp_moi");
});
