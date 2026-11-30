"use client";
/**
 * Thư khố — HUD chống kẹt (gắn trong ui/Hud.tsx khi scene === "archive"):
 *  • la bàn "Lối ra" ở giữa trên: mũi tên xoay theo hướng nhìn, chỉ tới góc rẽ kế tiếp của đường thoát
 *    (lib/world/archiveExit.ts — tầng 0: cửa sảnh rồi ô cửa trăng; tầng sâu: cầu thang lên gần nhất) + quãng đường;
 *  • nút "Rời Thư khố" (bấm hai lần để chắc) → về Sảnh Bất Khả qua cổng chung "world:portal" từ mọi tầng;
 *  • lần đầu vào: một dòng gợi ý "Lối ra: ô cửa trăng cuối sảnh…" (lưu localStorage).
 * drawArchiveMinimap: vẽ thêm lên bản đồ nhỏ — ô mở quanh người chơi, đường tới điểm kế tiếp, ngôi sao lối ra ghim mép.
 */
import { useEffect, useRef, useState } from "react";
import { useWorld } from "../../store";
import { t as tt } from "@/lib/world/i18n";
import { archiveFloor, CELL, cellBits, HALL, OPEN, STAIRS } from "@/lib/world/archiveLayout";
import { exitGuide, routeFor, type ExitGuide } from "@/lib/world/archiveExit";
import { qolToast } from "../../ui/notes";
import { photoOn } from "../../ui/prefs";

const HINT_KEY = "world.archive.exitHint.v1";

/** chỉ dẫn thoát hiện tại của người chơi (dùng chung HUD + bản đồ nhỏ) */
export function currentGuide(): ExitGuide {
  const p = useWorld.getState().player;
  const r = routeFor(Math.round(p.x / CELL), Math.round(p.z / CELL), archiveFloor());
  return exitGuide(r, p.x, p.z);
}

export function ArchiveHud() {
  const lang = useWorld((s) => s.lang);
  const arrow = useRef<HTMLSpanElement>(null);
  const [g, setG] = useState<{ label: string; m: number } | null>(null);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    const tick = () => {
      if (photoOn()) {
        setG(null);
        return;
      }
      const w = useWorld.getState();
      const e = currentGuide();
      const dx = e.wx - w.player.x;
      const dz = e.wz - w.player.z;
      // hướng nhìn của máy quay trên mặt đất + vectơ phải → góc tương đối (0 = thẳng trước mặt, + = bên phải)
      const fx = -Math.sin(w.camYaw);
      const fz = -Math.cos(w.camYaw);
      const ang = Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz);
      if (arrow.current) arrow.current.style.transform = `rotate(${ang}rad)`;
      const label = e.kind === "window" ? tt(lang, "archiveCompassWindow") : e.kind === "stairs" || (e.kind === "far" && e.floor > 0) ? tt(lang, "archiveCompassStairs", { n: e.floor }) : tt(lang, "archiveCompassDoor");
      const m = Math.max(1, Math.round(e.meters));
      setG((o) => (o && o.label === label && o.m === m ? o : { label, m }));
    };
    tick();
    const id = window.setInterval(tick, 150);
    return () => window.clearInterval(id);
  }, [lang]);
  // gợi ý lần đầu vào Thư khố
  useEffect(() => {
    let seen = false;
    try {
      seen = localStorage.getItem(HINT_KEY) === "1";
      localStorage.setItem(HINT_KEY, "1");
    } catch {
      /* không lưu được: vẫn hiện */
    }
    if (seen) return;
    const id = window.setTimeout(() => qolToast(tt(useWorld.getState().lang, "archiveExitHint"), { key: "archive-exit", ms: 11000 }), 2200);
    return () => window.clearTimeout(id);
  }, []);
  useEffect(() => {
    if (!confirm) return;
    const id = window.setTimeout(() => setConfirm(false), 3000);
    return () => window.clearTimeout(id);
  }, [confirm]);
  if (!g) return null;
  const leave = () => {
    if (!confirm) {
      setConfirm(true);
      return;
    }
    setConfirm(false);
    window.dispatchEvent(new CustomEvent("world:portal", { detail: "impossible" }));
  };
  return (
    <div
      className="pointer-events-auto"
      style={{ position: "absolute", left: "50%", top: "calc(env(safe-area-inset-top, 0px) + 12px)", transform: "translateX(-50%)", display: "flex", gap: 8, alignItems: "center", zIndex: 5, maxWidth: "calc(100vw - 32px)" }}
    >
      <div
        role="status"
        aria-label={`${g.label} · ${g.m} m`}
        style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 12px 5px 6px", borderRadius: 999, background: "rgba(8,14,10,0.62)", boxShadow: "inset 0 0 0 1px rgba(95,227,154,0.45)", color: "#dff8e6", font: "600 13px/1.2 system-ui, sans-serif", whiteSpace: "nowrap" }}
      >
        <span style={{ width: 26, height: 26, borderRadius: 999, background: "#1fae5b", display: "grid", placeItems: "center", boxShadow: "0 0 10px rgba(56,255,138,0.45)" }}>
          <span ref={arrow} aria-hidden style={{ display: "block", color: "#f4fff6", fontSize: 17, lineHeight: 1, transition: "transform 140ms linear" }}>
            ↑
          </span>
        </span>
        <span>{g.label}</span>
        <span style={{ opacity: 0.7 }}>{g.m} m</span>
      </div>
      <button
        type="button"
        onClick={leave}
        aria-label={tt(lang, "archiveLeave")}
        style={{ padding: "6px 12px", borderRadius: 999, border: "none", cursor: "pointer", background: confirm ? "#ffc857" : "rgba(20,18,14,0.62)", color: confirm ? "#1d1606" : "#eadfc8", boxShadow: "inset 0 0 0 1px rgba(234,223,200,0.35)", font: "600 13px/1.2 system-ui, sans-serif", whiteSpace: "nowrap" }}
      >
        {confirm ? tt(lang, "archiveLeaveConfirm") : tt(lang, "archiveLeave")}
      </button>
    </div>
  );
}

