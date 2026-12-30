"use client";

import { useLayoutEffect, useRef, useState, useTransition } from "react";
import { Check, Coins, Eye, Loader2, Palette, Pencil, X } from "lucide-react";
import { toast } from "sonner";
import { buyBookCover, setCover } from "@/actions/redo";
import { COVERS, GOAL_MAX, NO_NAME, cleanGoal, coverOf, type Cover, type CoverInfo } from "@/lib/redo/cover";

/** Gọi tên em ngay trên bìa: "Sổ lỗi của Bình" */
export const bookTitle = (name: string) => `Sổ lỗi của ${name && name !== NO_NAME ? name.trim().split(/\s+/).pop() : "em"}`;
export const artOf = (c: Cover) => ({ backgroundImage: `url(/so-loi/${c.art}.svg)`, backgroundColor: c.ground });
const offline = { success: false as const, error: "Mất mạng, em thử lại nhé." };

/** Bìa sổ của riêng em: tranh bìa, nhãn vở có tên, mục tiêu. `trying` = bìa em đang ướm thử, chưa lưu */
export function BookCover({ info, trying, week, preview, onTry, onChange }: { info: CoverInfo; trying: string | null; /** Việc em làm được trong bảy ngày qua */ week: string; preview: boolean; onTry: (id: string | null) => void; onChange: (c: Partial<CoverInfo>) => void }) {
  const [open, setOpen] = useState(false);
  const [writing, setWriting] = useState(false);
  const goalField = useRef<HTMLInputElement>(null);
  const [goal, setGoal] = useState(info.goal ?? "");
  const [busy, start] = useTransition();
  // Khi chưa lưu bìa, mã màu rỗng vẫn ứng với bìa mặc định của sổ.
  const current = coverOf(info.color);
  const cover = trying === null ? current : coverOf(trying);
  const selectedArt = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const tile = selectedArt.current;
    const strip = tile?.parentElement;
    if (!tile || !strip) return;
    const left = tile.getBoundingClientRect().left - strip.getBoundingClientRect().left;
    if (left < 6 || left + tile.offsetWidth + 6 > strip.clientWidth) {
      strip.scrollLeft += left - 6;
    }
  }, [open, cover.id]);
  const artStrip = useRef<HTMLDivElement>(null);
  const [moreArt, setMoreArt] = useState(false);
  const [beforeArt, setBeforeArt] = useState(false);
  const has = (c: Cover) => !c.price || info.owned.includes(c.id);
  const locked = !has(cover);
  const price = cover.price ?? 0;
  const short = locked ? Math.max(0, price - (info.xu ?? 0)) : 0;
  // Em không dùng xu thì không bày bìa bán, trừ bìa em đã có
  const shown = COVERS.filter((c) => has(c) || info.xu !== null || preview);
  const close = () => { setWriting(false); onTry(null); setGoal(info.goal ?? ""); setOpen(false); };
  const save = (goalOnly = false) => start(async () => {
    const color = goalOnly ? current.id : cover.id;
    const r = preview ? { success: true as const, color, goal: cleanGoal(goal) } : await setCover(color, goal).catch(() => offline);
    if (!r.success) return void toast.error(r.error);
    onChange({ color: r.color, goal: r.goal });
    setGoal(r.goal ?? "");
    setWriting(false);
    if (goalOnly) return void toast.success(preview ? "Đang xem thử mục tiêu." : "Đã lưu mục tiêu.");
    onTry(null);
    setOpen(false);
  });
  const buy = () => start(async () => {
    if (preview) return void toast(`Em bấm nút này sẽ mua bìa “${cover.name}” với giá ${price} xu.`);
    const r = await buyBookCover(cover.id).catch(() => offline);
    if (!r.success) return void toast.error(r.error);
    onChange({ color: r.color, owned: r.owned, xu: r.xu });
    onTry(null);
    toast.success(`Bìa “${cover.name}” đã là của em.`);
  });
  const thumb = (c: Cover) => (
    <button key={c.id} ref={c.price && cover.id === c.id ? selectedArt : null} type="button" className="sl-skin" aria-pressed={cover.id === c.id} data-cover={c.id} onClick={() => onTry(c.id)} disabled={busy}>
      <span className="sl-skin-art" style={artOf(c)}>
        {(current.id === c.id || cover.id === c.id) &&
          <i className={current.id === c.id ? "sl-current" : "sl-fitting"}>
            {current.id === c.id ? <Check size={14} strokeWidth={3} aria-hidden /> : <Eye size={16} aria-hidden />}
            <span className="sr-only">{current.id === c.id ? "Đang dùng" : "Đang thử"}</span>
          </i>}
      </span>
      <b>{c.price ? c.name : c.name.replace(" ", "\n")}</b>
      {c.price && <small>{has(c) ? "Của em" : `${c.price} xu`}</small>}
    </button>
  );
  const free = shown.filter((c) => !c.price), sold = shown.filter((c) => c.price);
  useLayoutEffect(() => {
    const strip = artStrip.current;
    if (!strip) return;
    const update = () => {
      setBeforeArt(strip.scrollLeft > 1);
      setMoreArt(strip.scrollWidth - strip.clientWidth - strip.scrollLeft > 1);
    };
    update();
    const resize = new ResizeObserver(update);
    resize.observe(strip);
    strip.addEventListener("scroll", update);
    return () => {
      resize.disconnect();
      strip.removeEventListener("scroll", update);
    };
  }, [open, sold.length]);
  return (
    <header className="sl-cover">
      <div className="sl-art" style={artOf(cover)} aria-hidden />
      <div className="sl-label">
        <p className="sl-label-kicker">Thật Dễ Học Toán</p>
        <h1>{bookTitle(info.name)}</h1>
        <dl>
          <div><dt>Họ tên</dt><dd>{info.name}</dd></div>
          <div><dt>Lớp</dt><dd>{info.className}</dd></div>
          <div><dt>Mục tiêu</dt><dd>
            {writing ? <div className="sl-goal">
              <input aria-label="Mục tiêu của em" ref={goalField} value={goal} disabled={busy} maxLength={GOAL_MAX} onChange={(e) => setGoal(e.target.value)} onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === "Enter") save(true);
                if (e.key === "Escape") close();
              }} placeholder="Ví dụ: 8 điểm Toán" data-testid="cover-goal" autoComplete="off" />
              {!open && goal === (info.goal ?? "") ? <button type="button" onClick={close}>Đóng</button>
                : <button type="button" aria-label="Lưu mục tiêu" disabled={busy || goal === (info.goal ?? "")} onClick={() => save(true)} data-testid="goal-save">Lưu</button>}
            </div> : <button type="button" className="sl-goal-empty" onClick={() => {
              setWriting(true);
              requestAnimationFrame(() => goalField.current?.focus());
            }}>{info.goal || <span className="sl-goal-hint"><Pencil size={15} aria-hidden/> Chạm để ghi mục tiêu</span>}</button>}
          </dd></div>
        </dl>
      </div>
      <div className="sl-cover-foot">
        <p>{week}</p>
        <button type="button" disabled={busy} onClick={() => (open ? close() : setOpen(true))} aria-expanded={open} data-testid="cover-edit">{open ? <><X size={18} aria-hidden /> Đóng</> : <><Palette size={16} aria-hidden /> Trang trí sổ</>}</button>
      </div>
      {open && (
        <div className="sl-cover-edit" data-testid="cover-panel">
          {sold.length > 0 && <section>
            <h2>Bìa có tranh {moreArt && <small>Vuốt để xem thêm</small>}{info.xu !== null && <span hidden data-testid="cover-xu"><Coins size={16} aria-hidden /> {info.xu.toLocaleString("vi-VN")} xu</span>}</h2>
            <div ref={artStrip} className="sl-skins" data-before={beforeArt} data-after={moreArt} role="group" aria-label="Bìa có tranh">{sold.map(thumb)}</div>
          </section>}
          <section>
            <h2>Bìa trơn, miễn phí</h2>
            <div className="sl-skins sl-skins-plain" role="group" aria-label="Bìa trơn">{free.map(thumb)}</div>
          </section>
          <div className="sl-cover-act">
            {locked ? <>
              <button type="button" className="sl-primary" onClick={buy} disabled={busy || (!preview && short > 0)} data-testid="cover-buy">{busy ? <Loader2 size={18} className="animate-spin" /> : <Coins size={18} aria-hidden />} Mua bìa {cover.name}, {price} xu</button>
              <p>{!preview && short > 0 ? `Em còn thiếu ${short.toLocaleString("vi-VN")} xu. Nộp bài tập đúng hạn để có thêm xu.` : "Em đang ướm thử. Mua một lần, dùng mãi."}</p>
            </> : <button type="button" className="sl-primary" onClick={() => save()} disabled={busy} data-testid="cover-save">{busy && <Loader2 size={18} className="animate-spin" />} {goal !== (info.goal ?? "") ? "Lưu bìa và mục tiêu" : "Lưu bìa"}</button>}
          </div>
        </div>
      )}
    </header>
  );
}
