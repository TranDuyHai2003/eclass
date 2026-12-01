"use client";
/**
 * Làng Bến Mây · F2 cộng đồng (1/12) — bảng kiểu game cho ba hoạt động chung (logic: farmCommunityClient.ts):
 *  • BridgePanel "Cầu Gom Gỗ": sơ đồ cầu vẽ tay (ván đã lát / ô ván kế tiếp nhấp nháy / phần còn mờ), 4 mốc, góp 1 / góp hết, bia đá.
 *  • LanternPanel "Bến Đèn Trôi": dòng đèn đang trôi + ô "?" kế tiếp, 4 đèn màu to (5 xu), gợi ý công bằng sau 2 lần sai, đêm nay.
 *  • StallPanel "Khăn của em": chọn ≤ 3 món trong giỏ, số lượng, giá (dải 0,8–1,6 × giá gốc, thước "bán nhanh / chậm"), trải / gấp.
 *  • StallViewPanel: khăn người khác — mua 1 món.
 * Chữ dài tự xuống dòng (overflow-wrap), ô bấm ≥ 44 px, giảm chuyển động theo .fm-still / prefers-reduced-motion (farmui.css).
 */
import { useMemo, useState } from "react";
import { useWorld } from "../../store";
import { GB, LAN, MKT, basePrice, bridgeView, lanColorAt, lanGoal, lanMotif, priceBand, type StallItem } from "@/lib/world/farm/farmNet";
import { MARKET_STEP, buyChance, marketWant, priceFactor, soloBridgeTotal, woodLeft } from "@/lib/world/farm/farmCommunity";
import { itemInfo, sellPrice } from "@/lib/world/farm/farmSim";
import { CoinIcon, ItemIcon, LotusLanternIcon, StarIcon, WoodIcon } from "./farmIcons";
import { SIM, useFarm } from "./farmState";
import { itemLabel } from "./farmTalkUi";
import { Modal } from "./farmSocialUi";
import { CM, LAN_OPEN, MARKET_OPEN, buyFrom, dropLantern, foldStall, giveWood, layStall, useCommunity } from "./farmCommunityClient";
import { CROP_TEXT } from "./farmText";
import { farmSfx } from "./farmAudio";
import "./farmui-community.css";

const close = () => useFarm.setState({ panel: null });
const L = (vi: boolean, a: string, b: string) => (vi ? a : b);

