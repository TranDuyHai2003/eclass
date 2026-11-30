"use client";
/**
 * Bản đồ lớn Quảng trường (phím M · chạm bản đồ nhỏ): mọi cổng / cửa / địa điểm / người, hướng + khoảng cách từ chỗ
 * đang đứng, nút "Dẫn đường" (cột sáng trong cảnh + mũi tên trên bản đồ nhỏ — scene/HubWaypoint.tsx, ui/Hud.tsx).
 * Bấm một điểm trên bản đồ hay một dòng trong danh sách đều chọn điểm đó.
 */
import { useEffect, useState } from "react";
import { Compass, Map as MapIcon, Navigation, X } from "lucide-react";
import { GARDEN, HUB_WALK_R, MUSEUM, PAVILION, POOL, YARD } from "@/lib/world/hubLayout";
import { HUB_DESTS, HUB_DEST_BY_ID, HUB_MAP_R, bearing, compassWord, type HubDest, type HubDestId } from "@/lib/world/hubMap";
import { useWorld } from "../store";
import { GamePanel } from "./Paged";
import { guideTo, openHubMap, useHubNav } from "./hubNav";
import "./bigmap.css";

const VB = HUB_MAP_R + 3;

/**
 * Chỗ đặt nhãn các khu (cổng ở mép vòng dạo): lùi vào trong theo bán kính 4,4 m; đè lên nhãn đã đặt thì lùi thêm từng
 * nấc 4 m (tham lam, kiểm hộp chữ ước lượng) — ba cổng sát nhau ở phía bắc / nam không còn đè chữ.
 */
type Box = { x0: number; x1: number; y0: number; y1: number };
const CH_W = 1.32; // bề ngang ước lượng mỗi ký tự (cỡ chữ 2,3 trong hệ toạ độ bản đồ)
function labelBox(cx: number, cy: number, text: string): Box {
  const w = text.length * CH_W;
  return { x0: cx - w / 2, x1: cx + w / 2, y0: cy - 2.4, y1: cy + 0.8 };
}
const hit = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
function placeLabels(lang: "vi" | "en"): Record<string, [number, number]> {
  const out: Record<string, [number, number]> = {};
  const boxes: Box[] = [];
  for (const d of HUB_DESTS) {
    if (d.kind !== "realm") continue;
    const mx = d.mx ?? d.x;
    const mz = d.mz ?? d.z;
    const rr = Math.hypot(mx, mz) || 1;
    const text = d.name[lang].split(" · ")[0];
    let best: [number, number] | null = null;
    let bb: Box | null = null;
    for (const k of [4.4, 8.4, 12.4, 16.4]) {
      const x = mx - (mx / rr) * k;
      const y = mz - (mz / rr) * k + 1;
      const box = labelBox(x, y, text);
      if (!boxes.some((o) => hit(o, box))) {
        best = [x, y];
        bb = box;
        break;
      }
      if (!best) {
        best = [x, y];
        bb = box;
      }
    }
    out[d.id] = best!;
    boxes.push(bb!);
  }
  return out;
}
const LABELS = { vi: placeLabels("vi"), en: placeLabels("en") };

function usePlayerPose() {
  const [pose, setPose] = useState(() => {
    const w = useWorld.getState();
    return { x: w.player.x, z: w.player.z, yaw: w.playerYaw };
  });
  useEffect(() => {
    const id = window.setInterval(() => {
      const w = useWorld.getState();
      setPose((p) => (Math.abs(p.x - w.player.x) + Math.abs(p.z - w.player.z) + Math.abs(p.yaw - w.playerYaw) > 0.05 ? { x: w.player.x, z: w.player.z, yaw: w.playerYaw } : p));
    }, 120);
    return () => window.clearInterval(id);
  }, []);
  return pose;
}

const GROUPS: { kind: HubDest["kind"]; name: { vi: string; en: string } }[] = [
  { kind: "realm", name: { vi: "Cổng vào các khu", en: "Gates & realms" } },
  { kind: "place", name: { vi: "Địa điểm", en: "Places" } },
  { kind: "npc", name: { vi: "Nhân vật", en: "People" } },
];

export function BigMap() {
  const open = useHubNav((s) => s.open);
  const scene = useWorld((s) => s.scene);
  if (!open || scene !== "hub") return null;
  return <BigMapPanel />;
}

