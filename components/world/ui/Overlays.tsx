"use client";
/**
 * Lớp phủ: Bảo tàng Khám phá · Gương Hoá Thân (chọn nhân vật) · Trận thuần hoá Sinh vật Hồi âm.
 */
import { useCallback, useEffect, useState } from "react";
import { useWorld, useT, useLang } from "../store";
import { tr } from "@/lib/world/i18n";
import { useApi } from "../api";
import { ChallengePanel } from "./ChallengePanel";
import { DISCOVERIES, KCS, type KcId } from "@/lib/world/kcs";
import { PLAYABLE, avatarText, worldAsset } from "@/lib/world/avatars";
import type { IssuedChallenge, SubmitResult } from "@/lib/world/service";
import { creatureHome } from "../scene/Hub";
import { sfx } from "@/lib/world/sfx";
import { WBackdrop, WChip, WPanel, motion } from "./kit";
import { GamePanel, GpTabs, Hint, PagedGrid, Pager } from "./Paged";
import { ChevronLeft, Info, Keyboard, Landmark, MapPin, Smile, Sparkles, Users } from "lucide-react";
import { WONDERS, type WonderId } from "@/lib/world/wonders";
import { EMOTES, EXPRESSIONS } from "../player/retarget";

export function Panel({ children, onClose, title, wide }: { children: React.ReactNode; onClose?: () => void; title: string; wide?: boolean }) {
  return (
    <WBackdrop>
      <WPanel title={title} onClose={onClose} wide={wide}>
        {children}
      </WPanel>
    </WBackdrop>
  );
}

// ───────────── Động tác & biểu cảm ─────────────
// Bảng kiểu game: 2 thẻ (Động tác · Biểu cảm), lưới nút chia trang — không cuộn ở 844×390 / 390×844

export function EmoteOverlay({ onClose }: { onClose: () => void }) {
  const t = useT();
  const lang = useLang();
  const emote = useWorld((s) => s.emote);
  const expression = useWorld((s) => s.expression);
  const [tab, setTab] = useState<"moves" | "faces">("moves");
  return (
    <GamePanel
      title={t("emotes")}
      icon={Smile}
      onClose={onClose}
      size="sm"
      extra={
        <GpTabs
          value={tab}
          onPick={setTab}
          tabs={[
            { id: "moves", label: t("emoteMoves") },
            { id: "faces", label: t("emoteFaces") },
          ]}
        />
      }
    >
      <div className="w-gp__pad">
        {tab === "moves" ? (
          <PagedGrid
            items={EMOTES}
            min={104}
            rowH={46}
            render={(e) => (
              <button
                key={e.id}
                type="button"
                data-on={emote === e.id}
                onClick={() => {
                  sfx.click();
                  useWorld.setState({ emote: e.id, overlay: null });
                }}
                className="w-option w-emote"
              >
                {tr(lang, e.label)}
              </button>
            )}
          />
        ) : (
          <PagedGrid
            items={EXPRESSIONS}
            min={104}
            rowH={46}
            render={(x) => (
              <button key={x.id} type="button" data-on={expression === x.id} onClick={() => useWorld.setState({ expression: expression === x.id ? null : x.id })} className="w-option w-emote">
                {tr(lang, x.label)}
              </button>
            )}
          />
        )}
        <Hint id="emote" icon={Keyboard}>
          {t("emoteHint")}
        </Hint>
      </div>
    </GamePanel>
  );
}

// ───────────── Kỳ quan Toán học ─────────────
// Chữ dài → trang (‹ chấm ›), không cuộn

export function WonderOverlay({ onClose }: { onClose: () => void }) {
  const t = useT();
  const lang = useLang();
  const id = useWorld((s) => s.wonderId) as WonderId | null;
  if (!id || !WONDERS[id]) return null;
  const w = WONDERS[id];
  return (
    <GamePanel title={tr(lang, w.name)} icon={Sparkles} onClose={onClose} tone={w.color}>
      <div className="w-gp__pad">
        <Pager k={id}>
          <div className="w-wonder__chips">
            <WChip tone="gold">{t("wonderTitle")}</WChip>
            <WChip>{tr(lang, w.level)}</WChip>
          </div>
          <p className="w-wonder__hook" style={{ color: w.color }}>
            {tr(lang, w.hook)}
          </p>
          <p className="w-wonder__story">{tr(lang, w.story)}</p>
          <div className="w-wonder__q">
            <b>{t("wonderQuestion")}</b>
            <p>{tr(lang, w.question)}</p>
          </div>
          <p className="w-wonder__see">
            <MapPin /> <b>{t("wonderSee")}: </b>
            {tr(lang, w.seeAlso)}
          </p>
        </Pager>
      </div>
    </GamePanel>
  );
}

