"use client";
/**
 * HUD B1 · Thế giới phản ứng (PLAN.md "Giai đoạn 2 — B1") — vi + en, nút ≥ 44 px, điện thoại dọc = tấm dưới:
 *  • B1BarChips: chip thời tiết (trạng thái + mực nước) + nút "Tình hình" (huy hiệu = cảnh báo sắp tới).
 *  • B1Alerts: dải cảnh báo TĨNH (tối đa 3) — đếm ngược tới tác động; không chớp / không trượt (giảm chuyển động: không có gì để tắt).
 *  • B1Panel: Cảnh báo · Thời tiết (dự báo xác suất, triều, Brier, tin dự báo, bảo hiểm) · Thị trường (giá khớp, lịch sử, kho bến,
 *    giá sàn / giữ hàng, gói thầu nộp giá kín) · Nhiễu (bản đồ nhiệt chunk, tổ, mây, tháp, sổ bảo toàn, đội ổn định) · Đối thủ.
 */
import { createElement, useEffect, useMemo, useRef, useState } from "react";
import { create } from "zustand";
import { AlertTriangle, AudioLines, CloudLightning, CloudSun, Gavel, Landmark, Radar, ShieldHalf, Store, Sun, ThermometerSun, Waves, Wind, Wrench, X } from "lucide-react";
import { ITEMS, TPS, type L2 } from "@/lib/world/factory/defs";
import type { B1Alert, B1View } from "@/lib/world/factory/world/reactive";
import { WS_NAME } from "@/lib/world/factory/world/weather";
import { UNIT_DEF } from "@/lib/world/factory/world/swarm";
import { useSandbox, worldOp } from "./sandboxState";
import { useLaneSlot } from "../ui/Lane";
import "./b1.css";

type Tx = (vi: string, en: string) => string;
type Lang = "vi" | "en";
export type B1Tab = "alerts" | "wx" | "mkt" | "noise" | "rival";
export const useB1 = create<{ tab: B1Tab; showNoise: boolean }>(() => ({ tab: "alerts", showNoise: false }));