function BigMapPanel() {
  const lang = useWorld((s) => (s.lang === "vi" ? "vi" : "en"));
  const vi = lang === "vi";
  const dest = useHubNav((s) => s.dest);
  const [sel, setSel] = useState<HubDestId>(dest ?? "factory");
  const p = usePlayerPose();
  const close = () => openHubMap(false);
  const s = HUB_DEST_BY_ID[sel];
  const far = (d: HubDest) => Math.round(Math.hypot(d.x - p.x, d.z - p.z));
  const dir = (d: HubDest) => compassWord(bearing(p.x, p.z, d.x, d.z), lang);
  // mũi tên người chơi: cùng quy ước bản đồ nhỏ (ui/Hud.tsx)
  const arrowDeg = ((Math.atan2(Math.cos(p.yaw), Math.sin(p.yaw)) + Math.PI / 2) * 180) / Math.PI;
  return (
    <GamePanel title={vi ? "Bản đồ Quảng trường" : "Plaza map"} icon={MapIcon} onClose={close} size="lg" tone="#7fd6ff" className="w-bigmap">
      <div className="w-bigmap__body" onClick={(e) => e.stopPropagation()}>
        <div className="w-bigmap__map">
          <svg viewBox={`${-VB} ${-VB} ${VB * 2} ${VB * 2}`} role="img" aria-label={vi ? "Bản đồ Quảng trường" : "Plaza map"}>
            <defs>
              <radialGradient id="bm-pave" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#3a4778" />
                <stop offset="100%" stopColor="#232a4d" />
              </radialGradient>
            </defs>
            <circle r={HUB_WALK_R + 1.2} fill="url(#bm-pave)" stroke="#ecd7a9" strokeOpacity="0.5" strokeWidth="0.5" />
            <circle r={HUB_WALK_R - 4} fill="none" stroke="#ecd7a9" strokeOpacity="0.18" strokeWidth="2.4" />
            <circle r={POOL.rim} fill="#2d6f9c" fillOpacity="0.75" stroke="#9fe6ff" strokeOpacity="0.6" strokeWidth="0.4" />
            <circle r={POOL.monument} fill="#ecd7a9" fillOpacity="0.8" />
            <circle cx={MUSEUM.x} cy={MUSEUM.z} r={MUSEUM.r} fill="#ecd7a9" fillOpacity="0.16" stroke="#ecd7a9" strokeOpacity="0.55" strokeWidth="0.4" />
            <circle cx={PAVILION.x} cy={PAVILION.z} r={PAVILION.r} fill="#ecd7a9" fillOpacity="0.16" stroke="#ecd7a9" strokeOpacity="0.55" strokeWidth="0.4" />
            <circle cx={GARDEN.x} cy={GARDEN.z} r={GARDEN.r} fill="#7fcf7a" fillOpacity="0.18" />
            <circle cx={YARD.x} cy={YARD.z} r={YARD.r} fill="#ff8f8f" fillOpacity="0.14" />
            <text x={0} y={-VB + 3.2} className="w-bigmap__n">
              N
            </text>
            {/* đường dẫn tới điểm đang chọn */}
            <line x1={p.x} y1={p.z} x2={s.x} y2={s.z} className="w-bigmap__route" />
            {HUB_DESTS.map((d) => {
              const mx = d.mx ?? d.x;
              const mz = d.mz ?? d.z;
              const on = d.id === sel;
              const big = d.kind === "realm";
              // nhãn khu: lùi vào trong (placeLabels, không đè nhau); địa điểm bên trong: dưới biểu tượng
              const lp = LABELS[lang][d.id];
              const lx = big && lp ? lp[0] : mx;
              const lz = big && lp ? lp[1] : mz + 3.4;
              return (
                <g
                  key={d.id}
                  className={`w-bigmap__pin ${on ? "is-on" : ""} ${dest === d.id ? "is-guided" : ""}`}
                  onClick={() => setSel(d.id)}
                  role="button"
                  aria-label={d.name[lang]}
                >
                  <circle cx={mx} cy={mz} r={big ? 2.3 : 1.6} fill={d.color} stroke="#12162b" strokeWidth="0.5" />
                  {on && <circle cx={mx} cy={mz} r={big ? 3.6 : 2.8} fill="none" stroke="#fff" strokeWidth="0.5" />}
                  {d.fresh && <circle cx={mx + 1.8} cy={mz - 1.8} r={0.9} fill="#ff4f86" />}
                  {(big || on) && (
                    <text x={lx} y={lz} className={`w-bigmap__label ${on ? "is-on" : ""}`}>
                      {d.name[lang].split(" · ")[0]}
                    </text>
                  )}
                </g>
              );
            })}
            <g transform={`translate(${p.x} ${p.z}) rotate(${arrowDeg})`}>
              <path d="M0 -2.6 L1.9 2 L0 1.1 L-1.9 2 Z" fill="#fff6dc" stroke="#3a2440" strokeWidth="0.45" />
            </g>
          </svg>
        </div>
        <div className="w-bigmap__side">
          <div className="w-bigmap__card" style={{ ["--c" as string]: s.color }}>
            <div className="w-bigmap__cardhead">
              <i />
              <b>{s.name[lang]}</b>
              {s.fresh && <em>{vi ? "Mới" : "New"}</em>}
            </div>
            <p>{s.blurb[lang]}</p>
            <p className="w-bigmap__dir">
              <Compass />
              {vi ? `Phía ${dir(s)} · cách ${far(s)} m` : `${dir(s)} · ${far(s)} m away`}
            </p>
            {dest === s.id ? (
              <button type="button" className="w-btn w-btn--ghost" onClick={() => guideTo(null)}>
                <X /> {vi ? "Hủy dẫn đường" : "Stop guiding"}
              </button>
            ) : (
              <button type="button" className="w-btn w-btn--gold" onClick={() => guideTo(s.id)}>
                <Navigation /> {vi ? "Dẫn đường" : "Guide me"}
              </button>
            )}
          </div>
          <div className="w-bigmap__list">
            {GROUPS.map((g) => (
              <section key={g.kind}>
                <h4>{g.name[lang]}</h4>
                {HUB_DESTS.filter((d) => d.kind === g.kind).map((d) => (
                  <button type="button" key={d.id} className={`w-bigmap__row ${d.id === sel ? "is-on" : ""}`} onClick={() => setSel(d.id)} onDoubleClick={() => guideTo(d.id)}>
                    <i style={{ background: d.color }} />
                    <span>{d.name[lang]}</span>
                    {d.fresh && <em>{vi ? "Mới" : "New"}</em>}
                    <small>
                      {dir(d)} · {far(d)} m
                    </small>
                  </button>
                ))}
              </section>
            ))}
          </div>
        </div>
      </div>
    </GamePanel>
  );
}
