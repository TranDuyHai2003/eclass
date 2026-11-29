"use client";
/**
 * Bag (inventory) + loot UI: anime-game item cards by rarity (3★ blue, 4★ violet, 5★ gold), a detail pane with the
 * math/physics idea behind each weapon and 3 equip slots; pickup feed (left) and a reveal card for new weapons.
 * Item art: hand-painted anime icons generated for this game (public/world/items).
 */
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Backpack, Star } from "lucide-react";
import { GamePanel, GpTabs, PagedGrid, Pager } from "./Paged";
import { useWorld } from "../store";
import { useCombat } from "../combat/combat";
import { MAT_DEFS, MAT_ORDER, RARITY_COLOR, WEAPON_DEFS, WEAPON_ORDER, equip, initBag, markSeen, useBag, usePickups, type MatId, type Rarity, type WeaponId } from "../combat/items";
import { worldAsset } from "@/lib/world/avatars";
import { fillKeys } from "@/lib/world/prefs";
import { qolToast } from "./notes";

type L = { en: string; vi: string };
const TX = {
  bag: { en: "Bag", vi: "Hành trang" },
  weapons: { en: "Weapons", vi: "Vũ khí" },
  materials: { en: "Materials", vi: "Nguyên liệu" },
  atk: { en: "ATK", vi: "Công" },
  idea: { en: "The idea inside", vi: "Ý tưởng ẩn bên trong" },
  equip: { en: "Equip to slot", vi: "Trang bị vào ô" },
  locked: { en: "Not found yet — defeat monsters to discover it.", vi: "Chưa tìm thấy — hạ quái để khám phá." },
  newWeapon: { en: "New weapon discovered", vi: "Phát hiện vũ khí mới" },
  tapClose: { en: "Tap to continue", vi: "Chạm để tiếp tục" },
  owned: { en: "Owned", vi: "Đang có" },
  close: { en: "Close", vi: "Đóng" },
} satisfies Record<string, L>;

function useTx() {
  const lang = useWorld((s) => s.lang);
  // "{key:tune}"… trong ý tưởng vũ khí → phím đã đổi / ký hiệu tay cầm
  return (k: keyof typeof TX | L) => fillKeys((typeof k === "string" ? TX[k] : k)[lang === "vi" ? "vi" : "en"]);
}

const art = (kind: "w" | "m", id: string) => worldAsset(`items/${kind}_${id}.webp`);

function Stars({ n, size = 12 }: { n: Rarity; size?: number }) {
  return (
    <span className="inline-flex gap-0.5">
      {Array.from({ length: n }, (_, i) => (
        <Star key={i} size={size} fill="#ffd66b" color="#ffd66b" strokeWidth={1} />
      ))}
    </span>
  );
}

export function BagButton({ onOpen }: { onOpen: () => void }) {
  const tx = useTx();
  const fresh = useBag((s) => s.fresh.length);
  useEffect(() => initBag(), []);
  return (
    <motion.button type="button" whileTap={{ scale: 0.9 }} onClick={onOpen} className="w-round relative" aria-label={tx("bag")} title={tx("bag")}>
      <Backpack strokeWidth={2.2} />
      {fresh > 0 && <span className="w-dot" />}
    </motion.button>
  );
}

