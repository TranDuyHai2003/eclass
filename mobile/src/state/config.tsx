import { AppState, type AppStateStatus } from "react-native";
/** Cấu hình app đọc từ web (`GET /config`): SĐT thầy, Zalo, bảo trì, phiên bản (PLAN mục 8.5). Lưu bản gần nhất để dùng khi mất mạng. */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Config } from "@/shared/parent-api";
import { api } from "@/api/endpoints";
import { KEYS, readJson, writeJson } from "@/lib/storage";

export const DEFAULT_CONFIG: Config = {
  serverTime: new Date(0).toISOString(),
  minVersion: "1.0.0",
  latestVersion: "1.0.0",
  maintenance: false,
  maintenanceMessage: null,
  contact: { phone: "024 8999 8668", zalo: null },
  scheduleNotice: null,
};

interface ConfigCtx {
  config: Config;
  /** Đã có bản từ server (hoặc bản lưu) */
  loaded: boolean;
  refresh: () => Promise<Config | null>;
}
const Ctx = createContext<ConfigCtx>({ config: DEFAULT_CONFIG, loaded: false, refresh: async () => null });

export function ConfigProvider({ children, initial }: { children: React.ReactNode; initial?: Config }) {
  const [config, setConfig] = useState<Config>(initial ?? DEFAULT_CONFIG);
  const [loaded, setLoaded] = useState(!!initial);
  const refresh = useCallback(async () => {
    try {
      const c = await api.config();
      setConfig(c);
      setLoaded(true);
      writeJson(KEYS.config, c).catch(() => {});
      return c;
    } catch {
      return null;
    }
  }, []);
  useEffect(() => {
    if (initial) return;
    let last = Date.now();
    const sub = AppState.addEventListener("change", (s: AppStateStatus) => {
      if (s === "active" && Date.now() - last > 5 * 60_000) {
        last = Date.now();
        refresh();
      }
    });
    readJson<Config>(KEYS.config).then((c) => {
      if (c) {
        setConfig(c);
        setLoaded(true);
      }
      refresh();
    });
    return () => sub.remove();
  }, [initial, refresh]);
  const value = useMemo(() => ({ config, loaded, refresh }), [config, loaded, refresh]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useConfig = () => useContext(Ctx);

export function compareVersion(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}
