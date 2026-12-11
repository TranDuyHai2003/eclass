/** Tuỳ chọn trên máy: cỡ chữ Vừa / Lớn / Rất lớn (×1 / ×1,12 / ×1,25), đã xem hướng dẫn chưa (PLAN mục 8.1, 8.3), chế độ học sinh (PLAN-hoc-sinh.md) */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { KEYS, readJson, writeJson } from "@/lib/storage";

export type FontSize = "normal" | "large" | "xlarge";
export const FONT_SCALE: Record<FontSize, number> = { normal: 1, large: 1.12, xlarge: 1.25 };
export const FONT_LABEL: Record<FontSize, string> = { normal: "Vừa", large: "Lớn", xlarge: "Rất lớn" };

interface Prefs {
  fontSize: FontSize;
  guideSeen: boolean;
  /** Người dùng đã tự chọn cỡ chữ (Đợt 4: ông bà chưa chọn → mặc định Rất lớn) */
  fontSizeChosen: boolean;
  /** iOS: đã bấm "Để sau" ở màn bật thông báo (Android không có nút này) */
  pushSkipped: boolean;
  /** Máy này dùng app ở chế độ học sinh: mở app là vào thẳng web teacherduc.me */
  studentMode: boolean;
}
const DEFAULT: Prefs = { fontSize: "normal", guideSeen: false, fontSizeChosen: false, pushSkipped: false, studentMode: false };

interface PrefsCtx {
  prefs: Prefs;
  ready: boolean;
  setFontSize: (f: FontSize, chosen?: boolean) => void;
  setGuideSeen: (v: boolean) => void;
  setPushSkipped: (v: boolean) => void;
  setStudentMode: (v: boolean) => void;
}
const Ctx = createContext<PrefsCtx>({ prefs: DEFAULT, ready: false, setFontSize: () => {}, setGuideSeen: () => {}, setPushSkipped: () => {}, setStudentMode: () => {} });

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
    () => ({ prefs, ready, setFontSize: (fontSize, chosen = true) => update(chosen ? { fontSize, fontSizeChosen: true } : { fontSize }), setGuideSeen: (guideSeen) => update({ guideSeen }), setPushSkipped: (pushSkipped) => update({ pushSkipped }), setStudentMode: (studentMode) => update({ studentMode }) }),
    [prefs, ready, update],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const usePrefs = () => useContext(Ctx);
export const useFontScale = () => FONT_SCALE[useContext(Ctx).prefs.fontSize];
