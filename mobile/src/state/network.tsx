/** Có mạng hay không (NetInfo) + nối vào TanStack Query để có mạng lại thì tự tải (PLAN mục 9) */
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import NetInfo from "@react-native-community/netinfo";
import { onlineManager } from "@tanstack/react-query";

interface Net {
  online: boolean;
  /** Đã biết trạng thái mạng lần đầu chưa */
  known: boolean;
}
const Ctx = createContext<Net>({ online: true, known: false });

export function NetworkProvider({ children, initial }: { children: React.ReactNode; initial?: Net }) {
  const [net, setNet] = useState<Net>(initial ?? { online: true, known: false });
  useEffect(() => {
    if (initial) return;
    const sub = NetInfo.addEventListener((s) => {
      const online = !!s.isConnected && s.isInternetReachable !== false;
      setNet({ online, known: true });
      onlineManager.setOnline(online);
    });
    return () => sub();
  }, [initial]);
  const value = useMemo(() => net, [net]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useNetwork = () => useContext(Ctx);
