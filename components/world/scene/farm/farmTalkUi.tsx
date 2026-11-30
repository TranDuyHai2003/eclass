"use client";
/**
 * Làng Bến Mây · F1.5 — giao diện người làng (kiểu game, không kiểu web):
 *  • TalkPanel: hộp thoại đáy màn — chân dung bán thân lấn khung, dải tên màu riêng + vai, 5 tim tình bạn (+điểm bay lên),
 *    chữ chạy có tiếng "lách tách" theo giọng NPC, mũi tên ▼ nhấp nháy, lựa chọn xếp dọc bên phải (phím 1–5 / tay cầm / chạm);
 *    chọn quà ngay trong hộp thoại. Space / Enter / F = tiếp (chữ đang chạy thì hiện hết), Esc = tạm biệt.
 *  • BoardPanel: Bảng Việc Làng — 3 tờ giấy ghim trên bảng gỗ: việc gì, ai nhờ (đang ở đâu), thưởng, tiến độ, nhận / đang làm / xong.
 */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useWorld } from "../../store";
import { worldAsset } from "@/lib/world/avatars";
import { NPCS, HEART, hearts, whereText, type NpcId } from "@/lib/world/farm/farmNpc";
import { CHOICE } from "@/lib/world/farm/farmLines";
import { MAX_TAKEN, activeQuests, questProgress, takeQuest, type Quest } from "@/lib/world/farm/farmVillage";
import { itemInfo } from "@/lib/world/farm/farmSim";
import { fxReducedMotion } from "../../fx/fxClock";
import { CoinIcon, CropIcon, ItemIcon, StarIcon } from "./farmIcons";
import { CROP_TEXT } from "./farmText";
import { SIM, farmToast, useFarm } from "./farmState";
import { VIL, cancelGift, closeTalk, saveVillage, talkGift, talkNext, useVillage } from "./farmTalk";
import { farmSfx } from "./farmAudio";

