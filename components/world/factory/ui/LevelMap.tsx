"use client";
/**
 * Chọn màn kiểu bản đồ chặng (UI lượt 2 — thay dải nút số rơi xuống từ thẻ màn, từng tràn viền trên điện thoại).
 * Tấm phủ: các đảo là thẻ nối nhau trên MỘT dải ngang (vuốt / kéo / mũi tên, có bắt dính), trong đảo là các chặng (nút ≥ 52 px)
 * với sao + khoá; tên màn KHÔNG nhồi vào nút mà hiện ở dải chi tiết dưới (xuống dòng được, không cắt). Chạm chặng = chọn
 * (chạm lại / "Vào" = chơi), chặng khoá rung + nói lý do. Esc đóng (useEscLayer ở FactoryUi).
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { ArrowRight, ChevronLeft, ChevronRight, Globe2, Infinity as Inf, Lock, Map as MapIcon, Star, X } from "lucide-react";
import { ISLANDS, ORDER } from "@/lib/world/factory/levels2";
import { levelGate } from "@/lib/world/factory/teacher";
import { WORLD_ID } from "@/lib/world/factory/world/runtime";
import { sfx } from "@/lib/world/sfx";
import { lastDevice } from "@/lib/world/prefs";
import { qolToast } from "../../ui/notes";
import { loadLevel, specOf, useFactory } from "../factoryState";
import { usePlan } from "../TeacherPanel";
import { useSandbox } from "../sandbox/sandboxState";
import { pickDown, pickPlays, type PickDown } from "./levelPick";

type Tx = (vi: string, en: string) => string;
type Lang = "vi" | "en";

const FREE = ["sandbox", WORLD_ID] as const;

function MiniStars({ n }: { n: number }) {
  return (
    <span className="w-lm__st" aria-label={`${n}/3`}>
      {[1, 2, 3].map((i) => (
        <i key={i} className={i <= n ? "on" : ""} />
      ))}
    </span>
  );
}

export function LevelMap({ T, lang, onClose, out = false }: { T: Tx; lang: Lang; onClose: () => void; out?: boolean }) {
  const stars = useFactory((s) => s.stars);
  const level = useFactory((s) => s.level);
  const plan = usePlan((s) => s.plan);
  const [sel, setSel] = useState<string>(level);
  const [shake, setShake] = useState<string | null>(null);
  const [edge, setEdge] = useState<{ l: boolean; r: boolean }>({ l: false, r: true });
  const track = useRef<HTMLDivElement>(null);
  /** chạm: chặng đã được chọn TRƯỚC cú chạm này chưa (đọc lúc pointerdown, trước khi focus đổi `sel`) — xem levelPick.ts */
  const down = useRef<PickDown>(null);
  const onDown = (id: string) => (e: { pointerType: string }) => {
    down.current = pickDown(e.pointerType, id, sel);
  };

  const gateOf = (id: string) => levelGate(id, ORDER, stars, plan);
  const total = ORDER.reduce((a, id) => a + Math.min(3, stars[id] ?? 0), 0);

  // mở: cuộn tới đảo có chặng đang chơi (không hiệu ứng) + âm mở
  useLayoutEffect(() => {
    const t = track.current;
    const b = t?.querySelector<HTMLElement>(".w-lm__node.is-cur, .w-lm__free.is-cur");
    const isl = b?.closest<HTMLElement>(".w-lm__isl");
    if (t && isl) t.scrollLeft = Math.max(0, isl.offsetLeft - (t.clientWidth - isl.offsetWidth) / 2);
    // tay cầm: vòng tiêu điểm thấy ngay (focusVisible); chuột / chạm: tiêu điểm lặng (không vẽ vòng)
    b?.focus({ preventScroll: true, focusVisible: lastDevice() === "pad" } as FocusOptions);
  }, []);
  useEffect(() => {
    sfx.uiOpen();
  }, []);
  // mép còn nội dung → hiện mũi tên + bóng mờ (dấu hiệu "cuộn được")
  useEffect(() => {
    const t = track.current;
    if (!t) return;
    const on = () => setEdge({ l: t.scrollLeft > 4, r: t.scrollLeft + t.clientWidth < t.scrollWidth - 4 });
    on();
    t.addEventListener("scroll", on, { passive: true });
    const ro = new ResizeObserver(on);
    ro.observe(t);
    return () => {
      t.removeEventListener("scroll", on);
      ro.disconnect();
    };
  }, []);
  useEffect(() => {
    if (!shake) return;
    const t = setTimeout(() => setShake(null), 420);
    return () => clearTimeout(t);
  }, [shake]);

  const page = (d: number) => {
    const t = track.current;
    if (!t) return;
    t.scrollBy({ left: d * Math.max(240, t.clientWidth * 0.8), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    sfx.click();
  };
  const isFree = (id: string) => (FREE as readonly string[]).includes(id);
  const play = (id: string) => {
    // chặng đang chơi: chỉ đóng bản đồ (không nạp lại màn)
    if (id === level && id !== WORLD_ID) {
      sfx.click();
      onClose();
      return;
    }
    if (id === WORLD_ID) {
      useSandbox.setState({ panel: "setup" });
      onClose();
      sfx.press();
      return;
    }
    if (!isFree(id)) {
      const g = gateOf(id);
      if (!g.open) {
        setShake(id);
        sfx.miss();
        qolToast(`${T("Màn khoá", "Locked")}: ${specOf(id)?.n}. ${specOf(id)?.name[lang]} — ${whyOf(id)}`, { key: "factory-lock", ms: 2600 });
        return;
      }
    }
    sfx.press();
    loadLevel(id);
    onClose();
  };
  const pick = (id: string) => {
    const d = down.current;
    down.current = null;
    if (pickPlays(id, sel, d)) return play(id);
    setSel(id);
    if (!isFree(id) && !gateOf(id).open) {
      setShake(id);
      sfx.miss();
    } else sfx.hover();
  };
  function whyOf(id: string) {
    const g = gateOf(id);
    const i = ORDER.indexOf(id);
    const prev = i > 0 ? specOf(ORDER[i - 1]) : null;
    return g.reason === "teacher" ? T("Giáo viên đang khoá màn này", "Your teacher has locked this level") : T(`Qua màn ${prev?.n} · ${prev?.name.vi} để mở`, `Finish level ${prev?.n} · ${prev?.name.en} to unlock`);
  }

  // dải chi tiết của chặng đang chọn
  const sp = isFree(sel) ? null : specOf(sel);
  const selOpen = isFree(sel) || gateOf(sel).open;
  const selIsl = ISLANDS.find((i) => i.levels.includes(sel));
  const detailName = sel === WORLD_ID ? T("Thế giới mở", "Open world") : sel === "sandbox" ? T("Xưởng tự do", "Free workshop") : (sp?.name[lang] ?? "");
  const detailSub =
    sel === WORLD_ID
      ? T("Tạo đảo từ seed · mỏ hữu hạn · khảo sát · hợp đồng", "Seeded islands · finite deposits · surveys · contracts")
      : sel === "sandbox"
        ? T("Không mục tiêu, không chấm — thử mọi công trình", "No goal, no grading — try every structure")
        : selOpen
          ? (selIsl?.name[lang] ?? "")
          : whyOf(sel);

  return (
    <div className={`w-lm ${out ? "is-out" : ""}`} role="dialog" aria-label={T("Chọn màn", "Choose a level")} data-padnav data-overlay-ok onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="w-lm__sheet">
        <header className="w-lm__head">
          <b className="w-lm__ttl">
            <MapIcon size={17} aria-hidden />
            <span>{T("Hải trình hợp đồng", "Contract route")}</span>
          </b>
          <span className="w-lm__total" title={T("Tổng sao", "Total stars")}>
            <Star size={14} fill="currentColor" aria-hidden /> {total}
            <small>/{ORDER.length * 3}</small>
          </span>
          <button type="button" className="w-lm__x" onClick={onClose} aria-label={T("Đóng (Esc)", "Close (Esc)")}>
            <X size={18} />
            <kbd>Esc</kbd>
          </button>
        </header>

        <div className={`w-lm__trackwrap ${edge.l ? "has-l" : ""} ${edge.r ? "has-r" : ""}`}>
          <div className="w-lm__track" ref={track} data-scroll-ok role="listbox" aria-label={T("Các đảo", "Islands")}>
            {ISLANDS.map((isl, k) => {
              const got = isl.levels.reduce((a, id) => a + Math.min(3, stars[id] ?? 0), 0);
              const anyOpen = isl.levels.some((id) => gateOf(id).open);
              const cols = isl.levels.length <= 4 ? isl.levels.length : Math.ceil(isl.levels.length / 2);
              return (
                <section key={isl.id} className={`w-lm__isl ${anyOpen ? "" : "is-lock"} ${got === isl.levels.length * 3 ? "is-full" : ""}`} style={{ "--k": k, "--cols": cols } as CSSProperties}>
                  <h4>
                    <i>{String(k + 1).padStart(2, "0")}</i>
                    <span>{isl.name[lang]}</span>
                    <em>
                      <Star size={11} fill="currentColor" aria-hidden />
                      {got}/{isl.levels.length * 3}
                    </em>
                  </h4>
                  <ol className="w-lm__path">
                    {isl.levels.map((id, j) => {
                      const l = specOf(id);
                      const g = gateOf(id);
                      const n = stars[id] ?? 0;
                      return (
                        <li key={id} className={j % cols === 0 ? "is-rowstart" : ""} style={{ "--j": j } as CSSProperties}>
                          <button
                            type="button"
                            role="option"
                            aria-selected={sel === id}
                            className={`w-lm__node ${id === level ? "is-cur" : ""} ${sel === id ? "is-sel" : ""} ${g.open ? "" : "is-lock"} ${n >= 3 ? "is-max" : n > 0 ? "is-done" : ""} ${shake === id ? "is-shake" : ""}`}
                            onPointerDown={onDown(id)}
                            onClick={() => pick(id)}
                            onDoubleClick={() => play(id)}
                            onMouseEnter={() => g.open && setSel(id)}
                            onFocus={() => setSel(id)}
                            aria-label={`${l?.n}. ${l?.name[lang]}${g.open ? ` — ${n}/3 ★` : ` — ${whyOf(id)}`}`}
                          >
                            <b>{g.open ? l?.n : <Lock size={16} aria-hidden />}</b>
                            {g.assigned && <i className="w-lm__asg" aria-label={T("được giao", "assigned")} />}
                          </button>
                          <MiniStars n={g.open ? n : 0} />
                        </li>
                      );
                    })}
                  </ol>
                </section>
              );
            })}
            <section className="w-lm__isl is-freeisl" style={{ "--k": ISLANDS.length } as CSSProperties}>
              <h4>
                <i>∞</i>
                <span>{T("Tự do", "Free play")}</span>
              </h4>
              <div className="w-lm__frees">
                <button type="button" role="option" aria-selected={sel === "sandbox"} className={`w-lm__free ${level === "sandbox" ? "is-cur" : ""} ${sel === "sandbox" ? "is-sel" : ""}`} onPointerDown={onDown("sandbox")} onClick={() => pick("sandbox")} onDoubleClick={() => play("sandbox")} onFocus={() => setSel("sandbox")}>
                  <Inf size={20} aria-hidden />
                  <span>{T("Xưởng", "Workshop")}</span>
                </button>
                <button type="button" role="option" aria-selected={sel === WORLD_ID} className={`w-lm__free ${level === WORLD_ID ? "is-cur" : ""} ${sel === WORLD_ID ? "is-sel" : ""}`} onPointerDown={onDown(WORLD_ID)} onClick={() => pick(WORLD_ID)} onDoubleClick={() => play(WORLD_ID)} onFocus={() => setSel(WORLD_ID)}>
                  <Globe2 size={20} aria-hidden />
                  <span>{T("Thế giới", "World")}</span>
                </button>
              </div>
            </section>
          </div>
          <button type="button" className="w-lm__arr is-l" onClick={() => page(-1)} aria-label={T("Đảo trước", "Previous islands")} tabIndex={-1} hidden={!edge.l}>
            <ChevronLeft size={22} />
          </button>
          <button type="button" className="w-lm__arr is-r" onClick={() => page(1)} aria-label={T("Đảo sau", "Next islands")} tabIndex={-1} hidden={!edge.r}>
            <ChevronRight size={22} />
          </button>
        </div>

        <footer className={`w-lm__detail ${selOpen ? "" : "is-lock"}`} aria-live="polite">
          <b className="w-lm__no">{sel === WORLD_ID ? <Globe2 size={20} /> : sel === "sandbox" ? "∞" : selOpen ? String(sp?.n ?? "").padStart(2, "0") : <Lock size={18} />}</b>
          <span className="w-lm__info" key={sel}>
            <span className="w-lm__name">{detailName}</span>
            <small>
              {!isFree(sel) && selOpen && <MiniStars n={stars[sel] ?? 0} />}
              {detailSub}
            </small>
          </span>
          {/* chặng khoá: nút vẫn bấm / tới được bằng tay cầm (aria-disabled) — bấm thì rung chặng + báo lý do (UI lượt 4: trước `disabled` làm
              tay cầm kẹt ở hàng chặng khoá dưới, D↓ không tới được nút) */}
          <button type="button" className={`w-lm__go ${selOpen ? "" : "is-off"}`} data-padfirst aria-disabled={!selOpen || undefined} onClick={() => play(sel)}>
            {sel === level ? T("Chơi tiếp", "Resume") : T("Vào", "Play")} <ArrowRight size={17} />
          </button>
        </footer>
      </div>
    </div>
  );
}