// ───────────── Bảo tàng ─────────────
// Hai thẻ (Hiện vật · Sinh vật Hồi âm); lưới thẻ gọn chia trang, chạm một hiện vật → trang chi tiết (dự đoán, năng lực, tự giải thích)

export function MuseumOverlay({ onClose }: { onClose: () => void }) {
  const state = useWorld((s) => s.state);
  const api = useApi();
  const t = useT();
  const lang = useLang();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [tab, setTab] = useState<"found" | "echoes">("found");
  const [open, setOpen] = useState<string | null>(null);
  async function saveExplain(id: (typeof state.discoveries)[number]["id"]) {
    const r = await api.explain(id, drafts[id] ?? "");
    if (!r.success) return setMsg(r.error);
    sfx.chime(1);
    setMsg(t("explainSaved"));
    const st = await api.state();
    if (st.success) useWorld.setState({ state: st.data });
  }
  const d = open ? state.discoveries.find((x) => x.id === open) : null;
  const feral = state.creatures.filter((c) => c.state === "feral").length;
  return (
    <GamePanel
      title={t("museum")}
      icon={Landmark}
      onClose={onClose}
      size="lg"
      extra={
        <GpTabs
          value={tab}
          onPick={(v) => (setTab(v), setOpen(null))}
          tabs={[
            { id: "found", label: lang === "vi" ? "Hiện vật" : "Exhibits" },
            { id: "echoes", label: t("echoes"), badge: feral },
          ]}
        />
      }
    >
      <div className="w-gp__pad">
        {tab === "found" && !d && (
          <PagedGrid
            items={state.discoveries}
            min={210}
            rowH={96}
            render={(x) => {
              const def = DISCOVERIES[x.id];
              const found = x.stage && x.stage !== "hunch";
              return (
                <button key={x.id} type="button" className={`w-exhibit ${found ? "is-found" : ""}`} onClick={() => (setOpen(x.id), setMsg(null))}>
                  <span className="w-exhibit__ico">{found ? "✦" : "?"}</span>
                  <span className="w-exhibit__txt">
                    <b>{found ? x.title : t("unfound")}</b>
                    <small>{found ? x.statement : tr(lang, def.teaser)}</small>
                  </span>
                  {x.stage && <i className="w-exhibit__stage">{t(`stage_${x.stage}`)}</i>}
                </button>
              );
            }}
          />
        )}
        {tab === "found" && d && (
          <div className="w-exhibit-detail">
            <button type="button" className="w-back" onClick={() => setOpen(null)}>
              <ChevronLeft /> {lang === "vi" ? "Tất cả hiện vật" : "All exhibits"}
            </button>
            <Pager k={d.id}>
              <h3 className="w-exhibit-detail__title">{d.stage && d.stage !== "hunch" ? d.title : t("unfound")}</h3>
              {d.stage && <i className="w-exhibit__stage">{t(`stage_${d.stage}`)}</i>}
              <p className="w-exhibit-detail__text">{d.stage && d.stage !== "hunch" ? d.statement : tr(lang, DISCOVERIES[d.id].teaser)}</p>
              {d.prediction && (
                <p className="w-exhibit-detail__meta">
                  {t("firstGuess")} <b>{tr(lang, DISCOVERIES[d.id].predictOptions.find((o) => o.id === d.prediction)?.label ?? { en: "", vi: "" })}</b>
                </p>
              )}
              {d.stage && d.stage !== "hunch" && <p className="w-exhibit-detail__meta is-sky">{t("ability", { name: tr(lang, DISCOVERIES[d.id].ability.name) })}</p>}
              {d.stage && d.stage !== "hunch" &&
                (d.explanation ? (
                  <p className="w-exhibit-detail__quote">“{d.explanation}”</p>
                ) : (
                  <div className="w-exhibit-detail__explain">
                    <textarea value={drafts[d.id] ?? ""} onChange={(e) => setDrafts((x) => ({ ...x, [d.id]: e.target.value }))} placeholder={t("explainPh")} />
                    <button type="button" onClick={() => saveExplain(d.id)} className="w-btn w-btn--gold w-btn--sm">
                      {t("save")}
                    </button>
                  </div>
                ))}
              {msg && <p className="w-exhibit-detail__msg">{msg}</p>}
            </Pager>
          </div>
        )}
        {tab === "echoes" && (
          <>
            <PagedGrid
              items={state.creatures}
              min={230}
              rowH={58}
              render={(c) => (
                <div key={c.kc} className="w-echo">
                  <span className="w-echo__orb" style={{ background: c.state === "wild" ? "#333" : `radial-gradient(circle at 35% 35%, #fff, ${c.color})`, boxShadow: c.state === "wild" ? "none" : `0 0 14px ${c.color}` }} />
                  <span className="w-echo__txt">
                    <b>{c.state === "wild" ? "???" : c.creature}</b>
                    <small>{c.state === "wild" ? t("untamed") : c.name}</small>
                    {c.state !== "wild" && (
                      <span className="w-echo__bar">
                        <i style={{ width: `${Math.round(c.recall * 100)}%`, background: c.state === "feral" ? "#ff5d7a" : c.color }} />
                      </span>
                    )}
                  </span>
                  <span className={`w-echo__st is-${c.state}`}>{c.state === "wild" ? "—" : t(`st_${c.state}`)}</span>
                </div>
              )}
            />
            <Hint id="museum-echoes" icon={Info}>
              {t("echoesNote")}
            </Hint>
          </>
        )}
      </div>
    </GamePanel>
  );
}

