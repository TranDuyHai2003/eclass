"use client";
/**
 * HUD kiểu game của Làng Bến Mây (F1) — không form / bảng kiểu web, chữ tối thiểu, có biểu tượng đi kèm màu:
 *  • bảng đồng hồ (mùa · ngày · giờ, mặt trời / trăng) + xu game + dải cảnh báo "N ô cần tưới";
 *  • hotbar 4 ô (cuốc · bình tưới có vạch nước · túi hạt có số hạt, bấm lại để đổi giống · giỏ có số nông sản), phím 1–4;
 *    thanh sức lực (lá) ngay trên; điện thoại: nút LÀM lớn có vòng sức lực + 4 ô xếp vòng cung quanh (ô bấm ≥ 44 px);
 *  • thẻ ô đang nhắm (tên cây, giai đoạn n/5, sao chất lượng, ẩm, "héo sau N giờ");
 *  • thông báo nổi (công bằng, đúng nguyên nhân), số "+1" bay vào giỏ;
 *  • bảng: Sạp Cô Lam (bán / mua hạt), Giỏ (ăn hồi sức, chọn hạt), Ngủ (xác nhận), Kết thúc ngày (tổng kết, sang mùa, ngất).
 * Thời gian game dừng khi đang mở bảng (farmPlay FarmLoop).
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Grid3x3, RotateCcw, RotateCw, X } from "lucide-react";
import { useWorld } from "../../store";
import { sfx } from "@/lib/world/sfx";
import { CROP_DEFS, CROP_IDS, MAX_STAMINA, CAN_MAX, DEAD_AT, WET_HOURS, WILT_AT, buy, buyPrice, eat, itemInfo, sell, sellPrice, shopSeeds, seasonOf, stageOf, tileAt, type CropId, type Tool } from "@/lib/world/farm/farmSim";
import { SEASON_LOOK } from "@/lib/world/farm/farmSeasons";
import { BUSY, actionLabel, denyMsg, doUse, planFor, sleepNow, whyText } from "./farmPlay";
import { CROP_TEXT, TOOL_TEXT } from "./farmText";
import { BasketIcon, CoinIcon, CropIcon, DropIcon, EnergyIcon, ItemIcon, MoonIcon, SeasonIcon, StarIcon, SunIcon, ToolIcon } from "./farmIcons";
import { SIM, farmToast, rotateFarmCam, syncFarm, togglePlan, useFarm } from "./farmState";
import "./farmui.css";

const TOOLS: Tool[] = ["hoe", "can", "seed", "hand"];

function setTool(t: Tool) {
  const s = SIM.s;
  if (t === "seed" && s.tool === "seed") {
    // bấm lại túi hạt: đổi sang giống kế tiếp đang có
    const owned = CROP_IDS.filter((id) => (s.bag[`seed:${id}`] ?? 0) > 0);
    if (owned.length) {
      const i = owned.indexOf(s.seed);
      s.seed = owned[(i + 1) % owned.length];
    }
  } else if (t === "seed" && (s.bag[`seed:${s.seed}`] ?? 0) <= 0) {
    const first = CROP_IDS.find((id) => (s.bag[`seed:${id}`] ?? 0) > 0);
    if (first) s.seed = first;
  }
  s.tool = t;
  sfx.click();
  syncFarm(true);
}

export function FarmUi() {
  const vi = useWorld((s) => s.lang === "vi");
  const hud = useFarm((s) => s.hud);
  const plan = useFarm((s) => s.plan);
  const panel = useFarm((s) => s.panel);
  const [touch, setTouch] = useState(false);
  useEffect(() => setTouch(window.matchMedia("(pointer: coarse)").matches), []);

  // phím: 1–4 công cụ (3 lần nữa = đổi giống), B = giỏ, Esc đóng bảng
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (useWorld.getState().overlay) return;
      const p = useFarm.getState().panel;
      if (e.key === "Escape" && p) {
        e.preventDefault();
        if (p !== "day") useFarm.setState({ panel: null });
        return;
      }
      if (p) return;
      const n = Number(e.key);
      if (n >= 1 && n <= 4) setTool(TOOLS[n - 1]);
      if (e.key.toLowerCase() === "b") useFarm.setState({ panel: "bag" });
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  return (
    <div className={`fm-root${touch ? " fm-touch" : ""}`} data-farm-ui>
      <StatusPlate vi={vi} />
      <Toasts vi={vi} />
      {!panel && <TileCard vi={vi} />}
      {!panel && (touch ? <TouchPad vi={vi} /> : <Hotbar vi={vi} />)}
      {!panel && <BagFly hudBag={hud.bagN} />}
      <div className="fm-side pointer-events-auto">
        <button type="button" aria-pressed={plan} aria-label={vi ? "Chế độ quy hoạch (Tab)" : "Planning view (Tab)"} title={vi ? "Quy hoạch (Tab)" : "Plan (Tab)"} className={`fm-round${plan ? " is-on" : ""}`} onClick={() => togglePlan()}>
          <Grid3x3 size={20} />
        </button>
        {plan && (
          <>
            <button type="button" aria-label={vi ? "Xoay máy quay trái (Q)" : "Rotate camera left (Q)"} className="fm-round" onClick={() => rotateFarmCam(-1)}>
              <RotateCcw size={20} />
            </button>
            <button type="button" aria-label={vi ? "Xoay máy quay phải (E)" : "Rotate camera right (E)"} className="fm-round" onClick={() => rotateFarmCam(1)}>
              <RotateCw size={20} />
            </button>
          </>
        )}
      </div>
      {panel === "shop" && <ShopPanel vi={vi} />}
      {panel === "bag" && <BagPanel vi={vi} />}
      {panel === "sleep" && <SleepPanel vi={vi} />}
      {panel === "day" && <DayPanel vi={vi} />}
    </div>
  );
}

// ───────── đồng hồ + xu + cảnh báo ─────────
function StatusPlate({ vi }: { vi: boolean }) {
  const hud = useFarm((s) => s.hud);
  const season = seasonOf(hud.day);
  const h = Math.floor(hud.min10 / 60) % 24;
  const night = hud.min10 >= 19 * 60 + 30 || hud.min10 < 5 * 60 + 30;
  const late = hud.min10 >= 22 * 60;
  const clock = `${String(h).padStart(2, "0")}:${String(hud.min10 % 60).padStart(2, "0")}`;
  const bump = useBump(hud.coins);
  return (
    <div className="fm-status">
      <div className={`fm-clock${late ? " is-late" : ""}`}>
        <span className="fm-clock__season">
          <SeasonIcon season={season} size={22} />
          <span>
            {SEASON_LOOK[season].name[vi ? "vi" : "en"]} · {vi ? "Ngày" : "Day"} {(hud.day % 7) + 1}
          </span>
        </span>
        <span className="fm-clock__time">
          {night ? <MoonIcon size={20} /> : <SunIcon size={20} />}
          <b>{clock}</b>
        </span>
      </div>
      <div className={`fm-coins${bump ? " is-bump" : ""}`} aria-label={vi ? `${hud.coins} xu` : `${hud.coins} coins`}>
        <CoinIcon size={22} />
        <b>{hud.coins}</b>
      </div>
      {hud.thirst >= 1 && (
        <div className={`fm-thirst lv${hud.thirst}`} role="status">
          <DropIcon size={18} color={hud.thirst >= 3 ? "#e0571c" : hud.thirst === 2 ? "#f29a3a" : "#3d9be0"} />
          <span>
            {hud.thirst >= 3
              ? vi
                ? `${hud.thirstN} ô đang héo!`
                : `${hud.thirstN} wilting!`
              : hud.thirst === 2
                ? vi
                  ? `${hud.thirstN} ô sắp héo`
                  : `${hud.thirstN} drying out`
                : vi
                  ? "Đất khô, cần tưới"
                  : "Soil is dry"}
          </span>
        </div>
      )}
    </div>
  );
}
function useBump(v: number) {
  const [b, setB] = useState(false);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setB(true);
    const id = window.setTimeout(() => setB(false), 380);
    return () => window.clearTimeout(id);
  }, [v]);
  return b;
}

// ───────── thông báo ─────────
function Toasts({ vi }: { vi: boolean }) {
  const toasts = useFarm((s) => s.toasts);
  return (
    <div className="fm-toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`fm-toast is-${t.kind}`}>
          <span className="fm-toast__ico">{t.kind === "bad" ? "✕" : t.kind === "warn" ? "!" : t.kind === "good" ? "✓" : "i"}</span>
          <span className="fm-toast__txt">{vi ? t.vi : t.en}</span>
        </div>
      ))}
    </div>
  );
}

// ───────── thẻ ô đang nhắm ─────────
function TileCard({ vi }: { vi: boolean }) {
  const cell = useFarm((s) => s.cell);
  useFarm((s) => s.ver);
  useFarm((s) => s.hud.min10);
  if (!cell) return null;
  const t = tileAt(SIM.s, cell.x, cell.z);
  if (!t) return null;
  const c = t.crop;
  const wetPct = Math.round(t.wet * 100);
  let warn = "";
  let tone = "";
  if (c && !c.dead) {
    if (t.wet <= 0) {
      const left = Math.max(0, Math.ceil((c.wilt ? DEAD_AT : WILT_AT) - c.dry));
      warn = c.wilt ? (vi ? `Chết sau ${left} giờ nếu không tưới` : `Dies in ${left}h without water`) : vi ? `Héo sau ${left} giờ nếu không tưới` : `Wilts in ${left}h without water`;
      tone = c.wilt || left <= 12 ? "bad" : "warn";
    } else warn = vi ? `Đủ ẩm thêm ${Math.ceil(t.wet * WET_HOURS)} giờ` : `Moist for ${Math.ceil(t.wet * WET_HOURS)}h more`;
  }
  const st = c ? stageOf(c) : null;
  const n = c ? CROP_TEXT[c.id] : null;
  return (
    <div className="fm-tile">
      <span className="fm-tile__ico">{c ? <CropIcon crop={c.id} size={30} /> : <DropIcon size={26} color={t.wet > 0 ? "#3d9be0" : "#b07c54"} />}</span>
      <span className="fm-tile__body">
        <span className="fm-tile__name">
          {c && n ? (vi ? n.vi : n.en) : vi ? "Đất đã xới" : "Tilled soil"}
          {c && !c.dead && (
            <span className="fm-stars" aria-label={`${c.q + 1}/3`}>
              {[0, 1, 2].map((i) => (
                <StarIcon key={i} on={i <= c.q} size={13} />
              ))}
            </span>
          )}
        </span>
        <span className="fm-tile__sub">
          {c ? (st === "dead" ? (vi ? "Đã chết, nhổ đi để ủ phân" : "Dead, pull it up for compost") : st === "wilt" ? (vi ? "Đang héo" : "Wilting") : st === "5" ? (vi ? "Chín, thu hoạch được" : "Ripe, ready to harvest") : vi ? `Giai đoạn ${st}/5` : `Stage ${st}/5`) : t.fert ? (vi ? "Đã bón phân ủ" : "Composted") : vi ? "Sẵn sàng gieo hạt" : "Ready for seeds"}
        </span>
        <span className="fm-tile__wet">
          <span className="fm-meter" aria-hidden="true">
            <i style={{ width: `${wetPct}%` }} />
          </span>
          {warn && <span className={`fm-tile__warn ${tone}`}>{warn}</span>}
        </span>
      </span>
    </div>
  );
}

// ───────── hotbar (máy tính) ─────────
function useAction(vi: boolean) {
  const [a, setA] = useState<{ label: string; ok: boolean; why: string }>({ label: "", ok: false, why: "" });
  useEffect(() => {
    const id = window.setInterval(() => {
      const f = planFor();
      const next = f ? { label: actionLabel(f.plan, vi), ok: f.plan.ok, why: f.plan.ok ? "" : whyText(f.plan)[vi ? 0 : 1] } : { label: "", ok: false, why: "" };
      setA((o) => (o.label === next.label && o.ok === next.ok && o.why === next.why ? o : next));
    }, 150);
    return () => window.clearInterval(id);
  }, [vi]);
  return a;
}
function SlotBadge({ tool }: { tool: Tool }) {
  const hud = useFarm((s) => s.hud);
  if (tool === "can")
    return (
      <span className="fm-slot__gauge" aria-hidden="true">
        <i style={{ height: `${(hud.can / CAN_MAX) * 100}%` }} />
      </span>
    );
  if (tool === "seed")
    return (
      <>
        <span className="fm-slot__mini">
          <CropIcon crop={hud.seed as CropId} size={16} />
        </span>
        <span className={`fm-slot__n${hud.seeds ? "" : " is-zero"}`}>{hud.seeds}</span>
      </>
    );
  if (tool === "hand") return hud.bagN ? <span className="fm-slot__n">{hud.bagN}</span> : null;
  return null;
}
function denyClass(what: string) {
  const d = useFarm.getState().deny;
  return d && d.what === what && performance.now() - d.at < 500 ? " is-deny" : "";
}
function Stamina({ vi, compact = false }: { vi: boolean; compact?: boolean }) {
  const hud = useFarm((s) => s.hud);
  useFarm((s) => s.deny);
  const k = hud.stamina / MAX_STAMINA;
  return (
    <div className={`fm-energy${k < 0.2 ? " is-low" : ""}${denyClass("stamina")}${compact ? " is-compact" : ""}`} aria-label={vi ? `Sức lực ${hud.stamina}/${MAX_STAMINA}` : `Energy ${hud.stamina}/${MAX_STAMINA}`}>
      <EnergyIcon size={20} />
      <span className="fm-energy__bar">
        <i style={{ width: `${k * 100}%` }} />
      </span>
      <b>{hud.stamina}</b>
    </div>
  );
}
function Hotbar({ vi }: { vi: boolean }) {
  const hud = useFarm((s) => s.hud);
  useFarm((s) => s.deny);
  const a = useAction(vi);
  const name = TOOL_TEXT[hud.tool][vi ? "vi" : "en"];
  const extra = hud.tool === "can" ? ` · ${hud.can}/${CAN_MAX}` : hud.tool === "seed" ? ` · ${CROP_TEXT[hud.seed as CropId][vi ? "vi" : "en"]}` : "";
  return (
    <div className="fm-bar pointer-events-auto">
      {/* máy tính: gợi ý nổi "[F] …" đã ghi tên việc — ở đây chỉ nói VÌ SAO chưa làm được */}
      {a.label && !a.ok && <div className="fm-bar__hint is-off">{a.why}</div>}
      <div className="fm-bar__top">
        <span className="fm-bar__tool">
          {name}
          {extra}
        </span>
        <Stamina vi={vi} />
      </div>
      <div className="fm-bar__slots" role="toolbar" aria-label={vi ? "Công cụ" : "Tools"}>
        {TOOLS.map((t, i) => (
          <button
            key={t}
            type="button"
            data-farm-bag={t === "hand" ? "" : undefined}
            className={`fm-slot${hud.tool === t ? " is-on" : ""}${t === "can" ? denyClass("can") : t === "seed" ? denyClass("seed") : ""}`}
            aria-pressed={hud.tool === t}
            aria-label={`${TOOL_TEXT[t][vi ? "vi" : "en"]} (${i + 1})`}
            title={`${TOOL_TEXT[t][vi ? "vi" : "en"]} (${i + 1})`}
            onClick={() => (t === "hand" && hud.tool === "hand" ? useFarm.setState({ panel: "bag" }) : setTool(t))}
          >
            <span className="fm-key">{i + 1}</span>
            <ToolIcon tool={t} size={34} />
            <SlotBadge tool={t} />
          </button>
        ))}
        <button type="button" className="fm-slot fm-slot--bag" aria-label={vi ? "Mở giỏ (B)" : "Open basket (B)"} title={vi ? "Giỏ (B)" : "Basket (B)"} onClick={() => useFarm.setState({ panel: "bag" })}>
          <span className="fm-key">B</span>
          <BasketIcon size={30} />
        </button>
      </div>
    </div>
  );
}

