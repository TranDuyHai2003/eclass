"use client";
/**
 * Giao diện tối thiểu của Làng Bến Mây (F0): nút / phím Tab bật chế độ quy hoạch (máy quay 2.5D chéo, xoay nấc 90° bằng Q / E hoặc nút),
 * gợi ý nổi khi xem ô luống, chọn mùa (chỉ bản dev — khung LUT đổi mùa).
 */
import { Grid3x3, RotateCcw, RotateCw } from "lucide-react";
import { useWorld } from "../../store";
import { SEASONS, SEASON_LOOK } from "@/lib/world/farm/farmSeasons";
import { rotateFarmCam, togglePlan, useFarm } from "./farmState";

export function FarmUi() {
  const vi = useWorld((s) => s.lang === "vi");
  const hint = useFarm((s) => s.hint);
  const season = useFarm((s) => s.season);
  const plan = useFarm((s) => s.plan);
  const time = useFarm((s) => s.time);
  const dev = process.env.NODE_ENV !== "production";
  return (
    <>
      <div className="pointer-events-auto absolute right-3 top-1/2 z-20 flex -translate-y-1/2 flex-col gap-2" data-farm-ui>
        <button type="button" aria-pressed={plan} aria-label={vi ? "Chế độ quy hoạch (Tab)" : "Planning view (Tab)"} title={vi ? "Quy hoạch (Tab)" : "Plan (Tab)"} className={`w-btn ${plan ? "w-btn--gold" : "w-btn--ghost"} !h-11 !w-11 !p-0`} onClick={() => togglePlan()}>
          <Grid3x3 size={20} className="mx-auto" />
        </button>
        {plan && (
          <>
            <button type="button" aria-label={vi ? "Xoay máy quay trái (Q)" : "Rotate camera left (Q)"} className="w-btn w-btn--ghost !h-11 !w-11 !p-0" onClick={() => rotateFarmCam(-1)}>
              <RotateCcw size={20} className="mx-auto" />
            </button>
            <button type="button" aria-label={vi ? "Xoay máy quay phải (E)" : "Rotate camera right (E)"} className="w-btn w-btn--ghost !h-11 !w-11 !p-0" onClick={() => rotateFarmCam(1)}>
              <RotateCw size={20} className="mx-auto" />
            </button>
          </>
        )}
      </div>
      {hint && (
        <div className="pointer-events-none absolute bottom-28 left-1/2 z-20 -translate-x-1/2 rounded-full bg-black/55 px-4 py-2 text-sm font-bold text-white shadow-lg backdrop-blur">
          {hint.text}
        </div>
      )}
      {dev && (
        <div className="pointer-events-auto absolute left-3 top-24 z-20 flex gap-1 rounded-full bg-black/35 p-1 text-xs text-white backdrop-blur" data-farm-season>
          {SEASONS.map((s) => (
            <button key={s} type="button" onClick={() => useFarm.setState({ season: s })} className={`rounded-full px-2 py-1 ${s === season ? "bg-white/85 font-bold text-black" : ""}`}>
              {SEASON_LOOK[s].name[vi ? "vi" : "en"]}
            </button>
          ))}
          <button type="button" onClick={() => useFarm.setState((st) => ({ time: st.time === "morning" ? "golden" : "morning" }))} className="rounded-full bg-white/20 px-2 py-1">
            {time === "morning" ? (vi ? "Sáng" : "Morning") : vi ? "Giờ vàng" : "Golden hour"}
          </button>
        </div>
      )}
    </>
  );
}
