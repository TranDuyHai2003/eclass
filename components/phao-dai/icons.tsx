/** Biểu tượng nhỏ (SVG) cho thanh trạng thái */
type P = { className?: string };

export const CoinIcon = ({ className = "h-5 w-5" }: P) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden>
    <circle cx="12" cy="12" r="10" fill="#f2c14e" stroke="#a8761a" strokeWidth="2" />
    <circle cx="12" cy="12" r="5.5" fill="none" stroke="#a8761a" strokeWidth="1.6" />
  </svg>
);

export const CrystalIcon = ({ className = "h-5 w-5" }: P) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden>
    <path d="M12 1.5 20 9l-8 13.5L4 9z" fill="#7fe9ff" stroke="#5b4bd6" strokeWidth="1.5" strokeLinejoin="round" />
    <path d="M4 9h16M12 1.5 9 9l3 13.5L15 9z" fill="none" stroke="#5b4bd6" strokeWidth="1" strokeLinejoin="round" opacity=".7" />
  </svg>
);

export const HeartIcon = ({ className = "h-5 w-5" }: P) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden>
    <path d="M12 21s-8-5.2-8-11a4.6 4.6 0 0 1 8-3.1A4.6 4.6 0 0 1 20 10c0 5.8-8 11-8 11z" fill="#ff5d73" stroke="#a3213a" strokeWidth="1.6" strokeLinejoin="round" />
  </svg>
);

export const ShieldIcon = ({ className = "h-5 w-5" }: P) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden>
    <path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5z" fill="#7fe9ff" stroke="#3b5bdb" strokeWidth="1.6" strokeLinejoin="round" />
  </svg>
);

export const MeteorIcon = ({ className = "h-5 w-5" }: P) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden>
    <path d="M3 3l8 5M6 2l7 7M2 7l7 5" stroke="#ffb347" strokeWidth="1.8" strokeLinecap="round" />
    <circle cx="15.5" cy="15.5" r="6" fill="#7a4a3a" stroke="#ff6a1a" strokeWidth="1.8" />
    <circle cx="14" cy="14" r="1.5" fill="#5a3a30" />
    <circle cx="17.5" cy="17" r="1" fill="#5a3a30" />
  </svg>
);

export const SnowIcon = ({ className = "h-5 w-5" }: P) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden>
    <g stroke="#bdf0ff" strokeWidth="2" strokeLinecap="round">
      <path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7" />
      <path d="m9 3.5 3 2.5 3-2.5M9 20.5l3-2.5 3 2.5" />
    </g>
  </svg>
);

export const SoundIcon = ({ className = "h-5 w-5", muted = false }: P & { muted?: boolean }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
    {muted ? <path d="m17 9 5 6M22 9l-5 6" /> : <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" />}
  </svg>
);

export const FullIcon = ({ className = "h-5 w-5", full = false }: P & { full?: boolean }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
    {full ? <path d="M9 3v6H3M15 3v6h6M9 21v-6H3M15 21v-6h6" /> : <path d="M3 9V3h6M21 9V3h-6M3 15v6h6M21 15v6h-6" />}
  </svg>
);

/** Mũi tên vòng quanh mặt đất: xoay góc nhìn (`right` = lật gương) */
export const TurnIcon = ({ className = "h-7 w-7", right = false }: P & { right?: boolean }) => (
  <svg viewBox="0 0 24 24" className={className} style={right ? { transform: "scaleX(-1)" } : undefined} aria-hidden fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4.5 12.5C4.5 9.5 8 7.6 12 7.6s7.5 1.9 7.5 4.9-3.5 4.9-7.5 4.9" />
    <path d="M1.6 9.6l2.9 3.3 3.3-2.8" />
  </svg>
);

/* ---- "Đấu Pha Lê" ---- */

/** Tinh Thạch: tài nguyên xây nhà, cụm tinh thể xanh lá như ảnh tinh-thach.webp (Pha Lê nhỏ thì xanh dương) */
export const StoneIcon = ({ className = "h-5 w-5" }: P) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden strokeLinejoin="round">
    <path d="M3 13.5 6.5 9l3.5 4.5V22H5z" fill="#3fc98a" stroke="#0f4a38" strokeWidth="1.5" />
    <path d="M14 14l3.5-4.5L21 14l-2 8h-5z" fill="#3fc98a" stroke="#0f4a38" strokeWidth="1.5" />
    <path d="M7.5 8.5 12 1.5l4.5 7V22h-9z" fill="#9df5c2" stroke="#0f4a38" strokeWidth="1.5" />
    <path d="M12 1.5V22M7.5 8.5 12 11l4.5-2.5" fill="none" stroke="#0f4a38" strokeWidth="1" opacity=".6" />
  </svg>
);

export const SwordsIcon = ({ className = "h-5 w-5" }: P) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden strokeLinecap="round" strokeLinejoin="round">
    <g stroke="#1a1530" strokeWidth="1.3">
      <path d="M3 2.5 6.5 3 18 15.5 15.5 18 3.2 6z" fill="#e8f1ff" />
      <path d="M21 2.5 17.5 3 6 15.5 8.5 18 20.8 6z" fill="#ffffff" />
      <path d="m13.5 19.5 6-6 1.6 1.6-6 6zM10.5 19.5l-6-6-1.6 1.6 6 6z" fill="#f2b53c" />
      <path d="m17.6 18.8 1.6-1.6 3 3-1.6 1.6zM6.4 18.8l-1.6-1.6-3 3 1.6 1.6z" fill="#8a5a34" />
    </g>
  </svg>
);