// ───────── Cầu Gom Gỗ ─────────
export function BridgePanel() {
  const vi = useWorld((s) => s.lang === "vi");
  const total = useCommunity((s) => s.total);
  const top = useCommunity((s) => s.top);
  const net = useCommunity((s) => s.net);
  useFarm((s) => s.ver);
  const v = bridgeView(total);
  const have = SIM.s.bag.wood ?? 0;
  const left = woodLeft(CM.c, SIM.s.day).length;
  const stones = net ? top : [{ name: L(vi, "Em", "You"), n: CM.c.bridge.mine }, { name: L(vi, "Chú Tùng", "Uncle Tung"), n: CM.c.bridge.npc }].filter((x) => x.n > 0);
  const marks = [
    { at: GB.FRAME, vi: "Khung cầu", en: "Frame" },
    { at: GB.FRAME + GB.PLANKS * GB.PER_PLANK, vi: `Ván ${v.planks}/${GB.PLANKS}`, en: `Planks ${v.planks}/${GB.PLANKS}` },
    { at: GB.FRAME + GB.PLANKS * GB.PER_PLANK + GB.RAIL, vi: "Lan can", en: "Railings" },
    { at: GB.GOAL, vi: "Cổng & đèn", en: "Gate & lights" },
  ];
  const give = Math.min(have, GB.MSG_MAX);
  return (
    <Modal
      vi={vi}
      onClose={close}
      title={
        <>
          <span className="fm-panel__name">{L(vi, "Cầu Gom Gỗ", "Gathering Bridge")}</span>
          <span className={`fm-chip${net ? " is-net" : ""}`}>{net ? L(vi, "Cả làng cùng dựng", "Built by the whole village") : L(vi, "Em cùng Chú Tùng", "You & Uncle Tung")}</span>
        </>
      }
    >
      <BridgeArt v={v} />
      <div className="fm-gb-marks" role="list">
        {marks.map((m, i) => {
          const done = v.total >= m.at;
          const cur = !done && (i === 0 || v.total >= marks[i - 1].at);
          return (
            <div key={i} role="listitem" className={`fm-gb-mark${done ? " is-done" : ""}${cur ? " is-cur" : ""}`}>
              <b>{done ? "✓" : i + 1}</b>
              <span>{vi ? m.vi : m.en}</span>
            </div>
          );
        })}
      </div>
      <div className="fm-gb-bar" aria-label={`${v.total}/${GB.GOAL}`}>
        <i style={{ width: `${(v.total / GB.GOAL) * 100}%` }} />
        <span>
          {v.total}/{GB.GOAL} {L(vi, "gỗ", "wood")}
          {v.next !== null && ` · ${L(vi, `còn ${v.next - v.total} tới mốc kế`, `${v.next - v.total} more for the next stage`)}`}
        </span>
      </div>
      {v.stage >= 4 ? (
        <p className="fm-alert">{L(vi, "Cầu đã dựng xong! Đèn sáng mỗi tối, em có thể lên cầu rồi. Rừng Lặng bên kia sẽ mở vào mùa sau.", "The bridge is finished! Its lanterns glow each evening and you can walk across. The Silent Forest beyond opens next season.")}</p>
      ) : (
        <div className="fm-gb-give">
          <div className="fm-gb-have">
            <WoodIcon size={40} />
            <div>
              <b>
                {L(vi, "Gỗ trong giỏ", "Wood in basket")}: ×{have}
              </b>
              <span>{left > 0 ? L(vi, `Hôm nay quanh làng còn ${left} bó cành khô (ven rừng tre, bờ kênh, gốc cây).`, `${left} bundle${left > 1 ? "s" : ""} of dry wood left around the village today (bamboo groves, canal banks, tree roots).`) : L(vi, "Cành khô hôm nay nhặt hết rồi. Mai có bó mới.", "No dry wood left today. New bundles tomorrow.")}</span>
            </div>
          </div>
          <div className="fm-row">
            <button type="button" className="fm-btn" disabled={have < 1} onClick={() => giveWood(1)}>
              {L(vi, "Góp 1", "Give 1")}
            </button>
            <button type="button" className="fm-btn is-gold" disabled={give < 1} onClick={() => giveWood(give)}>
              {give > 0 ? L(vi, `Góp hết · ${give}`, `Give all · ${give}`) : L(vi, "Góp hết", "Give all")}
            </button>
          </div>
        </div>
      )}
      <div className="fm-gb-stele">
        <div className="fm-gb-stele__head">{L(vi, "Bia đá · tên người góp", "Stone of givers")}</div>
        {stones.length ? (
          <ol>
            {stones.slice(0, GB.TOP).map((x, i) => (
              <li key={`${x.name}${i}`}>
                <span>{x.name}</span>
                <b>{x.n}</b>
              </li>
            ))}
          </ol>
        ) : (
          <p className="fm-empty">{L(vi, "Chưa ai góp gỗ. Thanh gỗ đầu tiên sẽ mang tên em!", "No one has given yet. The first plank will carry your name!")}</p>
        )}
        {!net && soloBridgeTotal(CM.c) > 0 && <p className="fm-text fm-text__note">{L(vi, "Mỗi ngày em góp, Chú Tùng thêm 4 thanh gỗ.", "Each day you give, Uncle Tung adds 4 wood.")}</p>}
      </div>
    </Modal>
  );
}
/** sơ đồ cầu nhìn ngang (SVG vẽ tay): mố đá, khung, 20 ô ván, lan can, cổng + đèn */
function BridgeArt({ v }: { v: ReturnType<typeof bridgeView> }) {
  const W = 320;
  const H = 120;
  const x0 = 60;
  const x1 = 260;
  const arcY = (t: number) => 62 - 16 * Math.sin(Math.PI * t);
  const planks = Array.from({ length: GB.PLANKS }, (_, i) => {
    const t = (i + 0.5) / GB.PLANKS;
    const x = x0 + (x1 - x0) * t;
    const slope = (-16 * Math.PI * Math.cos(Math.PI * t)) / (x1 - x0);
    return { x, y: arcY(t), a: (Math.atan(slope) * 180) / Math.PI };
  });
  const ghost = (on: boolean) => (on ? "" : " is-ghost");
  return (
    <svg className="fm-gb-art" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="bridge">
      <defs>
        <linearGradient id="gbsky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#bfe3f5" />
          <stop offset="1" stopColor="#f5e5cd" />
        </linearGradient>
      </defs>
      <rect width={W} height={H} rx="14" fill="url(#gbsky)" />
      {/* khe núi */}
      <path d={`M0 70 L${x0} 70 L${x0 + 18} 116 L${x1 - 18} 116 L${x1} 70 L${W} 66 L${W} ${H} L0 ${H} Z`} fill="#7fbf5a" stroke="#3b2a20" strokeWidth="2" />
      <path d={`M${x0 + 18} 116 L${x1 - 18} 116`} stroke="#5e9e45" strokeWidth="4" />
      {/* mố đá */}
      {[x0 - 22, x1].map((x) => (
        <g key={x}>
          <rect x={x} y="62" width="22" height="54" rx="4" fill="#ccc8bc" stroke="#3b2a20" strokeWidth="2" />
          <path d={`M${x} 80 h22 M${x} 97 h22 M${x + 11} 62 v18 M${x + 6} 80 v17 M${x + 15} 97 v19`} stroke="#83807c" strokeWidth="1.5" />
          <path d={`M${x + 2} 64 q5 -5 9 0 q5 -5 9 0`} fill="#8fae58" />
        </g>
      ))}
      {/* khung */}
      <g className={`fm-gb-part${ghost(v.stage >= 1)}`}>
        {[0.27, 0.73].map((t) => {
          const x = x0 + (x1 - x0) * t;
          return <path key={t} d={`M${x - 10} 116 L${x} ${arcY(t) + 6} L${x + 10} 116 M${x - 7} 104 L${x + 7} 82 M${x + 7} 104 L${x - 7} 82`} stroke="#6b4a33" strokeWidth="3.4" strokeLinecap="round" fill="none" />;
        })}
        <path d={`M${x0} ${arcY(0) + 6} ${Array.from({ length: 11 }, (_, i) => `L${x0 + ((x1 - x0) * i) / 10} ${arcY(i / 10) + 6}`).join(" ")}`} stroke="#45302a" strokeWidth="4" fill="none" />
      </g>
      {/* 20 ô ván */}
      {planks.map((p, i) => (
        <rect
          key={i}
          className={`fm-gb-plank${i < v.planks ? " is-on" : i === v.planks && v.stage >= 1 ? " is-next" : ""}`}
          x={p.x - 4.4}
          y={p.y - 3}
          width="8.8"
          height="6"
          rx="1.2"
          transform={`rotate(${p.a} ${p.x} ${p.y})`}
          style={{ animationDelay: `${i * 18}ms` }}
        />
      ))}
      {/* lan can */}
      <g className={`fm-gb-part${ghost(v.stage >= 3)}`}>
        <path d={`M${x0} ${arcY(0) - 16} ${Array.from({ length: 11 }, (_, i) => `L${x0 + ((x1 - x0) * i) / 10} ${arcY(i / 10) - 16}`).join(" ")}`} stroke="#c8955b" strokeWidth="3" fill="none" />
        {Array.from({ length: 7 }, (_, i) => {
          const t = i / 6;
          const x = x0 + (x1 - x0) * t;
          return <path key={i} d={`M${x} ${arcY(t) - 3} V${arcY(t) - 18}`} stroke="#6b4a33" strokeWidth="2.6" />;
        })}
      </g>
      {/* cổng + đèn */}
      <g className={`fm-gb-part${ghost(v.stage >= 4)}`}>
        {[x0 - 14, x1 + 12].map((x, k) => (
          <g key={x}>
            <path d={`M${x - 10} 64 V${k ? 26 : 20} M${x + 10} 64 V${k ? 26 : 20}`} stroke="#45302a" strokeWidth="3.4" />
            <path d={`M${x - 18} ${k ? 24 : 18} Q${x} ${k ? 12 : 6} ${x + 18} ${k ? 24 : 18}`} fill="#c08d5a" stroke="#3b2a20" strokeWidth="2" />
          </g>
        ))}
        {[1 / 6, 2 / 6, 4 / 6, 5 / 6].map((t) => {
          const x = x0 + (x1 - x0) * t;
          return <ellipse key={t} className="fm-gb-lamp" cx={x} cy={arcY(t) - 26} rx="4" ry="5" fill="#ffcf8a" stroke="#3b2a20" strokeWidth="1.4" />;
        })}
      </g>
    </svg>
  );
}