const fmtT = (ticks: number) => {
  const s = Math.max(0, Math.round(ticks / TPS));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const xu = (h: number, lang: Lang) => (h / 10).toLocaleString(lang === "vi" ? "vi-VN" : "en-US", { maximumFractionDigits: 1 });
const pct = (p: number) => `${Math.round(p / 10)}%`;
const tx = (m: L2, lang: Lang) => (lang === "vi" ? m.vi : m.en);
const WX_ICON = [Sun, Wind, CloudLightning, ThermometerSun];
const WX_COL = ["#8fd6ff", "#a6f0c6", "#ff9f7a", "#ffd36e"];
const LOSS_KINDS = new Set(["wave", "flood", "dock", "storm", "heat", "rival"]);
const iconOf = (k: B1Alert["kind"]) => (k === "wave" ? Radar : k === "flood" ? Waves : k === "dock" ? Landmark : k === "storm" ? CloudLightning : k === "heat" ? ThermometerSun : k === "tender" ? Gavel : AlertTriangle);

const openTab = (tab: B1Tab) => {
  useB1.setState({ tab });
  useSandbox.setState({ panel: "b1" });
};

// ───────────── chip trên thanh ─────────────

export function B1BarChips({ T, lang }: { T: Tx; lang: Lang }) {
  const v = useSandbox((s) => s.stats?.b1);
  const panel = useSandbox((s) => s.panel);
  const tab = useB1((s) => s.tab);
  if (!v) return null;
  const Icon = WX_ICON[v.wx.state];
  const upcoming = v.alerts.filter((a) => LOSS_KINDS.has(a.kind) && a.eta > v.t).length;
  const name = tx(WS_NAME[v.wx.state], lang);
  return (
    <>
      <button
        type="button"
        className={`w-sb__btn w-b1__wx ${panel === "b1" && tab === "wx" ? "is-on" : ""}`}
        onClick={() => (panel === "b1" ? useSandbox.setState({ panel: null }) : openTab("wx"))}
        title={T(`Thời tiết: ${name} · mực nước ${v.wx.wl}${v.hazards ? "" : " (Hoà bình: chỉ quan sát)"}`, `Weather: ${name} · water ${v.wx.wl}${v.hazards ? "" : " (Peaceful: observe only)"}`)}
        aria-label={T(`Thời tiết ${name}`, `Weather ${name}`)}
      >
        <Icon size={17} style={{ color: WX_COL[v.wx.state] }} /> <span>{name}</span>
        <small className="w-b1__wl" aria-hidden>
          <Waves size={12} /> {v.wx.wl}
        </small>
      </button>
      <button type="button" data-tut="b1-sit" className={`w-sb__btn ${panel === "b1" && tab !== "wx" ? "is-on" : ""}`} onClick={() => (panel === "b1" ? useSandbox.setState({ panel: null }) : openTab(upcoming ? "alerts" : "mkt"))} aria-expanded={panel === "b1"}>
        <Store size={17} /> <span>{T("Tình hình", "Situation")}</span>
        {upcoming > 0 && <b className="w-sb__badge w-b1__badge">{upcoming}</b>}
      </button>
    </>
  );
}

// ───────────── dải cảnh báo ─────────────

export function B1Alerts({ T, lang }: { T: Tx; lang: Lang }) {
  const v = useSandbox((s) => s.stats?.b1);
  const panel = useSandbox((s) => s.panel);
  const [hidden, setHidden] = useState<number[]>([]);
  const [page, setPage] = useState(0);
  const list = !v || panel ? [] : v.alerts.filter((a) => LOSS_KINDS.has(a.kind) && a.seat === 1 && a.eta > v.t - 10 * TPS && !hidden.includes(a.id)).slice(-3);
  // UI lượt 4 — điện thoại ngang: cảnh báo vào khe thông tin (cột trái), MỘT thẻ (gấp nhất trước) + nút lật "1/3 ▸" thay vì 3 dải chồng
  // lên thanh thế giới mở / hotbar
  const { lane, shown, attr } = useLaneSlot("alert", list.length > 0);
  if (!v || !list.length) return null;
  if (lane) {
    const sorted = [...list].sort((a, b) => a.eta - b.eta);
    const a = sorted[page % sorted.length];
    const left = a.eta - v.t;
    return (
      <div className="w-b1__alerts is-lane" data-lane={shown ? "on" : "wait"} data-label-avoid role="status" aria-live="polite">
        <div key={a.id} className={`w-b1__alert w-fc__glass ${a.obs ? "is-obs" : ""} k-${a.kind}`}>
          <header className="w-b1__ah">
            {createElement(iconOf(a.kind), { size: 17, "aria-hidden": true })}
            <span>{T("Cảnh báo", "Alert")}</span>
            <b className="w-b1__eta" title={T("Còn bao lâu", "Time until impact")}>
              {left > 0 ? fmtT(left) : T("đang diễn ra", "now")}
            </b>
            {sorted.length > 1 && (
              <button type="button" className="w-b1__pg" onClick={() => setPage((p) => (p + 1) % sorted.length)} aria-label={T("Cảnh báo kế", "Next alert")}>
                {(page % sorted.length) + 1}/{sorted.length} ▸
              </button>
            )}
            <button type="button" className="w-b1__x" onClick={() => setHidden((h) => [...h, a.id])} aria-label={T("Ẩn cảnh báo", "Hide alert")}>
              <X size={14} />
            </button>
          </header>
          <p>
            {tx(a.msg, lang)}
            {a.obs && <em> {T("(Hoà bình: chỉ quan sát)", "(Peaceful: observe only)")}</em>}
          </p>
        </div>
      </div>
    );
  }
  return (
    <div className="w-b1__alerts" data-lane={attr} role="status" aria-live="polite">
      {list.map((a) => {
        const I = iconOf(a.kind);
        const left = a.eta - v.t;
        return (
          <div key={a.id} className={`w-b1__alert w-fc__glass ${a.obs ? "is-obs" : ""} k-${a.kind}`}>
            <I size={18} aria-hidden />
            <p>
              {tx(a.msg, lang)}
              {a.obs && <em> {T("(Hoà bình: chỉ quan sát)", "(Peaceful: observe only)")}</em>}
            </p>
            <b className="w-b1__eta" title={T("Còn bao lâu", "Time until impact")}>
              {left > 0 ? fmtT(left) : T("đang diễn ra", "now")}
            </b>
            <button type="button" className="w-b1__x" onClick={() => setHidden((h) => [...h, a.id])} aria-label={T("Ẩn cảnh báo", "Hide alert")}>
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

// ───────────── bảng ─────────────

export function B1Panel({ T, lang }: { T: Tx; lang: Lang }) {
  const v = useSandbox((s) => s.stats?.b1);
  const tab = useB1((s) => s.tab);
  if (!v) return null;
  const tabs: { id: B1Tab; vi: string; en: string; icon: typeof Sun }[] = [
    { id: "alerts", vi: "Cảnh báo", en: "Alerts", icon: AlertTriangle },
    { id: "wx", vi: "Thời tiết", en: "Weather", icon: CloudSun },
    { id: "mkt", vi: "Thị trường", en: "Market", icon: Store },
    { id: "noise", vi: v.swarmOn ? "Nhiễu · bầy" : "Nhiễu", en: v.swarmOn ? "Noise · swarm" : "Noise", icon: AudioLines },
    { id: "rival", vi: "Đối thủ", en: "Rival", icon: Landmark },
  ];
  return (
    <section className="w-sb__panel w-sb__panel--map w-b1 w-fc__glass" aria-label={T("Tình hình thế giới", "World situation")}>
      <h4 className="w-sb__head">
        <Store size={16} /> {T("Tình hình thế giới", "World situation")}
        <button type="button" onClick={() => useSandbox.setState({ panel: null })} aria-label={T("Đóng", "Close")}>
          <X size={16} />
        </button>
      </h4>
      <div className="w-b1__tabs" role="tablist">
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={`w-sb__chip ${tab === t.id ? "is-on" : ""}`} onClick={() => useB1.setState({ tab: t.id })}>
            <t.icon size={15} /> {T(t.vi, t.en)}
          </button>
        ))}
      </div>
      {tab === "alerts" && <AlertsTab v={v} T={T} lang={lang} />}
      {tab === "wx" && <WeatherTab v={v} T={T} lang={lang} />}
      {tab === "mkt" && <MarketTab v={v} T={T} lang={lang} />}
      {tab === "noise" && <NoiseTab v={v} T={T} lang={lang} />}
      {tab === "rival" && <RivalTab v={v} T={T} lang={lang} />}
    </section>
  );
}

type P = { v: B1View; T: Tx; lang: Lang };

function AlertsTab({ v, T, lang }: P) {
  const list = v.alerts.slice().reverse();
  return (
    <>
      <p className="w-sb__note">
        {v.hazards
          ? T(
              `Cảnh báo đến trước mỗi tổn thất ít nhất ${Math.round(v.minWarn / TPS)} s. Đã có ${v.losses} tổn thất. Sẵn sàng với kho đệm, bến thứ hai, guồng nước (không cần gió), tháp ổn định, bảo hiểm.`,
              `Every loss is announced at least ${Math.round(v.minWarn / TPS)} s ahead. ${v.losses} losses so far. Prepare: buffers, the second dock, water wheels (wind-proof), stabilizers, insurance.`,
            )
          : T("Hoà bình: không có bầy hay thiệt hại. Vẫn xem thời tiết + triều để luyện dự báo.", "Peaceful: no swarm, no damage. Weather + tide still show so you can observe and practise forecasting.")}
      </p>
      {v.swarm.repair > 0 && (
        <div className="w-sb__row">
          <button type="button" className="w-sb__go" onClick={() => worldOp({ op: "repair" })}>
            <Wrench size={16} /> {T(`Sửa tất cả (${xu(v.swarm.repair, lang)} xu)`, `Repair all (${xu(v.swarm.repair, lang)} cr)`)}
          </button>
          <small className="w-b1__muted">{T(`${v.swarm.ruins.length} cột đổ · ${v.swarm.damaged.filter((d) => d.off & 4).length} máy khoan bị nhiễu`, `${v.swarm.ruins.length} poles down · ${v.swarm.damaged.filter((d) => d.off & 4).length} drills jammed`)}</small>
        </div>
      )}
      {!list.length && <p className="w-sb__note">{T("Chưa có cảnh báo.", "No alerts yet.")}</p>}
      <ul className="w-b1__list">
        {list.map((a) => {
          const I = iconOf(a.kind);
          const left = a.eta - v.t;
          return (
            <li key={a.id} className={`w-b1__row ${a.obs ? "is-obs" : ""}`}>
              <I size={16} aria-hidden />
              <span>{tx(a.msg, lang)}</span>
              <small>{left > 0 ? `${T("còn", "in")} ${fmtT(left)}` : `${fmtT(v.t - a.eta)} ${T("trước", "ago")}`}</small>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function WeatherTab({ v, T, lang }: P) {
  const w = v.wx;
  const Icon = WX_ICON[w.state];
  const maxWl = Math.max(6, ...w.wlCurve, ...w.dockWl);
  const W = 320;
  const H = 120;
  const pts = w.wlCurve.map((y, i) => `${(i / (w.wlCurve.length - 1)) * W},${H - (y / maxWl) * (H - 8) - 4}`).join(" ");
  const yOf = (y: number) => H - (y / maxWl) * (H - 8) - 4;
  return (
    <div className="w-b1__grid">
      <div className="w-sb__card">
        <b>
          <Icon size={16} style={{ color: WX_COL[w.state] }} /> {tx(WS_NAME[w.state], lang)} · {T("mực nước", "water")} {w.wl} ({T("triều", "tide")} {w.tide})
        </b>
        <p>
          {T("Đang có: ", "In effect: ")}
          {w.applied.flood ? T("bãi thấp ngập · ", "low beach flooded · ") : ""}
          {w.applied.dock.map((d, i) => (d ? T(`bến ${"AB"[i]} đóng · `, `dock ${"AB"[i]} closed · `) : "")).join("")}
          {T(`gió ${w.applied.wind / 10}% · máy khoan ${w.applied.drill / 10}%`, `wind ${w.applied.wind / 10}% · drills ${w.applied.drill / 10}%`)}
        </p>
        <small>
          {T(
            `XÁC NHẬN tới ${fmtT(w.confirmed.at - v.t)} nữa: ${tx(WS_NAME[w.confirmed.state], lang)}. Xa hơn: xác suất theo chuỗi Markov mỗi 30 s.`,
            `State CONFIRMED up to ${fmtT(w.confirmed.at - v.t)} ahead: ${tx(WS_NAME[w.confirmed.state], lang)}. Beyond that: probabilities (Markov chain every 30 s).`,
          )}
        </small>
      </div>
      <div className="w-sb__card">
        <b>{T("Dự báo (xác suất)", "Forecast (probability)")}</b>
        <table className="w-b1__fc">
          <thead>
            <tr>
              <th>{T("sau", "in")}</th>
              {WS_NAME.map((n, i) => (
                <th key={i} style={{ color: WX_COL[i] }}>
                  {tx(n, lang)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {w.fc.map((f) => (
              <tr key={f.at}>
                <td>{fmtT(f.at - v.t)}</td>
                {f.p.map((p, i) => (
                  <td key={i}>
                    <i className="w-b1__bar" style={{ width: `${Math.max(2, p / 10)}%`, background: WX_COL[i] }} />
                    {pct(p)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <small>
          {w.brierN
            ? T(`Điểm Brier dự báo Bão (+1 phút sau xác nhận): ${w.brier.toFixed(3)} qua ${w.brierN} lần — càng thấp càng tốt.`, `Brier score of storm forecasts (+1 min past confirmed): ${w.brier.toFixed(3)} over ${w.brierN} — lower is better.`)
            : T("Vài phút nữa có điểm Brier.", "Brier score appears after a few minutes.")}
        </small>
        <div className="w-sb__row">
          {[1, 2].map((lv) => (
            <button key={lv} type="button" className={`w-sb__chip ${w.feed >= lv ? "is-on" : ""}`} disabled={w.feed >= lv} onClick={() => worldOp({ op: "feed", level: lv })}>
              {T(`Tin cấp ${lv} · ${lv === 1 ? 6 : 15} xu / 10′`, `Feed L${lv} · ${lv === 1 ? 6 : 15} cr / 10′`)}
            </button>
          ))}
          {w.feed > 0 && <small className="w-b1__muted">{T(`còn ${fmtT(w.feedUntil - v.t)}`, `${fmtT(w.feedUntil - v.t)} left`)}</small>}
        </div>
      </div>
      <div className="w-sb__card">
        <b>{T("Mực nước 10 phút tới (triều theo hải đồ + nước dâng)", "Water level, next 10 min (charted tide + surge)")}</b>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-b1__chart" role="img" aria-label={T("Đồ thị mực nước", "Water level chart")}>
          <line x1={0} x2={W} y1={yOf(w.floodWl)} y2={yOf(w.floodWl)} className="thr" />
          <text x={4} y={yOf(w.floodWl) - 3} className="lbl">
            {T("ngập bãi", "beach floods")}
          </text>
          {w.dockWl.map((d, i) => (
            <g key={i}>
              <line x1={0} x2={W} y1={yOf(d)} y2={yOf(d)} className="thr dock" />
              <text x={70 + i * 60} y={yOf(d) - 3} className="lbl">
                {T(`bến ${"AB"[i]}`, `dock ${"AB"[i]}`)}
              </text>
            </g>
          ))}
          {[0, 2, 4, 6].filter((y) => y <= maxWl).map((y) => (
            <text key={y} x={W - 10} y={yOf(y) + 3} className="lbl">
              {y}
            </text>
          ))}
          <polyline points={pts} className="wl" />
        </svg>
      </div>
      <div className="w-sb__card">
        <b>
          <Landmark size={15} /> {T("Bảo hiểm đóng bến (10 phút)", "Dock-closure insurance (10 min)")}
        </b>
        {v.hazards ? (
          w.policy ? (
            <p>{T(`Trần ${xu(w.policy.cap, lang)} xu, đã đền ${xu(w.policy.paid, lang)} xu, còn ${fmtT(w.policy.to - v.t)}.`, `Active: cap ${xu(w.policy.cap, lang)} cr, paid ${xu(w.policy.paid, lang)} cr, ${fmtT(w.policy.to - v.t)} left.`)}</p>
          ) : (
            <>
              <p>
                {T(
                  `Phí ${xu(w.quote, lang)} xu = xác suất đóng bến (mô hình bến) × trần 50 xu × 1,25 + 1. Bồi thường = giây bến đóng × giá trị giao trung bình, tới trần.`,
                  `Premium ${xu(w.quote, lang)} cr = closure probability (port model) × 50 cr cap × 1.25 + 1. Payout = closed seconds × average delivery value, up to the cap.`,
                )}
                {w.pDock >= 0 && T(` Tin cấp 2: xác suất ${pct(w.pDock)}.`, ` Feed L2: probability ${pct(w.pDock)}.`)}
              </p>
              <button type="button" className="w-sb__go" onClick={() => worldOp({ op: "insure" })}>
                {T(`Mua (${xu(w.quote, lang)} xu)`, `Buy (${xu(w.quote, lang)} cr)`)}
              </button>
            </>
          )
        ) : (
          <p>{T("Hoà bình: thời tiết không gây thiệt hại.", "Peaceful: weather causes no losses.")}</p>
        )}
      </div>
      <div className="w-sb__card">
        <b>{T("Thông số seed", "Seed profile (variables)")}</b>
        <ul className="w-b1__sheet">
          {v.seed.sheet.map((s) => (
            <li key={s.k}>
              <span>{tx(s.name, lang)}</span>
              <b>{s.shown ? s.value : T("? suy từ quan sát", "? infer by observing")}</b>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Spark({ h, w = 90, ht = 24 }: { h: number[]; w?: number; ht?: number }) {
  if (h.length < 2) return <svg width={w} height={ht} aria-hidden />;
  const lo = Math.min(...h);
  const hi = Math.max(...h, lo + 1);
  const pts = h.map((y, i) => `${(i / (h.length - 1)) * w},${ht - 2 - ((y - lo) / (hi - lo)) * (ht - 4)}`).join(" ");
  return (
    <svg width={w} height={ht} viewBox={`0 0 ${w} ${ht}`} aria-hidden className="w-b1__spark">
      <polyline points={pts} />
    </svg>
  );
}

function MarketTab({ v, T, lang }: P) {
  const m = v.market;
  const [bid, setBid] = useState<Record<number, number>>({});
  return (
    <>
      <p className="w-sb__note">
        {T(
          `Đưa hàng tới KHO BẾN, chờ khớp lệnh (mỗi 6 s, còn ${fmtT(m.next - v.t)}). Giá = mức bán nhiều hàng nhất theo cầu của bến công và hàng của hai phe. Phí sàn 1 % (tối thiểu 0,1 xu).`,
          `Goods reaching a dock go to DOCK STOCK, then sell at the call auction (every 6 s, next in ${fmtT(m.next - v.t)}). Price = the level that clears the most volume across port demand, your goods and the rival's. Venue fee 1% (min 0.1 cr).`,
        )}
      </p>
      <div className="w-b1__mkt" role="table" aria-label={T("Bảng giá", "Price board")}>
        <div className="w-b1__mrow head" role="row">
          <span>{T("Món", "Item")}</span>
          <span>{T("Giá khớp", "Clear")}</span>
          <span className="hide-s">{T("15 phiên", "15 sessions")}</span>
          <span>{T("Kho bến", "Stock")}</span>
          <span>{T("Giá sàn", "Floor")}</span>
        </div>
        {m.items.map((it) => {
          const nm = tx(ITEMS[it.item]?.name ?? { vi: "?", en: "?" }, lang);
          const up = it.ref > it.ref0;
          return (
            <div key={it.item} className="w-b1__mrow" role="row">
              <span>
                <i className="w-sb__dot" style={{ background: ITEMS[it.item]?.color ?? "#ccc" }} /> {nm}
                <small> ×{(it.mult / 1000).toFixed(2)}</small>
              </span>
              <span title={T(`tham chiếu ${xu(it.ref, lang)} · gốc ${xu(it.ref0, lang)} xu`, `reference ${xu(it.ref, lang)} · base ${xu(it.ref0, lang)} cr`)}>
                <b className={up ? "up" : it.ref < it.ref0 ? "down" : ""}>{it.vol ? xu(it.last, lang) : "—"}</b>
                <small> {it.vol ? `×${it.vol}` : ""}</small>
              </span>
              <span className="hide-s">
                <Spark h={it.hist} />
              </span>
              <span>
                {it.stock}
                {it.sold[0] > 0 && <small> −{it.sold[0]}</small>}
              </span>
              <span className="w-b1__floor">
                <button type="button" aria-label={T("Giảm giá sàn", "Lower floor")} onClick={() => worldOp({ op: "sell", item: it.item, floor: Math.max(0, it.floor - Math.max(1, Math.round(it.ref0 / 10))), hold: it.hold })}>
                  −
                </button>
                <b>{it.floor ? xu(it.floor, lang) : T("TT", "mkt")}</b>
                <button type="button" aria-label={T("Tăng giá sàn", "Raise floor")} onClick={() => worldOp({ op: "sell", item: it.item, floor: it.floor + Math.max(1, Math.round(it.ref0 / 10)), hold: it.hold })}>
                  +
                </button>
                <button type="button" className={`w-b1__hold ${it.hold ? "is-on" : ""}`} aria-pressed={it.hold} onClick={() => worldOp({ op: "sell", item: it.item, floor: it.floor, hold: !it.hold })}>
                  {it.hold ? T("giữ", "hold") : T("bán", "sell")}
                </button>
              </span>
            </div>
          );
        })}
      </div>
      <h5 className="w-sb__h5">
        <Gavel size={14} /> {T("Gói thầu (nộp giá kín, ký quỹ 10 %)", "Tenders (sealed bids, 10% bond)")}
      </h5>
      {!m.tenders.length && <p className="w-sb__note">{T("Gói đầu mở ở phút thứ 3.", "The first tender opens at minute 3.")}</p>}
      {m.tenders
        .slice()
        .reverse()
        .map((td) => {
          const open = v.t >= td.open && v.t < td.close;
          const nm = tx(ITEMS[td.item]?.name ?? { vi: "?", en: "?" }, lang);
          const p = bid[td.id] ?? Math.max(1, td.ceil - Math.round(td.ceil / 10));
          return (
            <div key={td.id} className="w-sb__offer">
              <span>
                <b>#{td.id}</b> {T(`${td.qty} ${nm} → bến ${"AB"[td.dock]}, giao trong ${Math.round(td.span / TPS / 60)} phút từ lúc trúng, trần ${xu(td.ceil, lang)} xu/món`, `${td.qty} ${nm} → dock ${"AB"[td.dock]}, deliver within ${Math.round(td.span / TPS / 60)} min of award; ceiling ${xu(td.ceil, lang)} cr/unit`)}
                <small>
                  {" · "}
                  {open
                    ? td.myBid
                      ? T(`đã nộp ${xu(td.myBid, lang)} — đóng sau ${fmtT(td.close - v.t)}`, `bid ${xu(td.myBid, lang)} — closes in ${fmtT(td.close - v.t)}`)
                      : T(`đóng sau ${fmtT(td.close - v.t)} · ký quỹ ${xu(td.bond, lang)}`, `closes in ${fmtT(td.close - v.t)} · bond ${xu(td.bond, lang)}`)
                    : td.winner < 0
                      ? T("không ai trúng", "no winner")
                      : T(`trúng: ${td.winner === 1 ? "BẠN" : v.rival.name.vi} @ ${xu(td.price, lang)}`, `won by ${td.winner === 1 ? "YOU" : v.rival.name.en} @ ${xu(td.price, lang)}`)}
                </small>
              </span>
              {open && !td.myBid && (
                <span className="w-b1__floor">
                  <button type="button" aria-label={T("Giảm giá", "Lower")} onClick={() => setBid((b) => ({ ...b, [td.id]: Math.max(1, p - 1) }))}>
                    −
                  </button>
                  <b>{xu(p, lang)}</b>
                  <button type="button" aria-label={T("Tăng giá", "Raise")} onClick={() => setBid((b) => ({ ...b, [td.id]: Math.min(td.ceil, p + 1) }))}>
                    +
                  </button>
                  <button type="button" className="w-sb__go" onClick={() => worldOp({ op: "bid", tender: td.id, price: p })}>
                    {T("Nộp", "Bid")}
                  </button>
                </span>
              )}
            </div>
          );
        })}
      {m.awards
        .filter((a) => a.seat === 1)
        .map((a) => (
          <div key={a.tender} className={`w-sb__active ${a.state !== "open" ? "is-done" : ""}`}>
            <span>
              #{a.tender}: {a.got}/{a.qty} {tx(ITEMS[a.item]?.name ?? { vi: "?", en: "?" }, lang)} → {T("bến", "dock")} {"AB"[a.dock]} @ {xu(a.price, lang)}
            </span>
            <div className="w-sb__prog">
              <i style={{ width: `${Math.min(100, (a.got / a.qty) * 100)}%` }} />
            </div>
            <small>
              {a.state === "open" ? T(`hạn ${fmtT(a.due - v.t)}${a.fm ? ` (lùi ${fmtT(a.fm)} vì bến đóng)` : ""}`, `due in ${fmtT(a.due - v.t)}${a.fm ? ` (extended ${fmtT(a.fm)}: dock closed)` : ""}`) : a.state === "done" ? T("đã giao đủ", "delivered") : T("quá hạn", "expired")}
            </small>
          </div>
        ))}
    </>
  );
}

function NoiseTab({ v, T, lang }: P) {
  const ref = useRef<HTMLCanvasElement>(null);
  const showNoise = useB1((s) => s.showNoise);
  const n = v.noise;
  const max = useMemo(() => Math.max(64, ...n.C), [n.C]);
  useEffect(() => {
    const cv = ref.current;
    const g = cv?.getContext("2d");
    if (!cv || !g) return;
    const S = 18;
    cv.width = n.w * S;
    cv.height = n.h * S;
    // nền: biển / bãi / bậc 1–3 (địa hình đại diện của chunk) rồi phủ nhiễu bán trong suốt
    const TER = ["#16324a", "#6f6a4c", "#4b6a48", "#3f5c40", "#5d5a4a"];
    for (let j = 0; j < n.h; j++)
      for (let i = 0; i < n.w; i++) {
        g.fillStyle = TER[n.ter[j * n.w + i]] ?? TER[0];
        g.fillRect(i * S, j * S, S, S);
        const c = n.C[j * n.w + i];
        if (!c) continue;
        const k = Math.min(1, Math.sqrt(c / max));
        // tím → hồng → vàng (thang tuần tự, không đỏ-xanh)
        const r = Math.round(60 + 195 * k);
        const gg = Math.round(40 + 170 * k * k);
        const b = Math.round(120 + 60 * (1 - k));
        g.fillStyle = `rgba(${r},${gg},${b},${0.35 + 0.6 * k})`;
        g.fillRect(i * S, j * S, S - 1, S - 1);
      }
    const [fx, fy, fw, fh] = v.frame;
    const px = (wx: number) => ((wx / 32 - n.cx0) * S);
    const py = (wy: number) => ((wy / 32 - n.cy0) * S);
    g.strokeStyle = "#ffffff";
    g.lineWidth = 2;
    g.strokeRect(px(fx), py(fy), (fw / 32) * S, (fh / 32) * S);
    for (const ns of v.swarm.nests) {
      g.fillStyle = ns.lvl < 0 ? "#b48cff88" : "#b48cff";
      g.beginPath();
      const x = px(ns.x);
      const y = py(ns.y);
      g.moveTo(x, y - 7);
      g.lineTo(x + 7, y);
      g.lineTo(x, y + 7);
      g.lineTo(x - 7, y);
      g.closePath();
      g.fill();
    }
    for (const t of v.swarm.towers) {
      g.fillStyle = t.kind === 1 ? (t.on ? "#5ce0e0" : "#5ce0e055") : t.on ? "#a6f0c6" : "#a6f0c655";
      g.fillRect(px(t.x) - 3, py(t.y) - 3, 6, 6);
    }
    const u = v.swarm.units;
    g.fillStyle = "#e8ecff";
    for (let k = 0; k < u.length; k += 6) {
      g.beginPath();
      g.arc(px(u[k + 2] / 256), py(u[k + 3] / 256), 2.5, 0, Math.PI * 2);
      g.fill();
    }
  }, [n, v.frame, v.swarm, max]);
  const [src, diss, abs, over] = n.ledger;
  return (
    <div className="w-b1__grid">
      <div className="w-sb__card">
        <b>
          <AudioLines size={15} /> {T("Bản đồ nhiễu (vùng 32 × 32 ô)", "Noise map by chunk (32 × 32 tiles)")}
        </b>
        <canvas ref={ref} className="w-b1__noise" role="img" aria-label={T("Bản đồ nhiễu vùng xây", "Noise heat map around the build area")} />
        <p className="w-sb__legend">
          <i className="sq" style={{ background: "rgb(255,210,120)" }} /> {T("nhiễu cao", "high noise")} <i className="fr" /> {T("vùng xây", "build area")}{" "}
          {v.swarmOn && (
            <>
              <i className="sq" style={{ background: "#b48cff", transform: "rotate(45deg)" }} /> {T("tổ", "nest")} <i style={{ background: "#e8ecff" }} /> {T("mây", "cloud")}{" "}
            </>
          )}
          <i className="sq" style={{ background: "#5ce0e0" }} /> {T("tháp", "tower")}
        </p>
        <small>
          {T(
            `Sổ bảo toàn: tổng ${n.total} = nguồn ${src} − tiêu tán ${diss} − bộ lọc hút ${abs} − tràn ${over}. Máy càng làm càng gây nhiễu (lò ép 24 / 2 s). Nhiễu lan qua vùng kề (∂C/∂t = D∇²C − κC + E), gặp vách và vùng cao thì chậm.`,
            `Conservation ledger: total ${n.total} = sources ${src} − dissipated ${diss} − absorbed ${abs} − overflow ${over}. Machines emit by work done (press 24 / 2 s); noise spreads to neighbouring chunks (∂C/∂t = D∇²C − κC + E); cliffs and high ground slow it.`,
          )}
        </small>
      </div>
      <div className="w-sb__card">
        {v.swarmOn ? (
          <>
            <b>
              <Radar size={15} /> {T(`Bầy Vân Rỗng · tiến hoá ${v.swarm.evo}/1024`, `Hollow Cloud swarm · evolution ${v.swarm.evo}/1024`)}
            </b>
            <p>
              {T(
                v.grace > v.t ? `Còn ${fmtT(v.grace - v.t)} an toàn: tổ chỉ gom nhiễu để tích điểm.` : "Tổ tích điểm nhờ nhiễu lan tới. Đủ điểm, tổ báo trước rồi đánh máy khoan / cột điện ở vùng nhiễu nhất.",
                v.grace > v.t ? `Grace for ${fmtT(v.grace - v.t)}: nests only bank budget from noise that reaches them.` : "Nests bank budget as noise reaches them; then they plan a wave (announced ahead) at drills / poles in the noisiest chunk.",
              )}
            </p>
            <p>
              {UNIT_DEF.map((u, i) => (
                <span key={i} className="w-b1__unit">
                  {i > 0 && " · "}
                  {tx(u.name, lang)}: {T(`ổn định ${u.stab}`, `stability ${u.stab}`)}
                  {i === 1 ? T(" (Evo ≥ 256)", " (Evo ≥ 256)") : i === 2 ? T(" (Evo ≥ 640, bay)", " (Evo ≥ 640, flies)") : ""}
                </span>
              ))}
            </p>
            <small>
              {T(
                "Phòng hộ: Tháp ổn định (30 xu, cần lưới có máy phát) làm tan mây trong 6 ô. Bộ lọc nhiễu (20 xu) hút nhiễu trong vùng. Giảm phát thải để tổ khó tích điểm. Mây làm máy khoan ngừng và cột đổ. Sửa ở tab Cảnh báo.",
                "Defense: Stabilizer (30 cr, needs a grid with a generator) dissolves clouds within 6 tiles; Silencer (20 cr) absorbs noise in its chunk; emit less so nests can't bank budget. Clouds jam drills (stop) and topple poles — repair in Alerts.",
              )}
            </small>
            <ul className="w-b1__list">
              {v.swarm.nests.map((ns) => (
                <li key={ns.id} className="w-b1__row">
                  <span>
                    {T("Tổ", "Nest")} ({ns.x}, {ns.y}) · {ns.lvl < 0 ? T("đang dựng", "building") : T(`hoạt động ${"○◔◑●"[ns.lvl]}`, `activity ${"○◔◑●"[ns.lvl]}`)}
                  </span>
                  <button type="button" className="w-sb__chip" disabled={ns.purging} onClick={() => worldOp({ op: "purge", nest: ns.id })}>
                    <ShieldHalf size={14} /> {ns.purging ? T("đội đang tới", "team en route") : T("Đội ổn định 60 xu", "Stabilizer team 60 cr")}
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p>{T("Hoà bình: không có bầy. Nhiễu vẫn đo được. Thử đặt Bộ lọc nhiễu rồi xem sổ bảo toàn.", "Peaceful: no swarm. Noise is still measured — try a Silencer and watch the ledger change.")}</p>
        )}
        <label className="w-b1__toggle">
          <input type="checkbox" checked={showNoise} onChange={(e) => useB1.setState({ showNoise: e.target.checked })} /> {T("Hiện nhiễu trên mặt đất", "Show noise on the ground")}
        </label>
      </div>
    </div>
  );
}

function RivalTab({ v, T, lang }: P) {
  const r = v.rival;
  const items = v.market.items;
  const FN = [
    ["máy khoan", "drills"],
    ["lò ép", "presses"],
    ["máy lắp", "assemblers"],
    ["máy tách", "crackers"],
    ["trạm gió", "wind"],
    ["tháp", "towers"],
    ["kho", "stores"],
  ];
  return (
    <div className="w-b1__grid">
      <div className="w-sb__card">
        <b>
          <Landmark size={15} /> {tx(r.name, lang)} · {T(`đảo gốc (${r.home[0]}, ${r.home[1]})`, `home island (${r.home[0]}, ${r.home[1]})`)}
        </b>
        <p>
          {T(
            "Đối thủ AI chơi cùng luật: khảo sát, khai thác mỏ chung, xây dần, bán cùng phiên và nộp giá thầu kín. Phe này chỉ thấy tin công khai, không thấy giá thầu của bạn.",
            "One economic AI faction under your rules: it surveys, drills real deposits (shared reserves), builds over time, sells in the same auctions and places sealed tender bids. It only sees public information — never your bids.",
          )}
        </p>
        <small>
          {T("Đã bán (sổ bến công): ", "Sold (port ledger): ")}
          {items.map((it, i) => (r.sold[i] ? `${tx(ITEMS[it.item]?.name ?? { vi: "?", en: "?" }, lang)} ${r.sold[i]} · ` : "")).join("")}
          {T(`gói trúng: ${r.won}`, `tenders won: ${r.won}`)}
        </small>
        {r.facs ? (
          <small>
            {T("Trinh sát (đã khảo sát quanh đối thủ): ", "Scouted (you surveyed their home region): ")}
            {r.facs.map((n, i) => (n ? `${n} ${T(FN[i][0], FN[i][1])}` : "")).filter(Boolean).join(" · ") || "—"}
          </small>
        ) : (
          <small>{T("Khảo sát quanh đối thủ trên Bản đồ để xem công trình.", "Survey their home region on the Map to see their buildings.")}</small>
        )}
      </div>
      <div className="w-sb__card">
        <b>{T("Quyết định đã công bố (trễ 5 phút)", "Declassified decisions (5 min delay)")}</b>
        {!r.log.length && <p>{T("Chưa có — phe công bố lý do sau 6 000 tick.", "None yet — the faction's reasons are published after 6,000 ticks.")}</p>}
        <ul className="w-b1__list">
          {r.log
            .slice()
            .reverse()
            .map((l) => (
              <li key={l.tick} className="w-b1__row">
                <b>{tx(l.goal, lang)}</b>
                <span>{tx(l.reason, lang)}</span>
                <small>{fmtT(l.tick)}</small>
              </li>
            ))}
        </ul>
        {r.pending > 0 && <small>{T(`${r.pending} quyết định còn bảo mật`, `${r.pending} decision(s) still classified`)}</small>}
      </div>
    </div>
  );
}
