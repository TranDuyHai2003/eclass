"use client";
import { useState, type ReactNode } from "react";
import { ECONOMY, SKILLS, TOWERS } from "@/lib/phao-dai/config";
import { CoinIcon, CrystalIcon, MeteorIcon, ShieldIcon, SnowIcon } from "./icons";

interface Step {
  title: string;
  body: ReactNode;
  art: ReactNode;
}

/** Hình minh hoạ nhỏ vẽ bằng SVG cho từng bước */
const Art = {
  pad: (
    <svg viewBox="0 0 120 70" className="h-20 w-auto">
      <ellipse cx="60" cy="52" rx="34" ry="12" fill="#a9c1e6" stroke="#4a6694" strokeWidth="2" />
      <ellipse cx="60" cy="49" rx="24" ry="8" fill="none" stroke="#f2c14e" strokeWidth="3" />
      <path d="M60 6v26m-10-10 10 10 10-10" stroke="#fff6c9" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </svg>
  ),
  wave: (
    <svg viewBox="0 0 120 70" className="h-20 w-auto">
      <path d="M8 50h40l10-20h54" stroke="#e2c88f" strokeWidth="12" fill="none" strokeLinejoin="round" />
      <circle cx="30" cy="44" r="7" fill="#4b4f6b" />
      <circle cx="52" cy="38" r="9" fill="#8d8577" />
      <rect x="92" y="6" width="22" height="26" rx="3" fill="#6f8fbf" />
      <path d="M103 0l7 10-7 12-7-12z" fill="#7fe9ff" />
    </svg>
  ),
  crystal: (
    <svg viewBox="0 0 120 70" className="h-20 w-auto">
      <rect x="6" y="10" width="70" height="50" rx="8" fill="#1e2a4a" stroke="#7fe9ff" strokeWidth="2" />
      <text x="41" y="42" fontSize="20" fill="#fff" textAnchor="middle" fontFamily="serif">
        x² ?
      </text>
      <path d="M98 12l14 14-14 30-14-30z" fill="#7fe9ff" stroke="#5b4bd6" strokeWidth="2" />
      <text x="98" y="68" fontSize="12" fill="#bdf0ff" textAnchor="middle">
        +1
      </text>
    </svg>
  ),
  upgrade: (
    <svg viewBox="0 0 120 70" className="h-20 w-auto">
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(${12 + i * 36} ${30 - i * 8})`}>
          <rect width="22" height={30 + i * 8} rx="3" fill={i === 2 ? "#7d9cd0" : "#6f8fbf"} />
          <rect y={-4} width="22" height="5" fill="#f2c14e" opacity={i ? 1 : 0} />
        </g>
      ))}
      <path d="M40 60h16m24 0h16" stroke="#f2c14e" strokeWidth="3" strokeLinecap="round" />
    </svg>
  ),
  skills: (
    <div className="flex items-center gap-3">
      <span className="grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-b from-orange-400 to-rose-700">
        <MeteorIcon className="h-9 w-9" />
      </span>
      <span className="grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-b from-sky-400 to-indigo-700">
        <SnowIcon className="h-9 w-9" />
      </span>
      <span className="grid h-14 w-14 place-items-center rounded-2xl bg-slate-700">
        <ShieldIcon className="h-9 w-9" />
      </span>
    </div>
  ),
};

export const TUTORIAL_STEPS: Step[] = [
  {
    title: "Xây tháp trên bệ đá",
    art: Art.pad,
    body: (
      <>
        Bấm vào bệ đá cạnh đường rồi chọn một trong sáu loại tháp, tốn <CoinIcon className="inline h-4 w-4" /> Vàng. <b>{TOWERS.archer.name}</b> bắn nhanh, <b>{TOWERS.cannon.name}</b> nổ lan, <b>{TOWERS.tesla.name}</b> giật nhiều quái, <b>{TOWERS.frost.name}</b> làm chậm, <b>{TOWERS.alchemy.name}</b> xuyên giáp, <b>{TOWERS.barracks.name}</b> cho lính ra chặn đường.
        <span className="mt-2 block text-sm text-slate-300">Vuốt để xoay góc nhìn, chụm hai ngón hoặc lăn chuột để phóng to (phóng to rồi thì kéo để xem chỗ khác), chạm đúp để về như cũ.</span>
      </>
    ),
  },
  {
    title: "Bắt đầu đợt quái",
    art: Art.wave,
    body: <>Bấm “Bắt đầu đợt” (phím Cách). Bảng “Đợt tới” cho biết trước quái nào sắp ra để xây đúng tháp. Mỗi con lọt tới Pha Lê trừ mạng; hạ quái và qua đợt để có thêm Vàng. Quái ra hết thì gọi sớm đợt kế được thưởng.</>,
  },
  {
    title: "Trả lời câu Toán lấy Pha Lê",
    art: Art.crystal,
    body: (
      <>
        Bấm “Trả lời lấy Pha Lê” bất cứ lúc nào — trận tạm dừng khi trả lời. Đúng +1 <CrystalIcon className="inline h-4 w-4" />, đúng liền {ECONOMY.streakEvery} câu thưởng thêm. Sai phải chờ {ECONOMY.wrongCooldown} giây.
      </>
    ),
  },
  {
    title: "Nâng tháp bằng Pha Lê",
    art: Art.upgrade,
    body: <>Bấm vào tháp đã xây để nâng lên cấp 2, 3 (cần Vàng + Pha Lê), rồi chọn một trong hai hướng ở cấp 4. Cứ ba đợt được chọn một lá Phước Lành; đúng thêm 2 câu thì mở cả lá thứ ba.</>,
  },
  {
    title: "Kỹ năng Pha Lê",
    art: Art.skills,
    body: (
      <>
        Khi quái đang tới: <b>{SKILLS.meteor.name}</b> ({SKILLS.meteor.cost} Pha Lê) — bấm nút rồi chọn chỗ trên bản đồ. <b>{SKILLS.freeze.name}</b> ({SKILLS.freeze.cost} Pha Lê) — mọi quái đứng im {SKILLS.freeze.duration} giây. <b>Khiên</b> ({ECONOMY.shieldCost} Pha Lê) — +{ECONOMY.shieldLives} mạng.
      </>
    ),
  },
];

/** Hướng dẫn 5 bước (lần đầu vào trận, hoặc mở lại từ màn chọn) */
export function Tutorial({ onDone }: { onDone: () => void }) {
  const [i, setI] = useState(0);
  const step = TUTORIAL_STEPS[i];
  const last = i === TUTORIAL_STEPS.length - 1;
  return (
    <div className="absolute inset-0 z-50 grid place-items-center bg-slate-950/65 p-4" data-testid="phao-dai-tutorial" role="dialog" aria-modal aria-label="Hướng dẫn chơi">
      <div className="pd-panel pd-in w-full max-w-md p-5">
        <div className="flex items-center justify-between text-xs font-semibold text-sky-200">
          <span>
            Hướng dẫn {i + 1}/{TUTORIAL_STEPS.length}
          </span>
          <button type="button" onClick={onDone} className="rounded px-2 py-1 text-slate-300 hover:text-white" data-testid="phao-dai-tutorial-skip">
            Bỏ qua
          </button>
        </div>
        <div className="mt-3 grid min-h-24 place-items-center">{step.art}</div>
        <h2 className="pd-ink mt-3 text-xl font-black text-amber-200">{step.title}</h2>
        <p className="mt-1 text-sm leading-relaxed text-slate-200">{step.body}</p>
        <div className="mt-4 flex items-center justify-between">
          <div className="flex gap-1.5">
            {TUTORIAL_STEPS.map((_, k) => (
              <span key={k} className={`h-2.5 w-2.5 rounded-full border-2 border-[#1a1530] ${k === i ? "bg-amber-300" : "bg-slate-600"}`} />
            ))}
          </div>
          <div className="flex gap-2">
            {i > 0 && (
              <button type="button" onClick={() => setI(i - 1)} className="pd-btn pd-night pd-ink-sm rounded-xl px-4 py-2 text-sm">
                Lùi
              </button>
            )}
            <button
              type="button"
              onClick={() => (last ? onDone() : setI(i + 1))}
              className="pd-btn pd-green pd-ink-sm rounded-xl px-5 py-2 text-sm"
              data-testid="phao-dai-tutorial-next"
            >
              {last ? "Vào chơi!" : "Tiếp"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