// ───────── Bến Đèn Trôi ─────────
export const LAN_NAMES = [
  { vi: "Son", en: "Red", c: "#ff6b4d" },
  { vi: "Vàng", en: "Yellow", c: "#ffd35c" },
  { vi: "Lam", en: "Blue", c: "#6fa8ff" },
  { vi: "Trắng", en: "White", c: "#fff3e0" },
];
export function LanternPanel() {
  const vi = useWorld((s) => s.lang === "vi");
  const chain = useCommunity((s) => s.chain);
  const top = useCommunity((s) => s.lanTop);
  const miss = useCommunity((s) => s.miss);
  const net = useCommunity((s) => s.net);
  const floats = useCommunity((s) => s.floats);
  const coins = useFarm((s) => s.hud.coins);
  const min10 = useFarm((s) => s.hud.min10);
  const [last, setLast] = useState<number | null>(null);
  const open = min10 >= LAN_OPEN;
  const motif = lanMotif(chain);
  const show = 7;
  const from = Math.max(0, chain.n - show);
  const seeded = motif.length;
  const lastFloat = floats[floats.length - 1];
  return (
    <Modal
      vi={vi}
      onClose={close}
      title={
        <>
          <span className="fm-panel__name">{L(vi, "Bến Đèn Trôi", "Lantern Pier")}</span>
          <span className="fm-chip">
            {L(vi, "Nhịp", "Pattern")} {chain.lv + 1}/6
          </span>
        </>
      }
    >
      <div className="fm-lan-water" aria-label={L(vi, "Dòng đèn đang trôi", "The lantern line")}>
        {Array.from({ length: chain.n - from }, (_, k) => {
          const i = from + k;
          return (
            <span key={`${chain.lv}-${chain.done}-${i}`} className={`fm-lan-slot${i < seeded ? " is-seed" : ""}`} style={{ animationDelay: `${k * 50}ms` }}>
              <LotusLanternIcon size={38} color={LAN_NAMES[lanColorAt(chain, i)].c} />
            </span>
          );
        })}
        <span className="fm-lan-slot is-next" aria-label="?">
          <b>?</b>
        </span>
      </div>
      <div className="fm-gb-bar is-lan">
        <i style={{ width: `${(chain.n / lanGoal(chain)) * 100}%` }} />
        <span>
          {L(vi, "Dòng đèn", "Line")} {chain.n}/{lanGoal(chain)} · {L(vi, "thả đủ số đèn", "fill it to complete")}
        </span>
      </div>
      {lastFloat?.mine && last !== null && (
        <p className={`fm-alert${lastFloat.ok ? "" : " is-bad"}`} key={lastFloat.id}>
          {lastFloat.ok ? L(vi, "Đúng nhịp! Đèn rực sáng trôi ra giữa ao.", "On beat! Your lantern glows as it drifts out.") : L(vi, "Sai nhịp: đèn tắt, dòng đèn bắt đầu lại. Xem đèn mẫu Bà Gió thả nhé.", "Off beat: the lantern goes dark and the line restarts. Look again at Granny Wind's first lanterns.")}
        </p>
      )}
      {miss >= 2 && (
        <p className="fm-alert">
          {L(vi, `Bà Gió: "Cứ ${motif.length} chiếc đèn là các màu lặp lại, cháu ạ. Mấy chiếc đầu bà thả làm mẫu."`, `Granny Wind: "The colors repeat every ${motif.length} lanterns, dear. The first few are mine, as an example."`)}
        </p>
      )}
      {!open && <p className="fm-alert is-bad">{L(vi, "Trời còn sáng. Từ 18:00 mới thả đèn.", "It's still light out. Lanterns float from 18:00.")}</p>}
      <div className="fm-lan-pick" role="group" aria-label={L(vi, "Chọn màu đèn", "Pick a lantern color")}>
        {LAN_NAMES.map((c, i) => (
          <button
            key={i}
            type="button"
            className="fm-lan-btn"
            disabled={!open || coins < LAN.COST}
            onClick={() => {
              if (dropLantern(i)) setLast(i);
            }}
          >
            <LotusLanternIcon size={46} color={c.c} />
            <span>{vi ? c.vi : c.en}</span>
          </button>
        ))}
      </div>
      <p className="fm-text fm-lan-cost">
        <CoinIcon size={18} /> {LAN.COST} {L(vi, "xu mỗi đèn", "coins per lantern")} · {L(vi, `Em có ${coins} xu`, `You have ${coins}`)}
      </p>
      <div className="fm-gb-stele is-night">
        <div className="fm-gb-stele__head">{net ? L(vi, "Đêm nay · đèn đúng nhịp", "Tonight · lanterns on beat") : L(vi, "Đêm nay", "Tonight")}</div>
        {top.length ? (
          <ol>
            {top.map((x, i) => (
              <li key={`${x.name}${i}`}>
                <span>{x.name}</span>
                <b>{x.n}</b>
              </li>
            ))}
          </ol>
        ) : (
          <p className="fm-empty">{L(vi, "Chưa ai thả đúng nhịp. Em thử trước nhé!", "No one has matched the pattern yet. Be the first!")}</p>
        )}
        {CM.c.lanDone > 0 && <p className="fm-text fm-text__note">{L(vi, `Em đã nối trọn ${CM.c.lanDone} dòng đèn.`, `You've completed ${CM.c.lanDone} lantern line${CM.c.lanDone > 1 ? "s" : ""}.`)}</p>}
      </div>
    </Modal>
  );
}

