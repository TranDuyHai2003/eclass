"use client";
/**
 * Móc "Lượt Vui" trên HUD (UI lượt 2 — factoryEvents.ts):
 *  • OutputCounter — bộ đếm sản lượng tổng (số chạy dần + vạch tới mốc kế), cột trên phải dưới nút hệ thống;
 *  • MilestoneBanner — vượt mốc: băng rôn "Danh hiệu xưởng" trượt xuống giữa trên (bậc 2 to + sáng hơn), 3,4 s;
 *  • UnlockCard + useUnlockGlow — công cụ lần đầu gặp: thẻ trượt vào (biểu tượng + tên + "Cầm thử"), ô hotbar của nó loé sáng;
 *  • CineStrip — trong lúc cinematic hoàn thành màn: dải "ĐẠT!" nhỏ ở trên + sao bật theo nhịp cine-star (thẻ kết quả đầy đủ hiện sau cine-end).
 * Không chặn thao tác (pointer-events chỉ trên nút), không tràn viền, giảm chuyển động = không trượt / loé.
 */
import { useEffect, useRef, useState } from "react";
import { Package, Sparkles, X } from "lucide-react";
import { milestoneProgress, nextMilestone, type Milestone } from "@/lib/world/factory/milestones";
import { sfx } from "@/lib/world/sfx";
import { onFactoryEvent, useFactoryOutput } from "../factoryEvents";
import { useFactory, type Tool } from "../factoryState";
import { TOOL_META } from "./toolMeta";
import { PopStars, useCountUp } from "./juice";
import { useLaneSlot } from "./Lane";

type Lang = "vi" | "en";
type Tx = (vi: string, en: string) => string;

const fmtInt = (v: number, lang: Lang) => Math.round(v).toLocaleString(lang === "vi" ? "vi-VN" : "en-US");

export function OutputCounter({ T, lang }: { T: Tx; lang: Lang }) {
  const total = useFactoryOutput((s) => s.total);
  const shown = useCountUp(total, 650, false) ?? 0;
  const [bump, setBump] = useState(0);
  const prev = useRef(total);
  useEffect(() => {
    if (total > prev.current) setBump((b) => b + 1);
    prev.current = total;
  }, [total]);
  if (total <= 0) return null;
  const nx = nextMilestone(total);
  const p = milestoneProgress(total);
  return (
    <div
      className="w-fc__out"
      role="status"
      aria-label={`${T("Sản lượng xưởng", "Workshop output")}: ${fmtInt(total, lang)}`}
      title={nx ? `${T("Mốc kế", "Next milestone")}: ${nx[lang]} · ${fmtInt(nx.at, lang)}` : T("Đã qua mọi mốc", "Every milestone reached")}
    >
      <Package size={15} aria-hidden />
      <b key={bump} className="w-fc__outn">
        {fmtInt(shown, lang)}
      </b>
      <small>{T("kiện", "items")}</small>
      <i className="w-fc__outbar" style={{ width: `${Math.round(p * 100)}%` }} aria-hidden />
    </div>
  );
}

export function MilestoneBanner({ T, lang }: { T: Tx; lang: Lang }) {
  const [m, setM] = useState<{ m: Milestone; total: number; id: number } | null>(null);
  useEffect(() => {
    let t = 0;
    let id = 0;
    const off = onFactoryEvent((e) => {
      if (e.k !== "milestone") return;
      setM({ m: e.m, total: e.total, id: ++id });
      sfx.levelUp();
      window.clearTimeout(t);
      t = window.setTimeout(() => setM(null), e.m.tier >= 2 ? 4200 : 3400);
    });
    return () => {
      off();
      window.clearTimeout(t);
    };
  }, []);
  if (!m) return null;
  const nx = nextMilestone(m.total);
  return (
    <div key={m.id} className={`w-fc__ms t${m.m.tier}`} role="status" aria-live="polite">
      <span className="w-fc__mstag">
        <Sparkles size={13} aria-hidden /> {T("Danh hiệu xưởng", "Workshop title")}
      </span>
      <b className="w-fc__msname">{m.m[lang]}</b>
      <small>
        {fmtInt(m.m.at, lang)} {T("kiện đã giao", "items delivered")}
        {nx ? ` · ${T("mốc kế", "next")} ${fmtInt(nx.at, lang)}` : ""}
      </small>
    </div>
  );
}

/** công cụ vừa mở (để hotbar loé ô) — tự tắt sau 9 s hoặc khi đã cầm */
export function useUnlockGlow(): { fresh: Tool[]; dismiss: () => void } {
  const [fresh, setFresh] = useState<Tool[]>([]);
  useEffect(() => {
    let t = 0;
    const off = onFactoryEvent((e) => {
      if (e.k !== "unlock") return;
      const ok = e.tools.filter((x): x is Tool => x in TOOL_META);
      if (!ok.length) return;
      setFresh(ok);
      window.clearTimeout(t);
      t = window.setTimeout(() => setFresh([]), 9000);
    });
    return () => {
      off();
      window.clearTimeout(t);
    };
  }, []);
  const tool = useFactory((s) => s.tool);
  useEffect(() => {
    if (fresh.includes(tool)) setFresh([]);
  }, [tool, fresh]);
  return { fresh, dismiss: () => setFresh([]) };
}

export function UnlockCard({ tools, T, lang, onTry, onClose }: { tools: Tool[]; T: Tx; lang: Lang; onTry: (t: Tool) => void; onClose: () => void }) {
  useEffect(() => {
    if (tools.length) sfx.pickup(true);
  }, [tools]);
  // UI lượt 4: điện thoại ngang — thẻ vào khe thông tin (cột trái), ô công cụ thành lưới 3 cột, còn lại "+N" (ô hotbar vẫn loé)
  const { lane, shown: on } = useLaneSlot("unlock", tools.length > 0);
  if (!tools.length) return null;
  const shown = tools.slice(0, 3);
  return (
    <div className="w-fc__unl" data-lane={lane ? (on ? "on" : "wait") : undefined} data-label-avoid role="status" aria-live="polite">
      <span className="w-fc__unltag">{tools.length > 1 ? T("Công cụ mới", "New tools") : T("Công cụ mới", "New tool")}</span>
      <div className="w-fc__unlrow">
        {shown.map((t) => {
          const m = TOOL_META[t];
          const Icon = m.icon;
          return (
            <button key={t} type="button" className="w-fc__unlt" onClick={() => onTry(t)} title={T("Cầm thử", "Try it")}>
              <i aria-hidden>
                <Icon size={20} />
              </i>
              <span>{lang === "vi" ? m.vi : m.en}</span>
            </button>
          );
        })}
        {tools.length > shown.length && (
          <span className="w-fc__unlmore" title={tools.slice(3).map((t) => (lang === "vi" ? TOOL_META[t].vi : TOOL_META[t].en)).join(" · ")}>
            +{tools.length - shown.length}
          </span>
        )}
      </div>
      <button type="button" className="w-fc__unlx" onClick={onClose} aria-label={T("Đóng", "Close")}>
        <X size={16} />
      </button>
    </div>
  );
}

/** dải nhỏ trong lúc cinematic hoàn thành màn: "ĐẠT!" + sao bật theo cine-star (thẻ kết quả đầy đủ chờ cine-end) */
export function CineStrip({ n, lit, T }: { n: number; lit: number; T: Tx }) {
  return (
    <div className="w-fc__cine" role="status" aria-live="polite">
      <b>{T("Đạt!", "Passed!")}</b>
      <PopStars n={n} lit={lit} size={20} />
      <small>{T("chạm để bỏ qua", "tap to skip")}</small>
    </div>
  );
}
