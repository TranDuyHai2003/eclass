"use client";
/**
 * Huy hiệu máy chủ realtime cạnh tên khu (HUD trên trái) — KHÔNG phải hộp thoại chặn màn chơi:
 *  • online: chấm xanh + số người (server có tổ đội: chạm → bảng "Quanh đây");
 *  • lần đầu đang nối: chấm vàng + "…";
 *  • đã online rồi rớt: "Đang kết nối lại… N s" (tự thử lại có giãn cách; chạm / mạng có lại / quay lại tab = thử ngay);
 *    nối lại được → thông báo ngắn "Đã kết nối lại";
 *  • không có máy chủ (chơi một mình): ẩn.
 * Logic chọn trạng thái: lib/world/notify.connPill (có test).
 */
import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { connPill, retryTickMs } from "@/lib/world/notify";
import { useT, useWorld } from "../store";
import { netConn, netPeers, netRetryNow, onNet } from "../net";
import { useParty } from "../party/party";
import { openRoster } from "../party/PartyLayer";
import { qolToast } from "./Qol";

export function NetPill() {
  const t = useT();
  const vi = useWorld((s) => s.lang === "vi");
  const partyCaps = useParty((s) => s.caps);
  // đồng hồ (Date.now) giữ trong state: cập nhật khi mạng đổi + mỗi giây lúc đếm ngược
  const [now, setNow] = useState(0);
  useEffect(() => onNet(() => setNow(Date.now())), []);
  const c = netConn();
  const pill = connPill(c.status, c.everOnline, c.retryAt, now);
  const retrying = pill?.mode === "retry";
  // đếm ngược khớp giờ thử lại thật: hẹn nhịp kế tiếp đúng mốc giây của retryAt (lib/world/notify.retryTickMs)
  useEffect(() => {
    if (!retrying) return;
    const d = retryTickMs(c.retryAt, Date.now());
    if (d === null) return;
    const id = window.setTimeout(() => setNow(Date.now()), d);
    return () => window.clearTimeout(id);
  }, [retrying, c.retryAt, now]);
  // mạng có lại / quay lại tab → thử ngay; nối lại sau khi rớt → báo ngắn
  useEffect(() => {
    const retry = () => netRetryNow();
    const vis = () => !document.hidden && netRetryNow();
    window.addEventListener("online", retry);
    document.addEventListener("visibilitychange", vis);
    let was = netConn().status;
    let dropped = false;
    const off = onNet(() => {
      const s = netConn();
      if (was === "online" && s.status !== "online" && s.everOnline) dropped = true;
      if (dropped && s.status === "online") {
        dropped = false;
        const lang = useWorld.getState().lang === "vi";
        qolToast(lang ? "Đã kết nối lại" : "Reconnected", { key: "net", kind: "ok" });
      }
      was = s.status;
    });
    return () => {
      window.removeEventListener("online", retry);
      document.removeEventListener("visibilitychange", vis);
      off();
    };
  }, []);
  if (!pill) return null;
  if (pill.mode === "retry")
    return (
      <button type="button" className="w-pill w-pill--btn w-pill--warn" onClick={netRetryNow} aria-label={vi ? "Đang kết nối lại — chạm để thử ngay" : "Reconnecting — tap to retry now"} title={vi ? "Chạm để thử ngay" : "Tap to retry now"}>
        <RefreshCw className="w-pill__spin" aria-hidden />
        {vi ? "Đang kết nối lại…" : "Reconnecting…"}
        {pill.secs > 0 && <span className="opacity-70">{pill.secs} s</span>}
      </button>
    );
  const online = pill.mode === "online";
  const btn = online && partyCaps;
  return (
    // server có tổ đội: chạm số người online → bảng "Quanh đây" (mời vào tổ)
    <span className={`w-pill ${btn ? "w-pill--btn" : ""}`} role={btn ? "button" : undefined} tabIndex={btn ? 0 : undefined} aria-label={btn ? t("playersNearby") : undefined} onClick={btn ? () => openRoster() : undefined} onKeyDown={btn ? (e) => (e.key === "Enter" || e.key === " ") && openRoster() : undefined}>
      <span className={`inline-block h-1.5 w-1.5 rounded-full ${online ? "bg-emerald-400 shadow-[0_0_6px_#34d399]" : "animate-pulse bg-amber-300"}`} />
      {online ? netPeers().size + 1 : "…"}
    </span>
  );
}