// ───────── Chợ Trải Khăn ─────────
function speedOf(k: string, p: number, vi: boolean): { t: string; lv: number } {
  const f = priceFactor(k, p);
  if (f >= 0.99) return { t: L(vi, "Bán nhanh", "Sells fast"), lv: 3 };
  if (f >= 0.6) return { t: L(vi, "Vừa", "Steady"), lv: 2 };
  if (f >= 0.3) return { t: L(vi, "Chậm", "Slow"), lv: 1 };
  return { t: L(vi, "Rất chậm", "Very slow"), lv: 0 };
}
function Qual({ k }: { k: string }) {
  const i = itemInfo(k);
  if (i?.kind !== "crop") return null;
  return (
    <span className="fm-stars">
      {[0, 1, 2].map((j) => (
        <StarIcon key={j} on={j <= i.q!} size={10} />
      ))}
    </span>
  );
}
export function StallPanel() {
  const vi = useWorld((s) => s.lang === "vi");
  const mine = useCommunity((s) => s.mine);
  const spot = useCommunity((s) => s.spot);
  useFarm((s) => s.ver);
  const want = marketWant(SIM.s.day);
  const min = SIM.s.min;
  const openNow = min >= MARKET_OPEN[0] && min < MARKET_OPEN[1];
  const [pick, setPick] = useState<StallItem[]>([]);
  const bag = useMemo(() => Object.entries(SIM.s.bag).filter(([k, n]) => n > 0 && !k.startsWith("seed:") && !!itemInfo(k)), [mine]); // eslint-disable-line react-hooks/exhaustive-deps
  const wantName = CROP_TEXT[want][vi ? "vi" : "en"];
  const head = (
    <>
      <span className="fm-panel__name">{L(vi, "Chợ Trải Khăn", "Cloth Market")}</span>
      <span className="fm-chip is-want">
        {L(vi, "Được chuộng", "In demand")}: {wantName}
      </span>
    </>
  );
  if (mine) {
    return (
      <Modal vi={vi} onClose={close} title={head}>
        <p className="fm-text">{openNow ? L(vi, "Khăn đã trải. Khách bến ghé từ 7:00 đến 19:00. Em cứ làm việc khác, bán được món nào sẽ có tin.", "Your cloth is out. Travelers browse 7:00–19:00. Go about your day; you'll hear when something sells.") : L(vi, "Ngoài giờ chợ (7:00–19:00), khách bến không ghé. Bạn bè ở gần vẫn mua được.", "Outside market hours (7:00–19:00) travelers don't come by. Nearby friends can still buy.")}</p>
        <ul className="fm-stall-list">
          {mine.items.map((it) => (
            <li key={it.k}>
              <ItemIcon item={it.k} size={34} />
              <span className="fm-stall-list__name">
                {itemLabel(it.k, vi)} <Qual k={it.k} />
              </span>
              <span className="fm-stall-list__n">×{it.n}</span>
              <span className="fm-price">
                <CoinIcon size={16} />
                {it.p}
              </span>
            </li>
          ))}
        </ul>
        <div className="fm-stall-sum">
          <span>
            {L(vi, "Đã bán", "Sold")}: <b>{mine.sold}</b>
          </span>
          <span>
            <CoinIcon size={16} /> +{mine.earned}
          </span>
        </div>
        <div className="fm-row">
          <button
            type="button"
            className="fm-btn is-wide"
            onClick={() => {
              foldStall();
              close();
            }}
          >
            {L(vi, "Gấp khăn (đồ còn lại về giỏ)", "Pack up (unsold items return)")}
          </button>
        </div>
      </Modal>
    );
  }
  const add = (k: string) => {
    if (pick.length >= MKT.SLOTS || pick.some((x) => x.k === k)) return;
    farmSfx.tick();
    setPick([...pick, { k, n: Math.min(MKT.N, SIM.s.bag[k] ?? 0, 3), p: basePrice(k) }]);
  };
  const upd = (i: number, d: Partial<StallItem>) => setPick(pick.map((x, j) => (j === i ? { ...x, ...d } : x)));
  return (
    <Modal vi={vi} onClose={close} title={head}>
      <p className="fm-text">{L(vi, "Chọn tối đa 3 món trong giỏ, tự đặt giá. Rẻ thì bán nhanh, giá cao phải chờ khách chịu mua. Món được chuộng hôm nay dễ bán hơn.", "Pick up to 3 items and set your prices. Cheap sells fast; pricey waits for a big spender. Today's in-demand crop draws more buyers.")}</p>
      {bag.length ? (
        <div className="fm-grid fm-stall-bag">
          {bag.map(([k, n]) => {
            const on = pick.some((x) => x.k === k);
            return (
              <button key={k} type="button" className={`fm-card${on ? " is-on" : ""}`} disabled={!on && pick.length >= MKT.SLOTS} aria-pressed={on} onClick={() => add(k)} aria-label={`${itemLabel(k, vi)} ×${n}`}>
                <ItemIcon item={k} size={30} />
                <span className="fm-card__n">×{n}</span>
                <Qual k={k} />
                <span className="fm-card__label">{itemLabel(k, vi)}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <p className="fm-empty">{L(vi, "Giỏ chưa có món nào để bày. Thu hoạch hoặc nhặt gỗ trước nhé.", "Nothing to sell yet. Harvest or gather wood first.")}</p>
      )}
      {pick.length > 0 && (
        <ul className="fm-stall-set">
          {pick.map((it, i) => {
            const [lo, hi] = priceBand(it.k);
            const sp = speedOf(it.k, it.p, vi);
            const have = SIM.s.bag[it.k] ?? 0;
            const chance = buyChance(it.k, it.p, SIM.s.day);
            return (
              <li key={it.k} style={{ animationDelay: `${i * 40}ms` }}>
                <div className="fm-stall-set__top">
                  <ItemIcon item={it.k} size={32} />
                  <span className="fm-stall-list__name">
                    {itemLabel(it.k, vi)} <Qual k={it.k} />
                  </span>
                  <button type="button" className="fm-x is-sm" aria-label={L(vi, "Bỏ món", "Remove")} onClick={() => setPick(pick.filter((_, j) => j !== i))}>
                    ×
                  </button>
                </div>
                <div className="fm-stall-set__row">
                  <span className="fm-stall-set__lbl">{L(vi, "Số lượng", "Qty")}</span>
                  <Stepper v={it.n} lo={1} hi={Math.min(MKT.N, have)} onChange={(n) => upd(i, { n })} vi={vi} />
                </div>
                <div className="fm-stall-set__row">
                  <span className="fm-stall-set__lbl">{L(vi, "Giá", "Price")}</span>
                  <Stepper v={it.p} lo={lo} hi={hi} step={Math.max(1, Math.round(basePrice(it.k) / 10))} onChange={(p) => upd(i, { p })} vi={vi} coin />
                </div>
                <div className="fm-speed" data-lv={sp.lv}>
                  <i style={{ width: `${Math.round(Math.min(1, chance / 0.5) * 100)}%` }} />
                  <span>
                    {sp.t} · {L(vi, "sạp trả", "stall pays")} {sellPrice(it.k)}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <div className="fm-row">
        <button
          type="button"
          className="fm-btn is-gold is-wide"
          disabled={!pick.length || spot === null}
          onClick={() => {
            if (spot !== null && layStall(spot, pick)) close();
          }}
        >
          {L(vi, "Trải khăn", "Lay out the cloth")}
        </button>
      </div>
      <p className="fm-text fm-text__note">{L(vi, `Khách bến ghé mỗi ${MARKET_STEP} phút (7:00–19:00). Khăn tự gấp khi em ngủ hoặc rời làng.`, `Travelers stop by every ${MARKET_STEP} minutes (7:00–19:00). Sleeping or leaving packs up your cloth.`)}</p>
    </Modal>
  );
}
function Stepper({ v, lo, hi, step = 1, onChange, vi, coin }: { v: number; lo: number; hi: number; step?: number; onChange: (n: number) => void; vi: boolean; coin?: boolean }) {
  const set = (n: number) => {
    const k = Math.max(lo, Math.min(hi, n));
    if (k !== v) farmSfx.tick();
    onChange(k);
  };
  return (
    <span className="fm-step">
      <button type="button" className="fm-step__b" aria-label={L(vi, "Bớt", "Less")} disabled={v <= lo} onClick={() => set(v - step)}>
        −
      </button>
      <b className="fm-step__v">
        {coin && <CoinIcon size={16} />}
        {v}
      </b>
      <button type="button" className="fm-step__b" aria-label={L(vi, "Thêm", "More")} disabled={v >= hi} onClick={() => set(v + step)}>
        +
      </button>
    </span>
  );
}
export function StallViewPanel() {
  const vi = useWorld((s) => s.lang === "vi");
  const view = useCommunity((s) => s.view);
  const row = useCommunity((s) => s.stalls.find((r) => r.spot === s.view));
  const coins = useFarm((s) => s.hud.coins);
  if (view === null || !row)
    return (
      <Modal vi={vi} onClose={close} title={<span className="fm-panel__name">{L(vi, "Chợ Trải Khăn", "Cloth Market")}</span>}>
        <p className="fm-empty">{L(vi, "Khăn này vừa được gấp.", "This cloth was just packed up.")}</p>
      </Modal>
    );
  return (
    <Modal vi={vi} onClose={close} title={<span className="fm-panel__name">{L(vi, `Khăn của ${row.name}`, `${row.name}'s cloth`)}</span>}>
      <ul className="fm-stall-list">
        {row.items.map((it) => (
          <li key={it.k}>
            <ItemIcon item={it.k} size={34} />
            <span className="fm-stall-list__name">
              {itemLabel(it.k, vi)} <Qual k={it.k} />
            </span>
            <span className="fm-stall-list__n">×{it.n}</span>
            <button type="button" className="fm-btn is-gold" disabled={coins < it.p} onClick={() => buyFrom(view, it.k, it.p)}>
              {L(vi, "Mua", "Buy")} · <CoinIcon size={16} />
              {it.p}
            </button>
          </li>
        ))}
      </ul>
      <p className="fm-text fm-text__note">
        {L(vi, `Em có ${coins} xu. Giá do ${row.name} đặt; mua đúng giá, không mặc cả.`, `You have ${coins} coins. ${row.name} set these prices; no haggling.`)}
      </p>
    </Modal>
  );
}