// ───────────── Gương Hoá Thân ─────────────
// Lưới chân dung chia trang (‹ chấm › / vuốt) thay lưới cuộn dài

export function CharacterOverlay({ onClose }: { onClose: () => void }) {
  const avatar = useWorld((s) => s.avatar);
  const lang = useLang();
  const t = useT();
  function pick(id: string) {
    useWorld.setState({ avatar: id });
    try {
      localStorage.setItem("world.avatar", id);
    } catch {}
    sfx.chime(3);
    const p = useWorld.getState().player;
    useWorld.getState().burst([p.x, 1, p.z], "#bfe8ff", 60);
  }
  return (
    <GamePanel title={t("mirrorName")} icon={Users} onClose={onClose} size="lg">
      <div className="w-gp__pad">
        <PagedGrid
          items={PLAYABLE}
          min={128}
          aspect={0.82}
          maxCols={6}
          sel={PLAYABLE.findIndex((a) => a.id === avatar)}
          render={(a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => pick(a.id)}
              className={`w-avatar ${avatar === a.id ? "is-on" : ""}`}
              style={{ background: `radial-gradient(90% 70% at 50% 30%, ${a.color}dd, transparent 70%), linear-gradient(170deg, ${a.color}88, #1e1b4b 75%)` }}
            >
              {/* chân dung dựng từ chính model VRM (Blender, không đổ bóng) */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={worldAsset(`portraits/avatar_${a.id}.webp`)} alt="" loading="lazy" draggable={false} style={{ filter: `drop-shadow(0 0 14px ${a.color})` }} />
              <span className="w-avatar__txt">
                <b>{avatarText(a, lang).name}</b>
                <small>{avatar === a.id ? t("transforming") : avatarText(a, lang).tagline}</small>
              </span>
            </button>
          )}
        />
        <p className="w-gp__foot" title={t("avatarCredits")}>
          {t("avatarCredits")}
        </p>
      </div>
    </GamePanel>
  );
}

// ───────────── Trận thuần hoá ─────────────

const MAX_ROUNDS = 5;