/** vẽ thêm lên bản đồ nhỏ (Hud.tsx gọi khi scene === "archive"): ô mở quanh, sảnh, giếng, đường tới điểm kế tiếp + ngôi sao */
export function drawArchiveMinimap(ctx: CanvasRenderingContext2D, R: number, dpr: number, toMap: (x: number, z: number) => readonly [number, number], scale: number, px: number, pz: number) {
  const ci = Math.round(px / CELL);
  const cj = Math.round(pz / CELL);
  const n = Math.ceil(R / scale / CELL) + 1;
  const s = CELL * scale;
  const fl = archiveFloor();
  for (let j = cj - n; j <= cj + n; j++)
    for (let i = ci - n; i <= ci + n; i++) {
      const b = cellBits(i, j);
      const [x, y] = toMap(i * CELL, j * CELL);
      if (b & OPEN) {
        ctx.fillStyle = b & STAIRS && fl >= 0 ? "rgba(255,200,87,0.55)" : "rgba(236,215,169,0.16)";
        ctx.fillRect(x - s / 2 + 0.5, y - s / 2 + 0.5, s - 1, s - 1);
      }
    }
  if (fl === 0) {
    const [x0, y0] = toMap(-HALL.innerX, HALL.end);
    const [x1, y1] = toMap(HALL.innerX, HALL.front0);
    ctx.fillStyle = "rgba(159,182,255,0.22)";
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  }
  const g = currentGuide();
  const edge = R - 6 * dpr;
  const pin = (wx: number, wz: number) => {
    let [x, y] = toMap(wx, wz);
    const ox = x - R;
    const oy = y - R;
    const o = Math.hypot(ox, oy);
    if (o > edge) {
      x = R + (ox / o) * edge;
      y = R + (oy / o) * edge;
    }
    return [x, y] as const;
  };
  const [wx, wy] = pin(g.wx, g.wz);
  ctx.strokeStyle = "rgba(95,227,154,0.9)";
  ctx.lineWidth = 2 * dpr;
  ctx.setLineDash([4 * dpr, 3 * dpr]);
  ctx.beginPath();
  ctx.moveTo(R, R);
  ctx.lineTo(wx, wy);
  ctx.stroke();
  ctx.setLineDash([]);
  const [tx, ty] = pin(g.tx, g.tz);
  ctx.fillStyle = "#5fe39a";
  ctx.strokeStyle = "#0b1a10";
  ctx.lineWidth = 1.5 * dpr;
  ctx.beginPath();
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2 - Math.PI / 2;
    const rr = (k % 2 ? 3 : 7) * dpr;
    ctx.lineTo(tx + Math.cos(a) * rr, ty + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}
