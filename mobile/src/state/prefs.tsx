/** Tuỳ chọn trên máy: cỡ chữ Vừa / Lớn / Rất lớn (×1 / ×1,12 / ×1,25), đã xem hướng dẫn chưa (PLAN mục 8.1, 8.3) */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { KEYS, readJson, writeJson } from "@/lib/storage";

export type FontSize = "normal" | "large" | "xlarge";
export const FONT_SCALE: Record<FontSize, number> = { normal: 1, large: 1.12, xlarge: 1.25 };
export const FONT_LABEL: Record<FontSize, string> = { normal: "Vừa", large: "Lớn", xlarge: "Rất lớn" };

interface Prefs {
  fontSize: FontSize;
  guideSeen: boolean;
}
const DEFAULT: Prefs = { fontSize: "normal", guideSeen: false };

interface PrefsCtx {
  prefs: Prefs;
  ready: boolean;
  setFontSize: (f: FontSize) => void;
  setGuideSeen: (v: boolean) => void;
}
const Ctx = createContext<PrefsCtx>({ prefs: DEFAULT, ready: false, setFontSize: () => {}, setGuideSeen: () => {} });

export function PrefsProvider({ children, initial }: { children: React.ReactNode; initial?: Partial<Prefs> }) {
  const [prefs, setPrefs] = useState<Prefs>({ ...DEFAULT, ...initial });
  const [ready, setReady] = useState(!!initial);
  useEffect(() => {
    if (initial) return;
    readJson<Partial<Prefs>>(KEYS.prefs).then((p) => {
      if (p) setPrefs({ ...DEFAULT, ...p });
      setReady(true);
    });
  }, [initial]);
  const update = useCallback((patch: Partial<Prefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      writeJson(KEYS.prefs, next).catch(() => {});
      return next;
    });
  }, []);
  const value = useMemo<PrefsCtx>(
    () => ({ prefs, ready, setFontSize: (fontSize) => update({ fontSize }), setGuideSeen: (guideSeen) => update({ guideSeen }) }),
    [prefs, ready, update],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const usePrefs = () => useContext(Ctx);
export const useFontScale = () => FONT_SCALE[useContext(Ctx).prefs.fontSize];
