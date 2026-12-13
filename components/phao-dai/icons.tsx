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
