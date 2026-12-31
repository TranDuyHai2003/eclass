"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { buyBookCover, setCover } from "@/actions/redo";
import { COVER_PRICE, SKINS, type CoverInfo } from "@/lib/redo/cover";
import { Panel } from "./Panel";
import { lookOf, type Book } from "./Volume";

/** Tiệm bìa: thay bìa cho cuốn đang đứng đầu kệ. Bìa mua một lần, dùng cho cuốn nào cũng được */
export function CoverShop({ book, info, preview, onClose, onChange }: { book: Book; info: CoverInfo; preview: boolean; onClose: () => void; onChange: (c: Partial<CoverInfo>) => void }) {
  const [pick, setPick] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const xu = info.xu ?? 0, wanted = SKINS.find((s) => s.id === pick);
  const has = (id: string) => !id || info.owned.includes(id);
  const wear = (id: string) => start(async () => {
    setPick(null);
    const covers = { ...info.covers, [book.id]: id };
    if (!id) delete covers[book.id];
    const r = preview ? { success: true as const, covers } : await setCover(book.id, id).catch(() => offline);
    if (!r.success) return void toast.error(r.error);
    onChange({ covers: r.covers });
    toast(`Đã thay bìa cuốn ${book.name}.`);
  });
  const buy = (id: string) => start(async () => {
    const r = preview ? { success: true as const, covers: { ...info.covers, [book.id]: id }, owned: [...info.owned, id], xu: info.xu } : await buyBookCover(book.id, id).catch(() => offline);
    if (!r.success) return void toast.error(r.error);
    onChange({ covers: r.covers, owned: r.owned, xu: r.xu });
    setPick(null);
    toast("Đã mua và thay bìa.");
  });
  // Em không dùng xu thì không bày bìa bán, trừ bìa em đã có
  const list = [{ id: "", name: "Bìa gốc" }, ...SKINS.filter((s) => has(s.id) || info.xu !== null || preview)];
  return (
    <Panel title="Tiệm bìa" kicker={`Thay bìa cho cuốn ${book.name}.${info.xu !== null ? ` Em có ${xu.toLocaleString("vi-VN")} xu.` : ""}`} onClose={onClose}
      foot={wanted && <div className="mua"><p>{!preview && xu < COVER_PRICE ? `Em còn thiếu ${COVER_PRICE - xu} xu. Nộp bài đúng hạn để có thêm xu nhé.` : `Bìa ${wanted.name} giá ${COVER_PRICE} xu. Mua một lần, dùng mãi.`}</p>
        <div className="nut"><button type="button" className="go" disabled={busy || (!preview && xu < COVER_PRICE)} onClick={() => buy(wanted.id)} data-testid="cover-buy">{busy && <Loader2 size={18} className="animate-spin" aria-hidden />} Mua bìa này</button><button type="button" className="nhe" onClick={() => setPick(null)}>Thôi</button></div></div>}>
      <div className="trangc"><div className="ban">{list.map((s) => {
        const on = book.skin === s.id;
        return <button key={s.id} type="button" aria-pressed={pick === null ? on : pick === s.id} data-cover={s.id || "goc"} disabled={busy} onClick={() => (has(s.id) ? !on && wear(s.id) : setPick(s.id))}>
          <i style={lookOf(s.id, book)}><strong>{book.name}</strong></i>{s.name}<em data-on={on || undefined}>{on ? "Đang dùng" : !s.id ? "Có sẵn" : has(s.id) ? "Đã mua" : `${COVER_PRICE} xu`}</em></button>;
      })}</div></div>
    </Panel>
  );
}
const offline = { success: false as const, error: "Mất mạng, em thử lại nhé." };