export function BattleOverlay({ kc, onClose }: { kc: KcId; onClose: () => void }) {
  const api = useApi();
  const creatures = useWorld((s) => s.state.creatures);
  const idx = creatures.findIndex((c) => c.kc === kc);
  const t = useT();
  const lang = useLang();
  const def = { color: KCS[kc].color, creature: tr(lang, KCS[kc].creature), name: tr(lang, KCS[kc].name) };
  const [hp, setHp] = useState(3);
  const [round, setRound] = useState(0);
  const [combo, setCombo] = useState(0);
  const [ch, setCh] = useState<IssuedChallenge | null>(null);
  const [phase, setPhase] = useState<"loading" | "question" | "won" | "lost" | "error">("loading");
  const [err, setErr] = useState<string | null>(null);

  const next = useCallback(async () => {
    setPhase("loading");
    const r = await api.request({ mode: "review", kc });
    if (!r.success) {
      setErr(r.error);
      setPhase("error");
      return;
    }
    setCh(r.data);
    setPhase("question");
    sfx.circle();
  }, [api, kc]);

  useEffect(() => {
    next();
  }, [next]);

  const pos = creatureHome(Math.max(0, idx));
  async function onSubmit(answer: Parameters<React.ComponentProps<typeof ChallengePanel>["onSubmit"]>[0], meta: { confidence: number; hints: number; responseMs: number }) {
    const w = useWorld.getState();
    w.act("cast", 900);
    sfx.cast();
    const r = await api.submit({ challengeId: ch!.challengeId, answer, ...meta });
    if (!r.success) return { error: r.error };
    const res = r.data;
    if (res.correct || res.score >= 0.5) {
      setTimeout(() => {
        sfx.hit(combo);
        w.hitstop(110);
        w.addShake(0.55);
        w.burst([pos.x, 1.4, pos.z], def.color, 50 + combo * 10);
      }, 260);
      setCombo((c) => c + 1);
    } else {
      setTimeout(() => {
        w.act("hurt", 700);
        useWorld.setState({ shieldAt: performance.now() });
        sfx.shield();
        w.addShake(0.3);
      }, 200);
      setCombo(0);
    }
    return res;
  }

  async function onDone(res: SubmitResult) {
    const hit = res.correct || res.score >= 0.5;
    const nhp = hit ? hp - 1 : hp;
    const nround = round + 1;
    setHp(nhp);
    setRound(nround);
    const st = await api.state();
    if (st.success) useWorld.setState({ state: st.data });
    if (nhp <= 0) {
      sfx.shatter();
      const w = useWorld.getState();
      w.burst([pos.x, 1.4, pos.z], "#ffffff", 120);
      w.burst([pos.x, 1.4, pos.z], def.color, 120);
      w.act("cheer", 2200);
      setPhase("won");
      return;
    }
    if (nround >= MAX_ROUNDS) {
      setPhase("lost");
      return;
    }
    next();
  }

  return (
    <div className="pointer-events-none absolute inset-0 z-30 flex flex-col justify-end p-3 sm:items-end">
      <motion.div initial={{ x: 80, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 320, damping: 30 }} className="w-panel pointer-events-auto w-full max-w-lg p-5">
        <div className="mb-3 flex items-center gap-3">
          <div className="h-9 w-9 rounded-full" style={{ background: `radial-gradient(circle at 35% 35%, #fff, ${def.color})`, boxShadow: `0 0 18px ${def.color}` }} />
          <div className="flex-1">
            <div className="text-sm font-black text-white">{t("taming", { name: def.creature })}</div>
            <div className="flex gap-1">
              {Array.from({ length: 3 }, (_, i) => (
                <span key={i} className={`h-2 w-8 rounded-full ${i < hp ? "bg-pink-300 shadow-[0_0_8px_#ff8fb0]" : "bg-white/15"}`} />
              ))}
              <span className="ml-2 text-[11px] text-white/60">
                {t("barrier", { r: Math.min(round + 1, MAX_ROUNDS), m: MAX_ROUNDS })}
              </span>
            </div>
          </div>
          {combo > 1 && <div className="animate-pulse text-lg font-black text-amber-200">COMBO ×{combo}</div>}
          <button type="button" onClick={onClose} className="w-btn w-btn--ghost w-btn--sm">
            {t("retreat")}
          </button>
        </div>
        {phase === "loading" && <p className="py-6 text-center text-sm text-white/70">{t("circleAppears")}</p>}
        {phase === "error" && <p className="py-4 text-center text-sm font-bold text-rose-300">{err}</p>}
        {phase === "question" && ch && <ChallengePanel challenge={ch} onSubmit={onSubmit} onDone={onDone} title={`${def.name}`} />}
        {phase === "won" && (
          <div className="py-4 text-center">
            <div className="text-2xl font-black text-amber-200">{t("tamed")}</div>
            <p className="mt-1 text-sm text-white/80">{t("tamedNote", { name: def.creature })}</p>
            <button type="button" onClick={onClose} className="mt-3 w-btn w-btn--gold w-btn--sm">
              {t("great")}
            </button>
          </div>
        )}
        {phase === "lost" && (
          <div className="py-4 text-center">
            <div className="text-lg font-black text-white">{t("escaped", { name: def.creature })}</div>
            <p className="mt-1 text-sm text-white/70">{t("escapedNote")}</p>
            <button type="button" onClick={onClose} className="mt-3 w-btn w-btn--ghost w-btn--sm">
              {t("toPlaza")}
            </button>
          </div>
        )}
      </motion.div>
    </div>
  );
}
