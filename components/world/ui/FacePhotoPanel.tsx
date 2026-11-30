"use client";
/**
 * Cài đặt → Hiển thị: ảnh thẻ mặt tự tải (docs/ai-reviews/cdn-assets/PLAN.md).
 *  • FacePhotoRow: ảnh của em (xem trước + trạng thái chờ duyệt / đã duyệt / bị từ chối), nút chọn ảnh (cắt vuông giữa, thu
 *    256² webp ngay trên máy rồi mới gửi) và gỡ ảnh. Máy chủ 99 chưa bật → ẩn hẳn (route trả "off").
 *  • FacePhotoReports: ảnh của người khác đang hiện quanh em → nút "Báo cáo ảnh" (ẩn ngay với em + về hàng đợi giáo viên duyệt).
 */
import { useEffect, useRef, useState } from "react";
import { Flag, ImagePlus, Trash2 } from "lucide-react";
import { FACE_PHOTO_MAX_BYTES, FACE_PHOTO_PX } from "@/lib/world/facePhoto";
import { worldReportFacePhoto } from "@/actions/worldFacePhoto";
import { hideReportedPhoto, photoUrl, setFacePhoto, useFacePhoto, type MyFacePhoto } from "../player/faceConfig";
import { netPeers, onNet } from "../net";
import { setPrefs, usePrefs } from "./prefs";

type Tr = (vi: string, en: string) => string;

/** cắt vuông giữa ảnh + thu về 256² → webp (trình duyệt không mã hoá được webp → png) */
async function squareBlob(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  try {
    const side = Math.min(bmp.width, bmp.height);
    const c = document.createElement("canvas");
    c.width = c.height = FACE_PHOTO_PX;
    const g = c.getContext("2d")!;
    g.imageSmoothingQuality = "high";
    g.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, FACE_PHOTO_PX, FACE_PHOTO_PX);
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/webp", 0.85));
    if (!blob) throw new Error("encode");
    return blob;
  } finally {
    bmp.close();
  }
}

const ERR: Record<string, [string, string]> = {
  off: ["Máy chủ ảnh chưa bật.", "Photo server is not enabled."],
  rate: ["Em đã đổi ảnh nhiều lần hôm nay, mai thử lại nhé.", "Too many uploads today, try tomorrow."],
  type: ["Chỉ nhận ảnh JPG / PNG / WebP.", "Only JPG / PNG / WebP images."],
  size: ["Ảnh quá lớn.", "Image too large."],
  demo: ["Tài khoản thử không tải ảnh được.", "Demo accounts can't upload."],
};

export function FacePhotoRow({ L }: { L: Tr }) {
  const enabled = useFacePhoto((s) => s.enabled);
  const photo = useFacePhoto((s) => s.photo);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const input = useRef<HTMLInputElement>(null);

  // trạng thái mới nhất (giáo viên có thể vừa duyệt / từ chối) khi mở cài đặt
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    fetch("/api/world/face-photo", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { enabled?: boolean; photo?: MyFacePhoto | null } | null) => alive && j && setFacePhoto({ enabled: !!j.enabled, photo: j.photo ?? null }))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [enabled]);

  // máy chủ 99 chưa cấu hình (hoặc tài khoản demo) → ẩn hẳn tính năng
  if (!enabled) return null;

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    setMsg("");
    try {
      const blob = await squareBlob(f);
      if (blob.size > FACE_PHOTO_MAX_BYTES) throw new Error("size");
      const r = await fetch("/api/world/face-photo", { method: "POST", body: blob, headers: { "content-type": blob.type || "application/octet-stream" } });
      const j = (await r.json().catch(() => null)) as { ok?: boolean; error?: string; photo?: MyFacePhoto } | null;
      if (!r.ok || !j?.ok || !j.photo) {
        const e = ERR[j?.error ?? ""];
        setMsg(e ? L(...e) : L("Chưa tải được ảnh, thử lại sau.", "Upload failed, try again later."));
        return;
      }
      setFacePhoto({ enabled: true, photo: j.photo });
      setPrefs({ faceSrc: "photo", ...(usePrefs.getState().face === "off" ? { face: "mask" } : {}) });
      setMsg(L("Đã tải! Chỉ em thấy cho tới khi thầy cô duyệt.", "Uploaded! Only you can see it until a teacher approves."));
    } catch {
      setMsg(L("Không đọc được ảnh này.", "Couldn't read this image."));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };
  const remove = async () => {
    setBusy(true);
    try {
      await fetch("/api/world/face-photo", { method: "DELETE" });
      setFacePhoto({ enabled: true, photo: null });
      setPrefs({ faceSrc: "chibi" });
      setMsg("");
    } finally {
      setBusy(false);
    }
  };

  const url = photo ? photoUrl(photo.id) : null;
  const status = !photo
    ? L("Chưa có ảnh", "No photo yet")
    : photo.status === "APPROVED"
      ? L("Đã duyệt · bạn bè thấy được", "Approved · friends can see it")
      : photo.status === "PENDING"
        ? L("Chờ thầy cô duyệt · chỉ em thấy", "Waiting for review · only you see it")
        : L("Chưa được duyệt · chọn ảnh khác nhé", "Not approved · please pick another");
  return (
    <div className="w-c w-c--full" title={msg || undefined}>
      <span className="w-c__lab">
        {url && photo?.status !== "REJECTED" ? (
          // eslint-disable-next-line @next/next/no-img-element -- ảnh nhỏ trên CDN 99 (tên ngẫu nhiên)
          <img src={url} alt="" width={28} height={28} crossOrigin="anonymous" className="h-7 w-7 flex-none rounded-md object-cover ring-1 ring-[#ecd7a9]/60" />
        ) : (
          <ImagePlus className="w-c__ico" aria-hidden />
        )}
        <span className="w-c__txt" aria-live="polite">
          {msg || status}
        </span>
      </span>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => void pick(e.target.files?.[0])} />
      <span className="w-c__seg">
        <button type="button" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? "…" : photo ? L("Đổi ảnh", "Change") : L("Chọn ảnh", "Pick photo")}
        </button>
        {photo && (
          <button type="button" disabled={busy} aria-label={L("Gỡ ảnh", "Remove photo")} title={L("Gỡ ảnh", "Remove photo")} onClick={() => void remove()}>
            <Trash2 className="inline h-3.5 w-3.5" aria-hidden />
          </button>
        )}
      </span>
    </div>
  );
}