// ───────── điện thoại: nút LÀM + vòng công cụ ─────────
function TouchPad({ vi }: { vi: boolean }) {
  const hud = useFarm((s) => s.hud);
  useFarm((s) => s.deny);
  const a = useAction(vi);
  const k = hud.stamina / MAX_STAMINA;
  const R = 26;
  const C = 2 * Math.PI * R;
  return (
    <div className="fm-pad pointer-events-auto">
      {(a.label || !a.ok) && <div className={`fm-pad__hint${a.ok ? "" : " is-off"}`}>{a.ok ? a.label : a.why || (vi ? "Đến gần một ô ruộng" : "Walk up to a plot")}</div>}
      <button
        type="button"
        className={`fm-use${a.ok ? "" : " is-off"}${denyClass("stamina")}`}
        aria-label={a.label || (vi ? "Làm" : "Use")}
        onPointerDown={(e) => {
          e.preventDefault();
          doUse();
        }}
      >
        <svg className="fm-use__ring" viewBox="0 0 60 60" aria-hidden="true">
          <circle cx="30" cy="30" r={R} className="bg" />
          <circle cx="30" cy="30" r={R} className={`fg${k < 0.2 ? " low" : ""}`} strokeDasharray={`${C * k} ${C}`} />
        </svg>
        <ToolIcon tool={hud.tool} size={38} />
      </button>
      <span className="fm-use__st" aria-hidden="true">
        {hud.stamina}
      </span>
      {TOOLS.map((t, i) => (
        <button
          key={t}
          type="button"
          data-farm-bag={t === "hand" ? "" : undefined}
          className={`fm-pslot fm-pslot--${i}${hud.tool === t ? " is-on" : ""}${t === "can" ? denyClass("can") : t === "seed" ? denyClass("seed") : ""}`}
          aria-pressed={hud.tool === t}
          aria-label={TOOL_TEXT[t][vi ? "vi" : "en"]}
          onClick={() => (t === "hand" && hud.tool === "hand" ? useFarm.setState({ panel: "bag" }) : setTool(t))}
        >
          <ToolIcon tool={t} size={28} />
          <SlotBadge tool={t} />
        </button>
      ))}
      <button type="button" className="fm-pslot fm-pslot--bag" aria-label={vi ? "Mở giỏ" : "Open basket"} onClick={() => useFarm.setState({ panel: "bag" })}>
        <BasketIcon size={26} />
      </button>
    </div>
  );
}