export function BagOverlay({ onClose }: { onClose: () => void }) {
  const tx = useTx();
  const [tab, setTab] = useState<"w" | "m">("w");
  const owned = useBag((s) => s.owned);
  const mats = useBag((s) => s.mats);
  const fresh = useBag((s) => s.fresh);
  const loadout = useBag((s) => s.loadout);
  const [sel, setSel] = useState<string>("blade");
  useEffect(() => markSeen(`${tab}:${sel}`), [tab, sel]);
  const pickTab = (k: "w" | "m") => {
    setTab(k);
    setSel(k === "w" ? "blade" : (MAT_ORDER.find((m) => mats[m]) ?? "pi"));
  };
  // Lưới thẻ chia trang (‹ chấm › / vuốt) + khung chi tiết chia trang — không cuộn; màn dọc: lưới trên, chi tiết dưới
  return (
    <GamePanel
      title={tx("bag")}
      icon={Backpack}
      onClose={onClose}
      size="lg"
      extra={
        <GpTabs
          value={tab}
          onPick={pickTab}
          tabs={[
            { id: "w", label: tx("weapons"), badge: fresh.filter((f) => f.startsWith("w:")).length },
            { id: "m", label: tx("materials"), badge: fresh.filter((f) => f.startsWith("m:")).length },
          ]}
        />
      }
    >
      <div className="w-bag2">
        {tab === "w" ? (
          <PagedGrid
            className="w-bag2__grid"
            items={WEAPON_ORDER}
            min={78}
            aspect={0.8}
            maxCols={6}
            sel={WEAPON_ORDER.indexOf(sel as WeaponId)}
            render={(id) => {
              const d = WEAPON_DEFS[id];
              const has = owned.includes(id);
              const slot = loadout.indexOf(id);
              return (
                <button key={id} type="button" className={`w-card ${sel === id ? "is-sel" : ""} ${has ? "" : "is-locked"}`} onClick={() => setSel(id)}>
                  <span className={`w-card__bg w-rar-${d.rarity}`} />
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={art("w", id)} alt="" draggable={false} className="w-card__art" />
                  <span className="w-card__foot">
                    <Stars n={d.rarity} size={9} />
                  </span>
                  {slot >= 0 && <span className="w-card__slot">{slot + 1}</span>}
                  {fresh.includes(`w:${id}`) && <span className="w-dot" />}
                </button>
              );
            }}
          />
        ) : (
          <PagedGrid
            className="w-bag2__grid"
            items={MAT_ORDER}
            min={78}
            aspect={0.8}
            maxCols={6}
            sel={MAT_ORDER.indexOf(sel as MatId)}
            render={(id) => {
              const d = MAT_DEFS[id];
              const n = mats[id] ?? 0;
              return (
                <button key={id} type="button" className={`w-card ${sel === id ? "is-sel" : ""} ${n ? "" : "is-locked"}`} onClick={() => setSel(id)}>
                  <span className={`w-card__bg w-rar-${d.rarity}`} />
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={art("m", id)} alt="" draggable={false} className="w-card__art" />
                  <span className="w-card__foot">{n}</span>
                  {fresh.includes(`m:${id}`) && <span className="w-dot" />}
                </button>
              );
            }}
          />
        )}
        <aside className="w-bag2__detail" key={`${tab}:${sel}`}>
          {tab === "w" ? (
            <WeaponDetail id={sel as WeaponId} />
          ) : (
            <>
              <div className="w-bag2__top">
                <div className={`w-detail__hero w-rar-${MAT_DEFS[sel as MatId].rarity}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={art("m", sel)} alt="" draggable={false} />
                </div>
                <div className="w-bag2__id">
                  <h3 className="w-detail__name">{tx(MAT_DEFS[sel as MatId].name)}</h3>
                  <Stars n={MAT_DEFS[sel as MatId].rarity} />
                  <p className="w-detail__meta">
                    {tx("owned")}: {mats[sel as MatId] ?? 0}
                  </p>
                </div>
              </div>
              <Pager k={`m:${sel}`} keys={false}>
                <p className="w-detail__text">{tx(MAT_DEFS[sel as MatId].lore)}</p>
              </Pager>
            </>
          )}
        </aside>
      </div>
    </GamePanel>
  );
}

function WeaponDetail({ id }: { id: WeaponId }) {
  const tx = useTx();
  const d = WEAPON_DEFS[id];
  const owned = useBag((s) => s.owned.includes(id));
  const loadout = useBag((s) => s.loadout);
  return (
    <>
      <div className="w-bag2__top">
        <div className={`w-detail__hero w-rar-${d.rarity}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={art("w", id)} alt="" draggable={false} className={owned ? "" : "w-img--locked"} />
        </div>
        <div className="w-bag2__id">
          <h3 className="w-detail__name">{tx(d.name)}</h3>
          <Stars n={d.rarity} />
          <span className="w-detail__meta">
            {tx("atk")} {d.atk} · {tx(d.move)}
          </span>
        </div>
      </div>
      {owned ? (
        <>
          <Pager k={id} keys={false}>
            <p className="w-detail__label">{tx("idea")}</p>
            <p className="w-detail__text">{tx(d.idea)}</p>
          </Pager>
          <div className="w-bag2__equip">
            <span className="w-detail__label">{tx("equip")}</span>
            {([0, 1, 2] as const).map((slot) => (
              <button
                key={slot}
                type="button"
                className={`w-slot ${loadout[slot] === id ? "is-on" : ""}`}
                onClick={() => {
                  equip(slot, loadout[slot] === id && slot > 0 ? null : id);
                  useCombat.setState({ weapon: 0 });
                }}
              >
                {slot + 1}
              </button>
            ))}
          </div>
        </>
      ) : (
        <p className="w-detail__text opacity-70">{tx("locked")}</p>
      )}
    </>
  );
}

/**
 * Nhặt đồ → hàng thông báo chung (ui/notes.ts): ảnh + tên + màu độ hiếm, nhặt cùng món liên tiếp cộng dồn "×tổng";
 * ưu tiên thấp (không đẩy báo quan trọng). Trước đây là cột riêng bên trái — khác chỗ / khác nhịp với mọi thông báo khác.
 */
export function PickupFeed() {
  const tx = useTx();
  const txRef = useRef(tx);
  useEffect(() => {
    txRef.current = tx;
  });
  useEffect(() => {
    let last = usePickups.getState().list.reduce((m, p) => Math.max(m, p.id), 0);
    return usePickups.subscribe((s) => {
      for (const p of s.list) {
        if (p.id <= last) continue;
        last = p.id;
        const it = p.item;
        const w = it.kind === "weapon";
        const def = it.kind === "weapon" ? WEAPON_DEFS[it.id] : MAT_DEFS[it.id];
        qolToast(txRef.current(def.name), { key: `pick:${it.kind}:${it.id}`, icon: art(w ? "w" : "m", it.id), accent: RARITY_COLOR[def.rarity], add: it.kind === "mat" ? it.n : 1, prio: -1, ms: 2600 });
      }
    });
  }, []);
  return null;
}

/** Thẻ khoe vũ khí mới: tia sáng theo độ hiếm, sao, ý tưởng toán học */
export function WeaponReveal() {
  const tx = useTx();
  const id = usePickups((s) => s.reveal);
  useEffect(() => {
    if (!id) return;
    const t = window.setTimeout(() => usePickups.setState({ reveal: null }), 7000);
    return () => window.clearTimeout(t);
  }, [id]);
  const d = id ? WEAPON_DEFS[id] : null;
  return (
    <AnimatePresence>
      {d && id && (
        <motion.div className="w-reveal pointer-events-auto" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => usePickups.setState({ reveal: null })} style={{ ["--rc" as string]: RARITY_COLOR[d.rarity] }}>
          <motion.div className="w-reveal__rays" initial={{ scale: 0.4, rotate: -30, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={{ duration: 0.8, ease: "easeOut" }} />
          <motion.div className="w-reveal__card" initial={{ y: 30, scale: 0.8, opacity: 0 }} animate={{ y: 0, scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 260, damping: 20, delay: 0.15 }}>
            <p className="w-reveal__kicker">{tx("newWeapon")}</p>
            <motion.img src={art("w", id)} alt="" draggable={false} initial={{ rotate: -12, scale: 0.6 }} animate={{ rotate: 0, scale: 1 }} transition={{ type: "spring", stiffness: 200, damping: 14, delay: 0.3 }} />
            <h3>{tx(d.name)}</h3>
            <Stars n={d.rarity} size={16} />
            <p className="w-reveal__idea">{tx(d.idea)}</p>
            <p className="w-reveal__hint">{tx("tapClose")}</p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
