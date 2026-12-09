/**
 * Phiên phụ huynh: token (SecureStore), hồ sơ, danh sách con, con đang xem. Đăng xuất / hết phiên xoá sạch
 * token, cache và mọi dữ liệu học sinh trên máy (PLAN mục 9).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { Child, Parent } from "@/shared/parent-api";
import { setTokenProvider , deviceName } from "@/api/client";
import { api } from "@/api/endpoints";
import { persister } from "@/api/queries";
import { KEYS, getToken, readJson, setToken, wipeUserData, writeJson } from "@/lib/storage";

export interface AuthState {
  token: string | null;
  parent: Parent | null;
  children: Child[];
  selectedChildId: string | null;
}
const EMPTY: AuthState = { token: null, parent: null, children: [], selectedChildId: null };

export interface AuthCtx extends AuthState {
  /** Đã đọc xong từ máy */
  ready: boolean;
  child: Child | null;
  /** Lý do vừa bị đăng xuất, hiện ở màn Đăng nhập một lần */
  notice: string | null;
  clearNotice: () => void;
  signIn: (r: { token: string; parent: Parent; child?: Child; mustChangePassword: boolean }) => Promise<void>;
  setChildren: (children: Child[], parent?: Parent) => void;
  selectChild: (id: string) => void;
  /** Thầy đã gỡ con này (CHILD_NOT_FOUND) → bỏ khỏi danh sách trên máy */
  dropChild: (id: string) => void;
  setMustChangePassword: (v: boolean) => void;
  signOut: (opts?: { notice?: string; callServer?: boolean }) => Promise<void>;
  refreshMe: () => Promise<void>;
  deviceName: string;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children: kids, initial }: { children: React.ReactNode; initial?: Partial<AuthState> & { ready?: boolean } }) {
  const qc = useQueryClient();
  const [state, setState] = useState<AuthState>({ ...EMPTY, ...initial });
  const [ready, setReady] = useState(initial?.ready ?? false);
  const [notice, setNotice] = useState<string | null>(null);
  const tokenRef = useRef<string | null>(initial?.token ?? null);
  useEffect(() => {
    tokenRef.current = state.token;
  }, [state.token]);
  useEffect(() => {
    setTokenProvider(() => tokenRef.current);
  }, []);

  useEffect(() => {
    if (initial?.ready) return;
    (async () => {
      const [token, parent, children, selectedChildId] = await Promise.all([getToken(), readJson<Parent>(KEYS.parent), readJson<Child[]>(KEYS.children), readJson<string>(KEYS.selectedChild)]);
      if (token && parent) {
        const list = children ?? [];
        setState({ token, parent, children: list, selectedChildId: list.some((c) => c.id === selectedChildId) ? selectedChildId : (list[0]?.id ?? null) });
      }
      setReady(true);
    })();
  }, [initial?.ready]);

  const clearNotice = useCallback(() => setNotice(null), []);

  const persist = useCallback((s: AuthState) => {
    writeJson(KEYS.parent, s.parent).catch(() => {});
    writeJson(KEYS.children, s.children).catch(() => {});
    writeJson(KEYS.selectedChild, s.selectedChildId).catch(() => {});
  }, []);

  const signIn = useCallback<AuthCtx["signIn"]>(
    async (r) => {
      await setToken(r.token);
      tokenRef.current = r.token; // api.me() ngay sau signIn cần token trước khi React commit state
      const children = r.child ? [r.child] : [];
      const next: AuthState = { token: r.token, parent: { ...r.parent, mustChangePassword: r.mustChangePassword }, children, selectedChildId: r.child?.id ?? null };
      setState(next);
      persist(next);
    },
    [persist],
  );

  const setChildren = useCallback<AuthCtx["setChildren"]>(
    (children, parent) => {
      setState((prev) => {
        const selected = children.some((c) => c.id === prev.selectedChildId) ? prev.selectedChildId : (children[0]?.id ?? null);
        const next = { ...prev, children, parent: parent ?? prev.parent, selectedChildId: selected };
        persist(next);
        return next;
      });
    },
    [persist],
  );

  const selectChild = useCallback(
    (id: string) => {
      setState((prev) => {
        const next = { ...prev, selectedChildId: id };
        persist(next);
        return next;
      });
    },
    [persist],
  );

  const dropChild = useCallback(
    (id: string) => {
      qc.removeQueries({ queryKey: ["child", id] });
      setState((prev) => {
        const children = prev.children.filter((c) => c.id !== id);
        const next = { ...prev, children, selectedChildId: prev.selectedChildId === id ? (children[0]?.id ?? null) : prev.selectedChildId };
        persist(next);
        return next;
      });
    },
    [persist, qc],
  );

  const setMustChangePassword = useCallback(
    (v: boolean) => {
      setState((prev) => {
        if (!prev.parent) return prev;
        const next = { ...prev, parent: { ...prev.parent, mustChangePassword: v } };
        persist(next);
        return next;
      });
    },
    [persist],
  );

  const signingOut = useRef<Promise<void> | null>(null);
  const signOut = useCallback<AuthCtx["signOut"]>(
    (opts) => {
      // Nhiều truy vấn cùng nhận SESSION_EXPIRED → chỉ xoá một lần, các lần sau dùng chung lời hứa
      if (signingOut.current) return signingOut.current;
      signingOut.current = (async () => {
        if (opts?.callServer && tokenRef.current) await api.logout().catch(() => {});
        tokenRef.current = null;
        setState(EMPTY);
        if (opts?.notice) setNotice(opts.notice);
        qc.clear();
        await Promise.all([wipeUserData(), persister.removeClient()]);
      })().finally(() => {
        signingOut.current = null;
      });
      return signingOut.current;
    },
    [qc],
  );

  const refreshMe = useCallback(async () => {
    if (!tokenRef.current) return;
    const me = await api.me();
    setChildren(me.children, me.parent);
  }, [setChildren]);

  const value = useMemo<AuthCtx>(
    () => ({
      ...state,
      ready,
      child: state.children.find((c) => c.id === state.selectedChildId) ?? null,
      notice,
      clearNotice,
      signIn,
      setChildren,
      selectChild,
      dropChild,
      setMustChangePassword,
      signOut,
      refreshMe,
      deviceName: deviceName(),
    }),
    [state, ready, notice, clearNotice, signIn, setChildren, selectChild, dropChild, setMustChangePassword, signOut, refreshMe],
  );
  return <Ctx.Provider value={value}>{kids}</Ctx.Provider>;
}

export function useAuth(): AuthCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth ngoài AuthProvider");
  return v;
}