export function HeartIcon({ fill = 1, size = 18 }: { fill?: number; size?: number }) {
  const id = `fh${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const f = Math.max(0, Math.min(1, fill));
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <clipPath id={id}>
          <rect x="0" y={24 - 24 * f} width="24" height={24 * f} />
        </clipPath>
      </defs>
      <path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.7 4.5c2.2 0 3.9 1.3 5.3 3.2 1.4-1.9 3.1-3.2 5.3-3.2 3.7 0 5.8 3.9 4.3 7.3C19.5 16.4 12 21 12 21z" fill="#f3e3c3" stroke="#6b4a33" strokeWidth="1.8" strokeLinejoin="round" />
      <path clipPath={`url(#${id})`} d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.7 4.5c2.2 0 3.9 1.3 5.3 3.2 1.4-1.9 3.1-3.2 5.3-3.2 3.7 0 5.8 3.9 4.3 7.3C19.5 16.4 12 21 12 21z" fill="#ef6b7f" stroke="#6b4a33" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}
export function Hearts({ id, size = 16 }: { id: NpcId; size?: number }) {
  useVillage((s) => s.rev);
  useVillage((s) => s.talk?.seq);
  const p = VIL.v.fr[id].p;
  const h = hearts(p);
  return (
    <span className="fm-hearts" aria-label={`${h}/5`}>
      {[0, 1, 2, 3, 4].map((i) => (
        <HeartIcon key={i} size={size} fill={i < h ? 1 : i === h ? (p % HEART) / HEART : 0} />
      ))}
    </span>
  );
}
export function Portrait({ id, mood = 0, size = "lg" }: { id: NpcId; mood?: 0 | 1 | 2; size?: "lg" | "sm" }) {
  const d = NPCS[id];
  const [bad, setBad] = useState(false);
  return (
    <span className={`fm-portrait is-${size} mood-${mood}`} style={{ ["--npc" as string]: d.color }}>
      {bad ? (
        <b className="fm-portrait__mono">{d.name.vi.split(" ").pop()?.[0]}</b>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={worldAsset(`portraits/${d.portrait}.webp`)} alt="" draggable={false} onError={() => setBad(true)} />
      )}
    </span>
  );
}

// ───────── hộp thoại ─────────
export function TalkPanel() {
  const vi = useWorld((s) => s.lang === "vi");
  const t = useVillage((s) => s.talk);
  const [shown, setShown] = useState(0);
  const text = t ? t.line[vi ? "vi" : "en"] : "";
  const reduced = useMemo(() => fxReducedMotion(), []);
  const typing = shown < text.length;
  const nextRef = useRef<HTMLButtonElement>(null);
  // chữ chạy (giảm chuyển động: hiện ngay)
  useEffect(() => {
    if (!t) return;
    if (reduced) {
      setShown(text.length);
      return;
    }
    setShown(0);
    let i = 0;
    const voice = NPCS[t.npc].voice;
    const id = window.setInterval(() => {
      i += 1;
      setShown(i);
      if (i % 3 === 1 && /\S/.test(text[i - 1] ?? "")) farmSfx.blip(voice);
      if (i >= text.length) window.clearInterval(id);
    }, 24);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t?.seq, text, reduced]);
  // tiêu điểm vào nút "tiếp" (tay cầm: Ⓐ bấm)
  useEffect(() => {
    if (t && !t.choices && !t.gift) nextRef.current?.focus({ preventScroll: true });
  }, [t?.seq, t]);
  const advance = () => {
    if (!t) return;
    if (typing) {
      setShown(text.length);
      return;
    }
    if (t.choices || t.gift) return;
    farmSfx.tick();
    talkNext();
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const tg = e.target as HTMLElement | null;
      if (tg && (tg.tagName === "INPUT" || tg.tagName === "TEXTAREA")) return;
      const cur = useVillage.getState().talk;
      if (!cur) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (cur.gift) cancelGift();
        else closeTalk();
        return;
      }
      const n = Number(e.key);
      if (cur.choices && n >= 1 && n <= cur.choices.length) {
        e.preventDefault();
        farmSfx.tick();
        cur.choices[n - 1].run();
        return;
      }
      if (e.key === " " || e.key === "Enter" || e.key.toLowerCase() === "f") {
        // đang chọn (lựa chọn / quà) và tiêu điểm ở một nút trong đó: để nút tự bấm (Space / Enter); còn lại = tiếp
        if (tg?.closest(".fm-choices, .fm-gift") && e.key.toLowerCase() !== "f") return;
        e.preventDefault();
        e.stopPropagation();
        advance();
      }
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  });
  if (!t) return null;
  const d = NPCS[t.npc];
  const L = vi ? "vi" : "en";
  return (
    <div className="fm-talk pointer-events-auto" role="dialog" aria-modal="true" aria-label={d.name[L]} style={{ ["--npc" as string]: d.color }}>
      {t.choices && !typing && (
        <div className="fm-choices" role="menu">
          {t.choices.map((c, i) => (
            <button key={c.id} type="button" role="menuitem" className={`fm-choice${c.tone ? ` is-${c.tone}` : ""}`} style={{ animationDelay: `${i * 45}ms` }} onClick={() => (farmSfx.tick(), c.run())} autoFocus={i === 0}>
              <span className="fm-choice__k">{i + 1}</span>
              <span className="fm-choice__t">{c.label[L]}</span>
            </button>
          ))}
        </div>
      )}
      {t.gift && <GiftPicker vi={vi} />}
      <div className="fm-talk__box">
        <Portrait id={t.npc} mood={t.mood} />
        <div className="fm-talk__plate">
          <b className="fm-talk__name">{d.name[L]}</b>
          <span className="fm-talk__role">{d.role[L]}</span>
          <Hearts id={t.npc} />
          {t.pop && t.pop.n !== 0 && (
            <span key={t.pop.at} className={`fm-talk__pop${t.pop.n < 0 ? " is-neg" : ""}${t.pop.up ? " is-up" : ""}`}>
              {t.pop.up ? (vi ? "Thân hơn rồi!" : "Closer friends!") : `${t.pop.n > 0 ? "+" : ""}${t.pop.n}`}
              <HeartIcon size={14} />
            </span>
          )}
        </div>
        <button ref={nextRef} type="button" className="fm-talk__text" onClick={advance} aria-label={text}>
          <span aria-hidden="true">
            {text.slice(0, shown)}
            <span className="fm-talk__ghost">{text.slice(shown)}</span>
          </span>
          {!typing && !t.choices && !t.gift && <span className="fm-talk__next" aria-hidden="true">▼</span>}
        </button>
        <button type="button" className="fm-talk__x" aria-label={vi ? "Tạm biệt (Esc)" : "Goodbye (Esc)"} onClick={closeTalk}>
          ×
        </button>
      </div>
    </div>
  );
}

