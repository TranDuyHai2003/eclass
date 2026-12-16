"use client";
import { PERK_NEED, PERKS, type PerkId } from "@/lib/phao-dai/config";
import { CrystalIcon } from "./icons";

const ART = "/games/phao-dai/the";
/** Màu viền sáng từng lá (hợp với tranh) */
export const PERK_HUE: Record<PerkId, string> = {
  gold: "#ffc94d", streak: "#8f9bff", powder: "#ff8a4d", sight: "#63e0b0", chill: "#7fdcff", range: "#ffd98a", haste: "#ff7a6b", steel: "#a9c4ee",
  bounty: "#f2b84b", meteor: "#ff6a3c", hourglass: "#c99bff", heart: "#ff86b0", interest: "#9be36b", execute: "#e0627a",
};

export function PerkIcon({ id, className = "h-8 w-8" }: { id: PerkId; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- ảnh tĩnh nhỏ, đã nén sẵn
    <img src={`${ART}/${id}.webp`} alt={PERKS[id].name} title={`${PERKS[id].name}: ${PERKS[id].desc}`} draggable={false} className={`rounded-lg border-2 border-[#1a1530] object-cover ${className}`} />
  );
}

/** Chọn một trong ba Phước Lành; lá cuối mở khi đã đúng đủ câu. Màn dọc: ba hàng ngang; màn ngang: ba lá đứng */
export function PerkModal({ offer, need, cooling, onPick, onAsk }: { offer: PerkId[]; need: number; cooling: number; onPick: (id: PerkId) => void; onAsk: () => void }) {
  return (
    <div className="absolute inset-0 z-30 grid place-items-center overflow-y-auto overflow-x-hidden bg-[#0d0a24]/80 bg-cover bg-center p-3" style={{ backgroundImage: `linear-gradient(rgba(13,10,36,.35),rgba(13,10,36,.55)),url(${ART}/nen.webp)` }} role="dialog" aria-modal aria-label="Chọn Phước Lành" data-testid="phao-dai-perks">
      <div className="w-full max-w-3xl">
        <h2 className="pd-ink pd-slam text-center text-3xl font-black text-amber-200 [@media(max-height:500px)]:text-2xl">Phước Lành</h2>
        <p className="pd-ink-sm mt-1 text-center text-sm font-bold text-sky-100">Chọn một lá, có tác dụng tới hết trận</p>
        <div className="mt-3 grid gap-3 landscape:grid-cols-3 sm:gap-4">
          {offer.map((id, i) => {
            const locked = i === 2 && need > 0;
            const p = PERKS[id];
            return (
              <button
                key={id}
                type="button"
                data-perk={id}
                data-locked={locked}
                disabled={locked && cooling > 0}
                onClick={() => (locked ? onAsk() : onPick(id))}
                className="pd-card pd-in flex items-center gap-3 bg-gradient-to-b from-[#3a4d8a] to-[#1d2650] p-2 text-left landscape:flex-col landscape:gap-1.5 landscape:pb-3 landscape:text-center"
                style={{ animationDelay: `${i * 90}ms`, animationFillMode: "both", boxShadow: `inset 0 0 0 2px ${locked ? "#59648f" : PERK_HUE[id]}, 0 4px 0 #1a1530, 0 0 26px ${locked ? "transparent" : PERK_HUE[id] + "66"}` }}
              >
                <span className="relative block w-24 shrink-0 landscape:w-full">
                  {/* eslint-disable-next-line @next/next/no-img-element -- ảnh tĩnh nhỏ, đã nén sẵn */}
                  <img src={`${ART}/${locked ? "khoa" : id}.webp`} alt="" draggable={false} className="aspect-square w-full rounded-xl border-[2.5px] border-[#1a1530] object-cover landscape:mx-auto landscape:w-[min(100%,34vh)]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="pd-ink-sm block text-lg font-black leading-tight" style={{ color: locked ? "#c8d4f5" : PERK_HUE[id] }}>
                    {p.name}
                  </span>
                  <span className="mt-0.5 block text-[13px] font-semibold leading-snug text-slate-100">{p.desc}</span>
                  {locked && (
                    <span className="pd-btn pd-blue pd-ink-sm mt-1.5 inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-sm">
                      <CrystalIcon className="h-4 w-4" />
                      {cooling > 0 ? `Chờ ${cooling} giây` : `Đúng thêm ${need} câu để mở`}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
        {need > 0 && offer.length === 3 && (
          <p className="mt-2 text-center text-xs font-semibold text-slate-300">
            Đúng {PERK_NEED} câu giữa hai lần chọn là lá thứ ba tự mở. Câu đúng vẫn được Pha Lê như thường.
          </p>
        )}
      </div>
    </div>
  );
}