/** "+1" nảy lên ở giỏ khi nông sản bay tới */
function BagFly({ hudBag }: { hudBag: number }) {
  const bump = useFarm((s) => s.bagBump);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!bump) return;
    setOn(true);
    const id = window.setTimeout(() => setOn(false), 700);
    return () => window.clearTimeout(id);
  }, [bump]);
  useEffect(() => {
    for (const el of document.querySelectorAll("[data-farm-bag]")) {
      el.classList.remove("is-pop");
      void (el as HTMLElement).offsetWidth;
      if (bump) el.classList.add("is-pop");
    }
  }, [bump]);
  void hudBag;
  return on ? <div className="fm-plus">+1</div> : null;
}

// ───────── bảng (khung chung) ─────────
function Panel({ title, vi, onClose, children, wide = false }: { title: ReactNode; vi: boolean; onClose?: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    sfx.uiOpen();
  }, []);
  return (
    <div className="fm-modal pointer-events-auto" role="dialog" aria-modal="true" onPointerDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`fm-panel${wide ? " is-wide" : ""}`}>
        <div className="fm-panel__head">
          <div className="fm-panel__title">{title}</div>
          {onClose && (
            <button type="button" className="fm-x" aria-label={vi ? "Đóng" : "Close"} onClick={onClose}>
              <X size={22} />
            </button>
          )}
        </div>
        <div className="fm-panel__body">{children}</div>
      </div>
    </div>
  );
}
const close = () => {
  sfx.uiBack();
  useFarm.setState({ panel: null });
};

