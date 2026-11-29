"use client";
/**
 * Tơ nhện trên HUD: nút cảm ứng (điện thoại — tự ngắm điểm bám gần tâm màn hình nhất; chạm = kéo, giữ = đu) và bảng đo
 * tuỳ chọn (Cài đặt › Điều khiển › Bảng đo tơ nhện): độ dài dây L, chu kỳ T = 2π√(L/g), vận tốc đáy dự đoán v = √(2gh)
 * so với đo được, hai thử thách. Đọc useRopeUi (cập nhật ≤ 8 lần / giây) — không setState mỗi khung.
 * Ngắm trúng bạn cùng tổ → nhãn nhỏ "Giữ V: kéo <tên>" (grapple/yank.ts), đang kéo → "Đang kéo <tên>…".
 */
import { useEffect, useState } from "react";
import { Spline } from "lucide-react";
import { useWorld } from "../store";
import { useScope } from "../scope";
import { usePrefs } from "../ui/prefs";
import { ropePress, ropeRelease, useRopeUi } from "./rope";
import { ROPE_G } from "@/lib/world/grapple";
import { keyOf } from "@/lib/world/prefs";
import "./grapple.css";

export function GrappleHud() {
  const mode = useRopeUi((s) => s.mode);
  const overlay = useWorld((s) => s.overlay);
  const scene = useWorld((s) => s.scene);
  const scope = useScope((s) => s.on);
  const photo = usePrefs((s) => s.photo);
  const meter = usePrefs((s) => s.ropeHud);
  const [touch, setTouch] = useState(false);
  useEffect(() => setTouch(window.matchMedia("(pointer: coarse)").matches), []);
  if (mode === "off" || overlay || scope || photo) return null;
  return (
    <>
      {touch && <RopeButton armed={scene === "hub" || scene === "expanse"} />}
      {meter && <RopeMeter />}
      <MateHint touch={touch} />
    </>
  );
}

/** nhắc kéo bạn cùng tổ (chỉ hiện khi đang ngắm trúng / đang kéo một bạn) */
function MateHint({ touch }: { touch: boolean }) {
  const mate = useRopeUi((s) => s.mate);
  const pulling = useRopeUi((s) => s.pulling);
  const vi = useWorld((s) => s.lang === "vi");
  if (!mate) return null;
  const k = touch ? (vi ? "Giữ nút tơ" : "Hold web") : `${vi ? "Giữ" : "Hold"} ${keyOf("grapple")}`;
  return (
    <div className={`w-rope-mate ${pulling ? "is-pulling" : ""}`} role="status" aria-live="polite">
      <Spline aria-hidden />
      {pulling ? (vi ? `Đang kéo ${mate}…` : `Pulling ${mate}…`) : vi ? `${k}: kéo ${mate} lại gần` : `${k}: pull ${mate} closer`}
    </div>
  );
}

function RopeButton({ armed }: { armed: boolean }) {
  const target = useRopeUi((s) => s.target);
  const cdUntil = useRopeUi((s) => s.cdUntil);
  const vi = useWorld((s) => s.lang === "vi");
  const [cd, setCd] = useState(false);
  useEffect(() => {
    const left = cdUntil - performance.now();
    if (left <= 0) return;
    setCd(true);
    const id = window.setTimeout(() => setCd(false), left);
    return () => window.clearTimeout(id);
  }, [cdUntil]);
  return (
    <div className={`w-rope-slot ${armed ? "is-armed" : ""}`}>
      <button
        type="button"
        className={`w-skill w-rope-btn ${target ? "is-target" : ""} ${cd ? "is-cd" : ""}`}
        aria-label={vi ? "Tơ nhện: chạm để kéo tới, giữ để đu" : "Web line: tap to zip, hold to swing"}
        title={vi ? "Tơ nhện (chạm: kéo · giữ: đu)" : "Web line (tap: zip · hold: swing)"}
        onPointerDown={(e) => {
          e.stopPropagation();
          (e.currentTarget as HTMLButtonElement).setPointerCapture?.(e.pointerId);
          ropePress();
        }}
        onPointerUp={() => ropeRelease()}
        onPointerCancel={() => ropeRelease()}
        onLostPointerCapture={() => ropeRelease()}
      >
        <Spline className="w-skill__icon" strokeWidth={2.2} />
        <span className="w-key">{keyOf("grapple")}</span>
      </button>
    </div>
  );
}

const f1 = (v: number, vi: boolean) => (vi ? v.toFixed(1).replace(".", ",") : v.toFixed(1));

function RopeMeter() {
  const vi = useWorld((s) => s.lang === "vi");
  const s = useRopeUi();
  const has = s.L > 0;
  return (
    <aside className="w-rope-meter" aria-live="off">
      <header>
        <Spline aria-hidden />
        <b>{vi ? "Tơ nhện" : "Web line"}</b>
        <kbd>{keyOf("grapple")}</kbd>
      </header>
      {has ? (
        <dl>
          <dt>L</dt>
          <dd>{f1(s.L, vi)} m</dd>
          <dt>T = 2π√(L/g)</dt>
          <dd>{f1(s.T, vi)} s</dd>
          <dt>{vi ? "v đáy = √(2gh)" : "v bottom = √(2gh)"}</dt>
          <dd>
            {f1(s.vPred, vi)} m/s
            <small>
              {vi ? " · đo " : " · measured "}
              {f1(s.vMeas, vi)}
            </small>
          </dd>
        </dl>
      ) : (
        <p className="w-rope-meter__hint">{vi ? "Giữ phím / nút để đu — bảng sẽ đo cú đu." : "Hold the key / button to swing — the meter measures it."}</p>
      )}
      <p className="w-rope-meter__g">g = {ROPE_G} m/s² {vi ? "(thế giới này)" : "(this world)"}</p>
      <ul>
        <li className={s.ch1 ? "is-done" : ""}>
          {s.ch1 ? "✓ " : "○ "}
          {vi ? "Một cú đu bay xa ≥ 30 m" : "One swing, fly ≥ 30 m"}
          {s.best > 0 && <small> · {vi ? "xa nhất" : "best"} {f1(s.best, vi)} m</small>}
        </li>
        <li className={s.ch2 ? "is-done" : ""}>
          {s.ch2 ? "✓ " : "○ "}
          {vi ? "Nối 3 cú đu không chạm đất" : "Chain 3 swings without landing"}
          {s.chain > 0 && !s.ch2 && <small> · {s.chain}/3</small>}
        </li>
      </ul>
    </aside>
  );
}