/** người chơi quanh em đang hiện ảnh tự tải (đã duyệt, chưa bị em báo cáo) */
function usePeersWithPhoto(): { id: string; name: string; fp: string }[] {
  const reported = useFacePhoto((s) => s.reported);
  const othersImg = usePrefs((s) => s.faceOthersImg);
  const [, bump] = useState(0);
  useEffect(() => onNet(() => bump((n) => n + 1)), []);
  if (!othersImg) return [];
  const out: { id: string; name: string; fp: string }[] = [];
  for (const p of netPeers().values()) if (p.fp && p.face != null && !reported.includes(p.fp)) out.push({ id: p.id, name: p.name, fp: p.fp });
  return out.slice(0, 12);
}

export function FacePhotoReports({ L }: { L: Tr }) {
  const list = usePeersWithPhoto();
  const [sent, setSent] = useState("");
  if (!list.length) return sent ? <div className="w-c w-c--full"><span className="w-c__txt text-[13px] font-bold">{sent}</span></div> : null;
  const report = async (fp: string) => {
    hideReportedPhoto(fp);
    const r = await worldReportFacePhoto(fp).catch(() => null);
    setSent(r?.success ? L("Đã báo cáo. Ảnh đã ẩn với em, thầy cô sẽ xem lại.", "Reported. It's hidden for you; a teacher will review it.") : L("Đã ẩn ảnh với em.", "Photo hidden for you."));
  };
  return (
    <div className="w-c w-c--full">
      <span className="w-c__lab">
        <Flag className="w-c__ico" aria-hidden />
        <span className="w-c__txt">{L("Ảnh của bạn khác", "Others' photos")}</span>
      </span>
      <span className="flex min-w-0 gap-1.5 overflow-x-auto">
        {list.map((p) => {
          const u = photoUrl(p.fp);
          return (
            <button key={p.id} type="button" className="flex flex-none items-center gap-1 rounded-full bg-black/30 py-0.5 pl-0.5 pr-2 text-[11.5px] font-black text-white/85 hover:bg-rose-500/40" title={L(`Báo cáo ảnh của ${p.name}`, `Report ${p.name}'s photo`)} onClick={() => void report(p.fp)}>
              {u && (
                // eslint-disable-next-line @next/next/no-img-element -- ảnh nhỏ trên CDN 99
                <img src={u} alt="" width={22} height={22} crossOrigin="anonymous" className="h-[22px] w-[22px] rounded-full object-cover" />
              )}
              <span className="max-w-[7em] truncate">{p.name}</span>
              <Flag className="h-3 w-3 text-rose-300" aria-hidden />
            </button>
          );
        })}
      </span>
    </div>
  );
}