export const FlagIcon = ({ className = "h-5 w-5" }: P) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden stroke="#1a1530" strokeWidth="1.8" strokeLinejoin="round">
    <path d="M5 2.5h2.4V22H5z" fill="#c98d4e" />
    <path d="M7.4 3.6c4-2 7 2 12.6 0l-2.4 5L20 13.4c-5.6 2-8.6-2-12.6 0z" fill="#ffd34d" />
  </svg>
);
export const LockIcon = ({ className = "h-5 w-5" }: P) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden strokeLinejoin="round">
    <path d="M7.5 11V7.5a4.5 4.5 0 0 1 9 0V11" fill="none" stroke="#d6deef" strokeWidth="2.6" />
    <rect x="4.5" y="10.5" width="15" height="11" rx="2.5" fill="#f2c14e" stroke="#7a5410" strokeWidth="1.5" />
    <path d="M12 14.5v3" stroke="#7a5410" strokeWidth="2.4" strokeLinecap="round" />
  </svg>
);

/** Khí giới: búa rèn */
export const GearIcon = ({ className = "h-5 w-5" }: P) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden strokeLinejoin="round" stroke="#1a1530" strokeWidth="1.4">
    <path d="m11 10 2.8 2.8L6 21.5 2.5 18z" fill="#b5763e" />
    <path d="M9 6.5 13.5 2l8.5 8.5-4.5 4.5-2.5-1-5-5z" fill="#dfe8f7" />
    <path d="m9 6.5 4.5-4.5 2 2L11 8.5z" fill="#f7b733" />
  </svg>
);

/**
 * Dấu hiệu năm loại quân: dùng ở cỡ nhỏ (khắc chế) và thay chân dung khi ảnh chưa tải được.
 * Hình đơn, nét đậm để 16 px vẫn phân biệt được.
 */
export const TroopIcon = ({ kind, className = "h-5 w-5" }: P & { kind: "guard" | "wolf" | "archer" | "bat" | "golem" }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden stroke="#1a1530" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round">
    {kind === "guard" && (
      <>
        <path d="M12 1.8 3.8 4.8v6.4c0 5.2 3.5 9.4 8.2 11 4.7-1.6 8.2-5.8 8.2-11V4.8z" fill="#6cb4ff" />
        <path d="M12 5v13.8M6.8 10.5h10.4" stroke="#fff" strokeWidth="2.6" />
      </>
    )}
    {kind === "wolf" && (
      <>
        <path d="m3 2.5 5 4h8l5-4-.8 9.5L15 18l-3 3.7L9 18l-5.2-6z" fill="#8f86b8" />
        <path d="M9 14.5h6L12 20z" fill="#efeaff" strokeWidth="1" />
        <path d="m7.5 10.5 2.6 1.3M16.5 10.5l-2.6 1.3" stroke="#ffe066" strokeWidth="2" />
      </>
    )}
    {kind === "archer" && (
      <>
        <path d="M7 2.5c8 1.5 13 6.5 14.5 14.5l-2 .3C17.8 10.5 13.5 6.2 6.7 4.5z" fill="#c98a45" />
        <path d="M6.8 3.5 20.5 17.2" stroke="#f4ead2" strokeWidth="1.3" />
        <path d="m5 19 12.5-12.5" stroke="#fff3d0" strokeWidth="2.4" />
        <path d="m17.8 2.5 3.7 0 0 3.7-3 1.5-2.2-2.2z" fill="#7be07b" />
        <path d="m2.5 18 3.5 0 0 3.5-2 .3L2.2 20z" fill="#ff8a5c" />
      </>
    )}
    {kind === "bat" && (
      <>
        <path d="M12 8.5 10 6.2l-.6 3C6.5 5.5 3.8 5 1.2 6c2 2 1.5 5 2 8 1.6-1 3-.8 4.3.8 1-.6 2.2-.4 2.8.8L12 19l1.7-3.4c.6-1.2 1.8-1.4 2.8-.8 1.3-1.6 2.7-1.8 4.3-.8.5-3 0-6 2-8-2.6-1-5.3-.5-8.2 3.2l-.6-3z" fill="#b86be8" />
        <path d="M10.6 11.5v.6M13.4 11.5v.6" stroke="#ffe066" strokeWidth="2" />
      </>
    )}
    {kind === "golem" && (
      <>
        <path d="m6 4 5-2 6.5 1.5 4 6L20 18l-6 4-7.5-1L2.5 14 3 8z" fill="#b3a48f" />
        <path d="m11 2 1.5 5.5L6.5 10 3 8M12.5 7.5l5 2.5 4-.5" fill="none" strokeWidth="1.1" opacity=".6" />
        <path d="M8.2 13.2h2.6M13.8 13.2h2.6" stroke="#7fe9ff" strokeWidth="2.6" />
        <path d="M9 17.5h6.5" strokeWidth="1.8" />
      </>
    )}
  </svg>
);