function GiftPicker({ vi }: { vi: boolean }) {
  useFarm((s) => s.ver);
  const items = Object.entries(SIM.s.bag)
    .filter(([k]) => !!itemInfo(k))
    .sort();
  return (
    <div className="fm-gift" role="menu" aria-label={vi ? "Chọn quà" : "Pick a gift"}>
      <div className="fm-gift__head">
        <b>{vi ? "Tặng món gì?" : "Which gift?"}</b>
        <button type="button" className="fm-btn" onClick={cancelGift}>
          {vi ? "Thôi" : "Never mind"}
        </button>
      </div>
      {items.length ? (
        <div className="fm-gift__grid">
          {items.map(([k, n], i) => {
            const info = itemInfo(k)!;
            return (
              <button key={k} type="button" role="menuitem" className="fm-card" autoFocus={i === 0} onClick={() => talkGift(k)} aria-label={itemLabel(k, vi)}>
                <ItemIcon item={k} size={30} />
                <span className="fm-card__n">×{n}</span>
                {info.kind === "crop" && (
                  <span className="fm-stars">
                    {[0, 1, 2].map((j) => (
                      <StarIcon key={j} on={j <= info.q!} size={11} />
                    ))}
                  </span>
                )}
                <span className="fm-card__label">{itemLabel(k, vi)}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <p className="fm-empty">{vi ? "Giỏ trống. Thu hoạch rồi mang quà tới nhé." : "Your basket is empty. Harvest something first."}</p>
      )}
    </div>
  );
}
export function itemLabel(k: string, vi: boolean) {
  const i = itemInfo(k);
  if (!i) return k;
  if (i.kind === "compost") return vi ? "Phân ủ" : "Compost";
  if (i.kind === "wood") return vi ? "Gỗ cành khô" : "Dry wood";
  const n = CROP_TEXT[i.crop!][vi ? "vi" : "en"];
  return i.kind === "seed" ? (vi ? `Hạt ${n.toLowerCase()}` : `${n} seeds`) : n;
}

// ───────── Bảng Việc Làng ─────────
export function questText(q: Quest, vi: boolean): string {
  const giver = NPCS[q.npc].name[vi ? "vi" : "en"];
  switch (q.kind) {
    case "deliver": {
      const c = CROP_TEXT[q.crop!][vi ? "vi" : "en"].toLowerCase();
      return vi ? `Đem ${q.n} ${c}${q.q ? ` (${q.q + 1} sao trở lên)` : ""} cho ${giver}` : `Bring ${q.n} ${c}${q.q ? ` (${q.q + 1}★ or better)` : ""} to ${giver}`;
    }
    case "water":
      return vi ? `Hôm nay tưới ${q.n} ô ruộng` : `Water ${q.n} plots today`;
    case "harvest":
      return vi ? `Thu hoạch đủ ${q.n} nông sản` : `Harvest ${q.n} crops`;
    case "sell":
      return vi ? `Bán ${q.n} nông sản ở sạp hoặc qua thùng giao hàng` : `Sell ${q.n} crops (stall or shipping box)`;
    case "talk":
      return vi ? `Ghé thăm ${NPCS[q.to!].name.vi} giúp ${giver}` : `Visit ${NPCS[q.to!].name.en} for ${giver}`;
  }
}
export function BoardPanel() {
  const vi = useWorld((s) => s.lang === "vi");
  useVillage((s) => s.rev);
  useFarm((s) => s.ver);
  const b = VIL.v.board;
  const s = SIM.s;
  const active = activeQuests(VIL.v).length;
  const close = () => useFarm.setState({ panel: null });
  return (
    <div className="fm-modal pointer-events-auto" role="dialog" aria-modal="true" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="fm-board">
        <div className="fm-board__roof" aria-hidden="true" />
        <div className="fm-board__head">
          <b className="fm-board__title">{vi ? "Bảng Việc Làng" : "Village Job Board"}</b>
          <span className="fm-board__slots">{vi ? `Đang làm ${active}/${MAX_TAKEN}` : `Active ${active}/${MAX_TAKEN}`}</span>
          <button type="button" className="fm-x" aria-label={vi ? "Đóng" : "Close"} onClick={close}>
            ×
          </button>
        </div>
        <div className="fm-board__notes">
          {b.q.map((q, i) => {
            const taken = b.taken.includes(q.id);
            const done = b.done.includes(q.id);
            const pr = questProgress(VIL.v, s, q);
            const who = q.kind === "talk" ? q.to! : q.npc;
            const where = whereText(who, s.day, s.min);
            return (
              <div key={q.id} className={`fm-note${taken ? " is-taken" : ""}${done ? " is-done" : ""}`} style={{ ["--tilt" as string]: `${(i - 1) * 1.6}deg` }}>
                <span className="fm-note__pin" aria-hidden="true" />
                <div className="fm-note__who">
                  <Portrait id={q.npc} size="sm" />
                  <span>{NPCS[q.npc].name[vi ? "vi" : "en"]}</span>
                </div>
                <p className="fm-note__task">
                  {q.kind === "deliver" && <CropIcon crop={q.crop!} size={22} />}
                  {questText(q, vi)}
                </p>
                <div className="fm-note__reward">
                  <span>
                    <CoinIcon size={16} />
                    {q.reward.coins}
                  </span>
                  {q.reward.seed && (
                    <span>
                      <ItemIcon item={`seed:${q.reward.seed}`} size={18} />×{q.reward.seeds}
                    </span>
                  )}
                  <span>
                    <HeartIcon size={14} />
                    +40
                  </span>
                </div>
                {taken && !done && q.kind !== "talk" && (
                  <div className="fm-note__bar" aria-label={`${pr.have}/${pr.need}`}>
                    <i style={{ width: `${(pr.have / pr.need) * 100}%` }} />
                    <b>
                      {pr.have}/{pr.need}
                    </b>
                  </div>
                )}
                {taken && !done && (
                  <p className="fm-note__where">
                    {(q.kind === "talk" ? (vi ? "Gặp " : "Find ") : vi ? "Báo cho " : "Report to ") + NPCS[who].name[vi ? "vi" : "en"]} · {where[vi ? "vi" : "en"]}
                  </p>
                )}
                {done ? (
                  <span className="fm-note__stamp">{vi ? "Đã xong" : "Done"}</span>
                ) : taken ? (
                  <span className="fm-note__state">{pr.ready ? (vi ? "Xong rồi! Đi báo nhé" : "Ready! Go report") : vi ? "Đang làm" : "In progress"}</span>
                ) : (
                  <button
                    type="button"
                    className="fm-btn is-gold"
                    autoFocus={i === b.q.findIndex((x) => !b.taken.includes(x.id))}
                    onClick={() => {
                      const r = takeQuest(VIL.v, q.id);
                      if (r.ok) {
                        saveVillage();
                        useVillage.setState((x) => ({ rev: x.rev + 1 }));
                        farmSfx.tick();
                      } else if (r.why === "full") {
                        farmSfx.deny();
                        farmToast(`Em đang làm đủ ${MAX_TAKEN} việc rồi. Xong một việc rồi nhận tiếp nhé.`, `You already have ${MAX_TAKEN} jobs. Finish one first.`, "warn");
                      }
                    }}
                  >
                    {vi ? "Nhận việc" : "Take job"}
                  </button>
                )}
              </div>
            );
          })}
        </div>
        <p className="fm-board__foot">{vi ? "Việc hết hạn lúc đi ngủ. Sáng mai có tờ việc mới." : "Jobs expire when you sleep. New ones appear each morning."}</p>
      </div>
    </div>
  );
}
export { CHOICE };
