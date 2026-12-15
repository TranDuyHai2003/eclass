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
