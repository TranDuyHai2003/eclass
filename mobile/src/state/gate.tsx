/**
 * Cổng toàn app (PLAN mục 8.2, 9): cần cập nhật (426) · đang bảo trì (503, vẫn xem được dữ liệu cũ) ·
 * hết phiên (401 → xoá và về Đăng nhập) · thầy gỡ con (404 → hộp báo, đổi con / về màn Chưa có con).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useRef } from "react";
import { useRouter } from "expo-router";
import { setGlobalErrorHandler, type ApiError } from "@/api/client";
import { useAuth } from "./auth";
import { compareVersion, useConfig } from "./config";
import { APP_VERSION } from "@/api/client";

export type GateKind = "update" | "maintenance" | null;

interface GateCtx {
  gate: GateKind;
  /** Phụ huynh chọn "Xem thông tin lần trước" khi bảo trì */
  viewOld: boolean;
  setViewOld: (v: boolean) => void;
  /** Con vừa bị thầy gỡ (hộp báo) */
  removedChild: { name: string } | null;
  ackRemovedChild: () => void;
  reportChildNotFound: (childId: string) => void;
}
const Ctx = createContext<GateCtx>({ gate: null, viewOld: false, setViewOld: () => {}, removedChild: null, ackRemovedChild: () => {}, reportChildNotFound: () => {} });

export function GateProvider({ children }: { children: React.ReactNode }) {
  const { config } = useConfig();
  const auth = useAuth();
  const router = useRouter();
  // Mỗi bản cấu hình có một "khoá"; cổng do lỗi server và lựa chọn "Xem thông tin lần trước" chỉ có giá trị với bản đó.
  // Cấu hình mới (hết bảo trì / không cần cập nhật) tự làm chúng hết hiệu lực, không cần effect.
  const configKey = `${config.serverTime}|${config.minVersion}|${config.maintenance}`;
  const [fromServer, setFromServer] = useState<{ kind: GateKind; key: string } | null>(null);
  const [viewOldKey, setViewOldKey] = useState<string | null>(null);
  const [removedChild, setRemovedChild] = useState<{ name: string } | null>(null);

  // Cấu hình nói gì thì theo nấy (mở app / làm mới); lỗi 426/503 giữa chừng cũng bật cổng
  const fromConfig: GateKind = compareVersion(APP_VERSION, config.minVersion) < 0 ? "update" : config.maintenance ? "maintenance" : null;
  const gate: GateKind = fromConfig ?? (fromServer && fromServer.key === configKey ? fromServer.kind : null);
  const viewOld = viewOldKey === configKey;
  const setViewOld = useCallback((v: boolean) => setViewOldKey(v ? configKey : null), [configKey]);

  const { children: authChildren, dropChild, signOut } = auth;
  const reportChildNotFound = useCallback(
    (childId: string) => {
      const c = authChildren.find((x) => x.id === childId);
      setRemovedChild({ name: c?.firstName ?? "con" });
      dropChild(childId);
    },
    [authChildren, dropChild],
  );

  const expiring = useRef(false);
  useEffect(() => {
    setGlobalErrorHandler((err: ApiError) => {
      if (err.code === "UPDATE_REQUIRED") setFromServer({ kind: "update", key: configKey });
      else if (err.code === "MAINTENANCE") setFromServer({ kind: "maintenance", key: configKey });
      else if (err.code === "SESSION_EXPIRED" && !expiring.current) {
        expiring.current = true; // nhiều truy vấn cùng 401 → một lần đăng xuất, một lần chuyển màn
        signOut({ notice: "Vì lý do an toàn, bạn cần đăng nhập lại." })
          .then(() => router.replace("/login"))
          .finally(() => {
            expiring.current = false;
          });
      }
    });
  }, [signOut, router, configKey]);

  const value = useMemo<GateCtx>(
    () => ({ gate, viewOld, setViewOld, removedChild, ackRemovedChild: () => setRemovedChild(null), reportChildNotFound }),
    [gate, viewOld, setViewOld, removedChild, reportChildNotFound],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useGate = () => useContext(Ctx);