function Stars({ q }: { q: number }) {
  return (
    <span className="fm-stars">
      {[0, 1, 2].map((i) => (
        <StarIcon key={i} on={i <= q} size={12} />
      ))}
    </span>
  );
}

function ShopPanel({ vi }: { vi: boolean }) {
  const [tab, setTab] = useState<"sell" | "buy">("sell");
  useFarm((s) => s.ver);
  const coins = useFarm((s) => s.hud.coins);
  const s = SIM.s;
  const goods = Object.entries(s.bag)
    .filter(([k]) => itemInfo(k)?.kind !== "seed")
    .sort();
  const seeds = shopSeeds(s.day);
  const sellAll = () => {
    let got = 0;
    for (const [k, n] of goods) if (itemInfo(k)?.kind === "crop") got += sell(s, k, n);
    if (got) {
      sfx.pickup(true);
      farmToast(`Bán được ${got} xu!`, `Sold for ${got} coins!`, "good");
    }
    syncFarm(true);
  };
  return (
    <Panel
      vi={vi}
      wide
      onClose={close}
      title={
        <>
          <span className="fm-panel__name">{vi ? "Sạp Cô Lam" : "Lam's Stall"}</span>
          <span className="fm-coins is-inline">
            <CoinIcon size={20} />
            <b>{coins}</b>
          </span>
        </>
      }
    >
      <div className="fm-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "sell"} className={`fm-tab${tab === "sell" ? " is-on" : ""}`} onClick={() => setTab("sell")}>
          <BasketIcon size={22} />
          <span>{vi ? "Bán" : "Sell"}</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === "buy"} className={`fm-tab${tab === "buy" ? " is-on" : ""}`} onClick={() => setTab("buy")}>
          <ToolIcon tool="seed" size={22} />
          <span>{vi ? "Mua hạt" : "Seeds"}</span>
        </button>
      </div>
      {tab === "sell" ? (
        goods.length ? (
          <>
            <div className="fm-grid">
              {goods.map(([k, n]) => {
                const i = itemInfo(k)!;
                const price = sellPrice(k);
                return (
                  <button
                    key={k}
                    type="button"
                    className="fm-card"
                    onClick={() => {
                      const got = sell(s, k, 1);
                      if (got) sfx.pickup(false);
                      syncFarm(true);
                    }}
                    aria-label={`${vi ? "Bán" : "Sell"} ${itemName(k, vi)} · ${price}`}
                  >
                    <ItemIcon item={k} size={34} />
                    <span className="fm-card__n">×{n}</span>
                    {i.kind === "crop" && <Stars q={i.q!} />}
                    <span className="fm-card__price">
                      <CoinIcon size={14} />
                      {price}
                    </span>
                  </button>
                );
              })}
            </div>
            <button type="button" className="fm-btn is-gold" onClick={sellAll}>
              {vi ? "Bán hết nông sản" : "Sell all produce"}
            </button>
          </>
        ) : (
          <p className="fm-empty">{vi ? "Giỏ còn trống. Thu hoạch rồi quay lại bán nhé!" : "Your basket is empty. Harvest something and come back!"}</p>
        )
      ) : (
        <div className="fm-grid is-seeds">
          {CROP_IDS.map((id) => {
            const ok = seeds.includes(id);
            const d = CROP_DEFS[id];
            const price = buyPrice(id);
            const doBuy = (n: number) => {
              if (buy(s, id, n)) {
                sfx.pickup(false);
                syncFarm(true);
              } else denyMsg(ok ? "Không đủ xu." : "Hạt này không hợp mùa.", ok ? "Not enough coins." : "Out of season.", "other");
            };
            return (
              <div key={id} className={`fm-seed${ok ? "" : " is-off"}`}>
                <div className="fm-seed__top">
                  <CropIcon crop={id} size={32} />
                  <span className="fm-seed__name">{CROP_TEXT[id][vi ? "vi" : "en"]}</span>
                </div>
                <span className="fm-seed__meta">
                  {ok ? (vi ? `${d.days} ngày · bán ${d.sell} xu${d.yield > 1 ? ` ×${d.yield}` : ""}` : `${d.days} days · sells ${d.sell}${d.yield > 1 ? ` ×${d.yield}` : ""}`) : vi ? "Trái mùa" : "Out of season"}
                </span>
                <span className="fm-seed__tip">{CROP_TEXT[id][vi ? "tipVi" : "tipEn"]}</span>
                <div className="fm-seed__buy">
                  <button type="button" className="fm-btn" disabled={!ok} onClick={() => doBuy(1)}>
                    +1 <CoinIcon size={13} />
                    {price}
                  </button>
                  <button type="button" className="fm-btn" disabled={!ok} onClick={() => doBuy(5)}>
                    +5
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Panel>
  );
}
function itemName(k: string, vi: boolean) {
  const i = itemInfo(k);
  if (!i) return k;
  if (i.kind === "compost") return vi ? "Phân ủ" : "Compost";
  const n = CROP_TEXT[i.crop!][vi ? "vi" : "en"];
  return i.kind === "seed" ? (vi ? `Hạt ${n.toLowerCase()}` : `${n} seeds`) : n;
}

function BagPanel({ vi }: { vi: boolean }) {
  useFarm((s) => s.ver);
  const hud = useFarm((s) => s.hud);
  const s = SIM.s;
  const items = Object.entries(s.bag).sort();
  return (
    <Panel
      vi={vi}
      onClose={close}
      title={
        <>
          <BasketIcon size={24} />
          <span className="fm-panel__name">{vi ? "Giỏ" : "Basket"}</span>
        </>
      }
    >
      <div className="fm-bagtop">
        <Stamina vi={vi} />
        <span className="fm-bagtop__can">
          <DropIcon size={18} />
          {hud.can}/{CAN_MAX}
        </span>
      </div>
      {items.length ? (
        <div className="fm-grid">
          {items.map(([k, n]) => {
            const i = itemInfo(k)!;
            const hint = i.kind === "crop" ? (vi ? "Ăn" : "Eat") : i.kind === "seed" ? (s.tool === "seed" && s.seed === i.crop ? (vi ? "Đang cầm" : "In hand") : vi ? "Cầm" : "Hold") : vi ? "Bón" : "Use";
            return (
              <button
                key={k}
                type="button"
                className={`fm-card${i.kind === "seed" && s.tool === "seed" && s.seed === i.crop ? " is-on" : ""}`}
                aria-label={`${itemName(k, vi)} ×${n} · ${hint}`}
                onClick={() => {
                  if (i.kind === "crop") {
                    const g = eat(s, k);
                    if (g) {
                      sfx.pickup(false);
                      farmToast(`Ngon quá! +${g} sức lực`, `Delicious! +${g} energy`, "good");
                    } else farmToast("Sức lực đang đầy.", "Your energy is already full.", "info");
                  } else if (i.kind === "seed") {
                    s.seed = i.crop!;
                    s.tool = "seed";
                    sfx.click();
                  } else {
                    s.tool = "hand";
                    farmToast("Cầm tay không, đứng trước ô đất đã xới rồi bấm để bón phân ủ.", "With empty hands, face a tilled plot and press to add compost.", "info");
                    useFarm.setState({ panel: null });
                  }
                  syncFarm(true);
                }}
              >
                <ItemIcon item={k} size={34} />
                <span className="fm-card__n">×{n}</span>
                {i.kind === "crop" && <Stars q={i.q!} />}
                <span className="fm-card__label">{itemName(k, vi)}</span>
                <span className="fm-card__price is-hint">{hint}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <p className="fm-empty">{vi ? "Giỏ trống trơn." : "Your basket is empty."}</p>
      )}
    </Panel>
  );
}

function SleepPanel({ vi }: { vi: boolean }) {
  const hud = useFarm((s) => s.hud);
  const early = hud.min10 < 18 * 60;
  return (
    <Panel
      vi={vi}
      onClose={close}
      title={
        <>
          <MoonIcon size={24} />
          <span className="fm-panel__name">{vi ? "Đi ngủ?" : "Go to bed?"}</span>
        </>
      }
    >
      <p className="fm-text">
        {vi ? "Ngủ đến 6 giờ sáng mai. Đêm nay cây vẫn lớn nếu đất còn ẩm. Sáng dậy em sẽ hồi đầy sức." : "Sleep until 6 AM. Your plants keep growing overnight if the soil is still moist. You'll wake up with full energy."}
        {early && <span className="fm-text__note">{vi ? " Trời còn sớm, ngủ bây giờ là bỏ lỡ phần còn lại của ngày." : " It's still early. Sleeping now skips the rest of today."}</span>}
      </p>
      <div className="fm-row">
        <button type="button" className="fm-btn" onClick={close}>
          {vi ? "Chưa" : "Not yet"}
        </button>
        <button type="button" className="fm-btn is-gold" onClick={() => sleepNow()}>
          {vi ? "Ngủ" : "Sleep"}
        </button>
      </div>
    </Panel>
  );
}

function DayPanel({ vi }: { vi: boolean }) {
  const rep = useFarm((s) => s.report);
  const rows = useMemo(() => {
    if (!rep) return [];
    return [
      { k: "h", ico: <BasketIcon size={22} />, vi: "Thu hoạch", en: "Harvested", v: rep.harvested },
      { k: "e", ico: <CoinIcon size={22} />, vi: "Xu kiếm được", en: "Coins earned", v: rep.earned },
      { k: "s", ico: <DropIcon size={22} />, vi: "Cây cứu kịp", en: "Plants saved", v: rep.saved },
      { k: "w", ico: <DropIcon size={22} color="#f29a3a" />, vi: "Cây bị héo", en: "Plants wilted", v: rep.wilted },
      { k: "d", ico: <CompostIcon />, vi: "Cây chết", en: "Plants died", v: rep.died + rep.seasonDeaths },
    ];
  }, [rep]);
  if (!rep) return null;
  return (
    <div className="fm-modal is-night pointer-events-auto" role="dialog" aria-modal="true">
      <div className="fm-panel is-day">
        <div className="fm-panel__head">
          <div className="fm-panel__title">
            <MoonIcon size={24} />
            <span className="fm-panel__name">{vi ? `Hết ngày ${(rep.day % 7) + 1}` : `End of day ${(rep.day % 7) + 1}`}</span>
          </div>
        </div>
        <div className="fm-panel__body">
          {rep.fainted && <p className="fm-alert is-bad">{vi ? "Em thức khuya quá nên ngất đi. Sáng nay chỉ còn 60% sức lực." : "You stayed up too late and passed out. You only have 60% energy this morning."}</p>}
          {rep.newSeason && (
            <p className="fm-alert">
              <SeasonIcon season={rep.newSeason} size={20} />
              {vi ? `Mùa ${SEASON_LOOK[rep.newSeason].name.vi} đã về!` : `${SEASON_LOOK[rep.newSeason].name.en} has arrived!`}
              {rep.seasonDeaths > 0 && (vi ? ` ${rep.seasonDeaths} cây trái mùa đã chết.` : ` ${rep.seasonDeaths} out-of-season plant${rep.seasonDeaths > 1 ? "s" : ""} died.`)}
            </p>
          )}
          <ul className="fm-report">
            {rows.map((r) => (
              <li key={r.k} className={r.v === 0 ? "is-zero" : ""}>
                {r.ico}
                <span>{vi ? r.vi : r.en}</span>
                <b>{r.v}</b>
              </li>
            ))}
          </ul>
          <button type="button" className="fm-btn is-gold is-wide" onClick={() => useFarm.setState({ panel: null, report: null })}>
            <SunIcon size={20} />
            {vi ? "Bắt đầu ngày mới" : "Start the new day"}
          </button>
        </div>
      </div>
    </div>
  );
}
function CompostIcon() {
  return <ItemIcon item="compost" size={22} />;
}

export { BUSY };
